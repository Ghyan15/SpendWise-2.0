# SpendWise Regression Log

Tracks baseline status, regression tests, and actual verified checks across SpendWise 2.2 phases.
Never mark an unverified assumption as PASS.

## Baseline (Pre-Phase 1)
- Date: 2026-12-29
- `npm run lint` (`tsc --noEmit`): **PASS** (exit 0)
- `npm run build` (`vite build`): **PASS** (exit 0)
- Existing unit tests (`src/engine/financialEngine.test.ts`, `src/utils/glassOpticsPhysics.test.ts`): **PASS** (49/49 passing)
- `npm test` script in `package.json`: **MISSING** (added in Phase 1)

## Regression Test Suites
- `src/engine/financialEngine.test.ts`: Integer money arithmetic, carry-over budgets, subscriptions/renewals, Safe-to-Spend, forecasts, health score, insights, purchase simulator, NLP parsing.
- `src/utils/glassOpticsPhysics.test.ts`: Optical tier resolution, optical uniforms, spring convergence, refresh-rate consistency (30/60/90/120 Hz), fast release bounds, chromatic dispersion, convex distortion, dock footprint broadening, tap glide & retargeting, pointer capture-transfer cancellation, click suppression, hit testing, secondary-page cancel reset.
- `src/utils/glassLensClock.test.ts` *(added in Phase 1)*: Cadence-aware adaptive frame monitoring (60Hz / 90Hz / 120Hz), transient spike immunity, sustained overload degradation, healthy 60Hz/90Hz hysteresis recovery, first-frame-after-resume skipping, no oscillation.

## Phase 1 Verification Status
- `npm test`: **PASS** (56/56 tests, 0 failures, 0 skipped, ~847ms)
  - `src/engine/financialEngine.test.ts`: PASS
  - `src/utils/glassLensClock.test.ts`: PASS (4/4 new tests)
  - `src/utils/glassOpticsPhysics.test.ts`: PASS (includes 3 new Phase 1 regression tests)
- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors)
- `npm run build` (`vite build`): **PASS**
- Browser verification (`playwright-cli` headless Chromium, `?autostart=1`):
  - Desktop `1440×900` (Overview → Transactions → Analytics → Settings, transparency slider `25` → `80`): **PASS** — `OpticalGlassPreview` canvas DOM node preserved (`sameCanvasNode: true`, `quality: "enhanced"`), 0 console errors, 0 warnings.
  - Mobile `390×844` Overview dock: **PASS** — WebGL2 lens active (`canvasWebgl: "true"`, `canvasOpacity: "1"`, `lensOpacity: "0"` fallback hidden), 0 console errors, 0 warnings.
  - Mobile `390×844` secondary page (`Settings` via drawer): **PASS** — dock lens cleanly hidden (`lensWidth: "0px"`, `lensOpacity: "0"`, `lensState: "resting"`, `canvasState: "resting"`), 0 console errors, 0 warnings.

### Phase 1 Readiness Status
**PASS** — All confirmed Phase 1 defects fixed, unit/build/type checks green, and real browser checks verified without regressions.

## Phase 2 Verification Status
- `npm test`: **PASS** (61/61 tests, 0 failures, 0 skipped, ~968ms)
  - `src/engine/financialEngine.test.ts`: PASS
  - `src/utils/glassLensClock.test.ts`: PASS
  - `src/utils/glassOpticsPhysics.test.ts`: PASS
  - `src/utils/privacyPolicy.test.ts` *(added in Phase 2)*: PASS (5/5 tests)
- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors)
- `npm run build` (`vite build`): **PASS**
- Obsolete brand string scan (`Know before you spend|folded-ribbon|Spend wiser\. Be wiser|swIntroVeil`): **PASS** (0 matches)
- Extracted asset visual verification (`.playwright-cli/brand_assets_check.png`, `.playwright-cli/brand_tiles_check.png`):
  - `spendwise-logo-mark.png` (transparent 512×512): **PASS** on `#FFFFFF`, `#F4F1FA`, `#151125` — zero halo, zero wordmark leak, intact coin/rays/sulci.
  - `spendwise-icon-light.png` / `spendwise-icon-dark.png` (rounded-square 256×256): **PASS** on light & dark backgrounds — clean AA corners, zero dark corner leak.
