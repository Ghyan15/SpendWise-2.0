import { useMemo, useState } from 'react';
import { X, CheckCircle2, AlertTriangle, XCircle, BookmarkPlus, PlusCircle, RotateCcw, Ban } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CategoryId, PaymentMethod } from '../types/finance';
import { EXPENSE_CATEGORY_IDS, PAYMENT_METHODS, resolveCategoryMeta } from '../utils/categories';
import { parseAmountToMinor, minorToMajorString, formatUtilizationPercent } from '../utils/money';
import { formatMonthLabel } from '../utils/dateUtils';
import { simulatePurchaseForDate } from '../engine/financialEngine';
import { Amount } from './Amount';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { MOTION_DURATION } from '../utils/motion';

export function PurchaseSimulatorModal() {
  const {
    simulatorOpen,
    setSimulatorOpen,
    dataset,
    effectiveToday,
    preferences,
    effectiveReducedMotion,
    addPlannedPurchase,
    addTransaction,
    locale,
    t,
  } = useApp();

  const { shouldRender, isClosing } = useAnimatedPresence(
    simulatorOpen,
    MOTION_DURATION.modal,
    effectiveReducedMotion
  );

  const [name, setName] = useState('');
  const [amountStr, setAmountStr] = useState('1700');
  const [category, setCategory] = useState<CategoryId>('shopping');
  const [date, setDate] = useState(effectiveToday);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [confirmActual, setConfirmActual] = useState(false);

  const amountMinor = useMemo(() => {
    const parsed = parseAmountToMinor(amountStr);
    return parsed !== null && parsed >= 0 ? parsed : 0;
  }, [amountStr]);

  // Evaluates strictly against the PROPOSED DATE's month snapshot
  const result = useMemo(
    () =>
      simulatePurchaseForDate(
        { name: name || t('purchaseName'), amountMinor, category, date, paymentMethod },
        dataset,
        effectiveToday
      ),
    [name, amountMinor, category, date, paymentMethod, dataset, effectiveToday, t]
  );

  if (!shouldRender) return null;

  const sliderMax = Math.max(
    1000000,
    Math.ceil(Math.max(result.maxAffordableOverallMinor, amountMinor, 2500000) / 500000) * 500000
  );

  const VerdictIcon = !result.supported
    ? Ban
    : result.verdict === 'comfortable'
    ? CheckCircle2
    : result.verdict === 'caution'
    ? AlertTriangle
    : XCircle;

  const verdictStyle = !result.supported
    ? 'bg-slate-500/10 text-slate-700 dark:text-slate-200 border-slate-400/30'
    : result.verdict === 'comfortable'
    ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/25'
    : result.verdict === 'caution'
    ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25'
    : 'bg-red-500/10 text-red-800 dark:text-red-300 border-red-500/25';

  const handleReset = () => {
    setName('');
    setAmountStr('0');
    setCategory('shopping');
    setDate(effectiveToday);
    setConfirmActual(false);
  };

  const handleSavePlanned = () => {
    if (!result.supported || amountMinor <= 0) return;
    addPlannedPurchase({
      name: name.trim() || t('plannedPurchases'),
      amountMinor,
      category,
      plannedDate: date || effectiveToday,
      paymentMethod,
      verdict: result.verdict,
    });
    setSimulatorOpen(false);
  };

  const handleConfirmActual = () => {
    if (!result.supported || amountMinor <= 0) return;
    addTransaction({
      type: 'expense',
      amountMinor,
      date: date || effectiveToday,
      category,
      note: name.trim() || t('simTitle'),
      paymentMethod,
    });
    setConfirmActual(false);
    setSimulatorOpen(false);
  };

  const categories = [
    ...EXPENSE_CATEGORY_IDS,
    ...dataset.customCategories.filter((c) => c.type === 'expense').map((c) => c.id),
  ];

  const surplusLabelFor = (minor: number) =>
    minor > 0 ? t('surplusLabel') : minor < 0 ? t('deficitLabel') : t('onBudgetLabel');

  const rows: Array<{ label: string; before: number; after: number; highlight?: boolean; independentSurplus?: boolean }> = [
    { label: t('remainingBudget'), before: result.before.remainingBudgetMinor, after: result.after.remainingBudgetMinor },
    { label: t('standardSafeToSpend'), before: result.before.standardSafeToSpendMinor, after: result.after.standardSafeToSpendMinor },
    { label: t('smartSafeToSpend'), before: result.before.smartSafeToSpendMinor, after: result.after.smartSafeToSpendMinor, highlight: true },
    { label: t('projectedSpend'), before: result.before.projectedSpendMinor, after: result.after.projectedSpendMinor },
    {
      label: t('closingBalance'),
      before: result.before.projectedSurplusDeficitMinor,
      after: result.after.projectedSurplusDeficitMinor,
      independentSurplus: true,
    },
  ];

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#151125]/46 backdrop-blur-[3px] flex items-end md:items-center justify-center md:p-4 ${
        isClosing ? 'sw-anim-backdrop-out pointer-events-none' : 'sw-anim-backdrop-in'
      }`}
      onClick={() => setSimulatorOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label={t('simTitle')}
    >
      <div
        className={`w-full md:max-w-4xl sw-glass-float rounded-t-[28px] md:rounded-[28px] max-h-[92dvh] flex flex-col overflow-hidden ${
          isClosing ? 'sw-anim-modal-out' : 'sw-anim-modal-in'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-900/10 dark:border-white/10">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">{t('simTitle')}</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{t('simSubtitle')}</p>
          </div>
          <button
            type="button"
            onClick={() => setSimulatorOpen(false)}
            aria-label={t('close')}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Inputs */}
            <div className="space-y-4 order-2 lg:order-1">
              <div>
                <label htmlFor="sim-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('purchaseName')}
                </label>
                <input
                  id="sim-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('purchaseName')}
                  className="sw-field w-full px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>

              <div>
                <label htmlFor="sim-amount" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('purchaseAmount')}
                </label>
                <input
                  id="sim-amount"
                  type="text"
                  inputMode="decimal"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="sw-field w-full px-4 py-3 text-2xl font-bold font-mono tabular-nums"
                />
                <input
                  type="range"
                  min={0}
                  max={sliderMax}
                  step={10000}
                  value={Math.min(amountMinor, sliderMax)}
                  onChange={(e) => setAmountStr(minorToMajorString(Number(e.target.value)))}
                  aria-label={t('purchaseAmount')}
                  className="w-full mt-3 accent-[#7045D9]"
                />
                {result.supported && (
                  <div className="flex flex-wrap justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums mt-1">
                    <span>{t('overallCap')}: <Amount minor={result.maxAffordableOverallMinor} hideDecimalsIfZero className="font-semibold text-slate-800 dark:text-slate-200" /></span>
                    {result.maxAffordableCategoryMinor !== null && (
                      <span>
                        {t('categoryCap')}: <Amount minor={result.maxAffordableCategoryMinor} hideDecimalsIfZero className="font-semibold text-slate-800 dark:text-slate-200" />
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sim-cat" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('category')}
                  </label>
                  <select
                    id="sim-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="sw-field w-full px-3 py-2.5 text-sm min-h-[44px]"
                  >
                    {categories.map((cid) => {
                      const meta = resolveCategoryMeta(cid, dataset.customCategories);
                      return (
                        <option key={cid} value={cid}>
                          {meta.labelKey ? t(meta.labelKey, meta.label) : meta.label}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <label htmlFor="sim-date" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('proposedDate')}
                  </label>
                  <input
                    id="sim-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="sw-field w-full px-3 py-2.5 text-sm tabular-nums min-h-[44px]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>{t('simulatedMonthLabel')}</span>
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatMonthLabel(result.simulatedMonthKey, locale)}
                </span>
              </div>

              <div>
                <label htmlFor="sim-pm" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('paymentMethod')}
                </label>
                <select
                  id="sim-pm"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="sw-field w-full px-3 py-2.5 text-sm min-h-[44px]"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {t(`pm_${pm}`, pm)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Live Before / After Comparison */}
            <div className="space-y-4 order-1 lg:order-2">
              <div className={`rounded-2xl border p-4 flex items-start gap-3 ${verdictStyle}`}>
                <VerdictIcon size={22} className="shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-sm font-extrabold tracking-wide">
                    {result.supported ? t(`verdict_${result.verdict}`) : t('verdict_blocked')}
                  </div>
                  <ul className="mt-1 space-y-1 text-xs leading-relaxed">
                    {result.reasons.map((r) => (
                      <li key={r}>{t(`simReason_${r}`, result.blockedReason || r)}</li>
                    ))}
                  </ul>
                  {result.supported && (
                    <div className="mt-2 text-xs font-semibold tabular-nums">
                      {t('maxAffordable')}: <Amount minor={result.maxAffordableMinor} hideDecimalsIfZero />
                    </div>
                  )}
                </div>
              </div>

              {result.supported && (
                <div className="rounded-2xl border border-slate-900/10 dark:border-white/10 overflow-hidden">
                  <div className="grid grid-cols-3 bg-slate-900/[0.04] dark:bg-white/[0.06] px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <span>{t('amount')}</span>
                    <span className="text-right">{t('before')}</span>
                    <span className="text-right">{t('after')}</span>
                  </div>
                  <div className="divide-y divide-slate-900/[0.07] dark:divide-white/[0.08]">
                    {rows.map((row) => (
                      <div
                        key={row.label}
                        className={`grid grid-cols-3 items-start px-4 py-3 text-xs sm:text-sm ${
                          row.highlight ? 'bg-[#7045D9]/[0.06] dark:bg-[#B99AFF]/[0.08] font-semibold' : ''
                        }`}
                      >
                        <span className="text-slate-700 dark:text-slate-300 pr-2">{row.label}</span>
                        <div className="text-right">
                          <Amount minor={row.before} className="text-slate-600 dark:text-slate-400 block" />
                          {row.independentSurplus && (
                            <span
                              className={`text-[10px] font-semibold ${
                                row.before < 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {surplusLabelFor(row.before)}
                            </span>
                          )}
                        </div>
                        <div className="text-right">
                          <Amount
                            minor={row.after}
                            className={`font-semibold block ${
                              row.after < 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'
                            }`}
                          />
                          {row.independentSurplus && (
                            <span
                              className={`text-[10px] font-semibold ${
                                row.after < 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {surplusLabelFor(row.after)}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                    {result.before.categoryRemainingMinor !== null && result.after.categoryRemainingMinor !== null && (
                      <div className="grid grid-cols-3 items-start px-4 py-3 text-xs sm:text-sm">
                        <span className="text-slate-700 dark:text-slate-300 pr-2">
                          {t(`cat_${category}`, category)}
                        </span>
                        <div className="text-right">
                          <Amount minor={result.before.categoryRemainingMinor} className="text-slate-600 dark:text-slate-400 block" />
                          {result.before.categoryUtilizationPercent !== null && (
                            <span className="text-[10px] text-slate-500 tabular-nums">
                              {preferences.privacyMode ? '••%' : formatUtilizationPercent(result.before.categoryUtilizationPercent)}
                            </span>
                          )}
                        </div>
                        <div className="text-right">
                          <Amount
                            minor={result.after.categoryRemainingMinor}
                            className={`font-semibold block ${
                              result.after.categoryRemainingMinor < 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'
                            }`}
                          />
                          {result.after.categoryUtilizationPercent !== null && (
                            <span className="text-[10px] text-slate-500 tabular-nums">
                              {preferences.privacyMode ? '••%' : formatUtilizationPercent(result.after.categoryUtilizationPercent)}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {result.supported && result.savingsGoalImpact && (
                <div className="rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.06] px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                  {t('nav_goals')} ({result.savingsGoalImpact.goalName}):{' '}
                  {result.savingsGoalImpact.reserveCovered
                    ? t('status_normal')
                    : `~${result.savingsGoalImpact.delayMonths}`}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-5 sm:px-6 py-4 pb-safe border-t border-slate-900/10 dark:border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="sw-btn-ghost inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-xl text-xs font-semibold"
            >
              <RotateCcw size={14} />
              <span>{t('reset')}</span>
            </button>
            <button
              type="button"
              onClick={() => setSimulatorOpen(false)}
              className="px-4 min-h-[44px] rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08]"
            >
              {t('cancel')}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {confirmActual ? (
              <div className="flex items-center justify-between sm:justify-end gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{t('confirmAddActual')}</span>
                <button
                  type="button"
                  onClick={handleConfirmActual}
                  className="px-4 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
                >
                  {t('confirm')}
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!result.supported || amountMinor <= 0}
                  onClick={handleSavePlanned}
                  className="sw-btn-ghost inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  <BookmarkPlus size={15} />
                  <span>{t('savePlanned')}</span>
                </button>
                <button
                  type="button"
                  disabled={!result.supported || amountMinor <= 0}
                  onClick={() => setConfirmActual(true)}
                  className="sw-btn-primary inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  <PlusCircle size={15} />
                  <span>{t('addActual')}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
