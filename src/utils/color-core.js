// color-core.js — Lightweight shared color primitives: Kelvin ramp, HSL conversion, and harmony angles
// Synchronous, pure functions. No Three.js, DOM, OKLCH, WCAG, or runtime i18n dependency.

import { clamp } from './math.js';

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
 * Canonical 5-stop D65-referenced Planckian Kelvin-to-sRGB anchor ramp [1800K..10000K]
 * shared by Apartment lighting, CSS Kelvin tracks, and Unity Bridge exports.
 * Peak-normalized (`max(R, G, B) = 255`) so intermediate temperatures avoid flux dips.
 * @type {Array<[number, [number, number, number]]>}
 */
export const KELVIN_STOPS = [
    [1800, [255, 126, 0]],
    [2700, [255, 167, 87]],
    [4000, [255, 206, 166]],
    [6500, [255, 254, 250]],
    [10000, [202, 218, 255]]
];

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
 * Convert correlated color temperature in Kelvin to peak-normalized sRGB [0..255]
 * using a D65-referenced Planckian blackbody curve (`max(R, G, B) === 255` across [1800K..10000K];
 * 6500K ≈ neutral daylight `#fffefa`, non-finite defaults to 4000K).
 * @param {number} kelvin
 * @returns {{r:number,g:number,b:number}}
 */
export function kelvinToRgb(kelvin) {
    const num = Number(kelvin);
    const k = clamp(Number.isFinite(num) ? num : 4000, 1800, 10000);
    const t = k / 100;

    let r;
    let g;
    let b;

    if (t <= 66) {
        r = 255;
        g = 99.4708025861 * Math.log(t) - 161.1195681661;
        b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    } else {
        r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
        g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
        b = 255;
    }

    return {
        r: clamp255(r),
        g: clamp255(g),
        b: clamp255(b)
    };
}

/**
 * Convert correlated color temperature in Kelvin to a 6-digit hex color string,
 * clamping inputs to [1800, 10000] (non-finite defaults to 4000K).
 * @param {number} kelvin
 * @returns {string}
 */
export function kelvinToHex(kelvin) {
    const { r, g, b } = kelvinToRgb(kelvin);
    return rgbToHex(r, g, b);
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