- Browser verification (`playwright-cli` headless Chromium):
  - Privacy by Default desktop `1440×900` (`?autostart=1`): **PASS** — boots masked (`aria-pressed="true"`, zero raw `₹` numbers, `••%` utilization/savings rate); reveal persists across `Home → Transactions → Analytics` (`eyeAfterNav: "false"`); reload immediately re-masks (`afterReloadPressed: "true"`, `afterReloadRawRupee: false`).
  - Privacy by Default mobile `390×844` (`?autostart=1`): **PASS** — `privacyStillMaskedOnPhone: 102`, `hasRawRupee: false`, `desktopTableMountedOnPhone: 0`.
  - Persistent Liquid Glass navigation nodes: **PASS** — `sameNav: true`, `sameCanvas: true` on desktop; `sameDock: true`, `sameCanvas: true` on mobile; rapid clicks (`transactions → budgets → analytics → transactions`) landed accurately on `"Transactions"`.
  - Settings transition optimization (`OpticalGlassPreview` 320ms WebGL2 defer): max frame gap reduced from `1562.2ms` (`4784ms` longtask) to `233.3ms` in software SwiftShader.
  - Dark mode visual polish (`p2-dark-tx-settled.png`): **PASS** — `color-scheme: dark` fixed native checkboxes & date icons; bright lavender sidebar text (`rgb(220, 213, 242)`).
  - Console errors/warnings: **0 errors, 0 warnings**.
  - Note: Headless Chromium honored Reduced Motion during cold launch, so `IntroSplash` auto-completed cleanly without blocking. Non-reduced-motion live playback on physical hardware remains recommended for manual QA.

### Phase 2 Readiness Status
**PASS** — Navigation stutter root causes resolved without altering approved Liquid Glass physics, approved Glass Brain brand identity & exact tagline implemented, Privacy by Default enforced and verified across views/reloads, all 61 unit tests, lint, build, and browser checks passing. Ready for Phase 3.

## Phase 3 Verification Status
- `npm test`: **PASS** (72/72 tests, 0 failures, 0 skipped, ~984ms)
  - `src/engine/financialEngine.test.ts`: **PASS**
  - `src/utils/glassLensClock.test.ts`: **PASS**
  - `src/utils/glassMaterial.test.ts` *(added in Phase 3)*: **PASS** (8/8 tests)
  - `src/utils/glassOpticsPhysics.test.ts`: **PASS** (includes 3 new Phase 3 tests for `standard` tier, `glassControls` clamping `<= 1.24x`/`<= 0.012`, and `motionIntensity`)
  - `src/utils/privacyPolicy.test.ts`: **PASS**
- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors)
- `npm run build` (`vite build`): **PASS** (`dist/assets/index-*.js` 1,634.51 kB / gzip 434.70 kB, CSS 91.53 kB / gzip 15.79 kB)

### Navigation Latency Comparison (1440×900, `reducedMotion: "no-preference"`, headless Chromium SwiftShader)
| Leg | Pre-Phase 3 Dev (`commitToFirstContentMs`) | Post-Phase 3 Dev (`commitToFirstContentMs`) | Post-Phase 3 Prod (`commitToFirstContentMs`) | Pre→Post Dev Blocking ms |
|---|---:|---:|---:|---:|
| `Home → Transactions` | 367.8 ms | 130.8 ms (run 1) / 224.9 ms (run 2) | 226.1 ms | 474 → 83–179 ms |
| `Transactions → Budgets` | 667.8 ms | 47.4 ms (run 1) / 75.6 ms (run 2) | 80.1 ms | 182 → 0–27 ms |
| `Budgets → Analytics` | 318.1 ms | 213.7 ms (run 1) / 164.4 ms (run 2) | 188.0 ms | 587 → 633–701 ms *(SVG chart mount on rAF+1)* |
| `Analytics → Home` | null (starved rAF) | 63.2 ms (run 1) / 61.8 ms (run 2) | 87.3 ms | 222 → 62–64 ms |
| `Home → Settings` | 665.1 ms | 56.0 ms (run 1) / 75.5 ms (run 2) | 82.2 ms | 3799 → 8–28 ms |

