import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';

import { APARTMENT } from '../src/apartment/config.js';
import { WalkController } from '../src/apartment/walk.js';
import {
    ApartmentLightingController,
    createRenderScheduler
} from '../src/apartment/apartment-lighting.js';
import { buildApartment } from '../src/apartment/builder.js';
import {
    createFabricTexture,
    createFloorTexture,
    createCounterTexture,
    createRugTexture,
    createCityWindowsTexture,
    createSkyTexture,
    createMoonTexture,
    createWhiteboardTexture,
    createMonitorTexture,
    createTvScreenTexture,
    createAbstractArtTexture,
    createTakeoutTexture,
    createChessTexture,
    createPlaqueTexture,
    createCerealTexture,
    loadApartmentPbrMaps,
    resolveApartmentTextureUrl,
    disposeApartmentTextures
} from '../src/apartment/textures.js';
import {
    configureOnDemandShadows,
    bindViewportLifecycle,
    bindCanvasTouchControls,
    bindApartmentShortcuts,
    updateCrosshairSwitchPrompt,
    bindSwitchPromptInteraction,
    isTouchSwitchModeActive,
    formatTouchSwitchPrompt,
    wireApartmentPwa,
    stepApartmentLightingFrame,
    createStableWebGLLightStabilizer
} from '../src/apartment/apartment-main.js';
import { createApartmentGiUniforms, attachCyclesGiToMaterial } from '../src/apartment/cycles-gi.js';

function createMockRenderer() {
    return {
        shadowMap: {
            enabled: false,
            type: null,
            autoUpdate: true,
            needsUpdate: false
        },
        setSize: vi.fn(),
        setPixelRatio: vi.fn(),
        render: vi.fn(),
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
    const makeZone = (id, baseColor) => ({
        id,
        lights: [
            {
                id: `${id}-practical`,
                light: new THREE.PointLight(baseColor, 4, 6, 2),
                baseIntensity: 4,
                baseColor,
                role: 'practical'
            }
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
            }
        ]
    });

    return {
        living: makeZone('living', '#ffc98a'),
        study: makeZone('study', '#ffc27a'),
        kitchen: makeZone('kitchen', '#ffc98a')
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
            const evt = { type, preventDefault: vi.fn(), ...event };
            for (const fn of [...(listeners.get(type) || [])]) {
                fn(evt);
            }
            return evt;
        },
        listenerCount(type) {
            return listeners.get(type)?.size || 0;
        }
    };
}

describe('W1-02 Req 1: ApartmentLightingController.setRigIntensity() in-place updates', () => {
    it('updates existing rig lights in-place with 0 loadPreset/clearLights/createLight calls and preserves Light object identity', () => {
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

        controller.setLesson('hsv', { durationMs: 0 });
        const initialLights = [...controller.lightingSystem.getLights()];
        expect(initialLights.length).toBeGreaterThan(0);

        const loadPresetSpy = vi.spyOn(controller.lightingSystem, 'loadPreset');
        const clearLightsSpy = vi.spyOn(controller.lightingSystem, 'clearLights');
        const createLightSpy = vi.spyOn(controller.lightingSystem, 'createLight');
        const sceneAddSpy = vi.spyOn(scene, 'add');

        for (let i = 1; i <= 20; i++) {
            const scale = Number((0.1 + i * 0.1).toFixed(2));
            controller.setRigIntensity(scale);

            const currentLights = controller.lightingSystem.getLights();
            expect(currentLights).toHaveLength(initialLights.length);
            for (let j = 0; j < initialLights.length; j++) {
                expect(currentLights[j]).toBe(initialLights[j]);
                const presetCfg = controller.currentPreset.lights[j];
                expect(currentLights[j].intensity).toBeCloseTo(presetCfg.intensity * scale, 5);
                expect(currentLights[j].visible).toBe(presetCfg.enabled !== false);
            }
        }

        expect(loadPresetSpy).not.toHaveBeenCalled();
        expect(clearLightsSpy).not.toHaveBeenCalled();
        expect(createLightSpy).not.toHaveBeenCalled();
        expect(sceneAddSpy).not.toHaveBeenCalled();

        // While rig is disabled, setRigIntensity still mutates in-place without reallocating
        controller.setRigEnabled(false, { durationMs: 0 });
        controller.setRigIntensity(2.0);
        for (const light of controller.lightingSystem.getLights()) {
            expect(light.intensity).toBe(0);
            expect(light.visible).toBe(false);
        }
        expect(loadPresetSpy).not.toHaveBeenCalled();
        expect(clearLightsSpy).not.toHaveBeenCalled();
        expect(createLightSpy).not.toHaveBeenCalled();
    });

    it('pauses and resumes active lighting transitions cleanly', () => {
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
        controller.setLesson('hsv', { durationMs: 0 });
        controller.setLesson('complementary', { durationMs: 400 });
        expect(controller.isTransitioning).toBe(true);

        controller.update(0.1);
        const midIntensity = zones.living.lights[0].light.intensity;

        controller.pauseTransitions();
        expect(controller.isTransitioning).toBe(false);
        expect(controller.update(0.2)).toBe(false);
        expect(zones.living.lights[0].light.intensity).toBe(midIntensity);

        controller.resumeTransitions();
        expect(controller.isTransitioning).toBe(true);
        for (let i = 0; i < 30; i++) controller.update(1 / 60);
        expect(controller.isTransitioning).toBe(false);
    });
});

describe('W1-02 Req 2: On-demand shadow maps & builder shadow hygiene', () => {
    const originalWindow = globalThis.window;

    afterEach(() => {
        globalThis.window = originalWindow;
    });

    it('configureOnDemandShadows disables autoUpdate and enables one-shot needsUpdate invalidation', () => {
        const renderer = createMockRenderer();
        const { invalidateShadows } = configureOnDemandShadows(renderer);

        expect(renderer.shadowMap.enabled).toBe(true);
        expect(renderer.shadowMap.autoUpdate).toBe(false);
        expect(renderer.shadowMap.needsUpdate).toBe(true);

        // Simulate Three.js clearing needsUpdate after initial shadow pass
        renderer.shadowMap.needsUpdate = false;
        expect(renderer.shadowMap.needsUpdate).toBe(false);

        invalidateShadows();
        expect(renderer.shadowMap.needsUpdate).toBe(true);
    });

    it('downscales moon.shadow.mapSize to 1024x1024 on <768px viewports and keeps 2048x2048 on desktop', () => {
        globalThis.window = { innerWidth: 390 };
        const mobileApt = buildApartment(new THREE.Scene());
        expect(mobileApt.ambient.moon.shadow.mapSize.width).toBe(1024);
        expect(mobileApt.ambient.moon.shadow.mapSize.height).toBe(1024);

        globalThis.window = { innerWidth: 1280 };
        const desktopApt = buildApartment(new THREE.Scene());
        expect(desktopApt.ambient.moon.shadow.mapSize.width).toBe(2048);
        expect(desktopApt.ambient.moon.shadow.mapSize.height).toBe(2048);
    });

    it('disables castShadow on tiny decorative/flush props while preserving structural and furniture shadows', () => {
        const apt = buildApartment(new THREE.Scene());

        const disabledNames = [
            'baseboard',
            'window-mullion',
            'door-jamb',
            'door-handle',
            'cabinet-handle',
            'fridge-handle',
            'console-handle',
            'dna-rung',
            'whiteboard-wheel',
            'fruit-orange'
        ];

        const counts = Object.fromEntries(disabledNames.map((n) => [n, 0]));
        apt.group.traverse((obj) => {
            if (!obj.isMesh) return;
            if (Object.hasOwn(counts, obj.name)) {
                counts[obj.name]++;
                expect(obj.castShadow, `${obj.name} should have castShadow === false`).toBe(false);
            }
        });

        for (const name of disabledNames) {
            expect(counts[name], `Expected at least one mesh named "${name}"`).toBeGreaterThan(0);
        }

        const preservedCasters = [
            'wall-north',
            'couch-base',
            'coffee-table-top',
            'desk-top',
            'fridge',
            'island-base',
            'whiteboard-frame',
            'books',
            'calibration-matte-sphere'
        ];
        for (const name of preservedCasters) {
            const mesh = apt.group.getObjectByName(name);
            expect(mesh, `Missing expected shadow caster "${name}"`).toBeDefined();
            expect(mesh.castShadow, `${name} must preserve castShadow === true`).toBe(true);
        }
    });
});

