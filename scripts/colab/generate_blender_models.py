#!/usr/bin/env python3
"""
ChromaLab M2 Educational 3D Model Generator
-------------------------------------------
Generates two procedural studio/color-science GLB models:
  1. oklch_solid.glb       - 3D Perceptual OKLCH / Munsell color solid with cutaway wedge
  2. studio_still_life.glb - Sculpted pedestal, matte diffuse sphere (r=0.92),
                             brushed metallic cylinder (m=0.85, r=0.22), and draped cloth
                             with procedural PBR + baked AO maps.

Supports two execution modes:
  - Inside Blender on Google Colab (or locally):
      blender --background --python scripts/colab/generate_blender_models.py -- --out /content/out
  - Pure-Python procedural glTF 2.0 binary fallback (zero Blender required):
      python3 scripts/colab/generate_blender_models.py --out public/models
"""

from __future__ import annotations

import argparse
import io
import json
import math
import os
import struct
import sys
import zlib
from pathlib import Path
from typing import Dict, List, Optional, Tuple

try:
    import bpy  # type: ignore
    import bmesh  # type: ignore

    HAS_BPY = True
except ImportError:
    HAS_BPY = False


# ==============================================================================
# Exact Björn Ottosson OKLab / OKLCH -> Linear sRGB Math (Gamut-Clipped)
# ==============================================================================

def oklch_to_linear_srgb_raw(L: float, C: float, h_deg: float) -> Tuple[float, float, float]:
    h_rad = math.radians(h_deg)
    a = C * math.cos(h_rad)
    b = C * math.sin(h_rad)

    l_ = L + 0.3963377774 * a + 0.2158037573 * b
    m_ = L - 0.1055613458 * a - 0.0638541728 * b
    s_ = L - 0.0894841775 * a - 1.2914855480 * b

    l = l_ * l_ * l_
    m = m_ * m_ * m_
    s = s_ * s_ * s_

    r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
    g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
    bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
    return (r, g, bl)


def in_srgb_gamut(rgb: Tuple[float, float, float], eps: float = 1e-4) -> bool:
    return all(-eps <= c <= 1.0 + eps for c in rgb)


def max_srgb_chroma(L: float, h_deg: float, c_max: float = 0.40) -> float:
    lo, hi = 0.0, c_max
    for _ in range(18):
        mid = 0.5 * (lo + hi)
        if in_srgb_gamut(oklch_to_linear_srgb_raw(L, mid, h_deg)):
            lo = mid
        else:
            hi = mid
    return lo


def oklch_to_linear_srgb(L: float, C: float, h_deg: float) -> Tuple[float, float, float]:
    rgb = oklch_to_linear_srgb_raw(L, C, h_deg)
    if not in_srgb_gamut(rgb, eps=0.0):
        c_fit = max_srgb_chroma(L, h_deg, C)
        rgb = oklch_to_linear_srgb_raw(L, c_fit, h_deg)
    return (
        max(0.0, min(1.0, rgb[0])),
        max(0.0, min(1.0, rgb[1])),
        max(0.0, min(1.0, rgb[2])),
    )


def linear_to_srgb_byte(c: float) -> int:
    c = max(0.0, min(1.0, c))
    if c <= 0.0031308:
        s = 12.92 * c
    else:
        s = 1.055 * (c ** (1.0 / 2.4)) - 0.055
    return max(0, min(255, int(round(s * 255.0))))


# ==============================================================================
# Minimal Pure-Python PNG Encoder (for procedural PBR + AO textures)
# ==============================================================================

