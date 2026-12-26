#!/usr/bin/env bash
set -euo pipefail

# ChromaLab — Batch GLB Optimization via @gltf-transform/cli (Meshopt + WebP + Surgical Cleanup)
# Usage:
#   Local:  bash scripts/colab/optimize_models.sh --models-dir public/models --out-dir public/models
#   Kaggle: KAGGLE_IN=/kaggle/input/<slug>/models KAGGLE_OUT=/kaggle/working/out bash scripts/colab/optimize_models.sh
#   Colab:  COLAB_IN=/content/in/models COLAB_OUT=/content/out bash scripts/colab/optimize_models.sh

MODELS_DIR="${KAGGLE_IN:-${COLAB_IN:-public/models}}"
OUT_DIR="${KAGGLE_OUT:-${COLAB_OUT:-public/models}}"
DO_CLEANUP=0
MARBLE_AO_PNG=""
GLTF_TRANSFORM_CMD="${GLTF_TRANSFORM_CMD:-npx --yes @gltf-transform/cli}"

EXTRACT_GEOM_IN=""
EXTRACT_GEOM_OUT=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --models-dir) MODELS_DIR="$2"; shift 2 ;;
    --out-dir) OUT_DIR="$2"; shift 2 ;;
    --marble-ao) MARBLE_AO_PNG="$2"; shift 2 ;;
    --extract-geom) EXTRACT_GEOM_IN="$2"; EXTRACT_GEOM_OUT="$3"; shift 3 ;;
    --cleanup) DO_CLEANUP=1; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

mkdir -p "$OUT_DIR"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

# Resolve gltf-transform's node_modules so our surgical helper can require @gltf-transform/core + meshoptimizer
# without installing extra packages into the project repo.
resolve_gt_node_path() {
  local bin_path=""
  if command -v gltf-transform >/dev/null 2>&1; then
    bin_path="$(readlink -f "$(command -v gltf-transform)" 2>/dev/null || python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$(command -v gltf-transform)")"
    dirname "$(dirname "$(dirname "$bin_path")")"
    return 0
  fi
  if [[ -n "${NODE_PATH:-}" ]]; then
    echo "$NODE_PATH"
    return 0
  fi
  echo ""
}

GT_NODE_PATH="$(resolve_gt_node_path)"

# Decompress EXT_meshopt_compression into a clean standard glTF 2.0 GLB (with optional geometry-only mode for Blender import)
# and apply surgical material/attribute polish:
#   - force single-sided (doubleSided = false) on watertight meshes
#   - strip redundant TANGENT vertex attributes
#   - re-encode oversized normal maps to target WebP quality
#   - pack Cycles-baked AO PNG into marble_bust ARM R-channel and bind occlusionTexture
prepare_glb() {
  local input="$1"
  local output="$2"
  local force_single_sided="${3:-false}"
  local strip_tangents="${4:-false}"
  local reencode_normal_q="${5:-0}"
  local marble_ao_png="${6:-}"
  local geom_only="${7:-false}"

  local decoded_glb="$WORK_DIR/dec_$(basename "$output")"
  NODE_PATH="${GT_NODE_PATH}:${NODE_PATH:-}" node --input-type=module - "$input" "$decoded_glb" "$force_single_sided" "$strip_tangents" "$geom_only" <<'JSEOF'
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const nodePaths = (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean);
function resolveMod(name) {
  for (const base of nodePaths) {
    try {
      return require.resolve(name, { paths: [base, path.join(base, '@gltf-transform/cli/node_modules')] });
    } catch {}
  }
  return require.resolve(name);
}

const { NodeIO } = await import(resolveMod('@gltf-transform/core'));
const { ALL_EXTENSIONS } = await import(resolveMod('@gltf-transform/extensions'));
const { dequantize } = await import(resolveMod('@gltf-transform/functions'));
const { MeshoptDecoder, MeshoptEncoder } = await import(resolveMod('meshoptimizer'));

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;

const [inputPath, outputPath, singleSidedStr, stripTangentsStr, geomOnlyStr] = process.argv.slice(2);
const forceSingle = singleSidedStr === 'true';
const stripTangents = stripTangentsStr === 'true';
const geomOnly = geomOnlyStr === 'true';

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder
  });

