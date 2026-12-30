import { InsightItem } from '../types/finance';

export function formatInsightCopy(
  ins: InsightItem,
  t: (key: string, fallback?: string) => string,
  fmtMoney: (amountMinor: number, options?: { hideDecimalsIfZero?: boolean }) => string
): { title: string; description: string } {
  const title = t(ins.titleKey, ins.type.replace(/_/g, ' '));
  if (!ins.descriptionKey) {
    return { title, description: ins.description };
  }
  const raw = t(ins.descriptionKey, ins.description);
  const params: Record<string, string | number> = { ...(ins.params || {}) };
  if (typeof params.category === 'string') {
    params.category = t(`cat_${params.category}`, params.category);
  }
  if (ins.amountParamsMinor) {
    for (const [k, minor] of Object.entries(ins.amountParamsMinor)) {
      params[k] = fmtMoney(minor, { hideDecimalsIfZero: true });
    }
  }
  const description = raw.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? ''));
  return { title, description };
}
