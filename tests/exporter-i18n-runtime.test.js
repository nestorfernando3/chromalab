import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import * as domUtils from '../src/utils/dom.js';
import { appEvents } from '../src/utils/events.js';
import { computeRigTelemetry } from '../src/utils/rig-metrics.js';
import * as runtime from '../src/runtime.js';
import {
    getAppCopy,
    getLightTypeLabel,
    getSandboxTypeLabel,
    applyStaticTranslations,
    getGoLabDescription
} from '../src/localization.js';
import {
    PracticeExporter,
    formatPracticeLightRows,
    buildPracticeSheetMetadata
} from '../src/ui/PracticeExporter.js';

const ROOT_DIR = process.cwd();

function collectKeys(obj, prefix = '') {
    const keys = [];
    if (Array.isArray(obj)) {
        keys.push(`${prefix}[len=${obj.length}]`);
        obj.forEach((item, idx) => {
            if (item && typeof item === 'object') {
                keys.push(...collectKeys(item, `${prefix}.${idx}`));
            } else {
                keys.push(`${prefix}.${idx}:${typeof item}`);
            }
        });
        return keys;
    }
    if (obj && typeof obj === 'object') {
        for (const key of Object.keys(obj).sort()) {
            const path = prefix ? `${prefix}.${key}` : key;
            const val = obj[key];
            if (val && typeof val === 'object') {
                keys.push(...collectKeys(val, path));
            } else {
                keys.push(`${path}:${typeof val}`);
            }
        }
    }
    return keys;
}

function lookupPath(source, path) {
    return String(path || '')
        .split('.')
        .reduce(
            (val, key) =>
                val && Object.prototype.hasOwnProperty.call(val, key) ? val[key] : undefined,
            source
        );
}

class MockNode {
    constructor(tagName = '') {
        this.tagName = tagName.toUpperCase();
        this.className = '';
        this.id = '';
        this.innerHTML = '';
        this.outerHTML = '';
        this.srcdoc = '';
        this.onclick = null;
        this.href = '';
        this.src = '';
        this.action = '';
        this.srcset = '';
        this.poster = '';
        this.formAction = '';
        this.dataset = {};
        this.style = {};
        this.attributes = new Map();
        this.children = [];
        this.listeners = new Map();
        this.isContentEditable = false;
        this._closestMatch = null;
    }

    setAttribute(name, value) {
        this.attributes.set(name, String(value));
    }

    getAttribute(name) {
        return this.attributes.has(name) ? this.attributes.get(name) : null;
    }

    appendChild(child) {
        this.children.push(child);
        return child;
    }

    replaceChildren(...nodes) {
        this.children = [...nodes];
    }

    get textContent() {
        return this.children
            .map((c) => (typeof c === 'string' ? c : (c.text ?? c.textContent ?? '')))
            .join('');
    }

    addEventListener(type, fn) {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set());
        this.listeners.get(type).add(fn);
    }

    removeEventListener(type, fn) {
        this.listeners.get(type)?.delete(fn);
    }

    dispatchEvent(event) {
        for (const fn of this.listeners.get(event.type) || []) {
            fn(event);
        }
    }

    closest(selector) {
        if (this._closestMatch && this._closestMatch.includes(selector)) return this;
        return null;
    }
}

function installMockDocument(openDialogs = []) {
    const prevDocument = globalThis.document;
    const prevNode = globalThis.Node;

    globalThis.Node = MockNode;
    globalThis.document = {
        createElement(tag) {
            return new MockNode(tag);
        },
        createTextNode(text) {
            const n = new MockNode('#text');
            n.text = String(text);
            return n;
        },
        querySelector(selector) {
            if (selector === 'dialog[open]') return openDialogs[0] || null;
            return null;
        }
    };

    return () => {
        if (prevDocument === undefined) delete globalThis.document;
        else globalThis.document = prevDocument;
        if (prevNode === undefined) delete globalThis.Node;
        else globalThis.Node = prevNode;
    };
}

