import type { GlassOpticsMode } from '../types/finance';

export type LensInteractionState = 'resting' | 'holding' | 'dragging' | 'settling';
export type ResolvedOpticalQuality = 'enhanced' | 'standard' | 'lightweight';

export interface OpticalCapabilities {
  webgl2Supported: boolean;
  contextLost: boolean;
  perfDegraded: boolean;
}

export interface OpticalA11yFlags {
  reducedMotion: boolean;
  reducedTransparency: boolean;
  highContrast: boolean;
  lightweightEffects: boolean;
}

export interface OpticalParams {
  quality: ResolvedOpticalQuality;
  /** Central lens magnification factor (resting: ~1.04-1.08, interactive: ~1.10-1.16) */
  magnification: number;
  /** Convex center and curved shoulder blend, 0..1. */
  lensDistortion: number;
  /** Perimeter refractive displacement in CSS pixels (~2-5px) */
  edgeDisplacementPx: number;
  /** Subtle RGB chromatic dispersion strength (0 = disabled) */
  dispersionStrength: number;
  /** Primary pearlescent specular intensity */
  specularIntensity: number;
  /** Opposing lower internal reflection intensity */
  lowerReflectionIntensity: number;
  /** Fresnel edge glow strength */
  fresnelIntensity: number;
  /** Fingertip-anchored caustic glow strength during hold/drag */
  touchGlowIntensity: number;
  /** Capsule bevel width ratio relative to half minor axis */
  bevelRatio: number;
  /** Drop shadow expansion factor */
  shadowScale: number;
  /** Device pixel ratio cap for the offscreen/WebGL surface */
  dprCap: number;
  /** Internal lens surface tint alpha (prevents ghosting of DOM icon underneath) */
  coreTintAlpha: number;
}

export interface LensRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  rectLeft: number;
  rectTop: number;
  rectRight: number;
  rectBottom: number;
}

interface TapGlide {
  from: number;
  fromSize: number;
  to: number;
  toSize: number;
  elapsed: number;
  travelMs: number;
}

export interface LensSpringState {
  glide: TapGlide | null;
  pos: number;
  vel: number;
  size: number;
  sizeVel: number;
  lift: number; // 0 (resting) -> 1 (lifted/holding/dragging)
  liftVel: number;
  stretch: number; // positive = elongated along travel axis
  stretchVel: number;
  lightX: number; // normalized -1..1 relative to lens
  lightY: number; // normalized -1..1 relative to lens
  lightVelX: number;
  lightVelY: number;
  touchX: number; // normalized -1..1 relative to lens
  touchY: number; // normalized -1..1 relative to lens
  touchGlow: number; // 0..1
  touchGlowVel: number;
  interaction: LensInteractionState;
}

export const DRAG_THRESHOLD_PX = 8;
export const CLICK_SUPPRESS_WINDOW_MS = 450;

export function createInitialSpringState(pos = 0, size = 0): LensSpringState {
  return {
    glide: null,
    pos,
    vel: 0,
    size,
    sizeVel: 0,
    lift: 0,
    liftVel: 0,
    stretch: 0,
    stretchVel: 0,
    lightX: -0.25,
    lightY: -0.78,
    lightVelX: 0,
    lightVelY: 0,
    touchX: 0,
    touchY: 0,
    touchGlow: 0,
    touchGlowVel: 0,
    interaction: 'resting',
  };
}

/**
 * Resets a lens spring state to a completely hidden resting state so secondary
 * pages or hidden responsive breakpoints never retain lifted geometry or active loops.
 */
export function resetLensToHidden(state: LensSpringState): void {
  state.glide = null;
  state.pos = 0;
  state.vel = 0;
  state.size = 0;
  state.sizeVel = 0;
  state.lift = 0;
  state.liftVel = 0;
  state.stretch = 0;
  state.stretchVel = 0;
  state.lightX = -0.25;
  state.lightY = -0.78;
  state.lightVelX = 0;
  state.lightVelY = 0;
  state.touchX = 0;
  state.touchY = 0;
  state.touchGlow = 0;
  state.touchGlowVel = 0;
  state.interaction = 'resting';
}

