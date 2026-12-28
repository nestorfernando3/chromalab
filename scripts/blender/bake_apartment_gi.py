#!/usr/bin/env python3
"""
ChromaLab Level 3 — Blender Cycles Multi-Zone Path-Traced GI Lightmap Baker
===========================================================================
Reconstructs Apartamento 4A faithfully from src/apartment/config.js coordinates
and bakes 5 seamless, ray-traced architectural maps onto a unified 6-face
world-space analytical atlas (floor, ceiling, north/south/west/east walls):

  1. gi_living.webp  (512x512)  - Pure white-normalized indirect multi-bounce GI (Living zone)
  2. gi_study.webp   (512x512)  - Pure white-normalized indirect multi-bounce GI (Study zone)
  3. gi_kitchen.webp (512x512)  - Pure white-normalized indirect multi-bounce GI (Kitchen zone)
  4. gi_moon.webp    (512x512)  - Nocturnal cool moonlight indirect bounce through north windows
  5. gi_ao.webp      (1024x1024)- Ray-traced architectural Ambient Occlusion across all 6 faces

Because indirect light transport is strictly linear, Three.js re-combines the
baked zone GI maps in real time at 60fps / 0% idle GPU:
    L_gi(x) = sum_z (color_z(K) * intensity_z * enabled_z * GI_z(x)) + GI_moon(x)

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
      --python scripts/blender/bake_apartment_gi.py -- \
      --out-dir public/textures/apartment
"""

from __future__ import annotations

import argparse
import math
import os
import subprocess
import sys
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector, Euler

# ── Exact Room & Atlas Constants (must match src/apartment/textures.js) ───
MIN_X, MAX_X = -6.0, 6.0
MIN_Z, MAX_Z = -4.25, 4.25
HEIGHT = 2.70
WALL_T = 0.12

INNER_MIN_X = MIN_X + WALL_T  # -5.88
INNER_MAX_X = MAX_X - WALL_T  # +5.88
INNER_MIN_Z = MIN_Z + WALL_T  # -4.13
INNER_MAX_Z = MAX_Z - WALL_T  # +4.13
INNER_SPAN_X = INNER_MAX_X - INNER_MIN_X  # 11.76
INNER_SPAN_Z = INNER_MAX_Z - INNER_MIN_Z  # 8.26

# Atlas layout padding (8px @ 1024 = 4px @ 512) prevents bilinear bleed across charts
ATLAS_PAD = 8.0 / 1024.0
# Linear-to-sRGB HDR encoding headroom: linear GI in [0, GI_RANGE] -> sRGB [0, 1]
GI_RANGE = 2.0

# 6 atlas charts: (u0, v0, u1, v1)
CHARTS = {
    "floor":   (0.0 + ATLAS_PAD, 0.5 + ATLAS_PAD, 0.5 - ATLAS_PAD, 1.0 - ATLAS_PAD),
    "ceiling": (0.5 + ATLAS_PAD, 0.5 + ATLAS_PAD, 1.0 - ATLAS_PAD, 1.0 - ATLAS_PAD),
    "north":   (0.0 + ATLAS_PAD, 0.25 + ATLAS_PAD, 0.5 - ATLAS_PAD, 0.5 - ATLAS_PAD),
    "south":   (0.5 + ATLAS_PAD, 0.25 + ATLAS_PAD, 1.0 - ATLAS_PAD, 0.5 - ATLAS_PAD),
    "west":    (0.0 + ATLAS_PAD, 0.0 + ATLAS_PAD, 0.5 - ATLAS_PAD, 0.25 - ATLAS_PAD),
    "east":    (0.5 + ATLAS_PAD, 0.0 + ATLAS_PAD, 1.0 - ATLAS_PAD, 0.25 - ATLAS_PAD),
}


def t2b(x: float, y: float, z: float) -> Vector:
    """Right-handed coordinate conversion: Three.js (x, y_up, z_south) -> Blender (x, -z_north, y_up)."""
    return Vector((x, -z, y))


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * max(0.0, min(1.0, t))


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def configure_cycles(samples: int = 128) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 5
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 2
    scene.cycles.transparent_max_bounces = 4
    scene.cycles.sample_clamp_direct = 12.0
    scene.cycles.sample_clamp_indirect = 6.0

    # Enable Apple Metal GPU (fallback gracefully to CPU if unavailable)
    prefs = bpy.context.preferences.addons["cycles"].preferences
    device_set = False
    for backend in ("METAL", "CUDA", "OPTIX", "HIP"):
        try:
            prefs.compute_device_type = backend
            prefs.refresh_devices()
            gpus = [d for d in prefs.devices if d.type == backend]
            if gpus:
                for d in prefs.devices:
                    d.use = (d.type == backend)
                scene.cycles.device = "GPU"
                print(f"[Cycles] Using {backend} GPU: {[d.name for d in gpus]}")
                device_set = True
                break
        except Exception:
            continue
    if not device_set:
        scene.cycles.device = "CPU"
        print("[Cycles] Using CPU")

    # Black world (no sky leak during interior zone bakes)
    world = bpy.data.worlds.new("ApartmentWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
        bg.inputs["Strength"].default_value = 0.0

    # Standard sRGB color management for linear lightmap baking
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0


def make_material(name: str, color_srgb: tuple[float, float, float], roughness: float = 0.85, metallic: float = 0.0):
    """Create a physically-based Principled BSDF material (sRGB tuple converted to linear)."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    lin = tuple(pow(c, 2.2) for c in color_srgb)
    bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def add_box(
    name: str,
    w: float,
    h: float,
    d: float,
    x: float,
    y: float,
    z: float,
    mat,
    ry_three: float = 0.0,
    collection=None,
):
    """Create a box positioned in Three.js coordinates (w=X, h=Y_up, d=Z_south)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= w
        v.co.y *= d  # Blender Y maps to Three Z
        v.co.z *= h  # Blender Z maps to Three Y
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = t2b(x, y, z)
    if abs(ry_three) > 1e-6:
        # Rotation around Three.js +Y equals rotation around Blender +Z
        obj.rotation_euler = Euler((0.0, 0.0, ry_three), "XYZ")
    obj.data.materials.append(mat)
    (collection or bpy.context.scene.collection).objects.link(obj)
    return obj


def add_cylinder(
    name: str,
    r_top: float,
    r_bot: float,
    h: float,
    x: float,
    y: float,
    z: float,
    mat,
    seg: int = 20,
    collection=None,
):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=seg,
        radius1=r_bot,
        radius2=r_top,
        depth=h,
    )
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = t2b(x, y, z)
    obj.data.materials.append(mat)
    (collection or bpy.context.scene.collection).objects.link(obj)
    return obj


