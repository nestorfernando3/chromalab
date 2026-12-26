import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';

import { LightingCore } from '../src/lighting-core.js';
import { LightingSystem } from '../src/lighting.js';
import {
    ModelManager,
    MODEL_REGISTRY,
    getModelRegistry,
    disposeMaterial,
    disposeObject3D,
    createEnvironment,
    disposeEnvironment,
    setBackdropColor,
    resolveAssetUrl,
    createPortraitModel
} from '../src/model.js';
import * as modelModule from '../src/model.js';
import { appEvents } from '../src/utils/events.js';
import { createStudioRenderController, wireStudioPwa } from '../main.js';

const ROOT_DIR = process.cwd();

function createMockCanvas() {
    const listeners = new Map();
    const capturedPointers = new Set();

    return {
        listeners,
        capturedPointers,
        addEventListener: vi.fn((type, fn, options) => {
            const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
            const signal = typeof options === 'object' ? options?.signal : null;
            if (signal?.aborted) return;

            const entry = { fn, capture };
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(entry);

            if (signal) {
                signal.addEventListener(
                    'abort',
                    () => {
                        listeners.get(type)?.delete(entry);
                    },
                    { once: true }
                );
            }
        }),
        removeEventListener: vi.fn((type, fn, options) => {
            const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
            const set = listeners.get(type);
            if (!set) return;
            for (const entry of set) {
                if (entry.fn === fn && entry.capture === capture) {
                    set.delete(entry);
                }
            }
        }),
        dispatch(type, event = {}) {
            for (const entry of [...(listeners.get(type) || [])]) {
                entry.fn(event);
            }
        },
        setPointerCapture: vi.fn((id) => capturedPointers.add(id)),
        releasePointerCapture: vi.fn((id) => capturedPointers.delete(id)),
        hasPointerCapture: vi.fn((id) => capturedPointers.has(id)),
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        classList: {
            add: vi.fn(),
            remove: vi.fn()
        }
    };
}

function createMockRenderer(canvas = createMockCanvas()) {
    return {
        domElement: canvas,
        render: vi.fn(),
        setSize: vi.fn(),
        setPixelRatio: vi.fn(),
        shadowMap: { enabled: true, needsUpdate: false }
    };
}

describe('Requirement 1 — Zero Idle rAF Loop & Helper Dirty-Checking', () => {
    it('LightingSystem.updateHelpers() does not invoke onChange() and only flags line geometry dirty when positions change', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const renderer = createMockRenderer();
        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: true,
            showHelpers: true
        });

        lighting.createLight({
            id: 'key-1',
            name: 'Key',
            type: 'key',
            position: { x: 2, y: 3, z: 2 },
            intensity: 2,
            color: '#ffffff'
        });

        const onChange = vi.fn();
        lighting.onChange = onChange;

        const helperData = lighting.helperMap.get('key-1');
        expect(helperData).toBeDefined();
        const line = helperData.line;
        const posAttr = line.geometry.attributes.position;
        const versionBefore = posAttr.version;
        const computeSpy = vi.spyOn(line, 'computeLineDistances');

        // Calling updateHelpers() with unchanged positions must NOT trigger onChange or re-upload buffers
        lighting.updateHelpers();
        expect(onChange).not.toHaveBeenCalled();
        expect(posAttr.version).toBe(versionBefore);
        expect(computeSpy).not.toHaveBeenCalled();

        // Moving light position DOES mark line buffer dirty and recompute line distances, still without onChange()
        const light = lighting.getLight('key-1');
        light.position.set(-1, 2.5, 3);
        lighting.updateHelpers();
        expect(onChange).not.toHaveBeenCalled();
        expect(posAttr.version).toBe(versionBefore + 1);
        expect(computeSpy).toHaveBeenCalledTimes(1);

        // Explicit mutations (updateLightPosition, toggleLight, highlightLight) still notify onChange()
        lighting.updateLightPosition('key-1', 'x', 1.25);
        expect(onChange).toHaveBeenCalledTimes(1);
        lighting.toggleLight('key-1', false);
        expect(onChange).toHaveBeenCalledTimes(2);
        lighting.highlightLight('key-1', true);
        expect(onChange).toHaveBeenCalledTimes(3);
        // Repeated highlightLight with unchanged state does not emit redundant onChange()
        lighting.highlightLight('key-1', true);
        expect(onChange).toHaveBeenCalledTimes(3);
        lighting.highlightLight('key-1', false);
        expect(onChange).toHaveBeenCalledTimes(4);

        lighting.dispose();
    });

    it('createStudioRenderController settles to 0 rAF callbacks at rest, survives damping/transitions, and does not queue rAF on forceRenderSync', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const canvas = createMockCanvas();
        const renderer = createMockRenderer(canvas);
        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: false,
            showHelpers: true
        });
        lighting.loadPreset({
            id: 'a',
            lights: [
                {
                    id: 'k1',
                    name: 'Key',
                    type: 'key',
                    position: { x: 2, y: 3, z: 2 },
                    intensity: 2,
                    color: '#ff0000'
                }
            ]
        });

        let dampingFramesLeft = 0;
        const controlListeners = new Map();
        const controls = {
            enabled: true,
            addEventListener: vi.fn((type, fn) => {
                if (!controlListeners.has(type)) controlListeners.set(type, new Set());
                controlListeners.get(type).add(fn);
            }),
            removeEventListener: vi.fn((type, fn) => {
                controlListeners.get(type)?.delete(fn);
            }),
            emit(type) {
                for (const fn of controlListeners.get(type) || []) fn();
            },
            update: vi.fn(() => {
                if (dampingFramesLeft > 0) {
                    dampingFramesLeft--;
                    controls.emit('change');
                }
            })
        };

        let nextId = 1;
        const rafQueue = new Map();
        const docTarget = createMockCanvas();
        docTarget.hidden = false;
        const winTarget = createMockCanvas();
        winTarget.innerWidth = 1000;
        winTarget.innerHeight = 500;
        winTarget.devicePixelRatio = 2;

        let nowMs = 1000;
        const controller = createStudioRenderController({
            scene,
            camera,
            renderer,
            controls,
            lightingSystem: lighting,
            canvas,
            win: winTarget,
            doc: docTarget,
            requestFrame: (cb) => {
                const id = nextId++;
                rafQueue.set(id, cb);
                return id;
            },
            cancelFrame: (id) => {
                rafQueue.delete(id);
            },
            nowFn: () => nowMs
        });

        const flushFrame = (dtMs = 16.6) => {
            const first = rafQueue.entries().next();
            if (first.done) return false;
            const [id, cb] = first.value;
            rafQueue.delete(id);
            nowMs += dtMs;
            cb(nowMs);
            return true;
        };

        // Initial render -> must settle immediately to 0 queued rAFs!
        controller.requestRender();
        expect(rafQueue.size).toBe(1);
        expect(flushFrame()).toBe(true);
        expect(rafQueue.size).toBe(0);
        expect(flushFrame()).toBe(false);

        const rendersAtRest = renderer.render.mock.calls.length;

        // forceRenderSync renders synchronously and schedules 0 follow-up rAFs
        appEvents.emit('forceRenderSync');
        expect(renderer.render).toHaveBeenCalledTimes(rendersAtRest + 1);
        expect(rafQueue.size).toBe(0);

        // OrbitControls damping wakes loop for 3 frames then idles at 0 rAFs
        dampingFramesLeft = 3;
        controls.emit('change');
        let frames = 0;
        while (flushFrame() && frames < 20) frames++;
        expect(frames).toBe(4); // 3 damping frames + 1 final settled frame
        expect(rafQueue.size).toBe(0);

        // Preset transition wakes loop and settles back to 0 rAFs
        lighting.transitionToPreset(
            {
                id: 'b',
                lights: [
                    {
                        id: 'k1',
                        name: 'Key',
                        type: 'key',
                        position: { x: -2, y: 3, z: 2 },
                        intensity: 3,
                        color: '#00ff00'
                    }
                ]
            },
            100
        );
        expect(rafQueue.size).toBe(1);
        let transitionFrames = 0;
        while (flushFrame(40) && transitionFrames < 20) transitionFrames++;
        expect(lighting.isTransitioning).toBe(false);
        expect(rafQueue.size).toBe(0);

        controller.dispose();
        lighting.dispose();
    });

    it('handles visibilitychange, webglcontextlost/restored, resize DPR refresh, and alpha: false in main.js', () => {
        const mainSrc = readFileSync(resolve(ROOT_DIR, 'main.js'), 'utf8');
        expect(mainSrc).toMatch(/alpha:\s*false/);
        expect(mainSrc).toMatch(/preserveDrawingBuffer:\s*true/);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const canvas = createMockCanvas();
        const renderer = createMockRenderer(canvas);
        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: false,
            showHelpers: false
        });
        const controls = {
            enabled: true,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            update: vi.fn()
        };

        let nextId = 1;
        const rafQueue = new Map();
        const cancelSpy = vi.fn((id) => rafQueue.delete(id));
        const docTarget = createMockCanvas();
        docTarget.hidden = false;
        const winTarget = createMockCanvas();
        winTarget.innerWidth = 600;
        winTarget.innerHeight = 1000;
        winTarget.devicePixelRatio = 3;

        const controller = createStudioRenderController({
            scene,
            camera,
            renderer,
            controls,
            lightingSystem: lighting,
            canvas,
            win: winTarget,
            doc: docTarget,
            requestFrame: (cb) => {
                const id = nextId++;
                rafQueue.set(id, cb);
                return id;
            },
            cancelFrame: cancelSpy
        });

        // Visibility pause cancels queued rAF and blocks new rAFs while hidden
        controller.requestRender();
        expect(rafQueue.size).toBe(1);
        docTarget.hidden = true;
        docTarget.dispatch('visibilitychange');
        expect(cancelSpy).toHaveBeenCalledTimes(1);
        expect(rafQueue.size).toBe(0);

        controller.requestRender();
        expect(rafQueue.size).toBe(0);

        // Returning visible resumes render
        docTarget.hidden = false;
        docTarget.dispatch('visibilitychange');
        expect(rafQueue.size).toBe(1);

        // WebGL context lost prevents default, cancels rAF, blocks forceRenderSync
        const lostEvent = { preventDefault: vi.fn() };
        canvas.dispatch('webglcontextlost', lostEvent);
        expect(lostEvent.preventDefault).toHaveBeenCalledTimes(1);
        expect(rafQueue.size).toBe(0);

        const rendersBeforeLost = renderer.render.mock.calls.length;
        controller.forceRenderSync();
        expect(renderer.render).toHaveBeenCalledTimes(rendersBeforeLost);

        // WebGL context restored re-enables rendering and flags shadowMap update
        canvas.dispatch('webglcontextrestored');
        expect(renderer.shadowMap.needsUpdate).toBe(true);
        expect(rafQueue.size).toBe(1);

        // Resize refreshes DPR capped at 2
        controller.applyResize();
        expect(renderer.setPixelRatio).toHaveBeenCalledWith(2);
        expect(renderer.setSize).toHaveBeenCalledWith(600, 1000);

        controller.dispose();
        lighting.dispose();
    });
});

