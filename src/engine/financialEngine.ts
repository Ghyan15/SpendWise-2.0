import {
  AlertLevel,
  CarryOverEntry,
  CategoryBudgetStatus,
  CategoryId,
  FinancialDataset,
  FinancialHealthComponent,
  FinancialHealthScore,
  InsightItem,
  MonthSnapshot,
  PurchaseSimulationInput,
  PurchaseSimulationResult,
  RecurringTemplate,
  ScheduledOccurrence,
  Subscription,
  Transaction,
} from '../types/finance';
import {
  addDaysToLocalDate,
  addMonthsToMonthKey,
  compareLocalDates,
  compareMonthKeys,
  diffDaysLocal,
  enumerateMonthKeys,
  getAnchoredDateInMonth,
  getDaysInMonthKey,
  getElapsedDaysInMonth,
  getMonthKey,
  getRemainingDaysInMonth,
  isWeekend,
  parseLocalDate,
  parseMonthKey,
} from '../utils/dateUtils';
import { formatUtilizationPercent, safePercent } from '../utils/money';
import { EXPENSE_CATEGORY_IDS } from '../utils/categories';

/**
 * Exact unrounded integer-paise budget alert boundary check:
 * Below 80% = normal
 * 80% to below 100% = warning
 * 100% and above = critical
 */
export function calculateBudgetAlertLevelFromAmounts(
  spendMinor: number,
  budgetMinor: number,
  hasBudget: boolean
): AlertLevel {
  if (!hasBudget || !Number.isFinite(budgetMinor) || !Number.isFinite(spendMinor)) return 'unset';
  const spend = Math.round(spendMinor);
  const budget = Math.round(budgetMinor);
  if (budget <= 0) return spend > 0 ? 'critical' : 'normal';
  // Use BigInt to guarantee exact unrounded arithmetic even on very large monetary values
  const s = BigInt(Math.max(0, spend));
  const b = BigInt(budget);
  if (s >= b) return 'critical';
  if (s * 100n >= b * 80n) return 'warning';
  return 'normal';
}

export function calculateBudgetAlertLevel(utilizationPercent: number | null): AlertLevel {
  if (utilizationPercent === null || !Number.isFinite(utilizationPercent)) return 'unset';
  if (utilizationPercent >= 100) return 'critical';
  if (utilizationPercent >= 80) return 'warning';
  return 'normal';
}

export interface SubscriptionMetrics {
  monthlyBurnMinor: number;
  annualCommitmentMinor: number;
  activeCount: number;
  pausedCount: number;
  dueTodayCount: number;
  dueWithin7DaysCount: number;
  overdueCount: number;
  trialExpiringSoonCount: number;
}

/**
 * Only a valid matching expense effective on or before `effectiveToday` may settle a subscription or recurring bill occurrence.
 * Prevents an edited income transaction or mismatched ID from falsely marking an obligation paid.
 */
export function isValidExpenseSettlement(
  tx: Transaction,
  effectiveToday: string,
  expectedOccurrenceId?: string,
  sourceType?: 'subscription' | 'recurring',
  sourceId?: string
): boolean {
  if (tx.type !== 'expense') return false;
  if (!tx.occurrenceId) return false;
  if (compareLocalDates(tx.date, effectiveToday) > 0) return false;
  if (expectedOccurrenceId && tx.occurrenceId !== expectedOccurrenceId) return false;
  if (sourceType === 'subscription' && sourceId && tx.subscriptionId && tx.subscriptionId !== sourceId) {
    return false;
  }
  if (sourceType === 'recurring' && sourceId && tx.recurringTemplateId && tx.recurringTemplateId !== sourceId) {
    return false;
  }
  return true;
}

/**
 * Resolves whether a subscription was active on a given local YYYY-MM-DD date.
 * Uses effective-dated `statusHistory` when available; for legacy records without history,
 * falls back to `sub.status` without inventing historical intervals.
 */
export function isSubscriptionActiveOnDate(sub: Subscription, dateStr: string): boolean {
  const history = sub.statusHistory;
  if (!history || history.length === 0) {
    return sub.status === 'active';
  }
  const sorted = [...history].sort((a, b) => compareLocalDates(a.effectiveDate, b.effectiveDate));
  // If date is before the earliest recorded status change, default to active only if it started active
  // (or earliest recorded status if paused at creation).
  let effectiveStatus: Subscription['status'] = sorted[0].status === 'paused' ? 'active' : sorted[0].status;
  if (compareLocalDates(dateStr, sorted[0].effectiveDate) < 0) {
    // If the very first entry is a pause after startDate, subscription was active prior to that pause date.
    return sorted[0].status === 'paused';
  }
  for (const entry of sorted) {
    if (compareLocalDates(entry.effectiveDate, dateStr) <= 0) {
      effectiveStatus = entry.status;
    } else {
      break;
    }
  }
  return effectiveStatus === 'active';
}

/**
 * Derives the canonical next unpaid due date for a subscription on or after its firstDueDate.
 * Ensures anchor days (e.g. Jan 31 -> Feb 28 -> Mar 31) never drift, respects clock reversals,
 * enforces expense-only settlement, and has NO arbitrary 36-month cap for multi-year annual plans.
 */
export function getNextUnpaidSubscriptionDate(
  sub: Subscription,
  transactions: Transaction[],
  effectiveToday: string
): string {
  const firstDue = sub.firstDueDate || sub.startDate;
  const firstParsed = parseLocalDate(firstDue);
  if (!firstParsed) return sub.nextRenewalDate;

  const paidOccs = new Set<string>();
  let maxYear = Math.max(firstParsed.year, parseLocalDate(effectiveToday)?.year ?? firstParsed.year);

  for (const tx of transactions) {
    if (isValidExpenseSettlement(tx, effectiveToday, undefined, 'subscription', sub.id) && tx.occurrenceId) {
      paidOccs.add(tx.occurrenceId);
      const txYear = parseLocalDate(tx.date)?.year;
      if (txYear && txYear > maxYear) maxYear = txYear;
    }
  }

  // Walk cycles strictly from firstDue without arbitrary 36-month truncation.
  // Worst-case bound spans from firstDue year through maxYear + 2 years (or 300 years valid range).
  if (sub.cycle === 'yearly') {
    const startYear = firstParsed.year;
    const endYear = Math.min(2199, Math.max(startYear + 5, maxYear + 5));
    for (let year = startYear; year <= endYear; year++) {
      const candidateDate = getAnchoredDateInMonth(year, sub.anchorMonth, sub.anchorDay);
      if (compareLocalDates(candidateDate, firstDue) < 0) continue;
      if (!isSubscriptionActiveOnDate(sub, candidateDate)) continue;
      const mk = getMonthKey(candidateDate);
      const occId = buildOccurrenceId('subscription', sub.id, mk);
      if (!paidOccs.has(occId)) {
        return candidateDate;
      }
    }
    return sub.nextRenewalDate;
  }

  // Monthly cycle
  const startMonthKey = getMonthKey(firstDue);
  const endMonthKey = `${Math.min(2199, maxYear + 5)}-12`;
  let mk = startMonthKey;
  let guard = 0;
  while (compareMonthKeys(mk, endMonthKey) <= 0 && guard < 3600) {
    const { year, month } = parseMonthKey(mk);
    const candidateDate = getAnchoredDateInMonth(year, month, sub.anchorDay);
    if (compareLocalDates(candidateDate, firstDue) >= 0 && isSubscriptionActiveOnDate(sub, candidateDate)) {
      const occId = buildOccurrenceId('subscription', sub.id, mk);
      if (!paidOccs.has(occId)) {
        return candidateDate;
      }
    }
    mk = addMonthsToMonthKey(mk, 1);
    guard++;
  }
  return sub.nextRenewalDate;
}

/**
 * TEST 01:
 * Monthly Burn = sum(active monthly) + sum(active yearly) / 12
 * Annual Commitment = sum(active monthly) * 12 + sum(active yearly)
 * Paused subscriptions are excluded from future burn & commitment.
 * Respects effectiveToday for rolling 7-day reminder window and clock reversal.
 */
export function calculateSubscriptionMetrics(
  subscriptions: Subscription[],
  effectiveToday: string,
  transactions: Transaction[] = []
): SubscriptionMetrics {
  let activeMonthlySum = 0;
  let activeYearlySum = 0;
  let activeCount = 0;
  let pausedCount = 0;
  let dueTodayCount = 0;
  let dueWithin7DaysCount = 0;
  let overdueCount = 0;
  let trialExpiringSoonCount = 0;

  for (const sub of subscriptions) {
    if (sub.status === 'paused') {
      pausedCount++;
      continue;
    }
    activeCount++;
    if (sub.cycle === 'monthly') {
      activeMonthlySum += sub.amountMinor;
    } else {
      activeYearlySum += sub.amountMinor;
    }

    const nextDue = getNextUnpaidSubscriptionDate(sub, transactions, effectiveToday);
    const daysUntil = diffDaysLocal(effectiveToday, nextDue);
    if (daysUntil < 0) {
      overdueCount++;
    } else if (daysUntil === 0) {
      dueTodayCount++;
      dueWithin7DaysCount++;
    } else if (daysUntil <= 7) {
      dueWithin7DaysCount++;
    }

    if (sub.trialExpiryDate) {
      const daysToTrialEnd = diffDaysLocal(effectiveToday, sub.trialExpiryDate);
      if (daysToTrialEnd >= 0 && daysToTrialEnd <= 14) {
        trialExpiringSoonCount++;
      }
    }
  }

  const monthlyBurnMinor = activeMonthlySum + Math.round(activeYearlySum / 12);
  const annualCommitmentMinor = activeMonthlySum * 12 + activeYearlySum;

  return {
    monthlyBurnMinor,
    annualCommitmentMinor,
    activeCount,
    pausedCount,
    dueTodayCount,
    dueWithin7DaysCount,
    overdueCount,
    trialExpiringSoonCount,
  };
}

