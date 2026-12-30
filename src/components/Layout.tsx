import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  ArrowLeftRight,
  PieChart,
  Repeat,
  BarChart3,
  CalendarDays,
  Target,
  Settings,
  Search,
  Bell,
  Eye,
  EyeOff,
  Plus,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Calculator,
  Keyboard,
  Menu,
  Upload,
  X,
  Compass,
  AlertTriangle,
  DatabaseBackup,
  ShieldCheck,
  Sparkles,
  LogOut,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PageId } from '../types/finance';
import { BrandMark } from './BrandMark';
import { LiquidGlassBottomCapsule, LiquidGlassSidebarNav } from './LiquidGlassNav';
import { addMonthsToMonthKey, formatMonthLabel, getRealLocalToday } from '../utils/dateUtils';
import { resolveSidebarCollapsed } from '../utils/navSync';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { MOTION_DURATION, shouldSwipeDismissDrawer } from '../utils/motion';

const NAV_ITEMS: Array<{ id: PageId; labelKey: string; icon: typeof Home }> = [
  { id: 'overview', labelKey: 'nav_overview', icon: Home },
  { id: 'transactions', labelKey: 'nav_transactions', icon: ArrowLeftRight },
  { id: 'budgets', labelKey: 'nav_budgets', icon: PieChart },
  { id: 'subscriptions', labelKey: 'nav_subscriptions', icon: Repeat },
  { id: 'analytics', labelKey: 'nav_analytics', icon: BarChart3 },
  { id: 'calendar', labelKey: 'nav_calendar', icon: CalendarDays },
  { id: 'goals', labelKey: 'nav_goals', icon: Target },
  { id: 'settings', labelKey: 'nav_settings', icon: Settings },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    activePage,
    setActivePage,
    canGoBack,
    categoryFilterJump,
    goBack,
    preferences,
    effectiveReducedMotion,
    effectiveAnimationRate,
    effectiveOpticsMode,
    effectiveGlassTransparency,
    effectiveGlassControls,
    isDarkTheme,
    updatePreferences,
    isDemoMode,
    exitDemoMode,
    effectiveToday,
    setSimulatedToday,
    selectedMonthKey,
    setSelectedMonthKey,
    togglePrivacyMode,
    setSearchOpen,
    setNotificationsOpen,
    setShortcutsOpen,
    setSimulatorOpen,
    setCsvModalOpen,
    openAddTransaction,
    moreMenuOpen,
    setMoreMenuOpen,
    storageError,
    startGuidedTour,
    dataset,
    locale,
    t,
  } = useApp();

  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const drawerPanelRef = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const prevMoreMenuOpenRef = useRef(false);
  const sidebarInteractingRef = useRef(false);
  const themeTimerRef = useRef<number | null>(null);
  const drawerSwipeRef = useRef<{ startX: number; startY: number; startTime: number; active: boolean } | null>(null);
  const [drawerDragX, setDrawerDragX] = useState(0);
  const [tabletExpanded, setTabletExpanded] = useState(false);
  const [autoCollapsed, setAutoCollapsed] = useState(false);
  const [tourLockSidebar, setTourLockSidebar] = useState(false);
  const savedAutoCollapsedRef = useRef<boolean | null>(null);
  const { shouldRender: renderMobileDrawer, isClosing: closingMobileDrawer } = useAnimatedPresence(
    moreMenuOpen,
    MOTION_DURATION.sidebar,
    effectiveReducedMotion
  );
  const unreadCount = dataset.notifications.filter((n) => !n.read).length;
  const isSimulatedDate = Boolean(preferences.simulatedToday && preferences.simulatedToday !== getRealLocalToday());
  const sidebarMode = preferences.sidebarMode ?? (preferences.sidebarCollapsed ? 'compact' : 'auto');
  // Detect viewport band so tablet (768-1199px) always starts as a slim collapsible rail
  const [isTabletBand, setIsTabletBand] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 && window.innerWidth < 1200 : false
  );
  useEffect(() => {
    const onResize = () => {
      setIsTabletBand(window.innerWidth >= 768 && window.innerWidth < 1200);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Temporary tour lock: keeps desktop sidebar expanded during the Liquid Glass showcase
  // without mutating persisted user sidebar preferences, then restores exact prior state.
  useEffect(() => {
    const onTourLock = (evt: Event) => {
      const locked = Boolean((evt as CustomEvent<{ locked?: boolean }>).detail?.locked);
      if (locked) {
        if (savedAutoCollapsedRef.current === null) {
          savedAutoCollapsedRef.current = autoCollapsed;
        }
        setTourLockSidebar(true);
        setAutoCollapsed(false);
      } else {
        setTourLockSidebar(false);
        if (savedAutoCollapsedRef.current !== null) {
          setAutoCollapsed(savedAutoCollapsedRef.current);
          savedAutoCollapsedRef.current = null;
        }
      }
    };
    window.addEventListener('sw:tour-lock-sidebar', onTourLock);
    return () => window.removeEventListener('sw:tour-lock-sidebar', onTourLock);
  }, [autoCollapsed]);

  const rawCollapsed = resolveSidebarCollapsed({
    mode: sidebarMode,
    isTabletBand,
    autoCollapsed,
    tabletExpanded,
  });
  // During the desktop Liquid Glass tour step, prevent automatic collapse while keeping tablet rail truthful.
  const collapsed = tourLockSidebar && !isTabletBand ? false : rawCollapsed;
  const toggleSidebarCollapse = () => {
    if (isTabletBand) {
      setTabletExpanded((v) => !v);
    } else if (sidebarMode === 'auto') {
      const nextCollapsed = !autoCollapsed;
      setAutoCollapsed(nextCollapsed);
      updatePreferences({
        sidebarMode: nextCollapsed ? 'compact' : 'expanded',
        sidebarCollapsed: nextCollapsed,
      });
    } else {
      const nextMode = sidebarMode === 'compact' ? 'expanded' : 'compact';
      updatePreferences({
        sidebarMode: nextMode,
        sidebarCollapsed: nextMode === 'compact',
      });
    }
  };
  const drawerActive = !['overview', 'transactions', 'budgets', 'analytics', 'settings'].includes(activePage);
  const showMobileBack = canGoBack && (drawerActive || categoryFilterJump !== null);

  // Body scroll lock + focus management / restoration for mobile drawer (<768px)
  useEffect(() => {
    if (moreMenuOpen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const timer = window.setTimeout(() => drawerCloseRef.current?.focus(), 40);
      prevMoreMenuOpenRef.current = true;
      return () => {
        window.clearTimeout(timer);
        document.body.style.overflow = prevOverflow;
      };
    } else if (prevMoreMenuOpenRef.current) {
      prevMoreMenuOpenRef.current = false;
      window.setTimeout(() => menuBtnRef.current?.focus(), 20);
    }
  }, [moreMenuOpen]);

  useEffect(() => {
    return () => {
      if (themeTimerRef.current !== null) window.clearTimeout(themeTimerRef.current);
    };
  }, []);

  const isDarkActive =
    preferences.theme === 'dark' ||
    (preferences.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleQuickTheme = () => {
    if (!effectiveReducedMotion && typeof document !== 'undefined') {
      const root = document.documentElement;
      root.classList.add('sw-theme-transitioning');
      if (themeTimerRef.current !== null) window.clearTimeout(themeTimerRef.current);
      themeTimerRef.current = window.setTimeout(() => {
        root.classList.remove('sw-theme-transitioning');
        themeTimerRef.current = null;
      }, MOTION_DURATION.theme + 20);
    }
    updatePreferences({ theme: isDarkActive ? 'light' : 'dark' });
  };

  const monthLabel = formatMonthLabel(selectedMonthKey, locale);

  const sidebarItems = useMemo(
    () =>
      NAV_ITEMS.map((item) => ({
        id: item.id,
        label: t(item.labelKey),
        icon: item.icon,
      })),
    [t]
  );

  // Mobile bottom navigation uses concise "Activity" label while desktop keeps "Transactions".
  const bottomLabels = useMemo(
    () => ({
      home: t('nav_overview'),
      transactions: t('nav_activity', 'Activity'),
      budgets: t('nav_budgets'),
      analytics: t('nav_analytics'),
      settings: t('nav_settings'),
      navLabel: t('mobileNav'),
    }),
    [t]
  );

  const drawerSecondaryItems = useMemo(
    () => [
      { id: 'goals' as PageId, label: t('nav_goals'), icon: Target },
      { id: 'subscriptions' as PageId, label: t('nav_subscriptions'), icon: Repeat },
      { id: 'calendar' as PageId, label: t('nav_calendar'), icon: CalendarDays },
    ],
    [t]
  );

  const handleNavSelect = useCallback(
    (page: PageId) => {
      setActivePage(page);
    },
    [setActivePage]
  );

  const requestAutoCollapse = useCallback(() => {
    if (tourLockSidebar || sidebarInteractingRef.current) return;
    if (isTabletBand) {
      if (tabletExpanded) setTabletExpanded(false);
    } else if (sidebarMode === 'auto' && !autoCollapsed) {
      setAutoCollapsed(true);
    }
  }, [isTabletBand, tabletExpanded, sidebarMode, autoCollapsed, tourLockSidebar]);

  // Intelligent Auto-Collapsing Sidebar: collapses smoothly on outside click (after the target
  // control processes its click), keyboard focus leaving the sidebar, or intentional scroll.
  // Never fires synchronously on pointerdown so layout shift never swallows the user's first click.
  useEffect(() => {
    const isProtectedNode = (node: EventTarget | null): boolean => {
      if (!(node instanceof Node)) return true;
      if (asideRef.current?.contains(node)) return true;
      if (node instanceof Element) {
        if (node.closest('[data-sidebar-portal="true"], [role="dialog"]')) return true;
      }
      return false;
    };

    const isExpandedNow = isTabletBand ? tabletExpanded : sidebarMode === 'auto' && !autoCollapsed;
    if (!isExpandedNow || tourLockSidebar) return;

    let pointerDownActive = false;
    let collapseTimer = 0;

    const scheduleCollapse = () => {
      if (collapseTimer) window.clearTimeout(collapseTimer);
      collapseTimer = window.setTimeout(() => {
        collapseTimer = 0;
        requestAutoCollapse();
      }, 0);
    };

    const onPointerDown = () => {
      pointerDownActive = true;
    };

    const onPointerUpOrCancel = () => {
      window.setTimeout(() => {
        pointerDownActive = false;
      }, 0);
    };

    const onOutsideClick = (e: MouseEvent) => {
      if (isProtectedNode(e.target)) return;
      scheduleCollapse();
    };

    const onFocusMove = (e: FocusEvent) => {
      if (pointerDownActive || isProtectedNode(e.target)) return;
      scheduleCollapse();
    };

    let lastScrollY = window.scrollY || 0;
    const onMainScroll = (e: Event) => {
      if (e.target && e.target !== window && e.target !== document) {
        const el = e.target as HTMLElement;
        if (isProtectedNode(el)) return;
      }
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      if (Math.abs(y - lastScrollY) >= 24) {
        lastScrollY = y;
        requestAutoCollapse();
      }
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
    window.addEventListener('pointerup', onPointerUpOrCancel, { passive: true, capture: true });
    window.addEventListener('pointercancel', onPointerUpOrCancel, { passive: true, capture: true });
    window.addEventListener('click', onOutsideClick, { passive: true });
    window.addEventListener('focusin', onFocusMove, { passive: true, capture: true });
    window.addEventListener('scroll', onMainScroll, { passive: true, capture: true });
    return () => {
      if (collapseTimer) window.clearTimeout(collapseTimer);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointerup', onPointerUpOrCancel, true);
      window.removeEventListener('pointercancel', onPointerUpOrCancel, true);
      window.removeEventListener('click', onOutsideClick);
      window.removeEventListener('focusin', onFocusMove, true);
      window.removeEventListener('scroll', onMainScroll, true);
    };
  }, [isTabletBand, tabletExpanded, sidebarMode, autoCollapsed, tourLockSidebar, requestAutoCollapse]);

  const handleOpenBackupSettings = useCallback(() => {
    setMoreMenuOpen(false);
    setActivePage('settings');
    window.setTimeout(() => {
      document.getElementById('sw-data-management')?.scrollIntoView({ behavior: effectiveReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }, 120);
  }, [effectiveReducedMotion, setActivePage, setMoreMenuOpen]);

  const handleDrawerTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    drawerSwipeRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: performance.now(),
      active: false,
    };
  };

  const handleDrawerTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = drawerSwipeRef.current;
    const touch = e.touches[0];
    if (!state || !touch || state.startX < 16) return;
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;
    if (!state.active) {
      if (Math.abs(dy) > Math.abs(dx) * 0.9 && Math.abs(dy) > 10) {
        drawerSwipeRef.current = null;
        return;
      }
      if (dx < -14 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        state.active = true;
      }
    }
    if (state.active) {
      setDrawerDragX(Math.min(0, dx));
    }
  };

  const handleDrawerTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = drawerSwipeRef.current;
    drawerSwipeRef.current = null;
    if (!state) {
      setDrawerDragX(0);
      return;
    }
    const touch = e.changedTouches[0];
    if (touch && state.active) {
      const width = drawerPanelRef.current?.offsetWidth ?? 300;
      const shouldClose = shouldSwipeDismissDrawer({
        startX: state.startX,
        startY: state.startY,
        endX: touch.clientX,
        endY: touch.clientY,
        elapsedMs: performance.now() - state.startTime,
        drawerWidth: width,
      });
      setDrawerDragX(0);
      if (shouldClose) {
        setMoreMenuOpen(false);
      }
    } else {
      setDrawerDragX(0);
    }
  };

  return (
    <div className="min-h-screen sw-canvas-bg text-[#24163D] dark:text-[#F8F6FF] flex flex-col md:flex-row">
      {/* Tablet Slim Collapsible Rail (768–1199px) & Desktop Full Collapsible Sidebar (>=1200px) */}
      <aside
        ref={asideRef}
        data-tour={isTabletBand ? 'nav-rail-glass' : 'nav-sidebar-glass'}
        data-sidebar-mode={isTabletBand ? (tabletExpanded ? 'tablet-expanded' : 'tablet-rail') : sidebarMode}
        onPointerEnter={() => {
          sidebarInteractingRef.current = true;
          if (!isTabletBand && sidebarMode === 'auto' && autoCollapsed) {
            setAutoCollapsed(false);
          }
        }}
        onPointerLeave={() => {
          sidebarInteractingRef.current = false;
        }}
        onFocusCapture={() => {
          sidebarInteractingRef.current = true;
        }}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            sidebarInteractingRef.current = false;
          }
        }}
        style={{
          transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={`hidden md:flex flex-col fixed top-3 left-3 bottom-3 min-[1200px]:top-4 min-[1200px]:left-4 min-[1200px]:bottom-4 z-30 sw-glass-sidebar border transition-[width] duration-[360ms] motion-reduce:transition-none no-print ${
          collapsed
            ? 'w-[72px] px-2 py-4 rounded-full'
            : 'w-[228px] min-[1200px]:w-[248px] px-3.5 py-5 rounded-[26px]'
        }`}
        aria-label={t('primaryNav')}
      >
        <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between px-1'} mb-5`}>
          <button
            type="button"
            onClick={() => setActivePage('overview')}
            className="flex items-center gap-2.5 text-left min-w-0 min-h-[44px]"
          >
            <BrandMark size={32} className="shrink-0" />
            {!collapsed && (
              <span className="text-[17px] font-bold tracking-tight text-[#24163D] dark:text-white whitespace-nowrap truncate">
                SpendWise
              </span>
            )}
          </button>
          {!collapsed && (
            <button
              type="button"
              onClick={toggleSidebarCollapse}
              aria-label={t('collapseSidebar')}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-[#5B4C7D] hover:text-[#24163D] dark:text-[#B8AED6] dark:hover:text-white hover:bg-[#7045D9]/[0.08] dark:hover:bg-[#B99AFF]/[0.12] transition-colors"
            >
              <PanelLeftClose size={17} />
            </button>
          )}
        </div>

        <LiquidGlassSidebarNav
          items={sidebarItems}
          activePage={activePage}
          collapsed={collapsed}
          animationRate={effectiveAnimationRate}
          opticsMode={effectiveOpticsMode}
          glassTransparency={effectiveGlassTransparency}
          glassControls={effectiveGlassControls}
          isDark={isDarkTheme}
          highContrast={preferences.highContrast}
          reducedTransparency={preferences.reducedTransparency}
          lightweightEffects={preferences.lightweightEffects}
          languageKey={preferences.language}
          testIdPrefix="sidebar"
          onSelect={handleNavSelect}
        />

        <div className="pt-3.5 mt-2 border-t border-[#24163D]/10 dark:border-white/10 flex flex-col gap-2">
          <button
            type="button"
            data-tour="sidebar-tour-btn"
            onClick={() => startGuidedTour()}
            title={collapsed ? t('exploreSpendWise', 'Explore SpendWise') : undefined}
            className={`flex items-center ${
              collapsed ? 'justify-center px-0' : 'gap-2.5 px-3.5'
            } py-2 min-h-[40px] rounded-xl text-xs font-semibold text-[#5B4978] dark:text-[#D2BFFF] hover:bg-[#7045D9]/10 dark:hover:bg-[#B99AFF]/14 transition-colors whitespace-nowrap shrink-0`}
          >
            <Compass size={16} className="shrink-0 text-[#7045D9] dark:text-[#B99AFF]" aria-hidden="true" />
            {!collapsed && <span className="truncate">{t('exploreSpendWise', 'Explore SpendWise')}</span>}
          </button>

          <button
            type="button"
            data-tour="sidebar-afford-btn"
            onClick={() => setSimulatorOpen(true)}
            title={collapsed ? t('canIAffordIt') : undefined}
            className={`flex items-center ${
              collapsed ? 'justify-center px-0' : 'gap-2.5 px-3.5'
            } py-2.5 min-h-[44px] rounded-xl text-sm font-semibold text-[#5A31BE] dark:text-[#D2BFFF] bg-[#7045D9]/10 dark:bg-[#B99AFF]/15 hover:bg-[#7045D9]/16 dark:hover:bg-[#B99AFF]/22 transition-colors whitespace-nowrap shrink-0`}
          >
            <Calculator size={17} className="shrink-0" aria-hidden="true" />
            {!collapsed && <span className="truncate">{t('canIAffordIt')}</span>}
          </button>

          {collapsed ? (
            <button
              type="button"
              onClick={toggleSidebarCollapse}
              aria-label={t('expandSidebar')}
              className="flex items-center justify-center min-h-[44px] rounded-xl text-[#5B4C7D] hover:text-[#24163D] dark:text-[#B8AED6] dark:hover:text-white hover:bg-[#7045D9]/[0.08] dark:hover:bg-[#B99AFF]/[0.12] transition-colors"
            >
              <PanelLeftOpen size={17} />
            </button>
          ) : (
            <div className="flex items-center justify-between px-2 pt-1 text-xs text-[#5B4C7D] dark:text-[#B8AED6]">
              <span className="truncate">{t('tagline')}</span>
              <button
                type="button"
                onClick={() => setShortcutsOpen(true)}
                aria-label={t('keyboardShortcuts')}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg hover:text-[#24163D] dark:hover:text-white hover:bg-[#7045D9]/[0.08] dark:hover:bg-[#B99AFF]/[0.12] shrink-0"
              >
                <Keyboard size={14} />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        data-drawer-open={moreMenuOpen && !closingMobileDrawer ? 'true' : 'false'}
        style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
        className={`sw-app-shell flex-1 flex flex-col min-w-0 transition-[padding,transform,opacity] duration-[360ms] motion-reduce:transition-none ${
          collapsed
            ? 'md:pl-[92px] min-[1200px]:pl-[104px]'
            : 'md:pl-[252px] min-[1200px]:pl-[280px]'
        }`}
      >
        {/* Top Bar — Softly Frosted Amethyst Glass Header */}
        <header className="sticky top-0 z-20 px-3 sm:px-4 min-[1200px]:px-8 pt-2.5 min-[1200px]:pt-4 pb-2 no-print">
          <div className="sw-glass rounded-2xl px-1.5 sm:px-3.5 min-[1200px]:px-5 h-[56px] min-[1200px]:h-[62px] flex items-center justify-between gap-1 sm:gap-2 overflow-hidden">
            {/* Left: Phone menu + optional Back + Brand / Tablet & Desktop Back + Month switcher */}
            <div className="flex items-center gap-0.5 sm:gap-2 min-[1200px]:gap-3.5 min-w-0 flex-1">
              {/* Contextual leading control on phone: Back on secondary/drill-down screens, Menu on root screens */}
              {!showMobileBack && (
                <button
                  ref={menuBtnRef}
                  type="button"
                  data-testid="phone-menu-btn"
                  onClick={() => setMoreMenuOpen(true)}
                  aria-label={t('openMenu', 'Open menu')}
                  aria-expanded={moreMenuOpen}
                  className={`relative md:hidden min-w-[40px] sm:min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center rounded-xl transition-[background-color,transform] active:scale-95 ${
                    drawerActive
                      ? 'bg-[#7045D9]/12 text-[#5A31BE] dark:bg-[#B99AFF]/20 dark:text-[#E5DBFF]'
                      : 'text-[#24163D] dark:text-[#F8F6FF] hover:bg-[#7045D9]/[0.07] dark:hover:bg-[#B99AFF]/[0.12]'
                  }`}
                >
                  <Menu size={20} />
                  {drawerActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-[#7045D9] dark:bg-[#B99AFF]"
                    />
                  )}
                </button>
              )}

              {/* Contextual Back Button (leading control on mobile drill-downs/secondary pages, inline on tablet/desktop) */}
              {canGoBack && (
                <button
                  type="button"
                  data-testid="contextual-back-btn"
                  onClick={() => goBack()}
                  aria-label={t('goBack', 'Go back')}
                  className={`${
                    showMobileBack ? 'flex' : 'hidden md:flex'
                  } min-w-[40px] sm:min-w-[44px] min-h-[44px] md:min-w-[38px] md:min-h-[38px] px-1.5 sm:px-2.5 items-center justify-center gap-1 rounded-xl text-sm font-medium text-[#5A31BE] dark:text-[#D2BFFF] bg-[#7045D9]/10 dark:bg-[#B99AFF]/15 hover:bg-[#7045D9]/16 dark:hover:bg-[#B99AFF]/22 transition-[background-color,transform] active:scale-95 shrink-0`}
                >
                  <ArrowLeft size={16} aria-hidden="true" />
                  <span className="hidden sm:inline">{t('back', 'Back')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActivePage('overview')}
                aria-label="SpendWise"
                className="flex md:hidden items-center gap-1.5 shrink-0 min-h-[44px] min-w-0 px-0.5 active:scale-[0.98] transition-transform"
              >
                <BrandMark size={26} className="shrink-0" />
                <span
                  className={`font-bold text-[15px] tracking-tight text-[#24163D] dark:text-white whitespace-nowrap truncate ${
                    canGoBack ? 'hidden min-[410px]:inline' : 'hidden min-[355px]:inline'
                  }`}
                >
                  SpendWise
                </span>
              </button>

              {/* Month/Year Selector (md+ inline) */}
              <div className="hidden md:flex items-center gap-1 rounded-xl bg-[#7045D9]/[0.06] dark:bg-white/[0.07] p-1">
                <button
                  type="button"
                  onClick={() => setSelectedMonthKey(addMonthsToMonthKey(selectedMonthKey, -1))}
                  aria-label={t('previousMonth')}
                  className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[#24163D] dark:text-[#F8F6FF] hover:bg-white/90 dark:hover:bg-[#2A2245] transition-colors"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="px-2.5 text-sm font-semibold text-[#24163D] dark:text-white whitespace-nowrap min-w-[126px] text-center tabular-nums">
                  {monthLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedMonthKey(addMonthsToMonthKey(selectedMonthKey, 1))}
                  aria-label={t('nextMonth')}
                  className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[#24163D] dark:text-[#F8F6FF] hover:bg-white/90 dark:hover:bg-[#2A2245] transition-colors"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              {/* Active Demo / Simulated Date context indicator */}
              {(isDemoMode || isSimulatedDate) && (
                <div className="hidden xl:flex items-center gap-2 text-xs text-[#423363] dark:text-[#DCD5F2] whitespace-nowrap">
                  {isDemoMode && (
                    <>
                      <span className="font-semibold text-[#5A31BE] dark:text-[#D2BFFF]">{t('demoMode')}</span>
                      <button
                        type="button"
                        onClick={exitDemoMode}
                        className="underline hover:text-[#24163D] dark:hover:text-white"
                      >
                        {t('exitDemo')}
                      </button>
                    </>
                  )}
                  {isDemoMode && isSimulatedDate && <span aria-hidden="true">·</span>}
                  {isSimulatedDate && (
                    <>
                      <span className="font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                        {t('simulatedDate')}: {effectiveToday}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSimulatedToday(undefined)}
                        className="underline hover:text-[#24163D] dark:hover:text-white"
                      >
                        {t('resetToday')}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Right: Actions (>= 40x44px touch targets on narrow phone, 44x44px standard) */}
            <div className="flex items-center gap-0 sm:gap-1 min-[1200px]:gap-1.5 shrink-0">
              <button
                type="button"
                data-tour="header-search"
                onClick={() => setSearchOpen(true)}
                aria-label={t('quickSearch')}
                className="min-w-[40px] sm:min-w-[44px] min-h-[44px] min-[1200px]:min-w-[38px] min-[1200px]:min-h-[38px] flex items-center justify-center rounded-xl text-[#423363] dark:text-[#DCD5F2] hover:bg-[#7045D9]/[0.07] dark:hover:bg-[#B99AFF]/[0.12] active:scale-95 transition-[background-color,transform]"
              >
                <Search size={18} />
              </button>

              <button
                type="button"
                data-testid="notifications-bell-btn"
                data-tour="header-notifications"
                onClick={() => setNotificationsOpen(true)}
                aria-label={
                  unreadCount > 0
                    ? `${t('notifications')} (${unreadCount} ${t('unread', 'unread')})`
                    : t('notifications')
                }
                className="relative min-w-[40px] sm:min-w-[44px] min-h-[44px] min-[1200px]:min-w-[38px] min-[1200px]:min-h-[38px] flex items-center justify-center rounded-xl text-[#423363] dark:text-[#DCD5F2] hover:bg-[#7045D9]/[0.07] dark:hover:bg-[#B99AFF]/[0.12] active:scale-95 transition-[background-color,transform]"
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span
                    key={unreadCount}
                    data-testid="notifications-unread-dot"
                    aria-hidden="true"
                    className="sw-anim-badge-pop absolute top-2.5 right-2 sm:right-2.5 min-[1200px]:top-2 min-[1200px]:right-2 w-2 h-2 rounded-full bg-[#7045D9] dark:bg-[#B99AFF] ring-2 ring-[#F7F5FF] dark:ring-[#1E1834]"
                  />
                )}
              </button>

              <span data-tour="header-privacy" className="inline-flex">
                <button
                  type="button"
                  data-tour="privacy-btn"
                  onClick={togglePrivacyMode}
                  aria-label={preferences.privacyMode ? t('privacyOff') : t('privacyOn')}
                  aria-pressed={preferences.privacyMode}
                  className={`min-w-[40px] sm:min-w-[44px] min-h-[44px] min-[1200px]:min-w-[38px] min-[1200px]:min-h-[38px] flex items-center justify-center rounded-xl active:scale-95 transition-[background-color,transform] ${
                    preferences.privacyMode
                      ? 'bg-[#24163D] text-white dark:bg-[#B99AFF] dark:text-[#151125]'
                      : 'text-[#423363] dark:text-[#DCD5F2] hover:bg-[#7045D9]/[0.07] dark:hover:bg-[#B99AFF]/[0.12]'
                  }`}
                >
                  {preferences.privacyMode ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>

              <button
                type="button"
                data-tour="header-theme"
                onClick={toggleQuickTheme}
                aria-label={t('toggleTheme')}
                className="flex min-w-[40px] sm:min-w-[44px] min-h-[44px] min-[1200px]:min-w-[38px] min-[1200px]:min-h-[38px] items-center justify-center rounded-xl text-[#423363] dark:text-[#DCD5F2] hover:bg-[#7045D9]/[0.07] dark:hover:bg-[#B99AFF]/[0.12] active:scale-95 transition-[background-color,transform]"
              >
                <span key={isDarkActive ? 'sun' : 'moon'} className="sw-anim-theme-icon inline-flex">
                  {isDarkActive ? <Sun size={18} /> : <Moon size={18} />}
                </span>
              </button>

              <button
                type="button"
                onClick={() => openAddTransaction(null)}
                aria-label={t('addTransaction')}
                className="hidden md:flex sw-btn-primary items-center gap-1.5 ml-1.5 px-3 min-[1200px]:px-4 min-h-[40px] rounded-xl text-sm font-semibold whitespace-nowrap shrink-0"
              >
                <Plus size={16} aria-hidden="true" />
                <span className="hidden lg:inline">{t('addTransaction')}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Non-blocking Storage Failure Warning Banner */}
        {storageError && (
          <div
            role="alert"
            className="mx-3 sm:mx-4 min-[1200px]:mx-8 mt-1 rounded-2xl border border-amber-500/35 bg-amber-500/12 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200 no-print"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>{t('storageWarning', 'Browser storage is unavailable or full. Changes remain in memory — export a backup in Settings to avoid losing data.')}</span>
            </span>
            <button
              type="button"
              onClick={() => setActivePage('settings')}
              className="font-semibold underline hover:opacity-80 min-h-[32px] px-1"
            >
              {t('nav_settings')}
            </button>
          </div>
        )}

        {/* Inline Demo/Simulated Date banner on smaller viewports */}
        {(isDemoMode || isSimulatedDate) && (
          <div className="xl:hidden px-3.5 sm:px-4 min-[1200px]:px-8 pt-1 no-print">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#423363] dark:text-[#DCD5F2] px-1">
              {isDemoMode && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-semibold text-[#5A31BE] dark:text-[#D2BFFF]">{t('demoMode')}</span>
                  <button type="button" onClick={exitDemoMode} className="underline hover:text-[#24163D] dark:hover:text-white">
                    {t('exitDemo')}
                  </button>
                </span>
              )}
              {isSimulatedDate && (
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    {t('simulatedDate')}: {effectiveToday}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSimulatedToday(undefined)}
                    className="underline hover:text-[#24163D] dark:hover:text-white"
                  >
                    {t('resetToday')}
                  </button>
                </span>
              )}
            </div>
          </div>
        )}

        {/* Mobile compact secondary month row */}
        <div className="md:hidden px-3 pt-0.5 flex items-center justify-between no-print">
          <button
            type="button"
            onClick={() => setSelectedMonthKey(addMonthsToMonthKey(selectedMonthKey, -1))}
            aria-label={t('previousMonth')}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#24163D] dark:text-[#F8F6FF] hover:bg-[#7045D9]/[0.07] dark:hover:bg-[#B99AFF]/[0.12] active:scale-95 transition-[background-color,transform]"
          >
            <ChevronLeft size={19} />
          </button>
          <span className="text-[13px] font-semibold text-[#24163D] dark:text-white tabular-nums tracking-[-0.01em]">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => setSelectedMonthKey(addMonthsToMonthKey(selectedMonthKey, 1))}
            aria-label={t('nextMonth')}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#24163D] dark:text-[#F8F6FF] hover:bg-[#7045D9]/[0.07] dark:hover:bg-[#B99AFF]/[0.12] active:scale-95 transition-[background-color,transform]"
          >
            <ChevronRight size={19} />
          </button>
        </div>

        {/* Main Viewport — subtle compositor-friendly page transition without unmounting navigation */}
        <main
          className="flex-1 w-full max-w-[1400px] mx-auto px-3 sm:px-4 min-[1200px]:px-8 pt-2 min-[1200px]:pt-4 pb-24 md:pb-12"
        >
          <div key={activePage} className="sw-anim-page-in">
            {children}
          </div>
        </main>
      </div>

      {/* Floating Amethyst Glass Phone Dock (< 768px): Home · Activity · Budgets · Analytics · Settings */}
      <LiquidGlassBottomCapsule
        activePage={activePage}
        animationRate={effectiveAnimationRate}
        opticsMode={effectiveOpticsMode}
        glassTransparency={effectiveGlassTransparency}
        glassControls={effectiveGlassControls}
        isDark={isDarkTheme}
        highContrast={preferences.highContrast}
        reducedTransparency={preferences.reducedTransparency}
        lightweightEffects={preferences.lightweightEffects}
        languageKey={preferences.language}
        labels={bottomLabels}
        onNavigate={handleNavSelect}
      />

      {/* Secondary Tools Mobile Sidebar (< 768px) — zero duplicate primary dock destinations */}
      {renderMobileDrawer && (
        <div
          className={`md:hidden fixed inset-0 z-50 bg-[#151125]/44 backdrop-blur-[3px] flex ${
            closingMobileDrawer ? 'sw-anim-backdrop-out pointer-events-none' : 'sw-anim-backdrop-in'
          }`}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setMoreMenuOpen(false);
            }
          }}
          role="dialog"
          aria-modal="true"
          aria-label={t('drawerFinancialTools', 'Financial Tools')}
        >
          <div
            ref={drawerPanelRef}
            data-testid="phone-side-drawer"
            onTouchStart={handleDrawerTouchStart}
            onTouchMove={handleDrawerTouchMove}
            onTouchEnd={handleDrawerTouchEnd}
            onTouchCancel={() => {
              drawerSwipeRef.current = null;
              setDrawerDragX(0);
            }}
            style={
              drawerDragX < 0
                ? { transform: `translate3d(${drawerDragX}px, 0, 0)`, transition: 'none' }
                : undefined
            }
            className={`w-[84vw] max-w-[316px] h-full sw-glass-float border-r rounded-r-[28px] p-4 pb-safe flex flex-col overflow-y-auto overscroll-contain ${
              closingMobileDrawer ? 'sw-anim-drawer-out' : 'sw-anim-drawer-in'
            }`}
          >
            {/* Brand + Close Header */}
            <div className="flex items-center justify-between mb-3.5 pb-3 border-b border-[#24163D]/10 dark:border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandMark size={30} className="shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#24163D] dark:text-white leading-tight truncate">
                    SpendWise
                  </h2>
                  <p className="text-[11px] text-[#5B4C7D] dark:text-[#B8AED6] truncate">{t('tagline')}</p>
                </div>
              </div>
              <button
                ref={drawerCloseRef}
                type="button"
                onClick={() => setMoreMenuOpen(false)}
                aria-label={t('close')}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#423363] dark:text-[#DCD5F2] hover:bg-[#7045D9]/[0.08] dark:hover:bg-[#B99AFF]/[0.12] active:scale-95 transition-[background-color,transform] shrink-0"
              >
                <X size={20} />
              </button>
            </div>

            {/* Compact Account / Workspace Card (strictly honors Privacy Mode) */}
            <div className="sw-drawer-group sw-drawer-group-1 mb-4 rounded-2xl px-3.5 py-2.5 bg-[#7045D9]/[0.07] dark:bg-[#B99AFF]/[0.10] border border-[#7045D9]/15 dark:border-[#B99AFF]/20 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-[#7045D9]/15 dark:bg-[#B99AFF]/25 text-[#5A31BE] dark:text-[#E5DBFF] inline-flex items-center justify-center shrink-0">
                  {isDemoMode ? <Sparkles size={15} aria-hidden="true" /> : <ShieldCheck size={15} aria-hidden="true" />}
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#5B4C7D] dark:text-[#C8BDE0] uppercase tracking-wider leading-tight">
                    {t('drawerAccount', 'Workspace')}
                  </div>
                  <div className="text-[13px] font-semibold text-[#24163D] dark:text-[#F8F6FF] truncate">
                    {isDemoMode
                      ? t('demoMode')
                      : preferences.privacyMode
                      ? t('personalData')
                      : preferences.userName?.trim() || t('personalData')}
                  </div>
                </div>
              </div>
              {isDemoMode && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    exitDemoMode();
                  }}
                  aria-label={t('exitDemo')}
                  title={t('exitDemo')}
                  className="min-w-[36px] min-h-[36px] px-2 inline-flex items-center justify-center gap-1 rounded-xl text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-500/12 hover:bg-amber-500/20 shrink-0"
                >
                  <LogOut size={13} aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Group 1: Financial Tools */}
            <section className="sw-drawer-group sw-drawer-group-2 space-y-1.5 mb-4" aria-label={t('drawerFinancialTools', 'Financial Tools')}>
              <h3 className="px-2 text-[10px] font-bold uppercase tracking-[0.09em] text-[#5B4C7D] dark:text-[#B8AED6]">
                {t('drawerFinancialTools', 'Financial Tools')}
              </h3>
              <div className="flex flex-col gap-1">
                {drawerSecondaryItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`drawer-nav-${item.id}`}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => {
                        setActivePage(item.id);
                        setMoreMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3.5 min-h-[46px] rounded-2xl text-sm transition-[background-color,color,transform] active:scale-[0.985] ${
                        isActive
                          ? 'bg-[#7045D9]/14 dark:bg-[#B99AFF]/22 text-[#5A31BE] dark:text-[#E5DBFF] font-semibold border border-[#7045D9]/25 dark:border-[#B99AFF]/30'
                          : 'text-[#24163D] dark:text-[#F0ECFF] hover:bg-[#7045D9]/[0.07] dark:hover:bg-[#B99AFF]/[0.11] font-medium border border-transparent'
                      }`}
                    >
                      <Icon
                        size={18}
                        className={isActive ? 'text-[#7045D9] dark:text-[#CBB8FF]' : 'text-[#5B4C7D] dark:text-[#B8AED6]'}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  data-testid="drawer-afford-btn"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setSimulatorOpen(true);
                  }}
                  className="w-full flex items-center gap-3 px-3.5 min-h-[46px] rounded-2xl bg-[#7045D9]/10 dark:bg-[#B99AFF]/15 text-[#5A31BE] dark:text-[#E5DBFF] font-semibold text-sm border border-[#7045D9]/20 dark:border-[#B99AFF]/25 hover:bg-[#7045D9]/15 active:scale-[0.985] transition-[background-color,transform]"
                >
                  <Calculator size={18} className="text-[#7045D9] dark:text-[#CBB8FF]" aria-hidden="true" />
                  <span className="truncate">{t('canIAffordIt')}</span>
                </button>
              </div>
            </section>

            {/* Group 2: Data Management */}
            <section className="sw-drawer-group sw-drawer-group-3 space-y-1.5 pt-3 border-t border-[#24163D]/10 dark:border-white/10 mb-4" aria-label={t('drawerDataManagement', 'Data Management')}>
              <h3 className="px-2 text-[10px] font-bold uppercase tracking-[0.09em] text-[#5B4C7D] dark:text-[#B8AED6]">
                {t('drawerDataManagement', 'Data Management')}
              </h3>
              <button
                type="button"
                data-testid="drawer-csv-btn"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setCsvModalOpen(true);
                }}
                className="w-full flex items-center gap-3 px-3.5 min-h-[44px] rounded-2xl text-[#24163D] dark:text-[#F0ECFF] hover:bg-[#7045D9]/[0.07] dark:hover:bg-[#B99AFF]/[0.11] font-medium text-sm active:scale-[0.985] transition-[background-color,transform]"
              >
                <Upload size={17} className="text-[#5B4C7D] dark:text-[#B8AED6]" aria-hidden="true" />
                <span className="truncate">{t('csvTools', 'CSV import / export')}</span>
              </button>
              <button
                type="button"
                data-testid="drawer-backup-btn"
                onClick={handleOpenBackupSettings}
                className="w-full flex items-center gap-3 px-3.5 min-h-[44px] rounded-2xl text-[#24163D] dark:text-[#F0ECFF] hover:bg-[#7045D9]/[0.07] dark:hover:bg-[#B99AFF]/[0.11] font-medium text-sm active:scale-[0.985] transition-[background-color,transform]"
              >
                <DatabaseBackup size={17} className="text-[#5B4C7D] dark:text-[#B8AED6]" aria-hidden="true" />
                <span className="truncate">{t('drawerBackupRestore', 'Backup & Restore')}</span>
              </button>
            </section>

            <div className="flex-1" />

            {/* Group 3: Support & Experience */}
            <section className="sw-drawer-group sw-drawer-group-4 space-y-2 pt-3 border-t border-[#24163D]/10 dark:border-white/10" aria-label={t('drawerSupport', 'Support & Experience')}>
              <h3 className="px-2 text-[10px] font-bold uppercase tracking-[0.09em] text-[#5B4C7D] dark:text-[#B8AED6]">
                {t('drawerSupport', 'Support & Experience')}
              </h3>
              <button
                type="button"
                data-testid="drawer-tour-btn"
                onClick={() => {
                  setMoreMenuOpen(false);
                  startGuidedTour();
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl sw-btn-ghost font-semibold text-sm min-h-[44px] text-[#5A31BE] dark:text-[#D2BFFF]"
              >
                <Compass size={18} className="text-[#7045D9] dark:text-[#B99AFF]" aria-hidden="true" />
                <span className="truncate">{t('exploreSpendWise', 'Explore SpendWise')}</span>
              </button>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={toggleQuickTheme}
                  className="flex-1 flex items-center justify-center gap-2 min-h-[44px] rounded-xl sw-btn-ghost text-xs font-medium"
                >
                  <span key={isDarkActive ? 'sun-d' : 'moon-d'} className="sw-anim-theme-icon inline-flex">
                    {isDarkActive ? <Sun size={16} /> : <Moon size={16} />}
                  </span>
                  <span>{isDarkActive ? t('light', 'Light') : t('dark', 'Dark')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setShortcutsOpen(true);
                  }}
                  aria-label={t('keyboardShortcuts')}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl sw-btn-ghost"
                >
                  <Keyboard size={16} />
                </button>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