describe('W1-02 Req 3: Resize coalescing, DPR refresh, WebGL context recovery, visibilitychange & touch capture', () => {
    it('coalesces multiple resize events into a single rAF, caps DPR at 2, invalidates shadows, and requests render', () => {
        const win = Object.assign(createMockEventTarget(), {
            innerWidth: 1000,
            innerHeight: 600,
            devicePixelRatio: 3
        });
        const doc = Object.assign(createMockEventTarget(), { hidden: false });
        const canvas = createMockEventTarget();
        const camera = new THREE.PerspectiveCamera(72, 1000 / 600, 0.05, 140);
        const updateProjSpy = vi.spyOn(camera, 'updateProjectionMatrix');
        const renderer = createMockRenderer();
        const { invalidateShadows } = configureOnDemandShadows(renderer);
        renderer.shadowMap.needsUpdate = false;

        const scheduler = { requestRender: vi.fn() };
        const controller = new WalkController();
        const lightingController = {
            isTransitioning: false,
            pauseTransitions: vi.fn(),
            resumeTransitions: vi.fn()
        };

        const rafQueue = new Map();
        let nextRafId = 1;
        const requestFrame = vi.fn((cb) => {
            const id = nextRafId++;
            rafQueue.set(id, cb);
            return id;
        });
        const cancelFrame = vi.fn((id) => rafQueue.delete(id));

        const lifecycle = bindViewportLifecycle({
            win,
            doc,
            canvas,
            camera,
            renderer,
            scheduler,
            controller,
            lightingController,
            invalidateShadows,
            requestFrame,
            cancelFrame
        });

        // Fire 5 rapid resizes in one frame
        for (let i = 0; i < 5; i++) {
            win.innerWidth = 800 + i * 20;
            win.innerHeight = 500 + i * 10;
            win.dispatch('resize');
        }

        expect(requestFrame).toHaveBeenCalledTimes(1);
        expect(renderer.setSize).not.toHaveBeenCalled();

        // Flush the single coalesced rAF
        for (const [id, cb] of [...rafQueue.entries()]) {
            rafQueue.delete(id);
            cb(16);
        }

        expect(renderer.setPixelRatio).toHaveBeenCalledTimes(1);
        expect(renderer.setPixelRatio).toHaveBeenCalledWith(2);
        expect(renderer.setSize).toHaveBeenCalledTimes(1);
        expect(renderer.setSize).toHaveBeenCalledWith(880, 540);
        expect(camera.aspect).toBeCloseTo(880 / 540, 5);
        expect(updateProjSpy).toHaveBeenCalledTimes(1);
        expect(renderer.shadowMap.needsUpdate).toBe(true);
        expect(scheduler.requestRender).toHaveBeenCalledTimes(1);

        // Moving to a 1.5x display refreshes DPR downwards cleanly
        win.devicePixelRatio = 1.5;
        win.dispatch('resize');
        for (const [id, cb] of [...rafQueue.entries()]) {
            rafQueue.delete(id);
            cb(32);
        }
        expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1.5);

        lifecycle.dispose();
    });

    it('handles webglcontextlost/webglcontextrestored and visibilitychange pause/resume cleanly', () => {
        const win = Object.assign(createMockEventTarget(), {
            innerWidth: 1000,
            innerHeight: 600,
            devicePixelRatio: 2
        });
        const doc = Object.assign(createMockEventTarget(), { hidden: false });
        const canvas = createMockEventTarget();
        const camera = new THREE.PerspectiveCamera(72, 1000 / 600, 0.05, 140);
        const renderer = createMockRenderer();
        const { invalidateShadows } = configureOnDemandShadows(renderer);
        renderer.shadowMap.needsUpdate = false;

        const scene = new THREE.Scene();
        const zones = createMockZones();
        const lightingController = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones,
            defaultDurationMs: 400
        });
        lightingController.setLesson('hsv', { durationMs: 0 });
        lightingController.setLesson('triadic', { durationMs: 400 });

        const controller = new WalkController();
        controller.setVirtualInput(0.8, 0.2, true);
        expect(controller.hasActiveInput()).toBe(true);

        const rafQueue = new Map();
        let nextRafId = 1;
        const scheduler = createRenderScheduler({
            requestFrame: (cb) => {
                const id = nextRafId++;
                rafQueue.set(id, cb);
                return id;
            },
            cancelFrame: (id) => rafQueue.delete(id),
            onFrame: () => !controller.isIdle || lightingController.isTransitioning
        });
        const requestRenderSpy = vi.spyOn(scheduler, 'requestRender');

        const lifecycle = bindViewportLifecycle({
            win,
            doc,
            canvas,
            camera,
            renderer,
            scheduler,
            controller,
            lightingController,
            invalidateShadows,
            requestFrame: (cb) => {
                const id = nextRafId++;
                rafQueue.set(id, cb);
                return id;
            },
            cancelFrame: (id) => rafQueue.delete(id)
        });

        // 1. visibilitychange -> hidden: clears virtual input & pauses transitions
        doc.hidden = true;
        doc.dispatch('visibilitychange');
        expect(controller.hasActiveInput()).toBe(false);
        expect(lightingController.isTransitioning).toBe(false);

        // 2. visibilitychange -> visible: resumes pending transitions & requests render
        requestRenderSpy.mockClear();
        renderer.shadowMap.needsUpdate = false;
        doc.hidden = false;
        doc.dispatch('visibilitychange');
        expect(lightingController.isTransitioning).toBe(true);
        expect(renderer.shadowMap.needsUpdate).toBe(true);
        expect(requestRenderSpy).toHaveBeenCalledTimes(1);

        // 3. webglcontextlost prevents default and marks context lost
        const lostEvt = canvas.dispatch('webglcontextlost');
        expect(lostEvt.preventDefault).toHaveBeenCalledTimes(1);
        expect(lifecycle.isContextLost()).toBe(true);

        // 4. webglcontextrestored invalidates shadows, refreshes DPR, and requests render
        renderer.shadowMap.needsUpdate = false;
        requestRenderSpy.mockClear();
        canvas.dispatch('webglcontextrestored');
        expect(lifecycle.isContextLost()).toBe(false);
        expect(renderer.setPixelRatio).toHaveBeenCalledWith(2);
        expect(renderer.shadowMap.needsUpdate).toBe(true);
        expect(requestRenderSpy).toHaveBeenCalledTimes(1);

        lifecycle.dispose();
        scheduler.dispose();
    });

    it('captures and releases pointer on canvas touch look/tap so sliding off-canvas never leaves canvasTouchId stuck', () => {
        const captured = new Set();
        const canvas = Object.assign(createMockEventTarget(), {
            setPointerCapture: vi.fn((id) => captured.add(id)),
            releasePointerCapture: vi.fn((id) => captured.delete(id)),
            hasPointerCapture: vi.fn((id) => captured.has(id))
        });
        const controller = new WalkController();
        const requestRender = vi.fn();
        const onLook = vi.fn();
        const onTap = vi.fn();

        const touch = bindCanvasTouchControls({
            canvas,
            controller,
            onLook,
            requestRender,
            onTap
        });

        // Primary touch starts and captures pointer
        canvas.dispatch('pointerdown', {
            pointerType: 'touch',
            pointerId: 7,
            clientX: 100,
            clientY: 100
        });
        expect(canvas.setPointerCapture).toHaveBeenCalledWith(7);
        expect(touch.getActivePointerId()).toBe(7);

        // Secondary touch is ignored while primary is active
        canvas.dispatch('pointerdown', {
            pointerType: 'touch',
            pointerId: 8,
            clientX: 200,
            clientY: 200
        });
        expect(touch.getActivePointerId()).toBe(7);

        // Dragging updates look and suppresses tap
        const initialYaw = controller.yaw;
        canvas.dispatch('pointermove', {
            pointerType: 'touch',
            pointerId: 7,
            clientX: 140,
            clientY: 105
        });
        expect(controller.yaw).not.toBe(initialYaw);
        expect(onLook).toHaveBeenCalledTimes(1);
        expect(requestRender).toHaveBeenCalledTimes(1);

        // pointercancel releases capture and resets active pointer ID
        canvas.dispatch('pointercancel', {
            pointerType: 'touch',
            pointerId: 7,
            clientX: 140,
            clientY: 105
        });
        expect(canvas.releasePointerCapture).toHaveBeenCalledWith(7);
        expect(touch.getActivePointerId()).toBeNull();
        expect(onTap).not.toHaveBeenCalled();

        // Subsequent tap works cleanly (proving touch state is never stuck)
        canvas.dispatch('pointerdown', {
            pointerType: 'touch',
            pointerId: 9,
            clientX: 120,
            clientY: 120
        });
        expect(canvas.setPointerCapture).toHaveBeenCalledWith(9);
        canvas.dispatch('pointerup', {
            pointerType: 'touch',
            pointerId: 9,
            clientX: 121,
            clientY: 121
        });
        expect(canvas.releasePointerCapture).toHaveBeenCalledWith(9);
        expect(touch.getActivePointerId()).toBeNull();
        expect(onTap).toHaveBeenCalledTimes(1);

        touch.dispose();
    });
});

