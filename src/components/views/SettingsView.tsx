import React, { useRef, useState } from 'react';
import {
  Download,
  Upload,
  Printer,
  Trash2,
  Database,
  RotateCcw,
  AlertTriangle,
  Sparkles,
  X,
  Compass,
  Play,
  User,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  CurrencyCode,
  FinancialDataset,
  GlassAnimationRate,
  GlassOpticsMode,
  GlassPreset,
  TextSize,
  ThemeMode,
} from '../../types/finance';
import { OpticalGlassPreview } from '../OpticalGlassPreview';
import {
  DEFAULT_GLASS_CONFIG,
  DEFAULT_GLASS_PRESET,
  GLASS_PRESETS,
  GlassMaterialConfig,
  detectGlassPreset,
  normalizeGlassConfig,
} from '../../utils/glassMaterial';
import { LANGUAGES } from '../../i18n/translations';
import { CURRENCY_META } from '../../utils/money';
import {
  exportSubscriptionsToCsv,
  exportTransactionsToCsv,
  triggerFileDownload,
  validateBackupJson,
} from '../../utils/csvUtils';
import { getRealLocalToday } from '../../utils/dateUtils';

export const SettingsView = React.memo(function SettingsView() {
  const {
    dataset,
    preferences,
    systemReducedMotion,
    effectiveReducedMotion,
    effectiveGlassTransparency,
    effectiveGlassControls,
    effectiveAnimationRate,
    effectiveOpticsMode,
    isDarkTheme,
    updatePreferences,
    effectiveToday,
    setSimulatedToday,
    isDemoMode,
    enterDemoMode,
    exitDemoMode,
    reloadDemoSamples,
    clearAllData,
    restoreDataset,
    setCsvModalOpen,
    replayIntro,
    startGuidedTour,
    pushToast,
    t,
  } = useApp();

  const [simDateInput, setSimDateInput] = useState(effectiveToday);
  const [nameInput, setNameInput] = useState(preferences.userName ?? '');
  const [confirmClear, setConfirmClear] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<FinancialDataset | null>(null);
  const backupRef = useRef<HTMLInputElement | null>(null);

  const activeDatasetName = isDemoMode ? t('demoData') : t('personalData');
  const glassOverriddenByA11y = preferences.reducedTransparency || preferences.highContrast;
  const opticsOverriddenByA11y = glassOverriddenByA11y || preferences.lightweightEffects;

  const glassConfig: GlassMaterialConfig = normalizeGlassConfig({
    transparency: preferences.glassTransparency,
    blur: preferences.glassBlur,
    reflection: preferences.glassReflection,
    refraction: preferences.glassRefraction,
    depth: preferences.glassDepth,
    magnification: preferences.glassMagnification,
    motion: preferences.glassMotion,
  });
  const activeGlassPreset: GlassPreset = detectGlassPreset(glassConfig);

  const applyGlassPreset = (preset: Exclude<GlassPreset, 'custom'>) => {
    const cfg = GLASS_PRESETS[preset];
    updatePreferences({
      glassPreset: preset,
      glassTransparency: cfg.transparency,
      glassBlur: cfg.blur,
      glassReflection: cfg.reflection,
      glassRefraction: cfg.refraction,
      glassDepth: cfg.depth,
      glassMagnification: cfg.magnification,
      glassMotion: cfg.motion,
    });
  };

  const updateGlassField = (field: keyof GlassMaterialConfig, value: number) => {
    const nextConfig: GlassMaterialConfig = { ...glassConfig, [field]: value };
    const nextPreset = detectGlassPreset(nextConfig);
    updatePreferences({
      glassPreset: nextPreset,
      glassTransparency: nextConfig.transparency,
      glassBlur: nextConfig.blur,
      glassReflection: nextConfig.reflection,
      glassRefraction: nextConfig.refraction,
      glassDepth: nextConfig.depth,
      glassMagnification: nextConfig.magnification,
      glassMotion: nextConfig.motion,
    });
  };

  const resetGlassDefaults = () => {
    updatePreferences({
      glassPreset: DEFAULT_GLASS_PRESET,
      glassTransparency: DEFAULT_GLASS_CONFIG.transparency,
      glassBlur: DEFAULT_GLASS_CONFIG.blur,
      glassReflection: DEFAULT_GLASS_CONFIG.reflection,
      glassRefraction: DEFAULT_GLASS_CONFIG.refraction,
      glassDepth: DEFAULT_GLASS_CONFIG.depth,
      glassMagnification: DEFAULT_GLASS_CONFIG.magnification,
      glassMotion: DEFAULT_GLASS_CONFIG.motion,
      glassOpticsMode: 'adaptive',
      glassAnimationRate: 'auto',
    });
  };

  const handleExportBackup = () => {
    triggerFileDownload(
      JSON.stringify(dataset, null, 2),
      `spendwise-backup-${isDemoMode ? 'demo' : 'personal'}-${effectiveToday}.json`,
      'application/json'
    );
    pushToast(t('exportBackup'));
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = validateBackupJson(text);
      if (!res.valid) {
        const localized = res.errorCode ? t(res.errorCode, t('backupInvalidError')) : t('backupInvalidError');
        pushToast(`${localized}`, 'error');
        return;
      }
      // Show preview confirmation dialog with counts & active dataset before mutating state
      setPendingRestore(res.dataset);
    } catch {
      pushToast(t('backupInvalidError'), 'error');
    } finally {
      if (backupRef.current) backupRef.current.value = '';
    }
  };

  const confirmRestore = () => {
    if (!pendingRestore) return;
    restoreDataset(pendingRestore);
    setPendingRestore(null);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#24163D] dark:text-[#F8F6FF]">
          {t('nav_settings')}
        </h1>
        <p className="text-xs md:text-sm text-[#5B4978] dark:text-[#C8BDE0] mt-0.5">
          {t('activeDatasetLabel')}:{' '}
          <strong className="text-[#24163D] dark:text-[#F8F6FF]">{activeDatasetName}</strong>
        </p>
      </div>

      {/* Profile & Guided Experience */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="sw-card rounded-3xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#24163D] dark:text-[#F8F6FF] inline-flex items-center gap-2">
            <User size={16} className="text-[#7045D9] dark:text-[#B99AFF]" aria-hidden="true" />
            <span>{t('yourNameLabel', 'Your name')}</span>
          </h2>
          <p className="text-xs text-[#5B4978] dark:text-[#C8BDE0]">
            {t('settingsNameHint', 'Stored only on this device for your personal greeting. Leave blank to stay anonymous.')}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={nameInput}
              maxLength={48}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder={t('yourNamePlaceholder', 'e.g., Aarav, Priya, Ghyan')}
              aria-label={t('yourNameLabel', 'Your name')}
              data-testid="settings-name-input"
              className="sw-field flex-1 min-w-[160px] px-3.5 py-2.5 text-sm min-h-[44px]"
            />
            <button
              type="button"
              onClick={() => {
                const trimmed = nameInput.trim().slice(0, 48);
                setNameInput(trimmed);
                updatePreferences({ userName: trimmed || undefined });
                pushToast(trimmed ? t('toastNameSaved', 'Display name updated.') : t('toastNameRemoved', 'Display name removed.'));
              }}
              data-testid="settings-name-save"
              className="sw-btn-primary px-4 min-h-[44px] rounded-xl text-xs font-semibold"
            >
              {t('save')}
            </button>
            {preferences.userName && (
              <button
                type="button"
                onClick={() => {
                  setNameInput('');
                  updatePreferences({ userName: undefined });
                  pushToast(t('toastNameRemoved', 'Display name removed.'));
                }}
                className="sw-btn-ghost px-3 min-h-[44px] rounded-xl text-xs font-semibold"
              >
                {t('removeName', 'Remove')}
              </button>
            )}
          </div>
        </section>

        <section className="sw-card rounded-3xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#24163D] dark:text-[#F8F6FF] inline-flex items-center gap-2">
            <Compass size={16} className="text-[#7045D9] dark:text-[#B99AFF]" aria-hidden="true" />
            <span>{t('exploreSpendWise', 'Explore SpendWise')}</span>
          </h2>
          <p className="text-xs text-[#5B4978] dark:text-[#C8BDE0]">
            {t('settingsTourHint', 'Replay the opening sequence or launch the guided showcase of all 8 core requirements and SpendWise innovations.')}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void startGuidedTour()}
              data-testid="settings-start-tour-btn"
              className="sw-btn-primary inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
            >
              <Compass size={14} aria-hidden="true" />
              <span>{t('startGuidedTour', 'Start Guided Tour')}</span>
            </button>
            <button
              type="button"
              onClick={replayIntro}
              data-testid="settings-replay-intro-btn"
              className="sw-btn-ghost inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
            >
              <Play size={14} aria-hidden="true" />
              <span>{t('replayIntro', 'Replay Introduction')}</span>
            </button>
          </div>
        </section>
      </div>

      {/* Appearance, Language & Accessibility Showcase */}
      <div data-tour="settings-showcase" className="space-y-5 scroll-mt-24">
      {/* Appearance & Language */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="sw-card rounded-3xl p-6 space-y-5 scroll-mt-24" data-tour="settings-appearance">
          <div className="space-y-4 scroll-mt-24" data-tour="settings-theme">
            <h2 className="text-base font-bold text-[#24163D] dark:text-[#F8F6FF]">{t('appearance')}</h2>
            <div className="sw-glass grid grid-cols-3 gap-1 p-1 rounded-xl">
              {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updatePreferences({ theme: mode })}
                  className={`py-2 min-h-[40px] rounded-lg text-xs font-semibold capitalize transition-colors ${
                    preferences.theme === mode
                      ? 'bg-[#7045D9] text-white shadow-sm'
                      : 'text-[#5B4978] dark:text-[#C8BDE0]'
                  }`}
                >
                  {t(`theme${mode.charAt(0).toUpperCase() + mode.slice(1)}`)}
                </button>
              ))}
            </div>
          </div>

          {/* Liquid Glass Customization */}
          <div className="space-y-3 pt-2 border-t border-[#24163D]/10 dark:border-white/10 scroll-mt-24" data-tour="settings-glass-custom">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#24163D] dark:text-[#F8F6FF] inline-flex items-center gap-1.5">
                <Sparkles size={13} className="text-[#7045D9] dark:text-[#B99AFF]" aria-hidden="true" />
                <span>{t('glassPresetLabel', 'Material preset')}</span>
              </span>
              <button
                type="button"
                data-testid="glass-reset-defaults"
                onClick={resetGlassDefaults}
                className="text-[11px] font-semibold text-[#5B4978] dark:text-[#C8BDE0] hover:text-[#7045D9] dark:hover:text-[#B99AFF] underline min-h-[28px] px-1"
              >
                {t('glassResetDefaults', 'Reset to defaults')}
              </button>
            </div>

            {/* Preset selector: Frosted / Balanced / Crystal / Custom */}
            <div
              className="sw-glass grid grid-cols-4 gap-1 p-1 rounded-xl"
              role="group"
              aria-label={t('glassPresetLabel', 'Material preset')}
              data-testid="glass-preset-selector"
            >
              {(
                [
                  { id: 'frosted', label: t('presetFrosted', 'Frosted') },
                  { id: 'balanced', label: t('presetBalanced', 'Balanced') },
                  { id: 'crystal', label: t('presetCrystal', 'Crystal') },
                  { id: 'custom', label: t('presetCustom', 'Custom') },
                ] as Array<{ id: GlassPreset; label: string }>
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={preset.id === 'custom' || glassOverriddenByA11y}
                  aria-pressed={activeGlassPreset === preset.id}
                  data-testid={`glass-preset-${preset.id}`}
                  onClick={() => {
                    if (preset.id !== 'custom') applyGlassPreset(preset.id);
                  }}
                  className={`py-1.5 min-h-[36px] rounded-lg text-[11px] font-semibold transition-colors disabled:cursor-default ${
                    activeGlassPreset === preset.id
                      ? 'bg-[#7045D9] text-white shadow-sm'
                      : 'text-[#5B4978] dark:text-[#C8BDE0] disabled:opacity-55'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Live interactive optical glass preview */}
            <OpticalGlassPreview
              opticsMode={effectiveOpticsMode}
              glassTransparency={effectiveGlassTransparency}
              glassControls={effectiveGlassControls}
              isDark={isDarkTheme}
              animationRate={effectiveAnimationRate}
              highContrast={preferences.highContrast}
              reducedTransparency={preferences.reducedTransparency}
              lightweightEffects={preferences.lightweightEffects}
              label={`${t('glassPreviewLabel', 'Amethyst Glass preview')} · ${effectiveGlassTransparency}%`}
            />

            {/* Primary transparency slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="sw-glass-transparency"
                  className="text-xs font-semibold text-[#24163D] dark:text-[#F8F6FF]"
                >
                  {t('glassTransparencyLabel', 'Liquid Glass transparency')}
                </label>
                <span className="text-xs font-bold tabular-nums text-[#7045D9] dark:text-[#B99AFF]" data-testid="glass-transparency-value">
                  {glassOverriddenByA11y ? '0%' : `${glassConfig.transparency}%`}
                </span>
              </div>
              <input
                id="sw-glass-transparency"
                type="range"
                min={0}
                max={100}
                step={1}
                value={glassConfig.transparency}
                disabled={glassOverriddenByA11y}
                onChange={(e) => updateGlassField('transparency', Number(e.target.value))}
                className="sw-slider w-full disabled:opacity-45"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={glassConfig.transparency}
                data-testid="glass-transparency-slider"
              />
              <div className="flex items-center justify-between text-[11px] text-[#5B4978] dark:text-[#C8BDE0]">
                <span>{t('glassOpaque', 'Opaque (0%)')}</span>
                <span>{t('glassClear', 'Clear (100%)')}</span>
              </div>
            </div>

            {/* Fine-tuning material sliders */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 pt-1">
              {(
                [
                  { id: 'blur', label: t('glassBlurLabel', 'Background diffusion'), value: glassConfig.blur },
                  { id: 'reflection', label: t('glassReflectionLabel', 'Reflection intensity'), value: glassConfig.reflection },
                  { id: 'refraction', label: t('glassRefractionLabel', 'Refraction intensity'), value: glassConfig.refraction },
                  { id: 'depth', label: t('glassDepthLabel', 'Optical depth'), value: glassConfig.depth },
                  { id: 'magnification', label: t('glassMagnificationLabel', 'Magnification strength'), value: glassConfig.magnification },
                  { id: 'motion', label: t('glassMotionLabel', 'Motion intensity'), value: glassConfig.motion },
                ] as Array<{ id: keyof GlassMaterialConfig; label: string; value: number }>
              ).map((ctrl) => (
                <div key={ctrl.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <label
                      htmlFor={`sw-glass-${ctrl.id}`}
                      className="font-semibold text-[#423363] dark:text-[#DCD5F2] truncate"
                    >
                      {ctrl.label}
                    </label>
                    <span className="font-bold tabular-nums text-[#7045D9] dark:text-[#B99AFF] shrink-0">
                      {glassOverriddenByA11y || (ctrl.id === 'motion' && effectiveReducedMotion) ? '0%' : `${ctrl.value}%`}
                    </span>
                  </div>
                  <input
                    id={`sw-glass-${ctrl.id}`}
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={ctrl.value}
                    disabled={glassOverriddenByA11y || (ctrl.id === 'motion' && effectiveReducedMotion)}
                    onChange={(e) => updateGlassField(ctrl.id, Number(e.target.value))}
                    className="sw-slider w-full disabled:opacity-45"
                    data-testid={`glass-${ctrl.id}-slider`}
                  />
                </div>
              ))}
            </div>

            {glassOverriddenByA11y && (
              <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-500/10 rounded-xl px-3 py-2">
                {t(
                  'glassOverriddenHint',
                  'Solid surfaces are active because Reduced Transparency or High Contrast is on. Your saved slider level is kept.'
                )}
              </p>
            )}

            {/* Glass Optics quality selector (4 tiers, independent from animation rate) */}
            <div className="pt-2.5 space-y-2 border-t border-[#24163D]/10 dark:border-white/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#24163D] dark:text-[#F8F6FF]">
                  {t('glassOpticsLabel', 'Glass Optics')}
                </span>
                <span className="text-[11px] font-semibold text-[#7045D9] dark:text-[#B99AFF] capitalize">
                  {opticsOverriddenByA11y
                    ? t('opticsLightweight', 'Lightweight')
                    : t(
                        preferences.glassOpticsMode === 'enhanced'
                          ? 'opticsEnhanced'
                          : preferences.glassOpticsMode === 'standard'
                          ? 'opticsStandard'
                          : preferences.glassOpticsMode === 'lightweight'
                          ? 'opticsLightweight'
                          : 'opticsAdaptive',
                        preferences.glassOpticsMode
                      )}
                </span>
              </div>
              <div
                className={`sw-glass grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl ${
                  opticsOverriddenByA11y ? 'opacity-55' : ''
                }`}
                role="group"
                aria-label={t('glassOpticsLabel', 'Glass Optics')}
                data-testid="glass-optics-selector"
              >
                {(
                  [
                    { id: 'adaptive', label: t('opticsAdaptive', 'Adaptive') },
                    { id: 'enhanced', label: t('opticsEnhanced', 'Enhanced') },
                    { id: 'standard', label: t('opticsStandard', 'Standard') },
                    { id: 'lightweight', label: t('opticsLightweight', 'Lightweight') },
                  ] as Array<{ id: GlassOpticsMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={opticsOverriddenByA11y}
                    aria-pressed={preferences.glassOpticsMode === opt.id}
                    data-testid={`glass-optics-${opt.id}`}
                    onClick={() => updatePreferences({ glassOpticsMode: opt.id })}
                    className={`py-2 px-1.5 min-h-[38px] rounded-lg text-[11px] font-semibold transition-colors disabled:cursor-not-allowed ${
                      preferences.glassOpticsMode === opt.id
                        ? 'bg-[#7045D9] text-white shadow-sm'
                        : 'text-[#5B4978] dark:text-[#C8BDE0]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[#5B4978] dark:text-[#C8BDE0]">
                {opticsOverriddenByA11y
                  ? t(
                      'glassOpticsOverriddenHint',
                      'Lightweight optics are active while Lightweight Effects, Reduced Transparency, or High Contrast is enabled.'
                    )
                  : t(
                      'glassOpticsHint',
                      'Drag across the preview to feel refraction, edge reflections, and lens depth.'
                    )}
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-[#24163D]/10 dark:border-white/10 space-y-2">
            <span className="block text-xs font-semibold text-[#5B4978] dark:text-[#C8BDE0]">
              {t('sidebarModeLabel', 'Sidebar behaviour')}
            </span>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#7045D9]/[0.07] dark:bg-white/[0.06] p-1">
              {(
                [
                  { id: 'auto', label: t('sidebarAuto', 'Auto') },
                  { id: 'expanded', label: t('sidebarExpanded', 'Expanded') },
                  { id: 'compact', label: t('sidebarCompact', 'Compact') },
                ] as const
              ).map((opt) => {
                const currentMode = preferences.sidebarMode ?? (preferences.sidebarCollapsed ? 'compact' : 'auto');
                const active = currentMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`sidebar-mode-${opt.id}`}
                    aria-pressed={active}
                    onClick={() =>
                      updatePreferences({
                        sidebarMode: opt.id,
                        sidebarCollapsed: opt.id === 'compact',
                      })
                    }
                    className={`py-2 px-1.5 min-h-[38px] rounded-lg text-[11px] font-semibold transition-colors ${
                      active
                        ? 'bg-[#7045D9] text-white shadow-sm'
                        : 'text-[#5B4978] dark:text-[#C8BDE0]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-[#24163D]/10 dark:border-white/10">
            <label htmlFor="sw-currency-select" className="block text-xs font-semibold text-[#5B4978] dark:text-[#C8BDE0] mb-1.5">
              {t('currencyFormat')}
            </label>
            <select
              id="sw-currency-select"
              value={preferences.currency}
              onChange={(e) => updatePreferences({ currency: e.target.value as CurrencyCode })}
              className="sw-field w-full px-3.5 py-2.5 text-sm min-h-[44px]"
            >
              {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_META[code].name}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[#5B4978] dark:text-[#C8BDE0] mt-1.5">{t('currencyNoFxNote')}</p>
          </div>
        </section>

        <section className="sw-card rounded-3xl p-6 space-y-4 scroll-mt-24" data-tour="settings-language">
          <h2 className="text-base font-bold text-[#24163D] dark:text-[#F8F6FF]">{t('language')}</h2>
          <div className="space-y-2">
            {LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => updatePreferences({ language: lang.code })}
                className={`w-full flex items-center justify-between px-4 min-h-[48px] rounded-xl text-sm font-semibold transition-colors ${
                  preferences.language === lang.code
                    ? 'bg-[#7045D9] text-white shadow-sm'
                    : 'sw-btn-ghost'
                }`}
              >
                <span>{lang.nativeLabel}</span>
                <span className="text-xs opacity-80">{lang.label}</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Accessibility & Motion */}
      <section className="sw-card rounded-3xl p-6 space-y-4 scroll-mt-24" data-tour="settings-accessibility">
        <h2 className="text-base font-bold text-[#24163D] dark:text-[#F8F6FF]">{t('accessibility')}</h2>

        {systemReducedMotion && (
          <div
            role="status"
            className="rounded-2xl border border-[#7045D9]/25 bg-[#7045D9]/10 px-4 py-3 text-xs text-[#24163D] dark:text-[#F8F6FF] flex items-start gap-2.5"
          >
            <AlertTriangle size={16} className="text-[#7045D9] dark:text-[#B99AFF] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t('reducedMotionOsActive')}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2">
          <ToggleRow
            label={t('highContrast')}
            checked={preferences.highContrast}
            onChange={(v) => updatePreferences({ highContrast: v })}
          />
          <ToggleRow
            label={t('reducedTransparency')}
            checked={preferences.reducedTransparency}
            onChange={(v) => updatePreferences({ reducedTransparency: v })}
          />
          <ToggleRow
            label={t('reducedMotion')}
            hint={
              systemReducedMotion
                ? t('reducedMotionSavedHint')
                : effectiveReducedMotion
                ? t('status_active')
                : undefined
            }
            checked={preferences.reducedMotion}
            onChange={(v) => updatePreferences({ reducedMotion: v })}
          />
          <ToggleRow
            label={t('lightweightEffectsLabel', 'Lightweight effects mode')}
            hint={t('lightweightEffectsHint', 'Uses simpler blurs and reflections for smoother performance.')}
            checked={preferences.lightweightEffects}
            onChange={(v) => updatePreferences({ lightweightEffects: v })}
          />
          <ToggleRow
            label={t('colorBlindCharts')}
            checked={preferences.colorBlindFriendly}
            onChange={(v) => updatePreferences({ colorBlindFriendly: v })}
          />
          <ToggleRow
            label={t('increasedSpacing')}
            checked={preferences.increasedSpacing}
            onChange={(v) => updatePreferences({ increasedSpacing: v })}
          />
          <ToggleRow
            label={t('readingFont')}
            checked={preferences.readingFont}
            onChange={(v) => updatePreferences({ readingFont: v })}
          />
        </div>

        {/* Glass animation rate selector (disabled immediately when Reduced Motion is active, retaining saved choice) */}
        <div className="pt-3 border-t border-[#24163D]/10 dark:border-white/10 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-sm font-semibold text-[#24163D] dark:text-[#F8F6FF] block">
                {t('glassAnimRateLabel', 'Glass animation rate')}
              </span>
              <span className="text-[11px] text-[#5B4978] dark:text-[#C8BDE0] block">
                {effectiveReducedMotion
                  ? t(
                      'glassAnimRateDisabledHint',
                      'Paused while Reduced Motion is active. Your saved preference will resume when motion is enabled.'
                    )
                  : t('glassAnimRateHint', 'Follows your display refresh rate; stops automatically when idle.')}
              </span>
            </div>
            <div
              className={`sw-glass flex items-center p-1 rounded-xl gap-1 ${
                effectiveReducedMotion ? 'opacity-50' : ''
              }`}
              role="group"
              aria-label={t('glassAnimRateLabel', 'Glass animation rate')}
              data-testid="animation-rate-selector"
            >
              {(
                [
                  { id: 'auto', label: t('rateAutoAdaptive', 'Auto / Adaptive') },
                  { id: 'standard', label: t('rateStandard60', 'Standard — Up to 60 FPS') },
                  { id: 'high', label: t('rateHigh120', 'High — Up to 120 FPS') },
                ] as Array<{ id: GlassAnimationRate; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={effectiveReducedMotion}
                  aria-pressed={preferences.glassAnimationRate === opt.id}
                  onClick={() => updatePreferences({ glassAnimationRate: opt.id })}
                  className={`px-3 min-h-[38px] rounded-lg text-xs font-semibold transition-colors disabled:cursor-not-allowed ${
                    preferences.glassAnimationRate === opt.id
                      ? 'bg-[#7045D9] text-white shadow-sm'
                      : 'text-[#5B4978] dark:text-[#C8BDE0]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-[#24163D]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-medium text-[#24163D] dark:text-[#F8F6FF]">{t('textSize')}</span>
          <div className="sw-glass flex items-center p-1 rounded-xl gap-1">
            {(['normal', 'large', 'xlarge'] as TextSize[]).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => updatePreferences({ textSize: sz })}
                className={`px-3.5 min-h-[38px] rounded-lg text-xs font-semibold ${
                  preferences.textSize === sz
                    ? 'bg-[#7045D9] text-white shadow-sm'
                    : 'text-[#5B4978] dark:text-[#C8BDE0]'
                }`}
              >
                {sz === 'normal' ? t('textSizeNormal') : sz === 'large' ? t('textSizeLarge') : t('textSizeXLarge')}
              </button>
            ))}
          </div>
        </div>
      </section>
      </div>

      {/* Date Simulation & Demo Mode Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 scroll-mt-24" data-tour="settings-demo-controls">
        <section className="sw-card rounded-3xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#24163D] dark:text-[#F8F6FF]">{t('dateSimulation')}</h2>
          <p className="text-xs text-[#5B4978] dark:text-[#C8BDE0]">{t('dateSimulationDesc')}</p>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={simDateInput}
              onChange={(e) => setSimDateInput(e.target.value)}
              aria-label={t('simulatedDate')}
              className="sw-field flex-1 px-3 py-2.5 text-sm tabular-nums min-h-[44px]"
            />
            <button
              type="button"
              onClick={() => setSimulatedToday(simDateInput)}
              className="sw-btn-primary px-4 min-h-[44px] rounded-xl text-xs font-semibold"
            >
              {t('apply')}
            </button>
          </div>
          <div className="flex items-center justify-between text-xs text-[#5B4978] dark:text-[#C8BDE0]">
            <span>
              <strong className="tabular-nums text-[#24163D] dark:text-[#F8F6FF]">{effectiveToday}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setSimulatedToday(undefined);
                setSimDateInput(getRealLocalToday());
              }}
              className="inline-flex items-center gap-1 text-[#7045D9] dark:text-[#B99AFF] font-semibold hover:underline min-h-[36px]"
            >
              <RotateCcw size={13} />
              <span>{t('resetToday')}</span>
            </button>
          </div>
        </section>

        <section className="sw-card rounded-3xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#24163D] dark:text-[#F8F6FF]">{t('demoControls')}</h2>
          <p className="text-xs text-[#5B4978] dark:text-[#C8BDE0]">
            {t('activeDatasetLabel')}: <strong className="text-[#24163D] dark:text-[#F8F6FF]">{activeDatasetName}</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            {isDemoMode ? (
              <button
                type="button"
                onClick={exitDemoMode}
                className="sw-btn-ghost inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
              >
                <Database size={14} />
                <span>{t('exitDemo')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={enterDemoMode}
                className="sw-btn-primary inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
              >
                <Database size={14} />
                <span>{t('loadDemo')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={reloadDemoSamples}
              className="sw-btn-ghost inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
            >
              <RotateCcw size={14} />
              <span>{t('reloadDemoSamples')}</span>
            </button>
          </div>
        </section>
      </div>

      {/* Data Management, Backups & Mode-Isolated Clear */}
      <section id="sw-data-management" className="sw-card rounded-3xl p-6 space-y-4 scroll-mt-24">
        <h2 className="text-base font-bold text-[#24163D] dark:text-[#F8F6FF]">{t('dataManagement')}</h2>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setCsvModalOpen(true)}
            className="sw-btn-ghost inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
          >
            <Upload size={14} />
            <span>{t('importCsv')}</span>
          </button>
          <button
            type="button"
            onClick={() => triggerFileDownload(exportTransactionsToCsv(dataset.transactions), `spendwise-transactions-${effectiveToday}.csv`)}
            className="sw-btn-ghost inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
          >
            <Download size={14} />
            <span>{t('nav_transactions')} CSV</span>
          </button>
          <button
            type="button"
            onClick={() => triggerFileDownload(exportSubscriptionsToCsv(dataset.subscriptions), `spendwise-subscriptions-${effectiveToday}.csv`)}
            className="sw-btn-ghost inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
          >
            <Download size={14} />
            <span>{t('nav_subscriptions')} CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportBackup}
            className="sw-btn-ghost inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
          >
            <Download size={14} />
            <span>{t('exportBackup')}</span>
          </button>
          <input ref={backupRef} type="file" accept="application/json,.json" className="hidden" onChange={handleRestoreFile} data-testid="restore-backup-input" />
          <button
            type="button"
            onClick={() => backupRef.current?.click()}
            className="sw-btn-ghost inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
          >
            <Upload size={14} />
            <span>{t('restoreBackup')}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="sw-btn-ghost inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-semibold"
          >
            <Printer size={14} />
            <span>{t('printReport')}</span>
          </button>
        </div>

        {/* Mode-isolated Clear Data Control */}
        <div className="pt-4 border-t border-[#24163D]/10 dark:border-white/10 space-y-3">
          <div className="text-xs text-[#5B4978] dark:text-[#C8BDE0]">
            <strong className="text-[#24163D] dark:text-[#F8F6FF]">
              {isDemoMode ? t('clearConfirmTitleDemo') : t('clearConfirmTitlePersonal')}
            </strong>{' '}
            <span>{isDemoMode ? t('clearDemoWarning') : t('clearPersonalWarning')}</span>
          </div>
          {confirmClear ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await clearAllData();
                  setConfirmClear(false);
                }}
                className="px-4 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                {t('confirmClearAction')} ({activeDatasetName})
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="sw-btn-ghost px-4 min-h-[44px] rounded-xl text-xs font-semibold"
              >
                {t('cancel')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-red-500/12 text-red-700 dark:text-red-300 text-xs font-semibold hover:bg-red-600 hover:text-white transition-colors"
            >
              <Trash2 size={14} />
              <span>{isDemoMode ? t('clearDemoData') : t('clearPersonalData')}</span>
            </button>
          )}
        </div>
      </section>

      {/* Restore Backup Preview Confirmation Dialog */}
      {pendingRestore && (
        <div
          className="fixed inset-0 z-50 bg-[#151125]/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPendingRestore(null)}
          role="dialog"
          aria-modal="true"
          aria-label={t('restorePreviewTitle', 'Confirm backup restore')}
          data-testid="restore-preview-modal"
        >
          <div className="w-full max-w-md sw-card rounded-3xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#24163D] dark:text-[#F8F6FF]">
                {t('restorePreviewTitle', 'Confirm backup restore')}
              </h2>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                aria-label={t('close')}
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-[#5B4978] dark:text-[#C8BDE0]"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-[#5B4978] dark:text-[#C8BDE0] leading-relaxed">
              {t('restorePreviewDesc', 'This will replace only the active dataset')}:{' '}
              <strong className="text-[#24163D] dark:text-[#F8F6FF]">{activeDatasetName}</strong>.
            </p>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <PreviewCount label={t('nav_transactions')} count={pendingRestore.transactions.length} />
              <PreviewCount label={t('nav_subscriptions')} count={pendingRestore.subscriptions.length} />
              <PreviewCount label={t('recurringBills', 'Recurring bills')} count={pendingRestore.recurringTemplates.length} />
              <PreviewCount label={t('nav_budgets')} count={Object.keys(pendingRestore.budgets).length} />
              <PreviewCount label={t('nav_goals')} count={pendingRestore.savingsGoals.length} />
              <PreviewCount label={t('plannedPurchases')} count={pendingRestore.plannedPurchases.length} />
              <PreviewCount label={t('notifications')} count={pendingRestore.notifications.length} />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="sw-btn-ghost px-4 min-h-[44px] rounded-xl text-xs font-semibold"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={confirmRestore}
                className="sw-btn-primary px-4 min-h-[44px] rounded-xl text-xs font-semibold"
                data-testid="confirm-restore-btn"
              >
                {t('confirmRestoreAction', 'Restore backup')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

function PreviewCount({ label, count }: { label: string; count: number }) {
  return (
    <div className="rounded-xl px-3 py-2 bg-[#7045D9]/[0.06] dark:bg-white/[0.06] flex items-center justify-between gap-2">
      <span className="text-[#5B4978] dark:text-[#C8BDE0] truncate">{label}</span>
      <span className="font-bold tabular-nums text-[#24163D] dark:text-[#F8F6FF]">{count}</span>
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 py-2 cursor-pointer min-h-[48px]">
      <div className="min-w-0">
        <span className="text-sm font-medium text-[#24163D] dark:text-[#F8F6FF] block">{label}</span>
        {hint && <span className="text-[11px] text-[#5B4978] dark:text-[#C8BDE0] block">{hint}</span>}
      </div>
      <span className="relative inline-flex items-center shrink-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="sr-only peer"
        />
        <span className="w-11 h-6 rounded-full bg-[#24163D]/20 dark:bg-white/20 peer-checked:bg-[#7045D9] transition-colors" />
        <span className="absolute left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}
