import { DEFAULT_LANGUAGE, normalizeLanguage } from './runtime.js';

const COPY = {
    es: {
        page: {
            title: 'ChromaLab — Laboratorio Virtual de Color e Iluminación',
            description:
                'Laboratorio virtual abierto para aprender teoría del color, armonía perceptual OKLCH e iluminación 3D, con un apartamento recorrible para practicar luz arquitectónica.'
        },
        header: {
            subtitle: 'Color e Iluminación 3D',
            badge: 'Lab Abierto',
            languageLabel: 'Idioma',
            helpTitle: 'Ayuda',
            helpAria: 'Mostrar ayuda',
            screenshotTitle: 'Exportar ficha de práctica',
            screenshotAria: 'Exportar ficha de práctica',
            apartmentTitle: 'Explorar el apartamento 3D',
            apartmentAria: 'Abrir el apartamento 3D',
            tutorTitle: 'Tutor formativo y autocrítica',
            tutorAria: 'Abrir tutor formativo',
            teachToggleAria: 'Alternar panel de lección',
            controlsToggleAria: 'Alternar panel de controles'
        },
        vision: {
            label: 'Simulación visual',
            normal: 'Normal',
            protanopia: 'Protanopia',
            deuteranopia: 'Deuteranopia',
            tritanopia: 'Tritanopia',
            monochrome: 'Mono'
        },
        sections: {
            goal: 'Tu Objetivo',
            observe: 'Qué Observar',
            practice: 'Práctica',
            capsule: 'Referentes y Cápsula',
            diagram: 'Rueda Cromática y Rig',
            lights: 'Luces en Escena',
            abCompare: 'Comparación A/B',
            harmony: 'Armonía Cromática',
            selectedLight: 'Luz Seleccionada',
            ambient: 'Ambiente',
            background: 'Fondo',
            custom: 'Personalizado',
            model: 'Modelo',
            controls: 'Controles',
            addLight: 'Agregar Luz',
            lessonTab: 'Lección',
            controlsTab: 'Controles'
        },
        a11y: {
            skipToMain: 'Saltar al espacio de trabajo',
            mainLandmark: 'Espacio de trabajo 3D',
            teachPanelLandmark: 'Panel de lección',
            controlsPanelLandmark: 'Panel de controles',
            lessonNavLandmark: 'Navegación de lecciones',
            progressLabel: 'Progreso de lecciones',
            difficultyLabel: 'Dificultad: {level} de 3'
        },
        abCompare: {
            groupLabel: 'Comparación instantánea A/B',
            save: 'Guardar A',
            saved: 'A guardado',
            compare: 'Comparar A↔B',
            viewingA: 'Viendo A',
            announceSaved: 'Estado A guardado',
            announceViewingA: 'Comparación A/B: mostrando estado A',
            announceViewingB: 'Comparación A/B: mostrando estado B'
        },
        lessonReset: {
            button: 'Restablecer luces',
            title: 'Restablecer luces, armonía, fondo y exposición de esta lección (Shift+R)',
            announce: 'Luces y parámetros de la lección restablecidos'
        },
        telemetry: {
            groupLabel: 'Telemetría del rig de iluminación',
            ratio: 'P/R',
            angle: 'Áng',
            temp: 'Temp',
            warmShort: 'C',
            coolShort: 'F',
            neutralShort: 'N',
            warmFull: 'Cálidas',
            coolFull: 'Frías',
            neutralFull: 'Neutras'
        },
        recommendedModel: {
            cta: 'Probar modelo: {model}'
        },
        diagram: {
            lockTitle: 'Bloquear ángulos de armonía',
            unlockTitle: 'Desbloquear matices individuales',
            locked: 'Bloqueado',
            unlocked: 'Libre',
            rigTitle: 'Posición superior Key / Fill / Rim',
            cameraLabel: 'CÁM'
        },
        harmony: {
            hue: 'Matiz base',
            saturation: 'Saturación',
            chroma: 'Croma',
            lightness: 'Luminosidad',
            syncBackdrop: 'Teñir fondo con armonía',
            types: {
                complementary: 'Complementarios',
                analogous: 'Análogos',
                triadic: 'Triádicos',
                split: 'Comp. dividido',
                tetradic: 'Tetrádicos',
                monochromatic: 'Monocromático'
            }
        },
        practice: {
            task: 'Tarea',
            output: 'Qué entregar'
        },
        capsule: {
            cinema: 'Cine y fotografía',
            caribbean: 'Gráfica popular y Caribe'
        },
        overview: {
            title: 'Sobre este laboratorio',
            description:
                'ChromaLab es un laboratorio virtual abierto y gratuito para cualquier escuela, docente o persona que aprende por su cuenta. Funciona en el navegador, sin cuentas ni servidores, y une un estudio 3D con el Apartamento 4A, un espacio doméstico recorrible.',
            points: [
                'Prueba armonías cromáticas y montajes de luz antes de llevarlos a tu set, aula o proyecto.',
                'En el Apartamento 4A, alterna zonas con interruptores de pared, cambia ambientes Kelvin y calibra tu mirada con el trío de esfera, cilindro y tarjeta gris.',
                'Comprueba cada decisión en Mono y con el simulador de daltonismo, y exporta fichas con HEX, HSL y OKLCH.'
            ]
        },
        buttons: {
            prev: 'Anterior',
            next: 'Siguiente',
            start: 'Comenzar'
        },
        tips: {
            drag: 'Arrastra para rotar la vista • Arrastra los puntos de luz en 3D o en la rueda'
        },
        onboarding: {
            title: 'ChromaLab',
            subtitle: 'Laboratorio Virtual Abierto de Color e Iluminación 3D',
            intro: 'Aprende teoría del color observando antes de nombrar: mira en 3D cómo la armonía, la temperatura y la dirección de la luz transforman lo que ves, y ponlo a prueba en el Apartamento 4A.',
            hint: 'Usa las flechas izquierda y derecha del teclado para cambiar de lección'
        },
        features: [{ label: '9 Lecciones' }, { label: 'HSL y OKLCH' }, { label: 'Acceso Abierto' }],
        loader: 'Preparando el laboratorio...',
        sandbox: {
            addSpot: 'Spot',
            addPoint: 'Puntual',
            addDirectional: 'Direccional',
            addRect: 'Softbox',
            addSpotTitle: 'Agregar una luz spot enfocada',
            addPointTitle: 'Agregar una luz puntual',
            addDirectionalTitle: 'Agregar una luz direccional',
            addRectTitle: 'Agregar un panel softbox',
            removeAria: 'Eliminar luz',
            removeVerb: 'Eliminar',
            dragHint: 'Arrastra en 3D'
        },
        controls: {
            dragIndicator: 'Ajusta matiz, saturación, posición y luminosidad',
            exposure: 'Exposición',
            closeTip: 'Cerrar sugerencia'
        },
        lightControls: {
            intensity: 'Intensidad',
            color: 'Color',
            posX: 'Pos X',
            posY: 'Altura Y',
            posZ: 'Pos Z',
            cone: 'Cono °',
            width: 'Ancho',
            height: 'Alto',
            reset: 'Resetear Posición',
            duplicate: 'Duplicar luz'
        },
        exportModal: {
            title: 'Exportar Ficha de Práctica',
            closeAria: 'Cerrar diálogo de exportación',
            authorLabel: 'Autoría o título del estudio (opcional)',
            authorPlaceholder: 'Ej. Estudio de retrato cálido-frío — Ana Pérez',
            justificationLabel: 'Justificación semiótica y cromática',
            justificationPlaceholder:
                'Explica por qué elegiste estos matices, ángulos de luz y contrastes para comunicar la atmósfera o emoción deseada...',
            includeCvd: 'Aplicar simulación visual activa en la captura 3D',
            cancel: 'Cancelar',
            download: 'Descargar Ficha (PNG)'
        },
        tutorModal: {
            title: 'Tutor Formativo (Opcional)',
            closeAria: 'Cerrar diálogo del tutor',
            intro: 'ChromaLab funciona al 100% sin claves ni servidor. Aquí tienes una autocrítica local basada en tu escena; si quieres diálogo con Gemini, pega tu propia clave (BYOK).',
            hypothesisLabel: 'Tu hipótesis visual o semiótica',
            hypothesisPlaceholder:
                'Ej. Busco una tensión fría-cálida donde la luz lateral marque distancia emocional...',
            byokToggle: 'Conectar clave propia de Gemini (opcional)',
            keyLabel: 'Clave API de Google AI Studio',
            keyPlaceholder: 'AIza...',
            rememberKey: 'Recordar en este dispositivo',
            clearKey: 'Borrar clave',
            offlineBtn: 'Actualizar autocrítica local',
            askBtn: 'Consultar Tutor Gemini'
        },
        shortcutsModal: {
            title: 'Atajos de Teclado',
            closeAria: 'Cerrar atajos de teclado',
            close: 'Cerrar',
            openAria: 'Abrir atajos de teclado',
            trigger: 'Atajos de teclado',
            studioHeading: 'Estudio',
            wheelHeading: 'Rueda Cromática y Rig',
            keys: {
                prevNext: 'Izq / Der',
                lessons: '1–9',
                resetCamera: 'R',
                resetLesson: 'Shift + R',
                mono: 'M',
                saveA: 'A',
                compareAb: 'B',
                openShortcuts: '?',
                escape: 'Esc',
                wheelNudge: 'Flechas',
                wheelCoarse: 'Shift + Flechas',
                wheelHomeEnd: 'Home / End',
                rigRadius: 'Alt + Arr/Abj · PgUp/PgDn'
            },
            desc: {
                prevNext: 'Cambiar de lección',
                lessons: 'Ir directamente a una lección',
                resetCamera: 'Restablecer órbita de cámara',
                resetLesson: 'Restablecer luces de la lección',
                mono: 'Alternar modo Mono (escala de grises)',
                saveA: 'Guardar instantánea A',
                compareAb: 'Comparar instantánea A↔B',
                openShortcuts: 'Mostrar atajos de teclado',
                escape: 'Cerrar diálogo o panel móvil',
                wheelNudge: 'Ajustar matiz o ángulo paso fino',
                wheelCoarse: 'Ajustar matiz o ángulo paso amplio',
                wheelHomeEnd: 'Ir al inicio o final (0° / 359°)',
                rigRadius: 'Acercar o alejar luz en el rig'
            }
        },
        practiceSheet: {
            title: 'ChromaLab — Ficha de Práctica',
            diagramHeading: 'Diagrama Cromático y Rig 3D',
            lightsHeading: 'Valores de Iluminación (HEX · HSL · OKLCH)',
            justificationHeading: 'Justificación Semiótica y Cromática',
            fallbackNote:
                'Sin nota escrita. Explica cómo la temperatura, armonía y dirección de las luces comunican la intención visual.',
            footer: 'ChromaLab — Laboratorio Virtual Abierto de Color e Iluminación · Licencia MIT',
            visionLabel: 'Visión',
            lightFallback: 'Luz',
            studyFallback: 'Estudio ChromaLab',
            offBadge: 'APAGADA',
            overflowMore: '+{count} más',
            ratioLabel: 'Principal/Relleno',
            backdropLabel: 'Fondo',
            angleLabel: 'Ángulo',
            positionLabel: 'Pos'
        },
        toast: {
            modelOfflineError:
                'Sin conexión: este modelo 3D aún no está en caché. Se mantiene el modelo anterior.',
            softboxOfflineError:
                'Sin conexión: el módulo de panel Softbox aún no está en caché. Conéctate una vez para activar su iluminación.'
        },
        footer: {
            by: 'Desarrollado por',
            for: 'Laboratorio abierto bajo licencia MIT'
        },
        goLabDescription:
            'Laboratorio virtual abierto de teoría del color e iluminación 3D, con estudio y apartamento recorrible.'
    },
    en: {
        page: {
            title: 'ChromaLab — Open 3D Color & Lighting Lab',
            description:
                'Open virtual laboratory for learning color theory, perceptual OKLCH harmony, and 3D lighting, with a walkable apartment for architectural lighting practice.'
        },
        header: {
            subtitle: '3D Color & Lighting',
            badge: 'Open Lab',
            languageLabel: 'Language',
            helpTitle: 'Help',
            helpAria: 'Show help',
            screenshotTitle: 'Export practice sheet',
            screenshotAria: 'Export practice sheet',
            apartmentTitle: 'Explore the 3D apartment',
            apartmentAria: 'Open the 3D apartment',
            tutorTitle: 'Formative tutor and self-critique',
            tutorAria: 'Open formative tutor',
            teachToggleAria: 'Toggle lesson panel',
            controlsToggleAria: 'Toggle controls panel'
        },
        vision: {
            label: 'Vision simulation',
            normal: 'Normal',
            protanopia: 'Protanopia',
            deuteranopia: 'Deuteranopia',
            tritanopia: 'Tritanopia',
            monochrome: 'Mono'
        },
        sections: {
            goal: 'Your Goal',
            observe: 'What to Observe',
            practice: 'Practice',
            capsule: 'References & Capsule',
            diagram: 'Color Wheel & Rig',
            lights: 'Lights in Scene',
            abCompare: 'A/B Compare',
            harmony: 'Color Harmony',
            selectedLight: 'Selected Light',
            ambient: 'Ambient',
            background: 'Background',
            custom: 'Custom',
            model: 'Model',
            controls: 'Controls',
            addLight: 'Add Light',
            lessonTab: 'Lesson',
            controlsTab: 'Controls'
        },
        a11y: {
            skipToMain: 'Skip to 3D workspace',
            mainLandmark: '3D workspace',
            teachPanelLandmark: 'Lesson panel',
            controlsPanelLandmark: 'Controls panel',
            lessonNavLandmark: 'Lesson navigation',
            progressLabel: 'Lesson progress',
            difficultyLabel: 'Difficulty: {level} of 3'
        },
        abCompare: {
            groupLabel: 'Instant A/B comparison',
            save: 'Save A',
            saved: 'A saved',
            compare: 'Compare A↔B',
            viewingA: 'Viewing A',
            announceSaved: 'State A saved',
            announceViewingA: 'A/B compare: showing state A',
            announceViewingB: 'A/B compare: showing state B'
        },
        lessonReset: {
            button: 'Reset lesson lights',
            title: 'Reset lights, harmony, backdrop, and exposure for this lesson (Shift+R)',
            announce: 'Lesson lights and parameters reset'
        },
        telemetry: {
            groupLabel: 'Lighting rig telemetry',
            ratio: 'K/F',
            angle: 'Ang',
            temp: 'Temp',
            warmShort: 'W',
            coolShort: 'C',
            neutralShort: 'N',
            warmFull: 'Warm',
            coolFull: 'Cool',
            neutralFull: 'Neutral'
        },
        recommendedModel: {
            cta: 'Try model: {model}'
        },
        diagram: {
            lockTitle: 'Lock harmony angles',
            unlockTitle: 'Unlock individual hues',
            locked: 'Locked',
            unlocked: 'Free',
            rigTitle: 'Top-down Key / Fill / Rim rig',
            cameraLabel: 'CAM'
        },
        harmony: {
            hue: 'Base Hue',
            saturation: 'Saturation',
            chroma: 'Chroma',
            lightness: 'Lightness',
            syncBackdrop: 'Tint backdrop with harmony',
            types: {
                complementary: 'Complementary',
                analogous: 'Analogous',
                triadic: 'Triadic',
                split: 'Split Comp.',
                tetradic: 'Tetradic',
                monochromatic: 'Monochromatic'
            }
        },
        practice: {
            task: 'Task',
            output: 'What to Produce'
        },
        capsule: {
            cinema: 'Cinema & Photography',
            caribbean: 'Caribbean & Popular Graphics'
        },
        overview: {
            title: 'About this lab',
            description:
                'ChromaLab is a free, open virtual lab for any school, educator, or independent learner. It runs in the browser with no accounts or servers, pairing a 3D studio with Apartment 4A, a walkable domestic space.',
            points: [
                'Test color harmonies and lighting rigs before taking them to a real set, classroom, or project.',
                'In Apartment 4A, flip wall switches, switch Kelvin moods, and calibrate your eye with the matte sphere, metal cylinder, and gray-card trio.',
                'Check every setup in Mono and CVD simulation, then export practice sheets with HEX, HSL, and OKLCH readouts.'
            ]
        },
        buttons: {
            prev: 'Previous',
            next: 'Next',
            start: 'Start'
        },
        tips: {
            drag: 'Drag to orbit the view • Drag light nodes in 3D or on the wheel'
        },
        onboarding: {
            title: 'ChromaLab',
            subtitle: 'Open Virtual 3D Color & Lighting Laboratory',
            intro: 'Learn color theory by observing before naming: see in 3D how harmony, color temperature, and light direction reshape what you see, then test it in Apartment 4A.',
            hint: 'Use the left and right arrow keys to switch lessons'
        },
        features: [{ label: '9 Lessons' }, { label: 'HSL & OKLCH' }, { label: 'Open Access' }],
        loader: 'Preparing the lab...',
        sandbox: {
            addSpot: 'Spot',
            addPoint: 'Point',
            addDirectional: 'Directional',
            addRect: 'Softbox',
            addSpotTitle: 'Add a focused spot light',
            addPointTitle: 'Add a point light',
            addDirectionalTitle: 'Add a directional light',
            addRectTitle: 'Add a softbox panel',
            removeAria: 'Remove light',
            removeVerb: 'Delete',
            dragHint: 'Drag in 3D'
        },
        controls: {
            dragIndicator: 'Adjust hue, saturation, position and lightness',
            exposure: 'Exposure',
            closeTip: 'Close tip'
        },
        lightControls: {
            intensity: 'Intensity',
            color: 'Color',
            posX: 'Position X',
            posY: 'Height Y',
            posZ: 'Position Z',
            cone: 'Cone °',
            width: 'Width',
            height: 'Height',
            reset: 'Reset Position',
            duplicate: 'Duplicate light'
        },
        exportModal: {
            title: 'Export Practice Sheet',
            closeAria: 'Close export dialog',
            authorLabel: 'Author or study title (optional)',
            authorPlaceholder: 'e.g. Warm-Cool Portrait Study — Alex Rivera',
            justificationLabel: 'Semiotic & Chromatic Justification',
            justificationPlaceholder:
                'Explain why you chose these hues, light angles, and contrast ratios to communicate the intended mood or meaning...',
            includeCvd: 'Apply active vision simulation to the 3D render',
            cancel: 'Cancel',
            download: 'Download Sheet (PNG)'
        },
        tutorModal: {
            title: 'Formative Tutor (Optional)',
            closeAria: 'Close tutor dialog',
            intro: 'ChromaLab works 100% keyless and offline. Below is a local self-critique derived from your rig; paste your own Gemini API key (BYOK) anytime for live dialogue.',
            hypothesisLabel: 'Your visual or semiotic hypothesis',
            hypothesisPlaceholder:
                'e.g. Looking for a warm-cool polarity where side lighting conveys emotional distance...',
            byokToggle: 'Connect your own Gemini API key (optional)',
            keyLabel: 'Google AI Studio API Key',
            keyPlaceholder: 'AIza...',
            rememberKey: 'Remember on this device',
            clearKey: 'Clear key',
            offlineBtn: 'Refresh local self-critique',
            askBtn: 'Ask Gemini Tutor'
        },
        shortcutsModal: {
            title: 'Keyboard Shortcuts',
            closeAria: 'Close keyboard shortcuts',
            close: 'Close',
            openAria: 'Open keyboard shortcuts',
            trigger: 'Keyboard shortcuts',
            studioHeading: 'Studio',
            wheelHeading: 'Color Wheel & Rig',
            keys: {
                prevNext: 'Left / Right',
                lessons: '1–9',
                resetCamera: 'R',
                resetLesson: 'Shift + R',
                mono: 'M',
                saveA: 'A',
                compareAb: 'B',
                openShortcuts: '?',
                escape: 'Esc',
                wheelNudge: 'Arrows',
                wheelCoarse: 'Shift + Arrows',
                wheelHomeEnd: 'Home / End',
                rigRadius: 'Alt + Up/Down · PgUp/PgDn'
            },
            desc: {
                prevNext: 'Switch lessons',
                lessons: 'Jump directly to a lesson',
                resetCamera: 'Reset camera orbit',
                resetLesson: 'Reset lesson lights',
                mono: 'Toggle Mono (grayscale) mode',
                saveA: 'Save snapshot A',
                compareAb: 'Compare snapshot A↔B',
                openShortcuts: 'Show keyboard shortcuts',
                escape: 'Close dialog or mobile drawer',
                wheelNudge: 'Nudge hue or light fine step',
                wheelCoarse: 'Move hue or light coarse step',
                wheelHomeEnd: 'Jump to start or end (0° / 359°)',
                rigRadius: 'Move rig light inward or outward'
            }
        },
        practiceSheet: {
            title: 'ChromaLab — Practice Sheet',
            diagramHeading: 'Color Harmony & 3D Rig',
            lightsHeading: 'Lighting Values (HEX · HSL · OKLCH)',
            justificationHeading: 'Semiotic & Chromatic Justification',
            fallbackNote:
                'No written note provided. Describe how light temperature, harmony, and angle communicate your visual intent.',
            footer: 'ChromaLab — Open Virtual Color & Lighting Laboratory · MIT License',
            visionLabel: 'Vision',
            lightFallback: 'Light',
            studyFallback: 'ChromaLab Study',
            offBadge: 'OFF',
            overflowMore: '+{count} more',
            ratioLabel: 'Key/Fill',
            backdropLabel: 'Backdrop',
            angleLabel: 'Angle',
            positionLabel: 'Pos'
        },
        toast: {
            modelOfflineError:
                'Offline: this 3D model is not cached yet. Keeping the previous model.',
            softboxOfflineError:
                'Offline: the Softbox panel module is not cached yet. Connect once to enable softbox lighting.'
        },
        footer: {
            by: 'Developed by',
            for: 'Open lab under the MIT License'
        },
        goLabDescription:
            'Open virtual laboratory for color theory and 3D lighting, with a studio and a walkable apartment.'
    }
};

