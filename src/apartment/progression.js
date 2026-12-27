import { DEFAULT_LANGUAGE, localizeValue, normalizeLanguage } from '../runtime.js';
import { ZONE_IDS } from './apartment-lighting.js';

export const PROGRESSION_STORAGE_KEY = 'chromaLab.apartmentProgression.v1';
export const PROGRESSION_STAGE_COUNT = 5;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const PROGRESSION_STAGES = Object.freeze([
    Object.freeze({
        stage: 1,
        unlockTier: 1,
        focusViewpoint: null,
        category: Object.freeze({
            es: 'Nivel 1 · Temperatura de la luz',
            en: 'Level 1 · Color Temperature'
        }),
        title: Object.freeze({
            es: '¿Luz cálida o luz fría?',
            en: 'Warm Light or Cool Light?'
        }),
        summary: Object.freeze({
            es: 'Antes de mezclar colores, aprende cómo la temperatura en grados Kelvin (K) cambia por completo el ambiente de un espacio y la lectura de sus superficies.',
            en: 'Before mixing hues, discover how color temperature in Kelvin (K) transforms a room’s mood and how every surface reads.'
        }),
        unlockGuides: Object.freeze([
            Object.freeze({
                control: Object.freeze({
                    es: 'Luz del Apartamento (2700K / 4000K / 6500K)',
                    en: 'Apartment Light (2700K / 4000K / 6500K)'
                }),
                description: Object.freeze({
                    es: 'Cambia todas las lámparas del apartamento al mismo tiempo para observar el viraje de toda la habitación.',
                    en: 'Adjusts every lamp in the apartment together so you can observe the chromatic shift across the whole room.'
                }),
                values: Object.freeze({
                    es: 'Presets rápidos: 2700K (cálida hogar), 4000K (neutra galería) y 6500K (luz de día).',
                    en: 'Quick presets: 2700K (warm home), 4000K (neutral gallery), and 6500K (daylight).'
                })
            }),
            Object.freeze({
                control: Object.freeze({
                    es: 'Deslizador continuo Kelvin',
                    en: 'Continuous Kelvin Slider'
                }),
                description: Object.freeze({
                    es: 'Recorre la escala física de cuerpo negro desde luz de vela ámbar hasta cielo azul despejado.',
                    en: 'Sweeps the physical blackbody scale from amber candlelight up to crisp blue sky.'
                }),
                values: Object.freeze({
                    es: 'Rango continuo: 1800K – 10000K en pasos de 100K.',
                    en: 'Continuous range: 1800K – 10000K in 100K steps.'
                })
            })
        ]),
        tasks: Object.freeze([
            Object.freeze({
                id: 'warm_light',
                label: Object.freeze({
                    es: 'Lleva el apartamento a luz cálida (3000K o menos)',
                    en: 'Set the apartment to warm light (3000K or lower)'
                }),
                hint: Object.freeze({
                    es: 'Pulsa 2700K Cálida o desliza Kelvin hacia la izquierda hasta <= 3000K.',
                    en: 'Click 2700K Warm or drag the Kelvin slider left to <= 3000K.'
                })
            }),
            Object.freeze({
                id: 'cool_light',
                label: Object.freeze({
                    es: 'Prueba una atmósfera fría de día (6000K o más)',
                    en: 'Test a cool daylight atmosphere (6000K or higher)'
                }),
                hint: Object.freeze({
                    es: 'Pulsa 6500K Fría o desliza Kelvin hacia la derecha hasta >= 6000K.',
                    en: 'Click 6500K Cool or drag the Kelvin slider right to >= 6000K.'
                })
            })
        ])
    }),
    Object.freeze({
        stage: 2,
        unlockTier: 2,
        focusViewpoint: 'calibration',
        category: Object.freeze({
            es: 'Nivel 2 · Valor, brillo y sombra',
            en: 'Level 2 · Value, Brightness & Shadow'
        }),
        title: Object.freeze({
            es: 'Cuánta luz entra en la escena',
            en: 'How Much Light Shapes the Scene'
        }),
        summary: Object.freeze({
            es: 'El valor mide qué tan claro u oscuro es un plano. Controlar la intensidad y cambiar de cámara revela cómo la luz esculpe volumen y sombras.',
            en: 'Value measures how light or dark a plane appears. Controlling intensity and moving viewpoints reveals how light sculpts volume and shadows.'
        }),
        unlockGuides: Object.freeze([
            Object.freeze({
                control: Object.freeze({
                    es: 'Interruptor e Intensidad general',
                    en: 'Power Switch & Master Brightness'
                }),
                description: Object.freeze({
                    es: 'Apaga por completo las luces prácticas o regula su potencia para explorar sombras suaves y altas luces.',
                    en: 'Switches practical lights off or scales their output to explore deep shadows and bright highlights.'
                }),
                values: Object.freeze({
                    es: 'Interruptor ON/OFF y brillo de 0% (apagada) a 200% (100% estándar, pasos de 5%).',
                    en: 'ON/OFF switch and brightness from 0% (off) to 200% (100% standard, 5% steps).'
                })
            }),
            Object.freeze({
                control: Object.freeze({
                    es: 'Puntos de vista (5 cámaras)',
                    en: 'Viewpoints (5 Cameras)'
                }),
                description: Object.freeze({
                    es: 'Salta a posiciones calibradas del apartamento, incluida la mesa de centro con la esfera mate, tarjeta gris y cilindro.',
                    en: 'Jumps to calibrated spots in the apartment, including the coffee-table matte sphere, gray card, and brushed cylinder.'
                }),
                values: Object.freeze({
                    es: '5 vistas: Entrada (1), Sala (2), Estudio (3), Cocina (4) y Trío de calibración (5).',
                    en: '5 views: Entrance (1), Living (2), Study (3), Kitchen (4), and Calibration Trio (5).'
                })
            })
        ]),
        tasks: Object.freeze([
            Object.freeze({
                id: 'inspect_viewpoint',
                label: Object.freeze({
                    es: 'Visita la Sala de estar o el Trío de calibración',
                    en: 'Visit the Living Room or Calibration Trio viewpoint'
                }),
                hint: Object.freeze({
                    es: 'Usa los botones de Puntos de vista (o pulsa 2 o 5) para acercarte a la mesa.',
                    en: 'Use the Viewpoints buttons (or press 2 or 5) to frame the coffee table.'
                })
            }),
            Object.freeze({
                id: 'dim_shadow',
                label: Object.freeze({
                    es: 'Crea una penumbra tenue (65% o menos de brillo)',
                    en: 'Create a dim shadow mood (65% brightness or less)'
                }),
                hint: Object.freeze({
                    es: 'Baja el deslizador de Brillo general hasta 65% o menos manteniendo las luces encendidas.',
                    en: 'Lower Master brightness to 65% or below while lights stay switched on.'
                })
            }),
            Object.freeze({
                id: 'bright_highlight',
                label: Object.freeze({
                    es: 'Impulsa altas luces brillantes (135% o más)',
                    en: 'Push strong bright highlights (135% or more)'
                }),
                hint: Object.freeze({
                    es: 'Sube Brillo general hasta 135% o más para ver cómo responden las superficies.',
                    en: 'Raise Master brightness to 135% or higher to watch highlights react.'
                })
            })
        ])
    }),
    Object.freeze({
        stage: 3,
        unlockTier: 3,
        focusViewpoint: 'living',
        category: Object.freeze({
            es: 'Nivel 3 · Zonas y contraste cálido–frío',
            en: 'Level 3 · Spatial Zones & Warm–Cool Split'
        }),
        title: Object.freeze({
            es: 'Separar el espacio con luz propia',
            en: 'Carving Space with Independent Zones'
        }),
        summary: Object.freeze({
            es: 'Una escena gana profundidad cuando cada zona del apartamento tiene su propia intensidad y temperatura, oponiendo focos cálidos frente a fondos fríos.',
            en: 'A frame gains depth when each room zone carries its own intensity and temperature, pitting warm focal pools against cool backgrounds.'
        }),
        unlockGuides: Object.freeze([
            Object.freeze({
                control: Object.freeze({
                    es: '3 Zonas Prácticas Independientes',
                    en: '3 Independent Practical Zones'
                }),
                description: Object.freeze({
                    es: 'Controla Sala de estar, Rincón de estudio y Cocina e isla por separado: interruptor, brillo y ajuste de color.',
                    en: 'Controls Living Room, Study Corner, and Kitchen & Island separately with power, brightness, and color tuning.'
                }),
                values: Object.freeze({
                    es: 'Por zona: ON/OFF, 0%–200% intensidad, 1800K–10000K o selector de color Hex (#RRGGBB).',
                    en: 'Per zone: ON/OFF, 0%–200% intensity, 1800K–10000K, or custom Hex (#RRGGBB) color.'
                })
            }),
            Object.freeze({
                control: Object.freeze({
                    es: 'Ambientes rápidos (4 escenas)',
                    en: 'Quick Moods (4 Presets)'
                }),
                description: Object.freeze({
                    es: 'Aplica recetas completas de temperatura uniforme o separación térmica entre habitación y cocina.',
                    en: 'Applies full-room temperature recipes or a warm-vs-cool split between living area and kitchen.'
                }),
                values: Object.freeze({
                    es: '4 modos: 2700K, 4000K, 6500K y Contraste cálido y frío (2700K–6500K, Δ 3800K).',
                    en: '4 presets: 2700K, 4000K, 6500K, and Warm-Cool Split (2700K–6500K, Δ 3800K).'
                })
            })
        ]),
        tasks: Object.freeze([
            Object.freeze({
                id: 'warm_cool_contrast',
                label: Object.freeze({
                    es: 'Crea un contraste térmico de al menos Δ 2000K entre zonas',
                    en: 'Build a warm–cool split of at least Δ 2000K across zones'
                }),
                hint: Object.freeze({
                    es: 'Usa Contraste cálido y frío en Ambientes rápidos o pon una zona cálida (<= 3000K) y otra fría (>= 6000K).',
                    en: 'Click Warm-Cool Split in Quick Moods or set one zone warm (<= 3000K) and another cool (>= 6000K).'
                })
            }),
            Object.freeze({
                id: 'selective_zone',
                label: Object.freeze({
                    es: 'Jerarquiza el espacio (deja 1–2 zonas activas o marca ≥ 50% de diferencia)',
                    en: 'Prioritize the space (leave 1–2 active zones or create >= 50% intensity spread)'
                }),
                hint: Object.freeze({
                    es: 'Apaga una zona práctica o ajusta una zona al 50% y otra al 120%+. ',
                    en: 'Turn off one practical zone or set one zone to 50% while another is 120%+.'
                })
            })
        ])
    }),
    Object.freeze({
        stage: 4,
        unlockTier: 4,
        focusViewpoint: 'living',
        category: Object.freeze({
            es: 'Nivel 4 · Color, armonía y luz de estudio',
            en: 'Level 4 · Color Harmony & Studio Rig'
        }),
        title: Object.freeze({
            es: 'Armonías cromáticas y Rig de estudio',
            en: 'Color Harmonies & Studio Rig'
        }),
        summary: Object.freeze({
            es: 'Las luces de estudio te permiten proyectar armonías cromáticas (complementarios, análogos, triádicos) sobre la sala y aislar qué aporta cada fuente.',
            en: 'Studio lights project full color harmonies (complementary, analogous, triadic) into the living room and let you isolate each light layer.'
        }),
        unlockGuides: Object.freeze([
            Object.freeze({
                control: Object.freeze({
                    es: '9 Lecciones de Color y Rig de Estudio',
                    en: '9 Color Lessons & Studio Rig'
                }),
                description: Object.freeze({
                    es: 'Cambia entre los 9 esquemas teóricos del color y dosifica la potencia del rig cinematográfico en la sala.',
                    en: 'Steps across all 9 color theory lessons and scales the cinematic studio rig illuminating the living area.'
                }),
                values: Object.freeze({
                    es: '9 lecciones; Rig ON/OFF, intensidad 0%–300% y opción para teñir zonas según la lección.',
                    en: '9 lessons; Rig ON/OFF, 0%–300% intensity, and optional lesson-tint zone sync.'
                })
            }),
            Object.freeze({
                control: Object.freeze({
                    es: 'Aislar fuentes',
                    en: 'Isolate Sources'
                }),
                description: Object.freeze({
                    es: 'Silencia temporalmente las lámparas domésticas o el rig para estudiar por separado cada contribución.',
                    en: 'Temporarily mutes domestic lamps or the studio rig so you can study each layer in isolation.'
                }),
                values: Object.freeze({
                    es: '3 modos: Completa (rig + prácticas), Solo Rig y Prácticas.',
                    en: '3 modes: Full (rig + practicals), Rig Only, and Practicals.'
                })
            })
        ]),
        tasks: Object.freeze([
            Object.freeze({
                id: 'enable_rig_harmony',
                label: Object.freeze({
                    es: 'Activa el Rig (≥ 80%) y explora otra armonía de lección',
                    en: 'Enable the Studio Rig (>= 80%) and select another lesson harmony'
                }),
                hint: Object.freeze({
                    es: 'Mantén el Rig encendido a 80% o más y pulsa Siguiente o elige otra lección (ej. Complementarios).',
                    en: 'Keep the Rig on at 80%+ and press Next or pick another lesson pill (e.g., Complementary).'
                })
            }),
            Object.freeze({
                id: 'isolate_sources',
                label: Object.freeze({
                    es: 'Compara capas usando Solo Rig o Prácticas',
                    en: 'Inspect layers using Rig Only or Practicals isolation'
                }),
                hint: Object.freeze({
                    es: 'En Aislar fuentes, selecciona Solo Rig o Prácticas para ver qué aporta cada capa.',
                    en: 'In Isolate Sources, select Rig Only or Practicals to inspect each layer alone.'
                })
            })
        ])
    }),
    Object.freeze({
        stage: 5,
        unlockTier: 5,
        focusViewpoint: 'calibration',
        category: Object.freeze({
            es: 'Nivel 5 · Percepción, fotómetro y dominio',
            en: 'Level 5 · Perception, Metering & Mastery'
        }),
        title: Object.freeze({
            es: 'Medir contraste, accesibilidad y entrega',
            en: 'Metering Contrast, Accessibility & Export'
        }),
        summary: Object.freeze({
            es: 'Verifica tu iluminación como en un estudio real: mide la razón Key:Fill, comprueba la lectura en Mono y daltonismo, compara A↔B y exporta tu ficha.',
            en: 'Verify your lighting like a real studio: meter the Key:Fill ratio, audit luminance in Mono and CVD modes, compare A↔B, and export your sheet.'
        }),
        unlockGuides: Object.freeze([
            Object.freeze({
                control: Object.freeze({
                    es: 'Fotómetro en vivo y Lectura en vivo',
                    en: 'Live Photometric Meter & Lab Check'
                }),
                description: Object.freeze({
                    es: 'Mide en tiempo real la proporción entre luz principal y relleno, las paradas EV y el diagnóstico de la lección.',
                    en: 'Reads real-time key-to-fill illuminance ratio, EV contrast stops, CCT spread, and lesson diagnostics.'
                }),
                values: Object.freeze({
                    es: 'Key:Fill (1:1 – 8:1+), paradas EV, reparto % Prácticas / Rig y exposición 0.50 – 2.00.',
                    en: 'Key:Fill (1:1 – 8:1+), EV stops, Practical / Rig % split, and exposure 0.50 – 2.00.'
                })
            }),
            Object.freeze({
                control: Object.freeze({
                    es: 'Visión (CVD / Mono), Comparar A↔B y Exportar',
                    en: 'Vision (CVD / Mono), A↔B Compare & Export'
                }),
                description: Object.freeze({
                    es: 'Audita la escena sin color o con simulación de daltonismo, compara dos estados al instante y exporta PNG o JSON.',
                    en: 'Audits luminance or color-vision deficiency, swaps two lighting states instantaneously, and exports PNG or JSON.'
                }),
                values: Object.freeze({
                    es: '5 modos (Normal, Mono V/M, Protanopia, Deuteranopia, Tritanopia), A↔B instantáneo y PNG 1280×860 / Unity JSON.',
                    en: '5 modes (Normal, Mono V/M, Protanopia, Deuteranopia, Tritanopia), instant A↔B swap, and 1280×860 PNG / Unity JSON.'
                })
            })
        ]),
        tasks: Object.freeze([
            Object.freeze({
                id: 'check_mono_or_cvd',
                label: Object.freeze({
                    es: 'Audita el volumen activando Mono o un modo CVD',
                    en: 'Audit form by activating Mono or a CVD vision mode'
                }),
                hint: Object.freeze({
                    es: 'Pulsa el botón rápido Mono (o la tecla V/M), o abre Visión y Comparación.',
                    en: 'Click the quick Mono button (or press V/M), or open Vision & Compare.'
                })
            }),
            Object.freeze({
                id: 'compare_ab',
                label: Object.freeze({
                    es: 'Guarda una referencia A y compárala con el estado actual (A↔B)',
                    en: 'Store a lighting snapshot A and compare A↔B'
                }),
                hint: Object.freeze({
                    es: 'Abre Visión y Comparación, pulsa Guardar A, cambia una luz y pulsa Comparar A↔B.',
                    en: 'Open Vision & Compare, click Store A, tweak a light, and click Compare A↔B.'
                })
            }),
            Object.freeze({
                id: 'balanced_contrast',
                label: Object.freeze({
                    es: 'Consigue un contraste cinematográfico (Key:Fill ≥ 2.0:1 con ≥ 2 luces)',
                    en: 'Achieve cinematic contrast (Key:Fill >= 2.0:1 with >= 2 lights)'
                }),
                hint: Object.freeze({
                    es: 'Asegúrate de tener al menos 2 fuentes activas y una luz dominante clara en el fotómetro.',
                    en: 'Keep at least 2 active light sources with a clear dominant key on the meter.'
                })
            })
        ])
    })
]);

