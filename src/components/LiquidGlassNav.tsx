import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  ArrowLeftRight,
  PieChart,
  BarChart3,
  Settings,
} from 'lucide-react';
import { GlassAnimationRate, GlassOpticsMode, PageId } from '../types/finance';
import { glassLensClock } from '../utils/glassLensClock';
import {
  CLICK_SUPPRESS_WINDOW_MS,
  DRAG_THRESHOLD_PX,
  GlassOpticalControlsInput,
  LensRect,
  ResolvedOpticalQuality,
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
} from '../utils/glassOpticsPhysics';
import {
  GlassWebGLRenderer,
  LENS_CANVAS_PAD_PX,
  isWebGL2Available,
} from '../utils/glassWebGLRenderer';
import { computeNavItemEmphasis } from '../utils/navSync';
import {
  createBubbleSpringState,
  createScrollNavState,
  stepBubbleSpring,
  stepScrollNavDirection,
} from '../utils/adaptiveNav';

export interface SidebarItem {
  id: PageId;
  label: string;
  icon: typeof Home;
}

interface SidebarNavProps {
  items: SidebarItem[];
  activePage: PageId;
  collapsed: boolean;
  animationRate: GlassAnimationRate | null;
  opticsMode?: GlassOpticsMode;
  glassTransparency?: number;
  glassControls?: GlassOpticalControlsInput;
  isDark?: boolean;
  highContrast?: boolean;
  reducedTransparency?: boolean;
  lightweightEffects?: boolean;
  languageKey: string;
  testIdPrefix?: string;
  onSelect: (page: PageId) => void;
}

const MAX_PROXIMITY_SCALE = 1.11;

interface LensControllerOptions {
  axis: 'x' | 'y';
  itemIds: string[];
  activeId: string | null;
  animationRate: GlassAnimationRate | null;
  opticsMode: GlassOpticsMode;
  glassTransparency: number;
  glassControls?: GlassOpticalControlsInput;
  isDark: boolean;
  highContrast: boolean;
  reducedTransparency: boolean;
  lightweightEffects: boolean;
  layoutKey: string;
  onCommit: (id: string) => void;
}

/**
 * Shared optical Amethyst Glass lens controller for horizontal phone dock,
 * mobile side drawer, tablet slim rail, and desktop expanded/collapsed sidebar.
 *
 * Key guarantees:
 * - Zero React re-renders per pointer move (all animation state lives in refs).
 * - Single shared requestAnimationFrame clock (`glassLensClock`), zero idle frames.
 * - Immune to mobile touch implicit-to-explicit pointer-capture transfer bug.
 * - Progressive WebGL2 SDF refraction + Fresnel specular + subtle dispersion with
 *   automatic CSS fallback on WebGL2 absence, context loss, or accessibility overrides.
 */
