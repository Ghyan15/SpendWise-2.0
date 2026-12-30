import type { GlassAnimationRate } from '../types/finance';

export type LensFrameCallback = (now: number, dtMs: number) => boolean;

interface LensClockEntry {
  callback: LensFrameCallback;
  getRate: () => GlassAnimationRate | null;
}

const STANDARD_INTERVAL_MS = 1000 / 60; // 16.67ms
const HIGH_INTERVAL_MS = 1000 / 120; // 8.33ms
const JITTER_TOLERANCE_MS = 1.25;

export interface AdaptiveFrameMonitorSnapshot {
  autoAdaptiveInterval: number;
  perfDegraded: boolean;
  baselineFrameMs: number;
  emaFrameMs: number;
  slowStreak: number;
  healthyStreak: number;
}

/**
 * Cadence-aware adaptive frame health monitor.
 * - Infers the healthy refresh baseline (60Hz ≈ 16.67ms, 90Hz ≈ 11.11ms, 120Hz ≈ 8.33ms)
 *   so healthy 60Hz/90Hz displays are never misclassified as degraded or locked out of recovery.
 * - Ignores the first frame after wake/resume and outlier pauses (>= 200ms).
 * - Decays slow streaks on healthy frames so isolated spikes spread over minutes cannot
 *   accumulate into permanent degradation.
 * - Uses hysteresis to prevent quality oscillation.
 */
export class AdaptiveFrameMonitor {
  private autoAdaptiveInterval = HIGH_INTERVAL_MS;
  private perfDegraded = false;
  private baselineFrameMs = STANDARD_INTERVAL_MS;
  private emaFrameMs = STANDARD_INTERVAL_MS;
  private hasBaseline = false;
  private skipNextSample = true;
  private slowStreak = 0;
  private healthyStreak = 0;

  public resetAfterResume() {
    this.skipNextSample = true;
    this.slowStreak = 0;
    this.healthyStreak = 0;
  }

  public getAutoAdaptiveInterval(): number {
    return this.autoAdaptiveInterval;
  }

  public isPerfDegraded(): boolean {
    return this.perfDegraded;
  }

  public getSnapshot(): AdaptiveFrameMonitorSnapshot {
    return {
      autoAdaptiveInterval: this.autoAdaptiveInterval,
      perfDegraded: this.perfDegraded,
      baselineFrameMs: this.baselineFrameMs,
      emaFrameMs: this.emaFrameMs,
      slowStreak: this.slowStreak,
      healthyStreak: this.healthyStreak,
    };
  }

  /**
   * Feeds a raw display frame interval (ms).
   * Returns whether `perfDegraded` changed on this sample.
   */
  public recordFrame(rawFrameMs: number): boolean {
    if (this.skipNextSample) {
      this.skipNextSample = false;
      return false;
    }
    if (!Number.isFinite(rawFrameMs) || rawFrameMs <= 4 || rawFrameMs >= 200) {
      return false;
    }

    // Track fastest observed healthy cadence tier (60/90/120Hz) without latching on noise
    const snappedCadence = rawFrameMs <= 9.8 ? HIGH_INTERVAL_MS : rawFrameMs <= 13.5 ? 1000 / 90 : STANDARD_INTERVAL_MS;
    if (!this.hasBaseline) {
      this.baselineFrameMs = snappedCadence;
      this.emaFrameMs = rawFrameMs;
      this.hasBaseline = true;
    } else {
      // Allow baseline to discover a faster panel cleanly, and gently drift up if display switched to 60Hz
      if (snappedCadence < this.baselineFrameMs && rawFrameMs <= snappedCadence * 1.15) {
        this.baselineFrameMs = snappedCadence;
      } else if (rawFrameMs >= 15.2 && rawFrameMs <= 18.2 && this.healthyStreak >= 12) {
        this.baselineFrameMs = STANDARD_INTERVAL_MS;
      }
      this.emaFrameMs += (rawFrameMs - this.emaFrameMs) * 0.2;
    }

    // Slow threshold scales with healthy baseline (e.g. >22ms on 60Hz, >16.5ms on 120Hz? Wait:
    // keep 60Hz panels smooth on Auto by degrading only when actually dropping frames past ~22ms.)
    const slowThresholdMs = Math.max(22, this.baselineFrameMs * 1.32);
    const healthyRecoveryLimitMs = Math.max(18.5, this.baselineFrameMs * 1.12);

    const prevDegraded = this.perfDegraded;

    if (rawFrameMs > slowThresholdMs) {
      this.slowStreak++;
      this.healthyStreak = 0;
      if (this.slowStreak >= 6) {
        this.autoAdaptiveInterval = STANDARD_INTERVAL_MS;
      }
      if (this.slowStreak >= 12) {
        this.perfDegraded = true;
      }
    } else if (rawFrameMs <= healthyRecoveryLimitMs) {
      // Healthy frame: decay slow streak immediately so sporadic GC spikes never latch degradation
      this.slowStreak = Math.max(0, this.slowStreak - 1);
      this.healthyStreak++;

      // Recover adaptive high cadence only when display genuinely delivers sub-13ms frames
      if (rawFrameMs < 13 && this.healthyStreak >= 12) {
        this.autoAdaptiveInterval = HIGH_INTERVAL_MS;
      }

      // Allow healthy 60Hz/90Hz/120Hz displays to recover from perfDegraded once stable
      if (this.perfDegraded && this.healthyStreak >= 24 && this.emaFrameMs <= healthyRecoveryLimitMs) {
        this.perfDegraded = false;
      }
    } else {
      // Mild jitter band between healthy limit and slow threshold: gently cool slow streak
      this.slowStreak = Math.max(0, this.slowStreak - 1);
      this.healthyStreak = Math.max(0, this.healthyStreak - 1);
    }

    return prevDegraded !== this.perfDegraded;
  }
}

