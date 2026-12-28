/**
 * Entry point for Apartment 4A educational walkthrough mode.
 * Integrates practical zone lighting, ChromaLab's 9 studio lessons,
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
    AgXToneMapping,
    SRGBColorSpace,
    Raycaster,
    Vector2,
    SpotLight,
    PointLight
} from 'three';
import { APARTMENT } from './config.js';
import { buildApartment } from './builder.js';
import { createCityscape } from './cityscape.js';
import {
    WalkController,
    createKeyboardTracker,
    clamp,
    shouldBlockApartmentKeyboard
} from './walk.js';
import {
    ApartmentLightingController,
    ZONE_IDS,
    createRenderScheduler
} from './apartment-lighting.js';
import { ApartmentUI } from './apartment-ui.js';
import { getApartmentCopy, getZoneLabel } from './apartment-i18n.js';
import { createApartmentPMREMEnvironment, disposeApartmentTextures } from './textures.js';
import { disposeApartmentGiTextures } from './cycles-gi.js';
import { parseRuntimeConfig, normalizeLanguage } from '../runtime.js';

export const VIEWPOINT_SHORTCUT_IDS = ['spawn', 'living', 'study', 'kitchen', 'calibration'];
const POINTER_LOCK_DELTA_CLAMP = 250;
const TOUCH_TAP_CLICK_SUPPRESS_MS = 400;

const coarsePointerMediaCache = new WeakMap();

/**
 * Returns true when touch controls are active (via body.touch-controls-enabled
 * or a coarse pointer that has not explicitly disabled touch controls).
 * Caches the `(pointer: coarse)` MediaQueryList per window/matchMedia reference.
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
    if (!win || typeof win.matchMedia !== 'function') {
        return false;
    }
    let cached = coarsePointerMediaCache.get(win);
    if (!cached || cached.fn !== win.matchMedia) {
        cached = {
            fn: win.matchMedia,
            mql: win.matchMedia('(pointer: coarse)')
        };
        coarsePointerMediaCache.set(win, cached);
    }
    return Boolean(cached.mql?.matches);
}

/**
 * Returns true only when camera movement, look changes, or the first frame
 * require re-raycasting 3D wall switches (skipping idle lighting transitions).
 */
export function shouldRefreshSwitchPrompt({
    controllerIdle = true,
    lookDirty = false,
    firstFrame = false
} = {}) {
    return !controllerIdle || Boolean(lookDirty) || Boolean(firstFrame);
}

/**
 * Formats touch-appropriate prompt copy for a 3D wall switch zone.
 */
export function formatTouchSwitchPrompt(zoneId, lang = 'es') {
    const normalized = normalizeLanguage(lang);
    const copy = getApartmentCopy(normalized);
    const zoneName = getZoneLabel(zoneId, normalized).name;
    const template = copy.hud.switchPromptTouch;
    return template.replace('{zone}', zoneName);
}

function clearSwitchPromptElement(promptEl, hasUiSetter) {
    if (!promptEl) return;
    if (!hasUiSetter) {
        if (promptEl.hidden !== true) promptEl.hidden = true;
        if (promptEl.textContent !== '') promptEl.textContent = '';
    }
    if (promptEl.dataset) {
        if ('zoneSwitch' in promptEl.dataset) delete promptEl.dataset.zoneSwitch;
        if ('touchMode' in promptEl.dataset) delete promptEl.dataset.touchMode;
    }
    if (promptEl.style && promptEl.style.pointerEvents) {
        promptEl.style.pointerEvents = '';
    }
}

