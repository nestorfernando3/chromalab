import { clearChildren } from '../utils/dom.js';
import { hslToHex, oklchToHex, getHarmonyHues, hueName } from '../utils/color.js';
import { setBackdropColor } from '../model.js';
import { getAppCopy } from '../localization.js';

const HARMONY_IDS = ['complementary', 'analogous', 'triadic', 'split', 'tetradic', 'monochromatic'];

export class HarmonyControls {
    constructor(lightingSystem, scene, environment, getCurrentPreset, getLang, onHarmonyApplied) {
        this.lightingSystem = lightingSystem;
        this.scene = scene;
        this.environment = environment;
        this.getCurrentPreset = getCurrentPreset;
        this.getLang = getLang;
        this.onHarmonyApplied = onHarmonyApplied;

        this.harmonyType = 'complementary';
        this.baseHue = 200;
        this.saturation = 0.75;
        this.chroma = 0.16;
        this.lightness = 0.5;
        this.oklchLightness = 0.68;
        this.colorSpace = 'hsl';
        this.angleLocked = true;
        this.syncBackdrop = false;
        this.customHues = null;
    }

    syncFromPreset(preset) {
        if (!preset) return;
        this.harmonyType = preset.harmonyType || 'complementary';
        this.baseHue = typeof preset.baseHue === 'number' ? preset.baseHue : 200;
        this.saturation = typeof preset.saturation === 'number' ? preset.saturation : 0.7;
        this.lightness = typeof preset.lightness === 'number' ? preset.lightness : 0.5;
        this.customHues = null;
        this.render();
    }

    getHues() {
        return getHarmonyHues(
            this.baseHue,
            this.harmonyType,
            this.angleLocked ? null : this.customHues
        );
    }

    getColors() {
        const hues = this.getHues();
        if (this.colorSpace === 'oklch') {
            return hues.map((h) => oklchToHex(this.oklchLightness, this.chroma, h));
        }
        return hues.map((h) => hslToHex(h, this.saturation, this.lightness));
    }

    setColorSpace(space) {
        const next = space === 'oklch' ? 'oklch' : 'hsl';
        if (this.colorSpace === next) return;
        this.colorSpace = next;
        this.render();
    }

    setAngleLocked(locked) {
        this.angleLocked = Boolean(locked);
        if (this.angleLocked) {
            this.customHues = null;
        }
        this.render();
    }

    setBaseHue(hue, { apply = false } = {}) {
        this.baseHue = ((Math.round(hue) % 360) + 360) % 360;
        const preset = this.getCurrentPreset?.();
        if (preset) preset.baseHue = this.baseHue;
        if (this.angleLocked) this.customHues = null;
        if (apply) {
            this.applyHarmonyToScene({ rebuildControls: false });
            this._syncSliderDomValues();
        } else {
            this._syncSliderDomValues();
            this._renderSwatchesOnly();
        }
    }

    setCustomHues(hues, { apply = false } = {}) {
        this.customHues = Array.isArray(hues) ? [...hues] : null;
        if (this.customHues && this.customHues.length > 0) {
            this.baseHue = this.customHues[0];
            const preset = this.getCurrentPreset?.();
            if (preset) preset.baseHue = this.baseHue;
        }
        if (apply) {
            this.applyHarmonyToScene({ rebuildControls: false });
            this._syncSliderDomValues();
        } else {
            this._syncSliderDomValues();
            this._renderSwatchesOnly();
        }
    }

    applyHarmonyToScene({ rebuildControls = true } = {}) {
        const preset = this.getCurrentPreset?.();
        if (!preset) return;

        preset.baseHue = this.baseHue;
        preset.harmonyType = this.harmonyType;
        preset.saturation = this.saturation;
        preset.lightness = this.lightness;

        const colors = this.getColors();
        if (!colors.length) return;

        const lights = preset.lights || [];
        const keyLight = lights.find((l) => l.type === 'key');
        const fillLight = lights.find((l) => l.type === 'fill');
        const rimLights = lights.filter((l) => l.type === 'rim' || l.type === 'back');

        const assignedIds = new Set();
        if (keyLight) {
            keyLight.color = colors[0];
            this.lightingSystem?.updateLightColor(keyLight.id, colors[0]);
            assignedIds.add(keyLight.id);
        }
        if (fillLight) {
            const fillColor = colors[1] || colors[0];
            fillLight.color = fillColor;
            this.lightingSystem?.updateLightColor(fillLight.id, fillColor);
            assignedIds.add(fillLight.id);
        }
        rimLights.forEach((rimLight, idx) => {
            const rimColor = colors[2 + idx] || colors[Math.min(2, colors.length - 1)] || colors[0];
            rimLight.color = rimColor;
            this.lightingSystem?.updateLightColor(rimLight.id, rimColor);
            assignedIds.add(rimLight.id);
        });

        let extraIdx = 0;
        lights.forEach((light) => {
            if (assignedIds.has(light.id)) return;
            const c = colors[extraIdx % colors.length];
            light.color = c;
            this.lightingSystem?.updateLightColor(light.id, c);
            extraIdx++;
        });

        if (this.syncBackdrop && this.scene && this.environment) {
            setBackdropColor(this.scene, this.environment, colors[0]);
        }

        if (rebuildControls) {
            this.render();
        } else {
            this._renderSwatchesOnly();
        }

        this.onHarmonyApplied?.({
            colors,
            hues: this.getHues(),
            colorSpace: this.colorSpace,
            angleLocked: this.angleLocked,
            syncBackdrop: this.syncBackdrop
        });
    }

