import {
    SphereGeometry,
    RingGeometry,
    ConeGeometry,
    Plane,
    Vector3,
    Raycaster,
    Vector2,
    MathUtils,
    RectAreaLight,
    MeshBasicMaterial,
    Mesh,
    Group,
    DoubleSide,
    BufferGeometry,
    LineDashedMaterial,
    Line
} from 'three';
import { LightingCore } from './lighting-core.js';
import { localizeValue } from './runtime.js';
import { appEvents } from './utils/events.js';

let rectAreaSupportPromise = null;
let rectAreaInitialized = false;

function ensureRectAreaLightSupport() {
    if (!rectAreaSupportPromise) {
        rectAreaSupportPromise = Promise.all([
            import('three/examples/jsm/lights/RectAreaLightUniformsLib.js'),
            import('three/examples/jsm/helpers/RectAreaLightHelper.js')
        ])
            .then(([uniformsMod, helperMod]) => {
                if (!rectAreaInitialized) {
                    uniformsMod.RectAreaLightUniformsLib.init();
                    rectAreaInitialized = true;
                }
                return {
                    RectAreaLightUniformsLib: uniformsMod.RectAreaLightUniformsLib,
                    RectAreaLightHelper: helperMod.RectAreaLightHelper
                };
            })
            .catch((err) => {
                rectAreaSupportPromise = null;
                throw err;
            });
    }
    return rectAreaSupportPromise;
}

const sharedGeometries = {
    sphere: new SphereGeometry(0.15, 16, 16),
    ring: new RingGeometry(0.22, 0.26, 32),
    arrow: new ConeGeometry(0.05, 0.12, 4),
    hitbox: new SphereGeometry(0.5, 12, 12)
};

const sharedGeometrySet = new Set(Object.values(sharedGeometries));

const sharedMaterials = {
    hitbox: new MeshBasicMaterial({ visible: false }),
    arrow: new MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.6
    })
};

const sharedMaterialSet = new Set(Object.values(sharedMaterials));

const UP_VECTOR = new Vector3(0, 1, 0);

const DRAG_CLAMP_XZ = 4;
const DRAG_MAX_DISTANCE = 5;
const DRAG_TIMEOUT_MS = 10000;

function makeBilingualLabel(esText, enText) {
    return { es: esText, en: enText };
}

export class LightingSystem extends LightingCore {
    constructor(scene, camera, renderer, options = {}) {
        super(scene, camera, renderer, options);

        this.enableDrag = options.enableDrag !== false;
        this.showHelpers = options.showHelpers !== false;

        this.helperMap = new Map();
        this._hitboxMeshes = [];
        this._visibleHitboxes = [];
        this._raycastResults = [];
        this._cachedRect = null;
        this._isHoveringHelper = false;

        // Drag state
        this.isDragging = false;
        this.draggedLight = null;
        this.dragPlane = new Plane();
        this.intersectionPoint = new Vector3();
        this.raycaster = new Raycaster();
        this.mouse = new Vector2();
        this._dragAbortController = null;
        this._dragBoundHandlers = null;
        this._activePointerId = null;
        this._dragTimeout = null;
        this._lastRectAreaPromise = null;

        // Callbacks
        this.onLightDragStart = null;
        this.onLightDrag = null;
        this.onLightDragEnd = null;

        if (this.enableDrag && this.renderer?.domElement) {
            this.setupDragControls();
        }
    }

    invalidateCanvasRect() {
        this._cachedRect = null;
    }