def encode_png_rgba(width: int, height: int, pixels: bytearray) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw_rows = bytearray()
    stride = width * 4
    for y in range(height):
        raw_rows.append(0)  # filter type 0
        start = y * stride
        raw_rows.extend(pixels[start : start + stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=6)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


# ==============================================================================
# Pure-Python glTF 2.0 GLB Builder
# ==============================================================================

class MeshBuilder:
    def __init__(self, has_color: bool = True):
        self.has_color = has_color
        self.positions: List[Tuple[float, float, float]] = []
        self.normals: List[Tuple[float, float, float]] = []
        self.uvs: List[Tuple[float, float]] = []
        self.colors: List[Tuple[float, float, float]] = []
        self.indices: List[int] = []

    def add_vertex(
        self,
        pos: Tuple[float, float, float],
        norm: Tuple[float, float, float],
        uv: Tuple[float, float] = (0.0, 0.0),
        color: Tuple[float, float, float] = (1.0, 1.0, 1.0),
    ) -> int:
        nx, ny, nz = norm
        length = math.sqrt(nx * nx + ny * ny + nz * nz)
        if length > 1e-8:
            norm = (nx / length, ny / length, nz / length)
        else:
            norm = (0.0, 1.0, 0.0)
        idx = len(self.positions)
        self.positions.append(pos)
        self.normals.append(norm)
        self.uvs.append(uv)
        if self.has_color:
            self.colors.append(color)
        return idx

    def add_tri(self, a: int, b: int, c: int) -> None:
        self.indices.extend((a, b, c))

    def add_quad(self, a: int, b: int, c: int, d: int, flip: bool = False) -> None:
        if not flip:
            self.add_tri(a, b, c)
            self.add_tri(a, c, d)
        else:
            self.add_tri(a, c, b)
            self.add_tri(a, d, c)


def pack_glb(
    meshes_spec: List[dict],
    materials: List[dict],
    images: Optional[List[bytes]] = None,
    textures: Optional[List[dict]] = None,
    samplers: Optional[List[dict]] = None,
) -> bytes:
    bin_data = bytearray()
    buffer_views: List[dict] = []
    accessors: List[dict] = []
    gltf_meshes: List[dict] = []
    gltf_nodes: List[dict] = []

    def append_bytes(raw: bytes, target: Optional[int] = None) -> int:
        while len(bin_data) % 4 != 0:
            bin_data.append(0)
        offset = len(bin_data)
        bin_data.extend(raw)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        bv_idx = len(buffer_views)
        buffer_views.append(bv)
        return bv_idx

    gltf_images: List[dict] = []
    if images:
        for idx, img_bytes in enumerate(images):
            bv_idx = append_bytes(img_bytes)
            gltf_images.append(
                {
                    "bufferView": bv_idx,
                    "mimeType": "image/png",
                    "name": f"tex_{idx}",
                }
            )

    for m_idx, spec in enumerate(meshes_spec):
        mb: MeshBuilder = spec["mesh"]
        # Positions
        pos_bytes = bytearray()
        min_v = [float("inf"), float("inf"), float("inf")]
        max_v = [float("-inf"), float("-inf"), float("-inf")]
        for x, y, z in mb.positions:
            pos_bytes.extend(struct.pack("<3f", x, y, z))
            min_v[0] = min(min_v[0], x)
            min_v[1] = min(min_v[1], y)
            min_v[2] = min(min_v[2], z)
            max_v[0] = max(max_v[0], x)
            max_v[1] = max(max_v[1], y)
            max_v[2] = max(max_v[2], z)

        pos_bv = append_bytes(bytes(pos_bytes), target=34962)
        pos_acc = len(accessors)
        accessors.append(
            {
                "bufferView": pos_bv,
                "componentType": 5126,
                "count": len(mb.positions),
                "type": "VEC3",
                "min": min_v,
                "max": max_v,
            }
        )

        # Normals
        norm_bytes = bytearray()
        for nx, ny, nz in mb.normals:
            norm_bytes.extend(struct.pack("<3f", nx, ny, nz))
        norm_bv = append_bytes(bytes(norm_bytes), target=34962)
        norm_acc = len(accessors)
        accessors.append(
            {
                "bufferView": norm_bv,
                "componentType": 5126,
                "count": len(mb.normals),
                "type": "VEC3",
            }
        )

        # UVs
        uv_bytes = bytearray()
        for u, v in mb.uvs:
            uv_bytes.extend(struct.pack("<2f", u, v))
        uv_bv = append_bytes(bytes(uv_bytes), target=34962)
        uv_acc = len(accessors)
        accessors.append(
            {
                "bufferView": uv_bv,
                "componentType": 5126,
                "count": len(mb.uvs),
                "type": "VEC2",
            }
        )

        attrs = {
            "POSITION": pos_acc,
            "NORMAL": norm_acc,
            "TEXCOORD_0": uv_acc,
        }

        if mb.has_color:
            col_bytes = bytearray()
            for r, g, b in mb.colors:
                col_bytes.extend(struct.pack("<3f", r, g, b))
            col_bv = append_bytes(bytes(col_bytes), target=34962)
            col_acc = len(accessors)
            accessors.append(
                {
                    "bufferView": col_bv,
                    "componentType": 5126,
                    "count": len(mb.colors),
                    "type": "VEC3",
                }
            )
            attrs["COLOR_0"] = col_acc

        # Indices
        use_u32 = len(mb.positions) > 65535
        idx_bytes = bytearray()
        fmt = "<I" if use_u32 else "<H"
        for i in mb.indices:
            idx_bytes.extend(struct.pack(fmt, i))
        idx_bv = append_bytes(bytes(idx_bytes), target=34963)
        idx_acc = len(accessors)
        accessors.append(
            {
                "bufferView": idx_bv,
                "componentType": 5125 if use_u32 else 5123,
                "count": len(mb.indices),
                "type": "SCALAR",
            }
        )

        gltf_meshes.append(
            {
                "name": spec["name"],
                "primitives": [
                    {
                        "attributes": attrs,
                        "indices": idx_acc,
                        "material": spec["material"],
                    }
                ],
            }
        )
        node: dict = {"name": spec["name"], "mesh": m_idx}
        if "translation" in spec:
            node["translation"] = spec["translation"]
        gltf_nodes.append(node)

    while len(bin_data) % 4 != 0:
        bin_data.append(0)

    gltf = {
        "asset": {
            "version": "2.0",
            "generator": "ChromaLab Procedural GLB / Blender Exporter",
        },
        "scene": 0,
        "scenes": [{"name": "Scene", "nodes": list(range(len(gltf_nodes)))}],
        "nodes": gltf_nodes,
        "meshes": gltf_meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_data)}],
    }
    if gltf_images:
        gltf["images"] = gltf_images
    if textures:
        gltf["textures"] = textures
    if samplers:
        gltf["samplers"] = samplers

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_length = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
    header = struct.pack("<III", 0x46546C67, 2, total_length)
    json_chunk = struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes
    bin_chunk = struct.pack("<II", len(bin_data), 0x004E4942) + bytes(bin_data)
    return header + json_chunk + bin_chunk


# ==============================================================================
# Model 1: OKLCH / Munsell 3D Color Solid (Pure Python + Blender Compatible)
# ==============================================================================

def _oklch_envelope_radius(L_norm: float, h_deg: float) -> float:
    """
    Smooth perceptual gamut spindle radius as a function of normalized L in [0, 1]
    and hue angle, reflecting real Munsell/OKLCH perceptual asymmetry while staying
    visually legible as a 3D studio teaching solid.
    """
    # Taper to pole at L=0.14 and L=0.96, broad belly around L=0.58
    t = max(0.0, min(1.0, L_norm))
    spindle = math.sin(math.pi * (t ** 0.85)) ** 0.78
    L = 0.14 + 0.82 * t
    gamut_c = max_srgb_chroma(L, h_deg, 0.36)
    # Blend structural spindle with real sRGB gamut chroma for recognizable Munsell asymmetry
    r_base = 0.14 + 0.36 * spindle
    r_gamut = 0.08 + 1.45 * gamut_c
    return max(0.06, 0.55 * r_base + 0.45 * r_gamut * (0.25 + 0.75 * spindle))


