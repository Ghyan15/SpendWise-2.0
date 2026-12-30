import { CurrencyCode } from '../types/finance';

export const CURRENCY_META: Record<CurrencyCode, { symbol: string; locale: string; name: string }> = {
  INR: { symbol: '₹', locale: 'en-IN', name: 'Indian Rupee (₹)' },
  USD: { symbol: '$', locale: 'en-US', name: 'US Dollar ($)' },
  EUR: { symbol: '€', locale: 'de-DE', name: 'Euro (€)' },
  GBP: { symbol: '£', locale: 'en-GB', name: 'British Pound (£)' },
};

/**
 * Converts a major currency input (e.g. 1250.50) safely into integer minor units (125050 paise).
 * Returns null if invalid, non-finite, or exceeds 2 decimal places.
 */
export function parseAmountToMinor(input: string | number): number | null {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    const str = String(input);
    if (/[eE]/.test(str)) {
      const fixed = input.toFixed(2);
      return parseAmountToMinor(fixed);
    }
    return parseAmountToMinor(str);
  }
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Reject internal whitespace, embedded currency symbols, or non-numeric garbage (e.g. "1 2", "1$2", "12abc")
  let sign = '';
  let rest = trimmed;
  if (rest.startsWith('-') || rest.startsWith('+')) {
    sign = rest[0] === '-' ? '-' : '';
    rest = rest.slice(1).trimStart();
  }
  // Allow optional single leading currency symbol (₹, $, €, £)
  if (/^[₹$€£]/.test(rest)) {
    rest = rest.slice(1).trimStart();
  }
  if (!rest) return null;

  // Valid formats:
  // - Plain integer or decimal with up to 2 fractional digits: 100, 100.5, 100.50
  // - Standard 3-digit grouping: 1,234 or 1,234,567.89
  // - Indian grouping: 12,345 or 1,23,456.78
  const plainPattern = /^\d+(?:\.\d{1,2})?$/;
  const stdGroupPattern = /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/;
  const indianGroupPattern = /^\d{1,2}(?:,\d{2})*,\d{3}(?:\.\d{1,2})?$/;

  if (!plainPattern.test(rest) && !stdGroupPattern.test(rest) && !indianGroupPattern.test(rest)) {
    return null;
  }

  const normalized = rest.replace(/,/g, '');
  const [intPart, fracPart = ''] = normalized.split('.');
  const fracPadded = (fracPart + '00').slice(0, 2);
  const intNum = Number(intPart);
  const fracNum = Number(fracPadded);
  if (!Number.isSafeInteger(intNum) || !Number.isSafeInteger(fracNum)) return null;
  const minor = intNum * 100 + fracNum;
  if (!Number.isSafeInteger(minor)) return null;
  if (minor === 0) return 0; // avoid -0
  return sign === '-' ? -minor : minor;
}

export function minorToMajorString(amountMinor: number): string {
  const safe = Number.isFinite(amountMinor) ? Math.round(amountMinor) : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const major = Math.floor(abs / 100);
  const minor = abs % 100;
  return `${negative ? '-' : ''}${major}.${String(minor).padStart(2, '0')}`;
}

export function minorToMajorNumber(amountMinor: number): number {
  if (!Number.isFinite(amountMinor)) return 0;
  return Math.round(amountMinor) / 100;
}

/**
 * Formats integer minor units with Indian numbering conventions by default (e.g., ₹1,25,000.00).
 * Does not invent FX conversions — only changes display formatting symbol/grouping.
 */
export function formatMoney(
  amountMinor: number,
  currency: CurrencyCode = 'INR',
  options?: { hideDecimalsIfZero?: boolean; showSign?: boolean; privacyMode?: boolean }
): string {
  if (options?.privacyMode) {
    return `${CURRENCY_META[currency].symbol}••••`;
  }
  const safeMinor = Number.isFinite(amountMinor) ? Math.round(amountMinor) : 0;
  const isNeg = safeMinor < 0;
  const absMajor = Math.abs(safeMinor) / 100;
  const hasDecimals = Math.abs(safeMinor) % 100 !== 0;
  const minimumFractionDigits = options?.hideDecimalsIfZero && !hasDecimals ? 0 : 2;
  const maximumFractionDigits = options?.hideDecimalsIfZero && !hasDecimals ? 0 : 2;

  const meta = CURRENCY_META[currency] || CURRENCY_META.INR;
  const formattedNumber = new Intl.NumberFormat(meta.locale, {
    minimumFractionDigits,
    maximumFractionDigits,
  }).format(absMajor);

  const prefix = isNeg ? '-' : options?.showSign && safeMinor > 0 ? '+' : '';
  return `${prefix}${meta.symbol}${formattedNumber}`;
}

