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

    it('defines strict CSP with wasm-unsafe-eval only (no bare unsafe-eval or unsafe-inline) in script-src and no-referrer policy', () => {
        const csp = parsedDoc.querySelector('meta[http-equiv="Content-Security-Policy"]');
        expect(csp).not.toBeNull();
        const content = csp.getAttribute('content') || '';
        expect(content).toContain("default-src 'self'");
        expect(content).toContain("script-src 'self' 'wasm-unsafe-eval'");
        expect(content).toContain("object-src 'none'");
        expect(content).toContain("base-uri 'self'");
        expect(content).toContain("form-action 'self'");
        expect(content).toContain('https://generativelanguage.googleapis.com');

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

    it('removes duplicate hardcoded manifest link and preloads head.glb', () => {
        expect(parsedDoc.querySelector('link[rel="manifest"]')).toBeNull();

        const preload = parsedDoc.querySelector('link[rel="preload"][href="./models/head.glb"]');
        expect(preload).not.toBeNull();
        expect(preload.getAttribute('as')).toBe('fetch');
        expect(preload.hasAttribute('crossorigin')).toBe(true);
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
        expect(diagram?.getAttribute('role')).toBe('img');
        expect((diagram?.getAttribute('aria-label') || '').trim().length).toBeGreaterThan(0);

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
    });

    it('opens #controls-panel mobile drawer when selecting a light from mobile #teach-panel', () => {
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

        lc.selectLight(preset.lights[0], { openMobileDrawer: true });

        expect(controlsPanel.classList.contains('mobile-open')).toBe(true);
        expect(teachPanel.classList.contains('mobile-open')).toBe(false);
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

        selectBtn.click();
        expect(onSelect).toHaveBeenCalledWith(preset.lights[0]);

        deleteBtn.click();
        expect(lightingSystem.removeLight).toHaveBeenCalledWith('key-1');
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

    it('syncs language to aiTutor, #btn-apartment href, history.replaceState, and lesson dots', () => {
        const { ui } = createStudioUi({ embed: true, language: 'es' });
        ui.aiTutor.setLanguage = vi.fn();

        ui.setLanguage('en');

        expect(ui.aiTutor.setLanguage).toHaveBeenCalledWith('en');
        expect(document.getElementById('btn-apartment').getAttribute('href')).toBe(
            'apartment.html?lang=en'
        );
        expect(replaceStateSpy).toHaveBeenCalled();
        const replacedUrl = replaceStateSpy.mock.calls.at(-1)[2];
        expect(replacedUrl).toContain('lang=en');
        expect(document.querySelector('.lesson-dot').getAttribute('aria-label')).toMatch(
            /^Lesson 1:/
        );
    });

    it('updates #exposure-val and #bg-custom-hex live', () => {
        createStudioUi({ embed: true });

        const exposure = document.getElementById('exposure');
        exposure.value = '1.85';
        exposure.dispatchEvent(new Event('input', { bubbles: true }));
        expect(document.getElementById('exposure-val').textContent).toBe('1.85');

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

    it('catches takeScreenshot errors safely during export form submit', async () => {
        const { ui } = createStudioUi({ embed: true });
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        ui.practiceExporter.generateSheet = vi.fn().mockRejectedValue(new Error('Canvas tainted'));

        const form = document.getElementById('export-form');
        const dialog = document.getElementById('export-modal');
        dialog.setAttribute('open', '');

        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 10));

        expect(ui.practiceExporter.generateSheet).toHaveBeenCalled();
        expect(dialog.hasAttribute('open')).toBe(false);
        errSpy.mockRestore();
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
        expect(
            document
                .querySelector(`#model-selector .model-card[data-model-id="${initialModelId}"]`)
                ?.classList.contains('active')
        ).toBe(true);
        const toast = document.getElementById('studio-toast');
        expect(toast).not.toBeNull();
        expect(toast.textContent.trim().length).toBeGreaterThan(0);
    });
});