describe('W1-02 Req 4: Apartment textures cache keys, 2D context null guard, shared loader, dedup, disposal & BASE_URL', () => {
    const originalDocument = globalThis.document;
    const originalWindow = globalThis.window;

    afterEach(() => {
        vi.restoreAllMocks();
        disposeApartmentTextures();
        globalThis.document = originalDocument;
        globalThis.window = originalWindow;
    });

    it('includes all visual parameters in procedural cache keys', () => {
        const fabA = createFabricTexture('#6f4a2e', 7);
        const fabASame = createFabricTexture('#6f4a2e', 7);
        const fabB = createFabricTexture('#6f4a2e', 24);
        expect(fabA).toBe(fabASame);
        expect(fabA).not.toBe(fabB);

        const cityA = createCityWindowsTexture(1, { litRatio: 0.4, coolRatio: 0.45 });
        const cityASame = createCityWindowsTexture(1, { litRatio: 0.4, coolRatio: 0.45 });
        const cityB = createCityWindowsTexture(1, { litRatio: 0.85, coolRatio: 0.45 });
        const cityC = createCityWindowsTexture(1, { litRatio: 0.4, coolRatio: 0.9 });
        expect(cityA).toBe(cityASame);
        expect(cityA).not.toBe(cityB);
        expect(cityA).not.toBe(cityC);

        const cerealA = createCerealTexture('OATS', '#b3252e', '#7a1820');
        const cerealASame = createCerealTexture('OATS', '#b3252e', '#7a1820');
        const cerealB = createCerealTexture('OATS', '#25549e', '#7a1820');
        const cerealC = createCerealTexture('OATS', '#b3252e', '#ffffff');
        expect(cerealA).toBe(cerealASame);
        expect(cerealA).not.toBe(cerealB);
        expect(cerealA).not.toBe(cerealC);
    });

    it('falls back cleanly to DataTexture when document exists but canvas.getContext("2d") returns null (jsdom)', () => {
        globalThis.document = {
            createElement: () => ({
                width: 0,
                height: 0,
                getContext: () => null
            })
        };

        const textures = [
            createFabricTexture('#6f4a2e', 7),
            createFloorTexture(),
            createCounterTexture(),
            createRugTexture(),
            createCityWindowsTexture(1, { litRatio: 0.4 }),
            createSkyTexture(),
            createMoonTexture(),
            createWhiteboardTexture(),
            createMonitorTexture(),
            createTvScreenTexture(),
            createAbstractArtTexture(1),
            createTakeoutTexture(),
            createChessTexture(),
            createPlaqueTexture('4A'),
            createCerealTexture('OATS', '#b3252e', '#7a1820')
        ];

        for (const tex of textures) {
            expect(tex).toBeInstanceOf(THREE.DataTexture);
        }

        // Full apartment build succeeds cleanly in jsdom-like DOM without 2D canvas
        expect(() => buildApartment(new THREE.Scene())).not.toThrow();
    });

    it('resolves WebP URLs via BASE_URL with "./" fallback', () => {
        expect(resolveApartmentTextureUrl('floor_albedo.webp', undefined)).toBe(
            './textures/apartment/floor_albedo.webp'
        );
        expect(resolveApartmentTextureUrl('floor_albedo.webp', null)).toBe(
            './textures/apartment/floor_albedo.webp'
        );
        expect(resolveApartmentTextureUrl('floor_albedo.webp', '')).toBe(
            './textures/apartment/floor_albedo.webp'
        );
        expect(resolveApartmentTextureUrl('floor_albedo.webp', '/')).toBe(
            '/textures/apartment/floor_albedo.webp'
        );
        expect(resolveApartmentTextureUrl('floor_albedo.webp', '/chromalab/')).toBe(
            '/chromalab/textures/apartment/floor_albedo.webp'
        );
        expect(resolveApartmentTextureUrl('floor_albedo.webp', '/chromalab')).toBe(
            '/chromalab/textures/apartment/floor_albedo.webp'
        );
        // Default 1-arg resolution uses import.meta.env?.BASE_URL (or './' in plain Node)
        expect(resolveApartmentTextureUrl('floor_albedo.webp')).toMatch(
            /^(\.|\/.*)?\/textures\/apartment\/floor_albedo\.webp$/
        );
    });

    it('hardens resolveApartmentTextureUrl against ./ and / prefixes, empty/null baseUrl, and protocol/data/blob URLs', () => {
        expect(resolveApartmentTextureUrl('./floor_albedo.webp', '/chromalab/')).toBe(
            '/chromalab/textures/apartment/floor_albedo.webp'
        );
        expect(resolveApartmentTextureUrl('/floor_albedo.webp', '/chromalab/')).toBe(
            '/chromalab/textures/apartment/floor_albedo.webp'
        );
        expect(resolveApartmentTextureUrl('././floor_albedo.webp', null)).toBe(
            './textures/apartment/floor_albedo.webp'
        );
        expect(resolveApartmentTextureUrl('///./floor_albedo.webp', '')).toBe(
            './textures/apartment/floor_albedo.webp'
        );
        expect(resolveApartmentTextureUrl('floor_albedo.webp', '   ')).toBe(
            './textures/apartment/floor_albedo.webp'
        );

        // Pass-through absolute, protocol-relative, data:, and blob: URLs untouched
        expect(
            resolveApartmentTextureUrl('https://cdn.example.com/tex/floor.webp', '/chromalab/')
        ).toBe('https://cdn.example.com/tex/floor.webp');
        expect(
            resolveApartmentTextureUrl('http://localhost:5173/tex/floor.webp', '/chromalab/')
        ).toBe('http://localhost:5173/tex/floor.webp');
        expect(resolveApartmentTextureUrl('//cdn.example.com/tex/floor.webp', '/chromalab/')).toBe(
            '//cdn.example.com/tex/floor.webp'
        );
        expect(
            resolveApartmentTextureUrl('data:image/webp;base64,UklGRh4AAABXRUJQ', '/chromalab/')
        ).toBe('data:image/webp;base64,UklGRh4AAABXRUJQ');
        expect(
            resolveApartmentTextureUrl('blob:https://example.com/550e8400-e29b', '/chromalab/')
        ).toBe('blob:https://example.com/550e8400-e29b');
    });

    it('shares a single TextureLoader, deduplicates in-flight WebP loads, and disposes replaced CanvasTexture placeholders', () => {
        globalThis.document = {
            createElement: () => ({
                width: 0,
                height: 0,
                getContext: () => null
            })
        };
        globalThis.window = {};

        const pendingLoads = [];
        const loaderInstances = new Set();
        vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(
            function (url, onLoad, _onProgress, onError) {
                loaderInstances.add(this);
                pendingLoads.push({ url, onLoad, onError });
                return new THREE.Texture();
            }
        );

        const floorPlaceholderA = new THREE.CanvasTexture({ width: 1, height: 1 });
        const floorDisposeSpyA = vi.spyOn(floorPlaceholderA, 'dispose');
        const floorPlaceholderB = new THREE.CanvasTexture({ width: 1, height: 1 });
        const floorDisposeSpyB = vi.spyOn(floorPlaceholderB, 'dispose');
        const skyPlaceholder = new THREE.CanvasTexture({ width: 1, height: 1 });
        const skyDisposeSpy = vi.spyOn(skyPlaceholder, 'dispose');

        const floorMatA = new THREE.MeshStandardMaterial({ map: floorPlaceholderA });
        const floorMatB = new THREE.MeshStandardMaterial({ map: floorPlaceholderB });
        const skyMat = new THREE.MeshBasicMaterial({ map: skyPlaceholder });
        const onReadyA = vi.fn();
        const onReadyB = vi.fn();

        // Trigger two concurrent loads of the same floor WebP maps + sky WebP
        loadApartmentPbrMaps({ floorMat: floorMatA, skyMat, onTextureReady: onReadyA });
        loadApartmentPbrMaps({ floorMat: floorMatB, onTextureReady: onReadyB });

        // Single shared TextureLoader instance across all requests
        expect(loaderInstances.size).toBe(1);

        // Only 1 request per unique URL (floor_albedo, floor_normal, floor_roughness, city_horizon = 4 total, NOT 7!)
        const requestedUrls = pendingLoads.map((p) => p.url);
        expect(requestedUrls).toHaveLength(4);
        expect(new Set(requestedUrls).size).toBe(4);

        // Complete all in-flight loads
        const loadedMap = new Map();
        for (const req of pendingLoads) {
            const tex = new THREE.Texture();
            loadedMap.set(req.url, tex);
            req.onLoad(tex);
        }

        // Both concurrent callers received the exact same loaded WebP texture
        expect(floorMatA.map).toBe(floorMatB.map);
        expect(floorMatA.map).not.toBe(floorPlaceholderA);
        expect(skyMat.map).not.toBe(skyPlaceholder);
        expect(onReadyA).toHaveBeenCalled();
        expect(onReadyB).toHaveBeenCalled();

        // Replaced CanvasTexture placeholders were disposed
        expect(floorDisposeSpyA).toHaveBeenCalledTimes(1);
        expect(floorDisposeSpyB).toHaveBeenCalledTimes(1);
        expect(skyDisposeSpy).toHaveBeenCalledTimes(1);

        // Subsequent call hits webpCache immediately with 0 additional loader.load calls
        const floorMatC = new THREE.MeshStandardMaterial();
        loadApartmentPbrMaps({ floorMat: floorMatC });
        expect(pendingLoads).toHaveLength(4);
        expect(floorMatC.map).toBe(floorMatA.map);
    });
});

