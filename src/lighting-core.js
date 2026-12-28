import {
    Vector3,
    MathUtils,
    SpotLight,
    PointLight,
    DirectionalLight,
    Object3D,
    Color
} from 'three';
import { localizeValue } from './runtime.js';
import { easeOutCubic } from './utils/math.js';

const MAX_SHADOW_CASTING_LIGHTS = 2;

export class LightingCore {
    constructor(scene, camera, renderer, options = {}) {
        this.scene = scene;
        this.camera = camera;
        this.renderer = renderer;
        this.target = options.target
            ? new Vector3(options.target.x, options.target.y, options.target.z)
            : new Vector3(0, 1.6, 0);
        this.enableDrag = false;
        this.showHelpers = false;
        this.shadowSize = typeof options.shadowSize === 'number' ? options.shadowSize : null;
        this.maxShadowLights =
            typeof options.maxShadowLights === 'number'
                ? options.maxShadowLights
                : MAX_SHADOW_CASTING_LIGHTS;

        this.lights = [];
        this.helpers = [];
        this.lightObjects = new Map();
        this.ambientLight = null;

        // Transition state
        this.isTransitioning = false;
        this.isShadowGeometryTransitioning = false;
        this._transitionState = null;

        // Callbacks
        this.onChange = null;
    }

    _countShadowCastingLights(excludeLight = null) {
        let count = 0;
        for (const l of this.lights) {
            if (l !== excludeLight && l.castShadow) count++;
        }
        return count;
    }

    _canCastShadow(excludeLight = null) {
        return this._countShadowCastingLights(excludeLight) < this.maxShadowLights;
    }

    _configureShadowForLight(light, type) {
        const shadowSize =
            this.shadowSize ??
            (typeof window !== 'undefined' && window.innerWidth < 768 ? 1024 : 2048);
        light.shadow.mapSize.width = shadowSize;
        light.shadow.mapSize.height = shadowSize;
        light.shadow.camera.near = 0.5;
        light.shadow.camera.far = 20;
        if (type === 'directional') {
            light.shadow.camera.left = -4;
            light.shadow.camera.right = 4;
            light.shadow.camera.top = 4;
            light.shadow.camera.bottom = -4;
            light.shadow.bias = -0.0005;
        } else {
            light.shadow.bias = -0.0001;
            light.shadow.radius = 4;
        }
        light.shadow.camera.updateProjectionMatrix?.();
    }

    _aimRectAreaLight(light) {
        if (light?.isRectAreaLight && typeof light.lookAt === 'function') {
            light.lookAt(this.target);
        }
    }

    _cancelTransitionForLight(light) {
        if (!this.isTransitioning || !this._transitionState || !light) return;
        const remaining = this._transitionState.entries.filter((entry) => entry.light !== light);
        if (remaining.length === 0) {
            this.isTransitioning = false;
            this.isShadowGeometryTransitioning = false;
            this._transitionState = null;
        } else {
            this._transitionState.entries = remaining;
            this.isShadowGeometryTransitioning = remaining.some((e) => e.affectsShadowGeometry);
        }
    }

    _syncReusedLightProperties(light, cfg) {
        const type = cfg.type;
        light.userData.type = type;

        if (light.isSpotLight) {
            const defaultCone = type === 'rim' || type === 'back' ? 60 : 45;
            const coneAngleDeg = typeof cfg.coneAngle === 'number' ? cfg.coneAngle : defaultCone;
            light.angle = (coneAngleDeg * Math.PI) / 180;
            light.shadow?.camera?.updateProjectionMatrix?.();
        }

        if (light.isRectAreaLight) {
            light.width = typeof cfg.width === 'number' ? cfg.width : 2;
            light.height = typeof cfg.height === 'number' ? cfg.height : 1.5;
        }

        if (type === 'key' || type === 'directional') {
            const shouldCastShadow = cfg.castShadow !== false && this._canCastShadow(light);
            light.castShadow = shouldCastShadow;
            if (shouldCastShadow && light.shadow) {
                this._configureShadowForLight(light, type);
            }
        } else {
            light.castShadow = false;
        }
    }