/**
 * Computes actual unpaid cash avoided by canceling selected subscriptions (current month & next 12 months)
 * separately from normalized monthly burn.
 */
export function calculateSubscriptionCancellationSavings(
  selectedIds: Set<string>,
  subscriptions: Subscription[],
  transactions: Transaction[],
  effectiveToday: string,
  monthKey: string
): {
  normalizedMonthlyBurnAvoidedMinor: number;
  annualCommitmentAvoidedMinor: number;
  actualUnpaidThisMonthAvoidedMinor: number;
  actualUnpaidNext12MonthsAvoidedMinor: number;
} {
  let activeMonthly = 0;
  let activeYearly = 0;
  let actualThisMonth = 0;
  let actualNext12 = 0;

  const paidOccs = new Set(
    transactions
      .filter((t) => isValidExpenseSettlement(t, effectiveToday))
      .map((t) => t.occurrenceId!)
  );

  for (const sub of subscriptions) {
    if (sub.status === 'paused' || !selectedIds.has(sub.id)) continue;
    if (sub.cycle === 'monthly') {
      activeMonthly += sub.amountMinor;
    } else {
      activeYearly += sub.amountMinor;
    }

    const firstDue = sub.firstDueDate || sub.startDate;
    const { year, month } = parseMonthKey(monthKey);
    const matchesMonthCycle = sub.cycle === 'monthly' || month === sub.anchorMonth;
    if (matchesMonthCycle) {
      const dueInMonth = getAnchoredDateInMonth(year, month, sub.anchorDay);
      const occId = buildOccurrenceId('subscription', sub.id, monthKey);
      if (compareLocalDates(dueInMonth, firstDue) >= 0 && !paidOccs.has(occId)) {
        actualThisMonth += sub.amountMinor;
      }
    }

    // Actual unpaid cash charges over the next 12 calendar months starting from effectiveToday month
    const baseMk = getMonthKey(effectiveToday);
    for (let i = 0; i < 12; i++) {
      const mk = addMonthsToMonthKey(baseMk, i);
      const p = parseMonthKey(mk);
      if (sub.cycle === 'yearly' && p.month !== sub.anchorMonth) continue;
      const dueDate = getAnchoredDateInMonth(p.year, p.month, sub.anchorDay);
      if (compareLocalDates(dueDate, firstDue) < 0) continue;
      if (compareLocalDates(dueDate, effectiveToday) < 0) continue;
      const occId = buildOccurrenceId('subscription', sub.id, mk);
      if (!paidOccs.has(occId)) {
        actualNext12 += sub.amountMinor;
      }
    }
  }

  return {
    normalizedMonthlyBurnAvoidedMinor: activeMonthly + Math.round(activeYearly / 12),
    annualCommitmentAvoidedMinor: activeMonthly * 12 + activeYearly,
    actualUnpaidThisMonthAvoidedMinor: actualThisMonth,
    actualUnpaidNext12MonthsAvoidedMinor: actualNext12,
  };
}

export function buildOccurrenceId(
  sourceType: 'subscription' | 'recurring',
  sourceId: string,
  monthKey: string
): string {
  return `${sourceType === 'subscription' ? 'sub' : 'rec'}:${sourceId}:${monthKey}`;
}

/**
 * Generates all scheduled occurrences for a specific monthKey.
 * Preserves anchor day across short months and leap years.
 * Counts annual subscriptions in full ONLY during their anchor renewal month.
 */
export function getScheduledOccurrencesForMonth(
  monthKey: string,
  subscriptions: Subscription[],
  recurringTemplates: RecurringTemplate[],
  transactions: Transaction[],
  effectiveToday: string
): ScheduledOccurrence[] {
  const { year, month } = parseMonthKey(monthKey);
  const occurrences: ScheduledOccurrence[] = [];

  const txByOccurrence = new Map<string, Transaction>();
  for (const tx of transactions) {
    // Only treat a valid EXPENSE payment effective on or before effectiveToday as settling an obligation!
    // Viewed as of Dec 15, a Dec 20 payment remains outside actuals and its obligation unpaid.
    if (isValidExpenseSettlement(tx, effectiveToday) && tx.occurrenceId) {
      const txMk = getMonthKey(tx.date);
      if (tx.occurrenceId.endsWith(`:${monthKey}`) || txMk === monthKey) {
        // Also ensure matching source ID if present on the transaction
        const parts = tx.occurrenceId.split(':');
        const occSourceType = parts[0];
        const occSourceId = parts[1];
        if (occSourceType === 'sub' && tx.subscriptionId && tx.subscriptionId !== occSourceId) continue;
        if (occSourceType === 'rec' && tx.recurringTemplateId && tx.recurringTemplateId !== occSourceId) continue;
        txByOccurrence.set(tx.occurrenceId, tx);
      }
    }
  }

  // Subscriptions
  for (const sub of subscriptions) {
    const occId = buildOccurrenceId('subscription', sub.id, monthKey);
    const paidTx = txByOccurrence.get(occId);
    const firstDue = sub.firstDueDate || sub.startDate;
    const firstDueMonthKey = getMonthKey(firstDue);

    // Always preserve historical paid occurrences effective on/before effectiveToday
    // Keep originalDueDate separate from the actual payment date!
    if (paidTx) {
      const scheduledDueDate =
        sub.cycle === 'yearly' && month !== sub.anchorMonth
          ? paidTx.date
          : getAnchoredDateInMonth(year, month, sub.anchorDay);
      occurrences.push({
        occurrenceId: occId,
        sourceType: 'subscription',
        sourceId: sub.id,
        name: sub.name,
        amountMinor: paidTx.amountMinor,
        dueDate: scheduledDueDate,
        originalDueDate: scheduledDueDate,
        paidDate: paidTx.date,
        cycle: sub.cycle,
        category: paidTx.category,
        paymentMethod: paidTx.paymentMethod || sub.paymentMethod,
        status: 'paid',
        linkedTransactionId: paidTx.id,
        reminderDays: sub.reminderDays,
        isAnnualRenewal: sub.cycle === 'yearly',
        trialExpiryDate: sub.trialExpiryDate,
      });
      continue;
    }

    // Do NOT generate a charge before the subscription's first due date month!
    if (compareMonthKeys(monthKey, firstDueMonthKey) < 0) continue;

    // Annual subscriptions occur only in their anchor month
    if (sub.cycle === 'yearly' && month !== sub.anchorMonth) continue;

    const dueDate = getAnchoredDateInMonth(year, month, sub.anchorDay);
    if (compareLocalDates(dueDate, firstDue) < 0) continue;
    // Honor effective-dated pause/resume history (or current status for legacy records without history)
    if (!isSubscriptionActiveOnDate(sub, dueDate)) continue;

    const daysUntil = diffDaysLocal(effectiveToday, dueDate);
    let status: ScheduledOccurrence['status'] = 'upcoming';
    if (daysUntil < 0) status = 'overdue';
    else if (daysUntil === 0) status = 'due_today';

    occurrences.push({
      occurrenceId: occId,
      sourceType: 'subscription',
      sourceId: sub.id,
      name: sub.name,
      amountMinor: sub.amountMinor,
      dueDate,
      originalDueDate: dueDate,
      cycle: sub.cycle,
      category: sub.category,
      paymentMethod: sub.paymentMethod,
      status,
      reminderDays: sub.reminderDays,
      isAnnualRenewal: sub.cycle === 'yearly',
      trialExpiryDate: sub.trialExpiryDate,
    });
  }

  // Recurring templates (expenses only for budget/forecast commitments)
  for (const rec of recurringTemplates) {
    if (rec.type !== 'expense') continue;
    const occId = buildOccurrenceId('recurring', rec.id, monthKey);
    const paidTx = txByOccurrence.get(occId);
    const firstDue = rec.firstDueDate || rec.startDate;
    const firstDueMonthKey = getMonthKey(firstDue);

    if (paidTx) {
      const scheduledDueDate =
        rec.cycle === 'yearly' && month !== rec.anchorMonth
          ? paidTx.date
          : getAnchoredDateInMonth(year, month, rec.anchorDay);
      occurrences.push({
        occurrenceId: occId,
        sourceType: 'recurring',
        sourceId: rec.id,
        name: rec.name,
        amountMinor: paidTx.amountMinor,
        dueDate: scheduledDueDate,
        originalDueDate: scheduledDueDate,
        paidDate: paidTx.date,
        cycle: rec.cycle,
        category: paidTx.category,
        paymentMethod: paidTx.paymentMethod || rec.paymentMethod,
        status: 'paid',
        linkedTransactionId: paidTx.id,
        isAnnualRenewal: rec.cycle === 'yearly',
      });
      continue;
    }

    if (!rec.active) continue;
    if (compareMonthKeys(monthKey, firstDueMonthKey) < 0) continue;
    if (rec.cycle === 'yearly' && month !== rec.anchorMonth) continue;

    const dueDate = getAnchoredDateInMonth(year, month, rec.anchorDay);
    if (compareLocalDates(dueDate, firstDue) < 0) continue;

    const daysUntil = diffDaysLocal(effectiveToday, dueDate);
    let status: ScheduledOccurrence['status'] = 'upcoming';
    if (daysUntil < 0) status = 'overdue';
    else if (daysUntil === 0) status = 'due_today';

    occurrences.push({
      occurrenceId: occId,
      sourceType: 'recurring',
      sourceId: rec.id,
      name: rec.name,
      amountMinor: rec.amountMinor,
      dueDate,
      originalDueDate: dueDate,
      cycle: rec.cycle,
      category: rec.category,
      paymentMethod: rec.paymentMethod,
      status,
      isAnnualRenewal: rec.cycle === 'yearly',
    });
  }

  // Sort by dueDate ascending
  occurrences.sort((a, b) => compareLocalDates(a.dueDate, b.dueDate));
  return occurrences;
}

