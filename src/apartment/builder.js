/**
 * Constructor del Apartamento 4A (inspirado en The Big Bang Theory).
 *
 * Construye la sala de estar con el sofá y el sillón, mesa de centro con
 * comida para llevar, TV, librería con libros instanciados, escritorio con
 * monitor, pizarra con ecuaciones, modelo de ADN de doble hélice, cocina
 * completa con isla y taburetes, ventanas con vista a la ciudad y la
 * iluminación base (cálida + luna por las ventanas).
 *
 * Toda la geometría es procedural (sin assets externos). Las dimensiones y
 * colisionadores provienen de ./config.js (fuente única de verdad).
 */
import {
    Group,
    Mesh,
    MeshStandardMaterial,
    MeshBasicMaterial,
    BoxGeometry,
    PlaneGeometry,
    CylinderGeometry,
    SphereGeometry,
    IcosahedronGeometry,
    TubeGeometry,
    InstancedMesh,
    CatmullRomCurve3,
    Matrix4,
    Color,
    Vector3,
    DoubleSide,
    PointLight,
    SpotLight,
    DirectionalLight,
    HemisphereLight,
    AmbientLight,
    TorusGeometry
} from 'three';
import { APARTMENT, getAllColliders } from './config.js';
import {
    createFloorTexture,
    createFabricTexture,
    createCounterTexture,
    createRugTexture,
    createWhiteboardTexture,
    createMonitorTexture,
    createTvScreenTexture,
    createAbstractArtTexture,
    createTakeoutTexture,
    createChessTexture,
    createPlaqueTexture,
    createCerealTexture,
    createApartmentEnvironmentTexture,
    loadApartmentPbrMaps
} from './textures.js';

// ── Utilidades ──────────────────────────────────────────────────────────

function box(
    parent,
    w,
    h,
    d,
    material,
    x,
    y,
    z,
    { rx = 0, ry = 0, rz = 0, cast = true, receive = true, name = '' } = {}
) {
    const mesh = new Mesh(new BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    if (rx) mesh.rotation.x = rx;
    if (ry) mesh.rotation.y = ry;
    if (rz) mesh.rotation.z = rz;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    if (name) mesh.name = name;
    parent.add(mesh);
    return mesh;
}

function cylinder(
    parent,
    rTop,
    rBottom,
    h,
    material,
    x,
    y,
    z,
    { rx = 0, ry = 0, rz = 0, cast = true, receive = true, name = '', seg = 24 } = {}
) {
    const mesh = new Mesh(new CylinderGeometry(rTop, rBottom, h, seg), material);
    mesh.position.set(x, y, z);
    if (rx) mesh.rotation.x = rx;
    if (ry) mesh.rotation.y = ry;
    if (rz) mesh.rotation.z = rz;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    if (name) mesh.name = name;
    parent.add(mesh);
    return mesh;
}

function plane(parent, w, h, material, x, y, z, { ry = 0, rz = 0, rx = 0, name = '' } = {}) {
    const mesh = new Mesh(new PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    if (ry) mesh.rotation.y = ry;
    if (rz) mesh.rotation.z = rz;
    if (rx) mesh.rotation.x = rx;
    mesh.receiveShadow = true;
    if (name) mesh.name = name;
    parent.add(mesh);
    return mesh;
}

/** Cilindro orientado entre dos puntos (para los peldaños del ADN). */
function tubeBetween(parent, a, b, radius, material, { cast = false, name = 'dna-rung' } = {}) {
    const dir = new Vector3().subVectors(b, a);
    const length = dir.length();
    const mid = new Vector3().addVectors(a, b).multiplyScalar(0.5);
    const mesh = new Mesh(new CylinderGeometry(radius, radius, length, 10), material);
    mesh.position.copy(mid);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = cast;
    if (name) mesh.name = name;
    parent.add(mesh);
    return mesh;
}

// ── Materiales ──────────────────────────────────────────────────────────

function createMaterials() {
    const floor = new MeshStandardMaterial({
        map: createFloorTexture(),
        roughness: 0.72,
        metalness: 0.02
    });
    return {
        wall: new MeshStandardMaterial({ color: 0xcfc2a6, roughness: 0.96 }),
        ceiling: new MeshStandardMaterial({ color: 0xe7e0cf, roughness: 0.98 }),
        baseboard: new MeshStandardMaterial({ color: 0x7a5c3c, roughness: 0.75 }),
        trim: new MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.7 }),
        floor,
        woodDark: new MeshStandardMaterial({ color: 0x3a2b1c, roughness: 0.6 }),
        woodMid: new MeshStandardMaterial({ color: 0x5d4329, roughness: 0.65 }),
        woodLight: new MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.7 }),
        counter: new MeshStandardMaterial({ map: createCounterTexture(), roughness: 0.4 }),
        fabricBrown: new MeshStandardMaterial({
            map: createFabricTexture('#6f4a2e'),
            roughness: 0.95
        }),
        fabricCushion: new MeshStandardMaterial({
            map: createFabricTexture('#7d5736'),
            roughness: 0.95
        }),
        fabricAccent: new MeshStandardMaterial({
            map: createFabricTexture('#a3542f'),
            roughness: 0.95
        }),
        fabricOlive: new MeshStandardMaterial({
            map: createFabricTexture('#7a6a3a'),
            roughness: 0.95
        }),
        steel: new MeshStandardMaterial({ color: 0x929aa6, metalness: 0.7, roughness: 0.35 }),
        steelLight: new MeshStandardMaterial({ color: 0xbcc2cb, metalness: 0.65, roughness: 0.3 }),
        steelDark: new MeshStandardMaterial({ color: 0x23272e, metalness: 0.8, roughness: 0.45 }),
        brass: new MeshStandardMaterial({ color: 0xc9a35e, metalness: 0.82, roughness: 0.28 }),
        plasticBlack: new MeshStandardMaterial({ color: 0x17181c, roughness: 0.5 }),
        glass: new MeshStandardMaterial({
            color: 0x9fb8c8,
            roughness: 0.08,
            metalness: 0.1,
            transparent: true,
            opacity: 0.16,
            side: DoubleSide
        }),
        paper: new MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.85 }),
        ceramic: new MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.35 }),
        green: new MeshStandardMaterial({ color: 0x2f5d38, roughness: 0.95 }),
        greenDark: new MeshStandardMaterial({ color: 0x26482c, roughness: 0.95 }),
        terracotta: new MeshStandardMaterial({ color: 0x9c5a38, roughness: 0.9 }),
        ivory: new MeshStandardMaterial({ color: 0xe8e0cf, roughness: 0.45 }),
        cardboard: new MeshStandardMaterial({ color: 0xc9a86a, roughness: 0.9 }),
        rug: new MeshStandardMaterial({ map: createRugTexture(), roughness: 1 }),
        warmEmissive: new MeshStandardMaterial({
            color: 0x1a1208,
            emissive: 0xffc98a,
            emissiveIntensity: 1
        }),
        whiteEmissive: new MeshStandardMaterial({
            color: 0x111111,
            emissive: 0xfff2dd,
            emissiveIntensity: 1.5
        }),
        doorWood: new MeshStandardMaterial({ color: 0x6b4a30, roughness: 0.7 }),
        doorGlow: new MeshStandardMaterial({
            color: 0x000000,
            emissive: 0xffb066,
            emissiveIntensity: 1.4
        }),
        whiteboard: new MeshStandardMaterial({ map: createWhiteboardTexture(), roughness: 0.6 }),
        monitor: new MeshStandardMaterial({
            color: 0x0a0c14,
            map: createMonitorTexture(),
            emissive: 0xffffff,
            emissiveMap: createMonitorTexture(),
            emissiveIntensity: 1.1
        }),
        tvScreen: new MeshStandardMaterial({
            color: 0x05070b,
            map: createTvScreenTexture(),
            emissive: 0xffffff,
            emissiveMap: createTvScreenTexture(),
            emissiveIntensity: 0.55
        }),
        takeout: new MeshStandardMaterial({ map: createTakeoutTexture(), roughness: 0.7 }),
        chess: new MeshStandardMaterial({ map: createChessTexture(), roughness: 0.45 }),
        plaque: new MeshStandardMaterial({
            map: createPlaqueTexture('4A'),
            roughness: 0.55,
            metalness: 0.4,
            side: DoubleSide
        }),
        artA: new MeshStandardMaterial({ map: createAbstractArtTexture(1), roughness: 0.8 }),
        artB: new MeshStandardMaterial({ map: createAbstractArtTexture(2), roughness: 0.8 }),
        artC: new MeshStandardMaterial({ map: createAbstractArtTexture(3), roughness: 0.8 }),
        cerealRed: new MeshStandardMaterial({
            map: createCerealTexture('OATS', '#b3252e', '#7a1820'),
            roughness: 0.8
        }),
        cerealBlue: new MeshStandardMaterial({
            map: createCerealTexture('FLAKES', '#25549e', '#16305c'),
            roughness: 0.8
        })
    };
}

const BOOK_COLORS = [
    '#7a4a2a',
    '#8a6a3a',
    '#a3542f',
    '#5a6a4a',
    '#3a5a6a',
    '#6a3a4a',
    '#4a4a3a',
    '#7a5a3a',
    '#2a4a4a',
    '#8a7a2a'
];
const BOOK_COUNT = 300;

// ── Constructor principal ───────────────────────────────────────────────