describe('Requirement 2 — Lazy RectAreaLight Loading', () => {
    it('src/lighting.js does not statically import RectAreaLightUniformsLib or RectAreaLightHelper', () => {
        const src = readFileSync(resolve(ROOT_DIR, 'src/lighting.js'), 'utf8');
        expect(src).not.toMatch(/^import\s+.*RectAreaLightUniformsLib/m);
        expect(src).not.toMatch(/^import\s+.*RectAreaLightHelper/m);
    });

    it('synchronously creates RectAreaLight and lazily loads uniforms + attaches helper + calls onChange()', async () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const renderer = createMockRenderer();
        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: false,
            showHelpers: true
        });
        const onChange = vi.fn();
        lighting.onChange = onChange;

        const config = lighting.addFreeLight('rect');
        const rectLight = lighting.getLight(config.id);
        expect(rectLight).toBeInstanceOf(THREE.RectAreaLight);

        // Wait for lazy dynamic import promise to resolve
        await lighting._lastRectAreaPromise;

        const helperData = lighting.helperMap.get(config.id);
        expect(helperData?.group?.userData?.rectHelperAttached).toBe(true);
        expect(onChange.mock.calls.length).toBeGreaterThanOrEqual(2);

        // Removing a rect light before its async support resolves must not throw or leak
        const config2 = lighting.addFreeLight('rect');
        const pendingPromise = lighting._lastRectAreaPromise;
        expect(lighting.removeLight(config2.id)).toBe(true);
        await expect(pendingPromise).resolves.toBeUndefined();
        expect(lighting.helperMap.has(config2.id)).toBe(false);

        lighting.dispose();
    });
});

describe('Requirement 3 — Skip Invisible Helpers When !showHelpers && !enableDrag', () => {
    it('creates 0 helper meshes/lines in scene when both showHelpers and enableDrag are false, and creates them lazily on toggleHelpers(true)', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const renderer = createMockRenderer();

        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: false,
            showHelpers: false
        });

        lighting.loadPreset({
            id: 'triadic',
            lights: [
                {
                    id: 'l1',
                    name: 'L1',
                    type: 'key',
                    position: { x: 2, y: 3, z: 2 },
                    intensity: 2,
                    color: '#ff0000'
                },
                {
                    id: 'l2',
                    name: 'L2',
                    type: 'fill',
                    position: { x: -2, y: 2, z: 2 },
                    intensity: 1,
                    color: '#00ff00'
                },
                {
                    id: 'l3',
                    name: 'L3',
                    type: 'rim',
                    position: { x: 0, y: 3, z: -2 },
                    intensity: 1.5,
                    color: '#0000ff'
                }
            ]
        });

        expect(lighting.helpers).toHaveLength(0);
        expect(lighting.helperMap.size).toBe(0);
        const helperObjectsInScene = scene.children.filter(
            (obj) => obj.userData?.type === 'helper' || obj.userData?.type === 'line'
        );
        expect(helperObjectsInScene).toHaveLength(0);

        // Turning helpers on lazily builds them
        lighting.toggleHelpers(true);
        expect(lighting.helpers.length).toBe(6); // 3 groups + 3 lines
        for (const helper of lighting.helpers) {
            expect(helper.visible).toBe(true);
        }

        lighting.dispose();
    });
});

describe('Requirement 4 — Pointer Events Drag, Dispose Hygiene, Shadow Cap & Real DirectionalLight', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('uses capture-phase pointerdown, captures pointer, stops immediate propagation, and cleans up on pointercancel and dispose()', () => {
        vi.useFakeTimers();
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 800 / 600, 0.1, 100);
        camera.position.set(0, 2, 6);
        camera.lookAt(0, 1.6, 0);
        camera.updateMatrixWorld();

        const canvas = createMockCanvas();
        const renderer = createMockRenderer(canvas);

        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: true,
            showHelpers: true
        });

        // Must bind pointer events (not legacy mousedown/touchstart) with capture: true on pointerdown
        const registeredTypes = canvas.addEventListener.mock.calls.map(([t]) => t);
        expect(registeredTypes).toContain('pointerdown');
        expect(registeredTypes).toContain('pointermove');
        expect(registeredTypes).toContain('pointerup');
        expect(registeredTypes).toContain('pointercancel');
        expect(registeredTypes).not.toContain('mousedown');
        expect(registeredTypes).not.toContain('touchstart');

        const pointerDownCall = canvas.addEventListener.mock.calls.find(
            ([t]) => t === 'pointerdown'
        );
        expect(pointerDownCall[2]?.capture).toBe(true);

        const light = lighting.createLight({
            id: 'drag-key',
            name: 'Drag Key',
            type: 'key',
            position: { x: 0, y: 1.6, z: 0 },
            intensity: 2,
            color: '#ffffff'
        });

        const helperGroup = lighting.helperMap.get('drag-key').group;
        vi.spyOn(lighting, 'getHelpersUnderMouse').mockReturnValue([
            { object: helperGroup.children[0] }
        ]);

        const onStart = vi.fn();
        const onEnd = vi.fn();
        lighting.onLightDragStart = onStart;
        lighting.onLightDragEnd = onEnd;

        const downEvent = {
            pointerId: 7,
            pointerType: 'touch',
            isPrimary: true,
            clientX: 400,
            clientY: 300,
            preventDefault: vi.fn(),
            stopPropagation: vi.fn(),
            stopImmediatePropagation: vi.fn()
        };

        canvas.dispatch('pointerdown', downEvent);
        expect(lighting.isDragging).toBe(true);
        expect(lighting.draggedLight).toBe(light);
        expect(downEvent.preventDefault).toHaveBeenCalled();
        expect(downEvent.stopImmediatePropagation).toHaveBeenCalled();
        expect(canvas.setPointerCapture).toHaveBeenCalledWith(7);
        expect(onStart).toHaveBeenCalledWith('drag-key');

        // pointercancel immediately ends drag and releases capture
        canvas.dispatch('pointercancel', { pointerId: 7 });
        expect(lighting.isDragging).toBe(false);
        expect(lighting.draggedLight).toBeNull();
        expect(canvas.releasePointerCapture).toHaveBeenCalledWith(7);
        expect(onEnd).toHaveBeenCalledWith('drag-key');

        // Starting another drag and calling removeLight cancels active drag cleanly
        canvas.dispatch('pointerdown', downEvent);
        expect(lighting.isDragging).toBe(true);
        lighting.removeLight('drag-key');
        expect(lighting.isDragging).toBe(false);
        expect(lighting.draggedLight).toBeNull();
        expect(onEnd).toHaveBeenCalledTimes(2);

        // Dispose aborts listeners, clears drag timeout, and preserves shared geometries for other instances
        const secondLight = lighting.createLight({
            id: 'k2',
            name: 'K2',
            type: 'key',
            position: { x: 1, y: 2, z: 1 },
            intensity: 2,
            color: '#ffffff'
        });
        const sharedSphereGeo = lighting.helperMap.get('k2').group.children[0].geometry;
        const sharedGeoDisposeSpy = vi.spyOn(sharedSphereGeo, 'dispose');

        lighting.startDrag(secondLight);
        expect(lighting._dragTimeout).not.toBeNull();
        lighting.dispose();
        expect(lighting._dragTimeout).toBeNull();
        expect(sharedGeoDisposeSpy).not.toHaveBeenCalled();
        expect(canvas.listeners.get('pointerdown')?.size ?? 0).toBe(0);
    });

    it('instantiates a real THREE.DirectionalLight for sandbox directional lights and caps shadow-casting lights', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const renderer = createMockRenderer();
        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: false,
            showHelpers: false
        });

        const dirCfg = lighting.addFreeLight('directional');
        const dirLight = lighting.getLight(dirCfg.id);
        expect(dirLight).toBeInstanceOf(THREE.DirectionalLight);
        expect(dirLight.isDirectionalLight).toBe(true);

        // Add 4 more shadow-eligible spotlights -> total shadow casters must stay capped (<= 2)
        lighting.addFreeLight('spot');
        lighting.addFreeLight('spot');
        lighting.addFreeLight('spot');
        lighting.addFreeLight('spot');

        const shadowCasters = lighting.getLights().filter((l) => l.castShadow);
        expect(shadowCasters.length).toBeLessThanOrEqual(2);
        expect(shadowCasters.length).toBeGreaterThanOrEqual(1);

        lighting.dispose();
    });

    it('addFreeLight produces proper bilingual ES/EN labels for point, directional, and unknown types', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const renderer = createMockRenderer();
        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: false,
            showHelpers: false
        });

        const pointCfg = lighting.addFreeLight('point');
        expect(pointCfg.name).toEqual({ es: 'Puntual 1', en: 'Point 1' });
        expect(pointCfg.role).toEqual({ es: 'Puntual libre', en: 'Point light' });

        const dirCfg = lighting.addFreeLight('directional');
        expect(dirCfg.name).toEqual({ es: 'Direccional 2', en: 'Directional 2' });
        expect(dirCfg.role).toEqual({ es: 'Direccional libre', en: 'Directional light' });

        const unknownCfg = lighting.addFreeLight('custom');
        expect(unknownCfg.name).toEqual({ es: 'Luz 3', en: 'Light 3' });
        expect(unknownCfg.role).toEqual({ es: 'Luz libre', en: 'Light light' });

        const spotCfg = lighting.addFreeLight('spot');
        expect(spotCfg.name).toEqual({ es: 'Spot 4', en: 'Spot 4' });
        expect(spotCfg.role).toEqual({ es: 'Spot libre', en: 'Spot light' });

        const rectCfg = lighting.addFreeLight('rect');
        expect(rectCfg.name).toEqual({ es: 'Softbox 5', en: 'Softbox 5' });
        expect(rectCfg.role).toEqual({ es: 'Softbox libre', en: 'Softbox light' });

        lighting.dispose();
    });
});

