import { APARTMENT } from './config.js';
import { clamp } from '../utils/math.js';
import { kelvinToHex as kelvinToUnityHex } from '../utils/color-core.js';

export { kelvinToUnityHex };

export const UNITY_SCHEMA_VERSION = '1.0.0';
const DEFAULT_WARM_HEX = kelvinToUnityHex(2700);
const zones = ['living', 'study', 'kitchen'];
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_MERGE_DEPTH = 16;
const record = (v) =>
    v !== null &&
    typeof v === 'object' &&
    [Object.prototype, null].includes(Object.getPrototypeOf(v));
const map = (o, fn) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fn(v, k)]));
const finite = (v, d) => (Number.isFinite(v) ? v : d);
const enabled = (v) => (typeof v === 'boolean' ? v : true);
const rigIntensity = (v, d) => clamp(finite(v, d), 0, 3);
const zoneIntensity = (v, d) => clamp(finite(v, d), 0, 2);
const zero = (v) => (v === 0 ? 0 : v);
const pos = (x, y, z) => ({ x: zero(x), y: zero(y), z: zero(z) });
const vector = (v) => (Array.isArray(v) ? pos(...v) : v);
const unity = (v) => {
    const { x, y, z } = vector(v);
    return pos(x, y, -z);
};
const placed = (v) => ({ position: unity(v), source: { ...vector(v) } });
const placedProp = (v) => {
    if (Array.isArray(v) || (record(v) && 'x' in v && 'y' in v && 'z' in v)) {
        return placed(v);
    }
    const { position, rotX, ...rest } = v;
    return {
        ...placed(position),
        ...rest,
        ...(Number.isFinite(rotX) ? { rotXDeg: degrees(rotX) } : {})
    };
};
function normalizeDeg(deg) {
    const mod = deg % 360;
    const wrapped = ((((mod + 180) % 360) + 360) % 360) - 180;
    return wrapped === -180 ? 180 : zero(wrapped);
}
function normalizeRad(rad) {
    const twoPi = Math.PI * 2;
    const mod = rad % twoPi;
    const wrapped = ((((mod + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
    return wrapped === -Math.PI ? Math.PI : zero(wrapped);
}
const MAX_PITCH_RAD = 1.45;
const MAX_PITCH_DEG = (MAX_PITCH_RAD * 180) / Math.PI;
const degrees = (r) => zero((-r * 180) / Math.PI);
const yawToUnityDeg = (yawRad) => normalizeDeg((normalizeRad(yawRad) * 180) / Math.PI + 90);
const unityYawDegToRad = (yawDeg) =>
    normalizeRad((normalizeDeg((yawDeg % 360) - 90) * Math.PI) / 180);
const pitchToUnityDeg = (pitchRad) =>
    zero((-clamp(pitchRad, -MAX_PITCH_RAD, MAX_PITCH_RAD) * 180) / Math.PI);
const unityPitchDegToRad = (pitchDeg) =>
    zero((-clamp(pitchDeg, -MAX_PITCH_DEG, MAX_PITCH_DEG) * Math.PI) / 180);
const FORBIDDEN_INSTITUTIONAL = [
    'up' + 'ca',
    'pca' + '.edu.co',
    'poli' + 'técnico',
    'poli' + 'tecnico'
];
const MAX_LESSON_ID_LENGTH = 64;
function sanitizeLessonId(id) {
    return typeof id === 'string' &&
        id.length <= MAX_LESSON_ID_LENGTH &&
        /^[a-z0-9_-]+$/i.test(id) &&
        !FORBIDDEN_INSTITUTIONAL.some((w) => id.toLowerCase().includes(w))
        ? id
        : 'hsv';
}
const temperature = (k) => (Number.isFinite(k) && k > 0 ? Math.round(clamp(k, 1800, 10000)) : null);
function measureJsonDepth(raw, maxDepth) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        if (inString) {
            if (escaped) {
                escaped = false;
            } else if (ch === '\\') {
                escaped = true;
            } else if (ch === '"') {
                inString = false;
            }
            continue;
        }
        if (ch === '"') {
            inString = true;
        } else if (ch === '{' || ch === '[') {
            depth += 1;
            if (depth > maxDepth) {
                throw new Error('Preset JSON exceeds maximum nesting depth');
            }
        } else if (ch === '}' || ch === ']') {
            depth = Math.max(0, depth - 1);
        }
    }
}

export function parseUnityPresetJson(
    raw,
    { maxBytes = 65536, maxDepth = 16, maxEntries = 1024 } = {}
) {
    if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
        throw new RangeError('maxBytes must be a finite positive number');
    }
    if (!Number.isFinite(maxDepth) || maxDepth < 1) {
        throw new RangeError('maxDepth must be a finite positive number');
    }
    if (!Number.isFinite(maxEntries) || maxEntries < 1) {
        throw new RangeError('maxEntries must be a finite positive number');
    }
    if (typeof raw !== 'string') {
        throw new Error('Preset JSON must be a string');
    }
    if (raw.length > maxBytes) {
        throw new Error('Preset JSON exceeds maximum byte size');
    }
    const byteLength = new TextEncoder().encode(raw).byteLength;
    if (byteLength > maxBytes) {
        throw new Error('Preset JSON exceeds maximum byte size');
    }
    const normalized = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;
    measureJsonDepth(normalized, maxDepth);
    let entries = 0;
    const parsed = JSON.parse(normalized, (key, value) => {
        if (FORBIDDEN_KEYS.has(key)) return undefined;
        entries += 1;
        if (entries > maxEntries) {
            throw new Error('Preset JSON exceeds maximum entry count');
        }
        return value;
    });
    if (!record(parsed)) {
        throw new Error('Preset JSON must decode to a plain object');
    }
    return parsed;
}

function zone(v = {}) {
    const rawEnabled = Object.hasOwn(v, 'enabled') ? v.enabled : undefined;
    const rawIntensity = Object.hasOwn(v, 'intensity') ? v.intensity : undefined;
    const rawColor = Object.hasOwn(v, 'color') ? v.color : undefined;
    const rawKelvin = Object.hasOwn(v, 'kelvin') ? v.kelvin : undefined;
    const kelvin = temperature(rawKelvin);
    const explicitColor =
        typeof rawColor === 'string' && /^#[0-9a-f]{6}$/i.test(rawColor)
            ? rawColor.toLowerCase()
            : DEFAULT_WARM_HEX;
    return {
        enabled: enabled(rawEnabled),
        intensity: zoneIntensity(rawIntensity, 1),
        color: kelvin !== null ? kelvinToUnityHex(kelvin) : explicitColor,
        kelvin
    };
}
export function importUnityPresetToApartment(payload) {
    if (!record(payload)) throw new Error('Preset must be an object');
    if (payload.schemaVersion !== UNITY_SCHEMA_VERSION)
        throw new Error('Unsupported preset schemaVersion');
    if (
        Object.hasOwn(payload, 'sceneName') &&
        payload.sceneName !== undefined &&
        payload.sceneName !== 'Apartment4A'
    ) {
        throw new Error('Unsupported preset sceneName');
    }
    const hasRig = Object.hasOwn(payload, 'rig') && payload.rig !== undefined;
    if (hasRig && !record(payload.rig)) {
        throw new Error('Preset rig must be a plain object');
    }
    const rig = hasRig ? payload.rig : {};
    if (!Object.hasOwn(payload, 'zones') || !record(payload.zones)) {
        throw new Error('Preset zones must be a plain object');
    }
    const hasCamera = Object.hasOwn(payload, 'camera') && payload.camera !== undefined;
    if (hasCamera && !record(payload.camera)) {
        throw new Error('Preset camera must be a plain object');
    }
    let camera;
    if (hasCamera) {
        const rawCam = payload.camera;
        const hasPos = Object.hasOwn(rawCam, 'position') && rawCam.position !== undefined;
        if (hasPos && !record(rawCam.position)) {
            throw new Error('Preset camera position must be a plain object');
        }
        const s = APARTMENT.spawn;
        const b = APARTMENT.bounds;
        const inset = b.wallThickness + APARTMENT.player.radius;
        const rawPos = hasPos ? rawCam.position : {};
        const unityPos = pos(
            finite(Object.hasOwn(rawPos, 'x') ? rawPos.x : undefined, s.x),
            finite(Object.hasOwn(rawPos, 'y') ? rawPos.y : undefined, APARTMENT.player.eyeHeight),
            finite(Object.hasOwn(rawPos, 'z') ? rawPos.z : undefined, -s.z || 0)
        );
        const threePos = unity(unityPos);
        const clampedPos = pos(
            clamp(threePos.x, b.minX + inset, b.maxX - inset),
            clamp(threePos.y, 0.5, b.height - 0.2),
            clamp(threePos.z, b.minZ + inset, b.maxZ - inset)
        );
        const rawYawDeg = finite(Object.hasOwn(rawCam, 'yawDeg') ? rawCam.yawDeg : undefined, 90);
        const clampedPitchDeg = clamp(
            finite(Object.hasOwn(rawCam, 'pitchDeg') ? rawCam.pitchDeg : undefined, 0),
            -MAX_PITCH_DEG,
            MAX_PITCH_DEG
        );
        camera = {
            position: clampedPos,
            yaw: zero(unityYawDegToRad(rawYawDeg)),
            pitch: zero(clamp(unityPitchDegToRad(clampedPitchDeg), -MAX_PITCH_RAD, MAX_PITCH_RAD))
        };
    }
    return {
        rigEnabled: enabled(Object.hasOwn(rig, 'enabled') ? rig.enabled : undefined),
        rigIntensity: rigIntensity(
            Object.hasOwn(rig, 'intensity') ? rig.intensity : undefined,
            1.35
        ),
        lessonId: sanitizeLessonId(
            Object.hasOwn(payload, 'lessonId') ? payload.lessonId : undefined
        ),
        zones: Object.fromEntries(
            zones.map((id) => {
                const hasZone = Object.hasOwn(payload.zones, id) && payload.zones[id] !== undefined;
                if (hasZone && !record(payload.zones[id])) {
                    throw new Error(`Preset zone "${id}" must be a plain object`);
                }
                return [id, zone(hasZone ? payload.zones[id] : {})];
            })
        ),
        ...(camera ? { camera } : {})
    };
}
export function exportApartmentToUnityPreset({
    lightingState = {},
    cameraPose = {},
    lessonId,
    metadata
} = {}) {
    const p = cameraPose.position ?? cameraPose,
        s = APARTMENT.spawn;
    const id = lessonId ?? metadata?.lessonId;
    return {
        schemaVersion: UNITY_SCHEMA_VERSION,
        sceneName: 'Apartment4A',
        lessonId: sanitizeLessonId(id),
        rig: {
            enabled: enabled(lightingState.rigEnabled),
            intensity: rigIntensity(lightingState.rigIntensity, 1.35),
            focalPoint: unity(APARTMENT.studioFocal)
        },
        zones: Object.fromEntries(
            zones.map((id) => {
                const src = lightingState.zones?.[id];
                const hasCustomColor = src && 'color' in src && src.kelvin === undefined;
                const defaults = {
                    color: id === 'study' ? '#ffc27a' : DEFAULT_WARM_HEX,
                    kelvin: hasCustomColor || id === 'study' ? null : 2700
                };
                return [id, zone({ ...defaults, ...src })];
            })
        ),
        camera: {
            position: unity(
                pos(finite(p.x, s.x), finite(p.y, APARTMENT.player.eyeHeight), finite(p.z, s.z))
            ),
            yawDeg: Number.isFinite(cameraPose.yawDeg)
                ? normalizeDeg(cameraPose.yawDeg + 90)
                : yawToUnityDeg(finite(cameraPose.yaw, 0)),
            pitchDeg: Number.isFinite(cameraPose.pitchDeg)
                ? zero(-clamp(cameraPose.pitchDeg, -MAX_PITCH_DEG, MAX_PITCH_DEG))
                : pitchToUnityDeg(finite(cameraPose.pitch, 0))
        },
        exportedAt: new Date().toISOString()
    };
}
function sanitizePatchValue(value, depth) {
    if (depth > MAX_MERGE_DEPTH) {
        throw new Error('Configuration exceeds maximum nesting depth');
    }
    if (Array.isArray(value)) {
        return value.map((item) => sanitizePatchValue(item, depth + 1));
    }
    if (record(value)) {
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            if (FORBIDDEN_KEYS.has(k)) continue;
            out[k] = sanitizePatchValue(v, depth + 1);
        }
        return out;
    }
    return value;
}
function merge(base, patch, depth = 0) {
    if (depth > MAX_MERGE_DEPTH) {
        throw new Error('Configuration exceeds maximum nesting depth');
    }
    if (Array.isArray(patch)) {
        return sanitizePatchValue(patch, depth);
    }
    if (!record(patch)) {
        return patch ?? base;
    }
    const result = record(base) ? { ...base } : {};
    for (const [k, v] of Object.entries(patch)) {
        if (FORBIDDEN_KEYS.has(k)) continue;
        const baseVal = record(base) && Object.hasOwn(base, k) ? base[k] : undefined;
        result[k] = merge(baseVal, v, depth + 1);
    }
    return result;
}
export function buildUnitySceneManifest(apartmentConfig = {}) {
    const defaults = {
        ...APARTMENT,
        viewpoints: {
            living: { x: -1.1, z: 1.6, yaw: -0.45, pitch: -0.08 },
            study: { x: -3.72, z: -2.06, yaw: -2.35, pitch: -0.1 },
            kitchen: { x: 2.35, z: -1.45, yaw: 0.05, pitch: -0.06 },
            calibration: { x: 0.15, z: 0.15, yaw: -0.35, pitch: -0.86 }
        },
        switches: {
            living: { wall: 'west', ...pos(-5.86, 1.22, 0.95), rotY: Math.PI / 2 },
            study: { wall: 'north', ...pos(-3.7, 1.22, -4.11), rotY: 0 },
            kitchen: { wall: 'east', ...pos(5.86, 1.22, 1.15), rotY: -Math.PI / 2 }
        },
        lights: {
            ...APARTMENT.lights,
            pendants: [-1.8, -1.4].map((z) => ({
                ...pos(4.35, 2.05, z),
                target: [4.35, 0.92, z],
                zone: 'kitchen'
            })),
            studySpot: {
                position: [-2.35, 2.52, -2.15],
                target: [-2.6, 1.4, -1.1],
                type: 'SpotLight',
                zone: 'study'
            },
            studyDeskSpot: {
                position: [-4.41, 0.91, -3.65],
                target: [-4.85, 0.74, -3.55],
                type: 'SpotLight',
                zone: 'study'
            },
            kitchenHoodSpot: {
                position: [5.69, 1.58, -1.05],
                target: [5.69, 0.92, -1.05],
                type: 'SpotLight',
                zone: 'kitchen'
            },
            practicals: [
                {
                    id: 'living-floor-lamp',
                    position: [-1.45, 1.45, -2.9],
                    type: 'PointLight',
                    zone: 'living'
                },
                {
                    id: 'kitchen-under-cabinet',
                    position: [5.32, 1.42, -1.4],
                    type: 'PointLight',
                    zone: 'kitchen'
                }
            ]
        },
        fixedProps: {
            tvGlow: [-5.08, 1.18, 0],
            tvScreen: { width: 1.52, height: 0.86 },
            monitor: [-5.3, 0.9, -3.5],
            officeChair: [-5.1, 0.72, -2.61],
            microwaveWindow: [5.315, 1.05, -2.35],
            coffeeTableCalibrationTrio: {
                pedestal: {
                    position: [1.05, 0.4375, -0.2],
                    size: { w: 0.24, h: 0.025, d: 0.16 }
                },
                matteSphere: {
                    position: [0.97, 0.515, -0.2],
                    radius: 0.065,
                    size: { w: 0.13, h: 0.13, d: 0.13 }
                },
                metallicCylinder: {
                    position: [1.12, 0.52, -0.2],
                    radius: 0.042,
                    height: 0.14,
                    size: { w: 0.084, h: 0.14, d: 0.084 }
                },
                grayCard: {
                    position: [1.05, 0.485, -0.14],
                    size: { w: 0.08, h: 0.07, d: 0.012 },
                    rotX: -0.25
                }
            }
        }
    };
    const c = merge(defaults, apartmentConfig),
        b = c.bounds,
        l = c.lights,
        f = c.fixedProps;
    const pose = (v) => ({
        ...placed({ y: c.player.eyeHeight, ...v }),
        yawDeg: yawToUnityDeg(v.yaw),
        pitchDeg: pitchToUnityDeg(v.pitch ?? 0)
    });
    const aimed = (v) => ({
        position: unity(v.position ?? v),
        target: unity(v.target),
        ...(v.type ? { type: v.type } : {}),
        ...(v.zone ? { zone: v.zone } : {})
    });
    return {
        schemaVersion: UNITY_SCHEMA_VERSION,
        sceneName: 'Apartment4A',
        coordinateMapping: {
            sourceSystem: 'threejs-right-handed-y-up',
            targetSystem: 'unity-left-handed-y-up',
            axisConversion: { x: 'three.x', y: 'three.y', z: '-three.z' },
            yawConversionDeg: 'normalizeDeg(threeYawRad * 180 / Math.PI + 90)'
        },
        bounds: {
            ...b,
            minZ: -b.maxZ,
            maxZ: -b.minZ,
            width: b.maxX - b.minX,
            depth: b.maxZ - b.minZ
        },
        player: { ...c.player },
        spawn: {
            ...unity({ y: c.player.eyeHeight, ...c.spawn }),
            yawDeg: yawToUnityDeg(c.spawn.yaw)
        },
        studioFocal: { ...unity(c.studioFocal), source: c.studioFocal },
        viewpoints: map({ spawn: { pitch: 0, ...c.spawn }, ...c.viewpoints }, pose),
        switches: map(c.switches, (v) => ({
            ...placed(v),
            wall: v.wall,
            rotYDeg: degrees(v.rotY)
        })),
        walls: map(c.walls, (ranges, side) =>
            ranges.map(([a, b]) => (['west', 'east'].includes(side) ? [-b, -a] : [a, b]))
        ),
        windows: map(c.windows, (v) => ({ ...v, z: -b.minZ })),
        doors: map(c.doors, (v) =>
            ['west', 'east'].includes(v.wall) ? { ...v, from: -v.to, to: -v.from } : { ...v }
        ),
        furniture: map(c.furniture, (v) => {
            const { minX, maxX, minZ, maxZ } = v.box,
                h = v.height ?? 0.012;
            return {
                center: pos((minX + maxX) / 2, h / 2, -(minZ + maxZ) / 2 || 0),
                size: { w: maxX - minX, h, d: maxZ - minZ },
                bounds: { minX, maxX, minZ: -maxZ, maxZ: -minZ },
                collider: v.collider !== false
            };
        }),
        lights: {
            cans: l.cans.map((v) => ({
                position: unity({ y: b.height - 0.08, ...v }),
                zone: v.zone
            })),
            moon: aimed(l.moon),
            pendants: l.pendants.map(aimed),
            studySpot: aimed(l.studySpot),
            studyDeskSpot: aimed(l.studyDeskSpot),
            kitchenHoodSpot: aimed(l.kitchenHoodSpot),
            practicals: l.practicals.map((v) => ({ ...v, position: unity(v.position) }))
        },
        fixedProps: {
            tvGlow: placed(f.tvGlow),
            tvScreen: f.tvScreen,
            monitor: { ...placed(f.monitor), facing: '-Z' },
            officeChair: { ...placed(f.officeChair), back: '-Z' },
            microwaveWindow: { ...placed(f.microwaveWindow), face: '-X' },
            coffeeTableCalibrationTrio: map(f.coffeeTableCalibrationTrio, placedProp)
        }
    };
}
