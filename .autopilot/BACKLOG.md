# ChromaLab Autopilot — Prioritized Backlog

> Impact: `H` (High), `M` (Medium), `L` (Low) | Effort: `S` (Small), `M` (Medium), `L` (Large)
> Status: `READY`, `IN_PROGRESS`, `DONE`, `BLOCKED`, `DEFERRED`

## Wave 1 (Completed — 8/8 Tasks + Hotfix Integrated on `autopilot`)

| ID    | Area                                  | Impact | Effort | Status | Commit               | Summary                                                                                                                                           |
| ----- | ------------------------------------- | ------ | ------ | ------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| W1-01 | Perf / 3D / Mobile                    | H      | M      | DONE   | `d4bdf15`            | Main Studio 0% idle GPU, lazy `RectAreaLight` (-102 kB gz), pointer drag, real `DirectionalLight`, offline GLB recovery                           |
| W1-02 | Perf / 3D / Mobile                    | H      | M      | DONE   | `496f313`            | Apartment 4A on-demand shadows, in-place `setRigIntensity`, 1024px mobile moon shadow, texture hygiene, 12% stick deadzone                        |
| W1-03 | Color / Pedagogy / A11y               | H      | M      | DONE   | `d998552`            | Linear-light Viénot/Machado/BT.709 CVD & Mono, unlocked harmony & analogous drag fixes, OKLCH naming/gamut, cached diagram ring                   |
| W1-04 | Security / Pedagogy / i18n            | H      | M      | DONE   | `cadf1ea`            | Hardened Gemini BYOK tutor, error redaction, prompt fencing, 20s timeout, iframe lock, illuminance ratio math, ES/EN parity                       |
| W1-05 | i18n / Security / Pedagogy            | H      | M      | DONE   | `3de9ac6`            | Localized PracticeExporter with rig geometry & CVD diagram, hardened `dom.js` & `runtime.js`, ES/EN `COPY` key symmetry                           |
| W1-06 | PWA / Bundle                          | H      | S      | DONE   | `6392ddb`            | `manualChunks` (`vendor-three`, `vendor-genai`, `vendor-three-rect-light`), SW precache diet (1.08 MiB, 0 dupes), offline query params            |
| W1-07 | UX / A11y / Mobile / Security         | H      | L      | DONE   | `543c95f`, `830b261` | Main Studio CSP (`wasm-unsafe-eval`), linearRGB SVG filters, 40 inline SVGs, Neutral Surround, Warm Studio Brass, 44px coarse targets, modal A11y |
| W1-08 | UX / A11y / Mobile / Security / Unity | H      | L      | DONE   | `a217452`, `830b261` | Apartment 4A CSP (`wasm-unsafe-eval`), Kelvin swatches, zero `.innerHTML`, Unity import DoS/prototype hardening, sheet safe-area & mobile A11y    |

## Wave 2 Queue (Pending Wave 2 Rotated Audit Refinement)

| ID    | Area                   | Impact | Effort | Status | Notes                                                                                                                                                                                                          |
| ----- | ---------------------- | ------ | ------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W2-01 | Bundle / Assets        | M      | S      | READY  | Convert 7 oversized 256×256 PNG model thumbnails (204 kB) to 128×128 WebP (<35 kB) and update `MODEL_REGISTRY` in `src/model.js`                                                                               |
| W2-02 | Bundle / Perf          | M      | S      | READY  | Lazy dynamic `import()` for `AiTutor`, `PracticeExporter`, and `unity-bridge` inside click handlers (~40 kB raw off initial entry)                                                                             |
| W2-03 | PWA / Security         | M      | M      | READY  | Self-host Inter `.woff2` fonts (or system-font offline-first fallback) and remove third-party Google Fonts CDN requests so CSP enforces strict `style-src 'self'; font-src 'self'` and 100% offline typography |
| W2-04 | PWA                    | H      | M      | READY  | Switch `registerType: 'prompt'` with shared `src/pwa.js` localized update banner + offline-ready feedback on both `index.html` and `apartment.html`                                                            |
| W2-05 | Pedagogy / Feature     | H      | M      | READY  | Add Mono & CVD simulation toggle to Apartamento 4A (`apartment.html`) to fulfill Calibration Trio Step 8 in `docs/guia-pedagogica.md`, and align `warm_cool_split` / Prompt #7                                 |
| W2-06 | Pedagogy / Presets     | M      | M      | READY  | Align Lessons 1–4 initial `lights[].color` with declared `baseHue`/`harmonyType`/`saturation`/`lightness` so first harmony slider touch produces smooth delta                                                  |
| W2-07 | A11y / UX / Mobile     | M      | M      | READY  | Keyboard arrow control on `ColorWheelInstrument` handles (and per-hue sliders when unlocked) + touch-mode `#apt-switch-prompt` in Apartamento 4A                                                               |
| W2-08 | UX / Polish            | M      | S      | READY  | Standardize `apartment.html` UI SVGs to 16–20px `stroke-width="1.75"`, eliminate hardcoded amber/coral hex literals in `apartment.css`, reduce stacked `backdrop-filter` layers on mobile                      |
| W2-09 | Quality / Docs / Unity | M      | M      | READY  | Wave 2 audit findings from Documentation & Teacher Guides, New Lessons & Features, and Unity Bridge (`unity/Apartment4A/`)                                                                                     |
| W3-01 | Consolidation (Wave 3) | M      | M      | READY  | Wave 3 consolidation wave (no new features): deduplicate `localizeValue`, `mulberry32`, Kelvin tables, dead code removal (`switchModelForLighting`, `hideLoading`), expanded integration tests & docs          |