### Synthetic Stress Test (`Transactions`, production build `vite preview`)
| Tx Count | `commitToFirstContentMs` | `filterDispatchMs` (`"entry 42"`) | `domRows` (filtered) | `maxFrameGapMs` | Status |
|---:|---:|---:|---:|---:|---|
| 200 | 134.6 ms | 14.1 ms | 2 | 400.1 ms | **PASS** |
| 1000 | 0.0 ms *(post-filter reload)* | 44.4 ms | 22 | 16.8 ms | **PASS** |
| 5000 | 0.1 ms *(post-filter reload)* | 131.1 ms | 63 | 16.8 ms | **PASS** |

*Note: Dev-mode unfiltered 200/1000/5000 checks also confirmed `visibleLimit: 36` cap (`renderedDomRows`: 51 / 40 / 37 incl. date headers) and filter dispatch times of 17.3 / 43.7 / 119.0 ms.*

### Functional, Visual, Accessibility & Fallback Matrix
| Check | Result | Notes |
|---|---|---|
| Privacy Mode default on cold reload | **PASS** | `privacyMaskedByDefault: true` (`•••`) |
| Presets (`Frosted`, `Crystal`, `Balanced`, `Custom`) | **PASS** | Live `--sw-glass-t` / `--sw-glass-blur-scale` update & `Reset to defaults` verified |
| Live slider drag zero GL teardown | **PASS** | `sidebarCanvasSame: true`, `previewCanvasSame: true` |
| `standard` & `lightweight` quality tiers | **PASS** | `data-resolved-quality="standard"` / `"lightweight"` verified on sidebar & preview |
| Rapid nav (`budgets → analytics → overview`) | **PASS** | Latest destination (`overview`) won cleanly |
| Mobile `390×844` dock drag + outside cancel + `+ Add` | **PASS** | Cancel restored `overview`; drag-drop selected `transactions`; `+ Add` preserved |
| Tablet `768×1024` & Landscape `844×390` overflow | **PASS** | `overflow: false` on both |
| Reduced Motion emulation | **PASS** | `rootReducedMotion: true` |
| Visual inspection (Light/Dark Settings preview & Mobile dock) | **PASS** | Fixed overlapping caption in `OpticalGlassPreview`; verified clean grid refraction & crisp icons |
| Console errors (dev & prod) | **PASS** | `0` console errors |
| Physical iOS/Android 60/120Hz GPU & touch QA | **UNVERIFIED** | Headless Chromium uses CPU SwiftShader; manual device QA recommended |

### Phase 3 Readiness Status
**PASS** — Navigation commit latency dramatically reduced, Universal Liquid Glass design system & optical controls implemented and visually verified without double-ghosting or GL teardown, all 72 unit tests, lint, build, stress checks, and mobile/desktop browser checks passing. Ready for Phase 4 (do not start until requested).

## Phase 4 Verification Status
- `npm test`: **PASS** (82/82 tests, 0 failures, 0 skipped, ~1004ms)
  - `src/utils/launchDetection.test.ts` *(added in Phase 4)*: **PASS** (6/6 tests)
  - `src/utils/navSync.test.ts` *(added in Phase 4)*: **PASS** (4/4 tests; tuned cross-tab transition band so midpoint smoothly interpolates weight/color)
  - All Phase 1–3 suites (`financialEngine`, `glassLensClock`, `glassMaterial`, `glassOpticsPhysics`, `privacyPolicy`): **PASS**
- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors)
- `npm run build` (`vite build`): **PASS**

### Phase 4 Browser & Visual Verification Matrix (`playwright-cli` headless Chromium)
| Check | Result | Actual Observed Evidence |
|---|---|---|
| 5-tab mobile dock (no `+ Add`) | **PASS** | `dockCount: 5`, `["overview","transactions","budgets","analytics","settings"]`, `height: 60px`, `addBtnPresent: false`, `Add Transaction` present on `Home` & `Transactions` |
| Continuous typography sync (zero delayed bolding) | **PASS** | Mid-drag over `Transactions` (while `overview` still active): `Transactions` weight `650` / `rgb(90, 49, 190)` / stroke `2.28`, `Home` `490`; over `Settings` before release: `650`; post-release & post-settle identical (`650`, zero snap) |
| Drag cancel gesture | **PASS** | Dragging outside dock above and releasing kept `activePage: "overview"` |
| Mobile top header + Light/Dark toggle | **PASS** | Menu, Brand, Search, Notifications, Privacy (`aria-pressed="true"`), and Theme toggle all visible on `390×844` light & dark; contextual `Back` swaps in on `Goals` and returns to `Transactions` with `Menu` restored |
| Mobile drawer stability | **PASS** | Scroll lock active (`overflow: hidden`), stays open on same-page tap (`transactions`) & internal theme toggle, closes on navigating to `goals` and on `Escape` (unlocks scroll & restores focus to `phone-menu-btn`) |
| Desktop `Auto` / `Expanded` / `Compact` + Tablet rail | **PASS** | `compactW: 72`, `expandedW: 248`, `autoCollapsedW: 72` (click in `<main>`), `autoHoverW: 248` (hover sidebar), `tabletW: 72` (independent rail even when desktop pinned expanded) |
| Opaque Light & Dark IntroSplash + Reload suppression | **PASS** | Light (`#F4F0FF` opaque) & Dark (`rgb(14, 8, 29)` opaque, `glassTransparency: 95` had zero bleed); `shellInert: true`; exact wordmark `SpendWise` & tagline `The wiser way to spend` visually confirmed; normal reload skipped intro (`introVisibleAfterReload: false`) |
| EN / HI / GU dock labels & responsive sizes | **PASS** | `clipped: false`, `overflowX: false` across EN, HI (`होम/लेन-देन/बजट/विश्लेषण/सेटिंग्स`), GU (`હોમ/વ્યવહારો/બજેટ/વિશ્લેષણ/સેટિંગ્સ`), narrow `360×740`, and landscape `844×390` |
| Guided tour anchors | **PASS** | `nav-capsule`, `nav-lens`, `nav-home`, `nav-transactions`, `nav-budgets`, `nav-analytics`, `nav-settings`, `header-privacy` (+ `privacy-btn`), `header-theme`, `header-search`, `header-notifications`, `data-tour-preview-ready="true"` all verified |
| WebGL fallback (`lightweight`) & console errors | **PASS** | `lightweightQuality: "lightweight"`, `0` console errors |
| Navigation latency sanity check (mobile `main h1` commit) | **PASS** | `transactions: 362ms`, `budgets: 121ms`, `analytics: 812ms` *(SwiftShader SVG mount)*, `settings: 320ms`, `home: 297ms` |
| Physical iOS/Android touch, safe-area & 60/120Hz GPU QA | **UNVERIFIED** | Headless Chromium runs SwiftShader; manual device QA recommended |
| Chrome duplicated-tab `sessionStorage` cloning behavior | **UNVERIFIED** | Documented browser platform limitation in `SPENDWISE_ENGINEERING.md` |

### Phase 4 Readiness Status
**PASS** — Mobile 5-tab capsule dock, continuous lens-synchronized variable typography, mobile header & contextual back, adaptive sidebar modes, hardened mobile drawer, opaque Light/Dark session-aware launch screen, and guided tour anchors implemented and verified. Ready for Phase 5 (do not start until requested).

