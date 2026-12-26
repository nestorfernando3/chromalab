#!/usr/bin/env python3
"""
ChromaLab M1 — Apartamento 4A Seamless PBR Texture & Horizon Generator
-----------------------------------------------------------------------
Generates 6 seamless, tileable WebP assets for Apartamento 4A under `--out-dir`:
  1. floor_albedo.webp    (512x512) - Warm oak/walnut hardwood planks (tileable 6x4)
  2. floor_normal.webp    (512x512) - Tangent-space plank bevel & wood grain normal map
  3. floor_roughness.webp (512x512) - Satin wood grain + matte recessed joints roughness map
  4. counter_normal.webp  (256x256) - Honed marble veining & micro-relief normal map
  5. fabric_normal.webp   (256x256) - Woven linen/twill upholstery basketweave normal map
  6. city_horizon.webp    (1024x512) - Seamless nocturnal sky, stars & distant city skyline

Supports:
  - Google Colab / accelerated mode (uses NumPy + Pillow when available, optional bpy check)
  - Pure-Python + Pillow + `cwebp`/`ffmpeg`/`magick` fallback (zero bpy/numpy required)

Usage:
  python3 scripts/colab/generate_apartment_assets.py --out-dir public/textures/apartment
"""

from __future__ import annotations

import argparse
import math
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Callable, Dict, List, Optional, Sequence, Tuple

from PIL import Image, ImageDraw, ImageFilter

try:
    import numpy as np  # type: ignore

    HAS_NUMPY = True
except ImportError:
    np = None  # type: ignore
    HAS_NUMPY = False

try:
    import bpy  # type: ignore

    HAS_BPY = True
except ImportError:
    HAS_BPY = False


MAX_TOTAL_BYTES = 450 * 1024  # < 450 KB contract (SPEC §3.6)

EXPECTED_FILES = (
    "floor_albedo.webp",
    "floor_normal.webp",
    "floor_roughness.webp",
    "counter_normal.webp",
    "fabric_normal.webp",
    "city_horizon.webp",
)


# ==============================================================================
# Deterministic Hashing & Periodic Value Noise Helpers
# ==============================================================================

def hash2d(ix: int, iy: int, seed: int = 1) -> float:
    """Deterministic float in [0, 1) for integer grid coordinates."""
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFF) / 16777216.0


def clamp01(v: float) -> float:
    if v < 0.0:
        return 0.0
    if v > 1.0:
        return 1.0
    return v


def clamp_byte(v: float) -> int:
    iv = int(round(v))
    if iv < 0:
        return 0
    if iv > 255:
        return 255
    return iv


def make_periodic_noise_grid(w: int, h: int, period_x: int, period_y: int, seed: int) -> List[float]:
    """Generate a w x h tileable value-noise grid with exact wrap at boundaries."""
    coarse = [
        [hash2d(cx % period_x, cy % period_y, seed) for cx in range(period_x)]
        for cy in range(period_y)
    ]
    out = [0.0] * (w * h)
    sx = period_x / float(w)
    sy = period_y / float(h)

    col_idx0 = [0] * w
    col_idx1 = [0] * w
    col_u = [0.0] * w
    for x in range(w):
        fx = x * sx
        x0 = int(fx) % period_x
        tx = fx - math.floor(fx)
        u = tx * tx * (3.0 - 2.0 * tx)
        col_idx0[x] = x0
        col_idx1[x] = (x0 + 1) % period_x
        col_u[x] = u

    for y in range(h):
        fy = y * sy
        y0 = int(fy) % period_y
        y1 = (y0 + 1) % period_y
        ty = fy - math.floor(fy)
        v = ty * ty * (3.0 - 2.0 * ty)
        row0 = coarse[y0]
        row1 = coarse[y1]
        base = y * w
        for x in range(w):
            x0 = col_idx0[x]
            x1 = col_idx1[x]
            u = col_u[x]
            a = row0[x0] + (row0[x1] - row0[x0]) * u
            b = row1[x0] + (row1[x1] - row1[x0]) * u
            out[base + x] = a + (b - a) * v
    return out


