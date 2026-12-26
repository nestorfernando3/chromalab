/**
 * LightControls — handles light selection, sliders, color pickers,
 * cone/softbox controls and drag feedback in the controls panel.
 */
import { createElement, clearChildren, bindSlider } from '../utils/dom.js';
import { appEvents } from '../utils/events.js';
import { getAppCopy, getLightTypeLabel } from '../localization.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function formatSliderValueText(prop, value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return '';
    switch (prop) {
        case 'intensity':
            return `${Math.round(num * 100)}%`;
        case 'x':
        case 'z': {
            const rounded = Math.abs(num) < 0.05 ? 0 : num;
            const sign = rounded > 0 ? '+' : '';
            return `${sign}${rounded.toFixed(1)} m`;
        }
        case 'y':
        case 'width':
        case 'height':
            return `${num.toFixed(1)} m`;
        case 'cone':
            return `${Math.round(num)}°`;
        default:
            return num.toFixed(1);
    }
}

function createInlineSvg(elements, size = 16) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    elements.forEach(([tag, attrs]) => {
        const node = document.createElementNS(SVG_NS, tag);
        Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
        svg.appendChild(node);
    });
    return svg;
}

function createResetIcon() {
    return createInlineSvg([
        ['path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }],
        ['path', { d: 'M3 3v5h5' }]
    ]);
}

function createDuplicateIcon() {
    return createInlineSvg([
        ['rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }],
        ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }]
    ]);
}

export class LightControls {
    /**
     * @param {import('../lighting.js').LightingSystem} lightingSystem
     * @param {Function} getCurrentPreset - returns current preset object
     * @param {Function} getLanguage - returns current UI language
     * @param {Function} onDiagramUpdate - callback to re-render diagram
     */
    constructor(lightingSystem, getCurrentPreset, getLanguage, onDiagramUpdate) {
        this.lightingSystem = lightingSystem;
        this.getCurrentPreset = getCurrentPreset;
        this.getLanguage = getLanguage;
        this.onDiagramUpdate = onDiagramUpdate;
        this.selectedLightId = null;
    }

    // ── Public API ────────────────────────────────────────────────────────────

    /** Select a light: updates 3D highlight, panel, and controls */
    selectLight(lightOrId, { openMobileDrawer } = {}) {
        const preset = this.getCurrentPreset?.();
        if (!preset || !Array.isArray(preset.lights)) return;

        const lightId = typeof lightOrId === 'string' ? lightOrId : lightOrId?.id;
        if (!lightId) return;

        // Always resolve the canonical live config so edits never revert to stale localized clones
        const liveLight =
            preset.lights.find((l) => l.id === lightId) ||
            (typeof lightOrId === 'object' ? lightOrId : null);
        if (!liveLight) return;

        this.selectedLightId = liveLight.id;

        // Update visual & ARIA selection in lights list
        document.querySelectorAll('.light-item').forEach((item) => {
            const isSelected = item.dataset.lightId === liveLight.id;
            item.classList.toggle('selected', isSelected);
            const selectBtn = item.querySelector('.light-item-select');
            if (selectBtn) {
                selectBtn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
            }
        });

        // Highlight in 3D scene
        preset.lights.forEach((l) => {
            this.lightingSystem.highlightLight(l.id, l.id === liveLight.id);
        });

        // Show controls panel
        const controlsPanel = document.getElementById('controls-panel');
        const teachPanel = document.getElementById('teach-panel');
        controlsPanel?.classList.remove('collapsed');
        document.getElementById('controls-toggle')?.setAttribute('aria-expanded', 'true');
        document.getElementById('drag-indicator')?.classList.remove('hidden');

        // On mobile viewports, selecting a light from #teach-panel opens the #controls-panel drawer
        const isMobileViewport =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(max-width: 960px)').matches;
        const shouldOpenMobileDrawer =
            openMobileDrawer === true ||
            (openMobileDrawer !== false && Boolean(teachPanel?.classList.contains('mobile-open')));

        const shouldSwitchToMobileControls =
            shouldOpenMobileDrawer &&
            (isMobileViewport || teachPanel?.classList.contains('mobile-open'));

        if (shouldSwitchToMobileControls) {
            controlsPanel?.classList.add('mobile-open');
            if (controlsPanel) controlsPanel.inert = false;
        }

        this.renderLightControls(liveLight);
        this.renderLightSelector(preset, liveLight.id);
        this.onDiagramUpdate?.();

        if (shouldSwitchToMobileControls) {
            if (teachPanel?.contains(document.activeElement)) {
                const nextFocus =
                    controlsPanel?.querySelector(
                        '#ctrl-intensity, #controls-content button:not([disabled]), #controls-content input:not([disabled])'
                    ) || document.getElementById('mobile-btn-controls');
                nextFocus?.focus?.();
            }

            teachPanel?.classList.remove('mobile-open');
            if (teachPanel) teachPanel.inert = true;

            const mobileTeachBtn = document.getElementById('mobile-btn-teach');
            const mobileControlsBtn = document.getElementById('mobile-btn-controls');
            mobileTeachBtn?.classList.remove('active');
            mobileTeachBtn?.setAttribute('aria-expanded', 'false');
            mobileControlsBtn?.classList.add('active');
            mobileControlsBtn?.setAttribute('aria-expanded', 'true');
        }
    }

