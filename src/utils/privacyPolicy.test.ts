import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  enforceStartupPrivacy,
  sanitizePreferencesForStorage,
  mergeSessionPreferences,
} from './privacyPolicy';
import { AppPreferences } from '../types/finance';

function makePrefs(overrides: Partial<AppPreferences> = {}): AppPreferences {
  return {
    language: 'en',
    currency: 'INR',
    theme: 'system',
    highContrast: false,
    reducedTransparency: false,
    reducedMotion: false,
    colorBlindFriendly: false,
    textSize: 'normal',
    increasedSpacing: false,
    readingFont: false,
    privacyMode: true,
    sidebarCollapsed: false,
    dashboardCards: {
      summaryGrid: true,
      warnings: true,
      upcomingRenewals: true,
      healthScore: true,
      insights: true,
      categoryChart: true,
      trendChart: true,
      budgetProgress: true,
      recentTransactions: true,
      savingsGoals: true,
    },
    hasClearedData: false,
    hasClearedPersonalData: false,
    hasClearedDemoData: false,
    lastImportTransactionIds: [],
    lastImportPersonalIds: [],
    lastImportDemoIds: [],
    onboardingDismissed: false,
    introCompleted: false,
    glassTransparency: 60,
    glassAnimationRate: 'auto',
    glassOpticsMode: 'adaptive',
    lightweightEffects: false,
    simulatedToday: undefined,
    ...overrides,
  };
}

describe('privacyPolicy', () => {
  it('forces privacyMode to true on startup even when saved preference is false', () => {
    const saved = makePrefs({ privacyMode: false, theme: 'dark', language: 'hi' });
    const resolved = enforceStartupPrivacy(saved);
    assert.equal(resolved.privacyMode, true);
    assert.equal(resolved.theme, 'dark');
    assert.equal(resolved.language, 'hi');
  });

  it('returns the same reference when privacyMode is already true on startup', () => {
    const saved = makePrefs({ privacyMode: true });
    assert.strictEqual(enforceStartupPrivacy(saved), saved);
  });

  it('never writes privacyMode=false into durable storage', () => {
    const revealed = makePrefs({ privacyMode: false, sidebarCollapsed: true });
    const stored = sanitizePreferencesForStorage(revealed);
    assert.equal(stored.privacyMode, true);
    assert.equal(stored.sidebarCollapsed, true);
    // Does not mutate the in-memory revealed object
    assert.equal(revealed.privacyMode, false);
  });

  it('preserves temporary in-session reveal across theme, language, and accessibility changes', () => {
    const revealed = makePrefs({ privacyMode: false });
    const afterTheme = mergeSessionPreferences(revealed, { theme: 'dark' });
    assert.equal(afterTheme.privacyMode, false);
    assert.equal(afterTheme.theme, 'dark');

    const afterLang = mergeSessionPreferences(afterTheme, { language: 'gu' });
    assert.equal(afterLang.privacyMode, false);
    assert.equal(afterLang.language, 'gu');
  });

  it('re-masks cleanly on bfcache/refresh via enforceStartupPrivacy', () => {
    const revealed = makePrefs({ privacyMode: false });
    const restored = enforceStartupPrivacy(revealed);
    assert.equal(restored.privacyMode, true);
  });
});
