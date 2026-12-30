import test from 'node:test';
import assert from 'node:assert/strict';
import { computeNavItemEmphasis, normalizeSidebarMode, resolveSidebarCollapsed } from './navSync';

test('computeNavItemEmphasis transfers weight, color, and scale smoothly as lens crosses between tabs', () => {
  const slotA = 50;
  const slotB = 150;
  const common = {
    lensSize: 80,
    slotSize: 80,
    lift: 0.6,
    isDark: false,
    reducedMotion: false,
    lensVisible: true,
    isCommittedActive: false,
  };

  // Lens centered on A: A is emphasized, B is calm
  const aAtA = computeNavItemEmphasis({ ...common, slotCenter: slotA, lensCenter: slotA, isCommittedActive: true });
  const bAtA = computeNavItemEmphasis({ ...common, slotCenter: slotB, lensCenter: slotA, isCommittedActive: false });
  assert.ok(aAtA.progress > 0.99);
  assert.equal(aAtA.fontWeight, 650);
  assert.ok(bAtA.progress < 0.05);
  assert.equal(bAtA.fontWeight, 490);

  // Lens halfway between A and B: both share balanced intermediate emphasis during drag!
  const mid = (slotA + slotB) / 2;
  const aMid = computeNavItemEmphasis({ ...common, slotCenter: slotA, lensCenter: mid, isCommittedActive: true });
  const bMid = computeNavItemEmphasis({ ...common, slotCenter: slotB, lensCenter: mid, isCommittedActive: false });
  assert.ok(Math.abs(aMid.progress - bMid.progress) < 0.01);
  assert.ok(aMid.fontWeight > 490 && aMid.fontWeight < 650);
  assert.equal(aMid.color, bMid.color);

  // Lens reaches B BEFORE React commits activeId -> B is ALREADY bold with zero delayed bolding!
  const aAtB = computeNavItemEmphasis({ ...common, slotCenter: slotA, lensCenter: slotB, isCommittedActive: true });
  const bAtB = computeNavItemEmphasis({ ...common, slotCenter: slotB, lensCenter: slotB, isCommittedActive: false });
  assert.ok(bAtB.progress > 0.99);
  assert.equal(bAtB.fontWeight, 650);
  assert.ok(bAtB.iconStrokeWidth > 2.2);
  assert.ok(aAtB.progress < 0.05);
  assert.equal(aAtB.fontWeight, 490);
});

test('computeNavItemEmphasis respects Reduced Motion and keeps scales at 1.0', () => {
  const active = computeNavItemEmphasis({
    slotCenter: 50,
    lensCenter: 150,
    lensSize: 80,
    slotSize: 80,
    lift: 1,
    isDark: true,
    reducedMotion: true,
    lensVisible: true,
    isCommittedActive: true,
  });
  assert.equal(active.progress, 1);
  assert.equal(active.fontWeight, 650);
  assert.equal(active.labelScale, 1);
  assert.equal(active.iconScale, 1);
});

test('normalizeSidebarMode migrates legacy sidebarCollapsed cleanly', () => {
  assert.equal(normalizeSidebarMode('auto', true), 'auto');
  assert.equal(normalizeSidebarMode('expanded', true), 'expanded');
  assert.equal(normalizeSidebarMode('compact', false), 'compact');
  assert.equal(normalizeSidebarMode(undefined, true), 'compact');
  assert.equal(normalizeSidebarMode(undefined, false), 'auto');
});

test('resolveSidebarCollapsed honors pinned modes on desktop and adaptive rail on tablet', () => {
  assert.equal(resolveSidebarCollapsed({ mode: 'expanded', isTabletBand: false, autoCollapsed: true, tabletExpanded: false }), false);
  assert.equal(resolveSidebarCollapsed({ mode: 'compact', isTabletBand: false, autoCollapsed: false, tabletExpanded: true }), true);
  assert.equal(resolveSidebarCollapsed({ mode: 'auto', isTabletBand: false, autoCollapsed: true, tabletExpanded: false }), true);
  assert.equal(resolveSidebarCollapsed({ mode: 'auto', isTabletBand: false, autoCollapsed: false, tabletExpanded: false }), false);

  // Tablet starts compact to protect dashboard space unless explicitly expanded
  assert.equal(resolveSidebarCollapsed({ mode: 'auto', isTabletBand: true, autoCollapsed: false, tabletExpanded: false }), true);
  assert.equal(resolveSidebarCollapsed({ mode: 'auto', isTabletBand: true, autoCollapsed: false, tabletExpanded: true }), false);
  assert.equal(resolveSidebarCollapsed({ mode: 'expanded', isTabletBand: true, autoCollapsed: false, tabletExpanded: false }), true);
  assert.equal(resolveSidebarCollapsed({ mode: 'expanded', isTabletBand: true, autoCollapsed: false, tabletExpanded: true }), false);
});
