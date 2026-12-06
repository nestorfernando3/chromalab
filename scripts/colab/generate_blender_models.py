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
    """Revolves a 2D (radius, y) profile around Y axis with clean sharp-edge normals."""
    for i in range(len(profile) - 1):
        r0, y0 = profile[i]
        r1, y1 = profile[i + 1]
        dr = r1 - r0
        dy = y1 - y0
        seg_len = math.hypot(dr, dy)
        if seg_len < 1e-7:
            continue
        # Outward radial/vertical normal for segment
        nr = dy / seg_len
        ny = -dr / seg_len
        row0: List[int] = []
        row1: List[int] = []
        for s in range(segments + 1):
            ang = 2.0 * math.pi * (s / segments)
            ca, sa = math.cos(ang), math.sin(ang)
            u = s / segments
            row0.append(mb.add_vertex((r0 * ca, y0, r0 * sa), (nr * ca, ny, nr * sa), (u, 0.0), color))
            row1.append(mb.add_vertex((r1 * ca, y1, r1 * sa), (nr * ca, ny, nr * sa), (u, 1.0), color))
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


def _generate_still_life_textures() -> List[bytes]:
    """
    Generates 3 compact 256x256 procedural PBR/AO PNG textures for studio_still_life.glb:
      0: Warm limestone pedestal albedo + baked vertical contact AO
      1: Woven studio linen cloth albedo + contact shadow AO under sphere & cylinder
      2: Brushed anisotropic metallic roughness/albedo variation for cylinder
    """
    size = 256

    # Texture 0: Pedestal warm stone + subtle vertical AO darkening at base/neck
    ped_px = bytearray(size * size * 4)
    for y in range(size):
        v = y / (size - 1)
        ao = 0.72 + 0.28 * math.sin(math.pi * min(1.0, v * 1.15))
        for x in range(size):
            u = x / (size - 1)
            grain = 0.94 + 0.06 * math.sin(u * 42.0 + math.sin(v * 23.0) * 1.7) * math.cos(v * 31.0)
            val = ao * grain
            r = int(max(0, min(255, round(156 * val))))
            g = int(max(0, min(255, round(152 * val))))
            b = int(max(0, min(255, round(146 * val))))
            idx = (y * size + x) * 4
            ped_px[idx : idx + 4] = bytes((r, g, b, 255))

    # Texture 1: Draped linen cloth albedo + baked contact AO under sphere & cylinder
    cloth_px = bytearray(size * size * 4)
    for y in range(size):
        v = y / (size - 1)
        for x in range(size):
            u = x / (size - 1)
            weave = 0.96 + 0.04 * (math.sin(u * 180.0) * math.cos(v * 180.0))
            # Baked contact AO discs matching sphere (-0.19, 0.08), cylinder (0.21, -0.08), block (0.17, 0.21)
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


def build_studio_still_life_glb_pure_python() -> bytes:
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

    images = _generate_still_life_textures()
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
        {"name": "Pedestal", "mesh": pedestal, "material": 0},
        {"name": "StudioCloth", "mesh": cloth, "material": 1},
        {"name": "MatteSphere", "mesh": sphere, "material": 2},
        {"name": "MetallicCylinder", "mesh": cylinder, "material": 3, "translation": [0.21, 0.0, -0.08]},
        {"name": "CalibrationBlock", "mesh": accent, "material": 4},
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
# Blender (bpy) Execution Path for Google Colab GPU/CPU Offload
# ==============================================================================

