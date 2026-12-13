import { describe, it, expect } from 'vitest';
import { getPresetNames, getPreset, getAllPresets } from '../src/presets.js';
import {
    getHarmonyColors,
    getHarmonyColorsOklch,
    hexToHsl,
    hexToOklch,
    oklchToHexWithGamut,
    computeLightRigAngles
} from '../src/utils/color.js';

function circularHueDelta(a, b) {
    return Math.abs(((a - b + 540) % 360) - 180);
}

describe('presets', () => {
    it('getPresetNames returns 9 names with perceptual right before sandbox', () => {
        const names = getPresetNames();
        expect(names).toHaveLength(9);
        expect(names.slice(-3)).toEqual(['temperature', 'perceptual', 'sandbox']);
    });

    it('getPreset("hsv") returns an object with required fields', () => {
        const preset = getPreset('hsv');
        expect(preset).toBeTypeOf('object');
        expect(preset).toHaveProperty('id');
        expect(preset).toHaveProperty('name');
        expect(preset).toHaveProperty('category');
        expect(preset).toHaveProperty('difficulty');
        expect(preset).toHaveProperty('goal');
        expect(preset).toHaveProperty('whatToObserve');
        expect(preset).toHaveProperty('practice');
        expect(preset).toHaveProperty('baseHue');
        expect(preset).toHaveProperty('harmonyType');
        expect(preset).toHaveProperty('saturation');
        expect(preset).toHaveProperty('lightness');
    });

    it('getPreset("complementary", "en") returns English text', () => {
        const preset = getPreset('complementary', 'en');
        expect(typeof preset.name).toBe('string');
        expect(preset.name).toBe('Complementary');
        expect(typeof preset.category).toBe('string');
        expect(preset.category).toBe('Basic harmony');
        expect(typeof preset.goal).toBe('string');
        expect(preset.goal).toContain('opposite');
        expect(Array.isArray(preset.whatToObserve)).toBe(true);
        expect(preset.whatToObserve.length).toBeGreaterThan(0);
        expect(typeof preset.whatToObserve[0]).toBe('string');
        expect(typeof preset.practice.task).toBe('string');
        expect(typeof preset.practice.expectedOutput).toBe('string');
    });

    it('getAllPresets returns an array of 9', () => {
        const all = getAllPresets();
        expect(Array.isArray(all)).toBe(true);
        expect(all).toHaveLength(9);
    });

    it('aligns Lessons 1-4 initial light colors with declared harmony math (<= 2° hue, <= 0.03 S/L) at studio lightness', () => {
        for (const id of ['hsv', 'complementary', 'analogous', 'triadic']) {
            const preset = getPreset(id);
            expect(preset.lightness).toBeGreaterThanOrEqual(0.58);
            expect(preset.lightness).toBeLessThanOrEqual(0.65);

            const expectedColors = getHarmonyColors(
                preset.baseHue,
                preset.harmonyType,
                preset.saturation,
                preset.lightness
            );

            const keyLight = preset.lights.find((l) => l.type === 'key');
            const fillLight = preset.lights.find((l) => l.type === 'fill');
            const rimLights = preset.lights.filter((l) => l.type === 'rim' || l.type === 'back');

            const pairs = [];
            if (keyLight) pairs.push([keyLight, expectedColors[0]]);
            if (fillLight) pairs.push([fillLight, expectedColors[1] || expectedColors[0]]);
            rimLights.forEach((rimLight, idx) => {
                const target =
                    expectedColors[2 + idx] ||
                    expectedColors[Math.min(2, expectedColors.length - 1)] ||
                    expectedColors[0];
                pairs.push([rimLight, target]);
            });

            expect(pairs.length).toBe(preset.lights.length);
            for (const [light, expectedHex] of pairs) {
                const actualHsl = hexToHsl(light.color);
                const targetHsl = hexToHsl(expectedHex);
                expect(
                    circularHueDelta(actualHsl.h, targetHsl.h),
                    `${id}/${light.id} hue mismatch (${light.color} vs ${expectedHex})`
                ).toBeLessThanOrEqual(2);
                expect(
                    Math.abs(actualHsl.s - targetHsl.s),
                    `${id}/${light.id} saturation mismatch`
                ).toBeLessThanOrEqual(0.03);
                expect(
                    Math.abs(actualHsl.l - targetHsl.l),
                    `${id}/${light.id} lightness mismatch`
                ).toBeLessThanOrEqual(0.03);
            }
        }
    });

    it('aligns temperature preset metadata to complementary baseHue 33 matching warm/cool lights', () => {
        const temp = getPreset('temperature');
        expect(temp.harmonyType).toBe('complementary');
        expect(temp.baseHue).toBe(33);
        const keyHsl = hexToHsl(temp.lights.find((l) => l.type === 'key').color);
        const fillHsl = hexToHsl(temp.lights.find((l) => l.type === 'fill').color);
        expect(circularHueDelta(keyHsl.h, 33)).toBeLessThanOrEqual(3);
        expect(circularHueDelta(fillHsl.h, (33 + 180) % 360)).toBeLessThanOrEqual(5);
    });

    it('differentiates Key/Fill/Rim 3D rig geometry in contrast and semiotics via computeLightRigAngles', () => {
        const stdRig = computeLightRigAngles(getPreset('hsv').lights);
        const contrastRig = computeLightRigAngles(getPreset('contrast').lights);
        const semioticsRig = computeLightRigAngles(getPreset('semiotics').lights);

        const keyOf = (rig) => rig.find((n) => n.type === 'key');
        const fillOf = (rig) => rig.find((n) => n.type === 'fill');
        const rimOf = (rig) => rig.find((n) => n.type === 'rim' || n.type === 'back');

        // Contrast has distinct Rembrandt key & fill positions vs standard rig
        expect(
            circularHueDelta(keyOf(contrastRig).angleDeg, keyOf(stdRig).angleDeg)
        ).toBeGreaterThan(5);
        expect(
            circularHueDelta(fillOf(contrastRig).angleDeg, fillOf(stdRig).angleDeg)
        ).toBeGreaterThan(3);

        // Semiotics has dramatic grazing side key & rear rim distinct from both standard and contrast
        expect(
            circularHueDelta(keyOf(semioticsRig).angleDeg, keyOf(stdRig).angleDeg)
        ).toBeGreaterThan(15);
        expect(
            circularHueDelta(keyOf(semioticsRig).angleDeg, keyOf(contrastRig).angleDeg)
        ).toBeGreaterThan(10);
        expect(
            circularHueDelta(rimOf(semioticsRig).angleDeg, rimOf(stdRig).angleDeg)
        ).toBeGreaterThan(5);
        expect(rimOf(semioticsRig).radiusNorm).toBeGreaterThan(rimOf(stdRig).radiusNorm);
    });

    it('defines Lesson 8 (perceptual) with exact OKLCH split-complementary alignment, gamut clipping key, and bilingual pedagogy', () => {
        const raw = getPreset('perceptual');
        expect(raw.id).toBe('perceptual');
        expect(raw.defaultColorSpace).toBe('oklch');
        expect(raw.harmonyType).toBe('split');
        expect(raw.baseHue).toBe(105);
        expect(raw.oklchLightness).toBe(0.68);
        expect(raw.chroma).toBe(0.16);
        expect(raw.recommendedModel).toBe('oklch_solid');
        expect(typeof raw.saturation).toBe('number');
        expect(typeof raw.lightness).toBe('number');

        const expectedColors = getHarmonyColorsOklch(105, 'split', 0.16, 0.68);
        expect(expectedColors).toEqual(['#a69c00', '#4c99f8', '#bd76db']);

        expect(raw.lights).toHaveLength(3);
        const keyLight = raw.lights.find((l) => l.type === 'key');
        const fillLight = raw.lights.find((l) => l.type === 'fill');
        const rimLight = raw.lights.find((l) => l.type === 'rim');
        expect(keyLight).toBeDefined();
        expect(fillLight).toBeDefined();
        expect(rimLight).toBeDefined();

        expect(keyLight.color.toLowerCase()).toBe('#a69c00');
        expect(fillLight.color.toLowerCase()).toBe('#4c99f8');
        expect(rimLight.color.toLowerCase()).toBe('#bd76db');

        // Key light demonstrates sRGB gamut clipping while fill & rim stay in gamut, all at L ≈ 0.68
        expect(oklchToHexWithGamut(0.68, 0.16, 105).clipped).toBe(true);
        expect(oklchToHexWithGamut(0.68, 0.16, 255).clipped).toBe(false);
        expect(oklchToHexWithGamut(0.68, 0.16, 315).clipped).toBe(false);
        for (const light of raw.lights) {
            expect(light.position.y).toBeLessThanOrEqual(3.3);
            expect(Math.abs(hexToOklch(light.color).L - 0.68)).toBeLessThanOrEqual(0.01);
        }

        // Bilingual localization preserves OKLCH metadata & recommendedModel
        for (const lang of ['es', 'en']) {
            const loc = getPreset('perceptual', lang);
            expect(loc.defaultColorSpace).toBe('oklch');
            expect(loc.recommendedModel).toBe('oklch_solid');
            expect(typeof loc.name).toBe('string');
            expect(loc.name.length).toBeGreaterThan(5);
            expect(loc.goal.length).toBeGreaterThan(20);
            expect(loc.whatToObserve.length).toBeGreaterThanOrEqual(3);
            expect(loc.capsule.summary.length).toBeGreaterThan(20);
            expect(loc.capsule.perceptualNote.length).toBeGreaterThan(20);
            expect(loc.culturalReferences.cinema.length).toBeGreaterThan(20);
            expect(loc.culturalReferences.caribbean.length).toBeGreaterThan(20);
        }
    });
});