export function buildApartment(scene, { onTextureReady } = {}) {
    const group = new Group();
    group.name = 'apartment-4a';
    const mats = createMaterials();
    const B = APARTMENT.bounds;

    if (!scene.environment) {
        scene.environment = createApartmentEnvironmentTexture();
    }
    scene.environmentIntensity = 0.38;

    loadApartmentPbrMaps({
        floorMat: mats.floor,
        counterMat: mats.counter,
        fabricMats: [mats.fabricBrown, mats.fabricCushion, mats.fabricAccent, mats.fabricOlive],
        onTextureReady
    });

    buildShell(group, mats, B);
    buildWindows(group, mats, B);
    buildDoors(group, mats, B);
    const kitchen = buildKitchen(group, mats);
    const living = buildLivingRoom(group, mats);
    const study = buildStudyCorner(group, mats);
    const baseLights = buildLights(group, mats, B);

    const zones = {
        living: {
            id: 'living',
            lights: [
                {
                    id: 'living-floor-lamp',
                    light: living.floorLamp,
                    baseIntensity: living.floorLamp.intensity,
                    baseColor: '#ffc98a',
                    role: 'practical'
                },
                ...baseLights.cansByZone.living.lights.map((light, idx) => ({
                    id: `living-can-${idx + 1}`,
                    light,
                    baseIntensity: light.intensity,
                    baseColor: '#ffd9a8',
                    role: 'can'
                })),
                {
                    id: 'living-tv-glow',
                    light: living.tvGlow,
                    baseIntensity: living.tvGlow.intensity,
                    baseColor: '#6284c8',
                    role: 'accent'
                }
            ],
            emissives: [
                {
                    id: 'living-lamp-shade',
                    mesh: living.lampShade,
                    material: living.lampShadeMat,
                    baseIntensity: living.lampShadeMat.emissiveIntensity,
                    baseColor: '#ffc98a'
                },
                {
                    id: 'living-tv-screen',
                    mesh: living.tvScreen,
                    material: living.tvScreenMat,
                    baseIntensity: living.tvScreenMat.emissiveIntensity,
                    baseColor: '#ffffff'
                },
                ...baseLights.cansByZone.living.meshes.map((mesh, idx) => ({
                    id: `living-can-mesh-${idx + 1}`,
                    mesh,
                    material: baseLights.canMatByZone.living,
                    baseIntensity: baseLights.canMatByZone.living.emissiveIntensity,
                    baseColor: '#ffe2b8'
                }))
            ]
        },
        study: {
            id: 'study',
            lights: [
                {
                    id: 'study-desk-lamp',
                    light: study.deskLight,
                    baseIntensity: study.deskLight.intensity,
                    baseColor: '#ffc27a',
                    role: 'practical'
                },
                ...baseLights.cansByZone.study.lights.map((light, idx) => ({
                    id: `study-can-${idx + 1}`,
                    light,
                    baseIntensity: light.intensity,
                    baseColor: '#ffd9a8',
                    role: 'can'
                })),
                {
                    id: 'study-whiteboard-spot',
                    light: study.studySpot,
                    baseIntensity: study.studySpot.intensity,
                    baseColor: '#ffe2b8',
                    role: 'practical'
                }
            ],
            emissives: [
                {
                    id: 'study-desk-shade',
                    mesh: study.deskLampShade,
                    material: study.deskShadeMat,
                    baseIntensity: study.deskShadeMat.emissiveIntensity,
                    baseColor: '#ffc27a'
                },
                {
                    id: 'study-monitor-screen',
                    mesh: study.monitorScreen,
                    material: study.monitorScreenMat,
                    baseIntensity: study.monitorScreenMat.emissiveIntensity,
                    baseColor: '#ffffff'
                },
                {
                    id: 'study-whiteboard-spot-lens',
                    mesh: study.studySpotLens,
                    material: study.studySpotLensMat,
                    baseIntensity: study.studySpotLensMat.emissiveIntensity,
                    baseColor: '#ffe2b8'
                },
                ...baseLights.cansByZone.study.meshes.map((mesh, idx) => ({
                    id: `study-can-mesh-${idx + 1}`,
                    mesh,
                    material: baseLights.canMatByZone.study,
                    baseIntensity: baseLights.canMatByZone.study.emissiveIntensity,
                    baseColor: '#ffe2b8'
                }))
            ]
        },
        kitchen: {
            id: 'kitchen',
            lights: [
                {
                    id: 'kitchen-under-cabinet',
                    light: kitchen.underCabinet,
                    baseIntensity: kitchen.underCabinet.intensity,
                    baseColor: '#ffc98a',
                    role: 'practical'
                },
                {
                    id: 'kitchen-hood-spot',
                    light: kitchen.hoodSpot,
                    baseIntensity: kitchen.hoodSpot.intensity,
                    baseColor: '#ffd9a8',
                    role: 'practical'
                },
                ...baseLights.cansByZone.kitchen.lights.map((light, idx) => ({
                    id: `kitchen-can-${idx + 1}`,
                    light,
                    baseIntensity: light.intensity,
                    baseColor: '#ffd9a8',
                    role: 'can'
                })),
                ...kitchen.pendants.map((p, idx) => ({
                    id: `kitchen-pendant-${idx + 1}`,
                    light: p.light,
                    baseIntensity: p.light.intensity,
                    baseColor: '#ffc98a',
                    role: 'practical'
                }))
            ],
            emissives: [
                {
                    id: 'kitchen-hood-light',
                    mesh: kitchen.hoodLight,
                    material: kitchen.hoodEmissiveMat,
                    baseIntensity: kitchen.hoodEmissiveMat.emissiveIntensity,
                    baseColor: '#ffc98a'
                },
                {
                    id: 'kitchen-under-cabinet-bar',
                    mesh: kitchen.underCabinetBar,
                    material: kitchen.underCabinetBarMat,
                    baseIntensity: kitchen.underCabinetBarMat.emissiveIntensity,
                    baseColor: '#ffc98a'
                },
                ...kitchen.pendants.map((p, idx) => ({
                    id: `kitchen-pendant-bulb-${idx + 1}`,
                    mesh: p.bulbMesh,
                    material: p.bulbMat,
                    baseIntensity: p.bulbMat.emissiveIntensity,
                    baseColor: '#ffc98a'
                })),
                ...baseLights.cansByZone.kitchen.meshes.map((mesh, idx) => ({
                    id: `kitchen-can-mesh-${idx + 1}`,
                    mesh,
                    material: baseLights.canMatByZone.kitchen,
                    baseIntensity: baseLights.canMatByZone.kitchen.emissiveIntensity,
                    baseColor: '#ffe2b8'
                }))
            ]
        }
    };

    const { switches, updateSwitchVisual } = buildWallSwitches(group, mats, zones);

    scene.add(group);
    return {
        group,
        colliders: getAllColliders(),
        spawn: APARTMENT.spawn,
        ambient: {
            hemisphere: baseLights.hemi,
            ambient: baseLights.ambient,
            moon: baseLights.moon
        },
        zones,
        switches,
        updateSwitchVisual
    };
}

// ── Envolvente: suelo, techo y muros ────────────────────────────────────

function buildShell(group, mats, B) {
    const H = B.height;
    const t = B.wallThickness;

    // Suelo
    const floor = new Mesh(new PlaneGeometry(B.maxX - B.minX, B.maxZ - B.minZ), mats.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 0);
    floor.receiveShadow = true;
    floor.name = 'floor';
    group.add(floor);

    // Losa bajo el suelo (evita fugas de luz por las juntas)
    box(group, B.maxX - B.minX + 2, 0.16, B.maxZ - B.minZ + 2, mats.woodDark, 0, -0.12, 0, {
        receive: true,
        cast: false,
        name: 'floor-slab'
    });

    // Techo
    box(group, B.maxX - B.minX + 0.4, 0.12, B.maxZ - B.minZ + 0.4, mats.ceiling, 0, H + 0.06, 0, {
        cast: false,
        name: 'ceiling'
    });

    const wallSpecs = {
        north: {
            from: B.minX,
            to: B.maxX,
            fixed: B.minZ + t / 2,
            axis: 'x',
            len: (a, b) => b - a,
            box: (len) => [len, H, t],
            pos: (c, len, fixed) => [c, H / 2, fixed]
        },
        south: {
            from: B.minX,
            to: B.maxX,
            fixed: B.maxZ - t / 2,
            axis: 'x',
            len: (a, b) => b - a,
            box: (len) => [len, H, t],
            pos: (c, len, fixed) => [c, H / 2, fixed]
        },
        west: {
            from: B.minZ,
            to: B.maxZ,
            fixed: B.minX + t / 2,
            axis: 'z',
            len: (a, b) => b - a,
            box: (len) => [t, H, len],
            pos: (c, len, fixed) => [fixed, H / 2, c]
        },
        east: {
            from: B.minZ,
            to: B.maxZ,
            fixed: B.maxX - t / 2,
            axis: 'z',
            len: (a, b) => b - a,
            box: (len) => [t, H, len],
            pos: (c, len, fixed) => [fixed, H / 2, c]
        }
    };

    for (const [wallName, segments] of Object.entries(APARTMENT.walls)) {
        const spec = wallSpecs[wallName];
        for (const [a, b] of segments) {
            const len = spec.len(a, b);
            const c = (a + b) / 2;
            const [bx, by, bz] = spec.box(len);
            const [px, py, pz] = spec.pos(c, len, spec.fixed);
            box(group, bx, by, bz, mats.wall, px, py, pz, { name: `wall-${wallName}` });
        }
    }

    // Rodapiés interiores (banda continua por tramo sólido)
    const baseboard = (wallName, segments, spec) => {
        for (const [a, b] of segments) {
            const len = spec.len(a, b);
            const c = (a + b) / 2;
            if (wallName === 'north' || wallName === 'south') {
                const z = wallName === 'north' ? B.minZ + t + 0.005 : B.maxZ - t - 0.005;
                box(group, len, 0.13, 0.025, mats.baseboard, c, 0.065, z, {
                    cast: false,
                    name: 'baseboard'
                });
            } else {
                const x = wallName === 'west' ? B.minX + t + 0.005 : B.maxX - t - 0.005;
                box(group, 0.025, 0.13, len, mats.baseboard, x, 0.065, c, {
                    cast: false,
                    name: 'baseboard'
                });
            }
        }
    };
    for (const [wallName, segments] of Object.entries(APARTMENT.walls)) {
        baseboard(wallName, segments, wallSpecs[wallName]);
    }
}