/**
 * Returns unpaid overdue obligations from months strictly before `beforeMonthKey`
 * (spanning year boundaries) as of `effectiveToday`.
 * Paid occurrences (whose payment date <= effectiveToday) are excluded automatically.
 */
export function getUnpaidOverdueBeforeMonth(
  dataset: FinancialDataset,
  beforeMonthKey: string,
  effectiveToday: string
): ScheduledOccurrence[] {
  const prevMonthKey = addMonthsToMonthKey(beforeMonthKey, -1);
  let earliestMonth: string | null = null;

  for (const sub of dataset.subscriptions) {
    // Include paused subscriptions that have explicit statusHistory so prior active unpaid dues still surface
    if (sub.status === 'paused' && (!sub.statusHistory || sub.statusHistory.length === 0)) continue;
    const mk = getMonthKey(sub.firstDueDate || sub.startDate);
    if (!earliestMonth || compareMonthKeys(mk, earliestMonth) < 0) earliestMonth = mk;
  }
  for (const rec of dataset.recurringTemplates) {
    if (!rec.active || rec.type !== 'expense') continue;
    const mk = getMonthKey(rec.firstDueDate || rec.startDate);
    if (!earliestMonth || compareMonthKeys(mk, earliestMonth) < 0) earliestMonth = mk;
  }

  if (!earliestMonth || compareMonthKeys(earliestMonth, prevMonthKey) > 0) {
    return [];
  }

  // Cap scan window to 60 months to guard against corrupted legacy start dates
  const minScanMonth = addMonthsToMonthKey(beforeMonthKey, -60);
  const startMonth =
    compareMonthKeys(earliestMonth, minScanMonth) < 0 ? minScanMonth : earliestMonth;
  const monthKeys = enumerateMonthKeys(startMonth, prevMonthKey);

  const overdue: ScheduledOccurrence[] = [];
  const seen = new Set<string>();
  for (const mk of monthKeys) {
    const occs = getScheduledOccurrencesForMonth(
      mk,
      dataset.subscriptions,
      dataset.recurringTemplates,
      dataset.transactions,
      effectiveToday
    );
    for (const occ of occs) {
      if (occ.status === 'overdue' && !seen.has(occ.occurrenceId)) {
        seen.add(occ.occurrenceId);
        overdue.push({
          ...occ,
          isCarryOverOverdue: true,
        });
      }
    }
  }
  overdue.sort((a, b) => compareLocalDates(a.originalDueDate, b.originalDueDate));
  return overdue;
}

export interface ReminderGroups {
  /** Strictly past-due unpaid obligations (daysUntil < 0), carried across month & year boundaries */
  overdue: ScheduledOccurrence[];
  /** Strictly due today (daysUntil === 0) */
  dueToday: ScheduledOccurrence[];
  /** Strictly upcoming within windowDays (1 <= daysUntil <= windowDays) */
  upcoming: ScheduledOccurrence[];
  /** Convenience slice for "Next 7 Days" widgets: dueToday + upcoming (0 <= daysUntil <= windowDays, NO overdue!) */
  next7Days: ScheduledOccurrence[];
}

/**
 * Single shared reminder source across Dashboard, Calendar, Plans, Insights, and Notifications.
 * Strictly separates Overdue (daysUntil < 0), Due Today (0), and Upcoming (1..windowDays).
 */
export function getReminderGroups(
  dataset: FinancialDataset,
  effectiveToday: string,
  windowDays = 7
): ReminderGroups {
  const currentMonth = getMonthKey(effectiveToday);
  const endDate = addDaysToLocalDate(effectiveToday, windowDays);
  const endMonth = getMonthKey(endDate);

  const carryOverOverdue = getUnpaidOverdueBeforeMonth(dataset, currentMonth, effectiveToday);
  const monthSet = enumerateMonthKeys(currentMonth, endMonth);

  const overdue: ScheduledOccurrence[] = [...carryOverOverdue];
  const dueToday: ScheduledOccurrence[] = [];
  const upcoming: ScheduledOccurrence[] = [];
  const seen = new Set<string>(carryOverOverdue.map((o) => o.occurrenceId));

  for (const mk of monthSet) {
    const occs = getScheduledOccurrencesForMonth(
      mk,
      dataset.subscriptions,
      dataset.recurringTemplates,
      dataset.transactions,
      effectiveToday
    );
    for (const occ of occs) {
      if (occ.status === 'paid' || seen.has(occ.occurrenceId)) continue;
      const daysUntil = diffDaysLocal(effectiveToday, occ.dueDate);
      if (daysUntil < 0) {
        seen.add(occ.occurrenceId);
        overdue.push({ ...occ, isRollingReminder: false });
      } else if (daysUntil === 0) {
        seen.add(occ.occurrenceId);
        dueToday.push({ ...occ, isRollingReminder: false });
      } else if (daysUntil <= windowDays) {
        seen.add(occ.occurrenceId);
        upcoming.push({ ...occ, isRollingReminder: mk !== currentMonth });
      }
    }
  }

  overdue.sort((a, b) => compareLocalDates(a.originalDueDate, b.originalDueDate));
  dueToday.sort((a, b) => compareLocalDates(a.originalDueDate, b.originalDueDate));
  upcoming.sort((a, b) => compareLocalDates(a.originalDueDate, b.originalDueDate));

  return {
    overdue,
    dueToday,
    upcoming,
    next7Days: [...dueToday, ...upcoming],
  };
}

/**
 * Rolling N-day reminder window (default 7 days) spanning month and year boundaries cleanly.
 * Strictly excludes past-due dates (0 <= daysUntil <= windowDays).
 */
export function getRollingReminderOccurrences(
  dataset: FinancialDataset,
  effectiveToday: string,
  windowDays = 7
): ScheduledOccurrence[] {
  return getReminderGroups(dataset, effectiveToday, windowDays).next7Days;
}

/**
 * Returns unpaid occurrences that should trigger a notification as of `effectiveToday`,
 * honoring each plan's configured `reminderDays` (1 | 3 | 7 | 14; recurring bills default to 7)
 * independently of the fixed 7-day dashboard widget.
 */
export function getDueNotificationOccurrences(
  dataset: FinancialDataset,
  effectiveToday: string
): ScheduledOccurrence[] {
  const maxLeadDays = 14;
  const groups = getReminderGroups(dataset, effectiveToday, maxLeadDays);
  const eligible: ScheduledOccurrence[] = [...groups.overdue, ...groups.dueToday];
  for (const occ of groups.upcoming) {
    const daysUntil = diffDaysLocal(effectiveToday, occ.dueDate);
    const leadDays = occ.reminderDays ?? 7;
    if (daysUntil >= 1 && daysUntil <= leadDays) {
      eligible.push(occ);
    }
  }
  return eligible;
}

/**
 * Calculates chronological carry-over history starting from the earliest month
 * containing relevant budget or actual transaction data.
 * Overall and per-category carry-overs are computed independently.
 */
export function calculateCarryOverHistory(
  transactions: Transaction[],
  budgets: FinancialDataset['budgets'],
  upToMonthKey: string,
  effectiveToday: string,
  categoryId?: CategoryId
): CarryOverEntry[] {
  const monthKeys = new Set<string>();
  monthKeys.add(upToMonthKey);

  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    if (compareLocalDates(tx.date, effectiveToday) > 0) continue;
    if (categoryId && tx.category !== categoryId) continue;
    monthKeys.add(getMonthKey(tx.date));
  }

  for (const [mk, cfg] of Object.entries(budgets)) {
    if (categoryId) {
      if (cfg.categoryBudgetsMinor[categoryId] !== undefined) {
        monthKeys.add(mk);
      }
    } else if (cfg.overallBudgetMinor !== undefined) {
      monthKeys.add(mk);
    }
  }

  const sorted = Array.from(monthKeys).sort(compareMonthKeys);
  const earliest = sorted[0];
  if (!earliest || compareMonthKeys(earliest, upToMonthKey) > 0) return [];

  const allMonths = enumerateMonthKeys(earliest, upToMonthKey);

  // Pre-aggregate actual qualifying expenses by monthKey
  const expensesByMonth = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    // Future-dated expenses must not count as actual expenditure before effective date
    if (compareLocalDates(tx.date, effectiveToday) > 0) continue;
    if (categoryId && tx.category !== categoryId) continue;
    const mk = getMonthKey(tx.date);
    expensesByMonth.set(mk, (expensesByMonth.get(mk) || 0) + tx.amountMinor);
  }

  const history: CarryOverEntry[] = [];
  let runningCarryOver = 0;

  for (const mk of allMonths) {
    const cfg = budgets[mk];
    const baseRaw = categoryId
      ? cfg?.categoryBudgetsMinor?.[categoryId]
      : cfg?.overallBudgetMinor;
    const hasBaseBudget = baseRaw !== undefined && Number.isFinite(baseRaw);
    const baseBudgetMinor = hasBaseBudget ? Math.round(baseRaw!) : 0;
    const actualExpenseMinor = expensesByMonth.get(mk) || 0;

    // Only carry over once a budget chain has started (hasBaseBudget or prior non-zero carry-over)
    const openingCarryOverMinor = runningCarryOver;
    const hasAnyBudgetInChain =
      hasBaseBudget || history.some((h) => h.hasBaseBudget);

    const effectiveBudgetMinor = baseBudgetMinor + openingCarryOverMinor;
    const closingBalanceMinor = hasAnyBudgetInChain
      ? effectiveBudgetMinor - actualExpenseMinor
      : 0;

    runningCarryOver = hasAnyBudgetInChain ? closingBalanceMinor : 0;

    history.push({
      monthKey: mk,
      hasBaseBudget,
      baseBudgetMinor,
      openingCarryOverMinor,
      effectiveBudgetMinor,
      actualExpenseMinor,
      closingBalanceMinor,
      nextMonthCarryOverMinor: runningCarryOver,
    });
  }

  return history;
}

