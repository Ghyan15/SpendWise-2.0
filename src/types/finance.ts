export type TransactionType = 'expense' | 'income';

export type BuiltInCategoryId =
  | 'food'
  | 'travel'
  | 'rent'
  | 'shopping'
  | 'bills'
  | 'other'
  | 'income';

export type CategoryId = BuiltInCategoryId | (string & {});

export type PaymentMethod =
  | 'upi'
  | 'cash'
  | 'debit_card'
  | 'credit_card'
  | 'bank_transfer'
  | 'other';

export type BillingCycle = 'monthly' | 'yearly';

export type SubscriptionStatus = 'active' | 'paused';

export type AlertLevel = 'normal' | 'warning' | 'critical' | 'unset';

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export type LanguageCode = 'en' | 'hi' | 'gu';

export type ThemeMode = 'light' | 'dark' | 'system';

export type TextSize = 'normal' | 'large' | 'xlarge';

export type GlassAnimationRate = 'auto' | 'standard' | 'high';

export type GlassOpticsMode = 'adaptive' | 'enhanced' | 'standard' | 'lightweight';

export type GlassPreset = 'frosted' | 'balanced' | 'crystal' | 'custom';

export type SidebarMode = 'auto' | 'expanded' | 'compact';

export type PageId =
  | 'overview'
  | 'transactions'
  | 'budgets'
  | 'subscriptions'
  | 'analytics'
  | 'calendar'
  | 'goals'
  | 'settings';

