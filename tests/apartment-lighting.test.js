import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import * as THREE from 'three';

import { APARTMENT } from '../src/apartment/config.js';
import { WalkController, createKeyboardTracker } from '../src/apartment/walk.js';
import {
    adaptPresetForApartment,
    createRenderScheduler,
    ApartmentLightingController,
    ZONE_IDS,
    WARMTH_PRESETS,
    kelvinToHex,
    MOOD_PRESETS
} from '../src/apartment/apartment-lighting.js';
import { buildApartment } from '../src/apartment/builder.js';
import { getApartmentCopy } from '../src/apartment/apartment-i18n.js';
import { getAllPresets, getPreset, getPresetNames } from '../src/presets.js';

const ROOT_DIR = process.cwd();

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

function createMockZones() {
    const createZone = (id, baseColor) => ({
        id,
        lights: [
            {
                id: `${id}-practical`,
                light: new THREE.PointLight(baseColor, 4, 6, 2),
                baseIntensity: 4,
                baseColor,
                role: 'practical'
            },
            {
                id: `${id}-can-1`,
                light: new THREE.PointLight('#ffd9a8', 8, 9, 2),
                baseIntensity: 8,
                baseColor: '#ffd9a8',
                role: 'can'
            },
            ...(id === 'living'
                ? [
                      {
                          id: 'living-tv-glow',
                          light: new THREE.PointLight('#6284c8', 2.5, 3.5, 2),
                          baseIntensity: 2.5,
                          baseColor: '#6284c8',
                          role: 'accent'
                      }
                  ]
                : [])
        ],
        emissives: [
            {
                id: `${id}-shade`,
                material: new THREE.MeshStandardMaterial({
                    color: '#1a1208',
                    emissive: baseColor,
                    emissiveIntensity: 1.2
                }),
                baseIntensity: 1.2,
                baseColor
            },
            ...(id === 'living'
                ? [
                      {
                          id: 'living-tv-screen',
                          material: new THREE.MeshStandardMaterial({
                              color: '#05070b',
                              emissive: '#ffffff',
                              emissiveIntensity: 0.55
                          }),
                          baseIntensity: 0.55,
                          baseColor: '#ffffff'
                      }
                  ]
                : [])
        ]
    });

    return {
        living: createZone('living', '#ffc98a'),
        study: createZone('study', '#ffc27a'),
        kitchen: createZone('kitchen', '#ffc98a')
    };
}

function createMockEventTarget() {
    const listeners = new Map();
    return {
        addEventListener(type, fn) {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(fn);
        },
        removeEventListener(type, fn) {
            listeners.get(type)?.delete(fn);
        },
        dispatch(type, event = {}) {
            for (const fn of listeners.get(type) || []) {
                fn(event);
            }
        }
    };
}

function collectFilesRecursive(dir) {
    const out = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...collectFilesRecursive(full));
        } else {
            out.push(full);
        }
    }
    return out;
}

function assertNoNaNLightsAndZones(controller, zones) {
    for (const light of controller.lightingSystem.getLights()) {
        expect(Number.isFinite(light.intensity)).toBe(true);
        expect(Number.isFinite(light.position.x)).toBe(true);
        expect(Number.isFinite(light.position.y)).toBe(true);
        expect(Number.isFinite(light.position.z)).toBe(true);
        expect(Number.isFinite(light.color.r)).toBe(true);
        expect(Number.isFinite(light.color.g)).toBe(true);
        expect(Number.isFinite(light.color.b)).toBe(true);
    }

    for (const zoneId of ZONE_IDS) {
        for (const entry of zones[zoneId].lights) {
            expect(Number.isFinite(entry.light.intensity)).toBe(true);
            expect(Number.isFinite(entry.light.color.r)).toBe(true);
            expect(Number.isFinite(entry.light.color.g)).toBe(true);
            expect(Number.isFinite(entry.light.color.b)).toBe(true);
        }
        for (const entry of zones[zoneId].emissives) {
            expect(Number.isFinite(entry.material.emissiveIntensity)).toBe(true);
            expect(Number.isFinite(entry.material.emissive.r)).toBe(true);
            expect(Number.isFinite(entry.material.emissive.g)).toBe(true);
            expect(Number.isFinite(entry.material.emissive.b)).toBe(true);
        }
    }
}

describe('adaptPresetForApartment & bounds safety', () => {
    it('adapts all 9 studio presets with every light y <= 2.45 and (x, z) clamped inside APARTMENT.bounds', () => {
        const presets = getAllPresets('en');
        expect(presets).toHaveLength(9);
        expect(APARTMENT.bounds.height).toBe(2.7);

        for (const preset of presets) {
            const adapted = adaptPresetForApartment(preset);
            expect(adapted.id).toBe(preset.id);
            expect(adapted.lights).toHaveLength(preset.lights.length);

            for (const light of adapted.lights) {
                expect(Number.isFinite(light.position.x)).toBe(true);
                expect(Number.isFinite(light.position.y)).toBe(true);
                expect(Number.isFinite(light.position.z)).toBe(true);
                expect(Number.isFinite(light.intensity)).toBe(true);

                expect(light.position.y).toBeLessThanOrEqual(2.45);
                expect(light.position.y).toBeLessThan(APARTMENT.bounds.height);
                expect(light.position.y).toBeGreaterThanOrEqual(0.85);

                expect(light.position.x).toBeGreaterThanOrEqual(APARTMENT.bounds.minX);
                expect(light.position.x).toBeLessThanOrEqual(APARTMENT.bounds.maxX);
                expect(light.position.z).toBeGreaterThanOrEqual(APARTMENT.bounds.minZ);
                expect(light.position.z).toBeLessThanOrEqual(APARTMENT.bounds.maxZ);
            }
        }
    });

    it('clamps extreme out-of-bounds positions and honors rigEnabled: false', () => {
        const extremePreset = {
            id: 'extreme',
            lights: [
                {
                    id: 'far-high',
                    type: 'key',
                    position: { x: 250, y: 18, z: -250 },
                    intensity: 3.0,
                    color: '#ffaa44'
                },
                {
                    id: 'far-low',
                    type: 'fill',
                    position: { x: -250, y: -5, z: 250 },
                    intensity: 1.5,
                    color: '#44aaff'
                }
            ]
        };

        const adapted = adaptPresetForApartment(extremePreset);
        for (const light of adapted.lights) {
            expect(light.position.y).toBeLessThanOrEqual(2.45);
            expect(light.position.y).toBeGreaterThanOrEqual(0.85);
            expect(light.position.x).toBeGreaterThan(APARTMENT.bounds.minX);
            expect(light.position.x).toBeLessThan(APARTMENT.bounds.maxX);
            expect(light.position.z).toBeGreaterThan(APARTMENT.bounds.minZ);
            expect(light.position.z).toBeLessThan(APARTMENT.bounds.maxZ);
            expect(light.enabled).toBe(true);
            expect(light.intensity).toBeGreaterThan(0);
        }

        const disabled = adaptPresetForApartment(extremePreset, { rigEnabled: false });
        for (const light of disabled.lights) {
            expect(light.enabled).toBe(false);
            expect(light.intensity).toBe(0);
        }
    });

    it('adapts perceptual lesson preset cleanly inside APARTMENT.bounds with 0.85 <= y <= 2.45', () => {
        const raw = getPreset('perceptual');
        expect(raw.id).toBe('perceptual');
        expect(raw.lights).toHaveLength(3);
        for (const light of raw.lights) {
            expect(light.position.y).toBeLessThanOrEqual(3.3);
        }

        const adapted = adaptPresetForApartment(raw);
        expect(adapted.id).toBe('perceptual');
        expect(adapted.lights).toHaveLength(3);
        for (const light of adapted.lights) {
            expect(Number.isFinite(light.position.x)).toBe(true);
            expect(Number.isFinite(light.position.y)).toBe(true);
            expect(Number.isFinite(light.position.z)).toBe(true);
            expect(light.position.y).toBeGreaterThanOrEqual(0.85);
            expect(light.position.y).toBeLessThanOrEqual(2.45);
            expect(light.position.x).toBeGreaterThanOrEqual(APARTMENT.bounds.minX);
            expect(light.position.x).toBeLessThanOrEqual(APARTMENT.bounds.maxX);
            expect(light.position.z).toBeGreaterThanOrEqual(APARTMENT.bounds.minZ);
            expect(light.position.z).toBeLessThanOrEqual(APARTMENT.bounds.maxZ);
        }
    });
});