// ── Ventanas de la pared norte ──────────────────────────────────────────

function buildWindows(group, mats, B) {
    const t = B.wallThickness;
    const H = B.height;
    const z = B.minZ + t / 2; // plano del muro norte

    for (const key of ['northA', 'northB']) {
        const win = APARTMENT.windows[key];
        const span = win.to - win.from;
        const height = win.topY - win.sillY;
        const cx = (win.from + win.to) / 2;
        const cy = (win.sillY + win.topY) / 2;

        // Antepecho (pared bajo la ventana) y dintel (sobre la ventana)
        box(group, span, win.sillY, t, mats.wall, cx, win.sillY / 2, z, { name: 'window-apron' });
        box(group, span, H - win.topY, t, mats.wall, cx, (H + win.topY) / 2, z, {
            name: 'window-lintel'
        });

        // Cristal
        plane(group, span - 0.08, height - 0.08, mats.glass, cx, cy, z, {
            ry: 0,
            name: 'window-glass'
        });

        // Marco: cuatro listones
        box(group, span + 0.1, 0.07, t + 0.05, mats.trim, cx, win.sillY - 0.035, z, {
            name: 'window-frame'
        });
        box(group, span + 0.1, 0.07, t + 0.05, mats.trim, cx, win.topY + 0.035, z, {
            name: 'window-frame'
        });
        box(group, 0.07, height + 0.1, t + 0.05, mats.trim, win.from - 0.035, cy, z, {
            name: 'window-frame'
        });
        box(group, 0.07, height + 0.1, t + 0.05, mats.trim, win.to + 0.035, cy, z, {
            name: 'window-frame'
        });

        // Montantes: 2 columnas × 3 filas de vidrio
        box(group, 0.03, height - 0.08, 0.1, mats.trim, cx, cy, z, {
            cast: false,
            name: 'window-mullion'
        });
        for (const fy of [1 / 3, 2 / 3]) {
            const y = win.sillY + height * fy;
            box(group, span - 0.08, 0.03, 0.1, mats.trim, cx, y, z, {
                cast: false,
                name: 'window-mullion'
            });
        }

        // Alféizar
        box(group, span + 0.14, 0.05, 0.36, mats.woodLight, cx, win.sillY - 0.03, z, {
            name: 'window-sill'
        });
    }
}

// ── Puertas (cerradas en esta fase) ─────────────────────────────────────

function buildDoors(group, mats, B) {
    const t = B.wallThickness;

    const slabThickness = 0.09;
    // La hoja queda a ras de la cara interior del muro (mirando a la sala)
    const specs = {
        west: (door, span) => ({
            slab: [slabThickness, door.height, span],
            pos: [B.minX + t - slabThickness / 2, door.height / 2, (door.from + door.to) / 2],
            roomSide: 'x',
            jambs: () => [
                [0.09, door.height, 0.09, B.minX + t / 2, door.height / 2, door.from - 0.045],
                [0.09, door.height, 0.09, B.minX + t / 2, door.height / 2, door.to + 0.045],
                [0.09, 0.09, span, B.minX + t / 2, door.height + 0.045, (door.from + door.to) / 2]
            ]
        }),
        north: (door, span) => ({
            slab: [span, door.height, slabThickness],
            pos: [(door.from + door.to) / 2, door.height / 2, B.minZ + t - slabThickness / 2],
            roomSide: 'z',
            jambs: () => [
                [0.09, door.height, 0.09, door.from - 0.045, door.height / 2, B.minZ + t / 2],
                [0.09, door.height, 0.09, door.to + 0.045, door.height / 2, B.minZ + t / 2],
                [span, 0.09, 0.09, (door.from + door.to) / 2, door.height + 0.045, B.minZ + t / 2]
            ]
        }),
        south: (door, span) => ({
            slab: [span, door.height, slabThickness],
            pos: [(door.from + door.to) / 2, door.height / 2, B.maxZ - t + slabThickness / 2],
            roomSide: 'z',
            jambs: () => [
                [0.09, door.height, 0.09, door.from - 0.045, door.height / 2, B.maxZ - t / 2],
                [0.09, door.height, 0.09, door.to + 0.045, door.height / 2, B.maxZ - t / 2],
                [span, 0.09, 0.09, (door.from + door.to) / 2, door.height + 0.045, B.maxZ - t / 2]
            ]
        }),
        east: (door, span) => ({
            slab: [slabThickness, door.height, span],
            pos: [B.maxX - t + slabThickness / 2, door.height / 2, (door.from + door.to) / 2],
            roomSide: 'x',
            jambs: () => [
                [0.09, door.height, 0.09, B.maxX - t / 2, door.height / 2, door.from - 0.045],
                [0.09, door.height, 0.09, B.maxX - t / 2, door.height / 2, door.to + 0.045],
                [0.09, 0.09, span, B.maxX - t / 2, door.height + 0.045, (door.from + door.to) / 2]
            ]
        })
    };

    for (const [id, door] of Object.entries(APARTMENT.doors)) {
        const span = door.to - door.from;
        const spec = specs[door.wall](door, span);
        const [sw, sh, sd] = spec.slab;
        const [sx, sy, sz] = spec.pos;
        const isX = door.wall === 'west' || door.wall === 'east';
        const roomDir = door.wall === 'west' || door.wall === 'north' ? 1 : -1;
        const face = isX ? sx + (sw / 2) * roomDir : sz + (sd / 2) * roomDir;

        const slab = box(group, sw, sh, sd, mats.doorWood, sx, sy, sz, { name: `door-${id}` });
        for (const [jw, jh, jd, jx, jy, jz] of spec.jambs()) {
            box(group, jw, jh, jd, mats.trim, jx, jy, jz, { cast: false, name: 'door-jamb' });
        }

        // Paneles decorativos del slab (dos rectángulos rebajados, lado sala)
        const panelMat = mats.doorWood;
        const panelInset = 0.008;
        const panelPos = face - panelInset * roomDir;
        if (isX) {
            box(group, 0.012, sh * 0.42, span * 0.4, panelMat, panelPos, sy + sh * 0.25, sz, {
                cast: false
            });
            box(group, 0.012, sh * 0.42, span * 0.4, panelMat, panelPos, sy - sh * 0.25, sz, {
                cast: false
            });
        } else {
            box(group, span * 0.4, sh * 0.42, 0.012, panelMat, sx, sy + sh * 0.25, panelPos, {
                cast: false
            });
            box(group, span * 0.4, sh * 0.42, 0.012, panelMat, sx, sy - sh * 0.25, panelPos, {
                cast: false
            });
        }

        // Picaporte (sobresale hacia la sala)
        const handleX = isX ? face + 0.01 * roomDir : sx + span * 0.34;
        const handleZ = isX ? sz + span * 0.34 : face + 0.01 * roomDir;
        cylinder(group, 0.016, 0.016, 0.12, mats.steelDark, handleX, sy, handleZ, {
            rx: isX ? 0 : Math.PI / 2,
            rz: isX ? Math.PI / 2 : 0,
            cast: false,
            name: 'door-handle'
        });

        // Luz cálida bajo la puerta (sugiere habitaciones iluminadas)
        const glowY = 0.015;
        if (isX) {
            plane(group, 0.05, span - 0.2, mats.doorGlow, face + 0.012 * roomDir, glowY, sz, {
                rx: -Math.PI / 2,
                name: 'door-glow'
            });
        } else {
            plane(group, span - 0.2, 0.05, mats.doorGlow, sx, glowY, face + 0.012 * roomDir, {
                rx: -Math.PI / 2,
                name: 'door-glow'
            });
        }

        // Placa 4A en la puerta de entrada
        if (door.plaque) {
            plane(group, 0.14, 0.07, mats.plaque, face + 0.004 * roomDir, 1.5, sz, {
                ry: isX ? Math.PI / 2 : 0,
                name: 'door-plaque'
            });
        }
    }
}

// ── Cocina (pared este) ─────────────────────────────────────────────────