describe('Requirement 5 — ModelManager Offline Recovery, In-Place Backdrop & BASE_URL Anchoring', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it('keeps currentHead intact until replacement loads, and emits requestRender + modelLoadError on failure without wiping active model', () => {
        const scene = new THREE.Scene();
        const pendingCallbacks = [];

        const originalLoad = ModelManager.prototype.loadModel;
        expect(typeof originalLoad).toBe('function');

        // Instantiate with mocked loader by intercepting after construction?
        // Better: pass a custom loader option or spy on GLTFLoader.prototype.load
        const manager = new ModelManager(scene, { autoLoad: false });
        manager.loader = {
            load: vi.fn((url, onLoad, _onProgress, onError) => {
                pendingCallbacks.push({ url, onLoad, onError });
            })
        };

        const renderSpy = vi.fn();
        const errorSpy = vi.fn();
        appEvents.on('requestRender', renderSpy);
        appEvents.on('modelLoadError', errorSpy);

        // Load initial model 'head' -> adding wireframe placeholder immediately emits requestRender
        manager.loadModel('head');
        expect(pendingCallbacks).toHaveLength(1);
        expect(renderSpy).toHaveBeenCalledTimes(1);
        const headScene = new THREE.Group();
        const headMesh = new THREE.Mesh(
            new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshStandardMaterial()
        );
        headScene.add(headMesh);
        pendingCallbacks[0].onLoad({ scene: headScene });

        expect(manager.currentHead).toBe(headScene);
        expect(manager.currentModelId).toBe('head');
        expect(manager.modelGroup.children).toContain(headScene);

        // Begin switching to 'croissant' -> headScene must remain intact until croissant loads!
        manager.loadModel('croissant');
        expect(pendingCallbacks).toHaveLength(2);
        expect(manager.currentHead).toBe(headScene);
        expect(manager.modelGroup.children).toContain(headScene);

        // Simulate offline failure on 'croissant'
        const errSpyConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
        const renderCountBeforeErr = renderSpy.mock.calls.length;
        const networkErr = new Error('Failed to fetch');
        pendingCallbacks[1].onError(networkErr);
        errSpyConsole.mockRestore();

        // Active head model is still intact, placeholder absent, requestRender & modelLoadError emitted
        expect(manager.currentHead).toBe(headScene);
        expect(manager.currentModelId).toBe('head');
        expect(manager.modelGroup.children).toContain(headScene);
        expect(manager.modelGroup.getObjectByName('placeholder')).toBeUndefined();
        expect(renderSpy).toHaveBeenCalledTimes(renderCountBeforeErr + 1);
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                modelId: 'croissant',
                previousModelId: 'head',
                error: networkErr
            })
        );

        // Now switch to 'duck' and succeed -> old headScene disposed and replaced cleanly
        const headGeoDispose = vi.spyOn(headMesh.geometry, 'dispose');
        manager.loadModel('duck');
        const duckScene = new THREE.Group();
        pendingCallbacks[2].onLoad({ scene: duckScene });

        expect(headGeoDispose).toHaveBeenCalledTimes(1);
        expect(manager.currentHead).toBe(duckScene);
        expect(manager.currentModelId).toBe('duck');
        expect(manager.modelGroup.children).not.toContain(headScene);
        expect(manager.modelGroup.children).toContain(duckScene);

        // Stale async race: start 'nefertiti', then immediately 'oklch_solid'; late 'nefertiti' load is disposed
        manager.loadModel('nefertiti');
        manager.loadModel('oklch_solid');
        const staleScene = new THREE.Group();
        const staleMesh = new THREE.Mesh(
            new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshStandardMaterial()
        );
        staleScene.add(staleMesh);
        const staleGeoDispose = vi.spyOn(staleMesh.geometry, 'dispose');
        const latestScene = new THREE.Group();

        pendingCallbacks[4].onLoad({ scene: latestScene });
        pendingCallbacks[3].onLoad({ scene: staleScene });

        expect(staleGeoDispose).toHaveBeenCalledTimes(1);
        expect(manager.currentHead).toBe(latestScene);
        expect(manager.currentModelId).toBe('oklch_solid');

        appEvents.off('requestRender', renderSpy);
        appEvents.off('modelLoadError', errorSpy);
    });

    it('setBackdropColor mutates scene.background and scene.fog.color in place without reallocating', () => {
        const scene = new THREE.Scene();
        const initialBg = new THREE.Color(0x080810);
        const initialFog = new THREE.FogExp2(0x080810, 0.04);
        const initialFogColor = initialFog.color;
        scene.background = initialBg;
        scene.fog = initialFog;

        const env = {
            backdrop: new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()),
            ground: new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
        };

        setBackdropColor(scene, env, '#1a3a5c');

        expect(scene.background).toBe(initialBg);
        expect(scene.fog).toBe(initialFog);
        expect(scene.fog.color).toBe(initialFogColor);
        expect(scene.background.getHexString()).toBe('1a3a5c');
        expect(scene.fog.color.getHexString()).toBe('1a3a5c');
        expect(env.backdrop.material.color.getHexString()).toBe('1a3a5c');
        expect(env.ground.material.color.getHexString()).toBe('1a3a5c');
    });

    it('resolveAssetUrl anchors model & thumbnail paths against BASE_URL and hardens null/empty/blob/root inputs', () => {
        expect(resolveAssetUrl('./models/head.glb', '/chromalab/')).toBe(
            '/chromalab/models/head.glb'
        );
        expect(resolveAssetUrl('./models/head.glb', '/chromalab')).toBe(
            '/chromalab/models/head.glb'
        );
        expect(resolveAssetUrl('./thumbnails/models/head.webp', '/')).toBe(
            '/thumbnails/models/head.webp'
        );
        expect(resolveAssetUrl('./models/head.glb', '/')).toBe('/models/head.glb');
        expect(resolveAssetUrl('/models/head.glb', '/chromalab/')).toBe(
            '/chromalab/models/head.glb'
        );
        expect(resolveAssetUrl('/', '/chromalab/')).toBe('/chromalab/');
        expect(resolveAssetUrl('./models/head.glb')).toBe('./models/head.glb');

        // Null / empty / whitespace baseUrl normalizes to './' without throwing or emitting root '/'
        expect(resolveAssetUrl('./models/head.glb', null)).toBe('./models/head.glb');
        expect(resolveAssetUrl('./models/head.glb', '')).toBe('./models/head.glb');
        expect(resolveAssetUrl('./models/head.glb', '   ')).toBe('./models/head.glb');
        expect(resolveAssetUrl('/', null)).toBe('./');
        expect(resolveAssetUrl('/', '')).toBe('./');

        // Absolute, protocol-relative, data:, and blob: URLs pass through untouched
        expect(resolveAssetUrl('blob:https://example.com/1234-5678', '/chromalab/')).toBe(
            'blob:https://example.com/1234-5678'
        );
        expect(resolveAssetUrl('data:image/webp;base64,UklGRh4AAABXRUJQ', '/chromalab/')).toBe(
            'data:image/webp;base64,UklGRh4AAABXRUJQ'
        );
        expect(resolveAssetUrl('https://cdn.example.com/models/head.glb', '/chromalab/')).toBe(
            'https://cdn.example.com/models/head.glb'
        );
        expect(resolveAssetUrl('http://cdn.example.com/models/head.glb', '/chromalab/')).toBe(
            'http://cdn.example.com/models/head.glb'
        );
        expect(resolveAssetUrl('//cdn.example.com/models/head.glb', '/chromalab/')).toBe(
            '//cdn.example.com/models/head.glb'
        );

        expect(MODEL_REGISTRY.length).toBeGreaterThanOrEqual(7);
    });

    it('every getModelRegistry() entry points to an existing .webp thumbnail on disk with <= 35 KB total and 0 .png leftovers', () => {
        const registry = getModelRegistry();
        expect(registry.length).toBe(7);

        const thumbDir = resolve(ROOT_DIR, 'public/thumbnails/models');
        for (const model of registry) {
            expect(model.thumbnail).toMatch(/^\.\/thumbnails\/models\/[^/]+\.webp$/);
            const diskPath = resolve(ROOT_DIR, 'public', model.thumbnail.replace(/^\.\//, ''));
            expect(existsSync(diskPath)).toBe(true);
            expect(statSync(diskPath).size).toBeGreaterThan(0);
        }

        // Localized registry entries also resolve to .webp thumbnails
        for (const lang of ['es', 'en']) {
            for (const model of getModelRegistry(lang)) {
                expect(model.thumbnail).toMatch(/\.webp$/);
            }
        }

        const files = readdirSync(thumbDir);
        const pngFiles = files.filter((f) => f.toLowerCase().endsWith('.png'));
        const webpFiles = files.filter((f) => f.toLowerCase().endsWith('.webp'));
        expect(pngFiles).toHaveLength(0);
        expect(webpFiles).toHaveLength(7);

        const totalBytes = files.reduce((sum, f) => sum + statSync(resolve(thumbDir, f)).size, 0);
        expect(totalBytes).toBeLessThanOrEqual(35 * 1024);
    });

    it('disposeObject3D handles plain tree objects without traverse() without duplicating disposal', () => {
        const geo = new THREE.BoxGeometry(1, 1, 1);
        const mat = new THREE.MeshStandardMaterial();
        const geoSpy = vi.spyOn(geo, 'dispose');
        const matSpy = vi.spyOn(mat, 'dispose');

        const plainTree = {
            children: [
                { geometry: geo, material: mat },
                { geometry: geo, material: [mat] }
            ]
        };
        disposeObject3D(plainTree);
        expect(geoSpy).toHaveBeenCalledTimes(1);
        expect(matSpy).toHaveBeenCalledTimes(1);
    });

    it('disposeMaterial and ModelManager material replacement/boost retain map/normalMap and dispose unretained textures', () => {
        const scene = new THREE.Scene();
        const pendingCallbacks = [];
        const manager = new ModelManager(scene, { autoLoad: false });
        manager.loader = {
            load: vi.fn((url, onLoad, _onProgress, onError) => {
                pendingCallbacks.push({ url, onLoad, onError });
            })
        };

        // 1) !preserveMaterial ('head') retains map & normalMap, disposes original material(s) & unretained textures
        const retainedMap = { dispose: vi.fn() };
        const retainedNormal = { dispose: vi.fn() };
        const unretainedRoughness = { dispose: vi.fn() };
        const unretainedAo = { dispose: vi.fn() };
        const unretainedMetalness = { dispose: vi.fn() };
        const origSingleMat = {
            map: retainedMap,
            normalMap: retainedNormal,
            roughnessMap: unretainedRoughness,
            aoMap: unretainedAo,
            dispose: vi.fn()
        };
        const origArrMat0 = {
            map: retainedMap,
            metalnessMap: unretainedMetalness,
            dispose: vi.fn()
        };
        const origArrMat1 = { dispose: vi.fn() };

        const headGroup = new THREE.Group();
        const meshSingle = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), origSingleMat);
        const meshArray = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [
            origArrMat0,
            origArrMat1
        ]);
        headGroup.add(meshSingle, meshArray);

        manager.loadModel('head');
        pendingCallbacks[0].onLoad({ scene: headGroup });

        expect(meshSingle.castShadow).toBe(true);
        expect(meshSingle.receiveShadow).toBe(true);
        expect(meshSingle.material).toBeInstanceOf(THREE.MeshStandardMaterial);
        expect(meshSingle.material.color.getHex()).toBe(0xd4a574);
        expect(meshSingle.material.roughness).toBe(0.5);
        expect(meshSingle.material.metalness).toBe(0.0);
        expect(meshSingle.material.map).toBe(retainedMap);
        expect(meshSingle.material.normalMap).toBe(retainedNormal);

        expect(retainedMap.dispose).not.toHaveBeenCalled();
        expect(retainedNormal.dispose).not.toHaveBeenCalled();
        expect(unretainedRoughness.dispose).toHaveBeenCalledTimes(1);
        expect(unretainedAo.dispose).toHaveBeenCalledTimes(1);
        expect(unretainedMetalness.dispose).toHaveBeenCalledTimes(1);
        expect(origSingleMat.dispose).toHaveBeenCalledTimes(1);
        expect(origArrMat0.dispose).toHaveBeenCalledTimes(1);
        expect(origArrMat1.dispose).toHaveBeenCalledTimes(1);

        // 2) materialBoost ('nefertiti') boosts single and array materials (skipping null entries)
        const boostSingle = new THREE.MeshStandardMaterial({ color: 0x404040, roughness: 0.8 });
        const boostArr = new THREE.MeshStandardMaterial({ color: 0x202020, roughness: 0.9 });
        const nefGroup = new THREE.Group();
        const nefMesh1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), boostSingle);
        const nefMesh2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [boostArr, null]);
        nefGroup.add(nefMesh1, nefMesh2);

        manager.loadModel('nefertiti');
        pendingCallbacks[1].onLoad({ scene: nefGroup });

        for (const mat of [boostSingle, boostArr]) {
            expect(mat.roughness).toBe(0.25);
            expect(mat.emissive.getHex()).toBe(0x261808);
            expect(mat.emissiveIntensity).toBe(0.6);
        }
        expect(boostSingle.color.r).toBeCloseTo(new THREE.Color(0x404040).r * 1.4, 3);
        expect(boostArr.color.r).toBeCloseTo(new THREE.Color(0x202020).r * 1.4, 3);

        // 3) disposeMaterial & disposeObject3D respect retainTextures and ignoreGeometries
        const keepTex = { dispose: vi.fn() };
        const dropTex = { dispose: vi.fn() };
        const sharedGeo = { dispose: vi.fn() };
        const ownGeo = { dispose: vi.fn() };
        const matA = { map: keepTex, aoMap: dropTex, dispose: vi.fn() };
        const matB = { roughnessMap: dropTex, dispose: vi.fn() };

        disposeObject3D(
            {
                children: [
                    { geometry: sharedGeo, material: matA },
                    { geometry: ownGeo, material: [matB, null] }
                ]
            },
            {
                retainTextures: new Set([keepTex]),
                ignoreGeometries: new Set([sharedGeo])
            }
        );

        expect(keepTex.dispose).not.toHaveBeenCalled();
        expect(dropTex.dispose).toHaveBeenCalledTimes(1);
        expect(sharedGeo.dispose).not.toHaveBeenCalled();
        expect(ownGeo.dispose).toHaveBeenCalledTimes(1);
        expect(matA.dispose).toHaveBeenCalledTimes(1);
        expect(matB.dispose).toHaveBeenCalledTimes(1);

        const directKeep = { dispose: vi.fn() };
        const directDrop = { dispose: vi.fn() };
        const directMat = { map: directKeep, emissiveMap: directDrop, dispose: vi.fn() };
        disposeMaterial(directMat, new Set([directKeep]));
        expect(directKeep.dispose).not.toHaveBeenCalled();
        expect(directDrop.dispose).toHaveBeenCalledTimes(1);
        expect(directMat.dispose).toHaveBeenCalledTimes(1);

        // Dead exports removed from src/model.js
        expect('getModelManager' in modelModule).toBe(false);
        expect('switchModelForLighting' in modelModule).toBe(false);
    });
});