def build_gi_shell(mats: dict) -> tuple[bpy.types.Object, list[bpy.types.ShaderNodeTexImage]]:
    """
    Construct the unified 6-face architectural shell mesh whose UVs exactly match
    the analytical world-space atlas formula in Three.js.
    Each face is inward-facing and carries its true bounce material (oak floor,
    plaster walls, white ceiling) so Cycles computes physically accurate color bleeding.
    """
    mesh = bpy.data.meshes.new("ApartmentGI_Shell")
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # Material slot order: 0 = floor (oak), 1 = ceiling (white), 2 = wall (off-white plaster)
    mat_slots = [mats["floor_bake"], mats["ceiling_bake"], mats["wall_bake"]]

    def add_quad_three(pts_three: list[tuple[float, float, float]], chart_name: str, mat_idx: int, uv_fn):
        u0, v0, u1, v1 = CHARTS[chart_name]
        verts = [bm.verts.new(t2b(px, py, pz)) for (px, py, pz) in pts_three]
        face = bm.faces.new(verts)
        face.material_index = mat_idx
        for loop, (px, py, pz) in zip(face.loops, pts_three):
            lu, lv = uv_fn(px, py, pz)
            loop[uv_layer].uv = (lerp(u0, u1, lu), lerp(v0, v1, lv))

    def tx(x): return (x - INNER_MIN_X) / INNER_SPAN_X
    def tz(z): return (z - INNER_MIN_Z) / INNER_SPAN_Z
    def ty(y): return y / HEIGHT

    eps = 0.002

    # 1. Floor (y = eps, facing +Y_three / +Z_blender)
    add_quad_three(
        [
            (INNER_MIN_X, eps, INNER_MAX_Z),
            (INNER_MAX_X, eps, INNER_MAX_Z),
            (INNER_MAX_X, eps, INNER_MIN_Z),
            (INNER_MIN_X, eps, INNER_MIN_Z),
        ],
        "floor",
        0,
        lambda x, y, z: (tx(x), tz(z)),
    )

    # 2. Ceiling (y = HEIGHT - eps, facing -Y_three / -Z_blender)
    add_quad_three(
        [
            (INNER_MIN_X, HEIGHT - eps, INNER_MIN_Z),
            (INNER_MAX_X, HEIGHT - eps, INNER_MIN_Z),
            (INNER_MAX_X, HEIGHT - eps, INNER_MAX_Z),
            (INNER_MIN_X, HEIGHT - eps, INNER_MAX_Z),
        ],
        "ceiling",
        1,
        lambda x, y, z: (tx(x), tz(z)),
    )

    # 3. North Wall (z = INNER_MIN_Z + eps, facing +Z_three / -Y_blender)
    # Split cleanly around windows northA [-3.3..-1.1, y 0.95..2.35] & northB [-0.7..1.5, y 0.95..2.35]
    zn = INNER_MIN_Z + eps
    north_rects = [
        (INNER_MIN_X, -3.3, 0.0, HEIGHT),
        (-3.3, -1.1, 0.0, 0.95),
        (-3.3, -1.1, 2.35, HEIGHT),
        (-1.1, -0.7, 0.0, HEIGHT),
        (-0.7, 1.5, 0.0, 0.95),
        (-0.7, 1.5, 2.35, HEIGHT),
        (1.5, INNER_MAX_X, 0.0, HEIGHT),
    ]
    for x0, x1, y0, y1 in north_rects:
        add_quad_three(
            [(x0, y0, zn), (x1, y0, zn), (x1, y1, zn), (x0, y1, zn)],
            "north",
            2,
            lambda x, y, z: (tx(x), ty(y)),
        )

    # 4. South Wall (z = INNER_MAX_Z - eps, facing -Z_three / +Y_blender)
    zs = INNER_MAX_Z - eps
    add_quad_three(
        [(INNER_MAX_X, 0.0, zs), (INNER_MIN_X, 0.0, zs), (INNER_MIN_X, HEIGHT, zs), (INNER_MAX_X, HEIGHT, zs)],
        "south",
        2,
        lambda x, y, z: (tx(x), ty(y)),
    )

    # 5. West Wall (x = INNER_MIN_X + eps, facing +X_three / +X_blender)
    xw = INNER_MIN_X + eps
    add_quad_three(
        [(xw, 0.0, INNER_MAX_Z), (xw, 0.0, INNER_MIN_Z), (xw, HEIGHT, INNER_MIN_Z), (xw, HEIGHT, INNER_MAX_Z)],
        "west",
        2,
        lambda x, y, z: (tz(z), ty(y)),
    )

    # 6. East Wall (x = INNER_MAX_X - eps, facing -X_three / -X_blender)
    xe = INNER_MAX_X - eps
    add_quad_three(
        [(xe, 0.0, INNER_MIN_Z), (xe, 0.0, INNER_MAX_Z), (xe, HEIGHT, INNER_MAX_Z), (xe, HEIGHT, INNER_MIN_Z)],
        "east",
        2,
        lambda x, y, z: (tz(z), ty(y)),
    )

    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("ApartmentGI_Shell", mesh)
    bake_nodes = []
    for mat in mat_slots:
        obj.data.materials.append(mat)
        tex_node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex_node.name = "BakeTarget"
        mat.node_tree.nodes.active = tex_node
        bake_nodes.append(tex_node)

    bpy.context.scene.collection.objects.link(obj)
    return obj, bake_nodes


