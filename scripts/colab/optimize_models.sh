#!/usr/bin/env bash
set -euo pipefail

# ChromaLab M2 — Batch GLB Compression via @gltf-transform/cli (Meshopt + WebP)
# Usage:
#   Local: bash scripts/colab/optimize_models.sh --models-dir public/models --cleanup
#   Colab: COLAB_IN=/content/in COLAB_OUT=/content/out bash scripts/colab/optimize_models.sh

MODELS_DIR="${COLAB_IN:-public/models}"
OUT_DIR="${COLAB_OUT:-public/models}"
DO_CLEANUP=0
GLTF_TRANSFORM_CMD="${GLTF_TRANSFORM_CMD:-npx --yes @gltf-transform/cli}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --models-dir) MODELS_DIR="$2"; shift 2 ;;
    --out-dir) OUT_DIR="$2"; shift 2 ;;
    --cleanup) DO_CLEANUP=1; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

mkdir -p "$OUT_DIR"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

# Ensure croissant_1k.gltf builds cleanly even when croissant_arm_1k.jpg is absent in source folder
stage_croissant() {
  local src_dir="$1"
  local dst_dir="$WORK_DIR/croissant"
  mkdir -p "$dst_dir"
  cp -R "$src_dir/." "$dst_dir/"
  node -e '
    const fs = require("fs");
    const path = require("path");
    const gltfPath = process.argv[1];
    const dir = path.dirname(gltfPath);
    const gltf = JSON.parse(fs.readFileSync(gltfPath, "utf8"));
    const images = gltf.images || [];
    const missingIdx = new Set();
    images.forEach((img, idx) => {
      if (img.uri && !fs.existsSync(path.join(dir, img.uri))) {
        missingIdx.add(idx);
      }
    });
    if (missingIdx.size > 0) {
      const textures = gltf.textures || [];
      const missingTex = new Set();
      textures.forEach((t, idx) => {
        if (missingIdx.has(t.source)) missingTex.add(idx);
      });
      (gltf.materials || []).forEach(mat => {
        const pbr = mat.pbrMetallicRoughness;
        if (pbr && pbr.metallicRoughnessTexture && missingTex.has(pbr.metallicRoughnessTexture.index)) {
          delete pbr.metallicRoughnessTexture;
          pbr.roughnessFactor = pbr.roughnessFactor ?? 0.65;
          pbr.metallicFactor = pbr.metallicFactor ?? 0.0;
        }
        if (mat.normalTexture && missingTex.has(mat.normalTexture.index)) delete mat.normalTexture;
        if (pbr && pbr.baseColorTexture && missingTex.has(pbr.baseColorTexture.index)) delete pbr.baseColorTexture;
      });
      // Compact images and textures so gltf-transform never tries to open missing URIs
      const imgRemap = new Map();
      gltf.images = images.filter((_, idx) => !missingIdx.has(idx));
      let newI = 0;
      images.forEach((_, idx) => { if (!missingIdx.has(idx)) imgRemap.set(idx, newI++); });
      const texRemap = new Map();
      gltf.textures = textures.filter((_, idx) => !missingTex.has(idx)).map(t => ({ ...t, source: imgRemap.get(t.source) }));
      let newT = 0;
      textures.forEach((_, idx) => { if (!missingTex.has(idx)) texRemap.set(idx, newT++); });
      (gltf.materials || []).forEach(mat => {
        const pbr = mat.pbrMetallicRoughness;
        if (pbr?.baseColorTexture) pbr.baseColorTexture.index = texRemap.get(pbr.baseColorTexture.index);
        if (pbr?.metallicRoughnessTexture) pbr.metallicRoughnessTexture.index = texRemap.get(pbr.metallicRoughnessTexture.index);
        if (mat.normalTexture) mat.normalTexture.index = texRemap.get(mat.normalTexture.index);
      });
      fs.writeFileSync(gltfPath, JSON.stringify(gltf, null, 2));
    }
  ' "$dst_dir/croissant_1k.gltf"
  echo "$dst_dir/croissant_1k.gltf"
}