def height_to_normal_rgb(height: Sequence[float], w: int, h: int, strength: float) -> bytearray:
    """Convert a periodic scalar heightfield (0..1) into tangent-space RGB normal bytes."""
    buf = bytearray(w * h * 3)
    half_s = 0.5 * strength
    for y in range(h):
        ym = ((y - 1) % h) * w
        yc = y * w
        yp = ((y + 1) % h) * w
        for x in range(w):
            xm = (x - 1) % w
            xp = (x + 1) % w
            # Central difference gradient (periodic wrap)
            dhdx = (height[yc + xp] - height[yc + xm]) * half_s
            dhdy = (height[yp + x] - height[ym + x]) * half_s
            nx = -dhdx
            ny = dhdy
            nz = 1.0
            inv_len = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            idx = (yc + x) * 3
            buf[idx] = clamp_byte((nx * inv_len * 0.5 + 0.5) * 255.0)
            buf[idx + 1] = clamp_byte((ny * inv_len * 0.5 + 0.5) * 255.0)
            buf[idx + 2] = clamp_byte((nz * inv_len * 0.5 + 0.5) * 255.0)
    return buf


# ==============================================================================
# NumPy Accelerated Path (Colab / NumPy environments)
# ==============================================================================

def _np_periodic_noise(w: int, h: int, px: int, py: int, seed: int):
    grid = make_periodic_noise_grid(w, h, px, py, seed)
    return np.asarray(grid, dtype=np.float32).reshape((h, w))