function useOpticalLensController(options: LensControllerOptions) {
  const {
    axis,
    itemIds,
    activeId,
    animationRate,
    opticsMode,
    glassTransparency,
    glassControls,
    isDark,
    highContrast,
    reducedTransparency,
    lightweightEffects,
    layoutKey,
    onCommit,
  } = options;

  const trackRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const iconRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const labelRefs = useRef<Array<HTMLSpanElement | null>>([]);

  const rendererRef = useRef<GlassWebGLRenderer | null>(null);
  const [webglReady, setWebglReady] = useState(false);
  const [webglInitFailed, setWebglInitFailed] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [isTrackVisible, setIsTrackVisible] = useState(false);
  const [perfDegraded, setPerfDegraded] = useState(() => glassLensClock.isPerfDegraded());
  const webglSupportedRef = useRef<boolean>(isWebGL2Available());

  const resolvedQuality: ResolvedOpticalQuality = resolveOpticalQuality(
    opticsMode,
    {
      webgl2Supported: webglSupportedRef.current && !webglInitFailed,
      contextLost,
      perfDegraded,
    },
    {
      reducedMotion: animationRate === null,
      reducedTransparency,
      highContrast,
      lightweightEffects,
    }
  );
  const useWebGL = resolvedQuality !== 'lightweight';
  // Keep the restoration listener attached while the CSS fallback is visible.
  const mountWebGL =
    useWebGL ||
    (contextLost &&
      !webglInitFailed &&
      opticsMode !== 'lightweight' &&
      !highContrast &&
      !reducedTransparency &&
      !lightweightEffects);

  // Live mirrors in refs so pointer handlers & rAF callbacks never read stale closures
  const slotsRef = useRef<LensRect[]>([]);
  const trackRectRef = useRef<DOMRect | null>(null);
  const isTrackVisibleRef = useRef(false);
  const rateRef = useRef<GlassAnimationRate | null>(animationRate);
  const qualityRef = useRef<ResolvedOpticalQuality>(resolvedQuality);
  const useWebGLRef = useRef<boolean>(useWebGL && webglReady);
  const activeIdRef = useRef<string | null>(activeId);
  const itemIdsRef = useRef<string[]>(itemIds);
  const onCommitRef = useRef(onCommit);
  const themeDarkRef = useRef(isDark);
  const transparencyRef = useRef(glassTransparency);
  const glassControlsRef = useRef<GlassOpticalControlsInput | undefined>(glassControls);
  const highContrastRef = useRef(highContrast);
  const reducedTransRef = useRef(reducedTransparency);

  const springRef = useRef(createInitialSpringState(0, 0));
  const targetPosRef = useRef(0);
  const targetSizeRef = useRef(0);
  const curCrossRef = useRef(0);
  const curCrossSizeRef = useRef(0);
  const hoverCoordRef = useRef<{ x: number; y: number } | null>(null);
  const dragStartCoordRef = useRef({ x: 0, y: 0 });
  const dragPointerGrabOffsetRef = useRef(0);
  const ownershipRef = useRef(createPointerOwnership());
  const iconScalesRef = useRef<number[]>([]);
  const lastStrokeRef = useRef<string[]>([]);
  const lastWeightRef = useRef<string[]>([]);
  const compactStateRef = useRef<{
    scaleX: number;
    scaleY: number;
    iconShiftY: number;
    labelOpacity: number;
    labelShiftY: number;
    slotW: number;
  } | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const initializedRef = useRef(false);
  const textureDirtyRef = useRef(true);
  const lastTextureKeyRef = useRef('');
  const windowFallbackCleanupRef = useRef<(() => void) | null>(null);

  activeIdRef.current = activeId;
  itemIdsRef.current = itemIds;
  onCommitRef.current = onCommit;
  rateRef.current = animationRate;
  qualityRef.current = resolvedQuality;
  themeDarkRef.current = isDark;
  transparencyRef.current = glassTransparency;
  glassControlsRef.current = glassControls;
  highContrastRef.current = highContrast;
  reducedTransRef.current = reducedTransparency;
  isTrackVisibleRef.current = isTrackVisible;
  useWebGLRef.current = useWebGL && webglReady && !contextLost;

  // Subscribe to global clock perf degradation for automatic quality fallback
  useEffect(() => {
    return glassLensClock.subscribePerfDegraded(setPerfDegraded);
  }, []);

  const syncTextureIfNeeded = useCallback((force = false) => {
    const renderer = rendererRef.current;
    const track = trackRef.current;
    if (!renderer || !track || !useWebGLRef.current || !renderer.isReady()) return;
    if (!force && !textureDirtyRef.current) return;

    const tr = track.getBoundingClientRect();
    // Absolute positioning starts at the padding box. Geometry and artwork
    // are both measured from the border box (1px on the phone dock).
    if (canvasRef.current) {
      canvasRef.current.style.left = `-${LENS_CANVAS_PAD_PX + track.clientLeft}px`;
      canvasRef.current.style.top = `-${LENS_CANVAS_PAD_PX + track.clientTop}px`;
    }
    if (tr.width <= 0 || tr.height <= 0) return;

    const destButtons = itemRefs.current.slice(0, itemIdsRef.current.length);
    const activeIdx = activeIdRef.current ? itemIdsRef.current.indexOf(activeIdRef.current) : -1;
    const activeBtn = activeIdx >= 0 ? destButtons[activeIdx] : null;

    renderer.syncArtworkTexture(
      {
        trackW: tr.width,
        trackH: tr.height,
        isDark: themeDarkRef.current,
        glassTransparency: transparencyRef.current,
        trackEl: track,
        destButtons,
        activeBtn,
      },
      qualityRef.current
    );
    textureDirtyRef.current = false;
  }, []);

  const renderVisualFrame = useCallback(() => {
    const s = springRef.current;
    const isReduced = rateRef.current === null;
    const size = s.size;
    const crossSize = curCrossSizeRef.current;
    const crossPos = curCrossRef.current;
    const opacity = size > 0 ? 1 : 0;

    const deformation = isReduced
      ? { scaleX: 1, scaleY: 1 }
      : computeDeformationScale(axis, s.lift, s.stretch, {
          x: s.pos, width: size, trackWidth: trackRectRef.current?.width ?? 0,
        });

    // Wide rows only have a few pixels of horizontal clearance.
    const scaleX = axis === 'y'
      ? Math.min(deformation.scaleX, 1 + 8 / Math.max(1, crossSize))
      : deformation.scaleX;
    const scaleY = deformation.scaleY;

    const speedNorm = Math.min(1, Math.abs(s.vel) / 1400);
    const opticalParams = computeOpticalParams({
      quality: qualityRef.current,
      lift: s.lift,
      speedNorm,
      glassTransparency: transparencyRef.current,
      isDark: themeDarkRef.current,
      reducedMotion: isReduced,
      highContrast: highContrastRef.current,
      reducedTransparency: reducedTransRef.current,
      glassControls: glassControlsRef.current,
    });

    const lensEl = lensRef.current;
    const canvasEl = canvasRef.current;
    const renderer = rendererRef.current;

    const rawX = axis === 'x' ? s.pos : crossPos;
    const rawY = axis === 'x' ? crossPos : s.pos;
    const rawW = axis === 'x' ? size : crossSize;
    const rawH = axis === 'x' ? crossSize : size;
    const cs = compactStateRef.current;
    const trW = trackRectRef.current?.width ?? 0;
    const trH = trackRectRef.current?.height ?? 0;
    const centerX = trW > 0 ? trW / 2 : rawX + rawW / 2;
    const centerY = trH > 0 ? trH / 2 : rawY + rawH / 2;
    const x =
      cs && axis === 'x'
        ? centerX + (rawX + rawW / 2 - centerX) * cs.scaleX - (rawW * cs.scaleX) / 2
        : rawX;
    const w = cs && axis === 'x' ? rawW * cs.scaleX : rawW;
    const h = cs && axis === 'x' ? Math.max(44, rawH * cs.scaleY) : rawH;
    const y =
      cs && axis === 'x'
        ? centerY - h / 2
        : rawY;

    let renderedWithWebGL = false;
    if (useWebGLRef.current && renderer && renderer.isReady()) {
      syncTextureIfNeeded(false);
      renderedWithWebGL = renderer.render({
        x,
        y,
        w,
        h,
        scaleX,
        scaleY,
        opacity,
        lift: isReduced ? 0 : Math.min(1, Math.max(0, s.lift)),
        lightX: s.lightX,
        lightY: s.lightY,
        touchX: s.touchX,
        touchY: s.touchY,
        params: opticalParams,
        isDark: themeDarkRef.current,
        glassTransparency: transparencyRef.current,
        compact: cs ?? undefined,
      });
    }

    if (canvasEl) {
      canvasEl.style.opacity = renderedWithWebGL ? '1' : '0';
      canvasEl.dataset.state = s.interaction;
      canvasEl.dataset.quality = renderedWithWebGL ? opticalParams.quality : 'lightweight';
      canvasEl.dataset.webgl = renderedWithWebGL ? 'true' : 'false';
      canvasEl.dataset.lifted = s.lift > 0.12 ? 'true' : 'false';
    }

    if (lensEl) {
      // Keep fallback CSS lens hidden when WebGL2 is actively rendering so there is never a double bubble
      lensEl.style.opacity = renderedWithWebGL ? '0' : String(opacity);
      // Size the fallback before rounding. A non-uniform CSS scale would
      // turn the round caps into ellipses while the glass is stretching.
      const width = Math.max(0, w * scaleX);
      const height = Math.max(0, h * scaleY);
      lensEl.style.width = `${width}px`;
      lensEl.style.height = `${height}px`;
      lensEl.style.transform = `translate3d(${x + (w - width) / 2}px, ${y + (h - height) / 2}px, 0)`;
      lensEl.dataset.lifted = s.lift > 0.12 ? 'true' : 'false';
      lensEl.dataset.state = s.interaction;
      lensEl.dataset.webgl = renderedWithWebGL ? 'true' : 'false';
      // Dynamic CSS reflection vector for Lightweight / non-WebGL fallback
      const sheenX = (50 + s.lightX * 32).toFixed(1);
      const sheenY = (18 + (s.lightY + 0.8) * 18).toFixed(1);
      lensEl.style.setProperty('--sw-lens-hx', `${sheenX}%`);
      lensEl.style.setProperty('--sw-lens-hy', `${sheenY}%`);
    }

    // Shared continuous visual progress system: drive lens, icon scale, label scale,
    // variable font weight, stroke width, and color from the exact same live lens center
    // every frame with ZERO delayed CSS transitions and ZERO post-settle snap.
    const slots = slotsRef.current;
    const isActiveInteraction = s.interaction === 'holding' || s.interaction === 'dragging';
    const lensCenter = s.pos + size / 2;
    const focusCenter =
      s.interaction === 'dragging'
        ? lensCenter
        : hoverCoordRef.current
        ? axis === 'x'
          ? hoverCoordRef.current.x
          : hoverCoordRef.current.y
        : lensCenter;
    const lensVisible = opacity > 0.01 && size > 0;
    const ids = itemIdsRef.current;
    const currentActiveId = activeIdRef.current;

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot) continue;
      const btnEl = itemRefs.current[i];
      const iconEl = iconRefs.current[i];
      const labelEl = labelRefs.current[i];
      const slotCenter = axis === 'x' ? slot.cx : slot.cy;
      const slotSize = axis === 'x' ? slot.w : slot.h;
      const isCommittedActive = ids[i] === currentActiveId;

      const emphasis = computeNavItemEmphasis({
        slotCenter,
        lensCenter,
        lensSize: size,
        slotSize,
        lift: s.lift,
        isDark: themeDarkRef.current,
        reducedMotion: isReduced,
        lensVisible,
        isCommittedActive,
      });

      if (btnEl) {
        btnEl.style.color = emphasis.color;
      }

      if (labelEl) {
        const nextW = String(emphasis.fontWeight);
        if (lastWeightRef.current[i] !== nextW) {
          lastWeightRef.current[i] = nextW;
          labelEl.style.fontWeight = nextW;
          labelEl.style.fontVariationSettings = `"wght" ${nextW}`;
        }
        labelEl.style.transform =
          !isReduced && Math.abs(emphasis.labelScale - 1) > 0.001
            ? `scale(${emphasis.labelScale.toFixed(4)})`
            : '';
      }

      if (iconEl) {
        const svgEl = iconEl.querySelector('svg');
        if (svgEl) {
          const nextSw = emphasis.iconStrokeWidth.toFixed(2);
          if (lastStrokeRef.current[i] !== nextSw) {
            lastStrokeRef.current[i] = nextSw;
            svgEl.setAttribute('stroke-width', nextSw);
          }
        }

        const shiftX =
          cs && axis === 'x' && cs.slotW > 0
            ? (i - 2) * cs.slotW * (cs.scaleX - 1)
            : 0;
        const shiftY = cs && axis === 'x' ? cs.iconShiftY : 0;
        const translatePart =
          Math.abs(shiftX) > 0.05 || Math.abs(shiftY) > 0.05
            ? `translate3d(${shiftX.toFixed(2)}px, ${shiftY.toFixed(2)}px, 0)`
            : '';

        if (isReduced) {
          iconEl.style.transform = translatePart;
          iconEl.style.filter = '';
          iconScalesRef.current[i] = 1;
        } else {
          const dist = Math.abs(slotCenter - focusCenter);
          const radius = Math.max(slot.w, slot.h) * 1.32;
          const prox = Math.max(0, 1 - dist / Math.max(1, radius));
          const boost = isActiveInteraction ? Math.pow(prox, 1.55) : prox * 0.45;
          const targetScale = Math.max(
            emphasis.iconScale,
            1 + (MAX_PROXIMITY_SCALE - 1) * boost
          );
          const prevScale = iconScalesRef.current[i] ?? 1;
          const nextScale = prevScale + (targetScale - prevScale) * 0.34;
          iconScalesRef.current[i] = nextScale;
          const activeScale = renderedWithWebGL ? emphasis.iconScale : nextScale;
          const scalePart =
            Math.abs(activeScale - 1) > 0.002 ? ` scale(${activeScale.toFixed(4)})` : '';
          iconEl.style.transform = `${translatePart}${scalePart}`.trim();
          iconEl.style.filter =
            !renderedWithWebGL && prox > 0.35 && isActiveInteraction
              ? `drop-shadow(0 2px 4px rgba(36,22,61,${(0.18 * prox).toFixed(2)}))`
              : '';
        }
      }
    }
  }, [axis, syncTextureIfNeeded]);

  // Mount/unmount WebGL2 renderer strictly based on `mountWebGL` tier AND actual breakpoint visibility
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!mountWebGL || !canvas || !isTrackVisible) {
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
      }
      setWebglReady(false);
      if (!isTrackVisible) {
        if (windowFallbackCleanupRef.current) {
          windowFallbackCleanupRef.current();
          windowFallbackCleanupRef.current = null;
        }
        if (unsubscribeRef.current) {
          unsubscribeRef.current();
          unsubscribeRef.current = null;
        }
      }
      renderVisualFrame();
      return;
    }

    const renderer = new GlassWebGLRenderer(canvas, (lost) => {
      setContextLost(lost);
      if (!lost) {
        textureDirtyRef.current = true;
        renderVisualFrame();
      }
    });
    rendererRef.current = renderer;
    const ready = renderer.isReady();
    if (ready) {
      webglSupportedRef.current = true;
      setWebglInitFailed(false);
      setContextLost(false);
      setWebglReady(true);
      useWebGLRef.current = true;
      textureDirtyRef.current = true;
      syncTextureIfNeeded(true);
      renderVisualFrame();
    } else {
      setWebglInitFailed(true);
      setWebglReady(false);
      useWebGLRef.current = false;
      renderVisualFrame();
    }

    return () => {
      renderer.dispose();
      if (rendererRef.current === renderer) {
        rendererRef.current = null;
      }
    };
  }, [mountWebGL, isTrackVisible, renderVisualFrame, syncTextureIfNeeded]);

  const computeLightTargets = useCallback(() => {
    const s = springRef.current;
    const hover = hoverCoordRef.current;
    const tr = trackRectRef.current;
    if (s.interaction === 'dragging') {
      // Dynamic light vector shifts gently with drag velocity + fingertip offset
      const velBias = Math.max(-0.55, Math.min(0.55, s.vel / 950));
      const lx =
        axis === 'x'
          ? Math.max(-0.9, Math.min(0.9, s.touchX * 0.55 + velBias * 0.55))
          : Math.max(-0.9, Math.min(0.9, s.touchX * 0.45 - 0.18));
      const ly =
        axis === 'y'
          ? Math.max(-0.9, Math.min(0.9, -0.45 + s.touchY * 0.4 + velBias * 0.35))
          : Math.max(-0.9, Math.min(0.9, -0.58 + s.touchY * 0.35));
      return { lx, ly };
    }
    if (s.interaction === 'holding') {
      return {
        lx: Math.max(-0.85, Math.min(0.85, s.touchX * 0.65)),
        ly: Math.max(-0.85, Math.min(0.85, -0.52 + s.touchY * 0.42)),
      };
    }
    if (hover && tr && tr.width > 0 && tr.height > 0) {
      const lx = ((hover.x / tr.width) - 0.5) * 1.15;
      const ly = ((hover.y / tr.height) - 0.5) * 0.8 - 0.45;
      return {
        lx: Math.max(-0.85, Math.min(0.85, lx)),
        ly: Math.max(-0.92, Math.min(0.25, ly)),
      };
    }
    return { lx: -0.25, ly: -0.78 };
  }, [axis]);

  const ensureClockRunning = useCallback(() => {
    const isReduced = rateRef.current === null;
    if (isReduced) {
      const s = springRef.current;
      stepLensSpring(
        s,
        {
          pos: targetPosRef.current,
          size: targetSizeRef.current,
          lift: 0,
          targetStretch: 0,
          lightX: -0.25,
          lightY: -0.78,
          touchGlow: 0,
          directFollow: false,
          reducedMotion: true,
        },
        16
      );
      renderVisualFrame();
      return;
    }

    if (unsubscribeRef.current) {
      glassLensClock.wake();
      return;
    }

    unsubscribeRef.current = glassLensClock.subscribe(
      (_now, dtMs) => {
        const s = springRef.current;
        const reducedNow = rateRef.current === null;
        const { lx, ly } = computeLightTargets();
        const isHolding = s.interaction === 'holding';
        const isDragging = s.interaction === 'dragging';

        const springAlive = stepLensSpring(
          s,
          {
            pos: targetPosRef.current,
            size: targetSizeRef.current,
            lift: isHolding || isDragging ? 1 : 0,
            targetStretch: isHolding ? 0.015 : 0,
            lightX: lx,
            lightY: ly,
            touchGlow: isHolding || isDragging ? 1 : 0,
            directFollow: isDragging,
            reducedMotion: reducedNow,
            motionIntensity: glassControlsRef.current?.motion,
          },
          dtMs
        );

        renderVisualFrame();

        let iconsMoving = false;
        if (!useWebGLRef.current && !reducedNow) {
          for (let i = 0; i < iconScalesRef.current.length; i++) {
            const slot = slotsRef.current[i];
            if (!slot) continue;
            const focusCenter =
              s.interaction === 'dragging'
                ? s.pos + s.size / 2
                : hoverCoordRef.current
                ? axis === 'x'
                  ? hoverCoordRef.current.x
                  : hoverCoordRef.current.y
                : s.pos + s.size / 2;
            const dist = Math.abs((axis === 'x' ? slot.cx : slot.cy) - focusCenter);
            const radius = Math.max(slot.w, slot.h) * 1.32;
            const prox = Math.max(0, 1 - dist / Math.max(1, radius));
            const expected =
              1 +
              (MAX_PROXIMITY_SCALE - 1) *
                (isHolding || isDragging ? Math.pow(prox, 1.55) : prox * 0.45);
            if (Math.abs((iconScalesRef.current[i] ?? 1) - expected) > 0.004) {
              iconsMoving = true;
              break;
            }
          }
        }

        const keepAlive = isDragging || isHolding || springAlive || iconsMoving;
        if (!keepAlive) {
          unsubscribeRef.current = null;
        }
        return keepAlive;
      },
      () => rateRef.current
    );
  }, [axis, computeLightTargets, renderVisualFrame]);

  // Immediately snap & halt animation whenever Reduced Motion activates
  useEffect(() => {
    if (animationRate === null) {
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
        unsubscribeRef.current = null;
      }
      stepLensSpring(
        springRef.current,
        {
          pos: targetPosRef.current,
          size: targetSizeRef.current,
          lift: 0,
          targetStretch: 0,
          lightX: -0.25,
          lightY: -0.78,
          touchGlow: 0,
          directFollow: false,
          reducedMotion: true,
        },
        16
      );
      renderVisualFrame();
    }
  }, [animationRate, renderVisualFrame]);

  const stopClockAndClearHover = useCallback(() => {
    if (unsubscribeRef.current) {
      unsubscribeRef.current();
      unsubscribeRef.current = null;
    }
    hoverCoordRef.current = null;
    for (let i = 0; i < iconRefs.current.length; i++) {
      const iconEl = iconRefs.current[i];
      if (iconEl) {
        iconEl.style.transform = '';
        iconEl.style.filter = '';
      }
      iconScalesRef.current[i] = 1;
    }
  }, []);

  const detachWindowFallback = useCallback(() => {
    if (windowFallbackCleanupRef.current) {
      windowFallbackCleanupRef.current();
      windowFallbackCleanupRef.current = null;
    }
  }, []);

  const settleBackToActive = useCallback(() => {
    detachWindowFallback();
    const ownership = ownershipRef.current;
    const activePointerId = ownership.activePointerId;
    const trackEl = trackRef.current;
    if (trackEl && ownership.hasOwnCapture && activePointerId !== null) {
      try {
        if (trackEl.hasPointerCapture(activePointerId)) {
          trackEl.releasePointerCapture(activePointerId);
        }
      } catch {
        // ignore synthetic event capture release quirks
      }
    }
    ownership.activePointerId = null;
    ownership.startedOnDest = false;
    ownership.isDragging = false;
    ownership.didDragMove = false;
    ownership.hasOwnCapture = false;
    hoverCoordRef.current = null;

    const idx = activeIdRef.current ? itemIdsRef.current.indexOf(activeIdRef.current) : -1;
    const targetSlot = idx >= 0 ? slotsRef.current[idx] : null;
    if (!targetSlot) {
      targetPosRef.current = 0;
      targetSizeRef.current = 0;
      resetLensToHidden(springRef.current);
      stopClockAndClearHover();
      renderVisualFrame();
      return;
    }

    targetPosRef.current = axis === 'x' ? targetSlot.x : targetSlot.y;
    targetSizeRef.current = axis === 'x' ? targetSlot.w : targetSlot.h;
    springRef.current.interaction = rateRef.current === null ? 'resting' : 'settling';
    ensureClockRunning();
  }, [axis, detachWindowFallback, ensureClockRunning, renderVisualFrame, stopClockAndClearHover]);

  const measure = useCallback(
    (snap = false, overrideActiveId?: string | null, markTextureDirty = true) => {
      const track = trackRef.current;
      if (!track) return;
      const trackRect = track.getBoundingClientRect();
      const visible = trackRect.width > 0 && trackRect.height > 0;
      isTrackVisibleRef.current = visible;
      setIsTrackVisible((prev) => (prev === visible ? prev : visible));
      if (!visible) {
        detachWindowFallback();
        const ownership = ownershipRef.current;
        ownership.activePointerId = null;
        ownership.startedOnDest = false;
        ownership.isDragging = false;
        ownership.didDragMove = false;
        ownership.hasOwnCapture = false;
        targetPosRef.current = 0;
        targetSizeRef.current = 0;
        resetLensToHidden(springRef.current);
        stopClockAndClearHover();
        renderVisualFrame();
        return;
      }
      trackRectRef.current = trackRect;

      const ids = itemIdsRef.current;
      const slots: LensRect[] = [];
      let activeSlot: LensRect | null = null;
      const resolvedActiveId = overrideActiveId !== undefined ? overrideActiveId : activeIdRef.current;

      for (let i = 0; i < ids.length; i++) {
        const el = itemRefs.current[i];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        const x = r.left - trackRect.left;
        const y = r.top - trackRect.top;
        const slot: LensRect = {
          id: ids[i],
          x,
          y,
          w: r.width,
          h: r.height,
          cx: x + r.width / 2,
          cy: y + r.height / 2,
          rectLeft: r.left,
          rectTop: r.top,
          rectRight: r.right,
          rectBottom: r.bottom,
        };
        slots.push(slot);
        if (ids[i] === resolvedActiveId) {
          activeSlot = slot;
        }
      }
      const prevTrack = trackRectRef.current;
      const prevSlots = slotsRef.current;
      const geometryChanged =
        !prevTrack ||
        Math.abs(prevTrack.width - trackRect.width) > 0.5 ||
        Math.abs(prevTrack.height - trackRect.height) > 0.5 ||
        prevSlots.length !== slots.length ||
        slots.some(
          (sl, idx) =>
            !prevSlots[idx] ||
            prevSlots[idx].id !== sl.id ||
            Math.abs(prevSlots[idx].x - sl.x) > 0.5 ||
            Math.abs(prevSlots[idx].y - sl.y) > 0.5 ||
            Math.abs(prevSlots[idx].w - sl.w) > 0.5 ||
            Math.abs(prevSlots[idx].h - sl.h) > 0.5
        );
      slotsRef.current = slots;
      // Lens artwork texture draws ALL destinations at uniform emphasized weight/stroke,
      // so only geometry/theme/font changes ever need to re-upload the GPU texture.
      if (geometryChanged || markTextureDirty) {
        textureDirtyRef.current = true;
      }

      if (activeSlot) {
        const nextPos = axis === 'x' ? activeSlot.x : activeSlot.y;
        const nextSize = axis === 'x' ? activeSlot.w : activeSlot.h;
        curCrossRef.current = axis === 'x' ? activeSlot.y : activeSlot.x;
        curCrossSizeRef.current = axis === 'x' ? activeSlot.h : activeSlot.w;

        const isDragging = ownershipRef.current.isDragging;
        if (!isDragging) {
          if (snap || !initializedRef.current || rateRef.current === null) {
            targetPosRef.current = nextPos;
            targetSizeRef.current = nextSize;
            springRef.current.glide = null;
            springRef.current.pos = nextPos;
            springRef.current.size = nextSize;
            springRef.current.vel = 0;
            springRef.current.sizeVel = 0;
            if (!initializedRef.current) {
              springRef.current.interaction = 'resting';
              springRef.current.lift = 0;
            }
            initializedRef.current = true;
            renderVisualFrame();
          } else if (
            Math.abs(targetPosRef.current - nextPos) > 0.5 ||
            Math.abs(targetSizeRef.current - nextSize) > 0.5
          ) {
            targetPosRef.current = nextPos;
            targetSizeRef.current = nextSize;
            // Native clicks, keyboard activation and navigation shortcuts
            // share the same glide. A completed drag already set its target.
            if (springRef.current.size > 0 && !ownershipRef.current.startedOnDest) {
              startLensGlide(springRef.current, nextPos, nextSize);
            }
            if (springRef.current.interaction === 'resting') {
              springRef.current.interaction = 'settling';
            }
            ensureClockRunning();
          } else {
            renderVisualFrame();
          }
        }
      } else if (!ownershipRef.current.startedOnDest && !ownershipRef.current.isDragging) {
        // Secondary page with no matching destination: stay completely hidden and idle.
        targetPosRef.current = 0;
        targetSizeRef.current = 0;
        resetLensToHidden(springRef.current);
        stopClockAndClearHover();
        renderVisualFrame();
      }
    },
    [axis, detachWindowFallback, ensureClockRunning, renderVisualFrame, stopClockAndClearHover]
  );

  const itemIdsKey = itemIds.join('|');

  const textureEnvKey = `${itemIdsKey}|${layoutKey}|${isDark ? 1 : 0}|${glassTransparency}|${resolvedQuality}|${webglReady ? 1 : 0}`;

  // Re-draw lens immediately when optical slider controls change (zero texture upload or GL context teardown)
  const glassControlsKey = `${glassControls?.reflection ?? 55}|${glassControls?.refraction ?? 60}|${glassControls?.depth ?? 55}|${glassControls?.magnification ?? 55}|${glassControls?.motion ?? 75}`;
  useEffect(() => {
    if (initializedRef.current && isTrackVisibleRef.current) {
      renderVisualFrame();
    }
  }, [glassControlsKey, renderVisualFrame]);

  // Re-measure & refresh synchronized artwork on layout, active item, theme, transparency, or quality shifts.
  // When only activeId shifts during a tap glide, keep existing artwork texture intact until settled.
  useLayoutEffect(() => {
    const envChanged = lastTextureKeyRef.current !== textureEnvKey;
    lastTextureKeyRef.current = textureEnvKey;
    measure(!initializedRef.current, activeId, envChanged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, textureEnvKey, measure]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let lastW = Math.round(trackRectRef.current?.width ?? 0);
    let lastH = Math.round(trackRectRef.current?.height ?? 0);

    const onLayoutShift = () => {
      const r = track.getBoundingClientRect();
      const nw = Math.round(r.width);
      const nh = Math.round(r.height);
      if (nw === lastW && nh === lastH) return;
      lastW = nw;
      lastH = nh;
      if (ownershipRef.current.startedOnDest || ownershipRef.current.isDragging) {
        settleBackToActive();
      }
      textureDirtyRef.current = true;
      measure(true);
    };
    const onOrientationChange = () => {
      if (ownershipRef.current.startedOnDest || ownershipRef.current.isDragging) {
        settleBackToActive();
      }
      const r = track.getBoundingClientRect();
      lastW = Math.round(r.width);
      lastH = Math.round(r.height);
      textureDirtyRef.current = true;
      measure(true);
    };
    const onWindowBlur = () => {
      if (ownershipRef.current.startedOnDest || ownershipRef.current.isDragging) {
        settleBackToActive();
      }
    };
    const onVisibilityChange = () => {
      if (
        typeof document !== 'undefined' &&
        document.hidden &&
        (ownershipRef.current.startedOnDest || ownershipRef.current.isDragging)
      ) {
        settleBackToActive();
      }
    };

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onLayoutShift) : null;
    ro?.observe(track);
    window.addEventListener('resize', onLayoutShift, { passive: true });
    window.addEventListener('orientationchange', onOrientationChange, { passive: true });
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    // Pointer-down remeasures viewport coordinates. Scrolling alone does
    // not invalidate track-local artwork or interrupt a settling spring.

    let fontsCancelled = false;
    const onFontsLoaded = () => {
      if (!fontsCancelled && isTrackVisibleRef.current) {
        textureDirtyRef.current = true;
        renderVisualFrame();
      }
    };
    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.ready?.then(onFontsLoaded);
      document.fonts.addEventListener?.('loadingdone', onFontsLoaded);
    }

    return () => {
      fontsCancelled = true;
      if (typeof document !== 'undefined' && document.fonts) {
        document.fonts.removeEventListener?.('loadingdone', onFontsLoaded);
      }
      ro?.disconnect();
      window.removeEventListener('resize', onLayoutShift);
      window.removeEventListener('orientationchange', onOrientationChange);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      detachWindowFallback();
      stopClockAndClearHover();
    };
  }, [detachWindowFallback, measure, renderVisualFrame, settleBackToActive, stopClockAndClearHover]);

  const updateTouchLocal = useCallback(
    (clientX: number, clientY: number) => {
      const tr = trackRectRef.current;
      if (!tr) return;
      const s = springRef.current;
      const pos = s.interaction === 'dragging' || s.interaction === 'holding' ? targetPosRef.current : s.pos;
      const lensX = axis === 'x' ? pos : curCrossRef.current;
      const lensY = axis === 'x' ? curCrossRef.current : pos;
      const lensW = axis === 'x' ? s.size : curCrossSizeRef.current;
      const lensH = axis === 'x' ? curCrossSizeRef.current : s.size;
      const lx = clientX - tr.left;
      const ly = clientY - tr.top;
      s.touchX = Math.max(-1, Math.min(1, ((lx - (lensX + lensW / 2)) / Math.max(12, lensW / 2))));
      s.touchY = Math.max(-1, Math.min(1, ((ly - (lensY + lensH / 2)) / Math.max(12, lensH / 2))));
    },
    [axis]
  );

  const handleDragMoveCoord = useCallback(
    (clientX: number, clientY: number) => {
      const tr = trackRectRef.current;
      const slots = slotsRef.current;
      if (!tr || slots.length === 0) return;
      const first = slots[0];
      const last = slots[slots.length - 1];
      const minPos = axis === 'x' ? first.x : first.y;
      const maxPos =
        axis === 'x'
          ? last.x + last.w - springRef.current.size
          : last.y + last.h - springRef.current.size;
      const localCoord = axis === 'x' ? clientX - tr.left : clientY - tr.top;
      const nextPos = Math.max(
        minPos,
        Math.min(maxPos, localCoord - dragPointerGrabOffsetRef.current)
      );
      targetPosRef.current = nextPos;
      hoverCoordRef.current = { x: clientX - tr.left, y: clientY - tr.top };
      updateTouchLocal(clientX, clientY);
      ensureClockRunning();
    },
    [axis, ensureClockRunning, updateTouchLocal]
  );

  const completePointerRelease = useCallback(
    (clientX: number, clientY: number, currentTarget: HTMLDivElement | null, pointerId: number) => {
      detachWindowFallback();
      const ownership = ownershipRef.current;
      if (ownership.activePointerId !== pointerId || !ownership.startedOnDest) return;

      const wasDrag = ownership.didDragMove;
      if (currentTarget && ownership.hasOwnCapture) {
        try {
          if (currentTarget.hasPointerCapture(pointerId)) {
            currentTarget.releasePointerCapture(pointerId);
          }
        } catch {
          // ignore synthetic event capture release quirks
        }
      }
      ownership.hasOwnCapture = false;

      if (wasDrag) {
        // Prevent any delayed synthetic click on origin tab, destination tab, OR + Add button!
        ownership.suppressClicksUntil = performance.now() + CLICK_SUPPRESS_WINDOW_MS;

        const trackRect = trackRef.current?.getBoundingClientRect() ?? null;
        const freshSlots = slotsRef.current.map((slot) => {
          const idx = itemIdsRef.current.indexOf(slot.id);
          const el = idx >= 0 ? itemRefs.current[idx] : null;
          const r = el ? el.getBoundingClientRect() : null;
          return {
            id: slot.id,
            left: r ? r.left : slot.rectLeft,
            top: r ? r.top : slot.rectTop,
            right: r ? r.right : slot.rectRight,
            bottom: r ? r.bottom : slot.rectBottom,
          };
        });

        // Strict X & Y bounds check: dragging across + Add or releasing outside restores original selection
        const matchedId = findDestinationAtPoint(clientX, clientY, trackRect, freshSlots, 4);
        ownership.activePointerId = null;
        ownership.startedOnDest = false;
        ownership.isDragging = false;
        ownership.didDragMove = false;
        hoverCoordRef.current = null;

        if (matchedId) {
          const slot = slotsRef.current.find((s) => s.id === matchedId);
          if (slot && matchedId !== activeIdRef.current) {
            targetPosRef.current = axis === 'x' ? slot.x : slot.y;
            targetSizeRef.current = axis === 'x' ? slot.w : slot.h;
            springRef.current.interaction = rateRef.current === null ? 'resting' : 'settling';
            onCommitRef.current(matchedId);
            ensureClockRunning();
            return;
          }
        }
      }

      settleBackToActive();
    },
    [axis, detachWindowFallback, ensureClockRunning, settleBackToActive]
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const targetEl = e.target as HTMLElement | null;
      const tabBtn = targetEl?.closest<HTMLButtonElement>('[data-nav-dest="true"]');
      if (!tabBtn) {
        // Ignore drags starting on + Add or track padding
        return;
      }

      // Track only one active pointer at a time
      const ownership = ownershipRef.current;
      if (ownership.activePointerId !== null && ownership.activePointerId !== e.pointerId) {
        return;
      }

      // A fresh destination press is not a delayed click from a previous swipe.
      ownership.suppressClicksUntil = 0;
      // Refresh cached slot rects once at gesture start without forcing an unnecessary texImage2D
      measure(false, undefined, false);
      ownership.activePointerId = e.pointerId;
      ownership.startedOnDest = true;
      ownership.isDragging = false;
      ownership.didDragMove = false;
      ownership.hasOwnCapture = false;
      dragStartCoordRef.current = { x: e.clientX, y: e.clientY };

      // Immediate touch acknowledgment — zero artificial hold delay!
      const s = springRef.current;
      s.interaction = 'holding';
      const pressed = slotsRef.current.find((slot) => slot.id === tabBtn.dataset.navPage);
      if (pressed) {
        const pressedPos = axis === 'x' ? pressed.x : pressed.y;
        const pressedSize = axis === 'x' ? pressed.w : pressed.h;
        if (s.size <= 0) {
          // Gesture started from a secondary page where the lens is hidden:
          // seed geometry at the pressed destination so hold/drag shows the lens cleanly.
          curCrossRef.current = axis === 'x' ? pressed.y : pressed.x;
          curCrossSizeRef.current = axis === 'x' ? pressed.h : pressed.w;
          s.pos = pressedPos;
          s.size = pressedSize;
          s.vel = 0;
          s.sizeVel = 0;
          s.glide = null;
          targetPosRef.current = pressedPos;
          targetSizeRef.current = pressedSize;
        } else if (rateRef.current !== null) {
          targetPosRef.current = pressedPos;
          targetSizeRef.current = pressedSize;
          startLensGlide(s, targetPosRef.current, targetSizeRef.current);
        }
      }
      updateTouchLocal(e.clientX, e.clientY);

      const tr = trackRectRef.current;
      if (tr) {
        const localCoord = axis === 'x' ? e.clientX - tr.left : e.clientY - tr.top;
        // Anchor drag seamlessly relative to lens center if starting on the active slot, else grab center
        const insideLens = localCoord >= s.pos && localCoord <= s.pos + s.size;
        dragPointerGrabOffsetRef.current = insideLens ? localCoord - s.pos : s.size / 2;
      }

      if (rateRef.current !== null) {
        ensureClockRunning();
      }
    },
    [axis, ensureClockRunning, measure, updateTouchLocal]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const tr = trackRectRef.current;
      if (!tr || !isTrackVisibleRef.current) return;
      const ownership = ownershipRef.current;

      // Subtle pointer-responsive reflection on desktop mouse hover only when lens is visible
      if (!ownership.startedOnDest && e.pointerType === 'mouse' && rateRef.current !== null) {
        if (springRef.current.size <= 0) return;
        hoverCoordRef.current = { x: e.clientX - tr.left, y: e.clientY - tr.top };
        ensureClockRunning();
        return;
      }

      if (!ownership.startedOnDest || ownership.activePointerId !== e.pointerId) return;

      const dx = e.clientX - dragStartCoordRef.current.x;
      const dy = e.clientY - dragStartCoordRef.current.y;
      const primaryDelta = axis === 'x' ? Math.abs(dx) : Math.abs(dy);
      const crossDelta = axis === 'x' ? Math.abs(dy) : Math.abs(dx);

      if (!ownership.isDragging) {
        // Preserve vertical scrolling & pinch-zoom when gesture is predominantly vertical on phone dock
        if (axis === 'x' && crossDelta > DRAG_THRESHOLD_PX && crossDelta > primaryDelta * 1.1) {
          settleBackToActive();
          return;
        }
        if (primaryDelta >= DRAG_THRESHOLD_PX) {
          ownership.isDragging = true;
          ownership.didDragMove = true;
          springRef.current.glide = null;
          springRef.current.interaction = 'dragging';

          // Establish explicit pointer capture on the track container.
          // NOTE: This transfers implicit capture away from the child button/icon, firing a
          // bubbling `lostpointercapture` event that our `onLostPointerCapture` strictly ignores!
          let captured = false;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
            captured = e.currentTarget.hasPointerCapture(e.pointerId);
          } catch {
            captured = false;
          }
          ownership.hasOwnCapture = captured;

          // If browser/synthetic event did not grant track capture, keep drag alive via window listeners
          if (!captured) {
            detachWindowFallback();
            const trackedId = e.pointerId;
            const onWinMove = (we: PointerEvent) => {
              if (we.pointerId !== trackedId || !ownershipRef.current.isDragging) return;
              handleDragMoveCoord(we.clientX, we.clientY);
            };
            const onWinUp = (we: PointerEvent) => {
              if (we.pointerId !== trackedId) return;
              completePointerRelease(we.clientX, we.clientY, trackRef.current, we.pointerId);
            };
            const onWinCancel = (we: PointerEvent) => {
              if (we.pointerId !== trackedId) return;
              settleBackToActive();
            };
            window.addEventListener('pointermove', onWinMove, { passive: true });
            window.addEventListener('pointerup', onWinUp, { passive: true });
            window.addEventListener('pointercancel', onWinCancel, { passive: true });
            windowFallbackCleanupRef.current = () => {
              window.removeEventListener('pointermove', onWinMove);
              window.removeEventListener('pointerup', onWinUp);
              window.removeEventListener('pointercancel', onWinCancel);
            };
          }
        } else {
          updateTouchLocal(e.clientX, e.clientY);
          return;
        }
      }

      handleDragMoveCoord(e.clientX, e.clientY);
    },
    [
      axis,
      completePointerRelease,
      detachWindowFallback,
      ensureClockRunning,
      handleDragMoveCoord,
      settleBackToActive,
      updateTouchLocal,
    ]
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      completePointerRelease(e.clientX, e.clientY, e.currentTarget, e.pointerId);
    },
    [completePointerRelease]
  );

  const onPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (ownershipRef.current.activePointerId !== e.pointerId) return;
      settleBackToActive();
    },
    [settleBackToActive]
  );

  const onLostPointerCapture = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      let stillHasCapture = false;
      try {
        stillHasCapture = e.currentTarget.hasPointerCapture(e.pointerId);
      } catch {
        stillHasCapture = false;
      }
      if (
        shouldCancelOnLostPointerCapture({
          ownership: ownershipRef.current,
          eventTarget: e.target,
          currentTarget: e.currentTarget,
          eventPointerId: e.pointerId,
          stillHasCapture,
        })
      ) {
        settleBackToActive();
      }
    },
    [settleBackToActive]
  );

  const onPointerLeave = useCallback(() => {
    if (!ownershipRef.current.isDragging && !ownershipRef.current.startedOnDest) {
      if (hoverCoordRef.current === null) return;
      hoverCoordRef.current = null;
      if (rateRef.current !== null && isTrackVisibleRef.current && springRef.current.size > 0) {
        ensureClockRunning();
      }
    }
  }, [ensureClockRunning]);

  const onContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (ownershipRef.current.startedOnDest || ownershipRef.current.isDragging) {
      e.preventDefault();
    }
  }, []);

  const shouldSuppressClick = useCallback(() => {
    return shouldSuppressNavClick(ownershipRef.current, performance.now());
  }, []);

  const previewToId = useCallback(
    (targetId: string | null) => {
      if (ownershipRef.current.isDragging || ownershipRef.current.startedOnDest) return;
      const slots = slotsRef.current;
      if (slots.length === 0) return;
      const resolvedId = targetId ?? activeIdRef.current;
      const slot = resolvedId ? slots.find((s) => s.id === resolvedId) : null;
      if (!slot) {
        if (!targetId) settleBackToActive();
        return;
      }
      const nextPos = axis === 'x' ? slot.x : slot.y;
      const nextSize = axis === 'x' ? slot.w : slot.h;
      curCrossRef.current = axis === 'x' ? slot.y : slot.x;
      curCrossSizeRef.current = axis === 'x' ? slot.h : slot.w;
      targetPosRef.current = nextPos;
      targetSizeRef.current = nextSize;
      if (!initializedRef.current || rateRef.current === null) {
        springRef.current.glide = null;
        springRef.current.pos = nextPos;
        springRef.current.size = nextSize;
        springRef.current.vel = 0;
        springRef.current.sizeVel = 0;
        initializedRef.current = true;
        renderVisualFrame();
        return;
      }
      startLensGlide(springRef.current, nextPos, nextSize);
      if (springRef.current.interaction === 'resting') {
        springRef.current.interaction = 'settling';
      }
      ensureClockRunning();
    },
    [axis, ensureClockRunning, renderVisualFrame, settleBackToActive]
  );

  // Zero-layout, zero-resize compact state updater invoked directly on the unified glassLensClock.
  // Never triggers getBoundingClientRect(), canvas resizing, texture uploads, or React re-renders.
  const setCompactState = useCallback(
    (
      next: {
        scaleX: number;
        scaleY: number;
        iconShiftY: number;
        labelOpacity: number;
        labelShiftY: number;
        slotW: number;
      } | null
    ) => {
      compactStateRef.current = next;
      renderVisualFrame();
    },
    [renderVisualFrame]
  );

  const getCachedSlotWidth = useCallback(() => {
    const trW = trackRectRef.current?.width ?? 0;
    const count = Math.max(1, itemIdsRef.current.length);
    return trW > 0 ? trW / count : 0;
  }, []);

  return {
    trackRef,
    canvasRef,
    lensRef,
    itemRefs,
    iconRefs,
    labelRefs,
    ownershipRef,
    resolvedQuality,
    useWebGL: useWebGL && webglReady && !contextLost,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onLostPointerCapture,
    onPointerLeave,
    onContextMenu,
    shouldSuppressClick,
    previewToId,
    setCompactState,
    getCachedSlotWidth,
  };
}

