import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLICK_SUPPRESS_WINDOW_MS,
  computeDeformationScale,
  computeOpticalParams,
  createInitialSpringState,
  createPointerOwnership,
  findDestinationAtPoint,
  resetLensToHidden,
  resolveOpticalQuality,
  shouldCancelOnLostPointerCapture,
  shouldSuppressNavClick,
  startLensGlide,
  stepLensSpring,
} from './glassOpticsPhysics';

test('Pointer capture transfer: ignores bubbled lostpointercapture from child button/icon', () => {
  const track = { name: 'track' };
  const childIcon = { name: 'icon' };
  const ownership = createPointerOwnership();
  ownership.activePointerId = 7;
  ownership.startedOnDest = true;
  ownership.isDragging = true;
  ownership.hasOwnCapture = true;

  // Child lost capture when parent called setPointerCapture -> MUST NOT cancel drag!
  assert.equal(
    shouldCancelOnLostPointerCapture({
      ownership,
      eventTarget: childIcon,
      currentTarget: track,
      eventPointerId: 7,
      stillHasCapture: true,
    }),
    false
  );

  // Even if capture check momentarily reports false on a bubbled child event, ignore it
  assert.equal(
    shouldCancelOnLostPointerCapture({
      ownership,
      eventTarget: childIcon,
      currentTarget: track,
      eventPointerId: 7,
      stillHasCapture: false,
    }),
    false
  );

  // Wrong pointer ID must be ignored
  assert.equal(
    shouldCancelOnLostPointerCapture({
      ownership,
      eventTarget: track,
      currentTarget: track,
      eventPointerId: 99,
      stillHasCapture: false,
    }),
    false
  );

  // Track still holds capture -> do not cancel
  assert.equal(
    shouldCancelOnLostPointerCapture({
      ownership,
      eventTarget: track,
      currentTarget: track,
      eventPointerId: 7,
      stillHasCapture: true,
    }),
    false
  );

  // Genuine capture loss on the track itself for the active pointer -> DO cancel
  assert.equal(
    shouldCancelOnLostPointerCapture({
      ownership,
      eventTarget: track,
      currentTarget: track,
      eventPointerId: 7,
      stillHasCapture: false,
    }),
    true
  );
});

test('Click suppression prevents synthetic click navigation after drag release', () => {
  const ownership = createPointerOwnership();
  ownership.suppressClicksUntil = 1000 + CLICK_SUPPRESS_WINDOW_MS;
  assert.equal(shouldSuppressNavClick(ownership, 1050), true);
  assert.equal(shouldSuppressNavClick(ownership, 1449), true);
  assert.equal(shouldSuppressNavClick(ownership, 1451), false);
});

test('Destination hit-testing ignores + Add gap and releases outside track bounds', () => {
  const track = { left: 10, top: 700, right: 380, bottom: 760 };
  const slots = [
    { id: 'overview', left: 16, top: 706, right: 86, bottom: 754 },
    { id: 'transactions', left: 88, top: 706, right: 170, bottom: 754 },
    // Center + Add button sits at x=174..220 (intentionally excluded from destinations)
    { id: 'budgets', left: 224, top: 706, right: 298, bottom: 754 },
    { id: 'analytics', left: 300, top: 706, right: 374, bottom: 754 },
  ];

  assert.equal(findDestinationAtPoint(50, 730, track, slots), 'overview');
  assert.equal(findDestinationAtPoint(195, 730, track, slots), null); // Over + Add
  assert.equal(findDestinationAtPoint(250, 650, track, slots), null); // Above dock
  assert.equal(findDestinationAtPoint(410, 730, track, slots), null); // Right of dock
  assert.equal(findDestinationAtPoint(260, 730, track, slots), 'budgets');
});

