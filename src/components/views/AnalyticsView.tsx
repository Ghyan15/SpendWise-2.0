import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  LineChart,
  Line,
  Legend,
} from 'recharts';
import { Table, BarChart3 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Amount } from '../Amount';
import { computeMonthSnapshot } from '../../engine/financialEngine';
import { resolveCategoryMeta } from '../../utils/categories';
import {
  addMonthsToMonthKey,
  formatDateParts,
  formatMonthLabel,
  getDaysInMonthKey,
  getMonthKey,
  parseMonthKey,
} from '../../utils/dateUtils';
import { formatCompactMoney, minorToMajorNumber } from '../../utils/money';
import { formatInsightCopy } from '../../utils/insightCopy';

type RangeKey = 'current' | 'prev' | '3m' | '6m' | '12m';

export const AnalyticsView = memo(function AnalyticsView() {
  const {
    dataset,
    snapshot,
    selectedMonthKey,
    effectiveToday,
    effectiveReducedMotion,
    insights,
    preferences,
    restoredViewState,
    setActivePage,
    fmtMoney,
    locale,
    t,
  } = useApp();

  const [range, setRange] = useState<RangeKey>('6m');
  const [tableView, setTableView] = useState(false);
  const [chartsReady, setChartsReady] = useState(false);
  const lastRestoredSeqRef = useRef<number>(-1);

  useEffect(() => {
    let rafId = 0;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(() => setChartsReady(true));
    } else {
      setChartsReady(true);
    }
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    if (
      restoredViewState &&
      restoredViewState.page === 'analytics' &&
      restoredViewState.seq !== lastRestoredSeqRef.current
    ) {
      lastRestoredSeqRef.current = restoredViewState.seq;
      const st = restoredViewState.state;
      if (typeof st.range === 'string') setRange(st.range as RangeKey);
      if (typeof st.tableView === 'boolean') setTableView(st.tableView);
    }
  }, [restoredViewState]);

  const monthKeys = useMemo(() => {
    switch (range) {
      case 'current':
        return [selectedMonthKey];
      case 'prev':
        return [addMonthsToMonthKey(selectedMonthKey, -1)];
      case '3m':
        return [-2, -1, 0].map((d) => addMonthsToMonthKey(selectedMonthKey, d));
      case '12m':
        return Array.from({ length: 12 }, (_, i) => addMonthsToMonthKey(selectedMonthKey, i - 11));
      case '6m':
      default:
        return [-5, -4, -3, -2, -1, 0].map((d) => addMonthsToMonthKey(selectedMonthKey, d));
    }
  }, [range, selectedMonthKey]);

  const financialView = useMemo(
    () => ({
      schemaVersion: dataset.schemaVersion,
      transactions: dataset.transactions,
      subscriptions: dataset.subscriptions,
      recurringTemplates: dataset.recurringTemplates,
      budgets: dataset.budgets,
      savingsGoals: dataset.savingsGoals,
      plannedPurchases: dataset.plannedPurchases,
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
      dataset.savingsGoals,
      dataset.plannedPurchases,
      dataset.customCategories,
    ]
  );

  const monthSnaps = useMemo(() => {
    if (!chartsReady && !tableView) {
      return [snapshot];
    }
    return monthKeys.map((mk) =>
      mk === selectedMonthKey ? snapshot : computeMonthSnapshot(financialView, mk, effectiveToday)
    );
  }, [chartsReady, tableView, financialView, monthKeys, selectedMonthKey, snapshot, effectiveToday]);

  const categoryData = useMemo(() => {
    const map = new Map<string, number>();
    for (const ms of monthSnaps) {
      for (const [cat, val] of Object.entries(ms.categoryTotalsMinor)) {
        map.set(cat, (map.get(cat) || 0) + val);
      }
    }
    return Array.from(map.entries())
      .filter(([, v]) => v > 0)
      .map(([catId, minor]) => {
        const meta = resolveCategoryMeta(catId, dataset.customCategories, preferences.colorBlindFriendly);
        return {
          id: catId,
          name: meta.labelKey ? t(meta.labelKey, meta.label) : meta.label,
          value: minorToMajorNumber(minor),
          minor,
          color: meta.color,
        };
      })
      .sort((a, b) => b.minor - a.minor);
  }, [monthSnaps, dataset.customCategories, preferences.colorBlindFriendly, t]);

  const monthlyComparison = useMemo(
    () =>
      monthSnaps.map((ms) => ({
        month: formatMonthLabel(ms.monthKey, locale).split(' ')[0].slice(0, 3),
        fullLabel: formatMonthLabel(ms.monthKey, locale),
        income: minorToMajorNumber(ms.incomeMinor),
        expense: minorToMajorNumber(ms.actualExpenseMinor),
        incomeMinor: ms.incomeMinor,
        expenseMinor: ms.actualExpenseMinor,
      })),
    [monthSnaps, locale]
  );

  const budgetVsActual = useMemo(() => {
    return Object.values(snapshot.categoryStatuses)
      .filter((cs) => cs.hasBaseBudget || cs.actualExpenseMinor > 0)
      .map((cs) => {
        const meta = resolveCategoryMeta(cs.categoryId, dataset.customCategories);
        return {
          category: meta.labelKey ? t(meta.labelKey, meta.label) : meta.label,
          budget: minorToMajorNumber(cs.effectiveBudgetMinor),
          actual: minorToMajorNumber(cs.actualExpenseMinor),
        };
      });
  }, [snapshot.categoryStatuses, dataset.customCategories, t]);

  const heatmapDays = useMemo(() => {
    const { year, month } = parseMonthKey(selectedMonthKey);
    const daysCount = getDaysInMonthKey(selectedMonthKey);
    const byDay = new Map<string, number>();
    for (const tx of snapshot.monthTransactions) {
      if (tx.type !== 'expense') continue;
      byDay.set(tx.date, (byDay.get(tx.date) || 0) + tx.amountMinor);
    }
    const maxVal = Math.max(1, ...Array.from(byDay.values()));
    return Array.from({ length: daysCount }, (_, i) => {
      const day = i + 1;
      const dateStr = formatDateParts(year, month, day);
      const minor = byDay.get(dateStr) || 0;
      const intensity = minor / maxVal;
      return { day, dateStr, minor, intensity };
    });
  }, [selectedMonthKey, snapshot.monthTransactions]);

  const cumulativeData = useMemo(() => {
    const daysCount = getDaysInMonthKey(selectedMonthKey);
    const byDay = new Map<number, number>();
    for (const tx of snapshot.monthTransactions) {
      if (tx.type !== 'expense') continue;
      const d = Number(tx.date.slice(8, 10));
      byDay.set(d, (byDay.get(d) || 0) + tx.amountMinor);
    }
    let running = 0;
    const isCurr = getMonthKey(effectiveToday) === selectedMonthKey;
    const todayDay = isCurr ? snapshot.currentDay : daysCount;
    const pts: Array<{ day: number; actual?: number; forecast?: number; budget?: number }> = [];
    for (let d = 1; d <= daysCount; d++) {
      running += byDay.get(d) || 0;
      const entry: { day: number; actual?: number; forecast?: number; budget?: number } = { day: d };
      if (d <= todayDay) entry.actual = minorToMajorNumber(running);
      if (isCurr && d >= todayDay) {
        const remaining = daysCount - todayDay;
        const frac = remaining > 0 ? (d - todayDay) / remaining : 1;
        const proj = running + (snapshot.projectedMonthEndSpendMinor - snapshot.actualExpenseMinor) * frac;
        entry.forecast = minorToMajorNumber(Math.max(snapshot.actualExpenseMinor, Math.round(proj)));
      }
      if (snapshot.hasOverallBudget) entry.budget = minorToMajorNumber(snapshot.effectiveBudgetMinor);
      pts.push(entry);
    }
    return pts;
  }, [selectedMonthKey, snapshot, effectiveToday]);

  const subComparison = useMemo(() => {
    let monthlyAnnualized = 0;
    let yearlyTotal = 0;
    let pausedAnnualized = 0;
    for (const s of dataset.subscriptions) {
      if (s.status === 'paused') {
        pausedAnnualized += s.cycle === 'monthly' ? s.amountMinor * 12 : s.amountMinor;
      } else if (s.cycle === 'monthly') {
        monthlyAnnualized += s.amountMinor * 12;
      } else {
        yearlyTotal += s.amountMinor;
      }
    }
    return [
      { label: `${t('monthly')} (×12)`, amount: minorToMajorNumber(monthlyAnnualized), minor: monthlyAnnualized },
      { label: t('yearly'), amount: minorToMajorNumber(yearlyTotal), minor: yearlyTotal },
      { label: t('status_paused'), amount: minorToMajorNumber(pausedAnnualized), minor: pausedAnnualized },
    ];
  }, [dataset.subscriptions, t]);

  const tooltipFmt = (val: unknown) =>
    preferences.privacyMode ? '••••' : fmtMoney(Math.round(Number(val) * 100), { hideDecimalsIfZero: true });

  const tooltipStyle = {
    backgroundColor: 'var(--sw-surface-solid)',
    border: '1px solid var(--sw-border-strong)',
    borderRadius: '14px',
    color: 'var(--sw-text)',
    fontSize: '12px',
    boxShadow: 'var(--sw-shadow)',
  };

  const anim = !effectiveReducedMotion;
  const cIncome = preferences.colorBlindFriendly ? '#009E73' : '#0D9488';
  const cExpense = preferences.colorBlindFriendly ? '#0072B2' : '#7045D9';
  const cAccent = preferences.colorBlindFriendly ? '#E69F00' : '#475569';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('nav_analytics')}
          </h1>
          <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            {formatMonthLabel(selectedMonthKey, locale)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="sw-glass flex items-center p-1 rounded-xl gap-0.5">
            {(
              [
                ['current', '1M'],
                ['prev', t('previousMonth').slice(0, 4)],
                ['3m', '3M'],
                ['6m', '6M'],
                ['12m', '12M'],
              ] as Array<[RangeKey, string]>
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setRange(k)}
                  className={`px-3 min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                    range === k
                      ? 'bg-[#7045D9] text-white shadow-sm'
                      : 'text-[#5B4978] dark:text-[#C8BDE0] hover:bg-[#7045D9]/[0.06] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setTableView((v) => !v)}
              className="sw-card inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl text-xs font-semibold text-[#24163D] dark:text-[#F8F6FF]"
            >
              {tableView ? <BarChart3 size={14} /> : <Table size={14} />}
              <span>{tableView ? t('showChart') : t('showTable')}</span>
            </button>
          </div>
        </div>

      {insights.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3" data-tour="analytics-insights">
          {insights.slice(0, 3).map((ins) => {
            const copy = formatInsightCopy(ins, t, fmtMoney);
            return (
              <button
                key={ins.id}
                type="button"
                data-testid={`analytics-insight-${ins.id}`}
                onClick={() =>
                  setActivePage(ins.targetPage, ins.category || null, {
                    sourceViewState: { range, tableView },
                  })
                }
                className="sw-card rounded-2xl p-4 text-left hover:opacity-95 transition-opacity"
              >
                <div className="text-xs font-bold text-[#24163D] dark:text-[#F8F6FF]">{copy.title}</div>
                <p className="text-xs text-[#5B4978] dark:text-[#C8BDE0] mt-1 leading-relaxed">{copy.description}</p>
              </button>
            );
          })}
        </div>
      )}

      {tableView ? (
        <div className="sw-card rounded-3xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('categoryBreakdown')}</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-900/[0.03] dark:bg-white/[0.04] text-xs font-semibold text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3">{t('category')}</th>
                  <th className="px-5 py-3 text-right">{t('amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                {categoryData.map((row) => (
                  <tr key={row.id}>
                    <td className="px-5 py-3 font-medium">{row.name}</td>
                    <td className="px-5 py-3 text-right"><Amount minor={row.minor} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* 1. Category Doughnut */}
          <div className="sw-card rounded-3xl p-5 md:p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">1. {t('chartCategoryDoughnut')}</h2>
            {categoryData.length === 0 ? (
              <div className="h-[240px] flex items-center justify-center text-sm text-slate-600 dark:text-slate-400 text-center px-4">
                {t('noAnalyticsData')}
              </div>
            ) : (
              <div className="h-[240px] min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <PieChart>
                    <Pie data={categoryData} dataKey="value" nameKey="name" innerRadius={60} outerRadius={92} paddingAngle={2} isAnimationActive={anim} animationDuration={280}>
                      {categoryData.map((d) => (
                        <Cell key={d.id} fill={d.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip isAnimationActive={anim} contentStyle={tooltipStyle} formatter={tooltipFmt} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* 2. Income vs Expenditure */}
          <div className="sw-card rounded-3xl p-5 md:p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">2. {t('chartIncomeExpense')}</h2>
            <div className="h-[240px] min-w-0 overflow-hidden">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={monthlyComparison}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} vertical={false} />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} fontSize={12} stroke="#64748B" />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    fontSize={11}
                    stroke="#64748B"
                    width={52}
                    tickFormatter={(v: number) => formatCompactMoney(Math.round(v * 100), preferences.currency, preferences.privacyMode)}
                  />
                  <Tooltip isAnimationActive={anim} contentStyle={tooltipStyle} formatter={tooltipFmt} />
                  <Legend />
                  <Bar dataKey="income" name={t('income')} fill={cIncome} radius={[6, 6, 0, 0]} isAnimationActive={anim} animationDuration={280} />
                  <Bar dataKey="expense" name={t('expense')} fill={cExpense} radius={[6, 6, 0, 0]} isAnimationActive={anim} animationDuration={280} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 3. Top Spending Categories */}
          <div className="sw-card rounded-3xl p-5 md:p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">3. {t('chartTopCategories')}</h2>
            {categoryData.length === 0 ? (
              <div className="h-[240px] flex items-center justify-center text-sm text-slate-600 dark:text-slate-400 text-center px-4">
                {t('noAnalyticsData')}
              </div>
            ) : !chartsReady ? (
              <div className="h-[240px] rounded-2xl bg-slate-900/[0.03] dark:bg-white/[0.04]" aria-hidden="true" />
            ) : (
              <div className="h-[240px] min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={categoryData.slice(0, 6)} layout="vertical" margin={{ left: 10 }}>
                    <XAxis
                      type="number"
                      axisLine={false}
                      tickLine={false}
                      fontSize={11}
                      stroke="#64748B"
                      tickFormatter={(v: number) => formatCompactMoney(Math.round(v * 100), preferences.currency, preferences.privacyMode)}
                    />
                    <YAxis type="category" dataKey="name" width={82} axisLine={false} tickLine={false} fontSize={12} stroke="#64748B" />
                    <Tooltip isAnimationActive={anim} contentStyle={tooltipStyle} formatter={tooltipFmt} />
                    <Bar dataKey="value" name={t('chartSpendLabel')} radius={[0, 6, 6, 0]} isAnimationActive={anim} animationDuration={280}>
                      {categoryData.slice(0, 6).map((d) => (
                        <Cell key={d.id} fill={d.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* 4. Budget vs Actual */}
          <div className="sw-card rounded-3xl p-5 md:p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">4. {t('chartBudgetActual')}</h2>
            {budgetVsActual.length === 0 ? (
              <div className="h-[240px] flex items-center justify-center text-sm text-slate-600 dark:text-slate-400 text-center px-4">
                {t('noBudgetSetHero')}
              </div>
            ) : !chartsReady ? (
              <div className="h-[240px] rounded-2xl bg-slate-900/[0.03] dark:bg-white/[0.04]" aria-hidden="true" />
            ) : (
              <div className="h-[240px] min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={budgetVsActual}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} vertical={false} />
                    <XAxis dataKey="category" axisLine={false} tickLine={false} fontSize={11} stroke="#64748B" />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      fontSize={11}
                      stroke="#64748B"
                      width={52}
                      tickFormatter={(v: number) => formatCompactMoney(Math.round(v * 100), preferences.currency, preferences.privacyMode)}
                    />
                    <Tooltip isAnimationActive={anim} contentStyle={tooltipStyle} formatter={tooltipFmt} />
                    <Legend />
                    <Bar dataKey="budget" name={t('chartBudgetLabel')} fill="#94A3B8" radius={[5, 5, 0, 0]} isAnimationActive={anim} animationDuration={280} />
                    <Bar dataKey="actual" name={t('chartActualLabel')} fill={cExpense} radius={[5, 5, 0, 0]} isAnimationActive={anim} animationDuration={280} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* 5. Daily Spending Heatmap */}
          <div className="sw-card rounded-3xl p-5 md:p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-1">5. {t('chartDailyHeatmap')}</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-4">{formatMonthLabel(selectedMonthKey, locale)}</p>
            <div className="grid grid-cols-7 gap-1.5" role="grid" aria-label={t('chartDailyHeatmap')}>
              {heatmapDays.map((d) => {
                const bg =
                  d.minor === 0
                    ? 'bg-slate-900/[0.05] dark:bg-white/[0.07]'
                    : d.intensity < 0.25
                    ? 'bg-[#D9C7FF] dark:bg-[#7045D9]/35'
                    : d.intensity < 0.55
                    ? 'bg-[#B99AFF] dark:bg-[#7045D9]/65'
                    : d.intensity < 0.8
                    ? 'bg-[#7045D9]'
                    : 'bg-[#4C2A9B] dark:bg-[#B99AFF]';
                const textColor = d.intensity >= 0.55 ? 'text-white' : 'text-slate-800 dark:text-slate-200';
                return (
                  <div
                    key={d.dateStr}
                    title={preferences.privacyMode ? `${d.day}` : `${d.dateStr}: ${fmtMoney(d.minor, { hideDecimalsIfZero: true })}`}
                    className={`aspect-square rounded-lg flex items-center justify-center text-[11px] font-semibold tabular-nums ${bg} ${textColor}`}
                  >
                    {d.day}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 6. Cumulative Spend & Forecast */}
          <div className="sw-card rounded-3xl p-5 md:p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">6. {t('chartCumulativeForecast')}</h2>
            {!chartsReady ? (
              <div className="h-[240px] rounded-2xl bg-slate-900/[0.03] dark:bg-white/[0.04]" aria-hidden="true" />
            ) : (
            <div className="h-[240px] min-w-0 overflow-hidden">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <LineChart data={cumulativeData}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} vertical={false} />
                  <XAxis dataKey="day" axisLine={false} tickLine={false} fontSize={11} stroke="#64748B" />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    fontSize={11}
                    stroke="#64748B"
                    width={52}
                    tickFormatter={(v: number) => formatCompactMoney(Math.round(v * 100), preferences.currency, preferences.privacyMode)}
                  />
                  <Tooltip isAnimationActive={anim} contentStyle={tooltipStyle} formatter={tooltipFmt} />
                  <Legend />
                  <Line type="monotone" dataKey="actual" name={t('chartActualLabel')} stroke={cExpense} strokeWidth={2.5} dot={false} isAnimationActive={anim} animationDuration={280} />
                  <Line type="monotone" dataKey="forecast" name={t('chartForecastLabel')} stroke={cIncome} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={anim} animationDuration={280} />
                  {snapshot.hasOverallBudget && (
                    <Line type="monotone" dataKey="budget" name={t('chartBudgetLabel')} stroke="#DC2626" strokeWidth={1.5} strokeDasharray="3 3" dot={false} isAnimationActive={anim} animationDuration={280} />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
            )}
          </div>

          {/* 7. Monthly vs Annual Subscription Comparison */}
          <div className="sw-card rounded-3xl p-5 md:p-6 lg:col-span-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">7. {t('chartSubComparison')}</h2>
            {!chartsReady ? (
              <div className="h-[220px] rounded-2xl bg-slate-900/[0.03] dark:bg-white/[0.04]" aria-hidden="true" />
            ) : (
            <div className="h-[220px] min-w-0 overflow-hidden">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={subComparison} layout="vertical" margin={{ left: 20 }}>
                  <XAxis
                    type="number"
                    axisLine={false}
                    tickLine={false}
                    fontSize={11}
                    stroke="#64748B"
                    tickFormatter={(v: number) => formatCompactMoney(Math.round(v * 100), preferences.currency, preferences.privacyMode)}
                  />
                  <YAxis type="category" dataKey="label" width={140} axisLine={false} tickLine={false} fontSize={12} stroke="#64748B" />
                  <Tooltip isAnimationActive={anim} contentStyle={tooltipStyle} formatter={tooltipFmt} />
                  <Bar dataKey="amount" name={t('amount')} radius={[0, 8, 8, 0]} isAnimationActive={anim} animationDuration={280}>
                    <Cell fill={cExpense} />
                    <Cell fill={cIncome} />
                    <Cell fill={cAccent} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
