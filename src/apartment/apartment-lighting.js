import { Color, Vector3 } from 'three';
import { LightingSystem } from '../lighting.js';
import { getPreset, getPresetNames } from '../presets.js';
import { getHarmonyColors } from '../utils/color.js';
import { APARTMENT } from './config.js';
import { clamp } from './walk.js';

export const ZONE_IDS = ['living', 'study', 'kitchen'];

export const WARMTH_PRESETS = {
    warm: '#ffc98a',
    neutral: '#fff1e0',
    cool: '#c9e0ff'
};

const KELVIN_STOPS = [
    [1800, [255, 158, 66]],
    [2700, [255, 201, 138]], // WARMTH_PRESETS.warm (#ffc98a)
    [4000, [255, 241, 224]], // WARMTH_PRESETS.neutral (#fff1e0)
    [6500, [201, 224, 255]], // WARMTH_PRESETS.cool (#c9e0ff)
    [10000, [166, 200, 255]]
];

export function kelvinToHex(kelvin) {
    const num = Number(kelvin);
    const k = clamp(Number.isFinite(num) ? num : 4000, 1800, 10000);

    for (let i = 0; i < KELVIN_STOPS.length - 1; i++) {
        const [k0, c0] = KELVIN_STOPS[i];
        const [k1, c1] = KELVIN_STOPS[i + 1];
        if (k <= k1) {
            const t = (k - k0) / (k1 - k0);
            const r = Math.round(c0[0] + (c1[0] - c0[0]) * t);
            const g = Math.round(c0[1] + (c1[1] - c0[1]) * t);
            const b = Math.round(c0[2] + (c1[2] - c0[2]) * t);
            return (
                '#' +
                [r, g, b].map((ch) => clamp(ch, 0, 255).toString(16).padStart(2, '0')).join('')
            );
        }
    }
    return '#a6c8ff';
}

export const MOOD_PRESETS = {
    cozy_2700k: {
        id: 'cozy_2700k',
        rigEnabled: true,
        rigIntensity: 0.9,
        zones: {
            living: { enabled: true, intensity: 1.05, kelvin: 2700, color: kelvinToHex(2700) },
            study: { enabled: true, intensity: 0.75, kelvin: 2700, color: kelvinToHex(2700) },
            kitchen: { enabled: true, intensity: 0.8, kelvin: 2700, color: kelvinToHex(2700) }
        }
    },
    gallery_4000k: {
        id: 'gallery_4000k',
        rigEnabled: true,
        rigIntensity: 1.35,
        zones: {
            living: { enabled: true, intensity: 1.0, kelvin: 4000, color: kelvinToHex(4000) },
            study: { enabled: true, intensity: 1.15, kelvin: 4000, color: kelvinToHex(4000) },
            kitchen: { enabled: true, intensity: 1.1, kelvin: 4000, color: kelvinToHex(4000) }
        }
    },
    daylight_6500k: {
        id: 'daylight_6500k',
        rigEnabled: true,
        rigIntensity: 1.45,
        zones: {
            living: { enabled: true, intensity: 1.1, kelvin: 6500, color: kelvinToHex(6500) },
            study: { enabled: true, intensity: 1.25, kelvin: 6500, color: kelvinToHex(6500) },
            kitchen: { enabled: true, intensity: 1.2, kelvin: 6500, color: kelvinToHex(6500) }
        }
    },
    warm_cool_split: {
        id: 'warm_cool_split',
        rigEnabled: true,
        rigIntensity: 1.35,
        zones: {
            living: { enabled: true, intensity: 1.25, kelvin: 2700, color: kelvinToHex(2700) },
            study: { enabled: true, intensity: 0.95, kelvin: 4000, color: kelvinToHex(4000) },
            kitchen: { enabled: true, intensity: 1.25, kelvin: 6500, color: kelvinToHex(6500) }
        }
    }
};

