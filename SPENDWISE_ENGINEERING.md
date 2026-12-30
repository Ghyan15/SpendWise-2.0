# SpendWise Engineering Contract

Persistent engineering contract maintained across SpendWise 2.2 (Phases 1–7).
Every subsequent phase must read this file before making edits and update it upon completion.

## 1. Approved Functionality (Preserve Strictly)
- Integer-based monetary calculation engine (`amountMinor` in minor currency units; never floating-point ledger arithmetic).
- Income and expense management (create, edit, duplicate, bulk select/delete, undo toast, search, filter, sort).
- Budget allocation and monthly carry-over (overall and per-category budgets, copy previous month).
- Subscription tracking and recurring templates (monthly/yearly cycles, paused status, reminder days, mark paid).
- Scheduled renewals, overdue detection, and reminder groups (strictly separating overdue, due today, next 7 days).
- Smart Safe-to-Spend and month-end spending forecasts.
- Financial analytics (range comparisons, category breakdown, budget vs actual, daily heatmap, cumulative trend, subscription burn).
- Savings goals, monthly reserves, and balance adjustments.
- What-If Purchase Simulator (`Can I Afford It?`) and planned purchases.
- Calendar view and date simulation support (`simulatedToday`).
- Natural-language transaction entry and existing voice input functionality.
- CSV import/export (with undo last import) and JSON backup/restore.
- Strictly isolated Personal and Demonstration datasets with local persistence (IndexedDB + `localStorage` fallback).
- Guided demonstration tour, onboarding flow, welcome screen, and session UI restoration.
- Keyboard shortcuts (`Cmd/Ctrl+K`, `N`, `P`, `A`, `?`, `Esc`).
- Multilingual support: English (`en`), Hindi (`hi`), and Gujarati (`gu`).
- Accessibility preferences: Reduced Motion, Reduced Transparency, High Contrast, Lightweight Effects, Color-Blind Friendly palette, Text Size, Increased Spacing, Reading Font, Privacy Mode.

## 2. Architecture Overview
- **Runtime**: React 19 + TypeScript + Vite SPA (port 3000 in dev; `npm run build` for production).
- **State & Persistence**: `src/context/AppContext.tsx` backed by `src/services/storageService.ts` (IndexedDB `spendwise_db_v1` with serialized per-mode write queues and `localStorage` compatibility keys `spendwise_fb_app_prefs` / `spendwise_fb_*`).
- **Financial Engine**: Pure, integer-safe calculation engine in `src/engine/financialEngine.ts` with unit tests in `src/engine/financialEngine.test.ts`.
- **Optical Navigation System (Liquid / Amethyst Glass)**:
  - `src/components/LiquidGlassNav.tsx` — Shared vertical sidebar/rail/drawer and horizontal mobile dock capsule.
  - `src/components/OpticalGlassPreview.tsx` — Interactive live optical swatch in Settings → Appearance.
  - `src/utils/glassOpticsPhysics.ts` — Pure spring, tap-glide, optical uniform, deformation, hit-testing, and pointer ownership rules.
  - `src/utils/glassWebGLRenderer.ts` — WebGL2 refractive lens renderer with offscreen supersampled vector artwork texture and CSS fallback parity.
  - `src/utils/glassLensClock.ts` — Shared `requestAnimationFrame` clock with zero idle rendering, tab-visibility suspension, Reduced Motion snap, and cadence-aware adaptive degradation.
- **Views**: `src/components/views/*` (`OverviewView`, `TransactionsView`, `BudgetsView`, `SubscriptionsView`, `AnalyticsView`, `GoalsView`, `CalendarView`, `SettingsView`).

## 3. Financial Invariants
1. All ledger amounts, budgets, reserves, commitments, and totals are stored and summed as integer minor units (`amountMinor`).
2. `computeMonthSnapshot`, `getReminderGroups`, `getDueNotificationOccurrences`, `calculateFinancialHealthScore`, and `detectInsights` must never read or mutate `dataset.notifications`, `dataset.dismissedNotificationIds`, or `dataset.updatedAt`.
3. Personal and Demo datasets remain strictly isolated across loads, switches, clears, and async writes (`writeChains[mode]` + `activeModeRef` guards).
4. Never silently discard records, reset personal storage, or mutate monetary values during engineering changes.

## 4. Approved Liquid Glass Characteristics (Preserve Strictly)
- Optical WebGL2 refraction, convex center distortion, bevel/specular highlights, lower internal reflection, Fresnel rim glow, subtle motion-reactive chromatic dispersion, and fingertip caustic glow.
- Spring constants (`pos`: 570/42, `size`: 420/37, `lift`: 560/37, `stretch`: 510/33 or 1050/40 during glide, `light`: 210/25, `touchGlow`: 280/30).
- Tap glide curve with single bounded rebound (<= 3.5px overshoot) and seamless retargeting from live frame on rapid reversal.
- Direct-follow dragging with velocity-consistent stretch across 30/60/90/120 Hz.
- Dock footprint broadening between neighboring tabs while reserving outer screen margin.
- Immediate CSS glass lens fallback when WebGL2 is unavailable, lost, degraded to lightweight, or overridden by accessibility flags.

## 5. Accessibility Requirements
- Honor system and in-app `reducedMotion` (instant snap, zero active rAF, zero dispersion/distortion).
- Honor `highContrast`, `reducedTransparency`, and `lightweightEffects` (switch cleanly to lightweight tier; zero dispersion/distortion).
- Preserve keyboard navigation, focus states, ARIA labels, semantic roles, and screen-reader usability.
- Preserve vertical page scrolling and pinch-zoom on mobile touchscreens (no global gesture disabling).