test('Optical parameters stay within tuned physical targets and disable dispersion in a11y/lightweight', () => {
  const rest = computeOpticalParams({
    quality: 'enhanced',
    lift: 0,
    speedNorm: 0,
    glassTransparency: 60,
    isDark: false,
    reducedMotion: false,
    highContrast: false,
    reducedTransparency: false,
  });
  assert.ok(rest.magnification >= 1.04 && rest.magnification <= 1.08, `Expected resting mag 1.04-1.08, got ${rest.magnification}`);
  assert.ok(rest.edgeDisplacementPx >= 2 && rest.edgeDisplacementPx <= 5, `Expected edge disp 2-5px, got ${rest.edgeDisplacementPx}`);
  assert.ok(rest.dispersionStrength > 0 && rest.dispersionStrength < 0.005);

  const active = computeOpticalParams({
    quality: 'enhanced',
    lift: 1,
    speedNorm: 0.9,
    glassTransparency: 60,
    isDark: false,
    reducedMotion: false,
    highContrast: false,
    reducedTransparency: false,
  });
  assert.ok(active.magnification >= 1.10 && active.magnification <= 1.16, `Expected active mag 1.10-1.16, got ${active.magnification}`);
  assert.ok(active.edgeDisplacementPx >= 2 && active.edgeDisplacementPx <= 5);
  assert.ok(active.dispersionStrength > rest.dispersionStrength);
  assert.ok(active.touchGlowIntensity > 0);

  const lightweight = computeOpticalParams({
    quality: 'lightweight',
    lift: 1,
    speedNorm: 1,
    glassTransparency: 60,
    isDark: false,
    reducedMotion: false,
    highContrast: false,
    reducedTransparency: false,
  });
  assert.equal(lightweight.dispersionStrength, 0);
  assert.equal(lightweight.edgeDisplacementPx, 0);

  const highContrast = computeOpticalParams({
    quality: 'enhanced',
    lift: 1,
    speedNorm: 1,
    glassTransparency: 60,
    isDark: false,
    reducedMotion: false,
    highContrast: true,
    reducedTransparency: false,
  });
  assert.equal(highContrast.dispersionStrength, 0);
  assert.equal(highContrast.quality, 'lightweight');

  const standard = computeOpticalParams({
    quality: 'standard',
    lift: 0.5,
    speedNorm: 0.4,
    glassTransparency: 60,
    isDark: true,
    reducedMotion: false,
    highContrast: false,
    reducedTransparency: false,
  });
  assert.equal(standard.dispersionStrength, 0);
  assert.ok(standard.edgeDisplacementPx >= 2);
});

test('Quality resolver respects WebGL2 availability, context loss, perf degradation, and accessibility', () => {
  const healthy = { webgl2Supported: true, contextLost: false, perfDegraded: false };
  const noA11y = {
    reducedMotion: false,
    reducedTransparency: false,
    highContrast: false,
    lightweightEffects: false,
  };

  assert.equal(resolveOpticalQuality('adaptive', healthy, noA11y), 'enhanced');
  assert.equal(resolveOpticalQuality('enhanced', healthy, noA11y), 'enhanced');
  assert.equal(resolveOpticalQuality('lightweight', healthy, noA11y), 'lightweight');

  assert.equal(resolveOpticalQuality('adaptive', { ...healthy, perfDegraded: true }, noA11y), 'standard');
  assert.equal(resolveOpticalQuality('enhanced', { ...healthy, webgl2Supported: false }, noA11y), 'lightweight');
  assert.equal(resolveOpticalQuality('adaptive', { ...healthy, contextLost: true }, noA11y), 'lightweight');

  assert.equal(resolveOpticalQuality('enhanced', healthy, { ...noA11y, lightweightEffects: true }), 'lightweight');
  assert.equal(resolveOpticalQuality('enhanced', healthy, { ...noA11y, highContrast: true }), 'lightweight');
  assert.equal(resolveOpticalQuality('enhanced', healthy, { ...noA11y, reducedTransparency: true }), 'lightweight');
});