const doc = await io.read(inputPath);
const root = doc.getRoot();

// Remove Meshopt compression so intermediate GLB is clean uncompressed binary (required for Blender / surgical edits)
for (const ext of root.listExtensionsUsed()) {
  if (ext.extensionName === 'EXT_meshopt_compression') {
    ext.dispose();
  }
}

if (forceSingle) {
  for (const mat of root.listMaterials()) {
    if (mat.getDoubleSided()) {
      mat.setDoubleSided(false);
    }
  }
}

if (stripTangents) {
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const tan = prim.getAttribute('TANGENT');
      if (tan) {
        prim.setAttribute('TANGENT', null);
        tan.dispose();
      }
    }
  }
}

if (geomOnly) {
  for (const mat of root.listMaterials()) {
    mat.setBaseColorTexture(null);
    mat.setNormalTexture(null);
    mat.setMetallicRoughnessTexture(null);
    mat.setOcclusionTexture(null);
    mat.setEmissiveTexture(null);
  }
  for (const tex of root.listTextures()) {
    tex.dispose();
  }
  for (const ext of root.listExtensionsUsed()) {
    if (ext.extensionName === 'EXT_texture_webp') {
      ext.dispose();
    }
  }
  await doc.transform(dequantize());
}

await io.write(outputPath, doc);
JSEOF

  if [[ "$geom_only" == "true" ]]; then
    mv "$decoded_glb" "$output"
    return 0
  fi

  # Optional Python Pillow/cwebp pass for targeted WebP normal re-encode or Cycles AO ARM channel packing
  if [[ "$reencode_normal_q" -gt 0 || ( -n "$marble_ao_png" && -f "$marble_ao_png" ) ]]; then
    python3 - "$decoded_glb" "$output" "$reencode_normal_q" "$marble_ao_png" <<'PYEOF'
import io, json, shutil, struct, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image

src_path, dst_path, norm_q_s, ao_png = sys.argv[1:5]
norm_q = int(norm_q_s)

raw = Path(src_path).read_bytes()
json_len = struct.unpack("<I", raw[12:16])[0]
gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))
bin_start = 20 + json_len
bin_len = struct.unpack("<I", raw[bin_start : bin_start + 4])[0]
bin_data = bytearray(raw[bin_start + 8 : bin_start + 8 + bin_len])

def append_image_bytes(img_bytes: bytes) -> int:
    while len(bin_data) % 4 != 0:
        bin_data.append(0)
    off = len(bin_data)
    bin_data.extend(img_bytes)
    bv_idx = len(gltf["bufferViews"])
    gltf["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": len(img_bytes)})
    return bv_idx

def encode_webp_bytes(pil_img: Image.Image, quality: int) -> bytes:
    buf = io.BytesIO()
    try:
        pil_img.save(buf, "WEBP", quality=quality, method=6)
        return buf.getvalue()
    except Exception:
        cwebp = shutil.which("cwebp")
        if not cwebp:
            raise
        with tempfile.TemporaryDirectory() as td:
            p_in = Path(td) / "in.png"
            p_out = Path(td) / "out.webp"
            pil_img.save(p_in, "PNG")
            subprocess.run([cwebp, "-quiet", "-q", str(quality), "-m", "6", str(p_in), "-o", str(p_out)], check=True)
            return p_out.read_bytes()

def get_tex_source(tex_obj: dict):
    ext = tex_obj.get("extensions", {}).get("EXT_texture_webp", {})
    if "source" in ext:
        return ext["source"]
    return tex_obj.get("source")

