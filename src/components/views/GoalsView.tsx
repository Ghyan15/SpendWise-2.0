import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Edit3, Trophy, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Amount } from '../Amount';
import { CategoryIcon } from '../CategoryIcon';
import { SavingsGoal } from '../../types/finance';
import { formatUtilizationPercent, minorToMajorString, parseAmountToMinor } from '../../utils/money';
import { diffDaysLocal, formatShortDate } from '../../utils/dateUtils';

const GOAL_COLORS = ['#0D9488', '#2563EB', '#4F46E5', '#D97706', '#059669', '#0EA5E9'];
const GOAL_ICONS = ['Shield', 'Laptop', 'Plane', 'Home', 'GraduationCap', 'Heart'];

function GoalArc({ pct, color, privacyMode }: { pct: number; color: string; privacyMode: boolean }) {
  const radius = 22;
  const startAngle = 150;
  const sweep = 240;
  const polar = (deg: number) => ({
    x: 28 + radius * Math.cos((deg * Math.PI) / 180),
    y: 28 + radius * Math.sin((deg * Math.PI) / 180),
  });
  const s = polar(startAngle);
  const e = polar(startAngle + sweep);
  const d = `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${radius} ${radius} 0 1 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
  const len = (sweep / 360) * 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, pct));

  return (
    <div className="relative w-14 h-12 shrink-0 flex items-center justify-center">
      <svg className="w-14 h-14 overflow-visible" viewBox="0 0 56 56">
        <path
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth="4.5"
          strokeLinecap="round"
          className="text-slate-900/[0.08] dark:text-white/[0.12]"
        />
        {clamped > 0 && (
          <path
            d={d}
            fill="none"
            stroke={color}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={len}
            strokeDashoffset={len - (clamped / 100) * len}
          />
        )}
      </svg>
      <span className="absolute text-[10px] font-bold tabular-nums text-slate-900 dark:text-white">
        {privacyMode ? '••' : formatUtilizationPercent(pct)}
      </span>
    </div>
  );
}

export const GoalsView = React.memo(function GoalsView() {
  const {
    dataset,
    snapshot,
    preferences,
    effectiveToday,
    addSavingsGoal,
    updateSavingsGoal,
    deleteSavingsGoal,
    adjustGoalBalance,
    locale,
    t,
  } = useApp();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SavingsGoal | null>(null);
  const [adjustGoalId, setAdjustGoalId] = useState<string | null>(null);
  const [adjustMode, setAdjustMode] = useState<'add' | 'withdraw'>('add');
  const [adjustAmountStr, setAdjustAmountStr] = useState('');
  const [markReserve, setMarkReserve] = useState(true);

  const [name, setName] = useState('');
  const [targetStr, setTargetStr] = useState('');
  const [savedStr, setSavedStr] = useState('0');
  const [deadline, setDeadline] = useState('');
  const [reserveStr, setReserveStr] = useState('');
  const [color, setColor] = useState(GOAL_COLORS[0]);
  const [icon, setIcon] = useState(GOAL_ICONS[0]);

  const totalSaved = useMemo(
    () => dataset.savingsGoals.reduce((s, g) => s + g.currentSavedMinor, 0),
    [dataset.savingsGoals]
  );
  const totalTarget = useMemo(
    () => dataset.savingsGoals.reduce((s, g) => s + g.targetAmountMinor, 0),
    [dataset.savingsGoals]
  );
  const completedCount = dataset.savingsGoals.filter((g) => g.currentSavedMinor >= g.targetAmountMinor).length;

  const achievements = useMemo(() => {
    return [
      { title: t('goalCompleted'), unlocked: completedCount >= 1 },
      { title: t('status_normal'), unlocked: snapshot.hasOverallBudget && snapshot.budgetAlertLevel === 'normal' && snapshot.actualExpenseMinor > 0 },
      { title: `${t('nav_transactions')} (10+)`, unlocked: snapshot.monthTransactions.length >= 10 },
      { title: `${t('savingsRate')} (20%+)`, unlocked: (snapshot.savingsRatePercent ?? 0) >= 20 },
    ];
  }, [completedCount, snapshot, t]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setTargetStr('');
    setSavedStr('0');
    setDeadline('');
    setReserveStr('');
    setColor(GOAL_COLORS[0]);
    setIcon(GOAL_ICONS[0]);
    setModalOpen(true);
  };

  const openEdit = (g: SavingsGoal) => {
    setEditing(g);
    setName(g.name);
    setTargetStr(minorToMajorString(g.targetAmountMinor));
    setSavedStr(minorToMajorString(g.currentSavedMinor));
    setDeadline(g.deadline || '');
    setReserveStr(g.monthlyReserveMinor ? minorToMajorString(g.monthlyReserveMinor) : '');
    setColor(g.color);
    setIcon(g.icon);
    setModalOpen(true);
  };

  const handleSaveGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const targetMinor = parseAmountToMinor(targetStr);
    const savedMinor = parseAmountToMinor(savedStr) ?? 0;
    const reserveMinor = reserveStr.trim() ? parseAmountToMinor(reserveStr) ?? 0 : 0;
    if (!name.trim() || !targetMinor || targetMinor <= 0) return;

    if (editing) {
      updateSavingsGoal(editing.id, {
        name: name.trim(),
        targetAmountMinor: targetMinor,
        currentSavedMinor: Math.max(0, savedMinor),
        deadline: deadline || undefined,
        monthlyReserveMinor: Math.max(0, reserveMinor),
        color,
        icon,
      });
    } else {
      addSavingsGoal({
        name: name.trim(),
        targetAmountMinor: targetMinor,
        currentSavedMinor: Math.max(0, savedMinor),
        deadline: deadline || undefined,
        monthlyReserveMinor: Math.max(0, reserveMinor),
        color,
        icon,
      });
    }
    setModalOpen(false);
  };

  const handleAdjustSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustGoalId) return;
    const amt = parseAmountToMinor(adjustAmountStr);
    if (!amt || amt <= 0) return;
    adjustGoalBalance(adjustGoalId, adjustMode === 'add' ? amt : -amt, adjustMode === 'add' && markReserve);
    setAdjustGoalId(null);
    setAdjustAmountStr('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('nav_goals')}
          </h1>
          <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            {t('reservedSavings')}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="sw-btn-primary inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
        >
          <Plus size={15} />
          <span>{t('addGoal')}</span>
        </button>
      </div>

      {/* Summary Row */}
      <div className="grid grid-cols-3 gap-3 md:gap-4" data-tour="goals-section">
        <div className="sw-glass rounded-2xl p-4 md:p-5">
          <div className="text-xs text-slate-600 dark:text-slate-400 truncate">{t('currentSaved')}</div>
          <Amount minor={totalSaved} hideDecimalsIfZero className="block text-base sm:text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 truncate" />
        </div>
        <div className="sw-glass rounded-2xl p-4 md:p-5">
          <div className="text-xs text-slate-600 dark:text-slate-400 truncate">{t('targetAmount')}</div>
          <Amount minor={totalTarget} hideDecimalsIfZero className="block text-base sm:text-2xl font-bold text-slate-900 dark:text-white mt-1 truncate" />
        </div>
        <div className="sw-glass rounded-2xl p-4 md:p-5">
          <div className="text-xs text-slate-600 dark:text-slate-400 truncate">{t('achievements')}</div>
          <div className="text-base sm:text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
            {completedCount} / {dataset.savingsGoals.length}
          </div>
        </div>
      </div>

      {/* Goals Grid */}
      {dataset.savingsGoals.length === 0 ? (
        <div className="sw-card rounded-3xl py-16 px-6 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">{t('noGoals')}</p>
          <button type="button" onClick={openCreate} className="sw-btn-primary px-5 min-h-[44px] rounded-xl text-sm font-semibold">
            {t('addGoal')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {dataset.savingsGoals.map((g) => {
            const pct =
              g.targetAmountMinor > 0
                ? Math.min(100, Math.trunc((g.currentSavedMinor / g.targetAmountMinor) * 10000) / 100)
                : 0;
            const remaining = Math.max(0, g.targetAmountMinor - g.currentSavedMinor);
            const monthsLeft = g.deadline ? Math.max(1, Math.ceil(diffDaysLocal(effectiveToday, g.deadline) / 30)) : null;
            const reqMonthly = monthsLeft && remaining > 0 ? Math.ceil(remaining / monthsLeft) : 0;
            const isComplete = g.currentSavedMinor >= g.targetAmountMinor;

            return (
              <div key={g.id} className="sw-card rounded-3xl p-5 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <GoalArc pct={pct} color={g.color} privacyMode={preferences.privacyMode} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <CategoryIcon name={g.icon} size={14} className="shrink-0 text-slate-600 dark:text-slate-300" />
                        <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">{g.name}</h2>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        {isComplete
                          ? t('goalCompleted')
                          : g.deadline
                          ? formatShortDate(g.deadline, locale)
                          : t('status_unset')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(g)}
                      aria-label={`${t('edit')} ${g.name}`}
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08]"
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSavingsGoal(g.id)}
                      aria-label={`${t('delete')} ${g.name}`}
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:text-red-700 hover:bg-red-500/10"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <Amount minor={g.currentSavedMinor} hideDecimalsIfZero className="text-xl font-bold text-slate-900 dark:text-white" />
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      / <Amount minor={g.targetAmountMinor} hideDecimalsIfZero />
                    </span>
                  </div>
                  {reqMonthly > 0 && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                      {t('requiredMonthly')}: <Amount minor={reqMonthly} hideDecimalsIfZero className="font-semibold text-slate-900 dark:text-white" />
                    </p>
                  )}
                </div>

                {(g.monthlyReserveMinor || 0) > 0 && !isComplete && (
                  <p className="text-[11px] text-slate-700 dark:text-slate-300 bg-slate-900/[0.04] dark:bg-white/[0.06] px-3 py-1.5 rounded-xl">
                    {t('monthlyReserve')}: <Amount minor={g.monthlyReserveMinor!} hideDecimalsIfZero className="font-semibold" />
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2 mt-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustGoalId(g.id);
                      setAdjustMode('add');
                      setAdjustAmountStr('');
                    }}
                    className="sw-btn-primary min-h-[42px] rounded-xl text-xs font-semibold"
                  >
                    {t('contribute')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustGoalId(g.id);
                      setAdjustMode('withdraw');
                      setAdjustAmountStr('');
                    }}
                    className="sw-btn-ghost min-h-[42px] rounded-xl text-xs font-semibold"
                  >
                    {t('withdraw')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Milestones */}
      <section className="sw-card rounded-3xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Trophy size={16} className="text-amber-600 dark:text-amber-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('achievements')}</h2>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {achievements.map((a) => (
            <div
              key={a.title}
              className={`rounded-2xl px-4 py-3 border ${
                a.unlocked
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-semibold'
                  : 'border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-slate-400'
              }`}
            >
              {a.title}
            </div>
          ))}
        </div>
      </section>

      {/* Add/Edit Goal Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={editing ? t('edit') : t('addGoal')}
        >
          <div className="w-full max-w-md sw-card rounded-[28px] p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{editing ? t('edit') : t('addGoal')}</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={t('close')}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveGoal} className="space-y-3.5">
              <input
                type="text"
                required
                placeholder={t('goalName')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="sw-field w-full px-3.5 py-2.5 text-sm min-h-[44px]"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder={t('targetAmount')}
                  value={targetStr}
                  onChange={(e) => setTargetStr(e.target.value)}
                  className="sw-field w-full px-3.5 py-2.5 text-sm font-mono tabular-nums min-h-[44px]"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={t('currentSaved')}
                  value={savedStr}
                  onChange={(e) => setSavedStr(e.target.value)}
                  className="sw-field w-full px-3.5 py-2.5 text-sm font-mono tabular-nums min-h-[44px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('deadline')}</label>
                  <input
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="sw-field w-full px-3 py-2 text-sm tabular-nums min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('monthlyReserve')}</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0"
                    value={reserveStr}
                    onChange={(e) => setReserveStr(e.target.value)}
                    className="sw-field w-full px-3 py-2 text-sm font-mono tabular-nums min-h-[44px]"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                {GOAL_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    aria-label={c}
                    className={`w-8 h-8 rounded-full border-2 ${color === c ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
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

      {/* Contribute / Withdraw Modal */}
      {adjustGoalId && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAdjustGoalId(null)}
          role="dialog"
          aria-modal="true"
          aria-label={adjustMode === 'add' ? t('contribute') : t('withdraw')}
        >
          <div className="w-full max-w-sm sw-card rounded-[28px] p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3">
              {adjustMode === 'add' ? t('contribute') : t('withdraw')}
            </h2>
            <form onSubmit={handleAdjustSubmit} className="space-y-4">
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                required
                placeholder={t('amount')}
                value={adjustAmountStr}
                onChange={(e) => setAdjustAmountStr(e.target.value)}
                className="sw-field w-full px-4 py-3 text-lg font-bold font-mono tabular-nums min-h-[48px]"
              />
              {adjustMode === 'add' && (
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input type="checkbox" checked={markReserve} onChange={(e) => setMarkReserve(e.target.checked)} className="accent-[#7045D9] w-4 h-4" />
                  <span>{t('monthlyReserve')}</span>
                </label>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAdjustGoalId(null)} className="sw-btn-ghost px-4 min-h-[44px] rounded-xl text-sm font-semibold">
                  {t('cancel')}
                </button>
                <button type="submit" className="sw-btn-primary px-5 min-h-[44px] rounded-xl text-sm font-semibold">
                  {t('confirm')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
});
