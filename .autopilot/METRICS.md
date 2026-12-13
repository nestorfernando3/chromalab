# ChromaLab Autopilot — Baseline & Wave Metrics

## Baseline vs Wave 1 vs Wave 2 Comparison (`autopilot` @ `9517af4`, 2026-12-12)

| Metric                                          | Wave 0 (Baseline)               | Wave 1 (`830b261`)              | Wave 2 (`9517af4`)                                          | Total Delta vs Baseline             |
| ----------------------------------------------- | ------------------------------- | ------------------------------- | ----------------------------------------------------------- | ----------------------------------- |
| `npm test` (Vitest)                             | 8 files / 134 tests (607ms)     | 15 files / 250 tests (2.06s)    | **16 files / 301 tests** (1.76s, 0 failed)                  | **+8 files / +167 tests (+124.6%)** |
| Vite bundle build                               | 2.64s                           | 1.60s                           | **1.10s**                                                   | **-1.54s (-58.3%)**                 |
| Largest initial JS chunk (gzip)                 | 267.96 kB (`color-*.js`)        | 168.79 kB (`vendor-three`)      | **146.44 kB** (`vendor-three`)                              | **-121.52 kB gzip (-45.3%)**        |
| `main` entry JS (gzip)                          | 52.51 kB (177.27 kB raw)        | 38.26 kB (119.78 kB raw)        | **27.77 kB** (95.98 kB raw)                                 | **-24.74 kB gzip (-47.1%)**         |
| Model thumbnails (`public/thumbnails/models/`)  | 208.8 kB (7 PNGs)               | 208.8 kB (7 PNGs)               | **8.3 kB** (7 WebPs)                                        | **-200.5 kB (-96.0%)**              |
| SW precache payload (simulated `workbox-build`) | 3.07 MB (62 entries / 26 dupes) | 1.08 MiB (13 entries / 0 dupes) | **~1.05 MiB (0 dupes, `prompt` lifecycle + MPA fallbacks)** | **-66% precache, 0 dupes**          |
| Third-party font requests                       | 3 per page (Google Fonts)       | 3 per page (Google Fonts)       | **0** (100% offline-first)                                  | **-100% external font deps**        |
| `index.html` Console Errors (Live Browser)      | 1 (SW MIME)                     | 1 (SW MIME; 0 CSP)              | **0**                                                       | **0 runtime / CSP / SW errors**     |
| `apartment.html` Console Errors (Live Browser)  | 1 (SW MIME)                     | 1 (SW MIME; 0 CSP)              | **0** (strict `script-src 'self'`, no `'wasm-unsafe-eval'`) | **0 runtime / CSP / SW errors**     |
| `index.html` Idle GPU                           | FAIL (60+ FPS infinite rAF)     | PASS (0% GPU)                   | **PASS (0% GPU)**                                           | Fixed & maintained                  |
| `apartment.html` Idle GPU                       | PASS (`En reposo (0% GPU)`)     | PASS (`En reposo (0% GPU)`)     | **PASS (`En reposo (0% GPU)`)**                             | Maintained + on-demand shadows      |

## Wave Progression Table

| Wave         | Date       | Tests (Files / Cases) | Build Time | Largest Initial JS (gzip) | `main` JS (gzip) | Thumbnails | Console Errors | Key Changes                                                                                     |
| ------------ | ---------- | --------------------- | ---------- | ------------------------- | ---------------- | ---------- | -------------- | ----------------------------------------------------------------------------------------------- |
| 0 (Baseline) | 2026-12-12 | 8 / 134               | 2.64s      | 267.96 kB                 | 52.51 kB         | 208.8 kB   | 1 / 1          | Initial baseline                                                                                |
| 1            | 2026-12-12 | 15 / 250              | 1.60s      | 168.79 kB                 | 38.26 kB         | 208.8 kB   | 1 / 1          | Idle GPU, linear CVD, BYOK security, CSP, SVGs, 44px touch (9 commits)                          |
| 2            | 2026-12-12 | **16 / 301**          | **1.10s**  | **146.44 kB**             | **27.77 kB**     | **8.3 kB** | **0 / 0**      | Apt Mono/CVD, 1800K–10000K sliders, A/B compare, lazy chunks, WebP, Unity yaw, docs (8 commits) |