def build_occluder_scene(mats: dict) -> None:
    """
    Reconstruct the solid outer shell (with open north windows) and all 18 furniture
    pieces from src/apartment/config.js so Cycles traces accurate bounces & occlusion.
    """
    col = bpy.data.collections.new("ApartmentOccluders")
    bpy.context.scene.collection.children.link(col)

    # Solid outer envelope (prevents light leaks while keeping northA & northB windows open)
    t = WALL_T
    H = HEIGHT
    add_box("outer-floor", 13.0, 0.2, 9.5, 0.0, -0.1, 0.0, mats["wall"], collection=col)
    add_box("outer-ceil", 13.0, 0.2, 9.5, 0.0, H + 0.1, 0.0, mats["wall"], collection=col)
    add_box("outer-south", 12.2, H, t, 0.0, H / 2, MAX_Z - t / 2, mats["wall"], collection=col)
    add_box("outer-west", t, H, 8.6, MIN_X + t / 2, H / 2, 0.0, mats["wall"], collection=col)
    add_box("outer-east", t, H, 8.6, MAX_X - t / 2, H / 2, 0.0, mats["wall"], collection=col)

    # North wall segments + window sills/lintels/frames/mullions (exact openings at [-3.3..-1.1] & [-0.7..1.5])
    zn = MIN_Z + t / 2
    for a, b in [(-6.0, -3.3), (-1.1, -0.7), (1.5, 6.0)]:
        add_box(f"outer-north-{a}", b - a, H, t, (a + b) / 2, H / 2, zn, mats["wall"], collection=col)
    for w_from, w_to in [(-3.3, -1.1), (-0.7, 1.5)]:
        cx = (w_from + w_to) / 2
        span = w_to - w_from
        add_box(f"sill-wall-{w_from}", span, 0.95, t, cx, 0.475, zn, mats["wall"], collection=col)
        add_box(f"lintel-{w_from}", span, H - 2.35, t, cx, (H + 2.35) / 2, zn, mats["wall"], collection=col)
        add_box(f"sill-board-{w_from}", span + 0.14, 0.05, 0.36, cx, 0.92, zn, mats["wood_light"], collection=col)
        # Window mullions & linen curtain side panels
        add_box(f"mullion-v-{w_from}", 0.03, 1.32, 0.1, cx, 1.65, zn, mats["wood_mid"], collection=col)
        for side in (-1, 1):
            ax = (w_from + 0.04) if side < 0 else (w_to - 0.04)
            add_box(f"curtain-{w_from}-{side}", 0.22, 2.4, 0.07, ax, 1.26, MIN_Z + t + 0.095, mats["curtain"], collection=col)

    # NOTE: Rug is intentionally omitted as an occluder so the couch & coffee table
    # cast crisp Cycles indirect bounce & AO shadows across the floor/rug region.

    # Couch (x: 1.85..3.55, z: -0.65..1.15)
    add_box("couch-base", 1.66, 0.16, 1.76, 2.7, 0.19, 0.25, mats["wood_dark"], collection=col)
    add_box("couch-seat", 1.38, 0.18, 1.56, 2.65, 0.36, 0.25, mats["fabric_brown"], collection=col)
    add_box("couch-back", 0.36, 0.68, 1.74, 3.36, 0.60, 0.25, mats["fabric_brown"], collection=col)
    for dz in (-0.79, 0.79):
        add_box(f"couch-arm-{dz}", 1.66, 0.42, 0.21, 2.7, 0.44, 0.25 + dz, mats["fabric_brown"], collection=col)

    # Armchair (x: 1.94..3.1, z: -3.29..-2.15, ry: 0.55)
    add_box("armchair-body", 0.84, 0.44, 0.78, 2.52, 0.30, -2.72, mats["fabric_brown"], ry_three=0.55, collection=col)
    add_box("armchair-back", 0.82, 0.56, 0.22, 2.66, 0.58, -2.48, mats["fabric_brown"], ry_three=0.55, collection=col)

    # Coffee Table (x: 0.55..1.55, z: -0.35..0.95)
    add_box("coffee-table-top", 1.0, 0.05, 1.3, 1.05, 0.40, 0.30, mats["wood_dark"], collection=col)
    for dx in (-0.4, 0.4):
        for dz in (-0.52, 0.52):
            add_cylinder(f"ct-leg-{dx}-{dz}", 0.024, 0.024, 0.38, 1.05 + dx, 0.19, 0.30 + dz, mats["wood_dark"], collection=col)

    # TV Console & TV (x: -5.95..-5.35, z: -1.15..1.15)
    add_box("tv-console", 0.60, 0.55, 2.30, -5.65, 0.275, 0.0, mats["wood_dark"], collection=col)
    add_box("tv-panel", 0.06, 0.90, 1.56, -5.65, 1.02, 0.0, mats["dark_metal"], collection=col)

    # Bookshelf (x: 1.9..4.6, z: -4.25..-3.9, h: 2.3)
    add_box("bookshelf-body", 2.70, 2.30, 0.35, 3.25, 1.15, -4.075, mats["wood_dark"], collection=col)

    # Sofa Table (x: 3.95..5.15, z: -0.9..-0.3)
    add_box("sofa-table-top", 1.20, 0.05, 0.60, 4.55, 0.66, -0.60, mats["wood_mid"], collection=col)
    for dx in (-0.5, 0.5):
        for dz in (-0.22, 0.22):
            add_box(f"st-leg-{dx}-{dz}", 0.05, 0.64, 0.06, 4.55 + dx, 0.32, -0.60 + dz, mats["wood_dark"], collection=col)

    # Side Table (x: 1.35..1.85, z: -3.75..-3.15)
    add_cylinder("side-table-top", 0.28, 0.28, 0.04, 1.60, 0.60, -3.45, mats["wood_dark"], collection=col)
    add_cylinder("side-table-pole", 0.04, 0.04, 0.55, 1.60, 0.28, -3.45, mats["wood_mid"], collection=col)

    # Kitchen Counter, Upper Cabinets, Range Hood (x: 5.38..6.0, z: -4.25..0.9)
    add_box("kitchen-base", 0.62, 0.86, 5.15, 5.69, 0.43, -1.675, mats["wood_mid"], collection=col)
    add_box("kitchen-top", 0.70, 0.045, 5.17, 5.69, 0.885, -1.675, mats["marble"], collection=col)
    add_box("upper-cabinets", 0.53, 0.72, 5.05, 5.74, 1.91, -1.655, mats["wood_mid"], collection=col)
    add_box("range-hood", 0.50, 0.28, 0.75, 5.69, 1.72, -1.05, mats["dark_metal"], collection=col)

    # Fridge (x: 5.5..6.0, z: 1.5..2.35, h: 2.05)
    add_box("fridge", 0.50, 2.05, 0.85, 5.75, 1.025, 1.925, mats["steel"], collection=col)

    # Kitchen Island & Stools (x: 3.75..4.95, z: -2.05..-1.15)
    add_box("island-base", 1.20, 0.86, 0.90, 4.35, 0.43, -1.60, mats["wood_dark"], collection=col)
    add_box("island-top", 1.26, 0.05, 0.96, 4.35, 0.885, -1.60, mats["marble"], collection=col)
    for sz in (-1.80, -1.30):
        add_cylinder(f"stool-seat-{sz}", 0.19, 0.19, 0.05, 3.35, 0.64, sz, mats["wood_dark"], collection=col)
        add_cylinder(f"stool-pole-{sz}", 0.03, 0.03, 0.58, 3.35, 0.30, sz, mats["dark_metal"], collection=col)
        add_cylinder(f"stool-base-{sz}", 0.17, 0.17, 0.03, 3.35, 0.015, sz, mats["dark_metal"], collection=col)

    # Study Desk, Chair, Monitor & Whiteboard
    add_box("desk-top", 1.40, 0.06, 0.60, -5.05, 0.71, -3.65, mats["wood_mid"], collection=col)
    add_box("desk-left", 0.05, 0.68, 0.60, -5.72, 0.34, -3.65, mats["wood_dark"], collection=col)
    add_box("desk-right", 0.05, 0.68, 0.60, -4.38, 0.34, -3.65, mats["wood_dark"], collection=col)
    add_box("desk-back", 1.40, 0.68, 0.04, -5.05, 0.34, -3.93, mats["wood_dark"], collection=col)
    add_box("monitor", 0.56, 0.34, 0.02, -5.30, 0.90, -3.50, mats["dark_metal"], collection=col)
    add_cylinder("chair-seat", 0.24, 0.24, 0.07, -5.10, 0.47, -2.85, mats["fabric_olive"], collection=col)
    add_box("chair-back", 0.36, 0.48, 0.05, -5.10, 0.72, -2.61, mats["fabric_olive"], collection=col)
    add_box("whiteboard", 1.80, 1.10, 0.06, -2.60, 1.40, -1.10, mats["whiteboard"], ry_three=0.30, collection=col)

    # Plant (x: 5.35, z: 3.55)
    add_cylinder("plant-pot", 0.21, 0.17, 0.34, 5.35, 0.17, 3.55, mats["terracotta"], collection=col)
    add_cylinder("plant-trunk", 0.03, 0.035, 0.92, 5.35, 0.68, 3.55, mats["wood_dark"], collection=col)
    # Foliage bounce canopy
    for idx, (dx, dy, dz, rad) in enumerate([
        (0.02, 1.15, 0.01, 0.30),
        (0.10, 1.32, 0.05, 0.24),
        (-0.10, 1.38, -0.07, 0.24),
        (0.01, 1.50, -0.06, 0.20),
    ]):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=rad, location=t2b(5.35 + dx, dy, 3.55 + dz))
        leaf_obj = bpy.context.active_object
        leaf_obj.name = f"plant-canopy-{idx}"
        leaf_obj.data.materials.append(mats["foliage"])
        for c_old in list(leaf_obj.users_collection):
            c_old.objects.unlink(leaf_obj)
        col.objects.link(leaf_obj)

    # Wall art frames (subtle wall bounce occlusion)
    add_box("art-1", 0.61, 0.76, 0.03, -1.90, 1.72, MAX_Z - t - 0.015, mats["wood_dark"], collection=col)
    add_box("art-2", 0.56, 0.68, 0.03, 1.40, 1.68, MAX_Z - t - 0.015, mats["wood_mid"], collection=col)
    add_box("art-3", 0.48, 0.58, 0.03, -0.90, 1.66, MIN_Z + t + 0.015, mats["wood_dark"], collection=col)