describe('W1-02 Req 5: WalkController 12% radial deadzone in setVirtualInput', () => {
    it('zeros inputs inside the 12% radial deadzone so resting a thumb never moves the player', () => {
        const walk = new WalkController({ x: 0, z: 0, yaw: 0 });

        for (const [fx, fz] of [
            [0.05, 0],
            [0, -0.11],
            [0.12, 0],
            [0.08, 0.08], // hypot = 0.1131 <= 0.12
            [-0.084, 0.084] // hypot = 0.1188 <= 0.12
        ]) {
            walk.setVirtualInput(fx, fz, false);
            expect(walk.virtualInput).toEqual({ fx: 0, fz: 0, sprint: false });
            expect(walk.hasActiveInput()).toBe(false);
            expect(walk.isIdle).toBe(true);
        }

        walk.update(1 / 60);
        expect(walk.position).toEqual({ x: 0, z: 0 });
    });

    it('smoothly rescales [0.12, 1.0] to [0, 1] while preserving direction and full deflection', () => {
        const walk = new WalkController({ x: 0, z: 0, yaw: 0 });

        // Just past deadzone: tiny smooth ramp, no lurch
        walk.setVirtualInput(0.13, 0, false);
        expect(walk.virtualInput.fx).toBeCloseTo(0.01 / 0.88, 5);
        expect(walk.virtualInput.fz).toBe(0);
        expect(walk.hasActiveInput()).toBe(true);

        // Exact midpoint of [0.12, 1.0] is 0.56 -> 0.5
        walk.setVirtualInput(0.56, 0, false);
        expect(walk.virtualInput.fx).toBeCloseTo(0.5, 5);
        expect(walk.virtualInput.fz).toBe(0);

        // Full deflection stays at 1.0
        walk.setVirtualInput(1, 0, true);
        expect(walk.virtualInput.fx).toBeCloseTo(1, 5);
        expect(walk.virtualInput.fz).toBe(0);
        expect(walk.virtualInput.sprint).toBe(true);

        // Diagonal direction preserved and clamped to unit circle
        walk.setVirtualInput(0.6, 0.8, false);
        expect(walk.virtualInput.fx).toBeCloseTo(0.6, 5);
        expect(walk.virtualInput.fz).toBeCloseTo(0.8, 5);

        walk.setVirtualInput(1, 1, false);
        expect(Math.hypot(walk.virtualInput.fx, walk.virtualInput.fz)).toBeCloseTo(1, 5);
        expect(walk.virtualInput.fx).toBeCloseTo(walk.virtualInput.fz, 5);
    });
});

