/**
 * Texturas procedurales y PBR del apartamento (CanvasTexture + DataTexture fallback + WebP async).
 *
 * - En Node/Vitest (`typeof document === 'undefined'`): devuelve DataTexture 1x1 ligeros
 *   para que `buildApartment(new THREE.Scene())` y `createCityscape()` funcionen sin DOM.
 * - En navegador: crea placeholders CanvasTexture inmediatos (incluyendo diagrama óptico/espectral
 *   en la pizarra) y actualiza de forma asíncrona los mapas PBR desde `./textures/apartment/*.webp`,
 *   invocando `onTextureReady?.()` al decodificar y degradando silenciosamente si está offline.
 */
import {
    CanvasTexture,
    DataTexture,
    TextureLoader,
    SRGBColorSpace,
    NoColorSpace,
    RepeatWrapping,
    ClampToEdgeWrapping,
    EquirectangularReflectionMapping,
    RGBAFormat,
    PMREMGenerator,
    Scene,
    Mesh,
    BoxGeometry,
    PlaneGeometry,
    CircleGeometry,
    MeshBasicMaterial,
    BackSide,
    Color
} from 'three';
import { mulberry32 } from '../utils/math.js';
import { resolveAppUrl } from '../runtime.js';

function isNodeLikeEnv() {
    return typeof document === 'undefined';
}

const cache = new Map();
const webpCache = new Map();
const inFlightWebp = new Map();
let sharedTextureLoader = null;

function getTextureLoader() {
    if (!sharedTextureLoader) {
        sharedTextureLoader = new TextureLoader();
    }
    return sharedTextureLoader;
}

export function resolveApartmentTextureUrl(filename, baseUrl) {
    const rawFile = String(filename ?? '').trim();
    if (/^(?:https?:\/\/|\/\/[^/]|data:|blob:)/i.test(rawFile)) {
        return rawFile;
    }
    const cleanFile = rawFile.replace(/^(?:\.\/|\/)+/, '');
    const resolvedBase = arguments.length >= 2 ? (baseUrl ?? '') : undefined;
    return resolveAppUrl(`textures/apartment/${cleanFile}`, resolvedBase);
}

function disposeAndEvictProceduralTexture(cacheKey, tex) {
    if (!tex) return;
    if (cache.get(cacheKey) === tex) {
        cache.delete(cacheKey);
    }
    if (typeof tex.dispose === 'function') {
        tex.dispose();
    }
}

export function disposeApartmentTextures() {
    for (const tex of cache.values()) {
        if (typeof tex?.dispose === 'function') tex.dispose();
    }
    cache.clear();
    for (const tex of webpCache.values()) {
        if (typeof tex?.dispose === 'function') tex.dispose();
    }
    webpCache.clear();
    inFlightWebp.clear();
    sharedTextureLoader = null;
}

function cached(key, factory) {
    if (!cache.has(key)) cache.set(key, factory());
    return cache.get(key);
}

function makeDataTextureStub({
    r = 128,
    g = 128,
    b = 128,
    a = 255,
    repeat = false,
    repeatX = 1,
    repeatY = 1,
    colorSpace = SRGBColorSpace
} = {}) {
    const data = new Uint8Array([r, g, b, a]);
    const texture = new DataTexture(data, 1, 1, RGBAFormat);
    texture.colorSpace = colorSpace;
    if (repeat) {
        texture.wrapS = RepeatWrapping;
        texture.wrapT = RepeatWrapping;
        texture.repeat.set(repeatX, repeatY);
    }
    texture.needsUpdate = true;
    return texture;
}

function makeCanvas(w, h) {
    if (isNodeLikeEnv()) return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    let ctx = null;
    try {
        ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    } catch {
        ctx = null;
    }
    if (!ctx) return null;
    return { canvas, ctx };
}

function toTexture(canvas, { repeat = false, colorSpace = SRGBColorSpace, anisotropy = 8 } = {}) {
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = colorSpace;
    texture.anisotropy = anisotropy;
    if (repeat) {
        texture.wrapS = RepeatWrapping;
        texture.wrapT = RepeatWrapping;
    }
    return texture;
}

// ── Tela tejida fina (tapicería arquitectónica) ─────────────────────────
export function createFabricTexture(base = '#6f4a2e', variation = 7) {
    const key = `fabric:${base}:${variation}`;
    return cached(key, () => {
        const surface = makeCanvas(256, 256);
        if (!surface) {
            return makeDataTextureStub({ r: 111, g: 74, b: 46, repeat: true });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(1234);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, 256, 256);
        const img = ctx.getImageData(0, 0, 256, 256);
        const amp = Math.max(4, variation * 1.45);
        for (let y = 0; y < 256; y++) {
            const weftTone = ((y & 3) < 2 ? 1 : -1) * (amp * 0.25);
            for (let x = 0; x < 256; x++) {
                const twill = ((x + y) & 3) < 2 ? 1 : -1;
                const weave = twill * (amp * 0.35) + weftTone;
                const grain = (rand() - 0.5) * amp;
                const delta = weave + grain;
                const i = (y * 256 + x) * 4;
                img.data[i] = Math.max(0, Math.min(255, img.data[i] + delta));
                img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + delta));
                img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + delta));
            }
        }
        ctx.putImageData(img, 0, 0);
        // Sutiles hilos slub de lino/bouclé
        for (let y = 0; y < 256; y += 6) {
            ctx.fillStyle = rand() < 0.5 ? 'rgba(255,248,238,0.035)' : 'rgba(18,12,8,0.045)';
            ctx.fillRect(0, y, 256, 1);
        }
        const tex = toTexture(canvas, { repeat: true });
        tex.repeat.set(3, 3);
        return tex;
    });
}

