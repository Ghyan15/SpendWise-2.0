import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Compass,
  LogOut,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PageId } from '../types/finance';
import {
  TourChromeBounds,
  TourElementCandidate,
  TourRect,
  TourTargetKind,
  TourViewport,
  buildLiquidGlassPreviewSequence,
  chooseTourCardPlacement,
  computeSpotlightRect,
  getLiquidGlassPreviewAxis,
  getLiquidGlassTargetForBand,
  getTourScrollBlock,
  getTourViewportBand,
  isRectMostlyVisibleInViewport,
  resolveVisibleTourTarget,
} from '../utils/tourEngine';

export interface TourStepConfig {
  id: string;
  section: 'core' | 'innovation' | 'customization' | 'differentiator';
  code: string;
  page: PageId;
  target: string;
  targetKind: TourTargetKind;
  /** When true, dynamically resolves target to visible Liquid Glass navigation chrome */
  adaptiveGlassTarget?: boolean;
  titleKey: string;
  titleFallback: string;
  shortTitleKey: string;
  shortTitleFallback: string;
  descKey: string;
  descFallback: string;
  actionKey: string;
  actionFallback: string;
  expectKey: string;
  expectFallback: string;
  formula?: string;
  /** Strictly optional interactive trigger — NEVER set on the What-If Purchase Simulator step */
  interactiveAction?: 'openAddTx' | 'openCsv';
}

