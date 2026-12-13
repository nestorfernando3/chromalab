// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { PracticeExporter } from '../src/ui/PracticeExporter.js';
import { getAppCopy } from '../src/localization.js';
import { appEvents } from '../src/utils/events.js';

function createMockCanvasContext({ throwOnGetImageData = false, onDrawImage = null } = {}) {
    const calls = {
        fillText: [],
        drawImage: [],
        arc: [],
        getImageDataCount: 0,
        putImageDataCount: 0
    };
    let currentFillStyle = '#000000';
    const pixelData = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < pixelData.length; i += 4) {
        pixelData[i] = 220;
        pixelData[i + 1] = 80;
        pixelData[i + 2] = 40;
        pixelData[i + 3] = 255;
    }

    const ctx = {
        get fillStyle() {
            return currentFillStyle;
        },
        set fillStyle(v) {
            currentFillStyle = v;
        },
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: 'left',
        globalAlpha: 1,
        fillRect: vi.fn(),
        strokeRect: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        arcTo: vi.fn(),
        arc: vi.fn((...args) => {
            calls.arc.push(args);
        }),
        closePath: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        clip: vi.fn(),
        drawImage: vi.fn((...args) => {
            calls.drawImage.push(args);
            onDrawImage?.(...args);
        }),
        measureText: vi.fn((text) => ({ width: String(text || '').length * 8 })),
        fillText: vi.fn((text, x, y) => {
            calls.fillText.push({ text: String(text), x, y, fillStyle: currentFillStyle });
        }),
        getImageData: vi.fn(() => {
            calls.getImageDataCount++;
            if (throwOnGetImageData) {
                throw new DOMException(
                    'The canvas has been tainted by cross-origin data.',
                    'SecurityError'
                );
            }
            return { data: new Uint8ClampedArray(pixelData) };
        }),
        putImageData: vi.fn(() => {
            calls.putImageDataCount++;
        })
    };

    return { ctx, calls };
}

function createFakeSvgElement() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('r', '50');
    svg.appendChild(circle);
    return svg;
}

