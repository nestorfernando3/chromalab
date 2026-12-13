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
import { createPortraitModel, createEnvironment } from './src/model.js';
import { LightingSystem } from './src/lighting.js';
import { UI } from './src/ui.js';
import { appEvents } from './src/utils/events.js';
import { parseRuntimeConfig } from './src/runtime.js';
import { initPwa } from './src/pwa.js';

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
    let lastFrameTime = nowFn();
    let isContextLost = false;
    let isHidden = Boolean(doc?.hidden);
    let needsRenderOnResume = false;
    let resizeTimeout = null;
    let disposed = false;

    function requestRenderIfNotRequested() {
        if (disposed) return;
        if (isContextLost || isHidden) {
            needsRenderOnResume = true;
            return;
        }
        if (!renderRequested) {
            renderRequested = true;
            lastFrameTime = nowFn();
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

        if (lightingSystem.isTransitioning) {
            lightingSystem.updateTransition(dt);
        }

        controls.update();
        lightingSystem.updateHelpers();
        renderer.render(scene, camera);

        if (lightingSystem.isTransitioning) {
            requestRenderIfNotRequested();
        }
    }

    function forceRenderSync() {
        if (disposed || isContextLost) return;
        if (lightingSystem.isTransitioning) {
            lightingSystem.updateTransition(0.5);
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
        if (renderer.shadowMap) {
            renderer.shadowMap.needsUpdate = true;
        }
        needsRenderOnResume = false;
        requestRenderIfNotRequested();
    }

    const handleResetControls = () => {
        controls.reset?.();
        requestRenderIfNotRequested();
    };

    events.on('requestRender', requestRenderIfNotRequested);
    events.on('forceRenderSync', forceRenderSync);
    events.on('resetControls', handleResetControls);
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
    lightingSystem.onChange = requestRenderIfNotRequested;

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
        if (lightingSystem.onChange === requestRenderIfNotRequested) {
            lightingSystem.onChange = null;
        }
        events.off('requestRender', requestRenderIfNotRequested);
        events.off('forceRenderSync', forceRenderSync);
        events.off('resetControls', handleResetControls);
        controls.removeEventListener?.('change', requestRenderIfNotRequested);
        win?.removeEventListener?.('resize', handleResize);
        doc?.removeEventListener?.('visibilitychange', handleVisibilityChange);
        canvas?.removeEventListener?.('webglcontextlost', handleContextLost);
        canvas?.removeEventListener?.('webglcontextrestored', handleContextRestored);
    }

    return {
        render,
        requestRender: requestRenderIfNotRequested,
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
    const camera = new PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(2.5, 2.2, 5.5);
    camera.lookAt(0, 1.65, 0);

    // Renderer
    const renderer = new WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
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

    lightingSystem.onLightDrag = (lightName, position) => {
        ui.onLightDragged(lightName, position);
        renderController.requestRender();
    };

    const pwa = initPwa({
        lang: runtimeConfig.language,
        embed: runtimeConfig.embed
    });

    renderController.requestRender();

    if (import.meta.env?.DEV) {
        window.scene = scene;
        window.camera = camera;
        window.lightingSystem = lightingSystem;
        window.renderer = renderer;
        window.ui = ui;
        window.pwa = pwa;
    }
}

initStudioApp();
