import { memo, useEffect, useId, useMemo, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  ArrowUpRight,
  Plus,
  Upload,
  Repeat,
  Target,
  SlidersHorizontal,
  Info,
  RotateCcw,
} from 'lucide-react';
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { Amount } from '../Amount';
import { CategoryIcon } from '../CategoryIcon';
import { resolveCategoryMeta } from '../../utils/categories';
import {
  addMonthsToMonthKey,
  diffDaysLocal,
  formatMonthLabel,
  formatShortDate,
} from '../../utils/dateUtils';
import { computeMonthSnapshot } from '../../engine/financialEngine';
import { formatCompactMoney, formatUtilizationPercent, minorToMajorNumber } from '../../utils/money';
import { formatInsightCopy } from '../../utils/insightCopy';
import { DashboardCardPrefs } from '../../types/finance';

export const OverviewView = memo(function OverviewView() {
  const {
    dataset,
    snapshot,
    reminderGroups,
    healthScore,
    insights,
    selectedMonthKey,
    effectiveToday,
    effectiveReducedMotion,
    isDemoMode,
    reloadDemoSamples,
    preferences,
    updatePreferences,
    setActivePage,
    openAddTransaction,
    setSimulatorOpen,
    setCsvModalOpen,
    markSubscriptionPaid,
    markRecurringPaid,
    fmtMoney,
    locale,
    t,
  } = useApp();

  const [explainOpen, setExplainOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [chartsReady, setChartsReady] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setChartsReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const cards = preferences.dashboardCards;
  const demoEmpty =
    isDemoMode &&
    dataset.transactions.length === 0 &&
    dataset.subscriptions.length === 0 &&
    Object.keys(dataset.budgets).length === 0;

  const greeting = useMemo(() => {
    const hr = new Date().getHours();
    const base = hr < 12 ? t('greetMorning') : hr < 17 ? t('greetAfternoon') : t('greetEvening');
    const cleanName = preferences.userName?.trim();
    return cleanName ? `${base}, ${cleanName}.` : base;
  }, [preferences.userName, t]);

  const categoryChartData = useMemo(() => {
    return Object.entries(snapshot.categoryTotalsMinor)
      .filter(([, val]) => val > 0)
      .map(([catId, val]) => {
        const meta = resolveCategoryMeta(catId, dataset.customCategories, preferences.colorBlindFriendly);
        return {
          id: catId,
          name: meta.labelKey ? t(meta.labelKey, meta.label) : meta.label,
          value: minorToMajorNumber(val),
          minor: val,
          color: meta.color,
        };
      })
      .sort((a, b) => b.minor - a.minor);
  }, [snapshot.categoryTotalsMinor, dataset.customCategories, preferences.colorBlindFriendly, t]);

  const financialView = useMemo(
    () => ({
      schemaVersion: dataset.schemaVersion,
      transactions: dataset.transactions,
      subscriptions: dataset.subscriptions,
      recurringTemplates: dataset.recurringTemplates,
      budgets: dataset.budgets,
      plannedPurchases: dataset.plannedPurchases,
      savingsGoals: dataset.savingsGoals,
      customCategories: dataset.customCategories,
      notifications: [],
      dismissedNotificationIds: [],
      updatedAt: '',
    }),
    [
      dataset.schemaVersion,
      dataset.transactions,
      dataset.subscriptions,
      dataset.recurringTemplates,
      dataset.budgets,
      dataset.plannedPurchases,
      dataset.savingsGoals,
      dataset.customCategories,
    ]
  );

  const trendData = useMemo(() => {
    const keys = [-3, -2, -1, 0].map((d) => addMonthsToMonthKey(selectedMonthKey, d));
    return keys.map((mk) => {
      const s = mk === selectedMonthKey ? snapshot : computeMonthSnapshot(financialView, mk, effectiveToday);
      const shortLabel = formatMonthLabel(mk, locale).split(' ')[0].slice(0, 3);
      return {
        month: shortLabel,
        income: minorToMajorNumber(s.incomeMinor),
        expense: minorToMajorNumber(s.actualExpenseMinor),
        incomeMinor: s.incomeMinor,
        expenseMinor: s.actualExpenseMinor,
      };
    });
  }, [financialView, snapshot, selectedMonthKey, effectiveToday, locale]);

  // Strictly separate overdue, due today, and upcoming 7-day renewals
  const upcomingItems = useMemo(() => {
    const seen = new Set<string>();
    const list = [];
    for (const occ of [...reminderGroups.dueToday, ...reminderGroups.upcoming]) {
      if (occ.status === 'paid' || seen.has(occ.occurrenceId)) continue;
      seen.add(occ.occurrenceId);
      list.push(occ);
    }
    return list.slice(0, 4);
  }, [reminderGroups]);

  const overdueItems = reminderGroups.overdue;

  const warningItems = useMemo(() => {
    const list: Array<{
      id: string;
      level: 'warning' | 'critical';
      title: string;
      detail: string;
      target: 'budgets' | 'subscriptions' | 'transactions';
    }> = [];

    if (snapshot.hasOverallBudget && snapshot.budgetAlertLevel === 'critical') {
      const utilText = preferences.privacyMode ? '••%' : formatUtilizationPercent(snapshot.budgetUtilizationPercent);
      list.push({
        id: 'overall-crit',
        level: 'critical',
        title: `${t('overallMonthlyBudget')} · ${t('status_critical')}`,
        detail:
          snapshot.budgetDeficitMinor > 0
            ? `${utilText} · ${t('overBy')} ${fmtMoney(snapshot.budgetDeficitMinor, { hideDecimalsIfZero: true })}`
            : `${utilText} · ${t('onExactLimit')}`,
        target: 'budgets',
      });
    } else if (snapshot.hasOverallBudget && snapshot.budgetAlertLevel === 'warning') {
      const utilText = preferences.privacyMode ? '••%' : formatUtilizationPercent(snapshot.budgetUtilizationPercent);
      list.push({
        id: 'overall-warn',
        level: 'warning',
        title: `${t('overallMonthlyBudget')} · ${t('status_warning')}`,
        detail: `${utilText} ${t('budgetUtilization').toLowerCase()}`,
        target: 'budgets',
      });
    }

    for (const cs of Object.values(snapshot.categoryStatuses)) {
      if (!cs.hasBaseBudget) continue;
      const meta = resolveCategoryMeta(cs.categoryId, dataset.customCategories);
      const catName = meta.labelKey ? t(meta.labelKey, meta.label) : meta.label;
      const utilText = preferences.privacyMode ? '••%' : formatUtilizationPercent(cs.utilizationPercent);
      if (cs.alertLevel === 'critical') {
        list.push({
          id: `cat-crit-${cs.categoryId}`,
          level: 'critical',
          title: cs.deficitMinor > 0 ? `${catName} · ${t('status_critical')}` : `${catName} · ${t('limitReached')}`,
          detail:
            cs.deficitMinor > 0
              ? `${utilText} · ${t('overBy')} ${fmtMoney(cs.deficitMinor, { hideDecimalsIfZero: true })}`
              : `${utilText} · ${t('onExactLimit')}`,
          target: 'budgets',
        });
      } else if (cs.alertLevel === 'warning' || cs.isVelocityWarning) {
        list.push({
          id: `cat-warn-${cs.categoryId}`,
          level: 'warning',
          title: `${catName} · ${t('status_warning')}`,
          detail: `${utilText} ${t('budgetUtilization').toLowerCase()}`,
          target: 'budgets',
        });
      }
    }

    if (overdueItems.length > 0) {
      const overdueTotalMinor = overdueItems.reduce((sum, item) => sum + item.amountMinor, 0);
      list.push({
        id: 'sub-overdue',
        level: 'critical',
        title: `${overdueItems.length} ${t('overdueCommitments')}`,
        detail: `${fmtMoney(overdueTotalMinor, { hideDecimalsIfZero: true })} · ${t('asOfDate', 'as of')} ${formatShortDate(effectiveToday, locale)}`,
        target: 'subscriptions',
      });
    }
    return list.slice(0, 4);
  }, [snapshot, overdueItems, dataset.customCategories, effectiveToday, locale, fmtMoney, preferences.privacyMode, t]);

  const toggleCard = (key: keyof DashboardCardPrefs) => {
    updatePreferences({
      dashboardCards: {
        ...cards,
        [key]: !cards[key],
      },
    });
  };

  const tooltipContentStyle = {
    backgroundColor: 'var(--sw-surface-solid)',
    border: '1px solid var(--sw-border-strong)',
    borderRadius: '14px',
    color: 'var(--sw-text)',
    fontSize: '12px',
    boxShadow: 'var(--sw-shadow)',
  };

  return (
    <div className="space-y-5 md:space-y-6">
      {/* Header row */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
            {greeting}
          </h1>
          <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
            {formatMonthLabel(selectedMonthKey, locale)} · {snapshot.remainingDays} {t('remainingDays').toLowerCase()}
          </p>
        </div>
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setCustomizeOpen((prev) => !prev)}
            aria-expanded={customizeOpen}
            className="inline-flex items-center gap-1.5 px-3 min-h-[44px] lg:min-h-[38px] rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] whitespace-nowrap"
          >
            <SlidersHorizontal size={15} />
            <span className="hidden sm:inline">{t('customizeCards')}</span>
          </button>
          {customizeOpen && (
            <div className="absolute right-0 top-full mt-2 w-60 sw-card rounded-2xl p-3 z-20 space-y-1">
              {(
                [
                  ['summaryGrid', t('monthlyIncome')],
                  ['warnings', t('proactiveWarnings')],
                  ['upcomingRenewals', t('upcomingRenewals')],
                  ['healthScore', t('financialHealthScore')],
                  ['insights', t('smartInsights')],
                  ['categoryChart', t('categoryBreakdown')],
                  ['trendChart', t('incomeVsExpense')],
                  ['recentTransactions', t('recentTransactions')],
                  ['savingsGoals', t('savingsGoalsPreview')],
                ] as Array<[keyof DashboardCardPrefs, string]>
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  <span className="truncate">{label}</span>
                  <input
                    type="checkbox"
                    checked={cards[key]}
                    onChange={() => toggleCard(key)}
                    className="accent-[#7045D9] rounded w-4 h-4 shrink-0"
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Empty demo recovery strip */}
      {demoEmpty && (
        <div className="sw-glass rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <p className="text-sm text-slate-700 dark:text-slate-200">{t('emptyDemoNotice')}</p>
          <button
            type="button"
            onClick={reloadDemoSamples}
            className="sw-btn-primary inline-flex items-center gap-1.5 px-4 min-h-[42px] rounded-xl text-xs font-semibold shrink-0"
          >
            <RotateCcw size={14} />
            <span>{t('reloadDemoSamples')}</span>
          </button>
        </div>
      )}

      {/* Signature Hero Panel: Smart Safe to Spend with Translucent SVG Arc Meter */}
      <section className="sw-glass-hero rounded-[28px] sm:rounded-[32px] p-4 sm:p-6 md:p-8" aria-label={t('smartSafeToSpend')} data-tour="dashboard-hero">
        {snapshot.hasOverallBudget ? (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_270px] gap-4 sm:gap-6 items-center">
              {/* Primary focal side: Arc meter + figure + CTAs */}
              <div className="flex flex-col sm:flex-row items-center sm:items-center gap-3 sm:gap-7 min-w-0">
                <SafeToSpendArc
                  percent={snapshot.budgetUtilizationPercent ?? 0}
                  alertLevel={snapshot.budgetAlertLevel}
                  privacyMode={preferences.privacyMode}
                  label={t('budgetUtilization')}
                  reducedMotion={effectiveReducedMotion}
                />

                <div className="flex-1 min-w-0 text-center sm:text-left space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {snapshot.budgetAlertLevel === 'critical' ? (
                      <XCircle size={14} className="text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                    ) : snapshot.budgetAlertLevel === 'warning' ? (
                      <AlertTriangle size={14} className="text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    )}
                    <span>{t('smartSafeToSpend')}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        snapshot.budgetAlertLevel === 'critical'
                          ? 'text-red-700 dark:text-red-400'
                          : snapshot.budgetAlertLevel === 'warning'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }
                    >
                      {t(`status_${snapshot.budgetAlertLevel}`)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-baseline justify-center sm:justify-start gap-x-2.5 gap-y-0.5" data-tour="safe-to-spend">
                    <Amount
                      minor={snapshot.smartSafeToSpendMinor}
                      className={`text-3xl sm:text-5xl font-extrabold tracking-tight tabular-nums ${
                        snapshot.smartDeficitMinor > 0
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    />
                    <span className="text-sm font-medium text-slate-600 dark:text-slate-400">
                      {t('perDay')}
                    </span>
                  </div>

                  {snapshot.smartDeficitMinor > 0 && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
                      <XCircle size={14} aria-hidden="true" />
                      <span>
                        {t('overspendingState')}: <Amount minor={snapshot.smartDeficitMinor} />
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <span>
                      {t('standardSafeToSpend')}:{' '}
                      <Amount minor={snapshot.standardSafeToSpendMinor} className="font-semibold text-slate-900 dark:text-white" />
                    </span>
                    <span className="hidden sm:inline" aria-hidden="true">·</span>
                    <span>
                      <Amount minor={snapshot.actualExpenseMinor} hideDecimalsIfZero className="font-semibold text-slate-900 dark:text-white" /> /{' '}
                      <Amount minor={snapshot.effectiveBudgetMinor} hideDecimalsIfZero />
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setSimulatorOpen(true)}
                      data-tour="afford-btn"
                      className="sw-btn-primary inline-flex items-center justify-center gap-2 px-4 sm:px-5 min-h-[44px] rounded-2xl text-sm font-semibold whitespace-nowrap"
                    >
                      <Calculator size={16} aria-hidden="true" />
                      <span>{t('canIAffordIt')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddTransaction(null)}
                      data-tour="add-tx-btn"
                      className="sw-btn-ghost inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-2xl text-sm font-semibold whitespace-nowrap"
                    >
                      <Plus size={16} aria-hidden="true" />
                      <span>{t('addTransaction')}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Desktop compact breakdown rail (non-double-counted) */}
              <div className="hidden lg:flex flex-col justify-center gap-2.5 pl-6 border-l border-slate-900/10 dark:border-white/10 text-xs">
                <BreakdownRow label={t('effectiveBudget')} minor={snapshot.effectiveBudgetMinor} />
                <BreakdownRow label={t('actualSpent')} minor={snapshot.actualExpenseMinor} />
                <BreakdownRow label={t('remainingBudget')} minor={snapshot.remainingBudgetMinor} highlightNegative />
                <BreakdownRow
                  label={t('unpaidCommitments')}
                  minor={snapshot.unpaidSubscriptionsInRemainingMonthMinor + snapshot.unpaidRecurringInRemainingMonthMinor}
                />
                {snapshot.unpaidOverdueCommitmentsMinor > 0 && (
                  <BreakdownRow
                    label={t('overdueCommitments')}
                    minor={snapshot.unpaidOverdueCommitmentsMinor}
                    emphasizeRed
                  />
                )}
                <BreakdownRow label={t('reservedSavings')} minor={snapshot.reservedUnpaidSavingsMinor} />
                <div className="pt-2 border-t border-slate-900/10 dark:border-white/10 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setExplainOpen((v) => !v)}
                    aria-expanded={explainOpen}
                    className="inline-flex items-center gap-1 font-semibold text-[#7045D9] dark:text-[#B99AFF] hover:underline min-h-[32px]"
                  >
                    <span>{t('howCalculated')}</span>
                    {explainOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>
              </div>
            </div>

            {/* Mobile tap-to-expand breakdown toggle */}
            <div className="lg:hidden mt-4 pt-3 border-t border-slate-900/10 dark:border-white/10 flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                {t('remainingBudget')}:{' '}
                <Amount
                  minor={snapshot.remainingBudgetMinor}
                  className={`font-semibold ${snapshot.remainingBudgetMinor < 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}
                />
              </span>
              <button
                type="button"
                onClick={() => setExplainOpen((v) => !v)}
                aria-expanded={explainOpen}
                className="inline-flex items-center gap-1 font-semibold text-[#7045D9] dark:text-[#B99AFF] min-h-[36px] px-2 -mr-2 rounded-lg"
              >
                <span>{explainOpen ? t('hideBreakdown') : t('showBreakdown')}</span>
                {explainOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
            </div>

            {explainOpen && (
              <div className="mt-4 pt-4 border-t border-slate-900/10 dark:border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-3 text-xs">
                <ExplainItem label={t('baseBudget')} minor={snapshot.overallBaseBudgetMinor} />
                <ExplainItem label={t('openingCarryOver')} minor={snapshot.openingCarryOverMinor} showSign />
                <ExplainItem label={t('effectiveBudget')} minor={snapshot.effectiveBudgetMinor} />
                <ExplainItem label={t('actualSpent')} minor={snapshot.actualExpenseMinor} />
                <ExplainItem label={t('unpaidCommitments')} minor={snapshot.unpaidSubscriptionsInRemainingMonthMinor + snapshot.unpaidRecurringInRemainingMonthMinor} />
                <ExplainItem label={t('overdueCommitments')} minor={snapshot.unpaidOverdueCommitmentsMinor} />
                <ExplainItem label={t('reservedSavings')} minor={snapshot.reservedUnpaidSavingsMinor} />
                <ExplainItem label={t('availableBudget')} minor={snapshot.smartAvailableBalanceMinor} />
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col sm:flex-row items-center gap-6">
            <SafeToSpendArc
              percent={0}
              alertLevel="unset"
              privacyMode={preferences.privacyMode}
              label={t('status_unset')}
              reducedMotion={effectiveReducedMotion}
              unset
            />
            <div className="flex-1 text-center sm:text-left min-w-0">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {t('smartSafeToSpend')}
              </div>
              <p className="text-base md:text-lg font-semibold text-slate-900 dark:text-white">
                {t('noBudgetSetHero')}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                {t('actualSpent')}:{' '}
                <Amount minor={snapshot.actualExpenseMinor} className="font-semibold text-slate-900 dark:text-white" />
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('budgets')}
              className="sw-btn-primary px-6 min-h-[48px] rounded-2xl text-sm font-semibold whitespace-nowrap shrink-0"
            >
              {t('setBudgetNow')}
            </button>
          </div>
        )}
      </section>

      {/* Secondary summary strip */}
      {cards.summaryGrid && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4" aria-label={t('monthlyIncome')}>
          <MetricCard
            label={t('monthlyIncome')}
            minor={snapshot.incomeMinor}
            accent="emerald"
            onClick={() => setActivePage('transactions')}
          />
          <MetricCard
            label={t('totalExpenditure')}
            minor={snapshot.actualExpenseMinor}
            accent="slate"
            onClick={() => setActivePage('transactions')}
          />
          <MetricCard
            label={t('netCashFlow')}
            minor={snapshot.netCashFlowMinor}
            accent={snapshot.netCashFlowMinor >= 0 ? 'emerald' : 'red'}
            sub={
              snapshot.savingsRatePercent !== null
                ? `${t('savingsRate')} ${preferences.privacyMode ? '••%' : `${snapshot.savingsRatePercent.toFixed(1)}%`}`
                : undefined
            }
            onClick={() => setActivePage('analytics')}
          />
          <MetricCard
            label={t('projectedSpend')}
            minor={snapshot.projectedMonthEndSpendMinor}
            accent={snapshot.projectedOverspendingMinor > 0 ? 'red' : 'blue'}
            dataTour="forecast-card"
            sub={
              snapshot.hasOverallBudget
                ? snapshot.projectedOverspendingMinor > 0
                  ? `${t('overBy')} ${fmtMoney(snapshot.projectedOverspendingMinor, { hideDecimalsIfZero: true })}`
                  : `${t('forecastSurplus')} ${fmtMoney(snapshot.projectedSurplusDeficitMinor, { hideDecimalsIfZero: true })}`
                : `${t('monthlySubBurn')} ${fmtMoney(snapshot.monthlySubscriptionBurnMinor, { hideDecimalsIfZero: true })}`
            }
            onClick={() => setActivePage('budgets')}
          />
        </section>
      )}

      {/* Proactive Warnings & Health Score */}
      {(cards.warnings || cards.healthScore) && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-5">
          {cards.warnings && (
            <div className={`sw-card rounded-3xl p-5 md:p-6 ${cards.healthScore ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('proactiveWarnings')}</h2>
                <button
                  type="button"
                  onClick={() => setActivePage('budgets')}
                  className="text-xs font-semibold text-[#7045D9] dark:text-[#B99AFF] hover:underline inline-flex items-center gap-0.5 min-h-[36px]"
                >
                  <span>{t('nav_budgets')}</span>
                  <ArrowUpRight size={13} />
                </button>
              </div>
              {warningItems.length === 0 ? (
                <div className="py-5 flex items-center gap-3 text-sm text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 size={20} className="shrink-0" />
                  <span>{t('noNotifications')}</span>
                </div>
              ) : (
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {warningItems.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setActivePage(w.target)}
                      className="w-full text-left py-3 first:pt-0 last:pb-0 flex items-start gap-3 hover:opacity-80 transition-opacity min-h-[44px]"
                    >
                      {w.level === 'critical' ? (
                        <XCircle size={18} className="text-red-600 dark:text-red-400 mt-0.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={18} className="text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" aria-hidden="true" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">{w.title}</div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{w.detail}</div>
                      </div>
                      <ArrowUpRight size={15} className="text-slate-500 shrink-0 mt-1" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {cards.healthScore && (
            <div className={`sw-card rounded-3xl p-5 md:p-6 ${cards.warnings ? '' : 'lg:col-span-3'}`}>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('financialHealthScore')}</h2>
                {healthScore.provisional && (
                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">{t('provisional')}</span>
                )}
              </div>
              {healthScore.insufficientData || healthScore.overallScore === null ? (
                <div className="py-6 text-center text-sm text-slate-600 dark:text-slate-400">
                  {t('insufficientData')}
                </div>
              ) : (
                <div className="flex items-center gap-4">
                  <HealthRing score={healthScore.overallScore} />
                  <div className="min-w-0 flex-1 space-y-2 text-xs">
                    {healthScore.components.slice(0, 3).map((c) => (
                      <div key={c.key} className="flex items-center justify-between gap-2">
                        <span className="text-slate-600 dark:text-slate-300 truncate">
                          {t(`hs_comp_${c.key}`, c.key.replace(/([A-Z])/g, ' $1'))}
                        </span>
                        <span className="font-semibold tabular-nums text-slate-900 dark:text-white shrink-0">
                          {c.available ? `${c.score}/${c.maxScore}` : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-4 leading-snug">
                {t('healthDisclaimer')}
              </p>
            </div>
          )}
        </section>
      )}

      {/* Charts Preview Row (all Recharts series & tooltips respect effectiveReducedMotion) */}
      {(cards.categoryChart || cards.trendChart) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-5">
          {cards.categoryChart && (
            <div className="sw-card rounded-3xl p-5 md:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('categoryBreakdown')}</h2>
                <button
                  type="button"
                  onClick={() => setActivePage('analytics')}
                  className="text-xs font-semibold text-[#7045D9] dark:text-[#B99AFF] hover:underline min-h-[36px]"
                >
                  {t('viewAll')}
                </button>
              </div>
              {categoryChartData.length === 0 ? (
                <div className="h-[220px] flex items-center justify-center text-sm text-slate-600 dark:text-slate-400 text-center px-4">
                  {t('noTransactions')}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <div className="h-[200px] min-w-0 overflow-hidden">
                    {chartsReady && (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <PieChart>
                        <Pie
                          data={categoryChartData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={56}
                          outerRadius={82}
                          paddingAngle={2}
                          isAnimationActive={!effectiveReducedMotion}
                          animationDuration={280}
                        >
                          {categoryChartData.map((entry) => (
                            <Cell key={entry.id} fill={entry.color} stroke="none" />
                          ))}
                        </Pie>
                        <Tooltip
                          isAnimationActive={!effectiveReducedMotion}
                          contentStyle={tooltipContentStyle}
                          formatter={(val: unknown) =>
                            preferences.privacyMode ? '••••' : fmtMoney(Math.round(Number(val) * 100), { hideDecimalsIfZero: true })
                          }
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    )}
                  </div>
                  <div className="space-y-2.5 text-xs">
                    {categoryChartData.slice(0, 5).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActivePage('transactions', item.id)}
                        className="w-full flex items-center justify-between gap-2 hover:opacity-80 text-left min-h-[32px]"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: item.color }} aria-hidden="true" />
                          <span className="text-slate-700 dark:text-slate-300 truncate">{item.name}</span>
                        </span>
                        <Amount minor={item.minor} hideDecimalsIfZero className="font-semibold text-slate-900 dark:text-white shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {cards.trendChart && (
            <div className="sw-card rounded-3xl p-5 md:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('incomeVsExpense')}</h2>
                <button
                  type="button"
                  onClick={() => setActivePage('analytics')}
                  className="text-xs font-semibold text-[#7045D9] dark:text-[#B99AFF] hover:underline min-h-[36px]"
                >
                  {t('viewAll')}
                </button>
              </div>
              <div className="h-[200px] min-w-0 overflow-hidden">
                {chartsReady && (
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={trendData} barGap={6}>
                    <XAxis dataKey="month" axisLine={false} tickLine={false} fontSize={12} stroke="#64748B" />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      fontSize={11}
                      stroke="#64748B"
                      width={52}
                      tickFormatter={(v: number) =>
                        formatCompactMoney(Math.round(v * 100), preferences.currency, preferences.privacyMode)
                      }
                    />
                    <Tooltip
                      isAnimationActive={!effectiveReducedMotion}
                      contentStyle={tooltipContentStyle}
                      formatter={(val: unknown) =>
                        preferences.privacyMode ? '••••' : fmtMoney(Math.round(Number(val) * 100), { hideDecimalsIfZero: true })
                      }
                    />
                    <Bar
                      dataKey="income"
                      name={t('income')}
                      fill={preferences.colorBlindFriendly ? '#009E73' : '#0D9488'}
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={!effectiveReducedMotion}
                      animationDuration={280}
                    />
                    <Bar
                      dataKey="expense"
                      name={t('expense')}
                      fill={preferences.colorBlindFriendly ? '#0072B2' : '#7045D9'}
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={!effectiveReducedMotion}
                      animationDuration={280}
                    />
                  </BarChart>
                </ResponsiveContainer>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Upcoming Renewals (Rolling 7-Day Window) & Recent Transactions */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-5">
        {cards.upcomingRenewals && (
          <div className="sw-card rounded-3xl p-5 md:p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('upcomingRenewals')}</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {t('monthlySubBurn')}:{' '}
                  <Amount minor={snapshot.monthlySubscriptionBurnMinor} hideDecimalsIfZero className="font-semibold text-slate-800 dark:text-slate-200" />
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePage('subscriptions')}
                className="text-xs font-semibold text-[#7045D9] dark:text-[#B99AFF] hover:underline min-h-[36px] shrink-0"
              >
                {t('viewAll')}
              </button>
            </div>
            {upcomingItems.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-600 dark:text-slate-400">
                {t('noUpcomingBills')}
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {upcomingItems.map((occ) => {
                  const days = diffDaysLocal(effectiveToday, occ.dueDate);
                  return (
                    <div key={occ.occurrenceId} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">{occ.name}</span>
                          {occ.isRollingReminder && (
                            <span className="text-[10px] font-semibold text-[#7045D9] dark:text-[#B99AFF] shrink-0">
                              {t('nextMonthBadge')}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                          {formatShortDate(occ.dueDate, locale)} ·{' '}
                          <span
                            className={
                              occ.status === 'overdue'
                                ? 'text-red-700 dark:text-red-400 font-semibold'
                                : occ.status === 'due_today'
                                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                : ''
                            }
                          >
                            {occ.status === 'overdue'
                              ? t('status_overdue')
                              : occ.status === 'due_today'
                              ? t('status_due_today')
                              : `${t('dueInDaysPrefix')} ${days} ${days === 1 ? t('daySingular') : t('dayPlural')}`}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <Amount minor={occ.amountMinor} hideDecimalsIfZero className="text-sm font-bold text-slate-900 dark:text-white" />
                        <button
                          type="button"
                          onClick={() =>
                            occ.sourceType === 'subscription'
                              ? markSubscriptionPaid(occ.sourceId, occ.dueDate, effectiveToday)
                              : markRecurringPaid(occ.sourceId, occ.dueDate, effectiveToday)
                          }
                          className="sw-btn-ghost px-3 min-h-[38px] rounded-xl text-xs font-semibold hover:bg-[#7045D9] hover:text-white hover:border-[#7045D9] whitespace-nowrap"
                        >
                          {t('markPaid')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {cards.recentTransactions && (
          <div className="sw-card rounded-3xl p-5 md:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('recentTransactions')}</h2>
              <button
                type="button"
                onClick={() => setActivePage('transactions')}
                className="text-xs font-semibold text-[#7045D9] dark:text-[#B99AFF] hover:underline min-h-[36px]"
              >
                {t('viewAll')}
              </button>
            </div>
            {snapshot.monthTransactions.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-600 dark:text-slate-400">
                {t('noTransactions')}
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {snapshot.monthTransactions.slice(0, 5).map((tx) => {
                  const meta = resolveCategoryMeta(tx.category, dataset.customCategories, preferences.colorBlindFriendly);
                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => openAddTransaction(tx)}
                      className="w-full py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-left hover:opacity-80 transition-opacity min-h-[52px]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                          style={{ backgroundColor: `${meta.color}1A`, color: meta.color }}
                        >
                          <CategoryIcon name={meta.icon} size={17} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {tx.note || (meta.labelKey ? t(meta.labelKey, meta.label) : meta.label)}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                            {formatShortDate(tx.date, locale)} · {meta.labelKey ? t(meta.labelKey, meta.label) : meta.label}
                            {tx.paymentMethod ? ` · ${t(`pm_${tx.paymentMethod}`, tx.paymentMethod)}` : ''}
                          </div>
                        </div>
                      </div>
                      <Amount
                        minor={tx.type === 'income' ? tx.amountMinor : -tx.amountMinor}
                        showSign
                        className={`text-sm font-bold shrink-0 ${
                          tx.type === 'income'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Insights & Savings Goals Preview */}
      {(cards.insights || cards.savingsGoals) && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-5">
          {cards.insights && (
            <div className="sw-card rounded-3xl p-5 md:p-6 lg:col-span-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">{t('smartInsights')}</h2>
              {insights.length === 0 ? (
                <div className="py-5 flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-400">
                  <Info size={18} className="shrink-0" />
                  <span>{t('insufficientData')}</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {insights.slice(0, 4).map((ins) => {
                    const copy = formatInsightCopy(ins, t, fmtMoney);
                    return (
                      <button
                        key={ins.id}
                        type="button"
                        onClick={() => setActivePage(ins.targetPage, ins.category || null)}
                        className="text-left rounded-2xl bg-[#7045D9]/[0.05] dark:bg-white/[0.05] hover:bg-[#7045D9]/[0.1] dark:hover:bg-white/[0.08] p-4 transition-colors"
                      >
                        <div className="text-xs font-semibold text-[#24163D] dark:text-white mb-1">
                          {copy.title}
                        </div>
                        <p className="text-xs text-[#5B4978] dark:text-slate-300 leading-relaxed">
                          {copy.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {cards.savingsGoals && (
            <div className="sw-card rounded-3xl p-5 md:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('savingsGoalsPreview')}</h2>
                <button
                  type="button"
                  onClick={() => setActivePage('goals')}
                  className="text-xs font-semibold text-[#7045D9] dark:text-[#B99AFF] hover:underline min-h-[36px]"
                >
                  {t('viewAll')}
                </button>
              </div>
              {dataset.savingsGoals.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setActivePage('goals')}
                  className="w-full py-6 text-center text-sm text-[#7045D9] dark:text-[#B99AFF] font-medium hover:underline min-h-[44px]"
                >
                  {t('addGoal')}
                </button>
              ) : (
                <div className="space-y-4">
                  {dataset.savingsGoals.slice(0, 3).map((g) => {
                    const pct =
                      g.targetAmountMinor > 0
                        ? Math.min(100, Math.trunc((g.currentSavedMinor / g.targetAmountMinor) * 10000) / 100)
                        : 0;
                    return (
                      <div key={g.id} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white truncate">{g.name}</span>
                          <span className="tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                            {preferences.privacyMode ? '••%' : formatUtilizationPercent(pct)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, pct)}%`, backgroundColor: g.color }}
                          />
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                          <Amount minor={g.currentSavedMinor} hideDecimalsIfZero /> /{' '}
                          <Amount minor={g.targetAmountMinor} hideDecimalsIfZero />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Quick Actions strip */}
      <section className="flex flex-wrap items-center gap-2.5 pt-1" aria-label={t('quickActions')}>
        <button
          type="button"
          onClick={() => openAddTransaction({ type: 'expense' })}
          className="sw-card inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 hover:opacity-90"
        >
          <Plus size={14} /> {t('expense')}
        </button>
        <button
          type="button"
          onClick={() => openAddTransaction({ type: 'income', category: 'income' })}
          className="sw-card inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 hover:opacity-90"
        >
          <Plus size={14} /> {t('income')}
        </button>
        <button
          type="button"
          onClick={() => setActivePage('subscriptions')}
          className="sw-card inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 hover:opacity-90"
        >
          <Repeat size={14} /> {t('addSubscription')}
        </button>
        <button
          type="button"
          onClick={() => setCsvModalOpen(true)}
          className="sw-card inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 hover:opacity-90"
        >
          <Upload size={14} /> {t('importCsv')}
        </button>
        <button
          type="button"
          onClick={() => setActivePage('goals')}
          className="sw-card inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 hover:opacity-90"
        >
          <Target size={14} /> {t('addGoal')}
        </button>
      </section>
    </div>
  );
});

/**
 * Translucent SVG arc meter for Smart Safe to Spend (uses unique React useId gradient IDs).
 */
function SafeToSpendArc({
  percent,
  alertLevel,
  privacyMode,
  label,
  reducedMotion,
  unset = false,
}: {
  percent: number;
  alertLevel: 'normal' | 'warning' | 'critical' | 'unset';
  privacyMode: boolean;
  label: string;
  reducedMotion: boolean;
  unset?: boolean;
}) {
  const gradId = useId();
  const radius = 58;
  const cx = 74;
  const cy = 74;
  // 240-degree sweep from 150deg to 390deg
  const startAngle = 150;
  const sweep = 240;
  const polarToXY = (angleDeg: number) => {
    const rad = ((angleDeg - 0) * Math.PI) / 180;
    return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
  };
  const start = polarToXY(startAngle);
  const end = polarToXY(startAngle + sweep);
  const arcPath = `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 1 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  const arcLength = (sweep / 360) * 2 * Math.PI * radius;
  const clamped = unset ? 0 : Math.max(0, Math.min(100, percent));
  const dashOffset = arcLength - (clamped / 100) * arcLength;

  const stopA = alertLevel === 'critical' ? '#EF4444' : alertLevel === 'warning' ? '#F59E0B' : '#7045D9';
  const stopB = alertLevel === 'critical' ? '#DC2626' : alertLevel === 'warning' ? '#D97706' : '#B99AFF';

  return (
    <div
      className="relative w-[124px] h-[108px] sm:w-[148px] sm:h-[132px] shrink-0 flex items-center justify-center"
      role="img"
      aria-label={unset || privacyMode ? label : `${label} ${formatUtilizationPercent(percent)}`}
    >
      <svg className="w-[124px] h-[124px] sm:w-[148px] sm:h-[148px] overflow-visible" viewBox="0 0 148 148">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={stopA} />
            <stop offset="100%" stopColor={stopB} />
          </linearGradient>
        </defs>
        <path
          d={arcPath}
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          strokeLinecap="round"
          className="text-slate-900/[0.08] dark:text-white/[0.12]"
        />
        {!unset && clamped > 0 && (
          <path
            d={arcPath}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={arcLength}
            strokeDashoffset={dashOffset}
            style={reducedMotion ? undefined : { transition: 'stroke-dashoffset 420ms cubic-bezier(0.22, 1, 0.36, 1)' }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
        <span className="text-xl sm:text-2xl font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-white leading-none">
          {unset ? '—' : privacyMode ? '••%' : formatUtilizationPercent(percent)}
        </span>
        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 mt-1 text-center max-w-[92px] leading-tight">
          {label}
        </span>
      </div>
    </div>
  );
}

function BreakdownRow({
  label,
  minor,
  highlightNegative = false,
  emphasizeRed = false,
}: {
  label: string;
  minor: number;
  highlightNegative?: boolean;
  emphasizeRed?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-slate-600 dark:text-slate-400 truncate">{label}</span>
      <Amount
        minor={minor}
        hideDecimalsIfZero
        className={`font-semibold shrink-0 ${
          emphasizeRed || (highlightNegative && minor < 0)
            ? 'text-red-700 dark:text-red-400'
            : 'text-slate-900 dark:text-white'
        }`}
      />
    </div>
  );
}

function ExplainItem({ label, minor, showSign = false }: { label: string; minor: number; showSign?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-slate-600 dark:text-slate-400 truncate">{label}</div>
      <Amount
        minor={minor}
        showSign={showSign}
        className={`font-semibold text-sm ${
          minor < 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'
        }`}
      />
    </div>
  );
}

function MetricCard({
  label,
  minor,
  accent,
  sub,
  onClick,
  dataTour,
}: {
  label: string;
  minor: number;
  accent: 'emerald' | 'red' | 'blue' | 'slate';
  sub?: string;
  onClick?: () => void;
  dataTour?: string;
}) {
  const color =
    accent === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : accent === 'red'
      ? 'text-red-700 dark:text-red-400'
      : accent === 'blue'
      ? 'text-[#7045D9] dark:text-[#B99AFF]'
      : 'text-slate-900 dark:text-white';

  return (
    <button
      type="button"
      onClick={onClick}
      data-tour={dataTour}
      className="sw-card rounded-2xl p-4 md:p-5 text-left hover:opacity-95 transition-opacity min-w-0 min-h-[44px]"
    >
      <div className="text-xs font-medium text-slate-600 dark:text-slate-400 truncate">{label}</div>
      <Amount minor={minor} className={`block text-base sm:text-xl md:text-2xl font-bold mt-1 truncate ${color}`} />
      {sub && <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 truncate">{sub}</div>}
    </button>
  );
}

function HealthRing({ score }: { score: number }) {
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (Math.max(0, Math.min(100, score)) / 100) * circumference;
  const color = score >= 75 ? '#0D9488' : score >= 50 ? '#D97706' : '#DC2626';

  return (
    <div className="relative w-24 h-24 shrink-0 flex items-center justify-center" role="img" aria-label={`${score} / 100`}>
      <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
        <circle cx="48" cy="48" r={radius} fill="none" stroke="currentColor" strokeWidth="8" className="text-slate-900/[0.08] dark:text-white/[0.12]" />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white leading-none">{score}</span>
        <span className="text-[10px] text-slate-600 dark:text-slate-400">/100</span>
      </div>
    </div>
  );
}
