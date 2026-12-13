// color.js — Utilities for color conversion (HSL, OKLab, OKLCH), harmonies, contrast, Kelvin ramp, and rig geometry
// Synchronous, pure functions. No Three.js or DOM dependency.

import { clamp } from './math.js';
import { normalizeLanguage } from '../runtime.js';

function finiteOrZero(v) {
    return Number.isFinite(v) ? v : 0;
}

export function clamp01(v) {
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v));
}

export function clamp255(v) {
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(255, Math.round(v)));
}

export function normalizeHue(h) {
    if (!Number.isFinite(h)) return 0;
    return ((h % 360) + 360) % 360;
}

/**
 * Canonical 5-stop Kelvin-to-sRGB anchor ramp [1800K..10000K] shared by
 * Apartment lighting and Unity Bridge exports.
 * @type {Array<[number, [number, number, number]]>}
 */
export const KELVIN_STOPS = [
    [1800, [255, 158, 66]],
    [2700, [255, 201, 138]],
    [4000, [255, 241, 224]],
    [6500, [201, 224, 255]],
    [10000, [166, 200, 255]]
];

/**
 * Convert correlated color temperature in Kelvin to a 6-digit hex color string,
 * clamping inputs to [1800, 10000] (non-finite defaults to 4000K).
 * @param {number} kelvin
 * @returns {string}
 */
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
            return rgbToHex(r, g, b);
        }
    }
    return '#a6c8ff';
}

/**
 * Convert HSL to RGB
 * @param {number} h Hue 0-360
 * @param {number} s Saturation 0-1
 * @param {number} l Lightness 0-1
 * @returns {{r:number,g:number,b:number}} 0-255
 */
export function hslToRgb(h, s, l) {
    const hh = normalizeHue(h);
    const ss = finiteOrZero(s);
    const ll = finiteOrZero(l);
    const c = (1 - Math.abs(2 * ll - 1)) * ss;
    const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
    const m = ll - c / 2;
    let r = 0;
    let g = 0;
    let b = 0;
    if (hh < 60) {
        r = c;
        g = x;
        b = 0;
    } else if (hh < 120) {
        r = x;
        g = c;
        b = 0;
    } else if (hh < 180) {
        r = 0;
        g = c;
        b = x;
    } else if (hh < 240) {
        r = 0;
        g = x;
        b = c;
    } else if (hh < 300) {
        r = x;
        g = 0;
        b = c;
    } else {
        r = c;
        g = 0;
        b = x;
    }
    return {
        r: clamp255((r + m) * 255),
        g: clamp255((g + m) * 255),
        b: clamp255((b + m) * 255)
    };
}

/**
 * Convert RGB to HSL
 * @param {number} r 0-255
 * @param {number} g 0-255
 * @param {number} b 0-255
 * @returns {{h:number,s:number,l:number}}
 */
export function rgbToHsl(r, g, b) {
    r = finiteOrZero(r) / 255;
    g = finiteOrZero(g) / 255;
    b = finiteOrZero(b) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;
    const d = max - min;
    if (d !== 0) {
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r:
                h = (g - b) / d + (g < b ? 6 : 0);
                break;
            case g:
                h = (b - r) / d + 2;
                break;
            case b:
                h = (r - g) / d + 4;
                break;
        }
        h *= 60;
    }
    return {
        h: Math.round(h),
        s: Math.round(s * 100) / 100,
        l: Math.round(l * 100) / 100
    };
}

/**
 * Convert RGB to hex string
 * @param {number} r 0-255
 * @param {number} g 0-255
 * @param {number} b 0-255
 * @returns {string}
 */