const LIGHT_TYPE_LABELS = {
    es: {
        key: 'Principal',
        fill: 'Relleno',
        rim: 'Borde',
        back: 'Fondo',
        rect: 'Panel',
        spot: 'Spot',
        point: 'Puntual',
        directional: 'Direccional',
        light: 'Luz'
    },
    en: {
        key: 'Key',
        fill: 'Fill',
        rim: 'Rim',
        back: 'Back',
        rect: 'Panel',
        spot: 'Spot',
        point: 'Point',
        directional: 'Directional',
        light: 'Light'
    }
};

const SANDBOX_TYPE_LABELS = {
    es: {
        spot: 'Spot',
        point: 'Puntual',
        directional: 'Direccional',
        rect: 'Softbox',
        light: 'Luz'
    },
    en: {
        spot: 'Spot',
        point: 'Point',
        directional: 'Directional',
        rect: 'Softbox',
        light: 'Light'
    }
};

function lookup(source, path) {
    return String(path || '')
        .split('.')
        .reduce(
            (value, key) =>
                value && Object.prototype.hasOwnProperty.call(value, key) ? value[key] : undefined,
            source
        );
}

export function getAppCopy(lang = DEFAULT_LANGUAGE) {
    return COPY[normalizeLanguage(lang)] || COPY[DEFAULT_LANGUAGE];
}