describe('ApartmentLightingController', () => {
    it('integrates LightingSystem with { enableDrag: false, showHelpers: false, shadowSize: 1024 }', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
        const renderer = createMockRenderer();
        const zones = createMockZones();

        const controller = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones,
            studioTarget: APARTMENT.studioFocal,
            maxRigY: 2.45
        });

        expect(controller.lightingSystem).toBeTruthy();
        expect(controller.lightingSystem.enableDrag).toBe(false);
        expect(controller.lightingSystem.showHelpers).toBe(false);
        expect(controller.lightingSystem.shadowSize).toBe(1024);
        expect(renderer.domElement.addEventListener).not.toHaveBeenCalled();

        controller.setLesson('hsv', { durationMs: 0 });

        const keyLight = controller.lightingSystem.getLight('hsv-key');
        expect(keyLight).toBeDefined();
        expect(keyLight.shadow.mapSize.width).toBe(1024);
        expect(keyLight.shadow.mapSize.height).toBe(1024);
        expect(keyLight.target.position.x).toBeCloseTo(APARTMENT.studioFocal.x, 5);
        expect(keyLight.target.position.y).toBeCloseTo(APARTMENT.studioFocal.y, 5);
        expect(keyLight.target.position.z).toBeCloseTo(APARTMENT.studioFocal.z, 5);

        expect(controller.lightingSystem.helpers).toHaveLength(0);
    });

    it('switches across all 9 lessons with smooth transitions that start active and settle without NaNs', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
        const renderer = createMockRenderer();
        const zones = createMockZones();

        const controller = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones,
            defaultDurationMs: 400
        });

        const lessonIds = getPresetNames();
        expect(lessonIds).toHaveLength(9);

        // Initial synchronous load so the studio rig already has lights for smooth transitions
        controller.setLesson(lessonIds[0], { durationMs: 0 });
        expect(controller.isTransitioning).toBe(false);

        const sequence = [...lessonIds.slice(1), lessonIds[0]];
        for (const lessonId of sequence) {
            const adapted = controller.setLesson(lessonId, { durationMs: 400 });
            expect(controller.lessonId).toBe(lessonId);
            expect(controller.isTransitioning).toBe(true);

            for (const cfg of adapted.lights) {
                expect(cfg.position.y).toBeLessThanOrEqual(2.45);
            }

            // Mid-transition frame
            const stillGoing = controller.update(0.2);
            expect(stillGoing).toBe(true);
            expect(controller.isTransitioning).toBe(true);
            assertNoNaNLightsAndZones(controller, zones);

            // Step remaining duration to completion
            for (let i = 0; i < 20; i++) {
                controller.update(1 / 60);
            }
            expect(controller.isTransitioning).toBe(false);
            assertNoNaNLightsAndZones(controller, zones);
        }
    });

    it('toggles zones on/off, adjusts zone intensity and color, and toggles studio rig cleanly', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
        const renderer = createMockRenderer();
        const zones = createMockZones();

        const controller = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones
        });
        controller.setLesson('complementary', { durationMs: 0 });

        for (const zoneId of ZONE_IDS) {
            expect(controller.setZoneEnabled(zoneId, false, { durationMs: 200 })).toBe(true);
            expect(controller.isTransitioning).toBe(true);

            for (let i = 0; i < 16; i++) controller.update(1 / 60);
            expect(controller.isTransitioning).toBe(false);
            expect(controller.getState().zones[zoneId].enabled).toBe(false);

            for (const entry of zones[zoneId].lights) {
                expect(entry.light.intensity).toBe(0);
                expect(entry.light.visible).toBe(false);
            }

            expect(controller.setZoneEnabled(zoneId, true, { durationMs: 0 })).toBe(true);
            expect(controller.getState().zones[zoneId].enabled).toBe(true);
            for (const entry of zones[zoneId].lights) {
                expect(entry.light.intensity).toBeGreaterThan(0);
                expect(entry.light.visible).toBe(true);
            }
        }

        // Intensity and color updates
        expect(controller.setZoneIntensity('study', 1.5, { durationMs: 0 })).toBe(true);
        expect(controller.getState().zones.study.intensity).toBe(1.5);
        expect(zones.study.lights[0].light.intensity).toBeCloseTo(
            zones.study.lights[0].baseIntensity * 1.5,
            5
        );

        expect(controller.setZoneColor('kitchen', '#00d4ff', { durationMs: 0 })).toBe(true);
        expect(controller.getState().zones.kitchen.color).toBe('#00d4ff');
        const expectedColor = new THREE.Color('#00d4ff');
        expect(zones.kitchen.lights[0].light.color.r).toBeCloseTo(expectedColor.r, 4);
        expect(zones.kitchen.lights[0].light.color.g).toBeCloseTo(expectedColor.g, 4);
        expect(zones.kitchen.lights[0].light.color.b).toBeCloseTo(expectedColor.b, 4);

        // Rig toggle off & on
        controller.setRigEnabled(false, { durationMs: 0 });
        expect(controller.getState().rigEnabled).toBe(false);
        for (const light of controller.lightingSystem.getLights()) {
            expect(light.intensity).toBe(0);
            expect(light.visible).toBe(false);
        }

        controller.setRigIntensity(1.8, { durationMs: 0 });
        controller.setRigEnabled(true, { durationMs: 0 });
        expect(controller.getState().rigEnabled).toBe(true);
        expect(controller.getState().rigIntensity).toBe(1.8);
        expect(
            controller.lightingSystem.getLights().some((l) => l.visible && l.intensity > 0)
        ).toBe(true);

        // Warm reset & re-sync
        controller.resetWarmLighting({ durationMs: 0 });
        expect(controller.getState().syncZonesWithLesson).toBe(false);
        controller.setSyncZonesWithLesson(true, { durationMs: 0 });
        expect(controller.getState().syncZonesWithLesson).toBe(true);
        assertNoNaNLightsAndZones(controller, zones);
    });
});