if norm_q > 0 and gltf.get("images"):
    textures = gltf.get("textures", [])
    normal_img_indices = set()
    for mat in gltf.get("materials", []):
        nt = mat.get("normalTexture")
        if nt is not None:
            src_idx = get_tex_source(textures[nt["index"]])
            if src_idx is not None:
                normal_img_indices.add(src_idx)
    for img_idx in normal_img_indices:
        im_def = gltf["images"][img_idx]
        bv = gltf["bufferViews"][im_def["bufferView"]]
        orig = bytes(bin_data[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]])
        pil_im = Image.open(io.BytesIO(orig)).convert("RGB")
        re_bytes = encode_webp_bytes(pil_im, quality=norm_q)
        if len(re_bytes) < len(orig):
            im_def["bufferView"] = append_image_bytes(re_bytes)
            im_def["mimeType"] = "image/webp"
            print(f"[prepare] Re-encoded normal img[{img_idx}] {len(orig)}B -> {len(re_bytes)}B (q={norm_q})")

if ao_png and Path(ao_png).is_file() and gltf.get("images"):
    textures = gltf.get("textures", [])
    ao_img = Image.open(ao_png).convert("L")
    for mat in gltf.get("materials", []):
        mr = mat.get("pbrMetallicRoughness", {}).get("metallicRoughnessTexture")
        if mr is None:
            continue
        tex_idx = mr["index"]
        src_idx = get_tex_source(textures[tex_idx])
        if src_idx is None:
            continue
        im_def = gltf["images"][src_idx]
        bv = gltf["bufferViews"][im_def["bufferView"]]
        orig = bytes(bin_data[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]])
        mr_pil = Image.open(io.BytesIO(orig)).convert("RGB")
        ao_resized = ao_img.resize(mr_pil.size, Image.Resampling.LANCZOS) if ao_img.size != mr_pil.size else ao_img
        _, g_ch, _ = mr_pil.split()
        b_ch = Image.new("L", mr_pil.size, 0)
        packed = Image.merge("RGB", (ao_resized, g_ch, b_ch))
        packed_webp = encode_webp_bytes(packed, quality=80)
        im_def["bufferView"] = append_image_bytes(packed_webp)
        im_def["mimeType"] = "image/webp"
        mat["occlusionTexture"] = {"index": tex_idx, "strength": 0.85}
        print(f"[prepare] Packed Cycles AO into ARM img[{src_idx}] ({len(orig)}B -> {len(packed_webp)}B) & bound occlusionTexture")

while len(bin_data) % 4 != 0:
    bin_data.append(0)
gltf["buffers"][0]["byteLength"] = len(bin_data)

json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
while len(json_bytes) % 4 != 0:
    json_bytes += b" "

total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
out_glb = (
    struct.pack("<III", 0x46546C67, 2, total_len)
    + struct.pack("<II", len(json_bytes), 0x4E4F534A)
    + json_bytes
    + struct.pack("<II", len(bin_data), 0x004E4942)
    + bytes(bin_data)
)
Path(dst_path).write_bytes(out_glb)
PYEOF
  else
    mv "$decoded_glb" "$output"
  fi
}

optimize_one() {
  local input="$1"
  local output="$2"
  local tex_size="${3:-512}"
  local simplify_flag="${4:-false}"
  local simplify_ratio="${5:-0.75}"
  local simplify_error="${6:-0.001}"
  local tex_compress="${7:-webp}"
  local tmp_out="$WORK_DIR/opt_$(basename "$output")"

  echo "[optimize] $input -> $output (tex=${tex_size}/${tex_compress}, simplify=${simplify_flag} ratio=${simplify_ratio})"
  $GLTF_TRANSFORM_CMD optimize "$input" "$tmp_out" \
    --compress meshopt \
    --meshopt-level high \
    --texture-compress "$tex_compress" \
    --texture-size "$tex_size" \
    --weld true \
    --simplify "$simplify_flag" \
    --simplify-ratio "$simplify_ratio" \
    --simplify-error "$simplify_error" \
    --simplify-lock-border true
  mv "$tmp_out" "$output"
}

# Fast single-file geometry-only export mode (uncompressed float32, no textures) for headless Blender AO baking
if [[ -n "$EXTRACT_GEOM_IN" ]]; then
  mkdir -p "$(dirname "$EXTRACT_GEOM_OUT")"
  prepare_glb "$EXTRACT_GEOM_IN" "$EXTRACT_GEOM_OUT" false false 0 "" true
  echo "[extract-geom] Wrote uncompressed float32 geometry GLB: $EXTRACT_GEOM_OUT"
  exit 0