/**
 * Shared vertical optical glass navigation used by:
 * - Tablet slim collapsible rail (768–1199px)
 * - Desktop expanded/collapsed sidebar (>=1200px)
 * - Mobile accessible side drawer (<768px)
 */
export const LiquidGlassSidebarNav = React.memo(function LiquidGlassSidebarNav({
  items,
  activePage,
  collapsed,
  animationRate,
  opticsMode = 'adaptive',
  glassTransparency = 60,
  glassControls,
  isDark = false,
  highContrast = false,
  reducedTransparency = false,
  lightweightEffects = false,
  languageKey,
  testIdPrefix = 'sidebar',
  onSelect,
}: SidebarNavProps) {
  const itemIds = useMemo(() => items.map((i) => i.id), [items]);
  const itemIdsRef = useRef(itemIds);
  itemIdsRef.current = itemIds;

  const lens = useOpticalLensController({
    axis: 'y',
    itemIds,
    activeId: activePage,
    animationRate,
    opticsMode,
    glassTransparency,
    glassControls,
    isDark,
    highContrast,
    reducedTransparency,
    lightweightEffects,
    layoutKey: `${collapsed ? 'c' : 'e'}:${languageKey}:${items.length}`,
    onCommit: (id) => onSelect(id as PageId),
  });

  // Non-destructive lens preview channel for guided product demonstrations.
  // Glides the optical lens across visible sidebar/rail items without firing onSelect or mutating state.
  useEffect(() => {
    const onPreview = (evt: Event) => {
      const detail = (evt as CustomEvent<{ id?: PageId | null; index?: number | null; axis?: 'x' | 'y' }>).detail;
      if (detail?.axis && detail.axis !== 'y') return;
      if (!detail) {
        lens.previewToId(null);
        return;
      }
      const ids = itemIdsRef.current;
      if (typeof detail.index === 'number' && detail.index >= 0 && detail.index < ids.length) {
        lens.previewToId(ids[detail.index]);
        return;
      }
      lens.previewToId(detail.id ?? null);
    };
    window.addEventListener('sw:lens-preview', onPreview);
    return () => window.removeEventListener('sw:lens-preview', onPreview);
  }, [lens.previewToId]);

  return (
    <nav
      ref={lens.trackRef}
      data-testid={`${testIdPrefix}-glass-nav`}
      data-tour-preview-ready="true"
      className="relative flex-1 flex flex-col gap-1 overflow-visible rounded-full px-0.5 py-0.5 select-none"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
      onPointerDown={lens.onPointerDown}
      onPointerMove={lens.onPointerMove}
      onPointerUp={lens.onPointerUp}
      onPointerCancel={lens.onPointerCancel}
      onLostPointerCapture={lens.onLostPointerCapture}
      onPointerLeave={lens.onPointerLeave}
      onContextMenu={lens.onContextMenu}
    >
      {/* Synchronized WebGL2 Optical Liquid Glass Lens Canvas (with generous padding for shadow/stretch) */}
      <canvas
        ref={lens.canvasRef}
        aria-hidden="true"
        data-testid={`${testIdPrefix}-glass-webgl`}
        data-quality={lens.resolvedQuality}
        data-webgl={lens.useWebGL ? 'true' : 'false'}
        className="pointer-events-none absolute z-[15]"
        style={{
          left: -LENS_CANVAS_PAD_PX,
          top: -LENS_CANVAS_PAD_PX,
          opacity: 0,
        }}
      />

      {/* Lightweight / Non-WebGL CSS Convex Amethyst Glass Fallback Lens */}
      <div
        ref={lens.lensRef}
        aria-hidden="true"
        data-testid={`${testIdPrefix}-glass-lens`}
        className="sw-glass-lens pointer-events-none absolute top-0 left-0 z-[5] rounded-full overflow-hidden"
        style={{ opacity: 0 }}
      >
        <div className="sw-lens-sheen absolute inset-0 rounded-full pointer-events-none" />
      </div>

      {items.map((item, idx) => {
        const Icon = item.icon;
        const active = activePage === item.id;
        return (
          <button
            key={item.id}
            ref={(el) => {
              lens.itemRefs.current[idx] = el;
            }}
            type="button"
            data-nav-dest="true"
            data-nav-page={item.id}
            aria-current={active ? 'page' : undefined}
            title={collapsed ? item.label : undefined}
            aria-label={collapsed ? item.label : undefined}
            onClick={() => {
              if (lens.shouldSuppressClick()) return;
              onSelect(item.id);
            }}
            style={{ touchAction: 'pan-x pinch-zoom' }}
            className={`relative z-10 flex items-center ${
              collapsed ? 'justify-center px-0' : 'gap-3 px-3.5'
            } py-2.5 min-h-[44px] rounded-full text-sm font-medium whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#7045D9] dark:focus-visible:outline-[#B99AFF] focus-visible:-outline-offset-2 ${
              active
                ? 'text-[#5A31BE] dark:text-[#E5DBFF]'
                : 'text-[#423363] dark:text-[#DCD5F2]'
            }`}
          >
            <span
              ref={(el) => {
                lens.iconRefs.current[idx] = el;
              }}
              className="inline-flex items-center justify-center shrink-0 origin-center"
            >
              <Icon size={18} strokeWidth={active ? 2.28 : 1.85} aria-hidden="true" />
            </span>
            {!collapsed && (
              <span className="inline-grid items-center min-w-0">
                <span
                  aria-hidden="true"
                  data-nav-spacer="true"
                  className="invisible col-start-1 row-start-1 font-semibold truncate pointer-events-none select-none"
                >
                  {item.label}
                </span>
                <span
                  ref={(el) => {
                    lens.labelRefs.current[idx] = el;
                  }}
                  className="col-start-1 row-start-1 truncate origin-left"
                  style={{ fontWeight: active ? 650 : 490 }}
                >
                  {item.label}
                </span>
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
});

interface BottomCapsuleProps {
  activePage: PageId;
  animationRate: GlassAnimationRate | null;
  opticsMode?: GlassOpticsMode;
  glassTransparency?: number;
  glassControls?: GlassOpticalControlsInput;
  isDark?: boolean;
  highContrast?: boolean;
  reducedTransparency?: boolean;
  lightweightEffects?: boolean;
  languageKey: string;
  labels: {
    home: string;
    transactions: string;
    budgets: string;
    analytics: string;
    settings: string;
    navLabel: string;
  };
  onNavigate: (page: PageId) => void;
}

const DOCK_DEST_IDS: PageId[] = ['overview', 'transactions', 'budgets', 'analytics', 'settings'];

const DOCK_TOUR_ID: Partial<Record<PageId, string>> = {
  overview: 'nav-home',
  transactions: 'nav-transactions',
  budgets: 'nav-budgets',
  analytics: 'nav-analytics',
  settings: 'nav-settings',
};

/**
 * Floating Amethyst Glass Phone Dock (< 768px):
 * Exactly 5 equally distributed destinations: Home · Transactions · Budgets · Analytics · Settings.
 * Compact continuous capsule (~58px visual height) with synchronized variable-weight typography.
 */
export const LiquidGlassBottomCapsule = React.memo(function LiquidGlassBottomCapsule({
  activePage,
  animationRate,
  opticsMode = 'adaptive',
  glassTransparency = 60,
  glassControls,
  isDark = false,
  highContrast = false,
  reducedTransparency = false,
  lightweightEffects = false,
  languageKey,
  labels,
  onNavigate,
}: BottomCapsuleProps) {
  const activeDestId = DOCK_DEST_IDS.includes(activePage) ? activePage : null;

  const lens = useOpticalLensController({
    axis: 'x',
    itemIds: DOCK_DEST_IDS,
    activeId: activeDestId,
    animationRate,
    opticsMode,
    glassTransparency,
    glassControls,
    isDark,
    highContrast,
    reducedTransparency,
    lightweightEffects,
    layoutKey: `dock5:${languageKey}`,
    onCommit: (id) => onNavigate(id as PageId),
  });

  const scrollNavRef = useRef(createScrollNavState(0));
  const bubbleSpringRef = useRef(createBubbleSpringState(false));
  const bubbleTargetCompactRef = useRef(false);
  const bubbleClockUnsubRef = useRef<(() => void) | null>(null);
  const scrollCoalesceRafRef = useRef(0);
  const pendingScrollTargetRef = useRef<EventTarget | null>(null);
  const tourLockedRef = useRef(false);
  const pressedDestRef = useRef<PageId | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const labelWrapRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const navRef = useRef<HTMLElement | null>(null);
  const rateRef = useRef<GlassAnimationRate | null>(animationRate);
  rateRef.current = animationRate;

  // Apply 100% compositor-only continuous transforms & opacities in one frame.
  // ZERO layout writes (width/height/padding/gap/maxHeight), ZERO getBoundingClientRect(),
  // ZERO WebGL canvas buffer resizes, ZERO texture uploads, ZERO React re-renders.
  const applyBubbleGeometry = useCallback(
    (rawProgress: number) => {
      const track = lens.trackRef.current;
      const shell = shellRef.current;
      const nav = navRef.current;
      if (!track) return;

      const u = Math.max(0, Math.min(1, rawProgress));
      const overshoot = rawProgress < 0 ? Math.abs(rawProgress) : rawProgress > 1 ? -(rawProgress - 1) : 0;
      const tensionScaleX = 1 + overshoot * 0.04;
      const sx = (1 + (0.87 - 1) * u) * tensionScaleX;
      const sy = Math.max(44 / 58, 1 + (48 / 58 - 1) * u + overshoot * 0.02);

      const labelT = Math.max(0, Math.min(1, 1 - u / 0.62));
      const labelOpacity = labelT * labelT * (3 - 2 * labelT);
      const labelShiftY = u * 4.5;
      const iconShiftY = u * 6.5;

      const specA = 0.85 + u * 0.15;
      const fresnelA = 0.72 + u * 0.24;

      if (shell) {
        shell.style.transform =
          Math.abs(sx - 1) > 0.0005 || Math.abs(sy - 1) > 0.0005
            ? `scale3d(${sx.toFixed(4)}, ${sy.toFixed(4)}, 1)`
            : '';
        shell.style.setProperty('--sw-capsule-spec-a', specA.toFixed(3));
        shell.style.setProperty('--sw-capsule-fresnel-a', fresnelA.toFixed(3));
      }

      const compactStr = rawProgress > 0.5 ? 'true' : 'false';
      if (track.dataset.compact !== compactStr) track.dataset.compact = compactStr;
      if (nav && nav.dataset.capsuleCompact !== compactStr) nav.dataset.capsuleCompact = compactStr;

      const slotW = lens.getCachedSlotWidth() || (track.clientWidth / DOCK_DEST_IDS.length);

      for (let i = 0; i < DOCK_DEST_IDS.length; i++) {
        const wrap = labelWrapRefs.current[i];
        if (wrap) {
          const shiftX = (i - 2) * slotW * (sx - 1);
          wrap.style.opacity = labelOpacity.toFixed(3);
          wrap.style.transform =
            Math.abs(shiftX) > 0.05 || Math.abs(labelShiftY) > 0.05
              ? `translate3d(${shiftX.toFixed(2)}px, ${labelShiftY.toFixed(2)}px, 0)`
              : '';
        }
      }

      lens.setCompactState(
        u > 0.001 || Math.abs(overshoot) > 0.001
          ? { scaleX: sx, scaleY: sy, iconShiftY, labelOpacity, labelShiftY, slotW }
          : null
      );
    },
    [lens.trackRef, lens.setCompactState, lens.getCachedSlotWidth]
  );

  const stopBubbleLoop = useCallback(() => {
    if (bubbleClockUnsubRef.current) {
      bubbleClockUnsubRef.current();
      bubbleClockUnsubRef.current = null;
    }
  }, []);

  // Unified display-synchronized clock driving bubble physics at Auto / 60Hz / 120Hz.
  // Smoothly reverses from current progress & velocity if target flips mid-animation.
  const setBubbleCompact = useCallback(
    (compact: boolean, immediate = false) => {
      if (bubbleTargetCompactRef.current === compact && !immediate) return;
      bubbleTargetCompactRef.current = compact;

      if (immediate || rateRef.current === null) {
        stopBubbleLoop();
        bubbleSpringRef.current.progress = compact ? 1 : 0;
        bubbleSpringRef.current.velocity = 0;
        applyBubbleGeometry(bubbleSpringRef.current.progress);
        return;
      }

      if (bubbleClockUnsubRef.current) {
        glassLensClock.wake();
        return;
      }

      bubbleClockUnsubRef.current = glassLensClock.subscribe(
        (_now, dtMs) => {
          const moving = stepBubbleSpring(
            bubbleSpringRef.current,
            bubbleTargetCompactRef.current,
            dtMs,
            rateRef.current === null
          );
          if (moving) {
            applyBubbleGeometry(bubbleSpringRef.current.progress);
            return true;
          }
          bubbleSpringRef.current.progress = bubbleTargetCompactRef.current ? 1 : 0;
          bubbleSpringRef.current.velocity = 0;
          applyBubbleGeometry(bubbleSpringRef.current.progress);
          bubbleClockUnsubRef.current = null;
          return false;
        },
        () => rateRef.current
      );
    },
    [applyBubbleGeometry, stopBubbleLoop]
  );

  // Initialize exact capsule state on mount & clean up clock on unmount
  useLayoutEffect(() => {
    applyBubbleGeometry(bubbleSpringRef.current.progress);
    const onResize = () => applyBubbleGeometry(bubbleSpringRef.current.progress);
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      if (scrollCoalesceRafRef.current) {
        window.cancelAnimationFrame(scrollCoalesceRafRef.current);
        scrollCoalesceRafRef.current = 0;
      }
      stopBubbleLoop();
    };
  }, [applyBubbleGeometry, stopBubbleLoop]);

  // Expand cleanly on page changes so user always lands with oriented labels visible
  useEffect(() => {
    if (tourLockedRef.current) return;
    scrollNavRef.current = createScrollNavState(0);
    setBubbleCompact(false);
  }, [activePage, setBubbleCompact]);

  // Lightweight passive scroll listener coalesced to at most ONE read per display frame
  useEffect(() => {
    const isOverlaySuspended = (target: EventTarget | null) => {
      if (tourLockedRef.current || lens.ownershipRef.current.isDragging || lens.ownershipRef.current.startedOnDest) {
        return true;
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"], [data-testid="mobile-nav-drawer"]')) {
        return true;
      }
      if (target instanceof HTMLElement) {
        if (target.closest('[role="dialog"], aside, [data-sidebar-portal="true"], select')) {
          return true;
        }
      }
      return false;
    };

    const flushScroll = () => {
      scrollCoalesceRafRef.current = 0;
      if (window.innerWidth >= 768) return;
      const target = pendingScrollTargetRef.current;
      pendingScrollTargetRef.current = null;
      let scrollY = 0;
      let scrollHeight = 0;
      let clientHeight = 0;

      if (!target || target === document || target === window || target === document.documentElement || target === document.body) {
        const doc = document.documentElement;
        scrollY = window.scrollY || doc.scrollTop || 0;
        scrollHeight = Math.max(doc.scrollHeight, document.body.scrollHeight);
        clientHeight = window.innerHeight || doc.clientHeight;
      } else if (target instanceof HTMLElement) {
        if (target.tagName !== 'MAIN' && !target.hasAttribute('data-scroll-container')) {
          return;
        }
        scrollY = target.scrollTop;
        scrollHeight = target.scrollHeight;
        clientHeight = target.clientHeight;
      } else {
        return;
      }

      const { next, changed } = stepScrollNavDirection(scrollNavRef.current, {
        scrollY,
        scrollHeight,
        clientHeight,
        suspended: isOverlaySuspended(target),
      });
      scrollNavRef.current = next;
      if (changed) {
        setBubbleCompact(next.compact);
      }
    };

    const handleScroll = (evt: Event) => {
      if (window.innerWidth >= 768) return;
      pendingScrollTargetRef.current = evt.target;
      if (scrollCoalesceRafRef.current) return;
      scrollCoalesceRafRef.current = window.requestAnimationFrame(flushScroll);
    };

    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener('scroll', handleScroll, { capture: true });
      if (scrollCoalesceRafRef.current) {
        window.cancelAnimationFrame(scrollCoalesceRafRef.current);
        scrollCoalesceRafRef.current = 0;
      }
    };
  }, [lens.ownershipRef, setBubbleCompact]);

  // Non-destructive lens preview channel for guided demonstrations.
  // Glides the optical lens to a destination without firing onNavigate or changing state.
  useEffect(() => {
    const onPreview = (evt: Event) => {
      const detail = (evt as CustomEvent<{ id?: PageId | null; index?: number | null; axis?: 'x' | 'y' }>).detail;
      if (detail?.axis && detail.axis !== 'x') return;
      if (!detail) {
        lens.previewToId(null);
        return;
      }
      if (typeof detail.index === 'number' && detail.index >= 0 && detail.index < DOCK_DEST_IDS.length) {
        lens.previewToId(DOCK_DEST_IDS[detail.index]);
        return;
      }
      lens.previewToId(detail.id ?? null);
    };
    window.addEventListener('sw:lens-preview', onPreview);
    return () => window.removeEventListener('sw:lens-preview', onPreview);
  }, [lens.previewToId]);

  // Controlled capsule lock / contraction channel for the 10-step guided demonstration
  useEffect(() => {
    const onCapsuleState = (evt: Event) => {
      const detail = (evt as CustomEvent<{ action?: 'lock' | 'unlock' | 'contract' | 'expand' | 'reset'; immediate?: boolean }>).detail;
      const action = detail?.action;
      if (!action) return;
      if (action === 'lock') {
        tourLockedRef.current = true;
      } else if (action === 'unlock') {
        tourLockedRef.current = false;
      } else if (action === 'contract') {
        setBubbleCompact(true, Boolean(detail?.immediate));
      } else if (action === 'expand' || action === 'reset') {
        scrollNavRef.current = createScrollNavState(window.scrollY || 0);
        setBubbleCompact(false, Boolean(detail?.immediate));
      }
    };
    window.addEventListener('sw:capsule-state', onCapsuleState);
    return () => window.removeEventListener('sw:capsule-state', onCapsuleState);
  }, [setBubbleCompact]);

  const renderDest = (
    idx: number,
    pageId: PageId,
    label: string,
    Icon: typeof Home
  ) => {
    const active = activePage === pageId;
    return (
      <button
        key={pageId}
        ref={(el) => {
          lens.itemRefs.current[idx] = el;
        }}
        type="button"
        data-nav-dest="true"
        data-nav-page={pageId}
        data-tour={DOCK_TOUR_ID[pageId]}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
        onPointerDown={() => {
          pressedDestRef.current = pageId;
          // Single-tap safety: if compact, expand smoothly while preserving the intended destination
          if (bubbleTargetCompactRef.current && !tourLockedRef.current) {
            scrollNavRef.current.compact = false;
            scrollNavRef.current.accumulatedDown = 0;
            scrollNavRef.current.accumulatedUp = 0;
            setBubbleCompact(false);
          }
        }}
        onClick={() => {
          const intended = pressedDestRef.current ?? pageId;
          pressedDestRef.current = null;
          if (lens.shouldSuppressClick()) return;
          onNavigate(intended);
        }}
        className={`relative z-10 flex flex-col items-center justify-center gap-0.5 min-h-[48px] h-[50px] min-w-0 px-0.5 rounded-full select-none focus-visible:outline-2 focus-visible:outline-[#7045D9] dark:focus-visible:outline-[#B99AFF] focus-visible:-outline-offset-2 ${
          active
            ? 'text-[#5A31BE] dark:text-[#E5DBFF]'
            : 'text-[#423363] dark:text-[#DCD5F2]'
        }`}
      >
        <span
          ref={(el) => {
            lens.iconRefs.current[idx] = el;
          }}
          className="inline-flex items-center justify-center origin-center shrink-0 will-change-transform"
        >
          <Icon size={19} strokeWidth={active ? 2.28 : 1.85} aria-hidden="true" />
        </span>
        <span
          ref={(el) => {
            labelWrapRefs.current[idx] = el;
          }}
          className="inline-grid justify-items-center items-center max-w-full px-0.5 will-change-[opacity,transform]"
        >
          <span
            aria-hidden="true"
            data-nav-spacer="true"
            className="invisible col-start-1 row-start-1 text-[10px] font-semibold tracking-[-0.015em] leading-[1.15] whitespace-nowrap truncate max-w-full pointer-events-none select-none"
          >
            {label}
          </span>
          <span
            ref={(el) => {
              lens.labelRefs.current[idx] = el;
            }}
            className="col-start-1 row-start-1 text-[10px] tracking-[-0.015em] leading-[1.15] whitespace-nowrap truncate max-w-full origin-center"
            style={{ fontWeight: active ? 650 : 490 }}
          >
            {label}
          </span>
        </span>
      </button>
    );
  };

  return (
    <nav
      ref={navRef}
      aria-label={labels.navLabel}
      data-capsule-compact="false"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 flex justify-center px-2.5 pb-safe pointer-events-none no-print"
    >
      <div
        ref={lens.trackRef}
        data-testid="phone-glass-dock"
        data-tour="nav-capsule"
        data-tour-preview-ready="true"
        data-compact="false"
        onPointerDown={lens.onPointerDown}
        onPointerMove={lens.onPointerMove}
        onPointerUp={lens.onPointerUp}
        onPointerCancel={lens.onPointerCancel}
        onLostPointerCapture={lens.onLostPointerCapture}
        onPointerLeave={lens.onPointerLeave}
        onContextMenu={lens.onContextMenu}
        style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
        className="pointer-events-auto relative w-full max-w-[460px] sw-glass-capsule rounded-full p-1 grid grid-cols-5 items-center gap-0.5 touch-pan-y select-none"
      >
        {/* Dedicated GPU-composited outer glass capsule shell (static blur & shadow, animates strictly transform/opacity) */}
        <div
          ref={shellRef}
          aria-hidden="true"
          data-testid="capsule-visual-shell"
          className="sw-capsule-shell"
        />

        {/* Synchronized WebGL2 Optical Liquid Glass Lens Canvas (static buffer, zero resize during contraction) */}
        <canvas
          ref={lens.canvasRef}
          aria-hidden="true"
          data-testid="dock-glass-webgl"
          data-quality={lens.resolvedQuality}
          data-webgl={lens.useWebGL ? 'true' : 'false'}
          className="pointer-events-none absolute z-[15]"
          style={{
            left: -LENS_CANVAS_PAD_PX,
            top: -LENS_CANVAS_PAD_PX,
            opacity: 0,
          }}
        />

        {/* Lightweight / Non-WebGL CSS Convex Amethyst Glass Fallback Lens */}
        <div
          ref={lens.lensRef}
          aria-hidden="true"
          data-testid="dock-glass-lens"
          data-tour="nav-lens"
          className="sw-glass-lens pointer-events-none absolute top-0 left-0 z-[5] rounded-full overflow-hidden"
          style={{ opacity: 0 }}
        >
          <div className="sw-lens-sheen absolute inset-0 rounded-full pointer-events-none" />
        </div>

        {renderDest(0, 'overview', labels.home, Home)}
        {renderDest(1, 'transactions', labels.transactions, ArrowLeftRight)}
        {renderDest(2, 'budgets', labels.budgets, PieChart)}
        {renderDest(3, 'analytics', labels.analytics, BarChart3)}
        {renderDest(4, 'settings', labels.settings, Settings)}
      </div>
    </nav>
  );
});
