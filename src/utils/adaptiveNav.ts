/**
 * SpendWise 2.2 — Adaptive Scroll-Responsive Mobile Navigation & Bubble Physics.
 * Pure, deterministic, framework-free state machine & geometry helpers.
 */

export interface ScrollNavState {
  compact: boolean;
  lastScrollY: number;
  accumulatedDown: number;
  accumulatedUp: number;
}

export interface ScrollNavSample {
  scrollY: number;
  scrollHeight: number;
  clientHeight: number;
  suspended: boolean;
}

export interface ScrollNavThresholds {
  collapseAfterPx: number;
  expandAfterPx: number;
  topRestorePx: number;
  jitterIgnorePx: number;
  minScrollableRangePx: number;
}

export const DEFAULT_SCROLL_NAV_THRESHOLDS: ScrollNavThresholds = {
  collapseAfterPx: 30,     // 24–40px intentional downward scroll
  expandAfterPx: 16,       // 12–24px intentional upward scroll
  topRestorePx: 28,        // restore full capsule near page top
  jitterIgnorePx: 2,       // ignore micro-jitter & subpixel drift
  minScrollableRangePx: 80, // avoid collapsing on short pages
};

export function createScrollNavState(initialScrollY = 0): ScrollNavState {
  return {
    compact: false,
    lastScrollY: Math.max(0, initialScrollY),
    accumulatedDown: 0,
    accumulatedUp: 0,
  };
}

/**
 * Advances the scroll-direction hysteresis state machine safely.
 * Ignores negative overscroll, bottom bounce, minor jitter, short pages, and suspended states.
 */
export function stepScrollNavDirection(
  state: ScrollNavState,
  sample: ScrollNavSample,
  thresholds: ScrollNavThresholds = DEFAULT_SCROLL_NAV_THRESHOLDS
): { next: ScrollNavState; changed: boolean } {
  const maxScroll = Math.max(0, sample.scrollHeight - sample.clientHeight);
  // Clamp against iOS/Android elastic overscroll beyond real bounds
  const clampedY = Math.max(0, Math.min(maxScroll, sample.scrollY));

  if (sample.suspended) {
    return {
      next: {
        ...state,
        lastScrollY: clampedY,
        accumulatedDown: 0,
        accumulatedUp: 0,
      },
      changed: false,
    };
  }

  // Short pages always remain in normal expanded state
  if (maxScroll < thresholds.minScrollableRangePx) {
    const changed = state.compact;
    return {
      next: {
        compact: false,
        lastScrollY: clampedY,
        accumulatedDown: 0,
        accumulatedUp: 0,
      },
      changed,
    };
  }

  // Always expand smoothly near the top of the page
  if (clampedY <= thresholds.topRestorePx) {
    const changed = state.compact;
    return {
      next: {
        compact: false,
        lastScrollY: clampedY,
        accumulatedDown: 0,
        accumulatedUp: 0,
      },
      changed,
    };
  }

  const delta = clampedY - state.lastScrollY;
  if (Math.abs(delta) < thresholds.jitterIgnorePx) {
    return { next: state, changed: false };
  }

  if (delta > 0) {
    const accumulatedDown = state.accumulatedDown + delta;
    const shouldCollapse = !state.compact && accumulatedDown >= thresholds.collapseAfterPx;
    return {
      next: {
        compact: shouldCollapse ? true : state.compact,
        lastScrollY: clampedY,
        accumulatedDown: shouldCollapse ? 0 : accumulatedDown,
        accumulatedUp: 0,
      },
      changed: shouldCollapse,
    };
  }

  const accumulatedUp = state.accumulatedUp + Math.abs(delta);
  const shouldExpand = state.compact && accumulatedUp >= thresholds.expandAfterPx;
  return {
    next: {
      compact: shouldExpand ? false : state.compact,
      lastScrollY: clampedY,
      accumulatedDown: 0,
      accumulatedUp: shouldExpand ? 0 : accumulatedUp,
    },
    changed: shouldExpand,
  };
}

export interface BubbleSpringState {
  /** 0 = normal full capsule, 1 = compact contracted capsule */
  progress: number;
  velocity: number;
}

export function createBubbleSpringState(initialCompact = false): BubbleSpringState {
  return {
    progress: initialCompact ? 1 : 0,
    velocity: 0,
  };
}

/**
 * Calm, restrained spring-damper for the continuous liquid glass capsule contraction (~340–420ms settle).
 * Slight elastic tension without excessive oscillation.
 */
