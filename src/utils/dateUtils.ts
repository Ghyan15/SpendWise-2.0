/**
 * Strict local calendar date helpers.
 * Dates are stored and manipulated as YYYY-MM-DD strings without UTC shifting.
 */

export const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
export const MONTH_REGEX = /^(\d{4})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, month1To12: number): number {
  switch (month1To12) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDateParts(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseLocalDate(dateStr: string): { year: number; month: number; day: number } | null {
  if (typeof dateStr !== 'string') return null;
  const match = DATE_REGEX.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || year < 1900 || year > 2199) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  const maxDay = getDaysInMonth(year, month);
  if (!Number.isInteger(day) || day < 1 || day > maxDay) return null;
  return { year, month, day };
}

export function isValidLocalDate(dateStr: string): boolean {
  return parseLocalDate(dateStr) !== null;
}

export function getRealLocalToday(): string {
  const now = new Date();
  return formatDateParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function getMonthKey(dateStr: string): string {
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return dateStr.slice(0, 7);
  return `${parsed.year}-${pad2(parsed.month)}`;
}

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  const match = MONTH_REGEX.exec(monthKey);
  if (!match) {
    const today = parseLocalDate(getRealLocalToday())!;
    return { year: today.year, month: today.month };
  }
  return { year: Number(match[1]), month: Number(match[2]) };
}

export function getDaysInMonthKey(monthKey: string): number {
  const { year, month } = parseMonthKey(monthKey);
  return getDaysInMonth(year, month);
}

export function addMonthsToMonthKey(monthKey: string, delta: number): string {
  const { year, month } = parseMonthKey(monthKey);
  const total = year * 12 + (month - 1) + delta;
  const newYear = Math.floor(total / 12);
  const newMonth = (total % 12) + 1;
  return `${newYear}-${pad2(newMonth)}`;
}

export function compareMonthKeys(a: string, b: string): number {
  return a.localeCompare(b);
}

export function compareLocalDates(a: string, b: string): number {
  return a.localeCompare(b);
}

export function enumerateMonthKeys(startMonthKey: string, endMonthKey: string): string[] {
  const result: string[] = [];
  if (compareMonthKeys(startMonthKey, endMonthKey) > 0) return result;
  let current = startMonthKey;
  let guard = 0;
  // Full valid year range (1900-2199) is 3,600 months — never truncate valid histories at 240 months.
  while (compareMonthKeys(current, endMonthKey) <= 0 && guard < 3600) {
    result.push(current);
    current = addMonthsToMonthKey(current, 1);
    guard++;
  }
  return result;
}

export function addDaysToLocalDate(dateStr: string, days: number): string {
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return dateStr;
  // Use UTC Date strictly as an arithmetic calendar counter on year/month/day integers
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + days));
  return formatDateParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function diffDaysLocal(fromDate: string, toDate: string): number {
  const a = parseLocalDate(fromDate);
  const b = parseLocalDate(toDate);
  if (!a || !b) return 0;
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcB - utcA) / (1000 * 60 * 60 * 24));
}

export function getDayOfWeek(dateStr: string): number {
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return 0;
  return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay();
}

export function isWeekend(dateStr: string): boolean {
  const dow = getDayOfWeek(dateStr);
  return dow === 0 || dow === 6;
}

/**
 * Computes the clamped date for a billing anchor in a target year/month.
 * E.g. anchorDay=31 in Feb 2026 -> 2026-02-28; in Mar 2026 -> 2026-03-31.
 */
export function getAnchoredDateInMonth(year: number, month1To12: number, anchorDay: number): string {
  const maxDay = getDaysInMonth(year, month1To12);
  const clamped = Math.min(Math.max(1, anchorDay), maxDay);
  return formatDateParts(year, month1To12, clamped);
}

/**
 * Advances a subscription/recurring date by one billing cycle preserving the original anchor day & month.
 */
export function advanceRenewalDate(
  currentDate: string,
  cycle: 'monthly' | 'yearly',
  anchorDay: number,
  anchorMonth: number
): string {
  const parsed = parseLocalDate(currentDate);
  if (!parsed) return currentDate;
  if (cycle === 'monthly') {
    const nextMonthKey = addMonthsToMonthKey(getMonthKey(currentDate), 1);
    const { year, month } = parseMonthKey(nextMonthKey);
    return getAnchoredDateInMonth(year, month, anchorDay);
  }
  const nextYear = parsed.year + 1;
  return getAnchoredDateInMonth(nextYear, anchorMonth, anchorDay);
}

export function getRemainingDaysInMonth(monthKey: string, effectiveToday: string): number {
  const totalDays = getDaysInMonthKey(monthKey);
  const todayMonthKey = getMonthKey(effectiveToday);
  if (monthKey < todayMonthKey) return 0;
  if (monthKey > todayMonthKey) return totalDays;
  const parsed = parseLocalDate(effectiveToday);
  if (!parsed) return totalDays;
  return Math.max(1, totalDays - parsed.day + 1);
}

export function getElapsedDaysInMonth(monthKey: string, effectiveToday: string): number {
  const totalDays = getDaysInMonthKey(monthKey);
  const todayMonthKey = getMonthKey(effectiveToday);
  if (monthKey < todayMonthKey) return totalDays;
  if (monthKey > todayMonthKey) return 0;
  const parsed = parseLocalDate(effectiveToday);
  if (!parsed) return 1;
  return Math.min(totalDays, Math.max(1, parsed.day));
}

export function formatMonthLabel(monthKey: string, locale = 'en-IN'): string {
  const { year, month } = parseMonthKey(monthKey);
  const dt = new Date(Date.UTC(year, month - 1, 15));
  try {
    return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(dt);
  } catch {
    return monthKey;
  }
}

export function formatShortDate(dateStr: string, locale = 'en-IN'): string {
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return dateStr;
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(dt);
  } catch {
    return dateStr;
  }
}

export function formatFullDate(dateStr: string, locale = 'en-IN'): string {
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return dateStr;
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(dt);
  } catch {
    return dateStr;
  }
}
