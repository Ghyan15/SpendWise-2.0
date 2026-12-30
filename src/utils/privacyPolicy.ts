import { AppPreferences } from '../types/finance';

/**
 * Privacy-by-Default policy helpers.
 * SpendWise always boots with financial values masked (privacyMode = true),
 * regardless of saved preferences or backup JSON contents.
 * Temporary in-session reveals remain active only for the current runtime session.
 */
export function enforceStartupPrivacy(prefs: AppPreferences): AppPreferences {
  if (prefs.privacyMode === true) return prefs;
  return { ...prefs, privacyMode: true };
}

/**
 * Produces the preferences object safe for durable persistence.
 * privacyMode is always stored as true so cold opens, new tabs, refreshes,
 * and reopened sessions never restore an unmasked state from disk.
 */
export function sanitizePreferencesForStorage(prefs: AppPreferences): AppPreferences {
  if (prefs.privacyMode === true) return prefs;
  return { ...prefs, privacyMode: true };
}

/**
 * Applies a partial preference update within the active session.
 * Non-privacy preference updates (theme, language, layout, accessibility)
 * strictly preserve the user's current in-session privacyMode state.
 */
export function mergeSessionPreferences(
  current: AppPreferences,
  patch: Partial<AppPreferences>
): AppPreferences {
  return {
    ...current,
    ...patch,
    dashboardCards: patch.dashboardCards
      ? { ...current.dashboardCards, ...patch.dashboardCards }
      : current.dashboardCards,
  };
}
