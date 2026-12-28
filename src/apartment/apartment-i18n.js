import { DEFAULT_LANGUAGE, normalizeLanguage } from '../runtime.js';

const APARTMENT_COPY = {
    es: {
        page: {
            title: 'Apartamento 4A — Laboratorio Virtual de Color e Iluminación | ChromaLab',
            description:
                'Explora un apartamento 3D recorrible como laboratorio abierto de teoría del color, armonías e iluminación arquitectónica.'
        },
        header: {
            back: 'Estudio 3D',
            backShort: 'Estudio',
            title: '4A',
            subtitle: 'ChromaLab',
            renderActive: 'Render activo',
            renderIdle: 'En reposo (0% GPU)',
            touchToggle: 'Controles táctiles',
            touchToggleAria: 'Mostrar u ocultar controles táctiles',
            languageLabel: 'Idioma',
            resetShort: 'Reset',
            resetView: 'Reiniciar vista',
            resetViewAria: 'Volver al punto de vista de entrada y reiniciar la cámara'
        },
        hud: {
            skipToMain: 'Saltar al espacio 3D',
            canvasLabel: 'Vista 3D interactiva del Apartamento 4A',
            prompt: 'Haz clic para explorar en primera persona',
            move: 'moverse',
            sprint: 'correr',
            toggleSwitch: 'alternar luz',
            viewpointsHint: 'vistas',
            monoHint: 'mono',
            release: 'soltar cursor',
            loading: 'Construyendo el apartamento...',
            switchPrompt: 'Pulsa E o haz clic para alternar {zone}',
            switchPromptTouch: 'Toca para alternar {zone}'
        },
        touch: {
            moveLabel: 'Mover',
            lookLabel: 'Mirar',
            lookHint: 'Desliza para mirar'
        },
        panels: {
            teachTitle: 'Lecciones de Color',
            guidedTitle: 'Aventura del Color',
            controlsTitle: 'Zonas y Luces',
            guidedControlsTitle: 'Control de Luz',
            lessonTab: 'Lección',
            controlsTab: 'Zonas y Luces',
            guidedControlsTab: 'Luz',
            expandAria: 'Cambiar altura del panel',
            teachToggleAria: 'Colapsar o expandir panel de lecciones',
            controlsToggleAria: 'Colapsar o expandir panel de luces'
        },
        teach: {
            lessonLabel: 'Lección',
            lessonNavAria: 'Navegación de lecciones',
            prev: 'Anterior',
            next: 'Siguiente',
            goal: 'Objetivo',
            labCheckHeading: 'Lectura en vivo',
            observe: 'Qué observar',
            practice: 'Práctica guiada',
            task: 'Tarea',
            expected: 'Resultado esperado',
            palette: 'Paleta de la lección',
            capsuleHeading: 'Referentes y cápsula',
            cinemaRef: 'Cine y fotografía',
            caribbeanRef: 'Gráfica popular y Caribe',
            perceptualNote: 'Nota perceptual'
        },
        controls: {
            meter: {
                heading: 'Fotómetro en vivo',
                keyFill: 'Key : Fill',
                share: 'Prácticas / Rig',
                shareShort: 'Práct. / Rig',
                shareBarAria: 'Proporción de iluminancia prácticas frente a rig',
                cct: 'Mezcla CCT',
                cctShort: 'CCT',
                cctUniform: 'Uniforme',
                cctTint: 'Tinte / RGB',
                cctNonKelvin: 'Sin Kelvin fijo',
                cctZonesOff: 'Zonas apagadas',
                exposure: 'Exposición / Zonas',
                lightsCount: '{count} luces',
                contrast: {
                    dark: 'Sin luz',
                    single: 'Fuente única',
                    soft: 'Suave',
                    balanced: 'Equilibrado',
                    dramatic: 'Dramático',
                    high: 'Alto contraste'
                }
            },
            isolationHeading: 'Aislar fuentes',
            isolation: {
                all: 'Completa',
                rig: 'Solo Rig',
                practicals: 'Prácticas'
            },
            isolationTitles: {
                all: 'Escena completa (rig y prácticas)',
                rig: 'Solo Rig de estudio (silenciar prácticas)',
                practicals: 'Solo luces prácticas (silenciar rig)'
            },
            exposureLabel: 'Exposición',
            beginnerCardTitle: 'Luz del Apartamento',
            lightsHeading: 'Luces del espacio',
            zonesHeading: 'Zonas Prácticas',
            rigHeading: 'Rig de Estudio (Sala)',
            rigCompactHeading: 'Rig de estudio',
            rigOptions: 'Opciones del rig',
            rigToggle: 'Activar luces de lección',
            rigIntensity: 'Intensidad del rig',
            syncZones: 'Teñir zonas según lección',
            resetWarm: 'Restaurar luz cálida hogar',
            zoneEnabled: 'Encendida',
            zoneIntensity: 'Intensidad',
            zoneColor: 'Color / Calidez',
            zoneTune: 'Ajustar tono',
            warm2700: '2700K Cálida',
            neutral4000: '4000K Neutra',
            cool6500: '6500K Fría',
            moodHeading: 'Ambientes rápidos',
            moods: {
                cozy_2700k: 'Hogar cálido 2700K',
                gallery_4000k: 'Galería neutra 4000K',
                daylight_6500k: 'Luz de día 6500K',
                warm_cool_split: 'Contraste cálido y frío'
            },
            kelvinLabel: 'Temperatura de color (K)',
            kelvinLessonTint: 'Tinte de lección',
            kelvinCustom: 'Color personalizado',
            visionAccordion: 'Visión y Comparación',
            monoQuick: 'Mono',
            monoQuickAria: 'Alternar vista monocromática de luminancia (atajo M o V)',
            visionHeading: 'Simulación visual (CVD / Mono)',
            visionMonoTitle: 'Alternar luminancia Mono (atajo V o M)',
            vision: {
                normal: 'Normal',
                protanopia: 'Protanopia',
                deuteranopia: 'Deuteranopia',
                tritanopia: 'Tritanopia',
                monochrome: 'Mono'
            },
            abHeading: 'Comparar iluminación (A ↔ B)',
            abStore: 'Guardar A',
            abUpdate: 'Actualizar A',
            abCompare: 'Comparar A↔B',
            abCompareAria: 'Mostrar referencia de iluminación A',
            abViewingA: 'Viendo A (volver a B)',
            abShortBadge: 'Ref A',
            viewpointsHeading: 'Puntos de vista',
            viewpoints: {
                spawn: 'Entrada',
                living: 'Sala de estar',
                study: 'Rincón de estudio',
                kitchen: 'Cocina e isla',
                calibration: 'Trío de calibración'
            },
            exportAccordion: 'Exportar y Unity',
            unityTitle: 'Guardar imagen y archivo Unity',
            unityDesc:
                'Guarda una imagen PNG con tu escena y ajustes, o exporta e importa un archivo JSON para abrirlo en Unity.',
            exportSheetBtn: 'Exportar ficha PNG',
            exportSheetTitle: 'Exportar ficha fotométrica PNG (1280×860)',
            sheetExported: 'Ficha fotométrica PNG descargada.',
            sheetExportError: 'No se pudo exportar la ficha PNG. Inténtalo de nuevo.',
            unityExportBtn: 'Exportar preset JSON',
            unityImportBtn: 'Importar preset JSON',
            unityExported: 'Preset descargado. Ábrelo desde el proyecto Unity Apartment4A.',
            unityExportError: 'No se pudo exportar el preset para Unity. Inténtalo de nuevo.',
            unityImported: 'Preset importado. Iluminación y cámara aplicadas.',
            unityImportError:
                'No se pudo importar el preset JSON. Verifica que sea un archivo válido de Apartment4A.',
            unityImportTooLarge: 'El archivo JSON es demasiado grande (máximo 64 KiB).'
        },
        announcer: {
            lessonChanged: 'Lección {index} de {total}: {name}',
            moodChanged: 'Ambiente aplicado: {mood}',
            warmReset: 'Luz cálida hogar restaurada (2700K)',
            viewpointChanged: 'Punto de vista: {viewpoint}',
            cvdChanged: 'Simulación visual: {mode}',
            isolationChanged: 'Aislamiento de luz: {mode}',
            abStored: 'Referencia de iluminación A guardada',
            abShowingA: 'Mostrando referencia A',
            abShowingB: 'Mostrando estado actual B',
            zoneToggle: '{zone}: {state}',
            zoneOn: 'luz encendida',
            zoneOff: 'luz apagada'
        },
        sheet: {
            title: 'ChromaLab — Apartamento 4A',
            viewpoint: 'Vista',
            vision: 'Visión',
            rigHeading: 'Rig de Estudio',
            zonesHeading: 'Zonas Prácticas de Iluminación',
            on: 'ON',
            off: 'OFF',
            yes: 'Sí',
            no: 'No',
            isolation: 'Modo',
            syncZones: 'Tinte lección',
            footer: 'ChromaLab — Apartamento 4A · Laboratorio Virtual Abierto de Color e Iluminación · Licencia MIT'
        },
        zones: {
            living: {
                name: 'Sala de estar',
                desc: 'Lámpara de pie, tres focos empotrados y brillo de TV sobre la mesa de calibración'
            },
            study: {
                name: 'Rincón de estudio',
                desc: 'Lámpara de escritorio focalizada, monitor y foco de pizarra'
            },
            kitchen: {
                name: 'Cocina e isla',
                desc: 'Tira LED bajo alacenas, campana, foco de techo y colgantes sobre isla'
            }
        },
        progression: {
            modeToFull: 'Modo Completo',
            modeToGuided: 'Modo Guiado',
            modeToggleAria: 'Cambiar entre Modo Guiado y Modo Completo',
            resetBtn: 'Reiniciar',
            resetAria: 'Reiniciar el progreso del recorrido guiado al Nivel 1',
            stageStepperAria: 'Progresión de niveles de teoría del color',
            missionTitle: 'Tu reto',
            unlockGuideTitle: '¿Qué significan estos controles?',
            controlsGuideTitle: 'Guía rápida',
            nextStageBtn: 'Continuar al siguiente nivel',
            nextStageNumbered: 'Ir al Nivel {next}',
            enterFullBtn: 'Explorar Modo Completo',
            beginnerPowerAria: 'Encender o apagar las luces del apartamento',
            beginnerKelvinLabel: 'Calidez de la luz (K)',
            beginnerKelvinLow: 'Cálida · vela',
            beginnerKelvinHigh: 'Fría · cielo',
            beginnerIntensityLabel: 'Brillo de la luz (%)',
            beginnerIntensityLow: 'Oscuro',
            beginnerIntensityHigh: 'Muy fuerte',
            warmth2700: '2700K Cálida',
            warmth4000: '4000K Neutra',
            warmth6500: '6500K Fría',
            stageCounter: '{current} / {total}',
            stagePillLabel: 'Nivel {stage}',
            stageCompleted: 'Nivel {stage} completado',
            stageUnlocked: 'Nivel {stage} desbloqueado: {title}',
            modeChangedGuided: 'Modo Guiado activo: Nivel {stage}',
            modeChangedFull: 'Modo Completo activo: todos los controles visibles',
            progressionReset: 'Progreso reiniciado al Nivel 1 con luz neutra 4000K',
            missionProgress: '{done} / {total}',
            missionDone: '¡Listo!',
            focusViewBtn: 'Ir a vista: {viewpoint}',
            stageLockedAria: 'Nivel {stage} bloqueado: {title}',
            stageUnlockedAria: 'Nivel {stage}: {title}',
            stageCompletedAria: 'Nivel {stage} completado: {title}',
            valuesLabel: 'Escala',
            beginnerMixedHint: 'Mezcla',
            fullModeHint: 'Todos los controles desbloqueados'
        }
    },
    en: {
        page: {
            title: 'Apartment 4A — Open 3D Color & Lighting Lab | ChromaLab',
            description:
                'Walk through an interactive 3D apartment configured as an open virtual laboratory for color theory and architectural lighting.'
        },
        header: {
            back: '3D Studio',
            backShort: 'Studio',
            title: '4A',
            subtitle: 'ChromaLab',
            renderActive: 'Rendering',
            renderIdle: 'Idle (0% GPU)',
            touchToggle: 'Touch sticks',
            touchToggleAria: 'Toggle on-screen touch controls',
            languageLabel: 'Language',
            resetShort: 'Reset',
            resetView: 'Reset view',
            resetViewAria: 'Return to the entrance viewpoint and reset the camera'
        },
        hud: {
            skipToMain: 'Skip to 3D space',
            canvasLabel: 'Interactive 3D view of Apartment 4A',
            prompt: 'Click to explore in first person',
            move: 'move',
            sprint: 'sprint',
            toggleSwitch: 'toggle light',
            viewpointsHint: 'viewpoints',
            monoHint: 'mono',
            release: 'release cursor',
            loading: 'Building the apartment...',
            switchPrompt: 'Press E or click to toggle {zone}',
            switchPromptTouch: 'Tap to toggle {zone}'
        },
        touch: {
            moveLabel: 'Move',
            lookLabel: 'Look',
            lookHint: 'Drag to look around'
        },
        panels: {
            teachTitle: 'Color Lessons',
            guidedTitle: 'Color Journey',
            controlsTitle: 'Zones & Lights',
            guidedControlsTitle: 'Light Control',
            lessonTab: 'Lesson',
            controlsTab: 'Zones & Lights',
            guidedControlsTab: 'Light',
            expandAria: 'Cycle sheet snap height',
            teachToggleAria: 'Collapse or expand lessons panel',
            controlsToggleAria: 'Collapse or expand lighting panel'
        },
        teach: {
            lessonLabel: 'Lesson',
            lessonNavAria: 'Lesson navigation',
            prev: 'Previous',
            next: 'Next',
            goal: 'Goal',
            labCheckHeading: 'Live Lab Check',
            observe: 'What to observe',
            practice: 'Guided practice',
            task: 'Task',
            expected: 'Expected outcome',
            palette: 'Lesson palette',
            capsuleHeading: 'References & Capsule',
            cinemaRef: 'Cinema & Photography',
            caribbeanRef: 'Caribbean & Popular Graphics',
            perceptualNote: 'Perceptual note'
        },
        controls: {
            meter: {
                heading: 'Live Photometric Meter',
                keyFill: 'Key : Fill',
                share: 'Practicals / Rig',
                shareShort: 'Pract. / Rig',
                shareBarAria: 'Practical versus rig illuminance proportion',
                cct: 'CCT Mix',
                cctShort: 'CCT',
                cctUniform: 'Uniform',
                cctTint: 'Tint / RGB',
                cctNonKelvin: 'Non-Kelvin',
                cctZonesOff: 'Zones off',
                exposure: 'Exposure / Zones',
                lightsCount: '{count} lights',
                contrast: {
                    dark: 'Unlit',
                    single: 'Single source',
                    soft: 'Soft',
                    balanced: 'Balanced',
                    dramatic: 'Dramatic',
                    high: 'High contrast'
                }
            },
            isolationHeading: 'Isolate Sources',
            isolation: {
                all: 'Full',
                rig: 'Rig Only',
                practicals: 'Practicals'
            },
            isolationTitles: {
                all: 'Full scene (rig and practicals)',
                rig: 'Studio rig only (mute practicals)',
                practicals: 'Practical lights only (mute rig)'
            },
            exposureLabel: 'Exposure',
            beginnerCardTitle: 'Apartment Light',
            lightsHeading: 'Room Lights',
            zonesHeading: 'Practical Zones',
            rigHeading: 'Studio Rig (Living Area)',
            rigCompactHeading: 'Studio Rig',
            rigOptions: 'Rig options',
            rigToggle: 'Enable lesson studio rig',
            rigIntensity: 'Rig intensity',
            syncZones: 'Tint zones from lesson',
            resetWarm: 'Reset warm home lighting',
            zoneEnabled: 'Power',
            zoneIntensity: 'Intensity',
            zoneColor: 'Color / Warmth',
            zoneTune: 'Tune color',
            warm2700: '2700K Warm',
            neutral4000: '4000K Neutral',
            cool6500: '6500K Cool',
            moodHeading: 'Quick Moods',
            moods: {
                cozy_2700k: 'Warm Home 2700K',
                gallery_4000k: 'Neutral Gallery 4000K',
                daylight_6500k: 'Daylight 6500K',
                warm_cool_split: 'Warm-Cool Split'
            },
            kelvinLabel: 'Color temperature (K)',
            kelvinLessonTint: 'Lesson tint',
            kelvinCustom: 'Custom color',
            visionAccordion: 'Vision & Compare',
            monoQuick: 'Mono',
            monoQuickAria: 'Toggle monochrome luminance view (M or V shortcut)',
            visionHeading: 'Vision Simulation (CVD / Mono)',
            visionMonoTitle: 'Toggle Mono luminance view (V or M shortcut)',
            vision: {
                normal: 'Normal',
                protanopia: 'Protanopia',
                deuteranopia: 'Deuteranopia',
                tritanopia: 'Tritanopia',
                monochrome: 'Mono'
            },
            abHeading: 'Compare Lighting (A ↔ B)',
            abStore: 'Store A',
            abUpdate: 'Update A',
            abCompare: 'Compare A↔B',
            abCompareAria: 'Show lighting snapshot A',
            abViewingA: 'Viewing A (switch to B)',
            abShortBadge: 'Ref A',
            viewpointsHeading: 'Viewpoints',
            viewpoints: {
                spawn: 'Entrance',
                living: 'Living Room',
                study: 'Study Corner',
                kitchen: 'Kitchen & Island',
                calibration: 'Calibration Trio'
            },
            exportAccordion: 'Export & Unity',
            unityTitle: 'Save PNG & Unity file',
            unityDesc:
                'Save a PNG image of your scene and settings, or export and import a JSON file to open in Unity.',
            exportSheetBtn: 'Export PNG Sheet',
            exportSheetTitle: 'Export photometric PNG sheet (1280×860)',
            sheetExported: 'Photometric PNG sheet downloaded.',
            sheetExportError: 'Could not export the PNG sheet. Please try again.',
            unityExportBtn: 'Export JSON preset',
            unityImportBtn: 'Import JSON preset',
            unityExported: 'Preset downloaded. Open it from the Apartment4A Unity project.',
            unityExportError: 'Could not export the Unity preset. Please try again.',
            unityImported: 'Preset imported. Lighting and camera applied.',
            unityImportError:
                'Could not import the JSON preset. Verify that it is a valid Apartment4A file.',
            unityImportTooLarge: 'The JSON file is too large (64 KiB maximum).'
        },
        announcer: {
            lessonChanged: 'Lesson {index} of {total}: {name}',
            moodChanged: 'Lighting mood applied: {mood}',
            warmReset: 'Warm home lighting restored (2700K)',
            viewpointChanged: 'Viewpoint: {viewpoint}',
            cvdChanged: 'Vision simulation: {mode}',
            isolationChanged: 'Light isolation: {mode}',
            abStored: 'Lighting snapshot A stored',
            abShowingA: 'Showing snapshot A',
            abShowingB: 'Showing current state B',
            zoneToggle: '{zone}: {state}',
            zoneOn: 'on',
            zoneOff: 'off'
        },
        sheet: {
            title: 'ChromaLab — Apartment 4A',
            viewpoint: 'View',
            vision: 'Vision',
            rigHeading: 'Studio Rig',
            zonesHeading: 'Practical Lighting Zones',
            on: 'ON',
            off: 'OFF',
            yes: 'Yes',
            no: 'No',
            isolation: 'Mode',
            syncZones: 'Lesson tint',
            footer: 'ChromaLab — Apartment 4A · Open Virtual Color & Lighting Lab · MIT License'
        },
        zones: {
            living: {
                name: 'Living Room',
                desc: 'Floor lamp, three ceiling cans, and TV glow across the calibration table'
            },
            study: {
                name: 'Study Corner',
                desc: 'Articulated desk task spot, monitor glow, and whiteboard spot'
            },
            kitchen: {
                name: 'Kitchen & Island',
                desc: 'Under-cabinet LED strip, range hood, ceiling can, and island pendants'
            }
        },
        progression: {
            modeToFull: 'Full Mode',
            modeToGuided: 'Guided Mode',
            modeToggleAria: 'Switch between Guided Mode and Full Mode',
            resetBtn: 'Reset',
            resetAria: 'Reset guided progression back to Level 1',
            stageStepperAria: 'Color theory progression stages',
            missionTitle: 'Your challenge',
            unlockGuideTitle: 'What do these controls mean?',
            controlsGuideTitle: 'Quick guide',
            nextStageBtn: 'Continue to next level',
            nextStageNumbered: 'Go to Level {next}',
            enterFullBtn: 'Explore Full Mode',
            beginnerPowerAria: 'Toggle apartment lights on or off',
            beginnerKelvinLabel: 'Light warmth (K)',
            beginnerKelvinLow: 'Warm · candle',
            beginnerKelvinHigh: 'Cool · sky',
            beginnerIntensityLabel: 'Light brightness (%)',
            beginnerIntensityLow: 'Dark',
            beginnerIntensityHigh: 'Very bright',
            warmth2700: '2700K Warm',
            warmth4000: '4000K Neutral',
            warmth6500: '6500K Cool',
            stageCounter: '{current} / {total}',
            stagePillLabel: 'Level {stage}',
            stageCompleted: 'Level {stage} completed',
            stageUnlocked: 'Level {stage} unlocked: {title}',
            modeChangedGuided: 'Guided Mode active: Level {stage}',
            modeChangedFull: 'Full Mode active: all controls visible',
            progressionReset: 'Progression reset to Level 1 with neutral 4000K light',
            missionProgress: '{done} / {total}',
            missionDone: 'Done!',
            focusViewBtn: 'Go to view: {viewpoint}',
            stageLockedAria: 'Level {stage} locked: {title}',
            stageUnlockedAria: 'Level {stage}: {title}',
            stageCompletedAria: 'Level {stage} completed: {title}',
            valuesLabel: 'Range',
            beginnerMixedHint: 'Mixed',
            fullModeHint: 'All controls unlocked'
        }
    }
};

