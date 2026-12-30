/**
 * SpendWise 2.2 — Intelligent Guided Tour Focus & Placement Engine
 * Pure, framework-free geometry & resolution helpers (unit-tested with node:test).
 */

export type TourViewportBand = 'mobile' | 'tablet' | 'desktop';
export type TourTargetKind = 'content' | 'navigation' | 'header';
export type TourPlacementSide = 'right' | 'left' | 'top' | 'bottom' | 'sheet-top' | 'sheet-bottom';

export interface TourRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface TourViewport {
  width: number;
  height: number;
  offsetTop?: number;
  offsetLeft?: number;
}

export interface TourChromeBounds {
  headerBottom: number;
  mainLeft: number;
  mobileNavTop: number;
  safeTop?: number;
  safeBottom?: number;
}

export interface TourElementCandidate<T = unknown> {
  ref: T;
  rect: TourRect;
  display: string;
  visibility: string;
  opacity: number;
}

export interface TourCardPlacementInput {
  band: TourViewportBand;
  viewport: TourViewport;
  chrome: TourChromeBounds;
  spotlight: TourRect | null;
  targetKind: TourTargetKind;
  measuredCardWidth: number;
  measuredCardHeight: number;
  preferredSide?: 'right' | 'left' | 'top' | 'bottom';
}

export interface TourCardPlacementResult {
  side: TourPlacementSide;
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  overlapArea: number;
}

/** Match app breakpoints strictly: mobile <768, tablet 768..1199, desktop >=1200 */
export function getTourViewportBand(width: number): TourViewportBand {
  if (width < 768) return 'mobile';
  if (width < 1200) return 'tablet';
  return 'desktop';
}

/** Returns the exact data-tour target ID for the active visible Liquid Glass navigation chrome */
export function getLiquidGlassTargetForBand(band: TourViewportBand): string {
  if (band === 'mobile') return 'nav-capsule';
  if (band === 'tablet') return 'nav-rail-glass';
  return 'nav-sidebar-glass';
}

/** Returns the matching axis for the live Liquid Glass navigation preview event */
export function getLiquidGlassPreviewAxis(band: TourViewportBand): 'x' | 'y' {
  return band === 'mobile' ? 'x' : 'y';
}

export function rectOverlapArea(a: TourRect, b: TourRect): number {
  const ix = Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left));
  const iy = Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
  return ix * iy;
}

