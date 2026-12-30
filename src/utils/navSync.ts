import type { SidebarMode } from '../types/finance';

export interface NavItemEmphasis {
  /** Normalized proximity to the moving lens center: 0 (far) .. 1 (directly under lens) */
  progress: number;
  /** Variable font weight axis (Plus Jakarta Sans 400..800): 490..660 */
  fontWeight: number;
  /** Subtle synchronized label scale: 1.0..1.055 */
  labelScale: number;
  /** Subtle synchronized icon scale: 1.0..1.10 */
  iconScale: number;
  /** SVG stroke width: 1.85..2.3 */
  iconStrokeWidth: number;
  /** Blended RGB color string synchronized directly with lens position */
  color: string;
}

const LIGHT_INACTIVE_RGB = [66, 51, 99] as const; // #423363
const LIGHT_ACTIVE_RGB = [90, 49, 190] as const; // #5A31BE
const DARK_INACTIVE_RGB = [220, 213, 242] as const; // #DCD5F2
const DARK_ACTIVE_RGB = [235, 226, 255] as const; // #EBE2FF

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Shared visual progress math that keeps lens position, icon scale,
 * label scale, font weight, and color tightly synchronized on every frame.
 * Zero delayed bolding, zero separate CSS transition timeline.
 */
export function computeNavItemEmphasis(params: {
  slotCenter: number;
  lensCenter: number;
  lensSize: number;
  slotSize: number;
  lift: number;
  isDark: boolean;
  reducedMotion: boolean;
  lensVisible: boolean;
  isCommittedActive: boolean;
}): NavItemEmphasis {
  const {
    slotCenter,
    lensCenter,
    lensSize,
    slotSize,
    lift,
    isDark,
    reducedMotion,
    lensVisible,
    isCommittedActive,
  } = params;

  let rawProgress = 0;
  if (!lensVisible) {
    rawProgress = isCommittedActive ? 1 : 0;
  } else if (reducedMotion) {
    rawProgress = isCommittedActive ? 1 : 0;
  } else {
    // Transition smoothly across the full span between adjacent tabs so weight,
    // scale, and color cross-fade continuously without bleeding into resting neighbors.
    const halfReach = Math.max(slotSize * 0.85, lensSize * 0.72, 22);
    const dist = Math.abs(slotCenter - lensCenter);
    rawProgress = 1 - smoothstep(halfReach * 0.14, halfReach, dist);
  }

  const p = Math.max(0, Math.min(1, rawProgress));
  const boost = reducedMotion ? 0 : Math.max(0, Math.min(1, lift));

  const fromRgb = isDark ? DARK_INACTIVE_RGB : LIGHT_INACTIVE_RGB;
  const toRgb = isDark ? DARK_ACTIVE_RGB : LIGHT_ACTIVE_RGB;
  const r = Math.round(lerp(fromRgb[0], toRgb[0], p));
  const g = Math.round(lerp(fromRgb[1], toRgb[1], p));
  const b = Math.round(lerp(fromRgb[2], toRgb[2], p));

  return {
    progress: p,
    fontWeight: Math.round(lerp(490, 650, p)),
    labelScale: reducedMotion ? 1 : lerp(1, 1.035 + 0.025 * boost, p),
    iconScale: reducedMotion ? 1 : lerp(1, 1.06 + 0.055 * boost, p),
    iconStrokeWidth: lerp(1.85, 2.28, p),
    color: `rgb(${r}, ${g}, ${b})`,
  };
}

export function normalizeSidebarMode(value: unknown, legacyCollapsed = false): SidebarMode {
  if (value === 'auto' || value === 'expanded' || value === 'compact') {
    return value;
  }
  return legacyCollapsed ? 'compact' : 'auto';
}

/**
 * Resolves effective collapsed state across desktop (>=1200px) and tablet (768–1199px).
 * Mobile drawer (<768px) is intentionally independent and never uses this helper.
 */
export function resolveSidebarCollapsed(params: {
  mode: SidebarMode;
  isTabletBand: boolean;
  autoCollapsed: boolean;
  tabletExpanded: boolean;
}): boolean {
  const { mode, isTabletBand, autoCollapsed, tabletExpanded } = params;
  if (isTabletBand) {
    if (mode === 'expanded') return true && !tabletExpanded; // Tablet always respects limited width until user expands
    return !tabletExpanded;
  }
  if (mode === 'expanded') return false;
  if (mode === 'compact') return true;
  return autoCollapsed;
}
