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
    Object3D,
    Mesh,
    MeshStandardMaterial,
    MeshPhysicalMaterial,
    MeshBasicMaterial,
    BufferGeometry,
    Float32BufferAttribute,
    BoxGeometry,
    PlaneGeometry,
    CylinderGeometry,
    SphereGeometry,
    TubeGeometry,
    InstancedMesh,
    CatmullRomCurve3,
    Matrix4,
    Euler,
    Quaternion,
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
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { APARTMENT, getAllColliders } from './config.js';
import { mulberry32 } from '../utils/math.js';
import {
    createFloorTexture,
    createFabricTexture,
    createCounterTexture,
    createRugTexture,
    createPlasterBumpTexture,
    createWoodGrainTexture,
    createBacksplashTexture,
    createBrushedMetalTexture,
    createFloorAoTexture,
    createCeilingAoTexture,
    createWhiteboardTexture,
    createMonitorTexture,
    createTvScreenTexture,
    createAbstractArtTexture,
    createTakeoutTexture,
    createChessTexture,
    createPlaqueTexture,
    createCerealTexture,
    createApartmentEnvironmentTexture,
    createFlatNormalStubTexture,
    createNeutralLinearStubTexture,
    disposeApartmentTexture,
    loadApartmentPbrMaps
} from './textures.js';
import {
    createApartmentGiUniforms,
    attachCyclesGiToMaterial,
    loadApartmentGiMaps
} from './cycles-gi.js';

// ── Utilidades y pooling de geometrías ──────────────────────────────────

const _instPos = new Vector3();
const _instEuler = new Euler();
const _instQuat = new Quaternion();
const _instScale = new Vector3();
const _instMat = new Matrix4();

function attachUv1(geo) {
    if (geo?.attributes?.uv && !geo.attributes.uv1) {
        geo.setAttribute('uv1', geo.attributes.uv.clone());
    }
    return geo;
}

/**
 * Esculpe una hoja botánica curvada (ficus lyrata / planta de interior) en un
 * único BufferGeometry ligero para instanciarse en decenas de hojas reales.
 */
function createBotanicalLeafGeometry() {
    const segLen = 5;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segLen; i++) {
        const t = i / segLen; // 0 = pecíolo, 1 = punta
        // Silueta orgánica de hoja ancha (estrecha en base, ancha a t=0.62, punta suave)
        const halfW =
            Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.145 * (1 + 0.12 * Math.sin(t * Math.PI * 3));
        const len = t * 0.34;
        // Caída natural en arco + ligero canal en la nervadura central
        const archY = Math.sin(t * Math.PI) * 0.045 - t * t * 0.055;
        const cupY = halfW * 0.18;

        // 3 vértices por fila: borde izq, nervadura central, borde der
        positions.push(-halfW, archY + cupY, len);
        uvs.push(0, t);

        positions.push(0, archY, len);
        uvs.push(0.5, t);

        positions.push(halfW, archY + cupY, len);
        uvs.push(1, t);
    }

    for (let i = 0; i < segLen; i++) {
        const row = i * 3;
        const next = (i + 1) * 3;
        // Lado izquierdo
        indices.push(row, next, row + 1);
        indices.push(row + 1, next, next + 1);
        // Lado derecho
        indices.push(row + 1, next + 1, row + 2);
        indices.push(row + 2, next + 1, next + 2);
    }

    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
}

function createGeometryPool() {
    let unitBox = null;
    let unitRoundedBox = null;
    let unitBeveledBox = null;
    let unitPlane = null;
    let unitSphere12x10 = null;
    let unitLeaf = null;
    const unitCylinders = new Map();
    const customCylinders = new Map();

    return {
        box() {
            if (!unitBox) unitBox = attachUv1(new BoxGeometry(1, 1, 1));
            return unitBox;
        },
        roundedBox() {
            if (!unitRoundedBox) unitRoundedBox = new RoundedBoxGeometry(1, 1, 1, 2, 0.14);
            return unitRoundedBox;
        },
        beveledBox() {
            if (!unitBeveledBox) unitBeveledBox = new RoundedBoxGeometry(1, 1, 1, 1, 0.032);
            return unitBeveledBox;
        },
        plane() {
            if (!unitPlane) unitPlane = attachUv1(new PlaneGeometry(1, 1));
            return unitPlane;
        },
        sphere() {
            if (!unitSphere12x10) unitSphere12x10 = new SphereGeometry(1, 12, 10);
            return unitSphere12x10;
        },
        leaf() {
            if (!unitLeaf) unitLeaf = createBotanicalLeafGeometry();
            return unitLeaf;
        },
        unitCylinder(seg = 16) {
            let geo = unitCylinders.get(seg);
            if (!geo) {
                geo = new CylinderGeometry(1, 1, 1, seg);
                unitCylinders.set(seg, geo);
            }
            return geo;
        },
        customCylinder(rTop, rBottom, h, seg = 16, heightSeg = 1, openEnded = false) {
            const key = `${rTop}|${rBottom}|${h}|${seg}|${heightSeg}|${openEnded ? 1 : 0}`;
            let geo = customCylinders.get(key);
            if (!geo) {
                geo = new CylinderGeometry(rTop, rBottom, h, seg, heightSeg, openEnded);
                customCylinders.set(key, geo);
            }
            return geo;
        }
    };
}

function instancedGroup(
    parent,
    geo,
    mat,
    entries,
    { cast = true, receive = true, name = '' } = {}
) {
    const mesh = new InstancedMesh(geo, mat, entries.length);
    for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (e.matrix) {
            mesh.setMatrixAt(i, e.matrix);
        } else {
            _instPos.set(e.x ?? 0, e.y ?? 0, e.z ?? 0);
            if (e.quaternion) {
                _instQuat.copy(e.quaternion);
            } else {
                _instEuler.set(e.rx ?? 0, e.ry ?? 0, e.rz ?? 0);
                _instQuat.setFromEuler(_instEuler);
            }
            _instScale.set(e.sx ?? 1, e.sy ?? 1, e.sz ?? 1);
            _instMat.compose(_instPos, _instQuat, _instScale);
            mesh.setMatrixAt(i, _instMat);
        }
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    if (name) mesh.name = name;
    parent.add(mesh);
    return mesh;
}