## 6. Phase 1 Engineering Log (SpendWise 2.2)

### Pre-existing Baseline
- `npm run lint` (`tsc --noEmit`): PASS (0 errors).
- `npm run build` (`vite build`): PASS.
- Unit tests (`src/engine/financialEngine.test.ts` + `src/utils/glassOpticsPhysics.test.ts`): PASS (49/49).
- Missing baseline item: `package.json` had no `"test"` script.

### Confirmed Defects Fixed in Phase 1
1. **`glassLensClock.ts` — Healthy 60Hz permanent degradation lockout**: Hardcoded `rawFrameMs < 13` recovery threshold meant a healthy 60Hz display (~16.67ms frames) could never recover once `perfDegraded` tripped, and isolated slow frames permanently accumulated `slowFrameStreak`. Replaced with cadence-aware `AdaptiveFrameMonitor` using baseline refresh inference, streak decay on healthy frames, first-frame-after-resume skipping, and clean hysteresis.
2. **`glassLensClock.ts` — Unprotected `document.hidden` check in `wake()`**: Added `typeof document !== 'undefined'` guard for safe non-DOM usage.
3. **`OpticalGlassPreview.tsx` — WebGL2 context recreation on every prop change**: `useEffect` depended on `syncLayout`, destroying and recompiling WebGL2 context/shaders/buffers on every transparency slider tick, theme toggle, optics mode switch, or label change. Decoupled renderer mount (`mountWebGL` only) from artwork texture sync and frame draws; kept context-loss listener mounted during recovery; subscribed to `glassLensClock.subscribePerfDegraded`; cached `ResizeObserver` dimensions; upgraded pointer handling to single-pointer capture ownership with `blur`/`visibilitychange` cleanup.
4. **`LiquidGlassNav.tsx` — Active gesture leaks on blur/visibility/orientation changes**: Added cleanup listeners so `holding`/`dragging` gestures cancel and settle cleanly on `window.blur`, hidden `visibilitychange`, and genuine `orientationchange`/layout shifts.
5. **`LiquidGlassNav.tsx` — Secondary-page gesture & idle loop gaps**: Initialized visible lens geometry on `onPointerDown` when starting from a secondary page (`s.size === 0`), while ensuring release/cancel without navigation restores hidden `size = 0` and stops the clock. Stopped active clock subscriptions and reset hover/icon/spring state when track hides or has no active slot. Guarded mouse hover and `onPointerLeave` wakes when track is hidden or `s.size === 0`.
6. **`LiquidGlassNav.tsx` — WebGL init failure fallback accuracy & layout shift dedupe**: Tracked `webglInitFailed` state so `resolveOpticalQuality` accurately reports `'lightweight'` if renderer initialization fails despite cached capability probing. Ignored redundant `ResizeObserver`/resize callbacks when track dimensions have not changed.
7. **`glassWebGLRenderer.ts` — Resource cleanup & bounds safety**: Cleaned up partial GL resources and reset `gl = null` on `initGl()` failure; reset `cssW`/`cssH` in `dispose()`; guarded `plusSvg` against zero-size rects; clamped `gl.scissor` to `[0, canvas width/height]`.
8. **`AppContext.tsx` & `storageService.ts` — Redundant synchronous storage writes & unnecessary recomputations**: Debounced `savePreferences` (180ms with `pagehide` and `flushPendingSave` flush); eliminated duplicate synchronous `localStorage.setItem` inside `savePreferences` while keeping `spendwise_fb_app_prefs` boot-script compatibility; narrowed `snapshot`, `reminderGroups`, `dueNotifOccurrences`, and `healthScore` memos to financial slices (excluding `notifications`, `dismissedNotificationIds`, `updatedAt`); wrapped context `value` in `useMemo`.
9. **`AnalyticsView.tsx` — Redundant snapshot recomputation**: Reused existing `snapshot` for `selectedMonthKey` in `monthSnaps` and narrowed memo deps to financial slices; removed unused destructured variables in `cumulativeData`.
10. **`TransactionsView.tsx` — Unbounded DOM row rendering & duplicate passes**: Added progressive rendering window (100 visible rows default, with "Show more" / "Show all" controls) while keeping search, filters, sorting, counts, totals, select-all, bulk delete, and CSV export operating over the full filtered array; combined expense/income totals into a single pass.

### Remaining Limitations
- Full end-to-end automated testing across physical iOS Safari / Android Chrome touch hardware (multi-touch hardware quirks, OS rubber-banding, GPU memory pressure) cannot be simulated inside headless Chromium and remains recommended for manual device QA before public release.
- In `LiquidGlassNav.tsx`, tapping an inactive destination glides on `pointerdown` and briefly settles back on `pointerup` before React commits `onSelect` (approved existing tactile feel; preserved intentionally to avoid disturbing approved responsiveness).

## 7. Phase 2 Engineering Log (SpendWise 2.2)

