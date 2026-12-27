// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { ApartmentUI } from '../src/apartment/apartment-ui.js';
import { getApartmentCopy } from '../src/apartment/apartment-i18n.js';
import { WARMTH_PRESETS, ZONE_IDS, kelvinToHex } from '../src/apartment/apartment-lighting.js';
import {
    bindApartmentShortcuts,
    bindDesktopCanvasLook,
    isTouchSwitchModeActive,
    shouldRefreshSwitchPrompt,
    updateCrosshairSwitchPrompt,
    VIEWPOINT_SHORTCUT_IDS
} from '../src/apartment/apartment-main.js';
import { getPreset, getPresetNames } from '../src/presets.js';
import { CVD_MODES, getCvdFilterValues } from '../src/utils/cvd.js';

function collectKeys(obj, prefix = '') {
    const keys = [];
    for (const [k, v] of Object.entries(obj || {})) {
        const path = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
            keys.push(...collectKeys(v, path));
        } else {
            keys.push(path);
        }
    }
    return keys.sort();
}

const ROOT_DIR = process.cwd();
const APARTMENT_HTML = readFileSync(resolve(ROOT_DIR, 'index.html'), 'utf8');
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
            return true;
        }),
        toggleZone: vi.fn((zoneId) => {
            if (!state.zones[zoneId]) return false;
            state.zones[zoneId].enabled = !state.zones[zoneId].enabled;
            return true;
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
        applyMoodPreset: vi.fn(() => true),
        applyState: vi.fn((snapshot) => {
            if (!snapshot || typeof snapshot !== 'object') return false;
            if (typeof snapshot.lessonId === 'string' && snapshot.lessonId.trim()) {
                state.lessonId = snapshot.lessonId;
            }
            if (typeof snapshot.syncZonesWithLesson === 'boolean') {
                state.syncZonesWithLesson = snapshot.syncZonesWithLesson;
            } else {
                state.syncZonesWithLesson = false;
            }
            if (typeof snapshot.rigEnabled === 'boolean') {
                state.rigEnabled = snapshot.rigEnabled;
            }
            if (Number.isFinite(Number(snapshot.rigIntensity))) {
                state.rigIntensity = Number(snapshot.rigIntensity);
            }
            if (snapshot.zones && typeof snapshot.zones === 'object') {
                for (const zoneId of ZONE_IDS) {
                    const z = snapshot.zones[zoneId];
                    if (!z || !state.zones[zoneId]) continue;
                    if (typeof z.enabled === 'boolean') state.zones[zoneId].enabled = z.enabled;
                    if (Number.isFinite(Number(z.intensity))) {
                        state.zones[zoneId].intensity = Number(z.intensity);
                    }
                    if (
                        z.kelvin !== null &&
                        z.kelvin !== undefined &&
                        Number.isFinite(Number(z.kelvin))
                    ) {
                        state.zones[zoneId].kelvin = Math.round(Number(z.kelvin));
                        if (typeof z.color === 'string') state.zones[zoneId].color = z.color;
                    } else {
                        state.zones[zoneId].kelvin = null;
                        if (typeof z.color === 'string') state.zones[zoneId].color = z.color;
                    }
                }
            }
            return true;
        })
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

    it('includes strict offline-safe CSP (no wasm-unsafe-eval, no external font domains), %BASE_URL% links, and removes duplicate manifest link', () => {
        const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
        expect(csp).not.toBeNull();
        const content = csp.getAttribute('content') || '';
        expect(content).toContain("default-src 'self'");
        expect(content).toContain("script-src 'self'");
        expect(content).toContain("style-src 'self'");
        expect(content).toContain("font-src 'self'");
        expect(content).toContain("img-src 'self' data: blob:");
        expect(content).toContain("connect-src 'self'");
        expect(content).toContain("object-src 'none'");
        expect(content).toContain("base-uri 'self'");
        expect(content).toContain("form-action 'self'");

        const scriptSrc = content.match(/script-src\s+[^;]+/)?.[0] || '';
        expect(scriptSrc).toContain("'self'");
        expect(scriptSrc).not.toContain("'wasm-unsafe-eval'");
        expect(scriptSrc).not.toContain("'unsafe-inline'");
        expect(scriptSrc).not.toMatch(/(?:^|\s)'unsafe-eval'(?:\s|$)/);

        // Zero external Google Fonts links or domains
        expect(content).not.toContain('fonts.googleapis.com');
        expect(content).not.toContain('fonts.gstatic.com');
        expect(APARTMENT_HTML).not.toContain('fonts.googleapis.com');
        expect(APARTMENT_HTML).not.toContain('fonts.gstatic.com');

        // Head icons and back link use %BASE_URL% (zero fragile ./ paths)
        expect(document.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe(
            '%BASE_URL%icons/icon-192.png'
        );
        expect(document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href')).toBe(
            '%BASE_URL%icons/apple-touch-icon.png'
        );
        expect(document.querySelector('.apt-back')?.getAttribute('href')).toBe(
            '%BASE_URL%studio.html'
        );

        const referrer = document.querySelector('meta[name="referrer"]');
        expect(referrer?.getAttribute('content')).toBe('no-referrer');

        // Duplicate hardcoded manifest link must be absent (VitePWA injects it)
        expect(document.querySelectorAll('link[rel="manifest"]')).toHaveLength(0);
    });

    it('provides landmarks, skip link, live announcer, SVG uniformity (16-20px, 1.75 stroke), and 100% ES/EN i18n key symmetry', () => {
        // Skip link & <main> landmark
        const skipLink = document.querySelector('a.apt-skip-link');
        expect(skipLink).not.toBeNull();
        expect(skipLink?.getAttribute('href')).toBe('#apt-main');
        const mainEl = document.querySelector('main#apt-main');
        expect(mainEl).not.toBeNull();
        expect(mainEl?.contains(document.getElementById('apartment-canvas'))).toBe(true);

        // Unique aria-labels on both <aside> panels & <nav> for lesson stepper
        const teachAside = document.getElementById('teach-panel');
        const controlsAside = document.getElementById('controls-panel');
        expect(teachAside?.getAttribute('aria-label')).toBeTruthy();
        expect(controlsAside?.getAttribute('aria-label')).toBeTruthy();
        expect(teachAside?.getAttribute('aria-label')).not.toBe(
            controlsAside?.getAttribute('aria-label')
        );
        expect(
            document.querySelector('nav.apt-lesson-stepper')?.getAttribute('aria-label')
        ).toBeTruthy();

        // Single .sr-only live announcer & quiet #apt-render-status
        const announcer = document.getElementById('apt-sr-announcer');
        expect(announcer).not.toBeNull();
        expect(announcer?.classList.contains('sr-only')).toBe(true);
        expect(announcer?.getAttribute('role')).toBe('status');
        expect(announcer?.getAttribute('aria-live')).toBe('polite');
        expect(announcer?.getAttribute('aria-atomic')).toBe('true');
        expect(document.getElementById('apt-render-status')?.hasAttribute('aria-live')).toBe(false);

        // Role="group" on toggle grids and touch pads (no role="application")
        expect(document.getElementById('apt-viewpoints-grid')?.getAttribute('role')).toBe('group');
        expect(
            document.getElementById('apt-viewpoints-grid')?.getAttribute('aria-label')
        ).toBeTruthy();
        expect(document.getElementById('apt-moods-grid')?.getAttribute('role')).toBe('group');
        expect(document.getElementById('apt-moods-grid')?.getAttribute('aria-label')).toBeTruthy();
        expect(document.getElementById('apt-vision-grid')?.getAttribute('role')).toBe('group');
        expect(document.getElementById('apt-vision-grid')?.getAttribute('aria-label')).toBeTruthy();
        expect(document.getElementById('apt-joy-move')?.getAttribute('role')).toBe('group');
        expect(document.getElementById('apt-touch-look')?.getAttribute('role')).toBe('group');

        // Static aria-label & aria-controls on snap buttons, rig toggle, and sheet handles
        const teachSnapBtn = document.getElementById('apt-teach-snap-btn');
        const controlsSnapBtn = document.getElementById('apt-controls-snap-btn');
        const rigToggle = document.getElementById('apt-rig-toggle');
        expect(teachSnapBtn?.getAttribute('aria-label')).toBeTruthy();
        expect(teachSnapBtn?.getAttribute('aria-controls')).toBe('apt-teach-body');
        expect(controlsSnapBtn?.getAttribute('aria-label')).toBeTruthy();
        expect(controlsSnapBtn?.getAttribute('aria-controls')).toBe('apt-controls-body');
        expect(rigToggle?.getAttribute('aria-label')).toBeTruthy();

        document.querySelectorAll('.apt-sheet-handle').forEach((handle) => {
            expect(handle.hasAttribute('aria-expanded')).toBe(true);
            expect(handle.getAttribute('aria-controls')).toBeTruthy();
        });

        // #apt-switch-prompt is a tappable <button type="button">
        const switchPrompt = document.getElementById('apt-switch-prompt');
        expect(switchPrompt?.tagName).toBe('BUTTON');
        expect(switchPrompt?.getAttribute('type')).toBe('button');

        // Visually hidden linearRGB CVD filter defs
        const filterDefs = document.getElementById('apt-cvd-filter-defs');
        expect(filterDefs?.tagName.toLowerCase()).toBe('svg');
        for (const mode of CVD_MODES.filter((m) => m !== 'normal')) {
            const filterEl = filterDefs?.querySelector(`#cvd-${mode}`);
            expect(filterEl, `Missing #cvd-${mode}`).not.toBeNull();
            expect(filterEl?.getAttribute('color-interpolation-filters')).toBe('linearRGB');
            expect(filterEl?.querySelector('feColorMatrix')).not.toBeNull();
        }

        // All inline icon SVGs must be 16-20px with stroke-width="1.75"
        const iconSvgs = Array.from(document.querySelectorAll('svg')).filter(
            (svg) => svg.id !== 'apt-cvd-filter-defs'
        );
        expect(iconSvgs.length).toBeGreaterThanOrEqual(11);
        iconSvgs.forEach((svg) => {
            const w = Number(svg.getAttribute('width'));
            const h = Number(svg.getAttribute('height'));
            expect(w, `SVG width ${w} out of 16..20`).toBeGreaterThanOrEqual(16);
            expect(w, `SVG width ${w} out of 16..20`).toBeLessThanOrEqual(20);
            expect(h, `SVG height ${h} out of 16..20`).toBeGreaterThanOrEqual(16);
            expect(h, `SVG height ${h} out of 16..20`).toBeLessThanOrEqual(20);
            expect(svg.getAttribute('stroke-width')).toBe('1.75');
        });

        // 100% ES/EN i18n dictionary key symmetry
        expect(collectKeys(getApartmentCopy('es'))).toEqual(collectKeys(getApartmentCopy('en')));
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

    it('has zero innerHTML or insertAdjacentHTML sinks and lazily imports unity-bridge.js', () => {
        expect(APARTMENT_UI_SRC).not.toMatch(/\.innerHTML\b/);
        expect(APARTMENT_UI_SRC).not.toMatch(/\.insertAdjacentHTML\b/);
        expect(APARTMENT_UI_SRC).not.toMatch(
            /import\s+\{[^}]*\}\s+from\s+['"]\.\/unity-bridge\.js['"]/
        );
        expect(APARTMENT_UI_SRC).toMatch(/import\(\s*['"]\.\/unity-bridge\.js['"]\s*\)/);
    });

    it('uses sanitized payload.lessonId for exported Unity preset download filename (lazy async)', async () => {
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

        const payload = await ui.exportUnityPreset();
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

        const hexToRgbString = (hex) => {
            const clean = hex.replace('#', '');
            const r = Number.parseInt(clean.slice(0, 2), 16);
            const g = Number.parseInt(clean.slice(2, 4), 16);
            const b = Number.parseInt(clean.slice(4, 6), 16);
            return `rgb(${r}, ${g}, ${b})`;
        };
        const expectedRgb = {
            warm: hexToRgbString(WARMTH_PRESETS.warm),
            neutral: hexToRgbString(WARMTH_PRESETS.neutral),
            cool: hexToRgbString(WARMTH_PRESETS.cool)
        };
        expect(WARMTH_PRESETS.warm).toBe(kelvinToHex(2700));
        expect(WARMTH_PRESETS.neutral).toBe(kelvinToHex(4000));
        expect(WARMTH_PRESETS.cool).toBe(kelvinToHex(6500));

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

    it('anchors .apt-back href to BASE_URL studio.html (preserving lang & embed)', () => {
        window.history.replaceState({}, '', '/chromalab/?embed=1');
        const ui = new ApartmentUI({
            lightingController: createMockLightingController(),
            walkController: createMockWalkController(),
            initialLanguage: 'es',
            baseUrl: '/chromalab/'
        });

        const backHrefEs = document.querySelector('.apt-back')?.getAttribute('href');
        expect(backHrefEs).toBe('/chromalab/studio.html?lang=es&embed=1');
        expect(new URL(backHrefEs, window.location.href).pathname).toBe('/chromalab/studio.html');

        ui.applyLanguage('en');
        expect(document.querySelector('.apt-back')?.getAttribute('href')).toBe(
            '/chromalab/studio.html?lang=en&embed=1'
        );
    });

    it('supports all 5 linearRGB CVD/Mono vision modes strictly on #apartment-canvas with 0% idle GPU & live announcements', () => {
        const requestRender = vi.fn();
        const ui = new ApartmentUI({
            lightingController: createMockLightingController(),
            walkController: createMockWalkController(),
            requestRender,
            initialLanguage: 'es'
        });
        requestRender.mockClear();

        // Filter matrices synced from getCvdFilterValues()
        for (const mode of CVD_MODES.filter((m) => m !== 'normal')) {
            const matrix = document.querySelector(`#cvd-${mode} feColorMatrix`);
            expect(matrix?.getAttribute('values')).toBe(getCvdFilterValues(mode));
        }

        const canvas = document.getElementById('apartment-canvas');
        const hud = document.getElementById('apt-hud');
        const announcer = document.getElementById('apt-sr-announcer');

        for (const mode of ['protanopia', 'deuteranopia', 'tritanopia', 'monochrome']) {
            const btn = document.querySelector(`#apt-vision-grid [data-cvd="${mode}"]`);
            expect(btn, `Missing CVD button for ${mode}`).not.toBeNull();
            btn.click();
            expect(canvas.style.filter).toMatch(new RegExp(`url\\(["']?#cvd-${mode}["']?\\)`));
            expect(hud.style.filter).toBe('');
            expect(btn.getAttribute('aria-pressed')).toBe('true');
            expect(announcer?.textContent).toBeTruthy();
        }

        // Switching back to normal clears canvas filter and never wakes WebGL rAF
        const normalBtn = document.querySelector('#apt-vision-grid [data-cvd="normal"]');
        normalBtn.click();
        expect(canvas.style.filter).toBe('');
        expect(normalBtn.getAttribute('aria-pressed')).toBe('true');
        expect(requestRender).not.toHaveBeenCalled();

        // Bilingual EN labels update on applyLanguage
        ui.applyLanguage('en');
        expect(
            document.querySelector('#apt-vision-grid [data-cvd="monochrome"]')?.textContent?.trim()
        ).toMatch(/mono/i);
    });

    it('provides continuous 1800K-10000K Kelvin sliders synced bidirectionally with warmth presets, readout & Unity JSON', async () => {
        const lightingController = createMockLightingController();
        const ui = new ApartmentUI({
            lightingController,
            walkController: createMockWalkController(),
            initialLanguage: 'es'
        });

        const livingCard = document.querySelector('.apt-zone-card[data-zone-id="living"]');
        const livingSlider = livingCard?.querySelector('.apt-kelvin-range');
        expect(livingSlider).not.toBeNull();
        expect(livingSlider?.min).toBe('1800');
        expect(livingSlider?.max).toBe('10000');
        expect(livingSlider?.step).toBe('100');
        expect(livingSlider?.value).toBe('2700');
        expect(livingSlider?.getAttribute('aria-valuetext')).toBe('2700K');
        expect(livingSlider?.getAttribute('aria-label')).toContain('Temperatura');
        expect(livingCard?.querySelector('.apt-warmth-pills')?.getAttribute('role')).toBe('group');
        expect(
            livingCard?.querySelector('.apt-warmth-pills')?.getAttribute('aria-label')
        ).toBeTruthy();

        // Dialing 2000K on living zone
        livingSlider.value = '2000';
        livingSlider.dispatchEvent(new Event('input', { bubbles: true }));
        expect(lightingController.setZoneTemperature).toHaveBeenCalledWith('living', 2000, {
            durationMs: 0
        });
        expect(livingCard.querySelector('.apt-kelvin-readout')?.textContent).toBe('2000K');
        expect(livingSlider.getAttribute('aria-valuetext')).toBe('2000K');
        livingCard.querySelectorAll('.apt-warmth-btn').forEach((b) => {
            expect(b.getAttribute('aria-pressed')).toBe('false');
        });

        // Dialing 8500K on study zone & verifying Unity export round-trip
        const studyCard = document.querySelector('.apt-zone-card[data-zone-id="study"]');
        const studySlider = studyCard?.querySelector('.apt-kelvin-range');
        studySlider.value = '8500';
        studySlider.dispatchEvent(new Event('input', { bubbles: true }));
        expect(lightingController.setZoneTemperature).toHaveBeenCalledWith('study', 8500, {
            durationMs: 0
        });
        expect(studyCard.querySelector('.apt-kelvin-readout')?.textContent).toBe('8500K');

        URL.createObjectURL = vi.fn(() => 'blob:mock-url');
        URL.revokeObjectURL = vi.fn();
        const origCreateElement = document.createElement.bind(document);
        vi.spyOn(document, 'createElement').mockImplementation((tag) => {
            const el = origCreateElement(tag);
            if (tag === 'a') el.click = vi.fn();
            return el;
        });

        const payload = await ui.exportUnityPreset();
        expect(payload.zones.living.kelvin).toBe(2000);
        expect(payload.zones.study.kelvin).toBe(8500);

        // Clicking 6500K quick button syncs slider back to 6500K
        const coolBtn = livingCard.querySelector('.apt-warmth-btn[data-kelvin="6500"]');
        coolBtn.click();
        expect(livingSlider.value).toBe('6500');
        expect(livingSlider.getAttribute('aria-valuetext')).toBe('6500K');
    });

    it('stores and instantaneously swaps A/B lighting snapshots (durationMs: 0, locked camera, live announcements)', () => {
        const lightingController = createMockLightingController();
        const walkController = createMockWalkController();
        const requestRender = vi.fn();
        const ui = new ApartmentUI({
            lightingController,
            walkController,
            requestRender,
            initialLanguage: 'es'
        });

        const storeBtn = document.getElementById('apt-ab-store');
        const compareBtn = document.getElementById('apt-ab-compare');
        const announcer = document.getElementById('apt-sr-announcer');
        expect(storeBtn).not.toBeNull();
        expect(compareBtn).not.toBeNull();
        expect(compareBtn.disabled).toBe(true);
        expect(compareBtn.getAttribute('aria-pressed')).toBe('false');

        // Store A (living 2700K, rig 1.35)
        storeBtn.click();
        expect(compareBtn.disabled).toBe(false);
        expect(announcer?.textContent).toBeTruthy();

        // Modify lighting to state B (living 6500K, rig off, rig intensity 0.5)
        lightingController.state.rigEnabled = false;
        lightingController.state.rigIntensity = 0.5;
        lightingController.state.zones.living.kelvin = 6500;
        lightingController.state.zones.living.intensity = 1.6;
        lightingController.applyState.mockClear();
        walkController.teleportTo.mockClear();
        requestRender.mockClear();

        // Group role & stable aria-label on A/B controls
        const abRow = document.querySelector('.apt-ab-row');
        expect(abRow?.getAttribute('role')).toBe('group');
        expect(abRow?.getAttribute('aria-label')).toBeTruthy();
        const initialCompareAria = compareBtn.getAttribute('aria-label');
        expect(initialCompareAria).toBeTruthy();

        // Compare -> shows A atomically via applyState(..., { durationMs: 0 })
        compareBtn.click();
        expect(compareBtn.getAttribute('aria-pressed')).toBe('true');
        expect(compareBtn.getAttribute('aria-label')).toBe(initialCompareAria);
        expect(lightingController.applyState).toHaveBeenCalledTimes(1);
        expect(lightingController.applyState).toHaveBeenLastCalledWith(
            expect.objectContaining({
                lessonId: 'hsv',
                rigEnabled: true,
                rigIntensity: 1.35,
                zones: expect.objectContaining({
                    living: expect.objectContaining({ kelvin: 2700 })
                })
            }),
            { durationMs: 0 }
        );
        expect(walkController.teleportTo).not.toHaveBeenCalled();
        expect(requestRender).toHaveBeenCalledTimes(1);

        // Compare again -> restores B atomically via applyState(..., { durationMs: 0 })
        compareBtn.click();
        expect(compareBtn.getAttribute('aria-pressed')).toBe('false');
        expect(compareBtn.getAttribute('aria-label')).toBe(initialCompareAria);
        expect(lightingController.applyState).toHaveBeenCalledTimes(2);
        expect(lightingController.applyState).toHaveBeenLastCalledWith(
            expect.objectContaining({
                rigEnabled: false,
                rigIntensity: 0.5,
                zones: expect.objectContaining({
                    living: expect.objectContaining({ kelvin: 6500, intensity: 1.6 })
                })
            }),
            { durationMs: 0 }
        );
        expect(walkController.teleportTo).not.toHaveBeenCalled();
    });

    it('announces lesson, mood, viewpoint, and zone/wall-switch toggles via #apt-sr-announcer with \\u200B repeat toggle and natural ES/EN wording', () => {
        const lightingController = createMockLightingController();
        const walkController = createMockWalkController();
        const ui = new ApartmentUI({
            lightingController,
            walkController,
            initialLanguage: 'es'
        });

        const announcer = document.getElementById('apt-sr-announcer');
        const totalLessons = getPresetNames().length;

        ui.selectLessonByIndex(1);
        expect(announcer.textContent).toContain(`Lección 2 de ${totalLessons}`);

        ui.applyMoodPreset('cozy_2700k');
        expect(announcer.textContent).toMatch(/2700K/i);

        ui.teleportToViewpoint('kitchen');
        expect(announcer.textContent).toMatch(/Cocina/i);

        ui.announceZoneToggle('living', false);
        expect(announcer.textContent).toMatch(/Sala de estar.*apagada/i);

        // ES masculine zone name ("Rincón de estudio") has no gender mismatch
        ui.announceZoneToggle('study', true);
        expect(announcer.textContent).toMatch(/Rincón de estudio: luz encendida/i);

        // Repeated identical announcement toggles trailing \u200B so SRs re-read it
        ui.announce('Estado repetido');
        expect(announcer.textContent).toBe('Estado repetido');
        ui.announce('Estado repetido');
        expect(announcer.textContent).toBe('Estado repetido\u200B');
        ui.announce('Estado repetido');
        expect(announcer.textContent).toBe('Estado repetido');

        ui.applyLanguage('en');
        ui.selectLessonByIndex(1);
        expect(announcer.textContent).toContain(`Lesson 2 of ${totalLessons}`);
        ui.announceZoneToggle('living', true);
        expect(announcer.textContent).toMatch(/Living Room.*on/i);
    });

    it('moves focus cleanly before setting inert=true on mobile sheet switch, syncs handle aria-expanded, and fixes coarse touch toggle & switch prompt', () => {
        mockMatchMedia({ mobile: true, coarse: true, reducedMotion: false });
        const lightingController = createMockLightingController();
        const ui = new ApartmentUI({
            lightingController,
            walkController: createMockWalkController(),
            initialLanguage: 'es'
        });

        // Coarse pointer touch toggle off sets body.touch-controls-disabled
        const touchToggle = document.getElementById('apt-touch-toggle');
        expect(document.body.classList.contains('touch-controls-enabled')).toBe(true);
        expect(document.body.classList.contains('touch-controls-disabled')).toBe(false);
        touchToggle.click();
        expect(document.body.classList.contains('touch-controls-enabled')).toBe(false);
        expect(document.body.classList.contains('touch-controls-disabled')).toBe(true);
        expect(touchToggle.getAttribute('aria-pressed')).toBe('false');
        touchToggle.click();
        expect(document.body.classList.contains('touch-controls-enabled')).toBe(true);
        expect(document.body.classList.contains('touch-controls-disabled')).toBe(false);

        // Switch prompt uses touch copy in touch mode and exposes dataset.zoneSwitch
        ui.setSwitchPrompt('living');
        const switchPrompt = document.getElementById('apt-switch-prompt');
        expect(switchPrompt.hidden).toBe(false);
        expect(switchPrompt.dataset.zoneSwitch).toBe('living');
        expect(switchPrompt.textContent).toMatch(/Toca para alternar Sala de estar/i);

        // Sheet handle aria-expanded syncs and switching sheets moves focus before inert=true
        const switchToControlsBtn = document.querySelector('[data-switch-sheet="controls-panel"]');
        switchToControlsBtn.focus();
        expect(document.activeElement).toBe(switchToControlsBtn);
        switchToControlsBtn.click();

        const teachPanel = document.getElementById('teach-panel');
        const controlsPanel = document.getElementById('controls-panel');
        const controlsHandle = document.querySelector('[data-sheet-handle="controls-panel"]');
        const controlsSnapBtn = document.getElementById('apt-controls-snap-btn');
        expect(teachPanel.inert).toBe(true);
        expect(controlsHandle?.getAttribute('aria-expanded')).toBe('true');
        expect(controlsPanel.contains(document.activeElement)).toBe(true);

        // Escape collapses sheet and returns focus from body to snap button
        const storeBtn = document.getElementById('apt-ab-store');
        storeBtn.focus();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(controlsPanel.dataset.snap).toBe('collapsed');
        expect(controlsHandle?.getAttribute('aria-expanded')).toBe('false');
        expect(document.activeElement).toBe(controlsSnapBtn);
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

    it('removes dead i18n keys hud.look and touch.sprintHint and delegates URL sync to syncLanguageUrl', () => {
        const es = getApartmentCopy('es');
        const en = getApartmentCopy('en');
        expect(es.hud).not.toHaveProperty('look');
        expect(en.hud).not.toHaveProperty('look');
        expect(es.touch).not.toHaveProperty('sprintHint');
        expect(en.touch).not.toHaveProperty('sprintHint');
        expect(es.controls.unityExportError).toBeTruthy();
        expect(en.controls.unityExportError).toBeTruthy();

        expect(APARTMENT_UI_SRC).toMatch(
            /import\s+\{[^}]*syncLanguageUrl[^}]*\}\s+from\s+['"]\.\.\/runtime\.js['"]/
        );
        expect(APARTMENT_UI_SRC).not.toContain('history.replaceState');
    });

    it('destroy() aborts document/window listeners idempotently, clears timers, and revokes pending Blob URLs 1:1', async () => {
        vi.useFakeTimers();
        try {
            mockMatchMedia({ mobile: true, coarse: true, reducedMotion: false });
            const lightingController = createMockLightingController();
            const walkController = createMockWalkController();
            const ui = new ApartmentUI({ lightingController, walkController });

            ui.setSheetSnap('teach-panel', 'half');
            const teachPanel = document.getElementById('teach-panel');
            expect(teachPanel.dataset.snap).toBe('half');

            const createObjUrl = vi.fn(() => 'blob:pending-teardown');
            const revokeObjUrl = vi.fn();
            URL.createObjectURL = createObjUrl;
            URL.revokeObjectURL = revokeObjUrl;

            const origCreateElement = document.createElement.bind(document);
            vi.spyOn(document, 'createElement').mockImplementation((tag) => {
                const el = origCreateElement(tag);
                if (tag === 'a') el.click = vi.fn();
                return el;
            });

            await ui.exportUnityPreset();
            const feedback = document.getElementById('apt-unity-feedback');
            expect(feedback.hidden).toBe(false);
            expect(createObjUrl).toHaveBeenCalledTimes(1);
            expect(revokeObjUrl).toHaveBeenCalledTimes(0);

            const syncSpy = vi.spyOn(ui, '_syncSheetLayout');
            const snapSpy = vi.spyOn(ui, 'setSheetSnap');

            // Idempotent destroy() called twice
            ui.destroy();
            ui.destroy();

            // Pending Blob URL revoked immediately and exactly once (1:1)
            expect(revokeObjUrl).toHaveBeenCalledTimes(1);
            expect(revokeObjUrl).toHaveBeenCalledWith('blob:pending-teardown');

            // Subsequent global events must not trigger aborted listeners
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            window.dispatchEvent(new Event('resize'));
            expect(snapSpy).not.toHaveBeenCalled();
            expect(syncSpy).not.toHaveBeenCalled();
            expect(teachPanel.dataset.snap).toBe('half');

            // Advancing timers must not double-revoke or mutate hidden feedback state
            vi.advanceTimersByTime(10000);
            expect(revokeObjUrl).toHaveBeenCalledTimes(1);
            expect(feedback.hidden).toBe(false);
        } finally {
            vi.useRealTimers();
        }
    });

    it('recovers walkController idle state when releasePointerCapture throws or lostpointercapture fires on joystick, touch-look, and sheet handles', () => {
        mockMatchMedia({ mobile: true, coarse: true, reducedMotion: false });
        const walkController = createMockWalkController();
        const requestRender = vi.fn();
        const ui = new ApartmentUI({
            lightingController: createMockLightingController(),
            walkController,
            requestRender
        });

        // 1) Joystick: throwing setPointerCapture / releasePointerCapture still zeroes virtual input
        const joyPad = document.getElementById('apt-joy-move');
        const joyKnob = document.getElementById('apt-joy-knob');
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
        joyPad.setPointerCapture = vi.fn(() => {
            throw new DOMException('Not found', 'NotFoundError');
        });
        joyPad.releasePointerCapture = vi.fn(() => {
            throw new DOMException('Not found', 'NotFoundError');
        });

        expect(() =>
            joyPad.dispatchEvent(
                createPointerEvent('pointerdown', { pointerId: 1, clientX: 50, clientY: 15 })
            )
        ).not.toThrow();
        expect(joyPad.classList.contains('dragging')).toBe(true);
        expect(walkController.setVirtualInput).toHaveBeenCalledTimes(1);

        expect(() =>
            joyPad.dispatchEvent(createPointerEvent('pointerup', { pointerId: 1 }))
        ).not.toThrow();
        expect(walkController.setVirtualInput).toHaveBeenLastCalledWith(0, 0, false);
        expect(joyPad.classList.contains('dragging')).toBe(false);
        expect(joyKnob.style.transform).toBe('');

        // 2) Joystick: lostpointercapture restores idle state
        walkController.setVirtualInput.mockClear();
        joyPad.dispatchEvent(
            createPointerEvent('pointerdown', { pointerId: 2, clientX: 50, clientY: 10 })
        );
        expect(joyPad.classList.contains('dragging')).toBe(true);
        joyPad.dispatchEvent(createPointerEvent('lostpointercapture', { pointerId: 2 }));
        expect(walkController.setVirtualInput).toHaveBeenLastCalledWith(0, 0, false);
        expect(joyPad.classList.contains('dragging')).toBe(false);
        expect(joyKnob.style.transform).toBe('');

        // 3) Touch-look pad: throwing capture + lostpointercapture cleans dragging state
        const lookPad = document.getElementById('apt-touch-look');
        lookPad.setPointerCapture = vi.fn(() => {
            throw new DOMException('Not found', 'NotFoundError');
        });
        lookPad.releasePointerCapture = vi.fn(() => {
            throw new DOMException('Not found', 'NotFoundError');
        });

        expect(() =>
            lookPad.dispatchEvent(
                createPointerEvent('pointerdown', { pointerId: 3, clientX: 100, clientY: 100 })
            )
        ).not.toThrow();
        expect(lookPad.classList.contains('dragging')).toBe(true);
        expect(() =>
            lookPad.dispatchEvent(createPointerEvent('lostpointercapture', { pointerId: 3 }))
        ).not.toThrow();
        expect(lookPad.classList.contains('dragging')).toBe(false);
        lookPad.dispatchEvent(
            createPointerEvent('pointermove', { pointerId: 3, clientX: 140, clientY: 100 })
        );
        expect(walkController.setPointerLook).not.toHaveBeenCalled();

        // 4) Sheet drag handle: throwing capture + lostpointercapture clears swiping state
        const handle = document.querySelector('[data-sheet-handle="teach-panel"]');
        const teachPanel = document.getElementById('teach-panel');
        handle.setPointerCapture = vi.fn(() => {
            throw new DOMException('Not found', 'NotFoundError');
        });
        handle.releasePointerCapture = vi.fn(() => {
            throw new DOMException('Not found', 'NotFoundError');
        });

        expect(() =>
            handle.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 4, clientY: 700 }))
        ).not.toThrow();
        expect(teachPanel.dataset.swiping).toBe('true');
        expect(() =>
            handle.dispatchEvent(createPointerEvent('lostpointercapture', { pointerId: 4 }))
        ).not.toThrow();
        expect(teachPanel.dataset.swiping).toBeUndefined();
        expect(teachPanel.style.transform).toBe('');

        ui.destroy();
    });

    it('handles exportUnityPreset() failures cleanly, always detaches anchor, revokes Blob URL 1:1, and shows error feedback', async () => {
        const lightingController = createMockLightingController();
        const ui = new ApartmentUI({
            lightingController,
            walkController: createMockWalkController(),
            initialLanguage: 'es'
        });

        // Case A: anchor.click() throws after URL.createObjectURL succeeds
        const createObjUrl = vi.fn(() => 'blob:failed-export');
        const revokeObjUrl = vi.fn();
        URL.createObjectURL = createObjUrl;
        URL.revokeObjectURL = revokeObjUrl;

        let createdAnchor = null;
        const origCreateElement = document.createElement.bind(document);
        vi.spyOn(document, 'createElement').mockImplementation((tag) => {
            const el = origCreateElement(tag);
            if (tag === 'a') {
                createdAnchor = el;
                el.click = () => {
                    throw new Error('Blocked download');
                };
            }
            return el;
        });

        const failedPayload = await ui.exportUnityPreset();
        expect(failedPayload).toBeNull();
        expect(createObjUrl).toHaveBeenCalledTimes(1);
        expect(revokeObjUrl).toHaveBeenCalledTimes(1);
        expect(revokeObjUrl).toHaveBeenCalledWith('blob:failed-export');
        expect(createdAnchor?.isConnected).toBe(false);

        const feedback = document.getElementById('apt-unity-feedback');
        expect(feedback.hidden).toBe(false);
        expect(feedback.textContent).toBe(getApartmentCopy('es').controls.unityExportError);

        // Case B: upstream failure before Blob creation resolves cleanly with localized EN error feedback
        ui.applyLanguage('en');
        lightingController.getState.mockImplementationOnce(() => {
            throw new Error('Controller failure');
        });
        const upstreamFail = await ui.exportUnityPreset();
        expect(upstreamFail).toBeNull();
        expect(createObjUrl).toHaveBeenCalledTimes(1);
        expect(revokeObjUrl).toHaveBeenCalledTimes(1);
        expect(feedback.hidden).toBe(false);
        expect(feedback.textContent).toBe(getApartmentCopy('en').controls.unityExportError);

        ui.destroy();
    });

    it('supports bidirectional Unity JSON preset import with pre-read guards, atomic restore, camera unpack, SR announcements, and destroy safety', async () => {
        const lightingController = createMockLightingController({ lessonId: 'hsv' });
        const walkController = createMockWalkController();
        const onTeleport = vi.fn(() => true);
        const onLook = vi.fn();
        const requestRender = vi.fn();
        const ui = new ApartmentUI({
            lightingController,
            walkController,
            onTeleport,
            onLook,
            requestRender,
            initialLanguage: 'es'
        });

        // HTML structure: 2-col .apt-unity-actions + hidden file input
        const actions = document.querySelector('.apt-unity-actions');
        expect(actions?.querySelector('#apt-unity-export-btn')).not.toBeNull();
        expect(actions?.querySelector('#apt-unity-import-btn')).not.toBeNull();
        const fileInput = document.getElementById('apt-unity-import-input');
        expect(fileInput?.getAttribute('type')).toBe('file');
        expect(fileInput?.classList.contains('sr-only')).toBe(true);
        expect(fileInput?.getAttribute('accept')).toBe('.json,application/json');
        expect(fileInput?.getAttribute('tabindex')).toBe('-1');
        expect(fileInput?.getAttribute('aria-hidden')).toBe('true');

        // Clicking #apt-unity-import-btn delegates to hidden file input
        const clickSpy = vi.spyOn(fileInput, 'click');
        document.getElementById('apt-unity-import-btn')?.click();
        expect(clickSpy).toHaveBeenCalledTimes(1);

        const feedback = document.getElementById('apt-unity-feedback');
        const announcer = document.getElementById('apt-sr-announcer');

        // 1. Pre-read guard: file > 65536 bytes rejects BEFORE slice/text
        const hugeSlice = vi.fn();
        const hugeText = vi.fn();
        const hugeFile = {
            name: 'huge.json',
            type: 'application/json',
            size: 65537,
            slice: hugeSlice,
            text: hugeText
        };
        expect(await ui.importUnityPreset(hugeFile)).toBeNull();
        expect(hugeSlice).not.toHaveBeenCalled();
        expect(hugeText).not.toHaveBeenCalled();
        expect(feedback.dataset.tone).toBe('error');
        expect(feedback.textContent).toBe(getApartmentCopy('es').controls.unityImportTooLarge);
        expect(announcer.textContent).toContain(
            getApartmentCopy('es').controls.unityImportTooLarge
        );

        // 2. Pre-read guard: 0-byte file rejects before read
        const emptySlice = vi.fn();
        expect(
            await ui.importUnityPreset({
                name: 'empty.json',
                type: 'application/json',
                size: 0,
                slice: emptySlice,
                text: vi.fn()
            })
        ).toBeNull();
        expect(emptySlice).not.toHaveBeenCalled();
        expect(feedback.dataset.tone).toBe('error');

        // 3. Pre-read guard: non-.json extension or HTML/binary MIME rejects before read
        const badMimeSlice = vi.fn();
        expect(
            await ui.importUnityPreset({
                name: 'evil.json',
                type: 'text/html',
                size: 120,
                slice: badMimeSlice,
                text: vi.fn()
            })
        ).toBeNull();
        expect(badMimeSlice).not.toHaveBeenCalled();
        expect(
            await ui.importUnityPreset({
                name: 'photo.png',
                type: 'image/png',
                size: 120,
                slice: badMimeSlice,
                text: vi.fn()
            })
        ).toBeNull();
        expect(badMimeSlice).not.toHaveBeenCalled();

        // 4. Malformed JSON leaves scene untouched with crimson error
        const badJson = '{ not valid json';
        lightingController.applyState.mockClear();
        onTeleport.mockClear();
        const badFile = new File([badJson], 'broken.json', { type: 'application/json' });
        expect(await ui.importUnityPreset(badFile)).toBeNull();
        expect(lightingController.applyState).not.toHaveBeenCalled();
        expect(onTeleport).not.toHaveBeenCalled();
        expect(feedback.dataset.tone).toBe('error');
        expect(feedback.textContent).toBe(getApartmentCopy('es').controls.unityImportError);

        // 5. Valid preset restores lighting, lesson panel, unpacked camera pose, clears viewpoint highlight
        const validPreset = {
            schemaVersion: '1.0.0',
            sceneName: 'Apartment4A',
            lessonId: 'complementary',
            rig: { enabled: true, intensity: 1.8 },
            zones: {
                living: { enabled: true, intensity: 1.2, kelvin: 3200 },
                study: { enabled: false, intensity: 0.7, kelvin: 5000 },
                kitchen: { enabled: true, intensity: 1.0, kelvin: 6500 }
            },
            camera: {
                position: { x: 1.25, y: 1.62, z: -0.5 },
                yawDeg: 90,
                pitchDeg: 10
            }
        };
        requestRender.mockClear();
        onLook.mockClear();
        onTeleport.mockClear();
        const validFile = new File([JSON.stringify(validPreset)], 'scene.json', {
            type: 'application/json'
        });
        const imported = await ui.importUnityPreset(validFile);
        expect(imported).not.toBeNull();
        expect(lightingController.applyState).toHaveBeenCalledWith(imported, { durationMs: 0 });
        expect(onTeleport).toHaveBeenCalledTimes(1);
        const [pose] = onTeleport.mock.calls[0];
        expect(pose.x).toBeCloseTo(1.25, 4);
        expect(pose.z).toBeCloseTo(0.5, 4); // Unity Z inverted back to Three.js Z
        expect(Number.isFinite(pose.yaw)).toBe(true);
        expect(Number.isFinite(pose.pitch)).toBe(true);
        expect(onLook).toHaveBeenCalled();
        expect(requestRender).toHaveBeenCalled();
        expect(feedback.dataset.tone).toBe('success');
        expect(feedback.textContent).toBe(getApartmentCopy('es').controls.unityImported);
        expect(announcer.textContent).toContain(getApartmentCopy('es').controls.unityImported);

        // Lesson panel synced to 'complementary'
        const compIdx = getPresetNames().indexOf('complementary');
        expect(ui.currentLessonIndex).toBe(compIdx);
        expect(document.getElementById('apt-lesson-title')?.textContent).toBe(
            getPreset('complementary', 'es').name
        );

        // Active viewpoint highlight cleared on custom camera restore
        document.querySelectorAll('#apt-viewpoints-grid [data-viewpoint]').forEach((btn) => {
            expect(btn.getAttribute('aria-pressed')).toBe('false');
            expect(btn.classList.contains('active')).toBe(false);
        });

        // Export also announces via #apt-sr-announcer and sets data-tone="success"
        URL.createObjectURL = vi.fn(() => 'blob:mock-export');
        URL.revokeObjectURL = vi.fn();
        const origCreateElement = document.createElement.bind(document);
        vi.spyOn(document, 'createElement').mockImplementation((tag) => {
            const el = origCreateElement(tag);
            if (tag === 'a') el.click = vi.fn();
            return el;
        });
        await ui.exportUnityPreset();
        expect(feedback.dataset.tone).toBe('success');
        expect(announcer.textContent).toContain(getApartmentCopy('es').controls.unityExported);

        // 6. Destroy mid-import aborts without mutating state
        let resolveSlowText;
        const slowFile = {
            name: 'slow.json',
            type: 'application/json',
            size: JSON.stringify(validPreset).length,
            slice: () => ({
                text: () =>
                    new Promise((resolve) => {
                        resolveSlowText = () => resolve(JSON.stringify(validPreset));
                    })
            })
        };
        lightingController.applyState.mockClear();
        const pending = ui.importUnityPreset(slowFile);
        ui.destroy();
        resolveSlowText();
        expect(await pending).toBeNull();
        expect(lightingController.applyState).not.toHaveBeenCalled();
    });

    it('supports Calibration Trio pill, 1/9 initial counter, toggleMonoMode() with 0 GPU wake, viewpoint shortcuts 1-5 & M, stale viewpoint clearing, and unlocked desktop right-drag look', () => {
        // HTML checks: 1 / 9 initial counter, 5th calibration pill, 1-5 & M help hints
        expect(document.getElementById('apt-lesson-counter')?.textContent?.trim()).toBe('1 / 9');
        const calBtn = document.querySelector(
            '#apt-viewpoints-grid [data-viewpoint="calibration"]'
        );
        expect(calBtn).not.toBeNull();
        expect(calBtn?.classList.contains('apt-pill-span')).toBe(true);
        const helpKbds = Array.from(document.querySelectorAll('#apt-help kbd')).map((k) =>
            k.textContent.trim()
        );
        expect(helpKbds).toContain('1–5');
        expect(helpKbds).toContain('M');

        const lightingController = createMockLightingController();
        const walkController = createMockWalkController();
        const requestRender = vi.fn();
        const ui = new ApartmentUI({
            lightingController,
            walkController,
            requestRender,
            initialLanguage: 'es'
        });

        // toggleMonoMode() restores prior non-mono CVD mode with ZERO requestRender calls
        requestRender.mockClear();
        ui.setCvdMode('protanopia');
        expect(ui.toggleMonoMode()).toBe('monochrome');
        expect(document.getElementById('apartment-canvas')?.style.filter).toMatch(/cvd-monochrome/);
        expect(ui.toggleMonoMode()).toBe('protanopia');
        expect(document.getElementById('apartment-canvas')?.style.filter).toMatch(/cvd-protanopia/);
        expect(requestRender).not.toHaveBeenCalled();

        // Shortcuts 1-5 and M via bindApartmentShortcuts
        expect(VIEWPOINT_SHORTCUT_IDS).toEqual([
            'spawn',
            'living',
            'study',
            'kitchen',
            'calibration'
        ]);
        const teleportSpy = vi.spyOn(ui, 'teleportToViewpoint');
        const monoSpy = vi.spyOn(ui, 'toggleMonoMode');
        const shortcuts = bindApartmentShortcuts({
            doc: document,
            ui,
            isPointerLocked: () => false,
            raycastWallSwitch: () => null,
            toggleWallSwitchZone: vi.fn()
        });

        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit5', bubbles: true }));
        expect(teleportSpy).toHaveBeenCalledWith('calibration');

        requestRender.mockClear();
        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true }));
        expect(monoSpy).toHaveBeenCalledTimes(1);
        expect(requestRender).not.toHaveBeenCalled();

        // Guarded against repeat, modifiers, and editable targets
        teleportSpy.mockClear();
        monoSpy.mockClear();
        document.dispatchEvent(
            new KeyboardEvent('keydown', { code: 'Digit1', repeat: true, bubbles: true })
        );
        document.dispatchEvent(
            new KeyboardEvent('keydown', { code: 'Digit2', metaKey: true, bubbles: true })
        );
        document.dispatchEvent(
            new KeyboardEvent('keydown', { code: 'KeyM', ctrlKey: true, bubbles: true })
        );
        const input = document.createElement('input');
        document.body.appendChild(input);
        input.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true }));
        expect(teleportSpy).not.toHaveBeenCalled();
        expect(monoSpy).not.toHaveBeenCalled();
        input.remove();
        shortcuts.dispose();

        // Clear stale viewpoint highlight when walking >0.35m
        ui.teleportToViewpoint('living');
        const livingBtn = document.querySelector('#apt-viewpoints-grid [data-viewpoint="living"]');
        expect(livingBtn?.getAttribute('aria-pressed')).toBe('true');
        expect(ui.clearViewpointIfMoved({ x: -1.1 + 0.2, z: 1.6 })).toBe(false);
        expect(livingBtn?.getAttribute('aria-pressed')).toBe('true');
        expect(ui.clearViewpointIfMoved({ x: -1.1 + 0.5, z: 1.6 })).toBe(true);
        expect(livingBtn?.getAttribute('aria-pressed')).toBe('false');

        // Unlocked desktop right-button drag look on canvas
        const canvas = document.getElementById('apartment-canvas');
        const onLook = vi.fn();
        requestRender.mockClear();
        const desktopLook = bindDesktopCanvasLook({
            canvas,
            controller: walkController,
            isPointerLocked: () => false,
            onLook,
            requestRender
        });
        const ctxEvt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        canvas.dispatchEvent(ctxEvt);
        expect(ctxEvt.defaultPrevented).toBe(true);

        canvas.dispatchEvent(
            createPointerEvent('pointerdown', {
                pointerType: 'mouse',
                button: 2,
                pointerId: 42,
                clientX: 200,
                clientY: 150
            })
        );
        canvas.dispatchEvent(
            createPointerEvent('pointermove', {
                pointerType: 'mouse',
                pointerId: 42,
                clientX: 230,
                clientY: 165
            })
        );
        expect(walkController.setPointerLook).toHaveBeenCalled();
        expect(onLook).toHaveBeenCalledTimes(1);
        expect(requestRender).toHaveBeenCalledTimes(1);
        canvas.dispatchEvent(
            createPointerEvent('pointerup', {
                pointerType: 'mouse',
                pointerId: 42
            })
        );
        desktopLook.dispose();
        ui.destroy();
    });

    it('syncs lesson panel on external applyState, exits A-view on lighting mutations, links slider labels, avoids raw HEX in Kelvin aria-valuetext, supports 500K Kelvin keyboard steps, and fixes skip-link order', () => {
        // Skip-link DOM order: <header class="apt-topbar"> precedes <main id="apt-main">
        const header = document.querySelector('header.apt-topbar');
        const mainEl = document.getElementById('apt-main');
        expect(header).not.toBeNull();
        expect(mainEl).not.toBeNull();
        expect(
            Boolean(header.compareDocumentPosition(mainEl) & Node.DOCUMENT_POSITION_FOLLOWING)
        ).toBe(true);

        const lightingController = createMockLightingController({ lessonId: 'hsv' });
        const ui = new ApartmentUI({
            lightingController,
            walkController: createMockWalkController(),
            initialLanguage: 'es'
        });

        // External lesson change syncs #teach-panel via syncControlsFromLighting()
        lightingController.state.lessonId = 'triadic';
        ui.syncControlsFromLighting();
        const triadicIdx = getPresetNames().indexOf('triadic');
        expect(ui.currentLessonIndex).toBe(triadicIdx);
        expect(document.getElementById('apt-lesson-title')?.textContent).toBe(
            getPreset('triadic', 'es').name
        );

        // Language switch preserves A-view, while any lighting mutation exits A-view cleanly
        ui.storeSnapshotA();
        ui.toggleCompareAB();
        const compareBtn = document.getElementById('apt-ab-compare');
        expect(compareBtn.getAttribute('aria-pressed')).toBe('true');
        ui.applyLanguage('en');
        expect(compareBtn.getAttribute('aria-pressed')).toBe('true');
        ui.applyLanguage('es');
        ui.applyMoodPreset('cozy_2700k');
        expect(compareBtn.getAttribute('aria-pressed')).toBe('false');

        // Zone intensity & Kelvin sliders have linked <label for="...">
        const livingCard = document.querySelector('.apt-zone-card[data-zone-id="living"]');
        const intensitySlider = livingCard.querySelector('.apt-range:not(.apt-kelvin-range)');
        const kelvinSlider = livingCard.querySelector('.apt-kelvin-range');
        expect(intensitySlider.id).toBeTruthy();
        expect(kelvinSlider.id).toBeTruthy();
        expect(livingCard.querySelector(`label[for="${intensitySlider.id}"]`)).not.toBeNull();
        expect(livingCard.querySelector(`label[for="${kelvinSlider.id}"]`)).not.toBeNull();

        // Under lesson tint (kelvin === null), Kelvin aria-valuetext must NOT announce raw #HEX
        lightingController.state.syncZonesWithLesson = true;
        lightingController.state.zones.living.kelvin = null;
        lightingController.state.zones.living.color = '#ff6b4a';
        ui.syncControlsFromLighting();
        const tintedValueText = kelvinSlider.getAttribute('aria-valuetext') || '';
        expect(tintedValueText).not.toMatch(/#[0-9a-f]{6}/i);
        expect(tintedValueText.length).toBeGreaterThan(0);

        // PageUp / PageDown / Shift+Arrow step Kelvin slider by 500K
        lightingController.state.zones.living.kelvin = 4000;
        ui.syncControlsFromLighting();
        kelvinSlider.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true, cancelable: true })
        );
        expect(kelvinSlider.value).toBe('4500');
        kelvinSlider.dispatchEvent(
            new KeyboardEvent('keydown', {
                key: 'ArrowLeft',
                shiftKey: true,
                bubbles: true,
                cancelable: true
            })
        );
        expect(kelvinSlider.value).toBe('4000');
        kelvinSlider.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true })
        );
        expect(kelvinSlider.value).toBe('3500');

        ui.destroy();
    });

    it('guards switch-prompt DOM writes, caches matchMedia, and skips idle-camera raycasts', () => {
        // Idle-camera frames skip refreshSwitchPrompt
        expect(
            shouldRefreshSwitchPrompt({ controllerIdle: true, lookDirty: false, firstFrame: false })
        ).toBe(false);
        expect(
            shouldRefreshSwitchPrompt({
                controllerIdle: false,
                lookDirty: false,
                firstFrame: false
            })
        ).toBe(true);
        expect(
            shouldRefreshSwitchPrompt({ controllerIdle: true, lookDirty: true, firstFrame: false })
        ).toBe(true);
        expect(
            shouldRefreshSwitchPrompt({ controllerIdle: true, lookDirty: false, firstFrame: true })
        ).toBe(true);

        // isTouchSwitchModeActive caches matchMedia per window
        const mmSpy = vi.fn(() => ({ matches: false }));
        const fakeWin = { matchMedia: mmSpy };
        const fakeDoc = { body: { classList: { contains: () => false } } };
        for (let i = 0; i < 10; i++) {
            expect(isTouchSwitchModeActive({ win: fakeWin, doc: fakeDoc })).toBe(false);
        }
        expect(mmSpy).toHaveBeenCalledTimes(1);

        // Consecutive identical updateCrosshairSwitchPrompt frames cause 0 redundant DOM writes
        let hiddenWrites = 0;
        let textWrites = 0;
        let pointerEventsWrites = 0;
        let hiddenVal = true;
        let textVal = '';
        let peVal = '';
        const datasetTarget = {};
        let datasetWrites = 0;
        const promptEl = {
            tagName: 'BUTTON',
            get hidden() {
                return hiddenVal;
            },
            set hidden(v) {
                hiddenWrites++;
                hiddenVal = v;
            },
            get textContent() {
                return textVal;
            },
            set textContent(v) {
                textWrites++;
                textVal = v;
            },
            dataset: new Proxy(datasetTarget, {
                set(target, prop, value) {
                    datasetWrites++;
                    target[prop] = value;
                    return true;
                },
                deleteProperty(target, prop) {
                    datasetWrites++;
                    delete target[prop];
                    return true;
                }
            }),
            style: {
                get pointerEvents() {
                    return peVal;
                },
                set pointerEvents(v) {
                    pointerEventsWrites++;
                    peVal = v;
                }
            }
        };
        const doc = {
            documentElement: { lang: 'es' },
            body: { classList: { contains: () => false } },
            getElementById: () => promptEl
        };
        const uiStub = { lang: 'es', setSwitchPrompt: vi.fn() };
        const raycast = vi.fn(() => 'living');

        // Frame 1 (visible touch mode) writes once
        updateCrosshairSwitchPrompt({
            pointerLocked: false,
            touchActive: true,
            raycastWallSwitch: raycast,
            ui: uiStub,
            switchPromptEl: promptEl,
            doc
        });
        const baseline = { hiddenWrites, textWrites, pointerEventsWrites, datasetWrites };

        // Frames 2..60 identical -> 0 additional writes!
        for (let i = 0; i < 59; i++) {
            updateCrosshairSwitchPrompt({
                pointerLocked: false,
                touchActive: true,
                raycastWallSwitch: raycast,
                ui: uiStub,
                switchPromptEl: promptEl,
                doc
            });
        }
        expect({ hiddenWrites, textWrites, pointerEventsWrites, datasetWrites }).toEqual(baseline);
    });

    it('hardens mobile sheet drag physics (multi-touch guard, collapsed->expanded projection, stale velocity decay, pointercancel restore), dynamic --apt-sheet-collapsed-h, onSheetStateChange, listener abort on destroy, feedback re-translation & rig max 3', async () => {
        mockMatchMedia({ mobile: true, coarse: true, reducedMotion: false });
        Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });

        const lightingController = createMockLightingController();
        const walkController = createMockWalkController();
        const onSheetStateChange = vi.fn();
        const ui = new ApartmentUI({
            lightingController,
            walkController,
            onSheetStateChange,
            initialLanguage: 'es'
        });

        const sheet = document.getElementById('teach-panel');
        const handle = document.querySelector('[data-sheet-handle="teach-panel"]');
        const sheetHeight = 658;
        vi.spyOn(sheet, 'getBoundingClientRect').mockReturnValue({
            height: sheetHeight,
            width: 390,
            top: 844 - 86,
            bottom: 844 + (sheetHeight - 86),
            left: 0,
            right: 390,
            x: 0,
            y: 844 - 86,
            toJSON: () => ({})
        });

        // 1. Reads --apt-sheet-collapsed-h dynamically when provided by CSS
        const origGetComputedStyle = window.getComputedStyle.bind(window);
        vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
            const base = origGetComputedStyle(el);
            if (el === sheet) {
                return new Proxy(base, {
                    get(target, prop) {
                        if (prop === 'getPropertyValue') {
                            return (name) =>
                                name === '--apt-sheet-collapsed-h'
                                    ? '86px'
                                    : target.getPropertyValue(name);
                        }
                        return typeof target[prop] === 'function'
                            ? target[prop].bind(target)
                            : target[prop];
                    }
                });
            }
            return base;
        });
        expect(ui._getSnapOffsets(sheet).collapsed).toBe(sheetHeight - 86);

        // 2. Fast upward drag from collapsed all the way near expanded snaps to 'expanded' (never back to 'half')
        let nowMs = 1000;
        const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
        ui.setSheetSnap('teach-panel', 'collapsed');
        onSheetStateChange.mockClear();

        handle.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 10, clientY: 750 }));
        // Multi-touch second finger while pointerId 10 is dragging must be ignored
        handle.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 11, clientY: 100 }));
        nowMs = 1040;
        handle.dispatchEvent(createPointerEvent('pointermove', { pointerId: 10, clientY: 220 }));
        nowMs = 1060;
        handle.dispatchEvent(createPointerEvent('pointerup', { pointerId: 10, clientY: 200 }));
        expect(sheet.dataset.snap).toBe('expanded');
        expect(onSheetStateChange).toHaveBeenCalled();

        // 3. Paused-finger release (>80ms pause after fast movement) ignores stale velocity
        ui.setSheetSnap('teach-panel', 'expanded');
        nowMs = 2000;
        handle.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 12, clientY: 200 }));
        nowMs = 2020;
        // Fast downward pull of 90px (still closer to expanded=0 than half=303)
        handle.dispatchEvent(createPointerEvent('pointermove', { pointerId: 12, clientY: 290 }));
        // Pause finger for 150ms before lifting
        nowMs = 2170;
        handle.dispatchEvent(createPointerEvent('pointerup', { pointerId: 12, clientY: 290 }));
        expect(sheet.dataset.snap).toBe('expanded');

        // 4. pointercancel without movement restores current snap cleanly (does NOT cycle to next snap)
        ui.setSheetSnap('teach-panel', 'collapsed');
        handle.dispatchEvent(createPointerEvent('pointerdown', { pointerId: 13, clientY: 750 }));
        handle.dispatchEvent(createPointerEvent('pointercancel', { pointerId: 13, clientY: 750 }));
        expect(sheet.dataset.snap).toBe('collapsed');

        // 5. Closing sheet fires onSheetStateChange so switch prompt refreshes
        ui.setSheetSnap('teach-panel', 'half');
        onSheetStateChange.mockClear();
        ui.setSheetSnap('teach-panel', 'collapsed');
        expect(onSheetStateChange).toHaveBeenCalledTimes(1);

        // 6. Visible #apt-unity-feedback re-translates on applyLanguage()
        ui._showUnityFeedback(getApartmentCopy('es').controls.unityExported, {
            tone: 'success',
            copyKey: 'unityExported'
        });
        const feedback = document.getElementById('apt-unity-feedback');
        expect(feedback.hidden).toBe(false);
        expect(feedback.textContent).toBe(getApartmentCopy('es').controls.unityExported);
        ui.applyLanguage('en');
        expect(feedback.textContent).toBe(getApartmentCopy('en').controls.unityExported);

        // 7. #apt-rig-intensity max >= 3 and syncs rigIntensity = 3.0 cleanly
        const rigSlider = document.getElementById('apt-rig-intensity');
        expect(Number(rigSlider.max)).toBeGreaterThanOrEqual(3);
        lightingController.state.rigIntensity = 3.0;
        ui.syncControlsFromLighting();
        expect(rigSlider.value).toBe('3');

        // 8. destroy() aborts all dynamic lesson-pill and zone-card listeners
        ui.destroy();
        lightingController.setLesson.mockClear();
        lightingController.setZoneEnabled.mockClear();
        document.querySelector('.apt-lesson-pill[data-lesson-index="1"]')?.click();
        const zoneToggle = document.querySelector(
            '.apt-zone-card[data-zone-id="living"] .apt-switch'
        );
        if (zoneToggle) {
            zoneToggle.checked = !zoneToggle.checked;
            zoneToggle.dispatchEvent(new Event('change', { bubbles: true }));
        }
        expect(lightingController.setLesson).not.toHaveBeenCalled();
        expect(lightingController.setZoneEnabled).not.toHaveBeenCalled();

        perfSpy.mockRestore();
    });
});

