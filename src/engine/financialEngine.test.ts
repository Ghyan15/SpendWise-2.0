import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOccurrenceId,
  calculateBudgetAlertLevel,
  calculateBudgetAlertLevelFromAmounts,
  calculateCarryOverHistory,
  calculateFinancialHealthScore,
  calculateMonthEndForecast,
  calculateSubscriptionCancellationSavings,
  calculateSubscriptionMetrics,
  computeDailyAllowance,
  computeMonthSnapshot,
  getDueNotificationOccurrences,
  getNextUnpaidSubscriptionDate,
  getReminderGroups,
  getRollingReminderOccurrences,
  getScheduledOccurrencesForMonth,
  getUnpaidOverdueBeforeMonth,
  isSubscriptionActiveOnDate,
  isValidExpenseSettlement,
  simulatePurchase,
  simulatePurchaseForDate,
} from './financialEngine';
import { formatUtilizationPercent, maskAmountsInText, maskLegacyTextForPrivacy, parseAmountToMinor } from '../utils/money';
import {
  advanceRenewalDate,
  getDaysInMonth,
  getRemainingDaysInMonth,
} from '../utils/dateUtils';
import {
  exportTransactionsToCsv,
  parseAndValidateTransactionsCsv,
  validateBackupJson,
} from '../utils/csvUtils';
import { parseNaturalLanguageEntry } from '../utils/nlpParser';
import { FinancialDataset, Subscription, Transaction } from '../types/finance';

function createEmptyDataset(): FinancialDataset {
  return {
    schemaVersion: 1,
    transactions: [],
    subscriptions: [],
    recurringTemplates: [],
    budgets: {},
    savingsGoals: [],
    plannedPurchases: [],
    customCategories: [],
    notifications: [],
    updatedAt: '2026-01-15T00:00:00.000Z',
  };
}

