// Presets de teoría del color — 9 lecciones
// ChromaLab — Néstor De León (MIT License)
// Each preset contains color theory metadata, bilingual pedagogical capsules,
// cultural/cinema references, and a lights array for the 3D scene.

import { DEFAULT_LANGUAGE, normalizeLanguage, localizeValue } from './runtime.js';

const presets = {
    hsv: {
        id: 'hsv',
        name: { es: 'Matiz, Saturación y Valor', en: 'Hue, Saturation and Value' },
        category: { es: 'Fundamentos', en: 'Fundamentals' },
        difficulty: 1,
        baseHue: 200,
        harmonyType: 'complementary',
        saturation: 0.75,
        lightness: 0.6,
        goal: {
            es: 'Comprender que cualquier color se puede describir con tres coordenadas: matiz (tono), saturación (pureza o croma) y valor (claridad u oscuridad).',
            en: 'Understand that any color can be described with three coordinates: hue (color family), saturation (purity or chroma), and value (lightness or darkness).'
        },
        whatToObserve: {
            es: [
                'El matiz recorre el espectro (rojo, verde, cian, violeta) sin alterar por sí solo el brillo relativo en OKLCH.',
                'La saturación o croma controla el tránsito desde un pigmento neutro hacia una luz pura.',
                'El valor decide el volumen escultórico: sin contraste de claridad, el rostro pierde relieve aunque cambie el matiz.',
                'En el Apartamento 4A, aplica Galería neutra 4000K desde el punto de vista Sala de estar: la esfera mate muestra matiz y croma, la tarjeta gris fija el valor y el cilindro cepillado delata la intensidad de la fuente.'
            ],
            en: [
                'Hue rotates around the spectrum (red, green, cyan, violet) without changing perceptual lightness in OKLCH.',
                'Saturation or chroma controls the transition from neutral gray to pure colored light.',
                'Value governs sculptural volume: without lightness contrast, a subject flattens even when hues shift.',
                'In Apartment 4A, apply Neutral Gallery 4000K from the Living Room viewpoint: the matte sphere shows hue and chroma, the gray card fixes value, and the brushed cylinder reveals source strength.'
            ]
        },
        practice: {
            task: {
                es: 'Ajusta matiz, saturación y valor en la rueda (prueba tanto HSL como OKLCH) hasta construir un azul oceánico que conserve volumen en las sombras.',
                en: 'Adjust hue, saturation, and value on the wheel (compare HSL and OKLCH) until you build an ocean blue that preserves shadow volume.'
            },
            expectedOutput: {
                es: 'Una escena azul o cian con saturación media-alta, contraste de valor legible en modo Mono y su lectura OKLCH anotada.',
                en: 'A blue or cyan scene with medium-high saturation, readable value separation in Mono mode, and recorded OKLCH coordinates.'
            }
        },
        capsule: {
            summary: {
                es: 'Antes de combinar colores, conviene separar qué hace el tono, qué tan puro llega al ojo y cuánta luz refleja.',
                en: 'Before combining colors, separate what the hue does, how pure it reaches the eye, and how much light it carries.'
            },
            perceptualNote: {
                es: 'En HSL un amarillo y un azul al 50% de luminosidad engañan a la vista; el modo OKLCH corrige esa asimetría para que el valor percibido sea honesto.',
                en: 'In HSL, yellow and blue at 50% lightness deceive the eye; OKLCH corrects that asymmetry so perceived value stays consistent.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'El Gran Hotel Budapest (Wes Anderson): escalas de saturación controlada entre pasteles arquitectónicos y rojos intensos; retrato clásico en estudio por zonas de valor.',
                en: 'The Grand Budapest Hotel (Wes Anderson): controlled saturation steps between architectural pastels and scarlet uniforms; classic studio zone portraiture.'
            },
            caribbean: {
                es: 'Bafles y tableros pintados a mano de la gráfica picotera en Barranquilla y Cartagena, donde el pigmento fluorescente necesita fondos apagados para sostener su brillo bajo el sol.',
                en: 'Hand-painted picó sound-system cabinets in Barranquilla and Cartagena, where fluorescent lettering relies on muted surrounding tones to hold brilliance under tropical sun.'
            }
        },
        lights: [
            {
                id: 'hsv-key',
                name: { es: 'Luz Principal', en: 'Key Light' },
                type: 'key',
                position: { x: 2.5, y: 3.2, z: 2.0 },
                intensity: 3.0,
                color: '#4cb3e6',
                role: {
                    es: 'Observa cómo cambia el color de la luz',
                    en: 'Observe how the light color changes'
                }
            },
            {
                id: 'hsv-fill',
                name: { es: 'Luz de Relleno', en: 'Fill Light' },
                type: 'fill',
                position: { x: -2.0, y: 2.2, z: 2.5 },
                intensity: 0.6,
                color: '#e67f4c',
                role: {
                    es: 'Luz secundaria con otro matiz',
                    en: 'Secondary light with another hue'
                }
            },
            {
                id: 'hsv-back',
                name: { es: 'Luz de Fondo', en: 'Background Light' },
                type: 'back',
                position: { x: 0, y: 2.8, z: -2.5 },
                intensity: 1.2,
                color: '#e67f4c',
                role: { es: 'Tinte de fondo', en: 'Backdrop tint' }
            }
        ]
    },
    complementary: {
        id: 'complementary',
        name: { es: 'Complementarios', en: 'Complementary' },
        category: { es: 'Armonía básica', en: 'Basic harmony' },
        difficulty: 1,
        baseHue: 200,
        harmonyType: 'complementary',
        saturation: 0.7,
        lightness: 0.6,
        goal: {
            es: 'Descubrir que dos colores opuestos en la rueda generan el máximo contraste y vibración visual cuando se dosifican con intención.',
            en: 'Discover that two opposite colors on the wheel create maximum contrast and visual vibration when dosed intentionally.'
        },
        whatToObserve: {
            es: [
                'Los opuestos se refuerzan sin necesidad de llevar ambos al 100% de intensidad.',
                'El cruce cian-naranja separa la piel cálida de un entorno frío con gran claridad narrativa.',
                'Cuando ambos compiten con igual fuerza e idéntico valor, el contorno vibra en exceso.',
                'Con el rig de lección encendido en el Apartamento 4A, apaga la Cocina e isla con su interruptor de pared y deja la sala en Hogar cálido 2700K: el cilindro cepillado devuelve el brillo frío del rig mientras la esfera mate recoge el ámbar de la lámpara de pie.'
            ],
            en: [
                'Opposite hues amplify each other without pushing both to 100% intensity.',
                'A cyan-orange pair cleanly separates warm skin tones from a cool environment.',
                'When both compete at equal strength and identical lightness, edges vibrate harshly.',
                'With the lesson rig on in Apartment 4A, switch off the Kitchen & Island at its wall switch and set the living room to Warm Home 2700K: the brushed cylinder catches the cool rig highlight while the matte sphere holds the floor lamp’s amber.'
            ]
        },
        practice: {
            task: {
                es: 'Gira el matiz base con el candado de armonía activo hasta encontrar una pareja complementaria equilibrada. Ajusta la intensidad del relleno frente a la luz principal.',
                en: 'Rotate the base hue with the harmony lock enabled until you find a balanced complementary pair. Adjust fill intensity relative to the key light.'
            },
            expectedOutput: {
                es: 'Una escena con dos opuestos donde uno domina el volumen y el segundo acentúa las sombras sin saturar la lectura.',
                en: 'A scene with two opposites where one leads the form and the second accents shadows without visual fatigue.'
            }
        },
        capsule: {
            summary: {
                es: 'El contraste complementario funciona mejor como conversación asimétrica que como grito simultáneo.',
                en: 'Complementary contrast works better as an asymmetric dialogue than as two colors shouting at equal volume.'
            },
            perceptualNote: {
                es: 'En el punto neutro entre dos opuestos la mezcla óptica tiende al gris; controlar la razón de intensidad evita sombras sucias.',
                en: 'Midway between two opposites, optical mixing shifts toward gray; controlling the key-to-fill ratio prevents muddy midtones.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Blade Runner 2049 (Roger Deakins) y Mad Max: Fury Road: contraste cian-ámbar que talla el volumen humano frente a atmósferas de neón o polvo.',
                en: 'Blade Runner 2049 (Roger Deakins) and Mad Max: Fury Road: teal-and-amber polarity carving human volume against neon haze or desert dust.'
            },
            caribbean: {
                es: 'Tipografía picotera clásica del Caribe colombiano: rótulos en azul eléctrico y naranja bermellón diseñados para cortar la penumbra del baile nocturno.',
                en: 'Classic Colombian Caribbean picó lettering pairing electric cyan and vermilion-orange to cut cleanly through open-air night dance floors.'
            }
        },
        lights: [
            {
                id: 'comp-key',
                name: { es: 'Luz Principal', en: 'Key Light' },
                type: 'key',
                position: { x: 2.5, y: 3.2, z: 2.0 },
                intensity: 3.2,
                color: '#52b1e0',
                role: { es: 'Color primario de la armonía', en: 'Primary harmony color' }
            },
            {
                id: 'comp-fill',
                name: { es: 'Luz de Relleno', en: 'Fill Light' },
                type: 'fill',
                position: { x: -2.0, y: 2.2, z: 2.5 },
                intensity: 0.6,
                color: '#e08152',
                role: { es: 'Color complementario', en: 'Complementary color' }
            },
            {
                id: 'comp-back',
                name: { es: 'Luz de Fondo', en: 'Background Light' },
                type: 'back',
                position: { x: 0, y: 2.8, z: -2.5 },
                intensity: 1.5,
                color: '#e08152',
                role: {
                    es: 'Fondo neutro para resaltar la armonía',
                    en: 'Neutral backdrop to highlight harmony'
                }
            }
        ]
    },
    analogous: {
        id: 'analogous',
        name: { es: 'Análogos', en: 'Analogous' },
        category: { es: 'Armonía básica', en: 'Basic harmony' },
        difficulty: 1,
        baseHue: 160,
        harmonyType: 'analogous',
        saturation: 0.6,
        lightness: 0.62,
        goal: {
            es: 'Construir una paleta con colores vecinos en la rueda para lograr continuidad atmosférica, calma o inmersión sensorial.',
            en: 'Build a palette with neighboring colors on the wheel to achieve atmospheric continuity, calm, or sensory immersion.'
        },
        whatToObserve: {
            es: [
                'Los matices vecinos comparten una familia espectral común y evitan saltos bruscos.',
                'La unidad cromática obliga a cuidar más la dirección de la luz para no perder separación entre sujeto y fondo.',
                'Funciona igual de bien en registros fríos nocturnos que en interiores ámbar y carmesí.',
                'En el Apartamento 4A, aplica Hogar cálido 2700K y apaga el Rincón de estudio desde su interruptor: los matices vecinos deben fundirse sobre la esfera mate sin bandas, dejando el brillo del cilindro como único borde nítido.'
            ],
            en: [
                'Neighboring hues share a spectral root, preventing abrupt chromatic jumps.',
                'High hue unity demands sharper light placement so the subject still separates from the backdrop.',
                'Works equally well in cool nocturnal palettes and warm amber-crimson interiors.',
                'In Apartment 4A, apply Warm Home 2700K and toggle off the Study Corner at its wall switch: neighboring warm hues blend across the matte sphere without banding, leaving the cylinder’s specular highlight as the only crisp edge.'
            ]
        },
        practice: {
            task: {
                es: 'Elige un matiz base y observa cómo los tres colores análogos envuelven el modelo. Mueve la luz de borde en el diagrama superior para despegar la silueta.',
                en: 'Pick a base hue and watch the three analogous hues wrap the model. Move the rim light in the top-down rig to separate the silhouette.'
            },
            expectedOutput: {
                es: 'Una escena cohesionada donde la luz principal, el relleno y el borde transitan sin ruptura de tono pero mantienen contorno legible.',
                en: 'A cohesive scene where key, fill, and rim transition smoothly in hue while keeping crisp edge separation.'
            }
        },
        capsule: {
            summary: {
                es: 'Cuando el color descansa en una vecindad estrecha, la geometría de la luz asume todo el peso dramático.',
                en: 'When color stays within a tight neighborhood, light direction carries the dramatic weight.'
            },
            perceptualNote: {
                es: 'Verifica en modo Mono que la luz principal y la de borde conserven distinta claridad, evitando que la armonía aplane la escena.',
                en: 'Check in Mono mode that key and rim lights hold distinct luminance so harmony never flattens depth.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Moonlight (Barry Jenkins): azules, cianes y violetas nocturnos sobre la piel; In the Mood for Love (Wong Kar-wai): gradación análoga de ámbar, ocre y rojo.',
                en: 'Moonlight (Barry Jenkins): nocturnal blue, cyan, and violet tones bathing skin; In the Mood for Love (Wong Kar-wai): analogous amber, ochre, and crimson warmth.'
            },
            caribbean: {
                es: 'Crepúsculo sobre la desembocadura del Magdalena y las ciénagas costeras: transición continua de coral tibio a índigo húmedo antes de que enciendan los faroles.',
                en: 'Dusk over the Magdalena river mouth and coastal lagoons: a seamless gradient from warm coral to humid indigo just before streetlamps ignite.'
            }
        },
        lights: [
            {
                id: 'ana-key',
                name: { es: 'Luz Principal', en: 'Key Light' },
                type: 'key',
                position: { x: 2.5, y: 3.2, z: 2.0 },
                intensity: 2.8,
                color: '#64d877',
                role: { es: 'Color análogo 1', en: 'Analogous color 1' }
            },
            {
                id: 'ana-fill',
                name: { es: 'Luz de Relleno', en: 'Fill Light' },
                type: 'fill',
                position: { x: -2.0, y: 2.2, z: 2.5 },
                intensity: 0.7,
                color: '#64d8b1',
                role: { es: 'Color análogo 2', en: 'Analogous color 2' }
            },
            {
                id: 'ana-rim',
                name: { es: 'Luz de Borde', en: 'Rim Light' },
                type: 'rim',
                position: { x: -2.0, y: 3.2, z: -1.5 },
                intensity: 1.5,
                color: '#64c5d8',
                role: { es: 'Color análogo 3', en: 'Analogous color 3' }
            }
        ]
    },
    triadic: {
        id: 'triadic',
        name: { es: 'Triádicos en carteles', en: 'Triadic in Posters' },
        category: { es: 'Aplicación cultural', en: 'Cultural application' },
        difficulty: 2,
        baseHue: 220,
        harmonyType: 'triadic',
        saturation: 0.75,
        lightness: 0.6,
        goal: {
            es: 'Reconocer cómo la gráfica callejera, los carteles y el cine teatral usan armonías triádicas para captar atención sin caer en el caos.',
            en: 'Recognize how street graphics, posters, and theatrical cinema use triadic harmonies to command attention without visual chaos.'
        },
        whatToObserve: {
            es: [
                'Tres vértices equidistantes (120 grados) cubren toda la rueda cromática con tensión equilibrada.',
                'La regla práctica es jerarquizar: un matiz dominante (~60%), uno secundario (~30%) y un acento incisivo (~10%).',
                'Al desbloquear el candado en la rueda puedes probar micro-desvíos sin perder la estructura triádica.',
                'En el Apartamento 4A, reparte los tres matices de la tríada entre sala, estudio y cocina y recorre los cuatro puntos de vista: una sola zona debe gobernar, como el amarillo cromo en una placa de picó; la tarjeta gris de la mesa confirma qué matiz domina el 60-30-10.'
            ],
            en: [
                'Three equidistant vertices (120 degrees) span the full wheel with balanced tension.',
                'Hierarchy makes the triad readable: one dominant hue (~60%), one secondary (~30%), and one crisp accent (~10%).',
                'Unlocking the wheel lets you nudge one accent hue while preserving the underlying triadic structure.',
                'In Apartment 4A, spread the triad’s three hues across living room, study, and kitchen and visit all four viewpoints: one zone must lead, and the coffee-table gray card confirms which hue governs the 60-30-10 balance.'
            ]
        },
        practice: {
            task: {
                es: 'Asigna los tres matices triádicos a la escena: uno dominante en la luz principal, otro moderado en el relleno y el tercero como filo de borde.',
                en: 'Assign the three triadic hues to the rig: one dominant key, one restrained fill, and the third as a grazing rim accent.'
            },
            expectedOutput: {
                es: 'Una composición vibrante pero jerárquica donde un matiz gobierna la lectura y los otros dos funcionan como contrapunto.',
                en: 'A vibrant yet hierarchical composition where one hue governs the frame and the other two act as counterpoint.'
            }
        },
        capsule: {
            summary: {
                es: 'Una tríada sin jerarquía es ruido; con proporción 60-30-10 se vuelve arquitectura visual.',
                en: 'A triad without hierarchy becomes noise; with a 60-30-10 balance it turns into visual architecture.'
            },
            perceptualNote: {
                es: 'Prueba esta lección sobre el Sólido OKLCH o el Bodegón de Estudio para ver cómo se comportan tres primarios sobre superficies mate y metálicas.',
                en: 'Test this lesson on the OKLCH Solid or Studio Still Life to see how three primaries behave across matte and metallic surfaces.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Suspiria (1977, Dario Argento) con geles saturados de azul, rojo y verde esmeralda, junto a la tradición serigráfica de carteles Bauhaus y suizos.',
                en: 'Suspiria (1977, Dario Argento) with saturated cobalt, crimson, and emerald gels alongside Bauhaus and Swiss silkscreen poster design.'
            },
            caribbean: {
                es: 'Carteles y placas picoteras del Caribe (amarillo cromo, rojo bermellón y azul ultramar) junto a la policromía textil del Carnaval de Barranquilla.',
                en: 'Caribbean picó hand-lettered boards (chrome yellow, vermilion red, and ultramarine blue) alongside Barranquilla Carnival textile polychromy.'
            }
        },
        lights: [
            {
                id: 'tri-key',
                name: { es: 'Luz Principal', en: 'Key Light' },
                type: 'key',
                position: { x: 2.5, y: 3.2, z: 2.0 },
                intensity: 3.0,
                color: '#4c80e6',
                role: {
                    es: 'Color triádico 1 (dominante)',
                    en: 'Triadic color 1 (dominant)'
                }
            },
            {
                id: 'tri-fill',
                name: { es: 'Luz de Relleno', en: 'Fill Light' },
                type: 'fill',
                position: { x: -2.0, y: 2.2, z: 2.5 },
                intensity: 0.6,
                color: '#e64c7f',
                role: { es: 'Color triádico 2 (acento)', en: 'Triadic color 2 (accent)' }
            },
            {
                id: 'tri-rim',
                name: { es: 'Luz de Contraste', en: 'Contrast Light' },
                type: 'rim',
                position: { x: -2.0, y: 3.2, z: -1.5 },
                intensity: 1.8,
                color: '#7fe64c',
                role: {
                    es: 'Color triádico 3 (contraste)',
                    en: 'Triadic color 3 (contrast)'
                }
            }
        ]
    },
    contrast: {
        id: 'contrast',
        name: { es: 'Contraste simultáneo', en: 'Simultaneous Contrast' },
        category: { es: 'Percepción visual', en: 'Visual perception' },
        difficulty: 2,
        baseHue: 0,
        harmonyType: 'complementary',
        saturation: 0.0,
        lightness: 0.5,
        goal: {
            es: 'Experimentar cómo un mismo tono o gris cambia de claridad y tinte aparente según el fondo que lo rodea (ley de Chevreul).',
            en: "Experience how the exact same tone or gray shifts in apparent lightness and hue depending on its surrounding background (Chevreul's law of simultaneous contrast)."
        },
        whatToObserve: {
            es: [
                'El ojo nunca mide un color aislado: siempre calcula diferencias respecto a su vecindad inmediata.',
                'Un mismo rostro neutro parece más sombrío sobre fondo claro y más luminoso sobre fondo nocturno.',
                'La simulación Mono permite aislar el contraste de luminancia antes de volver a introducir tinte.',
                'En el Apartamento 4A, pasa de Galería neutra 4000K a Contraste cálido y frío sin tocar el rig: la tarjeta gris conserva su valor físico, pero parece entibiarse o enfriarse según la zona que brilla detrás.'
            ],
            en: [
                'The eye never reads a color in isolation; it computes contrast relative to its immediate surround.',
                'The same neutral subject looks darker against a bright backdrop and brighter against a dark backdrop.',
                'Mono mode isolates luminance contrast before reintroducing chromatic tint.',
                'In Apartment 4A, switch from Neutral Gallery 4000K to Warm-Cool Split without touching the rig: the gray card keeps its physical value yet reads warmer or cooler depending on the zone glowing behind it.'
            ]
        },
        practice: {
            task: {
                es: 'Sin tocar la intensidad de la luz principal, alterna el color de fondo entre claro, oscuro y saturado. Observa cómo cambia la temperatura percibida de la piel neutra.',
                en: 'Without touching key-light intensity, toggle the backdrop between bright, dark, and saturated swatches. Observe how neutral skin tones appear to shift.'
            },
            expectedOutput: {
                es: 'Una ficha comparativa o anotación precisa sobre cómo el entorno transforma la lectura de un mismo valor central.',
                en: 'A practice sheet or concise note explaining how surround luminance and hue reshape the central tone.'
            }
        },
        capsule: {
            summary: {
                es: 'El color no vive dentro del objeto ni de la lámpara: ocurre en la frontera con lo que lo rodea.',
                en: 'Color does not live inside the object or the lamp alone; it happens along the border with whatever surrounds it.'
            },
            perceptualNote: {
                es: 'El simulador de daltonismo (Protanopia, Deuteranopia, Tritanopia) revela si tu figura sigue despegándose del fondo cuando se reduce la señal cromática.',
                en: 'The CVD simulator (Protanopia, Deuteranopia, Tritanopia) reveals whether your subject still separates from the backdrop when hue cues diminish.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Claroscuro de Rembrandt en el retrato de estudio y fotografía en plata gelatina (Ida, Roma), donde el peso del fondo define la presencia del rostro.',
                en: 'Rembrandt chiaroscuro portraiture and silver-gelatin monochrome cinematography (Ida, Roma), where backdrop density dictates facial presence.'
            },
            caribbean: {
                es: 'Mediodía caribeño frente al umbral en sombra de una casa esquinera: la cal neutra de la pared parece virar al azul o al ocre según la fachada vecina.',
                en: 'Tropical midday glare beside the shaded doorway of a corner house: neutral limewash shifts cool or ochre depending on the sunlit facade beside it.'
            }
        },
        lights: [
            {
                id: 'con-key',
                name: { es: 'Luz Neutra', en: 'Neutral Light' },
                type: 'key',
                position: { x: 2.8, y: 3.8, z: 1.4 },
                intensity: 3.0,
                color: '#ffffff',
                role: {
                    es: 'Luz blanca neutra de referencia',
                    en: 'Neutral white reference light'
                }
            },
            {
                id: 'con-fill',
                name: { es: 'Luz de Relleno', en: 'Fill Light' },
                type: 'fill',
                position: { x: -2.2, y: 1.4, z: 2.2 },
                intensity: 0.3,
                color: '#8888ff',
                role: { es: 'Luz fría para contraste', en: 'Cool light for contrast' }
            },
            {
                id: 'con-rim',
                name: { es: 'Luz de Borde', en: 'Rim Light' },
                type: 'rim',
                position: { x: -1.6, y: 3.5, z: -2.2 },
                intensity: 2.0,
                color: '#ffaa44',
                role: { es: 'Luz cálida para contraste', en: 'Warm light for contrast' }
            }
        ]
    },
    semiotics: {
        id: 'semiotics',
        name: { es: 'Color en cine y publicidad', en: 'Color in Film and Advertising' },
        category: { es: 'Semiótica', en: 'Semiotics' },
        difficulty: 2,
        baseHue: 0,
        harmonyType: 'analogous',
        saturation: 0.8,
        lightness: 0.45,
        goal: {
            es: 'Analizar cómo el color funciona como signo cultural situado: qué afectos, tensiones o códigos comunica según el montaje y el contexto.',
            en: 'Analyze how color operates as a situated cultural sign: which moods, tensions, or codes it conveys depending on framing and context.'
        },
        whatToObserve: {
            es: [
                'Ningún color tiene un significado universal fijo: un rojo puede evocar intimidad, alarma, fiesta popular o poder institucional.',
                'La dirección de la luz modifica el signo: el mismo cian cenital que suena clínico se vuelve melancólico cuando entra rasante por una ventana.',
                'En el Apartamento 4A, lleva el mismo matiz de la sala al estudio y a la cocina usando los interruptores de pared y anota cómo cambia su sentido: intimidad junto al sofá, concentración en el escritorio, alerta bajo los colgantes de la isla.'
            ],
            en: [
                'No color carries one fixed universal meaning: red can evoke intimacy, alarm, street celebration, or institutional power.',
                'Light angle reshapes the sign: the same cyan feels clinical overhead yet melancholic when grazing from a side window.',
                'In Apartment 4A, carry the same hue from living room to study and kitchen via the wall switches and note how its meaning shifts: intimacy by the sofa, focus at the desk, alertness under the island pendants.'
            ]
        },
        practice: {
            task: {
                es: 'Elige un estado narrativo concreto (desconfianza nocturna, nostalgia doméstica o euforia festiva), construye el rig y redáctale una justificación semiótica en la ficha de práctica.',
                en: 'Pick a concrete narrative state (nocturnal tension, domestic nostalgia, or festive euphoria), build the rig, and write a semiotic justification in the practice sheet.'
            },
            expectedOutput: {
                es: 'Ficha PNG exportada con valores HEX/HSL/OKLCH y una justificación breve que conecte matiz, ángulo de luz y sentido cultural.',
                en: 'Exported PNG sheet with HEX/HSL/OKLCH readouts and a short justification linking hue, light angle, and cultural meaning.'
            }
        },
        capsule: {
            summary: {
                es: 'Un matiz aislado es física; puesto en relación con un rostro, una sombra y una memoria cultural se vuelve discurso.',
                en: 'An isolated hue is physics; placed across a face, a shadow, and cultural memory, it becomes discourse.'
            },
            perceptualNote: {
                es: 'Si activas el Tutor IA (opcional, con tu propia clave) puedes contrastar tu hipótesis semiótica frente a los ángulos y coordenadas OKLCH reales de tu escena.',
                en: 'If you enable the optional BYOK AI Tutor, you can test your semiotic hypothesis against your scene’s actual rig angles and OKLCH values.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Paris, Texas (Wim Wenders / Robby Müller): verde fluorescente y rojo neón marcando distancia afectiva; In the Mood for Love: rojo saturado como deseo contenido.',
                en: 'Paris, Texas (Wim Wenders / Robby Müller): fluorescent emerald and neon red framing emotional distance; In the Mood for Love: saturated crimson as restrained longing.'
            },
            caribbean: {
                es: 'Estética de verbenas y picós del Caribe: magenta neón, verde ácido y negro profundo funcionando como código de estatus sonoro, calle y celebración nocturna.',
                en: 'Caribbean verbena and picó aesthetics: neon magenta, acid green, and deep black operating as codes of neighborhood sound power and nocturnal celebration.'
            }
        },
        lights: [
            {
                id: 'sem-key',
                name: { es: 'Luz Emocional', en: 'Emotional Light' },
                type: 'key',
                position: { x: 3.6, y: 2.1, z: 0.6 },
                intensity: 3.0,
                color: '#ffcccc',
                role: {
                    es: 'Color emocional dominante',
                    en: 'Dominant emotional color'
                }
            },
            {
                id: 'sem-fill',
                name: { es: 'Luz de Soporte', en: 'Support Light' },
                type: 'fill',
                position: { x: -2.6, y: 1.8, z: 1.8 },
                intensity: 0.8,
                color: '#ccddff',
                role: {
                    es: 'Color de soporte narrativo',
                    en: 'Narrative support color'
                }
            },
            {
                id: 'sem-rim',
                name: { es: 'Luz de Ambiente', en: 'Ambient Light' },
                type: 'rim',
                position: { x: -2.4, y: 3.4, z: -2.6 },
                intensity: 1.5,
                color: '#ffeecc',
                role: { es: 'Color ambiental', en: 'Ambient color' }
            }
        ]
    },
    temperature: {
        id: 'temperature',
        name: { es: 'Temperatura y atmósfera', en: 'Temperature and Atmosphere' },
        category: { es: 'Emocional', en: 'Emotional' },
        difficulty: 2,
        baseHue: 33,
        harmonyType: 'complementary',
        saturation: 0.65,
        lightness: 0.5,
        goal: {
            es: 'Distinguir cómo la temperatura de color (cálidos que avanzan y envuelven frente a fríos que retroceden y despejan) construye profundidad espacial.',
            en: 'Distinguish how color temperature (advancing warm light vs. receding cool light) builds spatial depth and atmosphere.'
        },
        whatToObserve: {
            es: [
                'Los tonos cálidos (ámbar, tungsteno 2700K) tienden a acercar el plano iluminado al espectador.',
                'Los tonos fríos (cielo abierto, 6500K) empujan las sombras y el fondo hacia atrás, ampliando la profundidad.',
                'Mantener una luz de borde neutra o cruzada aclara la transición entre zona cálida y sombra fría.',
                'Desde el punto de vista Sala de estar en el Apartamento 4A, compara Hogar cálido 2700K con Luz de día 6500K y activa Contraste cálido y frío: la esfera muestra el cambio difuso, la tarjeta gris mide el desvío respecto al neutro y el cilindro separa fuentes cálidas y frías en brillos distintos.'
            ],
            en: [
                'Warm hues (amber, 2700K tungsten) pull the lit plane toward the viewer.',
                'Cool hues (open-sky daylight, 6500K) push shadows and backgrounds backward, expanding perceived depth.',
                'A neutral or counter-temperature rim light clarifies the boundary between warm key and cool shadow.',
                'From the Living Room viewpoint in Apartment 4A, compare Warm Home 2700K against Daylight 6500K, then apply Warm-Cool Split: the sphere reveals the diffuse shift, the gray card tracks deviation from neutral, and the cylinder splits warm and cool lamps into distinct highlights.'
            ]
        },
        practice: {
            task: {
                es: 'Invierte los papeles entre la luz principal cálida y el relleno frío, o compara en el Apartamento 4A el Rincón de estudio a 2700K frente a la Cocina e isla a 6500K.',
                en: 'Swap roles between the warm key and cool fill, or compare in Apartment 4A the Study Corner at 2700K against the Kitchen & Island at 6500K.'
            },
            expectedOutput: {
                es: 'Dos capturas opuestas (interior cálido frente a atmósfera fría) explicando qué cambia en la sensación de cercanía y reposo.',
                en: 'Two contrasting captures (warm interior vs. cool atmosphere) explaining how proximity and mood shift.'
            }
        },
        capsule: {
            summary: {
                es: 'La temperatura no es solo termómetro físico: es la distancia afectiva entre el primer plano y el aire que lo envuelve.',
                en: 'Color temperature is not mere Kelvin math; it measures the emotional distance between foreground skin and surrounding air.'
            },
            perceptualNote: {
                es: 'En fotografía real, mezclar tungsteno cálido con cielo azul de hora mágica produce separación cromática sin necesidad de filtros artificiales.',
                en: 'In real cinematography, mixing warm tungsten with blue-hour skylight yields natural chromatic separation without heavy post-grading.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Sicario y Blade Runner 2049: interior de tungsteno cálido o sodio frente al azul frío de la lluvia y la intemperie nocturna.',
                en: 'Sicario and Blade Runner 2049: motivated tungsten or sodium-amber interiors staged against cold blue rain and dusk exteriors.'
            },
            caribbean: {
                es: 'Brisa azulada del atardecer costeño chocando contra bombillos de sodio y lámparas cálidas de terrazas y esquinas de barrio.',
                en: 'Cool coastal twilight breeze colliding with warm sodium-vapor streetlamps and amber porch bulbs across Caribbean corners.'
            }
        },
        lights: [
            {
                id: 'temp-key',
                name: { es: 'Luz Cálida', en: 'Warm Light' },
                type: 'key',
                position: { x: 2.5, y: 3.2, z: 2.0 },
                intensity: 2.8,
                color: '#ffd4a0',
                role: { es: 'Luz cálida que avanza', en: 'Warm advancing light' }
            },
            {
                id: 'temp-fill',
                name: { es: 'Luz Fría', en: 'Cool Light' },
                type: 'fill',
                position: { x: -2.0, y: 2.2, z: 2.5 },
                intensity: 0.5,
                color: '#a0c8ff',
                role: { es: 'Luz fría que retrocede', en: 'Cool receding light' }
            },
            {
                id: 'temp-rim',
                name: { es: 'Luz de Contraste', en: 'Contrast Light' },
                type: 'rim',
                position: { x: -2.0, y: 3.2, z: -1.5 },
                intensity: 1.5,
                color: '#ffffff',
                role: {
                    es: 'Luz neutra de separación',
                    en: 'Neutral separation light'
                }
            }
        ]
    },
    perceptual: {
        id: 'perceptual',
        name: {
            es: 'Luminancia OKLCH y daltonismo',
            en: 'OKLCH Lightness & Color Vision'
        },
        category: {
            es: 'Percepción y accesibilidad',
            en: 'Perception & accessibility'
        },
        difficulty: 2,
        defaultColorSpace: 'oklch',
        harmonyType: 'split',
        baseHue: 105,
        oklchLightness: 0.68,
        chroma: 0.16,
        recommendedModel: 'oklch_solid',
        saturation: 0.75,
        lightness: 0.58,
        goal: {
            es: 'Dominar la luminosidad perceptual en OKLCH, leer en vivo los límites de gama sRGB y verificar que el volumen y la jerarquía sobrevivan en escala de grises (Mono) y bajo simulación de daltonismo (CVD).',
            en: 'Master perceptual lightness in OKLCH, read live sRGB gamut limits, and verify that sculptural form and visual hierarchy survive grayscale (Mono) and color-vision-deficiency (CVD) simulation.'
        },
        whatToObserve: {
            es: [
                'Las tres luces comparten exactamente la misma luminosidad perceptual (L = 68% en OKLCH), aunque en HSL el amarillo (#a69c00) declare 33% y el azul (#4c99f8) declare 64%: al activar Mono (tecla M), el contraste depende de la intensidad y el ángulo, no de un engaño del selector.',
                'Al pedir croma C = 0.16, el amarillo en 105° alcanza el borde del volumen sRGB y activa la insignia de recorte (sRGB · C 0.14), mientras el azul (255°) y el magenta (315°) permanecen dentro de gama.',
                'Bajo Deuteranopia y Protanopia el amarillo y el azul conservan distancia tonal, mientras que bajo Tritanopia la lectura cambia por completo: probar los tres filtros evita jerarquías que dependen de un solo par cromático.',
                'En el Apartamento 4A, pulsa 5 para encuadrar el Trío de calibración y alterna Mono con la tecla M: la esfera mate debe sostener el volumen y la tarjeta gris despegarse del fondo incluso sin información de matiz.'
            ],
            en: [
                'All three lights share the exact same perceptual lightness (OKLCH L = 68%), even though HSL reports 33% for yellow (#a69c00) and 64% for blue (#4c99f8): toggling Mono (M key) proves that separation comes from lamp intensity and angle rather than a flawed picker scale.',
                'At target chroma C = 0.16, the 105° yellow hits the sRGB gamut boundary and triggers the live clipping badge (sRGB · C 0.14), while the 255° blue and 315° magenta stay cleanly in gamut.',
                'Under Deuteranopia and Protanopia the yellow-blue axis stays readable, whereas Tritanopia collapses that contrast: checking all three CVD filters prevents hierarchies that rely on one fragile hue pair.',
                'In Apartment 4A, press 5 to frame the Calibration Trio and toggle Mono with M: the matte sphere should keep sculptural roll-off and the gray card should separate from the room even with hue removed.'
            ]
        },
        practice: {
            task: {
                es: 'Carga el Sólido OKLCH (botón recomendado), observa la insignia de recorte sRGB en la muestra amarilla (#a69c00) y alterna Mono (M), Deuteranopia y Tritanopia mientras ajustas la intensidad de relleno o la separación angular hasta sostener un volumen claro en todos los modos.',
                en: 'Load the OKLCH Solid (recommended model pill), inspect the live sRGB clipping badge on the yellow swatch (#a69c00), and cycle Mono (M), Deuteranopia, and Tritanopia while tuning fill intensity or rig angle until sculptural form holds across every view.'
            },
            expectedOutput: {
                es: 'Una ficha PNG verificada en Mono y CVD donde la jerarquía Key/Fill se sostiene por luminancia y dirección, anotando qué tono recortó gama en sRGB y qué ajuste corrigió la lectura.',
                en: 'An exported PNG practice sheet verified in Mono and CVD where Key/Fill hierarchy holds by luminance and angle, noting which swatch clipped sRGB gamut and which rig adjustment preserved readability.'
            }
        },
        capsule: {
            summary: {
                es: 'Igual luminosidad en HSL es una ficción geométrica; igual L en OKLCH respeta cómo responde la retina y deja al descubierto qué colores caben realmente en una pantalla sRGB.',
                en: 'Equal HSL lightness is a geometric fiction; equal OKLCH L matches retinal response and exposes which high-chroma hues actually fit inside an sRGB display.'
            },
            perceptualNote: {
                es: 'Si dos luces comparten L = 0.68 y tienen intensidades casi iguales, la escena puede parecer vibrante en color normal y desplomarse al pulsar M (Mono): separa primero luminancia y ángulo, y después elige el matiz.',
                en: 'When two lights share L = 0.68 at nearly equal intensity, a frame can look vivid in normal vision yet flatten the instant you press M (Mono): solve luminance and angle first, then refine hue.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Dirección de fotografía de Roger Deakins (Skyfall, Blade Runner 2049) y el cine en blanco y negro de precisión tonal (Ida, The Lighthouse): escenas diseñadas desde el valor luminoso para que el encuadre funcione incluso sin color.',
                en: 'Roger Deakins cinematography (Skyfall, Blade Runner 2049) and precision monochrome cinema (Ida, The Lighthouse): frames built from luminance architecture so every beat still reads with color stripped away.'
            },
            caribbean: {
                es: 'Rotulación urbana, buses de ruta y señalética artesanal del Caribe colombiano: amarillos ocre, azules cobalto y trazos oscuros pensados para seguir siendo legibles tanto bajo el resplandor blanco del mediodía como en la penumbra nocturna.',
                en: 'Colombian Caribbean street lettering, bus signage, and hand-painted storefront graphics: ochre yellows, cobalt blues, and dark contours engineered to stay legible under midday glare and nightfall alike.'
            }
        },
        lights: [
            {
                id: 'perc-key',
                name: { es: 'Luz Principal (OKLCH 105°)', en: 'Key Light (OKLCH 105°)' },
                type: 'key',
                position: { x: 2.4, y: 3.1, z: 2.0 },
                intensity: 2.8,
                color: '#a69c00',
                role: {
                    es: 'Amarillo perceptual L=0.68 con recorte sRGB visible (C 0.14)',
                    en: 'Perceptual yellow L=0.68 demonstrating live sRGB gamut clipping (C 0.14)'
                }
            },
            {
                id: 'perc-fill',
                name: { es: 'Luz de Relleno (OKLCH 255°)', en: 'Fill Light (OKLCH 255°)' },
                type: 'fill',
                position: { x: -2.2, y: 2.2, z: 2.3 },
                intensity: 1.0,
                color: '#4c99f8',
                role: {
                    es: 'Azul complementario dividido a igual L=0.68 dentro de gama sRGB',
                    en: 'Split-complementary blue at equal L=0.68 inside sRGB gamut'
                }
            },
            {
                id: 'perc-rim',
                name: { es: 'Luz de Borde (OKLCH 315°)', en: 'Rim Light (OKLCH 315°)' },
                type: 'rim',
                position: { x: -1.8, y: 3.1, z: -1.8 },
                intensity: 1.6,
                color: '#bd76db',
                role: {
                    es: 'Magenta de separación en L=0.68; comprueba su silueta en Mono y CVD',
                    en: 'Separation magenta at L=0.68; test its silhouette in Mono and CVD'
                }
            }
        ]
    },
    sandbox: {
        id: 'sandbox',
        name: { es: 'Paleta Creativa', en: 'Creative Palette' },
        category: { es: 'Sandbox', en: 'Sandbox' },
        difficulty: 3,
        isSandbox: true,
        baseHue: 180,
        harmonyType: 'complementary',
        saturation: 0.6,
        lightness: 0.5,
        goal: {
            es: 'Diseñar un esquema de iluminación propio combinando tipos de fuentes (spot, point, direccional, softbox), armonías OKLCH y ángulos de cámara.',
            en: 'Design an original lighting rig by combining source types (spot, point, directional, softbox), OKLCH harmonies, and camera angles.'
        },
        whatToObserve: {
            es: [
                'Cada fuente aporta un carácter distinto: el softbox envuelve la piel, mientras el spot recorta sombras duras.',
                'Antes de agregar la cuarta luz, pregunta qué problema visual resuelve que las tres anteriores no podían.',
                'Valida tu boceto final en Mono y bajo simulación CVD antes de exportarlo como ficha de estudio.',
                'Antes de dar por cerrado un montaje, trasládalo al Apartamento 4A: elige el ambiente Kelvin más cercano, alterna cada zona en su interruptor para detectar lámparas que compiten con tu clave y verifica el trío (forma en la esfera, especular en el cilindro, balance en la tarjeta gris). La exportación a Unity es opcional.'
            ],
            en: [
                'Each source shapes form differently: a softbox wraps gently while a spot carves crisp shadow edges.',
                'Before adding a fourth light, ask which visual problem it solves that three lights could not.',
                'Validate your final rig in Mono and CVD simulation before exporting your studio practice sheet.',
                'Before finalizing a setup, test it in Apartment 4A: select the closest Kelvin mood, toggle each zone at its wall switch to spot competing practicals, and check the calibration trio (form on the sphere, speculars on the cylinder, balance on the gray card). Unity export is optional.'
            ]
        },
        practice: {
            task: {
                es: 'Construye un montaje libre con al menos 3 luces (combina una fuente suave y una puntual o spot), elige un modelo (prueba el Bodegón de Estudio) y documenta tu decisión cromática.',
                en: 'Build a custom rig with at least 3 lights (pair a softbox with a spot or point), pick a subject (try the Studio Still Life), and document your chromatic decision.'
            },
            expectedOutput: {
                es: 'Una puesta en escena original con al menos 3 fuentes activas, lectura coherente en escala de grises y ficha de práctica exportada.',
                en: 'An original 3+ light setup with coherent grayscale value hierarchy and an exported practice sheet.'
            }
        },
        capsule: {
            summary: {
                es: 'Iluminar no es llenar el espacio de focos; es decidir qué merece quedar en sombra para que el color hable.',
                en: 'Lighting is not flooding a stage with lamps; it is deciding what stays in shadow so color can speak.'
            },
            perceptualNote: {
                es: 'Usa el esquema superior Key / Fill / Rim para documentar ángulos replicables luego en un set real con difusores y geles.',
                en: 'Use the top-down Key / Fill / Rim diagram to record angles you can later reproduce on a physical set with diffusers and gels.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Fallen Angels (Wong Kar-wai / Christopher Doyle) y fotografía editorial contemporánea con mezclas deliberadas de tungsteno, neón y paneles suaves.',
                en: 'Fallen Angels (Wong Kar-wai / Christopher Doyle) and contemporary editorial lighting mixing tungsten, neon, and soft panels.'
            },
            caribbean: {
                es: 'Iluminación híbrida de verbena y tarima popular caribeña: guirnaldas cálidas, reflectores halógenos de esquina y halos fluorescentes sobre tela o madera pintada.',
                en: 'Hybrid Caribbean verbena street-stage lighting: warm string bulbs, corner halogen floods, and fluorescent halos bouncing off painted timber and fabric.'
            }
        },
        lights: [
            {
                id: 'sb-ambient',
                name: { es: 'Luz Ambiente', en: 'Ambient Light' },
                type: 'fill',
                position: { x: 0, y: 3.0, z: 2.0 },
                intensity: 1.0,
                color: '#ffffff',
                role: {
                    es: 'Luz base para comenzar. Agrega más fuentes desde la barra Sandbox.',
                    en: 'Base light to start with. Add sources from the Sandbox bar.'
                }
            }
        ]
    }
};