def add_spot_light(name: str, pos_three, target_three, energy_w: float, spot_deg: float = 140.0, blend: float = 0.85, color=(1, 1, 1), radius: float = 0.11, col=None):
    ldata = bpy.data.lights.new(name=name, type="SPOT")
    ldata.energy = energy_w
    ldata.color = color
    ldata.spot_size = math.radians(spot_deg)
    ldata.spot_blend = blend
    ldata.shadow_soft_size = radius
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    p = t2b(*pos_three)
    t = t2b(*target_three)
    lobj.location = p
    direction = (t - p).normalized()
    lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    (col or bpy.context.scene.collection).objects.link(lobj)
    return lobj


def add_point_light(name: str, pos_three, energy_w: float, color=(1, 1, 1), radius: float = 0.14, col=None):
    ldata = bpy.data.lights.new(name=name, type="POINT")
    ldata.energy = energy_w
    ldata.color = color
    ldata.shadow_soft_size = radius
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    lobj.location = t2b(*pos_three)
    (col or bpy.context.scene.collection).objects.link(lobj)
    return lobj


def add_area_light(name: str, pos_three, target_three, energy_w: float, size_x: float, size_y: float, color=(1, 1, 1), col=None):
    ldata = bpy.data.lights.new(name=name, type="AREA")
    ldata.shape = "RECTANGLE"
    ldata.size = size_x
    ldata.size_y = size_y
    ldata.energy = energy_w
    ldata.color = color
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    p = t2b(*pos_three)
    t = t2b(*target_three)
    lobj.location = p
    direction = (t - p).normalized()
    lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    (col or bpy.context.scene.collection).objects.link(lobj)
    return lobj


