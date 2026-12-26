import {
    hslToHex,
    oklchToHex,
    hueName,
    contrastRatio,
    getHarmonyHues,
    computeLightRigAngles,
    normalizeHue
} from './utils/color.js';
import { getAppCopy, getLightTypeLabel } from './localization.js';
import { normalizeLanguage, localizeValue } from './runtime.js';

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
const BRASS_SELECTION_STROKE = '#e5b978';

const diagramCache = new WeakMap();

function computeHueLabelLayout(angleDeg, label) {
    const lp = point(angleDeg, WHEEL_R + 14);
    const edgePad = 4;
    const estWidth = Math.max(20, String(label || '').length * 6.0);
    const halfW = estWidth * 0.5;
    let x = lp.x;
    let anchor = 'middle';

    if (lp.x + halfW > 200 - edgePad) {
        anchor = 'end';
        x = Math.min(200 - edgePad, lp.x + 10);
        x = Math.max(edgePad + estWidth, x);
    } else if (lp.x - halfW < edgePad) {
        anchor = 'start';
        x = Math.max(edgePad, lp.x - 10);
        x = Math.min(200 - edgePad - estWidth, x);
    }

    const y = Math.max(12, Math.min(194, lp.y + 3));
    return { x, y, anchor };
}

function getKeyboardHintCopy(isEn) {
    return isEn
        ? {
              hue: 'Use arrow keys to rotate 5 degrees, Shift with arrows for 15 degrees, Home and End for extremes.',
              rig: 'Use arrow keys to rotate 5 degrees, Shift with arrows for 15 degrees, Page Up or Page Down (or Alt with arrows) to adjust distance.'
          }
        : {
              hue: 'Usa flechas para girar 5 grados, Shift con flechas para 15 grados, Inicio y Fin para extremos.',
              rig: 'Usa flechas para girar 5 grados, Shift con flechas para 15 grados, Re Pág o Av Pág (o Alt con flechas) para cambiar la distancia.'
          };
}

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

function clientToSvgCoords(svg, clientX, clientY, cachedRect = null) {
    const rect =
        cachedRect && cachedRect.width && cachedRect.height
            ? cachedRect
            : svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: CX, y: CY };
    return {
        x: ((clientX - rect.left) / rect.width) * 200,
        y: ((clientY - rect.top) / rect.height) * 200
    };
}

function getPrimaryHueIndex(harmonyType) {
    const offsets = getHarmonyHues(0, harmonyType);
    const idx = offsets.indexOf(0);
    return idx >= 0 ? idx : 0;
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
        existing.hueHintEl.parentNode === svg &&
        existing.rigHintEl.parentNode === svg &&
        existing.wheelGroup.parentNode === svg &&
        existing.rigBackdropGroup.parentNode === svg &&
        existing.dynamicGroup.parentNode === svg &&
        existing.rigGroup.parentNode === existing.dynamicGroup &&
        existing.harmonyGroup.parentNode === existing.dynamicGroup
    ) {
        return existing;
    }

    clearNode(svg);

    const baseId = svg.getAttribute?.('id') || 'lighting-diagram';
    const hueHintId = `${baseId}-hue-kbd-hint`;
    const rigHintId = `${baseId}-rig-kbd-hint`;

    const titleEl = el('title', { class: 'diagram-title' }, '');
    svg.appendChild(titleEl);

    const hueHintEl = el('desc', { id: hueHintId, class: 'diagram-kbd-hint' }, '');
    svg.appendChild(hueHintEl);

    const rigHintEl = el('desc', { id: rigHintId, class: 'diagram-kbd-hint' }, '');
    svg.appendChild(rigHintEl);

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

    // Dynamic overlay layer (persistent rig + harmony sub-layers for in-place updates)
    const dynamicGroup = el('g', { class: 'diagram-dynamic-layer' });
    const rigGroup = el('g', { class: 'diagram-rig-layer' });
    const harmonyGroup = el('g', { class: 'diagram-harmony-layer' });
    dynamicGroup.appendChild(rigGroup);
    dynamicGroup.appendChild(harmonyGroup);
    svg.appendChild(dynamicGroup);

    const entry = {
        titleEl,
        hueHintEl,
        rigHintEl,
        hueHintId,
        rigHintId,
        wheelGroup,
        rigBackdropGroup,
        cameraLabelEl,
        dynamicGroup,
        rigGroup,
        harmonyGroup,
        rigIds: [],
        rigItems: [],
        polygonEl: null,
        hueItems: [],
        primaryHueIdx: 0,
        colorSpace: null,
        hasHue: null
    };
    diagramCache.set(svg, entry);
    return entry;
}