describe('src/utils/dom.js — security hardening & shared helpers', () => {
    let restoreDoc = null;

    afterEach(() => {
        restoreDoc?.();
        restoreDoc = null;
    });

    it('createElement silently rejects dangerous HTML/script sinks and on* handlers', () => {
        restoreDoc = installMockDocument();

        const div = domUtils.createElement('div', {
            id: 'safe-id',
            className: 'safe-class',
            innerHTML: '<img src=x onerror=alert(1)>',
            outerHTML: '<span>evil</span>',
            INNERHTML: '<b>caps</b>',
            srcdoc: '<script>alert(1)</script>',
            onclick: 'alert(1)',
            onClick: () => {},
            ONERROR: 'alert(2)',
            'data-role': 'card',
            'aria-label': 'Card'
        });

        expect(div.id).toBe('safe-id');
        expect(div.className).toBe('safe-class');
        expect(div.dataset.role).toBe('card');
        expect(div.getAttribute('aria-label')).toBe('Card');
        expect(div.innerHTML).toBe('');
        expect(div.outerHTML).toBe('');
        expect(div.srcdoc).toBe('');
        expect(div.getAttribute('onclick')).toBeNull();
        expect(div.getAttribute('onClick')).toBeNull();
        expect(div.getAttribute('ONERROR')).toBeNull();
        expect(div.getAttribute('srcdoc')).toBeNull();
        expect(div.onclick).toBeNull();
    });

    it('createElement blocks unsafe URI schemes on href/src/formaction/xlink:href while allowing safe URLs', () => {
        restoreDoc = installMockDocument();

        const badLink = domUtils.createElement('a', { href: '  JaVaScRiPt:alert(1)' }, ['Click']);
        expect(badLink.href).toBe('');
        expect(badLink.getAttribute('href')).toBeNull();

        const tabBadLink = domUtils.createElement('a', { href: '\tjava\nscript:void(0)' });
        expect(tabBadLink.href).toBe('');
        expect(tabBadLink.getAttribute('href')).toBeNull();

        const vbLink = domUtils.createElement('a', { href: 'vbscript:msgbox(1)' });
        expect(vbLink.href).toBe('');
        expect(vbLink.getAttribute('href')).toBeNull();

        const dataHtmlFrame = domUtils.createElement('iframe', {
            src: 'data:text/html,<script>alert(1)</script>'
        });
        expect(dataHtmlFrame.src).toBe('');
        expect(dataHtmlFrame.getAttribute('src')).toBeNull();

        const badFormAction = domUtils.createElement('button', {
            formaction: 'javascript:evil()'
        });
        expect(badFormAction.getAttribute('formaction')).toBeNull();

        const badXlink = domUtils.createElement('a', {
            'xlink:href': 'javascript:evil()'
        });
        expect(badXlink.getAttribute('xlink:href')).toBeNull();

        const safeLink = domUtils.createElement('a', { href: 'apartment.html?lang=en' }, ['Apt']);
        expect(safeLink.href).toBe('apartment.html?lang=en');
        expect(safeLink.textContent).toBe('Apt');

        const safeDataImg = domUtils.createElement('img', {
            src: 'data:image/png;base64,iVBORw0KGgo='
        });
        expect(safeDataImg.src).toBe('data:image/png;base64,iVBORw0KGgo=');
    });

    it('createElement blocks action/srcset/poster unsafe URIs and script-capable data: URIs while allowing safe raster data: URIs', () => {
        restoreDoc = installMockDocument();

        const badForm = domUtils.createElement('form', { action: 'javascript:alert(1)' });
        expect(badForm.action).toBe('');
        expect(badForm.getAttribute('action')).toBeNull();

        const badSvgLink = domUtils.createElement('a', {
            href: 'data:image/svg+xml,<svg onload=alert(1)>'
        });
        expect(badSvgLink.href).toBe('');
        expect(badSvgLink.getAttribute('href')).toBeNull();

        for (const unsafeDataUri of [
            'data:text/html,<script>alert(1)</script>',
            'data:application/xhtml+xml,<html/>',
            'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
            'data:text/xml,<root/>',
            'data:text/javascript,alert(1)',
            'data:application/javascript,alert(1)'
        ]) {
            const el = domUtils.createElement('a', { href: unsafeDataUri });
            expect(el.href, `Expected ${unsafeDataUri} to be blocked`).toBe('');
            expect(el.getAttribute('href')).toBeNull();
        }

        const badPoster = domUtils.createElement('video', {
            poster: 'data:image/svg+xml,<svg/>'
        });
        expect(badPoster.poster).toBe('');
        expect(badPoster.getAttribute('poster')).toBeNull();

        const badSrcset = domUtils.createElement('img', {
            srcset: 'safe.png 1x, javascript:alert(1) 2x'
        });
        expect(badSrcset.srcset).toBe('');
        expect(badSrcset.getAttribute('srcset')).toBeNull();

        const badSrcsetSvg = domUtils.createElement('img', {
            srcset: 'data:image/svg+xml,<svg/> 1x'
        });
        expect(badSrcsetSvg.srcset).toBe('');
        expect(badSrcsetSvg.getAttribute('srcset')).toBeNull();

        // Safe raster data: URIs and normal URLs pass through
        for (const safeUri of [
            'data:image/png;base64,iVBORw0KGgo=',
            'data:image/jpeg;base64,/9j/4AAQ=',
            'data:image/webp;base64,UklGRh4=',
            'data:image/gif;base64,R0lGODlh'
        ]) {
            const img = domUtils.createElement('img', { src: safeUri });
            expect(img.src).toBe(safeUri);
        }

        const safeForm = domUtils.createElement('form', { action: './submit' });
        expect(safeForm.action).toBe('./submit');

        const safePoster = domUtils.createElement('video', { poster: 'https://example.org/p.jpg' });
        expect(safePoster.poster).toBe('https://example.org/p.jpg');

        const safeSrcset = domUtils.createElement('img', {
            srcset: './thumb-1x.webp 1x, ./thumb-2x.webp 2x'
        });
        expect(safeSrcset.srcset).toBe('./thumb-1x.webp 1x, ./thumb-2x.webp 2x');
    });

    it('exports attachDialogLightDismiss and closes only on full outside pointerdown+pointerup', () => {
        expect(typeof domUtils.attachDialogLightDismiss).toBe('function');

        const dialog = new MockNode('dialog');
        dialog.getBoundingClientRect = () => ({
            left: 100,
            right: 400,
            top: 100,
            bottom: 300,
            width: 300,
            height: 200
        });

        const onClose = vi.fn();
        const detach = domUtils.attachDialogLightDismiss(dialog, onClose);

        // Inside press + inside release -> does not close
        dialog.dispatchEvent({ type: 'pointerdown', clientX: 200, clientY: 200 });
        dialog.dispatchEvent({ type: 'pointerup', clientX: 220, clientY: 220 });
        expect(onClose).not.toHaveBeenCalled();

        // Inside press + drag outside -> does not close
        dialog.dispatchEvent({ type: 'pointerdown', clientX: 200, clientY: 200 });
        dialog.dispatchEvent({ type: 'pointerup', clientX: 20, clientY: 20 });
        expect(onClose).not.toHaveBeenCalled();

        // Outside press + outside release -> closes
        dialog.dispatchEvent({ type: 'pointerdown', clientX: 10, clientY: 10 });
        dialog.dispatchEvent({ type: 'pointerup', clientX: 12, clientY: 12 });
        expect(onClose).toHaveBeenCalledTimes(1);

        // Detach removes listeners
        if (typeof detach === 'function') {
            detach();
            dialog.dispatchEvent({ type: 'pointerdown', clientX: 10, clientY: 10 });
            dialog.dispatchEvent({ type: 'pointerup', clientX: 12, clientY: 12 });
            expect(onClose).toHaveBeenCalledTimes(1);
        }
    });

    it('exports isEditableOrDialogTarget handling text vs non-text inputs, range nav keys, contenteditable, and open dialogs', () => {
        expect(typeof domUtils.isEditableOrDialogTarget).toBe('function');

        restoreDoc = installMockDocument([]);

        const btn = new MockNode('button');
        const input = new MockNode('input'); // missing type -> text input
        const textInput = new MockNode('input');
        textInput.setAttribute('type', 'text');
        const checkbox = new MockNode('input');
        checkbox.setAttribute('type', 'checkbox');
        const colorInput = new MockNode('input');
        colorInput.setAttribute('type', 'color');
        const rangeInput = new MockNode('input');
        rangeInput.setAttribute('type', 'range');
        const textarea = new MockNode('textarea');
        const select = new MockNode('select');
        const editable = new MockNode('div');
        editable.isContentEditable = true;
        const inDialog = new MockNode('button');
        inDialog._closestMatch = ['dialog[open]'];

        expect(domUtils.isEditableOrDialogTarget(null)).toBe(false);
        expect(domUtils.isEditableOrDialogTarget(btn)).toBe(false);
        expect(domUtils.isEditableOrDialogTarget(input)).toBe(true);
        expect(domUtils.isEditableOrDialogTarget(textInput)).toBe(true);
        expect(domUtils.isEditableOrDialogTarget(checkbox)).toBe(false);
        expect(domUtils.isEditableOrDialogTarget(colorInput)).toBe(false);
        expect(domUtils.isEditableOrDialogTarget(rangeInput)).toBe(false);
        expect(domUtils.isEditableOrDialogTarget(rangeInput, { key: 'ArrowRight' })).toBe(true);
        expect(domUtils.isEditableOrDialogTarget(rangeInput, { key: 'Home' })).toBe(true);
        expect(domUtils.isEditableOrDialogTarget(rangeInput, { key: 'w' })).toBe(false);
        expect(domUtils.isEditableOrDialogTarget(rangeInput, { key: 'm' })).toBe(false);
        expect(domUtils.isEditableOrDialogTarget(textarea)).toBe(true);
        expect(domUtils.isEditableOrDialogTarget(select)).toBe(true);
        expect(domUtils.isEditableOrDialogTarget(editable)).toBe(true);
        expect(domUtils.isEditableOrDialogTarget(inDialog)).toBe(true);

        restoreDoc();
        restoreDoc = installMockDocument([new MockNode('dialog')]);
        expect(domUtils.isEditableOrDialogTarget(btn)).toBe(true);
    });

    it('appEvents.on ignores duplicate (event, callback) registration so off() detaches cleanly with no leak', () => {
        const cb = vi.fn();
        appEvents.on('dupTestEvent', cb);
        appEvents.on('dupTestEvent', cb);

        appEvents.emit('dupTestEvent', 42);
        expect(cb).toHaveBeenCalledTimes(1);
        expect(cb).toHaveBeenCalledWith(42);

        appEvents.off('dupTestEvent', cb);
        appEvents.emit('dupTestEvent', 99);
        expect(cb).toHaveBeenCalledTimes(1);
    });
});