const STAGE_TASK_IDS = Object.freeze(
    Object.fromEntries(PROGRESSION_STAGES.map((s) => [String(s.stage), s.tasks.map((t) => t.id)]))
);

function hasForbiddenKeys(obj) {
    if (!obj || typeof obj !== 'object') return false;
    for (const key of Object.getOwnPropertyNames(obj)) {
        if (FORBIDDEN_KEYS.has(key)) return true;
    }
    return false;
}

function clampStage(stageNum) {
    const parsed = Number(stageNum);
    if (!Number.isFinite(parsed)) return 1;
    return Math.min(PROGRESSION_STAGE_COUNT, Math.max(1, Math.round(parsed)));
}

function resolveStorage(explicitStorage = null) {
    if (explicitStorage) return explicitStorage;
    try {
        if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
            return globalThis.localStorage;
        }
    } catch {
        return null;
    }
    return null;
}

function createEmptyStageTasks() {
    const tasks = {};
    for (const stage of PROGRESSION_STAGES) {
        const stageKey = String(stage.stage);
        tasks[stageKey] = {};
        for (const task of stage.tasks) {
            tasks[stageKey][task.id] = false;
        }
    }
    return tasks;
}

export function createDefaultProgressionState() {
    return {
        version: 1,
        mode: 'guided',
        currentStage: 1,
        unlockedStage: 1,
        completedStages: [],
        stageTasks: createEmptyStageTasks()
    };
}