export function getLightTypeLabel(lang, type) {
    const copy = LIGHT_TYPE_LABELS[normalizeLanguage(lang)] || LIGHT_TYPE_LABELS[DEFAULT_LANGUAGE];
    if (!type) return copy.light;
    const key = String(type).toLowerCase();
    return copy[key] || type;
}

export function getSandboxTypeLabel(lang, type) {
    const copy =
        SANDBOX_TYPE_LABELS[normalizeLanguage(lang)] || SANDBOX_TYPE_LABELS[DEFAULT_LANGUAGE];
    if (!type) return copy.light;
    const key = String(type).toLowerCase();
    return copy[key] || type;
}

export function applyStaticTranslations(lang = DEFAULT_LANGUAGE) {
    const normalized = normalizeLanguage(lang);
    const copy = getAppCopy(normalized);

    if (typeof document === 'undefined') return copy;

    document.documentElement.lang = normalized;

    const title = document.querySelector('title');
    if (title) title.textContent = copy.page.title;

    const description = document.querySelector('meta[name="description"]');
    if (description) description.setAttribute('content', copy.page.description);

    document.querySelectorAll('[data-i18n]').forEach((el) => {
        const text = lookup(copy, el.dataset.i18n);
        if (Array.isArray(text)) {
            el.textContent = text.join(' ');
        } else if (typeof text === 'string') {
            el.textContent = text;
        }
    });

    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
        const text = lookup(copy, el.dataset.i18nTitle);
        if (typeof text === 'string') el.title = text;
    });

    document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
        const text = lookup(copy, el.dataset.i18nAria);
        if (typeof text === 'string') el.setAttribute('aria-label', text);
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
        const text = lookup(copy, el.dataset.i18nPlaceholder);
        if (typeof text === 'string') el.setAttribute('placeholder', text);
    });

    return copy;
}

export function getGoLabDescription(lang = DEFAULT_LANGUAGE) {
    return getAppCopy(lang).goLabDescription;
}
