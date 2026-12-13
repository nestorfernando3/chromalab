# ChromaLab Autopilot — Prioritized Backlog

> Impact: `H` (High), `M` (Medium), `L` (Low) | Effort: `S` (Small), `M` (Medium), `L` (Large)
> Status: `READY`, `IN_PROGRESS`, `DONE`, `BLOCKED`, `DEFERRED`

## Wave 1 (Completed — 8/8 Tasks + Hotfix Integrated)

- `W1-01`..`W1-08` + `W1-hotfix-csp`: **DONE** (`496f313`..`830b261`).

## Wave 2 (Completed — 8/8 Tasks Integrated)

| ID    | Area                   | Impact | Effort | Status | Commit    | Summary                                                                                                                                         |
| ----- | ---------------------- | ------ | ------ | ------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| W2-01 | PWA / Bundle           | H      | M      | DONE   | `203878f` | `registerType: 'prompt'` + `src/pwa.js`, MPA offline fallbacks, `vendor-three-studio` split, `resolveAppUrl`                                    |
| W2-02 | Bundle / i18n          | H      | S      | DONE   | `0da8d71` | 7 thumbnails PNG -> 128×128 WebP (`208.8 -> 8.3 kB`, -96%), `resolveAssetUrl` hardening, ES `addFreeLight` labels                               |
| W2-03 | Color / A11y           | H      | M      | DONE   | `3f4db30` | Preset harmony alignment (0° drift), keyboard wheel/rig handles with focus restore, OKLCH hue gradient & gamut badge                            |
| W2-04 | Unity Bridge           | H      | M      | DONE   | `735482d` | Camera yaw fix (`+90°`, `<=1e-4` parity) & round-trip, C# `[0, 2]`/MaterialPropertyBlock/null guards, grayCard & hoodSpot manifest              |
| W2-05 | Apartment / Mood       | H      | S      | DONE   | `96b51a0` | `warm_cool_split` (`2700K/4000K/6500K`), Kelvin precedence, touch switch prompt & announcer, lazy PWA wiring                                    |
| W2-06 | Apartment / UX / A11y  | H      | L      | DONE   | `b2c5f3c` | Apartment Mono/CVD simulation, 1800K–10000K sliders, A/B compare, strict CSP (0 Google Fonts, 0 wasm-unsafe-eval), mobile `<=1` blur, landmarks |
| W2-07 | Studio / Bundle / A11y | H      | L      | DONE   | `9517af4` | Lazy `AiTutor`/`PracticeExporter` (-14.2 kB gz), `backdropColor` export fix, Studio A/B, strict CSP, landmarks/announcer, DESIGN tokens         |
| W2-08 | Docs                   | H      | M      | DONE   | `b6c1b94` | Refreshed ES/EN guides (0 arrows), synced `README.md`, removed leaked eval-host note from `unity/Apartment4A/README.md`                         |

## Wave 3 — Consolidation Wave (No New Features: Refactor, Tech Debt, Tests & Docs)

| ID    | Area                    | Impact | Effort | Status | Notes                                                                                                                                                                                                                                   |
| ----- | ----------------------- | ------ | ------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W3-01 | Refactor / Debt         | M      | M      | READY  | Deduplicate shared helpers (`localizeValue`, `mulberry32`, `kelvinToHex`, `normalizeHue`, `easeOutCubic`, `resolveAppUrl`, `attachDialogLightDismiss`, `isEditableOrDialogTarget`, `parseRuntimeConfig` embed check) across all callers |
| W3-02 | Debt / Cleanup          | L      | S      | READY  | Remove dead code & unused exports (`UI.hideLoading`, `switchModelForLighting`, `getModelManager`, `APARTMENT_BOUNDS`, dead locals `walls`/`inner`, unused CSS rules/i18n keys)                                                          |
| W3-03 | Test Coverage           | H      | M      | READY  | Add full unit tests for `src/apartment/cityscape.js` (0% -> high coverage) and untested branches of `src/ui/PracticeExporter.js`                                                                                                        |
| W3-04 | Test Coverage           | H      | M      | READY  | Expand interactive jsdom tests for `LightControls.js`, `LessonNavigator.js`, `SandboxManager.js`, `onboarding.js`, and `AiTutor.js` offline dynamic-import error handling                                                               |
| W3-05 | Security / Offline Debt | M      | S      | READY  | Handle `navigator.onLine === false` and WebKit/Firefox dynamic-import chunk failure messages cleanly in `AiTutor.js` (`sanitizeTutorError`) & `ui.js` uncached GLB offline notice                                                       |
| W3-06 | Assets / Precache Debt  | M      | S      | READY  | Losslessly/quantized re-encode `public/icons/*.png` (282.7 kB -> <=110 kB) and `public/og-image.png` (157.6 kB -> <=75 kB) preserving exact PNG dimensions & visual quality                                                             |
| W3-07 | Docs / Sync             | M      | S      | READY  | Sync `PRODUCT.md` and `DESIGN.md` with Waves 1–2 reality (offline-first typography, Apartment Mono/CVD, continuous Kelvin sliders, A/B compare, strict CSP) and verify 0 doc drift                                                      |
| W3-08 | Lifecycle / Memory      | M      | M      | READY  | Audit & close remaining listener/timer/dispose leaks across `ui.js`, `apartment-ui.js`, `diagram.js`, `pwa.js`, and `apartment-main.js`                                                                                                 |