describe('WalkController virtual touch & idle rest + keyboard guard', () => {
    const originalDocument = globalThis.document;

    afterEach(() => {
        globalThis.document = originalDocument;
    });

    it('moves player smoothly via setVirtualInput, reports hasActiveInput, and snaps velocity to 0 below 1e-4 so isIdle becomes true', () => {
        const walk = new WalkController({ x: 0, z: 0, yaw: 0 });
        expect(walk.hasActiveInput()).toBe(false);
        expect(walk.isIdle).toBe(true);

        // Forward stick input
        walk.setVirtualInput(1, 0, false);
        expect(walk.hasActiveInput()).toBe(true);
        expect(walk.isIdle).toBe(false);

        for (let i = 0; i < 30; i++) {
            walk.update(1 / 60);
        }
        const walkDist = walk.position.x;
        expect(walkDist).toBeGreaterThan(0.5);
        expect(Math.abs(walk.position.z)).toBeLessThan(1e-6);

        // Sprint stick input covers more ground than walk speed
        const sprintWalk = new WalkController({ x: 0, z: 0, yaw: 0 });
        sprintWalk.setVirtualInput(1, 0, true);
        for (let i = 0; i < 30; i++) {
            sprintWalk.update(1 / 60);
        }
        expect(sprintWalk.position.x).toBeGreaterThan(walkDist * 1.4);

        // Releasing virtual input clears active input and decays velocity to exact zero snap
        walk.setVirtualInput(0, 0, false);
        expect(walk.hasActiveInput()).toBe(false);
        expect(walk.isIdle).toBe(false); // still decelerating from residual velocity

        // Step up to 2 seconds until velocity drops below 1e-4 and snaps to { x: 0, z: 0 }
        let settledStep = -1;
        for (let i = 0; i < 120; i++) {
            walk.update(1 / 60);
            if (walk.isIdle) {
                settledStep = i;
                break;
            }
        }
        expect(settledStep).toBeGreaterThan(0);
        expect(walk.velocity).toEqual({ x: 0, z: 0 });
        expect(walk.isIdle).toBe(true);

        // Sub-deadzone & non-finite virtual inputs are sanitized safely
        walk.setVirtualInput(0.0005, Number.NaN, false);
        expect(walk.hasActiveInput()).toBe(false);
        expect(walk.isIdle).toBe(true);
    });

    it('createKeyboardTracker ignores keydowns in INPUT, TEXTAREA, SELECT, contentEditable, or open <dialog>', () => {
        const target = createMockEventTarget();
        const tracker = createKeyboardTracker(target);

        const blockedTargets = [
            { tagName: 'INPUT', isContentEditable: false },
            { tagName: 'TEXTAREA', isContentEditable: false },
            { tagName: 'SELECT', isContentEditable: false },
            { tagName: 'DIV', isContentEditable: true },
            {
                tagName: 'BUTTON',
                isContentEditable: false,
                closest: (sel) => (sel === 'dialog[open]' ? {} : null)
            }
        ];

        for (const el of blockedTargets) {
            target.dispatch('keydown', { code: 'KeyW', target: el, preventDefault: vi.fn() });
            expect(tracker.pressed('KeyW')).toBe(false);
        }

        // Open <dialog> anywhere in document also blocks navigation
        globalThis.document = {
            querySelector: (sel) => (sel === 'dialog[open]' ? { open: true } : null)
        };
        target.dispatch('keydown', {
            code: 'KeyW',
            target: { tagName: 'CANVAS', isContentEditable: false }
        });
        expect(tracker.pressed('KeyW')).toBe(false);

        // Normal target with no open dialog activates pressed state and clears on keyup/blur
        globalThis.document = { querySelector: () => null };
        target.dispatch('keydown', {
            code: 'KeyW',
            target: { tagName: 'CANVAS', isContentEditable: false }
        });
        expect(tracker.pressed('KeyW')).toBe(true);

        target.dispatch('keyup', { code: 'KeyW' });
        expect(tracker.pressed('KeyW')).toBe(false);

        target.dispatch('keydown', {
            code: 'KeyD',
            target: { tagName: 'BODY', isContentEditable: false }
        });
        expect(tracker.pressed('KeyD')).toBe(true);
        target.dispatch('blur');
        expect(tracker.pressed('KeyD')).toBe(false);

        tracker.dispose();
    });
});

describe('createRenderScheduler on-demand smart render', () => {
    it('wakes on requestRender(), keeps scheduling while walking/transitioning, and stops completely once idle', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
        const renderer = createMockRenderer();
        const zones = createMockZones();

        const walk = new WalkController({ x: 0, z: 0, yaw: 0 });
        const lighting = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones,
            defaultDurationMs: 250
        });
        lighting.setLesson('hsv', { durationMs: 0 });

        let nextId = 1;
        const queued = new Map();
        const stateTransitions = [];
        let renderedFrames = 0;

        const scheduler = createRenderScheduler({
            requestFrame: (cb) => {
                const id = nextId++;
                queued.set(id, cb);
                return id;
            },
            cancelFrame: (id) => {
                queued.delete(id);
            },
            onStateChange: (active) => stateTransitions.push(active),
            onFrame: () => {
                renderedFrames++;
                walk.update(1 / 60);
                lighting.update(1 / 60);
                return !walk.isIdle || lighting.isTransitioning;
            }
        });

        const flushFrame = (now = 0) => {
            const first = queued.entries().next();
            if (first.done) return false;
            const [id, cb] = first.value;
            queued.delete(id);
            cb(now);
            return true;
        };

        // Initially idle and unscheduled
        expect(scheduler.isScheduled).toBe(false);
        expect(scheduler.isActive).toBe(false);

        // Trigger both virtual stick movement and a lesson transition
        walk.setVirtualInput(1, 0, false);
        lighting.setLesson('triadic', { durationMs: 250 });
        scheduler.requestRender();

        expect(scheduler.isScheduled).toBe(true);
        expect(scheduler.isActive).toBe(true);
        expect(stateTransitions).toEqual([true]);

        // Run a few active frames -> still scheduled
        for (let i = 0; i < 5; i++) {
            expect(flushFrame(i * 16.6)).toBe(true);
            expect(scheduler.isScheduled).toBe(true);
            expect(scheduler.isActive).toBe(true);
        }

        // Release stick and run frames until walk hits idle snap and transition completes
        walk.setVirtualInput(0, 0, false);
        let guard = 0;
        while (scheduler.isScheduled && guard < 200) {
            flushFrame((guard + 5) * 16.6);
            guard++;
        }

        expect(walk.isIdle).toBe(true);
        expect(lighting.isTransitioning).toBe(false);
        expect(scheduler.isScheduled).toBe(false);
        expect(scheduler.isActive).toBe(false);
        expect(queued.size).toBe(0);
        expect(stateTransitions).toEqual([true, false]);

        const countAtRest = renderedFrames;
        // No frames run while idle
        expect(flushFrame()).toBe(false);
        expect(renderedFrames).toBe(countAtRest);

        // Wakes cleanly on subsequent requestRender() and disposes cleanly
        scheduler.requestRender();
        expect(scheduler.isScheduled).toBe(true);
        expect(scheduler.isActive).toBe(true);
        scheduler.dispose();
        expect(scheduler.isScheduled).toBe(false);
        expect(scheduler.isActive).toBe(false);
        expect(queued.size).toBe(0);
    });

    it('pause() cancels any queued rAF immediately, emits onStateChange(false), and allows later resume via requestRender()', () => {
        let nextId = 1;
        const queued = new Map();
        const cancelFrame = vi.fn((id) => queued.delete(id));
        const onStateChange = vi.fn();
        const onFrame = vi.fn(() => true);

        const scheduler = createRenderScheduler({
            requestFrame: (cb) => {
                const id = nextId++;
                queued.set(id, cb);
                return id;
            },
            cancelFrame,
            onStateChange,
            onFrame
        });

        scheduler.requestRender();
        expect(scheduler.isScheduled).toBe(true);
        expect(scheduler.isActive).toBe(true);
        expect(onStateChange).toHaveBeenLastCalledWith(true);
        expect(queued.size).toBe(1);

        // pause() cancels the queued rAF and flips active -> false immediately
        scheduler.pause();
        expect(cancelFrame).toHaveBeenCalledTimes(1);
        expect(queued.size).toBe(0);
        expect(scheduler.isScheduled).toBe(false);
        expect(scheduler.isActive).toBe(false);
        expect(onStateChange).toHaveBeenLastCalledWith(false);
        expect(onFrame).not.toHaveBeenCalled();

        // Calling pause() again while already paused is a safe idempotent no-op
        scheduler.pause();
        expect(onStateChange).toHaveBeenCalledTimes(2);

        // Unlike dispose(), pause() allows resuming via requestRender()
        scheduler.requestRender();
        expect(scheduler.isScheduled).toBe(true);
        expect(scheduler.isActive).toBe(true);
        expect(onStateChange).toHaveBeenLastCalledWith(true);
        expect(queued.size).toBe(1);

        scheduler.dispose();
    });
});