function sanitizeProgressionState(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || hasForbiddenKeys(raw)) {
        return createDefaultProgressionState();
    }

    const mode = raw.mode === 'full' ? 'full' : 'guided';

    const completedSet = new Set();
    if (Array.isArray(raw.completedStages)) {
        for (const entry of raw.completedStages) {
            if (Number.isInteger(entry) && entry >= 1 && entry <= PROGRESSION_STAGE_COUNT) {
                completedSet.add(entry);
            }
        }
    }
    const completedStages = Array.from(completedSet).sort((a, b) => a - b);

    let contiguousMin = 1;
    while (completedSet.has(contiguousMin) && contiguousMin < PROGRESSION_STAGE_COUNT) {
        contiguousMin++;
    }

    const rawUnlocked = Number.isInteger(raw.unlockedStage) ? raw.unlockedStage : contiguousMin;
    const unlockedStage = Math.min(PROGRESSION_STAGE_COUNT, Math.max(contiguousMin, rawUnlocked));

    const rawCurrent = Number.isInteger(raw.currentStage) ? raw.currentStage : 1;
    const currentStage = Math.min(unlockedStage, Math.max(1, rawCurrent));

    const stageTasks = createEmptyStageTasks();
    const rawStageTasks = raw.stageTasks;
    if (
        rawStageTasks &&
        typeof rawStageTasks === 'object' &&
        !Array.isArray(rawStageTasks) &&
        !hasForbiddenKeys(rawStageTasks)
    ) {
        for (const stageKey of Object.keys(STAGE_TASK_IDS)) {
            if (!Object.hasOwn(rawStageTasks, stageKey)) continue;
            const rawStageMap = rawStageTasks[stageKey];
            if (
                !rawStageMap ||
                typeof rawStageMap !== 'object' ||
                Array.isArray(rawStageMap) ||
                hasForbiddenKeys(rawStageMap)
            ) {
                continue;
            }
            for (const taskId of STAGE_TASK_IDS[stageKey]) {
                if (Object.hasOwn(rawStageMap, taskId)) {
                    stageTasks[stageKey][taskId] = Boolean(rawStageMap[taskId]);
                }
            }
        }
    }

    return {
        version: 1,
        mode,
        currentStage,
        unlockedStage,
        completedStages,
        stageTasks
    };
}

