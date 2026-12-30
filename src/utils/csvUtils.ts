import Papa from 'papaparse';
import {
  CsvImportRowResult,
  CsvImportSummary,
  CustomCategory,
  FinancialDataset,
  Subscription,
  Transaction,
} from '../types/finance';
import { isValidLocalDate } from './dateUtils';
import { minorToMajorString, parseAmountToMinor } from './money';
import { normalizeCategoryId } from './categories';

/**
 * Neutralize spreadsheet formula injection when exporting CSV strings.
 */
export function sanitizeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Reverses spreadsheet formula-injection prefix ONLY when it matches our exact export escaping
 * so legitimate notes like "-coffee" survive export -> re-import round-trips without creating duplicates.
 */
export function unsanitizeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (str.length >= 2 && str[0] === "'" && /^[=+\-@\t\r]/.test(str[1])) {
    return str.slice(1);
  }
  return str;
}

export function buildDuplicateFingerprint(tx: {
  date: string;
  type: string;
  category: string;
  amountMinor: number;
  note: string;
}): string {
  return [
    tx.date.trim(),
    tx.type.trim().toLowerCase(),
    tx.category.trim().toLowerCase(),
    String(Math.round(tx.amountMinor)),
    tx.note.trim().toLowerCase().replace(/\s+/g, ' '),
  ].join('|');
}

export const SAMPLE_CSV_CONTENT = `date,type,category,amount,note
2026-12-01,expense,Food,250,Lunch
2026-12-02,income,Income,25000,Salary
2026-12-03,expense,Travel,500,Fuel
2026-12-04,expense,Food,300,"Pizza, burger and fries"
2026-12-05,expense,Other,100.50,Stationery`;

/**
 * Parses and validates CSV text into an import summary with exact duplicate detection.
 * Invariant: totalProcessed === imported + skippedDuplicates + rejected.
 */
