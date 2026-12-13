import {
    computeLightRigAngles,
    hexToHsl,
    hexToOklch,
    hexToCssOklch,
    rgbToHex
} from '../utils/color.js';
import { CVD_MODES, simulateCvdRgb } from '../utils/cvd.js';
import { appEvents } from '../utils/events.js';
import { DEFAULT_LANGUAGE, normalizeLanguage, localizeValue } from '../runtime.js';
import { getAppCopy, getLightTypeLabel } from '../localization.js';

const MAX_DISPLAYED_LIGHTS = 5;
const MAX_AUTHOR_LENGTH = 120;
const MAX_JUSTIFICATION_LENGTH = 600;
const CONTROL_AND_BIDI_RE = /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;
const CONTROL_AND_BIDI_PRESERVE_NL_RE =
    /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;
const UNSAFE_SVG_TAGS = new Set(['script', 'foreignobject', 'image', 'iframe', 'object', 'embed']);

export function sanitizeFilenameSegment(raw, fallback = 'studio', maxLen = 48) {
    const safeMax = Number.isFinite(maxLen) && maxLen > 0 ? Math.floor(maxLen) : 48;
    const cleaned = String(raw ?? '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(CONTROL_AND_BIDI_RE, '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .replace(/-{2,}/g, '-')
        .slice(0, safeMax)
        .replace(/-+$/g, '');
    return cleaned || fallback;
}

function sanitizeAuthorName(raw) {
    return String(raw ?? '')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(CONTROL_AND_BIDI_RE, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_AUTHOR_LENGTH)
        .trim();
}

function sanitizeJustification(raw) {
    return String(raw ?? '')
        .replace(/\r\n?/g, '\n')
        .replace(CONTROL_AND_BIDI_PRESERVE_NL_RE, '')
        .trim()
        .slice(0, MAX_JUSTIFICATION_LENGTH)
        .trim();
}

function normalizeHex(color, fallback = '#ffffff') {
    if (typeof color === 'string') {
        const trimmed = color.trim();
        if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
        if (/^[0-9a-f]{6}$/i.test(trimmed)) return `#${trimmed.toLowerCase()}`;
    }
    if (color && typeof color.getHexString === 'function') {
        return `#${color.getHexString().toLowerCase()}`;
    }
    if (
        color &&
        typeof color.r === 'number' &&
        typeof color.g === 'number' &&
        typeof color.b === 'number'
    ) {
        return rgbToHex(color.r * 255, color.g * 255, color.b * 255).toLowerCase();
    }
    return fallback;
}

/**
 * Pure helper: convert an array of light configs or Three.js lights into
 * structured HEX / HSL / OKLCH rows suitable for practice sheets and unit tests.
 * @param {Array} lights
 * @param {string} lang
 */
export function formatPracticeLightRows(lights = [], lang = DEFAULT_LANGUAGE) {
    if (!Array.isArray(lights)) return [];
    const normalizedLang = normalizeLanguage(lang);
    const copy = getAppCopy(normalizedLang);
    const lightFallback =
        copy.practiceSheet?.lightFallback || (normalizedLang === 'es' ? 'Luz' : 'Light');
    const rigAngles = computeLightRigAngles(lights);

    return lights.map((light, index) => {
        const cfg = light.userData?.config || light;
        const hex = normalizeHex(cfg.color ?? light.color);
        const hsl = hexToHsl(hex);
        const oklch = hexToOklch(hex);
        const oklchCss = hexToCssOklch(hex);
        const hslCss = `hsl(${Math.round(hsl.h)}deg ${Math.round(hsl.s * 100)}% ${Math.round(hsl.l * 100)}%)`;

        const pos = light.position || cfg.position || { x: 0, y: 0, z: 0 };
        const intensity =
            typeof light.intensity === 'number' ? light.intensity : Number(cfg.intensity ?? 1);
        const enabled =
            light.userData?.enabled !== undefined
                ? Boolean(light.userData.enabled)
                : light.visible !== undefined
                  ? Boolean(light.visible)
                  : cfg.enabled !== false;
        const type = light.userData?.type || cfg.type || 'point';
        const rig = rigAngles[index] || { angleDeg: 0 };

        return {
            id: cfg.id || light.name || `light-${index + 1}`,
            name:
                localizeValue(
                    light.userData?.displayName || cfg.name || light.name,
                    normalizedLang
                ) || `${lightFallback} ${index + 1}`,
            role: localizeValue(cfg.role, normalizedLang),
            type,
            typeLabel: getLightTypeLabel(normalizedLang, type),
            hex: hex.toUpperCase(),
            hsl,
            hslCss,
            oklch,
            oklchCss,
            intensity: Number(intensity.toFixed(2)),
            angleDeg: Math.round(rig.angleDeg),
            position: {
                x: Number((Number(pos.x) || 0).toFixed(2)),
                y: Number((Number(pos.y) || 0).toFixed(2)),
                z: Number((Number(pos.z) || 0).toFixed(2))
            },
            enabled
        };
    });
}

function computeKeyToFillRatio(rows) {
    const active = rows.filter((r) => r.enabled !== false);
    if (active.length < 2) return null;
    const keyLight = active.find((r) => r.type === 'key') || active[0];
    const fillLight =
        active.find((r) => r.type === 'fill' && r !== keyLight) ||
        active.find((r) => r !== keyLight) ||
        null;
    if (!keyLight || !fillLight || fillLight.intensity <= 0) return null;
    return Number((keyLight.intensity / fillLight.intensity).toFixed(2));
}

/**
 * Pure helper: build normalized metadata for a practice submission sheet.
 */
export function buildPracticeSheetMetadata({
    preset = {},
    lights = null,
    lang = DEFAULT_LANGUAGE,
    justification = '',
    authorName = '',
    cvdMode = 'normal',
    backdropColor = null,
    timestamp = new Date()
} = {}) {
    const normalizedLang = normalizeLanguage(lang);
    const copy = getAppCopy(normalizedLang);
    const studyFallback =
        copy.practiceSheet?.studyFallback ||
        (normalizedLang === 'es' ? 'Estudio ChromaLab' : 'ChromaLab Study');

    const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
    const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
    const presetId = preset?.id || 'studio';
    const safeFilenamePresetId = sanitizeFilenameSegment(preset?.id, 'studio', 48);
    const safeCvd = CVD_MODES.includes(cvdMode) ? cvdMode : 'normal';
    const stamp = validDate.toISOString().replace(/[:.]/g, '-').slice(0, 19);

    const sourceLights = Array.isArray(lights) ? lights : preset?.lights || [];
    const rows = formatPracticeLightRows(sourceLights, normalizedLang);
    const resolvedBackdrop = normalizeHex(
        backdropColor ?? preset?.backdropColor ?? preset?.background,
        '#080810'
    );

    return {
        lang: normalizedLang,
        presetId,
        lessonTitle: localizeValue(preset?.name, normalizedLang) || studyFallback,
        lessonCategory: localizeValue(preset?.category, normalizedLang) || '',
        harmonyType: preset?.harmonyType || 'custom',
        baseHue: typeof preset?.baseHue === 'number' ? Math.round(preset.baseHue) : null,
        cvdMode: safeCvd,
        backdropColor: resolvedBackdrop.toUpperCase(),
        backdropOklchCss: hexToCssOklch(resolvedBackdrop),
        keyToFillRatio: computeKeyToFillRatio(rows),
        overflowCount: Math.max(0, rows.length - MAX_DISPLAYED_LIGHTS),
        authorName: sanitizeAuthorName(authorName),
        justification: sanitizeJustification(justification),
        isoTimestamp: validDate.toISOString(),
        displayTimestamp: validDate.toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
        filename: `chromalab-practice-${safeFilenamePresetId}-${stamp}.png`,
        rows
    };
}

function captureCanvasSync(sourceCanvas) {
    const width = sourceCanvas.width || 1280;
    const height = sourceCanvas.height || 720;
    const snap = document.createElement('canvas');
    snap.width = width;
    snap.height = height;
    const ctx = snap.getContext('2d');
    if (ctx) {
        ctx.drawImage(sourceCanvas, 0, 0, width, height);
    }
    return snap;
}

function applyCvdToCanvas(canvas, mode) {
    if (!canvas || !mode || mode === 'normal') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    try {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;
        for (let i = 0; i < data.length; i += 4) {
            const out = simulateCvdRgb(data[i], data[i + 1], data[i + 2], mode);
            data[i] = out.r;
            data[i + 1] = out.g;
            data[i + 2] = out.b;
        }
        ctx.putImageData(imgData, 0, 0);
    } catch {
        // Ignore if environment canvas does not support getImageData
    }
}

function scrubSvgAttributes(el) {
    if (!el?.attributes || typeof el.removeAttribute !== 'function') return;
    const attrs = Array.from(el.attributes);
    for (const attr of attrs) {
        const name = String(attr.name || '').toLowerCase();
        const local = name.split(':').pop();
        if (name.startsWith('on')) {
            el.removeAttribute(attr.name);
            if (attr.namespaceURI && typeof el.removeAttributeNS === 'function') {
                el.removeAttributeNS(attr.namespaceURI, attr.localName || local);
            }
            continue;
        }
        if (name === 'href' || name === 'xlink:href' || local === 'href') {
            const val = String(attr.value || '').trim();
            if (!val.startsWith('#')) {
                el.removeAttribute(attr.name);
                if (attr.namespaceURI && typeof el.removeAttributeNS === 'function') {
                    el.removeAttributeNS(attr.namespaceURI, attr.localName || 'href');
                }
            }
        }
    }
}

function scrubSvgTree(root) {
    if (!root) return;
    scrubSvgAttributes(root);
    const children = Array.from(root.childNodes || root.children || []);
    for (const child of children) {
        const rawTag = String(child.localName || child.tagName || '').toLowerCase();
        const tag = rawTag.split(':').pop();
        if (tag && UNSAFE_SVG_TAGS.has(tag)) {
            if (typeof child.remove === 'function') {
                child.remove();
            } else if (child.parentNode && typeof child.parentNode.removeChild === 'function') {
                child.parentNode.removeChild(child);
            }
            continue;
        }
        if (tag) {
            scrubSvgTree(child);
        }
    }
}

async function rasterizeSvg(svgElement) {
    if (
        !svgElement ||
        typeof svgElement.cloneNode !== 'function' ||
        typeof XMLSerializer === 'undefined' ||
        typeof Image === 'undefined'
    ) {
        return null;
    }
    const rawTag = svgElement.tagName ?? svgElement.nodeName;
    if (rawTag !== undefined && String(rawTag).toLowerCase().split(':').pop() !== 'svg') {
        return null;
    }
    let url = null;
    let timer = null;
    let img = null;
    try {
        const clone = svgElement.cloneNode(true);
        scrubSvgTree(clone);
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        clone.setAttribute('width', '280');
        clone.setAttribute('height', '280');
        const svgStr = new XMLSerializer().serializeToString(clone);
        const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
        url = URL.createObjectURL(blob);

        return await new Promise((resolve) => {
            img = new Image();
            let settled = false;
            const finish = (result) => {
                if (settled) return;
                settled = true;
                if (timer !== null) {
                    clearTimeout(timer);
                    timer = null;
                }
                img.onload = null;
                img.onerror = null;
                resolve(result);
            };
            timer = setTimeout(() => {
                finish(null);
            }, 1200);
            img.onload = () => {
                finish(img);
            };
            img.onerror = () => {
                finish(null);
            };
            img.src = url;
        });
    } catch {
        return null;
    } finally {
        if (timer !== null) {
            clearTimeout(timer);
            timer = null;
        }
        if (img) {
            img.onload = null;
            img.onerror = null;
        }
        if (url) {
            URL.revokeObjectURL(url);
            url = null;
        }
    }
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function fitTextWithEllipsis(ctx, text, maxWidth) {
    const str = String(text || '');
    if (!str || maxWidth <= 0) return '';
    if (ctx.measureText(str).width <= maxWidth) return str;
    const ellipsis = '…';
    if (ctx.measureText(ellipsis).width > maxWidth) return '';
    let lo = 0;
    let hi = str.length;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        const candidate = `${str.slice(0, mid).trimEnd()}${ellipsis}`;
        if (ctx.measureText(candidate).width <= maxWidth) {
            lo = mid;
        } else {
            hi = mid - 1;
        }
    }
    return `${str.slice(0, lo).trimEnd()}${ellipsis}`;
}

function splitLongToken(ctx, token, maxWidth, maxSegments) {
    const parts = [];
    let remaining = token;
    while (remaining.length > 0 && parts.length < maxSegments) {
        if (ctx.measureText(remaining).width <= maxWidth) {
            parts.push(remaining);
            remaining = '';
            break;
        }
        let lo = 1;
        let hi = remaining.length;
        while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (ctx.measureText(remaining.slice(0, mid)).width <= maxWidth) {
                lo = mid;
            } else {
                hi = mid - 1;
            }
        }
        parts.push(remaining.slice(0, lo));
        remaining = remaining.slice(lo);
    }
    return { parts, hasRemainder: remaining.length > 0 };
}

