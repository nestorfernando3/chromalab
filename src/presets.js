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
            es: 'Entender las tres piezas básicas de cualquier color: qué color es (matiz), qué tan intenso se ve (saturación) y qué tan claro u oscuro es (valor).',
            en: 'Understand the three simple parts of any color: which color it is (hue), how strong it looks (saturation), and how light or dark it is (value).'
        },
        whatToObserve: {
            es: [
                'El matiz cambia la familia del color (rojo, azul, verde) sin volverlo más claro ni más oscuro en modo OKLCH.',
                'La saturación decide si un color se ve suave y grisáceo o vivo y puro.',
                'El valor (claridad) crea el volumen: sin contraste entre luz y sombra, las formas se ven planas aunque cambies de color.',
                'En el Apartamento 4A, prueba «Galería neutra 4000K» desde la Sala: la esfera mate muestra el color, la tarjeta gris muestra el brillo y el cilindro metálico refleja la fuerza de la luz.'
            ],
            en: [
                'Hue switches the color family (red, blue, green) without making it lighter or darker in OKLCH mode.',
                'Saturation controls whether a color looks soft and muted or vivid and pure.',
                'Value (lightness) creates depth: without light-and-shadow contrast, shapes look flat no matter which hue you pick.',
                'In Apartment 4A, try “Neutral Gallery 4000K” from the Living Room: the matte sphere shows the color, the gray card shows brightness, and the metal cylinder catches the light’s strength.'
            ]
        },
        practice: {
            task: {
                es: 'Mueve el matiz, la saturación y el brillo (prueba HSL y OKLCH) hasta crear un azul marino que mantenga sombras claras.',
                en: 'Adjust hue, saturation, and lightness (compare HSL and OKLCH) to build an ocean blue that keeps clear shadows.'
            },
            expectedOutput: {
                es: 'Una escena azul o cian viva, con sombras fáciles de distinguir en blanco y negro (Mono).',
                en: 'A vivid blue or cyan scene with shadows that still read clearly in black & white (Mono).'
            }
        },
        capsule: {
            summary: {
                es: 'Antes de combinar colores, separa tres preguntas simples: qué color es, qué tan vivo está y cuánta luz tiene.',
                en: 'Before mixing colors, separate three simple questions: which hue is it, how strong is it, and how bright is it.'
            },
            perceptualNote: {
                es: 'En HSL el amarillo y el azul al 50% engañan al ojo; OKLCH lo corrige para que el brillo que ves sea real.',
                en: 'In HSL, yellow and blue at 50% lightness trick the eye; OKLCH fixes that so perceived brightness stays honest.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'El Gran Hotel Budapest (Wes Anderson): mezcla colores suaves en las paredes con rojos fuertes en los uniformes para guiar la vista.',
                en: 'The Grand Budapest Hotel (Wes Anderson): pairs soft pastel walls with vivid red uniforms so the eye knows where to look.'
            },
            caribbean: {
                es: 'Los picós pintados a mano en Barranquilla y Cartagena: sus colores neón brillan tanto porque descansan sobre fondos oscuros o neutros.',
                en: 'Hand-painted picó sound systems in Barranquilla and Cartagena: their neon colors pop because they sit on muted or dark backgrounds.'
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
            es: 'Ver cómo dos colores opuestos en la rueda (como azul y naranja) crean el contraste más fuerte cuando uno manda y el otro acompaña.',
            en: 'See how two opposite colors on the wheel (like blue and orange) create strong contrast when one leads and the other supports.'
        },
        whatToObserve: {
            es: [
                'Dos colores opuestos se hacen resaltar mutuamente sin necesidad de subir los dos al máximo.',
                'La pareja azul–naranja funciona muy bien para separar piel o madera cálida de un fondo frío.',
                'Si ambos tienen exactamente la misma fuerza y brillo, compiten entre sí y cansan la vista.',
                'En el Apartamento 4A, apaga la Cocina y pon la Sala en 2700K con el Rig encendido: la esfera recoge el ámbar cálido mientras el cilindro metálico refleja el brillo frío.'
            ],
            en: [
                'Opposite colors make each other stand out without pushing both to 100% strength.',
                'Blue and orange cleanly separate warm skin or wood from a cool background.',
                'When both compete at equal strength and brightness, edges feel harsh and tiring.',
                'In Apartment 4A, switch off the Kitchen and set the Living Room to 2700K with the Rig on: the sphere catches warm amber while the metal cylinder picks up the cool highlight.'
            ]
        },
        practice: {
            task: {
                es: 'Gira el color base para elegir una pareja de opuestos y baja un poco la luz secundaria para que una domine.',
                en: 'Rotate the base hue to pick an opposite pair, then lower the secondary light so one clearly leads.'
            },
            expectedOutput: {
                es: 'Una escena con dos opuestos donde un color manda y el otro da un toque de acento en las sombras.',
                en: 'A scene with two opposite colors where one leads the mood and the other accents the shadows.'
            }
        },
        capsule: {
            summary: {
                es: 'Los colores opuestos funcionan mejor cuando uno lleva la voz principal y el otro responde suave.',
                en: 'Opposite colors work best when one takes the lead and the other answers softly.'
            },
            perceptualNote: {
                es: 'Si dos opuestos chocan con la misma fuerza se apagan hacia el gris; dejar uno más fuerte mantiene las sombras limpias.',
                en: 'When two opposites collide at equal strength they turn muddy gray; letting one dominate keeps shadows clean.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Blade Runner 2049 y Mad Max: Fury Road: usan azul frío y naranja cálido para despegar a los personajes del fondo.',
                en: 'Blade Runner 2049 and Mad Max: Fury Road: pair cool teal with warm amber to pull characters out from the background.'
            },
            caribbean: {
                es: 'Letreros de la gráfica picotera del Caribe colombiano: azul eléctrico y naranja vivo pensados para verse claros de noche.',
                en: 'Colombian Caribbean picó lettering pairing electric blue and bright orange so signs cut cleanly through night dances.'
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
            es: 'Usar colores vecinos en la rueda (como verde, agua y azul) para lograr un ambiente calmado, uniforme y envolvente.',
            en: 'Use neighboring colors on the wheel (like green, teal, and blue) to create a calm, smooth, unified mood.'
        },
        whatToObserve: {
            es: [
                'Los colores vecinos se parecen entre sí y se mezclan con suavidad, sin saltos bruscos.',
                'Como los tonos son cercanos, la dirección de la luz y las sombras hacen el trabajo de separar las formas.',
                'Funciona tanto en noches azules tranquilas como en interiores cálidos de ámbar y rojo.',
                'En el Apartamento 4A, prueba «Hogar cálido 2700K» y apaga el Estudio: los tonos vecinos se funden suavemente sobre la esfera mientras el cilindro marca un borde limpio.'
            ],
            en: [
                'Neighboring colors share a similar family, so they blend smoothly without sudden jumps.',
                'Because the hues are close, light direction and shadow contrast do the work of separating shapes.',
                'Works just as well for calm blue night scenes as for warm amber-and-red rooms.',
                'In Apartment 4A, pick “Warm Home 2700K” and turn off the Study Corner: warm tones blend gently over the sphere while the cylinder keeps a crisp highlight edge.'
            ]
        },
        practice: {
            task: {
                es: 'Elige un color base y mira cómo tres tonos vecinos bañan la escena. Mueve la luz de borde para despegar la silueta del fondo.',
                en: 'Pick a base hue and watch three neighboring tones wrap the scene. Move the rim light to separate the silhouette from the backdrop.'
            },
            expectedOutput: {
                es: 'Una escena suave y unificada donde los colores se mezclan bien pero los bordes siguen claros.',
                en: 'A cohesive scene where colors flow smoothly together while edges stay easy to read.'
            }
        },
        capsule: {
            summary: {
                es: 'Cuando todos los colores son vecinos, las sombras y la dirección de la luz crean el drama.',
                en: 'When colors stay close neighbors, shadows and light angle carry all the drama.'
            },
            perceptualNote: {
                es: 'Activa blanco y negro (Mono) para comprobar que la luz principal brille más que las sombras y la escena no se vea plana.',
                en: 'Check in black & white (Mono) that the main light is brighter than the shadows so the scene never looks flat.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Moonlight (azules y violetas nocturnos) e In the Mood for Love (ámbar, ocre y rojo cálido) crean climas íntimos con colores vecinos.',
                en: 'Moonlight (night blues and violets) and In the Mood for Love (warm amber, ochre, and red) build intimate moods with neighboring hues.'
            },
            caribbean: {
                es: 'El atardecer en las ciénagas del Caribe y la boca del Magdalena: el cielo pasa suavemente de coral tibio a azul profundo.',
                en: 'Dusk over Caribbean lagoons and the Magdalena river mouth: the sky glides smoothly from warm coral into deep blue.'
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
            es: 'Combinar tres colores repartidos en triángulo por la rueda para lograr escenas llenas de energía sin que se vean desordenadas.',
            en: 'Combine three colors spaced in a triangle around the wheel to create lively scenes without visual clutter.'
        },
        whatToObserve: {
            es: [
                'Son tres colores igual de separados en la rueda: dan mucha vida y contraste.',
                'El truco para que funcione es la regla 60–30–10: un color manda (60%), otro acompaña (30%) y el tercero es solo un toque (10%).',
                'Si los tres brillan con la misma fuerza, la escena se siente ruidosa y confusa.',
                'En el Apartamento 4A, reparte los tres colores entre Sala, Estudio y Cocina y baja dos de ellos: la tarjeta gris en la mesa te deja ver qué color manda.'
            ],
            en: [
                'Three evenly spaced colors around the wheel create vivid energy and contrast.',
                'The secret is the 60–30–10 rule: one color leads (60%), a second supports (30%), and the third is a small accent (10%).',
                'If all three shine at the same strength, the frame feels busy and noisy.',
                'In Apartment 4A, spread the three colors across Living, Study, and Kitchen and dim two of them: the gray card on the table shows which color leads.'
            ]
        },
        practice: {
            task: {
                es: 'Usa los tres colores de la tríada dejando uno fuerte como luz principal, otro suave en las sombras y el tercero solo en el borde.',
                en: 'Use all three triadic colors: make one strong as the main light, keep the second softer, and use the third only as an edge accent.'
            },
            expectedOutput: {
                es: 'Una escena alegre y colorida donde queda claro cuál es el color protagonista.',
                en: 'A lively, colorful scene where one lead color clearly anchors the frame.'
            }
        },
        capsule: {
            summary: {
                es: 'Tres colores al mismo volumen son ruido; con un protagonista claro (60–30–10) se ven geniales.',
                en: 'Three colors at full volume feel chaotic; with one clear lead (60–30–10) they click together.'
            },
            perceptualNote: {
                es: 'Pruébalo sobre el Bodegón o el Sólido OKLCH para ver cómo reaccionan los tres colores en superficies mate y brillantes.',
                en: 'Try this on the Still Life or OKLCH Solid to see how three hues behave on matte and glossy surfaces.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Suspiria (1977) y los carteles clásicos de la Bauhaus: usan tríos de azul, rojo y verde o amarillo para atrapar la mirada al instante.',
                en: 'Suspiria (1977) and classic Bauhaus posters use bold red, blue, and green or yellow triads to grab attention right away.'
            },
            caribbean: {
                es: 'Carteles picoteros del Caribe (amarillo, rojo y azul fuertes) y los vestidos multicolores del Carnaval de Barranquilla.',
                en: 'Caribbean picó hand-painted posters (bold yellow, red, and blue) and the vivid costumes of the Barranquilla Carnival.'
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
            es: 'Comprobar cómo un mismo gris o color parece más claro, más oscuro o de otro tono según el fondo que tiene alrededor.',
            en: 'See how the exact same gray or color looks lighter, darker, or tinted differently depending on the background around it.'
        },
        whatToObserve: {
            es: [
                'El ojo nunca ve un color solo: siempre lo compara con lo que está justo al lado.',
                'El mismo objeto parece más oscuro sobre un fondo muy claro y más brillante sobre un fondo oscuro.',
                'Activar blanco y negro (Mono) ayuda a notar esa diferencia de brillo sin distracciones de color.',
                'En el Apartamento 4A, cambia de «Galería neutra 4000K» a «Contraste cálido y frío»: la tarjeta gris no cambia, pero tus ojos la perciben distinta según la luz de atrás.'
            ],
            en: [
                'Your eye never reads a color alone; it always compares it against whatever sits next to it.',
                'The same subject looks darker on a bright background and brighter against a dark background.',
                'Switching to black & white (Mono) makes this brightness shift easy to spot without color distractions.',
                'In Apartment 4A, switch from “Neutral Gallery 4000K” to “Warm-Cool Split”: the gray card stays neutral, yet looks warmer or cooler depending on the light behind it.'
            ]
        },
        practice: {
            task: {
                es: 'Sin tocar la luz principal, cambia el fondo entre claro, oscuro y de color fuerte para ver cómo cambia el tono que percibes.',
                en: 'Without touching the main light, switch the background between light, dark, and vivid colors and watch how the center tone appears to shift.'
            },
            expectedOutput: {
                es: 'Una comparación clara de cómo el fondo hace que un mismo color se vea distinto.',
                en: 'A clear comparison showing how the surrounding background transforms the exact same color.'
            }
        },
        capsule: {
            summary: {
                es: 'Un color nunca trabaja solo: siempre cambia según los colores que lo rodean.',
                en: 'A color never works alone; it always shifts based on what surrounds it.'
            },
            perceptualNote: {
                es: 'Los modos de daltonismo (Protanopia, Deuteranopia, Tritanopia) te muestran si el objeto sigue separándose bien del fondo.',
                en: 'Color-blind previews (Protanopia, Deuteranopia, Tritanopia) show whether your subject still stands out from its background.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Los retratos de Rembrandt y películas en blanco y negro como Roma o Ida usan fondos oscuros para hacer brillar los rostros.',
                en: 'Rembrandt portraits and monochrome films like Roma and Ida use dark backgrounds to make faces glow.'
            },
            caribbean: {
                es: 'Una pared blanca en sombra al mediodía caribeño parece volverse azul o amarilla según el color de la casa vecina al sol.',
                en: 'A shaded white wall at Caribbean midday looks bluish or golden depending on the sunlit house right next to it.'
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
            es: 'Entender cómo el color comunica emociones e ideas según la historia, la cultura y desde dónde viene la luz.',
            en: 'Understand how color communicates moods and stories depending on culture, context, and where the light comes from.'
        },
        whatToObserve: {
            es: [
                'Ningún color significa siempre lo mismo: un rojo puede sentirse íntimo, festivo, elegante o como una alerta.',
                'La dirección de la luz cambia la emoción: un azul desde arriba se siente frío o clínico, pero entrando de lado se siente nostálgico.',
                'En el Apartamento 4A, prueba encender un cuarto a la vez: la misma luz se siente íntima en el sofá, seria en el escritorio o intensa en la cocina.'
            ],
            en: [
                'No color has one fixed meaning: red can feel cozy, festive, bold, or like an alarm.',
                'Light angle changes the mood: cyan from straight above feels clinical, while coming from the side feels wistful.',
                'In Apartment 4A, try lighting one room at a time: the same tone feels cozy by the sofa, focused at the desk, or alert over the kitchen island.'
            ]
        },
        practice: {
            task: {
                es: 'Elige una emoción concreta (misterio nocturno, calma de hogar o fiesta), ajusta las luces y explica en una frase por qué elegiste esos colores.',
                en: 'Pick a clear mood (night mystery, home calm, or street celebration), set up the lights, and write one sentence explaining your color choice.'
            },
            expectedOutput: {
                es: 'Una imagen PNG guardada con tus colores y una breve idea de la emoción que querías transmitir.',
                en: 'A saved PNG image with your chosen colors and a short note explaining the mood you aimed for.'
            }
        },
        capsule: {
            summary: {
                es: 'Un color suelto es solo luz; puesto sobre un lugar y una historia, cuenta emociones.',
                en: 'A color on its own is just light; placed in a room and a story, it carries emotion.'
            },
            perceptualNote: {
                es: 'Si usas el Tutor IA opcional, puedes pedirle opinión sobre si tus luces y ángulos transmiten la emoción que buscas.',
                en: 'With the optional AI Tutor, you can check whether your colors and light angles match the mood you want.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Paris, Texas (verde y rojo neón para mostrar distancia) e In the Mood for Love (rojo intenso para expresar nostalgia y deseo).',
                en: 'Paris, Texas (neon green and red for emotional distance) and In the Mood for Love (deep red for longing and nostalgia).'
            },
            caribbean: {
                es: 'Las verbenas y picós del Caribe: luces magenta, verde neón y fondos oscuros son sinónimo inmediato de música y fiesta callejera.',
                en: 'Caribbean verbenas and picó parties: neon magenta, acid green, and dark backdrops instantly signal neighborhood music and celebration.'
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
            es: 'Ver cómo los colores cálidos (que se sienten cercanos) y los fríos (que se sienten lejanos) crean profundidad en un espacio.',
            en: 'See how warm light (which feels close and inviting) and cool light (which feels airy and distant) create depth.'
        },
        whatToObserve: {
            es: [
                'Los tonos cálidos (como un bombillo de 2700K) acercan los objetos y dan sensación de abrigo.',
                'Los tonos fríos (como la luz de día 6500K) alejan el fondo y hacen que el lugar se sienta más amplio.',
                'Una luz blanca neutra en el borde ayuda a separar limpiamente la parte cálida de la fría.',
                'En el Apartamento 4A, compara «Hogar cálido 2700K», «Luz de día 6500K» y «Contraste cálido y frío»: mira cómo el cilindro refleja ambos tonos a la vez.'
            ],
            en: [
                'Warm light (like a 2700K home bulb) pulls objects visually closer and feels cozy.',
                'Cool light (like 6500K daylight) pushes backgrounds away and makes a room feel wider.',
                'A neutral white edge light cleanly separates warm highlights from cool shadows.',
                'In Apartment 4A, compare “Warm Home 2700K”, “Daylight 6500K”, and “Warm-Cool Split”: notice how the cylinder reflects both tones at once.'
            ]
        },
        practice: {
            task: {
                es: 'Intercambia la luz cálida y la fría, o pon en el Apartamento 4A el Estudio cálido (2700K) y la Cocina fría (6500K).',
                en: 'Swap the warm and cool lights, or in Apartment 4A set the Study Corner warm (2700K) and the Kitchen cool (6500K).'
            },
            expectedOutput: {
                es: 'Dos pruebas opuestas (ambiente cálido vs. ambiente frío) notando cómo cambia la sensación de cercanía.',
                en: 'Two opposite tests (warm mood vs. cool mood) showing how closeness and atmosphere shift.'
            }
        },
        capsule: {
            summary: {
                es: 'La temperatura de color no es solo un número: define si un lugar se siente cercano y cálido o amplio y fresco.',
                en: 'Color temperature is more than a number: it decides whether a room feels close and cozy or open and crisp.'
            },
            perceptualNote: {
                es: 'En fotografía real, mezclar lámparas cálidas dentro de casa con el azul del atardecer afuera crea profundidad natural.',
                en: 'In real photography, mixing warm indoor lamps with blue twilight outside creates natural depth.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Sicario y Blade Runner 2049: contrastan lámparas cálidas de interior con el azul frío de la noche y la lluvia.',
                en: 'Sicario and Blade Runner 2049: contrast warm indoor lamps against cool blue night air and rain.'
            },
            caribbean: {
                es: 'El atardecer azulado en el Caribe cuando empiezan a encenderse los bombillos cálidos de las terrazas y esquinas.',
                en: 'Blue Caribbean twilight just as warm amber porch bulbs and streetlamps flicker on across neighborhood corners.'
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
            es: 'Entender por qué algunos colores se ven más brillantes que otros (OKLCH) y comprobar que tu escena se entienda en blanco y negro (Mono) y con daltonismo.',
            en: 'See why some hues feel brighter than others (OKLCH) and verify that your lighting stays clear in black & white (Mono) and color-blind views.'
        },
        whatToObserve: {
            es: [
                'Las tres luces tienen exactamente el mismo brillo percibido (OKLCH 68%), aunque el amarillo y el azul se vean muy distintos: activa Mono (tecla M) para comprobarlo.',
                'Cuando un color muy intenso supera lo que una pantalla normal puede mostrar, aparece un aviso de ajuste sRGB.',
                'Un contraste que funciona en visión normal puede desaparecer con daltonismo: probar Mono y los tres modos te asegura que cualquiera entienda la escena.',
                'En el Apartamento 4A, pulsa 5 para acercarte a la mesa y toca Mono (M): la esfera y la tarjeta gris deben seguir diferenciándose bien sin color.'
            ],
            en: [
                'All three lights share the exact same perceived brightness (OKLCH 68%), even though yellow and blue look different—press M (Mono) to see for yourself.',
                'When a very vivid color goes beyond what a standard screen can show, a small sRGB limit badge appears.',
                'Contrast that looks obvious in normal vision can disappear for color-blind viewers—checking Mono and all three vision modes keeps scenes clear for everyone.',
                'In Apartment 4A, press 5 to frame the table and tap Mono (M): the sphere and gray card should still stand out clearly without color.'
            ]
        },
        practice: {
            task: {
                es: 'Prueba Mono (M), Deuteranopia y Tritanopia mientras ajustas el brillo de las luces hasta que las formas se distingan bien en todas las vistas.',
                en: 'Switch through Mono (M), Deuteranopia, and Tritanopia while adjusting light brightness until shapes stay clear in every view.'
            },
            expectedOutput: {
                es: 'Una escena donde las luces y sombras se entienden igual de bien en color, blanco y negro y simulación de daltonismo.',
                en: 'A scene where light and shadow stay easy to read across normal color, black & white, and color-blind views.'
            }
        },
        capsule: {
            summary: {
                es: 'El ojo humano ve el amarillo mucho más luminoso que el azul; OKLCH respeta cómo vemos de verdad.',
                en: 'Human eyes see yellow as much brighter than blue; OKLCH matches how we actually see brightness.'
            },
            perceptualNote: {
                es: 'Si tu escena se ve bien en blanco y negro (tecla M), casi seguro también funcionará bien en color y para personas con daltonismo.',
                en: 'If your scene reads clearly in black & white (press M), it will almost always work well in color and for color-blind viewers too.'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Fotografía de Roger Deakins (Skyfall, Blade Runner 2049) y cine en blanco y negro (Ida): escenas pensadas desde la luz y la sombra antes que el color.',
                en: 'Roger Deakins cinematography (Skyfall, Blade Runner 2049) and monochrome film (Ida): scenes built on light and shadow first so they work even without color.'
            },
            caribbean: {
                es: 'Letreros de buses y tiendas pintados a mano en el Caribe colombiano: amarillos, azules y trazos oscuros diseñados para leerse igual al mediodía o de noche.',
                en: 'Hand-painted bus signs and storefronts in the Colombian Caribbean: ochres, blues, and dark outlines made to stay readable at midday and at night.'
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
            es: 'Crear tu propia iluminación desde cero mezclando libremente colores, brillo, cuartos y ángulos.',
            en: 'Design your own lighting setup from scratch by freely mixing colors, brightness, rooms, and angles.'
        },
        whatToObserve: {
            es: [
                'Cada tipo de luz se comporta distinto: una luz amplia envuelve suave; un foco directo marca sombras nítidas.',
                'Antes de encender una luz nueva, pregúntate qué mejora que las anteriores no lograban.',
                'Pruébalo en blanco y negro (Mono) y daltonismo antes de guardar tu imagen final.',
                'En el Apartamento 4A, enciende y apaga cada cuarto para detectar luces que distraen y revisa el resultado en la mesa de centro.'
            ],
            en: [
                'Each light feels different: a wide soft light wraps gently, while a focused spot casts sharp shadows.',
                'Before turning on another light, ask what visual problem it solves that the existing lights could not.',
                'Check your finished setup in black & white (Mono) and color-blind views before saving.',
                'In Apartment 4A, toggle each room on and off to spot competing lamps and check the final look on the coffee table.'
            ]
        },
        practice: {
            task: {
                es: 'Arma una escena propia combinando al menos 3 luces y guarda una imagen PNG cuando te convenza el ambiente.',
                en: 'Build your own scene with at least 3 lights and save a PNG image once you love the mood.'
            },
            expectedOutput: {
                es: 'Una escena original con 3 o más luces, buenas sombras en blanco y negro y tu imagen guardada.',
                en: 'An original setup with 3 or more lights, clear black-and-white shadows, and your saved image.'
            }
        },
        capsule: {
            summary: {
                es: 'Iluminar bien no es encender todo al máximo: es elegir qué queda en sombra para que el color luzca.',
                en: 'Good lighting is not turning everything up to max; it is choosing what stays in shadow so color can shine.'
            },
            perceptualNote: {
                es: 'Fíjate siempre qué luz manda primero (principal), cuál suaviza las sombras (relleno) y cuál recorta el borde.',
                en: 'Always notice which light leads (key), which softens shadows (fill), and which outlines the edge (rim).'
            }
        },
        culturalReferences: {
            cinema: {
                es: 'Fallen Angels (Wong Kar-wai) y la fotografía moderna mezclan libremente lámparas cálidas de casa con luces de neón y focos suaves.',
                en: 'Fallen Angels (Wong Kar-wai) and modern editorial photography freely mix warm household bulbs with neon and soft panels.'
            },
            caribbean: {
                es: 'Las tarimas y verbenas del Caribe mezclan guirnaldas cálidas, reflectores de esquina y luces de colores sobre madera y tela.',
                en: 'Caribbean street stages and verbenas mix warm string bulbs, corner floods, and colored lights across painted wood and fabric.'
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
