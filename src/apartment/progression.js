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
            es: 'Nivel 1 · Luz cálida y fría',
            en: 'Level 1 · Warm & Cool Light'
        }),
        title: Object.freeze({
            es: '¿Luz cálida o luz fría?',
            en: 'Warm Light or Cool Light?'
        }),
        summary: Object.freeze({
            es: 'La misma habitación cambia por completo según el tono de la luz: amarilla se siente acogedora y blanca azulada se siente más fresca.',
            en: 'The same room feels completely different depending on light tone: yellow feels cozy, while blue-white feels crisp and fresh.'
        }),
        unlockGuides: Object.freeze([
            Object.freeze({
                control: Object.freeze({
                    es: '3 tonos rápidos de luz',
                    en: '3 quick light tones'
                }),
                description: Object.freeze({
                    es: 'Cambia todas las lámparas a la vez para comparar luz de casa, luz neutra y luz de día.',
                    en: 'Switches every lamp at once so you can compare home light, neutral white, and daylight.'
                }),
                values: Object.freeze({
                    es: '2700K cálida · 4000K neutra · 6500K fría',
                    en: '2700K warm · 4000K neutral · 6500K cool'
                })
            }),
            Object.freeze({
                control: Object.freeze({
                    es: 'Barra de calidez (K)',
                    en: 'Warmth slider (K)'
                }),
                description: Object.freeze({
                    es: 'La «K» (Kelvin) solo dice qué tan amarilla o azulada es la luz: número bajo es cálida, número alto es fría.',
                    en: '“K” (Kelvin) simply tells how warm or cool the light is: lower is amber, higher is blue.'
                }),
                values: Object.freeze({
                    es: '1800K (como una vela) hasta 10000K (cielo muy azul)',
                    en: '1800K (candlelight) up to 10000K (deep blue sky)'
                })
            })
        ]),
        tasks: Object.freeze([
            Object.freeze({
                id: 'warm_light',
                label: Object.freeze({
                    es: 'Prueba una luz cálida y acogedora',
                    en: 'Try a warm, cozy light'
                }),
                hint: Object.freeze({
                    es: 'Toca «2700K Cálida» o mueve la barra a la izquierda (3000K o menos).',
                    en: 'Tap “2700K Warm” or drag the slider left (3000K or lower).'
                })
            }),
            Object.freeze({
                id: 'cool_light',
                label: Object.freeze({
                    es: 'Prueba una luz fría como de mediodía',
                    en: 'Try a cool midday light'
                }),
                hint: Object.freeze({
                    es: 'Toca «6500K Fría» o mueve la barra a la derecha (6000K o más).',
                    en: 'Tap “6500K Cool” or drag the slider right (6000K or higher).'
                })
            })
        ])
    }),
    Object.freeze({
        stage: 2,
        unlockTier: 2,
        focusViewpoint: 'calibration',
        category: Object.freeze({
            es: 'Nivel 2 · Claro, oscuro y sombras',
            en: 'Level 2 · Light, Dark & Shadows'
        }),
        title: Object.freeze({
            es: 'Cuánta luz hay en el espacio',
            en: 'How Bright the Room Feels'
        }),
        summary: Object.freeze({
            es: 'Además del tono, importa la fuerza de la luz. Bajar o subir el brillo cambia las sombras y te deja ver mejor la forma de cada objeto.',
            en: 'Beyond color, light strength matters too. Turning brightness down or up shapes shadows and reveals each object’s form.'
        }),
        unlockGuides: Object.freeze([
            Object.freeze({
                control: Object.freeze({
                    es: 'Encendido y brillo general',
                    en: 'Power switch & brightness'
                }),
                description: Object.freeze({
                    es: 'Apaga todas las lámparas o sube y baja su fuerza para ver cómo cambian las sombras.',
                    en: 'Turn every lamp off or dim and brighten them to see how shadows react.'
                }),
                values: Object.freeze({
                    es: '0% apagada · 100% normal · hasta 200% muy fuerte',
                    en: '0% off · 100% normal · up to 200% very bright'
                })
            }),
            Object.freeze({
                control: Object.freeze({
                    es: '5 vistas del apartamento',
                    en: '5 room viewpoints'
                }),
                description: Object.freeze({
                    es: 'Muévete por el espacio en un clic. En la mesa de centro hay figuras neutras para notar mejor luz y sombra.',
                    en: 'Jump around the room in one click. The coffee table holds neutral shapes that make light and shadow easy to read.'
                }),
                values: Object.freeze({
                    es: '5 vistas (teclas 1 a 5): Entrada, Sala, Estudio, Cocina y Mesa',
                    en: '5 views (keys 1 to 5): Entrance, Living, Study, Kitchen, and Table'
                })
            })
        ]),
        tasks: Object.freeze([
            Object.freeze({
                id: 'inspect_viewpoint',
                label: Object.freeze({
                    es: 'Acércate a la Sala o a la Mesa de centro',
                    en: 'Move closer to the Living Room or Coffee Table'
                }),
                hint: Object.freeze({
                    es: 'Elige «Sala de estar» o «Trío de calibración» en Puntos de vista (o pulsa 2 o 5).',
                    en: 'Pick “Living Room” or “Calibration Trio” in Viewpoints (or press 2 or 5).'
                })
            }),
            Object.freeze({
                id: 'dim_shadow',
                label: Object.freeze({
                    es: 'Baja la luz para crear penumbra',
                    en: 'Dim the room into soft shadow'
                }),
                hint: Object.freeze({
                    es: 'Lleva la barra de brillo a 65% o menos sin apagar las lámparas.',
                    en: 'Drag the brightness slider to 65% or lower while keeping lights on.'
                })
            }),
            Object.freeze({
                id: 'bright_highlight',
                label: Object.freeze({
                    es: 'Sube la luz hasta que brille con fuerza',
                    en: 'Push the light up until surfaces shine'
                }),
                hint: Object.freeze({
                    es: 'Mueve la barra de brillo a 135% o más y mira los reflejos.',
                    en: 'Drag the brightness slider to 135% or higher and watch the highlights.'
                })
            })
        ])
    }),
    Object.freeze({
        stage: 3,
        unlockTier: 3,
        focusViewpoint: 'living',
        category: Object.freeze({
            es: 'Nivel 3 · Luz por habitación',
            en: 'Level 3 · Lighting Each Room'
        }),
        title: Object.freeze({
            es: 'Darle luz propia a cada rincón',
            en: 'Giving Each Corner Its Own Light'
        }),
        summary: Object.freeze({
            es: 'Un espacio se siente más profundo cuando no todo tiene la misma luz. Mezclar un rincón cálido con otro frío separa el frente del fondo.',
            en: 'A space feels deeper when every corner isn’t lit the same. Pairing a warm area with a cool one separates foreground from background.'
        }),
        unlockGuides: Object.freeze([
            Object.freeze({
                control: Object.freeze({
                    es: '3 zonas independientes',
                    en: '3 independent room zones'
                }),
                description: Object.freeze({
                    es: 'Ahora controlas Sala, Estudio y Cocina por separado: cada cuarto tiene su interruptor, brillo y color.',
                    en: 'Now you control Living, Study, and Kitchen separately—each with its own switch, brightness, and color.'
                }),
                values: Object.freeze({
                    es: 'Por cuarto: encendido, brillo 0%–200%, tono 1800K–10000K o cualquier color',
                    en: 'Per room: on/off, brightness 0%–200%, warmth 1800K–10000K, or any color'
                })
            }),
            Object.freeze({
                control: Object.freeze({
                    es: 'Ambientes rápidos',
                    en: 'Quick moods'
                }),
                description: Object.freeze({
                    es: '4 combinaciones listas con un toque para comparar luz pareja frente a cálido y frío juntos.',
                    en: '4 one-tap presets to compare even lighting against warm and cool mixed together.'
                }),
                values: Object.freeze({
                    es: '2700K, 4000K, 6500K y Contraste cálido–frío (2700K frente a 6500K, 3800K de diferencia)',
                    en: '2700K, 4000K, 6500K, and Warm–Cool Split (2700K vs 6500K, 3800K apart)'
                })
            })
        ]),
        tasks: Object.freeze([
            Object.freeze({
                id: 'warm_cool_contrast',
                label: Object.freeze({
                    es: 'Combina una zona cálida con otra fría',
                    en: 'Pair one warm room with one cool room'
                }),
                hint: Object.freeze({
                    es: 'Toca «Contraste cálido y frío» o pon un cuarto cálido (3000K o menos) y otro frío (6000K o más).',
                    en: 'Tap “Warm-Cool Split” or set one zone warm (3000K or less) and another cool (6000K or more).'
                })
            }),
            Object.freeze({
                id: 'selective_zone',
                label: Object.freeze({
                    es: 'Haz que una zona destaque más que otra',
                    en: 'Make one area stand out from the rest'
                }),
                hint: Object.freeze({
                    es: 'Apaga un cuarto o deja una zona al 50% y otra al 120% o más.',
                    en: 'Turn one room off, or set one zone near 50% and another at 120% or higher.'
                })
            })
        ])
    }),
    Object.freeze({
        stage: 4,
        unlockTier: 4,
        focusViewpoint: 'living',
        category: Object.freeze({
            es: 'Nivel 4 · Combinaciones de color',
            en: 'Level 4 · Color Combinations'
        }),
        title: Object.freeze({
            es: 'Probar colores con focos de estudio',
            en: 'Trying Colors with Studio Lights'
        }),
        summary: Object.freeze({
            es: 'Ahora sumamos focos de color en la sala (como en cine o fotografía) para ver en vivo combinaciones que funcionan bien juntas.',
            en: 'Now we add colored studio lights in the living room (like film or photo lighting) so you can test classic color combinations live.'
        }),
        unlockGuides: Object.freeze([
            Object.freeze({
                control: Object.freeze({
                    es: '9 lecciones y Rig de estudio',
                    en: '9 lessons & Studio Rig'
                }),
                description: Object.freeze({
                    es: 'El «Rig» son focos extra de color en la sala. Las 9 lecciones cambian esos focos para mostrar combinaciones famosas (opuestos, vecinos, tríos).',
                    en: 'The “Rig” is a set of extra colored lights in the living room. The 9 lessons switch those colors to show classic harmonies (opposites, neighbors, trios).'
                }),
                values: Object.freeze({
                    es: '9 lecciones; fuerza del rig de 0% a 300% (y opción para teñir las lámparas)',
                    en: '9 lessons; rig strength from 0% to 300% (plus optional lamp tint sync)'
                })
            }),
            Object.freeze({
                control: Object.freeze({
                    es: 'Ver luces por separado',
                    en: 'View lights separately'
                }),
                description: Object.freeze({
                    es: 'Apaga un grupo por un momento para distinguir qué aportan los focos de color y qué aportan las lámparas del cuarto.',
                    en: 'Mute one group for a moment to see what the colored rig adds versus the apartment’s own lamps.'
                }),
                values: Object.freeze({
                    es: 'Completa (todo junto), Solo Rig (solo focos de color) o Prácticas (solo lámparas de casa)',
                    en: 'Full (everything), Rig Only (colored studio lights), or Practicals (home lamps only)'
                })
            })
        ]),
        tasks: Object.freeze([
            Object.freeze({
                id: 'enable_rig_harmony',
                label: Object.freeze({
                    es: 'Enciende los focos de estudio y cambia de lección',
                    en: 'Turn on the studio rig and try another lesson'
                }),
                hint: Object.freeze({
                    es: 'Deja el «Rig de estudio» encendido (80% o más) y toca «Siguiente» o elige otro número de lección.',
                    en: 'Keep “Studio Rig” on at 80% or higher, then click Next or pick another lesson number.'
                })
            }),
            Object.freeze({
                id: 'isolate_sources',
                label: Object.freeze({
                    es: 'Mira las capas de luz por separado',
                    en: 'Compare the lighting layers on their own'
                }),
                hint: Object.freeze({
                    es: 'Pulsa «Solo Rig» o «Prácticas» para ver cómo cambia la sala al quitar una capa.',
                    en: 'Click “Rig Only” or “Practicals” to see how the room changes with one layer muted.'
                })
            })
        ])
    }),
    Object.freeze({
        stage: 5,
        unlockTier: 5,
        focusViewpoint: 'calibration',
        category: Object.freeze({
            es: 'Nivel 5 · Revisar y guardar',
            en: 'Level 5 · Check & Save'
        }),
        title: Object.freeze({
            es: 'Ver sombras, daltonismo y guardar',
            en: 'Check Shadows, Accessibility & Save'
        }),
        summary: Object.freeze({
            es: 'Antes de terminar, revisa tu escena como un profesional: mírala en blanco y negro, compara dos ideas antes y después, y guarda una imagen.',
            en: 'Before wrapping up, check your lighting like a pro: view it in black & white, compare two versions side by side, and save an image.'
        }),
        unlockGuides: Object.freeze([
            Object.freeze({
                control: Object.freeze({
                    es: 'Medidor de luz y Exposición',
                    en: 'Light meter & Exposure'
                }),
                description: Object.freeze({
                    es: 'Muestra la diferencia entre la luz más fuerte y las sombras (Key:Fill) y te deja aclarar u oscurecer toda la imagen.',
                    en: 'Shows the gap between the strongest light and shadows (Key:Fill), and lets you brighten or darken the whole image.'
                }),
                values: Object.freeze({
                    es: 'Key:Fill (1:1 suave a 8:1 muy marcado), pasos de brillo (EV) y exposición de 0.50 a 2.00',
                    en: 'Key:Fill (1:1 soft to 8:1 dramatic), brightness steps (EV), and exposure 0.50 to 2.00'
                })
            }),
            Object.freeze({
                control: Object.freeze({
                    es: 'Blanco y negro (Mono), daltonismo, A↔B y Exportar',
                    en: 'Black & white (Mono), color blindness, A↔B & Export'
                }),
                description: Object.freeze({
                    es: 'Quita el color para ver solo luz y sombra, prueba cómo lo ven personas con daltonismo, compara dos estados (A↔B) y guarda tu trabajo.',
                    en: 'Strip color to check light and shadow alone, preview color-blind vision, swap two looks (A↔B), and save your result.'
                }),
                values: Object.freeze({
                    es: '5 vistas (Normal, Mono con tecla V o M y 3 tipos de daltonismo), comparar A↔B e imagen PNG (1280×860)',
                    en: '5 views (Normal, Mono via V or M, and 3 color-blind modes), A↔B swap, and 1280×860 PNG image'
                })
            })
        ]),
        tasks: Object.freeze([
            Object.freeze({
                id: 'check_mono_or_cvd',
                label: Object.freeze({
                    es: 'Mira la escena en blanco y negro o daltonismo',
                    en: 'Check the scene in black & white or color-blind view'
                }),
                hint: Object.freeze({
                    es: 'Toca el botón «Mono» (o pulsa V / M), o abre «Visión y Comparación».',
                    en: 'Click the “Mono” button (or press V / M), or open “Vision & Compare”.'
                })
            }),
            Object.freeze({
                id: 'compare_ab',
                label: Object.freeze({
                    es: 'Compara un «antes y después» (A ↔ B)',
                    en: 'Compare a before-and-after look (A ↔ B)'
                }),
                hint: Object.freeze({
                    es: 'Abre «Visión y Comparación», pulsa «Guardar A», cambia una luz y pulsa «Comparar A↔B».',
                    en: 'Open “Vision & Compare”, click “Store A”, tweak a light, and click “Compare A↔B”.'
                })
            }),
            Object.freeze({
                id: 'balanced_contrast',
                label: Object.freeze({
                    es: 'Logra sombras marcadas con dos o más luces',
                    en: 'Create clear shadow contrast with 2 or more lights'
                }),
                hint: Object.freeze({
                    es: 'Deja al menos 2 luces encendidas y una claramente más fuerte hasta ver Key:Fill en 2.0:1 o más.',
                    en: 'Keep at least 2 lights on with one clearly stronger until Key:Fill reads 2.0:1 or higher.'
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