function resolveZoneRenderColor(state, fallback = null) {
    if (state && state.kelvin !== null && state.kelvin !== undefined) {
        const num = Number(state.kelvin);
        if (Number.isFinite(num) && num > 0) {
            return kelvinToHex(num);
        }
    }
    return state?.color || fallback;
}

function easeOutCubic(t) {
    const c = clamp(t, 0, 1);
    return 1 - Math.pow(1 - c, 3);
}

function makeColor(value) {
    if (value instanceof Color) return value.clone();
    if (value && typeof value.clone === 'function') return value.clone();
    return new Color(value || '#ffffff');
}

function copyOrLerpColor(target, fromColor, toColor, alpha) {
    if (!target) return;
    if (typeof target.copy === 'function' && typeof target.lerp === 'function') {
        target.copy(fromColor).lerp(toColor, alpha);
    } else {
        target.r = fromColor.r + (toColor.r - fromColor.r) * alpha;
        target.g = fromColor.g + (toColor.g - fromColor.g) * alpha;
        target.b = fromColor.b + (toColor.b - fromColor.b) * alpha;
    }
}

/**
 * Adapts a studio preset (centered near 0, 1.6, 0) into Apartment 4A's living room focal volume,
 * strictly clamping light positions inside APARTMENT.bounds and y <= maxRigY (2.45m < 2.7m ceiling).
 */
export function adaptPresetForApartment(preset, options = {}) {
    if (!preset) return { lights: [] };
    const bounds = options.bounds || APARTMENT.bounds;
    const target = options.target || APARTMENT.studioFocal || { x: 1.5, y: 0.9, z: 0.2 };
    const maxRigY = Math.min(options.maxRigY ?? 2.45, bounds.height - 0.15);
    const minRigY = options.minRigY ?? 0.85;
    const margin = options.margin ?? 0.75;
    const rigEnabled = options.rigEnabled !== false;
    const rigIntensity = typeof options.rigIntensity === 'number' ? options.rigIntensity : 1.35;

    const minX = bounds.minX + margin;
    const maxX = bounds.maxX - margin;
    const minZ = bounds.minZ + margin;
    const maxZ = bounds.maxZ - margin;

    const lights = (preset.lights || []).map((cfg) => {
        const pos = cfg.position || { x: 0, y: 2.2, z: 1.5 };
        const x = clamp(target.x + (Number(pos.x) || 0) * 0.85, minX, maxX);
        const y = clamp((Number(pos.y) || 2.2) * 0.74, minRigY, maxRigY);
        const z = clamp(target.z + (Number(pos.z) || 0) * 0.85, minZ, maxZ);
        const baseIntensity = typeof cfg.intensity === 'number' ? cfg.intensity : 1;

        return {
            ...cfg,
            position: { x, y, z },
            intensity: rigEnabled ? baseIntensity * rigIntensity : 0,
            enabled: rigEnabled && cfg.enabled !== false
        };
    });

    return {
        ...preset,
        lights
    };
}

function getZoneLessonColors(preset) {
    const presetLights = preset?.lights || [];
    const harmony =
        typeof preset?.baseHue === 'number'
            ? getHarmonyColors(
                  preset.baseHue,
                  preset.harmonyType || 'complementary',
                  Math.max(0.25, preset.saturation ?? 0.65),
                  clamp(preset.lightness ?? 0.62, 0.45, 0.78)
              )
            : [];

    return {
        living: presetLights[0]?.color || harmony[0] || '#ffc98a',
        study: presetLights[1]?.color || harmony[1] || presetLights[0]?.color || '#ffc27a',
        kitchen:
            presetLights[2]?.color ||
            harmony[2] ||
            harmony[1] ||
            presetLights[0]?.color ||
            '#ffc98a'
    };
}

/**
 * Pure on-demand render scheduler.
 * Keeps rAF completely stopped when idle, waking immediately on input, transitions, or resize.
 */
