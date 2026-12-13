// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { ApartmentUI } from '../src/apartment/apartment-ui.js';
import { getApartmentCopy } from '../src/apartment/apartment-i18n.js';
import { WARMTH_PRESETS, ZONE_IDS } from '../src/apartment/apartment-lighting.js';

const ROOT_DIR = process.cwd();
const APARTMENT_HTML = readFileSync(resolve(ROOT_DIR, 'apartment.html'), 'utf8');
const APARTMENT_CSS = readFileSync(resolve(ROOT_DIR, 'src/apartment/apartment.css'), 'utf8');
const APARTMENT_UI_SRC = readFileSync(resolve(ROOT_DIR, 'src/apartment/apartment-ui.js'), 'utf8');

function lookupPath(obj, path) {
    return String(path || '')
        .split('.')
        .reduce(
            (acc, key) =>
                acc && Object.prototype.hasOwnProperty.call(acc, key) ? acc[key] : undefined,
            obj
        );
}

function createMockLightingController(overrides = {}) {
    const state = {
        lessonId: overrides.lessonId ?? 'hsv',
        rigEnabled: true,
        rigIntensity: 1.35,
        syncZonesWithLesson: true,
        zones: {
            living: { enabled: true, intensity: 1.0, color: '#ffc98a', kelvin: 2700 },
            study: { enabled: true, intensity: 0.9, color: '#fff1e0', kelvin: 4000 },
            kitchen: { enabled: false, intensity: 1.2, color: '#c9e0ff', kelvin: 6500 }
        }
    };

    return {
        state,
        getState: vi.fn(() => JSON.parse(JSON.stringify(state))),
        setLesson: vi.fn((id) => {
            state.lessonId = id;
        }),
        setRigEnabled: vi.fn((val) => {
            state.rigEnabled = Boolean(val);
        }),
        setRigIntensity: vi.fn((val) => {
            state.rigIntensity = Number(val);
        }),
        setSyncZonesWithLesson: vi.fn((val) => {
            state.syncZonesWithLesson = Boolean(val);
        }),
        resetWarmLighting: vi.fn(),
        setZoneEnabled: vi.fn((zoneId, enabled) => {
            if (state.zones[zoneId]) state.zones[zoneId].enabled = Boolean(enabled);
        }),
        setZoneIntensity: vi.fn((zoneId, val) => {
            if (state.zones[zoneId]) state.zones[zoneId].intensity = Number(val);
        }),
        setZoneTemperature: vi.fn((zoneId, kelvin) => {
            if (state.zones[zoneId]) state.zones[zoneId].kelvin = kelvin;
        }),
        setZoneColor: vi.fn((zoneId, hex) => {
            if (state.zones[zoneId]) {
                state.zones[zoneId].color = hex;
                state.zones[zoneId].kelvin = null;
            }
        }),
        applyMoodPreset: vi.fn(() => true)
    };
}

function createMockWalkController() {
    return {
        position: { x: 0, z: 0 },
        eyeHeight: 1.62,
        yaw: 0,
        pitch: 0,
        teleportTo: vi.fn(() => true),
        setVirtualInput: vi.fn(),
        setPointerLook: vi.fn()
    };
}

function mockMatchMedia({ mobile = false, coarse = false, reducedMotion = false } = {}) {
    window.matchMedia = vi.fn((query) => {
        let matches = false;
        if (query.includes('max-width: 960px')) matches = mobile;
        else if (query.includes('pointer: coarse')) matches = coarse;
        else if (query.includes('prefers-reduced-motion: reduce')) matches = reducedMotion;
        return {
            matches,
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn()
        };
    });
}

function mountApartmentDom() {
    document.documentElement.innerHTML = APARTMENT_HTML.replace(/^<!doctype html>\s*/i, '');
}

function createPointerEvent(type, props = {}) {
    const evt = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(evt, {
        pointerId: 1,
        clientX: 0,
        clientY: 0,
        ...props
    });
    return evt;
}