### Root Causes of Tap-Navigation Glass Freeze Resolved
1. **Mid-flight WebGL artwork texture re-upload (`LiquidGlassNav.tsx`)**: On `pointerdown` and `activeId` updates, `measure()` unconditionally set `textureDirtyRef.current = true`, forcing `getBoundingClientRect` + `getComputedStyle` + 2× canvas redraw + `gl.texImage2D` on frame 1 of tap glides. Added `pendingTextureRefreshRef` and geometry-change detection so `activeId`-only shifts keep existing artwork texture intact during flight and refresh cleanly once `keepAlive` finishes.
2. **Synchronous full-tree view swap (`App.tsx`, `AppContext.tsx`, `Layout.tsx`)**: Kept `activePage` urgent for the Liquid Glass lens while passing `useDeferredValue(activePage)` into a memoized `ActivePageContent` component so destination view rendering is concurrent and interruptible (rapid clicks always land on the latest page). Deferred `window.scrollTo({ top: 0 })` into `requestAnimationFrame`. Memoized `LiquidGlassSidebarNav`, `LiquidGlassBottomCapsule`, `sidebarItems`, `bottomLabels`, and nav callbacks.
3. **Heavy destination view mounts**:
   - `TransactionsView.tsx`: Conditionally mounts **only** desktop table (`md+`) OR mobile card feed (`< md`) via `useIsDesktop()`, cutting DOM creation in half; reduced initial visible window to `50` rows with "Show more" / "Show all".
   - `AnalyticsView.tsx`: Defers secondary Recharts mounts (charts 3, 4, 6, 7) by 1 animation frame via `requestAnimationFrame` with clean unmount cancellation.
   - `OverviewView.tsx`: Narrowed `trendData` memo to financial records (`schemaVersion`, `transactions`, `subscriptions`, `recurringTemplates`, `budgets`, `plannedPurchases`, `savingsGoals`, `customCategories`) and reused `snapshot` for `selectedMonthKey`.
   - `OpticalGlassPreview.tsx`: Deferred secondary WebGL2 context initialization by `320ms` after Settings mounts (CSS glass lens renders immediately on frame 0), cutting the worst headless SwiftShader Settings transition stall from `4784ms` long task (`1562ms` max gap) to `233ms` max gap.
   - Wrapped all 8 views in `React.memo`.

### Approved Brand Identity & Cinematic IntroSplash
- Extracted crisp standalone local brand assets from `/public/assets/aistudio/image_0f9c8d38.png` (without using the full board):
  - `/public/assets/spendwise-logo-mark.png` (512×512 transparent Glass Brain lightbulb + 3 amber rays + amber rupee coin, verified on `#FFFFFF`, `#F4F1FA`, and `#151125`).
  - `/public/assets/spendwise-icon-light.png` & `/public/assets/spendwise-icon-dark.png` (256×256 anti-aliased rounded-square tiles with zero corner leak).
  - `/public/assets/favicon-light-64.png` & `/public/assets/favicon-dark-64.png` (adaptive `prefers-color-scheme` favicons in `index.html`).
- Replaced obsolete folded S-ribbon `BrandMark.tsx` SVG with `<img>` rendering `/assets/spendwise-logo-mark.png` (eager/lazy support, zero layout shift, minimal fallback if load fails).
- Updated tagline to exact approved wording **`The wiser way to spend`** (no trailing period) in `index.html`, `metadata.json`, `WelcomeScreen.tsx`, and `src/i18n/translations.ts` (EN, HI, GU). Zero remaining references to `"Know before you spend"` or `"folded-ribbon"`.
- Upgraded `IntroSplash.tsx` to the ~2.6s cinematic Glass Brain sequence (`bg → coin → sweep → rays → wordmark → tagline → exit`) with hard safety timeout (`3500ms`), Skip button / Esc / Enter / Space, Reduced Motion support, and reliable timer cleanup.

### Privacy by Default & Visual Polish
- Added pure policy helpers in `src/utils/privacyPolicy.ts` (`enforceStartupPrivacy`, `sanitizePreferencesForStorage`, `mergeSessionPreferences`) with unit tests in `src/utils/privacyPolicy.test.ts`.
- Set `DEFAULT_PREFERENCES.privacyMode = true`; forced `privacyMode: true` on `loadPreferences()`, `AppContext` `init()`, `pageshow` (`e.persisted` bfcache restore), and `savePreferences()` disk writes.
- Temporary in-session reveals remain active across internal navigation, theme, language, and preference changes via `mergeSessionPreferences`, and immediately re-mask on refresh/new tab/reopen/bfcache restore.
- Completed masking audit fixes: masked `savingsRatePercent`, `warningItems` utilization %, and Savings Goals preview % in `OverviewView.tsx`, overall & category utilization % in `BudgetsView.tsx`, and before/after category utilization % in `PurchaseSimulatorModal.tsx`.
- Added `color-scheme: dark` to `.dark` in `src/index.css`, fixing harsh white native checkboxes and dark calendar icons on dark-mode forms and tables.

### Phase 2 Remaining Limitations
- Software WebGL2 (headless SwiftShader in Chromium) exhibits higher raw GPU frame times than hardware-accelerated consumer GPUs; true 60/120Hz smoothness on physical iOS/Android devices requires manual device QA.
- Live non-reduced-motion visual inspection of the 2.6s `IntroSplash` choreography on a real display is recommended since headless Chromium defaulted to honoring Reduced Motion during verification.

## 8. Phase 3 Engineering Log (SpendWise 2.2)

### Root Causes of Remaining ~330ms+ Navigation Latency Resolved
1. **Deferred page commit (`src/App.tsx`)**: Removed `useDeferredValue(activePage)` around `<ActivePageContent>` so destination headings and primary content commit directly on click/release instead of stalling behind the gliding lens animation (`commitToFirstContentMs` dropped from 318–668ms to ~47–214ms in dev mode).
2. **Duplicate mount render & sorting overhead (`src/components/views/TransactionsView.tsx`)**: Fixed a mount-firing `useEffect` that immediately bumped `visibleLimit` to `100` (now starts at `36` and only resets when `filterKey` changes after mount); replaced `.localeCompare()` inside `list.sort()` with direct `<`/`>` comparisons; made `visibleIdSet` lazy (`null` when `selectedIds.size === 0`).
3. **Frame-0 chart & multi-month snapshot blocking (`src/components/views/OverviewView.tsx`, `src/components/views/AnalyticsView.tsx`)**: Deferred `OverviewView` Recharts mounts by 1 `requestAnimationFrame` (preserving fixed `h-[200px]` height for zero CLS). On `AnalyticsView`, reused only the precomputed `[snapshot]` on frame 0 and deferred the historical multi-month `computeMonthSnapshot` loop until `chartsReady` (or `tableView`), cutting `Budgets → Analytics` commit time from 318.1ms to 164.4ms (dev) / 188.0ms (prod).
4. **Deferred WebGL2 preview shader init (`src/components/OpticalGlassPreview.tsx`)**: Increased deferred GL init timer from `320ms` to `450ms` so CPU shader compilation on software WebGL2 finishes after the Settings nav glide settles (`Home → Settings` blocking time dropped from `3799ms` to `28ms` dev / `34ms` prod).