export function createRenderScheduler({
    requestFrame = (cb) => requestAnimationFrame(cb),
    cancelFrame = (id) => cancelAnimationFrame(id),
    onFrame,
    onStateChange = null
} = {}) {
    let rafId = null;
    let active = false;
    let disposed = false;

    const setActive = (next) => {
        if (active !== next) {
            active = next;
            if (onStateChange) onStateChange(active);
        }
    };

    const tick = (now) => {
        rafId = null;
        if (disposed) return;

        const keepGoing = Boolean(onFrame ? onFrame(now) : false);
        if (keepGoing && !disposed) {
            rafId = requestFrame(tick);
        } else {
            setActive(false);
        }
    };

    return {
        requestRender() {
            if (disposed) return;
            setActive(true);
            if (rafId === null) {
                rafId = requestFrame(tick);
            }
        },
        pause() {
            if (rafId !== null) {
                cancelFrame(rafId);
                rafId = null;
            }
            setActive(false);
        },
        get isScheduled() {
            return rafId !== null;
        },
        get isActive() {
            return active;
        },
        dispose() {
            disposed = true;
            if (rafId !== null) {
                cancelFrame(rafId);
                rafId = null;
            }
            setActive(false);
        }
    };
}

/**
 * Coordinates Apartment 4A practical lighting zones (living, study, kitchen)
 * with ChromaLab's 8 studio presets via LightingSystem.
 */
export class ApartmentLightingController {
    constructor({
        scene = null,
        camera = null,
        renderer = null,
        zones = {},
        lightingSystem = null,
        studioTarget = APARTMENT.studioFocal || { x: 1.5, y: 0.9, z: 0.2 },
        maxRigY = 2.45,
        defaultDurationMs = 500,
        rigIntensity = 1.35,
        rigEnabled = true,
        syncZonesWithLesson = true,
        onChange = null
    } = {}) {
        this.scene = scene;
        this.camera = camera;
        this.renderer = renderer;
        this.studioTarget = new Vector3(studioTarget.x, studioTarget.y, studioTarget.z);
        this.maxRigY = maxRigY;
        this.defaultDurationMs = defaultDurationMs;
        this.onChange = onChange;

        this.lightingSystem =
            lightingSystem ||
            (scene
                ? new LightingSystem(scene, camera, renderer, {
                      target: this.studioTarget,
                      enableDrag: false,
                      showHelpers: false,
                      shadowSize: 1024
                  })
                : null);

        this.zones = zones || {};
        this.zoneState = {};
        for (const zoneId of ZONE_IDS) {
            const firstPractical = this.zones[zoneId]?.lights?.[0];
            this.zoneState[zoneId] = {
                enabled: true,
                intensity: 1,
                color: firstPractical?.baseColor || '#ffc98a',
                kelvin: null,
                customColor: false
            };
        }

        this.lessonId = getPresetNames()[0] || 'hsv';
        this.currentPreset = getPreset(this.lessonId);
        this.rigEnabled = rigEnabled;
        this.rigIntensity = rigIntensity;
        this.syncZonesWithLesson = syncZonesWithLesson;
        this._zoneTransitions = [];
        this._transitionsPaused = false;
    }

    get isTransitioning() {
        if (this._transitionsPaused) return false;
        return this._zoneTransitions.length > 0 || Boolean(this.lightingSystem?.isTransitioning);
    }

    pauseTransitions() {
        this._transitionsPaused = true;
    }

    resumeTransitions() {
        if (!this._transitionsPaused) return false;
        this._transitionsPaused = false;
        return this.isTransitioning;
    }

    _notify() {
        if (this.onChange) this.onChange();
    }

    _resolvePreset(lessonIdOrPreset) {
        if (lessonIdOrPreset && typeof lessonIdOrPreset === 'object') {
            return lessonIdOrPreset;
        }
        return getPreset(lessonIdOrPreset || this.lessonId);
    }

