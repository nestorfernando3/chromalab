// cvd.js — Pure Color Vision Deficiency (Viénot/Brettel) & ITU-R BT.709 Monochrome simulation
// Zero DOM / Three.js dependencies. Testable directly in Node.

export const CVD_MODES = ['normal', 'protanopia', 'deuteranopia', 'tritanopia', 'monochrome'];

/**
 * 5x4 SVG feColorMatrix coefficients (Viénot/Brettel CVD + ITU-R BT.709 luminance monochrome)
 * @type {Record<string, number[]>}
 */
export const CVD_MATRICES = {
    normal: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0],
    protanopia: [
        0.567, 0.433, 0, 0, 0, 0.558, 0.442, 0, 0, 0, 0, 0.242, 0.758, 0, 0, 0, 0, 0, 1, 0
    ],
    deuteranopia: [0.625, 0.375, 0, 0, 0, 0.7, 0.3, 0, 0, 0, 0, 0.3, 0.7, 0, 0, 0, 0, 0, 1, 0],
    tritanopia: [0.95, 0.05, 0, 0, 0, 0, 0.433, 0.567, 0, 0, 0, 0.475, 0.525, 0, 0, 0, 0, 0, 1, 0],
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

function clamp255(v) {
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Simulate CVD or monochrome luminance on an sRGB color (0..255)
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
    const m = CVD_MATRICES[mode] || CVD_MATRICES.normal;
    if (mode === 'normal' || !CVD_MATRICES[mode]) {
        return { r: clamp255(rr), g: clamp255(gg), b: clamp255(bb) };
    }
    return {
        r: clamp255(m[0] * rr + m[1] * gg + m[2] * bb + m[4] * 255),
        g: clamp255(m[5] * rr + m[6] * gg + m[7] * bb + m[9] * 255),
        b: clamp255(m[10] * rr + m[11] * gg + m[12] * bb + m[14] * 255)
    };
}
