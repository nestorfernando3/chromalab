/**
 * Entry point for Apartment 4A educational walkthrough mode.
 * Integrates practical zone lighting, ChromaLab's 8 studio lessons,
 * interactive 3D wall switches, mobile dual-stick touch controls,
 * gesture bottom sheets, on-demand shadow maps, and smart rendering (0% GPU burn when idle).
 */
import {
    Scene,
    Color,
    FogExp2,
    PerspectiveCamera,
    WebGLRenderer,
    PCFSoftShadowMap,
    ACESFilmicToneMapping,
    SRGBColorSpace,
    Raycaster,
    Vector2
} from 'three';
import { APARTMENT } from './config.js';
import { buildApartment } from './builder.js';
import { createCityscape } from './cityscape.js';
import { WalkController, createKeyboardTracker, clamp } from './walk.js';
import {
    ApartmentLightingController,
    ZONE_IDS,
    createRenderScheduler
} from './apartment-lighting.js';
import { ApartmentUI } from './apartment-ui.js';
import { parseRuntimeConfig } from '../runtime.js';

/**
 * Configures on-demand shadow maps (`autoUpdate = false`) so walking/looking frames
 * skip redundant shadow passes until lighting, viewport, or WebGL context changes.
 */
export function configureOnDemandShadows(renderer) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;

    const invalidateShadows = () => {
        renderer.shadowMap.needsUpdate = true;
    };

    return { invalidateShadows };
}

/**
 * Binds coalesced rAF resize (with DPR refresh), WebGL context loss/restore recovery,
 * and document visibilitychange pause/resume hygiene.
 */
export function bindViewportLifecycle({
    win = typeof window !== 'undefined' ? window : null,
    doc = typeof document !== 'undefined' ? document : null,
    canvas = null,
    camera = null,
    renderer = null,
    scheduler = null,
    controller = null,
    lightingController = null,
    invalidateShadows = null,
    onResizeSettled = null,
    onHidden = null,
    requestFrame = (cb) => requestAnimationFrame(cb),
    cancelFrame = (id) => cancelAnimationFrame(id)
} = {}) {
    let resizeRafId = null;
    let contextLost = false;

    const applyResize = () => {
        resizeRafId = null;
        if (contextLost || !win || !camera || !renderer) return;
        const width = win.innerWidth || 1;
        const height = win.innerHeight || 1;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        invalidateShadows?.();
        onResizeSettled?.();
        scheduler?.requestRender();
    };

    const handleResize = () => {
        if (resizeRafId !== null) return;
        resizeRafId = requestFrame(applyResize);
    };

    const handleContextLost = (event) => {
        event.preventDefault?.();
        contextLost = true;
        if (resizeRafId !== null) {
            cancelFrame(resizeRafId);
            resizeRafId = null;
        }
        controller?.setVirtualInput(0, 0, false);
        lightingController?.pauseTransitions?.();
        onHidden?.();
    };

    const handleContextRestored = () => {
        contextLost = false;
        if (win && renderer) {
            renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, 2));
        }
        lightingController?.resumeTransitions?.();
        invalidateShadows?.();
        onResizeSettled?.();
        scheduler?.requestRender();
    };

    const handleVisibilityChange = () => {
        if (!doc) return;
        if (doc.hidden) {
            controller?.setVirtualInput(0, 0, false);
            lightingController?.pauseTransitions?.();
            onHidden?.();
        } else {
            const hasPending = Boolean(lightingController?.resumeTransitions?.());
            if (hasPending && !contextLost) {
                invalidateShadows?.();
                scheduler?.requestRender();
            }
        }
    };

    win?.addEventListener('resize', handleResize);
    canvas?.addEventListener('webglcontextlost', handleContextLost);
    canvas?.addEventListener('webglcontextrestored', handleContextRestored);
    doc?.addEventListener('visibilitychange', handleVisibilityChange);

    return {
        isContextLost: () => contextLost,
        dispose() {
            if (resizeRafId !== null) {
                cancelFrame(resizeRafId);
                resizeRafId = null;
            }
            win?.removeEventListener('resize', handleResize);
            canvas?.removeEventListener('webglcontextlost', handleContextLost);
            canvas?.removeEventListener('webglcontextrestored', handleContextRestored);
            doc?.removeEventListener('visibilitychange', handleVisibilityChange);
        }
    };
}

/**
 * Binds single-finger touch look and tap-to-toggle wall switch on the 3D canvas
 * with pointer capture/release so sliding off-canvas never leaves touch state stuck.
 */