describe('apartment.html security, PWA & semantic A11y', () => {
    beforeEach(() => {
        mountApartmentDom();
    });

    it('includes strict CSP (allowing wasm-unsafe-eval only) and no-referrer meta tags and removes duplicate manifest link', () => {
        const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
        expect(csp).not.toBeNull();
        const content = csp.getAttribute('content') || '';
        expect(content).toContain("default-src 'self'");
        expect(content).toContain("script-src 'self' 'wasm-unsafe-eval'");
        expect(content).toContain("connect-src 'self'");
        expect(content).toContain("object-src 'none'");
        expect(content).toContain("base-uri 'self'");
        expect(content).toContain("form-action 'self'");
        const scriptSrc = content.match(/script-src\s+[^;]+/)?.[0] || '';
        expect(scriptSrc).toContain("'self'");
        expect(scriptSrc).toContain("'wasm-unsafe-eval'");
        expect(scriptSrc).not.toContain("'unsafe-inline'");
        expect(scriptSrc).not.toMatch(/(?:^|\s)'unsafe-eval'(?:\s|$)/);

        const referrer = document.querySelector('meta[name="referrer"]');
        expect(referrer?.getAttribute('content')).toBe('no-referrer');

        // Duplicate hardcoded manifest link must be absent (VitePWA injects it)
        expect(document.querySelectorAll('link[rel="manifest"]')).toHaveLength(0);
    });

    it('wires canvas role/aria-label, hud.toggleSwitch, panels.expandAria, and teach.palette', () => {
        const canvas = document.getElementById('apartment-canvas');
        expect(canvas?.getAttribute('role')).toBe('img');
        expect(canvas?.getAttribute('data-i18n-aria')).toBeTruthy();
        expect(canvas?.getAttribute('aria-label')).toBeTruthy();

        const helpE = Array.from(document.querySelectorAll('#apt-help span')).find(
            (s) => s.querySelector('kbd')?.textContent?.trim() === 'E'
        );
        expect(helpE?.querySelector('em')?.getAttribute('data-i18n')).toBe('hud.toggleSwitch');

        const handles = document.querySelectorAll('.apt-sheet-handle');
        expect(handles.length).toBe(2);
        handles.forEach((h) => {
            expect(h.getAttribute('data-i18n-aria')).toBe('panels.expandAria');
        });

        const swatches = document.getElementById('apt-lesson-swatches');
        expect(swatches?.getAttribute('data-i18n-aria')).toBe('teach.palette');

        // Every data-i18n* key in apartment.html must resolve in both ES and EN
        const copyEs = getApartmentCopy('es');
        const copyEn = getApartmentCopy('en');
        for (const attr of ['data-i18n', 'data-i18n-title', 'data-i18n-aria']) {
            document.querySelectorAll(`[${attr}]`).forEach((el) => {
                const key = el.getAttribute(attr);
                expect(typeof lookupPath(copyEs, key), `Missing ES key ${key}`).toBe('string');
                expect(typeof lookupPath(copyEn, key), `Missing EN key ${key}`).toBe('string');
            });
        }
    });
});

