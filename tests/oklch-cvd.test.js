import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
    clamp01,
    clamp255,
    normalizeHue,
    srgbToLinear,
    linearToSrgb,
    rgbToOklab,
    oklabToRgb,
    oklabToOklch,
    oklchToOklab,
    rgbToOklch,
    oklchToRgb,
    hexToOklch,
    oklchToHex,
    oklchToHexWithGamut,
    hexToCssOklch,
    hexToRgb,
    relativeLuminance,
    getHarmonyHues,
    getHarmonyColorsOklch,
    computeLightRigAngles
} from '../src/utils/color.js';
import {
    CVD_MODES,
    CVD_MATRICES,
    getCvdFilterValues,
    simulateCvdRgb,
    simulateCvdHex
} from '../src/utils/cvd.js';
import viteConfig from '../vite.config.js';

describe('OKLab / OKLCH perceptual color science', () => {
    describe('srgbToLinear and linearToSrgb', () => {
        it('handles exact 0 and 1 endpoints', () => {
            expect(srgbToLinear(0)).toBe(0);
            expect(srgbToLinear(1)).toBeCloseTo(1, 7);
            expect(linearToSrgb(0)).toBe(0);
            expect(linearToSrgb(1)).toBeCloseTo(1, 7);
        });

        it('applies IEC 61966-2-1 linear segment near black', () => {
            expect(srgbToLinear(0.04045)).toBeCloseTo(0.04045 / 12.92, 7);
            expect(linearToSrgb(0.0031308)).toBeCloseTo(12.92 * 0.0031308, 7);
        });

        it('round-trips normalized sRGB values accurately', () => {
            for (const c of [0, 0.01, 0.04045, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
                expect(linearToSrgb(srgbToLinear(c))).toBeCloseTo(c, 6);
            }
        });
    });

    describe('CSS Color 4 / Björn Ottosson reference points', () => {
        it('maps pure white #ffffff to L≈1 and C≈0', () => {
            const { L, C, h } = hexToOklch('#ffffff');
            expect(L).toBeCloseTo(1, 5);
            expect(C).toBeLessThan(1e-5);
            expect(h).toBe(0);
        });

        it('maps pure black #000000 to L=0 and C=0', () => {
            const { L, C, h } = hexToOklch('#000000');
            expect(L).toBe(0);
            expect(C).toBe(0);
            expect(h).toBe(0);
        });

        it('maps neutral grays to near-zero chroma', () => {
            for (const gray of ['#1a1a1a', '#555555', '#808080', '#cccccc']) {
                const { L, C, h } = hexToOklch(gray);
                expect(L).toBeGreaterThan(0);
                expect(L).toBeLessThan(1);
                expect(C).toBeLessThan(1e-5);
                expect(h).toBe(0);
            }
        });

        it('matches CSS Color 4 reference values for sRGB primaries', () => {
            const red = hexToOklch('#ff0000');
            expect(red.L).toBeCloseTo(0.62796, 4);
            expect(red.C).toBeCloseTo(0.25768, 4);
            expect(red.h).toBeCloseTo(29.23, 1);

            const green = hexToOklch('#00ff00');
            expect(green.L).toBeCloseTo(0.86644, 4);
            expect(green.C).toBeCloseTo(0.29483, 4);
            expect(green.h).toBeCloseTo(142.5, 1);

            const blue = hexToOklch('#0000ff');
            expect(blue.L).toBeCloseTo(0.45201, 4);
            expect(blue.C).toBeCloseTo(0.31321, 4);
            expect(blue.h).toBeCloseTo(264.05, 1);
        });
    });

    describe('round-trip accuracy and polar conversions', () => {
        it('round-trips oklab <-> oklch cleanly', () => {
            const lab = { L: 0.65, a: -0.11, b: 0.14 };
            const lch = oklabToOklch(lab.L, lab.a, lab.b);
            const back = oklchToOklab(lch.L, lch.C, lch.h);
            expect(back.L).toBeCloseTo(lab.L, 7);
            expect(back.a).toBeCloseTo(lab.a, 7);
            expect(back.b).toBeCloseTo(lab.b, 7);
        });

        it('round-trips rgb -> oklab -> rgb across diverse colors', () => {
            const samples = [
                { r: 0, g: 0, b: 0 },
                { r: 255, g: 255, b: 255 },
                { r: 196, g: 30, b: 58 },
                { r: 24, g: 144, b: 210 },
                { r: 245, g: 210, b: 190 },
                { r: 30, g: 45, b: 38 }
            ];
            for (const rgb of samples) {
                const lab = rgbToOklab(rgb.r, rgb.g, rgb.b);
                const back = oklabToRgb(lab.L, lab.a, lab.b);
                expect(Math.abs(back.r - rgb.r)).toBeLessThanOrEqual(1);
                expect(Math.abs(back.g - rgb.g)).toBeLessThanOrEqual(1);
                expect(Math.abs(back.b - rgb.b)).toBeLessThanOrEqual(1);
            }
        });

        it('round-trips hex -> oklch -> hex for saturated, pastel, and dark colors', () => {
            const samples = ['#e63946', '#2a9d8f', '#f4d35e', '#c8b6ff', '#1d2d44', '#808080'];
            for (const hex of samples) {
                const { L, C, h } = hexToOklch(hex);
                const backHex = oklchToHex(L, C, h);
                const orig = hexToRgb(hex);
                const back = hexToRgb(backHex);
                expect(Math.abs(back.r - orig.r)).toBeLessThanOrEqual(1);
                expect(Math.abs(back.g - orig.g)).toBeLessThanOrEqual(1);
                expect(Math.abs(back.b - orig.b)).toBeLessThanOrEqual(1);
            }
        });
    });

    describe('gamut-safe clamping and edge cases', () => {
        it('clamps out-of-gamut OKLCH colors to valid 6-digit sRGB hex without NaN or wraparound', () => {
            const cases = [
                [0.7, 0.35, 145],
                [0.85, 0.4, 210],
                [0.55, 0.45, 320],
                [0.95, 0.3, 95]
            ];
            for (const [L, C, h] of cases) {
                const hex = oklchToHex(L, C, h);
                expect(hex).toMatch(/^#[0-9a-f]{6}$/);
                const rgb = oklchToRgb(L, C, h);
                for (const ch of [rgb.r, rgb.g, rgb.b]) {
                    expect(Number.isInteger(ch)).toBe(true);
                    expect(ch).toBeGreaterThanOrEqual(0);
                    expect(ch).toBeLessThanOrEqual(255);
                }
                // Clipped color should preserve perceptual hue closely
                const roundTrip = hexToOklch(hex);
                if (roundTrip.C > 0.01) {
                    const hueDiff = Math.abs(((roundTrip.h - h + 540) % 360) - 180);
                    expect(hueDiff).toBeLessThan(5);
                }
            }
        });

        it('clamps out-of-bounds OKLab lightness to black/white', () => {
            expect(oklabToRgb(-0.2, 0.1, -0.1)).toEqual({ r: 0, g: 0, b: 0 });
            expect(oklabToRgb(1.2, 0.1, 0.1)).toEqual({ r: 255, g: 255, b: 255 });
        });

        it('handles invalid hex gracefully in hexToOklch', () => {
            expect(hexToOklch('not-a-color')).toEqual({ L: 0, C: 0, h: 0 });
        });

        it('reports gamut clipping metadata accurately via oklchToHexWithGamut', () => {
            const inGamut = oklchToHexWithGamut(0.68, 0.08, 220);
            expect(inGamut.hex).toBe(oklchToHex(0.68, 0.08, 220));
            expect(inGamut.clipped).toBe(false);
            expect(inGamut.achievedC).toBeCloseTo(0.08, 5);

            const clipped = oklchToHexWithGamut(0.68, 0.34, 195);
            expect(clipped.hex).toBe(oklchToHex(0.68, 0.34, 195));
            expect(clipped.clipped).toBe(true);
            expect(clipped.achievedC).toBeLessThan(0.34);
            expect(clipped.achievedC).toBeGreaterThan(0.05);
            expect(clipped.achievedC).toBeCloseTo(hexToOklch(clipped.hex).C, 2);
        });
    });

    describe('hexToCssOklch formatting', () => {
        it('formats CSS Color 4 oklch() strings with deg units cleanly', () => {
            expect(hexToCssOklch('#ff0000')).toBe('oklch(62.8% 0.258 29.2deg)');
            expect(hexToCssOklch('#000000')).toBe('oklch(0.0% 0.000 0.0deg)');
            expect(hexToCssOklch('#ffffff')).toBe('oklch(100.0% 0.000 0.0deg)');
        });
    });
});

describe('Harmony hues, OKLCH harmonies, and light rig angles', () => {
    describe('getHarmonyHues', () => {
        it('computes all standard harmony types with 0..360 normalization', () => {
            expect(getHarmonyHues(30, 'complementary')).toEqual([30, 210]);
            expect(getHarmonyHues(10, 'analogous')).toEqual([340, 10, 40]);
            expect(getHarmonyHues(250, 'triadic')).toEqual([250, 10, 130]);
            expect(getHarmonyHues(0, 'split')).toEqual([0, 150, 210]);
            expect(getHarmonyHues(330, 'tetradic')).toEqual([330, 30, 150, 210]);
            expect(getHarmonyHues(180, 'monochromatic')).toEqual([180]);
            expect(getHarmonyHues(180, 'mono')).toEqual([180]);
        });

        it('normalizes negative and >360 base hues', () => {
            expect(getHarmonyHues(-30, 'complementary')).toEqual([330, 150]);
            expect(getHarmonyHues(400, 'complementary')).toEqual([40, 220]);
        });

        it('supports custom relative angle offsets', () => {
            expect(getHarmonyHues(90, 'triadic', [0, 45, -45])).toEqual([90, 135, 45]);
        });
    });

    describe('getHarmonyColorsOklch', () => {
        it('returns valid hex arrays of matching harmony length', () => {
            const triadic = getHarmonyColorsOklch(30, 'triadic', 0.14, 0.7);
            expect(triadic).toHaveLength(3);
            for (const hex of triadic) {
                expect(hex).toMatch(/^#[0-9a-f]{6}$/);
            }

            const tetradic = getHarmonyColorsOklch(0, 'tetradic', 0.14, 0.7);
            expect(tetradic).toHaveLength(4);
        });

        it('preserves perceptual lightness uniformity and hue spacing across the wheel', () => {
            const colors = getHarmonyColorsOklch(20, 'triadic', 0.12, 0.68);
            const lch = colors.map((c) => hexToOklch(c));

            // All three colors share uniform perceptual L≈0.68 and C≈0.12
            for (const c of lch) {
                expect(c.L).toBeCloseTo(0.68, 2);
                expect(c.C).toBeCloseTo(0.12, 2);
            }

            // Triadic hue spacing should be ~120° apart
            const d01 = (lch[1].h - lch[0].h + 360) % 360;
            const d12 = (lch[2].h - lch[1].h + 360) % 360;
            expect(d01).toBeCloseTo(120, 0);
            expect(d12).toBeCloseTo(120, 0);
        });
    });

    describe('computeLightRigAngles', () => {
        it('handles empty or non-array inputs safely', () => {
            expect(computeLightRigAngles([])).toEqual([]);
            expect(computeLightRigAngles(null)).toEqual([]);
        });

        it('converts 3D (x, z) preset light configs into top-down polar rig descriptors', () => {
            const lights = [
                {
                    id: 'key',
                    type: 'directional',
                    name: 'Key Light',
                    position: { x: 0, y: 3, z: -2 },
                    color: '#ffaa55',
                    intensity: 2.5,
                    enabled: true
                },
                {
                    id: 'fill',
                    type: 'point',
                    position: { x: 4, y: 1.5, z: 0 },
                    color: '#55aaff',
                    intensity: 1.2,
                    enabled: true
                },
                {
                    id: 'rim',
                    type: 'spot',
                    position: { x: 0, y: 2, z: 2 },
                    color: '#ffffff',
                    intensity: 1.8,
                    enabled: false
                },
                {
                    id: 'left',
                    type: 'point',
                    position: { x: -8, y: 1, z: 0 },
                    color: '#00ff88',
                    intensity: 1
                }
            ];

            const rig = computeLightRigAngles(lights);
            expect(rig).toHaveLength(4);

            expect(rig[0]).toMatchObject({
                id: 'key',
                type: 'directional',
                label: 'Key Light',
                color: '#ffaa55',
                intensity: 2.5,
                enabled: true
            });
            expect(rig[0].angleDeg).toBeCloseTo(0, 5);
            expect(rig[0].radiusNorm).toBeCloseTo(0.5, 5);

            expect(rig[1].angleDeg).toBeCloseTo(90, 5);
            expect(rig[1].radiusNorm).toBeCloseTo(1, 5);

            expect(rig[2].angleDeg).toBeCloseTo(180, 5);
            expect(rig[2].radiusNorm).toBeCloseTo(0.5, 5);
            expect(rig[2].enabled).toBe(false);

            // Distance > maxRadius (4) clamps radiusNorm to 1
            expect(rig[3].angleDeg).toBeCloseTo(270, 5);
            expect(rig[3].radiusNorm).toBe(1);
        });

        it('supports Three.js-style light instances with userData and Color.getHexString()', () => {
            const threeLikeLight = {
                userData: {
                    key: 'studio-key',
                    type: 'key',
                    displayName: 'Principal',
                    enabled: true
                },
                position: { x: 0, y: 3, z: 0 },
                color: { getHexString: () => 'c41e3a' },
                intensity: 3.1,
                visible: true
            };

            const [entry] = computeLightRigAngles([threeLikeLight]);
            expect(entry).toEqual({
                id: 'studio-key',
                type: 'key',
                label: 'Principal',
                angleDeg: 0,
                radiusNorm: 0,
                color: '#c41e3a',
                intensity: 3.1,
                enabled: true
            });

            // Real THREE.SpotLight has a truthy numeric Object3D.id — userData.key must take precedence
            const realSpot = new THREE.SpotLight('#ff8844', 2.5);
            realSpot.name = 'hsv-key';
            realSpot.position.set(2, 3, -2);
            realSpot.userData = {
                key: 'hsv-key',
                type: 'key',
                displayName: 'Key Light',
                enabled: true
            };
            expect(typeof realSpot.id).toBe('number');
            const [realEntry] = computeLightRigAngles([realSpot]);
            expect(realEntry.id).toBe('hsv-key');
            expect(realEntry.angleDeg).toBeCloseTo(45, 3);

            // relativeLuminance handles negative/non-finite channels without NaN
            expect(relativeLuminance(-20, 0, 0)).toBe(0);
            expect(Number.isFinite(relativeLuminance(-5, NaN, 300))).toBe(true);
        });
    });
});

describe('Color Vision Deficiency (CVD) & Monochrome simulation', () => {
    it('exports all 5 required CVD modes', () => {
        expect(CVD_MODES).toEqual([
            'normal',
            'protanopia',
            'deuteranopia',
            'tritanopia',
            'monochrome'
        ]);
    });

    it('provides valid 20-element 5x4 SVG feColorMatrix definitions for all modes', () => {
        for (const mode of CVD_MODES) {
            const matrix = CVD_MATRICES[mode];
            expect(Array.isArray(matrix)).toBe(true);
            expect(matrix).toHaveLength(20);
            for (const v of matrix) {
                expect(Number.isFinite(v)).toBe(true);
            }

            const str = getCvdFilterValues(mode);
            const parts = str.trim().split(/\s+/);
            expect(parts).toHaveLength(20);
            expect(parts.every((p) => !Number.isNaN(Number(p)))).toBe(true);
        }

        // Unknown mode falls back cleanly to normal identity matrix
        expect(getCvdFilterValues('unknown-mode')).toBe(getCvdFilterValues('normal'));
    });

    it('treats normal mode and unknown modes as clamped identity', () => {
        expect(simulateCvdRgb(196, 30, 58, 'normal')).toEqual({ r: 196, g: 30, b: 58 });
        expect(simulateCvdRgb(42, 180, 210, 'nonexistent')).toEqual({ r: 42, g: 180, b: 210 });
        expect(simulateCvdRgb(-20, 300, 128.4, 'normal')).toEqual({ r: 0, g: 255, b: 128 });
    });

    it('computes linear-light monochrome mode matching ITU-R BT.709 luminance', () => {
        const red = simulateCvdRgb(255, 0, 0, 'monochrome');
        expect(red.r).toBe(red.g);
        expect(red.g).toBe(red.b);
        expect(Math.abs(red.r - 127)).toBeLessThanOrEqual(1);

        const blue = simulateCvdRgb(0, 0, 255, 'monochrome');
        expect(blue.r).toBe(blue.g);
        expect(blue.g).toBe(blue.b);
        expect(Math.abs(blue.r - 76)).toBeLessThanOrEqual(1);

        expect(simulateCvdHex('#ffffff', 'monochrome')).toBe('#ffffff');
        expect(simulateCvdHex('#000000', 'monochrome')).toBe('#000000');

        const samples = [
            [255, 0, 0],
            [0, 255, 0],
            [0, 0, 255],
            [196, 30, 58],
            [255, 255, 255],
            [0, 0, 0]
        ];
        for (const [r, g, b] of samples) {
            const sim = simulateCvdRgb(r, g, b, 'monochrome');
            expect(sim.r).toBe(sim.g);
            expect(sim.g).toBe(sim.b);
            const yLin =
                0.2126 * srgbToLinear(r / 255) +
                0.7152 * srgbToLinear(g / 255) +
                0.0722 * srgbToLinear(b / 255);
            const expected = Math.round(linearToSrgb(yLin) * 255);
            expect(Math.abs(sim.r - expected)).toBeLessThanOrEqual(1);
        }
    });

    it('darkens pure red below linear Y=0.15 and collapses R-G distinction under linear Viénot protanopia', () => {
        const redSim = simulateCvdRgb(255, 0, 0, 'protanopia');
        const greenSim = simulateCvdRgb(0, 255, 0, 'protanopia');

        const redY = relativeLuminance(redSim.r, redSim.g, redSim.b);
        expect(redY).toBeLessThan(0.15);
        expect(redSim.b).toBe(0);
        expect(greenSim.b).toBe(0);
        // Protanopia darkens red strongly relative to green along the yellow-olive axis
        expect(redSim.r).toBeLessThan(greenSim.r);
        expect(redSim.g).toBeLessThan(greenSim.g);
        expect(simulateCvdHex('#ff0000', 'protanopia')).toMatch(/^#[0-9a-f]{6}$/);
        expect(simulateCvdHex('#ff0000', 'normal')).toBe('#ff0000');
    });

    it('produces distinct deuteranopia and tritanopia responses clamped to 0..255', () => {
        const prot = simulateCvdRgb(220, 60, 180, 'protanopia');
        const deut = simulateCvdRgb(220, 60, 180, 'deuteranopia');
        const trit = simulateCvdRgb(220, 60, 180, 'tritanopia');

        expect(deut).not.toEqual({ r: 220, g: 60, b: 180 });
        expect(trit).not.toEqual({ r: 220, g: 60, b: 180 });
        expect(deut).not.toEqual(trit);
        expect(prot).not.toEqual(deut);

        // Preserve achromatic black & white within rounding
        for (const mode of CVD_MODES) {
            expect(simulateCvdRgb(0, 0, 0, mode)).toEqual({ r: 0, g: 0, b: 0 });
            expect(simulateCvdRgb(255, 255, 255, mode)).toEqual({ r: 255, g: 255, b: 255 });

            // Clamping on out-of-range channel values
            const over = simulateCvdRgb(400, -50, 300, mode);
            for (const ch of [over.r, over.g, over.b]) {
                expect(Number.isInteger(ch)).toBe(true);
                expect(ch).toBeGreaterThanOrEqual(0);
                expect(ch).toBeLessThanOrEqual(255);
            }
        }
    });

    it('shares clamp01, clamp255, and normalizeHue exports from color.js', () => {
        expect(clamp01(-1)).toBe(0);
        expect(clamp01(0.5)).toBe(0.5);
        expect(clamp01(2)).toBe(1);
        expect(clamp01(NaN)).toBe(0);

        expect(clamp255(-1)).toBe(0);
        expect(clamp255(128.4)).toBe(128);
        expect(clamp255(300)).toBe(255);
        expect(clamp255(Infinity)).toBe(0);

        expect(normalizeHue(-45)).toBe(315);
        expect(normalizeHue(405)).toBe(45);
    });
});

describe('Non-finite input safety regressions', () => {
    const NON_FINITE = [NaN, Infinity, -Infinity];

    it('oklchToHex returns safe 6-digit hex and never produces NaN for non-finite inputs', () => {
        for (const bad of NON_FINITE) {
            expect(oklchToHex(bad, bad, bad)).toBe('#000000');
            expect(oklchToHex(bad, 0.2, 120)).toBe('#000000');

            for (const hex of [
                oklchToHex(0.65, bad, 120),
                oklchToHex(0.65, 0.16, bad),
                oklchToHex(bad, bad, 120)
            ]) {
                expect(hex).toMatch(/^#[0-9a-f]{6}$/);
                expect(hex).not.toContain('NaN');
            }
        }
    });

    it('getHarmonyColorsOklch returns valid hex arrays for non-finite hues, chroma, or lightness', () => {
        for (const bad of NON_FINITE) {
            const badAll = getHarmonyColorsOklch(bad, 'triadic', bad, bad);
            expect(badAll).toEqual(['#000000', '#000000', '#000000']);

            for (const colors of [
                getHarmonyColorsOklch(bad, 'tetradic', 0.14, 0.68),
                getHarmonyColorsOklch(30, 'analogous', bad, 0.68),
                getHarmonyColorsOklch(30, 'split', 0.14, bad)
            ]) {
                expect(colors.length).toBeGreaterThan(0);
                for (const hex of colors) {
                    expect(hex).toMatch(/^#[0-9a-f]{6}$/);
                    expect(hex).not.toContain('NaN');
                }
            }
        }
    });

    it('rgbToOklab returns finite OKLab coordinates for non-finite channels', () => {
        for (const bad of NON_FINITE) {
            const zeroed = rgbToOklab(bad, bad, bad);
            expect(zeroed).toEqual({ L: 0, a: 0, b: 0 });

            for (const lab of [
                rgbToOklab(bad, 128, 255),
                rgbToOklab(128, bad, 255),
                rgbToOklab(128, 255, bad)
            ]) {
                expect(Number.isFinite(lab.L)).toBe(true);
                expect(Number.isFinite(lab.a)).toBe(true);
                expect(Number.isFinite(lab.b)).toBe(true);
            }
        }
    });

    it('simulateCvdRgb returns finite 0..255 integer RGB for non-finite inputs across all modes', () => {
        for (const mode of [...CVD_MODES, 'unknown']) {
            for (const bad of NON_FINITE) {
                expect(simulateCvdRgb(bad, bad, bad, mode)).toEqual({ r: 0, g: 0, b: 0 });

                for (const sim of [
                    simulateCvdRgb(bad, 120, 200, mode),
                    simulateCvdRgb(120, bad, 200, mode),
                    simulateCvdRgb(120, 200, bad, mode)
                ]) {
                    for (const ch of [sim.r, sim.g, sim.b]) {
                        expect(Number.isFinite(ch)).toBe(true);
                        expect(Number.isInteger(ch)).toBe(true);
                        expect(ch).toBeGreaterThanOrEqual(0);
                        expect(ch).toBeLessThanOrEqual(255);
                    }
                }
            }
        }
    });
});

describe('Vite config base path resolution', () => {
    it('resolves base to /chromalab/ on preview and build, and / on dev serve', () => {
        const previewConfig = viteConfig({ command: 'serve', isPreview: true });
        const buildConfig = viteConfig({ command: 'build', isPreview: false });
        const devConfig = viteConfig({ command: 'serve', isPreview: false });

        expect(previewConfig.base).toBe('/chromalab/');
        expect(buildConfig.base).toBe('/chromalab/');
        expect(devConfig.base).toBe('/');
    });
});
