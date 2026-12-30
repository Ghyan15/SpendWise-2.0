import { memo, useEffect, useId, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Copy,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Amount } from '../Amount';
import { CategoryIcon } from '../CategoryIcon';
import { EXPENSE_CATEGORY_IDS, resolveCategoryMeta } from '../../utils/categories';
import { formatUtilizationPercent, minorToMajorString, parseAmountToMinor } from '../../utils/money';
import { formatMonthLabel, formatShortDate } from '../../utils/dateUtils';
import { AlertLevel } from '../../types/finance';

function AlertBadge({ level, t }: { level: AlertLevel; t: (k: string) => string }) {
  if (level === 'critical') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400">
        <XCircle size={14} aria-hidden="true" />
        <span>{t('status_critical')}</span>
      </span>
    );
  }
  if (level === 'warning') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
        <AlertTriangle size={14} aria-hidden="true" />
        <span>{t('status_warning')}</span>
      </span>
    );
  }
  if (level === 'normal') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 size={14} aria-hidden="true" />
        <span>{t('status_normal')}</span>
      </span>
    );
  }
  return <span className="text-xs text-slate-600 dark:text-slate-400">{t('status_unset')}</span>;
}

function MiniArc({
  percent,
  alertLevel,
  privacyMode,
}: {
  percent: number;
  alertLevel: AlertLevel;
  privacyMode: boolean;
}) {
  const gradId = useId();
  const radius = 32;
  const startAngle = 150;
  const sweep = 240;
  const polar = (deg: number) => ({
    x: 42 + radius * Math.cos((deg * Math.PI) / 180),
    y: 42 + radius * Math.sin((deg * Math.PI) / 180),
  });
  const s = polar(startAngle);
  const e = polar(startAngle + sweep);
  const d = `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${radius} ${radius} 0 1 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
  const len = (sweep / 360) * 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const stopA = alertLevel === 'critical' ? '#EF4444' : alertLevel === 'warning' ? '#F59E0B' : '#2563EB';
  const stopB = alertLevel === 'critical' ? '#DC2626' : alertLevel === 'warning' ? '#D97706' : '#0D9488';

  return (
    <div className="relative w-[84px] h-[76px] shrink-0 flex items-center justify-center">
      <svg className="w-[84px] h-[84px] overflow-visible" viewBox="0 0 84 84">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={stopA} />
            <stop offset="100%" stopColor={stopB} />
          </linearGradient>
        </defs>
        <path
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
          className="text-slate-900/[0.08] dark:text-white/[0.12]"
        />
        {clamped > 0 && (
          <path
            d={d}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={len}
            strokeDashoffset={len - (clamped / 100) * len}
          />
        )}
      </svg>
      <span className="absolute text-xs font-extrabold tabular-nums text-slate-900 dark:text-white">
        {privacyMode ? '••%' : formatUtilizationPercent(percent)}
      </span>
    </div>
  );
}

export const BudgetsView = memo(function BudgetsView() {
  const {
    dataset,
    snapshot,
    selectedMonthKey,
    preferences,
    setOverallBudget,
    setCategoryBudget,
    copyPreviousMonthBudgets,
    fmtMoney,
    locale,
    t,
  } = useApp();

  const currentCfg = dataset.budgets[selectedMonthKey];
  const [overallInput, setOverallInput] = useState(
    currentCfg?.overallBudgetMinor !== undefined ? minorToMajorString(currentCfg.overallBudgetMinor) : ''
  );
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [catInput, setCatInput] = useState('');

  useEffect(() => {
    setOverallInput(
      currentCfg?.overallBudgetMinor !== undefined ? minorToMajorString(currentCfg.overallBudgetMinor) : ''
    );
  }, [selectedMonthKey, currentCfg?.overallBudgetMinor]);

  const handleSaveOverall = () => {
    const trimmed = overallInput.trim();
    if (!trimmed) {
      setOverallBudget(selectedMonthKey, undefined);
      return;
    }
    const parsed = parseAmountToMinor(trimmed);
    if (parsed !== null && parsed >= 0) {
      setOverallBudget(selectedMonthKey, parsed);
    }
  };

  const handleSaveCat = (catId: string) => {
    const trimmed = catInput.trim();
    if (!trimmed) {
      setCategoryBudget(selectedMonthKey, catId, undefined);
    } else {
      const parsed = parseAmountToMinor(trimmed);
      if (parsed !== null && parsed >= 0) {
        setCategoryBudget(selectedMonthKey, catId, parsed);
      }
    }
    setEditingCat(null);
  };

  const expenseCategories = [
    ...EXPENSE_CATEGORY_IDS,
    ...dataset.customCategories.filter((c) => c.type === 'expense').map((c) => c.id),
  ];

  const utilWidth = Math.min(100, Math.max(0, snapshot.budgetUtilizationPercent ?? 0));
  const overallBarColor =
    snapshot.budgetAlertLevel === 'critical'
      ? 'bg-red-600'
      : snapshot.budgetAlertLevel === 'warning'
      ? 'bg-amber-500'
      : 'bg-emerald-600';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('nav_budgets')}
          </h1>
          <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            {formatMonthLabel(selectedMonthKey, locale)} · {t('carryOverHistory')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => copyPreviousMonthBudgets(selectedMonthKey)}
          className="sw-card inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap"
        >
          <Copy size={14} />
          <span>{t('copyPrevMonth')}</span>
        </button>
      </div>

      {/* Overall Monthly Budget & Forecast */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-5">
        <div className="sw-glass-hero rounded-[28px] p-5 sm:p-6 lg:col-span-2 space-y-5" data-tour="budgets-overall">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4 min-w-0">
              {snapshot.hasOverallBudget && (
                <MiniArc
                  percent={snapshot.budgetUtilizationPercent ?? 0}
                  alertLevel={snapshot.budgetAlertLevel}
                  privacyMode={preferences.privacyMode}
                />
              )}
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('overallMonthlyBudget')}</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">{t('budgetSaveHint')}</p>
              </div>
            </div>
            <AlertBadge level={snapshot.budgetAlertLevel} t={t} />
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <input
              type="text"
              inputMode="decimal"
              value={overallInput}
              placeholder="45000"
              onChange={(e) => setOverallInput(e.target.value)}
              aria-label={t('overallMonthlyBudget')}
              className="sw-field flex-1 px-4 py-2.5 text-lg font-bold font-mono tabular-nums min-h-[46px]"
            />
            <button
              type="button"
              onClick={handleSaveOverall}
              className="sw-btn-primary px-6 min-h-[46px] rounded-xl text-sm font-semibold"
            >
              {t('save')}
            </button>
          </div>

          {snapshot.hasOverallBudget && (
            <>
              <div className="space-y-2">
                <div className="flex justify-between text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                  <span>{preferences.privacyMode ? '••%' : formatUtilizationPercent(snapshot.budgetUtilizationPercent)} {t('budgetUtilization').toLowerCase()}</span>
                  <span>
                    <Amount minor={snapshot.actualExpenseMinor} hideDecimalsIfZero /> /{' '}
                    <Amount minor={snapshot.effectiveBudgetMinor} hideDecimalsIfZero />
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-900/[0.08] dark:bg-white/[0.12] overflow-hidden">
                  <div className={`h-full rounded-full transition-all duration-300 ${overallBarColor}`} style={{ width: `${utilWidth}%` }} />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-900/10 dark:border-white/10 text-xs">
                <div>
                  <div className="text-slate-600 dark:text-slate-400">{t('baseBudget')}</div>
                  <Amount minor={snapshot.overallBaseBudgetMinor} hideDecimalsIfZero className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 block" />
                </div>
                <div>
                  <div className="text-slate-600 dark:text-slate-400">{t('openingCarryOver')}</div>
                  <Amount
                    minor={snapshot.openingCarryOverMinor}
                    showSign
                    hideDecimalsIfZero
                    className={`text-sm font-bold mt-0.5 block ${
                      snapshot.openingCarryOverMinor < 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  />
                </div>
                <div>
                  <div className="text-slate-600 dark:text-slate-400">{t('effectiveBudget')}</div>
                  <Amount minor={snapshot.effectiveBudgetMinor} hideDecimalsIfZero className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 block" />
                </div>
                <div>
                  <div className="text-slate-600 dark:text-slate-400">
                    {snapshot.remainingBudgetMinor < 0 ? t('deficitWarning') : t('remainingBudget')}
                  </div>
                  <Amount
                    minor={snapshot.remainingBudgetMinor}
                    hideDecimalsIfZero
                    className={`text-sm font-bold mt-0.5 block ${
                      snapshot.remainingBudgetMinor < 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'
                    }`}
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Month-End Forecast */}
        <div className="sw-card rounded-[28px] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp size={18} className="text-[#7045D9] dark:text-[#B99AFF]" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('projectedSpend')}</h2>
          </div>
          <Amount minor={snapshot.projectedMonthEndSpendMinor} hideDecimalsIfZero className="text-3xl font-extrabold text-slate-900 dark:text-white block" />
          <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300 border-t border-slate-900/10 dark:border-white/10 pt-3">
            <div className="flex justify-between gap-2">
              <span>{t('totalExpenditure')}</span>
              <Amount minor={snapshot.nonRecurringExpenseMinor} hideDecimalsIfZero className="font-semibold" />
            </div>
            <div className="flex justify-between gap-2">
              <span>{t('monthlySubBurn')}</span>
              <Amount minor={snapshot.recurringScheduledTotalMinor} hideDecimalsIfZero className="font-semibold" />
            </div>
            {snapshot.hasOverallBudget && (
              <div className="flex justify-between gap-2">
                <span>{snapshot.projectedSurplusDeficitMinor >= 0 ? t('forecastSurplus') : t('forecastDeficit')}</span>
                <Amount
                  minor={Math.abs(snapshot.projectedSurplusDeficitMinor)}
                  hideDecimalsIfZero
                  className={`font-semibold ${
                    snapshot.projectedSurplusDeficitMinor >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                  }`}
                />
              </div>
            )}
            {snapshot.estimatedExhaustionDate && (
              <div className="flex justify-between gap-2 text-red-700 dark:text-red-400 font-semibold">
                <span>{t('exhaustionDate')}</span>
                <span>{formatShortDate(snapshot.estimatedExhaustionDate, locale)}</span>
              </div>
            )}
            {snapshot.recommendedDailyAdjustmentMinor > 0 && (
              <div className="flex justify-between gap-2 text-amber-700 dark:text-amber-400 font-semibold">
                <span>{t('dailyAdjustment')}</span>
                <span>-{fmtMoney(snapshot.recommendedDailyAdjustmentMinor, { hideDecimalsIfZero: true })}/{t('perDay')}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Category Budgets Grid */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t('categoryBudgets')}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {expenseCategories.map((catId) => {
            const meta = resolveCategoryMeta(catId, dataset.customCategories);
            const cs = snapshot.categoryStatuses[catId];
            const util = cs?.utilizationPercent ?? null;
            const barPct = util !== null ? Math.min(100, Math.max(0, util)) : 0;
            const barColor =
              cs?.alertLevel === 'critical'
                ? 'bg-red-600'
                : cs?.alertLevel === 'warning'
                ? 'bg-amber-500'
                : 'bg-emerald-600';
            const isEditing = editingCat === catId;

            return (
              <div key={catId} className="sw-card rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${meta.color}1A`, color: meta.color }}
                    >
                      <CategoryIcon name={meta.icon} size={16} />
                    </div>
                    <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {meta.labelKey ? t(meta.labelKey, meta.label) : meta.label}
                    </span>
                  </div>
                  <AlertBadge level={cs?.alertLevel || 'unset'} t={t} />
                </div>

                {isEditing ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      autoFocus
                      value={catInput}
                      onChange={(e) => setCatInput(e.target.value)}
                      placeholder={t('status_unset')}
                      className="sw-field flex-1 px-3 py-1.5 text-sm font-mono tabular-nums min-h-[42px]"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveCat(catId)}
                      className="sw-btn-primary px-3.5 min-h-[42px] rounded-xl text-xs font-semibold"
                    >
                      {t('save')}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <Amount minor={cs?.actualExpenseMinor || 0} hideDecimalsIfZero className="text-lg font-bold text-slate-900 dark:text-white" />
                      {cs?.hasBaseBudget && (
                        <span className="text-xs text-slate-600 dark:text-slate-400">
                          {' '}/ <Amount minor={cs.effectiveBudgetMinor} hideDecimalsIfZero />
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCat(catId);
                        setCatInput(
                          currentCfg?.categoryBudgetsMinor?.[catId] !== undefined
                            ? minorToMajorString(currentCfg.categoryBudgetsMinor[catId]!)
                            : ''
                        );
                      }}
                      className="text-xs font-semibold text-[#7045D9] dark:text-[#B99AFF] hover:underline min-h-[36px] shrink-0"
                    >
                      {cs?.hasBaseBudget ? t('edit') : t('setupBudget')}
                    </button>
                  </div>
                )}

                {cs?.hasBaseBudget && (
                  <div className="space-y-1.5">
                    <div className="h-2 rounded-full bg-slate-900/[0.08] dark:bg-white/[0.12] overflow-hidden">
                      <div className={`h-full rounded-full ${barColor}`} style={{ width: `${barPct}%` }} />
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 tabular-nums gap-2">
                      <span>{preferences.privacyMode ? '••%' : formatUtilizationPercent(util)}</span>
                      {cs.deficitMinor > 0 ? (
                        <span className="text-red-700 dark:text-red-400 font-semibold">
                          {t('overBy')} <Amount minor={cs.deficitMinor} hideDecimalsIfZero />
                        </span>
                      ) : cs.alertLevel === 'critical' ? (
                        <span className="text-red-700 dark:text-red-400 font-semibold">{t('onExactLimit')}</span>
                      ) : (
                        <span>
                          {t('openingCarryOver')}: <Amount minor={cs.openingCarryOverMinor} showSign hideDecimalsIfZero />
                        </span>
                      )}
                    </div>
                    {cs.isVelocityWarning && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                        {t('velocityWarning')}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Carry-over History Table */}
      <section className="sw-card rounded-3xl overflow-hidden" data-tour="budgets-carryover">
        <div className="px-5 py-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('carryOverHistory')}</h2>
        </div>
        {snapshot.carryOverHistory.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-600 dark:text-slate-400">
            {t('noBudgetSetHero')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-900/[0.03] dark:bg-white/[0.04] text-xs font-semibold text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">{t('date')}</th>
                  <th className="px-4 py-3 text-right">{t('baseBudget')}</th>
                  <th className="px-4 py-3 text-right">{t('openingCarryOver')}</th>
                  <th className="px-4 py-3 text-right">{t('effectiveBudget')}</th>
                  <th className="px-4 py-3 text-right">{t('actualSpent')}</th>
                  <th className="px-4 py-3 text-right">{t('closingBalance')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                {snapshot.carryOverHistory.map((row) => (
                  <tr key={row.monthKey} className={row.monthKey === selectedMonthKey ? 'bg-[#7045D9]/[0.06] dark:bg-[#B99AFF]/[0.08]' : ''}>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {formatMonthLabel(row.monthKey, locale)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {row.hasBaseBudget ? <Amount minor={row.baseBudgetMinor} hideDecimalsIfZero /> : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Amount
                        minor={row.openingCarryOverMinor}
                        showSign
                        hideDecimalsIfZero
                        className={row.openingCarryOverMinor < 0 ? 'text-red-700 dark:text-red-400' : row.openingCarryOverMinor > 0 ? 'text-emerald-700 dark:text-emerald-400' : ''}
                      />
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      <Amount minor={row.effectiveBudgetMinor} hideDecimalsIfZero />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Amount minor={row.actualExpenseMinor} hideDecimalsIfZero />
                    </td>
                    <td className="px-4 py-3 text-right font-bold">
                      <Amount
                        minor={row.closingBalanceMinor}
                        showSign
                        hideDecimalsIfZero
                        className={row.closingBalanceMinor < 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
});