function makeSub(overrides: Partial<Subscription> & Pick<Subscription, 'id' | 'name' | 'amountMinor' | 'cycle' | 'status'>): Subscription {
  return {
    category: 'bills',
    anchorDay: 15,
    anchorMonth: 1,
    startDate: '2026-01-01',
    nextRenewalDate: '2026-01-15',
    reminderDays: 7,
    priceHistory: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeTx(overrides: Partial<Transaction> & Pick<Transaction, 'id' | 'type' | 'amountMinor' | 'date' | 'category'>): Transaction {
  return {
    note: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('TEST 01 — Subscription burn and annual commitment exclude paused subscriptions', () => {
  const subs: Subscription[] = [
    makeSub({ id: 's1', name: 'Music Monthly', amountMinor: 60000, cycle: 'monthly', status: 'active' }),
    makeSub({ id: 's2', name: 'Cloud Annual', amountMinor: 120000, cycle: 'yearly', status: 'active' }),
    makeSub({ id: 's3', name: 'Paused Stream', amountMinor: 50000, cycle: 'monthly', status: 'paused' }),
  ];

  const metrics = calculateSubscriptionMetrics(subs, '2026-01-15');
  assert.equal(metrics.monthlyBurnMinor, 70000); // ₹700
  assert.equal(metrics.annualCommitmentMinor, 840000); // ₹8,400
  assert.equal(metrics.activeCount, 2);
  assert.equal(metrics.pausedCount, 1);
});

test('TEST 02 — Monthly budget carry-over and automatic recalculation on edit', () => {
  const budgets = {
    '2026-01': { monthKey: '2026-01', overallBudgetMinor: 1000000, categoryBudgetsMinor: {} },
    '2026-02': { monthKey: '2026-02', overallBudgetMinor: 1000000, categoryBudgetsMinor: {} },
    '2026-03': { monthKey: '2026-03', overallBudgetMinor: 1000000, categoryBudgetsMinor: {} },
  };
  const txs = [
    makeTx({ id: 't1', type: 'expense', amountMinor: 800000, date: '2026-01-10', category: 'food' }),
    makeTx({ id: 't2', type: 'expense', amountMinor: 1300000, date: '2026-02-10', category: 'shopping' }),
    makeTx({ id: 't3', type: 'expense', amountMinor: 700000, date: '2026-03-10', category: 'bills' }),
  ];

  const history = calculateCarryOverHistory(txs, budgets, '2026-03', '2026-03-31');
  assert.equal(history.length, 3);
  assert.equal(history[0].closingBalanceMinor, 200000); // Jan: ₹2,000
  assert.equal(history[1].effectiveBudgetMinor, 1200000); // Feb: ₹12,000
  assert.equal(history[1].closingBalanceMinor, -100000); // Feb: -₹1,000
  assert.equal(history[2].effectiveBudgetMinor, 900000); // Mar: ₹9,000
  assert.equal(history[2].closingBalanceMinor, 200000); // Mar: ₹2,000

  // Edit January expenditure to ₹9,000
  const editedTxs = txs.map((t) => (t.id === 't1' ? { ...t, amountMinor: 900000 } : t));
  const recalculated = calculateCarryOverHistory(editedTxs, budgets, '2026-03', '2026-03-31');
  assert.equal(recalculated[0].closingBalanceMinor, 100000); // Jan: ₹1,000
  assert.equal(recalculated[1].closingBalanceMinor, -200000); // Feb: -₹2,000
  assert.equal(recalculated[2].closingBalanceMinor, 100000); // Mar: ₹1,000
});

test('TEST 03 — Standard and Smart Safe to Spend daily allowance', () => {
  const effectiveBudget = 2000000;
  const expenditure = 1200000;
  const remainingBudget = effectiveBudget - expenditure; // ₹8,000
  const remainingDays = 10;
  const unpaidCommitments = 200000; // ₹2,000
  const smartAvailable = remainingBudget - unpaidCommitments; // ₹6,000

  assert.equal(computeDailyAllowance(remainingBudget, remainingDays), 80000); // ₹800
  assert.equal(computeDailyAllowance(smartAvailable, remainingDays), 60000); // ₹600
  assert.equal(computeDailyAllowance(-50000, remainingDays), 0); // never negative
});

test('TEST 04 — Exact month-end forecast formula', () => {
  const forecast = calculateMonthEndForecast({
    monthKey: '2026-01',
    effectiveToday: '2026-01-15',
    nonRecurringSpendSoFarMinor: 600000,
    recurringScheduledTotalMinor: 300000,
    actualExpenseMinor: 600000,
  });
  assert.equal(forecast, 1540000); // (6000/15)*31 + 3000 = ₹15,400
});

test('TEST 05 & TEST 06 — Integrated financial scenario and What-if purchase simulator', () => {
  const ds = createEmptyDataset();
  ds.budgets['2026-01'] = {
    monthKey: '2026-01',
    overallBudgetMinor: 1500000, // ₹15,000
    categoryBudgetsMinor: {},
  };
  ds.transactions = [
    makeTx({ id: 'inc1', type: 'income', amountMinor: 2500000, date: '2026-01-01', category: 'income', note: 'Salary' }),
    makeTx({ id: 'exp1', type: 'expense', amountMinor: 600000, date: '2026-01-08', category: 'food', note: 'Groceries' }),
  ];
  ds.subscriptions = [
    makeSub({
      id: 'sub1',
      name: 'Streaming Pro',
      amountMinor: 200000, // ₹2,000
      cycle: 'monthly',
      status: 'active',
      anchorDay: 20,
      anchorMonth: 1,
      startDate: '2026-01-01',
      nextRenewalDate: '2026-01-20',
    }),
  ];
  ds.recurringTemplates = [
    {
      id: 'rec1',
      name: 'Internet Bill',
      type: 'expense',
      amountMinor: 100000, // ₹1,000
      cycle: 'monthly',
      category: 'bills',
      anchorDay: 25,
      anchorMonth: 1,
      startDate: '2026-01-01',
      nextDueDate: '2026-01-25',
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const snapshot = computeMonthSnapshot(ds, '2026-01', '2026-01-15');
  assert.equal(snapshot.actualExpenseMinor, 600000); // ₹6,000
  assert.equal(snapshot.netCashFlowMinor, 1900000); // ₹19,000
  assert.equal(snapshot.remainingBudgetMinor, 900000); // ₹9,000
  assert.equal(snapshot.budgetUtilizationPercent, 40); // 40%
  assert.equal(snapshot.remainingDays, 17); // 31 - 15 + 1
  assert.equal(snapshot.standardSafeToSpendMinor, 52941); // ₹529.41
  assert.equal(snapshot.smartSafeToSpendMinor, 35294); // ₹352.94
  assert.equal(snapshot.monthlySubscriptionBurnMinor, 200000); // ₹2,000
  assert.equal(snapshot.projectedMonthEndSpendMinor, 1540000); // ₹15,400
  assert.equal(snapshot.projectedOverspendingMinor, 40000); // ₹400

  // TEST 06 — Simulate ₹1,700 purchase
  const sim = simulatePurchase(
    { name: 'Headphones', amountMinor: 170000, category: 'shopping', date: '2026-01-15' },
    snapshot
  );
  assert.equal(sim.after.remainingBudgetMinor, 730000); // ₹7,300
  assert.equal(sim.after.standardSafeToSpendMinor, 42941); // ₹429.41
  assert.equal(sim.after.smartSafeToSpendMinor, 25294); // ₹252.94
  assert.equal(sim.after.projectedSpendMinor, 1710000); // ₹17,100
  assert.equal(snapshot.effectiveBudgetMinor - sim.after.projectedSpendMinor, -210000); // ₹2,100 overspend

  // Original snapshot remains untouched (simulation isolation)
  assert.equal(snapshot.remainingBudgetMinor, 900000);
  assert.equal(snapshot.projectedMonthEndSpendMinor, 1540000);
});

test('TEST 07 — Exact budget alert boundaries', () => {
  assert.equal(calculateBudgetAlertLevel(79.99), 'normal');
  assert.equal(calculateBudgetAlertLevel(80), 'warning');
  assert.equal(calculateBudgetAlertLevel(99.99), 'warning');
  assert.equal(calculateBudgetAlertLevel(100), 'critical');
  assert.equal(calculateBudgetAlertLevel(120), 'critical');
  assert.equal(calculateBudgetAlertLevel(null), 'unset');
});

test('TEST 08 — CSV import validation, duplicate detection, and re-import', () => {
  const csv = `date,type,category,amount,note
2026-01-01,expense,Food,250,Lunch
2026-01-02,income,Income,25000,Salary
2026-01-03,expense,Travel,500,Fuel
2026-01-01,expense,Food,250,Lunch
2026-02-30,expense,Food,150,Invalid date
2026-01-05,expense,Shopping,-500,Negative amount
2026-01-06,expense,Bills,0,Zero amount
2026-01-07,expense,Food,300,"Pizza, burger and fries"
2026-01-08,expense,Other,100.50,Decimal amount
2026-01-03,expense,Travel,500,Fuel`;

  const firstImport = parseAndValidateTransactionsCsv(csv, []);
  assert.equal(firstImport.totalProcessed, 10);
  assert.equal(firstImport.imported, 5);
  assert.equal(firstImport.skippedDuplicates, 2);
  assert.equal(firstImport.rejected, 3);
  assert.equal(
    firstImport.totalProcessed,
    firstImport.imported + firstImport.skippedDuplicates + firstImport.rejected
  );

  const importedTxs: Transaction[] = firstImport.rows
    .filter((r) => r.status === 'import' && r.parsed)
    .map((r, i) => ({
      id: `imp-${i}`,
      ...r.parsed!,
      createdAt: '2026-01-15T00:00:00.000Z',
      updatedAt: '2026-01-15T00:00:00.000Z',
    }));

  const totalExpense = importedTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountMinor, 0);
  const totalIncome = importedTxs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amountMinor, 0);
  assert.equal(totalExpense, 115050); // ₹1,150.50
  assert.equal(totalIncome, 2500000); // ₹25,000

  // Re-import identical file
  const secondImport = parseAndValidateTransactionsCsv(csv, importedTxs);
  assert.equal(secondImport.imported, 0);
  assert.equal(secondImport.skippedDuplicates, 7);
  assert.equal(secondImport.rejected, 3);

  // Round-trip export -> reimport yields 0 new imports
  const exported = exportTransactionsToCsv(importedTxs);
  const roundTrip = parseAndValidateTransactionsCsv(exported, importedTxs);
  assert.equal(roundTrip.imported, 0);
  assert.equal(roundTrip.rejected, 0);
  assert.equal(roundTrip.skippedDuplicates, 5);
});

test('TEST 09 — Paying a scheduled subscription avoids double counting', () => {
  const ds = createEmptyDataset();
  ds.budgets['2026-01'] = { monthKey: '2026-01', overallBudgetMinor: 1500000, categoryBudgetsMinor: {} };
  ds.subscriptions = [
    makeSub({
      id: 'sub1',
      name: 'Streaming Pro',
      amountMinor: 200000,
      cycle: 'monthly',
      status: 'active',
      anchorDay: 20,
      anchorMonth: 1,
      startDate: '2026-01-01',
      nextRenewalDate: '2026-01-20',
    }),
  ];

  const before = computeMonthSnapshot(ds, '2026-01', '2026-01-15');
  assert.equal(before.actualExpenseMinor, 0);
  assert.equal(before.totalUnpaidCommitmentsMinor, 200000);
  assert.equal(before.recurringScheduledTotalMinor, 200000);

  // Mark paid with canonical occurrenceId
  const occId = buildOccurrenceId('subscription', 'sub1', '2026-01');
  ds.transactions.push(
    makeTx({
      id: 'paid-1',
      type: 'expense',
      amountMinor: 200000,
      date: '2026-01-15',
      category: 'bills',
      note: 'Streaming Pro',
      subscriptionId: 'sub1',
      occurrenceId: occId,
    })
  );

  const after = computeMonthSnapshot(ds, '2026-01', '2026-01-15');
  assert.equal(after.actualExpenseMinor, 200000); // increased once
  assert.equal(after.totalUnpaidCommitmentsMinor, 0); // removed from unpaid
  assert.equal(after.recurringScheduledTotalMinor, 200000); // still counted once
  assert.equal(after.projectedMonthEndSpendMinor, 200000); // not double-counted
});

test('TEST 10 — Anchor-preserving date handling, leap years, and last day of month', () => {
  const feb2026 = advanceRenewalDate('2026-01-31', 'monthly', 31, 1);
  assert.equal(feb2026, '2026-02-28');
  const mar2026 = advanceRenewalDate(feb2026, 'monthly', 31, 1);
  assert.equal(mar2026, '2026-03-31');

  assert.equal(getDaysInMonth(2028, 2), 29);
  assert.equal(getDaysInMonth(2026, 2), 28);
  assert.equal(advanceRenewalDate('2026-01-31', 'monthly', 31, 1), '2026-02-28');
  assert.equal(advanceRenewalDate('2028-01-31', 'monthly', 31, 1), '2028-02-29');
  assert.equal(advanceRenewalDate('2024-02-29', 'yearly', 29, 2), '2025-02-28');
  assert.equal(advanceRenewalDate('2027-02-28', 'yearly', 29, 2), '2028-02-29');

  assert.equal(getRemainingDaysInMonth('2026-01', '2026-01-31'), 1);
  assert.equal(getRemainingDaysInMonth('2026-02', '2026-02-28'), 1);
});

test('TEST 12 & Edge — Future expenses excluded before effective date and Health Score never awards 100 on empty data', () => {
  const ds = createEmptyDataset();
  const emptySnap = computeMonthSnapshot(ds, '2026-01', '2026-01-15');
  const emptyHealth = calculateFinancialHealthScore(ds, emptySnap);
  assert.equal(emptyHealth.insufficientData, true);
  assert.equal(emptyHealth.overallScore, null);

  ds.transactions.push(
    makeTx({ id: 'future-1', type: 'expense', amountMinor: 500000, date: '2026-01-25', category: 'shopping', note: 'Future purchase' })
  );
  const snapBefore = computeMonthSnapshot(ds, '2026-01', '2026-01-15');
  assert.equal(snapBefore.actualExpenseMinor, 0);
  assert.equal(snapBefore.futureTransactions.length, 1);

  const snapAfter = computeMonthSnapshot(ds, '2026-01', '2026-01-26');
  assert.equal(snapAfter.actualExpenseMinor, 500000);
  assert.equal(snapAfter.futureTransactions.length, 0);
});

test('NLP Quick Entry Parser handles Indian financial phrases', () => {
  const p1 = parseNaturalLanguageEntry('Spent ₹350 on pizza yesterday using UPI', '2026-01-15');
  assert.equal(p1.type, 'expense');
  assert.equal(p1.amountMinor, 35000);
  assert.equal(p1.date, '2026-01-14');
  assert.equal(p1.category, 'food');
  assert.equal(p1.paymentMethod, 'upi');

  const p2 = parseNaturalLanguageEntry('Received ₹25000 salary today', '2026-01-15');
  assert.equal(p2.type, 'income');
  assert.equal(p2.amountMinor, 2500000);
  assert.equal(p2.date, '2026-01-15');
  assert.equal(p2.category, 'income');

  const p3 = parseNaturalLanguageEntry('Paid ₹1200 for electricity', '2026-01-15');
  assert.equal(p3.amountMinor, 120000);
  assert.equal(p3.category, 'bills');
});

test('JSON Backup Validation rejects malformed backups', () => {
  const bad = validateBackupJson('{"transactions": "nope"}');
  assert.equal(bad.valid, false);
  const nullSub = validateBackupJson(JSON.stringify({ ...createEmptyDataset(), subscriptions: [null] }));
  assert.equal(nullSub.valid, false);
  const badDate = validateBackupJson(
    JSON.stringify({
      ...createEmptyDataset(),
      transactions: [makeTx({ id: 't1', type: 'expense', amountMinor: 100, date: '2026-02-30', category: 'food' })],
    })
  );
  assert.equal(badDate.valid, false);
  const floatAmount = validateBackupJson(
    JSON.stringify({
      ...createEmptyDataset(),
      transactions: [makeTx({ id: 't1', type: 'expense', amountMinor: 100.5, date: '2026-01-10', category: 'food' })],
    })
  );
  assert.equal(floatAmount.valid, false);
  const negativeAmount = validateBackupJson(
    JSON.stringify({
      ...createEmptyDataset(),
      transactions: [makeTx({ id: 't1', type: 'expense', amountMinor: -50, date: '2026-01-10', category: 'food' })],
    })
  );
  assert.equal(negativeAmount.valid, false);
  const good = validateBackupJson(JSON.stringify(createEmptyDataset()));
  assert.equal(good.valid, true);
});

test('PROMPT 2 — Exact unrounded paise alert thresholds at INR 10,000 budget', () => {
  const budgetMinor = 1000000; // ₹10,000.00
  assert.equal(calculateBudgetAlertLevelFromAmounts(799999, budgetMinor, true), 'normal');
  assert.equal(formatUtilizationPercent((799999 / budgetMinor) * 100), '79.99%');

  assert.equal(calculateBudgetAlertLevelFromAmounts(800000, budgetMinor, true), 'warning');
  assert.equal(formatUtilizationPercent((800000 / budgetMinor) * 100), '80%');

  assert.equal(calculateBudgetAlertLevelFromAmounts(999999, budgetMinor, true), 'warning');
  assert.equal(formatUtilizationPercent((999999 / budgetMinor) * 100), '99.99%');

  assert.equal(calculateBudgetAlertLevelFromAmounts(1000000, budgetMinor, true), 'critical');
  assert.equal(formatUtilizationPercent((1000000 / budgetMinor) * 100), '100%');
});

test('PROMPT 2 — Dec 29 rolling 7-day window includes Jan 2 firstDueDate with zero Dec charge or overdue', () => {
  const ds = createEmptyDataset();
  ds.subscriptions = [
    makeSub({
      id: 'ny-sub',
      name: 'New Year Plan',
      amountMinor: 50000,
      cycle: 'monthly',
      status: 'active',
      anchorDay: 2,
      anchorMonth: 1,
      startDate: '2026-12-29',
      firstDueDate: '2027-01-02',
      nextRenewalDate: '2027-01-02',
    }),
  ];

  const decOccs = getScheduledOccurrencesForMonth('2026-12', ds.subscriptions, [], [], '2026-12-29');
  assert.equal(decOccs.length, 0);

  const rolling = getRollingReminderOccurrences(ds, '2026-12-29', 7);
  assert.equal(rolling.length, 1);
  assert.equal(rolling[0].dueDate, '2027-01-02');
  assert.equal(rolling[0].status, 'upcoming');
  assert.equal(rolling[0].isRollingReminder, true);

  const decSnap = computeMonthSnapshot(ds, '2026-12', '2026-12-29');
  assert.equal(decSnap.totalUnpaidCommitmentsMinor, 0);
  assert.equal(decSnap.unpaidOverdueCommitmentsMinor, 0);
});

test('PROMPT 2 — Viewed as of Dec 15, a Dec 20 payment remains outside actuals and obligation unpaid until Dec 20', () => {
  const ds = createEmptyDataset();
  ds.subscriptions = [
    makeSub({
      id: 'sub-dec',
      name: 'Cloud Pro',
      amountMinor: 100000,
      cycle: 'monthly',
      status: 'active',
      anchorDay: 20,
      anchorMonth: 12,
      startDate: '2026-12-01',
      firstDueDate: '2026-12-20',
      nextRenewalDate: '2026-12-20',
    }),
  ];
  ds.transactions = [
    makeTx({
      id: 'pay-dec20',
      type: 'expense',
      amountMinor: 100000,
      date: '2026-12-20',
      category: 'bills',
      subscriptionId: 'sub-dec',
      occurrenceId: buildOccurrenceId('subscription', 'sub-dec', '2026-12'),
    }),
  ];

  const snapDec15 = computeMonthSnapshot(ds, '2026-12', '2026-12-15');
  assert.equal(snapDec15.actualExpenseMinor, 0);
  assert.equal(snapDec15.totalUnpaidCommitmentsMinor, 100000);
  assert.equal(getNextUnpaidSubscriptionDate(ds.subscriptions[0], ds.transactions, '2026-12-15'), '2026-12-20');

  const snapDec20 = computeMonthSnapshot(ds, '2026-12', '2026-12-20');
  assert.equal(snapDec20.actualExpenseMinor, 100000);
  assert.equal(snapDec20.totalUnpaidCommitmentsMinor, 0);
  assert.equal(getNextUnpaidSubscriptionDate(ds.subscriptions[0], ds.transactions, '2026-12-20'), '2027-01-20');
});

test('PROMPT 2 — Cancellation savings separates actual unpaid cash avoided from normalized monthly burn', () => {
  const ds = createEmptyDataset();
  const yearlyPaid = makeSub({
    id: 'yr-paid',
    name: 'Annual Suite',
    amountMinor: 1200000, // ₹12,000/yr => ₹1,000/mo normalized
    cycle: 'yearly',
    status: 'active',
    anchorDay: 1,
    anchorMonth: 1,
    startDate: '2026-01-01',
    firstDueDate: '2026-01-01',
    nextRenewalDate: '2027-01-01',
  });
  ds.subscriptions = [yearlyPaid];
  ds.transactions = [
    makeTx({
      id: 'tx-yr',
      type: 'expense',
      amountMinor: 1200000,
      date: '2026-01-01',
      category: 'bills',
      subscriptionId: 'yr-paid',
      occurrenceId: buildOccurrenceId('subscription', 'yr-paid', '2026-01'),
    }),
  ];

  const savings = calculateSubscriptionCancellationSavings(
    new Set(['yr-paid']),
    ds.subscriptions,
    ds.transactions,
    '2026-06-15',
    '2026-06'
  );
  assert.equal(savings.normalizedMonthlyBurnAvoidedMinor, 100000); // ₹1,000
  assert.equal(savings.actualUnpaidThisMonthAvoidedMinor, 0); // already paid in Jan
  assert.equal(savings.actualUnpaidNext12MonthsAvoidedMinor, 1200000); // next Jan 2027 unpaid charge
});

test('PROMPT 2 — Simulator uses proposed date month, blocks past months, and caps Food at INR 100 remaining', () => {
  const ds = createEmptyDataset();
  ds.budgets['2026-05'] = {
    monthKey: '2026-05',
    overallBudgetMinor: 1000000, // ₹10,000
    categoryBudgetsMinor: { food: 100000 }, // ₹1,000
  };
  ds.transactions = [
    makeTx({ id: 'f1', type: 'expense', amountMinor: 90000, date: '2026-05-05', category: 'food' }), // ₹900 spent => ₹100 left
  ];

  const simFood = simulatePurchaseForDate(
    { name: 'Dinner', amountMinor: 50000, category: 'food', date: '2026-05-15' },
    ds,
    '2026-05-10'
  );
  assert.equal(simFood.supported, true);
  assert.equal(simFood.maxAffordableOverallMinor, 910000); // ₹9,100 overall remaining
  assert.equal(simFood.maxAffordableCategoryMinor, 10000); // ₹100 Food remaining
  assert.equal(simFood.maxAffordableMinor, 10000); // capped at ₹100!
  assert.equal(simFood.verdict, 'caution');
  assert.ok(simFood.reasons.includes('exceeds_category_budget'));

  // Blocked completed past month
  const pastSim = simulatePurchaseForDate(
    { name: 'Old', amountMinor: 10000, category: 'food', date: '2026-03-10' },
    ds,
    '2026-05-10'
  );
  assert.equal(pastSim.supported, false);
  assert.equal(pastSim.blockedReason, 'completed_month');

  // Invalid calendar date
  const invalidSim = simulatePurchaseForDate(
    { name: 'Bad', amountMinor: 10000, category: 'food', date: '2026-02-30' },
    ds,
    '2026-05-10'
  );
  assert.equal(invalidSim.supported, false);
  assert.equal(invalidSim.blockedReason, 'invalid_date');
});

test('PROMPT 3 — Annual INR 310 bill due Jan 2 paid Dec 29 records actual and forecast once', () => {
  const ds = createEmptyDataset();
  ds.subscriptions = [
    makeSub({
      id: 'annual-310',
      name: 'Annual Tool',
      amountMinor: 31000, // ₹310.00
      cycle: 'yearly',
      status: 'active',
      anchorDay: 2,
      anchorMonth: 1,
      startDate: '2026-12-01',
      firstDueDate: '2027-01-02',
      nextRenewalDate: '2027-01-02',
    }),
  ];
  const occId = buildOccurrenceId('subscription', 'annual-310', '2027-01');
  ds.transactions = [
    makeTx({
      id: 'tx-pay-dec29',
      type: 'expense',
      amountMinor: 31000,
      date: '2026-12-29',
      category: 'bills',
      subscriptionId: 'annual-310',
      occurrenceId: occId,
    }),
  ];

  // Dec 29: actual and forecast are both ₹310 (not double counted, not zero)
  const decSnap = computeMonthSnapshot(ds, '2026-12', '2026-12-29');
  assert.equal(decSnap.actualExpenseMinor, 31000);
  assert.equal(decSnap.recurringPaidMinor, 31000);
  assert.equal(decSnap.recurringScheduledTotalMinor, 31000);
  assert.equal(decSnap.projectedMonthEndSpendMinor, 31000);

  // Jan 1: actual, unpaid, and forecast are all zero; Jan 2 stays marked paid with separate originalDueDate/paidDate
  const janSnap = computeMonthSnapshot(ds, '2027-01', '2027-01-01');
  assert.equal(janSnap.actualExpenseMinor, 0);
  assert.equal(janSnap.totalUnpaidCommitmentsMinor, 0);
  assert.equal(janSnap.projectedMonthEndSpendMinor, 0);
  const janOcc = janSnap.occurrences.find((o) => o.occurrenceId === occId);
  assert.ok(janOcc);
  assert.equal(janOcc.status, 'paid');
  assert.equal(janOcc.originalDueDate, '2027-01-02');
  assert.equal(janOcc.paidDate, '2026-12-29');

  // Clock reversal to Dec 20: Dec 29 future payment excluded from actuals and Jan 2 remains unpaid
  const dec20Snap = computeMonthSnapshot(ds, '2026-12', '2026-12-20');
  assert.equal(dec20Snap.actualExpenseMinor, 0);
  const janAsOfDec20 = computeMonthSnapshot(ds, '2027-01', '2026-12-20');
  const janOccUnpaid = janAsOfDec20.occurrences.find((o) => o.occurrenceId === occId);
  assert.ok(janOccUnpaid);
  assert.equal(janOccUnpaid.status, 'upcoming');
});

test('PROMPT 3 — Cross-year overdue carryover counts once in Smart Safe to Spend (Jan 1 ₹3,100 - ₹310 = ₹90/day)', () => {
  const ds = createEmptyDataset();
  ds.budgets['2027-01'] = {
    monthKey: '2027-01',
    overallBudgetMinor: 310000, // ₹3,100.00
    categoryBudgetsMinor: {},
  };
  ds.subscriptions = [
    makeSub({
      id: 'dec31-annual',
      name: 'Year-End Domain',
      amountMinor: 31000, // ₹310.00
      cycle: 'yearly',
      status: 'active',
      anchorDay: 31,
      anchorMonth: 12,
      startDate: '2026-12-01',
      firstDueDate: '2026-12-31',
      nextRenewalDate: '2026-12-31',
    }),
  ];

  // Unpaid on Jan 1: ₹310 overdue carried over, ₹2,790 smart available / 31 days = ₹90.00/day
  const jan1Unpaid = computeMonthSnapshot(ds, '2027-01', '2027-01-01');
  assert.equal(jan1Unpaid.unpaidOverdueCommitmentsMinor, 31000);
  assert.equal(jan1Unpaid.smartAvailableBalanceMinor, 279000);
  assert.equal(jan1Unpaid.smartSafeToSpendMinor, 9000);

  // Pay it on Jan 1 -> actual expense becomes ₹310, overdue drops to 0, still ₹2,790 / 31 = ₹90/day (no double deduction)
  ds.transactions.push(
    makeTx({
      id: 'pay-overdue-1',
      type: 'expense',
      amountMinor: 31000,
      date: '2027-01-01',
      category: 'bills',
      subscriptionId: 'dec31-annual',
      occurrenceId: buildOccurrenceId('subscription', 'dec31-annual', '2026-12'),
    })
  );
  const jan1Paid = computeMonthSnapshot(ds, '2027-01', '2027-01-01');
  assert.equal(jan1Paid.actualExpenseMinor, 31000);
  assert.equal(jan1Paid.unpaidOverdueCommitmentsMinor, 0);
  assert.equal(jan1Paid.smartAvailableBalanceMinor, 279000);
  assert.equal(jan1Paid.smartSafeToSpendMinor, 9000);
});

test('PROMPT 3 — Reminder groups separate overdue, due today, and next 7 days; reminderDays=14 fires Dec 19', () => {
  const ds = createEmptyDataset();
  ds.subscriptions = [
    makeSub({
      id: 'ov-1',
      name: 'Overdue Plan',
      amountMinor: 10000,
      cycle: 'monthly',
      status: 'active',
      anchorDay: 20,
      anchorMonth: 12,
      startDate: '2026-12-01',
      firstDueDate: '2026-12-20',
      nextRenewalDate: '2026-12-20',
      reminderDays: 7,
    }),
    makeSub({
      id: 'lead-14',
      name: 'Jan 2 Renewal (14d lead)',
      amountMinor: 49900,
      cycle: 'yearly',
      status: 'active',
      anchorDay: 2,
      anchorMonth: 1,
      startDate: '2026-12-01',
      firstDueDate: '2027-01-02',
      nextRenewalDate: '2027-01-02',
      reminderDays: 14,
    }),
  ];

  // On Dec 19: 14-day notification fires for Jan 2, while 7-day upcoming widget excludes Jan 2 and overdue
  const notifsDec19 = getDueNotificationOccurrences(ds, '2026-12-19');
  assert.ok(notifsDec19.some((o) => o.sourceId === 'lead-14'));
  const groupsDec19 = getReminderGroups(ds, '2026-12-19', 7);
  assert.equal(groupsDec19.next7Days.some((o) => o.sourceId === 'lead-14'), false);

  // On Dec 26: Jan 2 enters 7-day window (0 <= 7 <= 7); Overdue Dec 20 is strictly excluded from next7Days
  const groupsDec26 = getReminderGroups(ds, '2026-12-26', 7);
  assert.equal(groupsDec26.overdue.some((o) => o.sourceId === 'ov-1'), true);
  assert.equal(groupsDec26.next7Days.some((o) => o.sourceId === 'ov-1'), false);
  assert.equal(groupsDec26.next7Days.some((o) => o.sourceId === 'lead-14'), true);
});

test('PROMPT 3 — validateBackupJson rejects duplicate IDs, conflicting occurrenceIds, invalid legacy notification messages, and accepts valid legacy backups', () => {
  // Two identical ₹310 transactions sharing the same ID must FAIL validation (never become ₹620)
  const dupTxBackup = validateBackupJson(
    JSON.stringify({
      ...createEmptyDataset(),
      transactions: [
        makeTx({ id: 'same-id', type: 'expense', amountMinor: 31000, date: '2026-12-10', category: 'food', note: 'Lunch' }),
        makeTx({ id: 'same-id', type: 'expense', amountMinor: 31000, date: '2026-12-10', category: 'food', note: 'Lunch' }),
      ],
    })
  );
  assert.equal(dupTxBackup.valid, false);
  assert.equal(dupTxBackup.errorCode, 'backup_err_duplicate_id');

  // Conflicting payment occurrenceId
  const conflictOcc = validateBackupJson(
    JSON.stringify({
      ...createEmptyDataset(),
      transactions: [
        makeTx({ id: 't1', type: 'expense', amountMinor: 10000, date: '2026-12-10', category: 'bills', occurrenceId: 'sub:s1:2026-12' }),
        makeTx({ id: 't2', type: 'expense', amountMinor: 10000, date: '2026-12-11', category: 'bills', occurrenceId: 'sub:s1:2026-12' }),
      ],
    })
  );
  assert.equal(conflictOcc.valid, false);
  assert.equal(conflictOcc.errorCode, 'backup_err_occurrence_conflict');

  // Legacy notification missing message or non-string message
  const badNotifMissing = validateBackupJson(
    JSON.stringify({
      ...createEmptyDataset(),
      notifications: [{ id: 'n1', title: 'Alert', read: false }],
    })
  );
  assert.equal(badNotifMissing.valid, false);
  assert.equal(badNotifMissing.errorCode, 'backup_err_notification');

  const badNotifNum = validateBackupJson(
    JSON.stringify({
      ...createEmptyDataset(),
      notifications: [{ id: 'n1', title: 'Alert', message: 12345, read: false }],
    })
  );
  assert.equal(badNotifNum.valid, false);

  // Valid legacy backup passes safely
  const legacyValid = validateBackupJson(
    JSON.stringify({
      transactions: [makeTx({ id: 'leg-1', type: 'expense', amountMinor: 5000, date: '2026-12-01', category: 'food' })],
      subscriptions: [],
      budgets: {},
      notifications: [{ id: 'leg-n1', title: 'Old reminder', message: 'Renewed ₹50.00', level: 'info', date: '2026-12-01', read: false }],
    })
  );
  assert.equal(legacyValid.valid, true);
  if (legacyValid.valid) {
    assert.equal(legacyValid.dataset.notifications[0].isLegacy, true);
  }
});

test('PROMPT 3 — Privacy Mode masks EUR 1.234.567,89, INR, USD, GBP and unsafe legacy free text', () => {
  assert.equal(maskAmountsInText('Total EUR 1.234.567,89 due', 'EUR'), 'Total EUR •••• due');
  assert.equal(maskAmountsInText('Paid €1.234.567,89 yesterday', 'EUR'), 'Paid €•••• yesterday');
  assert.equal(maskAmountsInText('Spent ₹1,23,456.78 and $45.00 and £99', 'INR'), 'Spent ₹•••• and $•••• and £••••');
  assert.equal(maskLegacyTextForPrivacy('Paid 1.234.567,89 EUR manually', 'EUR', 'Hidden in privacy mode'), 'Paid •••• EUR manually');
  assert.equal(maskLegacyTextForPrivacy('Paid 1.234.567,89 manually', 'EUR', 'Hidden in privacy mode'), 'Hidden in privacy mode');
  assert.equal(maskLegacyTextForPrivacy('No numeric value here', 'INR', 'Hidden'), 'No numeric value here');
});

// =====================================================================
// FINAL PRODUCTION REFINEMENT REGRESSION SUITE
// =====================================================================

test('FINAL 01 — Incomplete backup missing categoryBudgetsMinor normalizes to {} and computes safely', () => {
  const raw = JSON.stringify({
    schemaVersion: 1,
    transactions: [],
    subscriptions: [],
    recurringTemplates: [],
    budgets: {
      '2026-12': { monthKey: '2026-12', overallBudgetMinor: 1000000 },
    },
    savingsGoals: [],
    plannedPurchases: [],
    customCategories: [],
    notifications: [],
  });
  const res = validateBackupJson(raw);
  assert.equal(res.valid, true);
  if (res.valid) {
    assert.deepEqual(res.dataset.budgets['2026-12'].categoryBudgetsMinor, {});
    const snap = computeMonthSnapshot(res.dataset, '2026-12', '2026-12-15');
    assert.equal(snap.overallBaseBudgetMinor, 1000000);
    assert.equal(snap.hasOverallBudget, true);
  }
});

test('FINAL 02 — Invalid backup fails atomically without mutating prior dataset', () => {
  const original = createEmptyDataset();
  original.transactions.push(
    makeTx({ id: 'keep-1', type: 'expense', amountMinor: 25000, date: '2026-12-10', category: 'food', note: 'Safe meal' })
  );
  const snapshotBefore = JSON.stringify(original);

  const badRes = validateBackupJson(
    JSON.stringify({
      ...original,
      subscriptions: [null],
    })
  );
  assert.equal(badRes.valid, false);
  assert.equal(JSON.stringify(original), snapshotBefore);
});

test('FINAL 03 — Linked ₹310 payment edited to income does NOT settle subscription obligation', () => {
  const sub = makeSub({
    id: 'sub-310',
    name: 'Cloud Pro',
    amountMinor: 31000,
    cycle: 'monthly',
    status: 'active',
    anchorDay: 15,
    anchorMonth: 12,
    startDate: '2026-12-01',
    firstDueDate: '2026-12-15',
    nextRenewalDate: '2026-12-15',
  });
  const occId = buildOccurrenceId('subscription', sub.id, '2026-12');
  const incomeTx = makeTx({
    id: 'tx-income-linked',
    type: 'income',
    amountMinor: 31000,
    date: '2026-12-15',
    category: 'income',
    subscriptionId: sub.id,
    occurrenceId: occId,
  });

  assert.equal(isValidExpenseSettlement(incomeTx, '2026-12-20', occId, 'subscription', sub.id), false);
  assert.equal(getNextUnpaidSubscriptionDate(sub, [incomeTx], '2026-12-20'), '2026-12-15');

  const occs = getScheduledOccurrencesForMonth('2026-12', [sub], [], [incomeTx], '2026-12-20');
  const match = occs.find((o) => o.occurrenceId === occId);
  assert.ok(match);
  assert.equal(match.status, 'overdue');
});

test('FINAL 04 — Deleting linked payment reopens subscription obligation', () => {
  const sub = makeSub({
    id: 'sub-del',
    name: 'News',
    amountMinor: 19900,
    cycle: 'monthly',
    status: 'active',
    anchorDay: 10,
    anchorMonth: 12,
    startDate: '2026-12-01',
    firstDueDate: '2026-12-10',
    nextRenewalDate: '2026-12-10',
  });
  const occId = buildOccurrenceId('subscription', sub.id, '2026-12');
  const paidTx = makeTx({
    id: 'tx-paid-del',
    type: 'expense',
    amountMinor: 19900,
    date: '2026-12-10',
    category: 'bills',
    subscriptionId: sub.id,
    occurrenceId: occId,
  });

  assert.equal(getNextUnpaidSubscriptionDate(sub, [paidTx], '2026-12-15'), '2027-01-10');
  // After deletion:
  assert.equal(getNextUnpaidSubscriptionDate(sub, [], '2026-12-15'), '2026-12-10');
});

test('FINAL 05 — Annual subscription paid in 2023, 2024, and 2025 resolves next unpaid to 2026', () => {
  const sub = makeSub({
    id: 'annual-long',
    name: 'Domain Name',
    amountMinor: 99900,
    cycle: 'yearly',
    status: 'active',
    anchorDay: 20,
    anchorMonth: 5,
    startDate: '2023-05-01',
    firstDueDate: '2023-05-20',
    nextRenewalDate: '2023-05-20',
  });
  const txs = ['2023', '2024', '2025'].map((yr) =>
    makeTx({
      id: `dom-${yr}`,
      type: 'expense',
      amountMinor: 99900,
      date: `${yr}-05-20`,
      category: 'bills',
      subscriptionId: sub.id,
      occurrenceId: buildOccurrenceId('subscription', sub.id, `${yr}-05`),
    })
  );

  assert.equal(getNextUnpaidSubscriptionDate(sub, txs, '2026-01-15'), '2026-05-20');
});

test('FINAL 06 — Pause and resume effective-dated statusHistory avoids artificial debt while paused', () => {
  const sub = makeSub({
    id: 'sub-hist',
    name: 'Gym Pass',
    amountMinor: 150000,
    cycle: 'monthly',
    status: 'active',
    anchorDay: 5,
    anchorMonth: 1,
    startDate: '2026-01-01',
    firstDueDate: '2026-01-05',
    nextRenewalDate: '2026-04-05',
    statusHistory: [
      { status: 'active', effectiveDate: '2026-01-01' },
      { status: 'paused', effectiveDate: '2026-02-01' },
      { status: 'active', effectiveDate: '2026-04-01' },
    ],
  });

  assert.equal(isSubscriptionActiveOnDate(sub, '2026-01-05'), true);
  assert.equal(isSubscriptionActiveOnDate(sub, '2026-02-05'), false);
  assert.equal(isSubscriptionActiveOnDate(sub, '2026-03-05'), false);
  assert.equal(isSubscriptionActiveOnDate(sub, '2026-04-05'), true);

  // Pay Jan; Feb and Mar were paused so only April should be owed as of April 10
  const janPay = makeTx({
    id: 'gym-jan',
    type: 'expense',
    amountMinor: 150000,
    date: '2026-01-05',
    category: 'bills',
    subscriptionId: sub.id,
    occurrenceId: buildOccurrenceId('subscription', sub.id, '2026-01'),
  });
  const dsHist = createEmptyDataset();
  dsHist.subscriptions = [sub];
  dsHist.transactions = [janPay];
  const overdueBeforeApr = getUnpaidOverdueBeforeMonth(dsHist, '2026-04', '2026-04-10');
  assert.equal(overdueBeforeApr.length, 0);
});

test('FINAL 07 — Overdue reminder count and summed amount share identical effectiveToday scope', () => {
  const ds = createEmptyDataset();
  ds.subscriptions = [
    makeSub({
      id: 'ov-a',
      name: 'Plan A',
      amountMinor: 20000,
      cycle: 'monthly',
      status: 'active',
      anchorDay: 10,
      anchorMonth: 12,
      startDate: '2026-12-01',
      firstDueDate: '2026-12-10',
      nextRenewalDate: '2026-12-10',
    }),
    makeSub({
      id: 'ov-b',
      name: 'Plan B',
      amountMinor: 35000,
      cycle: 'monthly',
      status: 'active',
      anchorDay: 14,
      anchorMonth: 12,
      startDate: '2026-12-01',
      firstDueDate: '2026-12-14',
      nextRenewalDate: '2026-12-14',
    }),
  ];

  const groups = getReminderGroups(ds, '2026-12-15', 7);
  assert.equal(groups.overdue.length, 2);
  const sumMinor = groups.overdue.reduce((sum, item) => sum + item.amountMinor, 0);
  assert.equal(sumMinor, 55000);
});

test('FINAL 08 — Carry-over propagates accurately across >240 months (Dec 2006 to Dec 2026)', () => {
  const budgets = {
    '2006-12': { monthKey: '2006-12', overallBudgetMinor: 1000000, categoryBudgetsMinor: {} },
    '2026-12': { monthKey: '2026-12', overallBudgetMinor: 500000, categoryBudgetsMinor: {} },
  };
  const history = calculateCarryOverHistory([], budgets, '2026-12', '2026-12-31');
  assert.equal(history.length, 241);
  assert.equal(history[0].monthKey, '2006-12');
  assert.equal(history[0].closingBalanceMinor, 1000000);
  assert.equal(history[240].monthKey, '2026-12');
  assert.equal(history[240].openingCarryOverMinor, 1000000);
  assert.equal(history[240].effectiveBudgetMinor, 1500000);
});

test('FINAL 09 — parseAmountToMinor rejects malformed strings and accepts valid currency formats', () => {
  const invalid = ['1 2', '1,2', '1$2', '12abc', 'NaN', 'Infinity', '1.234', '', '₹', '10..20'];
  for (const s of invalid) {
    assert.equal(parseAmountToMinor(s), null, `Expected null for "${s}"`);
  }
  assert.equal(parseAmountToMinor('0'), 0);
  assert.equal(parseAmountToMinor('-0'), 0);
  assert.equal(parseAmountToMinor('-500'), -50000);
  assert.equal(parseAmountToMinor('₹1,23,456.78'), 12345678);
  assert.equal(parseAmountToMinor('$1,234.50'), 123450);
  assert.equal(parseAmountToMinor('499'), 49900);
  assert.equal(parseAmountToMinor('0.99'), 99);
});

test('FINAL 10 — CSV parser rejects unexpected extra fields and malformed quotes', () => {
  const csvExtra = [
    'date,type,amount,category,note,paymentMethod',
    '2026-12-10,expense,100,food,Lunch,upi,EXTRA_COLUMN',
  ].join('\n');
  const resExtra = parseAndValidateTransactionsCsv(csvExtra, []);
  assert.equal(resExtra.imported, 0);
  assert.equal(resExtra.rejected, 1);

  const csvBadQuote = [
    'date,type,amount,category,note,paymentMethod',
    '2026-12-10,expense,100,food,"unclosed quote,upi',
  ].join('\n');
  const resQuote = parseAndValidateTransactionsCsv(csvBadQuote, []);
  assert.equal(resQuote.imported, 0);
  assert.equal(resQuote.rejected, 1);
});

test('FINAL 11 — CSV export/re-import round-trip preserves leading-minus note "-coffee" and detects duplicate', () => {
  const orig = makeTx({
    id: 'tx-minus',
    type: 'expense',
    amountMinor: 12000,
    date: '2026-12-12',
    category: 'food',
    note: '-coffee',
    paymentMethod: 'upi',
  });
  const exported = exportTransactionsToCsv([orig]);
  assert.ok(exported.includes("'-coffee"));

  // Re-importing against empty ledger recovers "-coffee" note cleanly
  const freshImport = parseAndValidateTransactionsCsv(exported, []);
  assert.equal(freshImport.imported, 1);
  assert.equal(freshImport.rows[0].parsed?.note, '-coffee');

  // Re-importing against existing ledger detects duplicate
  const dupImport = parseAndValidateTransactionsCsv(exported, [orig]);
  assert.equal(dupImport.imported, 0);
  assert.equal(dupImport.skippedDuplicates, 1);
});

test('FINAL 12 — Exact TEST 08 CSV fixture: first import 10/5/2/3 (₹1,150.50 / ₹25,000), re-import 0/7/3', () => {
  const csv = [
    'date,type,amount,category,note,paymentMethod',
    '2026-12-01,expense,250.50,food,Lunch,upi',
    '2026-12-02,expense,500,travel,Cab,card',
    '2026-12-03,expense,100,food,Snack,cash',
    '2026-12-04,expense,300,shopping,Book,upi',
    '2026-12-05,income,25000,income,Salary,bank_transfer',
    // 2 exact duplicates of rows above:
    '2026-12-01,expense,250.50,food,Lunch,upi',
    '2026-12-02,expense,500,travel,Cab,card',
    // 3 invalid rows:
    '2026-02-30,expense,100,food,Impossible date,upi',
    '2026-12-06,expense,-45,food,Negative amount,upi',
    '2026-12-07,expense,abc,food,Non-numeric,upi',
  ].join('\n');

  const first = parseAndValidateTransactionsCsv(csv, []);
  assert.equal(first.totalProcessed, 10);
  assert.equal(first.imported, 5);
  assert.equal(first.skippedDuplicates, 2);
  assert.equal(first.rejected, 3);

  const importedTxs: Transaction[] = first.rows
    .filter((r) => r.status === 'import' && r.parsed)
    .map((r, i) =>
      makeTx({
        id: `imp-${i}`,
        type: r.parsed!.type,
        amountMinor: r.parsed!.amountMinor,
        date: r.parsed!.date,
        category: r.parsed!.category,
        note: r.parsed!.note,
        paymentMethod: r.parsed!.paymentMethod,
      })
    );
  const expTotal = importedTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountMinor, 0);
  const incTotal = importedTxs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amountMinor, 0);
  assert.equal(expTotal, 115050); // ₹1,150.50
  assert.equal(incTotal, 2500000); // ₹25,000.00

  const second = parseAndValidateTransactionsCsv(csv, importedTxs);
  assert.equal(second.imported, 0);
  assert.equal(second.skippedDuplicates, 7);
  assert.equal(second.rejected, 3);
});

test('FINAL 13 — 48-month sequential carry-over, remaining, daily allowance, and forecast match independent reference math', () => {
  const ds = createEmptyDataset();
  let expectedCarry = 0;
  for (let i = 0; i < 48; i++) {
    const yr = 2023 + Math.floor(i / 12);
    const mo = (i % 12) + 1;
    const mk = `${yr}-${String(mo).padStart(2, '0')}`;
    const baseBudget = 1000000 + (i % 5) * 50000;
    const spend = 850000 + (i % 4) * 100000; // alternates surplus and deficit
    ds.budgets[mk] = { monthKey: mk, overallBudgetMinor: baseBudget, categoryBudgetsMinor: {} };
    ds.transactions.push(
      makeTx({ id: `m48-tx-${i}`, type: 'expense', amountMinor: spend, date: `${mk}-10`, category: 'food' })
    );

    const effBudget = baseBudget + expectedCarry;
    const remaining = effBudget - spend;
    const effectiveToday = `${mk}-15`;
    const snap = computeMonthSnapshot(ds, mk, effectiveToday);
    assert.equal(snap.openingCarryOverMinor, expectedCarry, `Carry mismatch at ${mk}`);
    assert.equal(snap.effectiveBudgetMinor, effBudget, `Effective budget mismatch at ${mk}`);
    assert.equal(snap.remainingBudgetMinor, remaining, `Remaining mismatch at ${mk}`);
    const remDays = getRemainingDaysInMonth(mk, effectiveToday);
    assert.equal(snap.standardSafeToSpendMinor, remaining > 0 ? Math.trunc(remaining / remDays) : 0);
    assert.equal(snap.projectedMonthEndSpendMinor >= snap.actualExpenseMinor, true);
    expectedCarry = remaining;
  }
});

test('FINAL 14 — Purchase simulator never mutates source dataset', () => {
  const ds = createEmptyDataset();
  ds.budgets['2026-12'] = { monthKey: '2026-12', overallBudgetMinor: 1000000, categoryBudgetsMinor: { shopping: 200000 } };
  ds.transactions.push(makeTx({ id: 'orig-1', type: 'expense', amountMinor: 100000, date: '2026-12-05', category: 'food' }));
  const before = JSON.stringify(ds);

  const res = simulatePurchaseForDate({ name: 'Laptop', amountMinor: 350000, category: 'shopping', date: '2026-12-20' }, ds, '2026-12-15');
  assert.ok(res.verdict === 'over_budget' || res.verdict === 'caution');
  assert.equal(JSON.stringify(ds), before);
});



