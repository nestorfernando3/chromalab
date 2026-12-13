// math.js — Pure, zero-dependency math & deterministic PRNG helpers.
// Safe in both Node and browser environments.

/**
 * Clamp a numeric value to the closed interval [min, max].
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

/**
 * Cubic ease-out curve on [0, 1]: `1 - (1 - t)^3`.
 * Clamps `t` to [0, 1] before evaluation.
 * @param {number} t
 * @returns {number}
 */
export function easeOutCubic(t) {
    const c = clamp(t, 0, 1);
    return 1 - Math.pow(1 - c, 3);
}

/**
 * Deterministic 32-bit PRNG (Mulberry32) yielding floats in [0, 1).
 * @param {number} seed
 * @returns {() => number}
 */
export function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
