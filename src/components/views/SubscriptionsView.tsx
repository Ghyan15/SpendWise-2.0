import React, { useMemo, useState } from 'react';
import {
  Plus,
  Pause,
  Play,
  Trash2,
  Edit3,
  Check,
  Download,
  X,
  AlertTriangle,
  Sparkles,
  CalendarClock,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Amount } from '../Amount';
import {
  BillingCycle,
  CategoryId,
  PaymentMethod,
  Subscription,
} from '../../types/finance';
import {
  calculateSubscriptionCancellationSavings,
  calculateSubscriptionMetrics,
  detectPotentialRecurringTransactions,
  getNextUnpaidSubscriptionDate,
} from '../../engine/financialEngine';
import { EXPENSE_CATEGORY_IDS, PAYMENT_METHODS, resolveCategoryMeta } from '../../utils/categories';
import { minorToMajorString, parseAmountToMinor } from '../../utils/money';
import { compareLocalDates, diffDaysLocal, formatShortDate, getMonthKey, parseLocalDate } from '../../utils/dateUtils';
import { exportSubscriptionsToCsv, triggerFileDownload } from '../../utils/csvUtils';

export const SubscriptionsView = React.memo(function SubscriptionsView() {
  const {
    dataset,
    snapshot,
    reminderGroups,
    effectiveToday,
    selectedMonthKey,
    addSubscription,
    updateSubscription,
    deleteSubscription,
    toggleSubscriptionStatus,
    markSubscriptionPaid,
    addRecurringTemplate,
    markRecurringPaid,
    deleteRecurringTemplate,
    locale,
    t,
  } = useApp();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSub, setEditingSub] = useState<Subscription | null>(null);
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [simSelectedIds, setSimSelectedIds] = useState<Set<string>>(new Set());

  // Subscription form state — separates firstDueDate from anchor/next renewal
  const [name, setName] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [category, setCategory] = useState<CategoryId>('bills');
  const [firstDueDate, setFirstDueDate] = useState(effectiveToday);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [reminderDays, setReminderDays] = useState<1 | 3 | 7 | 14>(7);
  const [trialExpiryDate, setTrialExpiryDate] = useState('');
  const [note, setNote] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);

  // Recurring bill form state
  const [recName, setRecName] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recFirstDue, setRecFirstDue] = useState(effectiveToday);
  const [recCat, setRecCat] = useState<CategoryId>('bills');

  const metrics = useMemo(
    () => calculateSubscriptionMetrics(dataset.subscriptions, effectiveToday, dataset.transactions),
    [dataset.subscriptions, effectiveToday, dataset.transactions]
  );

  const recurringCandidates = useMemo(
    () => detectPotentialRecurringTransactions(dataset),
    [dataset]
  );

  // Paid occurrences effective on or before effectiveToday (respects clock reversal!)
  const paidOccIds = useMemo(
    () =>
      new Set(
        dataset.transactions
          .filter((tx) => tx.occurrenceId && compareLocalDates(tx.date, effectiveToday) <= 0)
          .map((tx) => tx.occurrenceId!)
      ),
    [dataset.transactions, effectiveToday]
  );

  // Separate actual unpaid cash avoided from normalized monthly burn
  const cancellationSavings = useMemo(
    () =>
      calculateSubscriptionCancellationSavings(
        simSelectedIds,
        dataset.subscriptions,
        dataset.transactions,
        effectiveToday,
        selectedMonthKey
      ),
    [simSelectedIds, dataset.subscriptions, dataset.transactions, effectiveToday, selectedMonthKey]
  );

  const dailyBoost =
    snapshot.remainingDays > 0
      ? Math.floor(cancellationSavings.actualUnpaidThisMonthAvoidedMinor / snapshot.remainingDays)
      : 0;

  const openNewSub = (prefill?: { name: string; amountMinor: number; category: CategoryId }) => {
    setEditingSub(null);
    setName(prefill?.name || '');
    setAmountStr(prefill ? minorToMajorString(prefill.amountMinor) : '');
    setCycle('monthly');
    setCategory(prefill?.category || 'bills');
    setFirstDueDate(effectiveToday);
    setPaymentMethod('upi');
    setReminderDays(7);
    setTrialExpiryDate('');
    setNote('');
    setFormErr(null);
    setModalOpen(true);
  };

  const openEditSub = (sub: Subscription) => {
    setEditingSub(sub);
    setName(sub.name);
    setAmountStr(minorToMajorString(sub.amountMinor));
    setCycle(sub.cycle);
    setCategory(sub.category);
    setFirstDueDate(sub.firstDueDate || sub.nextRenewalDate || sub.startDate);
    setPaymentMethod(sub.paymentMethod || 'upi');
    setReminderDays(sub.reminderDays);
    setTrialExpiryDate(sub.trialExpiryDate || '');
    setNote(sub.note || '');
    setFormErr(null);
    setModalOpen(true);
  };

  const handleSaveSub = (e: React.FormEvent) => {
    e.preventDefault();
    const amountMinor = parseAmountToMinor(amountStr);
    if (!name.trim()) {
      setFormErr(t('validationRequiredField'));
      return;
    }
    if (amountMinor === null || amountMinor <= 0) {
      setFormErr(t('validationPositiveAmount'));
      return;
    }
    const parts = parseLocalDate(firstDueDate);
    if (!parts) {
      setFormErr(t('validationInvalidDate'));
      return;
    }

    if (editingSub) {
      updateSubscription(editingSub.id, {
        name: name.trim(),
        amountMinor,
        cycle,
        category,
        anchorDay: parts.day,
        anchorMonth: parts.month,
        firstDueDate,
        nextRenewalDate: firstDueDate,
        paymentMethod,
        reminderDays,
        trialExpiryDate: trialExpiryDate || undefined,
        note: note.trim() || undefined,
      });
    } else {
      addSubscription({
        name: name.trim(),
        amountMinor,
        cycle,
        category,
        anchorDay: parts.day,
        anchorMonth: parts.month,
        startDate: effectiveToday,
        firstDueDate,
        nextRenewalDate: firstDueDate,
        status: 'active',
        paymentMethod,
        reminderDays,
        trialExpiryDate: trialExpiryDate || undefined,
        note: note.trim() || undefined,
      });
    }
    setModalOpen(false);
  };

  const handleSaveRecurring = (e: React.FormEvent) => {
    e.preventDefault();
    const amountMinor = parseAmountToMinor(recAmount);
    const parts = parseLocalDate(recFirstDue);
    if (!recName.trim() || !amountMinor || amountMinor <= 0 || !parts) return;
    addRecurringTemplate({
      name: recName.trim(),
      type: 'expense',
      amountMinor,
      cycle: 'monthly',
      category: recCat,
      anchorDay: parts.day,
      anchorMonth: parts.month,
      startDate: effectiveToday,
      firstDueDate: recFirstDue,
      nextDueDate: recFirstDue,
      paymentMethod: 'bank_transfer',
      active: true,
    });
    setRecName('');
    setRecAmount('');
    setRecModalOpen(false);
  };

  const toggleSimId = (id: string) => {
    setSimSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4" data-tour="subscriptions-header">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('nav_subscriptions')}
          </h1>
          <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
            {metrics.activeCount} {t('status_active').toLowerCase()} · {metrics.pausedCount} {t('status_paused').toLowerCase()} · {metrics.dueWithin7DaysCount} {t('dueWithin7Days').toLowerCase()}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => triggerFileDownload(exportSubscriptionsToCsv(dataset.subscriptions), `spendwise-subscriptions-${effectiveToday}.csv`)}
            className="sw-card inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <Download size={14} />
            <span>{t('exportCsv')}</span>
          </button>
          <button
            type="button"
            onClick={() => setRecModalOpen(true)}
            className="sw-card inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <Plus size={14} />
            <span>{t('addRecurringBill')}</span>
          </button>
          <button
            type="button"
            onClick={() => openNewSub()}
            className="sw-btn-primary inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
          >
            <Plus size={15} />
            <span>{t('addSubscription')}</span>
          </button>
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4" data-tour="subs-summary">
        <div className="sw-card rounded-2xl p-4 md:p-5">
          <div className="text-xs text-slate-600 dark:text-slate-400">{t('monthlySubBurn')}</div>
          <Amount minor={metrics.monthlyBurnMinor} hideDecimalsIfZero className="block text-xl md:text-2xl font-bold text-slate-900 dark:text-white mt-1" />
        </div>
        <div className="sw-card rounded-2xl p-4 md:p-5">
          <div className="text-xs text-slate-600 dark:text-slate-400">{t('annualCommitment')}</div>
          <Amount minor={metrics.annualCommitmentMinor} hideDecimalsIfZero className="block text-xl md:text-2xl font-bold text-slate-900 dark:text-white mt-1" />
        </div>
        <div className="sw-card rounded-2xl p-4 md:p-5">
          <div className="text-xs text-slate-600 dark:text-slate-400">{t('dueToday')} / {t('dueWithin7Days')}</div>
          <div className="text-xl md:text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400 mt-1" data-testid="subs-due-summary">
            {reminderGroups.dueToday.length} / {reminderGroups.upcoming.length}
          </div>
        </div>
        <div className="sw-card rounded-2xl p-4 md:p-5">
          <div className="text-xs text-slate-600 dark:text-slate-400">{t('overdueRenewals')}</div>
          <div
            data-testid="subs-overdue-count"
            className={`text-xl md:text-2xl font-bold tabular-nums mt-1 ${
              reminderGroups.overdue.length > 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {reminderGroups.overdue.length}
          </div>
        </div>
      </div>

      {/* Strictly separated Overdue, Due Today, and Next 7 Days groups */}
      {(reminderGroups.overdue.length > 0 || reminderGroups.dueToday.length > 0 || reminderGroups.upcoming.length > 0) && (
        <section className="sw-glass rounded-3xl p-5 space-y-4" aria-label={t('rollingRemindersTitle')}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarClock size={17} className="text-[#7045D9] dark:text-[#B99AFF] shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[#24163D] dark:text-[#F8F6FF] truncate">{t('rollingRemindersTitle')}</h2>
            </div>
            <span className="text-[11px] font-medium text-[#5B4978] dark:text-[#C8BDE0] shrink-0">{t('rollingWindowNote')}</span>
          </div>

          {(
            [
              { key: 'overdue', title: t('overdueSectionTitle', 'Overdue'), items: reminderGroups.overdue, tone: 'text-red-700 dark:text-red-400' },
              { key: 'dueToday', title: t('dueTodaySectionTitle', 'Due today'), items: reminderGroups.dueToday, tone: 'text-amber-700 dark:text-amber-400' },
              { key: 'upcoming', title: t('next7DaysSectionTitle', 'Next 7 days'), items: reminderGroups.upcoming, tone: 'text-[#7045D9] dark:text-[#B99AFF]' },
            ] as const
          )
            .filter((g) => g.items.length > 0)
            .map((grp) => (
              <div key={grp.key} className="space-y-1.5" data-testid={`reminder-group-${grp.key}`}>
                <div className={`text-[11px] font-bold uppercase tracking-wider ${grp.tone}`}>
                  {grp.title} ({grp.items.length})
                </div>
                <div className="divide-y divide-[#24163D]/[0.07] dark:divide-white/[0.08]">
                  {grp.items.map((occ) => {
                    const days = diffDaysLocal(effectiveToday, occ.dueDate);
                    return (
                      <div key={occ.occurrenceId} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-[#24163D] dark:text-[#F8F6FF] truncate">{occ.name}</span>
                            {occ.isRollingReminder && occ.status !== 'overdue' && (
                              <span className="text-[10px] font-semibold text-[#7045D9] dark:text-[#B99AFF]">{t('nextMonthBadge')}</span>
                            )}
                          </div>
                          <div className="text-xs text-[#5B4978] dark:text-[#C8BDE0] tabular-nums">
                            {formatShortDate(occ.dueDate, locale)} ·{' '}
                            {occ.status === 'overdue'
                              ? t('status_overdue')
                              : occ.status === 'due_today'
                              ? t('status_due_today')
                              : `${t('dueInDaysPrefix')} ${days} ${days === 1 ? t('daySingular') : t('dayPlural')}`}
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <Amount minor={occ.amountMinor} hideDecimalsIfZero className="text-sm font-bold text-[#24163D] dark:text-[#F8F6FF]" />
                          <button
                            type="button"
                            onClick={() =>
                              occ.sourceType === 'subscription'
                                ? markSubscriptionPaid(occ.sourceId, occ.originalDueDate, effectiveToday)
                                : markRecurringPaid(occ.sourceId, occ.originalDueDate, effectiveToday)
                            }
                            className="sw-btn-primary px-3 min-h-[38px] rounded-xl text-xs font-semibold whitespace-nowrap"
                          >
                            {t('markPaid')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
        </section>
      )}

      {/* Savings Simulator Strip — clearly separates actual unpaid cash avoided from normalized monthly burn */}
      {simSelectedIds.size > 0 && (
        <div className="sw-glass-hero rounded-3xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[#7045D9] dark:text-[#B99AFF]">
                {t('savingsSimulator')} ({simSelectedIds.size} {t('selectedCount')})
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">{t('savingsSimulatorHint')}</p>
            </div>
            <button
              type="button"
              onClick={() => setSimSelectedIds(new Set())}
              className="sw-btn-ghost px-3.5 min-h-[38px] rounded-xl text-xs font-semibold"
            >
              {t('reset')}
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div>
              <div className="text-slate-600 dark:text-slate-400">{t('actualUnpaidThisMonth')}</div>
              <Amount minor={cancellationSavings.actualUnpaidThisMonthAvoidedMinor} className="text-base font-bold text-emerald-700 dark:text-emerald-400" />
              <div className="text-[10px] text-slate-500 tabular-nums">
                +<Amount minor={dailyBoost} /> / {t('perDay')}
              </div>
            </div>
            <div>
              <div className="text-slate-600 dark:text-slate-400">{t('actualUnpaidNext12Months')}</div>
              <Amount minor={cancellationSavings.actualUnpaidNext12MonthsAvoidedMinor} className="text-base font-bold text-emerald-700 dark:text-emerald-400" />
            </div>
            <div>
              <div className="text-slate-600 dark:text-slate-400">{t('normalizedMonthlyBurn')}</div>
              <Amount minor={cancellationSavings.normalizedMonthlyBurnAvoidedMinor} className="text-base font-bold text-slate-900 dark:text-white" />
            </div>
            <div>
              <div className="text-slate-600 dark:text-slate-400">{t('annualCommitmentAvoided')}</div>
              <Amount minor={cancellationSavings.annualCommitmentAvoidedMinor} className="text-base font-bold text-slate-900 dark:text-white" />
            </div>
          </div>
        </div>
      )}

      {/* Subscriptions List */}
      <div className="sw-card rounded-3xl overflow-hidden" data-tour="subs-savings-analyzer">
        <div className="px-5 py-4 border-b border-slate-900/[0.08] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('nav_subscriptions')}</h2>
          <span className="text-xs text-slate-600 dark:text-slate-400">{t('savingsSimulator')}</span>
        </div>
        {dataset.subscriptions.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-600 dark:text-slate-400">
            {t('noSubscriptions')}
          </div>
        ) : (
          <div className="divide-y divide-slate-900/[0.07] dark:divide-white/[0.07]">
            {dataset.subscriptions.map((sub) => {
              const nextUnpaid = getNextUnpaidSubscriptionDate(sub, dataset.transactions, effectiveToday);
              const nextUnpaidMk = getMonthKey(nextUnpaid);
              const occId = `sub:${sub.id}:${nextUnpaidMk}`;
              const isPaidSelectedMonth = paidOccIds.has(`sub:${sub.id}:${selectedMonthKey}`);
              const isPaidNext = paidOccIds.has(occId);
              const daysUntil = diffDaysLocal(effectiveToday, nextUnpaid);
              const isOverdue = sub.status === 'active' && !isPaidNext && daysUntil < 0;
              const isDueToday = sub.status === 'active' && !isPaidNext && daysUntil === 0;
              const isPaused = sub.status === 'paused';
              const meta = resolveCategoryMeta(sub.category, dataset.customCategories);

              return (
                <div
                  key={sub.id}
                  className={`px-4 sm:px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5 ${
                    isPaused ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {!isPaused && (
                      <label className="min-w-[36px] min-h-[36px] flex items-center justify-center shrink-0 -ml-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={simSelectedIds.has(sub.id)}
                          onChange={() => toggleSimId(sub.id)}
                          aria-label={`${t('savingsSimulator')}: ${sub.name}`}
                          className="accent-[#7045D9] w-4 h-4"
                        />
                      </label>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">{sub.name}</span>
                        <span className="text-xs text-slate-600 dark:text-slate-400">
                          · {t(sub.cycle)} · {meta.labelKey ? t(meta.labelKey, meta.label) : meta.label}
                        </span>
                        {isPaused && (
                          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">· {t('status_paused')}</span>
                        )}
                        {isPaidSelectedMonth && (
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">· {t('status_paid')}</span>
                        )}
                        {isOverdue && (
                          <span className="text-xs font-semibold text-red-700 dark:text-red-400 inline-flex items-center gap-1">
                            · <AlertTriangle size={12} /> {t('status_overdue')}
                          </span>
                        )}
                        {isDueToday && (
                          <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">· {t('status_due_today')}</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
                        {t('nextRenewal')}: {formatShortDate(nextUnpaid, locale)}
                        {sub.firstDueDate ? ` · ${t('firstDueDate')}: ${formatShortDate(sub.firstDueDate, locale)}` : ''}
                        {sub.trialExpiryDate ? ` · ${t('trialExpiry')}: ${formatShortDate(sub.trialExpiryDate, locale)}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between md:justify-end gap-2 shrink-0">
                    <div className="text-left md:text-right mr-1">
                      <Amount minor={sub.amountMinor} hideDecimalsIfZero className="text-base font-bold text-slate-900 dark:text-white block" />
                      {sub.cycle === 'yearly' && (
                        <span className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                          ≈ <Amount minor={Math.round(sub.amountMinor / 12)} hideDecimalsIfZero /> / {t('monthly').toLowerCase()}
                        </span>
                      )}
                    </div>
                    {!isPaused && (
                      <button
                        type="button"
                        onClick={() => markSubscriptionPaid(sub.id, nextUnpaid, effectiveToday)}
                        className="inline-flex items-center gap-1 px-3 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        <Check size={14} />
                        <span>{t('markPaid')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleSubscriptionStatus(sub.id)}
                      aria-label={isPaused ? `${t('resume')} ${sub.name}` : `${t('pause')} ${sub.name}`}
                      className="sw-btn-ghost min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center"
                    >
                      {isPaused ? <Play size={15} /> : <Pause size={15} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditSub(sub)}
                      aria-label={`${t('edit')} ${sub.name}`}
                      className="sw-btn-ghost min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center"
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSubscription(sub.id)}
                      aria-label={`${t('delete')} ${sub.name}`}
                      className="min-w-[42px] min-h-[42px] rounded-xl text-slate-600 dark:text-slate-300 hover:text-red-700 hover:bg-red-500/10 flex items-center justify-center"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recurring Bills */}
      {dataset.recurringTemplates.length > 0 && (
        <div className="sw-card rounded-3xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('addRecurringBill')}</h2>
          </div>
          <div className="divide-y divide-slate-900/[0.07] dark:divide-white/[0.07]">
            {dataset.recurringTemplates.map((rec) => {
              const targetDate = rec.nextDueDate || rec.firstDueDate || rec.startDate;
              const paid = paidOccIds.has(`rec:${rec.id}:${getMonthKey(targetDate)}`);
              return (
                <div key={rec.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {rec.name}
                      {paid && <span className="ml-2 text-xs text-emerald-700 dark:text-emerald-400">· {t('status_paid')}</span>}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      {t('billingAnchorDay')} {rec.anchorDay} · {t(rec.cycle)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Amount minor={rec.amountMinor} hideDecimalsIfZero className="text-sm font-bold text-slate-900 dark:text-white" />
                    {!paid && (
                      <button
                        type="button"
                        onClick={() => markRecurringPaid(rec.id, targetDate, effectiveToday)}
                        className="sw-btn-ghost px-3 min-h-[40px] rounded-xl hover:bg-emerald-600 hover:text-white hover:border-emerald-600 text-xs font-semibold"
                      >
                        {t('markPaid')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteRecurringTemplate(rec.id)}
                      aria-label={`${t('delete')} ${rec.name}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:text-red-700"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Detected Recurring Patterns */}
      {recurringCandidates.length > 0 && (
        <div className="sw-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-[#7045D9] dark:text-[#B99AFF]" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('detectedRecurring')}</h2>
          </div>
          <div className="divide-y divide-slate-900/[0.07] dark:divide-white/[0.07]">
            {recurringCandidates.map((cand) => (
              <div key={`${cand.note}-${cand.amountMinor}`} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{cand.note}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    {cand.months.join(', ')}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Amount minor={cand.amountMinor} hideDecimalsIfZero className="text-sm font-bold text-slate-900 dark:text-white" />
                  <button
                    type="button"
                    onClick={() => openNewSub({ name: cand.note, amountMinor: cand.amountMinor, category: cand.category })}
                    className="px-3.5 min-h-[40px] rounded-xl bg-[#7045D9]/12 text-[#7045D9] dark:text-[#D9C7FF] text-xs font-semibold hover:bg-[#7045D9] hover:text-white transition-colors"
                  >
                    {t('trackAsSub')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add/Edit Subscription Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-end md:items-center justify-center md:p-4"
          onClick={() => setModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={editingSub ? t('edit') : t('addSubscription')}
        >
          <div className="w-full md:max-w-lg sw-card rounded-t-[28px] md:rounded-[28px] p-6 pb-safe max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingSub ? t('edit') : t('addSubscription')}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={t('close')}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveSub} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t('purchaseName')} *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="sw-field w-full px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t('amount')} *</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    placeholder="0.00"
                    className="sw-field w-full px-3.5 py-2.5 text-sm font-mono tabular-nums min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t('billingCycle')}</label>
                  <select
                    value={cycle}
                    onChange={(e) => setCycle(e.target.value as BillingCycle)}
                    className="sw-field w-full px-3 py-2.5 text-sm min-h-[44px]"
                  >
                    <option value="monthly">{t('monthly')}</option>
                    <option value="yearly">{t('yearly')}</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t('firstDueDate')} *</label>
                  <input
                    type="date"
                    required
                    value={firstDueDate}
                    onChange={(e) => setFirstDueDate(e.target.value)}
                    className="sw-field w-full px-3 py-2.5 text-sm tabular-nums min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t('category')}</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="sw-field w-full px-3 py-2.5 text-sm min-h-[44px]"
                  >
                    {EXPENSE_CATEGORY_IDS.map((cid) => (
                      <option key={cid} value={cid}>{t(`cat_${cid}`, cid)}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t('reminderLead')}</label>
                  <select
                    value={reminderDays}
                    onChange={(e) => setReminderDays(Number(e.target.value) as 1 | 3 | 7 | 14)}
                    className="sw-field w-full px-3 py-2.5 text-sm min-h-[44px]"
                  >
                    <option value={1}>1 {t('daySingular')}</option>
                    <option value={3}>3 {t('dayPlural')}</option>
                    <option value={7}>7 {t('dayPlural')}</option>
                    <option value={14}>14 {t('dayPlural')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t('trialExpiry')}</label>
                  <input
                    type="date"
                    value={trialExpiryDate}
                    onChange={(e) => setTrialExpiryDate(e.target.value)}
                    className="sw-field w-full px-3 py-2.5 text-sm tabular-nums min-h-[44px]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t('paymentMethod')}</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="sw-field w-full px-3 py-2.5 text-sm min-h-[44px]"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>{t(`pm_${pm}`, pm)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t('note')}</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="sw-field w-full px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>
              {formErr && <p className="text-xs font-medium text-red-700 dark:text-red-400">{formErr}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="sw-btn-ghost px-4 min-h-[44px] rounded-xl text-sm font-semibold">
                  {t('cancel')}
                </button>
                <button type="submit" className="sw-btn-primary px-5 min-h-[44px] rounded-xl text-sm font-semibold">
                  {t('save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Recurring Bill Modal */}
      {recModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setRecModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={t('addRecurringBill')}
        >
          <div className="w-full max-w-md sw-card rounded-[28px] p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4">{t('addRecurringBill')}</h2>
            <form onSubmit={handleSaveRecurring} className="space-y-3.5">
              <input
                type="text"
                required
                placeholder={t('note')}
                value={recName}
                onChange={(e) => setRecName(e.target.value)}
                className="sw-field w-full px-3.5 py-2.5 text-sm min-h-[44px]"
              />
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder={t('amount')}
                value={recAmount}
                onChange={(e) => setRecAmount(e.target.value)}
                className="sw-field w-full px-3.5 py-2.5 text-sm font-mono tabular-nums min-h-[44px]"
              />
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{t('firstDueDate')}</label>
                <input
                  type="date"
                  required
                  value={recFirstDue}
                  onChange={(e) => setRecFirstDue(e.target.value)}
                  className="sw-field w-full px-3.5 py-2.5 text-sm tabular-nums min-h-[44px]"
                />
              </div>
              <select
                value={recCat}
                onChange={(e) => setRecCat(e.target.value)}
                className="sw-field w-full px-3 py-2.5 text-sm min-h-[44px]"
              >
                {EXPENSE_CATEGORY_IDS.map((cid) => (
                  <option key={cid} value={cid}>{t(`cat_${cid}`, cid)}</option>
                ))}
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRecModalOpen(false)} className="sw-btn-ghost px-4 min-h-[44px] rounded-xl text-sm font-semibold">
                  {t('cancel')}
                </button>
                <button type="submit" className="sw-btn-primary px-5 min-h-[44px] rounded-xl text-sm font-semibold">
                  {t('save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
});
