# ChromaLab Autopilot — Wave Log

## Wave 0 — Initialization (2026-12-12)

- Branch created: `autopilot` from `main` (`3a6e24d`).
- Baseline recorded: 8 test files / 134 tests, Vite build 2.64s, `dist/` 3.1 MB, largest initial JS 267.96 kB gzip.

## Wave 1 — Foundation: Idle GPU, Linear Color Math, Security, Bundle & A11y (2026-12-12)

- 8/8 tasks + 1 live-browser CSP WASM hotfix integrated (9 commits: `496f313`..`830b261`).
- Vitest `134 -> 250`; largest initial JS gz `267.96 -> 168.79 kB`; `index.html` idle GPU fixed to `0%`.

## Wave 2 — Pedagogy, Apartment Features, Lazy Bundles, Unity Parity & Docs (2026-12-12)

- 8/8 tasks approved on first pass and integrated (8 commits: `0da8d71`..`9517af4`).
- Added Apartment Mono/CVD, continuous `1800K–10000K` Kelvin sliders, A/B snapshot compare on both pages, lazy `AiTutor`/`PracticeExporter`/`unity-bridge`/`vendor-three-studio`, 7 WebP thumbnails (-96%), prompted PWA (`src/pwa.js`), keyboard wheel + OKLCH gamut badge, Unity yaw (`+90°`) & C# parity, zero Google Fonts & strict CSP.
- Vitest `250 -> 301`; largest initial JS gz `168.79 -> 146.44 kB`; `main` gz `38.26 -> 27.77 kB`; console errors `1/1 -> 0/0`.

## Wave 3 — Consolidation: Refactor, Tech Debt, Lifecycle, Tests, Assets & Spec Docs (2026-12-12)

- **Strict Consolidation Rule Observed:** Zero new features; focused exclusively on deduplication, dead-code removal, lifecycle/memory safety, latent bug fixes, test coverage expansion, PNG optimization, and spec documentation sync.
- **Audit (8 read-only consolidation auditors):** `dups`, `dead`, `cov1`, `cov2`, `mem`, `sec-assets`, `docs-sync`, `css`.
- **Tasks integrated (8/8 approved on first verifier pass, 8 commits):**
  - `97d465d` `[W3-02]` `perf(assets)`: optimized all 4 PNG icons & `og-image.png` via `pngquant` (`440.3 -> 142.0 kB`, `-67.7%`, saving `298.3 kB`, preserving exact dimensions & alpha `tRNS`), hardened `src/pwa.js` `updateSW(true)` rejection recovery & `DESIGN.md` token colors.
  - `9bdb01e` `[W3-01]` `refactor(core)`: created zero-dep `src/utils/math.js` (`clamp`, `easeOutCubic`, `mulberry32`), exported `normalizeHue`/`clamp01`/`clamp255`/`KELVIN_STOPS`/`kelvinToHex` from Three-free `src/utils/color.js`, exported `localizeValue` & hardened `resolveAppUrl` in `src/runtime.js`, hardened `src/utils/dom.js` (`action`/`srcset`/`poster` + script-capable `data:` URI blocking).
  - `194e47c` `[W3-03]` `fix(tutor)`: wrapped `sessionStorage`/`localStorage` getter reads in `try/catch`, fixed `?embed=1|yes|on|TRUE` via `parseRuntimeConfig`, sanitized WebKit/Firefox/Vite dynamic-import chunk errors, added offline fast-fail & abort-during-import race, wired `attachDialogLightDismiss` + `destroy()`, sealed 1:1 `PracticeExporter` `URL.revokeObjectURL` cleanup, added `tests/practice-exporter-branches.test.js` (8 tests) + 9 tutor tests.
  - `1234ae2` `[W3-05]` `fix(apartment)`: fixed latent `_moveAxis` multi-collider tunneling bug (nearest-hit `Math.min`/`Math.max`), added `createRenderScheduler.pause()` on hidden/context-lost, added `wireApartmentPwa().dispose()`, reused `isEditableOrDialogTarget`, removed dead `config`/`builder`/`cityscape` locals/exports, added `tests/cityscape.test.js` (5 tests) + 14 apartment engine/collision/builder tests.
  - `e82a0bb` `[W3-07]` `refactor(apartment)`: added idempotent `ApartmentUI.destroy()`, guarded `setPointerCapture`/`releasePointerCapture` + `lostpointercapture` (preventing 60fps joystick lock), wrapped `exportUnityPreset()` with 1:1 Blob URL revocation, delegated URL sync to `syncLanguageUrl`/`buildLocalizedPageHref`, removed dead i18n keys, and synced `PRODUCT.md`, `DESIGN.md`, `README.md`, `docs/*.md`, `unity/Apartment4A/README.md` with Waves 1–2.
  - `bcc37c8` `[W3-06]` `refactor(studio)`: added `disposed` guard on `createStudioRenderController`, added `destroy()` on `UI`/`ColorWheelInstrument`/`setupOnboarding`, removed 7 dead methods/exports/emits & 4 dead `localization.js` keys, fixed double `_restoreTutorFocus()`, added localized offline GLB toast, and expanded `LightingSystem`/`ModelManager`/`LightControls`/`LessonNavigator`/`SandboxManager`/`onboarding`/`UI` tests.
  - `cb0cc29` `[W3-04]` `refactor(css)`: guarded `:hover` selectors against clobbering active/disabled controls on both pages, made `apartment.css` `prefers-reduced-motion` universal (`0.01ms !important`), added mobile `backdrop-filter` reduction & 100% `-webkit-backdrop-filter` parity in `style.css`, consolidated coarse/mobile touch-target blocks, removed dead emoji rules & 5 unused `:root` tokens, added `color-scheme: dark` & unified offline-first font stack, added `tests/css-consolidation.test.js` (11 tests).
  - `1dea166` `[W3-08]` `refactor(core)`: wired shared `localizeValue`, `mulberry32`, `clamp`, `easeOutCubic`, `kelvinToHex`/`kelvinToUnityHex`, `normalizeHue`, and `resolveAppUrl` across all 13 caller files (`+59 / -224` lines, zero remaining duplicate helper definitions, zero `three` imports in `unity-bridge.js`).
- **Live browser verification:** Both `index.html` and `apartment.html` passed with **0 console errors**, **0 Google Fonts requests**, clean A/B & lesson & Kelvin mood interactions, all 7 WebP thumbnails visible, and `En reposo (0% GPU)`.
- **Metrics delta:** Vitest `301 -> 379` (+78 tests, 19/19 files green; +182.8% vs baseline); `dist/` `3.2 MB -> 2.9 MB`; icons+OG `440.3 -> 142.0 kB` (-67.7%); precached icon pair `61.7 -> 17.9 kB` (-71%); `-165` net lines of duplicated helper code eliminated.
- **Next:** Wave 4 returns to expansion & deep optimization (auditing Lesson #9 OKLCH+CVD, Apartment JSON Import UI, Studio keyboard shortcuts / live lighting telemetry, 3D draw-call reduction via geometry sharing/instancing, and shared chunk splitting).
