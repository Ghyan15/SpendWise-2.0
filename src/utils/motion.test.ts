import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MOTION_DURATION,
  computeTransitionMs,
  easeOutCubic,
  interpolateMinorDisplay,
  isMobilePrimaryDestination,
  shouldAnimateAmountChange,
  shouldSwipeDismissDrawer,
} from './motion';

describe('motion tokens and helpers', () => {
  it('collapses transition durations to 0 when reduced motion is enabled', () => {
    assert.equal(computeTransitionMs(MOTION_DURATION.modal, true), 0);
    assert.equal(computeTransitionMs(MOTION_DURATION.sidebar, true), 0);
    assert.equal(computeTransitionMs(MOTION_DURATION.page, false), MOTION_DURATION.page);
    assert.equal(computeTransitionMs(0, false), 0);
    assert.equal(computeTransitionMs(-50, false), 0);
  });

  it('keeps motion duration ranges within Final Master Refinement V2 calm motion bands', () => {
    assert.ok(MOTION_DURATION.micro >= 90 && MOTION_DURATION.micro <= 160);
    assert.ok(MOTION_DURATION.button >= 100 && MOTION_DURATION.button <= 160);
    assert.ok(MOTION_DURATION.tooltip >= 150 && MOTION_DURATION.tooltip <= 220);
    assert.ok(MOTION_DURATION.dropdown >= 220 && MOTION_DURATION.dropdown <= 320);
    assert.ok(MOTION_DURATION.page >= 200 && MOTION_DURATION.page <= 320);
    assert.ok(MOTION_DURATION.notification >= 300 && MOTION_DURATION.notification <= 420);
    assert.ok(MOTION_DURATION.modal >= 300 && MOTION_DURATION.modal <= 420);
    assert.ok(MOTION_DURATION.sidebar >= 320 && MOTION_DURATION.sidebar <= 450);
    assert.ok(MOTION_DURATION.capsule >= 300 && MOTION_DURATION.capsule <= 450);
    assert.ok(MOTION_DURATION.sheet >= 300 && MOTION_DURATION.sheet <= 420);
    assert.ok(MOTION_DURATION.theme >= 350 && MOTION_DURATION.theme <= 500);
  });

  it('interpolates display amounts smoothly and snaps to exact final minor units', () => {
    assert.equal(easeOutCubic(0), 0);
    assert.equal(easeOutCubic(1), 1);
    assert.ok(easeOutCubic(0.5) > 0.5);

    assert.equal(interpolateMinorDisplay(10000, 20000, 0), 10000);
    assert.equal(interpolateMinorDisplay(10000, 20000, 1), 20000);
    const mid = interpolateMinorDisplay(10000, 20000, 0.5);
    assert.ok(mid > 15000 && mid < 20000);
    assert.equal(interpolateMinorDisplay(12345, -67890, 1), -67890);
  });

  it('never animates amounts on mount, in privacy mode, or under reduced motion', () => {
    assert.equal(
      shouldAnimateAmountChange({ hasMounted: false, prevMinor: 0, nextMinor: 5000, privacyMode: false, reducedMotion: false }),
      false
    );
    assert.equal(
      shouldAnimateAmountChange({ hasMounted: true, prevMinor: 1000, nextMinor: 5000, privacyMode: true, reducedMotion: false }),
      false
    );
    assert.equal(
      shouldAnimateAmountChange({ hasMounted: true, prevMinor: 1000, nextMinor: 5000, privacyMode: false, reducedMotion: true }),
      false
    );
    assert.equal(
      shouldAnimateAmountChange({ hasMounted: true, prevMinor: 5000, nextMinor: 5000, privacyMode: false, reducedMotion: false }),
      false
    );
    assert.equal(
      shouldAnimateAmountChange({ hasMounted: true, prevMinor: 1000, nextMinor: 5000, privacyMode: false, reducedMotion: false }),
      true
    );
  });

  it('classifies mobile drawer swipe-to-dismiss gestures without stealing scroll or edge back', () => {
    // Valid deliberate left swipe
    assert.equal(
      shouldSwipeDismissDrawer({ startX: 220, startY: 200, endX: 90, endY: 208, elapsedMs: 260, drawerWidth: 300 }),
      true
    );
    // Valid fast left flick
    assert.equal(
      shouldSwipeDismissDrawer({ startX: 200, startY: 300, endX: 140, endY: 305, elapsedMs: 90, drawerWidth: 300 }),
      true
    );
    // Rejected: starts in browser edge back zone
    assert.equal(
      shouldSwipeDismissDrawer({ startX: 8, startY: 200, endX: -80, endY: 200, elapsedMs: 200, drawerWidth: 300 }),
      false
    );
    // Rejected: vertical scrolling intent
    assert.equal(
      shouldSwipeDismissDrawer({ startX: 200, startY: 200, endX: 140, endY: 310, elapsedMs: 220, drawerWidth: 300 }),
      false
    );
    // Rejected: rightward drag
    assert.equal(
      shouldSwipeDismissDrawer({ startX: 120, startY: 200, endX: 240, endY: 200, elapsedMs: 200, drawerWidth: 300 }),
      false
    );
    // Rejected: tiny tap wobble
    assert.equal(
      shouldSwipeDismissDrawer({ startX: 200, startY: 200, endX: 185, endY: 200, elapsedMs: 120, drawerWidth: 300 }),
      false
    );
  });

  it('correctly separates primary mobile dock routes from secondary drawer tools', () => {
    assert.equal(isMobilePrimaryDestination('overview'), true);
    assert.equal(isMobilePrimaryDestination('transactions'), true);
    assert.equal(isMobilePrimaryDestination('budgets'), true);
    assert.equal(isMobilePrimaryDestination('analytics'), true);
    assert.equal(isMobilePrimaryDestination('settings'), true);

    assert.equal(isMobilePrimaryDestination('goals'), false);
    assert.equal(isMobilePrimaryDestination('subscriptions'), false);
    assert.equal(isMobilePrimaryDestination('calendar'), false);
  });
});