/**
 * Updates #apt-switch-prompt when pointer-locked on desktop OR when facing a
 * 3D wall switch within `maxDistance` (3.2m) in touch mode (unless a bottom sheet is open).
 * Guards all DOM/dataset/style writes against current values to prevent per-frame thrash.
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
    const hasUiSetter = typeof ui?.setSwitchPrompt === 'function';

    if (!pointerLocked && (!touchActive || sheetOpen)) {
        ui?.setSwitchPrompt?.(null, { touchMode: false });
        clearSwitchPromptElement(promptEl, hasUiSetter);
        return null;
    }

    const hitZone =
        typeof raycastWallSwitch === 'function'
            ? raycastWallSwitch({ ndcX: 0, ndcY: 0, maxDistance })
            : null;

    if (!hitZone) {
        ui?.setSwitchPrompt?.(null, { touchMode: false });
        clearSwitchPromptElement(promptEl, hasUiSetter);
        return null;
    }

    const useTouchMode = !pointerLocked && Boolean(touchActive);
    ui?.setSwitchPrompt?.(hitZone, { touchMode: useTouchMode });

    if (promptEl) {
        if (promptEl.dataset && promptEl.dataset.zoneSwitch !== hitZone) {
            promptEl.dataset.zoneSwitch = hitZone;
        }
        if (useTouchMode) {
            if (promptEl.dataset && promptEl.dataset.touchMode !== 'true') {
                promptEl.dataset.touchMode = 'true';
            }
            const lang = ui?.lang || doc?.documentElement?.lang || 'es';
            const nextText = formatTouchSwitchPrompt(hitZone, lang);
            if (promptEl.textContent !== nextText) {
                promptEl.textContent = nextText;
            }
            if (promptEl.hidden !== false) {
                promptEl.hidden = false;
            }
            if (promptEl.style && promptEl.style.pointerEvents !== 'auto') {
                promptEl.style.pointerEvents = 'auto';
            }
            if (promptEl.tagName?.toUpperCase?.() !== 'BUTTON') {
                if (promptEl.getAttribute?.('role') !== 'button') {
                    promptEl.setAttribute?.('role', 'button');
                }
                if (promptEl.getAttribute?.('tabindex') !== '0') {
                    promptEl.setAttribute?.('tabindex', '0');
                }
            }
        } else {
            if (promptEl.dataset && 'touchMode' in promptEl.dataset) {
                delete promptEl.dataset.touchMode;
            }
            if (!hasUiSetter) {
                const lang = ui?.lang || doc?.documentElement?.lang || 'es';
                const copy = getApartmentCopy(lang);
                const zoneName = getZoneLabel(hitZone, lang).name;
                const nextText = copy.hud.switchPrompt.replace('{zone}', zoneName);
                if (promptEl.textContent !== nextText) {
                    promptEl.textContent = nextText;
                }
                if (promptEl.hidden !== false) {
                    promptEl.hidden = false;
                }
            }
            if (promptEl.style && promptEl.style.pointerEvents) {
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
    maxPixelRatio = 2,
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
        renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, maxPixelRatio));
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
            renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, maxPixelRatio));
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

/**
 * Binds Apartment 4A keyboard shortcuts:
 *  - Digit1–Digit5 / Numpad1–Numpad5: teleport to viewpoints
 *  - KeyM / KeyV: toggle Mono (luminance) vision simulation (0% idle GPU — never wakes render scheduler)
 *  - KeyE: toggle aimed 3D wall switch (locked or unlocked when facing a switch within 3.2 m)
 */
export function bindApartmentShortcuts({
    doc = typeof document !== 'undefined' ? document : null,
    ui = null,
    isPointerLocked = () => false,
    raycastWallSwitch = null,
    toggleWallSwitchZone = null
} = {}) {
    const onKeyDown = (event) => {
        if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        if (shouldBlockApartmentKeyboard(event.target, event)) return;

        if (event.code === 'KeyM' || event.code === 'KeyV') {
            ui?.toggleMonoMode?.();
            return;
        }

        if (
            event.code &&
            ((event.code.startsWith('Digit') && event.code.length === 6) ||
                (event.code.startsWith('Numpad') && event.code.length === 7))
        ) {
            const digitChar = event.code.charCodeAt(event.code.length - 1);
            const idx = digitChar - 49;
            if (idx >= 0 && idx < VIEWPOINT_SHORTCUT_IDS.length) {
                ui?.teleportToViewpoint?.(VIEWPOINT_SHORTCUT_IDS[idx]);
                return;
            }
        }

        if (event.code === 'KeyE') {
            const locked = Boolean(isPointerLocked());
            const zoneId =
                typeof raycastWallSwitch === 'function'
                    ? raycastWallSwitch({ ndcX: 0, ndcY: 0, maxDistance: 3.2 })
                    : null;
            if (zoneId && (locked || zoneId)) {
                event.preventDefault?.();
                toggleWallSwitchZone?.(zoneId);
            }
        }
    };

    doc?.addEventListener('keydown', onKeyDown);

    return {
        dispose() {
            doc?.removeEventListener('keydown', onKeyDown);
        }
    };
}