export function stepBubbleSpring(
  state: BubbleSpringState,
  targetCompact: boolean,
  dtMs: number,
  reducedMotion: boolean
): boolean {
  const target = targetCompact ? 1 : 0;
  if (reducedMotion) {
    state.progress = target;
    state.velocity = 0;
    return false;
  }

  const clampedDt = Math.min(0.05, Math.max(0.001, dtMs / 1000));
  const subSteps = Math.ceil(clampedDt * 120);
  const dt = clampedDt / subSteps;

  // Slightly firmer response on expansion so touch acknowledgment feels immediate,
  // slightly calmer deceleration on collapse while reading.
  const stiffness = target === 0 ? 195 : 165;
  const damping = target === 0 ? 22 : 24;

  for (let i = 0; i < subSteps; i++) {
    const accel = (target - state.progress) * stiffness - state.velocity * damping;
    state.velocity += accel * dt;
    state.progress += state.velocity * dt;
  }

  // Clamp subtle elastic overshoot cleanly so glass never inverts or collapses past bounds
  state.progress = Math.max(-0.04, Math.min(1.04, state.progress));

  if (Math.abs(target - state.progress) < 0.0015 && Math.abs(state.velocity) < 0.004) {
    state.progress = target;
    state.velocity = 0;
    return false;
  }
  return true;
}

export interface AdaptiveCapsuleGeometry {
  progress: number;
  /** Visual height of the floating capsule including padding (normal ~58px, compact ~48px) */
  capsuleHeightPx: number;
  /** Target inner button height (>=44px guaranteed even in compact mode!) */
  buttonHeightPx: number;
  /** Capsule horizontal width (moderately reduced in compact state while staying centered) */
  capsuleWidthPx: number;
  /** Horizontal inner padding */
  paddingXPx: number;
  /** Vertical inner padding */
  paddingYPx: number;
  /** Smooth label opacity fade (collapses early on shrink, reveals gracefully on expand) */
  labelOpacity: number;
  /** Smooth label line-box height in px */
  labelMaxHeightPx: number;
  /** Gentle label slide during transition */
  labelTranslateYPx: number;
  /** Icon crisp centering offset (no raster scaling distortion) */
  iconGapPx: number;
  /** Subtle surface curvature / bevel / reflection multipliers for outer & inner optical glass */
  specularBoost: number;
  fresnelBoost: number;
  thicknessBoost: number;
  /** Restrained outer glass tension stretch multiplier during transition */
  tensionScaleX: number;
}

/**
 * Computes synchronized continuous geometry for the outer floating glass capsule,
 * buttons, labels, icons, and outer optical reflection/thickness tokens.
 * Single shared progress guarantees zero 1-frame mismatches between layers.
 */
export function computeAdaptiveCapsuleGeometry(
  rawProgress: number,
  viewportWidth: number,
  maxBaseWidth = 460
): AdaptiveCapsuleGeometry {
  const p = rawProgress;
  const u = Math.max(0, Math.min(1, p));
  const safeVpW = Math.max(280, viewportWidth);
  const horizontalMargin = safeVpW < 360 ? 12 : 20;
  const baseWidth = Math.min(maxBaseWidth, safeVpW - horizontalMargin);
  // Keep 5 × >=44px touch targets comfortably usable with padding in compact mode
  const minCompactWidth = Math.min(baseWidth, Math.max(264, safeVpW * 0.78));
  const compactWidth = Math.max(minCompactWidth, baseWidth * 0.87);

  // Subtle outward elastic stretch only when spring slightly overshoots (<0 or >1)
  const overshoot = p < 0 ? Math.abs(p) : p > 1 ? -(p - 1) : 0;
  const tensionScaleX = 1 + overshoot * 0.14;

  // Normal capsule: 58px outer height (4px top/bottom pad + 50px button);
  // Compact capsule: 48px outer height (~17.2% reduction, 2px top/bottom pad + 44px button touch target!)
  const capsuleHeightPx = Number((58 - u * 10 + overshoot * 2.5).toFixed(2));
  const buttonHeightPx = Number(Math.max(44, 50 - u * 6).toFixed(2));
  const capsuleWidthPx = Number((baseWidth + (compactWidth - baseWidth) * u).toFixed(2));
  const paddingXPx = Number((4 + u * 2).toFixed(2));
  const paddingYPx = Number((4 - u * 2).toFixed(2));

  // Labels fade out smoothly within first 65% of contraction so icons never collide with half-faded glyphs
  const labelT = Math.max(0, Math.min(1, 1 - u / 0.65));
  const labelOpacity = Number((labelT * labelT * (3 - 2 * labelT)).toFixed(3));
  const labelMaxHeightPx = Number((13 * Math.max(0, Math.min(1, 1 - u * 1.15))).toFixed(2));
  const labelTranslateYPx = Number((u * 4).toFixed(2));
  const iconGapPx = Number((2 * (1 - u)).toFixed(2));

  // Optical properties tighten gently as bubble contracts into a thicker curved droplet
  const specularBoost = Number((1 + u * 0.24).toFixed(3));
  const fresnelBoost = Number((1 + u * 0.30).toFixed(3));
  const thicknessBoost = Number((1 + u * 0.18).toFixed(3));

  return {
    progress: p,
    capsuleHeightPx,
    buttonHeightPx,
    capsuleWidthPx,
    paddingXPx,
    paddingYPx,
    labelOpacity,
    labelMaxHeightPx,
    labelTranslateYPx,
    iconGapPx,
    specularBoost,
    fresnelBoost,
    thicknessBoost,
    tensionScaleX,
  };
}
