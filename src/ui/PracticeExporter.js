import { hexToHsl, hexToOklch, hexToCssOklch, rgbToHex } from '../utils/color.js';
import { CVD_MODES, simulateCvdRgb } from '../utils/cvd.js';
import { appEvents } from '../utils/events.js';
import { DEFAULT_LANGUAGE, normalizeLanguage } from '../runtime.js';

function localizeField(value, lang) {
    const normalized = normalizeLanguage(lang);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        return value[normalized] || value[DEFAULT_LANGUAGE] || value.en || value.es || '';
    }
    return value || '';
}

function normalizeHex(color) {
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
    return '#ffffff';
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

    return lights.map((light, index) => {
        const cfg = light.userData?.config || light;
        const hex = normalizeHex(cfg.color ?? light.color);
        const hsl = hexToHsl(hex);
        const oklch = hexToOklch(hex);
        const oklchCss = hexToCssOklch(hex);
        const hslCss = `hsl(${Math.round(hsl.h)}° ${Math.round(hsl.s * 100)}% ${Math.round(hsl.l * 100)}%)`;

        const pos = light.position || cfg.position || { x: 0, y: 0, z: 0 };
        const intensity =
            typeof light.intensity === 'number' ? light.intensity : Number(cfg.intensity ?? 1);
        const enabled =
            light.userData?.enabled !== undefined
                ? Boolean(light.userData.enabled)
                : light.visible !== undefined
                  ? Boolean(light.visible)
                  : cfg.enabled !== false;

        return {
            id: cfg.id || light.name || `light-${index + 1}`,
            name:
                localizeField(
                    light.userData?.displayName || cfg.name || light.name,
                    normalizedLang
                ) || `Light ${index + 1}`,
            role: localizeField(cfg.role, normalizedLang),
            type: light.userData?.type || cfg.type || 'point',
            hex: hex.toUpperCase(),
            hsl,
            hslCss,
            oklch,
            oklchCss,
            intensity: Number(intensity.toFixed(2)),
            position: {
                x: Number((Number(pos.x) || 0).toFixed(2)),
                y: Number((Number(pos.y) || 0).toFixed(2)),
                z: Number((Number(pos.z) || 0).toFixed(2))
            },
            enabled
        };
    });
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
    timestamp = new Date()
} = {}) {
    const normalizedLang = normalizeLanguage(lang);
    const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
    const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
    const presetId = preset?.id || 'studio';
    const safeCvd = CVD_MODES.includes(cvdMode) ? cvdMode : 'normal';
    const stamp = validDate.toISOString().replace(/[:.]/g, '-').slice(0, 19);

    const sourceLights = Array.isArray(lights) ? lights : preset?.lights || [];

    return {
        lang: normalizedLang,
        presetId,
        lessonTitle: localizeField(preset?.name, normalizedLang) || 'ChromaLab Study',
        lessonCategory: localizeField(preset?.category, normalizedLang) || '',
        harmonyType: preset?.harmonyType || 'custom',
        baseHue: typeof preset?.baseHue === 'number' ? Math.round(preset.baseHue) : null,
        cvdMode: safeCvd,
        authorName: String(authorName || '').trim(),
        justification: String(justification || '').trim(),
        isoTimestamp: validDate.toISOString(),
        displayTimestamp: validDate.toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
        filename: `chromalab-practice-${presetId}-${stamp}.png`,
        rows: formatPracticeLightRows(sourceLights, normalizedLang)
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

async function rasterizeSvg(svgElement) {
    if (!svgElement || typeof XMLSerializer === 'undefined' || typeof Image === 'undefined') {
        return null;
    }
    try {
        const clone = svgElement.cloneNode(true);
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        clone.setAttribute('width', '280');
        clone.setAttribute('height', '280');
        const svgStr = new XMLSerializer().serializeToString(clone);
        const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);

        return await new Promise((resolve) => {
            const img = new Image();
            const timer = setTimeout(() => {
                URL.revokeObjectURL(url);
                resolve(null);
            }, 1200);
            img.onload = () => {
                clearTimeout(timer);
                URL.revokeObjectURL(url);
                resolve(img);
            };
            img.onerror = () => {
                clearTimeout(timer);
                URL.revokeObjectURL(url);
                resolve(null);
            };
            img.src = url;
        });
    } catch {
        return null;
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

function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
    const paragraphs = String(text || '').split(/\r?\n/);
    let curY = y;
    let linesUsed = 0;

    for (const para of paragraphs) {
        const words = para.split(/\s+/).filter(Boolean);
        let line = '';
        for (const word of words) {
            const candidate = line ? `${line} ${word}` : word;
            if (ctx.measureText(candidate).width > maxWidth && line) {
                ctx.fillText(line, x, curY);
                curY += lineHeight;
                linesUsed++;
                line = word;
                if (linesUsed >= maxLines) return;
            } else {
                line = candidate;
            }
        }
        if (line && linesUsed < maxLines) {
            ctx.fillText(line, x, curY);
            curY += lineHeight;
            linesUsed++;
        }
        if (linesUsed >= maxLines) return;
    }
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
        applyCvdOnExport = true,
        triggerDownload = true
    } = {}) {
        if (!canvas) {
            throw new Error('PracticeExporter requires a source 3D canvas.');
        }

        // CRITICAL: Force synchronous WebGL render & snapshot BEFORE any await
        appEvents.emit('forceRenderSync');
        const renderSnapshot = captureCanvasSync(canvas);
        if (applyCvdOnExport && cvdMode && cvdMode !== 'normal') {
            applyCvdToCanvas(renderSnapshot, cvdMode);
        }

        const metadata = buildPracticeSheetMetadata({
            preset,
            lights,
            lang,
            justification,
            authorName,
            cvdMode: applyCvdOnExport ? cvdMode : 'normal'
        });

        const diagramImg = await rasterizeSvg(diagramSvg);

        const W = 1600;
        const H = 1000;
        const sheet = document.createElement('canvas');
        sheet.width = W;
        sheet.height = H;
        const ctx = sheet.getContext('2d');

        if (ctx) {
            const isEs = metadata.lang === 'es';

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
            ctx.fillText(
                isEs ? 'ChromaLab — Ficha de Práctica' : 'ChromaLab — Practice Sheet',
                40,
                38
            );

            ctx.fillStyle = '#a0a0b0';
            ctx.font = '500 15px Inter, system-ui, sans-serif';
            const subline = [metadata.lessonCategory, metadata.lessonTitle]
                .filter(Boolean)
                .join(' · ');
            ctx.fillText(subline, 40, 64);

            // Right header timestamp + CVD pill
            ctx.textAlign = 'right';
            ctx.fillStyle = '#8b8b9c';
            ctx.font = '500 13px Inter, system-ui, sans-serif';
            ctx.fillText(metadata.displayTimestamp, W - 40, 36);

            if (metadata.cvdMode !== 'normal') {
                const pillText = `CVD: ${metadata.cvdMode.toUpperCase()}`;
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
            ctx.fillText(
                isEs ? 'Diagrama Cromático y Rig 3D' : 'Color Harmony & 3D Rig',
                rightX + 22,
                rightY + 32
            );

            if (diagramImg) {
                ctx.drawImage(diagramImg, rightX + 176, rightY + 42, 240, 240);
            } else {
                ctx.beginPath();
                ctx.arc(rightX + 296, rightY + 162, 84, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(255,255,255,0.22)';
                ctx.lineWidth = 14;
                ctx.stroke();
            }

            // Per-light values table
            const tableY = rightY + 300;
            ctx.fillStyle = '#f2f2f5';
            ctx.font = '600 15px Inter, system-ui, sans-serif';
            ctx.fillText(
                isEs
                    ? 'Valores de Iluminación (HEX · HSL · OKLCH)'
                    : 'Lighting Values (HEX · HSL · OKLCH)',
                rightX + 22,
                tableY
            );

            let rowY = tableY + 22;
            const maxRows = Math.min(metadata.rows.length, 5);
            for (let i = 0; i < maxRows; i++) {
                const row = metadata.rows[i];
                drawRoundedRect(ctx, rightX + 20, rowY, rightW - 40, 62, 8);
                ctx.fillStyle = 'rgba(255,255,255,0.04)';
                ctx.fill();

                // Color swatch
                drawRoundedRect(ctx, rightX + 32, rowY + 15, 32, 32, 6);
                ctx.fillStyle = row.hex;
                ctx.fill();
                ctx.strokeStyle = 'rgba(255,255,255,0.35)';
                ctx.lineWidth = 1;
                ctx.stroke();

                // Name + Intensity + Position
                ctx.fillStyle = '#f2f2f5';
                ctx.font = '600 13px Inter, system-ui, sans-serif';
                ctx.fillText(
                    `${row.name} (${row.type.toUpperCase()} · I:${row.intensity})`,
                    rightX + 76,
                    rowY + 24
                );

                // HEX / HSL / OKLCH readout
                ctx.fillStyle = '#b4b4c4';
                ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
                ctx.fillText(
                    `${row.hex}  |  ${row.hslCss}  |  ${row.oklchCss}`,
                    rightX + 76,
                    rowY + 46
                );

                rowY += 68;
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
            const noteHeading = isEs
                ? 'Justificación Semiótica y Cromática'
                : 'Semiotic & Chromatic Justification';
            ctx.fillText(
                metadata.authorName ? `${noteHeading} — ${metadata.authorName}` : noteHeading,
                noteX + 24,
                noteY + 32
            );

            ctx.fillStyle = metadata.justification ? '#d2d2de' : '#7b7b8d';
            ctx.font = '400 14px Inter, system-ui, sans-serif';
            const fallbackNote = isEs
                ? 'Sin nota escrita. Explica cómo la temperatura, armonía y dirección de las luces comunican la intención visual.'
                : 'No written note provided. Describe how light temperature, harmony, and angle communicate your visual intent.';
            drawWrappedText(
                ctx,
                metadata.justification || fallbackNote,
                noteX + 24,
                noteY + 60,
                noteW - 48,
                22,
                3
            );

            ctx.fillStyle = '#7e7e90';
            ctx.font = '500 12px Inter, system-ui, sans-serif';
            ctx.fillText(
                'ChromaLab — Open Virtual Color & Lighting Laboratory · MIT License',
                noteX + 24,
                noteY + noteH - 18
            );
        }

        const dataUrl = typeof sheet.toDataURL === 'function' ? sheet.toDataURL('image/png') : '';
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
