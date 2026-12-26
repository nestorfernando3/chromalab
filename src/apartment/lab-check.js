/**
 * Deterministic, zero-DOM live laboratory diagnostic evaluator for Apartment 4A.
 * Evaluates real photometric telemetry & lighting state against physical criteria
 * across all 9 ChromaLab lessons, returning calm bilingual studio instrument feedback.
 */
import { normalizeLanguage } from '../runtime.js';
import { ZONE_IDS } from './apartment-lighting.js';

/**
 * Classify a Key:Fill luminance ratio into standard cinematography tiers.
 * @param {number|null} ratio
 * @param {number} activeLightCount
 * @returns {'dark'|'single'|'soft'|'balanced'|'dramatic'|'high'}
 */
export function classifyContrastRatio(ratio, activeLightCount = 0) {
    if (!(activeLightCount > 0)) return 'dark';
    if (!Number.isFinite(ratio) || ratio === null || ratio <= 0) return 'single';
    if (ratio < 2.0) return 'soft';
    if (ratio < 4.0) return 'balanced';
    if (ratio < 8.0) return 'dramatic';
    return 'high';
}

function formatRatio(ratio) {
    return Number.isFinite(ratio) && ratio > 0 ? `${ratio.toFixed(1)}:1` : '—';
}

function formatEv(ev) {
    if (!Number.isFinite(ev)) return '—';
    return `${ev >= 0 ? '+' : ''}${ev.toFixed(1)} EV`;
}

function buildResult(lang, status, { badgeEs, badgeEn, readingEs, readingEn, tweakEs, tweakEn }) {
    const isEn = normalizeLanguage(lang) === 'en';
    return {
        status,
        badge: isEn ? badgeEn : badgeEs,
        reading: isEn ? readingEn : readingEs,
        tweak: isEn ? tweakEn : tweakEs
    };
}

function getZoneIntensitySpread(state) {
    const enabledIntensities = ZONE_IDS.map((id) => state?.zones?.[id])
        .filter((z) => z && z.enabled && (Number(z.intensity) || 0) > 0)
        .map((z) => Number(z.intensity) || 0);
    if (enabledIntensities.length < 2) return 0;
    return Math.max(...enabledIntensities) - Math.min(...enabledIntensities);
}

/**
 * Evaluate physical lighting criteria for the active lesson in Apartment 4A.
 * Pure, deterministic, zero DOM allocations.
 *
 * @param {{
 *   lessonId?: string,
 *   state?: object,
 *   telemetry?: object,
 *   cvdMode?: string,
 *   isolationMode?: string,
 *   lang?: string
 * }} params
 * @returns {{ status: 'achieved'|'tuning'|'dark', badge: string, reading: string, tweak: string }}
 */
