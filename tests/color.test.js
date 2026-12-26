import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { clamp, easeOutCubic, mulberry32 } from '../src/utils/math.js';
import * as colorCore from '../src/utils/color-core.js';
import * as colorFull from '../src/utils/color.js';
import {
    clamp01,
    clamp255,
    normalizeHue,
    KELVIN_STOPS,
    kelvinToRgb,
    kelvinToHex,
    hslToRgb,
    rgbToHsl,
    hexToRgb,
    rgbToHex,
    hslToHex,
    hexToHsl,
    complementaryHue,
    analogousHues,
    triadicHues,
    getHarmonyColors,
    contrastRatio,
    hueTemperature,
    hueName,
    oklchHueName
} from '../src/utils/color.js';

describe('color utilities', () => {
    describe('hslToRgb and rgbToHsl', () => {
        it('converts red', () => {
            expect(hslToRgb(0, 1, 0.5)).toEqual({ r: 255, g: 0, b: 0 });
        });

        it('converts green', () => {
            expect(hslToRgb(120, 1, 0.5)).toEqual({ r: 0, g: 255, b: 0 });
        });

        it('converts blue', () => {
            expect(hslToRgb(240, 1, 0.5)).toEqual({ r: 0, g: 0, b: 255 });
        });

        it('round-trips red', () => {
            const rgb = hslToRgb(0, 1, 0.5);
            const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
            expect(hsl.h).toBe(0);
            expect(hsl.s).toBe(1);
            expect(hsl.l).toBe(0.5);
        });

        it('round-trips a mid-tone color', () => {
            const original = { h: 200, s: 0.75, l: 0.45 };
            const rgb = hslToRgb(original.h, original.s, original.l);
            const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
            expect(hsl.h).toBeCloseTo(original.h, 0);
            expect(hsl.s).toBeCloseTo(original.s, 2);
            expect(hsl.l).toBeCloseTo(original.l, 2);
        });
    });

    describe('hexToRgb and rgbToHex', () => {
        it('converts red hex to rgb', () => {
            expect(hexToRgb('#ff0000')).toEqual({ r: 255, g: 0, b: 0 });
        });

        it('converts rgb to hex', () => {
            expect(rgbToHex(255, 0, 0)).toBe('#ff0000');
        });

        it('handles short hex', () => {
            expect(hexToRgb('#f00')).toBeNull();
        });

        it('round-trips a color', () => {
            const hex = rgbToHex(42, 128, 200);
            expect(hexToRgb(hex)).toEqual({ r: 42, g: 128, b: 200 });
        });
    });

    describe('hslToHex and hexToHsl', () => {
        it('converts red hsl to hex', () => {
            expect(hslToHex(0, 1, 0.5)).toBe('#ff0000');
        });

        it('converts red hex to hsl', () => {
            expect(hexToHsl('#ff0000')).toEqual({ h: 0, s: 1, l: 0.5 });
        });

        it('round-trips a color', () => {
            const original = { h: 150, s: 0.6, l: 0.4 };
            const hex = hslToHex(original.h, original.s, original.l);
            const hsl = hexToHsl(hex);
            expect(hsl.h).toBeCloseTo(original.h, 0);
            expect(hsl.s).toBeCloseTo(original.s, 2);
            expect(hsl.l).toBeCloseTo(original.l, 2);
        });
    });

    describe('harmony functions', () => {
        it('returns complementary hue', () => {
            expect(complementaryHue(0)).toBe(180);
            expect(complementaryHue(200)).toBe(20);
        });

        it('returns analogous hues', () => {
            expect(analogousHues(0)).toEqual([330, 0, 30]);
            expect(analogousHues(200, 15)).toEqual([185, 200, 215]);
        });

        it('returns triadic hues', () => {
            expect(triadicHues(0)).toEqual([0, 120, 240]);
            expect(triadicHues(60)).toEqual([60, 180, 300]);
        });
    });

    describe('getHarmonyColors', () => {
        it('returns 2 colors for complementary', () => {
            expect(getHarmonyColors(0, 'complementary')).toHaveLength(2);
        });

        it('returns 3 colors for analogous', () => {
            expect(getHarmonyColors(0, 'analogous')).toHaveLength(3);
        });

        it('returns 3 colors for triadic', () => {
            expect(getHarmonyColors(0, 'triadic')).toHaveLength(3);
        });

        it('returns 3 colors for split', () => {
            expect(getHarmonyColors(0, 'split')).toHaveLength(3);
        });

        it('returns 4 colors for tetradic', () => {
            expect(getHarmonyColors(0, 'tetradic')).toHaveLength(4);
        });

        it('returns hex strings', () => {
            const colors = getHarmonyColors(120, 'complementary');
            expect(colors[0]).toMatch(/^#[0-9a-f]{6}$/i);
        });
    });

    describe('contrastRatio', () => {
        it('returns ~21 for black and white', () => {
            expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1);
        });

        it('returns 1 for identical colors', () => {
            expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 2);
        });

        it('returns a higher value for light vs dark gray', () => {
            expect(contrastRatio('#aaaaaa', '#444444')).toBeGreaterThan(4);
        });
    });

    describe('hueTemperature', () => {
        it('identifies warm hues', () => {
            expect(hueTemperature(0)).toBe('warm');
            expect(hueTemperature(20)).toBe('warm');
        });

        it('identifies cool hues', () => {
            expect(hueTemperature(120)).toBe('cool');
            expect(hueTemperature(240)).toBe('cool');
        });

        it('identifies neutral ranges', () => {
            expect(hueTemperature(60)).toBe('neutral-warm');
            expect(hueTemperature(180)).toBe('neutral-cool');
            expect(hueTemperature(300)).toBe('neutral');
        });
    });

    describe('hueName', () => {
        it('returns Spanish names by default', () => {
            expect(hueName(0)).toBe('Rojo');
            expect(hueName(60)).toBe('Amarillo');
        });

        it('returns English names when requested', () => {
            expect(hueName(0, 'en')).toBe('Red');
            expect(hueName(60, 'en')).toBe('Yellow');
        });

        it('falls back to Spanish for unknown languages', () => {
            expect(hueName(0, 'fr')).toBe('Rojo');
        });

        it('normalizes language tags like en-US and EN', () => {
            expect(hueName(0, 'en-US')).toBe('Red');
            expect(hueName(60, 'EN')).toBe('Yellow');
            expect(hueName(240, 'es-CO')).toBe('Azul');
        });

        it('wraps 359° to Red instead of Pink', () => {
            expect(hueName(359, 'en')).toBe('Red');
            expect(hueName(359, 'es')).toBe('Rojo');
            expect(hueName(330, 'en')).toBe('Pink');
        });

        it('supports perceptual OKLCH hue naming via oklchHueName and space parameter', () => {
            expect(oklchHueName(29, 'en')).toBe('Red');
            expect(oklchHueName(60, 'en')).toBe('Orange');
            expect(oklchHueName(109, 'en')).toBe('Yellow');
            expect(oklchHueName(109, 'es')).toBe('Amarillo');
            expect(oklchHueName(195, 'en')).toBe('Cyan');
            expect(oklchHueName(264, 'en')).toBe('Blue');
            expect(oklchHueName(0, 'en')).toBe('Pink');
            expect(hueName(109, 'en', 'oklch')).toBe('Yellow');
            expect(hueName(60, 'es', 'oklch')).toBe('Naranja');
        });
    });

    describe('normalizeHue, clamp01, clamp255', () => {
        it('normalizes positive, negative, >360, and non-finite hues to [0, 360)', () => {
            expect(normalizeHue(0)).toBe(0);
            expect(normalizeHue(360)).toBe(0);
            expect(normalizeHue(-30)).toBe(330);
            expect(normalizeHue(750)).toBe(30);
            expect(normalizeHue(NaN)).toBe(0);
            expect(normalizeHue(Infinity)).toBe(0);
            expect(normalizeHue(-Infinity)).toBe(0);
        });

        it('clamps unit and 8-bit channels safely including non-finite values', () => {
            expect(clamp01(-0.5)).toBe(0);
            expect(clamp01(0.42)).toBe(0.42);
            expect(clamp01(1.5)).toBe(1);
            expect(clamp01(NaN)).toBe(0);
            expect(clamp01(Infinity)).toBe(0);

            expect(clamp255(-10)).toBe(0);
            expect(clamp255(127.6)).toBe(128);
            expect(clamp255(300)).toBe(255);
            expect(clamp255(NaN)).toBe(0);
            expect(clamp255(-Infinity)).toBe(0);
        });
    });

    describe('KELVIN_STOPS and kelvinToHex', () => {
        it('exposes the 5 canonical Kelvin anchor stops [1800, 2700, 4000, 6500, 10000]', () => {
            expect(KELVIN_STOPS.map(([k]) => k)).toEqual([1800, 2700, 4000, 6500, 10000]);
        });

        it('maps exact D65-referenced Planckian Kelvin stops, clamps bounds, avoids 5000K flux dip, and handles non-finite inputs', () => {
            expect(kelvinToHex(1800)).toBe('#ff7e00');
            expect(kelvinToHex(2700)).toBe('#ffa757');
            expect(kelvinToHex(4000)).toBe('#ffcea6');
            expect(kelvinToHex(6500)).toBe('#fffefa');
            expect(kelvinToHex(10000)).toBe('#cadaff');

            // Clamped outside [1800, 10000]
            expect(kelvinToHex(900)).toBe('#ff7e00');
            expect(kelvinToHex(20000)).toBe('#cadaff');

            // Smooth continuous Planckian midpoints (peak-normalized max(R,G,B) === 255)
            expect(kelvinToHex(3350)).toBe('#ffbc84');
            expect(kelvinToHex(5000)).toBe('#ffe4ce');
            for (let k = 1800; k <= 10000; k += 200) {
                const { r, g, b } = kelvinToRgb(k);
                expect(Math.max(r, g, b)).toBe(255);
            }

            // Non-finite falls back to 4000K warm-neutral
            expect(kelvinToHex(NaN)).toBe('#ffcea6');
            expect(kelvinToHex(undefined)).toBe('#ffcea6');
            expect(kelvinToHex(Infinity)).toBe('#ffcea6');
        });
    });
});

