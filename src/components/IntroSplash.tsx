import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BrandMark } from './BrandMark';

type SplashPhase = 'bg' | 'coin' | 'sweep' | 'rays' | 'wordmark' | 'tagline' | 'exit';

/**
 * Fully opaque, theme-aware cinematic launch screen built around the approved
 * SpendWise Glass Brain emblem (independent of --sw-glass-t transparency settings).
 *
 * Timeline (0–2.9s):
 *  0.0–0.25s  Opaque pearl lavender (light) or midnight plum (dark) reveal
 *  0.25–0.65s Warm amber rupee coin gently illuminates
 *  0.65–1.25s Soft optical light sweeps upward into glass brain hemispheres
 *  1.25–1.60s Three amber illumination rays light sequentially
 *  1.60–2.10s SpendWise wordmark reveals
 *  2.10–2.60s "The wiser way to spend" tagline reveals
 *  2.60–2.90s Smooth fade into live app (waits subtly if init is still loading)
 */
export function IntroSplash() {
  const {
    ready,
    initError,
    retryInit,
    introActive,
    completeIntro,
    effectiveReducedMotion,
    isDarkTheme,
    t,
  } = useApp();
  const [phase, setPhase] = useState<SplashPhase>('bg');
  const [timelineDone, setTimelineDone] = useState(false);
  const completedRef = useRef(false);

  // Hand off seamlessly from pre-React #sw-boot-splash once IntroSplash mounts
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (introActive) {
      document.documentElement.removeAttribute('data-sw-boot');
    }
  }, [introActive]);

  useEffect(() => {
    if (!introActive) {
      completedRef.current = false;
      setTimelineDone(false);
      return;
    }

    completedRef.current = false;
    setTimelineDone(false);

    if (effectiveReducedMotion) {
      setPhase('tagline');
      const timer = window.setTimeout(() => {
        setTimelineDone(true);
      }, 280);
      return () => window.clearTimeout(timer);
    }

    setPhase('bg');
    const timers = [
      window.setTimeout(() => setPhase('coin'), 250),
      window.setTimeout(() => setPhase('sweep'), 650),
      window.setTimeout(() => setPhase('rays'), 1250),
      window.setTimeout(() => setPhase('wordmark'), 1600),
      window.setTimeout(() => setPhase('tagline'), 2100),
      window.setTimeout(() => setTimelineDone(true), 2600),
    ];

    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [introActive, effectiveReducedMotion]);

  // Trigger exit transition only after BOTH sequence finishes AND app init is ready (with no error)
  useEffect(() => {
    if (!introActive || !timelineDone || !ready || initError || completedRef.current) return;
    if (effectiveReducedMotion) {
      completedRef.current = true;
      completeIntro();
      return;
    }
    setPhase('exit');
    const doneTimer = window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        completeIntro();
      }
    }, 310);
    return () => window.clearTimeout(doneTimer);
  }, [introActive, timelineDone, ready, initError, effectiveReducedMotion, completeIntro]);

  useEffect(() => {
    if (!introActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') return;
      if (initError) return;
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (ready) {
          completedRef.current = true;
          completeIntro();
        }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [introActive, completeIntro, ready, initError]);

  if (!introActive) return null;

  const reached = (target: SplashPhase) => {
    const order: SplashPhase[] = ['bg', 'coin', 'sweep', 'rays', 'wordmark', 'tagline', 'exit'];
    return order.indexOf(phase) >= order.indexOf(target);
  };

  const isExiting = phase === 'exit';
  const showCoinGlow = effectiveReducedMotion || reached('coin');
  const showSweep = !effectiveReducedMotion && reached('sweep');
  const showRays = effectiveReducedMotion || reached('rays');
  const showWordmark = effectiveReducedMotion || reached('wordmark');
  const showTagline = effectiveReducedMotion || reached('tagline');
  const stillInitializing = timelineDone && !ready && !initError;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('introAriaLabel', 'SpendWise introduction')}
      data-testid="intro-splash"
      data-intro-theme={isDarkTheme ? 'dark' : 'light'}
      className={`fixed inset-0 z-[120] overflow-hidden flex items-center justify-center transition-opacity duration-300 ease-out ${
        isDarkTheme ? 'sw-intro-opaque-dark' : 'sw-intro-opaque-light'
      } ${isExiting && !effectiveReducedMotion ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
    >
      {/* Subtle ambient bloom behind emblem (kept restrained in both Light and Dark modes) */}
      {!effectiveReducedMotion && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute w-[min(78vw,560px)] h-[min(78vw,560px)] rounded-full transition-opacity duration-700 ${
            reached('sweep') ? 'opacity-80' : 'opacity-25'
          }`}
          style={{
            background: isDarkTheme
              ? 'radial-gradient(circle, rgba(185, 154, 255, 0.24) 0%, rgba(112, 69, 217, 0.14) 40%, transparent 72%)'
              : 'radial-gradient(circle, rgba(112, 69, 217, 0.14) 0%, rgba(185, 154, 255, 0.16) 40%, transparent 72%)',
            filter: 'blur(28px)',
          }}
        />
      )}

      {/* Center emblem, optical light choreography, wordmark & tagline */}
      <div
        className={`relative z-10 flex flex-col items-center text-center px-6 transition-transform duration-300 ease-out ${
          isExiting && !effectiveReducedMotion ? 'scale-[1.03]' : 'scale-100'
        }`}
      >
        <div
          className={`relative w-[132px] h-[132px] sm:w-[152px] sm:h-[152px] flex items-center justify-center ${
            stillInitializing && !effectiveReducedMotion ? 'animate-pulse' : ''
          }`}
        >
          {/* Warm amber coin illumination halo */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-[8%] left-1/2 -translate-x-1/2 w-[54%] h-[34%] rounded-full transition-all duration-500 ease-out ${
              showCoinGlow ? 'opacity-90 scale-100' : 'opacity-0 scale-75'
            }`}
            style={{
              background:
                'radial-gradient(circle, rgba(255, 178, 56, 0.72) 0%, rgba(245, 132, 18, 0.28) 52%, transparent 76%)',
              filter: 'blur(12px)',
            }}
          />

          {/* Three sequential subtle amber illumination pulses above the emblem */}
          {!effectiveReducedMotion && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-[2%] left-1/2 -translate-x-1/2 w-[54px] h-[28px]"
            >
              <span
                className={`absolute bottom-0 left-[4px] w-[5px] h-[16px] rounded-full bg-amber-400/90 blur-[2px] -rotate-[34deg] transition-all duration-200 ${
                  showRays ? 'opacity-85 scale-100' : 'opacity-0 scale-50'
                }`}
              />
              <span
                className={`absolute top-0 left-1/2 -translate-x-1/2 w-[5px] h-[18px] rounded-full bg-amber-300/95 blur-[2px] transition-all duration-200 ${
                  showRays ? 'opacity-95 scale-100' : 'opacity-0 scale-50'
                }`}
                style={{ transitionDelay: showRays ? '95ms' : '0ms' }}
              />
              <span
                className={`absolute bottom-0 right-[4px] w-[5px] h-[16px] rounded-full bg-amber-400/90 blur-[2px] rotate-[34deg] transition-all duration-200 ${
                  showRays ? 'opacity-85 scale-100' : 'opacity-0 scale-50'
                }`}
                style={{ transitionDelay: showRays ? '190ms' : '0ms' }}
              />
            </div>
          )}

          {/* Standalone approved Glass Brain emblem */}
          <div
            className={`relative z-10 flex items-center justify-center transition-all duration-700 ease-out ${
              effectiveReducedMotion
                ? 'opacity-100 scale-100'
                : phase === 'bg'
                ? 'opacity-0 scale-90 translate-y-2'
                : 'opacity-100 scale-100 translate-y-0'
            }`}
            style={{
              filter: showSweep
                ? isDarkTheme
                  ? 'drop-shadow(0 16px 38px rgba(139, 92, 246, 0.52))'
                  : 'drop-shadow(0 16px 32px rgba(112, 69, 217, 0.30))'
                : showCoinGlow
                ? 'drop-shadow(0 10px 26px rgba(245, 158, 11, 0.34))'
                : isDarkTheme
                ? 'drop-shadow(0 8px 20px rgba(10, 0, 21, 0.5))'
                : 'drop-shadow(0 8px 18px rgba(36, 22, 61, 0.14))',
            }}
          >
            <BrandMark size={136} eager className="sm:w-[148px] sm:h-[148px]" />
          </div>

          {/* Soft optical light sweep traveling upward from rupee coin to glass hemispheres */}
          {!effectiveReducedMotion && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-full mix-blend-screen"
            >
              <div
                className="w-full h-[46%] transition-all duration-600 ease-out"
                style={{
                  background:
                    'linear-gradient(to top, transparent 0%, rgba(255, 224, 155, 0.48) 38%, rgba(226, 206, 255, 0.62) 68%, transparent 100%)',
                  transform: showSweep ? 'translateY(-110%)' : 'translateY(210%)',
                  opacity: phase === 'sweep' ? 0.95 : 0,
                }}
              />
            </div>
          )}
        </div>

        <h1
          className={`mt-6 text-3xl sm:text-4xl font-extrabold tracking-tight transition-all duration-400 ease-out ${
            isDarkTheme ? 'text-[#FAF8FF]' : 'text-[#24163D]'
          } ${showWordmark ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2.5'}`}
        >
          SpendWise
        </h1>

        <p
          className={`mt-2 text-sm sm:text-base font-medium tracking-wide transition-all duration-350 ease-out ${
            isDarkTheme ? 'text-[#D9C8FF]' : 'text-[#5A31BE]'
          } ${showTagline ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'}`}
        >
          {t('tagline')}
        </p>

        {stillInitializing && (
          <p
            role="status"
            className={`mt-5 text-xs font-medium ${
              isDarkTheme ? 'text-[#C8BDE0]' : 'text-[#5B4C7D]'
            }`}
          >
            {t('initializingApp', 'Preparing your workspace...')}
          </p>
        )}

        {initError && (
          <div
            role="alert"
            className={`mt-6 rounded-2xl border px-5 py-4 max-w-xs space-y-3 ${
              isDarkTheme
                ? 'bg-[#1D1536] border-white/15 text-[#F8F6FF]'
                : 'bg-white border-[#24163D]/12 text-[#24163D] shadow-sm'
            }`}
          >
            <p className="text-sm font-semibold">
              {t('initErrorTitle', 'Could not load your SpendWise workspace.')}
            </p>
            <button
              type="button"
              onClick={retryInit}
              className="sw-btn-primary w-full min-h-[44px] rounded-xl text-sm font-semibold"
            >
              {t('initErrorRetry', 'Try again')}
            </button>
          </div>
        )}
      </div>

      {/* Skip control (always keyboard accessible when workspace is ready) */}
      {!initError && (
        <button
          type="button"
          onClick={() => {
            if (ready) {
              completedRef.current = true;
              completeIntro();
            }
          }}
          disabled={!ready}
          data-testid="skip-intro-btn"
          className={`absolute bottom-8 right-6 sm:right-8 z-20 px-4 min-h-[44px] rounded-full text-xs font-semibold border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 ${
            isDarkTheme
              ? 'text-white/95 bg-white/12 hover:bg-white/22 border-white/25 focus-visible:outline-white'
              : 'text-[#24163D] bg-[#24163D]/[0.07] hover:bg-[#24163D]/[0.13] border-[#24163D]/15 focus-visible:outline-[#7045D9]'
          }`}
        >
          {t('skipIntro', 'Skip intro')}
        </button>
      )}
    </div>
  );
}