    _buildZoneTargets(zoneId, { useBaseColors = false } = {}) {
        if (!Object.hasOwn(this.zones, zoneId) || !Object.hasOwn(this.zoneState, zoneId)) {
            return [];
        }
        const zone = this.zones[zoneId];
        const state = this.zoneState[zoneId];
        if (!zone || !state) return [];

        const targets = [];
        const scale = state.enabled ? state.intensity : 0;
        const resolvedStateColor = resolveZoneRenderColor(state, null);

        for (const entry of zone.lights || []) {
            if (!entry?.light) continue;
            const targetColor =
                useBaseColors || entry.role === 'accent'
                    ? entry.baseColor || '#ffffff'
                    : resolvedStateColor || entry.baseColor || '#ffc98a';

            targets.push({
                kind: 'light',
                target: entry.light,
                toColor: makeColor(targetColor),
                toIntensity: (entry.baseIntensity ?? 1) * scale,
                hideWhenZero: !state.enabled
            });
        }

        for (const entry of zone.emissives || []) {
            const mat = entry?.material;
            if (!mat) continue;
            const keepOriginalTint =
                entry.id === 'living-tv-screen' || entry.id === 'study-monitor-screen';
            const targetColor =
                useBaseColors || keepOriginalTint
                    ? entry.baseColor || '#ffffff'
                    : resolvedStateColor || entry.baseColor || '#ffc98a';

            targets.push({
                kind: 'emissive',
                target: mat,
                toColor: makeColor(targetColor),
                toIntensity: (entry.baseIntensity ?? 1) * scale
            });
        }

        return targets;
    }

    _applyTargetsImmediate(targets) {
        for (const item of targets) {
            if (item.kind === 'light') {
                const light = item.target;
                if (light.color && typeof light.color.copy === 'function') {
                    light.color.copy(item.toColor);
                } else if (light.color) {
                    copyOrLerpColor(light.color, item.toColor, item.toColor, 1);
                }
                light.intensity = item.toIntensity;
                light.visible = !item.hideWhenZero && item.toIntensity > 0;
            } else if (item.kind === 'emissive') {
                const mat = item.target;
                if (mat.emissive && typeof mat.emissive.copy === 'function') {
                    mat.emissive.copy(item.toColor);
                } else if (mat.emissive) {
                    copyOrLerpColor(mat.emissive, item.toColor, item.toColor, 1);
                }
                mat.emissiveIntensity = item.toIntensity;
            }
        }
    }

    _enqueueZoneTransition(zoneId, durationMs, options = {}) {
        const targets = this._buildZoneTargets(zoneId, options);
        if (targets.length === 0) return;

        // Replace any in-flight transition for the same zone
        this._zoneTransitions = this._zoneTransitions.filter((tr) => tr.zoneId !== zoneId);

        if (!(durationMs > 0)) {
            this._applyTargetsImmediate(targets);
            this._notify();
            return;
        }

        const entries = targets.map((item) => {
            if (item.kind === 'light') {
                const light = item.target;
                // Keep light visible while fading out so intensity interpolates smoothly to 0
                light.visible = true;
                return {
                    ...item,
                    fromColor: makeColor(light.color),
                    fromIntensity: Number(light.intensity) || 0
                };
            }
            const mat = item.target;
            return {
                ...item,
                fromColor: makeColor(mat.emissive),
                fromIntensity: Number(mat.emissiveIntensity) || 0
            };
        });

        this._zoneTransitions.push({
            zoneId,
            elapsedMs: 0,
            durationMs,
            entries
        });
        this._notify();
    }

    setLesson(lessonIdOrPreset, { durationMs = this.defaultDurationMs } = {}) {
        const preset = this._resolvePreset(lessonIdOrPreset);
        this.currentPreset = preset;
        this.lessonId = preset.id || this.lessonId;

        const adapted = adaptPresetForApartment(preset, {
            target: this.studioTarget,
            maxRigY: this.maxRigY,
            rigEnabled: this.rigEnabled,
            rigIntensity: this.rigIntensity
        });

        if (this.lightingSystem) {
            if (durationMs > 0 && this.lightingSystem.lights.length > 0) {
                this.lightingSystem.transitionToPreset(adapted, durationMs);
            } else {
                this.lightingSystem.loadPreset(adapted);
            }
        }

        if (this.syncZonesWithLesson) {
            const zoneColors = getZoneLessonColors(preset);
            for (const zoneId of ZONE_IDS) {
                if (!this.zoneState[zoneId]) continue;
                this.zoneState[zoneId].color = zoneColors[zoneId];
                this.zoneState[zoneId].kelvin = null;
                this.zoneState[zoneId].customColor = false;
                this._enqueueZoneTransition(zoneId, durationMs);
            }
        }

        this._notify();
        return adapted;
    }