/**
 * Exact month-end forecast formula (TEST 04 & TEST 05):
 * Projected = (Non-recurring spend so far / current day) * daysInMonth + all recurring/sub obligations for month.
 */
export function calculateMonthEndForecast(params: {
  monthKey: string;
  effectiveToday: string;
  nonRecurringSpendSoFarMinor: number;
  recurringScheduledTotalMinor: number;
  actualExpenseMinor: number;
}): number {
  const { monthKey, effectiveToday, nonRecurringSpendSoFarMinor, recurringScheduledTotalMinor, actualExpenseMinor } =
    params;
  const todayMonthKey = getMonthKey(effectiveToday);
  const daysInMonth = getDaysInMonthKey(monthKey);

  // Completed month: return actual final expenditure
  if (compareMonthKeys(monthKey, todayMonthKey) < 0) {
    return actualExpenseMinor;
  }

  // Future month: return known scheduled commitments only
  if (compareMonthKeys(monthKey, todayMonthKey) > 0) {
    return recurringScheduledTotalMinor;
  }

  const currentDay = getElapsedDaysInMonth(monthKey, effectiveToday);
  if (currentDay <= 0) return recurringScheduledTotalMinor;

  const projectedNonRecurring = Math.round((nonRecurringSpendSoFarMinor / currentDay) * daysInMonth);
  return projectedNonRecurring + recurringScheduledTotalMinor;
}

/**
 * Computes conservative daily allowance rounded down to the nearest paisa.
 */
export function computeDailyAllowance(availableMinor: number, remainingDays: number): number {
  if (remainingDays <= 0 || availableMinor <= 0) return 0;
  return Math.floor(availableMinor / remainingDays);
}

/**
 * Single source of truth for an entire month's financial state.
 * Every dashboard card, chart, budget, forecast, calendar, and simulator uses this.
 */
export function computeMonthSnapshot(
  dataset: FinancialDataset,
  monthKey: string,
  effectiveToday: string
): MonthSnapshot {
  const todayMonthKey = getMonthKey(effectiveToday);
  const isCompletedMonth = compareMonthKeys(monthKey, todayMonthKey) < 0;
  const isFutureMonth = compareMonthKeys(monthKey, todayMonthKey) > 0;
  const isCurrentMonth = monthKey === todayMonthKey;

  const daysInMonth = getDaysInMonthKey(monthKey);
  const currentDay = isCompletedMonth
    ? daysInMonth
    : isFutureMonth
    ? 0
    : getElapsedDaysInMonth(monthKey, effectiveToday);
  const remainingDays = isCompletedMonth
    ? 0
    : isFutureMonth
    ? daysInMonth
    : getRemainingDaysInMonth(monthKey, effectiveToday);

  // Transactions in this month separated into effective actuals vs future-dated
  const monthTransactions: Transaction[] = [];
  const futureTransactions: Transaction[] = [];
  let incomeMinor = 0;
  let actualExpenseMinor = 0;
  let nonRecurringExpenseMinor = 0;
  let recurringPaidMinor = 0;
  const categoryTotalsMinor: Record<string, number> = {};

  for (const tx of dataset.transactions) {
    if (getMonthKey(tx.date) !== monthKey) continue;
    if (compareLocalDates(tx.date, effectiveToday) > 0) {
      futureTransactions.push(tx);
      continue;
    }
    monthTransactions.push(tx);
    if (tx.type === 'income') {
      incomeMinor += tx.amountMinor;
    } else {
      actualExpenseMinor += tx.amountMinor;
      categoryTotalsMinor[tx.category] = (categoryTotalsMinor[tx.category] || 0) + tx.amountMinor;
      if (tx.occurrenceId || tx.subscriptionId || tx.recurringTemplateId) {
        recurringPaidMinor += tx.amountMinor;
      } else {
        nonRecurringExpenseMinor += tx.amountMinor;
      }
    }
  }

  monthTransactions.sort((a, b) => compareLocalDates(b.date, a.date));
  futureTransactions.sort((a, b) => compareLocalDates(a.date, b.date));

  // Scheduled recurring occurrences for this month (paid + unpaid)
  const occurrences = getScheduledOccurrencesForMonth(
    monthKey,
    dataset.subscriptions,
    dataset.recurringTemplates,
    dataset.transactions,
    effectiveToday
  );

  // Unpaid commitments for Smart Safe to Spend (avoid double counting paid items!)
  // Forecast outflow = actual recurring payments in this month + unpaid obligations still payable in this month.
  let unpaidSubscriptionsInRemainingMonthMinor = 0;
  let unpaidRecurringInRemainingMonthMinor = 0;
  let unpaidOverdueCommitmentsMinor = 0;
  let recurringScheduledTotalMinor = recurringPaidMinor;

  for (const occ of occurrences) {
    if (occ.status === 'paid') continue;

    recurringScheduledTotalMinor += occ.amountMinor;
    if (occ.status === 'overdue') {
      unpaidOverdueCommitmentsMinor += occ.amountMinor;
    } else if (occ.sourceType === 'subscription') {
      unpaidSubscriptionsInRemainingMonthMinor += occ.amountMinor;
    } else {
      unpaidRecurringInRemainingMonthMinor += occ.amountMinor;
    }
  }

  // Carry outstanding unpaid overdue obligations across month & year boundaries until resolved.
  // Each obligation is counted ONCE (never double counted with current month dues, reserves, or carry-over).
  const priorOverdue = !isCompletedMonth
    ? getUnpaidOverdueBeforeMonth(dataset, monthKey, effectiveToday)
    : [];
  const seenOverdueIds = new Set(occurrences.map((o) => o.occurrenceId));
  for (const ov of priorOverdue) {
    if (seenOverdueIds.has(ov.occurrenceId)) continue;
    seenOverdueIds.add(ov.occurrenceId);
    unpaidOverdueCommitmentsMinor += ov.amountMinor;
  }

  // Reserved unpaid monthly savings contributions
  let reservedUnpaidSavingsMinor = 0;
  if (!isCompletedMonth) {
    for (const goal of dataset.savingsGoals) {
      const reserve = goal.monthlyReserveMinor || 0;
      if (reserve <= 0) continue;
      if (goal.currentSavedMinor >= goal.targetAmountMinor) continue;
      const alreadyPaidThisMonth = goal.monthlyPaidReserves?.[monthKey] || 0;
      reservedUnpaidSavingsMinor += Math.max(0, reserve - alreadyPaidThisMonth);
    }
  }

  const totalUnpaidCommitmentsMinor =
    unpaidSubscriptionsInRemainingMonthMinor +
    unpaidRecurringInRemainingMonthMinor +
    unpaidOverdueCommitmentsMinor;

  // Carry-over history (overall)
  const carryOverHistory = calculateCarryOverHistory(
    dataset.transactions,
    dataset.budgets,
    monthKey,
    effectiveToday
  );
  const currentCarry = carryOverHistory.find((c) => c.monthKey === monthKey);
  const hasOverallBudget = carryOverHistory.some((c) => c.hasBaseBudget);
  const overallBaseBudgetMinor = currentCarry?.baseBudgetMinor ?? 0;
  const openingCarryOverMinor = currentCarry?.openingCarryOverMinor ?? 0;
  const effectiveBudgetMinor = hasOverallBudget
    ? currentCarry?.effectiveBudgetMinor ?? 0
    : 0;

  const remainingBudgetMinor = hasOverallBudget
    ? effectiveBudgetMinor - actualExpenseMinor
    : 0;
  const budgetUtilizationPercent = hasOverallBudget
    ? effectiveBudgetMinor > 0
      ? safePercent(actualExpenseMinor, effectiveBudgetMinor)
      : actualExpenseMinor > 0
      ? 100
      : 0
    : null;
  const budgetAlertLevel = calculateBudgetAlertLevelFromAmounts(
    actualExpenseMinor,
    effectiveBudgetMinor,
    hasOverallBudget
  );
  const budgetDeficitMinor = hasOverallBudget && remainingBudgetMinor < 0 ? Math.abs(remainingBudgetMinor) : 0;

  // Smart Safe to Spend balance
  const smartAvailableBalanceMinor = hasOverallBudget
    ? remainingBudgetMinor - totalUnpaidCommitmentsMinor - reservedUnpaidSavingsMinor
    : 0;
  const smartDeficitMinor =
    hasOverallBudget && smartAvailableBalanceMinor < 0 ? Math.abs(smartAvailableBalanceMinor) : 0;

  const standardSafeToSpendMinor = hasOverallBudget
    ? computeDailyAllowance(remainingBudgetMinor, remainingDays)
    : 0;
  const smartSafeToSpendMinor = hasOverallBudget
    ? computeDailyAllowance(smartAvailableBalanceMinor, remainingDays)
    : 0;

  // Month-end forecast
  const projectedMonthEndSpendMinor = calculateMonthEndForecast({
    monthKey,
    effectiveToday,
    nonRecurringSpendSoFarMinor: nonRecurringExpenseMinor,
    recurringScheduledTotalMinor,
    actualExpenseMinor,
  });

  const projectedSurplusDeficitMinor = hasOverallBudget
    ? effectiveBudgetMinor - projectedMonthEndSpendMinor
    : 0;
  const projectedOverspendingMinor =
    hasOverallBudget && projectedMonthEndSpendMinor > effectiveBudgetMinor
      ? projectedMonthEndSpendMinor - effectiveBudgetMinor
      : 0;

  // Estimated budget exhaustion date
  let estimatedExhaustionDate: string | null = null;
  if (isCurrentMonth && hasOverallBudget && remainingBudgetMinor > 0 && currentDay > 0) {
    const dailyRate = nonRecurringExpenseMinor / currentDay;
    if (dailyRate > 0) {
      const daysUntilExhausted = Math.ceil(remainingBudgetMinor / dailyRate);
      if (daysUntilExhausted <= remainingDays) {
        estimatedExhaustionDate = addDaysToLocalDate(effectiveToday, daysUntilExhausted);
      }
    }
  }

  const recommendedDailyAdjustmentMinor =
    hasOverallBudget && projectedOverspendingMinor > 0 && remainingDays > 0
      ? Math.ceil(projectedOverspendingMinor / remainingDays)
      : 0;

  // Net cash flow & savings rate
  const netCashFlowMinor = incomeMinor - actualExpenseMinor;
  const savingsRatePercent = incomeMinor > 0 ? safePercent(netCashFlowMinor, incomeMinor) : null;

  // Subscription metrics
  const subMetrics = calculateSubscriptionMetrics(
    dataset.subscriptions,
    effectiveToday,
    dataset.transactions
  );

  // Category budget statuses (independent carry-over per category)
  const categoryIds = new Set<string>([
    ...EXPENSE_CATEGORY_IDS,
    ...dataset.customCategories.filter((c) => c.type === 'expense').map((c) => c.id),
    ...Object.keys(categoryTotalsMinor),
  ]);
  const categoryStatuses: Record<string, CategoryBudgetStatus> = {};

  for (const catId of categoryIds) {
    const catHistory = calculateCarryOverHistory(
      dataset.transactions,
      dataset.budgets,
      monthKey,
      effectiveToday,
      catId
    );
    const catEntry = catHistory.find((c) => c.monthKey === monthKey);
    const hasCatBudget = catEntry ? catHistory.some((c) => c.hasBaseBudget) : false;
    const catBase = catEntry?.baseBudgetMinor ?? 0;
    const catOpening = catEntry?.openingCarryOverMinor ?? 0;
    const catEffective = hasCatBudget ? catEntry?.effectiveBudgetMinor ?? 0 : 0;
    const catSpent = categoryTotalsMinor[catId] || 0;
    const catClosing = hasCatBudget ? catEffective - catSpent : 0;
    const catUtil = hasCatBudget
      ? catEffective > 0
        ? safePercent(catSpent, catEffective)
        : catSpent > 0
        ? 100
        : 0
      : null;
    const catAlert = calculateBudgetAlertLevelFromAmounts(
      catSpent,
      catEffective,
      hasCatBudget
    );
    const catDeficit = hasCatBudget && catClosing < 0 ? Math.abs(catClosing) : 0;

    // Velocity-based predictive warning
    const catProjected =
      isCurrentMonth && currentDay > 0
        ? Math.round((catSpent / currentDay) * daysInMonth)
        : catSpent;
    const timeProgressPct = isCurrentMonth && daysInMonth > 0 ? (currentDay / daysInMonth) * 100 : 100;
    const isVelocityWarning =
      isCurrentMonth &&
      hasCatBudget &&
      catEffective > 0 &&
      catUtil !== null &&
      catUtil < 80 &&
      catUtil >= 40 &&
      catUtil > timeProgressPct * 1.25 &&
      catProjected > catEffective;

    categoryStatuses[catId] = {
      categoryId: catId,
      hasBaseBudget: hasCatBudget,
      baseBudgetMinor: catBase,
      openingCarryOverMinor: catOpening,
      effectiveBudgetMinor: catEffective,
      actualExpenseMinor: catSpent,
      closingBalanceMinor: catClosing,
      utilizationPercent: catUtil,
      alertLevel: catAlert,
      deficitMinor: catDeficit,
      projectedSpendMinor: catProjected,
      isVelocityWarning,
    };
  }

  const plannedInMonth = dataset.plannedPurchases.filter(
    (p) => getMonthKey(p.plannedDate) === monthKey
  );

  return {
    monthKey,
    isCompletedMonth,
    isFutureMonth,
    isCurrentMonth,
    daysInMonth,
    currentDay,
    remainingDays,
    incomeMinor,
    actualExpenseMinor,
    nonRecurringExpenseMinor,
    recurringPaidMinor,
    recurringScheduledTotalMinor,
    unpaidRecurringInRemainingMonthMinor,
    unpaidSubscriptionsInRemainingMonthMinor,
    unpaidOverdueCommitmentsMinor,
    reservedUnpaidSavingsMinor,
    totalUnpaidCommitmentsMinor,
    netCashFlowMinor,
    savingsRatePercent,
    hasOverallBudget,
    overallBaseBudgetMinor,
    openingCarryOverMinor,
    effectiveBudgetMinor,
    remainingBudgetMinor,
    budgetUtilizationPercent,
    budgetAlertLevel,
    budgetDeficitMinor,
    smartAvailableBalanceMinor,
    smartDeficitMinor,
    standardSafeToSpendMinor,
    smartSafeToSpendMinor,
    projectedMonthEndSpendMinor,
    projectedSurplusDeficitMinor,
    projectedOverspendingMinor,
    estimatedExhaustionDate,
    recommendedDailyAdjustmentMinor,
    monthlySubscriptionBurnMinor: subMetrics.monthlyBurnMinor,
    annualSubscriptionCommitmentMinor: subMetrics.annualCommitmentMinor,
    categoryStatuses,
    categoryTotalsMinor,
    occurrences,
    carryOverHistory,
    monthTransactions,
    futureTransactions,
    plannedInMonth,
  };
}