describe('ApartmentUI security, Kelvin swatches, i18n, mobile sheets & A11y', () => {
    beforeEach(() => {
        mountApartmentDom();
        window.history.replaceState({}, '', '/apartment.html?lesson=triadic');
        localStorage.clear();
        mockMatchMedia({ mobile: false, coarse: false, reducedMotion: false });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('has zero innerHTML or insertAdjacentHTML sinks in apartment-ui.js', () => {
        expect(APARTMENT_UI_SRC).not.toMatch(/\.innerHTML\b/);
        expect(APARTMENT_UI_SRC).not.toMatch(/\.insertAdjacentHTML\b/);
    });

    it('uses sanitized payload.lessonId for exported Unity preset download filename', () => {
        const lightingController = createMockLightingController();
        const walkController = createMockWalkController();
        const ui = new ApartmentUI({ lightingController, walkController });
        lightingController.state.lessonId = '../../evil?upca/bad';

        const createObjUrl = vi.fn(() => 'blob:mock-url');
        const revokeObjUrl = vi.fn();
        URL.createObjectURL = createObjUrl;
        URL.revokeObjectURL = revokeObjUrl;

        let capturedDownload = null;
        const origCreateElement = document.createElement.bind(document);
        vi.spyOn(document, 'createElement').mockImplementation((tag) => {
            const el = origCreateElement(tag);
            if (tag === 'a') {
                el.click = () => {
                    capturedDownload = el.download;
                };
            }
            return el;
        });

        const payload = ui.exportUnityPreset();
        expect(payload.lessonId).toBe('hsv');
        expect(capturedDownload).toBe('apartment4a-hsv.json');
    });

    it('renders physical Kelvin blackbody color swatch dots inside each .apt-warmth-btn', () => {
        const ui = new ApartmentUI({
            lightingController: createMockLightingController(),
            walkController: createMockWalkController()
        });
        expect(ui).toBeDefined();

        const cards = document.querySelectorAll('.apt-zone-card');
        expect(cards).toHaveLength(ZONE_IDS.length);

        const expectedRgb = {
            warm: 'rgb(255, 201, 138)', // #ffc98a
            neutral: 'rgb(255, 241, 224)', // #fff1e0
            cool: 'rgb(201, 224, 255)' // #c9e0ff
        };
        expect(WARMTH_PRESETS.warm).toBe('#ffc98a');

        cards.forEach((card) => {
            const buttons = card.querySelectorAll('.apt-warmth-btn');
            expect(buttons).toHaveLength(3);
            buttons.forEach((btn) => {
                const swatch = btn.querySelector('.apt-warmth-swatch');
                expect(
                    swatch,
                    `Missing .apt-warmth-swatch in ${btn.dataset.warmth}`
                ).not.toBeNull();
                expect(swatch.style.background).toBe(expectedRgb[btn.dataset.warmth]);
            });
        });
    });

    it('syncs ?lang= via history.replaceState and updates .apt-back href on applyLanguage()', () => {
        const ui = new ApartmentUI({
            lightingController: createMockLightingController(),
            walkController: createMockWalkController(),
            initialLanguage: 'es'
        });

        expect(new URLSearchParams(window.location.search).get('lang')).toBe('es');
        expect(new URLSearchParams(window.location.search).get('lesson')).toBe('triadic');
        expect(document.querySelector('.apt-back')?.getAttribute('href')).toContain('lang=es');

        ui.applyLanguage('en');
        expect(new URLSearchParams(window.location.search).get('lang')).toBe('en');
        expect(new URLSearchParams(window.location.search).get('lesson')).toBe('triadic');
        expect(document.querySelector('.apt-back')?.getAttribute('href')).toContain('lang=en');
    });

    it('accounts for real rendered iOS safe-area bottom inset in _getSnapOffsets() with <= 1px jump on drag start', () => {
        mockMatchMedia({ mobile: true, coarse: true, reducedMotion: false });
        Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });

        const ui = new ApartmentUI({
            lightingController: createMockLightingController(),
            walkController: createMockWalkController()
        });

        const sheet = document.getElementById('teach-panel');
        const hud = document.getElementById('apt-hud');
        const sheetHeight = 658; // ~78dvh of 844
        const safeBottom = 34; // Face ID iPhone safe-area-inset-bottom
        const expectedCollapsedY = sheetHeight - 68 - safeBottom; // 556

        vi.spyOn(sheet, 'getBoundingClientRect').mockReturnValue({
            height: sheetHeight,
            width: 390,
            top: 844 - 68 - safeBottom,
            bottom: 844 + expectedCollapsedY,
            left: 0,
            right: 390,
            x: 0,
            y: 844 - 68 - safeBottom,
            toJSON: () => ({})
        });

        const origGetComputedStyle = window.getComputedStyle.bind(window);
        vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
            const base = origGetComputedStyle(el);
            if (el === hud) {
                return new Proxy(base, {
                    get(target, prop) {
                        if (prop === 'paddingBottom') return `${safeBottom}px`;
                        return typeof target[prop] === 'function'
                            ? target[prop].bind(target)
                            : target[prop];
                    }
                });
            }
            return base;
        });

        const offsets = ui._getSnapOffsets(sheet);
        expect(Math.abs(offsets.collapsed - expectedCollapsedY)).toBeLessThanOrEqual(1);

        const handle = document.querySelector('[data-sheet-handle="teach-panel"]');
        handle.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 1, clientY: 750 }));
        const appliedMatch = sheet.style.transform.match(/translate3d\(0,\s*([-\d.]+)px,\s*0\)/);
        expect(appliedMatch).not.toBeNull();
        expect(Math.abs(Number(appliedMatch[1]) - expectedCollapsedY)).toBeLessThanOrEqual(1);
    });

    it('guards #apt-joy-move and #apt-touch-look against secondary multi-touch hijack', () => {
        const walkController = createMockWalkController();
        const ui = new ApartmentUI({
            lightingController: createMockLightingController(),
            walkController
        });
        expect(ui).toBeDefined();

        // Joystick multi-touch guard
        const joyPad = document.getElementById('apt-joy-move');
        const ring = joyPad.querySelector('.apt-joy-ring');
        vi.spyOn(ring, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            width: 100,
            height: 100,
            right: 100,
            bottom: 100,
            x: 0,
            y: 0,
            toJSON: () => ({})
        });

        joyPad.dispatchEvent(
            createPointerEvent('pointerdown', { pointerId: 1, clientX: 50, clientY: 20 })
        );
        expect(walkController.setVirtualInput).toHaveBeenCalledTimes(1);

        // Secondary finger down/move must be ignored
        joyPad.dispatchEvent(
            createPointerEvent('pointerdown', { pointerId: 2, clientX: 80, clientY: 80 })
        );
        joyPad.dispatchEvent(
            createPointerEvent('pointermove', { pointerId: 2, clientX: 90, clientY: 90 })
        );
        expect(walkController.setVirtualInput).toHaveBeenCalledTimes(1);

        // Primary finger still moves cleanly
        joyPad.dispatchEvent(
            createPointerEvent('pointermove', { pointerId: 1, clientX: 50, clientY: 14 })
        );
        expect(walkController.setVirtualInput).toHaveBeenCalledTimes(2);

        // Look pad multi-touch guard
        const lookPad = document.getElementById('apt-touch-look');
        lookPad.dispatchEvent(
            createPointerEvent('pointerdown', { pointerId: 10, clientX: 100, clientY: 100 })
        );
        lookPad.dispatchEvent(
            createPointerEvent('pointerdown', { pointerId: 11, clientX: 200, clientY: 200 })
        );
        lookPad.dispatchEvent(
            createPointerEvent('pointermove', { pointerId: 11, clientX: 250, clientY: 250 })
        );
        expect(walkController.setPointerLook).not.toHaveBeenCalled();

        lookPad.dispatchEvent(
            createPointerEvent('pointermove', { pointerId: 10, clientX: 110, clientY: 100 })
        );
        expect(walkController.setPointerLook).toHaveBeenCalledTimes(1);
    });

    it('sets inert on inactive mobile sheets, cycles snap collapsed->half->expanded on keyboard/button, and collapses on Escape', () => {
        mockMatchMedia({ mobile: true, coarse: true, reducedMotion: false });
        const ui = new ApartmentUI({
            lightingController: createMockLightingController(),
            walkController: createMockWalkController()
        });

        const teachPanel = document.getElementById('teach-panel');
        const controlsPanel = document.getElementById('controls-panel');
        const teachSnapBtn = document.getElementById('apt-teach-snap-btn');

        // Initially teach-panel is active, controls-panel is inactive & inert
        expect(teachPanel.hasAttribute('inert')).toBe(false);
        expect(controlsPanel.hasAttribute('inert')).toBe(true);
        expect(controlsPanel.inert).toBe(true);

        // Snap button cycles collapsed -> half -> expanded -> collapsed
        expect(teachPanel.dataset.snap).toBe('collapsed');
        teachSnapBtn.click();
        expect(teachPanel.dataset.snap).toBe('half');
        teachSnapBtn.click();
        expect(teachPanel.dataset.snap).toBe('expanded');
        teachSnapBtn.click();
        expect(teachPanel.dataset.snap).toBe('collapsed');

        // Keyboard Enter on handle also advances collapsed -> half
        const teachHandle = document.querySelector('[data-sheet-handle="teach-panel"]');
        teachHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(teachPanel.dataset.snap).toBe('half');

        // Escape collapses active mobile sheet
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(teachPanel.dataset.snap).toBe('collapsed');

        // Switching to controls-panel flips inert
        ui.setSheetSnap('controls-panel', 'half');
        expect(controlsPanel.hasAttribute('inert')).toBe(false);
        expect(teachPanel.hasAttribute('inert')).toBe(true);
    });

    it('passes durationMs = 0 when prefers-reduced-motion: reduce is active', () => {
        mockMatchMedia({ mobile: false, coarse: false, reducedMotion: true });
        const lightingController = createMockLightingController();
        const ui = new ApartmentUI({
            lightingController,
            walkController: createMockWalkController()
        });

        lightingController.setLesson.mockClear();
        ui.selectLessonByIndex(2);
        expect(lightingController.setLesson).toHaveBeenCalledWith(expect.any(String), {
            durationMs: 0
        });
    });

    it('wires localized aria-label on lesson pills and swatch dots, and aria-valuetext on intensity sliders', () => {
        const ui = new ApartmentUI({
            lightingController: createMockLightingController(),
            walkController: createMockWalkController(),
            initialLanguage: 'es'
        });

        const firstPill = document.querySelector('.apt-lesson-dot');
        expect(firstPill?.getAttribute('aria-label')).toMatch(/^Lección 1:/);

        const firstSwatch = document.querySelector('.apt-swatch-dot');
        expect(firstSwatch?.getAttribute('role')).toBe('img');
        expect(firstSwatch?.getAttribute('aria-label')).toBeTruthy();

        const rigSlider = document.getElementById('apt-rig-intensity');
        expect(rigSlider?.getAttribute('aria-valuetext')).toBe('135%');
        rigSlider.value = '0.8';
        rigSlider.dispatchEvent(new Event('input', { bubbles: true }));
        expect(rigSlider.getAttribute('aria-valuetext')).toBe('80%');

        const livingRange = document.querySelector(
            '.apt-zone-card[data-zone-id="living"] .apt-range'
        );
        expect(livingRange?.getAttribute('aria-valuetext')).toBe('100%');
        livingRange.value = '1.45';
        livingRange.dispatchEvent(new Event('input', { bubbles: true }));
        expect(livingRange.getAttribute('aria-valuetext')).toBe('145%');

        // Switching language updates lesson pill aria-label to EN
        ui.applyLanguage('en');
        expect(document.querySelector('.apt-lesson-dot')?.getAttribute('aria-label')).toMatch(
            /^Lesson 1:/
        );
    });
});

