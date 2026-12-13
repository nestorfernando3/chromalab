import {
    Group,
    MeshStandardMaterial,
    Mesh,
    CylinderGeometry,
    SphereGeometry,
    Color,
    BackSide,
    CircleGeometry,
    AmbientLight,
    FogExp2,
    Vector2
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { appEvents } from './utils/events.js';
import { DEFAULT_LANGUAGE, normalizeLanguage } from './runtime.js';

export const TEXTURE_MAP_KEYS = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'emissiveMap',
    'alphaMap',
    'bumpMap',
    'displacementMap',
    'envMap',
    'lightMap',
    'clearcoatMap',
    'clearcoatNormalMap',
    'clearcoatRoughnessMap',
    'sheenColorMap',
    'specularMap'
];

export function disposeMaterial(material, retainTextures = new Set()) {
    if (!material) return;
    const mats = Array.isArray(material) ? material : [material];
    mats.forEach((mat) => {
        if (!mat) return;
        for (const key of TEXTURE_MAP_KEYS) {
            const tex = mat[key];
            if (tex && typeof tex.dispose === 'function' && !retainTextures.has(tex)) {
                tex.dispose();
            }
        }
        if (typeof mat.dispose === 'function') {
            mat.dispose();
        }
    });
}

export function disposeObject3D(
    root,
    { retainTextures = new Set(), ignoreGeometries = new Set() } = {}
) {
    if (!root) return;
    const disposedGeometries = new Set();
    const disposedMaterials = new Set();
    const disposedTextures = new Set();

    const disposeNode = (node) => {
        if (!node) return;
        if (
            node.geometry &&
            typeof node.geometry.dispose === 'function' &&
            !ignoreGeometries.has(node.geometry) &&
            !disposedGeometries.has(node.geometry)
        ) {
            disposedGeometries.add(node.geometry);
            node.geometry.dispose();
        }

        if (node.material) {
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            for (const mat of mats) {
                if (!mat || disposedMaterials.has(mat)) continue;
                disposedMaterials.add(mat);
                for (const key of TEXTURE_MAP_KEYS) {
                    const tex = mat[key];
                    if (
                        tex &&
                        typeof tex.dispose === 'function' &&
                        !retainTextures.has(tex) &&
                        !disposedTextures.has(tex)
                    ) {
                        disposedTextures.add(tex);
                        tex.dispose();
                    }
                }
                if (typeof mat.dispose === 'function') {
                    mat.dispose();
                }
            }
        }
    };

    if (typeof root.traverse === 'function') {
        root.traverse(disposeNode);
    } else {
        const visit = (node) => {
            if (!node) return;
            disposeNode(node);
            if (Array.isArray(node.children)) {
                for (const child of node.children) {
                    visit(child);
                }
            }
        };
        visit(root);
    }
}

export function resolveAssetUrl(relativePath, baseUrl = undefined) {
    if (!relativePath || typeof relativePath !== 'string') return relativePath;
    if (/^(?:[a-z]+:)?\/\//i.test(relativePath) || /^(?:data|blob):/i.test(relativePath)) {
        return relativePath;
    }
    const fallbackBase =
        typeof window !== 'undefined' && import.meta.env?.BASE_URL
            ? import.meta.env.BASE_URL
            : './';
    const rawBase =
        baseUrl === undefined
            ? fallbackBase
            : typeof baseUrl === 'string' && baseUrl.trim().length > 0
              ? baseUrl.trim()
              : './';
    const safeBase = typeof rawBase === 'string' && rawBase.length > 0 ? rawBase : './';
    const normalizedBase = safeBase.endsWith('/') ? safeBase : `${safeBase}/`;
    const cleanPath = relativePath.replace(/^(?:\.\/|\/)+/, '');
    return `${normalizedBase}${cleanPath}`;
}