export function rgbToHex(r, g, b) {
    const toHex = (n) => clamp255(n).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Convert hex to RGB
 * @param {string} hex
 * @returns {{r:number,g:number,b:number}|null}
 */
export function hexToRgb(hex) {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result
        ? {
              r: parseInt(result[1], 16),
              g: parseInt(result[2], 16),
              b: parseInt(result[3], 16)
          }
        : null;
}

/**
 * Convert hex to HSL
 * @param {string} hex
 * @returns {{h:number,s:number,l:number}}
 */
export function hexToHsl(hex) {
    const rgb = hexToRgb(hex);
    if (!rgb) return { h: 0, s: 0, l: 0 };
    return rgbToHsl(rgb.r, rgb.g, rgb.b);
}

/**
 * Convert HSL to hex
 * @param {number} h 0-360
 * @param {number} s 0-1
 * @param {number} l 0-1
 * @returns {string}
 */
export function hslToHex(h, s, l) {
    const rgb = hslToRgb(h, s, l);
    return rgbToHex(rgb.r, rgb.g, rgb.b);
}

/**
 * IEC 61966-2-1 sRGB transfer function (gamma to linear)
 * @param {number} c Normalized channel 0..1
 * @returns {number}
 */
export function srgbToLinear(c) {
    if (!Number.isFinite(c)) return 0;
    const sign = c < 0 ? -1 : 1;
    const abs = Math.abs(c);
    if (abs <= 0.04045) return c / 12.92;
    return sign * Math.pow((abs + 0.055) / 1.055, 2.4);
}

/**
 * IEC 61966-2-1 inverse sRGB transfer function (linear to gamma)
 * @param {number} c Linear channel 0..1
 * @returns {number}
 */
export function linearToSrgb(c) {
    if (!Number.isFinite(c)) return 0;
    const sign = c < 0 ? -1 : 1;
    const abs = Math.abs(c);
    if (abs <= 0.0031308) return 12.92 * c;
    return sign * (1.055 * Math.pow(abs, 1 / 2.4) - 0.055);
}

function oklabToLinearSrgbRaw(L, a, b) {
    const lVal = finiteOrZero(L);
    const aVal = finiteOrZero(a);
    const bVal = finiteOrZero(b);
    const l_ = lVal + 0.3963377774 * aVal + 0.2158037573 * bVal;
    const m_ = lVal - 0.1055613458 * aVal - 0.0638541728 * bVal;
    const s_ = lVal - 0.0894841775 * aVal - 1.291485548 * bVal;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    return {
        r: 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        g: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        b: -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
    };
}

function isLinearSrgbInGamut(rgb, eps = 1e-6) {
    return (
        rgb.r >= -eps &&
        rgb.r <= 1 + eps &&
        rgb.g >= -eps &&
        rgb.g <= 1 + eps &&
        rgb.b >= -eps &&
        rgb.b <= 1 + eps
    );
}

/**
 * Convert sRGB (0..255) to perceptual OKLab (Björn Ottosson / CSS Color 4)
 * @param {number} r 0-255
 * @param {number} g 0-255
 * @param {number} b 0-255
 * @returns {{L:number,a:number,b:number}}
 */
export function rgbToOklab(r, g, b) {
    const lr = srgbToLinear(finiteOrZero(r) / 255);
    const lg = srgbToLinear(finiteOrZero(g) / 255);
    const lb = srgbToLinear(finiteOrZero(b) / 255);

    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

    return {
        L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    };
}

function oklabToRgbWithScale(L, a, b) {
    const lVal = finiteOrZero(L);
    const aVal = finiteOrZero(a);
    const bVal = finiteOrZero(b);
    if (lVal <= 0) {
        const hasChroma = Math.hypot(aVal, bVal) > 1e-6;
        return { rgb: { r: 0, g: 0, b: 0 }, clipped: hasChroma, scale: 0 };
    }
    if (lVal >= 1) {
        const hasChroma = Math.hypot(aVal, bVal) > 1e-6;
        return { rgb: { r: 255, g: 255, b: 255 }, clipped: hasChroma, scale: 0 };
    }

    let linear = oklabToLinearSrgbRaw(lVal, aVal, bVal);
    let clipped = false;
    let scale = 1;
    if (!isLinearSrgbInGamut(linear, 0)) {
        clipped = true;
        let low = 0;
        let high = 1;
        for (let i = 0; i < 20; i++) {
            const mid = (low + high) * 0.5;
            const candidate = oklabToLinearSrgbRaw(lVal, aVal * mid, bVal * mid);
            if (isLinearSrgbInGamut(candidate, 0)) {
                low = mid;
                linear = candidate;
            } else {
                high = mid;
            }
        }
        scale = low;
        if (!isLinearSrgbInGamut(linear, 0)) {
            linear = oklabToLinearSrgbRaw(lVal, aVal * low, bVal * low);
        }
    }

    return {
        rgb: {
            r: clamp255(clamp01(linearToSrgb(clamp01(linear.r))) * 255),
            g: clamp255(clamp01(linearToSrgb(clamp01(linear.g))) * 255),
            b: clamp255(clamp01(linearToSrgb(clamp01(linear.b))) * 255)
        },
        clipped,
        scale
    };
}

/**
 * Convert OKLab to sRGB (0..255), bisecting chroma onto the sRGB gamut boundary if out of gamut
 * so perceptual lightness (L) and hue remain accurate.
 * @param {number} L 0..1
 * @param {number} a
 * @param {number} b
 * @returns {{r:number,g:number,b:number}}
 */
export function oklabToRgb(L, a, b) {
    return oklabToRgbWithScale(L, a, b).rgb;
}

/**
 * Convert OKLab to OKLCH
 * @param {number} L 0..1
 * @param {number} a
 * @param {number} b
 * @returns {{L:number,C:number,h:number}}
 */
export function oklabToOklch(L, a, b) {
    const lVal = finiteOrZero(L);
    const aVal = finiteOrZero(a);
    const bVal = finiteOrZero(b);
    const C = Math.hypot(aVal, bVal);
    const h = C < 1e-6 ? 0 : normalizeHue((Math.atan2(bVal, aVal) * 180) / Math.PI);
    return { L: lVal, C, h };
}

/**
 * Convert OKLCH to OKLab
 * @param {number} L 0..1
 * @param {number} C >= 0
 * @param {number} h degrees 0..360
 * @returns {{L:number,a:number,b:number}}
 */
export function oklchToOklab(L, C, h) {
    const lVal = finiteOrZero(L);
    const cVal = finiteOrZero(C);
    const rad = (normalizeHue(h) * Math.PI) / 180;
    return {
        L: lVal,
        a: cVal * Math.cos(rad),
        b: cVal * Math.sin(rad)
    };
}

/**
 * Convert sRGB (0..255) to OKLCH
 * @param {number} r 0-255
 * @param {number} g 0-255
 * @param {number} b 0-255
 * @returns {{L:number,C:number,h:number}}
 */
export function rgbToOklch(r, g, b) {
    const lab = rgbToOklab(r, g, b);
    return oklabToOklch(lab.L, lab.a, lab.b);
}

/**
 * Convert OKLCH to sRGB (0..255) with gamut-safe chroma bisection
 * @param {number} L 0..1
 * @param {number} C >= 0
 * @param {number} h degrees 0..360
 * @returns {{r:number,g:number,b:number}}
 */
export function oklchToRgb(L, C, h) {
    const lab = oklchToOklab(L, Math.max(0, finiteOrZero(C)), h);
    return oklabToRgb(lab.L, lab.a, lab.b);
}

/**
 * Convert hex color to OKLCH
 * @param {string} hex
 * @returns {{L:number,C:number,h:number}}
 */
export function hexToOklch(hex) {
    const rgb = hexToRgb(hex);
    if (!rgb) return { L: 0, C: 0, h: 0 };
    return rgbToOklch(rgb.r, rgb.g, rgb.b);
}

/**
 * Convert OKLCH to gamut-safe hex string along with sRGB gamut clipping info
 * @param {number} L 0..1
 * @param {number} C >= 0
 * @param {number} h degrees 0..360
 * @returns {{hex:string,clipped:boolean,achievedC:number}}
 */
export function oklchToHexWithGamut(L, C, h) {
    const cVal = Math.max(0, finiteOrZero(C));
    const lab = oklchToOklab(L, cVal, h);
    const { rgb, clipped, scale } = oklabToRgbWithScale(lab.L, lab.a, lab.b);
    return {
        hex: rgbToHex(rgb.r, rgb.g, rgb.b),
        clipped,
        achievedC: cVal * scale
    };
}

/**
 * Convert OKLCH to gamut-safe hex string
 * @param {number} L 0..1
 * @param {number} C >= 0
 * @param {number} h degrees 0..360
 * @returns {string}
 */
export function oklchToHex(L, C, h) {
    const rgb = oklchToRgb(L, C, h);
    return rgbToHex(rgb.r, rgb.g, rgb.b);
}

/**
 * Format a hex color as a CSS Color 4 OKLCH string, e.g. "oklch(62.8% 0.258 29.2deg)"
 * @param {string} hex
 * @returns {string}
 */
export function hexToCssOklch(hex) {
    const { L, C, h } = hexToOklch(hex);
    const lPct = (clamp01(L) * 100).toFixed(1);
    const cVal = Math.max(0, finiteOrZero(C)).toFixed(3);
    const hDeg = normalizeHue(h).toFixed(1);
    return `oklch(${lPct}% ${cVal} ${hDeg}deg)`;
}

/**
 * Get complementary hue (opposite on the wheel)
 * @param {number} hue 0-360
 * @returns {number} 0-360
 */
export function complementaryHue(hue) {
    return (hue + 180) % 360;
}

/**
 * Get analogous hues
 * @param {number} hue 0-360
 * @param {number} step degrees between analogous colors, default 30
 * @returns {number[]}
 */
export function analogousHues(hue, step = 30) {
    return [(hue - step + 360) % 360, hue, (hue + step) % 360];
}

/**
 * Get triadic hues
 * @param {number} hue 0-360
 * @returns {number[]}
 */
export function triadicHues(hue) {
    return [hue, (hue + 120) % 360, (hue + 240) % 360];
}

/**
 * Get split-complementary hues
 * @param {number} hue 0-360
 * @param {number} split degrees from exact complement, default 30
 * @returns {number[]}
 */
export function splitComplementaryHues(hue, split = 30) {
    const comp = complementaryHue(hue);
    return [hue, (comp - split + 360) % 360, (comp + split) % 360];
}

/**
 * Get tetradic hues (rectangle)
 * @param {number} hue 0-360
 * @param {number} offset default 60
 * @returns {number[]}
 */
export function tetradicHues(hue, offset = 60) {
    return [hue, (hue + offset) % 360, (hue + 180) % 360, (hue + 180 + offset) % 360];
}

/**
 * Return normalized harmony hue angles (0..360) for a given harmony type or custom angle offsets
 * @param {number} baseHue
 * @param {string} type 'complementary' | 'analogous' | 'triadic' | 'split' | 'tetradic' | 'monochromatic'
 * @param {number[]|null} customAngles Optional relative angle offsets in degrees
 * @returns {number[]}
 */
export function getHarmonyHues(baseHue, type, customAngles = null) {
    const base = normalizeHue(baseHue);
    if (Array.isArray(customAngles) && customAngles.length > 0) {
        return customAngles.map((offset) => normalizeHue(base + offset));
    }

    let hues;
    switch (type) {
        case 'complementary':
            hues = [base, complementaryHue(base)];
            break;
        case 'analogous':
            hues = analogousHues(base);
            break;
        case 'triadic':
            hues = triadicHues(base);
            break;
        case 'split':
            hues = splitComplementaryHues(base);
            break;
        case 'tetradic':
            hues = tetradicHues(base);
            break;
        case 'monochromatic':
        case 'mono':
            hues = [base];
            break;
        default:
            hues = [base];
    }
    return hues.map(normalizeHue);
}

/**
 * Compute harmony colors from a base hue (HSL)
 * @param {number} baseHue
 * @param {string} type 'complementary' | 'analogous' | 'triadic' | 'split' | 'tetradic'
 * @param {number} s saturation 0-1
 * @param {number} l lightness 0-1
 * @returns {string[]} array of hex colors
 */
export function getHarmonyColors(baseHue, type, s = 0.7, l = 0.5) {
    const hues = getHarmonyHues(baseHue, type);
    return hues.map((h) => hslToHex(h, s, l));
}

/**
 * Compute harmony colors in perceptual OKLCH at uniform lightness and chroma
 * @param {number} baseHue
 * @param {string} type
 * @param {number} C chroma (default 0.16)
 * @param {number} L lightness (default 0.68)
 * @returns {string[]} array of hex colors
 */
export function getHarmonyColorsOklch(baseHue, type, C = 0.16, L = 0.68) {
    const hues = getHarmonyHues(baseHue, type);
    return hues.map((h) => oklchToHex(L, C, h));
}

/**
 * Normalize 3D light (x, z) positions into top-down polar rig coordinates for diagram overlays.
 * Supports both preset light configs and Three.js Light instances.
 * @param {Array} lights
 * @returns {Array<{id:string,type:string,label:string|object,angleDeg:number,radiusNorm:number,color:string,intensity:number,enabled:boolean}>}
 */
export function computeLightRigAngles(lights = []) {
    if (!Array.isArray(lights)) return [];
    const maxRadius = 4;

    return lights.map((light, index) => {
        const id = light.id || light.userData?.key || light.name || `light-${index}`;
        const type = light.userData?.type || light.type || 'point';
        const label = light.userData?.displayName || light.name || id;
        const pos = light.position || { x: 0, y: 0, z: 0 };
        const x = Number(pos.x) || 0;
        const z = Number(pos.z) || 0;
        const dist = Math.hypot(x, z);
        const radiusNorm = Math.min(1, dist / maxRadius);
        const angleDeg = dist < 1e-6 ? 0 : normalizeHue((Math.atan2(x, -z) * 180) / Math.PI);

        let color = '#ffffff';
        if (typeof light.color === 'string') {
            color = light.color;
        } else if (light.color && typeof light.color.getHexString === 'function') {
            color = `#${light.color.getHexString()}`;
        }

        const intensity = typeof light.intensity === 'number' ? light.intensity : 1;
        const enabled =
            light.userData?.enabled !== undefined
                ? Boolean(light.userData.enabled)
                : light.visible !== undefined
                  ? Boolean(light.visible)
                  : light.enabled !== false;

        return {
            id,
            type,
            label,
            angleDeg,
            radiusNorm,
            color,
            intensity,
            enabled
        };
    });
}

/**
 * Calculate relative luminance for WCAG contrast
 * @param {number} r 0-255
 * @param {number} g 0-255
 * @param {number} b 0-255
 * @returns {number}
 */
export function relativeLuminance(r, g, b) {
    const [rs, gs, bs] = [r, g, b].map((c) => {
        const v = finiteOrZero(c) / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * WCAG contrast ratio between two hex colors
 * @param {string} hex1
 * @param {string} hex2
 * @returns {number} 1-21
 */
export function contrastRatio(hex1, hex2) {
    const rgb1 = hexToRgb(hex1);
    const rgb2 = hexToRgb(hex2);
    if (!rgb1 || !rgb2) return 1;
    const l1 = relativeLuminance(rgb1.r, rgb1.g, rgb1.b);
    const l2 = relativeLuminance(rgb2.r, rgb2.g, rgb2.b);
    const lighter = Math.max(l1, l2);
    const darker = Math.min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Get temperature label from hue
 * @param {number} hue 0-360
 * @returns {string} 'warm' | 'cool' | 'neutral'
 */
export function hueTemperature(hue) {
    const h = normalizeHue(hue);
    if (h >= 330 || h <= 30) return 'warm';
    if (h >= 90 && h <= 150) return 'cool';
    if (h >= 210 && h <= 270) return 'cool';
    if (h >= 30 && h <= 90) return 'neutral-warm';
    if (h >= 150 && h <= 210) return 'neutral-cool';
    return 'neutral';
}

function closestCircularHueName(hue, list) {
    const h = normalizeHue(hue);
    let best = list[0];
    let bestDist = Infinity;
    for (const item of list) {
        const dist = Math.abs(((h - item[0] + 540) % 360) - 180);
        if (dist < bestDist) {
            bestDist = dist;
            best = item;
        }
    }
    return best[1];
}

const HSL_HUE_NAMES = {
    es: [
        [0, 'Rojo'],
        [30, 'Naranja'],
        [60, 'Amarillo'],
        [90, 'Verde lima'],
        [120, 'Verde'],
        [150, 'Verde mar'],
        [180, 'Cian'],
        [210, 'Azul cielo'],
        [240, 'Azul'],
        [270, 'Violeta'],
        [300, 'Magenta'],
        [330, 'Rosa']
    ],
    en: [
        [0, 'Red'],
        [30, 'Orange'],
        [60, 'Yellow'],
        [90, 'Lime'],
        [120, 'Green'],
        [150, 'Sea Green'],
        [180, 'Cyan'],
        [210, 'Sky Blue'],
        [240, 'Blue'],
        [270, 'Violet'],
        [300, 'Magenta'],
        [330, 'Pink']
    ]
};

const OKLCH_HUE_NAMES = {
    es: [
        [27, 'Rojo'],
        [60, 'Naranja'],
        [105, 'Amarillo'],
        [130, 'Verde lima'],
        [145, 'Verde'],
        [170, 'Verde mar'],
        [195, 'Cian'],
        [230, 'Azul cielo'],
        [264, 'Azul'],
        [295, 'Violeta'],
        [328, 'Magenta'],
        [358, 'Rosa']
    ],
    en: [
        [27, 'Red'],
        [60, 'Orange'],
        [105, 'Yellow'],
        [130, 'Lime'],
        [145, 'Green'],
        [170, 'Sea Green'],
        [195, 'Cyan'],
        [230, 'Sky Blue'],
        [264, 'Blue'],
        [295, 'Violet'],
        [328, 'Magenta'],
        [358, 'Pink']
    ]
};

/**
 * Get a perceptual named color from an OKLCH hue angle (0-360)
 * @param {number} hue 0-360
 * @param {string} lang 'es' | 'en' (or BCP-47 tags like 'en-US')
 * @returns {string}
 */
export function oklchHueName(hue, lang = 'es') {
    const normalized = normalizeLanguage(lang);
    return closestCircularHueName(hue, OKLCH_HUE_NAMES[normalized] || OKLCH_HUE_NAMES.es);
}

/**
 * Get a nice named color from hue (for labels), supporting HSL and OKLCH spaces
 * @param {number} hue 0-360
 * @param {string} lang 'es' | 'en' (or BCP-47 tags like 'en-US')
 * @param {string} space 'hsl' | 'oklch'
 * @returns {string}
 */
export function hueName(hue, lang = 'es', space = 'hsl') {
    const normalized = normalizeLanguage(lang);
    if (String(space).toLowerCase() === 'oklch') {
        return oklchHueName(hue, normalized);
    }
    return closestCircularHueName(hue, HSL_HUE_NAMES[normalized] || HSL_HUE_NAMES.es);
}