export const TOUR_STEPS: TourStepConfig[] = [
  // PART A — THE 8 OFFICIAL CORE REQUIREMENTS
  {
    id: 'req_1_transactions',
    section: 'core',
    code: '1',
    page: 'transactions',
    target: 'transactions-filters',
    targetKind: 'content',
    titleKey: 'tour_r1_title',
    titleFallback: 'Expenses & Income',
    shortTitleKey: 'tour_r1_short',
    shortTitleFallback: 'Expenses & Income',
    descKey: 'tour_r1_desc',
    descFallback:
      'Add, edit, delete, search, and filter expenses or income by category, type, or date across Food, Travel, Rent, Shopping, Bills, Other, and Income.',
    actionKey: 'tour_r1_action',
    actionFallback: 'Try filtering by category, type, or date range.',
    expectKey: 'tour_r1_expect',
    expectFallback: 'Totals and visible bulk selection update instantly.',
  },
  {
    id: 'req_2_subscriptions',
    section: 'core',
    code: '2',
    page: 'subscriptions',
    target: 'subs-summary',
    targetKind: 'content',
    titleKey: 'tour_r2_title',
    titleFallback: 'Subscription Tracker & Renewal Alerts',
    shortTitleKey: 'tour_r2_short',
    shortTitleFallback: 'Subscriptions & Renewal Alerts',
    descKey: 'tour_r2_desc',
    descFallback:
      'Track monthly and yearly plans with name, amount, billing cycle, category, next renewal, and Active/Paused state—plus monthly burn, normalized yearly cost, 7-day upcoming, and overdue alerts.',
    actionKey: 'tour_r2_action',
    actionFallback: 'Compare Active burn, yearly total, due-today, and overdue cards.',
    expectKey: 'tour_r2_expect',
    expectFallback: 'Counts always stay synced with the reminder groups below.',
  },
  {
    id: 'req_3_budgets',
    section: 'core',
    code: '3',
    page: 'budgets',
    target: 'budgets-overall',
    targetKind: 'content',
    titleKey: 'tour_r3_title',
    titleFallback: 'Budgets, Alerts & Safe-to-Spend',
    shortTitleKey: 'tour_r3_short',
    shortTitleFallback: 'Budgets, Alerts & Safe-to-Spend',
    descKey: 'tour_r3_desc',
    descFallback:
      'Set overall and category limits. SpendWise uses exact integer paise so Warning triggers at 80% and Exceeded at 100%, alongside standard daily Safe-to-Spend.',
    actionKey: 'tour_r3_action',
    actionFallback: 'Inspect the overall utilization arc and category progress bars.',
    expectKey: 'tour_r3_expect',
    expectFallback: 'Exact boundaries eliminate rounded false alarms.',
  },
  {
    id: 'req_4_carryover',
    section: 'core',
    code: '4',
    page: 'budgets',
    target: 'budgets-carryover',
    targetKind: 'content',
    titleKey: 'tour_r4_title',
    titleFallback: 'Carry-Over & Auto-Recalculation',
    shortTitleKey: 'tour_r4_short',
    shortTitleFallback: 'Carry-Over & Recalculation',
    descKey: 'tour_r4_desc',
    descFallback:
      'Positive surpluses and negative deficits roll forward continuously across months, year boundaries, and leap years. Editing past entries recalculates later months automatically.',
    actionKey: 'tour_r4_action',
    actionFallback: 'Review opening carry-over and closing balance across months.',
    expectKey: 'tour_r4_expect',
    expectFallback: 'Future month budgets stay accurate with zero manual math.',
  },
  {
    id: 'req_5_forecast',
    section: 'core',
    code: '5',
    page: 'overview',
    target: 'forecast-card',
    targetKind: 'content',
    titleKey: 'tour_r5_title',
    titleFallback: 'Month-End Forecast',
    shortTitleKey: 'tour_r5_short',
    shortTitleFallback: 'Month-End Forecast',
    descKey: 'tour_r5_desc',
    descFallback:
      'Projects your likely end-of-month total without double counting recurring bills or subscriptions.',
    formula:
      '(Non-recurring spending so far ÷ Current day of month) × Total days in month + Recurring expenses and subscriptions for that month',
    actionKey: 'tour_r5_action',
    actionFallback: 'Compare projected spend against your monthly budget surplus or deficit.',
    expectKey: 'tour_r5_expect',
    expectFallback: 'Spots overspending risk early in the month.',
  },
  {
    id: 'req_6_analytics',
    section: 'core',
    code: '6',
    page: 'analytics',
    target: 'analytics-insights',
    targetKind: 'content',
    titleKey: 'tour_r6_title',
    titleFallback: 'Smart Insights & Analytics Dashboard',
    shortTitleKey: 'tour_r6_short',
    shortTitleFallback: 'Analytics & Smart Insights',
    descKey: 'tour_r6_desc',
    descFallback:
      'Visualizes category breakdown, monthly income vs expense trends, top categories, and calculated quick insights such as category spending changes.',
    actionKey: 'tour_r6_action',
    actionFallback: 'Review the charts, top categories, and computed insight cards.',
    expectKey: 'tour_r6_expect',
    expectFallback: 'Every insight is computed directly from your live ledger.',
  },
  {
    id: 'req_7_csv',
    section: 'core',
    code: '7',
    page: 'transactions',
    target: 'transactions-csv',
    targetKind: 'content',
    titleKey: 'tour_r7_title',
    titleFallback: 'CSV Import & Export',
    shortTitleKey: 'tour_r7_short',
    shortTitleFallback: 'CSV Import & Export',
    descKey: 'tour_r7_desc',
    descFallback:
      'Export transactions and subscriptions cleanly. Imports support date, type, category, amount, and note (YYYY-MM-DD, expense/income, positive amounts) with a valid, invalid, and duplicate summary.',
    actionKey: 'tour_r7_action',
    actionFallback: 'Open Import CSV to preview validation and duplicate checks.',
    expectKey: 'tour_r7_expect',
    expectFallback: 'Malformed rows are skipped cleanly with one-click undo.',
    interactiveAction: 'openCsv',
  },
  {
    id: 'req_8_demo_ready',
    section: 'core',
    code: '8',
    page: 'settings',
    target: 'settings-demo-controls',
    targetKind: 'content',
    titleKey: 'tour_r8_title',
    titleFallback: 'Usable, Demo-Ready Product',
    shortTitleKey: 'tour_r8_short',
    shortTitleFallback: 'Persistence, Demo & Date Sim',
    descKey: 'tour_r8_desc',
    descFallback:
      'Local persistence across refreshes, Load Demo Data, Clear All Data with confirmation, Simulated Date with Reset to real date, and strict Personal/Demo isolation.',
    actionKey: 'tour_r8_action',
    actionFallback: 'Review Date Simulation and isolated Demo controls here.',
    expectKey: 'tour_r8_expect',
    expectFallback: 'Clearing Demo Data never touches Personal records.',
  },

  // PART B — ADDITIONAL SPENDWISE INNOVATIONS
  {
    id: 'inn_a_simulator',
    section: 'innovation',
    code: 'A',
    page: 'overview',
    target: 'afford-btn',
    targetKind: 'content',
    titleKey: 'tour_iA_title',
    titleFallback: 'What-If Purchase Simulator',
    shortTitleKey: 'tour_iA_short',
    shortTitleFallback: 'What-If Purchase Simulator',
    descKey: 'tour_iA_desc',
    descFallback:
      'Test a purchase before buying to see comfortable, caution, or over-budget verdicts and daily Safe-to-Spend impact—without modifying any saved records.',
    actionKey: 'tour_iA_action',
    actionFallback: 'Use "Can I Afford It?" anytime from the hero panel or sidebar.',
    expectKey: 'tour_iA_expect',
    expectFallback: 'Your ledger remains unchanged unless you choose to record it.',
    // NOTE: Intentionally NO interactiveAction — never show "Try this feature now" on this step.
  },
  {
    id: 'inn_b_smart_sts',
    section: 'innovation',
    code: 'B',
    page: 'overview',
    target: 'safe-to-spend',
    targetKind: 'content',
    titleKey: 'tour_iB_title',
    titleFallback: 'Smart Safe-to-Spend',
    shortTitleKey: 'tour_iB_short',
    shortTitleFallback: 'Smart Safe-to-Spend',
    descKey: 'tour_iB_desc',
    descFallback:
      'Improves on standard Safe-to-Spend by automatically reserving unpaid subscriptions, overdue bills, recurring expenses, and monthly savings goal reserves before dividing by remaining days.',
    actionKey: 'tour_iB_action',
    actionFallback: 'Compare Smart Safe-to-Spend against Standard daily allowance.',
    expectKey: 'tour_iB_expect',
    expectFallback: 'Shows cash you can genuinely spend today without shortfalls.',
  },
  {
    id: 'inn_c_sub_savings',
    section: 'innovation',
    code: 'C',
    page: 'subscriptions',
    target: 'subs-savings-analyzer',
    targetKind: 'content',
    titleKey: 'tour_iC_title',
    titleFallback: 'Subscription Savings Analyzer',
    shortTitleKey: 'tour_iC_short',
    shortTitleFallback: 'Subscription Savings Analyzer',
    descKey: 'tour_iC_desc',
    descFallback:
      'Check boxes next to active plans to separate normalized monthly savings from actual unpaid cash avoided for the rest of this month and the next 12 months.',
    actionKey: 'tour_iC_action',
    actionFallback: 'Select any active subscription checkbox to preview impact.',
    expectKey: 'tour_iC_expect',
    expectFallback: 'Distinguishes already-paid bills from real future cash saved.',
  },
  {
    id: 'inn_d_goals',
    section: 'innovation',
    code: 'D',
    page: 'goals',
    target: 'goals-section',
    targetKind: 'content',
    titleKey: 'tour_iD_title',
    titleFallback: 'Savings Goals',
    shortTitleKey: 'tour_iD_short',
    shortTitleFallback: 'Savings Goals',
    descKey: 'tour_iD_desc',
    descFallback:
      'Set target amounts, deadlines, and optional monthly reserves that integrate cleanly with Smart Safe-to-Spend while tracking progress rings and milestones.',
    actionKey: 'tour_iD_action',
    actionFallback: 'Review saved totals, target amounts, and completed milestones.',
    expectKey: 'tour_iD_expect',
    expectFallback: 'Adding a monthly reserve protects your goal before daily spending.',
  },
  {
    id: 'inn_e_calendar',
    section: 'innovation',
    code: 'E',
    page: 'calendar',
    target: 'calendar-section',
    targetKind: 'content',
    titleKey: 'tour_iE_title',
    titleFallback: 'Financial Calendar',
    shortTitleKey: 'tour_iE_short',
    shortTitleFallback: 'Financial Calendar',
    descKey: 'tour_iE_desc',
    descFallback:
      'See daily spending, income, subscription renewals, overdue bills, trial expiries, and planned purchases mapped onto a unified monthly grid.',
    actionKey: 'tour_iE_action',
    actionFallback: 'Select any date cell to inspect or act on items due that day.',
    expectKey: 'tour_iE_expect',
    expectFallback: 'Cross-month rolling reminders stay visible without shifting dates.',
  },
  {
    id: 'inn_f_quick_entry',
    section: 'innovation',
    code: 'F',
    page: 'overview',
    target: 'add-tx-btn',
    targetKind: 'content',
    titleKey: 'tour_iF_title',
    titleFallback: 'Quick Transaction Entry',
    shortTitleKey: 'tour_iF_short',
    shortTitleFallback: 'Quick Entry (NLP & Voice)',
    descKey: 'tour_iF_desc',
    descFallback:
      'Type natural phrases like "Coffee 180 today" or use voice-assisted entry where your browser supports it, with complete manual controls as a reliable fallback.',
    actionKey: 'tour_iF_action',
    actionFallback: 'Open Add Transaction to try quick entry or manual fields.',
    expectKey: 'tour_iF_expect',
    expectFallback: 'Parses amount, category, and date live before you confirm saving.',
    interactiveAction: 'openAddTx',
  },

  // PART C — CUSTOMIZATION, ACCESSIBILITY & PRIVACY (split into crisp individual targets)
  {
    id: 'inn_g_appearance',
    section: 'customization',
    code: 'G1',
    page: 'settings',
    target: 'settings-theme',
    targetKind: 'content',
    titleKey: 'tour_s_theme_title',
    titleFallback: 'Appearance & Theme',
    shortTitleKey: 'tour_s_theme_short',
    shortTitleFallback: 'Appearance & Theme',
    descKey: 'tour_s_theme_desc',
    descFallback:
      'Switch cleanly between Light, Dark, and System themes while preserving contrast and Amethyst accents across every view.',
    actionKey: 'tour_s_theme_action',
    actionFallback: 'Choose Light, Dark, or System anytime from this control.',
    expectKey: 'tour_s_theme_expect',
    expectFallback: 'Every card, chart, and navigation surface adapts immediately.',
  },
  {
    id: 'inn_g_glass_custom',
    section: 'customization',
    code: 'G2',
    page: 'settings',
    target: 'settings-glass-custom',
    targetKind: 'content',
    titleKey: 'tour_s_glass_title',
    titleFallback: 'Liquid Glass Customization',
    shortTitleKey: 'tour_s_glass_short',
    shortTitleFallback: 'Liquid Glass Customization',
    descKey: 'tour_s_glass_desc',
    descFallback:
      'Fine-tune presets, transparency, optical diffusion, reflection, refraction, depth, magnification, and Glass Optics quality with a live preview.',
    actionKey: 'tour_s_glass_action',
    actionFallback: 'Compare Frosted, Balanced, Crystal, or drag the live preview.',
    expectKey: 'tour_s_glass_expect',
    expectFallback: 'Changes apply instantly and remain overridden cleanly under solid accessibility modes.',
  },
  {
    id: 'inn_g_language',
    section: 'customization',
    code: 'G3',
    page: 'settings',
    target: 'settings-language',
    targetKind: 'content',
    titleKey: 'tour_s_lang_title',
    titleFallback: 'Multilingual Interface',
    shortTitleKey: 'tour_s_lang_short',
    shortTitleFallback: 'Languages (EN / HI / GU)',
    descKey: 'tour_s_lang_desc',
    descFallback:
      'Switch between English, हिन्दी (Hindi), and ગુજરાતી (Gujarati) with localized numbers, labels, and navigation throughout SpendWise.',
    actionKey: 'tour_s_lang_action',
    actionFallback: 'Pick your preferred language directly in this panel.',
    expectKey: 'tour_s_lang_expect',
    expectFallback: 'Layout and navigation adapt cleanly without losing your place.',
  },
  {
    id: 'inn_g_accessibility',
    section: 'customization',
    code: 'G4',
    page: 'settings',
    target: 'settings-accessibility',
    targetKind: 'content',
    titleKey: 'tour_s_a11y_title',
    titleFallback: 'Accessibility Controls',
    shortTitleKey: 'tour_s_a11y_short',
    shortTitleFallback: 'Accessibility Controls',
    descKey: 'tour_s_a11y_desc',
    descFallback:
      'Enable Reduced Motion, Reduced Transparency, High Contrast, Lightweight Effects, and larger text sizes to match your comfort and device.',
    actionKey: 'tour_s_a11y_action',
    actionFallback: 'Toggle any accessibility aid to simplify surfaces and motion.',
    expectKey: 'tour_s_a11y_expect',
    expectFallback: 'Your saved visual preferences stay preserved underneath.',
  },
  {
    id: 'inn_h_privacy',
    section: 'customization',
    code: 'H',
    page: 'overview',
    target: 'privacy-btn',
    targetKind: 'header',
    titleKey: 'tour_iH_title',
    titleFallback: 'Privacy Mode',
    shortTitleKey: 'tour_iH_short',
    shortTitleFallback: 'Privacy Mode & Privacy by Default',
    descKey: 'tour_iH_desc',
    descFallback:
      'Privacy by Default keeps monetary amounts masked until you reveal them. One tap (or pressing P) toggles masking across cards, tables, arcs, and chart tooltips.',
    actionKey: 'tour_iH_action',
    actionFallback: 'Toggle the eye icon in the top bar anytime.',
    expectKey: 'tour_iH_expect',
    expectFallback: 'Figures stay masked without altering calculations or exports.',
  },

  // PART D — PRODUCT DIFFERENTIATOR: ADAPTIVE LIQUID GLASS NAVIGATION SHOWCASE
  {
    id: 'inn_i_glass',
    section: 'differentiator',
    code: 'I',
    page: 'overview',
    target: 'nav-capsule',
    targetKind: 'navigation',
    adaptiveGlassTarget: true,
    titleKey: 'tour_iI_title',
    titleFallback: 'Adaptive Liquid Glass Navigation',
    shortTitleKey: 'tour_iI_short',
    shortTitleFallback: 'Adaptive Liquid Glass Navigation',
    descKey: 'tour_iI_desc',
    descFallback:
      'Watch the Amethyst optical lens glide across your live navigation bar—combining smooth motion, edge refraction, subtle magnification, and theme-aware glass depth without changing your active page.',
    actionKey: 'tour_iI_action',
    actionFallback: 'Drag across destinations anytime or replay the motion preview here.',
    expectKey: 'tour_iI_expect',
    expectFallback:
      'Automatically simplifies for Reduced Motion, High Contrast, Reduced Transparency, and Lightweight mode.',
  },
];