/**
 * Resolve initial progression mode with deterministic precedence:
 * 1. Explicit constructor `initialMode` ('guided' | 'full')
 * 2. Explicit URL query `?mode=full` or `?mode=guided`
 * 3. Explicit `?lesson=` or `initialLessonId` (deep-link compatibility -> 'full')
 * 4. Valid saved localStorage mode
 * 5. Clean default fallback -> 'guided'
 */
export function resolveInitialProgressionMode({
    initialMode = null,
    search = typeof window !== 'undefined' ? window.location.search : '',
    initialLessonId = null,
    savedProgress = null
} = {}) {
    if (initialMode === 'guided' || initialMode === 'full') {
        return initialMode;
    }

    try {
        const params = new URLSearchParams(typeof search === 'string' ? search : '');
        const queryMode = String(params.get('mode') || '')
            .trim()
            .toLowerCase();
        if (queryMode === 'full' || queryMode === 'guided') {
            return queryMode;
        }
        const queryLesson = params.get('lesson')?.trim() || '';
        if (queryLesson.length > 0) {
            return 'full';
        }
    } catch {
        // Ignore malformed search query
    }

    if (typeof initialLessonId === 'string' && initialLessonId.trim().length > 0) {
        return 'full';
    }

    if (savedProgress && (savedProgress.mode === 'full' || savedProgress.mode === 'guided')) {
        return savedProgress.mode;
    }

    return 'guided';
}