    /** Sync slider values when the light is dragged in 3D or reset */
    onLightDragged(lightId, position) {
        if (this.selectedLightId === lightId) {
            const setVal = (id, prop, val) => {
                const el = document.getElementById(id);
                const valEl = document.getElementById(id.replace('ctrl', 'val'));
                if (el) {
                    el.value = val;
                    el.setAttribute('aria-valuetext', formatSliderValueText(prop, val));
                }
                if (valEl) valEl.textContent = Number(val).toFixed(1);
            };
            setVal('ctrl-x', 'x', position.x);
            // Also update Y when called from resetLightPosition
            if (position.y != null) setVal('ctrl-y', 'y', position.y);
            setVal('ctrl-z', 'z', position.z);
        }

        // Keep preset data in sync for diagram updates
        const preset = this.getCurrentPreset?.();
        const lightConfig = preset?.lights?.find?.((l) => l.id === lightId);
        if (lightConfig) {
            lightConfig.position.x = position.x;
            if (position.y != null) lightConfig.position.y = position.y;
            lightConfig.position.z = position.z;
        }
        this.onDiagramUpdate?.();
    }

    /** Render the light-type pill selector */
    renderLightSelector(preset, selectedId = null) {
        const container = document.getElementById('light-selector');
        if (!container) return;

        clearChildren(container);
        const lang = this.getLanguage();

        preset.lights.forEach((light) => {
            const typeLabel = getLightTypeLabel(lang, light.freeLightType || light.type);
            const dot = createElement('span', {
                className: 'light-select-dot',
                style: { backgroundColor: light.color }
            });

            const btn = createElement(
                'button',
                {
                    type: 'button',
                    className: 'light-select-btn' + (light.id === selectedId ? ' active' : ''),
                    'data-light-id': light.id,
                    'aria-pressed': light.id === selectedId ? 'true' : 'false'
                },
                [dot, ` ${typeLabel}`]
            );

            btn.addEventListener('click', () =>
                this.selectLight(light.id, { openMobileDrawer: false })
            );
            container.appendChild(btn);
        });
    }