def build_oklch_solid_data() -> Tuple[MeshBuilder, MeshBuilder]:
    """
    Returns (colored_solid_mesh, dark_hardware_mesh) for oklch_solid.glb.
    Height: y in [0.0, 1.10], centered at x=0, z=0 so at scale=1.0, positionY=1.05
    it rests squarely on the studio pedestal with center at y=1.60.
    """
    solid = MeshBuilder(has_color=True)
    hardware = MeshBuilder(has_color=False)

    y_base_top = 0.055
    y_solid_min = 0.075
    y_solid_max = 1.075
    hue_start = 135.0
    hue_span = 255.0  # 105-degree cutaway wedge facing front (+Z) camera so both slices & outer shell read clearly
    n_hue = 48
    n_l = 22
    n_rad = 8

    # 1. Outer curved surface (hue x lightness) with stepped Munsell band relief
    grid = []
    for il in range(n_l + 1):
        t = il / n_l
        L = 0.14 + 0.82 * t
        y = y_solid_min + (y_solid_max - y_solid_min) * t
        # Subtle perceptual tier indentation every 4th L step
        tier_groove = 0.965 if (il % 4 == 0 and 0 < il < n_l) else 1.0
        row = []
        for ih in range(n_hue + 1):
            h = (hue_start + hue_span * (ih / n_hue)) % 360.0
            r = _oklch_envelope_radius(t, h) * tier_groove
            rad = math.radians(h)
            x = r * math.cos(rad)
            z = r * math.sin(rad)
            # Compute outward normal approximately radially + slight vertical slope
            nx = math.cos(rad)
            nz = math.sin(rad)
            ny = 0.25 * (0.5 - t)
            c_max = max_srgb_chroma(L, h, 0.34)
            col = oklch_to_linear_srgb(L, c_max, h)
            u = ih / n_hue
            v = t
            idx = solid.add_vertex((x, y, z), (nx, ny, nz), (u, v), col)
            row.append(idx)
        grid.append(row)

    for il in range(n_l):
        for ih in range(n_hue):
            a = grid[il][ih]
            b = grid[il][ih + 1]
            c = grid[il + 1][ih + 1]
            d = grid[il + 1][ih]
            solid.add_quad(a, d, c, b)

    # 2. Top and bottom disk caps for the 285-deg sector
    for is_top in (False, True):
        t = 1.0 if is_top else 0.0
        L = 0.96 if is_top else 0.14
        y = y_solid_max if is_top else y_solid_min
        ny = 1.0 if is_top else -1.0
        center_col = oklch_to_linear_srgb(L, 0.0, 0.0)
        cap_rings = []
        for ir in range(n_rad + 1):
            rf = ir / n_rad
            ring = []
            for ih in range(n_hue + 1):
                h = (hue_start + hue_span * (ih / n_hue)) % 360.0
                r = _oklch_envelope_radius(t, h) * rf
                rad = math.radians(h)
                x = r * math.cos(rad)
                z = r * math.sin(rad)
                c_max = max_srgb_chroma(L, h, 0.34) * rf
                col = oklch_to_linear_srgb(L, c_max, h) if rf > 0.01 else center_col
                ring.append(solid.add_vertex((x, y, z), (0.0, ny, 0.0), (rf, ih / n_hue), col))
            cap_rings.append(ring)
        for ir in range(n_rad):
            for ih in range(n_hue):
                a = cap_rings[ir][ih]
                b = cap_rings[ir][ih + 1]
                c = cap_rings[ir + 1][ih + 1]
                d = cap_rings[ir + 1][ih]
                solid.add_quad(a, b, c, d, flip=(not is_top))

    # 3. Cutaway radial interior slices at h = hue_start and h = hue_start + hue_span
    #    Shows pure L (vertical) x C (radial from gray core to chroma rim) gradient!
    for cut_idx, h_cut in enumerate((hue_start, (hue_start + hue_span) % 360.0)):
        rad = math.radians(h_cut)
        # Normal perpendicular to the radial plane pointing into the open cutaway wedge
        if cut_idx == 0:
            nx, nz = math.sin(rad), -math.cos(rad)
        else:
            nx, nz = -math.sin(rad), math.cos(rad)
        slice_grid = []
        for il in range(n_l + 1):
            t = il / n_l
            L = 0.14 + 0.82 * t
            y = y_solid_min + (y_solid_max - y_solid_min) * t
            r_outer = _oklch_envelope_radius(t, h_cut)
            c_outer = max_srgb_chroma(L, h_cut, 0.34)
            row = []
            for ir in range(n_rad + 1):
                rf = ir / n_rad
                r = r_outer * rf
                x = r * math.cos(rad)
                z = r * math.sin(rad)
                col = oklch_to_linear_srgb(L, c_outer * rf, h_cut)
                row.append(solid.add_vertex((x, y, z), (nx, 0.0, nz), (rf, t), col))
            slice_grid.append(row)

        for il in range(n_l):
            for ir in range(n_rad):
                a = slice_grid[il][ir]
                b = slice_grid[il][ir + 1]
                c = slice_grid[il + 1][ir + 1]
                d = slice_grid[il + 1][ir]
                solid.add_quad(a, b, c, d, flip=(cut_idx == 0))

    # 4. Central neutral-gray lightness axis spindle (C = 0, visible inside the cutaway)
    spindle_segs = 18
    spindle_r = 0.032
    sp_rings = []
    for il in range(n_l + 1):
        t = il / n_l
        L = 0.12 + 0.84 * t
        y = y_base_top + (y_solid_max + 0.025 - y_base_top) * t
        col = oklch_to_linear_srgb(L, 0.0, 0.0)
        ring = []
        for s in range(spindle_segs + 1):
            ang = 2.0 * math.pi * (s / spindle_segs)
            nx, nz = math.cos(ang), math.sin(ang)
            ring.append(
                solid.add_vertex((spindle_r * nx, y, spindle_r * nz), (nx, 0.0, nz), (s / spindle_segs, t), col)
            )
        sp_rings.append(ring)
    for il in range(n_l):
        for s in range(spindle_segs):
            solid.add_quad(sp_rings[il][s], sp_rings[il + 1][s], sp_rings[il + 1][s + 1], sp_rings[il][s + 1])

    # 5. Sleek dark anodized studio base collar (y = 0.0 .. 0.055)
    base_segs = 48
    _add_lathe_profile(
        hardware,
        profile=[
            (0.0, 0.0),
            (0.32, 0.0),
            (0.32, 0.022),
            (0.28, 0.045),
            (0.24, y_base_top),
            (0.0, y_base_top),
        ],
        segments=base_segs,
    )

    return solid, hardware


