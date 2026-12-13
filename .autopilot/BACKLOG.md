# ChromaLab Autopilot — Prioritized Backlog

> Impact: `H` (High), `M` (Medium), `L` (Low) | Effort: `S` (Small), `M` (Medium), `L` (Large)
> Status: `READY`, `IN_PROGRESS`, `DONE`, `BLOCKED`, `DEFERRED`

## Completed Waves

- **Wave 1 (Foundation):** `W1-01`..`W1-08` + `W1-hotfix-csp` — **DONE** (9 commits, `134 -> 250` tests).
- **Wave 2 (Pedagogy, Apartment Features, Lazy Bundles & Unity):** `W2-01`..`W2-08` — **DONE** (8 commits, `250 -> 301` tests, `0` console errors).
- **Wave 3 (Consolidation — Refactor, Tech Debt, Lifecycle, Tests & Docs):** `W3-01`..`W3-08` — **DONE** (8 commits, `301 -> 379` tests, `dist/` `3.2 -> 2.9 MB`, `-298 kB` PNGs, zero duplicate helpers).

## Wave 4 Queue (Pending Wave 4 Expansion & Optimization Audit)

| ID    | Area               | Impact | Effort | Status | Notes                                                                                                                                                                                              |
| ----- | ------------------ | ------ | ------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W4-01 | Pedagogy / Lesson  | H      | M      | READY  | New Lesson #9 ("Perceptual Lightness & Accessible Contrast: OKLCH + CVD" with `defaultColorSpace: 'oklch'`, `harmonyType: 'split'`, recommended `oklch_solid`, 1–9 keyboard shortcuts, ES/EN)      |
| W4-02 | Apartment / Unity  | H      | M      | READY  | Bidirectional Unity/JSON Preset **Import** UI in Apartamento 4A (wired to hardened `parseUnityPresetJson` + `importUnityPresetToApartment` + `applyState` + camera pose restore!)                  |
| W4-03 | Perf / 3D          | H      | M      | READY  | Reduce Apartamento 4A draw calls & geometry allocations in `builder.js` (share unit `BoxGeometry`/`CylinderGeometry` or instancing across repeated props/frames, throttle Studio hover raycasting) |
| W4-04 | UX / Studio        | M      | M      | READY  | Accessible keyboard shortcuts reference modal (`?` key) + live Key/Fill ratio & contrast readout pill in Studio (zero idle GPU)                                                                    |
| W4-05 | Bundle / Chunking  | M      | M      | READY  | Inspect & optimize shared `cvd-*.js` (66 kB) / `apartment-*.js` (121 kB) split so `apartment.html` skips unused Studio drag/helper code                                                            |
| W4-06 | Mobile / A11y / UX | M      | S      | READY  | Wave 4 audit findings across 390px mobile flows, keyboard focus, and newly added Wave 2/3 controls                                                                                                 |
| W4-07 | Security / PWA     | M      | S      | READY  | Wave 4 audit findings across JSON import file safety, SW precache list with new chunks, and offline UX                                                                                             |
| W4-08 | Unity / Docs       | M      | S      | READY  | Wave 4 audit findings across `unity/Apartment4A/` C# runtime ergonomics & classroom exercise cards in `docs/`                                                                                      |