    setZoneEnabled(zoneId, enabled, options = {}) {
        if (!Object.hasOwn(this.zoneState, zoneId)) return false;
        const { durationMs = 350 } = options && typeof options === 'object' ? options : {};
        this.zoneState[zoneId].enabled = Boolean(enabled);
        this._enqueueZoneTransition(zoneId, durationMs);
        return true;
    }

    toggleZone(zoneId, options = {}) {
        if (!Object.hasOwn(this.zoneState, zoneId)) return false;
        return this.setZoneEnabled(zoneId, !this.zoneState[zoneId].enabled, options);
    }

    setZoneIntensity(zoneId, intensityScale, options = {}) {
        if (!Object.hasOwn(this.zoneState, zoneId)) return false;
        const { durationMs = 0 } = options && typeof options === 'object' ? options : {};
        this.zoneState[zoneId].intensity = clamp(Number(intensityScale) || 0, 0, 2);
        this._enqueueZoneTransition(zoneId, durationMs);
        return true;
    }

    setZoneColor(zoneId, hexColor, options = {}) {
        if (!Object.hasOwn(this.zoneState, zoneId)) return false;
        if (typeof hexColor !== 'string') return false;
        const trimmed = hexColor.trim();
        if (!/^#[0-9a-f]{6}$/i.test(trimmed)) return false;

        const { durationMs = 200, _kelvin = null } =
            options && typeof options === 'object' ? options : {};
        const state = this.zoneState[zoneId];
        state.color = trimmed.toLowerCase();
        state.kelvin = Number.isFinite(_kelvin) ? _kelvin : null;
        state.customColor = true;
        this._enqueueZoneTransition(zoneId, durationMs);
        return true;
    }

    setZoneTemperature(zoneId, kelvin, options = {}) {
        if (!Object.hasOwn(this.zoneState, zoneId)) return false;
        const num = Number(kelvin);
        const clampedK = Math.round(clamp(Number.isFinite(num) ? num : 4000, 1800, 10000));
        const hex = kelvinToHex(clampedK);
        const safeOptions = options && typeof options === 'object' ? options : {};
        return this.setZoneColor(zoneId, hex, { ...safeOptions, _kelvin: clampedK });
    }

    applyMoodPreset(moodId, options = {}) {
        if (typeof moodId !== 'string' || !Object.hasOwn(MOOD_PRESETS, moodId)) return false;
        const mood = MOOD_PRESETS[moodId];
        const { durationMs = this.defaultDurationMs } =
            options && typeof options === 'object' ? options : {};

        this.syncZonesWithLesson = false;
        this.rigEnabled = Boolean(mood.rigEnabled);
        this.rigIntensity = clamp(Number(mood.rigIntensity) || 0, 0, 3);

        const adapted = adaptPresetForApartment(this.currentPreset, {
            target: this.studioTarget,
            maxRigY: this.maxRigY,
            rigEnabled: this.rigEnabled,
            rigIntensity: this.rigIntensity
        });

        if (this.lightingSystem) {
            if (durationMs > 0 && this.lightingSystem.lights.length > 0) {
                this.lightingSystem.transitionToPreset(adapted, durationMs);
            } else {
                this.lightingSystem.loadPreset(adapted);
            }
        }

        for (const zoneId of ZONE_IDS) {
            const state = this.zoneState[zoneId];
            const zoneMood = mood.zones?.[zoneId];
            if (!state || !zoneMood) continue;
            state.enabled = Boolean(zoneMood.enabled);
            state.intensity = clamp(Number(zoneMood.intensity) || 0, 0, 2);
            state.kelvin = Number.isFinite(zoneMood.kelvin) ? Math.round(zoneMood.kelvin) : null;
            state.color =
                state.kelvin !== null ? kelvinToHex(state.kelvin) : zoneMood.color || state.color;
            state.customColor = false;
            this._enqueueZoneTransition(zoneId, durationMs);
        }

        this._notify();
        return true;
    }

    applyState(snapshot, options = {}) {
        if (!snapshot || typeof snapshot !== 'object') return false;
        const { durationMs = 0 } = options && typeof options === 'object' ? options : {};

        const prevLessonId = this.lessonId;
        if (typeof snapshot.lessonId === 'string' && snapshot.lessonId.trim().length > 0) {
            const resolved = this._resolvePreset(snapshot.lessonId);
            if (resolved) {
                this.currentPreset = resolved;
                this.lessonId = resolved.id || snapshot.lessonId;
            }
        }

        if (typeof snapshot.syncZonesWithLesson === 'boolean') {
            this.syncZonesWithLesson = snapshot.syncZonesWithLesson;
        } else {
            this.syncZonesWithLesson = false;
        }

        const nextRigEnabled =
            typeof snapshot.rigEnabled === 'boolean'
                ? snapshot.rigEnabled
                : typeof snapshot.rig?.enabled === 'boolean'
                  ? snapshot.rig.enabled
                  : this.rigEnabled;
        const rawRigIntensity =
            snapshot.rigIntensity !== undefined ? snapshot.rigIntensity : snapshot.rig?.intensity;
        const nextRigIntensity = Number.isFinite(Number(rawRigIntensity))
            ? clamp(Number(rawRigIntensity), 0, 3)
            : this.rigIntensity;

        this.rigEnabled = Boolean(nextRigEnabled);
        this.rigIntensity = nextRigIntensity;

        if (this.lightingSystem) {
            const lessonChanged = this.lessonId !== prevLessonId;
            if (durationMs > 0 && this.lightingSystem.lights.length > 0) {
                const adapted = adaptPresetForApartment(this.currentPreset, {
                    target: this.studioTarget,
                    maxRigY: this.maxRigY,
                    rigEnabled: this.rigEnabled,
                    rigIntensity: this.rigIntensity
                });
                this.lightingSystem.transitionToPreset(adapted, durationMs);
            } else if (!lessonChanged && this._canUpdateRigInPlace()) {
                this._applyRigIntensityInPlace();
            } else {
                const adapted = adaptPresetForApartment(this.currentPreset, {
                    target: this.studioTarget,
                    maxRigY: this.maxRigY,
                    rigEnabled: this.rigEnabled,
                    rigIntensity: this.rigIntensity
                });
                this.lightingSystem.loadPreset(adapted);
            }
        }

        const incomingZones =
            snapshot.zones && typeof snapshot.zones === 'object' ? snapshot.zones : null;
        if (incomingZones) {
            for (const zoneId of ZONE_IDS) {
                if (!Object.hasOwn(incomingZones, zoneId)) continue;
                const state = this.zoneState[zoneId];
                const z = incomingZones[zoneId];
                if (!state || !z || typeof z !== 'object') continue;

                if (typeof z.enabled === 'boolean') {
                    state.enabled = z.enabled;
                }
                if (z.intensity !== undefined && Number.isFinite(Number(z.intensity))) {
                    state.intensity = clamp(Number(z.intensity), 0, 2);
                }

                // Kelvin takes precedence over hex color (matching Unity ApartmentZoneController.Tint)
                if (
                    z.kelvin !== null &&
                    z.kelvin !== undefined &&
                    Number.isFinite(Number(z.kelvin)) &&
                    Number(z.kelvin) > 0
                ) {
                    const clampedK = Math.round(clamp(Number(z.kelvin), 1800, 10000));
                    state.kelvin = clampedK;
                    state.color = kelvinToHex(clampedK);
                    state.customColor = false;
                } else {
                    state.kelvin = null;
                    if (typeof z.color === 'string' && /^#[0-9a-f]{6}$/i.test(z.color.trim())) {
                        state.color = z.color.trim().toLowerCase();
                        state.customColor = true;
                    }
                }

                this._enqueueZoneTransition(zoneId, durationMs);
            }
        }

        this._notify();
        return true;
    }

    _resolvePresetLightKey(cfg) {
        if (!cfg) return '';
        return (
            cfg.id || (typeof cfg.name === 'string' ? cfg.name : cfg.name?.es || cfg.name?.en || '')
        );
    }

    _canUpdateRigInPlace() {
        if (!this.lightingSystem || !this.currentPreset?.lights?.length) return false;
        const presetLights = this.currentPreset.lights;
        const activeLights = this.lightingSystem.lights;
        if (!Array.isArray(activeLights) || activeLights.length !== presetLights.length) {
            return false;
        }
        for (let i = 0; i < presetLights.length; i++) {
            const key = this._resolvePresetLightKey(presetLights[i]);
            if (!key || !this.lightingSystem.getLight(key)) return false;
        }
        return true;
    }

    _applyRigIntensityInPlace() {
        const presetLights = this.currentPreset.lights;
        const rigEnabled = this.rigEnabled;
        const rigIntensity = this.rigIntensity;

        for (let i = 0; i < presetLights.length; i++) {
            const cfg = presetLights[i];
            const key = this._resolvePresetLightKey(cfg);
            const light = this.lightingSystem.getLight(key);
            if (!light) continue;

            const baseIntensity = typeof cfg.intensity === 'number' ? cfg.intensity : 1;
            const enabled = rigEnabled && cfg.enabled !== false;
            const nextIntensity = rigEnabled ? baseIntensity * rigIntensity : 0;

            light.intensity = nextIntensity;
            light.visible = enabled;

            if (light.userData) {
                light.userData.enabled = enabled;
                if (light.userData.config) {
                    light.userData.config.intensity = nextIntensity;
                    light.userData.config.enabled = enabled;
                }
            }

            const helperData = this.lightingSystem.helperMap?.get(key);
            if (helperData) {
                const show = Boolean(this.lightingSystem.showHelpers && enabled);
                if (helperData.group) helperData.group.visible = show;
                if (helperData.line) helperData.line.visible = show;
            }
        }

        if (this.lightingSystem._transitionState?.entries) {
            for (const entry of this.lightingSystem._transitionState.entries) {
                if (entry?.light) {
                    entry.fromIntensity = entry.light.intensity;
                    entry.toIntensity = entry.light.intensity;
                }
            }
        }
    }

    setRigEnabled(enabled, { durationMs = 350 } = {}) {
        this.rigEnabled = Boolean(enabled);

        if (this.lightingSystem) {
            if (durationMs > 0 && this.lightingSystem.lights.length > 0) {
                const adapted = adaptPresetForApartment(this.currentPreset, {
                    target: this.studioTarget,
                    maxRigY: this.maxRigY,
                    rigEnabled: this.rigEnabled,
                    rigIntensity: this.rigIntensity
                });
                this.lightingSystem.transitionToPreset(adapted, durationMs);
            } else if (this._canUpdateRigInPlace()) {
                this._applyRigIntensityInPlace();
            } else {
                const adapted = adaptPresetForApartment(this.currentPreset, {
                    target: this.studioTarget,
                    maxRigY: this.maxRigY,
                    rigEnabled: this.rigEnabled,
                    rigIntensity: this.rigIntensity
                });
                this.lightingSystem.loadPreset(adapted);
            }
        }
        this._notify();
    }

    setRigIntensity(intensityScale, { durationMs = 0 } = {}) {
        this.rigIntensity = clamp(Number(intensityScale) || 0, 0, 3);
        if (this.lightingSystem) {
            if (durationMs > 0 && this.lightingSystem.lights.length > 0) {
                const adapted = adaptPresetForApartment(this.currentPreset, {
                    target: this.studioTarget,
                    maxRigY: this.maxRigY,
                    rigEnabled: this.rigEnabled,
                    rigIntensity: this.rigIntensity
                });
                this.lightingSystem.transitionToPreset(adapted, durationMs);
            } else if (this._canUpdateRigInPlace()) {
                this._applyRigIntensityInPlace();
            } else {
                const adapted = adaptPresetForApartment(this.currentPreset, {
                    target: this.studioTarget,
                    maxRigY: this.maxRigY,
                    rigEnabled: this.rigEnabled,
                    rigIntensity: this.rigIntensity
                });
                this.lightingSystem.loadPreset(adapted);
            }
        }
        this._notify();
    }

    setSyncZonesWithLesson(sync, { durationMs = 450 } = {}) {
        this.syncZonesWithLesson = Boolean(sync);
        if (this.syncZonesWithLesson) {
            const zoneColors = getZoneLessonColors(this.currentPreset);
            for (const zoneId of ZONE_IDS) {
                this.zoneState[zoneId].color = zoneColors[zoneId];
                this.zoneState[zoneId].kelvin = null;
                this.zoneState[zoneId].customColor = false;
                this._enqueueZoneTransition(zoneId, durationMs);
            }
        } else {
            this.resetWarmLighting({ durationMs });
        }
    }

    resetWarmLighting({ durationMs = 450 } = {}) {
        this.syncZonesWithLesson = false;
        for (const zoneId of ZONE_IDS) {
            const firstPractical = this.zones[zoneId]?.lights?.[0];
            this.zoneState[zoneId].color = firstPractical?.baseColor || '#ffc98a';
            this.zoneState[zoneId].kelvin = 2700;
            this.zoneState[zoneId].customColor = false;
            this._enqueueZoneTransition(zoneId, durationMs, { useBaseColors: true });
        }
    }

    update(dt) {
        if (this._transitionsPaused) return false;
        const safeDt = Math.max(Number(dt) || 0, 0);

        if (this.lightingSystem?.isTransitioning) {
            this.lightingSystem.updateTransition(safeDt);
        }

        if (this._zoneTransitions.length > 0) {
            const remaining = [];
            for (const tr of this._zoneTransitions) {
                tr.elapsedMs += safeDt * 1000;
                const rawT = Math.min(1, tr.elapsedMs / tr.durationMs);
                const eased = easeOutCubic(rawT);

                for (const entry of tr.entries) {
                    const nextIntensity =
                        entry.fromIntensity + (entry.toIntensity - entry.fromIntensity) * eased;

                    if (entry.kind === 'light') {
                        copyOrLerpColor(entry.target.color, entry.fromColor, entry.toColor, eased);
                        entry.target.intensity = nextIntensity;
                        if (rawT >= 1 && entry.hideWhenZero && entry.toIntensity <= 0) {
                            entry.target.visible = false;
                        }
                    } else if (entry.kind === 'emissive') {
                        copyOrLerpColor(
                            entry.target.emissive,
                            entry.fromColor,
                            entry.toColor,
                            eased
                        );
                        entry.target.emissiveIntensity = nextIntensity;
                    }
                }

                if (rawT < 1) {
                    remaining.push(tr);
                }
            }
            this._zoneTransitions = remaining;
        }

        return this.isTransitioning;
    }

    getState() {
        return {
            lessonId: this.lessonId,
            rigEnabled: this.rigEnabled,
            rigIntensity: this.rigIntensity,
            syncZonesWithLesson: this.syncZonesWithLesson,
            isTransitioning: this.isTransitioning,
            zones: Object.fromEntries(
                ZONE_IDS.map((id) => [
                    id,
                    {
                        enabled: Boolean(this.zoneState[id]?.enabled),
                        intensity: this.zoneState[id]?.intensity ?? 1,
                        color: this.zoneState[id]?.color ?? '#ffc98a',
                        kelvin: this.zoneState[id]?.kelvin ?? null
                    }
                ])
            )
        };
    }
}
