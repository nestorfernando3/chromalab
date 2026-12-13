import {
    hslToHex,
    oklchToHex,
    hueName,
    contrastRatio,
    getHarmonyHues,
    computeLightRigAngles
} from './utils/color.js';
import { getAppCopy, getLightTypeLabel } from './localization.js';
import { normalizeLanguage } from './runtime.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const CX = 100;
const CY = 100;
const WHEEL_R = 72;
const WHEEL_INNER_R = 54;
const RIG_MAX_R = 36;
const RIG_WORLD_RADIUS = 4;
const DEG = Math.PI / 180;
const DARK_TAG_INK = '#0f0f12';
const LIGHT_TAG_INK = '#ffffff';

const diagramCache = new WeakMap();

function el(tag, attrs = {}, text = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) {
            node.setAttribute(k, String(v));
        }
    }
    if (text !== null && text !== undefined) {
        node.textContent = text;
    }
    return node;
}

function normalizeHue(h) {
    if (!Number.isFinite(h)) return 0;
    return ((h % 360) + 360) % 360;
}

function resolveLocalizedLabel(label, lang) {
    if (!label) return '';
    if (typeof label === 'string') return label;
    if (typeof label === 'object') {
        const key = normalizeLanguage(lang);
        return label[key] || label.es || label.en || '';
    }
    return String(label);
}

function pickContrastingInk(bgHex) {
    const darkContrast = contrastRatio(bgHex, DARK_TAG_INK);
    const lightContrast = contrastRatio(bgHex, LIGHT_TAG_INK);
    return darkContrast >= lightContrast ? DARK_TAG_INK : LIGHT_TAG_INK;
}

function point(angleDeg, r) {
    const rad = (angleDeg - 90) * DEG;
    return {
        x: CX + Math.cos(rad) * r,
        y: CY + Math.sin(rad) * r
    };
}

function arcSegmentPath(rOuter, rInner, startDeg, endDeg) {
    const p1 = point(startDeg, rOuter);
    const p2 = point(endDeg, rOuter);
    const p3 = point(endDeg, rInner);
    const p4 = point(startDeg, rInner);
    return [
        `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
        `A ${rOuter} ${rOuter} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
        `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
        `A ${rInner} ${rInner} 0 0 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
        'Z'
    ].join(' ');
}

function colorForHue(hue, colorSpace = 'hsl', satOrChroma = null, lightness = null) {
    if (colorSpace === 'oklch') {
        const C =
            typeof satOrChroma === 'number' ? Math.max(0.04, Math.min(0.32, satOrChroma)) : 0.16;
        const L = typeof lightness === 'number' ? Math.max(0.35, Math.min(0.85, lightness)) : 0.68;
        return oklchToHex(L, C, hue);
    }
    const s = typeof satOrChroma === 'number' ? Math.max(0.15, Math.min(1, satOrChroma)) : 0.78;
    const l = typeof lightness === 'number' ? Math.max(0.25, Math.min(0.75, lightness)) : 0.52;
    return hslToHex(hue, s, l);
}

function clientToSvgCoords(svg, clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: CX, y: CY };
    return {
        x: ((clientX - rect.left) / rect.width) * 200,
        y: ((clientY - rect.top) / rect.height) * 200
    };
}

function coordsToAngleDeg(x, y) {
    const dx = x - CX;
    const dy = y - CY;
    const rad = Math.atan2(dy, dx);
    return normalizeHue((rad * 180) / Math.PI + 90);
}

function clearNode(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
}

function isDescendantOf(node, ancestor) {
    let cur = node;
    while (cur) {
        if (cur === ancestor) return true;
        cur = cur.parentNode;
    }
    return false;
}

