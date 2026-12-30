import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Amount } from './Amount';
import { formatShortDate } from '../utils/dateUtils';
import { PageId } from '../types/finance';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { MOTION_DURATION } from '../utils/motion';

export function GlobalSearchModal() {
  const { searchOpen, setSearchOpen, dataset, setActivePage, openAddTransaction, effectiveReducedMotion, locale, t } = useApp();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const { shouldRender, isClosing } = useAnimatedPresence(
    searchOpen,
    MOTION_DURATION.modal,
    effectiveReducedMotion
  );

  useEffect(() => {
    if (searchOpen && !wasOpenRef.current) {
      prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      // Focus immediately on next microframe without waiting for entrance animation
      window.requestAnimationFrame(() => inputRef.current?.focus());
    } else if (!searchOpen && wasOpenRef.current) {
      const target = prevFocusRef.current;
      prevFocusRef.current = null;
      if (target && target.isConnected) {
        window.requestAnimationFrame(() => target.focus());
      }
    }
    wasOpenRef.current = searchOpen;
  }, [searchOpen]);

  const results = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const pages: Array<{ id: PageId; label: string }> = [
      { id: 'overview', label: t('nav_overview') },
      { id: 'transactions', label: t('nav_transactions') },
      { id: 'budgets', label: t('nav_budgets') },
      { id: 'subscriptions', label: t('nav_subscriptions') },
      { id: 'analytics', label: t('nav_analytics') },
      { id: 'calendar', label: t('nav_calendar') },
      { id: 'goals', label: t('nav_goals') },
      { id: 'settings', label: t('nav_settings') },
    ];
    if (!q) {
      return {
        pages,
        txs: dataset.transactions.slice(0, 5),
        subs: dataset.subscriptions.slice(0, 4),
        goals: dataset.savingsGoals.slice(0, 3),
      };
    }
    return {
      pages: pages.filter((p) => p.label.toLowerCase().includes(q)),
      txs: dataset.transactions
        .filter((tx) =>
          `${tx.note} ${tx.category} ${tx.paymentMethod || ''} ${(tx.amountMinor / 100).toFixed(2)}`.toLowerCase().includes(q)
        )
        .slice(0, 8),
      subs: dataset.subscriptions.filter((s) => `${s.name} ${s.category} ${s.note || ''}`.toLowerCase().includes(q)),
      goals: dataset.savingsGoals.filter((g) => g.name.toLowerCase().includes(q)),
    };
  }, [deferredQuery, dataset, t]);

  if (!shouldRender) return null;

  const close = () => {
    setSearchOpen(false);
    setQuery('');
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#151125]/44 backdrop-blur-[3px] flex items-start justify-center pt-[max(1rem,6dvh)] px-3 sm:px-4 ${
        isClosing ? 'sw-anim-backdrop-out pointer-events-none' : 'sw-anim-backdrop-in'
      }`}
      onClick={close}
      role="dialog"
      aria-modal="true"
      aria-label={t('quickSearch')}
      data-testid="global-search-modal"
    >
      <div
        className={`w-full max-w-xl sw-glass-float rounded-3xl overflow-hidden max-h-[84dvh] flex flex-col ${
          isClosing ? 'sw-anim-modal-out' : 'sw-anim-modal-in'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-5 py-3 border-b border-slate-900/10 dark:border-white/10 shrink-0">
          <Search size={18} className="text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 outline-none min-h-[40px]"
          />
          <button
            type="button"
            onClick={close}
            aria-label={t('close')}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 active:scale-95 transition-[background-color,transform]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 max-h-[62dvh] overflow-y-auto overscroll-contain p-3 space-y-4">
          {results.pages.length > 0 && (
            <section>
              <h3 className="px-3 pb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">{t('primaryNav')}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                {results.pages.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setActivePage(p.id);
                      close();
                    }}
                    className="flex items-center justify-between px-3 min-h-[44px] rounded-xl text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-900/5 dark:hover:bg-white/10"
                  >
                    <span>{p.label}</span>
                    <ArrowRight size={14} className="text-slate-500" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.txs.length > 0 && (
            <section>
              <h3 className="px-3 pb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">{t('nav_transactions')}</h3>
              {results.txs.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => {
                    close();
                    openAddTransaction(tx);
                  }}
                  className="w-full flex items-center justify-between px-3 min-h-[48px] py-2 rounded-xl text-left hover:bg-slate-900/5 dark:hover:bg-white/10"
                >
                  <div className="min-w-0 pr-3">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{tx.note || tx.category}</div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {formatShortDate(tx.date, locale)} · {t(`cat_${tx.category}`, tx.category)}
                    </div>
                  </div>
                  <Amount
                    minor={tx.type === 'income' ? tx.amountMinor : -tx.amountMinor}
                    showSign
                    className={`text-sm font-semibold shrink-0 tabular-nums ${
                      tx.type === 'income' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-white'
                    }`}
                  />
                </button>
              ))}
            </section>
          )}

          {results.subs.length > 0 && (
            <section>
              <h3 className="px-3 pb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">{t('nav_subscriptions')}</h3>
              {results.subs.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    setActivePage('subscriptions');
                    close();
                  }}
                  className="w-full flex items-center justify-between px-3 min-h-[48px] py-2 rounded-xl text-left hover:bg-slate-900/5 dark:hover:bg-white/10"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white">{sub.name}</div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {t(sub.cycle)} · {t(`status_${sub.status}`)}
                    </div>
                  </div>
                  <Amount minor={sub.amountMinor} className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums" />
                </button>
              ))}
            </section>
          )}

          {results.goals.length > 0 && (
            <section>
              <h3 className="px-3 pb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">{t('nav_goals')}</h3>
              {results.goals.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setActivePage('goals');
                    close();
                  }}
                  className="w-full flex items-center justify-between px-3 min-h-[44px] py-2 rounded-xl text-left hover:bg-slate-900/5 dark:hover:bg-white/10"
                >
                  <span className="text-sm font-medium text-slate-900 dark:text-white">{g.name}</span>
                  <span className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    <Amount minor={g.currentSavedMinor} hideDecimalsIfZero /> / <Amount minor={g.targetAmountMinor} hideDecimalsIfZero />
                  </span>
                </button>
              ))}
            </section>
          )}

          {results.pages.length === 0 && results.txs.length === 0 && results.subs.length === 0 && results.goals.length === 0 && (
            <div className="py-10 text-center text-sm text-slate-600 dark:text-slate-300">{t('noTransactions')}</div>
          )}
        </div>
      </div>
    </div>
  );
}
