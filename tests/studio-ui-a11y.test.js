// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { UI } from '../src/ui.js';
import { setupOnboarding, isOnboardingOpen } from '../src/onboarding.js';
import { LessonNavigator } from '../src/ui/LessonNavigator.js';
import { LightControls } from '../src/ui/LightControls.js';
import { SandboxManager } from '../src/ui/SandboxManager.js';
import { appEvents } from '../src/utils/events.js';

const ROOT = resolve(import.meta.dirname, '..');
const indexHtml = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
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
        expect(content).toContain("style-src 'self' 'unsafe-inline'");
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

        expect(parsedDoc.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
            '%BASE_URL%og-image.png'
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

        expect(parsedDoc.getElementById('btn-apartment')?.getAttribute('href')).toBe(
            '%BASE_URL%apartment.html'
        );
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
        expect(styleCss).toMatch(/oklch\(\s*0\.78\s+0\.17\s+150\s*\)/);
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
    beforeEach(() => {
        localStorage.clear();
        mountStudioDom();
    });

    it('applies dialog semantics, focuses #btn-start on open, closes on Escape, and restores focus', () => {
        const helpBtn = document.getElementById('btn-help');
        const startBtn = document.getElementById('btn-start');
        const overlay = document.getElementById('onboarding');

        const controller = setupOnboarding(vi.fn(), { skipAutoStart: true });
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
        new LessonNavigator(['hsv', 'complementary', 'analogous'], onLessonLoad, () => 'es');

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

    beforeEach(() => {
        localStorage.clear();
        mountStudioDom();
        window.matchMedia = createMockMatchMedia({});
        replaceStateSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});
    });

    afterEach(() => {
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
        expect(aptHref).toContain('/chromalab/apartment.html?');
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