    setupDragControls() {
        const canvas = this.renderer?.domElement;
        if (!canvas) return;

        this._teardownDragControls();

        this._dragAbortController = new AbortController();
        const { signal } = this._dragAbortController;

        const onPointerDown = (e) => this.onPointerDown(e);
        const onPointerMove = (e) => this.onPointerMove(e);
        const onPointerUp = (e) => this.onPointerUp(e);
        const onPointerCancel = (e) => this.onPointerCancel(e);
        const onPointerEnter = () => this.invalidateCanvasRect();
        const onWindowResize = () => this.invalidateCanvasRect();

        this._dragBoundHandlers = {
            onPointerDown,
            onPointerMove,
            onPointerUp,
            onPointerCancel,
            onPointerEnter,
            onWindowResize
        };

        canvas.addEventListener('pointerdown', onPointerDown, { capture: true, signal });
        canvas.addEventListener('pointermove', onPointerMove, { signal });
        canvas.addEventListener('pointerup', onPointerUp, { signal });
        canvas.addEventListener('pointercancel', onPointerCancel, { signal });
        canvas.addEventListener('pointerenter', onPointerEnter, { signal });
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('resize', onWindowResize, { signal });
        }
    }

    _teardownDragControls() {
        if (this._dragAbortController) {
            this._dragAbortController.abort();
            this._dragAbortController = null;
        }
        const canvas = this.renderer?.domElement;
        if (canvas && this._dragBoundHandlers) {
            canvas.removeEventListener('pointerdown', this._dragBoundHandlers.onPointerDown, true);
            canvas.removeEventListener('pointermove', this._dragBoundHandlers.onPointerMove);
            canvas.removeEventListener('pointerup', this._dragBoundHandlers.onPointerUp);
            canvas.removeEventListener('pointercancel', this._dragBoundHandlers.onPointerCancel);
            canvas.removeEventListener('pointerenter', this._dragBoundHandlers.onPointerEnter);
            canvas.classList?.remove('light-draggable');
        }
        if (
            this._dragBoundHandlers?.onWindowResize &&
            typeof window !== 'undefined' &&
            typeof window.removeEventListener === 'function'
        ) {
            window.removeEventListener('resize', this._dragBoundHandlers.onWindowResize);
        }
        this._isHoveringHelper = false;
        this._cachedRect = null;
        this._dragBoundHandlers = null;
    }

    updateMouse(e) {
        if (!this._cachedRect || !this._cachedRect.width || !this._cachedRect.height) {
            this._cachedRect = this.renderer.domElement.getBoundingClientRect();
        }
        const rect = this._cachedRect;
        this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    getHelpersUnderMouse() {
        this.raycaster.setFromCamera(this.mouse, this.camera);

        const visibleHitboxes = this._visibleHitboxes;
        visibleHitboxes.length = 0;
        for (let i = 0; i < this._hitboxMeshes.length; i++) {
            const hitbox = this._hitboxMeshes[i];
            if (hitbox.parent?.visible && hitbox.visible) {
                visibleHitboxes.push(hitbox);
            }
        }

        const results = this._raycastResults;
        results.length = 0;
        if (visibleHitboxes.length === 0) {
            return results;
        }

        return this.raycaster.intersectObjects(visibleHitboxes, false, results);
    }

    onPointerDown(e) {
        if (!this.enableDrag || !this.showHelpers || this.isDragging) return;
        if (e.isPrimary === false) return;
        if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) return;

        this.updateMouse(e);
        const intersects = this.getHelpersUnderMouse();

        if (intersects.length > 0) {
            e.preventDefault?.();
            e.stopPropagation?.();
            e.stopImmediatePropagation?.();

            let helper = intersects[0].object;
            while (helper && !helper.userData.light) {
                helper = helper.parent;
            }

            if (helper && helper.userData.light) {
                if (typeof e.pointerId === 'number') {
                    this._activePointerId = e.pointerId;
                    try {
                        this.renderer?.domElement?.setPointerCapture?.(e.pointerId);
                    } catch {
                        // Ignore capture errors on synthetic or detached pointers
                    }
                }
                this.startDrag(helper.userData.light);
            }
        }
    }

    startDrag(light) {
        if (this._dragTimeout) {
            clearTimeout(this._dragTimeout);
            this._dragTimeout = null;
        }

        this.isDragging = true;
        this.draggedLight = light;
        this._cancelTransitionForLight(light);
        this._dragOriginalPosition = light.position.clone();

        this.dragPlane.setFromNormalAndCoplanarPoint(UP_VECTOR, light.position);

        if (typeof document !== 'undefined') {
            document.body.classList.add('dragging-light');
        }

        this._dragTimeout = setTimeout(() => {
            if (this.isDragging) {
                this.endDrag();
            }
        }, DRAG_TIMEOUT_MS);

        if (this.onLightDragStart) {
            this.onLightDragStart(light.name);
        }
    }

    onPointerMove(e) {
        if (!this.enableDrag) return;

        if (this.isDragging && this.draggedLight) {
            if (
                this._activePointerId !== null &&
                typeof e.pointerId === 'number' &&
                e.pointerId !== this._activePointerId
            ) {
                return;
            }
            e.preventDefault?.();
            this.updateMouse(e);
            this.performDrag();
        } else {
            if (!this.showHelpers || e.pointerType === 'touch') return;
            if (typeof e.buttons === 'number' && e.buttons > 0) return;

            this.updateMouse(e);
            const intersects = this.getHelpersUnderMouse();
            const isHovering = intersects.length > 0;
            if (isHovering !== this._isHoveringHelper) {
                this._isHoveringHelper = isHovering;
                const canvas = this.renderer?.domElement;
                if (isHovering) {
                    canvas?.classList?.add('light-draggable');
                } else {
                    canvas?.classList?.remove('light-draggable');
                }
            }
        }
    }

    onPointerUp(e) {
        this.endDrag(typeof e?.pointerId === 'number' ? e.pointerId : null);
    }

    onPointerCancel(e) {
        this.endDrag(typeof e?.pointerId === 'number' ? e.pointerId : null);
    }

    performDrag() {
        this.raycaster.setFromCamera(this.mouse, this.camera);

        if (this.raycaster.ray.intersectPlane(this.dragPlane, this.intersectionPoint)) {
            const ix = this.intersectionPoint.x;
            const iz = this.intersectionPoint.z;

            if (!isFinite(ix) || !isFinite(iz)) return;
            if (Math.sqrt(ix * ix + iz * iz) > DRAG_MAX_DISTANCE) return;

            const newX = MathUtils.clamp(ix, -DRAG_CLAMP_XZ, DRAG_CLAMP_XZ);
            const newZ = MathUtils.clamp(iz, -DRAG_CLAMP_XZ, DRAG_CLAMP_XZ);

            this.draggedLight.position.x = newX;
            this.draggedLight.position.z = newZ;
            if (this.draggedLight.userData.config?.position) {
                this.draggedLight.userData.config.position.x = newX;
                this.draggedLight.userData.config.position.z = newZ;
            }
            this._aimRectAreaLight(this.draggedLight);

            this.updateHelpers();

            if (this.onLightDrag) {
                this.onLightDrag(this.draggedLight.name, {
                    x: newX,
                    y: this.draggedLight.position.y,
                    z: newZ
                });
            }
            if (this.onChange) this.onChange();
        }
    }

    endDrag(pointerId = null) {
        if (!this.isDragging) {
            if (this._dragTimeout) {
                clearTimeout(this._dragTimeout);
                this._dragTimeout = null;
            }
            return;
        }

        if (
            pointerId !== null &&
            this._activePointerId !== null &&
            pointerId !== this._activePointerId
        ) {
            return;
        }

        if (this._activePointerId !== null) {
            const canvas = this.renderer?.domElement;
            try {
                if (
                    typeof canvas?.hasPointerCapture !== 'function' ||
                    canvas.hasPointerCapture(this._activePointerId)
                ) {
                    canvas?.releasePointerCapture?.(this._activePointerId);
                }
            } catch {
                // Pointer capture may already have been released
            }
            this._activePointerId = null;
        }

        if (this._dragTimeout) {
            clearTimeout(this._dragTimeout);
            this._dragTimeout = null;
        }

        if (typeof document !== 'undefined') {
            document.body.classList.remove('dragging-light');
        }

        const draggedName = this.draggedLight?.name;
        this.isDragging = false;
        this.draggedLight = null;
        this._dragOriginalPosition = null;

        if (this.onLightDragEnd && draggedName) {
            this.onLightDragEnd(draggedName);
        }
    }

    resetLightPosition(name) {
        const light = this.getLight(name);
        if (light) {
            this._cancelTransitionForLight(light);
            const pos = light.userData.originalPosition || light.userData.config?.position;
            if (!pos) return;
            light.position.set(pos.x, pos.y, pos.z);
            if (light.userData.config?.position) {
                light.userData.config.position.x = pos.x;
                light.userData.config.position.y = pos.y;
                light.userData.config.position.z = pos.z;
            }
            this._aimRectAreaLight(light);
            this.updateHelpers();
            if (this.onLightDrag) {
                this.onLightDrag(name, { x: pos.x, y: pos.y, z: pos.z });
            }
            if (this.onChange) this.onChange();
        }
    }

    duplicateLight(name) {
        const light = this.lightObjects.get(name);
        if (!light) return null;
        this._freeLightCounter++;
        const pos = light.position;
        const sourceConfig = light.userData.config || {};
        const sourceName = light.userData.displayName || light.userData.config?.name || name;
        const config = {
            id: `${name}-copy-${this._freeLightCounter}`,
            name: makeBilingualLabel(
                `${localizeValue(sourceName, 'es')} Copia`,
                `${localizeValue(sourceName, 'en')} Copy`
            ),
            type: light.userData.type || 'fill',
            position: {
                x: MathUtils.clamp(Number((pos.x + 0.5).toFixed(2)), -5, 5),
                y: MathUtils.clamp(Number(pos.y.toFixed(2)), 0, 6),
                z: MathUtils.clamp(Number((pos.z + 0.5).toFixed(2)), -5, 5)
            },
            intensity: light.intensity,
            color: `#${light.color.getHexString()}`,
            coneAngle:
                sourceConfig.coneAngle ??
                (light.isSpotLight ? (light.angle * 180) / Math.PI : undefined),
            width: sourceConfig.width ?? (light.isRectAreaLight ? light.width : undefined),
            height: sourceConfig.height ?? (light.isRectAreaLight ? light.height : undefined),
            enabled: light.visible,
            role: makeBilingualLabel(
                `Copia de ${localizeValue(sourceName, 'es')}`,
                `Copy of ${localizeValue(sourceName, 'en')}`
            ),
            freeLight: true,
            freeLightType: light.userData.freeLightType || light.userData.type || 'point'
        };
        this.createLight(config);
        return config;
    }

    _freeLightCounter = 0;
    addFreeLight(lightType = 'spot') {
        this._freeLightCounter++;
        const typeLabels = {
            spot: makeBilingualLabel('Spot', 'Spot'),
            point: makeBilingualLabel('Puntual', 'Point'),
            directional: makeBilingualLabel('Direccional', 'Directional'),
            rect: makeBilingualLabel('Softbox', 'Softbox')
        };
        const typeConfigs = {
            spot: {
                type: 'key',
                intensity: 2.5,
                color: '#ffffff',
                position: { x: 1.5, y: 3.0, z: 1.5 }
            },
            point: {
                type: 'fill',
                intensity: 2.0,
                color: '#ffeedd',
                position: { x: -1.5, y: 2.5, z: 1.0 }
            },
            directional: {
                type: 'directional',
                intensity: 2.0,
                color: '#e0e8ff',
                position: { x: 0, y: 3.5, z: -2.0 }
            },
            rect: {
                type: 'rect',
                intensity: 3.0,
                color: '#fff5e8',
                position: { x: 1.0, y: 2.5, z: 2.0 }
            }
        };
        const cfg = typeConfigs[lightType] || typeConfigs.spot;
        const label = typeLabels[lightType] || makeBilingualLabel('Luz', 'Light');
        const name = makeBilingualLabel(
            `${label.es} ${this._freeLightCounter}`,
            `${label.en} ${this._freeLightCounter}`
        );

        const config = {
            id: `free-${lightType}-${this._freeLightCounter}`,
            name,
            type: cfg.type,
            position: { ...cfg.position },
            intensity: cfg.intensity,
            color: cfg.color,
            coneAngle: lightType === 'spot' ? 45 : undefined,
            width: lightType === 'rect' ? 2 : undefined,
            height: lightType === 'rect' ? 1.5 : undefined,
            role: makeBilingualLabel(`${label.es} libre`, `${label.en} light`),
            freeLight: true,
            freeLightType: lightType
        };

        this.createLight(config);
        return config;
    }

    disposeNode(node) {
        if (!node) return;
        if (node.geometry && !sharedGeometrySet.has(node.geometry)) {
            node.geometry.dispose();
        }
        if (node.material) {
            if (Array.isArray(node.material)) {
                node.material.forEach((m) => {
                    if (m && !sharedMaterialSet.has(m)) {
                        m.dispose();
                    }
                });
            } else if (!sharedMaterialSet.has(node.material)) {
                node.material.dispose();
            }
        }
        if (typeof node.dispose === 'function' && !node.isMesh && !node.isLine && !node.isGroup) {
            node.dispose();
        }
        if (node.children) {
            node.children.forEach((child) => this.disposeNode(child));
        }
    }

    _createLightObject(type, config) {
        if (type === 'rect') {
            const rectWidth = typeof config.width === 'number' ? config.width : 2;
            const rectHeight = typeof config.height === 'number' ? config.height : 1.5;
            return new RectAreaLight(config.color, config.intensity, rectWidth, rectHeight);
        }
        return super._createLightObject(type, config);
    }

    _onLightCreated(light, type, color) {
        if (this.showHelpers || this.enableDrag) {
            this.createLightHelper(light, type, color);
        }

        if (light.isRectAreaLight) {
            this._initRectAreaSupportForLight(light);
        }
    }

    _onBeforeRemoveLight(name, light) {
        if (this.isDragging && this.draggedLight === light) {
            this.endDrag();
        }

        const helperData = this.helperMap.get(name);
        if (helperData) {
            this.scene.remove(helperData.group);
            this.scene.remove(helperData.line);
            this.disposeNode(helperData.group);
            this.disposeNode(helperData.line);
            this.helpers = this.helpers.filter(
                (h) => h !== helperData.group && h !== helperData.line
            );
            if (helperData.hitbox) {
                const idx = this._hitboxMeshes.indexOf(helperData.hitbox);
                if (idx !== -1) this._hitboxMeshes.splice(idx, 1);
            }
            this.helperMap.delete(name);
        }
    }

    _onClearLights() {
        if (this.isDragging) {
            this.endDrag();
        }

        this.helpers.forEach((helper) => {
            this.scene.remove(helper);
            this.disposeNode(helper);
        });
        this.helpers = [];
        this.helperMap.clear();
        this._hitboxMeshes.length = 0;
        this._visibleHitboxes.length = 0;
        this._raycastResults.length = 0;
        if (this._isHoveringHelper) {
            this._isHoveringHelper = false;
            this.renderer?.domElement?.classList?.remove('light-draggable');
        }
    }

    _onRekeyLight(oldKey, newKey) {
        const helperData = this.helperMap.get(oldKey);
        if (helperData) {
            this.helperMap.delete(oldKey);
            this.helperMap.set(newKey, helperData);
        }
    }

    _initRectAreaSupportForLight(light) {
        const promise = ensureRectAreaLightSupport()
            .then(({ RectAreaLightHelper }) => {
                if (!this.lights.includes(light)) return;
                const helperData = this.helperMap.get(light.name);
                if (helperData?.group && !helperData.group.userData.rectHelperAttached) {
                    const rectHelper = new RectAreaLightHelper(light);
                    helperData.group.add(rectHelper);
                    helperData.group.userData.rectHelperAttached = true;
                }
                if (this.onChange) this.onChange();
            })
            .catch((err) => {
                console.error('Failed to load RectAreaLight support:', err);
                appEvents.emit('rectAreaSupportError', { lightId: light.name, error: err });
            });
        this._lastRectAreaPromise = promise;
        return promise;
    }

    createLightHelper(light, type, color) {
        const helperGroup = new Group();

        const sphereMat = new MeshBasicMaterial({
            color: color,
            transparent: true,
            opacity: 0.95
        });
        const sphere = new Mesh(sharedGeometries.sphere, sphereMat);
        helperGroup.add(sphere);

        const hitbox = new Mesh(sharedGeometries.hitbox, sharedMaterials.hitbox);
        helperGroup.add(hitbox);

        const ringMat = new MeshBasicMaterial({
            color: color,
            transparent: true,
            opacity: 0.5,
            side: DoubleSide
        });
        const ring = new Mesh(sharedGeometries.ring, ringMat);
        helperGroup.add(ring);

        const arrowsGroup = new Group();
        const directions = [
            { pos: [0.35, 0, 0], rot: [0, 0, -Math.PI / 2] },
            { pos: [-0.35, 0, 0], rot: [0, 0, Math.PI / 2] },
            { pos: [0, 0, 0.35], rot: [Math.PI / 2, 0, 0] },
            { pos: [0, 0, -0.35], rot: [-Math.PI / 2, 0, 0] }
        ];

        directions.forEach((d) => {
            const arrow = new Mesh(sharedGeometries.arrow, sharedMaterials.arrow);
            arrow.position.set(...d.pos);
            arrow.rotation.set(...d.rot);
            arrowsGroup.add(arrow);
        });

        arrowsGroup.visible = false;
        helperGroup.add(arrowsGroup);
        helperGroup.userData.arrows = arrowsGroup;

        helperGroup.position.copy(light.position);
        helperGroup.userData.light = light;
        helperGroup.userData.type = 'helper';
        helperGroup.visible = this.showHelpers && light.visible;

        const points = [light.position.clone(), this.target.clone()];
        const lineGeo = new BufferGeometry().setFromPoints(points);
        const lineMat = new LineDashedMaterial({
            color: color,
            transparent: true,
            opacity: 0.3,
            dashSize: 0.2,
            gapSize: 0.1
        });
        const line = new Line(lineGeo, lineMat);
        if (line.computeLineDistances) line.computeLineDistances();
        line.userData.light = light;
        line.userData.type = 'line';
        line.visible = this.showHelpers && light.visible;

        this.scene.add(helperGroup);
        this.scene.add(line);
        this.helpers.push(helperGroup, line);
        this._hitboxMeshes.push(hitbox);
        this.helperMap.set(light.name, { group: helperGroup, line, hitbox });
    }

    _syncHelperColor(light, color) {
        const helperData = this.helperMap.get(light.name);
        if (helperData) {
            const arrowsGroup = helperData.group.userData.arrows;
            helperData.group.children.forEach((child) => {
                if (child !== arrowsGroup && child.material && child.material.visible !== false) {
                    child.material.color?.set(color);
                }
            });
            if (helperData.line?.material) {
                helperData.line.material.color?.set(color);
            }
            return;
        }

        this.helpers.forEach((helper) => {
            if (helper.userData.light === light) {
                if (helper.userData.type === 'helper') {
                    const arrowsGroup = helper.userData.arrows;
                    helper.children.forEach((child) => {
                        if (
                            child !== arrowsGroup &&
                            child.material &&
                            child.material.visible !== false
                        ) {
                            child.material.color?.set(color);
                        }
                    });
                } else if (helper.material) {
                    helper.material.color?.set(color);
                }
            }
        });
    }

    updateHelpers() {
        this.helpers.forEach((helper) => {
            if (helper.userData.light) {
                const light = helper.userData.light;

                if (helper.userData.type === 'helper') {
                    if (!helper.position.equals(light.position)) {
                        helper.position.copy(light.position);
                    }
                    helper.visible = this.showHelpers && light.visible;
                } else if (helper.userData.type === 'line') {
                    const pos = helper.geometry.attributes?.position;
                    if (pos) {
                        const lx = light.position.x;
                        const ly = light.position.y;
                        const lz = light.position.z;
                        const tx = this.target.x;
                        const ty = this.target.y;
                        const tz = this.target.z;
                        const changed =
                            pos.getX(0) !== Math.fround(lx) ||
                            pos.getY(0) !== Math.fround(ly) ||
                            pos.getZ(0) !== Math.fround(lz) ||
                            pos.getX(1) !== Math.fround(tx) ||
                            pos.getY(1) !== Math.fround(ty) ||
                            pos.getZ(1) !== Math.fround(tz);
                        if (changed) {
                            pos.setXYZ(0, lx, ly, lz);
                            pos.setXYZ(1, tx, ty, tz);
                            pos.needsUpdate = true;
                            if (helper.computeLineDistances) helper.computeLineDistances();
                        }
                    } else {
                        const points = [light.position.clone(), this.target.clone()];
                        helper.geometry.setFromPoints(points);
                        if (helper.computeLineDistances) helper.computeLineDistances();
                    }
                    helper.visible = this.showHelpers && light.visible;
                }
            }
        });
    }

    highlightLight(name, highlight = true) {
        const helperData = this.helperMap.get(name);
        if (helperData) {
            const arrows = helperData.group.userData.arrows;
            if (arrows && arrows.visible !== highlight) {
                arrows.visible = highlight;
                if (this.onChange) this.onChange();
            }
        }
    }

    toggleHelpers(show) {
        this.showHelpers = show;
        if (show) {
            this.lights.forEach((light) => {
                if (!this.helperMap.has(light.name)) {
                    this.createLightHelper(light, light.userData.type, light.color);
                    if (light.isRectAreaLight) {
                        this._initRectAreaSupportForLight(light);
                    }
                }
            });
        } else if (this._isHoveringHelper) {
            this._isHoveringHelper = false;
            this.renderer?.domElement?.classList?.remove('light-draggable');
        }
        this.helpers.forEach((helper) => {
            if (helper.userData.light) {
                helper.visible = show && helper.userData.light.visible;
            }
        });
        if (this.onChange) this.onChange();
    }

    dispose() {
        this.endDrag();
        if (this._dragTimeout) {
            clearTimeout(this._dragTimeout);
            this._dragTimeout = null;
        }
        this._teardownDragControls();
        super.dispose();
    }
}