function captureFocusedHandle(svg) {
    const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    if (!activeEl || !isDescendantOf(activeEl, svg)) return null;

    const rigId = activeEl.getAttribute?.('data-rig-light-id');
    if (rigId !== null && rigId !== undefined && rigId !== '') {
        return { kind: 'rig', id: rigId };
    }

    const hueIdx =
        activeEl.getAttribute?.('data-handle-idx') ?? activeEl.getAttribute?.('data-hue-index');
    if (hueIdx !== null && hueIdx !== undefined && hueIdx !== '') {
        return { kind: 'hue', idx: String(hueIdx) };
    }

    return null;
}

function restoreFocusedHandle(dynamicGroup, focusTarget) {
    if (!focusTarget || !dynamicGroup) return;
    let nextHandle = null;
    if (focusTarget.kind === 'rig') {
        nextHandle = Array.from(dynamicGroup.querySelectorAll('[data-rig-light-id]')).find(
            (el) => el.getAttribute('data-rig-light-id') === focusTarget.id
        );
    } else if (focusTarget.kind === 'hue') {
        nextHandle = Array.from(dynamicGroup.querySelectorAll('[data-hue-index]')).find(
            (el) =>
                el.getAttribute('data-handle-idx') === focusTarget.idx ||
                el.getAttribute('data-hue-index') === focusTarget.idx
        );
    }
    if (nextHandle && typeof nextHandle.focus === 'function') {
        try {
            nextHandle.focus({ preventScroll: true });
        } catch {
            nextHandle.focus();
        }
    }
}

function populateWheelRing(wheelGroup, colorSpace, hasHue) {
    clearNode(wheelGroup);
    const segments = 36;
    const step = 360 / segments;
    for (let i = 0; i < segments; i++) {
        const startDeg = i * step - step * 0.5;
        const endDeg = startDeg + step + 0.35; // slight overlap avoids hairline seams
        const hue = i * step;
        const fill = colorForHue(hue, colorSpace);
        wheelGroup.appendChild(
            el('path', {
                d: arcSegmentPath(WHEEL_R, WHEEL_INNER_R, startDeg, endDeg),
                fill,
                opacity: hasHue ? '0.88' : '0.45'
            })
        );
    }
    wheelGroup.setAttribute('data-color-space', colorSpace);
    wheelGroup.setAttribute('data-has-hue', hasHue ? '1' : '0');
}