function buildKitchen(group, mats) {
    const c = APARTMENT.furniture.kitchenCounter.box;
    const cx = (c.minX + c.maxX) / 2;
    const zFrom = c.minZ,
        zTo = c.maxZ;
    const zMid = (zFrom + zTo) / 2;

    // Armarios bajos + encimera
    box(group, 0.62, 0.86, zTo - zFrom, mats.woodMid, cx, 0.43, zMid, { name: 'kitchen-base' });
    box(group, 0.7, 0.045, zTo - zFrom + 0.02, mats.counter, cx, 0.885, zMid, {
        name: 'kitchen-countertop'
    });

    // Frontal de puertas de armario (4 puertas con tiradores)
    for (let i = 0; i < 4; i++) {
        const zSeg = zFrom + (zTo - zFrom) * (i / 4);
        const zC = zSeg + (zTo - zFrom) / 8;
        box(group, 0.02, 0.72, (zTo - zFrom) / 4 - 0.03, mats.woodMid, c.minX + 0.015, 0.45, zC, {
            cast: false,
            name: 'cabinet-door'
        });
        cylinder(group, 0.012, 0.012, 0.16, mats.steelDark, c.minX + 0.01, 0.62, zC, {
            ry: Math.PI / 2,
            cast: false,
            name: 'cabinet-handle'
        });
    }

    // Salpicadero (pegado a la cara interior del muro este)
    box(group, 0.02, 0.5, zTo - zFrom, mats.ceramic, 5.85, 1.15, zMid, {
        cast: false,
        name: 'backsplash'
    });

    // Fregadero y grifo (extremo norte)
    const sinkZ = -3.15;
    box(group, 0.6, 0.03, 0.5, mats.steelDark, cx, 0.905, sinkZ, { name: 'sink' });
    box(group, 0.55, 0.012, 0.45, mats.steel, cx, 0.918, sinkZ, {
        cast: false,
        name: 'sink-basin'
    });
    cylinder(group, 0.015, 0.015, 0.3, mats.steel, cx, 1.06, sinkZ, { name: 'faucet' });
    cylinder(group, 0.014, 0.014, 0.22, mats.steel, cx, 1.18, sinkZ + 0.02, {
        rz: Math.PI / 2,
        name: 'faucet-spout'
    });

    // Cocina / vitrocerámica + horno
    const stoveZ = -1.05;
    box(group, 0.6, 0.04, 0.9, mats.steelDark, cx, 0.9, stoveZ, { name: 'stove-top' });
    for (const dz of [-0.28, 0.28]) {
        for (const dx of [-0.16, 0.16]) {
            cylinder(group, 0.09, 0.09, 0.012, mats.plasticBlack, cx + dx, 0.925, stoveZ + dz, {
                cast: false,
                name: 'burner'
            });
        }
    }
    box(group, 0.02, 0.55, 0.62, mats.steelDark, c.minX + 0.015, 0.4, stoveZ, {
        cast: false,
        name: 'oven-door'
    });
    box(group, 0.03, 0.03, 0.5, mats.steel, c.minX + 0.02, 0.58, stoveZ, {
        cast: false,
        name: 'oven-handle'
    });
    // Campana extractora + luz de tarea hacia la vitrocerámica
    const hoodEmissiveMat = mats.warmEmissive.clone();
    box(group, 0.5, 0.28, 0.75, mats.steelDark, cx, 1.72, stoveZ, { name: 'range-hood' });
    const hoodLight = plane(group, 0.42, 0.6, hoodEmissiveMat, cx, 1.6, stoveZ, {
        rx: Math.PI / 2,
        name: 'hood-light'
    });
    const hoodSpot = new SpotLight(0xffd9a8, 4.5, 2.8, Math.PI / 3.2, 0.6, 2);
    hoodSpot.name = 'kitchen-hood-spot';
    hoodSpot.position.set(cx, 1.58, stoveZ);
    hoodSpot.target.position.set(cx, 0.92, stoveZ);
    hoodSpot.castShadow = false;
    group.add(hoodSpot.target);
    group.add(hoodSpot);

    // Armarios altos
    box(group, 0.53, 0.72, zTo - zFrom - 0.1, mats.woodMid, 5.74, 1.91, zMid + 0.02, {
        name: 'upper-cabinets'
    });

    // Nevera
    const f = APARTMENT.furniture.fridge.box;
    const fx = (f.minX + f.maxX) / 2,
        fz = (f.minZ + f.maxZ) / 2;
    box(group, f.maxX - f.minX, 2.05, f.maxZ - f.minZ, mats.steelLight, fx, 1.025, fz, {
        name: 'fridge'
    });
    cylinder(
        group,
        0.014,
        0.014,
        0.75,
        mats.steelDark,
        f.minX - 0.012,
        1.05,
        fz + (f.maxZ - f.minZ) * 0.32,
        { cast: false, name: 'fridge-handle' }
    );
    cylinder(
        group,
        0.014,
        0.014,
        0.55,
        mats.steelDark,
        f.minX - 0.012,
        0.32,
        fz + (f.maxZ - f.minZ) * 0.32,
        { cast: false, name: 'fridge-handle' }
    );

    // Microondas y cafetera sobre la encimera (ventana en cara frontal -X)
    box(group, 0.4, 0.3, 0.36, mats.steelDark, 5.52, 1.06, -2.35, { name: 'microwave' });
    plane(group, 0.24, 0.16, mats.tvScreen, 5.315, 1.05, -2.35, {
        ry: -Math.PI / 2,
        name: 'microwave-window'
    });
    box(group, 0.16, 0.3, 0.16, mats.plasticBlack, 5.52, 1.06, -1.9, { name: 'coffee-maker' });
    cylinder(group, 0.05, 0.055, 0.16, mats.glass, 5.52, 1.21, -1.9, { name: 'coffee-carafe' });

    // Cajas de cereales y rollo de papel
    box(group, 0.14, 0.32, 0.09, mats.cerealRed, 5.5, 1.08, 0.45, { name: 'cereal-1' });
    box(group, 0.14, 0.32, 0.09, mats.cerealBlue, 5.5, 1.08, 0.24, { name: 'cereal-2' });
    cylinder(group, 0.055, 0.055, 0.26, mats.paper, 5.5, 1.05, -3.6, { name: 'paper-towel' });

    // Isla con taburetes
    const il = APARTMENT.furniture.island.box;
    const ix = (il.minX + il.maxX) / 2,
        iz = (il.minZ + il.maxZ) / 2;
    box(group, il.maxX - il.minX, 0.86, il.maxZ - il.minZ, mats.woodDark, ix, 0.43, iz, {
        name: 'island-base'
    });
    box(
        group,
        il.maxX - il.minX + 0.16,
        0.05,
        il.maxZ - il.minZ + 0.12,
        mats.counter,
        ix,
        0.885,
        iz,
        { name: 'island-top' }
    );

    // Frutero sobre la isla
    cylinder(group, 0.09, 0.05, 0.05, mats.ceramic, ix + 0.05, 0.94, iz, { name: 'fruit-bowl' });
    for (const [dx, dz, r] of [
        [-0.02, -0.03, 0.032],
        [0.03, 0.02, 0.028],
        [0.0, 0.04, 0.026]
    ]) {
        const orange = new Mesh(new SphereGeometry(r, 12, 10), mats.terracotta);
        orange.position.set(ix + 0.05 + dx, 0.97 + r * 0.7, iz + dz);
        orange.castShadow = false;
        orange.name = 'fruit-orange';
        group.add(orange);
    }

    for (const id of ['stoolA', 'stoolB']) {
        const st = APARTMENT.furniture[id].box;
        const sx = (st.minX + st.maxX) / 2,
            sz = (st.minZ + st.maxZ) / 2;
        cylinder(group, 0.19, 0.19, 0.05, mats.woodDark, sx, 0.64, sz, { name: 'stool-seat' });
        cylinder(group, 0.03, 0.03, 0.58, mats.steelDark, sx, 0.3, sz, { name: 'stool-pole' });
        cylinder(group, 0.17, 0.17, 0.03, mats.steelDark, sx, 0.015, sz, { name: 'stool-base' });
    }

    // Barra LED difusora y luz cálida bajo los armarios altos
    const underCabinetBarMat = mats.warmEmissive.clone();
    const underCabinetBar = box(
        group,
        0.035,
        0.018,
        zTo - zFrom - 0.3,
        underCabinetBarMat,
        5.52,
        1.54,
        zMid + 0.02,
        { cast: false, name: 'kitchen-under-cabinet-bar' }
    );
    const underCabinet = new PointLight(0xffc98a, 3, 2.6, 2);
    underCabinet.name = 'kitchen-under-cabinet';
    underCabinet.position.set(5.32, 1.42, -1.4);
    group.add(underCabinet);

    // 2 Lámparas colgantes arquitectónicas sobre la isla (latón + vidrio)
    const pendants = (APARTMENT.lights.pendants || []).map((cfg, idx) => {
        const stemH = Math.max(0.1, APARTMENT.bounds.height - (cfg.y + 0.1));
        cylinder(
            group,
            0.045,
            0.055,
            0.025,
            mats.brass,
            cfg.x,
            APARTMENT.bounds.height - 0.015,
            cfg.z,
            { cast: false, name: `kitchen-pendant-canopy-${idx + 1}` }
        );
        cylinder(
            group,
            0.008,
            0.008,
            stemH,
            mats.steelDark,
            cfg.x,
            cfg.y + 0.1 + stemH / 2,
            cfg.z,
            { cast: false, name: `kitchen-pendant-cord-${idx + 1}` }
        );
        cylinder(group, 0.035, 0.045, 0.05, mats.brass, cfg.x, cfg.y + 0.095, cfg.z, {
            cast: false,
            name: `kitchen-pendant-collar-${idx + 1}`
        });
        const shadeMesh = new Mesh(
            new CylinderGeometry(0.06, 0.125, 0.13, 24, 1, true),
            mats.glass
        );
        shadeMesh.position.set(cfg.x, cfg.y + 0.03, cfg.z);
        shadeMesh.castShadow = false;
        shadeMesh.name = `kitchen-pendant-shade-${idx + 1}`;
        group.add(shadeMesh);

        const bulbMat = mats.warmEmissive.clone();
        const bulbMesh = new Mesh(new SphereGeometry(0.028, 12, 10), bulbMat);
        bulbMesh.position.set(cfg.x, cfg.y + 0.03, cfg.z);
        bulbMesh.castShadow = false;
        bulbMesh.name = `kitchen-pendant-bulb-${idx + 1}`;
        group.add(bulbMesh);

        const spot = new SpotLight(0xffc98a, 7.5, 4.5, Math.PI / 4.2, 0.55, 2);
        spot.name = `kitchen-pendant-spot-${idx + 1}`;
        spot.position.set(cfg.x, cfg.y, cfg.z);
        spot.target.position.set(...cfg.target);
        spot.castShadow = false;
        group.add(spot.target);
        group.add(spot);

        return { light: spot, bulbMesh, bulbMat };
    });

    return {
        underCabinet,
        underCabinetBar,
        underCabinetBarMat,
        hoodLight,
        hoodEmissiveMat,
        hoodSpot,
        pendants
    };
}

