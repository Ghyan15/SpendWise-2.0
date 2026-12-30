import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GlassAnimationRate, GlassOpticsMode } from '../types/finance';
import {
  GlassOpticalControlsInput,
  computeDeformationScale,
  computeOpticalParams,
  createInitialSpringState,
  createPointerOwnership,
  resolveOpticalQuality,
  shouldCancelOnLostPointerCapture,
  stepLensSpring,
} from '../utils/glassOpticsPhysics';
import {
  GlassWebGLRenderer,
  LENS_CANVAS_PAD_PX,
  isWebGL2Available,
} from '../utils/glassWebGLRenderer';
import { glassLensClock } from '../utils/glassLensClock';

interface OpticalGlassPreviewProps {
  opticsMode: GlassOpticsMode;
  glassTransparency: number;
  glassControls?: GlassOpticalControlsInput;
  isDark: boolean;
  animationRate: GlassAnimationRate | null;
  highContrast: boolean;
  reducedTransparency: boolean;
  lightweightEffects: boolean;
  label: string;
}

/**
 * Interactive live optical preview for Settings -> Appearance.
 * Drag or hover across the preview swatch to inspect real refraction, specular
 * reflection, chromatic rim dispersion, and surface tension deformation.
 */
export function OpticalGlassPreview({
  opticsMode,
  glassTransparency,
  glassControls,
  isDark,
  animationRate,
  highContrast,
  reducedTransparency,
  lightweightEffects,
  label,
}: OpticalGlassPreviewProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cssLensRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<GlassWebGLRenderer | null>(null);
  const webglSupportedRef = useRef<boolean>(isWebGL2Available());
  const [webglReady, setWebglReady] = useState(false);
  const [webglInitFailed, setWebglInitFailed] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [perfDegraded, setPerfDegraded] = useState(() => glassLensClock.isPerfDegraded());
  const springRef = useRef(createInitialSpringState(0, 88));
  const targetXRef = useRef(0);
  const pointerActiveRef = useRef(false);
  const ownershipRef = useRef(createPointerOwnership());
  const unsubRef = useRef<(() => void) | null>(null);
  const dimsRef = useRef({ w: 280, h: 64 });

  const reducedMotion = animationRate === null;
  const resolvedQuality = resolveOpticalQuality(
    opticsMode,
    {
      webgl2Supported: webglSupportedRef.current && !webglInitFailed,
      contextLost,
      perfDegraded,
    },
    {
      reducedMotion,
      reducedTransparency,
      highContrast,
      lightweightEffects,
    }
  );
  const useWebGL = resolvedQuality !== 'lightweight';
  // Keep context-restoration listener mounted while context is lost.
  const mountWebGL =
    useWebGL ||
    (contextLost &&
      !webglInitFailed &&
      opticsMode !== 'lightweight' &&
      !highContrast &&
      !reducedTransparency &&
      !lightweightEffects);

  // Subscribe to global clock perf degradation
  useEffect(() => {
    return glassLensClock.subscribePerfDegraded(setPerfDegraded);
  }, []);

  const paintPreviewArtwork = useCallback(
    (ctx: CanvasRenderingContext2D, tw: number, th: number, pad: number) => {
      // Backdrop gradient
      const bg = ctx.createLinearGradient(pad, pad, pad + tw, pad + th);
      if (isDark) {
        bg.addColorStop(0, '#1E1638');
        bg.addColorStop(0.5, '#2A1D52');
        bg.addColorStop(1, '#1A1330');
      } else {
        bg.addColorStop(0, '#F5F1FF');
        bg.addColorStop(0.5, '#EAE1FF');
        bg.addColorStop(1, '#F8F5FF');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, tw + pad * 2, th + pad * 2);

      // Subtle architectural vertical lines so refraction displacement reads cleanly
      ctx.strokeStyle = isDark ? 'rgba(200, 178, 255, 0.24)' : 'rgba(112, 69, 217, 0.18)';
      ctx.lineWidth = 1;
      for (let x = pad + 12; x < pad + tw; x += 22) {
        ctx.beginPath();
        ctx.moveTo(x, pad + 6);
        ctx.lineTo(x, pad + th - 6);
        ctx.stroke();
      }
      // Subtle horizontal accent rule
      ctx.beginPath();
      ctx.moveTo(pad + 10, pad + th / 2);
      ctx.lineTo(pad + tw - 10, pad + th / 2);
      ctx.strokeStyle = isDark ? 'rgba(185, 154, 255, 0.30)' : 'rgba(112, 69, 217, 0.22)';
      ctx.stroke();

      // Three crisp Amethyst geometric markers
      const spots = [0.22, 0.5, 0.78];
      const colors = isDark
        ? ['#B99AFF', '#5EEAD4', '#F8F6FF']
        : ['#7045D9', '#0F8A7B', '#24163D'];
      spots.forEach((ratio, idx) => {
        const cx = pad + tw * ratio;
        const cy = pad + th / 2;
        ctx.fillStyle = colors[idx];
        ctx.beginPath();
        if (idx === 0) {
          ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        } else if (idx === 1) {
          ctx.roundRect(cx - 8, cy - 8, 16, 16, 4);
        } else {
          ctx.moveTo(cx, cy - 9);
          ctx.lineTo(cx + 9, cy + 7);
          ctx.lineTo(cx - 9, cy + 7);
          ctx.closePath();
        }
        ctx.fill();
      });
    },
    [isDark]
  );

  const drawFrame = useCallback(() => {
    const { w: tw, h: th } = dimsRef.current;
    const s = springRef.current;
    const lensW = Math.min(104, Math.max(72, tw * 0.34));
    const lensH = Math.max(36, th - 12);
    const { scaleX, scaleY } = reducedMotion
      ? { scaleX: 1, scaleY: 1 }
      : computeDeformationScale('x', s.lift, s.stretch);
    const speedNorm = Math.min(1, Math.abs(s.vel) / 1000);
    const params = computeOpticalParams({
      quality: resolvedQuality,
      lift: s.lift,
      speedNorm,
      glassTransparency,
      isDark,
      reducedMotion,
      highContrast,
      reducedTransparency,
      glassControls,
    });

    const renderer = rendererRef.current;
    let drewGl = false;
    if (useWebGL && webglReady && !contextLost && renderer && renderer.isReady()) {
      drewGl = renderer.render({
        x: s.pos,
        y: (th - lensH) / 2,
        w: lensW,
        h: lensH,
        scaleX,
        scaleY,
        opacity: 1,
        lift: reducedMotion ? 0 : s.lift,
        lightX: s.lightX,
        lightY: s.lightY,
        touchX: s.touchX,
        touchY: s.touchY,
        params,
        isDark,
        glassTransparency,
      });
    }

    if (canvasRef.current) {
      canvasRef.current.style.opacity = drewGl ? '1' : '0';
    }
    if (cssLensRef.current) {
      cssLensRef.current.style.opacity = drewGl ? '0' : '1';
      const width = lensW * scaleX;
      const height = lensH * scaleY;
      cssLensRef.current.style.width = `${width}px`;
      cssLensRef.current.style.height = `${height}px`;
      cssLensRef.current.style.transform = `translate3d(${s.pos + (lensW - width) / 2}px, ${(th - height) / 2}px, 0)`;
      cssLensRef.current.dataset.lifted = s.lift > 0.12 ? 'true' : 'false';
    }
  }, [
    contextLost,
    glassControls,
    glassTransparency,
    highContrast,
    isDark,
    reducedMotion,
    reducedTransparency,
    resolvedQuality,
    useWebGL,
    webglReady,
  ]);

  const glassControlsKey = `${glassControls?.reflection ?? 55}|${glassControls?.refraction ?? 60}|${glassControls?.depth ?? 55}|${glassControls?.magnification ?? 55}|${glassControls?.motion ?? 75}`;
  const syncArtworkAndFrame = useCallback(() => {
    const box = boxRef.current;
    if (!box) return;
    const r = box.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    dimsRef.current = { w: r.width, h: r.height };
    const lensW = Math.min(104, Math.max(72, r.width * 0.34));
    const centerPos = (r.width - lensW) / 2;
    if (!pointerActiveRef.current) {
      springRef.current.pos = centerPos;
      springRef.current.size = lensW;
      targetXRef.current = centerPos;
    }
    if (useWebGL && rendererRef.current?.isReady()) {
      rendererRef.current.syncArtworkTexture(
        {
          trackW: r.width,
          trackH: r.height,
          isDark,
          glassTransparency,
          customPaint: paintPreviewArtwork,
        },
        resolvedQuality
      );
    }
    drawFrameRef.current();
  }, [glassTransparency, isDark, paintPreviewArtwork, resolvedQuality, useWebGL]);

  // Refs allow WebGL mount effect to stay strictly bound to `mountWebGL` (zero context teardown on theme/slider changes)
  const syncArtworkAndFrameRef = useRef(syncArtworkAndFrame);
  const drawFrameRef = useRef(drawFrame);
  syncArtworkAndFrameRef.current = syncArtworkAndFrame;
  drawFrameRef.current = drawFrame;

  useEffect(() => {
    drawFrameRef.current();
  }, [glassControlsKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!mountWebGL || !canvas) {
      rendererRef.current?.dispose();
      rendererRef.current = null;
      setWebglReady(false);
      drawFrameRef.current();
      return;
    }

    let cancelled = false;
    let instance: GlassWebGLRenderer | null = null;
    // Show CSS glass preview immediately, then upgrade to live WebGL2 after nav glide settles.
    drawFrameRef.current();
    const timer = window.setTimeout(() => {
      if (cancelled || !canvasRef.current) return;
      const r = new GlassWebGLRenderer(canvasRef.current, (lost) => {
        setContextLost(lost);
        if (!lost) {
          syncArtworkAndFrameRef.current();
        }
      });
      instance = r;
      rendererRef.current = r;
      if (r.isReady()) {
        webglSupportedRef.current = true;
        setWebglInitFailed(false);
        setContextLost(false);
        setWebglReady(true);
        syncArtworkAndFrameRef.current();
      } else {
        setWebglInitFailed(true);
        setWebglReady(false);
        drawFrameRef.current();
      }
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (instance) {
        instance.dispose();
        if (rendererRef.current === instance) rendererRef.current = null;
      }
    };
  }, [mountWebGL]);

  // Sync texture & frame cleanly whenever appearance inputs change without recreating the GL context
  useEffect(() => {
    syncArtworkAndFrame();
  }, [syncArtworkAndFrame]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let lastW = Math.round(dimsRef.current.w);
    let lastH = Math.round(dimsRef.current.h);
    const onResize = () => {
      const r = box.getBoundingClientRect();
      const nw = Math.round(r.width);
      const nh = Math.round(r.height);
      if (nw <= 0 || nh <= 0 || (nw === lastW && nh === lastH)) return;
      lastW = nw;
      lastH = nh;
      syncArtworkAndFrameRef.current();
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(box);
    return () => {
      ro?.disconnect();
    };
  }, []);

  const wake = useCallback(() => {
    if (reducedMotion) {
      if (unsubRef.current) {
        unsubRef.current();
        unsubRef.current = null;
      }
      springRef.current.pos = targetXRef.current;
      springRef.current.lift = 0;
      springRef.current.stretch = 0;
      drawFrameRef.current();
      return;
    }
    if (unsubRef.current) {
      glassLensClock.wake();
      return;
    }
    unsubRef.current = glassLensClock.subscribe(
      (_now, dtMs) => {
        const s = springRef.current;
        const alive = stepLensSpring(
          s,
          {
            pos: targetXRef.current,
            size: s.size,
            lift: pointerActiveRef.current ? 1 : 0,
            targetStretch: 0,
            lightX: pointerActiveRef.current ? s.touchX * 0.6 : -0.25,
            lightY: pointerActiveRef.current ? -0.5 + s.touchY * 0.35 : -0.78,
            touchGlow: pointerActiveRef.current ? 1 : 0,
            directFollow: pointerActiveRef.current,
            reducedMotion,
            motionIntensity: glassControls?.motion,
          },
          dtMs
        );
        drawFrameRef.current();
        const keep = pointerActiveRef.current || alive;
        if (!keep) unsubRef.current = null;
        return keep;
      },
      () => animationRate
    );
  }, [animationRate, glassControls?.motion, reducedMotion]);

  const releaseActivePointer = useCallback(
    (recenter = false) => {
      const ownership = ownershipRef.current;
      const box = boxRef.current;
      if (box && ownership.hasOwnCapture && ownership.activePointerId !== null) {
        try {
          if (box.hasPointerCapture(ownership.activePointerId)) {
            box.releasePointerCapture(ownership.activePointerId);
          }
        } catch {
          // ignore synthetic event release errors
        }
      }
      ownership.activePointerId = null;
      ownership.isDragging = false;
      ownership.startedOnDest = false;
      ownership.hasOwnCapture = false;
      pointerActiveRef.current = false;
      if (recenter) {
        const lensW = springRef.current.size || Math.min(104, Math.max(72, dimsRef.current.w * 0.34));
        targetXRef.current = (dimsRef.current.w - lensW) / 2;
      }
      wake();
    },
    [wake]
  );

  // Immediately halt any active subscription when Reduced Motion turns on or on unmount
  useEffect(() => {
    if (reducedMotion && unsubRef.current) {
      unsubRef.current();
      unsubRef.current = null;
      springRef.current.lift = 0;
      springRef.current.stretch = 0;
      drawFrameRef.current();
    }
  }, [reducedMotion]);

  useEffect(() => {
    const onBlur = () => {
      if (pointerActiveRef.current) releaseActivePointer(true);
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden && pointerActiveRef.current) {
        releaseActivePointer(true);
      }
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      if (unsubRef.current) {
        unsubRef.current();
        unsubRef.current = null;
      }
    };
  }, [releaseActivePointer]);

  const movePointer = (clientX: number, clientY: number) => {
    const box = boxRef.current;
    if (!box) return;
    const r = box.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const lensW = springRef.current.size || Math.min(104, Math.max(72, r.width * 0.34));
    const lx = clientX - r.left;
    const ly = clientY - r.top;
    targetXRef.current = Math.max(6, Math.min(r.width - lensW - 6, lx - lensW / 2));
    springRef.current.touchX = Math.max(-1, Math.min(1, (lx - r.width / 2) / (r.width / 2)));
    springRef.current.touchY = Math.max(-1, Math.min(1, (ly - r.height / 2) / (r.height / 2)));
    wake();
  };

  return (
    <div className="space-y-1.5">
      <div
        ref={boxRef}
      data-testid="glass-optics-preview"
      data-resolved-quality={resolvedQuality}
      className="relative h-16 rounded-full overflow-hidden border border-[#24163D]/12 dark:border-white/14 select-none touch-none cursor-grab active:cursor-grabbing"
      style={{
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        background: isDark
          ? 'repeating-linear-gradient(90deg, transparent 0px, transparent 21px, rgba(200,178,255,0.20) 21px, rgba(200,178,255,0.20) 22px), linear-gradient(125deg, #1E1638, #2A1D52 50%, #1A1330)'
          : 'repeating-linear-gradient(90deg, transparent 0px, transparent 21px, rgba(112,69,217,0.16) 21px, rgba(112,69,217,0.16) 22px), linear-gradient(125deg, #F5F1FF, #EAE1FF 50%, #F8F5FF)',
      }}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const ownership = ownershipRef.current;
        if (ownership.activePointerId !== null && ownership.activePointerId !== e.pointerId) return;
        ownership.activePointerId = e.pointerId;
        ownership.startedOnDest = true;
        ownership.isDragging = true;
        let captured = false;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
          captured = e.currentTarget.hasPointerCapture(e.pointerId);
        } catch {
          captured = false;
        }
        ownership.hasOwnCapture = captured;
        pointerActiveRef.current = true;
        movePointer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        const ownership = ownershipRef.current;
        if (pointerActiveRef.current) {
          if (ownership.activePointerId !== e.pointerId) return;
          movePointer(e.clientX, e.clientY);
          return;
        }
        if (e.pointerType === 'mouse') {
          movePointer(e.clientX, e.clientY);
        }
      }}
      onPointerUp={(e) => {
        if (ownershipRef.current.activePointerId !== e.pointerId) return;
        releaseActivePointer(false);
      }}
      onPointerLeave={() => {
        if (pointerActiveRef.current) return;
        const lensW = springRef.current.size || Math.min(104, Math.max(72, dimsRef.current.w * 0.34));
        targetXRef.current = (dimsRef.current.w - lensW) / 2;
        wake();
      }}
      onPointerCancel={(e) => {
        if (ownershipRef.current.activePointerId !== e.pointerId) return;
        releaseActivePointer(true);
      }}
      onLostPointerCapture={(e) => {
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
          releaseActivePointer(true);
        }
      }}
      aria-label={label}
      role="img"
    >
      {/* crisp horizontal axis line matching canvas texture */}
      <div
        className="absolute inset-x-2.5 top-1/2 h-px pointer-events-none"
        style={{
          background: isDark ? 'rgba(185, 154, 255, 0.28)' : 'rgba(112, 69, 217, 0.20)',
        }}
        aria-hidden="true"
      />

      {/* crisp reference markers positioned at exact ratios (0.22, 0.5, 0.78) matching canvas texture */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <span
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#7045D9] dark:bg-[#B99AFF]"
          style={{ left: '22%' }}
        />
        <span
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-[4px] bg-[#0F8A7B] dark:bg-[#5EEAD4]"
          style={{ left: '50%' }}
        />
        <span
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-0 h-0"
          style={{
            left: '78%',
            borderLeft: '8px solid transparent',
            borderRight: '8px solid transparent',
            borderBottom: `15px solid ${isDark ? '#F8F6FF' : '#24163D'}`,
          }}
        />
      </div>

      {/* Live WebGL2 optical glass lens */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute z-10"
        style={{
          left: -LENS_CANVAS_PAD_PX,
          top: -LENS_CANVAS_PAD_PX,
          opacity: 0,
        }}
      />

      {/* Lightweight CSS fallback */}
      <div
        ref={cssLensRef}
        aria-hidden="true"
        className="sw-glass-lens pointer-events-none absolute top-0 left-0 z-10 rounded-full overflow-hidden"
        style={{ opacity: 0 }}
      >
        <div className="sw-lens-sheen absolute inset-0 rounded-full pointer-events-none" />
      </div>
      </div>
      <div
        className="flex items-center justify-center text-[11px] font-medium text-[#5B4978] dark:text-[#C8BDE0]"
        aria-hidden="true"
      >
        {label}
      </div>
    </div>
  );
}
