import {
    SphereGeometry,
    RingGeometry,
    ConeGeometry,
    Plane,
    Vector3,
    Raycaster,
    Vector2,
    MathUtils,
    SpotLight,
    PointLight,
    DirectionalLight,
    RectAreaLight,
    Object3D,
    MeshBasicMaterial,
    Mesh,
    Group,
    DoubleSide,
    BufferGeometry,
    LineDashedMaterial,
    Line,
    Color
} from 'three';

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

const MAX_SHADOW_CASTING_LIGHTS = 2;

const sharedGeometries = {
    sphere: new SphereGeometry(0.15, 16, 16),
    ring: new RingGeometry(0.22, 0.26, 32),
    arrow: new ConeGeometry(0.05, 0.12, 4),
    hitbox: new SphereGeometry(0.5, 12, 12)
};

const DRAG_CLAMP_XZ = 4;
const DRAG_MAX_DISTANCE = 5;
const DRAG_TIMEOUT_MS = 10000;

function valueForLang(value, lang) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        return value[lang] || value.es || value.en || '';
    }
    return value || '';
}

function makeBilingualLabel(esText, enText) {
    return { es: esText, en: enText };
}

function easeOutCubic(t) {
    const clamped = Math.max(0, Math.min(1, t));
    return 1 - Math.pow(1 - clamped, 3);
}

