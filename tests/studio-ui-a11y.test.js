// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { UI } from '../src/ui.js';
import { setupOnboarding, isOnboardingOpen } from '../src/onboarding.js';
import { LessonNavigator } from '../src/ui/LessonNavigator.js';
import { LightControls } from '../src/ui/LightControls.js';
import { SandboxManager } from '../src/ui/SandboxManager.js';
import { getAppCopy } from '../src/localization.js';
import { getPresetNames } from '../src/presets.js';
import { computeRigTelemetry } from '../src/utils/rig-metrics.js';
import { appEvents } from '../src/utils/events.js';

const ROOT = resolve(import.meta.dirname, '..');
const indexHtml = readFileSync(resolve(ROOT, 'studio.html'), 'utf8');
const styleCss = readFileSync(resolve(ROOT, 'style.css'), 'utf8');
const uiJsSource = readFileSync(resolve(ROOT, 'src/ui.js'), 'utf8');

function mountStudioDom() {
    const bodyMatch = indexHtml.match(/<body[^>]*>([\s\S]*)<\/body>/i);
    document.body.innerHTML = bodyMatch ? bodyMatch[1] : indexHtml;
    // Remove script tags inside body if any
    document.body.querySelectorAll('script').forEach((s) => s.remove());
}

function createMockLightingSystem() {
    const lights = [
        {
            id: 'key-1',
            name: { es: 'Luz Principal', en: 'Key Light' },
            role: { es: 'Principal', en: 'Key' },
            type: 'key',
            color: '#ffaa66',
            intensity: 2.5,
            position: { x: 2, y: 3, z: 2 }
        },
        {
            id: 'fill-1',
            name: { es: 'Luz de Relleno', en: 'Fill Light' },
            role: { es: 'Relleno', en: 'Fill' },
            type: 'fill',
            color: '#66aaff',
            intensity: 1.0,
            position: { x: -2, y: 2, z: 2 }
        }
    ];
    return {
        lightObjects: new Map(),
        loadPreset: vi.fn(),
        transitionToPreset: vi.fn(),
        getLights: vi.fn(() => lights),
        highlightLight: vi.fn(),
        updateLightColor: vi.fn(),
        updateLightIntensity: vi.fn(),
        updateLightPosition: vi.fn(),
        resetLightPosition: vi.fn(),
        addFreeLight: vi.fn((type) => ({
            id: `free-${type}-1`,
            name: { es: `Luz ${type}`, en: `${type} Light` },
            role: { es: 'Libre', en: 'Free' },
            type: type === 'rect' ? 'rect' : 'key',
            freeLight: true,
            freeLightType: type,
            color: '#ffffff',
            intensity: 2.0,
            position: { x: 0, y: 2, z: 2 }
        })),
        duplicateLight: vi.fn(),
        removeLight: vi.fn(() => true)
    };
}

function createMockMatchMedia(overrides = {}) {
    return vi.fn((query) => ({
        matches: Boolean(overrides[query]),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn()
    }));
}