// ====== Model registry — Meshopt + WebP optimized GLBs ======
export const MODEL_REGISTRY = [
    {
        id: 'head',
        name: { es: 'Rostro Humano', en: 'Human Face' },
        icon: '🧑',
        path: './models/head.glb',
        thumbnail: './thumbnails/models/head.webp',
        scale: 0.26,
        positionY: 1.6,
        skinColor: 0xd4a574,
        hideBase: false,
        preserveMaterial: false,
        description: { es: 'Modelo escaneo 3D de rostro humano', en: '3D scanned human face model' }
    },
    {
        id: 'marble_bust',
        name: { es: 'Busto Mármol', en: 'Marble Bust' },
        icon: '🏛️',
        path: './models/marble_bust.glb',
        thumbnail: './thumbnails/models/marble_bust.webp',
        scale: 4.0,
        positionY: 0.0,
        hideBase: true,
        preserveMaterial: true,
        description: {
            es: 'Busto clásico de mármol — Poly Haven CC0',
            en: 'Classic marble bust - Poly Haven CC0'
        }
    },
    {
        id: 'nefertiti',
        name: { es: 'Nefertiti', en: 'Nefertiti' },
        icon: '👑',
        path: './models/female_head.glb',
        thumbnail: './thumbnails/models/female_head.webp',
        scale: 0.07,
        positionY: 0.25,
        hideBase: true,
        preserveMaterial: true,
        materialBoost: true,
        description: { es: 'Busto de Nefertiti', en: 'Nefertiti bust' }
    },
    {
        id: 'croissant',
        name: { es: 'Croissant', en: 'Croissant' },
        icon: '🥐',
        path: './models/croissant.glb',
        thumbnail: './thumbnails/models/croissant.webp',
        scale: 12.0,
        positionY: 1.05,
        hideBase: false,
        preserveMaterial: true,
        description: {
            es: 'Croissant — iluminación de producto / Poly Haven CC0',
            en: 'Croissant - product lighting / Poly Haven CC0'
        }
    },
    {
        id: 'duck',
        name: { es: 'Pato de Goma', en: 'Rubber Duck' },
        icon: '🦆',
        path: './models/rubber_duck_toy.glb',
        thumbnail: './thumbnails/models/rubber_duck_toy.webp',
        scale: 4.5,
        positionY: 1.05,
        hideBase: false,
        preserveMaterial: true,
        description: {
            es: 'Pato de goma — iluminación de producto / Poly Haven CC0',
            en: 'Rubber duck - product lighting / Poly Haven CC0'
        }
    },
    {
        id: 'oklch_solid',
        name: { es: 'Sólido OKLCH / Munsell', en: 'OKLCH / Munsell Solid' },
        icon: '🟣',
        path: './models/oklch_solid.glb',
        thumbnail: './thumbnails/models/oklch_solid.webp',
        scale: 0.95,
        positionY: 1.05,
        hideBase: false,
        preserveMaterial: true,
        description: {
            es: 'Sólido perceptual 3D de matiz, croma y luminosidad OKLCH',
            en: '3D perceptual OKLCH hue, chroma, and lightness solid'
        }
    },
    {
        id: 'studio_still_life',
        name: { es: 'Bodegón de Estudio', en: 'Studio Still Life' },
        icon: '🏺',
        path: './models/studio_still_life.glb',
        thumbnail: './thumbnails/models/studio_still_life.webp',
        scale: 1.25,
        positionY: 0.0,
        hideBase: true,
        preserveMaterial: true,
        description: {
            es: 'Esfera mate, cilindro metálico cepillado y paño de estudio con AO',
            en: 'Matte sphere, brushed metal cylinder, and draped studio cloth with AO'
        }
    }
];

const matNormalScale = new Vector2(0.8, 0.8);

function localizeValue(value, lang) {
    const normalized = normalizeLanguage(lang);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        return value[normalized] || value[DEFAULT_LANGUAGE] || value.en || value.es || value;
    }
    return value;
}

function localizeModelEntry(model, lang) {
    return {
        ...model,
        path: resolveAssetUrl(model.path),
        thumbnail: resolveAssetUrl(model.thumbnail),
        name: localizeValue(model.name, lang),
        description: localizeValue(model.description, lang)
    };
}

export function getModelRegistry(lang = null) {
    return lang ? MODEL_REGISTRY.map((model) => localizeModelEntry(model, lang)) : MODEL_REGISTRY;
}

export class ModelManager {
    constructor(scene, options = {}) {
        this.scene = scene;
        this.loader = new GLTFLoader();
        this.loader.setMeshoptDecoder(MeshoptDecoder);
        this.modelGroup = new Group();
        this.currentHead = null;
        this.currentModelId = null;
        this.isLoading = false;
        this.pendingRequestId = 0;
        this.baseDisk = null;
        this.bustCylinder = null;

        this.scene.add(this.modelGroup);
        this.createBase();
        if (options.autoLoad !== false) {
            this.loadModel('head');
        }
    }