function ensureDiagramLayers(svg, copy) {
    const existing = diagramCache.get(svg);
    if (
        existing &&
        existing.titleEl.parentNode === svg &&
        existing.wheelGroup.parentNode === svg &&
        existing.rigBackdropGroup.parentNode === svg &&
        existing.dynamicGroup.parentNode === svg
    ) {
        return existing;
    }

    clearNode(svg);

    const titleEl = el('title', { class: 'diagram-title' }, '');
    svg.appendChild(titleEl);

    // Subtle outer dial plate
    const dialPlate = el('circle', {
        cx: CX,
        cy: CY,
        r: WHEEL_R + 4,
        fill: 'rgba(255, 255, 255, 0.02)',
        stroke: 'rgba(255, 255, 255, 0.08)',
        'stroke-width': '1'
    });
    svg.appendChild(dialPlate);

    // Cached 36-segment static hue ring layer
    const wheelGroup = el('g', { class: 'diagram-wheel-ring' });
    svg.appendChild(wheelGroup);

    // Static inner studio rig backdrop & camera marker
    const rigBackdropGroup = el('g', { class: 'diagram-rig-backdrop' });
    rigBackdropGroup.appendChild(
        el('circle', {
            cx: CX,
            cy: CY,
            r: RIG_MAX_R + 4,
            fill: 'rgba(15, 15, 18, 0.86)',
            stroke: 'rgba(255, 255, 255, 0.12)',
            'stroke-width': '1'
        })
    );
    rigBackdropGroup.appendChild(
        el('circle', {
            cx: CX,
            cy: CY,
            r: (RIG_MAX_R * 0.55).toFixed(2),
            fill: 'none',
            stroke: 'rgba(255, 255, 255, 0.08)',
            'stroke-dasharray': '2 3',
            'stroke-width': '1'
        })
    );
    rigBackdropGroup.appendChild(
        el('line', {
            x1: CX - RIG_MAX_R,
            y1: CY,
            x2: CX + RIG_MAX_R,
            y2: CY,
            stroke: 'rgba(255,255,255,0.08)',
            'stroke-width': '1'
        })
    );
    rigBackdropGroup.appendChild(
        el('line', {
            x1: CX,
            y1: CY - RIG_MAX_R,
            x2: CX,
            y2: CY + RIG_MAX_R,
            stroke: 'rgba(255,255,255,0.08)',
            'stroke-width': '1'
        })
    );
    rigBackdropGroup.appendChild(
        el('circle', {
            cx: CX,
            cy: CY,
            r: '5.5',
            fill: 'rgba(255,255,255,0.16)',
            stroke: 'rgba(255,255,255,0.45)',
            'stroke-width': '1.2'
        })
    );
    rigBackdropGroup.appendChild(
        el('polygon', {
            points: `${CX - 4},${CY + RIG_MAX_R + 2} ${CX + 4},${CY + RIG_MAX_R + 2} ${CX},${CY + RIG_MAX_R - 4}`,
            fill: 'rgba(255,255,255,0.5)'
        })
    );
    const cameraLabelEl = el(
        'text',
        {
            x: CX,
            y: CY + RIG_MAX_R + 12,
            'text-anchor': 'middle',
            fill: 'rgba(255,255,255,0.6)',
            'font-size': '8.5',
            'font-weight': '600',
            'letter-spacing': '0.05em'
        },
        copy.diagram?.cameraLabel || 'CAM'
    );
    rigBackdropGroup.appendChild(cameraLabelEl);
    svg.appendChild(rigBackdropGroup);

    // Dynamic overlay layer (rig markers + harmony polygon, handles, hue names)
    const dynamicGroup = el('g', { class: 'diagram-dynamic-layer' });
    svg.appendChild(dynamicGroup);

    const entry = {
        titleEl,
        wheelGroup,
        rigBackdropGroup,
        cameraLabelEl,
        dynamicGroup,
        colorSpace: null,
        hasHue: null
    };
    diagramCache.set(svg, entry);
    return entry;
}

/**
 * Pure/backward-compatible diagram renderer.
 * Draws the cached HSL or OKLCH color wheel ring, harmony polygon/handles,
 * and the top-down key/fill/rim lighting rig overlay.
 */