describe('W2-05: Touch-mode switch prompt within 3.2m & desktop pointer-lock parity', () => {
    function createMockPromptEl(tagName = 'BUTTON') {
        const target = createMockEventTarget();
        return Object.assign(target, {
            tagName,
            hidden: true,
            textContent: '',
            dataset: {},
            style: {},
            setAttribute: vi.fn()
        });
    }

    function createMockDoc({ classes = [], lang = 'es', promptEl = null } = {}) {
        const classSet = new Set(classes);
        return {
            documentElement: { lang },
            body: {
                classList: {
                    contains: (cls) => classSet.has(cls),
                    add: (cls) => classSet.add(cls),
                    remove: (cls) => classSet.delete(cls)
                }
            },
            getElementById: (id) => (id === 'apt-switch-prompt' ? promptEl : null)
        };
    }

    it('detects touch switch mode from body classes and (pointer: coarse) media query', () => {
        const desktopWin = { matchMedia: () => ({ matches: false }) };
        const coarseWin = { matchMedia: () => ({ matches: true }) };

        expect(
            isTouchSwitchModeActive({ win: desktopWin, doc: createMockDoc({ classes: [] }) })
        ).toBe(false);
        expect(
            isTouchSwitchModeActive({
                win: desktopWin,
                doc: createMockDoc({ classes: ['touch-controls-enabled'] })
            })
        ).toBe(true);
        expect(
            isTouchSwitchModeActive({ win: coarseWin, doc: createMockDoc({ classes: [] }) })
        ).toBe(true);
        expect(
            isTouchSwitchModeActive({
                win: coarseWin,
                doc: createMockDoc({ classes: ['touch-controls-disabled'] })
            })
        ).toBe(false);
    });

    it('shows touch-appropriate #apt-switch-prompt within 3.2m when not pointer-locked in touch mode and toggles zone on tap/click', () => {
        const promptEl = createMockPromptEl('BUTTON');
        const doc = createMockDoc({
            classes: ['touch-controls-enabled'],
            lang: 'en',
            promptEl
        });
        const ui = {
            lang: 'en',
            setSwitchPrompt: vi.fn((zoneId) => {
                if (!zoneId) {
                    promptEl.hidden = true;
                    promptEl.textContent = '';
                } else {
                    promptEl.hidden = false;
                }
            }),
            announceZoneToggle: vi.fn()
        };
        const raycastWallSwitch = vi.fn(({ maxDistance }) =>
            maxDistance === 3.2 ? 'living' : null
        );

        const hit = updateCrosshairSwitchPrompt({
            pointerLocked: false,
            touchActive: true,
            raycastWallSwitch,
            ui,
            switchPromptEl: promptEl,
            doc
        });

        expect(hit).toBe('living');
        expect(raycastWallSwitch).toHaveBeenCalledWith({ ndcX: 0, ndcY: 0, maxDistance: 3.2 });
        expect(ui.setSwitchPrompt).toHaveBeenCalledWith('living', { touchMode: true });
        expect(promptEl.hidden).toBe(false);
        expect(promptEl.dataset.zoneSwitch).toBe('living');
        expect(promptEl.dataset.touchMode).toBe('true');
        expect(promptEl.textContent).toMatch(/tap to toggle/i);
        expect(promptEl.style.pointerEvents).toBe('auto');

        // Clicking/tapping the prompt toggles the aimed switch and announces state
        const onToggleZone = vi.fn((zoneId) => {
            ui.announceZoneToggle(zoneId, false);
        });
        const binding = bindSwitchPromptInteraction({ switchPromptEl: promptEl, onToggleZone });
        promptEl.dispatch('click');
        expect(onToggleZone).toHaveBeenCalledWith('living');
        expect(ui.announceZoneToggle).toHaveBeenCalledWith('living', false);

        // When a mobile bottom sheet is open, hide prompt without raycasting
        raycastWallSwitch.mockClear();
        doc.body.classList.add('apt-sheet-open');
        const hiddenHit = updateCrosshairSwitchPrompt({
            pointerLocked: false,
            touchActive: true,
            raycastWallSwitch,
            ui,
            switchPromptEl: promptEl,
            doc
        });
        expect(hiddenHit).toBeNull();
        expect(raycastWallSwitch).not.toHaveBeenCalled();
        expect(promptEl.hidden).toBe(true);
        expect(promptEl.dataset.zoneSwitch).toBeUndefined();

        binding.dispose();
    });

    it('preserves desktop pointer-lock behavior and hides prompt when unlocked on desktop', () => {
        const promptEl = createMockPromptEl('BUTTON');
        const doc = createMockDoc({ classes: [], lang: 'es', promptEl });
        const ui = {
            lang: 'es',
            setSwitchPrompt: vi.fn((zoneId) => {
                promptEl.hidden = !zoneId;
                promptEl.textContent = zoneId ? `Pulsa E o haz clic para alternar ${zoneId}` : '';
            })
        };
        const raycastWallSwitch = vi.fn(() => 'kitchen');

        // Unlocked desktop -> no raycast, hidden
        expect(
            updateCrosshairSwitchPrompt({
                pointerLocked: false,
                touchActive: false,
                raycastWallSwitch,
                ui,
                switchPromptEl: promptEl,
                doc
            })
        ).toBeNull();
        expect(raycastWallSwitch).not.toHaveBeenCalled();
        expect(promptEl.hidden).toBe(true);

        // Pointer-locked desktop -> raycasts within 3.2m with touchMode: false
        expect(
            updateCrosshairSwitchPrompt({
                pointerLocked: true,
                touchActive: false,
                raycastWallSwitch,
                ui,
                switchPromptEl: promptEl,
                doc
            })
        ).toBe('kitchen');
        expect(raycastWallSwitch).toHaveBeenCalledWith({ ndcX: 0, ndcY: 0, maxDistance: 3.2 });
        expect(ui.setSwitchPrompt).toHaveBeenLastCalledWith('kitchen', { touchMode: false });
        expect(promptEl.hidden).toBe(false);
        expect(promptEl.dataset.touchMode).toBeUndefined();
        expect(promptEl.textContent).toContain('Pulsa E');
    });

    it('wires initPwa dynamically in non-embed mode, skips in embed mode, and syncs language changes', async () => {
        const setLanguage = vi.fn();
        const initPwa = vi.fn(() => ({ setLanguage, destroy: vi.fn() }));
        const loadPwa = vi.fn(async () => ({ initPwa }));

        // 1. Embed mode skips loading PWA entirely
        const embedRes = wireApartmentPwa({
            runtime: { language: 'es', embed: true },
            ui: { lang: 'es', applyLanguage: vi.fn() },
            loadPwa
        });
        expect(await embedRes.promise).toBeNull();
        expect(loadPwa).not.toHaveBeenCalled();

        // 2. Non-embed mode boots initPwa and propagates subsequent language changes
        const ui = {
            lang: 'es',
            applyLanguage(next) {
                this.lang = next;
            }
        };
        const res = wireApartmentPwa({
            runtime: { language: 'es', embed: false },
            ui,
            loadPwa
        });
        await res.promise;
        expect(loadPwa).toHaveBeenCalledTimes(1);
        expect(initPwa).toHaveBeenCalledWith({ lang: 'es', embed: false });

        ui.applyLanguage('en');
        expect(setLanguage).toHaveBeenCalledWith('en');
        res.dispose();
    });
});