describe('PracticeExporter — branch coverage & Blob URL lifecycle (W3-03)', () => {
    let createdCanvases;
    let createdAnchors;
    let origCreateElement;
    let origCreateObjectURL;
    let origRevokeObjectURL;
    let origImage;
    let canvasFactoryOptions;

    beforeEach(() => {
        createdCanvases = [];
        createdAnchors = [];
        canvasFactoryOptions = {
            throwOnGetImageData: false,
            onDrawImage: null,
            dataUrl: 'data:image/png;base64,MOCKPNG'
        };

        origCreateElement = document.createElement.bind(document);
        origCreateObjectURL = URL.createObjectURL;
        origRevokeObjectURL = URL.revokeObjectURL;
        origImage = globalThis.Image;

        vi.spyOn(document, 'createElement').mockImplementation((tagName, options) => {
            const el = origCreateElement(tagName, options);
            const tag = String(tagName).toLowerCase();
            if (tag === 'canvas') {
                const { ctx, calls } = createMockCanvasContext({
                    throwOnGetImageData: canvasFactoryOptions.throwOnGetImageData,
                    onDrawImage: canvasFactoryOptions.onDrawImage
                });
                el.getContext = vi.fn(() => ctx);
                el.toDataURL = vi.fn(() => canvasFactoryOptions.dataUrl);
                el.__calls = calls;
                el.__ctx = ctx;
                createdCanvases.push(el);
            } else if (tag === 'a') {
                el.click = vi.fn();
                createdAnchors.push(el);
            }
            return el;
        });

        URL.createObjectURL = vi.fn(() => 'blob:chromalab-svg-test');
        URL.revokeObjectURL = vi.fn();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        URL.createObjectURL = origCreateObjectURL;
        URL.revokeObjectURL = origRevokeObjectURL;
        globalThis.Image = origImage;
    });

    function makeSourceCanvas(width = 1280, height = 720) {
        const canvas = origCreateElement('canvas');
        canvas.width = width;
        canvas.height = height;
        return canvas;
    }

    it('throws a descriptive error when source canvas is missing', async () => {
        const exporter = new PracticeExporter();
        await expect(exporter.generateSheet({})).rejects.toThrow(
            'PracticeExporter requires a source 3D canvas.'
        );
        await expect(exporter.generateSheet({ canvas: null })).rejects.toThrow(
            'PracticeExporter requires a source 3D canvas.'
        );
    });

    it('emits forceRenderSync and captures drawImage(sourceCanvas) synchronously BEFORE await rasterizeSvg', async () => {
        const order = [];
        const sourceCanvas = makeSourceCanvas(1280, 720);

        canvasFactoryOptions.onDrawImage = (img) => {
            if (img === sourceCanvas) {
                order.push('drawImage(sourceCanvas)');
            }
        };

        const onForceRender = () => {
            order.push('forceRenderSync');
        };
        appEvents.on('forceRenderSync', onForceRender);

        const svg = createFakeSvgElement();
        const origCloneNode = svg.cloneNode.bind(svg);
        svg.cloneNode = (deep) => {
            order.push('rasterizeSvg');
            return origCloneNode(deep);
        };

        globalThis.Image = class FastImage {
            constructor() {
                this.width = 280;
                this.height = 280;
                this.naturalWidth = 280;
                this.naturalHeight = 280;
            }
            set src(_url) {
                queueMicrotask(() => this.onload?.());
            }
        };

        try {
            const exporter = new PracticeExporter();
            const pending = exporter.generateSheet({
                canvas: sourceCanvas,
                diagramSvg: svg,
                preset: { id: 'sync-test', name: { en: 'Sync Order', es: 'Orden Sync' } },
                lights: [],
                lang: 'en',
                triggerDownload: false
            });

            // Immediately after invocation (before any await resolves),
            // forceRenderSync and drawImage(sourceCanvas) MUST already have run
            expect(order.slice(0, 2)).toEqual(['forceRenderSync', 'drawImage(sourceCanvas)']);

            await pending;
            expect(order.slice(0, 3)).toEqual([
                'forceRenderSync',
                'drawImage(sourceCanvas)',
                'rasterizeSvg'
            ]);
            expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
            expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
        } finally {
            appEvents.off('forceRenderSync', onForceRender);
        }
    });

    it('skips CVD pixel processing and Vision pill when applyCvdOnExport is false', async () => {
        globalThis.Image = class FastImage {
            constructor() {
                this.width = 280;
                this.height = 280;
                this.naturalWidth = 280;
                this.naturalHeight = 280;
            }
            set src(_url) {
                queueMicrotask(() => this.onload?.());
            }
        };

        const exporter = new PracticeExporter();
        const result = await exporter.generateSheet({
            canvas: makeSourceCanvas(1280, 720),
            diagramSvg: createFakeSvgElement(),
            preset: { id: 'no-cvd', name: { en: 'No CVD', es: 'Sin CVD' } },
            lights: [],
            lang: 'en',
            cvdMode: 'deuteranopia',
            applyCvdOnExport: false,
            triggerDownload: false
        });

        const totalGetImageData = createdCanvases.reduce(
            (sum, c) => sum + c.__calls.getImageDataCount,
            0
        );
        expect(totalGetImageData).toBe(0);
        expect(result.metadata.cvdMode).toBe('normal');

        const sheet = createdCanvases[createdCanvases.length - 1];
        const allText = sheet.__calls.fillText.map((c) => c.text).join('\n');
        expect(allText).not.toMatch(/Vision:|Visión:|Deuteranopia/i);
    });

    it('degrades gracefully without rejecting when getImageData throws SecurityError on a tainted canvas', async () => {
        canvasFactoryOptions.throwOnGetImageData = true;

        const exporter = new PracticeExporter();
        const result = await exporter.generateSheet({
            canvas: makeSourceCanvas(800, 600),
            preset: { id: 'tainted', name: { en: 'Tainted', es: 'Tainted' } },
            lights: [],
            lang: 'en',
            cvdMode: 'protanopia',
            applyCvdOnExport: true,
            triggerDownload: false
        });

        expect(result.dataUrl).toBe('data:image/png;base64,MOCKPNG');
        expect(result.metadata.cvdMode).toBe('protanopia');
        expect(createdCanvases[0].__calls.getImageDataCount).toBe(1);
        expect(createdCanvases[0].__calls.putImageDataCount).toBe(0);
    });

    it('computes letterbox coordinates for 16:9 canvas and pillarbox coordinates for portrait canvas', async () => {
        const exporter = new PracticeExporter();

        // 16:9 landscape (1600x900) -> srcAspect (1.778) > dstAspect (900/660 = 1.364) -> letterboxed
        await exporter.generateSheet({
            canvas: makeSourceCanvas(1600, 900),
            preset: { id: 'wide', name: { en: 'Wide', es: 'Ancho' } },
            lights: [],
            lang: 'en',
            triggerDownload: false
        });
        const wideSheet = createdCanvases[createdCanvases.length - 1];
        const wideDraw = wideSheet.__calls.drawImage[0];
        const [, wideX, wideY, wideW, wideH] = wideDraw;
        expect(wideX).toBe(40);
        expect(wideW).toBe(900);
        expect(wideY).toBeGreaterThan(108);
        expect(wideH).toBeCloseTo(900 / (1600 / 900), 4);
        expect(wideY).toBeCloseTo(108 + (660 - wideH) * 0.5, 4);

        // Portrait (400x800) -> srcAspect (0.5) <= dstAspect (1.364) -> pillarboxed
        createdCanvases.length = 0;
        await exporter.generateSheet({
            canvas: makeSourceCanvas(400, 800),
            preset: { id: 'tall', name: { en: 'Tall', es: 'Alto' } },
            lights: [],
            lang: 'en',
            triggerDownload: false
        });
        const tallSheet = createdCanvases[createdCanvases.length - 1];
        const tallDraw = tallSheet.__calls.drawImage[0];
        const [, tallX, tallY, tallW, tallH] = tallDraw;
        expect(tallY).toBe(108);
        expect(tallH).toBe(660);
        expect(tallX).toBeGreaterThan(40);
        expect(tallW).toBeCloseTo(660 * 0.5, 4);
        expect(tallX).toBeCloseTo(40 + (900 - tallW) * 0.5, 4);
    });

    it('revokes Blob URL strictly 1:1, clears image handlers, and draws fallback ring on img.onerror, 1200ms timeout, and sync throw', async () => {
        const exporter = new PracticeExporter();

        // 1) img.onerror path
        let lastImg = null;
        globalThis.Image = class ErrorImage {
            constructor() {
                lastImg = this;
            }
            set src(_url) {
                queueMicrotask(() => this.onerror?.());
            }
        };

        await exporter.generateSheet({
            canvas: makeSourceCanvas(800, 600),
            diagramSvg: createFakeSvgElement(),
            preset: { id: 'err-svg', name: { en: 'Err', es: 'Err' } },
            lights: [],
            lang: 'en',
            triggerDownload: false
        });

        expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
        expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:chromalab-svg-test');
        expect(lastImg.onload).toBeNull();
        expect(lastImg.onerror).toBeNull();
        const errSheet = createdCanvases[createdCanvases.length - 1];
        expect(errSheet.__calls.arc).toHaveLength(1);
        expect(errSheet.__calls.arc[0]).toEqual([968 + 296, 108 + 136, 74, 0, Math.PI * 2]);

        // 2) 1200ms fake-timer timeout path (plus late onload/onerror cannot double-revoke)
        URL.createObjectURL.mockClear();
        URL.revokeObjectURL.mockClear();
        createdCanvases.length = 0;
        vi.useFakeTimers();

        let stalledImg = null;
        let savedOnload = null;
        globalThis.Image = class StalledImage {
            constructor() {
                stalledImg = this;
            }
            set src(_url) {
                savedOnload = this.onload;
            }
        };

        const timeoutPromise = exporter.generateSheet({
            canvas: makeSourceCanvas(800, 600),
            diagramSvg: createFakeSvgElement(),
            preset: { id: 'timeout-svg', name: { en: 'Timeout', es: 'Timeout' } },
            lights: [],
            lang: 'en',
            triggerDownload: false
        });

        await vi.advanceTimersByTimeAsync(1200);
        await timeoutPromise;

        expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
        expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
        expect(stalledImg.onload).toBeNull();
        expect(stalledImg.onerror).toBeNull();

        // Invoking stale captured callback after timeout must not cause a second revoke
        savedOnload?.();
        expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);

        const timeoutSheet = createdCanvases[createdCanvases.length - 1];
        expect(timeoutSheet.__calls.arc).toHaveLength(1);
        vi.useRealTimers();

        // 3) Synchronous throw after URL.createObjectURL (e.g. img.src setter throws) -> still 1:1 revoke
        URL.createObjectURL.mockClear();
        URL.revokeObjectURL.mockClear();
        createdCanvases.length = 0;

        globalThis.Image = class ThrowingImage {
            set src(_url) {
                throw new Error('Synthetic image src failure');
            }
        };

        await exporter.generateSheet({
            canvas: makeSourceCanvas(800, 600),
            diagramSvg: createFakeSvgElement(),
            preset: { id: 'throw-svg', name: { en: 'Throw', es: 'Throw' } },
            lights: [],
            lang: 'en',
            triggerDownload: false
        });

        expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
        expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
        const throwSheet = createdCanvases[createdCanvases.length - 1];
        expect(throwSheet.__calls.arc).toHaveLength(1);
    });

    it('renders authorName in the justification heading when provided and omits dash when empty', async () => {
        const exporter = new PracticeExporter();

        const withAuthor = await exporter.generateSheet({
            canvas: makeSourceCanvas(800, 600),
            preset: { id: 'author', name: { en: 'Study', es: 'Estudio' } },
            lights: [],
            lang: 'es',
            authorName: '  Camila Reyes  ',
            justification: 'Contraste cálido-frío en claroscuro.',
            triggerDownload: false
        });
        expect(withAuthor.metadata.authorName).toBe('Camila Reyes');
        const sheetWithAuthor = createdCanvases[createdCanvases.length - 1];
        expect(
            sheetWithAuthor.__calls.fillText.some((c) => c.text.endsWith(' — Camila Reyes'))
        ).toBe(true);

        createdCanvases.length = 0;
        await exporter.generateSheet({
            canvas: makeSourceCanvas(800, 600),
            preset: { id: 'no-author', name: { en: 'Study', es: 'Estudio' } },
            lights: [],
            lang: 'en',
            authorName: '   ',
            triggerDownload: false
        });
        const sheetWithoutAuthor = createdCanvases[createdCanvases.length - 1];
        const enHeading = getAppCopy('en').practiceSheet.justificationHeading;
        const headingTexts = sheetWithoutAuthor.__calls.fillText.map((c) => c.text);
        expect(headingTexts).toContain(enHeading);
        expect(headingTexts.some((t) => t.startsWith(`${enHeading} — `))).toBe(false);
    });

    it('creates an <a download> link and clicks it when triggerDownload is true, and skips when dataUrl is empty', async () => {
        const exporter = new PracticeExporter();

        const res = await exporter.generateSheet({
            canvas: makeSourceCanvas(800, 600),
            preset: { id: 'dl-test', name: { en: 'Download', es: 'Descarga' } },
            lights: [],
            lang: 'en',
            triggerDownload: true
        });

        expect(createdAnchors).toHaveLength(1);
        expect(createdAnchors[0].download).toBe(res.filename);
        expect(createdAnchors[0].href).toBe(res.dataUrl);
        expect(createdAnchors[0].click).toHaveBeenCalledTimes(1);

        // When sheet.toDataURL returns '', download click must be skipped
        createdAnchors.length = 0;
        canvasFactoryOptions.dataUrl = '';
        const emptyRes = await exporter.generateSheet({
            canvas: makeSourceCanvas(800, 600),
            preset: { id: 'dl-empty', name: { en: 'Empty', es: 'Vacío' } },
            lights: [],
            lang: 'en',
            triggerDownload: true
        });
        expect(emptyRes.dataUrl).toBe('');
        expect(createdAnchors).toHaveLength(0);
    });
});
