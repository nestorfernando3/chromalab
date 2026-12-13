# ChromaLab Autopilot — Wave Log

## Wave 0 — Initialization (2026-12-12)

- Branch created: `autopilot` from `main` (`3a6e24d`).
- Docs & baseline verified: `README.md`, `PRODUCT.md`, `DESIGN.md`, `docs/guia-pedagogica.md`, `docs/pedagogical-guide.md`, `tests/` (8 files, 134/134 passing), `unity/Apartment4A/README.md`.
- Shared preview server started on `http://127.0.0.1:4173/chromalab/`.
- Wave 1 Audit completed by 10 parallel read-only auditors (`perf`, `bundle`, `a11y`, `color`, `i18n`, `pwa`, `mobile`, `ux`, `security`, `quality`).
- Environment note: macOS iCloud Drive evicted `.git/objects` and transitive `node_modules` as `dataless` stubs; queued `brctl download` and coordinated parallel authors on strictly disjoint owned files.

## Wave 1 — Foundation: Idle GPU, Linear Color Math, Security, Bundle & A11y (2026-12-12)

- **Tasks integrated (8/8 + 1 browser-caught hotfix, 9 commits):** `496f313` (`W1-02`), `d4bdf15` (`W1-01`), `6392ddb` (`W1-06`), `d998552` (`W1-03`), `3de9ac6` (`W1-05`), `cadf1ea` (`W1-04`), `a217452` (`W1-08`), `543c95f` (`W1-07`), `830b261` (`W1-hotfix-csp`).
- **Verification catches resolved before merge:** `highlightLight()` `onChange` at rest (`verify-studio-perf`), diagram 1-frame stale rig ink (`verify-color`), `includeManifestIcons` precache dupes (`verify-pwa`), and live browser CSP `'wasm-unsafe-eval'` for `MeshoptDecoder` (`fix-csp-wasm`).
- **Metrics delta:** Vitest `134 -> 250`; largest initial JS gz `267.96 -> 168.79 kB`; `main` gz `52.51 -> 38.26 kB`; SW precache `3.07 MB (26 dupes) -> 1.08 MiB (0 dupes)`; `index.html` idle GPU fixed to `0%`.

## Wave 2 — Pedagogy, Apartment Features, Lazy Bundles, Unity Parity & Docs (2026-12-12)

- **Audit (8 rotated read-only auditors):** `docs`, `lessons`, `unity`, `bundle2`, `a11y2`, `pwa2`, `ux2`, `tests`.
- **Tasks integrated (8/8 approved on first verifier pass, 8 commits):**
  - `0da8d71` `[W2-02]` `perf(assets)`: converted 7 model thumbnails from 208.8 kB PNGs to 8.3 kB 128×128 WebPs (-96%), hardened `resolveAssetUrl`, fixed `addFreeLight()` ES labels (`Puntual`/`Direccional`/`Luz`).
  - `b6c1b94` `[W2-08]` `docs`: refreshed ES/EN guides (1:1 parity, 0 arrow glyphs, BYOK classroom privacy, offline PWA prep, keyboard/URL reference), synced `README.md`, removed leaked internal eval-host note from `unity/Apartment4A/README.md`.
  - `203878f` `[W2-01]` `feat(pwa)`: switched SW to `registerType: 'prompt'` with shared accessible `src/pwa.js` update/offline banner, added MPA offline navigation fallbacks (`/apartment` -> `apartment.html`), split `vendor-three-studio` (-22.4 kB gz off `apartment.html`), exported `resolveAppUrl`.
  - `96b51a0` `[W2-05]` `feat(apartment)`: aligned `MOOD_PRESETS.warm_cool_split` (`living: 2700K, study: 4000K, kitchen: 6500K`) with Prompt #7, enforced Kelvin precedence, added touch-mode `#apt-switch-prompt` & screen-reader announcements, wired lazy `src/pwa.js`.
  - `3f4db30` `[W2-03]` `feat(color)`: aligned Lessons 1–4 `lights[].color` with declared harmony math (0° drift), fixed `temperature` harmony & differentiated 3D rig geometry, made `ColorWheelInstrument` handles keyboard-operable (`role="group"` + `role="slider"` + Arrow keys + focus preservation), added dynamic OKLCH hue slider gradient & visible `.swatch-gamut-badge`.
  - `735482d` `[W2-04]` `fix(unity)`: fixed Unity camera yaw mapping (`(yaw * 180 / PI) + 90`, `<=1e-4` forward-vector parity across all 4 viewpoints) & camera pose round-trip, C#/JS Schema 1.0.0 parity (`[0, 2]` clamp, `sceneName`, Kelvin precedence, `MaterialPropertyBlock`, null guards), added `grayCard` & `kitchenHoodSpot` + aimed `studyDeskSpot` & wall inset parity.
  - `b2c5f3c` `[W2-06]` `feat(apartment)`: added Apartment 4A linear-light Mono/CVD simulation (Calibration Trio Step 8), continuous `1800K–10000K` Kelvin zone sliders, instant A/B snapshot compare, strict offline CSP (`script-src 'self'`, zero Google Fonts, zero `'wasm-unsafe-eval'`), `%BASE_URL%`, lazy `unity-bridge.js`, landmarks/live announcer, 16–20px `1.75` SVGs, OKLCH `color-mix` tokens, mobile `<=1` `backdrop-filter`, fixed coarse `#apt-touch-toggle` & 390px topbar.
  - `9517af4` `[W2-07]` `feat(studio)`: lazy-loaded `AiTutor` & `PracticeExporter` (-14.2 kB gz off `main`), fixed `takeScreenshot()` `backdropColor` bug, added Studio A/B snapshot compare, removed Google Fonts & tightened CSP + `%BASE_URL%`, added `<main>`/`<nav>`/skip link/single `<h1>`/live announcer, `aria-pressed` & `aria-valuetext`, `DESIGN.md` tokens, anchored `.progress-bar`, `>=3:1` non-text contrast.
- **Live browser verification:** Both `index.html` and `apartment.html` passed with **0 console errors**, **0 Google Fonts requests**, **0 CSP/WASM errors**, `7/7` WebP thumbnails rendered, OKLCH gamut badge (`sRGB · C 0.12`), Apartment `Mono` grayscale canvas filter + full-color HUD, and `En reposo (0% GPU)`.
- **Metrics delta:** Vitest `250 -> 301` (16/16 files); Vite build `1.60s -> 1.10s`; largest initial JS gz `168.79 -> 146.44 kB` (`-45.3%` vs baseline); `main` gz `38.26 -> 27.77 kB` (`-47.1%` vs baseline); thumbnails `208.8 -> 8.3 kB` (`-96%`); console errors `1/1 -> 0/0`.
- **Next:** Wave 3 is a mandatory **Consolidation Wave** (refactor, technical debt, test coverage & docs — zero new features).