function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
    if (maxLines <= 0 || maxWidth <= 0) return;
    const paragraphs = String(text || '').split(/\r?\n/);
    const lines = [];
    let truncated = false;

    outer: for (const para of paragraphs) {
        const words = para.split(/\s+/).filter(Boolean);
        if (words.length === 0) continue;
        let line = '';
        for (const word of words) {
            if (lines.length >= maxLines) {
                truncated = true;
                break outer;
            }
            const candidate = line ? `${line} ${word}` : word;
            if (ctx.measureText(candidate).width <= maxWidth) {
                line = candidate;
                continue;
            }
            if (line) {
                lines.push(line);
                line = '';
                if (lines.length >= maxLines) {
                    truncated = true;
                    break outer;
                }
            }
            if (ctx.measureText(word).width <= maxWidth) {
                line = word;
            } else {
                const { parts, hasRemainder } = splitLongToken(
                    ctx,
                    word,
                    maxWidth,
                    maxLines - lines.length
                );
                for (let i = 0; i < parts.length; i++) {
                    const isLastPart = i === parts.length - 1;
                    if (isLastPart && !hasRemainder && lines.length < maxLines - 1) {
                        line = parts[i];
                    } else {
                        lines.push(parts[i]);
                    }
                }
                if (hasRemainder) {
                    truncated = true;
                    break outer;
                }
            }
        }
        if (line) {
            if (lines.length >= maxLines) {
                truncated = true;
                break outer;
            }
            lines.push(line);
        }
    }

    if (truncated && lines.length > 0) {
        let last = lines[lines.length - 1].trimEnd();
        while (last.length > 0 && ctx.measureText(`${last}…`).width > maxWidth) {
            last = last.slice(0, -1).trimEnd();
        }
        lines[lines.length - 1] = `${last}…`;
    }

    let curY = y;
    for (const line of lines) {
        ctx.fillText(line, x, curY);
        curY += lineHeight;
    }
}

