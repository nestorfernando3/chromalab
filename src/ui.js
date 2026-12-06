/**
 * UI — Orchestrator wiring lesson navigation, light controls, harmony controls,
 * interactive color wheel/rig, CVD viewport simulation, and practice export.
 */
import { getPresetNames, getPreset, localizePreset } from './presets.js';
import {
    switchModelForLighting,
    switchModel,
    getModelRegistry,
    getBackgroundPresets,
    setBackdropColor
} from './model.js';
import { setupOnboarding } from './onboarding.js';
import { ColorWheelInstrument, renderDiagram } from './diagram.js';
import { clearChildren } from './utils/dom.js';
import { LessonNavigator } from './ui/LessonNavigator.js';
import { LightControls } from './ui/LightControls.js';
import { HarmonyControls } from './ui/HarmonyControls.js';
import { PracticeExporter } from './ui/PracticeExporter.js';
import { AiTutor } from './ui/AiTutor.js';
import { appEvents } from './utils/events.js';
import { SandboxManager } from './ui/SandboxManager.js';
import { applyStaticTranslations, getAppCopy } from './localization.js';
import { DEFAULT_LANGUAGE, normalizeLanguage, storeLanguage } from './runtime.js';
import { CVD_MODES, getCvdFilterValues } from './utils/cvd.js';

export class UI {
    constructor(lightingSystem, scene, renderer, environment, options = {}) {
        this.lightingSystem = lightingSystem;
        this.scene = scene;
        this.renderer = renderer;
        this.environment = environment;
        this.embedMode = Boolean(options.embedMode);
        this.initialLessonId = options.lessonId || null;
        this.lang = normalizeLanguage(options.language || DEFAULT_LANGUAGE);
        this.currentPreset = null;
        this.currentPresetIndex = 0;
        this._hasLoadedOnce = false;
        this.activeModelId = getModelRegistry().at(0)?.id || 'head';
        this.activeBackgroundColor = getBackgroundPresets().at(0)?.color || '#080810';
        this.activeCvdMode = 'normal';
        this._bgCustomColorInput = null;
        this._bgCustomColorHandler = null;

        const presetNames = getPresetNames();

        this.navigator = new LessonNavigator(presetNames, (index) => this.loadLesson(index));

        this.lightControls = new LightControls(
            lightingSystem,
            () => this.currentPreset,
            () => this.lang,
            () => this._updateDiagram()
        );

        this.lightControls._onDupLight = (newConfig) => {
            this._onSandboxChange(newConfig);
        };

        this.harmonyControls = new HarmonyControls(
            lightingSystem,
            scene,
            environment,
            () => this.currentPreset,
            () => this.lang,
            (harmonyState) => this._onHarmonyApplied(harmonyState)
        );

        this.sandboxManager = new SandboxManager(
            lightingSystem,
            () => this.currentPreset,
            () => this.lang,
            (newConfig) => this._onSandboxChange(newConfig)
        );

        this.practiceExporter = new PracticeExporter();

        this.aiTutor = new AiTutor({
            getPreset: () => this.currentPreset,
            getLights: () => this.lightingSystem.getLights(),
            getLang: () => this.lang,
            getCvdMode: () => this.activeCvdMode,
            getBackdropColor: () => this.activeBackgroundColor
        });

        const diagramSvg =
            typeof document !== 'undefined' ? document.getElementById('lighting-diagram') : null;
        this.colorWheel = diagramSvg
            ? new ColorWheelInstrument(diagramSvg, {
                  onHueChange: (newBaseHue) => {
                      this.harmonyControls.setBaseHue(newBaseHue, { apply: true });
                  },
                  onIndividualHueChange: (_idx, _newHue, hues) => {
                      this.harmonyControls.setCustomHues(hues, { apply: true });
                  },
                  onRigPositionChange: (lightId, pos) => {
                      this.lightingSystem.updateLightPosition(lightId, 'x', pos.x);
                      this.lightingSystem.updateLightPosition(lightId, 'z', pos.z);
                      this.lightControls.onLightDragged(lightId, pos);
                      appEvents.emit('requestRender');
                  }
              })
            : null;

        applyStaticTranslations(this.lang);
        this._syncCvdSvgMatrices();
        this._setupGeneralControls();
        this._setupDiagramToolbar();
        this._setupVisionSimulator();
        this._setupExportModal();
        this.aiTutor.mount();
        this._setupLanguageSwitch();
        this._renderBackgroundControls();
        this._renderModelSelector();

        setupOnboarding(() => this.loadInitialLesson(), { skipAutoStart: this.embedMode });
        if (this.embedMode) {
            document.getElementById('onboarding')?.classList.add('hidden');
            this._collapseEmbedControls();
        }
    }

