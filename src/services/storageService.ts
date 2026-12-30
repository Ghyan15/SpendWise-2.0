import { AppPreferences, FinancialDataset } from '../types/finance';
import { enforceStartupPrivacy, sanitizePreferencesForStorage } from '../utils/privacyPolicy';
import {
  DEFAULT_GLASS_CONFIG,
  DEFAULT_GLASS_PRESET,
  normalizeGlassConfig,
  normalizeGlassPreset,
} from '../utils/glassMaterial';
import { normalizeSidebarMode } from '../utils/navSync';

const DB_NAME = 'spendwise_db_v1';
const DB_VERSION = 1;
const STORE_DATASETS = 'datasets';
const STORE_PREFS = 'preferences';

const PERSONAL_KEY = 'personal';
const DEMO_KEY = 'demo';
const PREFS_KEY = 'app_prefs';

const LS_FALLBACK_PREFIX = 'spendwise_fb_';

export const DEFAULT_PREFERENCES: AppPreferences = {
  language: 'en',
  currency: 'INR',
  theme: 'system',
  highContrast: false,
  reducedTransparency: false,
  reducedMotion: false,
  colorBlindFriendly: false,
  textSize: 'normal',
  increasedSpacing: false,
  readingFont: false,
  privacyMode: true,
  sidebarCollapsed: false,
  sidebarMode: 'auto',
  dashboardCards: {
    summaryGrid: true,
    warnings: true,
    upcomingRenewals: true,
    healthScore: true,
    insights: true,
    categoryChart: true,
    trendChart: true,
    budgetProgress: true,
    recentTransactions: true,
    savingsGoals: true,
  },
  hasClearedData: false,
  hasClearedPersonalData: false,
  hasClearedDemoData: false,
  lastImportTransactionIds: [],
  lastImportPersonalIds: [],
  lastImportDemoIds: [],
  onboardingDismissed: false,
  glassTransparency: DEFAULT_GLASS_CONFIG.transparency,
  glassPreset: DEFAULT_GLASS_PRESET,
  glassBlur: DEFAULT_GLASS_CONFIG.blur,
  glassReflection: DEFAULT_GLASS_CONFIG.reflection,
  glassRefraction: DEFAULT_GLASS_CONFIG.refraction,
  glassDepth: DEFAULT_GLASS_CONFIG.depth,
  glassMagnification: DEFAULT_GLASS_CONFIG.magnification,
  glassMotion: DEFAULT_GLASS_CONFIG.motion,
  glassAnimationRate: 'auto',
  glassOpticsMode: 'adaptive',
  lightweightEffects: false,
};