// ── Sala de estar ───────────────────────────────────────────────────────

function buildLivingRoom(group, mats) {
    buildCouch(group, mats);
    buildArmchair(group, mats);
    buildCoffeeTable(group, mats);
    const tv = buildTv(group, mats);
    buildBookshelf(group, mats);
    buildSofaTable(group, mats);
    buildDnaCorner(group, mats);
    buildRug(group, mats);
    const lamp = buildLamp(group, mats);
    buildPlant(group, mats);
    buildWallArt(group, mats);
    return { ...lamp, ...tv };
}

function buildCouch(group, mats) {
    const c = APARTMENT.furniture.couch.box;
    const cx = (c.minX + c.maxX) / 2; // 2.7
    const cz = (c.minZ + c.maxZ) / 2; // 0.25
    const width = c.maxX - c.minX; // 1.7 (fondo, eje X — mira al oeste)
    const length = c.maxZ - c.minZ; // 1.8 (largo, eje Z)

    // Plataforma
    box(group, width, 0.3, length, mats.woodDark, cx, 0.15, cz, { name: 'couch-base' });
    // Cojines de asiento
    for (const dz of [-0.45, 0.45]) {
        box(group, width - 0.24, 0.16, 0.86, mats.fabricBrown, cx, 0.39, cz + dz, {
            name: 'couch-seat'
        });
    }
    // Respaldo (lado este)
    box(group, 0.24, 0.68, length, mats.fabricBrown, c.maxX - 0.12, 0.76, cz, {
        name: 'couch-back'
    });
    for (const dz of [-0.45, 0.45]) {
        box(group, 0.15, 0.58, 0.8, mats.fabricCushion, c.maxX - 0.17, 0.77, cz + dz, {
            rz: -0.06,
            name: 'couch-back-cushion'
        });
    }
    // Reposabrazos
    for (const dz of [-(length / 2 - 0.14), length / 2 - 0.14]) {
        box(group, 0.26, 0.62, 0.28, mats.fabricBrown, cx, 0.62, cz + dz, { name: 'couch-arm' });
    }
    // Cojines decorativos
    box(group, 0.4, 0.12, 0.4, mats.fabricAccent, cx - 0.1, 0.56, cz + 0.42, {
        ry: 0.25,
        name: 'couch-pillow-1'
    });
    box(group, 0.4, 0.12, 0.4, mats.fabricOlive, cx - 0.05, 0.56, cz - 0.38, {
        ry: -0.2,
        name: 'couch-pillow-2'
    });
    // Patas
    for (const [dx, dz] of [
        [-0.7, -0.75],
        [0.7, -0.75],
        [-0.7, 0.75],
        [0.7, 0.75]
    ]) {
        cylinder(group, 0.028, 0.028, 0.12, mats.woodDark, cx + dx, 0.06, cz + dz, {
            name: 'couch-leg'
        });
    }
}

function buildArmchair(group, mats) {
    const a = APARTMENT.furniture.armchair.box;
    const ax = (a.minX + a.maxX) / 2; // 3.35
    const az = (a.minZ + a.maxZ) / 2; // -2.35
    const chair = new Group();
    chair.position.set(ax, 0, az);
    chair.rotation.y = 0.55; // mira hacia la TV (oeste-sur)

    box(chair, 0.85, 0.28, 0.78, mats.woodDark, 0, 0.14, 0, { name: 'chair-base' });
    box(chair, 0.85, 0.14, 0.72, mats.fabricBrown, 0, 0.36, -0.03, { name: 'chair-seat' });
    box(chair, 0.85, 0.62, 0.2, mats.fabricBrown, 0, 0.72, 0.28, { rz: -0.1, name: 'chair-back' });
    box(chair, 0.8, 0.55, 0.14, mats.fabricCushion, 0, 0.74, 0.26, {
        rz: -0.12,
        name: 'chair-back-cushion'
    });
    box(chair, 0.2, 0.5, 0.78, mats.fabricBrown, -0.33, 0.55, -0.02, { name: 'chair-arm' });
    box(chair, 0.2, 0.5, 0.78, mats.fabricBrown, 0.33, 0.55, -0.02, { name: 'chair-arm' });
    cylinder(chair, 0.026, 0.026, 0.1, mats.woodDark, -0.33, 0.05, -0.3, { name: 'chair-leg' });
    cylinder(chair, 0.026, 0.026, 0.1, mats.woodDark, 0.33, 0.05, -0.3, { name: 'chair-leg' });
    cylinder(chair, 0.026, 0.026, 0.1, mats.woodDark, -0.33, 0.05, 0.28, { name: 'chair-leg' });
    cylinder(chair, 0.026, 0.026, 0.1, mats.woodDark, 0.33, 0.05, 0.28, { name: 'chair-leg' });

    group.add(chair);
}

function buildCoffeeTable(group, mats) {
    const t = APARTMENT.furniture.coffeeTable.box;
    const tx = (t.minX + t.maxX) / 2; // 1.05
    const tz = (t.minZ + t.maxZ) / 2; // 0.3
    box(group, t.maxX - t.minX, 0.05, t.maxZ - t.minZ, mats.woodDark, tx, 0.4, tz, {
        name: 'coffee-table-top'
    });
    for (const [dx, dz] of [
        [-0.4, -0.52],
        [0.4, -0.52],
        [-0.4, 0.52],
        [0.4, 0.52]
    ]) {
        cylinder(group, 0.024, 0.024, 0.38, mats.woodDark, tx + dx, 0.19, tz + dz, {
            name: 'table-leg'
        });
    }

    // Comida para llevar, cómics, portátil y mando
    box(group, 0.16, 0.16, 0.16, mats.takeout, tx - 0.22, 0.505, tz - 0.18, { name: 'takeout-1' });
    box(group, 0.14, 0.13, 0.14, mats.takeout, tx - 0.2, 0.49, tz - 0.02, { name: 'takeout-2' });
    box(group, 0.24, 0.015, 0.32, mats.fabricAccent, tx + 0.2, 0.435, tz - 0.22, {
        ry: 0.15,
        name: 'comic-1'
    });
    box(group, 0.24, 0.015, 0.32, mats.fabricOlive, tx + 0.24, 0.45, tz - 0.18, {
        ry: -0.1,
        name: 'comic-2'
    });
    box(group, 0.3, 0.018, 0.21, mats.steelDark, tx + 0.18, 0.435, tz + 0.3, {
        ry: 0.4,
        name: 'laptop-base'
    });
    box(group, 0.3, 0.2, 0.012, mats.steelDark, tx + 0.22, 0.53, tz + 0.33, {
        ry: 0.4,
        rz: 1.15,
        name: 'laptop-lid'
    });
    plane(group, 0.28, 0.18, mats.monitor, tx + 0.22, 0.53, tz + 0.33, {
        ry: 0.4,
        rz: 1.15,
        name: 'laptop-screen'
    });
    box(group, 0.11, 0.018, 0.05, mats.plasticBlack, tx - 0.1, 0.435, tz + 0.42, {
        ry: 0.7,
        name: 'tv-remote'
    });
    cylinder(group, 0.033, 0.033, 0.09, mats.fabricAccent, tx + 0.05, 0.47, tz + 0.12, {
        name: 'mug'
    });

    // Trío de calibración cromática (cuadrante norte libre de la mesa de centro)
    box(group, 0.24, 0.025, 0.16, mats.woodDark, 1.05, 0.4375, -0.2, {
        name: 'calibration-pedestal'
    });
    const matteCalMat = new MeshStandardMaterial({
        color: 0xf0ede6,
        roughness: 0.92,
        metalness: 0.0
    });
    const matteSphere = new Mesh(new SphereGeometry(0.065, 24, 18), matteCalMat);
    matteSphere.position.set(0.97, 0.515, -0.2);
    matteSphere.castShadow = true;
    matteSphere.receiveShadow = true;
    matteSphere.name = 'calibration-matte-sphere';
    group.add(matteSphere);

    const metalCalMat = new MeshStandardMaterial({
        color: 0xd4d9e0,
        roughness: 0.22,
        metalness: 0.85
    });
    cylinder(group, 0.042, 0.042, 0.14, metalCalMat, 1.12, 0.52, -0.2, {
        name: 'calibration-metal-cylinder'
    });

    const grayCardMat = new MeshStandardMaterial({
        color: 0x7a7a7a,
        roughness: 0.86,
        metalness: 0.0
    });
    box(group, 0.08, 0.07, 0.012, grayCardMat, 1.05, 0.485, -0.14, {
        rx: -0.25,
        name: 'calibration-gray-card'
    });
}