## Phase 5 Verification Status
- `npm test`: **PASS** (88/88 tests, 0 failures, 0 skipped, ~1193ms)
  - `src/utils/motion.test.ts` *(added in Phase 5)*: **PASS** (6/6 tests)
  - All Phase 1–4 suites (`financialEngine`, `glassLensClock`, `glassMaterial`, `glassOpticsPhysics`, `launchDetection`, `navSync`, `privacyPolicy`): **PASS**
- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors; caught and fixed missing `startTapGlide` import by reusing existing `startLensGlide`)
- `npm run build` (`vite build`): **PASS**

### Phase 5 Browser & Visual Verification Matrix (`playwright-cli` headless Chromium)
| Check | Result | Actual Observed Evidence |
|---|---|---|
| Mobile dock `Activity` label & equal spacing (EN) | **PASS** | `Home` / `Activity` / `Budgets` / `Analytics` / `Settings`, each `70.4px` wide, uniform `10px` font size, `clip: false` |
| Mobile dock HI / GU labels via Settings UI | **PASS** | HI `होम/गतिविधि/बजट/विश्लेषण/सेटिंग्स` (`clip: false`), GU `હોમ/પ્રવૃત્તિ/બજેટ/વિશ્લેષણ/સેટિંગ્સ` (`clip: false`) |
| Desktop sidebar label preserved | **PASS** | Desktop `1440×900` sidebar still shows `"Transactions"` |
| Responsive overflow & clipping (`320`–`1920`, landscape) | **PASS** | `horiz: false, clip: false` on `320×640`, `375×667`, `390×844`, `430×932`, `844×390`; `horizOverflow: false` on `768×1024`, `1024×768`, `1440×900`, `1920×1080` |
| Simplified mobile drawer (zero duplicates) | **PASS** | `hasDuplicatePrimary: false`; verified `Workspace`, `Savings Goals`, `Subscriptions`, `Calendar`, `Can I Afford It?`, `CSV import / export`, `Backup & Restore` (`backupScrollReady: true`), `Explore SpendWise`, Dark/Light, Shortcuts |
| Mobile drawer swipe-to-dismiss vs vertical scroll | **PASS** | Left touch swipe `240→40` closed drawer (`drawerClosedAfterSwipe: true`); vertical swipe `y:200→340` kept drawer open (`drawerStaysOpenOnVerticalScroll: true`); `Escape` closed cleanly |
| `sw:lens-preview` non-destructive event | **PASS** | `beforePage: "overview"`, `afterPreviewPage: "overview"`, `unchanged: true`, `data-tour-preview-ready="true"` |
| Notifications popover (desktop) & Privacy Mode | **PASS** | Anchored top-right, zero raw `₹` numbers (`notifPrivacyMasked: true`); visual inspection led to `--sw-float-bg` legibility improvement verified in `p5-notifications-desktop-v2.png` & `p5-mobile-drawer-light-v2.png` |
| Global Search & Transaction Modal focus + exit | **PASS** | `searchFocused: true`, `searchPrivacyMasked: true`, `txModalFocusedId: "sw-tx-amount"`, clean `Escape` close |
| Rapid nav switching & console errors | **PASS** | Rapid 7-leg sequence settled on `"overview"`; `consoleErrors: []` |
| Opaque IntroSplash & reload suppression | **PASS** | `introVisible: true`, `introSkippedOnReload: true` |
| Physical iOS/Android touch, keyboard resize & 60/120Hz GPU | **UNVERIFIED** | Headless Chromium runs SwiftShader; manual device QA recommended |
| Notification `%` masking under Privacy Mode | **UNVERIFIED** | Existing notification template displays budget utilization `%` (`82.16%`) while masking currency amounts (`₹••••`); flagged in `SPENDWISE_ENGINEERING.md` |