### Universal Liquid Glass Design System & Optical Refinement
- **Material tokens & pure config (`src/utils/glassMaterial.ts`, `index.html`, `src/index.css`)**: Added presets `frosted`, `balanced` (default), `crystal`, `custom`, plus CSS custom properties (`--sw-glass-t`, `--sw-glass-blur-scale`, `--sw-glass-refl`, `--sw-glass-refr`, `--sw-glass-depth`, `--sw-glass-mag`, `--sw-card-blur`) applied before first paint in `index.html` and live in `AppContext`. Covered Level 1 (`.sw-card`), Level 2 (`.sw-glass-sidebar`, `.sw-glass-capsule`, `.sw-glass`, `.sw-glass-float`), and Level 3 (optical lens/sliders/switches), plus Reduced Transparency, High Contrast, Lightweight Effects, `@supports not (backdrop-filter)`, and `<1200px` blur caps.
- **Optical refinement (`src/utils/glassOpticsPhysics.ts`, `src/utils/glassWebGLRenderer.ts`)**: Added `'standard'` quality tier (`dprCap: 1.5`, `dispersionStrength: 0`), `GlassOpticalControlsInput` scaling (clamped `magnification <= 1.24x`, `dispersionStrength <= 0.012`), gentle `motionIntensity` scaling in `stepLensSpring`, supersampled artwork cap (`2048px` per dimension) with high-quality smoothing, and zero double-image leakage (`coreTintAlpha: 1`).
- **Customization UI (`src/components/views/SettingsView.tsx`, `src/i18n/translations.ts`)**: Added 4-preset selector (`Frosted`, `Balanced`, `Crystal`, `Custom`), `Reset to defaults`, 7 live sliders (transparency, diffusion/blur, reflection, refraction, optical depth, magnification, motion), and 4-option `Glass Optics` selector (`adaptive`, `enhanced`, `standard`, `lightweight`) independent of animation rate (`Auto`/`60Hz`/`120Hz`). All localized in EN/HI/GU. Preserved `+ Add` button in the mobile dock (reserved for Phase 4).
- **Live zero-teardown preview & visual fix (`src/components/OpticalGlassPreview.tsx`)**: Decoupled `drawFrame` from `syncArtworkAndFrame` so fine-tuning sliders update shader uniforms live without recreating the WebGL2 context or re-uploading artwork. Fixed duplicate/overlapping preview caption text by removing `fillText` inside the canvas and placing the caption cleanly below the lens track (verified visually in light & dark modes).

### Phase 3 Remaining Limitations
- Headless Chromium runs WebGL2 via CPU SwiftShader; real hardware 60/120Hz GPU frame pacing, multi-touch quirks, and GPU memory pressure require physical iOS/Android verification before public release.
- Full-range `AnalyticsView` Recharts mount (multiple SVG charts on frame 1) still produces a ~500ms software-rendered long task on SwiftShader after the page heading commits; consider progressive per-chart mount if needed in a future pass.

## 9. Phase 4 Engineering Log (SpendWise 2.2)

### Key Improvements Implemented
1. **Mobile Bottom Navigation Redesign (`src/components/LiquidGlassNav.tsx`, `src/components/Layout.tsx`)**: Removed the central floating `+ Add` button completely and replaced it with 5 equally distributed destinations in `grid-cols-5`: `Home`, `Transactions`, `Budgets`, `Analytics`, `Settings`. Compact ~60px outer height (`50px` buttons, >=48px touch targets), safe-area insets preserved, and prominent `Add Transaction` CTAs preserved on `Home` and `Transactions`.
2. **Root Cause & Fix — Delayed Typography Bolding During Lens Glide**:
   - *Root cause*: `LiquidGlassNav.tsx` deferred texture refresh via `pendingTextureRefreshRef` on `activeId`-only shifts, `glassWebGLRenderer.ts` painted `600`/`2.3` stroke only onto `activeBtn`, DOM labels relied on React `activePage` + CSS `transition-colors`, and `index.html` loaded discrete weights (`400;500;600;700;800`) instead of a variable font range.
   - *Fix*: Upgraded `Plus Jakarta Sans` in `index.html` to `wght@400..800`. Rendered all destination artwork inside the WebGL lens texture at uniform active weight `600` and stroke `2.28` (eliminating mid-flight `texImage2D` and post-settle snap). Added `computeNavItemEmphasis` (`src/utils/navSync.ts`) running directly inside `renderVisualFrame` every rAF frame to drive DOM `fontWeight` (490→650), `fontVariationSettings`, `color`, `labelScale`, `iconScale`, and SVG `stroke-width` continuously from live lens center. Added invisible `aria-hidden` `font-semibold` single-cell grid spacers (`data-nav-spacer="true"`, skipped by canvas painter) for 0px layout shift across EN/HI/GU. Added `document.fonts` `loadingdone` cache invalidation.