export class LightingSystem {
    constructor(scene, camera, renderer, options = {}) {
        this.scene = scene;
        this.camera = camera;
        this.renderer = renderer;
        this.target = options.target
            ? new Vector3(options.target.x, options.target.y, options.target.z)
            : new Vector3(0, 1.6, 0);
        this.enableDrag = options.enableDrag !== false;
        this.showHelpers = options.showHelpers !== false;
        this.shadowSize = typeof options.shadowSize === 'number' ? options.shadowSize : null;
        this.maxShadowLights =
            typeof options.maxShadowLights === 'number'
                ? options.maxShadowLights
                : MAX_SHADOW_CASTING_LIGHTS;

        this.lights = [];
        this.helpers = [];
        this.lightObjects = new Map();
        this.helperMap = new Map();
        this.ambientLight = null;

        // Transition state
        this.isTransitioning = false;
        this._transitionState = null;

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
        this.onChange = null;

        if (this.enableDrag && this.renderer?.domElement) {
            this.setupDragControls();
        }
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

        this._dragBoundHandlers = {
            onPointerDown,
            onPointerMove,
            onPointerUp,
            onPointerCancel
        };

        canvas.addEventListener('pointerdown', onPointerDown, { capture: true, signal });
        canvas.addEventListener('pointermove', onPointerMove, { signal });
        canvas.addEventListener('pointerup', onPointerUp, { signal });
        canvas.addEventListener('pointercancel', onPointerCancel, { signal });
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
            canvas.classList?.remove('light-draggable');
        }
        this._dragBoundHandlers = null;
    }

    updateMouse(e) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    getHelpersUnderMouse() {
        this.raycaster.setFromCamera(this.mouse, this.camera);

        const helperMeshes = this.helpers
            .filter((h) => h.userData.type === 'helper' && h.visible)
            .flatMap((h) => h.children);

        return this.raycaster.intersectObjects(helperMeshes, true);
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
        this._dragOriginalPosition = light.position.clone();

        this.dragPlane.setFromNormalAndCoplanarPoint(new Vector3(0, 1, 0), light.position);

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
            const canvas = this.renderer?.domElement;
            if (intersects.length > 0) {
                canvas?.classList?.add('light-draggable');
            } else {
                canvas?.classList?.remove('light-draggable');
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

    onMouseUp() {
        this.endDrag();
    }

    isDraggingLight() {
        return this.isDragging;
    }

    resetLightPosition(name) {
        const light = this.getLight(name);
        if (light) {
            const pos = light.userData.originalPosition || light.userData.config?.position;
            if (!pos) return;
            light.position.set(pos.x, pos.y, pos.z);
            if (light.userData.config?.position) {
                light.userData.config.position.x = pos.x;
                light.userData.config.position.y = pos.y;
                light.userData.config.position.z = pos.z;
            }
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
                `${valueForLang(sourceName, 'es')} Copia`,
                `${valueForLang(sourceName, 'en')} Copy`
            ),
            type: light.userData.type || 'fill',
            position: { x: pos.x + 0.5, y: pos.y, z: pos.z + 0.5 },
            intensity: light.intensity,
            color: `#${light.color.getHexString()}`,
            coneAngle:
                sourceConfig.coneAngle ??
                (light.isSpotLight ? (light.angle * 180) / Math.PI : undefined),
            width: sourceConfig.width ?? (light.isRectAreaLight ? light.width : undefined),
            height: sourceConfig.height ?? (light.isRectAreaLight ? light.height : undefined),
            enabled: light.visible,
            role: makeBilingualLabel(
                `Copia de ${valueForLang(sourceName, 'es')}`,
                `Copy of ${valueForLang(sourceName, 'en')}`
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
        const isSharedGeometry = Object.values(sharedGeometries).includes(node.geometry);
        if (node.geometry && !isSharedGeometry) {
            node.geometry.dispose();
        }
        if (node.material) {
            if (Array.isArray(node.material)) {
                node.material.forEach((m) => m.dispose());
            } else {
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

    removeLight(name) {
        const light = this.lightObjects.get(name);
        if (!light) return false;

        if (this.isDragging && this.draggedLight === light) {
            this.endDrag();
        }

        if (light.target) this.scene.remove(light.target);
        this.scene.remove(light);
        if (typeof light.dispose === 'function') light.dispose();

        const helperData = this.helperMap.get(name);
        if (helperData) {
            this.scene.remove(helperData.group);
            this.scene.remove(helperData.line);
            this.disposeNode(helperData.group);
            this.disposeNode(helperData.line);
            this.helpers = this.helpers.filter(
                (h) => h !== helperData.group && h !== helperData.line
            );
            this.helperMap.delete(name);
        }

        this.lights = this.lights.filter((l) => l !== light);
        this.lightObjects.delete(name);
        if (this.onChange) this.onChange();
        return true;
    }

    clearLights() {
        if (this.isDragging) {
            this.endDrag();
        }
        this.isTransitioning = false;
        this._transitionState = null;

        this.lights.forEach((light) => {
            if (light.target) this.scene.remove(light.target);
            this.scene.remove(light);
            if (typeof light.dispose === 'function') light.dispose();
        });
        this.helpers.forEach((helper) => {
            this.scene.remove(helper);
            this.disposeNode(helper);
        });
        this.lights = [];
        this.helpers = [];
        this.lightObjects.clear();
        this.helperMap.clear();
        if (this.onChange) this.onChange();
    }

    _countShadowCastingLights() {
        let count = 0;
        for (const l of this.lights) {
            if (l.castShadow) count++;
        }
        return count;
    }

    _canCastShadow() {
        return this._countShadowCastingLights() < this.maxShadowLights;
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
            });
        this._lastRectAreaPromise = promise;
        return promise;
    }

    createLight(config) {
        const { type, name, position, intensity, color, enabled } = config;
        const key = config.id || (typeof name === 'string' ? name : valueForLang(name, 'es'));

        let light;

        switch (type) {
            case 'key': {
                const coneAngleDeg = typeof config.coneAngle === 'number' ? config.coneAngle : 45;
                light = new SpotLight(
                    color,
                    intensity,
                    0,
                    (coneAngleDeg * Math.PI) / 180,
                    0.5,
                    1.5
                );
                const shouldCastShadow = config.castShadow !== false && this._canCastShadow();
                light.castShadow = shouldCastShadow;
                if (shouldCastShadow) {
                    const shadowSize =
                        this.shadowSize ??
                        (typeof window !== 'undefined' && window.innerWidth < 768 ? 1024 : 2048);
                    light.shadow.mapSize.width = shadowSize;
                    light.shadow.mapSize.height = shadowSize;
                    light.shadow.camera.near = 0.5;
                    light.shadow.camera.far = 20;
                    light.shadow.bias = -0.0001;
                    light.shadow.radius = 4;
                }
                break;
            }

            case 'directional': {
                light = new DirectionalLight(color, intensity);
                const shouldCastShadow = config.castShadow !== false && this._canCastShadow();
                light.castShadow = shouldCastShadow;
                if (shouldCastShadow) {
                    const shadowSize =
                        this.shadowSize ??
                        (typeof window !== 'undefined' && window.innerWidth < 768 ? 1024 : 2048);
                    light.shadow.mapSize.width = shadowSize;
                    light.shadow.mapSize.height = shadowSize;
                    light.shadow.camera.near = 0.5;
                    light.shadow.camera.far = 20;
                    light.shadow.camera.left = -4;
                    light.shadow.camera.right = 4;
                    light.shadow.camera.top = 4;
                    light.shadow.camera.bottom = -4;
                    light.shadow.bias = -0.0005;
                }
                break;
            }

            case 'fill':
                light = new PointLight(color, intensity, 0, 1.8);
                light.castShadow = false;
                break;

            case 'rim':
            case 'back':
                light = new SpotLight(color, intensity, 0, Math.PI / 3, 0.3, 1.5);
                light.castShadow = false;
                break;

            case 'rect': {
                const rectWidth = typeof config.width === 'number' ? config.width : 2;
                const rectHeight = typeof config.height === 'number' ? config.height : 1.5;
                light = new RectAreaLight(color, intensity, rectWidth, rectHeight);
                break;
            }

            default:
                light = new PointLight(color, intensity, 0, 2);
        }

        light.position.set(position.x, position.y, position.z);
        light.name = key;
        light.userData.type = type;
        light.userData.config = config;
        light.userData.key = key;
        light.userData.displayName = name;
        light.userData.originalPosition = { x: position.x, y: position.y, z: position.z };
        light.userData.enabled = enabled !== false;
        light.visible = enabled !== false;

        if (light.target) {
            const target = new Object3D();
            target.position.copy(this.target);
            this.scene.add(target);
            light.target = target;
        }

        this.scene.add(light);
        this.lights.push(light);
        this.lightObjects.set(key, light);

        if (this.showHelpers || this.enableDrag) {
            this.createLightHelper(light, type, color);
        }

        if (light.isRectAreaLight) {
            this._initRectAreaSupportForLight(light);
        }

        if (this.onChange) this.onChange();

        return light;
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

        const hitboxMat = new MeshBasicMaterial({ visible: false });
        const hitbox = new Mesh(sharedGeometries.hitbox, hitboxMat);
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
        const arrowMat = new MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.6
        });

        const directions = [
            { pos: [0.35, 0, 0], rot: [0, 0, -Math.PI / 2] },
            { pos: [-0.35, 0, 0], rot: [0, 0, Math.PI / 2] },
            { pos: [0, 0, 0.35], rot: [Math.PI / 2, 0, 0] },
            { pos: [0, 0, -0.35], rot: [-Math.PI / 2, 0, 0] }
        ];

        directions.forEach((d) => {
            const arrow = new Mesh(sharedGeometries.arrow, arrowMat);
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
        this.helperMap.set(light.name, { group: helperGroup, line });
    }

    _syncHelperColor(light, color) {
        const helperData = this.helperMap.get(light.name);
        if (helperData) {
            helperData.group.children.forEach((child) => {
                if (child.material && !child.userData.arrows && child.material.visible !== false) {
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
                    helper.children.forEach((child) => {
                        if (child.material && !child.userData.arrows) {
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
        }
        this.helpers.forEach((helper) => {
            if (helper.userData.light) {
                helper.visible = show && helper.userData.light.visible;
            }
        });
        if (this.onChange) this.onChange();
    }

    loadPreset(preset) {
        this.clearLights();
        (preset.lights || []).forEach((lightConfig) => {
            this.createLight(lightConfig);
        });
        if (this.onChange) this.onChange();
    }

    _rekeyLight(oldKey, newKey, config) {
        const light = this.lightObjects.get(oldKey);
        if (!light) return;
        this.lightObjects.delete(oldKey);
        light.name = newKey;
        light.userData.key = newKey;
        light.userData.config = config;
        light.userData.displayName = config.name;
        light.userData.originalPosition = {
            x: config.position.x,
            y: config.position.y,
            z: config.position.z
        };
        light.userData.enabled = config.enabled !== false;
        light.visible = config.enabled !== false;
        this.lightObjects.set(newKey, light);

        const helperData = this.helperMap.get(oldKey);
        if (helperData) {
            this.helperMap.delete(oldKey);
            this.helperMap.set(newKey, helperData);
        }
    }

    /**
     * Smoothly transition lights to a new preset over durationMs.
     * Falls back to synchronous loadPreset when durationMs <= 0 or no active lights exist.
     */
    transitionToPreset(preset, durationMs = 450) {
        const targetConfigs = preset?.lights || [];
        if (durationMs <= 0 || this.lights.length === 0 || targetConfigs.length === 0) {
            this.loadPreset(preset);
            return;
        }

        const compatibleBucket = (type) => {
            if (type === 'rim' || type === 'back') return 'rim_back';
            return type;
        };

        const available = [...this.lights];
        const matchedEntries = [];

        // Pass 1: exact ID match; Pass 2: compatible type match
        const targetToOld = new Map();
        targetConfigs.forEach((cfg, idx) => {
            const key =
                cfg.id || (typeof cfg.name === 'string' ? cfg.name : valueForLang(cfg.name, 'es'));
            const exactIdx = available.findIndex((l) => l.name === key);
            if (exactIdx !== -1) {
                targetToOld.set(idx, available.splice(exactIdx, 1)[0]);
            }
        });
        targetConfigs.forEach((cfg, idx) => {
            if (targetToOld.has(idx)) return;
            const bucket = compatibleBucket(cfg.type);
            const typeIdx = available.findIndex(
                (l) => compatibleBucket(l.userData.type) === bucket
            );
            if (typeIdx !== -1) {
                targetToOld.set(idx, available.splice(typeIdx, 1)[0]);
            }
        });

        // Remove unmatched leftover lights
        available.forEach((leftover) => {
            this.removeLight(leftover.name);
        });

        targetConfigs.forEach((cfg, idx) => {
            const key =
                cfg.id || (typeof cfg.name === 'string' ? cfg.name : valueForLang(cfg.name, 'es'));
            const existing = targetToOld.get(idx);

            if (existing) {
                if (existing.name !== key) {
                    this._rekeyLight(existing.name, key, cfg);
                } else {
                    existing.userData.config = cfg;
                    existing.userData.displayName = cfg.name;
                    existing.userData.originalPosition = { ...cfg.position };
                    existing.userData.enabled = cfg.enabled !== false;
                    existing.visible = cfg.enabled !== false;
                }

                matchedEntries.push({
                    light: existing,
                    fromColor: existing.color.clone(),
                    toColor: new Color(cfg.color),
                    fromIntensity: existing.intensity,
                    toIntensity: cfg.intensity,
                    fromPosition: existing.position.clone(),
                    toPosition: new Vector3(cfg.position.x, cfg.position.y, cfg.position.z),
                    targetConfig: cfg
                });
            } else {
                const created = this.createLight({ ...cfg, intensity: 0 });
                created.userData.config = cfg;
                matchedEntries.push({
                    light: created,
                    fromColor: new Color(cfg.color),
                    toColor: new Color(cfg.color),
                    fromIntensity: 0,
                    toIntensity: cfg.intensity,
                    fromPosition: new Vector3(cfg.position.x, cfg.position.y, cfg.position.z),
                    toPosition: new Vector3(cfg.position.x, cfg.position.y, cfg.position.z),
                    targetConfig: cfg
                });
            }
        });

        this._transitionState = {
            elapsedMs: 0,
            durationMs,
            entries: matchedEntries
        };
        this.isTransitioning = true;
        if (this.onChange) this.onChange();
    }

    /**
     * Advance active light transition by dt seconds.
     * @param {number} dt Delta time in seconds
     * @returns {boolean} True if still transitioning
     */
    updateTransition(dt) {
        if (!this.isTransitioning || !this._transitionState) return false;
        const safeDt = Math.max(Number(dt) || 0, 0);
        this._transitionState.elapsedMs += safeDt * 1000;

        const rawT = Math.min(
            1,
            this._transitionState.elapsedMs / this._transitionState.durationMs
        );
        const eased = easeOutCubic(rawT);

        for (const entry of this._transitionState.entries) {
            const {
                light,
                fromColor,
                toColor,
                fromIntensity,
                toIntensity,
                fromPosition,
                toPosition
            } = entry;
            light.color.copy(fromColor).lerp(toColor, eased);
            light.intensity = MathUtils.lerp(fromIntensity, toIntensity, eased);
            light.position.copy(fromPosition).lerp(toPosition, eased);
            this._syncHelperColor(light, light.color);
        }

        this.updateHelpers();

        if (rawT >= 1) {
            this.isTransitioning = false;
            this._transitionState = null;
            return false;
        }
        return true;
    }

    update(dt) {
        return this.updateTransition(dt);
    }

    getLight(name) {
        return this.lightObjects.get(name);
    }

    updateLightIntensity(name, intensity) {
        const light = this.getLight(name);
        if (light) {
            light.intensity = intensity;
            if (light.userData.config) {
                light.userData.config.intensity = intensity;
            }
            if (this.onChange) this.onChange();
        }
    }

    updateLightColor(name, color) {
        const light = this.getLight(name);
        if (light) {
            light.color.set(color);
            if (light.userData.config) {
                light.userData.config.color = color;
            }
            this._syncHelperColor(light, color);
            if (this.onChange) this.onChange();
        }
    }

    updateLightPosition(name, axis, value) {
        const light = this.getLight(name);
        if (light) {
            light.position[axis] = value;
            if (light.userData.config?.position) {
                light.userData.config.position[axis] = value;
            }
            this.updateHelpers();
            if (this.onChange) this.onChange();
        }
    }

    toggleLight(name, enabled) {
        const light = this.getLight(name);
        if (light) {
            light.visible = enabled;
            light.userData.enabled = enabled;
            if (light.userData.config) {
                light.userData.config.enabled = enabled;
            }
            this.updateHelpers();
            if (this.onChange) this.onChange();
        }
    }

    setAmbientLight(light) {
        this.ambientLight = light;
        if (this.onChange) this.onChange();
    }

    updateAmbientIntensity(intensity) {
        if (this.ambientLight) {
            this.ambientLight.intensity = intensity;
            if (this.onChange) this.onChange();
        }
    }

    getLights() {
        return this.lights;
    }

    dispose() {
        this.endDrag();
        if (this._dragTimeout) {
            clearTimeout(this._dragTimeout);
            this._dragTimeout = null;
        }
        this._teardownDragControls();
        this.clearLights();
    }
}
