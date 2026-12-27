// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';

import { buildApartment } from '../src/apartment/builder.js';
import { ApartmentLightingController, ZONE_IDS } from '../src/apartment/apartment-lighting.js';
import { ApartmentUI } from '../src/apartment/apartment-ui.js';
import {
    bindApartmentShortcuts,
    stepApartmentLightingFrame
} from '../src/apartment/apartment-main.js';
import { APARTMENT } from '../src/apartment/config.js';
import { buildRedirectTarget, runApartmentRedirect } from '../src/apartment/redirect-entry.js';
import { classifyContrastRatio, evaluateApartmentLabCheck } from '../src/apartment/lab-check.js';
import {
    SHEET_WIDTH,
    SHEET_HEIGHT,
    buildApartmentSheetMetadata,
    drawApartmentPracticeSheet,
    exportApartmentPracticeSheet,
    sanitizeLessonFilenameSegment
} from '../src/apartment/apartment-exporter.js';
import { applyCvdToImageData, simulateCvdRgb } from '../src/utils/cvd.js';
import { getPresetNames } from '../src/presets.js';

const ROOT_DIR = process.cwd();
const INDEX_HTML = readFileSync(resolve(ROOT_DIR, 'index.html'), 'utf8');
const STUDIO_HTML = readFileSync(resolve(ROOT_DIR, 'studio.html'), 'utf8');
const APARTMENT_REDIRECT_HTML = readFileSync(resolve(ROOT_DIR, 'apartment.html'), 'utf8');
const APARTMENT_UI_SRC = readFileSync(resolve(ROOT_DIR, 'src/apartment/apartment-ui.js'), 'utf8');

function mountApartmentDom() {
    document.documentElement.innerHTML = INDEX_HTML.replace(/^<!doctype html>\s*/i, '');
}

function mockMatchMedia() {
    window.matchMedia = vi.fn((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn()
    }));
}

function createMockWalkController() {
    return {
        position: { x: -4.55, z: 1.7 },
        eyeHeight: 1.62,
        yaw: 0,
        pitch: 0,
        teleportTo: vi.fn(() => true),
        setVirtualInput: vi.fn(),
        setPointerLook: vi.fn()
    };
}

function createMockRenderer() {
    return {
        toneMappingExposure: 1.15,
        shadowMap: { enabled: true, autoUpdate: false, needsUpdate: false }
    };
}

function createRealApartmentLighting() {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
    const renderer = createMockRenderer();
    const apt = buildApartment(scene);
    const lightingController = new ApartmentLightingController({
        scene,
        camera,
        renderer,
        zones: apt.zones
    });
    return { scene, camera, renderer, apt, lightingController };
}

describe('Part A — Default entrypoint promotion & strict-CSP apartment.html redirect', () => {
    it('promotes Apartamento 4A to index.html, moves Studio 3D to studio.html, and keeps apartment.html as a strict-CSP zero-inline redirect', () => {
        // index.html is Apartamento 4A with canonical -> %VITE_SITE_URL%%BASE_URL%
        expect(INDEX_HTML).toContain('id="apartment-canvas"');
        expect(INDEX_HTML).toContain('<link rel="canonical" href="%VITE_SITE_URL%%BASE_URL%" />');
        expect(INDEX_HTML).toContain('href="%BASE_URL%studio.html"');
        expect(INDEX_HTML).toContain('src="/src/apartment/apartment-main.js"');

        // studio.html is Studio 3D with canonical -> %VITE_SITE_URL%%BASE_URL%studio.html and switcher -> %BASE_URL%
        expect(STUDIO_HTML).toContain('id="scene-canvas"');
        expect(STUDIO_HTML).toContain(
            '<link rel="canonical" href="%VITE_SITE_URL%%BASE_URL%studio.html" />'
        );
        expect(STUDIO_HTML).toContain('href="%BASE_URL%"');

        // apartment.html is lightweight redirect with strict CSP and ZERO inline <script> or <style>
        const doc = new DOMParser().parseFromString(APARTMENT_REDIRECT_HTML, 'text/html');
        expect(doc.documentElement.dataset.aptRedirect).toBe('true');

        const csp = doc
            .querySelector('meta[http-equiv="Content-Security-Policy"]')
            ?.getAttribute('content');
        expect(csp).toContain("default-src 'self'");
        expect(csp).toContain("script-src 'self'");
        expect(csp).toContain("style-src 'self'");
        expect(csp).not.toContain("'unsafe-inline'");

        // Zero inline <style> or inline <script>
        expect(doc.querySelectorAll('style')).toHaveLength(0);
        const scripts = Array.from(doc.querySelectorAll('script'));
        expect(scripts).toHaveLength(1);
        expect(scripts[0].getAttribute('src')).toBe('/src/apartment/redirect-entry.js');
        expect(scripts[0].textContent.trim()).toBe('');

        // Meta refresh + canonical + accessible fallback link
        expect(doc.querySelector('meta[http-equiv="refresh"]')?.getAttribute('content')).toBe(
            '0; url=./'
        );
        expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
            '%VITE_SITE_URL%%BASE_URL%'
        );
        const fallbackLink = doc.querySelector('a[href="./"]');
        expect(fallbackLink).not.toBeNull();
        expect(fallbackLink?.textContent).toContain('Apartamento 4A');
    });

    it('buildRedirectTarget & runApartmentRedirect preserve query parameters and hash fragments', () => {
        expect(buildRedirectTarget({ search: '', hash: '' })).toBe('./');
        expect(
            buildRedirectTarget({ search: '?lang=en&lesson=temperature', hash: '#calibration' })
        ).toBe('./?lang=en&lesson=temperature#calibration');

        const replace = vi.fn();
        const result = runApartmentRedirect({
            search: '?embed=1&lang=es',
            hash: '#view',
            replace
        });
        expect(result).toBe('./?embed=1&lang=es#view');
        expect(replace).toHaveBeenCalledTimes(1);
        expect(replace).toHaveBeenCalledWith('./?embed=1&lang=es#view');
    });
});

