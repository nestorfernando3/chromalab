# ChromaLab Autopilot — Prioritized Backlog & Open Findings

> Impact: `H` (High), `M` (Medium), `L` (Low) | Effort: `S` (Small), `M` (Medium), `L` (Large)
> Status: `READY`, `IN_PROGRESS`, `DONE`, `BLOCKED`, `DEFERRED`

## Completed Waves (42+ Feature/Fix/Consolidation/Release Commits)

- **Wave 1 (Foundation):** `W1-01`..`W1-08` + `W1-hotfix-csp` — **DONE** (9 commits, `134 -> 250` tests).
- **Wave 2 (Pedagogy, Apartment Features, Lazy Bundles & Unity):** `W2-01`..`W2-08` — **DONE** (8 commits, `250 -> 301` tests, `0` console errors).
- **Wave 3 (Consolidation — Refactor, Tech Debt, Lifecycle, Tests & Docs):** `W3-01`..`W3-08` — **DONE** (8 commits, `301 -> 379` tests, `dist/` `3.2 -> 2.9 MB`, `-298 kB` PNGs, zero duplicate helpers).
- **Wave 4 (Expansion & Deep Optimization):** `W4-01`..`W4-08` — **DONE** (8 commits, `379 -> 427` tests, Apartamento 4A `-89.9%` geometries & `-41.3%` draw calls, Lesson #9 `perceptual` OKLCH+CVD, Calibration Trio viewpoint + Unity C#/YAML sync, bidirectional JSON Preset Import, Studio `?` shortcuts + `Shift+R` + live Key/Fill telemetry, PWA `workbox-window` & multi-tab hardening).
- **Wave 5 (v1.1.0 — Apartamento 4A Default, Practical Lab Instruments, Progressive Disclosure, Asset/CSP/CI Hardening):** `477b7b9`..`61bf2c1` — **DONE** (9 engineering commits + release docs, `427 -> 476` tests across `20` files, Apartamento 4A promoted to default `/` with Leica Photometric Meter / 3-way Isolation / linearRGB CVD & Mono / lazy `1280×860` PNG sheet export / deterministic Live Lab Check, progressive-disclosure accordions & 3-cue Studio onboarding, `188 -> 124` Apartment draw calls `-34.0%`, `687.9 -> 602.7 KB` 7 GLBs, `fabric_normal.webp -40.7%`, strict `style-src 'self'` + `worker-src 'self'` CSP, bundled `src/pwa.css`, `AiTutorGemini.js` split, `vite 7.3.8` / `0` prod vulns, `pull_request` verify + least-privilege deploy CI, Unity URP Forward+ parity, 22-screenshot Desktop/Tablet/Mobile visual audit passing).

## Wave 5 Resolved & Remaining Backlog (Ready for Wave 6+)

| ID    | Area               | Impact | Effort | Status   | Finding / Recommendation & Source                                                                                                                                                                          |
| ----- | ------------------ | ------ | ------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W5-03 | Bundle / PWA Diet  | M      | M      | DONE     | Split `AiTutor.js` online Gemini API client into lazy `src/ui/AiTutorGemini.js` and excluded `AiTutorGemini-*.js` from SW precache alongside `vendor-genai` (`477b7b9`, `1a70a24`).                        |
| W5-05 | Bundle / Hygiene   | L      | S      | DONE     | Pointed `src/apartment/unity-bridge.js` import to `../utils/color-core.js` so `unity-bridge` skips Studio-only color utilities.                                                                            |
| W5-06 | QA / Browser Smoke | M      | S      | DONE     | Completed 22-PNG multi-viewport Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844`) `visual-audit.mjs` verification on `/` (Apartamento 4A) & `/studio.html` + live GitHub Pages HTTP check. |
| W6-01 | Studio / Sharing   | M      | M      | READY    | Shareable Studio Lighting State via lazy hardened offline JSON export/import (`src/utils/studio-preset-io.js`, `schemaVersion: '1.0.0'`, `maxBytes: 65536`, `MAX_LIGHTS: 12`, `#185` F6).                  |
| W6-02 | Bundle / Apt Diet  | M      | M      | READY    | Lazy-split Apartment mobile touch & bottom-sheet gesture handlers (`src/apartment/touch-sheet-controls.js`, `-9.1 kB` raw / `-2.8 kB` gz off desktop initial `main-*.js`, `#188` F6).                      |
| W6-03 | Unity / Visuals    | M      | S      | READY    | Optional global URP `Volume` (`ColorAdjustments.saturation = -100f`) toggled via `M` key in `unity/Apartment4A` to match web Mono value-check parity (`#184` F5).                                          |
| W6-04 | Bundle / i18n      | L      | L      | DEFERRED | Splitting `src/presets.js` (`33.5 kB` min) into async ES/EN locale chunks saves ~6 kB gz but requires async refactor across 20+ sync callers/tests (`#188` F6 — deferred).                                 |