describe('W3-05: scheduler.pause() lifecycle, formatTouchSwitchPrompt locale normalization, wireApartmentPwa.dispose() & buildApartment onTextureReady', () => {
    const originalWindow = globalThis.window;
    const originalDocument = globalThis.document;
    const originalMutationObserver = globalThis.MutationObserver;

    afterEach(() => {
        vi.restoreAllMocks();
        disposeApartmentTextures();
        globalThis.window = originalWindow;
        globalThis.document = originalDocument;
        globalThis.MutationObserver = originalMutationObserver;
    });

    it('calls scheduler.pause() on doc.hidden and webglcontextlost to cancel queued rAF and set isActive = false immediately', () => {
        const win = Object.assign(createMockEventTarget(), {
            innerWidth: 1000,
            innerHeight: 600,
            devicePixelRatio: 2
        });
        const doc = Object.assign(createMockEventTarget(), { hidden: false });
        const canvas = createMockEventTarget();
        const camera = new THREE.PerspectiveCamera(72, 1000 / 600, 0.05, 140);
        const renderer = createMockRenderer();
        const { invalidateShadows } = configureOnDemandShadows(renderer);

        const scene = new THREE.Scene();
        const zones = createMockZones();
        const lightingController = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones,
            defaultDurationMs: 400
        });
        lightingController.setLesson('hsv', { durationMs: 0 });
        lightingController.setLesson('triadic', { durationMs: 400 });

        const controller = new WalkController();
        const rafQueue = new Map();
        let nextRafId = 1;
        const cancelFrame = vi.fn((id) => rafQueue.delete(id));
        const stateChanges = [];

        const scheduler = createRenderScheduler({
            requestFrame: (cb) => {
                const id = nextRafId++;
                rafQueue.set(id, cb);
                return id;
            },
            cancelFrame,
            onStateChange: (active) => stateChanges.push(active),
            onFrame: () => !controller.isIdle || lightingController.isTransitioning
        });
        const pauseSpy = vi.spyOn(scheduler, 'pause');

        const lifecycle = bindViewportLifecycle({
            win,
            doc,
            canvas,
            camera,
            renderer,
            scheduler,
            controller,
            lightingController,
            invalidateShadows,
            requestFrame: (cb) => {
                const id = nextRafId++;
                rafQueue.set(id, cb);
                return id;
            },
            cancelFrame
        });

        // Queue a render frame, then hide the document
        scheduler.requestRender();
        expect(scheduler.isScheduled).toBe(true);
        expect(scheduler.isActive).toBe(true);
        expect(rafQueue.size).toBe(1);

        doc.hidden = true;
        doc.dispatch('visibilitychange');
        expect(pauseSpy).toHaveBeenCalledTimes(1);
        expect(scheduler.isScheduled).toBe(false);
        expect(scheduler.isActive).toBe(false);
        expect(rafQueue.size).toBe(0);
        expect(stateChanges).toEqual([true, false]);

        // Returning visible with pending lighting transitions resumes rendering
        doc.hidden = false;
        doc.dispatch('visibilitychange');
        expect(scheduler.isScheduled).toBe(true);
        expect(scheduler.isActive).toBe(true);
        expect(rafQueue.size).toBe(1);

        // webglcontextlost immediately pauses the scheduler and cancels queued rAF
        canvas.dispatch('webglcontextlost');
        expect(pauseSpy).toHaveBeenCalledTimes(2);
        expect(scheduler.isScheduled).toBe(false);
        expect(scheduler.isActive).toBe(false);
        expect(rafQueue.size).toBe(0);
        expect(stateChanges).toEqual([true, false, true, false]);

        // webglcontextrestored resumes scheduling cleanly
        canvas.dispatch('webglcontextrestored');
        expect(scheduler.isScheduled).toBe(true);
        expect(scheduler.isActive).toBe(true);

        lifecycle.dispose();
        scheduler.dispose();
    });

    it('normalizes regional locale tags in formatTouchSwitchPrompt', () => {
        expect(formatTouchSwitchPrompt('living', 'en-US')).toMatch(/^Tap to toggle /i);
        expect(formatTouchSwitchPrompt('living', 'en-US')).toContain('Living Room');
        expect(formatTouchSwitchPrompt('kitchen', 'EN')).toMatch(/^Tap to toggle /i);
        expect(formatTouchSwitchPrompt('living', 'es-CO')).toMatch(/^Toca para alternar /i);
    });

    it('wireApartmentPwa().dispose() leaves 0 active window listeners or MutationObservers for both early and post-resolution teardown', async () => {
        const winTarget = createMockEventTarget();
        const activeObservers = new Set();

        class MockMutationObserver {
            constructor(cb) {
                this.cb = cb;
                this.connected = false;
            }
            observe() {
                this.connected = true;
                activeObservers.add(this);
            }
            disconnect() {
                this.connected = false;
                activeObservers.delete(this);
            }
        }

        const createFakeEl = (tag) => {
            const el = Object.assign(createMockEventTarget(), {
                tagName: String(tag).toUpperCase(),
                children: [],
                style: {},
                dataset: {},
                className: '',
                textContent: '',
                id: '',
                parentNode: null,
                setAttribute: vi.fn(),
                getAttribute: vi.fn(() => null),
                appendChild(child) {
                    if (child && typeof child === 'object') {
                        child.parentNode = this;
                        this.children.push(child);
                    }
                    return child;
                },
                remove() {
                    if (this.parentNode) {
                        const idx = this.parentNode.children.indexOf(this);
                        if (idx >= 0) this.parentNode.children.splice(idx, 1);
                        this.parentNode = null;
                    }
                }
            });
            return el;
        };

        const head = createFakeEl('head');
        const body = createFakeEl('body');
        const docEl = Object.assign(createFakeEl('html'), { lang: 'es' });
        globalThis.window = Object.assign(winTarget, {
            navigator: { onLine: true }
        });
        globalThis.document = {
            documentElement: docEl,
            head,
            body,
            createElement: createFakeEl,
            createTextNode: (text) => ({ nodeType: 3, textContent: text }),
            getElementById: () => null
        };
        globalThis.MutationObserver = MockMutationObserver;

        const { initPwa } = await import('../src/pwa.js');

        // 1. Synchronous early dispose BEFORE loadPwa even runs
        const syncLoad = vi.fn(async () => ({
            initPwa: (opts) => initPwa({ ...opts, registerSW: null })
        }));
        const syncHandle = wireApartmentPwa({
            runtime: { language: 'es', embed: false },
            ui: { lang: 'es', applyLanguage: vi.fn() },
            loadPwa: syncLoad
        });
        syncHandle.dispose();
        expect(await syncHandle.promise).toBeNull();
        expect(syncLoad).not.toHaveBeenCalled();

        // 2. In-flight dispose AFTER loadPwa starts but BEFORE it resolves -> initPwa never mounts listeners or observers
        let resolveEarlyLoad = null;
        const earlyLoad = vi.fn(
            () =>
                new Promise((resolve) => {
                    resolveEarlyLoad = () =>
                        resolve({
                            initPwa: (opts) => initPwa({ ...opts, registerSW: null })
                        });
                })
        );
        const origApplyEarly = vi.fn(function (next) {
            this.lang = next;
        });
        const earlyUi = { lang: 'es', applyLanguage: origApplyEarly };
        const earlyHandle = wireApartmentPwa({
            runtime: { language: 'es', embed: false },
            ui: earlyUi,
            loadPwa: earlyLoad
        });
        expect(typeof earlyHandle.setLanguage).toBe('function');
        expect(typeof earlyHandle.dispose).toBe('function');

        // Wait one microtask so loadPwa() is in-flight, then dispose before it resolves
        await Promise.resolve();
        expect(typeof resolveEarlyLoad).toBe('function');
        earlyHandle.dispose();
        resolveEarlyLoad();
        expect(await earlyHandle.promise).toBeNull();
        expect(earlyHandle.getController()).toBeNull();
        expect(earlyUi.applyLanguage).toBe(origApplyEarly);
        expect(activeObservers.size).toBe(0);
        expect(winTarget.listenerCount('online')).toBe(0);
        expect(winTarget.listenerCount('offline')).toBe(0);

        // 3. Late dispose AFTER resolution -> tears down real initPwa observers & listeners completely
        const lateUi = {
            lang: 'es',
            applyLanguage(next) {
                this.lang = next;
            }
        };
        const lateHandle = wireApartmentPwa({
            runtime: { language: 'es', embed: false },
            ui: lateUi,
            loadPwa: async () => ({
                initPwa: (opts) => initPwa({ ...opts, registerSW: null })
            })
        });
        const ctrl = await lateHandle.promise;
        expect(ctrl).toBeTruthy();
        expect(activeObservers.size).toBe(1);
        expect(winTarget.listenerCount('online')).toBe(1);
        expect(winTarget.listenerCount('offline')).toBe(1);

        // Returned setLanguage forwards cleanly to controller
        const setLangSpy = vi.spyOn(ctrl, 'setLanguage');
        lateHandle.setLanguage('en');
        expect(setLangSpy).toHaveBeenCalledWith('en');

        // dispose() removes all listeners & disconnects MutationObserver (idempotent)
        lateHandle.dispose();
        lateHandle.dispose();
        expect(lateHandle.getController()).toBeNull();
        expect(activeObservers.size).toBe(0);
        expect(winTarget.listenerCount('online')).toBe(0);
        expect(winTarget.listenerCount('offline')).toBe(0);
    });

    it('forwards onTextureReady from buildApartment when PBR WebP maps finish loading', () => {
        globalThis.document = {
            createElement: () => ({
                width: 0,
                height: 0,
                getContext: () => null
            })
        };
        globalThis.window = {};

        const pendingLoads = [];
        vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(
            (url, onLoad, _onProgress, onError) => {
                pendingLoads.push({ url, onLoad, onError });
                return new THREE.Texture();
            }
        );

        const onTextureReady = vi.fn();
        buildApartment(new THREE.Scene(), { onTextureReady });
        expect(pendingLoads.length).toBeGreaterThan(0);

        for (const req of pendingLoads) {
            req.onLoad(new THREE.Texture());
        }
        expect(onTextureReady).toHaveBeenCalled();
    });
});

