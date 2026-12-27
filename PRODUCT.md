# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary users:** Visual arts, cinematography, photography, lighting design, and color-theory students and educators, as well as self-directed practitioners exploring perceptual color harmony and architectural lighting in a browser.
- **Usage contexts:** Desktop studio exploration (3D orbit/walkthrough with mouse and keyboard), classroom projection or bilingual self-study (`es` / `en`), and mobile touch walkthroughs (`390px` viewports with virtual dual sticks and gesture bottom sheets).

## Product Purpose

ChromaLab is an open virtual 3D laboratory for learning color theory, perceptual harmony (HSL and OKLCH), color-vision-deficiency (CVD) accessibility, and architectural lighting design. It combines two complementary surfaces:

1. **Apartamento 4A (Default View · `index.html`, live at `https://nestorfernando3.github.io/chromalab/`, with backward-compatible strict-CSP redirect at `apartment.html`):** A walkable first-person 3D architectural apartment (`124` optimized renderables, 2D circle-vs-AABB collisions) configured as an open color and lighting lab with a **Live Photometric Meter** (`Key:Fill` + `EV`, Practical/Rig illuminance share bar, `CCT` range & `ΔK`, Exposure & active light count), 3-way **Quick Light Isolation** (`Full | Rig Only | Practicals`) + 1-click Mono, deterministic **Live Lab Check** diagnostic across all 9 lessons, streamlined progressive-disclosure rails (primary controls above the fold + 5 collapsible `.apt-accordion` drawers), three controllable practical lighting zones (`living`, `study`, `kitchen`), interactive 3D wall switches, continuous `1800K–10000K` per-zone Kelvin sliders (`100K` steps, D65 Planckian blackbody curve), exposure control, architectural mood presets, live linear-light CVD & `Mono` (`V` / `M`) vision simulation on `#apartment-canvas` (HUD intact), instant A/B lighting comparison, a physical chromatic calibration trio (matte diffuse sphere, brushed metallic cylinder, neutral gray card), five viewpoint bookmarks (`1`–`5`, including Calibration Trio), lazy-loaded `1280×860` **Photometric Practice Sheet PNG export**, and bidirectional JSON preset export/import (`schemaVersion: "1.0.0"`) usable directly in the browser or with the optional Unity URP Forward+ companion.
2. **Estudio 3D (`studio.html`, live at `https://nestorfernando3.github.io/chromalab/studio.html`):** An interactive 3D lighting rig (Key, Fill, Rim, Background, Spot, Point, Directional, RectAreaLight softbox) over 7 Meshopt/WebP interchangeable 3D subjects (`602.7 KB` total, including an OKLCH solid, marble bust with baked 3D AO, and Studio Still Life) with 9 bilingual lessons (including OKLCH perceptual lightness, live sRGB gamut clipping, and CVD accessibility), streamlined progressive-disclosure controls (Objective + Practice first, Harmony + Selected Light + all 7 models above the fold, 5 collapsible `.studio-accordion` drawers, and a concise 3-cue onboarding card), keyboard-accessible HSL/OKLCH harmony wheel locking, live Key/Fill telemetry strip, live linear-light CVD & `Mono` (`M`) simulation filters, instant A/B lighting comparison (`A`/`B`), one-click lesson light reset (`Shift+R`), `?` shortcuts reference dialog, LUT-accurate practice sheet PNG export, and an optional offline-first / lazy-loaded BYOK Gemini formative tutor (`AiTutorGemini.js`, session-only key storage by default, automatically locked inside `<iframe>` / `?embed=true`).

## Positioning

- **Open access, zero institutional lock-in:** MIT-licensed and publicly usable without institutional accounts, proprietary hardware, or mandatory API keys.
- **Perceptually honest color math & on-demand rendering:** Grounds lessons in OKLCH perceptual lightness alongside HSL, pairs cinema and Caribbean popular graphics references with spatial tasks, and halts WebGL `requestAnimationFrame` loops completely when idle (`0%` GPU burn at rest).
- **Autonomous web experience:** Every 3D model, lesson, CVD filter, PNG practice sheet export, and Apartamento 4A walkthrough works completely offline/client-side without Unity or Gemini credentials.

## Operating Context

- **Bilingual delivery:** Full Spanish (`es`) and English (`en`) UI, lesson pedagogy, spatial tasks, and tooltips persisted via URL parameters or `localStorage`.
- **Optional companion workflows:** Exports PNG practice sheets with HEX/HSL/OKLCH metadata in the studio, and exports/imports `Apartment4A` JSON lighting + camera presets (`schemaVersion: "1.0.0"`) for creators who also run the optional Unity 2022.3 LTS / Unity 6 URP companion project under `unity/Apartment4A/`.
- **PWA, CSP & static deployment:** Built with Vite (`vite 7.3.8`, `vite-plugin-pwa`, `registerType: 'prompt'`) featuring an accessible update banner (`src/pwa.js` + bundled `src/pwa.css`), multi-page (`index.html` Apartamento 4A default, `studio.html` Studio 3D, and `apartment.html` strict-CSP backward-compatible redirect) offline navigation fallbacks (`vite.config.js`), and strict per-page Content Security Policy (`style-src 'self'`, `worker-src 'self'`, offline-first `font-src 'self'`), served both under `/chromalab/` (GitHub Pages) and root `/` static hosting.