def add_sun_light(name: str, pos_three, target_three, energy: float, color=(0.55, 0.72, 1.0), angle_deg: float = 4.0, col=None):
    ldata = bpy.data.lights.new(name=name, type="SUN")
    ldata.energy = energy
    ldata.color = color
    ldata.angle = math.radians(angle_deg)
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    p = t2b(*pos_three)
    t = t2b(*target_three)
    lobj.location = p
    direction = (t - p).normalized()
    lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    (col or bpy.context.scene.collection).objects.link(lobj)
    return lobj


def build_zone_lights() -> dict[str, bpy.types.Collection]:
    """Create 4 isolated light collections matching Apartamento 4A's exact fixtures."""
    zones = {}
    for zname in ("living", "study", "kitchen", "moon"):
        c = bpy.data.collections.new(f"Lights_{zname}")
        bpy.context.scene.collection.children.link(c)
        zones[zname] = c

    # 1. LIVING ZONE (pure white for real-time Kelvin/color multiplication)
    # Watts calibrated proportionally to Three.js physical intensities (1 Three.js cd*4pi ≈ ~12.5 W)
    for i, (cx, cz) in enumerate([(0.9, -1.8), (3.4, 0.5), (1.6, 2.3)]):
        add_spot_light(f"can-living-{i}", (cx, 2.64, cz), (cx, 0.0, cz), energy_w=110.0, spot_deg=142.0, blend=0.85, col=zones["living"])
    add_point_light("floor-lamp", (-1.45, 1.45, -2.9), energy_w=75.0, radius=0.18, col=zones["living"])
    add_area_light("tv-fill", (-5.52, 1.05, 0.0), (0.0, 1.0, 0.0), energy_w=18.0, size_x=1.45, size_y=0.80, col=zones["living"])

    # 2. STUDY ZONE (pure white)
    add_spot_light("can-study", (-2.6, 2.64, -1.6), (-2.6, 0.0, -1.6), energy_w=110.0, spot_deg=142.0, blend=0.85, col=zones["study"])
    add_spot_light("wb-spot", (-2.35, 2.52, -2.15), (-2.6, 1.4, -1.1), energy_w=95.0, spot_deg=72.0, blend=0.60, col=zones["study"])
    add_spot_light("desk-lamp", (-4.41, 0.91, -3.65), (-4.85, 0.74, -3.55), energy_w=32.0, spot_deg=96.0, blend=0.72, radius=0.06, col=zones["study"])

    # 3. KITCHEN ZONE (pure white)
    add_spot_light("can-kitchen", (5.0, 2.64, -0.5), (5.0, 0.0, -0.5), energy_w=110.0, spot_deg=142.0, blend=0.85, col=zones["kitchen"])
    add_spot_light("pendant-1", (4.35, 2.05, -1.8), (4.35, 0.92, -1.8), energy_w=55.0, spot_deg=92.0, blend=0.72, radius=0.08, col=zones["kitchen"])
    add_spot_light("pendant-2", (4.35, 2.05, -1.4), (4.35, 0.92, -1.4), energy_w=55.0, spot_deg=92.0, blend=0.72, radius=0.08, col=zones["kitchen"])
    add_spot_light("hood-spot", (5.69, 1.58, -1.05), (5.69, 0.92, -1.05), energy_w=36.0, spot_deg=108.0, blend=0.72, radius=0.08, col=zones["kitchen"])
    add_area_light("under-cab", (5.48, 1.52, -1.65), (5.69, 0.88, -1.65), energy_w=42.0, size_x=4.4, size_y=0.08, col=zones["kitchen"])

    # 4. MOONLIGHT + NOCTURNAL SKY PORTALS (cool blue nocturnal ambient through north windows)
    add_sun_light("moon-dir", (-3.0, 13.0, -15.0), (0.5, 0.0, -0.5), energy=1.6, color=(0.52, 0.68, 1.0), angle_deg=6.0, col=zones["moon"])
    for idx, (w_from, w_to) in enumerate([(-3.3, -1.1), (-0.7, 1.5)]):
        cx = (w_from + w_to) / 2
        add_area_light(
            f"sky-portal-{idx}",
            (cx, 1.65, MIN_Z - 0.18),
            (cx, 1.15, 0.5),
            energy_w=26.0,
            size_x=w_to - w_from - 0.1,
            size_y=1.32,
            color=(0.42, 0.58, 0.95),
            col=zones["moon"],
        )

    return zones