/**
 * What-If Purchase Simulator ("Can I Afford It?") — TEST 06
 * Adds the hypothetical purchase cost ONCE to remaining budget, smart available balance,
 * and month-end projected spend. Never extrapolates as daily spending.
 * Caps comfortable spending by BOTH overall Smart Available Balance AND remaining category budget.
 */
export function simulatePurchase(
  input: PurchaseSimulationInput,
  snapshot: MonthSnapshot,
  savingsGoals: FinancialDataset['savingsGoals'] = []
): PurchaseSimulationResult {
  if (!input.date || !parseLocalDate(input.date)) {
    return {
      supported: false,
      blockedReason: 'invalid_date',
      simulatedMonthKey: snapshot.monthKey,
      verdict: 'caution',
      reasons: ['invalid_date'],
      maxAffordableMinor: 0,
      maxAffordableOverallMinor: 0,
      maxAffordableCategoryMinor: null,
      before: {
        remainingBudgetMinor: snapshot.remainingBudgetMinor,
        smartAvailableMinor: snapshot.smartAvailableBalanceMinor,
        standardSafeToSpendMinor: snapshot.standardSafeToSpendMinor,
        smartSafeToSpendMinor: snapshot.smartSafeToSpendMinor,
        projectedSpendMinor: snapshot.projectedMonthEndSpendMinor,
        projectedSurplusDeficitMinor: snapshot.projectedSurplusDeficitMinor,
        categoryRemainingMinor: null,
        categoryUtilizationPercent: null,
        upcomingCommitmentsMinor: snapshot.totalUnpaidCommitmentsMinor,
      },
      after: {
        remainingBudgetMinor: snapshot.remainingBudgetMinor,
        smartAvailableMinor: snapshot.smartAvailableBalanceMinor,
        standardSafeToSpendMinor: snapshot.standardSafeToSpendMinor,
        smartSafeToSpendMinor: snapshot.smartSafeToSpendMinor,
        projectedSpendMinor: snapshot.projectedMonthEndSpendMinor,
        projectedSurplusDeficitMinor: snapshot.projectedSurplusDeficitMinor,
        categoryRemainingMinor: null,
        categoryUtilizationPercent: null,
        upcomingCommitmentsMinor: snapshot.totalUnpaidCommitmentsMinor,
      },
      savingsGoalImpact: null,
    };
  }

  if (snapshot.isCompletedMonth) {
    return {
      supported: false,
      blockedReason: 'completed_month',
      simulatedMonthKey: snapshot.monthKey,
      verdict: 'caution',
      reasons: ['completed_month'],
      maxAffordableMinor: 0,
      maxAffordableOverallMinor: 0,
      maxAffordableCategoryMinor: null,
      before: {
        remainingBudgetMinor: snapshot.remainingBudgetMinor,
        smartAvailableMinor: snapshot.smartAvailableBalanceMinor,
        standardSafeToSpendMinor: snapshot.standardSafeToSpendMinor,
        smartSafeToSpendMinor: snapshot.smartSafeToSpendMinor,
        projectedSpendMinor: snapshot.projectedMonthEndSpendMinor,
        projectedSurplusDeficitMinor: snapshot.projectedSurplusDeficitMinor,
        categoryRemainingMinor: null,
        categoryUtilizationPercent: null,
        upcomingCommitmentsMinor: snapshot.totalUnpaidCommitmentsMinor,
      },
      after: {
        remainingBudgetMinor: snapshot.remainingBudgetMinor,
        smartAvailableMinor: snapshot.smartAvailableBalanceMinor,
        standardSafeToSpendMinor: snapshot.standardSafeToSpendMinor,
        smartSafeToSpendMinor: snapshot.smartSafeToSpendMinor,
        projectedSpendMinor: snapshot.projectedMonthEndSpendMinor,
        projectedSurplusDeficitMinor: snapshot.projectedSurplusDeficitMinor,
        categoryRemainingMinor: null,
        categoryUtilizationPercent: null,
        upcomingCommitmentsMinor: snapshot.totalUnpaidCommitmentsMinor,
      },
      savingsGoalImpact: null,
    };
  }

  const purchaseMinor = Math.max(0, Math.round(input.amountMinor));
  const remDays = Math.max(1, snapshot.remainingDays);

  const beforeRemaining = snapshot.remainingBudgetMinor;
  const beforeSmartAvail = snapshot.smartAvailableBalanceMinor;
  const beforeStdDaily = snapshot.standardSafeToSpendMinor;
  const beforeSmartDaily = snapshot.smartSafeToSpendMinor;
  const beforeProjected = snapshot.projectedMonthEndSpendMinor;
  const beforeProjectedSurplus = snapshot.projectedSurplusDeficitMinor;

  const catStatus = snapshot.categoryStatuses[input.category];
  const hasCatBudget = Boolean(catStatus?.hasBaseBudget);
  const beforeCatRem = hasCatBudget ? catStatus.effectiveBudgetMinor - catStatus.actualExpenseMinor : null;
  const beforeCatUtil = hasCatBudget ? catStatus.utilizationPercent : null;

  const afterRemaining = beforeRemaining - purchaseMinor;
  const afterSmartAvail = beforeSmartAvail - purchaseMinor;
  const afterStdDaily = snapshot.hasOverallBudget ? computeDailyAllowance(afterRemaining, remDays) : 0;
  const afterSmartDaily = snapshot.hasOverallBudget ? computeDailyAllowance(afterSmartAvail, remDays) : 0;
  const afterProjected = beforeProjected + purchaseMinor;
  const afterProjectedSurplus = snapshot.hasOverallBudget
    ? snapshot.effectiveBudgetMinor - afterProjected
    : 0;

  const afterCatRem = beforeCatRem !== null ? beforeCatRem - purchaseMinor : null;
  const afterCatUtil =
    hasCatBudget && catStatus.effectiveBudgetMinor > 0
      ? safePercent(catStatus.actualExpenseMinor + purchaseMinor, catStatus.effectiveBudgetMinor)
      : hasCatBudget && purchaseMinor > 0
      ? 100
      : null;

  // Cap comfortable spending by BOTH overall available funds AND remaining category budget
  const maxAffordableOverallMinor = snapshot.hasOverallBudget
    ? Math.max(0, beforeSmartAvail)
    : Math.max(0, snapshot.netCashFlowMinor);
  const maxAffordableCategoryMinor = beforeCatRem !== null ? Math.max(0, beforeCatRem) : null;
  const maxAffordableMinor =
    maxAffordableCategoryMinor !== null
      ? Math.min(maxAffordableOverallMinor, maxAffordableCategoryMinor)
      : maxAffordableOverallMinor;

  const reasons: string[] = [];
  let verdict: PurchaseSimulationResult['verdict'] = 'comfortable';

  if (!snapshot.hasOverallBudget) {
    if (snapshot.incomeMinor > 0 && purchaseMinor > Math.max(0, snapshot.netCashFlowMinor)) {
      verdict = 'over_budget';
      reasons.push('exceeds_cashflow');
    } else {
      verdict = 'caution';
      reasons.push('no_budget_configured');
    }
  } else if (afterSmartAvail < 0) {
    verdict = 'over_budget';
    reasons.push('exceeds_smart_balance');
  } else {
    if (afterProjected > snapshot.effectiveBudgetMinor) {
      verdict = 'caution';
      reasons.push('pushes_forecast_over_budget');
    }
    if (afterCatRem !== null && afterCatRem < 0) {
      verdict = 'caution';
      reasons.push('exceeds_category_budget');
    }
    if (beforeSmartDaily > 0 && afterSmartDaily < beforeSmartDaily * 0.5) {
      verdict = 'caution';
      reasons.push('reduces_daily_flexibility');
    }
    if (verdict === 'comfortable') {
      reasons.push('fits_within_safe_spend');
    }
  }

  let savingsGoalImpact: PurchaseSimulationResult['savingsGoalImpact'] = null;
  const activeGoal = savingsGoals.find((g) => g.currentSavedMinor < g.targetAmountMinor && (g.monthlyReserveMinor || 0) > 0);
  if (activeGoal && activeGoal.monthlyReserveMinor && purchaseMinor > 0) {
    const reserveCovered = afterSmartAvail >= 0;
    const delayMonths = Math.max(0, Math.round((purchaseMinor / activeGoal.monthlyReserveMinor) * 10) / 10);
    savingsGoalImpact = {
      goalName: activeGoal.name,
      delayMonths: reserveCovered ? 0 : delayMonths,
      reserveCovered,
    };
  }

  return {
    supported: true,
    simulatedMonthKey: snapshot.monthKey,
    verdict,
    reasons,
    maxAffordableMinor,
    maxAffordableOverallMinor,
    maxAffordableCategoryMinor,
    before: {
      remainingBudgetMinor: beforeRemaining,
      smartAvailableMinor: beforeSmartAvail,
      standardSafeToSpendMinor: beforeStdDaily,
      smartSafeToSpendMinor: beforeSmartDaily,
      projectedSpendMinor: beforeProjected,
      projectedSurplusDeficitMinor: beforeProjectedSurplus,
      categoryRemainingMinor: beforeCatRem,
      categoryUtilizationPercent: beforeCatUtil,
      upcomingCommitmentsMinor: snapshot.totalUnpaidCommitmentsMinor,
    },
    after: {
      remainingBudgetMinor: afterRemaining,
      smartAvailableMinor: afterSmartAvail,
      standardSafeToSpendMinor: afterStdDaily,
      smartSafeToSpendMinor: afterSmartDaily,
      projectedSpendMinor: afterProjected,
      projectedSurplusDeficitMinor: afterProjectedSurplus,
      categoryRemainingMinor: afterCatRem,
      categoryUtilizationPercent: afterCatUtil,
      upcomingCommitmentsMinor: snapshot.totalUnpaidCommitmentsMinor,
    },
    savingsGoalImpact,
  };
}