/**
 * Resolves the effective optical rendering tier from user preference,
 * hardware/WebGL2 capability, sustained frame health, and accessibility overrides.
 */
export function resolveOpticalQuality(
  pref: GlassOpticsMode,
  caps: OpticalCapabilities,
  a11y: OpticalA11yFlags
): ResolvedOpticalQuality {
  if (a11y.lightweightEffects || a11y.highContrast || a11y.reducedTransparency) {
    return 'lightweight';
  }
  if (pref === 'lightweight') {
    return 'lightweight';
  }
  if (!caps.webgl2Supported || caps.contextLost) {
    return 'lightweight';
  }
  if (pref === 'standard') {
    return 'standard';
  }
  if (pref === 'enhanced') {
    return caps.perfDegraded ? 'standard' : 'enhanced';
  }
  // Adaptive: full enhanced when WebGL2 is healthy, gracefully degrades to standard under load
  return caps.perfDegraded ? 'standard' : 'enhanced';
}

export interface GlassOpticalControlsInput {
  /** Reflection intensity 0..100 (55 = Balanced neutral) */
  reflection?: number;
  /** Refraction intensity 0..100 (60 = Balanced neutral) */
  refraction?: number;
  /** Optical depth / bevel & shadow intensity 0..100 (55 = Balanced neutral) */
  depth?: number;
  /** Magnification strength 0..100 (55 = Balanced neutral) */
  magnification?: number;
  /** Motion / elasticity intensity 0..100 (75 = Balanced neutral) */
  motion?: number;
}

function normControlScale(value: number | undefined, neutral: number, minScale: number, maxScale: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  const clamped = Math.max(0, Math.min(100, value));
  if (clamped <= neutral) {
    return minScale + ((clamped / neutral) * (1 - minScale));
  }
  return 1 + (((clamped - neutral) / (100 - neutral)) * (maxScale - 1));
}

/**
 * Computes physically tuned optical shader uniforms for the active interaction state.
 * Targets:
 * - Resting central magnification: 1.04-1.08x (1.045x default)
 * - Interactive magnification: 1.10-1.16x (1.147x while held)
 * - Max combined magnification clamped <= 1.24x
 * - Edge displacement: 2.0-5.0 CSS pixels (scaled gently by refraction control)
 * - Dispersion: subtle edge-only, 0 in lightweight/a11y/standard
 */
