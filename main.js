import {
    Scene,
    Color,
    FogExp2,
    PerspectiveCamera,
    WebGLRenderer,
    PCFSoftShadowMap,
    ACESFilmicToneMapping,
    SRGBColorSpace
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createPortraitModel, createEnvironment, setBackdropColor } from './src/model.js';
import { LightingSystem } from './src/lighting.js';
import { UI } from './src/ui.js';
import { appEvents } from './src/utils/events.js';
import { parseRuntimeConfig } from './src/runtime.js';

export function wireStudioPwa({ runtime = {}, loadPwa = () => import('./src/pwa.js') } = {}) {
    if (runtime?.embed) {
        return {
            promise: Promise.resolve(null),
            getController: () => null,
            dispose() {}
        };
    }

    let controller = null;
    let disposed = false;

    const promise = Promise.resolve()
        .then(() => (disposed ? null : loadPwa()))
        .then((mod) => {
            if (disposed || typeof mod?.initPwa !== 'function') return null;
            const pwa = mod.initPwa({
                lang:
                    (typeof document !== 'undefined' && document.documentElement?.lang) ||
                    runtime?.language ||
                    'es',
                embed: false
            });
            if (disposed) {
                pwa?.destroy?.();
                return null;
            }
            controller = pwa;
            return controller;
        })
        .catch(() => null);

    return {
        promise,
        getController: () => controller,
        dispose() {
            if (disposed) return;
            disposed = true;
            if (controller) {
                controller.destroy?.();
                controller = null;
            }
        }
    };
}

export function createStudioRenderController({
    scene,
    camera,
    renderer,
    controls,
    lightingSystem,
    canvas = renderer?.domElement || null,
    win = typeof window !== 'undefined' ? window : null,
    doc = typeof document !== 'undefined' ? document : null,
    events = appEvents,
    requestFrame = (cb) => requestAnimationFrame(cb),
    cancelFrame = (id) => cancelAnimationFrame(id),
    nowFn = () => performance.now()
}) {
    let renderRequested = false;
    let rafId = null;
    let isRendering = false;
    let lastFrameTime = nowFn();
    let isContextLost = false;
    let isHidden = Boolean(doc?.hidden);
    let needsRenderOnResume = false;
    let resizeTimeout = null;
    let disposed = false;

    function invalidateShadows() {
        if (renderer?.shadowMap) {
            renderer.shadowMap.needsUpdate = true;
        }
    }

    if (renderer?.shadowMap) {
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = true;
    }

    function requestRenderIfNotRequested() {
        if (disposed) return;
        if (isContextLost || isHidden) {
            needsRenderOnResume = true;
            return;
        }
        if (!renderRequested) {
            renderRequested = true;
            // Only reset lastFrameTime when waking from idle; never overwrite it
            // when re-queuing during an active render() frame (avoids subtracting
            // frame render duration from the next transition dt).
            if (!isRendering) {
                lastFrameTime = nowFn();
            }
            rafId = requestFrame(render);
        }
    }

    function render(now = nowFn()) {
        renderRequested = false;
        rafId = null;

        if (disposed) return;
        if (isContextLost || isHidden) {
            needsRenderOnResume = true;
            return;
        }

        const dt = Math.min(Math.max((now - lastFrameTime) / 1000, 0), 0.1);
        lastFrameTime = now;

        isRendering = true;
        try {
            if (lightingSystem.isTransitioning) {
                lightingSystem.updateTransition(dt);
                invalidateShadows();
            }

            controls.update();
            lightingSystem.updateHelpers();
            renderer.render(scene, camera);

            if (lightingSystem.isTransitioning) {
                requestRenderIfNotRequested();
            }
        } finally {
            isRendering = false;
        }
    }

    function forceRenderSync() {
        if (disposed || isContextLost) return;
        if (lightingSystem.isTransitioning) {
            lightingSystem.updateTransition(0.5);
            invalidateShadows();
        }
        lightingSystem.updateHelpers();
        renderer.render(scene, camera);
    }

    function applyResize() {
        if (disposed || !win) return;
        const width = win.innerWidth;
        const height = win.innerHeight || 1;
        const aspect = width / height;
        camera.aspect = aspect;

        if (aspect < 1) {
            camera.fov = 40 + (1 - aspect) * 20;
        } else {
            camera.fov = 40;
        }

        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        invalidateShadows();
        requestRenderIfNotRequested();
    }

    function handleResize() {
        if (disposed) return;
        clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(applyResize, 100);
    }

    function handleVisibilityChange() {
        isHidden = Boolean(doc?.hidden);
        if (isHidden) {
            if (renderRequested && rafId !== null) {
                cancelFrame(rafId);
                rafId = null;
                renderRequested = false;
                needsRenderOnResume = true;
            }
            if (lightingSystem.isDragging) {
                lightingSystem.endDrag?.();
            }
        } else {
            lastFrameTime = nowFn();
            if (needsRenderOnResume || lightingSystem.isTransitioning) {
                needsRenderOnResume = false;
                requestRenderIfNotRequested();
            }
        }
    }

    function handleContextLost(e) {
        e?.preventDefault?.();
        isContextLost = true;
        if (renderRequested && rafId !== null) {
            cancelFrame(rafId);
            rafId = null;
            renderRequested = false;
        }
        needsRenderOnResume = true;
    }

    function handleContextRestored() {
        isContextLost = false;
        lastFrameTime = nowFn();
        invalidateShadows();
        needsRenderOnResume = false;
        requestRenderIfNotRequested();
    }

    const handleResetControls = () => {
        controls.reset?.();
        requestRenderIfNotRequested();
    };

    const handleLightingChange = () => {
        invalidateShadows();
        requestRenderIfNotRequested();
    };

    const handleModelLoaded = () => {
        invalidateShadows();
        requestRenderIfNotRequested();
    };

    events.on('requestRender', requestRenderIfNotRequested);
    events.on('forceRenderSync', forceRenderSync);
    events.on('resetControls', handleResetControls);
    events.on('modelLoaded', handleModelLoaded);
    controls.addEventListener('change', requestRenderIfNotRequested);

    const onLightDragStart = () => {
        controls.enabled = false;
        requestRenderIfNotRequested();
    };

    const onLightDragEnd = () => {
        controls.enabled = true;
        requestRenderIfNotRequested();
    };

    lightingSystem.onLightDragStart = onLightDragStart;
    lightingSystem.onLightDragEnd = onLightDragEnd;
    lightingSystem.onChange = handleLightingChange;

    win?.addEventListener?.('resize', handleResize);
    doc?.addEventListener?.('visibilitychange', handleVisibilityChange);
    canvas?.addEventListener?.('webglcontextlost', handleContextLost);
    canvas?.addEventListener?.('webglcontextrestored', handleContextRestored);

    function dispose() {
        disposed = true;
        clearTimeout(resizeTimeout);
        resizeTimeout = null;
        if (renderRequested && rafId !== null) {
            cancelFrame(rafId);
            rafId = null;
            renderRequested = false;
        }
        if (lightingSystem.onLightDragStart === onLightDragStart) {
            lightingSystem.onLightDragStart = null;
        }
        if (lightingSystem.onLightDragEnd === onLightDragEnd) {
            lightingSystem.onLightDragEnd = null;
        }
        if (lightingSystem.onChange === handleLightingChange) {
            lightingSystem.onChange = null;
        }
        events.off('requestRender', requestRenderIfNotRequested);
        events.off('forceRenderSync', forceRenderSync);
        events.off('resetControls', handleResetControls);
        events.off('modelLoaded', handleModelLoaded);
        controls.removeEventListener?.('change', requestRenderIfNotRequested);
        win?.removeEventListener?.('resize', handleResize);
        doc?.removeEventListener?.('visibilitychange', handleVisibilityChange);
        canvas?.removeEventListener?.('webglcontextlost', handleContextLost);
        canvas?.removeEventListener?.('webglcontextrestored', handleContextRestored);
    }

    return {
        render,
        requestRender: requestRenderIfNotRequested,
        invalidateShadows,
        forceRenderSync,
        applyResize,
        dispose,
        get state() {
            return { renderRequested, isContextLost, isHidden, disposed };
        }
    };
}

