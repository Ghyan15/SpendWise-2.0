import { CategoryId, PaymentMethod, TransactionType } from '../types/finance';
import { addDaysToLocalDate, isValidLocalDate } from './dateUtils';
import { parseAmountToMinor } from './money';

export interface ParsedQuickEntry {
  type: TransactionType;
  amountMinor: number | null;
  date: string;
  category: CategoryId;
  paymentMethod?: PaymentMethod;
  note: string;
  confidence: 'high' | 'medium' | 'low';
}

const INCOME_KEYWORDS = [
  'received',
  'salary',
  'earned',
  'refund',
  'bonus',
  'cashback',
  'allowance',
  'stipend',
  'dividend',
  'freelance',
  'credited',
  'income',
];

const CATEGORY_KEYWORDS: Array<{ category: CategoryId; words: string[] }> = [
  {
    category: 'food',
    words: ['pizza', 'burger', 'lunch', 'dinner', 'breakfast', 'food', 'coffee', 'tea', 'chai', 'groceries', 'grocery', 'swiggy', 'zomato', 'restaurant', 'cafe', 'snacks', 'biryani', 'meal'],
  },
  {
    category: 'travel',
    words: ['petrol', 'fuel', 'diesel', 'uber', 'ola', 'rapido', 'auto', 'cab', 'metro', 'bus', 'train', 'flight', 'ticket', 'toll', 'parking', 'travel', 'commute'],
  },
  {
    category: 'rent',
    words: ['rent', 'house rent', 'pg', 'hostel', 'landlord', 'maintenance'],
  },
  {
    category: 'bills',
    words: ['electricity', 'water', 'gas', 'wifi', 'internet', 'broadband', 'recharge', 'mobile', 'phone', 'bill', 'emi', 'insurance', 'utility'],
  },
  {
    category: 'shopping',
    words: ['amazon', 'flipkart', 'myntra', 'clothes', 'shirt', 'shoes', 'shopping', 'electronics', 'laptop', 'phone', 'headphones', 'mall', 'gift'],
  },
];

const PAYMENT_KEYWORDS: Array<{ method: PaymentMethod; words: string[] }> = [
  { method: 'upi', words: ['upi', 'gpay', 'phonepe', 'paytm', 'bhim'] },
  { method: 'credit_card', words: ['credit card', 'credit', 'cc'] },
  { method: 'debit_card', words: ['debit card', 'debit', 'card'] },
  { method: 'bank_transfer', words: ['neft', 'imps', 'rtgs', 'bank transfer', 'bank', 'transfer'] },
  { method: 'cash', words: ['cash'] },
];

/**
 * Local deterministic natural-language parser for quick transaction entry.
 * Always presents extracted fields in an editable confirmation form before saving.
 */
export function parseNaturalLanguageEntry(text: string, effectiveToday: string): ParsedQuickEntry {
  const raw = text.trim();
  const lower = raw.toLowerCase();

  // Type detection
  const isIncome = INCOME_KEYWORDS.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(lower));
  const type: TransactionType = isIncome ? 'income' : 'expense';

  // Amount detection (supports ₹350, Rs. 350, 25000, 1,200.50)
  let amountMinor: number | null = null;
  const currencyMatch = raw.match(/(?:₹|rs\.?|inr|\$|€|£)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (currencyMatch) {
    amountMinor = parseAmountToMinor(currencyMatch[1]);
  } else {
    const numberMatch = raw.match(/\b(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\b/);
    if (numberMatch) {
      amountMinor = parseAmountToMinor(numberMatch[1]);
    }
  }
  if (amountMinor !== null && amountMinor <= 0) {
    amountMinor = null;
  }

  // Date detection
  let date = effectiveToday;
  const isoMatch = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch && isValidLocalDate(isoMatch[1])) {
    date = isoMatch[1];
  } else if (/\byesterday\b/i.test(lower)) {
    date = addDaysToLocalDate(effectiveToday, -1);
  } else if (/\bday before yesterday\b/i.test(lower)) {
    date = addDaysToLocalDate(effectiveToday, -2);
  } else if (/\btomorrow\b/i.test(lower)) {
    date = addDaysToLocalDate(effectiveToday, 1);
  }

  // Category detection
  let category: CategoryId = type === 'income' ? 'income' : 'other';
  if (type === 'expense') {
    for (const group of CATEGORY_KEYWORDS) {
      if (group.words.some((w) => lower.includes(w))) {
        category = group.category;
        break;
      }
    }
  }

  // Payment method detection
  let paymentMethod: PaymentMethod | undefined;
  for (const pm of PAYMENT_KEYWORDS) {
    if (pm.words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower))) {
      paymentMethod = pm.method;
      break;
    }
  }

  // Build concise note
  let note = raw
    .replace(/(?:spent|paid|received|earned|bought|got)\s+/gi, '')
    .replace(/(?:₹|rs\.?|inr|\$|€|£)\s*[\d,]+(?:\.\d{1,2})?/gi, '')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '')
    .replace(/\b(?:yesterday|today|tomorrow|day before yesterday)\b/gi, '')
    .replace(/\b(?:using|via|with|by)\s+(?:upi|gpay|phonepe|paytm|cash|credit card|debit card|card|bank transfer|bank)\b/gi, '')
    .replace(/^\s*(?:on|for)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!note) {
    note = category.charAt(0).toUpperCase() + category.slice(1);
  } else {
    note = note.charAt(0).toUpperCase() + note.slice(1);
  }

  const confidence: ParsedQuickEntry['confidence'] =
    amountMinor !== null && (category !== 'other' || type === 'income')
      ? 'high'
      : amountMinor !== null
      ? 'medium'
      : 'low';

  return {
    type,
    amountMinor,
    date,
    category,
    paymentMethod,
    note,
    confidence,
  };
}