## Capabilities and Constraints

- **3D Studio & Walkthrough Engine:** Three.js (`0.182.0`) with ACES Filmic tone mapping, soft shadow mapping constrained for mobile WebGL light budgets, and procedural + WebP PBR textures (`public/textures/apartment/*.webp`).
- **On-Demand Smart Render Scheduler (Both Surfaces):** Both Main Studio (`createStudioRenderController` in `main.js`, with page-visibility and WebGL context-loss handling) and Apartamento 4A (`createRenderScheduler` in `src/apartment/apartment-lighting.js` / `src/apartment/apartment-main.js`) run `requestAnimationFrame` only during active input, camera orbit/walkthrough movement, look gestures, or lighting transitions, returning to `Idle (0% GPU)` once settled.
- **No-API Baseline:** Zero backend required; optional Gemini tutor requires explicit user-supplied BYOK key.
- **Universal Access Invariant:** No institutional exclusivity or proprietary branding anywhere in code, copy, documentation, or exported assets.

## Brand Commitments

- **Name & Authorship:** ChromaLab (by Néstor De León, MIT License).
- **Pedagogical Voice:** Rigorous yet accessible bilingual instruction bridging optical physics, cinema lighting, and Caribbean popular visual culture.
- **Privacy & Transparency:** Client-side execution; optional external integrations (Gemini BYOK, Unity JSON export) are explicitly labeled optional.

## Evidence on Hand

- `main.js` & `src/`: Main Studio on-demand render controller, `src/presets.js` (9 bilingual color theory, OKLCH/CVD perception, and lighting lessons with cultural references and pedagogical capsules), `src/model.js` (7 Meshopt/WebP subjects totaling `602.7 KB`), `src/lighting.js`, `src/lighting-core.js`, `src/diagram.js` (keyboard HSL/OKLCH wheel & rig radar), `src/ui.js`, `src/onboarding.js`, `src/localization.js`, `src/runtime.js`, `src/pwa.js`, `src/pwa.css`, `src/ui/` (`AiTutor.js`, `AiTutorGemini.js`, `HarmonyControls.js`, `LessonNavigator.js`, `LightControls.js`, `PracticeExporter.js`, `SandboxManager.js`), and `src/utils/` (`color.js`, `color-core.js`, `cvd.js`, `dom.js`, `events.js`, `math.js`, `rig-metrics.js`).
- `src/apartment/`: Modular walkable apartment engine (`config.js`, `builder.js`, `cityscape.js`, `textures.js`, `walk.js`, `apartment-lighting.js`, `apartment-i18n.js`, `lab-check.js`, `apartment-exporter.js`, `unity-bridge.js`, `apartment-ui.js`, `apartment-main.js`, `redirect-entry.js`, `redirect.css`).
- `tests/*.test.js`: Automated Vitest suite (**20 test files, 476 tests** covering color math, D65 Kelvin curve, OKLCH/CVD conversions, studio engine/instruments/accessibility, PWA config & strict-CSP UI, CSS consolidation, pedagogy & BYOK tutor, apartment lab instruments/photometry/export, collision bounds, on-demand render scheduling, and Unity schema parity).
- `CHANGELOG.md`, `docs/guia-pedagogica.md` & `docs/pedagogical-guide.md`: Release history and bilingual instructor/self-study guides with printable Classroom Exercise Cards and Pre-Submission Self-Check rubric.

## Product Principles

1. **Zero-Friction Open Laboratory:** Every core color and lighting experiment runs directly in the browser with no sign-in, license key, or external runtime required.
2. **Perceptual Truth Over Decorative Chrome:** Controls expose real coordinates (Kelvin, percentage intensity, HEX/HSL/OKLCH) and physical light behavior rather than decorative visual noise.
3. **Calm at Rest, Responsive in Motion:** The renderer and interface consume zero GPU cycles when idle and wake instantaneously on user interaction.
4. **Spatial & Cross-Device Parity:** Desktop mouse/keyboard exploration and mobile dual-stick touch walkthroughs share identical pedagogical depth and lighting control.

## Accessibility & Inclusion

- Bilingual Spanish/English parity across all labels, ARIA descriptions, and educational capsules.
- Live linear-light CVD & monochrome simulation (`Normal`, `Protanopia`, `Deuteranopia`, `Tritanopia`, `Mono`) on both Apartamento 4A (`index.html`, canvas-only with HUD intact, `V`/`M` shortcut) and Estudio 3D (`studio.html`).
- WCAG AA contrast (`>= 4.5:1` body text, `>= 3:1` large text), `>= 11px` functional typography floor, keyboard focus rings, `prefers-reduced-motion` support, and `>= 44px` touch targets on coarse-pointer devices.
