/**
 * Paisaje urbano nocturno visible por las ventanas de la pared norte:
 * cielo con estrellas, luna con halo y dos filas de edificios con ventanas
 * encendidas (InstancedMesh). Todo queda fuera del volumen del apartamento.
 */
import {
    Group,
    Mesh,
    SphereGeometry,
    PlaneGeometry,
    BoxGeometry,
    MeshBasicMaterial,
    MeshStandardMaterial,
    InstancedMesh,
    Matrix4,
    Color,
    AdditiveBlending,
    BackSide
} from 'three';
import {
    createSkyTexture,
    createMoonTexture,
    createCityWindowsTexture,
    loadApartmentPbrMaps
} from './textures.js';
import { mulberry32 } from '../utils/math.js';

export function createCityscape(scene, { onTextureReady } = {}) {
    const group = new Group();
    group.name = 'cityscape';

    // ── Cielo (actualizado asíncronamente con city_horizon.webp) ──────────
    const skyMat = new MeshBasicMaterial({
        map: createSkyTexture(),
        side: BackSide,
        fog: false,
        depthWrite: false
    });
    const sky = new Mesh(new SphereGeometry(90, 32, 16), skyMat);
    sky.name = 'sky';
    sky.castShadow = false;
    group.add(sky);

    loadApartmentPbrMaps({ skyMat, onTextureReady });

    // ── Luna ──────────────────────────────────────────────────────────────
    const moon = new Mesh(
        new PlaneGeometry(7, 7),
        new MeshBasicMaterial({
            map: createMoonTexture(),
            transparent: true,
            blending: AdditiveBlending,
            depthWrite: false,
            fog: false
        })
    );
    moon.position.set(-20, 27, -48);
    moon.lookAt(0, 1.6, 0);
    moon.name = 'moon';
    group.add(moon);

    // ── Suelo exterior (asfalto oscuro sin coste PBR multi-luz) ───────────
    const ground = new Mesh(new PlaneGeometry(160, 80), new MeshBasicMaterial({ color: 0x07090e }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.06, -44);
    ground.name = 'exterior-ground';
    group.add(ground);

    // ── Edificios ─────────────────────────────────────────────────────────
    const facadeA = new MeshStandardMaterial({
        color: 0x0d1120,
        roughness: 0.85,
        emissive: new Color(0xffd9a8),
        emissiveIntensity: 1.35,
        emissiveMap: createCityWindowsTexture(1, { litRatio: 0.4 })
    });
    const facadeB = new MeshStandardMaterial({
        color: 0x0a0e1a,
        roughness: 0.9,
        emissive: new Color(0xbfd4ff),
        emissiveIntensity: 1.15,
        emissiveMap: createCityWindowsTexture(2, { litRatio: 0.28, coolRatio: 0.7 })
    });

    const rows = [
        {
            count: 14,
            zRange: [-34, -13],
            xRange: [-38, 26],
            hRange: [10, 30],
            wRange: [6, 12],
            mat: facadeA,
            seed: 51
        },
        {
            count: 20,
            zRange: [-72, -38],
            xRange: [-52, 42],
            hRange: [14, 40],
            wRange: [7, 14],
            mat: facadeB,
            seed: 93
        }
    ];

    const buildingGeo = new BoxGeometry(1, 1, 1);

    for (const row of rows) {
        const instanced = new InstancedMesh(buildingGeo, row.mat, row.count);
        instanced.name = 'buildings';
        instanced.castShadow = false;
        instanced.receiveShadow = false;
        const matrix = new Matrix4();
        const rand = mulberry32(row.seed);
        for (let i = 0; i < row.count; i++) {
            const w = row.wRange[0] + rand() * (row.wRange[1] - row.wRange[0]);
            const d = 8 + rand() * 10;
            const h = row.hRange[0] + rand() * (row.hRange[1] - row.hRange[0]);
            const x = row.xRange[0] + rand() * (row.xRange[1] - row.xRange[0]);
            const z = row.zRange[0] + rand() * (row.zRange[1] - row.zRange[0]);
            // separar ligeramente del suelo para evitar z-fighting de sombras
            matrix.makeScale(w, h, d);
            matrix.setPosition(x, h / 2 - 0.02, z);
            instanced.setMatrixAt(i, matrix);
        }
        instanced.instanceMatrix.needsUpdate = true;
        instanced.computeBoundingBox();
        instanced.computeBoundingSphere();
        group.add(instanced);
    }

    // ── Bruma cálida distante en el horizonte urbano (sin sombras) ────────
    const horizonGlow = new Mesh(
        new PlaneGeometry(120, 14),
        new MeshBasicMaterial({
            color: 0xffb874,
            transparent: true,
            opacity: 0.12,
            blending: AdditiveBlending,
            depthWrite: false,
            fog: false
        })
    );
    horizonGlow.position.set(0, 5.5, -62);
    horizonGlow.name = 'city-horizon-glow';
    horizonGlow.castShadow = false;
    group.add(horizonGlow);

    // ── Una farola lejana con halo cálido (solo visual) ──────────────────
    const lampGlow = new Mesh(
        new PlaneGeometry(3, 3),
        new MeshBasicMaterial({
            color: 0xffc37a,
            transparent: true,
            opacity: 0.5,
            blending: AdditiveBlending,
            depthWrite: false
        })
    );
    lampGlow.position.set(-14, 5.4, -15.5);
    lampGlow.lookAt(0, 1.6, 0);
    lampGlow.name = 'street-lamp-glow';
    lampGlow.castShadow = false;
    group.add(lampGlow);

    let disposed = false;
    group.dispose = () => {
        if (disposed) return;
        disposed = true;
        const geos = new Set();
        const mats = new Set();
        group.traverse((obj) => {
            if (obj.geometry) geos.add(obj.geometry);
            if (obj.material) {
                if (Array.isArray(obj.material)) {
                    for (const m of obj.material) if (m) mats.add(m);
                } else {
                    mats.add(obj.material);
                }
            }
        });
        for (const geo of geos) geo.dispose?.();
        for (const mat of mats) mat.dispose?.();
        group.clear();
        scene?.remove?.(group);
    };

    scene.add(group);
    return group;
}