describe('R1 Universal Non-Exclusivity Check (Apartment)', () => {
    it('apartment.html and src/apartment/** contain zero UPCA-exclusive strings', () => {
        const forbidden = /upca|pca\.edu\.co|polit[eé]cnico/i;
        const filesToScan = [
            resolve(ROOT_DIR, 'index.html'),
            resolve(ROOT_DIR, 'studio.html'),
            resolve(ROOT_DIR, 'apartment.html'),
            ...collectFilesRecursive(resolve(ROOT_DIR, 'src/apartment'))
        ];

        expect(filesToScan.length).toBeGreaterThan(5);
        for (const filePath of filesToScan) {
            const content = readFileSync(filePath, 'utf8');
            expect(content, `Institutional string found in ${filePath}`).not.toMatch(forbidden);
        }

        for (const lang of ['es', 'en']) {
            const serialized = JSON.stringify(getApartmentCopy(lang));
            expect(serialized).not.toMatch(forbidden);
        }
    });

    it('index.html (default Apartment 4A view) provides #teach-panel, #controls-panel, #apt-joy-move, and #apt-touch-look', () => {
        const html = readFileSync(resolve(ROOT_DIR, 'index.html'), 'utf8');
        expect(html).toContain('id="teach-panel"');
        expect(html).toContain('id="controls-panel"');
        expect(html).toContain('id="apt-joy-move"');
        expect(html).toContain('id="apt-touch-look"');
    });
});

describe('buildApartment Node execution, R2 geometry fixes, SpotLights, Calibration Trio & 3D wall switches', () => {
    it('executes buildApartment(new THREE.Scene()) cleanly in Node and verifies fixed prop geometry & bounds', () => {
        const scene = new THREE.Scene();
        const apt = buildApartment(scene);

        expect(apt.group).toBeTruthy();
        expect(apt.zones).toBeTruthy();
        expect(apt.switches).toBeTruthy();
        expect(typeof apt.updateSwitchVisual).toBe('function');

        // 1. tvGlow strictly inside APARTMENT.bounds (not x < -6.0)
        const tvGlow = apt.group.getObjectByName('living-tv-glow');
        expect(tvGlow).toBeDefined();
        expect(tvGlow.isPointLight).toBe(true);
        expect(tvGlow.position.x).toBeGreaterThan(APARTMENT.bounds.minX);
        expect(tvGlow.position.x).toBeLessThan(APARTMENT.bounds.maxX);
        expect(tvGlow.position.z).toBeGreaterThan(APARTMENT.bounds.minZ);
        expect(tvGlow.position.z).toBeLessThan(APARTMENT.bounds.maxZ);
        expect(tvGlow.position.x).toBeCloseTo(-5.08, 3);

        // 2. tvScreen geometry is (1.52, 0.86)
        const tvScreen = apt.group.getObjectByName('tv-screen');
        expect(tvScreen).toBeDefined();
        expect(tvScreen.geometry.parameters.width).toBeCloseTo(1.52, 5);
        expect(tvScreen.geometry.parameters.height).toBeCloseTo(0.86, 5);

        // 3. monitor-frame & monitor-screen face +Z
        const monitorFrame = apt.group.getObjectByName('monitor-frame');
        const monitorScreen = apt.group.getObjectByName('monitor-screen');
        expect(monitorFrame).toBeDefined();
        expect(monitorScreen).toBeDefined();
        expect(monitorFrame.geometry.parameters.width).toBeGreaterThan(
            monitorFrame.geometry.parameters.depth
        );
        expect(monitorScreen.rotation.y).toBeCloseTo(0, 5);
        expect(monitorScreen.position.z).toBeGreaterThan(monitorFrame.position.z);

        // 4. office-chair-back is on +Z side of seat
        const chairSeat = apt.group.getObjectByName('office-chair-seat');
        const chairBack = apt.group.getObjectByName('office-chair-back');
        expect(chairSeat).toBeDefined();
        expect(chairBack).toBeDefined();
        expect(chairBack.position.z).toBeGreaterThan(chairSeat.position.z);

        // 5. microwave-window is on -X face of microwave
        const microwave = apt.group.getObjectByName('microwave');
        const microwaveWindow = apt.group.getObjectByName('microwave-window');
        expect(microwave).toBeDefined();
        expect(microwaveWindow).toBeDefined();
        expect(microwaveWindow.position.x).toBeLessThan(microwave.position.x);
        expect(microwaveWindow.rotation.y).toBeCloseTo(-Math.PI / 2, 4);

        // 6. Calibration Trio props on coffeeTable & studioFocal unchanged
        expect(APARTMENT.studioFocal).toEqual({ x: 1.5, y: 0.9, z: 0.2 });
        expect(apt.group.getObjectByName('calibration-pedestal')).toBeDefined();
        expect(apt.group.getObjectByName('calibration-matte-sphere')).toBeDefined();
        expect(apt.group.getObjectByName('calibration-metal-cylinder')).toBeDefined();
        expect(apt.group.getObjectByName('calibration-gray-card')).toBeDefined();
    });

    it('keeps castShadow === false on all 5 task SpotLights and target.parent === group on all 10 SpotLights (5 task + 5 recessed cans)', () => {
        const scene = new THREE.Scene();
        const apt = buildApartment(scene);

        const spotNames = [
            'study-desk-lamp',
            'study-whiteboard-spot',
            'kitchen-hood-spot',
            'kitchen-pendant-spot-1',
            'kitchen-pendant-spot-2'
        ];

        const foundSpots = [];
        apt.group.traverse((obj) => {
            if (obj.isSpotLight) foundSpots.push(obj);
        });
        expect(foundSpots).toHaveLength(10);
        for (const spot of foundSpots) {
            expect(spot.target.parent).toBe(apt.group);
        }

        for (const name of spotNames) {
            const spot = apt.group.getObjectByName(name);
            expect(spot, `Missing SpotLight ${name}`).toBeDefined();
            expect(spot.isSpotLight).toBe(true);
            expect(spot.castShadow).toBe(false);
            expect(spot.target.parent).toBe(apt.group);
        }
    });

    it('creates physical 3D wall switches, updates rocker tilt, and syncs ${zoneId}-switch-led emissives', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
        const renderer = createMockRenderer();
        const apt = buildApartment(scene);

        const controller = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones: apt.zones
        });
        controller.setLesson('complementary', { durationMs: 0 });

        for (const zoneId of ZONE_IDS) {
            const sw = apt.switches[zoneId];
            expect(sw, `Missing wall switch for ${zoneId}`).toBeDefined();
            expect(sw.hitTarget.userData.zoneSwitch).toBe(zoneId);
            expect(sw.rocker.userData.zoneSwitch).toBe(zoneId);

            // updateSwitchVisual tilts rocker.rotation.x
            expect(apt.updateSwitchVisual(zoneId, false)).toBe(true);
            const offRotX = sw.rocker.rotation.x;
            expect(apt.updateSwitchVisual(zoneId, true)).toBe(true);
            const onRotX = sw.rocker.rotation.x;
            expect(onRotX).not.toBe(offRotX);

            // switch-led emissive exists and syncs when zone toggles on/off
            const ledEntry = apt.zones[zoneId].emissives.find(
                (e) => e.id === `${zoneId}-switch-led`
            );
            expect(ledEntry, `Missing ${zoneId}-switch-led emissive`).toBeDefined();
            expect(ledEntry.material.emissiveIntensity).toBeGreaterThan(0);

            expect(controller.toggleZone(zoneId, { durationMs: 0 })).toBe(true);
            expect(controller.getState().zones[zoneId].enabled).toBe(false);
            expect(ledEntry.material.emissiveIntensity).toBe(0);

            expect(controller.toggleZone(zoneId, { durationMs: 0 })).toBe(true);
            expect(controller.getState().zones[zoneId].enabled).toBe(true);
            expect(ledEntry.material.emissiveIntensity).toBeGreaterThan(0);
        }

        expect(controller.toggleZone('nonexistent', { durationMs: 0 })).toBe(false);
    });

    it('enforces bounded shadow casters (moon-light + 2 hero living downlights), pairwise-disjoint zone emissive materials, scene.environment preservation, updateSwitchVisual guards, and bounded instanced books', () => {
        const scene = new THREE.Scene();
        const apt = buildApartment(scene);

        // 1. Bounded on-demand shadow-casting lights out of 16 total lights (moon + 2 living downlights)
        const allLights = [];
        const shadowCasters = [];
        apt.group.traverse((obj) => {
            if (obj.isLight) {
                allLights.push(obj);
                if (obj.castShadow) shadowCasters.push(obj.name);
            }
        });
        expect(allLights).toHaveLength(16);
        expect(shadowCasters).toEqual(['moon-light', 'can-light-living', 'can-light-living']);
        expect(apt.ambient.moon.target.parent).toBe(apt.group);

        // 2. Pairwise-disjoint zone emissive material sets & expected counts (deduped living-can-mesh + laptop-screen)
        expect(apt.zones.living.lights).toHaveLength(5);
        expect(apt.zones.living.emissives).toHaveLength(5);
        expect(apt.zones.study.lights).toHaveLength(3);
        expect(apt.zones.study.emissives).toHaveLength(5);
        expect(apt.zones.kitchen.lights).toHaveLength(5);
        expect(apt.zones.kitchen.emissives).toHaveLength(6);

        // Every zone has strictly unique emissive material instances (no duplicate entries)
        for (const zoneId of ZONE_IDS) {
            const mats = apt.zones[zoneId].emissives.map((e) => e.material);
            expect(new Set(mats).size, `Duplicate emissive materials in zone "${zoneId}"`).toBe(
                mats.length
            );
        }

        const zoneMaterials = Object.fromEntries(
            ZONE_IDS.map((id) => [id, new Set(apt.zones[id].emissives.map((e) => e.material))])
        );
        for (let i = 0; i < ZONE_IDS.length; i++) {
            for (let j = i + 1; j < ZONE_IDS.length; j++) {
                const a = ZONE_IDS[i];
                const b = ZONE_IDS[j];
                for (const mat of zoneMaterials[a]) {
                    expect(
                        zoneMaterials[b].has(mat),
                        `Material shared between zones "${a}" and "${b}"`
                    ).toBe(false);
                }
            }
        }

        // 3. scene.environment created when null, preserved when pre-set
        expect(scene.environment).toBeTruthy();

        const presetEnv = new THREE.Texture();
        const sceneWithEnv = new THREE.Scene();
        sceneWithEnv.environment = presetEnv;
        buildApartment(sceneWithEnv);
        expect(sceneWithEnv.environment).toBe(presetEnv);

        // 4. updateSwitchVisual prototype-pollution & unknown-zone guards
        expect(apt.updateSwitchVisual('__proto__', false)).toBe(false);
        expect(apt.updateSwitchVisual('constructor', false)).toBe(false);
        expect(apt.updateSwitchVisual('toString', true)).toBe(false);
        expect(apt.updateSwitchVisual('unknown', true)).toBe(false);

        // 5. Instanced books count and finite matrix bounds inside bookshelf.box
        const books = apt.group.getObjectByName('books');
        expect(books).toBeInstanceOf(THREE.InstancedMesh);
        expect(books.count).toBeGreaterThan(0);
        expect(books.count).toBeLessThanOrEqual(300);

        const shelfBox = APARTMENT.furniture.bookshelf.box;
        const mat4 = new THREE.Matrix4();
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        for (let i = 0; i < books.count; i++) {
            books.getMatrixAt(i, mat4);
            for (const el of mat4.elements) {
                expect(Number.isFinite(el)).toBe(true);
            }
            mat4.decompose(pos, quat, scale);
            expect(pos.x).toBeGreaterThanOrEqual(shelfBox.minX);
            expect(pos.x).toBeLessThanOrEqual(shelfBox.maxX);
            expect(pos.z).toBeGreaterThanOrEqual(shelfBox.minZ);
            expect(pos.z).toBeLessThanOrEqual(shelfBox.maxZ);
            expect(pos.y).toBeGreaterThan(0);
            expect(pos.y).toBeLessThan(APARTMENT.furniture.bookshelf.height);
        }
    });
});