describe('src/runtime.js — storage safety & URL sync', () => {
    const origStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

    afterEach(() => {
        if (origStorageDesc) {
            Object.defineProperty(globalThis, 'localStorage', origStorageDesc);
        } else {
            delete globalThis.localStorage;
        }
        vi.restoreAllMocks();
    });

    it('parseRuntimeConfig and storeLanguage do not throw when localStorage getter throws SecurityError', () => {
        Object.defineProperty(globalThis, 'localStorage', {
            configurable: true,
            get() {
                const err = new Error('Blocked in sandboxed iframe');
                err.name = 'SecurityError';
                throw err;
            }
        });

        expect(() => runtime.parseRuntimeConfig('?lang=en&lesson=3&embed=1')).not.toThrow();
        const cfg = runtime.parseRuntimeConfig('?lang=en&lesson=3&embed=1');
        expect(cfg).toEqual({ language: 'en', lessonId: '3', embed: true });

        expect(() => runtime.storeLanguage('en')).not.toThrow();
    });

    it('parseRuntimeConfig and storeLanguage survive throwing getItem/setItem methods', () => {
        Object.defineProperty(globalThis, 'localStorage', {
            configurable: true,
            value: {
                getItem: () => {
                    throw new Error('SecurityError');
                },
                setItem: () => {
                    throw new Error('QuotaExceededError');
                }
            }
        });

        const cfg = runtime.parseRuntimeConfig('?lesson=2');
        expect(cfg.language).toBe('es');
        expect(cfg.lessonId).toBe('2');
        expect(() => runtime.storeLanguage('en')).not.toThrow();
    });

    it('syncLanguageUrl updates ?lang= via history.replaceState while preserving lesson, embed, and hash', () => {
        expect(typeof runtime.syncLanguageUrl).toBe('function');

        const replaceState = vi.fn();
        const mockWin = {
            location: {
                href: 'https://example.org/chromalab/?lesson=4&embed=1&lang=es#top',
                pathname: '/chromalab/',
                search: '?lesson=4&embed=1&lang=es',
                hash: '#top'
            },
            history: {
                state: { page: 1 },
                replaceState
            }
        };

        const nextUrl = runtime.syncLanguageUrl('en', mockWin);
        expect(replaceState).toHaveBeenCalledTimes(1);
        const calledUrl = replaceState.mock.calls[0][2];
        expect(calledUrl).toBe(nextUrl);
        expect(calledUrl).toContain('/chromalab/?');
        expect(calledUrl).toContain('lang=en');
        expect(calledUrl).toContain('lesson=4');
        expect(calledUrl).toContain('embed=1');
        expect(calledUrl.endsWith('#top')).toBe(true);
    });

    it('buildLocalizedPageHref builds localized links between index.html and apartment.html', () => {
        expect(typeof runtime.buildLocalizedPageHref).toBe('function');

        expect(runtime.buildLocalizedPageHref('apartment.html', 'en')).toBe(
            'apartment.html?lang=en'
        );
        expect(runtime.buildLocalizedPageHref('./', 'es')).toBe('./?lang=es');
        expect(runtime.buildLocalizedPageHref('./', 'en-US')).toBe('./?lang=en');
        expect(runtime.buildLocalizedPageHref('apartment.html?lesson=3&lang=es#view', 'en')).toBe(
            'apartment.html?lesson=3&lang=en#view'
        );
        expect(runtime.buildLocalizedPageHref('/chromalab/apartment.html', 'en')).toBe(
            '/chromalab/apartment.html?lang=en'
        );
        expect(
            runtime.buildLocalizedPageHref('./', 'es', { baseUrl: '/chromalab/', embed: '1' })
        ).toBe('/chromalab/?lang=es&embed=1');
        expect(
            runtime.buildLocalizedPageHref('./', 'en', { baseUrl: '/chromalab/', embed: true })
        ).toBe('/chromalab/?lang=en&embed=1');
        expect(
            runtime.buildLocalizedPageHref('./?embed=1', 'en', {
                baseUrl: '/chromalab/',
                embed: '1'
            })
        ).toBe('/chromalab/?lang=en&embed=1');
        expect(
            runtime.buildLocalizedPageHref('./?embed=1', 'en', {
                baseUrl: '/chromalab/',
                embed: false
            })
        ).toBe('/chromalab/?lang=en');
    });

    it('localizeValue resolves bilingual objects with normalizeLanguage, fallback, and preserveUnknown', () => {
        expect(runtime.localizeValue({ es: 'Hola', en: 'Hello' }, 'es')).toBe('Hola');
        expect(runtime.localizeValue({ es: 'Hola', en: 'Hello' }, 'en')).toBe('Hello');
        expect(runtime.localizeValue({ es: 'Hola', en: 'Hello' }, 'en-US')).toBe('Hello');
        expect(runtime.localizeValue({ es: 'Solo ES' }, 'en')).toBe('Solo ES');
        expect(runtime.localizeValue({ en: 'Only EN' }, 'es')).toBe('Only EN');
        expect(runtime.localizeValue('Plain text', 'en')).toBe('Plain text');
        expect(runtime.localizeValue(null, 'en')).toBe('');
        expect(runtime.localizeValue(undefined, 'en', { fallback: 'N/A' })).toBe('N/A');
        expect(runtime.localizeValue({}, 'en', { fallback: 'none' })).toBe('none');

        const unknownObj = { fr: 'Bonjour' };
        expect(runtime.localizeValue(unknownObj, 'en')).toBe('');
        expect(runtime.localizeValue(unknownObj, 'en', { preserveUnknown: true })).toBe(unknownObj);
        expect(runtime.localizeValue(null, 'en', { preserveUnknown: true })).toBeNull();
    });

    it('resolveAppUrl hardens leading ///./ paths while passing through valid protocol/data/blob URLs', () => {
        expect(runtime.resolveAppUrl('///./floor_albedo.webp', '')).toBe('./floor_albedo.webp');
        expect(runtime.resolveAppUrl('///./floor_albedo.webp', '/chromalab/')).toBe(
            '/chromalab/floor_albedo.webp'
        );
        expect(runtime.resolveAppUrl('/././models/head.glb', '/chromalab')).toBe(
            '/chromalab/models/head.glb'
        );
        expect(runtime.resolveAppUrl('//cdn.example.com/tex/floor.webp', '/chromalab/')).toBe(
            '//cdn.example.com/tex/floor.webp'
        );
        expect(runtime.resolveAppUrl('https://cdn.example.com/tex/floor.webp', '/chromalab/')).toBe(
            'https://cdn.example.com/tex/floor.webp'
        );
        expect(runtime.resolveAppUrl('data:image/png;base64,abc', '/chromalab/')).toBe(
            'data:image/png;base64,abc'
        );
        expect(runtime.resolveAppUrl('blob:https://example.org/123', '/chromalab/')).toBe(
            'blob:https://example.org/123'
        );
    });
});

