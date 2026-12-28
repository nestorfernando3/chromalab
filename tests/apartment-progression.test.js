// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';

import { buildApartment } from '../src/apartment/builder.js';
import { ApartmentLightingController, ZONE_IDS } from '../src/apartment/apartment-lighting.js';
import { ApartmentUI } from '../src/apartment/apartment-ui.js';
import { getApartmentCopy } from '../src/apartment/apartment-i18n.js';
import { stepApartmentLightingFrame } from '../src/apartment/apartment-main.js';
import {
    PROGRESSION_STAGE_COUNT,
    PROGRESSION_STAGES,
    PROGRESSION_STORAGE_KEY,
    createDefaultProgressionState,
    evaluateStageTasks,
    getStageCopy,
    getStageUnlockTier,
    isBeginnerCardVisible,
    isTierVisible,
    loadProgressionProgress,
    resetProgressionProgress,
    resolveInitialProgressionMode,
    saveProgressionProgress
} from '../src/apartment/progression.js';

const ROOT_DIR = process.cwd();
const INDEX_HTML = readFileSync(resolve(ROOT_DIR, 'index.html'), 'utf8');

function mountApartmentDom() {
    document.documentElement.innerHTML = INDEX_HTML.replace(/^<!doctype html>\s*/i, '');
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

function createRealApartmentLighting() {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 140);
    const renderer = {
        toneMappingExposure: 1.15,
        shadowMap: { enabled: true, autoUpdate: false, needsUpdate: false }
    };
    const apt = buildApartment(scene);
    const lightingController = new ApartmentLightingController({
        scene,
        camera,
        renderer,
        zones: apt.zones
    });
    return { scene, camera, renderer, apt, lightingController };
}

function settleLighting(lightingController, ui) {
    for (let i = 0; i < 60; i++) {
        const active = stepApartmentLightingFrame({
            lightingController,
            dt: 1 / 60,
            invalidateShadows: () => {},
            ui
        });
        if (!active) break;
    }
}

function setRangeValue(inputEl, value) {
    inputEl.value = String(value);
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
}