3. **Mobile Header, Adaptive Sidebar & Drawer Stability (`src/components/Layout.tsx`, `src/components/views/SettingsView.tsx`, `src/context/AppContext.tsx`)**:
   - Mobile top header keeps `Menu` on root dock screens and swaps contextually to `Back` on secondary pages (`subscriptions`, `calendar`, `goals`) and category drill-downs while preserving history. Displays SpendWise brand, Search, Notifications, Privacy Mode, Light/Dark toggle (now visible on mobile too), compact secondary month row, and crisp pressed feedback.
   - Desktop sidebar (`>=1200px`) supports persisted `Auto` (auto-collapses when clicking into `<main>`, never while hovered/focused inside `<aside>`, auto-expands on pointer enter), `Pinned Expanded` (`expanded`), and `Compact` (`compact`) via Settings → Appearance (`Sidebar behaviour`). Tablet (`768–1199px`) runs as an independent compact collapsible rail.
   - Mobile drawer (`<768px`) is independent of desktop preferences, adds body scroll lock, focus restoration to `phone-menu-btn`, `e.target === e.currentTarget` backdrop dismissal, `Escape` handling, and no longer closes when tapping the already-active page or toggling theme inside the drawer.
4. **Opaque Cinematic Launch & Session-Aware Detection (`index.html`, `src/index.css`, `src/components/IntroSplash.tsx`, `src/utils/launchDetection.ts`, `src/App.tsx`)**:
   - Added pre-React opaque `#sw-boot-splash` (`data-sw-boot="intro"` set in `<head>` only on fresh launches) matching `IntroSplash` light pearl lavender (`#F4F0FF`) and dark midnight plum (`#0E081D`), completely independent of `--sw-glass-t`.
   - Kept approved Glass Brain emblem, 3 amber rays, amber rupee coin, and exact tagline `The wiser way to spend` with ~0–2.9s sequence, Skip/Esc/Enter/Space, Reduced Motion snap, `inert` on app shell behind intro, init-loading continuation, and retry card on init error.
   - Cached launch decision once per JS document (`getDocumentLaunchDecision`) for Strict Mode safety; skips intro on `reload`, `back_forward`/bfcache, existing `sw_intro_session_v1`/`sw_session_v1`, and `?autostart=1`.
5. **Guided Tour Anchors**: Added `data-tour` attributes (`nav-capsule`, `nav-lens`, `nav-home`, `nav-transactions`, `nav-budgets`, `nav-analytics`, `nav-settings`, `header-privacy` preserving `privacy-btn`, `header-theme`, `header-search`, `header-notifications`) and `data-tour-preview-ready="true"` on the dock track.

### Phase 4 Remaining Limitations
- Browser tab duplication in Chrome/Edge clones `sessionStorage`, so a duplicated tab behaves as an existing session and skips the intro rather than replaying it.
- Private browsing modes with disabled `sessionStorage` fall back gracefully without crashing, though refresh suppression then relies on Navigation Timing API (`type === 'reload'`).
- The WebGL `<canvas>` intentionally extends `20px` beyond the dock track bounds (`LENS_CANVAS_PAD_PX = 20`, `pointer-events: none`) so shadows and stretch never clip; `dock.scrollWidth > dock.clientWidth` reflects this padded overlay only (page `overflowX` is `false`).
- Physical iOS/Android hardware touch, safe-area inset, and 60/120Hz GPU smoothness verification remain recommended before public release.

## 10. Phase 5 Engineering Log (SpendWise 2.2)

### Key Improvements Implemented
1. **Mobile Navigation Label Refinement (`src/i18n/translations.ts`, `src/components/Layout.tsx`)**: Renamed mobile dock presentation label `"Transactions"` → `"Activity"` (`nav_activity`: EN `Activity`, HI `गतिविधि`, GU `પ્રવૃત્તિ`). Strictly presentation-only: desktop/tablet sidebar keeps `"Transactions"`, route ID remains `'transactions'`, and Transactions page heading/features remain unchanged. Verified equal `70.4px` widths, uniform `10px` font size, and zero clipping across `320×640`, `375×667`, `390×844`, `430×932`, `844×390`, EN, HI, and GU.
2. **Simplified Secondary-Only Mobile Sidebar (`src/components/Layout.tsx`, `src/components/views/SettingsView.tsx`)**: Removed all duplicate primary dock links (`Home`, `Activity`/`Transactions`, `Budgets`, `Analytics`, `Settings`) from the mobile drawer (`<768px`) and reorganized it into: compact `Workspace` card (Demo/Personal badge honoring Privacy Mode + Exit Demo action when in demo mode), `Financial Tools` (`Savings Goals`, `Subscriptions`, `Calendar`, `Can I Afford It?`), `Data Management` (`CSV import / export`, `Backup & Restore` linked to `#sw-data-management` in Settings), and `Support & Experience` (`Explore SpendWise`, Light/Dark toggle, Keyboard Shortcuts). Added staggered group entrance, subtle background shell depth separation (`scale(0.985)` when open), exit-aware unmount via `useAnimatedPresence`, and horizontal **swipe-to-dismiss** via `shouldSwipeDismissDrawer` (rejects vertical scrolling and browser edge-back zone).
3. **Universal Motion Design System (`src/utils/motion.ts`, `src/utils/motion.test.ts`, `src/hooks/useAnimatedPresence.ts`, `src/index.css`)**: Added centralized motion tokens (`MOTION_DURATION`, `MOTION_EASE`, `MOTION_SPRING`), pure helpers (`computeTransitionMs`, `interpolateMinorDisplay`, `shouldAnimateAmountChange`, `shouldSwipeDismissDrawer`, `isMobilePrimaryDestination`), reusable exit-aware presence hook, and GPU-composited `transform`/`opacity` keyframes covering pages, drawers, bottom sheets, modals, popovers, toasts, buttons, interactive cards, bell unread badge pop, and theme toggle icon rotation. Scoped short-lived `html.sw-theme-transitioning` palette crossfade (~210ms) disabled under Reduced Motion.
4. **Polished Overlays, Page Transitions, Amounts & Charts**:
   - `NotificationsDrawer.tsx`: Desktop top-right anchored popover (`origin-top-right`) + mobile bottom-sheet slide-up, animated exit, Privacy Mode masking strictly preserved.
   - `GlobalSearchModal.tsx`: Smooth enter/exit, `useDeferredValue(query)`, immediate input focus without animation delay, `dvh` mobile keyboard safety.
   - `TransactionModal.tsx`: Mobile bottom-sheet / desktop slide-over enter/exit, immediate focus on `#sw-tx-amount`, existing validation & `submittingRef` duplicate-submit guard preserved.
   - `ToastHost.tsx`, `ShortcutsModal.tsx`, `PurchaseSimulatorModal.tsx`, `CsvImportModal.tsx`: Exit-aware enter/exit transitions with outgoing toast text caching.
   - `Layout.tsx`: Subtle compositor-friendly `<div key={activePage} className="sw-anim-page-in">` wrapper around main content without unmounting navigation bars or re-running on data updates.
   - `Amount.tsx`: Presentation-only smooth interpolation strictly when `minor` updates **while already mounted** (never on initial mount/tab visit), disabled completely in Privacy Mode and Reduced Motion, snapping cleanly to exact integer minor units.
   - `OverviewView.tsx` & `AnalyticsView.tsx`: Tightened Recharts `animationDuration` to `280ms` while keeping `isAnimationActive` tied to `!effectiveReducedMotion`.