test('Spring physics tracks drag continuously, settles cleanly with zero idle loop, and snaps on reduced motion', () => {
  const state = createInitialSpringState(10, 80);
  state.interaction = 'dragging';

  // Drag frame tracks fingertip directly and creates velocity-based stretch
  const draggingAlive = stepLensSpring(
    state,
    {
      pos: 140,
      size: 80,
      lift: 1,
      targetStretch: 0.02,
      lightX: 0.4,
      lightY: -0.6,
      touchGlow: 1,
      directFollow: true,
      reducedMotion: false,
    },
    16
  );
  assert.equal(draggingAlive, true);
  assert.equal(state.pos, 140);
  assert.ok(state.vel > 0);
  assert.ok(state.stretch > 0);

  const def = computeDeformationScale('x', state.lift, state.stretch);
  assert.ok(def.scaleX > def.scaleY, 'Horizontal drag should stretch along X and slightly compress Y');

  // Settle toward target 180
  state.interaction = 'settling';
  let alive = true;
  let steps = 0;
  while (alive && steps < 180) {
    alive = stepLensSpring(
      state,
      {
        pos: 180,
        size: 80,
        lift: 0,
        targetStretch: 0,
        lightX: -0.25,
        lightY: -0.78,
        touchGlow: 0,
        directFollow: false,
        reducedMotion: false,
      },
      16.67
    );
    steps++;
  }
  assert.equal(alive, false, 'Spring must converge and stop requesting frames when idle');
  assert.equal(state.pos, 180);
  assert.equal(state.interaction, 'resting');

  // Reduced motion snaps instantaneously
  const rmState = createInitialSpringState(10, 80);
  const rmAlive = stepLensSpring(
    rmState,
    {
      pos: 220,
      size: 90,
      lift: 1,
      targetStretch: 0.08,
      lightX: 0.7,
      lightY: -0.2,
      touchGlow: 1,
      directFollow: false,
      reducedMotion: true,
    },
    16
  );
  assert.equal(rmAlive, false);
  assert.equal(rmState.pos, 220);
  assert.equal(rmState.lift, 0);
  assert.equal(rmState.stretch, 0);
});

test('Drag velocity, pressure and stretch stay consistent at 30, 60 and 120 Hz', () => {
  const states = [30, 60, 120].map((hz) => {
    const state = createInitialSpringState(0, 70);
    for (let i = 1; i <= hz / 5; i++) {
      stepLensSpring(state, {
        pos: 600 * i / hz, size: 70, lift: 1, targetStretch: 0,
        lightX: 0.4, lightY: -0.5, touchGlow: 1, directFollow: true, reducedMotion: false,
      }, 1000 / hz);
    }
    return state;
  });
  for (const state of states) {
    assert.equal(state.pos, 120);
    assert.ok(Math.abs(state.vel - 600) < 1);
    assert.ok(Math.abs(state.stretch - states[0].stretch) < 0.003);
    assert.ok(Math.abs(state.lift - states[0].lift) < 0.001);
    const vertical = computeDeformationScale('y', state.lift, state.stretch);
    assert.ok(vertical.scaleY > vertical.scaleX);
  }
});

test('Fast release or reversal stays within a pixel of the end slot and settles', () => {
  for (const vel of [-2200, 2200]) {
    const state = createInitialSpringState(98, 72);
    state.vel = vel;
    state.interaction = 'settling';
    for (let i = 0; i < 60; i++) {
      stepLensSpring(state, {
        pos: 100, size: 72, lift: 0, targetStretch: 0, lightX: -0.25, lightY: -0.78,
        touchGlow: 0, directFollow: false, reducedMotion: false,
      }, 1000 / 60);
      assert.ok(state.pos >= 98 && state.pos < 101);
    }
    assert.equal(state.pos, 100);
    assert.equal(state.interaction, 'resting');
  }
});

test('Chromatic spread responds to lift and speed while respecting accessibility and quality', () => {
  const options = {
    quality: 'enhanced' as const, glassTransparency: 100, lift: 1, speedNorm: 0,
    isDark: false, highContrast: false, reducedTransparency: false, reducedMotion: false,
  };
  const held = computeOpticalParams(options).dispersionStrength;
  const rest = computeOpticalParams({ ...options, lift: 0 }).dispersionStrength;
  const fast = computeOpticalParams({ ...options, speedNorm: 1 }).dispersionStrength;
  assert.ok(rest < held && held < fast && fast <= 0.012);
  assert.equal(computeOpticalParams({ ...options, speedNorm: 3, lift: 2 }).dispersionStrength, fast);
  for (const flag of ['reducedMotion', 'highContrast', 'reducedTransparency']) {
    assert.equal(computeOpticalParams({ ...options, [flag]: true }).dispersionStrength, 0);
  }
  for (const quality of ['standard', 'lightweight'] as const) {
    assert.equal(computeOpticalParams({ ...options, quality }).dispersionStrength, 0);
  }
});

