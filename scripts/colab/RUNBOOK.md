# ChromaLab — Colab Offload & Asset Optimization Runbook

Reproducible pipeline for generating ChromaLab's educational 3D models (`oklch_solid.glb`, `studio_still_life.glb`), compressing all studio GLBs with **Meshopt + WebP**, and generating PWA icons, OpenGraph card, and 256×256 model thumbnails.

---

## 1. Pipeline Scripts (`scripts/colab/`)

| Script                                       | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/colab/generate_blender_models.py`   | Generates `oklch_solid.glb` (3D perceptual OKLCH / Munsell solid with cutaway wedge & neutral lightness axis) and `studio_still_life.glb` (sculpted pedestal, draped linen cloth with contact AO, matte diffuse sphere `roughness=0.92`, brushed metallic cylinder `metallic=0.85, roughness=0.22`, glossy calibration block). Runs inside Blender (`bpy` / Cycles) OR pure Python procedural glTF 2.0 mode when `bpy` is absent. |
| `scripts/colab/optimize_models.sh`           | Runs `@gltf-transform/cli` (`--compress meshopt --meshopt-level high --texture-compress webp --texture-size 512/256 --weld true --simplify --simplify-lock-border true`) on all 7 models, preserves model origins/units, validates `glTF` v2 headers and `< 800 KB` total size, and optionally removes `female_portrait.glb` and uncompressed `.gltf`/`.bin`/`.jpg` subfolders (`--cleanup`).                                     |
| `scripts/colab/generate_brand_assets.py`     | Generates `public/icons/*` (`192×192`, `512×512`, `512×512` maskable with 20% safe zone, `180×180` Apple touch icon), `public/og-image.png` (`1200×630` universal social card), and `public/thumbnails/models/*.png` (`256×256` 3D-shaded studio thumbnails).                                                                                                                                                                     |
| `scripts/colab/generate_apartment_assets.py` | Generates 6 seamless WebP PBR & horizon textures for Apartamento 4A (`floor_albedo.webp`, `floor_normal.webp`, `floor_roughness.webp`, `counter_normal.webp`, `fabric_normal.webp`, `city_horizon.webp`) under `public/textures/apartment/` (`< 450 KB` total). Supports Colab (`numpy` + `Pillow`) and local pure-Python/Pillow + `cwebp` fallback without requiring `bpy` or `numpy`.                                           |

---

## 2. Reproducible Google Colab Offload Commands

Run from the repository root in a standard macOS terminal (with unrestricted WebSocket egress to `*.prod.r.colab.dev`):

### Step A — Generate Blender Models on Colab T4 GPU

```bash
~/.local/bin/colab-offload \
  --profile t4 \
  --in scripts/colab/generate_blender_models.py \
  --out public/models \
  --apt blender \
  --cmd "blender --background --python /content/in/generate_blender_models.py -- --out /content/out"
```

### Step B — Batch Compress GLBs on Colab CPU

```bash
~/.local/bin/colab-offload \
  --profile cpu \
  --in public/models \
  --in scripts/colab/optimize_models.sh \
  --out public/models \
  --apt nodejs npm \
  --cmd "npm install -g @gltf-transform/cli && GLTF_TRANSFORM_CMD=gltf-transform COLAB_IN=/content/in/models COLAB_OUT=/content/out bash /content/in/optimize_models.sh"
```

### Step C — Generate Brand Assets & 3D Thumbnails

```bash
python3 scripts/colab/generate_brand_assets.py --public-dir public --models-dir public/models
```

### Step D — Generate Apartamento 4A PBR Textures & Horizon on Colab CPU

```bash
~/.local/bin/colab-offload \
  --profile cpu \
  --in scripts/colab/generate_apartment_assets.py \
  --out public/textures/apartment \
  --pip "pillow numpy" \
  --cmd "python3 /content/in/generate_apartment_assets.py --out-dir /content/out"
```

Local pure-Python/Pillow + `cwebp` fallback (no `bpy` or `numpy` required):

```bash
python3 scripts/colab/generate_apartment_assets.py --out-dir public/textures/apartment
```

---

## 3. Execution Log & Fallback Record (2026-12-06)

### Colab T4 Offload Attempt

Executed:

```bash
~/.local/bin/colab-offload --profile t4 --in scripts/colab/generate_blender_models.py --out <scratch>/colab_out --apt blender --cmd "blender --background --python /content/in/generate_blender_models.py -- --out /content/out"
```

Outcome:

- Session provisioning and upload succeeded:
  - `[colab-offload] Creating 'offload-05ca4f' (profile=t4)...`
  - `[colab] Session READY.`
  - `[colab] Uploaded '.../in.tar.gz' to '/content/_offload_in.tar.gz'`
- Kernel WebSocket execution failed due to the sandbox proxy environment closing WebSocket upgrades:
  - `jupyter_kernel_client/wsclient.py` → `websocket._app.py:194` → `WebSocketConnectionClosedException: Connection is already closed.`
  - `[colab-offload] Command failed with exit code 1: /Users/nestor/.local/bin/colab --auth=adc exec -s offload-05ca4f --timeout 0.0`
- Automatic cleanup succeeded (`[colab] Session terminated.`), verified via `colab --auth=adc sessions` (`[colab] No active sessions found on server.`).

### Local M4 Pro Fallback Execution (Verified)

Per the Proxy / WebSocket fallback contract, the complete pipeline was executed locally on Apple M4 Pro:

1. `python3 scripts/colab/generate_blender_models.py --out public/models`
   - Generated `public/models/oklch_solid.glb` (`176,900 bytes` pre-compression)
   - Generated `public/models/studio_still_life.glb` (`244,452 bytes` pre-compression)
2. `python3 scripts/colab/generate_brand_assets.py --public-dir public --models-dir public/models`
   - Generated `public/icons/icon-192.png` (`192×192`), `icon-512.png` (`512×512`), `icon-maskable-512.png` (`512×512`), `apple-touch-icon.png` (`180×180`)
   - Generated `public/og-image.png` (`1200×630`)
   - Generated 7 `256×256` 3D-shaded model thumbnails under `public/thumbnails/models/`
3. `bash scripts/colab/optimize_models.sh --models-dir public/models --out-dir public/models --cleanup`
   - Note: `public/models/croissant/croissant_1k.gltf` referenced a missing `textures/croissant_arm_1k.jpg` file on disk; `stage_croissant` in `optimize_models.sh` stripped the dangling reference in a temporary staging copy (`roughnessFactor: 0.65, metallicFactor: 0.0`) before invoking `@gltf-transform/cli` `4.5.1`.
   - Replaced the broken `94 B` `marble_bust.glb` stub with compressed `marble_bust.glb` (`188.25 KB`).
   - Removed unreferenced `public/models/female_portrait.glb` and uncompressed subfolders (`croissant/`, `marble_bust_01/`, `rubber_duck_toy/`).

### Verified Final Model Sizes (`public/models/`)

| File                    |                                        Size | Extensions                                                                                                            |
| :---------------------- | ------------------------------------------: | :-------------------------------------------------------------------------------------------------------------------- |
| `oklch_solid.glb`       |                         30.68 KB (31,412 B) | `EXT_meshopt_compression`, `KHR_mesh_quantization`                                                                    |
| `studio_still_life.glb` |                         49.31 KB (50,496 B) | `EXT_meshopt_compression`, `EXT_texture_webp`, `KHR_mesh_quantization`                                                |
| `rubber_duck_toy.glb`   |                         54.47 KB (55,776 B) | `EXT_meshopt_compression`, `EXT_texture_webp`, `KHR_materials_ior`, `KHR_materials_specular`, `KHR_mesh_quantization` |
| `head.glb`              |                         74.15 KB (75,928 B) | `EXT_meshopt_compression`, `KHR_mesh_quantization`                                                                    |
| `croissant.glb`         |                         92.24 KB (94,456 B) | `EXT_meshopt_compression`, `EXT_texture_webp`, `KHR_mesh_quantization`                                                |
| `female_head.glb`       |                       182.67 KB (187,056 B) | `EXT_meshopt_compression`, `EXT_texture_webp`, `KHR_mesh_quantization`                                                |
| `marble_bust.glb`       |                       188.25 KB (192,764 B) | `EXT_meshopt_compression`, `EXT_texture_webp`, `KHR_mesh_quantization`                                                |
| **Total (7 GLBs)**      | **671.77 KB (687,888 B / `du -sk` 688 KB)** | **Under 800 KB target (down from 5.1 MB)**                                                                            |

---

## 4. Apartamento 4A PBR Asset Generation Log & Fallback Record

### Colab CPU Offload Attempt

Executed:

```bash
~/.local/bin/colab-offload --profile cpu --in scripts/colab/generate_apartment_assets.py --out public/textures/apartment --pip "pillow numpy" --cmd "python3 /content/in/generate_apartment_assets.py --out-dir /content/out"
```

Outcome:

- Session provisioning and upload succeeded:
  - `[colab-offload] Creating 'offload-7856fd' (profile=cpu)...`
  - `[colab] Creating session 'offload-7856fd'...`
  - `[colab] Session READY.`
  - `[colab-offload] Uploading 1 input path(s)...`
  - `[colab] Uploaded '.../in.tar.gz' to '/content/_offload_in.tar.gz'`
- Kernel WebSocket execution failed because the sandbox proxy rejects WebSocket upgrades to `*.prod.r.colab.dev`:
  - `colab_cli/runtime.py:299` → `jupyter_kernel_client/wsclient.py:267` → `websocket/_app.py:194` → `WebSocketConnectionClosedException: Connection is already closed.`
  - `[colab-offload] Command failed with exit code 1: /Users/nestor/.local/bin/colab --auth=adc exec -s offload-7856fd --timeout 0.0`
- Automatic cleanup terminated the VM (`[colab-offload] Stopping session 'offload-7856fd'...` → `[colab] Session terminated.`), confirmed via `colab --auth=adc sessions` (`[colab] No active sessions found on server.`).

### Local M4 Pro Fallback Execution (Verified)

Executed the pure-Python + Pillow + `cwebp` fallback:

```bash
python3 scripts/colab/generate_apartment_assets.py --out-dir public/textures/apartment
```

### Verified Final Texture Sizes (`public/textures/apartment/`)

| File                   | Dimensions |                    Size | Role                                             |
| :--------------------- | :--------: | ----------------------: | :----------------------------------------------- |
| `floor_albedo.webp`    | `512×512`  |     11,022 B (10.76 KB) | Seamless staggered hardwood plank albedo         |
| `floor_normal.webp`    | `512×512`  |     17,032 B (16.63 KB) | Tangent-space bevel & wood-grain normal map      |
| `floor_roughness.webp` | `512×512`  |     12,414 B (12.12 KB) | Satin wood grain & matte seam roughness map      |
| `counter_normal.webp`  | `256×256`  |       4,390 B (4.29 KB) | Honed marble vein & micro-relief normal map      |
| `fabric_normal.webp`   | `256×256`  |     24,182 B (23.62 KB) | Woven upholstery basketweave normal map          |
| `city_horizon.webp`    | `1024×512` |     15,564 B (15.20 KB) | Seamless night sky dome, stars & distant skyline |
| **Total (6 WebPs)**    |     —      | **84,604 B (82.62 KB)** | **Under 450 KB target**                          |