export function evaluateApartmentLabCheck({
    lessonId = 'hsv',
    state = {},
    telemetry = {},
    cvdMode = 'normal',
    isolationMode = 'all',
    lang = 'es'
} = {}) {
    const id = typeof lessonId === 'string' && lessonId ? lessonId : state?.lessonId || 'hsv';
    const ratio = Number.isFinite(telemetry?.keyToFillRatio) ? telemetry.keyToFillRatio : null;
    const ev = Number.isFinite(telemetry?.contrastStopsEv) ? telemetry.contrastStopsEv : null;
    const totalLux = Number(telemetry?.totalLux) || 0;
    const activeLights = Number(telemetry?.activeLightCount) || 0;
    const enabledZones = Number.isFinite(telemetry?.enabledZoneCount)
        ? telemetry.enabledZoneCount
        : ZONE_IDS.filter((z) => state?.zones?.[z]?.enabled).length;
    const rigEnabled = Boolean(telemetry?.rigEnabled ?? state?.rigEnabled);
    const rigShare = Number(telemetry?.rigSharePct) || 0;
    const practicalShare = Number(telemetry?.practicalSharePct) || 0;
    const cct = telemetry?.cctRange || { min: null, max: null, deltaK: 0 };
    const deltaK = Number(cct.deltaK) || 0;
    const ratioStr = formatRatio(ratio);
    const evStr = formatEv(ev);

    if (totalLux <= 0 && activeLights <= 0) {
        return buildResult(lang, 'dark', {
            badgeEs: 'Sin luz',
            badgeEn: 'Unlit',
            readingEs: 'Todas las fuentes están apagadas (0 luces activas en el apartamento).',
            readingEn: 'All light sources are off (0 active lights in the apartment).',
            tweakEs:
                'Enciende el Rig de Estudio o una zona práctica para medir contraste y volumen.',
            tweakEn: 'Enable the Studio Rig or a practical zone to measure contrast and modeling.'
        });
    }

    switch (id) {
        case 'hsv': {
            const readableModeling = rigEnabled && ratio !== null && ratio >= 1.8 && ratio <= 6.5;
            if (readableModeling) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Lectura clara',
                    badgeEn: 'Clear modeling',
                    readingEs: `Relieve legible sobre la escena (${ratioStr} · ${evStr}), con el rig activo al ${Math.round(rigShare)}%.`,
                    readingEn: `Readable sculptural modeling (${ratioStr} · ${evStr}), with the rig at ${Math.round(rigShare)}% share.`,
                    tweakEs:
                        cvdMode === 'monochrome'
                            ? 'Vuelve a Normal o prueba 4000K en la sala para comparar croma frente a valor.'
                            : 'Pulsa V (Mono) para confirmar que el relieve sobrevive sin información de matiz.',
                    tweakEn:
                        cvdMode === 'monochrome'
                            ? 'Return to Normal or try 4000K in Living to compare chroma against value.'
                            : 'Press V (Mono) to verify sculptural form holds without hue cues.'
                });
            }
            if (!rigEnabled) {
                return buildResult(lang, 'tuning', {
                    badgeEs: 'Solo prácticas',
                    badgeEn: 'Practicals only',
                    readingEs: `Rig de estudio silenciado; la lectura actual depende 100% de ${enabledZones} zona(s).`,
                    readingEn: `Studio rig muted; current modeling relies 100% on ${enabledZones} practical zone(s).`,
                    tweakEs:
                        'Activa el Rig de Estudio o vuelve a Escena completa para evaluar matiz y valor.',
                    tweakEn:
                        'Enable the Studio Rig or return to Full scene to evaluate hue and value.'
                });
            }
            if (ratio !== null && ratio > 6.5) {
                return buildResult(lang, 'tuning', {
                    badgeEs: 'Alto contraste',
                    badgeEn: 'High contrast',
                    readingEs: `Razón elevada (${ratioStr} · ${evStr}): las sombras pueden perder lectura de croma.`,
                    readingEn: `Steep contrast ratio (${ratioStr} · ${evStr}): shadows may obscure chroma reading.`,
                    tweakEs:
                        'Sube una zona práctica o modera la intensidad del rig para suavizar las sombras.',
                    tweakEn:
                        'Raise a practical zone or ease rig intensity to open up shadow detail.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Contraste plano',
                badgeEn: 'Flat contrast',
                readingEs: `Separación de valor baja (${ratioStr}): la luz envuelve por igual ambos lados.`,
                readingEn: `Low value separation (${ratioStr}): light wraps both sides nearly equally.`,
                tweakEs:
                    'Atenúa una zona competidora o sube la intensidad del rig por encima de 1.8:1.',
                tweakEn: 'Dim a competing zone or raise rig intensity above a 1.8:1 ratio.'
            });
        }

        case 'complementary': {
            const balancedDialogue =
                rigEnabled &&
                enabledZones >= 1 &&
                rigShare >= 25 &&
                rigShare <= 78 &&
                ((ratio !== null && ratio >= 2.0) || deltaK >= 1300);
            if (balancedDialogue) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Contraste dosificado',
                    badgeEn: 'Balanced dialogue',
                    readingEs: `Diálogo asimétrico activo: Prácticas ${Math.round(practicalShare)}% / Rig ${Math.round(rigShare)}% (${ratioStr}).`,
                    readingEn: `Asymmetric dialogue active: Practicals ${Math.round(practicalShare)}% / Rig ${Math.round(rigShare)}% (${ratioStr}).`,
                    tweakEs:
                        'Prueba aislar Solo Rig y luego Solo Prácticas para ver qué aporta cada polo.',
                    tweakEn:
                        'Toggle Rig Only then Practicals to inspect what each chromatic pole contributes.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Ajustar reparto',
                badgeEn: 'Tune balance',
                readingEs: `Reparto actual ${Math.round(practicalShare)}% prácticas / ${Math.round(rigShare)}% rig (${ratioStr}).`,
                readingEn: `Current split ${Math.round(practicalShare)}% practicals / ${Math.round(rigShare)}% rig (${ratioStr}).`,
                tweakEs: !rigEnabled
                    ? 'Activa el Rig de Estudio para oponer su luz clave a la calidez doméstica.'
                    : 'Mantén el rig entre 25% y 78% apagando Cocina o llevando Sala a 2700K.',
                tweakEn: !rigEnabled
                    ? 'Enable the Studio Rig to oppose its key light against warm domestic practicals.'
                    : 'Keep rig share between 25% and 78% by muting Kitchen or setting Living to 2700K.'
            });
        }

        case 'analogous': {
            const tightTemp = deltaK <= 1500;
            const hasDirection = ratio !== null && ratio >= 1.8;
            if (tightTemp && hasDirection && enabledZones >= 1) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Unidad continua',
                    badgeEn: 'Cohesive blend',
                    readingEs: `Continuidad espectral (${deltaK > 0 ? `Δ ${deltaK}K` : 'tinte uniforme'}) con dirección legible (${ratioStr}).`,
                    readingEn: `Spectral continuity (${deltaK > 0 ? `Δ ${deltaK}K` : 'uniform tint'}) with clear direction (${ratioStr}).`,
                    tweakEs:
                        'Alterna a Solo Rig o apaga el Rincón de estudio para evaluar el borde especular.',
                    tweakEn:
                        'Switch to Rig Only or mute Study Corner to inspect specular edge separation.'
                });
            }
            if (!tightTemp) {
                return buildResult(lang, 'tuning', {
                    badgeEs: 'Salto térmico',
                    badgeEn: 'Wide CCT split',
                    readingEs: `Separación térmica alta (Δ ${deltaK}K): las zonas rompen la vecindad análoga.`,
                    readingEn: `Wide Kelvin spread (Δ ${deltaK}K): zones break analogous hue continuity.`,
                    tweakEs:
                        'Acerca las zonas activas (ej. Hogar cálido 2700K) para mantener Δ ≤ 1500K.',
                    tweakEn:
                        'Bring active zones closer in Kelvin (e.g. Warm Home 2700K) to keep Δ ≤ 1500K.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Definir dirección',
                badgeEn: 'Shape direction',
                readingEs: `Paleta vecina estable, pero el contraste direccional está en ${ratioStr}.`,
                readingEn: `Neighboring hues are cohesive, yet directional contrast is ${ratioStr}.`,
                tweakEs: 'Reduce el relleno o apaga una zona secundaria hasta superar 1.8:1.',
                tweakEn: 'Lower fill or mute a secondary zone to exceed a 1.8:1 directional ratio.'
            });
        }

        case 'triadic': {
            const spread = getZoneIntensitySpread(state);
            const hasHierarchy =
                (enabledZones >= 2 && spread >= 0.3) || (ratio !== null && ratio >= 2.5);
            if (hasHierarchy) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Jerarquía 60-30-10',
                    badgeEn: '60-30-10 hierarchy',
                    readingEs: `Un polo gobierna la lectura (${ratioStr} · diferencia de zonas ${Math.round(spread * 100)}%).`,
                    readingEn: `One dominant source leads the frame (${ratioStr} · zone intensity spread ${Math.round(spread * 100)}%).`,
                    tweakEs:
                        'Salta a la vista 5 (Trío) y observa qué matiz domina sobre la tarjeta gris.',
                    tweakEn:
                        'Jump to view 5 (Trio) and inspect which hue dominates on the gray card.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Sin jerarquía',
                badgeEn: 'Flat hierarchy',
                readingEs: `Las fuentes compiten con peso similar (${ratioStr}, ${enabledZones} zonas activas).`,
                readingEn: `Sources compete at similar strength (${ratioStr}, ${enabledZones} active zones).`,
                tweakEs:
                    'Baja Estudio o Cocina al 50% y deja una zona dominante para marcar 60-30-10.',
                tweakEn:
                    'Dim Study or Kitchen to 50% and leave one dominant zone for a 60-30-10 split.'
            });
        }

        case 'contrast': {
            const strongContrast =
                (ratio !== null && ratio >= 3.5) || deltaK >= 2000 || cvdMode === 'monochrome';
            if (strongContrast) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Entorno activo',
                    badgeEn: 'Surround active',
                    readingEs: `Contraste de entorno medible: ${ratioStr}${deltaK >= 2000 ? ` · Δ ${deltaK}K` : ''}${cvdMode === 'monochrome' ? ' · Mono' : ''}.`,
                    readingEn: `Measurable surround contrast: ${ratioStr}${deltaK >= 2000 ? ` · Δ ${deltaK}K` : ''}${cvdMode === 'monochrome' ? ' · Mono' : ''}.`,
                    tweakEs:
                        'Guarda A, cambia de 4000K a Contraste cálido-frío y compara la tarjeta gris.',
                    tweakEn:
                        'Store A, switch from 4000K to Warm-Cool Split, and compare the gray card.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Contraste moderado',
                badgeEn: 'Moderate contrast',
                readingEs: `Entorno relativamente parejo (${ratioStr}${deltaK > 0 ? ` · Δ ${deltaK}K` : ''}).`,
                readingEn: `Relatively even surround (${ratioStr}${deltaK > 0 ? ` · Δ ${deltaK}K` : ''}).`,
                tweakEs:
                    'Aplica Contraste cálido y frío o pulsa V (Mono) para aislar la diferencia de valor.',
                tweakEn:
                    'Apply Warm-Cool Split or press V (Mono) to isolate surround luminance shift.'
            });
        }

        case 'semiotics': {
            const selective =
                (enabledZones >= 1 && enabledZones <= 2) ||
                isolationMode !== 'all' ||
                (ratio !== null && ratio >= 3.0);
            if (selective) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Intención focalizada',
                    badgeEn: 'Focused intent',
                    readingEs: `Escena dirigida (${enabledZones}/${ZONE_IDS.length} zonas · ${ratioStr}): el encuadre prioriza un foco.`,
                    readingEn: `Directed framing (${enabledZones}/${ZONE_IDS.length} zones · ${ratioStr}): lighting prioritizes a focal mood.`,
                    tweakEs:
                        'Recorre vistas 2–4 y exporta la ficha PNG para documentar tu decisión narrativa.',
                    tweakEn:
                        'Inspect views 2–4 and export the PNG sheet to document your narrative choice.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Iluminación general',
                badgeEn: 'Broad wash',
                readingEs: `Todas las zonas iluminan a la vez (${enabledZones}/${ZONE_IDS.length}) con razón ${ratioStr}.`,
                readingEn: `All zones wash the room together (${enabledZones}/${ZONE_IDS.length}) at ${ratioStr}.`,
                tweakEs:
                    'Apaga 1 o 2 zonas prácticas (o prueba Solo Prácticas) para crear una atmósfera situada.',
                tweakEn:
                    'Mute 1–2 practical zones (or try Practicals only) to craft a situated mood.'
            });
        }

        case 'temperature': {
            if (deltaK >= 2000) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Mezcla cálido-frío',
                    badgeEn: 'Warm-cool split',
                    readingEs: `Separación térmica activa: ${cct.min}K–${cct.max}K (Δ ${deltaK}K) con ${ratioStr}.`,
                    readingEn: `Active thermal separation: ${cct.min}K–${cct.max}K (Δ ${deltaK}K) at ${ratioStr}.`,
                    tweakEs:
                        'Observa el cilindro cepillado desde la vista 5: separa reflejos cálidos y fríos.',
                    tweakEn:
                        'Inspect the brushed cylinder from view 5: it splits warm and cool highlights.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Temperatura uniforme',
                badgeEn: 'Uniform CCT',
                readingEs:
                    cct.min !== null
                        ? `Zonas cercanas en Kelvin (${cct.min}K${cct.max !== cct.min ? `–${cct.max}K` : ''} · Δ ${deltaK}K).`
                        : 'Las zonas usan tinte de lección o color personalizado sin contraste Kelvin.',
                readingEn:
                    cct.min !== null
                        ? `Zones sit close in Kelvin (${cct.min}K${cct.max !== cct.min ? `–${cct.max}K` : ''} · Δ ${deltaK}K).`
                        : 'Zones use lesson tint or custom hex without a fixed Kelvin split.',
                tweakEs: 'Aplica Contraste cálido y frío (2700K vs 6500K) para superar Δ 2000K.',
                tweakEn: 'Apply Warm-Cool Split (2700K vs 6500K) to exceed a Δ 2000K spread.'
            });
        }

        case 'perceptual': {
            const strongLuminance = ratio !== null && ratio >= 2.2;
            const visionChecked = cvdMode !== 'normal';
            if (strongLuminance && visionChecked) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Verificado',
                    badgeEn: 'Verified',
                    readingEs: `Separación de luminancia sólida (${ratioStr} · ${evStr}) auditada bajo modo visual activo.`,
                    readingEn: `Solid luminance separation (${ratioStr} · ${evStr}) audited under active vision check.`,
                    tweakEs:
                        'Prueba alternar entre Mono (V) y Deuteranopia antes de exportar tu ficha PNG.',
                    tweakEn:
                        'Cycle between Mono (V) and Deuteranopia before exporting your PNG sheet.'
                });
            }
            if (strongLuminance && !visionChecked) {
                return buildResult(lang, 'tuning', {
                    badgeEs: 'Comprobar visión',
                    badgeEn: 'Check vision',
                    readingEs: `Buena razón de luminancia (${ratioStr} · ${evStr}), aún sin auditar en Mono o CVD.`,
                    readingEn: `Good luminance ratio (${ratioStr} · ${evStr}), not yet checked in Mono or CVD.`,
                    tweakEs:
                        'Pulsa V (Mono) o elige Deuteranopia para verificar que el volumen se sostenga.',
                    tweakEn:
                        'Press V (Mono) or select Deuteranopia to confirm volume holds without hue.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Reforzar valor',
                badgeEn: 'Boost value',
                readingEs: `Contraste de luminancia ajustado (${ratioStr}): podría aplanarse al quitar el color.`,
                readingEn: `Tight luminance contrast (${ratioStr}): depth may flatten once hue is removed.`,
                tweakEs:
                    'Sube el contraste por encima de 2.2:1 y compruébalo inmediatamente con V (Mono).',
                tweakEn: 'Raise contrast above 2.2:1 and check immediately with V (Mono).'
            });
        }

        case 'sandbox':
        default: {
            const balancedRig = activeLights >= 3 && ratio !== null && ratio >= 2.0;
            if (balancedRig) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Montaje equilibrado',
                    badgeEn: 'Balanced rig',
                    readingEs: `${activeLights} fuentes activas (${Math.round(practicalShare)}% prácticas / ${Math.round(rigShare)}% rig) · ${ratioStr}.`,
                    readingEn: `${activeLights} active sources (${Math.round(practicalShare)}% practicals / ${Math.round(rigShare)}% rig) · ${ratioStr}.`,
                    tweakEs:
                        'Verifica el montaje en Mono (V) y expórtalo como ficha PNG o preset JSON.',
                    tweakEn:
                        'Verify the rig in Mono (V) and export it as a PNG sheet or JSON preset.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Exploración libre',
                badgeEn: 'Open setup',
                readingEs: `${activeLights} fuente(s) activa(s) · contraste actual ${ratioStr}.`,
                readingEn: `${activeLights} active source(s) · current contrast ${ratioStr}.`,
                tweakEs:
                    activeLights < 3
                        ? 'Activa el Rig y al menos una zona práctica para trabajar con 3+ fuentes.'
                        : 'Ajusta intensidades o aísla Prácticas/Rig hasta marcar una clave clara (≥ 2.0:1).',
                tweakEn:
                    activeLights < 3
                        ? 'Enable the Rig plus at least one practical zone to work with 3+ sources.'
                        : 'Tune intensities or isolate Practicals/Rig to establish a clear key (≥ 2.0:1).'
            });
        }
    }
}
