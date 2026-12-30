import type { GlassPreset } from '../types/finance';

export interface GlassMaterialConfig {
  /** Main transparency level: 0 (opaque) to 100 (clearest contrast-safe tint) */
  transparency: number;
  /** Background diffusion/blur scale: 0..100 */
  blur: number;
  /** Surface & rim reflection intensity: 0..100 */
  reflection: number;
  /** Optical refraction intensity (Level 3 WebGL lens): 0..100 */
  refraction: number;
  /** Perceived optical thickness & elevation shadow depth: 0..100 */
  depth: number;
  /** Lens magnification strength: 0..100 */
  magnification: number;
  /** Glass motion / elastic response intensity: 0..100 */
  motion: number;
}

export interface GlassShaderControls {
  reflection: number;
  refraction: number;
  depth: number;
  magnification: number;
  motion: number;
}

export const GLASS_PRESETS: Record<Exclude<GlassPreset, 'custom'>, GlassMaterialConfig> = {
  frosted: {
    transparency: 40,
    blur: 82,
    reflection: 38,
    refraction: 40,
    depth: 48,
    magnification: 42,
    motion: 65,
  },
  balanced: {
    transparency: 60,
    blur: 55,
    reflection: 55,
    refraction: 60,
    depth: 55,
    magnification: 55,
    motion: 75,
  },
  crystal: {
    transparency: 82,
    blur: 28,
    reflection: 78,
    refraction: 82,
    depth: 74,
    magnification: 68,
    motion: 85,
  },
};

export const DEFAULT_GLASS_PRESET: GlassPreset = 'balanced';
export const DEFAULT_GLASS_CONFIG: GlassMaterialConfig = { ...GLASS_PRESETS.balanced };

function clampPct(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function normalizeGlassPreset(value: unknown): GlassPreset {
  if (value === 'frosted' || value === 'balanced' || value === 'crystal' || value === 'custom') {
    return value;
  }
  return DEFAULT_GLASS_PRESET;
}

export function normalizeGlassConfig(input: Partial<GlassMaterialConfig>): GlassMaterialConfig {
  const base = GLASS_PRESETS.balanced;
  return {
    transparency: clampPct(input.transparency, base.transparency),
    blur: clampPct(input.blur, base.blur),
    reflection: clampPct(input.reflection, base.reflection),
    refraction: clampPct(input.refraction, base.refraction),
    depth: clampPct(input.depth, base.depth),
    magnification: clampPct(input.magnification, base.magnification),
    motion: clampPct(input.motion, base.motion),
  };
}

export function detectGlassPreset(config: GlassMaterialConfig): GlassPreset {
  const matches = (target: GlassMaterialConfig) =>
    config.transparency === target.transparency &&
    config.blur === target.blur &&
    config.reflection === target.reflection &&
    config.refraction === target.refraction &&
    config.depth === target.depth &&
    config.magnification === target.magnification &&
    config.motion === target.motion;

  if (matches(GLASS_PRESETS.frosted)) return 'frosted';
  if (matches(GLASS_PRESETS.balanced)) return 'balanced';
  if (matches(GLASS_PRESETS.crystal)) return 'crystal';
  return 'custom';
}

export function extractShaderControls(config: Partial<GlassMaterialConfig>): GlassShaderControls {
  const norm = normalizeGlassConfig(config);
  return {
    reflection: norm.reflection,
    refraction: norm.refraction,
    depth: norm.depth,
    magnification: norm.magnification,
    motion: norm.motion,
  };
}

export interface GlassCssVars {
  '--sw-glass-t': string;
  '--sw-glass-blur-scale': string;
  '--sw-glass-refl': string;
  '--sw-glass-refr': string;
  '--sw-glass-depth': string;
  '--sw-glass-mag': string;
}

export function computeGlassCssVars(
  config: Partial<GlassMaterialConfig>,
  a11y: {
    reducedTransparency: boolean;
    highContrast: boolean;
    lightweightEffects: boolean;
  }
): GlassCssVars {
  if (a11y.reducedTransparency || a11y.highContrast) {
    return {
      '--sw-glass-t': '0',
      '--sw-glass-blur-scale': '0',
      '--sw-glass-refl': '0',
      '--sw-glass-refr': '0',
      '--sw-glass-depth': '0.35',
      '--sw-glass-mag': '0',
    };
  }

  const norm = normalizeGlassConfig(config);
  const t = norm.transparency / 100;
  // Scale blur smoothly so 0% blur is crisp crystal clear while 55% matches balanced ~1x.
  const blurScale = a11y.lightweightEffects ? 0 : Math.max(0, Math.min(1.8, (norm.blur / 55) * (0.35 + t * 0.65)));
  const reflScale = a11y.lightweightEffects ? 0.15 : Math.max(0, Math.min(1.6, norm.reflection / 55));
  const refrScale = a11y.lightweightEffects ? 0 : Math.max(0, Math.min(1.6, norm.refraction / 60));
  const depthScale = Math.max(0.25, Math.min(1.65, norm.depth / 55));
  const magScale = Math.max(0, Math.min(1.4, norm.magnification / 55));

  return {
    '--sw-glass-t': t.toFixed(3),
    '--sw-glass-blur-scale': blurScale.toFixed(3),
    '--sw-glass-refl': reflScale.toFixed(3),
    '--sw-glass-refr': refrScale.toFixed(3),
    '--sw-glass-depth': depthScale.toFixed(3),
    '--sw-glass-mag': magScale.toFixed(3),
  };
}
