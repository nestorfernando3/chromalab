// cvd.js — Linear-light Color Vision Deficiency (Viénot 1999 / Machado 2009) & ITU-R BT.709 Monochrome simulation
// Zero DOM / Three.js dependencies. Testable directly in Node.

import { srgbToLinear, linearToSrgb, hexToRgb, rgbToHex } from './color.js';

export const CVD_MODES = ['normal', 'protanopia', 'deuteranopia', 'tritanopia', 'monochrome'];

/**
 * 5x4 SVG feColorMatrix coefficients in linear-RGB (color-interpolation-filters="linearRGB"):
 * - protanopia & deuteranopia: Viénot, Brettel & Mollon (1999)
 * - tritanopia: Machado, Oliveira & Fernandes (2009)
 * - monochrome: ITU-R BT.709 relative luminance
 * @type {Record<string, number[]>}
 */
export const CVD_MATRICES = {
    normal: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0],
    protanopia: [
        0.152286, 1.052583, -0.204868, 0, 0, 0.114503, 0.786281, 0.099216, 0, 0, -0.003882,
        -0.048116, 1.051998, 0, 0, 0, 0, 0, 1, 0
    ],
    deuteranopia: [
        0.367322, 0.860646, -0.227968, 0, 0, 0.280085, 0.672501, 0.047413, 0, 0, -0.01182, 0.04294,
        0.968881, 0, 0, 0, 0, 0, 1, 0
    ],
    tritanopia: [
        1.255528, -0.076749, -0.178779, 0, 0, -0.078411, 0.930809, 0.147602, 0, 0, 0.004733,
        0.691367, 0.3039, 0, 0, 0, 0, 0, 1, 0
    ],
    monochrome: [
        0.2126, 0.7152, 0.0722, 0, 0, 0.2126, 0.7152, 0.0722, 0, 0, 0.2126, 0.7152, 0.0722, 0, 0, 0,
        0, 0, 1, 0
    ]
};

/**
 * Return the SVG <feColorMatrix values="..."> string for a given CVD mode
 * @param {string} mode
 * @returns {string}
 */
export function getCvdFilterValues(mode) {
    const matrix = CVD_MATRICES[mode] || CVD_MATRICES.normal;
    return matrix.join(' ');
}

function clamp01(v) {
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v));
}

function clamp255(v) {
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Simulate linear-light CVD or BT.709 monochrome luminance on an sRGB color (0..255).
 * Linearizes sRGB via srgbToLinear, applies the linear-RGB matrix, and re-encodes via linearToSrgb.
 * @param {number} r 0-255
 * @param {number} g 0-255
 * @param {number} b 0-255
 * @param {string} mode 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia' | 'monochrome'
 * @returns {{r:number,g:number,b:number}}
 */
export function simulateCvdRgb(r, g, b, mode = 'normal') {
    const rr = Number.isFinite(r) ? r : 0;
    const gg = Number.isFinite(g) ? g : 0;
    const bb = Number.isFinite(b) ? b : 0;
    const m = CVD_MATRICES[mode];
    if (mode === 'normal' || !m) {
        return { r: clamp255(rr), g: clamp255(gg), b: clamp255(bb) };
    }

    const lr = srgbToLinear(clamp01(rr / 255));
    const lg = srgbToLinear(clamp01(gg / 255));
    const lb = srgbToLinear(clamp01(bb / 255));

    const outLr = clamp01(m[0] * lr + m[1] * lg + m[2] * lb + m[4]);
    const outLg = clamp01(m[5] * lr + m[6] * lg + m[7] * lb + m[9]);
    const outLb = clamp01(m[10] * lr + m[11] * lg + m[12] * lb + m[14]);

    return {
        r: clamp255(clamp01(linearToSrgb(outLr)) * 255),
        g: clamp255(clamp01(linearToSrgb(outLg)) * 255),
        b: clamp255(clamp01(linearToSrgb(outLb)) * 255)
    };
}

/**
 * Simulate linear-light CVD or BT.709 monochrome luminance on a hex color string.
 * @param {string} hex
 * @param {string} mode 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia' | 'monochrome'
 * @returns {string}
 */
export function simulateCvdHex(hex, mode = 'normal') {
    const rgb = hexToRgb(hex);
    if (!rgb) return '#000000';
    const sim = simulateCvdRgb(rgb.r, rgb.g, rgb.b, mode);
    return rgbToHex(sim.r, sim.g, sim.b);
}