fi

# 1. female_head.glb: strip redundant TANGENT, enforce single-sided, gentle simplify (~12-14k tris)
if [[ -f "$MODELS_DIR/female_head.glb" ]]; then
  FH_PREP="$WORK_DIR/prep_female_head.glb"
  prepare_glb "$MODELS_DIR/female_head.glb" "$FH_PREP" true true 0 "" false
  optimize_one "$FH_PREP" "$OUT_DIR/female_head.glb" 512 true 0.68 0.0008 false
fi

# 2. croissant.glb: single-sided + re-encode oversized 52.9 KB normal map to ~20-28 KB WebP
if [[ -f "$MODELS_DIR/croissant.glb" ]]; then
  CR_PREP="$WORK_DIR/prep_croissant.glb"
  prepare_glb "$MODELS_DIR/croissant.glb" "$CR_PREP" true false 46 "" false
  optimize_one "$CR_PREP" "$OUT_DIR/croissant.glb" 512 false 1.0 0.001 false
fi

# 3. marble_bust.glb: single-sided + pack Cycles AO into ARM R-channel & bind occlusionTexture
if [[ -f "$MODELS_DIR/marble_bust.glb" ]]; then
  MB_PREP="$WORK_DIR/prep_marble_bust.glb"
  prepare_glb "$MODELS_DIR/marble_bust.glb" "$MB_PREP" true false 0 "$MARBLE_AO_PNG" false
  optimize_one "$MB_PREP" "$OUT_DIR/marble_bust.glb" 512 false 1.0 0.001 false
fi

# 4. rubber_duck_toy.glb: single-sided + preserve crisp textures
if [[ -f "$MODELS_DIR/rubber_duck_toy.glb" ]]; then
  RD_PREP="$WORK_DIR/prep_rubber_duck_toy.glb"
  prepare_glb "$MODELS_DIR/rubber_duck_toy.glb" "$RD_PREP" true false 0 "" false
  optimize_one "$RD_PREP" "$OUT_DIR/rubber_duck_toy.glb" 512 false 1.0 0.001 false
fi

# 5. head.glb: preserve default model (single-sided, no textures)
if [[ -f "$MODELS_DIR/head.glb" ]]; then
  if [[ ! "$MODELS_DIR/head.glb" -ef "$OUT_DIR/head.glb" ]]; then
    cp "$MODELS_DIR/head.glb" "$OUT_DIR/head.glb"
  fi
fi

# 6. Educational Blender/Procedural GLBs
if [[ -f "$MODELS_DIR/oklch_solid.glb" ]]; then
  optimize_one "$MODELS_DIR/oklch_solid.glb" "$OUT_DIR/oklch_solid.glb" 512 false 1.0 0.001 false
fi

if [[ -f "$MODELS_DIR/studio_still_life.glb" ]]; then
  optimize_one "$MODELS_DIR/studio_still_life.glb" "$OUT_DIR/studio_still_life.glb" 256 false 1.0 0.001 webp
fi

# 7. Verify all 7 GLBs are valid glTF 2.0 binaries with Meshopt, non-empty meshes, and total < 800 KB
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
    const ext = json.extensionsUsed || [];
    if (!ext.includes("EXT_meshopt_compression")) {
      console.error("GLB missing EXT_meshopt_compression:", p);
      process.exit(1);
    }
    totalBytes += buf.length;
    console.log(`  OK  ${file.padEnd(24)} ${(buf.length / 1024).toFixed(2)} KB  ext=${ext.join(",")}`);
  }
  console.log(`Total 7 GLBs: ${(totalBytes / 1024).toFixed(2)} KB (${totalBytes} bytes)`);
  if (totalBytes >= 800 * 1024) {
    console.error("ERROR: Total GLB size exceeds 800 KB target!");
    process.exit(1);
  }
' "$OUT_DIR"

if [[ "$DO_CLEANUP" -eq 1 ]]; then
  rm -rf "$OUT_DIR/croissant" "$OUT_DIR/marble_bust_01" "$OUT_DIR/rubber_duck_toy"
  echo "[cleanup] Removed uncompressed subfolders."
fi