def _np_height_to_normal(height_2d, strength: float) -> Image.Image:
    h_xp = np.roll(height_2d, -1, axis=1)
    h_xm = np.roll(height_2d, 1, axis=1)
    h_yp = np.roll(height_2d, -1, axis=0)
    h_ym = np.roll(height_2d, 1, axis=0)
    dx = (h_xp - h_xm) * (0.5 * strength)
    dy = (h_yp - h_ym) * (0.5 * strength)
    nx = -dx
    ny = dy
    nz = np.ones_like(nx)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    rgb = np.empty((height_2d.shape[0], height_2d.shape[1], 3), dtype=np.uint8)
    rgb[..., 0] = np.clip((nx / norm * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    rgb[..., 1] = np.clip((ny / norm * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    rgb[..., 2] = np.clip((nz / norm * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(rgb, mode="RGB")


def generate_floor_maps_numpy(size: int = 512) -> Tuple[Image.Image, Image.Image, Image.Image]:
    w = h = size
    plank_rows = 8
    planks_per_row = 2
    plank_h = h // plank_rows
    plank_w = w // planks_per_row

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    row_idx = (yy // plank_h).astype(np.int32)
    row_y = yy - row_idx * plank_h

    # Stagger odd rows by half a plank
    x_stagger = (xx + (row_idx % 2) * (plank_w * 0.5)) % w
    col_idx = (x_stagger // plank_w).astype(np.int32)
    col_x = x_stagger - col_idx * plank_w

    # Deterministic per-plank variations
    plank_tone = np.zeros((h, w), dtype=np.float32)
    plank_phase = np.zeros((h, w), dtype=np.float32)
    plank_freq = np.zeros((h, w), dtype=np.float32)
    for r in range(plank_rows):
        for c in range(planks_per_row):
            mask = (row_idx == r) & (col_idx == c)
            plank_tone[mask] = (hash2d(c, r, 77) - 0.5) * 18.0
            plank_phase[mask] = hash2d(c, r, 131) * math.tau
            plank_freq[mask] = 0.28 + hash2d(c, r, 211) * 0.16

    # Periodic multi-octave wood grain stretched along X
    n1 = _np_periodic_noise(w, h, 6, 48, 101)
    n2 = _np_periodic_noise(w, h, 14, 96, 202)
    n3 = _np_periodic_noise(w, h, 32, 192, 303)
    warp = (n1 - 0.5) * 8.0 + (n2 - 0.5) * 3.0
    ring_arg = row_y * plank_freq + warp + plank_phase + np.sin(x_stagger * (math.tau / plank_w)) * 1.6
    rings = 0.5 + 0.5 * np.sin(ring_arg)
    grain = rings * 0.65 + n2 * 0.22 + n3 * 0.13

    # Subtle knot features safely inside plank centers
    knot_mask = np.zeros((h, w), dtype=np.float32)
    for r in range(plank_rows):
        for c in range(planks_per_row):
            if hash2d(c, r, 419) < 0.48:
                kx = (c + 0.25 + 0.5 * hash2d(c, r, 509)) * plank_w
                ky = (r + 0.30 + 0.4 * hash2d(c, r, 601)) * plank_h
                dx = ((x_stagger - kx + w * 0.5) % w) - w * 0.5
                dy = yy - ky
                dist = np.sqrt((dx / 11.0) ** 2 + (dy / 4.2) ** 2)
                knot_mask += np.clip(1.0 - dist, 0.0, 1.0) ** 2

    # Bevel & plank seam height
    dy_edge = np.minimum(row_y, plank_h - row_y)
    dx_edge = np.minimum(col_x, plank_w - col_x)
    edge_dist = np.minimum(dy_edge, dx_edge)
    bevel = np.clip((edge_dist - 1.0) / 3.0, 0.0, 1.0)
    seam = edge_dist < 1.35

    height = np.where(seam, 0.08, 0.45 + 0.40 * bevel + 0.12 * grain - 0.10 * knot_mask)

    # Albedo RGB anchored to ChromaLab warm hardwood (#8a6a48)
    base_r = 142.0 + plank_tone - 28.0 * (1.0 - grain) - 42.0 * knot_mask
    base_g = 108.0 + plank_tone * 0.82 - 24.0 * (1.0 - grain) - 34.0 * knot_mask
    base_b = 75.0 + plank_tone * 0.62 - 18.0 * (1.0 - grain) - 24.0 * knot_mask

    edge_ao = 0.72 + 0.28 * bevel
    base_r = np.where(seam, 42.0, base_r * edge_ao)
    base_g = np.where(seam, 31.0, base_g * edge_ao)
    base_b = np.where(seam, 21.0, base_b * edge_ao)

    albedo_rgb = np.stack(
        [
            np.clip(base_r, 0, 255).astype(np.uint8),
            np.clip(base_g, 0, 255).astype(np.uint8),
            np.clip(base_b, 0, 255).astype(np.uint8),
        ],
        axis=-1,
    )
    albedo_img = Image.fromarray(albedo_rgb, mode="RGB")
    normal_img = _np_height_to_normal(height, strength=4.2)

    # Roughness: satin wood 0.54..0.74, recessed seams ~0.92
    rough = np.where(seam, 0.92, 0.56 + 0.17 * (1.0 - grain) + 0.08 * (1.0 - bevel) + 0.06 * knot_mask)
    rough_u8 = np.clip(rough * 255.0, 0, 255).astype(np.uint8)
    rough_img = Image.fromarray(np.stack([rough_u8, rough_u8, rough_u8], axis=-1), mode="RGB")

    return albedo_img, normal_img, rough_img


def generate_counter_normal_numpy(size: int = 256) -> Image.Image:
    n1 = _np_periodic_noise(size, size, 4, 4, 555)
    n2 = _np_periodic_noise(size, size, 12, 12, 666)
    n3 = _np_periodic_noise(size, size, 32, 32, 777)
    n4 = _np_periodic_noise(size, size, 64, 64, 888)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    diag = (xx + yy * 0.75) * (math.tau / size)
    vein = np.abs(np.sin(diag * 2.0 + (n1 - 0.5) * 5.0 + (n2 - 0.5) * 2.2))
    vein_ridge = np.exp(-((vein) ** 2) * 18.0) * 0.35
    height = 0.50 + (n2 - 0.5) * 0.22 + (n3 - 0.5) * 0.18 + (n4 - 0.5) * 0.12 - vein_ridge
    return _np_height_to_normal(height, strength=1.7)


def generate_fabric_normal_numpy(size: int = 256) -> Image.Image:
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    cell = 8.0
    gx = (xx % cell) / cell
    gy = (yy % cell) / cell
    ix = (xx // cell).astype(np.int32)
    iy = (yy // cell).astype(np.int32)
    warp_over = ((ix + iy) % 2) == 0

    # Smooth cosine-bell thread crowns (periodic 8px weave) to avoid harsh aliasing spikes
    warp_h = (np.sin(gx * math.pi) ** 1.35) * (0.72 + 0.28 * np.sin(gy * math.pi))
    weft_h = (np.sin(gy * math.pi) ** 1.35) * (0.72 + 0.28 * np.sin(gx * math.pi))
    weave = np.where(warp_over, np.maximum(warp_h, weft_h * 0.52), np.maximum(weft_h, warp_h * 0.52))

    micro = _np_periodic_noise(size, size, 16, 16, 1234)
    slub = _np_periodic_noise(size, size, 8, 32, 4321)
    height = weave * 0.86 + micro * 0.07 + slub * 0.07
    return _np_height_to_normal(height, strength=2.2)


# ==============================================================================
# Pure-Python + Pillow Fallback Path (Zero NumPy/bpy required)
# ==============================================================================

def generate_floor_maps_python(size: int = 512) -> Tuple[Image.Image, Image.Image, Image.Image]:
    w = h = size
    plank_rows = 8
    planks_per_row = 2
    plank_h = h // plank_rows
    plank_w = w // planks_per_row

    n1 = make_periodic_noise_grid(w, h, 6, 48, 101)
    n2 = make_periodic_noise_grid(w, h, 14, 96, 202)
    n3 = make_periodic_noise_grid(w, h, 32, 192, 303)

    # Precompute per-plank parameters and optional knots
    plank_meta: Dict[Tuple[int, int], Tuple[float, float, float, Optional[Tuple[float, float]]]] = {}
    for r in range(plank_rows):
        for c in range(planks_per_row):
            tone = (hash2d(c, r, 77) - 0.5) * 18.0
            phase = hash2d(c, r, 131) * math.tau
            freq = 0.28 + hash2d(c, r, 211) * 0.16
            knot = None
            if hash2d(c, r, 419) < 0.48:
                kx = (c + 0.25 + 0.5 * hash2d(c, r, 509)) * plank_w
                ky = (r + 0.30 + 0.4 * hash2d(c, r, 601)) * plank_h
                knot = (kx, ky)
            plank_meta[(r, c)] = (tone, phase, freq, knot)

    x_wave = [math.sin(x * (math.tau / plank_w)) * 1.6 for x in range(w)]

    height = [0.0] * (w * h)
    albedo_buf = bytearray(w * h * 3)
    rough_buf = bytearray(w * h * 3)

    for y in range(h):
        r = y // plank_h
        row_y = y - r * plank_h
        dy_edge = row_y if row_y < (plank_h - row_y) else (plank_h - row_y)
        stagger = (r & 1) * (plank_w // 2)
        y_base = y * w
        for x in range(w):
            xs = (x + stagger) % w
            c = xs // plank_w
            col_x = xs - c * plank_w
            dx_edge = col_x if col_x < (plank_w - col_x) else (plank_w - col_x)
            edge_dist = dy_edge if dy_edge < dx_edge else dx_edge

            idx = y_base + x
            v1 = n1[idx]
            v2 = n2[idx]
            v3 = n3[idx]

            tone, phase, freq, knot = plank_meta[(r, c)]
            warp = (v1 - 0.5) * 8.0 + (v2 - 0.5) * 3.0
            rings = 0.5 + 0.5 * math.sin(row_y * freq + warp + phase + x_wave[xs])
            grain = rings * 0.65 + v2 * 0.22 + v3 * 0.13

            knot_val = 0.0
            if knot is not None:
                kx, ky = knot
                dx = ((xs - kx + w * 0.5) % w) - w * 0.5
                dy = y - ky
                d = math.sqrt((dx / 11.0) ** 2 + (dy / 4.2) ** 2)
                if d < 1.0:
                    t = 1.0 - d
                    knot_val = t * t

            bevel = clamp01((edge_dist - 1.0) / 3.0)
            seam = edge_dist < 1.35

            if seam:
                height[idx] = 0.08
                ar, ag, ab = 42, 31, 21
                rv = 235  # 0.92
            else:
                height[idx] = 0.45 + 0.40 * bevel + 0.12 * grain - 0.10 * knot_val
                edge_ao = 0.72 + 0.28 * bevel
                ar = clamp_byte((142.0 + tone - 28.0 * (1.0 - grain) - 42.0 * knot_val) * edge_ao)
                ag = clamp_byte((108.0 + tone * 0.82 - 24.0 * (1.0 - grain) - 34.0 * knot_val) * edge_ao)
                ab = clamp_byte((75.0 + tone * 0.62 - 18.0 * (1.0 - grain) - 24.0 * knot_val) * edge_ao)
                r_f = 0.56 + 0.17 * (1.0 - grain) + 0.08 * (1.0 - bevel) + 0.06 * knot_val
                rv = clamp_byte(r_f * 255.0)

            p3 = idx * 3
            albedo_buf[p3] = ar
            albedo_buf[p3 + 1] = ag
            albedo_buf[p3 + 2] = ab
            rough_buf[p3] = rv
            rough_buf[p3 + 1] = rv
            rough_buf[p3 + 2] = rv

    normal_buf = height_to_normal_rgb(height, w, h, strength=4.2)
    albedo_img = Image.frombytes("RGB", (w, h), bytes(albedo_buf))
    normal_img = Image.frombytes("RGB", (w, h), bytes(normal_buf))
    rough_img = Image.frombytes("RGB", (w, h), bytes(rough_buf))
    return albedo_img, normal_img, rough_img


def generate_counter_normal_python(size: int = 256) -> Image.Image:
    n1 = make_periodic_noise_grid(size, size, 4, 4, 555)
    n2 = make_periodic_noise_grid(size, size, 12, 12, 666)
    n3 = make_periodic_noise_grid(size, size, 32, 32, 777)
    n4 = make_periodic_noise_grid(size, size, 64, 64, 888)
    height = [0.0] * (size * size)
    scale = math.tau / size
    for y in range(size):
        y_off = y * 0.75
        base = y * size
        for x in range(size):
            idx = base + x
            diag = (x + y_off) * scale
            vein = abs(math.sin(diag * 2.0 + (n1[idx] - 0.5) * 5.0 + (n2[idx] - 0.5) * 2.2))
            vein_ridge = math.exp(-(vein * vein) * 18.0) * 0.35
            height[idx] = 0.50 + (n2[idx] - 0.5) * 0.22 + (n3[idx] - 0.5) * 0.18 + (n4[idx] - 0.5) * 0.12 - vein_ridge
    normal_buf = height_to_normal_rgb(height, size, size, strength=1.7)
    return Image.frombytes("RGB", (size, size), bytes(normal_buf))


def generate_fabric_normal_python(size: int = 256) -> Image.Image:
    micro = make_periodic_noise_grid(size, size, 16, 16, 1234)
    slub = make_periodic_noise_grid(size, size, 8, 32, 4321)
    height = [0.0] * (size * size)
    cell = 8
    sin_tbl = [math.sin(((i + 0.5) / cell) * math.pi) for i in range(cell)]
    pow_tbl = [s ** 1.35 for s in sin_tbl]
    for y in range(size):
        cy = y % cell
        iy = y // cell
        sy = sin_tbl[cy]
        py = pow_tbl[cy]
        base = y * size
        for x in range(size):
            cx = x % cell
            ix = x // cell
            sx = sin_tbl[cx]
            px = pow_tbl[cx]
            warp_h = px * (0.72 + 0.28 * sy)
            weft_h = py * (0.72 + 0.28 * sx)
            if ((ix + iy) & 1) == 0:
                weave = warp_h if warp_h > weft_h * 0.52 else weft_h * 0.52
            else:
                weave = weft_h if weft_h > warp_h * 0.52 else warp_h * 0.52
            idx = base + x
            height[idx] = weave * 0.86 + micro[idx] * 0.07 + slub[idx] * 0.07
    normal_buf = height_to_normal_rgb(height, size, size, strength=2.2)
    return Image.frombytes("RGB", (size, size), bytes(normal_buf))


# ==============================================================================
# Nocturnal City Horizon Sky Dome (1024x512 Seamless Equirectangular)
# ==============================================================================

def generate_city_horizon(w: int = 1024, h: int = 512) -> Image.Image:
    """Seamless 360-deg night sky dome with stars, horizon glow & distant skyline."""
    stops = [
        (0.00, (4, 6, 13)),
        (0.45, (8, 14, 29)),
        (0.72, (20, 32, 58)),
        (0.84, (40, 50, 80)),
        (0.92, (58, 58, 86)),
        (1.00, (14, 17, 28)),
    ]

    def sample_grad(t: float) -> Tuple[int, int, int]:
        for i in range(len(stops) - 1):
            t0, c0 = stops[i]
            t1, c1 = stops[i + 1]
            if t0 <= t <= t1:
                u = (t - t0) / max(1e-6, t1 - t0)
                return (
                    clamp_byte(c0[0] + (c1[0] - c0[0]) * u),
                    clamp_byte(c0[1] + (c1[1] - c0[1]) * u),
                    clamp_byte(c0[2] + (c1[2] - c0[2]) * u),
                )
        return stops[-1][1]

    buf = bytearray(w * h * 3)
    for y in range(h):
        t = y / float(h - 1)
        r, g, b = sample_grad(t)
        row_bytes = bytes((r, g, b)) * w
        buf[y * w * 3 : (y + 1) * w * 3] = row_bytes
    img = Image.frombytes("RGB", (w, h), bytes(buf))

    # Soft atmospheric city-glow horizon band (periodic horizontally)
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for b_idx in range(10):
        bx = int(hash2d(b_idx, 1, 909) * w)
        bw = 90 + int(hash2d(b_idx, 2, 909) * 160)
        by = int(h * (0.76 + hash2d(b_idx, 3, 909) * 0.08))
        bh = int(h * 0.16)
        col = (255, 185, 118, 22) if (b_idx % 3 != 0) else (130, 175, 245, 22)
        for shift in (-w, 0, w):
            gd.ellipse([bx + shift - bw, by - bh // 2, bx + shift + bw, by + bh], fill=col)
    glow = glow.filter(ImageFilter.GaussianBlur(radius=22))
    img = Image.alpha_composite(img.convert("RGBA"), glow)

    draw = ImageDraw.Draw(img)

    # Crisp stars in upper 66% of dome
    for i in range(480):
        sx = hash2d(i, 1, 2024) * w
        sy = hash2d(i, 2, 2024) * (h * 0.64)
        fade = clamp01(1.0 - sy / (h * 0.66))
        alpha = int((0.28 + 0.72 * hash2d(i, 3, 2024)) * fade * 255)
        if alpha < 12:
            continue
        tint = hash2d(i, 4, 2024)
        if tint < 0.18:
            scol = (255, 226, 195, alpha)
        elif tint < 0.38:
            scol = (195, 220, 255, alpha)
        else:
            scol = (232, 238, 255, alpha)
        rad = 1.2 if hash2d(i, 5, 2024) < 0.07 else 0.7
        draw.ellipse([sx - rad, sy - rad, sx + rad, sy + rad], fill=scol)

    # Distant multi-layer city silhouette along lower horizon (wraps cleanly at x=0/w)
    horizon_y = int(h * 0.87)
    x_cursor = 0
    bldg_id = 0
    far_silhouettes: List[Tuple[int, int, int]] = []
    while x_cursor < w:
        bw = 10 + int(hash2d(bldg_id, 10, 707) * 24)
        bh = 14 + int((hash2d(bldg_id, 11, 707) ** 1.4) * 58)
        far_silhouettes.append((x_cursor, bw, bh))
        x_cursor += bw + 1
        bldg_id += 1

    # Far layer
    for bx, bw, bh in far_silhouettes:
        top = horizon_y - bh
        for shift in (0, -w if bx + bw > w else w + 100):
            if shift > w:
                continue
            draw.rectangle([bx + shift, top, bx + shift + bw, h], fill=(11, 15, 28, 255))
            # Sparse distant window pinpoints
            if bw >= 14 and bh >= 24:
                for wy in range(top + 5, horizon_y - 4, 6):
                    for wx in range(bx + shift + 3, bx + shift + bw - 3, 5):
                        if hash2d(wx & 255, wy, 333) < 0.22:
                            warm = hash2d(wx & 255, wy, 444) < 0.58
                            wcol = (255, 204, 142, 165) if warm else (164, 202, 255, 155)
                            draw.rectangle([wx, wy, wx + 1, wy + 2], fill=wcol)

    # Foreground dark horizon apron
    draw.rectangle([0, horizon_y + 12, w, h], fill=(7, 9, 15, 255))
    return img.convert("RGB")


# ==============================================================================
# WebP Encoding & Verification Helpers
# ==============================================================================

def _pil_supports_webp() -> bool:
    try:
        Image.init()
        return "WEBP" in Image.SAVE
    except Exception:
        return False


def save_webp(img: Image.Image, dest: Path, quality: int = 84) -> int:
    """Save PIL Image to WebP using Pillow WebP or `cwebp`/`ffmpeg`/`magick` fallback."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    if _pil_supports_webp():
        img.save(dest, "WEBP", quality=quality, method=6)
        return dest.stat().st_size

    cwebp_bin = shutil.which("cwebp")
    ffmpeg_bin = shutil.which("ffmpeg")
    magick_bin = shutil.which("magick")

    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
        tmp_png = Path(tmp.name)
    try:
        img.save(tmp_png, "PNG")
        if cwebp_bin:
            subprocess.run(
                [cwebp_bin, "-quiet", "-q", str(quality), "-m", "6", str(tmp_png), "-o", str(dest)],
                check=True,
            )
        elif ffmpeg_bin:
            subprocess.run(
                [
                    ffmpeg_bin,
                    "-y",
                    "-loglevel",
                    "error",
                    "-i",
                    str(tmp_png),
                    "-c:v",
                    "libwebp",
                    "-quality",
                    str(quality),
                    str(dest),
                ],
                check=True,
            )
        elif magick_bin:
            subprocess.run(
                [magick_bin, str(tmp_png), "-quality", str(quality), str(dest)],
                check=True,
            )
        else:
            raise RuntimeError("No WebP encoder available (Pillow WEBP, cwebp, ffmpeg, or magick).")
    finally:
        if tmp_png.exists():
            tmp_png.unlink()
    return dest.stat().st_size


def verify_webp_header(path: Path) -> bool:
    if not path.is_file() or path.stat().st_size < 16:
        return False
    with path.open("rb") as fh:
        hdr = fh.read(12)
    return hdr[:4] == b"RIFF" and hdr[8:12] == b"WEBP"


def generate_all(out_dir: Path, quality: int = 84, only: Optional[Sequence[str]] = None) -> Dict[str, int]:
    out_dir.mkdir(parents=True, exist_ok=True)
    only_set = set(only) if only else None
    mode = "numpy+pillow" if HAS_NUMPY else "pure-python+pillow"
    print(f"[assets] Generating Apartamento 4A PBR textures ({mode}, bpy={HAS_BPY}) -> {out_dir}")

    if only_set == {"fabric_normal.webp"}:
        fabric_normal = generate_fabric_normal_numpy(256) if HAS_NUMPY else generate_fabric_normal_python(256)
        images = {"fabric_normal.webp": (fabric_normal, max(68, quality - 14))}
    else:
        if HAS_NUMPY:
            floor_albedo, floor_normal, floor_roughness = generate_floor_maps_numpy(512)
            counter_normal = generate_counter_normal_numpy(256)
            fabric_normal = generate_fabric_normal_numpy(256)
        else:
            floor_albedo, floor_normal, floor_roughness = generate_floor_maps_python(512)
            counter_normal = generate_counter_normal_python(256)
            fabric_normal = generate_fabric_normal_python(256)

        city_horizon = generate_city_horizon(1024, 512)

        all_images = {
            "floor_albedo.webp": (floor_albedo, quality),
            "floor_normal.webp": (floor_normal, min(90, quality + 4)),
            "floor_roughness.webp": (floor_roughness, quality),
            "counter_normal.webp": (counter_normal, min(90, quality + 2)),
            "fabric_normal.webp": (fabric_normal, max(68, quality - 14)),
            "city_horizon.webp": (city_horizon, quality),
        }
        images = {k: v for k, v in all_images.items() if only_set is None or k in only_set}

    sizes: Dict[str, int] = {}
    for name, (img, q) in images.items():
        dest = out_dir / name
        byte_len = save_webp(img, dest, quality=q)
        if not verify_webp_header(dest):
            raise RuntimeError(f"Generated file failed WebP header verification: {dest}")
        sizes[name] = byte_len
        print(f"  - {name}: {img.size[0]}x{img.size[1]}, {byte_len:,} bytes")

    total = sum(sizes.values())
    print(f"[assets] Total size: {total:,} bytes ({total / 1024.0:.2f} KB) / limit {MAX_TOTAL_BYTES / 1024.0:.0f} KB")
    if total >= MAX_TOTAL_BYTES:
        raise RuntimeError(f"Total texture size {total} bytes exceeds {MAX_TOTAL_BYTES} bytes limit.")
    return sizes


def parse_args(argv: List[str]) -> argparse.Namespace:
    default_out = os.environ.get("KAGGLE_OUT") or os.environ.get("COLAB_OUT") or "public/textures/apartment"
    parser = argparse.ArgumentParser(
        description="Generate seamless WebP PBR textures and nocturnal horizon for Apartamento 4A."
    )
    parser.add_argument(
        "--out-dir",
        "--out",
        dest="out_dir",
        default=default_out,
        help="Output directory for generated .webp files (default: $KAGGLE_OUT, $COLAB_OUT, or public/textures/apartment).",
    )
    parser.add_argument(
        "--only",
        action="append",
        default=[],
        help="Optional texture filename(s) to regenerate exclusively (repeatable, e.g. --only fabric_normal.webp).",
    )
    parser.add_argument(
        "--quality",
        type=int,
        default=84,
        help="Base WebP compression quality (default: 84).",
    )
    return parser.parse_args(argv)


def main(argv: List[str]) -> int:
    args = parse_args(argv)
    generate_all(Path(args.out_dir), quality=args.quality, only=args.only or None)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