export function renderDiagram(preset, svg, lang = 'es', options = {}) {
    if (!svg || !preset) return;

    const colorSpace = options.colorSpace === 'oklch' ? 'oklch' : 'hsl';
    const locked = options.locked !== false;
    const copy = getAppCopy(lang);
    const hasHue = typeof preset.baseHue === 'number';
    const lights = Array.isArray(options.lights) ? options.lights : preset.lights || [];

    const focusTarget = captureFocusedHandle(svg);
    const layers = ensureDiagramLayers(svg, copy);

    // Accessible diagram semantics
    const sectionLabel = copy.sections?.diagram || 'Color Wheel & Rig';
    const rigLabel = copy.diagram?.rigTitle || '';
    const diagramLabel = rigLabel ? `${sectionLabel} — ${rigLabel}` : sectionLabel;
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', diagramLabel);
    layers.titleEl.textContent = diagramLabel;
    layers.cameraLabelEl.textContent = copy.diagram?.cameraLabel || 'CAM';

    // Rebuild 36-segment wheel ring ONLY when colorSpace or hasHue changes
    if (layers.colorSpace !== colorSpace || layers.hasHue !== hasHue) {
        populateWheelRing(layers.wheelGroup, colorSpace, hasHue);
        layers.colorSpace = colorSpace;
        layers.hasHue = hasHue;
    }

    const dynamicGroup = layers.dynamicGroup;
    clearNode(dynamicGroup);

    // Top-down key / fill / rim rig markers
    const rigNodes = computeLightRigAngles(lights);
    const rigGroup = el('g', { class: 'diagram-rig-layer' });
    const isEn = normalizeLanguage(lang) === 'en';
    rigNodes.forEach((node) => {
        const distR = Math.max(11, node.radiusNorm * RIG_MAX_R);
        const p = point(node.angleDeg, distR);
        const shortTag =
            node.type === 'key'
                ? 'K'
                : node.type === 'fill'
                  ? 'F'
                  : node.type === 'rim' || node.type === 'back'
                    ? 'R'
                    : 'L';
        const tagFill = pickContrastingInk(node.color);
        const displayName = resolveLocalizedLabel(node.label, lang) || node.id;
        const typeLabel = getLightTypeLabel(lang, node.type);
        const statusSuffix = node.enabled ? '' : isEn ? ' (Off)' : ' (Apagada)';
        const angleInt = Math.round(normalizeHue(node.angleDeg)) % 360;
        const radiusPct = Math.round(Math.max(0, Math.min(1, node.radiusNorm)) * 100);
        const rigTitleText = `${displayName} (${typeLabel}) · ${angleInt}°${statusSuffix}`;
        const rigAriaLabel = isEn
            ? `${displayName} (${typeLabel}) rig angle`
            : `${displayName} (${typeLabel}) ángulo en el rig`;
        const rigValueText = `${typeLabel} · ${angleInt}°, r=${radiusPct}%${statusSuffix}`;

        rigGroup.appendChild(
            el('line', {
                x1: CX,
                y1: CY,
                x2: p.x.toFixed(2),
                y2: p.y.toFixed(2),
                stroke: node.color,
                'stroke-width': node.enabled ? '1.4' : '0.8',
                'stroke-opacity': node.enabled ? '0.6' : '0.2',
                'stroke-dasharray': node.enabled ? 'none' : '2 2'
            })
        );

        const handle = el('g', {
            class: 'diagram-rig-handle',
            'data-rig-light-id': node.id,
            tabindex: '0',
            role: 'slider',
            'aria-label': rigAriaLabel,
            'aria-valuemin': '0',
            'aria-valuemax': '359',
            'aria-valuenow': String(angleInt),
            'aria-valuetext': rigValueText,
            style: 'cursor: grab;'
        });
        handle.appendChild(el('title', {}, rigTitleText));
        handle.appendChild(
            el('circle', {
                cx: p.x.toFixed(2),
                cy: p.y.toFixed(2),
                r: '10',
                fill: 'transparent'
            })
        );
        handle.appendChild(
            el('circle', {
                cx: p.x.toFixed(2),
                cy: p.y.toFixed(2),
                r: '7',
                fill: node.color,
                stroke: '#ffffff',
                'stroke-width': node.enabled ? '1.3' : '0.7',
                opacity: node.enabled ? '1' : '0.35'
            })
        );
        handle.appendChild(
            el(
                'text',
                {
                    x: p.x.toFixed(2),
                    y: (p.y + 3.0).toFixed(2),
                    'text-anchor': 'middle',
                    fill: tagFill,
                    'font-size': '8.5',
                    'font-weight': '800',
                    'pointer-events': 'none'
                },
                shortTag
            )
        );
        rigGroup.appendChild(handle);
    });
    dynamicGroup.appendChild(rigGroup);

    if (!hasHue) {
        restoreFocusedHandle(dynamicGroup, focusTarget);
        return;
    }

    // Harmony hues & polygon
    const baseHue = preset.baseHue;
    const harmonyType = preset.harmonyType || 'complementary';
    const hues =
        Array.isArray(options.customHues) && options.customHues.length > 0
            ? options.customHues
            : getHarmonyHues(baseHue, harmonyType);
    const handleRadius = (WHEEL_R + WHEEL_INNER_R) * 0.5;

    if (hues.length > 1) {
        const polyPoints = hues
            .map((h) => {
                const p = point(h, handleRadius);
                return `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
            })
            .join(' ');
        dynamicGroup.appendChild(
            el('polygon', {
                points: polyPoints,
                fill: 'rgba(255,255,255,0.04)',
                stroke: 'rgba(255,255,255,0.42)',
                'stroke-width': '1.2',
                'stroke-dasharray': locked ? 'none' : '3 2'
            })
        );
    }

    // Harmony handles
    const sat = options.saturation ?? preset.saturation ?? 0.75;
    const light = options.lightness ?? preset.lightness ?? 0.52;
    const chroma = options.chroma ?? 0.16;
    const spaceTag = colorSpace === 'oklch' ? 'OKLCH' : 'HSL';

    hues.forEach((h, idx) => {
        const isPrimary = idx === 0;
        const hex = colorForHue(h, colorSpace, colorSpace === 'oklch' ? chroma : sat, light);
        const p = point(h, handleRadius);
        const lp = point(h, WHEEL_R + 14);
        const hueInt = Math.round(normalizeHue(h)) % 360;
        const colorLabel = hueName(h, lang, colorSpace);
        const hueRoleLabel = isPrimary
            ? isEn
                ? `Base hue (${spaceTag})`
                : `Matiz base (${spaceTag})`
            : isEn
              ? `Harmony hue ${idx + 1} (${spaceTag})`
              : `Matiz de armonía ${idx + 1} (${spaceTag})`;
        const hueValueText = `${hueInt}° · ${colorLabel}`;

        dynamicGroup.appendChild(
            el('line', {
                x1: CX,
                y1: CY,
                x2: p.x.toFixed(2),
                y2: p.y.toFixed(2),
                stroke: hex,
                'stroke-width': isPrimary ? '1.8' : '1.2',
                'stroke-opacity': '0.45'
            })
        );

        const hueHandle = el('g', {
            class: `diagram-hue-handle ${isPrimary ? 'primary' : 'secondary'}`,
            'data-hue-index': idx,
            'data-handle-idx': idx,
            tabindex: '0',
            role: 'slider',
            'aria-label': hueRoleLabel,
            'aria-valuemin': '0',
            'aria-valuemax': '359',
            'aria-valuenow': String(hueInt),
            'aria-valuetext': hueValueText,
            style: 'cursor: grab;'
        });
        hueHandle.appendChild(el('title', {}, `${hueRoleLabel} · ${hueValueText}`));
        hueHandle.appendChild(
            el('circle', {
                cx: p.x.toFixed(2),
                cy: p.y.toFixed(2),
                r: '13',
                fill: 'transparent'
            })
        );
        hueHandle.appendChild(
            el('circle', {
                cx: p.x.toFixed(2),
                cy: p.y.toFixed(2),
                r: isPrimary ? '10' : '7.5',
                fill: hex,
                stroke: '#ffffff',
                'stroke-width': isPrimary ? '2.2' : '1.6'
            })
        );
        if (isPrimary) {
            hueHandle.appendChild(
                el('circle', {
                    cx: p.x.toFixed(2),
                    cy: p.y.toFixed(2),
                    r: '3',
                    fill: '#ffffff',
                    'pointer-events': 'none'
                })
            );
        }
        dynamicGroup.appendChild(hueHandle);

        dynamicGroup.appendChild(
            el(
                'text',
                {
                    x: lp.x.toFixed(2),
                    y: (lp.y + 3).toFixed(2),
                    'text-anchor': 'middle',
                    fill: 'rgba(255,255,255,0.82)',
                    'font-size': '9',
                    'font-weight': '600',
                    'pointer-events': 'none'
                },
                colorLabel
            )
        );
    });

    restoreFocusedHandle(dynamicGroup, focusTarget);
}

/**
 * Interactive color wheel & top-down light rig controller.
 * Supports pointer-captured dragging for HSL/OKLCH harmony handles,
 * angle locking/unlocking, and bidirectional rig positioning.
 */
export class ColorWheelInstrument {
    constructor(svg, callbacks = {}) {
        this.svg = svg;
        this.callbacks = callbacks;
        this.preset = null;
        this.lang = 'es';
        this.colorSpace = 'hsl';
        this.locked = true;
        this.customHues = null;
        this.saturation = 0.75;
        this.chroma = 0.16;
        this.lightness = 0.52;
        this._dragTarget = null;
        this._lastAngle = 0;
        this._dragBaseHue = null;
        this._inDragCallback = false;
        this._abortController = new AbortController();

        this._bindPointerEvents();
        this._bindKeyboardEvents();
    }

    destroy() {
        this._abortController?.abort();
        this._dragTarget = null;
        this._dragBaseHue = null;
    }

    setState({ preset, lang, colorSpace, locked, customHues, saturation, chroma, lightness } = {}) {
        if (preset !== undefined) this.preset = preset;
        if (lang !== undefined) this.lang = lang;
        if (colorSpace !== undefined) this.colorSpace = colorSpace;
        if (locked !== undefined) this.locked = locked;
        if (customHues !== undefined) this.customHues = customHues;
        if (saturation !== undefined) this.saturation = saturation;
        if (chroma !== undefined) this.chroma = chroma;
        if (lightness !== undefined) this.lightness = lightness;

        if (this._inDragCallback) {
            return;
        }
        this.render();
    }

    render() {
        if (!this.svg || !this.preset) return;
        renderDiagram(this.preset, this.svg, this.lang, {
            colorSpace: this.colorSpace,
            locked: this.locked,
            customHues: this.customHues,
            saturation: this.saturation,
            chroma: this.chroma,
            lightness: this.lightness,
            lights: this.preset.lights
        });
    }

    _invokeDragCallback(fn) {
        this._inDragCallback = true;
        try {
            fn();
        } finally {
            this._inDragCallback = false;
        }
    }

    _bindPointerEvents() {
        if (!this.svg) return;

        const onPointerDown = (e) => {
            if (!this.preset) return;
            const rigHandle = e.target.closest?.('[data-rig-light-id]');
            const hueHandle = e.target.closest?.('[data-hue-index]');
            const coords = clientToSvgCoords(this.svg, e.clientX, e.clientY);

            if (rigHandle) {
                const lightId = rigHandle.getAttribute('data-rig-light-id');
                this._dragTarget = { kind: 'rig', lightId };
            } else if (hueHandle) {
                const index = parseInt(hueHandle.getAttribute('data-hue-index'), 10);
                this._dragTarget = { kind: 'hue', index: Number.isNaN(index) ? 0 : index };
                this._lastAngle = coordsToAngleDeg(coords.x, coords.y);
                this._dragBaseHue = this.preset.baseHue || 0;
            } else {
                const dist = Math.hypot(coords.x - CX, coords.y - CY);
                if (dist >= WHEEL_INNER_R - 4 && dist <= WHEEL_R + 8) {
                    this._dragTarget = { kind: 'hue', index: 0 };
                    this._lastAngle = coordsToAngleDeg(coords.x, coords.y);
                    this._dragBaseHue = this.preset.baseHue || 0;
                    this._applyHueDrag(coords.x, coords.y, true);
                } else {
                    return;
                }
            }

            e.preventDefault();
            if (typeof this.svg.setPointerCapture === 'function') {
                try {
                    this.svg.setPointerCapture(e.pointerId);
                } catch {
                    // Ignore in synthetic test environments
                }
            }
        };

        const onPointerMove = (e) => {
            if (!this._dragTarget || !this.preset) return;
            e.preventDefault();
            const coords = clientToSvgCoords(this.svg, e.clientX, e.clientY);
            if (this._dragTarget.kind === 'hue') {
                this._applyHueDrag(coords.x, coords.y, false);
            } else if (this._dragTarget.kind === 'rig') {
                this._applyRigDrag(coords.x, coords.y, this._dragTarget.lightId);
            }
        };

        const onPointerEnd = (e) => {
            if (!this._dragTarget) return;
            this._dragTarget = null;
            this._dragBaseHue = null;
            if (
                typeof this.svg.releasePointerCapture === 'function' &&
                e?.pointerId !== undefined
            ) {
                try {
                    if (
                        typeof this.svg.hasPointerCapture !== 'function' ||
                        this.svg.hasPointerCapture(e.pointerId)
                    ) {
                        this.svg.releasePointerCapture(e.pointerId);
                    }
                } catch {
                    // Ignore
                }
            }
        };

        const { signal } = this._abortController;
        this.svg.addEventListener('pointerdown', onPointerDown, { signal });
        this.svg.addEventListener('pointermove', onPointerMove, { signal });
        this.svg.addEventListener('pointerup', onPointerEnd, { signal });
        this.svg.addEventListener('pointercancel', onPointerEnd, { signal });
        this.svg.addEventListener('lostpointercapture', onPointerEnd, { signal });
    }

    _bindKeyboardEvents() {
        if (!this.svg) return;

        const onKeyDown = (e) => {
            if (!this.preset) return;
            const target = e.target;
            const hueHandle =
                target?.closest?.('.diagram-hue-handle') ||
                target?.closest?.('[data-hue-index]') ||
                target?.closest?.('[data-handle-idx]');
            const rigHandle = !hueHandle
                ? target?.closest?.('.diagram-rig-handle') ||
                  target?.closest?.('[data-rig-light-id]')
                : null;

            if (!hueHandle && !rigHandle) return;

            if (hueHandle) {
                const rawIdx =
                    hueHandle.getAttribute('data-handle-idx') ??
                    hueHandle.getAttribute('data-hue-index');
                const parsedIdx = parseInt(rawIdx, 10);
                const idx = Number.isNaN(parsedIdx) ? 0 : parsedIdx;
                const harmonyType = this.preset.harmonyType || 'complementary';
                const currentHues =
                    !this.locked && Array.isArray(this.customHues) && this.customHues.length > 0
                        ? [...this.customHues]
                        : getHarmonyHues(this.preset.baseHue || 0, harmonyType);
                const currentAngle = normalizeHue(currentHues[idx] ?? this.preset.baseHue ?? 0);
                const step = e.shiftKey ? 15 : 5;

                let nextAngle = null;
                if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                    nextAngle = normalizeHue(currentAngle - step);
                } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                    nextAngle = normalizeHue(currentAngle + step);
                } else if (e.key === 'Home') {
                    nextAngle = 0;
                } else if (e.key === 'End') {
                    nextAngle = 355;
                }

                if (nextAngle === null) return;
                e.preventDefault();
                e.stopPropagation?.();
                this._applyHueAngle(idx, nextAngle);
                return;
            }

            if (rigHandle) {
                const lightId = rigHandle.getAttribute('data-rig-light-id');
                const cfg = (this.preset.lights || []).find((l) => l.id === lightId);
                if (!cfg || !cfg.position) return;

                const [rigNode] = computeLightRigAngles([cfg]);
                let angleDeg = normalizeHue(rigNode?.angleDeg ?? 0);
                const minRadiusNorm = 6 / RIG_MAX_R;
                const rawDist = Math.hypot(cfg.position.x || 0, cfg.position.z || 0);
                let radiusNorm = Math.max(minRadiusNorm, Math.min(1, rawDist / RIG_WORLD_RADIUS));

                const angleStep = e.shiftKey ? 15 : 5;
                const radiusStep = e.shiftKey ? 0.15 : 0.08;
                let handled = false;

                if ((e.altKey && e.key === 'ArrowUp') || e.key === 'PageUp') {
                    radiusNorm = Math.min(1, radiusNorm + radiusStep);
                    handled = true;
                } else if ((e.altKey && e.key === 'ArrowDown') || e.key === 'PageDown') {
                    radiusNorm = Math.max(minRadiusNorm, radiusNorm - radiusStep);
                    handled = true;
                } else if (!e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowDown')) {
                    angleDeg = normalizeHue(angleDeg - angleStep);
                    handled = true;
                } else if (!e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowUp')) {
                    angleDeg = normalizeHue(angleDeg + angleStep);
                    handled = true;
                } else if (e.key === 'Home') {
                    angleDeg = 0;
                    handled = true;
                } else if (e.key === 'End') {
                    angleDeg = 355;
                    handled = true;
                }

                if (!handled) return;
                e.preventDefault();
                e.stopPropagation?.();
                this._applyRigPolar(lightId, angleDeg, radiusNorm);
            }
        };

        this.svg.addEventListener('keydown', onKeyDown, { signal: this._abortController.signal });
    }

    _applyHueAngle(idx, rawAngle) {
        const angle = normalizeHue(Math.round(rawAngle));
        const harmonyType = this.preset.harmonyType || 'complementary';

        if (this.locked) {
            const offsets = getHarmonyHues(0, harmonyType);
            const handleOffset = offsets[idx] ?? 0;
            const nextBaseHue = normalizeHue(rawAngle - handleOffset);
            this._lastAngle = rawAngle;
            this._dragBaseHue = nextBaseHue;
            this.preset.baseHue = normalizeHue(Math.round(nextBaseHue));
            this.customHues = null;
            const hues = getHarmonyHues(this.preset.baseHue, harmonyType);
            this._invokeDragCallback(() => {
                this.callbacks.onHueChange?.(this.preset.baseHue, hues);
            });
            this.render();
        } else {
            const currentHues =
                Array.isArray(this.customHues) && this.customHues.length > 0
                    ? [...this.customHues]
                    : getHarmonyHues(this.preset.baseHue || 0, harmonyType);
            currentHues[idx] = angle;
            if (idx === 0) {
                this.preset.baseHue = angle;
            }
            this.customHues = currentHues;
            this._invokeDragCallback(() => {
                this.callbacks.onIndividualHueChange?.(idx, angle, currentHues);
            });
            this.render();
        }
    }

    _applyHueDrag(svgX, svgY) {
        const rawAngle = coordsToAngleDeg(svgX, svgY);
        const idx = this._dragTarget?.index ?? 0;
        this._applyHueAngle(idx, rawAngle);
    }

    _applyRigPolar(lightId, angleDeg, radiusNorm) {
        const minRadiusNorm = 6 / RIG_MAX_R;
        const clampedNorm = Math.max(minRadiusNorm, Math.min(1, radiusNorm));
        const worldDist = clampedNorm * RIG_WORLD_RADIUS;
        const rad = normalizeHue(angleDeg) * DEG;
        // Inverse of computeLightRigAngles: angle = atan2(x, -z)
        const worldX = Number((Math.sin(rad) * worldDist).toFixed(2));
        const worldZ = Number((-Math.cos(rad) * worldDist).toFixed(2));

        const cfg = (this.preset.lights || []).find((l) => l.id === lightId);
        if (cfg && cfg.position) {
            cfg.position.x = worldX;
            cfg.position.z = worldZ;
        }
        this._invokeDragCallback(() => {
            this.callbacks.onRigPositionChange?.(lightId, { x: worldX, z: worldZ });
        });
        this.render();
    }

    _applyRigDrag(svgX, svgY, lightId) {
        const dx = svgX - CX;
        const dy = svgY - CY;
        const svgDist = Math.hypot(dx, dy);
        const clampedSvgDist = Math.max(6, Math.min(RIG_MAX_R, svgDist));
        const radiusNorm = clampedSvgDist / RIG_MAX_R;
        const angleDeg = coordsToAngleDeg(svgX, svgY);
        this._applyRigPolar(lightId, angleDeg, radiusNorm);
    }
}
