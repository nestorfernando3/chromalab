/**
 * Configuración del Apartamento 4A (inspirado en The Big Bang Theory).
 *
 * Este módulo es la fuente única de verdad del plano: dimensiones de la sala,
 * huecos de puertas/ventanas, mobiliario (AABB en planta, eje X/Z), colisiones
 * y punto de aparición del jugador. Es 100% puro (sin DOM ni three.js) para
 * poder probarse en Node con vitest.
 *
 * Convenciones:
 *  - Unidades: metros. Y hacia arriba, suelo en y = 0.
 *  - X: este (+) / oeste (−). Z: sur (+) / norte (−).
 *  - Pared norte = z = -4.25 (ventanas, escritorio, librería, puerta de Sheldon)
 *  - Pared sur  = z = +4.25 (puertas de baño y Leonard)
 *  - Pared oeste = x = -6   (puerta de entrada + TV)
 *  - Pared este  = x = +6   (cocina)
 */

export const APARTMENT = {
    bounds: {
        minX: -6,
        maxX: 6,
        minZ: -4.25,
        maxZ: 4.25,
        height: 2.7,
        wallThickness: 0.12
    },

    player: {
        radius: 0.32,
        eyeHeight: 1.62,
        walkSpeed: 2.6,
        sprintSpeed: 4.4
    },

    spawn: { x: -4.55, z: 1.7, yaw: 0 },

    viewpoints: {
        spawn: { x: -4.55, z: 1.7, yaw: 0, pitch: 0 },
        living: { x: -1.1, z: 1.6, yaw: -0.45, pitch: -0.08 },
        study: { x: -3.72, z: -2.06, yaw: -2.35, pitch: -0.1 },
        kitchen: { x: 2.35, z: -1.45, yaw: 0.05, pitch: -0.06 },
        calibration: { x: 0.15, z: 0.15, yaw: -0.35, pitch: -0.86 }
    },

    switches: {
        living: { wall: 'west', x: -5.86, y: 1.22, z: 0.95, rotY: Math.PI / 2 },
        study: { wall: 'north', x: -3.7, y: 1.22, z: -4.11, rotY: 0 },
        kitchen: { wall: 'east', x: 5.86, y: 1.22, z: 1.15, rotY: -Math.PI / 2 }
    },

    // ── Muros (segmentos sólidos por pared, como rangos en el eje largo) ──
    walls: {
        north: [
            [-6, -3.3],
            [-1.1, -0.7],
            [1.5, 4.9],
            [5.8, 6]
        ],
        south: [
            [-6, -4.95],
            [-4.05, -3.4],
            [-2.5, 6]
        ],
        west: [
            [-4.25, 1.25],
            [2.15, 4.25]
        ],
        east: [[-4.25, 4.25]]
    },

    // ── Aberturas (puertas y ventanas) ──
    windows: {
        // Ventanas de la pared norte (vista a la ciudad)
        northA: { from: -3.3, to: -1.1, sillY: 0.95, topY: 2.35 },
        northB: { from: -0.7, to: 1.5, sillY: 0.95, topY: 2.35 }
    },
    doors: {
        entry: { wall: 'west', from: 1.25, to: 2.15, height: 2.1, plaque: '4A' },
        sheldon: { wall: 'north', from: 4.9, to: 5.8, height: 2.1 },
        leonard: { wall: 'south', from: -3.4, to: -2.5, height: 2.1 },
        bathroom: { wall: 'south', from: -4.95, to: -4.05, height: 2.1 }
    },

    // ── Mobiliario: AABB en planta (minX, maxX, minZ, maxZ) ──
    // `collider: false` marca elementos planos o decorativos sin bloqueo.
    furniture: {
        tvConsole: { box: { minX: -5.95, maxX: -5.35, minZ: -1.15, maxZ: 1.15 }, height: 0.55 },
        couch: { box: { minX: 1.85, maxX: 3.55, minZ: -0.65, maxZ: 1.15 }, height: 0.85 },
        armchair: { box: { minX: 1.94, maxX: 3.1, minZ: -3.29, maxZ: -2.15 }, height: 0.8 },
        coffeeTable: { box: { minX: 0.55, maxX: 1.55, minZ: -0.35, maxZ: 0.95 }, height: 0.42 },
        rug: { box: { minX: -0.65, maxX: 2.75, minZ: -0.9, maxZ: 1.5 }, collider: false },
        bookshelf: { box: { minX: 1.9, maxX: 4.6, minZ: -4.25, maxZ: -3.9 }, height: 2.3 },
        desk: { box: { minX: -5.75, maxX: -4.35, minZ: -3.95, maxZ: -3.35 }, height: 0.74 },
        deskChair: { box: { minX: -5.36, maxX: -4.84, minZ: -3.14, maxZ: -2.56 }, height: 0.95 },
        kitchenCounter: { box: { minX: 5.38, maxX: 6.0, minZ: -4.25, maxZ: 0.9 }, height: 0.9 },
        fridge: { box: { minX: 5.5, maxX: 6.0, minZ: 1.5, maxZ: 2.35 }, height: 2.05 },
        island: { box: { minX: 3.75, maxX: 4.95, minZ: -2.05, maxZ: -1.15 }, height: 0.92 },
        stoolA: { box: { minX: 3.15, maxX: 3.55, minZ: -2.0, maxZ: -1.6 }, height: 0.66 },
        stoolB: { box: { minX: 3.15, maxX: 3.55, minZ: -1.5, maxZ: -1.1 }, height: 0.66 },
        sofaTable: { box: { minX: 3.95, maxX: 5.15, minZ: -0.9, maxZ: -0.3 }, height: 0.68 },
        sideTable: { box: { minX: 1.35, maxX: 1.85, minZ: -3.75, maxZ: -3.15 }, height: 0.62 },
        whiteboard: { box: { minX: -3.48, maxX: -1.72, minZ: -1.74, maxZ: -0.46 }, height: 1.95 },
        floorLamp: { box: { minX: -1.65, maxX: -1.25, minZ: -3.1, maxZ: -2.7 }, height: 1.75 },
        plant: { box: { minX: 4.86, maxX: 5.84, minZ: 3.11, maxZ: 3.99 }, height: 1.7 }
    },

    // ── Iluminación base (parte 1): cálidas prácticas + luna por las ventanas ──
    lights: {
        cans: [
            { x: -2.6, z: -1.6, zone: 'study' },
            { x: 0.9, z: -1.8, zone: 'living' },
            { x: 3.4, z: 0.5, zone: 'living' },
            { x: 1.6, z: 2.3, zone: 'living' },
            { x: 5.0, z: -0.5, zone: 'kitchen' }
        ],
        pendants: [
            { x: 4.35, y: 2.05, z: -1.8, target: [4.35, 0.92, -1.8], zone: 'kitchen' },
            { x: 4.35, y: 2.05, z: -1.4, target: [4.35, 0.92, -1.4], zone: 'kitchen' }
        ],
        studySpot: {
            position: [-2.35, 2.52, -2.15],
            target: [-2.6, 1.4, -1.1],
            zone: 'study'
        },
        moon: { position: [-3, 13, -15], target: [0.5, 0, -0.5] }
    },

    // Punto focal del rig de estudio en la sala de estar (interior de bounds)
    studioFocal: { x: 1.5, y: 0.9, z: 0.2 },

    // Punto central del trío de calibración cromática sobre la mesa de centro
    calibrationSubject: { x: 1.05, y: 0.515, z: -0.2 }
};

/**
 * Colisionadores de los muros exteriores (bandas AABB con el grosor real).
 * Las puertas permanecen cerradas en esta fase, por lo que los muros son
 * continuos y las aberturas no requieren "tapones".
 */
export function getWallColliders() {
    const { bounds } = APARTMENT;
    const t = bounds.wallThickness;
    return [
        { minX: bounds.minX, maxX: bounds.maxX, minZ: bounds.minZ, maxZ: bounds.minZ + t }, // norte
        { minX: bounds.minX, maxX: bounds.maxX, minZ: bounds.maxZ - t, maxZ: bounds.maxZ }, // sur
        { minX: bounds.minX, maxX: bounds.minX + t, minZ: bounds.minZ, maxZ: bounds.maxZ }, // oeste
        { minX: bounds.maxX - t, maxX: bounds.maxX, minZ: bounds.minZ, maxZ: bounds.maxZ } // este
    ];
}

export function getFurnitureColliders() {
    return Object.entries(APARTMENT.furniture)
        .filter(([, f]) => f.collider !== false)
        .map(([id, f]) => ({ id, ...f.box }));
}

export function getAllColliders() {
    return [...getWallColliders(), ...getFurnitureColliders()];
}