test('Convex distortion builds on lift and stays bounded on fast drags', () => {
  const opts = {
    quality: 'enhanced' as const, lift: 0, speedNorm: 0, glassTransparency: 75,
    reducedMotion: false, highContrast: false, reducedTransparency: false, isDark: false,
  };
  const rest = computeOpticalParams(opts).lensDistortion;
  const held = computeOpticalParams({ ...opts, lift: 1 }).lensDistortion;
  const moving = computeOpticalParams({ ...opts, lift: 1.08, speedNorm: 2 }).lensDistortion;
  assert.ok(rest < held && held < moving && moving <= 1);
  assert.equal(computeOpticalParams({ ...opts, lift: 1, quality: 'standard' }).lensDistortion, held);
  for (const flag of ['reducedMotion', 'highContrast', 'reducedTransparency']) {
    assert.equal(computeOpticalParams({ ...opts, lift: 1, [flag]: true }).lensDistortion, 0);
  }
  assert.equal(computeOpticalParams({ ...opts, lift: 1, quality: 'lightweight' }).lensDistortion, 0);
});

test('Dock covers neighboring tabs while sliding and fits at either end', () => {
  for (const trackWidth of [300, 370, 410, 430]) {
    const width = (trackWidth - 72) / 4.22;
    const scale = (x: number, lift = 1, stretch = 0) =>
      computeDeformationScale('x', lift, stretch, { x, width, trackWidth }).scaleX;
    const right = trackWidth - width - 7;
    const middle = (trackWidth - width) / 2;
    assert.equal(scale(middle, 0), 1);
    assert.ok(scale(middle) > scale(7));
    assert.ok(Math.abs(scale(7) - scale(right)) < 1e-6);
    for (const x of [7, right]) assert.ok((scale(x, 1, 0.11) - 1) * width < 24.01);
  }
});

const tapTarget = (pos: number, size: number) => ({
  pos, size, lift: 0, targetStretch: 0, lightX: -0.25, lightY: -0.78,
  touchGlow: 0, directFollow: false, reducedMotion: false,
});

test('A tap glides, rebounds once and lands exactly at each refresh rate', () => {
  for (const hz of [30, 60, 90, 120]) {
    for (const [from, to] of [[7, 297], [297, 7], [7, 55]]) {
      const state = createInitialSpringState(from, 66);
      startLensGlide(state, to, 80);
      let peak = 0, overshoots = 0, above = false, alive = true, frames = 0;
      while (alive && frames++ < hz) {
        alive = stepLensSpring(state, tapTarget(to, 80), 1000 / hz);
        const offset = Math.sign(to - from) * (state.pos - to);
        if (frames === 1) assert.ok(offset < 0 && state.pos !== from);
        if (offset > 0.05 && !above) overshoots++;
        above = offset > 0.05;
        peak = Math.max(peak, offset);
      }
      assert.equal(overshoots, 1);
      assert.ok(peak > 1 && peak <= 3.501);
      assert.equal(state.pos, to);
      assert.equal(state.size, 80);
      assert.equal(alive, false);
      assert.equal(state.glide, null);
    }
  }
});

test('A new tap retargets from the current frame, and dragging or reduced motion cancels the glide', () => {
  const state = createInitialSpringState(5, 74);
  startLensGlide(state, 310, 60);
  stepLensSpring(state, tapTarget(310, 60), 45);
  const at = state.pos;
  startLensGlide(state, 5, 74);
  assert.equal(state.pos, at);
  stepLensSpring(state, tapTarget(5, 74), 16);
  assert.ok(state.pos < at && state.pos > 5);
  stepLensSpring(state, { ...tapTarget(131, 74), directFollow: true }, 16);
  assert.equal(state.pos, 131);
  assert.equal(state.glide, null);
  startLensGlide(state, 300, 80);
  assert.equal(stepLensSpring(state, { ...tapTarget(300, 80), reducedMotion: true }, 16), false);
  assert.equal(state.pos, 300);
  assert.equal(state.glide, null);
  assert.equal(state.lift, 0);
});