export function loadProgressionProgress(storage = null) {
    const resolvedStorage = resolveStorage(storage);
    if (!resolvedStorage || typeof resolvedStorage.getItem !== 'function') {
        return createDefaultProgressionState();
    }
    try {
        const raw = resolvedStorage.getItem(PROGRESSION_STORAGE_KEY);
        if (!raw || typeof raw !== 'string') {
            return createDefaultProgressionState();
        }
        const parsed = JSON.parse(raw);
        return sanitizeProgressionState(parsed);
    } catch {
        return createDefaultProgressionState();
    }
}

export function saveProgressionProgress(progress, storage = null) {
    const resolvedStorage = resolveStorage(storage);
    if (!resolvedStorage || typeof resolvedStorage.setItem !== 'function') {
        return false;
    }
    try {
        const sanitized = sanitizeProgressionState(progress);
        resolvedStorage.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(sanitized));
        return true;
    } catch {
        return false;
    }
}

export function resetProgressionProgress(storage = null) {
    const resolvedStorage = resolveStorage(storage);
    if (resolvedStorage) {
        try {
            if (typeof resolvedStorage.removeItem === 'function') {
                resolvedStorage.removeItem(PROGRESSION_STORAGE_KEY);
            } else if (typeof resolvedStorage.setItem === 'function') {
                resolvedStorage.setItem(
                    PROGRESSION_STORAGE_KEY,
                    JSON.stringify(createDefaultProgressionState())
                );
            }
        } catch {
            // Ignore storage errors in sandboxed contexts
        }
    }
    return createDefaultProgressionState();
}

