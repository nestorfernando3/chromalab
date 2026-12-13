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
    RGBAFormat
} from 'three';

function isNodeLikeEnv() {
    return typeof document === 'undefined';
}

// PRNG determinista (mulberry32) para que las texturas sean estables
function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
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
    const resolvedBase = arguments.length >= 2 ? baseUrl : import.meta.env?.BASE_URL;
    const trimmedBase = typeof resolvedBase === 'string' ? resolvedBase.trim() : '';
    const rawBase = trimmedBase.length > 0 ? trimmedBase : './';
    const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
    const cleanFile = rawFile.replace(/^(?:\.\/|\/)+/, '');
    return `${normalizedBase}textures/apartment/${cleanFile}`;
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

function toTexture(canvas, { repeat = false, colorSpace = SRGBColorSpace } = {}) {
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = colorSpace;
    texture.anisotropy = 4;
    if (repeat) {
        texture.wrapS = RepeatWrapping;
        texture.wrapT = RepeatWrapping;
    }
    return texture;
}

// ── Tela con ruido sutil ────────────────────────────────────────────────
export function createFabricTexture(base = '#6f4a2e', variation = 7) {
    const key = `fabric:${base}:${variation}`;
    return cached(key, () => {
        const surface = makeCanvas(128, 128);
        if (!surface) {
            return makeDataTextureStub({ r: 111, g: 74, b: 46, repeat: true });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(1234);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, 128, 128);
        const img = ctx.getImageData(0, 0, 128, 128);
        for (let i = 0; i < img.data.length; i += 4) {
            const n = (rand() - 0.5) * variation;
            img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
            img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
            img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
        }
        ctx.putImageData(img, 0, 0);
        ctx.strokeStyle = 'rgba(0,0,0,0.05)';
        for (let y = 0; y < 128; y += 4) {
            ctx.beginPath();
            ctx.moveTo(0, y + rand() * 2);
            ctx.lineTo(128, y + rand() * 2);
            ctx.stroke();
        }
        return toTexture(canvas, { repeat: true });
    });
}