/**
 * Convenience wrapper that evaluates the simulation against the PROPOSED DATE's month snapshot.
 */
export function simulatePurchaseForDate(
  input: PurchaseSimulationInput,
  dataset: FinancialDataset,
  effectiveToday: string
): PurchaseSimulationResult {
  const targetMonth = parseLocalDate(input.date) ? getMonthKey(input.date) : getMonthKey(effectiveToday);
  const snapshot = computeMonthSnapshot(dataset, targetMonth, effectiveToday);
  return simulatePurchase(input, snapshot, dataset.savingsGoals);
}

/**
 * Explainable Financial Health Score (0-100) — budgeting indicator, not a credit score.
 * Weights: Budget adherence (30), Savings rate (25), Spending consistency (15),
 * Subscription affordability (15), Upcoming bill coverage (15).
 */
export function calculateFinancialHealthScore(
  dataset: FinancialDataset,
  snapshot: MonthSnapshot
): FinancialHealthScore {
  const components: FinancialHealthComponent[] = [];
  const hasAnyTx = dataset.transactions.length > 0;

  if (!hasAnyTx && !snapshot.hasOverallBudget) {
    return {
      overallScore: null,
      provisional: false,
      insufficientData: true,
      components: [],
      strongestArea: null,
      attentionArea: null,
    };
  }

  // 1. Budget adherence (30)
  if (snapshot.hasOverallBudget && snapshot.budgetUtilizationPercent !== null) {
    const util = snapshot.budgetUtilizationPercent;
    let score = 30;
    let reason = 'Within target monthly budget.';
    let suggestion = 'Maintain current spending pace.';
    let reasonKey = 'hs_reason_budget_on_track';
    let suggestionKey = 'hs_sug_budget_maintain';
    const params: Record<string, string | number> = { pct: formatUtilizationPercent(util) };
    if (util > 100) {
      score = Math.max(0, Math.round(30 - (util - 100) * 0.75));
      reason = `Budget exceeded at ${formatUtilizationPercent(util)}.`;
      suggestion = 'Pause discretionary categories or revise next month’s plan.';
      reasonKey = 'hs_reason_budget_exceeded';
      suggestionKey = 'hs_sug_budget_exceeded';
    } else if (util === 100) {
      score = 16;
      reason = 'Budget limit reached at 100%.';
      suggestion = 'Avoid discretionary spend for the rest of the month.';
      reasonKey = 'hs_reason_budget_limit';
      suggestionKey = 'hs_sug_budget_limit';
    } else if (util >= 80) {
      score = Math.round(24 - ((util - 80) / 20) * 8);
      reason = `Approaching budget limit (${formatUtilizationPercent(util)} used).`;
      suggestion = 'Keep daily spend below Smart Safe to Spend.';
      reasonKey = 'hs_reason_budget_near';
      suggestionKey = 'hs_sug_budget_near';
    } else if (snapshot.projectedOverspendingMinor > 0) {
      score = 22;
      reason = 'Currently under budget, but month-end forecast exceeds target.';
      suggestion = 'Trim daily non-recurring expenses to stay on track.';
      reasonKey = 'hs_reason_budget_forecast_over';
      suggestionKey = 'hs_sug_budget_forecast_over';
    } else {
      score = 28;
      reason = `${util.toFixed(0)}% of effective budget used with forecast on track.`;
    }
    components.push({
      key: 'budgetAdherence',
      score,
      maxScore: 30,
      available: true,
      reason,
      suggestion,
      reasonKey,
      suggestionKey,
      params,
    });
  } else {
    components.push({
      key: 'budgetAdherence',
      score: 0,
      maxScore: 30,
      available: false,
      reason: 'No monthly budget configured.',
      suggestion: 'Set a monthly budget to unlock adherence tracking.',
      reasonKey: 'hs_reason_budget_missing',
      suggestionKey: 'hs_sug_budget_missing',
    });
  }

  // 2. Savings rate (25)
  if (snapshot.incomeMinor > 0 && snapshot.savingsRatePercent !== null) {
    const sr = snapshot.savingsRatePercent;
    let score = 0;
    let reason = '';
    let suggestion = 'Aim to save at least 20% of monthly income.';
    let reasonKey = 'hs_reason_savings_moderate';
    let suggestionKey = 'hs_sug_savings_aim';
    const params: Record<string, string | number> = { pct: sr.toFixed(1) };
    if (sr >= 30) {
      score = 25;
      reason = `Strong ${sr.toFixed(1)}% savings rate this month.`;
      suggestion = 'Allocate surplus toward a savings goal.';
      reasonKey = 'hs_reason_savings_strong';
      suggestionKey = 'hs_sug_savings_strong';
    } else if (sr >= 20) {
      score = 21;
      reason = `Healthy ${sr.toFixed(1)}% savings rate.`;
      suggestion = 'Consider increasing automated goal reserves.';
      reasonKey = 'hs_reason_savings_healthy';
      suggestionKey = 'hs_sug_savings_healthy';
    } else if (sr >= 10) {
      score = 15;
      reason = `Moderate ${sr.toFixed(1)}% savings rate.`;
    } else if (sr >= 0) {
      score = 8;
      reason = `Tight ${sr.toFixed(1)}% savings buffer.`;
      reasonKey = 'hs_reason_savings_tight';
    } else {
      score = 0;
      reason = `Expenses exceed income (${sr.toFixed(1)}%).`;
      suggestion = 'Reduce non-essential spend or review recurring bills.';
      reasonKey = 'hs_reason_savings_negative';
      suggestionKey = 'hs_sug_savings_negative';
    }
    components.push({
      key: 'savingsRate',
      score,
      maxScore: 25,
      available: true,
      reason,
      suggestion,
      reasonKey,
      suggestionKey,
      params,
    });
  } else {
    components.push({
      key: 'savingsRate',
      score: 0,
      maxScore: 25,
      available: false,
      reason: 'No income recorded this month.',
      suggestion: 'Record salary or allowance to measure savings rate.',
      reasonKey: 'hs_reason_savings_missing',
      suggestionKey: 'hs_sug_savings_missing',
    });
  }

  // 3. Spending consistency (15)
  const expenseTxs = snapshot.monthTransactions.filter((t) => t.type === 'expense');
  if (expenseTxs.length >= 4) {
    const byDay = new Map<string, number>();
    for (const tx of expenseTxs) {
      byDay.set(tx.date, (byDay.get(tx.date) || 0) + tx.amountMinor);
    }
    const vals = Array.from(byDay.values());
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / vals.length;
    const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
    const score = Math.max(3, Math.min(15, Math.round(15 - Math.max(0, cv - 0.5) * 8)));
    const steady = cv < 0.8;
    components.push({
      key: 'spendingConsistency',
      score,
      maxScore: 15,
      available: true,
      reason: steady ? 'Steady daily spending cadence.' : 'Large spending spikes detected.',
      suggestion: steady ? 'Great pacing across the month.' : 'Plan large purchases ahead with Can I Afford It?.',
      reasonKey: steady ? 'hs_reason_cons_steady' : 'hs_reason_cons_spikes',
      suggestionKey: steady ? 'hs_sug_cons_steady' : 'hs_sug_cons_spikes',
    });
  } else {
    components.push({
      key: 'spendingConsistency',
      score: 0,
      maxScore: 15,
      available: false,
      reason: 'Need at least 4 expense entries this month.',
      suggestion: 'Keep logging expenses to measure consistency.',
      reasonKey: 'hs_reason_cons_missing',
      suggestionKey: 'hs_sug_cons_missing',
    });
  }

  // 4. Subscription affordability (15)
  const baseDenom =
    snapshot.incomeMinor > 0
      ? snapshot.incomeMinor
      : snapshot.hasOverallBudget && snapshot.effectiveBudgetMinor > 0
      ? snapshot.effectiveBudgetMinor
      : 0;
  if (baseDenom > 0) {
    const subRatio = (snapshot.monthlySubscriptionBurnMinor / baseDenom) * 100;
    const basis = snapshot.incomeMinor > 0 ? 'income' : 'budget';
    let score = 15;
    let reason = `Subscriptions take ${subRatio.toFixed(1)}% of ${basis}.`;
    let suggestion = 'Review subscriptions once every quarter.';
    let suggestionKey = 'hs_sug_sub_review';
    if (subRatio > 25) {
      score = 4;
      suggestion = 'Use the Savings Simulator to pause low-value subscriptions.';
      suggestionKey = 'hs_sug_sub_high';
    } else if (subRatio > 15) {
      score = 9;
      suggestion = 'Trim overlapping streaming or utility plans.';
      suggestionKey = 'hs_sug_sub_mid';
    } else if (subRatio > 10) {
      score = 12;
    }
    components.push({
      key: 'subscriptionAffordability',
      score,
      maxScore: 15,
      available: true,
      reason,
      suggestion,
      reasonKey: basis === 'income' ? 'hs_reason_sub_income' : 'hs_reason_sub_budget',
      suggestionKey,
      params: { pct: subRatio.toFixed(1) },
    });
  } else {
    components.push({
      key: 'subscriptionAffordability',
      score: 0,
      maxScore: 15,
      available: false,
      reason: 'Add income or a budget to evaluate subscription share.',
      suggestion: 'Set a monthly budget first.',
      reasonKey: 'hs_reason_sub_missing',
      suggestionKey: 'hs_sug_sub_missing',
    });
  }

  // 5. Upcoming bill coverage (15)
  if (snapshot.hasOverallBudget || snapshot.incomeMinor > 0) {
    const unpaid = snapshot.totalUnpaidCommitmentsMinor;
    const cushion = snapshot.hasOverallBudget ? snapshot.remainingBudgetMinor : snapshot.netCashFlowMinor;
    let score = 15;
    let reason = 'All upcoming commitments are comfortably covered.';
    let suggestion = 'Keep reserving funds for annual renewals.';
    let reasonKey = 'hs_reason_bill_covered';
    let suggestionKey = 'hs_sug_bill_reserve';
    if (unpaid === 0) {
      score = 15;
      reason = 'No unpaid commitments remaining this month.';
      reasonKey = 'hs_reason_bill_none';
    } else if (cushion >= unpaid * 1.5) {
      score = 15;
    } else if (cushion >= unpaid) {
      score = 11;
      reason = 'Upcoming bills are covered, though cushion is modest.';
      reasonKey = 'hs_reason_bill_modest';
    } else if (cushion > 0) {
      score = Math.max(2, Math.round((cushion / unpaid) * 10));
      reason = 'Remaining funds fall short of upcoming commitments.';
      suggestion = 'Delay discretionary spending until renewals clear.';
      reasonKey = 'hs_reason_bill_short';
      suggestionKey = 'hs_sug_bill_short';
    } else {
      score = 0;
      reason = 'No remaining balance to cover upcoming commitments.';
      suggestion = 'Prioritize essential bills and adjust next month’s budget.';
      reasonKey = 'hs_reason_bill_empty';
      suggestionKey = 'hs_sug_bill_empty';
    }
    components.push({
      key: 'billCoverage',
      score,
      maxScore: 15,
      available: true,
      reason,
      suggestion,
      reasonKey,
      suggestionKey,
    });
  } else {
    components.push({
      key: 'billCoverage',
      score: 0,
      maxScore: 15,
      available: false,
      reason: 'Insufficient budget or income context.',
      suggestion: 'Set up your income or budget to evaluate coverage.',
      reasonKey: 'hs_reason_bill_missing',
      suggestionKey: 'hs_sug_bill_missing',
    });
  }

  const availableComps = components.filter((c) => c.available);
  if (availableComps.length === 0) {
    return {
      overallScore: null,
      provisional: false,
      insufficientData: true,
      components,
      strongestArea: null,
      attentionArea: null,
    };
  }

  const earned = availableComps.reduce((s, c) => s + c.score, 0);
  const possible = availableComps.reduce((s, c) => s + c.maxScore, 0);
  const normalized = Math.max(0, Math.min(100, Math.round((earned / possible) * 100)));
  const provisional = availableComps.length < components.length;

  const sortedByRatio = [...availableComps].sort(
    (a, b) => b.score / b.maxScore - a.score / a.maxScore
  );

  return {
    overallScore: normalized,
    provisional,
    insufficientData: false,
    components,
    strongestArea: sortedByRatio[0]?.key || null,
    attentionArea: sortedByRatio[sortedByRatio.length - 1]?.key || null,
  };
}