/**
 * Determine active unlock tier:
 * - In 'full' mode, all tiers (up to 5) are visible.
 * - In 'guided' mode, viewing stage N shows controls up to tier N
 *   (Stages 1-2 show the beginner card; Stages 3+ reveal independent zones & hide beginner card).
 */
export function getStageUnlockTier(stageNum, mode = 'guided') {
    if (mode === 'full') return PROGRESSION_STAGE_COUNT;
    return clampStage(stageNum);
}

export function isTierVisible(tier, { mode = 'guided', currentStage = 1 } = {}) {
    const numericTier = Number(tier);
    if (!Number.isFinite(numericTier)) return true;
    return numericTier <= getStageUnlockTier(currentStage, mode);
}

export function isBeginnerCardVisible({ mode = 'guided', currentStage = 1 } = {}) {
    return mode === 'guided' && clampStage(currentStage) <= 2;
}

export function getStageCopy(stageNum, lang = DEFAULT_LANGUAGE) {
    const safeStage = clampStage(stageNum);
    const normalizedLang = normalizeLanguage(lang);
    const stageDef = PROGRESSION_STAGES[safeStage - 1] || PROGRESSION_STAGES[0];

    return {
        stage: stageDef.stage,
        unlockTier: stageDef.unlockTier,
        focusViewpoint: stageDef.focusViewpoint,
        category: localizeValue(stageDef.category, normalizedLang),
        title: localizeValue(stageDef.title, normalizedLang),
        summary: localizeValue(stageDef.summary, normalizedLang),
        unlockGuides: stageDef.unlockGuides.map((guide) => ({
            control: localizeValue(guide.control, normalizedLang),
            description: localizeValue(guide.description, normalizedLang),
            values: localizeValue(guide.values, normalizedLang)
        })),
        tasks: stageDef.tasks.map((task) => ({
            id: task.id,
            label: localizeValue(task.label, normalizedLang),
            hint: localizeValue(task.hint, normalizedLang)
        }))
    };
}