    // ── Lesson Loading ────────────────────────────────────────────────────────

    loadInitialLesson() {
        const presetNames = getPresetNames();
        const fallback = presetNames[0];
        const targetId =
            this.initialLessonId && presetNames.includes(this.initialLessonId)
                ? this.initialLessonId
                : fallback;
        const index = presetNames.indexOf(targetId);
        return this.loadLesson(index >= 0 ? index : 0);
    }

    async loadLesson(index) {
        const presetNames = getPresetNames();
        if (index < 0 || index >= presetNames.length) return;

        this.currentPresetIndex = index;
        this.navigator.index = index;
        const presetName = presetNames[index];
        const rawPreset = getPreset(presetName);
        this.currentPreset = JSON.parse(JSON.stringify(rawPreset));

        await switchModelForLighting(this.currentPreset.id);

        const durationMs = this._hasLoadedOnce ? 450 : 0;
        this._hasLoadedOnce = true;
        if (typeof this.lightingSystem.transitionToPreset === 'function') {
            this.lightingSystem.transitionToPreset(this.currentPreset, durationMs);
        } else {
            this.lightingSystem.loadPreset(this.currentPreset);
        }

        this.harmonyControls.syncFromPreset(this.currentPreset);
        this._syncDiagramToolbar();
        this._renderCurrentLesson({ preserveSelection: false });
        appEvents.emit('presetLoaded', this.currentPreset);
    }

    refreshCurrentLesson({ preserveSelection = true } = {}) {
        this.harmonyControls.render();
        this._syncDiagramToolbar();
        this._renderCurrentLesson({ preserveSelection });
    }

    setLanguage(lang, { persist = true } = {}) {
        const nextLang = normalizeLanguage(lang);
        if (this.lang === nextLang) return;

        this.lang = nextLang;
        if (persist) storeLanguage(nextLang);

        applyStaticTranslations(this.lang);
        this._updateLanguageSwitch();
        this._renderBackgroundControls();
        this._renderModelSelector();
        this.refreshCurrentLesson({ preserveSelection: true });
    }