    _createLightObject(type, config) {
        const { intensity, color } = config;
        let light;

        switch (type) {
            case 'key': {
                const coneAngleDeg = typeof config.coneAngle === 'number' ? config.coneAngle : 45;
                light = new SpotLight(
                    color,
                    intensity,
                    0,
                    (coneAngleDeg * Math.PI) / 180,
                    0.5,
                    1.5
                );
                const shouldCastShadow = config.castShadow !== false && this._canCastShadow();
                light.castShadow = shouldCastShadow;
                if (shouldCastShadow) {
                    this._configureShadowForLight(light, 'key');
                }
                break;
            }

            case 'directional': {
                light = new DirectionalLight(color, intensity);
                const shouldCastShadow = config.castShadow !== false && this._canCastShadow();
                light.castShadow = shouldCastShadow;
                if (shouldCastShadow) {
                    this._configureShadowForLight(light, 'directional');
                }
                break;
            }

            case 'fill':
                light = new PointLight(color, intensity, 0, 1.8);
                light.castShadow = false;
                break;

            case 'rim':
            case 'back':
                light = new SpotLight(color, intensity, 0, Math.PI / 3, 0.3, 1.5);
                light.castShadow = false;
                break;

            default:
                light = new PointLight(color, intensity, 0, 2);
        }

        return light;
    }

    // Overridable hooks for subclasses (e.g. LightingSystem helpers & drag)
    _onLightCreated() {}
    _onBeforeRemoveLight() {}
    _onClearLights() {}
    _onRekeyLight() {}
    _syncHelperColor() {}
    updateHelpers() {}

    createLight(config) {
        const { type, name, position, color, enabled } = config;
        const key = config.id || (typeof name === 'string' ? name : localizeValue(name, 'es'));

        const light = this._createLightObject(type, config);

        light.position.set(position.x, position.y, position.z);
        this._aimRectAreaLight(light);
        light.name = key;
        light.userData.type = type;
        light.userData.config = config;
        light.userData.key = key;
        light.userData.displayName = name;
        light.userData.originalPosition = { x: position.x, y: position.y, z: position.z };
        light.userData.enabled = enabled !== false;
        light.visible = enabled !== false;

        if (light.target) {
            const target = new Object3D();
            target.position.copy(this.target);
            this.scene.add(target);
            light.target = target;
        }

        this.scene.add(light);
        this.lights.push(light);
        this.lightObjects.set(key, light);

        this._onLightCreated(light, type, color, config);

        if (this.onChange) this.onChange();

        return light;
    }

    removeLight(name) {
        const light = this.lightObjects.get(name);
        if (!light) return false;

        this._onBeforeRemoveLight(name, light);

        if (light.target) this.scene.remove(light.target);
        this.scene.remove(light);
        if (typeof light.dispose === 'function') light.dispose();

        this.lights = this.lights.filter((l) => l !== light);
        this.lightObjects.delete(name);
        if (this.onChange) this.onChange();
        return true;
    }

    clearLights() {
        this._onClearLights();
        this.isTransitioning = false;
        this.isShadowGeometryTransitioning = false;
        this._transitionState = null;

        this.lights.forEach((light) => {
            if (light.target) this.scene.remove(light.target);
            this.scene.remove(light);
            if (typeof light.dispose === 'function') light.dispose();
        });
        this.lights = [];
        this.lightObjects.clear();
        if (this.onChange) this.onChange();
    }

    loadPreset(preset) {
        this.clearLights();
        (preset.lights || []).forEach((lightConfig) => {
            this.createLight(lightConfig);
        });
        if (this.onChange) this.onChange();
    }

    _rekeyLight(oldKey, newKey, config, { keepVisible = false } = {}) {
        const light = this.lightObjects.get(oldKey);
        if (!light) return;
        this.lightObjects.delete(oldKey);
        light.name = newKey;
        light.userData.key = newKey;
        light.userData.type = config.type;
        light.userData.config = config;
        light.userData.displayName = config.name;
        light.userData.originalPosition = {
            x: config.position.x,
            y: config.position.y,
            z: config.position.z
        };
        const enabled = config.enabled !== false;
        light.userData.enabled = enabled;
        light.visible = keepVisible ? true : enabled;
        this.lightObjects.set(newKey, light);

        this._onRekeyLight(oldKey, newKey);
    }