function initStudioApp() {
    if (typeof document === 'undefined') return;
    const canvas = document.getElementById('scene-canvas');
    if (!canvas) return;

    const runtimeConfig = parseRuntimeConfig();
    document.documentElement.lang = runtimeConfig.language;
    document.body.classList.toggle('embed-mode', runtimeConfig.embed);

    // Scene
    const scene = new Scene();
    scene.background = new Color(0x080810);
    scene.fog = new FogExp2(0x080810, 0.04);

    // Camera
    const camera = new PerspectiveCamera(
        40,
        window.innerWidth / (window.innerHeight || 1),
        0.1,
        100
    );
    camera.position.set(2.5, 2.2, 5.5);
    camera.lookAt(0, 1.65, 0);

    // Renderer
    const renderer = new WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true
    });
    renderer.setSize(window.innerWidth, window.innerHeight || 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.5;
    renderer.outputColorSpace = SRGBColorSpace;

    // Orbit controls
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.5;
    controls.maxDistance = 8;
    controls.maxPolarAngle = Math.PI / 2 + 0.15;
    controls.minPolarAngle = Math.PI / 5;
    controls.target.set(0, 1.65, 0);
    controls.enablePan = false;
    controls.update();
    controls.saveState();

    // Create model and environment
    createPortraitModel(scene);
    const environment = createEnvironment(scene);

    // Lighting system with drag support
    const lightingSystem = new LightingSystem(scene, camera, renderer);
    lightingSystem.setAmbientLight(environment.ambientLight);

    const renderController = createStudioRenderController({
        scene,
        camera,
        renderer,
        controls,
        lightingSystem,
        canvas
    });

    // UI - pass lighting system for drag, harmony, CVD, and practice export updates
    const ui = new UI(lightingSystem, scene, renderer, environment, runtimeConfig);
    setBackdropColor(scene, environment, ui.activeBackgroundColor);

    lightingSystem.onLightDrag = (lightName, position) => {
        ui.onLightDragged(lightName, position);
        renderController.invalidateShadows();
        renderController.requestRender();
    };

    const pwaHandle = wireStudioPwa({ runtime: runtimeConfig });

    renderController.applyResize();
    renderController.requestRender();

    if (import.meta.env?.DEV) {
        window.scene = scene;
        window.camera = camera;
        window.lightingSystem = lightingSystem;
        window.renderer = renderer;
        window.ui = ui;
        pwaHandle.promise.then((pwa) => {
            if (pwa) window.pwa = pwa;
        });
    }
}

initStudioApp();