def _blender_clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _blender_mesh_from_builder(name: str, mb: MeshBuilder, mat) -> object:
    mesh = bpy.data.meshes.new(name)
    # Build polygons from triangle index list
    tris = [
        (mb.indices[i], mb.indices[i + 1], mb.indices[i + 2])
        for i in range(0, len(mb.indices), 3)
    ]
    mesh.from_pydata(mb.positions, [], tris)
    if mb.has_color and mb.colors:
        color_layer = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
        for poly in mesh.polygons:
            for loop_idx in poly.loop_indices:
                v_idx = mesh.loops[loop_idx].vertex_index
                r, g, b = mb.colors[v_idx]
                color_layer.data[loop_idx].color = (r, g, b, 1.0)
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def generate_with_blender(out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)

    # --- 1. OKLCH Solid ---
    _blender_clear_scene()
    solid_mb, collar_mb = build_oklch_solid_data()

    mat_solid = bpy.data.materials.new("OKLCHColorSolid")
    mat_solid.use_nodes = True
    nt = mat_solid.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.42
    bsdf.inputs["Metallic"].default_value = 0.04

    mat_collar = bpy.data.materials.new("AnodizedBaseCollar")
    mat_collar.use_nodes = True
    bsdf_c = mat_collar.node_tree.nodes.get("Principled BSDF")
    bsdf_c.inputs["Base Color"].default_value = (0.09, 0.10, 0.14, 1.0)
    bsdf_c.inputs["Metallic"].default_value = 0.70
    bsdf_c.inputs["Roughness"].default_value = 0.35

    _blender_mesh_from_builder("OKLCHSolid", solid_mb, mat_solid)
    _blender_mesh_from_builder("BaseCollar", collar_mb, mat_collar)

    bpy.ops.export_scene.gltf(
        filepath=str(out_dir / "oklch_solid.glb"),
        export_format="GLB",
        export_materials="EXPORT",
        export_colors=True,
        export_normals=True,
    )
    print(f"[blender] Exported {out_dir / 'oklch_solid.glb'}")

    # --- 2. Studio Still Life (with Cycles AO bake when GPU/Cycles available) ---
    _blender_clear_scene()
    bpy.context.scene.render.engine = "CYCLES"
    bpy.context.scene.cycles.samples = 16

    # Sculpted pedestal
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.45, depth=0.96, location=(0, 0.48, 0))
    ped = bpy.context.active_object
    ped.name = "Pedestal"
    mat_ped = bpy.data.materials.new("PedestalStone")
    mat_ped.use_nodes = True
    bsdf_p = mat_ped.node_tree.nodes.get("Principled BSDF")
    bsdf_p.inputs["Base Color"].default_value = (0.58, 0.56, 0.53, 1.0)
    bsdf_p.inputs["Roughness"].default_value = 0.86
    ped.data.materials.append(mat_ped)

    # Matte diffuse sphere (roughness=0.92)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=24, radius=0.22, location=(-0.19, 1.225, 0.08))
    sph = bpy.context.active_object
    sph.name = "MatteSphere"
    bpy.ops.object.shade_smooth()
    mat_sph = bpy.data.materials.new("MatteDiffuseSphere")
    mat_sph.use_nodes = True
    bsdf_s = mat_sph.node_tree.nodes.get("Principled BSDF")
    bsdf_s.inputs["Base Color"].default_value = (0.85, 0.83, 0.80, 1.0)
    bsdf_s.inputs["Roughness"].default_value = 0.92
    bsdf_s.inputs["Metallic"].default_value = 0.0
    sph.data.materials.append(mat_sph)

    # Brushed metallic cylinder (metallic=0.85, roughness=0.22)
    bpy.ops.mesh.primitive_cylinder_add(vertices=44, radius=0.135, depth=0.61, location=(0.21, 1.31, -0.08))
    cyl = bpy.context.active_object
    cyl.name = "MetallicCylinder"
    bpy.ops.object.shade_smooth()
    mat_cyl = bpy.data.materials.new("BrushedSpecularCylinder")
    mat_cyl.use_nodes = True
    bsdf_m = mat_cyl.node_tree.nodes.get("Principled BSDF")
    bsdf_m.inputs["Base Color"].default_value = (0.82, 0.84, 0.88, 1.0)
    bsdf_m.inputs["Metallic"].default_value = 0.85
    bsdf_m.inputs["Roughness"].default_value = 0.22
    cyl.data.materials.append(mat_cyl)

    # Draped cloth plane
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=32, y_subdivisions=32, size=1.15, location=(0, 1.005, 0))
    cloth_obj = bpy.context.active_object
    cloth_obj.name = "StudioCloth"
    bpy.ops.object.shade_smooth()
    for v in cloth_obj.data.vertices:
        r = math.hypot(v.co.x, v.co.z)
        if r > 0.45:
            over = r - 0.45
            v.co.y -= (over ** 1.25) * 1.9
    mat_cloth = bpy.data.materials.new("StudioCloth")
    mat_cloth.use_nodes = True
    bsdf_cl = mat_cloth.node_tree.nodes.get("Principled BSDF")
    bsdf_cl.inputs["Base Color"].default_value = (0.86, 0.83, 0.78, 1.0)
    bsdf_cl.inputs["Roughness"].default_value = 0.88
    cloth_obj.data.materials.append(mat_cloth)

    bpy.ops.export_scene.gltf(
        filepath=str(out_dir / "studio_still_life.glb"),
        export_format="GLB",
        export_materials="EXPORT",
        export_normals=True,
    )
    print(f"[blender] Exported {out_dir / 'studio_still_life.glb'}")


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
    parser = argparse.ArgumentParser(description="Generate ChromaLab M2 educational GLB models.")
    parser.add_argument(
        "--out",
        default=os.environ.get("COLAB_OUT", "public/models"),
        help="Output directory for oklch_solid.glb and studio_still_life.glb",
    )
    parser.add_argument(
        "--pure-python",
        action="store_true",
        help="Force pure-Python procedural GLB generation even if bpy is present.",
    )
    return parser.parse_args(argv)


def main() -> int:
    args = parse_cli_args()
    out_dir = Path(args.out)
    if HAS_BPY and not args.pure_python:
        generate_with_blender(out_dir)
    else:
        generate_pure_python(out_dir)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
