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
import { getApartmentCopy, getZoneLabel } from './apartment-i18n.js';
import { parseRuntimeConfig, normalizeLanguage } from '../runtime.js';
import { isEditableOrDialogTarget } from '../utils/dom.js';

const TOUCH_SWITCH_PROMPT_FALLBACK = {
    es: 'Toca para alternar {zone}',
    en: 'Tap to toggle {zone}'
};

/**
 * Returns true when touch controls are active (via body.touch-controls-enabled
 * or a coarse pointer that has not explicitly disabled touch controls).
 */
export function isTouchSwitchModeActive({
    win = typeof window !== 'undefined' ? window : null,
    doc = typeof document !== 'undefined' ? document : null
} = {}) {
    const body = doc?.body;
    if (body?.classList?.contains?.('touch-controls-disabled')) {
        return false;
    }
    if (body?.classList?.contains?.('touch-controls-enabled')) {
        return true;
    }
    return Boolean(
        typeof win?.matchMedia === 'function' && win.matchMedia('(pointer: coarse)')?.matches
    );
}

/**
 * Formats touch-appropriate prompt copy for a 3D wall switch zone.
 */
export function formatTouchSwitchPrompt(zoneId, lang = 'es') {
    const normalized = normalizeLanguage(lang);
    const copy = getApartmentCopy(normalized);
    const zoneName = getZoneLabel(zoneId, normalized).name;
    const template =
        copy?.hud?.switchPromptTouch ||
        TOUCH_SWITCH_PROMPT_FALLBACK[normalized] ||
        TOUCH_SWITCH_PROMPT_FALLBACK.es;
    return template.replace('{zone}', zoneName);
}

/**
 * Updates #apt-switch-prompt when pointer-locked on desktop OR when facing a
 * 3D wall switch within `maxDistance` (3.2m) in touch mode (unless a bottom sheet is open).
 */
export function updateCrosshairSwitchPrompt({
    pointerLocked = false,
    touchActive = false,
    raycastWallSwitch = null,
    ui = null,
    switchPromptEl = null,
    doc = typeof document !== 'undefined' ? document : null,
    maxDistance = 3.2
} = {}) {
    const promptEl = switchPromptEl || doc?.getElementById?.('apt-switch-prompt') || null;
    const sheetOpen = Boolean(doc?.body?.classList?.contains?.('apt-sheet-open'));

    if (!pointerLocked && (!touchActive || sheetOpen)) {
        ui?.setSwitchPrompt?.(null, { touchMode: false });
        if (promptEl) {
            if (!ui?.setSwitchPrompt) {
                promptEl.hidden = true;
                promptEl.textContent = '';
            }
            if (promptEl.dataset) {
                delete promptEl.dataset.zoneSwitch;
                delete promptEl.dataset.touchMode;
            }
            if (promptEl.style) {
                promptEl.style.pointerEvents = '';
            }
        }
        return null;
    }

    const hitZone =
        typeof raycastWallSwitch === 'function'
            ? raycastWallSwitch({ ndcX: 0, ndcY: 0, maxDistance })
            : null;

    if (!hitZone) {
        ui?.setSwitchPrompt?.(null, { touchMode: false });
        if (promptEl) {
            if (!ui?.setSwitchPrompt) {
                promptEl.hidden = true;
                promptEl.textContent = '';
            }
            if (promptEl.dataset) {
                delete promptEl.dataset.zoneSwitch;
                delete promptEl.dataset.touchMode;
            }
            if (promptEl.style) {
                promptEl.style.pointerEvents = '';
            }
        }
        return null;
    }

    const useTouchMode = !pointerLocked && Boolean(touchActive);
    ui?.setSwitchPrompt?.(hitZone, { touchMode: useTouchMode });

    if (promptEl) {
        if (promptEl.dataset) {
            promptEl.dataset.zoneSwitch = hitZone;
        }
        if (useTouchMode) {
            if (promptEl.dataset) {
                promptEl.dataset.touchMode = 'true';
            }
            const lang = ui?.lang || doc?.documentElement?.lang || 'es';
            promptEl.textContent = formatTouchSwitchPrompt(hitZone, lang);
            promptEl.hidden = false;
            if (promptEl.style) {
                promptEl.style.pointerEvents = 'auto';
            }
            if (promptEl.tagName?.toUpperCase?.() !== 'BUTTON') {
                promptEl.setAttribute?.('role', 'button');
                promptEl.setAttribute?.('tabindex', '0');
            }
        } else {
            if (promptEl.dataset) {
                delete promptEl.dataset.touchMode;
            }
            if (!ui?.setSwitchPrompt) {
                const lang = ui?.lang || doc?.documentElement?.lang || 'es';
                const copy = getApartmentCopy(lang);
                const zoneName = getZoneLabel(hitZone, lang).name;
                promptEl.textContent = copy.hud.switchPrompt.replace('{zone}', zoneName);
                promptEl.hidden = false;
            }
            if (promptEl.style) {
                promptEl.style.pointerEvents = '';
            }
        }
    }

    return hitZone;
}

/**
 * Binds tap/click and keyboard activation on #apt-switch-prompt so touch users
 * can tap the visible prompt to toggle the targeted 3D wall switch.
 */
export function bindSwitchPromptInteraction({ switchPromptEl = null, onToggleZone = null } = {}) {
    if (!switchPromptEl || typeof onToggleZone !== 'function') {
        return { dispose() {} };
    }

    const triggerToggle = (event) => {
        const zoneId = switchPromptEl.dataset?.zoneSwitch;
        if (!zoneId) return;
        event?.preventDefault?.();
        event?.stopPropagation?.();
        onToggleZone(zoneId);
    };

    const onKeyDown = (event) => {
        if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
        triggerToggle(event);
    };

    switchPromptEl.addEventListener('click', triggerToggle);
    switchPromptEl.addEventListener('keydown', onKeyDown);

    return {
        dispose() {
            switchPromptEl.removeEventListener('click', triggerToggle);
            switchPromptEl.removeEventListener('keydown', onKeyDown);
        }
    };
}

