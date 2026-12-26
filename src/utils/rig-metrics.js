/**
 * Pure lighting rig telemetry utilities.
 * Computes physically weighted effective illuminance, Key/Fill ratio,
 * angular separation, and warm/cool/neutral counts with zero Three.js or UI dependencies.
 */
import {
    computeLightRigAngles,
    hexToCssOklch,
    hexToHsl,
    hexToOklch,
    hexToRgb,
    hueTemperature,
    relativeLuminance,
    rgbToHex
} from './color.js';
import { DEFAULT_LANGUAGE, normalizeLanguage, localizeValue } from '../runtime.js';
import { getAppCopy, getLightTypeLabel } from '../localization.js';

export const SUBJECT_TARGET = Object.freeze({ x: 0, y: 1.6, z: 0 });
const REFERENCE_BACKDROP_DISTANCE = 3.0;

export const LIGHT_DECAY_BY_TYPE = Object.freeze({
    key: 1.5,
    rim: 1.5,
    back: 1.5,
    spot: 1.5,
    fill: 1.8,
    directional: 0,
    rect: 2,
    point: 2
});

function angularDeltaDeg(a, b) {
    const diff = Math.abs((((a - b) % 360) + 360) % 360);
    return diff > 180 ? 360 - diff : diff;
}

export function normalizeLightHex(color, fallback = '#ffffff') {
    if (typeof color === 'string') {
        const trimmed = color.trim();
        if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
        if (/^[0-9a-f]{6}$/i.test(trimmed)) return `#${trimmed.toLowerCase()}`;
    }
    if (color && typeof color.getHexString === 'function') {
        return `#${color.getHexString().toLowerCase()}`;
    }
    if (typeof color === 'number' && Number.isFinite(color)) {
        return `#${Math.max(0, Math.min(0xffffff, Math.round(color)))
            .toString(16)
            .padStart(6, '0')}`;
    }
    if (
        color &&
        typeof color.r === 'number' &&
        typeof color.g === 'number' &&
        typeof color.b === 'number'
    ) {
        return rgbToHex(color.r * 255, color.g * 255, color.b * 255).toLowerCase();
    }
    return fallback;
}

function extractLightHex(light) {
    return normalizeLightHex(light?.color ?? light?.userData?.config?.color, '#ffffff');
}

function resolveLightType(light) {
    return String(light?.userData?.type || light?.type || light?.freeLightType || 'point')
        .trim()
        .toLowerCase();
}

function resolveLightId(light, index, fallbackPrefix = 'light') {
    return (
        light?.userData?.key ||
        light?.userData?.config?.id ||
        (typeof light?.id === 'string' && light.id ? light.id : null) ||
        light?.userData?.id ||
        light?.name ||
        `${fallbackPrefix}-${index}`
    );
}

/**
 * Pure helper: convert an array of light configs or Three.js lights into
 * structured HEX / HSL / OKLCH rows suitable for practice sheets, AI Tutor, and unit tests.
 * @param {Array} lights
 * @param {string} [lang=DEFAULT_LANGUAGE]
 */