/**
 * Generates dynamic, grounded insights using equivalent elapsed time periods,
 * weekend vs weekday daily averages, anomaly detection, and recurring candidates.
 */
export function detectInsights(
  dataset: FinancialDataset,
  monthKey: string,
  effectiveToday: string,
  formatAmount: (minor: number) => string
): InsightItem[] {
  const insights: InsightItem[] = [];
  const snapshot = computeMonthSnapshot(dataset, monthKey, effectiveToday);
  const prevMonthKey = addMonthsToMonthKey(monthKey, -1);

  // Equivalent elapsed day comparison vs previous month
  const elapsedDay = snapshot.isCurrentMonth ? snapshot.currentDay : snapshot.daysInMonth;
  const prevDaysInMonth = getDaysInMonthKey(prevMonthKey);
  const compareEndDay = Math.min(elapsedDay, prevDaysInMonth);

  const prevCatTotals: Record<string, number> = {};
  let prevExpenseEquivalent = 0;
  let prevIncomeEquivalent = 0;
  for (const tx of dataset.transactions) {
    if (getMonthKey(tx.date) !== prevMonthKey) continue;
    const p = parseLocalDate(tx.date);
    if (!p || p.day > compareEndDay) continue;
    if (tx.type === 'expense') {
      prevExpenseEquivalent += tx.amountMinor;
      prevCatTotals[tx.category] = (prevCatTotals[tx.category] || 0) + tx.amountMinor;
    } else {
      prevIncomeEquivalent += tx.amountMinor;
    }
  }

  // Category spend delta (avoid dividing by 0!)
  for (const [catId, currVal] of Object.entries(snapshot.categoryTotalsMinor)) {
    const prevVal = prevCatTotals[catId] || 0;
    if (prevVal <= 0 || currVal < 50000) continue; // Minimum ₹500 to avoid noise
    const pct = ((currVal - prevVal) / prevVal) * 100;
    if (pct >= 25) {
      insights.push({
        id: `inc-${catId}-${monthKey}`,
        type: 'increase',
        severity: 'warning',
        titleKey: 'insight_cat_increase',
        descriptionKey: 'insight_desc_cat_increase',
        params: { category: catId, pct: Math.round(pct) },
        amountParamsMinor: { curr: currVal, prev: prevVal },
        description: `${catId.charAt(0).toUpperCase() + catId.slice(1)} spending is up ${Math.round(pct)}% (${formatAmount(currVal)} vs ${formatAmount(prevVal)} in same period last month).`,
        category: catId,
        targetPage: 'transactions',
      });
    } else if (pct <= -20 && prevVal >= 100000) {
      insights.push({
        id: `dec-${catId}-${monthKey}`,
        type: 'decrease',
        severity: 'positive',
        titleKey: 'insight_cat_decrease',
        descriptionKey: 'insight_desc_cat_decrease',
        params: { category: catId, pct: Math.round(Math.abs(pct)) },
        description: `${catId.charAt(0).toUpperCase() + catId.slice(1)} spending is down ${Math.round(Math.abs(pct))}% vs last month’s pace.`,
        category: catId,
        targetPage: 'transactions',
      });
    }
  }

  // Upcoming renewals strictly within next 7 days (0 <= daysUntil <= 7, excludes past overdue!)
  const reminderGroups = getReminderGroups(dataset, effectiveToday, 7);
  if (reminderGroups.overdue.length > 0) {
    const sumOverdue = reminderGroups.overdue.reduce((s, o) => s + o.amountMinor, 0);
    insights.push({
      id: `overdue-bills-${monthKey}`,
      type: 'renewal',
      severity: 'critical',
      titleKey: 'insight_overdue_bills',
      descriptionKey: 'insight_desc_overdue_bills',
      params: { count: reminderGroups.overdue.length },
      amountParamsMinor: { amount: sumOverdue },
      description: `${reminderGroups.overdue.length} overdue commitment${reminderGroups.overdue.length > 1 ? 's' : ''} totaling ${formatAmount(sumOverdue)} need attention.`,
      targetPage: 'subscriptions',
    });
  }
  const upcoming7 = reminderGroups.next7Days;
  if (upcoming7.length > 0) {
    const sum = upcoming7.reduce((s, o) => s + o.amountMinor, 0);
    insights.push({
      id: `upcoming-7-${monthKey}`,
      type: 'renewal',
      severity: reminderGroups.dueToday.length > 0 ? 'warning' : 'info',
      titleKey: 'insight_upcoming_renewals',
      descriptionKey: 'insight_desc_upcoming_renewals',
      params: { count: upcoming7.length },
      amountParamsMinor: { amount: sum },
      description: `${upcoming7.length} commitment${upcoming7.length > 1 ? 's' : ''} totaling ${formatAmount(sum)} due within 7 days.`,
      targetPage: 'subscriptions',
    });
  }

  // Budget projected overrun warning
  if (snapshot.hasOverallBudget && snapshot.projectedOverspendingMinor > 0 && snapshot.isCurrentMonth) {
    insights.push({
      id: `proj-over-${monthKey}`,
      type: 'budget',
      severity: 'critical',
      titleKey: 'insight_budget_projection',
      descriptionKey: 'insight_desc_budget_projection',
      amountParamsMinor: {
        over: snapshot.projectedOverspendingMinor,
        daily: snapshot.recommendedDailyAdjustmentMinor,
      },
      description: `Projected to exceed budget by ${formatAmount(snapshot.projectedOverspendingMinor)}. Trim daily spend by ${formatAmount(snapshot.recommendedDailyAdjustmentMinor)}/day.`,
      targetPage: 'budgets',
    });
  }

  // Weekend vs weekday daily average (require at least 6 expenses)
  const expTxs = snapshot.monthTransactions.filter((t) => t.type === 'expense');
  if (expTxs.length >= 6) {
    let weekendSum = 0;
    let weekdaySum = 0;
    const weekendDays = new Set<string>();
    const weekdayDays = new Set<string>();
    for (const tx of expTxs) {
      if (isWeekend(tx.date)) {
        weekendSum += tx.amountMinor;
        weekendDays.add(tx.date);
      } else {
        weekdaySum += tx.amountMinor;
        weekdayDays.add(tx.date);
      }
    }
    if (weekendDays.size >= 2 && weekdayDays.size >= 3) {
      const weAvg = weekendSum / weekendDays.size;
      const wdAvg = weekdaySum / weekdayDays.size;
      if (wdAvg > 0 && weAvg > wdAvg * 1.3) {
        const diffPct = Math.round(((weAvg - wdAvg) / wdAvg) * 100);
        insights.push({
          id: `weekend-${monthKey}`,
          type: 'weekend',
          severity: 'info',
          titleKey: 'insight_weekend_spend',
          descriptionKey: 'insight_desc_weekend_spend',
          params: { pct: diffPct },
          amountParamsMinor: { weAvg: Math.round(weAvg), wdAvg: Math.round(wdAvg) },
          description: `Weekend daily average (${formatAmount(Math.round(weAvg))}) is ${diffPct}% higher than weekdays (${formatAmount(Math.round(wdAvg))}).`,
          targetPage: 'analytics',
        });
      }
    }
  }

  // Large transaction anomaly (require min 8 transactions)
  if (expTxs.length >= 8) {
    const nonRecurring = expTxs.filter((t) => !t.subscriptionId && !t.recurringTemplateId && !t.occurrenceId);
    if (nonRecurring.length >= 5) {
      const mean = nonRecurring.reduce((s, t) => s + t.amountMinor, 0) / nonRecurring.length;
      const largest = nonRecurring.reduce((m, t) => (t.amountMinor > m.amountMinor ? t : m), nonRecurring[0]);
      if (largest.amountMinor >= mean * 3 && largest.amountMinor >= 200000) {
        insights.push({
          id: `anomaly-${largest.id}`,
          type: 'anomaly',
          severity: 'warning',
          titleKey: 'insight_large_tx',
          descriptionKey: 'insight_desc_large_tx',
          params: { label: largest.note || largest.category },
          amountParamsMinor: { amount: largest.amountMinor },
          description: `Unusually large expense detected: "${largest.note || largest.category}" (${formatAmount(largest.amountMinor)}).`,
          category: largest.category,
          targetPage: 'transactions',
        });
      }
    }
  }

  // Savings improvement vs previous month
  if (snapshot.incomeMinor > 0 && prevIncomeEquivalent > 0) {
    const currSave = snapshot.netCashFlowMinor;
    const prevSave = prevIncomeEquivalent - prevExpenseEquivalent;
    if (currSave > prevSave && currSave > 0) {
      insights.push({
        id: `save-up-${monthKey}`,
        type: 'savings',
        severity: 'positive',
        titleKey: 'insight_savings_improved',
        descriptionKey: 'insight_desc_savings_improved',
        amountParamsMinor: { amount: currSave - prevSave },
        description: `Net savings improved by ${formatAmount(currSave - prevSave)} compared to the same period last month.`,
        targetPage: 'goals',
      });
    }
  }

  // Potential untracked recurring subscription detection
  const untrackedCandidates = detectPotentialRecurringTransactions(dataset);
  if (untrackedCandidates.length > 0) {
    const first = untrackedCandidates[0];
    insights.push({
      id: `rec-cand-${first.note.toLowerCase()}`,
      type: 'recurring_candidate',
      severity: 'info',
      titleKey: 'insight_recurring_candidate',
      descriptionKey: 'insight_desc_recurring_candidate',
      params: { label: first.note, count: first.months.length },
      amountParamsMinor: { amount: first.amountMinor },
      description: `"${first.note}" appeared ${first.months.length} months at ~${formatAmount(first.amountMinor)}. Track as a subscription?`,
      targetPage: 'subscriptions',
    });
  }

  return insights;
}