export function bindCanvasTouchControls({
    canvas,
    controller,
    onLook = null,
    requestRender = null,
    onTap = null
} = {}) {
    let canvasTouchId = null;
    let canvasTouchX = 0;
    let canvasTouchY = 0;
    let canvasTouchStartX = 0;
    let canvasTouchStartY = 0;
    let canvasTouchMoved = false;

    const releaseCaptureSafe = (pointerId) => {
        if (pointerId === null || pointerId === undefined) return;
        try {
            if (
                typeof canvas?.hasPointerCapture !== 'function' ||
                canvas.hasPointerCapture(pointerId)
            ) {
                canvas?.releasePointerCapture?.(pointerId);
            }
        } catch {
            // Ignore if pointer capture was already released
        }
    };

    const onPointerDown = (e) => {
        if (e.pointerType !== 'touch') return;
        if (canvasTouchId !== null) return;
        canvasTouchId = e.pointerId;
        canvasTouchX = e.clientX;
        canvasTouchY = e.clientY;
        canvasTouchStartX = e.clientX;
        canvasTouchStartY = e.clientY;
        canvasTouchMoved = false;
        try {
            canvas?.setPointerCapture?.(e.pointerId);
        } catch {
            // Ignore if pointer cannot be captured
        }
    };

    const onPointerMove = (e) => {
        if (e.pointerId !== canvasTouchId) return;
        const dx = e.clientX - canvasTouchX;
        const dy = e.clientY - canvasTouchY;
        if (Math.hypot(e.clientX - canvasTouchStartX, e.clientY - canvasTouchStartY) > 8) {
            canvasTouchMoved = true;
        }
        canvasTouchX = e.clientX;
        canvasTouchY = e.clientY;
        controller?.setPointerLook(dx * 2.0, dy * 2.0);
        onLook?.();
        requestRender?.();
    };

    const endCanvasTouch = (e) => {
        if (e.pointerId !== canvasTouchId) return;
        const wasTap = e.type === 'pointerup' && !canvasTouchMoved;
        const pointerId = canvasTouchId;
        canvasTouchId = null;
        releaseCaptureSafe(pointerId);
        if (wasTap) {
            onTap?.(e);
        }
    };

    const onLostPointerCapture = (e) => {
        if (e.pointerId === canvasTouchId) {
            canvasTouchId = null;
        }
    };

    canvas?.addEventListener('pointerdown', onPointerDown);
    canvas?.addEventListener('pointermove', onPointerMove);
    canvas?.addEventListener('pointerup', endCanvasTouch);
    canvas?.addEventListener('pointercancel', endCanvasTouch);
    canvas?.addEventListener('lostpointercapture', onLostPointerCapture);

    return {
        getActivePointerId: () => canvasTouchId,
        reset() {
            const pointerId = canvasTouchId;
            canvasTouchId = null;
            releaseCaptureSafe(pointerId);
        },
        dispose() {
            const pointerId = canvasTouchId;
            canvasTouchId = null;
            releaseCaptureSafe(pointerId);
            canvas?.removeEventListener('pointerdown', onPointerDown);
            canvas?.removeEventListener('pointermove', onPointerMove);
            canvas?.removeEventListener('pointerup', endCanvasTouch);
            canvas?.removeEventListener('pointercancel', endCanvasTouch);
            canvas?.removeEventListener('lostpointercapture', onLostPointerCapture);
        }
    };
}