export function parseAndValidateTransactionsCsv(
  csvText: string,
  existingTransactions: Transaction[],
  customCategories: CustomCategory[] = []
): CsvImportSummary {
  // Strip optional UTF-8 BOM
  const cleanedText = csvText.replace(/^\uFEFF/, '');

  const parsed = Papa.parse<Record<string, string>>(cleanedText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.trim().toLowerCase(),
  });

  const requiredHeaders = ['date', 'type', 'category', 'amount', 'note'];
  const actualHeaders = (parsed.meta.fields || []).map((f) => f.trim().toLowerCase());
  const missingHeaders = requiredHeaders.filter((h) => !actualHeaders.includes(h));

  if (missingHeaders.length > 0 && cleanedText.trim().length > 0) {
    return {
      totalProcessed: 1,
      imported: 0,
      skippedDuplicates: 0,
      rejected: 1,
      rows: [
        {
          rowNumber: 1,
          raw: { error: `Missing columns: ${missingHeaders.join(', ')}` },
          status: 'rejected',
          reason: `Missing mandatory columns: ${missingHeaders.join(', ')}`,
        },
      ],
    };
  }

  const seenFingerprints = new Set<string>();
  for (const tx of existingTransactions) {
    seenFingerprints.add(buildDuplicateFingerprint(tx));
  }

  const rows: CsvImportRowResult[] = [];
  let imported = 0;
  let skippedDuplicates = 0;
  let rejected = 0;

  // Map Papa Parse structural/quoting errors by data row index so malformed rows are rejected rather than shifted
  const parseErrorsByRow = new Map<number, string>();
  for (const err of parsed.errors || []) {
    if (typeof err.row === 'number') {
      parseErrorsByRow.set(err.row, err.message || 'Malformed CSV row.');
    }
  }

  parsed.data.forEach((rawRow, idx) => {
    const rowNumber = idx + 2; // 1-indexed including header

    const parseErr = parseErrorsByRow.get(idx);
    if (parseErr) {
      rejected++;
      rows.push({
        rowNumber,
        raw: rawRow,
        status: 'rejected',
        reason: `Malformed CSV row: ${parseErr}`,
      });
      return;
    }

    // Reject unexpected extra fields (Papa Parse stores overflow columns under __parsed_extra)
    const extraFields = (rawRow as unknown as { __parsed_extra?: unknown[] }).__parsed_extra;
    if (Array.isArray(extraFields) && extraFields.length > 0) {
      rejected++;
      rows.push({
        rowNumber,
        raw: rawRow,
        status: 'rejected',
        reason: `Unexpected extra column value(s): ${extraFields.length} extra field(s) found.`,
      });
      return;
    }

    const dateVal = (rawRow.date ?? '').trim();
    const typeVal = (rawRow.type ?? '').trim().toLowerCase();
    const categoryVal = (rawRow.category ?? '').trim();
    const amountVal = (rawRow.amount ?? '').trim();
    const noteVal = unsanitizeCsvCell((rawRow.note ?? '').trim());

    // Validate date strictly (rejects 2026-02-30, etc.)
    if (!dateVal || !isValidLocalDate(dateVal)) {
      rejected++;
      rows.push({
        rowNumber,
        raw: rawRow,
        status: 'rejected',
        reason: `Invalid calendar date: "${dateVal || '(empty)'}"`,
      });
      return;
    }

    // Validate type
    if (typeVal !== 'expense' && typeVal !== 'income') {
      rejected++;
      rows.push({
        rowNumber,
        raw: rawRow,
        status: 'rejected',
        reason: `Invalid type "${typeVal}". Must be expense or income.`,
      });
      return;
    }

    // Validate category
    const normCategory = normalizeCategoryId(categoryVal, customCategories);
    if (!normCategory) {
      rejected++;
      rows.push({
        rowNumber,
        raw: rawRow,
        status: 'rejected',
        reason: `Unrecognized category: "${categoryVal || '(empty)'}"`,
      });
      return;
    }

    // Validate positive finite amount with up to 2 decimals
    const amountMinor = parseAmountToMinor(amountVal);
    if (amountMinor === null || amountMinor <= 0) {
      rejected++;
      rows.push({
        rowNumber,
        raw: rawRow,
        status: 'rejected',
        reason: `Invalid amount "${amountVal}". Must be a positive number with up to 2 decimals.`,
      });
      return;
    }

    // Check duplicate against existing storage & earlier rows in this file
    const fingerprint = buildDuplicateFingerprint({
      date: dateVal,
      type: typeVal,
      category: normCategory,
      amountMinor,
      note: noteVal,
    });

    if (seenFingerprints.has(fingerprint)) {
      skippedDuplicates++;
      rows.push({
        rowNumber,
        raw: rawRow,
        status: 'duplicate',
        reason: 'Exact duplicate already exists in storage or earlier in this file.',
      });
      return;
    }

    seenFingerprints.add(fingerprint);
    imported++;
    rows.push({
      rowNumber,
      raw: rawRow,
      status: 'import',
      parsed: {
        date: dateVal,
        type: typeVal,
        category: normCategory,
        amountMinor,
        note: noteVal,
      },
    });
  });

  return {
    totalProcessed: rows.length,
    imported,
    skippedDuplicates,
    rejected,
    rows,
  };
}

export function exportTransactionsToCsv(transactions: Transaction[]): string {
  const data = transactions.map((tx) => ({
    date: tx.date,
    type: tx.type,
    category: tx.category,
    amount: minorToMajorString(tx.amountMinor),
    note: sanitizeCsvCell(tx.note),
  }));
  return Papa.unparse(data, {
    columns: ['date', 'type', 'category', 'amount', 'note'],
  });
}

export function exportSubscriptionsToCsv(subscriptions: Subscription[]): string {
  const data = subscriptions.map((sub) => ({
    name: sanitizeCsvCell(sub.name),
    amount: minorToMajorString(sub.amountMinor),
    cycle: sub.cycle,
    category: sub.category,
    nextRenewalDate: sub.nextRenewalDate,
    status: sub.status,
    paymentMethod: sub.paymentMethod || '',
    reminderDays: String(sub.reminderDays),
    note: sanitizeCsvCell(sub.note || ''),
  }));
  return Papa.unparse(data, {
    columns: ['name', 'amount', 'cycle', 'category', 'nextRenewalDate', 'status', 'paymentMethod', 'reminderDays', 'note'],
  });
}

