# Changelog

All notable changes to ChromaLab are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.1.0] - 2026-12-27

### Added

- **Apartamento 4A as default view (`/` / `index.html`):** Promoted the walkable 3D architectural lighting laboratory to the primary landing route, moved Estudio 3D to `/studio.html`, and preserved backward-compatible links at `/apartment.html` via a strict-CSP zero-inline instant redirect (`src/apartment/redirect-entry.js`, `src/apartment/redirect.css`).
- **Practical photometric lab instruments in Apartamento 4A:**
  - Leica-style live **Photometric Meter** (`Key:Fill` + `EV` contrast classification, Practical/Rig illuminance proportion bar, `CCT` range + `ΔK`, exposure, and active light count) with continuous telemetry refreshes during animated transitions.
  - 3-way **Quick Source Isolation** (`Full | Rig Only | Practicals`) with exact state restoration plus 1-click **Mono** toggle (`M` / `V`).
  - Linear-light (`color-interpolation-filters="linearRGB"`) CVD & Mono SVG canvas filters (`src/utils/cvd.js`) keeping HUD chrome untouched.
  - Lazy-loaded **`1280×860` Photometric Practice Sheet PNG exporter** (`src/apartment/apartment-exporter.js`) capturing the 3D view (with active CVD/Mono look), photometric meter, rig state, live diagnostic, and zone table.
  - Deterministic **Live Lab Check** (`src/apartment/lab-check.js`) diagnosing current lighting against physical targets across all 9 lessons.
- **Progressive-disclosure UX streamlining across both surfaces:**
  - Apartamento 4A surfaces primary instruments above the fold (compact Leica meter, 2×2 moods, Space Lighting, Rig, and all 3 practical zones) while collapsing secondary panels into 5 `.apt-accordion` drawers with live state badges.
  - Estudio 3D prioritizes Objective + Practice on the left rail and Harmony + Selected Light + all 7 3D model thumbnails above the fold on the right rail, collapsing secondary details into 5 `.studio-accordion` drawers, paired with a concise 3-cue onboarding card that fits desktop, tablet, and mobile without scrolling.
- **Modular online/offline AI Tutor split & bundled PWA styles:** Split online Gemini BYOK requests into lazy-loaded `src/ui/AiTutorGemini.js` (excluded from Service Worker precache alongside `vendor-genai`) and moved PWA banner/toast styles into bundled `src/pwa.css`.
- **CI pull-request verification:** Added `pull_request` triggers to `.github/workflows/deploy.yml` with a dedicated `verify` job (`prettier`, `npm audit --omit=dev`, `npm test`, `npm run build`) separated from the least-privilege `deploy` job.

### Changed

- **Unified design system & WCAG AA polish (`DESIGN.md`, `style.css`, `src/apartment/apartment.css`, `src/pwa.css`):** Consolidated Apple HIG + Fluent 2 tokens, enforced `>= 4.5:1` AA contrast, `>= 11px` functional typography floor, `>= 44px` coarse-pointer touch targets, mobile blur budget (`<= 1` active `backdrop-filter`), and below-header PWA toast placement with zero overlap across Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844`).
- **Strict Content Security Policy (CSP):** Enforced `style-src 'self'` (zero inline styles or runtime `<style>` injection), `worker-src 'self'`, and `font-src 'self'` across all entrypoints, keeping `'wasm-unsafe-eval'` and `generativelanguage.googleapis.com` strictly isolated to `studio.html`.
- **Color science & telemetry unification:** Reconciled the D65 Planckian blackbody Kelvin curve (`1800K–10000K`, `#fffefa` at `6500K`), unified Key:Fill telemetry computation across Studio 3D and Apartamento 4A (`src/utils/rig-metrics.js`), and normalized `VITE_SITE_URL` / `VITE_BASE` canonical URL injection with zero build warnings.
- **Unity URP Forward+ parity (`unity/Apartment4A`):** Updated the optional URP companion scene, layout manifest, `ApartmentZoneController.cs`, `FirstPersonWalkController.cs`, and `StudioRigController.cs` with Forward+ lighting parity, non-alloc physics/raycasts, and converged zone transitions.

### Fixed

- **Apartamento 4A 3D scene & navigation:** Populated bookshelf books, framed wall artworks, TV screen and laptop meshes, sealed door lintels, replaced coarse bounds with 2D circle-vs-AABB furniture/wall collisions with clean sliding, unlocked WASD movement reliably after interacting with HUD controls, and refined mobile sheet gestures.
- **Estudio 3D lighting, export & AI Tutor:** Fixed Softbox (`RectAreaLight`) `lookAt` orientation, kept `R` camera reset isolated from lesson lighting state, applied LUT-accurate linear-light CVD/Mono rendering in `PracticeExporter`, and hardened `AiTutor` with step filtering, request race guards, and clean offline resets.

### Performance

- **Apartamento 4A draw calls reduced by 34.0% (`188 -> 124`):** Batched repeated architectural/prop meshes into `50` `InstancedMesh` groups alongside `74` regular meshes (`-61.3%` vs initial `320` renderables) and pooled `31` unique `BufferGeometry` instances (`-90.2%` vs initial `316`).
- **3D & texture asset optimization:** Reduced all 7 Meshopt-compressed GLB models by **12.4%** (`687.9 KB -> 602.7 KB`, including baked 3D ambient occlusion on `marble_bust.glb`), reduced `public/textures/apartment/fabric_normal.webp` by **40.7%** (`24.2 KB -> 14.3 KB`), and trimmed total production `dist/` size to `2.9 MB`.
- **Expanded automated test suite:** Grew Vitest coverage to **20 test files / 476 tests** (100% passing).

### Security

- Upgraded Vite dependency resolution to `vite 7.3.8` (`npm audit --omit=dev`: `0` production vulnerabilities).
- Eliminated runtime `<style>` tag injection from `src/pwa.js` to satisfy strict `style-src 'self'` CSP.
- Scoped `.github/workflows/deploy.yml` top-level permissions to `contents: read` with `pages: write` and `id-token: write` restricted strictly to the `deploy` job.

## [1.0.0] - 2026-12-13

### Added

- Open bilingual (`es` / `en`) 3D color and lighting laboratory featuring **Estudio 3D** (9 interactive lessons including OKLCH perceptual lightness and CVD accessibility, keyboard-accessible HSL/OKLCH harmony wheel with live sRGB gamut-clipping badges, top-down Key/Fill/Rim rig radar, 7 Meshopt/WebP 3D models, linear-light Mono & CVD simulation, A/B snapshot compare, `?` shortcuts dialog, PNG practice sheet export, and offline-first / optional BYOK Gemini tutor).
- **Apartamento 4A** walkable first-person architectural lab with 3 practical lighting zones, interactive 3D wall switches, 4 Kelvin moods, continuous `1800K–10000K` per-zone sliders, 5 quick viewpoints (including the Chromatic Calibration Trio), bidirectional JSON preset export/import (`schemaVersion: "1.0.0"`), and optional `unity/Apartment4A` URP companion.
- On-demand WebGL rendering (`0%` idle GPU on both surfaces), offline-first system typography, prompted PWA updates (`vite-plugin-pwa`), bilingual didactic guides (`docs/guia-pedagogica.md`, `docs/pedagogical-guide.md`), and 19 Vitest suites (427 tests).

[Unreleased]: https://github.com/nestorfernando3/chromalab/commits/main
[1.1.0]: https://github.com/nestorfernando3/chromalab/compare/ad485af...main
[1.0.0]: https://github.com/nestorfernando3/chromalab/commits/ad485af