    _syncSliderDomValues() {
        if (typeof document === 'undefined') return;
        const hueInput = document.getElementById('harmony-hue');
        const hueVal = document.getElementById('harmony-hue-val');
        if (hueInput) hueInput.value = String(Math.round(this.baseHue));
        if (hueVal) hueVal.textContent = `${Math.round(this.baseHue)}°`;
    }

    _renderSwatchesOnly() {
        if (typeof document === 'undefined') return;
        const preview = document.getElementById('harmony-color-preview');
        if (!preview) return;
        clearChildren(preview);

        const lang = this.getLang?.() || 'es';
        const colors = this.getColors();
        const hues = this.getHues();

        colors.forEach((hex, idx) => {
            const chip = document.createElement('div');
            chip.className = 'harmony-swatch-chip';

            const box = document.createElement('span');
            box.className = 'harmony-swatch-dot';
            box.style.backgroundColor = hex;

            const name = document.createElement('span');
            name.className = 'harmony-swatch-name';
            name.textContent = hueName(hues[idx] ?? this.baseHue, lang);

            const code = document.createElement('span');
            code.className = 'harmony-swatch-hex';
            code.textContent = hex.toUpperCase();

            chip.appendChild(box);
            chip.appendChild(name);
            chip.appendChild(code);
            preview.appendChild(chip);
        });
    }

    render() {
        const container =
            typeof document !== 'undefined'
                ? document.getElementById('harmony-controls-content')
                : null;
        if (!container) return;

        clearChildren(container);
        const lang = this.getLang?.() || 'es';
        const copy = getAppCopy(lang);

        // Mode & Lock toolbar
        const toolbar = document.createElement('div');
        toolbar.className = 'harmony-mode-bar';

        const spaceToggle = document.createElement('div');
        spaceToggle.className = 'segmented-pill';
        spaceToggle.setAttribute('role', 'group');

        ['hsl', 'oklch'].forEach((space) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pill-btn' + (this.colorSpace === space ? ' active' : '');
            btn.textContent = space.toUpperCase();
            btn.setAttribute('aria-pressed', this.colorSpace === space ? 'true' : 'false');
            btn.addEventListener('click', () => {
                this.colorSpace = space;
                this.applyHarmonyToScene({ rebuildControls: true });
            });
            spaceToggle.appendChild(btn);
        });

        const lockBtn = document.createElement('button');
        lockBtn.type = 'button';
        lockBtn.className = 'lock-toggle-btn' + (this.angleLocked ? ' active' : '');
        lockBtn.setAttribute('aria-pressed', this.angleLocked ? 'true' : 'false');
        lockBtn.title = this.angleLocked ? copy.diagram.lockTitle : copy.diagram.unlockTitle;
        lockBtn.textContent = this.angleLocked
            ? `🔒 ${copy.diagram.locked}`
            : `🔓 ${copy.diagram.unlocked}`;
        lockBtn.addEventListener('click', () => {
            this.setAngleLocked(!this.angleLocked);
            this.onHarmonyApplied?.({
                colors: this.getColors(),
                hues: this.getHues(),
                colorSpace: this.colorSpace,
                angleLocked: this.angleLocked,
                syncBackdrop: this.syncBackdrop
            });
        });

        toolbar.appendChild(spaceToggle);
        toolbar.appendChild(lockBtn);
        container.appendChild(toolbar);

