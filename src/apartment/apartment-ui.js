import { getPreset, getPresetNames } from '../presets.js';
import {
    buildLocalizedPageHref,
    normalizeLanguage,
    storeLanguage,
    syncLanguageUrl
} from '../runtime.js';
import { CVD_MODES, getCvdFilterValues } from '../utils/cvd.js';
import { clearChildren } from '../utils/dom.js';
import { MOOD_PRESETS, WARMTH_PRESETS, ZONE_IDS } from './apartment-lighting.js';
import { APARTMENT } from './config.js';
import { applyApartmentTranslations, getApartmentCopy, getZoneLabel } from './apartment-i18n.js';
import { classifyContrastRatio, evaluateApartmentLabCheck } from './lab-check.js';
import {
    PROGRESSION_STAGE_COUNT,
    evaluateStageTasks,
    getStageCopy,
    isBeginnerCardVisible,
    isTierVisible,
    loadProgressionProgress,
    resetProgressionProgress,
    resolveInitialProgressionMode,
    saveProgressionProgress
} from './progression.js';

const SNAP_ORDER = ['collapsed', 'half', 'expanded'];
const ISOLATION_MODES = ['all', 'rig', 'practicals'];
const MAX_UNITY_PRESET_BYTES = 65536;
const ALLOWED_JSON_MIME_TYPES = new Set(['', 'application/json', 'text/json', 'text/plain']);
const VIEWPOINT_DISPLACEMENT_THRESHOLD = 0.35;

const WARMTH_OPTIONS = [
    { key: 'warm', kelvin: 2700, copyKey: 'warm2700', hex: WARMTH_PRESETS.warm },
    { key: 'neutral', kelvin: 4000, copyKey: 'neutral4000', hex: WARMTH_PRESETS.neutral },
    { key: 'cool', kelvin: 6500, copyKey: 'cool6500', hex: WARMTH_PRESETS.cool }
];

export class ApartmentUI {
    constructor({
        lightingController,
        walkController,
        requestRender,
        onLook = null,
        onTeleport = null,
        getCameraPose = null,
        onLanguageChange = null,
        onSheetStateChange = null,
        getExposure = null,
        onExposureChange = null,
        renderSync = null,
        baseUrl = undefined,
        initialLanguage = 'es',
        initialLessonId = null,
        initialMode = null
    }) {
        this.lightingController = lightingController;
        this.walkController = walkController;
        this.requestRender = requestRender || (() => {});
        this.onLook = onLook;
        this.onTeleport = onTeleport;
        this.getCameraPose = getCameraPose;
        this.onLanguageChange = onLanguageChange;
        this.onSheetStateChange = onSheetStateChange;
        this.getExposure = getExposure;
        this.onExposureChange = onExposureChange;
        this.renderSync = renderSync;
        this._baseUrl = baseUrl;
        this.lang = normalizeLanguage(initialLanguage);

        const savedProgress = loadProgressionProgress();
        this.progressionMode = resolveInitialProgressionMode({
            initialMode,
            search: typeof window !== 'undefined' && window.location ? window.location.search : '',
            initialLessonId,
            savedProgress
        });
        this.currentStage = savedProgress.currentStage;
        this.unlockedStage = savedProgress.unlockedStage;
        this.completedStages = [...savedProgress.completedStages];
        this.stageTasks = savedProgress.stageTasks;
        this.lessonChanged = false;
        this.comparedAB = false;
        this._announcedCompletedStages = new Set(this.completedStages);
        this._suppressProgressionEval = false;

        this.presetIds = getPresetNames();
        const startId =
            initialLessonId && this.presetIds.includes(initialLessonId)
                ? initialLessonId
                : this.presetIds[0] || 'hsv';
        this.currentLessonIndex = Math.max(0, this.presetIds.indexOf(startId));

        this.activeSheetId = 'teach-panel';
        this.sheetSnaps = {
            'teach-panel': 'collapsed',
            'controls-panel': 'collapsed'
        };
        this.cvdMode = 'normal';
        this._lastNonMonoCvdMode = 'normal';
        this.isolationMode = 'all';
        this._isolationSnapshot = null;
        this._applyingIsolation = false;
        this._exposure = this._readInitialExposure();
        this._lastMeterCache = null;
        this._lastLabCheckCache = null;
        this._snapshotA = null;
        this._snapshotB = null;
        this._showingSnapshotA = false;
        this._applyingCompareSnapshot = false;
        this._lastRenderActive = null;
        this._lastSwitchPromptZone = null;
        this._lastSwitchPromptTouchMode = null;
        this._activeViewpoint = 'spawn';
        this._activeViewpointAnchor = APARTMENT.spawn
            ? { x: APARTMENT.spawn.x, z: APARTMENT.spawn.z }
            : null;
        this._unityFeedbackTimer = null;
        this._lastUnityFeedbackKey = null;
        this._pendingBlobRevokes = new Map();
        this._abortController = new AbortController();
        this._zoneCardsAbort = null;
        this._lastSheetOpen = null;
        this._destroyed = false;

        this._cacheElements();
        this._syncCvdFilterDefs();
        this._bindLanguageSwitch();
        this._bindHeaderActions();
        this._bindProgressionControls();
        this._bindBeginnerLightControls();
        this._bindLessonControls();
        this._bindIsolationControls();
        this._bindViewpointsAndMoods();
        this._bindVisionControls();
        this._bindCompareControls();
        this._bindLightingControls();
        this._bindPanelsAndSheets();
        this._bindTouchControls();

        this._suppressProgressionEval = true;
        try {
            this.applyLanguage(this.lang);
            this.selectLessonByIndex(this.currentLessonIndex, { durationMs: 0, announce: false });
            this.setCvdMode('normal', { announce: false });
            this.setProgressionMode(this.progressionMode, { announce: false, save: false });
            this.syncControlsFromLighting({ fromLightingMutation: false, evaluate: false });
            this._syncSheetLayout();
        } finally {
            this._suppressProgressionEval = false;
        }
        this._renderProgressionUI();
    }

    _readInitialExposure() {
        const fromGetter =
            typeof this.getExposure === 'function' ? Number(this.getExposure()) : NaN;
        if (Number.isFinite(fromGetter) && fromGetter > 0) return fromGetter;
        const fromRenderer = Number(this.lightingController?.renderer?.toneMappingExposure);
        if (Number.isFinite(fromRenderer) && fromRenderer > 0) return fromRenderer;
        return 1.15;
    }

    _getCurrentExposure() {
        if (typeof this.getExposure === 'function') {
            const val = Number(this.getExposure());
            if (Number.isFinite(val) && val > 0) {
                this._exposure = val;
                return val;
            }
        }
        return this._exposure;
    }

    _cacheElements() {
        this.canvasEl = document.getElementById('apartment-canvas');
        this.srAnnouncer = document.getElementById('apt-sr-announcer');

        this.teachPanel = document.getElementById('teach-panel');
        this.teachPanelTitle = document.getElementById('apt-teach-panel-title');
        this.controlsPanel = document.getElementById('controls-panel');
        this.controlsPanelTitle = document.getElementById('apt-controls-panel-title');
        this.controlsTabBtn = document.getElementById('apt-controls-tab-btn');
        this.teachSnapBtn = document.getElementById('apt-teach-snap-btn');
        this.controlsSnapBtn = document.getElementById('apt-controls-snap-btn');
        this.teachHandle = document.querySelector('[data-sheet-handle="teach-panel"]');
        this.controlsHandle = document.querySelector('[data-sheet-handle="controls-panel"]');

        this.stageCounter = document.getElementById('apt-stage-counter');
        this.modeToggleBtn = document.getElementById('apt-mode-toggle');
        this.progressionResetBtn = document.getElementById('apt-progression-reset');
        this.guidedSection = document.getElementById('apt-guided-section');
        this.stagePills = document.getElementById('apt-stage-pills');
        this.stageCategory = document.getElementById('apt-stage-category');
        this.stageTitle = document.getElementById('apt-stage-title');
        this.stageSummary = document.getElementById('apt-stage-summary');
        this.stageFocusBtn = document.getElementById('apt-stage-focus-btn');
        this.missionCard = document.getElementById('apt-mission-card');
        this.missionBadge = document.getElementById('apt-mission-badge');
        this.missionTasks = document.getElementById('apt-mission-tasks');
        this.stageNextBtn = document.getElementById('apt-stage-next-btn');
        this.enterFullBtn = document.getElementById('apt-enter-full-btn');
        this.unlockGuideEl = document.getElementById('apt-unlock-guide');
        this.teachUnlockList = document.getElementById('apt-teach-unlock-list');
        this.controlsGuide = document.getElementById('apt-controls-guide');
        this.controlsUnlockList = document.getElementById('apt-controls-unlock-list');

        this.beginnerLightCard = document.getElementById('apt-beginner-light-card');
        this.beginnerPowerWrap = document.getElementById('apt-beginner-power-wrap');
        this.beginnerPower = document.getElementById('apt-beginner-power');
        this.beginnerWarmthPills = document.getElementById('apt-beginner-warmth-pills');
        this.beginnerKelvin = document.getElementById('apt-beginner-kelvin');
        this.beginnerKelvinVal = document.getElementById('apt-beginner-kelvin-val');
        this.beginnerIntensityGroup = document.getElementById('apt-beginner-intensity-group');
        this.beginnerIntensity = document.getElementById('apt-beginner-intensity');
        this.beginnerIntensityVal = document.getElementById('apt-beginner-intensity-val');

        this.lessonCounter = document.getElementById('apt-lesson-counter');
        this.lessonTitle = document.getElementById('apt-lesson-title');
        this.lessonCategory = document.getElementById('apt-lesson-category');
        this.lessonSwatches = document.getElementById('apt-lesson-swatches');
        this.lessonGoal = document.getElementById('apt-lesson-goal');
        this.lessonObserve = document.getElementById('apt-lesson-observe');
        this.lessonTask = document.getElementById('apt-lesson-task');
        this.lessonExpected = document.getElementById('apt-lesson-expected');
        this.lessonPills = document.getElementById('apt-lesson-pills');
        this.btnPrev = document.getElementById('apt-lesson-prev');
        this.btnNext = document.getElementById('apt-lesson-next');

        this.capsuleSummary = document.getElementById('apt-capsule-summary-text');
        this.capsulePerceptual = document.getElementById('apt-capsule-perceptual');
        this.capsuleCinema = document.getElementById('apt-capsule-cinema');
        this.capsuleCaribbean = document.getElementById('apt-capsule-caribbean');

        this.rigCardEl = document.getElementById('apt-rig-card');
        this.rigToggle = document.getElementById('apt-rig-toggle');
        this.rigIntensity = document.getElementById('apt-rig-intensity');
        this.rigIntensityVal = document.getElementById('apt-rig-intensity-val');
        this.exposureInput = document.getElementById('apt-exposure');
        this.exposureVal = document.getElementById('apt-exposure-val');
        this.syncZonesToggle = document.getElementById('apt-sync-zones');
        this.resetWarmBtn = document.getElementById('apt-reset-warm');
        this.zonesList = document.getElementById('apt-zones-list');
        this.zoneSummary = document.getElementById('apt-zone-summary');

        this.meterKeyFillEl = document.getElementById('apt-meter-keyfill');
        this.meterContrastEl = document.getElementById('apt-meter-contrast');
        this.meterShareEl = document.getElementById('apt-meter-share');
        this.meterBarPracticalsEl = document.getElementById('apt-meter-bar-practicals');
        this.meterBarRigEl = document.getElementById('apt-meter-bar-rig');
        this.meterCctEl = document.getElementById('apt-meter-cct');
        this.meterCctSubEl = document.getElementById('apt-meter-cct-sub');
        this.meterExposureEl = document.getElementById('apt-meter-exposure');
        this.meterLightsEl = document.getElementById('apt-meter-lights');

        this.isolationGroupEl = document.getElementById('apt-isolation-group');
        this.monoQuickBtn = document.getElementById('apt-mono-quick-btn');
        this.visionBadgeEl = document.getElementById('apt-vision-badge');

        this.labCheckEl = document.getElementById('apt-lab-check');
        this.labCheckBadgeEl = document.getElementById('apt-lab-check-badge');
        this.labCheckReadingEl = document.getElementById('apt-lab-check-reading');
        this.labCheckTweakEl = document.getElementById('apt-lab-check-tweak');

        this.viewpointsGrid = document.getElementById('apt-viewpoints-grid');
        this.moodsGrid = document.getElementById('apt-moods-grid');
        this.visionGrid = document.getElementById('apt-vision-grid');
        this.abStoreBtn = document.getElementById('apt-ab-store');
        this.abCompareBtn = document.getElementById('apt-ab-compare');
        this.resetViewBtn = document.getElementById('apt-reset-view');
        this.exportPngBtn = document.getElementById('apt-export-png-btn');
        this.exportUnityBtn = document.getElementById('apt-unity-export-btn');
        this.importUnityBtn = document.getElementById('apt-unity-import-btn');
        this.importUnityInput = document.getElementById('apt-unity-import-input');
        this.unityFeedbackEl = document.getElementById('apt-unity-feedback');

        this.switchPromptEl = document.getElementById('apt-switch-prompt');
        this.renderStatusEl = document.getElementById('apt-render-status');
        this.renderStatusText = this.renderStatusEl?.querySelector('.apt-status-text');
        this.touchToggleBtn = document.getElementById('apt-touch-toggle');
        this.joyPad = document.getElementById('apt-joy-move');
        this.joyKnob = document.getElementById('apt-joy-knob');
        this.lookPad = document.getElementById('apt-touch-look');
    }

    _isMobile() {
        return (
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(max-width: 960px)').matches
        );
    }

    _prefersReducedMotion() {
        return (
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
        );
    }

    _bindLanguageSwitch() {
        const { signal } = this._abortController;
        document.querySelectorAll('.apt-lang-btn').forEach((btn) => {
            btn.addEventListener(
                'click',
                () => {
                    const nextLang = normalizeLanguage(btn.dataset.lang);
                    if (nextLang === this.lang) return;
                    this.applyLanguage(nextLang);
                },
                { signal }
            );
        });
    }

    _bindHeaderActions() {
        const { signal } = this._abortController;
        this.resetViewBtn?.addEventListener(
            'click',
            () => {
                this.teleportToViewpoint('spawn');
            },
            { signal }
        );

        this.exportUnityBtn?.addEventListener(
            'click',
            () => {
                void this.exportUnityPreset();
            },
            { signal }
        );

        this.exportPngBtn?.addEventListener(
            'click',
            () => {
                void this.exportPracticeSheetPng();
            },
            { signal }
        );

        this.importUnityBtn?.addEventListener(
            'click',
            () => {
                this.importUnityInput?.click();
            },
            { signal }
        );

        this.importUnityInput?.addEventListener(
            'change',
            (e) => {
                const file = e.target?.files?.[0];
                if (file) {
                    void this.importUnityPreset(file);
                }
            },
            { signal }
        );
    }