describe('Kelvin temperature mapping & architectural MOOD_PRESETS', () => {
    it('kelvinToHex matches WARMTH_PRESETS anchors and clamps [1800, 10000]', () => {
        expect(kelvinToHex(2700)).toBe(WARMTH_PRESETS.warm);
        expect(kelvinToHex(4000)).toBe(WARMTH_PRESETS.neutral);
        expect(kelvinToHex(6500)).toBe(WARMTH_PRESETS.cool);

        expect(kelvinToHex(500)).toBe(kelvinToHex(1800));
        expect(kelvinToHex(25000)).toBe(kelvinToHex(10000));
        expect(kelvinToHex(Number.NaN)).toBe(kelvinToHex(4000));
    });

    it('setZoneTemperature updates color and kelvin; direct setZoneColor clears kelvin to null and disables syncZonesWithLesson', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
        const renderer = createMockRenderer();
        const zones = createMockZones();

        const controller = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones
        });
        controller.setLesson('hsv', { durationMs: 0 });
        expect(controller.getState().syncZonesWithLesson).toBe(true);

        expect(controller.setZoneTemperature('living', 2700, { durationMs: 0 })).toBe(true);
        expect(controller.getState().zones.living.kelvin).toBe(2700);
        expect(controller.getState().zones.living.color).toBe(kelvinToHex(2700));
        expect(controller.getState().syncZonesWithLesson).toBe(false);

        expect(controller.setZoneTemperature('study', 99999, { durationMs: 0 })).toBe(true);
        expect(controller.getState().zones.study.kelvin).toBe(10000);
        expect(controller.getState().zones.study.color).toBe(kelvinToHex(10000));

        // Direct setZoneColor must clear kelvin to null AND disable syncZonesWithLesson
        controller.setSyncZonesWithLesson(true, { durationMs: 0 });
        expect(controller.getState().syncZonesWithLesson).toBe(true);
        expect(controller.setZoneColor('living', '#00d4ff', { durationMs: 0 })).toBe(true);
        expect(controller.getState().zones.living.color).toBe('#00d4ff');
        expect(controller.getState().zones.living.kelvin).toBeNull();
        expect(controller.getState().syncZonesWithLesson).toBe(false);
    });

    it('applyMoodPreset applies all 4 mood presets, disables syncZonesWithLesson, rejects unknown IDs, and stays NaN-free across update()', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
        const renderer = createMockRenderer();
        const zones = createMockZones();

        const controller = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones,
            defaultDurationMs: 300
        });
        controller.setLesson('hsv', { durationMs: 0 });

        expect(controller.applyMoodPreset('unknown_mood')).toBe(false);
        expect(controller.getState().syncZonesWithLesson).toBe(true);

        const moodIds = ['cozy_2700k', 'gallery_4000k', 'daylight_6500k', 'warm_cool_split'];
        for (const moodId of moodIds) {
            expect(MOOD_PRESETS[moodId]).toBeDefined();
            controller.setSyncZonesWithLesson(true, { durationMs: 0 });

            expect(controller.applyMoodPreset(moodId, { durationMs: 300 })).toBe(true);
            const state = controller.getState();
            expect(state.syncZonesWithLesson).toBe(false);

            for (const zoneId of ZONE_IDS) {
                expect(state.zones[zoneId].kelvin).toBe(MOOD_PRESETS[moodId].zones[zoneId].kelvin);
                expect(state.zones[zoneId].color).toBe(MOOD_PRESETS[moodId].zones[zoneId].color);
            }

            controller.update(0.15);
            assertNoNaNLightsAndZones(controller, zones);
            for (let i = 0; i < 20; i++) controller.update(1 / 60);
            expect(controller.isTransitioning).toBe(false);
            assertNoNaNLightsAndZones(controller, zones);
        }
    });

    it('rejects prototype-pollution keys and invalid hex colors without mutating Object.prototype', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
        const renderer = createMockRenderer();
        const zones = createMockZones();

        const controller = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones
        });
        controller.setLesson('hsv', { durationMs: 0 });
        controller.setZoneColor('living', '#ffc98a', { durationMs: 0 });
        const beforeState = controller.getState();

        const beforeProtoDesc = Object.fromEntries(
            ['__proto__', 'toString', 'constructor'].map((k) => [
                k,
                Object.getOwnPropertyDescriptor(Object.prototype, k)
            ])
        );

        for (const badZone of ['__proto__', 'toString', 'constructor']) {
            expect(controller.toggleZone(badZone, { durationMs: 0 })).toBe(false);
            expect(controller.setZoneEnabled(badZone, false, { durationMs: 0 })).toBe(false);
            expect(controller.setZoneIntensity(badZone, 0.5, { durationMs: 0 })).toBe(false);
            expect(controller.setZoneColor(badZone, '#ffffff', { durationMs: 0 })).toBe(false);
            expect(controller.setZoneTemperature(badZone, 4000, { durationMs: 0 })).toBe(false);
            expect(Object.getOwnPropertyDescriptor(Object.prototype, badZone)).toEqual(
                beforeProtoDesc[badZone]
            );
            expect({}.enabled).toBeUndefined();
            expect({}.intensity).toBeUndefined();
            expect({}.color).toBeUndefined();
            expect({}.kelvin).toBeUndefined();
        }

        for (const badMood of ['__proto__', 'toString']) {
            expect(controller.applyMoodPreset(badMood)).toBe(false);
            expect(controller.getState().syncZonesWithLesson).toBe(beforeState.syncZonesWithLesson);
            expect(controller.getState().rigEnabled).toBe(beforeState.rigEnabled);
            expect(controller.getState().rigIntensity).toBe(beforeState.rigIntensity);
        }

        expect(controller.setZoneColor('living', 'not-a-hex', { durationMs: 0 })).toBe(false);
        expect(controller.getState().zones.living.color).toBe('#ffc98a');
    });

    it('aligns MOOD_PRESETS.warm_cool_split with Prompt #7 (living 2700K -> kitchen 6500K warm-to-cool boundary)', () => {
        const split = MOOD_PRESETS.warm_cool_split;
        expect(split).toBeDefined();
        expect(split.zones.living.enabled).toBe(true);
        expect(split.zones.living.intensity).toBe(1.25);
        expect(split.zones.living.kelvin).toBe(2700);
        expect(split.zones.living.color).toBe(kelvinToHex(2700));

        expect(split.zones.study.enabled).toBe(true);
        expect(split.zones.study.intensity).toBe(0.95);
        expect(split.zones.study.kelvin).toBe(4000);
        expect(split.zones.study.color).toBe(kelvinToHex(4000));

        expect(split.zones.kitchen.enabled).toBe(true);
        expect(split.zones.kitchen.intensity).toBe(1.25);
        expect(split.zones.kitchen.kelvin).toBe(6500);
        expect(split.zones.kitchen.color).toBe(kelvinToHex(6500));

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
        const renderer = createMockRenderer();
        const zones = createMockZones();
        const controller = new ApartmentLightingController({ scene, camera, renderer, zones });

        expect(controller.applyMoodPreset('warm_cool_split', { durationMs: 0 })).toBe(true);
        const state = controller.getState();
        expect(state.zones.living.kelvin).toBe(2700);
        expect(state.zones.kitchen.kelvin).toBe(6500);

        const warmColor = new THREE.Color(kelvinToHex(2700));
        const coolColor = new THREE.Color(kelvinToHex(6500));
        expect(zones.living.lights[0].light.color.r).toBeCloseTo(warmColor.r, 4);
        expect(zones.living.lights[0].light.color.b).toBeCloseTo(warmColor.b, 4);
        expect(zones.kitchen.lights[0].light.color.r).toBeCloseTo(coolColor.r, 4);
        expect(zones.kitchen.lights[0].light.color.b).toBeCloseTo(coolColor.b, 4);
    });

    it('enforces Kelvin precedence over hex color in _buildZoneTargets() and applyState() (matching Unity ApartmentZoneController.Tint)', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
        const renderer = createMockRenderer();
        const zones = createMockZones();
        const controller = new ApartmentLightingController({ scene, camera, renderer, zones });
        controller.setLesson('hsv', { durationMs: 0 });

        // 1. Direct _buildZoneTargets() precedence: kelvin !== null overrides conflicting state.color
        controller.zoneState.living.color = '#ff0000';
        controller.zoneState.living.kelvin = 6500;
        const targets = controller._buildZoneTargets('living');
        const expectedCool = new THREE.Color(kelvinToHex(6500));
        const practicalTarget = targets.find(
            (t) => t.kind === 'light' && t.target === zones.living.lights[0].light
        );
        const shadeTarget = targets.find(
            (t) => t.kind === 'emissive' && t.target === zones.living.emissives[0].material
        );
        expect(practicalTarget.toColor.r).toBeCloseTo(expectedCool.r, 4);
        expect(practicalTarget.toColor.g).toBeCloseTo(expectedCool.g, 4);
        expect(practicalTarget.toColor.b).toBeCloseTo(expectedCool.b, 4);
        expect(shadeTarget.toColor.r).toBeCloseTo(expectedCool.r, 4);
        expect(shadeTarget.toColor.g).toBeCloseTo(expectedCool.g, 4);
        expect(shadeTarget.toColor.b).toBeCloseTo(expectedCool.b, 4);

        // 2. applyState() enforces Kelvin precedence when kelvin !== null and uses custom hex when kelvin === null
        expect(
            controller.applyState(
                {
                    rigEnabled: true,
                    rigIntensity: 1.1,
                    zones: {
                        living: { enabled: true, intensity: 1.2, kelvin: 2700, color: '#00ff00' },
                        study: { enabled: true, intensity: 0.9, kelvin: null, color: '#00d4ff' },
                        kitchen: { enabled: false, intensity: 1.0, kelvin: 6500, color: '#ff00ff' }
                    }
                },
                { durationMs: 0 }
            )
        ).toBe(true);

        const next = controller.getState();
        expect(next.zones.living.kelvin).toBe(2700);
        expect(next.zones.living.color).toBe(kelvinToHex(2700));
        expect(next.zones.study.kelvin).toBeNull();
        expect(next.zones.study.color).toBe('#00d4ff');
        expect(next.zones.kitchen.enabled).toBe(false);
        expect(next.zones.kitchen.kelvin).toBe(6500);
        expect(next.zones.kitchen.color).toBe(kelvinToHex(6500));

        const expectedWarm = new THREE.Color(kelvinToHex(2700));
        const expectedCyan = new THREE.Color('#00d4ff');
        expect(zones.living.lights[0].light.color.r).toBeCloseTo(expectedWarm.r, 4);
        expect(zones.living.lights[0].light.color.g).toBeCloseTo(expectedWarm.g, 4);
        expect(zones.living.lights[0].light.color.b).toBeCloseTo(expectedWarm.b, 4);
        expect(zones.study.lights[0].light.color.r).toBeCloseTo(expectedCyan.r, 4);
        expect(zones.study.lights[0].light.color.g).toBeCloseTo(expectedCyan.g, 4);
        expect(zones.study.lights[0].light.color.b).toBeCloseTo(expectedCyan.b, 4);
    });
});

