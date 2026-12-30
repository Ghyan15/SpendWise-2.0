/**
 * SpendWise 2.2 — Centralized Motion Design System Tokens & Pure Helpers.
 *
 * Preserves the approved Liquid Glass optical spring physics (handled in glassOpticsPhysics.ts)
 * while unifying every interface transition: micro-interactions, buttons, popovers,
 * page transitions, notifications, modals, sidebars, bottom sheets, and amount updates.
 */

export const MOTION_DURATION = {
  micro: 120,        // 90–160ms
  button: 140,       // 100–160ms
  tooltip: 180,      // 150–220ms
  dropdown: 240,     // 220–320ms
  page: 240,         // 200–320ms
  notification: 320, // 300–420ms
  toast: 260,        // 220–320ms
  modal: 320,        // 300–420ms
  sidebar: 360,      // 320–450ms
  capsule: 380,      // 300–450ms
  sheet: 340,        // 300–420ms
  theme: 380,        // 350–500ms calm crossfade
  amount: 260,       // Subtle value change interpolation only (never on mount)
} as const;

export const MOTION_EASE = {
  standard: 'cubic-bezier(0.22, 1, 0.36, 1)',
  exit: 'cubic-bezier(0.4, 0, 1, 1)',
  gentle: 'cubic-bezier(0.25, 0.8, 0.25, 1)',
  press: 'cubic-bezier(0.2, 0, 0, 1)',
} as const;

export const MOTION_SPRING = {
  popover: { stiffness: 420, damping: 32, mass: 0.9 },
  sheet: { stiffness: 360, damping: 34, mass: 1.0 },
  drawer: { stiffness: 340, damping: 32, mass: 1.0 },
  modal: { stiffness: 380, damping: 30, mass: 0.95 },
} as const;

/**
 * Returns the effective duration in ms, collapsing to 0 when Reduced Motion is active.
 */
export function computeTransitionMs(durationMs: number, reducedMotion: boolean): number {
  if (reducedMotion || !Number.isFinite(durationMs) || durationMs <= 0) return 0;
  return Math.round(durationMs);
}

/**
 * Cubic ease-out used for restrained presentation-only numeric updates.
 */
export function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const inv = 1 - clamped;
  return 1 - inv * inv * inv;
}

/**
 * Computes an intermediate integer minor-unit display value strictly for UI rendering.
 * Always snaps cleanly to exact `toMinor` when progress >= 1.
 */
export function interpolateMinorDisplay(fromMinor: number, toMinor: number, progress: number): number {
  if (!Number.isFinite(fromMinor) || !Number.isFinite(toMinor)) return Math.round(toMinor || 0);
  if (progress >= 1) return toMinor;
  if (progress <= 0) return fromMinor;
  const eased = easeOutCubic(progress);
  return Math.round(fromMinor + (toMinor - fromMinor) * eased);
}

/**
 * Decides whether an <Amount> update should interpolate smoothly.
 * Strictly FALSE on initial mount/tab switch, in Privacy Mode, under Reduced Motion,
 * or when the numeric value did not change.
 */
export function shouldAnimateAmountChange(input: {
  hasMounted: boolean;
  prevMinor: number;
  nextMinor: number;
  privacyMode: boolean;
  reducedMotion: boolean;
}): boolean {
  if (!input.hasMounted) return false;
  if (input.privacyMode || input.reducedMotion) return false;
  if (!Number.isFinite(input.prevMinor) || !Number.isFinite(input.nextMinor)) return false;
  return input.prevMinor !== input.nextMinor;
}

export interface DrawerSwipeSample {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  elapsedMs: number;
  drawerWidth: number;
}

/**
 * Classifies a touch gesture inside the left-anchored mobile side drawer.
 * - Requires clear leftward intent (dx < 0).
 * - Rejects vertical scrolling (|dy| >= |dx| * 0.85).
 * - Rejects gestures starting inside the browser edge back-navigation zone (< 16px).
 * - Dismisses when dragged past 30% of drawer width (min 68px) or fast left flick.
 */
export function shouldSwipeDismissDrawer(sample: DrawerSwipeSample): boolean {
  const { startX, startY, endX, endY, elapsedMs, drawerWidth } = sample;
  if (startX < 16) return false;
  const dx = endX - startX;
  const dy = endY - startY;
  if (dx >= 0) return false;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < 28) return false;
  if (absY >= absX * 0.85) return false;

  const threshold = Math.max(68, Math.min(130, drawerWidth * 0.3));
  if (absX >= threshold) return true;

  const safeMs = Math.max(16, elapsedMs);
  const velocityPxPerMs = absX / safeMs;
  return absX >= 48 && velocityPxPerMs >= 0.45;
}

/**
 * Exact mobile bottom navigation order refined in Phase 5 (presentation label: Activity).
 */
export const MOBILE_DOCK_DESTINATIONS = [
  'overview',
  'transactions',
  'budgets',
  'analytics',
  'settings',
] as const;

export function isMobilePrimaryDestination(pageId: string): boolean {
  return (MOBILE_DOCK_DESTINATIONS as readonly string[]).includes(pageId);
}