describe('apartment.css DESIGN.md, Mobile & A11y rules', () => {
    it('styles .apt-zone-card as 12px card with .off opacity 0.7 and styles .apt-warmth-swatch', () => {
        expect(APARTMENT_CSS).toMatch(/\.apt-zone-card\s*\{[^}]*border-radius:\s*12px;[^}]*\}/s);
        expect(APARTMENT_CSS).toMatch(/\.apt-zone-card\.off\s*\{[^}]*opacity:\s*0\.7;/s);
        expect(APARTMENT_CSS).toMatch(/\.apt-warmth-swatch\s*\{[^}]*border-radius:\s*50%;/s);
    });

    it('scopes will-change: transform strictly to dragging joystick knob, disables spinner under reduced motion, and adds tabular-nums & title metrics', () => {
        const idleKnobRule = APARTMENT_CSS.match(/\.apt-joy-knob\s*\{[^}]*\}/)?.[0] || '';
        expect(idleKnobRule).not.toContain('will-change');

        const dragKnobRule =
            APARTMENT_CSS.match(/\.apt-joy-pad\.dragging\s+\.apt-joy-knob\s*\{[^}]*\}/)?.[0] || '';
        expect(dragKnobRule).toContain('will-change: transform');

        const reducedMotionBlock =
            APARTMENT_CSS.match(
                /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*$/m
            )?.[0] || '';
        expect(reducedMotionBlock).toMatch(/\.apt-spinner[\s\S]*?animation:\s*none;/);

        const pillBtnRule = APARTMENT_CSS.match(/\.apt-pill-btn\s*\{[^}]*\}/)?.[0] || '';
        expect(pillBtnRule).toContain('font-variant-numeric: tabular-nums');

        const titleNameRule = APARTMENT_CSS.match(/\.apt-title-name\s*\{[^}]*\}/)?.[0] || '';
        expect(titleNameRule).toContain('1.4375rem');
        expect(titleNameRule).toContain('line-height: 1.15');
        expect(titleNameRule).toContain('letter-spacing: 0.08em');
    });

    it('hardens touch caption contrast, coarse 44px targets, safe-area topbar, handle overlap, and sheet-open touch hiding', () => {
        const captionRules = APARTMENT_CSS.match(/\.apt-touch-caption\s*\{[^}]*\}/g) || [];
        const captionCss = captionRules.join('\n');
        expect(captionCss).toMatch(/background:\s*rgba\([^)]+\);/);
        expect(captionCss).toContain('border-radius: 999px;');

        // No 38px shrink on .apt-lang-btn
        expect(APARTMENT_CSS).not.toMatch(/\.apt-lang-btn\s*\{[^}]*min-height:\s*38px;/);
        expect(APARTMENT_CSS).not.toMatch(/\.apt-lang-btn\s*\{[^}]*min-width:\s*38px;/);

        // Coarse pointer rules include 4-column lesson pills, switch hit area, and range height
        expect(APARTMENT_CSS).toMatch(
            /@media\s*\(pointer:\s*coarse\)[\s\S]*?\.apt-lesson-pills\s*\{[^}]*repeat\(4,/s
        );
        expect(APARTMENT_CSS).toMatch(
            /@media\s*\(pointer:\s*coarse\)[\s\S]*?\.apt-switch::before/s
        );
        expect(APARTMENT_CSS).toMatch(
            /@media\s*\(pointer:\s*coarse\)[\s\S]*?\.apt-range\s*\{[^}]*min-height:\s*44px;/s
        );

        // Sheet handle ::before does not protrude -14px over header actions
        expect(APARTMENT_CSS).not.toContain('inset: -8px 0 -14px');

        // Mobile topbar preserves safe-area-inset-left/right
        const mobileBlock =
            APARTMENT_CSS.match(/@media\s*\(max-width:\s*960px\)\s*\{[\s\S]*?@media/m)?.[0] || '';
        expect(mobileBlock).toContain('env(safe-area-inset-left');
        expect(mobileBlock).toContain('env(safe-area-inset-right');

        // Sheet open hides touch pads with visibility: hidden and pointer-events: none
        expect(APARTMENT_CSS).toMatch(
            /body\.apt-sheet-open[\s\S]*?visibility:\s*hidden;[\s\S]*?pointer-events:\s*none;/s
        );
    });
});