describe('P0/P1/P2 Geometry Placement, Shadow Budget, Notification Batching & Photometric Telemetry', () => {
    it('fixes P0 3D geometry placements: bookshelf books on shelf floors, proud wall art, Z-fight-free TV & laptop screens, non-emissive microwave, full-depth couch arm', () => {
        const scene = new THREE.Scene();
        const apt = buildApartment(scene);
        scene.updateMatrixWorld(true);

        // 1. Bookshelf books sit ON top of shelf floors and lying books are thin horizontal slabs (no 1m vertical blades)
        const books = apt.group.getObjectByName('books');
        const mat4 = new THREE.Matrix4();
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        const bayFloors = [0.04, 0.44, 0.88, 1.32, 1.76];
        let lyingCount = 0;
        for (let i = 0; i < books.count; i++) {
            books.getMatrixAt(i, mat4);
            mat4.decompose(pos, quat, scale);
            // Book bottom must sit on or above a shelf floor, never protruding below y = 0.03
            const halfH = scale.y * 0.5;
            expect(pos.y - halfH, `book[${i}] sunk below floor`).toBeGreaterThanOrEqual(0.035);
            expect(pos.y + halfH, `book[${i}] pierced top board`).toBeLessThanOrEqual(2.18);
            if (scale.x > 4) {
                // Lying book (scaled along X relative to 0.032 base thickness)
                lyingCount++;
                expect(scale.y, `lying book[${i}] height must be thin (<0.05m)`).toBeLessThan(0.05);
            } else {
                // Upright book must sit near one of the bay floors (above floorY, not hanging under it)
                const matchingFloor = bayFloors.find((f) => Math.abs(pos.y - halfH - f) < 0.015);
                expect(matchingFloor, `upright book[${i}] floating at y=${pos.y}`).toBeDefined();
            }
        }
        expect(lyingCount).toBeGreaterThanOrEqual(3);

        // 2. Wall artworks (art-1 west, art-2 east, art-3 south) sit strictly in front of their frames
        const art1 = apt.group.getObjectByName('art-1');
        const art2 = apt.group.getObjectByName('art-2');
        const art3 = apt.group.getObjectByName('art-3');
        expect(art1).toBeDefined();
        expect(art2).toBeDefined();
        expect(art3).toBeDefined();
        const wallInnerW = APARTMENT.bounds.minX + APARTMENT.bounds.wallThickness;
        const wallInnerE = APARTMENT.bounds.maxX - APARTMENT.bounds.wallThickness;
        const wallInnerS = APARTMENT.bounds.maxZ - APARTMENT.bounds.wallThickness;
        expect(art1.position.x).toBeGreaterThan(wallInnerW + 0.03);
        expect(art2.position.x).toBeLessThan(wallInnerE - 0.03);
        expect(art3.position.z).toBeLessThan(wallInnerS - 0.03);

        // 3. TV screen is strictly proud (+X) of tv-frame with zero Z-fighting
        const tvScreen = apt.group.getObjectByName('tv-screen');
        const tvFrame = apt.group.getObjectByName('tv-frame');
        expect(tvScreen).toBeDefined();
        expect(tvFrame).toBeDefined();
        const tvScreenBox = new THREE.Box3().setFromObject(tvScreen, true);
        const tvFrameBox = new THREE.Box3().setFromObject(tvFrame, true);
        expect(tvScreenBox.min.x - tvFrameBox.max.x).toBeGreaterThanOrEqual(0.002);

        // 4. Laptop screen is strictly proud of laptop-lid along local normal and wired into zones.living.emissives
        const laptopScreen = apt.group.getObjectByName('laptop-screen');
        const laptopLid = apt.group.getObjectByName('laptop-lid');
        expect(laptopScreen).toBeDefined();
        expect(laptopLid).toBeDefined();
        expect(laptopScreen.parent).toBe(laptopLid.parent);
        expect(laptopScreen.position.z).toBeGreaterThan(laptopLid.position.z + 0.005);
        expect(apt.zones.living.emissives.some((e) => e.id === 'living-laptop-screen')).toBe(true);

        // 5. Microwave window is non-emissive (does not share glowing display material)
        const microwaveWindow = apt.group.getObjectByName('microwave-window');
        expect(microwaveWindow).toBeDefined();
        expect(microwaveWindow.material.emissive.getHex()).toBe(0x000000);
        expect(microwaveWindow.material.emissiveMap).toBeNull();

        // 6. Couch armrests span full 1.7m couch depth
        const couchArm = apt.group.getObjectByName('couch-arm');
        expect(couchArm).toBeDefined();
        const couchArmBox = new THREE.Box3().setFromObject(couchArm, true);
        expect(couchArmBox.max.z - couchArmBox.min.z).toBeGreaterThanOrEqual(1.65);

        apt.dispose();
    });

    it('caps total runtime shadow casters to <= 4 across all 9 lessons, preserves fade-out visibility, batches onChange notifications, and exposes dispose()', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
        const renderer = createMockRenderer();
        const apt = buildApartment(scene);

        const changes = [];
        const controller = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones: apt.zones,
            ambient: apt.ambient,
            onChange: (meta) => changes.push(meta)
        });

        // 1. Every lesson keeps total scene shadow casters <= 4 (moon-light + 2 living downlights + at most 1 rig key)
        for (const lessonId of getPresetNames()) {
            changes.length = 0;
            controller.setLesson(lessonId, { durationMs: 0 });
            expect(changes).toHaveLength(1);
            expect(changes[0].affectsShadows).toBe(true);

            let shadowCasters = 0;
            scene.traverse((obj) => {
                if (obj.isLight && obj.castShadow) shadowCasters++;
            });
            expect(
                shadowCasters,
                `Lesson "${lessonId}" exceeded shadow budget (${shadowCasters} > 4)`
            ).toBeLessThanOrEqual(4);
        }

        // 2. Practical-only mutations batch into 1 notification with affectsShadows: false
        changes.length = 0;
        controller.toggleZone('living', { durationMs: 0 });
        expect(changes).toHaveLength(1);
        expect(changes[0].affectsShadows).toBe(false);

        changes.length = 0;
        controller.setZoneIntensity('living', 1.4, { durationMs: 0 });
        expect(changes).toHaveLength(1);
        expect(changes[0].affectsShadows).toBe(false);

        changes.length = 0;
        controller.setZoneTemperature('living', 2700, { durationMs: 300 });
        expect(changes).toHaveLength(1);
        expect(changes[0].affectsShadows).toBe(false);
        expect(controller.isTransitioning).toBe(true);
        expect(controller.isRigTransitioning).toBe(false);

        changes.length = 0;
        controller.applyMoodPreset('warm_cool_split', { durationMs: 0 });
        expect(changes).toHaveLength(1);
        expect(changes[0].affectsShadows).toBe(false);

        changes.length = 0;
        controller.resetWarmLighting({ durationMs: 0 });
        expect(changes).toHaveLength(1);
        expect(changes[0].affectsShadows).toBe(false);
        // Study zone has consistent kelvin & hex after resetWarmLighting
        const resetState = controller.getState();
        expect(resetState.zones.study.kelvin).toBe(2700);
        expect(resetState.zones.study.color).toBe(kelvinToHex(2700));

        // 3. setRigEnabled(false, 350) keeps lights visible during fade-out and hides on completion
        controller.setLesson('hsv', { durationMs: 0 });
        const rigLights = controller.lightingSystem.getLights();
        const initialIntensities = rigLights.map((l) => l.intensity);
        expect(rigLights.some((l) => l.visible && l.intensity > 0)).toBe(true);

        changes.length = 0;
        controller.setRigEnabled(false, { durationMs: 350 });
        expect(changes).toHaveLength(1);
        expect(changes[0].affectsShadows).toBe(true);
        expect(controller.isRigTransitioning).toBe(true);

        // Mid-fade (175ms): lights remain visible with smoothly decaying intensity
        controller.update(0.175);
        for (let i = 0; i < rigLights.length; i++) {
            if (initialIntensities[i] > 0) {
                expect(rigLights[i].visible).toBe(true);
                expect(rigLights[i].intensity).toBeGreaterThan(0);
                expect(rigLights[i].intensity).toBeLessThan(initialIntensities[i]);
            }
        }

        // End of fade: lights hide cleanly at intensity 0
        for (let i = 0; i < 20; i++) controller.update(1 / 60);
        expect(controller.isRigTransitioning).toBe(false);
        for (const light of rigLights) {
            expect(light.visible).toBe(false);
            expect(light.intensity).toBe(0);
        }

        // 4. dispose() clears rig lights and is idempotent
        controller.dispose();
        expect(controller.lightingSystem.getLights()).toHaveLength(0);
        expect(() => controller.dispose()).not.toThrow();

        apt.dispose();
    });

    it('computes accurate Calibration Trio metrics in getPhotometricTelemetry()', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
        const renderer = createMockRenderer();
        const apt = buildApartment(scene);

        const controller = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones: apt.zones
        });
        controller.setLesson('hsv', { durationMs: 0 });

        // 1. Default hsv lesson on real apartment geometry: balanced rig vs practical share
        const hsvTelemetry = controller.getPhotometricTelemetry();
        expect(hsvTelemetry.lessonId).toBe('hsv');
        expect(hsvTelemetry.subject).toEqual(APARTMENT.calibrationSubject);
        expect(hsvTelemetry.exposure).toBe(1.15);
        expect(hsvTelemetry.rigEnabled).toBe(true);
        expect(hsvTelemetry.rigSharePct).toBeGreaterThanOrEqual(40);
        expect(hsvTelemetry.practicalSharePct + hsvTelemetry.rigSharePct).toBeCloseTo(100, 0);
        expect(hsvTelemetry.keyToFillRatio).toBeGreaterThan(1);
        expect(hsvTelemetry.contrastStopsEv).toBeGreaterThan(0);
        expect(hsvTelemetry.activeLightCount).toBeGreaterThan(0);
        expect(hsvTelemetry.shadowCastingLightCount).toBe(4);
        expect(Object.keys(hsvTelemetry.zones)).toEqual(['living', 'study', 'kitchen']);

        // Passing exposure: null falls back to 1.15 (never 0)
        expect(controller.getPhotometricTelemetry({ exposure: null }).exposure).toBe(1.15);
        expect(controller.getPhotometricTelemetry({ exposure: 1.4 }).exposure).toBe(1.4);

        // 2. warm_cool_split reports 2700K–6500K spread (deltaK = 3800K)
        controller.applyMoodPreset('warm_cool_split', { durationMs: 0 });
        const splitTelemetry = controller.getPhotometricTelemetry();
        expect(splitTelemetry.cctRange.min).toBe(2700);
        expect(splitTelemetry.cctRange.max).toBe(6500);
        expect(splitTelemetry.cctRange.deltaK).toBe(3800);
        expect(splitTelemetry.cctRange.activeKelvins).toEqual([2700, 4000, 6500]);

        // 3. Rig disabled with practicals active -> rigSharePct === 0, practicalSharePct === 100
        controller.setRigEnabled(false, { durationMs: 0 });
        const practicalOnly = controller.getPhotometricTelemetry();
        expect(practicalOnly.rigEnabled).toBe(false);
        expect(practicalOnly.rigSharePct).toBe(0);
        expect(practicalOnly.practicalSharePct).toBe(100);
        expect(practicalOnly.shadowCastingLightCount).toBe(3);

        // 4. All zones off & rig off -> clean zero/null metrics without NaN
        for (const zoneId of ZONE_IDS) {
            controller.setZoneEnabled(zoneId, false, { durationMs: 0 });
        }
        const dark = controller.getPhotometricTelemetry();
        expect(dark.totalLux).toBe(0);
        expect(dark.rigSharePct).toBe(0);
        expect(dark.practicalSharePct).toBe(0);
        expect(dark.activeLightCount).toBe(0);
        expect(dark.keyToFillRatio).toBeNull();
        expect(dark.contrastStopsEv).toBeNull();
        expect(dark.cctRange).toEqual({ min: null, max: null, deltaK: 0, activeKelvins: [] });

        // 5. Custom subjectPosition is honored
        controller.setZoneEnabled('kitchen', true, { durationMs: 0 });
        const customSubject = { x: 4.5, y: 1.0, z: -1.5 };
        const kitchenSpot = controller.getPhotometricTelemetry({
            subjectPosition: customSubject
        });
        expect(kitchenSpot.subject).toEqual(customSubject);
        expect(kitchenSpot.zones.kitchen.lux).toBeGreaterThan(0);

        controller.dispose();
        apt.dispose();
    });

    it('dynamically updates 1st-bounce HemisphereLight GI with active zone CCT and dims cleanly when unlit', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.05, 140);
        const renderer = { ...createMockRenderer(), toneMapping: THREE.AgXToneMapping };
        const apt = buildApartment(scene);

        const controller = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones: apt.zones,
            ambient: apt.ambient
        });

        controller.applyMoodPreset('cozy_2700k', { durationMs: 0 });
        const warmBounceB = apt.ambient.hemisphere.groundColor.b;
        const warmBounceR = apt.ambient.hemisphere.groundColor.r;
        expect(warmBounceR).toBeGreaterThan(warmBounceB);
        expect(controller.getPhotometricTelemetry().toneMapping).toBe('AgX');

        controller.applyMoodPreset('daylight_6500k', { durationMs: 0 });
        const coolBounceB = apt.ambient.hemisphere.groundColor.b;
        expect(coolBounceB).toBeGreaterThan(warmBounceB);

        const litHemiIntensity = apt.ambient.hemisphere.intensity;
        controller.setRigEnabled(false, { durationMs: 0 });
        for (const zoneId of ZONE_IDS) {
            controller.setZoneEnabled(zoneId, false, { durationMs: 0 });
        }
        expect(apt.ambient.hemisphere.intensity).toBeLessThan(litHemiIntensity * 0.5);

        controller.dispose();
        apt.dispose();
    });

    it('synchronizes Level 3 Cycles GI zone weights linearly across warm_cool_split, zone toggles, and unlit moonlight mode', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.05, 140);
        const renderer = { ...createMockRenderer(), toneMapping: THREE.AgXToneMapping };
        const apt = buildApartment(scene);
        expect(apt.giUniforms).toBeDefined();
        expect(apt.giUniforms.uGiLoaded.value).toBe(0);

        const controller = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones: apt.zones,
            ambient: apt.ambient,
            giUniforms: apt.giUniforms
        });

        // warm_cool_split: Living = 2700K warm (R > B), Kitchen = 6500K cool (B near R)
        controller.applyMoodPreset('warm_cool_split', { durationMs: 0 });
        const livingCol = apt.giUniforms.uGiLivingColor.value;
        const kitchenCol = apt.giUniforms.uGiKitchenColor.value;
        expect(livingCol.x).toBeGreaterThan(livingCol.z);
        expect(kitchenCol.z).toBeGreaterThan(livingCol.z);

        // Turning kitchen OFF zeros kitchen GI contribution without touching living GI
        controller.setZoneEnabled('kitchen', false, { durationMs: 0 });
        expect(apt.giUniforms.uGiKitchenColor.value.length()).toBeCloseTo(0, 5);
        expect(apt.giUniforms.uGiLivingColor.value.length()).toBeGreaterThan(0.5);

        // Turning all zones & rig OFF zeros all 3 interior zones while preserving moonlight GI
        controller.setRigEnabled(false, { durationMs: 0 });
        for (const zoneId of ZONE_IDS) {
            controller.setZoneEnabled(zoneId, false, { durationMs: 0 });
        }
        expect(apt.giUniforms.uGiLivingColor.value.length()).toBeCloseTo(0, 5);
        expect(apt.giUniforms.uGiStudyColor.value.length()).toBeCloseTo(0, 5);
        expect(apt.giUniforms.uGiKitchenColor.value.length()).toBeCloseTo(0, 5);
        expect(apt.giUniforms.uGiMoonColor.value.x).toBe(1);

        controller.dispose();
        apt.dispose();
    });
});
