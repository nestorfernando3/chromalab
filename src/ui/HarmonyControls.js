import { clearChildren } from '../utils/dom.js';
import {
    hslToHex,
    oklchToHex,
    oklchToHexWithGamut,
    getHarmonyHues,
    hueName,
    normalizeHue
} from '../utils/color.js';
import { setBackdropColor } from '../model.js';
import { getAppCopy } from '../localization.js';

const HARMONY_IDS = ['complementary', 'analogous', 'triadic', 'split', 'tetradic', 'monochromatic'];
const SVG_NS = 'http://www.w3.org/2000/svg';

function getPrimaryHueIndex(harmonyType) {
    const offsets = getHarmonyHues(0, harmonyType);
    const idx = offsets.indexOf(0);
    return idx >= 0 ? idx : 0;
}

function isDescendantOf(node, ancestor) {
    let cur = node;
    while (cur) {
        if (cur === ancestor) return true;
        cur = cur.parentNode;
    }
    return false;
}

function createLockIcon(locked) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('lock-toggle-icon', locked ? 'icon-locked' : 'icon-unlocked');

    const body = document.createElementNS(SVG_NS, 'rect');
    body.setAttribute('x', '5');
    body.setAttribute('y', '11');
    body.setAttribute('width', '14');
    body.setAttribute('height', '10');
    body.setAttribute('rx', '2');
    svg.appendChild(body);

    const shackle = document.createElementNS(SVG_NS, 'path');
    shackle.setAttribute('d', locked ? 'M8 11V7a4 4 0 0 1 8 0v4' : 'M8 11V7a4 4 0 0 1 7.6-1.7');
    svg.appendChild(shackle);

    return svg;
}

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
        this.colorSpace = preset.defaultColorSpace === 'oklch' ? 'oklch' : 'hsl';
        this.chroma =
            typeof preset.chroma === 'number' && Number.isFinite(preset.chroma)
                ? preset.chroma
                : 0.16;
        this.oklchLightness =
            typeof preset.oklchLightness === 'number' && Number.isFinite(preset.oklchLightness)
                ? preset.oklchLightness
                : 0.68;
        this.angleLocked = true;
        this.syncBackdrop = false;
        this.customHues = null;
        this.render();
    }

    getHues() {
        if (!this.angleLocked && Array.isArray(this.customHues) && this.customHues.length > 0) {
            return this.customHues.map(normalizeHue);
        }
        return getHarmonyHues(this.baseHue, this.harmonyType);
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
        const nextLocked = Boolean(locked);
        const hadCustomHues = Array.isArray(this.customHues) && this.customHues.length > 0;
        this.angleLocked = nextLocked;
        if (this.angleLocked) {
            this.customHues = null;
        }
        this.render();
        if (this.angleLocked && hadCustomHues) {
            this.applyHarmonyToScene({ rebuildControls: false });
        }
    }

    setBaseHue(hue, { apply = false } = {}) {
        const prevBase = this.baseHue;
        const nextBase = normalizeHue(Math.round(hue));
        const delta = nextBase - prevBase;
        this.baseHue = nextBase;
        const preset = this.getCurrentPreset?.();
        if (preset) preset.baseHue = this.baseHue;
        if (this.angleLocked) {
            this.customHues = null;
        } else if (Array.isArray(this.customHues) && this.customHues.length > 0 && delta !== 0) {
            this.customHues = this.customHues.map((h) => normalizeHue(h + delta));
        }
        if (apply) {
            this.applyHarmonyToScene({ rebuildControls: false });
            this._syncSliderDomValues();
        } else {
            this._syncSliderDomValues();
            this._renderSwatchesOnly();
        }
    }

    setCustomHues(hues, { apply = false } = {}) {
        this.customHues =
            Array.isArray(hues) && hues.length > 0 ? hues.map((h) => normalizeHue(h)) : null;
        if (this.customHues && this.customHues.length > 0) {
            const primaryIdx = getPrimaryHueIndex(this.harmonyType);
            this.baseHue = this.customHues[primaryIdx] ?? this.customHues[0];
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
            this._updateHueTrackGradient();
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

    _computeHueTrackGradient() {
        const stops = [];
        for (let deg = 0; deg <= 360; deg += 30) {
            const hex =
                this.colorSpace === 'oklch'
                    ? oklchToHex(this.oklchLightness, this.chroma, deg)
                    : hslToHex(deg, this.saturation, this.lightness);
            stops.push(hex);
        }
        return `linear-gradient(90deg, ${stops.join(', ')})`;
    }

    _updateHueTrackGradient(sliderEl = null) {
        const hueInput =
            sliderEl ||
            (typeof document !== 'undefined' ? document.getElementById('harmony-hue') : null);
        if (!hueInput || !hueInput.style) return;
        const gradient = this._computeHueTrackGradient();
        if (typeof hueInput.style.setProperty === 'function') {
            hueInput.style.setProperty('--hue-track-gradient', gradient);
        } else {
            hueInput.style['--hue-track-gradient'] = gradient;
        }
    }

    _formatHueAriaValueText(v, lang = this.getLang?.() || 'es') {
        const deg = Math.round(normalizeHue(v));
        return `${deg}° · ${hueName(deg, lang, this.colorSpace)}`;
    }

    _syncSliderDomValues() {
        if (typeof document === 'undefined') return;
        const hueInput = document.getElementById('harmony-hue');
        const hueVal = document.getElementById('harmony-hue-val');
        const rounded = Math.round(this.baseHue);
        if (hueInput) {
            hueInput.value = String(rounded);
            hueInput.setAttribute('aria-valuetext', this._formatHueAriaValueText(rounded));
        }
        if (hueVal) hueVal.textContent = `${rounded}°`;
    }

    _renderSwatchesOnly() {
        if (typeof document === 'undefined') return;
        const preview = document.getElementById('harmony-color-preview');
        if (!preview) return;
        clearChildren(preview);

        const lang = this.getLang?.() || 'es';
        const isEn = String(lang).toLowerCase().startsWith('en');
        const hues = this.getHues();
        const swatchData = hues.map((h) => {
            if (this.colorSpace === 'oklch') {
                return oklchToHexWithGamut(this.oklchLightness, this.chroma, h);
            }
            return {
                hex: hslToHex(h, this.saturation, this.lightness),
                clipped: false,
                achievedC: null
            };
        });

        swatchData.forEach(({ hex, clipped, achievedC }, idx) => {
            const chip = document.createElement('div');
            chip.className = 'harmony-swatch-chip' + (clipped ? ' is-gamut-clipped' : '');
            const clipLabel =
                clipped && achievedC !== null
                    ? isEn
                        ? `sRGB gamut clipped (achieved C=${achievedC.toFixed(2)})`
                        : `Recortado a gamut sRGB (C real=${achievedC.toFixed(2)})`
                    : '';
            if (clipped && achievedC !== null) {
                chip.dataset.gamutClipped = 'true';
                chip.title = clipLabel;
            }

            const box = document.createElement('span');
            box.className = 'harmony-swatch-dot';
            box.style.backgroundColor = hex;

            const name = document.createElement('span');
            name.className = 'harmony-swatch-name';
            name.textContent = hueName(hues[idx] ?? this.baseHue, lang, this.colorSpace);

            const code = document.createElement('span');
            code.className = 'harmony-swatch-hex';
            code.textContent = hex.toUpperCase();

            chip.appendChild(box);
            chip.appendChild(name);
            chip.appendChild(code);

            if (clipped && achievedC !== null) {
                const badge = document.createElement('span');
                badge.className = 'swatch-gamut-badge';
                badge.setAttribute('aria-hidden', 'true');
                badge.textContent = `sRGB · C ${achievedC.toFixed(2)}`;
                chip.appendChild(badge);

                const srBadge = document.createElement('span');
                srBadge.className = 'sr-only';
                srBadge.textContent = clipLabel;
                chip.appendChild(srBadge);
            }

            preview.appendChild(chip);
        });
    }

    _captureFocusedControl(container) {
        const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
        if (!activeEl || !isDescendantOf(activeEl, container)) return null;

        const space = activeEl.getAttribute?.('data-space');
        if (space) return { kind: 'space', value: space };

        if (
            activeEl.getAttribute?.('data-harmony-control') === 'lock' ||
            activeEl.classList?.contains('lock-toggle-btn')
        ) {
            return { kind: 'lock' };
        }

        const harmonyType = activeEl.getAttribute?.('data-harmony-type');
        if (harmonyType) return { kind: 'harmony', value: harmonyType };

        if (activeEl.id) return { kind: 'id', value: activeEl.id };
        return null;
    }

    _restoreFocusedControl(container, focusTarget) {
        if (!focusTarget || !container) return;
        let nextEl = null;
        if (focusTarget.kind === 'space') {
            nextEl = container.querySelector(`[data-space="${focusTarget.value}"]`);
        } else if (focusTarget.kind === 'lock') {
            nextEl = container.querySelector('.lock-toggle-btn');
        } else if (focusTarget.kind === 'harmony') {
            nextEl = container.querySelector(`[data-harmony-type="${focusTarget.value}"]`);
        } else if (focusTarget.kind === 'id') {
            nextEl = container.querySelector(`#${focusTarget.value}`);
        }
        if (nextEl && typeof nextEl.focus === 'function') {
            try {
                nextEl.focus({ preventScroll: true });
            } catch {
                nextEl.focus();
            }
        }
    }

    render() {
        const container =
            typeof document !== 'undefined'
                ? document.getElementById('harmony-controls-content')
                : null;
        if (!container) return;

        const focusTarget = this._captureFocusedControl(container);
        clearChildren(container);
        const lang = this.getLang?.() || 'es';
        const copy = getAppCopy(lang);

        // Mode & Lock toolbar
        const toolbar = document.createElement('div');
        toolbar.className = 'harmony-mode-bar';

        const spaceToggle = document.createElement('div');
        spaceToggle.className = 'segmented-pill';
        spaceToggle.setAttribute('role', 'group');
        spaceToggle.setAttribute(
            'aria-label',
            String(lang).toLowerCase().startsWith('en') ? 'Color space' : 'Espacio de color'
        );

        ['hsl', 'oklch'].forEach((space) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pill-btn' + (this.colorSpace === space ? ' active' : '');
            btn.dataset.space = space;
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
        lockBtn.className =
            'lock-toggle-btn' + (this.angleLocked ? ' active is-locked' : ' is-unlocked');
        lockBtn.dataset.harmonyControl = 'lock';
        lockBtn.dataset.locked = this.angleLocked ? 'true' : 'false';
        lockBtn.setAttribute('aria-pressed', this.angleLocked ? 'true' : 'false');
        const lockLabelText = this.angleLocked ? copy.diagram.lockTitle : copy.diagram.unlockTitle;
        lockBtn.setAttribute('aria-label', lockLabelText);
        lockBtn.title = lockLabelText;
        lockBtn.appendChild(createLockIcon(this.angleLocked));
        const lockTextSpan = document.createElement('span');
        lockTextSpan.className = 'lock-toggle-label';
        lockTextSpan.textContent = this.angleLocked ? copy.diagram.locked : copy.diagram.unlocked;
        lockBtn.appendChild(lockTextSpan);
        lockBtn.addEventListener('click', () => {
            const willRelockWithCustomHues =
                !this.angleLocked && Array.isArray(this.customHues) && this.customHues.length > 0;
            this.setAngleLocked(!this.angleLocked);
            if (!willRelockWithCustomHues) {
                this.onHarmonyApplied?.({
                    colors: this.getColors(),
                    hues: this.getHues(),
                    colorSpace: this.colorSpace,
                    angleLocked: this.angleLocked,
                    syncBackdrop: this.syncBackdrop
                });
            }
        });

        toolbar.appendChild(spaceToggle);
        toolbar.appendChild(lockBtn);
        container.appendChild(toolbar);

        // Harmony type grid
        const grid = document.createElement('div');
        grid.className = 'harmony-types';
        grid.setAttribute('role', 'group');
        grid.setAttribute(
            'aria-label',
            copy.sections?.harmony ||
                (String(lang).toLowerCase().startsWith('en')
                    ? 'Color Harmony'
                    : 'Armonía Cromática')
        );
        HARMONY_IDS.forEach((ht) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'harmony-btn' + (this.harmonyType === ht ? ' active' : '');
            btn.dataset.harmonyType = ht;
            btn.setAttribute('aria-pressed', this.harmonyType === ht ? 'true' : 'false');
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

        const hueRow = this._buildSlider({
            id: 'harmony-hue',
            label: copy.harmony.hue,
            min: 0,
            max: 359,
            step: 1,
            value: Math.round(this.baseHue),
            format: (v) => `${Math.round(v)}°`,
            formatAriaValueText: (v) => this._formatHueAriaValueText(v, lang),
            extraClass: 'hue-slider',
            onInput: (v) => {
                this.setBaseHue(v, { apply: true });
            }
        });
        const hueSliderEl = hueRow.querySelector('#harmony-hue');
        this._updateHueTrackGradient(hueSliderEl);
        slidersWrap.appendChild(hueRow);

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
                    formatAriaValueText: (v) => `C ${Number(v).toFixed(2)}`,
                    onInput: (v) => {
                        this.chroma = v;
                        this._updateHueTrackGradient();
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
                    formatAriaValueText: (v) => `L ${Math.round(v)}%`,
                    onInput: (v) => {
                        this.oklchLightness = v / 100;
                        this._updateHueTrackGradient();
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
                    formatAriaValueText: (v) => `${Math.round(v)}%`,
                    onInput: (v) => {
                        this.saturation = v / 100;
                        this._updateHueTrackGradient();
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
                    formatAriaValueText: (v) => `L ${Math.round(v)}%`,
                    onInput: (v) => {
                        this.lightness = v / 100;
                        this._updateHueTrackGradient();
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

        this._restoreFocusedControl(container, focusTarget);
    }

    _buildSlider({
        id,
        label,
        min,
        max,
        step,
        value,
        format,
        formatAriaValueText = format,
        extraClass = '',
        onInput
    }) {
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
        slider.setAttribute('aria-valuetext', formatAriaValueText(value));

        const valueEl = document.createElement('span');
        valueEl.className = 'control-value';
        valueEl.id = `${id}-val`;
        valueEl.textContent = format(value);

        slider.addEventListener('input', (e) => {
            const v = parseFloat(e.target.value);
            valueEl.textContent = format(v);
            slider.setAttribute('aria-valuetext', formatAriaValueText(v));
            onInput(v);
        });

        row.appendChild(labelEl);
        row.appendChild(slider);
        row.appendChild(valueEl);
        return row;
    }
}
