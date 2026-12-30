import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLiquidGlassPreviewSequence,
  chooseTourCardPlacement,
  computeSpotlightRect,
  getLiquidGlassPreviewAxis,
  getLiquidGlassTargetForBand,
  getTourScrollBlock,
  getTourViewportBand,
  isRectMostlyVisibleInViewport,
  rectOverlapArea,
  resolveVisibleTourTarget,
} from './tourEngine';

test('getTourViewportBand matches app breakpoints (<768, 768..1199, >=1200)', () => {
  assert.equal(getTourViewportBand(360), 'mobile');
  assert.equal(getTourViewportBand(390), 'mobile');
  assert.equal(getTourViewportBand(767), 'mobile');
  assert.equal(getTourViewportBand(768), 'tablet');
  assert.equal(getTourViewportBand(1024), 'tablet');
  assert.equal(getTourViewportBand(1199), 'tablet');
  assert.equal(getTourViewportBand(1200), 'desktop');
  assert.equal(getTourViewportBand(1440), 'desktop');
});

test('getLiquidGlassTargetForBand maps to actual visible navigation chrome', () => {
  assert.equal(getLiquidGlassTargetForBand('mobile'), 'nav-capsule');
  assert.equal(getLiquidGlassTargetForBand('tablet'), 'nav-rail-glass');
  assert.equal(getLiquidGlassTargetForBand('desktop'), 'nav-sidebar-glass');
  assert.equal(getLiquidGlassPreviewAxis('mobile'), 'x');
  assert.equal(getLiquidGlassPreviewAxis('tablet'), 'y');
  assert.equal(getLiquidGlassPreviewAxis('desktop'), 'y');
});

test('resolveVisibleTourTarget skips hidden duplicates and prefers visible target', () => {
  const hiddenMobile = {
    ref: 'mobile',
    rect: { top: 0, left: 0, width: 0, height: 0 },
    display: 'none',
    visibility: 'visible',
    opacity: 1,
  };
  const invisibleDup = {
    ref: 'hidden-opacity',
    rect: { top: 100, left: 20, width: 200, height: 60 },
    display: 'block',
    visibility: 'visible',
    opacity: 0,
  };
  const visibleDesktop = {
    ref: 'desktop',
    rect: { top: 120, left: 40, width: 320, height: 80 },
    display: 'flex',
    visibility: 'visible',
    opacity: 1,
  };

  const picked = resolveVisibleTourTarget(
    [hiddenMobile, invisibleDup, visibleDesktop],
    { width: 1440, height: 900 }
  );
  assert.equal(picked?.ref, 'desktop');
});

test('isRectMostlyVisibleInViewport rejects offscreen and zero-size targets', () => {
  const vp = { width: 390, height: 844 };
  const chrome = { headerBottom: 64, mainLeft: 0, mobileNavTop: 760 };

  assert.equal(
    isRectMostlyVisibleInViewport({ top: 0, left: 0, width: 0, height: 0 }, vp, chrome, 'content'),
    false
  );
  assert.equal(
    isRectMostlyVisibleInViewport({ top: 1200, left: 16, width: 358, height: 180 }, vp, chrome, 'content'),
    false
  );
  assert.equal(
    isRectMostlyVisibleInViewport({ top: 200, left: 16, width: 358, height: 180 }, vp, chrome, 'content'),
    true
  );
  // Bottom capsule is considered visible for kind='navigation' even below mobileNavTop
  assert.equal(
    isRectMostlyVisibleInViewport({ top: 772, left: 10, width: 370, height: 58 }, vp, chrome, 'navigation'),
    true
  );
});

test('computeSpotlightRect bypasses chrome clipping for navigation and header targets', () => {
  const mobileVp = { width: 390, height: 844 };
  const chrome = { headerBottom: 64, mainLeft: 0, mobileNavTop: 760 };

  // Content target gets clipped above mobile nav
  const contentSpot = computeSpotlightRect(
    { top: 700, left: 16, width: 358, height: 120 },
    mobileVp,
    chrome,
    'content'
  );
  assert.ok(contentSpot);
  assert.ok(contentSpot.top + contentSpot.height <= chrome.mobileNavTop);

  // Navigation capsule target is NOT clipped out by mobileNavTop
  const navSpot = computeSpotlightRect(
    { top: 772, left: 10, width: 370, height: 58 },
    mobileVp,
    chrome,
    'navigation'
  );
  assert.ok(navSpot);
  assert.ok(navSpot.top >= 764 && navSpot.height >= 58);

  // Header button target is NOT clipped out by headerBottom
  const headerSpot = computeSpotlightRect(
    { top: 14, left: 300, width: 40, height: 40 },
    mobileVp,
    chrome,
    'header'
  );
  assert.ok(headerSpot);
  assert.ok(headerSpot.top <= 14);
});