describe('W4-01: Apartamento 4A geometry pooling & InstancedMesh draw-call reduction', () => {
    it('pools BufferGeometries to <= 35, replaces moon.target Mesh with Object3D, and keeps explicit monitor-frame & tv-screen geometries', () => {
        const scene = new THREE.Scene();
        const apt = buildApartment(scene);

        const uniqueGeometries = new Set();
        apt.group.traverse((obj) => {
            if (obj.isMesh && obj.geometry) {
                uniqueGeometries.add(obj.geometry);
            }
        });

        expect(uniqueGeometries.size).toBeGreaterThan(0);
        expect(uniqueGeometries.size).toBeLessThanOrEqual(35);

        // moon.target must be a plain Object3D (not a Mesh with BoxGeometry + MeshBasicMaterial)
        expect(apt.ambient.moon.target).toBeInstanceOf(THREE.Object3D);
        expect(apt.ambient.moon.target.isMesh).toBeFalsy();
        expect(apt.ambient.moon.target.parent).toBe(apt.group);

        // monitor-frame and tv-screen must retain explicit geometry parameters
        const monitorFrame = apt.group.getObjectByName('monitor-frame');
        expect(monitorFrame).toBeDefined();
        expect(monitorFrame.geometry.parameters.width).toBeCloseTo(0.56, 5);
        expect(monitorFrame.geometry.parameters.depth).toBeCloseTo(0.02, 5);
        expect(monitorFrame.geometry.parameters.width).toBeGreaterThan(
            monitorFrame.geometry.parameters.depth
        );

        const tvScreen = apt.group.getObjectByName('tv-screen');
        expect(tvScreen).toBeDefined();
        expect(tvScreen.geometry.parameters.width).toBeCloseTo(1.52, 5);
        expect(tvScreen.geometry.parameters.height).toBeCloseTo(0.86, 5);
    });

    it('reduces total Mesh + InstancedMesh renderables to <= 130 with finite matrices, valid boundingSpheres, and individual switches/emissives', () => {
        const scene = new THREE.Scene();
        const apt = buildApartment(scene);

        let regularMeshes = 0;
        const instancedMeshes = [];
        apt.group.traverse((obj) => {
            if (!obj.isMesh) return;
            if (obj.isInstancedMesh) {
                instancedMeshes.push(obj);
            } else {
                regularMeshes++;
            }
        });

        const totalRenderables = regularMeshes + instancedMeshes.length;
        expect(totalRenderables).toBeLessThanOrEqual(130);
        expect(instancedMeshes.length).toBeGreaterThanOrEqual(15);

        // Every InstancedMesh must have finite instance matrices and a valid finite boundingSphere
        const mat4 = new THREE.Matrix4();
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        for (const inst of instancedMeshes) {
            expect(inst.count, `${inst.name || '(unnamed)'} count`).toBeGreaterThan(0);
            expect(inst.boundingSphere, `${inst.name || '(unnamed)'} boundingSphere`).toBeTruthy();
            expect(Number.isFinite(inst.boundingSphere.radius)).toBe(true);
            expect(inst.boundingSphere.radius).toBeGreaterThan(0);
            expect(Number.isFinite(inst.boundingSphere.center.x)).toBe(true);
            expect(Number.isFinite(inst.boundingSphere.center.y)).toBe(true);
            expect(Number.isFinite(inst.boundingSphere.center.z)).toBe(true);

            for (let i = 0; i < inst.count; i++) {
                inst.getMatrixAt(i, mat4);
                for (const el of mat4.elements) {
                    expect(Number.isFinite(el)).toBe(true);
                }
                mat4.decompose(pos, quat, scale);
                expect(scale.x).toBeGreaterThan(0);
                expect(scale.y).toBeGreaterThan(0);
                expect(scale.z).toBeGreaterThan(0);
            }
        }

        // Key semantic instanced groups keep exact names, counts, and shadow flags
        const expectedInstanced = [
            ['dna-rung', 25, false],
            ['door-jamb', 12, false],
            ['baseboard', 10, false],
            ['window-frame', 8, true],
            ['window-mullion', 6, false],
            ['shelf-board', 5, true],
            ['ceiling-can-trim', 5, false]
        ];
        for (const [name, expectedCount, expectedCast] of expectedInstanced) {
            const obj = apt.group.getObjectByName(name);
            expect(obj, `Missing instanced group "${name}"`).toBeInstanceOf(THREE.InstancedMesh);
            expect(obj.count, `${name} instance count`).toBe(expectedCount);
            expect(obj.castShadow, `${name} castShadow`).toBe(expectedCast);
        }

        // Wall switches and zone emissives remain individual non-instanced Meshes
        for (const zoneId of ['living', 'study', 'kitchen']) {
            const sw = apt.switches[zoneId];
            expect(sw.rocker.isInstancedMesh).toBeFalsy();
            expect(sw.hitTarget.isInstancedMesh).toBeFalsy();
            for (const entry of apt.zones[zoneId].emissives) {
                expect(entry.mesh, `${entry.id} mesh`).toBeInstanceOf(THREE.Mesh);
                expect(entry.mesh.isInstancedMesh, `${entry.id} must not be instanced`).toBeFalsy();
            }
        }
    });

    it('preserves world Box3 bounds within <= 1e-5 drift across pooled and instanced groups', () => {
        const scene = new THREE.Scene();
        const apt = buildApartment(scene);
        scene.updateMatrixWorld(true);

        const expectedBounds = {
            floor: { min: [-6, 0, -4.25], max: [6, 0, 4.25] },
            ceiling: { min: [-6.2, 2.7, -4.45], max: [6.2, 2.82, 4.45] },
            baseboard: { min: [-6, 0, -4.25], max: [6, 0.13, 4.25] },
            'window-frame': { min: [-3.37, 0.88, -4.275], max: [1.57, 2.42, -4.105] },
            'window-mullion': { min: [-3.26, 0.99, -4.24], max: [1.46, 2.31, -4.14] },
            'door-jamb': { min: [-5.985, 0, -4.235], max: [5.89, 2.19, 4.235] },
            'dna-rung': {
                min: [1.50966046, 0.62239155, -3.5403545],
                max: [1.69033954, 1.05760845, -3.3596455]
            },
            'shelf-board': { min: [1.95, 0.4, -4.23], max: [4.55, 2.2, -3.92] },
            'couch-leg': { min: [1.972, 0, -0.528], max: [3.428, 0.12, 1.028] },
            'fruit-orange': { min: [4.348, 0.9604, -1.662], max: [4.458, 1.0244, -1.534] },
            'whiteboard-wheel': {
                min: [-3.45460702, 0.005, -1.74016673],
                max: [-1.74539298, 0.075, -0.45983327]
            },
            'monitor-frame': { min: [-5.58, 0.73, -3.51], max: [-5.02, 1.07, -3.49] },
            'tv-screen': { min: [-5.625, 0.58, -0.76], max: [-5.625, 1.44, 0.76] }
        };

        const computeExactWorldBox = (obj) => {
            const box = new THREE.Box3();
            const posAttr = obj.geometry?.attributes?.position;
            const v = new THREE.Vector3();
            if (obj.isInstancedMesh && posAttr) {
                const instMat = new THREE.Matrix4();
                const worldMat = new THREE.Matrix4();
                for (let i = 0; i < obj.count; i++) {
                    obj.getMatrixAt(i, instMat);
                    worldMat.multiplyMatrices(obj.matrixWorld, instMat);
                    for (let k = 0; k < posAttr.count; k++) {
                        v.fromBufferAttribute(posAttr, k).applyMatrix4(worldMat);
                        box.expandByPoint(v);
                    }
                }
                return box;
            }
            return box.setFromObject(obj, true);
        };

        for (const [name, expected] of Object.entries(expectedBounds)) {
            const box = new THREE.Box3();
            apt.group.traverse((obj) => {
                if (obj.isMesh && obj.name === name) {
                    box.union(computeExactWorldBox(obj));
                }
            });
            expect(box.isEmpty(), `Box3 for "${name}" should not be empty`).toBe(false);
            const actualMin = box.min.toArray();
            const actualMax = box.max.toArray();
            for (let axis = 0; axis < 3; axis++) {
                expect(
                    Math.abs(actualMin[axis] - expected.min[axis]),
                    `${name} min[${axis}] drift`
                ).toBeLessThanOrEqual(1e-5);
                expect(
                    Math.abs(actualMax[axis] - expected.max[axis]),
                    `${name} max[${axis}] drift`
                ).toBeLessThanOrEqual(1e-5);
            }
        }
    });

    it('exposes idempotent buildApartment().dispose() that releases geometries, materials, and owned scene.environment', () => {
        const scene = new THREE.Scene();
        const apt = buildApartment(scene);
        expect(scene.environment).toBeTruthy();

        const floorMesh = apt.group.getObjectByName('floor');
        const floorGeoSpy = vi.spyOn(floorMesh.geometry, 'dispose');
        const floorMatSpy = vi.spyOn(floorMesh.material, 'dispose');

        apt.dispose();
        expect(apt.group.parent).toBeNull();
        expect(scene.environment).toBeNull();
        expect(floorGeoSpy).toHaveBeenCalledTimes(1);
        expect(floorMatSpy).toHaveBeenCalledTimes(1);

        // Idempotent second call
        expect(() => apt.dispose()).not.toThrow();
        expect(floorGeoSpy).toHaveBeenCalledTimes(1);

        // Pre-existing scene.environment is NOT cleared or disposed by apt.dispose()
        const presetEnv = new THREE.Texture();
        const presetEnvSpy = vi.spyOn(presetEnv, 'dispose');
        const scene2 = new THREE.Scene();
        scene2.environment = presetEnv;
        const apt2 = buildApartment(scene2);
        apt2.dispose();
        expect(scene2.environment).toBe(presetEnv);
        expect(presetEnvSpy).not.toHaveBeenCalled();
    });

    it('bindApartmentShortcuts supports Numpad1-5, unlocked KeyE when aiming at a switch, and shortcuts from checkbox/range inputs', () => {
        const doc = createMockEventTarget();
        const ui = {
            teleportToViewpoint: vi.fn(),
            toggleMonoMode: vi.fn()
        };
        const raycastWallSwitch = vi.fn(() => 'kitchen');
        const toggleWallSwitchZone = vi.fn();

        const shortcuts = bindApartmentShortcuts({
            doc,
            ui,
            isPointerLocked: () => false,
            raycastWallSwitch,
            toggleWallSwitchZone
        });

        // Numpad1-5 map to viewpoints 0..4
        doc.dispatch('keydown', { code: 'Numpad1', target: { tagName: 'BODY' } });
        doc.dispatch('keydown', { code: 'Numpad5', target: { tagName: 'BODY' } });
        expect(ui.teleportToViewpoint).toHaveBeenNthCalledWith(1, 'spawn');
        expect(ui.teleportToViewpoint).toHaveBeenNthCalledWith(2, 'calibration');

        // Unlocked KeyE toggles switch when crosshair hits one
        const keyEEvt = doc.dispatch('keydown', { code: 'KeyE', target: { tagName: 'BODY' } });
        expect(raycastWallSwitch).toHaveBeenCalledWith({ ndcX: 0, ndcY: 0, maxDistance: 3.2 });
        expect(toggleWallSwitchZone).toHaveBeenCalledWith('kitchen');
        expect(keyEEvt.preventDefault).toHaveBeenCalledTimes(1);

        // Non-text inputs (checkbox, range) do not block shortcuts
        doc.dispatch('keydown', {
            code: 'Digit2',
            target: { tagName: 'INPUT', type: 'checkbox' }
        });
        doc.dispatch('keydown', {
            code: 'KeyM',
            target: { tagName: 'INPUT', type: 'range' }
        });
        expect(ui.teleportToViewpoint).toHaveBeenLastCalledWith('living');
        expect(ui.toggleMonoMode).toHaveBeenCalledTimes(1);

        shortcuts.dispose();
    });
});