function buildTv(group, mats) {
    const c = APARTMENT.furniture.tvConsole.box;
    const cx = (c.minX + c.maxX) / 2; // -5.65
    const cz = (c.minZ + c.maxZ) / 2; // 0

    // Mueble TV
    box(group, c.maxX - c.minX, 0.55, c.maxZ - c.minZ, mats.woodDark, cx, 0.275, cz, {
        name: 'tv-console'
    });
    box(group, 0.03, 0.44, c.maxZ - c.minZ - 0.12, mats.woodMid, c.maxX - 0.03, 0.25, cz, {
        cast: false,
        name: 'tv-console-front'
    });
    for (const dz of [-0.75, 0.75]) {
        cylinder(group, 0.014, 0.014, 0.22, mats.steelDark, c.maxX - 0.06, 0.3, cz + dz, {
            ry: Math.PI / 2,
            cast: false,
            name: 'console-handle'
        });
    }
    // Consola de videojuegos y figuras
    box(group, 0.18, 0.05, 0.3, mats.plasticBlack, cx + 0.05, 0.575, cz - 0.55, {
        name: 'game-console'
    });
    cylinder(group, 0.03, 0.035, 0.11, mats.fabricAccent, cx + 0.12, 0.63, cz + 0.6, {
        name: 'figure-1'
    });
    cylinder(group, 0.03, 0.035, 0.1, mats.fabricOlive, cx + 0.1, 0.62, cz + 0.78, {
        name: 'figure-2'
    });

    // TV
    const tvX = cx + 0.02;
    const tvW = 1.52,
        tvH = 0.86;
    const tvScreenMat = mats.tvScreen.clone();
    box(
        group,
        0.05,
        tvH + 0.05,
        tvW + 0.06,
        mats.plasticBlack,
        tvX - 0.02,
        0.55 + 0.03 + tvH / 2,
        cz,
        { name: 'tv-frame' }
    );
    const tvScreen = plane(group, tvW, tvH, tvScreenMat, tvX + 0.005, 0.55 + 0.03 + tvH / 2, cz, {
        ry: Math.PI / 2,
        name: 'tv-screen'
    });
    // Peana central
    box(group, 0.1, 0.12, 0.5, mats.plasticBlack, tvX - 0.02, 0.52, cz, { name: 'tv-stand' });
    // LED de encendido (esquina inferior del marco)
    const led = new Mesh(
        new SphereGeometry(0.008, 8, 8),
        new MeshBasicMaterial({ color: 0xff3020 })
    );
    led.position.set(tvX + 0.028, 0.575, cz - tvW / 2 + 0.05);
    group.add(led);
    // Barra de sonido
    box(group, 0.05, 0.07, 0.9, mats.plasticBlack, tvX - 0.01, 0.58, cz, { name: 'soundbar' });

    // Resplandor azul tenue de la pantalla (frente a la pantalla dentro de la sala)
    const tvGlow = new PointLight(0x6284c8, 2.5, 3.5, 2);
    tvGlow.name = 'living-tv-glow';
    tvGlow.position.set(tvX + 0.55, 1.18, cz);
    group.add(tvGlow);

    return { tvGlow, tvScreen, tvScreenMat };
}

function buildBookshelf(group, mats) {
    const b = APARTMENT.furniture.bookshelf.box;
    const bx = (b.minX + b.maxX) / 2; // 3.25
    const bz = (b.minZ + b.maxZ) / 2; // -4.075
    const width = b.maxX - b.minX; // 2.7
    const depth = b.maxZ - b.minZ; // 0.35
    const height = 2.3;

    // Estructura
    box(group, 0.05, height, depth, mats.woodDark, b.minX + 0.025, height / 2, bz, {
        name: 'shelf-side'
    });
    box(group, 0.05, height, depth, mats.woodDark, b.maxX - 0.025, height / 2, bz, {
        name: 'shelf-side'
    });
    box(group, width, 0.05, depth, mats.woodDark, bx, height - 0.025, bz, { name: 'shelf-top' });
    box(group, width, 0.04, depth, mats.woodDark, bx, 0.02, bz, { name: 'shelf-bottom' });
    box(group, width - 0.1, height - 0.1, 0.015, mats.woodMid, bx, height / 2, b.minZ + 0.0075, {
        cast: false,
        name: 'shelf-back'
    });

    const shelfYs = [0.42, 0.86, 1.3, 1.74, 2.18];
    for (const y of shelfYs) {
        box(group, width - 0.1, 0.04, depth - 0.04, mats.woodDark, bx, y, bz, {
            name: 'shelf-board'
        });
    }

    // Libros instanciados (variedad de colores, alturas y huecos)
    const bookGeo = new BoxGeometry(0.032, 1, 0.19);
    const bookMat = new MeshStandardMaterial({ roughness: 0.8 });
    const books = new InstancedMesh(bookGeo, bookMat, BOOK_COUNT);
    books.name = 'books';
    const matrix = new Matrix4();
    const color = new Color();
    const rand = mulberry32(4242);
    const baseY = 0.12;
    let placed = 0;
    for (let s = 0; s < shelfYs.length && placed < BOOK_COUNT; s++) {
        const shelfTop = shelfYs[s] + 0.02;
        let x = b.minX + 0.09;
        while (x < b.maxX - 0.14 && placed < BOOK_COUNT) {
            const w = 0.028 + rand() * 0.022;
            const h = 0.19 + rand() * 0.14;
            const gap = rand() < 0.13 ? 0.06 + rand() * 0.1 : 0.002;
            if (shelfTop - h < baseY) break;
            matrix.makeScale(1, h, 1);
            matrix.setPosition(x + w / 2, shelfTop - h / 2, bz);
            books.setMatrixAt(placed, matrix);
            color.set(BOOK_COLORS[Math.floor(rand() * BOOK_COLORS.length)]);
            books.setColorAt(placed, color);
            x += w + gap;
            placed++;
        }
        // Pareja de libros tumbados en cada estante impar
        if (s % 2 === 1) {
            for (const [dx, h] of [
                [-0.7, 0.03],
                [-0.62, 0.035]
            ]) {
                if (placed >= BOOK_COUNT) break;
                matrix.makeScale(0.24, 1, 1);
                matrix.setPosition(bx + dx, shelfTop - h / 2, bz);
                books.setMatrixAt(placed, matrix);
                color.set(BOOK_COLORS[Math.floor(rand() * BOOK_COLORS.length)]);
                books.setColorAt(placed, color);
                placed++;
            }
        }
    }
    books.count = placed;
    books.instanceMatrix.needsUpdate = true;
    books.castShadow = true;
    books.receiveShadow = true;
    group.add(books);

    // Cohete modelo en el segundo estante (guiño nerd)
    const rocket = new Group();
    rocket.position.set(bx + 0.55, shelfYs[1] + 0.02, bz);
    cylinder(rocket, 0.04, 0.04, 0.24, mats.paper, 0, 0.12, 0, { name: 'rocket-body' });
    cylinder(rocket, 0.0, 0.041, 0.1, mats.fabricAccent, 0, 0.29, 0, { name: 'rocket-nose' });
    for (const rot of [0, 2.1, 4.2]) {
        box(
            rocket,
            0.02,
            0.08,
            0.05,
            mats.fabricAccent,
            Math.cos(rot) * 0.05,
            0.05,
            Math.sin(rot) * 0.05,
            { ry: -rot, name: 'rocket-fin' }
        );
    }
    group.add(rocket);
}

function buildSofaTable(group, mats) {
    const t = APARTMENT.furniture.sofaTable.box;
    const tx = (t.minX + t.maxX) / 2; // 4.55
    const tz = (t.minZ + t.maxZ) / 2; // -0.6
    box(group, t.maxX - t.minX, 0.05, t.maxZ - t.minZ, mats.woodMid, tx, 0.66, tz, {
        name: 'sofa-table-top'
    });
    for (const dz of [-0.22, 0.22]) {
        box(group, 0.05, 0.64, 0.06, mats.woodDark, tx - 0.5, 0.32, tz + dz, {
            name: 'sofa-table-leg'
        });
        box(group, 0.05, 0.64, 0.06, mats.woodDark, tx + 0.5, 0.32, tz + dz, {
            name: 'sofa-table-leg'
        });
    }
    // Tablero de ajedrez + libros
    box(group, 0.34, 0.025, 0.34, mats.chess, tx + 0.05, 0.695, tz - 0.08, { name: 'chess-board' });
    box(group, 0.2, 0.035, 0.28, mats.fabricOlive, tx - 0.3, 0.69, tz + 0.05, {
        ry: 0.2,
        name: 'book-stack'
    });
    box(group, 0.18, 0.03, 0.26, mats.fabricAccent, tx - 0.32, 0.72, tz + 0.05, {
        ry: -0.15,
        name: 'book-stack'
    });
    cylinder(group, 0.032, 0.032, 0.08, mats.ceramic, tx + 0.42, 0.71, tz + 0.1, { name: 'mug-2' });
}

