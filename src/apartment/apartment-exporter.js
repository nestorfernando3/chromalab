/**
 * Lazy-loaded Photometric Practice Sheet PNG Exporter for Apartment 4A.
 * Renders a crisp 1280x860 darkroom sheet containing the WebGL render (with fast
 * zero-alloc LUT CVD/Mono transform when active), Live Photometric Meter readout,
 * Studio Rig state, Live Lab Check summary, and complete practical zone table.
 */
import { CVD_MODES, applyCvdToImageData } from '../utils/cvd.js';
import { DEFAULT_LANGUAGE, normalizeLanguage } from '../runtime.js';
import { getPreset } from '../presets.js';
import { ZONE_IDS } from './apartment-lighting.js';
import { getApartmentCopy, getZoneLabel } from './apartment-i18n.js';
import { classifyContrastRatio, evaluateApartmentLabCheck } from './lab-check.js';

export const SHEET_WIDTH = 1280;
export const SHEET_HEIGHT = 860;

const CONTROL_AND_BIDI_RE = /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;

export function sanitizeLessonFilenameSegment(raw, fallback = 'hsv', maxLen = 40) {
    const cleaned = String(raw ?? '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(CONTROL_AND_BIDI_RE, '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .replace(/-{2,}/g, '-')
        .slice(0, maxLen)
        .replace(/-+$/g, '');
    return cleaned || fallback;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

function fitTextWithEllipsis(ctx, text, maxWidth) {
    const str = String(text || '');
    if (!str || maxWidth <= 0) return '';
    if (typeof ctx.measureText !== 'function') return str;
    if (ctx.measureText(str).width <= maxWidth) return str;
    const ellipsis = '…';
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

function drawWrappedLines(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
    const words = String(text || '')
        .split(/\s+/)
        .filter(Boolean);
    if (words.length === 0) return;
    const lines = [];
    let current = '';
    for (const word of words) {
        const next = current ? `${current} ${word}` : word;
        if (typeof ctx.measureText !== 'function' || ctx.measureText(next).width <= maxWidth) {
            current = next;
        } else {
            if (current) lines.push(current);
            current = word;
            if (lines.length >= maxLines) break;
        }
    }
    if (current && lines.length < maxLines) {
        lines.push(current);
    }
    for (let i = 0; i < lines.length; i++) {
        const line =
            i === lines.length - 1 ? fitTextWithEllipsis(ctx, lines[i], maxWidth) : lines[i];
        ctx.fillText(line, x, y + i * lineHeight);
    }
}

function captureViewportSnapshot(sourceCanvas, cvdMode) {
    const rawW = sourceCanvas.width || 1280;
    const rawH = sourceCanvas.height || 720;
    const maxW = 1480;
    const maxH = 920;
    const scale = Math.min(1, maxW / rawW, maxH / rawH);
    const width = Math.max(1, Math.round(rawW * scale));
    const height = Math.max(1, Math.round(rawH * scale));

    const snap = document.createElement('canvas');
    snap.width = width;
    snap.height = height;
    const ctx = snap.getContext('2d');
    if (ctx) {
        ctx.drawImage(sourceCanvas, 0, 0, width, height);
        if (cvdMode && cvdMode !== 'normal') {
            try {
                const imgData = ctx.getImageData(0, 0, width, height);
                if (applyCvdToImageData(imgData, cvdMode)) {
                    ctx.putImageData(imgData, 0, 0);
                }
            } catch {
                // Ignore when test/headless canvas lacks getImageData
            }
        }
    }
    return snap;
}

export function buildApartmentSheetMetadata({
    state = {},
    telemetry = {},
    lang = DEFAULT_LANGUAGE,
    moodId = null,
    viewpointId = 'spawn',
    cvdMode = 'normal',
    isolationMode = 'all',
    timestamp = new Date()
} = {}) {
    const normalizedLang = normalizeLanguage(lang);
    const copy = getApartmentCopy(normalizedLang);
    const lessonId = typeof state.lessonId === 'string' && state.lessonId ? state.lessonId : 'hsv';
    const safeLessonId = sanitizeLessonFilenameSegment(lessonId, 'hsv');
    const preset = getPreset(lessonId, normalizedLang);
    const safeCvd = CVD_MODES.includes(cvdMode) ? cvdMode : 'normal';
    const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
    const validDate = Number.isNaN(date.getTime()) ? new Date() : date;

    const zoneKeys =
        state.zones && typeof state.zones === 'object' && Object.keys(state.zones).length > 0
            ? Object.keys(state.zones)
            : ZONE_IDS;

    const zoneRows = zoneKeys.map((zoneId) => {
        const z = state.zones?.[zoneId] || {};
        const tZone = telemetry?.zones?.[zoneId] || {};
        const label = getZoneLabel(zoneId, normalizedLang);
        const kelvin = Number.isFinite(z.kelvin) ? Math.round(z.kelvin) : null;
        const color =
            typeof z.color === 'string' && /^#[0-9a-f]{6}$/i.test(z.color)
                ? z.color.toUpperCase()
                : '#FFA757';
        return {
            id: zoneId,
            name: label.name || zoneId,
            desc: label.desc || '',
            enabled: Boolean(z.enabled),
            intensityPct: Math.round((Number(z.intensity) || 0) * 100),
            kelvin,
            color,
            tempLabel: kelvin !== null ? `${kelvin}K` : color,
            lux: Number.isFinite(tZone.lux) ? Number(tZone.lux.toFixed(2)) : null
        };
    });

    const contrastTier = classifyContrastRatio(
        telemetry?.keyToFillRatio ?? null,
        telemetry?.activeLightCount ?? 0
    );

    const labCheck = evaluateApartmentLabCheck({
        lessonId,
        state,
        telemetry,
        cvdMode: safeCvd,
        isolationMode,
        lang: normalizedLang
    });

    return {
        lang: normalizedLang,
        lessonId,
        lessonTitle: preset?.name || lessonId,
        lessonCategory: preset?.category || '',
        moodLabel: moodId && copy.controls.moods?.[moodId] ? copy.controls.moods[moodId] : null,
        viewpointLabel:
            viewpointId && copy.controls.viewpoints?.[viewpointId]
                ? copy.controls.viewpoints[viewpointId]
                : copy.controls.viewpoints.spawn,
        visionMode: safeCvd,
        visionLabel: copy.controls.vision?.[safeCvd] || safeCvd,
        isolationMode,
        isolationLabel: copy.controls.isolation?.[isolationMode] || isolationMode,
        displayTimestamp: `${validDate.toISOString().replace('T', ' ').slice(0, 16)} UTC`,
        filename: `chromalab-4a-${safeLessonId}.png`,
        contrastTier,
        contrastLabel: copy.controls.meter.contrast?.[contrastTier] || contrastTier,
        telemetry: {
            keyToFillRatio: telemetry?.keyToFillRatio ?? null,
            contrastStopsEv: telemetry?.contrastStopsEv ?? null,
            practicalSharePct: Number(telemetry?.practicalSharePct) || 0,
            rigSharePct: Number(telemetry?.rigSharePct) || 0,
            cctRange: telemetry?.cctRange || { min: null, max: null, deltaK: 0 },
            exposure: Number.isFinite(Number(telemetry?.exposure))
                ? Number(telemetry.exposure)
                : 1.15,
            activeLightCount: Number(telemetry?.activeLightCount) || 0,
            enabledZoneCount: Number.isFinite(telemetry?.enabledZoneCount)
                ? telemetry.enabledZoneCount
                : zoneRows.filter((z) => z.enabled).length
        },
        rig: {
            enabled: Boolean(state.rigEnabled),
            intensityPct: Math.round((Number(state.rigIntensity) || 0) * 100),
            syncZonesWithLesson: Boolean(state.syncZonesWithLesson)
        },
        zoneRows,
        labCheck
    };
}

export function drawApartmentPracticeSheet(ctx, { metadata, renderSnapshot }) {
    const W = SHEET_WIDTH;
    const H = SHEET_HEIGHT;
    const copy = getApartmentCopy(metadata.lang);
    const sheetCopy = copy.sheet;
    const meterCopy = copy.controls.meter;
    const t = metadata.telemetry;

    // Studio Void background
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, W, H);

    // Top Header Band
    ctx.fillStyle = '#0f121d';
    ctx.fillRect(0, 0, W, 78);
    ctx.fillStyle = '#c41e3a';
    ctx.fillRect(0, 76, W, 2);

    ctx.fillStyle = '#eef0f6';
    ctx.font = '700 21px Inter, system-ui, sans-serif';
    ctx.fillText(sheetCopy.title, 32, 34);

    ctx.fillStyle = '#b8bfd1';
    ctx.font = '500 13.5px Inter, system-ui, sans-serif';
    const subParts = [metadata.lessonTitle];
    if (metadata.moodLabel) subParts.push(metadata.moodLabel);
    subParts.push(`${sheetCopy.viewpoint}: ${metadata.viewpointLabel}`);
    ctx.fillText(fitTextWithEllipsis(ctx, subParts.join(' · '), 780), 32, 58);

    // Right header: Timestamp + Vision pill
    ctx.textAlign = 'right';
    ctx.fillStyle = '#98a0b6';
    ctx.font = '500 12.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(metadata.displayTimestamp, W - 32, 32);

    const visionText = `${sheetCopy.vision}: ${metadata.visionLabel}`;
    ctx.font = '600 12px Inter, system-ui, sans-serif';
    const pillW = Math.max(96, (ctx.measureText?.(visionText)?.width || 110) + 22);
    const isNonNormalVision = metadata.visionMode !== 'normal';
    drawRoundedRect(ctx, W - 32 - pillW, 42, pillW, 24, 12);
    ctx.fillStyle = isNonNormalVision ? 'rgba(196, 30, 58, 0.28)' : 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = isNonNormalVision ? '#c41e3a' : 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = isNonNormalVision ? '#ff99aa' : '#eef0f6';
    ctx.fillText(visionText, W - 43, 58);
    ctx.textAlign = 'left';

    // Left Column: 3D Viewport Capture (740x454)
    const viewX = 32;
    const viewY = 98;
    const viewW = 740;
    const viewH = 454;
    drawRoundedRect(ctx, viewX, viewY, viewW, viewH, 14);
    ctx.fillStyle = '#0a0d16';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (renderSnapshot) {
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
    }

    // Right Column: Photometric Meter + Rig State + Lab Check (456x454)
    const rightX = 792;
    const rightW = 456;

    // 1) Photometric Meter Card (h: 196)
    const meterY = 98;
    const meterH = 196;
    drawRoundedRect(ctx, rightX, meterY, rightW, meterH, 14);
    ctx.fillStyle = '#121521';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#e5b978';
    ctx.font = '700 12px Inter, system-ui, sans-serif';
    ctx.fillText(meterCopy.heading.toUpperCase(), rightX + 18, meterY + 26);

    const cellW = (rightW - 48) / 2;
    const cellH = 70;
    const cells = [
        {
            x: rightX + 18,
            y: meterY + 38,
            label: meterCopy.keyFill,
            value:
                t.keyToFillRatio !== null
                    ? `${t.keyToFillRatio.toFixed(1)}:1 · ${t.contrastStopsEv >= 0 ? '+' : ''}${t.contrastStopsEv.toFixed(1)} EV`
                    : '—',
            sub: metadata.contrastLabel
        },
        {
            x: rightX + 30 + cellW,
            y: meterY + 38,
            label: meterCopy.share,
            value: `${Math.round(t.practicalSharePct)}% / ${Math.round(t.rigSharePct)}%`,
            bar: true
        },
        {
            x: rightX + 18,
            y: meterY + 116,
            label: meterCopy.cct,
            value:
                t.cctRange.min !== null
                    ? t.cctRange.min === t.cctRange.max
                        ? `${t.cctRange.min}K`
                        : `${t.cctRange.min}–${t.cctRange.max}K`
                    : meterCopy.cctTint,
            sub:
                t.cctRange.min !== null
                    ? t.cctRange.deltaK >= 400
                        ? `Δ ${t.cctRange.deltaK}K`
                        : meterCopy.cctUniform
                    : meterCopy.cctNonKelvin
        },
        {
            x: rightX + 30 + cellW,
            y: meterY + 116,
            label: meterCopy.exposure,
            value: `${t.exposure.toFixed(2)} · ${t.enabledZoneCount}/${metadata.zoneRows.length}`,
            sub: meterCopy.lightsCount.replace('{count}', String(t.activeLightCount))
        }
    ];

    for (const cell of cells) {
        drawRoundedRect(ctx, cell.x, cell.y, cellW, cellH, 10);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
        ctx.stroke();

        ctx.fillStyle = '#98a0b6';
        ctx.font = '600 11px Inter, system-ui, sans-serif';
        ctx.fillText(cell.label, cell.x + 12, cell.y + 20);

        ctx.fillStyle = '#eef0f6';
        ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(fitTextWithEllipsis(ctx, cell.value, cellW - 24), cell.x + 12, cell.y + 42);

        if (cell.bar) {
            const barX = cell.x + 12;
            const barY = cell.y + 52;
            const barW = cellW - 24;
            const barH = 7;
            drawRoundedRect(ctx, barX, barY, barW, barH, 3.5);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
            ctx.fill();
            const practW = (barW * Math.max(0, Math.min(100, t.practicalSharePct))) / 100;
            const rigW = (barW * Math.max(0, Math.min(100, t.rigSharePct))) / 100;
            if (practW > 0.5) {
                drawRoundedRect(ctx, barX, barY, practW, barH, 3.5);
                ctx.fillStyle = '#e5b978';
                ctx.fill();
            }
            if (rigW > 0.5) {
                drawRoundedRect(ctx, barX + practW, barY, Math.min(rigW, barW - practW), barH, 3.5);
                ctx.fillStyle = '#c41e3a';
                ctx.fill();
            }
        } else if (cell.sub) {
            ctx.fillStyle = '#b8bfd1';
            ctx.font = '500 11.5px Inter, system-ui, sans-serif';
            ctx.fillText(fitTextWithEllipsis(ctx, cell.sub, cellW - 24), cell.x + 12, cell.y + 60);
        }
    }

    // 2) Studio Rig Card (h: 102)
    const rigY = 308;
    const rigH = 102;
    drawRoundedRect(ctx, rightX, rigY, rightW, rigH, 14);
    ctx.fillStyle = '#121521';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.stroke();

    ctx.fillStyle = '#e5b978';
    ctx.font = '700 12px Inter, system-ui, sans-serif';
    ctx.fillText(sheetCopy.rigHeading.toUpperCase(), rightX + 18, rigY + 26);

    const rigStatusText = metadata.rig.enabled ? sheetCopy.on : sheetCopy.off;
    ctx.font = '700 11px Inter, system-ui, sans-serif';
    const badgeW = 48;
    drawRoundedRect(ctx, rightX + rightW - 18 - badgeW, rigY + 12, badgeW, 20, 10);
    ctx.fillStyle = metadata.rig.enabled ? 'rgba(74, 222, 128, 0.2)' : 'rgba(196, 30, 58, 0.24)';
    ctx.fill();
    ctx.fillStyle = metadata.rig.enabled ? '#86efac' : '#ff99aa';
    ctx.textAlign = 'center';
    ctx.fillText(rigStatusText, rightX + rightW - 18 - badgeW / 2, rigY + 25.5);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#eef0f6';
    ctx.font = '600 13.5px Inter, system-ui, sans-serif';
    ctx.fillText(
        fitTextWithEllipsis(
            ctx,
            `${metadata.lessonTitle} · ${copy.controls.rigIntensity}: ${metadata.rig.intensityPct}%`,
            rightW - 36
        ),
        rightX + 18,
        rigY + 54
    );
    ctx.fillStyle = '#b8bfd1';
    ctx.font = '500 12px Inter, system-ui, sans-serif';
    const syncText = metadata.rig.syncZonesWithLesson ? sheetCopy.yes : sheetCopy.no;
    ctx.fillText(
        fitTextWithEllipsis(
            ctx,
            `${sheetCopy.isolation}: ${metadata.isolationLabel} · ${sheetCopy.syncZones}: ${syncText}`,
            rightW - 36
        ),
        rightX + 18,
        rigY + 80
    );

    // 3) Live Lab Check Card (h: 128)
    const checkY = 424;
    const checkH = 128;
    drawRoundedRect(ctx, rightX, checkY, rightW, checkH, 14);
    ctx.fillStyle = '#121521';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.stroke();

    ctx.fillStyle = '#e5b978';
    ctx.font = '700 12px Inter, system-ui, sans-serif';
    ctx.fillText(copy.teach.labCheckHeading.toUpperCase(), rightX + 18, checkY + 26);

    const statusBadge = metadata.labCheck.badge;
    ctx.font = '700 11px Inter, system-ui, sans-serif';
    const cbW = Math.max(70, (ctx.measureText?.(statusBadge)?.width || 76) + 20);
    drawRoundedRect(ctx, rightX + rightW - 18 - cbW, checkY + 12, cbW, 20, 10);
    ctx.fillStyle =
        metadata.labCheck.status === 'achieved'
            ? 'rgba(74, 222, 128, 0.2)'
            : 'rgba(229, 185, 120, 0.2)';
    ctx.fill();
    ctx.fillStyle = metadata.labCheck.status === 'achieved' ? '#86efac' : '#f3d4a0';
    ctx.textAlign = 'center';
    ctx.fillText(statusBadge, rightX + rightW - 18 - cbW / 2, checkY + 25.5);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#eef0f6';
    ctx.font = '500 12.5px Inter, system-ui, sans-serif';
    drawWrappedLines(ctx, metadata.labCheck.reading, rightX + 18, checkY + 52, rightW - 36, 18, 2);
    ctx.fillStyle = '#b8bfd1';
    ctx.font = '500 11.5px Inter, system-ui, sans-serif';
    drawWrappedLines(ctx, metadata.labCheck.tweak, rightX + 18, checkY + 94, rightW - 36, 16, 2);

    // Bottom Full-Width Table: Practical Lighting Zones (y: 568..816)
    const tblX = 32;
    const tblY = 568;
    const tblW = W - 64;
    const tblH = 248;
    drawRoundedRect(ctx, tblX, tblY, tblW, tblH, 14);
    ctx.fillStyle = '#121521';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.stroke();

    ctx.fillStyle = '#e5b978';
    ctx.font = '700 12px Inter, system-ui, sans-serif';
    ctx.fillText(sheetCopy.zonesHeading.toUpperCase(), tblX + 20, tblY + 26);

    const rows = metadata.zoneRows.slice(0, 5);
    const rowGap = 8;
    const availH = tblH - 48;
    const rowH = Math.min(
        54,
        Math.floor((availH - rowGap * Math.max(0, rows.length - 1)) / Math.max(1, rows.length))
    );

    let rowY = tblY + 38;
    for (const row of rows) {
        drawRoundedRect(ctx, tblX + 18, rowY, tblW - 36, rowH, 8);
        ctx.fillStyle = row.enabled ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.02)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.stroke();

        // Color swatch
        const swSize = Math.min(26, rowH - 12);
        const swY = rowY + (rowH - swSize) / 2;
        drawRoundedRect(ctx, tblX + 30, swY, swSize, swSize, 6);
        ctx.fillStyle = row.color;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.stroke();

        // Zone Name & Desc
        const midY = rowY + rowH / 2;
        ctx.fillStyle = row.enabled ? '#eef0f6' : '#98a0b6';
        ctx.font = '600 13.5px Inter, system-ui, sans-serif';
        ctx.fillText(
            fitTextWithEllipsis(ctx, row.name, 220),
            tblX + 70,
            rowH >= 46 ? midY - 4 : midY + 4
        );
        if (rowH >= 46 && row.desc) {
            ctx.fillStyle = '#98a0b6';
            ctx.font = '400 11.5px Inter, system-ui, sans-serif';
            ctx.fillText(fitTextWithEllipsis(ctx, row.desc, 480), tblX + 70, midY + 14);
        }

        // ON / OFF badge
        const stateText = row.enabled ? sheetCopy.on : sheetCopy.off;
        const stX = tblX + tblW - 430;
        drawRoundedRect(ctx, stX, midY - 10, 52, 20, 10);
        ctx.fillStyle = row.enabled ? 'rgba(74, 222, 128, 0.2)' : 'rgba(196, 30, 58, 0.24)';
        ctx.fill();
        ctx.fillStyle = row.enabled ? '#86efac' : '#ff99aa';
        ctx.font = '700 11px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(stateText, stX + 26, midY + 4);
        ctx.textAlign = 'left';

        // Intensity %
        ctx.fillStyle = '#eef0f6';
        ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(`${row.intensityPct}%`, tblX + tblW - 348, midY + 4);

        // Kelvin / Hex
        ctx.fillStyle = '#e5b978';
        ctx.fillText(row.tempLabel, tblX + tblW - 252, midY + 4);

        // Hex color code
        ctx.fillStyle = '#b8bfd1';
        ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(row.color, tblX + tblW - 140, midY + 4);

        rowY += rowH + rowGap;
    }

    // Footer
    ctx.fillStyle = '#98a0b6';
    ctx.font = '500 11.5px Inter, system-ui, sans-serif';
    ctx.fillText(sheetCopy.footer, 32, H - 16);
}

/**
 * Generates and downloads a 1280x860 Photometric Practice Sheet PNG for Apartment 4A.
 */
export async function exportApartmentPracticeSheet({
    canvas,
    renderSync = null,
    state = {},
    telemetry = {},
    lang = DEFAULT_LANGUAGE,
    moodId = null,
    viewpointId = 'spawn',
    cvdMode = 'normal',
    isolationMode = 'all',
    timestamp = new Date(),
    triggerDownload = true
} = {}) {
    if (!canvas) {
        throw new Error('exportApartmentPracticeSheet requires a source 3D canvas.');
    }

    // Render synchronously right before capturing the WebGL drawing buffer
    renderSync?.();
    const safeCvd = CVD_MODES.includes(cvdMode) ? cvdMode : 'normal';
    const renderSnapshot = captureViewportSnapshot(canvas, safeCvd);

    const metadata = buildApartmentSheetMetadata({
        state,
        telemetry,
        lang,
        moodId,
        viewpointId,
        cvdMode: safeCvd,
        isolationMode,
        timestamp
    });

    const sheet = document.createElement('canvas');
    sheet.width = SHEET_WIDTH;
    sheet.height = SHEET_HEIGHT;
    const ctx = sheet.getContext('2d');
    if (ctx) {
        drawApartmentPracticeSheet(ctx, { metadata, renderSnapshot });
    }

    let dataUrl = '';
    if (typeof sheet.toDataURL === 'function') {
        try {
            dataUrl = sheet.toDataURL('image/png');
        } catch {
            dataUrl = '';
        }
    }

    if (triggerDownload && dataUrl && typeof document !== 'undefined') {
        const link = document.createElement('a');
        link.download = metadata.filename;
        link.href = dataUrl;
        document.body?.appendChild?.(link);
        link.click();
        link.remove?.();
    }

    return {
        filename: metadata.filename,
        dataUrl,
        metadata
    };
}