describe('math utilities (src/utils/math.js)', () => {
    it('clamp bounds values to [min, max]', () => {
        expect(clamp(5, 0, 10)).toBe(5);
        expect(clamp(-3, 0, 10)).toBe(0);
        expect(clamp(15, 0, 10)).toBe(10);
        expect(clamp(0, 0, 10)).toBe(0);
        expect(clamp(10, 0, 10)).toBe(10);
    });

    it('easeOutCubic computes 1 - (1 - t)^3 and clamps t to [0, 1]', () => {
        expect(easeOutCubic(0)).toBe(0);
        expect(easeOutCubic(1)).toBe(1);
        expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 10);
        expect(easeOutCubic(-0.5)).toBe(0);
        expect(easeOutCubic(1.5)).toBe(1);
    });

    it('mulberry32 produces the exact deterministic PRNG sequence for seed 42', () => {
        const rngA = mulberry32(42);
        const rngB = mulberry32(42);
        const seqA = [rngA(), rngA(), rngA()];
        const seqB = [rngB(), rngB(), rngB()];

        expect(seqA).toEqual(seqB);
        expect(seqA).toEqual([0.6011037519201636, 0.44829055899754167, 0.8524657934904099]);

        const rngOther = mulberry32(99);
        expect(rngOther()).not.toBe(seqA[0]);
        for (let i = 0; i < 20; i++) {
            const v = rngOther();
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(1);
        }
    });
});