def _add_lathe_profile(
    mb: MeshBuilder,
    profile: List[Tuple[float, float]],
    segments: int = 40,
    color: Tuple[float, float, float] = (1.0, 1.0, 1.0),
) -> None:
    """Revolves a 2D (radius, y) profile around Y axis with clean normals & non-overlapping V UVs."""
    cum_len = [0.0]
    for i in range(len(profile) - 1):
        r0, y0 = profile[i]
        r1, y1 = profile[i + 1]
        cum_len.append(cum_len[-1] + math.hypot(r1 - r0, y1 - y0))
    total_len = max(cum_len[-1], 1e-7)

    for i in range(len(profile) - 1):
        r0, y0 = profile[i]
        r1, y1 = profile[i + 1]
        dr = r1 - r0
        dy = y1 - y0
        seg_len = math.hypot(dr, dy)
        if seg_len < 1e-7:
            continue
        v0 = cum_len[i] / total_len
        v1 = cum_len[i + 1] / total_len
        # Outward radial/vertical normal for segment
        nr = dy / seg_len
        ny = -dr / seg_len
        row0: List[int] = []
        row1: List[int] = []
        for s in range(segments + 1):
            ang = 2.0 * math.pi * (s / segments)
            ca, sa = math.cos(ang), math.sin(ang)
            u = s / segments
            row0.append(mb.add_vertex((r0 * ca, y0, r0 * sa), (nr * ca, ny, nr * sa), (u, v0), color))
            row1.append(mb.add_vertex((r1 * ca, y1, r1 * sa), (nr * ca, ny, nr * sa), (u, v1), color))
        for s in range(segments):
            if r0 < 1e-6:
                mb.add_tri(row0[s], row1[s], row1[s + 1])
            elif r1 < 1e-6:
                mb.add_tri(row0[s], row1[s], row0[s + 1])
            else:
                mb.add_quad(row0[s], row1[s], row1[s + 1], row0[s + 1])


def _add_uv_sphere(
    mb: MeshBuilder,
    center: Tuple[float, float, float],
    radius: float,
    rings: int = 28,
    sectors: int = 40,
) -> None:
    cx, cy, cz = center
    grid = []
    for ir in range(rings + 1):
        v = ir / rings
        phi = math.pi * v
        y_unit = math.cos(phi)
        r_unit = math.sin(phi)
        row = []
        for isec in range(sectors + 1):
            u = isec / sectors
            theta = 2.0 * math.pi * u
            nx = r_unit * math.cos(theta)
            nz = r_unit * math.sin(theta)
            ny = y_unit
            row.append(
                mb.add_vertex(
                    (cx + radius * nx, cy + radius * ny, cz + radius * nz),
                    (nx, ny, nz),
                    (u, v),
                )
            )
        grid.append(row)
    for ir in range(rings):
        for isec in range(sectors):
            a = grid[ir][isec]
            b = grid[ir + 1][isec]
            c = grid[ir + 1][isec + 1]
            d = grid[ir][isec + 1]
            if ir != 0:
                mb.add_tri(a, b, d)
            if ir != rings - 1:
                mb.add_tri(b, c, d)


def _add_box(
    mb: MeshBuilder,
    center: Tuple[float, float, float],
    size: Tuple[float, float, float],
) -> None:
    cx, cy, cz = center
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    faces = [
        ((0, 0, 1), [(-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]),
        ((0, 0, -1), [(hx, -hy, -hz), (-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz)]),
        ((1, 0, 0), [(hx, -hy, hz), (hx, -hy, -hz), (hx, hy, -hz), (hx, hy, hz)]),
        ((-1, 0, 0), [(-hx, -hy, -hz), (-hx, -hy, hz), (-hx, hy, hz), (-hx, hy, -hz)]),
        ((0, 1, 0), [(-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz), (-hx, hy, -hz)]),
        ((0, -1, 0), [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz)]),
    ]
    uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for norm, corners in faces:
        idxs = [
            mb.add_vertex((cx + px, cy + py, cz + pz), norm, uv)
            for (px, py, pz), uv in zip(corners, uvs)
        ]
        mb.add_quad(idxs[0], idxs[1], idxs[2], idxs[3])