    createBase() {
        const baseMat = new MeshStandardMaterial({
            color: 0x1a1a2e,
            roughness: 0.9,
            metalness: 0.1
        });
        this.baseDisk = new Mesh(new CylinderGeometry(0.6, 0.7, 0.25, 32), baseMat);
        this.baseDisk.position.y = 0.125;
        this.baseDisk.receiveShadow = true;
        this.modelGroup.add(this.baseDisk);

        const bustMat = new MeshStandardMaterial({
            color: 0x2c3e50,
            roughness: 0.7,
            metalness: 0.1
        });
        this.bustCylinder = new Mesh(new CylinderGeometry(0.35, 0.5, 0.8, 24), bustMat);
        this.bustCylinder.position.y = 0.65;
        this.bustCylinder.castShadow = true;
        this.bustCylinder.receiveShadow = true;
        this.modelGroup.add(this.bustCylinder);

        this.modelGroup.rotation.y = Math.PI / 16;
    }

    _removePlaceholder() {
        const ph = this.modelGroup.getObjectByName('placeholder');
        if (ph) {
            this.modelGroup.remove(ph);
            disposeObject3D(ph);
        }
    }

    loadModel(modelId) {
        const config = MODEL_REGISTRY.find((m) => m.id === modelId);
        if (!config) return;

        const loading = typeof document !== 'undefined' ? document.getElementById('loading') : null;

        if (modelId === this.currentModelId && this.currentHead) {
            if (this.isLoading) {
                ++this.pendingRequestId;
                this.isLoading = false;
                this._removePlaceholder();
                if (loading) loading.classList.add('hidden');
                appEvents.emit('requestRender');
            }
            return;
        }

        const requestId = ++this.pendingRequestId;
        this.isLoading = true;

        if (loading) loading.classList.remove('hidden');

        // Keep currentHead intact while replacement loads; only show wireframe placeholder when stage is empty
        if (!this.currentHead) {
            if (this.bustCylinder) this.bustCylinder.visible = !config.hideBase;
            if (this.baseDisk) this.baseDisk.visible = !config.hideBase;
            this._removePlaceholder();

            const placeholder = new Mesh(
                new SphereGeometry(0.4, 16, 16),
                new MeshStandardMaterial({ color: 0x444455, wireframe: true })
            );
            placeholder.position.y = config.positionY;
            placeholder.name = 'placeholder';
            this.modelGroup.add(placeholder);
            appEvents.emit('requestRender');
        }

        this.loader.load(
            resolveAssetUrl(config.path),
            (gltf) => {
                // Abort and dispose stale async loads when user switched quickly
                if (requestId !== this.pendingRequestId) {
                    disposeObject3D(gltf.scene);
                    return;
                }

                const head = gltf.scene;
                this._removePlaceholder();

                if (this.currentHead) {
                    this.modelGroup.remove(this.currentHead);
                    disposeObject3D(this.currentHead);
                    this.currentHead = null;
                }

                if (this.bustCylinder) this.bustCylinder.visible = !config.hideBase;
                if (this.baseDisk) this.baseDisk.visible = !config.hideBase;

                head.scale.set(config.scale, config.scale, config.scale);
                head.position.set(0, config.positionY, 0);
                head.rotation.y = 0;

                head.traverse((child) => {
                    if (child.isMesh) {
                        child.castShadow = true;
                        child.receiveShadow = true;

                        if (!config.preserveMaterial) {
                            const orig = child.material;
                            const firstOrig = Array.isArray(orig) ? orig[0] : orig;
                            const retainedMap = firstOrig?.map || null;
                            const retainedNormal = firstOrig?.normalMap || null;
                            const retainSet = new Set();
                            if (retainedMap) retainSet.add(retainedMap);
                            if (retainedNormal) retainSet.add(retainedNormal);

                            child.material = new MeshStandardMaterial({
                                color: config.skinColor,
                                roughness: 0.5,
                                metalness: 0.0,
                                map: retainedMap,
                                normalMap: retainedNormal,
                                normalScale: matNormalScale
                            });

                            disposeMaterial(orig, retainSet);
                        } else if (config.materialBoost) {
                            const mats = Array.isArray(child.material)
                                ? child.material
                                : [child.material];
                            mats.forEach((mat) => {
                                if (!mat) return;
                                if ('roughness' in mat) mat.roughness = 0.25;
                                if ('emissive' in mat) {
                                    mat.emissive = new Color(0x261808);
                                    mat.emissiveIntensity = 0.6;
                                }
                                if ('color' in mat && mat.color) {
                                    mat.color.multiplyScalar(1.4);
                                }
                                mat.needsUpdate = true;
                            });
                        }
                    }
                });

                this.modelGroup.add(head);
                this.currentHead = head;
                this.currentModelId = modelId;
                this.isLoading = false;

                if (loading) loading.classList.add('hidden');
                appEvents.emit('requestRender');
            },
            null,
            (error) => {
                if (requestId !== this.pendingRequestId) return;
                console.error('Error loading model:', error);
                this.isLoading = false;
                this._removePlaceholder();
                if (loading) loading.classList.add('hidden');
                appEvents.emit('requestRender');
                appEvents.emit('modelLoadError', {
                    modelId,
                    previousModelId: this.currentModelId,
                    error
                });
            }
        );
    }