/**
 * Binds unlocked desktop right-button drag look on `#apartment-canvas`,
 * preventing the browser context menu and rotating yaw/pitch smoothly without pointer lock.
 */
export function bindDesktopCanvasLook({
    canvas = null,
    controller = null,
    isPointerLocked = () => false,
    onLook = null,
    requestRender = null
} = {}) {
    let dragPointerId = null;
    let lastX = 0;
    let lastY = 0;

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

    const onContextMenu = (e) => {
        e.preventDefault();
    };

    const onPointerDown = (e) => {
        if (e.pointerType === 'touch' || e.button !== 2 || isPointerLocked()) return;
        if (dragPointerId !== null) return;
        dragPointerId = e.pointerId;
        lastX = e.clientX;
        lastY = e.clientY;
        try {
            canvas?.setPointerCapture?.(e.pointerId);
        } catch {
            // Ignore if pointer cannot be captured
        }
    };

    const onPointerMove = (e) => {
        if (e.pointerId !== dragPointerId) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        controller?.setPointerLook(dx * 1.4, dy * 1.4);
        onLook?.();
        requestRender?.();
    };

    const endDrag = (e) => {
        if (e.pointerId !== dragPointerId) return;
        const pointerId = dragPointerId;
        dragPointerId = null;
        releaseCaptureSafe(pointerId);
    };

    const onLostPointerCapture = (e) => {
        if (e.pointerId === dragPointerId) {
            dragPointerId = null;
        }
    };

    canvas?.addEventListener('contextmenu', onContextMenu);
    canvas?.addEventListener('pointerdown', onPointerDown);
    canvas?.addEventListener('pointermove', onPointerMove);
    canvas?.addEventListener('pointerup', endDrag);
    canvas?.addEventListener('pointercancel', endDrag);
    canvas?.addEventListener('lostpointercapture', onLostPointerCapture);

    return {
        reset() {
            const pointerId = dragPointerId;
            dragPointerId = null;
            releaseCaptureSafe(pointerId);
        },
        dispose() {
            const pointerId = dragPointerId;
            dragPointerId = null;
            releaseCaptureSafe(pointerId);
            canvas?.removeEventListener('contextmenu', onContextMenu);
            canvas?.removeEventListener('pointerdown', onPointerDown);
            canvas?.removeEventListener('pointermove', onPointerMove);
            canvas?.removeEventListener('pointerup', endDrag);
            canvas?.removeEventListener('pointercancel', endDrag);
            canvas?.removeEventListener('lostpointercapture', onLostPointerCapture);
        }
    };
}

/**
 * Advances lighting transitions by `dt`, invalidating on-demand shadows ONLY when a
 * shadow-casting rig light's geometry (position/cone) actually interpolates, and
 * refreshing diff-cached HUD telemetry/lab-check readouts on active/settling frames.
 */
export function stepApartmentLightingFrame({
    lightingController = null,
    dt = 1 / 60,
    invalidateShadows = null,
    ui = null
} = {}) {
    if (!lightingController) return false;
    const wasTransitioning = Boolean(lightingController.isTransitioning);
    const hasShadowGeoFlag = 'isRigShadowTransitioning' in lightingController;
    const wasRigShadowTransitioning = hasShadowGeoFlag
        ? Boolean(lightingController.isRigShadowTransitioning)
        : Boolean(lightingController.isRigTransitioning);
    lightingController.update(dt);
    const isNowTransitioning = Boolean(lightingController.isTransitioning);
    const isNowRigShadowTransitioning = hasShadowGeoFlag
        ? Boolean(lightingController.isRigShadowTransitioning)
        : Boolean(lightingController.isRigTransitioning);
    if (wasRigShadowTransitioning || isNowRigShadowTransitioning) {
        invalidateShadows?.();
    }
    if (wasTransitioning || isNowTransitioning) {
        ui?.refreshLiveTelemetry?.();
    }
    return isNowTransitioning;
}

/**
 * Prevents Three.js WebGL shader program recompilation storms when toggling zone/rig
 * lights on/off or switching lessons (e.g. sandbox vs 3-light studio presets).
 * Temporarily keeps all apartment lights visible at 0 intensity + pads missing rig
 * light slots during renderer.render(), then restores exact `.visible` state immediately
 * afterwards so telemetry, lighting logic, and tests stay untouched.
 */