export function createEmptyDataset(): FinancialDataset {
  return {
    schemaVersion: 1,
    transactions: [],
    subscriptions: [],
    recurringTemplates: [],
    budgets: {},
    savingsGoals: [],
    plannedPurchases: [],
    customCategories: [],
    notifications: [],
    dismissedNotificationIds: [],
    updatedAt: new Date().toISOString(),
  };
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_DATASETS)) {
          db.createObjectStore(STORE_DATASETS);
        }
        if (!db.objectStoreNames.contains(STORE_PREFS)) {
          db.createObjectStore(STORE_PREFS);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function safeLsGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(LS_FALLBACK_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

type StorageErrorListener = (failed: boolean) => void;
const storageErrorListeners = new Set<StorageErrorListener>();
let lastStorageError = false;

export function subscribeStorageError(listener: StorageErrorListener): () => void {
  storageErrorListeners.add(listener);
  listener(lastStorageError);
  return () => {
    storageErrorListeners.delete(listener);
  };
}

function reportStorageStatus(failed: boolean) {
  if (lastStorageError === failed) return;
  lastStorageError = failed;
  for (const listener of storageErrorListeners) {
    listener(failed);
  }
}

function safeLsSet(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(LS_FALLBACK_PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function safeLsDelete(key: string): void {
  try {
    localStorage.removeItem(LS_FALLBACK_PREFIX + key);
  } catch {
    // ignore
  }
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openDatabase();
  if (!db) return safeLsGet<T>(`${storeName}_${key}`);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => {
        resolve((req.result as T) ?? safeLsGet<T>(`${storeName}_${key}`));
      };
      req.onerror = () => resolve(safeLsGet<T>(`${storeName}_${key}`));
    } catch {
      resolve(safeLsGet<T>(`${storeName}_${key}`));
    }
  });
}

async function idbSet<T>(
  storeName: string,
  key: string,
  value: T,
  skipLsFallback = false
): Promise<boolean> {
  const lsOk = skipLsFallback ? true : safeLsSet(`${storeName}_${key}`, value);
  const db = await openDatabase();
  if (!db) {
    reportStorageStatus(!lsOk);
    return lsOk;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => {
        reportStorageStatus(false);
        resolve(true);
      };
      tx.onerror = () => {
        reportStorageStatus(!lsOk);
        resolve(lsOk);
      };
      tx.onabort = () => {
        reportStorageStatus(!lsOk);
        resolve(lsOk);
      };
    } catch {
      reportStorageStatus(!lsOk);
      resolve(lsOk);
    }
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  safeLsDelete(`${storeName}_${key}`);
  const db = await openDatabase();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadDataset(mode: 'personal' | 'demo'): Promise<FinancialDataset | null> {
  const key = mode === 'demo' ? DEMO_KEY : PERSONAL_KEY;
  const loaded = await idbGet<FinancialDataset>(STORE_DATASETS, key);
  if (!loaded || typeof loaded !== 'object' || !Array.isArray(loaded.transactions)) {
    return null;
  }
  return {
    ...createEmptyDataset(),
    ...loaded,
    transactions: Array.isArray(loaded.transactions) ? loaded.transactions : [],
    subscriptions: Array.isArray(loaded.subscriptions) ? loaded.subscriptions : [],
    recurringTemplates: Array.isArray(loaded.recurringTemplates) ? loaded.recurringTemplates : [],
    budgets: loaded.budgets && typeof loaded.budgets === 'object' ? loaded.budgets : {},
    savingsGoals: Array.isArray(loaded.savingsGoals) ? loaded.savingsGoals : [],
    plannedPurchases: Array.isArray(loaded.plannedPurchases) ? loaded.plannedPurchases : [],
    customCategories: Array.isArray(loaded.customCategories) ? loaded.customCategories : [],
    notifications: Array.isArray(loaded.notifications) ? loaded.notifications : [],
    dismissedNotificationIds: Array.isArray(loaded.dismissedNotificationIds)
      ? loaded.dismissedNotificationIds.filter((id): id is string => typeof id === 'string')
      : [],
  };
}

// Serialized per-mode write queues prevent stale async writes from overwriting cleared/switched datasets
const writeChains: Record<'personal' | 'demo', Promise<void>> = {
  personal: Promise.resolve(),
  demo: Promise.resolve(),
};

export async function saveDataset(mode: 'personal' | 'demo', dataset: FinancialDataset): Promise<boolean> {
  const key = mode === 'demo' ? DEMO_KEY : PERSONAL_KEY;
  const payload = { ...dataset, updatedAt: new Date().toISOString() };
  let persisted = false;
  const nextWrite = writeChains[mode].then(async () => {
    persisted = await idbSet(STORE_DATASETS, key, payload);
  });
  writeChains[mode] = nextWrite.catch(() => {});
  await nextWrite;
  return persisted;
}

export async function clearDatasetStorage(mode: 'personal' | 'demo'): Promise<void> {
  const key = mode === 'demo' ? DEMO_KEY : PERSONAL_KEY;
  const nextWrite = writeChains[mode].then(() => idbDelete(STORE_DATASETS, key));
  writeChains[mode] = nextWrite.catch(() => {});
  return nextWrite;
}

export async function loadPreferences(): Promise<AppPreferences> {
  const saved =
    (await idbGet<Partial<AppPreferences>>(STORE_PREFS, PREFS_KEY)) ??
    safeLsGet<Partial<AppPreferences>>(PREFS_KEY);
  if (!saved || typeof saved !== 'object') return enforceStartupPrivacy(DEFAULT_PREFERENCES);
  const normGlass = normalizeGlassConfig({
    transparency: saved.glassTransparency,
    blur: saved.glassBlur,
    reflection: saved.glassReflection,
    refraction: saved.glassRefraction,
    depth: saved.glassDepth,
    magnification: saved.glassMagnification,
    motion: saved.glassMotion,
  });
  return enforceStartupPrivacy({
    ...DEFAULT_PREFERENCES,
    ...saved,
    sidebarMode: normalizeSidebarMode(saved.sidebarMode, Boolean(saved.sidebarCollapsed)),
    hasClearedPersonalData:
      typeof saved.hasClearedPersonalData === 'boolean'
        ? saved.hasClearedPersonalData
        : Boolean(saved.hasClearedData),
    hasClearedDemoData:
      typeof saved.hasClearedDemoData === 'boolean' ? saved.hasClearedDemoData : false,
    lastImportPersonalIds: Array.isArray(saved.lastImportPersonalIds)
      ? saved.lastImportPersonalIds
      : Array.isArray(saved.lastImportTransactionIds)
      ? saved.lastImportTransactionIds
      : [],
    lastImportDemoIds: Array.isArray(saved.lastImportDemoIds) ? saved.lastImportDemoIds : [],
    glassTransparency: normGlass.transparency,
    glassPreset: normalizeGlassPreset(saved.glassPreset),
    glassBlur: normGlass.blur,
    glassReflection: normGlass.reflection,
    glassRefraction: normGlass.refraction,
    glassDepth: normGlass.depth,
    glassMagnification: normGlass.magnification,
    glassMotion: normGlass.motion,
    glassAnimationRate:
      saved.glassAnimationRate === 'auto' ||
      saved.glassAnimationRate === 'standard' ||
      saved.glassAnimationRate === 'high'
        ? saved.glassAnimationRate
        : DEFAULT_PREFERENCES.glassAnimationRate,
    glassOpticsMode:
      saved.glassOpticsMode === 'adaptive' ||
      saved.glassOpticsMode === 'enhanced' ||
      saved.glassOpticsMode === 'standard' ||
      saved.glassOpticsMode === 'lightweight'
        ? saved.glassOpticsMode
        : DEFAULT_PREFERENCES.glassOpticsMode,
    lightweightEffects:
      typeof saved.lightweightEffects === 'boolean'
        ? saved.lightweightEffects
        : DEFAULT_PREFERENCES.lightweightEffects,
    userName:
      typeof saved.userName === 'string' && saved.userName.trim()
        ? saved.userName.trim().slice(0, 48)
        : undefined,
    introCompleted:
      typeof saved.introCompleted === 'boolean'
        ? saved.introCompleted
        : Boolean(saved.onboardingDismissed),
    dashboardCards: {
      ...DEFAULT_PREFERENCES.dashboardCards,
      ...(saved.dashboardCards || {}),
    },
  });
}

export async function savePreferences(prefs: AppPreferences): Promise<void> {
  const safePrefs = sanitizePreferencesForStorage(prefs);
  const lsOk = safeLsSet(PREFS_KEY, safePrefs);
  const dbOk = await idbSet(STORE_PREFS, PREFS_KEY, safePrefs, true);
  if (!dbOk && !lsOk) {
    reportStorageStatus(true);
  }
}

export async function loadDemoModeFlag(): Promise<boolean> {
  const val = await idbGet<boolean>(STORE_PREFS, 'is_demo_mode');
  return val === true;
}

export async function saveDemoModeFlag(isDemo: boolean): Promise<void> {
  await idbSet(STORE_PREFS, 'is_demo_mode', isDemo);
}