    _saveProgression() {
        return saveProgressionProgress({
            version: 1,
            mode: this.progressionMode,
            currentStage: this.currentStage,
            unlockedStage: this.unlockedStage,
            completedStages: this.completedStages,
            stageTasks: this.stageTasks
        });
    }

    initGuidedBootLighting() {
        const baselineZones = Object.fromEntries(
            ZONE_IDS.map((id) => [
                id,
                {
                    enabled: true,
                    intensity: 1.0,
                    kelvin: 4000,
                    color: WARMTH_PRESETS.neutral
                }
            ])
        );
        if (typeof this.lightingController?.applyState === 'function') {
            this.lightingController.applyState(
                {
                    rigEnabled: false,
                    syncZonesWithLesson: false,
                    zones: baselineZones
                },
                { durationMs: 0 }
            );
        } else {
            this.lightingController?.setRigEnabled?.(false, { durationMs: 0 });
            this.lightingController?.setSyncZonesWithLesson?.(false, { durationMs: 0 });
            for (const id of ZONE_IDS) {
                this.lightingController?.setZoneEnabled?.(id, true, { durationMs: 0 });
                this.lightingController?.setZoneIntensity?.(id, 1.0, { durationMs: 0 });
                this.lightingController?.setZoneTemperature?.(id, 4000, { durationMs: 0 });
            }
        }
        this._syncAfterLightingMutation();
        this.requestRender();
    }

    _syncProgressionVisibility() {
        const isGuided = this.progressionMode === 'guided';
        const copy = getApartmentCopy(this.lang);

        if (this.modeToggleBtn) {
            this.modeToggleBtn.textContent = isGuided
                ? copy.progression.modeToFull
                : copy.progression.modeToGuided;
            this.modeToggleBtn.setAttribute('aria-pressed', String(!isGuided));
            this.modeToggleBtn.classList.toggle('active', !isGuided);
        }
        if (this.progressionResetBtn) {
            this.progressionResetBtn.hidden = !isGuided;
        }
        if (this.guidedSection) {
            this.guidedSection.hidden = !isGuided;
        }
        if (this.stageCounter) {
            this.stageCounter.hidden = !isGuided;
        }
        if (this.lessonCounter) {
            this.lessonCounter.hidden = isGuided;
        }
        if (this.controlsGuide) {
            this.controlsGuide.hidden = !isGuided;
        }

        const showBeginner = isBeginnerCardVisible({
            mode: this.progressionMode,
            currentStage: this.currentStage
        });
        const showBeginnerStage2 = showBeginner && this.currentStage >= 2;

        if (this.beginnerLightCard) {
            this.beginnerLightCard.hidden = !showBeginner;
        }
        if (this.beginnerPowerWrap) {
            this.beginnerPowerWrap.hidden = !showBeginnerStage2;
        }
        if (this.beginnerIntensityGroup) {
            this.beginnerIntensityGroup.hidden = !showBeginnerStage2;
        }

        const panelTitle = isGuided ? copy.panels.guidedTitle : copy.panels.teachTitle;
        if (this.teachPanelTitle) {
            this.teachPanelTitle.textContent = panelTitle;
        }
        if (this.teachPanel) {
            this.teachPanel.setAttribute('aria-label', panelTitle);
        }

        const controlsTitle = showBeginner
            ? copy.panels.guidedControlsTitle
            : copy.panels.controlsTitle;
        const controlsTab = showBeginner ? copy.panels.guidedControlsTab : copy.panels.controlsTab;
        if (this.controlsPanelTitle) {
            this.controlsPanelTitle.textContent = controlsTitle;
        }
        if (this.controlsPanel) {
            this.controlsPanel.setAttribute('aria-label', controlsTitle);
        }
        if (this.controlsTabBtn) {
            this.controlsTabBtn.textContent = controlsTab;
        }
        if (this.zoneSummary) {
            this.zoneSummary.hidden = showBeginner;
        }

        document
            .querySelectorAll('#teach-panel [data-unlock-tier], #controls-panel [data-unlock-tier]')
            .forEach((el) => {
                const tier = Number(el.dataset.unlockTier);
                el.hidden = !isTierVisible(tier, {
                    mode: this.progressionMode,
                    currentStage: this.currentStage
                });
            });
    }

    setProgressionMode(mode, { announce = true, save = true } = {}) {
        const nextMode = mode === 'full' ? 'full' : 'guided';
        this.progressionMode = nextMode;
        if (save) {
            this._saveProgression();
        }
        this._syncProgressionVisibility();
        this._renderProgressionUI();
        if (nextMode === 'guided' && !this._suppressProgressionEval) {
            this.evaluateProgression({ announce: false });
        }

        if (announce) {
            const copy = getApartmentCopy(this.lang);
            if (nextMode === 'guided') {
                this.announce(
                    copy.progression.modeChangedGuided.replace('{stage}', String(this.currentStage))
                );
            } else {
                this.announce(copy.progression.modeChangedFull);
            }
        }
        return nextMode;
    }

    selectStage(stageNum) {
        const target = Number(stageNum);
        if (!Number.isInteger(target) || target < 1 || target > this.unlockedStage) {
            return false;
        }
        this.currentStage = target;
        this._saveProgression();
        this._syncProgressionVisibility();
        this._renderProgressionUI();
        this.evaluateProgression();
        return true;
    }

    advanceToNextStage() {
        if (
            this.currentStage >= PROGRESSION_STAGE_COUNT ||
            this.currentStage >= this.unlockedStage
        ) {
            return false;
        }
        return this.selectStage(this.currentStage + 1);
    }

    resetProgression() {
        const fresh = resetProgressionProgress();
        this._suppressProgressionEval = true;
        try {
            this.progressionMode = 'guided';
            this.currentStage = fresh.currentStage;
            this.unlockedStage = fresh.unlockedStage;
            this.completedStages = [];
            this.stageTasks = fresh.stageTasks;
            this._announcedCompletedStages.clear();
            this.lessonChanged = false;
            this.comparedAB = false;
            this._snapshotA = null;
            this._snapshotB = null;
            this._showingSnapshotA = false;
            this._syncCompareButtons();

            this.setCvdMode('normal', { announce: false });
            this.setIsolationMode('all', { announce: false });
            if (this.unlockGuideEl) {
                this.unlockGuideEl.open = false;
            }
            this.selectLessonByIndex(0, { durationMs: 0, announce: false });
            this.lessonChanged = false;
            this.initGuidedBootLighting();
        } finally {
            this._suppressProgressionEval = false;
        }

        this.setProgressionMode('guided', { announce: false, save: true });
        this.syncControlsFromLighting({ fromLightingMutation: false, evaluate: false });
        this.evaluateProgression({ announce: false });

        const copy = getApartmentCopy(this.lang);
        this.announce(copy.progression.progressionReset);
        this.requestRender();
    }

    evaluateProgression({ announce = true } = {}) {
        if (this._suppressProgressionEval || this.progressionMode !== 'guided') {
            return null;
        }

        const state = this.lightingController.getState();
        const telemetry = this._resolveTelemetry(state);
        const context = {
            state,
            telemetry,
            activeViewpoint: this._activeViewpoint,
            cvdMode: this.cvdMode,
            isolationMode: this.isolationMode,
            hasSnapshotA: Boolean(this._snapshotA),
            comparedAB: this.comparedAB,
            lessonChanged: this.lessonChanged
        };

        const stageKey = String(this.currentStage);
        const prevStageTasks = this.stageTasks?.[stageKey] || {};
        const result = evaluateStageTasks(this.currentStage, context, prevStageTasks, this.lang);

        let dirty = false;
        for (const task of result.tasks) {
            if (Boolean(prevStageTasks[task.id]) !== Boolean(result.stageTasksForStage[task.id])) {
                dirty = true;
                break;
            }
        }
        if (!this.stageTasks || typeof this.stageTasks !== 'object') {
            this.stageTasks = {};
        }
        this.stageTasks[stageKey] = result.stageTasksForStage;

        if (result.allCompleted) {
            if (!this.completedStages.includes(this.currentStage)) {
                this.completedStages = [...this.completedStages, this.currentStage].sort(
                    (a, b) => a - b
                );
                dirty = true;
            }
            const nextUnlocked = Math.min(
                PROGRESSION_STAGE_COUNT,
                Math.max(this.unlockedStage, this.currentStage + 1)
            );
            if (nextUnlocked > this.unlockedStage) {
                this.unlockedStage = nextUnlocked;
                dirty = true;
            }
        }

        if (dirty) {
            this._saveProgression();
        }

        this._renderProgressionUI(result);

        if (result.allCompleted && !this._announcedCompletedStages.has(this.currentStage)) {
            this._announcedCompletedStages.add(this.currentStage);
            if (announce) {
                const copy = getApartmentCopy(this.lang);
                const completedMsg = copy.progression.stageCompleted.replace(
                    '{stage}',
                    String(this.currentStage)
                );
                if (this.currentStage < PROGRESSION_STAGE_COUNT) {
                    const nextStage = this.currentStage + 1;
                    const nextCopy = getStageCopy(nextStage, this.lang);
                    const unlockedMsg = copy.progression.stageUnlocked
                        .replace('{stage}', String(nextStage))
                        .replace('{title}', nextCopy.title);
                    this.announce(`${completedMsg}. ${unlockedMsg}`);
                } else {
                    this.announce(completedMsg);
                }
            }
        }

        return result;
    }

    _createLockSvg() {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('class', 'apt-svg-icon');
        svg.setAttribute('width', '16');
        svg.setAttribute('height', '16');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.75');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');

        const rect = document.createElementNS(ns, 'rect');
        rect.setAttribute('width', '18');
        rect.setAttribute('height', '11');
        rect.setAttribute('x', '3');
        rect.setAttribute('y', '11');
        rect.setAttribute('rx', '2');
        rect.setAttribute('ry', '2');

        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', 'M7 11V7a5 5 0 0 1 10 0v4');

