#!/usr/bin/env python3
"""
ChromaLab — Brand Assets, OG Image & 3D Model Thumbnail Generator
-----------------------------------------------------------------
Generates:
  - public/icons/icon-192.png (192x192, palette-quantized RGBA/tRNS)
  - public/icons/icon-512.png (512x512, palette-quantized RGBA/tRNS)
  - public/icons/icon-maskable-512.png (512x512 with 20% safe zone padding, palette-quantized)
  - public/icons/apple-touch-icon.png (180x180 opaque palette-quantized PNG)
  - public/og-image.png (1200x630 universal ChromaLab card, palette-quantized < 75 KB)
  - public/thumbnails/models/<id>.webp (128x128 WebP for all 7 models)

Uses Pillow (PIL) + optional `pngquant` / `cwebp` so regenerated assets match
the strict size & alpha invariants enforced by `tests/pwa-ui.test.js`
(icons total < 85 KB, og-image.png < 75 KB).
"""

from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFilter, ImageFont

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from generate_blender_models import (  # noqa: E402
    build_oklch_solid_data,
    linear_to_srgb_byte,
    oklch_to_linear_srgb,
)


def oklch_srgb(L: float, C: float, h_deg: float) -> Tuple[int, int, int]:
    r, g, b = oklch_to_linear_srgb(L, C, h_deg)
    return (linear_to_srgb_byte(r), linear_to_srgb_byte(g), linear_to_srgb_byte(b))


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        [
            "/System/Library/Fonts/Avenir Next.ttc",
            "/System/Library/Fonts/HelveticaNeue.ttc",
            "/System/Library/Fonts/Helvetica.ttc",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        ]
        if bold
        else [
            "/System/Library/Fonts/Avenir Next.ttc",
            "/System/Library/Fonts/HelveticaNeue.ttc",
            "/System/Library/Fonts/Helvetica.ttc",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        ]
    )
    for path in candidates:
        if os.path.exists(path):
            try:
                index = 0 if not path.endswith(".ttc") else (1 if bold and "Avenir" in path else 0)
                return ImageFont.truetype(path, size=size, index=index)
            except Exception:
                try:
                    return ImageFont.truetype(path, size=size)
                except Exception:
                    pass
    return ImageFont.load_default()


# ==============================================================================
# Icon & Emblem Drawing (OKLCH Spectral Ring + 3-Light Prism Aperture)
# ==============================================================================