def _generate_still_life_textures(
    pedestal_ao: Optional[List[float]] = None,
    cloth_ao: Optional[List[float]] = None,
    size: int = 256,
) -> List[bytes]:
    """
    Generates 3 compact 256x256 procedural PBR/AO PNG textures for studio_still_life.glb:
      0: Warm limestone pedestal albedo + contact AO (Cycles-baked when supplied)
      1: Woven studio linen cloth albedo + contact shadow AO (Cycles-baked when supplied)
      2: Brushed anisotropic metallic roughness/albedo variation for cylinder
    """
    # Texture 0: Pedestal warm stone + Cycles or procedural AO
    ped_px = bytearray(size * size * 4)
    for y in range(size):
        v = y / (size - 1)
        fallback_ao = 0.72 + 0.28 * math.sin(math.pi * min(1.0, v * 1.15))
        for x in range(size):
            u = x / (size - 1)
            grain = 0.94 + 0.06 * math.sin(u * 42.0 + math.sin(v * 23.0) * 1.7) * math.cos(v * 31.0)
            if pedestal_ao is not None:
                raw_ao = max(0.0, min(1.0, pedestal_ao[y * size + x]))
                ao = 0.45 + 0.55 * raw_ao
            else:
                ao = fallback_ao
            val = ao * grain
            r = int(max(0, min(255, round(156 * val))))
            g = int(max(0, min(255, round(152 * val))))
            b = int(max(0, min(255, round(146 * val))))
            idx = (y * size + x) * 4
            ped_px[idx : idx + 4] = bytes((r, g, b, 255))

    # Texture 1: Draped linen cloth albedo + Cycles or procedural contact shadow AO
    cloth_px = bytearray(size * size * 4)
    for y in range(size):
        v = y / (size - 1)
        for x in range(size):
            u = x / (size - 1)
            weave = 0.96 + 0.04 * (math.sin(u * 180.0) * math.cos(v * 180.0))
            if cloth_ao is not None:
                raw_ao = max(0.0, min(1.0, cloth_ao[y * size + x]))
                ao = 0.38 + 0.62 * raw_ao
            else:
                d_sphere = math.hypot((u - 0.35) / 0.21, (v - 0.54) / 0.21)
                d_cyl = math.hypot((u - 0.70) / 0.15, (v - 0.39) / 0.15)
                d_blk = math.hypot((u - 0.67) / 0.12, (v - 0.66) / 0.12)
                ao = (
                    1.0
                    - 0.44 * math.exp(-d_sphere * d_sphere * 2.4)
                    - 0.38 * math.exp(-d_cyl * d_cyl * 2.6)
                    - 0.30 * math.exp(-d_blk * d_blk * 3.0)
                )
            val = weave * ao
            r = int(max(0, min(255, round(224 * val))))
            g = int(max(0, min(255, round(217 * val))))
            b = int(max(0, min(255, round(205 * val))))
            idx = (y * size + x) * 4
            cloth_px[idx : idx + 4] = bytes((r, g, b, 255))

    # Texture 2: Brushed metal roughness/metallic map (G=roughness ~0.22, B=metallic ~0.85)
    metal_px = bytearray(size * size * 4)
    for y in range(size):
        v = y / (size - 1)
        streak = 0.035 * math.sin(v * 210.0) + 0.02 * math.cos(v * 430.0)
        rough_val = int(max(35, min(90, round((0.22 + streak) * 255.0))))
        metal_val = int(round(0.85 * 255.0))
        for x in range(size):
            idx = (y * size + x) * 4
            metal_px[idx : idx + 4] = bytes((255, rough_val, metal_val, 255))

    return [
        encode_png_rgba(size, size, ped_px),
        encode_png_rgba(size, size, cloth_px),
        encode_png_rgba(size, size, metal_px),
    ]


def build_studio_still_life_parts() -> Dict[str, MeshBuilder]:
    """Builds the exact 5 sculptural parts for studio_still_life.glb in glTF Y-up space."""
    # 1. Sculpted classical studio pedestal (y = 0.0 .. 1.00)
    pedestal = MeshBuilder(has_color=False)
    _add_lathe_profile(
        pedestal,
        profile=[
            (0.0, 0.0),
            (0.56, 0.0),
            (0.56, 0.07),
            (0.50, 0.11),
            (0.45, 0.16),
            (0.39, 0.24),
            (0.36, 0.78),
            (0.42, 0.87),
            (0.51, 0.94),
            (0.54, 0.98),
            (0.54, 1.00),
            (0.0, 1.00),
        ],
        segments=48,
    )

    # 2. Draped studio cloth over top of pedestal & cascading smoothly as a circular drape
    cloth = MeshBuilder(has_color=False)
    n_ang, n_rad = 56, 20
    r_top = 0.54
    r_max = 0.72
    pts: List[List[Tuple[float, float, float]]] = []
    uvs_cloth: List[List[Tuple[float, float]]] = []
    for ir in range(n_rad + 1):
        rf = ir / n_rad
        r_raw = r_max * rf
        row_pts = []
        row_uvs = []
        for ia in range(n_ang + 1):
            ang = 2.0 * math.pi * (ia / n_ang)
            ca, sa = math.cos(ang), math.sin(ang)
            if r_raw <= r_top:
                x = r_raw * ca
                z = r_raw * sa
                ripple = 0.005 * math.sin(x * 16.0 + z * 12.0) * smoothstep_edge(r_raw, 0.24, r_top)
                y = 1.005 + max(0.0, ripple)
            else:
                over = r_raw - r_top
                t_over = over / (r_max - r_top)
                # Asymmetric skirt drape (longer toward front-left -x, +z)
                bias = 0.65 + 0.35 * max(0.0, -0.65 * ca + 0.75 * sa)
                fold = 0.010 * (t_over ** 1.1) * math.sin(ang * 10.0)
                r_hang = r_top + over * 0.26 + fold
                x = r_hang * ca
                z = r_hang * sa
                y = 1.005 - (t_over ** 1.25) * (0.22 + 0.10 * bias)
            u = 0.5 + (x / (2.0 * 0.58))
            v = 0.5 + (z / (2.0 * 0.58))
            row_pts.append((x, y, z))
            row_uvs.append((max(0.0, min(1.0, u)), max(0.0, min(1.0, v))))
        pts.append(row_pts)
        uvs_cloth.append(row_uvs)

    c_grid = []
    for ir in range(n_rad + 1):
        row = []
        for ia in range(n_ang + 1):
            p = pts[ir][ia]
            p_r0 = pts[max(0, ir - 1)][ia]
            p_r1 = pts[min(n_rad, ir + 1)][ia]
            p_a0 = pts[ir][(ia - 1) % n_ang]
            p_a1 = pts[ir][(ia + 1) % n_ang]
            tr = (p_r1[0] - p_r0[0], p_r1[1] - p_r0[1], p_r1[2] - p_r0[2])
            ta = (p_a1[0] - p_a0[0], p_a1[1] - p_a0[1], p_a1[2] - p_a0[2])
            nx = ta[1] * tr[2] - ta[2] * tr[1]
            ny = ta[2] * tr[0] - ta[0] * tr[2]
            nz = ta[0] * tr[1] - ta[1] * tr[0]
            if ir == 0:
                nx, ny, nz = 0.0, 1.0, 0.0
            row.append(cloth.add_vertex(p, (nx, ny, nz), uvs_cloth[ir][ia]))
        c_grid.append(row)

    for ir in range(n_rad):
        for ia in range(n_ang):
            if ir == 0:
                cloth.add_tri(c_grid[0][ia], c_grid[1][ia + 1], c_grid[1][ia])
            else:
                cloth.add_quad(c_grid[ir][ia], c_grid[ir][ia + 1], c_grid[ir + 1][ia + 1], c_grid[ir + 1][ia])

    # 3. Matte diffuse reference sphere (roughness=0.92, metalness=0.0)
    sphere = MeshBuilder(has_color=False)
    _add_uv_sphere(sphere, center=(-0.19, 1.225, 0.08), radius=0.22, rings=28, sectors=40)

    # 4. Brushed metallic/specular cylinder (metallic=0.85, roughness=0.22)
    cylinder = MeshBuilder(has_color=False)
    _add_lathe_profile(
        cylinder,
        profile=[
            (0.0, 1.005),
            (0.125, 1.005),
            (0.135, 1.02),
            (0.135, 1.60),
            (0.122, 1.62),
            (0.0, 1.62),
        ],
        segments=44,
    )

    # 5. Small specular dark calibration block (front-right accent)
    accent = MeshBuilder(has_color=False)
    _add_box(accent, center=(0.17, 1.075, 0.21), size=(0.14, 0.14, 0.14))

    return {
        "pedestal": pedestal,
        "cloth": cloth,
        "sphere": sphere,
        "cylinder": cylinder,
        "accent": accent,
    }