test('resetLensToHidden fully clears lifted/secondary-page lens geometry and velocity', () => {
  const state = createInitialSpringState(142, 78);
  state.vel = 620;
  state.sizeVel = -45;
  state.lift = 0.92;
  state.liftVel = 2.1;
  state.stretch = 0.09;
  state.stretchVel = 0.4;
  state.lightX = 0.65;
  state.lightY = -0.3;
  state.touchX = 0.5;
  state.touchY = 0.2;
  state.touchGlow = 0.88;
  state.interaction = 'dragging';
  startLensGlide(state, 220, 82);

  resetLensToHidden(state);
  assert.equal(state.pos, 0);
  assert.equal(state.size, 0);
  assert.equal(state.vel, 0);
  assert.equal(state.sizeVel, 0);
  assert.equal(state.lift, 0);
  assert.equal(state.liftVel, 0);
  assert.equal(state.stretch, 0);
  assert.equal(state.stretchVel, 0);
  assert.equal(state.touchGlow, 0);
  assert.equal(state.glide, null);
  assert.equal(state.interaction, 'resting');
  assert.equal(state.lightX, -0.25);
  assert.equal(state.lightY, -0.78);
});

test('Capture loss ignores descendant transfers and unrelated pointer IDs while honoring genuine owner loss', () => {
  const track = { id: 'track' };
  const childIcon = { id: 'icon' };
  const ownership = createPointerOwnership();
  ownership.activePointerId = 7;
  ownership.startedOnDest = true;
  ownership.isDragging = true;
  ownership.hasOwnCapture = true;

  // Child-to-parent implicit capture transfer must NOT cancel drag
  assert.equal(
    shouldCancelOnLostPointerCapture({
      ownership,
      eventTarget: childIcon,
      currentTarget: track,
      eventPointerId: 7,
      stillHasCapture: true,
    }),
    false
  );

  // Unrelated simultaneous touch pointer ID must NOT cancel active drag
  assert.equal(
    shouldCancelOnLostPointerCapture({
      ownership,
      eventTarget: track,
      currentTarget: track,
      eventPointerId: 9,
      stillHasCapture: false,
    }),
    false
  );

  // Genuine owner capture loss on track itself MUST cancel drag
  assert.equal(
    shouldCancelOnLostPointerCapture({
      ownership,
      eventTarget: track,
      currentTarget: track,
      eventPointerId: 7,
      stillHasCapture: false,
    }),
    true
  );
});

test('Fresh intentional tap resets click suppression window and outside release returns null', () => {
  const ownership = createPointerOwnership();
  ownership.suppressClicksUntil = 1000 + 450;
  assert.equal(shouldSuppressNavClick(ownership, 1100), true);
  // Fresh pointerdown resets suppression so subsequent intentional tap is never blocked
  ownership.suppressClicksUntil = 0;
  assert.equal(shouldSuppressNavClick(ownership, 1100), false);

  const trackBounds = { left: 12, top: 750, right: 378, bottom: 820 };
  const slots = [
    { id: 'overview', left: 18, top: 756, right: 92, bottom: 814 },
    { id: 'transactions', left: 96, top: 756, right: 170, bottom: 814 },
  ];
  assert.equal(findDestinationAtPoint(50, 780, trackBounds, slots), 'overview');
  // Releasing above dock or over non-destination gap/Add button returns null
  assert.equal(findDestinationAtPoint(50, 700, trackBounds, slots), null);
  assert.equal(findDestinationAtPoint(210, 780, trackBounds, slots), null);
});