def set_active_light_zone(zones: dict[str, bpy.types.Collection], active_name: str | None) -> None:
    for zname, col in zones.items():
        hide = (zname != active_name)
        col.hide_render = hide
        for obj in col.objects:
            obj.hide_render = hide


def encode_and_save_webp(img: bpy.types.Image, out_path: Path, is_ao: bool = False, quality: int = 86) -> int:
    """
    Encode baked linear Cycles float buffer into crisp sRGB WebP:
      - Indirect GI: linear / GI_RANGE -> gamma 1/2.2 (preserves >10-bit shadow precision)
      - AO: direct grayscale linear [0, 1] -> PNG -> WebP
    """
    w, h = img.size
    px = list(img.pixels)  # RGBA float buffer, bottom-to-top
    out_rgb = bytearray(w * h * 3)

    inv_gamma = 1.0 / 2.2
    # PPM expects top-to-bottom rows, while Blender Image pixels are bottom-to-top
    for row_out in range(h):
        row_in = (h - 1) - row_out
        in_base = row_in * w * 4
        out_base = row_out * w * 3
        for x in range(w):
            ii = in_base + x * 4
            oi = out_base + x * 3
            if is_ao:
                v = max(0.0, min(1.0, px[ii]))
                b = int(round(v * 255.0))
                out_rgb[oi] = b
                out_rgb[oi + 1] = b
                out_rgb[oi + 2] = b
            else:
                r = pow(max(0.0, min(1.0, px[ii] / GI_RANGE)), inv_gamma)
                g = pow(max(0.0, min(1.0, px[ii + 1] / GI_RANGE)), inv_gamma)
                b = pow(max(0.0, min(1.0, px[ii + 2] / GI_RANGE)), inv_gamma)
                out_rgb[oi] = int(round(r * 255.0))
                out_rgb[oi + 1] = int(round(g * 255.0))
                out_rgb[oi + 2] = int(round(b * 255.0))

    ppm_path = Path("/tmp") / f"{out_path.stem}.ppm"
    with open(ppm_path, "wb") as f:
        f.write(f"P6\n{w} {h}\n255\n".encode("ascii"))
        f.write(out_rgb)

    subprocess.run(
        ["cwebp", "-quiet", "-q", str(quality), "-m", "6", str(ppm_path), "-o", str(out_path)],
        check=True,
    )
    ppm_path.unlink(missing_ok=True)
    size = out_path.stat().st_size
    print(f"  ✓ Baked {out_path.name:18s} {w}x{h}  ({size / 1024:.1f} KB)")
    return size