export function exportRejectedRowsToCsv(summary: CsvImportSummary): string {
  const rejectedRows = summary.rows
    .filter((r) => r.status === 'rejected')
    .map((r) => ({
      rowNumber: String(r.rowNumber),
      date: r.raw.date ?? '',
      type: r.raw.type ?? '',
      category: r.raw.category ?? '',
      amount: r.raw.amount ?? '',
      note: sanitizeCsvCell(r.raw.note ?? ''),
      reason: r.reason ?? '',
    }));
  return Papa.unparse(rejectedRows, {
    columns: ['rowNumber', 'date', 'type', 'category', 'amount', 'note', 'reason'],
  });
}

export function triggerFileDownload(content: string, filename: string, mimeType = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export type BackupValidationResult =
  | { valid: true; dataset: FinancialDataset }
  | { valid: false; error: string; errorCode: string };

/**
 * Strictly validates every collection and nested record of a full JSON backup payload before restoration.
 * Rejects duplicate IDs within any collection, conflicting payment occurrenceIds, unsafe amounts,
 * invalid dates, and malformed notifications (including missing/non-string message in legacy format).
 * Prevents partial writes or crashes while still accepting valid legacy backups.
 */
export function validateBackupJson(rawText: string): BackupValidationResult {
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, errorCode: 'backup_err_root', error: 'Backup file must contain a JSON object.' };
    }
    if (!Array.isArray(parsed.transactions) || !Array.isArray(parsed.subscriptions)) {
      return {
        valid: false,
        errorCode: 'backup_err_missing_lists',
        error: 'Backup file is missing required transactions or subscriptions lists.',
      };
    }

    const isPositiveMinor = (v: unknown): v is number =>
      typeof v === 'number' && Number.isFinite(v) && Number.isSafeInteger(v) && v > 0;
    const isNonNegMinor = (v: unknown): v is number =>
      typeof v === 'number' && Number.isFinite(v) && Number.isSafeInteger(v) && v >= 0;
    const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
    const isValidOptionalTimestamp = (v: unknown): boolean =>
      v === undefined || (typeof v === 'string' && (isValidLocalDate(v) || !Number.isNaN(Date.parse(v))));
    const validPaymentMethods = new Set(['upi', 'cash', 'debit_card', 'credit_card', 'bank_transfer', 'other']);
    const validReminderDays = new Set([1, 3, 7, 14]);
    const validNotifLevels = new Set(['info', 'warning', 'critical', 'success']);

    // 1. Transactions
    const txIds = new Set<string>();
    const expenseOccurrenceIds = new Set<string>();
    for (let i = 0; i < parsed.transactions.length; i++) {
      const tx = parsed.transactions[i];
      if (
        !tx ||
        typeof tx !== 'object' ||
        Array.isArray(tx) ||
        !isNonEmptyString(tx.id) ||
        (tx.type !== 'expense' && tx.type !== 'income') ||
        !isPositiveMinor(tx.amountMinor) ||
        typeof tx.date !== 'string' ||
        !isValidLocalDate(tx.date) ||
        !isNonEmptyString(tx.category) ||
        (tx.note !== undefined && typeof tx.note !== 'string') ||
        (tx.paymentMethod !== undefined && !validPaymentMethods.has(tx.paymentMethod)) ||
        (tx.occurrenceId !== undefined && !isNonEmptyString(tx.occurrenceId)) ||
        (tx.subscriptionId !== undefined && !isNonEmptyString(tx.subscriptionId)) ||
        (tx.recurringTemplateId !== undefined && !isNonEmptyString(tx.recurringTemplateId)) ||
        !isValidOptionalTimestamp(tx.createdAt) ||
        !isValidOptionalTimestamp(tx.updatedAt)
      ) {
        return {
          valid: false,
          errorCode: 'backup_err_transaction',
          error: `Backup contains an invalid transaction at index ${i}.`,
        };
      }
      const normId = tx.id.trim();
      if (txIds.has(normId)) {
        return {
          valid: false,
          errorCode: 'backup_err_duplicate_id',
          error: `Backup contains duplicate transaction ID "${normId}".`,
        };
      }
      txIds.add(normId);

      if (tx.type === 'expense' && typeof tx.occurrenceId === 'string' && tx.occurrenceId.trim()) {
        const occKey = tx.occurrenceId.trim();
        if (expenseOccurrenceIds.has(occKey)) {
          return {
            valid: false,
            errorCode: 'backup_err_occurrence_conflict',
            error: `Backup contains conflicting payments for occurrence "${occKey}".`,
          };
        }
        expenseOccurrenceIds.add(occKey);
      }
    }

    // 2. Subscriptions
    const subIds = new Set<string>();
    for (let i = 0; i < parsed.subscriptions.length; i++) {
      const sub = parsed.subscriptions[i];
      if (
        !sub ||
        typeof sub !== 'object' ||
        Array.isArray(sub) ||
        !isNonEmptyString(sub.id) ||
        !isNonEmptyString(sub.name) ||
        !isPositiveMinor(sub.amountMinor) ||
        (sub.cycle !== 'monthly' && sub.cycle !== 'yearly') ||
        (sub.status !== 'active' && sub.status !== 'paused') ||
        typeof sub.anchorDay !== 'number' ||
        !Number.isInteger(sub.anchorDay) ||
        sub.anchorDay < 1 ||
        sub.anchorDay > 31 ||
        typeof sub.anchorMonth !== 'number' ||
        !Number.isInteger(sub.anchorMonth) ||
        sub.anchorMonth < 1 ||
        sub.anchorMonth > 12 ||
        typeof sub.startDate !== 'string' ||
        !isValidLocalDate(sub.startDate) ||
        typeof sub.nextRenewalDate !== 'string' ||
        !isValidLocalDate(sub.nextRenewalDate) ||
        (sub.firstDueDate !== undefined && (typeof sub.firstDueDate !== 'string' || !isValidLocalDate(sub.firstDueDate))) ||
        (sub.trialExpiryDate !== undefined && (typeof sub.trialExpiryDate !== 'string' || !isValidLocalDate(sub.trialExpiryDate))) ||
        (sub.reminderDays !== undefined && !validReminderDays.has(sub.reminderDays)) ||
        (sub.paymentMethod !== undefined && !validPaymentMethods.has(sub.paymentMethod)) ||
        (sub.note !== undefined && typeof sub.note !== 'string') ||
        (sub.category !== undefined && !isNonEmptyString(sub.category)) ||
        !isValidOptionalTimestamp(sub.createdAt) ||
        !isValidOptionalTimestamp(sub.updatedAt)
      ) {
        return {
          valid: false,
          errorCode: 'backup_err_subscription',
          error: `Backup contains an invalid subscription at index ${i}.`,
        };
      }
      const normSubId = sub.id.trim();
      if (subIds.has(normSubId)) {
        return {
          valid: false,
          errorCode: 'backup_err_duplicate_id',
          error: `Backup contains duplicate subscription ID "${normSubId}".`,
        };
      }
      subIds.add(normSubId);

      if (sub.priceHistory !== undefined) {
        if (!Array.isArray(sub.priceHistory)) {
          return {
            valid: false,
            errorCode: 'backup_err_subscription',
            error: `Backup contains invalid priceHistory in subscription "${normSubId}".`,
          };
        }
        for (const ph of sub.priceHistory) {
          if (
            !ph ||
            typeof ph !== 'object' ||
            typeof ph.date !== 'string' ||
            !isValidLocalDate(ph.date) ||
            !isNonNegMinor(ph.oldAmountMinor) ||
            !isPositiveMinor(ph.newAmountMinor)
          ) {
            return {
              valid: false,
              errorCode: 'backup_err_subscription',
              error: `Backup contains invalid price history entry in subscription "${normSubId}".`,
            };
          }
        }
      }
      if (sub.statusHistory !== undefined) {
        if (!Array.isArray(sub.statusHistory)) {
          return {
            valid: false,
            errorCode: 'backup_err_subscription',
            error: `Backup contains invalid statusHistory in subscription "${normSubId}".`,
          };
        }
        for (const sh of sub.statusHistory) {
          if (
            !sh ||
            typeof sh !== 'object' ||
            (sh.status !== 'active' && sh.status !== 'paused') ||
            typeof sh.effectiveDate !== 'string' ||
            !isValidLocalDate(sh.effectiveDate)
          ) {
            return {
              valid: false,
              errorCode: 'backup_err_subscription',
              error: `Backup contains invalid status history entry in subscription "${normSubId}".`,
            };
          }
        }
      }
    }

    // 3. Recurring templates
    const recurringTemplates = parsed.recurringTemplates ?? [];
    if (!Array.isArray(recurringTemplates)) {
      return { valid: false, errorCode: 'backup_err_recurring', error: 'Backup recurringTemplates must be an array.' };
    }
    const recIds = new Set<string>();
    for (let i = 0; i < recurringTemplates.length; i++) {
      const r = recurringTemplates[i];
      if (
        !r ||
        typeof r !== 'object' ||
        Array.isArray(r) ||
        !isNonEmptyString(r.id) ||
        !isNonEmptyString(r.name) ||
        (r.type !== 'expense' && r.type !== 'income') ||
        !isPositiveMinor(r.amountMinor) ||
        (r.cycle !== 'monthly' && r.cycle !== 'yearly') ||
        (r.anchorDay !== undefined && (!Number.isInteger(r.anchorDay) || r.anchorDay < 1 || r.anchorDay > 31)) ||
        (r.anchorMonth !== undefined && (!Number.isInteger(r.anchorMonth) || r.anchorMonth < 1 || r.anchorMonth > 12)) ||
        typeof r.startDate !== 'string' ||
        !isValidLocalDate(r.startDate) ||
        typeof r.nextDueDate !== 'string' ||
        !isValidLocalDate(r.nextDueDate) ||
        (r.firstDueDate !== undefined && (typeof r.firstDueDate !== 'string' || !isValidLocalDate(r.firstDueDate))) ||
        (r.active !== undefined && typeof r.active !== 'boolean') ||
        (r.paymentMethod !== undefined && !validPaymentMethods.has(r.paymentMethod)) ||
        (r.category !== undefined && !isNonEmptyString(r.category)) ||
        (r.note !== undefined && typeof r.note !== 'string') ||
        !isValidOptionalTimestamp(r.createdAt)
      ) {
        return {
          valid: false,
          errorCode: 'backup_err_recurring',
          error: `Backup contains an invalid recurring template at index ${i}.`,
        };
      }
      const normRecId = r.id.trim();
      if (recIds.has(normRecId)) {
        return {
          valid: false,
          errorCode: 'backup_err_duplicate_id',
          error: `Backup contains duplicate recurring template ID "${normRecId}".`,
        };
      }
      recIds.add(normRecId);
    }

    // 4. Budgets (normalize absent optional categoryBudgetsMinor to {} so partial legacy backups never crash)
    const rawBudgets = parsed.budgets ?? {};
    if (!rawBudgets || typeof rawBudgets !== 'object' || Array.isArray(rawBudgets)) {
      return { valid: false, errorCode: 'backup_err_budget', error: 'Backup budgets must be an object.' };
    }
    const budgets: FinancialDataset['budgets'] = {};
    for (const [mk, cfg] of Object.entries(rawBudgets)) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mk) || !cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
        return {
          valid: false,
          errorCode: 'backup_err_budget',
          error: `Backup contains an invalid budget entry for "${mk}".`,
        };
      }
      const typedCfg = cfg as Record<string, unknown>;
      if (typedCfg.overallBudgetMinor !== undefined && !isNonNegMinor(typedCfg.overallBudgetMinor)) {
        return {
          valid: false,
          errorCode: 'backup_err_budget',
          error: `Backup contains an invalid overall budget for "${mk}".`,
        };
      }
      if (
        typedCfg.categoryBudgetsMinor !== undefined &&
        (!typedCfg.categoryBudgetsMinor || typeof typedCfg.categoryBudgetsMinor !== 'object' || Array.isArray(typedCfg.categoryBudgetsMinor))
      ) {
        return {
          valid: false,
          errorCode: 'backup_err_budget',
          error: `Backup contains invalid category budgets for "${mk}".`,
        };
      }
      const normalizedCats: Record<string, number | undefined> = {};
      if (typedCfg.categoryBudgetsMinor) {
        for (const [cat, amt] of Object.entries(typedCfg.categoryBudgetsMinor as Record<string, unknown>)) {
          if (amt !== undefined && !isNonNegMinor(amt)) {
            return {
              valid: false,
              errorCode: 'backup_err_budget',
              error: `Backup contains an invalid "${cat}" budget for "${mk}".`,
            };
          }
          if (amt !== undefined) normalizedCats[cat] = amt;
        }
      }
      budgets[mk] = {
        monthKey: typeof typedCfg.monthKey === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(typedCfg.monthKey) ? typedCfg.monthKey : mk,
        overallBudgetMinor: typedCfg.overallBudgetMinor as number | undefined,
        categoryBudgetsMinor: normalizedCats,
      };
    }

    // 5. Savings goals
    const savingsGoals = parsed.savingsGoals ?? [];
    if (!Array.isArray(savingsGoals)) {
      return { valid: false, errorCode: 'backup_err_goal', error: 'Backup savingsGoals must be an array.' };
    }
    const goalIds = new Set<string>();
    for (let i = 0; i < savingsGoals.length; i++) {
      const g = savingsGoals[i];
      if (
        !g ||
        typeof g !== 'object' ||
        Array.isArray(g) ||
        !isNonEmptyString(g.id) ||
        !isNonEmptyString(g.name) ||
        !isPositiveMinor(g.targetAmountMinor) ||
        !isNonNegMinor(g.currentSavedMinor) ||
        (g.monthlyReserveMinor !== undefined && !isNonNegMinor(g.monthlyReserveMinor)) ||
        (g.deadline !== undefined && (typeof g.deadline !== 'string' || !isValidLocalDate(g.deadline))) ||
        !isValidOptionalTimestamp(g.createdAt) ||
        !isValidOptionalTimestamp(g.updatedAt)
      ) {
        return {
          valid: false,
          errorCode: 'backup_err_goal',
          error: `Backup contains an invalid savings goal at index ${i}.`,
        };
      }
      const normGoalId = g.id.trim();
      if (goalIds.has(normGoalId)) {
        return {
          valid: false,
          errorCode: 'backup_err_duplicate_id',
          error: `Backup contains duplicate savings goal ID "${normGoalId}".`,
        };
      }
      goalIds.add(normGoalId);
      if (g.monthlyPaidReserves !== undefined) {
        if (!g.monthlyPaidReserves || typeof g.monthlyPaidReserves !== 'object' || Array.isArray(g.monthlyPaidReserves)) {
          return {
            valid: false,
            errorCode: 'backup_err_goal',
            error: `Backup contains invalid monthlyPaidReserves in goal "${normGoalId}".`,
          };
        }
        for (const [rmk, rval] of Object.entries(g.monthlyPaidReserves as Record<string, unknown>)) {
          if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(rmk) || !isNonNegMinor(rval)) {
            return {
              valid: false,
              errorCode: 'backup_err_goal',
              error: `Backup contains invalid reserve entry "${rmk}" in goal "${normGoalId}".`,
            };
          }
        }
      }
    }

    // 6. Planned purchases
    const plannedPurchases = parsed.plannedPurchases ?? [];
    if (!Array.isArray(plannedPurchases)) {
      return { valid: false, errorCode: 'backup_err_planned', error: 'Backup plannedPurchases must be an array.' };
    }
    const plannedIds = new Set<string>();
    const validVerdicts = new Set(['comfortable', 'caution', 'over_budget']);
    for (let i = 0; i < plannedPurchases.length; i++) {
      const pp = plannedPurchases[i];
      if (
        !pp ||
        typeof pp !== 'object' ||
        Array.isArray(pp) ||
        !isNonEmptyString(pp.id) ||
        !isNonEmptyString(pp.name) ||
        !isPositiveMinor(pp.amountMinor) ||
        typeof pp.plannedDate !== 'string' ||
        !isValidLocalDate(pp.plannedDate) ||
        (pp.verdict !== undefined && !validVerdicts.has(pp.verdict)) ||
        (pp.paymentMethod !== undefined && !validPaymentMethods.has(pp.paymentMethod)) ||
        !isValidOptionalTimestamp(pp.createdAt)
      ) {
        return {
          valid: false,
          errorCode: 'backup_err_planned',
          error: `Backup contains an invalid planned purchase at index ${i}.`,
        };
      }
      const normPpId = pp.id.trim();
      if (plannedIds.has(normPpId)) {
        return {
          valid: false,
          errorCode: 'backup_err_duplicate_id',
          error: `Backup contains duplicate planned purchase ID "${normPpId}".`,
        };
      }
      plannedIds.add(normPpId);
    }

    // 7. Custom categories
    const customCategories = parsed.customCategories ?? [];
    if (!Array.isArray(customCategories)) {
      return { valid: false, errorCode: 'backup_err_category', error: 'Backup customCategories must be an array.' };
    }
    const catIds = new Set<string>();
    for (let i = 0; i < customCategories.length; i++) {
      const c = customCategories[i];
      if (
        !c ||
        typeof c !== 'object' ||
        Array.isArray(c) ||
        !isNonEmptyString(c.id) ||
        !isNonEmptyString(c.label) ||
        (c.type !== undefined && c.type !== 'expense' && c.type !== 'income')
      ) {
        return {
          valid: false,
          errorCode: 'backup_err_category',
          error: `Backup contains an invalid custom category at index ${i}.`,
        };
      }
      const normCatId = c.id.trim();
      if (catIds.has(normCatId)) {
        return {
          valid: false,
          errorCode: 'backup_err_duplicate_id',
          error: `Backup contains duplicate custom category ID "${normCatId}".`,
        };
      }
      catIds.add(normCatId);
    }

    // 8. Notifications (strictly rejects missing/non-string message even in legacy format!)
    const notifications = parsed.notifications ?? [];
    if (!Array.isArray(notifications)) {
      return { valid: false, errorCode: 'backup_err_notification', error: 'Backup notifications must be an array.' };
    }
    const notifIds = new Set<string>();
    for (let i = 0; i < notifications.length; i++) {
      const n = notifications[i];
      if (
        !n ||
        typeof n !== 'object' ||
        Array.isArray(n) ||
        !isNonEmptyString(n.id) ||
        !isNonEmptyString(n.title) ||
        typeof n.message !== 'string' ||
        (n.level !== undefined && !validNotifLevels.has(n.level)) ||
        (n.read !== undefined && typeof n.read !== 'boolean') ||
        (n.date !== undefined && (typeof n.date !== 'string' || (!isValidLocalDate(n.date) && Number.isNaN(Date.parse(n.date))))) ||
        (n.amountMinor !== undefined && !isNonNegMinor(n.amountMinor)) ||
        (n.dismissed !== undefined && typeof n.dismissed !== 'boolean')
      ) {
        return {
          valid: false,
          errorCode: 'backup_err_notification',
          error: `Backup contains an invalid notification at index ${i}.`,
        };
      }
      const normNotifId = n.id.trim();
      if (notifIds.has(normNotifId)) {
        return {
          valid: false,
          errorCode: 'backup_err_duplicate_id',
          error: `Backup contains duplicate notification ID "${normNotifId}".`,
        };
      }
      notifIds.add(normNotifId);
    }

    // 9. Dismissed notification IDs (optional)
    const dismissedNotificationIds = parsed.dismissedNotificationIds ?? [];
    if (!Array.isArray(dismissedNotificationIds) || dismissedNotificationIds.some((d: unknown) => typeof d !== 'string')) {
      return {
        valid: false,
        errorCode: 'backup_err_notification',
        error: 'Backup contains invalid dismissedNotificationIds.',
      };
    }

    // Normalize valid legacy records safely without mutating amounts/IDs
    const normalizedTransactions: Transaction[] = parsed.transactions.map((tx: Transaction) => ({
      ...tx,
      note: typeof tx.note === 'string' ? tx.note : '',
      createdAt: tx.createdAt || new Date().toISOString(),
      updatedAt: tx.updatedAt || tx.createdAt || new Date().toISOString(),
    }));

    const normalizedNotifications = notifications.map((n: Record<string, unknown>) => ({
      ...n,
      level: validNotifLevels.has(String(n.level)) ? (n.level as FinancialDataset['notifications'][number]['level']) : 'info',
      read: typeof n.read === 'boolean' ? n.read : false,
      date: typeof n.date === 'string' ? n.date : new Date().toISOString().slice(0, 10),
      isLegacy: !n.messageKey && !n.titleKey ? true : Boolean(n.isLegacy),
    })) as FinancialDataset['notifications'];

    const dataset: FinancialDataset = {
      schemaVersion: typeof parsed.schemaVersion === 'number' && Number.isFinite(parsed.schemaVersion) ? parsed.schemaVersion : 1,
      transactions: normalizedTransactions,
      subscriptions: parsed.subscriptions,
      recurringTemplates,
      budgets,
      savingsGoals,
      plannedPurchases,
      customCategories,
      notifications: normalizedNotifications,
      dismissedNotificationIds: Array.from(new Set(dismissedNotificationIds)),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
    return { valid: true, dataset };
  } catch {
    return { valid: false, errorCode: 'backup_err_json', error: 'File is not valid JSON.' };
  }
}