        // Harmony type grid
        const grid = document.createElement('div');
        grid.className = 'harmony-types';
        HARMONY_IDS.forEach((ht) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'harmony-btn' + (this.harmonyType === ht ? ' active' : '');
            btn.textContent = copy.harmony.types[ht] || ht;
            btn.addEventListener('click', () => {
                this.harmonyType = ht;
                this.customHues = null;
                this.applyHarmonyToScene({ rebuildControls: true });
            });
            grid.appendChild(btn);
        });
        container.appendChild(grid);

        // Sliders (Hue, Saturation/Chroma, Lightness)
        const slidersWrap = document.createElement('div');
        slidersWrap.className = 'harmony-sliders';

        slidersWrap.appendChild(
            this._buildSlider({
                id: 'harmony-hue',
                label: copy.harmony.hue,
                min: 0,
                max: 360,
                step: 1,
                value: Math.round(this.baseHue),
                format: (v) => `${Math.round(v)}°`,
                extraClass: 'hue-slider',
                onInput: (v) => {
                    this.baseHue = v;
                    if (this.angleLocked) this.customHues = null;
                    this.applyHarmonyToScene({ rebuildControls: false });
                }
            })
        );

        if (this.colorSpace === 'oklch') {
            slidersWrap.appendChild(
                this._buildSlider({
                    id: 'harmony-chroma',
                    label: copy.harmony.chroma,
                    min: 0,
                    max: 0.34,
                    step: 0.01,
                    value: this.chroma,
                    format: (v) => Number(v).toFixed(2),
                    onInput: (v) => {
                        this.chroma = v;
                        this.applyHarmonyToScene({ rebuildControls: false });
                    }
                })
            );
            slidersWrap.appendChild(
                this._buildSlider({
                    id: 'harmony-oklch-l',
                    label: copy.harmony.lightness,
                    min: 20,
                    max: 92,
                    step: 1,
                    value: Math.round(this.oklchLightness * 100),
                    format: (v) => `${Math.round(v)}%`,
                    onInput: (v) => {
                        this.oklchLightness = v / 100;
                        this.applyHarmonyToScene({ rebuildControls: false });
                    }
                })
            );
        } else {
            slidersWrap.appendChild(
                this._buildSlider({
                    id: 'harmony-sat',
                    label: copy.harmony.saturation,
                    min: 0,
                    max: 100,
                    step: 1,
                    value: Math.round(this.saturation * 100),
                    format: (v) => `${Math.round(v)}%`,
                    onInput: (v) => {
                        this.saturation = v / 100;
                        this.applyHarmonyToScene({ rebuildControls: false });
                    }
                })
            );
            slidersWrap.appendChild(
                this._buildSlider({
                    id: 'harmony-light',
                    label: copy.harmony.lightness,
                    min: 15,
                    max: 85,
                    step: 1,
                    value: Math.round(this.lightness * 100),
                    format: (v) => `${Math.round(v)}%`,
                    onInput: (v) => {
                        this.lightness = v / 100;
                        this.applyHarmonyToScene({ rebuildControls: false });
                    }
                })
            );
        }

        container.appendChild(slidersWrap);

        // Backdrop sync checkbox
        const syncRow = document.createElement('label');
        syncRow.className = 'harmony-sync-toggle';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.id = 'harmony-sync-backdrop';
        checkbox.checked = this.syncBackdrop;
        checkbox.addEventListener('change', (e) => {
            this.syncBackdrop = e.target.checked;
            if (this.syncBackdrop) {
                this.applyHarmonyToScene({ rebuildControls: false });
            }
        });
        const syncText = document.createElement('span');
        syncText.textContent = copy.harmony.syncBackdrop;
        syncRow.appendChild(checkbox);
        syncRow.appendChild(syncText);
        container.appendChild(syncRow);

        // Live palette swatches
        const preview = document.createElement('div');
        preview.id = 'harmony-color-preview';
        preview.className = 'harmony-swatch-strip';
        container.appendChild(preview);
        this._renderSwatchesOnly();
    }

    _buildSlider({ id, label, min, max, step, value, format, extraClass = '', onInput }) {
        const row = document.createElement('div');
        row.className = 'control-row compact';

        const labelEl = document.createElement('label');
        labelEl.className = 'control-label';
        labelEl.htmlFor = id;
        labelEl.textContent = label;

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.id = id;
        slider.className = `control-slider ${extraClass}`.trim();
        slider.min = String(min);
        slider.max = String(max);
        slider.step = String(step);
        slider.value = String(value);

        const valueEl = document.createElement('span');
        valueEl.className = 'control-value';
        valueEl.id = `${id}-val`;
        valueEl.textContent = format(value);

        slider.addEventListener('input', (e) => {
            const v = parseFloat(e.target.value);
            valueEl.textContent = format(v);
            onInput(v);
        });

        row.appendChild(labelEl);
        row.appendChild(slider);
        row.appendChild(valueEl);
        return row;
    }
}