export function computeOpticalParams(options: {
  quality: ResolvedOpticalQuality;
  lift: number;
  speedNorm: number; // 0..1 normalized velocity
  glassTransparency: number; // 0..100
  isDark: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  reducedTransparency: boolean;
  glassControls?: GlassOpticalControlsInput;
}): OpticalParams {
  const {
    quality,
    lift,
    speedNorm,
    glassTransparency,
    isDark,
    reducedMotion,
    highContrast,
    reducedTransparency,
    glassControls,
  } = options;

  const t = Math.max(0, Math.min(1, glassTransparency / 100));
  const l = reducedMotion ? 0 : Math.max(0, Math.min(1, lift));
  const v = reducedMotion ? 0 : Math.max(0, Math.min(1, speedNorm));

  const reflScale = normControlScale(glassControls?.reflection, 55, 0.2, 1.45);
  const refrScale = normControlScale(glassControls?.refraction, 60, 0.25, 1.38);
  const depthScale = normControlScale(glassControls?.depth, 55, 0.55, 1.38);
  const magScale = normControlScale(glassControls?.magnification, 55, 0.5, 1.35);

  if (quality === 'lightweight' || highContrast || reducedTransparency) {
    return {
      quality: 'lightweight',
      magnification: reducedMotion ? 1.0 : Math.min(1.16, 1.04 + l * 0.06 * magScale),
      lensDistortion: 0,
      edgeDisplacementPx: 0,
      dispersionStrength: 0,
      specularIntensity: reducedTransparency || highContrast ? 0 : (isDark ? 0.22 : 0.35) * reflScale,
      lowerReflectionIntensity: 0,
      fresnelIntensity: 0,
      touchGlowIntensity: reducedMotion ? 0 : l * 0.14 * reflScale,
      bevelRatio: 0.42,
      shadowScale: 1 + l * 0.35 * depthScale,
      dprCap: 1,
      coreTintAlpha: 0.92,
    };
  }

  const isEnhanced = quality === 'enhanced';
  // Keep resting magnification gently in 1.04..1.08x and interactive 1.10..1.16x (never above 1.24x combined).
  const baseMagDelta = (0.045 + l * 0.102 + v * (0.05 - l * 0.038)) * magScale;
  const magnification = Math.min(1.24, Math.max(1.02, 1.0 + baseMagDelta));
  const edgeDisplacementPx = ((isEnhanced ? 2.25 : 2.0) + l * 2.15 + v * 0.6) * refrScale;

  // Dimensionless wavelength spread. Keep the resting rim nearly neutral and edge-only.
  const dispersionStrength = isEnhanced && !reducedMotion
    ? Math.min(0.012, (0.0012 + l * 0.0076 + v * 0.0032) * (0.78 + t * 0.22) * (0.65 + 0.35 * refrScale))
    : 0;

  const specularIntensity = Math.min(1.15, (isDark ? 0.46 : 0.68) * (0.85 + l * 0.25 + v * 0.12) * (0.45 + t * 0.55) * reflScale);
  const lowerReflectionIntensity = Math.min(0.8, (isDark ? 0.26 : 0.34) * (0.85 + l * 0.30) * (0.45 + t * 0.55) * reflScale);
  const fresnelIntensity = Math.min(0.95, (isDark ? 0.52 : 0.58) * (0.88 + l * 0.24) * (0.5 + t * 0.5) * reflScale);
  const touchGlowIntensity = Math.min(0.6, (isDark ? 0.32 : 0.28) * l * reflScale);
  const distortionBase = reducedMotion ? 0 : (0.08 + 0.82 * l + v * (0.64 - 0.54 * l)) * (0.55 + 0.45 * refrScale);

  return {
    quality,
    magnification,
    // Press inflates the glass. A fast tap still bends the passing artwork.
    lensDistortion: Math.min(1.0, Math.max(0, distortionBase)),
    edgeDisplacementPx: Math.min(6.0, Math.max(1.0, edgeDisplacementPx)),
    dispersionStrength,
    specularIntensity,
    lowerReflectionIntensity,
    fresnelIntensity,
    touchGlowIntensity,
    bevelRatio: Math.min(0.68, Math.max(0.32, (0.46 + 0.14 * l) * (0.85 + 0.15 * depthScale))),
    shadowScale: Math.min(2.1, Math.max(0.6, 1 + l * 0.62 * depthScale)),
    dprCap: isEnhanced ? 2.0 : 1.5,
    // Do not leak a second, undistorted copy of the underlying icon.
    coreTintAlpha: 1,
  };
}

export interface PointerOwnershipState {
  activePointerId: number | null;
  startedOnDest: boolean;
  isDragging: boolean;
  didDragMove: boolean;
  hasOwnCapture: boolean;
  suppressClicksUntil: number;
}

export function createPointerOwnership(): PointerOwnershipState {
  return {
    activePointerId: null,
    startedOnDest: false,
    isDragging: false,
    didDragMove: false,
    hasOwnCapture: false,
    suppressClicksUntil: 0,
  };
}

/**
 * Guards against the classic mobile touch pointer-capture transfer bug:
 * When implicit capture transfers from a child icon/button to the parent track,
 * a bubbling `lostpointercapture` event fires with eventTarget !== currentTarget.
 * Only cancel the active gesture if:
 *  1) the event originated on the track itself (not a descendant)
 *  2) the pointerId matches the active gesture owner
 *  3) the track no longer actually holds capture for that pointer
 */