function createMeshHelpers(pool) {
    function box(
        parent,
        w,
        h,
        d,
        material,
        x,
        y,
        z,
        {
            rx = 0,
            ry = 0,
            rz = 0,
            cast = true,
            receive = true,
            name = '',
            dedicatedGeometry = false,
            bevel = false,
            rounded = false
        } = {}
    ) {
        const geo = dedicatedGeometry
            ? new BoxGeometry(w, h, d)
            : rounded
              ? pool.roundedBox()
              : bevel
                ? pool.beveledBox()
                : pool.box();
        const mesh = new Mesh(geo, material);
        if (!dedicatedGeometry) mesh.scale.set(w, h, d);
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
        {
            rx = 0,
            ry = 0,
            rz = 0,
            cast = true,
            receive = true,
            name = '',
            seg = 16,
            heightSeg = 1,
            openEnded = false
        } = {}
    ) {
        const isUnitEligible = rTop === rBottom && !openEnded && heightSeg === 1;
        const geo = isUnitEligible
            ? pool.unitCylinder(seg)
            : pool.customCylinder(rTop, rBottom, h, seg, heightSeg, openEnded);
        const mesh = new Mesh(geo, material);
        if (isUnitEligible) mesh.scale.set(rTop, h, rTop);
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

    function plane(
        parent,
        w,
        h,
        material,
        x,
        y,
        z,
        { ry = 0, rz = 0, rx = 0, name = '', dedicatedGeometry = false } = {}
    ) {
        const mesh = new Mesh(dedicatedGeometry ? new PlaneGeometry(w, h) : pool.plane(), material);
        if (!dedicatedGeometry) mesh.scale.set(w, h, 1);
        mesh.position.set(x, y, z);
        if (ry) mesh.rotation.y = ry;
        if (rz) mesh.rotation.z = rz;
        if (rx) mesh.rotation.x = rx;
        mesh.receiveShadow = true;
        if (name) mesh.name = name;
        parent.add(mesh);
        return mesh;
    }

    return { pool, box, cylinder, plane };
}

function createWarmEmissiveMaterial(intensity = 1.4, { doubleSide = false } = {}) {
    const opts = {
        color: 0x1e1812,
        emissive: 0xffd7ad,
        emissiveIntensity: intensity,
        roughness: 0.45
    };
    if (doubleSide) opts.side = DoubleSide;
    return new MeshStandardMaterial(opts);
}

// ── Materiales PBR físicos calibrados (albedos neutros y micro-relieve) ──

function createMaterials() {
    const plasterBump = createPlasterBumpTexture();
    const brushedMetal = createBrushedMetalTexture();
    const floorAo = createFloorAoTexture(APARTMENT.bounds, APARTMENT.furniture);
    const ceilingAo = createCeilingAoTexture();
    const flatNormal = createFlatNormalStubTexture();
    const neutralLinear = createNeutralLinearStubTexture();

    const floor = new MeshStandardMaterial({
        map: createFloorTexture(),
        normalMap: flatNormal,
        roughnessMap: neutralLinear,
        aoMap: floorAo,
        aoMapIntensity: 0.85,
        roughness: 0.46,
        metalness: 0.02
    });
    const makeFabric = (hex, sheenHex, variation = 8) =>
        new MeshPhysicalMaterial({
            map: createFabricTexture(hex, variation),
            normalMap: flatNormal,
            roughness: 0.92,
            metalness: 0.0,
            sheen: 0.58,
            sheenRoughness: 0.78,
            sheenColor: new Color(sheenHex)
        });

    return {
        // Paredes y techo en blanco arquitectónico cálido-neutro (fiel a 2700K / 4000K / 6500K)
        wall: new MeshStandardMaterial({
            color: 0xe4e0d8,
            roughness: 0.9,
            bumpMap: plasterBump,
            bumpScale: 0.004
        }),
        ceiling: new MeshStandardMaterial({
            color: 0xf1efe9,
            roughness: 0.94,
            bumpMap: plasterBump,
            bumpScale: 0.003,
            aoMap: ceilingAo,
            aoMapIntensity: 0.75
        }),
        baseboard: new MeshStandardMaterial({ color: 0xe2ddd4, roughness: 0.58 }),
        trim: new MeshStandardMaterial({
            map: createWoodGrainTexture('#85684a', '#5c442d'),
            roughness: 0.54
        }),
        floor,
        woodDark: new MeshStandardMaterial({
            map: createWoodGrainTexture('#3d2c1e', '#24180f'),
            roughness: 0.42
        }),
        woodMid: new MeshStandardMaterial({
            map: createWoodGrainTexture('#694b30', '#48321e'),
            roughness: 0.48
        }),
        woodLight: new MeshStandardMaterial({
            map: createWoodGrainTexture('#9e7c58', '#775a3c'),
            roughness: 0.55
        }),
        counter: new MeshPhysicalMaterial({
            map: createCounterTexture(),
            normalMap: flatNormal,
            roughness: 0.3,
            metalness: 0.02,
            clearcoat: 0.22,
            clearcoatRoughness: 0.28
        }),
        backsplash: new MeshStandardMaterial({
            map: createBacksplashTexture(),
            roughness: 0.3
        }),
        fabricBrown: makeFabric('#6e4c34', '#9e7c62', 8),
        fabricCushion: makeFabric('#7c593e', '#ad8b6f', 8),
        fabricAccent: makeFabric('#a65032', '#cf8467', 9),
        fabricOlive: makeFabric('#676846', '#989a78', 8),
        curtain: new MeshStandardMaterial({
            color: 0xe6e2da,
            roughness: 0.92,
            metalness: 0.0,
            transparent: true,
            opacity: 0.88,
            side: DoubleSide
        }),
        steel: new MeshStandardMaterial({
            color: 0xa2aab5,
            metalness: 0.78,
            roughness: 0.62,
            roughnessMap: brushedMetal,
            bumpMap: brushedMetal,
            bumpScale: 0.002
        }),
        steelLight: new MeshStandardMaterial({
            color: 0xcfd3d9,
            metalness: 0.5,
            roughness: 0.92,
            roughnessMap: brushedMetal,
            bumpMap: brushedMetal,
            bumpScale: 0.002
        }),
        steelDark: new MeshStandardMaterial({
            color: 0x262a32,
            metalness: 0.82,
            roughness: 0.36
        }),
        brass: new MeshStandardMaterial({
            color: 0xd4ae68,
            metalness: 0.88,
            roughness: 0.24
        }),
        plasticBlack: new MeshStandardMaterial({ color: 0x181a1f, roughness: 0.42 }),
        glass: new MeshStandardMaterial({
            color: 0xa8c2d4,
            roughness: 0.06,
            metalness: 0.12,
            envMapIntensity: 1.4,
            transparent: true,
            opacity: 0.18,
            side: DoubleSide
        }),
        paper: new MeshStandardMaterial({ color: 0xedeae0, roughness: 0.86 }),
        ceramic: new MeshStandardMaterial({
            color: 0xe2ded4,
            roughness: 0.22
        }),
        green: new MeshStandardMaterial({
            color: 0x2d5e37,
            roughness: 0.42,
            side: DoubleSide
        }),
        greenDark: new MeshStandardMaterial({
            color: 0x21482a,
            roughness: 0.46,
            side: DoubleSide
        }),
        terracotta: new MeshStandardMaterial({
            color: 0xa66141,
            roughness: 0.84,
            bumpMap: plasterBump,
            bumpScale: 0.005
        }),
        ivory: new MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.4 }),
        rug: new MeshPhysicalMaterial({
            map: createRugTexture(),
            normalMap: flatNormal,
            roughness: 0.96,
            sheen: 0.48,
            sheenRoughness: 0.85,
            sheenColor: new Color(0xdcd4c6)
        }),
        doorWood: new MeshStandardMaterial({
            map: createWoodGrainTexture('#6e4d32', '#4c3420'),
            roughness: 0.58
        }),
        doorGlow: new MeshStandardMaterial({
            color: 0x000000,
            emissive: 0xffba78,
            emissiveIntensity: 0.55
        }),
        whiteboard: new MeshStandardMaterial({
            map: createWhiteboardTexture(),
            roughness: 0.26
        }),
        monitor: new MeshStandardMaterial({
            color: 0x0a0c14,
            map: createMonitorTexture(),
            emissive: 0xffffff,
            emissiveMap: createMonitorTexture(),
            emissiveIntensity: 1.05,
            roughness: 0.14
        }),
        tvScreen: new MeshStandardMaterial({
            color: 0x05070b,
            map: createTvScreenTexture(),
            emissive: 0xffffff,
            emissiveMap: createTvScreenTexture(),
            emissiveIntensity: 0.5,
            roughness: 0.68,
            metalness: 0.0,
            envMapIntensity: 0.22
        }),
        microwaveGlass: new MeshStandardMaterial({
            color: 0x0b0f17,
            roughness: 0.12,
            metalness: 0.32
        }),
        takeout: new MeshStandardMaterial({ map: createTakeoutTexture(), roughness: 0.72 }),
        chess: new MeshStandardMaterial({
            map: createChessTexture(),
            roughness: 0.3
        }),
        plaque: new MeshStandardMaterial({
            map: createPlaqueTexture('4A'),
            roughness: 0.36,
            metalness: 0.7,
            side: DoubleSide
        }),
        artA: new MeshStandardMaterial({
            map: createAbstractArtTexture(1),
            roughness: 0.24
        }),
        artB: new MeshStandardMaterial({
            map: createAbstractArtTexture(2),
            roughness: 0.24
        }),
        artC: new MeshStandardMaterial({
            map: createAbstractArtTexture(3),
            roughness: 0.24
        }),
        cerealRed: new MeshStandardMaterial({
            map: createCerealTexture('OATS', '#b3252e', '#7a1820'),
            roughness: 0.74
        }),
        cerealBlue: new MeshStandardMaterial({
            map: createCerealTexture('FLAKES', '#25549e', '#16305c'),
            roughness: 0.74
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
    const pool = createGeometryPool();
    const h = createMeshHelpers(pool);
    const B = APARTMENT.bounds;

    const createdEnvironment = !scene.environment;
    if (createdEnvironment) {
        scene.environment = createApartmentEnvironmentTexture();
    }
    scene.environmentIntensity = 0.55;

    const giState = createApartmentGiUniforms();
    attachCyclesGiToMaterial(mats.wall, giState.uniforms, { giScale: 1.0, aoScale: 1.0 });
    attachCyclesGiToMaterial(mats.ceiling, giState.uniforms, { giScale: 1.08, aoScale: 0.9 });
    attachCyclesGiToMaterial(mats.floor, giState.uniforms, { giScale: 1.0, aoScale: 1.0 });
    attachCyclesGiToMaterial(mats.baseboard, giState.uniforms, { giScale: 0.9, aoScale: 0.85 });
    attachCyclesGiToMaterial(mats.backsplash, giState.uniforms, { giScale: 0.95, aoScale: 0.85 });
    attachCyclesGiToMaterial(mats.rug, giState.uniforms, { giScale: 0.95, aoScale: 0.85 });

    loadApartmentPbrMaps({
        floorMat: mats.floor,
        counterMat: mats.counter,
        fabricMats: [
            mats.fabricBrown,
            mats.fabricCushion,
            mats.fabricAccent,
            mats.fabricOlive,
            mats.rug
        ],
        onTextureReady
    });

    loadApartmentGiMaps({
        giUniforms: giState.uniforms,
        onReady: () => {
            // Swap procedural fallback aoMap to shared 1x1 white stub with intensity 0
            // (0 shader recompilation + disposes fallback CanvasTextures to free VRAM)
            const neutralStub = createNeutralLinearStubTexture();
            const prevFloorAo = mats.floor.aoMap;
            const prevCeilingAo = mats.ceiling.aoMap;
            mats.floor.aoMap = neutralStub;
            mats.floor.aoMapIntensity = 0;
            mats.ceiling.aoMap = neutralStub;
            mats.ceiling.aoMapIntensity = 0;
            if (prevFloorAo && prevFloorAo !== neutralStub) {
                disposeApartmentTexture('floor-contact-ao', prevFloorAo);
            }
            if (prevCeilingAo && prevCeilingAo !== neutralStub) {
                disposeApartmentTexture('ceiling-cove-ao', prevCeilingAo);
            }
        },
        onTextureReady
    });

    const perimeterWallEntries = [];
    buildShell(group, mats, B, h, perimeterWallEntries);
    buildWindows(group, mats, B, h, perimeterWallEntries);
    buildDoors(group, mats, B, h, perimeterWallEntries);
    if (perimeterWallEntries.length > 0) {
        instancedGroup(group, pool.box(), mats.wall, perimeterWallEntries, {
            name: 'wall-perimeter'
        });
    }
    const kitchen = buildKitchen(group, mats, h);
    const living = buildLivingRoom(group, mats, h);
    const study = buildStudyCorner(group, mats, h);
    const baseLights = buildLights(group, mats, B, h);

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
                {
                    id: 'living-laptop-screen',
                    mesh: living.laptopScreen,
                    material: living.laptopScreenMat,
                    baseIntensity: living.laptopScreenMat.emissiveIntensity,
                    baseColor: '#ffffff'
                },
                {
                    id: 'living-can-mesh',
                    mesh: baseLights.cansByZone.living.meshes[0],
                    meshes: baseLights.cansByZone.living.meshes,
                    material: baseLights.canMatByZone.living,
                    baseIntensity: baseLights.canMatByZone.living.emissiveIntensity,
                    baseColor: '#ffe2b8'
                }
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

    const { switches, updateSwitchVisual } = buildWallSwitches(group, mats, zones, h);

    const protectedMeshes = new Set();
    for (const z of Object.values(zones)) {
        for (const e of z.emissives || []) {
            if (e.mesh) protectedMeshes.add(e.mesh);
            if (Array.isArray(e.meshes)) {
                for (const m of e.meshes) if (m) protectedMeshes.add(m);
            }
        }
    }
    for (const sw of Object.values(switches)) {
        if (sw.rocker) protectedMeshes.add(sw.rocker);
        if (sw.hitTarget) protectedMeshes.add(sw.hitTarget);
    }
    batchStaticMeshes(group, protectedMeshes);

    // Freeze transforms on all static meshes/groups (skip dynamic wall switch rockers)
    const dynamicObjects = new Set(
        Object.values(switches)
            .map((sw) => sw?.rocker)
            .filter(Boolean)
    );
    group.updateMatrixWorld(true);
    group.traverse((obj) => {
        if (!dynamicObjects.has(obj)) {
            obj.matrixAutoUpdate = false;
        }
    });

    let disposed = false;
    const dispose = () => {
        if (disposed) return;
        disposed = true;
        const geos = new Set();
        const disposedMats = new Set();
        group.traverse((obj) => {
            if (obj.geometry) geos.add(obj.geometry);
            if (obj.material) {
                if (Array.isArray(obj.material)) {
                    for (const m of obj.material) if (m) disposedMats.add(m);
                } else {
                    disposedMats.add(obj.material);
                }
            }
            if (obj.isLight && typeof obj.dispose === 'function') {
                obj.dispose();
            }
        });
        for (const geo of geos) geo.dispose?.();
        for (const mat of disposedMats) mat.dispose?.();
        giState.dispose();
        if (createdEnvironment && scene?.environment) {
            scene.environment = null;
        }
        group.clear();
        scene?.remove?.(group);
    };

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
        giUniforms: giState.uniforms,
        zones,
        switches,
        updateSwitchVisual,
        dispose
    };
}

const PROTECTED_STATIC_NAMES = new Set([
    'floor',
    'ceiling',
    'wall-north',
    'baseboard',
    'window-frame',
    'window-mullion',
    'door-jamb',
    'door-handle',
    'cabinet-handle',
    'fridge-handle',
    'console-handle',
    'dna-rung',
    'shelf-board',
    'couch-base',
    'couch-arm',
    'couch-leg',
    'coffee-table-top',
    'desk-top',
    'fridge',
    'island-base',
    'whiteboard-frame',
    'whiteboard-wheel',
    'fruit-orange',
    'ceiling-can-trim',
    'books',
    'calibration-pedestal',
    'calibration-matte-sphere',
    'calibration-metal-cylinder',
    'calibration-gray-card',
    'monitor-frame',
    'monitor-screen',
    'tv-frame',
    'tv-screen',
    'office-chair-seat',
    'office-chair-back',
    'microwave',
    'microwave-window',
    'art-1',
    'art-1-frame',
    'art-2',
    'art-2-frame',
    'art-3',
    'art-3-frame',
    'laptop-base',
    'laptop-lid',
    'laptop-screen'
]);

/**
 * Combines eligible static Meshes and InstancedMeshes across the apartment hierarchy
 * sharing identical (geometry, material, castShadow, receiveShadow) into unified
 * world-space InstancedMeshes to cut draw calls cleanly with zero Box3 drift.
 */
function batchStaticMeshes(group, protectedMeshes) {
    group.updateMatrixWorld(true);
    const buckets = new Map();
    group.traverse((obj) => {
        if (obj === group || !obj.isMesh) return;
        if (protectedMeshes.has(obj)) return;
        if (obj.name && PROTECTED_STATIC_NAMES.has(obj.name)) return;
        if (obj.children && obj.children.length > 0) return;
        if (!obj.geometry || !obj.material || Array.isArray(obj.material)) return;
        if (obj.isInstancedMesh && obj.instanceColor) return;

        const key = `${obj.geometry.uuid}|${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
        let list = buckets.get(key);
        if (!list) {
            list = [];
            buckets.set(key, list);
        }
        list.push(obj);
    });

    let batchIndex = 0;
    const tmpMat = new Matrix4();
    for (const list of buckets.values()) {
        if (list.length < 2) continue;
        const first = list[0];
        const entries = [];
        for (const obj of list) {
            if (obj.isInstancedMesh) {
                for (let k = 0; k < obj.count; k++) {
                    obj.getMatrixAt(k, tmpMat);
                    entries.push({
                        matrix: new Matrix4().multiplyMatrices(obj.matrixWorld, tmpMat)
                    });
                }
            } else {
                entries.push({ matrix: obj.matrixWorld.clone() });
            }
        }
        instancedGroup(group, first.geometry, first.material, entries, {
            cast: first.castShadow,
            receive: first.receiveShadow,
            name: `static-batch-${++batchIndex}`
        });
        for (const obj of list) {
            obj.parent?.remove(obj);
        }
    }
}

// ── Envolvente: suelo, techo y muros ────────────────────────────────────

function buildShell(group, mats, B, h, perimeterWallEntries) {
    const { box, pool } = h;
    const H = B.height;
    const t = B.wallThickness;

    // Suelo
    const floor = new Mesh(pool.plane(), mats.floor);
    floor.scale.set(B.maxX - B.minX, B.maxZ - B.minZ, 1);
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
        const entries = segments.map(([a, b]) => {
            const len = spec.len(a, b);
            const c = (a + b) / 2;
            const [bx, by, bz] = spec.box(len);
            const [px, py, pz] = spec.pos(c, len, spec.fixed);
            return { x: px, y: py, z: pz, sx: bx, sy: by, sz: bz };
        });
        if (wallName === 'north') {
            instancedGroup(group, pool.box(), mats.wall, entries, { name: 'wall-north' });
        } else {
            perimeterWallEntries.push(...entries);
        }
    }

    // Rodapiés interiores (banda continua por tramo sólido)
    const baseboardEntries = [];
    for (const [wallName, segments] of Object.entries(APARTMENT.walls)) {
        const spec = wallSpecs[wallName];
        for (const [a, b] of segments) {
            const len = spec.len(a, b);
            const c = (a + b) / 2;
            if (wallName === 'north' || wallName === 'south') {
                const z = wallName === 'north' ? B.minZ + t + 0.005 : B.maxZ - t - 0.005;
                baseboardEntries.push({ x: c, y: 0.065, z, sx: len, sy: 0.13, sz: 0.025 });
            } else {
                const x = wallName === 'west' ? B.minX + t + 0.005 : B.maxX - t - 0.005;
                baseboardEntries.push({ x, y: 0.065, z: c, sx: 0.025, sy: 0.13, sz: len });
            }
        }
    }
    instancedGroup(group, pool.box(), mats.baseboard, baseboardEntries, {
        cast: false,
        name: 'baseboard'
    });

    // Cornisa arquitectónica perimetral (encuentro pared-techo)
    const crownEntries = [
        {
            x: 0,
            y: H - 0.032,
            z: B.minZ + t + 0.018,
            sx: B.maxX - B.minX - t * 2,
            sy: 0.064,
            sz: 0.036
        },
        {
            x: 0,
            y: H - 0.032,
            z: B.maxZ - t - 0.018,
            sx: B.maxX - B.minX - t * 2,
            sy: 0.064,
            sz: 0.036
        },
        {
            x: B.minX + t + 0.018,
            y: H - 0.032,
            z: 0,
            sx: 0.036,
            sy: 0.064,
            sz: B.maxZ - B.minZ - t * 2
        },
        {
            x: B.maxX - t - 0.018,
            y: H - 0.032,
            z: 0,
            sx: 0.036,
            sy: 0.064,
            sz: B.maxZ - B.minZ - t * 2
        }
    ];
    instancedGroup(group, pool.box(), mats.baseboard, crownEntries, {
        cast: false,
        name: 'crown-molding'
    });
}

// ── Ventanas de la pared norte ──────────────────────────────────────────

function buildWindows(group, mats, B, h, perimeterWallEntries) {
    const { pool } = h;
    const t = B.wallThickness;
    const H = B.height;
    const z = B.minZ + t / 2; // plano del muro norte

    const glasses = [];
    const frames = [];
    const mullions = [];
    const sills = [];
    const curtainFolds = [];
    const curtainRods = [];
    const curtainBrackets = [];

    for (const key of ['northA', 'northB']) {
        const win = APARTMENT.windows[key];
        const span = win.to - win.from;
        const height = win.topY - win.sillY;
        const cx = (win.from + win.to) / 2;
        const cy = (win.sillY + win.topY) / 2;

        // Antepecho (pared bajo la ventana) y dintel (sobre la ventana) con holgura de 2 mm respecto al marco
        const sillWallH = win.sillY - 0.004;
        const lintelWallH = H - win.topY - 0.004;
        perimeterWallEntries.push(
            { x: cx, y: sillWallH / 2, z, sx: span, sy: sillWallH, sz: t },
            { x: cx, y: H - lintelWallH / 2, z, sx: span, sy: lintelWallH, sz: t }
        );

        // Cristal
        glasses.push({ x: cx, y: cy, z, sx: span - 0.08, sy: height - 0.08, sz: 1 });

        // Marco: cuatro listones
        frames.push(
            { x: cx, y: win.sillY - 0.035, z, sx: span + 0.1, sy: 0.07, sz: t + 0.05 },
            { x: cx, y: win.topY + 0.035, z, sx: span + 0.1, sy: 0.07, sz: t + 0.05 },
            { x: win.from - 0.035, y: cy, z, sx: 0.07, sy: height + 0.1, sz: t + 0.05 },
            { x: win.to + 0.035, y: cy, z, sx: 0.07, sy: height + 0.1, sz: t + 0.05 }
        );

        // Montantes: 2 columnas × 3 filas de vidrio
        mullions.push({ x: cx, y: cy, z, sx: 0.03, sy: height - 0.08, sz: 0.1 });
        for (const fy of [1 / 3, 2 / 3]) {
            const y = win.sillY + height * fy;
            mullions.push({ x: cx, y, z, sx: span - 0.08, sy: 0.03, sz: 0.1 });
        }

        // Alféizar
        sills.push({ x: cx, y: win.sillY - 0.03, z, sx: span + 0.14, sy: 0.05, sz: 0.36 });

        // Barra con soportes anclados al muro y cortinas libres del alféizar
        const wallInnerZ = B.minZ + t;
        const rodY = win.topY + 0.14;
        const rodZ = wallInnerZ + 0.175;
        const rodHalf = (span + 0.38) / 2;
        curtainRods.push(
            {
                x: cx,
                y: rodY,
                z: rodZ,
                rz: Math.PI / 2,
                sx: 0.011,
                sy: span + 0.38,
                sz: 0.011
            },
            // Remates cilíndricos en ambos extremos de la barra
            {
                x: cx - rodHalf,
                y: rodY,
                z: rodZ,
                rz: Math.PI / 2,
                sx: 0.019,
                sy: 0.022,
                sz: 0.019
            },
            {
                x: cx + rodHalf,
                y: rodY,
                z: rodZ,
                rz: Math.PI / 2,
                sx: 0.019,
                sy: 0.022,
                sz: 0.019
            }
        );
        // Dos soportes metálicos de pared por barra (placa a ras del muro + brazo horizontal)
        for (const bx of [win.from - 0.13, win.to + 0.13]) {
            curtainBrackets.push(
                { x: bx, y: rodY, z: wallInnerZ + 0.008, sx: 0.028, sy: 0.055, sz: 0.016 },
                { x: bx, y: rodY, z: wallInnerZ + 0.09, sx: 0.014, sy: 0.016, sz: 0.18 }
            );
        }
        const drapeH = rodY - 0.06;
        const drapeY = 0.06 + drapeH / 2;
        for (const side of [-1, 1]) {
            const anchorX = side < 0 ? win.from + 0.04 : win.to - 0.04;
            for (let f = 0; f < 4; f++) {
                const offsetX = side * (f * 0.052 - 0.09);
                const waveZ = (f % 2 === 0 ? 1 : -1) * 0.016;
                curtainFolds.push({
                    x: anchorX + offsetX,
                    y: drapeY,
                    z: rodZ + waveZ,
                    sx: 0.034,
                    sy: drapeH,
                    sz: 0.026
                });
            }
        }
    }

    instancedGroup(group, pool.plane(), mats.glass, glasses, {
        cast: false,
        receive: true,
        name: 'window-glass'
    });
    instancedGroup(group, pool.box(), mats.trim, frames, { name: 'window-frame' });
    instancedGroup(group, pool.box(), mats.trim, mullions, {
        cast: false,
        name: 'window-mullion'
    });
    instancedGroup(group, pool.box(), mats.woodLight, sills, { name: 'window-sill' });
    instancedGroup(group, pool.unitCylinder(16), mats.steelDark, curtainRods, {
        cast: false,
        name: 'curtain-rod'
    });
    instancedGroup(group, pool.box(), mats.steelDark, curtainBrackets, {
        cast: false,
        name: 'curtain-bracket'
    });
    instancedGroup(group, pool.unitCylinder(12), mats.curtain, curtainFolds, {
        cast: false,
        receive: true,
        name: 'curtain-drape'
    });
}

// ── Puertas (cerradas en esta fase) ─────────────────────────────────────

function buildDoors(group, mats, B, h, perimeterWallEntries = null) {
    const { box, plane, pool } = h;
    const t = B.wallThickness;
    const H = B.height;
    const jambThickness = 0.09;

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

    const jambEntries = [];
    const panelEntries = [];
    const handleEntries = [];
    const handleDetailEntries = [];
    const glowEntries = [];

    for (const [id, door] of Object.entries(APARTMENT.doors)) {
        const span = door.to - door.from;
        const spec = specs[door.wall](door, span);
        const [sw, sh, sd] = spec.slab;
        const [sx, sy, sz] = spec.pos;
        const isX = door.wall === 'west' || door.wall === 'east';
        const roomDir = door.wall === 'west' || door.wall === 'north' ? 1 : -1;
        const face = isX ? sx + (sw / 2) * roomDir : sz + (sd / 2) * roomDir;

        box(group, sw, sh, sd, mats.doorWood, sx, sy, sz, { name: `door-${id}` });
        for (const [jw, jh, jd, jx, jy, jz] of spec.jambs()) {
            jambEntries.push({ x: jx, y: jy, z: jz, sx: jw, sy: jh, sz: jd });
        }

        // Dintel de muro sobre el marco superior de la puerta hasta el techo (evita huecos al exterior)
        const lintelBottom = door.height + jambThickness;
        const lintelHeight = H - lintelBottom;
        if (perimeterWallEntries && lintelHeight > 0.001) {
            const center = (door.from + door.to) / 2;
            const lintelY = (H + lintelBottom) / 2;
            if (door.wall === 'west') {
                perimeterWallEntries.push({
                    x: B.minX + t / 2,
                    y: lintelY,
                    z: center,
                    sx: t,
                    sy: lintelHeight,
                    sz: span
                });
            } else if (door.wall === 'east') {
                perimeterWallEntries.push({
                    x: B.maxX - t / 2,
                    y: lintelY,
                    z: center,
                    sx: t,
                    sy: lintelHeight,
                    sz: span
                });
            } else if (door.wall === 'north') {
                perimeterWallEntries.push({
                    x: center,
                    y: lintelY,
                    z: B.minZ + t / 2,
                    sx: span,
                    sy: lintelHeight,
                    sz: t
                });
            } else if (door.wall === 'south') {
                perimeterWallEntries.push({
                    x: center,
                    y: lintelY,
                    z: B.maxZ - t / 2,
                    sx: span,
                    sy: lintelHeight,
                    sz: t
                });
            }
        }

        // Paneles decorativos del slab (dos rectángulos rebajados, lado sala)
        const panelInset = 0.008;
        const panelPos = face - panelInset * roomDir;
        if (isX) {
            panelEntries.push(
                { x: panelPos, y: sy + sh * 0.25, z: sz, sx: 0.012, sy: sh * 0.42, sz: span * 0.4 },
                { x: panelPos, y: sy - sh * 0.25, z: sz, sx: 0.012, sy: sh * 0.42, sz: span * 0.4 }
            );
        } else {
            panelEntries.push(
                { x: sx, y: sy + sh * 0.25, z: panelPos, sx: span * 0.4, sy: sh * 0.42, sz: 0.012 },
                { x: sx, y: sy - sh * 0.25, z: panelPos, sx: span * 0.4, sy: sh * 0.42, sz: 0.012 }
            );
        }

        // Picaporte arquitectónico: roseta a ras + eje cilíndrico + manilla horizontal hacia el centro
        const handleX = isX ? face + 0.022 * roomDir : sx + span * 0.34;
        const handleZ = isX ? sz + span * 0.34 : face + 0.022 * roomDir;
        handleEntries.push({
            x: handleX,
            y: sy,
            z: handleZ,
            rx: isX ? 0 : Math.PI / 2,
            rz: isX ? Math.PI / 2 : 0,
            sx: 0.011,
            sy: 0.058,
            sz: 0.011
        });
        if (isX) {
            handleDetailEntries.push(
                { x: face + 0.004 * roomDir, y: sy, z: handleZ, sx: 0.008, sy: 0.055, sz: 0.055 },
                {
                    x: face + 0.048 * roomDir,
                    y: sy,
                    z: handleZ - 0.048,
                    sx: 0.014,
                    sy: 0.02,
                    sz: 0.115
                }
            );
        } else {
            handleDetailEntries.push(
                { x: handleX, y: sy, z: face + 0.004 * roomDir, sx: 0.055, sy: 0.055, sz: 0.008 },
                {
                    x: handleX - 0.048,
                    y: sy,
                    z: face + 0.048 * roomDir,
                    sx: 0.115,
                    sy: 0.02,
                    sz: 0.014
                }
            );
        }

        // Luz cálida a ras del suelo bajo la puerta (sugiere habitaciones iluminadas)
        const glowY = 0.004;
        if (isX) {
            glowEntries.push({
                x: face + 0.012 * roomDir,
                y: glowY,
                z: sz,
                rx: -Math.PI / 2,
                sx: 0.05,
                sy: span - 0.2,
                sz: 1
            });
        } else {
            glowEntries.push({
                x: sx,
                y: glowY,
                z: face + 0.012 * roomDir,
                rx: -Math.PI / 2,
                sx: span - 0.2,
                sy: 0.05,
                sz: 1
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

    instancedGroup(group, pool.box(), mats.trim, jambEntries, {
        cast: false,
        name: 'door-jamb'
    });
    instancedGroup(group, pool.box(), mats.doorWood, panelEntries, { cast: false });
    instancedGroup(group, pool.unitCylinder(12), mats.steelDark, handleEntries, {
        cast: false,
        name: 'door-handle'
    });
    instancedGroup(group, pool.box(), mats.steelDark, handleDetailEntries, {
        cast: false,
        name: 'door-handle-detail'
    });
    instancedGroup(group, pool.plane(), mats.doorGlow, glowEntries, {
        cast: false,
        receive: true,
        name: 'door-glow'
    });
}

// ── Cocina (pared este) ─────────────────────────────────────────────────

function buildKitchen(group, mats, h) {
    const { box, cylinder, plane, pool } = h;
    const c = APARTMENT.furniture.kitchenCounter.box;
    const cx = (c.minX + c.maxX) / 2;
    const zFrom = c.minZ,
        zTo = c.maxZ;
    const zMid = (zFrom + zTo) / 2;

    // Armarios bajos + encimera biselada de mármol Carrara
    box(group, 0.62, 0.86, zTo - zFrom, mats.woodMid, cx, 0.43, zMid, {
        bevel: true,
        name: 'kitchen-base'
    });
    box(group, 0.7, 0.045, zTo - zFrom + 0.02, mats.counter, cx, 0.885, zMid, {
        bevel: true,
        name: 'kitchen-countertop'
    });

    // Frontal de puertas de armarios bajos (orgullosas en la cara -X, sin tapar el horno)
    // y armarios altos divididos alrededor del hueco de la campana extractora
    const stoveZ = -1.05;
    const hoodBayMinZ = -1.45;
    const hoodBayMaxZ = -0.65;
    const cabinetDoors = [];
    const cabinetHandles = [];
    for (let i = 0; i < 4; i++) {
        if (i === 2) continue; // Tramo ocupado por el horno bajo la vitrocerámica
        const zSeg = zFrom + (zTo - zFrom) * (i / 4);
        const zC = zSeg + (zTo - zFrom) / 8;
        cabinetDoors.push({
            x: c.minX - 0.011,
            y: 0.44,
            z: zC,
            sx: 0.022,
            sy: 0.72,
            sz: (zTo - zFrom) / 4 - 0.035
        });
        cabinetHandles.push({
            x: c.minX - 0.03,
            y: 0.62,
            z: zC,
            ry: Math.PI / 2,
            sx: 0.01,
            sy: 0.16,
            sz: 0.01
        });
    }
    const upperNorthFrom = zFrom + 0.07; // -4.18
    const upperNorthSpan = hoodBayMinZ - upperNorthFrom; // 2.73
    for (let i = 0; i < 4; i++) {
        const zC = upperNorthFrom + upperNorthSpan * ((i + 0.5) / 4);
        cabinetDoors.push({
            x: 5.448,
            y: 1.91,
            z: zC,
            sx: 0.02,
            sy: 0.66,
            sz: upperNorthSpan / 4 - 0.028
        });
        cabinetHandles.push({
            x: 5.428,
            y: 1.66,
            z: zC,
            ry: Math.PI / 2,
            sx: 0.01,
            sy: 0.13,
            sz: 0.01
        });
    }
    const upperSouthTo = zTo - 0.03; // +0.87
    const upperSouthSpan = upperSouthTo - hoodBayMaxZ; // 1.52
    for (let i = 0; i < 2; i++) {
        const zC = hoodBayMaxZ + upperSouthSpan * ((i + 0.5) / 2);
        cabinetDoors.push({
            x: 5.448,
            y: 1.91,
            z: zC,
            sx: 0.02,
            sy: 0.66,
            sz: upperSouthSpan / 2 - 0.028
        });
        cabinetHandles.push({
            x: 5.428,
            y: 1.66,
            z: zC,
            ry: Math.PI / 2,
            sx: 0.01,
            sy: 0.13,
            sz: 0.01
        });
    }
    instancedGroup(group, pool.beveledBox(), mats.woodMid, cabinetDoors, {
        cast: false,
        name: 'cabinet-door'
    });
    instancedGroup(group, pool.unitCylinder(12), mats.steelDark, cabinetHandles, {
        cast: false,
        name: 'cabinet-handle'
    });

    // Salpicadero de azulejo cerámico a ras del muro este (cubre de encimera a armarios altos)
    box(group, 0.02, 0.65, zTo - zFrom, mats.backsplash, 5.87, 1.23, zMid, {
        cast: false,
        name: 'backsplash'
    });

    // Fregadero y grifo articulado (base trasera sobre encimera + caño horizontal hacia -X)
    const sinkZ = -3.15;
    box(group, 0.4, 0.025, 0.52, mats.steelDark, 5.58, 0.908, sinkZ, { cast: false, name: 'sink' });
    box(group, 0.35, 0.012, 0.46, mats.steel, 5.58, 0.916, sinkZ, {
        cast: false,
        name: 'sink-basin'
    });
    cylinder(group, 0.028, 0.028, 0.016, mats.steel, 5.82, 0.915, sinkZ, {
        cast: false,
        name: 'faucet-base'
    });
    cylinder(group, 0.015, 0.015, 0.31, mats.steel, 5.82, 1.065, sinkZ, {
        cast: false,
        name: 'faucet'
    });
    cylinder(group, 0.013, 0.013, 0.21, mats.steel, 5.715, 1.207, sinkZ, {
        rz: Math.PI / 2,
        cast: false,
        name: 'faucet-spout'
    });
    cylinder(group, 0.013, 0.013, 0.048, mats.steel, 5.618, 1.19, sinkZ, {
        cast: false,
        name: 'faucet-nozzle'
    });
    cylinder(group, 0.007, 0.007, 0.075, mats.steel, 5.82, 0.985, sinkZ + 0.04, {
        rx: Math.PI / 2,
        cast: false,
        name: 'faucet-lever'
    });

    // Cocina / vitrocerámica + horno (en cara frontal visible -X)
    box(group, 0.48, 0.028, 0.86, mats.steelDark, 5.61, 0.912, stoveZ, {
        cast: false,
        name: 'stove-top'
    });
    const burners = [];
    for (const dz of [-0.25, 0.25]) {
        for (const dx of [-0.125, 0.125]) {
            burners.push({
                x: 5.61 + dx,
                y: 0.93,
                z: stoveZ + dz,
                sx: 0.082,
                sy: 0.012,
                sz: 0.082
            });
        }
    }
    instancedGroup(group, pool.unitCylinder(16), mats.plasticBlack, burners, {
        cast: false,
        name: 'burner'
    });
    box(group, 0.024, 0.56, 0.62, mats.steelDark, c.minX - 0.012, 0.42, stoveZ, {
        cast: false,
        name: 'oven-door'
    });
    box(group, 0.022, 0.022, 0.52, mats.steel, c.minX - 0.044, 0.64, stoveZ, {
        cast: false,
        name: 'oven-handle'
    });
    instancedGroup(
        group,
        pool.box(),
        mats.steelDark,
        [-0.22, 0.22].map((dz) => ({
            x: c.minX - 0.03,
            y: 0.64,
            z: stoveZ + dz,
            sx: 0.028,
            sy: 0.02,
            sz: 0.022
        })),
        { cast: false, name: 'oven-handle-standoff' }
    );
    // Campana extractora con conducto/chimenea hasta el techo y luz bajo el cuerpo
    const hoodEmissiveMat = createWarmEmissiveMaterial();
    box(group, 0.48, 0.14, 0.76, mats.steelDark, 5.64, 1.65, stoveZ, { name: 'range-hood' });
    box(group, 0.36, 0.12, 0.48, mats.steelDark, 5.7, 1.78, stoveZ, { name: 'range-hood-collar' });
    box(group, 0.26, 0.86, 0.28, mats.steelDark, 5.75, 2.27, stoveZ, {
        name: 'range-hood-chimney'
    });
    const hoodLight = plane(group, 0.38, 0.56, hoodEmissiveMat, 5.62, 1.578, stoveZ, {
        rx: Math.PI / 2,
        name: 'hood-light'
    });
    const hoodSpot = new SpotLight(0xffd9a8, 2.2, 2.8, Math.PI / 3.2, 0.72, 2);
    hoodSpot.name = 'kitchen-hood-spot';
    hoodSpot.position.set(5.62, 1.56, stoveZ);
    hoodSpot.target.position.set(5.61, 0.92, stoveZ);
    hoodSpot.castShadow = false;
    group.add(hoodSpot.target);
    group.add(hoodSpot);

    // Armarios altos divididos limpiamente a ambos lados de la campana (a ras del muro este)
    box(
        group,
        0.42,
        0.72,
        upperNorthSpan,
        mats.woodMid,
        5.67,
        1.91,
        (upperNorthFrom + hoodBayMinZ) / 2,
        { bevel: true, name: 'upper-cabinets-north' }
    );
    box(
        group,
        0.42,
        0.72,
        upperSouthSpan,
        mats.woodMid,
        5.67,
        1.91,
        (hoodBayMaxZ + upperSouthTo) / 2,
        { bevel: true, name: 'upper-cabinets-south' }
    );

    // Nevera de acero inoxidable cepillado con bisel, junta congelador y dispensador
    const f = APARTMENT.furniture.fridge.box;
    const fx = (f.minX + f.maxX) / 2,
        fz = (f.minZ + f.maxZ) / 2;
    box(group, f.maxX - f.minX, 2.05, f.maxZ - f.minZ, mats.steelLight, fx, 1.025, fz, {
        bevel: true,
        name: 'fridge'
    });
    // Junta horizontal entre puertas + nicho dispensador + zócalo + soportes de tiradores
    const fridgeHandleZ = fz + (f.maxZ - f.minZ) * 0.32;
    instancedGroup(
        group,
        pool.box(),
        mats.steelDark,
        [
            { x: f.minX - 0.002, y: 0.68, z: fz, sx: 0.012, sy: 0.016, sz: f.maxZ - f.minZ - 0.02 },
            { x: f.minX - 0.002, y: 1.24, z: fz - 0.16, sx: 0.014, sy: 0.34, sz: 0.24 },
            {
                x: fx,
                y: 0.035,
                z: fz,
                sx: f.maxX - f.minX - 0.04,
                sy: 0.07,
                sz: f.maxZ - f.minZ - 0.02
            },
            { x: f.minX - 0.008, y: 1.4, z: fridgeHandleZ, sx: 0.02, sy: 0.016, sz: 0.016 },
            { x: f.minX - 0.008, y: 0.84, z: fridgeHandleZ, sx: 0.02, sy: 0.016, sz: 0.016 },
            { x: f.minX - 0.008, y: 0.54, z: fridgeHandleZ, sx: 0.02, sy: 0.016, sz: 0.016 },
            { x: f.minX - 0.008, y: 0.14, z: fridgeHandleZ, sx: 0.02, sy: 0.016, sz: 0.016 }
        ],
        { cast: false, name: 'fridge-detail' }
    );
    instancedGroup(
        group,
        pool.unitCylinder(12),
        mats.steelDark,
        [
            {
                x: f.minX - 0.016,
                y: 1.12,
                z: fridgeHandleZ,
                sx: 0.013,
                sy: 0.68,
                sz: 0.013
            },
            {
                x: f.minX - 0.016,
                y: 0.34,
                z: fridgeHandleZ,
                sx: 0.013,
                sy: 0.5,
                sz: 0.013
            }
        ],
        { cast: false, name: 'fridge-handle' }
    );

    // Microondas apoyado completo sobre la encimera (ventana en cara frontal -X)
    box(group, 0.4, 0.3, 0.36, mats.steelDark, 5.58, 1.0575, -2.35, { name: 'microwave' });
    plane(group, 0.24, 0.16, mats.microwaveGlass, 5.376, 1.0575, -2.35, {
        ry: -Math.PI / 2,
        name: 'microwave-window'
    });
    // Cafetera de goteo en C (placa térmica + depósito trasero + cabezal superior + jarra en nicho)
    box(group, 0.22, 0.032, 0.16, mats.plasticBlack, 5.62, 0.9235, -1.9, {
        cast: false,
        name: 'coffee-maker-base'
    });
    box(group, 0.1, 0.27, 0.16, mats.plasticBlack, 5.68, 1.0745, -1.9, {
        cast: false,
        name: 'coffee-maker'
    });
    box(group, 0.13, 0.065, 0.155, mats.plasticBlack, 5.575, 1.177, -1.9, {
        cast: false,
        name: 'coffee-maker-head'
    });
    cylinder(group, 0.044, 0.056, 0.145, mats.glass, 5.565, 1.012, -1.9, {
        cast: false,
        name: 'coffee-carafe'
    });
    cylinder(group, 0.045, 0.045, 0.072, mats.woodDark, 5.565, 0.978, -1.9, {
        cast: false,
        name: 'coffee-liquid'
    });
    cylinder(group, 0.046, 0.046, 0.014, mats.plasticBlack, 5.565, 1.091, -1.9, {
        cast: false,
        name: 'coffee-carafe-lid'
    });
    box(group, 0.016, 0.095, 0.018, mats.plasticBlack, 5.505, 1.015, -1.9, {
        cast: false,
        name: 'coffee-carafe-handle'
    });
    box(group, 0.028, 0.014, 0.018, mats.plasticBlack, 5.518, 1.056, -1.9, {
        cast: false,
        name: 'coffee-carafe-handle-top'
    });
    box(group, 0.028, 0.014, 0.018, mats.plasticBlack, 5.518, 0.974, -1.9, {
        cast: false,
        name: 'coffee-carafe-handle-bot'
    });

    // Cajas de cereales y rollo de papel apoyados a ras de la encimera (y = 0.9075)
    box(group, 0.14, 0.32, 0.09, mats.cerealRed, 5.55, 1.0675, 0.45, {
        cast: false,
        name: 'cereal-1'
    });
    box(group, 0.14, 0.32, 0.09, mats.cerealBlue, 5.55, 1.0675, 0.24, {
        cast: false,
        name: 'cereal-2'
    });
    cylinder(group, 0.055, 0.055, 0.26, mats.paper, 5.55, 1.0375, -3.6, {
        cast: false,
        name: 'paper-towel'
    });

    // Isla con taburetes (encimera biselada de mármol Carrara + cuerpo en nogal)
    const il = APARTMENT.furniture.island.box;
    const ix = (il.minX + il.maxX) / 2,
        iz = (il.minZ + il.maxZ) / 2;
    box(group, il.maxX - il.minX, 0.86, il.maxZ - il.minZ, mats.woodDark, ix, 0.43, iz, {
        bevel: true,
        name: 'island-base'
    });
    box(
        group,
        il.maxX - il.minX + 0.06,
        0.05,
        il.maxZ - il.minZ + 0.06,
        mats.counter,
        ix,
        0.885,
        iz,
        { bevel: true, name: 'island-top' }
    );

    // Frutero sobre la isla (asentado a ras en y = 0.910; naranjas preservan Box3 exacto)
    cylinder(group, 0.09, 0.05, 0.06, mats.ceramic, ix + 0.05, 0.94, iz, {
        cast: false,
        name: 'fruit-bowl'
    });
    const orangeEntries = [
        [-0.02, -0.03, 0.032],
        [0.03, 0.02, 0.028],
        [0.0, 0.04, 0.026]
    ].map(([dx, dz, r]) => ({
        x: ix + 0.05 + dx,
        y: 0.97 + r * 0.7,
        z: iz + dz,
        sx: r,
        sy: r,
        sz: r
    }));
    instancedGroup(group, pool.sphere(), mats.terracotta, orangeEntries, {
        cast: false,
        receive: false,
        name: 'fruit-orange'
    });

    const stoolSeats = [];
    const stoolPoles = [];
    const stoolBases = [];
    for (const id of ['stoolA', 'stoolB']) {
        const st = APARTMENT.furniture[id].box;
        const sx = (st.minX + st.maxX) / 2,
            sz = (st.minZ + st.maxZ) / 2;
        stoolSeats.push({ x: sx, y: 0.64, z: sz, sx: 0.19, sy: 0.05, sz: 0.19 });
        stoolPoles.push({ x: sx, y: 0.32, z: sz, sx: 0.03, sy: 0.61, sz: 0.03 });
        stoolBases.push({ x: sx, y: 0.015, z: sz, sx: 0.17, sy: 0.03, sz: 0.17 });
    }
    instancedGroup(group, pool.unitCylinder(16), mats.woodDark, stoolSeats, { name: 'stool-seat' });
    instancedGroup(group, pool.unitCylinder(16), mats.steelDark, stoolPoles, {
        name: 'stool-pole'
    });
    instancedGroup(group, pool.unitCylinder(16), mats.steelDark, stoolBases, {
        cast: false,
        name: 'stool-base'
    });

    // Barra LED difusora y luz cálida bajo el tramo norte de armarios altos (libre de campana)
    const underCabinetBarMat = createWarmEmissiveMaterial();
    const underCabinetBar = box(
        group,
        0.035,
        0.018,
        2.55,
        underCabinetBarMat,
        5.52,
        1.541,
        (upperNorthFrom + hoodBayMinZ) / 2,
        { cast: false, name: 'kitchen-under-cabinet-bar' }
    );
    const underCabinet = new PointLight(0xffc98a, 1.4, 2.8, 2);
    underCabinet.name = 'kitchen-under-cabinet';
    underCabinet.position.set(5.32, 1.42, -1.4);
    group.add(underCabinet);

    // 2 Lámparas colgantes arquitectónicas sobre la isla (latón + tapa superior + vidrio)
    const pendants = (APARTMENT.lights.pendants || []).map((cfg, idx) => {
        const stemH = Math.max(0.1, APARTMENT.bounds.height - (cfg.y + 0.11));
        cylinder(
            group,
            0.052,
            0.052,
            0.024,
            mats.brass,
            cfg.x,
            APARTMENT.bounds.height - 0.012,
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
            cfg.y + 0.11 + stemH / 2,
            cfg.z,
            { cast: false, name: `kitchen-pendant-cord-${idx + 1}` }
        );
        cylinder(group, 0.036, 0.036, 0.075, mats.brass, cfg.x, cfg.y + 0.09, cfg.z, {
            cast: false,
            name: `kitchen-pendant-collar-${idx + 1}`
        });
        cylinder(group, 0.061, 0.061, 0.012, mats.brass, cfg.x, cfg.y + 0.095, cfg.z, {
            cast: false,
            name: `kitchen-pendant-cap-${idx + 1}`
        });
        const shadeMesh = new Mesh(pool.customCylinder(0.06, 0.125, 0.13, 16, 1, true), mats.glass);
        shadeMesh.position.set(cfg.x, cfg.y + 0.03, cfg.z);
        shadeMesh.castShadow = false;
        shadeMesh.name = `kitchen-pendant-shade-${idx + 1}`;
        group.add(shadeMesh);

        const bulbMat = createWarmEmissiveMaterial(2.6);
        const bulbMesh = new Mesh(pool.sphere(), bulbMat);
        bulbMesh.scale.setScalar(0.028);
        bulbMesh.position.set(cfg.x, cfg.y + 0.03, cfg.z);
        bulbMesh.castShadow = false;
        bulbMesh.name = `kitchen-pendant-bulb-${idx + 1}`;
        group.add(bulbMesh);

        const spot = new SpotLight(0xffc98a, 3.4, 4.5, Math.PI / 3.8, 0.74, 2);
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

function buildLivingRoom(group, mats, h) {
    buildCouch(group, mats, h);
    buildArmchair(group, mats, h);
    const coffeeTable = buildCoffeeTable(group, mats, h);
    const tv = buildTv(group, mats, h);
    buildBookshelf(group, mats, h);
    buildSofaTable(group, mats, h);
    buildDnaCorner(group, mats, h);
    buildRug(group, mats, h);
    const lamp = buildLamp(group, mats, h);
    buildPlant(group, mats, h);
    buildWallArt(group, mats, h);
    return { ...lamp, ...tv, ...coffeeTable };
}

function buildCouch(group, mats, h) {
    const { box, pool } = h;
    const c = APARTMENT.furniture.couch.box;
    const cx = (c.minX + c.maxX) / 2; // 2.7
    const cz = (c.minZ + c.maxZ) / 2; // 0.25
    const width = c.maxX - c.minX; // 1.7 (fondo, eje X — mira al oeste)
    const length = c.maxZ - c.minZ; // 1.8 (largo, eje Z)

    // Plataforma de madera + zócalo tapizado biselado
    box(group, width - 0.04, 0.16, length - 0.04, mats.woodDark, cx, 0.19, cz, {
        bevel: true,
        name: 'couch-base'
    });
    // Cojines de asiento mullidos (RoundedBoxGeometry con sheen textil)
    instancedGroup(
        group,
        pool.roundedBox(),
        mats.fabricBrown,
        [-0.4, 0.4].map((dz) => ({
            x: cx - 0.05,
            y: 0.36,
            z: cz + dz,
            sx: width - 0.32,
            sy: 0.18,
            sz: 0.78
        })),
        { name: 'couch-seat' }
    );
    // Respaldo tapizado biselado (lado este)
    box(group, 0.22, 0.64, length - 0.04, mats.fabricBrown, c.maxX - 0.12, 0.58, cz, {
        bevel: true,
        name: 'couch-back'
    });
    // Cojines mullidos de respaldo ligeramente reclinados
    instancedGroup(
        group,
        pool.roundedBox(),
        mats.fabricCushion,
        [-0.4, 0.4].map((dz) => ({
            x: c.maxX - 0.24,
            y: 0.64,
            z: cz + dz,
            rz: -0.14,
            sx: 0.19,
            sy: 0.46,
            sz: 0.75
        })),
        { name: 'couch-back-cushion' }
    );
    // Reposabrazos proporcionados y acolchados (recorren el fondo del sofá, span Z >= 1.65)
    instancedGroup(
        group,
        pool.beveledBox(),
        mats.fabricBrown,
        [-(length / 2 - 0.11), length / 2 - 0.11].map((dz) => ({
            x: cx,
            y: 0.44,
            z: cz + dz,
            sx: width - 0.04,
            sy: 0.42,
            sz: 0.21
        })),
        { name: 'couch-arm' }
    );
    // Cojines decorativos apoyados de forma natural contra el respaldo y brazos
    box(group, 0.13, 0.34, 0.36, mats.fabricAccent, cx + 0.34, 0.58, cz + 0.56, {
        rx: -0.18,
        ry: -0.35,
        rz: -0.26,
        rounded: true,
        name: 'couch-pillow-1'
    });
    box(group, 0.13, 0.34, 0.36, mats.fabricOlive, cx + 0.34, 0.58, cz - 0.54, {
        rx: 0.16,
        ry: 0.32,
        rz: -0.24,
        rounded: true,
        name: 'couch-pillow-2'
    });
    // Patas (conservan límites exactos Box3 verificados en tests: seg=12 divisible por 4)
    instancedGroup(
        group,
        pool.unitCylinder(12),
        mats.woodDark,
        [
            [-0.7, -0.75],
            [0.7, -0.75],
            [-0.7, 0.75],
            [0.7, 0.75]
        ].map(([dx, dz]) => ({
            x: cx + dx,
            y: 0.06,
            z: cz + dz,
            sx: 0.028,
            sy: 0.12,
            sz: 0.028
        })),
        { name: 'couch-leg' }
    );
}

function buildArmchair(group, mats, h) {
    const { box, pool } = h;
    const a = APARTMENT.furniture.armchair.box;
    const ax = (a.minX + a.maxX) / 2;
    const az = (a.minZ + a.maxZ) / 2;
    const chair = new Group();
    chair.position.set(ax, 0, az);
    chair.rotation.y = 0.55; // mira hacia la TV (oeste-sur)

    box(chair, 0.84, 0.16, 0.78, mats.woodDark, 0, 0.18, 0, { bevel: true, name: 'chair-base' });
    box(chair, 0.62, 0.16, 0.68, mats.fabricBrown, 0, 0.34, -0.02, {
        rounded: true,
        name: 'chair-seat'
    });
    box(chair, 0.82, 0.64, 0.18, mats.fabricBrown, 0, 0.54, 0.3, {
        rx: -0.08,
        bevel: true,
        name: 'chair-back'
    });
    box(chair, 0.6, 0.44, 0.16, mats.fabricCushion, 0, 0.6, 0.22, {
        rx: -0.14,
        rounded: true,
        name: 'chair-back-cushion'
    });
    instancedGroup(
        chair,
        pool.beveledBox(),
        mats.fabricBrown,
        [
            { x: -0.34, y: 0.44, z: -0.01, sx: 0.16, sy: 0.38, sz: 0.76 },
            { x: 0.34, y: 0.44, z: -0.01, sx: 0.16, sy: 0.38, sz: 0.76 }
        ],
        { name: 'chair-arm' }
    );
    instancedGroup(
        chair,
        pool.unitCylinder(16),
        mats.woodDark,
        [
            [-0.33, -0.3],
            [0.33, -0.3],
            [-0.33, 0.28],
            [0.33, 0.28]
        ].map(([lx, lz]) => ({
            x: lx,
            y: 0.06,
            z: lz,
            sx: 0.026,
            sy: 0.12,
            sz: 0.026
        })),
        { name: 'chair-leg' }
    );

    group.add(chair);
}

function buildCoffeeTable(group, mats, h) {
    const { box, cylinder, plane, pool } = h;
    const t = APARTMENT.furniture.coffeeTable.box;
    const tx = (t.minX + t.maxX) / 2; // 1.05
    const tz = (t.minZ + t.maxZ) / 2; // 0.3
    box(group, t.maxX - t.minX, 0.05, t.maxZ - t.minZ, mats.woodDark, tx, 0.4, tz, {
        bevel: true,
        name: 'coffee-table-top'
    });
    instancedGroup(
        group,
        pool.unitCylinder(16),
        mats.woodDark,
        [
            [-0.4, -0.52],
            [0.4, -0.52],
            [-0.4, 0.52],
            [0.4, 0.52]
        ].map(([dx, dz]) => ({
            x: tx + dx,
            y: 0.19,
            z: tz + dz,
            sx: 0.024,
            sy: 0.38,
            sz: 0.024
        })),
        { name: 'table-leg' }
    );

    // Comida para llevar, cómics, portátil y mando
    box(group, 0.16, 0.16, 0.16, mats.takeout, tx - 0.22, 0.505, tz - 0.18, {
        cast: false,
        name: 'takeout-1'
    });
    box(group, 0.14, 0.13, 0.14, mats.takeout, tx - 0.2, 0.49, tz - 0.02, {
        cast: false,
        name: 'takeout-2'
    });
    box(group, 0.24, 0.015, 0.32, mats.fabricAccent, tx + 0.2, 0.4325, tz - 0.22, {
        ry: 0.15,
        cast: false,
        name: 'comic-1'
    });
    box(group, 0.24, 0.015, 0.32, mats.fabricOlive, tx + 0.24, 0.4475, tz - 0.18, {
        ry: -0.1,
        cast: false,
        name: 'comic-2'
    });
    const laptopGroup = new Group();
    laptopGroup.position.set(tx + 0.18, 0.434, tz + 0.3);
    laptopGroup.rotation.y = 0.4;
    box(laptopGroup, 0.3, 0.018, 0.21, mats.steelDark, 0, 0, 0, {
        cast: false,
        name: 'laptop-base'
    });
    const laptopHinge = new Group();
    laptopHinge.position.set(0, 0.009, -0.105);
    laptopHinge.rotation.x = -0.22;
    const laptopScreenMat = mats.monitor.clone();
    laptopScreenMat.emissiveIntensity = 0.75;
    box(laptopHinge, 0.3, 0.2, 0.012, mats.steelDark, 0, 0.1, 0, {
        cast: false,
        name: 'laptop-lid'
    });
    const laptopScreen = plane(laptopHinge, 0.28, 0.18, laptopScreenMat, 0, 0.1, 0.008, {
        name: 'laptop-screen'
    });
    laptopGroup.add(laptopHinge);
    group.add(laptopGroup);
    box(group, 0.11, 0.018, 0.05, mats.plasticBlack, tx - 0.1, 0.434, tz + 0.42, {
        ry: 0.7,
        cast: false,
        name: 'tv-remote'
    });
    cylinder(group, 0.033, 0.033, 0.09, mats.fabricAccent, tx + 0.05, 0.47, tz + 0.12, {
        cast: false,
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

    return { laptopScreen, laptopScreenMat };
}

function buildTv(group, mats, h) {
    const { box, cylinder, plane, pool } = h;
    const c = APARTMENT.furniture.tvConsole.box;
    const cx = (c.minX + c.maxX) / 2; // -5.65
    const cz = (c.minZ + c.maxZ) / 2; // 0

    // Mueble TV
    box(group, c.maxX - c.minX, 0.55, c.maxZ - c.minZ, mats.woodDark, cx, 0.275, cz, {
        bevel: true,
        name: 'tv-console'
    });
    box(group, 0.012, 0.44, c.maxZ - c.minZ - 0.12, mats.woodMid, c.maxX + 0.005, 0.275, cz, {
        cast: false,
        name: 'tv-console-front'
    });
    instancedGroup(
        group,
        pool.unitCylinder(12),
        mats.steelDark,
        [-0.75, 0.75].map((dz) => ({
            x: c.maxX + 0.024,
            y: 0.3,
            z: cz + dz,
            ry: Math.PI / 2,
            sx: 0.011,
            sy: 0.22,
            sz: 0.011
        })),
        { cast: false, name: 'console-handle' }
    );
    instancedGroup(
        group,
        pool.box(),
        mats.steelDark,
        [-0.75, 0.75].flatMap((dz) => [
            { x: c.maxX + 0.015, y: 0.385, z: cz + dz, sx: 0.018, sy: 0.014, sz: 0.014 },
            { x: c.maxX + 0.015, y: 0.215, z: cz + dz, sx: 0.018, sy: 0.014, sz: 0.014 }
        ]),
        { cast: false, name: 'console-handle-standoff' }
    );
    // Consola de videojuegos y figuras apoyadas a ras sobre el mueble (y = 0.55)
    box(group, 0.18, 0.05, 0.3, mats.plasticBlack, cx + 0.05, 0.575, cz - 0.55, {
        cast: false,
        name: 'game-console'
    });
    cylinder(group, 0.03, 0.035, 0.11, mats.fabricAccent, cx + 0.12, 0.605, cz + 0.6, {
        cast: false,
        name: 'figure-1'
    });
    cylinder(group, 0.03, 0.035, 0.1, mats.fabricOlive, cx + 0.1, 0.6, cz + 0.78, {
        cast: false,
        name: 'figure-2'
    });

    // TV
    const tvX = cx + 0.02;
    const tvW = 1.52,
        tvH = 0.86;
    const tvScreenMat = mats.tvScreen.clone();
    // Marco desplazado 3 mm hacia -X para evitar z-fighting con tv-screen en x = -5.625
    box(
        group,
        0.05,
        tvH + 0.05,
        tvW + 0.06,
        mats.plasticBlack,
        tvX - 0.023,
        0.55 + 0.03 + tvH / 2,
        cz,
        { name: 'tv-frame' }
    );
    // Mantener PlaneGeometry(1.52, 0.86) explícita para inspección de geometry.parameters en tests
    const tvScreen = plane(group, tvW, tvH, tvScreenMat, tvX + 0.005, 0.55 + 0.03 + tvH / 2, cz, {
        ry: Math.PI / 2,
        name: 'tv-screen',
        dedicatedGeometry: true
    });
    // Peana plana apoyada sobre el mueble (y = 0.55) + mástil trasero sujetando el marco
    box(group, 0.22, 0.016, 0.54, mats.plasticBlack, tvX - 0.01, 0.558, cz, {
        cast: false,
        name: 'tv-stand'
    });
    box(group, 0.032, 0.26, 0.14, mats.plasticBlack, tvX - 0.06, 0.685, cz, {
        cast: false,
        name: 'tv-stand-neck'
    });
    // LED de encendido (esquina inferior del marco)
    const led = new Mesh(pool.sphere(), new MeshBasicMaterial({ color: 0xff3020 }));
    led.scale.setScalar(0.008);
    led.position.set(tvX + 0.004, 0.575, cz - tvW / 2 + 0.05);
    group.add(led);
    // Barra de sonido apoyada delante del televisor sobre la superficie libre del mueble
    box(group, 0.075, 0.055, 0.92, mats.plasticBlack, -5.46, 0.5775, cz, {
        cast: false,
        name: 'soundbar'
    });

    // Resplandor azul tenue de la pantalla (frente a la pantalla dentro de la sala)
    const tvGlow = new PointLight(0x6284c8, 2.5, 3.5, 2);
    tvGlow.name = 'living-tv-glow';
    tvGlow.position.set(tvX + 0.55, 1.18, cz);
    group.add(tvGlow);

    return { tvGlow, tvScreen, tvScreenMat };
}

function buildBookshelf(group, mats, h) {
    const { box, cylinder, pool } = h;
    const b = APARTMENT.furniture.bookshelf.box;
    const bx = (b.minX + b.maxX) / 2; // 3.25
    const bz = (b.minZ + b.maxZ) / 2; // -4.075
    const width = b.maxX - b.minX; // 2.7
    const depth = b.maxZ - b.minZ; // 0.35
    const height = 2.3;

    // Estructura
    instancedGroup(
        group,
        pool.box(),
        mats.woodDark,
        [
            { x: b.minX + 0.025, y: height / 2, z: bz, sx: 0.05, sy: height, sz: depth },
            { x: b.maxX - 0.025, y: height / 2, z: bz, sx: 0.05, sy: height, sz: depth }
        ],
        { name: 'shelf-side' }
    );
    box(group, width, 0.05, depth, mats.woodDark, bx, height - 0.025, bz, { name: 'shelf-top' });
    box(group, width, 0.04, depth, mats.woodDark, bx, 0.02, bz, { name: 'shelf-bottom' });
    box(group, width - 0.1, height - 0.1, 0.015, mats.woodMid, bx, height / 2, b.minZ + 0.0075, {
        cast: false,
        name: 'shelf-back'
    });

    const shelfYs = [0.42, 0.86, 1.3, 1.74, 2.18];
    instancedGroup(
        group,
        pool.box(),
        mats.woodDark,
        shelfYs.map((y) => ({
            x: bx,
            y,
            z: bz,
            sx: width - 0.1,
            sy: 0.04,
            sz: depth - 0.04
        })),
        { name: 'shelf-board' }
    );

    // Libros instanciados apoyados sobre cada balda (variedad de colores, alturas y huecos)
    const bookGeo = new BoxGeometry(0.032, 1, 0.19);
    const bookMat = new MeshStandardMaterial({ roughness: 0.8 });
    const books = new InstancedMesh(bookGeo, bookMat, BOOK_COUNT);
    books.name = 'books';
    const matrix = new Matrix4();
    const color = new Color();
    const rand = mulberry32(4242);
    // 5 huecos útiles entre base (0.04) y las 5 baldas [0.42, 0.86, 1.30, 1.74, 2.18]
    const bayFloors = [0.04, 0.44, 0.88, 1.32, 1.76];
    const bayCeilings = [0.4, 0.84, 1.28, 1.72, 2.16];
    let placed = 0;
    for (let s = 0; s < bayFloors.length && placed < BOOK_COUNT; s++) {
        const floorY = bayFloors[s];
        const maxBookH = bayCeilings[s] - floorY - 0.015;
        let x = b.minX + 0.09;
        while (x < b.maxX - 0.14 && placed < BOOK_COUNT) {
            const w = 0.028 + rand() * 0.022;
            const h = Math.min(maxBookH, 0.19 + rand() * 0.14);
            const gap = rand() < 0.13 ? 0.06 + rand() * 0.1 : 0.002;
            const centerX = x + w / 2;
            // Reservar espacio para la pila tumbada en baldas impares y el cohete en bay 2
            const inLyingZone = s % 2 === 1 && centerX > bx - 0.84 && centerX < bx - 0.5;
            const inRocketZone = s === 2 && centerX > bx + 0.43 && centerX < bx + 0.67;
            if (!inLyingZone && !inRocketZone) {
                matrix.makeScale(w / 0.032, h, 1);
                matrix.setPosition(centerX, floorY + h / 2, bz);
                books.setMatrixAt(placed, matrix);
                color.set(BOOK_COLORS[Math.floor(rand() * BOOK_COLORS.length)]);
                books.setColorAt(placed, color);
                placed++;
            }
            x += w + gap;
        }
        // Pareja de libros apilados horizontalmente sobre cada balda impar
        if (s % 2 === 1) {
            let stackY = floorY;
            for (const [dx, bookLen, thickness] of [
                [-0.68, 0.24, 0.03],
                [-0.66, 0.21, 0.035]
            ]) {
                if (placed >= BOOK_COUNT) break;
                matrix.makeScale(bookLen / 0.032, thickness, 1);
                matrix.setPosition(bx + dx, stackY + thickness / 2, bz);
                books.setMatrixAt(placed, matrix);
                color.set(BOOK_COLORS[Math.floor(rand() * BOOK_COLORS.length)]);
                books.setColorAt(placed, color);
                stackY += thickness;
                placed++;
            }
        }
    }
    books.count = placed;
    books.instanceMatrix.needsUpdate = true;
    books.computeBoundingBox();
    books.computeBoundingSphere();
    books.castShadow = true;
    books.receiveShadow = true;
    group.add(books);

    // Cohete modelo en el segundo estante (guiño nerd)
    const rocket = new Group();
    rocket.position.set(bx + 0.55, shelfYs[1] + 0.02, bz);
    cylinder(rocket, 0.04, 0.04, 0.24, mats.paper, 0, 0.12, 0, {
        cast: false,
        name: 'rocket-body'
    });
    cylinder(rocket, 0.0, 0.041, 0.1, mats.fabricAccent, 0, 0.29, 0, {
        cast: false,
        name: 'rocket-nose'
    });
    instancedGroup(
        rocket,
        pool.box(),
        mats.fabricAccent,
        [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].map((rot) => ({
            x: Math.cos(rot) * 0.045,
            y: 0.04,
            z: Math.sin(rot) * 0.045,
            ry: -rot,
            sx: 0.05,
            sy: 0.08,
            sz: 0.012
        })),
        { cast: false, name: 'rocket-fin' }
    );
    group.add(rocket);
}

function buildSofaTable(group, mats, h) {
    const { box, cylinder, pool } = h;
    const t = APARTMENT.furniture.sofaTable.box;
    const tx = (t.minX + t.maxX) / 2; // 4.55
    const tz = (t.minZ + t.maxZ) / 2; // -0.6
    box(group, t.maxX - t.minX, 0.05, t.maxZ - t.minZ, mats.woodMid, tx, 0.66, tz, {
        bevel: true,
        name: 'sofa-table-top'
    });
    const sofaTableLegs = [];
    for (const dz of [-0.22, 0.22]) {
        sofaTableLegs.push(
            { x: tx - 0.5, y: 0.32, z: tz + dz, sx: 0.05, sy: 0.64, sz: 0.06 },
            { x: tx + 0.5, y: 0.32, z: tz + dz, sx: 0.05, sy: 0.64, sz: 0.06 }
        );
    }
    instancedGroup(group, pool.box(), mats.woodDark, sofaTableLegs, { name: 'sofa-table-leg' });
    // Tablero de ajedrez + libros + taza apoyados a ras sobre la consola (y = 0.685)
    box(group, 0.34, 0.025, 0.34, mats.chess, tx + 0.05, 0.6975, tz - 0.08, {
        cast: false,
        name: 'chess-board'
    });
    box(group, 0.2, 0.035, 0.28, mats.fabricOlive, tx - 0.3, 0.7025, tz + 0.05, {
        ry: 0.2,
        cast: false,
        name: 'book-stack'
    });
    box(group, 0.18, 0.03, 0.26, mats.fabricAccent, tx - 0.32, 0.735, tz + 0.05, {
        ry: -0.15,
        cast: false,
        name: 'book-stack'
    });
    cylinder(group, 0.032, 0.032, 0.08, mats.ceramic, tx + 0.42, 0.725, tz + 0.1, {
        cast: false,
        name: 'mug-2'
    });
}

function buildDnaCorner(group, mats, h) {
    const { cylinder, pool } = h;
    // Mesa auxiliar redonda (mástil conectado físicamente entre base y tablero)
    const st = APARTMENT.furniture.sideTable.box;
    const sx = (st.minX + st.maxX) / 2; // 1.6
    const sz = (st.minZ + st.maxZ) / 2; // -3.45
    cylinder(group, 0.28, 0.28, 0.04, mats.woodDark, sx, 0.6, sz, { name: 'side-table-top' });
    cylinder(group, 0.04, 0.04, 0.58, mats.woodMid, sx, 0.3, sz, { name: 'side-table-pole' });
    cylinder(group, 0.24, 0.24, 0.03, mats.woodMid, sx, 0.015, sz, { name: 'side-table-base' });
    // Peana metálica sobre el tablero (y = 0.62) donde anclan las dos hebras del ADN
    cylinder(group, 0.115, 0.115, 0.016, mats.steelDark, sx, 0.628, sz, { name: 'dna-stand' });

    // Modelo de ADN de doble hélice
    const dna = new Group();
    dna.position.set(sx, 0.63, sz);
    dna.rotation.y = 0.4;
    const turns = 1.6,
        r = 0.09,
        dnaHeight = 0.42,
        steps = 60;
    const strandA = [],
        strandB = [];
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const angle = t * turns * Math.PI * 2;
        strandA.push(new Vector3(Math.cos(angle) * r, t * dnaHeight, Math.sin(angle) * r));
        strandB.push(
            new Vector3(Math.cos(angle + Math.PI) * r, t * dnaHeight, Math.sin(angle + Math.PI) * r)
        );
    }
    const curveA = new CatmullRomCurve3(strandA);
    const curveB = new CatmullRomCurve3(strandB);
    const tubeA = new Mesh(new TubeGeometry(curveA, 48, 0.014, 6), mats.ivory);
    const tubeB = new Mesh(new TubeGeometry(curveB, 48, 0.014, 6), mats.ivory);
    tubeA.castShadow = false;
    tubeB.castShadow = false;
    dna.add(tubeA, tubeB);
    // Peldaños instanciados
    const up = new Vector3(0, 1, 0);
    const dir = new Vector3();
    const mid = new Vector3();
    const rungEntries = [];
    for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const a = strandA[Math.round(t * steps)];
        const b = strandB[Math.round(t * steps)];
        dir.subVectors(b, a);
        const length = dir.length();
        mid.addVectors(a, b).multiplyScalar(0.5);
        const quaternion = new Quaternion().setFromUnitVectors(up, dir.normalize());
        rungEntries.push({
            x: mid.x,
            y: mid.y,
            z: mid.z,
            quaternion,
            sx: 0.008,
            sy: length,
            sz: 0.008
        });
    }
    instancedGroup(dna, pool.unitCylinder(10), mats.ivory, rungEntries, {
        cast: false,
        receive: false,
        name: 'dna-rung'
    });
    group.add(dna);
}

function buildRug(group, mats, h) {
    const { box } = h;
    const r = APARTMENT.furniture.rug.box;
    const rx = (r.minX + r.maxX) / 2;
    const rz = (r.minZ + r.maxZ) / 2;
    box(group, r.maxX - r.minX, 0.014, r.maxZ - r.minZ, mats.rug, rx, 0.007, rz, {
        bevel: true,
        cast: false,
        receive: true,
        name: 'rug'
    });
}

function buildLamp(group, mats, h) {
    const { cylinder, pool } = h;
    const l = APARTMENT.furniture.floorLamp.box;
    const lx = (l.minX + l.maxX) / 2; // -1.45
    const lz = (l.minZ + l.maxZ) / 2; // -2.9
    cylinder(group, 0.165, 0.165, 0.03, mats.steelDark, lx, 0.015, lz, {
        cast: false,
        name: 'lamp-base'
    });
    cylinder(group, 0.032, 0.032, 0.022, mats.brass, lx, 0.035, lz, {
        cast: false,
        name: 'lamp-base-collar'
    });
    cylinder(group, 0.014, 0.014, 1.56, mats.brass, lx, 0.78, lz, {
        cast: false,
        name: 'lamp-pole'
    });
    // Portalámparas, vástago superior y araña de 3 radios uniendo el mástil a la pantalla
    cylinder(group, 0.024, 0.024, 0.065, mats.brass, lx, 1.575, lz, {
        cast: false,
        name: 'lamp-socket'
    });
    cylinder(group, 0.006, 0.006, 0.14, mats.brass, lx, 1.665, lz, {
        cast: false,
        name: 'lamp-harp-rod'
    });
    cylinder(group, 0.016, 0.016, 0.016, mats.brass, lx, 1.72, lz, {
        cast: false,
        name: 'lamp-spider-hub'
    });
    for (const angle of [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3]) {
        cylinder(
            group,
            0.004,
            0.004,
            0.142,
            mats.brass,
            lx + Math.cos(angle) * 0.071,
            1.72,
            lz + Math.sin(angle) * 0.071,
            {
                ry: -angle,
                rz: Math.PI / 2,
                cast: false,
                name: 'lamp-spider-spoke'
            }
        );
    }
    // Pantalla troncocónica de lino cálido con doble cara (traslúcida)
    const lampShadeMat = createWarmEmissiveMaterial(1.15, { doubleSide: true });
    const shade = new Mesh(pool.customCylinder(0.14, 0.22, 0.3, 16, 1, true), lampShadeMat);
    shade.position.set(lx, 1.6, lz);
    shade.castShadow = true;
    shade.name = 'lamp-shade';
    group.add(shade);

    const lampLight = new PointLight(0xffc98a, 4.6, 5.2, 2);
    lampLight.name = 'living-floor-lamp';
    lampLight.position.set(lx, 1.45, lz);
    group.add(lampLight);

    return { floorLamp: lampLight, lampShade: shade, lampShadeMat };
}

function buildPlant(group, mats, h) {
    const { cylinder, pool } = h;
    const p = APARTMENT.furniture.plant.box;
    const px = (p.minX + p.maxX) / 2; // 5.35
    const pz = (p.minZ + p.maxZ) / 2; // 3.55
    const rand = mulberry32(7319);

    // Maceta de terracota con aro superior y sustrato oscuro (geometrías pooled)
    cylinder(group, 0.21, 0.17, 0.34, mats.terracotta, px, 0.17, pz, { name: 'plant-pot' });
    cylinder(group, 0.222, 0.222, 0.04, mats.terracotta, px, 0.33, pz, {
        cast: false,
        name: 'plant-pot-rim'
    });
    cylinder(group, 0.195, 0.195, 0.02, mats.woodDark, px, 0.315, pz, {
        cast: false,
        name: 'plant-soil'
    });

    // Tronco y 3 ramas orgánicas en ángulo (Ficus Lyrata arquitectónico)
    cylinder(group, 0.028, 0.028, 0.88, mats.woodDark, px, 0.68, pz, { name: 'plant-trunk' });
    const branchEntries = [
        {
            x: px + 0.06,
            y: 1.12,
            z: pz + 0.02,
            rz: -0.34,
            rx: 0.12,
            sx: 0.015,
            sy: 0.42,
            sz: 0.015
        },
        {
            x: px - 0.07,
            y: 1.18,
            z: pz - 0.05,
            rz: 0.38,
            rx: -0.22,
            sx: 0.014,
            sy: 0.45,
            sz: 0.014
        },
        { x: px + 0.01, y: 1.24, z: pz - 0.06, rz: -0.1, rx: -0.34, sx: 0.013, sy: 0.38, sz: 0.013 }
    ];
    instancedGroup(group, pool.unitCylinder(16), mats.woodDark, branchEntries, {
        cast: false,
        name: 'plant-branch'
    });

    // 36 hojas botánicas esculpidas en filotaxis espiral (2 tonos verdes con brillo ceroso)
    const greenLeaves = [];
    const darkLeaves = [];
    const goldenAngle = 2.3999632;
    const crownCenters = [
        [px + 0.01, 1.05, pz + 0.01, 12],
        [px + 0.11, 1.28, pz + 0.05, 10],
        [px - 0.12, 1.35, pz - 0.09, 10],
        [px + 0.02, 1.48, pz - 0.08, 6]
    ];
    let leafIdx = 0;
    for (const [cx, cy, cz, count] of crownCenters) {
        for (let i = 0; i < count; i++) {
            const frac = i / Math.max(1, count - 1);
            const yaw = leafIdx * goldenAngle + (rand() - 0.5) * 0.35;
            const pitch = -0.58 + frac * 0.65 + (rand() - 0.5) * 0.22;
            const roll = (rand() - 0.5) * 0.35;
            const scale = 0.78 + rand() * 0.46;
            const entry = {
                x: cx + Math.cos(yaw) * 0.03,
                y: cy + (frac - 0.5) * 0.24,
                z: cz + Math.sin(yaw) * 0.03,
                rx: pitch,
                ry: yaw,
                rz: roll,
                sx: scale,
                sy: scale,
                sz: scale
            };
            if (leafIdx % 2 === 0) greenLeaves.push(entry);
            else darkLeaves.push(entry);
            leafIdx++;
        }
    }
    instancedGroup(group, pool.leaf(), mats.green, greenLeaves, {
        cast: true,
        receive: true,
        name: 'plant-leaf'
    });
    instancedGroup(group, pool.leaf(), mats.greenDark, darkLeaves, {
        cast: true,
        receive: true,
        name: 'plant-leaf'
    });
}

function buildWallArt(group, mats, h) {
    const { box, plane } = h;
    const B = APARTMENT.bounds;
    const t = B.wallThickness;
    // Dos cuadros en la pared sur (marco pegado al muro, lienzo 2 mm al frente mirando a −z)
    box(group, 0.61, 0.76, 0.03, mats.woodDark, -1.9, 1.72, B.maxZ - t - 0.015, {
        cast: false,
        name: 'art-1-frame'
    });
    plane(group, 0.55, 0.7, mats.artA, -1.9, 1.72, B.maxZ - t - 0.032, {
        ry: Math.PI,
        name: 'art-1'
    });
    box(group, 0.56, 0.68, 0.03, mats.woodMid, 1.4, 1.68, B.maxZ - t - 0.015, {
        cast: false,
        name: 'art-2-frame'
    });
    plane(group, 0.5, 0.62, mats.artB, 1.4, 1.68, B.maxZ - t - 0.032, {
        ry: Math.PI,
        name: 'art-2'
    });
    // Un cuadro vertical proporcionado a la pilastra libre (0.26 m) entre las ventanas norte
    box(group, 0.24, 0.44, 0.03, mats.woodDark, -0.9, 1.66, B.minZ + t + 0.015, {
        cast: false,
        name: 'art-3-frame'
    });
    plane(group, 0.2, 0.4, mats.artC, -0.9, 1.66, B.minZ + t + 0.032, { name: 'art-3' });
}

// ── Rincón de estudio: escritorio, silla y pizarra ──────────────────────

function buildStudyCorner(group, mats, h) {
    const { box, cylinder, plane, pool } = h;
    // Escritorio contra la pared norte
    const d = APARTMENT.furniture.desk.box;
    const dx = (d.minX + d.maxX) / 2; // -5.05
    const dz = (d.minZ + d.maxZ) / 2; // -3.65
    box(group, d.maxX - d.minX, 0.06, d.maxZ - d.minZ, mats.woodMid, dx, 0.71, dz, {
        name: 'desk-top'
    });
    instancedGroup(
        group,
        pool.box(),
        mats.woodDark,
        [
            { x: d.minX + 0.03, y: 0.34, z: dz, sx: 0.05, sy: 0.68, sz: d.maxZ - d.minZ },
            { x: d.maxX - 0.03, y: 0.34, z: dz, sx: 0.05, sy: 0.68, sz: d.maxZ - d.minZ }
        ],
        { name: 'desk-side' }
    );
    box(group, d.maxX - d.minX, 0.68, 0.04, mats.woodDark, dx, 0.34, d.minZ + 0.02, {
        name: 'desk-back'
    });

    // Monitor (pantalla mirando al sur +Z) + teclado + taza + papeles
    // Mantener BoxGeometry(0.56, 0.34, 0.02) explícita para inspección de geometry.parameters en tests
    const monitorScreenMat = mats.monitor.clone();
    box(group, 0.56, 0.34, 0.02, mats.plasticBlack, -5.3, 0.9, -3.5, {
        name: 'monitor-frame',
        dedicatedGeometry: true
    });
    const monitorScreen = plane(group, 0.52, 0.31, monitorScreenMat, -5.3, 0.9, -3.488, {
        name: 'monitor-screen'
    });
    box(group, 0.14, 0.02, 0.18, mats.plasticBlack, -5.3, 0.75, -3.52, {
        cast: false,
        name: 'monitor-stand'
    });
    box(group, 0.04, 0.16, 0.03, mats.plasticBlack, -5.3, 0.82, -3.52, {
        cast: false,
        name: 'monitor-neck'
    });
    box(group, 0.42, 0.02, 0.13, mats.plasticBlack, -4.7, 0.75, -3.55, {
        ry: 0.08,
        cast: false,
        name: 'keyboard'
    });
    cylinder(group, 0.035, 0.035, 0.1, mats.fabricAccent, -4.43, 0.79, -3.56, {
        cast: false,
        name: 'desk-mug'
    });
    box(group, 0.2, 0.012, 0.27, mats.paper, -4.6, 0.746, -3.75, {
        ry: 0.35,
        cast: false,
        name: 'papers'
    });

    // Lámpara de escritorio articulada (base → mástil → codo → brazo → pantalla hacia el teclado)
    const deskShadeMat = new MeshStandardMaterial({
        color: 0x1a1208,
        emissive: 0xffc27a,
        emissiveIntensity: 1.2
    });
    const lampBaseX = -4.48,
        lampBaseZ = -3.76;
    const lampElbow = new Vector3(lampBaseX, 1.03, lampBaseZ);
    const lampHeadMount = new Vector3(-4.64, 1.06, -3.66);
    const lampTarget = new Vector3(-4.85, 0.74, -3.55);
    cylinder(group, 0.075, 0.075, 0.022, mats.steelDark, lampBaseX, 0.751, lampBaseZ, {
        cast: false,
        name: 'desk-lamp-base'
    });
    cylinder(group, 0.011, 0.011, 0.275, mats.steelDark, lampBaseX, 0.8925, lampBaseZ, {
        cast: false,
        name: 'desk-lamp-pole'
    });
    cylinder(group, 0.018, 0.018, 0.026, mats.steelDark, lampElbow.x, lampElbow.y, lampElbow.z, {
        rx: Math.PI / 2,
        cast: false,
        name: 'desk-lamp-elbow'
    });
    const deskArmVec = new Vector3().subVectors(lampHeadMount, lampElbow);
    const deskArmMid = new Vector3().addVectors(lampElbow, lampHeadMount).multiplyScalar(0.5);
    const deskArm = cylinder(
        group,
        0.009,
        0.009,
        deskArmVec.length(),
        mats.steelDark,
        deskArmMid.x,
        deskArmMid.y,
        deskArmMid.z,
        { cast: false, name: 'desk-lamp-arm' }
    );
    deskArm.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), deskArmVec.clone().normalize());

    const deskAimDir = new Vector3().subVectors(lampTarget, lampHeadMount).normalize();
    const deskShadeQuat = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), deskAimDir);
    const deskCap = cylinder(
        group,
        0.026,
        0.026,
        0.026,
        mats.steelDark,
        lampHeadMount.x + deskAimDir.x * 0.006,
        lampHeadMount.y + deskAimDir.y * 0.006,
        lampHeadMount.z + deskAimDir.z * 0.006,
        { cast: false, name: 'desk-lamp-cap' }
    );
    deskCap.quaternion.copy(deskShadeQuat);

    const deskLampShade = cylinder(
        group,
        0.025,
        0.062,
        0.09,
        deskShadeMat,
        lampHeadMount.x + deskAimDir.x * 0.05,
        lampHeadMount.y + deskAimDir.y * 0.05,
        lampHeadMount.z + deskAimDir.z * 0.05,
        {
            cast: false,
            name: 'desk-lamp-shade'
        }
    );
    deskLampShade.quaternion.copy(deskShadeQuat);

    const deskLight = new SpotLight(0xffc27a, 1.9, 3.2, Math.PI / 3.6, 0.72, 2);
    deskLight.name = 'study-desk-lamp';
    deskLight.position.set(
        lampHeadMount.x + deskAimDir.x * 0.095,
        lampHeadMount.y + deskAimDir.y * 0.095,
        lampHeadMount.z + deskAimDir.z * 0.095
    );
    deskLight.target.position.copy(lampTarget);
    deskLight.castShadow = false;
    group.add(deskLight.target);
    group.add(deskLight);

    // Silla de escritorio con columna dorsal limpia en L (bajo asiento → respaldo en +Z)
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
    box(group, 0.36, 0.42, 0.05, mats.fabricOlive, chx, 0.72, chz + 0.24, {
        rx: 0.12,
        name: 'office-chair-back'
    });
    box(group, 0.065, 0.028, 0.295, mats.steelDark, chx, 0.422, chz + 0.106, {
        name: 'office-chair-spine-horiz'
    });
    box(group, 0.065, 0.31, 0.028, mats.steelDark, chx, 0.565, chz + 0.258, {
        rx: 0.12,
        name: 'office-chair-spine-vert'
    });

    // Pizarra blanca sobre bastidor móvil real (horquillas → pies en T → postes → refuerzos → bandeja)
    const wb = APARTMENT.furniture.whiteboard.box;
    const wx = (wb.minX + wb.maxX) / 2; // -2.6
    const wz = (wb.minZ + wb.maxZ) / 2; // -1.1
    const wbGroup = new Group();
    wbGroup.position.set(wx, 0, wz);
    wbGroup.rotation.y = 0.3;
    box(wbGroup, 1.8, 1.1, 0.06, mats.trim, 0, 1.4, 0, { name: 'whiteboard-frame' });
    plane(wbGroup, 1.72, 1.02, mats.whiteboard, 0, 1.4, 0.032, { name: 'whiteboard-surface' });
    const wbCorners = [
        [-0.75, -0.4],
        [0.75, -0.4],
        [-0.75, 0.4],
        [0.75, 0.4]
    ];
    const wbStandEntries = [
        // 4 horquillas verticales conectando cada rueda con los pies horizontales
        ...wbCorners.map(([lx, lz]) => ({
            x: lx,
            y: 0.068,
            z: lz,
            sx: 0.032,
            sy: 0.056,
            sz: 0.032
        })),
        // 2 pies horizontales en T uniendo ruedas delantera y trasera (z = -0.42..+0.42)
        { x: -0.75, y: 0.105, z: 0, sx: 0.042, sy: 0.036, sz: 0.84 },
        { x: 0.75, y: 0.105, z: 0, sx: 0.042, sy: 0.036, sz: 0.84 },
        // 2 postes verticales principales conectados físicamente a la base del marco (y = 0.85)
        { x: -0.75, y: 0.495, z: 0, sx: 0.04, sy: 0.77, sz: 0.04 },
        { x: 0.75, y: 0.495, z: 0, sx: 0.04, sy: 0.77, sz: 0.04 },
        // 2 montantes traseros + barra de anclaje sujetando el dorso del marco
        { x: -0.75, y: 1.15, z: -0.042, sx: 0.036, sy: 0.62, sz: 0.026 },
        { x: 0.75, y: 1.15, z: -0.042, sx: 0.036, sy: 0.62, sz: 0.026 },
        { x: 0, y: 1.4, z: -0.042, sx: 1.54, sy: 0.032, sz: 0.024 },
        // Travesaño horizontal estabilizador inferior entre los dos postes
        { x: 0, y: 0.28, z: 0, sx: 1.5, sy: 0.032, sz: 0.032 },
        // 4 cartelas diagonales reforzando la unión pies en T ↔ postes verticales
        { x: -0.75, y: 0.238, z: 0.13, rx: -0.815, sx: 0.026, sy: 0.355, sz: 0.026 },
        { x: -0.75, y: 0.238, z: -0.13, rx: 0.815, sx: 0.026, sy: 0.355, sz: 0.026 },
        { x: 0.75, y: 0.238, z: 0.13, rx: -0.815, sx: 0.026, sy: 0.355, sz: 0.026 },
        { x: 0.75, y: 0.238, z: -0.13, rx: 0.815, sx: 0.026, sy: 0.355, sz: 0.026 },
        // Bandeja inferior frontal para marcadores y borrador
        { x: 0, y: 0.852, z: 0.068, sx: 1.42, sy: 0.018, sz: 0.08 },
        { x: 0, y: 0.866, z: 0.104, sx: 1.42, sy: 0.02, sz: 0.01 }
    ];
    instancedGroup(wbGroup, pool.box(), mats.steelDark, wbStandEntries, {
        name: 'whiteboard-stand'
    });
    // Borrador y marcadores descansando sobre la bandeja de la pizarra
    box(wbGroup, 0.12, 0.032, 0.042, mats.plasticBlack, 0.42, 0.877, 0.068, {
        cast: false,
        name: 'whiteboard-eraser'
    });
    cylinder(wbGroup, 0.008, 0.008, 0.13, mats.fabricAccent, -0.35, 0.869, 0.068, {
        rz: Math.PI / 2,
        cast: false,
        name: 'whiteboard-marker-1'
    });
    cylinder(wbGroup, 0.008, 0.008, 0.13, mats.ceramic, -0.18, 0.869, 0.072, {
        rz: Math.PI / 2,
        cast: false,
        name: 'whiteboard-marker-2'
    });
    instancedGroup(
        wbGroup,
        pool.unitCylinder(12),
        mats.plasticBlack,
        wbCorners.map(([lx, lz]) => ({
            x: lx,
            y: 0.04,
            z: lz,
            rz: Math.PI / 2,
            sx: 0.035,
            sy: 0.02,
            sz: 0.035
        })),
        { cast: false, receive: false, name: 'whiteboard-wheel' }
    );
    group.add(wbGroup);

    // Foco de riel dirigido a la pizarra (riel en techo → adaptador → tallo → rótula → cabezal orientado)
    const spotCfg = APARTMENT.lights.studySpot || {
        position: [-2.35, 2.52, -2.15],
        target: [-2.6, 1.4, -1.1]
    };
    const [sx, sy, sz] = spotCfg.position;
    box(group, 0.46, 0.028, 0.045, mats.steelDark, sx, APARTMENT.bounds.height - 0.014, sz, {
        cast: false,
        name: 'study-spot-rail'
    });
    box(group, 0.07, 0.03, 0.046, mats.steelDark, sx, APARTMENT.bounds.height - 0.038, sz, {
        cast: false,
        name: 'study-spot-adapter'
    });
    cylinder(group, 0.011, 0.011, 0.135, mats.steelDark, sx, sy + 0.068, sz, {
        cast: false,
        name: 'study-spot-stem'
    });
    cylinder(group, 0.018, 0.018, 0.032, mats.steelDark, sx, sy, sz, {
        rx: Math.PI / 2,
        cast: false,
        name: 'study-spot-knuckle'
    });
    const studySpotHead = new Group();
    studySpotHead.name = 'study-spot-head';
    studySpotHead.position.set(sx, sy, sz);
    studySpotHead.lookAt(spotCfg.target[0], spotCfg.target[1], spotCfg.target[2]);
    cylinder(studySpotHead, 0.045, 0.045, 0.145, mats.steelDark, 0, 0, 0.018, {
        rx: Math.PI / 2,
        cast: false,
        name: 'study-spot-housing'
    });
    const studySpotLensMat = createWarmEmissiveMaterial();
    const studySpotLens = cylinder(
        studySpotHead,
        0.038,
        0.038,
        0.008,
        studySpotLensMat,
        0,
        0,
        0.089,
        {
            rx: Math.PI / 2,
            cast: false,
            name: 'study-spot-lens'
        }
    );
    group.add(studySpotHead);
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

function buildLights(group, mats, B, h) {
    const { cylinder, pool } = h;
    // Rebote indirecto de primer orden (actualizado dinámicamente por zona en ApartmentLightingController)
    const hemi = new HemisphereLight(0xdce2ee, 0xd8d2c8, 0.52);
    hemi.name = 'hemisphere';
    group.add(hemi);

    // Relleno mínimo neutro para preservar profundidad real en sombras
    const ambient = new AmbientLight(0xd8dde8, 0.04);
    ambient.name = 'ambient';
    group.add(ambient);

    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;

    // Luna entrando por las ventanas (frustum ceñido al apartamento -> 2.5x mayor nitidez)
    const [mx, my, mz] = APARTMENT.lights.moon.position;
    const moon = new DirectionalLight(0x9db8ff, 0.55);
    moon.position.set(mx, my, mz);
    moon.castShadow = true;
    const moonShadowSize = isMobileViewport ? 1024 : 2048;
    moon.shadow.mapSize.set(moonShadowSize, moonShadowSize);
    moon.shadow.camera.left = -7.2;
    moon.shadow.camera.right = 7.2;
    moon.shadow.camera.top = 5.5;
    moon.shadow.camera.bottom = -5.5;
    moon.shadow.camera.near = 2;
    moon.shadow.camera.far = 36;
    moon.shadow.bias = -0.0004;
    moon.shadow.normalBias = 0.03;
    moon.shadow.radius = 3.5;
    moon.name = 'moon-light';
    group.add(moon);
    const target = new Object3D();
    target.position.set(...APARTMENT.lights.moon.target);
    group.add(target);
    moon.target = target;

    // Focos empotrados arquitectónicos (SpotLights hacia abajo: eliminan manchas quemadas en techo)
    const baseCanMat = new MeshStandardMaterial({
        color: 0x161412,
        emissive: 0xffe6c7,
        emissiveIntensity: 2.2,
        roughness: 0.25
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

    const trimGeo = new TorusGeometry(0.132, 0.014, 6, 16);
    const trimEntries = [];
    const baffleEntries = [];
    // 1024px en escritorio (4mm/texel con radius 3.5 PCF) ahorra 4x fillrate & VRAM frente a 2048px
    const interiorShadowSize = isMobileViewport ? 512 : 1024;
    let livingShadowCount = 0;

    for (const can of APARTMENT.lights.cans) {
        const zoneId = can.zone && cansByZone[can.zone] ? can.zone : 'living';
        const mesh = cylinder(
            group,
            0.095,
            0.105,
            0.016,
            canMatByZone[zoneId],
            can.x,
            B.height - 0.014,
            can.z,
            {
                cast: false,
                name: `ceiling-can-${zoneId}`
            }
        );
        baffleEntries.push({
            x: can.x,
            y: B.height - 0.01,
            z: can.z,
            sx: 0.125,
            sy: 0.012,
            sz: 0.125
        });
        trimEntries.push({
            x: can.x,
            y: B.height - 0.012,
            z: can.z,
            rx: Math.PI / 2
        });

        // Downlight físico con cono amplio suave hacia el suelo (0 luz directa hacia arriba en techo)
        const light = new SpotLight(0xffd9a8, 7.2, 7.4, Math.PI * 0.39, 0.85, 2);
        light.position.set(can.x, B.height - 0.04, can.z);
        const canTarget = new Object3D();
        canTarget.position.set(can.x, 0, can.z);
        group.add(canTarget);
        light.target = canTarget;

        // Sombras bajo demanda en los 2 focos clave de la sala (anclan sofá, mesa, isla y nevera)
        const shouldCastInteriorShadow = zoneId === 'living' && livingShadowCount < 2;
        light.castShadow = shouldCastInteriorShadow;
        if (shouldCastInteriorShadow) {
            livingShadowCount++;
            light.shadow.mapSize.set(interiorShadowSize, interiorShadowSize);
            light.shadow.camera.near = 0.5;
            light.shadow.camera.far = 6.8;
            light.shadow.bias = -0.00025;
            light.shadow.normalBias = 0.016;
            light.shadow.radius = 3.5;
        }

        light.name = `can-light-${zoneId}`;
        group.add(light);
        cansByZone[zoneId].meshes.push(mesh);
        cansByZone[zoneId].lights.push(light);
    }
    instancedGroup(group, pool.unitCylinder(16), mats.plasticBlack, baffleEntries, {
        cast: false,
        receive: true,
        name: 'ceiling-can-baffle'
    });
    instancedGroup(group, trimGeo, mats.steelLight, trimEntries, {
        cast: false,
        receive: false,
        name: 'ceiling-can-trim'
    });

    return { hemi, ambient, moon, cansByZone, canMatByZone };
}

// ── Interruptores físicos 3D en pared (living, study, kitchen) ──────────

function buildWallSwitches(group, mats, zones, h) {
    const { box, pool } = h;
    const switches = {};
    const hitMat = new MeshBasicMaterial({ visible: false });

    for (const [zoneId, cfg] of Object.entries(APARTMENT.switches || {})) {
        const swGroup = new Group();
        swGroup.name = `wall-switch-${zoneId}`;
        swGroup.position.set(cfg.x, cfg.y, cfg.z);
        swGroup.rotation.y = cfg.rotY || 0;

        box(swGroup, 0.09, 0.14, 0.028, mats.ivory, 0, 0, -0.007, {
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

        const hitTarget = new Mesh(pool.box(), hitMat);
        hitTarget.scale.set(0.28, 0.34, 0.16);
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
