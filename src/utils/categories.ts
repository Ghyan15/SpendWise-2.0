import { BuiltInCategoryId, CustomCategory, CategoryId, PaymentMethod } from '../types/finance';

export interface CategoryMeta {
  id: CategoryId;
  labelKey: string;
  defaultLabel: string;
  color: string;
  colorBlindColor: string;
  icon: string;
  isIncome?: boolean;
}

export const BUILT_IN_CATEGORIES: Record<BuiltInCategoryId, CategoryMeta> = {
  food: {
    id: 'food',
    labelKey: 'cat_food',
    defaultLabel: 'Food',
    color: '#F59E0B',
    colorBlindColor: '#E69F00',
    icon: 'Utensils',
  },
  travel: {
    id: 'travel',
    labelKey: 'cat_travel',
    defaultLabel: 'Travel',
    color: '#0EA5E9',
    colorBlindColor: '#56B4E9',
    icon: 'Car',
  },
  rent: {
    id: 'rent',
    labelKey: 'cat_rent',
    defaultLabel: 'Rent',
    color: '#7C3AED',
    colorBlindColor: '#CC79A7',
    icon: 'Home',
  },
  shopping: {
    id: 'shopping',
    labelKey: 'cat_shopping',
    defaultLabel: 'Shopping',
    color: '#EC4899',
    colorBlindColor: '#D55E00',
    icon: 'ShoppingBag',
  },
  bills: {
    id: 'bills',
    labelKey: 'cat_bills',
    defaultLabel: 'Bills',
    color: '#2563EB',
    colorBlindColor: '#0072B2',
    icon: 'Zap',
  },
  other: {
    id: 'other',
    labelKey: 'cat_other',
    defaultLabel: 'Other',
    color: '#64748B',
    colorBlindColor: '#999999',
    icon: 'Tag',
  },
  income: {
    id: 'income',
    labelKey: 'cat_income',
    defaultLabel: 'Income',
    color: '#059669',
    colorBlindColor: '#009E73',
    icon: 'Wallet',
    isIncome: true,
  },
};

export const EXPENSE_CATEGORY_IDS: BuiltInCategoryId[] = [
  'food',
  'travel',
  'rent',
  'shopping',
  'bills',
  'other',
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  'upi',
  'cash',
  'debit_card',
  'credit_card',
  'bank_transfer',
  'other',
];

export function resolveCategoryMeta(
  categoryId: CategoryId,
  customCategories: CustomCategory[] = [],
  colorBlind = false
): { label: string; labelKey?: string; color: string; icon: string } {
  const builtIn = (BUILT_IN_CATEGORIES as Record<string, CategoryMeta>)[categoryId];
  if (builtIn) {
    return {
      label: builtIn.defaultLabel,
      labelKey: builtIn.labelKey,
      color: colorBlind ? builtIn.colorBlindColor : builtIn.color,
      icon: builtIn.icon,
    };
  }
  const custom = customCategories.find((c) => c.id === categoryId);
  if (custom) {
    return {
      label: custom.label,
      color: custom.color,
      icon: custom.icon,
    };
  }
  return {
    label: String(categoryId),
    color: colorBlind ? '#999999' : '#64748B',
    icon: 'Tag',
  };
}

export function normalizeCategoryId(raw: string, customCategories: CustomCategory[] = []): CategoryId | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  if (cleaned in BUILT_IN_CATEGORIES) {
    return cleaned as BuiltInCategoryId;
  }
  const custom = customCategories.find(
    (c) => c.id.toLowerCase() === cleaned || c.label.trim().toLowerCase() === cleaned
  );
  if (custom) return custom.id;
  return null;
}

export const COLOR_BLIND_PALETTE = [
  '#0072B2',
  '#E69F00',
  '#009E73',
  '#D55E00',
  '#CC79A7',
  '#56B4E9',
  '#F0E442',
  '#64748B',
];

export const DEFAULT_CHART_PALETTE = [
  '#2563EB',
  '#059669',
  '#F59E0B',
  '#7C3AED',
  '#EC4899',
  '#0EA5E9',
  '#DC2626',
  '#64748B',
];