export function shouldCancelOnLostPointerCapture(params: {
  ownership: PointerOwnershipState;
  eventTarget: unknown;
  currentTarget: unknown;
  eventPointerId: number;
  stillHasCapture: boolean;
}): boolean {
  const { ownership, eventTarget, currentTarget, eventPointerId, stillHasCapture } = params;
  if (ownership.activePointerId === null) return false;
  if (eventPointerId !== ownership.activePointerId) return false;
  // Ignore bubbled lostpointercapture events fired by child buttons/icons on capture transfer!
  if (eventTarget !== currentTarget) return false;
  if (!ownership.hasOwnCapture) return false;
  if (stillHasCapture) return false;
  return true;
}

export function shouldSuppressNavClick(ownership: PointerOwnershipState, nowMs: number): boolean {
  if (ownership.suppressClicksUntil > nowMs) {
    return true;
  }
  return false;
}

/**
 * Strict X and Y destination hit-testing.
 * Returns null if the release point is outside the track or over non-destination controls (e.g. + Add).
 */
export function findDestinationAtPoint(
  clientX: number,
  clientY: number,
  trackBounds: { left: number; top: number; right: number; bottom: number } | null,
  slots: Array<{ id: string; left: number; top: number; right: number; bottom: number }>,
  trackPadPx = 4
): string | null {
  if (!trackBounds) return null;
  const insideTrack =
    clientX >= trackBounds.left - trackPadPx &&
    clientX <= trackBounds.right + trackPadPx &&
    clientY >= trackBounds.top - trackPadPx &&
    clientY <= trackBounds.bottom + trackPadPx;
  if (!insideTrack) return null;

  for (const slot of slots) {
    if (clientX >= slot.left && clientX <= slot.right && clientY >= slot.top && clientY <= slot.bottom) {
      return slot.id;
    }
  }
  return null;
}

/**
 * Steps a single spring-damper axis using clamped sub-stepping for stability
 * across 60Hz, 120Hz, and brief background tab pauses.
 */
function stepScalarSpring(
  value: number,
  velocity: number,
  target: number,
  stiffness: number,
  damping: number,
  dtSec: number
): [number, number] {
  const accel = (target - value) * stiffness - velocity * damping;
  const nextVel = velocity + accel * dtSec;
  const nextVal = value + nextVel * dtSec;
  return [nextVal, nextVel];
}

// Retarget from the actual rendered frame, even on a rapid reversal.
// A fresh tap is visual feedback only. Page selection stays with the caller.
export function startLensGlide(state: LensSpringState, pos: number, size: number) {
  if (state.glide?.to === pos && state.glide.toSize === size) return;
  const distance = Math.abs(pos + size / 2 - state.pos - state.size / 2);
  state.glide = {
    from: state.pos, fromSize: state.size, to: pos, toSize: size, elapsed: 0,
    travelMs: 160 + Math.min(75, distance * 0.26),
  };
}

