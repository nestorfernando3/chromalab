/**
 * SandboxManager — handles free-mode sandbox toolbar:
 * adding, removing and listing lights in the sandbox preset.
 */
import { createElement, clearChildren } from '../utils/dom.js';
import { getAppCopy } from '../localization.js';
import { localizeValue } from '../runtime.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function createTrashIcon() {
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

    const paths = [
        ['path', { d: 'M3 6h18' }],
        ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' }],
        ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }],
        ['line', { x1: 10, x2: 10, y1: 11, y2: 17 }],
        ['line', { x1: 14, x2: 14, y1: 11, y2: 17 }]
    ];
    paths.forEach(([tag, attrs]) => {
        const node = document.createElementNS(SVG_NS, tag);
        Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
        svg.appendChild(node);
    });
    return svg;
}

export class SandboxManager {
    /**
     * @param {import('../lighting.js').LightingSystem} lightingSystem
     * @param {Function} getCurrentPreset - returns current preset object
     * @param {Function} getLanguage - returns current UI language
     * @param {Function} onLightsChanged - callback after add/remove
     */
    constructor(lightingSystem, getCurrentPreset, getLanguage, onLightsChanged) {
        this.lightingSystem = lightingSystem;
        this.getCurrentPreset = getCurrentPreset;
        this.getLanguage = getLanguage;
        this.onLightsChanged = onLightsChanged;
        this._buttonsAbortController = null;
    }

    destroy() {
        this._buttonsAbortController?.abort();
        this._buttonsAbortController = null;
    }

    /** Wire up the "Agregar Luz" buttons for sandbox mode */
    setupSandboxButtons() {
        this._buttonsAbortController?.abort();
        this._buttonsAbortController = null;

        const preset = this.getCurrentPreset?.();
        if (!preset?.isSandbox) return;

        const AbortControllerCtor =
            (typeof window !== 'undefined' && window.AbortController) || AbortController;
        this._buttonsAbortController = new AbortControllerCtor();
        const { signal } = this._buttonsAbortController;

        document.querySelectorAll('.sandbox-add-btn').forEach((btn) => {
            btn.addEventListener(
                'click',
                () => {
                    this.addSandboxLight(btn.dataset.type);
                },
                { signal }
            );
        });
    }

    addSandboxLight(lightType) {
        const preset = this.getCurrentPreset?.();
        if (!preset || !Array.isArray(preset.lights)) return;
        const newConfig = this.lightingSystem.addFreeLight(lightType);
        preset.lights.push(newConfig);
        this.onLightsChanged(newConfig);
    }

    removeSandboxLight(lightId) {
        const preset = this.getCurrentPreset?.();
        if (!preset || !Array.isArray(preset.lights)) return;
        const removed = this.lightingSystem.removeLight(lightId);
        if (!removed) return;

        preset.lights = preset.lights.filter((l) => l.id !== lightId);
        this.onLightsChanged(null);
    }

    /**
     * Render the lights list inside the panel.
     * @param {Function} onSelectLight - called with a light config when clicked
     * @param {boolean} isSandbox
     * @param {string|null} [selectedLightId=null] - optional ID of currently selected light
     */
    renderLightsOverview(onSelectLight, isSandbox, selectedLightId = null) {
        const container = document.getElementById('lights-overview-list');
        if (!container) return;

        clearChildren(container);
        const preset = this.getCurrentPreset?.();
        if (!preset || !Array.isArray(preset.lights)) return;
        const copy = getAppCopy(this.getLanguage());

        preset.lights.forEach((light) => {
            const isSelected = Boolean(selectedLightId && light.id === selectedLightId);
            const name = localizeValue(light.name, this.getLanguage());
            const role = localizeValue(light.role, this.getLanguage());

            const dotEl = createElement('span', {
                className: 'light-dot',
                style: { backgroundColor: light.color, color: light.color },
                'aria-hidden': 'true'
            });

            const nameEl = createElement('span', { className: 'light-item-name' }, [name]);
            const roleEl = createElement('span', { className: 'light-item-role' }, [role]);
            const infoEl = createElement('span', { className: 'light-item-info' }, [
                nameEl,
                roleEl
            ]);

            const selectBtn = createElement(
                'button',
                {
                    type: 'button',
                    className: 'light-item-select',
                    'aria-pressed': isSelected ? 'true' : 'false'
                },
                [dotEl, infoEl]
            );
            selectBtn.addEventListener('click', () => {
                onSelectLight(light);
            });

            const children = [selectBtn];

            if (isSandbox) {
                const deleteLabel = name
                    ? `${copy.sandbox.removeVerb} ${name}`
                    : copy.sandbox.removeAria;
                const deleteBtn = createElement(
                    'button',
                    {
                        type: 'button',
                        className: 'light-delete-btn',
                        title: deleteLabel,
                        'aria-label': deleteLabel
                    },
                    [createTrashIcon()]
                );
                deleteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.removeSandboxLight(light.id);
                });
                children.push(deleteBtn);
            }

            const item = createElement(
                'div',
                {
                    className: isSelected ? 'light-item selected' : 'light-item',
                    'data-light-id': light.id
                },
                children
            );

            container.appendChild(item);
        });
    }
}