export function createStableWebGLLightStabilizer({
    scene = null,
    zones = {},
    getRigLights = () => []
} = {}) {
    const TARGET_SPOT_LIGHTS = 12;
    const TARGET_SPOT_SHADOWS = 3;
    const TARGET_POINT_LIGHTS = 4;

    const padShadowSpot = new SpotLight(0x000000, 0, 1, Math.PI / 4, 0, 2);
    padShadowSpot.name = '__pad-shadow-spot';
    padShadowSpot.castShadow = true;
    padShadowSpot.shadow.mapSize.set(16, 16);
    padShadowSpot.visible = false;

    const padSpots = [
        new SpotLight(0x000000, 0, 1, Math.PI / 4, 0, 2),
        new SpotLight(0x000000, 0, 1, Math.PI / 4, 0, 2)
    ];
    for (let i = 0; i < padSpots.length; i++) {
        padSpots[i].name = `__pad-spot-${i}`;
        padSpots[i].castShadow = false;
        padSpots[i].visible = false;
    }

    const padPoint = new PointLight(0x000000, 0, 1, 2);
    padPoint.name = '__pad-point';
    padPoint.castShadow = false;
    padPoint.visible = false;

    const allPads = [padShadowSpot, ...padSpots, padPoint];
    if (scene) {
        for (const pad of allPads) {
            scene.add(pad);
            if (pad.target) scene.add(pad.target);
        }
    }

    // Pre-collect static practical zone lights once (0 per-frame allocation)
    const zoneLights = [];
    for (const z of Object.values(zones || {})) {
        for (const entry of z?.lights || []) {
            if (entry?.light) zoneLights.push(entry.light);
        }
    }

    const hiddenScratch = [];
    const savedIntensityScratch = [];

    return {
        run(renderFn) {
            hiddenScratch.length = 0;
            savedIntensityScratch.length = 0;

            let spotCount = 0;
            let spotShadowCount = 0;
            let pointCount = 0;

            const processLight = (light) => {
                if (!light) return;
                if (!light.visible) {
                    hiddenScratch.push(light);
                    savedIntensityScratch.push(light.intensity);
                    light.visible = true;
                    light.intensity = 0;
                }
                if (light.isSpotLight) {
                    spotCount++;
                    if (light.castShadow) spotShadowCount++;
                } else if (light.isPointLight) {
                    pointCount++;
                }
            };

            for (let i = 0; i < zoneLights.length; i++) {
                processLight(zoneLights[i]);
            }
            const rigLights = getRigLights() || [];
            for (let i = 0; i < rigLights.length; i++) {
                processLight(rigLights[i]);
            }

            if (spotShadowCount < TARGET_SPOT_SHADOWS) {
                padShadowSpot.visible = true;
                spotShadowCount++;
                spotCount++;
            }
            for (let i = 0; i < padSpots.length && spotCount < TARGET_SPOT_LIGHTS; i++) {
                padSpots[i].visible = true;
                spotCount++;
            }
            if (pointCount < TARGET_POINT_LIGHTS) {
                padPoint.visible = true;
                pointCount++;
            }

            try {
                return renderFn();
            } finally {
                for (let i = 0; i < hiddenScratch.length; i++) {
                    hiddenScratch[i].visible = false;
                    hiddenScratch[i].intensity = savedIntensityScratch[i];
                }
                hiddenScratch.length = 0;
                savedIntensityScratch.length = 0;
                for (let i = 0; i < allPads.length; i++) {
                    allPads[i].visible = false;
                }
            }
        },
        dispose() {
            for (const pad of allPads) {
                if (pad.target) scene?.remove?.(pad.target);
                scene?.remove?.(pad);
                pad.dispose?.();
            }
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
    scene.fog = new FogExp2(0x090d16, 0.011);

    let scheduler = null;
    const requestTextureRender = () => scheduler?.requestRender();

    // ── Camera (56° vertical architectural interior lens) ───────────────────
    const camera = new PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.05, 140);
    camera.rotation.order = 'YXZ';

    // ── Renderer (AgX filmic view transform preserves hue across 2700–6500K)
    // Cap pixelRatio at 1.5 (matches postfx composer -> 44% fewer Retina pixels, 0 res jump)
    const APARTMENT_MAX_DPR = 1.5;
    const renderer = new WebGLRenderer({
        canvas,
        antialias: true,
        powerPreference: 'high-performance'
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, APARTMENT_MAX_DPR));
    const { invalidateShadows } = configureOnDemandShadows(renderer);
    renderer.toneMapping = AgXToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = SRGBColorSpace;

    // ── HDR PMREM Architectural Interior Reflection Probe ───────────────────
    let pmremEnv = null;
    try {
        pmremEnv = createApartmentPMREMEnvironment(renderer);
        if (pmremEnv?.texture) {
            scene.environment = pmremEnv.texture;
        }
    } catch {
        pmremEnv = null;
    }

    const apartment = buildApartment(scene, { onTextureReady: requestTextureRender });
    const cityscape = createCityscape(scene, { onTextureReady: requestTextureRender });

    // Freeze static cityscape matrices (0 CPU transform work per frame)
    cityscape.updateMatrixWorld(true);
    cityscape.traverse((obj) => {
        obj.matrixAutoUpdate = false;
    });

    // ── Lazy Desktop-Only Motion-Adaptive Post-Processing ───────────────────
    // Skipped completely on tablet/mobile (<= 960px) to save chunk download + ~60MB VRAM
    let postfx = null;
    let postfxLoading = false;
    let appDisposed = false;
    let lightStabilizer = null;

    function ensureDesktopPostFx() {
        if (postfx || postfxLoading || appDisposed || window.innerWidth <= 960) return;
        postfxLoading = true;
        import('./postfx.js')
            .then(({ createApartmentPostFx }) => {
                postfxLoading = false;
                if (appDisposed || window.innerWidth <= 960) return;
                try {
                    postfx = createApartmentPostFx({
                        renderer,
                        scene,
                        camera,
                        bounds: APARTMENT.bounds
                    });
                    settleFrames = Math.max(settleFrames, 1);
                    scheduler?.requestRender();
                } catch {
                    postfx = null;
                }
            })
            .catch(() => {
                postfxLoading = false;
                postfx = null;
            });
    }

    function syncPostProcessingSize() {
        if (window.innerWidth > 960) {
            ensureDesktopPostFx();
        }
        postfx?.resize(window.innerWidth, window.innerHeight);
    }

    function renderFrame({ interactive = false } = {}) {
        const doRender = () => {
            if (postfx && !interactive && window.innerWidth > 960) {
                postfx.render({ interactive: false });
            } else {
                renderer.render(scene, camera);
            }
        };
        if (lightStabilizer) {
            lightStabilizer.run(doRender);
        } else {
            doRender();
        }
    }

    ensureDesktopPostFx();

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

    // ── 3D Wall Switch Raycasting (with solid geometry occlusion) ──────────
    const switchRaycaster = new Raycaster();
    const switchNdc = new Vector2(0, 0);
    const switchHitTargets = Object.values(apartment.switches || {})
        .map((sw) => sw?.hitTarget)
        .filter(Boolean);
    const switchMeshSet = new Set();
    for (const sw of Object.values(apartment.switches || {})) {
        sw?.group?.traverse?.((obj) => {
            if (obj.isMesh) switchMeshSet.add(obj);
        });
    }
    const NON_OCCLUDER_NAMES = new Set([
        'rug',
        'window-glass',
        'books',
        'plant-leaf',
        'dna-rung',
        'fruit-orange',
        'ceiling-can-trim',
        'ceiling-can-baffle',
        'baseboard',
        'crown-molding',
        'curtain-drape',
        'door-handle',
        'cabinet-handle',
        'fridge-handle',
        'console-handle',
        'whiteboard-wheel',
        'burner'
    ]);
    const occlusionTargets = [];
    apartment.group.traverse((obj) => {
        if (!obj.isMesh || switchMeshSet.has(obj)) return;
        if (obj.name && NON_OCCLUDER_NAMES.has(obj.name)) return;
        occlusionTargets.push(obj);
    });

    let pointerLocked = false;
    const switchPromptEl = document.getElementById('apt-switch-prompt');

    function raycastWallSwitch({ ndcX = 0, ndcY = 0, maxDistance = 3.2 } = {}) {
        if (switchHitTargets.length === 0) return null;
        camera.updateMatrixWorld();
        switchNdc.set(ndcX, ndcY);
        switchRaycaster.setFromCamera(switchNdc, camera);
        switchRaycaster.far = maxDistance;
        const hits = switchRaycaster.intersectObjects(switchHitTargets, false);
        const firstHit = hits[0];
        const hitZone = firstHit?.object?.userData?.zoneSwitch;
        if (!hitZone) return null;

        // Ensure no wall or solid furniture occludes the switch from the camera
        if (occlusionTargets.length > 0 && firstHit.distance > 0.08) {
            switchRaycaster.far = firstHit.distance - 0.04;
            const blockers = switchRaycaster.intersectObjects(occlusionTargets, false);
            if (blockers.length > 0) return null;
        }
        return hitZone;
    }

    const touchModeCheckOpts = { win: window, doc: document };
    const switchPromptOpts = {
        pointerLocked: false,
        touchActive: false,
        raycastWallSwitch,
        ui: null,
        switchPromptEl,
        doc: document,
        maxDistance: 3.2
    };
    const refreshCheckScratch = {
        controllerIdle: true,
        lookDirty: false,
        firstFrame: false
    };

    function refreshSwitchPrompt() {
        switchPromptOpts.pointerLocked = pointerLocked;
        switchPromptOpts.touchActive = isTouchSwitchModeActive(touchModeCheckOpts);
        switchPromptOpts.ui = ui;
        return updateCrosshairSwitchPrompt(switchPromptOpts);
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
        ambient: apartment.ambient,
        giUniforms: apartment.giUniforms,
        studioTarget: APARTMENT.studioFocal,
        maxRigY: 2.45,
        defaultDurationMs: 500,
        onChange: ({ affectsShadows = true } = {}) => {
            if (affectsShadows) {
                invalidateShadows();
            }
            syncVisualsFromLighting();
            scheduler?.requestRender();
        }
    });

    lightStabilizer = createStableWebGLLightStabilizer({
        scene,
        zones: apartment.zones,
        getRigLights: () => lightingController?.lightingSystem?.getLights?.() || []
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
            if (!controller.isIdle) {
                ui?.clearViewpointIfMoved?.(controller.position, 0.35);
            }
            stepApartmentLightingFrame({
                lightingController,
                dt,
                invalidateShadows,
                ui
            });
            syncCamera();
            refreshCheckScratch.controllerIdle = controller.isIdle;
            refreshCheckScratch.lookDirty = lookDirty;
            refreshCheckScratch.firstFrame = firstFrame;
            if (shouldRefreshSwitchPrompt(refreshCheckScratch)) {
                refreshSwitchPrompt();
            }
            const isMoving = !controller.isIdle || lightingController.isTransitioning || lookDirty;
            if (isMoving) {
                // Ensure 1 crisp settled GTAO frame fires right after motion stops
                settleFrames = Math.max(settleFrames, 1);
            }
            renderFrame({ interactive: isMoving });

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
        onTeleport: (pose) => {
            const ok = controller.teleportTo(pose);
            if (ok) {
                lookDirty = true;
            }
            return ok;
        },
        onLanguageChange: () => {
            refreshSwitchPrompt();
        },
        onSheetStateChange: () => {
            refreshSwitchPrompt();
        },
        getExposure: () => renderer.toneMappingExposure,
        onExposureChange: (val) => {
            renderer.toneMappingExposure = clamp(Number(val) || 1.15, 0.5, 2.0);
            scheduler?.requestRender();
        },
        renderSync: () => {
            const isMoving = !controller.isIdle || lightingController.isTransitioning || lookDirty;
            if (isMoving) {
                // Ensure 1 crisp settled GTAO frame fires right after motion stops
                settleFrames = Math.max(settleFrames, 1);
            }
            renderFrame({ interactive: isMoving });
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
    if (ui.progressionMode === 'guided' && ui.currentStage <= 3 && !runtime.lessonId) {
        ui.initGuidedBootLighting();
        syncVisualsFromLighting();
        ui.evaluateProgression();
    } else {
        syncVisualsFromLighting();
    }

    // ── PWA Lifecycle Wiring (non-embed browser boot, 0% idle GPU impact) ──
    const pwaHandle = wireApartmentPwa({ runtime, ui });

    // ── Pointer Lock (Desktop), 3D Switch Toggle & Touch Drag Look ──────────
    const appAbort = new AbortController();
    const { signal: appSignal } = appAbort;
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

    const switchPromptBinding = bindSwitchPromptInteraction({
        switchPromptEl,
        onToggleZone: toggleWallSwitchZone
    });

    touchToggleBtn?.addEventListener(
        'click',
        () => {
            refreshSwitchPrompt();
        },
        { signal: appSignal }
    );

    const requestLockIfDesktop = () => {
        const touchActive = isTouchSwitchModeActive(touchModeCheckOpts);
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

    let lastCanvasTouchTapAt = -Infinity;

    canvas.addEventListener(
        'click',
        (event) => {
            if (performance.now() - lastCanvasTouchTapAt < TOUCH_TAP_CLICK_SUPPRESS_MS) {
                lastCanvasTouchTapAt = -Infinity;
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
        },
        { signal: appSignal }
    );

    promptBtn?.addEventListener('click', requestLockIfDesktop, { signal: appSignal });

    document.addEventListener(
        'pointerlockchange',
        () => {
            pointerLocked = document.pointerLockElement === canvas;
            if (crosshair) crosshair.hidden = !pointerLocked;
            if (promptBtn) promptBtn.hidden = pointerLocked;
            if (helpEl) helpEl.hidden = !pointerLocked;
            refreshSwitchPrompt();
        },
        { signal: appSignal }
    );

    const shortcuts = bindApartmentShortcuts({
        doc: document,
        ui,
        isPointerLocked: () => pointerLocked,
        raycastWallSwitch,
        toggleWallSwitchZone
    });

    document.addEventListener(
        'mousemove',
        (event) => {
            if (!pointerLocked) return;
            const dx = clamp(
                Number(event.movementX) || 0,
                -POINTER_LOCK_DELTA_CLAMP,
                POINTER_LOCK_DELTA_CLAMP
            );
            const dy = clamp(
                Number(event.movementY) || 0,
                -POINTER_LOCK_DELTA_CLAMP,
                POINTER_LOCK_DELTA_CLAMP
            );
            controller.setPointerLook(dx, dy);
            lookDirty = true;
            scheduler.requestRender();
        },
        { signal: appSignal }
    );

    // Unlocked desktop right-button drag look on the 3D canvas
    const desktopLook = bindDesktopCanvasLook({
        canvas,
        controller,
        isPointerLocked: () => pointerLocked,
        onLook: () => {
            lookDirty = true;
        },
        requestRender: () => scheduler.requestRender()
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
            lastCanvasTouchTapAt = performance.now();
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
        maxPixelRatio: APARTMENT_MAX_DPR,
        onResizeSettled: () => {
            syncPostProcessingSize();
            settleFrames = 1;
        },
        onHidden: () => {
            wasIdle = true;
            canvasTouch.reset();
            desktopLook.reset();
        }
    });

    // ── Full Resource Disposal on Page Exit ─────────────────────────────────
    const disposeApartmentApp = () => {
        if (appDisposed) return;
        appDisposed = true;
        appAbort.abort();
        scheduler.dispose();
        lifecycle.dispose();
        keyboard.dispose();
        desktopLook.dispose();
        canvasTouch.dispose();
        shortcuts.dispose();
        switchPromptBinding.dispose();
        pwaHandle.dispose();
        ui.destroy();
        lightStabilizer?.dispose?.();
        lightStabilizer = null;
        lightingController.dispose();
        apartment.dispose?.();
        cityscape.dispose?.();
        if (pmremEnv) {
            if (scene.environment === pmremEnv.texture) {
                scene.environment = null;
            }
            pmremEnv.dispose?.();
            pmremEnv = null;
        }
        postfx?.dispose?.();
        postfx = null;
        disposeApartmentGiTextures();
        disposeApartmentTextures();
        renderer.dispose();
    };
    window.addEventListener('pagehide', disposeApartmentApp, { signal: appSignal });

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
        window.disposeApartmentApp = disposeApartmentApp;
    }
}

if (typeof document !== 'undefined' && document.getElementById('apartment-canvas')) {
    initApartmentApp();
}
