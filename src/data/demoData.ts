import {
  FinancialDataset,
  MonthlyBudgetConfig,
  PlannedPurchase,
  RecurringTemplate,
  SavingsGoal,
  Subscription,
  Transaction,
} from '../types/finance';
import {
  addDaysToLocalDate,
  addMonthsToMonthKey,
  formatDateParts,
  getAnchoredDateInMonth,
  getDaysInMonthKey,
  getMonthKey,
  parseLocalDate,
  parseMonthKey,
} from '../utils/dateUtils';
import { buildOccurrenceId } from '../engine/financialEngine';

function mulberry32(seed: number) {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic seeded 6-month Indian personal finance dataset (~180 coherent transactions).
 * Generated relative to effectiveToday so repeated loads are identical with zero duplicates.
 */
export function generateDemoDataset(effectiveToday: string): FinancialDataset {
  const rand = mulberry32(20261226);
  const currentMonthKey = getMonthKey(effectiveToday);
  const todayParts = parseLocalDate(effectiveToday) || { year: 2026, month: 12, day: 26 };
  const nowIso = `${effectiveToday}T09:00:00.000Z`;

  // Build 6 months: m-5 .. m0 (current)
  const monthKeys: string[] = [];
  for (let i = -5; i <= 0; i++) {
    monthKeys.push(addMonthsToMonthKey(currentMonthKey, i));
  }
  const earliestMonth = monthKeys[0];
  const { month: currentMonthNum } = parseMonthKey(currentMonthKey);

  // Determine renewal dates relative to effectiveToday
  const dayDueToday = todayParts.day;
  const in3Days = parseLocalDate(addDaysToLocalDate(effectiveToday, 3)) || todayParts;
  const in6Days = parseLocalDate(addDaysToLocalDate(effectiveToday, 6)) || todayParts;
  const twoDaysAgo = parseLocalDate(addDaysToLocalDate(effectiveToday, -2)) || todayParts;

  const subscriptions: Subscription[] = [
    {
      id: 'demo-sub-netflix',
      name: 'Netflix Standard',
      amountMinor: 64900, // ₹649
      cycle: 'monthly',
      category: 'bills',
      anchorDay: Math.min(28, dayDueToday),
      anchorMonth: currentMonthNum,
      startDate: `${earliestMonth}-01`,
      nextRenewalDate: getAnchoredDateInMonth(todayParts.year, todayParts.month, Math.min(28, dayDueToday)),
      status: 'active',
      paymentMethod: 'credit_card',
      reminderDays: 3,
      note: 'Family entertainment plan',
      priceHistory: [{ date: addMonthsToMonthKey(currentMonthKey, -3) + '-01', oldAmountMinor: 49900, newAmountMinor: 64900 }],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'demo-sub-spotify',
      name: 'Spotify Duo',
      amountMinor: 14900, // ₹149
      cycle: 'monthly',
      category: 'other',
      anchorDay: Math.min(28, in3Days.day),
      anchorMonth: in3Days.month,
      startDate: `${earliestMonth}-01`,
      nextRenewalDate: addDaysToLocalDate(effectiveToday, 3),
      status: 'active',
      paymentMethod: 'upi',
      reminderDays: 3,
      note: 'Music streaming',
      priceHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'demo-sub-icloud',
      name: 'iCloud+ 200GB',
      amountMinor: 21900, // ₹219
      cycle: 'monthly',
      category: 'bills',
      anchorDay: Math.min(28, in6Days.day),
      anchorMonth: in6Days.month,
      startDate: `${earliestMonth}-01`,
      nextRenewalDate: addDaysToLocalDate(effectiveToday, 6),
      status: 'active',
      paymentMethod: 'credit_card',
      reminderDays: 7,
      trialExpiryDate: addDaysToLocalDate(effectiveToday, 5),
      note: 'Photo backup storage',
      priceHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'demo-sub-prime',
      name: 'Amazon Prime Annual',
      amountMinor: 149900, // ₹1,499/year
      cycle: 'yearly',
      category: 'shopping',
      anchorDay: Math.min(28, Math.max(1, todayParts.day - 10 > 0 ? todayParts.day - 10 : 12)),
      anchorMonth: currentMonthNum,
      startDate: `${earliestMonth}-01`,
      nextRenewalDate: getAnchoredDateInMonth(todayParts.year, currentMonthNum, Math.min(28, Math.max(1, todayParts.day - 10 > 0 ? todayParts.day - 10 : 12))),
      status: 'active',
      paymentMethod: 'debit_card',
      reminderDays: 14,
      note: 'Annual delivery & video bundle',
      priceHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'demo-sub-gym',
      name: 'Cult.fit Pro Pass',
      amountMinor: 120000, // ₹1,200 (overdue demo!)
      cycle: 'monthly',
      category: 'other',
      anchorDay: Math.min(28, twoDaysAgo.day),
      anchorMonth: twoDaysAgo.month,
      startDate: `${earliestMonth}-01`,
      nextRenewalDate: addDaysToLocalDate(effectiveToday, -2),
      status: 'active',
      paymentMethod: 'upi',
      reminderDays: 7,
      note: 'Fitness center membership',
      priceHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'demo-sub-adobe',
      name: 'Figma Pro',
      amountMinor: 125000, // ₹1,250 paused
      cycle: 'monthly',
      category: 'other',
      anchorDay: 18,
      anchorMonth: currentMonthNum,
      startDate: `${earliestMonth}-01`,
      nextRenewalDate: addDaysToLocalDate(effectiveToday, 12),
      status: 'paused',
      paymentMethod: 'credit_card',
      reminderDays: 7,
      note: 'Paused during semester break',
      priceHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const recurringTemplates: RecurringTemplate[] = [
    {
      id: 'demo-rec-rent',
      name: 'Apartment Rent',
      type: 'expense',
      amountMinor: 1600000, // ₹16,000
      cycle: 'monthly',
      category: 'rent',
      anchorDay: 5,
      anchorMonth: 1,
      startDate: `${earliestMonth}-01`,
      nextDueDate: getAnchoredDateInMonth(todayParts.year, todayParts.month, 5),
      paymentMethod: 'bank_transfer',
      active: true,
      note: '2BHK flat rent',
      createdAt: nowIso,
    },
    {
      id: 'demo-rec-wifi',
      name: 'JioFiber Broadband',
      type: 'expense',
      amountMinor: 82500, // ₹825
      cycle: 'monthly',
      category: 'bills',
      anchorDay: 22,
      anchorMonth: 1,
      startDate: `${earliestMonth}-01`,
      nextDueDate: getAnchoredDateInMonth(todayParts.year, todayParts.month, 22),
      paymentMethod: 'upi',
      active: true,
      note: '150 Mbps unlimited',
      createdAt: nowIso,
    },
  ];

  // Historical monthly budgets calibrated for realistic positive & negative carry-over
  const budgets: Record<string, MonthlyBudgetConfig> = {};
  monthKeys.forEach((mk, idx) => {
    const baseOverall = idx < 2 ? 3600000 : idx < 4 ? 3800000 : 4200000;
    budgets[mk] = {
      monthKey: mk,
      overallBudgetMinor: baseOverall,
      categoryBudgetsMinor: {
        food: 850000,
        travel: 500000,
        rent: 1600000,
        shopping: 850000,
        bills: 500000,
        other: 450000,
      },
    };
  });

  const transactions: Transaction[] = [];
  let txCounter = 1;
  const pushTx = (tx: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>) => {
    transactions.push({
      id: `demo-tx-${txCounter++}`,
      ...tx,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  };

  const foodNotes = [
    'Swiggy dinner order', 'BigBasket groceries', 'Zomato lunch bowl', 'Local sabzi mandi',
    'Chai & samosa', 'Weekend restaurant dinner', 'Bakery breakfast', 'Fresh dairy & milk',
    'Cafe cold coffee', 'South Indian tiffin',
  ];
  const travelNotes = ['Petrol refill', 'Metro smart card', 'Uber ride to office', 'Auto rickshaw', 'Parking & toll', 'Intercity bus ticket'];
  const shoppingNotes = ['Amazon electronics', 'Myntra cotton shirts', 'Running shoes', 'Home organizer', 'Desk lamp', 'Bookstore purchase'];
  const billNotes = ['Torrent Power electricity', 'Mobile postpaid bill', 'Cooking gas cylinder', 'Society maintenance'];
  const otherNotes = ['Pharmacy medicines', 'Haircut & grooming', 'Movie tickets', 'Stationery supplies', 'Gift for friend'];

  monthKeys.forEach((mk, mIdx) => {
    const { year, month } = parseMonthKey(mk);
    const daysInMonth = getDaysInMonthKey(mk);
    const isCurrent = mk === currentMonthKey;
    const maxDay = isCurrent ? todayParts.day : daysInMonth;

    // Monthly Salary
    pushTx({
      type: 'income',
      amountMinor: mIdx >= 3 ? 7200000 : 6800000, // ₹72,000 recent, ₹68,000 earlier
      date: formatDateParts(year, month, 1),
      category: 'income',
      note: 'Monthly salary credited',
      paymentMethod: 'bank_transfer',
    });

    // Occasional freelance income
    if (mIdx % 2 === 0 && maxDay >= 14) {
      pushTx({
        type: 'income',
        amountMinor: 1200000 + Math.round(rand() * 400000),
        date: formatDateParts(year, month, 14),
        category: 'income',
        note: 'Freelance UI consulting',
        paymentMethod: 'upi',
      });
    }

    // Paid recurring Apartment Rent (always paid on 5th if elapsed)
    if (maxDay >= 5) {
      pushTx({
        type: 'expense',
        amountMinor: 1600000,
        date: formatDateParts(year, month, 5),
        category: 'rent',
        note: 'Apartment Rent',
        paymentMethod: 'bank_transfer',
        recurringTemplateId: 'demo-rec-rent',
        occurrenceId: buildOccurrenceId('recurring', 'demo-rec-rent', mk),
      });
    }

    // Paid past subscriptions (in current month leave due-today/upcoming/overdue UNPAID for demo richness)
    if (!isCurrent) {
      for (const sub of subscriptions) {
        if (sub.status === 'paused') continue;
        if (sub.cycle === 'yearly' && month !== sub.anchorMonth) continue;
        const payDay = Math.min(sub.anchorDay, daysInMonth);
        pushTx({
          type: 'expense',
          amountMinor: sub.amountMinor,
          date: formatDateParts(year, month, payDay),
          category: sub.category,
          note: sub.name,
          paymentMethod: sub.paymentMethod,
          subscriptionId: sub.id,
          occurrenceId: buildOccurrenceId('subscription', sub.id, mk),
        });
      }
      // Past JioFiber bill
      pushTx({
        type: 'expense',
        amountMinor: 82500,
        date: formatDateParts(year, month, 22),
        category: 'bills',
        note: 'JioFiber Broadband',
        paymentMethod: 'upi',
        recurringTemplateId: 'demo-rec-wifi',
        occurrenceId: buildOccurrenceId('recurring', 'demo-rec-wifi', mk),
      });
    }

    // Intentional untracked recurring candidate (appears 4 months without a subscription link)
    if (mIdx >= 2 && maxDay >= 10) {
      pushTx({
        type: 'expense',
        amountMinor: 29900, // ₹299
        date: formatDateParts(year, month, 10),
        category: 'other',
        note: 'NewsPlus Digital Digest',
        paymentMethod: 'upi',
      });
    }

    // Controlled shopping spike in month 2 and current month so Shopping sits ~110-130% exceeded realistically
    const shoppingSpike = mIdx === 2 ? 480000 : isCurrent ? 420000 : 0;
    if (shoppingSpike > 0 && maxDay >= 11) {
      pushTx({
        type: 'expense',
        amountMinor: shoppingSpike,
        date: formatDateParts(year, month, Math.min(11, maxDay)),
        category: 'shopping',
        note: mIdx === 2 ? 'Smartwatch upgrade' : 'Winter jacket & shoes',
        paymentMethod: 'credit_card',
      });
    }

    // Generate ~26 realistic daily expenses per month (~160+ total across 6 months)
    const txCount = isCurrent ? Math.max(16, Math.round((maxDay / daysInMonth) * 26)) : 26;
    for (let i = 0; i < txCount; i++) {
      const day = Math.max(1, Math.min(maxDay, 1 + Math.floor(rand() * maxDay)));
      const r = rand();
      let category: Transaction['category'] = 'food';
      let note = foodNotes[Math.floor(rand() * foodNotes.length)];
      let amountMinor = 25000 + Math.round(rand() * 55000);
      let paymentMethod: Transaction['paymentMethod'] = rand() > 0.35 ? 'upi' : 'cash';

      if (r < 0.42) {
        category = 'food';
        note = foodNotes[Math.floor(rand() * foodNotes.length)];
        amountMinor = 18000 + Math.round(rand() * 62000);
        // Slightly higher current month food to sit in 80-100% warning band
        if (isCurrent) amountMinor = Math.round(amountMinor * 1.15);
      } else if (r < 0.62) {
        category = 'travel';
        note = travelNotes[Math.floor(rand() * travelNotes.length)];
        amountMinor = 20000 + Math.round(rand() * 65000);
      } else if (r < 0.76) {
        category = 'shopping';
        note = shoppingNotes[Math.floor(rand() * shoppingNotes.length)];
        amountMinor = 45000 + Math.round(rand() * 110000);
        paymentMethod = 'credit_card';
      } else if (r < 0.88) {
        category = 'bills';
        note = billNotes[Math.floor(rand() * billNotes.length)];
        amountMinor = 45000 + Math.round(rand() * 125000);
        paymentMethod = 'upi';
      } else {
        category = 'other';
        note = otherNotes[Math.floor(rand() * otherNotes.length)];
        amountMinor = 20000 + Math.round(rand() * 58000);
      }

      pushTx({
        type: 'expense',
        amountMinor,
        date: formatDateParts(year, month, day),
        category,
        note,
        paymentMethod,
      });
    }

    // Current month electricity bill to keep bills healthy but visible
    if (isCurrent && maxDay >= 8) {
      pushTx({
        type: 'expense',
        amountMinor: 164000,
        date: formatDateParts(year, month, 8),
        category: 'bills',
        note: 'Torrent Power electricity',
        paymentMethod: 'upi',
      });
    }
  });

  const savingsGoals: SavingsGoal[] = [
    {
      id: 'demo-goal-emergency',
      name: 'Emergency Fund',
      targetAmountMinor: 15000000, // ₹1,50,000
      currentSavedMinor: 9800000, // ₹98,000
      deadline: addMonthsToMonthKey(currentMonthKey, 8) + '-01',
      icon: 'Shield',
      color: '#059669',
      monthlyReserveMinor: 400000, // ₹4,000/mo
      monthlyPaidReserves: {},
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'demo-goal-laptop',
      name: 'MacBook Upgrade',
      targetAmountMinor: 11000000, // ₹1,10,000
      currentSavedMinor: 4200000, // ₹42,000
      deadline: addMonthsToMonthKey(currentMonthKey, 10) + '-15',
      icon: 'Laptop',
      color: '#2563EB',
      monthlyReserveMinor: 0,
      monthlyPaidReserves: {},
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'demo-goal-trip',
      name: 'Goa Winter Trip',
      targetAmountMinor: 3500000, // ₹35,000
      currentSavedMinor: 3500000, // Completed!
      deadline: currentMonthKey + '-20',
      icon: 'Plane',
      color: '#7C3AED',
      monthlyReserveMinor: 0,
      monthlyPaidReserves: {},
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const plannedPurchases: PlannedPurchase[] = [
    {
      id: 'demo-plan-headphones',
      name: 'Noise-Canceling Headphones',
      amountMinor: 450000, // ₹4,500
      category: 'shopping',
      plannedDate: addDaysToLocalDate(effectiveToday, 4),
      paymentMethod: 'credit_card',
      note: 'Waiting for sale event',
      verdict: 'caution',
      createdAt: nowIso,
    },
    {
      id: 'demo-plan-shoes',
      name: 'Running Shoes',
      amountMinor: 280000, // ₹2,800
      category: 'shopping',
      plannedDate: addDaysToLocalDate(effectiveToday, 10),
      paymentMethod: 'upi',
      note: 'Replacement pair',
      verdict: 'comfortable',
      createdAt: nowIso,
    },
  ];

  return {
    schemaVersion: 1,
    transactions,
    subscriptions,
    recurringTemplates,
    budgets,
    savingsGoals,
    plannedPurchases,
    customCategories: [],
    notifications: [],
    updatedAt: nowIso,
  };
}
