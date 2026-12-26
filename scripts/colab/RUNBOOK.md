# ChromaLab — Remote Compute (Kaggle / Colab) & Asset Optimization Runbook

Reproducible pipeline for generating ChromaLab's educational 3D models (`oklch_solid.glb`, `studio_still_life.glb`), optimizing all 7 studio GLBs with **Meshopt + WebP**, baking ambient occlusion maps, and generating palette-quantized PWA icons, OpenGraph card, `128×128` WebP model thumbnails, and Apartamento 4A seamless WebP PBR textures.

---

## 1. Pipeline Scripts (`scripts/colab/`)

| Script                                       | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| :------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/colab/generate_blender_models.py`   | Generates `oklch_solid.glb` (3D perceptual OKLCH / Munsell solid with cutaway wedge & neutral lightness axis) and `studio_still_life.glb` (sculpted pedestal with non-overlapping UVs, draped linen cloth, matte diffuse sphere `roughness=0.92`, brushed metallic cylinder `metallic=0.85, roughness=0.22`, glossy calibration block). Runs inside Blender (`bpy` / Cycles GPU AO bake, plus `--bake-glb-ao` for existing GLBs) OR pure Python mode. |
| `scripts/colab/optimize_models.sh`           | Runs `@gltf-transform/cli` + Node `@gltf-transform/core` (`--compress meshopt --meshopt-level high --weld true --simplify-lock-border true`) on all 7 models, enforces `doubleSided: false` on watertight meshes, strips redundant `TANGENT` attributes (`female_head.glb`), re-encodes oversized normal maps (`croissant.glb`), packs baked AO into `marble_bust.glb` ARM R-channel (`--marble-ao`), and validates glTF 2.0 + `< 800 KB` budget.     |
| `scripts/colab/generate_brand_assets.py`     | Generates palette-quantized `public/icons/*` (`192×192`, `512×512`, `512×512` maskable with 20% safe zone, `180×180` Apple touch icon; `< 85 KB` total), `public/og-image.png` (`1200×630`, `< 75 KB`), and `public/thumbnails/models/*.webp` (`128×128` WebP thumbnails for all 7 models).                                                                                                                                                           |
| `scripts/colab/generate_apartment_assets.py` | Generates 6 seamless WebP PBR & horizon textures for Apartamento 4A (`floor_albedo.webp`, `floor_normal.webp`, `floor_roughness.webp`, `counter_normal.webp`, `fabric_normal.webp`, `city_horizon.webp`) under `public/textures/apartment/` (`< 450 KB` total). Supports `--only <filename>`, Colab/Kaggle (`numpy` + `Pillow`), and pure-Python/Pillow + `cwebp` fallback.                                                                           |

---

## 2. Recommended Remote Compute Workflow: Google Kaggle (`kaggle-offload`, HTTPS REST)

Prefer **Kaggle** (`kaggle-offload`) for headless batch Blender Cycles baking and heavy asset pipelines:

- Uses pure **HTTPS REST** (no WebSockets — works reliably even behind WebSocket-blocking egress proxies).
- Uses free weekly accelerator quota (`NvidiaTeslaT4` T4×2 GPU `30h/wk` + `TpuV5E8` `20h/wk`), preserving paid Colab compute units.
- Keeps every uploaded input dataset and pushed kernel **private** (`"is_private": "true"`), and `--cleanup` deletes temporary remote resources after output download.

### Step A — Blender Cycles GPU AO Bake + Batch GLB Optimization on Kaggle T4×2

```bash
kaggle-offload \
  --profile gpu \
  --name chromalab-assets-gpu \
  --in public/models \
  --in scripts/colab/generate_blender_models.py \
  --in scripts/colab/optimize_models.sh \
  --out ./kaggle-out \
  --cleanup \
  --cmd '
    set -euo pipefail
    curl -fsSL https://nodejs.org/dist/v22.14.0/node-v22.14.0-linux-x64.tar.xz -o /tmp/node.tar.xz
    mkdir -p /tmp/node && tar -xJf /tmp/node.tar.xz -C /tmp/node --strip-components=1
    export PATH="/tmp/node/bin:$PATH"
    npm install -g --no-audit --no-fund @gltf-transform/cli@4
    export NODE_PATH="$(npm root -g)"
    apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq libxi6 libxrender1 libxxf86vm1 libxfixes3 libxkbcommon0 libgl1 libglu1-mesa libsm6 webp
    curl -fsSL https://download.blender.org/release/Blender4.2/blender-4.2.7-linux-x64.tar.xz -o /tmp/blender.tar.xz
    mkdir -p /tmp/blender && tar -xJf /tmp/blender.tar.xz -C /tmp/blender --strip-components=1
    mkdir -p /tmp/work "$KAGGLE_OUT/models"
    GLTF_TRANSFORM_CMD=gltf-transform bash "$KAGGLE_IN/optimize_models.sh" --extract-geom "$KAGGLE_IN/models/marble_bust.glb" /tmp/work/marble_bust_geom.glb
    /tmp/blender/blender --background --python "$KAGGLE_IN/generate_blender_models.py" -- --out /tmp/work --samples 48
    /tmp/blender/blender --background --python "$KAGGLE_IN/generate_blender_models.py" -- --bake-glb-ao /tmp/work/marble_bust_geom.glb --ao-out /tmp/work/marble_bust_ao.png --ao-size 512 --ao-distance 0.18 --samples 48
    cp "$KAGGLE_IN/models/"{head,female_head,croissant,marble_bust,rubber_duck_toy}.glb /tmp/work/
    GLTF_TRANSFORM_CMD=gltf-transform bash "$KAGGLE_IN/optimize_models.sh" --models-dir /tmp/work --out-dir "$KAGGLE_OUT/models" --marble-ao /tmp/work/marble_bust_ao.png
  '
```

_(Pass `--profile cpu` if the free T4 GPU queue is congested; Cycles AO baking on 256²/512² textures runs cleanly on CPU as well.)_

---

## 3. Alternative Remote Workflow: Google Colab (`colab-offload`)

Run from the repository root in a standard macOS terminal with unrestricted WebSocket egress to `*.prod.r.colab.dev`:

### Step A — Generate Blender Models on Colab T4 GPU

```bash
colab-offload \
  --profile t4 \
  --in scripts/colab/generate_blender_models.py \
  --out public/models \
  --apt blender \
  --cmd "blender --background --python /content/in/generate_blender_models.py -- --out /content/out"
```

### Step B — Batch Optimize GLBs on Colab CPU

```bash
colab-offload \
  --profile cpu \
  --in public/models \
  --in scripts/colab/optimize_models.sh \
  --out public/models \
  --apt nodejs npm webp \
  --cmd "npm install -g @gltf-transform/cli@4 && NODE_PATH=\$(npm root -g) GLTF_TRANSFORM_CMD=gltf-transform COLAB_IN=/content/in/models COLAB_OUT=/content/out bash /content/in/optimize_models.sh"
```

### Step C — Generate Palette-Quantized Brand Assets & `128×128` WebP Thumbnails

```bash
python3 scripts/colab/generate_brand_assets.py --public-dir public --models-dir public/models
```

### Step D — Generate Apartamento 4A PBR Textures & Horizon

```bash
python3 scripts/colab/generate_apartment_assets.py --out-dir public/textures/apartment
# Or regenerate a single map (e.g. tuned linen weave normal):
python3 scripts/colab/generate_apartment_assets.py --out-dir public/textures/apartment --only fabric_normal.webp
```

---

## 4. Execution Log & Verified Asset Telemetry

### Phase 2 Remote Compute Attempt & Local Execution Record (2026-12-26)

- **Kaggle Offload Verification (`kaggle-offload` over HTTPS REST):**
  - Pre-check confirmed OAuth auth (`kaggle quota`: `0.00h / 30.00h` GPU, `0.00h / 20.00h` TPU) and clean Colab state (`0` active sessions; Colab WebSocket exec remains proxy-blocked in sandbox).
  - Private input dataset upload and private kernel push succeeded cleanly over HTTPS REST for both `--profile gpu` (`chromalab-assets-gpu`) and `--profile cpu` (`chromalab-assets-cpu`), but Kaggle's external worker queue held both jobs in `KernelWorkerStatus.QUEUED` (>7 min GPU, >4 min CPU).
  - Both temporary private kernels and datasets were immediately cancelled and deleted (`kaggle kernels delete -y` + `kaggle datasets delete -y`), verified via `kaggle quota` (`0.00h` GPU / `0.00h` TPU consumed, zero orphaned remote resources).
- **Verified Local M4 Pro Fallback Execution:**
  - Ran `scripts/colab/optimize_models.sh` via staged `@gltf-transform/cli@4.5.1` plus a 3D voxel-hemisphere ambient occlusion bake (`96³` occupancy grid, `48` Fibonacci hemisphere rays/vertex, `512×512` UV atlas with `8px` seam dilation) for `marble_bust.glb`.
  - Tuned `scripts/colab/generate_apartment_assets.py` cosine-bell linen weave + WebP `q=70` for `public/textures/apartment/fabric_normal.webp`.
  - Smoke-tested updated `scripts/colab/generate_brand_assets.py` into a scratch directory: icons `75,823 B` (`< 85 KB`), `og-image.png` `66,339 B` (`< 75 KB`), and 7 `128×128` WebP thumbnails.

### Verified Final 3D Model Sizes (`public/models/`) — Before vs After Phase 2

| File                    |  Before (B) |   After (B) |      Delta | Key Improvements                                                                                   |
| :---------------------- | ----------: | ----------: | ---------: | :------------------------------------------------------------------------------------------------- |
| `female_head.glb`       |     187,056 |     136,120 | **-27.2%** | Stripped redundant `TANGENT` (`45 KB` raw), gentle simplify (`19,218 → 13,068` tris), single-sided |
| `croissant.glb`         |      94,456 |      63,448 | **-32.8%** | `doubleSided: false`; re-encoded `croissant_nor_gl` (`52,922 → 21,944 B`, `-58.5%`)                |
| `marble_bust.glb`       |     192,764 |     189,412 |  **-1.7%** | `doubleSided: false`; baked 3D AO into ARM R-channel (`38.9 → 34.6 KB`) & bound `occlusionTexture` |
| `rubber_duck_toy.glb`   |      55,776 |      55,872 |    `+0.2%` | `doubleSided: false` (eliminates interior backface overdraw)                                       |
| `head.glb`              |      75,928 |      75,928 |     `0.0%` | Already optimal (`EXT_meshopt_compression`, single-sided, no textures)                             |
| `studio_still_life.glb` |      50,496 |      50,496 |     `0.0%` | Already optimal (`5` meshes, `3×256²` WebP PBR/AO)                                                 |
| `oklch_solid.glb`       |      31,412 |      31,412 |     `0.0%` | Already optimal (`COLOR_0` linear OKLCH cutaway)                                                   |
| **Total (7 GLBs)**      | **687,888** | **602,688** | **-12.4%** | **`588.56 KiB` total (`-85,200 B` vs baseline, well below `800 KB` budget)**                       |

### Verified Apartamento 4A Texture Sizes (`public/textures/apartment/`)

| File                   | Dimensions | Before (B) |  After (B) | Role                                                 |
| :--------------------- | :--------: | ---------: | ---------: | :--------------------------------------------------- |
| `floor_albedo.webp`    | `512×512`  |     11,022 |     11,022 | Seamless staggered hardwood plank albedo             |
| `floor_normal.webp`    | `512×512`  |     17,032 |     17,032 | Tangent-space bevel & wood-grain normal map          |
| `floor_roughness.webp` | `512×512`  |     12,414 |     12,414 | Satin wood grain & matte seam roughness map          |
| `counter_normal.webp`  | `256×256`  |      4,390 |      4,390 | Honed marble vein & micro-relief normal map          |
| `fabric_normal.webp`   | `256×256`  |     24,182 | **14,344** | Tuned cosine-bell woven upholstery normal (`-40.7%`) |
| `city_horizon.webp`    | `1024×512` |     15,564 |     15,564 | Seamless night sky dome, stars & distant skyline     |
| **Total (6 WebPs)**    |     —      | **84,604** | **74,766** | **`73.01 KiB` total (`-11.6%`, `< 450 KB` budget)**  |

### Historical Initial Pipeline Record (2026-12-06)

- Initial Colab T4/CPU attempts (`colab-offload`) provisioned and uploaded cleanly, then exited during `colab exec` due to sandbox WebSocket proxy restrictions against `*.prod.r.colab.dev`; sessions were auto-terminated (`0` leaked VMs) and executed via local M4 Pro fallback, reducing the initial `5.1 MB` raw model collection down to `687.9 KB` across 7 Meshopt+WebP GLBs.
