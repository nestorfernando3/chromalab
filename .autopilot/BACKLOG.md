# ChromaLab Autopilot — Prioritized Backlog & Open Findings

> Impact: `H` (High), `M` (Medium), `L` (Low) | Effort: `S` (Small), `M` (Medium), `L` (Large)
> Status: `READY`, `IN_PROGRESS`, `DONE`, `BLOCKED`, `DEFERRED`

## Completed Waves (33 Feature/Fix/Consolidation Commits)

- **Wave 1 (Foundation):** `W1-01`..`W1-08` + `W1-hotfix-csp` — **DONE** (9 commits, `134 -> 250` tests).
- **Wave 2 (Pedagogy, Apartment Features, Lazy Bundles & Unity):** `W2-01`..`W2-08` — **DONE** (8 commits, `250 -> 301` tests, `0` console errors).
- **Wave 3 (Consolidation — Refactor, Tech Debt, Lifecycle, Tests & Docs):** `W3-01`..`W3-08` — **DONE** (8 commits, `301 -> 379` tests, `dist/` `3.2 -> 2.9 MB`, `-298 kB` PNGs, zero duplicate helpers).
- **Wave 4 (Expansion & Deep Optimization):** `W4-01`..`W4-08` — **DONE** (8 commits, `379 -> 427` tests, Apartamento 4A `-89.9%` geometries & `-41.3%` draw calls, Lesson #9 `perceptual` OKLCH+CVD, Calibration Trio viewpoint + Unity C#/YAML sync, bidirectional JSON Preset Import, Studio `?` shortcuts + `Shift+R` + live Key/Fill telemetry, PWA `workbox-window` & multi-tab hardening).

## Remaining Backlog & Future Findings (Ready for Next Session / Wave 5+)

| ID    | Area               | Impact | Effort | Status   | Finding / Recommendation & Source                                                                                                                                                                     |
| ----- | ------------------ | ------ | ------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W5-01 | Studio / Sharing   | M      | M      | READY    | Shareable Studio Lighting State via lazy hardened offline JSON export/import (`src/utils/studio-preset-io.js`, `schemaVersion: '1.0.0'`, `maxBytes: 65536`, `MAX_LIGHTS: 12`, `#185` F6).             |
| W5-02 | Bundle / Apt Diet  | M      | M      | READY    | Lazy-split Apartment mobile touch & bottom-sheet gesture handlers (`src/apartment/touch-sheet-controls.js`, `-9.1 kB` raw / `-2.8 kB` gz off desktop initial `apartment-*.js`, `#188` F6).            |
| W5-03 | Bundle / PWA Diet  | M      | M      | READY    | Split `AiTutor.js` online Gemini API client (~14 kB) from offline self-critique (`buildOfflineSelfCritique`) so online-only code can be excluded from SW precache alongside `vendor-genai` (`#188`).  |
| W5-04 | Unity / Visuals    | M      | S      | READY    | Optional global URP `Volume` (`ColorAdjustments.saturation = -100f`) toggled via `M` key in `unity/Apartment4A` to match web Mono value-check parity (`#184` F5).                                     |
| W5-05 | Bundle / Hygiene   | L      | S      | READY    | Point `src/apartment/unity-bridge.js` import from `../utils/color.js` to `../utils/color-core.js` so `unity-bridge` chunk doesn't reference Studio-only color utilities (`#188` F3).                  |
| W5-06 | QA / Browser Smoke | M      | S      | READY    | Run live visual + Lighthouse audit on deployed GitHub Pages (`index.html?lesson=perceptual` & `apartment.html`) covering `?` shortcuts dialog, `#rig-telemetry-strip`, Calibration Trio `5`, & 390px. |
| W5-07 | Bundle / i18n      | L      | L      | DEFERRED | Splitting `src/presets.js` (`33.5 kB` min) into async ES/EN locale chunks saves ~6 kB gz but requires async refactor across 20+ sync callers/tests (`#188` F6 — deferred).                            |
