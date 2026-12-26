// cvd.js — Linear-light Color Vision Deficiency (Viénot 1999 / Machado 2009) & ITU-R BT.709 Monochrome simulation
// Zero DOM / Three.js dependencies. Testable directly in Node.

import { clamp01, clamp255, srgbToLinear, linearToSrgb, hexToRgb, rgbToHex } from './color.js';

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

const LINEAR_LUT_MAX = 4096;
let srgbToLinearLut = null;
let linearToSrgbLut = null;

function ensureCvdLuts() {
    if (!srgbToLinearLut) {
        srgbToLinearLut = new Float32Array(256);
        for (let i = 0; i < 256; i++) {
            srgbToLinearLut[i] = srgbToLinear(i / 255);
        }
    }
    if (!linearToSrgbLut) {
        linearToSrgbLut = new Uint8Array(LINEAR_LUT_MAX + 1);
        for (let i = 0; i <= LINEAR_LUT_MAX; i++) {
            linearToSrgbLut[i] = clamp255(clamp01(linearToSrgb(i / LINEAR_LUT_MAX)) * 255);
        }
    }
    return { srgbToLinearLut, linearToSrgbLut };
}

/**
 * Apply linear-light CVD or BT.709 monochrome transform in-place to an ImageData-like
 * `{ data: Uint8ClampedArray }` buffer using zero-allocation precomputed LUTs.
 * @param {{ data: Uint8ClampedArray }} imgData
 * @param {string} mode
 * @returns {boolean} true when pixels were transformed
 */
export function applyCvdToImageData(imgData, mode = 'normal') {
    if (!imgData?.data || !mode || mode === 'normal') return false;
    const m = CVD_MATRICES[mode];
    if (!m) return false;

    const data = imgData.data;
    const { srgbToLinearLut: toLin, linearToSrgbLut: toSrgb } = ensureCvdLuts();
    const m0 = m[0];
    const m1 = m[1];
    const m2 = m[2];
    const m4 = m[4];
    const m5 = m[5];
    const m6 = m[6];
    const m7 = m[7];
    const m9 = m[9];
    const m10 = m[10];
    const m11 = m[11];
    const m12 = m[12];
    const m14 = m[14];

    for (let i = 0; i < data.length; i += 4) {
        const lr = toLin[data[i]];
        const lg = toLin[data[i + 1]];
        const lb = toLin[data[i + 2]];

        let outLr = m0 * lr + m1 * lg + m2 * lb + m4;
        let outLg = m5 * lr + m6 * lg + m7 * lb + m9;
        let outLb = m10 * lr + m11 * lg + m12 * lb + m14;

        if (outLr < 0) outLr = 0;
        else if (outLr > 1) outLr = 1;
        if (outLg < 0) outLg = 0;
        else if (outLg > 1) outLg = 1;
        if (outLb < 0) outLb = 0;
        else if (outLb > 1) outLb = 1;

        data[i] = toSrgb[(outLr * LINEAR_LUT_MAX + 0.5) | 0];
        data[i + 1] = toSrgb[(outLg * LINEAR_LUT_MAX + 0.5) | 0];
        data[i + 2] = toSrgb[(outLb * LINEAR_LUT_MAX + 0.5) | 0];
    }
    return true;
}