def denoise_image_oidn(img: bpy.types.Image) -> bpy.types.Image:
    """
    Run Blender's built-in Intel OpenImageDenoise (CompositorNodeDenoise) on a
    baked linear float Image and return the denoised linear Image.
    """
    w, h = img.size
    tmp_dir = Path("/tmp/chromalab_oidn")
    tmp_dir.mkdir(parents=True, exist_ok=True)
    in_exr = tmp_dir / f"{img.name}_raw.exr"
    img.filepath_raw = str(in_exr)
    img.file_format = "OPEN_EXR"
    img.save()

    comp_scene = bpy.data.scenes.new("OIDN_Denoise")
    comp_scene.use_nodes = True
    comp_scene.render.resolution_x = w
    comp_scene.render.resolution_y = h
    comp_scene.render.resolution_percentage = 100
    comp_scene.render.image_settings.file_format = "OPEN_EXR"
    comp_scene.render.image_settings.color_depth = "32"
    comp_scene.render.image_settings.color_mode = "RGB"
    comp_scene.view_settings.view_transform = "Standard"
    comp_scene.view_settings.look = "None"
    comp_scene.view_settings.exposure = 0.0

    nt = comp_scene.node_tree
    nt.nodes.clear()
    n_in = nt.nodes.new("CompositorNodeImage")
    loaded_in = bpy.data.images.load(str(in_exr), check_existing=False)
    loaded_in.colorspace_settings.name = "Linear Rec.709"
    n_in.image = loaded_in

    n_denoise = nt.nodes.new("CompositorNodeDenoise")
    n_denoise.use_hdr = True
    n_denoise.prefilter = "ACCURATE"

    n_out = nt.nodes.new("CompositorNodeComposite")
    nt.links.new(n_in.outputs["Image"], n_denoise.inputs["Image"])
    nt.links.new(n_denoise.outputs["Image"], n_out.inputs["Image"])

    out_exr = tmp_dir / f"{img.name}_denoised.exr"
    comp_scene.render.filepath = str(out_exr)

    prev_scene = bpy.context.window.scene if bpy.context.window else bpy.context.scene
    bpy.ops.render.render(write_still=True, scene=comp_scene.name)

    denoised = bpy.data.images.load(str(out_exr), check_existing=False)
    denoised.colorspace_settings.name = "Linear Rec.709"
    # Force eager load into RAM before removing temporary EXR files
    denoised.pack()

    bpy.data.scenes.remove(comp_scene)
    bpy.data.images.remove(loaded_in)
    in_exr.unlink(missing_ok=True)
    out_exr.unlink(missing_ok=True)
    return denoised


def bake_pass(shell_obj, bake_nodes, img_name: str, res: int, bake_type: str, out_path: Path, is_ao: bool = False, quality: int = 86) -> int:
    img = bpy.data.images.new(img_name, width=res, height=res, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Linear Rec.709"
    for node in bake_nodes:
        node.image = img

    bpy.ops.object.select_all(action="DESELECT")
    shell_obj.select_set(True)
    bpy.context.view_layer.objects.active = shell_obj

    scene = bpy.context.scene
    scene.render.bake.use_clear = True
    scene.render.bake.margin = 6 if res <= 512 else 10
    scene.render.bake.margin_type = "EXTEND"

    if bake_type == "AO_SHADER":
        # Exact 0.95m architectural Ambient Occlusion via Cycles ShaderNodeAmbientOcclusion + EMIT bake
        orig_mats = list(shell_obj.data.materials)
        ao_mat = bpy.data.materials.new("ExactAO_BakeMat")
        ao_mat.use_nodes = True
        nt = ao_mat.node_tree
        nt.nodes.clear()
        n_ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
        n_ao.samples = 32
        n_ao.inputs["Distance"].default_value = 0.95
        n_emit = nt.nodes.new("ShaderNodeEmission")
        n_out = nt.nodes.new("ShaderNodeOutputMaterial")
        n_tex = nt.nodes.new("ShaderNodeTexImage")
        n_tex.image = img
        nt.nodes.active = n_tex
        nt.links.new(n_ao.outputs["AO"], n_emit.inputs["Color"])
        nt.links.new(n_emit.outputs["Emission"], n_out.inputs["Surface"])

        for i in range(len(shell_obj.data.materials)):
            shell_obj.data.materials[i] = ao_mat
        bpy.ops.object.bake(type="EMIT", use_clear=True)
        for i, m in enumerate(orig_mats):
            shell_obj.data.materials[i] = m
        bpy.data.materials.remove(ao_mat)
        # Re-activate original bake target nodes
        for node in bake_nodes:
            node.id_data.nodes.active = node
    else:
        # Pure indirect multi-bounce irradiance (no direct light, no target surface albedo)
        scene.render.bake.use_pass_direct = False
        scene.render.bake.use_pass_indirect = True
        scene.render.bake.use_pass_color = False
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"INDIRECT"}, use_clear=True)

    denoised_img = denoise_image_oidn(img)
    size = encode_and_save_webp(denoised_img, out_path, is_ao=is_ao, quality=quality)
    bpy.data.images.remove(denoised_img)
    bpy.data.images.remove(img)
    return size


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out-dir", default="public/textures/apartment")
    p.add_argument("--samples", type=int, default=160)
    p.add_argument("--gi-res", type=int, default=512)
    p.add_argument("--ao-res", type=int, default=1024)
    return p.parse_args(argv)


