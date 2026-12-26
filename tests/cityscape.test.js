import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';

import * as cityscapeModule from '../src/apartment/cityscape.js';
import { createCityscape } from '../src/apartment/cityscape.js';
import { APARTMENT } from '../src/apartment/config.js';
import { disposeApartmentTextures } from '../src/apartment/textures.js';

describe('createCityscape (exterior bounds, shadow hygiene, determinism & sky PBR wiring)', () => {
    const originalDocument = globalThis.document;
    const originalWindow = globalThis.window;

    afterEach(() => {
        vi.restoreAllMocks();
        disposeApartmentTextures();
        globalThis.document = originalDocument;
        globalThis.window = originalWindow;
    });

    it('attaches cityscape group with all 7 expected child meshes/instanced rows and exports only createCityscape', () => {
        expect(Object.keys(cityscapeModule)).toEqual(['createCityscape']);

        const scene = new THREE.Scene();
        const group = createCityscape(scene);

        expect(group).toBeInstanceOf(THREE.Group);
        expect(group.name).toBe('cityscape');
        expect(group.parent).toBe(scene);
        expect(scene.getObjectByName('cityscape')).toBe(group);
        expect(group.children).toHaveLength(7);

        const sky = group.getObjectByName('sky');
        const moon = group.getObjectByName('moon');
        const ground = group.getObjectByName('exterior-ground');
        const horizonGlow = group.getObjectByName('city-horizon-glow');
        const lampGlow = group.getObjectByName('street-lamp-glow');
        const buildingRows = group.children.filter(
            (child) => child.isInstancedMesh && child.name === 'buildings'
        );

        expect(sky).toBeInstanceOf(THREE.Mesh);
        expect(moon).toBeInstanceOf(THREE.Mesh);
        expect(ground).toBeInstanceOf(THREE.Mesh);
        expect(horizonGlow).toBeInstanceOf(THREE.Mesh);
        expect(lampGlow).toBeInstanceOf(THREE.Mesh);
        expect(buildingRows).toHaveLength(2);
        expect(buildingRows[0].count).toBe(14);
        expect(buildingRows[1].count).toBe(20);
        expect(buildingRows[0].count + buildingRows[1].count).toBe(34);
    });

    it('keeps all 34 building AABBs finite and strictly exterior (frontZ < APARTMENT.bounds.minZ) and exterior-ground below y = 0', () => {
        const scene = new THREE.Scene();
        const group = createCityscape(scene);

        const ground = group.getObjectByName('exterior-ground');
        expect(ground.position.y).toBeLessThan(0);
        expect(ground.position.y).toBeCloseTo(-0.06, 5);

        const buildingRows = group.children.filter(
            (child) => child.isInstancedMesh && child.name === 'buildings'
        );
        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();

        let totalInstances = 0;
        for (const row of buildingRows) {
            for (let i = 0; i < row.count; i++) {
                row.getMatrixAt(i, matrix);
                for (const element of matrix.elements) {
                    expect(Number.isFinite(element)).toBe(true);
                }

                matrix.decompose(position, quaternion, scale);
                expect(Number.isFinite(position.x)).toBe(true);
                expect(Number.isFinite(position.y)).toBe(true);
                expect(Number.isFinite(position.z)).toBe(true);
                expect(scale.x).toBeGreaterThan(0);
                expect(scale.y).toBeGreaterThan(0);
                expect(scale.z).toBeGreaterThan(0);

                // Building front face (+Z edge) must never cross the apartment north wall
                const frontZ = position.z + scale.z / 2;
                expect(frontZ).toBeLessThan(APARTMENT.bounds.minZ);
                totalInstances++;
            }
        }

        expect(totalInstances).toBe(34);
    });

    it('enforces zero shadow casters across cityscape and disables both castShadow & receiveShadow on building InstancedMeshes', () => {
        const scene = new THREE.Scene();
        const group = createCityscape(scene);

        const shadowCasters = [];
        let meshCount = 0;
        group.traverse((obj) => {
            if (obj.isMesh) {
                meshCount++;
                if (obj.castShadow) shadowCasters.push(obj.name);
            }
        });

        expect(meshCount).toBe(7);
        expect(shadowCasters).toEqual([]);

        const buildingRows = group.children.filter(
            (child) => child.isInstancedMesh && child.name === 'buildings'
        );
        expect(buildingRows).toHaveLength(2);
        for (const row of buildingRows) {
            expect(row.castShadow).toBe(false);
            expect(row.receiveShadow).toBe(false);
        }
    });

    it('produces byte-identical building instance matrices across repeated calls', () => {
        const groupA = createCityscape(new THREE.Scene());
        const groupB = createCityscape(new THREE.Scene());

        const rowsA = groupA.children.filter((c) => c.isInstancedMesh && c.name === 'buildings');
        const rowsB = groupB.children.filter((c) => c.isInstancedMesh && c.name === 'buildings');

        expect(rowsA).toHaveLength(2);
        expect(rowsB).toHaveLength(2);

        for (let r = 0; r < rowsA.length; r++) {
            const bytesA = new Uint8Array(
                rowsA[r].instanceMatrix.array.buffer,
                rowsA[r].instanceMatrix.array.byteOffset,
                rowsA[r].instanceMatrix.array.byteLength
            );
            const bytesB = new Uint8Array(
                rowsB[r].instanceMatrix.array.buffer,
                rowsB[r].instanceMatrix.array.byteOffset,
                rowsB[r].instanceMatrix.array.byteLength
            );
            expect(bytesA).toEqual(bytesB);
        }
    });

    it('configures sky material with BackSide, fog: false, depthWrite: false and upgrades sky map + invokes onTextureReady on city_horizon.webp load', () => {
        globalThis.document = {
            createElement: () => ({
                width: 0,
                height: 0,
                getContext: () => null
            })
        };
        globalThis.window = {};

        const pendingLoads = [];
        vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(
            (url, onLoad, _onProgress, onError) => {
                pendingLoads.push({ url, onLoad, onError });
                return new THREE.Texture();
            }
        );

        const onTextureReady = vi.fn();
        const scene = new THREE.Scene();
        const group = createCityscape(scene, { onTextureReady });

        const sky = group.getObjectByName('sky');
        expect(sky.material.side).toBe(THREE.BackSide);
        expect(sky.material.fog).toBe(false);
        expect(sky.material.depthWrite).toBe(false);

        const placeholderMap = sky.material.map;
        const skyReq = pendingLoads.find((req) => req.url.includes('city_horizon.webp'));
        expect(skyReq).toBeDefined();

        const loadedSkyTex = new THREE.Texture();
        skyReq.onLoad(loadedSkyTex);

        expect(sky.material.map).toBe(loadedSkyTex);
        expect(sky.material.map).not.toBe(placeholderMap);
        expect(onTextureReady).toHaveBeenCalledTimes(1);
    });

    it('shares a single hoisted unit BoxGeometry(1, 1, 1) across building rows and computes finite boundingSpheres', () => {
        const scene = new THREE.Scene();
        const group = createCityscape(scene);

        const buildingRows = group.children.filter(
            (child) => child.isInstancedMesh && child.name === 'buildings'
        );
        expect(buildingRows).toHaveLength(2);
        expect(buildingRows[0].geometry).toBe(buildingRows[1].geometry);
        expect(buildingRows[0].geometry.parameters).toMatchObject({
            width: 1,
            height: 1,
            depth: 1
        });

        for (const row of buildingRows) {
            expect(row.boundingSphere).toBeTruthy();
            expect(Number.isFinite(row.boundingSphere.radius)).toBe(true);
            expect(row.boundingSphere.radius).toBeGreaterThan(0);
            expect(Number.isFinite(row.boundingSphere.center.x)).toBe(true);
            expect(Number.isFinite(row.boundingSphere.center.y)).toBe(true);
            expect(Number.isFinite(row.boundingSphere.center.z)).toBe(true);
        }

        const uniqueGeometries = new Set();
        group.traverse((obj) => {
            if (obj.isMesh && obj.geometry) uniqueGeometries.add(obj.geometry);
        });
        expect(uniqueGeometries.size).toBe(6);
    });

    it('uses lightweight MeshBasicMaterial on exterior-ground and exposes idempotent group.dispose()', () => {
        const scene = new THREE.Scene();
        const group = createCityscape(scene);

        const ground = group.getObjectByName('exterior-ground');
        expect(ground.material).toBeInstanceOf(THREE.MeshBasicMaterial);
        expect(typeof group.dispose).toBe('function');

        const geoDisposeSpies = [];
        const matDisposeSpies = [];
        const seenGeo = new Set();
        const seenMat = new Set();
        group.traverse((obj) => {
            if (!obj.isMesh) return;
            if (obj.geometry && !seenGeo.has(obj.geometry)) {
                seenGeo.add(obj.geometry);
                geoDisposeSpies.push(vi.spyOn(obj.geometry, 'dispose'));
            }
            if (obj.material && !seenMat.has(obj.material)) {
                seenMat.add(obj.material);
                matDisposeSpies.push(vi.spyOn(obj.material, 'dispose'));
            }
        });

        group.dispose();
        expect(group.parent).toBeNull();
        expect(scene.getObjectByName('cityscape')).toBeUndefined();
        for (const spy of geoDisposeSpies) expect(spy).toHaveBeenCalledTimes(1);
        for (const spy of matDisposeSpies) expect(spy).toHaveBeenCalledTimes(1);

        // Idempotent second call
        expect(() => group.dispose()).not.toThrow();
        for (const spy of geoDisposeSpies) expect(spy).toHaveBeenCalledTimes(1);
    });
});