optimize_one() {
  local input="$1"
  local output="$2"
  local tex_size="${3:-512}"
  local simplify_flag="${4:-true}"
  local tmp_out="$WORK_DIR/$(basename "$output")"

  echo "[optimize] $input -> $output (tex=${tex_size}, simplify=${simplify_flag})"
  $GLTF_TRANSFORM_CMD optimize "$input" "$tmp_out" \
    --compress meshopt \
    --meshopt-level high \
    --texture-compress webp \
    --texture-size "$tex_size" \
    --weld true \
    --simplify "$simplify_flag" \
    --simplify-lock-border true

  mv "$tmp_out" "$output"
}

# 1. Existing subfolder glTFs -> self-contained Meshopt+WebP GLBs
if [[ -f "$MODELS_DIR/croissant/croissant_1k.gltf" ]]; then
  CROISSANT_IN="$(stage_croissant "$MODELS_DIR/croissant")"
  optimize_one "$CROISSANT_IN" "$OUT_DIR/croissant.glb" 512 true
fi

if [[ -f "$MODELS_DIR/marble_bust_01/marble_bust_01_1k.gltf" ]]; then
  optimize_one "$MODELS_DIR/marble_bust_01/marble_bust_01_1k.gltf" "$OUT_DIR/marble_bust.glb" 512 true
fi

if [[ -f "$MODELS_DIR/rubber_duck_toy/rubber_duck_toy_1k.gltf" ]]; then
  optimize_one "$MODELS_DIR/rubber_duck_toy/rubber_duck_toy_1k.gltf" "$OUT_DIR/rubber_duck_toy.glb" 512 true
fi

# 2. Existing GLBs (preserve origins/units)
if [[ -f "$MODELS_DIR/head.glb" ]]; then
  optimize_one "$MODELS_DIR/head.glb" "$OUT_DIR/head.glb" 512 true
fi

if [[ -f "$MODELS_DIR/female_head.glb" ]]; then
  optimize_one "$MODELS_DIR/female_head.glb" "$OUT_DIR/female_head.glb" 512 true
fi

# 3. Educational Blender/Procedural GLBs
if [[ -f "$MODELS_DIR/oklch_solid.glb" ]]; then
  optimize_one "$MODELS_DIR/oklch_solid.glb" "$OUT_DIR/oklch_solid.glb" 512 false
fi

if [[ -f "$MODELS_DIR/studio_still_life.glb" ]]; then
  optimize_one "$MODELS_DIR/studio_still_life.glb" "$OUT_DIR/studio_still_life.glb" 256 false
fi

# 4. Verify all 7 GLBs are valid glTF 2.0 binaries with Meshopt/non-empty meshes and total < 800 KB
node -e '
  const fs = require("fs");
  const path = require("path");
  const outDir = process.argv[1];
  const expected = [
    "head.glb",
    "marble_bust.glb",
    "female_head.glb",
    "croissant.glb",
    "rubber_duck_toy.glb",
    "oklch_solid.glb",
    "studio_still_life.glb"
  ];
  let totalBytes = 0;
  for (const file of expected) {
    const p = path.join(outDir, file);
    if (!fs.existsSync(p)) {
      console.error("Missing expected GLB:", p);
      process.exit(1);
    }
    const buf = fs.readFileSync(p);
    if (buf.length < 100 || buf.toString("utf8", 0, 4) !== "glTF" || buf.readUInt32LE(4) !== 2) {
      console.error("Invalid GLB header:", p);
      process.exit(1);
    }
    const jsonLen = buf.readUInt32LE(12);
    const json = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen));
    if (!json.meshes || json.meshes.length === 0) {
      console.error("GLB has no meshes:", p);
      process.exit(1);
    }
    totalBytes += buf.length;
    console.log(`  OK  ${file.padEnd(24)} ${(buf.length / 1024).toFixed(2)} KB`);
  }
  console.log(`Total 7 GLBs: ${(totalBytes / 1024).toFixed(2)} KB (${totalBytes} bytes)`);
  if (totalBytes >= 800 * 1024) {
    console.error("ERROR: Total GLB size exceeds 800 KB target!");
    process.exit(1);
  }
' "$OUT_DIR"

# 5. Cleanup obsolete duplicate & uncompressed subfolders only after verification passes
if [[ "$DO_CLEANUP" -eq 1 ]]; then
  rm -f "$OUT_DIR/female_portrait.glb"
  rm -rf "$OUT_DIR/croissant" "$OUT_DIR/marble_bust_01" "$OUT_DIR/rubber_duck_toy"
  echo "[cleanup] Removed female_portrait.glb and uncompressed subfolders."
fi
