import {
    hslToHex,
    oklchToHex,
    hueName,
    getHarmonyHues,
    computeLightRigAngles
} from './utils/color.js';
import { getAppCopy } from './localization.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const CX = 100;
const CY = 100;
const WHEEL_R = 72;
const WHEEL_INNER_R = 54;
const RIG_MAX_R = 38;
const RIG_WORLD_RADIUS = 4;
const DEG = Math.PI / 180;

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
    return ((h % 360) + 360) % 360;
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

/**
 * Pure/backward-compatible diagram renderer.
 * Draws the HSL or OKLCH color wheel ring, harmony polygon/handles,
 * and the top-down key/fill/rim lighting rig overlay.
 */
export function renderDiagram(preset, svg, lang = 'es', options = {}) {
    if (!svg || !preset) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const colorSpace = options.colorSpace === 'oklch' ? 'oklch' : 'hsl';
    const locked = options.locked !== false;
    const copy = getAppCopy(lang);
    const hasHue = typeof preset.baseHue === 'number';
    const lights = Array.isArray(options.lights) ? options.lights : preset.lights || [];

    // Subtle background dial plate
    svg.appendChild(
        el('circle', {
            cx: CX,
            cy: CY,
            r: WHEEL_R + 4,
            fill: 'rgba(255, 255, 255, 0.02)',
            stroke: 'rgba(255, 255, 255, 0.08)',
            'stroke-width': '1'
        })
    );

    // 36-segment HSL or perceptual OKLCH hue ring
    const segments = 36;
    const step = 360 / segments;
    const wheelGroup = el('g', { class: 'diagram-wheel-ring' });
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
    svg.appendChild(wheelGroup);

    // Inner studio rig zone background
    svg.appendChild(
        el('circle', {
            cx: CX,
            cy: CY,
            r: RIG_MAX_R + 4,
            fill: 'rgba(15, 15, 18, 0.86)',
            stroke: 'rgba(255, 255, 255, 0.12)',
            'stroke-width': '1'
        })
    );

    // Rig concentric guide & crosshairs
    svg.appendChild(
        el('circle', {
            cx: CX,
            cy: CY,
            r: RIG_MAX_R * 0.55,
            fill: 'none',
            stroke: 'rgba(255, 255, 255, 0.08)',
            'stroke-dasharray': '2 3',
            'stroke-width': '1'
        })
    );
    svg.appendChild(
        el('line', {
            x1: CX - RIG_MAX_R,
            y1: CY,
            x2: CX + RIG_MAX_R,
            y2: CY,
            stroke: 'rgba(255,255,255,0.08)',
            'stroke-width': '1'
        })
    );
    svg.appendChild(
        el('line', {
            x1: CX,
            y1: CY - RIG_MAX_R,
            x2: CX,
            y2: CY + RIG_MAX_R,
            stroke: 'rgba(255,255,255,0.08)',
            'stroke-width': '1'
        })
    );

    // Subject silhouette at center & camera marker at +Z (bottom)
    svg.appendChild(
        el('circle', {
            cx: CX,
            cy: CY,
            r: '5.5',
            fill: 'rgba(255,255,255,0.16)',
            stroke: 'rgba(255,255,255,0.45)',
            'stroke-width': '1.2'
        })
    );
    svg.appendChild(
        el('polygon', {
            points: `${CX - 4},${CY + RIG_MAX_R + 2} ${CX + 4},${CY + RIG_MAX_R + 2} ${CX},${CY + RIG_MAX_R - 4}`,
            fill: 'rgba(255,255,255,0.5)'
        })
    );
    svg.appendChild(
        el(
            'text',
            {
                x: CX,
                y: CY + RIG_MAX_R + 11,
                'text-anchor': 'middle',
                fill: 'rgba(255,255,255,0.45)',
                'font-size': '6.5',
                'font-weight': '600',
                'letter-spacing': '0.06em'
            },
            copy.diagram?.cameraLabel || 'CAM'
        )
    );

    // Top-down key / fill / rim rig markers
    const rigNodes = computeLightRigAngles(lights);
    const rigGroup = el('g', { class: 'diagram-rig-layer' });
    rigNodes.forEach((node) => {
        const distR = Math.max(10, node.radiusNorm * RIG_MAX_R);
        const p = point(node.angleDeg, distR);
        const shortTag =
            node.type === 'key'
                ? 'K'
                : node.type === 'fill'
                  ? 'F'
                  : node.type === 'rim' || node.type === 'back'
                    ? 'R'
                    : 'L';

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
            style: 'cursor: grab;'
        });
        handle.appendChild(
            el('circle', {
                cx: p.x.toFixed(2),
                cy: p.y.toFixed(2),
                r: '8.5',
                fill: 'transparent'
            })
        );
        handle.appendChild(
            el('circle', {
                cx: p.x.toFixed(2),
                cy: p.y.toFixed(2),
                r: '5.5',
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
                    y: (p.y + 2.2).toFixed(2),
                    'text-anchor': 'middle',
                    fill: '#0f0f12',
                    'font-size': '6',
                    'font-weight': '800',
                    'pointer-events': 'none'
                },
                shortTag
            )
        );
        rigGroup.appendChild(handle);
    });
    svg.appendChild(rigGroup);

    if (!hasHue) return;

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
        svg.appendChild(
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

    hues.forEach((h, idx) => {
        const isPrimary = idx === 0;
        const hex = colorForHue(h, colorSpace, colorSpace === 'oklch' ? chroma : sat, light);
        const p = point(h, handleRadius);
        const lp = point(h, WHEEL_R + 14);

        svg.appendChild(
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
            style: 'cursor: grab;'
        });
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
        svg.appendChild(hueHandle);

        svg.appendChild(
            el(
                'text',
                {
                    x: lp.x.toFixed(2),
                    y: (lp.y + 3).toFixed(2),
                    'text-anchor': 'middle',
                    fill: 'rgba(255,255,255,0.78)',
                    'font-size': '8.2',
                    'font-weight': '600',
                    'pointer-events': 'none'
                },
                hueName(h, lang)
            )
        );
    });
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

        this._bindPointerEvents();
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
            if (typeof this.svg.releasePointerCapture === 'function') {
                try {
                    this.svg.releasePointerCapture(e.pointerId);
                } catch {
                    // Ignore
                }
            }
        };

        this.svg.addEventListener('pointerdown', onPointerDown);
        this.svg.addEventListener('pointermove', onPointerMove);
        this.svg.addEventListener('pointerup', onPointerEnd);
        this.svg.addEventListener('pointercancel', onPointerEnd);
    }

    _applyHueDrag(svgX, svgY, isDirectWheelClick) {
        const rawAngle = coordsToAngleDeg(svgX, svgY);
        const angle = normalizeHue(Math.round(rawAngle));
        const idx = this._dragTarget?.index ?? 0;
        const harmonyType = this.preset.harmonyType || 'complementary';

        if (this.locked) {
            let nextBaseHue = angle;
            if (!isDirectWheelClick && idx > 0) {
                const delta = rawAngle - this._lastAngle;
                const currentBase = this._dragBaseHue ?? (this.preset.baseHue || 0);
                nextBaseHue = normalizeHue(currentBase + delta);
            }
            this._lastAngle = rawAngle;
            this._dragBaseHue = nextBaseHue;
            this.preset.baseHue = normalizeHue(Math.round(nextBaseHue));
            this.customHues = null;
            const hues = getHarmonyHues(this.preset.baseHue, harmonyType);
            this.render();
            this.callbacks.onHueChange?.(this.preset.baseHue, hues);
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
            this.render();
            this.callbacks.onIndividualHueChange?.(idx, angle, currentHues);
        }
    }

    _applyRigDrag(svgX, svgY, lightId) {
        const dx = svgX - CX;
        const dy = svgY - CY;
        const svgDist = Math.hypot(dx, dy);
        const clampedSvgDist = Math.max(6, Math.min(RIG_MAX_R, svgDist));
        const worldDist = (clampedSvgDist / RIG_MAX_R) * RIG_WORLD_RADIUS;

        const angleDeg = coordsToAngleDeg(svgX, svgY);
        const rad = angleDeg * DEG;
        // Inverse of computeLightRigAngles: angle = atan2(x, -z)
        const worldX = Number((Math.sin(rad) * worldDist).toFixed(2));
        const worldZ = Number((-Math.cos(rad) * worldDist).toFixed(2));

        const cfg = (this.preset.lights || []).find((l) => l.id === lightId);
        if (cfg && cfg.position) {
            cfg.position.x = worldX;
            cfg.position.z = worldZ;
        }
        this.render();
        this.callbacks.onRigPositionChange?.(lightId, { x: worldX, z: worldZ });
    }
}