    /** Render the detailed sliders / controls for the selected light */
    renderLightControls(light) {
        const container = document.getElementById('light-controls');
        if (!container) return;

        clearChildren(container);
        const copy = getAppCopy(this.getLanguage());
        const labels = copy.lightControls;

        // -- Intensity row --
        container.appendChild(
            this._makeSliderRow(labels.intensity, 'intensity', 0, 5, 0.1, light.intensity)
        );

        // -- Color row --
        container.appendChild(this._makeColorRow(labels.color, 'color', light.color));

        // -- Position rows --
        container.appendChild(this._makeSliderRow(labels.posX, 'x', -5, 5, 0.1, light.position.x));
        container.appendChild(this._makeSliderRow(labels.posY, 'y', 0, 6, 0.1, light.position.y));
        container.appendChild(this._makeSliderRow(labels.posZ, 'z', -5, 5, 0.1, light.position.z));

        // -- Spot cone (sandbox spot only) --
        if (light.type === 'key' && light.freeLight) {
            container.appendChild(
                this._makeSliderRow(labels.cone, 'cone', 5, 90, 1, light.coneAngle ?? 45, 0)
            );
        }

        // -- RectAreaLight dimensions --
        if (light.type === 'rect') {
            container.appendChild(
                this._makeSliderRow(labels.width, 'width', 0.5, 5, 0.1, light.width ?? 2)
            );
            container.appendChild(
                this._makeSliderRow(labels.height, 'height', 0.5, 4, 0.1, light.height ?? 1.5)
            );
        }

        // -- Action buttons row --
        const resetBtn = createElement(
            'button',
            {
                type: 'button',
                className: 'reset-light-btn',
                id: 'btn-reset-light',
                title: labels.reset
            },
            [createResetIcon(), createElement('span', {}, [labels.reset])]
        );

        const resetRow = createElement('div', { className: 'control-row reset-row' }, [resetBtn]);

        const preset = this.getCurrentPreset();
        if (preset?.isSandbox) {
            const dupBtn = createElement(
                'button',
                {
                    type: 'button',
                    className: 'dup-light-btn',
                    id: 'btn-dup-light',
                    title: labels.duplicate
                },
                [createDuplicateIcon(), createElement('span', {}, [labels.duplicate])]
            );
            resetRow.appendChild(dupBtn);
        }

        container.appendChild(resetRow);

        this._bindControlEvents(light.id);
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    /** Build a labelled slider row */
    _makeSliderRow(label, prop, min, max, step, value, decimals = 1) {
        const id = `ctrl-${prop}`;
        const valId = id.replace('ctrl', 'val');

        const labelEl = createElement('label', { className: 'control-label', for: id }, [label]);
        const slider = createElement('input', {
            type: 'range',
            className: 'control-slider',
            id,
            min: String(min),
            max: String(max),
            step: String(step),
            value: String(value),
            'aria-valuetext': formatSliderValueText(prop, value)
        });
        const valueSpan = createElement('span', { className: 'control-value', id: valId }, [
            Number(value).toFixed(decimals)
        ]);

        return createElement('div', { className: 'control-row' }, [labelEl, slider, valueSpan]);
    }

    /** Build a labelled color-picker row */
    _makeColorRow(label, prop, initialColor) {
        const id = `ctrl-${prop}`;
        const valId = `val-${prop}`;
        const hexText = String(initialColor || '#ffffff').toUpperCase();
        const labelEl = createElement('label', { className: 'control-label', for: id }, [label]);
        const picker = createElement('input', {
            type: 'color',
            className: 'control-color',
            id,
            value: initialColor
        });
        const valueSpan = createElement(
            'span',
            {
                className: 'control-value control-color-hex',
                id: valId,
                style: { fontVariantNumeric: 'tabular-nums' }
            },
            [hexText]
        );
        return createElement('div', { className: 'control-row' }, [labelEl, picker, valueSpan]);
    }

    /** Attach reactive input events to all controls */
    _bindControlEvents(lightId) {
        const preset = this.getCurrentPreset();

        const bindWithValueText = (id, prop, callback, decimals = 1) => {
            const slider = bindSlider(
                id,
                (val) => {
                    slider?.setAttribute('aria-valuetext', formatSliderValueText(prop, val));
                    callback(val);
                },
                decimals
            );
            return slider;
        };

        const updatePos = (axis) => (val) => {
            this.lightingSystem.updateLightPosition(lightId, axis, val);
            const cfg = preset.lights.find((l) => l.id === lightId);
            if (cfg) cfg.position[axis] = val;
            this.onDiagramUpdate?.();
        };

        bindWithValueText('ctrl-intensity', 'intensity', (val) => {
            this.lightingSystem.updateLightIntensity(lightId, val);
            const cfg = preset.lights.find((l) => l.id === lightId);
            if (cfg) cfg.intensity = val;
            this.onDiagramUpdate?.();
        });
        bindWithValueText('ctrl-x', 'x', updatePos('x'));
        bindWithValueText('ctrl-y', 'y', updatePos('y'));
        bindWithValueText('ctrl-z', 'z', updatePos('z'));

        // Color picker
        document.getElementById('ctrl-color')?.addEventListener('input', (e) => {
            const nextColor = e.target.value;
            this.lightingSystem.updateLightColor(lightId, nextColor);
            const cfg = preset.lights.find((l) => l.id === lightId);
            if (cfg) cfg.color = nextColor;

            const valColor = document.getElementById('val-color');
            if (valColor) valColor.textContent = String(nextColor).toUpperCase();

            document.querySelectorAll('#light-selector .light-select-btn').forEach((btn) => {
                if (btn.dataset.lightId === lightId) {
                    const dot = btn.querySelector('.light-select-dot');
                    if (dot) dot.style.backgroundColor = nextColor;
                }
            });

            document.querySelectorAll('#lights-overview-list .light-item').forEach((item) => {
                if (item.dataset.lightId === lightId) {
                    const dot = item.querySelector('.light-dot');
                    if (dot) {
                        dot.style.backgroundColor = nextColor;
                        dot.style.color = nextColor;
                    }
                }
            });

            this.onDiagramUpdate?.();
        });

        // Spot cone angle (routes through LightingCore so on-demand shadows invalidate)
        bindWithValueText(
            'ctrl-cone',
            'cone',
            (angleDeg) => {
                if (typeof this.lightingSystem.updateLightConeAngle === 'function') {
                    this.lightingSystem.updateLightConeAngle(lightId, angleDeg);
                } else {
                    const light = this.lightingSystem.lightObjects?.get(lightId);
                    if (light?.isSpotLight) {
                        light.angle = (angleDeg * Math.PI) / 180;
                        if (light.userData.config) light.userData.config.coneAngle = angleDeg;
                    }
                    this.lightingSystem.onChange?.();
                }
                const cfg = preset?.lights?.find((l) => l.id === lightId);
                if (cfg) cfg.coneAngle = angleDeg;
                appEvents.emit('requestRender');
            },
            0
        );

        // RectAreaLight dimensions
        bindWithValueText('ctrl-width', 'width', (v) => {
            if (typeof this.lightingSystem.updateLightSize === 'function') {
                this.lightingSystem.updateLightSize(lightId, v, undefined);
            } else {
                const light = this.lightingSystem.lightObjects?.get(lightId);
                if (light?.isRectAreaLight) {
                    light.width = v;
                    if (light.userData.config) light.userData.config.width = v;
                }
                this.lightingSystem.onChange?.();
            }
            const cfg = preset?.lights?.find((l) => l.id === lightId);
            if (cfg) cfg.width = v;
            appEvents.emit('requestRender');
        });
        bindWithValueText('ctrl-height', 'height', (v) => {
            if (typeof this.lightingSystem.updateLightSize === 'function') {
                this.lightingSystem.updateLightSize(lightId, undefined, v);
            } else {
                const light = this.lightingSystem.lightObjects?.get(lightId);
                if (light?.isRectAreaLight) {
                    light.height = v;
                    if (light.userData.config) light.userData.config.height = v;
                }
                this.lightingSystem.onChange?.();
            }
            const cfg = preset?.lights?.find((l) => l.id === lightId);
            if (cfg) cfg.height = v;
            appEvents.emit('requestRender');
        });

        // Reset position button
        document.getElementById('btn-reset-light')?.addEventListener('click', () => {
            this.lightingSystem.resetLightPosition(lightId);
            const cfg = preset.lights.find((l) => l.id === lightId);
            if (cfg) {
                this.renderLightControls(cfg);
                const nextResetBtn = document.getElementById('btn-reset-light');
                if (nextResetBtn && typeof nextResetBtn.focus === 'function') {
                    try {
                        nextResetBtn.focus({ preventScroll: true });
                    } catch {
                        nextResetBtn.focus();
                    }
                }
                this.onDiagramUpdate?.();
            }
        });

        // Duplicate light button (sandbox only)
        document.getElementById('btn-dup-light')?.addEventListener('click', () => {
            const newConfig = this.lightingSystem.duplicateLight(lightId);
            if (newConfig) {
                preset.lights.push(newConfig);
                // Signal that a new light was added
                this._onDupLight?.(newConfig);
            }
        });
    }
}
