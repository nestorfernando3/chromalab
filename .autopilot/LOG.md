# ChromaLab Autopilot — Wave Log

## Wave 0 — Initialization (2026-12-12)

- Branch created: `autopilot` from `main` (`3a6e24d`).
- Docs & baseline verified: `README.md`, `PRODUCT.md`, `DESIGN.md`, `docs/guia-pedagogica.md`, `docs/pedagogical-guide.md`, `tests/` (8 files, 134/134 passing), `unity/Apartment4A/README.md`.
- Shared preview server started on `http://127.0.0.1:4173/chromalab/`.
- Wave 1 Audit completed by 10 parallel read-only auditors (`perf`, `bundle`, `a11y`, `color`, `i18n`, `pwa`, `mobile`, `ux`, `security`, `quality`), producing ~70 deduplicated findings recorded in `.autopilot/BACKLOG.md`.
- Environment note: macOS iCloud Drive evicted `.git/objects` (272 files) and transitive `node_modules` as `dataless` stubs, blocking `git worktree add` (`mmap ECANCELED`) and stalling `workbox-build` SW emit; queued `brctl download` and coordinated Wave 1 authors on strictly disjoint owned files.

## Wave 1 — Foundation: Idle GPU, Linear Color Math, Security, Bundle & A11y (2026-12-12)

- **Tasks integrated (8/8 + 1 browser-caught hotfix, 9 commits):**
  - `496f313` `[W1-02]` `perf(apartment)`: on-demand shadows (`autoUpdate = false`), in-place `setRigIntensity()`, 1024px mobile moon shadow, prop `castShadow` pruning, texture cache/dedup/disposal, 12% virtual stick deadzone, pointer capture.
  - `d4bdf15` `[W1-01]` `perf(studio)`: eliminated infinite rAF idle loop in `index.html`, lazy-loaded `RectAreaLightUniformsLib` (-102 kB gz), skipped invisible helpers when disabled, migrated light drag to Pointer Events + `AbortController`, real `THREE.DirectionalLight`, offline GLB recovery.
  - `6392ddb` `[W1-06]` `perf(pwa)`: `manualChunks` (`vendor-three`, `vendor-genai`, `vendor-three-rect-light`), precache slimmed from 3.07 MB (26 dupes) to 1.08 MiB (0 dupes), offline query params (`lang`/`lesson`/`embed`), removed dead `public/manifest.json`.
  - `d998552` `[W1-03]` `fix(color)`: linear-light Viénot 1999 / Machado 2009 / BT.709 CVD & Mono math, fixed unlocked harmony `+baseHue` doubling & Analogous 30° drag lag, OKLCH hue naming/gamut helper, CSS Color 4 `deg`, cached 36-segment diagram ring, `>=11px` SVG text & dynamic contrast ink.
  - `3de9ac6` `[W1-05]` `feat(i18n)`: full ES/EN localization & studio rig geometry on PNG Practice Sheets, hardened `dom.js` (`createElement` XSS/URI guards), `runtime.js` safe storage + URL sync, ES/EN `COPY` key symmetry.
  - `cadf1ea` `[W1-04]` `fix(security)`: hardened Gemini BYOK tutor (no DOM key pre-fill, validate-before-save, instant remember-key clear, `sanitizeTutorError`, `<learner_hypothesis>` prompt fencing, 20s timeout/abort, iframe/embed BYOK lock), physically grounded 1-light & illuminance ratios, localized enum tokens.
  - `a217452` `[W1-08]` `feat(apartment)`: strict CSP + `no-referrer`, zero `.innerHTML`, Unity JSON DoS/depth/prototype hardening, physical Kelvin swatch dots on warmth buttons, `.apt-zone-card` styling, iOS 34px sheet jump fix, 44px coarse targets & ARIA parity.
  - `543c95f` `[W1-07]` `feat(studio)`: strict CSP + `no-referrer`, linearRGB CVD SVG filters, 40 crisp inline SVGs replacing emojis, Neutral Surround (`saturate(140%)` removed), Warm Studio Brass focus rings, 11px floor, reduced-motion, 44px coarse targets, `#onboarding` modal A11y, native `<button>` `.light-item`.
  - `830b261` `[W1-hotfix-csp]` `fix(security)`: added `'wasm-unsafe-eval'` to CSP `script-src` after live browser verification caught `WebAssembly.instantiate()` blocked for `MeshoptDecoder`, and fixed `#btn-tutor` sparkle SVG viewBox clip.
- **Independent verification catches (resolved before integration):**
  - `verify-studio-perf` caught `highlightLight()` missing `onChange()` at rest + placeholder `requestRender` (`perf-studio` fixed in 1 round).
  - `verify-color` caught `diagram.js` calling `render()` before drag callback (1-frame stale rig marker ink) (`color-math` fixed in 1 round).
  - `verify-pwa` caught `vite-plugin-pwa` `includeManifestIcons: true` duplicating `manifest.webmanifest` & `icon-192.png` (`pwa-bundle` fixed in 1 round).
  - Live `browser` verifier caught `script-src 'self'` blocking `MeshoptDecoder` WASM (`fix-csp-wasm` fixed and re-verified green with 0 CSP/WASM errors).
- **Metrics delta:** Vitest `134 -> 250` (+116 tests, 15/15 files green); largest initial JS gzip `267.96 kB -> 168.79 kB` (-37%); `main` entry gzip `52.51 kB -> 38.26 kB` (-27%); SW precache `3.07 MB -> 1.08 MiB` (-65%, 0 dupes); `index.html` idle GPU `Spinning -> 0% GPU`; unlabeled visible inputs `8 -> 0`; unnamed visible buttons `13 -> 0`.