5. **Floating Panel Legibility Refinement (`src/index.css`)**: Visual screenshot inspection caught subtle background text bleed-through behind `.sw-glass-float` panels; introduced `--sw-float-bg` (`rgba(255,255,255,0.90)` light / `rgba(26,20,48,0.90)` dark at default transparency) preserving Amethyst Liquid Glass sheen while making drawer and notification copy crisp and effortlessly readable.
6. **Phase 6 Guided Tour Preview Readiness (`src/components/LiquidGlassNav.tsx`)**: Added non-destructive `sw:lens-preview` event listener using existing `startLensGlide` so Phase 6 can smoothly preview dock destinations without navigating or altering app state.

### Phase 5 Remaining Limitations
- Physical iOS/Android hardware touch swipe feel, software keyboard height shifts, and 60/120Hz GPU pacing require manual device QA before public release.
- Notifications percentage string (`82.16% of your monthly budget is used`) remains visible in existing notification template copy while currency amounts are strictly masked (`₹••••`) under Privacy Mode; full notification copy masking policy refinement can be addressed if desired in a subsequent phase.

## 11. Phase 6 Engineering Log (SpendWise 2.2)

### Key Improvements Implemented
1. **Intelligent Feature Focus & Placement Engine (`src/utils/tourEngine.ts`, `src/utils/tourEngine.test.ts`)**:
   - Pure framework-free engine aligned strictly to app breakpoints (`mobile <768px`, `tablet 768–1199px`, `desktop >=1200px`).
   - Provides `resolveVisibleTourTarget` (skips hidden/zero-size/`opacity:0` responsive duplicates), `isRectMostlyVisibleInViewport` (visibility gate before marking explored), `computeSpotlightRect` (bypasses chrome clipping when `targetKind` is `'navigation'` or `'header'`), `getTourScrollBlock`, `chooseTourCardPlacement` (mobile upper/lower adaptive sheet; tablet/desktop 4-sided scoring clamped strictly inside `visualViewport`), and `buildLiquidGlassPreviewSequence`.
2. **Adaptive Liquid Glass Navigation Showcase (`src/components/GuidedTour.tsx`, `src/components/LiquidGlassNav.tsx`, `src/components/Layout.tsx`)**:
   - Replaced erroneous `inn_i_glass` target (`dashboard-hero`) with dynamic visible Liquid Glass navigation targeting: mobile `nav-capsule` (`<768px`, inset pill ring), tablet `nav-rail-glass` (`768–1199px`), and desktop `nav-sidebar-glass` (`>=1200px`).
   - Added axis-filtered non-destructive `sw:lens-preview` listener to `LiquidGlassSidebarNav` (matching `LiquidGlassBottomCapsule`) and temporary `sw:tour-lock-sidebar` handling in `Layout.tsx` so desktop sidebar remains expanded during the showcase without mutating persisted user preferences, restoring exact prior state afterward.
   - Automatic single non-destructive glide preview on focus plus **Replay Motion** button; immediately cancels on pointer/keyboard/visibility change/exit. Skips animated preview and displays a clear static description under Reduced Motion, High Contrast, Reduced Transparency, or Lightweight Effects. Avoids any native Apple API or guaranteed 120 FPS claims.
3. **Complete Split Settings & Privacy Showcase (`src/components/views/SettingsView.tsx`, `src/components/GuidedTour.tsx`, `src/i18n/translations.ts`)**:
   - Added dedicated inner anchors `settings-theme` and `settings-glass-custom` alongside `settings-language`, `settings-accessibility`, and header `privacy-btn`.
   - Split the old clipped `settings-showcase` wrapper into individual crisp steps (`inn_g_appearance`, `inn_g_glass_custom`, `inn_g_language`, `inn_g_accessibility`, `inn_h_privacy`) while preserving backward-compatible `inn_g_personalization` explored marking and Privacy by Default explanation.
   - Strictly preserved zero `interactiveAction` / no `"Try this feature now"` button on `inn_a_simulator` (What-If Purchase Simulator).