describe('color-core split (src/utils/color-core.js)', () => {
    it('exports core Kelvin and HSL harmony primitives and re-exports them identically from src/utils/color.js', () => {
        const coreExports = [
            'clamp01',
            'clamp255',
            'normalizeHue',
            'KELVIN_STOPS',
            'kelvinToRgb',
            'kelvinToHex',
            'hslToRgb',
            'rgbToHex',
            'hslToHex',
            'getHarmonyHues',
            'getHarmonyColors'
        ];

        for (const name of coreExports) {
            expect(colorCore[name]).toBeDefined();
            expect(colorFull[name]).toBe(colorCore[name]);
        }

        expect(colorCore.kelvinToHex(2700)).toBe('#ffa757');
        expect(colorCore.kelvinToRgb(6500)).toEqual({ r: 255, g: 254, b: 250 });
        expect(colorCore.getHarmonyColors(0, 'complementary')).toHaveLength(2);
        expect(colorCore.getHarmonyHues(30, 'triadic')).toEqual([30, 150, 270]);
    });

    it('keeps Studio-only OKLCH, WCAG, rig, and bilingual hue-name code out of color-core.js', () => {
        const coreSrc = readFileSync(resolve(process.cwd(), 'src/utils/color-core.js'), 'utf8');
        expect(coreSrc).not.toMatch(/\brgbToOklab\b/);
        expect(coreSrc).not.toMatch(/\boklabToRgb\b/);
        expect(coreSrc).not.toMatch(/\bcomputeLightRigAngles\b/);
        expect(coreSrc).not.toMatch(/\bcontrastRatio\b/);
        expect(coreSrc).not.toMatch(/\bOKLCH_HUE_NAMES\b/);
        expect(coreSrc).not.toMatch(/\bHSL_HUE_NAMES\b/);
        expect(coreSrc).not.toMatch(/runtime\.js/);

        const aptLightingSrc = readFileSync(
            resolve(process.cwd(), 'src/apartment/apartment-lighting.js'),
            'utf8'
        );
        expect(aptLightingSrc).toMatch(/from '\.\.\/utils\/color-core\.js'/);
        expect(aptLightingSrc).not.toMatch(/from '\.\.\/utils\/color\.js'/);
        expect(aptLightingSrc).toMatch(/from '\.\.\/lighting-core\.js'/);
        expect(aptLightingSrc).not.toMatch(/from '\.\.\/lighting\.js'/);
    });
});