function drawPracticeSheet(ctx, { W, H, metadata, renderSnapshot, diagramDrawable }) {
    const copy = getAppCopy(metadata.lang);
    const ps = copy.practiceSheet;

    // Background
    ctx.fillStyle = '#0f0f14';
    ctx.fillRect(0, 0, W, H);

    // Top Banner
    ctx.fillStyle = '#17171f';
    ctx.fillRect(0, 0, W, 86);
    ctx.fillStyle = '#c41e3a';
    ctx.fillRect(0, 84, W, 2);

    ctx.fillStyle = '#f2f2f5';
    ctx.font = '700 24px Inter, system-ui, sans-serif';
    ctx.fillText(ps.title, 40, 38);

    ctx.fillStyle = '#a0a0b0';
    ctx.font = '500 15px Inter, system-ui, sans-serif';
    const subline = [metadata.lessonCategory, metadata.lessonTitle].filter(Boolean).join(' · ');
    ctx.fillText(subline, 40, 64);

    // Right header timestamp + localized Vision pill
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9ca3b5';
    ctx.font = '500 13px Inter, system-ui, sans-serif';
    ctx.fillText(metadata.displayTimestamp, W - 40, 36);

    if (metadata.cvdMode !== 'normal') {
        const visionName = copy.vision?.[metadata.cvdMode] || metadata.cvdMode;
        const pillText = `${ps.visionLabel}: ${visionName}`;
        ctx.font = '600 12px Inter, system-ui, sans-serif';
        const pillW = ctx.measureText(pillText).width + 24;
        drawRoundedRect(ctx, W - 40 - pillW, 46, pillW, 24, 12);
        ctx.fillStyle = 'rgba(196, 30, 58, 0.25)';
        ctx.fill();
        ctx.strokeStyle = '#c41e3a';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#ff99aa';
        ctx.fillText(pillText, W - 52, 62);
    }
    ctx.textAlign = 'left';

    // Left column: 3D Viewport Render (900x660)
    const viewX = 40;
    const viewY = 108;
    const viewW = 900;
    const viewH = 660;
    drawRoundedRect(ctx, viewX, viewY, viewW, viewH, 14);
    ctx.fillStyle = '#080810';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.save();
    drawRoundedRect(ctx, viewX + 2, viewY + 2, viewW - 4, viewH - 4, 12);
    ctx.clip();
    const srcAspect = renderSnapshot.width / Math.max(1, renderSnapshot.height);
    const dstAspect = viewW / viewH;
    let drawW = viewW;
    let drawH = viewH;
    let drawX = viewX;
    let drawY = viewY;
    if (srcAspect > dstAspect) {
        drawH = viewW / srcAspect;
        drawY = viewY + (viewH - drawH) * 0.5;
    } else {
        drawW = viewH * srcAspect;
        drawX = viewX + (viewW - drawW) * 0.5;
    }
    ctx.drawImage(renderSnapshot, drawX, drawY, drawW, drawH);
    ctx.restore();

    // Right column container (592x660)
    const rightX = 968;
    const rightY = 108;
    const rightW = 592;
    const rightH = 660;
    drawRoundedRect(ctx, rightX, rightY, rightW, rightH, 14);
    ctx.fillStyle = '#15151d';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.stroke();

    // Harmony diagram area
    ctx.fillStyle = '#f2f2f5';
    ctx.font = '600 15px Inter, system-ui, sans-serif';
    ctx.fillText(ps.diagramHeading, rightX + 22, rightY + 28);

    if (diagramDrawable) {
        ctx.drawImage(diagramDrawable, rightX + 196, rightY + 36, 200, 200);
    } else {
        ctx.beginPath();
        ctx.arc(rightX + 296, rightY + 136, 74, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 12;
        ctx.stroke();
    }

    // Scene telemetry strip: Backdrop HEX/OKLCH + Key/Fill ratio
    const stripY = rightY + 244;
    drawRoundedRect(ctx, rightX + 20, stripY, rightW - 40, 34, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fill();

    drawRoundedRect(ctx, rightX + 30, stripY + 9, 16, 16, 4);
    ctx.fillStyle = metadata.backdropColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#c8cad6';
    ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(
        `${ps.backdropLabel}: ${metadata.backdropColor} · ${metadata.backdropOklchCss}`,
        rightX + 54,
        stripY + 21
    );

    if (metadata.keyToFillRatio !== null) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#e5b978';
        ctx.font = '600 11px Inter, system-ui, sans-serif';
        ctx.fillText(
            `${ps.ratioLabel}: ${metadata.keyToFillRatio}:1`,
            rightX + rightW - 30,
            stripY + 21
        );
        ctx.textAlign = 'left';
    }

    // Per-light values table
    const tableY = rightY + 300;
    ctx.fillStyle = '#f2f2f5';
    ctx.font = '600 15px Inter, system-ui, sans-serif';
    ctx.fillText(ps.lightsHeading, rightX + 22, tableY);

    let rowY = tableY + 14;
    const maxRows = Math.min(metadata.rows.length, MAX_DISPLAYED_LIGHTS);
    for (let i = 0; i < maxRows; i++) {
        const row = metadata.rows[i];
        const isOff = row.enabled === false;
        drawRoundedRect(ctx, rightX + 20, rowY, rightW - 40, 60, 8);
        ctx.fillStyle = isOff ? 'rgba(255,255,255,0.02)' : 'rgba(255,255,255,0.04)';
        ctx.fill();

        // Color swatch
        drawRoundedRect(ctx, rightX + 30, rowY + 14, 32, 32, 6);
        ctx.fillStyle = row.hex;
        ctx.fill();
        ctx.strokeStyle = isOff ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Name + localized type + Intensity
        ctx.fillStyle = isOff ? '#9ca3b5' : '#f2f2f5';
        ctx.font = '600 12.5px Inter, system-ui, sans-serif';
        ctx.fillText(
            `${row.name} (${getLightTypeLabel(metadata.lang, row.type)} · I:${row.intensity})`,
            rightX + 74,
            rowY + 20
        );

        // Disabled light OFF badge
        if (isOff) {
            const badgeText = ps.offBadge;
            ctx.font = '700 10.5px Inter, system-ui, sans-serif';
            const badgeW = ctx.measureText(badgeText).width + 14;
            const badgeX = rightX + rightW - 30 - badgeW;
            drawRoundedRect(ctx, badgeX, rowY + 8, badgeW, 18, 9);
            ctx.fillStyle = 'rgba(196, 30, 58, 0.28)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 153, 170, 0.55)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.textAlign = 'center';
            ctx.fillStyle = '#ff99aa';
            ctx.fillText(badgeText, badgeX + badgeW / 2, rowY + 20.5);
            ctx.textAlign = 'left';
        }

        // HEX / HSL / OKLCH readout
        ctx.fillStyle = '#b4b4c4';
        ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(`${row.hex}  |  ${row.hslCss}  |  ${row.oklchCss}`, rightX + 74, rowY + 37);

        // Polar angle + 3D position readout
        ctx.fillStyle = '#9ca3b5';
        ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(
            `${ps.angleLabel}: ${row.angleDeg}°  ·  ${ps.positionLabel}: (${row.position.x}, ${row.position.y}, ${row.position.z})`,
            rightX + 74,
            rowY + 52
        );

        rowY += 64;
    }

    // Overflow notice when > 5 lights exist
    if (metadata.overflowCount > 0) {
        const overflowText = ps.overflowMore.replace('{count}', String(metadata.overflowCount));
        ctx.fillStyle = '#9ca3b5';
        ctx.font = '600 12px Inter, system-ui, sans-serif';
        ctx.fillText(overflowText, rightX + 24, rightY + rightH - 12);
    }

    // Bottom Justification & Footer Strip
    const noteX = 40;
    const noteY = 790;
    const noteW = 1520;
    const noteH = 166;
    drawRoundedRect(ctx, noteX, noteY, noteW, noteH, 14);
    ctx.fillStyle = '#15151d';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.stroke();

    ctx.fillStyle = '#f2f2f5';
    ctx.font = '600 15px Inter, system-ui, sans-serif';
    const noteHeading = ps.justificationHeading;
    const rawHeading = metadata.authorName
        ? `${noteHeading} — ${metadata.authorName}`
        : noteHeading;
    ctx.fillText(fitTextWithEllipsis(ctx, rawHeading, noteW - 48), noteX + 24, noteY + 32);

    ctx.fillStyle = metadata.justification ? '#d2d2de' : '#9ca3b5';
    ctx.font = '400 14px Inter, system-ui, sans-serif';
    drawWrappedText(
        ctx,
        metadata.justification || ps.fallbackNote,
        noteX + 24,
        noteY + 60,
        noteW - 48,
        22,
        3
    );

    ctx.fillStyle = '#9ca3b5';
    ctx.font = '500 12px Inter, system-ui, sans-serif';
    ctx.fillText(ps.footer, noteX + 24, noteY + noteH - 18);
}

function createRenderedSheet({ W, H, metadata, renderSnapshot, diagramDrawable }) {
    const sheet = document.createElement('canvas');
    sheet.width = W;
    sheet.height = H;
    const ctx = sheet.getContext('2d');
    if (ctx) {
        drawPracticeSheet(ctx, { W, H, metadata, renderSnapshot, diagramDrawable });
    }
    return sheet;
}

export class PracticeExporter {
    async generateSheet({
        canvas,
        diagramSvg = null,
        preset = {},
        lights = null,
        lang = DEFAULT_LANGUAGE,
        justification = '',
        authorName = '',
        cvdMode = 'normal',
        backdropColor = null,
        applyCvdOnExport = true,
        triggerDownload = true
    } = {}) {
        if (!canvas) {
            throw new Error('PracticeExporter requires a source 3D canvas.');
        }

        // CRITICAL: Force synchronous WebGL render & snapshot BEFORE any await
        appEvents.emit('forceRenderSync');
        const renderSnapshot = captureCanvasSync(canvas);
        const activeExportCvd =
            applyCvdOnExport && cvdMode && cvdMode !== 'normal' ? cvdMode : 'normal';
        if (activeExportCvd !== 'normal') {
            applyCvdToCanvas(renderSnapshot, activeExportCvd);
        }

        const metadata = buildPracticeSheetMetadata({
            preset,
            lights,
            lang,
            justification,
            authorName,
            cvdMode: activeExportCvd,
            backdropColor
        });

        const diagramImg = await rasterizeSvg(diagramSvg);
        let diagramDrawable = diagramImg;
        if (diagramImg && activeExportCvd !== 'normal' && typeof document !== 'undefined') {
            const diagramCanvas = document.createElement('canvas');
            diagramCanvas.width = diagramImg.naturalWidth || diagramImg.width || 280;
            diagramCanvas.height = diagramImg.naturalHeight || diagramImg.height || 280;
            const diagramCtx = diagramCanvas.getContext('2d');
            if (diagramCtx) {
                diagramCtx.drawImage(diagramImg, 0, 0, diagramCanvas.width, diagramCanvas.height);
                applyCvdToCanvas(diagramCanvas, activeExportCvd);
                diagramDrawable = diagramCanvas;
            }
        }

        const W = 1600;
        const H = 1000;
        let sheet = createRenderedSheet({
            W,
            H,
            metadata,
            renderSnapshot,
            diagramDrawable
        });

        let dataUrl = '';
        if (typeof sheet.toDataURL === 'function') {
            try {
                dataUrl = sheet.toDataURL('image/png');
            } catch {
                if (diagramDrawable) {
                    sheet = createRenderedSheet({
                        W,
                        H,
                        metadata,
                        renderSnapshot,
                        diagramDrawable: null
                    });
                    try {
                        dataUrl =
                            typeof sheet.toDataURL === 'function'
                                ? sheet.toDataURL('image/png')
                                : '';
                    } catch {
                        dataUrl = '';
                    }
                } else {
                    dataUrl = '';
                }
            }
        }
        if (triggerDownload && dataUrl && typeof document !== 'undefined') {
            const link = document.createElement('a');
            link.download = metadata.filename;
            link.href = dataUrl;
            link.click();
        }

        return {
            filename: metadata.filename,
            dataUrl,
            metadata
        };
    }
}