function getZonesArray(state) {
    const zones = state?.zones && typeof state.zones === 'object' ? state.zones : {};
    return ZONE_IDS.map((id) => zones[id]).filter(Boolean);
}

function getActiveZones(state) {
    return getZonesArray(state).filter((z) => Boolean(z.enabled));
}

function isTaskSatisfiedNow(stageNum, taskId, context = {}) {
    const {
        state = {},
        telemetry = {},
        activeViewpoint = '',
        cvdMode = 'normal',
        isolationMode = 'all',
        hasSnapshotA = false,
        comparedAB = false,
        lessonChanged = false
    } = context || {};

    const activeZones = getActiveZones(state);

    switch (`${stageNum}:${taskId}`) {
        case '1:warm_light':
            return activeZones.some(
                (z) => Number.isFinite(Number(z.kelvin)) && Number(z.kelvin) <= 3000
            );

        case '1:cool_light':
            return activeZones.some(
                (z) => Number.isFinite(Number(z.kelvin)) && Number(z.kelvin) >= 6000
            );

        case '2:inspect_viewpoint':
            return activeViewpoint === 'calibration' || activeViewpoint === 'living';

        case '2:dim_shadow':
            return activeZones.some(
                (z) => Number.isFinite(Number(z.intensity)) && Number(z.intensity) <= 0.65
            );

        case '2:bright_highlight':
            return activeZones.some(
                (z) => Number.isFinite(Number(z.intensity)) && Number(z.intensity) >= 1.35
            );

        case '3:warm_cool_contrast':
            return Number(telemetry?.cctRange?.deltaK) >= 2000;

        case '3:selective_zone': {
            const litZones = getZonesArray(state).filter(
                (z) => Boolean(z.enabled) && (Number(z.intensity) || 0) > 0
            );
            const enabledZoneCount = Number.isFinite(telemetry?.enabledZoneCount)
                ? Number(telemetry.enabledZoneCount)
                : litZones.length;
            if (enabledZoneCount >= 1 && enabledZoneCount <= 2) {
                return true;
            }
            if (litZones.length >= 2) {
                const intensities = litZones.map((z) => Number(z.intensity) || 0);
                const spread = Math.max(...intensities) - Math.min(...intensities);
                if (spread >= 0.5) return true;
            }
            return false;
        }

        case '4:enable_rig_harmony': {
            const rigOn = Boolean(state?.rigEnabled) && (Number(state?.rigIntensity) || 0) >= 0.8;
            const changedLesson =
                Boolean(lessonChanged) ||
                (typeof state?.lessonId === 'string' &&
                    state.lessonId.trim().length > 0 &&
                    state.lessonId !== 'hsv');
            return rigOn && changedLesson;
        }

        case '4:isolate_sources':
            return isolationMode === 'rig' || isolationMode === 'practicals';

        case '5:check_mono_or_cvd':
            return typeof cvdMode === 'string' && cvdMode.length > 0 && cvdMode !== 'normal';

        case '5:compare_ab':
            return Boolean(hasSnapshotA) && Boolean(comparedAB);

        case '5:balanced_contrast': {
            const ratio = Number(telemetry?.keyToFillRatio);
            const activeLights = Number(telemetry?.activeLightCount) || 0;
            return Number.isFinite(ratio) && ratio >= 2.0 && activeLights >= 2;
        }

        default:
            return false;
    }
}