function buildDnaCorner(group, mats) {
    // Mesa auxiliar redonda
    const st = APARTMENT.furniture.sideTable.box;
    const sx = (st.minX + st.maxX) / 2; // 1.6
    const sz = (st.minZ + st.maxZ) / 2; // -3.45
    cylinder(group, 0.28, 0.28, 0.04, mats.woodDark, sx, 0.6, sz, { name: 'side-table-top' });
    cylinder(group, 0.04, 0.04, 0.55, mats.woodMid, sx, 0.28, sz, { name: 'side-table-pole' });
    cylinder(group, 0.24, 0.24, 0.03, mats.woodMid, sx, 0.015, sz, { name: 'side-table-base' });

    // Modelo de ADN de doble hélice
    const dna = new Group();
    dna.position.set(sx, 0.63, sz);
    dna.rotation.y = 0.4;
    const turns = 1.6,
        r = 0.09,
        h = 0.42,
        steps = 60;
    const strandA = [],
        strandB = [];
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const angle = t * turns * Math.PI * 2;
        strandA.push(new Vector3(Math.cos(angle) * r, t * h, Math.sin(angle) * r));
        strandB.push(
            new Vector3(Math.cos(angle + Math.PI) * r, t * h, Math.sin(angle + Math.PI) * r)
        );
    }
    const curveA = new CatmullRomCurve3(strandA);
    const curveB = new CatmullRomCurve3(strandB);
    const tubeA = new Mesh(new TubeGeometry(curveA, 120, 0.014, 8), mats.ivory);
    const tubeB = new Mesh(new TubeGeometry(curveB, 120, 0.014, 8), mats.ivory);
    tubeA.castShadow = true;
    tubeB.castShadow = true;
    dna.add(tubeA, tubeB);
    // Peldaños
    for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const a = strandA[Math.round(t * steps)];
        const b = strandB[Math.round(t * steps)];
        tubeBetween(dna, a, b, 0.008, mats.ivory);
    }
    group.add(dna);
}

function buildRug(group, mats) {
    const r = APARTMENT.furniture.rug.box;
    const rx = (r.minX + r.maxX) / 2;
    const rz = (r.minZ + r.maxZ) / 2;
    plane(group, r.maxX - r.minX, r.maxZ - r.minZ, mats.rug, rx, 0.006, rz, {
        rx: -Math.PI / 2,
        name: 'rug'
    });
}

function buildLamp(group, mats) {
    const l = APARTMENT.furniture.floorLamp.box;
    const lx = (l.minX + l.maxX) / 2; // -1.45
    const lz = (l.minZ + l.maxZ) / 2; // -2.9
    cylinder(group, 0.16, 0.17, 0.03, mats.steelDark, lx, 0.015, lz, { name: 'lamp-base' });
    cylinder(group, 0.014, 0.014, 1.5, mats.steelDark, lx, 0.75, lz, { name: 'lamp-pole' });
    // Pantalla troncocónica abierta con interior cálido
    const lampShadeMat = mats.warmEmissive.clone();
    const shade = new Mesh(new CylinderGeometry(0.14, 0.22, 0.3, 24, 1, true), lampShadeMat);
    shade.position.set(lx, 1.6, lz);
    shade.castShadow = true;
    shade.name = 'lamp-shade';
    group.add(shade);

    const lampLight = new PointLight(0xffc98a, 6, 5.5, 2);
    lampLight.name = 'living-floor-lamp';
    lampLight.position.set(lx, 1.45, lz);
    group.add(lampLight);

    return { floorLamp: lampLight, lampShade: shade, lampShadeMat };
}

function buildPlant(group, mats) {
    const p = APARTMENT.furniture.plant.box;
    const px = (p.minX + p.maxX) / 2; // 5.35
    const pz = (p.minZ + p.maxZ) / 2; // 3.55
    cylinder(group, 0.2, 0.26, 0.34, mats.terracotta, px, 0.17, pz, { name: 'plant-pot' });
    cylinder(group, 0.03, 0.05, 0.95, mats.woodDark, px, 0.62, pz, { name: 'plant-trunk' });
    for (const [dx, dy, dz, r, mat] of [
        [0.12, 1.25, 0.05, 0.4, mats.green],
        [-0.14, 1.42, -0.06, 0.32, mats.greenDark],
        [0.05, 1.55, -0.12, 0.26, mats.green],
        [-0.02, 1.1, 0.14, 0.3, mats.greenDark]
    ]) {
        const leaf = new Mesh(new IcosahedronGeometry(r, 1), mat);
        leaf.position.set(px + dx, dy, pz + dz);
        leaf.castShadow = true;
        leaf.name = 'plant-leaf';
        group.add(leaf);
    }
}

function buildWallArt(group, mats) {
    const B = APARTMENT.bounds;
    const t = B.wallThickness;
    // Dos cuadros en la pared sur (miran hacia la sala, es decir, hacia −z)
    plane(group, 0.55, 0.7, mats.artA, -1.9, 1.72, B.maxZ - t - 0.015, {
        ry: Math.PI,
        name: 'art-1'
    });
    box(group, 0.61, 0.76, 0.03, mats.woodDark, -1.9, 1.72, B.maxZ - t - 0.02, {
        name: 'art-1-frame'
    });
    plane(group, 0.5, 0.62, mats.artB, 1.4, 1.68, B.maxZ - t - 0.015, {
        ry: Math.PI,
        name: 'art-2'
    });
    box(group, 0.56, 0.68, 0.03, mats.woodMid, 1.4, 1.68, B.maxZ - t - 0.02, {
        name: 'art-2-frame'
    });
    // Un cuadro pequeño en la pilastra entre ventanas (mira hacia +z)
    plane(group, 0.42, 0.52, mats.artC, -0.9, 1.66, B.minZ + t + 0.015, { name: 'art-3' });
    box(group, 0.48, 0.58, 0.03, mats.woodDark, -0.9, 1.66, B.minZ + t + 0.02, {
        name: 'art-3-frame'
    });
}

// ── Rincón de estudio: escritorio, silla y pizarra ──────────────────────

function buildStudyCorner(group, mats) {
    // Escritorio contra la pared norte
    const d = APARTMENT.furniture.desk.box;
    const dx = (d.minX + d.maxX) / 2; // -5.05
    const dz = (d.minZ + d.maxZ) / 2; // -3.65
    box(group, d.maxX - d.minX, 0.06, d.maxZ - d.minZ, mats.woodMid, dx, 0.71, dz, {
        name: 'desk-top'
    });
    box(group, 0.05, 0.68, d.maxZ - d.minZ, mats.woodDark, d.minX + 0.03, 0.34, dz, {
        name: 'desk-side'
    });
    box(group, 0.05, 0.68, d.maxZ - d.minZ, mats.woodDark, d.maxX - 0.03, 0.34, dz, {
        name: 'desk-side'
    });
    box(group, d.maxX - d.minX, 0.68, 0.04, mats.woodDark, dx, 0.34, d.minZ + 0.02, {
        name: 'desk-back'
    });

    // Monitor (pantalla mirando al sur +Z) + teclado + taza + papeles
    const monitorScreenMat = mats.monitor.clone();
    box(group, 0.56, 0.34, 0.02, mats.plasticBlack, -5.3, 0.9, -3.5, { name: 'monitor-frame' });
    const monitorScreen = plane(group, 0.52, 0.31, monitorScreenMat, -5.3, 0.9, -3.488, {
        name: 'monitor-screen'
    });
    box(group, 0.14, 0.04, 0.18, mats.plasticBlack, -5.3, 0.74, -3.52, { name: 'monitor-stand' });
    box(group, 0.04, 0.16, 0.03, mats.plasticBlack, -5.3, 0.82, -3.52, { name: 'monitor-neck' });
    box(group, 0.42, 0.02, 0.13, mats.plasticBlack, -4.7, 0.75, -3.55, {
        ry: 0.08,
        name: 'keyboard'
    });
    cylinder(group, 0.035, 0.035, 0.1, mats.fabricAccent, -4.35, 0.79, -3.6, { name: 'desk-mug' });
    box(group, 0.2, 0.012, 0.27, mats.paper, -4.6, 0.75, -3.75, { ry: 0.35, name: 'papers' });

    // Lámpara de escritorio (SpotLight articulado hacia el área de trabajo)
    const deskShadeMat = new MeshStandardMaterial({
        color: 0x1a1208,
        emissive: 0xffc27a,
        emissiveIntensity: 1.2
    });
    cylinder(group, 0.07, 0.09, 0.02, mats.steelDark, -4.45, 0.745, -3.7, {
        name: 'desk-lamp-base'
    });
    cylinder(group, 0.01, 0.01, 0.16, mats.steelDark, -4.45, 0.83, -3.7, {
        name: 'desk-lamp-pole'
    });
    box(group, 0.02, 0.09, 0.1, mats.plasticBlack, -4.45, 0.93, -3.68, {
        rz: 0.5,
        name: 'desk-lamp-arm'
    });
    const deskLampShade = cylinder(group, 0.025, 0.055, 0.06, deskShadeMat, -4.41, 0.91, -3.65, {
        cast: false,
        name: 'desk-lamp-shade'
    });
    const deskLight = new SpotLight(0xffc27a, 6.0, 3.4, Math.PI / 3.8, 0.55, 2);
    deskLight.name = 'study-desk-lamp';
    deskLight.position.set(-4.41, 0.91, -3.65);
    deskLight.target.position.set(-4.85, 0.74, -3.55);
    deskLight.castShadow = false;
    group.add(deskLight.target);
    group.add(deskLight);

    // Silla de escritorio (respaldo en lado +Z mirando al escritorio norte)
    const ch = APARTMENT.furniture.deskChair.box;
    const chx = (ch.minX + ch.maxX) / 2; // -5.1
    const chz = (ch.minZ + ch.maxZ) / 2; // -2.85
    cylinder(group, 0.22, 0.26, 0.04, mats.steelDark, chx, 0.02, chz, {
        name: 'office-chair-base'
    });
    cylinder(group, 0.03, 0.03, 0.42, mats.steelDark, chx, 0.25, chz, {
        name: 'office-chair-pole'
    });
    cylinder(group, 0.24, 0.24, 0.07, mats.fabricOlive, chx, 0.47, chz, {
        name: 'office-chair-seat'
    });
    box(group, 0.36, 0.48, 0.05, mats.fabricOlive, chx, 0.72, chz + 0.24, {
        rx: 0.12,
        name: 'office-chair-back'
    });
    cylinder(group, 0.015, 0.015, 0.22, mats.steelDark, chx, 0.48, chz + 0.22, {
        rx: 0.35,
        name: 'office-chair-arm'
    });

    // Pizarra blanca con ruedas
    const wb = APARTMENT.furniture.whiteboard.box;
    const wx = (wb.minX + wb.maxX) / 2; // -2.6
    const wz = (wb.minZ + wb.maxZ) / 2; // -1.1
    const wbGroup = new Group();
    wbGroup.position.set(wx, 0, wz);
    wbGroup.rotation.y = 0.3;
    box(wbGroup, 1.8, 1.1, 0.06, mats.trim, 0, 1.4, 0, { name: 'whiteboard-frame' });
    plane(wbGroup, 1.72, 1.02, mats.whiteboard, 0, 1.4, 0.035, { name: 'whiteboard-surface' });
    for (const [lx, lz] of [
        [-0.75, -0.4],
        [0.75, -0.4],
        [-0.75, 0.4],
        [0.75, 0.4]
    ]) {
        cylinder(wbGroup, 0.02, 0.02, 0.85, mats.steelDark, lx, 0.425, lz, {
            name: 'whiteboard-leg'
        });
    }
    for (const [lx, lz] of [
        [-0.75, -0.4],
        [0.75, -0.4],
        [-0.75, 0.4],
        [0.75, 0.4]
    ]) {
        const wheel = new Mesh(new CylinderGeometry(0.035, 0.035, 0.02, 12), mats.plasticBlack);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(lx, 0.04, lz);
        wheel.castShadow = false;
        wheel.name = 'whiteboard-wheel';
        wbGroup.add(wheel);
    }
    group.add(wbGroup);

    // Foco de riel dirigido a la pizarra (APARTMENT.lights.studySpot)
    const spotCfg = APARTMENT.lights.studySpot || {
        position: [-2.35, 2.52, -2.15],
        target: [-2.6, 1.4, -1.1]
    };
    const [sx, sy, sz] = spotCfg.position;
    box(group, 0.46, 0.03, 0.04, mats.steelDark, sx, APARTMENT.bounds.height - 0.02, sz, {
        cast: false,
        name: 'study-spot-rail'
    });
    cylinder(group, 0.045, 0.05, 0.14, mats.steelDark, sx, sy, sz, {
        rx: 0.72,
        cast: false,
        name: 'study-spot-housing'
    });
    const studySpotLensMat = mats.warmEmissive.clone();
    const studySpotLens = cylinder(
        group,
        0.038,
        0.038,
        0.015,
        studySpotLensMat,
        sx,
        sy - 0.04,
        sz + 0.04,
        {
            rx: 0.72,
            cast: false,
            name: 'study-spot-lens'
        }
    );
    const studySpot = new SpotLight(0xffe2b8, 9, 6.5, Math.PI / 5, 0.5, 2);
    studySpot.name = 'study-whiteboard-spot';
    studySpot.position.set(sx, sy, sz);
    studySpot.target.position.set(...spotCfg.target);
    studySpot.castShadow = false;
    group.add(studySpot.target);
    group.add(studySpot);

    return {
        deskLight,
        deskLampShade,
        deskShadeMat,
        monitorScreen,
        monitorScreenMat,
        studySpot,
        studySpotLens,
        studySpotLensMat
    };
}