describe('src/localization.js — ES/EN parity, dead key cleanup & unified ES labels', () => {
    it('ES and EN key trees in COPY are 100% symmetric', () => {
        const esCopy = getAppCopy('es');
        const enCopy = getAppCopy('en');

        expect(collectKeys(esCopy)).toEqual(collectKeys(enCopy));
    });

    it('removes dead COPY.*.apartment dictionary while preserving header apartment links and exports', () => {
        const esCopy = getAppCopy('es');
        const enCopy = getAppCopy('en');

        expect(esCopy.apartment).toBeUndefined();
        expect(enCopy.apartment).toBeUndefined();
        expect(typeof esCopy.header.apartmentTitle).toBe('string');
        expect(typeof enCopy.header.apartmentTitle).toBe('string');
        expect(typeof applyStaticTranslations).toBe('function');
        expect(typeof getGoLabDescription('es')).toBe('string');
        expect(typeof getGoLabDescription('en')).toBe('string');
    });

    it('unifies Spanish sandbox and light type labels (Puntual, Direccional, fallback Luz)', () => {
        const esCopy = getAppCopy('es');
        expect(esCopy.sandbox.addPoint).toBe('Puntual');
        expect(esCopy.sandbox.addDirectional).toBe('Direccional');
        expect(getLightTypeLabel('es', 'point')).toBe('Puntual');
        expect(getLightTypeLabel('es', 'directional')).toBe('Direccional');
        expect(getLightTypeLabel('es', 'light')).toBe('Luz');
        expect(getLightTypeLabel('es', '')).toBe('Luz');
        expect(getLightTypeLabel('en', 'light')).toBe('Light');
        expect(getLightTypeLabel('en', '')).toBe('Light');
        expect(getSandboxTypeLabel('es', 'point')).toBe('Puntual');
        expect(getSandboxTypeLabel('es', 'directional')).toBe('Direccional');
        expect(getSandboxTypeLabel('es', '')).toBe('Luz');
    });

    it('includes complete practiceSheet copy in both ES and EN', () => {
        for (const lang of ['es', 'en']) {
            const ps = getAppCopy(lang).practiceSheet;
            expect(ps).toBeDefined();
            for (const key of [
                'title',
                'diagramHeading',
                'lightsHeading',
                'justificationHeading',
                'fallbackNote',
                'footer',
                'visionLabel',
                'lightFallback',
                'studyFallback',
                'offBadge',
                'overflowMore',
                'ratioLabel',
                'backdropLabel',
                'angleLabel',
                'positionLabel'
            ]) {
                expect(typeof ps[key], `Missing practiceSheet.${key} in ${lang}`).toBe('string');
                expect(ps[key].length).toBeGreaterThan(0);
            }
        }
    });

    it('every data-i18n* attribute in studio.html resolves in both ES and EN', () => {
        const html = readFileSync(resolve(ROOT_DIR, 'studio.html'), 'utf8');
        const matches = [...html.matchAll(/data-i18n(?:-(?:title|aria|placeholder))?="([^"]+)"/g)];
        expect(matches.length).toBeGreaterThan(20);

        const esCopy = getAppCopy('es');
        const enCopy = getAppCopy('en');

        for (const [, keyPath] of matches) {
            const esVal = lookupPath(esCopy, keyPath);
            const enVal = lookupPath(enCopy, keyPath);
            expect(esVal, `Unresolved ES i18n key in index.html: ${keyPath}`).toBeDefined();
            expect(enVal, `Unresolved EN i18n key in index.html: ${keyPath}`).toBeDefined();
            if (Array.isArray(esVal)) {
                expect(esVal.length).toBeGreaterThan(0);
                expect(Array.isArray(enVal) && enVal.length > 0).toBe(true);
            } else {
                expect(typeof esVal).toBe('string');
                expect(esVal.trim().length).toBeGreaterThan(0);
                expect(typeof enVal).toBe('string');
                expect(enVal.trim().length).toBeGreaterThan(0);
            }
        }
    });
});