describe('Wave 3 Deep Coverage — Render Controller Zombie-rAF Guard & LightingSystem Drag/Timeout/Reset', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('createStudioRenderController.dispose() clears lightingSystem callbacks and rejects future requestRender/forceRenderSync calls', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const canvas = createMockCanvas();
        const renderer = createMockRenderer(canvas);
        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: false,
            showHelpers: false
        });
        lighting.createLight({
            id: 'k1',
            name: 'Key',
            type: 'key',
            position: { x: 2, y: 3, z: 2 },
            intensity: 2,
            color: '#ffffff'
        });

        const controls = {
            enabled: true,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            update: vi.fn()
        };

        let nextId = 1;
        const rafQueue = new Map();
        const requestFrame = vi.fn((cb) => {
            const id = nextId++;
            rafQueue.set(id, cb);
            return id;
        });
        const cancelFrame = vi.fn((id) => rafQueue.delete(id));

        const controller = createStudioRenderController({
            scene,
            camera,
            renderer,
            controls,
            lightingSystem: lighting,
            canvas,
            win: createMockCanvas(),
            doc: Object.assign(createMockCanvas(), { hidden: false }),
            requestFrame,
            cancelFrame
        });

        expect(typeof lighting.onChange).toBe('function');
        expect(typeof lighting.onLightDragStart).toBe('function');
        expect(typeof lighting.onLightDragEnd).toBe('function');

        controller.dispose();

        // Callbacks owned by render controller are cleared
        expect(lighting.onChange).toBeNull();
        expect(lighting.onLightDragStart).toBeNull();
        expect(lighting.onLightDragEnd).toBeNull();

        // Calling lighting.dispose() (which calls clearLights() -> onChange()) must NOT schedule a zombie rAF
        lighting.dispose();
        expect(requestFrame).not.toHaveBeenCalled();
        expect(rafQueue.size).toBe(0);

        // Subsequent direct calls to requestRender() or forceRenderSync() are no-ops
        controller.requestRender();
        controller.forceRenderSync();
        expect(requestFrame).not.toHaveBeenCalled();
        expect(renderer.render).not.toHaveBeenCalled();
        expect(rafQueue.size).toBe(0);
    });

    it('LightingSystem handles full drag lifecycle, multi-pointer isolation, >5m rejection vs 4.5m->4.0m clamp, hover guards, 10s timeout, and resetLightPosition', () => {
        vi.useFakeTimers();
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 800 / 600, 0.1, 100);
        camera.position.set(0, 6, 8);
        camera.lookAt(0, 1.6, 0);
        camera.updateMatrixWorld();

        const canvas = createMockCanvas();
        const renderer = createMockRenderer(canvas);
        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: true,
            showHelpers: true
        });

        // Dead methods must be removed
        expect(lighting.onMouseUp).toBeUndefined();
        expect(lighting.isDraggingLight).toBeUndefined();
        expect(lighting.updateAmbientIntensity).toBeUndefined();

        const lightConfig = {
            id: 'key-drag',
            name: { es: 'Principal', en: 'Key' },
            type: 'key',
            position: { x: 1, y: 1.6, z: 1 },
            intensity: 2,
            color: '#ffffff'
        };
        const light = lighting.createLight(lightConfig);
        const helperGroup = lighting.helperMap.get('key-drag').group;

        const helpersSpy = vi
            .spyOn(lighting, 'getHelpersUnderMouse')
            .mockReturnValue([{ object: helperGroup.children[0] }]);

        const onStart = vi.fn();
        const onDrag = vi.fn();
        const onEnd = vi.fn();
        const onChange = vi.fn();
        lighting.onLightDragStart = onStart;
        lighting.onLightDrag = onDrag;
        lighting.onLightDragEnd = onEnd;
        lighting.onChange = onChange;

        // onPointerDown guards: non-primary, right-click mouse, !showHelpers
        canvas.dispatch('pointerdown', {
            pointerId: 1,
            isPrimary: false,
            clientX: 400,
            clientY: 300
        });
        expect(lighting.isDragging).toBe(false);

        canvas.dispatch('pointerdown', {
            pointerId: 1,
            pointerType: 'mouse',
            button: 2,
            isPrimary: true,
            clientX: 400,
            clientY: 300
        });
        expect(lighting.isDragging).toBe(false);

        lighting.showHelpers = false;
        canvas.dispatch('pointerdown', {
            pointerId: 1,
            isPrimary: true,
            clientX: 400,
            clientY: 300
        });
        expect(lighting.isDragging).toBe(false);
        lighting.showHelpers = true;

        // Hover cursor: mouse with buttons === 0 toggles 'light-draggable'; touch & buttons > 0 skip
        helpersSpy.mockClear();
        canvas.dispatch('pointermove', {
            pointerType: 'touch',
            buttons: 0,
            clientX: 400,
            clientY: 300
        });
        expect(helpersSpy).not.toHaveBeenCalled();

        canvas.dispatch('pointermove', {
            pointerType: 'mouse',
            buttons: 1,
            clientX: 400,
            clientY: 300
        });
        expect(helpersSpy).not.toHaveBeenCalled();

        canvas.dispatch('pointermove', {
            pointerType: 'mouse',
            buttons: 0,
            clientX: 400,
            clientY: 300
        });
        expect(canvas.classList.add).toHaveBeenCalledWith('light-draggable');

        helpersSpy.mockReturnValueOnce([]);
        canvas.dispatch('pointermove', {
            pointerType: 'mouse',
            buttons: 0,
            clientX: 10,
            clientY: 10
        });
        expect(canvas.classList.remove).toHaveBeenCalledWith('light-draggable');

        // Start drag even if setPointerCapture throws
        canvas.setPointerCapture.mockImplementationOnce(() => {
            throw new Error('synthetic capture fail');
        });
        canvas.dispatch('pointerdown', {
            pointerId: 7,
            pointerType: 'mouse',
            button: 0,
            isPrimary: true,
            clientX: 400,
            clientY: 300,
            preventDefault: vi.fn(),
            stopPropagation: vi.fn(),
            stopImmediatePropagation: vi.fn()
        });
        expect(lighting.isDragging).toBe(true);
        expect(onStart).toHaveBeenCalledWith('key-drag');

        // Re-entrant pointerdown while dragging is ignored
        canvas.dispatch('pointerdown', {
            pointerId: 8,
            pointerType: 'mouse',
            button: 0,
            isPrimary: true,
            clientX: 400,
            clientY: 300
        });
        expect(onStart).toHaveBeenCalledTimes(1);

        // Control raycast plane intersection directly for deterministic coordinate tests
        let nextHit = new THREE.Vector3(2.25, 1.6, -1.5);
        vi.spyOn(lighting.raycaster.ray, 'intersectPlane').mockImplementation((_plane, target) => {
            target.copy(nextHit);
            return target;
        });

        // Secondary pointer (pointerId: 8) cannot move or end pointerId: 7's drag
        canvas.dispatch('pointermove', {
            pointerId: 8,
            clientX: 500,
            clientY: 300,
            preventDefault: vi.fn()
        });
        expect(onDrag).not.toHaveBeenCalled();
        canvas.dispatch('pointerup', { pointerId: 8 });
        canvas.dispatch('pointercancel', { pointerId: 8 });
        expect(lighting.isDragging).toBe(true);

        // Primary pointer move inside bounds updates light + config + callbacks
        canvas.dispatch('pointermove', {
            pointerId: 7,
            clientX: 500,
            clientY: 300,
            preventDefault: vi.fn()
        });
        expect(light.position.x).toBeCloseTo(2.25);
        expect(light.position.z).toBeCloseTo(-1.5);
        expect(lightConfig.position.x).toBeCloseTo(2.25);
        expect(lightConfig.position.z).toBeCloseTo(-1.5);
        expect(onDrag).toHaveBeenCalledWith('key-drag', { x: 2.25, y: 1.6, z: -1.5 });
        expect(onChange).toHaveBeenCalledTimes(1);

        // >5m distance rejection & non-finite rejection
        onDrag.mockClear();
        onChange.mockClear();
        nextHit.set(6.0, 1.6, 0);
        canvas.dispatch('pointermove', {
            pointerId: 7,
            clientX: 700,
            clientY: 300,
            preventDefault: vi.fn()
        });
        expect(light.position.x).toBeCloseTo(2.25);
        expect(onDrag).not.toHaveBeenCalled();
        expect(onChange).not.toHaveBeenCalled();

        nextHit.set(Number.NaN, 1.6, 0);
        canvas.dispatch('pointermove', {
            pointerId: 7,
            clientX: 700,
            clientY: 300,
            preventDefault: vi.fn()
        });
        expect(onDrag).not.toHaveBeenCalled();

        // Clamp band: distance 4.5m <= 5m -> clamped to 4.0m
        nextHit.set(4.5, 1.6, -0.5);
        canvas.dispatch('pointermove', {
            pointerId: 7,
            clientX: 600,
            clientY: 300,
            preventDefault: vi.fn()
        });
        expect(light.position.x).toBe(4);
        expect(light.position.z).toBeCloseTo(-0.5);
        expect(lightConfig.position.x).toBe(4);
        expect(onDrag).toHaveBeenCalledWith('key-drag', { x: 4, y: 1.6, z: -0.5 });

        // Primary pointerup ends drag cleanly
        canvas.dispatch('pointerup', { pointerId: 7 });
        expect(lighting.isDragging).toBe(false);
        expect(onEnd).toHaveBeenCalledWith('key-drag');

        // resetLightPosition restores originalPosition into light + config and fires callbacks
        onDrag.mockClear();
        onChange.mockClear();
        lighting.resetLightPosition('key-drag');
        expect(light.position.x).toBe(1);
        expect(light.position.y).toBe(1.6);
        expect(light.position.z).toBe(1);
        expect(lightConfig.position).toEqual({ x: 1, y: 1.6, z: 1 });
        expect(onDrag).toHaveBeenCalledWith('key-drag', { x: 1, y: 1.6, z: 1 });
        expect(onChange).toHaveBeenCalledTimes(1);

        // Unknown ID no-ops
        onDrag.mockClear();
        lighting.resetLightPosition('nonexistent');
        expect(onDrag).not.toHaveBeenCalled();

        // 10s DRAG_TIMEOUT_MS auto-recovery + hasPointerCapture === false skips releasePointerCapture
        canvas.capturedPointers.clear();
        canvas.releasePointerCapture.mockClear();
        onEnd.mockClear();
        canvas.hasPointerCapture.mockReturnValue(false);
        canvas.dispatch('pointerdown', {
            pointerId: 12,
            pointerType: 'mouse',
            button: 0,
            isPrimary: true,
            clientX: 400,
            clientY: 300,
            preventDefault: vi.fn(),
            stopPropagation: vi.fn(),
            stopImmediatePropagation: vi.fn()
        });
        expect(lighting.isDragging).toBe(true);
        vi.advanceTimersByTime(10000);
        expect(lighting.isDragging).toBe(false);
        expect(onEnd).toHaveBeenCalledWith('key-drag');
        expect(canvas.releasePointerCapture).not.toHaveBeenCalled();

        // duplicateLight normalizes bilingual labels cleanly
        const dup = lighting.duplicateLight('key-drag');
        expect(dup.name).toEqual({ es: 'Principal Copia', en: 'Key Copy' });

        lighting.dispose();
    });
});