test('Standard quality tier resolves cleanly when WebGL2 is healthy and degrades on loss or a11y', () => {
  const healthy = { webgl2Supported: true, contextLost: false, perfDegraded: false };
  const noA11y = {
    reducedMotion: false,
    reducedTransparency: false,
    highContrast: false,
    lightweightEffects: false,
  };

  assert.equal(resolveOpticalQuality('standard', healthy, noA11y), 'standard');
  assert.equal(resolveOpticalQuality('standard', { ...healthy, perfDegraded: true }, noA11y), 'standard');
  assert.equal(resolveOpticalQuality('standard', { ...healthy, webgl2Supported: false }, noA11y), 'lightweight');
  assert.equal(resolveOpticalQuality('standard', { ...healthy, contextLost: true }, noA11y), 'lightweight');
  assert.equal(resolveOpticalQuality('standard', healthy, { ...noA11y, reducedTransparency: true }), 'lightweight');
  assert.equal(resolveOpticalQuality('standard', healthy, { ...noA11y, highContrast: true }), 'lightweight');
  assert.equal(resolveOpticalQuality('standard', healthy, { ...noA11y, lightweightEffects: true }), 'lightweight');
});

test('computeOpticalParams matches Balanced defaults and clamps max/min glassControls safely', () => {
  const baseOpts = {
    quality: 'enhanced' as const,
    lift: 1,
    speedNorm: 1,
    glassTransparency: 62,
    isDark: false,
    reducedMotion: false,
    highContrast: false,
    reducedTransparency: false,
  };

  const defaults = computeOpticalParams(baseOpts);
  const balanced = computeOpticalParams({
    ...baseOpts,
    glassControls: { reflection: 55, refraction: 60, depth: 55, magnification: 55, motion: 75 },
  });
  assert.deepEqual(balanced, defaults);
  assert.equal(defaults.dprCap, 2.0);

  const standard = computeOpticalParams({ ...baseOpts, quality: 'standard' });
  assert.equal(standard.dprCap, 1.5);
  assert.equal(standard.dispersionStrength, 0);

  const maxed = computeOpticalParams({
    ...baseOpts,
    glassTransparency: 100,
    glassControls: { reflection: 100, refraction: 100, depth: 100, magnification: 100, motion: 100 },
  });
  assert.ok(maxed.magnification <= 1.24, `Expected mag <= 1.24, got ${maxed.magnification}`);
  assert.ok(maxed.dispersionStrength <= 0.012, `Expected disp <= 0.012, got ${maxed.dispersionStrength}`);
  assert.ok(maxed.edgeDisplacementPx <= 6.0);
  assert.ok(maxed.lensDistortion <= 1.0);
  assert.ok(maxed.bevelRatio <= 0.68);
  assert.ok(maxed.shadowScale <= 2.1);

  const minned = computeOpticalParams({
    ...baseOpts,
    lift: 0,
    speedNorm: 0,
    glassTransparency: 0,
    glassControls: { reflection: 0, refraction: 0, depth: 0, magnification: 0, motion: 0 },
  });
  assert.ok(minned.magnification >= 1.02);
  assert.ok(minned.edgeDisplacementPx >= 1.0);
  assert.ok(minned.dispersionStrength >= 0);
  assert.ok(minned.bevelRatio >= 0.32);
  assert.ok(minned.shadowScale >= 0.6);
});

test('stepLensSpring scales overshoot and stretch gently with motionIntensity and settles cleanly', () => {
  const runGlide = (motionIntensity: number) => {
    const state = createInitialSpringState(7, 70);
    startLensGlide(state, 260, 76);
    let peakOver = 0;
    let peakStretch = 0;
    let alive = true;
    let frames = 0;
    while (alive && frames++ < 120) {
      alive = stepLensSpring(
        state,
        { ...tapTarget(260, 76), motionIntensity },
        1000 / 60
      );
      peakOver = Math.max(peakOver, state.pos - 260);
      peakStretch = Math.max(peakStretch, state.stretch);
    }
    return { peakOver, peakStretch, alive, pos: state.pos, interaction: state.interaction };
  };

  const low = runGlide(0);
  const neutral = runGlide(75);
  const high = runGlide(100);

  for (const res of [low, neutral, high]) {
    assert.equal(res.alive, false);
    assert.equal(res.pos, 260);
    assert.equal(res.interaction, 'resting');
  }
  assert.ok(low.peakOver < neutral.peakOver && neutral.peakOver < high.peakOver);
  assert.ok(low.peakStretch < neutral.peakStretch && neutral.peakStretch < high.peakStretch);
});