function createRigItem(rigGroup) {
    const line = el('line', { x1: CX, y1: CY });
    rigGroup.appendChild(line);

    const handle = el('g', {
        class: 'diagram-rig-handle',
        tabindex: '0',
        role: 'slider',
        'aria-valuemin': '0',
        'aria-valuemax': '359'
    });
    const title = el('title', {}, '');
    const hitCircle = el('circle', { r: '13', fill: 'transparent' });
    const dotCircle = el('circle', { r: '7', stroke: '#ffffff' });
    const labelText = el(
        'text',
        {
            'text-anchor': 'middle',
            'font-size': '8.5',
            'font-weight': '800',
            'pointer-events': 'none'
        },
        ''
    );

    handle.appendChild(title);
    handle.appendChild(hitCircle);
    handle.appendChild(dotCircle);
    handle.appendChild(labelText);
    rigGroup.appendChild(handle);

    return { line, handle, title, hitCircle, dotCircle, labelText, selectionRing: null };
}

function updateRigItem(item, node, { lang, isEn, selectedLightId, rigHintId, cursor }) {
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
    const displayName = localizeValue(node.label, lang) || node.id;
    const typeLabel = getLightTypeLabel(lang, node.type);
    const statusSuffix = node.enabled ? '' : isEn ? ' (Off)' : ' (Apagada)';
    const angleInt = Math.round(normalizeHue(node.angleDeg)) % 360;
    const radiusPct = Math.round(Math.max(0, Math.min(1, node.radiusNorm)) * 100);
    const distWord = isEn ? 'distance' : 'distancia';
    const rigTitleText = `${displayName} (${typeLabel}) · ${angleInt}°${statusSuffix}`;
    const rigAriaLabel = isEn
        ? `${displayName} (${typeLabel}) rig angle`
        : `${displayName} (${typeLabel}) ángulo en el rig`;
    const rigValueText = `${typeLabel} · ${angleInt}°, ${distWord} ${radiusPct}%${statusSuffix}`;
    const isSelected = Boolean(selectedLightId && node.id === selectedLightId);

    const px = p.x.toFixed(2);
    const py = p.y.toFixed(2);

    item.line.setAttribute('x2', px);
    item.line.setAttribute('y2', py);
    item.line.setAttribute('stroke', node.color);
    item.line.setAttribute('stroke-width', node.enabled ? '1.4' : '0.8');
    item.line.setAttribute('stroke-opacity', node.enabled ? '0.6' : '0.2');
    item.line.setAttribute('stroke-dasharray', node.enabled ? 'none' : '2 2');

    item.handle.setAttribute(
        'class',
        isSelected ? 'diagram-rig-handle is-selected' : 'diagram-rig-handle'
    );
    item.handle.setAttribute('data-rig-light-id', node.id);
    item.handle.setAttribute('data-selected', isSelected ? 'true' : 'false');
    item.handle.setAttribute('aria-label', rigAriaLabel);
    item.handle.setAttribute('aria-valuenow', String(angleInt));
    item.handle.setAttribute('aria-valuetext', rigValueText);
    item.handle.setAttribute('aria-describedby', rigHintId);
    if (item.handle.style) {
        item.handle.style.cursor = cursor;
    }

    item.title.textContent = rigTitleText;

    item.hitCircle.setAttribute('cx', px);
    item.hitCircle.setAttribute('cy', py);
    item.hitCircle.setAttribute('r', '13');

    item.dotCircle.setAttribute('cx', px);
    item.dotCircle.setAttribute('cy', py);
    item.dotCircle.setAttribute('fill', node.color);
    item.dotCircle.setAttribute('stroke-width', node.enabled ? '1.3' : '0.7');
    item.dotCircle.setAttribute('opacity', node.enabled ? '1' : '0.35');

    item.labelText.setAttribute('x', px);
    item.labelText.setAttribute('y', (p.y + 3.0).toFixed(2));
    item.labelText.setAttribute('fill', tagFill);
    item.labelText.textContent = shortTag;

    if (isSelected) {
        if (!item.selectionRing) {
            item.selectionRing = el('circle', {
                class: 'rig-selection-ring',
                r: '10.2',
                fill: 'none',
                stroke: BRASS_SELECTION_STROKE,
                'stroke-width': '1.8',
                'pointer-events': 'none'
            });
            item.handle.appendChild(item.selectionRing);
        }
        item.selectionRing.setAttribute('cx', px);
        item.selectionRing.setAttribute('cy', py);
    } else if (item.selectionRing) {
        if (item.selectionRing.parentNode === item.handle) {
            item.handle.removeChild(item.selectionRing);
        }
        item.selectionRing = null;
    }
}