function initApartmentApp() {
    const runtime = parseRuntimeConfig();
    document.documentElement.lang = runtime.language;

    // ── Scene ───────────────────────────────────────────────────────────────
    const canvas = document.getElementById('apartment-canvas');
    const scene = new Scene();
    scene.background = new Color(0x05070f);
    scene.fog = new FogExp2(0x0a0e18, 0.02);

    let scheduler = null;
    const requestTextureRender = () => scheduler?.requestRender();

    const apartment = buildApartment(scene, { onTextureReady: requestTextureRender });
    const cityscape = createCityscape(scene, { onTextureReady: requestTextureRender });

    // ── Camera ──────────────────────────────────────────────────────────────
    const camera = new PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 140);
    camera.rotation.order = 'YXZ';

    // ── Renderer ────────────────────────────────────────────────────────────
    const renderer = new WebGLRenderer({ canvas, antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const { invalidateShadows } = configureOnDemandShadows(renderer);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = SRGBColorSpace;

    // ── Smart On-Demand Render State ────────────────────────────────────────
    let lookDirty = false;
    let settleFrames = 2;
    let firstFrame = true;
    let lastTickTime = performance.now();
    let wasIdle = true;
    let ui = null;
    let lifecycle = null;

    // ── Walk Controller ─────────────────────────────────────────────────────
    const keyboard = createKeyboardTracker(window, {
        onActivity: () => scheduler?.requestRender()
    });

    const controller = new WalkController({
        x: apartment.spawn.x,
        z: apartment.spawn.z,
        yaw: apartment.spawn.yaw,
        radius: APARTMENT.player.radius,
        eyeHeight: APARTMENT.player.eyeHeight,
        walkSpeed: APARTMENT.player.walkSpeed,
        sprintSpeed: APARTMENT.player.sprintSpeed,
        colliders: apartment.colliders,
        keyboard
    });

    function syncCamera() {
        camera.position.set(controller.position.x, controller.eyeHeight, controller.position.z);
        camera.rotation.y = -(controller.yaw + Math.PI / 2);
        camera.rotation.x = controller.pitch;
    }
    syncCamera();

    // ── 3D Wall Switch Raycasting ───────────────────────────────────────────
    const switchRaycaster = new Raycaster();
    const switchNdc = new Vector2(0, 0);
    const switchHitTargets = Object.values(apartment.switches || {})
        .map((sw) => sw?.hitTarget)
        .filter(Boolean);

    let pointerLocked = false;

    function raycastWallSwitch({ ndcX = 0, ndcY = 0, maxDistance = 3.2 } = {}) {
        if (switchHitTargets.length === 0) return null;
        camera.updateMatrixWorld();
        switchNdc.set(ndcX, ndcY);
        switchRaycaster.setFromCamera(switchNdc, camera);
        switchRaycaster.far = maxDistance;
        const hits = switchRaycaster.intersectObjects(switchHitTargets, false);
        const hitZone = hits[0]?.object?.userData?.zoneSwitch;
        return hitZone || null;
    }

    function updateCrosshairSwitchPrompt() {
        if (!pointerLocked) {
            ui?.setSwitchPrompt(null);
            return;
        }
        const hitZone = raycastWallSwitch({ ndcX: 0, ndcY: 0, maxDistance: 3.2 });
        ui?.setSwitchPrompt(hitZone);
    }

    // ── Lighting & Lessons Controller ───────────────────────────────────────
    let lightingController = null;

    function syncVisualsFromLighting() {
        if (!lightingController) return;
        const state = lightingController.getState();
        for (const id of ZONE_IDS) {
            apartment.updateSwitchVisual?.(id, Boolean(state.zones[id]?.enabled));
        }
        ui?.syncControlsFromLighting();
    }

    lightingController = new ApartmentLightingController({
        scene,
        camera,
        renderer,
        zones: apartment.zones,
        studioTarget: APARTMENT.studioFocal,
        maxRigY: 2.45,
        defaultDurationMs: 500,
        onChange: () => {
            invalidateShadows();
            syncVisualsFromLighting();
            scheduler?.requestRender();
        }
    });

    // ── On-Demand Render Scheduler ──────────────────────────────────────────
    scheduler = createRenderScheduler({
        onStateChange: (active) => ui?.setRenderActive(active),
        onFrame: (now) => {
            if (lifecycle?.isContextLost() || document.hidden) {
                wasIdle = true;
                return false;
            }

            const dt = wasIdle ? 1 / 60 : clamp((now - lastTickTime) / 1000, 0, 0.05);
            lastTickTime = now;
            wasIdle = false;

            controller.update(dt);
            const wasLightingTransitioning = lightingController.isTransitioning;
            lightingController.update(dt);
            if (wasLightingTransitioning || lightingController.isTransitioning) {
                invalidateShadows();
            }
            syncCamera();
            if (pointerLocked) {
                updateCrosshairSwitchPrompt();
            }
            renderer.render(scene, camera);

            if (firstFrame) {
                firstFrame = false;
                setTimeout(() => {
                    const loadingEl = document.getElementById('apt-loading');
                    if (loadingEl) {
                        loadingEl.classList.add('hidden');
                        setTimeout(() => {
                            loadingEl.style.display = 'none';
                        }, 400);
                    }
                }, 180);
            }

            const keepGoing =
                !controller.isIdle ||
                lightingController.isTransitioning ||
                lookDirty ||
                settleFrames > 0;

            lookDirty = false;
            if (settleFrames > 0) settleFrames--;
            if (!keepGoing) wasIdle = true;

            return keepGoing;
        }
    });

    // ── UI (Lessons, Zone Lamps, Bottom Sheets, Touch Dual-Sticks) ──────────
    ui = new ApartmentUI({
        lightingController,
        walkController: controller,
        requestRender: () => scheduler.requestRender(),
        onLook: () => {
            lookDirty = true;
        },
        getCameraPose: () => ({
            position: {
                x: controller.position.x,
                y: controller.eyeHeight,
                z: controller.position.z
            },
            yaw: controller.yaw,
            pitch: controller.pitch
        }),
        initialLanguage: runtime.language,
        initialLessonId: runtime.lessonId
    });
    syncVisualsFromLighting();

    // ── Pointer Lock (Desktop), 3D Switch Toggle & Touch Drag Look ──────────
    const crosshair = document.getElementById('apt-crosshair');
    const promptBtn = document.getElementById('apt-prompt');
    const helpEl = document.getElementById('apt-help');

    const requestLockIfDesktop = () => {
        const touchActive =
            window.matchMedia('(pointer: coarse)').matches ||
            document.body.classList.contains('touch-controls-enabled');
        if (touchActive || pointerLocked) return;
        canvas.requestPointerLock?.();
    };

    function getCanvasPointerNdc(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        if (!(rect.width > 0 && rect.height > 0)) return { ndcX: 0, ndcY: 0 };
        return {
            ndcX: ((clientX - rect.left) / rect.width) * 2 - 1,
            ndcY: -((clientY - rect.top) / rect.height) * 2 + 1
        };
    }

    let suppressNextCanvasClick = false;

    canvas.addEventListener('click', (event) => {
        if (suppressNextCanvasClick) {
            suppressNextCanvasClick = false;
            return;
        }

        if (pointerLocked) {
            const zoneId = raycastWallSwitch({ ndcX: 0, ndcY: 0, maxDistance: 3.2 });
            if (zoneId) {
                lightingController.toggleZone(zoneId);
                updateCrosshairSwitchPrompt();
            }
            return;
        }

        const { ndcX, ndcY } = getCanvasPointerNdc(event.clientX, event.clientY);
        const zoneId = raycastWallSwitch({ ndcX, ndcY, maxDistance: 4.0 });
        if (zoneId) {
            lightingController.toggleZone(zoneId);
            return;
        }

        requestLockIfDesktop();
    });

    promptBtn?.addEventListener('click', requestLockIfDesktop);

    document.addEventListener('pointerlockchange', () => {
        pointerLocked = document.pointerLockElement === canvas;
        if (crosshair) crosshair.hidden = !pointerLocked;
        if (promptBtn) promptBtn.hidden = pointerLocked;
        if (helpEl) helpEl.hidden = !pointerLocked;
        updateCrosshairSwitchPrompt();
    });

    document.addEventListener('keydown', (event) => {
        if (event.code !== 'KeyE' || event.repeat || !pointerLocked) return;
        const target = event.target;
        const tag = target?.tagName?.toUpperCase?.();
        if (
            tag === 'INPUT' ||
            tag === 'TEXTAREA' ||
            tag === 'SELECT' ||
            target?.isContentEditable ||
            document.querySelector('dialog[open]')
        ) {
            return;
        }
        const zoneId = raycastWallSwitch({ ndcX: 0, ndcY: 0, maxDistance: 3.2 });
        if (zoneId) {
            lightingController.toggleZone(zoneId);
            updateCrosshairSwitchPrompt();
        }
    });

    document.addEventListener('mousemove', (event) => {
        if (!pointerLocked) return;
        controller.setPointerLook(event.movementX, event.movementY);
        lookDirty = true;
        scheduler.requestRender();
    });

    // Single-finger touch look & tap-to-toggle wall switch on the 3D canvas
    const canvasTouch = bindCanvasTouchControls({
        canvas,
        controller,
        onLook: () => {
            lookDirty = true;
        },
        requestRender: () => scheduler.requestRender(),
        onTap: (e) => {
            suppressNextCanvasClick = true;
            const { ndcX, ndcY } = getCanvasPointerNdc(e.clientX, e.clientY);
            const zoneId = raycastWallSwitch({ ndcX, ndcY, maxDistance: 4.0 });
            if (zoneId) {
                lightingController.toggleZone(zoneId);
            }
        }
    });

    // ── Coalesced Resize, WebGL Context Recovery & Visibility Pause ─────────
    lifecycle = bindViewportLifecycle({
        win: window,
        doc: document,
        canvas,
        camera,
        renderer,
        scheduler,
        controller,
        lightingController,
        invalidateShadows,
        onResizeSettled: () => {
            settleFrames = 1;
        },
        onHidden: () => {
            wasIdle = true;
            canvasTouch.reset();
        }
    });

    // Kick initial render settle
    scheduler.requestRender();

    // ── Dev Inspection Hooks ────────────────────────────────────────────────
    if (import.meta.env.DEV) {
        window.apartment = apartment;
        window.apartmentScene = scene;
        window.apartmentCamera = camera;
        window.apartmentRenderer = renderer;
        window.apartmentController = controller;
        window.apartmentCityscape = cityscape;
        window.apartmentLighting = lightingController;
        window.apartmentUI = ui;
        window.apartmentScheduler = scheduler;
    }
}

if (typeof document !== 'undefined' && document.getElementById('apartment-canvas')) {
    initApartmentApp();
}
