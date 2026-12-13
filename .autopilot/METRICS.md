# ChromaLab Autopilot — Baseline & Wave Metrics

## Baseline vs Waves 1–3 Comparison (`autopilot` @ `1dea166`, 2026-12-12)

| Metric                                                | Wave 0 (Baseline)   | Wave 1 (`830b261`)   | Wave 2 (`9517af4`)   | Wave 3 Consolidation (`1dea166`)                                            | Total Delta vs Baseline                          |
| ----------------------------------------------------- | ------------------- | -------------------- | -------------------- | --------------------------------------------------------------------------- | ------------------------------------------------ |
| `npm test` (Vitest)                                   | 8 files / 134 tests | 15 files / 250 tests | 16 files / 301 tests | **19 files / 379 tests** (0 failed)                                         | **+11 files / +245 tests (+182.8%)**             |
| Vite bundle build                                     | 2.64s               | 1.60s                | 1.10s                | **1.47s**                                                                   | **-1.17s (-44.3%)**                              |
| `dist/` total size                                    | 3.1 MB              | 3.1 MB               | 3.2 MB               | **2.9 MB**                                                                  | **-0.2 MB (-6.5%, even with Wave 1–2 features)** |
| Largest initial JS chunk (gzip)                       | 267.96 kB           | 168.79 kB            | 146.44 kB            | **146.44 kB** (`vendor-three`)                                              | **-121.52 kB gzip (-45.3%)**                     |
| `main` entry JS (gzip)                                | 52.51 kB            | 38.26 kB             | 27.77 kB             | **27.93 kB**                                                                | **-24.58 kB gzip (-46.8%)**                      |
| Model thumbnails (`public/thumbnails/models/`)        | 208.8 kB (7 PNGs)   | 208.8 kB             | 8.3 kB (7 WebPs)     | **8.3 kB**                                                                  | **-200.5 kB (-96.0%)**                           |
| Icons + OG image (`public/icons/` + `og-image.png`)   | 440.3 kB            | 440.3 kB             | 440.3 kB             | **142.0 kB** (icons 75.6 kB, OG 66.4 kB)                                    | **-298.3 kB (-67.7%)**                           |
| Precached icon pair (`icon-192` + `apple-touch-icon`) | 61.7 kB             | 61.7 kB              | 61.7 kB              | **17.9 kB**                                                                 | **-43.8 kB (-71.0%)**                            |
| Third-party font requests                             | 3 per page          | 3 per page           | 0                    | **0**                                                                       | **-100% external fonts**                         |
| Console errors (`index` / `apartment`)                | 1 / 1               | 1 / 1                | 0 / 0                | **0 / 0**                                                                   | **0 runtime / CSP / SW errors**                  |
| Idle GPU (`index` / `apartment`)                      | Spinning / 0%       | 0% / 0%              | 0% / 0%              | **0% / 0%** (`scheduler.pause()` + `disposed` guard + `lostpointercapture`) | **0% GPU at rest on both**                       |

## Wave Progression Table

| Wave | Type          | Date       | Tests (Files / Cases) | `dist/` Size | Largest Initial JS (gzip) | `main` JS (gzip) | Icons+Thumbs+OG       | Console Errors |
| ---- | ------------- | ---------- | --------------------- | ------------ | ------------------------- | ---------------- | --------------------- | -------------- |
| 0    | Baseline      | 2026-12-12 | 8 / 134               | 3.1 MB       | 267.96 kB                 | 52.51 kB         | 649.1 kB              | 1 / 1          |
| 1    | Feature & Fix | 2026-12-12 | 15 / 250              | 3.1 MB       | 168.79 kB                 | 38.26 kB         | 649.1 kB              | 1 / 1          |
| 2    | Feature & Fix | 2026-12-12 | 16 / 301              | 3.2 MB       | 146.44 kB                 | 27.77 kB         | 448.6 kB              | 0 / 0          |
| 3    | Consolidation | 2026-12-12 | **19 / 379**          | **2.9 MB**   | **146.44 kB**             | **27.93 kB**     | **150.3 kB (-76.8%)** | **0 / 0**      |