function setCheckboxValue(checkboxEl, checked) {
    checkboxEl.checked = Boolean(checked);
    checkboxEl.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('progression.js — stage definitions, bilingual copy, persistence & evaluators', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('defines 5 progression stages with 100% ES/EN symmetry and explicit control/value explanations', () => {
        expect(PROGRESSION_STAGE_COUNT).toBe(5);
        expect(PROGRESSION_STAGES).toHaveLength(5);

        const expectedValueTokensByStage = {
            1: ['1800K', '10000K', '2700K', '4000K', '6500K'],
            2: ['0%', '200%', '100%', '5'],
            3: ['0%', '200%', '1800K', '10000K', '3800K'],
            4: ['9', '0%', '300%'],
            5: ['Key:Fill', '0.50', '2.00', '1280']
        };

        PROGRESSION_STAGES.forEach((stageDef, idx) => {
            const stageNum = idx + 1;
            expect(stageDef.stage).toBe(stageNum);
            expect(stageDef.unlockTier).toBe(stageNum);
            expect(stageDef.unlockGuides.length).toBeGreaterThanOrEqual(2);
            expect(stageDef.tasks.length).toBeGreaterThanOrEqual(2);

            const copyEs = getStageCopy(stageNum, 'es');
            const copyEn = getStageCopy(stageNum, 'en');
            expect(copyEs.category).toBeTruthy();
            expect(copyEn.category).toBeTruthy();
            expect(copyEs.title).toBeTruthy();
            expect(copyEn.title).toBeTruthy();
            expect(copyEs.summary).toBeTruthy();
            expect(copyEn.summary).toBeTruthy();
            expect(copyEs.unlockGuides).toHaveLength(copyEn.unlockGuides.length);
            expect(copyEs.tasks.map((t) => t.id)).toEqual(copyEn.tasks.map((t) => t.id));

            const combinedValuesEs = copyEs.unlockGuides.map((g) => g.values).join(' ');
            const combinedValuesEn = copyEn.unlockGuides.map((g) => g.values).join(' ');
            for (const guide of copyEs.unlockGuides) {
                expect(guide.control.trim().length).toBeGreaterThan(2);
                expect(guide.description.trim().length).toBeGreaterThan(10);
                expect(guide.values.trim().length).toBeGreaterThan(5);
            }
            for (const guide of copyEn.unlockGuides) {
                expect(guide.control.trim().length).toBeGreaterThan(2);
                expect(guide.description.trim().length).toBeGreaterThan(10);
                expect(guide.values.trim().length).toBeGreaterThan(5);
            }

            for (const token of expectedValueTokensByStage[stageNum]) {
                expect(combinedValuesEs).toContain(token);
                expect(combinedValuesEn).toContain(token);
            }

            for (const task of [...copyEs.tasks, ...copyEn.tasks]) {
                expect(task.label).not.toMatch(/<=|>=/);
                expect(task.hint).not.toMatch(/<=|>=/);
            }
        });

        expect(
            getStageCopy(1, 'es')
                .unlockGuides.map((g) => g.description)
                .join(' ')
        ).not.toMatch(/cuerpo negro/i);
        expect(
            getStageCopy(1, 'en')
                .unlockGuides.map((g) => g.description)
                .join(' ')
        ).not.toMatch(/blackbody/i);

        const copyEs = getApartmentCopy('es');
        const copyEn = getApartmentCopy('en');
        expect(Object.keys(copyEs.progression).sort()).toEqual(
            Object.keys(copyEn.progression).sort()
        );
        expect(copyEs.panels.guidedTitle).toBeTruthy();
        expect(copyEn.panels.guidedTitle).toBeTruthy();
        expect(copyEs.controls.beginnerCardTitle).toBeTruthy();
        expect(copyEn.controls.beginnerCardTitle).toBeTruthy();
    });

    it('resolves initial progression mode with deterministic precedence', () => {
        expect(resolveInitialProgressionMode({ search: '' })).toBe('guided');
        expect(resolveInitialProgressionMode({ search: '?mode=full' })).toBe('full');
        expect(resolveInitialProgressionMode({ search: '?lesson=triadic' })).toBe('full');
        expect(
            resolveInitialProgressionMode({
                search: '?mode=guided&lesson=triadic',
                savedProgress: { mode: 'full' }
            })
        ).toBe('guided');
        expect(
            resolveInitialProgressionMode({
                initialMode: 'guided',
                search: '?mode=full&lesson=triadic',
                initialLessonId: 'triadic',
                savedProgress: { mode: 'full' }
            })
        ).toBe('guided');
        expect(
            resolveInitialProgressionMode({
                initialMode: 'full',
                search: '?mode=guided'
            })
        ).toBe('full');
        expect(resolveInitialProgressionMode({ search: '', initialLessonId: 'analogous' })).toBe(
            'full'
        );
        expect(resolveInitialProgressionMode({ search: '', savedProgress: { mode: 'full' } })).toBe(
            'full'
        );
    });

    it('validates, clamps, and sanitizes localStorage progression state against corrupt/polluted payloads', () => {
        expect(loadProgressionProgress()).toEqual(createDefaultProgressionState());

        localStorage.setItem(PROGRESSION_STORAGE_KEY, '{not-valid-json');
        expect(loadProgressionProgress()).toEqual(createDefaultProgressionState());

        localStorage.setItem(PROGRESSION_STORAGE_KEY, '["unexpected-array"]');
        expect(loadProgressionProgress()).toEqual(createDefaultProgressionState());

        // Reject prototype pollution keys (__proto__, constructor, prototype) in root and nested stageTasks
        localStorage.setItem(
            PROGRESSION_STORAGE_KEY,
            '{"__proto__":{"polluted":true},"mode":"full","currentStage":4,"unlockedStage":4}'
        );
        const pollutedRoot = loadProgressionProgress();
        expect(pollutedRoot).toEqual(createDefaultProgressionState());
        expect({}.polluted).toBeUndefined();

        localStorage.setItem(
            PROGRESSION_STORAGE_KEY,
            '{"constructor":{"prototype":{"polluted":true}},"mode":"full","currentStage":3}'
        );
        expect(loadProgressionProgress()).toEqual(createDefaultProgressionState());

        localStorage.setItem(
            PROGRESSION_STORAGE_KEY,
            '{"prototype":{"polluted":true},"mode":"full","currentStage":3}'
        );
        expect(loadProgressionProgress()).toEqual(createDefaultProgressionState());

        // Clamp currentStage / unlockedStage reconciliation and sanitize stageTasks
        localStorage.setItem(
            PROGRESSION_STORAGE_KEY,
            JSON.stringify({
                mode: 'guided',
                currentStage: 5,
                unlockedStage: 1,
                completedStages: [1, 2, 2, 99, 'bad'],
                stageTasks: {
                    1: { warm_light: true, cool_light: 1, unknownTask: true },
                    2: { inspect_viewpoint: true }
                }
            })
        );
        const reconciled = loadProgressionProgress();
        expect(reconciled.completedStages).toEqual([1, 2]);
        expect(reconciled.unlockedStage).toBe(3);
        expect(reconciled.currentStage).toBe(3);
        expect(reconciled.stageTasks['1']).toEqual({ warm_light: true, cool_light: true });
        expect(reconciled.stageTasks['2']).toEqual({
            inspect_viewpoint: true,
            dim_shadow: false,
            bright_highlight: false
        });
        expect(Object.hasOwn(reconciled.stageTasks['1'], 'unknownTask')).toBe(false);

        saveProgressionProgress({
            mode: 'full',
            currentStage: 9,
            unlockedStage: 4,
            completedStages: [1, 2, 3]
        });
        const reloaded = loadProgressionProgress();
        expect(reloaded.mode).toBe('full');
        expect(reloaded.unlockedStage).toBe(4);
        expect(reloaded.currentStage).toBe(4);

        const resetState = resetProgressionProgress();
        expect(resetState).toEqual(createDefaultProgressionState());
        expect(localStorage.getItem(PROGRESSION_STORAGE_KEY)).toBeNull();
    });

    it('computes unlock tier visibility helpers cleanly', () => {
        expect(getStageUnlockTier(2, 'guided')).toBe(2);
        expect(getStageUnlockTier(2, 'full')).toBe(5);
        expect(isTierVisible(3, { mode: 'guided', currentStage: 2 })).toBe(false);
        expect(isTierVisible(3, { mode: 'guided', currentStage: 3 })).toBe(true);
        expect(isTierVisible(5, { mode: 'full', currentStage: 1 })).toBe(true);
        expect(isBeginnerCardVisible({ mode: 'guided', currentStage: 1 })).toBe(true);
        expect(isBeginnerCardVisible({ mode: 'guided', currentStage: 2 })).toBe(true);
        expect(isBeginnerCardVisible({ mode: 'guided', currentStage: 3 })).toBe(false);
        expect(isBeginnerCardVisible({ mode: 'full', currentStage: 1 })).toBe(false);
    });

    it.each([
        {
            stage: 1,
            neutralCtx: {
                state: {
                    zones: {
                        living: { enabled: true, kelvin: 4000, intensity: 1 },
                        study: { enabled: true, kelvin: 4000, intensity: 1 },
                        kitchen: { enabled: true, kelvin: 4000, intensity: 1 }
                    }
                }
            },
            satisfiedCtx: {
                state: {
                    zones: {
                        living: { enabled: true, kelvin: 2700, intensity: 1 },
                        study: { enabled: true, kelvin: 6500, intensity: 1 },
                        kitchen: { enabled: true, kelvin: 4000, intensity: 1 }
                    }
                }
            },
            expectedIds: ['warm_light', 'cool_light']
        },
        {
            stage: 2,
            neutralCtx: {
                activeViewpoint: 'spawn',
                state: { zones: { living: { enabled: true, intensity: 1 } } }
            },
            satisfiedCtx: {
                activeViewpoint: 'living',
                state: {
                    zones: {
                        living: { enabled: true, intensity: 0.65 },
                        study: { enabled: true, intensity: 1.35 }
                    }
                }
            },
            expectedIds: ['inspect_viewpoint', 'dim_shadow', 'bright_highlight']
        },
        {
            stage: 3,
            neutralCtx: {
                telemetry: { cctRange: { deltaK: 0 }, enabledZoneCount: 3 },
                state: {
                    zones: {
                        living: { enabled: true, intensity: 1 },
                        study: { enabled: true, intensity: 1 },
                        kitchen: { enabled: true, intensity: 1 }
                    }
                }
            },
            satisfiedCtx: {
                telemetry: { cctRange: { deltaK: 3800 }, enabledZoneCount: 2 },
                state: {
                    zones: {
                        living: { enabled: true, intensity: 1 },
                        study: { enabled: true, intensity: 1 },
                        kitchen: { enabled: false, intensity: 1 }
                    }
                }
            },
            expectedIds: ['warm_cool_contrast', 'selective_zone']
        },
        {
            stage: 4,
            neutralCtx: {
                state: { rigEnabled: false, rigIntensity: 1.35, lessonId: 'hsv' },
                lessonChanged: false,
                isolationMode: 'all'
            },
            satisfiedCtx: {
                state: { rigEnabled: true, rigIntensity: 0.85, lessonId: 'complementary' },
                lessonChanged: true,
                isolationMode: 'rig'
            },
            expectedIds: ['enable_rig_harmony', 'isolate_sources']
        },
        {
            stage: 5,
            neutralCtx: {
                cvdMode: 'normal',
                hasSnapshotA: false,
                comparedAB: false,
                telemetry: { keyToFillRatio: 1.2, activeLightCount: 1 }
            },
            satisfiedCtx: {
                cvdMode: 'monochrome',
                hasSnapshotA: true,
                comparedAB: true,
                telemetry: { keyToFillRatio: 2.5, activeLightCount: 3 }
            },
            expectedIds: ['check_mono_or_cvd', 'compare_ab', 'balanced_contrast']
        }
    ])(
        'evaluates Stage $stage tasks deterministically and latches sticky completions',
        ({ stage, neutralCtx, satisfiedCtx, expectedIds }) => {
            const incomplete = evaluateStageTasks(stage, neutralCtx, {}, 'en');
            expect(incomplete.allCompleted).toBe(false);
            expect(incomplete.completedCount).toBe(0);
            expect(incomplete.tasks.map((t) => t.id)).toEqual(expectedIds);

            const complete = evaluateStageTasks(stage, satisfiedCtx, {}, 'en');
            expect(complete.allCompleted).toBe(true);
            expect(complete.completedCount).toBe(expectedIds.length);
            expect(complete.totalCount).toBe(expectedIds.length);

            // Sticky latching: reverting to neutralCtx preserves completed flags via prevStageTasks
            const latched = evaluateStageTasks(
                stage,
                neutralCtx,
                complete.stageTasksForStage,
                'en'
            );
            expect(latched.allCompleted).toBe(true);
            expect(latched.completedCount).toBe(expectedIds.length);
        }
    );
});

