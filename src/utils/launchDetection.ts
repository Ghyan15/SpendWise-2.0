export type LaunchNavigationType = 'navigate' | 'reload' | 'back_forward' | 'prerender' | 'unknown';

export interface LaunchDetectionEnv {
  hasSessionMarker: boolean;
  navigationType: LaunchNavigationType;
  isBfcacheRestore?: boolean;
  isAutostartParam?: boolean;
}

export interface LaunchDecision {
  shouldPlayIntro: boolean;
  reason: 'fresh_launch' | 'autostart' | 'existing_session' | 'reload' | 'bfcache';
}

/**
 * Pure session-aware launch classifier.
 * Plays the cinematic intro ONLY on a fresh browsing launch / fresh tab
 * (never on reload, hard reload, bfcache restore, or existing session).
 */
export function evaluateLaunchIntro(env: LaunchDetectionEnv): LaunchDecision {
  if (env.isAutostartParam) {
    return { shouldPlayIntro: false, reason: 'autostart' };
  }
  if (env.isBfcacheRestore || env.navigationType === 'back_forward') {
    return { shouldPlayIntro: false, reason: 'bfcache' };
  }
  if (env.navigationType === 'reload') {
    return { shouldPlayIntro: false, reason: 'reload' };
  }
  if (env.hasSessionMarker) {
    return { shouldPlayIntro: false, reason: 'existing_session' };
  }
  return { shouldPlayIntro: true, reason: 'fresh_launch' };
}

export function detectNavigationType(): LaunchNavigationType {
  if (typeof window === 'undefined') return 'unknown';
  try {
    const entries = window.performance?.getEntriesByType?.('navigation') as
      | PerformanceNavigationTiming[]
      | undefined;
    if (entries && entries.length > 0 && entries[0]?.type) {
      const t = entries[0].type;
      if (t === 'navigate' || t === 'reload' || t === 'back_forward' || t === 'prerender') {
        return t;
      }
    }
    // Legacy fallback (0 = navigate, 1 = reload, 2 = back_forward)
    const legacy = (window.performance as unknown as { navigation?: { type?: number } })?.navigation;
    if (legacy?.type === 1) return 'reload';
    if (legacy?.type === 2) return 'back_forward';
    if (legacy?.type === 0) return 'navigate';
  } catch {
    // ignore restricted performance API
  }
  return 'unknown';
}

export const INTRO_SESSION_MARKER_KEY = 'sw_intro_session_v1';

/**
 * Safely checks whether the current browser tab already saw a session launch.
 * Never depends on localStorage so reopening the app in a fresh tab replays the intro.
 */
export function readIntroSessionMarker(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(INTRO_SESSION_MARKER_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeIntroSessionMarker(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(INTRO_SESSION_MARKER_KEY, '1');
  } catch {
    // gracefully ignore restricted sessionStorage (e.g., private browsing sandbox)
  }
}

let cachedBootDecision: LaunchDecision | null = null;

/**
 * Computes the launch decision once per JS document lifetime so React Strict Mode
 * double-mounts and internal remounts never flip or replay the intro state.
 */
export function getDocumentLaunchDecision(fallbackHasStoredSession: boolean): LaunchDecision {
  if (cachedBootDecision) return cachedBootDecision;
  const isAutostartParam =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';
  const hasSessionMarker = readIntroSessionMarker() || fallbackHasStoredSession;
  const navigationType = detectNavigationType();
  const decision = evaluateLaunchIntro({
    hasSessionMarker,
    navigationType,
    isAutostartParam,
  });
  writeIntroSessionMarker();
  cachedBootDecision = decision;
  return decision;
}

/**
 * Reset helper strictly for unit tests.
 */
export function __resetLaunchDecisionForTest(): void {
  cachedBootDecision = null;
}