// ── Suelo de tablones de roble europeo (fallback procedural hasta WebP) ──
export function createFloorTexture() {
    return cached('floor', () => {
        const surface = makeCanvas(512, 512);
        if (!surface) {
            return makeDataTextureStub({
                r: 148,
                g: 112,
                b: 79,
                repeat: true,
                repeatX: 4,
                repeatY: 3
            });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(77);
        const rows = 8;
        const plankH = 512 / rows;
        const offsets = [0, 190, 360, 95, 275, 440, 140, 320];
        for (let row = 0; row < rows; row++) {
            const y = row * plankH;
            const split = offsets[row];
            for (const [x0, w] of [
                [0, split],
                [split, 512 - split]
            ]) {
                if (w <= 0) continue;
                const jitter = (rand() - 0.5) * 20;
                const r = 148 + jitter;
                const g = 112 + jitter * 0.85;
                const b = 79 + jitter * 0.7;
                ctx.fillStyle = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
                ctx.fillRect(x0, y, w, plankH);
                for (let i = 0; i < 12; i++) {
                    ctx.strokeStyle = `rgba(${Math.round(r - 28)},${Math.round(g - 24)},${Math.round(b - 18)},0.22)`;
                    ctx.lineWidth = 0.8 + rand() * 1.1;
                    const gy = y + rand() * plankH;
                    ctx.beginPath();
                    ctx.moveTo(x0, gy);
                    ctx.bezierCurveTo(x0 + w * 0.3, gy + 5, x0 + w * 0.7, gy - 5, x0 + w, gy + 2);
                    ctx.stroke();
                }
            }
            ctx.fillStyle = 'rgba(54,38,24,0.38)';
            ctx.fillRect(0, y + plankH - 1, 512, 1.2);
            ctx.fillRect(split, y, 1.2, plankH);
        }
        const texture = toTexture(canvas, { repeat: true });
        texture.repeat.set(4, 3);
        return texture;
    });
}

// ── Encimera de cocina (mármol Carrara apomazado) ───────────────────────
export function createCounterTexture() {
    return cached('counter', () => {
        const surface = makeCanvas(512, 512);
        if (!surface) {
            return makeDataTextureStub({ r: 238, g: 235, b: 229, repeat: true });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(555);
        ctx.fillStyle = '#eeebe5';
        ctx.fillRect(0, 0, 512, 512);
        // Sutiles nubes minerales translúcidas
        for (let i = 0; i < 45; i++) {
            const x = rand() * 512;
            const y = rand() * 512;
            const r = 35 + rand() * 85;
            const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
            grad.addColorStop(0, 'rgba(182,178,170,0.09)');
            grad.addColorStop(1, 'rgba(182,178,170,0)');
            ctx.fillStyle = grad;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
        // Vetas orgánicas suaves de Carrara (capas gruesa difusa + fina nítida)
        for (let i = 0; i < 8; i++) {
            const pts = [];
            let x = rand() * 512;
            let y = rand() * 512;
            pts.push([x, y]);
            const angle = -0.35 + (rand() - 0.5) * 0.5;
            for (let s = 0; s < 10; s++) {
                x += Math.cos(angle) * (36 + rand() * 28) + (rand() - 0.5) * 24;
                y += Math.sin(angle) * (36 + rand() * 28) + (rand() - 0.5) * 28;
                pts.push([x, y]);
            }
            for (const [lw, alpha] of [
                [7, 0.045],
                [2.2, 0.09],
                [0.8, 0.14]
            ]) {
                ctx.strokeStyle = `rgba(128,124,118,${alpha})`;
                ctx.lineWidth = lw;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.beginPath();
                ctx.moveTo(pts[0][0], pts[0][1]);
                for (let s = 1; s < pts.length; s++) {
                    ctx.lineTo(pts[s][0], pts[s][1]);
                }
                ctx.stroke();
            }
        }
        const tex = toTexture(canvas, { repeat: true });
        tex.repeat.set(2, 2);
        return tex;
    });
}

// ── Alfombra tejida contemporánea con textura de lana ───────────────────
export function createRugTexture() {
    return cached('rug', () => {
        const surface = makeCanvas(512, 512);
        if (!surface) {
            return makeDataTextureStub({ r: 196, g: 184, b: 164 });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(987);
        ctx.fillStyle = '#c4b8a4';
        ctx.fillRect(0, 0, 512, 512);
        const img = ctx.getImageData(0, 0, 512, 512);
        for (let y = 0; y < 512; y++) {
            const rowWeave = (y & 3) === 0 ? -9 : (y & 1) === 0 ? 5 : -2;
            for (let x = 0; x < 512; x++) {
                const colWeave = (x & 3) === 0 ? -5 : 2;
                const n = (rand() - 0.5) * 18 + rowWeave + colWeave;
                const i = (y * 512 + x) * 4;
                img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
                img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
                img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
            }
        }
        ctx.putImageData(img, 0, 0);
        // Marco doble tejido suave
        ctx.strokeStyle = 'rgba(104, 82, 58, 0.78)';
        ctx.lineWidth = 14;
        ctx.strokeRect(28, 28, 456, 456);
        ctx.strokeStyle = 'rgba(72, 56, 40, 0.65)';
        ctx.lineWidth = 3;
        ctx.strokeRect(50, 50, 412, 412);
        // Motivo geométrico kilim sutil
        ctx.strokeStyle = 'rgba(110, 86, 62, 0.42)';
        ctx.lineWidth = 3;
        for (let row = 0; row < 4; row++) {
            for (let col = 0; col < 3; col++) {
                const cx = 120 + col * 136;
                const cy = 114 + row * 94;
                ctx.beginPath();
                ctx.moveTo(cx, cy - 32);
                ctx.lineTo(cx + 42, cy);
                ctx.lineTo(cx, cy + 32);
                ctx.lineTo(cx - 42, cy);
                ctx.closePath();
                ctx.stroke();
                ctx.fillStyle = 'rgba(146, 94, 62, 0.16)';
                ctx.fill();
            }
        }
        // Sombra suave en el perímetro de la alfombra (simula espesor del ribete)
        const edgeGrad = ctx.createRadialGradient(256, 256, 175, 256, 256, 355);
        edgeGrad.addColorStop(0, 'rgba(0,0,0,0)');
        edgeGrad.addColorStop(1, 'rgba(32,24,16,0.16)');
        ctx.fillStyle = edgeGrad;
        ctx.fillRect(0, 0, 512, 512);
        return toTexture(canvas);
    });
}

// ── Micro-relieve de yeso/pintura mate arquitectónica para muros/techo ──
export function createPlasterBumpTexture() {
    return cached('plaster-bump', () => {
        const surface = makeCanvas(256, 256);
        if (!surface) {
            return makeDataTextureStub({
                r: 128,
                g: 128,
                b: 128,
                repeat: true,
                repeatX: 6,
                repeatY: 3,
                colorSpace: NoColorSpace
            });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(4099);
        const img = ctx.createImageData(256, 256);
        // Stipple fino de rodillo + ligeras ondas de yeso apomazado
        for (let y = 0; y < 256; y++) {
            for (let x = 0; x < 256; x++) {
                const macro =
                    Math.sin((x / 256) * Math.PI * 4) * Math.cos((y / 256) * Math.PI * 4) * 14 +
                    Math.sin(((x + y) / 256) * Math.PI * 6) * 9;
                const stipple = (rand() - 0.5) * 44;
                const v = Math.max(0, Math.min(255, Math.round(128 + macro + stipple)));
                const i = (y * 256 + x) * 4;
                img.data[i] = v;
                img.data[i + 1] = v;
                img.data[i + 2] = v;
                img.data[i + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        const tex = toTexture(canvas, { repeat: true, colorSpace: NoColorSpace, anisotropy: 4 });
        tex.repeat.set(6, 3);
        return tex;
    });
}

// ── Veta de madera natural para mobiliario (nogal/roble/puertas) ────────
export function createWoodGrainTexture(baseHex = '#5d4329', grainHex = '#3b2917') {
    const key = `wood-grain:${baseHex}:${grainHex}`;
    return cached(key, () => {
        const surface = makeCanvas(256, 256);
        if (!surface) {
            return makeDataTextureStub({ r: 93, g: 67, b: 41, repeat: true });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(
            baseHex.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17) >>> 0
        );
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, 256, 256);
        // Bandas longitudinales suaves de fibra de madera
        for (let i = 0; i < 64; i++) {
            const y = rand() * 256;
            const h = 1.5 + rand() * 5;
            ctx.fillStyle = grainHex;
            ctx.globalAlpha = 0.06 + rand() * 0.14;
            ctx.fillRect(0, y, 256, h);
        }
        ctx.strokeStyle = grainHex;
        for (let i = 0; i < 36; i++) {
            const y = rand() * 256;
            ctx.globalAlpha = 0.12 + rand() * 0.18;
            ctx.lineWidth = 0.7 + rand() * 1.4;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.bezierCurveTo(80, y + (rand() - 0.5) * 14, 175, y + (rand() - 0.5) * 14, 256, y);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
        const tex = toTexture(canvas, { repeat: true });
        tex.repeat.set(1.5, 1.5);
        return tex;
    });
}

// ── Salpicadero de azulejo cerámico tipo metro (subway tile) ────────────
export function createBacksplashTexture() {
    return cached('backsplash-tile', () => {
        const surface = makeCanvas(256, 256);
        if (!surface) {
            return makeDataTextureStub({ r: 230, g: 226, b: 218, repeat: true });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(8123);
        ctx.fillStyle = '#c8c3ba'; // lechada suave
        ctx.fillRect(0, 0, 256, 256);
        const rows = 8;
        const cols = 4;
        const tw = 256 / cols;
        const th = 256 / rows;
        const grout = 2;
        for (let r = 0; r < rows; r++) {
            const offset = (r % 2) * (tw / 2);
            for (let c = -1; c <= cols; c++) {
                const x = c * tw + offset;
                const y = r * th;
                const shade = Math.round(234 + (rand() - 0.5) * 9);
                ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 5})`;
                ctx.fillRect(x + grout, y + grout, tw - grout * 2, th - grout * 2);
                // Sutil reflejo superior biselado
                ctx.fillStyle = 'rgba(255,255,255,0.22)';
                ctx.fillRect(x + grout, y + grout, tw - grout * 2, 2);
            }
        }
        const tex = toTexture(canvas, { repeat: true });
        tex.repeat.set(6, 1.2);
        return tex;
    });
}

// ── Acero inoxidable cepillado (mapa de rugosidad/bump horizontal) ──────
export function createBrushedMetalTexture() {
    return cached('brushed-metal', () => {
        const surface = makeCanvas(256, 256);
        if (!surface) {
            return makeDataTextureStub({
                r: 84,
                g: 84,
                b: 84,
                repeat: true,
                colorSpace: NoColorSpace
            });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(6011);
        ctx.fillStyle = '#505050';
        ctx.fillRect(0, 0, 256, 256);
        for (let y = 0; y < 256; y++) {
            const v = Math.round(72 + (rand() - 0.5) * 34);
            ctx.fillStyle = `rgb(${v},${v},${v})`;
            ctx.fillRect(0, y, 256, 1);
        }
        const tex = toTexture(canvas, { repeat: true, colorSpace: NoColorSpace, anisotropy: 4 });
        tex.repeat.set(2, 4);
        return tex;
    });
}

// ── Oclusión ambiental de contacto horneada para suelo (12m × 8.5m) ─────
export function createFloorAoTexture(bounds, furniture) {
    return cached('floor-contact-ao', () => {
        const surface = makeCanvas(512, 512);
        if (!surface) {
            return makeDataTextureStub({ r: 255, g: 255, b: 255, colorSpace: NoColorSpace });
        }
        const { canvas, ctx } = surface;
        const W = 512;
        const H = 512;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, W, H);

        const spanX = bounds.maxX - bounds.minX;
        const spanZ = bounds.maxZ - bounds.minZ;
        // PlaneGeometry rotated -PI/2 around X:
        // u = (x - minX)/spanX, v_uv = 1 - (z - minZ)/spanZ -> canvas y = (1 - v_uv)*H = ((z - minZ)/spanZ)*H
        const toCanvasX = (x) => ((x - bounds.minX) / spanX) * W;
        const toCanvasY = (z) => ((z - bounds.minZ) / spanZ) * H;

        // 1. Oclusión perimetral suave en encuentro suelo-pared (esquinas más oscuras)
        const wallDepthPx = (0.48 / spanX) * W;
        const wallDepthPy = (0.48 / spanZ) * H;
        const drawWallBand = (x0, y0, x1, y1, rx, ry, rw, rh) => {
            const g = ctx.createLinearGradient(x0, y0, x1, y1);
            g.addColorStop(0, 'rgba(0,0,0,0.44)');
            g.addColorStop(0.35, 'rgba(0,0,0,0.18)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.fillRect(rx, ry, rw, rh);
        };
        drawWallBand(0, 0, wallDepthPx, 0, 0, 0, wallDepthPx, H); // West
        drawWallBand(W, 0, W - wallDepthPx, 0, W - wallDepthPx, 0, wallDepthPx, H); // East
        drawWallBand(0, 0, 0, wallDepthPy, 0, 0, W, wallDepthPy); // North
        drawWallBand(0, H, 0, H - wallDepthPy, 0, H - wallDepthPy, W, wallDepthPy); // South

        // 2. Oclusión de contacto suave bajo cada mueble definido en APARTMENT.furniture
        const strengthById = {
            couch: 0.72,
            armchair: 0.66,
            coffeeTable: 0.44,
            tvConsole: 0.72,
            bookshelf: 0.74,
            desk: 0.56,
            deskChair: 0.42,
            kitchenCounter: 0.76,
            fridge: 0.78,
            island: 0.74,
            stoolA: 0.42,
            stoolB: 0.42,
            sofaTable: 0.48,
            sideTable: 0.42,
            whiteboard: 0.36,
            floorLamp: 0.42,
            plant: 0.62,
            rug: 0.14
        };

        const roundedRectPath = (x, y, w, h, r) => {
            const rad = Math.min(r, w * 0.5, h * 0.5);
            ctx.beginPath();
            ctx.moveTo(x + rad, y);
            ctx.lineTo(x + w - rad, y);
            ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
            ctx.lineTo(x + w, y + h - rad);
            ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
            ctx.lineTo(x + rad, y + h);
            ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
            ctx.lineTo(x, y + rad);
            ctx.quadraticCurveTo(x, y, x + rad, y);
            ctx.closePath();
        };

        for (const [id, item] of Object.entries(furniture || {})) {
            if (!item?.box) continue;
            const b = item.box;
            const strength = strengthById[id] ?? 0.5;
            const x = toCanvasX(b.minX);
            const y = toCanvasY(b.minZ);
            const w = Math.max(4, toCanvasX(b.maxX) - x);
            const h = Math.max(4, toCanvasY(b.maxZ) - y);

            // Multi-ring soft penumbra falloff (outer soft ambient bleed + crisp inner contact)
            const passes =
                id === 'rug'
                    ? [[4, strength]]
                    : [
                          [15, strength * 0.22],
                          [8, strength * 0.34],
                          [2, strength * 0.44],
                          [-3, strength * 0.32]
                      ];
            for (const [pad, alpha] of passes) {
                const px = x - pad;
                const py = y - pad;
                const pw = Math.max(2, w + pad * 2);
                const ph = Math.max(2, h + pad * 2);
                ctx.fillStyle = `rgba(0,0,0,${alpha.toFixed(3)})`;
                roundedRectPath(px, py, pw, ph, Math.max(4, pad + 6));
                ctx.fill();
            }
        }

        const tex = toTexture(canvas, { repeat: false, colorSpace: NoColorSpace, anisotropy: 4 });
        tex.channel = 1;
        return tex;
    });
}

// ── Oclusión perimetral suave para el techo (encuentro techo-muro) ──────
export function createCeilingAoTexture() {
    return cached('ceiling-cove-ao', () => {
        const surface = makeCanvas(256, 256);
        if (!surface) {
            return makeDataTextureStub({ r: 255, g: 255, b: 255, colorSpace: NoColorSpace });
        }
        const { canvas, ctx } = surface;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 256, 256);
        const depth = 30;
        for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [
            [0, 0, depth, 0, 0, 0, depth, 256],
            [256, 0, 256 - depth, 0, 256 - depth, 0, depth, 256],
            [0, 0, 0, depth, 0, 0, 256, depth],
            [0, 256, 0, 256 - depth, 0, 256 - depth, 256, depth]
        ]) {
            const g = ctx.createLinearGradient(x0, y0, x1, y1);
            g.addColorStop(0, 'rgba(0,0,0,0.34)');
            g.addColorStop(0.45, 'rgba(0,0,0,0.12)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.fillRect(rx, ry, rw, rh);
        }
        const tex = toTexture(canvas, { repeat: false, colorSpace: NoColorSpace, anisotropy: 2 });
        tex.channel = 1;
        return tex;
    });
}

// ── Fachada nocturna con ventanas encendidas ────────────────────────────
export function createCityWindowsTexture(seed = 1, { litRatio = 0.38, coolRatio = 0.45 } = {}) {
    const key = `city:${seed}:${litRatio}:${coolRatio}`;
    return cached(key, () => {
        const surface = makeCanvas(128, 256);
        if (!surface) {
            return makeDataTextureStub({ r: 18, g: 24, b: 42, repeat: true });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(seed * 1000 + 42);
        ctx.fillStyle = '#0b0f1a';
        ctx.fillRect(0, 0, 128, 256);
        const cols = 5,
            rows = 16;
        const cw = 14,
            ch = 8,
            gx = 7,
            gy = 6;
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const lit = rand() < litRatio;
                const cool = rand() < coolRatio;
                let color = 'rgba(10,14,24,0.9)';
                if (lit) color = cool ? 'rgba(170,200,245,0.9)' : 'rgba(255,205,140,0.9)';
                if (!lit && rand() < 0.12) color = 'rgba(120,140,180,0.35)';
                ctx.fillStyle = color;
                const x = 6 + c * (cw + gx),
                    y = 6 + r * (ch + gy);
                ctx.fillRect(x, y, cw, ch);
                if (lit) {
                    ctx.fillStyle = 'rgba(255,255,255,0.25)';
                    ctx.fillRect(x, y, cw, 2);
                }
            }
        }
        return toTexture(canvas, { repeat: true });
    });
}

// ── Cielo nocturno con estrellas y bruma de horizonte ───────────────────
export function createSkyTexture() {
    return cached('sky', () => {
        const surface = makeCanvas(1024, 512);
        if (!surface) {
            return makeDataTextureStub({ r: 14, g: 22, b: 44 });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(2024);
        const grad = ctx.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0, '#04060d');
        grad.addColorStop(0.55, '#0a1122');
        grad.addColorStop(0.82, '#16233c');
        grad.addColorStop(0.94, '#2b3550');
        grad.addColorStop(1, '#3a3a52');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1024, 512);
        for (let i = 0; i < 420; i++) {
            const y = rand() * 512 * 0.62;
            const a = 0.25 + rand() * 0.75;
            ctx.fillStyle = `rgba(230,236,255,${a * (1 - y / 340)})`;
            const s = rand() < 0.06 ? 1.8 : 1;
            ctx.fillRect(rand() * 1024, y, s, s);
        }
        return toTexture(canvas);
    });
}

// ── Luna con halo (para sprite aditivo) ─────────────────────────────────
export function createMoonTexture() {
    return cached('moon', () => {
        const surface = makeCanvas(128, 128);
        if (!surface) {
            return makeDataTextureStub({ r: 230, g: 238, b: 255 });
        }
        const { canvas, ctx } = surface;
        const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
        grad.addColorStop(0, 'rgba(240,244,255,1)');
        grad.addColorStop(0.18, 'rgba(215,226,248,0.95)');
        grad.addColorStop(0.4, 'rgba(150,170,215,0.28)');
        grad.addColorStop(1, 'rgba(120,140,190,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 128, 128);
        return toTexture(canvas);
    });
}

// ── Pizarra blanca con ecuaciones, espectro óptico y diagrama de Feynman ─
export function createWhiteboardTexture() {
    return cached('whiteboard', () => {
        const surface = makeCanvas(1024, 640);
        if (!surface) {
            return makeDataTextureStub({ r: 244, g: 242, b: 234 });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(31415);
        ctx.fillStyle = '#f4f2ea';
        ctx.fillRect(0, 0, 1024, 640);
        for (let i = 0; i < 60; i++) {
            ctx.fillStyle = `rgba(140,150,170,${rand() * 0.08})`;
            ctx.beginPath();
            ctx.ellipse(
                rand() * 1024,
                rand() * 640,
                30 + rand() * 90,
                8 + rand() * 20,
                rand() * 3,
                0,
                Math.PI * 2
            );
            ctx.fill();
        }
        ctx.font = '600 40px Georgia, serif';
        const lines = [
            ['E = mc²', '#1c3f9e'],
            ['F = G · m₁m₂ / r²', '#20242c'],
            ['S = k · ln W', '#b3252e'],
            ['ψ(x,t) = Σ cₙ φₙ(x) e^(−iEₙt/ℏ)', '#1e7a38'],
            ['δS = 0  →  ∂L/∂q − d/dt(∂L/∂q̇) = 0', '#1c3f9e']
        ];
        lines.forEach(([text, color], i) => {
            ctx.fillStyle = color;
            ctx.fillText(text, 56, 92 + i * 78);
        });
        ctx.strokeStyle = '#b3252e';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(56, 108);
        ctx.lineTo(310, 108);
        ctx.stroke();

        // Diagrama óptico / teoría del color: espectro visible 380–750nm + curva Planckiana
        const specX = 56;
        const specY = 478;
        const specW = 540;
        const specH = 32;
        const specGrad = ctx.createLinearGradient(specX, 0, specX + specW, 0);
        specGrad.addColorStop(0.0, '#4b1d96');
        specGrad.addColorStop(0.18, '#2563eb');
        specGrad.addColorStop(0.36, '#06b6d4');
        specGrad.addColorStop(0.52, '#22c55e');
        specGrad.addColorStop(0.7, '#eab308');
        specGrad.addColorStop(0.84, '#f97316');
        specGrad.addColorStop(1.0, '#b91c1c');
        ctx.fillStyle = specGrad;
        ctx.fillRect(specX, specY, specW, specH);
        ctx.strokeStyle = '#20242c';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(specX, specY, specW, specH);

        ctx.fillStyle = '#20242c';
        ctx.font = '600 18px ui-monospace, Menlo, monospace';
        ctx.fillText('λ: 380nm        500nm        580nm        750nm', specX, specY + 56);
        ctx.fillStyle = '#1c3f9e';
        ctx.font = '600 21px Georgia, serif';
        ctx.fillText('OKLCH(L, C, h) · B(λ, T): 2700K — 4000K — 6500K', specX, specY + 90);

        // Pequeña curva espectral Planckiana junto al espectro
        ctx.strokeStyle = '#b3252e';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(specX + 10, specY - 12);
        ctx.bezierCurveTo(
            specX + 160,
            specY - 64,
            specX + 340,
            specY - 46,
            specX + specW - 10,
            specY - 14
        );
        ctx.stroke();

        // Diagrama de Feynman (dos fermiones y un bosón ondulado)
        ctx.strokeStyle = '#20242c';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(700, 540);
        ctx.lineTo(940, 180);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(720, 180);
        ctx.lineTo(960, 540);
        ctx.stroke();
        ctx.strokeStyle = '#1e7a38';
        ctx.beginPath();
        ctx.moveTo(830, 360);
        ctx.bezierCurveTo(790, 430, 870, 430, 830, 360);
        ctx.bezierCurveTo(800, 300, 860, 300, 830, 360);
        ctx.stroke();
        ctx.fillStyle = '#20242c';
        ctx.beginPath();
        ctx.moveTo(940, 170);
        ctx.lineTo(958, 160);
        ctx.lineTo(952, 182);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(32,36,44,0.7)';
        ctx.font = 'italic 30px Georgia, serif';
        ctx.fillText('Bazinga!', 780, 600);
        return toTexture(canvas);
    });
}

// ── Pantalla de monitor con código ──────────────────────────────────────
export function createMonitorTexture() {
    return cached('monitor', () => {
        const surface = makeCanvas(512, 320);
        if (!surface) {
            return makeDataTextureStub({ r: 22, g: 38, b: 64 });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(2718);
        ctx.fillStyle = '#0a0c14';
        ctx.fillRect(0, 0, 512, 320);
        const colors = ['#4ade80', '#7dd3fc', '#fbbf24', '#c084fc', '#38bdf8'];
        for (let line = 0; line < 18; line++) {
            const y = 18 + line * 16;
            const indent = 12 + Math.floor(rand() * 3) * 16;
            const w = 60 + rand() * (512 - indent - 80);
            ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
            ctx.globalAlpha = 0.55 + rand() * 0.45;
            ctx.fillRect(indent, y, w, 6);
            if (rand() < 0.4) {
                ctx.fillStyle = 'rgba(140,160,200,0.4)';
                ctx.fillRect(indent + 16, y + 12, w * 0.7, 4);
            }
            ctx.globalAlpha = 1;
        }
        return toTexture(canvas);
    });
}

// ── Pantalla de TV apagada con brillo tenue ─────────────────────────────
export function createTvScreenTexture() {
    return cached('tv', () => {
        const surface = makeCanvas(512, 288);
        if (!surface) {
            return makeDataTextureStub({ r: 14, g: 22, b: 40 });
        }
        const { canvas, ctx } = surface;
        ctx.fillStyle = '#05070b';
        ctx.fillRect(0, 0, 512, 288);
        const grad = ctx.createRadialGradient(256, 144, 20, 256, 144, 300);
        grad.addColorStop(0, 'rgba(30,45,80,0.5)');
        grad.addColorStop(1, 'rgba(5,7,11,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 288);
        for (let y = 0; y < 288; y += 3) {
            ctx.fillStyle = 'rgba(255,255,255,0.02)';
            ctx.fillRect(0, y, 512, 1);
        }
        return toTexture(canvas);
    });
}

// ── Obra de arte abstracta con paspartú de galería para marcos ──────────
export function createAbstractArtTexture(seed = 1) {
    const key = `art:${seed}`;
    return cached(key, () => {
        const surface = makeCanvas(256, 320);
        if (!surface) {
            return makeDataTextureStub({ r: 224, g: 220, b: 212 });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(seed * 777 + 13);
        const palettes = [
            ['#ece7dc', '#9c362e', '#264463', '#c89b52'],
            ['#e6ecee', '#245d52', '#c89634', '#263442'],
            ['#eeeae2', '#3d3358', '#a84e30', '#5e7664']
        ];
        const [paper, a, b, c] = palettes[seed % palettes.length];
        // Paspartú blanco hueso de museo
        ctx.fillStyle = '#f3f1ec';
        ctx.fillRect(0, 0, 256, 320);
        // Sombra interior del bisel del paspartú
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(24, 28, 208, 264);
        ctx.fillStyle = paper;
        ctx.fillRect(26, 30, 204, 260);
        ctx.save();
        ctx.beginPath();
        ctx.rect(26, 30, 204, 260);
        ctx.clip();
        // Composición Bauhaus / mid-century refinada
        ctx.globalAlpha = 0.88;
        ctx.fillStyle = a;
        ctx.beginPath();
        ctx.arc(98 + rand() * 44, 120 + rand() * 34, 48 + rand() * 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b;
        ctx.beginPath();
        ctx.moveTo(46 + rand() * 42, 268);
        ctx.lineTo(188, 148 + rand() * 48);
        ctx.lineTo(218, 276);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = c;
        ctx.fillRect(54 + rand() * 40, 202 + rand() * 20, 96, 16);
        ctx.strokeStyle = 'rgba(24,24,28,0.65)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(154, 108, 34, 0, Math.PI * 1.45);
        ctx.stroke();
        ctx.restore();
        return toTexture(canvas);
    });
}

// ── Caja de comida para llevar ──────────────────────────────────────────
export function createTakeoutTexture() {
    return cached('takeout', () => {
        const surface = makeCanvas(64, 64);
        if (!surface) {
            return makeDataTextureStub({ r: 236, g: 232, b: 220 });
        }
        const { canvas, ctx } = surface;
        ctx.fillStyle = '#ece8dc';
        ctx.fillRect(0, 0, 64, 64);
        ctx.fillStyle = '#c4252e';
        ctx.beginPath();
        ctx.arc(32, 32, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ece8dc';
        ctx.beginPath();
        ctx.arc(32, 32, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#c4252e';
        ctx.fillRect(30, 20, 4, 24);
        ctx.fillRect(20, 30, 24, 4);
        ctx.strokeStyle = 'rgba(90,86,76,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.lineTo(4, 64);
        ctx.moveTo(60, 0);
        ctx.lineTo(60, 64);
        ctx.stroke();
        return toTexture(canvas);
    });
}

// ── Tablero de ajedrez ──────────────────────────────────────────────────
export function createChessTexture() {
    return cached('chess', () => {
        const surface = makeCanvas(128, 128);
        if (!surface) {
            return makeDataTextureStub({ r: 160, g: 150, b: 136 });
        }
        const { canvas, ctx } = surface;
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                ctx.fillStyle = (x + y) % 2 ? '#3b342b' : '#d8d2c4';
                ctx.fillRect(x * 16, y * 16, 16, 16);
            }
        }
        ctx.strokeStyle = 'rgba(20,16,10,0.8)';
        ctx.lineWidth = 3;
        ctx.strokeRect(1.5, 1.5, 125, 125);
        return toTexture(canvas);
    });
}

// ── Placa de puerta (4A) ────────────────────────────────────────────────
export function createPlaqueTexture(text = '4A') {
    const key = `plaque:${text}`;
    return cached(key, () => {
        const surface = makeCanvas(128, 64);
        if (!surface) {
            return makeDataTextureStub({ r: 107, g: 85, b: 38 });
        }
        const { canvas, ctx } = surface;
        ctx.fillStyle = '#6b5526';
        ctx.fillRect(0, 0, 128, 64);
        ctx.strokeStyle = '#d8c488';
        ctx.lineWidth = 3;
        ctx.strokeRect(4, 4, 120, 56);
        ctx.fillStyle = '#e8d8a8';
        ctx.font = '700 34px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 64, 33);
        return toTexture(canvas);
    });
}

// ── Caja de cereales ────────────────────────────────────────────────────
export function createCerealTexture(label, bg, fg) {
    const key = `cereal:${label}:${bg}:${fg}`;
    return cached(key, () => {
        const surface = makeCanvas(96, 128);
        if (!surface) {
            return makeDataTextureStub({ r: 179, g: 58, b: 64 });
        }
        const { canvas, ctx } = surface;
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 96, 128);
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.fillRect(12, 14, 72, 46);
        ctx.fillStyle = fg;
        ctx.font = '700 22px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, 48, 45);
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillRect(12, 78, 72, 22);
        return toTexture(canvas);
    });
}

// ── Mapa de entorno procedural ligero para reflejos PBR (fallback Node) ──
export function createApartmentEnvironmentTexture() {
    return cached('apartment-env', () => {
        const w = 128;
        const h = 64;
        const data = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) {
            const v = y / (h - 1); // 0 = nadir/suelo, 1 = cenit/techo en DataTexture
            for (let x = 0; x < w; x++) {
                const u = x / w;
                const az = u * Math.PI * 2;
                let r = 46;
                let g = 45;
                let b = 44;
                if (v > 0.72) {
                    // Techo neutro con focos luminosos suaves para reflejos especulares
                    const canGlow =
                        Math.pow(Math.max(0, Math.cos(az * 2.5)), 8) *
                        Math.sin(((v - 0.72) / 0.28) * Math.PI);
                    r = 88 + canGlow * 145;
                    g = 86 + canGlow * 140;
                    b = 82 + canGlow * 130;
                } else if (v > 0.34) {
                    // Horizonte interior neutro + portales azules suaves en ventanas norte
                    const windowBand = Math.pow(Math.max(0, Math.sin(az)), 3);
                    const softLamp = Math.pow(Math.max(0, -Math.cos(az + 0.6)), 6) * 0.6;
                    r = 68 + windowBand * 32 + softLamp * 95;
                    g = 67 + windowBand * 48 + softLamp * 78;
                    b = 65 + windowBand * 92 + softLamp * 54;
                } else {
                    // Rebote cálido-neutro del suelo de roble
                    r = 48;
                    g = 38;
                    b = 29;
                }
                const idx = (y * w + x) * 4;
                data[idx] = Math.min(255, Math.round(r));
                data[idx + 1] = Math.min(255, Math.round(g));
                data[idx + 2] = Math.min(255, Math.round(b));
                data[idx + 3] = 255;
            }
        }
        const tex = new DataTexture(data, w, h, RGBAFormat);
        tex.mapping = EquirectangularReflectionMapping;
        tex.colorSpace = SRGBColorSpace;
        tex.needsUpdate = true;
        return tex;
    });
}

// ── Entorno PMREM HDR arquitectónico para reflejos PBR realistas ────────
export function createApartmentPMREMEnvironment(renderer) {
    if (!renderer || typeof renderer.getContext !== 'function') {
        return { texture: null, dispose: () => {} };
    }
    const pmrem = new PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new Scene();
    envScene.background = new Color(0x16171a);

    const geos = [];
    const mats = [];
    const addBox = (w, h, d, colorHex, intensity, x, y, z) => {
        const geo = new BoxGeometry(w, h, d);
        const col = new Color(colorHex).multiplyScalar(intensity);
        const mat = new MeshBasicMaterial({ color: col });
        const m = new Mesh(geo, mat);
        m.position.set(x, y, z);
        envScene.add(m);
        geos.push(geo);
        mats.push(mat);
    };

    // Envolvente del apartamento 4A (paredes neutras luminosas, techo blanco, suelo roble)
    const shellGeo = new BoxGeometry(12, 2.8, 8.5);
    const shellMat = new MeshBasicMaterial({ color: new Color(0x54524e), side: BackSide });
    envScene.add(new Mesh(shellGeo, shellMat));
    geos.push(shellGeo);
    mats.push(shellMat);

    // Rebote de techo luminoso neutro
    const ceilGeo = new PlaneGeometry(11.6, 8.2);
    const ceilMat = new MeshBasicMaterial({ color: new Color(0x8a8884) });
    const ceilMesh = new Mesh(ceilGeo, ceilMat);
    ceilMesh.rotation.x = Math.PI / 2;
    ceilMesh.position.set(0, 1.38, 0);
    envScene.add(ceilMesh);
    geos.push(ceilGeo);
    mats.push(ceilMat);

    // Rebote cálido-roble del suelo
    const floorGeo = new PlaneGeometry(11.6, 8.2);
    const floorMat = new MeshBasicMaterial({ color: new Color(0x4f3e2f) });
    const floorMesh = new Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, -1.38, 0);
    envScene.add(floorMesh);
    geos.push(floorGeo);
    mats.push(floorMat);

    // Paneles HDR de luminarias empotradas (crean brillos especulares creíbles en acero, vidrio y suelo)
    const discGeo = new CircleGeometry(0.42, 20);
    const discMat = new MeshBasicMaterial({ color: new Color(0xfff6eb).multiplyScalar(6.5) });
    geos.push(discGeo);
    mats.push(discMat);
    for (const [cx, cz] of [
        [-2.6, -1.6],
        [0.9, -1.8],
        [3.4, 0.5],
        [1.6, 2.3],
        [5.0, -0.5]
    ]) {
        const d = new Mesh(discGeo, discMat);
        d.rotation.x = Math.PI / 2;
        d.position.set(cx, 1.35, cz);
        envScene.add(d);
    }

    // Portales de ventanas norte (reflejo azul nocturno sutil en metales y mesa)
    addBox(2.2, 1.35, 0.08, 0x6c84ad, 0.95, -2.2, 0.25, -4.18);
    addBox(2.2, 1.35, 0.08, 0x6c84ad, 0.95, 0.4, 0.25, -4.18);

    // Acentos prácticos HDR (colgantes cocina, lámpara de pie, salpicadero LED)
    addBox(0.35, 0.45, 0.35, 0xffe6c8, 3.6, -1.45, 0.2, -2.9);
    addBox(0.25, 0.25, 0.9, 0xffe8cc, 3.2, 4.35, 0.7, -1.6);
    addBox(0.12, 0.22, 4.2, 0xffe4c4, 2.2, 5.7, 0.15, -1.4);

    // Pared oeste neutra cálida con reflejo muy sutil de la pantalla TV (evita teñir la nevera de azul)
    addBox(0.08, 2.4, 6.2, 0x6a6762, 0.9, -5.88, 0.0, 0.4);
    addBox(0.08, 0.85, 1.45, 0x3b4863, 0.45, -5.82, -0.25, 0);

    const renderTarget = pmrem.fromScene(envScene, 0.035);
    pmrem.dispose();
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();

    return {
        texture: renderTarget.texture,
        dispose: () => renderTarget.dispose()
    };
}

// ── Carga asíncrona de mapas PBR .webp (solo navegador) ─────────────────
function loadWebpTexture(
    filename,
    { colorSpace = NoColorSpace, repeat = true, repeatX = 1, repeatY = 1, onLoad = null } = {}
) {
    if (isNodeLikeEnv() || typeof window === 'undefined') return;
    const url = resolveApartmentTextureUrl(filename);
    const cacheKey = `${url}:${colorSpace}:${repeat}:${repeatX}:${repeatY}`;

    if (webpCache.has(cacheKey)) {
        const cachedTex = webpCache.get(cacheKey);
        if (cachedTex) onLoad?.(cachedTex);
        return;
    }

    if (inFlightWebp.has(cacheKey)) {
        if (typeof onLoad === 'function') {
            inFlightWebp.get(cacheKey).push(onLoad);
        }
        return;
    }

    const listeners = typeof onLoad === 'function' ? [onLoad] : [];
    inFlightWebp.set(cacheKey, listeners);

    try {
        const loader = getTextureLoader();
        loader.load(
            url,
            (tex) => {
                tex.colorSpace = colorSpace;
                tex.anisotropy = 8;
                if (repeat) {
                    tex.wrapS = RepeatWrapping;
                    tex.wrapT = RepeatWrapping;
                    tex.repeat.set(repeatX, repeatY);
                } else {
                    tex.wrapS = ClampToEdgeWrapping;
                    tex.wrapT = ClampToEdgeWrapping;
                }
                tex.needsUpdate = true;
                webpCache.set(cacheKey, tex);
                const pending = inFlightWebp.get(cacheKey) || [];
                inFlightWebp.delete(cacheKey);
                for (const cb of pending) {
                    cb(tex);
                }
            },
            undefined,
            () => {
                inFlightWebp.delete(cacheKey);
                // Silencioso si está offline o falla la decodificación: mantiene CanvasTexture
            }
        );
    } catch {
        inFlightWebp.delete(cacheKey);
        // Degradación silenciosa
    }
}

export function loadApartmentPbrMaps({
    floorMat = null,
    counterMat = null,
    fabricMats = [],
    skyMat = null,
    onTextureReady = null
} = {}) {
    if (isNodeLikeEnv() || typeof window === 'undefined') return;

    const notify = () => {
        if (typeof onTextureReady === 'function') onTextureReady();
    };

    if (floorMat) {
        loadWebpTexture('floor_albedo.webp', {
            colorSpace: SRGBColorSpace,
            repeat: true,
            repeatX: 4,
            repeatY: 3,
            onLoad: (tex) => {
                const previousMap = floorMat.map;
                floorMat.map = tex;
                floorMat.needsUpdate = true;
                if (
                    previousMap &&
                    previousMap !== tex &&
                    (previousMap.isCanvasTexture || previousMap instanceof CanvasTexture)
                ) {
                    disposeAndEvictProceduralTexture('floor', previousMap);
                }
                notify();
            }
        });
        loadWebpTexture('floor_normal.webp', {
            colorSpace: NoColorSpace,
            repeat: true,
            repeatX: 4,
            repeatY: 3,
            onLoad: (tex) => {
                floorMat.normalMap = tex;
                floorMat.normalScale?.set(0.5, 0.5);
                floorMat.needsUpdate = true;
                notify();
            }
        });
        loadWebpTexture('floor_roughness.webp', {
            colorSpace: NoColorSpace,
            repeat: true,
            repeatX: 4,
            repeatY: 3,
            onLoad: (tex) => {
                floorMat.roughnessMap = tex;
                floorMat.roughness = 0.96;
                floorMat.needsUpdate = true;
                notify();
            }
        });
    }

    if (counterMat) {
        loadWebpTexture('counter_normal.webp', {
            colorSpace: NoColorSpace,
            repeat: true,
            repeatX: 2,
            repeatY: 2,
            onLoad: (tex) => {
                counterMat.normalMap = tex;
                counterMat.normalScale?.set(0.24, 0.24);
                counterMat.needsUpdate = true;
                notify();
            }
        });
    }

    if (Array.isArray(fabricMats) && fabricMats.length > 0) {
        loadWebpTexture('fabric_normal.webp', {
            colorSpace: NoColorSpace,
            repeat: true,
            repeatX: 4,
            repeatY: 4,
            onLoad: (tex) => {
                for (const mat of fabricMats) {
                    if (!mat) continue;
                    mat.normalMap = tex;
                    mat.normalScale?.set(0.42, 0.42);
                    mat.needsUpdate = true;
                }
                notify();
            }
        });
    }

    if (skyMat) {
        loadWebpTexture('city_horizon.webp', {
            colorSpace: SRGBColorSpace,
            repeat: false,
            onLoad: (tex) => {
                const previousMap = skyMat.map;
                skyMat.map = tex;
                skyMat.needsUpdate = true;
                if (
                    previousMap &&
                    previousMap !== tex &&
                    (previousMap.isCanvasTexture || previousMap instanceof CanvasTexture)
                ) {
                    disposeAndEvictProceduralTexture('sky', previousMap);
                }
                notify();
            }
        });
    }
}
