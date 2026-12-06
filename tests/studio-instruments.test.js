import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';

import {
    disposeObject3D,
    MODEL_REGISTRY,
    createEnvironment,
    setBackdropColor
} from '../src/model.js';
import { LightingSystem } from '../src/lighting.js';
import { formatPracticeLightRows, buildPracticeSheetMetadata } from '../src/ui/PracticeExporter.js';

const ROOT_DIR = process.cwd();
const PUBLIC_DIR = resolve(ROOT_DIR, 'public');

function createMockRenderer() {
    return {
        domElement: {
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
            classList: {
                add: vi.fn(),
                remove: vi.fn()
            }
        }
    };
}

describe('src/model.js — disposal & MODEL_REGISTRY', () => {
    it('disposes geometries, single/array materials, and unretained textures without double-disposing or disposing retained textures', () => {
        const retainedMap = new THREE.Texture();
        const retainedNormal = new THREE.Texture();
        const roughnessMap = new THREE.Texture();
        const metalnessMap = new THREE.Texture();
        const aoMap = new THREE.Texture();
        const emissiveMap = new THREE.Texture();
        const bumpMap = new THREE.Texture();
        const alphaMap = new THREE.Texture();
        const displacementMap = new THREE.Texture();
        const clearcoatMap = new THREE.Texture();
        const clearcoatNormalMap = new THREE.Texture();
        const clearcoatRoughnessMap = new THREE.Texture();
        const sheenColorMap = new THREE.Texture();

        const allTextures = [
            retainedMap,
            retainedNormal,
            roughnessMap,
            metalnessMap,
            aoMap,
            emissiveMap,
            bumpMap,
            alphaMap,
            displacementMap,
            clearcoatMap,
            clearcoatNormalMap,
            clearcoatRoughnessMap,
            sheenColorMap
        ];
        const textureSpies = allTextures.map((tex) => vi.spyOn(tex, 'dispose'));

        const singleMat = new THREE.MeshStandardMaterial({
            map: retainedMap,
            normalMap: retainedNormal,
            roughnessMap,
            metalnessMap,
            aoMap,
            emissiveMap
        });
        const arrayMatA = new THREE.MeshStandardMaterial({
            map: retainedMap,
            bumpMap,
            alphaMap,
            displacementMap
        });
        const arrayMatB = new THREE.MeshPhysicalMaterial({
            clearcoatMap,
            clearcoatNormalMap,
            clearcoatRoughnessMap,
            sheenColorMap
        });

        const singleMatSpy = vi.spyOn(singleMat, 'dispose');
        const arrayMatASpy = vi.spyOn(arrayMatA, 'dispose');
        const arrayMatBSpy = vi.spyOn(arrayMatB, 'dispose');

        const geoA = new THREE.BoxGeometry(1, 1, 1);
        const geoB = new THREE.SphereGeometry(0.5, 8, 8);
        const geoIgnored = new THREE.CylinderGeometry(0.2, 0.2, 1, 8);

        const geoASpy = vi.spyOn(geoA, 'dispose');
        const geoBSpy = vi.spyOn(geoB, 'dispose');
        const geoIgnoredSpy = vi.spyOn(geoIgnored, 'dispose');

        const root = new THREE.Group();
        const childGroup = new THREE.Group();

        const meshA = new THREE.Mesh(geoA, singleMat);
        const meshB = new THREE.Mesh(geoB, [arrayMatA, arrayMatB]);
        // Shares geoA and arrayMatA to verify deduplication (no double-dispose)
        const meshShared = new THREE.Mesh(geoA, arrayMatA);
        const meshIgnored = new THREE.Mesh(geoIgnored, singleMat);

        childGroup.add(meshShared, meshIgnored);
        root.add(meshA, meshB, childGroup);

        const retainTextures = new Set([retainedMap, retainedNormal]);
        const ignoreGeometries = new Set([geoIgnored]);

        expect(() => disposeObject3D(null)).not.toThrow();
        expect(() => disposeObject3D(undefined)).not.toThrow();
        expect(() => disposeObject3D(root, { retainTextures, ignoreGeometries })).not.toThrow();

        // Geometries disposed once unless ignored
        expect(geoASpy).toHaveBeenCalledTimes(1);
        expect(geoBSpy).toHaveBeenCalledTimes(1);
        expect(geoIgnoredSpy).not.toHaveBeenCalled();

        // Materials disposed once each
        expect(singleMatSpy).toHaveBeenCalledTimes(1);
        expect(arrayMatASpy).toHaveBeenCalledTimes(1);
        expect(arrayMatBSpy).toHaveBeenCalledTimes(1);

        // Retained textures untouched
        expect(textureSpies[0]).not.toHaveBeenCalled(); // retainedMap
        expect(textureSpies[1]).not.toHaveBeenCalled(); // retainedNormal

        // Unretained textures disposed exactly once
        for (let i = 2; i < textureSpies.length; i++) {
            expect(textureSpies[i]).toHaveBeenCalledTimes(1);
        }
    });

    it('MODEL_REGISTRY includes oklch_solid and studio_still_life alongside existing models with valid public files', () => {
        const ids = MODEL_REGISTRY.map((m) => m.id);
        expect(ids).toEqual(
            expect.arrayContaining([
                'head',
                'marble_bust',
                'nefertiti',
                'croissant',
                'duck',
                'oklch_solid',
                'studio_still_life'
            ])
        );

        const oklchEntry = MODEL_REGISTRY.find((m) => m.id === 'oklch_solid');
        const stillLifeEntry = MODEL_REGISTRY.find((m) => m.id === 'studio_still_life');

        expect(oklchEntry?.path).toBe('./models/oklch_solid.glb');
        expect(stillLifeEntry?.path).toBe('./models/studio_still_life.glb');

        for (const entry of MODEL_REGISTRY) {
            expect(typeof entry.path).toBe('string');
            const modelFile = resolve(PUBLIC_DIR, entry.path.replace(/^\.\//, ''));
            expect(existsSync(modelFile), `Missing model file: ${entry.path}`).toBe(true);
            expect(statSync(modelFile).size).toBeGreaterThan(1000);

            expect(typeof entry.thumbnail).toBe('string');
            const thumbFile = resolve(PUBLIC_DIR, entry.thumbnail.replace(/^\.\//, ''));
            expect(existsSync(thumbFile), `Missing thumbnail file: ${entry.thumbnail}`).toBe(true);
            expect(statSync(thumbFile).size).toBeGreaterThan(0);
        }
    });
});

describe('src/lighting.js — LightingSystem options & smooth transitions', () => {
    const presetA = {
        id: 'preset-a',
        lights: [
            {
                id: 'key-1',
                name: 'Key Light',
                type: 'key',
                position: { x: 2, y: 3, z: 2 },
                intensity: 2.0,
                color: '#ff0000'
            },
            {
                id: 'fill-1',
                name: 'Fill Light',
                type: 'fill',
                position: { x: -2, y: 2, z: 2 },
                intensity: 0.5,
                color: '#0000ff'
            }
        ]
    };

    const presetB = {
        id: 'preset-b',
        lights: [
            {
                id: 'key-1',
                name: 'Key Light',
                type: 'key',
                position: { x: -2, y: 4, z: 1 },
                intensity: 4.0,
                color: '#00ff00'
            },
            {
                id: 'fill-1',
                name: 'Fill Light',
                type: 'fill',
                position: { x: 1, y: 1.5, z: 3 },
                intensity: 1.5,
                color: '#ffff00'
            }
        ]
    };

    it('respects enableDrag: false, showHelpers: false, shadowSize: 1024, and custom target', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const rendererNoDrag = createMockRenderer();
        const customTarget = new THREE.Vector3(1, 1, 1);

        const lighting = new LightingSystem(scene, camera, rendererNoDrag, {
            enableDrag: false,
            showHelpers: false,
            shadowSize: 1024,
            target: customTarget
        });

        expect(rendererNoDrag.domElement.addEventListener).not.toHaveBeenCalled();

        lighting.loadPreset(presetA);

        // Helpers exist internally for rig tracking but are hidden when showHelpers: false
        expect(lighting.helpers.length).toBeGreaterThan(0);
        for (const helper of lighting.helpers) {
            expect(helper.visible).toBe(false);
        }

        const keyLight = lighting.getLight('key-1');
        expect(keyLight).toBeDefined();
        expect(keyLight.shadow.mapSize.width).toBe(1024);
        expect(keyLight.shadow.mapSize.height).toBe(1024);
        expect(keyLight.target.position.x).toBe(1);
        expect(keyLight.target.position.y).toBe(1);
        expect(keyLight.target.position.z).toBe(1);

        // Contrast with default enableDrag: true
        const rendererWithDrag = createMockRenderer();
        new LightingSystem(scene, camera, rendererWithDrag, { enableDrag: true });
        expect(rendererWithDrag.domElement.addEventListener).toHaveBeenCalled();
    });

    it('smoothly interpolates light colors, intensities, positions, and backdrop without NaNs across transitionToPreset + updateTransition', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const renderer = createMockRenderer();
        const environment = createEnvironment(scene);

        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: false,
            showHelpers: false,
            shadowSize: 1024,
            target: new THREE.Vector3(1, 1, 1)
        });

        setBackdropColor(scene, environment, '#1a2b3c');
        lighting.loadPreset(presetA);

        const initialKeyColor = lighting.getLight('key-1').color.clone();
        const targetKeyColor = new THREE.Color('#00ff00');

        lighting.transitionToPreset(presetB, 400);
        expect(lighting.isTransitioning).toBe(true);

        // Midpoint step: 0.2s (200ms out of 400ms)
        const activeAtMid = lighting.updateTransition(0.2);
        expect(activeAtMid).toBe(true);
        expect(lighting.isTransitioning).toBe(true);

        const keyAtMid = lighting.getLight('key-1');
        const fillAtMid = lighting.getLight('fill-1');

        // Verify finite numbers (no NaNs)
        for (const light of [keyAtMid, fillAtMid]) {
            expect(Number.isFinite(light.intensity)).toBe(true);
            expect(Number.isFinite(light.color.r)).toBe(true);
            expect(Number.isFinite(light.color.g)).toBe(true);
            expect(Number.isFinite(light.color.b)).toBe(true);
            expect(Number.isFinite(light.position.x)).toBe(true);
            expect(Number.isFinite(light.position.y)).toBe(true);
            expect(Number.isFinite(light.position.z)).toBe(true);
        }

        // Verify midpoint interpolation is strictly between initial and target values
        expect(keyAtMid.intensity).toBeGreaterThan(2.0);
        expect(keyAtMid.intensity).toBeLessThan(4.0);
        expect(keyAtMid.position.x).toBeLessThan(2);
        expect(keyAtMid.position.x).toBeGreaterThan(-2);
        expect(keyAtMid.color.r).toBeLessThan(initialKeyColor.r);
        expect(keyAtMid.color.r).toBeGreaterThan(targetKeyColor.r);
        expect(keyAtMid.color.g).toBeGreaterThan(initialKeyColor.g);
        expect(keyAtMid.color.g).toBeLessThan(targetKeyColor.g);

        // Backdrop color remains valid & finite
        setBackdropColor(scene, environment, '#2a1a3c');
        expect(Number.isFinite(environment.backdrop.material.color.r)).toBe(true);
        expect(Number.isFinite(environment.backdrop.material.color.g)).toBe(true);
        expect(Number.isFinite(environment.backdrop.material.color.b)).toBe(true);

        // Completion step: +0.3s (500ms >= 400ms)
        const activeAtEnd = lighting.updateTransition(0.3);
        expect(activeAtEnd).toBe(false);
        expect(lighting.isTransitioning).toBe(false);

        expect(keyAtMid.intensity).toBeCloseTo(4.0, 5);
        expect(keyAtMid.position.x).toBeCloseTo(-2, 5);
        expect(keyAtMid.position.y).toBeCloseTo(4, 5);
        expect(keyAtMid.position.z).toBeCloseTo(1, 5);
        expect(keyAtMid.color.r).toBeCloseTo(targetKeyColor.r, 4);
        expect(keyAtMid.color.g).toBeCloseTo(targetKeyColor.g, 4);
        expect(keyAtMid.color.b).toBeCloseTo(targetKeyColor.b, 4);

        expect(fillAtMid.intensity).toBeCloseTo(1.5, 5);
    });
});

