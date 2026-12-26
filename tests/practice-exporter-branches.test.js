// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import {
    PracticeExporter,
    buildPracticeSheetMetadata,
    sanitizeFilenameSegment
} from '../src/ui/PracticeExporter.js';
import { simulateCvdRgb } from '../src/utils/cvd.js';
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

    it('sanitizes presetId in download filename against path traversal, reserved chars, control chars, and bidi spoofing', () => {
        const meta = buildPracticeSheetMetadata({
            preset: { id: '../../a/b\\c:*?"<>|\u202E\x00' },
            lights: [],
            lang: 'en',
            timestamp: new Date('2026-04-12T10:20:30Z')
        });

        expect(meta.filename).toMatch(
            /^chromalab-practice-[a-z0-9_-]{1,48}-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.png$/
        );
        expect(meta.filename).not.toMatch(/[\\/\\:*?"<>|\u202A-\u202E\u2066-\u2069\x00-\x1F]/);

        expect(sanitizeFilenameSegment('../../..', 'studio', 48)).toBe('studio');
        expect(sanitizeFilenameSegment('x'.repeat(80), 'studio', 48)).toHaveLength(48);
    });

    it('sanitizes, caps, and clips authorName and justification including unbreakable tokens and early-stop wrapping', async () => {
        const exporter = new PracticeExporter();
        const maliciousAuthor = `Alice\nBob\u202E\x00 ${'W'.repeat(300)}`;
        const longJustification = `Line1\u202E\x07\n${'X'.repeat(250)} ${'word '.repeat(400)}`;

        const res = await exporter.generateSheet({
            canvas: makeSourceCanvas(800, 600),
            preset: { id: 'safe-id', name: { en: 'Study', es: 'Estudio' } },
            lights: [],
            lang: 'en',
            authorName: maliciousAuthor,
            justification: longJustification,
            triggerDownload: false
        });

        expect(res.metadata.authorName.length).toBeLessThanOrEqual(120);
        expect(res.metadata.authorName).not.toMatch(
            /[\r\n\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]/
        );
        expect(res.metadata.justification.length).toBeLessThanOrEqual(600);
        expect(res.metadata.justification).toContain('\n');
        expect(res.metadata.justification).not.toMatch(
            /[\x00-\x09\x0B-\x1F\x7F\u202A-\u202E\u2066-\u2069]/
        );

        const sheet = createdCanvases[createdCanvases.length - 1];
        const maxNoteWidth = 1520 - 48; // 1472px
        // Every text drawn inside the bottom note card (y >= 790) must fit within noteW - 48
        const noteCardDraws = sheet.__calls.fillText.filter((c) => c.y >= 790 && c.y < 930);
        expect(noteCardDraws.length).toBeGreaterThanOrEqual(2);
        // Heading + at most 3 justification lines = max 4 calls
        expect(noteCardDraws.length).toBeLessThanOrEqual(4);
        for (const draw of noteCardDraws) {
            expect(sheet.__ctx.measureText(draw.text).width).toBeLessThanOrEqual(maxNoteWidth);
        }

        // Single huge unbreakable 260-char token with narrow canvas width still fits <= maxNoteWidth
        createdCanvases.length = 0;
        await exporter.generateSheet({
            canvas: makeSourceCanvas(800, 600),
            preset: { id: 'token', name: { en: 'Token', es: 'Token' } },
            lights: [],
            lang: 'en',
            authorName: 'A'.repeat(240),
            justification: 'Z'.repeat(260),
            triggerDownload: false
        });
        const tokenSheet = createdCanvases[createdCanvases.length - 1];
        const tokenNoteDraws = tokenSheet.__calls.fillText.filter((c) => c.y >= 790 && c.y < 930);
        expect(tokenNoteDraws.length).toBeLessThanOrEqual(4);
        for (const draw of tokenNoteDraws) {
            expect(tokenSheet.__ctx.measureText(draw.text).width).toBeLessThanOrEqual(maxNoteWidth);
        }
        // Justification body lines (y >= 840) must have broken the 260-char token into <= 184-char chunks
        const bodyDraws = tokenNoteDraws.filter((c) => c.y >= 840);
        expect(bodyDraws.length).toBeGreaterThanOrEqual(2);
        expect(bodyDraws.length).toBeLessThanOrEqual(3);
    });

    it('rejects non-svg elements and strips dangerous SVG tags, event handlers, and external hrefs before XMLSerializer', async () => {
        const serializedStrings = [];
        const OrigXMLSerializer = globalThis.XMLSerializer;
        globalThis.XMLSerializer = class SpyXMLSerializer {
            serializeToString(node) {
                const str = new OrigXMLSerializer().serializeToString(node);
                serializedStrings.push(str);
                return str;
            }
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

            // 1) Non-SVG element is rejected cleanly without createObjectURL
            const div = document.createElement('div');
            div.textContent = 'not an svg';
            await exporter.generateSheet({
                canvas: makeSourceCanvas(800, 600),
                diagramSvg: div,
                preset: { id: 'non-svg', name: { en: 'NonSVG', es: 'NonSVG' } },
                lights: [],
                lang: 'en',
                triggerDownload: false
            });
            expect(URL.createObjectURL).not.toHaveBeenCalled();

            // 2) Malicious SVG has unsafe elements/attrs stripped while preserving safe shapes & #fragment href
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('onload', 'alert(1)');
            const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            circle.setAttribute('r', '50');
            circle.setAttribute('onclick', 'evil()');
            svg.appendChild(circle);

            const useSafe = document.createElementNS('http://www.w3.org/2000/svg', 'use');
            useSafe.setAttribute('href', '#safe-grad');
            svg.appendChild(useSafe);

            const useEvil = document.createElementNS('http://www.w3.org/2000/svg', 'use');
            useEvil.setAttribute('href', 'https://evil.example/a.svg#x');
            useEvil.setAttributeNS(
                'http://www.w3.org/1999/xlink',
                'xlink:href',
                'javascript:alert(1)'
            );
            svg.appendChild(useEvil);

            for (const tag of ['script', 'foreignObject', 'image', 'iframe', 'object', 'embed']) {
                const bad = document.createElementNS('http://www.w3.org/2000/svg', tag);
                bad.setAttribute('href', 'https://example.com/x.png');
                svg.appendChild(bad);
            }

            await exporter.generateSheet({
                canvas: makeSourceCanvas(800, 600),
                diagramSvg: svg,
                preset: { id: 'scrub-svg', name: { en: 'Scrub', es: 'Scrub' } },
                lights: [],
                lang: 'en',
                triggerDownload: false
            });

            expect(serializedStrings).toHaveLength(1);
            const out = serializedStrings[0];
            expect(out).toContain('<circle');
            expect(out).toContain('#safe-grad');
            expect(out).not.toMatch(/<(?:script|foreignObject|image|iframe|object|embed)\b/i);
            expect(out).not.toMatch(/\bon(?:load|click)\s*=/i);
            expect(out).not.toContain('https://evil.example');
            expect(out).not.toContain('https://example.com/x.png');
            expect(out).not.toContain('javascript:alert');
        } finally {
            globalThis.XMLSerializer = OrigXMLSerializer;
        }
    });

    it('guards sheet.toDataURL SecurityError by re-rendering without diagramDrawable and never throwing uncaught', async () => {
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

        // Case 1: first sheet.toDataURL throws SecurityError (tainted diagram), retry without diagram succeeds
        let toDataUrlAttempt = 0;
        const origImpl = document.createElement.getMockImplementation();
        document.createElement.mockImplementation((tagName, options) => {
            const el = origImpl(tagName, options);
            if (String(tagName).toLowerCase() === 'canvas') {
                el.toDataURL = vi.fn(() => {
                    toDataUrlAttempt += 1;
                    if (toDataUrlAttempt === 1) {
                        throw new DOMException('Tainted canvas', 'SecurityError');
                    }
                    return 'data:image/png;base64,RECOVERED';
                });
            }
            return el;
        });

        const exporter = new PracticeExporter();
        const recovered = await exporter.generateSheet({
            canvas: makeSourceCanvas(800, 600),
            diagramSvg: createFakeSvgElement(),
            preset: { id: 'taint-recover', name: { en: 'Recover', es: 'Recuperar' } },
            lights: [],
            lang: 'en',
            triggerDownload: false
        });

        expect(recovered.dataUrl).toBe('data:image/png;base64,RECOVERED');
        const fallbackSheet = createdCanvases[createdCanvases.length - 1];
        expect(fallbackSheet.__calls.arc).toHaveLength(1);

        // Case 2: even if toDataURL always throws SecurityError, resolves gracefully with empty dataUrl
        document.createElement.mockImplementation((tagName, options) => {
            const el = origImpl(tagName, options);
            if (String(tagName).toLowerCase() === 'canvas') {
                el.toDataURL = vi.fn(() => {
                    throw new DOMException('Always tainted', 'SecurityError');
                });
            }
            return el;
        });

        const empty = await exporter.generateSheet({
            canvas: makeSourceCanvas(800, 600),
            diagramSvg: createFakeSvgElement(),
            preset: { id: 'taint-all', name: { en: 'Always', es: 'Siempre' } },
            lights: [],
            lang: 'en',
            triggerDownload: true
        });
        expect(empty.dataUrl).toBe('');
    });

    it('caps Retina 2880x1800 snapshots to <=1800x1320, matches simulateCvdRgb LUT output within ±1, and ellipsizes long titles', async () => {
        const exporter = new PracticeExporter();

        // Capture transformed RGBA pixels from putImageData
        let capturedPixels = null;
        const origImpl = document.createElement.getMockImplementation();
        document.createElement.mockImplementation((tagName, options) => {
            const el = origImpl(tagName, options);
            if (String(tagName).toLowerCase() === 'canvas' && el.__ctx) {
                el.__ctx.putImageData = vi.fn((imgData) => {
                    capturedPixels = new Uint8ClampedArray(imgData.data);
                });
            }
            return el;
        });

        await exporter.generateSheet({
            canvas: makeSourceCanvas(2880, 1800),
            preset: {
                id: 'retina',
                name: { en: 'Very Long Study Title '.repeat(12), es: 'Título '.repeat(20) },
                category: { en: 'Category '.repeat(10), es: 'Categoría '.repeat(10) }
            },
            lights: [
                {
                    id: 'long-off',
                    name: {
                        en: 'Extremely Long Duplicated Softbox Key Light Copy Copy Copy',
                        es: 'Luz Principal Duplicada Muy Larga Copia Copia Copia'
                    },
                    type: 'key',
                    color: '#ffaa44',
                    intensity: 3,
                    position: { x: 2, y: 3, z: 2 },
                    enabled: false
                }
            ],
            lang: 'en',
            cvdMode: 'protanopia',
            applyCvdOnExport: true,
            triggerDownload: false
        });

        // Snapshot canvas capped to <= 1800x1320 while preserving 16:10 aspect ratio
        const snapshotCanvas = createdCanvases[0];
        expect(snapshotCanvas.width).toBe(1800);
        expect(snapshotCanvas.height).toBe(1125);

        // LUT CVD output matches reference simulateCvdRgb(220, 80, 40, 'protanopia') within ±1
        expect(capturedPixels).not.toBeNull();
        const ref = simulateCvdRgb(220, 80, 40, 'protanopia');
        expect(Math.abs(capturedPixels[0] - ref.r)).toBeLessThanOrEqual(1);
        expect(Math.abs(capturedPixels[1] - ref.g)).toBeLessThanOrEqual(1);
        expect(Math.abs(capturedPixels[2] - ref.b)).toBeLessThanOrEqual(1);

        // Long header subline & light title ellipsized with '…'
        const sheet = createdCanvases[createdCanvases.length - 1];
        const sublineDraw = sheet.__calls.fillText.find((c) => c.y === 64);
        const lightTitleDraw = sheet.__calls.fillText.find((c) =>
            c.text.startsWith('Extremely Long')
        );
        expect(sublineDraw?.text.endsWith('…')).toBe(true);
        expect(lightTitleDraw?.text.endsWith('…')).toBe(true);
    });
});