test('chooseTourCardPlacement keeps mobile explanation sheet strictly above nav-capsule', () => {
  const capsuleRect = { top: 766, left: 6, width: 378, height: 68 };
  const placement = chooseTourCardPlacement({
    band: 'mobile',
    viewport: { width: 390, height: 844 },
    chrome: { headerBottom: 64, mainLeft: 0, mobileNavTop: 766, safeTop: 0, safeBottom: 0 },
    spotlight: capsuleRect,
    targetKind: 'navigation',
    measuredCardWidth: 366,
    measuredCardHeight: 280,
  });

  assert.equal(placement.side, 'sheet-top');
  assert.equal(placement.overlapArea, 0);
  assert.ok(placement.top + Math.min(280, placement.maxHeight) <= capsuleRect.top);
});

test('chooseTourCardPlacement puts tablet/desktop panel beside sidebar/rail with zero overlap', () => {
  const sidebarRect = { top: 10, left: 10, width: 260, height: 880 };
  const desktopPlacement = chooseTourCardPlacement({
    band: 'desktop',
    viewport: { width: 1440, height: 900 },
    chrome: { headerBottom: 72, mainLeft: 280, mobileNavTop: 900 },
    spotlight: sidebarRect,
    targetKind: 'navigation',
    measuredCardWidth: 384,
    measuredCardHeight: 340,
  });
  assert.equal(desktopPlacement.side, 'right');
  assert.equal(desktopPlacement.overlapArea, 0);
  assert.ok(desktopPlacement.left >= sidebarRect.left + sidebarRect.width);

  const railRect = { top: 6, left: 6, width: 84, height: 1012 };
  const tabletPlacement = chooseTourCardPlacement({
    band: 'tablet',
    viewport: { width: 768, height: 1024 },
    chrome: { headerBottom: 68, mainLeft: 96, mobileNavTop: 1024 },
    spotlight: railRect,
    targetKind: 'navigation',
    measuredCardWidth: 356,
    measuredCardHeight: 320,
  });
  assert.equal(tabletPlacement.side, 'right');
  assert.equal(tabletPlacement.overlapArea, 0);
  assert.ok(tabletPlacement.left >= railRect.left + railRect.width);
});

test('chooseTourCardPlacement avoids obscuring bottom-right content on desktop using 4-sided scoring', () => {
  const target = { top: 480, left: 960, width: 420, height: 340 };
  const placement = chooseTourCardPlacement({
    band: 'desktop',
    viewport: { width: 1440, height: 900 },
    chrome: { headerBottom: 72, mainLeft: 280, mobileNavTop: 900 },
    spotlight: target,
    targetKind: 'content',
    measuredCardWidth: 380,
    measuredCardHeight: 300,
  });
  assert.equal(placement.overlapArea, 0);
  assert.equal(
    rectOverlapArea(
      { top: placement.top, left: placement.left, width: placement.width, height: 300 },
      target
    ),
    0
  );
});

test('getTourScrollBlock skips scrolling for fixed chrome and aligns tall sections to start', () => {
  assert.equal(getTourScrollBlock(60, 700, 'navigation'), null);
  assert.equal(getTourScrollBlock(40, 700, 'header'), null);
  assert.equal(getTourScrollBlock(600, 700, 'content'), 'start');
  assert.equal(getTourScrollBlock(240, 700, 'content'), 'center');
});

test('buildLiquidGlassPreviewSequence visits distinct destinations and returns to activeId', () => {
  const items = ['overview', 'transactions', 'budgets', 'analytics', 'settings'];
  const seq = buildLiquidGlassPreviewSequence('overview', items, 3);
  assert.ok(seq.length >= 2);
  assert.equal(seq[seq.length - 1], 'overview');
  // No consecutive duplicates
  for (let i = 1; i < seq.length; i++) {
    assert.notEqual(seq[i], seq[i - 1]);
  }
  assert.equal(buildLiquidGlassPreviewSequence('overview', ['overview'], 3).length, 0);
});