function smoothUnit(value: number) {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

export interface SpringStepTargets {
  pos: number;
  size: number;
  lift: number;
  targetStretch: number;
  lightX: number;
  lightY: number;
  touchGlow: number;
  directFollow: boolean; // true while dragging so lens tracks fingertip with zero lag
  reducedMotion: boolean;
  /** Optional motion/elasticity intensity 0..100 (75 = Balanced neutral 1.0x) */
  motionIntensity?: number;
}

/**
 * Advances the optical lens physics simulation and returns whether further animation frames are needed.
 */
export function stepLensSpring(
  state: LensSpringState,
  targets: SpringStepTargets,
  dtMs: number
): boolean {
  if (targets.directFollow || targets.reducedMotion ||
      (state.glide && (state.glide.to !== targets.pos || state.glide.toSize !== targets.size))) {
    state.glide = null;
  }
  if (targets.reducedMotion) {
    state.pos = targets.pos;
    state.vel = 0;
    state.size = targets.size;
    state.sizeVel = 0;
    state.lift = 0;
    state.liftVel = 0;
    state.stretch = 0;
    state.stretchVel = 0;
    state.lightX = -0.25;
    state.lightY = -0.78;
    state.lightVelX = 0;
    state.lightVelY = 0;
    state.touchGlow = 0;
    state.touchGlowVel = 0;
    state.interaction = 'resting';
    return false;
  }

  const totalDtSec = Math.min(0.05, Math.max(0.001, dtMs / 1000));
  const subSteps = Math.ceil(totalDtSec * 120);
  const dt = totalDtSec / subSteps;

  // Measure the entire pointer delta once. Applying it on every substep
  // introduces a false stop on long frames and changes stretch with refresh rate.
  if (targets.directFollow) {
    const speed = Math.max(-2200, Math.min(2200, (targets.pos - state.pos) / totalDtSec));
    state.vel += (speed - state.vel) * (1 - Math.exp(-totalDtSec / 0.028));
    state.pos = targets.pos;
  } else if (!state.glide) {
    // A fast flick near the ends must not throw the lens past the chosen slot.
    const delta = targets.pos - state.pos;
    state.vel = Math.sign(delta) * Math.min(Math.max(0, Math.sign(delta) * state.vel), Math.abs(delta) * 18);
  }

  const motionScale = normControlScale(targets.motionIntensity, 75, 0.35, 1.2);

  for (let s = 0; s < subSteps; s++) {
    const glide = state.glide;
    let press = 0;
    let recoil = 0;
    if (glide) {
      glide.elapsed += dt * 1000;
      const t = glide.elapsed / glide.travelMs;
      const u = Math.min(1, t);
      // Fast takeoff, soft braking, a single bounded rebound at the destination.
      const travel = 1 - (1 - u) ** 3 * (1 + 3 * u);
      const delta = glide.to - glide.from + (glide.toSize - glide.fromSize) / 2;
      const bounce = Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.62) / 0.76))) ** 2;
      const over = Math.max(-3.5, Math.min(3.5, delta * 0.055)) * motionScale;
      const next = glide.from + (glide.to - glide.from) * travel + over * bounce;
      state.vel = (next - state.pos) / dt;
      state.pos = next;
      state.size = glide.fromSize + (glide.toSize - glide.fromSize) * travel;
      state.sizeVel = 0;
      press = (Math.abs(delta) < 1 ? 0.48 : 0.82) * (1 - smoothUnit((t - 0.24) / 0.54));
      recoil = (0.052 * (1 - smoothUnit(t / 0.56)) - 0.062 * bounce + 0.027 * smoothUnit((t - 1) / 0.24)) * motionScale;
      if (t >= 1.38) {
        state.pos = glide.to;
        state.size = glide.toSize;
        state.vel = 0;
        state.glide = null;
      }
    } else {
      if (!targets.directFollow) {
        [state.pos, state.vel] = stepScalarSpring(state.pos, state.vel, targets.pos, 570, 42, dt);
      }
      [state.size, state.sizeVel] = stepScalarSpring(state.size, state.sizeVel, targets.size, 420, 37, dt);
    }
    [state.lift, state.liftVel] = stepScalarSpring(
      state.lift, state.liftVel, Math.max(targets.lift, press), 560, 37, dt
    );

    // Restrained velocity-based stretch clamped tightly to preserve glass surface tension
    const velocityStretch = (targets.directFollow
      ? Math.max(-0.08, Math.min(0.11, (Math.abs(state.vel) / 1400) * 0.10))
      : Math.max(-0.04, Math.min(0.06, (Math.abs(state.vel) / 1800) * 0.055))) * motionScale;
    const stretchTarget = Math.max(-0.06, Math.min(0.12, targets.targetStretch + velocityStretch + recoil));
    [state.stretch, state.stretchVel] = stepScalarSpring(state.stretch, state.stretchVel, stretchTarget, glide ? 1050 : 510, glide ? 40 : 33, dt);

    [state.lightX, state.lightVelX] = stepScalarSpring(state.lightX, state.lightVelX, targets.lightX, 210, 25, dt);
    [state.lightY, state.lightVelY] = stepScalarSpring(state.lightY, state.lightVelY, targets.lightY, 210, 25, dt);
    [state.touchGlow, state.touchGlowVel] = stepScalarSpring(
      state.touchGlow,
      state.touchGlowVel,
      targets.touchGlow,
      280,
      30,
      dt
    );
  }

  state.lift = Math.max(0, Math.min(1.08, state.lift));
  state.touchGlow = Math.max(0, Math.min(1, state.touchGlow));

  const settled =
    !state.glide && !targets.directFollow &&
    Math.abs(state.pos - targets.pos) < 0.18 &&
    Math.abs(state.vel) < 1.2 &&
    Math.abs(state.size - targets.size) < 0.18 &&
    Math.abs(state.sizeVel) < 1.2 &&
    Math.abs(state.lift - targets.lift) < 0.008 &&
    Math.abs(state.liftVel) < 0.04 &&
    Math.abs(state.stretch - targets.targetStretch) < 0.002 &&
    Math.abs(state.stretchVel) < 0.02 &&
    Math.abs(state.lightX - targets.lightX) < 0.006 &&
    Math.abs(state.lightY - targets.lightY) < 0.006 &&
    Math.abs(state.touchGlow - targets.touchGlow) < 0.008;

  if (settled) {
    state.pos = targets.pos;
    state.vel = 0;
    state.size = targets.size;
    state.sizeVel = 0;
    state.lift = targets.lift;
    state.liftVel = 0;
    state.stretch = targets.targetStretch;
    state.stretchVel = 0;
    state.lightX = targets.lightX;
    state.lightY = targets.lightY;
    state.lightVelX = 0;
    state.lightVelY = 0;
    state.touchGlow = targets.touchGlow;
    state.touchGlowVel = 0;
    if (state.interaction === 'settling') {
      state.interaction = 'resting';
    }
    return false;
  }

  return true;
}