describe('src/ui/PracticeExporter.js — formatPracticeLightRows & buildPracticeSheetMetadata', () => {
    it('formats accurate HEX, HSL, and OKLCH strings per light', () => {
        const lights = [
            {
                id: 'key',
                name: { es: 'Luz Principal', en: 'Key Light' },
                type: 'key',
                color: '#ff0000',
                intensity: 3.25,
                position: { x: 2.5, y: 3.2, z: 2.0 },
                role: { es: 'Principal', en: 'Primary' }
            },
            {
                name: 'fill',
                color: new THREE.Color('#0080ff'),
                intensity: 1.1,
                position: new THREE.Vector3(-1.5, 2.0, 2.5),
                visible: true,
                userData: {
                    type: 'fill',
                    displayName: { es: 'Relleno', en: 'Fill Light' },
                    enabled: true,
                    config: {
                        id: 'fill-light',
                        role: { es: 'Relleno frío', en: 'Cool fill' }
                    }
                }
            },
            {
                id: 'rim',
                name: { es: 'Borde', en: 'Rim Light' },
                type: 'rim',
                color: '#ffffff',
                intensity: 0.8,
                position: { x: 0, y: 3, z: -2 }
            }
        ];

        const rows = formatPracticeLightRows(lights, 'en');
        expect(rows).toHaveLength(3);

        // Red primary
        expect(rows[0].name).toBe('Key Light');
        expect(rows[0].hex).toBe('#FF0000');
        expect(rows[0].hslCss).toBe('hsl(0° 100% 50%)');
        expect(rows[0].oklchCss).toBe('oklch(62.8% 0.258 29.2°)');
        expect(rows[0].intensity).toBe(3.25);

        // Blue fill from Three.js light object
        expect(rows[1].id).toBe('fill-light');
        expect(rows[1].name).toBe('Fill Light');
        expect(rows[1].hex).toBe('#0080FF');
        expect(rows[1].hslCss).toMatch(/^hsl\(210° 100% 50%\)$/);
        expect(rows[1].oklchCss).toMatch(/^oklch\(61\.5% 0\.\d{3} 25\d\.\d°\)$/);
        expect(rows[1].oklch.L).toBeCloseTo(0.6152, 3);

        // White rim
        expect(rows[2].hex).toBe('#FFFFFF');
        expect(rows[2].hslCss).toBe('hsl(0° 0% 100%)');
        expect(rows[2].oklchCss).toBe('oklch(100.0% 0.000 0.0°)');
    });

    it('builds complete practice sheet metadata with zero UPCA / pca.edu.co references', () => {
        const timestamp = new Date('2026-06-15T18:45:00.000Z');
        const preset = {
            id: 'complementary',
            name: { es: 'Complementarios', en: 'Complementary' },
            category: { es: 'Armonía básica', en: 'Basic harmony' },
            harmonyType: 'complementary',
            baseHue: 200,
            lights: [
                {
                    id: 'comp-key',
                    name: { es: 'Luz Principal', en: 'Key Light' },
                    type: 'key',
                    color: '#2288dd',
                    intensity: 3.0,
                    position: { x: 2, y: 3, z: 2 }
                }
            ]
        };

        const metadata = buildPracticeSheetMetadata({
            preset,
            lang: 'en',
            justification: 'Warm key contrasts with cool fill to emphasize volume.',
            authorName: 'Ada Lovelace',
            cvdMode: 'deuteranopia',
            timestamp
        });

        expect(metadata.lessonTitle).toBe('Complementary');
        expect(metadata.lessonCategory).toBe('Basic harmony');
        expect(metadata.isoTimestamp).toBe('2026-06-15T18:45:00.000Z');
        expect(metadata.displayTimestamp).toBe('2026-06-15 18:45 UTC');
        expect(metadata.justification).toBe(
            'Warm key contrasts with cool fill to emphasize volume.'
        );
        expect(metadata.authorName).toBe('Ada Lovelace');
        expect(metadata.cvdMode).toBe('deuteranopia');
        expect(metadata.filename).toMatch(
            /^chromalab-practice-complementary-2026-06-15T18-45-00\.png$/
        );
        expect(metadata.rows).toHaveLength(1);

        const serialized = JSON.stringify(metadata);
        expect(serialized).not.toMatch(/upca|pca\.edu\.co|politécnico|politecnico/i);
    });
});

describe('R1 Universal Non-Exclusivity Check (Studio & Root)', () => {
    const targetFiles = [
        'index.html',
        'package.json',
        'public/manifest.json',
        'README.md',
        'src/localization.js'
    ];

    it.each(targetFiles)(
        '%s contains zero UPCA, pca.edu.co, or Politécnico references',
        (relPath) => {
            const fullPath = resolve(ROOT_DIR, relPath);
            const content = readFileSync(fullPath, 'utf8');
            expect(content).not.toMatch(/upca|pca\.edu\.co|politécnico|politecnico/i);
        }
    );
});
