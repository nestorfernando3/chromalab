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
            readingEs: 'Todas las luces están apagadas ahora mismo.',
            readingEn: 'All lights are currently switched off.',
            tweakEs: 'Enciende una habitación o los focos de estudio para ver luz y sombras.',
            tweakEn: 'Turn on a room zone or the studio lights to see light and shadows.'
        });
    }

    switch (id) {
        case 'hsv': {
            const readableModeling = rigEnabled && ratio !== null && ratio >= 1.8 && ratio <= 6.5;
            if (readableModeling) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Buen volumen',
                    badgeEn: 'Clear form',
                    readingEs: `Las luces y sombras se distinguen bien (${ratioStr} · ${evStr}), con el rig al ${Math.round(rigShare)}%.`,
                    readingEn: `Light and shadows read clearly (${ratioStr} · ${evStr}), with the rig at ${Math.round(rigShare)}%.`,
                    tweakEs:
                        cvdMode === 'monochrome'
                            ? 'Vuelve a Normal o prueba 4000K en la sala para comparar color frente a brillo.'
                            : 'Pulsa V (Mono) para comprobar que la forma sigue clara en blanco y negro.',
                    tweakEn:
                        cvdMode === 'monochrome'
                            ? 'Switch back to Normal or try 4000K in Living to compare color against brightness.'
                            : 'Press V (Mono) to check that shapes still read clearly in black & white.'
                });
            }
            if (!rigEnabled) {
                return buildResult(lang, 'tuning', {
                    badgeEs: 'Solo lámparas',
                    badgeEn: 'Room lamps only',
                    readingEs: `Focos de estudio apagados; ahora solo iluminan ${enabledZones} cuarto(s).`,
                    readingEn: `Studio rig is off; only ${enabledZones} room zone(s) are lighting the scene.`,
                    tweakEs:
                        'Enciende el Rig de estudio o elige Completa para probar color y sombra.',
                    tweakEn:
                        'Turn on the Studio Rig or pick Full to test color and shadow together.'
                });
            }
            if (ratio !== null && ratio > 6.5) {
                return buildResult(lang, 'tuning', {
                    badgeEs: 'Sombras muy fuertes',
                    badgeEn: 'Strong shadows',
                    readingEs: `Contraste muy alto (${ratioStr} · ${evStr}): las zonas oscuras esconden parte del color.`,
                    readingEn: `Very high contrast (${ratioStr} · ${evStr}): dark shadows hide part of the color.`,
                    tweakEs:
                        'Sube una lámpara del cuarto o baja un poco el rig para suavizar las sombras.',
                    tweakEn: 'Raise a room lamp or lower the rig slightly to soften the shadows.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Luz muy pareja',
                badgeEn: 'Flat lighting',
                readingEs: `Poca diferencia entre luz y sombra (${ratioStr}): todo queda casi igual de iluminado.`,
                readingEn: `Small gap between light and shadow (${ratioStr}): both sides are lit almost equally.`,
                tweakEs: 'Baja una lámpara o sube el rig hasta pasar de 1.8:1.',
                tweakEn: 'Dim one room lamp or raise the rig above 1.8:1.'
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
                    badgeEs: 'Buen equilibrio',
                    badgeEn: 'Balanced pair',
                    readingEs: `Buen contraste entre capas: lámparas ${Math.round(practicalShare)}% / rig ${Math.round(rigShare)}% (${ratioStr}).`,
                    readingEn: `Nice balance between layers: lamps ${Math.round(practicalShare)}% / rig ${Math.round(rigShare)}% (${ratioStr}).`,
                    tweakEs: 'Prueba Solo Rig y luego Prácticas para ver qué aporta cada color.',
                    tweakEn: 'Try Rig Only then Practicals to see what each color adds.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Ajustar balance',
                badgeEn: 'Tune balance',
                readingEs: `Ahora hay ${Math.round(practicalShare)}% de lámparas y ${Math.round(rigShare)}% de rig (${ratioStr}).`,
                readingEn: `Currently ${Math.round(practicalShare)}% room lamps and ${Math.round(rigShare)}% rig (${ratioStr}).`,
                tweakEs: !rigEnabled
                    ? 'Enciende el Rig de estudio para contrastar sus colores con las lámparas cálidas.'
                    : 'Deja el rig entre 25% y 78% apagando Cocina o poniendo Sala en 2700K.',
                tweakEn: !rigEnabled
                    ? 'Turn on the Studio Rig to contrast its colors against warm room lamps.'
                    : 'Keep rig share between 25% and 78% by turning Kitchen off or setting Living to 2700K.'
            });
        }

        case 'analogous': {
            const tightTemp = deltaK <= 1500;
            const hasDirection = ratio !== null && ratio >= 1.8;
            if (tightTemp && hasDirection && enabledZones >= 1) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Tonos cercanos',
                    badgeEn: 'Cohesive blend',
                    readingEs: `Colores vecinos bien integrados (${deltaK > 0 ? `${deltaK}K de diferencia` : 'tono uniforme'}) y sombra clara (${ratioStr}).`,
                    readingEn: `Neighboring hues blend smoothly (${deltaK > 0 ? `${deltaK}K apart` : 'even tone'}) with clear shadow direction (${ratioStr}).`,
                    tweakEs: 'Prueba Solo Rig o apaga el Estudio para ver cómo se marca el borde.',
                    tweakEn: 'Try Rig Only or mute Study Corner to see how edges stay clear.'
                });
            }
            if (!tightTemp) {
                return buildResult(lang, 'tuning', {
                    badgeEs: 'Tonos muy opuestos',
                    badgeEn: 'Too far apart',
                    readingEs: `Hay demasiada diferencia entre cálido y frío (${deltaK}K): se rompe la sensación de colores vecinos.`,
                    readingEn: `Warm and cool lights are too far apart (${deltaK}K), breaking the neighboring-color feel.`,
                    tweakEs:
                        'Acerca las habitaciones a un tono parecido (por ejemplo, Hogar cálido 2700K).',
                    tweakEn: 'Bring rooms closer in warmth (for example, Warm Home 2700K).'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Marcar sombras',
                badgeEn: 'Shape shadows',
                readingEs: `Los colores combinan bien, pero falta diferencia de brillo (${ratioStr}).`,
                readingEn: `Colors match smoothly, yet brightness contrast is still low (${ratioStr}).`,
                tweakEs: 'Baja o apaga una habitación secundaria hasta superar 1.8:1.',
                tweakEn: 'Dim or turn off a secondary room to pass 1.8:1.'
            });
        }

        case 'triadic': {
            const spread = getZoneIntensitySpread(state);
            const hasHierarchy =
                (enabledZones >= 2 && spread >= 0.3) || (ratio !== null && ratio >= 2.5);
            if (hasHierarchy) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Un color domina',
                    badgeEn: 'Clear lead color',
                    readingEs: `Una luz lidera la escena (${ratioStr} · ${Math.round(spread * 100)}% de diferencia entre cuartos).`,
                    readingEn: `One light leads the scene (${ratioStr} · ${Math.round(spread * 100)}% gap between rooms).`,
                    tweakEs:
                        'Pulsa 5 para ver la mesa y notar qué color domina sobre la tarjeta gris.',
                    tweakEn:
                        'Press 5 to frame the table and see which color leads on the gray card.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Todos compiten',
                badgeEn: 'Too even',
                readingEs: `Todas las luces tienen casi la misma fuerza (${ratioStr}, ${enabledZones} cuartos encendidos).`,
                readingEn: `Lights are competing at nearly equal strength (${ratioStr}, ${enabledZones} rooms on).`,
                tweakEs: 'Baja Estudio o Cocina al 50% para que un color sea el protagonista.',
                tweakEn: 'Dim Study or Kitchen to 50% so one color clearly takes the lead.'
            });
        }

        case 'contrast': {
            const strongContrast =
                (ratio !== null && ratio >= 3.5) || deltaK >= 2000 || cvdMode === 'monochrome';
            if (strongContrast) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Buen contraste',
                    badgeEn: 'Strong contrast',
                    readingEs: `El fondo marca una diferencia clara: ${ratioStr}${deltaK >= 2000 ? ` · ${deltaK}K de diferencia` : ''}${cvdMode === 'monochrome' ? ' · Mono' : ''}.`,
                    readingEn: `The background creates clear contrast: ${ratioStr}${deltaK >= 2000 ? ` · ${deltaK}K apart` : ''}${cvdMode === 'monochrome' ? ' · Mono' : ''}.`,
                    tweakEs:
                        'Guarda A, cambia de 4000K a Contraste cálido y frío y mira cómo cambia la tarjeta gris.',
                    tweakEn:
                        'Store A, switch from 4000K to Warm-Cool Split, and watch the gray card shift.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Fondo parecido',
                badgeEn: 'Even surround',
                readingEs: `El entorno está bastante parejo (${ratioStr}${deltaK > 0 ? ` · ${deltaK}K de diferencia` : ''}).`,
                readingEn: `The surround is fairly even (${ratioStr}${deltaK > 0 ? ` · ${deltaK}K apart` : ''}).`,
                tweakEs:
                    'Prueba «Contraste cálido y frío» o pulsa V (Mono) para notar el cambio de brillo.',
                tweakEn: 'Try “Warm-Cool Split” or press V (Mono) to see the brightness difference.'
            });
        }

        case 'semiotics': {
            const selective =
                (enabledZones >= 1 && enabledZones <= 2) ||
                isolationMode !== 'all' ||
                (ratio !== null && ratio >= 3.0);
            if (selective) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Enfoque claro',
                    badgeEn: 'Clear focus',
                    readingEs: `La luz dirige la mirada (${enabledZones}/${ZONE_IDS.length} cuartos · ${ratioStr}).`,
                    readingEn: `Lighting guides the eye (${enabledZones}/${ZONE_IDS.length} rooms · ${ratioStr}).`,
                    tweakEs:
                        'Recorre las vistas 2 a 4 y guarda una imagen PNG si te gusta el ambiente.',
                    tweakEn: 'Check views 2 to 4 and save a PNG image if you like the mood.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Todo iluminado',
                badgeEn: 'All lit evenly',
                readingEs: `Todos los cuartos iluminan a la vez (${enabledZones}/${ZONE_IDS.length}) con ${ratioStr}.`,
                readingEn: `Every room is lit together (${enabledZones}/${ZONE_IDS.length}) at ${ratioStr}.`,
                tweakEs: 'Apaga 1 o 2 habitaciones para dar un ambiente más intencional.',
                tweakEn: 'Turn off 1 or 2 rooms to create a more focused mood.'
            });
        }

        case 'temperature': {
            if (deltaK >= 2000) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Cálido y frío',
                    badgeEn: 'Warm & cool',
                    readingEs: `Buena mezcla entre luz cálida y fría: ${cct.min}K a ${cct.max}K (${deltaK}K de diferencia) · ${ratioStr}.`,
                    readingEn: `Great mix of warm and cool light: ${cct.min}K to ${cct.max}K (${deltaK}K apart) · ${ratioStr}.`,
                    tweakEs:
                        'Mira el cilindro metálico en la vista 5: refleja ambos tonos por separado.',
                    tweakEn:
                        'Check the metal cylinder in view 5: it catches warm and cool reflections separately.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Tono parecido',
                badgeEn: 'Similar warmth',
                readingEs:
                    cct.min !== null
                        ? `Las habitaciones tienen un tono similar (${cct.min}K${cct.max !== cct.min ? `–${cct.max}K` : ''} · ${deltaK}K de diferencia).`
                        : 'Las luces usan color libre o de lección en lugar de tonos cálido/frío.',
                readingEn:
                    cct.min !== null
                        ? `Rooms share a similar warmth (${cct.min}K${cct.max !== cct.min ? `–${cct.max}K` : ''} · ${deltaK}K apart).`
                        : 'Rooms use custom colors or lesson tints instead of warm/cool Kelvin tones.',
                tweakEs:
                    'Toca «Contraste cálido y frío» (2700K vs 6500K) para notar la separación.',
                tweakEn:
                    'Click “Warm-Cool Split” (2700K vs 6500K) to see clear warm-cool separation.'
            });
        }

        case 'perceptual': {
            const strongLuminance = ratio !== null && ratio >= 2.2;
            const visionChecked = cvdMode !== 'normal';
            if (strongLuminance && visionChecked) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Verificado',
                    badgeEn: 'Verified',
                    readingEs: `Buen contraste de luz y sombra (${ratioStr} · ${evStr}) comprobado en vista accesible.`,
                    readingEn: `Clear light-and-shadow contrast (${ratioStr} · ${evStr}) verified under vision check.`,
                    tweakEs:
                        'Alterna entre Mono (V) y Deuteranopia antes de guardar tu imagen PNG.',
                    tweakEn:
                        'Switch between Mono (V) and Deuteranopia before saving your PNG image.'
                });
            }
            if (strongLuminance && !visionChecked) {
                return buildResult(lang, 'tuning', {
                    badgeEs: 'Probar visión',
                    badgeEn: 'Check vision',
                    readingEs: `Buen contraste (${ratioStr} · ${evStr}), falta probarlo en blanco y negro o daltonismo.`,
                    readingEn: `Good contrast (${ratioStr} · ${evStr}), not yet checked in black & white or color blindness.`,
                    tweakEs:
                        'Pulsa V (Mono) o elige Deuteranopia para ver si las formas siguen claras.',
                    tweakEn:
                        'Press V (Mono) or pick Deuteranopia to confirm shapes stay easy to read.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Subir contraste',
                badgeEn: 'Boost contrast',
                readingEs: `Contraste bajo (${ratioStr}): al quitar el color la escena puede verse plana.`,
                readingEn: `Low contrast (${ratioStr}): without color the scene may look flat.`,
                tweakEs:
                    'Sube la diferencia de brillo por encima de 2.2:1 y pruébalo con V (Mono).',
                tweakEn:
                    'Raise brightness contrast above 2.2:1 and check it right away with V (Mono).'
            });
        }

        case 'sandbox':
        default: {
            const balancedRig = activeLights >= 3 && ratio !== null && ratio >= 2.0;
            if (balancedRig) {
                return buildResult(lang, 'achieved', {
                    badgeEs: 'Buen montaje',
                    badgeEn: 'Balanced setup',
                    readingEs: `${activeLights} luces encendidas (${Math.round(practicalShare)}% lámparas / ${Math.round(rigShare)}% rig) · ${ratioStr}.`,
                    readingEn: `${activeLights} lights on (${Math.round(practicalShare)}% lamps / ${Math.round(rigShare)}% rig) · ${ratioStr}.`,
                    tweakEs:
                        'Revisa en Mono (V) y guarda una imagen PNG o archivo JSON si quieres.',
                    tweakEn: 'Check in Mono (V) and save a PNG image or JSON file when ready.'
                });
            }
            return buildResult(lang, 'tuning', {
                badgeEs: 'Modo libre',
                badgeEn: 'Open setup',
                readingEs: `${activeLights} luz(es) encendida(s) · contraste actual ${ratioStr}.`,
                readingEn: `${activeLights} active light(s) · current contrast ${ratioStr}.`,
                tweakEs:
                    activeLights < 3
                        ? 'Enciende el Rig y al menos un cuarto para combinar 3 o más luces.'
                        : 'Ajusta el brillo para que una luz destaque claramente (2.0:1 o más).',
                tweakEn:
                    activeLights < 3
                        ? 'Turn on the Rig plus at least one room to combine 3 or more lights.'
                        : 'Adjust brightness so one light clearly leads (2.0:1 or higher).'
            });
        }
    }
}