    /**
     * Smoothly transition lights to a new preset over durationMs.
     * Falls back to synchronous loadPreset when durationMs <= 0 or no active lights exist.
     */
    transitionToPreset(preset, durationMs = 450) {
        const targetConfigs = preset?.lights || [];
        if (durationMs <= 0 || this.lights.length === 0 || targetConfigs.length === 0) {
            this.loadPreset(preset);
            return;
        }

        const compatibleBucket = (type) => {
            if (type === 'rim' || type === 'back') return 'rim_back';
            return type;
        };

        const available = [...this.lights];
        const matchedEntries = [];

        // Pass 1: exact ID + compatible type match; Pass 2: compatible type match
        const targetToOld = new Map();
        targetConfigs.forEach((cfg, idx) => {
            const key =
                cfg.id || (typeof cfg.name === 'string' ? cfg.name : localizeValue(cfg.name, 'es'));
            const bucket = compatibleBucket(cfg.type);
            const exactIdx = available.findIndex(
                (l) => l.name === key && compatibleBucket(l.userData.type) === bucket
            );
            if (exactIdx !== -1) {
                targetToOld.set(idx, available.splice(exactIdx, 1)[0]);
            }
        });
        targetConfigs.forEach((cfg, idx) => {
            if (targetToOld.has(idx)) return;
            const bucket = compatibleBucket(cfg.type);
            const typeIdx = available.findIndex(
                (l) => compatibleBucket(l.userData.type) === bucket
            );
            if (typeIdx !== -1) {
                targetToOld.set(idx, available.splice(typeIdx, 1)[0]);
            }
        });

        // Remove unmatched leftover lights
        available.forEach((leftover) => {
            this.removeLight(leftover.name);
        });

        targetConfigs.forEach((cfg, idx) => {
            const key =
                cfg.id || (typeof cfg.name === 'string' ? cfg.name : localizeValue(cfg.name, 'es'));
            const existing = targetToOld.get(idx);

            if (existing) {
                const targetEnabled = cfg.enabled !== false;
                const toIntensity = typeof cfg.intensity === 'number' ? cfg.intensity : 0;
                const keepVisibleForFadeOut =
                    !targetEnabled &&
                    toIntensity <= 0 &&
                    (existing.visible || existing.intensity > 0);

                if (existing.name !== key) {
                    this._rekeyLight(existing.name, key, cfg, {
                        keepVisible: keepVisibleForFadeOut
                    });
                } else {
                    existing.userData.type = cfg.type;
                    existing.userData.config = cfg;
                    existing.userData.displayName = cfg.name;
                    existing.userData.originalPosition = { ...cfg.position };
                    existing.userData.enabled = targetEnabled;
                    existing.visible = keepVisibleForFadeOut ? true : targetEnabled;
                }

                const prevAngle = existing.isSpotLight ? existing.angle : null;
                this._syncReusedLightProperties(existing, cfg);
                const toPosition = new Vector3(cfg.position.x, cfg.position.y, cfg.position.z);
                const posChanged = existing.position.distanceToSquared(toPosition) > 1e-6;
                const angleChanged =
                    existing.isSpotLight &&
                    prevAngle !== null &&
                    Math.abs(existing.angle - prevAngle) > 1e-6;

                matchedEntries.push({
                    light: existing,
                    fromColor: existing.color.clone(),
                    toColor: new Color(cfg.color),
                    fromIntensity: existing.intensity,
                    toIntensity,
                    fromPosition: existing.position.clone(),
                    toPosition,
                    affectsShadowGeometry: Boolean(
                        existing.castShadow && (posChanged || angleChanged)
                    ),
                    targetConfig: cfg
                });
            } else {
                const created = this.createLight({ ...cfg, intensity: 0 });
                created.userData.config = cfg;
                matchedEntries.push({
                    light: created,
                    fromColor: new Color(cfg.color),
                    toColor: new Color(cfg.color),
                    fromIntensity: 0,
                    toIntensity: cfg.intensity,
                    fromPosition: new Vector3(cfg.position.x, cfg.position.y, cfg.position.z),
                    toPosition: new Vector3(cfg.position.x, cfg.position.y, cfg.position.z),
                    affectsShadowGeometry: Boolean(created.castShadow),
                    targetConfig: cfg
                });
            }
        });

        this._transitionState = {
            elapsedMs: 0,
            durationMs,
            entries: matchedEntries
        };
        this.isTransitioning = true;
        this.isShadowGeometryTransitioning = matchedEntries.some((e) => e.affectsShadowGeometry);
        if (this.onChange) this.onChange();
    }