/**
 * Evaluate all tasks for `stageNum` against live scene context, latching
 * previously satisfied tasks stored in `prevStageTasks`.
 */
export function evaluateStageTasks(
    stageNum,
    context = {},
    prevStageTasks = {},
    lang = DEFAULT_LANGUAGE
) {
    const safeStage = clampStage(stageNum);
    const stageCopy = getStageCopy(safeStage, lang);
    const safePrev =
        prevStageTasks && typeof prevStageTasks === 'object' && !hasForbiddenKeys(prevStageTasks)
            ? prevStageTasks
            : {};

    const stageTasksForStage = {};
    const tasks = stageCopy.tasks.map((task) => {
        const wasDone = Object.hasOwn(safePrev, task.id) ? Boolean(safePrev[task.id]) : false;
        const completed = wasDone || isTaskSatisfiedNow(safeStage, task.id, context);
        stageTasksForStage[task.id] = completed;
        return {
            id: task.id,
            label: task.label,
            hint: task.hint,
            completed
        };
    });

    const totalCount = tasks.length;
    const completedCount = tasks.filter((t) => t.completed).length;

    return {
        tasks,
        stageTasksForStage,
        completedCount,
        totalCount,
        allCompleted: totalCount > 0 && completedCount === totalCount
    };
}
