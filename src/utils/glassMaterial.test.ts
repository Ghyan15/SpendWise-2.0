import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GLASS_CONFIG,
  GLASS_PRESETS,
  computeGlassCssVars,
  detectGlassPreset,
  extractShaderControls,
  normalizeGlassConfig,
  normalizeGlassPreset,
} from './glassMaterial';

test('default glass config matches the Balanced preset', () => {
  assert.deepEqual(DEFAULT_GLASS_CONFIG, GLASS_PRESETS.balanced);
  assert.equal(detectGlassPreset(GLASS_PRESETS.balanced), 'balanced');
  assert.equal(detectGlassPreset(GLASS_PRESETS.frosted), 'frosted');
  assert.equal(detectGlassPreset(GLASS_PRESETS.crystal), 'crystal');
});

test('detectGlassPreset returns custom when any control diverges', () => {
  assert.equal(detectGlassPreset({ ...GLASS_PRESETS.balanced, transparency: 65 }), 'custom');
  assert.equal(detectGlassPreset({ ...GLASS_PRESETS.crystal, blur: 40 }), 'custom');
});

test('normalizeGlassConfig clamps out-of-range and non-finite values safely', () => {
  const norm = normalizeGlassConfig({
    transparency: 150,
    blur: -20,
    reflection: Number.NaN,
    refraction: 62.6,
    depth: Number.POSITIVE_INFINITY,
    magnification: 0,
    motion: 120,
  });
  assert.deepEqual(norm, {
    transparency: 100,
    blur: 0,
    reflection: GLASS_PRESETS.balanced.reflection,
    refraction: 63,
    depth: GLASS_PRESETS.balanced.depth,
    magnification: 0,
    motion: 100,
  });
});

test('normalizeGlassPreset falls back cleanly to balanced', () => {
  assert.equal(normalizeGlassPreset('frosted'), 'frosted');
  assert.equal(normalizeGlassPreset('crystal'), 'crystal');
  assert.equal(normalizeGlassPreset('custom'), 'custom');
  assert.equal(normalizeGlassPreset('unknown'), 'balanced');
  assert.equal(normalizeGlassPreset(undefined), 'balanced');
});

test('computeGlassCssVars forces opaque calm surfaces for reduced transparency and high contrast', () => {
  const rt = computeGlassCssVars(GLASS_PRESETS.crystal, {
    reducedTransparency: true,
    highContrast: false,
    lightweightEffects: false,
  });
  assert.equal(rt['--sw-glass-t'], '0');
  assert.equal(rt['--sw-glass-blur-scale'], '0');
  assert.equal(rt['--sw-glass-refl'], '0');
  assert.equal(rt['--sw-glass-refr'], '0');

  const hc = computeGlassCssVars(GLASS_PRESETS.crystal, {
    reducedTransparency: false,
    highContrast: true,
    lightweightEffects: false,
  });
  assert.equal(hc['--sw-glass-t'], '0');
  assert.equal(hc['--sw-glass-blur-scale'], '0');
});

test('computeGlassCssVars zeroes blur and refraction in lightweight effects mode while retaining transparency', () => {
  const lw = computeGlassCssVars(GLASS_PRESETS.balanced, {
    reducedTransparency: false,
    highContrast: false,
    lightweightEffects: true,
  });
  assert.equal(Number(lw['--sw-glass-t']), 0.6);
  assert.equal(Number(lw['--sw-glass-blur-scale']), 0);
  assert.equal(Number(lw['--sw-glass-refr']), 0);
  assert.ok(Number(lw['--sw-glass-refl']) <= 0.15);
});

test('transparency slider scales blur proportionally while staying contrast-safe', () => {
  const low = computeGlassCssVars({ ...GLASS_PRESETS.balanced, transparency: 10 }, {
    reducedTransparency: false,
    highContrast: false,
    lightweightEffects: false,
  });
  const high = computeGlassCssVars({ ...GLASS_PRESETS.balanced, transparency: 90 }, {
    reducedTransparency: false,
    highContrast: false,
    lightweightEffects: false,
  });
  assert.ok(Number(high['--sw-glass-t']) > Number(low['--sw-glass-t']));
  assert.ok(Number(high['--sw-glass-blur-scale']) > Number(low['--sw-glass-blur-scale']));
});

test('extractShaderControls returns normalized optical tuning fields', () => {
  const controls = extractShaderControls({ reflection: 70, refraction: 45, depth: 80, magnification: 60, motion: 90 });
  assert.deepEqual(controls, {
    reflection: 70,
    refraction: 45,
    depth: 80,
    magnification: 60,
    motion: 90,
  });
});