describe('Part B — Live Photometric Meter, Lighting Isolation, Mono V/M shortcut & Live Lab Check', () => {
    let env;
    let ui;

    beforeEach(() => {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
        mountApartmentDom();
        localStorage.clear();
        window.history.replaceState({}, '', '/?lang=es');
        mockMatchMedia();
        env = createRealApartmentLighting();
    });

    afterEach(() => {
        ui?.destroy();
        ui = null;
        env?.lightingController?.dispose();
        env?.apt?.dispose();
        env = null;
        vi.restoreAllMocks();
    });

    it('wires #apt-photometric-meter live to getPhotometricTelemetry() across mood, exposure, rig, zone, and language changes', () => {
        let currentExposure = 1.15;
        ui = new ApartmentUI({
            lightingController: env.lightingController,
            walkController: createMockWalkController(),
            getExposure: () => currentExposure,
            onExposureChange: (v) => {
                currentExposure = v;
                env.renderer.toneMappingExposure = v;
            },
            initialLanguage: 'es'
        });

        // Initial HSV lesson telemetry populated
        const keyFillEl = document.getElementById('apt-meter-keyfill');
        const contrastEl = document.getElementById('apt-meter-contrast');
        const shareEl = document.getElementById('apt-meter-share');
        const barPract = document.getElementById('apt-meter-bar-practicals');
        const barRig = document.getElementById('apt-meter-bar-rig');
        const cctEl = document.getElementById('apt-meter-cct');
        const cctSubEl = document.getElementById('apt-meter-cct-sub');
        const expEl = document.getElementById('apt-meter-exposure');
        const lightsEl = document.getElementById('apt-meter-lights');

        expect(keyFillEl.textContent).toMatch(/^\d+\.\d:1 · [+-]\d+\.\d EV$/);
        expect(contrastEl.textContent.length).toBeGreaterThan(0);
        expect(shareEl.textContent).toMatch(/^\d+% \/ \d+%$/);
        expect(parseFloat(barPract.style.width) + parseFloat(barRig.style.width)).toBeCloseTo(
            100,
            0
        );
        expect(expEl.textContent).toBe('1.15 · 3/3');
        expect(lightsEl.textContent).toMatch(/^\d+ luces$/);

        // Apply warm_cool_split -> CCT range shows 2700–6500K & Δ 3800K
        ui.applyMoodPreset('warm_cool_split');
        // Settle transitions immediately via applyMoodPreset({durationMs: 0}) or update
        for (let i = 0; i < 40; i++) env.lightingController.update(1 / 60);
        ui.syncControlsFromLighting({ fromLightingMutation: false });
        expect(cctEl.textContent).toBe('2700–6500K');
        expect(cctSubEl.textContent).toBe('Δ 3800K');

        // Apply cozy_2700k -> CCT shows 2700K & Uniforme
        env.lightingController.applyMoodPreset('cozy_2700k', { durationMs: 0 });
        ui.syncControlsFromLighting({ fromLightingMutation: false });
        expect(cctEl.textContent).toBe('2700K');
        expect(cctSubEl.textContent).toBe('Uniforme');

        // Adjust exposure slider -> exposure readout updates immediately
        const expSlider = document.getElementById('apt-exposure');
        expSlider.value = '1.65';
        expSlider.dispatchEvent(new Event('input', { bubbles: true }));
        expect(currentExposure).toBe(1.65);
        expect(document.getElementById('apt-exposure-val').textContent).toBe('1.65');
        expect(expEl.textContent).toBe('1.65 · 3/3');

        // Switch language to EN -> contrast/cct/lights localize cleanly
        ui.applyLanguage('en');
        expect(cctSubEl.textContent).toBe('Uniform');
        expect(lightsEl.textContent).toMatch(/^\d+ lights$/);
    });

    it('implements 3-way Lighting Isolation (all | rig | practicals) with exact snapshot restore and non-clobbering manual edit exit', () => {
        ui = new ApartmentUI({
            lightingController: env.lightingController,
            walkController: createMockWalkController(),
            initialLanguage: 'es'
        });

        // Establish a custom baseline: rig ON, living ON, study ON, kitchen OFF
        env.lightingController.setZoneEnabled('kitchen', false, { durationMs: 0 });
        ui.syncControlsFromLighting({ fromLightingMutation: false });
        expect(env.lightingController.getState().zones.kitchen.enabled).toBe(false);

        const allBtn = document.querySelector('#apt-isolation-group [data-isolation="all"]');
        const rigBtn = document.querySelector('#apt-isolation-group [data-isolation="rig"]');
        const practBtn = document.querySelector(
            '#apt-isolation-group [data-isolation="practicals"]'
        );
        const announcer = document.getElementById('apt-sr-announcer');

        // 1) Switch to Solo Rig -> mutes all practical zones, keeps rig ON
        rigBtn.click();
        expect(ui.isolationMode).toBe('rig');
        expect(rigBtn.getAttribute('aria-pressed')).toBe('true');
        expect(allBtn.getAttribute('aria-pressed')).toBe('false');
        expect(announcer.textContent).toContain('Solo Rig');

        let st = env.lightingController.getState();
        expect(st.rigEnabled).toBe(true);
        expect(st.zones.living.enabled).toBe(false);
        expect(st.zones.study.enabled).toBe(false);
        expect(st.zones.kitchen.enabled).toBe(false);
        expect(document.getElementById('apt-meter-share').textContent).toBe('0% / 100%');

        // 2) Switch directly Rig -> Practicals -> restores snapshotted practicals (living/study ON, kitchen OFF) & mutes rig
        practBtn.click();
        expect(ui.isolationMode).toBe('practicals');
        expect(practBtn.getAttribute('aria-pressed')).toBe('true');
        st = env.lightingController.getState();
        expect(st.rigEnabled).toBe(false);
        expect(st.zones.living.enabled).toBe(true);
        expect(st.zones.study.enabled).toBe(true);
        expect(st.zones.kitchen.enabled).toBe(false);
        expect(document.getElementById('apt-meter-share').textContent).toBe('100% / 0%');

        // 3) Switch back to Full ('all') -> restores rig ON and preserves exact practical states
        allBtn.click();
        expect(ui.isolationMode).toBe('all');
        expect(allBtn.getAttribute('aria-pressed')).toBe('true');
        st = env.lightingController.getState();
        expect(st.rigEnabled).toBe(true);
        expect(st.zones.living.enabled).toBe(true);
        expect(st.zones.study.enabled).toBe(true);
        expect(st.zones.kitchen.enabled).toBe(false);

        // 4) Manual edit of a muted zone while in 'rig' returns mode to 'all' WITHOUT clobbering the user's edit
        rigBtn.click();
        expect(ui.isolationMode).toBe('rig');
        const studyToggle = document.querySelector(
            '.apt-zone-card[data-zone-id="study"] .apt-switch'
        );
        studyToggle.checked = true;
        studyToggle.dispatchEvent(new Event('change', { bubbles: true }));
        expect(ui.isolationMode).toBe('all');
        expect(allBtn.getAttribute('aria-pressed')).toBe('true');
        st = env.lightingController.getState();
        expect(st.zones.study.enabled).toBe(true);
        expect(st.zones.living.enabled).toBe(false);

        // 5) Manual enable of muted rig while in 'practicals' returns mode to 'all' WITHOUT clobbering
        practBtn.click();
        expect(ui.isolationMode).toBe('practicals');
        const rigToggle = document.getElementById('apt-rig-toggle');
        rigToggle.checked = true;
        rigToggle.dispatchEvent(new Event('change', { bubbles: true }));
        expect(ui.isolationMode).toBe('all');
        expect(env.lightingController.getState().rigEnabled).toBe(true);
    });

    it('supports KeyV and KeyM shortcuts to toggle Normal <-> Mono with 0% idle GPU & editable input guard', () => {
        const requestRender = vi.fn();
        ui = new ApartmentUI({
            lightingController: env.lightingController,
            walkController: createMockWalkController(),
            requestRender,
            initialLanguage: 'es'
        });

        const shortcuts = bindApartmentShortcuts({
            doc: document,
            ui,
            isPointerLocked: () => false,
            raycastWallSwitch: () => null,
            toggleWallSwitchZone: vi.fn()
        });

        const canvas = document.getElementById('apartment-canvas');
        const hud = document.getElementById('apt-hud');
        requestRender.mockClear();

        // Press V -> enters monochrome ONLY on canvas (HUD unfiltered, 0 render wake)
        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV', bubbles: true }));
        expect(ui.cvdMode).toBe('monochrome');
        expect(canvas.style.filter).toMatch(/cvd-monochrome/);
        expect(canvas.dataset.cvd).toBe('monochrome');
        expect(hud.style.filter).toBe('');
        expect(requestRender).not.toHaveBeenCalled();

        // Press V again -> returns to normal
        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV', bubbles: true }));
        expect(ui.cvdMode).toBe('normal');
        expect(canvas.style.filter).toBe('');
        expect(canvas.dataset.cvd).toBe('normal');

        // Press M still works identically
        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true }));
        expect(ui.cvdMode).toBe('monochrome');

        // Guarded when focus is in an input or modifier is pressed
        const input = document.createElement('input');
        document.body.appendChild(input);
        input.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV', bubbles: true }));
        expect(ui.cvdMode).toBe('monochrome');
        document.dispatchEvent(
            new KeyboardEvent('keydown', { code: 'KeyV', metaKey: true, bubbles: true })
        );
        expect(ui.cvdMode).toBe('monochrome');
        input.remove();

        shortcuts.dispose();
    });

    it('evaluates deterministic physical Live Lab Check across all 9 lessons in ES & EN and updates #apt-lab-check live', () => {
        const allLessons = getPresetNames();
        expect(allLessons).toHaveLength(9);

        // Verify pure evaluator returns valid non-empty localized diagnostics for every lesson
        for (const lessonId of allLessons) {
            env.lightingController.setLesson(lessonId, { durationMs: 0 });
            const state = env.lightingController.getState();
            const telemetry = env.lightingController.getPhotometricTelemetry();

            for (const lang of ['es', 'en']) {
                const res = evaluateApartmentLabCheck({
                    lessonId,
                    state,
                    telemetry,
                    cvdMode: 'normal',
                    isolationMode: 'all',
                    lang
                });
                expect(['achieved', 'tuning', 'dark']).toContain(res.status);
                expect(res.badge.length).toBeGreaterThan(2);
                expect(res.reading.length).toBeGreaterThan(10);
                expect(res.tweak.length).toBeGreaterThan(10);
            }
        }

        // Verify dark room detection
        const darkRes = evaluateApartmentLabCheck({
            lessonId: 'temperature',
            state: { rigEnabled: false, zones: {} },
            telemetry: { totalLux: 0, activeLightCount: 0, keyToFillRatio: null },
            lang: 'en'
        });
        expect(darkRes.status).toBe('dark');
        expect(darkRes.badge).toBe('Unlit');

        // Verify temperature lesson transitions from tuning -> achieved on warm_cool_split
        env.lightingController.setLesson('temperature', { durationMs: 0 });
        env.lightingController.applyMoodPreset('cozy_2700k', { durationMs: 0 });
        const tempUniform = evaluateApartmentLabCheck({
            lessonId: 'temperature',
            state: env.lightingController.getState(),
            telemetry: env.lightingController.getPhotometricTelemetry(),
            lang: 'en'
        });
        expect(tempUniform.status).toBe('tuning');

        env.lightingController.applyMoodPreset('warm_cool_split', { durationMs: 0 });
        const tempSplit = evaluateApartmentLabCheck({
            lessonId: 'temperature',
            state: env.lightingController.getState(),
            telemetry: env.lightingController.getPhotometricTelemetry(),
            lang: 'en'
        });
        expect(tempSplit.status).toBe('achieved');
        expect(tempSplit.reading).toContain('3800K');

        // Verify perceptual lesson transitions from tuning -> achieved when Mono/CVD vision is activated
        env.lightingController.setLesson('perceptual', { durationMs: 0 });
        ui = new ApartmentUI({
            lightingController: env.lightingController,
            walkController: createMockWalkController(),
            initialLanguage: 'es',
            initialLessonId: 'perceptual'
        });
        const labCheckEl = document.getElementById('apt-lab-check');
        expect(labCheckEl).not.toBeNull();
        expect(labCheckEl.dataset.status).toBe('tuning');

        ui.setCvdMode('monochrome');
        expect(labCheckEl.dataset.status).toBe('achieved');
        expect(document.getElementById('apt-lab-check-badge').textContent).toBe('Verificado');

        // Verify contrast classification tiers
        expect(classifyContrastRatio(null, 0)).toBe('dark');
        expect(classifyContrastRatio(null, 1)).toBe('single');
        expect(classifyContrastRatio(1.4, 2)).toBe('soft');
        expect(classifyContrastRatio(3.0, 2)).toBe('balanced');
        expect(classifyContrastRatio(5.5, 2)).toBe('dramatic');
        expect(classifyContrastRatio(9.0, 2)).toBe('high');
    });

    it('refreshes #apt-photometric-meter and #apt-lab-check through smooth (durationMs > 0) transitions until settled dark/0-lights without manual sync', () => {
        const invalidateShadows = vi.fn();
        ui = new ApartmentUI({
            lightingController: env.lightingController,
            walkController: createMockWalkController(),
            initialLanguage: 'es'
        });

        const stepToSettled = () => {
            for (let i = 0; i < 60; i++) {
                const stillGoing = stepApartmentLightingFrame({
                    lightingController: env.lightingController,
                    dt: 1 / 60,
                    invalidateShadows,
                    ui
                });
                if (!stillGoing) break;
            }
        };

        const lightsEl = document.getElementById('apt-meter-lights');
        const shareEl = document.getElementById('apt-meter-share');
        const keyFillEl = document.getElementById('apt-meter-keyfill');
        const contrastEl = document.getElementById('apt-meter-contrast');
        const expEl = document.getElementById('apt-meter-exposure');
        const labCheckEl = document.getElementById('apt-lab-check');
        const labBadgeEl = document.getElementById('apt-lab-check-badge');

        const initialLights = Number.parseInt(lightsEl.textContent, 10);
        expect(initialLights).toBeGreaterThan(10);

        // 1) Toggle Living Room OFF via UI switch (default smooth 350ms fade) -> settled meter drops active lights
        const livingToggle = document.querySelector(
            '.apt-zone-card[data-zone-id="living"] .apt-switch'
        );
        livingToggle.checked = false;
        livingToggle.dispatchEvent(new Event('change', { bubbles: true }));
        expect(env.lightingController.isTransitioning).toBe(true);
        stepToSettled();
        expect(env.lightingController.isTransitioning).toBe(false);
        expect(expEl.textContent).toBe('1.15 · 2/3');
        expect(Number.parseInt(lightsEl.textContent, 10)).toBeLessThan(initialLights);

        // 2) Turn Study, Kitchen, and Studio Rig OFF with smooth transitions -> settles cleanly to 0 luces & Sin luz (dark)
        for (const zoneId of ['study', 'kitchen']) {
            const sw = document.querySelector(
                `.apt-zone-card[data-zone-id="${zoneId}"] .apt-switch`
            );
            sw.checked = false;
            sw.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const rigToggle = document.getElementById('apt-rig-toggle');
        rigToggle.checked = false;
        rigToggle.dispatchEvent(new Event('change', { bubbles: true }));
        stepToSettled();

        expect(expEl.textContent).toBe('1.15 · 0/3');
        expect(lightsEl.textContent).toBe('0 luces');
        expect(shareEl.textContent).toBe('0% / 0%');
        expect(keyFillEl.textContent).toBe('—');
        expect(contrastEl.textContent).toBe('Sin luz');
        expect(labCheckEl.dataset.status).toBe('dark');
        expect(labBadgeEl.textContent).toBe('Sin luz');

        // 3) Enter Solo Rig then manually turn Living Room ON (smooth 350ms fade) -> exits isolation & updates share/lights once settled
        document.querySelector('#apt-isolation-group [data-isolation="rig"]').click();
        expect(ui.isolationMode).toBe('rig');
        expect(shareEl.textContent).toBe('0% / 100%');

        livingToggle.checked = true;
        livingToggle.dispatchEvent(new Event('change', { bubbles: true }));
        expect(ui.isolationMode).toBe('all');
        stepToSettled();
        expect(shareEl.textContent).not.toBe('0% / 100%');
        expect(Number.parseInt(lightsEl.textContent, 10)).toBeGreaterThan(3);
    });

    it('seals wall lintels above all 4 doors in wall-perimeter from y=2.19m to ceiling y=2.70m with zero open sky gaps', () => {
        const perimeterMesh = env.apt.group.getObjectByName('wall-perimeter');
        expect(perimeterMesh).toBeInstanceOf(THREE.InstancedMesh);

        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        const mat4 = new THREE.Matrix4();

        const boxes = [];
        for (let i = 0; i < perimeterMesh.count; i++) {
            perimeterMesh.getMatrixAt(i, mat4);
            mat4.decompose(pos, quat, scale);
            boxes.push({
                minX: pos.x - scale.x / 2,
                maxX: pos.x + scale.x / 2,
                minY: pos.y - scale.y / 2,
                maxY: pos.y + scale.y / 2,
                minZ: pos.z - scale.z / 2,
                maxZ: pos.z + scale.z / 2
            });
        }

        const B = APARTMENT.bounds;
        const t = B.wallThickness;
        for (const [id, door] of Object.entries(APARTMENT.doors)) {
            const center = (door.from + door.to) / 2;
            const expectedMinY = door.height + 0.09;
            const match = boxes.find((b) => {
                const yOk =
                    Math.abs(b.minY - expectedMinY) < 1e-4 && Math.abs(b.maxY - B.height) < 1e-4;
                if (!yOk) return false;
                if (door.wall === 'west') {
                    return (
                        Math.abs(b.minX - B.minX) < 1e-4 &&
                        Math.abs(b.maxX - (B.minX + t)) < 1e-4 &&
                        b.minZ <= door.from + 1e-4 &&
                        b.maxZ >= door.to - 1e-4
                    );
                }
                if (door.wall === 'north') {
                    return (
                        Math.abs(b.minZ - B.minZ) < 1e-4 &&
                        Math.abs(b.maxZ - (B.minZ + t)) < 1e-4 &&
                        b.minX <= door.from + 1e-4 &&
                        b.maxX >= door.to - 1e-4 &&
                        center >= b.minX &&
                        center <= b.maxX
                    );
                }
                if (door.wall === 'south') {
                    return (
                        Math.abs(b.minZ - (B.maxZ - t)) < 1e-4 &&
                        Math.abs(b.maxZ - B.maxZ) < 1e-4 &&
                        b.minX <= door.from + 1e-4 &&
                        b.maxX >= door.to - 1e-4
                    );
                }
                return false;
            });
            expect(match, `Missing wall lintel above door "${id}" (${door.wall})`).toBeDefined();
        }
    });
});

