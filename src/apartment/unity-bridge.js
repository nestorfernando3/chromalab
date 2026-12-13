import { APARTMENT } from './config.js';

export const UNITY_SCHEMA_VERSION = '1.0.0';
const zones = ['living', 'study', 'kitchen'];
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_MERGE_DEPTH = 16;
const record = (v) =>
    v !== null &&
    typeof v === 'object' &&
    [Object.prototype, null].includes(Object.getPrototypeOf(v));
const map = (o, fn) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fn(v, k)]));
const finite = (v, d) => (Number.isFinite(v) ? v : d);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const enabled = (v) => (typeof v === 'boolean' ? v : true);
const rigIntensity = (v, d) => clamp(finite(v, d), 0, 3);
const zoneIntensity = (v, d) => clamp(finite(v, d), 0, 2);
const pos = (x, y, z) => ({ x, y, z });
const vector = (v) => (Array.isArray(v) ? pos(...v) : v);
const unity = (v) => {
    const { x, y, z } = vector(v);
    return pos(x, y, -z || 0);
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
    const wrapped = ((((deg + 180) % 360) + 360) % 360) - 180;
    return wrapped === -180 ? 180 : wrapped || 0;
}
function normalizeRad(rad) {
    const twoPi = Math.PI * 2;
    const wrapped = ((((rad + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
    return wrapped === -Math.PI ? Math.PI : wrapped || 0;
}
const degrees = (r) => (-r * 180) / Math.PI || 0;
const yawToUnityDeg = (yawRad) => normalizeDeg((yawRad * 180) / Math.PI + 90);
const unityYawDegToRad = (yawDeg) => normalizeRad(((yawDeg - 90) * Math.PI) / 180);
const pitchToUnityDeg = (pitchRad) => (-pitchRad * 180) / Math.PI || 0;
const unityPitchDegToRad = (pitchDeg) => (-pitchDeg * Math.PI) / 180 || 0;
const FORBIDDEN_INSTITUTIONAL = [
    'up' + 'ca',
    'pca' + '.edu.co',
    'poli' + 'técnico',
    'poli' + 'tecnico'
];
function sanitizeLessonId(id) {
    return typeof id === 'string' &&
        /^[a-z0-9_-]+$/i.test(id) &&
        !FORBIDDEN_INSTITUTIONAL.some((w) => id.toLowerCase().includes(w))
        ? id
        : 'hsv';
}
const temperature = (k) => (Number.isFinite(k) ? Math.round(clamp(k, 1800, 10000)) : null);
const anchors = [
    [1800, [255, 158, 66]],
    [2700, [255, 201, 138]],
    [4000, [255, 241, 224]],
    [6500, [201, 224, 255]],
    [10000, [166, 200, 255]]
];
export function kelvinToUnityHex(kelvin) {
    const num = Number(kelvin);
    const k = clamp(Number.isFinite(num) ? num : 4000, 1800, 10000);
    const i = Math.max(
        1,
        anchors.findIndex(([t]) => t >= k)
    );
    const [a, c] = anchors[i - 1],
        [b, d] = anchors[i];
    return (
        '#' +
        c
            .map((n, j) =>
                Math.round(n + ((d[j] - n) * (k - a)) / (b - a))
                    .toString(16)
                    .padStart(2, '0')
            )
            .join('')
    );
}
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

export function parseUnityPresetJson(raw, { maxBytes = 65536, maxDepth = 16 } = {}) {
    if (typeof raw !== 'string') {
        throw new Error('Preset JSON must be a string');
    }
    const byteLength = new TextEncoder().encode(raw).byteLength;
    if (byteLength > maxBytes) {
        throw new Error('Preset JSON exceeds maximum byte size');
    }
    measureJsonDepth(raw, maxDepth);
    const parsed = JSON.parse(raw, (key, value) => (FORBIDDEN_KEYS.has(key) ? undefined : value));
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
            : '#ffc98a';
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
        const rawPos = hasPos ? rawCam.position : {};
        const unityPos = pos(
            finite(Object.hasOwn(rawPos, 'x') ? rawPos.x : undefined, s.x),
            finite(Object.hasOwn(rawPos, 'y') ? rawPos.y : undefined, APARTMENT.player.eyeHeight),
            finite(Object.hasOwn(rawPos, 'z') ? rawPos.z : undefined, -s.z || 0)
        );
        camera = {
            position: unity(unityPos),
            yaw: unityYawDegToRad(
                finite(Object.hasOwn(rawCam, 'yawDeg') ? rawCam.yawDeg : undefined, 90)
            ),
            pitch: unityPitchDegToRad(
                finite(Object.hasOwn(rawCam, 'pitchDeg') ? rawCam.pitchDeg : undefined, 0)
            )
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
                    color: id === 'study' ? '#ffc27a' : '#ffc98a',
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
                ? -cameraPose.pitchDeg || 0
                : pitchToUnityDeg(finite(cameraPose.pitch, 0))
        },
        exportedAt: new Date().toISOString()
    };
}
function merge(base, patch, depth = 0) {
    if (depth > MAX_MERGE_DEPTH) {
        throw new Error('Configuration exceeds maximum nesting depth');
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
            study: { x: -3.6, z: -2, yaw: -2.35, pitch: -0.1 },
            kitchen: { x: 2.35, z: -1.45, yaw: 0.05, pitch: -0.06 }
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