/**
 * Shared requestAnimationFrame clock for all Amethyst Glass lens animations.
 * - Zero idle rendering: stops immediately when no animation needs frames.
 * - Stops immediately when tab is hidden or Reduced Motion is active.
 * - Respects Auto (adaptive up to 120Hz), Standard (up to 60Hz), and High (up to 120Hz).
 * - Uses small timestamp tolerance to avoid skipping legitimate display refresh frames.
 */
class GlassLensClock {
  private entries = new Set<LensClockEntry>();
  private rafId: number | null = null;
  private lastTickTime = 0;
  private lastEmitTime = 0;
  private monitor = new AdaptiveFrameMonitor();
  private perfListeners = new Set<(degraded: boolean) => void>();
  private listenerAttached = false;

  public isPerfDegraded(): boolean {
    return this.monitor.isPerfDegraded();
  }

  public subscribePerfDegraded(listener: (degraded: boolean) => void): () => void {
    this.perfListeners.add(listener);
    listener(this.monitor.isPerfDegraded());
    return () => {
      this.perfListeners.delete(listener);
    };
  }

  private emitPerfDegraded(next: boolean) {
    for (const listener of this.perfListeners) {
      listener(next);
    }
  }

  private ensureVisibilityListener() {
    if (this.listenerAttached || typeof document === 'undefined') return;
    this.listenerAttached = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stop();
      } else if (this.entries.size > 0) {
        this.start();
      }
    });
  }

  public getTargetInterval(rate: GlassAnimationRate | null): number | null {
    if (rate === null) return null; // Reduced Motion: snap immediately
    if (rate === 'standard') return STANDARD_INTERVAL_MS;
    if (rate === 'high') return HIGH_INTERVAL_MS;
    return this.monitor.getAutoAdaptiveInterval();
  }

  public subscribe(callback: LensFrameCallback, getRate: () => GlassAnimationRate | null): () => void {
    this.ensureVisibilityListener();
    const entry: LensClockEntry = { callback, getRate };
    this.entries.add(entry);
    this.start();
    return () => {
      this.entries.delete(entry);
      if (this.entries.size === 0) {
        this.stop();
      }
    };
  }

  public wake() {
    const isHidden = typeof document !== 'undefined' && document.hidden;
    if (this.entries.size > 0 && !isHidden) {
      this.start();
    }
  }

  private start() {
    if (this.rafId !== null || typeof window === 'undefined') return;
    this.lastTickTime = performance.now();
    this.lastEmitTime = 0;
    this.monitor.resetAfterResume();
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  public stop() {
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private tick = (now: number) => {
    this.rafId = null;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (this.entries.size === 0) return;

    // Measure raw display frame time for Auto adaptive load protection
    const rawFrameMs = this.lastTickTime > 0 ? now - this.lastTickTime : HIGH_INTERVAL_MS;
    this.lastTickTime = now;

    if (this.monitor.recordFrame(rawFrameMs)) {
      this.emitPerfDegraded(this.monitor.isPerfDegraded());
    }

    // Choose strictest effective cadence among active subscribers
    let minInterval: number | null = Infinity;
    let hasReducedMotion = false;
    for (const entry of this.entries) {
      const rate = entry.getRate();
      if (rate === null) {
        hasReducedMotion = true;
        minInterval = 0;
        break;
      }
      const interval = this.getTargetInterval(rate) ?? STANDARD_INTERVAL_MS;
      if (interval < minInterval) minInterval = interval;
    }

    const elapsedSinceEmit = this.lastEmitTime > 0 ? now - this.lastEmitTime : Infinity;
    const due =
      hasReducedMotion ||
      minInterval === 0 ||
      elapsedSinceEmit >= (minInterval === Infinity ? STANDARD_INTERVAL_MS : minInterval) - JITTER_TOLERANCE_MS;

    if (due) {
      const dtMs = this.lastEmitTime > 0 ? Math.min(50, Math.max(1, now - this.lastEmitTime)) : 16.67;
      // Use the actual emission time. On a 60 Hz panel the 120 Hz target
      // would otherwise accumulate 8.3 ms of phantom spring time each frame.
      this.lastEmitTime = now;

      const toRemove: LensClockEntry[] = [];
      for (const entry of Array.from(this.entries)) {
        const keepAlive = entry.callback(now, dtMs);
        if (!keepAlive) {
          toRemove.push(entry);
        }
      }
      for (const done of toRemove) {
        this.entries.delete(done);
      }
    }

    if (this.entries.size > 0) {
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  };
}

export const glassLensClock = new GlassLensClock();