4. **Cancellable Guided Tour Runtime & Grouped Completion Summary (`src/components/GuidedTour.tsx`)**:
   - Uses monotonic `runIdRef` cancellation, `ResizeObserver`, `visualViewport` listeners, scroll tracking, immediate frame-0 detection for already-mounted/fixed targets, bounded retry fallback (`tour_target_unavailable` without falsely marking explored), smooth non-conflicting enter animations, and pinned `Previous` / `Continue` / `Finish` / `Skip` controls.
   - Fixed a `translate-y-0` vs `-translate-y-1/2` CSS conflict on the completion dialog by centering via a dedicated flex container; grouped completion summary clearly covers `8 Mandatory Requirements`, `Beyond the Requirements`, `Customization & Accessibility`, and `Product Differentiators` with internal scroll, `Restart Tour`, `Exit Demo` (when in demo mode), and `Explore SpendWise`.
5. **Localized EN / HI / GU Copy (`src/i18n/translations.ts`)**: Added localized copy for all split Settings substeps, Adaptive Liquid Glass navigation showcase, `Replay Motion`, static fallback note, unavailable target note, and grouped completion headings.

### Phase 6 Remaining Limitations
- Very large full-viewport sections (`calendar-section` on desktop `1440×900`) naturally overlap the floating tour card footprint in the corner while remaining scrollable and readable behind/around the card.
- Physical iOS/Android hardware touch, software keyboard `visualViewport` shifts, and real-GPU 60/120Hz motion smoothness remain recommended for manual QA before public release.


## 12. Final Master Refinement V2 Engineering Log (Phase 6 & 7 Combined)

### Key Improvements Implemented
1. **Scroll-Responsive Mobile Liquid Glass Navigation (`src/utils/adaptiveNav.ts`, `src/utils/adaptiveNav.test.ts`, `src/components/LiquidGlassNav.tsx`)**:
   - Implemented pure scroll-direction hysteresis state machine (`stepScrollNavDirection`: `collapseAfterPx: 30`, `expandAfterPx: 16`, `topRestorePx: 28`, `jitterIgnorePx: 2`, `minScrollableRangePx: 80`), clamping elastic overscroll and suspending during modals, drawers, `<aside>`, `[data-sidebar-portal="true"]`, `<select>`, dragging, and guided tour playback.
   - Added continuous calm spring (`stepBubbleSpring`) and synchronized geometry calculator (`computeAdaptiveCapsuleGeometry`) scaling outer capsule height (`58px → 48px`), width (`~87%`), padding, label opacity/max-height, and subtle outer tension stretch while guaranteeing `>= 44px` touch targets on all 5 destinations (`Home`, `Activity`, `Budgets`, `Analytics`, `Settings`) with centered alignment.
   - Single-tap safety: tapping a compact destination immediately expands while preserving `pressedDestRef.current` so the user's intended destination commits on the very first tap.
   - Added WebGL2 artwork texture throttling inside `syncCompactGeometry` (rebuilds only on meaningful opacity/height deltas or exact `0`/`1` settle) and fixed `GlassWebGLRenderer.syncArtworkTexture` to honor ancestor opacity and `overflow: hidden` clipping so labels fade smoothly inside the refracting lens with zero ghost text.
2. **Outer Glass Optics Feasibility Decision (Section 2A)**:
   - Cross-browser live refraction of arbitrary scrolling DOM behind a `position: fixed` bar cannot be achieved reliably in WebKit/Chromium without per-frame DOM screenshots (forbidden for performance/privacy) or unstable SVG `backdrop-filter: url(#...)`.
   - Shipped safe zero-capture GPU-composited outer glass optics (`::before` curved specular highlight + `::after` Fresnel rim/edge glow driven by `--sw-capsule-p`, `--sw-capsule-spec`, `--sw-capsule-fresnel`, `--sw-capsule-thick`), automatically disabled under Reduced Transparency, High Contrast, and Lightweight Effects.