        svg.append(rect, path);
        return svg;
    }

    _createTaskStatusSvg(completed) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('class', 'apt-mission-task-icon');
        svg.setAttribute('width', '16');
        svg.setAttribute('height', '16');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.75');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');

        const circle = document.createElementNS(ns, 'circle');
        circle.setAttribute('cx', '12');
        circle.setAttribute('cy', '12');
        circle.setAttribute('r', '9');
        svg.appendChild(circle);

        if (completed) {
            const check = document.createElementNS(ns, 'path');
            check.setAttribute('d', 'm9 12 2 2 4-4');
            svg.appendChild(check);
        }
        return svg;
    }

    _renderUnlockList(listEl, unlockGuides) {
        if (!listEl) return;
        clearChildren(listEl);
        for (const guide of unlockGuides || []) {
            const li = document.createElement('li');
            li.className = 'apt-unlock-item';

            const nameEl = document.createElement('span');
            nameEl.className = 'apt-unlock-item-name';
            nameEl.textContent = guide.control;

            const descEl = document.createElement('span');
            descEl.className = 'apt-unlock-item-desc';
            descEl.textContent = guide.description;

            const rangeEl = document.createElement('span');
            rangeEl.className = 'apt-unlock-item-range';
            rangeEl.textContent = guide.values;

            li.append(nameEl, descEl, rangeEl);
            listEl.appendChild(li);
        }
    }

    _renderProgressionUI(evaluationResult = null) {
        const copy = getApartmentCopy(this.lang);
        const stageCopy = getStageCopy(this.currentStage, this.lang);

        if (this.stageCounter) {
            this.stageCounter.textContent = copy.progression.stageCounter
                .replace('{current}', String(this.currentStage))
                .replace('{total}', String(PROGRESSION_STAGE_COUNT));
        }

        if (this.stagePills) {
            this.stagePills.querySelectorAll('[data-stage]').forEach((btn) => {
                const stage = Number(btn.dataset.stage);
                const isUnlocked = stage <= this.unlockedStage;
                const isActive = stage === this.currentStage;
                const isCompleted = this.completedStages.includes(stage);
                const info = getStageCopy(stage, this.lang);

                btn.disabled = !isUnlocked;
                btn.setAttribute('aria-disabled', String(!isUnlocked));
                btn.classList.toggle('active', isActive);
                btn.classList.toggle('completed', isCompleted);
                btn.dataset.completed = String(isCompleted);
                btn.setAttribute('aria-pressed', String(isActive));
                btn.setAttribute('aria-current', isActive ? 'step' : 'false');

                let ariaLabel;
                if (!isUnlocked) {
                    ariaLabel = copy.progression.stageLockedAria
                        .replace('{stage}', String(stage))
                        .replace('{title}', info.title);
                } else if (isCompleted) {
                    ariaLabel = copy.progression.stageCompletedAria
                        .replace('{stage}', String(stage))
                        .replace('{title}', info.title);
                } else {
                    ariaLabel = copy.progression.stageUnlockedAria
                        .replace('{stage}', String(stage))
                        .replace('{title}', info.title);
                }
                btn.setAttribute('aria-label', ariaLabel);
                btn.title = ariaLabel;

                clearChildren(btn);
                const numSpan = document.createElement('span');
                numSpan.textContent = String(stage);
                btn.appendChild(numSpan);
                if (!isUnlocked) {
                    btn.appendChild(this._createLockSvg());
                }
            });
        }

        if (this.stageCategory) this.stageCategory.textContent = stageCopy.category;
        if (this.stageTitle) this.stageTitle.textContent = stageCopy.title;
        if (this.stageSummary) this.stageSummary.textContent = stageCopy.summary;

        if (this.stageFocusBtn) {
            if (stageCopy.focusViewpoint) {
                const vpLabel =
                    copy.controls.viewpoints[stageCopy.focusViewpoint] || stageCopy.focusViewpoint;
                this.stageFocusBtn.hidden = false;
                this.stageFocusBtn.dataset.focusViewpoint = stageCopy.focusViewpoint;
                this.stageFocusBtn.textContent = copy.progression.focusViewBtn.replace(
                    '{viewpoint}',
                    vpLabel
                );
            } else {
                this.stageFocusBtn.hidden = true;
                delete this.stageFocusBtn.dataset.focusViewpoint;
            }
        }

        this._renderUnlockList(this.teachUnlockList, stageCopy.unlockGuides);
        this._renderUnlockList(this.controlsUnlockList, stageCopy.unlockGuides);

        const stageKey = String(this.currentStage);
        const storedTasks = this.stageTasks?.[stageKey] || {};
        const evalData = evaluationResult || {
            tasks: stageCopy.tasks.map((t) => ({
                ...t,
                completed: Boolean(storedTasks[t.id])
            })),
            completedCount: stageCopy.tasks.filter((t) => Boolean(storedTasks[t.id])).length,
            totalCount: stageCopy.tasks.length,
            allCompleted:
                this.completedStages.includes(this.currentStage) ||
                (stageCopy.tasks.length > 0 &&
                    stageCopy.tasks.every((t) => Boolean(storedTasks[t.id])))
        };

        if (this.missionCard) {
            this.missionCard.dataset.status = evalData.allCompleted ? 'completed' : 'active';
        }
        if (this.missionBadge) {
            this.missionBadge.textContent = evalData.allCompleted
                ? copy.progression.missionDone
                : copy.progression.missionProgress
                      .replace('{done}', String(evalData.completedCount))
                      .replace('{total}', String(evalData.totalCount));
        }

        if (this.missionTasks) {
            clearChildren(this.missionTasks);
            for (const task of evalData.tasks) {
                const li = document.createElement('li');
                li.className = `apt-mission-task${task.completed ? ' completed' : ''}`;
                li.dataset.taskId = task.id;
                li.dataset.completed = String(task.completed);

                const icon = this._createTaskStatusSvg(task.completed);
                const textWrap = document.createElement('div');
                textWrap.className = 'apt-mission-task-text';

                const labelSpan = document.createElement('span');
                labelSpan.className = 'apt-mission-task-label';
                labelSpan.textContent = task.label;

                const hintSpan = document.createElement('span');
                hintSpan.className = 'apt-mission-task-hint';
                hintSpan.textContent = task.hint;

                textWrap.append(labelSpan, hintSpan);
                li.append(icon, textWrap);
                this.missionTasks.appendChild(li);
            }
        }

        if (this.stageNextBtn && this.enterFullBtn) {
            if (evalData.allCompleted) {
                if (this.currentStage < PROGRESSION_STAGE_COUNT) {
                    this.stageNextBtn.hidden = false;
                    this.stageNextBtn.disabled = false;
                    this.stageNextBtn.textContent = copy.progression.nextStageNumbered.replace(
                        '{next}',
                        String(this.currentStage + 1)
                    );
                    this.enterFullBtn.hidden = true;
                } else {
                    this.stageNextBtn.hidden = true;
                    this.enterFullBtn.hidden = false;
                    this.enterFullBtn.disabled = false;
                    this.enterFullBtn.textContent = copy.progression.enterFullBtn;
                }
            } else {
                this.stageNextBtn.hidden = true;
                this.enterFullBtn.hidden = true;
            }
        }
    }

    _bindProgressionControls() {
        const { signal } = this._abortController;

        this.modeToggleBtn?.addEventListener(
            'click',
            () => {
                const nextMode = this.progressionMode === 'guided' ? 'full' : 'guided';
                this.setProgressionMode(nextMode);
            },
            { signal }
        );

        this.progressionResetBtn?.addEventListener(
            'click',
            () => {
                this.resetProgression();
            },
            { signal }
        );

        this.stagePills?.querySelectorAll('[data-stage]').forEach((btn) => {
            btn.addEventListener(
                'click',
                () => {
                    const stage = Number(btn.dataset.stage);
                    if (Number.isInteger(stage)) {
                        this.selectStage(stage);
                    }
                },
                { signal }
            );
        });

        this.stageNextBtn?.addEventListener(
            'click',
            () => {
                this.advanceToNextStage();
            },
            { signal }
        );

        this.enterFullBtn?.addEventListener(
            'click',
            () => {
                this.setProgressionMode('full');
            },
            { signal }
        );

        this.stageFocusBtn?.addEventListener(
            'click',
            () => {
                const vpId = this.stageFocusBtn?.dataset?.focusViewpoint;
                if (vpId) {
                    this.teleportToViewpoint(vpId);
                }
            },
            { signal }
        );
    }

    _applyBeginnerKelvin(rawKelvin, { durationMs = 0 } = {}) {
        const num = Number(rawKelvin);
        const clamped = Math.max(
            1800,
            Math.min(10000, Math.round(Number.isFinite(num) ? num : 4000))
        );
        this._exitCompareViewIfActive();

        const state = this.lightingController.getState();
        const allOff = ZONE_IDS.every((id) => !state.zones?.[id]?.enabled);
        const shouldReenable = this.currentStage === 1 || allOff;

        for (const zoneId of ZONE_IDS) {
            if (shouldReenable) {
                this.lightingController.setZoneEnabled(zoneId, true, { durationMs: 0 });
            }
            this.lightingController.setZoneTemperature(zoneId, clamped, { durationMs });
        }

        if (this.beginnerKelvin) {
            this.beginnerKelvin.value = String(clamped);
            this.beginnerKelvin.setAttribute('aria-valuetext', `${clamped}K`);
        }
        if (this.beginnerKelvinVal) {
            this.beginnerKelvinVal.textContent = `${clamped}K`;
        }

        this._syncAfterLightingMutation();
        this.requestRender();
    }

    _bindBeginnerLightControls() {
        const { signal } = this._abortController;

        this.beginnerWarmthPills?.querySelectorAll('.apt-warmth-btn').forEach((btn) => {
            btn.addEventListener(
                'click',
                () => {
                    const kelvin = Number(btn.dataset.kelvin);
                    if (!Number.isFinite(kelvin)) return;
                    const durationMs = this._prefersReducedMotion() ? 0 : 200;
                    this._applyBeginnerKelvin(kelvin, { durationMs });
                },
                { signal }
            );
        });

        this.beginnerKelvin?.addEventListener(
            'input',
            () => {
                this._applyBeginnerKelvin(Number(this.beginnerKelvin.value), { durationMs: 0 });
            },
            { signal }
        );

        this.beginnerKelvin?.addEventListener(
            'keydown',
            (e) => {
                let delta = 0;
                if (e.key === 'PageUp') delta = 500;
                else if (e.key === 'PageDown') delta = -500;
                else if (e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowUp')) delta = 500;
                else if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowDown'))
                    delta = -500;
                if (delta === 0) return;
                e.preventDefault();
                const min = Number(this.beginnerKelvin.min) || 1800;
                const max = Number(this.beginnerKelvin.max) || 10000;
                const current = Number(this.beginnerKelvin.value) || 4000;
                const next = Math.max(
                    min,
                    Math.min(max, Math.round((current + delta) / 100) * 100)
                );
                this.beginnerKelvin.value = String(next);
                this._applyBeginnerKelvin(next, { durationMs: 0 });
            },
            { signal }
        );

        this.beginnerPower?.addEventListener(
            'change',
            (e) => {
                this._exitCompareViewIfActive();
                const checked = Boolean(e.target.checked);
                if (this.isolationMode === 'rig' && checked) {
                    this._resetIsolationStateOnly();
                }
                for (const zoneId of ZONE_IDS) {
                    this.lightingController.setZoneEnabled(zoneId, checked);
                }
                this._syncAfterLightingMutation();
                this.requestRender();
            },
            { signal }
        );

        this.beginnerIntensity?.addEventListener(
            'input',
            (e) => {
                this._exitCompareViewIfActive();
                const val = Number(e.target.value);
                for (const zoneId of ZONE_IDS) {
                    this.lightingController.setZoneIntensity(zoneId, val);
                }
                const pct = `${Math.round(val * 100)}%`;
                this.beginnerIntensity.setAttribute('aria-valuetext', pct);
                if (this.beginnerIntensityVal) {
                    this.beginnerIntensityVal.textContent = pct;
                }
                this._syncAfterLightingMutation();
                this.requestRender();
            },
            { signal }
        );
    }

    _syncBeginnerLightCard(state = this.lightingController.getState()) {
        if (!this.beginnerLightCard) return;
        const zoneEntries = ZONE_IDS.map((id) => state?.zones?.[id]).filter(Boolean);
        const enabledZones = zoneEntries.filter((z) => Boolean(z.enabled));

        if (this.beginnerPower) {
            this.beginnerPower.checked = enabledZones.length > 0;
        }
        this.beginnerLightCard.classList.toggle('off', enabledZones.length === 0);

        const kelvinZone =
            enabledZones.find((z) => Number.isFinite(Number(z.kelvin))) ||
            zoneEntries.find((z) => Number.isFinite(Number(z.kelvin))) ||
            null;
        const displayKelvin = kelvinZone ? Math.round(Number(kelvinZone.kelvin)) : 4000;
        const kelvinText = `${displayKelvin}K`;

        if (this.beginnerKelvin) {
            this.beginnerKelvin.value = String(displayKelvin);
            this.beginnerKelvin.setAttribute('aria-valuetext', kelvinText);
        }
        if (this.beginnerKelvinVal) {
            this.beginnerKelvinVal.textContent = kelvinText;
        }
        this.beginnerWarmthPills?.querySelectorAll('.apt-warmth-btn').forEach((btn) => {
            const k = Number(btn.dataset.kelvin);
            const active = Boolean(kelvinZone) && displayKelvin === k;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });

        const intensityPool = enabledZones.length > 0 ? enabledZones : zoneEntries;
        const avgIntensity =
            intensityPool.length > 0
                ? intensityPool.reduce((sum, z) => sum + (Number(z.intensity) || 0), 0) /
                  intensityPool.length
                : 1;
        const pct = `${Math.round(avgIntensity * 100)}%`;

        if (this.beginnerIntensity) {
            this.beginnerIntensity.value = String(Number(avgIntensity.toFixed(2)));
            this.beginnerIntensity.setAttribute('aria-valuetext', pct);
        }
        if (this.beginnerIntensityVal) {
            this.beginnerIntensityVal.textContent = pct;
        }
    }

    _bindViewpointsAndMoods() {
        const { signal } = this._abortController;
        this.viewpointsGrid?.querySelectorAll('[data-viewpoint]').forEach((btn) => {
            btn.addEventListener(
                'click',
                () => {
                    const vpId = btn.dataset.viewpoint;
                    if (vpId) this.teleportToViewpoint(vpId);
                },
                { signal }
            );
        });

        this.moodsGrid?.querySelectorAll('[data-mood]').forEach((btn) => {
            btn.addEventListener(
                'click',
                () => {
                    const moodId = btn.dataset.mood;
                    if (moodId) this.applyMoodPreset(moodId);
                },
                { signal }
            );
        });
    }

    announce(message) {
        if (!this.srAnnouncer) return;
        const text = String(message || '').trim();
        if (!text) return;
        this.srAnnouncer.textContent =
            this.srAnnouncer.textContent === text ? `${text}\u200B` : text;
    }

    announceZoneToggle(zoneId, enabled) {
        if (!zoneId) return;
        const copy = getApartmentCopy(this.lang);
        const zoneName = getZoneLabel(zoneId, this.lang).name;
        const stateLabel = enabled ? copy.announcer.zoneOn : copy.announcer.zoneOff;
        this.announce(
            copy.announcer.zoneToggle.replace('{zone}', zoneName).replace('{state}', stateLabel)
        );
    }

    _syncCvdFilterDefs() {
        for (const mode of CVD_MODES) {
            if (mode === 'normal') continue;
            const filterEl = document.getElementById(`cvd-${mode}`);
            const matrixEl = filterEl?.querySelector('feColorMatrix');
            if (matrixEl) {
                matrixEl.setAttribute('values', getCvdFilterValues(mode));
            }
        }
    }

    _bindVisionControls() {
        const { signal } = this._abortController;
        this.visionGrid?.querySelectorAll('[data-cvd]').forEach((btn) => {
            btn.addEventListener(
                'click',
                () => {
                    const mode = btn.dataset.cvd;
                    if (mode) this.setCvdMode(mode);
                },
                { signal }
            );
        });
        this.monoQuickBtn?.addEventListener(
            'click',
            () => {
                this.toggleMonoMode();
            },
            { signal }
        );
    }

    _syncVisionBadge() {
        if (!this.visionBadgeEl) return;
        const copy = getApartmentCopy(this.lang);
        const parts = [];
        if (this.cvdMode !== 'normal') {
            parts.push(copy.controls.vision[this.cvdMode] || this.cvdMode);
        }
        if (this._showingSnapshotA) {
            parts.push(copy.controls.abShortBadge);
        }
        if (parts.length > 0) {
            this.visionBadgeEl.textContent = parts.join(' · ');
            this.visionBadgeEl.hidden = false;
        } else {
            this.visionBadgeEl.textContent = '';
            this.visionBadgeEl.hidden = true;
        }
    }

    setCvdMode(mode, { announce = true } = {}) {
        const nextMode = CVD_MODES.includes(mode) ? mode : 'normal';
        this.cvdMode = nextMode;
        if (nextMode !== 'monochrome') {
            this._lastNonMonoCvdMode = nextMode;
        }

        if (this.canvasEl) {
            this.canvasEl.style.filter = nextMode === 'normal' ? '' : `url(#cvd-${nextMode})`;
            if (this.canvasEl.dataset) {
                this.canvasEl.dataset.cvd = nextMode;
            }
        }

        this.visionGrid?.querySelectorAll('[data-cvd]').forEach((btn) => {
            const active = btn.dataset.cvd === nextMode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });

        if (this.monoQuickBtn) {
            const isMono = nextMode === 'monochrome';
            this.monoQuickBtn.classList.toggle('active', isMono);
            this.monoQuickBtn.setAttribute('aria-pressed', String(isMono));
        }
        this._syncVisionBadge();

        this.updateLabCheck();
        this.evaluateProgression();

        if (announce) {
            const copy = getApartmentCopy(this.lang);
            const label = copy.controls.vision[nextMode] || nextMode;
            this.announce(copy.announcer.cvdChanged.replace('{mode}', label));
        }

        return nextMode;
    }

    toggleMonoMode({ announce = true } = {}) {
        const nextMode =
            this.cvdMode === 'monochrome' ? this._lastNonMonoCvdMode || 'normal' : 'monochrome';
        return this.setCvdMode(nextMode, { announce });
    }

    _bindCompareControls() {
        const { signal } = this._abortController;
        this.abStoreBtn?.addEventListener(
            'click',
            () => {
                this.storeSnapshotA();
            },
            { signal }
        );
        this.abCompareBtn?.addEventListener(
            'click',
            () => {
                this.toggleCompareAB();
            },
            { signal }
        );
        this._syncCompareButtons();
    }

    _captureLightingSnapshot() {
        const state = this.lightingController.getState();
        return {
            lessonId: state.lessonId,
            syncZonesWithLesson: Boolean(state.syncZonesWithLesson),
            rigEnabled: Boolean(state.rigEnabled),
            rigIntensity: Number(state.rigIntensity) || 0,
            zones: Object.fromEntries(
                ZONE_IDS.map((zoneId) => {
                    const z = state.zones?.[zoneId] || {};
                    return [
                        zoneId,
                        {
                            enabled: Boolean(z.enabled),
                            intensity: Number(z.intensity) || 0,
                            color: z.color || '#ffc98a',
                            kelvin: Number.isFinite(z.kelvin) ? z.kelvin : null
                        }
                    ];
                })
            )
        };
    }

    _applyLightingSnapshot(snapshot) {
        if (!snapshot) return;
        if (typeof this.lightingController?.applyState === 'function') {
            this.lightingController.applyState(snapshot, { durationMs: 0 });
            return;
        }
        this.lightingController.setRigEnabled(Boolean(snapshot.rigEnabled), { durationMs: 0 });
        this.lightingController.setRigIntensity(Number(snapshot.rigIntensity) || 0, {
            durationMs: 0
        });
        for (const zoneId of ZONE_IDS) {
            const z = snapshot.zones?.[zoneId];
            if (!z) continue;
            this.lightingController.setZoneEnabled(zoneId, Boolean(z.enabled), { durationMs: 0 });
            this.lightingController.setZoneIntensity(zoneId, Number(z.intensity) || 0, {
                durationMs: 0
            });
            if (Number.isFinite(z.kelvin)) {
                this.lightingController.setZoneTemperature(zoneId, z.kelvin, { durationMs: 0 });
            } else if (typeof z.color === 'string') {
                this.lightingController.setZoneColor(zoneId, z.color, { durationMs: 0 });
            }
        }
    }

    _exitCompareViewIfActive() {
        if (this._applyingCompareSnapshot || !this._showingSnapshotA) return;
        this._showingSnapshotA = false;
        this._syncCompareButtons();
    }

    _syncCompareButtons() {
        const copy = getApartmentCopy(this.lang);
        const hasA = Boolean(this._snapshotA);
        if (this.abStoreBtn) {
            this.abStoreBtn.textContent = hasA ? copy.controls.abUpdate : copy.controls.abStore;
        }
        if (this.abCompareBtn) {
            this.abCompareBtn.disabled = !hasA;
            this.abCompareBtn.classList.toggle('active', this._showingSnapshotA);
            this.abCompareBtn.setAttribute('aria-pressed', String(this._showingSnapshotA));
            this.abCompareBtn.setAttribute('aria-label', copy.controls.abCompareAria);
            this.abCompareBtn.textContent = this._showingSnapshotA
                ? copy.controls.abViewingA
                : copy.controls.abCompare;
        }
        this._syncVisionBadge();
    }

    storeSnapshotA() {
        this._snapshotA = this._captureLightingSnapshot();
        this._snapshotB = null;
        this._showingSnapshotA = false;
        this._syncCompareButtons();
        const copy = getApartmentCopy(this.lang);
        this.announce(copy.announcer.abStored);
        return this._snapshotA;
    }

    toggleCompareAB() {
        if (!this._snapshotA) return false;
        const copy = getApartmentCopy(this.lang);

        this._applyingCompareSnapshot = true;
        try {
            this._resetIsolationStateOnly();
            if (!this._showingSnapshotA) {
                this._snapshotB = this._captureLightingSnapshot();
                this._applyLightingSnapshot(this._snapshotA);
                this._showingSnapshotA = true;
                this.comparedAB = true;
                this.announce(copy.announcer.abShowingA);
            } else {
                if (this._snapshotB) {
                    this._applyLightingSnapshot(this._snapshotB);
                }
                this._showingSnapshotA = false;
                this.announce(copy.announcer.abShowingB);
            }

            this._syncCompareButtons();
            this.syncControlsFromLighting();
            this.requestRender();
        } finally {
            this._applyingCompareSnapshot = false;
        }
        return true;
    }

    _bindIsolationControls() {
        const { signal } = this._abortController;
        this.isolationGroupEl?.querySelectorAll('[data-isolation]').forEach((btn) => {
            btn.addEventListener(
                'click',
                () => {
                    const mode = btn.dataset.isolation;
                    if (mode) this.setIsolationMode(mode);
                },
                { signal }
            );
        });
        this._syncIsolationButtons();
    }

    _syncIsolationButtons() {
        this.isolationGroupEl?.querySelectorAll('[data-isolation]').forEach((btn) => {
            const active = btn.dataset.isolation === this.isolationMode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
    }

    _resetIsolationStateOnly() {
        if (this.isolationMode === 'all' && !this._isolationSnapshot) return;
        this.isolationMode = 'all';
        this._isolationSnapshot = null;
        this._syncIsolationButtons();
    }

    setIsolationMode(mode, { announce = true } = {}) {
        const nextMode = ISOLATION_MODES.includes(mode) ? mode : 'all';
        if (nextMode === this.isolationMode) return this.isolationMode;

        const currentState = this.lightingController.getState();
        this._exitCompareViewIfActive();

        this._applyingIsolation = true;
        try {
            if (nextMode === 'rig') {
                if (this.isolationMode === 'all') {
                    this._isolationSnapshot = {
                        rigEnabled: Boolean(currentState.rigEnabled),
                        zones: Object.fromEntries(
                            ZONE_IDS.map((id) => [id, Boolean(currentState.zones?.[id]?.enabled)])
                        )
                    };
                } else if (this.isolationMode === 'practicals') {
                    const prevRig = this._isolationSnapshot?.rigEnabled ?? true;
                    this._isolationSnapshot = {
                        rigEnabled: Boolean(prevRig),
                        zones: Object.fromEntries(
                            ZONE_IDS.map((id) => [id, Boolean(currentState.zones?.[id]?.enabled)])
                        )
                    };
                }

                this.lightingController.setRigEnabled(true, { durationMs: 0 });
                for (const zoneId of ZONE_IDS) {
                    this.lightingController.setZoneEnabled(zoneId, false, { durationMs: 0 });
                }
                this.isolationMode = 'rig';
            } else if (nextMode === 'practicals') {
                if (this.isolationMode === 'all') {
                    this._isolationSnapshot = {
                        rigEnabled: Boolean(currentState.rigEnabled),
                        zones: null
                    };
                } else if (this.isolationMode === 'rig') {
                    const savedZones = this._isolationSnapshot?.zones;
                    if (savedZones) {
                        for (const zoneId of ZONE_IDS) {
                            this.lightingController.setZoneEnabled(
                                zoneId,
                                Boolean(savedZones[zoneId]),
                                { durationMs: 0 }
                            );
                        }
                    }
                    this._isolationSnapshot = {
                        rigEnabled: Boolean(this._isolationSnapshot?.rigEnabled ?? true),
                        zones: null
                    };
                }

                this.lightingController.setRigEnabled(false, { durationMs: 0 });
                this.isolationMode = 'practicals';
            } else {
                const snap = this._isolationSnapshot;
                if (snap) {
                    if (this.isolationMode === 'rig' && snap.zones) {
                        for (const zoneId of ZONE_IDS) {
                            this.lightingController.setZoneEnabled(
                                zoneId,
                                Boolean(snap.zones[zoneId]),
                                { durationMs: 0 }
                            );
                        }
                    }
                    this.lightingController.setRigEnabled(Boolean(snap.rigEnabled), {
                        durationMs: 0
                    });
                }
                this.isolationMode = 'all';
                this._isolationSnapshot = null;
            }

            this._syncIsolationButtons();
            this.syncControlsFromLighting({ fromLightingMutation: false });
            this.requestRender();
        } finally {
            this._applyingIsolation = false;
        }

        if (announce) {
            const copy = getApartmentCopy(this.lang);
            const label = copy.controls.isolation[this.isolationMode] || this.isolationMode;
            this.announce(copy.announcer.isolationChanged.replace('{mode}', label));
        }

        return this.isolationMode;
    }

    _resolveTelemetry(state = this.lightingController.getState()) {
        const exposure = this._getCurrentExposure();
        if (typeof this.lightingController?.getPhotometricTelemetry === 'function') {
            return this.lightingController.getPhotometricTelemetry({ exposure });
        }

        // Pure fallback for lightweight test mocks without getPhotometricTelemetry()
        const activeKelvins = [];
        let enabledZoneCount = 0;
        let practicalLux = 0;
        const zones = {};
        for (const zoneId of ZONE_IDS) {
            const z = state?.zones?.[zoneId] || {};
            const on = Boolean(z.enabled) && (Number(z.intensity) || 0) > 0;
            const zLux = on ? Number(z.intensity) || 0 : 0;
            if (on) {
                enabledZoneCount++;
                if (Number.isFinite(z.kelvin)) activeKelvins.push(z.kelvin);
            }
            practicalLux += zLux;
            zones[zoneId] = {
                enabled: Boolean(z.enabled),
                intensity: Number(z.intensity) || 0,
                color: z.color || WARMTH_PRESETS.warm,
                kelvin: Number.isFinite(z.kelvin) ? z.kelvin : null,
                lux: Number(zLux.toFixed(3))
            };
        }
        const rigEnabled = Boolean(state?.rigEnabled);
        const rigIntensity = Number(state?.rigIntensity) || 0;
        const rigLux = rigEnabled && rigIntensity > 0 ? rigIntensity : 0;
        const totalLux = practicalLux + rigLux;
        const rigSharePct = totalLux > 1e-6 ? Number(((rigLux / totalLux) * 100).toFixed(1)) : 0;
        const practicalSharePct = totalLux > 1e-6 ? Number((100 - rigSharePct).toFixed(1)) : 0;
        const minK = activeKelvins.length > 0 ? Math.min(...activeKelvins) : null;
        const maxK = activeKelvins.length > 0 ? Math.max(...activeKelvins) : null;
        const keyToFillRatio =
            rigLux > 0 && practicalLux > 0
                ? Number(
                      (Math.max(rigLux, practicalLux) / Math.min(rigLux, practicalLux)).toFixed(2)
                  )
                : enabledZoneCount >= 2
                  ? 2.0
                  : null;
        return {
            lessonId: state?.lessonId || 'hsv',
            rigEnabled,
            rigIntensity,
            exposure: Number(exposure.toFixed(2)),
            keyToFillRatio,
            contrastStopsEv:
                keyToFillRatio !== null ? Number(Math.log2(keyToFillRatio).toFixed(2)) : null,
            practicalLux,
            rigLux,
            totalLux,
            practicalSharePct,
            rigSharePct,
            cctRange: {
                min: minK,
                max: maxK,
                deltaK: minK !== null && maxK !== null ? maxK - minK : 0,
                activeKelvins: [...activeKelvins].sort((a, b) => a - b)
            },
            activeLightCount: enabledZoneCount + (rigEnabled ? 3 : 0),
            enabledZoneCount,
            zones
        };
    }

    updatePhotometricMeter(state = this.lightingController.getState(), telemetry = null) {
        const t = telemetry || this._resolveTelemetry(state);
        const copy = getApartmentCopy(this.lang);
        const mCopy = copy.controls.meter;

        const keyFillText =
            t.keyToFillRatio !== null && Number.isFinite(t.contrastStopsEv)
                ? `${t.keyToFillRatio.toFixed(1)}:1 · ${t.contrastStopsEv >= 0 ? '+' : ''}${t.contrastStopsEv.toFixed(1)} EV`
                : '—';
        const contrastTier = classifyContrastRatio(t.keyToFillRatio, t.activeLightCount);
        const contrastText = mCopy.contrast[contrastTier] || contrastTier;

        const practRounded = Math.round(t.practicalSharePct || 0);
        const rigRounded = Math.round(t.rigSharePct || 0);
        const shareText = `${practRounded}% / ${rigRounded}%`;

        let cctText = '—';
        let cctSub = mCopy.cctZonesOff;
        if (t.cctRange?.min !== null && t.cctRange?.max !== null) {
            cctText =
                t.cctRange.min === t.cctRange.max
                    ? `${t.cctRange.min}K`
                    : `${t.cctRange.min}–${t.cctRange.max}K`;
            cctSub = t.cctRange.deltaK >= 400 ? `Δ ${t.cctRange.deltaK}K` : mCopy.cctUniform;
        } else if (t.enabledZoneCount > 0) {
            cctText = mCopy.cctTint;
            cctSub = mCopy.cctNonKelvin;
        }

        const expText = `${Number(t.exposure || 1.15).toFixed(2)} · ${t.enabledZoneCount}/${ZONE_IDS.length}`;
        const lightsText = mCopy.lightsCount.replace('{count}', String(t.activeLightCount || 0));

        const prev = this._lastMeterCache;
        if (!prev || prev.keyFillText !== keyFillText) {
            if (this.meterKeyFillEl) this.meterKeyFillEl.textContent = keyFillText;
        }
        if (!prev || prev.contrastText !== contrastText) {
            if (this.meterContrastEl) this.meterContrastEl.textContent = contrastText;
        }
        if (!prev || prev.shareText !== shareText) {
            if (this.meterShareEl) this.meterShareEl.textContent = shareText;
        }
        if (!prev || prev.practRounded !== practRounded) {
            if (this.meterBarPracticalsEl) {
                this.meterBarPracticalsEl.style.width = `${Math.max(0, Math.min(100, practRounded))}%`;
            }
        }
        if (!prev || prev.rigRounded !== rigRounded) {
            if (this.meterBarRigEl) {
                this.meterBarRigEl.style.width = `${Math.max(0, Math.min(100, rigRounded))}%`;
            }
        }
        if (!prev || prev.cctText !== cctText) {
            if (this.meterCctEl) this.meterCctEl.textContent = cctText;
        }
        if (!prev || prev.cctSub !== cctSub) {
            if (this.meterCctSubEl) this.meterCctSubEl.textContent = cctSub;
        }
        if (!prev || prev.expText !== expText) {
            if (this.meterExposureEl) this.meterExposureEl.textContent = expText;
        }
        if (!prev || prev.lightsText !== lightsText) {
            if (this.meterLightsEl) this.meterLightsEl.textContent = lightsText;
        }

        this._lastMeterCache = {
            keyFillText,
            contrastText,
            shareText,
            practRounded,
            rigRounded,
            cctText,
            cctSub,
            expText,
            lightsText
        };
        return t;
    }

    updateLabCheck(state = this.lightingController.getState(), telemetry = null) {
        const t = telemetry || this._resolveTelemetry(state);
        const lessonId = this.presetIds[this.currentLessonIndex] || state?.lessonId || 'hsv';
        const result = evaluateApartmentLabCheck({
            lessonId,
            state,
            telemetry: t,
            cvdMode: this.cvdMode,
            isolationMode: this.isolationMode,
            lang: this.lang
        });

        const prev = this._lastLabCheckCache;
        if (this.labCheckEl && (!prev || prev.status !== result.status)) {
            this.labCheckEl.dataset.status = result.status;
        }
        if (this.labCheckBadgeEl && (!prev || prev.badge !== result.badge)) {
            this.labCheckBadgeEl.textContent = result.badge;
        }
        if (this.labCheckReadingEl && (!prev || prev.reading !== result.reading)) {
            this.labCheckReadingEl.textContent = result.reading;
        }
        if (this.labCheckTweakEl && (!prev || prev.tweak !== result.tweak)) {
            this.labCheckTweakEl.textContent = result.tweak;
        }
        this._lastLabCheckCache = result;
        return result;
    }

    /**
     * Lightweight per-frame telemetry & lab-check refresh called while smooth
     * lighting transitions interpolate and on their final settling frame.
     * Diff-cached so DOM writes only occur when formatted readouts change.
     */
    refreshLiveTelemetry() {
        const state = this.lightingController.getState();
        const telemetry = this.updatePhotometricMeter(state);
        this.updateLabCheck(state, telemetry);
        return telemetry;
    }

    setExposure(value) {
        const clamped = Math.max(0.5, Math.min(2.0, Number(value) || 1.15));
        this._exposure = clamped;
        const formatted = clamped.toFixed(2);
        if (this.exposureInput) {
            this.exposureInput.value = String(clamped);
            this.exposureInput.setAttribute('aria-valuetext', formatted);
        }
        if (this.exposureVal) {
            this.exposureVal.textContent = formatted;
        }
        this.onExposureChange?.(clamped);
        const state = this.lightingController.getState();
        const telemetry = this.updatePhotometricMeter(state);
        this.updateLabCheck(state, telemetry);
        this.requestRender();
        return clamped;
    }

    _resolveStudioBackHref(lang, baseUrl = this._baseUrl ?? import.meta.env?.BASE_URL) {
        const currentParams = new URLSearchParams(
            typeof window !== 'undefined' && window.location ? window.location.search : ''
        );
        const options = { baseUrl };
        if (currentParams.has('embed')) {
            options.embed = currentParams.get('embed');
        }
        return buildLocalizedPageHref('studio.html', lang, options);
    }

    clearActiveViewpoint() {
        this._activeViewpoint = null;
        this._activeViewpointAnchor = null;
        this.viewpointsGrid?.querySelectorAll('[data-viewpoint]').forEach((btn) => {
            btn.classList.remove('active');
            btn.setAttribute('aria-pressed', 'false');
        });
    }

    clearViewpointIfMoved(position, threshold = VIEWPOINT_DISPLACEMENT_THRESHOLD) {
        if (!this._activeViewpoint || !this._activeViewpointAnchor || !position) return false;
        const dx = Number(position.x) - this._activeViewpointAnchor.x;
        const dz = Number(position.z) - this._activeViewpointAnchor.z;
        if (Math.hypot(dx, dz) > threshold) {
            this.clearActiveViewpoint();
            return true;
        }
        return false;
    }

    teleportToViewpoint(viewpointId = 'spawn', { announce = true } = {}) {
        const vp = APARTMENT.viewpoints?.[viewpointId] || APARTMENT.viewpoints?.spawn;
        if (!vp || !this.walkController?.teleportTo) return false;

        const ok = this.walkController.teleportTo(vp);
        if (!ok) return false;

        this._activeViewpoint = viewpointId;
        this._activeViewpointAnchor = { x: vp.x, z: vp.z };
        this.viewpointsGrid?.querySelectorAll('[data-viewpoint]').forEach((btn) => {
            const active = btn.dataset.viewpoint === viewpointId;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });

        if (announce) {
            const copy = getApartmentCopy(this.lang);
            const vpLabel = copy.controls.viewpoints[viewpointId] || viewpointId;
            this.announce(copy.announcer.viewpointChanged.replace('{viewpoint}', vpLabel));
        }

        if (this.onLook) this.onLook();
        this.evaluateProgression();
        this.requestRender();
        return true;
    }

    _syncAfterLightingMutation() {
        if (typeof this.lightingController?.onChange !== 'function') {
            this.syncControlsFromLighting();
        }
    }

    applyMoodPreset(moodId, { announce = true } = {}) {
        if (!this.lightingController?.applyMoodPreset) return false;
        const opts = this._prefersReducedMotion() ? { durationMs: 0 } : undefined;
        const ok = opts
            ? this.lightingController.applyMoodPreset(moodId, opts)
            : this.lightingController.applyMoodPreset(moodId);
        if (!ok) return false;
        this._syncAfterLightingMutation();
        if (announce) {
            const copy = getApartmentCopy(this.lang);
            const moodLabel = copy.controls.moods[moodId] || moodId;
            this.announce(copy.announcer.moodChanged.replace('{mood}', moodLabel));
        }
        this.requestRender();
        return true;
    }

    _safeRevokeObjectUrl(url) {
        if (!url) return;
        try {
            URL.revokeObjectURL(url);
        } catch {
            // Ignore revoke failures in non-browser contexts
        }
    }

    _revokeTrackedBlobUrl(url) {
        if (!this._pendingBlobRevokes.has(url)) return;
        const timerId = this._pendingBlobRevokes.get(url);
        clearTimeout(timerId);
        this._pendingBlobRevokes.delete(url);
        this._safeRevokeObjectUrl(url);
    }

    _showUnityFeedback(message, { tone = 'success', announce = true, copyKey = null } = {}) {
        if (!message || this._destroyed) return;
        this._lastUnityFeedbackKey = copyKey;
        if (this.unityFeedbackEl) {
            this.unityFeedbackEl.dataset.tone = tone === 'error' ? 'error' : 'success';
            this.unityFeedbackEl.textContent = message;
            this.unityFeedbackEl.hidden = false;
            if (this._unityFeedbackTimer) {
                clearTimeout(this._unityFeedbackTimer);
                this._unityFeedbackTimer = null;
            }
            this._unityFeedbackTimer = setTimeout(() => {
                this._unityFeedbackTimer = null;
                this._lastUnityFeedbackKey = null;
                if (this.unityFeedbackEl) this.unityFeedbackEl.hidden = true;
            }, 5000);
        }
        if (announce) {
            this.announce(message);
        }
    }

    async exportPracticeSheetPng() {
        const copy = getApartmentCopy(this.lang);
        try {
            const { exportApartmentPracticeSheet } = await import('./apartment-exporter.js');
            if (this._destroyed) return null;

            const state = this.lightingController.getState();
            const telemetry = this._resolveTelemetry(state);
            const moodId = this._matchActiveMood(state);

            const result = await exportApartmentPracticeSheet({
                canvas: this.canvasEl,
                renderSync: this.renderSync,
                state,
                telemetry,
                lang: this.lang,
                moodId,
                viewpointId: this._activeViewpoint || 'spawn',
                cvdMode: this.cvdMode,
                isolationMode: this.isolationMode
            });

            this._showUnityFeedback(copy.controls.sheetExported, {
                tone: 'success',
                copyKey: 'sheetExported'
            });
            return result;
        } catch {
            this._showUnityFeedback(copy.controls.sheetExportError, {
                tone: 'error',
                copyKey: 'sheetExportError'
            });
            return null;
        }
    }

    async exportUnityPreset() {
        const copy = getApartmentCopy(this.lang);
        let url = null;
        let anchor = null;
        let scheduledRevoke = false;

        try {
            const { exportApartmentToUnityPreset } = await import('./unity-bridge.js');
            if (this._destroyed) return null;

            const lightingState = this.lightingController.getState();
            const cameraPose = this.getCameraPose
                ? this.getCameraPose()
                : {
                      position: {
                          x: this.walkController.position.x,
                          y: this.walkController.eyeHeight,
                          z: this.walkController.position.z
                      },
                      yaw: this.walkController.yaw,
                      pitch: this.walkController.pitch
                  };

            const payload = exportApartmentToUnityPreset({
                lightingState,
                cameraPose,
                lessonId: lightingState.lessonId
            });

            const json = JSON.stringify(payload, null, 2);
            const blob = new Blob([json], { type: 'application/json' });
            url = URL.createObjectURL(blob);
            anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = `apartment4a-${payload.lessonId || 'preset'}.json`;
            document.body.appendChild(anchor);
            anchor.click();

            if (!this._destroyed) {
                const trackedUrl = url;
                const revokeTimer = setTimeout(() => {
                    this._revokeTrackedBlobUrl(trackedUrl);
                }, 1000);
                this._pendingBlobRevokes.set(trackedUrl, revokeTimer);
                scheduledRevoke = true;
            }

            this._showUnityFeedback(copy.controls.unityExported, {
                tone: 'success',
                copyKey: 'unityExported'
            });
            return payload;
        } catch {
            this._showUnityFeedback(copy.controls.unityExportError, {
                tone: 'error',
                copyKey: 'unityExportError'
            });
            return null;
        } finally {
            if (anchor?.parentNode) {
                anchor.remove();
            }
            if (url && !scheduledRevoke) {
                this._safeRevokeObjectUrl(url);
            }
        }
    }

    async importUnityPreset(file) {
        const copy = getApartmentCopy(this.lang);
        try {
            if (!file || typeof file !== 'object') {
                return null;
            }

            const fileName = typeof file.name === 'string' ? file.name.trim().toLowerCase() : '';
            const mime =
                typeof file.type === 'string' ? file.type.split(';')[0].trim().toLowerCase() : '';
            const size = Number(file.size);

            if (!fileName.endsWith('.json') || !ALLOWED_JSON_MIME_TYPES.has(mime)) {
                this._showUnityFeedback(copy.controls.unityImportError, {
                    tone: 'error',
                    copyKey: 'unityImportError'
                });
                return null;
            }

            if (!Number.isFinite(size) || size <= 0) {
                this._showUnityFeedback(copy.controls.unityImportError, {
                    tone: 'error',
                    copyKey: 'unityImportError'
                });
                return null;
            }

            if (size > MAX_UNITY_PRESET_BYTES) {
                this._showUnityFeedback(copy.controls.unityImportTooLarge, {
                    tone: 'error',
                    copyKey: 'unityImportTooLarge'
                });
                return null;
            }

            const sliced =
                typeof file.slice === 'function' ? file.slice(0, MAX_UNITY_PRESET_BYTES + 1) : file;
            const raw =
                typeof sliced.text === 'function'
                    ? await sliced.text()
                    : await new Response(sliced).text();
            if (this._destroyed) return null;

            const { parseUnityPresetJson, importUnityPresetToApartment } =
                await import('./unity-bridge.js');
            if (this._destroyed) return null;

            const parsed = parseUnityPresetJson(raw, {
                maxBytes: MAX_UNITY_PRESET_BYTES,
                maxDepth: 16
            });
            const imported = importUnityPresetToApartment(parsed);

            this._exitCompareViewIfActive();
            if (typeof this.lightingController?.applyState === 'function') {
                this.lightingController.applyState(imported, { durationMs: 0 });
            } else {
                this._applyLightingSnapshot(imported);
            }

            if (imported.camera?.position) {
                const cam = imported.camera;
                const pose = {
                    x: cam.position.x,
                    z: cam.position.z,
                    yaw: cam.yaw,
                    pitch: cam.pitch
                };
                const teleported =
                    typeof this.onTeleport === 'function'
                        ? this.onTeleport(pose)
                        : this.walkController?.teleportTo?.(pose);
                if (teleported !== false) {
                    this.clearActiveViewpoint();
                    if (this.onLook) this.onLook();
                }
            }

            this._syncAfterLightingMutation();
            this.requestRender();
            this._showUnityFeedback(copy.controls.unityImported, {
                tone: 'success',
                copyKey: 'unityImported'
            });
            return imported;
        } catch {
            this._showUnityFeedback(copy.controls.unityImportError, {
                tone: 'error',
                copyKey: 'unityImportError'
            });
            return null;
        } finally {
            if (this.importUnityInput) {
                this.importUnityInput.value = '';
            }
        }
    }

    applyLanguage(lang) {
        this.lang = normalizeLanguage(lang);
        storeLanguage(this.lang);
        applyApartmentTranslations(this.lang);
        syncLanguageUrl(this.lang);

        const backLink = document.querySelector('.apt-back');
        if (backLink) {
            backLink.setAttribute('href', this._resolveStudioBackHref(this.lang));
        }

        document.querySelectorAll('.apt-lang-btn').forEach((btn) => {
            const active = btn.dataset.lang === this.lang;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });

        this._renderLessonContent();
        this._renderZoneCards();
        this._syncCompareButtons();
        this._syncVisionBadge();
        this._syncProgressionVisibility();
        this._renderProgressionUI();
        this.syncControlsFromLighting({ fromLightingMutation: false, evaluate: false });
        if (this.unityFeedbackEl && !this.unityFeedbackEl.hidden && this._lastUnityFeedbackKey) {
            const copy = getApartmentCopy(this.lang);
            const translated = copy.controls?.[this._lastUnityFeedbackKey];
            if (typeof translated === 'string') {
                this.unityFeedbackEl.textContent = translated;
            }
        }
        if (this._lastSwitchPromptZone) {
            const zone = this._lastSwitchPromptZone;
            const touchMode = this._lastSwitchPromptTouchMode;
            this._lastSwitchPromptZone = null;
            this.setSwitchPrompt(zone, touchMode === null ? {} : { touchMode });
        }
        this.setRenderActive(this._lastRenderActive ?? true);
        this.onLanguageChange?.(this.lang);
    }

    _bindLessonControls() {
        const { signal } = this._abortController;
        this.btnPrev?.addEventListener(
            'click',
            () => {
                const next =
                    (this.currentLessonIndex - 1 + this.presetIds.length) % this.presetIds.length;
                if (this.currentStage >= 4 || this.presetIds[next] !== 'hsv') {
                    this.lessonChanged = true;
                }
                this.selectLessonByIndex(next);
            },
            { signal }
        );

        this.btnNext?.addEventListener(
            'click',
            () => {
                const next = (this.currentLessonIndex + 1) % this.presetIds.length;
                if (this.currentStage >= 4 || this.presetIds[next] !== 'hsv') {
                    this.lessonChanged = true;
                }
                this.selectLessonByIndex(next);
            },
            { signal }
        );

        this._renderLessonPills();
    }

    _renderLessonPills() {
        if (!this.lessonPills) return;
        const { signal } = this._abortController;
        clearChildren(this.lessonPills);
        const copy = getApartmentCopy(this.lang);
        this.presetIds.forEach((id, idx) => {
            const preset = getPreset(id, this.lang);
            const label = `${copy.teach.lessonLabel} ${idx + 1}: ${preset.name}`;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'apt-lesson-dot';
            btn.textContent = String(idx + 1);
            btn.dataset.lessonId = id;
            btn.setAttribute('aria-label', label);
            btn.title = label;
            btn.addEventListener(
                'click',
                () => {
                    if (this.currentStage >= 4 || id !== 'hsv') {
                        this.lessonChanged = true;
                    }
                    this.selectLessonByIndex(idx);
                },
                { signal }
            );
            this.lessonPills.appendChild(btn);
        });
    }

    selectLessonByIndex(index, { durationMs = 500, announce = true } = {}) {
        if (this.presetIds.length === 0) return;
        this.currentLessonIndex =
            ((index % this.presetIds.length) + this.presetIds.length) % this.presetIds.length;
        const lessonId = this.presetIds[this.currentLessonIndex];
        const effectiveDuration = this._prefersReducedMotion() ? 0 : durationMs;

        this.lightingController.setLesson(lessonId, { durationMs: effectiveDuration });
        this.requestRender();

        this._renderLessonContent();
        this._syncAfterLightingMutation();

        if (announce) {
            const copy = getApartmentCopy(this.lang);
            const preset = getPreset(lessonId, this.lang);
            this.announce(
                copy.announcer.lessonChanged
                    .replace('{index}', String(this.currentLessonIndex + 1))
                    .replace('{total}', String(this.presetIds.length))
                    .replace('{name}', preset.name)
            );
        }
    }

    _renderLessonContent() {
        const lessonId = this.presetIds[this.currentLessonIndex] || 'hsv';
        const preset = getPreset(lessonId, this.lang);

        if (this.lessonCounter) {
            this.lessonCounter.textContent = `${this.currentLessonIndex + 1} / ${this.presetIds.length}`;
        }
        if (this.lessonTitle) this.lessonTitle.textContent = preset.name;
        if (this.lessonCategory) this.lessonCategory.textContent = preset.category;
        if (this.lessonGoal) this.lessonGoal.textContent = preset.goal;
        if (this.lessonTask) this.lessonTask.textContent = preset.practice?.task || '';
        if (this.lessonExpected) {
            this.lessonExpected.textContent = preset.practice?.expectedOutput || '';
        }

        if (this.capsuleSummary) {
            this.capsuleSummary.textContent = preset.capsule?.summary || '';
        }
        if (this.capsulePerceptual) {
            this.capsulePerceptual.textContent = preset.capsule?.perceptualNote || '';
        }
        if (this.capsuleCinema) {
            this.capsuleCinema.textContent = preset.culturalReferences?.cinema || '';
        }
        if (this.capsuleCaribbean) {
            this.capsuleCaribbean.textContent = preset.culturalReferences?.caribbean || '';
        }

        if (this.lessonObserve) {
            clearChildren(this.lessonObserve);
            (preset.whatToObserve || []).forEach((item) => {
                const li = document.createElement('li');
                li.textContent = item;
                this.lessonObserve.appendChild(li);
            });
        }

        if (this.lessonSwatches) {
            clearChildren(this.lessonSwatches);
            (preset.lights || []).forEach((l) => {
                const dot = document.createElement('span');
                dot.className = 'apt-swatch-dot';
                dot.style.background = l.color;
                const swatchLabel = `${l.name}: ${l.color}`;
                dot.title = swatchLabel;
                dot.setAttribute('role', 'img');
                dot.setAttribute('aria-label', swatchLabel);
                this.lessonSwatches.appendChild(dot);
            });
        }

        const copy = getApartmentCopy(this.lang);
        this.lessonPills?.querySelectorAll('.apt-lesson-dot').forEach((dot, idx) => {
            const active = idx === this.currentLessonIndex;
            const id = this.presetIds[idx];
            if (id) {
                const pillPreset = getPreset(id, this.lang);
                const label = `${copy.teach.lessonLabel} ${idx + 1}: ${pillPreset.name}`;
                dot.setAttribute('aria-label', label);
                dot.title = label;
            }
            dot.classList.toggle('active', active);
            dot.setAttribute('aria-current', active ? 'step' : 'false');
        });
    }

    _bindLightingControls() {
        const { signal } = this._abortController;
        if (this.rigIntensity && Number(this.rigIntensity.max) < 3) {
            this.rigIntensity.max = '3';
        }
        this.rigToggle?.addEventListener(
            'change',
            (e) => {
                this._exitCompareViewIfActive();
                if (this.isolationMode === 'practicals' && e.target.checked) {
                    this._resetIsolationStateOnly();
                } else if (this.isolationMode === 'rig' && !e.target.checked) {
                    this._resetIsolationStateOnly();
                }
                this.lightingController.setRigEnabled(e.target.checked);
                this._syncAfterLightingMutation();
                this.requestRender();
            },
            { signal }
        );

        this.rigIntensity?.addEventListener(
            'input',
            (e) => {
                this._exitCompareViewIfActive();
                const val = Number(e.target.value);
                this.lightingController.setRigIntensity(val);
                const pct = `${Math.round(val * 100)}%`;
                this.rigIntensity.setAttribute('aria-valuetext', pct);
                if (this.rigIntensityVal) {
                    this.rigIntensityVal.textContent = pct;
                }
                this._syncAfterLightingMutation();
                this.requestRender();
            },
            { signal }
        );

        this.exposureInput?.addEventListener(
            'input',
            (e) => {
                this.setExposure(Number(e.target.value));
            },
            { signal }
        );

        this.syncZonesToggle?.addEventListener(
            'change',
            (e) => {
                this._exitCompareViewIfActive();
                this.lightingController.setSyncZonesWithLesson(e.target.checked);
                this._syncAfterLightingMutation();
                this.requestRender();
            },
            { signal }
        );

        this.resetWarmBtn?.addEventListener(
            'click',
            () => {
                this._exitCompareViewIfActive();
                this.lightingController.resetWarmLighting();
                this._syncAfterLightingMutation();
                const copy = getApartmentCopy(this.lang);
                this.announce(copy.announcer.warmReset);
                this.requestRender();
            },
            { signal }
        );

        this._renderZoneCards();
    }

    _formatKelvinValueText(zState, syncZonesWithLesson = false) {
        if (Number.isFinite(zState?.kelvin)) {
            return `${zState.kelvin}K`;
        }
        const copy = getApartmentCopy(this.lang);
        return syncZonesWithLesson ? copy.controls.kelvinLessonTint : copy.controls.kelvinCustom;
    }

    _createChevronSvg(extraClass = '') {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('class', `apt-chevron-icon${extraClass ? ` ${extraClass}` : ''}`);
        svg.setAttribute('width', '16');
        svg.setAttribute('height', '16');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.75');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', 'm9 18 6-6-6-6');
        svg.appendChild(path);
        return svg;
    }

    _renderZoneCards() {
        if (!this.zonesList) return;
        const openZones = new Set();
        this.zonesList.querySelectorAll('.apt-zone-card').forEach((existingCard) => {
            if (existingCard.querySelector('.apt-zone-tune')?.open && existingCard.dataset.zoneId) {
                openZones.add(existingCard.dataset.zoneId);
            }
        });

        this._zoneCardsAbort?.abort();
        this._zoneCardsAbort = new AbortController();
        const { signal } = this._zoneCardsAbort;
        const copy = getApartmentCopy(this.lang);
        const state = this.lightingController.getState();
        clearChildren(this.zonesList);

        ZONE_IDS.forEach((zoneId) => {
            const meta = getZoneLabel(zoneId, this.lang);
            const zState = state.zones[zoneId] || {
                enabled: true,
                intensity: 1,
                color: WARMTH_PRESETS.warm,
                kelvin: null
            };

            const card = document.createElement('div');
            card.className = `apt-zone-card${zState.enabled ? '' : ' off'}`;
            card.dataset.zoneId = zoneId;

            const head = document.createElement('div');
            head.className = 'apt-zone-head';

            const titleGroup = document.createElement('div');
            titleGroup.className = 'apt-zone-title-group';
            if (meta.desc) titleGroup.title = meta.desc;

            const swatchDot = document.createElement('span');
            swatchDot.className = 'apt-zone-swatch';
            swatchDot.style.background = zState.color;
            swatchDot.setAttribute('aria-hidden', 'true');

            const title = document.createElement('h4');
            title.className = 'apt-zone-name';
            title.textContent = meta.name;
            titleGroup.append(swatchDot, title);

            const headRight = document.createElement('div');
            headRight.className = 'apt-zone-head-right';

            const readout = document.createElement('span');
            readout.className = 'apt-num-readout';
            readout.textContent = `${Math.round(zState.intensity * 100)}%`;

            const toggle = document.createElement('input');
            toggle.type = 'checkbox';
            toggle.className = 'apt-switch';
            toggle.checked = zState.enabled;
            toggle.setAttribute('role', 'switch');
            toggle.setAttribute('aria-label', `${meta.name} — ${copy.controls.zoneEnabled}`);
            toggle.addEventListener(
                'change',
                () => {
                    this._exitCompareViewIfActive();
                    if (this.isolationMode === 'rig' && toggle.checked) {
                        this._resetIsolationStateOnly();
                    }
                    this.lightingController.setZoneEnabled(zoneId, toggle.checked);
                    card.classList.toggle('off', !toggle.checked);
                    this._updateZoneSummary();
                    this._syncAfterLightingMutation();
                    this.announceZoneToggle(zoneId, toggle.checked);
                    this.requestRender();
                },
                { signal }
            );

            headRight.append(readout, toggle);
            head.append(titleGroup, headRight);

            const intensityId = `apt-zone-${zoneId}-intensity`;
            const sliderLabel = document.createElement('label');
            sliderLabel.className = 'sr-only';
            sliderLabel.htmlFor = intensityId;
            sliderLabel.textContent = copy.controls.zoneIntensity;

            const range = document.createElement('input');
            range.type = 'range';
            range.id = intensityId;
            range.className = 'apt-range';
            range.min = '0';
            range.max = '2';
            range.step = '0.05';
            range.value = String(zState.intensity);
            range.setAttribute('aria-label', `${meta.name} ${copy.controls.zoneIntensity}`);
            range.setAttribute('aria-valuetext', `${Math.round(zState.intensity * 100)}%`);
            range.addEventListener(
                'input',
                () => {
                    this._exitCompareViewIfActive();
                    const v = Number(range.value);
                    this.lightingController.setZoneIntensity(zoneId, v);
                    const pct = `${Math.round(v * 100)}%`;
                    readout.textContent = pct;
                    range.setAttribute('aria-valuetext', pct);
                    this._syncAfterLightingMutation();
                    this.requestRender();
                },
                { signal }
            );

            const tuneDetails = document.createElement('details');
            tuneDetails.className = 'apt-zone-tune';
            if (openZones.has(zoneId)) {
                tuneDetails.open = true;
            }

            const tuneSummary = document.createElement('summary');
            tuneSummary.className = 'apt-zone-tune-summary';
            const tuneLabel = document.createElement('span');
            tuneLabel.className = 'apt-zone-tune-label';
            tuneLabel.textContent = copy.controls.zoneTune;
            const kelvinReadout = document.createElement('span');
            kelvinReadout.className = 'apt-kelvin-readout';
            kelvinReadout.textContent = Number.isFinite(zState.kelvin)
                ? `${zState.kelvin}K`
                : zState.color.toUpperCase();
            tuneSummary.append(
                tuneLabel,
                kelvinReadout,
                this._createChevronSvg('apt-zone-tune-chevron')
            );

            const tuneBody = document.createElement('div');
            tuneBody.className = 'apt-zone-tune-body';

            const kelvinId = `apt-zone-${zoneId}-kelvin`;
            const kelvinRow = document.createElement('div');
            kelvinRow.className = 'apt-kelvin-row';
            const kelvinLabel = document.createElement('label');
            kelvinLabel.htmlFor = kelvinId;
            kelvinLabel.textContent = copy.controls.kelvinLabel;
            kelvinRow.append(kelvinLabel);

            const kelvinRange = document.createElement('input');
            kelvinRange.type = 'range';
            kelvinRange.id = kelvinId;
            kelvinRange.className = 'apt-range apt-kelvin-range';
            kelvinRange.min = '1800';
            kelvinRange.max = '10000';
            kelvinRange.step = '100';
            kelvinRange.value = String(Number.isFinite(zState.kelvin) ? zState.kelvin : 4000);
            kelvinRange.setAttribute('aria-label', `${meta.name} ${copy.controls.kelvinLabel}`);
            kelvinRange.setAttribute(
                'aria-valuetext',
                this._formatKelvinValueText(zState, Boolean(state.syncZonesWithLesson))
            );
            const applyKelvinValue = (k) => {
                this._exitCompareViewIfActive();
                this.lightingController.setZoneTemperature(zoneId, k, { durationMs: 0 });
                kelvinRange.setAttribute('aria-valuetext', `${k}K`);
                this._syncAfterLightingMutation();
                this.requestRender();
            };
            kelvinRange.addEventListener(
                'input',
                () => {
                    applyKelvinValue(Number(kelvinRange.value));
                },
                { signal }
            );
            kelvinRange.addEventListener(
                'keydown',
                (e) => {
                    let delta = 0;
                    if (e.key === 'PageUp') delta = 500;
                    else if (e.key === 'PageDown') delta = -500;
                    else if (e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowUp'))
                        delta = 500;
                    else if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowDown'))
                        delta = -500;
                    if (delta === 0) return;
                    e.preventDefault();
                    const min = Number(kelvinRange.min) || 1800;
                    const max = Number(kelvinRange.max) || 10000;
                    const current = Number(kelvinRange.value) || 4000;
                    const next = Math.max(
                        min,
                        Math.min(max, Math.round((current + delta) / 100) * 100)
                    );
                    kelvinRange.value = String(next);
                    applyKelvinValue(next);
                },
                { signal }
            );

            const colorRow = document.createElement('div');
            colorRow.className = 'apt-zone-color-row';

            const pills = document.createElement('div');
            pills.className = 'apt-warmth-pills';
            pills.setAttribute('role', 'group');
            pills.setAttribute('aria-label', `${meta.name} ${copy.controls.kelvinLabel}`);
            WARMTH_OPTIONS.forEach(({ key, kelvin, copyKey, hex }) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'apt-warmth-btn';
                btn.dataset.warmth = key;
                btn.dataset.kelvin = String(kelvin);
                const swatch = document.createElement('span');
                swatch.className = 'apt-warmth-swatch';
                swatch.style.background = hex;
                swatch.setAttribute('aria-hidden', 'true');
                const label = document.createElement('span');
                label.textContent = `${kelvin}K`;
                btn.title = copy.controls[copyKey];
                btn.setAttribute('aria-label', copy.controls[copyKey]);
                btn.append(swatch, label);
                const isActive = Number.isFinite(zState.kelvin) && zState.kelvin === kelvin;
                btn.classList.toggle('active', isActive);
                btn.setAttribute('aria-pressed', String(isActive));
                btn.addEventListener(
                    'click',
                    () => {
                        this._exitCompareViewIfActive();
                        const opts = this._prefersReducedMotion() ? { durationMs: 0 } : undefined;
                        if (opts) {
                            this.lightingController.setZoneTemperature(zoneId, kelvin, opts);
                        } else {
                            this.lightingController.setZoneTemperature(zoneId, kelvin);
                        }
                        this._syncAfterLightingMutation();
                        this.requestRender();
                    },
                    { signal }
                );
                pills.appendChild(btn);
            });

            const colorInput = document.createElement('input');
            colorInput.type = 'color';
            colorInput.className = 'apt-color-input';
            colorInput.value = zState.color;
            colorInput.setAttribute('aria-label', `${meta.name} ${copy.controls.zoneColor}`);
            colorInput.addEventListener(
                'input',
                () => {
                    this._exitCompareViewIfActive();
                    this.lightingController.setZoneColor(zoneId, colorInput.value, {
                        durationMs: 0
                    });
                    this._syncAfterLightingMutation();
                    this.requestRender();
                },
                { signal }
            );

            colorRow.append(pills, colorInput);
            tuneBody.append(kelvinRow, kelvinRange, colorRow);
            tuneDetails.append(tuneSummary, tuneBody);
            card.append(head, sliderLabel, range, tuneDetails);
            this.zonesList.appendChild(card);
        });

        this._updateZoneSummary();
    }

    _matchActiveMood(state) {
        if (!state) return null;
        for (const [moodId, mood] of Object.entries(MOOD_PRESETS)) {
            if (Boolean(state.rigEnabled) !== Boolean(mood.rigEnabled)) continue;
            if (Math.abs((state.rigIntensity ?? 0) - mood.rigIntensity) > 0.02) continue;

            let zonesMatch = true;
            for (const zoneId of ZONE_IDS) {
                const actual = state.zones[zoneId];
                const expected = mood.zones?.[zoneId];
                if (!actual || !expected) {
                    zonesMatch = false;
                    break;
                }
                if (Boolean(actual.enabled) !== Boolean(expected.enabled)) {
                    zonesMatch = false;
                    break;
                }
                if (Math.abs((actual.intensity ?? 0) - expected.intensity) > 0.02) {
                    zonesMatch = false;
                    break;
                }
                if ((actual.kelvin ?? null) !== (expected.kelvin ?? null)) {
                    zonesMatch = false;
                    break;
                }
            }
            if (zonesMatch) return moodId;
        }
        return null;
    }

    /**
     * Synchronizes all rig, mood, lesson, and zone UI controls from lightingController.getState()
     * without dispatching synthetic DOM change/input events (safe inside onChange).
     */
    syncControlsFromLighting({ fromLightingMutation = true, evaluate = true } = {}) {
        const state = this.lightingController.getState();

        if (fromLightingMutation) {
            this._exitCompareViewIfActive();
            if (!this._applyingIsolation && this.isolationMode !== 'all') {
                const anyZoneOn = ZONE_IDS.some((id) => Boolean(state.zones?.[id]?.enabled));
                if (this.isolationMode === 'rig' && (anyZoneOn || !state.rigEnabled)) {
                    this._resetIsolationStateOnly();
                } else if (this.isolationMode === 'practicals' && state.rigEnabled) {
                    this._resetIsolationStateOnly();
                }
            }
        }

        if (typeof state.lessonId === 'string') {
            const syncedLessonIdx = this.presetIds.indexOf(state.lessonId);
            if (syncedLessonIdx !== -1 && syncedLessonIdx !== this.currentLessonIndex) {
                this.currentLessonIndex = syncedLessonIdx;
                this._renderLessonContent();
            }
        }

        if (this.rigToggle) {
            this.rigToggle.checked = Boolean(state.rigEnabled);
        }
        if (this.rigCardEl) {
            this.rigCardEl.classList.toggle('off', !state.rigEnabled);
        }
        const rigPct = `${Math.round(state.rigIntensity * 100)}%`;
        if (this.rigIntensity) {
            this.rigIntensity.value = String(state.rigIntensity);
            this.rigIntensity.setAttribute('aria-valuetext', rigPct);
        }
        if (this.rigIntensityVal) {
            this.rigIntensityVal.textContent = rigPct;
        }
        const expVal = this._getCurrentExposure();
        if (this.exposureInput) {
            this.exposureInput.value = String(expVal);
            this.exposureInput.setAttribute('aria-valuetext', expVal.toFixed(2));
        }
        if (this.exposureVal) {
            this.exposureVal.textContent = expVal.toFixed(2);
        }
        if (this.syncZonesToggle) {
            this.syncZonesToggle.checked = Boolean(state.syncZonesWithLesson);
        }

        const activeMoodId = this._matchActiveMood(state);
        this.moodsGrid?.querySelectorAll('[data-mood]').forEach((btn) => {
            const active = btn.dataset.mood === activeMoodId;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });

        this._syncIsolationButtons();
        this._syncZoneControlValues(state);
        this._syncBeginnerLightCard(state);
        const telemetry = this.updatePhotometricMeter(state);
        this.updateLabCheck(state, telemetry);
        if (evaluate) {
            this.evaluateProgression();
        }
    }

    _syncZoneControlValues(state = this.lightingController.getState()) {
        const syncZonesWithLesson = Boolean(state.syncZonesWithLesson);
        this.zonesList?.querySelectorAll('.apt-zone-card').forEach((card) => {
            const zoneId = card.dataset.zoneId;
            const zState = state.zones[zoneId];
            if (!zState) return;
            card.classList.toggle('off', !zState.enabled);
            const swatch = card.querySelector('.apt-zone-swatch');
            if (swatch && zState.color) {
                swatch.style.background = zState.color;
            }
            const toggle = card.querySelector('.apt-switch');
            if (toggle) toggle.checked = Boolean(zState.enabled);
            const zonePct = `${Math.round(zState.intensity * 100)}%`;
            const range = card.querySelector('.apt-range:not(.apt-kelvin-range)');
            if (range) {
                range.value = String(zState.intensity);
                range.setAttribute('aria-valuetext', zonePct);
            }
            const readout = card.querySelector('.apt-num-readout');
            if (readout) readout.textContent = zonePct;
            const kelvinReadout = card.querySelector('.apt-kelvin-readout');
            if (kelvinReadout) {
                kelvinReadout.textContent = Number.isFinite(zState.kelvin)
                    ? `${zState.kelvin}K`
                    : String(zState.color || '').toUpperCase();
            }
            const kelvinRange = card.querySelector('.apt-kelvin-range');
            if (kelvinRange) {
                if (Number.isFinite(zState.kelvin)) {
                    kelvinRange.value = String(zState.kelvin);
                }
                kelvinRange.setAttribute(
                    'aria-valuetext',
                    this._formatKelvinValueText(zState, syncZonesWithLesson)
                );
            }
            card.querySelectorAll('.apt-warmth-btn').forEach((btn) => {
                const k = Number(btn.dataset.kelvin);
                const active = Number.isFinite(zState.kelvin) && zState.kelvin === k;
                btn.classList.toggle('active', active);
                btn.setAttribute('aria-pressed', String(active));
            });
            const colorInput = card.querySelector('.apt-color-input');
            if (colorInput && /^#[0-9a-f]{6}$/i.test(zState.color)) {
                colorInput.value = zState.color;
            }
        });
        this._updateZoneSummary(state);
    }

    _updateZoneSummary(state = this.lightingController.getState()) {
        if (!this.zoneSummary) return;
        const onCount = ZONE_IDS.filter((id) => state.zones[id]?.enabled).length;
        this.zoneSummary.textContent = `${onCount} / ${ZONE_IDS.length}`;
    }

    _isTouchControlsActive() {
        if (typeof document === 'undefined' || !document.body) return false;
        if (document.body.classList.contains('touch-controls-disabled')) return false;
        if (document.body.classList.contains('touch-controls-enabled')) return true;
        return (
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(pointer: coarse)').matches
        );
    }

    setSwitchPrompt(zoneId, options = {}) {
        if (!this.switchPromptEl) return;
        if (!zoneId) {
            if (this._lastSwitchPromptZone === null && this.switchPromptEl.hidden) return;
            this._lastSwitchPromptZone = null;
            this._lastSwitchPromptTouchMode = null;
            this.switchPromptEl.hidden = true;
            this.switchPromptEl.textContent = '';
            delete this.switchPromptEl.dataset.zoneSwitch;
            return;
        }
        const touchMode =
            typeof options?.touchMode === 'boolean'
                ? options.touchMode
                : typeof options?.touch === 'boolean'
                  ? options.touch
                  : this._isTouchControlsActive();

        if (
            this._lastSwitchPromptZone === zoneId &&
            this._lastSwitchPromptTouchMode === touchMode &&
            !this.switchPromptEl.hidden
        ) {
            return;
        }
        this._lastSwitchPromptZone = zoneId;
        this._lastSwitchPromptTouchMode = touchMode;
        const copy = getApartmentCopy(this.lang);
        const zoneName = getZoneLabel(zoneId, this.lang).name;
        const template = touchMode ? copy.hud.switchPromptTouch : copy.hud.switchPrompt;
        this.switchPromptEl.textContent = template.replace('{zone}', zoneName);
        this.switchPromptEl.dataset.zoneSwitch = zoneId;
        this.switchPromptEl.hidden = false;
    }

    _bindPanelsAndSheets() {
        const { signal } = this._abortController;
        const cycleSheetSnap = (sheetId) => {
            const current = this.sheetSnaps[sheetId] || 'collapsed';
            const curIdx = SNAP_ORDER.indexOf(current);
            const next = SNAP_ORDER[(curIdx + 1) % SNAP_ORDER.length];
            this.setSheetSnap(sheetId, next);
        };

        const togglePanel = (panel, snapBtn) => {
            if (!panel) return;
            if (this._isMobile()) {
                cycleSheetSnap(panel.id);
            } else {
                const collapsed = panel.classList.toggle('desktop-collapsed');
                snapBtn?.setAttribute('aria-expanded', String(!collapsed));
            }
        };

        this.teachSnapBtn?.addEventListener(
            'click',
            () => togglePanel(this.teachPanel, this.teachSnapBtn),
            { signal }
        );
        this.controlsSnapBtn?.addEventListener(
            'click',
            () => togglePanel(this.controlsPanel, this.controlsSnapBtn),
            { signal }
        );

        document.querySelectorAll('[data-switch-sheet]').forEach((btn) => {
            btn.addEventListener(
                'click',
                () => {
                    const targetId = btn.dataset.switchSheet;
                    if (!targetId) return;
                    this.setSheetSnap(targetId, 'half');
                },
                { signal }
            );
        });

        document.querySelectorAll('[data-sheet-handle]').forEach((handle) => {
            const sheetId = handle.dataset.sheetHandle;
            this._attachSheetGesture(handle, sheetId);
            handle.addEventListener(
                'keydown',
                (e) => {
                    if (!this._isMobile()) return;
                    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                        e.preventDefault();
                        cycleSheetSnap(sheetId);
                    }
                },
                { signal }
            );
        });

        document.addEventListener(
            'keydown',
            (e) => {
                if (e.key !== 'Escape' || !this._isMobile()) return;
                const currentSnap = this.sheetSnaps[this.activeSheetId] || 'collapsed';
                if (currentSnap !== 'collapsed') {
                    const activePanel =
                        this.activeSheetId === 'teach-panel' ? this.teachPanel : this.controlsPanel;
                    const activeSnapBtn =
                        this.activeSheetId === 'teach-panel'
                            ? this.teachSnapBtn
                            : this.controlsSnapBtn;
                    const activeBody = activePanel?.querySelector('.apt-panel-body');
                    if (
                        activeBody &&
                        document.activeElement &&
                        activeBody.contains(document.activeElement)
                    ) {
                        activeSnapBtn?.focus?.();
                    }
                    this.setSheetSnap(this.activeSheetId, 'collapsed');
                }
            },
            { signal }
        );

        window.addEventListener('resize', () => this._syncSheetLayout(), { signal });
    }

    setSheetSnap(sheetId, snap = 'collapsed') {
        const validSnap = SNAP_ORDER.includes(snap) ? snap : 'collapsed';
        const otherId = sheetId === 'teach-panel' ? 'controls-panel' : 'teach-panel';

        this.activeSheetId = sheetId;
        this.sheetSnaps[sheetId] = validSnap;
        this.sheetSnaps[otherId] = 'collapsed';

        this._syncSheetLayout();
    }

    _syncSheetLayout() {
        const mobile = this._isMobile();
        const panels = [
            ['teach-panel', this.teachPanel, this.teachSnapBtn, this.teachHandle],
            ['controls-panel', this.controlsPanel, this.controlsSnapBtn, this.controlsHandle]
        ];

        if (!mobile) {
            for (const [, el, btn, handle] of panels) {
                if (!el) continue;
                el.style.transform = '';
                delete el.dataset.swiping;
                el.dataset.active = 'true';
                el.inert = false;
                el.removeAttribute('inert');
                const expanded = !el.classList.contains('desktop-collapsed');
                btn?.setAttribute('aria-expanded', String(expanded));
                handle?.setAttribute('aria-expanded', String(expanded));
            }
            document.body.classList.toggle('apt-sheet-open', false);
            return;
        }

        // First activate the active sheet so focus can move into it cleanly before inert=true on the closing sheet
        const activeEntry = panels.find(([id]) => id === this.activeSheetId);
        const inactiveEntry = panels.find(([id]) => id !== this.activeSheetId);

        if (activeEntry) {
            const [id, el, btn, handle] = activeEntry;
            if (el) {
                const snap = this.sheetSnaps[id] || 'collapsed';
                const expanded = snap !== 'collapsed';
                el.dataset.active = 'true';
                el.dataset.snap = snap;
                el.style.transform = '';
                el.inert = false;
                el.removeAttribute('inert');
                btn?.setAttribute('aria-expanded', String(expanded));
                handle?.setAttribute('aria-expanded', String(expanded));
            }
        }

        if (inactiveEntry) {
            const [, el, btn, handle] = inactiveEntry;
            if (el) {
                if (
                    typeof document !== 'undefined' &&
                    document.activeElement &&
                    el.contains(document.activeElement)
                ) {
                    const targetFocus = activeEntry?.[2] || activeEntry?.[3];
                    targetFocus?.focus?.();
                }
                el.dataset.active = 'false';
                el.dataset.snap = 'collapsed';
                el.style.transform = '';
                el.inert = true;
                el.setAttribute('inert', '');
                btn?.setAttribute('aria-expanded', 'false');
                handle?.setAttribute('aria-expanded', 'false');
            }
        }

        const activeSnap = this.sheetSnaps[this.activeSheetId];
        const isSheetOpen = activeSnap !== 'collapsed';
        document.body.classList.toggle('apt-sheet-open', isSheetOpen);
        if (this._lastSheetOpen !== isSheetOpen) {
            this._lastSheetOpen = isSheetOpen;
            this.onSheetStateChange?.({
                sheetId: this.activeSheetId,
                snap: activeSnap,
                open: isSheetOpen
            });
        }
    }

    _getCollapsedPeekHeight(sheet) {
        if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
            const target = sheet || document.documentElement;
            if (target) {
                const raw = window
                    .getComputedStyle(target)
                    .getPropertyValue?.('--apt-sheet-collapsed-h');
                const parsed = Number.parseFloat(String(raw || '').trim());
                if (Number.isFinite(parsed) && parsed > 0) return parsed;
            }
        }
        return 68;
    }

    _parseTranslateY(transformValue) {
        if (!transformValue || transformValue === 'none') return null;
        const m3d = transformValue.match(/matrix3d\(([^)]+)\)/);
        if (m3d) {
            const parts = m3d[1].split(',').map((v) => Number.parseFloat(v.trim()));
            if (parts.length >= 14 && Number.isFinite(parts[13])) return parts[13];
        }
        const m2d = transformValue.match(/matrix\(([^)]+)\)/);
        if (m2d) {
            const parts = m2d[1].split(',').map((v) => Number.parseFloat(v.trim()));
            if (parts.length >= 6 && Number.isFinite(parts[5])) return parts[5];
        }
        const t3d = transformValue.match(/translate3d\([^,]+,\s*([-\d.]+)px/);
        if (t3d) {
            const ty = Number.parseFloat(t3d[1]);
            if (Number.isFinite(ty)) return ty;
        }
        const tyMatch = transformValue.match(/translateY\(\s*([-\d.]+)px\s*\)/);
        if (tyMatch) {
            const ty = Number.parseFloat(tyMatch[1]);
            if (Number.isFinite(ty)) return ty;
        }
        return null;
    }

    _getSafeAreaBottom(sheet, height, viewportH, peekBase = this._getCollapsedPeekHeight(sheet)) {
        if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
            return 0;
        }
        const hud = document.getElementById('apt-hud');
        if (hud) {
            const hudPad = Number.parseFloat(window.getComputedStyle(hud).paddingBottom);
            if (Number.isFinite(hudPad) && hudPad > 0) return hudPad;
        }
        if (sheet && sheet.dataset.snap === 'collapsed' && !sheet.dataset.swiping) {
            const computedTy = this._parseTranslateY(window.getComputedStyle(sheet).transform);
            if (computedTy !== null) {
                return Math.max(0, height - peekBase - computedTy);
            }
            const rect = sheet.getBoundingClientRect();
            if (rect.height > 0 && rect.bottom > 0) {
                const rectTy = rect.bottom - viewportH;
                if (rectTy >= 0 && rectTy <= height) {
                    return Math.max(0, height - peekBase - rectTy);
                }
            }
        }
        return 0;
    }

    _getSnapOffsets(sheet) {
        const viewportH = window.visualViewport?.height || window.innerHeight;
        const rect = sheet.getBoundingClientRect();
        const height = rect.height || viewportH * 0.78;
        const peekBase = this._getCollapsedPeekHeight(sheet);
        const safeBottom = this._getSafeAreaBottom(sheet, height, viewportH, peekBase);
        const halfVisible = viewportH * 0.42;
        const peekVisible = peekBase + safeBottom;
        return {
            expanded: 0,
            half: Math.max(0, height - halfVisible),
            collapsed: Math.max(0, height - peekVisible)
        };
    }

    _attachSheetGesture(handle, sheetId) {
        const sheet = document.getElementById(sheetId);
        if (!sheet) return;
        const { signal } = this._abortController;

        let pointerId = null;
        let startClientY = 0;
        let startTranslateY = 0;
        let currentTranslateY = 0;
        let lastClientY = 0;
        let lastTime = 0;
        let velocityY = 0;
        let moved = false;
        let offsets = null;

        handle.addEventListener(
            'pointerdown',
            (e) => {
                if (!this._isMobile()) return;
                if (pointerId !== null) return;
                pointerId = e.pointerId;
                try {
                    handle.setPointerCapture?.(pointerId);
                } catch {
                    // Pointer capture may be unsupported or unavailable
                }

                offsets = this._getSnapOffsets(sheet);
                const currentSnap = this.sheetSnaps[sheetId] || 'collapsed';
                startTranslateY = offsets[currentSnap] ?? offsets.collapsed;
                currentTranslateY = startTranslateY;
                startClientY = e.clientY;
                lastClientY = e.clientY;
                lastTime = performance.now();
                velocityY = 0;
                moved = false;

                sheet.dataset.swiping = 'true';
                sheet.style.transform = `translate3d(0, ${startTranslateY}px, 0)`;
            },
            { signal }
        );

        handle.addEventListener(
            'pointermove',
            (e) => {
                if (e.pointerId !== pointerId || !offsets) return;
                const dy = e.clientY - startClientY;
                if (Math.abs(dy) > 5) moved = true;

                const rawY = startTranslateY + dy;
                if (rawY < offsets.expanded) {
                    currentTranslateY = offsets.expanded + (rawY - offsets.expanded) * 0.2;
                } else if (rawY > offsets.collapsed) {
                    currentTranslateY = offsets.collapsed + (rawY - offsets.collapsed) * 0.2;
                } else {
                    currentTranslateY = rawY;
                }

                const now = performance.now();
                const dt = Math.max(1, now - lastTime);
                velocityY = (e.clientY - lastClientY) / dt;
                lastClientY = e.clientY;
                lastTime = now;

                sheet.style.transform = `translate3d(0, ${currentTranslateY}px, 0)`;
            },
            { signal }
        );

        const releaseAndReset = (e) => {
            if (pointerId === null) return false;
            if (e?.pointerId !== undefined && e.pointerId !== pointerId) return false;
            const activePointerId = pointerId;
            pointerId = null;
            try {
                handle.releasePointerCapture?.(activePointerId);
            } catch {
                // Capture may already have been released or lost
            }
            delete sheet.dataset.swiping;
            sheet.style.transform = '';
            return true;
        };

        const cancelDrag = (e) => {
            if (!releaseAndReset(e)) return;
            const currentSnap = this.sheetSnaps[sheetId] || 'collapsed';
            this.setSheetSnap(sheetId, currentSnap);
        };

        const finishDrag = (e) => {
            if (!releaseAndReset(e)) return;

            if (!moved) {
                const curIdx = SNAP_ORDER.indexOf(this.sheetSnaps[sheetId] || 'collapsed');
                const nextSnap = SNAP_ORDER[(curIdx + 1) % SNAP_ORDER.length];
                this.setSheetSnap(sheetId, nextSnap);
                return;
            }

            const now = performance.now();
            const pauseMs = Math.max(0, now - lastTime);
            const effectiveVelocity = pauseMs > 80 ? 0 : velocityY;
            const projected = currentTranslateY + effectiveVelocity * 120;

            const targetSnap = SNAP_ORDER.reduce((best, snap) => {
                const bestDiff = Math.abs(offsets[best] - projected);
                const snapDiff = Math.abs(offsets[snap] - projected);
                return snapDiff < bestDiff ? snap : best;
            }, 'collapsed');

            this.setSheetSnap(sheetId, targetSnap);
        };

        handle.addEventListener('pointerup', finishDrag, { signal });
        handle.addEventListener('pointercancel', cancelDrag, { signal });
        handle.addEventListener('lostpointercapture', cancelDrag, { signal });
    }

    _bindTouchControls() {
        const { signal } = this._abortController;
        const isCoarse =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(pointer: coarse)').matches;
        const initialEnabled =
            isCoarse || document.body.classList.contains('touch-controls-enabled');
        document.body.classList.toggle('touch-controls-enabled', initialEnabled);
        document.body.classList.toggle('touch-controls-disabled', !initialEnabled);
        this.touchToggleBtn?.setAttribute('aria-pressed', String(initialEnabled));

        this.touchToggleBtn?.addEventListener(
            'click',
            () => {
                const enabled = document.body.classList.toggle('touch-controls-enabled');
                document.body.classList.toggle('touch-controls-disabled', !enabled);
                this.touchToggleBtn.setAttribute('aria-pressed', String(enabled));
                if (this._lastSwitchPromptZone) {
                    const zone = this._lastSwitchPromptZone;
                    this._lastSwitchPromptZone = null;
                    this.setSwitchPrompt(zone, { touchMode: enabled });
                }
            },
            { signal }
        );

        // Left-thumb virtual joystick
        if (this.joyPad && this.joyKnob) {
            let joyPointerId = null;
            let centerX = 0;
            let centerY = 0;
            const maxRadius = 36;

            const updateJoy = (clientX, clientY) => {
                const dx = clientX - centerX;
                const dy = clientY - centerY;
                const dist = Math.hypot(dx, dy);
                const clampedDist = Math.min(dist, maxRadius);
                const angle = Math.atan2(dy, dx);
                const kx = dist > 0 ? Math.cos(angle) * clampedDist : 0;
                const ky = dist > 0 ? Math.sin(angle) * clampedDist : 0;

                this.joyKnob.style.transform = `translate3d(${kx}px, ${ky}px, 0)`;

                const fx = -ky / maxRadius;
                const fz = kx / maxRadius;
                const sprint = clampedDist >= maxRadius * 0.88;
                this.joyPad.classList.toggle('sprinting', sprint);
                this.walkController.setVirtualInput(fx, fz, sprint);
                this.requestRender();
            };

            this.joyPad.addEventListener(
                'pointerdown',
                (e) => {
                    if (joyPointerId !== null) return;
                    e.preventDefault();
                    joyPointerId = e.pointerId;
                    try {
                        this.joyPad.setPointerCapture?.(joyPointerId);
                    } catch {
                        // Pointer capture may be unsupported or unavailable
                    }
                    this.joyPad.classList.add('dragging');
                    const ring = this.joyPad.querySelector('.apt-joy-ring') || this.joyPad;
                    const rect = ring.getBoundingClientRect();
                    centerX = rect.left + rect.width / 2;
                    centerY = rect.top + rect.height / 2;
                    updateJoy(e.clientX, e.clientY);
                },
                { signal }
            );

            this.joyPad.addEventListener(
                'pointermove',
                (e) => {
                    if (e.pointerId !== joyPointerId) return;
                    e.preventDefault();
                    updateJoy(e.clientX, e.clientY);
                },
                { signal }
            );

            const resetJoy = (e) => {
                if (joyPointerId === null) return;
                if (e?.pointerId !== undefined && e.pointerId !== joyPointerId) return;
                const activePointerId = joyPointerId;
                joyPointerId = null;
                try {
                    this.joyPad.releasePointerCapture?.(activePointerId);
                } catch {
                    // Capture may already have been released or lost
                }
                this.joyPad.classList.remove('dragging', 'sprinting');
                this.joyKnob.style.transform = '';
                this.walkController.setVirtualInput(0, 0, false);
                this.requestRender();
            };

            this.joyPad.addEventListener('pointerup', resetJoy, { signal });
            this.joyPad.addEventListener('pointercancel', resetJoy, { signal });
            this.joyPad.addEventListener('lostpointercapture', resetJoy, { signal });
        }

        // Right-side touch-look pad
        if (this.lookPad) {
            let lookPointerId = null;
            let lastX = 0;
            let lastY = 0;

            this.lookPad.addEventListener(
                'pointerdown',
                (e) => {
                    if (lookPointerId !== null) return;
                    e.preventDefault();
                    lookPointerId = e.pointerId;
                    try {
                        this.lookPad.setPointerCapture?.(lookPointerId);
                    } catch {
                        // Pointer capture may be unsupported or unavailable
                    }
                    this.lookPad.classList.add('dragging');
                    lastX = e.clientX;
                    lastY = e.clientY;
                },
                { signal }
            );

            this.lookPad.addEventListener(
                'pointermove',
                (e) => {
                    if (e.pointerId !== lookPointerId) return;
                    e.preventDefault();
                    const dx = e.clientX - lastX;
                    const dy = e.clientY - lastY;
                    lastX = e.clientX;
                    lastY = e.clientY;
                    this.walkController.setPointerLook(dx * 2.1, dy * 2.1);
                    if (this.onLook) this.onLook();
                    this.requestRender();
                },
                { signal }
            );

            const endLook = (e) => {
                if (lookPointerId === null) return;
                if (e?.pointerId !== undefined && e.pointerId !== lookPointerId) return;
                const activePointerId = lookPointerId;
                lookPointerId = null;
                try {
                    this.lookPad.releasePointerCapture?.(activePointerId);
                } catch {
                    // Capture may already have been released or lost
                }
                this.lookPad.classList.remove('dragging');
            };

            this.lookPad.addEventListener('pointerup', endLook, { signal });
            this.lookPad.addEventListener('pointercancel', endLook, { signal });
            this.lookPad.addEventListener('lostpointercapture', endLook, { signal });
        }
    }

    destroy() {
        if (this._destroyed) return;
        this._destroyed = true;
        this._abortController.abort();
        this._zoneCardsAbort?.abort();
        this._zoneCardsAbort = null;

        if (this._unityFeedbackTimer) {
            clearTimeout(this._unityFeedbackTimer);
            this._unityFeedbackTimer = null;
        }
        this._lastUnityFeedbackKey = null;

        for (const [url, timerId] of this._pendingBlobRevokes.entries()) {
            clearTimeout(timerId);
            this._safeRevokeObjectUrl(url);
        }
        this._pendingBlobRevokes.clear();
    }

    setRenderActive(active) {
        if (!this.renderStatusEl) return;
        const next = Boolean(active);
        this._lastRenderActive = next;
        this.renderStatusEl.dataset.state = next ? 'active' : 'idle';
        if (this.renderStatusText) {
            const copy = getApartmentCopy(this.lang);
            this.renderStatusText.textContent = next
                ? copy.header.renderActive
                : copy.header.renderIdle;
        }
    }
}