// ── Suelo de tablones de madera ─────────────────────────────────────────
export function createFloorTexture() {
    return cached('floor', () => {
        const surface = makeCanvas(512, 512);
        if (!surface) {
            return makeDataTextureStub({
                r: 138,
                g: 106,
                b: 74,
                repeat: true,
                repeatX: 6,
                repeatY: 4
            });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(77);
        const plankH = 64;
        for (let y = 0; y < 512; y += plankH) {
            const jitter = (rand() - 0.5) * 14;
            const r = 138 + jitter,
                g = 106 + jitter,
                b = 74 + jitter;
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fillRect(0, y, 512, plankH);
            for (let i = 0; i < 14; i++) {
                ctx.strokeStyle = `rgba(${r - 40},${g - 34},${b - 26},0.35)`;
                ctx.lineWidth = 1 + rand();
                const gy = y + rand() * plankH;
                ctx.beginPath();
                ctx.moveTo(rand() * 512, gy);
                ctx.bezierCurveTo(150, gy + 8, 350, gy - 8, 512, gy + 4);
                ctx.stroke();
            }
            if (rand() < 0.5) {
                const kx = rand() * 512,
                    ky = y + plankH / 2;
                ctx.fillStyle = 'rgba(60,42,26,0.5)';
                ctx.beginPath();
                ctx.ellipse(kx, ky, 4 + rand() * 4, 2.5, 0, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = 'rgba(45,32,20,0.9)';
            ctx.fillRect(0, y + plankH - 1, 512, 2);
            ctx.fillRect(((y / plankH) % 2) * 256 - 1, y, 2, plankH);
            ctx.fillRect(((y / plankH) % 2) * 256 + 255, y, 2, plankH);
        }
        const texture = toTexture(canvas, { repeat: true });
        texture.repeat.set(6, 4);
        return texture;
    });
}

// ── Encimera de cocina (mármol claro) ───────────────────────────────────
export function createCounterTexture() {
    return cached('counter', () => {
        const surface = makeCanvas(256, 256);
        if (!surface) {
            return makeDataTextureStub({ r: 233, g: 225, b: 207, repeat: true });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(555);
        ctx.fillStyle = '#e9e1cf';
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 2600; i++) {
            const a = rand() * 0.1;
            ctx.fillStyle = `rgba(120,112,96,${a})`;
            ctx.fillRect(rand() * 256, rand() * 256, 1.4, 1.4);
        }
        ctx.strokeStyle = 'rgba(140,130,112,0.16)';
        for (let i = 0; i < 5; i++) {
            ctx.beginPath();
            let x = rand() * 256,
                y = rand() * 256;
            ctx.moveTo(x, y);
            for (let s = 0; s < 6; s++) {
                x += (rand() - 0.5) * 90;
                y += (rand() - 0.5) * 60;
                ctx.lineTo(x, y);
            }
            ctx.lineWidth = 0.8 + rand();
            ctx.stroke();
        }
        return toTexture(canvas, { repeat: true });
    });
}

// ── Alfombra estampada ──────────────────────────────────────────────────
export function createRugTexture() {
    return cached('rug', () => {
        const surface = makeCanvas(512, 512);
        if (!surface) {
            return makeDataTextureStub({ r: 179, g: 161, b: 131 });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(987);
        ctx.fillStyle = '#b3a183';
        ctx.fillRect(0, 0, 512, 512);
        const img = ctx.getImageData(0, 0, 512, 512);
        for (let i = 0; i < img.data.length; i += 4) {
            const n = (rand() - 0.5) * 16;
            img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
            img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
            img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
        }
        ctx.putImageData(img, 0, 0);
        ctx.strokeStyle = '#7a5c3c';
        ctx.lineWidth = 14;
        ctx.strokeRect(30, 30, 452, 452);
        ctx.strokeStyle = '#5d4329';
        ctx.lineWidth = 4;
        ctx.strokeRect(52, 52, 408, 408);
        ctx.strokeStyle = 'rgba(122,92,60,0.55)';
        ctx.lineWidth = 3;
        for (let row = 0; row < 4; row++) {
            for (let col = 0; col < 3; col++) {
                const cx = 120 + col * 140,
                    cy = 120 + row * 100;
                ctx.beginPath();
                ctx.moveTo(cx, cy - 34);
                ctx.lineTo(cx + 42, cy);
                ctx.lineTo(cx, cy + 34);
                ctx.lineTo(cx - 42, cy);
                ctx.closePath();
                ctx.stroke();
            }
        }
        return toTexture(canvas);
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

// ── Obra de arte abstracta para marcos ──────────────────────────────────
export function createAbstractArtTexture(seed = 1) {
    const key = `art:${seed}`;
    return cached(key, () => {
        const surface = makeCanvas(256, 320);
        if (!surface) {
            return makeDataTextureStub({ r: 210, g: 190, b: 160 });
        }
        const { canvas, ctx } = surface;
        const rand = mulberry32(seed * 777 + 13);
        const palettes = [
            ['#d8c4a0', '#8a2e2e', '#2e4a6a'],
            ['#c8d4dc', '#2e6a5a', '#c8a02e'],
            ['#e0d8c8', '#4a3a6a', '#a04a2e']
        ];
        const [bg, a, b] = palettes[seed % palettes.length];
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 256, 320);
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = a;
        ctx.beginPath();
        ctx.arc(90 + rand() * 60, 110 + rand() * 40, 60 + rand() * 40, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b;
        ctx.beginPath();
        ctx.moveTo(40 + rand() * 60, 260);
        ctx.lineTo(200, 140 + rand() * 60);
        ctx.lineTo(230, 290);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(20,20,24,0.8)';
        ctx.lineWidth = 6;
        ctx.strokeRect(6, 6, 244, 308);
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

// ── Mapa de entorno procedural ligero para reflejos PBR ─────────────────
export function createApartmentEnvironmentTexture() {
    return cached('apartment-env', () => {
        const w = 64;
        const h = 32;
        const data = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) {
            const v = y / (h - 1); // 0 = nadir/suelo, 1 = cenit/techo en DataTexture
            for (let x = 0; x < w; x++) {
                const u = x / w;
                const az = u * Math.PI * 2;
                // Banda cálida en paredes + banda fría en ventanas norte + rebote cálido en suelo
                let r = 34;
                let g = 30;
                let b = 28;
                if (v > 0.72) {
                    // Techo cálido suave
                    r = 66;
                    g = 56;
                    b = 46;
                } else if (v > 0.36) {
                    // Horizonte interior: reflejo frío en ventana norte + cálido práctico
                    const windowBand = Math.max(0, Math.sin(az));
                    r = 58 + windowBand * 24;
                    g = 52 + windowBand * 36;
                    b = 44 + windowBand * 62;
                } else {
                    // Suelo madera oscuro
                    r = 32;
                    g = 24;
                    b = 18;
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
                tex.anisotropy = 4;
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
            repeatX: 6,
            repeatY: 4,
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
            repeatX: 6,
            repeatY: 4,
            onLoad: (tex) => {
                floorMat.normalMap = tex;
                floorMat.normalScale?.set(0.65, 0.65);
                floorMat.needsUpdate = true;
                notify();
            }
        });
        loadWebpTexture('floor_roughness.webp', {
            colorSpace: NoColorSpace,
            repeat: true,
            repeatX: 6,
            repeatY: 4,
            onLoad: (tex) => {
                floorMat.roughnessMap = tex;
                floorMat.roughness = 0.88;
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
                counterMat.normalScale?.set(0.35, 0.35);
                counterMat.needsUpdate = true;
                notify();
            }
        });
    }

    if (Array.isArray(fabricMats) && fabricMats.length > 0) {
        loadWebpTexture('fabric_normal.webp', {
            colorSpace: NoColorSpace,
            repeat: true,
            repeatX: 3,
            repeatY: 3,
            onLoad: (tex) => {
                for (const mat of fabricMats) {
                    if (!mat) continue;
                    mat.normalMap = tex;
                    mat.normalScale?.set(0.45, 0.45);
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