describe('ApartmentUI Progression Integration (Clean Initial State, Stage 1->5, Mode Toggle, Reset & Keyboard)', () => {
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

    function createCleanGuidedUI(options = {}) {
        const instance = new ApartmentUI({
            lightingController: env.lightingController,
            walkController: createMockWalkController(),
            initialLanguage: 'es',
            ...options
        });
        if (
            instance.progressionMode === 'guided' &&
            instance.currentStage === 1 &&
            instance.completedStages.length === 0
        ) {
            instance.initGuidedBootLighting();
            instance.syncControlsFromLighting({ fromLightingMutation: false });
            instance.evaluateProgression();
        }
        return instance;
    }

    it('boots in Clean Guided Stage 1 (R1) hiding advanced instrumentation and applying neutral 4000K lighting', () => {
        ui = createCleanGuidedUI();

        expect(ui.progressionMode).toBe('guided');
        expect(ui.currentStage).toBe(1);
        expect(ui.unlockedStage).toBe(1);

        // Lighting initialized to neutral 4000K without rig so Stage 1 tasks start uncompleted
        const st = env.lightingController.getState();
        expect(st.rigEnabled).toBe(false);
        expect(st.syncZonesWithLesson).toBe(false);
        for (const zoneId of ZONE_IDS) {
            expect(st.zones[zoneId].enabled).toBe(true);
            expect(st.zones[zoneId].kelvin).toBe(4000);
            expect(st.zones[zoneId].intensity).toBe(1);
        }

        // Guided UI visible
        expect(document.getElementById('apt-teach-panel-title').textContent).toBe(
            getApartmentCopy('es').panels.guidedTitle
        );
        expect(document.getElementById('apt-stage-counter').hidden).toBe(false);
        expect(document.getElementById('apt-stage-counter').textContent).toBe('1 / 5');
        expect(document.getElementById('apt-lesson-counter').hidden).toBe(true);
        expect(document.getElementById('apt-guided-section').hidden).toBe(false);
        expect(document.getElementById('apt-controls-guide').hidden).toBe(false);
        const unlockGuideDetails = document.getElementById('apt-unlock-guide');
        expect(unlockGuideDetails.tagName).toBe('DETAILS');
        expect(unlockGuideDetails.open).toBe(false);
        expect(document.getElementById('apt-zone-summary').hidden).toBe(true);
        expect(document.getElementById('apt-controls-panel-title').textContent).toBe(
            getApartmentCopy('es').panels.guidedControlsTitle
        );

        const beginnerCard = document.getElementById('apt-beginner-light-card');
        expect(beginnerCard.hidden).toBe(false);
        expect(
            document.querySelectorAll('#apt-beginner-warmth-pills .apt-warmth-btn')
        ).toHaveLength(3);
        expect(document.getElementById('apt-beginner-kelvin').value).toBe('4000');

        // Stage 2+ beginner sub-controls & all advanced sections hidden
        expect(document.getElementById('apt-beginner-power-wrap').hidden).toBe(true);
        expect(document.getElementById('apt-beginner-intensity-group').hidden).toBe(true);
        expect(document.getElementById('apt-photometric-meter').hidden).toBe(true);
        expect(document.getElementById('apt-moods-section').hidden).toBe(true);
        expect(document.getElementById('apt-lights-section').hidden).toBe(true);
        expect(document.getElementById('apt-viewpoints-section').hidden).toBe(true);
        expect(document.getElementById('apt-controls-accordions').hidden).toBe(true);
        expect(document.getElementById('apt-lab-check').hidden).toBe(true);
        expect(document.querySelector('nav.apt-lesson-stepper').hidden).toBe(true);
        expect(document.querySelector('.apt-lesson-hero').hidden).toBe(true);
        expect(document.querySelector('.apt-goal-card').hidden).toBe(true);
    });

    it('walks cleanly through Stage 1 -> Stage 5, revealing controls & value explanations at every tier (R2 & R3)', () => {
        ui = createCleanGuidedUI();

        // --- Stage 1: Warm & Cool temperature ---
        const nextBtn = document.getElementById('apt-stage-next-btn');
        const enterFullBtn = document.getElementById('apt-enter-full-btn');
        const missionCard = document.getElementById('apt-mission-card');
        expect(nextBtn.hidden).toBe(true);
        expect(missionCard.dataset.status).toBe('active');

        document.querySelector('#apt-beginner-warmth-pills [data-kelvin="2700"]').click();
        settleLighting(env.lightingController, ui);
        expect(missionCard.dataset.status).toBe('active');

        document.querySelector('#apt-beginner-warmth-pills [data-kelvin="6500"]').click();
        settleLighting(env.lightingController, ui);

        expect(ui.completedStages).toContain(1);
        expect(ui.unlockedStage).toBe(2);
        expect(missionCard.dataset.status).toBe('completed');
        expect(nextBtn.hidden).toBe(false);
        expect(nextBtn.disabled).toBe(false);
        expect(document.querySelector('#apt-stage-pills [data-stage="2"]').disabled).toBe(false);

        // Advance to Stage 2
        nextBtn.click();
        expect(ui.currentStage).toBe(2);
        expect(document.getElementById('apt-stage-counter').textContent).toBe('2 / 5');
        expect(document.getElementById('apt-beginner-power-wrap').hidden).toBe(false);
        expect(document.getElementById('apt-beginner-intensity-group').hidden).toBe(false);
        expect(document.getElementById('apt-viewpoints-section').hidden).toBe(false);
        expect(document.getElementById('apt-moods-section').hidden).toBe(true);
        expect(document.getElementById('apt-teach-unlock-list').textContent).toMatch(/0%.*200%/);
        expect(document.getElementById('apt-controls-unlock-list').textContent).toMatch(/1.*5/);

        // --- Stage 2: Viewpoint + Dim <= 65% + Bright >= 135% ---
        document.querySelector('#apt-viewpoints-grid [data-viewpoint="living"]').click();
        const intensitySlider = document.getElementById('apt-beginner-intensity');
        setRangeValue(intensitySlider, 0.5);
        settleLighting(env.lightingController, ui);
        setRangeValue(intensitySlider, 1.5);
        settleLighting(env.lightingController, ui);

        expect(ui.completedStages).toContain(2);
        expect(ui.unlockedStage).toBe(3);
        expect(nextBtn.hidden).toBe(false);

        // Advance to Stage 3
        nextBtn.click();
        expect(ui.currentStage).toBe(3);
        expect(document.getElementById('apt-beginner-light-card').hidden).toBe(true);
        expect(document.getElementById('apt-zone-summary').hidden).toBe(false);
        expect(document.getElementById('apt-controls-panel-title').textContent).toBe(
            getApartmentCopy('es').panels.controlsTitle
        );
        expect(document.getElementById('apt-moods-section').hidden).toBe(false);
        expect(document.getElementById('apt-lights-section').hidden).toBe(false);
        expect(document.getElementById('apt-zones-list').hidden).toBe(false);
        expect(document.getElementById('apt-rig-card').hidden).toBe(true);
        expect(document.getElementById('apt-isolation-group').hidden).toBe(true);
        expect(document.getElementById('apt-photometric-meter').hidden).toBe(true);

        // --- Stage 3: Warm-Cool Contrast >= 2000K + Selective Zone ---
        document.querySelector('#apt-moods-grid [data-mood="warm_cool_split"]').click();
        settleLighting(env.lightingController, ui);
        const kitchenToggle = document.querySelector(
            '.apt-zone-card[data-zone-id="kitchen"] .apt-switch'
        );
        setCheckboxValue(kitchenToggle, false);
        settleLighting(env.lightingController, ui);

        expect(ui.completedStages).toContain(3);
        expect(ui.unlockedStage).toBe(4);
        expect(nextBtn.hidden).toBe(false);

        // Advance to Stage 4
        nextBtn.click();
        expect(ui.currentStage).toBe(4);
        expect(document.getElementById('apt-rig-card').hidden).toBe(false);
        expect(document.getElementById('apt-isolation-group').hidden).toBe(false);
        expect(document.querySelector('nav.apt-lesson-stepper').hidden).toBe(false);
        expect(document.querySelector('.apt-lesson-hero').hidden).toBe(false);
        expect(document.querySelector('.apt-goal-card').hidden).toBe(false);
        expect(document.getElementById('apt-photometric-meter').hidden).toBe(true);
        expect(document.getElementById('apt-mono-quick-btn').hidden).toBe(true);
        expect(document.getElementById('apt-controls-accordions').hidden).toBe(true);
        expect(document.getElementById('apt-lab-check').hidden).toBe(true);

        // --- Stage 4: Studio Rig >= 80% + Lesson Change + Isolate Rig/Practicals ---
        const rigToggle = document.getElementById('apt-rig-toggle');
        if (!rigToggle.checked) {
            setCheckboxValue(rigToggle, true);
        }
        setRangeValue(document.getElementById('apt-rig-intensity'), 1.35);
        document.getElementById('apt-lesson-next').click();
        document.querySelector('#apt-isolation-group [data-isolation="rig"]').click();
        settleLighting(env.lightingController, ui);

        expect(ui.completedStages).toContain(4);
        expect(ui.unlockedStage).toBe(5);
        expect(nextBtn.hidden).toBe(false);

        // Advance to Stage 5
        nextBtn.click();
        expect(ui.currentStage).toBe(5);
        expect(document.getElementById('apt-photometric-meter').hidden).toBe(false);
        expect(document.getElementById('apt-mono-quick-btn').hidden).toBe(false);
        expect(document.getElementById('apt-controls-accordions').hidden).toBe(false);
        expect(document.getElementById('apt-lab-check').hidden).toBe(false);
        expect(document.querySelector('#teach-panel .apt-accordions-stack').hidden).toBe(false);

        // --- Stage 5: Mono/CVD + Store A & Compare A<->B + Key:Fill >= 2.0 ---
        // Restore full scene with practicals & strong rig so Key:Fill >= 2.0
        document.querySelector('#apt-isolation-group [data-isolation="all"]').click();
        setCheckboxValue(rigToggle, true);
        setRangeValue(document.getElementById('apt-rig-intensity'), 2.2);
        settleLighting(env.lightingController, ui);

        document.getElementById('apt-mono-quick-btn').click();
        document.getElementById('apt-ab-store').click();
        setRangeValue(document.getElementById('apt-rig-intensity'), 1.0);
        settleLighting(env.lightingController, ui);
        document.getElementById('apt-ab-compare').click();
        settleLighting(env.lightingController, ui);

        expect(ui.completedStages).toContain(5);
        expect(missionCard.dataset.status).toBe('completed');
        expect(nextBtn.hidden).toBe(true);
        expect(enterFullBtn.hidden).toBe(false);

        // Enter Full Mode from Stage 5 celebration CTA
        enterFullBtn.click();
        expect(ui.progressionMode).toBe('full');
        expect(document.getElementById('apt-guided-section').hidden).toBe(true);
        expect(document.getElementById('apt-lesson-counter').hidden).toBe(false);
        expect(document.getElementById('apt-stage-counter').hidden).toBe(true);
    });

    it('guards against Stage 1 wall-switch soft-lock when all 3 practical zones are turned off', () => {
        ui = createCleanGuidedUI();

        for (const zoneId of ZONE_IDS) {
            env.lightingController.setZoneEnabled(zoneId, false, { durationMs: 0 });
        }
        ui.syncControlsFromLighting({ fromLightingMutation: false });
        expect(
            ZONE_IDS.every((id) => env.lightingController.getState().zones[id].enabled === false)
        ).toBe(true);

        // Clicking a Stage 1 warmth preset re-enables all 3 zones and updates Kelvin
        document.querySelector('#apt-beginner-warmth-pills [data-kelvin="2700"]').click();
        settleLighting(env.lightingController, ui);
        let st = env.lightingController.getState();
        for (const zoneId of ZONE_IDS) {
            expect(st.zones[zoneId].enabled).toBe(true);
            expect(st.zones[zoneId].kelvin).toBe(2700);
        }

        // Moving the Stage 1 Kelvin slider when all zones are off also re-enables them
        for (const zoneId of ZONE_IDS) {
            env.lightingController.setZoneEnabled(zoneId, false, { durationMs: 0 });
        }
        setRangeValue(document.getElementById('apt-beginner-kelvin'), 6500);
        settleLighting(env.lightingController, ui);
        st = env.lightingController.getState();
        for (const zoneId of ZONE_IDS) {
            expect(st.zones[zoneId].enabled).toBe(true);
            expect(st.zones[zoneId].kelvin).toBe(6500);
        }
    });

    it('toggles Full Mode <-> Guided Mode without losing progress, preserves titles on ES/EN switch, and resets cleanly', () => {
        ui = createCleanGuidedUI();

        // Complete Stage 1 and advance to Stage 2
        document.querySelector('#apt-beginner-warmth-pills [data-kelvin="2700"]').click();
        document.querySelector('#apt-beginner-warmth-pills [data-kelvin="6500"]').click();
        settleLighting(env.lightingController, ui);
        document.getElementById('apt-stage-next-btn').click();
        expect(ui.currentStage).toBe(2);
        expect(ui.unlockedStage).toBe(2);
        expect(ui.completedStages).toEqual([1]);

        // Toggle to Full Mode via #apt-mode-toggle
        const modeToggle = document.getElementById('apt-mode-toggle');
        modeToggle.click();
        expect(ui.progressionMode).toBe('full');
        expect(modeToggle.getAttribute('aria-pressed')).toBe('true');
        expect(document.getElementById('apt-guided-section').hidden).toBe(true);
        expect(document.getElementById('apt-beginner-light-card').hidden).toBe(true);
        expect(document.getElementById('apt-photometric-meter').hidden).toBe(false);
        expect(document.getElementById('apt-teach-panel-title').textContent).toBe(
            getApartmentCopy('es').panels.teachTitle
        );

        // Switch language to EN in Full Mode -> title stays English Full title
        ui.applyLanguage('en');
        expect(document.getElementById('apt-teach-panel-title').textContent).toBe(
            getApartmentCopy('en').panels.teachTitle
        );

        // Toggle back to Guided Mode -> restores Stage 2 progress and Guided title in EN
        modeToggle.click();
        expect(ui.progressionMode).toBe('guided');
        expect(ui.currentStage).toBe(2);
        expect(ui.unlockedStage).toBe(2);
        expect(ui.completedStages).toEqual([1]);
        expect(document.getElementById('apt-teach-panel-title').textContent).toBe(
            getApartmentCopy('en').panels.guidedTitle
        );
        expect(document.getElementById('apt-controls-unlock-list').textContent).toMatch(
            /Brightness|Viewpoints/i
        );

        // Switch back to ES -> Guided title & Stage 2 copy update to ES
        ui.applyLanguage('es');
        expect(document.getElementById('apt-teach-panel-title').textContent).toBe(
            getApartmentCopy('es').panels.guidedTitle
        );

        // Activate CVD & isolation, then click Reset -> returns cleanly to Stage 1 neutral 4000K
        ui.setCvdMode('monochrome');
        ui.setIsolationMode('practicals');
        document.getElementById('apt-progression-reset').click();
        settleLighting(env.lightingController, ui);

        expect(ui.progressionMode).toBe('guided');
        expect(ui.currentStage).toBe(1);
        expect(ui.unlockedStage).toBe(1);
        expect(ui.completedStages).toEqual([]);
        expect(ui.cvdMode).toBe('normal');
        expect(ui.isolationMode).toBe('all');
        expect(loadProgressionProgress()).toEqual(createDefaultProgressionState());

        const resetLighting = env.lightingController.getState();
        expect(resetLighting.rigEnabled).toBe(false);
        for (const zoneId of ZONE_IDS) {
            expect(resetLighting.zones[zoneId].enabled).toBe(true);
            expect(resetLighting.zones[zoneId].kelvin).toBe(4000);
            expect(resetLighting.zones[zoneId].intensity).toBe(1);
        }
    });

    it('supports ±500K keyboard stepping (PageUp, PageDown, Shift+ArrowRight/Left) on #apt-beginner-kelvin', () => {
        ui = createCleanGuidedUI();
        const kelvinSlider = document.getElementById('apt-beginner-kelvin');
        expect(kelvinSlider.value).toBe('4000');

        kelvinSlider.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true, cancelable: true })
        );
        expect(kelvinSlider.value).toBe('4500');
        expect(env.lightingController.getState().zones.living.kelvin).toBe(4500);

        kelvinSlider.dispatchEvent(
            new KeyboardEvent('keydown', {
                key: 'ArrowRight',
                shiftKey: true,
                bubbles: true,
                cancelable: true
            })
        );
        expect(kelvinSlider.value).toBe('5000');

        kelvinSlider.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true })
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
    });

    it('persists progress across reloads and honors ?mode=full & ?lesson= deep-links', () => {
        saveProgressionProgress({
            mode: 'guided',
            currentStage: 3,
            unlockedStage: 3,
            completedStages: [1, 2],
            stageTasks: {
                1: { warm_light: true, cool_light: true },
                2: { inspect_viewpoint: true, dim_shadow: true, bright_highlight: true }
            }
        });

        ui = new ApartmentUI({
            lightingController: env.lightingController,
            walkController: createMockWalkController(),
            initialLanguage: 'es'
        });
        expect(ui.progressionMode).toBe('guided');
        expect(ui.currentStage).toBe(3);
        expect(ui.unlockedStage).toBe(3);
        expect(document.getElementById('apt-moods-section').hidden).toBe(false);
        expect(document.getElementById('apt-beginner-light-card').hidden).toBe(true);
        ui.destroy();

        window.history.replaceState({}, '', '/?mode=full&lang=es');
        ui = new ApartmentUI({
            lightingController: env.lightingController,
            walkController: createMockWalkController(),
            initialLanguage: 'es'
        });
        expect(ui.progressionMode).toBe('full');
        expect(document.getElementById('apt-photometric-meter').hidden).toBe(false);
        expect(document.getElementById('apt-guided-section').hidden).toBe(true);
        ui.destroy();

        window.history.replaceState({}, '', '/?lesson=triadic&lang=es');
        ui = new ApartmentUI({
            lightingController: env.lightingController,
            walkController: createMockWalkController(),
            initialLanguage: 'es'
        });
        expect(ui.progressionMode).toBe('full');
        expect(document.getElementById('apt-photometric-meter').hidden).toBe(false);
    });

    it.each([2, 3])(
        'clears constructor rigEnabled/syncZonesWithLesson via initGuidedBootLighting() on Stage %i guided reload without losing progress',
        (savedStage) => {
            const completed = savedStage === 2 ? [1] : [1, 2];
            const savedTasks = {
                1: { warm_light: true, cool_light: true },
                2:
                    savedStage === 3
                        ? { inspect_viewpoint: true, dim_shadow: true, bright_highlight: true }
                        : { inspect_viewpoint: true, dim_shadow: false, bright_highlight: false },
                3: { warm_cool_contrast: false, selective_zone: false },
                4: { enable_rig_harmony: false, isolate_sources: false },
                5: { check_mono_or_cvd: false, compare_ab: false, balanced_contrast: false }
            };

            saveProgressionProgress({
                mode: 'guided',
                currentStage: savedStage,
                unlockedStage: savedStage,
                completedStages: completed,
                stageTasks: savedTasks
            });

            ui = new ApartmentUI({
                lightingController: env.lightingController,
                walkController: createMockWalkController(),
                initialLanguage: 'es'
            });

            // Constructor calls setLesson('hsv'), leaving rigEnabled: true & syncZonesWithLesson: true
            expect(ui.progressionMode).toBe('guided');
            expect(ui.currentStage).toBe(savedStage);
            expect(env.lightingController.getState().rigEnabled).toBe(true);
            expect(env.lightingController.getState().syncZonesWithLesson).toBe(true);

            // Mirror apartment-main.js boot guard (ui.progressionMode === 'guided' && ui.currentStage <= 3)
            if (ui.progressionMode === 'guided' && ui.currentStage <= 3) {
                ui.initGuidedBootLighting();
                ui.syncControlsFromLighting({ fromLightingMutation: false });
                ui.evaluateProgression();
            }

            const cleanedState = env.lightingController.getState();
            expect(cleanedState.rigEnabled).toBe(false);
            expect(cleanedState.syncZonesWithLesson).toBe(false);
            for (const zoneId of ZONE_IDS) {
                expect(cleanedState.zones[zoneId].enabled).toBe(true);
                expect(cleanedState.zones[zoneId].kelvin).toBe(4000);
            }

            expect(ui.currentStage).toBe(savedStage);
            expect(ui.unlockedStage).toBe(savedStage);
            expect(ui.completedStages).toEqual(completed);
            expect(ui.stageTasks['1']).toEqual(savedTasks['1']);
            expect(ui.stageTasks['2']).toEqual(savedTasks['2']);
        }
    );
});
