import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  MOTION_DURATION,
  interpolateMinorDisplay,
  shouldAnimateAmountChange,
} from '../utils/motion';

interface AmountProps {
  minor: number;
  className?: string;
  hideDecimalsIfZero?: boolean;
  showSign?: boolean;
}

/**
 * Displays tabular-numeral formatted monetary amount while strictly honoring privacy mode,
 * including preventing exposed values in screen-reader accessible labels.
 *
 * Phase 5 presentation-only interpolation:
 * - Only interpolates when `minor` updates while the component is already mounted.
 * - Never replays on initial mount or page/tab switches.
 * - Never animates or reveals real digits when Privacy Mode or Reduced Motion is active.
 * - Always settles on the exact integer minor value without mutating stored data.
 */
export function Amount({ minor, className = '', hideDecimalsIfZero = false, showSign = false }: AmountProps) {
  const { fmtMoney, preferences, effectiveReducedMotion } = useApp();
  const [renderedMinor, setRenderedMinor] = useState(minor);
  const prevMinorRef = useRef(minor);
  const hasMountedRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const prevMinor = prevMinorRef.current;
    prevMinorRef.current = minor;

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const animate = shouldAnimateAmountChange({
      hasMounted: hasMountedRef.current,
      prevMinor,
      nextMinor: minor,
      privacyMode: preferences.privacyMode,
      reducedMotion: effectiveReducedMotion,
    });
    hasMountedRef.current = true;

    if (!animate) {
      setRenderedMinor(minor);
      return;
    }

    const startTime = performance.now();
    const duration = MOTION_DURATION.amount;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      setRenderedMinor(interpolateMinorDisplay(prevMinor, minor, progress));
      if (progress < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [minor, preferences.privacyMode, effectiveReducedMotion]);

  const effectiveMinor = preferences.privacyMode ? minor : renderedMinor;
  const display = fmtMoney(effectiveMinor, { hideDecimalsIfZero, showSign });
  const accessibleDisplay = fmtMoney(minor, { hideDecimalsIfZero, showSign });

  return (
    <span
      className={`tabular-nums ${className}`}
      aria-label={preferences.privacyMode ? 'Hidden amount' : accessibleDisplay}
    >
      {display}
    </span>
  );
}
