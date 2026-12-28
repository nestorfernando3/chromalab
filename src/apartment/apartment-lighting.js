import { Color, Vector3, AgXToneMapping, ACESFilmicToneMapping, NeutralToneMapping } from 'three';
import { LightingCore } from '../lighting-core.js';
import { getPreset, getPresetNames } from '../presets.js';
import { getHarmonyColors, kelvinToHex } from '../utils/color-core.js';
import { clamp, easeOutCubic } from '../utils/math.js';
import { APARTMENT } from './config.js';
import { syncGiUniformsFromZones } from './cycles-gi.js';

export { kelvinToHex };

export const ZONE_IDS = ['living', 'study', 'kitchen'];

export const WARMTH_PRESETS = {
    warm: kelvinToHex(2700),
    neutral: kelvinToHex(4000),
    cool: kelvinToHex(6500)
};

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
        const x = clamp(target.x + (Number(pos.x) || 0) * 0.65, minX, maxX);
        const y = clamp((Number(pos.y) || 2.2) * 0.74, minRigY, maxRigY);
        const z = clamp(target.z + (Number(pos.z) || 0) * 0.65, minZ, maxZ);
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
 * with ChromaLab's 9 studio presets via LightingCore.
 */
export class ApartmentLightingController {
    constructor({
        scene = null,
        camera = null,
        renderer = null,
        zones = {},
        ambient = null,
        giUniforms = null,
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
        this.ambient = ambient;
        this.giUniforms = giUniforms;
        this.studioTarget = new Vector3(studioTarget.x, studioTarget.y, studioTarget.z);
        this.maxRigY = maxRigY;
        this.defaultDurationMs = defaultDurationMs;
        this.onChange = onChange;

        this.lightingSystem =
            lightingSystem ||
            (scene
                ? new LightingCore(scene, camera, renderer, {
                      target: this.studioTarget,
                      shadowSize: 1024,
                      maxShadowLights: 1
                  })
                : null);

        this.zones = zones || {};
        this.zoneState = {};
        for (const zoneId of ZONE_IDS) {
            const firstPractical = this.zones[zoneId]?.lights?.[0];
            this.zoneState[zoneId] = {
                enabled: true,
                intensity: 1,
                color: firstPractical?.baseColor || kelvinToHex(2700),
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
        this._notifyDepth = 0;
        this._pendingNotify = false;
        this._pendingShadowInvalidation = false;
        this._bounceScratch = {
            avg: new Color(),
            sky: new Color(),
            ground: new Color(),
            nightSky: new Color(0x1b2742),
            nightGround: new Color(0x111318),
            // Architectural interior upward bounce (walls ~75% neutral white + ~25% warm oak floor)
            ceilingBounceTint: new Color(0xebe4da)
        };
    }

    /**
     * Simulates real-time 1st-bounce architectural GI: tints the hemisphere sky/floor
     * bounce light and subtle environment reflections from active interior zones & rig.
     */
    _updateIndirectBounce() {
        const hemi = this.ambient?.hemisphere;
        if (!hemi && !this.scene) return;

        let totalWeight = 0;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;

        for (const zoneId of ZONE_IDS) {
            for (const entry of this.zones[zoneId]?.lights || []) {
                const light = entry?.light;
                if (!light || light.visible === false || !(light.intensity > 0)) continue;
                const w = Math.min(light.intensity, 18) * (entry.role === 'accent' ? 0.2 : 1);
                rSum += light.color.r * w;
                gSum += light.color.g * w;
                bSum += light.color.b * w;
                totalWeight += w;
            }
        }

        const rigLights = this.lightingSystem?.getLights?.() || [];
        for (const light of rigLights) {
            if (!light || light.visible === false || !(light.intensity > 0)) continue;
            const w = Math.min(light.intensity, 12) * 0.7;
            rSum += light.color.r * w;
            gSum += light.color.g * w;
            bSum += light.color.b * w;
            totalWeight += w;
        }

        // Normalize lighting energy across apartment (~52 is full 3-zone lit baseline)
        const energy = clamp(totalWeight / 52, 0, 1.35);
        const litMix = clamp(energy, 0, 1);

        if (hemi) {
            const { avg, sky, ground, nightSky, nightGround, ceilingBounceTint } =
                this._bounceScratch;
            if (totalWeight > 1e-4) {
                avg.setRGB(rSum / totalWeight, gSum / totalWeight, bSum / totalWeight);
            } else {
                avg.copy(nightSky);
            }

            // Downward fill on floor/furniture tops follows active interior CCT
            sky.copy(nightSky).lerp(avg, litMix * 0.9);
            hemi.color.copy(sky);

            // Upward indirect bounce illuminating the white ceiling & furniture undersides
            ground.copy(avg).multiply(ceilingBounceTint);
            ground.lerp(nightGround, 1 - litMix);
            hemi.groundColor.copy(ground);

            hemi.intensity = 0.16 + energy * 0.48;
        }

        if (this.scene && this.scene.environment) {
            this.scene.environmentIntensity = 0.22 + clamp(energy, 0, 1.15) * 0.32;
        }

        if (this.giUniforms) {
            syncGiUniformsFromZones(this.giUniforms, this.zones, this.lightingSystem);
        }
    }

    get isTransitioning() {
        if (this._transitionsPaused) return false;
        return this._zoneTransitions.length > 0 || Boolean(this.lightingSystem?.isTransitioning);
    }

    get isRigTransitioning() {
        if (this._transitionsPaused) return false;
        return Boolean(this.lightingSystem?.isTransitioning);
    }

    get isRigShadowTransitioning() {
        if (this._transitionsPaused) return false;
        return Boolean(
            this.lightingSystem?.isTransitioning &&
            this.lightingSystem?.isShadowGeometryTransitioning
        );
    }

    pauseTransitions() {
        this._transitionsPaused = true;
    }

    resumeTransitions() {
        if (!this._transitionsPaused) return false;
        this._transitionsPaused = false;
        return this.isTransitioning;
    }

    _notify({ affectsShadows = false } = {}) {
        if (this._notifyDepth > 0) {
            this._pendingNotify = true;
            if (affectsShadows) this._pendingShadowInvalidation = true;
            return;
        }
        this._updateIndirectBounce();
        if (this.onChange) this.onChange({ affectsShadows });
    }

    _batchNotify(fn) {
        this._notifyDepth++;
        try {
            return fn();
        } finally {
            this._notifyDepth--;
            if (this._notifyDepth === 0 && this._pendingNotify) {
                const affectsShadows = this._pendingShadowInvalidation;
                this._pendingNotify = false;
                this._pendingShadowInvalidation = false;
                this._updateIndirectBounce();
                if (this.onChange) this.onChange({ affectsShadows });
            }
        }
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

        const seenEmissiveMaterials = new Set();
        for (const entry of zone.emissives || []) {
            const mat = entry?.material;
            if (!mat || seenEmissiveMaterials.has(mat)) continue;
            seenEmissiveMaterials.add(mat);
            const keepOriginalTint =
                entry.id === 'living-tv-screen' ||
                entry.id === 'living-laptop-screen' ||
                entry.id === 'study-monitor-screen';
            const targetColor =
                useBaseColors || keepOriginalTint
                    ? entry.baseColor || '#ffffff'
                    : resolvedStateColor || entry.baseColor || kelvinToHex(2700);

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
        this._updateIndirectBounce();
    }

    _enqueueZoneTransition(zoneId, durationMs, options = {}) {
        const targets = this._buildZoneTargets(zoneId, options);
        if (targets.length === 0) return;

        // Replace any in-flight transition for the same zone
        this._zoneTransitions = this._zoneTransitions.filter((tr) => tr.zoneId !== zoneId);

        if (!(durationMs > 0)) {
            this._applyTargetsImmediate(targets);
            this._notify({ affectsShadows: false });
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
        this._notify({ affectsShadows: false });
    }

    setLesson(lessonIdOrPreset, { durationMs = this.defaultDurationMs } = {}) {
        return this._batchNotify(() => {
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

            this._notify({ affectsShadows: true });
            return adapted;
        });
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
        this.syncZonesWithLesson = false;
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
        return this._batchNotify(() => {
            const mood = MOOD_PRESETS[moodId];
            const { durationMs = this.defaultDurationMs } =
                options && typeof options === 'object' ? options : {};

            const prevRigEnabled = this.rigEnabled;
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
                state.kelvin = Number.isFinite(zoneMood.kelvin)
                    ? Math.round(zoneMood.kelvin)
                    : null;
                state.color =
                    state.kelvin !== null
                        ? kelvinToHex(state.kelvin)
                        : zoneMood.color || state.color;
                state.customColor = false;
                this._enqueueZoneTransition(zoneId, durationMs);
            }

            this._notify({ affectsShadows: prevRigEnabled !== this.rigEnabled });
            return true;
        });
    }

    applyState(snapshot, options = {}) {
        if (!snapshot || typeof snapshot !== 'object') return false;
        return this._batchNotify(() => {
            const { durationMs = 0 } = options && typeof options === 'object' ? options : {};

            const prevLessonId = this.lessonId;
            const prevRigEnabled = this.rigEnabled;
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
                snapshot.rigIntensity !== undefined
                    ? snapshot.rigIntensity
                    : snapshot.rig?.intensity;
            const nextRigIntensity = Number.isFinite(Number(rawRigIntensity))
                ? clamp(Number(rawRigIntensity), 0, 3)
                : this.rigIntensity;

            this.rigEnabled = Boolean(nextRigEnabled);
            this.rigIntensity = nextRigIntensity;

            const lessonChanged = this.lessonId !== prevLessonId;
            if (this.lightingSystem) {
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

            this._notify({
                affectsShadows: lessonChanged || prevRigEnabled !== this.rigEnabled
            });
            return true;
        });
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
        return this._batchNotify(() => {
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
                    // Preserve fade-out visibility until LightingCore transition completes
                    if (!this.rigEnabled && this.lightingSystem._transitionState?.entries) {
                        for (const entry of this.lightingSystem._transitionState.entries) {
                            if (entry?.light && entry.fromIntensity > 0) {
                                entry.light.visible = true;
                            }
                        }
                    }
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
            this._notify({ affectsShadows: true });
        });
    }

    setRigIntensity(intensityScale, { durationMs = 0 } = {}) {
        return this._batchNotify(() => {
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
            this._notify({ affectsShadows: false });
        });
    }

    setSyncZonesWithLesson(sync, { durationMs = 450 } = {}) {
        return this._batchNotify(() => {
            this.syncZonesWithLesson = Boolean(sync);
            if (this.syncZonesWithLesson) {
                const zoneColors = getZoneLessonColors(this.currentPreset);
                for (const zoneId of ZONE_IDS) {
                    this.zoneState[zoneId].color = zoneColors[zoneId];
                    this.zoneState[zoneId].kelvin = null;
                    this.zoneState[zoneId].customColor = false;
                    this._enqueueZoneTransition(zoneId, durationMs);
                }
                this._notify({ affectsShadows: false });
            } else {
                this.resetWarmLighting({ durationMs });
            }
        });
    }

    resetWarmLighting({ durationMs = 450 } = {}) {
        return this._batchNotify(() => {
            this.syncZonesWithLesson = false;
            const warmHex = kelvinToHex(2700);
            for (const zoneId of ZONE_IDS) {
                this.zoneState[zoneId].color = warmHex;
                this.zoneState[zoneId].kelvin = 2700;
                this.zoneState[zoneId].customColor = false;
                this._enqueueZoneTransition(zoneId, durationMs, { useBaseColors: false });
            }
            this._notify({ affectsShadows: false });
        });
    }

    update(dt) {
        if (this._transitionsPaused) return false;
        const safeDt = Math.max(Number(dt) || 0, 0);
        const hadRigTransition = Boolean(this.lightingSystem?.isTransitioning);
        const hadZoneTransition = this._zoneTransitions.length > 0;
        if (!hadRigTransition && !hadZoneTransition) {
            return false;
        }

        if (hadRigTransition) {
            const stillRigTransitioning = this.lightingSystem.updateTransition(safeDt);
            if (!stillRigTransitioning && !this.rigEnabled) {
                for (const light of this.lightingSystem.lights || []) {
                    if (light.intensity <= 0) light.visible = false;
                }
            }
        }

        if (hadZoneTransition) {
            let writeIdx = 0;
            for (let i = 0; i < this._zoneTransitions.length; i++) {
                const tr = this._zoneTransitions[i];
                tr.elapsedMs += safeDt * 1000;
                const rawT = Math.min(1, tr.elapsedMs / tr.durationMs);
                const eased = easeOutCubic(rawT);

                for (let j = 0; j < tr.entries.length; j++) {
                    const entry = tr.entries[j];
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
                    this._zoneTransitions[writeIdx++] = tr;
                }
            }
            this._zoneTransitions.length = writeIdx;
        }

        this._updateIndirectBounce();

        return this.isTransitioning;
    }

    /**
     * Pure photometric telemetry at the Calibration Trio / subject position from live
     * zone & studio-rig state (Key:Fill ratio, EV contrast stops, Practical vs Rig %
     * illuminance split, active CCT range & ΔK warm-cool spread, active lights, exposure).
     */
    getPhotometricTelemetry({ subjectPosition = null, exposure = null } = {}) {
        const subject = subjectPosition ||
            APARTMENT.calibrationSubject || { x: 1.05, y: 0.515, z: -0.2 };
        const sx = Number(subject.x) || 0;
        const sy = Number(subject.y) || 0;
        const sz = Number(subject.z) || 0;

        const computePunctualLux = (light) => {
            if (!light || light.visible === false) return 0;
            const intensity = Math.max(0, Number(light.intensity) || 0);
            if (!(intensity > 0)) return 0;

            const pos = light.position;
            if (!pos) return intensity;
            const dx = sx - (Number(pos.x) || 0);
            const dy = sy - (Number(pos.y) || 0);
            const dz = sz - (Number(pos.z) || 0);
            const dist = Math.hypot(dx, dy, dz);
            const decay = Number.isFinite(light.decay) ? Math.max(0, light.decay) : 2;
            let atten = decay === 0 ? 1 : 1 / Math.pow(Math.max(0.25, dist), decay);

            const maxDist = Number(light.distance) || 0;
            if (maxDist > 0) {
                if (dist >= maxDist) return 0;
                const ratio = dist / maxDist;
                const windowFactor = 1 - Math.pow(ratio, 4);
                atten *= windowFactor * windowFactor;
            }

            if (light.isSpotLight && light.target?.position && dist > 1e-6) {
                const tp = light.target.position;
                const tx = (Number(tp.x) || 0) - (Number(pos.x) || 0);
                const ty = (Number(tp.y) || 0) - (Number(pos.y) || 0);
                const tz = (Number(tp.z) || 0) - (Number(pos.z) || 0);
                const tLen = Math.hypot(tx, ty, tz);
                if (tLen > 1e-6) {
                    const cosAngle = clamp((dx * tx + dy * ty + dz * tz) / (dist * tLen), -1, 1);
                    const outerAngle = Number.isFinite(light.angle) ? light.angle : Math.PI / 3;
                    const penumbra = clamp(Number(light.penumbra) || 0, 0, 1);
                    const cosOuter = Math.cos(outerAngle);
                    const cosInner = Math.cos(outerAngle * (1 - penumbra));
                    if (cosAngle <= cosOuter) return 0;
                    if (cosAngle < cosInner && cosInner > cosOuter) {
                        const t = (cosAngle - cosOuter) / (cosInner - cosOuter);
                        atten *= t * t * (3 - 2 * t);
                    }
                }
            }

            return intensity * atten;
        };

        let practicalLux = 0;
        let rigLux = 0;
        let activeZoneLightCount = 0;
        let activeRigLightCount = 0;
        let enabledZoneCount = 0;
        let shadowCastingLightCount = 0;

        const rigContributions = [];
        const allContributions = [];
        const activeKelvins = [];
        const zoneMetrics = {};

        for (const zoneId of ZONE_IDS) {
            const zState = this.zoneState[zoneId] || {
                enabled: false,
                intensity: 0,
                color: kelvinToHex(2700),
                kelvin: null
            };
            const zoneEnabled = Boolean(zState.enabled) && (Number(zState.intensity) || 0) > 0;
            if (zoneEnabled) {
                enabledZoneCount++;
                if (Number.isFinite(zState.kelvin)) {
                    activeKelvins.push(zState.kelvin);
                }
            }

            let zLux = 0;
            for (const entry of this.zones[zoneId]?.lights || []) {
                const light = entry?.light;
                if (!light) continue;
                const isLit = light.visible !== false && (Number(light.intensity) || 0) > 0;
                if (isLit) {
                    activeZoneLightCount++;
                    if (light.castShadow) shadowCastingLightCount++;
                    const lux = computePunctualLux(light);
                    zLux += lux;
                    if (lux > 0) {
                        allContributions.push({
                            id: entry.id || light.name || zoneId,
                            source: 'practical',
                            type: entry.role || 'practical',
                            lux
                        });
                    }
                }
            }
            practicalLux += zLux;
            zoneMetrics[zoneId] = {
                enabled: Boolean(zState.enabled),
                intensity: Number(zState.intensity) || 0,
                color: zState.color || kelvinToHex(2700),
                kelvin: Number.isFinite(zState.kelvin) ? zState.kelvin : null,
                lux: Number(zLux.toFixed(3))
            };
        }

        const rigLights = this.lightingSystem?.getLights?.() || [];
        for (const light of rigLights) {
            if (!light) continue;
            const isLit = light.visible !== false && (Number(light.intensity) || 0) > 0;
            if (!isLit) continue;
            activeRigLightCount++;
            if (light.castShadow) shadowCastingLightCount++;
            const lux = computePunctualLux(light);
            rigLux += lux;
            const item = {
                id: light.userData?.key || light.name || 'rig-light',
                source: 'rig',
                type: String(light.userData?.type || 'point').toLowerCase(),
                lux
            };
            if (lux > 0) {
                rigContributions.push(item);
                allContributions.push(item);
            }
        }

        // Count external scene shadow-casting light (moon-light) without walking the full 3D scene graph
        if (this.ambient?.moon) {
            if (this.ambient.moon.castShadow && this.ambient.moon.visible !== false) {
                shadowCastingLightCount++;
            }
        } else if (this.scene && typeof this.scene.traverse === 'function') {
            let sceneShadowCasters = 0;
            this.scene.traverse((obj) => {
                if (obj?.isLight && obj.castShadow && obj.visible !== false) {
                    sceneShadowCasters++;
                }
            });
            shadowCastingLightCount = Math.max(shadowCastingLightCount, sceneShadowCasters);
        }

        const totalLux = practicalLux + rigLux;
        const rigSharePct = totalLux > 1e-6 ? Number(((rigLux / totalLux) * 100).toFixed(1)) : 0;
        const practicalSharePct = totalLux > 1e-6 ? Number((100 - rigSharePct).toFixed(1)) : 0;

        // Key:Fill ratio & contrast stops (EV): mirror ChromaLab's rig-metrics convention
        // (rig key vs rig fill when rig is active; strongest vs second-strongest practical when rig is off).
        let keyLux = 0;
        let fillLux = 0;
        const rigKey = rigContributions.find((c) => c.type === 'key');
        const rigFill =
            rigContributions.find((c) => c !== rigKey && c.type === 'fill') ||
            rigContributions.find((c) => c !== rigKey);

        if (rigKey && rigFill) {
            keyLux = rigKey.lux;
            fillLux = rigFill.lux;
        } else if (allContributions.length > 0) {
            const sorted = [...allContributions].sort((a, b) => b.lux - a.lux);
            keyLux = sorted[0].lux;
            fillLux = sorted.length > 1 ? sorted[1].lux : 0;
        }

        const keyToFillRatio =
            keyLux > 1e-6 && fillLux > 1e-6 ? Number((keyLux / fillLux).toFixed(2)) : null;
        const contrastStopsEv =
            keyToFillRatio !== null ? Number(Math.log2(keyToFillRatio).toFixed(2)) : null;

        const minKelvin = activeKelvins.length > 0 ? Math.min(...activeKelvins) : null;
        const maxKelvin = activeKelvins.length > 0 ? Math.max(...activeKelvins) : null;
        const deltaKelvin = minKelvin !== null && maxKelvin !== null ? maxKelvin - minKelvin : 0;

        const hasExplicitExposure =
            exposure !== null && exposure !== undefined && Number.isFinite(Number(exposure));
        const hasRendererExposure =
            this.renderer?.toneMappingExposure !== null &&
            this.renderer?.toneMappingExposure !== undefined &&
            Number.isFinite(Number(this.renderer.toneMappingExposure));
        const resolvedExposure = hasExplicitExposure
            ? Number(exposure)
            : hasRendererExposure
              ? Number(this.renderer.toneMappingExposure)
              : 1.15;

        const tm = this.renderer?.toneMapping;
        const toneMappingLabel =
            tm === ACESFilmicToneMapping
                ? 'ACESFilmic'
                : tm === NeutralToneMapping
                  ? 'Neutral'
                  : tm === AgXToneMapping
                    ? 'AgX'
                    : 'AgX';

        return {
            subject: { x: sx, y: sy, z: sz },
            lessonId: this.lessonId,
            rigEnabled: this.rigEnabled,
            rigIntensity: this.rigIntensity,
            exposure: Number(resolvedExposure.toFixed(2)),
            toneMapping: toneMappingLabel,
            keyLux: Number(keyLux.toFixed(3)),
            fillLux: Number(fillLux.toFixed(3)),
            keyToFillRatio,
            contrastStopsEv,
            practicalLux: Number(practicalLux.toFixed(3)),
            rigLux: Number(rigLux.toFixed(3)),
            totalLux: Number(totalLux.toFixed(3)),
            practicalSharePct,
            rigSharePct,
            cctRange: {
                min: minKelvin,
                max: maxKelvin,
                deltaK: deltaKelvin,
                activeKelvins: [...activeKelvins].sort((a, b) => a - b)
            },
            activeLightCount: activeZoneLightCount + activeRigLightCount,
            activeZoneLightCount,
            activeRigLightCount,
            enabledZoneCount,
            shadowCastingLightCount,
            zones: zoneMetrics
        };
    }

    dispose() {
        this._zoneTransitions.length = 0;
        this._transitionsPaused = false;
        this._notifyDepth = 0;
        this._pendingNotify = false;
        this._pendingShadowInvalidation = false;
        this.lightingSystem?.dispose?.();
        this.onChange = null;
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