/**
 * Computes axis-aligned stretch/compression scales preserving visual volume/surface tension.
 */
export function computeDeformationScale(
  axis: 'x' | 'y',
  lift: number,
  stretch: number,
  dock?: { x: number; width: number; trackWidth: number }
): { scaleX: number; scaleY: number } {
  const pressure = Math.max(0, Math.min(1, lift));
  const baseLiftScale = 1 + pressure * (axis === 'x' ? 0.225 : 0.18);
  const clampedStretch = Math.max(-0.06, Math.min(0.11, stretch));
  let major = baseLiftScale * (1 + clampedStretch);
  if (axis === 'x' && dock && dock.width > 0 && dock.trackWidth > 0) {
    // The dock includes a wider Transactions tab and a narrower Add button.
    // Broaden the optical footprint between tabs without changing hit targets.
    const clearance = Math.min(dock.x, dock.trackWidth - dock.x - dock.width);
    const t = Math.max(0, Math.min(1, (clearance - 6) / (0.8 * dock.width)));
    const between = t * t * (3 - 2 * t);
    const coverage = Math.min(1.51, 0.278 * dock.trackWidth / dock.width);
    major += pressure * between * Math.max(0, coverage - baseLiftScale);
    // Reserve the outer screen margin for the first and last destinations.
    major = Math.min(major, 1 + 2 * (Math.max(0, clearance) + 5) / dock.width);
  }
  const minor = baseLiftScale / (1 + clampedStretch * 0.58);
  return axis === 'x' ? { scaleX: major, scaleY: minor } : { scaleX: minor, scaleY: major };
}