export interface CustomCategory {
  id: string;
  label: string;
  icon: string;
  color: string;
  type: TransactionType;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  /** Integer minor units (e.g., paise for INR). Always positive. */
  amountMinor: number;
  /** Strict local calendar date: YYYY-MM-DD */
  date: string;
  category: CategoryId;
  note: string;
  paymentMethod?: PaymentMethod;
  /** Canonical link if created from a subscription or recurring bill */
  subscriptionId?: string;
  recurringTemplateId?: string;
  /** Canonical occurrence key to prevent duplicate charges (e.g., sub:id:2026-01) */
  occurrenceId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringTemplate {
  id: string;
  name: string;
  type: TransactionType;
  amountMinor: number;
  cycle: BillingCycle;
  category: CategoryId;
  /** Original anchor day-of-month (1-31) to preserve across short months */
  anchorDay: number;
  /** Anchor month (1-12) for yearly items */
  anchorMonth: number;
  /** Optional explicit first due date (YYYY-MM-DD). Falls back to startDate for older saved records. */
  firstDueDate?: string;
  startDate: string;
  nextDueDate: string;
  paymentMethod?: PaymentMethod;
  active: boolean;
  note?: string;
  createdAt: string;
}

export interface SubscriptionPriceChange {
  date: string;
  oldAmountMinor: number;
  newAmountMinor: number;
}

export interface SubscriptionStatusChange {
  status: SubscriptionStatus;
  /** Local YYYY-MM-DD date from which this status applies */
  effectiveDate: string;
}

export interface Subscription {
  id: string;
  name: string;
  amountMinor: number;
  cycle: BillingCycle;
  category: CategoryId;
  /** Anchor day-of-month (1-31) preserved across Feb/30-day months */
  anchorDay: number;
  /** Anchor month (1-12) used for yearly cycles */
  anchorMonth: number;
  /** Optional explicit first due date (YYYY-MM-DD). Falls back to startDate for older saved records. */
  firstDueDate?: string;
  startDate: string;
  nextRenewalDate: string;
  status: SubscriptionStatus;
  paymentMethod?: PaymentMethod;
  reminderDays: 1 | 3 | 7 | 14;
  trialExpiryDate?: string;
  note?: string;
  priceHistory: SubscriptionPriceChange[];
  /** Effective-dated pause/resume history; absent on legacy records without inventing intervals */
  statusHistory?: SubscriptionStatusChange[];
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyBudgetConfig {
  /** YYYY-MM */
  monthKey: string;
  /** Undefined means unset; 0 means deliberately zero budget */
  overallBudgetMinor?: number;
  /** Per-category budgets (undefined = unset, 0 = deliberately zero) */
  categoryBudgetsMinor: Record<string, number | undefined>;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmountMinor: number;
  currentSavedMinor: number;
  deadline?: string;
  icon: string;
  color: string;
  /** Optional monthly reserved contribution deducted from Smart Safe to Spend */
  monthlyReserveMinor?: number;
  /** Track reserved contributions paid per month YYYY-MM -> amountMinor */
  monthlyPaidReserves: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

export interface PlannedPurchase {
  id: string;
  name: string;
  amountMinor: number;
  category: CategoryId;
  plannedDate: string;
  paymentMethod?: PaymentMethod;
  note?: string;
  verdict: 'comfortable' | 'caution' | 'over_budget';
  createdAt: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  level: 'info' | 'warning' | 'critical' | 'success';
  date: string;
  read: boolean;
  targetPage?: PageId;
  dedupeKey?: string;
  /** Structured localization template fields rendered dynamically with current language & privacy mode */
  titleKey?: string;
  messageKey?: string;
  params?: Record<string, string | number>;
  amountMinor?: number;
  occurrenceId?: string;
  sourceType?: 'subscription' | 'recurring' | 'budget';
  sourceId?: string;
  dueDate?: string;
  status?: 'overdue' | 'due_today' | 'upcoming' | 'paid' | 'warning' | 'critical';
  dismissed?: boolean;
  isLegacy?: boolean;
}

export interface DashboardCardPrefs {
  summaryGrid: boolean;
  warnings: boolean;
  upcomingRenewals: boolean;
  healthScore: boolean;
  insights: boolean;
  categoryChart: boolean;
  trendChart: boolean;
  budgetProgress: boolean;
  recentTransactions: boolean;
  savingsGoals: boolean;
}

export interface AppPreferences {
  language: LanguageCode;
  currency: CurrencyCode;
  theme: ThemeMode;
  highContrast: boolean;
  reducedTransparency: boolean;
  reducedMotion: boolean;
  colorBlindFriendly: boolean;
  textSize: TextSize;
  increasedSpacing: boolean;
  readingFont: boolean;
  privacyMode: boolean;
  sidebarCollapsed: boolean;
  sidebarMode?: SidebarMode;
  dashboardCards: DashboardCardPrefs;
  /** User-defined simulated YYYY-MM-DD date; undefined means real local today */
  simulatedToday?: string;
  /** Legacy flag retained for migration compatibility */
  hasClearedData: boolean;
  /** Mode-isolated clear flags so clearing demo never affects personal or reloads demo unexpectedly */
  hasClearedPersonalData: boolean;
  hasClearedDemoData: boolean;
  /** Legacy import undo IDs retained for compatibility */
  lastImportTransactionIds: string[];
  /** Mode-isolated last CSV import IDs */
  lastImportPersonalIds: string[];
  lastImportDemoIds: string[];
  onboardingDismissed: boolean;
  /** 0 (opaque) to 100 (clearest contrast-safe tint per surface) */
  glassTransparency: number;
  /** Active material preset; defaults to 'balanced' for new users */
  glassPreset?: GlassPreset;
  /** Background diffusion / blur intensity (0..100) */
  glassBlur?: number;
  /** Surface and rim reflection intensity (0..100) */
  glassReflection?: number;
  /** Optical refraction intensity (0..100) */
  glassRefraction?: number;
  /** Perceived optical depth and elevation shadow strength (0..100) */
  glassDepth?: number;
  /** Lens magnification strength (0..100) */
  glassMagnification?: number;
  /** Motion / elastic response intensity (0..100) */
  glassMotion?: number;
  /** Preferred glass lens animation rate; overridden immediately by Reduced Motion */
  glassAnimationRate: GlassAnimationRate;
  /** Optical glass shader rendering mode */
  glassOpticsMode: GlassOpticsMode;
  /** Simplifies blurs and glass reflections on low-end devices */
  lightweightEffects: boolean;
  /** Optional locally stored display name for personalized greeting (no auth/passwords) */
  userName?: string;
  /** Tracks whether the cinematic opening intro has already played for this browser */
  introCompleted?: boolean;
}

export interface FinancialDataset {
  schemaVersion: number;
  transactions: Transaction[];
  subscriptions: Subscription[];
  recurringTemplates: RecurringTemplate[];
  budgets: Record<string, MonthlyBudgetConfig>;
  savingsGoals: SavingsGoal[];
  plannedPurchases: PlannedPurchase[];
  customCategories: CustomCategory[];
  notifications: AppNotification[];
  /** Stable notification IDs explicitly dismissed by the user (scoped per dataset) */
  dismissedNotificationIds?: string[];
  updatedAt: string;
}

export interface ScheduledOccurrence {
  occurrenceId: string;
  sourceType: 'subscription' | 'recurring';
  sourceId: string;
  name: string;
  amountMinor: number;
  dueDate: string;
  /** Original scheduled due date preserved separately from payment date */
  originalDueDate: string;
  /** Actual payment date when paid (effective on or before effectiveToday) */
  paidDate?: string;
  cycle: BillingCycle;
  category: CategoryId;
  paymentMethod?: PaymentMethod;
  status: 'paid' | 'overdue' | 'due_today' | 'upcoming';
  linkedTransactionId?: string;
  reminderDays?: number;
  isAnnualRenewal: boolean;
  trialExpiryDate?: string;
  /** True when occurrence is outside selected month but inside rolling reminder window */
  isRollingReminder?: boolean;
  /** True when occurrence is an unpaid overdue obligation carried from an earlier month */
  isCarryOverOverdue?: boolean;
}

export interface CarryOverEntry {
  monthKey: string;
  hasBaseBudget: boolean;
  baseBudgetMinor: number;
  openingCarryOverMinor: number;
  effectiveBudgetMinor: number;
  actualExpenseMinor: number;
  closingBalanceMinor: number;
  nextMonthCarryOverMinor: number;
}

export interface CategoryBudgetStatus {
  categoryId: CategoryId;
  hasBaseBudget: boolean;
  baseBudgetMinor: number;
  openingCarryOverMinor: number;
  effectiveBudgetMinor: number;
  actualExpenseMinor: number;
  closingBalanceMinor: number;
  utilizationPercent: number | null;
  alertLevel: AlertLevel;
  deficitMinor: number;
  projectedSpendMinor: number;
  isVelocityWarning: boolean;
  velocityMessageKey?: string;
}

export interface MonthSnapshot {
  monthKey: string;
  isCompletedMonth: boolean;
  isFutureMonth: boolean;
  isCurrentMonth: boolean;
  daysInMonth: number;
  currentDay: number;
  remainingDays: number;
  incomeMinor: number;
  actualExpenseMinor: number;
  nonRecurringExpenseMinor: number;
  recurringPaidMinor: number;
  recurringScheduledTotalMinor: number;
  unpaidRecurringInRemainingMonthMinor: number;
  unpaidSubscriptionsInRemainingMonthMinor: number;
  unpaidOverdueCommitmentsMinor: number;
  reservedUnpaidSavingsMinor: number;
  totalUnpaidCommitmentsMinor: number;
  netCashFlowMinor: number;
  savingsRatePercent: number | null;
  hasOverallBudget: boolean;
  overallBaseBudgetMinor: number;
  openingCarryOverMinor: number;
  effectiveBudgetMinor: number;
  remainingBudgetMinor: number;
  budgetUtilizationPercent: number | null;
  budgetAlertLevel: AlertLevel;
  budgetDeficitMinor: number;
  smartAvailableBalanceMinor: number;
  smartDeficitMinor: number;
  standardSafeToSpendMinor: number;
  smartSafeToSpendMinor: number;
  projectedMonthEndSpendMinor: number;
  projectedSurplusDeficitMinor: number;
  projectedOverspendingMinor: number;
  estimatedExhaustionDate: string | null;
  recommendedDailyAdjustmentMinor: number;
  monthlySubscriptionBurnMinor: number;
  annualSubscriptionCommitmentMinor: number;
  categoryStatuses: Record<string, CategoryBudgetStatus>;
  categoryTotalsMinor: Record<string, number>;
  occurrences: ScheduledOccurrence[];
  carryOverHistory: CarryOverEntry[];
  monthTransactions: Transaction[];
  futureTransactions: Transaction[];
  plannedInMonth: PlannedPurchase[];
}

export interface PurchaseSimulationInput {
  name: string;
  amountMinor: number;
  category: CategoryId;
  date: string;
  paymentMethod?: PaymentMethod;
}

export interface PurchaseSimulationResult {
  supported: boolean;
  blockedReason?: string;
  simulatedMonthKey: string;
  verdict: 'comfortable' | 'caution' | 'over_budget';
  reasons: string[];
  maxAffordableMinor: number;
  maxAffordableOverallMinor: number;
  maxAffordableCategoryMinor: number | null;
  before: {
    remainingBudgetMinor: number;
    smartAvailableMinor: number;
    standardSafeToSpendMinor: number;
    smartSafeToSpendMinor: number;
    projectedSpendMinor: number;
    projectedSurplusDeficitMinor: number;
    categoryRemainingMinor: number | null;
    categoryUtilizationPercent: number | null;
    upcomingCommitmentsMinor: number;
  };
  after: {
    remainingBudgetMinor: number;
    smartAvailableMinor: number;
    standardSafeToSpendMinor: number;
    smartSafeToSpendMinor: number;
    projectedSpendMinor: number;
    projectedSurplusDeficitMinor: number;
    categoryRemainingMinor: number | null;
    categoryUtilizationPercent: number | null;
    upcomingCommitmentsMinor: number;
  };
  savingsGoalImpact: {
    goalName: string;
    delayMonths: number;
    reserveCovered: boolean;
  } | null;
}

export interface FinancialHealthComponent {
  key: 'budgetAdherence' | 'savingsRate' | 'spendingConsistency' | 'subscriptionAffordability' | 'billCoverage';
  score: number;
  maxScore: number;
  available: boolean;
  reason: string;
  suggestion: string;
  reasonKey?: string;
  suggestionKey?: string;
  params?: Record<string, string | number>;
}

export interface FinancialHealthScore {
  overallScore: number | null;
  provisional: boolean;
  insufficientData: boolean;
  components: FinancialHealthComponent[];
  strongestArea: string | null;
  attentionArea: string | null;
}

export interface InsightItem {
  id: string;
  type: 'increase' | 'decrease' | 'renewal' | 'weekend' | 'anomaly' | 'budget' | 'savings' | 'recurring_candidate';
  severity: 'info' | 'warning' | 'critical' | 'positive';
  titleKey: string;
  description: string;
  descriptionKey?: string;
  params?: Record<string, string | number>;
  /** Raw minor-unit amounts keyed by param name so UI formats & masks with Privacy Mode at render time */
  amountParamsMinor?: Record<string, number>;
  category?: CategoryId;
  targetPage: PageId;
  actionLabel?: string;
}

export interface CsvImportRowResult {
  rowNumber: number;
  raw: Record<string, string>;
  status: 'import' | 'duplicate' | 'rejected';
  reason?: string;
  parsed?: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;
}

export interface CsvImportSummary {
  totalProcessed: number;
  imported: number;
  skippedDuplicates: number;
  rejected: number;
  rows: CsvImportRowResult[];
}
