import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SCROLL_NAV_THRESHOLDS,
  computeAdaptiveCapsuleGeometry,
  createBubbleSpringState,
  createScrollNavState,
  stepBubbleSpring,
  stepScrollNavDirection,
} from './adaptiveNav';

test('scroll nav collapses after intentional downward scroll and ignores small jitter', () => {
  let state = createScrollNavState(0);
  // Small downward jitter below threshold should NOT collapse
  let r = stepScrollNavDirection(state, { scrollY: 18, scrollHeight: 1600, clientHeight: 800, suspended: false });
  assert.equal(r.next.compact, false);
  state = r.next;

  // Continue downward past 30px threshold (from 0 -> 50 -> 85)
  r = stepScrollNavDirection(state, { scrollY: 60, scrollHeight: 1600, clientHeight: 800, suspended: false });
  assert.equal(r.next.compact, true);
  assert.equal(r.changed, true);
  state = r.next;

  // Tiny upward wobble (< 16px) must NOT oscillate open
  r = stepScrollNavDirection(state, { scrollY: 52, scrollHeight: 1600, clientHeight: 800, suspended: false });
  assert.equal(r.next.compact, true);
  state = r.next;

  // Intentional upward scroll (>= 16px) expands smoothly
  r = stepScrollNavDirection(state, { scrollY: 32, scrollHeight: 1600, clientHeight: 800, suspended: false });
  assert.equal(r.next.compact, false);
  assert.equal(r.changed, true);
});

test('scroll nav restores near top, ignores short pages, overscroll, and suspended mode', () => {
  let state = { ...createScrollNavState(320), compact: true };
  // Short page expands automatically
  let r = stepScrollNavDirection(state, { scrollY: 10, scrollHeight: 820, clientHeight: 800, suspended: false });
  assert.equal(r.next.compact, false);

  // Suspended mode (drag/tour/modal) preserves compact flag and resets accumulators
  state = { ...createScrollNavState(200), compact: true };
  r = stepScrollNavDirection(state, { scrollY: 40, scrollHeight: 2000, clientHeight: 800, suspended: true });
  assert.equal(r.next.compact, true);
  assert.equal(r.changed, false);

  // Returning near top restores normal state immediately
  r = stepScrollNavDirection(state, {
    scrollY: DEFAULT_SCROLL_NAV_THRESHOLDS.topRestorePx - 4,
    scrollHeight: 2000,
    clientHeight: 800,
    suspended: false,
  });
  assert.equal(r.next.compact, false);

  // Negative overscroll clamps safely to 0 without NaN
  r = stepScrollNavDirection(createScrollNavState(100), {
    scrollY: -35,
    scrollHeight: 2000,
    clientHeight: 800,
    suspended: false,
  });
  assert.equal(r.next.compact, false);
  assert.equal(r.next.lastScrollY, 0);
});

test('bubble spring settles calmly to exact 0/1 bounds and snaps under reduced motion', () => {
  const spring = createBubbleSpringState(false);
  let alive = true;
  let frames = 0;
  while (alive && frames < 180) {
    alive = stepBubbleSpring(spring, true, 16, false);
    frames++;
  }
  assert.equal(alive, false);
  assert.equal(spring.progress, 1);
  assert.equal(spring.velocity, 0);

  // Reduced motion snaps immediately in 1 step
  const rmSpring = createBubbleSpringState(true);
  const rmAlive = stepBubbleSpring(rmSpring, false, 16, true);
  assert.equal(rmAlive, false);
  assert.equal(rmSpring.progress, 0);
});

test('adaptive capsule geometry maintains >=44px touch targets, 15-20% height reduction, and optical boosts', () => {
  const normal = computeAdaptiveCapsuleGeometry(0, 390);
  const compact = computeAdaptiveCapsuleGeometry(1, 390);

  assert.equal(normal.capsuleHeightPx, 58);
  assert.equal(compact.capsuleHeightPx, 48); // ~17.2% reduction
  assert.ok(compact.buttonHeightPx >= 44, 'Compact button height must remain >=44px');
  assert.ok(compact.capsuleWidthPx < normal.capsuleWidthPx, 'Compact width contracts moderately');
  assert.equal(normal.labelOpacity, 1);
  assert.equal(compact.labelOpacity, 0);
  assert.ok(compact.specularBoost > normal.specularBoost);
  assert.ok(compact.fresnelBoost > normal.fresnelBoost);
  assert.ok(compact.thicknessBoost > normal.thicknessBoost);

  // Narrow 320px phone still stays safely inside viewport
  const narrow = computeAdaptiveCapsuleGeometry(1, 320);
  assert.ok(narrow.capsuleWidthPx <= 308);
  assert.ok(narrow.buttonHeightPx >= 44);
});
