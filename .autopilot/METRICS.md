# ChromaLab Autopilot — Baseline & Wave Metrics

## Baseline vs Waves 1–4 Final Comparison (`autopilot` @ Wave 4, 2026-12-13)

| Metric                                              | Wave 0 (Baseline)    | Wave 1 (`830b261`)   | Wave 2 (`9517af4`)   | Wave 3 (`1dea166`)   | Wave 4 Final (`d75c6c9`)                                          | Total Delta vs Baseline                                   |
| --------------------------------------------------- | -------------------- | -------------------- | -------------------- | -------------------- | ----------------------------------------------------------------- | --------------------------------------------------------- |
| `npm test` (Vitest)                                 | 8 files / 134 tests  | 15 files / 250 tests | 16 files / 301 tests | 19 files / 379 tests | **19 files / 427 tests** (0 failed, 2.98s)                        | **+11 files / +293 tests (+218.7%)**                      |
| Vite bundle build                                   | 2.64s                | 1.60s                | 1.10s                | 1.47s                | **1.13s**                                                         | **-1.51s (-57.2%)**                                       |
| `dist/` total size                                  | 3.1 MB               | 3.1 MB               | 3.2 MB               | 2.9 MB               | **3.0 MB**                                                        | **-0.1 MB (-3.2%, with 4 waves of features + Lesson #9)** |
| Largest initial JS chunk (gzip)                     | 267.96 kB            | 168.79 kB            | 146.44 kB            | 146.44 kB            | **146.11 kB** (`vendor-three`)                                    | **-121.85 kB gzip (-45.5%)**                              |
| Shared app chunk (`cvd` -> `shared-core`, gzip)     | —                    | —                    | 24.38 kB (`cvd`)     | 24.38 kB (`cvd`)     | **22.34 kB** (`shared-core`, excl. Studio drag/helpers/OKLCH)     | **-2.04 kB gzip (-8.4% even with Lesson #9 added)**       |
| Apartamento 4A unique `BufferGeometry` objects      | 316                  | 316                  | 316                  | 316                  | **32** (`builder.js` unit geometry pool)                          | **-284 geometries (-89.9%)**                              |
| Apartamento 4A renderables (`Mesh + InstancedMesh`) | 320                  | 320                  | 320                  | 320                  | **188** (146 `Mesh` + 42 `InstancedMesh`)                         | **-132 draw calls (-41.3%)**                              |
| Studio hover raycast meshes / tris (3-light rig)    | 9 meshes / 2,424     | 9 meshes / 2,424     | 9 meshes / 2,424     | 9 meshes / 2,424     | **3 hitboxes / 792 tris** (0 allocs, `recursive: false`)          | **-67.3% triangles & 0 per-move allocations**             |
| Studio shadow map updates during camera orbit       | Every frame (`auto`) | Every frame (`auto`) | Every frame (`auto`) | Every frame (`auto`) | **On-demand (`autoUpdate = false`)**                              | **0 shadow re-renders while orbiting**                    |
| Model thumbnails (`public/thumbnails/models/`)      | 208.8 kB (7 PNGs)    | 208.8 kB             | 8.3 kB (7 WebPs)     | 8.3 kB               | **8.3 kB**                                                        | **-200.5 kB (-96.0%)**                                    |
| Icons + OG image (`public/icons/` + `og-image.png`) | 440.3 kB             | 440.3 kB             | 440.3 kB             | 142.0 kB             | **142.0 kB**                                                      | **-298.3 kB (-67.7%)**                                    |
| Third-party font requests                           | 3 per page           | 3 per page           | 0                    | 0                    | **0**                                                             | **-100% external fonts**                                  |
| Idle GPU (`index` / `apartment`)                    | Spinning / 0%        | 0% / 0%              | 0% / 0%              | 0% / 0%              | **0% / 0%** (plus non-movement keys no longer wake Apartment)     | **0% GPU at rest on both**                                |
| Lessons / Apartment viewpoints                      | 8 / 4                | 8 / 4                | 8 / 4                | 8 / 4                | **9 / 5** (+`perceptual` OKLCH+CVD, +`calibration` Trio close-up) | **+1 lesson, +1 viewpoint**                               |

## Wave Progression Table

| Wave | Type          | Date       | Tests (Files / Cases) | `dist/` Size | Largest Initial JS (gzip) | Shared Chunk (gzip) | Apt Draw Calls | Icons+Thumbs+OG       |
| ---- | ------------- | ---------- | --------------------- | ------------ | ------------------------- | ------------------- | -------------- | --------------------- |
| 0    | Baseline      | 2026-12-12 | 8 / 134               | 3.1 MB       | 267.96 kB                 | —                   | 320            | 649.1 kB              |
| 1    | Feature & Fix | 2026-12-12 | 15 / 250              | 3.1 MB       | 168.79 kB                 | —                   | 320            | 649.1 kB              |
| 2    | Feature & Fix | 2026-12-12 | 16 / 301              | 3.2 MB       | 146.44 kB                 | 24.38 kB            | 320            | 448.6 kB              |
| 3    | Consolidation | 2026-12-12 | 19 / 379              | 2.9 MB       | 146.44 kB                 | 24.38 kB            | 320            | 150.3 kB (-76.8%)     |
| 4    | Expansion/Opt | 2026-12-13 | **19 / 427**          | **3.0 MB**   | **146.11 kB**             | **22.34 kB**        | **188 (-41%)** | **150.3 kB (-76.8%)** |