function createHueItem(harmonyGroup, idx, isPrimary = idx === 0) {
    const line = el('line', {
        x1: CX,
        y1: CY,
        'stroke-width': isPrimary ? '1.8' : '1.2',
        'stroke-opacity': '0.45'
    });
    harmonyGroup.appendChild(line);

    const handle = el('g', {
        class: `diagram-hue-handle ${isPrimary ? 'primary' : 'secondary'}`,
        'data-hue-index': idx,
        'data-handle-idx': idx,
        tabindex: '0',
        role: 'slider',
        'aria-valuemin': '0',
        'aria-valuemax': '359'
    });
    const title = el('title', {}, '');
    const hitCircle = el('circle', { r: '13', fill: 'transparent' });
    const dotCircle = el('circle', {
        r: isPrimary ? '10' : '7.5',
        stroke: '#ffffff',
        'stroke-width': isPrimary ? '2.2' : '1.6'
    });
    handle.appendChild(title);
    handle.appendChild(hitCircle);
    handle.appendChild(dotCircle);

    let centerDot = null;
    if (isPrimary) {
        centerDot = el('circle', {
            r: '3',
            fill: '#ffffff',
            'pointer-events': 'none'
        });
        handle.appendChild(centerDot);
    }
    harmonyGroup.appendChild(handle);

    const labelText = el(
        'text',
        {
            class: 'diagram-hue-label',
            fill: 'rgba(255,255,255,0.88)',
            stroke: 'rgba(15, 15, 18, 0.85)',
            'stroke-width': '2.5',
            'stroke-linejoin': 'round',
            'paint-order': 'stroke',
            'font-size': '9',
            'font-weight': '600',
            'pointer-events': 'none'
        },
        ''
    );
    harmonyGroup.appendChild(labelText);

    return { line, handle, title, hitCircle, dotCircle, centerDot, labelText };
}

function updateHueItem(
    item,
    h,
    idx,
    {
        lang,
        isEn,
        colorSpace,
        spaceTag,
        sat,
        light,
        chroma,
        handleRadius,
        hueHintId,
        cursor,
        isPrimary
    }
) {
    const hex = colorForHue(h, colorSpace, colorSpace === 'oklch' ? chroma : sat, light);
    const p = point(h, handleRadius);
    const hueInt = Math.round(normalizeHue(h)) % 360;
    const colorLabel = hueName(h, lang, colorSpace);
    const labelLayout = computeHueLabelLayout(h, colorLabel);
    const hueRoleLabel = isPrimary
        ? isEn
            ? `Base hue (${spaceTag})`
            : `Matiz base (${spaceTag})`
        : isEn
          ? `Harmony hue ${idx + 1} (${spaceTag})`
          : `Matiz de armonía ${idx + 1} (${spaceTag})`;
    const hueValueText = `${hueInt}° · ${colorLabel}`;

    const px = p.x.toFixed(2);
    const py = p.y.toFixed(2);

    item.line.setAttribute('x2', px);
    item.line.setAttribute('y2', py);
    item.line.setAttribute('stroke', hex);

    item.handle.setAttribute('aria-label', hueRoleLabel);
    item.handle.setAttribute('aria-valuenow', String(hueInt));
    item.handle.setAttribute('aria-valuetext', hueValueText);
    item.handle.setAttribute('aria-describedby', hueHintId);
    if (item.handle.style) {
        item.handle.style.cursor = cursor;
    }

    item.title.textContent = `${hueRoleLabel} · ${hueValueText}`;

    item.hitCircle.setAttribute('cx', px);
    item.hitCircle.setAttribute('cy', py);

    item.dotCircle.setAttribute('cx', px);
    item.dotCircle.setAttribute('cy', py);
    item.dotCircle.setAttribute('fill', hex);

    if (item.centerDot) {
        item.centerDot.setAttribute('cx', px);
        item.centerDot.setAttribute('cy', py);
    }

    item.labelText.setAttribute('x', labelLayout.x.toFixed(2));
    item.labelText.setAttribute('y', labelLayout.y.toFixed(2));
    item.labelText.setAttribute('text-anchor', labelLayout.anchor);
    item.labelText.textContent = colorLabel;
}