    /**
     * Advance active light transition by dt seconds.
     * @param {number} dt Delta time in seconds
     * @returns {boolean} True if still transitioning
     */
    updateTransition(dt) {
        if (!this.isTransitioning || !this._transitionState) return false;
        const safeDt = Math.max(Number(dt) || 0, 0);
        this._transitionState.elapsedMs += safeDt * 1000;

        const rawT = Math.min(
            1,
            this._transitionState.elapsedMs / this._transitionState.durationMs
        );
        const eased = easeOutCubic(rawT);

        for (const entry of this._transitionState.entries) {
            const {
                light,
                fromColor,
                toColor,
                fromIntensity,
                toIntensity,
                fromPosition,
                toPosition,
                targetConfig
            } = entry;
            light.color.copy(fromColor).lerp(toColor, eased);
            light.intensity = MathUtils.lerp(fromIntensity, toIntensity, eased);
            light.position.copy(fromPosition).lerp(toPosition, eased);
            this._aimRectAreaLight(light);
            this._syncHelperColor(light, light.color);

            if (rawT >= 1 && toIntensity <= 0 && targetConfig?.enabled === false) {
                light.visible = false;
                light.userData.enabled = false;
            }
        }

        this.updateHelpers();

        if (rawT >= 1) {
            this.isTransitioning = false;
            this.isShadowGeometryTransitioning = false;
            this._transitionState = null;
            return false;
        }
        return true;
    }

    update(dt) {
        return this.updateTransition(dt);
    }

    getLight(name) {
        return this.lightObjects.get(name);
    }

    updateLightIntensity(name, intensity) {
        const light = this.getLight(name);
        if (light) {
            this._cancelTransitionForLight(light);
            light.intensity = intensity;
            if (light.userData.config) {
                light.userData.config.intensity = intensity;
            }
            if (this.onChange) this.onChange();
        }
    }

    updateLightColor(name, color) {
        const light = this.getLight(name);
        if (light) {
            this._cancelTransitionForLight(light);
            light.color.set(color);
            if (light.userData.config) {
                light.userData.config.color = color;
            }
            this._syncHelperColor(light, color);
            if (this.onChange) this.onChange();
        }
    }

    updateLightPosition(name, axis, value) {
        const light = this.getLight(name);
        if (light) {
            this._cancelTransitionForLight(light);
            light.position[axis] = value;
            if (light.userData.config?.position) {
                light.userData.config.position[axis] = value;
            }
            this._aimRectAreaLight(light);
            this.updateHelpers();
            if (this.onChange) this.onChange();
        }
    }

    updateLightConeAngle(name, angleDeg) {
        const light = this.getLight(name);
        if (!light) return;
        this._cancelTransitionForLight(light);
        const num = Number(angleDeg);
        if (!Number.isFinite(num)) return;
        const clamped = MathUtils.clamp(num, 5, 90);
        if (light.isSpotLight) {
            light.angle = (clamped * Math.PI) / 180;
            light.shadow?.camera?.updateProjectionMatrix?.();
        }
        if (light.userData.config) {
            light.userData.config.coneAngle = clamped;
        }
        if (this.onChange) this.onChange();
    }

    updateLightSize(name, width, height) {
        const light = this.getLight(name);
        if (!light) return;
        this._cancelTransitionForLight(light);
        let changed = false;
        if (width !== undefined && Number.isFinite(Number(width))) {
            const w = MathUtils.clamp(Number(width), 0.1, 10);
            if (light.isRectAreaLight) light.width = w;
            if (light.userData.config) light.userData.config.width = w;
            changed = true;
        }
        if (height !== undefined && Number.isFinite(Number(height))) {
            const h = MathUtils.clamp(Number(height), 0.1, 10);
            if (light.isRectAreaLight) light.height = h;
            if (light.userData.config) light.userData.config.height = h;
            changed = true;
        }
        if (changed && this.onChange) this.onChange();
    }

    toggleLight(name, enabled) {
        const light = this.getLight(name);
        if (light) {
            this._cancelTransitionForLight(light);
            light.visible = enabled;
            light.userData.enabled = enabled;
            if (light.userData.config) {
                light.userData.config.enabled = enabled;
            }
            this.updateHelpers();
            if (this.onChange) this.onChange();
        }
    }

    setAmbientLight(light) {
        this.ambientLight = light;
        if (this.onChange) this.onChange();
    }

    getLights() {
        return this.lights;
    }

    dispose() {
        this.clearLights();
    }
}