export function formatPracticeLightRows(lights = [], lang = DEFAULT_LANGUAGE) {
    if (!Array.isArray(lights)) return [];
    const normalizedLang = normalizeLanguage(lang);
    const copy = getAppCopy(normalizedLang);
    const lightFallback =
        copy.practiceSheet?.lightFallback || (normalizedLang === 'es' ? 'Luz' : 'Light');
    const rigAngles = computeLightRigAngles(lights);

    return lights.map((light, index) => {
        const cfg = light?.userData?.config || light || {};
        const hex = normalizeLightHex(cfg.color ?? light?.color);
        const hsl = hexToHsl(hex);
        const oklch = hexToOklch(hex);
        const oklchCss = hexToCssOklch(hex);
        const hslCss = `hsl(${Math.round(hsl.h)}deg ${Math.round(hsl.s * 100)}% ${Math.round(hsl.l * 100)}%)`;

        const pos = light?.position || cfg.position || { x: 0, y: 0, z: 0 };
        const intensity =
            typeof light?.intensity === 'number' ? light.intensity : Number(cfg.intensity ?? 1);
        const enabled = resolveLightEnabled(light);
        const type = resolveLightType(light);
        const rig = rigAngles[index] || { angleDeg: 0 };

        return {
            id: resolveLightId(light, index + 1),
            name:
                localizeValue(
                    light?.userData?.displayName || cfg.name || light?.name,
                    normalizedLang
                ) || `${lightFallback} ${index + 1}`,
            role: localizeValue(cfg.role, normalizedLang),
            type,
            typeLabel: getLightTypeLabel(normalizedLang, type),
            hex: hex.toUpperCase(),
            hsl,
            hslCss,
            oklch,
            oklchCss,
            intensity: Number(intensity.toFixed(2)),
            angleDeg: Math.round(rig.angleDeg),
            position: {
                x: Number((Number(pos.x) || 0).toFixed(2)),
                y: Number((Number(pos.y) || 0).toFixed(2)),
                z: Number((Number(pos.z) || 0).toFixed(2))
            },
            enabled
        };
    });
}

function resolveLightEnabled(light) {
    if (light?.userData?.enabled !== undefined) return Boolean(light.userData.enabled);
    if (light?.visible !== undefined) return Boolean(light.visible);
    if (light?.userData?.config?.enabled !== undefined) {
        return Boolean(light.userData.config.enabled);
    }
    return light?.enabled !== false;
}

export function getLightDecay(light) {
    const explicitDecay = Number(light?.decay ?? light?.userData?.config?.decay);
    if (Number.isFinite(explicitDecay) && explicitDecay >= 0) return explicitDecay;
    const type = resolveLightType(light);
    return Object.prototype.hasOwnProperty.call(LIGHT_DECAY_BY_TYPE, type)
        ? LIGHT_DECAY_BY_TYPE[type]
        : 2;
}

export function distanceToSubject(position, target = SUBJECT_TARGET) {
    const x = Number(position?.x) || 0;
    const y = Number(position?.y) || 0;
    const z = Number(position?.z) || 0;
    return Math.hypot(x - target.x, y - target.y, z - target.z);
}

export function computeEffectiveIlluminance(hex, intensity, dist, decay) {
    const safeIntensity = Math.max(0, Number(intensity) || 0);
    const rgb = hexToRgb(hex);
    if (!rgb) return 0;
    const lum = relativeLuminance(rgb.r, rgb.g, rgb.b);
    const attenuation = decay === 0 ? 1 : 1 / Math.pow(Math.max(0.5, dist), decay);
    return safeIntensity * lum * attenuation;
}