def build_studio_still_life_glb_pure_python(
    pedestal_ao: Optional[List[float]] = None,
    cloth_ao: Optional[List[float]] = None,
) -> bytes:
    parts = build_studio_still_life_parts()
    images = _generate_still_life_textures(pedestal_ao=pedestal_ao, cloth_ao=cloth_ao, size=256)
    samplers = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
    textures = [
        {"sampler": 0, "source": 0},
        {"sampler": 0, "source": 1},
        {"sampler": 0, "source": 2},
    ]
    materials = [
        {
            "name": "PedestalStone",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": 0},
                "metallicFactor": 0.04,
                "roughnessFactor": 0.86,
            },
            "occlusionTexture": {"index": 0, "strength": 0.55},
        },
        {
            "name": "StudioCloth",
            "doubleSided": True,
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": 1},
                "metallicFactor": 0.0,
                "roughnessFactor": 0.88,
            },
            "occlusionTexture": {"index": 1, "strength": 0.65},
        },
        {
            "name": "MatteDiffuseSphere",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.85, 0.83, 0.80, 1.0],
                "metallicFactor": 0.0,
                "roughnessFactor": 0.92,
            },
        },
        {
            "name": "BrushedSpecularCylinder",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.82, 0.84, 0.88, 1.0],
                "metallicFactor": 0.85,
                "roughnessFactor": 0.22,
                "metallicRoughnessTexture": {"index": 2},
            },
        },
        {
            "name": "GlossCalibrationCube",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.11, 0.13, 0.16, 1.0],
                "metallicFactor": 0.15,
                "roughnessFactor": 0.16,
            },
        },
    ]

    meshes_spec = [
        {"name": "Pedestal", "mesh": parts["pedestal"], "material": 0},
        {"name": "StudioCloth", "mesh": parts["cloth"], "material": 1},
        {"name": "MatteSphere", "mesh": parts["sphere"], "material": 2},
        {"name": "MetallicCylinder", "mesh": parts["cylinder"], "material": 3, "translation": [0.21, 0.0, -0.08]},
        {"name": "CalibrationBlock", "mesh": parts["accent"], "material": 4},
    ]
    return pack_glb(meshes_spec, materials, images=images, textures=textures, samplers=samplers)


def smoothstep_edge(x: float, edge0: float, edge1: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / max(1e-6, edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def build_oklch_solid_glb_pure_python() -> bytes:
    solid, hardware = build_oklch_solid_data()
    materials = [
        {
            "name": "OKLCHColorSolid",
            "doubleSided": True,
            "pbrMetallicRoughness": {
                "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                "metallicFactor": 0.04,
                "roughnessFactor": 0.42,
            },
        },
        {
            "name": "AnodizedBaseCollar",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.09, 0.10, 0.14, 1.0],
                "metallicFactor": 0.70,
                "roughnessFactor": 0.35,
            },
        },
    ]
    meshes_spec = [
        {"name": "OKLCHSolid", "mesh": solid, "material": 0},
        {"name": "BaseCollar", "mesh": hardware, "material": 1},
    ]
    return pack_glb(meshes_spec, materials)


# ==============================================================================
# Blender (bpy) Cycles GPU Execution Path for Kaggle / Colab Offload
# ==============================================================================