    getModelGroup() {
        return this.modelGroup;
    }
}

// Singleton
let modelManager = null;

export function createPortraitModel(scene) {
    modelManager = new ModelManager(scene);
    return modelManager.getModelGroup();
}

export function getModelManager() {
    return modelManager;
}

export function switchModel(modelId) {
    if (modelManager) modelManager.loadModel(modelId);
}

// kept for preset compatibility
export function switchModelForLighting() {
    return Promise.resolve();
}

export function createEnvironment(scene) {
    const defaultColor = 0x737373; // 18% gray
    const envRoughness = 0.98;

    const cycGeo = new CylinderGeometry(15, 15, 20, 48, 1, true, Math.PI * 0.5, Math.PI);
    const cycMat = new MeshStandardMaterial({
        color: defaultColor,
        roughness: envRoughness,
        metalness: 0.05,
        side: BackSide
    });

    const backdrop = new Mesh(cycGeo, cycMat);
    backdrop.position.set(0, 5, 5);
    backdrop.receiveShadow = true;
    scene.add(backdrop);

    const groundGeo = new CircleGeometry(15, 64);
    const groundMat = new MeshStandardMaterial({
        color: defaultColor,
        roughness: envRoughness,
        metalness: 0.05
    });
    const ground = new Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    ground.receiveShadow = true;
    scene.add(ground);

    const ambientLight = new AmbientLight(0x404060, 0.5);
    scene.add(ambientLight);

    return { ground, backdrop, ambientLight };
}

export const BACKGROUND_PRESETS = [
    { name: { es: 'Negro', en: 'Black' }, color: '#080810' },
    { name: { es: 'Gris 18%', en: '18% Gray' }, color: '#737373' },
    { name: { es: 'Blanco', en: 'White' }, color: '#e0e0e0' },
    { name: { es: 'Azul', en: 'Blue' }, color: '#1a3a5c' },
    { name: { es: 'Verde', en: 'Green' }, color: '#1a4a2a' },
    { name: { es: 'Rojo', en: 'Red' }, color: '#5c1a1a' }
];

export function getBackgroundPresets(lang = null) {
    if (!lang) return BACKGROUND_PRESETS;
    return BACKGROUND_PRESETS.map((preset) => ({
        ...preset,
        name: localizeValue(preset.name, lang)
    }));
}

export function setBackdropColor(scene, environment, colorHex) {
    if (scene.background?.isColor) {
        scene.background.set(colorHex);
    } else {
        scene.background = new Color(colorHex);
    }

    if (scene.fog?.color?.isColor) {
        scene.fog.color.set(colorHex);
    } else {
        scene.fog = new FogExp2(colorHex, 0.04);
    }

    if (environment?.backdrop?.material?.color) {
        environment.backdrop.material.color.set(colorHex);
    }
    if (environment?.ground?.material?.color) {
        environment.ground.material.color.set(colorHex);
    }
    appEvents.emit('requestRender');
}