export interface RecurringCandidate {
  note: string;
  amountMinor: number;
  category: CategoryId;
  months: string[];
  lastDate: string;
}

/**
 * Transparent rule-based detection of potential untracked recurring payments:
 * Same normalized note (non-empty) & identical amount occurring across >= 2 distinct months,
 * not already linked to a subscription or recurring template.
 */
export function detectPotentialRecurringTransactions(
  dataset: FinancialDataset
): RecurringCandidate[] {
  const existingSubNames = new Set(
    dataset.subscriptions.map((s) => s.name.trim().toLowerCase())
  );
  const groups = new Map<string, Transaction[]>();

  for (const tx of dataset.transactions) {
    if (tx.type !== 'expense') continue;
    if (tx.subscriptionId || tx.recurringTemplateId || tx.occurrenceId) continue;
    const normNote = tx.note.trim().toLowerCase();
    if (!normNote || normNote.length < 3) continue;
    if (existingSubNames.has(normNote)) continue;
    const key = `${normNote}::${tx.amountMinor}`;
    const list = groups.get(key) || [];
    list.push(tx);
    groups.set(key, list);
  }

  const candidates: RecurringCandidate[] = [];
  for (const list of groups.values()) {
    const distinctMonths = Array.from(new Set(list.map((t) => getMonthKey(t.date)))).sort();
    if (distinctMonths.length >= 2) {
      const sorted = [...list].sort((a, b) => compareLocalDates(b.date, a.date));
      candidates.push({
        note: sorted[0].note.trim(),
        amountMinor: sorted[0].amountMinor,
        category: sorted[0].category,
        months: distinctMonths,
        lastDate: sorted[0].date,
      });
    }
  }

  return candidates.sort((a, b) => b.amountMinor - a.amountMinor);
}