/**
 * Pure/backward-compatible diagram renderer.
 * Draws the cached HSL or OKLCH color wheel ring, harmony polygon/handles,
 * and the top-down key/fill/rim lighting rig overlay.
 * Updates existing handle nodes in place when structure is unchanged so
 * keyboard stepping preserves DOM identity and avoids verbose SR re-announcements.
 */
export function renderDiagram(preset, svg, lang = 'es', options = {}) {
    if (!svg || !preset) return;

    const colorSpace = options.colorSpace === 'oklch' ? 'oklch' : 'hsl';
    const locked = options.locked !== false;
    const selectedLightId = options.selectedLightId ?? null;
    const isDragging = Boolean(options.isDragging || svg.classList?.contains('is-dragging'));
    const cursor = isDragging ? 'grabbing' : 'grab';
    const copy = getAppCopy(lang);
    const isEn = normalizeLanguage(lang) === 'en';
    const hasHue = typeof preset.baseHue === 'number';
    const lights = Array.isArray(options.lights) ? options.lights : preset.lights || [];

    const focusTarget = captureFocusedHandle(svg);
    const layers = ensureDiagramLayers(svg, copy);

    // Accessible diagram semantics & localized keyboard hints
    const sectionLabel = copy.sections?.diagram || 'Color Wheel & Rig';
    const rigLabel = copy.diagram?.rigTitle || '';
    const diagramLabel = rigLabel ? `${sectionLabel} — ${rigLabel}` : sectionLabel;
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', diagramLabel);
    layers.titleEl.textContent = diagramLabel;
    layers.cameraLabelEl.textContent = copy.diagram?.cameraLabel || 'CAM';

    const hints = getKeyboardHintCopy(isEn);
    layers.hueHintEl.textContent = hints.hue;
    layers.rigHintEl.textContent = hints.rig;

    // Rebuild 36-segment wheel ring ONLY when colorSpace or hasHue changes
    if (layers.colorSpace !== colorSpace || layers.hasHue !== hasHue) {
        populateWheelRing(layers.wheelGroup, colorSpace, hasHue);
        layers.colorSpace = colorSpace;
        layers.hasHue = hasHue;
    }

    // Top-down key / fill / rim rig markers (reconcile in place when light IDs match)
    const rigNodes = computeLightRigAngles(lights);
    const nextRigIds = rigNodes.map((n) => n.id);
    const rigStructureMatches =
        nextRigIds.length === layers.rigIds.length &&
        nextRigIds.every((id, i) => id === layers.rigIds[i]);

    if (!rigStructureMatches) {
        clearNode(layers.rigGroup);
        layers.rigItems = rigNodes.map(() => createRigItem(layers.rigGroup));
        layers.rigIds = nextRigIds;
    }

    rigNodes.forEach((node, idx) => {
        updateRigItem(layers.rigItems[idx], node, {
            lang,
            isEn,
            selectedLightId,
            rigHintId: layers.rigHintId,
            cursor
        });
    });

    if (!hasHue) {
        if (layers.harmonyGroup.firstChild) {
            clearNode(layers.harmonyGroup);
        }
        layers.polygonEl = null;
        layers.hueItems = [];
        if (focusTarget && !isDescendantOf(document.activeElement, svg)) {
            restoreFocusedHandle(layers.dynamicGroup, focusTarget);
        }
        return;
    }

    // Harmony hues & polygon (reconcile in place when handle count and primary index match)
    const baseHue = preset.baseHue;
    const harmonyType = preset.harmonyType || 'complementary';
    const primaryHueIdx = getPrimaryHueIndex(harmonyType);
    const hues =
        Array.isArray(options.customHues) && options.customHues.length > 0
            ? options.customHues
            : getHarmonyHues(baseHue, harmonyType);
    const handleRadius = (WHEEL_R + WHEEL_INNER_R) * 0.5;
    const needsPolygon = hues.length > 1;
    const hueStructureMatches =
        layers.hueItems.length === hues.length &&
        Boolean(layers.polygonEl) === needsPolygon &&
        layers.primaryHueIdx === primaryHueIdx;

    if (!hueStructureMatches) {
        clearNode(layers.harmonyGroup);
        layers.polygonEl = needsPolygon
            ? el('polygon', {
                  fill: 'rgba(255,255,255,0.04)',
                  stroke: 'rgba(255,255,255,0.42)',
                  'stroke-width': '1.2'
              })
            : null;
        if (layers.polygonEl) {
            layers.harmonyGroup.appendChild(layers.polygonEl);
        }
        layers.hueItems = hues.map((_, idx) =>
            createHueItem(layers.harmonyGroup, idx, idx === primaryHueIdx)
        );
        layers.primaryHueIdx = primaryHueIdx;
    }

    if (layers.polygonEl) {
        const polyPoints = hues
            .map((h) => {
                const p = point(h, handleRadius);
                return `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
            })
            .join(' ');
        layers.polygonEl.setAttribute('points', polyPoints);
        layers.polygonEl.setAttribute('stroke-dasharray', locked ? 'none' : '3 2');
    }

    const sat = options.saturation ?? preset.saturation ?? 0.75;
    const light = options.lightness ?? preset.lightness ?? 0.52;
    const chroma = options.chroma ?? 0.16;
    const spaceTag = colorSpace === 'oklch' ? 'OKLCH' : 'HSL';

    hues.forEach((h, idx) => {
        updateHueItem(layers.hueItems[idx], h, idx, {
            lang,
            isEn,
            colorSpace,
            spaceTag,
            sat,
            light,
            chroma,
            handleRadius,
            hueHintId: layers.hueHintId,
            cursor,
            isPrimary: idx === primaryHueIdx
        });
    });

    if (focusTarget && !isDescendantOf(document.activeElement, svg)) {
        restoreFocusedHandle(layers.dynamicGroup, focusTarget);
    }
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
        this.selectedLightId = null;
        this._dragTarget = null;
        this._activePointerId = null;
        this._cachedRect = null;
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
        this._activePointerId = null;
        this._cachedRect = null;
        this._dragBaseHue = null;
        this._setDraggingState(false);
    }

    setState({
        preset,
        lang,
        colorSpace,
        locked,
        customHues,
        saturation,
        chroma,
        lightness,
        selectedLightId
    } = {}) {
        if (preset !== undefined) this.preset = preset;
        if (lang !== undefined) this.lang = lang;
        if (colorSpace !== undefined) this.colorSpace = colorSpace;
        if (locked !== undefined) this.locked = locked;
        if (customHues !== undefined) this.customHues = customHues;
        if (saturation !== undefined) this.saturation = saturation;
        if (chroma !== undefined) this.chroma = chroma;
        if (lightness !== undefined) this.lightness = lightness;
        if (selectedLightId !== undefined) this.selectedLightId = selectedLightId;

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
            lights: this.preset.lights,
            selectedLightId: this.selectedLightId,
            isDragging: Boolean(this._dragTarget)
        });
    }

    _setDraggingState(active) {
        if (!this.svg) return;
        const dragging = Boolean(active);
        this.svg.classList?.toggle('is-dragging', dragging);
        if (this.svg.style) {
            this.svg.style.cursor = dragging ? 'grabbing' : '';
        }
        const cursor = dragging ? 'grabbing' : 'grab';
        this.svg.querySelectorAll?.('.diagram-rig-handle').forEach((node) => {
            if (node.style) node.style.cursor = cursor;
        });
        this.svg.querySelectorAll?.('.diagram-hue-handle').forEach((node) => {
            if (node.style) node.style.cursor = cursor;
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
            if (!this.preset || this._dragTarget) return;
            if (e.isPrimary === false) return;
            if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) return;

            const rect = this.svg.getBoundingClientRect();
            const rigHandle = e.target.closest?.('[data-rig-light-id]');
            const hueHandle = e.target.closest?.('[data-hue-index]');
            const coords = clientToSvgCoords(this.svg, e.clientX, e.clientY, rect);

            if (rigHandle) {
                const lightId = rigHandle.getAttribute('data-rig-light-id');
                this._dragTarget = { kind: 'rig', lightId };
            } else if (hueHandle) {
                const index = parseInt(hueHandle.getAttribute('data-hue-index'), 10);
                this._dragTarget = { kind: 'hue', index: Number.isNaN(index) ? 0 : index };
                this._lastAngle = coordsToAngleDeg(coords.x, coords.y);
                this._dragBaseHue = this.preset.baseHue || 0;
            } else if (typeof this.preset.baseHue === 'number') {
                const dist = Math.hypot(coords.x - CX, coords.y - CY);
                if (dist >= WHEEL_INNER_R - 4 && dist <= WHEEL_R + 8) {
                    const primaryIdx = getPrimaryHueIndex(
                        this.preset.harmonyType || 'complementary'
                    );
                    this._dragTarget = { kind: 'hue', index: primaryIdx };
                    this._lastAngle = coordsToAngleDeg(coords.x, coords.y);
                    this._dragBaseHue = this.preset.baseHue || 0;
                    this._cachedRect = rect;
                    this._activePointerId = typeof e.pointerId === 'number' ? e.pointerId : null;
                    this._applyHueDrag(coords.x, coords.y, true);
                } else {
                    return;
                }
            } else {
                return;
            }

            this._cachedRect = rect;
            this._activePointerId = typeof e.pointerId === 'number' ? e.pointerId : null;
            e.preventDefault();
            this._setDraggingState(true);
            if (typeof this.svg.setPointerCapture === 'function' && e.pointerId !== undefined) {
                try {
                    this.svg.setPointerCapture(e.pointerId);
                } catch {
                    // Ignore in synthetic test environments
                }
            }
        };

        const onPointerMove = (e) => {
            if (!this._dragTarget || !this.preset) return;
            if (
                this._activePointerId !== null &&
                typeof e.pointerId === 'number' &&
                e.pointerId !== this._activePointerId
            ) {
                return;
            }
            e.preventDefault();
            const coords = clientToSvgCoords(this.svg, e.clientX, e.clientY, this._cachedRect);
            if (this._dragTarget.kind === 'hue') {
                this._applyHueDrag(coords.x, coords.y, false);
            } else if (this._dragTarget.kind === 'rig') {
                this._applyRigDrag(coords.x, coords.y, this._dragTarget.lightId);
            }
        };

        const onPointerEnd = (e) => {
            if (!this._dragTarget) return;
            if (
                e?.type !== 'lostpointercapture' &&
                this._activePointerId !== null &&
                typeof e?.pointerId === 'number' &&
                e.pointerId !== this._activePointerId
            ) {
                return;
            }
            const pointerId = this._activePointerId ?? e?.pointerId;
            this._dragTarget = null;
            this._activePointerId = null;
            this._cachedRect = null;
            this._dragBaseHue = null;
            this._setDraggingState(false);
            if (typeof this.svg.releasePointerCapture === 'function' && pointerId !== undefined) {
                try {
                    if (
                        typeof this.svg.hasPointerCapture !== 'function' ||
                        this.svg.hasPointerCapture(pointerId)
                    ) {
                        this.svg.releasePointerCapture(pointerId);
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
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener(
                'resize',
                () => {
                    this._cachedRect = null;
                },
                { signal }
            );
        }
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
                    nextAngle = 359;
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
                    angleDeg = 359;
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
            const primaryIdx = getPrimaryHueIndex(harmonyType);
            if (idx === primaryIdx) {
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