function computeEffectiveBackdropContrast(hex, intensity, dist, decay, backdropHex) {
    const bgRgb = hexToRgb(backdropHex);
    const lampRgb = hexToRgb(hex);
    if (!bgRgb || !lampRgb) return 1;
    const bgLum = relativeLuminance(bgRgb.r, bgRgb.g, bgRgb.b);
    const lampLum = relativeLuminance(lampRgb.r, lampRgb.g, lampRgb.b);
    const distanceFactor =
        decay === 0
            ? 1
            : Math.min(1, Math.pow(REFERENCE_BACKDROP_DISTANCE / Math.max(0.5, dist), decay));
    const effectiveLampLum = Math.min(
        1,
        Math.max(0, Number(intensity) || 0) * lampLum * distanceFactor
    );
    const lighter = Math.max(effectiveLampLum, bgLum);
    const darker = Math.min(effectiveLampLum, bgLum);
    return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Compute physically weighted telemetry for a lighting rig.
 * @param {Array<Object>} lights
 * @param {string} [backdropColor='#080810']
 * @returns {{
 *   lights: Array<Object>,
 *   enabledCount: number,
 *   keyLight: Object|null,
 *   fillLight: Object|null,
 *   keyToFillRatio: number|null,
 *   keyFillAngleSep: number|null,
 *   warmCount: number,
 *   coolCount: number,
 *   neutralCount: number,
 *   maxBackdropContrast: number,
 *   totalEffectiveIlluminance: number
 * }}
 */
export function computeRigTelemetry(lights = [], backdropColor = '#080810') {
    const sourceLights = Array.isArray(lights) ? lights : [];
    const safeBackdrop =
        typeof backdropColor === 'string' && backdropColor.trim()
            ? backdropColor.trim()
            : '#080810';
    const rigAngles = computeLightRigAngles(sourceLights);

    const enrichedLights = sourceLights.map((light, index) => {
        const hex = extractLightHex(light);
        const type = resolveLightType(light);
        const enabled = resolveLightEnabled(light);
        const intensity = Math.max(0, Number(light?.intensity) || 0);
        const position = light?.position || { x: 0, y: 0, z: 0 };
        const hsl = hexToHsl(hex);
        const oklch = hexToOklch(hex);
        const rig = rigAngles[index] || { angleDeg: 0, radiusNorm: 0 };
        const dist = distanceToSubject(position);
        const decay = getLightDecay(light);
        const effectiveIlluminance = computeEffectiveIlluminance(hex, intensity, dist, decay);
        const backdropContrast = computeEffectiveBackdropContrast(
            hex,
            intensity,
            dist,
            decay,
            safeBackdrop
        );
        const temperature = oklch.C < 0.03 ? 'neutral' : hueTemperature(hsl.h);

        return {
            id: resolveLightId(light, index),
            type,
            hex: hex.toUpperCase(),
            intensity,
            enabled,
            position,
            hsl,
            oklch,
            angleDeg: Math.round(rig.angleDeg),
            radiusNorm: Number((rig.radiusNorm || 0).toFixed(2)),
            distanceToSubject: Number(dist.toFixed(2)),
            decay,
            effectiveIlluminance: Number(effectiveIlluminance.toFixed(4)),
            temperature,
            backdropContrast: Number(backdropContrast.toFixed(2))
        };
    });

    const activeLights = enrichedLights.filter((l) => l.enabled !== false);
    const keyLight = activeLights.find((l) => l.type === 'key') || activeLights[0] || null;
    const fillLight =
        activeLights.find((l) => l !== keyLight && l.type === 'fill') ||
        activeLights.find((l) => l !== keyLight) ||
        null;

    const keyToFillRatio =
        keyLight &&
        fillLight &&
        fillLight !== keyLight &&
        fillLight.effectiveIlluminance > 1e-6 &&
        keyLight.effectiveIlluminance > 0
            ? Number((keyLight.effectiveIlluminance / fillLight.effectiveIlluminance).toFixed(2))
            : null;

    const keyFillAngleSep =
        keyLight && fillLight && fillLight !== keyLight
            ? Math.round(angularDeltaDeg(keyLight.angleDeg, fillLight.angleDeg))
            : null;

    let warmCount = 0;
    let coolCount = 0;
    let neutralCount = 0;
    for (const light of activeLights) {
        if (light.temperature === 'warm' || light.temperature === 'neutral-warm') {
            warmCount++;
        } else if (light.temperature === 'cool' || light.temperature === 'neutral-cool') {
            coolCount++;
        } else {
            neutralCount++;
        }
    }

    const maxBackdropContrast = activeLights.reduce(
        (max, l) => Math.max(max, l.backdropContrast),
        1
    );
    const totalEffectiveIlluminance = Number(
        activeLights.reduce((sum, l) => sum + l.effectiveIlluminance, 0).toFixed(4)
    );

    return {
        lights: enrichedLights,
        enabledCount: activeLights.length,
        keyLight,
        fillLight,
        keyToFillRatio,
        keyFillAngleSep,
        warmCount,
        coolCount,
        neutralCount,
        maxBackdropContrast: Number(maxBackdropContrast.toFixed(2)),
        totalEffectiveIlluminance
    };
}