const CORE_STEPS = TOUR_STEPS.filter((s) => s.section === 'core');
const INNOVATION_STEPS = TOUR_STEPS.filter((s) => s.section === 'innovation');
const CUSTOMIZATION_STEPS = TOUR_STEPS.filter((s) => s.section === 'customization');
const DIFF_STEPS = TOUR_STEPS.filter((s) => s.section === 'differentiator');

const SETTINGS_SUBSTEP_IDS = new Set([
  'inn_g_appearance',
  'inn_g_glass_custom',
  'inn_g_language',
  'inn_g_accessibility',
]);

const MOBILE_NAV_IDS: PageId[] = ['overview', 'transactions', 'budgets', 'analytics', 'settings'];
const SIDEBAR_NAV_IDS: PageId[] = [
  'overview',
  'transactions',
  'budgets',
  'subscriptions',
  'analytics',
  'calendar',
  'goals',
  'settings',
];

function readViewport(): TourViewport {
  if (typeof window === 'undefined') return { width: 1280, height: 800, offsetTop: 0, offsetLeft: 0 };
  const vv = window.visualViewport;
  return {
    width: Math.round(vv?.width ?? window.innerWidth),
    height: Math.round(vv?.height ?? window.innerHeight),
    offsetTop: Math.round(vv?.offsetTop ?? 0),
    offsetLeft: Math.round(vv?.offsetLeft ?? 0),
  };
}

function readChromeBounds(viewport: TourViewport): TourChromeBounds {
  if (typeof document === 'undefined') {
    return { headerBottom: 0, mainLeft: 0, mobileNavTop: viewport.height };
  }
  const headerEl = document.querySelector<HTMLElement>('header');
  const mainEl = document.querySelector<HTMLElement>('main');
  const capsuleEl = document.querySelector<HTMLElement>('[data-tour="nav-capsule"]');
  const vpBottom = (viewport.offsetTop ?? 0) + viewport.height;
  const headerBottom = headerEl ? Math.max(0, headerEl.getBoundingClientRect().bottom) : 0;
  const mainLeft = mainEl ? Math.max(0, mainEl.getBoundingClientRect().left) : 0;
  let mobileNavTop = vpBottom;
  if (viewport.width < 768 && capsuleEl) {
    const r = capsuleEl.getBoundingClientRect();
    if (r.height > 0 && r.width > 0) mobileNavTop = Math.min(vpBottom, r.top);
  }
  return { headerBottom, mainLeft, mobileNavTop };
}

function pickTargetElement(targetId: string, viewport: TourViewport): HTMLElement | null {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${targetId}"]`));
  if (nodes.length === 0) return null;
  const candidates: TourElementCandidate<HTMLElement>[] = nodes.map((el) => {
    const cs = window.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      ref: el,
      rect: { top: r.top, left: r.left, width: r.width, height: r.height },
      display: cs.display,
      visibility: cs.visibility,
      opacity: Number.parseFloat(cs.opacity || '1'),
    };
  });
  return resolveVisibleTourTarget(candidates, viewport)?.ref ?? null;
}