def main() -> None:
    args = parse_args()
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    clear_scene()
    configure_cycles(samples=args.samples)

    # Physically-calibrated bounce albedos matching Apartamento 4A materials
    mats = {
        "floor_bake":   make_material("FloorBake", (0.58, 0.44, 0.31), roughness=0.46),
        "ceiling_bake": make_material("CeilingBake", (0.94, 0.93, 0.91), roughness=0.94),
        "wall_bake":    make_material("WallBake", (0.89, 0.87, 0.84), roughness=0.90),
        "wall":         make_material("WallOcc", (0.89, 0.87, 0.84), roughness=0.90),
        "rug":          make_material("RugOcc", (0.76, 0.72, 0.64), roughness=0.95),
        "wood_dark":    make_material("WoodDarkOcc", (0.24, 0.17, 0.12), roughness=0.45),
        "wood_mid":     make_material("WoodMidOcc", (0.41, 0.29, 0.19), roughness=0.50),
        "wood_light":   make_material("WoodLightOcc", (0.62, 0.49, 0.35), roughness=0.55),
        "marble":       make_material("MarbleOcc", (0.92, 0.91, 0.89), roughness=0.30),
        "steel":        make_material("SteelOcc", (0.78, 0.80, 0.83), roughness=0.34, metallic=0.60),
        "dark_metal":   make_material("DarkMetalOcc", (0.15, 0.16, 0.19), roughness=0.40, metallic=0.75),
        "fabric_brown": make_material("FabricBrownOcc", (0.43, 0.30, 0.20), roughness=0.92),
        "fabric_olive": make_material("FabricOliveOcc", (0.40, 0.41, 0.27), roughness=0.92),
        "curtain":      make_material("CurtainOcc", (0.90, 0.88, 0.85), roughness=0.92),
        "whiteboard":   make_material("WhiteboardOcc", (0.93, 0.92, 0.89), roughness=0.30),
        "terracotta":   make_material("TerracottaOcc", (0.65, 0.38, 0.25), roughness=0.84),
        "foliage":      make_material("FoliageOcc", (0.18, 0.37, 0.22), roughness=0.48),
    }

    shell_obj, bake_nodes = build_gi_shell(mats)
    build_occluder_scene(mats)
    zones = build_zone_lights()

    total_bytes = 0
    for zname in ("living", "study", "kitchen", "moon"):
        set_active_light_zone(zones, zname)
        total_bytes += bake_pass(
            shell_obj,
            bake_nodes,
            f"GI_{zname}",
            args.gi_res,
            "DIFFUSE",
            out_dir / f"gi_{zname}.webp",
            is_ao=False,
            quality=86,
        )

    # Bake full-room exact 0.95m ray-traced Ambient Occlusion pass
    set_active_light_zone(zones, None)
    bpy.context.scene.cycles.samples = 64
    total_bytes += bake_pass(
        shell_obj,
        bake_nodes,
        "GI_AO",
        args.ao_res,
        "AO_SHADER",
        out_dir / "gi_ao.webp",
        is_ao=True,
        quality=84,
    )

    # Pack all 5 maps into one 2048x1024 sRGB WebP mega-atlas (1 GPU texture unit!)
    def read_ppm(ppm_p: Path):
        with open(ppm_p, "rb") as f:
            hdr = f.readline()
            dims = f.readline().decode("ascii").split()
            _maxv = f.readline()
            return int(dims[0]), int(dims[1]), f.read()

    # Re-encode combined 2048x1024 mega-atlas directly via Python/cwebp
    atlas_w, atlas_h = 2048, 1024
    atlas = bytearray(atlas_w * atlas_h * 3)
    inv_g = 1.0 / 2.2
    ao_lut = bytes(int(round(((i / 255.0) ** inv_g) * 255.0)) for i in range(256))

    def blit(webp_path: Path, dst_x: int, dst_y: int, apply_ao_gamma: bool = False):
        tmp_ppm = Path("/tmp") / f"{webp_path.stem}_pack.ppm"
        subprocess.run(["dwebp", "-ppm", "-quiet", str(webp_path), "-o", str(tmp_ppm)], check=True)
        sw, sh, raw = read_ppm(tmp_ppm)
        tmp_ppm.unlink(missing_ok=True)
        for y in range(sh):
            src_row = raw[y * sw * 3 : (y + 1) * sw * 3]
            if apply_ao_gamma:
                src_row = bytes(ao_lut[b] for b in src_row)
            dst_off = ((dst_y + y) * atlas_w + dst_x) * 3
            atlas[dst_off : dst_off + sw * 3] = src_row

    blit(out_dir / "gi_ao.webp", 0, 0, apply_ao_gamma=True)
    blit(out_dir / "gi_living.webp", 1024, 0)
    blit(out_dir / "gi_study.webp", 1536, 0)
    blit(out_dir / "gi_kitchen.webp", 1024, 512)
    blit(out_dir / "gi_moon.webp", 1536, 512)

    atlas_ppm = Path("/tmp/gi_atlas_pack.ppm")
    with open(atlas_ppm, "wb") as f:
        f.write(f"P6\n{atlas_w} {atlas_h}\n255\n".encode("ascii"))
        f.write(atlas)
    atlas_webp = out_dir / "gi_atlas.webp"
    subprocess.run(["cwebp", "-quiet", "-q", "88", "-m", "6", str(atlas_ppm), "-o", str(atlas_webp)], check=True)
    atlas_ppm.unlink(missing_ok=True)
    for part in ("gi_living.webp", "gi_study.webp", "gi_kitchen.webp", "gi_moon.webp", "gi_ao.webp"):
        (out_dir / part).unlink(missing_ok=True)

    print(f"[Cycles] Done! Packed Level 3 mega-atlas {atlas_webp.name}: {atlas_webp.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