describe('index.html security, PWA, linear CVD, a11y, and inline SVGs', () => {
    let parsedDoc;

    beforeEach(() => {
        parsedDoc = new DOMParser().parseFromString(indexHtml, 'text/html');
    });

    it('defines strict offline CSP (zero external font domains, wasm-unsafe-eval only) and no-referrer policy', () => {
        const csp = parsedDoc.querySelector('meta[http-equiv="Content-Security-Policy"]');
        expect(csp).not.toBeNull();
        const content = csp.getAttribute('content') || '';
        expect(content).toContain("default-src 'self'");
        expect(content).toContain("script-src 'self' 'wasm-unsafe-eval'");
        expect(content).toContain("style-src 'self'");
        expect(content).toContain("font-src 'self'");
        expect(content).toContain("img-src 'self' data: blob:");
        expect(content).toContain("object-src 'none'");
        expect(content).toContain("base-uri 'self'");
        expect(content).toContain("form-action 'self'");
        expect(content).toContain('https://generativelanguage.googleapis.com');
        expect(content).not.toContain('fonts.googleapis.com');
        expect(content).not.toContain('fonts.gstatic.com');
        expect(indexHtml).not.toContain('fonts.googleapis.com');
        expect(indexHtml).not.toContain('fonts.gstatic.com');

        const scriptSrcMatch = content.match(/script-src[^;]*/);
        expect(scriptSrcMatch).not.toBeNull();
        const scriptSrc = scriptSrcMatch[0];
        expect(scriptSrc).toContain("'self'");
        expect(scriptSrc).toContain("'wasm-unsafe-eval'");
        expect(scriptSrc).not.toContain("'unsafe-inline'");
        expect(scriptSrc).not.toMatch(/(?:^|\s)'unsafe-eval'(?:\s|$)/);

        const referrer = parsedDoc.querySelector('meta[name="referrer"]');
        expect(referrer?.getAttribute('content')).toBe('no-referrer');
    });

    it('uses %BASE_URL% in head assets & #btn-apartment, removes duplicate manifest link, and preloads head.glb', () => {
        expect(parsedDoc.querySelector('link[rel="manifest"]')).toBeNull();

        const ogImage = parsedDoc
            .querySelector('meta[property="og:image"]')
            ?.getAttribute('content');
        expect(['%BASE_URL%og-image.png', '%VITE_SITE_URL%%BASE_URL%og-image.png']).toContain(
            ogImage
        );
        expect(parsedDoc.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe(
            '%BASE_URL%icons/icon-192.png'
        );
        expect(parsedDoc.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href')).toBe(
            '%BASE_URL%icons/apple-touch-icon.png'
        );

        const preload = parsedDoc.querySelector(
            'link[rel="preload"][href="%BASE_URL%models/head.glb"]'
        );
        expect(preload).not.toBeNull();
        expect(preload.getAttribute('as')).toBe('fetch');
        expect(preload.hasAttribute('crossorigin')).toBe(true);

        expect(parsedDoc.getElementById('btn-apartment')?.getAttribute('href')).toBe('%BASE_URL%');
        expect(parsedDoc.head.innerHTML).not.toMatch(/href="\.\/|content="\.\//);
    });

    it('provides semantic landmarks, skip link, single h1, live announcer, and progressbar semantics', () => {
        const skipLink = parsedDoc.querySelector('a.skip-link');
        expect(skipLink).not.toBeNull();
        expect(skipLink.getAttribute('href')).toBe('#studio-main');

        const main = parsedDoc.querySelector('main#studio-main');
        expect(main).not.toBeNull();
        expect(main.contains(parsedDoc.getElementById('scene-canvas'))).toBe(true);

        const nav = parsedDoc.querySelector('nav.lesson-nav');
        expect(nav).not.toBeNull();
        expect((nav.getAttribute('aria-label') || '').trim().length).toBeGreaterThan(0);

        const asides = Array.from(parsedDoc.querySelectorAll('aside'));
        expect(asides.length).toBe(2);
        const asideLabels = asides.map((a) => (a.getAttribute('aria-label') || '').trim());
        expect(asideLabels.every((l) => l.length > 0)).toBe(true);
        expect(new Set(asideLabels).size).toBe(2);

        const h1s = parsedDoc.querySelectorAll('h1');
        expect(h1s.length).toBe(1);
        expect(parsedDoc.getElementById('export-modal-title')?.tagName).toBe('H2');
        expect(parsedDoc.getElementById('tutor-modal-title')?.tagName).toBe('H2');

        const announcer = parsedDoc.getElementById('studio-sr-announcer');
        expect(announcer).not.toBeNull();
        expect(announcer.classList.contains('sr-only')).toBe(true);
        expect(announcer.getAttribute('role')).toBe('status');
        expect(announcer.getAttribute('aria-live')).toBe('polite');
        expect(announcer.getAttribute('aria-atomic')).toBe('true');

        const progress = parsedDoc.getElementById('progress-bar');
        expect(progress?.getAttribute('role')).toBe('progressbar');
        expect(parsedDoc.querySelector('header.app-header')?.contains(progress)).toBe(true);
    });

    it('configures linearRGB CVD SVG filters with Viénot/Machado/BT.709 matrices', () => {
        const expected = {
            'cvd-protanopia':
                '0.152286 1.052583 -0.204868 0 0 0.114503 0.786281 0.099216 0 0 -0.003882 -0.048116 1.051998 0 0 0 0 0 1 0',
            'cvd-deuteranopia':
                '0.367322 0.860646 -0.227968 0 0 0.280085 0.672501 0.047413 0 0 -0.011820 0.042940 0.968881 0 0 0 0 0 1 0',
            'cvd-tritanopia':
                '1.255528 -0.076749 -0.178779 0 0 -0.078411 0.930809 0.147602 0 0 0.004733 0.691367 0.303900 0 0 0 0 0 1 0',
            'cvd-monochrome':
                '0.2126 0.7152 0.0722 0 0 0.2126 0.7152 0.0722 0 0 0.2126 0.7152 0.0722 0 0 0 0 0 1 0'
        };

        for (const [id, matrix] of Object.entries(expected)) {
            const filter = parsedDoc.getElementById(id);
            expect(filter, `filter #${id}`).not.toBeNull();
            expect(filter.getAttribute('color-interpolation-filters')).toBe('linearRGB');
            const values = (filter.querySelector('feColorMatrix')?.getAttribute('values') || '')
                .trim()
                .replace(/\s+/g, ' ');
            expect(values).toBe(matrix);
        }
    });

    it('hardens form inputs and adds accessible labels and readouts', () => {
        expect(parsedDoc.getElementById('tutor-api-key')?.getAttribute('autocomplete')).toBe(
            'new-password'
        );
        expect(parsedDoc.getElementById('export-justification')?.hasAttribute('autofocus')).toBe(
            false
        );

        expect(parsedDoc.getElementById('exposure-val')).not.toBeNull();
        expect(parsedDoc.getElementById('bg-custom-hex')).not.toBeNull();
        expect(parsedDoc.querySelector('label[for="bg-custom-color"]')).not.toBeNull();

        const canvas = parsedDoc.getElementById('scene-canvas');
        expect(canvas?.getAttribute('role')).toBe('img');
        expect((canvas?.getAttribute('aria-label') || '').trim().length).toBeGreaterThan(0);

        const diagram = parsedDoc.getElementById('lighting-diagram');
        expect(diagram?.getAttribute('role')).toBe('group');
        expect((diagram?.getAttribute('aria-label') || '').trim().length).toBeGreaterThan(0);

        expect(parsedDoc.getElementById('bg-swatches')?.getAttribute('role')).toBe('group');
        expect(parsedDoc.getElementById('model-selector')?.getAttribute('role')).toBe('group');
        expect(parsedDoc.getElementById('exposure')?.getAttribute('aria-valuetext')).toBeTruthy();

        const lockBtn = parsedDoc.getElementById('diagram-lock-btn');
        expect((lockBtn?.getAttribute('aria-label') || '').trim().length).toBeGreaterThan(0);

        const spaceGroup = parsedDoc.querySelector(
            '.diagram-toolbar .segmented-pill[role="group"]'
        );
        expect((spaceGroup?.getAttribute('aria-label') || '').trim().length).toBeGreaterThan(0);
    });

    it('replaces all emoji/Unicode icons with crisp inline SVGs', () => {
        const forbiddenGlyphs = [
            '🎨',
            '✦',
            '🏠',
            '📷',
            '🎯',
            '👁',
            '📝',
            '🎞',
            '📐',
            '🔒',
            '🔓',
            '💡',
            '🔦',
            '☀',
            '🟥',
            '⚙',
            '👤',
            '📚',
            '📘',
            '🌈',
            '🌍',
            '▾',
            '←',
            '→',
            '×'
        ];
        for (const glyph of forbiddenGlyphs) {
            expect(indexHtml, `forbidden glyph ${glyph}`).not.toContain(glyph);
        }

        const uiSvgs = Array.from(parsedDoc.querySelectorAll('svg')).filter(
            (svg) => svg.id !== 'cvd-filter-defs' && svg.id !== 'lighting-diagram'
        );
        expect(uiSvgs.length).toBeGreaterThanOrEqual(20);
        for (const svg of uiSvgs) {
            expect(svg.getAttribute('stroke')).toBe('currentColor');
            expect(svg.getAttribute('stroke-width')).toBe('1.75');
            expect(svg.getAttribute('fill')).toBe('none');
            expect(svg.getAttribute('aria-hidden')).toBe('true');
        }

        const tutorPaths = parsedDoc.querySelectorAll('#btn-tutor svg path');
        expect(tutorPaths.length).toBeGreaterThanOrEqual(2);
        for (const pathEl of tutorPaths) {
            const d = pathEl.getAttribute('d') || '';
            const coords = (d.match(/-?\d*\.?\d+/g) || []).map(Number);
            for (const n of coords) {
                expect(Math.abs(n)).toBeLessThanOrEqual(24);
            }
        }
    });
});

describe('style.css DESIGN.md compliance, neutral surround, mobile 44px & reduced motion', () => {
    it('removes saturate(140%) from all backdrop-filter rules', () => {
        expect(styleCss).not.toMatch(/saturate\s*\(\s*140%\s*\)/i);
    });

    it('defines Warm Studio Brass token and applies 2px brass focus-visible including summary', () => {
        expect(styleCss).toContain('#e5b978');
        expect(styleCss).toMatch(/oklch\(\s*0\.80?\s+0\.11\s+72\s*\)/);
        expect(styleCss).toContain('summary:focus-visible');
        expect(styleCss).toMatch(/:focus-visible[\s\S]*?outline:\s*2px solid var\(--[a-z-]*brass/i);
    });

    it('enforces >= 11px floor on .tutor-mode-badge and tabular-nums on tutor readouts', () => {
        expect(styleCss).not.toMatch(/\.tutor-mode-badge[\s\S]*?font-size:\s*10\.5px/);
        expect(styleCss).toMatch(/\.tutor-mode-badge[\s\S]*?font-size:\s*11px/);
        expect(styleCss).toMatch(/\.tutor-context-title[\s\S]*?tabular-nums/);
        expect(styleCss).toMatch(/\.tutor-offline-summary[\s\S]*?tabular-nums/);
        expect(styleCss).toMatch(/\.tutor-checklist[\s\S]*?tabular-nums/);
    });

    it('stops hidden spinner animation and includes prefers-reduced-motion media query', () => {
        expect(styleCss).toMatch(
            /#loading\.hidden\s+\.loading-spinner\s*\{[\s\S]*?animation:\s*none/
        );
        expect(styleCss).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    });

    it('fixes iOS auto-zoom specificity, coarse 44px touch targets, safe areas, peeking drawers, and footer backing', () => {
        expect(styleCss).toMatch(
            /@media\s*\(pointer:\s*coarse\)[\s\S]*?\.form-input[\s\S]*?\.form-textarea[\s\S]*?font-size:\s*16px/
        );
        expect(styleCss).toMatch(/@media\s*\(pointer:\s*coarse\)[\s\S]*?44px/);
        expect(styleCss).toMatch(/\.lesson-dot\s*\{[\s\S]*?width:\s*24px[\s\S]*?height:\s*24px/);
        expect(styleCss).toMatch(/translateY\(calc\(100%\s*\+\s*120px\)\)/);
        expect(styleCss).toMatch(/@media\s*\(max-width:\s*960px\)[\s\S]*?visibility:\s*hidden/);
        expect(styleCss).toMatch(
            /@media\s*\(max-width:\s*960px\)[\s\S]*?env\(safe-area-inset-left/
        );
        expect(styleCss).toMatch(
            /@media\s*\(max-width:\s*960px\)[\s\S]*?env\(safe-area-inset-right/
        );
        expect(styleCss).toMatch(/\.copyright-footer\s*\{[\s\S]*?background:\s*rgba\(/);
        expect(styleCss).not.toContain('content: "▸"');
    });

    it('aligns tokens with DESIGN.md, removes hardcoded pink/rose/red hexes, styles gamut badge & OKLCH hue gradient, and raises non-text contrast & target sizes', () => {
        expect(styleCss).toContain('#eef0f6');
        expect(styleCss).toContain('#b8bfd1');
        expect(styleCss).toContain('rgba(255, 255, 255, 0.12)');
        expect(styleCss).toContain('rgba(255, 255, 255, 0.22)');
        expect(styleCss).toMatch(/oklch\(\s*0\.58\s+0\.21\s+25\s*\)/);
        expect(styleCss).not.toMatch(
            /#(f5c2cb|f5a3b1|ffd0d8|ffc5cf|ffe2e7|ffb3be|f59fad|d32f2f)|rgba\(\s*196,\s*30,\s*58/i
        );

        expect(styleCss).toMatch(/var\(\s*--hue-track-gradient/);
        expect(styleCss).toMatch(/\.swatch-gamut-badge\s*\{[\s\S]*?font-size:\s*11px/);
        expect(styleCss).toMatch(/\.swatch-gamut-badge\s*\{[\s\S]*?tabular-nums/);
        expect(styleCss).toContain('[role="slider"]:focus-visible');

        // Progress bar anchored inside .app-header (no hardcoded 108px top offset)
        expect(styleCss).not.toContain('top: calc(108px');

        // Coarse & mobile 44px targets include language-btn width and summary/checkbox rows
        expect(styleCss).toMatch(
            /@media\s*\(pointer:\s*coarse\)[\s\S]*?\.language-btn[\s\S]*?min-width:\s*44px/
        );
        expect(styleCss).toMatch(
            /@media\s*\(pointer:\s*coarse\)[\s\S]*?\.capsule-summary-toggle[\s\S]*?\.tutor-byok-box\s+summary[\s\S]*?\.harmony-sync-toggle[\s\S]*?\.form-checkbox[\s\S]*?min-height:\s*44px/
        );
        expect(styleCss).toMatch(
            /@media\s*\(max-width:\s*960px\)[\s\S]*?\.capsule-summary-toggle[\s\S]*?min-height:\s*44px/
        );

        // Non-text contrast >= 3.0:1 on dark panels
        expect(styleCss).toMatch(
            /\.lesson-dot::after\s*\{[\s\S]*?rgba\(255,\s*255,\s*255,\s*0\.(3[89]|4\d)\)/
        );
        expect(styleCss).toMatch(
            /\.difficulty-badge\s+\.dot\s*\{[\s\S]*?rgba\(255,\s*255,\s*255,\s*0\.(3[89]|4\d)\)/
        );
    });
});

describe('Onboarding modal accessibility & LessonNavigator shortcut blocking', () => {
    const cleanups = [];

    beforeEach(() => {
        localStorage.clear();
        mountStudioDom();
    });

    afterEach(() => {
        while (cleanups.length) cleanups.pop()();
    });

    it('applies dialog semantics, focuses #btn-start on open, closes on Escape, and restores focus', () => {
        const helpBtn = document.getElementById('btn-help');
        const startBtn = document.getElementById('btn-start');
        const overlay = document.getElementById('onboarding');

        const controller = setupOnboarding(vi.fn(), { skipAutoStart: true });
        cleanups.push(() => controller.destroy());
        expect(overlay.getAttribute('role')).toBe('dialog');
        expect(overlay.getAttribute('aria-modal')).toBe('true');
        expect(isOnboardingOpen()).toBe(false);

        helpBtn.focus();
        controller.open(helpBtn);
        expect(isOnboardingOpen()).toBe(true);
        expect(document.activeElement).toBe(startBtn);

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(isOnboardingOpen()).toBe(false);
        expect(document.activeElement).toBe(helpBtn);
    });

    it('blocks LessonNavigator keyboard shortcuts while onboarding is open and localizes lesson dots', () => {
        const onLessonLoad = vi.fn();
        const nav = new LessonNavigator(['hsv', 'complementary'], onLessonLoad, () => 'es');
        cleanups.push(() => nav.destroy());

        const dots = document.querySelectorAll('.lesson-dot');
        expect(dots.length).toBe(2);
        expect(dots[0].getAttribute('aria-label')).toMatch(/^Lección 1:\s+.+/);

        nav.updateDotLabels('en');
        expect(dots[0].getAttribute('aria-label')).toMatch(/^Lesson 1:\s+.+/);

        // Onboarding is visible (not hidden) -> shortcuts must be blocked
        document.getElementById('onboarding').classList.remove('hidden');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true }));
        expect(onLessonLoad).not.toHaveBeenCalled();

        // Hide onboarding -> shortcuts work
        document.getElementById('onboarding').classList.add('hidden');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        expect(onLessonLoad).toHaveBeenCalledWith(1);
    });

    it('ignores ArrowLeft/ArrowRight when event target is inside [role="slider"] so ColorWheelInstrument keyboard works', () => {
        document.getElementById('onboarding').classList.add('hidden');
        const onLessonLoad = vi.fn();
        const nav = new LessonNavigator(
            ['hsv', 'complementary', 'analogous'],
            onLessonLoad,
            () => 'es'
        );
        cleanups.push(() => nav.destroy());

        const slider = document.createElement('div');
        slider.setAttribute('role', 'slider');
        slider.setAttribute('tabindex', '0');
        const child = document.createElement('span');
        slider.appendChild(child);
        document.body.appendChild(slider);

        child.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
        expect(onLessonLoad).not.toHaveBeenCalled();

        document.body.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
        );
        expect(onLessonLoad).toHaveBeenCalledWith(1);
    });
});

describe('LightControls labels, inline SVGs & mobile drawer handoff', () => {
    beforeEach(() => {
        mountStudioDom();
    });

    it('uses <label for="..."> for all sliders & color input and inline SVGs on action buttons', () => {
        const lightingSystem = createMockLightingSystem();
        const preset = {
            id: 'sandbox',
            isSandbox: true,
            lights: [
                {
                    id: 'spot-1',
                    type: 'key',
                    freeLight: true,
                    color: '#ff8844',
                    intensity: 2.0,
                    coneAngle: 40,
                    position: { x: 1, y: 2, z: 3 }
                }
            ]
        };

        const lc = new LightControls(
            lightingSystem,
            () => preset,
            () => 'es',
            vi.fn()
        );
        lc.renderLightControls(preset.lights[0]);

        const container = document.getElementById('light-controls');
        expect(container.querySelectorAll('span.control-label').length).toBe(0);
        for (const id of [
            'ctrl-intensity',
            'ctrl-color',
            'ctrl-x',
            'ctrl-y',
            'ctrl-z',
            'ctrl-cone'
        ]) {
            const label = container.querySelector(`label[for="${id}"]`);
            expect(label, `label for #${id}`).not.toBeNull();
        }

        const resetBtn = document.getElementById('btn-reset-light');
        const dupBtn = document.getElementById('btn-dup-light');
        expect(resetBtn.textContent).not.toContain('⟳');
        expect(dupBtn.textContent).not.toContain('⧉');
        expect(resetBtn.querySelector('svg')).not.toBeNull();
        expect(dupBtn.querySelector('svg')).not.toBeNull();

        // Formatted aria-valuetext on all sliders (initial & live update)
        expect(document.getElementById('ctrl-intensity').getAttribute('aria-valuetext')).toBe(
            '200%'
        );
        expect(document.getElementById('ctrl-x').getAttribute('aria-valuetext')).toBe('+1.0 m');
        expect(document.getElementById('ctrl-y').getAttribute('aria-valuetext')).toBe('2.0 m');
        expect(document.getElementById('ctrl-z').getAttribute('aria-valuetext')).toBe('+3.0 m');
        expect(document.getElementById('ctrl-cone').getAttribute('aria-valuetext')).toBe('40°');

        const intensityInput = document.getElementById('ctrl-intensity');
        intensityInput.value = '1.2';
        intensityInput.dispatchEvent(new Event('input', { bubbles: true }));
        expect(intensityInput.getAttribute('aria-valuetext')).toBe('120%');

        const coneInput = document.getElementById('ctrl-cone');
        coneInput.value = '45';
        coneInput.dispatchEvent(new Event('input', { bubbles: true }));
        expect(coneInput.getAttribute('aria-valuetext')).toBe('45°');

        lc.selectedLightId = 'spot-1';
        lc.onLightDragged('spot-1', { x: 2.5, y: 1.8, z: -1.5 });
        expect(document.getElementById('ctrl-x').getAttribute('aria-valuetext')).toBe('+2.5 m');
        expect(document.getElementById('ctrl-z').getAttribute('aria-valuetext')).toBe('-1.5 m');
    });

    it('opens #controls-panel mobile drawer and moves focus cleanly before setting inert on #teach-panel', () => {
        window.matchMedia = createMockMatchMedia({ '(max-width: 960px)': true });
        const lightingSystem = createMockLightingSystem();
        const preset = {
            id: 'hsv',
            lights: lightingSystem.getLights()
        };
        const lc = new LightControls(
            lightingSystem,
            () => preset,
            () => 'es',
            vi.fn()
        );

        const teachPanel = document.getElementById('teach-panel');
        const controlsPanel = document.getElementById('controls-panel');
        teachPanel.classList.add('mobile-open');
        const teachBtn = teachPanel.querySelector('button');
        teachBtn?.focus();

        lc.selectLight(preset.lights[0], { openMobileDrawer: true });

        expect(controlsPanel.classList.contains('mobile-open')).toBe(true);
        expect(teachPanel.classList.contains('mobile-open')).toBe(false);
        expect(teachPanel.inert).toBe(true);
        expect(controlsPanel.inert).toBe(false);
        expect(teachPanel.contains(document.activeElement)).toBe(false);
        expect(document.getElementById('mobile-btn-controls').getAttribute('aria-expanded')).toBe(
            'true'
        );
    });
});

describe('SandboxManager keyboard-accessible light rows & inline SVG delete icon', () => {
    beforeEach(() => {
        mountStudioDom();
    });

    it('renders native <button type="button"> sibling to .light-delete-btn with inline SVG', () => {
        const lightingSystem = createMockLightingSystem();
        const preset = { id: 'sandbox', isSandbox: true, lights: lightingSystem.getLights() };
        const onSelect = vi.fn();
        const onChanged = vi.fn();

        const sm = new SandboxManager(
            lightingSystem,
            () => preset,
            () => 'es',
            onChanged
        );
        sm.renderLightsOverview(onSelect, true);

        const items = document.querySelectorAll('#lights-overview-list .light-item');
        expect(items.length).toBe(2);

        const firstItem = items[0];
        const selectBtn = firstItem.querySelector('button.light-item-select');
        const deleteBtn = firstItem.querySelector('button.light-delete-btn');
        expect(selectBtn).not.toBeNull();
        expect(selectBtn.type).toBe('button');
        expect(deleteBtn).not.toBeNull();
        expect(deleteBtn.type).toBe('button');
        expect(selectBtn.contains(deleteBtn)).toBe(false);
        expect(deleteBtn.textContent).not.toContain('🗑️');
        expect(deleteBtn.querySelector('svg')).not.toBeNull();
        expect(deleteBtn.getAttribute('aria-label')).toBe('Eliminar Luz Principal');

        selectBtn.click();
        expect(onSelect).toHaveBeenCalledWith(preset.lights[0]);

        deleteBtn.click();
        expect(lightingSystem.removeLight).toHaveBeenCalledWith('key-1');

        // English (including en-US normalization) includes localized light name
        const smEn = new SandboxManager(
            lightingSystem,
            () => ({ id: 'sandbox', isSandbox: true, lights: lightingSystem.getLights() }),
            () => 'en-US',
            onChanged
        );
        smEn.renderLightsOverview(onSelect, true);
        const enDeleteBtn = document.querySelector('#lights-overview-list .light-delete-btn');
        expect(enDeleteBtn.getAttribute('aria-label')).toBe('Delete Key Light');
    });
});

describe('UI orchestrator fixes (embed, async races, i18n, a11y, inert drawers, reduced motion, errors)', () => {
    let replaceStateSpy;
    const createdUis = [];

    beforeEach(() => {
        localStorage.clear();
        mountStudioDom();
        window.matchMedia = createMockMatchMedia({});
        replaceStateSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});
    });

    afterEach(() => {
        while (createdUis.length) createdUis.pop().destroy();
        replaceStateSpy.mockRestore();
        vi.restoreAllMocks();
    });

    function createStudioUi(options = {}) {
        const lightingSystem = createMockLightingSystem();
        const scene = { background: null, fog: null };
        const renderer = { toneMappingExposure: 1.5 };
        const environment = {
            ground: { material: { color: { set: vi.fn() } } },
            backdrop: { material: { color: { set: vi.fn() } } },
            ambientLight: { color: { set: vi.fn() } }
        };
        const ui = new UI(lightingSystem, scene, renderer, environment, options);
        createdUis.push(ui);
        return { ui, lightingSystem, renderer };
    }

    it('supports options.embed in addition to options.embedMode', () => {
        const { ui } = createStudioUi({ embed: true });
        expect(ui.embedMode).toBe(true);
        expect(document.getElementById('onboarding').classList.contains('hidden')).toBe(true);
        expect(document.getElementById('controls-panel').classList.contains('collapsed')).toBe(
            true
        );
    });

    it('lazily loads AiTutor and PracticeExporter instead of static top-level imports', async () => {
        expect(uiJsSource).not.toMatch(/import\s*\{[^}]*AiTutor[^}]*\}\s*from/);
        expect(uiJsSource).not.toMatch(/import\s*\{[^}]*PracticeExporter[^}]*\}\s*from/);

        const { ui } = createStudioUi({ embed: true, language: 'es' });
        expect(ui.aiTutor).toBeNull();
        expect(ui.practiceExporter).toBeNull();

        // Click #btn-tutor lazily loads, mounts, opens, focuses #tutor-hypothesis, and restores focus on close
        const tutorBtn = document.getElementById('btn-tutor');
        tutorBtn.focus();
        tutorBtn.click();
        await vi.waitFor(() => {
            expect(ui.aiTutor).not.toBeNull();
            expect(document.getElementById('tutor-modal').hasAttribute('open')).toBe(true);
        });

        expect(document.activeElement).toBe(document.getElementById('tutor-hypothesis'));

        const setLangSpy = vi.spyOn(ui.aiTutor, 'setLanguage');
        ui.setLanguage('en');
        expect(setLangSpy).toHaveBeenCalledWith('en');

        ui.aiTutor.close();
        expect(document.activeElement).toBe(tutorBtn);
    });

    it('anchors #btn-apartment to BASE_URL (preserving lang & embed), preserves history.state, and updates lesson dots', () => {
        window.history.replaceState({ preserved: 42 }, '');
        replaceStateSpy.mockClear();

        const { ui } = createStudioUi({ embed: true, language: 'es', baseUrl: '/chromalab/' });
        ui.setLanguage('en');

        const aptHref = document.getElementById('btn-apartment').getAttribute('href');
        expect(aptHref).toContain('/chromalab/?');
        expect(aptHref).toContain('lang=en');
        expect(aptHref).toContain('embed=1');

        expect(replaceStateSpy).toHaveBeenCalled();
        const [calledState, , replacedUrl] = replaceStateSpy.mock.calls.at(-1);
        expect(calledState).toEqual(window.history.state);
        expect(replacedUrl).toContain('lang=en');
        expect(document.querySelector('.lesson-dot').getAttribute('aria-label')).toMatch(
            /^Lesson 1:/
        );
    });

    it('updates #exposure-val, #exposure aria-valuetext, and #bg-custom-hex live', () => {
        createStudioUi({ embed: true });

        const exposure = document.getElementById('exposure');
        exposure.value = '1.85';
        exposure.dispatchEvent(new Event('input', { bubbles: true }));
        expect(document.getElementById('exposure-val').textContent).toBe('1.85');
        expect(exposure.getAttribute('aria-valuetext')).toContain('1.85');

        const bgColor = document.getElementById('bg-custom-color');
        bgColor.value = '#1a3a5c';
        bgColor.dispatchEvent(new Event('input', { bubbles: true }));
        expect(document.getElementById('bg-custom-hex').textContent).toBe('#1A3A5C');
    });

    it('passes durationMs = 0 on lesson transition when prefers-reduced-motion: reduce matches', async () => {
        window.matchMedia = createMockMatchMedia({
            '(prefers-reduced-motion: reduce)': true
        });
        const { ui, lightingSystem } = createStudioUi({ embed: true });
        await ui.loadLesson(0);
        lightingSystem.transitionToPreset.mockClear();

        await ui.loadLesson(1);
        expect(lightingSystem.transitionToPreset).toHaveBeenCalled();
        const [, durationMs] = lightingSystem.transitionToPreset.mock.calls[0];
        expect(durationMs).toBe(0);
    });

    it('sets inert on closed mobile drawers and clears inert when opened', () => {
        window.matchMedia = createMockMatchMedia({ '(max-width: 960px)': true });
        createStudioUi({ embed: true });

        const teachPanel = document.getElementById('teach-panel');
        const controlsPanel = document.getElementById('controls-panel');
        expect(teachPanel.inert).toBe(true);
        expect(controlsPanel.inert).toBe(true);

        document.getElementById('mobile-btn-teach').click();
        expect(teachPanel.classList.contains('mobile-open')).toBe(true);
        expect(teachPanel.inert).toBe(false);
        expect(controlsPanel.inert).toBe(true);

        document.getElementById('mobile-btn-controls').click();
        expect(controlsPanel.classList.contains('mobile-open')).toBe(true);
        expect(controlsPanel.inert).toBe(false);
        expect(teachPanel.inert).toBe(true);
    });

    it('updates #diagram-lock-btn aria-label without injecting emojis and applies harmony on toolbar space toggle', async () => {
        const { ui } = createStudioUi({ embed: true });
        await ui.loadLesson(0);

        const lockBtn = document.getElementById('diagram-lock-btn');
        const initialSvgCount = lockBtn.querySelectorAll('svg').length;
        expect(initialSvgCount).toBeGreaterThan(0);

        lockBtn.click();
        expect(lockBtn.textContent).not.toContain('🔒');
        expect(lockBtn.textContent).not.toContain('🔓');
        expect(lockBtn.querySelectorAll('svg').length).toBe(initialSvgCount);
        expect((lockBtn.getAttribute('aria-label') || '').length).toBeGreaterThan(0);

        const applySpy = vi.spyOn(ui.harmonyControls, 'applyHarmonyToScene');
        document.getElementById('diagram-space-oklch').click();
        expect(applySpy).toHaveBeenCalled();
    });

    it('guards async loadLesson against out-of-order resolution', async () => {
        const { ui } = createStudioUi({ embed: true });
        await ui.loadLesson(0);

        let resolveFirst;
        const origLoad = ui._switchModelForLesson.bind(ui);
        let callCount = 0;
        ui._switchModelForLesson = vi.fn(() => {
            callCount += 1;
            if (callCount === 1) {
                return new Promise((r) => {
                    resolveFirst = r;
                });
            }
            return origLoad();
        });

        const p1 = ui.loadLesson(1);
        const p2 = ui.loadLesson(2);
        await p2;
        resolveFirst();
        await p1;

        expect(ui.currentPresetIndex).toBe(2);
    });

    it('catches takeScreenshot errors safely during export form submit and passes backdropColor to PracticeExporter', async () => {
        const { ui } = createStudioUi({ embed: true });
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const generateSheet = vi.fn().mockRejectedValue(new Error('Canvas tainted'));
        ui.practiceExporter = { generateSheet };

        const bgColor = document.getElementById('bg-custom-color');
        bgColor.value = '#1a3a5c';
        bgColor.dispatchEvent(new Event('input', { bubbles: true }));

        const screenshotBtn = document.getElementById('btn-screenshot');
        screenshotBtn.focus();
        screenshotBtn.click();

        const form = document.getElementById('export-form');
        const dialog = document.getElementById('export-modal');
        expect(dialog.hasAttribute('open')).toBe(true);
        expect(document.activeElement).toBe(document.getElementById('export-author'));

        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 15));

        expect(generateSheet).toHaveBeenCalledWith(
            expect.objectContaining({ backdropColor: '#1a3a5c' })
        );
        expect(dialog.hasAttribute('open')).toBe(false);
        expect(document.activeElement).toBe(screenshotBtn);
        errSpy.mockRestore();
    });

    it('stores and instantaneously swaps Studio A/B lighting, backdrop, colorSpace, and harmony snapshot with live announcements', async () => {
        const { ui, lightingSystem } = createStudioUi({ embed: true, language: 'es' });
        await ui.loadLesson(0);

        const saveBtn = document.getElementById('btn-ab-save');
        const toggleBtn = document.getElementById('btn-ab-toggle');
        const announcer = document.getElementById('studio-sr-announcer');
        expect(saveBtn).not.toBeNull();
        expect(toggleBtn).not.toBeNull();
        expect(toggleBtn.disabled).toBe(true);
        expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');

        // Configure state A
        const bgColor = document.getElementById('bg-custom-color');
        bgColor.value = '#102030';
        bgColor.dispatchEvent(new Event('input', { bubbles: true }));
        ui.harmonyControls.setColorSpace('oklch');
        ui.harmonyControls.setBaseHue(120, { apply: true });
        const stateALightColor = ui.currentPreset.lights[0].color;

        saveBtn.click();
        expect(toggleBtn.disabled).toBe(false);
        expect(announcer.textContent.trim().length).toBeGreaterThan(0);

        // Mutate to state B
        bgColor.value = '#301018';
        bgColor.dispatchEvent(new Event('input', { bubbles: true }));
        ui.harmonyControls.setColorSpace('hsl');
        ui.harmonyControls.setBaseHue(260, { apply: true });
        const stateBLightColor = ui.currentPreset.lights[0].color;
        expect(stateBLightColor).not.toBe(stateALightColor);

        lightingSystem.transitionToPreset.mockClear();

        // Compare -> jumps to A instantaneously (durationMs = 0)
        toggleBtn.click();
        expect(toggleBtn.getAttribute('aria-pressed')).toBe('true');
        expect(ui.activeBackgroundColor).toBe('#102030');
        expect(ui.harmonyControls.colorSpace).toBe('oklch');
        expect(ui.harmonyControls.baseHue).toBe(120);
        expect(ui.currentPreset.lights[0].color).toBe(stateALightColor);
        expect(lightingSystem.transitionToPreset).toHaveBeenCalledWith(expect.any(Object), 0);
        expect(announcer.textContent).toMatch(/A/);

        // Toggle back -> restores B instantaneously (durationMs = 0)
        toggleBtn.click();
        expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');
        expect(ui.activeBackgroundColor).toBe('#301018');
        expect(ui.harmonyControls.colorSpace).toBe('hsl');
        expect(ui.harmonyControls.baseHue).toBe(260);
        expect(ui.currentPreset.lights[0].color).toBe(stateBLightColor);
        expect(announcer.textContent).toMatch(/B/);
    });

    it('syncs aria-pressed on .bg-swatch/.model-card and announces lesson, CVD, backdrop, and model changes', async () => {
        const { ui } = createStudioUi({ embed: true, language: 'es' });
        const announcer = document.getElementById('studio-sr-announcer');

        await ui.loadLesson(1);
        expect(announcer.textContent).toMatch(/Lección 2|2/);

        ui.setCvdMode('deuteranopia');
        expect(announcer.textContent).toMatch(/Deuteranopia/i);

        const swatches = document.querySelectorAll('#bg-swatches .bg-swatch');
        expect(swatches.length).toBeGreaterThan(1);
        expect(swatches[0].getAttribute('aria-pressed')).toBe('true');
        expect(swatches[1].getAttribute('aria-pressed')).toBe('false');

        swatches[1].click();
        expect(swatches[0].getAttribute('aria-pressed')).toBe('false');
        expect(swatches[1].getAttribute('aria-pressed')).toBe('true');
        expect(announcer.textContent.trim().length).toBeGreaterThan(0);

        const cards = document.querySelectorAll('#model-selector .model-card');
        expect(cards[0].getAttribute('aria-pressed')).toBe('true');
        expect(cards[1].getAttribute('aria-pressed')).toBe('false');
        const thumb = cards[0].querySelector('img.model-thumb');
        if (thumb) {
            expect(thumb.decoding).toBe('async');
        }

        cards[1].click();
        expect(cards[0].getAttribute('aria-pressed')).toBe('false');
        expect(cards[1].getAttribute('aria-pressed')).toBe('true');
        expect(announcer.textContent.trim().length).toBeGreaterThan(0);
    });

    it('restores focus cleanly before setting inert when Escape closes an open mobile drawer', () => {
        window.matchMedia = createMockMatchMedia({ '(max-width: 960px)': true });
        createStudioUi({ embed: true });

        const teachPanel = document.getElementById('teach-panel');
        const mobileTeachBtn = document.getElementById('mobile-btn-teach');

        mobileTeachBtn.click();
        expect(teachPanel.classList.contains('mobile-open')).toBe(true);
        const insideBtn = teachPanel.querySelector('button');
        insideBtn?.focus();

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(teachPanel.classList.contains('mobile-open')).toBe(false);
        expect(teachPanel.inert).toBe(true);
        expect(document.activeElement).toBe(mobileTeachBtn);
    });

    it('reverts active model card and shows toast when modelLoadError fires', () => {
        const { ui } = createStudioUi({ embed: true });
        const cards = document.querySelectorAll('#model-selector .model-card');
        expect(cards.length).toBeGreaterThan(1);

        const initialModelId = ui.activeModelId;
        const secondCard = cards[1];
        secondCard.click();
        expect(ui.activeModelId).toBe(secondCard.dataset.modelId);

        appEvents.emit('modelLoadError', {
            modelId: secondCard.dataset.modelId,
            previousModelId: initialModelId
        });

        expect(ui.activeModelId).toBe(initialModelId);
        expect(secondCard.classList.contains('active')).toBe(false);
        expect(secondCard.getAttribute('aria-pressed')).toBe('false');
        const restoredCard = document.querySelector(
            `#model-selector .model-card[data-model-id="${initialModelId}"]`
        );
        expect(restoredCard?.classList.contains('active')).toBe(true);
        expect(restoredCard?.getAttribute('aria-pressed')).toBe('true');
        const toast = document.getElementById('studio-toast');
        expect(toast).not.toBeNull();
        expect(toast.textContent.trim().length).toBeGreaterThan(0);
    });
});

describe('Wave 3 Deep Studio Coverage — LightControls, LessonNavigator, SandboxManager, Onboarding & UI Lifecycle', () => {
    let replaceStateSpy;
    let origOnLineDesc;

    beforeEach(() => {
        localStorage.clear();
        mountStudioDom();
        window.matchMedia = createMockMatchMedia({});
        replaceStateSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});
        origOnLineDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
    });

    afterEach(() => {
        if (origOnLineDesc) {
            Object.defineProperty(Navigator.prototype, 'onLine', origOnLineDesc);
        }
        replaceStateSpy.mockRestore();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    function createStudioUi(options = {}) {
        const lightingSystem = createMockLightingSystem();
        const scene = { background: null, fog: null };
        const renderer = { toneMappingExposure: 1.5 };
        const environment = {
            ground: { material: { color: { set: vi.fn() } } },
            backdrop: { material: { color: { set: vi.fn() } } },
            ambientLight: { color: { set: vi.fn() } }
        };
        const ui = new UI(lightingSystem, scene, renderer, environment, options);
        return { ui, lightingSystem, renderer };
    }

    it('LightControls exercises rect width/height, spot cone 3D mutations, pos/color inputs, reset/duplicate, pill clicks, and non-selected / XZ-only onLightDragged', () => {
        const lightingSystem = createMockLightingSystem();
        const spotObj = {
            isSpotLight: true,
            angle: (40 * Math.PI) / 180,
            userData: { config: { id: 'spot-1', coneAngle: 40 } }
        };
        const rectObj = {
            isRectAreaLight: true,
            width: 2.0,
            height: 1.5,
            userData: { config: { id: 'rect-1', width: 2.0, height: 1.5 } }
        };
        lightingSystem.lightObjects.set('spot-1', spotObj);
        lightingSystem.lightObjects.set('rect-1', rectObj);

        const preset = {
            id: 'sandbox',
            isSandbox: true,
            lights: [
                {
                    id: 'spot-1',
                    type: 'key',
                    freeLight: true,
                    color: '#ff8844',
                    intensity: 2.0,
                    coneAngle: 40,
                    position: { x: 1, y: 2, z: 3 }
                },
                {
                    id: 'rect-1',
                    type: 'rect',
                    freeLight: true,
                    color: '#ffffff',
                    intensity: 3.0,
                    width: 2.0,
                    height: 1.5,
                    position: { x: -1, y: 2.5, z: 2 }
                }
            ]
        };

        const onDiagramUpdate = vi.fn();
        const onRender = vi.fn();
        appEvents.on('requestRender', onRender);

        const lc = new LightControls(
            lightingSystem,
            () => preset,
            () => 'en',
            onDiagramUpdate
        );
        const onDup = vi.fn();
        lc._onDupLight = onDup;

        // 1) Spot light: cone 3D mutation, pos/color inputs, reset & duplicate
        lc.selectLight(preset.lights[0], { openMobileDrawer: false });
        const coneInput = document.getElementById('ctrl-cone');
        coneInput.value = '60';
        coneInput.dispatchEvent(new Event('input', { bubbles: true }));
        expect(spotObj.angle).toBeCloseTo((60 * Math.PI) / 180);
        expect(spotObj.userData.config.coneAngle).toBe(60);
        expect(onRender).toHaveBeenCalled();

        for (const [id, axis, val] of [
            ['ctrl-x', 'x', '2.5'],
            ['ctrl-y', 'y', '3.5'],
            ['ctrl-z', 'z', '-1.2']
        ]) {
            const el = document.getElementById(id);
            el.value = val;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            expect(lightingSystem.updateLightPosition).toHaveBeenCalledWith(
                'spot-1',
                axis,
                parseFloat(val)
            );
            expect(preset.lights[0].position[axis]).toBeCloseTo(parseFloat(val));
        }

        const colorEl = document.getElementById('ctrl-color');
        colorEl.value = '#336699';
        colorEl.dispatchEvent(new Event('input', { bubbles: true }));
        expect(lightingSystem.updateLightColor).toHaveBeenCalledWith('spot-1', '#336699');
        expect(preset.lights[0].color).toBe('#336699');
        expect(onDiagramUpdate).toHaveBeenCalled();

        // Reset button
        onDiagramUpdate.mockClear();
        document.getElementById('btn-reset-light').click();
        expect(lightingSystem.resetLightPosition).toHaveBeenCalledWith('spot-1');
        expect(onDiagramUpdate).toHaveBeenCalledTimes(1);

        // Duplicate returns null -> no-op
        lightingSystem.duplicateLight.mockReturnValueOnce(null);
        document.getElementById('btn-dup-light').click();
        expect(onDup).not.toHaveBeenCalled();
        expect(preset.lights).toHaveLength(2);

        // Duplicate returns newConfig -> pushes to preset.lights & calls _onDupLight
        const dupCfg = {
            id: 'spot-1-copy-1',
            type: 'key',
            color: '#336699',
            intensity: 2,
            position: { x: 1.5, y: 2, z: 3.5 }
        };
        lightingSystem.duplicateLight.mockReturnValueOnce(dupCfg);
        document.getElementById('btn-dup-light').click();
        expect(preset.lights).toContain(dupCfg);
        expect(onDup).toHaveBeenCalledWith(dupCfg);

        // 2) RectAreaLight via selector pill click: renders width/height and mutates 3D light
        const rectPill = document.querySelector('.light-select-btn[data-light-id="rect-1"]');
        expect(rectPill).not.toBeNull();
        rectPill.click();
        expect(lc.selectedLightId).toBe('rect-1');
        expect(
            document
                .querySelector('.light-select-btn[data-light-id="rect-1"]')
                .getAttribute('aria-pressed')
        ).toBe('true');

        const widthInput = document.getElementById('ctrl-width');
        const heightInput = document.getElementById('ctrl-height');
        expect(widthInput.getAttribute('aria-valuetext')).toBe('2.0 m');
        expect(heightInput.getAttribute('aria-valuetext')).toBe('1.5 m');

        onRender.mockClear();
        widthInput.value = '3.4';
        widthInput.dispatchEvent(new Event('input', { bubbles: true }));
        heightInput.value = '2.8';
        heightInput.dispatchEvent(new Event('input', { bubbles: true }));
        expect(rectObj.width).toBeCloseTo(3.4);
        expect(rectObj.height).toBeCloseTo(2.8);
        expect(rectObj.userData.config.width).toBeCloseTo(3.4);
        expect(rectObj.userData.config.height).toBeCloseTo(2.8);
        expect(widthInput.getAttribute('aria-valuetext')).toBe('3.4 m');
        expect(heightInput.getAttribute('aria-valuetext')).toBe('2.8 m');
        expect(onRender).toHaveBeenCalledTimes(2);

        // 3) onLightDragged: non-selected light updates preset without overwriting selected light sliders
        const selectedXBefore = document.getElementById('ctrl-x').value;
        lc.onLightDragged('spot-1', { x: -3.0, z: 1.5 });
        expect(preset.lights[0].position.x).toBe(-3.0);
        expect(preset.lights[0].position.y).toBeCloseTo(3.5); // y preserved when omitted
        expect(preset.lights[0].position.z).toBe(1.5);
        expect(document.getElementById('ctrl-x').value).toBe(selectedXBefore);

        // Selected light XZ-only drag preserves #ctrl-y and preset y
        const yBefore = preset.lights[1].position.y;
        lc.onLightDragged('rect-1', { x: 1.2, z: -2.4 });
        expect(document.getElementById('ctrl-x').value).toBe('1.2');
        expect(document.getElementById('ctrl-y').value).toBe(String(yBefore));
        expect(preset.lights[1].position.y).toBe(yBefore);

        // 4) Non-sandbox preset omits #btn-dup-light
        preset.isSandbox = false;
        lc.renderLightControls(preset.lights[0]);
        expect(document.getElementById('btn-dup-light')).toBeNull();

        appEvents.off('requestRender', onRender);
    });

    it('LessonNavigator handles 1-9, R camera reset vs Shift+R lesson reset, modifier/editable/dialog blocking, Arrow bounds, nav buttons, progress ARIA, and destroy() on dots/buttons/keydown', () => {
        document.getElementById('onboarding').classList.add('hidden');
        let lang = 'es';
        const onLessonLoad = vi.fn();
        const resetSpy = vi.fn();
        const resetLessonSpy = vi.fn();
        appEvents.on('resetControls', resetSpy);
        appEvents.on('resetLessonLights', resetLessonSpy);

        const names = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9'];
        const nav = new LessonNavigator(names, onLessonLoad, () => lang);

        try {
            // Number shortcuts 1-9
            document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }));
            document.dispatchEvent(new KeyboardEvent('keydown', { key: '9', bubbles: true }));
            expect(onLessonLoad).toHaveBeenNthCalledWith(1, 0);
            expect(onLessonLoad).toHaveBeenNthCalledWith(2, 8);

            // Out-of-range & modified keys ignored
            onLessonLoad.mockClear();
            document.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true }));
            document.dispatchEvent(
                new KeyboardEvent('keydown', { key: '2', ctrlKey: true, bubbles: true })
            );
            document.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'r', metaKey: true, bubbles: true })
            );
            document.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true })
            );
            expect(onLessonLoad).not.toHaveBeenCalled();
            expect(resetSpy).not.toHaveBeenCalled();
            expect(resetLessonSpy).not.toHaveBeenCalled();

            // R / r without shiftKey emits resetControls ONLY; Shift+R / Shift+r emits resetLessonLights ONLY
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'R', bubbles: true }));
            expect(resetSpy).toHaveBeenCalledTimes(2);
            expect(resetLessonSpy).not.toHaveBeenCalled();

            document.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'R', shiftKey: true, bubbles: true })
            );
            document.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'r', shiftKey: true, bubbles: true })
            );
            expect(resetLessonSpy).toHaveBeenCalledTimes(2);
            expect(resetSpy).toHaveBeenCalledTimes(2);

            const inputEl = document.createElement('input');
            document.body.appendChild(inputEl);
            inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
            inputEl.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'R', shiftKey: true, bubbles: true })
            );
            expect(resetSpy).toHaveBeenCalledTimes(2);
            expect(resetLessonSpy).toHaveBeenCalledTimes(2);
            inputEl.remove();

            const dialog = document.getElementById('export-modal');
            dialog.setAttribute('open', '');
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
            document.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'R', shiftKey: true, bubbles: true })
            );
            expect(resetSpy).toHaveBeenCalledTimes(2);
            expect(resetLessonSpy).toHaveBeenCalledTimes(2);
            dialog.removeAttribute('open');

            // Arrow bounds
            nav.index = 0;
            document.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
            );
            expect(onLessonLoad).not.toHaveBeenCalled();

            nav.index = 8;
            document.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
            );
            expect(onLessonLoad).not.toHaveBeenCalled();
            document.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
            );
            expect(onLessonLoad).toHaveBeenCalledWith(7);

            // updateNavigation disabled states, aria-current, and prev/next/dot clicks
            nav.updateNavigation(0);
            expect(document.getElementById('btn-prev').disabled).toBe(true);
            expect(document.getElementById('btn-next').disabled).toBe(false);
            const dots = document.querySelectorAll('.lesson-dot');
            expect(dots[0].getAttribute('aria-current')).toBe('step');
            expect(dots[1].getAttribute('aria-current')).toBe('false');

            nav.updateNavigation(8);
            expect(document.getElementById('btn-prev').disabled).toBe(false);
            expect(document.getElementById('btn-next').disabled).toBe(true);
            expect(dots[8].getAttribute('aria-current')).toBe('step');

            onLessonLoad.mockClear();
            nav.index = 3;
            nav.updateNavigation(3);
            document.getElementById('btn-prev').click();
            document.getElementById('btn-next').click();
            dots[5].click();
            expect(onLessonLoad).toHaveBeenNthCalledWith(1, 2);
            expect(onLessonLoad).toHaveBeenNthCalledWith(2, 4);
            expect(onLessonLoad).toHaveBeenNthCalledWith(3, 5);

            // updateProgress ES & EN
            nav.updateProgress(2);
            expect(parseFloat(document.getElementById('progress-fill').style.width)).toBeCloseTo(
                33.33,
                1
            );
            const bar = document.getElementById('progress-bar');
            expect(bar.getAttribute('aria-valuenow')).toBe('3');
            expect(bar.getAttribute('aria-valuemax')).toBe('9');
            expect(bar.getAttribute('aria-valuetext')).toBe('Lección 3 de 9');

            lang = 'en';
            nav.updateProgress(2);
            expect(bar.getAttribute('aria-valuetext')).toBe('Lesson 3 of 9');

            // destroy() detaches keydown, prev/next, AND lesson-dot click listeners
            onLessonLoad.mockClear();
            resetSpy.mockClear();
            resetLessonSpy.mockClear();
            nav.destroy();
            document.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true }));
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
            document.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'R', shiftKey: true, bubbles: true })
            );
            document.getElementById('btn-prev').click();
            document.getElementById('btn-next').click();
            dots[0].click();
            expect(onLessonLoad).not.toHaveBeenCalled();
            expect(resetSpy).not.toHaveBeenCalled();
            expect(resetLessonSpy).not.toHaveBeenCalled();
        } finally {
            nav.destroy();
            appEvents.off('resetControls', resetSpy);
            appEvents.off('resetLessonLights', resetLessonSpy);
        }
    });

    it('SandboxManager handles non-sandbox skip, repeated setupSandboxButtons rebind, removeLight true/false, unnamed fallback, and UI sandbox add/duplicate/delete flows', async () => {
        // 1) Standalone SandboxManager edge cases
        const lightingSystem = createMockLightingSystem();
        const preset = {
            id: 'sandbox',
            isSandbox: false,
            lights: [
                { id: 'l-unnamed', name: '', role: '', type: 'key', color: '#ffffff' },
                { id: 'l-2', name: 'Two', role: 'Fill', type: 'fill', color: '#88ccff' }
            ]
        };
        const onChanged = vi.fn();
        const onSelect = vi.fn();
        const sm = new SandboxManager(
            lightingSystem,
            () => preset,
            () => 'en',
            onChanged
        );

        // Non-sandbox skips button binding & omits delete buttons
        sm.setupSandboxButtons();
        document.querySelector('.sandbox-add-btn')?.click();
        expect(lightingSystem.addFreeLight).not.toHaveBeenCalled();
        sm.renderLightsOverview(onSelect, false);
        expect(document.querySelectorAll('.light-delete-btn')).toHaveLength(0);

        // Repeated setupSandboxButtons clones buttons so click fires once
        preset.isSandbox = true;
        sm.setupSandboxButtons();
        sm.setupSandboxButtons();
        const spotBtn = document.querySelector('.sandbox-add-btn[data-type="spot"]');
        spotBtn.click();
        expect(lightingSystem.addFreeLight).toHaveBeenCalledTimes(1);
        expect(onChanged).toHaveBeenCalledTimes(1);

        // Unnamed light uses copy.sandbox.removeAria; delete click stops propagation; false return preserves lights
        sm.renderLightsOverview(onSelect, true);
        const delBtns = document.querySelectorAll('.light-delete-btn');
        expect(delBtns[0].getAttribute('aria-label')).toBe(getAppCopy('en').sandbox.removeAria);

        lightingSystem.removeLight.mockReturnValueOnce(false);
        const countBefore = preset.lights.length;
        onChanged.mockClear();
        onSelect.mockClear();
        delBtns[0].click();
        expect(onSelect).not.toHaveBeenCalled();
        expect(preset.lights).toHaveLength(countBefore);
        expect(onChanged).not.toHaveBeenCalled();

        // 2) Full UI sandbox flow: add, duplicate, delete unselected (keeps selection), delete selected (clears UI)
        const { ui, lightingSystem: uiLs } = createStudioUi({ embed: true, language: 'es' });
        try {
            await ui.loadLesson(getPresetNames().indexOf('sandbox')); // sandbox lesson
            expect(ui.currentPreset.isSandbox).toBe(true);

            // Add light via sandbox button -> auto-selected
            document.querySelector('.sandbox-add-btn[data-type="rect"]').click();
            const addedId = ui.lightControls.selectedLightId;
            expect(addedId).toBe('free-rect-1');

            // Duplicate via #btn-dup-light
            uiLs.duplicateLight.mockReturnValueOnce({
                id: 'free-rect-1-copy',
                name: { es: 'Copia', en: 'Copy' },
                role: { es: 'Copia', en: 'Copy' },
                type: 'rect',
                color: '#ffffff',
                intensity: 2,
                position: { x: 1, y: 2, z: 1 }
            });
            document.getElementById('btn-dup-light').click();
            expect(ui.lightControls.selectedLightId).toBe('free-rect-1-copy');

            // Delete unselected light -> preserves current selection
            const unselectedItem = Array.from(
                document.querySelectorAll('#lights-overview-list .light-item')
            ).find((el) => el.dataset.lightId !== 'free-rect-1-copy');
            unselectedItem.querySelector('.light-delete-btn').click();
            expect(ui.lightControls.selectedLightId).toBe('free-rect-1-copy');

            // Delete selected light -> resets selection, hides drag indicator, clears light-controls
            const selectedItem = document.querySelector(
                '#lights-overview-list .light-item[data-light-id="free-rect-1-copy"]'
            );
            selectedItem.querySelector('.light-delete-btn').click();
            expect(ui.lightControls.selectedLightId).toBeNull();
            expect(document.getElementById('drag-indicator').classList.contains('hidden')).toBe(
                true
            );
            expect(document.getElementById('light-controls').children).toHaveLength(0);
        } finally {
            ui.destroy();
        }
    });

    it('onboarding handles Tab/Shift+Tab wrap, single onStartCallback, localStorage persistence & SecurityError, backdrop vs card click, #tip-close, and destroy()', () => {
        const overlay = document.getElementById('onboarding');
        const card = overlay.querySelector('.onboarding-card');
        const extraBtn = document.createElement('button');
        extraBtn.id = 'extra-onboarding-focus';
        extraBtn.textContent = 'Extra';
        card.appendChild(extraBtn);

        const startBtn = document.getElementById('btn-start');
        const onStart = vi.fn();

        // First visit auto-opens and calls onStartCallback exactly once
        const ctrl = setupOnboarding(onStart, { skipAutoStart: false });
        expect(isOnboardingOpen()).toBe(true);
        expect(onStart).toHaveBeenCalledTimes(1);

        // Tab on last wraps to first; Shift+Tab on first wraps to last
        extraBtn.focus();
        const tabFwd = new KeyboardEvent('keydown', {
            key: 'Tab',
            bubbles: true,
            cancelable: true
        });
        document.dispatchEvent(tabFwd);
        expect(tabFwd.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(startBtn);

        const tabBack = new KeyboardEvent('keydown', {
            key: 'Tab',
            shiftKey: true,
            bubbles: true,
            cancelable: true
        });
        document.dispatchEvent(tabBack);
        expect(tabBack.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(extraBtn);

        // Clicking inside card keeps open; clicking backdrop dismisses, persists localStorage, does NOT re-call onStart
        card.click();
        expect(isOnboardingOpen()).toBe(true);
        overlay.click();
        expect(isOnboardingOpen()).toBe(false);
        expect(onStart).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem('chromalabOnboarding')).toBe('true');

        // When closed, Tab/Escape are not intercepted
        const closedTab = new KeyboardEvent('keydown', {
            key: 'Tab',
            bubbles: true,
            cancelable: true
        });
        document.dispatchEvent(closedTab);
        expect(closedTab.defaultPrevented).toBe(false);

        // #tip-close hides #floating-tip
        const tip = document.getElementById('floating-tip');
        tip.classList.remove('hidden');
        document.getElementById('tip-close').click();
        expect(tip.classList.contains('hidden')).toBe(true);

        // Subsequent setupOnboarding starts hidden because localStorage persisted
        const ctrl2 = setupOnboarding(vi.fn(), { skipAutoStart: false });
        expect(isOnboardingOpen()).toBe(false);

        // destroy() aborts listeners so Escape & #tip-close no longer respond
        ctrl2.open();
        expect(isOnboardingOpen()).toBe(true);
        ctrl2.destroy();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(isOnboardingOpen()).toBe(true);

        // SecurityError from localStorage degrades cleanly
        const origStorageDesc = Object.getOwnPropertyDescriptor(window, 'localStorage');
        Object.defineProperty(window, 'localStorage', {
            configurable: true,
            get() {
                const err = new Error('Blocked');
                err.name = 'SecurityError';
                throw err;
            }
        });
        try {
            const ctrl3 = setupOnboarding(vi.fn(), { skipAutoStart: false });
            expect(isOnboardingOpen()).toBe(true);
            expect(() => ctrl3.close()).not.toThrow();
            ctrl3.destroy();
        } finally {
            if (origStorageDesc) {
                Object.defineProperty(window, 'localStorage', origStorageDesc);
            }
        }
        ctrl.destroy();
    });

    it('UI covers CVD DOM filter & clamp, _onHarmonyApplied syncBackdrop, offline vs online modelLoadError toast, lazy-loader error recovery, single tutor focus restore, and destroy()', async () => {
        const { ui } = createStudioUi({ embed: true, language: 'es', lessonId: 'complementary' });
        const presetLoadedSpy = vi.fn();
        appEvents.on('presetLoaded', presetLoadedSpy);

        try {
            // Dead method removed & presetLoaded is not emitted
            expect(ui.hideLoading).toBeUndefined();
            await ui.loadInitialLesson();
            expect(ui.currentPreset.id).toBe('complementary');
            expect(presetLoadedSpy).not.toHaveBeenCalled();

            // Unknown initialLessonId falls back to first lesson
            ui.initialLessonId = 'does-not-exist';
            await ui.loadInitialLesson();
            expect(ui.currentPresetIndex).toBe(0);

            // setLanguage same-lang no-op & { persist: false }
            localStorage.clear();
            ui.setLanguage('es');
            expect(localStorage.getItem('chromaLab.language')).toBeNull();
            ui.setLanguage('en', { persist: false });
            expect(ui.lang).toBe('en');
            expect(localStorage.getItem('chromaLab.language')).toBeNull();

            // CVD DOM filters, .vision-btn clicks, and invalid mode clamp to 'normal'
            const protoBtn = document.querySelector('.vision-btn[data-cvd="protanopia"]');
            protoBtn.click();
            expect(document.getElementById('scene-canvas').style.filter).toMatch(
                /url\(["']?#cvd-protanopia["']?\)/
            );
            expect(document.getElementById('lighting-diagram').style.filter).toMatch(
                /url\(["']?#cvd-protanopia["']?\)/
            );
            expect(protoBtn.getAttribute('aria-pressed')).toBe('true');

            ui.setCvdMode('invalid-mode');
            expect(ui.activeCvdMode).toBe('normal');
            expect(document.getElementById('scene-canvas').style.filter).toBe('none');
            expect(document.getElementById('lighting-diagram').style.filter).toBe('none');

            // _onHarmonyApplied with syncBackdrop: true updates backdrop UI + selected light #ctrl-color
            ui.lightControls.selectLight(ui.currentPreset.lights[0], { openMobileDrawer: false });
            ui.currentPreset.lights[0].color = '#1a3a5c';
            ui._onHarmonyApplied({ syncBackdrop: true, colors: ['#1A3A5C'] });
            expect(ui.activeBackgroundColor).toBe('#1a3a5c');
            expect(document.getElementById('bg-custom-color').value).toBe('#1a3a5c');
            expect(document.getElementById('bg-custom-hex').textContent).toBe('#1A3A5C');
            expect(
                document
                    .querySelector('#bg-swatches .bg-swatch[data-color="#1a3a5c"]')
                    ?.getAttribute('aria-pressed')
            ).toBe('true');
            expect(document.getElementById('ctrl-color').value).toBe('#1a3a5c');

            // toggleAbSnapshot when _snapshotA is null saves A and returns false
            expect(ui.toggleAbSnapshot()).toBe(false);
            expect(ui._snapshotA).not.toBeNull();

            // #controls-toggle and #teach-toggle aria-expanded
            const controlsToggle = document.getElementById('controls-toggle');
            const teachToggle = document.getElementById('teach-toggle');
            const beforeControlsCollapsed = document
                .getElementById('controls-panel')
                .classList.contains('collapsed');
            controlsToggle.click();
            expect(controlsToggle.getAttribute('aria-expanded')).toBe(
                beforeControlsCollapsed ? 'true' : 'false'
            );
            teachToggle.click();
            expect(teachToggle.getAttribute('aria-expanded')).toBe('false');

            // .model-thumb error replaces <img> with fallback SVG
            const firstThumb = document.querySelector('#model-selector .model-thumb');
            expect(firstThumb).not.toBeNull();
            const thumbParent = firstThumb.parentElement;
            firstThumb.dispatchEvent(new Event('error'));
            expect(thumbParent.querySelector('svg.model-icon')).not.toBeNull();

            // _onModelLoadError offline vs online toast in both EN & ES
            Object.defineProperty(Navigator.prototype, 'onLine', {
                configurable: true,
                get: () => false
            });
            appEvents.emit('modelLoadError', { previousModelId: 'head' });
            expect(document.getElementById('studio-toast').textContent).toBe(
                getAppCopy('en').toast.modelOfflineError
            );

            ui.setLanguage('es', { persist: false });
            appEvents.emit('modelLoadError', { previousModelId: 'head' });
            expect(document.getElementById('studio-toast').textContent).toBe(
                getAppCopy('es').toast.modelOfflineError
            );

            Object.defineProperty(Navigator.prototype, 'onLine', {
                configurable: true,
                get: () => true
            });
            appEvents.emit('modelLoadError', { previousModelId: 'head' });
            expect(document.getElementById('studio-toast').textContent).toBe(
                'No se pudo cargar el modelo 3D. Se mantiene el modelo anterior.'
            );

            ui.setLanguage('en', { persist: false });
            appEvents.emit('modelLoadError', { previousModelId: 'head' });
            expect(document.getElementById('studio-toast').textContent).toBe(
                'Could not load the 3D model. Keeping the previous model.'
            );

            // Dead localization keys removed & toast.modelOfflineError present in both ES & EN
            for (const lang of ['es', 'en']) {
                const copy = getAppCopy(lang);
                expect(copy.buttons.reset).toBeUndefined();
                expect(copy.buttons.duplicate).toBeUndefined();
                expect(copy.buttons.remove).toBeUndefined();
                expect(copy.sandbox.removeTitle).toBeUndefined();
                expect(copy.toast.modelOfflineError.length).toBeGreaterThan(10);
            }

            // _ensureAiTutor & _ensurePracticeExporter rejection recovery resets cached promise to null + shows toast
            const errConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
            const importTutorSpy = vi
                .spyOn(ui, '_importAiTutor')
                .mockRejectedValueOnce(new Error('Chunk fail'));
            document.getElementById('btn-tutor').click();
            await vi.waitFor(() => {
                expect(document.getElementById('studio-toast').textContent).toContain(
                    'formative tutor'
                );
            });
            expect(ui._aiTutorPromise).toBeNull();
            expect(ui.aiTutor).toBeNull();
            importTutorSpy.mockRestore();

            const importExporterSpy = vi
                .spyOn(ui, '_importPracticeExporter')
                .mockRejectedValueOnce(new Error('Exporter chunk fail'));
            await expect(ui._ensurePracticeExporter()).rejects.toThrow('Exporter chunk fail');
            expect(ui._practiceExporterPromise).toBeNull();
            expect(ui.practiceExporter).toBeNull();
            importExporterSpy.mockRestore();
            const recoveredExporter = await ui._ensurePracticeExporter();
            expect(recoveredExporter).not.toBeNull();

            // Export modal: #export-include-cvd defaults to activeCvdMode !== 'normal' & cancel restores focus
            ui.setCvdMode('tritanopia');
            const screenshotBtn = document.getElementById('btn-screenshot');
            screenshotBtn.focus();
            screenshotBtn.click();
            expect(document.getElementById('export-include-cvd').checked).toBe(true);
            document.getElementById('btn-export-cancel').click();
            expect(document.activeElement).toBe(screenshotBtn);

            // Single _restoreTutorFocus() when native dialog.close fires 'close'
            const tutorDialog = document.getElementById('tutor-modal');
            tutorDialog.close = function () {
                this.removeAttribute('open');
                this.dispatchEvent(new Event('close'));
            };
            tutorDialog.showModal = function () {
                this.setAttribute('open', '');
            };
            const restoreFocusSpy = vi.spyOn(ui, '_restoreTutorFocus');
            document.getElementById('btn-tutor').click();
            await vi.waitFor(() => {
                expect(ui.aiTutor).not.toBeNull();
                expect(tutorDialog.hasAttribute('open')).toBe(true);
            });
            ui.aiTutor.close();
            expect(restoreFocusSpy).toHaveBeenCalledTimes(1);

            // Reopen tutor after close
            document.getElementById('btn-tutor').click();
            await vi.waitFor(() => {
                expect(tutorDialog.hasAttribute('open')).toBe(true);
            });
            ui.aiTutor.close();
            expect(restoreFocusSpy).toHaveBeenCalledTimes(2);
            errConsole.mockRestore();

            // UI.destroy() tears down all global listeners, appEvents, toast timer, navigator, colorWheel, onboarding, and aiTutor
            const navDestroySpy = vi.spyOn(ui.navigator, 'destroy');
            const wheelDestroySpy = vi.spyOn(ui.colorWheel, 'destroy');
            const onboardingDestroySpy = vi.spyOn(ui._onboarding, 'destroy');
            const tutorDestroySpy = vi.fn();
            ui.aiTutor.destroy = tutorDestroySpy;

            const resizeSpy = vi.spyOn(ui, '_syncMobileDrawerInert');
            const toastSpy = vi.spyOn(ui, '_showToast');

            // Ensure active toast timer and export dialog light-dismiss are cleaned up by destroy()
            ui._showToast('Active toast');
            expect(ui._toastTimer).not.toBeNull();
            expect(typeof ui._detachExportLightDismiss).toBe('function');

            ui.destroy();
            ui.destroy(); // idempotent

            expect(ui._toastTimer).toBeNull();
            expect(ui._detachExportLightDismiss).toBeNull();
            expect(navDestroySpy).toHaveBeenCalledTimes(1);
            expect(wheelDestroySpy).toHaveBeenCalledTimes(1);
            expect(onboardingDestroySpy).toHaveBeenCalledTimes(1);
            expect(tutorDestroySpy).toHaveBeenCalledTimes(1);

            resizeSpy.mockClear();
            toastSpy.mockClear();
            window.dispatchEvent(new Event('resize'));
            appEvents.emit('modelLoadError', { previousModelId: 'head' });
            expect(resizeSpy).not.toHaveBeenCalled();
            expect(toastSpy).not.toHaveBeenCalled();
        } finally {
            ui.destroy();
            appEvents.off('presetLoaded', presetLoadedSpy);
        }
    });

    it('UI missing #export-modal falls back to direct takeScreenshot and shows error toast when exporter fails', async () => {
        document.getElementById('export-modal')?.remove();
        const { ui } = createStudioUi({ embed: true, language: 'en' });
        const errConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(ui, '_ensurePracticeExporter').mockRejectedValueOnce(new Error('Export fail'));

        try {
            document.getElementById('btn-screenshot').click();
            await vi.waitFor(() => {
                expect(document.getElementById('studio-toast')?.textContent).toContain(
                    'Could not export the practice sheet.'
                );
            });
        } finally {
            ui.destroy();
            errConsole.mockRestore();
        }
    });
});

describe('Wave 4 Studio UX & A11y — rig-metrics, shortcuts modal, Shift+R, M/A/B, telemetry, recommended model & mobile focus', () => {
    let replaceStateSpy;
    const createdUis = [];

    beforeEach(() => {
        localStorage.clear();
        mountStudioDom();
        window.matchMedia = createMockMatchMedia({});
        replaceStateSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});
    });

    afterEach(() => {
        while (createdUis.length) createdUis.pop().destroy();
        replaceStateSpy.mockRestore();
        vi.restoreAllMocks();
    });

    function createStudioUi(options = {}) {
        const lightingSystem = createMockLightingSystem();
        const scene = { background: null, fog: null };
        const renderer = { toneMappingExposure: 1.5 };
        const environment = {
            ground: { material: { color: { set: vi.fn() } } },
            backdrop: { material: { color: { set: vi.fn() } } },
            ambientLight: { color: { set: vi.fn() } }
        };
        const ui = new UI(lightingSystem, scene, renderer, environment, options);
        createdUis.push(ui);
        return { ui, lightingSystem, renderer };
    }

    it('computeRigTelemetry is pure (zero Three.js or AiTutor imports) and computes weighted illuminance, ratio, angle separation, and temperature counts', () => {
        const rigMetricsSource = readFileSync(resolve(ROOT, 'src/utils/rig-metrics.js'), 'utf8');
        expect(rigMetricsSource).not.toMatch(/from\s+['"]three['"]/);
        expect(rigMetricsSource).not.toMatch(/AiTutor/);

        const single = computeRigTelemetry([
            {
                id: 'solo',
                type: 'key',
                color: '#ffffff',
                intensity: 2.0,
                position: { x: 0, y: 1.6, z: 2.0 }
            }
        ]);
        expect(single.keyToFillRatio).toBeNull();
        expect(single.keyFillAngleSep).toBeNull();
        expect(single.neutralCount).toBe(1);
        expect(single.warmCount).toBe(0);
        expect(single.coolCount).toBe(0);
        expect(single.lights[0].effectiveIlluminance).toBeGreaterThan(0);

        const dual = computeRigTelemetry(
            [
                {
                    id: 'k',
                    type: 'key',
                    color: '#ff9944',
                    intensity: 3.0,
                    position: { x: 2, y: 2.6, z: 2 }
                },
                {
                    id: 'f',
                    type: 'fill',
                    color: '#4499ff',
                    intensity: 1.0,
                    position: { x: -2, y: 1.6, z: 2 }
                },
                {
                    id: 'off',
                    type: 'rim',
                    color: '#ff0000',
                    intensity: 5.0,
                    enabled: false,
                    position: { x: 0, y: 2, z: -2 }
                }
            ],
            '#080810'
        );
        expect(dual.enabledCount).toBe(2);
        expect(dual.keyToFillRatio).toBeGreaterThan(1);
        expect(dual.keyFillAngleSep).toBe(90);
        expect(dual.warmCount).toBe(1);
        expect(dual.coolCount).toBe(1);
        expect(dual.neutralCount).toBe(0);

        // Directional light ignores distance attenuation (decay = 0)
        const dirNear = computeRigTelemetry([
            {
                id: 'd1',
                type: 'directional',
                color: '#ffffff',
                intensity: 1,
                position: { x: 0, y: 2.6, z: 1 }
            }
        ]);
        const dirFar = computeRigTelemetry([
            {
                id: 'd2',
                type: 'directional',
                color: '#ffffff',
                intensity: 1,
                position: { x: 0, y: 10, z: 10 }
            }
        ]);
        expect(dirNear.lights[0].effectiveIlluminance).toBeCloseTo(
            dirFar.lights[0].effectiveIlluminance,
            4
        );
    });

    it('updates index.html for 9 lessons, zero header clutter, skip-link DOM order, shortcuts modal, telemetry strip, recommended model pill, and CSS a11y fixes', () => {
        const parsedDoc = new DOMParser().parseFromString(indexHtml, 'text/html');

        // 9 lessons metadata
        expect(parsedDoc.getElementById('progress-bar')?.getAttribute('aria-valuemax')).toBe('9');
        expect(indexHtml).toContain('9 Lecciones');
        expect(getAppCopy('es').features[0].label).toBe('9 Lecciones');
        expect(getAppCopy('en').features[0].label).toBe('9 Lessons');

        // Zero header clutter: .header-right still has exactly 5 direct children (language-switch + 4 icon-buttons)
        const headerRight = parsedDoc.querySelector('.header-right');
        expect(headerRight?.children.length).toBe(5);
        expect(headerRight?.querySelectorAll('.icon-button').length).toBe(4);

        // Skip-link DOM order: <header> appears before <main id="studio-main"> so Tab->Enter skips header controls
        const headerEl = parsedDoc.querySelector('header.app-header');
        const mainEl = parsedDoc.querySelector('main#studio-main');
        expect(
            Boolean(headerEl.compareDocumentPosition(mainEl) & Node.DOCUMENT_POSITION_FOLLOWING)
        ).toBe(true);
        expect(styleCss).toMatch(
            /\.studio-main:focus-visible\s*\{[\s\S]*?outline:\s*2px solid var\(--accent-brass\)/
        );

        // Shortcuts dialog & triggers
        const shortcutsModal = parsedDoc.getElementById('shortcuts-modal');
        expect(shortcutsModal?.tagName).toBe('DIALOG');
        expect(shortcutsModal?.getAttribute('closedby')).toBe('any');
        expect(shortcutsModal?.getAttribute('aria-labelledby')).toBe('shortcuts-modal-title');
        expect(parsedDoc.getElementById('shortcuts-modal-title')?.tagName).toBe('H2');
        expect(parsedDoc.querySelector('#onboarding #btn-onboarding-shortcuts')).not.toBeNull();
        expect(parsedDoc.querySelector('.copyright-footer #btn-shortcuts-footer')).not.toBeNull();

        // Lesson reset button, telemetry strip in environment accordion, recommended model pill
        expect(parsedDoc.querySelector('#ab-compare-section #btn-reset-lesson')).not.toBeNull();
        const telemetryStrip = parsedDoc.querySelector(
            '#environment-accordion #rig-telemetry-strip'
        );
        expect(telemetryStrip).not.toBeNull();
        expect(parsedDoc.querySelector('.lights-overview #lights-overview-list')).not.toBeNull();
        expect(parsedDoc.querySelector('#teach-panel #btn-recommended-model')).not.toBeNull();

        // CSS A11y & 390px fixes
        expect(styleCss).toMatch(/\.ab-btn\s+svg\s*\{[\s\S]*?flex-shrink:\s*0/);
        expect(styleCss).toMatch(
            /\.ab-btn\s*>\s*span\s*\{[\s\S]*?min-width:\s*0[\s\S]*?overflow:\s*hidden[\s\S]*?text-overflow:\s*ellipsis/
        );
        expect(styleCss).toMatch(/\.harmony-swatch-chip\s*\{[\s\S]*?flex:\s*1\s+1\s+108px/);
        expect(styleCss).toMatch(
            /\.swatch-gamut-badge\s*\{[\s\S]*?max-width:\s*100%[\s\S]*?overflow:\s*hidden[\s\S]*?text-overflow:\s*ellipsis/
        );
        expect(styleCss).toMatch(/\.rig-telemetry-strip\s*\{[\s\S]*?font-size:\s*11px/);
        expect(styleCss).toMatch(/\.rig-telemetry-strip\s*\{[\s\S]*?tabular-nums/);
    });

    it('opens #shortcuts-modal via ?, footer button, and onboarding trigger (closing onboarding first) with focus restore and input/dialog guards', () => {
        const { ui } = createStudioUi({ embed: true, language: 'es' });
        const dialog = document.getElementById('shortcuts-modal');
        const showModalSpy = vi.fn(function () {
            this.setAttribute('open', '');
        });
        const closeSpy = vi.fn(function () {
            this.removeAttribute('open');
            this.dispatchEvent(new Event('close'));
        });
        dialog.showModal = showModalSpy;
        dialog.close = closeSpy;

        // 1) Pressing ? opens modal and restores focus on close
        const helpBtn = document.getElementById('btn-help');
        helpBtn.focus();
        document.dispatchEvent(
            new KeyboardEvent('keydown', {
                key: '?',
                shiftKey: true,
                bubbles: true,
                cancelable: true
            })
        );
        expect(showModalSpy).toHaveBeenCalledTimes(1);
        expect(dialog.hasAttribute('open')).toBe(true);
        expect(document.activeElement).toBe(document.getElementById('shortcuts-modal-close'));

        document.getElementById('shortcuts-modal-close').click();
        expect(closeSpy).toHaveBeenCalledTimes(1);
        expect(dialog.hasAttribute('open')).toBe(false);
        expect(document.activeElement).toBe(helpBtn);

        // 2) Guarded inside input, open dialog, onboarding, or with ctrl/meta/alt
        showModalSpy.mockClear();
        const input = document.createElement('input');
        document.body.appendChild(input);
        input.dispatchEvent(
            new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true })
        );
        input.remove();
        document.dispatchEvent(
            new KeyboardEvent('keydown', { key: '?', ctrlKey: true, bubbles: true })
        );
        document.getElementById('onboarding').classList.remove('hidden');
        document.dispatchEvent(
            new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true })
        );
        expect(showModalSpy).not.toHaveBeenCalled();

        // 3) Trigger inside #onboarding closes onboarding before showModal() and restores focus to #btn-help
        document.getElementById('btn-onboarding-shortcuts').click();
        expect(isOnboardingOpen()).toBe(false);
        expect(dialog.hasAttribute('open')).toBe(true);
        document.getElementById('shortcuts-modal-close').click();
        expect(document.activeElement).toBe(helpBtn);

        // 4) Footer button trigger opens modal and restores focus to footer button
        const footerBtn = document.getElementById('btn-shortcuts-footer');
        footerBtn.focus();
        footerBtn.click();
        expect(dialog.hasAttribute('open')).toBe(true);
        document.getElementById('shortcuts-modal-close').click();
        expect(document.activeElement).toBe(footerBtn);

        expect(ui._detachShortcutsLightDismiss).toEqual(expect.any(Function));
    });

    it('resetLessonLights() restores canonical lesson lights, harmony, exposure, and backdrop via Shift+R or #btn-reset-lesson without emitting resetControls', async () => {
        const { ui, lightingSystem, renderer } = createStudioUi({ embed: true, language: 'es' });
        const resetControlsSpy = vi.fn();
        appEvents.on('resetControls', resetControlsSpy);

        try {
            await ui.loadLesson(0);
            const originalKeyColor = ui.currentPreset.lights[0].color;

            // Mutate lights, harmony, exposure, and backdrop
            ui.currentPreset.lights[0].color = '#010203';
            ui.harmonyControls.angleLocked = false;
            ui.harmonyControls.syncBackdrop = true;
            ui.harmonyControls.customHues = [10, 20, 30];
            ui.activeBackgroundColor = '#332211';
            renderer.toneMappingExposure = 0.8;
            document.getElementById('exposure').value = '0.8';

            lightingSystem.transitionToPreset.mockClear();

            // Shift+R triggers lesson reset, NOT camera resetControls
            document.dispatchEvent(
                new KeyboardEvent('keydown', {
                    key: 'R',
                    shiftKey: true,
                    bubbles: true,
                    cancelable: true
                })
            );
            expect(resetControlsSpy).not.toHaveBeenCalled();
            expect(ui.currentPreset.lights[0].color).toBe(originalKeyColor);
            expect(ui.harmonyControls.angleLocked).toBe(true);
            expect(ui.harmonyControls.syncBackdrop).toBe(false);
            expect(ui.harmonyControls.customHues).toBeNull();
            expect(ui.activeBackgroundColor).toBe('#080810');
            expect(renderer.toneMappingExposure).toBe(1.5);
            expect(document.getElementById('exposure').value).toBe('1.5');
            expect(document.getElementById('exposure-val').textContent).toBe('1.50');
            expect(
                document.getElementById('studio-sr-announcer').textContent.length
            ).toBeGreaterThan(0);

            // Button click also resets
            ui.currentPreset.lights[0].color = '#ff00ff';
            document.getElementById('btn-reset-lesson').click();
            expect(ui.currentPreset.lights[0].color).toBe(originalKeyColor);
        } finally {
            appEvents.off('resetControls', resetControlsSpy);
        }
    });

    it('supports M mono toggle restoring prior CVD mode and Studio A/B shortcuts with stable toggle aria-label', async () => {
        const { ui } = createStudioUi({ embed: true, language: 'en' });
        await ui.loadLesson(0);

        // Protanopia -> M -> Mono -> M -> Protanopia
        ui.setCvdMode('protanopia');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }));
        expect(ui.activeCvdMode).toBe('monochrome');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'M', bubbles: true }));
        expect(ui.activeCvdMode).toBe('protanopia');

        // Modifiers / editable targets ignore M/A/B
        document.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'm', shiftKey: true, bubbles: true })
        );
        expect(ui.activeCvdMode).toBe('protanopia');

        // A saves snapshot A, B toggles A/B, and toggle button aria-label stays stable
        const toggleBtn = document.getElementById('btn-ab-toggle');
        const stableAriaLabel = toggleBtn.getAttribute('aria-label');
        expect(stableAriaLabel).toBeTruthy();

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
        expect(ui._snapshotA).not.toBeNull();
        expect(toggleBtn.disabled).toBe(false);

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
        expect(toggleBtn.getAttribute('aria-pressed')).toBe('true');
        expect(toggleBtn.getAttribute('aria-label')).toBe(stableAriaLabel);

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'B', bubbles: true }));
        expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');
        expect(toggleBtn.getAttribute('aria-label')).toBe(stableAriaLabel);
    });

    it('updates #rig-telemetry-strip live, renders #btn-recommended-model without auto-fetching, and passes selectedLightId to diagram & overview', async () => {
        const { ui } = createStudioUi({ embed: true, language: 'es' });
        await ui.loadLesson(0);

        // Multi-light lesson displays ratio, angle, and temp counts
        expect(document.getElementById('telemetry-ratio').textContent).toMatch(/^\d+\.\d:1$/);
        expect(document.getElementById('telemetry-angle').textContent).toMatch(/^\d+°$/);
        expect(document.getElementById('telemetry-temp').textContent.length).toBeGreaterThan(0);

        // Single-light sandbox shows em-dash for ratio & angle
        await ui.loadLesson(getPresetNames().indexOf('sandbox'));
        expect(document.getElementById('telemetry-ratio').textContent).toBe('—');
        expect(document.getElementById('telemetry-angle').textContent).toBe('—');

        // Recommended model pill shows when preset.recommendedModel !== activeModelId and hides after click
        const recBtn = document.getElementById('btn-recommended-model');
        expect(recBtn.classList.contains('hidden')).toBe(true);
        ui.currentPreset.recommendedModel = 'oklch_solid';
        ui._updateRecommendedModelPill();
        expect(recBtn.classList.contains('hidden')).toBe(false);
        expect(recBtn.textContent).toContain('OKLCH');
        expect(ui.activeModelId).not.toBe('oklch_solid');

        recBtn.click();
        expect(ui.activeModelId).toBe('oklch_solid');
        expect(recBtn.classList.contains('hidden')).toBe(true);
        expect(
            document
                .querySelector('#model-selector .model-card[data-model-id="oklch_solid"]')
                ?.getAttribute('aria-pressed')
        ).toBe('true');

        // Passes selectedLightId to colorWheel.setState and sandboxManager.renderLightsOverview
        const setStateSpy = vi.spyOn(ui.colorWheel, 'setState');
        const overviewSpy = vi.spyOn(ui.sandboxManager, 'renderLightsOverview');
        ui.lightControls.selectedLightId = ui.currentPreset.lights[0].id;
        ui._updateDiagram();
        ui._updateLightsOverview();
        expect(setStateSpy).toHaveBeenCalledWith(
            expect.objectContaining({ selectedLightId: ui.currentPreset.lights[0].id })
        );
        expect(overviewSpy).toHaveBeenCalledWith(
            expect.any(Function),
            ui.currentPreset.isSandbox,
            ui.currentPreset.lights[0].id
        );
    });

    it('moves focus into mobile drawers from #mobile-panel-bar and keeps background mobile drawer open when Escape dismisses a modal or onboarding', () => {
        window.matchMedia = createMockMatchMedia({ '(max-width: 960px)': true });
        createStudioUi({ embed: true });

        const teachPanel = document.getElementById('teach-panel');
        const controlsPanel = document.getElementById('controls-panel');
        const mobileTeachBtn = document.getElementById('mobile-btn-teach');
        const mobileControlsBtn = document.getElementById('mobile-btn-controls');

        // Opening teach drawer from #mobile-panel-bar moves focus inside #teach-panel
        mobileTeachBtn.focus();
        mobileTeachBtn.click();
        expect(teachPanel.classList.contains('mobile-open')).toBe(true);
        expect(teachPanel.contains(document.activeElement)).toBe(true);

        // Switching to controls drawer moves focus inside #controls-panel
        mobileControlsBtn.click();
        expect(controlsPanel.classList.contains('mobile-open')).toBe(true);
        expect(controlsPanel.contains(document.activeElement)).toBe(true);

        // Toggling controls drawer closed returns focus to #mobile-btn-controls
        mobileControlsBtn.click();
        expect(controlsPanel.classList.contains('mobile-open')).toBe(false);
        expect(document.activeElement).toBe(mobileControlsBtn);

        // Open teach drawer, then open a dialog -> Escape must NOT close the background drawer
        mobileTeachBtn.click();
        expect(teachPanel.classList.contains('mobile-open')).toBe(true);
        const exportModal = document.getElementById('export-modal');
        exportModal.setAttribute('open', '');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(teachPanel.classList.contains('mobile-open')).toBe(true);
        exportModal.removeAttribute('open');

        // Same while #onboarding is open
        document.getElementById('onboarding').classList.remove('hidden');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(teachPanel.classList.contains('mobile-open')).toBe(true);
        document.getElementById('onboarding').classList.add('hidden');

        // Second Escape with no modal/onboarding closes drawer and returns focus to #mobile-btn-teach
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(teachPanel.classList.contains('mobile-open')).toBe(false);
        expect(document.activeElement).toBe(mobileTeachBtn);
    });

    it('focuses #teach-panel-scroll at scrollTop=0, clears .collapsed on mobile drawer open, and keeps single-key shortcuts active on non-text inputs', async () => {
        window.matchMedia = createMockMatchMedia({ '(max-width: 960px)': true });
        const { ui } = createStudioUi({ embed: true, language: 'es' });
        await ui.loadLesson(0);

        const teachPanel = document.getElementById('teach-panel');
        const teachScroll = document.getElementById('teach-panel-scroll');
        const controlsPanel = document.getElementById('controls-panel');
        const mobileTeachBtn = document.getElementById('mobile-btn-teach');
        const mobileControlsBtn = document.getElementById('mobile-btn-controls');

        // Mobile teach drawer opens scrolled to top (scrollTop = 0) with focus on #teach-panel-scroll
        teachPanel.classList.add('collapsed');
        teachScroll.scrollTop = 180;
        mobileTeachBtn.click();
        expect(teachPanel.classList.contains('mobile-open')).toBe(true);
        expect(teachPanel.classList.contains('collapsed')).toBe(false);
        expect(teachScroll.scrollTop).toBe(0);
        expect(document.activeElement).toBe(teachScroll);

        // Mobile controls drawer clears .collapsed set by embed mode
        expect(controlsPanel.classList.contains('collapsed')).toBe(true);
        mobileControlsBtn.click();
        expect(controlsPanel.classList.contains('mobile-open')).toBe(true);
        expect(controlsPanel.classList.contains('collapsed')).toBe(false);
        expect(document.getElementById('controls-toggle')?.getAttribute('aria-expanded')).toBe(
            'true'
        );

        // Single-key Studio shortcut 'm' works when focus is on checkbox or range slider,
        // while ArrowRight on a range slider does NOT switch lessons
        const syncCheckbox = document.getElementById('harmony-sync-backdrop');
        expect(syncCheckbox).not.toBeNull();
        syncCheckbox.focus();
        syncCheckbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }));
        expect(ui.activeCvdMode).toBe('monochrome');

        const exposureSlider = document.getElementById('exposure');
        exposureSlider.focus();
        exposureSlider.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }));
        expect(ui.activeCvdMode).toBe('normal');

        exposureSlider.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
        );
        expect(ui.currentPresetIndex).toBe(0);
    });

    it('resets A/B state and Lesson 8 OKLCH on loadLesson, clears orphaned selection on _applySnapshot, updates dots in place, and toasts on Softbox offline error', async () => {
        const { ui } = createStudioUi({ embed: true, language: 'es' });
        await ui.loadLesson(7); // Lesson 8: perceptual (OKLCH)
        expect(ui.harmonyControls.colorSpace).toBe('oklch');

        // Save A and toggle to Viewing A, then switch to Lesson 1 -> resets colorSpace to 'hsl' & _abShowingA = false
        ui.saveAbSnapshot();
        ui.toggleAbSnapshot();
        expect(document.getElementById('btn-ab-toggle')?.getAttribute('aria-pressed')).toBe('true');

        await ui.loadLesson(0);
        expect(ui.harmonyControls.colorSpace).toBe('hsl');
        expect(document.getElementById('btn-ab-toggle')?.getAttribute('aria-pressed')).toBe(
            'false'
        );

        // _applySnapshot clears orphaned selectedLightId & #light-controls when snapshot lacks that light
        ui.lightControls.selectLight(ui.currentPreset.lights[0], { openMobileDrawer: false });
        ui.saveAbSnapshot();
        ui.currentPreset.lights.push({
            id: 'temp-extra-light',
            name: { es: 'Extra', en: 'Extra' },
            type: 'fill',
            color: '#00ffaa',
            intensity: 1,
            position: { x: 1, y: 2, z: 1 }
        });
        ui.lightControls.selectLight('temp-extra-light', { openMobileDrawer: false });
        expect(ui.selectedLightId).toBe('temp-extra-light');
        ui.toggleAbSnapshot(); // restores A without 'temp-extra-light'
        expect(ui.selectedLightId).toBeNull();
        expect(document.getElementById('light-controls')?.children.length).toBe(0);

        // _onHarmonyApplied updates existing overview dots in place without recreating DOM nodes
        const firstOverviewItem = document.querySelector('#lights-overview-list .light-item');
        ui.harmonyControls.setBaseHue(120, { apply: true });
        expect(document.querySelector('#lights-overview-list .light-item')).toBe(firstOverviewItem);

        // Softbox offline error event surfaces localized toast
        appEvents.emit('rectAreaSupportError', {
            lightId: 'free-rect-1',
            error: new Error('fail')
        });
        const toast = document.getElementById('studio-toast');
        expect(toast?.classList.contains('hidden')).toBe(false);
        expect(toast?.textContent).toMatch(/Softbox/i);
    });

    it('streamlines Studio rails with progressive disclosure accordions, auto-expands Sandbox on Lesson 9, and trims onboarding to 3 cues', async () => {
        const parsedDoc = new DOMParser().parseFromString(indexHtml, 'text/html');

        // Right rail puts core creative controls before collapsed accordions
        const harmonyEl = parsedDoc.getElementById('harmony-controls-section');
        const lightSelEl = parsedDoc.getElementById('light-selector');
        const modelSelEl = parsedDoc.getElementById('model-selector');
        const abDetails = parsedDoc.getElementById('ab-compare-section');
        const envDetails = parsedDoc.getElementById('environment-accordion');
        const sandboxDetails = parsedDoc.getElementById('sandbox-accordion');

        expect(abDetails?.tagName).toBe('DETAILS');
        expect(envDetails?.tagName).toBe('DETAILS');
        expect(sandboxDetails?.tagName).toBe('DETAILS');
        expect(abDetails?.classList.contains('studio-accordion')).toBe(true);
        expect(envDetails?.classList.contains('studio-accordion')).toBe(true);
        expect(sandboxDetails?.classList.contains('studio-accordion')).toBe(true);
        expect(abDetails?.hasAttribute('open')).toBe(false);
        expect(envDetails?.hasAttribute('open')).toBe(false);
        expect(sandboxDetails?.hasAttribute('open')).toBe(false);

        const isBefore = (a, b) =>
            Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        expect(isBefore(harmonyEl, lightSelEl)).toBe(true);
        expect(isBefore(lightSelEl, modelSelEl)).toBe(true);
        expect(isBefore(modelSelEl, abDetails)).toBe(true);
        expect(isBefore(abDetails, envDetails)).toBe(true);
        expect(isBefore(envDetails, sandboxDetails)).toBe(true);

        // Left rail puts Goal + Practice before collapsed "What to Observe" accordion
        const goalEl = parsedDoc.querySelector('#teach-panel .goal-section');
        const practiceEl = parsedDoc.querySelector('#teach-panel .practice-section');
        const observeDetails = parsedDoc.getElementById('observe-accordion');
        expect(observeDetails?.tagName).toBe('DETAILS');
        expect(observeDetails?.classList.contains('studio-accordion')).toBe(true);
        expect(observeDetails?.hasAttribute('open')).toBe(false);
        expect(observeDetails?.querySelector('#observe-list')).not.toBeNull();
        expect(isBefore(goalEl, practiceEl)).toBe(true);
        expect(isBefore(practiceEl, observeDetails)).toBe(true);

        // Streamlined onboarding card has 3 scannable cues and no verbose overview wall
        expect(parsedDoc.querySelectorAll('#onboarding .onboarding-cue')).toHaveLength(3);
        expect(parsedDoc.querySelector('#onboarding .overview-section')).toBeNull();
        expect(parsedDoc.querySelector('#onboarding #btn-start')).not.toBeNull();
        expect(parsedDoc.querySelector('#onboarding #btn-onboarding-shortcuts')).not.toBeNull();

        // Runtime: Sandbox accordion stays collapsed on Lessons 1-8 and auto-expands on Lesson 9
        const { ui } = createStudioUi({ embed: true, language: 'es' });
        await ui.loadLesson(0);

        const liveSandboxAccordion = document.getElementById('sandbox-accordion');
        const liveSandboxPrompt = document.getElementById('sandbox-lesson-prompt');
        const liveSandboxToolbar = document.getElementById('sandbox-toolbar');
        expect(liveSandboxAccordion.open).toBe(false);
        expect(liveSandboxPrompt.classList.contains('hidden')).toBe(false);
        expect(liveSandboxToolbar.classList.contains('hidden')).toBe(true);

        // Clicking #btn-open-sandbox jumps to Lesson 9 (Sandbox) and auto-expands accordion
        document.getElementById('btn-open-sandbox').click();
        await vi.waitFor(() => {
            expect(ui.currentPreset?.isSandbox).toBe(true);
        });
        expect(liveSandboxAccordion.open).toBe(true);
        expect(liveSandboxPrompt.classList.contains('hidden')).toBe(true);
        expect(liveSandboxToolbar.classList.contains('hidden')).toBe(false);

        // Switching back to Lesson 2 collapses Sandbox accordion again
        await ui.loadLesson(1);
        expect(ui.currentPreset?.isSandbox).toBeFalsy();
        expect(liveSandboxAccordion.open).toBe(false);
        expect(liveSandboxPrompt.classList.contains('hidden')).toBe(false);
        expect(liveSandboxToolbar.classList.contains('hidden')).toBe(true);
    });
});