export function GuidedTour() {
  const {
    tourOpen,
    tourStep,
    setTourStep,
    exploredTourIds,
    markTourStepExplored,
    resetTourExplored,
    exitGuidedTour,
    activePage,
    setActivePage,
    openAddTransaction,
    setCsvModalOpen,
    isDemoMode,
    exitDemoMode,
    preferences,
    effectiveReducedMotion,
    t,
  } = useApp();

  const [viewport, setViewport] = useState<TourViewport>(() => readViewport());
  const [chromeBounds, setChromeBounds] = useState<TourChromeBounds>({
    headerBottom: 0,
    mainLeft: 0,
    mobileNavTop: 9999,
  });
  const [rawTargetRect, setRawTargetRect] = useState<TourRect | null>(null);
  const [targetUnavailable, setTargetUnavailable] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [measuredCardSize, setMeasuredCardSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [cardVisible, setCardVisible] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const runIdRef = useRef(0);
  const previewTimersRef = useRef<number[]>([]);
  const previewPlayedStepRef = useRef<string | null>(null);

  const band = getTourViewportBand(viewport.width);
  const isMobile = band === 'mobile';
  const isComplete = tourStep >= TOUR_STEPS.length;
  const clampedStepIdx = Math.max(0, Math.min(tourStep, TOUR_STEPS.length - 1));
  const currentStep = !isComplete ? TOUR_STEPS[clampedStepIdx] : null;
  const isGlassStep = Boolean(currentStep?.adaptiveGlassTarget);

  const resolvedTargetId = useMemo(() => {
    if (!currentStep) return '';
    return currentStep.adaptiveGlassTarget ? getLiquidGlassTargetForBand(band) : currentStep.target;
  }, [currentStep, band]);

  const staticPreviewMode =
    effectiveReducedMotion ||
    preferences.highContrast ||
    preferences.reducedTransparency ||
    preferences.lightweightEffects;

  const exploredSet = useMemo(() => new Set(exploredTourIds), [exploredTourIds]);

  // Cancel any active non-destructive Liquid Glass optical preview immediately
  const cancelGlassPreview = useCallback((resetToActive = true) => {
    for (const id of previewTimersRef.current) {
      window.clearTimeout(id);
    }
    previewTimersRef.current = [];
    setPreviewPlaying(false);
    if (resetToActive && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sw:lens-preview', { detail: { id: null } }));
      window.dispatchEvent(new CustomEvent('sw:capsule-state', { detail: { action: 'expand' } }));
    }
  }, []);

  // Controlled non-destructive 10-step adaptive demonstration:
  // Mobile executes the full capsule glide → elastic recovery → liquid bubble contraction → pause → expand → restore sequence.
  // Tablet/Desktop glide the optical lens smoothly across visible rail/sidebar destinations without changing pages.
  const startGlassPreview = useCallback(() => {
    if (staticPreviewMode || !tourOpen || !isGlassStep) return;
    cancelGlassPreview(false);
    const axis = getLiquidGlassPreviewAxis(band);
    const pool = band === 'mobile' ? MOBILE_NAV_IDS : SIDEBAR_NAV_IDS.slice(0, 5);
    const activeDest = pool.includes(activePage) ? activePage : pool[0];

    setPreviewPlaying(true);

    if (band === 'mobile') {
      const schedule = (fn: () => void, ms: number) => {
        const timer = window.setTimeout(fn, ms);
        previewTimersRef.current.push(timer);
      };
      // 1. Ensure normal expanded capsule state before beginning motion
      window.dispatchEvent(new CustomEvent('sw:capsule-state', { detail: { action: 'expand' } }));
      // 2. Lift/expand lens & glide to Activity (transactions)
      schedule(() => {
        window.dispatchEvent(
          new CustomEvent('sw:lens-preview', { detail: { id: 'transactions', axis } })
        );
      }, 220);
      // 3. Glide smoothly to Budgets
      schedule(() => {
        window.dispatchEvent(
          new CustomEvent('sw:lens-preview', { detail: { id: 'budgets', axis } })
        );
      }, 860);
      // 4. Glide smoothly to Analytics
      schedule(() => {
        window.dispatchEvent(
          new CustomEvent('sw:lens-preview', { detail: { id: 'analytics', axis } })
        );
      }, 1500);
      // 5. Elastic recovery glide back to the active destination
      schedule(() => {
        window.dispatchEvent(
          new CustomEvent('sw:lens-preview', { detail: { id: activeDest, axis } })
        );
      }, 2160);
      // 6. Contract entire capsule into compact liquid bubble & pause to show curvature/reflection
      schedule(() => {
        window.dispatchEvent(new CustomEvent('sw:capsule-state', { detail: { action: 'contract' } }));
      }, 2880);
      // 7. Expand capsule naturally back to full height with labels restored
      schedule(() => {
        window.dispatchEvent(new CustomEvent('sw:capsule-state', { detail: { action: 'expand' } }));
      }, 4180);
      // 8. Restore original selection cleanly & mark preview complete
      schedule(() => {
        window.dispatchEvent(new CustomEvent('sw:lens-preview', { detail: { id: null, axis } }));
        setPreviewPlaying(false);
      }, 4760);
      return;
    }

    const sequence = buildLiquidGlassPreviewSequence(activeDest, pool, 3);
    if (sequence.length === 0) {
      setPreviewPlaying(false);
      return;
    }

    let delayMs = 140;
    const hopInterval = 620;

    sequence.forEach((destId, idx) => {
      const timer = window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('sw:lens-preview', {
            detail: { id: destId, axis },
          })
        );
        if (idx === sequence.length - 1) {
          const endTimer = window.setTimeout(() => {
            setPreviewPlaying(false);
          }, 520);
          previewTimersRef.current.push(endTimer);
        }
      }, delayMs);
      previewTimersRef.current.push(timer);
      delayMs += hopInterval;
    });
  }, [activePage, band, cancelGlassPreview, isGlassStep, staticPreviewMode, tourOpen]);

  // Lock mobile scroll-responsive capsule resizing whenever the guided tour is active
  useEffect(() => {
    if (!tourOpen) return;
    window.dispatchEvent(new CustomEvent('sw:capsule-state', { detail: { action: 'lock' } }));
    window.dispatchEvent(new CustomEvent('sw:capsule-state', { detail: { action: 'expand' } }));
    return () => {
      window.dispatchEvent(new CustomEvent('sw:capsule-state', { detail: { action: 'unlock' } }));
      window.dispatchEvent(new CustomEvent('sw:capsule-state', { detail: { action: 'expand' } }));
    };
  }, [tourOpen]);

  // Lock desktop sidebar expanded during the Liquid Glass showcase (never mutates persisted user pref)
  useEffect(() => {
    if (!tourOpen || !isGlassStep || band !== 'desktop') {
      window.dispatchEvent(new CustomEvent('sw:tour-lock-sidebar', { detail: { locked: false } }));
      return;
    }
    window.dispatchEvent(new CustomEvent('sw:tour-lock-sidebar', { detail: { locked: true } }));
    return () => {
      window.dispatchEvent(new CustomEvent('sw:tour-lock-sidebar', { detail: { locked: false } }));
    };
  }, [tourOpen, isGlassStep, band]);

  // Reset preview tracking when leaving glass step or closing tour
  useEffect(() => {
    if (!tourOpen || !isGlassStep) {
      previewPlayedStepRef.current = null;
      cancelGlassPreview(true);
    }
  }, [tourOpen, isGlassStep, cancelGlassPreview]);

  // Immediately cancel optical preview if user touches/clicks/presses any key or switches tab
  useEffect(() => {
    if (!previewPlaying) return;
    const stopNow = () => cancelGlassPreview(true);
    window.addEventListener('pointerdown', stopNow, { passive: true, capture: true });
    window.addEventListener('keydown', stopNow, { capture: true });
    document.addEventListener('visibilitychange', stopNow);
    return () => {
      window.removeEventListener('pointerdown', stopNow, { capture: true });
      window.removeEventListener('keydown', stopNow, { capture: true });
      document.removeEventListener('visibilitychange', stopNow);
    };
  }, [previewPlaying, cancelGlassPreview]);

  // Track visualViewport & window resizing + orientation changes
  useEffect(() => {
    const syncViewport = () => setViewport(readViewport());
    window.addEventListener('resize', syncViewport, { passive: true });
    window.addEventListener('orientationchange', syncViewport, { passive: true });
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewport, { passive: true });
    vv?.addEventListener('scroll', syncViewport, { passive: true });
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      vv?.removeEventListener('resize', syncViewport);
      vv?.removeEventListener('scroll', syncViewport);
    };
  }, []);

  // Measure actual rendered explanation panel dimensions continuously so 4-sided placement uses real geometry
  useLayoutEffect(() => {
    if (!tourOpen) return;
    const el = cardRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setMeasuredCardSize((prev) =>
          Math.abs(prev.w - r.width) < 1 && Math.abs(prev.h - r.height) < 1
            ? prev
            : { w: r.width, h: r.height }
        );
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [tourOpen, tourStep, isComplete, band, targetUnavailable, previewPlaying]);

  // Gentle enter transition whenever step changes
  useEffect(() => {
    if (!tourOpen) {
      setCardVisible(false);
      return;
    }
    if (effectiveReducedMotion) {
      setCardVisible(true);
      return;
    }
    setCardVisible(false);
    const raf = window.requestAnimationFrame(() => setCardVisible(true));
    return () => window.cancelAnimationFrame(raf);
  }, [tourOpen, tourStep, effectiveReducedMotion]);

  // Sync active page whenever step changes
  useEffect(() => {
    if (!tourOpen || !currentStep) return;
    if (activePage !== currentStep.page) {
      setActivePage(currentStep.page);
    }
  }, [tourOpen, currentStep, activePage, setActivePage]);

  // Temporary scroll padding while tour is open so scrolled content clears top header / mobile dock
  useEffect(() => {
    if (!tourOpen) return;
    const html = document.documentElement;
    const prevTop = html.style.scrollPaddingTop;
    const prevBottom = html.style.scrollPaddingBottom;
    html.style.scrollPaddingTop = '96px';
    html.style.scrollPaddingBottom = isMobile ? '340px' : '48px';
    return () => {
      html.style.scrollPaddingTop = prevTop;
      html.style.scrollPaddingBottom = prevBottom;
    };
  }, [tourOpen, isMobile]);

  // Cancellable Focus Engine: resolves visible target, scrolls smoothly into unobstructed viewport,
  // monitors geometry with ResizeObserver & rAF, and only marks explored once visibly confirmed.
  useLayoutEffect(() => {
    if (!tourOpen || !currentStep || !resolvedTargetId) {
      setRawTargetRect(null);
      setTargetUnavailable(false);
      return;
    }

    const myRunId = ++runIdRef.current;
    const isStale = () => runIdRef.current !== myRunId;

    setTargetUnavailable(false);
    setRawTargetRect(null);

    let rafId = 0;
    let scrolledOnce = false;
    let markedExplored = false;
    let ro: ResizeObserver | null = null;
    let observedTarget: HTMLElement | null = null;
    let previewKickTimer: number | null = null;

    const confirmAndUpdate = (allowMarkExplored: boolean): boolean => {
      if (isStale()) return false;
      const vp = readViewport();
      const chrome = readChromeBounds(vp);
      setChromeBounds(chrome);

      const el = pickTargetElement(resolvedTargetId, vp);
      if (!el) {
        setRawTargetRect(null);
        return false;
      }

      if (observedTarget !== el && ro) {
        if (observedTarget) ro.unobserve(observedTarget);
        observedTarget = el;
        ro.observe(el);
      }

      const r = el.getBoundingClientRect();
      const rect: TourRect = { top: r.top, left: r.left, width: r.width, height: r.height };
      setRawTargetRect(rect);

      if (
        allowMarkExplored &&
        !markedExplored &&
        isRectMostlyVisibleInViewport(rect, vp, chrome, currentStep.targetKind)
      ) {
        markedExplored = true;
        setTargetUnavailable(false);
        markTourStepExplored(currentStep.id);
        if (SETTINGS_SUBSTEP_IDS.has(currentStep.id)) {
          // Maintain backward-compatibility with existing exploredTourIds summary consumers
          markTourStepExplored('inn_g_personalization');
        }
        // Automatically launch a single non-destructive preview glide once the nav chrome is focused
        if (
          currentStep.adaptiveGlassTarget &&
          !staticPreviewMode &&
          previewPlayedStepRef.current !== `${currentStep.id}:${band}`
        ) {
          previewPlayedStepRef.current = `${currentStep.id}:${band}`;
          previewKickTimer = window.setTimeout(() => {
            if (!isStale()) startGlassPreview();
          }, 320);
        }
      }
      return true;
    };

    const tryScrollTarget = () => {
      if (isStale() || scrolledOnce) return;
      const vp = readViewport();
      const el = pickTargetElement(resolvedTargetId, vp);
      if (!el) return;
      scrolledOnce = true;
      const chrome = readChromeBounds(vp);
      const safeH = Math.max(
        180,
        (vp.width < 768 ? chrome.mobileNavTop : vp.height) - chrome.headerBottom
      );
      const block = getTourScrollBlock(el.getBoundingClientRect().height, safeH, currentStep.targetKind);
      if (block) {
        try {
          el.scrollIntoView({
            block,
            behavior: effectiveReducedMotion ? 'auto' : 'smooth',
          });
        } catch {
          // ignore
        }
      }
    };

    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (!isStale()) confirmAndUpdate(true);
      });
      const mainEl = document.querySelector<HTMLElement>('main');
      if (mainEl) ro.observe(mainEl);
    }

    const startTime = performance.now();
    const maxRetryMs = 1500;
    const trackWindowMs = effectiveReducedMotion ? 260 : 950;

    const tick = () => {
      if (isStale()) return;
      const elapsed = performance.now() - startTime;
      const found = confirmAndUpdate(true);
      if (found && !scrolledOnce) {
        tryScrollTarget();
      }
      if ((!found && elapsed < maxRetryMs) || (found && elapsed < trackWindowMs)) {
        rafId = window.requestAnimationFrame(tick);
      } else if (!found && elapsed >= maxRetryMs) {
        setTargetUnavailable(true);
      }
    };

  // Wait one frame only if target is not yet mounted; confirm immediately for fixed chrome / already-mounted targets
    const immediateFound = confirmAndUpdate(true);
    if (immediateFound && !scrolledOnce) {
      tryScrollTarget();
    }
    const t0 = window.setTimeout(() => {
      if (isStale()) return;
      if (!scrolledOnce) tryScrollTarget();
      rafId = window.requestAnimationFrame(tick);
    }, immediateFound ? 16 : 36);

    const onScrollOrTransition = () => {
      if (isStale()) return;
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        if (!isStale()) confirmAndUpdate(true);
      });
    };

    window.addEventListener('scroll', onScrollOrTransition, true);
    window.addEventListener('resize', onScrollOrTransition, { passive: true });
    window.addEventListener('orientationchange', onScrollOrTransition, { passive: true });
    window.addEventListener('transitionend', onScrollOrTransition, true);

    return () => {
      runIdRef.current++;
      window.clearTimeout(t0);
      if (previewKickTimer !== null) window.clearTimeout(previewKickTimer);
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('scroll', onScrollOrTransition, true);
      window.removeEventListener('resize', onScrollOrTransition);
      window.removeEventListener('orientationchange', onScrollOrTransition);
      window.removeEventListener('transitionend', onScrollOrTransition, true);
    };
  }, [
    tourOpen,
    currentStep,
    resolvedTargetId,
    activePage,
    band,
    effectiveReducedMotion,
    staticPreviewMode,
    markTourStepExplored,
    startGlassPreview,
  ]);

  // Focus card when stepping
  useEffect(() => {
    if (tourOpen) {
      window.requestAnimationFrame(() => {
        cardRef.current?.focus({ preventScroll: true });
      });
    }
  }, [tourOpen, tourStep]);

  // Keyboard navigation (respecting inputs)
  useEffect(() => {
    if (!tourOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelGlassPreview(true);
        exitGuidedTour();
      } else if (e.key === 'ArrowRight' && !isComplete) {
        e.preventDefault();
        cancelGlassPreview(true);
        setTourStep(Math.min(TOUR_STEPS.length, tourStep + 1));
      } else if (e.key === 'ArrowLeft' && tourStep > 0) {
        e.preventDefault();
        cancelGlassPreview(true);
        setTourStep(Math.max(0, tourStep - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [tourOpen, tourStep, isComplete, setTourStep, exitGuidedTour, cancelGlassPreview]);

  if (!tourOpen) return null;

  const runInteractiveAction = () => {
    if (!currentStep?.interactiveAction) return;
    if (currentStep.interactiveAction === 'openAddTx') openAddTransaction({ type: 'expense' });
    else if (currentStep.interactiveAction === 'openCsv') setCsvModalOpen(true);
  };

  const progressPct = isComplete ? 100 : Math.round(((clampedStepIdx + 1) / TOUR_STEPS.length) * 100);
  const coreExploredCount = CORE_STEPS.filter((s) => exploredSet.has(s.id)).length;

  const clampedSpotlight = currentStep
    ? computeSpotlightRect(rawTargetRect, viewport, chromeBounds, currentStep.targetKind, 6)
    : null;

  const isPillSpotlight = currentStep?.adaptiveGlassTarget && band === 'mobile';

  // Compute responsive placement strictly from measured geometry & unobstructed spotlight bounds
  const placement = !isComplete && currentStep
    ? chooseTourCardPlacement({
        band,
        viewport,
        chrome: chromeBounds,
        spotlight: clampedSpotlight,
        targetKind: currentStep.targetKind,
        measuredCardWidth: measuredCardSize.w,
        measuredCardHeight: measuredCardSize.h,
      })
    : null;

  const sectionLabel = currentStep
    ? currentStep.section === 'core'
      ? `${t('tour_part_a', 'Part A · Core Requirements')} (${currentStep.code}/8)`
      : currentStep.section === 'innovation'
      ? `${t('tour_part_b', 'Part B · SpendWise Innovations')} (${currentStep.code})`
      : currentStep.section === 'customization'
      ? `${t('tour_part_c', 'Customization & Accessibility')} (${currentStep.code})`
      : `${t('tour_part_d', 'Product Differentiators')} (${currentStep.code})`
    : '';

  const cardMotionClass = effectiveReducedMotion || isComplete
    ? effectiveReducedMotion
      ? ''
      : cardVisible
      ? 'opacity-100 scale-100 transition-[opacity,transform] duration-200 ease-out'
      : 'opacity-0 scale-[0.985] transition-[opacity,transform] duration-200 ease-out'
    : cardVisible
    ? 'opacity-100 translate-y-0 scale-100 transition-[opacity,transform] duration-200 ease-out'
    : 'opacity-0 translate-y-1.5 scale-[0.985] transition-[opacity,transform] duration-200 ease-out';

  const cardInnerContent = (
    <aside
        ref={cardRef}
        tabIndex={-1}
        role="dialog"
        aria-modal={isComplete ? 'true' : 'false'}
        aria-label={
          isComplete
            ? t('tour_complete_heading', "You've explored SpendWise.")
            : t('exploreSpendWise', 'Explore SpendWise')
        }
        data-testid={isComplete ? 'tour-completion-screen' : 'guided-tour-card'}
        data-tour-step-id={currentStep?.id || 'complete'}
        data-tour-band={band}
        data-tour-placement={placement?.side ?? 'modal'}
        style={
          isComplete
            ? undefined
            : placement
            ? {
                top: placement.top,
                left: placement.left,
                width: placement.width,
                maxHeight: placement.maxHeight,
              }
            : undefined
        }
        className={`${
          isComplete
            ? 'pointer-events-auto relative w-full max-w-[860px] max-h-[88dvh] flex flex-col'
            : 'fixed flex flex-col'
        } z-[75] sw-card !bg-white/[0.97] dark:!bg-[#1C1630]/[0.97] backdrop-blur-xl rounded-[24px] border border-[#7045D9]/30 dark:border-[#B99AFF]/30 ${
          isMobile ? 'p-3.5' : isComplete ? 'p-5' : 'p-5'
        } shadow-[0_24px_60px_rgba(36,22,61,0.28)] outline-none focus-visible:ring-2 focus-visible:ring-[#7045D9] ${cardMotionClass}`}
      >
        {isComplete ? (
          <div className="flex flex-col min-h-0 flex-1 gap-4">
            {/* Fixed Completion Header */}
            <div className="shrink-0 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <CheckCircle2 size={24} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#7045D9] dark:text-[#B99AFF]">
                    {t('tour_complete_badge', 'Showcase Complete')} · {coreExploredCount}/8{' '}
                    {t('tour_explored_label', 'Explored')}
                  </p>
                  <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight text-[#24163D] dark:text-[#F8F6FF]">
                    {t('tour_complete_heading', "You've explored SpendWise.")}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  cancelGlassPreview(true);
                  exitGuidedTour();
                }}
                aria-label={t('close', 'Close')}
                className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-xl text-[#5B4978] dark:text-[#C8BDE0] hover:bg-[#7045D9]/10 shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            {/* Scrollable Summary Content */}
            <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-4">
              <p className="text-xs sm:text-sm leading-relaxed text-[#5B4978] dark:text-[#D5CCE8]">
                {t(
                  'tour_complete_desc_v2',
                  'Review the 8 official core requirements and the additional innovations you explored. Everything remains live and editable inside your workspace.'
                )}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* 1. Core Requirements */}
                <div className="rounded-2xl bg-[#7045D9]/[0.05] dark:bg-white/[0.04] border border-[#7045D9]/15 dark:border-white/10 p-4 space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7045D9] dark:text-[#B99AFF]">
                    {t('tour_complete_req_heading', '8 Mandatory Requirements')}
                  </h3>
                  <ul className="space-y-1.5 text-xs">
                    {CORE_STEPS.map((step) => {
                      const seen = exploredSet.has(step.id);
                      return (
                        <li key={step.id} className="flex items-start justify-between gap-2 text-[#24163D] dark:text-[#F8F6FF]">
                          <span className="inline-flex items-start gap-2 min-w-0">
                            {seen ? (
                              <CheckCircle2 size={14} className="mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                            ) : (
                              <Circle size={14} className="mt-0.5 text-slate-400 shrink-0" aria-hidden="true" />
                            )}
                            <span className="font-medium leading-snug">
                              {step.code}. {t(step.shortTitleKey, step.shortTitleFallback)}
                            </span>
                          </span>
                          <span
                            className={`text-[10px] font-bold shrink-0 ${
                              seen ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#5B4978] dark:text-[#B8AED6]'
                            }`}
                          >
                            {seen ? t('tour_explored_label', 'Explored') : t('tour_unvisited_label', 'Unvisited')}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* 2. Innovative Features */}
                <div className="rounded-2xl bg-[#7045D9]/[0.05] dark:bg-white/[0.04] border border-[#7045D9]/15 dark:border-white/10 p-4 space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7045D9] dark:text-[#B99AFF] inline-flex items-center gap-1.5">
                    <Sparkles size={13} aria-hidden="true" />
                    <span>{t('tour_beyond_heading', 'Beyond the Requirements')}</span>
                  </h3>
                  <ul className="space-y-1.5 text-xs">
                    {INNOVATION_STEPS.map((step) => {
                      const seen = exploredSet.has(step.id);
                      return (
                        <li key={step.id} className="flex items-start justify-between gap-2 text-[#24163D] dark:text-[#F8F6FF]">
                          <span className="inline-flex items-start gap-2 min-w-0">
                            {seen ? (
                              <CheckCircle2 size={14} className="mt-0.5 text-[#7045D9] dark:text-[#B99AFF] shrink-0" aria-hidden="true" />
                            ) : (
                              <Circle size={14} className="mt-0.5 text-slate-400 shrink-0" aria-hidden="true" />
                            )}
                            <span className="font-medium leading-snug">
                              {step.code}. {t(step.shortTitleKey, step.shortTitleFallback)}
                            </span>
                          </span>
                          <span
                            className={`text-[10px] font-bold shrink-0 ${
                              seen ? 'text-[#7045D9] dark:text-[#D5C2FF]' : 'text-[#5B4978] dark:text-[#B8AED6]'
                            }`}
                          >
                            {seen ? t('tour_explored_label', 'Explored') : t('tour_unvisited_label', 'Unvisited')}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* 3. Customization & Accessibility */}
                <div className="rounded-2xl bg-[#7045D9]/[0.05] dark:bg-white/[0.04] border border-[#7045D9]/15 dark:border-white/10 p-4 space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7045D9] dark:text-[#B99AFF] inline-flex items-center gap-1.5">
                    <SlidersHorizontal size={13} aria-hidden="true" />
                    <span>{t('tour_complete_custom_heading', 'Customization & Accessibility')}</span>
                  </h3>
                  <ul className="space-y-1.5 text-xs">
                    {CUSTOMIZATION_STEPS.map((step) => {
                      const seen = exploredSet.has(step.id);
                      return (
                        <li key={step.id} className="flex items-start justify-between gap-2 text-[#24163D] dark:text-[#F8F6FF]">
                          <span className="inline-flex items-start gap-2 min-w-0">
                            {seen ? (
                              <CheckCircle2 size={14} className="mt-0.5 text-[#7045D9] dark:text-[#B99AFF] shrink-0" aria-hidden="true" />
                            ) : (
                              <Circle size={14} className="mt-0.5 text-slate-400 shrink-0" aria-hidden="true" />
                            )}
                            <span className="font-medium leading-snug">
                              {step.code}. {t(step.shortTitleKey, step.shortTitleFallback)}
                            </span>
                          </span>
                          <span
                            className={`text-[10px] font-bold shrink-0 ${
                              seen ? 'text-[#7045D9] dark:text-[#D5C2FF]' : 'text-[#5B4978] dark:text-[#B8AED6]'
                            }`}
                          >
                            {seen ? t('tour_explored_label', 'Explored') : t('tour_unvisited_label', 'Unvisited')}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* 4. Product Differentiators */}
                <div className="rounded-2xl bg-[#7045D9]/[0.05] dark:bg-white/[0.04] border border-[#7045D9]/15 dark:border-white/10 p-4 space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7045D9] dark:text-[#B99AFF] inline-flex items-center gap-1.5">
                    <Compass size={13} aria-hidden="true" />
                    <span>{t('tour_complete_diff_heading', 'Product Differentiators')}</span>
                  </h3>
                  <ul className="space-y-1.5 text-xs">
                    {DIFF_STEPS.map((step) => {
                      const seen = exploredSet.has(step.id);
                      return (
                        <li key={step.id} className="flex items-start justify-between gap-2 text-[#24163D] dark:text-[#F8F6FF]">
                          <span className="inline-flex items-start gap-2 min-w-0">
                            {seen ? (
                              <CheckCircle2 size={14} className="mt-0.5 text-[#7045D9] dark:text-[#B99AFF] shrink-0" aria-hidden="true" />
                            ) : (
                              <Circle size={14} className="mt-0.5 text-slate-400 shrink-0" aria-hidden="true" />
                            )}
                            <span className="font-medium leading-snug">
                              {step.code}. {t(step.shortTitleKey, step.shortTitleFallback)}
                            </span>
                          </span>
                          <span
                            className={`text-[10px] font-bold shrink-0 ${
                              seen ? 'text-[#7045D9] dark:text-[#D5C2FF]' : 'text-[#5B4978] dark:text-[#B8AED6]'
                            }`}
                          >
                            {seen ? t('tour_explored_label', 'Explored') : t('tour_unvisited_label', 'Unvisited')}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </div>

            {/* Pinned Completion Actions */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#24163D]/10 dark:border-white/10">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    cancelGlassPreview(true);
                    resetTourExplored();
                    setActivePage('overview');
                    setTourStep(0);
                  }}
                  className="sw-btn-ghost px-3.5 min-h-[42px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>{t('tour_restart', 'Restart Tour')}</span>
                </button>
                {isDemoMode && (
                  <button
                    type="button"
                    onClick={async () => {
                      cancelGlassPreview(true);
                      exitGuidedTour();
                      await exitDemoMode();
                      setActivePage('overview');
                    }}
                    className="sw-btn-ghost px-3.5 min-h-[42px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 text-amber-800 dark:text-amber-300"
                  >
                    <LogOut size={14} aria-hidden="true" />
                    <span>{t('exitDemo', 'Exit Demo')}</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                data-testid="tour-explore-spendwise-btn"
                onClick={() => {
                  cancelGlassPreview(true);
                  setActivePage('overview');
                  exitGuidedTour();
                }}
                className="sw-btn-primary px-6 min-h-[44px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Compass size={16} aria-hidden="true" />
                <span>{t('tour_explore_cta', 'Explore SpendWise')}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          currentStep && (
            <div className="flex flex-col min-h-0 flex-1">
              {/* Pinned Top Header: Section badge, step counter, Skip/Exit, progress bar */}
              <div className="shrink-0 space-y-2 pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 min-w-0 flex-wrap">
                    <span
                      data-testid="tour-section-badge"
                      className={`inline-flex items-center justify-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide shrink-0 ${
                        currentStep.section === 'core'
                          ? 'bg-[#7045D9] text-white'
                          : 'bg-[#7045D9]/15 dark:bg-[#B99AFF]/20 text-[#5A31BE] dark:text-[#E2D5FF]'
                      }`}
                    >
                      {sectionLabel}
                    </span>
                    <span className="text-[11px] font-semibold text-[#5B4978] dark:text-[#C8BDE0] tabular-nums shrink-0">
                      {clampedStepIdx + 1} / {TOUR_STEPS.length}
                    </span>
                    {exploredSet.has(currentStep.id) && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                        <CheckCircle2 size={11} aria-hidden="true" />
                        {t('tour_explored_label', 'Explored')}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      cancelGlassPreview(true);
                      exitGuidedTour();
                    }}
                    data-testid="tour-skip-btn"
                    className="inline-flex items-center gap-1 px-2 min-h-[30px] rounded-lg text-[11px] font-semibold text-[#5B4978] dark:text-[#C8BDE0] hover:bg-[#7045D9]/10 shrink-0"
                  >
                    <span>{t('tour_skip', 'Skip')}</span>
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>

                <div className="h-1.5 w-full rounded-full bg-[#24163D]/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r from-[#7045D9] to-[#B99AFF] ${
                      effectiveReducedMotion ? '' : 'transition-all duration-300 ease-out'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Scrollable Concise Explanation Body */}
              <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-0.5">
                <h2 className="text-sm sm:text-base font-extrabold text-[#24163D] dark:text-[#F8F6FF] leading-snug">
                  {t(currentStep.titleKey, currentStep.titleFallback)}
                </h2>
                <p className="text-xs leading-relaxed text-[#473761] dark:text-[#DDD4EE]">
                  {t(currentStep.descKey, currentStep.descFallback)}
                </p>

                {currentStep.formula && (
                  <p className="rounded-xl bg-[#7045D9]/[0.08] dark:bg-white/[0.07] px-3 py-2 text-[11px] font-mono leading-snug text-[#24163D] dark:text-[#F0EAFF]">
                    {currentStep.formula}
                  </p>
                )}

                {targetUnavailable && (
                  <div
                    data-testid="tour-target-unavailable"
                    className="flex items-start gap-2 rounded-xl bg-amber-500/12 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200"
                  >
                    <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      {t(
                        'tour_target_unavailable',
                        'This feature highlight is currently unavailable in the active view. You can continue safely to the next step.'
                      )}
                    </span>
                  </div>
                )}

                <div className="rounded-2xl bg-[#7045D9]/[0.07] dark:bg-white/[0.06] px-3.5 py-2.5 space-y-1 text-[11px]">
                  <div className="flex items-start gap-2 text-[#24163D] dark:text-[#F8F6FF]">
                    <span className="font-bold text-[#7045D9] dark:text-[#B99AFF] shrink-0">
                      {t('tour_try_label', 'Try:')}
                    </span>
                    <span>{t(currentStep.actionKey, currentStep.actionFallback)}</span>
                  </div>
                  <div className="flex items-start gap-2 text-[#5B4978] dark:text-[#C8BDE0]">
                    <span className="font-bold shrink-0">{t('tour_expect_label', 'Result:')}</span>
                    <span>{t(currentStep.expectKey, currentStep.expectFallback)}</span>
                  </div>
                </div>

                {isGlassStep && staticPreviewMode && (
                  <p
                    data-testid="tour-static-preview-note"
                    className="rounded-xl bg-[#7045D9]/[0.06] dark:bg-white/[0.05] px-3 py-2 text-[11px] text-[#5B4978] dark:text-[#D5CCE8]"
                  >
                    {t(
                      'tour_static_preview_note',
                      'Static preview shown because Reduced Motion, High Contrast, Reduced Transparency, or Lightweight mode is active.'
                    )}
                  </p>
                )}
              </div>

              {/* Permanently Pinned Footer: Optional Replay Motion / Try Now + Previous / Continue */}
              <div className="shrink-0 pt-2.5 mt-2 border-t border-[#24163D]/10 dark:border-white/10 space-y-2">
                {isGlassStep && !staticPreviewMode && (
                  <button
                    type="button"
                    data-testid="tour-replay-motion-btn"
                    onClick={startGlassPreview}
                    className="w-full sw-btn-ghost min-h-[38px] rounded-xl text-xs font-semibold text-[#7045D9] dark:text-[#D5C2FF] inline-flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    <span>{t('tour_replay_motion', 'Replay Motion')}</span>
                  </button>
                )}

                {currentStep.interactiveAction && (
                  <button
                    type="button"
                    data-testid="tour-try-now-btn"
                    onClick={runInteractiveAction}
                    className="w-full sw-btn-ghost min-h-[38px] rounded-xl text-xs font-semibold text-[#7045D9] dark:text-[#D5C2FF] inline-flex items-center justify-center gap-1.5"
                  >
                    <Play size={13} aria-hidden="true" />
                    <span>{t('tour_try_now', 'Try this feature now')}</span>
                  </button>
                )}

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={clampedStepIdx === 0}
                    onClick={() => {
                      cancelGlassPreview(true);
                      setTourStep(Math.max(0, clampedStepIdx - 1));
                    }}
                    data-testid="tour-prev-btn"
                    className="sw-btn-ghost px-3 min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <ArrowLeft size={14} aria-hidden="true" />
                    <span>{t('tour_prev', 'Previous')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      cancelGlassPreview(true);
                      setTourStep(clampedStepIdx + 1);
                    }}
                    data-testid="tour-next-btn"
                    className="sw-btn-primary px-4 min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>
                      {clampedStepIdx === TOUR_STEPS.length - 1
                        ? t('tour_finish', 'Finish')
                        : t('tour_continue', 'Continue')}
                    </span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )
        )}
      </aside>
  );

  return (
    <>
      {/* Subtle non-blocking backdrop for completion screen */}
      {isComplete && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[72] bg-[#151125]/45 backdrop-blur-[2px]"
        />
      )}

      {/* Unblurred sharp spotlight frame with subtle surrounding dimming & Amethyst perimeter glow */}
      {clampedSpotlight && !isComplete && (
        <div
          aria-hidden="true"
          data-testid="tour-spotlight"
          data-spotlight-target={resolvedTargetId}
          data-spotlight-kind={currentStep?.targetKind}
          className={`fixed z-[70] pointer-events-none ${
            isPillSpotlight
              ? 'rounded-full ring-[2.5px] ring-inset ring-[#7045D9] dark:ring-[#B99AFF] shadow-[0_0_0_9999px_rgba(21,17,37,0.16),0_0_24px_rgba(112,69,217,0.38)]'
              : `${band === 'tablet' && isGlassStep ? 'rounded-[36px]' : 'rounded-[22px]'} ring-[3px] ring-[#7045D9] dark:ring-[#B99AFF] shadow-[0_0_0_9999px_rgba(21,17,37,0.16),0_0_28px_rgba(112,69,217,0.42)]`
          }`}
          style={{
            top: clampedSpotlight.top,
            left: clampedSpotlight.left,
            width: clampedSpotlight.width,
            height: clampedSpotlight.height,
          }}
        />
      )}

      {isComplete ? (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-5 pointer-events-none">
          {cardInnerContent}
        </div>
      ) : (
        cardInnerContent
      )}
    </>
  );
}