def _blender_clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _configure_cycles_gpu(samples: int = 48) -> str:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    if hasattr(scene.cycles, "use_adaptive_sampling"):
        scene.cycles.use_adaptive_sampling = True
    if hasattr(scene.cycles, "use_denoising"):
        scene.cycles.use_denoising = False

    device_label = "CPU"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for backend in ("OPTIX", "CUDA"):
            try:
                prefs.compute_device_type = backend
                prefs.get_devices()
                gpu_devs = [d for d in prefs.devices if d.type == backend]
                if gpu_devs:
                    for d in prefs.devices:
                        d.use = (d.type == backend)
                    scene.cycles.device = "GPU"
                    device_label = f"GPU/{backend} ({', '.join(d.name for d in gpu_devs)})"
                    break
            except Exception:
                continue
        if device_label == "CPU":
            scene.cycles.device = "CPU"
    except Exception as exc:
        print(f"[blender] Cycles GPU probe fallback to CPU: {exc}", flush=True)
        scene.cycles.device = "CPU"

    print(f"[blender] Cycles bake engine configured: {device_label}, samples={samples}", flush=True)
    return device_label


def _blender_mesh_from_builder_zup(
    name: str,
    mb: MeshBuilder,
    translation: Tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> object:
    """Loads a glTF Y-up MeshBuilder into Blender Z-up space (x, -z, y) with UVMap (u, 1-v)."""
    tx, ty, tz = translation
    zup_verts = [(x + tx, -(z + tz), y + ty) for (x, y, z) in mb.positions]
    tris = [
        (mb.indices[i], mb.indices[i + 1], mb.indices[i + 2])
        for i in range(0, len(mb.indices), 3)
    ]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(zup_verts, [], tris)
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        poly.use_smooth = True
        for loop_idx in poly.loop_indices:
            v_idx = mesh.loops[loop_idx].vertex_index
            u, v = mb.uvs[v_idx]
            uv_layer.data[loop_idx].uv = (u, 1.0 - v)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def _cycles_bake_ao_map(
    obj: object,
    size: int = 256,
    ao_distance: float = 0.50,
    ao_samples: int = 16,
    margin: int = 6,
) -> List[float]:
    """
    Bakes raytraced Cycles Ambient Occlusion via ShaderNodeAmbientOcclusion -> Emission -> EMIT bake.
    Returns top-down (glTF UV origin) scalar float AO list [0..1] of length size * size.
    """
    img = bpy.data.images.new(f"{obj.name}_AO_Bake", width=size, height=size, alpha=False, float_buffer=True)
    mat = bpy.data.materials.new(f"{obj.name}_AOBakeMat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    emit_node = nt.nodes.new("ShaderNodeEmission")
    ao_node = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao_node.samples = ao_samples
    ao_node.inputs["Distance"].default_value = ao_distance
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = img

    nt.links.new(ao_node.outputs["AO"], emit_node.inputs["Color"])
    nt.links.new(emit_node.outputs["Emission"], out_node.inputs["Surface"])

    # Make the image texture node the active bake target
    for n in nt.nodes:
        n.select = False
    tex_node.select = True
    nt.nodes.active = tex_node

    orig_mats = list(obj.data.materials)
    obj.data.materials.clear()
    obj.data.materials.append(mat)

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    bpy.context.scene.render.bake.margin = margin
    bpy.ops.object.bake(type="EMIT")

    # Restore original materials
    obj.data.materials.clear()
    for m in orig_mats:
        obj.data.materials.append(m)

    # Blender img.pixels is RGBA bottom-to-top; convert to top-to-bottom scalar AO for glTF PNGs
    raw = list(img.pixels[:])
    ao_topdown = [1.0] * (size * size)
    for py in range(size):
        row_b = (size - 1) - py
        src_base = row_b * size * 4
        dst_base = py * size
        for px in range(size):
            v = raw[src_base + px * 4]
            ao_topdown[dst_base + px] = max(0.0, min(1.0, float(v)))

    mean_ao = sum(ao_topdown) / len(ao_topdown)
    min_ao = min(ao_topdown)
    max_ao = max(ao_topdown)
    print(
        f"[blender] Baked Cycles AO for {obj.name} ({size}x{size}, dist={ao_distance}m): "
        f"min={min_ao:.3f} mean={mean_ao:.3f} max={max_ao:.3f}",
        flush=True,
    )
    return ao_topdown


def bake_glb_ao_with_blender(
    glb_path: Path,
    out_ao_png: Path,
    size: int = 512,
    ao_distance: float = 0.18,
    samples: int = 48,
) -> None:
    """Imports an existing uncompressed GLB into Blender, bakes Cycles GPU AO on its existing UVs, writes grayscale PNG."""
    _blender_clear_scene()
    _configure_cycles_gpu(samples=samples)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))

    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not mesh_objs:
        raise RuntimeError(f"No mesh objects found after importing {glb_path}")
    target = max(mesh_objs, key=lambda o: len(o.data.polygons))
    if not target.data.uv_layers:
        raise RuntimeError(f"Mesh {target.name} in {glb_path} has no UV layer for AO baking")

    ao_data = _cycles_bake_ao_map(target, size=size, ao_distance=ao_distance, ao_samples=16, margin=8)
    rgba = bytearray(size * size * 4)
    for idx, val in enumerate(ao_data):
        b = int(max(0, min(255, round(val * 255.0))))
        p = idx * 4
        rgba[p : p + 4] = bytes((b, b, b, 255))
    out_ao_png.parent.mkdir(parents=True, exist_ok=True)
    out_ao_png.write_bytes(encode_png_rgba(size, size, rgba))
    print(f"[blender] Wrote Cycles AO map: {out_ao_png} ({out_ao_png.stat().st_size:,} bytes)", flush=True)


