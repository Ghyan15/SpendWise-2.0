import { memo, useEffect, useMemo, useState } from 'react';
import { Trash2, PlusCircle, CheckCircle2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Amount } from '../Amount';
import {
  compareMonthKeys,
  formatDateParts,
  formatMonthLabel,
  formatShortDate,
  getDayOfWeek,
  getDaysInMonthKey,
  getMonthKey,
  parseMonthKey,
} from '../../utils/dateUtils';
import { formatCompactMoney } from '../../utils/money';

export const CalendarView = memo(function CalendarView() {
  const {
    dataset,
    snapshot,
    reminderGroups,
    selectedMonthKey,
    effectiveToday,
    preferences,
    openAddTransaction,
    convertPlannedToTransaction,
    deletePlannedPurchase,
    markSubscriptionPaid,
    markRecurringPaid,
    locale,
    t,
  } = useApp();

  const initialDay =
    getMonthKey(effectiveToday) === selectedMonthKey ? effectiveToday : `${selectedMonthKey}-01`;
  const [selectedDay, setSelectedDay] = useState<string>(initialDay);

  // Sync selectedDay whenever selectedMonthKey changes so + Add always targets the displayed month
  useEffect(() => {
    setSelectedDay((prev) => {
      if (getMonthKey(prev) === selectedMonthKey) return prev;
      return getMonthKey(effectiveToday) === selectedMonthKey
        ? effectiveToday
        : `${selectedMonthKey}-01`;
    });
  }, [selectedMonthKey, effectiveToday]);

  const { year, month } = parseMonthKey(selectedMonthKey);
  const daysInMonth = getDaysInMonthKey(selectedMonthKey);
  const firstDow = getDayOfWeek(formatDateParts(year, month, 1));

  const weekdayLabels = useMemo(() => {
    try {
      const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short' });
      // 2026-02-01 is a Sunday
      return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2026, 1, 1 + i)));
    } catch {
      return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    }
  }, [locale]);

  const dayMap = useMemo(() => {
    const map = new Map<
      string,
      { expenseMinor: number; incomeMinor: number; hasSub: boolean; hasPlanned: boolean; hasOverdue: boolean }
    >();
    const ensure = (d: string) => {
      if (!map.has(d)) map.set(d, { expenseMinor: 0, incomeMinor: 0, hasSub: false, hasPlanned: false, hasOverdue: false });
      return map.get(d)!;
    };

    for (const tx of dataset.transactions) {
      if (!tx.date.startsWith(selectedMonthKey)) continue;
      const e = ensure(tx.date);
      if (tx.type === 'expense') e.expenseMinor += tx.amountMinor;
      else e.incomeMinor += tx.amountMinor;
    }
    for (const occ of snapshot.occurrences) {
      const e = ensure(occ.dueDate);
      e.hasSub = true;
      if (occ.status === 'overdue') e.hasOverdue = true;
    }
    for (const pp of snapshot.plannedInMonth) {
      ensure(pp.plannedDate).hasPlanned = true;
    }
    return map;
  }, [dataset.transactions, snapshot.occurrences, snapshot.plannedInMonth, selectedMonthKey]);

  const selectedTxs = dataset.transactions.filter((tx) => tx.date === selectedDay);
  const selectedOccs = snapshot.occurrences.filter((o) => o.dueDate === selectedDay);
  const selectedPlanned = dataset.plannedPurchases.filter((p) => p.plannedDate === selectedDay);
  const selectedTrials = dataset.subscriptions.filter((s) => s.trialExpiryDate === selectedDay);

  const cells: Array<number | null> = [
    ...Array.from({ length: firstDow }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const allActionable = [
    ...reminderGroups.overdue,
    ...reminderGroups.dueToday,
    ...reminderGroups.upcoming,
  ];
  const crossMonthReminders = allActionable.filter((o) => !o.dueDate.startsWith(selectedMonthKey));

  const getRelativeMonthBadge = (dueDate: string): string => {
    const cmp = compareMonthKeys(getMonthKey(dueDate), selectedMonthKey);
    if (cmp < 0) return t('earlierMonthBadge', 'Previous month');
    if (cmp > 0) return t('nextMonthBadge', 'Next month');
    return '';
  };

  return (
    <div className="space-y-6" data-tour="calendar-section">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#24163D] dark:text-[#F8F6FF]">
          {t('calendarTitle')}
        </h1>
        <p className="text-xs md:text-sm text-[#5B4978] dark:text-[#C8BDE0] mt-0.5">
          {formatMonthLabel(selectedMonthKey, locale)} · {t('selectDayPrompt')}
        </p>
      </div>

      {crossMonthReminders.length > 0 && (
        <section className="sw-glass rounded-3xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold text-[#24163D] dark:text-[#F8F6FF]">
              {t('rollingRemindersTitle')}
            </h2>
            <span className="text-xs text-[#5B4978] dark:text-[#C8BDE0]">{t('rollingWindowNote')}</span>
          </div>
          <div className="divide-y divide-[#24163D]/10 dark:divide-white/10">
            {crossMonthReminders.map((occ) => {
              const badge = getRelativeMonthBadge(occ.dueDate);
              return (
                <div key={occ.occurrenceId} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#24163D] dark:text-[#F8F6FF] truncate">
                      {occ.name}
                    </div>
                    <div className="text-xs text-[#5B4978] dark:text-[#C8BDE0] tabular-nums">
                      {formatShortDate(occ.dueDate, locale)} ·{' '}
                      <span className={occ.status === 'overdue' ? 'text-red-700 dark:text-red-400 font-semibold' : ''}>
                        {t(`status_${occ.status}`)}
                      </span>
                      {badge ? ` · ${badge}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Amount minor={occ.amountMinor} hideDecimalsIfZero className="text-sm font-bold tabular-nums" />
                    <button
                      type="button"
                      onClick={() =>
                        occ.sourceType === 'subscription'
                          ? markSubscriptionPaid(occ.sourceId, occ.originalDueDate)
                          : markRecurringPaid(occ.sourceId, occ.originalDueDate)
                      }
                      className="sw-btn-ghost px-3 min-h-[44px] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />
                      <span>{t('markPaid')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Calendar Grid */}
        <div className="sw-card rounded-3xl p-4 md:p-6 lg:col-span-2">
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 mb-2">
            {weekdayLabels.map((wd, i) => (
              <div key={i} className="text-center text-[11px] font-semibold text-[#5B4978] dark:text-[#C8BDE0] py-1 truncate">
                {wd}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {cells.map((day, idx) => {
              if (day === null) return <div key={`empty-${idx}`} />;
              const dateStr = formatDateParts(year, month, day);
              const info = dayMap.get(dateStr);
              const isToday = dateStr === effectiveToday;
              const isSelected = dateStr === selectedDay;
              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => setSelectedDay(dateStr)}
                  aria-pressed={isSelected}
                  data-date={dateStr}
                  className={`min-h-[56px] sm:min-h-[76px] p-1 sm:p-1.5 rounded-xl flex flex-col items-start justify-between text-left transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7045D9] dark:focus-visible:ring-[#B99AFF] ${
                    isSelected
                      ? 'bg-[#7045D9]/12 border-[#7045D9] dark:bg-[#B99AFF]/14 dark:border-[#B99AFF]'
                      : isToday
                      ? 'bg-[#24163D]/[0.04] dark:bg-white/10 border-[#7045D9]/45 dark:border-[#B99AFF]/45'
                      : 'border-transparent hover:bg-[#7045D9]/[0.06] dark:hover:bg-white/5'
                  }`}
                >
                  <span
                    className={`text-xs font-bold tabular-nums ${
                      isToday ? 'text-[#7045D9] dark:text-[#B99AFF]' : 'text-[#24163D] dark:text-[#F8F6FF]'
                    }`}
                  >
                    {day}
                  </span>
                  {info && (
                    <div className="w-full space-y-0.5 overflow-hidden">
                      {info.expenseMinor > 0 && (
                        <div className="text-[10px] font-semibold text-[#5B4978] dark:text-[#D5CCE8] truncate tabular-nums">
                          {formatCompactMoney(info.expenseMinor, preferences.currency, preferences.privacyMode)}
                        </div>
                      )}
                      {info.incomeMinor > 0 && (
                        <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 truncate tabular-nums">
                          +{formatCompactMoney(info.incomeMinor, preferences.currency, preferences.privacyMode)}
                        </div>
                      )}
                      <div className="flex items-center gap-1 pt-0.5">
                        {info.hasOverdue && <span className="w-1.5 h-1.5 rounded-full bg-red-600" aria-label={t('status_overdue')} />}
                        {info.hasSub && !info.hasOverdue && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" aria-label={t('upcomingRenewals')} />}
                        {info.hasPlanned && <span className="w-1.5 h-1.5 rounded-full bg-[#7045D9] dark:bg-[#B99AFF]" aria-label={t('plannedPurchases')} />}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#5B4978] dark:text-[#C8BDE0] mt-4 pt-3 border-t border-[#24163D]/10 dark:border-white/10">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
              {t('upcomingRenewals')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-red-600" aria-hidden="true" />
              {t('status_overdue')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#7045D9] dark:bg-[#B99AFF]" aria-hidden="true" />
              {t('plannedPurchases')}
            </span>
          </div>
        </div>

        {/* Selected Day Details */}
        <div className="sw-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#24163D] dark:text-[#F8F6FF] tabular-nums" data-testid="calendar-selected-day">
              {formatShortDate(selectedDay, locale)}
            </h2>
            <button
              type="button"
              onClick={() => openAddTransaction({ date: selectedDay })}
              className="sw-btn-ghost px-3 min-h-[44px] rounded-xl text-xs font-semibold text-[#7045D9] dark:text-[#B99AFF]"
            >
              + {t('addTransaction')}
            </button>
          </div>

          {selectedTxs.length === 0 &&
          selectedOccs.length === 0 &&
          selectedPlanned.length === 0 &&
          selectedTrials.length === 0 ? (
            <p className="text-xs text-[#5B4978] dark:text-[#C8BDE0] py-6 text-center">{t('noTransactions')}</p>
          ) : (
            <div className="space-y-4">
              {selectedOccs.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-[#5B4978] dark:text-[#C8BDE0] mb-2">
                    {t('unpaidCommitments')}
                  </h3>
                  <div className="divide-y divide-[#24163D]/10 dark:divide-white/10">
                    {selectedOccs.map((o) => (
                      <div key={o.occurrenceId} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-[#24163D] dark:text-[#F8F6FF] truncate">{o.name}</div>
                          <div className="text-[11px] text-[#5B4978] dark:text-[#C8BDE0]">
                            {t(`status_${o.status}`)}
                            {o.paidDate ? ` · ${formatShortDate(o.paidDate, locale)}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Amount minor={o.amountMinor} hideDecimalsIfZero className="font-bold tabular-nums" />
                          {o.status !== 'paid' && (
                            <button
                              type="button"
                              onClick={() =>
                                o.sourceType === 'subscription'
                                  ? markSubscriptionPaid(o.sourceId, o.originalDueDate)
                                  : markRecurringPaid(o.sourceId, o.originalDueDate)
                              }
                              className="sw-btn-ghost px-2.5 min-h-[44px] rounded-xl text-[11px] font-semibold"
                            >
                              {t('markPaid')}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedTrials.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-amber-700 dark:text-amber-300 mb-2">
                    {t('trialExpirations')}
                  </h3>
                  <div className="space-y-2">
                    {selectedTrials.map((s) => (
                      <div
                        key={s.id}
                        className="text-xs bg-amber-500/10 px-3 py-2.5 rounded-xl font-semibold text-amber-900 dark:text-amber-200"
                      >
                        {s.name} · {t('trialExpiry')}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedPlanned.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-[#7045D9] dark:text-[#B99AFF] mb-2">
                    {t('plannedPurchases')}
                  </h3>
                  <div className="space-y-2">
                    {selectedPlanned.map((pp) => (
                      <div key={pp.id} className="bg-[#7045D9]/10 dark:bg-[#B99AFF]/12 px-3 py-2 rounded-xl flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#24163D] dark:text-[#F8F6FF] truncate">{pp.name}</div>
                          <Amount
                            minor={pp.amountMinor}
                            hideDecimalsIfZero
                            className="text-[11px] font-bold text-[#7045D9] dark:text-[#D9C7FF] tabular-nums"
                          />
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => convertPlannedToTransaction(pp.id)}
                            aria-label={`${t('addActual')}: ${pp.name}`}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 rounded-xl"
                          >
                            <PlusCircle size={17} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deletePlannedPurchase(pp.id)}
                            aria-label={`${t('delete')}: ${pp.name}`}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-red-700 dark:text-red-400 hover:bg-red-500/10 rounded-xl"
                          >
                            <Trash2 size={17} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedTxs.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-[#5B4978] dark:text-[#C8BDE0] mb-2">
                    {t('nav_transactions')}
                  </h3>
                  <div className="divide-y divide-[#24163D]/10 dark:divide-white/10">
                    {selectedTxs.map((tx) => (
                      <button
                        key={tx.id}
                        type="button"
                        onClick={() => openAddTransaction(tx)}
                        className="w-full flex items-center justify-between text-xs px-2 min-h-[44px] rounded-xl hover:bg-[#7045D9]/5 dark:hover:bg-white/5 text-left"
                      >
                        <span className="font-medium text-[#24163D] dark:text-[#F8F6FF] truncate pr-2">
                          {tx.note || t(`cat_${tx.category}`, tx.category)}
                        </span>
                        <Amount
                          minor={tx.type === 'income' ? tx.amountMinor : -tx.amountMinor}
                          showSign
                          className={`font-bold shrink-0 tabular-nums ${
                            tx.type === 'income' ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#24163D] dark:text-[#F8F6FF]'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