describe('Zero-Recompile Shader Stability, Selective Shadow Rebuilds & Idle Guard', () => {
    it('createStableWebGLLightStabilizer keeps Spot/Point/SpotShadow counts constant during render and restores exact state', () => {
        const scene = new THREE.Scene();
        const apt = buildApartment(scene);
        const rigShadowSpot = new THREE.SpotLight(0xffeedd, 8, 12, Math.PI / 4, 0.5, 2);
        rigShadowSpot.castShadow = true;
        rigShadowSpot.visible = false;
        const rigFillSpot = new THREE.SpotLight(0xaaccff, 5, 12, Math.PI / 3, 0.6, 2);
        rigFillSpot.visible = false;
        const rigRimPoint = new THREE.PointLight(0xffffff, 4, 10, 2);
        rigRimPoint.visible = false;
        scene.add(rigShadowSpot, rigFillSpot, rigRimPoint);

        // Turn off an entire zone's lights to simulate wall-switch toggle / isolation
        for (const entry of apt.zones.living.lights) {
            entry.light.visible = false;
        }

        const stabilizer = createStableWebGLLightStabilizer({
            scene,
            zones: apt.zones,
            getRigLights: () => [rigShadowSpot, rigFillSpot, rigRimPoint]
        });

        const countVisibleLights = () => {
            let spots = 0;
            let spotShadows = 0;
            let points = 0;
            scene.traverse((obj) => {
                if (!obj.isLight || !obj.visible) return;
                if (obj.isSpotLight) {
                    spots++;
                    if (obj.castShadow) spotShadows++;
                } else if (obj.isPointLight) {
                    points++;
                }
            });
            return { spots, spotShadows, points };
        };

        let insideWithRigHidden = null;
        stabilizer.run(() => {
            insideWithRigHidden = countVisibleLights();
            expect(rigShadowSpot.intensity).toBe(0);
        });
        expect(insideWithRigHidden).toEqual({ spots: 12, spotShadows: 3, points: 4 });
        expect(rigShadowSpot.visible).toBe(false);
        expect(rigShadowSpot.intensity).toBe(8);
        for (const entry of apt.zones.living.lights) {
            expect(entry.light.visible).toBe(false);
        }

        // Also test when rig has 0 lights (e.g. Lesson 9 sandbox): pad lights fill the exact budget
        const stabilizerEmptyRig = createStableWebGLLightStabilizer({
            scene,
            zones: apt.zones,
            getRigLights: () => []
        });
        let insideEmptyRig = null;
        stabilizerEmptyRig.run(() => {
            insideEmptyRig = countVisibleLights();
        });
        expect(insideEmptyRig).toEqual({ spots: 12, spotShadows: 3, points: 4 });

        // Restores cleanly even if renderFn throws
        expect(() =>
            stabilizer.run(() => {
                throw new Error('render boom');
            })
        ).toThrow('render boom');
        expect(rigShadowSpot.visible).toBe(false);
        expect(rigShadowSpot.intensity).toBe(8);

        stabilizer.dispose();
        stabilizerEmptyRig.dispose();
        apt.dispose();
    });

    it('attachCyclesGiToMaterial shares a single onBeforeCompile hook and constant program cache key across giScale/aoScale', () => {
        const giState = createApartmentGiUniforms();
        const wallMat = new THREE.MeshStandardMaterial({ color: 0xe4e0d8 });
        const ceilMat = new THREE.MeshStandardMaterial({ color: 0xf1efe9 });

        attachCyclesGiToMaterial(wallMat, giState.uniforms, { giScale: 1.0, aoScale: 1.0 });
        attachCyclesGiToMaterial(ceilMat, giState.uniforms, { giScale: 1.08, aoScale: 0.9 });

        expect(wallMat.onBeforeCompile).toBe(ceilMat.onBeforeCompile);
        expect(wallMat.customProgramCacheKey()).toBe(ceilMat.customProgramCacheKey());
        expect(wallMat.userData.__giScale).toBe(1.0);
        expect(ceilMat.userData.__giScale).toBe(1.08);

        wallMat.dispose();
        ceilMat.dispose();
        giState.dispose();
    });

    it('stepApartmentLightingFrame skips shadow invalidation during intensity/color-only rig fades and invalidates on shadow-geometry moves', () => {
        const invalidateShadows = vi.fn();
        const ui = { syncControlsFromLighting: vi.fn() };

        // Color/intensity-only transition (isRigShadowTransitioning = false) -> 0 shadow invalidations
        const colorOnlyController = {
            isTransitioning: true,
            isRigShadowTransitioning: false,
            update: vi.fn()
        };
        stepApartmentLightingFrame({
            lightingController: colorOnlyController,
            dt: 1 / 60,
            invalidateShadows,
            ui
        });
        expect(colorOnlyController.update).toHaveBeenCalledTimes(1);
        expect(invalidateShadows).not.toHaveBeenCalled();

        // Geometry-moving rig transition (isRigShadowTransitioning = true) -> invalidates shadows
        const shadowMovingController = {
            isTransitioning: true,
            isRigShadowTransitioning: true,
            update: vi.fn()
        };
        stepApartmentLightingFrame({
            lightingController: shadowMovingController,
            dt: 1 / 60,
            invalidateShadows,
            ui
        });
        expect(invalidateShadows).toHaveBeenCalledTimes(1);
    });

    it('ApartmentLightingController.update(dt) skips indirect bounce recomputation when idle', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(56, 1.6, 0.05, 140);
        const renderer = createMockRenderer();
        const zones = createMockZones();
        const controller = new ApartmentLightingController({
            scene,
            camera,
            renderer,
            zones,
            defaultDurationMs: 0
        });
        const bounceSpy = vi.spyOn(controller, '_updateIndirectBounce');
        expect(controller.isTransitioning).toBe(false);

        controller.update(1 / 60);
        controller.update(1 / 60);
        expect(bounceSpy).not.toHaveBeenCalled();

        controller.dispose();
    });
});