describe('apartment.css DESIGN.md, Mobile & A11y rules', () => {
    it('styles .apt-zone-card as 12px card with .off opacity 0.7 and styles .apt-warmth-swatch', () => {
        expect(APARTMENT_CSS).toMatch(
            /\.apt-zone-card\s*\{[^}]*border-radius:\s*(?:12px|var\(--radius-md\));[^}]*\}/s
        );
        expect(APARTMENT_CSS).toMatch(/\.apt-zone-card\.off\s*\{[^}]*opacity:\s*0\.7;/s);
        expect(APARTMENT_CSS).toMatch(
            /\.apt-warmth-swatch\s*\{[^}]*border-radius:\s*(?:50%|var\(--radius-pill\));/s
        );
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
        expect(reducedMotionBlock).toMatch(
            /\.apt-spinner[\s\S]*?animation:\s*none(?:\s*!important)?;/
        );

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
        expect(captionCss).toMatch(/border-radius:\s*(?:999px|var\(--radius-pill\));/);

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

    it('uses DESIGN.md OKLCH token derivations (zero hardcoded amber/coral/mint hexes), mobile blur reduction, 390px topbar fit, switch contrast, and Kelvin track gradient', () => {
        // Zero legacy hardcoded amber/coral/mint hexes or rgba(240, 184, 110, ...)
        expect(APARTMENT_CSS).not.toMatch(
            /#(f6d5a3|fff3dd|f6efe2|f3eee2|efe9da|f87171|a7f3d0)|rgba\(\s*240,\s*184,\s*110/i
        );

        // [role="button"]:focus-visible present
        expect(APARTMENT_CSS).toContain('[role="button"]:focus-visible');

        // .apt-switch >= 24px desktop height & >= 3:1 border contrast
        const switchRule = APARTMENT_CSS.match(/\.apt-switch\s*\{[^}]*\}/)?.[0] || '';
        expect(switchRule).toMatch(/height:\s*24px;/);
        expect(switchRule).toMatch(/rgba\(255,\s*255,\s*255,\s*0\.(3[89]|4\d|5\d)\)/);

        // Coarse pointer touch-controls gated by body:not(.touch-controls-disabled)
        expect(APARTMENT_CSS).toMatch(
            /@media\s*\(pointer:\s*coarse\)[\s\S]*?body:not\(\.touch-controls-disabled\)\s+\.apt-touch-controls/s
        );

        // Mobile (<=960px) hides inactive panel with visibility: hidden & backdrop-filter: none, and drops blur on topbar/touch
        const mobileBlock =
            APARTMENT_CSS.match(
                /@media\s*\(max-width:\s*960px\)\s*\{[\s\S]*?@media\s*\(max-width:\s*480px\)/m
            )?.[0] || '';
        expect(mobileBlock).toMatch(
            /\.apt-panel\[data-active="false"\][\s\S]*?visibility:\s*hidden;[\s\S]*?backdrop-filter:\s*none;/s
        );
        expect(mobileBlock).toContain('backdrop-filter: none;');

        // <=480px compact icon-only .apt-back prevents 390px EN overflow
        expect(APARTMENT_CSS).toMatch(
            /@media\s*\(max-width:\s*480px\)[\s\S]*?\.apt-back-short\s*\{[^}]*display:\s*none;/s
        );

        // Continuous Kelvin slider uses physical blackbody gradient stops
        expect(APARTMENT_CSS).toContain('.apt-kelvin-range');
        expect(APARTMENT_CSS).toMatch(/#(ff9e42|ff7e00)/i);
        expect(APARTMENT_CSS).toMatch(/#(a6c8ff|cadaff)/i);

        // Wave 4 CSS: 9-col desktop lesson pills, 2-col unity actions, crimson error tone, explicit 44px coarse range height & .apt-main:focus-visible
        expect(APARTMENT_CSS).toMatch(
            /\.apt-lesson-pills\s*\{[^}]*grid-template-columns:\s*repeat\(9,\s*minmax\(0,\s*1fr\)\);/s
        );
        expect(APARTMENT_CSS).toMatch(
            /\.apt-unity-actions\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/s
        );
        expect(APARTMENT_CSS).toMatch(
            /\.apt-unity-feedback\[data-tone="error"\]\s*\{[^}]*color:\s*var\(--apt-error-ink\);/s
        );
        expect(APARTMENT_CSS).toMatch(
            /@media\s*\(pointer:\s*coarse\)[\s\S]*?\.apt-range\s*\{[^}]*height:\s*44px;/s
        );
        expect(APARTMENT_CSS).toMatch(/\.apt-main:focus-visible\s*\{[^}]*outline:/s);
    });

    it('streamlines Apartamento 4A with collapsed progressive-disclosure accordions, compact zone tuning, above-the-fold lighting order, and calm topbar', () => {
        mountApartmentDom();
        mockMatchMedia({ mobile: false, coarse: false, reducedMotion: false });
        const lightingController = createMockLightingController();
        const ui = new ApartmentUI({
            lightingController,
            walkController: createMockWalkController(),
            initialLanguage: 'es'
        });

        // Topbar drops redundant mystery Unity download button & shows concise 4A · ChromaLab + labeled Reset
        expect(document.getElementById('apt-export-unity')).toBeNull();
        expect(document.querySelector('.apt-title-name')?.textContent?.trim()).toBe('4A');
        expect(document.querySelector('.apt-title-sub')?.textContent?.trim()).toBe('ChromaLab');
        expect(
            document.querySelector('#apt-reset-view .apt-topbar-btn-label')?.textContent?.trim()
        ).toBe('Reset');

        // All progressive-disclosure accordions exist and start collapsed by default
        const accordionIds = [
            'apt-observe-accordion',
            'apt-practice-accordion',
            'apt-capsule-section',
            'apt-vision-accordion',
            'apt-export-accordion',
            'apt-rig-options'
        ];
        for (const id of accordionIds) {
            const el = document.getElementById(id);
            expect(el, `Missing <details id="${id}">`).not.toBeNull();
            expect(el?.tagName).toBe('DETAILS');
            expect(el?.open).toBe(false);
        }

        // Right rail visual hierarchy order: Meter -> Moods -> Room Lights (Isolation/Rig/Zones) -> Viewpoints -> Accordions
        const orderedEls = [
            document.getElementById('apt-photometric-meter'),
            document.getElementById('apt-moods-grid'),
            document.getElementById('apt-isolation-group'),
            document.getElementById('apt-rig-toggle'),
            document.getElementById('apt-zones-list'),
            document.getElementById('apt-viewpoints-grid'),
            document.getElementById('apt-vision-accordion'),
            document.getElementById('apt-export-accordion')
        ];
        for (let i = 0; i < orderedEls.length - 1; i += 1) {
            const current = orderedEls[i];
            const next = orderedEls[i + 1];
            expect(current).not.toBeNull();
            expect(next).not.toBeNull();
            expect(
                Boolean(current.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING),
                `Expected ${current.id} to precede ${next.id}`
            ).toBe(true);
        }

        // Compact zone cards tuck Kelvin/warmth/color tuning inside collapsed <details class="apt-zone-tune">
        const livingCard = document.querySelector('.apt-zone-card[data-zone-id="living"]');
        const livingTune = livingCard?.querySelector('details.apt-zone-tune');
        const livingSwatch = livingCard?.querySelector('.apt-zone-swatch');
        expect(livingTune).not.toBeNull();
        expect(livingTune?.open).toBe(false);
        expect(livingSwatch?.style.background).toBeTruthy();
        expect(
            livingTune?.querySelector('.apt-zone-tune-summary .apt-kelvin-readout')?.textContent
        ).toBe('2700K');
        expect(livingTune?.querySelector('.apt-zone-tune-body .apt-kelvin-range')).not.toBeNull();

        // Open state of per-zone tune disclosure persists across language switches
        livingTune.open = true;
        ui.applyLanguage('en');
        const livingCardEn = document.querySelector('.apt-zone-card[data-zone-id="living"]');
        const livingTuneEn = livingCardEn?.querySelector('details.apt-zone-tune');
        expect(livingTuneEn?.open).toBe(true);
        expect(livingTuneEn?.querySelector('.apt-zone-tune-label')?.textContent).toBe('Tune color');

        // Rig card dims with .off when rig is disabled
        lightingController.state.rigEnabled = false;
        ui.syncControlsFromLighting();
        expect(document.getElementById('apt-rig-card')?.classList.contains('off')).toBe(true);

        ui.destroy();
    });
});