export function clampNumber(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Selects the best genuinely visible candidate among matching [data-tour="..."] elements.
 * Skips display:none, visibility:hidden, opacity:0, and collapsed zero-size duplicates.
 */
export function resolveVisibleTourTarget<T>(
  candidates: TourElementCandidate<T>[],
  viewport: TourViewport
): TourElementCandidate<T> | null {
  const vpLeft = viewport.offsetLeft ?? 0;
  const vpTop = viewport.offsetTop ?? 0;
  const vpRect: TourRect = { top: vpTop, left: vpLeft, width: viewport.width, height: viewport.height };

  let best: TourElementCandidate<T> | null = null;
  let bestScore = -1;

  for (const c of candidates) {
    if (c.display === 'none' || c.visibility === 'hidden' || c.visibility === 'collapse') continue;
    if (c.opacity <= 0.01) continue;
    if (c.rect.width < 4 || c.rect.height < 4) continue;

    const visArea = rectOverlapArea(c.rect, vpRect);
    const totalArea = c.rect.width * c.rect.height;
    // Prefer candidates that actually intersect the viewport; fall back to largest non-zero offscreen candidate
    // so scrollIntoView can still bring it on-screen.
    const score = visArea > 0 ? 1_000_000 + visArea : totalArea * 0.01;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  return best;
}

/**
 * Confirms a target has meaningful visible geometry inside the unobstructed viewport bounds
 * before the guided tour marks it as explored.
 */
export function isRectMostlyVisibleInViewport(
  rect: TourRect | null,
  viewport: TourViewport,
  chrome: TourChromeBounds,
  kind: TourTargetKind,
  minRatio = 0.25
): boolean {
  if (!rect || rect.width < 12 || rect.height < 12) return false;
  const vpLeft = viewport.offsetLeft ?? 0;
  const vpTop = viewport.offsetTop ?? 0;
  const band = getTourViewportBand(viewport.width);

  const minTop = kind === 'header' || kind === 'navigation' ? vpTop : Math.max(vpTop, chrome.headerBottom);
  const maxBottom =
    kind === 'navigation' || band !== 'mobile'
      ? vpTop + viewport.height
      : Math.min(vpTop + viewport.height, chrome.mobileNavTop);

  const safeRect: TourRect = {
    top: minTop,
    left: vpLeft,
    width: Math.max(0, viewport.width),
    height: Math.max(0, maxBottom - minTop),
  };

  const overlap = rectOverlapArea(rect, safeRect);
  if (overlap < 12 * 12) return false;

  // For tall sections larger than the visible viewport, require covering at least 35% of safe viewport height
  // or minRatio of the element itself, whichever is smaller.
  const elemArea = rect.width * rect.height;
  const maxVisiblePossible = Math.min(elemArea, safeRect.width * safeRect.height);
  if (maxVisiblePossible <= 0) return false;

  return overlap / maxVisiblePossible >= minRatio;
}

/**
 * Computes clamped spotlight bounds with comfortable breathing room.
 * Bypasses header/mobile-dock chrome exclusions when the target IS navigation or header chrome.
 */
export function computeSpotlightRect(
  targetRect: TourRect | null,
  viewport: TourViewport,
  chrome: TourChromeBounds,
  kind: TourTargetKind,
  pad = 6
): TourRect | null {
  if (!targetRect || targetRect.width < 4 || targetRect.height < 4) return null;

  const vpLeft = viewport.offsetLeft ?? 0;
  const vpTop = viewport.offsetTop ?? 0;
  const vpRight = vpLeft + viewport.width;
  const vpBottom = vpTop + viewport.height;
  const band = getTourViewportBand(viewport.width);

  const minTop =
    kind === 'header' || kind === 'navigation'
      ? vpTop + 2
      : Math.max(vpTop + 4, chrome.headerBottom > 0 ? chrome.headerBottom + 4 : vpTop + 4);
  const maxBottom =
    kind === 'navigation' || band !== 'mobile'
      ? vpBottom - 2
      : Math.min(vpBottom - 4, chrome.mobileNavTop - 4);
  const minLeft = vpLeft + 2;
  const maxRight = vpRight - 2;

  const top = Math.max(minTop, targetRect.top - pad);
  const left = Math.max(minLeft, targetRect.left - pad);
  const right = Math.min(maxRight, targetRect.left + targetRect.width + pad);
  const bottom = Math.min(maxBottom, targetRect.top + targetRect.height + pad);

  if (right - left < 16 || bottom - top < 16) return null;

  return {
    top,
    left,
    width: right - left,
    height: bottom - top,
  };
}

/** Determines scrollIntoView block hint; returns null for fixed chrome targets. */
export function getTourScrollBlock(
  targetHeight: number,
  safeViewportHeight: number,
  kind: TourTargetKind
): 'start' | 'center' | null {
  if (kind === 'navigation' || kind === 'header') return null;
  if (safeViewportHeight > 0 && targetHeight > safeViewportHeight * 0.72) {
    return 'start';
  }
  return 'center';
}

/**
 * Evaluates optimal non-overlapping placement for the explanation card across
 * mobile (upper/lower adaptive sheet), tablet, and desktop (4-sided floating panel).
 * Uses actual measured panel geometry and strictly clamps inside visualViewport.
 */
export function chooseTourCardPlacement(input: TourCardPlacementInput): TourCardPlacementResult {
  const { band, viewport, chrome, spotlight, targetKind, measuredCardWidth, measuredCardHeight, preferredSide } = input;
  const vpLeft = viewport.offsetLeft ?? 0;
  const vpTop = viewport.offsetTop ?? 0;
  const vpRight = vpLeft + viewport.width;
  const vpBottom = vpTop + viewport.height;
  const safeTop = vpTop + (chrome.safeTop ?? 0);
  const safeBottom = chrome.safeBottom ?? 0;
  const margin = band === 'mobile' ? 12 : 16;
  const gap = band === 'mobile' ? 12 : 14;

  if (band === 'mobile') {
    const width = Math.max(240, viewport.width - margin * 2);
    const left = vpLeft + margin;
    const dockClearTop =
      chrome.mobileNavTop < vpBottom - 16
        ? Math.max(safeTop + 160, chrome.mobileNavTop - 10)
        : vpBottom - Math.max(margin, safeBottom + 8);
    const isBottomNavTarget =
      targetKind === 'navigation' ||
      (spotlight !== null && spotlight.top + spotlight.height >= chrome.mobileNavTop - 18);

    const estH = clampNumber(measuredCardHeight || 260, 180, Math.max(200, viewport.height * 0.56));
    const isLandscapeShort = viewport.height < 480;

    if (isBottomNavTarget) {
      // Always keep the mobile explanation sheet cleanly above the floating bottom capsule.
      const maxH = clampNumber(
        (spotlight ? spotlight.top : chrome.mobileNavTop) - safeTop - margin - gap,
        160,
        Math.max(180, viewport.height - 130)
      );
      const renderedH = Math.min(estH, maxH);
      const top = Math.max(safeTop + margin, (spotlight ? spotlight.top : chrome.mobileNavTop) - gap - renderedH);
      return {
        side: 'sheet-top',
        top,
        left,
        width,
        maxHeight: maxH,
        overlapArea: spotlight ? rectOverlapArea({ top, left, width, height: renderedH }, spotlight) : 0,
      };
    }

    const bottomMaxH = clampNumber(
      dockClearTop - (safeTop + margin + 72),
      150,
      isLandscapeShort ? viewport.height * 0.52 : viewport.height * 0.48
    );
    const bottomRenderedH = Math.min(estH, bottomMaxH);
    const bottomTop = Math.max(safeTop + margin, dockClearTop - bottomRenderedH);
    const bottomBox: TourRect = { top: bottomTop, left, width, height: bottomRenderedH };

    const topAnchor = targetKind === 'header' ? Math.max(safeTop + margin, chrome.headerBottom + gap) : safeTop + margin;
    const topMaxH = clampNumber(
      dockClearTop - topAnchor - 12,
      150,
      isLandscapeShort ? viewport.height * 0.52 : viewport.height * 0.46
    );
    const topRenderedH = Math.min(estH, topMaxH);
    const topBox: TourRect = { top: topAnchor, left, width, height: topRenderedH };

    const bottomOverlap = spotlight ? rectOverlapArea(bottomBox, spotlight) : 0;
    const topOverlap = spotlight ? rectOverlapArea(topBox, spotlight) : 0;

    // Prefer lower sheet unless it obscures significantly more of the target than upper sheet.
    // For header targets, always use lower sheet so the header stays unblocked.
    if (targetKind !== 'header' && spotlight && bottomOverlap > topOverlap + 1200) {
      return {
        side: 'sheet-top',
        top: topBox.top,
        left,
        width,
        maxHeight: topMaxH,
        overlapArea: topOverlap,
      };
    }

    return {
      side: 'sheet-bottom',
      top: bottomBox.top,
      left,
      width,
      maxHeight: bottomMaxH,
      overlapArea: bottomOverlap,
    };
  }

  // Tablet (768..1199) & Desktop (>=1200): 4-sided placement using actual measured panel size
  const minBoundTop = Math.max(safeTop + margin, targetKind === 'header' ? chrome.headerBottom + gap : vpTop + margin);
  const maxBoundBottom = vpBottom - margin - safeBottom;
  const maxBoundRight = vpRight - margin;
  const contentMinLeft =
    targetKind === 'navigation' ? vpLeft + margin : Math.max(vpLeft + margin, chrome.mainLeft + 8);
  const availH = Math.max(220, maxBoundBottom - minBoundTop);
  const defaultW = band === 'tablet' ? 336 : 368;
  const width = clampNumber(
    defaultW,
    290,
    Math.min(392, Math.max(290, viewport.width - margin * 2))
  );
  const height = clampNumber(measuredCardHeight > 0 ? measuredCardHeight : 330, 200, Math.min(availH, 540));

  const clampCandidate = (
    side: TourPlacementSide,
    rawLeft: number,
    rawTop: number,
    candMaxH = Math.min(availH, 560)
  ): TourCardPlacementResult => {
    const clampedLeft = clampNumber(rawLeft, vpLeft + margin, maxBoundRight - width);
    const clampedTop = clampNumber(rawTop, minBoundTop, maxBoundBottom - Math.min(height, candMaxH));
    const box: TourRect = { top: clampedTop, left: clampedLeft, width, height: Math.min(height, candMaxH) };
    return {
      side,
      top: clampedTop,
      left: clampedLeft,
      width,
      maxHeight: candMaxH,
      overlapArea: spotlight ? rectOverlapArea(box, spotlight) : 0,
    };
  };

  if (!spotlight) {
    return clampCandidate('right', maxBoundRight - width, maxBoundBottom - height);
  }

  const targetCenterY = spotlight.top + spotlight.height / 2;
  const targetCenterX = spotlight.left + spotlight.width / 2;
  const idealTop = clampNumber(targetCenterY - height / 2, minBoundTop, maxBoundBottom - height);
  const idealLeft = clampNumber(targetCenterX - width / 2, contentMinLeft, maxBoundRight - width);

  const candidates: TourCardPlacementResult[] = [
    // Direct 4-sided placements around the spotlight
    clampCandidate('right', spotlight.left + spotlight.width + gap, targetKind === 'navigation' ? Math.max(minBoundTop, spotlight.top + 8) : idealTop),
    clampCandidate('left', spotlight.left - width - gap, idealTop),
    clampCandidate('bottom', idealLeft, spotlight.top + spotlight.height + gap),
    clampCandidate('top', idealLeft, spotlight.top - height - gap),
    // Corner fallbacks inside content safe bounds
    clampCandidate('right', maxBoundRight - width, maxBoundBottom - height),
    clampCandidate('left', contentMinLeft, maxBoundBottom - height),
    clampCandidate('right', maxBoundRight - width, Math.max(minBoundTop, chrome.headerBottom + gap)),
    clampCandidate('left', contentMinLeft, Math.max(minBoundTop, chrome.headerBottom + gap)),
  ];

  // For navigation spotlight on tablet/desktop, strongly prefer placing immediately to its right
  // so the user watches the entire rail/sidebar unobstructed while reading beside it.
  if (targetKind === 'navigation') {
    const rightSpace = maxBoundRight - (spotlight.left + spotlight.width + gap);
    if (rightSpace >= Math.min(width, 290)) {
      const sideRight = candidates[0];
      if (sideRight.overlapArea === 0) return sideRight;
    }
  }

  let best = candidates[0];
  let bestScore = Number.POSITIVE_INFINITY;

  const sideOrder: Record<TourPlacementSide, number> = {
    right: preferredSide === 'right' ? 0 : 1,
    left: preferredSide === 'left' ? 0 : 2,
    bottom: preferredSide === 'bottom' ? 0 : 3,
    top: preferredSide === 'top' ? 0 : 4,
    'sheet-bottom': 5,
    'sheet-top': 6,
  };

  for (const c of candidates) {
    // Heavily penalize any overlap with the spotlight target; secondary tie-break favors cleaner side + proximity
    const boxCenterX = c.left + c.width / 2;
    const boxCenterY = c.top + Math.min(height, c.maxHeight) / 2;
    const dist = Math.hypot(boxCenterX - targetCenterX, boxCenterY - targetCenterY);
    const outOfContentPenalty =
      targetKind !== 'navigation' && c.left < contentMinLeft - 2 ? 25000 : 0;
    const score = c.overlapArea * 100 + outOfContentPenalty + sideOrder[c.side] * 180 + dist * 0.25;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }

  return best;
}

/**
 * Generates a short, bounded, non-destructive optical lens preview sequence
 * visiting visible destinations and returning to the currently active page.
 */
export function buildLiquidGlassPreviewSequence(
  activeId: string,
  itemIds: string[],
  maxHops = 3
): string[] {
  if (itemIds.length <= 1) return [];
  const activeIdx = itemIds.indexOf(activeId);
  const startIdx = activeIdx >= 0 ? activeIdx : 0;
  const resolvedActive = itemIds[startIdx];
  const hops: string[] = [];

  // Choose well-spaced visible destinations so the motion clearly shows optical stretch & glide
  const otherIndices: number[] = [];
  for (let offset = 1; offset < itemIds.length; offset++) {
    otherIndices.push((startIdx + offset) % itemIds.length);
  }
  const stride = Math.max(1, Math.floor(otherIndices.length / Math.max(1, maxHops)));
  const picked = new Set<string>();
  for (let i = 0; i < otherIndices.length && hops.length < maxHops; i += stride) {
    const id = itemIds[otherIndices[i]];
    if (id !== resolvedActive && !picked.has(id)) {
      picked.add(id);
      hops.push(id);
    }
  }
  if (hops.length === 0 && otherIndices.length > 0) {
    hops.push(itemIds[otherIndices[0]]);
  }
  hops.push(resolvedActive);
  return hops;
}