    setCvdMode(mode) {
        const next = CVD_MODES.includes(mode) ? mode : 'normal';
        this.activeCvdMode = next;

        const filterValue = next === 'normal' ? 'none' : `url(#cvd-${next})`;
        const canvas = document.getElementById('scene-canvas');
        if (canvas) canvas.style.filter = filterValue;

        const diagram = document.getElementById('lighting-diagram');
        if (diagram) diagram.style.filter = filterValue;

        document.querySelectorAll('.vision-btn').forEach((btn) => {
            const isActive = btn.dataset.cvd === next;
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
    }

    onLightDragged(lightId, position) {
        this.lightControls.onLightDragged(lightId, position);
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    _getLocalizedCurrentPreset() {
        if (!this.currentPreset) return null;
        return localizePreset(this.currentPreset, this.lang);
    }

    _renderCurrentLesson({ preserveSelection = false } = {}) {
        if (!this.currentPreset) return;

        const localizedPreset = this._getLocalizedCurrentPreset();
        const selectedLightId = preserveSelection ? this.lightControls.selectedLightId : null;
        const selectedLight = selectedLightId
            ? localizedPreset.lights.find((light) => light.id === selectedLightId)
            : null;

        this.navigator.index = this.currentPresetIndex;
        this.navigator.updateProgress(this.currentPresetIndex);
        this.navigator.updateLessonHeader(localizedPreset, this.currentPresetIndex);
        this.navigator.updateGoalSection(localizedPreset);
        this.navigator.updatePracticeSection(localizedPreset);
        this.navigator.updateObserveSection(localizedPreset);
        this._updateCapsuleSection(localizedPreset);
        this.navigator.updateNavigation(this.currentPresetIndex);

        this._updateDiagram();
        this._updateLightsOverview();

        if (selectedLight) {
            this.lightControls.selectLight(selectedLight);
        } else {
            this.lightControls.renderLightSelector(localizedPreset, null);
            this.lightControls.selectedLightId = null;
            document.getElementById('drag-indicator')?.classList.add('hidden');
            const container = document.getElementById('light-controls');
            if (container) clearChildren(container);
        }

        const toolbar = document.getElementById('sandbox-toolbar');
        if (toolbar) toolbar.classList.toggle('hidden', !this.currentPreset.isSandbox);
        this.sandboxManager.setupSandboxButtons();
    }

    _collapseEmbedControls() {
        const panel = document.getElementById('controls-panel');
        const toggle = document.getElementById('controls-toggle');
        if (!panel) return;

        panel.classList.add('collapsed');
        toggle?.setAttribute('aria-expanded', 'false');
    }

    _onHarmonyApplied(harmonyState = {}) {
        const syncBackdrop =
            harmonyState?.syncBackdrop ?? this.harmonyControls?.syncBackdrop ?? false;
        if (syncBackdrop) {
            const backdropColor =
                harmonyState?.colors?.[0] || this.harmonyControls?.getColors?.()?.[0];
            if (backdropColor) {
                const normalized = backdropColor.toLowerCase();
                this.activeBackgroundColor = normalized;

                const customInput = document.getElementById('bg-custom-color');
                if (customInput) customInput.value = normalized;

                document.querySelectorAll('#bg-swatches .bg-swatch').forEach((swatch) => {
                    const swatchColor = swatch.dataset.color?.toLowerCase();
                    swatch.classList.toggle(
                        'active',
                        Boolean(swatchColor && swatchColor === normalized)
                    );
                });
            }
        }

        this._syncDiagramToolbar();
        this._updateDiagram();
        this._updateLightsOverview();

        const localizedPreset = this._getLocalizedCurrentPreset();
        if (localizedPreset) {
            this.lightControls.renderLightSelector(
                localizedPreset,
                this.lightControls.selectedLightId
            );
            if (this.lightControls.selectedLightId) {
                const activeLight = localizedPreset.lights.find(
                    (l) => l.id === this.lightControls.selectedLightId
                );
                if (activeLight) {
                    const colorInput = document.getElementById('ctrl-color');
                    if (colorInput) colorInput.value = activeLight.color;
                }
            }
        }
        appEvents.emit('requestRender');
    }

    _updateCapsuleSection(localizedPreset) {
        const section = document.getElementById('capsule-section');
        if (!section) return;
        const summary = document.getElementById('capsule-summary');
        const note = document.getElementById('capsule-note');
        const cinema = document.getElementById('capsule-cinema');
        const caribbean = document.getElementById('capsule-caribbean');

        const hasData = Boolean(localizedPreset?.capsule || localizedPreset?.culturalReferences);
        section.classList.toggle('hidden', !hasData);
        if (!hasData) return;

        if (summary) summary.textContent = localizedPreset.capsule?.summary || '';
        if (note) note.textContent = localizedPreset.capsule?.perceptualNote || '';
        if (cinema) cinema.textContent = localizedPreset.culturalReferences?.cinema || '';
        if (caribbean) caribbean.textContent = localizedPreset.culturalReferences?.caribbean || '';
    }

    _updateDiagram() {
        const svg = document.getElementById('lighting-diagram');
        if (!svg || !this.currentPreset) return;

        if (this.colorWheel) {
            this.colorWheel.setState({
                preset: this.currentPreset,
                lang: this.lang,
                colorSpace: this.harmonyControls.colorSpace,
                locked: this.harmonyControls.angleLocked,
                customHues: this.harmonyControls.customHues,
                saturation: this.harmonyControls.saturation,
                chroma: this.harmonyControls.chroma,
                lightness:
                    this.harmonyControls.colorSpace === 'oklch'
                        ? this.harmonyControls.oklchLightness
                        : this.harmonyControls.lightness
            });
        } else {
            renderDiagram(this._getLocalizedCurrentPreset(), svg, this.lang, {
                colorSpace: this.harmonyControls.colorSpace,
                locked: this.harmonyControls.angleLocked
            });
        }
    }

    _updateLightsOverview() {
        if (!this.currentPreset) return;
        this.sandboxManager.renderLightsOverview(
            (light) => this.lightControls.selectLight(light),
            this.currentPreset?.isSandbox
        );
    }

    _onSandboxChange(newConfig) {
        if (!this.currentPreset) return;

        this._updateLightsOverview();
        this._updateDiagram();

        const localizedPreset = this._getLocalizedCurrentPreset();
        const selectedId = newConfig?.id || this.lightControls.selectedLightId;
        this.lightControls.renderLightSelector(localizedPreset, selectedId);

        if (newConfig) {
            const localizedLight = localizedPreset.lights.find(
                (light) => light.id === newConfig.id
            );
            if (localizedLight) {
                this.lightControls.selectLight(localizedLight);
            }
        } else {
            const stillExists = localizedPreset.lights.some(
                (light) => light.id === this.lightControls.selectedLightId
            );
            if (!stillExists) {
                this.lightControls.selectedLightId = null;
                document.getElementById('drag-indicator')?.classList.add('hidden');
                const container = document.getElementById('light-controls');
                if (container) clearChildren(container);
            }
        }
    }

    _setupDiagramToolbar() {
        const hslBtn = document.getElementById('diagram-space-hsl');
        const oklchBtn = document.getElementById('diagram-space-oklch');
        const lockBtn = document.getElementById('diagram-lock-btn');

        hslBtn?.addEventListener('click', () => {
            this.harmonyControls.setColorSpace('hsl');
            this._syncDiagramToolbar();
            this._updateDiagram();
        });

        oklchBtn?.addEventListener('click', () => {
            this.harmonyControls.setColorSpace('oklch');
            this._syncDiagramToolbar();
            this._updateDiagram();
        });

        lockBtn?.addEventListener('click', () => {
            this.harmonyControls.setAngleLocked(!this.harmonyControls.angleLocked);
            this._syncDiagramToolbar();
            this._updateDiagram();
        });

        this._syncDiagramToolbar();
    }

    _syncDiagramToolbar() {
        const hslBtn = document.getElementById('diagram-space-hsl');
        const oklchBtn = document.getElementById('diagram-space-oklch');
        const lockBtn = document.getElementById('diagram-lock-btn');
        const space = this.harmonyControls.colorSpace;
        const locked = this.harmonyControls.angleLocked;
        const copy = getAppCopy(this.lang);

        if (hslBtn) {
            hslBtn.classList.toggle('active', space === 'hsl');
            hslBtn.setAttribute('aria-pressed', space === 'hsl' ? 'true' : 'false');
        }
        if (oklchBtn) {
            oklchBtn.classList.toggle('active', space === 'oklch');
            oklchBtn.setAttribute('aria-pressed', space === 'oklch' ? 'true' : 'false');
        }
        if (lockBtn) {
            lockBtn.classList.toggle('active', locked);
            lockBtn.setAttribute('aria-pressed', locked ? 'true' : 'false');
            lockBtn.textContent = locked ? '🔒' : '🔓';
            lockBtn.title = locked ? copy.diagram.lockTitle : copy.diagram.unlockTitle;
        }
    }

    _syncCvdSvgMatrices() {
        ['protanopia', 'deuteranopia', 'tritanopia', 'monochrome'].forEach((mode) => {
            const filter = document.getElementById(`cvd-${mode}`);
            const matrix = filter?.querySelector('feColorMatrix');
            if (matrix) {
                matrix.setAttribute('values', getCvdFilterValues(mode));
            }
        });
    }

    _setupVisionSimulator() {
        document.querySelectorAll('.vision-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                this.setCvdMode(btn.dataset.cvd || 'normal');
            });
        });
    }