function localizeLight(light, lang) {
    return {
        ...light,
        name: localizeValue(light.name, lang, { preserveUnknown: true }),
        role: localizeValue(light.role, lang, { preserveUnknown: true })
    };
}

function localizeCapsule(capsule, lang) {
    if (!capsule || typeof capsule !== 'object') return null;
    return {
        summary: localizeValue(capsule.summary, lang, { preserveUnknown: true }),
        perceptualNote: localizeValue(capsule.perceptualNote, lang, { preserveUnknown: true })
    };
}

function localizeCulturalReferences(refs, lang) {
    if (!refs || typeof refs !== 'object') return null;
    return {
        cinema: localizeValue(refs.cinema, lang, { preserveUnknown: true }),
        caribbean: localizeValue(refs.caribbean, lang, { preserveUnknown: true })
    };
}

export function localizePreset(preset, lang = DEFAULT_LANGUAGE) {
    const normalized = normalizeLanguage(lang);
    const observations = Array.isArray(preset.whatToObserve)
        ? preset.whatToObserve
        : preset.whatToObserve?.[normalized] ||
          preset.whatToObserve?.[DEFAULT_LANGUAGE] ||
          preset.whatToObserve?.en ||
          preset.whatToObserve?.es ||
          [];
    return {
        ...preset,
        name: localizeValue(preset.name, normalized, { preserveUnknown: true }),
        category: localizeValue(preset.category, normalized, { preserveUnknown: true }),
        goal: localizeValue(preset.goal, normalized, { preserveUnknown: true }),
        whatToObserve: observations.map((item) =>
            localizeValue(item, normalized, { preserveUnknown: true })
        ),
        practice: {
            task: localizeValue(preset.practice?.task, normalized, { preserveUnknown: true }),
            expectedOutput: localizeValue(preset.practice?.expectedOutput, normalized, {
                preserveUnknown: true
            })
        },
        capsule: localizeCapsule(preset.capsule, normalized),
        culturalReferences: localizeCulturalReferences(preset.culturalReferences, normalized),
        lights: (preset.lights || []).map((light) => localizeLight(light, normalized))
    };
}

export function getPresetNames() {
    return Object.keys(presets);
}

export function getPreset(name, lang = null) {
    const preset = presets[name] || presets.hsv;
    return lang ? localizePreset(preset, lang) : preset;
}

export function getAllPresets(lang = null) {
    const values = Object.values(presets);
    return lang ? values.map((preset) => localizePreset(preset, lang)) : values;
}