describe('src/ui/PracticeExporter.js — i18n, rig rigor, CVD diagram, contrast & CSS Color 4 deg', () => {
    function createMockCanvas2d(width = 1600, height = 1000) {
        const calls = {
            fillText: [],
            fillStyles: [],
            drawImage: [],
            getImageDataCount: 0,
            putImageDataCount: 0
        };
        let currentFillStyle = '#000000';
        const pixelData = new Uint8ClampedArray(4 * 4 * 4);
        for (let i = 0; i < pixelData.length; i += 4) {
            pixelData[i] = 255;
            pixelData[i + 1] = 0;
            pixelData[i + 2] = 0;
            pixelData[i + 3] = 255;
        }

        const ctx = {
            get fillStyle() {
                return currentFillStyle;
            },
            set fillStyle(v) {
                currentFillStyle = v;
                calls.fillStyles.push(v);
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
            arc: vi.fn(),
            closePath: vi.fn(),
            fill: vi.fn(),
            stroke: vi.fn(),
            save: vi.fn(),
            restore: vi.fn(),
            clip: vi.fn(),
            drawImage: vi.fn((...args) => {
                calls.drawImage.push(args);
            }),
            measureText: vi.fn((text) => ({ width: String(text || '').length * 8 })),
            fillText: vi.fn((text, x, y) => {
                calls.fillText.push({ text: String(text), x, y, fillStyle: currentFillStyle });
            }),
            getImageData: vi.fn(() => {
                calls.getImageDataCount++;
                return { data: new Uint8ClampedArray(pixelData) };
            }),
            putImageData: vi.fn(() => {
                calls.putImageDataCount++;
            })
        };

        return {
            width,
            height,
            calls,
            ctx,
            getContext: vi.fn(() => ctx),
            toDataURL: vi.fn(() => 'data:image/png;base64,MOCK')
        };
    }

    it('formatPracticeLightRows uses CSS Color 4 deg, polar angleDeg, and localized fallback names', () => {
        const rowsEs = formatPracticeLightRows(
            [
                {
                    type: 'point',
                    color: '#ff0000',
                    intensity: 2,
                    position: { x: 2, y: 3, z: -2 }
                }
            ],
            'es'
        );
        expect(rowsEs[0].hslCss).toBe('hsl(0deg 100% 50%)');
        expect(rowsEs[0].name).toBe('Luz 1');
        expect(rowsEs[0].typeLabel).toBe('Puntual');
        expect(typeof rowsEs[0].angleDeg).toBe('number');
        expect(rowsEs[0].angleDeg).toBe(45);

        const rowsEn = formatPracticeLightRows(
            [
                {
                    type: 'directional',
                    color: '#0080ff',
                    intensity: 1.5,
                    position: { x: 0, y: 2, z: -3 }
                }
            ],
            'en'
        );
        expect(rowsEn[0].hslCss).toBe('hsl(210deg 100% 50%)');
        expect(rowsEn[0].name).toBe('Light 1');
        expect(rowsEn[0].typeLabel).toBe('Directional');
        expect(rowsEn[0].angleDeg).toBe(0);
    });

    it('buildPracticeSheetMetadata localizes study fallback and computes backdrop, ratio, and overflow', () => {
        const metaEs = buildPracticeSheetMetadata({
            preset: { id: 'sandbox', background: '#1a2030' },
            lights: [
                {
                    id: 'k',
                    type: 'key',
                    color: '#ffaa00',
                    intensity: 3,
                    position: { x: 2, y: 3, z: 2 }
                },
                {
                    id: 'f',
                    type: 'fill',
                    color: '#0088ff',
                    intensity: 1.5,
                    position: { x: -2, y: 2, z: 2 }
                }
            ],
            lang: 'es'
        });

        expect(metaEs.lessonTitle).toBe('Estudio ChromaLab');
        expect(metaEs.backdropColor).toBe('#1A2030');
        expect(metaEs.backdropOklchCss).toMatch(/^oklch\(/);
        const expectedRatio = computeRigTelemetry(
            [
                {
                    id: 'k',
                    type: 'key',
                    color: '#ffaa00',
                    intensity: 3,
                    position: { x: 2, y: 3, z: 2 }
                },
                {
                    id: 'f',
                    type: 'fill',
                    color: '#0088ff',
                    intensity: 1.5,
                    position: { x: -2, y: 2, z: 2 }
                }
            ],
            '#1a2030'
        ).keyToFillRatio;
        expect(metaEs.keyToFillRatio).toBe(expectedRatio);
        expect(metaEs.overflowCount).toBe(0);

        const singleMeta = buildPracticeSheetMetadata({
            preset: { id: 'solo' },
            lights: [
                {
                    id: 'k',
                    type: 'key',
                    color: '#ffffff',
                    intensity: 2,
                    position: { x: 1, y: 2, z: 1 }
                }
            ],
            lang: 'en'
        });
        expect(singleMeta.lessonTitle).toBe('ChromaLab Study');
        expect(singleMeta.keyToFillRatio).toBeNull();
    });

    it('generateSheet in Spanish renders zero hardcoded English strings, includes polar angles, (x,y,z), OFF badge, backdrop, ratio, +N más, ellipsis, and #9ca3b5 fallback', async () => {
        const createdCanvases = [];
        const prevDoc = globalThis.document;
        globalThis.document = {
            createElement(tag) {
                if (tag === 'canvas') {
                    const c = createMockCanvas2d();
                    createdCanvases.push(c);
                    return c;
                }
                return new MockNode(tag);
            }
        };

        try {
            const sourceCanvas = createMockCanvas2d(1280, 720);
            const sevenLights = [
                {
                    id: 'l1',
                    name: { es: 'Principal', en: 'Key' },
                    type: 'key',
                    color: '#ff8800',
                    intensity: 3,
                    position: { x: 2, y: 3, z: -2 },
                    enabled: true
                },
                {
                    id: 'l2',
                    name: { es: 'Relleno', en: 'Fill' },
                    type: 'fill',
                    color: '#0088ff',
                    intensity: 1.5,
                    position: { x: -2, y: 2, z: 2 },
                    enabled: false
                },
                {
                    id: 'l3',
                    type: 'point',
                    color: '#00ff88',
                    intensity: 1,
                    position: { x: 1, y: 1, z: 1 },
                    enabled: true
                },
                {
                    id: 'l4',
                    type: 'directional',
                    color: '#ff00aa',
                    intensity: 1,
                    position: { x: 0, y: 4, z: -1 },
                    enabled: true
                },
                {
                    id: 'l5',
                    type: 'spot',
                    color: '#ffffff',
                    intensity: 1,
                    position: { x: 3, y: 2, z: 0 },
                    enabled: true
                },
                {
                    id: 'l6',
                    type: 'point',
                    color: '#cccccc',
                    intensity: 0.5,
                    position: { x: -1, y: 1, z: 1 },
                    enabled: true
                },
                {
                    id: 'l7',
                    type: 'point',
                    color: '#999999',
                    intensity: 0.5,
                    position: { x: 1, y: 1, z: -1 },
                    enabled: true
                }
            ];

            const exporter = new PracticeExporter();

            // 1) Spanish export with empty justification -> checks #9ca3b5 fallback color & zero English
            await exporter.generateSheet({
                canvas: sourceCanvas,
                preset: { id: 'p1', name: { es: 'Prueba', en: 'Test' }, background: '#112233' },
                lights: sevenLights,
                lang: 'es',
                justification: '',
                cvdMode: 'monochrome',
                applyCvdOnExport: true,
                triggerDownload: false
            });

            const sheetCanvas = createdCanvases[createdCanvases.length - 1];
            const texts = sheetCanvas.calls.fillText.map((c) => c.text);
            const joined = texts.join('\n');

            // Zero hardcoded English footer / CVD / raw types
            expect(joined).not.toContain('Open Virtual Color & Lighting Laboratory');
            expect(joined).not.toContain('CVD: MONOCHROME');
            expect(joined).not.toContain('(KEY ');
            expect(joined).not.toContain('(POINT ');
            expect(joined).not.toContain('(DIRECTIONAL ');

            // Localized ES strings
            expect(joined).toContain('Licencia MIT');
            expect(joined).toContain('Visión: Mono');
            expect(joined).toContain('Principal');
            expect(joined).toContain('Puntual');
            expect(joined).toContain('Direccional');
            expect(joined).toContain('+2 más');
            expect(joined).toContain('#112233');
            expect(joined).toContain('45°');
            expect(joined).toContain('(2, 3, -2)');
            expect(joined).toContain('APAGADA');

            // Fallback note uses >= 4.5:1 WCAG AA color #9ca3b5 (not #7b7b8d)
            const fallbackDraw = sheetCanvas.calls.fillText.find((c) =>
                c.text.includes('Sin nota escrita')
            );
            expect(fallbackDraw).toBeDefined();
            expect(fallbackDraw.fillStyle.toLowerCase()).toBe('#9ca3b5');
            expect(sheetCanvas.calls.fillStyles.map((s) => String(s).toLowerCase())).not.toContain(
                '#7b7b8d'
            );

            // 2) English export with 7 lights + long justification -> OFF badge, +2 more, Key/Fill ratio, ellipsis
            createdCanvases.length = 0;
            const longNote = Array.from({ length: 60 }, (_, i) => `justification${i}`).join(' ');
            await exporter.generateSheet({
                canvas: sourceCanvas,
                preset: { id: 'p1', name: { es: 'Prueba', en: 'Test' } },
                lights: sevenLights.map((l, idx) => ({ ...l, enabled: idx !== 2 })),
                lang: 'en',
                justification: longNote,
                cvdMode: 'deuteranopia',
                applyCvdOnExport: true,
                triggerDownload: false
            });

            const enSheet = createdCanvases[createdCanvases.length - 1];
            const enTexts = enSheet.calls.fillText.map((c) => c.text);
            const enJoined = enTexts.join('\n');
            const expectedEnRatio = computeRigTelemetry(
                sevenLights.map((l, idx) => ({ ...l, enabled: idx !== 2 })),
                '#080810'
            ).keyToFillRatio;
            expect(enJoined).toContain('Vision: Deuteranopia');
            expect(enJoined).toContain(`${expectedEnRatio}:1`);
            expect(enJoined).toContain('OFF');
            expect(enJoined).toContain('+2 more');
            expect(enTexts.some((t) => t.endsWith('…'))).toBe(true);
        } finally {
            if (prevDoc === undefined) delete globalThis.document;
            else globalThis.document = prevDoc;
        }
    });

    it('applies CVD filter to diagramImg as well when applyCvdOnExport is enabled', async () => {
        const createdCanvases = [];
        const prevDoc = globalThis.document;
        const prevXMLSerializer = globalThis.XMLSerializer;
        const prevImage = globalThis.Image;
        const origCreateObj = URL.createObjectURL;
        const origRevokeObj = URL.revokeObjectURL;

        globalThis.document = {
            createElement(tag) {
                if (tag === 'canvas') {
                    const c = createMockCanvas2d(280, 280);
                    createdCanvases.push(c);
                    return c;
                }
                return new MockNode(tag);
            }
        };
        globalThis.XMLSerializer = class {
            serializeToString() {
                return '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
            }
        };
        URL.createObjectURL = vi.fn(() => 'blob:mock-svg');
        URL.revokeObjectURL = vi.fn();
        globalThis.Image = class MockImage {
            constructor() {
                this.width = 280;
                this.height = 280;
                this.naturalWidth = 280;
                this.naturalHeight = 280;
            }
            set src(_v) {
                queueMicrotask(() => this.onload?.());
            }
        };

        try {
            const fakeSvg = {
                cloneNode() {
                    return { setAttribute: vi.fn() };
                }
            };
            const sourceCanvas = createMockCanvas2d(640, 480);
            const exporter = new PracticeExporter();

            await exporter.generateSheet({
                canvas: sourceCanvas,
                diagramSvg: fakeSvg,
                preset: { id: 'p1', name: { es: 'A', en: 'A' } },
                lights: [],
                lang: 'en',
                cvdMode: 'protanopia',
                applyCvdOnExport: true,
                triggerDownload: false
            });

            // Expect at least 2 canvases to have run CVD pixel processing:
            // 1) renderSnapshot, 2) diagramCanvas
            const cvdProcessedCanvases = createdCanvases.filter(
                (c) => c.calls.getImageDataCount > 0 && c.calls.putImageDataCount > 0
            );
            expect(cvdProcessedCanvases.length).toBeGreaterThanOrEqual(2);
        } finally {
            if (prevDoc === undefined) delete globalThis.document;
            else globalThis.document = prevDoc;
            if (prevXMLSerializer === undefined) delete globalThis.XMLSerializer;
            else globalThis.XMLSerializer = prevXMLSerializer;
            if (prevImage === undefined) delete globalThis.Image;
            else globalThis.Image = prevImage;
            URL.createObjectURL = origCreateObj;
            URL.revokeObjectURL = origRevokeObj;
        }
    });
});
