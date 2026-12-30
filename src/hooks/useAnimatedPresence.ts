import { useEffect, useState } from 'react';

/**
 * Exit-aware presence hook so overlays, drawers, popovers, and modals can run
 * smooth GPU-composited exit transitions before unmounting.
 * Immediately mounts/unmounts when `reducedMotion` is enabled or `exitMs === 0`.
 */
export function useAnimatedPresence(
  open: boolean,
  exitMs: number,
  reducedMotion: boolean
): { shouldRender: boolean; isClosing: boolean } {
  const [rendered, setRendered] = useState(open);

  useEffect(() => {
    if (open) {
      setRendered(true);
      return;
    }
    if (!rendered) return;
    if (reducedMotion || exitMs <= 0) {
      setRendered(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, exitMs);
    return () => window.clearTimeout(timer);
  }, [open, rendered, exitMs, reducedMotion]);

  return {
    shouldRender: open || rendered,
    isClosing: !open && rendered,
  };
}
