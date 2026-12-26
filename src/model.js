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
import { localizeValue, resolveAppUrl } from './runtime.js';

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
    const disposedMaterials = new Set();
    const disposedTextures = new Set();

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
    return resolveAppUrl(relativePath, baseUrl);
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
const MAX_BUFFER_CACHE_ENTRIES = 7;

function extractBasePath(url) {
    if (typeof url !== 'string') return '';
    const lastSlash = url.lastIndexOf('/');
    return lastSlash === -1 ? '' : url.slice(0, lastSlash + 1);
}

function localizeModelEntry(model, lang) {
    return {
        ...model,
        path: resolveAssetUrl(model.path),
        thumbnail: resolveAssetUrl(model.thumbnail),
        name: localizeValue(model.name, lang, { preserveUnknown: true }),
        description: localizeValue(model.description, lang, { preserveUnknown: true })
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
        this._bufferCache = new Map();
        this._inflightFetches = new Map();
        this._maxCacheEntries =
            typeof options.maxCacheEntries === 'number' && options.maxCacheEntries > 0
                ? Math.floor(options.maxCacheEntries)
                : MAX_BUFFER_CACHE_ENTRIES;
        this._fetch =
            typeof options.fetch === 'function'
                ? options.fetch
                : typeof fetch === 'function'
                  ? (...args) => fetch(...args)
                  : null;

        this.scene.add(this.modelGroup);
        this.createBase();
        if (options.autoLoad !== false) {
            this.loadModel('head');
        }
    }

    _canUseBufferCache() {
        return typeof this.loader?.parse === 'function' && typeof this._fetch === 'function';
    }

    _getCachedBuffer(modelId) {
        if (!this._bufferCache.has(modelId)) return null;
        const buf = this._bufferCache.get(modelId);
        // Refresh LRU order
        this._bufferCache.delete(modelId);
        this._bufferCache.set(modelId, buf);
        return buf;
    }

    _putBufferCache(modelId, arrayBuffer) {
        if (!arrayBuffer) return;
        if (this._bufferCache.has(modelId)) {
            this._bufferCache.delete(modelId);
        } else {
            while (this._bufferCache.size >= this._maxCacheEntries) {
                const oldestKey = this._bufferCache.keys().next().value;
                this._bufferCache.delete(oldestKey);
            }
        }
        this._bufferCache.set(modelId, arrayBuffer);
    }

    _fetchModelBuffer(modelId, config) {
        const cached = this._getCachedBuffer(modelId);
        if (cached) {
            return Promise.resolve(cached);
        }
        const inflight = this._inflightFetches.get(modelId);
        if (inflight) {
            return inflight;
        }
        if (MeshoptDecoder?.ready && typeof MeshoptDecoder.ready.catch === 'function') {
            MeshoptDecoder.ready.catch(() => {});
        }
        const url = resolveAssetUrl(config.path);
        const promise = Promise.resolve()
            .then(() => this._fetch(url))
            .then((res) => {
                if (!res || !res.ok) {
                    throw new Error(`HTTP ${res?.status ?? 'error'} loading ${url}`);
                }
                return res.arrayBuffer();
            })
            .then((buf) => {
                this._inflightFetches.delete(modelId);
                this._putBufferCache(modelId, buf);
                return buf;
            })
            .catch((err) => {
                this._inflightFetches.delete(modelId);
                throw err;
            });

        this._inflightFetches.set(modelId, promise);
        return promise;
    }

    preloadModel(modelId) {
        const config = MODEL_REGISTRY.find((m) => m.id === modelId);
        if (!config || !this._canUseBufferCache()) {
            return Promise.resolve(null);
        }
        return this._fetchModelBuffer(modelId, config).catch(() => null);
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

        const useCache = this._canUseBufferCache();
        const cachedBuffer = useCache ? this._getCachedBuffer(modelId) : null;

        if (loading && !cachedBuffer) {
            loading.classList.remove('hidden');
        }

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

        const onLoadSuccess = (gltf) => {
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

            const replacedMaterials = new Map();
            const boostedMaterials = new Set();
            const materialsToDispose = [];
            const retainedTextures = new Set();

            head.traverse((child) => {
                if (child.isMesh) {
                    child.castShadow = true;
                    child.receiveShadow = true;

                    if (!config.preserveMaterial) {
                        const orig = child.material;
                        const firstOrig = Array.isArray(orig) ? orig[0] : orig;
                        if (firstOrig && replacedMaterials.has(firstOrig)) {
                            child.material = replacedMaterials.get(firstOrig);
                        } else {
                            const retainedMap = firstOrig?.map || null;
                            const retainedNormal = firstOrig?.normalMap || null;
                            if (retainedMap) retainedTextures.add(retainedMap);
                            if (retainedNormal) retainedTextures.add(retainedNormal);

                            const replacement = new MeshStandardMaterial({
                                color: config.skinColor,
                                roughness: 0.5,
                                metalness: 0.0,
                                map: retainedMap,
                                normalMap: retainedNormal,
                                normalScale: matNormalScale
                            });
                            if (firstOrig) {
                                replacedMaterials.set(firstOrig, replacement);
                            }
                            child.material = replacement;
                        }

                        if (Array.isArray(orig)) {
                            for (const m of orig) {
                                if (m) materialsToDispose.push(m);
                            }
                        } else if (orig) {
                            materialsToDispose.push(orig);
                        }
                    } else if (config.materialBoost) {
                        const mats = Array.isArray(child.material)
                            ? child.material
                            : [child.material];
                        mats.forEach((mat) => {
                            if (!mat || boostedMaterials.has(mat)) return;
                            boostedMaterials.add(mat);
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

            if (materialsToDispose.length > 0) {
                disposeMaterial(materialsToDispose, retainedTextures);
            }

            this.modelGroup.add(head);
            this.currentHead = head;
            this.currentModelId = modelId;
            this.isLoading = false;

            if (loading) loading.classList.add('hidden');
            appEvents.emit('modelLoaded', { modelId });
            appEvents.emit('requestRender');
        };

        const onLoadError = (error) => {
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
        };

        const url = resolveAssetUrl(config.path);
        const basePath = extractBasePath(url);

        const parseBuffer = (buf) => {
            if (requestId !== this.pendingRequestId) return;
            try {
                this.loader.parse(buf.slice(0), basePath, onLoadSuccess, onLoadError);
            } catch (error) {
                onLoadError(error);
            }
        };

        if (cachedBuffer) {
            parseBuffer(cachedBuffer);
        } else if (useCache) {
            this._fetchModelBuffer(modelId, config).then(parseBuffer, onLoadError);
        } else {
            this.loader.load(url, onLoadSuccess, null, onLoadError);
        }
    }

    getModelGroup() {
        return this.modelGroup;
    }

    dispose() {
        ++this.pendingRequestId;
        this.isLoading = false;
        this._removePlaceholder();

        if (this.currentHead) {
            this.modelGroup.remove(this.currentHead);
            disposeObject3D(this.currentHead);
            this.currentHead = null;
        }
        if (this.baseDisk) {
            this.modelGroup.remove(this.baseDisk);
            disposeObject3D(this.baseDisk);
            this.baseDisk = null;
        }
        if (this.bustCylinder) {
            this.modelGroup.remove(this.bustCylinder);
            disposeObject3D(this.bustCylinder);
            this.bustCylinder = null;
        }
        if (this.modelGroup && this.scene) {
            this.scene.remove(this.modelGroup);
        }

        this._bufferCache.clear();
        this._inflightFetches.clear();
        this.currentModelId = null;
    }
}

// Singleton
let modelManager = null;

export function createPortraitModel(scene, options = {}) {
    if (modelManager) {
        modelManager.dispose();
    }
    modelManager = new ModelManager(scene, options);
    return modelManager.getModelGroup();
}

export function switchModel(modelId) {
    if (modelManager) modelManager.loadModel(modelId);
}

export function preloadModel(modelId) {
    return modelManager ? modelManager.preloadModel(modelId) : Promise.resolve(null);
}

export function createEnvironment(scene) {
    const defaultColor = 0x080810; // Match initial Studio darkroom background & UI swatch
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

export function disposeEnvironment(scene, environment) {
    if (!environment) return;
    if (environment.backdrop) {
        scene?.remove?.(environment.backdrop);
        disposeObject3D(environment.backdrop);
    }
    if (environment.ground) {
        scene?.remove?.(environment.ground);
        disposeObject3D(environment.ground);
    }
    if (environment.ambientLight) {
        scene?.remove?.(environment.ambientLight);
        environment.ambientLight.dispose?.();
    }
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
        name: localizeValue(preset.name, lang, { preserveUnknown: true })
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