### Phase 5 Readiness Status
**PASS** — Mobile `"Activity"` label refinement, secondary-only swipe-dismissible mobile drawer, centralized motion design system, exit-aware overlay animations, privacy-safe mounted `Amount` interpolation, scoped theme crossfade, chart duration tightening, floating panel legibility polish, and non-destructive `sw:lens-preview` hook implemented and verified. Ready for Phase 6 (do not start until requested).

## Phase 6 Verification Status
- `npm test`: **PASS** (98/98 tests, 0 failures, 0 skipped, ~1702ms)
  - `src/utils/tourEngine.test.ts` *(added in Phase 6)*: **PASS** (10/10 tests)
  - All Phase 1–5 suites (`financialEngine`, `glassLensClock`, `glassMaterial`, `glassOpticsPhysics`, `launchDetection`, `motion`, `navSync`, `privacyPolicy`): **PASS**
- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors; caught and fixed missing `useMemo` import in `LiquidGlassNav.tsx` and duplicate `tour_iH_desc` keys in `translations.ts`)
- `npm run build` (`vite build`): **PASS**

### Phase 6 Browser & Visual Verification Matrix (`playwright-cli` headless Chromium)
| Check | Result | Actual Observed Evidence |
|---|---|---|
| Desktop `1440×900` Liquid Glass showcase (`inn_i_glass`) | **PASS** | Targeted `nav-sidebar-glass` (248px expanded, stayed expanded after main-area click), live vertical lens glide captured mid-motion in `p6-desktop-liquid-glass.png`, active page stayed `overview`, `Replay Motion`, `Previous`, `Finish`, `Skip` visible, `ov: 0` |
| Tablet `768×1024` Liquid Glass showcase (`inn_i_glass`) | **PASS** | Targeted `nav-rail-glass` (`placement: "right"`, `cardW: 336`, `ov: 0`), live vertical lens glide captured on `Transactions` in `p6-tablet-liquid-glass.png`, `cardInVp: true` |
| Mobile `390×844` Liquid Glass showcase (`inn_i_glass`) | **PASS** | Targeted `nav-capsule` (`placement: "sheet-top"`, `cardBottom: 756`, `capsuleTop: 768`, `ov: 0`), live horizontal lens glide captured on `Activity` in `p6-mobile-liquid-glass.png`, `nextInVp: true`, `prevInVp: true`; polished inset pill ring afterward |
| Narrow mobile `360×740` Liquid Glass showcase | **PASS** | `spotTarget: "nav-capsule"`, `ov: 0`, `cardInVp: true`, `nextInVp: true` |
| Landscape `844×390` tour controls | **PASS** | `cardInVp: true`, `nextInVp: true` |
| What-If Purchase Simulator (`inn_a_simulator`) | **PASS** | `whatIfHasTry: false` (strictly no `"Try this feature now"` button) |
| Split Settings substeps (`theme`, `glass-custom`, `language`, `accessibility`, `privacy`) | **PASS** | All substeps resolved and verified on desktop & marked explored accurately; `privacy-btn` targeted as `targetKind: "header"` with Privacy by Default `₹••••` intact |
| Completion screen centering & 4 grouped sections | **PASS** | Fixed `translate-y-0` override; centered `860×655` at `y: 122.5` (`inVp: true`, `ctaInVp: true`), showing `8 Mandatory Requirements`, `Beyond the Requirements`, `Customization & Accessibility`, and `Product Differentiators` cleanly in `p6-completion.png` |
| Reduced Motion static fallback (`inn_i_glass`) | **PASS** | `hasStaticNote: true`, `hasReplayBtn: false` |
| Escape & keyboard navigation | **PASS** | `Escape` closed guided tour cleanly across desktop, tablet, and mobile |
| Desktop `calendar-section` overlap | **PASS** *(known)* | Large full-viewport calendar grid (`1168×795`) overlaps corner card footprint while remaining scrollable and legible; documented in `SPENDWISE_ENGINEERING.md` |
| Console errors | **PASS** | `0` console errors |
| Physical iOS/Android touch, `visualViewport` keyboard resize & 60/120Hz GPU | **UNVERIFIED** | Headless Chromium runs SwiftShader; manual device QA recommended |