    _setupGeneralControls() {
        const controlsPanel = document.getElementById('controls-panel');
        const teachPanel = document.getElementById('teach-panel');
        const mobileTeachBtn = document.getElementById('mobile-btn-teach');
        const mobileControlsBtn = document.getElementById('mobile-btn-controls');

        document.getElementById('controls-toggle')?.addEventListener('click', (e) => {
            if (controlsPanel) {
                controlsPanel.classList.toggle('collapsed');
                e.currentTarget.setAttribute(
                    'aria-expanded',
                    controlsPanel.classList.contains('collapsed') ? 'false' : 'true'
                );
            }
        });

        document.getElementById('teach-toggle')?.addEventListener('click', (e) => {
            if (teachPanel) {
                teachPanel.classList.toggle('collapsed');
                e.currentTarget.setAttribute(
                    'aria-expanded',
                    teachPanel.classList.contains('collapsed') ? 'false' : 'true'
                );
            }
        });

        const setMobileDrawer = (target) => {
            const teachOpen = target === 'teach' && !teachPanel?.classList.contains('mobile-open');
            const controlsOpen =
                target === 'controls' && !controlsPanel?.classList.contains('mobile-open');

            teachPanel?.classList.toggle('mobile-open', teachOpen);
            controlsPanel?.classList.toggle('mobile-open', controlsOpen);

            mobileTeachBtn?.classList.toggle('active', teachOpen);
            mobileTeachBtn?.setAttribute('aria-expanded', teachOpen ? 'true' : 'false');
            mobileControlsBtn?.classList.toggle('active', controlsOpen);
            mobileControlsBtn?.setAttribute('aria-expanded', controlsOpen ? 'true' : 'false');
        };

        mobileTeachBtn?.addEventListener('click', () => setMobileDrawer('teach'));
        mobileControlsBtn?.addEventListener('click', () => setMobileDrawer('controls'));

        document.getElementById('exposure')?.addEventListener('input', (e) => {
            if (this.renderer) {
                this.renderer.toneMappingExposure = parseFloat(e.target.value);
                appEvents.emit('requestRender');
            }
        });

        document.getElementById('btn-help')?.addEventListener('click', () => {
            document.getElementById('onboarding')?.classList.remove('hidden');
        });
    }