describe('Wave 4 W4-02 — LightingCore Split, Zero-Alloc Hover Raycast, Studio On-Demand Shadows, Lazy PWA & ModelManager Fixes', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('splits LightingCore without drag, helpers, sandbox, sharedGeometries, or RectAreaLight and extends it in LightingSystem', () => {
        const coreSrc = readFileSync(resolve(ROOT_DIR, 'src/lighting-core.js'), 'utf8');
        expect(coreSrc).not.toMatch(/\bsetupDragControls\b/);
        expect(coreSrc).not.toMatch(/\bcreateLightHelper\b/);
        expect(coreSrc).not.toMatch(/\bduplicateLight\b/);
        expect(coreSrc).not.toMatch(/\baddFreeLight\b/);
        expect(coreSrc).not.toMatch(/\bsharedGeometries\b/);
        expect(coreSrc).not.toMatch(/\bRectAreaLight\b/);
        expect(coreSrc).not.toMatch(/\bRaycaster\b/);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const renderer = createMockRenderer();

        const core = new LightingCore(scene, camera, renderer, { shadowSize: 1024 });
        expect(core.enableDrag).toBe(false);
        expect(core.showHelpers).toBe(false);
        expect(core.helpers).toEqual([]);
        expect(core.shadowSize).toBe(1024);

        const onChange = vi.fn();
        core.onChange = onChange;

        core.loadPreset({
            id: 'core-test',
            lights: [
                {
                    id: 'k1',
                    name: 'Key',
                    type: 'key',
                    position: { x: 2, y: 3, z: 2 },
                    intensity: 2,
                    color: '#ffaa88'
                },
                {
                    id: 'f1',
                    name: 'Fill',
                    type: 'fill',
                    position: { x: -2, y: 2, z: 2 },
                    intensity: 1,
                    color: '#88aaff'
                }
            ]
        });

        expect(core.getLights()).toHaveLength(2);
        expect(core.getLight('k1')).toBeInstanceOf(THREE.SpotLight);
        expect(core.getLight('f1')).toBeInstanceOf(THREE.PointLight);

        core.updateLightIntensity('k1', 3.5);
        expect(core.getLight('k1').intensity).toBe(3.5);
        core.updateLightColor('k1', '#00ff00');
        expect(core.getLight('k1').color.getHexString()).toBe('00ff00');
        core.updateLightPosition('k1', 'x', -1.5);
        expect(core.getLight('k1').position.x).toBe(-1.5);
        core.toggleLight('f1', false);
        expect(core.getLight('f1').visible).toBe(false);

        core.transitionToPreset(
            {
                id: 'core-test-2',
                lights: [
                    {
                        id: 'k1',
                        name: 'Key',
                        type: 'key',
                        position: { x: 0, y: 3, z: 2 },
                        intensity: 1,
                        color: '#ffffff'
                    }
                ]
            },
            200
        );
        expect(core.isTransitioning).toBe(true);
        core.updateTransition(0.25);
        expect(core.isTransitioning).toBe(false);
        expect(core.getLights()).toHaveLength(1);

        core.dispose();
        expect(core.getLights()).toHaveLength(0);

        const full = new LightingSystem(scene, camera, renderer, {
            enableDrag: false,
            showHelpers: false
        });
        expect(full).toBeInstanceOf(LightingCore);
        full.dispose();
    });

    it('optimizes hover raycast: hitbox-only non-recursive raycast, cached rect, transition-only classList toggle & shared immutable materials', () => {
        const lightingSrc = readFileSync(resolve(ROOT_DIR, 'src/lighting.js'), 'utf8');
        expect(lightingSrc).not.toMatch(/\.flatMap\(/);
        expect(lightingSrc).not.toMatch(/setFromNormalAndCoplanarPoint\(\s*new Vector3/);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 800 / 600, 0.1, 100);
        camera.position.set(0, 2, 6);
        camera.lookAt(0, 1.6, 0);
        camera.updateMatrixWorld();

        const canvas = createMockCanvas();
        const rectSpy = vi.fn(() => ({ left: 0, top: 0, width: 800, height: 600 }));
        canvas.getBoundingClientRect = rectSpy;
        const renderer = createMockRenderer(canvas);

        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: true,
            showHelpers: true
        });

        lighting.loadPreset({
            id: 'triadic',
            lights: [
                {
                    id: 'l1',
                    name: 'L1',
                    type: 'key',
                    position: { x: 2, y: 3, z: 2 },
                    intensity: 2,
                    color: '#ff0000'
                },
                {
                    id: 'l2',
                    name: 'L2',
                    type: 'fill',
                    position: { x: -2, y: 2, z: 2 },
                    intensity: 1,
                    color: '#00ff00'
                },
                {
                    id: 'l3',
                    name: 'L3',
                    type: 'rim',
                    position: { x: 0, y: 3, z: -2 },
                    intensity: 1.5,
                    color: '#0000ff'
                }
            ]
        });

        // Shared immutable hitboxMat and arrowMat across helpers, protected from disposeNode
        const h1 = lighting.helperMap.get('l1').group;
        const h2 = lighting.helperMap.get('l2').group;
        const hitbox1 = h1.children[1];
        const hitbox2 = h2.children[1];
        expect(hitbox1.material).toBe(hitbox2.material);

        const arrowMat1 = h1.userData.arrows.children[0].material;
        const arrowMat2 = h2.userData.arrows.children[0].material;
        expect(arrowMat1).toBe(arrowMat2);

        const hitboxMatDispose = vi.spyOn(hitbox1.material, 'dispose');
        const arrowMatDispose = vi.spyOn(arrowMat1, 'dispose');

        // Hitbox-only non-recursive raycasting into reusable results buffer
        const intersectSpy = vi.spyOn(lighting.raycaster, 'intersectObjects');
        const firstResults = lighting.getHelpersUnderMouse();
        expect(intersectSpy).toHaveBeenCalledTimes(1);
        const [targets, recursive, targetBuf] = intersectSpy.mock.calls[0];
        expect(recursive).toBe(false);
        expect(targets).toHaveLength(3);
        expect(targetBuf).toBe(firstResults);

        // Hiding a light excludes its hitbox from raycasting
        lighting.toggleLight('l2', false);
        const secondResults = lighting.getHelpersUnderMouse();
        expect(secondResults).toBe(firstResults);
        expect(intersectSpy.mock.calls[1][0]).toHaveLength(2);
        lighting.toggleLight('l2', true);

        // Cached canvas rect across repeated pointermoves, invalidated on pointerenter
        rectSpy.mockClear();
        const hitHelper = [{ object: hitbox1 }];
        const helpersSpy = vi.spyOn(lighting, 'getHelpersUnderMouse').mockReturnValue(hitHelper);
        canvas.classList.add.mockClear();
        canvas.classList.remove.mockClear();

        for (let i = 0; i < 5; i++) {
            canvas.dispatch('pointermove', {
                pointerType: 'mouse',
                buttons: 0,
                clientX: 400 + i,
                clientY: 300
            });
        }
        expect(rectSpy).toHaveBeenCalledTimes(1);
        expect(canvas.classList.add).toHaveBeenCalledTimes(1);
        expect(canvas.classList.remove).not.toHaveBeenCalled();

        // Transition out of hover -> removes class exactly once across repeated moves
        helpersSpy.mockReturnValue([]);
        for (let i = 0; i < 5; i++) {
            canvas.dispatch('pointermove', {
                pointerType: 'mouse',
                buttons: 0,
                clientX: 10 + i,
                clientY: 10
            });
        }
        expect(canvas.classList.remove).toHaveBeenCalledTimes(1);

        // pointerenter invalidates cached rect
        canvas.dispatch('pointerenter', {});
        canvas.dispatch('pointermove', {
            pointerType: 'mouse',
            buttons: 0,
            clientX: 20,
            clientY: 20
        });
        expect(rectSpy).toHaveBeenCalledTimes(2);

        // Removing a light & disposing preserves shared hitbox/arrow materials
        lighting.removeLight('l3');
        expect(hitboxMatDispose).not.toHaveBeenCalled();
        expect(arrowMatDispose).not.toHaveBeenCalled();

        lighting.dispose();
        expect(hitboxMatDispose).not.toHaveBeenCalled();
        expect(arrowMatDispose).not.toHaveBeenCalled();
    });

    it('enables on-demand shadows in Studio render controller and lazy-loads PWA outside embed mode', async () => {
        const mainSrc = readFileSync(resolve(ROOT_DIR, 'main.js'), 'utf8');
        expect(mainSrc).toMatch(/shadowMap\.autoUpdate\s*=\s*false/);
        expect(mainSrc).toMatch(/preserveDrawingBuffer:\s*true/);
        expect(mainSrc).not.toMatch(/^import\s+.*from\s+['"]\.\/src\/pwa\.js['"]/m);
        expect(mainSrc).toMatch(/import\(['"]\.\/src\/pwa\.js['"]\)/);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const canvas = createMockCanvas();
        const renderer = createMockRenderer(canvas);
        renderer.shadowMap.autoUpdate = true;
        renderer.shadowMap.needsUpdate = false;

        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: false,
            showHelpers: false
        });
        lighting.loadPreset({
            id: 'p1',
            lights: [
                {
                    id: 'k1',
                    name: 'Key',
                    type: 'key',
                    position: { x: 2, y: 3, z: 2 },
                    intensity: 2,
                    color: '#ffffff'
                }
            ]
        });

        const controlListeners = new Map();
        const controls = {
            enabled: true,
            addEventListener: vi.fn((type, fn) => {
                if (!controlListeners.has(type)) controlListeners.set(type, new Set());
                controlListeners.get(type).add(fn);
            }),
            removeEventListener: vi.fn((type, fn) => {
                controlListeners.get(type)?.delete(fn);
            }),
            emit(type) {
                for (const fn of controlListeners.get(type) || []) fn();
            },
            update: vi.fn()
        };

        const rafQueue = new Map();
        let nextId = 1;
        const winTarget = Object.assign(createMockCanvas(), {
            innerWidth: 1024,
            innerHeight: 768,
            devicePixelRatio: 1
        });
        const docTarget = Object.assign(createMockCanvas(), { hidden: false });

        const controller = createStudioRenderController({
            scene,
            camera,
            renderer,
            controls,
            lightingSystem: lighting,
            canvas,
            win: winTarget,
            doc: docTarget,
            requestFrame: (cb) => {
                const id = nextId++;
                rafQueue.set(id, cb);
                return id;
            },
            cancelFrame: (id) => rafQueue.delete(id)
        });

        expect(renderer.shadowMap.autoUpdate).toBe(false);
        expect(renderer.shadowMap.needsUpdate).toBe(true);

        // Simulate Three.js clearing needsUpdate after initial shadow pass
        renderer.shadowMap.needsUpdate = false;

        // Pure OrbitControls change renders WITHOUT invalidating shadows
        controls.emit('change');
        expect(rafQueue.size).toBe(1);
        for (const [id, cb] of [...rafQueue.entries()]) {
            rafQueue.delete(id);
            cb(100);
        }
        expect(renderer.render).toHaveBeenCalledTimes(1);
        expect(renderer.shadowMap.needsUpdate).toBe(false);

        // Lighting edit invalidates shadows
        lighting.updateLightIntensity('k1', 4);
        expect(renderer.shadowMap.needsUpdate).toBe(true);
        renderer.shadowMap.needsUpdate = false;

        // Model load event invalidates shadows
        appEvents.emit('modelLoaded', { modelId: 'duck' });
        expect(renderer.shadowMap.needsUpdate).toBe(true);
        renderer.shadowMap.needsUpdate = false;

        // Transition tick invalidates shadows
        lighting.transitionToPreset(
            {
                id: 'p2',
                lights: [
                    {
                        id: 'k1',
                        name: 'Key',
                        type: 'key',
                        position: { x: -2, y: 3, z: 2 },
                        intensity: 1,
                        color: '#ffaa00'
                    }
                ]
            },
            200
        );
        renderer.shadowMap.needsUpdate = false;
        controller.render(150);
        expect(renderer.shadowMap.needsUpdate).toBe(true);
        renderer.shadowMap.needsUpdate = false;

        // Resize invalidates shadows
        controller.applyResize();
        expect(renderer.shadowMap.needsUpdate).toBe(true);

        controller.dispose();
        lighting.dispose();

        // Lazy PWA wiring: skipped in embed mode, loaded in standard mode
        const loadPwaEmbed = vi.fn();
        const embedHandle = wireStudioPwa({
            runtime: { embed: true, language: 'en' },
            loadPwa: loadPwaEmbed
        });
        await embedHandle.promise;
        expect(loadPwaEmbed).not.toHaveBeenCalled();

        const destroyPwa = vi.fn();
        const initPwaMock = vi.fn(() => ({ destroy: destroyPwa }));
        const loadPwaStd = vi.fn(async () => ({ initPwa: initPwaMock }));
        const stdHandle = wireStudioPwa({
            runtime: { embed: false, language: 'en' },
            loadPwa: loadPwaStd
        });
        await stdHandle.promise;
        expect(loadPwaStd).toHaveBeenCalledTimes(1);
        expect(initPwaMock).toHaveBeenCalledWith(expect.objectContaining({ embed: false }));
        stdHandle.dispose();
        expect(destroyPwa).toHaveBeenCalledTimes(1);
    });

    it('fixes ORM double-dispose in disposeMaterial, shared-material replacement/boost compounding, and adds ModelManager.dispose()', () => {
        // 1) Packed ORM texture (roughnessMap === metalnessMap === aoMap) disposes strictly once
        const ormTex = { dispose: vi.fn() };
        const ormMat = {
            roughnessMap: ormTex,
            metalnessMap: ormTex,
            aoMap: ormTex,
            dispose: vi.fn()
        };
        disposeMaterial([ormMat, ormMat]);
        expect(ormTex.dispose).toHaveBeenCalledTimes(1);
        expect(ormMat.dispose).toHaveBeenCalledTimes(1);

        // 2) Shared material under !preserveMaterial ('head') disposes once and shares replacement
        const scene = new THREE.Scene();
        const pending = [];
        const manager = new ModelManager(scene, { autoLoad: false });
        manager.loader = {
            load: vi.fn((url, onLoad, _onProgress, onError) => {
                pending.push({ url, onLoad, onError });
            })
        };

        const sharedMap = { dispose: vi.fn() };
        const sharedOrm = { dispose: vi.fn() };
        const sharedOrigMat = {
            map: sharedMap,
            roughnessMap: sharedOrm,
            metalnessMap: sharedOrm,
            dispose: vi.fn()
        };
        const headGroup = new THREE.Group();
        const m1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedOrigMat);
        const m2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedOrigMat);
        headGroup.add(m1, m2);

        const modelLoadedSpy = vi.fn();
        appEvents.on('modelLoaded', modelLoadedSpy);

        manager.loadModel('head');
        pending[0].onLoad({ scene: headGroup });

        expect(sharedOrigMat.dispose).toHaveBeenCalledTimes(1);
        expect(sharedOrm.dispose).toHaveBeenCalledTimes(1);
        expect(sharedMap.dispose).not.toHaveBeenCalled();
        expect(m1.material).toBe(m2.material);
        expect(modelLoadedSpy).toHaveBeenCalledWith({ modelId: 'head' });

        // 3) Shared material under materialBoost ('nefertiti') multiplies color once (1.4x, NOT 1.4^2)
        const baseColor = new THREE.Color(0x404040);
        const sharedBoostMat = new THREE.MeshStandardMaterial({
            color: baseColor.clone(),
            roughness: 0.8
        });
        const nefGroup = new THREE.Group();
        const n1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedBoostMat);
        const n2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedBoostMat);
        nefGroup.add(n1, n2);

        manager.loadModel('nefertiti');
        pending[1].onLoad({ scene: nefGroup });
        expect(sharedBoostMat.color.r).toBeCloseTo(baseColor.r * 1.4, 4);

        // 4) ModelManager.dispose() cleans up baseDisk, bustCylinder, currentHead, and removes modelGroup from scene
        const baseGeoSpy = vi.spyOn(manager.baseDisk.geometry, 'dispose');
        const bustGeoSpy = vi.spyOn(manager.bustCylinder.geometry, 'dispose');
        const nefGeoSpy = vi.spyOn(n1.geometry, 'dispose');

        manager.dispose();
        expect(baseGeoSpy).toHaveBeenCalledTimes(1);
        expect(bustGeoSpy).toHaveBeenCalledTimes(1);
        expect(nefGeoSpy).toHaveBeenCalledTimes(1);
        expect(manager.currentHead).toBeNull();
        expect(manager.baseDisk).toBeNull();
        expect(manager.bustCylinder).toBeNull();
        expect(scene.children).not.toContain(manager.modelGroup);

        appEvents.off('modelLoaded', modelLoadedSpy);

        // 5) createPortraitModel cleans up previous singleton before creating a new one
        const singletonScene = new THREE.Scene();
        const firstGroup = createPortraitModel(singletonScene, { autoLoad: false });
        expect(singletonScene.children).toContain(firstGroup);
        const secondGroup = createPortraitModel(singletonScene, { autoLoad: false });
        expect(singletonScene.children).not.toContain(firstGroup);
        expect(singletonScene.children).toContain(secondGroup);
    });

    it('caches raw GLB ArrayBuffers (bounded LRU), supports preloadModel, and still disposes outgoing GPU meshes on switch', async () => {
        const scene = new THREE.Scene();
        const fetchedUrls = [];
        const mockFetch = vi.fn(async (url) => {
            fetchedUrls.push(url);
            const buf = new Uint8Array([1, 2, 3, 4]).buffer;
            return {
                ok: true,
                status: 200,
                arrayBuffer: async () => buf
            };
        });

        const manager = new ModelManager(scene, {
            autoLoad: false,
            fetch: mockFetch,
            maxCacheEntries: 2
        });

        const createdGroups = [];
        manager.loader = {
            load: vi.fn(),
            parse: vi.fn((buffer, _path, onLoad) => {
                expect(buffer).toBeInstanceOf(ArrayBuffer);
                const grp = new THREE.Group();
                const mesh = new THREE.Mesh(
                    new THREE.BoxGeometry(1, 1, 1),
                    new THREE.MeshStandardMaterial()
                );
                grp.add(mesh);
                createdGroups.push({ grp, mesh });
                onLoad({ scene: grp });
            })
        };

        // Load 'head' -> 1 fetch, 1 parse
        manager.loadModel('head');
        await vi.waitFor(() => expect(manager.currentModelId).toBe('head'));
        expect(mockFetch).toHaveBeenCalledTimes(1);
        expect(manager.loader.parse).toHaveBeenCalledTimes(1);
        expect(manager.loader.load).not.toHaveBeenCalled();

        const headDisposeSpy = vi.spyOn(createdGroups[0].mesh.geometry, 'dispose');

        // Preload 'duck' -> fetches into cache before loadModel('duck')
        await manager.preloadModel('duck');
        expect(mockFetch).toHaveBeenCalledTimes(2);

        // Switch to 'duck' -> 0 extra fetches, disposes outgoing 'head' GPU geometry
        manager.loadModel('duck');
        await vi.waitFor(() => expect(manager.currentModelId).toBe('duck'));
        expect(mockFetch).toHaveBeenCalledTimes(2);
        expect(headDisposeSpy).toHaveBeenCalledTimes(1);

        const duckDisposeSpy = vi.spyOn(createdGroups[1].mesh.geometry, 'dispose');

        // Switch back to 'head' -> 0 extra fetches (still cached!), disposes outgoing 'duck' GPU geometry
        manager.loadModel('head');
        await vi.waitFor(() => expect(manager.currentModelId).toBe('head'));
        expect(mockFetch).toHaveBeenCalledTimes(2);
        expect(duckDisposeSpy).toHaveBeenCalledTimes(1);

        // Bounded LRU eviction (maxCacheEntries = 2): loading 'croissant' evicts 'duck' (LRU), keeping 'head' & 'croissant'
        manager.loadModel('croissant');
        await vi.waitFor(() => expect(manager.currentModelId).toBe('croissant'));
        expect(mockFetch).toHaveBeenCalledTimes(3);
        expect(manager._bufferCache.size).toBe(2);
        expect(manager._bufferCache.has('head')).toBe(true);
        expect(manager._bufferCache.has('croissant')).toBe(true);
        expect(manager._bufferCache.has('duck')).toBe(false);

        manager.dispose();
        expect(manager._bufferCache.size).toBe(0);
    });
});