### Phase 6 Readiness Status
**PASS** — Intelligent Feature Focus Engine, Adaptive Liquid Glass Navigation showcase with non-destructive live optical preview & sidebar lock across mobile/tablet/desktop, split Settings/Privacy showcase, cancellable tour runtime, EN/HI/GU localization, inset mobile pill spotlight polish, and centered grouped completion experience implemented and verified. Ready for Phase 7 (do not start until requested).


## Final Master Refinement V2 Verification (Phase 6 & 7 Combined)

- `npm test`: **PASS** (102/102 tests, 0 failures, 0 skipped, ~1591ms)
  - `src/utils/adaptiveNav.test.ts` *(added in V2)*: **PASS** (4/4 tests)
  - `src/utils/motion.test.ts` *(updated for V2 calm bands)*: **PASS** (6/6 tests)
  - All Phase 1–6 suites (`financialEngine`, `glassLensClock`, `glassMaterial`, `glassOpticsPhysics`, `launchDetection`, `navSync`, `privacyPolicy`, `tourEngine`): **PASS**
- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors)
- `npm run build` (`vite build`): **PASS**

### V2 Browser & Visual Verification Matrix (`playwright-cli` headless Chromium)

| Check | Result | Observed Evidence |
|---|---|---|
| Privacy by Default on load | **PASS** | All monetary figures masked (`₹••••`) on fresh load |
| Desktop `1440×900` Auto-collapsing sidebar first-click | **PASS** | After fix: clicking `+ Add Transaction` opened dialog (`dialogVisible: true`) AND collapsed sidebar (`248px → 72px`) on the very first click |
| Mobile `390×844` Scroll-responsive dock & WebGL2 lens ghost-text fix | **PASS** | Normal `~60px` full dock → compact bubble with all 5 icons sharp and centered, **zero** ghost `"Home"` label inside refracting lens (`v2-fixed-mobile-dock-compact.png`), `>=44px` touch targets guaranteed |
| Mobile single-tap safety while compact | **PASS** | Tapping `Budgets` while compact expanded dock AND navigated to `budgets` in ONE tap |
| Mobile `inn_i_glass` 10-step adaptive demo & `Escape` recovery | **PASS** | Glided live to `Activity` while `activePage` stayed `overview`, `cardBottom: 756`, `dockTop: 774`, `gapPx: 18`, `overlapPx: 0` (`v2-mobile-tour-glass.png`), `Escape` restored normal dock (`compact: false`, `h: 59`, `activePage: overview`) |
| 12-Viewport Responsive Matrix (`320×568` to `1920×1080` + `844×390`) | **PASS** | `overflowX: false` on ALL 12 viewports; correct dock (`<768px`), rail (`768–1280px`), and sidebar (`>=1440px`) visibility; Dark mode mobile `overflowX: false` |
| Console errors & page errors | **PASS** | `0` errors across all runs |
| Section 2A live cross-DOM outer backdrop refraction | **SKIPPED (SAFE FALLBACK)** | Per feasibility gate: no reliable zero-capture cross-browser API; implemented GPU-composited specular + Fresnel rim optics instead |
| Physical iOS/Android GPU pacing, touch haptics & OS keyboard | **UNVERIFIED** | Container runs headless Chromium on CPU SwiftShader; manual device QA required |

## Final Performance & Stability Update Verification (120Hz-Ready Pipeline)

- `npm test`: **PASS** (102/102 tests, 0 failures, 0 skipped, `1529.18ms`)
- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors)
- `npm run build` (`vite build`): **PASS**

### Mobile Dock Scroll Benchmark — BEFORE vs AFTER (`390×844`, 10 down/up cycles = 20 transitions)
*Measured in headless Chromium on CPU SwiftShader (no hardware GPU). Values measure `requestAnimationFrame` callback intervals, NOT physical 120Hz hardware panel presentation.*