// ── Iluminación base ────────────────────────────────────────────────────

function buildLights(group, mats, B) {
    const hemi = new HemisphereLight(0x33406b, 0x191410, 0.4);
    hemi.name = 'hemisphere';
    group.add(hemi);

    const ambient = new AmbientLight(0xffe3c0, 0.12);
    ambient.name = 'ambient';
    group.add(ambient);

    // Luna entrando por las ventanas (única luz con sombras, suave)
    const [mx, my, mz] = APARTMENT.lights.moon.position;
    const moon = new DirectionalLight(0x9db8ff, 0.55);
    moon.position.set(mx, my, mz);
    moon.castShadow = true;
    const moonShadowSize = typeof window !== 'undefined' && window.innerWidth < 768 ? 1024 : 2048;
    moon.shadow.mapSize.set(moonShadowSize, moonShadowSize);
    moon.shadow.camera.left = -10;
    moon.shadow.camera.right = 10;
    moon.shadow.camera.top = 10;
    moon.shadow.camera.bottom = -10;
    moon.shadow.camera.near = 2;
    moon.shadow.camera.far = 55;
    moon.shadow.bias = -0.0004;
    moon.shadow.normalBias = 0.03;
    moon.name = 'moon-light';
    group.add(moon);
    const target = new Mesh(
        new BoxGeometry(0.01, 0.01, 0.01),
        new MeshBasicMaterial({ visible: false })
    );
    target.position.set(...APARTMENT.lights.moon.target);
    group.add(target);
    moon.target = target;

    // Cálidas luces de techo empotradas agrupadas por zona (con anillo metálico)
    const baseCanMat = new MeshStandardMaterial({
        color: 0x111111,
        emissive: 0xffe2b8,
        emissiveIntensity: 1.6
    });
    const canMatByZone = {
        living: baseCanMat.clone(),
        study: baseCanMat.clone(),
        kitchen: baseCanMat.clone()
    };
    baseCanMat.dispose();
    const cansByZone = {
        living: { lights: [], meshes: [] },
        study: { lights: [], meshes: [] },
        kitchen: { lights: [], meshes: [] }
    };

    const trimGeo = new TorusGeometry(0.132, 0.014, 8, 24);
    for (const can of APARTMENT.lights.cans) {
        const zoneId = can.zone && cansByZone[can.zone] ? can.zone : 'living';
        const mesh = cylinder(
            group,
            0.11,
            0.13,
            0.02,
            canMatByZone[zoneId],
            can.x,
            B.height - 0.02,
            can.z,
            {
                cast: false,
                name: `ceiling-can-${zoneId}`
            }
        );
        const trimRing = new Mesh(trimGeo, mats.steelLight);
        trimRing.rotation.x = Math.PI / 2;
        trimRing.position.set(can.x, B.height - 0.012, can.z);
        trimRing.castShadow = false;
        trimRing.name = `ceiling-can-trim-${zoneId}`;
        group.add(trimRing);

        const light = new PointLight(0xffd9a8, 10, 9.5, 2);
        light.position.set(can.x, B.height - 0.3, can.z);
        light.name = `can-light-${zoneId}`;
        group.add(light);
        cansByZone[zoneId].meshes.push(mesh);
        cansByZone[zoneId].lights.push(light);
    }

    return { hemi, ambient, moon, cansByZone, canMatByZone };
}

// ── Interruptores físicos 3D en pared (living, study, kitchen) ──────────

function buildWallSwitches(group, mats, zones) {
    const switches = {};
    const hitMat = new MeshBasicMaterial({ visible: false });

    for (const [zoneId, cfg] of Object.entries(APARTMENT.switches || {})) {
        const swGroup = new Group();
        swGroup.name = `wall-switch-${zoneId}`;
        swGroup.position.set(cfg.x, cfg.y, cfg.z);
        swGroup.rotation.y = cfg.rotY || 0;

        box(swGroup, 0.09, 0.14, 0.014, mats.ivory, 0, 0, 0, {
            cast: false,
            name: `switch-plate-${zoneId}`
        });
        box(swGroup, 0.056, 0.096, 0.008, mats.steelDark, 0, 0, 0.009, {
            cast: false,
            name: `switch-bezel-${zoneId}`
        });

        const rocker = box(swGroup, 0.038, 0.056, 0.016, mats.ivory, 0, 0.006, 0.015, {
            rx: -0.22,
            cast: false,
            name: `switch-rocker-${zoneId}`
        });
        rocker.userData.zoneSwitch = zoneId;

        const ledMat = new MeshStandardMaterial({
            color: 0x1a1208,
            emissive: 0xffc98a,
            emissiveIntensity: 1.4,
            roughness: 0.3
        });
        const ledMesh = box(swGroup, 0.016, 0.006, 0.006, ledMat, 0, -0.034, 0.014, {
            cast: false,
            name: `switch-led-${zoneId}`
        });

        const hitTarget = new Mesh(new BoxGeometry(0.28, 0.34, 0.16), hitMat);
        hitTarget.position.set(0, 0, 0.04);
        hitTarget.name = `switch-hit-${zoneId}`;
        hitTarget.userData.zoneSwitch = zoneId;
        swGroup.add(hitTarget);

        group.add(swGroup);

        if (zones[zoneId]?.emissives) {
            zones[zoneId].emissives.push({
                id: `${zoneId}-switch-led`,
                mesh: ledMesh,
                material: ledMat,
                baseIntensity: ledMat.emissiveIntensity,
                baseColor: '#ffc98a'
            });
        }

        switches[zoneId] = {
            zoneId,
            group: swGroup,
            hitTarget,
            rocker,
            ledMat,
            position: { x: cfg.x, y: cfg.y, z: cfg.z }
        };
    }

    const updateSwitchVisual = (zoneId, enabled) => {
        if (!Object.hasOwn(switches, zoneId)) return false;
        switches[zoneId].rocker.rotation.x = enabled ? -0.22 : 0.22;
        return true;
    };

    return { switches, updateSwitchVisual };
}

function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
