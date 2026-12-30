import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Upload,
  Download,
  Copy,
  Trash2,
  Edit3,
  Filter,
  RotateCcw,
  Tag,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Amount } from '../Amount';
import { CategoryIcon } from '../CategoryIcon';
import { EXPENSE_CATEGORY_IDS, PAYMENT_METHODS, resolveCategoryMeta } from '../../utils/categories';
import { exportTransactionsToCsv, triggerFileDownload } from '../../utils/csvUtils';
import { addDaysToLocalDate, formatShortDate } from '../../utils/dateUtils';
import { Transaction, TransactionType } from '../../types/finance';

type SortOption = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc' | 'category';

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 768px)').matches
      : true
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isDesktop;
}

export const TransactionsView = React.memo(function TransactionsView() {
  const isDesktop = useIsDesktop();
  const {
    dataset,
    isDemoMode,
    effectiveToday,
    preferences,
    categoryFilterJump,
    restoredViewState,
    lastImportCount,
    openAddTransaction,
    deleteTransactions,
    duplicateTransaction,
    setCsvModalOpen,
    undoLastCsvImport,
    addCustomCategory,
    deleteCustomCategory,
    locale,
    t,
  } = useApp();

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('date_desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#7045D9');
  const [visibleLimit, setVisibleLimit] = useState(36);

  const desktopSelectAllRef = useRef<HTMLInputElement | null>(null);
  const mobileSelectAllRef = useRef<HTMLInputElement | null>(null);
  const lastRestoredSeqRef = useRef<number>(-1);
  const filterKey = `${query}|${typeFilter}|${catFilter}|${methodFilter}|${dateFrom}|${dateTo}|${sortBy}|${isDemoMode ? 1 : 0}|${dataset.updatedAt}`;
  const prevFilterKeyRef = useRef<string>(filterKey);

  useEffect(() => {
    if (categoryFilterJump) {
      setCatFilter(categoryFilterJump);
    }
  }, [categoryFilterJump]);

  // Restore exact filter state when navigating back via contextual Back stack
  useEffect(() => {
    if (
      restoredViewState &&
      restoredViewState.page === 'transactions' &&
      restoredViewState.seq !== lastRestoredSeqRef.current
    ) {
      lastRestoredSeqRef.current = restoredViewState.seq;
      const st = restoredViewState.state;
      if (typeof st.query === 'string') setQuery(st.query);
      if (typeof st.typeFilter === 'string') setTypeFilter(st.typeFilter as 'all' | TransactionType);
      if (typeof st.catFilter === 'string') setCatFilter(st.catFilter);
      if (typeof st.methodFilter === 'string') setMethodFilter(st.methodFilter);
      if (typeof st.dateFrom === 'string') setDateFrom(st.dateFrom);
      if (typeof st.dateTo === 'string') setDateTo(st.dateTo);
      if (typeof st.sortBy === 'string') setSortBy(st.sortBy as SortOption);
    }
  }, [restoredViewState]);

  // Reset selection & progressive window ONLY when filters/search/sort/dataset actually change after mount
  useEffect(() => {
    if (prevFilterKeyRef.current === filterKey) return;
    prevFilterKeyRef.current = filterKey;
    setSelectedIds((prev) => (prev.size === 0 ? prev : new Set()));
    setConfirmBulkDelete(false);
    setVisibleLimit(36);
  }, [filterKey]);

  const allCategoryIds = useMemo(
    () => [
      ...EXPENSE_CATEGORY_IDS,
      'income',
      ...dataset.customCategories.map((c) => c.id),
    ],
    [dataset.customCategories]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = dataset.transactions.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (catFilter !== 'all' && tx.category !== catFilter) return false;
      if (methodFilter !== 'all' && tx.paymentMethod !== methodFilter) return false;
      if (dateFrom && tx.date < dateFrom) return false;
      if (dateTo && tx.date > dateTo) return false;
      if (q) {
        const hay = `${tx.note} ${tx.category} ${tx.paymentMethod || ''} ${(tx.amountMinor / 100).toFixed(2)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case 'date_asc':
          return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
        case 'amount_desc':
          return b.amountMinor - a.amountMinor;
        case 'amount_asc':
          return a.amountMinor - b.amountMinor;
        case 'category':
          return a.category < b.category ? -1 : a.category > b.category ? 1 : 0;
        case 'date_desc':
        default:
          return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
      }
    });
    return list;
  }, [dataset.transactions, query, typeFilter, catFilter, methodFilter, dateFrom, dateTo, sortBy]);

  // Build visible ID set lazily only when selection is active (avoids 5k-item allocation on mount)
  const visibleIdSet = useMemo(
    () => (selectedIds.size > 0 ? new Set(filtered.map((tx) => tx.id)) : null),
    [filtered, selectedIds.size]
  );
  const selectedVisibleIds = useMemo(() => {
    if (!visibleIdSet || selectedIds.size === 0) return [];
    const out: string[] = [];
    for (const id of selectedIds) {
      if (visibleIdSet.has(id)) out.push(id);
    }
    return out;
  }, [selectedIds, visibleIdSet]);
  const allVisibleSelected = filtered.length > 0 && selectedVisibleIds.length === filtered.length;
  const someVisibleSelected = selectedVisibleIds.length > 0 && !allVisibleSelected;

  useEffect(() => {
    if (desktopSelectAllRef.current) {
      desktopSelectAllRef.current.indeterminate = someVisibleSelected;
    }
    if (mobileSelectAllRef.current) {
      mobileSelectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  // Slice only for DOM rendering so large ledgers stay responsive while counts, totals, selection & exports use all `filtered` rows.
  const visibleTransactions = useMemo(
    () => (filtered.length > visibleLimit ? filtered.slice(0, visibleLimit) : filtered),
    [filtered, visibleLimit]
  );

  // Group visible transactions by date when sorted chronologically
  const dateGroups = useMemo(() => {
    const groups: Array<{ date: string; label: string; items: Transaction[] }> = [];
    const yesterdayStr = addDaysToLocalDate(effectiveToday, -1);
    const labelFor = (d: string) => {
      if (d === effectiveToday) return `${t('today')} · ${formatShortDate(d, locale)}`;
      if (d === yesterdayStr) return `${t('yesterday')} · ${formatShortDate(d, locale)}`;
      return formatShortDate(d, locale);
    };

    if (sortBy === 'date_desc' || sortBy === 'date_asc') {
      const map = new Map<string, Transaction[]>();
      for (const tx of visibleTransactions) {
        const list = map.get(tx.date) || [];
        list.push(tx);
        map.set(tx.date, list);
      }
      for (const [date, items] of map.entries()) {
        groups.push({ date, label: labelFor(date), items });
      }
    } else {
      groups.push({ date: 'all', label: '', items: visibleTransactions });
    }
    return groups;
  }, [visibleTransactions, sortBy, effectiveToday, locale, t]);

  const { totalFilteredExpense, totalFilteredIncome } = useMemo(() => {
    let expense = 0;
    let income = 0;
    for (const tx of filtered) {
      if (tx.type === 'expense') expense += tx.amountMinor;
      else income += tx.amountMinor;
    }
    return { totalFilteredExpense: expense, totalFilteredIncome: income };
  }, [filtered]);

  const hasActiveFilters =
    Boolean(query) || typeFilter !== 'all' || catFilter !== 'all' || methodFilter !== 'all' || Boolean(dateFrom) || Boolean(dateTo);

  const clearAllFilters = () => {
    setQuery('');
    setTypeFilter('all');
    setCatFilter('all');
    setMethodFilter('all');
    setDateFrom('');
    setDateTo('');
    setSelectedIds(new Set());
    setConfirmBulkDelete(false);
  };

  const toggleSelect = (id: string) => {
    const isVisible = visibleIdSet ? visibleIdSet.has(id) : filtered.some((tx) => tx.id === id);
    if (!isVisible) return;
    setSelectedIds((prev) => {
      const next = visibleIdSet
        ? new Set(Array.from(prev).filter((existingId) => visibleIdSet.has(existingId)))
        : new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setConfirmBulkDelete(false);
  };

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
      setConfirmBulkDelete(false);
    } else {
      setSelectedIds(new Set(filtered.map((tx) => tx.id)));
      setConfirmBulkDelete(false);
    }
  };

  const handleBulkDelete = () => {
    // Revalidate against currently visible filtered IDs at confirmation time
    const validIdsToDelete = visibleIdSet
      ? Array.from(selectedIds).filter((id) => visibleIdSet.has(id))
      : [];
    if (validIdsToDelete.length > 0) {
      deleteTransactions(validIdsToDelete);
    }
    setSelectedIds(new Set());
    setConfirmBulkDelete(false);
  };

  const handleExport = () => {
    const csv = exportTransactionsToCsv(dataset.transactions);
    triggerFileDownload(csv, `spendwise-transactions-${effectiveToday}.csv`);
  };

  const handleAddCustomCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    addCustomCategory({ label: newCatName.trim(), color: newCatColor, icon: 'Tag', type: 'expense' });
    setNewCatName('');
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('nav_transactions')}
          </h1>
          <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums flex flex-wrap gap-x-2">
            <span>{filtered.length}</span>
            <span aria-hidden="true">·</span>
            <span>
              {t('income')}{' '}
              <Amount minor={totalFilteredIncome} hideDecimalsIfZero className="font-semibold text-emerald-700 dark:text-emerald-400" />
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t('expense')}{' '}
              <Amount minor={totalFilteredExpense} hideDecimalsIfZero className="font-semibold text-slate-900 dark:text-white" />
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lastImportCount > 0 && (
            <button
              type="button"
              onClick={undoLastCsvImport}
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-500/12 hover:bg-amber-500/20"
            >
              <RotateCcw size={14} />
              <span>{t('undoImport')} ({lastImportCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setCatModalOpen(true)}
            className="sw-card inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <Tag size={14} />
            <span className="hidden sm:inline">{t('manageCategories')}</span>
          </button>
          <button
            type="button"
            onClick={() => setCsvModalOpen(true)}
            data-tour="transactions-csv"
            className="sw-card inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <Upload size={14} />
            <span>{t('importCsv')}</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="sw-card inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <Download size={14} />
            <span>{t('exportCsv')}</span>
          </button>
          <button
            type="button"
            onClick={() => openAddTransaction(null)}
            className="hidden sm:inline-flex sw-btn-primary items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
          >
            <Plus size={15} />
            <span>{t('addTransaction')}</span>
          </button>
        </div>
      </div>

      {/* Search & Filters Panel */}
      <div className="sw-card rounded-2xl p-3.5 sm:p-4 space-y-3" data-tour="transactions-filters">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('searchTransactionsPlaceholder')}
              className="sw-field w-full pl-10 pr-4 py-2.5 text-sm min-h-[44px]"
            />
          </div>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            aria-expanded={mobileFiltersOpen}
            className="md:hidden sw-btn-ghost min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <Filter size={15} />
            <span>{t('sortBy')}</span>
          </button>
        </div>

        <div className={`${mobileFiltersOpen ? 'grid' : 'hidden md:grid'} grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-1`}>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)}
            aria-label={t('type')}
            className="sw-field px-3 py-2 text-xs min-h-[44px] lg:min-h-[40px]"
          >
            <option value="all">{t('allTypes')}</option>
            <option value="expense">{t('expense')}</option>
            <option value="income">{t('income')}</option>
          </select>

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            aria-label={t('category')}
            className="sw-field px-3 py-2 text-xs min-h-[44px] lg:min-h-[40px]"
          >
            <option value="all">{t('allCategories')}</option>
            {allCategoryIds.map((cid) => {
              const meta = resolveCategoryMeta(cid, dataset.customCategories);
              return (
                <option key={cid} value={cid}>
                  {meta.labelKey ? t(meta.labelKey, meta.label) : meta.label}
                </option>
              );
            })}
          </select>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            aria-label={t('paymentMethod')}
            className="sw-field px-3 py-2 text-xs min-h-[44px] lg:min-h-[40px]"
          >
            <option value="all">{t('allMethods')}</option>
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm} value={pm}>
                {t(`pm_${pm}`, pm)}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label={t('dateFrom')}
            className="sw-field px-3 py-2 text-xs tabular-nums min-h-[44px] lg:min-h-[40px]"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label={t('dateTo')}
            className="sw-field px-3 py-2 text-xs tabular-nums min-h-[44px] lg:min-h-[40px]"
          />

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label={t('sortBy')}
            className="sw-field px-3 py-2 text-xs min-h-[44px] lg:min-h-[40px]"
          >
            <option value="date_desc">{t('sortDateDesc')}</option>
            <option value="date_asc">{t('sortDateAsc')}</option>
            <option value="amount_desc">{t('sortAmountDesc')}</option>
            <option value="amount_asc">{t('sortAmountAsc')}</option>
            <option value="category">{t('sortCategory')}</option>
          </select>
        </div>

        {(hasActiveFilters || selectedVisibleIds.length > 0 || filtered.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <div className="flex items-center gap-3">
              {filtered.length > 0 && (
                <label className="md:hidden inline-flex items-center gap-2 text-slate-700 dark:text-slate-200 font-semibold min-h-[36px]">
                  <input
                    ref={mobileSelectAllRef}
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    aria-label={t('selectAll')}
                    className="accent-[#7045D9] w-4 h-4 rounded"
                  />
                  <span>{allVisibleSelected ? t('deselectAll') : t('selectAll')}</span>
                </label>
              )}
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-[#7045D9] dark:text-[#B99AFF] font-semibold hover:underline min-h-[36px]"
                >
                  {t('clearFilters')}
                </button>
              )}
            </div>
            {selectedVisibleIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-700 dark:text-slate-200 font-semibold tabular-nums">
                  {selectedVisibleIds.length} {t('selectedCount')}
                </span>
                {confirmBulkDelete ? (
                  <>
                    <button
                      type="button"
                      onClick={handleBulkDelete}
                      className="px-3.5 min-h-[40px] rounded-xl bg-red-600 text-white font-semibold"
                    >
                      {t('confirm')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(false)}
                      className="sw-btn-ghost px-3.5 min-h-[40px] rounded-xl font-semibold"
                    >
                      {t('cancel')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-red-500/12 text-red-700 dark:text-red-300 font-semibold"
                  >
                    <Trash2 size={14} />
                    <span>{t('deleteSelected')}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="sw-card rounded-3xl py-16 px-6 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">{t('noTransactions')}</p>
          <button
            type="button"
            onClick={() => (hasActiveFilters ? clearAllFilters() : openAddTransaction(null))}
            className="sw-btn-primary px-5 min-h-[44px] rounded-xl text-sm font-semibold"
          >
            {hasActiveFilters ? t('clearFilters') : t('addFirstTx')}
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Interactive Date-Grouped Table (mounted only on md+) */}
          {isDesktop ? (
          <div className="sw-card rounded-3xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-900/[0.03] dark:bg-white/[0.04] text-xs font-semibold text-slate-600 dark:text-slate-400 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
                  <tr>
                    <th className="w-11 px-4 py-3">
                      <input
                        ref={desktopSelectAllRef}
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                        aria-label={t('selectAll')}
                        className="accent-[#7045D9] w-4 h-4"
                      />
                    </th>
                    <th className="px-4 py-3">{t('date')}</th>
                    <th className="px-4 py-3">{t('note')}</th>
                    <th className="px-4 py-3">{t('category')}</th>
                    <th className="px-4 py-3">{t('paymentMethod')}</th>
                    <th className="px-4 py-3 text-right">{t('amount')}</th>
                    <th className="px-4 py-3 text-right">{t('edit')}</th>
                  </tr>
                </thead>
                <tbody>
                  {dateGroups.map((group) => (
                    <React.Fragment key={group.date}>
                      {group.label && (
                        <tr className="bg-slate-900/[0.02] dark:bg-white/[0.025] border-y border-slate-900/[0.06] dark:border-white/[0.06]">
                          <td colSpan={7} className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 tabular-nums">
                            {group.label}
                          </td>
                        </tr>
                      )}
                      {group.items.map((tx) => {
                        const meta = resolveCategoryMeta(tx.category, dataset.customCategories, preferences.colorBlindFriendly);
                        const isFuture = tx.date > effectiveToday;
                        return (
                          <tr
                            key={tx.id}
                            className={`border-b border-slate-900/[0.05] dark:border-white/[0.05] last:border-b-0 hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.03] transition-colors ${
                              selectedIds.has(tx.id) ? 'bg-[#7045D9]/[0.06] dark:bg-[#B99AFF]/[0.08]' : ''
                            }`}
                          >
                            <td className="px-4 py-3">
                              <input
                                type="checkbox"
                                checked={selectedIds.has(tx.id)}
                                onChange={() => toggleSelect(tx.id)}
                                aria-label={`${t('select')} ${tx.note || tx.category}`}
                                className="accent-[#7045D9] w-4 h-4"
                              />
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                              {formatShortDate(tx.date, locale)}
                              {isFuture && (
                                <span className="ml-1.5 text-amber-700 dark:text-amber-400 font-semibold">· {t('futureScheduled')}</span>
                              )}
                            </td>
                            <td className="px-4 py-3 font-medium text-slate-900 dark:text-white max-w-[260px] truncate">
                              {tx.note || (meta.labelKey ? t(meta.labelKey, meta.label) : meta.label)}
                              {tx.subscriptionId && (
                                <span className="ml-2 text-[11px] font-normal text-slate-500 dark:text-slate-400">· {t('nav_plans_short')}</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              <span className="inline-flex items-center gap-2">
                                <span
                                  className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                                  style={{ backgroundColor: `${meta.color}1A`, color: meta.color }}
                                >
                                  <CategoryIcon name={meta.icon} size={13} />
                                </span>
                                <span>{meta.labelKey ? t(meta.labelKey, meta.label) : meta.label}</span>
                              </span>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {tx.paymentMethod ? t(`pm_${tx.paymentMethod}`, tx.paymentMethod) : '—'}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                              <Amount
                                minor={tx.type === 'income' ? tx.amountMinor : -tx.amountMinor}
                                showSign
                                className={`font-semibold ${
                                  tx.type === 'income' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-white'
                                }`}
                              />
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openAddTransaction(tx)}
                                  aria-label={`${t('edit')} ${tx.note || tx.category}`}
                                  className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-[#7045D9] dark:hover:text-[#B99AFF] hover:bg-[#7045D9]/10"
                                >
                                  <Edit3 size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => duplicateTransaction(tx.id)}
                                  aria-label={`${t('duplicate')} ${tx.note || tx.category}`}
                                  className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
                                >
                                  <Copy size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteTransactions([tx.id])}
                                  aria-label={`${t('delete')} ${tx.note || tx.category}`}
                                  className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-red-700 hover:bg-red-500/10"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          ) : (
          /* Mobile Date-Grouped Card Feed (mounted only on < md) with FULL PARITY */
          <div className="space-y-3">
            {dateGroups.map((group) => (
              <div key={group.date} className="sw-card rounded-3xl overflow-hidden">
                {group.label && (
                  <div className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 bg-slate-900/[0.025] dark:bg-white/[0.03] border-b border-slate-900/[0.06] dark:border-white/[0.06] tabular-nums">
                    {group.label}
                  </div>
                )}
                <div className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
                  {group.items.map((tx) => {
                    const meta = resolveCategoryMeta(tx.category, dataset.customCategories, preferences.colorBlindFriendly);
                    const isFuture = tx.date > effectiveToday;
                    const checked = selectedIds.has(tx.id);
                    return (
                      <div
                        key={tx.id}
                        className={`px-3 py-3 space-y-2 ${checked ? 'bg-[#7045D9]/[0.06] dark:bg-[#B99AFF]/[0.08]' : ''}`}
                      >
                        <div className="flex items-center gap-2">
                          <label className="min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelect(tx.id)}
                              aria-label={`${t('select')} ${tx.note || tx.category}`}
                              className="accent-[#7045D9] w-5 h-5 rounded"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => openAddTransaction(tx)}
                            className="flex-1 flex items-center gap-2.5 text-left min-w-0 min-h-[44px]"
                          >
                            <div
                              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                              style={{ backgroundColor: `${meta.color}1A`, color: meta.color }}
                            >
                              <CategoryIcon name={meta.icon} size={17} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {tx.note || (meta.labelKey ? t(meta.labelKey, meta.label) : meta.label)}
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                                {meta.labelKey ? t(meta.labelKey, meta.label) : meta.label}
                                {tx.paymentMethod ? ` · ${t(`pm_${tx.paymentMethod}`, tx.paymentMethod)}` : ''}
                                {isFuture ? ` · ${t('futureScheduled')}` : ''}
                              </div>
                            </div>
                          </button>
                          <div className="text-right shrink-0 pl-1">
                            <Amount
                              minor={tx.type === 'income' ? tx.amountMinor : -tx.amountMinor}
                              showSign
                              className={`text-sm font-bold ${
                                tx.type === 'income' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-white'
                              }`}
                            />
                          </div>
                        </div>
                        {/* Accessible action strip matching desktop parity */}
                        <div className="flex items-center justify-end gap-1.5 pl-11 pr-1">
                          <button
                            type="button"
                            onClick={() => openAddTransaction(tx)}
                            aria-label={`${t('edit')} ${tx.note || tx.category}`}
                            className="inline-flex items-center gap-1 px-2.5 min-h-[40px] rounded-xl text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08]"
                          >
                            <Edit3 size={14} />
                            <span>{t('edit')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicateTransaction(tx.id)}
                            aria-label={`${t('duplicate')} ${tx.note || tx.category}`}
                            className="inline-flex items-center gap-1 px-2.5 min-h-[40px] rounded-xl text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08]"
                          >
                            <Copy size={14} />
                            <span>{t('duplicate')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteTransactions([tx.id])}
                            aria-label={`${t('delete')} ${tx.note || tx.category}`}
                            className="inline-flex items-center gap-1 px-2.5 min-h-[40px] rounded-xl text-[11px] font-semibold text-red-700 dark:text-red-400 hover:bg-red-500/10"
                          >
                            <Trash2 size={14} />
                            <span>{t('delete')}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          )}

          {filtered.length > visibleLimit && (
            <div className="sw-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                Showing {visibleTransactions.length} of {filtered.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + 100)}
                  className="px-3.5 min-h-[40px] rounded-xl text-xs font-semibold bg-[#7045D9]/12 text-[#5A31BE] dark:bg-[#B99AFF]/18 dark:text-[#E5DBFF] hover:bg-[#7045D9]/20"
                >
                  Show {Math.min(100, filtered.length - visibleLimit)} more
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleLimit(filtered.length)}
                  className="px-3.5 min-h-[40px] rounded-xl text-xs font-semibold border border-slate-900/12 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06]"
                >
                  Show all
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Custom Categories Modal */}
      {catModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setCatModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={t('manageCategories')}
        >
          <div className="w-full max-w-md sw-card rounded-3xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('manageCategories')}</h2>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                aria-label={t('close')}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08]"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAddCustomCategory} className="flex items-center gap-2">
              <input
                type="color"
                value={newCatColor}
                onChange={(e) => setNewCatColor(e.target.value)}
                aria-label={t('category')}
                className="w-11 h-11 rounded-xl border-0 bg-transparent cursor-pointer shrink-0"
              />
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder={t('category')}
                className="sw-field flex-1 px-3 py-2 text-sm min-h-[44px]"
              />
              <button
                type="submit"
                className="sw-btn-primary px-4 min-h-[44px] rounded-xl text-sm font-semibold"
              >
                {t('save')}
              </button>
            </form>
            <div className="divide-y divide-slate-900/[0.07] dark:divide-white/[0.08] max-h-60 overflow-y-auto">
              {dataset.customCategories.length === 0 ? (
                <p className="py-4 text-xs text-slate-600 dark:text-slate-400 text-center">{t('noTransactions')}</p>
              ) : (
                dataset.customCategories.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-2.5 text-sm font-medium text-slate-900 dark:text-white">
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: c.color }} />
                      <span>{c.label}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteCustomCategory(c.id)}
                      aria-label={`${t('delete')} ${c.label}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-700"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