/**
 * Lazily wires the shared PWA prompt/offline lifecycle on browser boot without
 * waking the 3D render loop (preserving 0% idle GPU). Skips in embed mode.
 */
export function wireApartmentPwa({
    runtime = {},
    ui = null,
    loadPwa = () => import('../pwa.js')
} = {}) {
    if (runtime?.embed) {
        return {
            promise: Promise.resolve(null),
            getController: () => null,
            setLanguage() {},
            dispose() {}
        };
    }

    let pwaController = null;
    let disposed = false;
    let latestLang = ui?.lang || runtime?.language || 'es';
    let restoreApplyLanguage = null;

    const setLanguage = (nextLang) => {
        if (disposed) return;
        latestLang = nextLang;
        pwaController?.setLanguage?.(nextLang);
    };

    if (ui && typeof ui.applyLanguage === 'function') {
        const origApplyLanguage = ui.applyLanguage;
        const boundApplyLanguage = origApplyLanguage.bind(ui);
        const wrappedApplyLanguage = (nextLang) => {
            const result = boundApplyLanguage(nextLang);
            setLanguage(ui.lang || nextLang);
            return result;
        };
        ui.applyLanguage = wrappedApplyLanguage;
        restoreApplyLanguage = () => {
            if (ui.applyLanguage === wrappedApplyLanguage) {
                ui.applyLanguage = origApplyLanguage;
            }
        };
    }

    const initialBootLang = latestLang;
    const promise = Promise.resolve()
        .then(() => (disposed ? null : loadPwa()))
        .then((mod) => {
            if (disposed || typeof mod?.initPwa !== 'function') return null;
            const controller = mod.initPwa({
                lang: initialBootLang,
                embed: Boolean(runtime?.embed)
            });
            if (disposed) {
                controller?.destroy?.();
                return null;
            }
            pwaController = controller;
            if (latestLang && latestLang !== initialBootLang) {
                pwaController?.setLanguage?.(latestLang);
            }
            return pwaController;
        })
        .catch(() => null);

    const dispose = () => {
        if (disposed) return;
        disposed = true;
        restoreApplyLanguage?.();
        restoreApplyLanguage = null;
        if (pwaController) {
            pwaController.destroy?.();
            pwaController = null;
        }
    };

    return {
        promise,
        getController: () => pwaController,
        setLanguage,
        dispose
    };
}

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
        scheduler?.pause?.();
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
            scheduler?.pause?.();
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
    const switchPromptEl = document.getElementById('apt-switch-prompt');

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

    function refreshSwitchPrompt() {
        return updateCrosshairSwitchPrompt({
            pointerLocked,
            touchActive: isTouchSwitchModeActive({ win: window, doc: document }),
            raycastWallSwitch,
            ui,
            switchPromptEl,
            doc: document,
            maxDistance: 3.2
        });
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
            refreshSwitchPrompt();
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

    // ── PWA Lifecycle Wiring (non-embed browser boot, 0% idle GPU impact) ──
    wireApartmentPwa({ runtime, ui });
    if (typeof ui.applyLanguage === 'function') {
        const origApplyLanguage = ui.applyLanguage.bind(ui);
        ui.applyLanguage = (nextLang) => {
            origApplyLanguage(nextLang);
            refreshSwitchPrompt();
        };
    }

    // ── Pointer Lock (Desktop), 3D Switch Toggle & Touch Drag Look ──────────
    const crosshair = document.getElementById('apt-crosshair');
    const promptBtn = document.getElementById('apt-prompt');
    const helpEl = document.getElementById('apt-help');
    const touchToggleBtn = document.getElementById('apt-touch-toggle');

    const toggleWallSwitchZone = (zoneId) => {
        if (!zoneId) return false;
        const ok = lightingController.toggleZone(zoneId);
        if (!ok) return false;
        const nextEnabled = Boolean(lightingController.getState().zones[zoneId]?.enabled);
        ui?.announceZoneToggle?.(zoneId, nextEnabled);
        refreshSwitchPrompt();
        return true;
    };

    bindSwitchPromptInteraction({
        switchPromptEl,
        onToggleZone: toggleWallSwitchZone
    });

    touchToggleBtn?.addEventListener('click', () => {
        refreshSwitchPrompt();
    });

    const requestLockIfDesktop = () => {
        const touchActive = isTouchSwitchModeActive({ win: window, doc: document });
        if (touchActive || pointerLocked) return;
        try {
            Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
        } catch {
            // Ignore synchronous pointer lock errors
        }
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
                toggleWallSwitchZone(zoneId);
            }
            return;
        }

        const { ndcX, ndcY } = getCanvasPointerNdc(event.clientX, event.clientY);
        const zoneId = raycastWallSwitch({ ndcX, ndcY, maxDistance: 4.0 });
        if (zoneId) {
            toggleWallSwitchZone(zoneId);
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
        refreshSwitchPrompt();
    });

    document.addEventListener('keydown', (event) => {
        if (event.code !== 'KeyE' || event.repeat || !pointerLocked) return;
        if (isEditableOrDialogTarget(event.target)) {
            return;
        }
        const zoneId = raycastWallSwitch({ ndcX: 0, ndcY: 0, maxDistance: 3.2 });
        if (zoneId) {
            toggleWallSwitchZone(zoneId);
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
                toggleWallSwitchZone(zoneId);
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
