import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AppNotification,
  AppPreferences,
  CategoryId,
  CustomCategory,
  FinancialDataset,
  FinancialHealthScore,
  InsightItem,
  MonthlyBudgetConfig,
  MonthSnapshot,
  PageId,
  PlannedPurchase,
  RecurringTemplate,
  SavingsGoal,
  ScheduledOccurrence,
  Subscription,
  Transaction,
} from '../types/finance';
import {
  clearDatasetStorage,
  createEmptyDataset,
  DEFAULT_PREFERENCES,
  loadDataset,
  loadDemoModeFlag,
  loadPreferences,
  saveDataset,
  saveDemoModeFlag,
  savePreferences,
  subscribeStorageError,
} from '../services/storageService';
import { generateDemoDataset } from '../data/demoData';
import { enforceStartupPrivacy, mergeSessionPreferences } from '../utils/privacyPolicy';
import { getDocumentLaunchDecision } from '../utils/launchDetection';
import {
  DEFAULT_GLASS_CONFIG,
  GlassShaderControls,
  computeGlassCssVars,
  extractShaderControls,
} from '../utils/glassMaterial';
import {
  diffDaysLocal,
  getAnchoredDateInMonth,
  getMonthKey,
  getRealLocalToday,
  isValidLocalDate,
  parseMonthKey,
  addMonthsToMonthKey,
  compareLocalDates,
} from '../utils/dateUtils';
import {
  buildOccurrenceId,
  calculateFinancialHealthScore,
  computeMonthSnapshot,
  detectInsights,
  getDueNotificationOccurrences,
  getNextUnpaidSubscriptionDate,
  getReminderGroups,
  ReminderGroups,
} from '../engine/financialEngine';
import { formatMoney, formatUtilizationPercent } from '../utils/money';
import { getLocaleForLanguage, translate } from '../i18n/translations';

export interface ToastItem {
  id: string;
  message: string;
  level: 'success' | 'info' | 'warning' | 'error';
  undoAction?: () => void;
}

export interface NavigationEntry {
  page: PageId;
  categoryFilterJump: CategoryId | null;
  selectedMonthKey: string;
  scrollY: number;
  focusSelector?: string | null;
  viewState?: Record<string, unknown> | null;
}

export interface NavigateOptions {
  categoryJump?: CategoryId | null;
  sourceViewState?: Record<string, unknown> | null;
  focusSelector?: string | null;
  replace?: boolean;
}

interface AppContextValue {
  ready: boolean;
  initError: boolean;
  retryInit: () => void;
  isDemoMode: boolean;
  dataset: FinancialDataset;
  preferences: AppPreferences;
  systemReducedMotion: boolean;
  effectiveReducedMotion: boolean;
  effectiveGlassTransparency: number;
  effectiveGlassControls: GlassShaderControls;
  effectiveAnimationRate: AppPreferences['glassAnimationRate'] | null;
  effectiveOpticsMode: AppPreferences['glassOpticsMode'];
  isDarkTheme: boolean;
  effectiveToday: string;
  selectedMonthKey: string;
  activePage: PageId;
  snapshot: MonthSnapshot;
  reminderGroups: ReminderGroups;
  rollingReminders: ScheduledOccurrence[];
  healthScore: FinancialHealthScore;
  insights: InsightItem[];
  lastImportCount: number;
  toasts: ToastItem[];
  currentToast: ToastItem | null;
  queuedToastCount: number;
  txModalOpen: boolean;
  txModalInitial: Partial<Transaction> | null;
  simulatorOpen: boolean;
  searchOpen: boolean;
  notificationsOpen: boolean;
  shortcutsOpen: boolean;
  moreMenuOpen: boolean;
  csvModalOpen: boolean;
  showWelcome: boolean;
  storageError: boolean;
  introActive: boolean;
  tourOpen: boolean;
  tourStep: number;
  exploredTourIds: string[];
  categoryFilterJump: CategoryId | null;
  canGoBack: boolean;
  navBackDepth: number;
  restoredViewState: { page: PageId; state: Record<string, unknown>; seq: number } | null;

  // Navigation & modals
  setActivePage: (page: PageId, categoryJump?: CategoryId | null, options?: NavigateOptions) => void;
  goBack: () => boolean;
  setSelectedMonthKey: (mk: string) => void;
  openAddTransaction: (initial?: Partial<Transaction> | null) => void;
  closeTransactionModal: () => void;
  setSimulatorOpen: (open: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  setNotificationsOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setMoreMenuOpen: (open: boolean) => void;
  setCsvModalOpen: (open: boolean) => void;
  dismissToast: (id: string) => void;
  pushToast: (message: string, level?: ToastItem['level'], undoAction?: () => void) => void;

  // Helpers
  t: (key: string, fallback?: string) => string;
  locale: string;
  fmtMoney: (amountMinor: number, options?: { hideDecimalsIfZero?: boolean; showSign?: boolean; bypassPrivacy?: boolean }) => string;

  // Preferences & Date simulation
  updatePreferences: (patch: Partial<AppPreferences>) => void;
  setSimulatedToday: (dateStr: string | undefined) => void;
  togglePrivacyMode: () => void;

  // Demo & Data lifecycle
  enterDemoMode: () => Promise<void>;
  exitDemoMode: () => Promise<void>;
  enterPersonalWorkspace: () => Promise<void>;
  reloadDemoSamples: () => Promise<void>;
  clearAllData: () => Promise<void>;
  restoreDataset: (ds: FinancialDataset) => boolean;
  completeIntro: () => void;
  replayIntro: () => void;
  startGuidedTour: (options?: { guest?: boolean; userName?: string }) => Promise<void>;
  setTourStep: (step: number) => void;
  markTourStepExplored: (id: string) => void;
  resetTourExplored: () => void;
  exitGuidedTour: () => void;

  // Transactions CRUD
  addTransaction: (tx: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>) => Transaction;
  updateTransaction: (id: string, patch: Partial<Transaction>) => void;
  deleteTransactions: (ids: string[]) => void;
  duplicateTransaction: (id: string) => void;
  importTransactionsBatch: (txs: Array<Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>>) => void;
  undoLastCsvImport: () => void;

  // Subscriptions CRUD & actions
  addSubscription: (sub: Omit<Subscription, 'id' | 'createdAt' | 'updatedAt' | 'priceHistory'>) => void;
  updateSubscription: (id: string, patch: Partial<Subscription>) => void;
  deleteSubscription: (id: string) => void;
  toggleSubscriptionStatus: (id: string) => void;
  markSubscriptionPaid: (id: string, targetDueDateOrMonthKey?: string, paidDate?: string) => boolean;

  // Recurring templates
  addRecurringTemplate: (tpl: Omit<RecurringTemplate, 'id' | 'createdAt'>) => void;
  markRecurringPaid: (id: string, targetDueDateOrMonthKey?: string, paidDate?: string) => boolean;
  deleteRecurringTemplate: (id: string) => void;

  // Budgets
  setOverallBudget: (monthKey: string, amountMinor: number | undefined) => void;
  setCategoryBudget: (monthKey: string, categoryId: CategoryId, amountMinor: number | undefined) => void;
  copyPreviousMonthBudgets: (targetMonthKey: string) => void;

  // Savings Goals
  addSavingsGoal: (goal: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt' | 'monthlyPaidReserves'>) => void;
  updateSavingsGoal: (id: string, patch: Partial<SavingsGoal>) => void;
  deleteSavingsGoal: (id: string) => void;
  adjustGoalBalance: (id: string, deltaMinor: number, markMonthlyReserve?: boolean) => void;

  // Planned purchases
  addPlannedPurchase: (pp: Omit<PlannedPurchase, 'id' | 'createdAt'>) => void;
  deletePlannedPurchase: (id: string) => void;
  convertPlannedToTransaction: (id: string) => void;

  // Custom categories
  addCustomCategory: (cat: Omit<CustomCategory, 'id'>) => void;
  deleteCustomCategory: (id: string) => void;

  // Notifications
  markAllNotificationsRead: () => void;
  markNotificationRead: (id: string) => void;
  toggleNotificationRead: (id: string) => void;
  dismissNotification: (id: string) => void;
  clearNotifications: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getInitialSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getInitialSystemDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function resolveMonthKey(targetDueDateOrMonthKey: string | undefined, fallbackMonthKey: string): string {
  if (!targetDueDateOrMonthKey) return fallbackMonthKey;
  if (/^\d{4}-\d{2}-\d{2}$/.test(targetDueDateOrMonthKey) && isValidLocalDate(targetDueDateOrMonthKey)) {
    return getMonthKey(targetDueDateOrMonthKey);
  }
  if (/^\d{4}-\d{2}$/.test(targetDueDateOrMonthKey)) {
    return targetDueDateOrMonthKey;
  }
  return fallbackMonthKey;
}

function getNextUnpaidRecurringDate(
  rec: RecurringTemplate,
  transactions: Transaction[],
  effectiveToday: string
): string {
  const firstDue = rec.firstDueDate || rec.startDate;
  const startMk = getMonthKey(firstDue);
  const paidOccs = new Set(
    transactions
      .filter((t) => t.occurrenceId && compareLocalDates(t.date, effectiveToday) <= 0)
      .map((t) => t.occurrenceId!)
  );
  let mk = startMk;
  for (let i = 0; i < 36; i++) {
    const { year, month } = parseMonthKey(mk);
    if (rec.cycle === 'yearly' && month !== rec.anchorMonth) {
      mk = addMonthsToMonthKey(mk, 1);
      continue;
    }
    const candidateDate = getAnchoredDateInMonth(year, month, rec.anchorDay);
    if (compareLocalDates(candidateDate, firstDue) >= 0) {
      const occId = buildOccurrenceId('recurring', rec.id, mk);
      if (!paidOccs.has(occId)) {
        return candidateDate;
      }
    }
    mk = addMonthsToMonthKey(mk, 1);
  }
  return rec.nextDueDate;
}

function reconcileSchedules(
  subs: Subscription[],
  recs: RecurringTemplate[],
  txs: Transaction[],
  effectiveToday: string
): { subscriptions: Subscription[]; recurringTemplates: RecurringTemplate[] } {
  const subscriptions = subs.map((s) => {
    const next = getNextUnpaidSubscriptionDate(s, txs, effectiveToday);
    return next !== s.nextRenewalDate ? { ...s, nextRenewalDate: next } : s;
  });
  const recurringTemplates = recs.map((r) => {
    const next = getNextUnpaidRecurringDate(r, txs, effectiveToday);
    return next !== r.nextDueDate ? { ...r, nextDueDate: next } : r;
  });
  return { subscriptions, recurringTemplates };
}

function isDatasetEmpty(ds: FinancialDataset | null | undefined): boolean {
  if (!ds) return true;
  return (
    ds.transactions.length === 0 &&
    ds.subscriptions.length === 0 &&
    Object.keys(ds.budgets).length === 0 &&
    ds.savingsGoals.length === 0 &&
    ds.recurringTemplates.length === 0 &&
    ds.plannedPurchases.length === 0
  );
}

const SESSION_STORAGE_KEY = 'sw_session_v1';
const VALID_PAGES: PageId[] = [
  'overview',
  'transactions',
  'budgets',
  'subscriptions',
  'analytics',
  'calendar',
  'goals',
  'settings',
];

interface SessionUiState {
  started: true;
  enteredWorkspace: boolean;
  activePage: PageId;
  selectedMonthKey: string;
  tourOpen: boolean;
  tourStep: number;
  exploredTourIds: string[];
}

function readSessionUiState(): SessionUiState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionUiState>;
    if (!parsed || parsed.started !== true) return null;
    const activePage = VALID_PAGES.includes(parsed.activePage as PageId)
      ? (parsed.activePage as PageId)
      : 'overview';
    const selectedMonthKey =
      typeof parsed.selectedMonthKey === 'string' && /^\d{4}-\d{2}$/.test(parsed.selectedMonthKey)
        ? parsed.selectedMonthKey
        : getMonthKey(getRealLocalToday());
    const exploredTourIds = Array.isArray(parsed.exploredTourIds)
      ? parsed.exploredTourIds.filter((x): x is string => typeof x === 'string')
      : [];
    const tourStep =
      typeof parsed.tourStep === 'number' && Number.isFinite(parsed.tourStep) && parsed.tourStep >= 0
        ? Math.floor(parsed.tourStep)
        : 0;
    return {
      started: true,
      enteredWorkspace: Boolean(parsed.enteredWorkspace),
      activePage,
      selectedMonthKey,
      tourOpen: Boolean(parsed.tourOpen),
      tourStep,
      exploredTourIds,
    };
  } catch {
    return null;
  }
}

function writeSessionUiState(state: SessionUiState): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore sessionStorage quota/privacy restriction
  }
}

function detectIsBrowserReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const entries = window.performance?.getEntriesByType?.('navigation') as PerformanceNavigationTiming[] | undefined;
    if (entries && entries.length > 0 && entries[0]?.type) {
      return entries[0].type === 'reload';
    }
    // Legacy fallback
    const legacy = (window.performance as unknown as { navigation?: { type?: number } })?.navigation;
    return legacy?.type === 1;
  } catch {
    return false;
  }
}

interface InitialStartupInfo {
  isFreshLaunch: boolean;
  enteredWorkspace: boolean;
  activePage: PageId;
  selectedMonthKey: string;
  tourOpen: boolean;
  tourStep: number;
  exploredTourIds: string[];
  hadStoredSession: boolean;
  isReload: boolean;
}

function getInitialStartupInfo(): InitialStartupInfo {
  const defaultMk = getMonthKey(getRealLocalToday());
  const stored = readSessionUiState();
  const isReload = detectIsBrowserReload();
  const launchDecision = getDocumentLaunchDecision(Boolean(stored));
  if (!stored && !isReload) {
    const fresh: SessionUiState = {
      started: true,
      enteredWorkspace: false,
      activePage: 'overview',
      selectedMonthKey: defaultMk,
      tourOpen: false,
      tourStep: 0,
      exploredTourIds: [],
    };
    writeSessionUiState(fresh);
    return {
      isFreshLaunch: launchDecision.shouldPlayIntro,
      enteredWorkspace: false,
      activePage: 'overview',
      selectedMonthKey: defaultMk,
      tourOpen: false,
      tourStep: 0,
      exploredTourIds: [],
      hadStoredSession: false,
      isReload: false,
    };
  }
  return {
    isFreshLaunch: launchDecision.shouldPlayIntro,
    enteredWorkspace: stored ? stored.enteredWorkspace : false,
    activePage: stored?.activePage || 'overview',
    selectedMonthKey: stored?.selectedMonthKey || defaultMk,
    tourOpen: stored?.tourOpen || false,
    tourStep: stored?.tourStep || 0,
    exploredTourIds: stored?.exploredTourIds || [],
    hadStoredSession: Boolean(stored),
    isReload,
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const startupRef = useRef<InitialStartupInfo | null>(null);
  if (startupRef.current === null) {
    startupRef.current = getInitialStartupInfo();
  }
  const startup = startupRef.current;

  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState(false);
  const [initAttempt, setInitAttempt] = useState(0);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [dataset, setDataset] = useState<FinancialDataset>(createEmptyDataset());
  const [preferences, setPreferences] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [systemReducedMotion, setSystemReducedMotion] = useState<boolean>(getInitialSystemReducedMotion);
  const [systemDark, setSystemDark] = useState<boolean>(getInitialSystemDark);
  const [activePage, setActivePageRaw] = useState<PageId>(startup.activePage);
  const [categoryFilterJump, setCategoryFilterJump] = useState<CategoryId | null>(null);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(startup.selectedMonthKey);

  // Modals & UI states
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalInitial, setTxModalInitial] = useState<Partial<Transaction> | null>(null);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [realToday, setRealToday] = useState<string>(() => getRealLocalToday());
  const [introActive, setIntroActive] = useState<boolean>(startup.isFreshLaunch);
  const [enteredWorkspace, setEnteredWorkspace] = useState<boolean>(startup.enteredWorkspace);
  const [tourOpen, setTourOpen] = useState<boolean>(startup.tourOpen);
  const [tourStep, setTourStep] = useState<number>(startup.tourStep);
  const [exploredTourIds, setExploredTourIds] = useState<string[]>(startup.exploredTourIds);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [navStack, setNavStack] = useState<NavigationEntry[]>([]);
  const [restoredViewState, setRestoredViewState] = useState<{
    page: PageId;
    state: Record<string, unknown>;
    seq: number;
  } | null>(null);

  const toastCounter = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingWriteRef = useRef<{ mode: 'personal' | 'demo'; dataset: FinancialDataset } | null>(null);
  const prefsSaveTimerRef = useRef<number | null>(null);
  const pendingPrefsRef = useRef<AppPreferences | null>(null);
  const activeModeRef = useRef<'personal' | 'demo'>('personal');
  const modeTransitionSeqRef = useRef(0);
  const suppressNextAutoSaveRef = useRef(false);
  const navStackRef = useRef<NavigationEntry[]>([]);
  const restoreSeqRef = useRef(0);
  const ignoreNextPopStateRef = useRef(false);
  const activePageRef = useRef<PageId>('overview');
  const categoryFilterJumpRef = useRef<CategoryId | null>(null);
  const selectedMonthKeyRef = useRef<string>(selectedMonthKey);
  const overlaysRef = useRef({
    searchOpen: false,
    shortcutsOpen: false,
    notificationsOpen: false,
    simulatorOpen: false,
    csvModalOpen: false,
    txModalOpen: false,
    moreMenuOpen: false,
  });

  useEffect(() => {
    navStackRef.current = navStack;
  }, [navStack]);
  useEffect(() => {
    activePageRef.current = activePage;
  }, [activePage]);
  useEffect(() => {
    categoryFilterJumpRef.current = categoryFilterJump;
  }, [categoryFilterJump]);
  useEffect(() => {
    selectedMonthKeyRef.current = selectedMonthKey;
  }, [selectedMonthKey]);
  useEffect(() => {
    overlaysRef.current = {
      searchOpen,
      shortcutsOpen,
      notificationsOpen,
      simulatorOpen,
      csvModalOpen,
      txModalOpen,
      moreMenuOpen,
    };
  }, [searchOpen, shortcutsOpen, notificationsOpen, simulatorOpen, csvModalOpen, txModalOpen, moreMenuOpen]);

  const effectiveReducedMotion = preferences.reducedMotion || systemReducedMotion;
  const effectiveGlassTransparency =
    preferences.reducedTransparency || preferences.highContrast
      ? 0
      : Math.max(0, Math.min(100, Math.round(preferences.glassTransparency ?? DEFAULT_GLASS_CONFIG.transparency)));
  const effectiveGlassControls = useMemo<GlassShaderControls>(
    () =>
      extractShaderControls({
        transparency: effectiveGlassTransparency,
        blur: preferences.glassBlur,
        reflection: preferences.glassReflection,
        refraction: preferences.glassRefraction,
        depth: preferences.glassDepth,
        magnification: preferences.glassMagnification,
        motion: preferences.glassMotion,
      }),
    [
      effectiveGlassTransparency,
      preferences.glassBlur,
      preferences.glassReflection,
      preferences.glassRefraction,
      preferences.glassDepth,
      preferences.glassMagnification,
      preferences.glassMotion,
    ]
  );
  const effectiveAnimationRate = effectiveReducedMotion ? null : preferences.glassAnimationRate || 'auto';
  const effectiveOpticsMode: AppPreferences['glassOpticsMode'] =
    preferences.lightweightEffects || preferences.reducedTransparency || preferences.highContrast
      ? 'lightweight'
      : preferences.glassOpticsMode || 'adaptive';
  const isDarkTheme = preferences.theme === 'dark' || (preferences.theme === 'system' && systemDark);

  useEffect(() => {
    activeModeRef.current = isDemoMode ? 'demo' : 'personal';
  }, [isDemoMode]);

  // Listen to OS prefers-reduced-motion live with cleanup
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (e: MediaQueryListEvent) => setSystemReducedMotion(e.matches);
    setSystemReducedMotion(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Listen to OS color scheme live for accurate optical glass theme synchronization
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Apply reduced-motion & Universal Liquid Glass vars synchronously before paint/animation frames
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('sw-reduced-motion', effectiveReducedMotion);
    html.classList.toggle('sw-lightweight-effects', Boolean(preferences.lightweightEffects));
    const vars = computeGlassCssVars(
      {
        transparency: effectiveGlassTransparency,
        blur: preferences.glassBlur,
        reflection: preferences.glassReflection,
        refraction: preferences.glassRefraction,
        depth: preferences.glassDepth,
        magnification: preferences.glassMagnification,
        motion: preferences.glassMotion,
      },
      {
        reducedTransparency: Boolean(preferences.reducedTransparency),
        highContrast: Boolean(preferences.highContrast),
        lightweightEffects: Boolean(preferences.lightweightEffects),
      }
    );
    for (const [k, v] of Object.entries(vars)) {
      html.style.setProperty(k, v);
    }
  }, [
    effectiveReducedMotion,
    effectiveGlassTransparency,
    preferences.glassBlur,
    preferences.glassReflection,
    preferences.glassRefraction,
    preferences.glassDepth,
    preferences.glassMagnification,
    preferences.glassMotion,
    preferences.reducedTransparency,
    preferences.highContrast,
    preferences.lightweightEffects,
  ]);

  // Subscribe to storage persistence errors so UI warns cleanly instead of failing silently
  useEffect(() => {
    return subscribeStorageError(setStorageError);
  }, []);

  // Keep real local date fresh across midnight rollover, tab resume, and wake from sleep
  useEffect(() => {
    const syncToday = () => {
      const next = getRealLocalToday();
      setRealToday((prev) => (prev === next ? prev : next));
    };
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
    const delayMs = Math.max(5000, Math.min(86400000, nextMidnight.getTime() - now.getTime()));
    const timer = window.setTimeout(syncToday, delayMs);
    const onVisible = () => {
      if (!document.hidden) syncToday();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', syncToday);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', syncToday);
    };
  }, [realToday]);

  const effectiveToday = useMemo(() => {
    if (preferences.simulatedToday && isValidLocalDate(preferences.simulatedToday)) {
      return preferences.simulatedToday;
    }
    return realToday;
  }, [preferences.simulatedToday, realToday]);

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (prefsSaveTimerRef.current !== null) {
      window.clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = null;
    }
    const pending = pendingWriteRef.current;
    const pendingPrefs = pendingPrefsRef.current;
    pendingWriteRef.current = null;
    pendingPrefsRef.current = null;
    if (pending && pendingPrefs) {
      await Promise.all([saveDataset(pending.mode, pending.dataset), savePreferences(pendingPrefs)]);
    } else if (pending) {
      await saveDataset(pending.mode, pending.dataset);
    } else if (pendingPrefs) {
      await savePreferences(pendingPrefs);
    }
  }, []);

  // Initial load from IndexedDB (supports ?autostart=1 to immediately load demo mode)
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        setInitError(false);
        const [prefs, demoFlag, personalDs, demoDs] = await Promise.all([
          loadPreferences(),
          loadDemoModeFlag(),
          loadDataset('personal'),
          loadDataset('demo'),
        ]);
        if (cancelled) return;

        const params = new URLSearchParams(window.location.search);
        const autostart = params.get('autostart') === '1';
        const startDate =
          prefs.simulatedToday && isValidLocalDate(prefs.simulatedToday)
            ? prefs.simulatedToday
            : getRealLocalToday();

        setPreferences(enforceStartupPrivacy(prefs));
        // Only default to current simulated/real month on fresh launch or when no stored session month exists
        if (!startup.hadStoredSession) {
          setSelectedMonthKey(getMonthKey(startDate));
        }

        if (
          autostart &&
          !demoFlag &&
          isDatasetEmpty(personalDs) &&
          !prefs.hasClearedPersonalData &&
          !prefs.hasClearedDemoData
        ) {
          const seeded = generateDemoDataset(startDate);
          activeModeRef.current = 'demo';
          suppressNextAutoSaveRef.current = true;
          setIsDemoMode(true);
          setDataset(seeded);
          setEnteredWorkspace(true);
          setIntroActive(false);
          await Promise.all([saveDemoModeFlag(true), saveDataset('demo', seeded)]);
        } else if (demoFlag) {
          // Keep an intentionally cleared/empty demo empty across refresh and re-entry!
          let loadedDemo: FinancialDataset;
          if (prefs.hasClearedDemoData) {
            loadedDemo = demoDs || createEmptyDataset();
          } else if (demoDs && !isDatasetEmpty(demoDs)) {
            loadedDemo = demoDs;
          } else {
            loadedDemo = generateDemoDataset(startDate);
            await saveDataset('demo', loadedDemo);
          }
          activeModeRef.current = 'demo';
          suppressNextAutoSaveRef.current = true;
          setIsDemoMode(true);
          setDataset(loadedDemo);
          if (!startup.hadStoredSession && startup.isReload) {
            setEnteredWorkspace(true);
          }
        } else {
          activeModeRef.current = 'personal';
          suppressNextAutoSaveRef.current = true;
          setIsDemoMode(false);
          setDataset(personalDs || createEmptyDataset());
          if (
            !startup.hadStoredSession &&
            startup.isReload &&
            (prefs.onboardingDismissed || prefs.hasClearedPersonalData || !isDatasetEmpty(personalDs))
          ) {
            setEnteredWorkspace(true);
          }
        }
        setReady(true);
      } catch {
        if (!cancelled) {
          setInitError(true);
        }
      }
    }
    init();
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        setIntroActive(false);
        setPreferences((prev) => enforceStartupPrivacy(prev));
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => {
      cancelled = true;
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [initAttempt]);

  const retryInit = useCallback(() => {
    setInitError(false);
    setInitAttempt((n) => n + 1);
  }, []);

  // Persist dataset changes scoped strictly to the mode active when the change occurred
  useEffect(() => {
    if (!ready) return;
    if (suppressNextAutoSaveRef.current) {
      suppressNextAutoSaveRef.current = false;
      return;
    }
    const mode: 'personal' | 'demo' = isDemoMode ? 'demo' : 'personal';
    pendingWriteRef.current = { mode, dataset };
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      const pending = pendingWriteRef.current;
      saveTimerRef.current = null;
      if (pending && pending.mode === mode) {
        pendingWriteRef.current = null;
        void saveDataset(pending.mode, pending.dataset);
      }
    }, 100);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [dataset, isDemoMode, ready]);

  // Flush pending dataset writes on page hide/unload
  useEffect(() => {
    const onHide = () => {
      void flushPendingSave();
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [flushPendingSave]);

  // Debounce preference persistence so continuous controls (e.g., transparency slider)
  // update UI immediately without firing synchronous storage writes on every drag tick.
  useEffect(() => {
    if (!ready) return;
    pendingPrefsRef.current = preferences;
    if (prefsSaveTimerRef.current !== null) {
      window.clearTimeout(prefsSaveTimerRef.current);
    }
    prefsSaveTimerRef.current = window.setTimeout(() => {
      prefsSaveTimerRef.current = null;
      const pendingPrefs = pendingPrefsRef.current;
      pendingPrefsRef.current = null;
      if (pendingPrefs) {
        void savePreferences(pendingPrefs);
      }
    }, 180);
    return () => {
      if (prefsSaveTimerRef.current !== null) {
        window.clearTimeout(prefsSaveTimerRef.current);
        prefsSaveTimerRef.current = null;
      }
    };
  }, [preferences, ready]);

  // Persist session-scoped UI & tour progress so ordinary refreshes restore the exact view
  useEffect(() => {
    if (!ready) return;
    writeSessionUiState({
      started: true,
      enteredWorkspace,
      activePage,
      selectedMonthKey,
      tourOpen,
      tourStep,
      exploredTourIds,
    });
  }, [ready, enteredWorkspace, activePage, selectedMonthKey, tourOpen, tourStep, exploredTourIds]);

  // Apply theme & accessibility classes onto <html>
  useEffect(() => {
    const html = document.documentElement;
    const applyDark = () => {
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldDark = preferences.theme === 'dark' || (preferences.theme === 'system' && prefersDark);
      html.classList.toggle('dark', shouldDark);
    };
    applyDark();

    html.classList.toggle('sw-high-contrast', preferences.highContrast);
    html.classList.toggle('sw-reduced-transparency', preferences.reducedTransparency);
    html.classList.toggle('sw-reduced-motion', effectiveReducedMotion);
    html.classList.toggle('sw-increased-spacing', preferences.increasedSpacing);
    html.classList.toggle('sw-reading-font', preferences.readingFont);
    html.classList.toggle('sw-text-large', preferences.textSize === 'large');
    html.classList.toggle('sw-text-xlarge', preferences.textSize === 'xlarge');
    html.lang = preferences.language;

    if (preferences.theme === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', applyDark);
      return () => mq.removeEventListener('change', applyDark);
    }
  }, [
    preferences.theme,
    preferences.highContrast,
    preferences.reducedTransparency,
    effectiveReducedMotion,
    preferences.increasedSpacing,
    preferences.readingFont,
    preferences.textSize,
    preferences.language,
  ]);

  // Keyboard shortcuts (blocked while cinematic opening splash or Welcome screen is active)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (introActive || !enteredWorkspace) return;
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      const isInput =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        (e.target as HTMLElement | null)?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape') {
        if (searchOpen) setSearchOpen(false);
        else if (shortcutsOpen) setShortcutsOpen(false);
        else if (notificationsOpen) setNotificationsOpen(false);
        else if (simulatorOpen) setSimulatorOpen(false);
        else if (csvModalOpen) setCsvModalOpen(false);
        else if (txModalOpen) setTxModalOpen(false);
        else if (moreMenuOpen) setMoreMenuOpen(false);
        return;
      }
      if (isInput || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setTxModalInitial(null);
        setTxModalOpen(true);
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPreferences((prev) => ({ ...prev, privacyMode: !prev.privacyMode }));
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSimulatorOpen(true);
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [introActive, enteredWorkspace, searchOpen, shortcutsOpen, notificationsOpen, simulatorOpen, csvModalOpen, txModalOpen, moreMenuOpen]);

  const dismissToast = useCallback((id: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((message: string, level: ToastItem['level'] = 'success', undoAction?: () => void) => {
    const id = `toast-${++toastCounter.current}`;
    setToasts((prev) => {
      // Keep queue bounded so users are never spammed; preserve Undo items
      const next = [...prev, { id, message, level, undoAction }];
      if (next.length > 6) {
        const dropIdx = next.findIndex((item) => !item.undoAction);
        if (dropIdx >= 0) next.splice(dropIdx, 1);
        else next.shift();
      }
      return next;
    });
  }, []);

  // Auto-advance the single active visible toast (Undo toasts stay visible longer)
  const currentToast = toasts[0] ?? null;
  const queuedToastCount = Math.max(0, toasts.length - 1);
  useEffect(() => {
    if (!currentToast) return;
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    const duration = currentToast.undoAction ? 6500 : 3500;
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToasts((prev) => prev.filter((item) => item.id !== currentToast.id));
    }, duration);
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, [currentToast]);

  const locale = useMemo(() => getLocaleForLanguage(preferences.language), [preferences.language]);
  const t = useCallback(
    (key: string, fallback?: string) => translate(preferences.language, key, fallback),
    [preferences.language]
  );

  const fmtMoney = useCallback(
    (
      amountMinor: number,
      options?: { hideDecimalsIfZero?: boolean; showSign?: boolean; bypassPrivacy?: boolean }
    ) =>
      formatMoney(amountMinor, preferences.currency, {
        hideDecimalsIfZero: options?.hideDecimalsIfZero,
        showSign: options?.showSign,
        privacyMode: options?.bypassPrivacy ? false : preferences.privacyMode,
      }),
    [preferences.currency, preferences.privacyMode]
  );

  // Track only financial slices so notification read/dismiss/sync updates never
  // force full ledger recomputation (verified invariant in SPENDWISE_ENGINEERING.md).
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

  // Derived single-source-of-truth snapshot & strictly separated reminder groups
  const snapshot = useMemo(
    () => computeMonthSnapshot(financialView, selectedMonthKey, effectiveToday),
    [financialView, selectedMonthKey, effectiveToday]
  );

  const reminderGroups = useMemo(
    () => getReminderGroups(financialView, effectiveToday, 7),
    [financialView, effectiveToday]
  );

  const rollingReminders = reminderGroups.next7Days;

  const dueNotifOccurrences = useMemo(
    () => getDueNotificationOccurrences(financialView, effectiveToday),
    [financialView, effectiveToday]
  );

  const healthScore = useMemo(
    () => calculateFinancialHealthScore(financialView, snapshot),
    [financialView, snapshot]
  );

  const insights = useMemo(
    () =>
      detectInsights(financialView, selectedMonthKey, effectiveToday, (m) =>
        fmtMoney(m, { hideDecimalsIfZero: true })
      ),
    [financialView, selectedMonthKey, effectiveToday, fmtMoney]
  );

  const lastImportCount = isDemoMode
    ? preferences.lastImportDemoIds.length
    : preferences.lastImportPersonalIds.length;

  // Sync structured notifications keyed stably per occurrence (updating status in-place, never duplicating!)
  // Honors each subscription's actual reminderDays (1/3/7/14) independently of the 7-day widget,
  // and respects dismissedNotificationIds persisted per dataset.
  useEffect(() => {
    if (!ready) return;
    if (dataset.transactions.length === 0 && dataset.subscriptions.length === 0 && dataset.recurringTemplates.length === 0) {
      return;
    }

    const candidates: AppNotification[] = [];
    for (const occ of dueNotifOccurrences) {
      if (occ.status === 'paid') continue;
      const daysUntil = diffDaysLocal(effectiveToday, occ.originalDueDate);
      const stableId = `notif-occ-${occ.occurrenceId}`;
      if (occ.status === 'overdue') {
        candidates.push({
          id: stableId,
          title: 'Overdue commitment',
          titleKey: 'notifOverdueTitle',
          message: `${occ.name} — ${occ.originalDueDate}`,
          messageKey: 'notif_msg_overdue',
          params: { name: occ.name, date: occ.originalDueDate, days: Math.abs(daysUntil) },
          amountMinor: occ.amountMinor,
          occurrenceId: occ.occurrenceId,
          sourceType: occ.sourceType,
          sourceId: occ.sourceId,
          dueDate: occ.originalDueDate,
          status: 'overdue',
          level: 'critical',
          date: effectiveToday,
          read: false,
          targetPage: 'subscriptions',
          dedupeKey: `occ:${occ.occurrenceId}:overdue`,
        });
      } else if (occ.status === 'due_today') {
        candidates.push({
          id: stableId,
          title: 'Renewal due today',
          titleKey: 'notifDueTodayTitle',
          message: `${occ.name} — ${occ.originalDueDate}`,
          messageKey: 'notif_msg_due_today',
          params: { name: occ.name, date: occ.originalDueDate },
          amountMinor: occ.amountMinor,
          occurrenceId: occ.occurrenceId,
          sourceType: occ.sourceType,
          sourceId: occ.sourceId,
          dueDate: occ.originalDueDate,
          status: 'due_today',
          level: 'warning',
          date: effectiveToday,
          read: false,
          targetPage: 'subscriptions',
          dedupeKey: `occ:${occ.occurrenceId}:due_today`,
        });
      } else if (daysUntil > 0) {
        candidates.push({
          id: stableId,
          title: `Due in ${daysUntil} day${daysUntil === 1 ? '' : 's'}`,
          titleKey: daysUntil === 1 ? 'notifDueTomorrowTitle' : 'notifDueInDaysTitle',
          message: `${occ.name} — ${occ.originalDueDate}`,
          messageKey: 'notif_msg_upcoming',
          params: { name: occ.name, date: occ.originalDueDate, days: daysUntil },
          amountMinor: occ.amountMinor,
          occurrenceId: occ.occurrenceId,
          sourceType: occ.sourceType,
          sourceId: occ.sourceId,
          dueDate: occ.originalDueDate,
          status: 'upcoming',
          level: 'info',
          date: effectiveToday,
          read: false,
          targetPage: 'subscriptions',
          dedupeKey: `occ:${occ.occurrenceId}:upcoming:${daysUntil}`,
        });
      }
    }

    if (snapshot.hasOverallBudget && snapshot.budgetAlertLevel === 'critical') {
      candidates.push({
        id: `notif-bud-${selectedMonthKey}`,
        title: 'Monthly budget exceeded',
        titleKey: 'notifBudgetExceededTitle',
        message: `${formatUtilizationPercent(snapshot.budgetUtilizationPercent)} (${selectedMonthKey})`,
        messageKey: 'notif_msg_budget',
        params: { pct: formatUtilizationPercent(snapshot.budgetUtilizationPercent), month: selectedMonthKey },
        sourceType: 'budget',
        status: 'critical',
        level: 'critical',
        date: effectiveToday,
        read: false,
        targetPage: 'budgets',
        dedupeKey: `bud-crit:${selectedMonthKey}`,
      });
    } else if (snapshot.hasOverallBudget && snapshot.budgetAlertLevel === 'warning') {
      candidates.push({
        id: `notif-bud-${selectedMonthKey}`,
        title: 'Approaching budget limit',
        titleKey: 'notifBudgetWarningTitle',
        message: `${formatUtilizationPercent(snapshot.budgetUtilizationPercent)} (${selectedMonthKey})`,
        messageKey: 'notif_msg_budget',
        params: { pct: formatUtilizationPercent(snapshot.budgetUtilizationPercent), month: selectedMonthKey },
        sourceType: 'budget',
        status: 'warning',
        level: 'warning',
        date: effectiveToday,
        read: false,
        targetPage: 'budgets',
        dedupeKey: `bud-warn:${selectedMonthKey}`,
      });
    }

    setDataset((prev) => {
      const dismissedSet = new Set(prev.dismissedNotificationIds || []);
      const activeOccIds = new Set(dueNotifOccurrences.map((o) => o.occurrenceId));
      let changed = false;

      // Remove stale occurrence notifications that have since been paid, paused, or rescheduled out of lead window
      const nextList: AppNotification[] = [];
      const existingById = new Map<string, AppNotification>();
      for (const n of prev.notifications) {
        if (n.occurrenceId && !activeOccIds.has(n.occurrenceId)) {
          changed = true;
          continue;
        }
        if (dismissedSet.has(n.id)) {
          changed = true;
          continue;
        }
        existingById.set(n.id, n);
        nextList.push(n);
      }

      for (const cand of candidates) {
        if (dismissedSet.has(cand.id)) continue;
        const existing = existingById.get(cand.id);
        if (!existing) {
          nextList.unshift(cand);
          existingById.set(cand.id, cand);
          changed = true;
        } else if (
          existing.dedupeKey !== cand.dedupeKey ||
          existing.amountMinor !== cand.amountMinor ||
          existing.dueDate !== cand.dueDate ||
          existing.status !== cand.status
        ) {
          const idx = nextList.findIndex((item) => item.id === cand.id);
          if (idx >= 0) {
            const escalated = existing.status !== cand.status;
            nextList[idx] = {
              ...cand,
              read: escalated ? false : existing.read,
            };
            changed = true;
          }
        }
      }

      if (!changed) return prev;
      return {
        ...prev,
        notifications: nextList.slice(0, 50),
      };
    });
  }, [
    ready,
    effectiveToday,
    selectedMonthKey,
    dueNotifOccurrences,
    snapshot.hasOverallBudget,
    snapshot.budgetAlertLevel,
    snapshot.budgetUtilizationPercent,
    dataset.transactions.length,
    dataset.subscriptions.length,
    dataset.recurringTemplates.length,
  ]);

  const closeTopOverlay = useCallback((): boolean => {
    const o = overlaysRef.current;
    if (o.searchOpen) { setSearchOpen(false); return true; }
    if (o.shortcutsOpen) { setShortcutsOpen(false); return true; }
    if (o.notificationsOpen) { setNotificationsOpen(false); return true; }
    if (o.simulatorOpen) { setSimulatorOpen(false); return true; }
    if (o.csvModalOpen) { setCsvModalOpen(false); return true; }
    if (o.txModalOpen) { setTxModalOpen(false); setTxModalInitial(null); return true; }
    if (o.moreMenuOpen) { setMoreMenuOpen(false); return true; }
    return false;
  }, []);

  const restoreNavEntry = useCallback((entry: NavigationEntry) => {
    setActivePageRaw(entry.page);
    setCategoryFilterJump(entry.categoryFilterJump);
    setSelectedMonthKey(entry.selectedMonthKey);
    if (entry.viewState) {
      setRestoredViewState({
        page: entry.page,
        state: entry.viewState,
        seq: ++restoreSeqRef.current,
      });
    }
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: entry.scrollY, behavior: 'auto' });
      if (entry.focusSelector) {
        try {
          const el = document.querySelector<HTMLElement>(entry.focusSelector);
          el?.focus({ preventScroll: true });
        } catch {
          // ignore invalid selector
        }
      }
    });
  }, []);

  const goBack = useCallback((): boolean => {
    if (closeTopOverlay()) return true;
    const stack = navStackRef.current;
    if (stack.length === 0) return false;
    const prevEntry = stack[stack.length - 1];
    const nextStack = stack.slice(0, -1);
    navStackRef.current = nextStack;
    setNavStack(nextStack);
    restoreNavEntry(prevEntry);
    try {
      if (window.history.state && typeof window.history.state.swDepth === 'number' && window.history.state.swDepth > 0) {
        ignoreNextPopStateRef.current = true;
        window.history.back();
      }
    } catch {
      // safe inside restricted iframes
    }
    return true;
  }, [closeTopOverlay, restoreNavEntry]);

  // Safe browser/device popstate Back handler (never traps users or duplicates history entries)
  useEffect(() => {
    const onPopState = () => {
      if (ignoreNextPopStateRef.current) {
        ignoreNextPopStateRef.current = false;
        return;
      }
      if (closeTopOverlay()) return;
      const stack = navStackRef.current;
      if (stack.length > 0) {
        const prevEntry = stack[stack.length - 1];
        const nextStack = stack.slice(0, -1);
        navStackRef.current = nextStack;
        setNavStack(nextStack);
        restoreNavEntry(prevEntry);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [closeTopOverlay, restoreNavEntry]);

  const setActivePage = useCallback(
    (page: PageId, categoryJump: CategoryId | null = null, options?: NavigateOptions) => {
      const currPage = activePageRef.current;
      const currJump = categoryFilterJumpRef.current;

      // Tapping the already-active page scrolls cleanly to top and does NOT
      // unexpectedly dismiss the mobile drawer.
      if (page === currPage && categoryJump === currJump && !options?.sourceViewState) {
        window.scrollTo({ top: 0, behavior: effectiveReducedMotion ? 'auto' : 'smooth' });
        return;
      }

      setMoreMenuOpen(false);

      if (!options?.replace) {
        const entry: NavigationEntry = {
          page: currPage,
          categoryFilterJump: currJump,
          selectedMonthKey: selectedMonthKeyRef.current,
          scrollY: window.scrollY || 0,
          focusSelector: options?.focusSelector || null,
          viewState: options?.sourceViewState || null,
        };
        const nextStack = [...navStackRef.current.slice(-24), entry];
        navStackRef.current = nextStack;
        setNavStack(nextStack);
        try {
          window.history.pushState({ swDepth: nextStack.length }, '');
        } catch {
          // ignore if iframe restricts history API
        }
      }

      setActivePageRaw(page);
      setCategoryFilterJump(categoryJump);
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: 0, behavior: 'auto' });
        });
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    [effectiveReducedMotion]
  );

  const openAddTransaction = useCallback((initial: Partial<Transaction> | null = null) => {
    setTxModalInitial(initial);
    setTxModalOpen(true);
  }, []);

  const closeTransactionModal = useCallback(() => {
    setTxModalOpen(false);
    setTxModalInitial(null);
  }, []);

  const updatePreferences = useCallback((patch: Partial<AppPreferences>) => {
    setPreferences((prev) => mergeSessionPreferences(prev, patch));
  }, []);

  const setSimulatedToday = useCallback(
    (dateStr: string | undefined) => {
      if (dateStr && !isValidLocalDate(dateStr)) return;
      const next = dateStr || getRealLocalToday();
      setPreferences((prev) => ({ ...prev, simulatedToday: dateStr }));
      setSelectedMonthKey(getMonthKey(next));
      // Reconcile subscription/recurring next unpaid dates against the new clock immediately
      setDataset((prev) => ({
        ...prev,
        ...reconcileSchedules(prev.subscriptions, prev.recurringTemplates, prev.transactions, next),
      }));
      pushToast(
        dateStr ? `${t('simulatedDate')}: ${dateStr}` : t('resetToday'),
        'info'
      );
    },
    [pushToast, t]
  );

  const togglePrivacyMode = useCallback(() => {
    setPreferences((prev) => ({ ...prev, privacyMode: !prev.privacyMode }));
  }, []);

  const enterDemoMode = useCallback(async () => {
    const seq = ++modeTransitionSeqRef.current;
    await flushPendingSave();
    const today =
      preferences.simulatedToday && isValidLocalDate(preferences.simulatedToday)
        ? preferences.simulatedToday
        : getRealLocalToday();
    const existingDemo = await loadDataset('demo');
    if (seq !== modeTransitionSeqRef.current) return;

    let demoDs: FinancialDataset;
    if (preferences.hasClearedDemoData) {
      // Honor intentionally empty demo dataset until user explicitly reloads samples
      demoDs = existingDemo || createEmptyDataset();
    } else if (existingDemo && !isDatasetEmpty(existingDemo)) {
      demoDs = existingDemo;
    } else {
      demoDs = generateDemoDataset(today);
      await saveDataset('demo', demoDs);
    }
    if (seq !== modeTransitionSeqRef.current) return;

    activeModeRef.current = 'demo';
    suppressNextAutoSaveRef.current = true;
    setIsDemoMode(true);
    setDataset(demoDs);
    setSelectedMonthKey(getMonthKey(today));
    await saveDemoModeFlag(true);
    setPreferences((prev) => ({ ...prev, onboardingDismissed: true }));
    pushToast(
      preferences.hasClearedDemoData
        ? t('toastDemoEmpty', 'Demo workspace opened (empty). Reload samples anytime in Settings.')
        : t('toastDemoLoaded', 'Demo Mode loaded with 6 months of sample data.'),
      'info'
    );
  }, [flushPendingSave, preferences.simulatedToday, preferences.hasClearedDemoData, pushToast, t]);

  const reloadDemoSamples = useCallback(async () => {
    const seq = ++modeTransitionSeqRef.current;
    await flushPendingSave();
    const today =
      preferences.simulatedToday && isValidLocalDate(preferences.simulatedToday)
        ? preferences.simulatedToday
        : getRealLocalToday();
    const seeded = generateDemoDataset(today);
    await saveDataset('demo', seeded);
    await saveDemoModeFlag(true);
    if (seq !== modeTransitionSeqRef.current) return;

    activeModeRef.current = 'demo';
    suppressNextAutoSaveRef.current = true;
    setIsDemoMode(true);
    setDataset(seeded);
    setSelectedMonthKey(getMonthKey(today));
    setPreferences((prev) => ({
      ...prev,
      hasClearedDemoData: false,
      lastImportDemoIds: [],
      onboardingDismissed: true,
    }));
    pushToast(t('toastDemoReloaded', 'Demo sample records reloaded.'), 'success');
  }, [flushPendingSave, preferences.simulatedToday, pushToast, t]);

  const exitDemoMode = useCallback(async () => {
    const seq = ++modeTransitionSeqRef.current;
    await flushPendingSave();
    const personal = await loadDataset('personal');
    if (seq !== modeTransitionSeqRef.current) return;

    activeModeRef.current = 'personal';
    suppressNextAutoSaveRef.current = true;
    setIsDemoMode(false);
    setDataset(personal || createEmptyDataset());
    await saveDemoModeFlag(false);
    pushToast(t('toastPersonalReturned', 'Returned to your personal workspace.'), 'info');
  }, [flushPendingSave, pushToast, t]);

  // Mode-isolated clearAllData: ONLY clears the currently active dataset (demo OR personal)
  const clearAllData = useCallback(async () => {
    const modeToClear: 'personal' | 'demo' = activeModeRef.current;
    // Cancel any pending debounced write BEFORE clearing
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingWriteRef.current?.mode === modeToClear) {
      pendingWriteRef.current = null;
    }
    const empty = createEmptyDataset();
    suppressNextAutoSaveRef.current = true;
    setDataset(empty);
    await clearDatasetStorage(modeToClear);
    await saveDataset(modeToClear, empty);

    setPreferences((prev) => ({
      ...prev,
      hasClearedPersonalData: modeToClear === 'personal' ? true : prev.hasClearedPersonalData,
      hasClearedDemoData: modeToClear === 'demo' ? true : prev.hasClearedDemoData,
      lastImportPersonalIds: modeToClear === 'personal' ? [] : prev.lastImportPersonalIds,
      lastImportDemoIds: modeToClear === 'demo' ? [] : prev.lastImportDemoIds,
      hasClearedData: modeToClear === 'personal' ? true : prev.hasClearedData,
      lastImportTransactionIds: modeToClear === 'personal' ? [] : prev.lastImportTransactionIds,
      onboardingDismissed: true,
    }));

    pushToast(
      modeToClear === 'demo'
        ? t('toastDemoCleared', 'Demo Data cleared. Your Personal Data is untouched.')
        : t('toastPersonalCleared', 'Personal Data cleared. Demo Data is untouched.'),
      'info'
    );
  }, [pushToast, t]);

  const restoreDataset = useCallback(
    (ds: FinancialDataset): boolean => {
      const mode: 'personal' | 'demo' = activeModeRef.current;
      // Normalize candidate dataset and verify snapshot computation BEFORE mutating live state (atomic restore!)
      const candidate: FinancialDataset = {
        ...ds,
        budgets: Object.fromEntries(
          Object.entries(ds.budgets || {}).map(([mk, cfg]) => [
            mk,
            {
              monthKey: cfg?.monthKey || mk,
              overallBudgetMinor: cfg?.overallBudgetMinor,
              categoryBudgetsMinor:
                cfg?.categoryBudgetsMinor && typeof cfg.categoryBudgetsMinor === 'object'
                  ? { ...cfg.categoryBudgetsMinor }
                  : {},
            },
          ])
        ),
        dismissedNotificationIds: Array.isArray(ds.dismissedNotificationIds) ? ds.dismissedNotificationIds : [],
        ...reconcileSchedules(ds.subscriptions, ds.recurringTemplates, ds.transactions, effectiveToday),
      };
      try {
        computeMonthSnapshot(candidate, getMonthKey(effectiveToday), effectiveToday);
      } catch {
        pushToast(t('backupInvalidError', 'Backup failed validation and could not be restored. Existing data is unchanged.'), 'error');
        return false;
      }
      // Cancel pending debounced writes so stale snapshots never overwrite restored data
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (pendingWriteRef.current?.mode === mode) {
        pendingWriteRef.current = null;
      }
      setDataset(candidate);
      // Isolate undo/import history across restore, demo, and personal data
      setToasts([]);
      setPreferences((prev) => ({
        ...prev,
        hasClearedPersonalData: mode === 'personal' ? false : prev.hasClearedPersonalData,
        hasClearedDemoData: mode === 'demo' ? false : prev.hasClearedDemoData,
        hasClearedData: mode === 'personal' ? false : prev.hasClearedData,
        lastImportPersonalIds: mode === 'personal' ? [] : prev.lastImportPersonalIds,
        lastImportDemoIds: mode === 'demo' ? [] : prev.lastImportDemoIds,
        lastImportTransactionIds: mode === 'personal' ? [] : prev.lastImportTransactionIds,
        onboardingDismissed: true,
      }));
      pushToast(t('toastBackupRestored', 'Backup restored successfully.'), 'success');
      return true;
    },
    [effectiveToday, pushToast, t]
  );

  const enterPersonalWorkspace = useCallback(async () => {
    setSearchOpen(false);
    setShortcutsOpen(false);
    setNotificationsOpen(false);
    setSimulatorOpen(false);
    setCsvModalOpen(false);
    setTxModalOpen(false);
    setMoreMenuOpen(false);
    setTourOpen(false);
    setIntroActive(false);
    if (activeModeRef.current === 'demo') {
      await exitDemoMode();
    }
    setPreferences((prev) => ({ ...prev, onboardingDismissed: true, introCompleted: true }));
    setEnteredWorkspace(true);
    setActivePageRaw('overview');
  }, [exitDemoMode]);

  const completeIntro = useCallback(() => {
    setIntroActive(false);
    setPreferences((prev) => ({ ...prev, introCompleted: true }));
  }, []);

  const replayIntro = useCallback(() => {
    setIntroActive(true);
  }, []);

  const markTourStepExplored = useCallback((id: string) => {
    setExploredTourIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const resetTourExplored = useCallback(() => {
    setExploredTourIds([]);
  }, []);

  const startGuidedTour = useCallback(
    async (options?: { guest?: boolean; userName?: string }) => {
      setSearchOpen(false);
      setShortcutsOpen(false);
      setNotificationsOpen(false);
      setSimulatorOpen(false);
      setCsvModalOpen(false);
      setTxModalOpen(false);
      setMoreMenuOpen(false);
      setIntroActive(false);

      if (options?.guest) {
        setPreferences((prev) => ({ ...prev, userName: undefined, onboardingDismissed: true, introCompleted: true }));
      } else if (options?.userName !== undefined) {
        const cleaned = options.userName.trim().slice(0, 48);
        setPreferences((prev) => ({
          ...prev,
          userName: cleaned || undefined,
          onboardingDismissed: true,
          introCompleted: true,
        }));
      } else {
        setPreferences((prev) => ({ ...prev, onboardingDismissed: true, introCompleted: true }));
      }

      if (activeModeRef.current !== 'demo') {
        await enterDemoMode();
      } else if (isDatasetEmpty(dataset) && !preferences.hasClearedDemoData) {
        // Only seed demo data if currently empty and not intentionally cleared
        await enterDemoMode();
      }

      setEnteredWorkspace(true);
      setActivePageRaw('overview');
      setTourStep(0);
      setTourOpen(true);
    },
    [enterDemoMode, dataset, preferences.hasClearedDemoData]
  );

  const exitGuidedTour = useCallback(() => {
    setTourOpen(false);
    setTourStep(0);
  }, []);

  // Transactions CRUD
  const addTransaction = useCallback(
    (txInput: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>): Transaction => {
      const mode = activeModeRef.current;
      const now = new Date().toISOString();
      const tx: Transaction = {
        ...txInput,
        id: uid('tx'),
        createdAt: now,
        updatedAt: now,
      };
      setDataset((prev) => {
        const nextTxs = [tx, ...prev.transactions];
        return {
          ...prev,
          transactions: nextTxs,
          ...reconcileSchedules(prev.subscriptions, prev.recurringTemplates, nextTxs, effectiveToday),
        };
      });
      setPreferences((prev) => ({
        ...prev,
        hasClearedPersonalData: mode === 'personal' ? false : prev.hasClearedPersonalData,
        hasClearedDemoData: mode === 'demo' ? false : prev.hasClearedDemoData,
        onboardingDismissed: true,
      }));
      pushToast(tx.type === 'income' ? t('toastIncomeSaved', 'Income saved.') : t('toastExpenseSaved', 'Expense saved.'));
      return tx;
    },
    [effectiveToday, pushToast, t]
  );

  const updateTransaction = useCallback(
    (id: string, patch: Partial<Transaction>) => {
      const now = new Date().toISOString();
      setDataset((prev) => {
        const nextTxs = prev.transactions.map((item) => {
          if (item.id !== id) return item;
          const merged: Transaction = { ...item, ...patch, updatedAt: now };
          if ('occurrenceId' in patch && patch.occurrenceId === undefined) delete merged.occurrenceId;
          if ('subscriptionId' in patch && patch.subscriptionId === undefined) delete merged.subscriptionId;
          if ('recurringTemplateId' in patch && patch.recurringTemplateId === undefined) delete merged.recurringTemplateId;
          return merged;
        });
        return {
          ...prev,
          transactions: nextTxs,
          ...reconcileSchedules(prev.subscriptions, prev.recurringTemplates, nextTxs, effectiveToday),
        };
      });
      pushToast(t('toastTxUpdated', 'Transaction updated.'));
    },
    [effectiveToday, pushToast, t]
  );

  const deleteTransactions = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const capturedMode = activeModeRef.current;
      const idSet = new Set(ids);
      let removed: Transaction[] = [];
      setDataset((prev) => {
        removed = prev.transactions.filter((item) => idSet.has(item.id));
        const nextTxs = prev.transactions.filter((item) => !idSet.has(item.id));
        return {
          ...prev,
          transactions: nextTxs,
          ...reconcileSchedules(prev.subscriptions, prev.recurringTemplates, nextTxs, effectiveToday),
        };
      });
      pushToast(
        `${ids.length} ${t('toastTxDeletedSuffix', 'deleted.')}`,
        'warning',
        () => {
          // Strict mode isolation: never undo into a different dataset after switching modes
          if (activeModeRef.current !== capturedMode) {
            pushToast(t('toastUndoWrongMode', 'Switch back to the original workspace to undo this deletion.'), 'warning');
            return;
          }
          setDataset((prev) => {
            const nextTxs = [...removed, ...prev.transactions];
            return {
              ...prev,
              transactions: nextTxs,
              ...reconcileSchedules(prev.subscriptions, prev.recurringTemplates, nextTxs, effectiveToday),
            };
          });
          pushToast(t('toastUndoDone', 'Deletion undone.'), 'info');
        }
      );
    },
    [effectiveToday, pushToast, t]
  );

  const duplicateTransaction = useCallback(
    (id: string) => {
      const target = dataset.transactions.find((item) => item.id === id);
      if (!target) return;
      const now = new Date().toISOString();
      const copy: Transaction = {
        ...target,
        id: uid('tx'),
        occurrenceId: undefined,
        subscriptionId: undefined,
        recurringTemplateId: undefined,
        date: effectiveToday,
        createdAt: now,
        updatedAt: now,
      };
      setDataset((prev) => ({
        ...prev,
        transactions: [copy, ...prev.transactions],
      }));
      pushToast(t('toastTxDuplicated', 'Transaction duplicated for today.'));
    },
    [dataset.transactions, effectiveToday, pushToast, t]
  );

  const importTransactionsBatch = useCallback(
    (txs: Array<Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>>) => {
      if (txs.length === 0) return;
      const mode = activeModeRef.current;
      const now = new Date().toISOString();
      const newTxs: Transaction[] = txs.map((item) => ({
        ...item,
        id: uid('imp'),
        createdAt: now,
        updatedAt: now,
      }));
      const newIds = newTxs.map((item) => item.id);
      setDataset((prev) => ({
        ...prev,
        transactions: [...newTxs, ...prev.transactions],
      }));
      setPreferences((prev) => ({
        ...prev,
        hasClearedPersonalData: mode === 'personal' ? false : prev.hasClearedPersonalData,
        hasClearedDemoData: mode === 'demo' ? false : prev.hasClearedDemoData,
        lastImportPersonalIds: mode === 'personal' ? newIds : prev.lastImportPersonalIds,
        lastImportDemoIds: mode === 'demo' ? newIds : prev.lastImportDemoIds,
        lastImportTransactionIds: mode === 'personal' ? newIds : prev.lastImportTransactionIds,
        onboardingDismissed: true,
      }));
      pushToast(`${t('toastImportedPrefix', 'Imported')} ${newTxs.length} ${t('nav_transactions').toLowerCase()}.`);
    },
    [pushToast, t]
  );

  const undoLastCsvImport = useCallback(() => {
    const mode = activeModeRef.current;
    const ids = mode === 'demo' ? preferences.lastImportDemoIds : preferences.lastImportPersonalIds;
    if (!ids.length) return;
    const idSet = new Set(ids);
    setDataset((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((item) => !idSet.has(item.id)),
    }));
    setPreferences((prev) => ({
      ...prev,
      lastImportPersonalIds: mode === 'personal' ? [] : prev.lastImportPersonalIds,
      lastImportDemoIds: mode === 'demo' ? [] : prev.lastImportDemoIds,
      lastImportTransactionIds: mode === 'personal' ? [] : prev.lastImportTransactionIds,
    }));
    pushToast(`${t('toastRemovedPrefix', 'Removed')} ${ids.length} ${t('toastImportRemovedSuffix', 'imported transactions.')}`, 'info');
  }, [preferences.lastImportDemoIds, preferences.lastImportPersonalIds, pushToast, t]);

  // Subscriptions
  const addSubscription = useCallback(
    (subInput: Omit<Subscription, 'id' | 'createdAt' | 'updatedAt' | 'priceHistory'>) => {
      const mode = activeModeRef.current;
      const now = new Date().toISOString();
      const firstDueDate = subInput.firstDueDate || subInput.nextRenewalDate || subInput.startDate;
      const sub: Subscription = {
        ...subInput,
        firstDueDate,
        nextRenewalDate: firstDueDate,
        id: uid('sub'),
        priceHistory: [],
        createdAt: now,
        updatedAt: now,
      };
      setDataset((prev) => ({
        ...prev,
        subscriptions: [sub, ...prev.subscriptions],
      }));
      setPreferences((prev) => ({
        ...prev,
        hasClearedPersonalData: mode === 'personal' ? false : prev.hasClearedPersonalData,
        hasClearedDemoData: mode === 'demo' ? false : prev.hasClearedDemoData,
        onboardingDismissed: true,
      }));
      pushToast(`${t('toastSubAdded', 'Subscription added')}: ${sub.name}`);
    },
    [pushToast, t]
  );

  const updateSubscription = useCallback(
    (id: string, patch: Partial<Subscription>) => {
      const now = new Date().toISOString();
      setDataset((prev) => {
        const nextSubs = prev.subscriptions.map((s) => {
          if (s.id !== id) return s;
          const priceChanged =
            patch.amountMinor !== undefined && patch.amountMinor !== s.amountMinor;
          const priceHistory = priceChanged
            ? [
                ...s.priceHistory,
                { date: effectiveToday, oldAmountMinor: s.amountMinor, newAmountMinor: patch.amountMinor! },
              ]
            : s.priceHistory;
          const updated: Subscription = { ...s, ...patch, priceHistory, updatedAt: now };
          updated.nextRenewalDate = getNextUnpaidSubscriptionDate(updated, prev.transactions, effectiveToday);
          return updated;
        });
        return { ...prev, subscriptions: nextSubs };
      });
      pushToast(t('toastSubUpdated', 'Subscription updated.'));
    },
    [effectiveToday, pushToast, t]
  );

  const deleteSubscription = useCallback(
    (id: string) => {
      setDataset((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.filter((s) => s.id !== id),
      }));
      pushToast(t('toastSubRemoved', 'Subscription removed. Payment history preserved.'), 'info');
    },
    [pushToast, t]
  );

  const toggleSubscriptionStatus = useCallback(
    (id: string) => {
      setDataset((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) => {
          if (s.id !== id) return s;
          const nextStatus: 'active' | 'paused' = s.status === 'active' ? 'paused' : 'active';
          const prevHistory = Array.isArray(s.statusHistory) ? s.statusHistory : [];
          // Record effective-dated pause/resume transition so resuming never creates artificial overdue debt
          const nextHistory = [
            ...prevHistory.filter((h) => h.effectiveDate !== effectiveToday),
            { status: nextStatus, effectiveDate: effectiveToday },
          ].sort((a, b) => compareLocalDates(a.effectiveDate, b.effectiveDate));
          const updated: Subscription = {
            ...s,
            status: nextStatus,
            statusHistory: nextHistory,
            updatedAt: new Date().toISOString(),
          };
          updated.nextRenewalDate = getNextUnpaidSubscriptionDate(updated, prev.transactions, effectiveToday);
          return updated;
        }),
      }));
      pushToast(t('toastSubStatusUpdated', 'Subscription status updated.'));
    },
    [effectiveToday, pushToast, t]
  );

  // Mark Paid targets a SPECIFIC due occurrence independent of dashboard selectedMonthKey
  const markSubscriptionPaid = useCallback(
    (id: string, targetDueDateOrMonthKey?: string, paidDate?: string): boolean => {
      const sub = dataset.subscriptions.find((s) => s.id === id);
      if (!sub) return false;
      const nextUnpaid = getNextUnpaidSubscriptionDate(sub, dataset.transactions, effectiveToday);
      const targetMonth = resolveMonthKey(targetDueDateOrMonthKey, getMonthKey(nextUnpaid));
      const occId = buildOccurrenceId('subscription', sub.id, targetMonth);
      // Prevent duplicate payments across ANY month using canonical occurrenceId (expense-only!)
      if (dataset.transactions.some((item) => item.type === 'expense' && item.occurrenceId === occId)) {
        pushToast(t('toastAlreadyPaid', 'This occurrence is already recorded as paid.'), 'info');
        return false;
      }
      const now = new Date().toISOString();
      const txDate = paidDate && isValidLocalDate(paidDate) ? paidDate : effectiveToday;
      const tx: Transaction = {
        id: uid('tx'),
        type: 'expense',
        amountMinor: sub.amountMinor,
        date: txDate,
        category: sub.category,
        note: sub.name,
        paymentMethod: sub.paymentMethod,
        subscriptionId: sub.id,
        occurrenceId: occId,
        createdAt: now,
        updatedAt: now,
      };
      setDataset((prev) => {
        const nextTxs = [tx, ...prev.transactions];
        return {
          ...prev,
          transactions: nextTxs,
          subscriptions: prev.subscriptions.map((s) =>
            s.id === id
              ? { ...s, nextRenewalDate: getNextUnpaidSubscriptionDate(s, nextTxs, effectiveToday), updatedAt: now }
              : s
          ),
        };
      });
      pushToast(`${t('status_paid')}: ${sub.name} (${targetMonth})`);
      return true;
    },
    [dataset.subscriptions, dataset.transactions, effectiveToday, pushToast, t]
  );

  const addRecurringTemplate = useCallback(
    (tpl: Omit<RecurringTemplate, 'id' | 'createdAt'>) => {
      const firstDueDate = tpl.firstDueDate || tpl.nextDueDate || tpl.startDate;
      const item: RecurringTemplate = {
        ...tpl,
        firstDueDate,
        nextDueDate: firstDueDate,
        id: uid('rec'),
        createdAt: new Date().toISOString(),
      };
      setDataset((prev) => ({ ...prev, recurringTemplates: [item, ...prev.recurringTemplates] }));
      pushToast(`${t('toastRecurringAdded', 'Recurring bill added')}: ${item.name}`);
    },
    [pushToast, t]
  );

  const markRecurringPaid = useCallback(
    (id: string, targetDueDateOrMonthKey?: string, paidDate?: string): boolean => {
      const rec = dataset.recurringTemplates.find((r) => r.id === id);
      if (!rec) return false;
      const nextUnpaid = getNextUnpaidRecurringDate(rec, dataset.transactions, effectiveToday);
      const targetMonth = resolveMonthKey(targetDueDateOrMonthKey, getMonthKey(nextUnpaid));
      const occId = buildOccurrenceId('recurring', rec.id, targetMonth);
      if (dataset.transactions.some((item) => item.type === 'expense' && item.occurrenceId === occId)) {
        pushToast(t('toastAlreadyPaid', 'This bill is already marked paid.'), 'info');
        return false;
      }
      const now = new Date().toISOString();
      const tx: Transaction = {
        id: uid('tx'),
        type: rec.type,
        amountMinor: rec.amountMinor,
        date: paidDate && isValidLocalDate(paidDate) ? paidDate : effectiveToday,
        category: rec.category,
        note: rec.name,
        paymentMethod: rec.paymentMethod,
        recurringTemplateId: rec.id,
        occurrenceId: occId,
        createdAt: now,
        updatedAt: now,
      };
      setDataset((prev) => {
        const nextTxs = [tx, ...prev.transactions];
        return {
          ...prev,
          transactions: nextTxs,
          recurringTemplates: prev.recurringTemplates.map((r) =>
            r.id === id ? { ...r, nextDueDate: getNextUnpaidRecurringDate(r, nextTxs, effectiveToday) } : r
          ),
        };
      });
      pushToast(`${t('status_paid')}: ${rec.name} (${targetMonth})`);
      return true;
    },
    [dataset.recurringTemplates, dataset.transactions, effectiveToday, pushToast, t]
  );

  const deleteRecurringTemplate = useCallback(
    (id: string) => {
      setDataset((prev) => ({
        ...prev,
        recurringTemplates: prev.recurringTemplates.filter((r) => r.id !== id),
      }));
      pushToast(t('toastRecurringRemoved', 'Recurring bill removed.'), 'info');
    },
    [pushToast, t]
  );

  // Budgets
  const setOverallBudget = useCallback(
    (monthKey: string, amountMinor: number | undefined) => {
      const mode = activeModeRef.current;
      setDataset((prev) => {
        const existing: MonthlyBudgetConfig = prev.budgets[monthKey] || {
          monthKey,
          categoryBudgetsMinor: {},
        };
        return {
          ...prev,
          budgets: {
            ...prev.budgets,
            [monthKey]: {
              ...existing,
              overallBudgetMinor: amountMinor,
            },
          },
        };
      });
      setPreferences((prev) => ({
        ...prev,
        hasClearedPersonalData: mode === 'personal' ? false : prev.hasClearedPersonalData,
        hasClearedDemoData: mode === 'demo' ? false : prev.hasClearedDemoData,
        onboardingDismissed: true,
      }));
      pushToast(t('toastBudgetSaved', 'Monthly budget saved.'));
    },
    [pushToast, t]
  );

  const setCategoryBudget = useCallback(
    (monthKey: string, categoryId: CategoryId, amountMinor: number | undefined) => {
      setDataset((prev) => {
        const existing: MonthlyBudgetConfig = prev.budgets[monthKey] || {
          monthKey,
          categoryBudgetsMinor: {},
        };
        return {
          ...prev,
          budgets: {
            ...prev.budgets,
            [monthKey]: {
              ...existing,
              categoryBudgetsMinor: {
                ...existing.categoryBudgetsMinor,
                [categoryId]: amountMinor,
              },
            },
          },
        };
      });
      pushToast(t('toastCatBudgetSaved', 'Category budget updated.'));
    },
    [pushToast, t]
  );

  const copyPreviousMonthBudgets = useCallback(
    (targetMonthKey: string) => {
      const [yStr, mStr] = targetMonthKey.split('-');
      const total = Number(yStr) * 12 + (Number(mStr) - 1) - 1;
      const prevKey = `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
      const prevCfg = dataset.budgets[prevKey];
      if (!prevCfg) {
        pushToast(t('toastNoPrevBudget', 'No budget found for the previous month.'), 'warning');
        return;
      }
      setDataset((prev) => ({
        ...prev,
        budgets: {
          ...prev.budgets,
          [targetMonthKey]: {
            monthKey: targetMonthKey,
            overallBudgetMinor: prevCfg.overallBudgetMinor,
            categoryBudgetsMinor: { ...prevCfg.categoryBudgetsMinor },
          },
        },
      }));
      pushToast(`${t('toastCopiedBudgets', 'Copied budgets from')} ${prevKey}.`);
    },
    [dataset.budgets, pushToast, t]
  );

  // Savings Goals
  const addSavingsGoal = useCallback(
    (goalInput: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt' | 'monthlyPaidReserves'>) => {
      const now = new Date().toISOString();
      const goal: SavingsGoal = {
        ...goalInput,
        id: uid('goal'),
        monthlyPaidReserves: {},
        createdAt: now,
        updatedAt: now,
      };
      setDataset((prev) => ({ ...prev, savingsGoals: [goal, ...prev.savingsGoals] }));
      pushToast(`${t('toastGoalCreated', 'Savings goal created')}: ${goal.name}`);
    },
    [pushToast, t]
  );

  const updateSavingsGoal = useCallback(
    (id: string, patch: Partial<SavingsGoal>) => {
      setDataset((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) =>
          g.id === id ? { ...g, ...patch, updatedAt: new Date().toISOString() } : g
        ),
      }));
      pushToast(t('toastGoalUpdated', 'Savings goal updated.'));
    },
    [pushToast, t]
  );

  const deleteSavingsGoal = useCallback(
    (id: string) => {
      setDataset((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.filter((g) => g.id !== id),
      }));
      pushToast(t('toastGoalDeleted', 'Savings goal deleted.'), 'info');
    },
    [pushToast, t]
  );

  const adjustGoalBalance = useCallback(
    (id: string, deltaMinor: number, markMonthlyReserve = false) => {
      setDataset((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) => {
          if (g.id !== id) return g;
          const nextSaved = Math.max(0, g.currentSavedMinor + deltaMinor);
          const monthlyPaidReserves = { ...g.monthlyPaidReserves };
          if (markMonthlyReserve && deltaMinor > 0) {
            monthlyPaidReserves[selectedMonthKey] =
              (monthlyPaidReserves[selectedMonthKey] || 0) + deltaMinor;
          }
          const completed = g.currentSavedMinor < g.targetAmountMinor && nextSaved >= g.targetAmountMinor;
          if (completed) {
            pushToast(`${t('toastGoalMilestone', 'Milestone reached')}: ${g.name}`, 'success');
          }
          return {
            ...g,
            currentSavedMinor: nextSaved,
            monthlyPaidReserves,
            updatedAt: new Date().toISOString(),
          };
        }),
      }));
    },
    [selectedMonthKey, pushToast, t]
  );

  // Planned purchases
  const addPlannedPurchase = useCallback(
    (pp: Omit<PlannedPurchase, 'id' | 'createdAt'>) => {
      const item: PlannedPurchase = { ...pp, id: uid('plan'), createdAt: new Date().toISOString() };
      setDataset((prev) => ({ ...prev, plannedPurchases: [item, ...prev.plannedPurchases] }));
      pushToast(`${t('toastPlannedSaved', 'Planned purchase saved')}: ${item.name}`);
    },
    [pushToast, t]
  );

  const deletePlannedPurchase = useCallback(
    (id: string) => {
      setDataset((prev) => ({
        ...prev,
        plannedPurchases: prev.plannedPurchases.filter((p) => p.id !== id),
      }));
      pushToast(t('toastPlannedRemoved', 'Planned purchase removed.'), 'info');
    },
    [pushToast, t]
  );

  const convertPlannedToTransaction = useCallback(
    (id: string) => {
      const item = dataset.plannedPurchases.find((p) => p.id === id);
      if (!item) return;
      addTransaction({
        type: 'expense',
        amountMinor: item.amountMinor,
        date: effectiveToday,
        category: item.category,
        note: item.name,
        paymentMethod: item.paymentMethod,
      });
      setDataset((prev) => ({
        ...prev,
        plannedPurchases: prev.plannedPurchases.filter((p) => p.id !== id),
      }));
    },
    [dataset.plannedPurchases, addTransaction, effectiveToday]
  );

  // Custom categories
  const addCustomCategory = useCallback(
    (cat: Omit<CustomCategory, 'id'>) => {
      const newCat: CustomCategory = {
        ...cat,
        id: cat.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + uid('c').slice(-4),
      };
      setDataset((prev) => ({ ...prev, customCategories: [...prev.customCategories, newCat] }));
      pushToast(`${t('toastCategoryAdded', 'Category added')}: ${newCat.label}`);
    },
    [pushToast, t]
  );

  const deleteCustomCategory = useCallback(
    (id: string) => {
      setDataset((prev) => ({
        ...prev,
        customCategories: prev.customCategories.filter((c) => c.id !== id),
      }));
      pushToast(t('toastCategoryDeleted', 'Custom category deleted.'), 'info');
    },
    [pushToast, t]
  );

  // Notifications
  const markAllNotificationsRead = useCallback(() => {
    setDataset((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, []);

  const markNotificationRead = useCallback((id: string) => {
    setDataset((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  }, []);

  const toggleNotificationRead = useCallback((id: string) => {
    setDataset((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: !n.read } : n)),
    }));
  }, []);

  const dismissNotification = useCallback(
    (id: string) => {
      const capturedMode = activeModeRef.current;
      let removed: AppNotification | undefined;
      setDataset((prev) => {
        removed = prev.notifications.find((n) => n.id === id);
        const dismissedSet = new Set(prev.dismissedNotificationIds || []);
        dismissedSet.add(id);
        return {
          ...prev,
          notifications: prev.notifications.filter((n) => n.id !== id),
          dismissedNotificationIds: Array.from(dismissedSet),
        };
      });
      if (removed) {
        pushToast(t('notif_dismissed', 'Notification dismissed.'), 'info', () => {
          if (activeModeRef.current !== capturedMode || !removed) return;
          const restored = removed;
          setDataset((prev) => ({
            ...prev,
            notifications: [restored, ...prev.notifications.filter((n) => n.id !== restored.id)],
            dismissedNotificationIds: (prev.dismissedNotificationIds || []).filter((d) => d !== restored.id),
          }));
        });
      }
    },
    [pushToast, t]
  );

  const clearNotifications = useCallback(() => {
    const capturedMode = activeModeRef.current;
    let snapshotNotifs: AppNotification[] = [];
    let prevDismissed: string[] = [];
    setDataset((prev) => {
      snapshotNotifs = prev.notifications;
      prevDismissed = prev.dismissedNotificationIds || [];
      const nextDismissed = new Set(prevDismissed);
      for (const n of prev.notifications) nextDismissed.add(n.id);
      return {
        ...prev,
        notifications: [],
        dismissedNotificationIds: Array.from(nextDismissed),
      };
    });
    if (snapshotNotifs.length > 0) {
      pushToast(t('notif_cleared', 'Notifications cleared.'), 'info', () => {
        if (activeModeRef.current !== capturedMode) return;
        setDataset((prev) => ({
          ...prev,
          notifications: snapshotNotifs,
          dismissedNotificationIds: prevDismissed,
        }));
      });
    }
  }, [pushToast, t]);

  const showWelcome = ready && !enteredWorkspace;

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      initError,
      retryInit,
      isDemoMode,
      dataset,
      preferences,
      systemReducedMotion,
      effectiveReducedMotion,
      effectiveGlassTransparency,
      effectiveGlassControls,
      effectiveAnimationRate,
      effectiveOpticsMode,
      isDarkTheme,
      effectiveToday,
      selectedMonthKey,
      activePage,
      snapshot,
      reminderGroups,
      rollingReminders,
      healthScore,
      insights,
      lastImportCount,
      toasts: currentToast ? [currentToast] : [],
      currentToast,
      queuedToastCount,
      txModalOpen,
      txModalInitial,
      simulatorOpen,
      searchOpen,
      notificationsOpen,
      shortcutsOpen,
      moreMenuOpen,
      csvModalOpen,
      showWelcome,
      storageError,
      introActive,
      tourOpen,
      tourStep,
      exploredTourIds,
      categoryFilterJump,
      canGoBack: navStack.length > 0,
      navBackDepth: navStack.length,
      restoredViewState,
      setActivePage,
      goBack,
      setSelectedMonthKey,
      openAddTransaction,
      closeTransactionModal,
      setSimulatorOpen,
      setSearchOpen,
      setNotificationsOpen,
      setShortcutsOpen,
      setMoreMenuOpen,
      setCsvModalOpen,
      dismissToast,
      pushToast,
      t,
      locale,
      fmtMoney,
      updatePreferences,
      setSimulatedToday,
      togglePrivacyMode,
      enterDemoMode,
      exitDemoMode,
      enterPersonalWorkspace,
      reloadDemoSamples,
      clearAllData,
      restoreDataset,
      completeIntro,
      replayIntro,
      startGuidedTour,
      setTourStep,
      markTourStepExplored,
      resetTourExplored,
      exitGuidedTour,
      addTransaction,
      updateTransaction,
      deleteTransactions,
      duplicateTransaction,
      importTransactionsBatch,
      undoLastCsvImport,
      addSubscription,
      updateSubscription,
      deleteSubscription,
      toggleSubscriptionStatus,
      markSubscriptionPaid,
      addRecurringTemplate,
      markRecurringPaid,
      deleteRecurringTemplate,
      setOverallBudget,
      setCategoryBudget,
      copyPreviousMonthBudgets,
      addSavingsGoal,
      updateSavingsGoal,
      deleteSavingsGoal,
      adjustGoalBalance,
      addPlannedPurchase,
      deletePlannedPurchase,
      convertPlannedToTransaction,
      addCustomCategory,
      deleteCustomCategory,
      markAllNotificationsRead,
      markNotificationRead,
      toggleNotificationRead,
      dismissNotification,
      clearNotifications,
    }),
    [
      ready,
      initError,
      retryInit,
      isDemoMode,
      dataset,
      preferences,
      systemReducedMotion,
      effectiveReducedMotion,
      effectiveGlassTransparency,
      effectiveGlassControls,
      effectiveAnimationRate,
      effectiveOpticsMode,
      isDarkTheme,
      effectiveToday,
      selectedMonthKey,
      activePage,
      snapshot,
      reminderGroups,
      rollingReminders,
      healthScore,
      insights,
      lastImportCount,
      currentToast,
      queuedToastCount,
      txModalOpen,
      txModalInitial,
      simulatorOpen,
      searchOpen,
      notificationsOpen,
      shortcutsOpen,
      moreMenuOpen,
      csvModalOpen,
      showWelcome,
      storageError,
      introActive,
      tourOpen,
      tourStep,
      exploredTourIds,
      categoryFilterJump,
      navStack.length,
      restoredViewState,
      setActivePage,
      goBack,
      setSelectedMonthKey,
      openAddTransaction,
      closeTransactionModal,
      setSimulatorOpen,
      setSearchOpen,
      setNotificationsOpen,
      setShortcutsOpen,
      setMoreMenuOpen,
      setCsvModalOpen,
      dismissToast,
      pushToast,
      t,
      locale,
      fmtMoney,
      updatePreferences,
      setSimulatedToday,
      togglePrivacyMode,
      enterDemoMode,
      exitDemoMode,
      enterPersonalWorkspace,
      reloadDemoSamples,
      clearAllData,
      restoreDataset,
      completeIntro,
      replayIntro,
      startGuidedTour,
      setTourStep,
      markTourStepExplored,
      resetTourExplored,
      exitGuidedTour,
      addTransaction,
      updateTransaction,
      deleteTransactions,
      duplicateTransaction,
      importTransactionsBatch,
      undoLastCsvImport,
      addSubscription,
      updateSubscription,
      deleteSubscription,
      toggleSubscriptionStatus,
      markSubscriptionPaid,
      addRecurringTemplate,
      markRecurringPaid,
      deleteRecurringTemplate,
      setOverallBudget,
      setCategoryBudget,
      copyPreviousMonthBudgets,
      addSavingsGoal,
      updateSavingsGoal,
      deleteSavingsGoal,
      adjustGoalBalance,
      addPlannedPurchase,
      deletePlannedPurchase,
      convertPlannedToTransaction,
      addCustomCategory,
      deleteCustomCategory,
      markAllNotificationsRead,
      markNotificationRead,
      toggleNotificationRead,
      dismissNotification,
      clearNotifications,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