| Metric | BEFORE | AFTER | Delta |
|---|---:|---:|---|
| Total benchmark duration | `9,953 ms` | `8,627 ms` | **−13%** |
| Animation frames captured | `48` | `234` | **4.88× more frames** |
| Median frame interval | `166.6 ms` (~6 fps) | `16.8 ms` (~60 fps) | **9.9× faster** |
| p95 frame interval | `616.7 ms` | `66.7 ms` | **9.2× faster** |
| Max frame interval | `1,466.5 ms` | `533.3 ms` | **2.75× lower spike** |
| Missed 16.7 ms budget | `46 / 48` (95.8%) | `153 / 234` (65.4%) | **−30.4 pp** |
| Missed 8.4 ms (120Hz) budget | `48 / 48` | `233 / 234` | *(CPU SwiftShader ceiling)* |
| WebGL `<canvas>` buffer resizes | `47` | **`0`** | **100% eliminated** |
| Dock layout width changes | `49` (`true`) | **`0`** (`false`) | **100% eliminated** |
| Idle transform mutations (600 ms) | continuous (`22` frames) | **`0`** (`36` idle checks) | **100% eliminated** |

### Functional, Visual & 14-Viewport Verification (`playwright-cli` headless Chromium)

| Check | Result | Observed Evidence |
|---|---|---|
| Compact dock light & dark visual alignment | **PASS** | After `savedTransforms` fix, `Home` icon sits dead-center inside WebGL2 lens in both light (`v4-mobile-dock-compact.png`) and dark (`v4-mobile-dock-compact-dark.png`) modes, zero ghost labels, clean pill caps |
| Rapid scroll-direction reversal mid-animation | **PASS** | `scaleX`: `0.8702` → `0.9214` (expanding 80 ms) → `0.9374` (reversed 80 ms, continuous) → `1.0` (`none`, settled) |
| Compact single-tap safety (`Budgets`) | **PASS** | `compactBefore: "true"` → `compactAfter: "false"`, `active: "budgets"` on first tap |
| Drag inside capsule from compact state | **PASS** | Smoothly dragged slot 0 → slot 2 → `active: "budgets"` |
| Desktop `1440×900` first-click `+ Add Transaction` | **PASS** | `asideBefore: 248` → `dialogOpen: true`, `asideAfter: 72` |
| Mobile guided tour launch, layout & `Escape` | **PASS** | `tourLaunched: true`, `ov: 0`, `compact: "false"`, `dismissed: true` (`v4-mobile-tour-glass.png`) |
| 14-Viewport descending overflow sweep (`2560×1440`→`320×568` + `844×390`) | **PASS** | After Recharts `overflow-hidden` + `minWidth={0}` fix: `overflows: []` (`0` overflow on all 14 viewports: `2560×1440`, `1920×1080`, `1440×900`, `1280×800`, `1024×768`, `768×1024`, `440×956`, `430×932`, `393×852`, `390×844`, `375×812`, `360×780`, `320×568`, `844×390`) |
| Console & page errors | **PASS** | `errs: []` (`0` errors) |
| Real-device 120Hz display presentation & hardware GPU pacing | **UNVERIFIED** | Headless Chromium runs CPU SwiftShader; real iOS ProMotion / Android 120Hz hardware QA required |

### Financial Engine Stress Timing (`npx tsx`, 200 / 1,000 / 5,000 transactions)

| Tx Count | `computeMonthSnapshot` | `simulatePurchase` | `calculateFinancialHealthScore` | Health Score | Finite Fields |
|---:|---:|---:|---:|---:|---|
| 200 | `16.77 ms` | `0.36 ms` | `1.02 ms` | `98` | `31 / 31` (`bad: []`) |
| 1,000 | `10.79 ms` | `0.02 ms` | `1.09 ms` | `77` | `31 / 31` (`bad: []`) |
| 5,000 | `34.88 ms` | `0.04 ms` | `1.13 ms` | `55` | `31 / 31` (`bad: []`) |