    _setupExportModal() {
        const dialog = document.getElementById('export-modal');
        const openBtn = document.getElementById('btn-screenshot');
        const closeBtn = document.getElementById('export-modal-close');
        const cancelBtn = document.getElementById('btn-export-cancel');
        const form = document.getElementById('export-form');

        const openDialog = () => {
            if (!dialog) {
                this.takeScreenshot();
                return;
            }
            const includeCvd = document.getElementById('export-include-cvd');
            if (includeCvd) {
                includeCvd.checked = this.activeCvdMode !== 'normal';
            }
            if (typeof dialog.showModal === 'function') {
                dialog.showModal();
            } else {
                dialog.setAttribute('open', '');
            }
        };

        const closeDialog = () => {
            if (!dialog) return;
            if (typeof dialog.close === 'function') {
                dialog.close();
            } else {
                dialog.removeAttribute('open');
            }
        };

        openBtn?.addEventListener('click', openDialog);
        closeBtn?.addEventListener('click', closeDialog);
        cancelBtn?.addEventListener('click', closeDialog);

        // Fallback light-dismiss for browsers without <dialog closedby="any">
        if (
            dialog &&
            typeof HTMLDialogElement !== 'undefined' &&
            !('closedBy' in HTMLDialogElement.prototype)
        ) {
            let pressedOutside = false;
            const isOutside = (e) => {
                const r = dialog.getBoundingClientRect();
                return (
                    e.clientX < r.left ||
                    e.clientX > r.right ||
                    e.clientY < r.top ||
                    e.clientY > r.bottom
                );
            };
            dialog.addEventListener('pointerdown', (e) => {
                pressedOutside = isOutside(e);
            });
            dialog.addEventListener('pointerup', (e) => {
                if (pressedOutside && isOutside(e)) closeDialog();
            });
        }

        form?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const authorName = document.getElementById('export-author')?.value || '';
            const justification = document.getElementById('export-justification')?.value || '';
            const applyCvdOnExport = Boolean(
                document.getElementById('export-include-cvd')?.checked
            );

            await this.takeScreenshot({
                authorName,
                justification,
                applyCvdOnExport
            });
            closeDialog();
        });
    }

    async takeScreenshot({ authorName = '', justification = '', applyCvdOnExport = true } = {}) {
        const canvas = document.getElementById('scene-canvas');
        if (!canvas) return null;

        const diagramSvg = document.getElementById('lighting-diagram');
        return this.practiceExporter.generateSheet({
            canvas,
            diagramSvg,
            preset: this.currentPreset || {},
            lights: this.lightingSystem.getLights(),
            lang: this.lang,
            authorName,
            justification,
            cvdMode: this.activeCvdMode,
            applyCvdOnExport
        });
    }

    _setupLanguageSwitch() {
        document.querySelectorAll('.language-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                this.setLanguage(btn.dataset.lang || DEFAULT_LANGUAGE);
            });
        });
        this._updateLanguageSwitch();
    }

    _updateLanguageSwitch() {
        document.querySelectorAll('.language-btn').forEach((btn) => {
            const isActive = (btn.dataset.lang || DEFAULT_LANGUAGE) === this.lang;
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
    }

    _renderBackgroundControls() {
        const container = document.getElementById('bg-swatches');
        if (!container) return;

        clearChildren(container);
        const presets = getBackgroundPresets(this.lang);

        presets.forEach((preset) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'bg-swatch';
            btn.dataset.color = preset.color;
            btn.style.backgroundColor = preset.color;
            btn.title = preset.name;
            btn.setAttribute('aria-label', `${preset.name}`);
            if (preset.color.toLowerCase() === this.activeBackgroundColor?.toLowerCase()) {
                btn.classList.add('active');
            }
            btn.addEventListener('click', () => {
                this.activeBackgroundColor = preset.color;
                setBackdropColor(this.scene, this.environment, preset.color);
                const customInput = document.getElementById('bg-custom-color');
                if (customInput) customInput.value = preset.color;
                container
                    .querySelectorAll('.bg-swatch')
                    .forEach((s) => s.classList.remove('active'));
                btn.classList.add('active');
            });
            container.appendChild(btn);
        });

        const customInput = document.getElementById('bg-custom-color');
        if (customInput) {
            if (this._bgCustomColorInput && this._bgCustomColorHandler) {
                this._bgCustomColorInput.removeEventListener('input', this._bgCustomColorHandler);
            }

            customInput.value = this.activeBackgroundColor;
            this._bgCustomColorHandler = (e) => {
                this.activeBackgroundColor = e.target.value;
                setBackdropColor(this.scene, this.environment, e.target.value);
                container
                    .querySelectorAll('.bg-swatch')
                    .forEach((s) => s.classList.remove('active'));
            };
            customInput.addEventListener('input', this._bgCustomColorHandler);
            this._bgCustomColorInput = customInput;
        }
    }

    _renderModelSelector() {
        const container = document.getElementById('model-selector');
        if (!container) return;

        clearChildren(container);
        const models = getModelRegistry(this.lang);

        models.forEach((model) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'model-card' + (model.id === this.activeModelId ? ' active' : '');
            btn.dataset.modelId = model.id;
            btn.title = model.description;
            btn.setAttribute('aria-label', model.name);

            if (model.thumbnail) {
                const thumbEl = document.createElement('img');
                thumbEl.className = 'model-thumb';
                thumbEl.src = model.thumbnail;
                thumbEl.alt = '';
                thumbEl.width = 34;
                thumbEl.height = 34;
                thumbEl.loading = 'lazy';
                thumbEl.addEventListener('error', () => {
                    const iconFallback = document.createElement('span');
                    iconFallback.className = 'model-icon';
                    iconFallback.textContent = model.icon;
                    thumbEl.replaceWith(iconFallback);
                });
                btn.appendChild(thumbEl);
            } else {
                const iconEl = document.createElement('span');
                iconEl.className = 'model-icon';
                iconEl.textContent = model.icon;
                btn.appendChild(iconEl);
            }

            const nameEl = document.createElement('span');
            nameEl.className = 'model-name';
            nameEl.textContent = model.name;
            btn.appendChild(nameEl);

            btn.addEventListener('click', () => {
                this.activeModelId = model.id;
                switchModel(model.id);
                container
                    .querySelectorAll('.model-card')
                    .forEach((c) => c.classList.remove('active'));
                btn.classList.add('active');
            });
            container.appendChild(btn);
        });
    }

    hideLoading() {
        setTimeout(() => {
            document.getElementById('loading')?.classList.add('hidden');
        }, 800);
    }
}