describe('Part B.4 — Lazy Photometric Practice Sheet PNG Exporter & zero-alloc CVD LUT', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('apartment-ui.js dynamically imports apartment-exporter.js (zero static import)', () => {
        expect(APARTMENT_UI_SRC).not.toMatch(
            /import\s+.*from\s+['"]\.\/apartment-exporter\.js['"]/
        );
        expect(APARTMENT_UI_SRC).toMatch(/import\(\s*['"]\.\/apartment-exporter\.js['"]\s*\)/);
    });

    it('applyCvdToImageData matches simulateCvdRgb within <= 1 LSB across all CVD & Mono modes', () => {
        const samples = [
            [255, 64, 32],
            [40, 180, 90],
            [30, 110, 240],
            [230, 210, 160]
        ];
        for (const mode of ['protanopia', 'deuteranopia', 'tritanopia', 'monochrome']) {
            const buf = new Uint8ClampedArray(samples.length * 4);
            samples.forEach(([r, g, b], idx) => {
                buf[idx * 4] = r;
                buf[idx * 4 + 1] = g;
                buf[idx * 4 + 2] = b;
                buf[idx * 4 + 3] = 255;
            });
            expect(applyCvdToImageData({ data: buf }, mode)).toBe(true);
            samples.forEach(([r, g, b], idx) => {
                const ref = simulateCvdRgb(r, g, b, mode);
                expect(Math.abs(buf[idx * 4] - ref.r)).toBeLessThanOrEqual(1);
                expect(Math.abs(buf[idx * 4 + 1] - ref.g)).toBeLessThanOrEqual(1);
                expect(Math.abs(buf[idx * 4 + 2] - ref.b)).toBeLessThanOrEqual(1);
                expect(buf[idx * 4 + 3]).toBe(255);
            });
        }
        expect(applyCvdToImageData({ data: new Uint8ClampedArray(4) }, 'normal')).toBe(false);
    });

    it('renders 1280x860 Photometric Practice Sheet PNG with CVD LUT, telemetry, rig state & zone table, and sanitized filename', async () => {
        expect(sanitizeLessonFilenameSegment('../../evil?bad', 'hsv')).toBe('evil-bad');
        expect(sanitizeLessonFilenameSegment('temperature', 'hsv')).toBe('temperature');

        const drawOps = { fillText: [], fillRect: 0, drawImage: 0, getImageData: 0 };
        const fakePixelData = new Uint8ClampedArray(4 * 4 * 4).fill(200);
        const makeMockCtx = () => ({
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            font: '',
            textAlign: 'left',
            save: vi.fn(),
            restore: vi.fn(),
            clip: vi.fn(),
            beginPath: vi.fn(),
            moveTo: vi.fn(),
            arcTo: vi.fn(),
            closePath: vi.fn(),
            fill: vi.fn(),
            stroke: vi.fn(),
            fillRect: vi.fn(() => {
                drawOps.fillRect++;
            }),
            fillText: vi.fn((text) => {
                drawOps.fillText.push(String(text));
            }),
            drawImage: vi.fn(() => {
                drawOps.drawImage++;
            }),
            measureText: vi.fn((t) => ({ width: String(t).length * 7 })),
            getImageData: vi.fn(() => {
                drawOps.getImageData++;
                return { data: fakePixelData };
            }),
            putImageData: vi.fn()
        });

        let downloadedFile = null;
        let createdSheetDims = null;
        const origCreateElement = document.createElement.bind(document);
        vi.spyOn(document, 'createElement').mockImplementation((tag) => {
            const el = origCreateElement(tag);
            if (tag === 'canvas') {
                el.getContext = () => makeMockCtx();
                el.toDataURL = () => {
                    createdSheetDims = { w: el.width, h: el.height };
                    return 'data:image/png;base64,MOCKPNG';
                };
            }
            if (tag === 'a') {
                el.click = () => {
                    downloadedFile = el.download;
                };
            }
            return el;
        });

        const sourceCanvas = { width: 1280, height: 720 };
        const renderSync = vi.fn();

        const state = {
            lessonId: 'temperature',
            rigEnabled: true,
            rigIntensity: 1.35,
            syncZonesWithLesson: false,
            zones: {
                living: { enabled: true, intensity: 1.25, color: '#ffa757', kelvin: 2700 },
                study: { enabled: true, intensity: 0.95, color: '#ffcea6', kelvin: 4000 },
                kitchen: { enabled: false, intensity: 1.25, color: '#fffefa', kelvin: 6500 }
            }
        };
        const telemetry = {
            lessonId: 'temperature',
            rigEnabled: true,
            rigIntensity: 1.35,
            exposure: 1.15,
            keyToFillRatio: 4.3,
            contrastStopsEv: 2.1,
            practicalSharePct: 53,
            rigSharePct: 47,
            cctRange: { min: 2700, max: 6500, deltaK: 3800, activeKelvins: [2700, 6500] },
            activeLightCount: 9,
            enabledZoneCount: 2,
            zones: {
                living: { lux: 1.2 },
                study: { lux: 0.8 },
                kitchen: { lux: 0 }
            }
        };

        const out = await exportApartmentPracticeSheet({
            canvas: sourceCanvas,
            renderSync,
            state,
            telemetry,
            lang: 'es',
            moodId: 'warm_cool_split',
            viewpointId: 'calibration',
            cvdMode: 'monochrome',
            isolationMode: 'all',
            timestamp: new Date('2026-12-26T21:00:00Z'),
            triggerDownload: true
        });

        expect(renderSync).toHaveBeenCalledTimes(1);
        expect(createdSheetDims).toEqual({ w: SHEET_WIDTH, h: SHEET_HEIGHT });
        expect(SHEET_WIDTH).toBe(1280);
        expect(SHEET_HEIGHT).toBe(860);
        expect(out.filename).toBe('chromalab-4a-temperature.png');
        expect(downloadedFile).toBe('chromalab-4a-temperature.png');
        expect(out.dataUrl).toBe('data:image/png;base64,MOCKPNG');
        expect(drawOps.getImageData).toBe(1);
        expect(drawOps.fillText.some((t) => t.includes('Apartamento 4A'))).toBe(true);
        expect(drawOps.fillText.some((t) => t.includes('4.3:1'))).toBe(true);
        expect(drawOps.fillText.some((t) => t.includes('53% / 47%'))).toBe(true);
        expect(drawOps.fillText.some((t) => t.includes('2700K'))).toBe(true);

        // Also verifies buildApartmentSheetMetadata & drawApartmentPracticeSheet handle up to 5 zones cleanly
        const fiveZoneMeta = buildApartmentSheetMetadata({
            state: {
                ...state,
                zones: {
                    ...state.zones,
                    hall: { enabled: true, intensity: 0.8, color: '#ffa757', kelvin: 2700 },
                    entry: { enabled: false, intensity: 0.5, color: '#fffefa', kelvin: 6500 }
                }
            },
            telemetry,
            lang: 'en'
        });
        expect(fiveZoneMeta.zoneRows).toHaveLength(5);
        expect(() =>
            drawApartmentPracticeSheet(makeMockCtx(), {
                metadata: fiveZoneMeta,
                renderSnapshot: null
            })
        ).not.toThrow();
    });

    it('wires #apt-export-png-btn in ApartmentUI with localized success feedback', async () => {
        mountApartmentDom();
        mockMatchMedia();
        const env = createRealApartmentLighting();

        const origCreateElement = document.createElement.bind(document);
        vi.spyOn(document, 'createElement').mockImplementation((tag) => {
            const el = origCreateElement(tag);
            if (tag === 'canvas') {
                el.getContext = () => ({
                    save: vi.fn(),
                    restore: vi.fn(),
                    clip: vi.fn(),
                    beginPath: vi.fn(),
                    moveTo: vi.fn(),
                    arcTo: vi.fn(),
                    closePath: vi.fn(),
                    fill: vi.fn(),
                    stroke: vi.fn(),
                    fillRect: vi.fn(),
                    fillText: vi.fn(),
                    drawImage: vi.fn(),
                    measureText: () => ({ width: 50 }),
                    getImageData: () => ({ data: new Uint8ClampedArray(16) }),
                    putImageData: vi.fn()
                });
                el.toDataURL = () => 'data:image/png;base64,OK';
            }
            if (tag === 'a') {
                el.click = vi.fn();
            }
            return el;
        });

        const renderSync = vi.fn();
        const ui = new ApartmentUI({
            lightingController: env.lightingController,
            walkController: createMockWalkController(),
            renderSync,
            initialLanguage: 'en'
        });

        const result = await ui.exportPracticeSheetPng();
        expect(result).not.toBeNull();
        expect(result.filename).toBe('chromalab-4a-hsv.png');
        expect(renderSync).toHaveBeenCalledTimes(1);
        const feedback = document.getElementById('apt-unity-feedback');
        expect(feedback.hidden).toBe(false);
        expect(feedback.dataset.tone).toBe('success');
        expect(feedback.textContent).toContain('PNG');

        ui.destroy();
        env.lightingController.dispose();
        env.apt.dispose();
    });

    it('wires 1-click #apt-mono-quick-btn and #apt-vision-badge across Mono, CVD, A/B compare, and ES/EN with 0% idle GPU wake', () => {
        mountApartmentDom();
        mockMatchMedia();
        const env = createRealApartmentLighting();
        const requestRender = vi.fn();
        const ui = new ApartmentUI({
            lightingController: env.lightingController,
            walkController: createMockWalkController(),
            requestRender,
            initialLanguage: 'es'
        });

        const monoQuickBtn = document.getElementById('apt-mono-quick-btn');
        const visionBadge = document.getElementById('apt-vision-badge');
        const canvas = document.getElementById('apartment-canvas');

        expect(monoQuickBtn).not.toBeNull();
        expect(monoQuickBtn.getAttribute('aria-pressed')).toBe('false');
        expect(visionBadge.hidden).toBe(true);

        // 1-click Mono quick toggle activates monochrome without waking WebGL render
        requestRender.mockClear();
        monoQuickBtn.click();
        expect(ui.cvdMode).toBe('monochrome');
        expect(monoQuickBtn.getAttribute('aria-pressed')).toBe('true');
        expect(canvas.style.filter).toMatch(/cvd-monochrome/);
        expect(visionBadge.hidden).toBe(false);
        expect(visionBadge.textContent).toBe('Mono');
        expect(requestRender).not.toHaveBeenCalled();

        // Storing & viewing Snapshot A appends localized Ref A indicator to collapsed Vision accordion badge
        ui.storeSnapshotA();
        ui.toggleCompareAB();
        expect(visionBadge.hidden).toBe(false);
        expect(visionBadge.textContent).toBe('Mono · Ref A');

        // Switching to EN preserves badge state & localizes
        ui.applyLanguage('en');
        expect(visionBadge.hidden).toBe(false);
        expect(visionBadge.textContent).toBe('Mono · Ref A');

        // Clicking Mono quick toggle again restores normal & keeps Ref A badge
        monoQuickBtn.click();
        expect(ui.cvdMode).toBe('normal');
        expect(monoQuickBtn.getAttribute('aria-pressed')).toBe('false');
        expect(visionBadge.textContent).toBe('Ref A');

        // Exiting compare A hides badge cleanly
        ui.toggleCompareAB();
        expect(visionBadge.hidden).toBe(true);

        ui.destroy();
        env.lightingController.dispose();
        env.apt.dispose();
    });
});