def generate_with_blender(out_dir: Path, samples: int = 48, debug_ao_dir: Optional[Path] = None) -> None:
    """
    Runs real Cycles GPU Ambient Occlusion baking on the exact sculpted Studio Still Life scene
    (Pedestal + StudioCloth + MatteSphere + MetallicCylinder + CalibrationBlock) and packages
    both studio_still_life.glb and oklch_solid.glb with exact preserved world bounds & materials.
    """
    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. OKLCH Solid (exact linear OKLCH vertex colors & zero-drift Y-up geometry)
    oklch_path = out_dir / "oklch_solid.glb"
    oklch_bytes = build_oklch_solid_glb_pure_python()
    oklch_path.write_bytes(oklch_bytes)
    print(f"[blender] Exported {oklch_path} ({len(oklch_bytes):,} bytes, exact OKLCH vertex colors)", flush=True)

    # 2. Studio Still Life — assemble exact 5-part geometry in Blender Z-up & bake Cycles GPU AO
    _blender_clear_scene()
    _configure_cycles_gpu(samples=samples)

    parts = build_studio_still_life_parts()
    ped_obj = _blender_mesh_from_builder_zup("Pedestal", parts["pedestal"])
    cloth_obj = _blender_mesh_from_builder_zup("StudioCloth", parts["cloth"])
    _blender_mesh_from_builder_zup("MatteSphere", parts["sphere"])
    _blender_mesh_from_builder_zup("MetallicCylinder", parts["cylinder"], translation=(0.21, 0.0, -0.08))
    _blender_mesh_from_builder_zup("CalibrationBlock", parts["accent"])

    # Add a ground receiver plane at z=0 (glTF y=0) so Pedestal base receives realistic floor contact AO
    bpy.ops.mesh.primitive_plane_add(size=6.0, location=(0.0, 0.0, -0.002))

    # Bake raytraced Cycles GPU AO for draped StudioCloth (contact shadows under sphere/cylinder/block + drape pleats)
    cloth_ao = _cycles_bake_ao_map(cloth_obj, size=256, ao_distance=0.45, ao_samples=16, margin=6)
    # Bake raytraced Cycles GPU AO for sculpted Pedestal (overhang shadow under cloth + concave collar + floor rim)
    ped_ao = _cycles_bake_ao_map(ped_obj, size=256, ao_distance=0.55, ao_samples=16, margin=6)

    if debug_ao_dir is not None:
        debug_ao_dir.mkdir(parents=True, exist_ok=True)
        for name, data in (("still_life_cloth_ao.png", cloth_ao), ("still_life_pedestal_ao.png", ped_ao)):
            px = bytearray(256 * 256 * 4)
            for idx, val in enumerate(data):
                b = int(max(0, min(255, round(val * 255.0))))
                px[idx * 4 : idx * 4 + 4] = bytes((b, b, b, 255))
            (debug_ao_dir / name).write_bytes(encode_png_rgba(256, 256, px))

    still_path = out_dir / "studio_still_life.glb"
    still_bytes = build_studio_still_life_glb_pure_python(pedestal_ao=ped_ao, cloth_ao=cloth_ao)
    still_path.write_bytes(still_bytes)
    print(f"[blender] Exported Cycles-AO-baked {still_path} ({len(still_bytes):,} bytes)", flush=True)


def generate_pure_python(out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    oklch_path = out_dir / "oklch_solid.glb"
    still_path = out_dir / "studio_still_life.glb"

    oklch_bytes = build_oklch_solid_glb_pure_python()
    oklch_path.write_bytes(oklch_bytes)
    print(f"[pure-python] Generated {oklch_path} ({len(oklch_bytes):,} bytes)")

    still_bytes = build_studio_still_life_glb_pure_python()
    still_path.write_bytes(still_bytes)
    print(f"[pure-python] Generated {still_path} ({len(still_bytes):,} bytes)")


def parse_cli_args() -> argparse.Namespace:
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    default_out = os.environ.get("KAGGLE_OUT") or os.environ.get("COLAB_OUT") or "public/models"
    parser = argparse.ArgumentParser(description="Generate ChromaLab educational GLB models with optional Cycles GPU AO baking.")
    parser.add_argument(
        "--out",
        default=default_out,
        help="Output directory for oklch_solid.glb and studio_still_life.glb",
    )
    parser.add_argument(
        "--samples",
        type=int,
        default=48,
        help="Cycles AO bake samples when running inside Blender (default: 48).",
    )
    parser.add_argument(
        "--debug-ao-dir",
        default=None,
        help="Optional directory to dump raw baked Cycles AO preview PNGs.",
    )
    parser.add_argument(
        "--bake-glb-ao",
        default=None,
        help="Optional uncompressed GLB path to bake Cycles GPU AO map for (requires Blender).",
    )
    parser.add_argument(
        "--ao-out",
        default=None,
        help="Output PNG path when using --bake-glb-ao.",
    )
    parser.add_argument(
        "--ao-size",
        type=int,
        default=512,
        help="Output resolution for --bake-glb-ao (default: 512).",
    )
    parser.add_argument(
        "--ao-distance",
        type=float,
        default=0.18,
        help="Cycles AO ray distance in meters for --bake-glb-ao (default: 0.18).",
    )
    parser.add_argument(
        "--pure-python",
        action="store_true",
        help="Force pure-Python procedural GLB generation even if bpy is present.",
    )
    return parser.parse_args(argv)


def main() -> int:
    args = parse_cli_args()
    if args.bake_glb_ao:
        if not HAS_BPY:
            raise RuntimeError("--bake-glb-ao requires running inside Blender (bpy).")
        if not args.ao_out:
            raise RuntimeError("--ao-out is required with --bake-glb-ao.")
        bake_glb_ao_with_blender(
            Path(args.bake_glb_ao),
            Path(args.ao_out),
            size=args.ao_size,
            ao_distance=args.ao_distance,
            samples=args.samples,
        )
        return 0

    out_dir = Path(args.out)
    debug_dir = Path(args.debug_ao_dir) if args.debug_ao_dir else None
    if HAS_BPY and not args.pure_python:
        generate_with_blender(out_dir, samples=args.samples, debug_ao_dir=debug_dir)
    else:
        generate_pure_python(out_dir)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