function lookup(source, path) {
    return String(path || '')
        .split('.')
        .reduce(
            (acc, key) =>
                acc && Object.prototype.hasOwnProperty.call(acc, key) ? acc[key] : undefined,
            source
        );
}

export function getApartmentCopy(lang = DEFAULT_LANGUAGE) {
    return APARTMENT_COPY[normalizeLanguage(lang)] || APARTMENT_COPY[DEFAULT_LANGUAGE];
}

export function getZoneLabel(zoneId, lang = DEFAULT_LANGUAGE) {
    const copy = getApartmentCopy(lang);
    return copy.zones[zoneId] || { name: zoneId, desc: '' };
}

export function applyApartmentTranslations(
    lang = DEFAULT_LANGUAGE,
    root = typeof document !== 'undefined' ? document : null
) {
    const normalized = normalizeLanguage(lang);
    const copy = getApartmentCopy(normalized);
    if (!root) return copy;

    if (root.documentElement) {
        root.documentElement.lang = normalized;
    }

    const titleEl = root.querySelector?.('title');
    if (titleEl) titleEl.textContent = copy.page.title;

    const descEl = root.querySelector?.('meta[name="description"]');
    if (descEl) descEl.setAttribute('content', copy.page.description);

    root.querySelectorAll?.('[data-i18n]').forEach((el) => {
        const val = lookup(copy, el.dataset.i18n);
        if (typeof val === 'string') el.textContent = val;
    });

    root.querySelectorAll?.('[data-i18n-title]').forEach((el) => {
        const val = lookup(copy, el.dataset.i18nTitle);
        if (typeof val === 'string') el.title = val;
    });

    root.querySelectorAll?.('[data-i18n-aria]').forEach((el) => {
        const val = lookup(copy, el.dataset.i18nAria);
        if (typeof val === 'string') el.setAttribute('aria-label', val);
    });

    return copy;
}