describe('Phase 2 Hardening — RectAreaLight Aiming, Transition Hygiene, Render dt & Environment', () => {
    it('aims RectAreaLight toward target on create, updateLightPosition, resetLightPosition, and updateTransition', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const renderer = { domElement: createMockCanvas() };
        const lighting = new LightingSystem(scene, camera, renderer, {
            enableDrag: false,
            showHelpers: false
        });

        const cfg = lighting.addFreeLight('rect');
        const rectLight = lighting.getLight(cfg.id);
        expect(rectLight.isRectAreaLight).toBe(true);

        const getForwardDir = (obj) => {
            obj.updateMatrixWorld();
            return new THREE.Vector3(0, 0, -1).applyQuaternion(obj.quaternion).normalize();
        };
        const expectedDirTo = (pos) =>
            new THREE.Vector3(
                lighting.target.x - pos.x,
                lighting.target.y - pos.y,
                lighting.target.z - pos.z
            ).normalize();

        // Oriented toward target on creation
        expect(getForwardDir(rectLight).dot(expectedDirTo(rectLight.position))).toBeGreaterThan(
            0.99
        );

        // Re-orients when dragged/moved to the rear (-Z)
        lighting.updateLightPosition(cfg.id, 'x', -2.5);
        lighting.updateLightPosition(cfg.id, 'z', -2.5);
        expect(getForwardDir(rectLight).dot(expectedDirTo(rectLight.position))).toBeGreaterThan(
            0.99
        );

        // Re-orients on resetLightPosition
        lighting.resetLightPosition(cfg.id);
        expect(getForwardDir(rectLight).dot(expectedDirTo(rectLight.position))).toBeGreaterThan(
            0.99
        );

        // Re-orients during transitionToPreset / updateTransition
        lighting.transitionToPreset(
            {
                id: 'rect-move',
                lights: [{ ...cfg, position: { x: 3, y: 2.5, z: -2 } }]
            },
            200
        );
        lighting.updateTransition(0.1);
        expect(getForwardDir(rectLight).dot(expectedDirTo(rectLight.position))).toBeGreaterThan(
            0.99
        );
        lighting.dispose();
    });

    it('keeps fading-out lights visible during transitionToPreset until rawT>=1, syncs reused type/angle/castShadow, and cancels per-light transition on manual edit', () => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const core = new LightingCore(scene, camera, null, { maxShadowLights: 2 });

        core.loadPreset({
            id: 'start',
            lights: [
                {
                    id: 'k1',
                    type: 'key',
                    color: '#ffffff',
                    intensity: 3,
                    coneAngle: 15,
                    castShadow: false,
                    position: { x: 2, y: 3, z: 2 }
                },
                {
                    id: 'b1',
                    type: 'back',
                    color: '#ffaa44',
                    intensity: 2,
                    position: { x: 0, y: 3, z: -2 }
                }
            ]
        });

        // 1) Fade-out contract (Apartment 4A setRigEnabled(false)): stays visible until completion
        core.transitionToPreset(
            {
                id: 'fade-out',
                lights: [
                    {
                        id: 'k1',
                        type: 'key',
                        color: '#ffffff',
                        intensity: 0,
                        enabled: false,
                        position: { x: 2, y: 3, z: 2 }
                    },
                    {
                        id: 'b1',
                        type: 'rim',
                        color: '#ffaa44',
                        intensity: 0,
                        enabled: false,
                        position: { x: 0, y: 3, z: -2 }
                    }
                ]
            },
            400
        );

        const k1 = core.getLight('k1');
        const b1 = core.getLight('b1');
        expect(k1.visible).toBe(true);
        expect(b1.visible).toBe(true);
        // Reused 'back' matched to 'rim' must sync userData.type -> 'rim'
        expect(b1.userData.type).toBe('rim');
        // Reused 'key' must reset angle back to default 45° and enable castShadow within budget
        expect(k1.angle).toBeCloseTo((45 * Math.PI) / 180, 4);
        expect(k1.castShadow).toBe(true);

        // Mid-transition: still visible and intensity > 0
        core.updateTransition(0.2);
        expect(k1.visible).toBe(true);
        expect(k1.intensity).toBeGreaterThan(0);

        // End of transition (rawT >= 1): hidden cleanly
        core.updateTransition(0.25);
        expect(k1.visible).toBe(false);
        expect(b1.visible).toBe(false);
        expect(core.isTransitioning).toBe(false);

        // 2) Manual light edit during transition cancels transition for that light (no overwrite!)
        core.transitionToPreset(
            {
                id: 'back-on',
                lights: [
                    {
                        id: 'k1',
                        type: 'key',
                        color: '#ff0000',
                        intensity: 4,
                        enabled: true,
                        position: { x: 2, y: 3, z: 2 }
                    }
                ]
            },
            400
        );
        core.updateLightColor('k1', '#00ff88');
        core.updateLightIntensity('k1', 1.25);
        core.updateTransition(0.5);
        expect(k1.intensity).toBeCloseTo(1.25, 4);
        expect(`#${k1.color.getHexString()}`).toBe('#00ff88');

        // 3) updateLightConeAngle & updateLightSize update config and trigger onChange() (shadow invalidation)
        const onChangeSpy = vi.fn();
        core.onChange = onChangeSpy;
        core.updateLightConeAngle('k1', 25);
        expect(k1.angle).toBeCloseTo((25 * Math.PI) / 180, 4);
        expect(k1.userData.config.coneAngle).toBe(25);
        expect(onChangeSpy).toHaveBeenCalledTimes(1);

        core.dispose();
    });

    it('preserves full frame dt across self-rescheduling transitions in createStudioRenderController', () => {
        let now = 1000;
        const queued = [];
        const updateTransition = vi.fn(() => {
            // Simulate 12ms render time inside frame
            now += 12;
        });
        const lightingSystem = {
            isTransitioning: true,
            updateTransition,
            updateHelpers: vi.fn()
        };
        const controls = {
            update: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn()
        };
        const renderer = {
            render: vi.fn(),
            shadowMap: { autoUpdate: true, needsUpdate: false }
        };

        const ctrl = createStudioRenderController({
            scene: {},
            camera: {},
            renderer,
            controls,
            lightingSystem,
            requestFrame: (cb) => {
                queued.push(cb);
                return queued.length;
            },
            cancelFrame: vi.fn(),
            nowFn: () => now
        });

        ctrl.requestRender(); // seeds lastFrameTime = 1000 from idle
        const cb1 = queued.shift();
        // Frame 1 fires at vsync t = 1016.67 (dt = 16.67ms); render takes 12ms so wall clock reaches 1028.67
        cb1(1016.67);
        expect(updateTransition).toHaveBeenLastCalledWith(expect.closeTo(0.01667, 4));

        // Frame 2 fires at next vsync t = 1033.34 — dt must be 16.67ms (1033.34 - 1016.67), NOT 4.67ms!
        const cb2 = queued.shift();
        cb2(1033.34);
        expect(updateTransition).toHaveBeenLastCalledWith(expect.closeTo(0.01667, 4));

        ctrl.dispose();
    });

    it('boots with darkroom #080810 environment, supports disposeEnvironment, clamps duplicateLight, and wires saveState/applyResize in main.js', () => {
        const scene = new THREE.Scene();
        const env = createEnvironment(scene);
        expect(`#${env.backdrop.material.color.getHexString()}`).toBe('#080810');
        expect(`#${env.ground.material.color.getHexString()}`).toBe('#080810');

        const bgDispose = vi.spyOn(env.backdrop.geometry, 'dispose');
        const groundDispose = vi.spyOn(env.ground.geometry, 'dispose');
        disposeEnvironment(scene, env);
        expect(bgDispose).toHaveBeenCalledTimes(1);
        expect(groundDispose).toHaveBeenCalledTimes(1);

        // duplicateLight clamps position within [-5, 5]
        const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100);
        const lighting = new LightingSystem(
            scene,
            camera,
            { domElement: createMockCanvas() },
            {
                enableDrag: false,
                showHelpers: false
            }
        );
        lighting.createLight({
            id: 'edge',
            name: 'Edge',
            type: 'fill',
            color: '#ffffff',
            intensity: 1,
            position: { x: 4.9, y: 2, z: 4.8 }
        });
        const dup = lighting.duplicateLight('edge');
        expect(dup.position.x).toBe(5);
        expect(dup.position.z).toBe(5);
        lighting.dispose();

        // main.js saves OrbitControls target0 and runs applyResize + setBackdropColor on boot
        const mainSrc = readFileSync(resolve(ROOT_DIR, 'main.js'), 'utf8');
        expect(mainSrc).toContain('controls.saveState()');
        expect(mainSrc).toContain('renderController.applyResize()');
        expect(mainSrc).toContain('setBackdropColor(scene, environment, ui.activeBackgroundColor)');
    });
});