export function formatCompactMoney(
  amountMinor: number,
  currency: CurrencyCode = 'INR',
  privacyMode = false
): string {
  if (privacyMode) {
    return `${CURRENCY_META[currency].symbol}••`;
  }
  const safeMinor = Number.isFinite(amountMinor) ? Math.round(amountMinor) : 0;
  const isNeg = safeMinor < 0;
  const absMajor = Math.abs(safeMinor) / 100;
  const sym = (CURRENCY_META[currency] || CURRENCY_META.INR).symbol;
  if (currency === 'INR') {
    if (absMajor >= 10000000) return `${isNeg ? '-' : ''}${sym}${(absMajor / 10000000).toFixed(1)}Cr`;
    if (absMajor >= 100000) return `${isNeg ? '-' : ''}${sym}${(absMajor / 100000).toFixed(1)}L`;
    if (absMajor >= 1000) return `${isNeg ? '-' : ''}${sym}${(absMajor / 1000).toFixed(absMajor >= 10000 ? 0 : 1)}k`;
  } else {
    if (absMajor >= 1000000) return `${isNeg ? '-' : ''}${sym}${(absMajor / 1000000).toFixed(1)}M`;
    if (absMajor >= 1000) return `${isNeg ? '-' : ''}${sym}${(absMajor / 1000).toFixed(absMajor >= 10000 ? 0 : 1)}k`;
  }
  return formatMoney(safeMinor, currency, { hideDecimalsIfZero: true });
}

export function safePercent(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }
  // Truncate toward zero at 2 decimals so 79.999% never falsely renders as 80% or 99.999% as 100%
  return Math.trunc((numerator / denominator) * 10000 + Math.sign(numerator) * 1e-9) / 100;
}

export function formatUtilizationPercent(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return '0%';
  const truncatedHundredths = Math.trunc(pct * 100 + Math.sign(pct) * 1e-9);
  const truncated = truncatedHundredths / 100;
  if (truncatedHundredths % 100 === 0) return `${truncated}%`;
  const fixed2 = truncated.toFixed(2);
  if (fixed2.endsWith('0')) {
    return `${truncated.toFixed(1)}%`;
  }
  return `${fixed2}%`;
}

/**
 * Masks currency amounts embedded in free text across INR, USD, EUR (including 1.234.567,89),
 * and GBP formats, preserving the symbol.
 */
export function maskAmountsInText(
  text: string,
  _fallbackCurrency: CurrencyCode = 'INR'
): string {
  if (!text) return text;
  // Prefix symbol or ISO code: ₹1,23,456.78, $45.00, €1.234.567,89, EUR 1.234.567,89, £99
  const prefixPattern =
    /(₹|\$|€|£|\b(?:INR|USD|EUR|GBP|Rs\.?)\s+)([+-]?\d{1,3}(?:[.,'\s]\d{2,3})*(?:[.,]\d{1,2})?|[+-]?\d+(?:[.,]\d{1,2})?)/gi;
  let masked = text.replace(prefixPattern, (_match, prefix: string) => {
    return `${prefix}••••`;
  });
  // Trailing ISO code: 1.234.567,89 EUR
  const suffixPattern =
    /(\b\d{1,3}(?:[.,'\s]\d{2,3})*(?:[.,]\d{1,2})?|\b\d+(?:[.,]\d{1,2})?)(\s+(?:INR|USD|EUR|GBP)\b)/gi;
  masked = masked.replace(suffixPattern, (_match, _num: string, suffix: string) => {
    return `••••${suffix}`;
  });
  return masked;
}

/**
 * Safely hides unsafe legacy free text that contains raw multi-digit numbers when Privacy Mode is on.
 */
export function maskLegacyTextForPrivacy(
  text: string,
  currency: CurrencyCode,
  hiddenLabel: string
): string {
  if (!text) return text;
  const withSymbolsMasked = maskAmountsInText(text, currency);
  // If legacy text still contains standalone financial-looking numbers (e.g. 1.234,56 or 12,500 or 3+ digit amounts not years 1900-2099)
  const residualNumeric = /(?:^|[\s(:])(?!19\d\d\b|20\d\d\b)\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\b(?!19\d\d\b|20\d\d\b)\d{3,}(?:[.,]\d{1,2})?\b/;
  if (residualNumeric.test(withSymbolsMasked)) {
    return hiddenLabel;
  }
  return withSymbolsMasked;
}