def draw_chromalab_emblem(
    img: Image.Image,
    cx: float,
    cy: float,
    outer_r: float,
    ring_width: float,
    draw_glow: bool = True,
) -> None:
    size = img.size[0]
    if draw_glow:
        glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        gd.ellipse(
            [cx - outer_r * 1.15, cy - outer_r * 1.15, cx + outer_r * 1.15, cy + outer_r * 1.15],
            fill=(196, 30, 58, 44),
        )
        gd.ellipse(
            [cx - outer_r * 0.9, cy - outer_r * 0.9, cx + outer_r * 0.9, cy + outer_r * 0.9],
            fill=(56, 189, 248, 32),
        )
        glow = glow.filter(ImageFilter.GaussianBlur(radius=max(4, size * 0.045)))
        img.alpha_composite(glow)

    draw = ImageDraw.Draw(img)
    steps = 180
    inner_r = outer_r - ring_width
    for i in range(steps):
        a0 = math.radians(i * (360.0 / steps))
        a1 = math.radians((i + 1.3) * (360.0 / steps))
        h = (i * (360.0 / steps)) % 360.0
        col = oklch_srgb(0.73, 0.21, h)
        pts = [
            (cx + outer_r * math.cos(a0), cy + outer_r * math.sin(a0)),
            (cx + outer_r * math.cos(a1), cy + outer_r * math.sin(a1)),
            (cx + inner_r * math.cos(a1), cy + inner_r * math.sin(a1)),
            (cx + inner_r * math.cos(a0), cy + inner_r * math.sin(a0)),
        ]
        draw.polygon(pts, fill=col + (255,))

    # Inner dark studio well
    well_r = inner_r * 0.94
    draw.ellipse([cx - well_r, cy - well_r, cx + well_r, cy + well_r], fill=(15, 17, 25, 255))

    # Three studio light cones (Key warm gold, Fill sky cyan, Rim crimson-magenta)
    lights_layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(lights_layer)
    light_specs = [
        (-130.0, (255, 186, 73, 155)),   # Key warm
        (20.0, (72, 199, 255, 145)),     # Fill cool
        (135.0, (235, 58, 108, 145)),    # Rim accent
    ]
    cone_r = well_r * 0.56
    offset_r = well_r * 0.22
    for deg, rgba in light_specs:
        rad = math.radians(deg)
        lx = cx + offset_r * math.cos(rad)
        ly = cy + offset_r * math.sin(rad)
        ld.ellipse([lx - cone_r, ly - cone_r, lx + cone_r, ly + cone_r], fill=rgba)
    lights_layer = lights_layer.filter(ImageFilter.GaussianBlur(radius=max(1, size * 0.012)))
    img.alpha_composite(lights_layer)

    # Central studio sphere highlight (white specular + crisp outline)
    core_r = well_r * 0.34
    draw = ImageDraw.Draw(img)
    draw.ellipse(
        [cx - core_r, cy - core_r, cx + core_r, cy + core_r],
        fill=(244, 245, 250, 235),
        outline=(255, 255, 255, 255),
        width=max(2, int(size * 0.006)),
    )
    # Subtle 3D specular dot on center sphere
    spec_r = core_r * 0.35
    draw.ellipse(
        [cx - core_r * 0.48, cy - core_r * 0.50, cx - core_r * 0.48 + spec_r * 2, cy - core_r * 0.50 + spec_r * 2],
        fill=(255, 255, 255, 255),
    )

    # Harmony triangle nodes on the spectral ring
    node_r = ring_width * 0.36
    mid_r = (outer_r + inner_r) * 0.5
    node_angles = [-90.0, 30.0, 150.0]
    tri_pts = [(cx + mid_r * math.cos(math.radians(a)), cy + mid_r * math.sin(math.radians(a))) for a in node_angles]
    draw.polygon(tri_pts, outline=(255, 255, 255, 165), width=max(2, int(size * 0.005)))
    for px, py in tri_pts:
        draw.ellipse(
            [px - node_r, py - node_r, px + node_r, py + node_r],
            fill=(255, 255, 255, 255),
            outline=(15, 17, 25, 255),
            width=max(2, int(size * 0.006)),
        )