3. **Intelligent Auto-Collapsing Sidebar (`src/components/Layout.tsx`)**:
   - Retained persisted `Auto` / `Pinned Expanded` / `Compact` modes.
   - In `Auto` mode (desktop `>=1200px`) and tablet expanded rail (`768–1199px`), collapses cleanly on outside click (deferred past target `onClick` so layout shift never swallows the user's first click), keyboard `focusin` leaving the sidebar (when no pointer gesture is active), or intentional main-content scroll (`>=24px`). Protects `<aside>`, `[data-sidebar-portal="true"]`, `[role="dialog"]`, and `tourLockSidebar`.
   - Calm `360ms cubic-bezier(0.22, 1, 0.36, 1)` width & main padding transition (`motion-reduce:transition-none`).
4. **10-Step Adaptive Liquid Glass Guided Demonstration (`src/components/GuidedTour.tsx`)**:
   - Locks mobile scroll-responsive capsule resizing whenever the tour is open (`sw:capsule-state` `lock` / `unlock` / `expand`).
   - Mobile `inn_i_glass` runs the calm non-destructive sequence: normal → glide Activity → Budgets → Analytics → elastic recovery to `activeDest` → contract to compact liquid bubble → pause → expand back → restore selection & unlock.
   - Immediate cancellation on `pointerdown`, `keydown`, `visibilitychange`, Back, Continue, Skip, Escape, or unmount. Preserves zero `"Try this feature now"` button on What-If Purchase Simulator (`inn_a_simulator`).
5. **Universal Calm Motion System (`src/utils/motion.ts`, `src/utils/motion.test.ts`, `src/index.css`)**:
   - Aligned durations to V2 calm bands: `micro: 120`, `button: 140`, `tooltip: 180`, `dropdown: 240`, `page: 240`, `notification: 320`, `toast: 260`, `modal: 320`, `sidebar: 360`, `capsule: 380`, `sheet: 340`, `theme: 380`, `amount: 260`.

### Bugs Caught & Fixed During V2 Verification
- **First-click layout shift swallowing desktop `+ Add Transaction`**: Synchronous `pointerdown` auto-collapse shifted `<main>` left by ~176px before `click` fired. Fixed by deferring outside collapse to bubble `click` + keyboard-only `focusin`.
- **Ghost `"Home"` label inside compact WebGL2 lens**: `GlassWebGLRenderer` checked `opacity === '0'` only on the inner label `<span>` instead of walking ancestor wrapper opacity/clipping. Fixed by multiplying ancestor opacity, checking hidden `height < 2` clipping, applying `ctx.globalAlpha`, and triggering exact texture rebuilds on settle.

## 13. Final Performance & Stability Update Engineering Log (120Hz-Ready Pipeline)

### Root Causes of Choppy Compact Mobile Dock Animation
1. Per-frame layout writes (`width`, `height`, `padding`, `gap`, `maxHeight`) plus `6× getBoundingClientRect()` forced synchronous layouts during every contraction/expansion frame.
2. Animating `backdrop-filter: blur(calc(...))` and `box-shadow` spread/blur kernels forced GPU blur-kernel rebuilds every frame.
3. Resizing the WebGL `<canvas>` drawing buffer (`47` reallocations across 20 transitions) and re-uploading `gl.texImage2D` textures mid-animation.
4. Running a duplicate independent `requestAnimationFrame` loop instead of sharing the display-synchronized `glassLensClock`.
5. Uncoalesced `scroll` listener querying the DOM up to 120×/sec, plus React `setIsCompactState` re-renders on frame 0.

### Architectural Redesign Implemented
1. **Compositor-Only Shell (`src/index.css`, `src/components/LiquidGlassNav.tsx`)**:
   - Kept `.sw-glass-capsule` at a fixed outer hit-test box (`58px` height) and moved the visible pill into a dedicated GPU-composited `.sw-capsule-shell` (`transform: scale3d(...)`, static `backdrop-filter`, static `box-shadow`, `::before` curved specular & `::after` Fresnel rim animating strictly `opacity`).
   - Removed all layout writes, `getBoundingClientRect()` calls, and React state updates from the animation hot path (DOM `data-compact` / `data-capsule-compact` written directly).
   - Cached `lastStrokeRef` / `lastWeightRef` to avoid redundant SVG/style attribute writes.
2. **Dual-Texture Zero-Upload WebGL2 Shader (`src/utils/glassWebGLRenderer.ts`)**:
   - Added persistent offscreen `labelCanvas` / `labelTexture` (`uLabelTex`) allocated once alongside `uTex` and uploaded only on mount/resize/theme/font change (zero uploads during scroll or contraction).
   - Added compact shader uniforms (`uHasCompactMode`, `uCompactScaleX`, `uCompactSlotW`, `uCompactIconShiftY`, `uCompactLabelOpacity`, `uCompactLabelShiftY`) shifting each of the 5 slots symmetrically with `1.00×` unscaled vector sharpness and fading `uLabelTex` smoothly with zero ghost text.
   - Kept subtle radial background wash horizontally symmetric so slot shifts show zero gradient seam.
   - Scoped `uHasCompactMode` strictly to the mobile dock (`frame.compact`); sidebar, tablet rail, and Settings preview remain untouched.
3. **Unified Display-Synchronized Clock & Coalesced Scroll (`src/components/LiquidGlassNav.tsx`)**:
   - Replaced `LiquidGlassBottomCapsule`'s independent rAF loop with `glassLensClock.subscribe(...)`, honoring `Auto` / `60Hz` / `120Hz` / Reduced Motion, pausing when `document.hidden`, and smoothly reversing mid-animation while preserving progress & velocity.
   - Coalesced passive `scroll` listener to at most 1 `requestAnimationFrame` read per display frame.
4. **Confirmed Defects Caught & Fixed During Verification**:
   - **Double-transform on compact texture capture (`src/utils/glassWebGLRenderer.ts`)**: Visually inspecting `v3-mobile-dock-compact.png` caught the WebGL `Home` icon shifted down-right when `syncArtworkTexture` ran while compact inline transforms were active. Fixed by temporarily neutralizing inline `transform` on button descendants inside a `try/finally` block during offscreen capture so `uTex` / `uLabelTex` always capture exact `1.00×` resting coordinates (verified in light & dark modes).
   - **Recharts resize overflow (`src/components/views/OverviewView.tsx`, `src/components/views/AnalyticsView.tsx`)**: The 14-viewport descending resize sweep (`2560px → 320px`) caught stale Recharts SVG widths overflowing cards horizontally. Added `overflow-hidden` to every chart wrapper and `minWidth={0}` to every `<ResponsiveContainer>` (verified `0` overflow across all 14 viewports).

### App-Wide Stability Audit
- Confirmed `0` occurrences of `setInterval`, `window.alert`, `window.open`, and `dangerouslySetInnerHTML`.
- Verified `Amount.tsx` rAF cleanup on unmount, strict privacy masking (`aria-label="Hidden amount"`), and zero animation on mount or under Reduced Motion.
- Confirmed `computeMonthSnapshot`, `simulatePurchase`, and `calculateFinancialHealthScore` produce `31/31` finite numeric outputs with `0` `NaN`/`Infinity` errors at 200 / 1,000 / 5,000 transactions.