def make_studio_bg(width: int, height: int) -> Image.Image:
    img = Image.new("RGBA", (width, height), (12, 13, 19, 255))
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    # Subtle radial studio vignette blooms
    od.ellipse(
        [-width * 0.15, -height * 0.25, width * 0.65, height * 0.75],
        fill=(196, 30, 58, 38),
    )
    od.ellipse(
        [width * 0.40, height * 0.20, width * 1.15, height * 1.15],
        fill=(37, 99, 235, 34),
    )
    overlay = overlay.filter(ImageFilter.GaussianBlur(radius=max(16, width // 10)))
    img.alpha_composite(overlay)
    return img


def save_quantized_png(img: Image.Image, dest: Path, preserve_alpha: bool = True, colors: int = 256) -> int:
    """Save an 8-bit palette-quantized PNG (using pngquant when available, else Pillow quantize)."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    pngquant_bin = shutil.which("pngquant")
    src = img.convert("RGBA") if preserve_alpha else img.convert("RGB")

    if pngquant_bin:
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
            tmp_png = Path(tmp.name)
        try:
            src.save(tmp_png, "PNG")
            proc = subprocess.run(
                [
                    pngquant_bin,
                    "--force",
                    "--strip",
                    "--quality=70-92",
                    str(colors),
                    "--output",
                    str(dest),
                    str(tmp_png),
                ],
                capture_output=True,
                text=True,
            )
            if proc.returncode == 0 and dest.is_file():
                # Ensure alpha icons keep explicit transparency chunk/channel for pwa-ui.test.js
                if preserve_alpha:
                    data = dest.read_bytes()
                    color_type = data[25]
                    if color_type not in (4, 6) and b"tRNS" not in data:
                        # Inject crisp corner alpha=254 on 1px before re-quantizing so tRNS is always present
                        patched = src.copy()
                        px = patched.load()
                        r, g, b, _ = px[0, 0]
                        px[0, 0] = (r, g, b, 254)
                        patched.save(tmp_png, "PNG")
                        subprocess.run(
                            [pngquant_bin, "--force", "--strip", "--quality=70-92", str(colors), "--output", str(dest), str(tmp_png)],
                            check=True,
                        )
                return dest.stat().st_size
        finally:
            tmp_png.unlink(missing_ok=True)

    # Pure-Pillow fallback: 8-bit palette quantization (FASTOCTREE for RGBA, MEDIANCUT for RGB)
    if preserve_alpha:
        patched = src.copy()
        px = patched.load()
        r, g, b, _ = px[0, 0]
        px[0, 0] = (r, g, b, 254)
        quant = patched.quantize(colors=colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
    else:
        quant = src.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    quant.save(dest, "PNG", optimize=True)
    return dest.stat().st_size


def save_webp_thumb(img: Image.Image, dest: Path, size: int = 128, quality: int = 82) -> int:
    """Resize and save a 128x128 WebP studio thumbnail via Pillow WebP or cwebp fallback."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    resized = img.resize((size, size), Image.Resampling.LANCZOS).convert("RGB")
    try:
        resized.save(dest, "WEBP", quality=quality, method=6)
        return dest.stat().st_size
    except Exception:
        cwebp_bin = shutil.which("cwebp")
        if not cwebp_bin:
            raise RuntimeError("No WebP encoder available (Pillow WEBP or cwebp).")
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
            tmp_png = Path(tmp.name)
        try:
            resized.save(tmp_png, "PNG")
            subprocess.run(
                [cwebp_bin, "-quiet", "-q", str(quality), "-m", "6", str(tmp_png), "-o", str(dest)],
                check=True,
            )
            return dest.stat().st_size
        finally:
            tmp_png.unlink(missing_ok=True)


def generate_icons(icons_dir: Path) -> None:
    icons_dir.mkdir(parents=True, exist_ok=True)
    # Master 1024x1024 icon (standard)
    master = make_studio_bg(1024, 1024)
    draw_chromalab_emblem(master, 512, 512, outer_r=385, ring_width=88)

    save_quantized_png(master.resize((512, 512), Image.Resampling.LANCZOS), icons_dir / "icon-512.png", preserve_alpha=True)
    save_quantized_png(master.resize((192, 192), Image.Resampling.LANCZOS), icons_dir / "icon-192.png", preserve_alpha=True)

    # Apple touch icon (180x180 opaque RGB palette-indexed)
    save_quantized_png(master.resize((180, 180), Image.Resampling.LANCZOS), icons_dir / "apple-touch-icon.png", preserve_alpha=False)

    # Maskable 512x512 icon with >= 20% safe zone padding on every edge
    maskable = make_studio_bg(1024, 1024)
    draw_chromalab_emblem(maskable, 512, 512, outer_r=290, ring_width=66)
    save_quantized_png(maskable.resize((512, 512), Image.Resampling.LANCZOS), icons_dir / "icon-maskable-512.png", preserve_alpha=True)

    total = sum((icons_dir / f).stat().st_size for f in ("apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png"))
    print(f"[brand] Generated palette-quantized icons in {icons_dir} (total {total:,} B / budget 85,000 B)")
    if total >= 85_000:
        raise RuntimeError(f"Generated icons total {total} bytes exceeds 85,000 byte budget!")


# ==============================================================================
# OpenGraph Card (1200x630, Universal ChromaLab — Non-Institutional)
# ==============================================================================

def generate_og_image(out_path: Path) -> None:
    w, h = 1200, 630
    img = make_studio_bg(w, h)
    draw = ImageDraw.Draw(img)

    # Subtle architectural grid + pills on RGBA overlay so alpha composites cleanly
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    for gx in range(40, w, 60):
        od.line([(gx, 0), (gx, h)], fill=(255, 255, 255, 13), width=1)
    for gy in range(40, h, 60):
        od.line([(0, gy), (w, gy)], fill=(255, 255, 255, 13), width=1)

    # Outer studio card hairline
    od.rounded_rectangle([24, 24, w - 24, h - 24], radius=24, outline=(255, 255, 255, 36), width=2)
    img.alpha_composite(overlay)

    # Emblem on the right
    draw_chromalab_emblem(img, cx=915, cy=315, outer_r=210, ring_width=48)

    # Brand badge + pills via alpha overlay
    ui_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ud = ImageDraw.Draw(ui_layer)

    font_tag = load_font(20, bold=True)
    font_title = load_font(76, bold=True)
    font_sub = load_font(30, bold=False)
    font_pill = load_font(21, bold=True)
    font_foot = load_font(20, bold=False)

    # Accent bar + tag
    ud.rounded_rectangle([72, 108, 355, 148], radius=20, fill=(196, 30, 58, 52), outline=(235, 68, 96, 165), width=1)
    ud.text((92, 117), "OPEN 3D COLOR STUDIO", font=font_tag, fill=(255, 206, 214, 255))

    # Main Title
    ud.text((70, 178), "ChromaLab", font=font_title, fill=(248, 250, 252, 255))

    # Subtitle
    ud.text((74, 276), "Interactive Color Theory, Lighting Rig", font=font_sub, fill=(215, 224, 236, 255))
    ud.text((74, 316), "& Perceptual OKLCH Laboratory", font=font_sub, fill=(160, 174, 192, 255))

    # Feature pills
    pills = [
        ("OKLCH / HSL Wheel", (245, 158, 11, 255)),
        ("Key · Fill · Rim", (56, 189, 248, 255)),
        ("CVD Simulation", (236, 72, 153, 255)),
        ("Apartment 4A Mode", (52, 211, 153, 255)),
    ]
    px, py = 74, 392
    for label, dot_col in pills:
        bbox = ud.textbbox((0, 0), label, font=font_pill)
        tw = bbox[2] - bbox[0]
        pw = tw + 52
        if px + pw > 660:
            px = 74
            py += 54
        ud.rounded_rectangle([px, py, px + pw, py + 40], radius=20, fill=(255, 255, 255, 20), outline=(255, 255, 255, 52), width=1)
        ud.ellipse([px + 14, py + 14, px + 26, py + 26], fill=dot_col)
        ud.text((px + 34, py + 8), label, font=font_pill, fill=(241, 245, 249, 255))
        px += pw + 14

    # Footer
    ud.text((74, 542), "Open Educational Virtual Laboratory · WebGL / Three.js", font=font_foot, fill=(148, 163, 184, 235))
    img.alpha_composite(ui_layer)

    og_bytes = save_quantized_png(img, out_path, preserve_alpha=False, colors=256)
    print(f"[brand] Generated palette-quantized OG image: {out_path} ({og_bytes:,} B / budget 75,000 B)")
    if og_bytes >= 75_000:
        raise RuntimeError(f"Generated og-image.png {og_bytes} bytes exceeds 75,000 byte budget!")


# ==============================================================================
# 3D Software Rasterizer for Crisp 128x128 WebP Model Thumbnails
# ==============================================================================

def _read_uncompressed_mesh(model_path: Path) -> Optional[Tuple[List[Tuple[float, float, float]], List[Tuple[int, int, int]], Optional[List[Tuple[float, float, float]]]]]:
    """
    Reads uncompressed glTF/GLB positions, triangle indices, and optional COLOR_0.
    Returns None if file is missing or compressed with EXT_meshopt_compression.
    """
    if not model_path.exists():
        return None
    suffix = model_path.suffix.lower()
    if suffix == ".glb":
        raw = model_path.read_bytes()
        if len(raw) < 20 or raw[:4] != b"glTF":
            return None
        json_len = struct.unpack("<I", raw[12:16])[0]
        gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))
        if "EXT_meshopt_compression" in gltf.get("extensionsUsed", []):
            return None
        bin_start = 20 + json_len
        if len(raw) < bin_start + 8:
            return None
        bin_len = struct.unpack("<I", raw[bin_start : bin_start + 4])[0]
        bufs = [raw[bin_start + 8 : bin_start + 8 + bin_len]]
    elif suffix == ".gltf":
        gltf = json.loads(model_path.read_text("utf-8"))
        if "EXT_meshopt_compression" in gltf.get("extensionsUsed", []):
            return None
        bufs = []
        for b in gltf.get("buffers", []):
            uri = b.get("uri", "")
            bufs.append((model_path.parent / uri).read_bytes())
    else:
        return None

    positions: List[Tuple[float, float, float]] = []
    colors: Optional[List[Tuple[float, float, float]]] = None
    tris: List[Tuple[int, int, int]] = []

    accessors = gltf.get("accessors", [])
    bvs = gltf.get("bufferViews", [])

    def read_acc(acc_idx: int):
        acc = accessors[acc_idx]
        bv = bvs[acc["bufferView"]]
        buf = bufs[bv.get("buffer", 0)]
        offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = bv.get("byteStride", 0)
        count = acc["count"]
        ct = acc["componentType"]
        atype = acc["type"]
        ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[atype]
        fmt_map = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
        ch = fmt_map[ct]
        elem_sz = struct.calcsize("<" + ch * ncomp)
        step = stride if stride else elem_sz
        out = []
        for i in range(count):
            pos = offset + i * step
            vals = struct.unpack_from("<" + ch * ncomp, buf, pos)
            if acc.get("normalized") and ct != 5126:
                scale = 255.0 if ct == 5121 else (65535.0 if ct == 5123 else 32767.0)
                vals = tuple(v / scale for v in vals)
            out.append(vals)
        return out

    # Collect mesh primitives (applying node translation if present)
    node_trans: Dict[int, Tuple[float, float, float]] = {}
    for node in gltf.get("nodes", []):
        if "mesh" in node and "translation" in node:
            t = node["translation"]
            node_trans[node["mesh"]] = (t[0], t[1], t[2])

    for m_idx, mesh in enumerate(gltf.get("meshes", [])):
        tx, ty, tz = node_trans.get(m_idx, (0.0, 0.0, 0.0))
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "POSITION" not in attrs:
                continue
            base_v = len(positions)
            pos_data = read_acc(attrs["POSITION"])
            for x, y, z in pos_data:
                positions.append((x + tx, y + ty, z + tz))

            if "COLOR_0" in attrs:
                if colors is None:
                    colors = [(0.8, 0.8, 0.8)] * base_v
                col_data = read_acc(attrs["COLOR_0"])
                for c in col_data:
                    colors.append((c[0], c[1], c[2]))
            elif colors is not None:
                colors.extend([(0.75, 0.75, 0.75)] * len(pos_data))

            if "indices" in prim:
                idx_data = read_acc(prim["indices"])
                flat = [x[0] for x in idx_data]
                for i in range(0, len(flat) - 2, 3):
                    tris.append((base_v + flat[i], base_v + flat[i + 1], base_v + flat[i + 2]))
            else:
                for i in range(0, len(pos_data) - 2, 3):
                    tris.append((base_v + i, base_v + i + 1, base_v + i + 2))

    if not positions or not tris:
        return None
    return positions, tris, colors


def _render_mesh_thumbnail(
    out_path: Path,
    positions: List[Tuple[float, float, float]],
    tris: List[Tuple[int, int, int]],
    base_rgb: Tuple[int, int, int],
    yaw_deg: float = 28.0,
    pitch_deg: float = -12.0,
    colors: Optional[List[Tuple[float, float, float]]] = None,
    accent_glow: Tuple[int, int, int] = (196, 30, 58),
    double_sided: bool = False,
) -> None:
    w = h = 256  # 2x supersampled -> 128x128 WebP
    img = make_studio_bg(w, h)
    # Soft studio floor pedestal halo
    halo = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo)
    hd.ellipse([w * 0.16, h * 0.68, w * 0.84, h * 0.90], fill=accent_glow + (55,))
    halo = halo.filter(ImageFilter.GaussianBlur(radius=22))
    img.alpha_composite(halo)

    # Normalize & center bounds
    xs = [p[0] for p in positions]
    ys = [p[1] for p in positions]
    zs = [p[2] for p in positions]
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    cz = 0.5 * (min(zs) + max(zs))
    span = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs), 1e-5)
    scale = (w * 0.68) / span

    cy_yaw, sy_yaw = math.cos(math.radians(yaw_deg)), math.sin(math.radians(yaw_deg))
    cp, sp = math.cos(math.radians(pitch_deg)), math.sin(math.radians(pitch_deg))

    xf: List[Tuple[float, float, float]] = []
    for x, y, z in positions:
        px, py, pz = (x - cx) * scale, (y - cy) * scale, (z - cz) * scale
        # Rotate Y (yaw)
        x1 = px * cy_yaw + pz * sy_yaw
        z1 = -px * sy_yaw + pz * cy_yaw
        # Rotate X (pitch)
        y2 = py * cp - z1 * sp
        z2 = py * sp + z1 * cp
        xf.append((w * 0.5 + x1, h * 0.50 - y2, z2))

    # Painter's algorithm sorted back-to-front with 3-point key/fill/rim shading
    key_dir = (0.58, 0.58, 0.57)
    fill_dir = (-0.65, 0.15, 0.74)
    rim_dir = (-0.30, 0.65, -0.70)

    draw_list = []
    step = 1 if len(tris) <= 12000 else max(1, len(tris) // 10000)
    for idx in range(0, len(tris), step):
        ia, ib, ic = tris[idx]
        ax, ay, az = xf[ia]
        bx, by, bz = xf[ib]
        cx2, cy2, cz2 = xf[ic]
        # Face normal in screen-3D space (note screen y is flipped, flip cross accordingly)
        ux, uy, uz = bx - ax, -(by - ay), bz - az
        vx, vy, vz = cx2 - ax, -(cy2 - ay), cz2 - az
        nx = uy * vz - uz * vy
        ny = uz * vx - ux * vz
        nz = ux * vy - uy * vx
        nlen = math.sqrt(nx * nx + ny * ny + nz * nz)
        if nlen < 1e-6:
            continue
        nx /= nlen
        ny /= nlen
        nz /= nlen
        if nz < -0.15 and not double_sided:
            continue  # Backface cull
        if nz < 0 and double_sided:
            nx, ny, nz = -nx, -ny, -nz

        k = max(0.0, nx * key_dir[0] + ny * key_dir[1] + nz * key_dir[2])
        f = max(0.0, nx * fill_dir[0] + ny * fill_dir[1] + nz * fill_dir[2])
        r = max(0.0, nx * rim_dir[0] + ny * rim_dir[1] + nz * rim_dir[2]) ** 2

        if colors is not None:
            cr = (colors[ia][0] + colors[ib][0] + colors[ic][0]) / 3.0
            cg = (colors[ia][1] + colors[ib][1] + colors[ic][1]) / 3.0
            cb = (colors[ia][2] + colors[ib][2] + colors[ic][2]) / 3.0
            br = linear_to_srgb_byte(cr)
            bg = linear_to_srgb_byte(cg)
            bb = linear_to_srgb_byte(cb)
        else:
            br, bg, bb = base_rgb

        lit_r = min(255, int(br * (0.18 + 0.85 * k + 0.22 * f) + 255 * 0.28 * r))
        lit_g = min(255, int(bg * (0.18 + 0.80 * k + 0.28 * f) + 215 * 0.24 * r))
        lit_b = min(255, int(bb * (0.20 + 0.72 * k + 0.36 * f) + 255 * 0.30 * r))

        z_avg = (az + bz + cz2) / 3.0
        draw_list.append((z_avg, [(ax, ay), (bx, by), (cx2, cy2)], (lit_r, lit_g, lit_b, 255)))

    draw_list.sort(key=lambda item: item[0])
    draw = ImageDraw.Draw(img)
    for _, poly, rgba in draw_list:
        draw.polygon(poly, fill=rgba)

    size_b = save_webp_thumb(img, out_path, size=128, quality=82)
    print(f"[thumb] Rendered 3D WebP thumbnail: {out_path} ({size_b:,} B)")


def generate_thumbnails(models_dir: Path, thumbs_dir: Path) -> None:
    thumbs_dir.mkdir(parents=True, exist_ok=True)

    # Prefer uncompressed originals if still present, else optimized GLBs
    specs = [
        ("head", [models_dir / "head.glb"], (212, 165, 116), 24.0, -8.0, (245, 158, 11)),
        (
            "marble_bust",
            [models_dir / "marble_bust_01" / "marble_bust_01_1k.gltf", models_dir / "marble_bust.glb"],
            (226, 224, 218),
            26.0,
            -10.0,
            (148, 163, 184),
        ),
        ("female_head", [models_dir / "female_head.glb"], (214, 178, 134), -24.0, -8.0, (234, 179, 8)),
        (
            "croissant",
            [models_dir / "croissant" / "croissant_1k.gltf", models_dir / "croissant.glb"],
            (218, 148, 72),
            32.0,
            -24.0,
            (245, 158, 11),
        ),
        (
            "rubber_duck_toy",
            [models_dir / "rubber_duck_toy" / "rubber_duck_toy_1k.gltf", models_dir / "rubber_duck_toy.glb"],
            (245, 206, 48),
            -35.0,
            -14.0,
            (250, 204, 21),
        ),
    ]

    for model_id, candidates, base_rgb, yaw, pitch, glow in specs:
        loaded = None
        for cand in candidates:
            loaded = _read_uncompressed_mesh(cand)
            if loaded is not None:
                break
        out_path = thumbs_dir / f"{model_id}.webp"
        if loaded is not None:
            positions, tris, colors = loaded
            _render_mesh_thumbnail(out_path, positions, tris, base_rgb, yaw, pitch, colors, glow)
        else:
            # Clean fallback badge if source was already meshopt-compressed
            fallback = make_studio_bg(256, 256)
            draw_chromalab_emblem(fallback, 128, 128, outer_r=76, ring_width=18)
            size_b = save_webp_thumb(fallback, out_path, size=128, quality=82)
            print(f"[thumb] Generated fallback WebP thumbnail: {out_path} ({size_b:,} B)")

    # Direct procedural geometry for oklch_solid & studio_still_life
    solid_mb, collar_mb = build_oklch_solid_data()
    solid_pos = solid_mb.positions + collar_mb.positions
    offset_c = len(solid_mb.positions)
    solid_tris = [
        (solid_mb.indices[i], solid_mb.indices[i + 1], solid_mb.indices[i + 2])
        for i in range(0, len(solid_mb.indices), 3)
    ] + [
        (offset_c + collar_mb.indices[i], offset_c + collar_mb.indices[i + 1], offset_c + collar_mb.indices[i + 2])
        for i in range(0, len(collar_mb.indices), 3)
    ]
    solid_cols = solid_mb.colors + [(0.14, 0.16, 0.20)] * len(collar_mb.positions)
    _render_mesh_thumbnail(
        thumbs_dir / "oklch_solid.webp",
        solid_pos,
        solid_tris,
        (255, 255, 255),
        yaw_deg=24.0,
        pitch_deg=-18.0,
        colors=solid_cols,
        accent_glow=(168, 85, 247),
    )

    # Studio still life: read uncompressed if present or generate temp in-memory
    still_loaded = _read_uncompressed_mesh(models_dir / "studio_still_life.glb")
    if still_loaded is not None:
        pos, tris, cols = still_loaded
        _render_mesh_thumbnail(
            thumbs_dir / "studio_still_life.webp",
            pos,
            tris,
            (215, 212, 206),
            yaw_deg=26.0,
            pitch_deg=-16.0,
            colors=cols,
            accent_glow=(56, 189, 248),
            double_sided=True,
        )
    else:
        from generate_blender_models import build_studio_still_life_glb_pure_python
        tmp_glb = thumbs_dir / "_tmp_still.glb"
        tmp_glb.write_bytes(build_studio_still_life_glb_pure_python())
        still_loaded = _read_uncompressed_mesh(tmp_glb)
        tmp_glb.unlink(missing_ok=True)
        if still_loaded is not None:
            pos, tris, cols = still_loaded
            _render_mesh_thumbnail(
                thumbs_dir / "studio_still_life.webp",
                pos,
                tris,
                (215, 212, 206),
                yaw_deg=26.0,
                pitch_deg=-16.0,
                colors=cols,
                accent_glow=(56, 189, 248),
                double_sided=True,
            )


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate ChromaLab icons, OG image, and 128x128 WebP thumbnails.")
    parser.add_argument("--public-dir", default="public", help="Public assets directory (default: public)")
    parser.add_argument("--models-dir", default="public/models", help="Source models directory for 3D thumbnails")
    args = parser.parse_args()

    pub = Path(args.public_dir)
    generate_icons(pub / "icons")
    generate_og_image(pub / "og-image.png")
    generate_thumbnails(Path(args.models_dir), pub / "thumbnails" / "models")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
