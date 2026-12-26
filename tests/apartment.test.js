import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import {
    APARTMENT,
    getWallColliders,
    getFurnitureColliders,
    getAllColliders
} from '../src/apartment/config.js';
import {
    WalkController,
    createKeyboardTracker,
    shouldBlockApartmentKeyboard
} from '../src/apartment/walk.js';
import { buildApartment } from '../src/apartment/builder.js';

const overlaps = (a, b) => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;

const fakeKeyboard = (codes) => ({ pressed: (code) => codes.has(code) });

function step(controller, seconds = 1) {
    const dt = 1 / 60;
    for (let i = 0; i < Math.round(seconds / dt); i++) controller.update(dt);
}

describe('configuración del apartamento (plano y colisiones)', () => {
    it('define un volumen interior coherente', () => {
        const { bounds } = APARTMENT;
        expect(bounds.minX).toBeLessThan(bounds.maxX);
        expect(bounds.minZ).toBeLessThan(bounds.maxZ);
        expect(bounds.height).toBeGreaterThan(2);
        expect(bounds.wallThickness).toBeGreaterThan(0);
    });

    it('genera los 4 muros exteriores', () => {
        const walls = getWallColliders();
        expect(walls).toHaveLength(4);
        for (const wall of walls) {
            expect(wall.maxX - wall.minX).toBeGreaterThan(0);
            expect(wall.maxZ - wall.minZ).toBeGreaterThan(0);
        }
    });

    it('el punto de aparición está dentro del volumen y fuera de los muebles', () => {
        const { bounds, spawn, player } = APARTMENT;
        const t = bounds.wallThickness;
        const r = player.radius;
        expect(spawn.x).toBeGreaterThanOrEqual(bounds.minX + t + r);
        expect(spawn.x).toBeLessThanOrEqual(bounds.maxX - t - r);
        expect(spawn.z).toBeGreaterThanOrEqual(bounds.minZ + t + r);
        expect(spawn.z).toBeLessThanOrEqual(bounds.maxZ - t - r);
        for (const f of getFurnitureColliders()) {
            const inside =
                spawn.x > f.minX - r &&
                spawn.x < f.maxX + r &&
                spawn.z > f.minZ - r &&
                spawn.z < f.maxZ + r;
            expect(inside, `spawn colisiona con ${f.id}`).toBe(false);
        }
    });

    it('los colisionadores de muebles no se solapan entre sí', () => {
        const furniture = getFurnitureColliders();
        const tolerance = 0.02;
        for (let i = 0; i < furniture.length; i++) {
            for (let j = i + 1; j < furniture.length; j++) {
                const a = furniture[i];
                const b = furniture[j];
                const gapX = Math.max(a.minX, b.minX) - Math.min(a.maxX, b.maxX);
                const gapZ = Math.max(a.minZ, b.minZ) - Math.min(a.maxZ, b.maxZ);
                const overlap = gapX < -tolerance && gapZ < -tolerance;
                expect(overlap, `${a.id} se solapa con ${b.id}`).toBe(false);
            }
        }
    });

    it('todos los colisionadores caben dentro del volumen del apartamento', () => {
        const { bounds } = APARTMENT;
        for (const box of getAllColliders()) {
            expect(box.minX).toBeGreaterThanOrEqual(bounds.minX - 0.05);
            expect(box.maxX).toBeLessThanOrEqual(bounds.maxX + 0.05);
            expect(box.minZ).toBeGreaterThanOrEqual(bounds.minZ - 0.05);
            expect(box.maxZ).toBeLessThanOrEqual(bounds.maxZ + 0.05);
        }
    });

    it('hay pasillos transitables: el sofá no toca la mesa ni la mesa baja', () => {
        const couch = APARTMENT.furniture.couch.box;
        const coffee = APARTMENT.furniture.coffeeTable.box;
        const sofaTable = APARTMENT.furniture.sofaTable.box;
        expect(overlaps(couch, coffee)).toBe(false);
        expect(overlaps(couch, sofaTable)).toBe(false);
        expect(
            overlaps(APARTMENT.furniture.island.box, APARTMENT.furniture.kitchenCounter.box)
        ).toBe(false);
    });
});

describe('WalkController (movimiento en primera persona)', () => {
    it('avanza hacia delante con W (yaw 0 = +X)', () => {
        const c = new WalkController({ yaw: 0, keyboard: fakeKeyboard(new Set(['KeyW'])) });
        step(c, 1);
        expect(c.position.x).toBeGreaterThan(1.5);
        expect(c.position.x).toBeLessThanOrEqual(2.61);
        expect(Math.abs(c.position.z)).toBeLessThan(1e-6);
    });

    it('se desplaza lateralmente con D (derecha = +Z, mirando a +X)', () => {
        const c = new WalkController({ yaw: 0, keyboard: fakeKeyboard(new Set(['KeyD'])) });
        step(c, 1);
        expect(c.position.z).toBeGreaterThan(1.5);
        expect(Math.abs(c.position.x)).toBeLessThan(1e-6);
    });

    it('se desplaza a la izquierda con A', () => {
        const c = new WalkController({ yaw: 0, keyboard: fakeKeyboard(new Set(['KeyA'])) });
        step(c, 1);
        expect(c.position.z).toBeLessThan(-1.5);
        expect(Math.abs(c.position.x)).toBeLessThan(1e-6);
    });

    it('esprinta más rápido con Shift', () => {
        const slow = new WalkController({ yaw: 0, keyboard: fakeKeyboard(new Set(['KeyW'])) });
        const fast = new WalkController({
            yaw: 0,
            keyboard: fakeKeyboard(new Set(['KeyW', 'ShiftLeft']))
        });
        step(slow, 1);
        step(fast, 1);
        expect(fast.position.x).toBeGreaterThan(slow.position.x * 1.4);
    });

    it('la diagonal W+D queda normalizada (sin impulso extra)', () => {
        const c = new WalkController({ yaw: 0, keyboard: fakeKeyboard(new Set(['KeyW', 'KeyD'])) });
        step(c, 1);
        const dist = Math.hypot(c.position.x, c.position.z);
        expect(dist).toBeGreaterThan(1.5);
        expect(dist).toBeLessThanOrEqual(2.61);
    });

    it('no atraviesa un muro frontal', () => {
        const wall = { minX: 2, maxX: 3, minZ: -10, maxZ: 10 };
        const c = new WalkController({
            x: 0,
            z: 0,
            yaw: 0,
            colliders: [wall],
            keyboard: fakeKeyboard(new Set(['KeyW']))
        });
        step(c, 10);
        expect(c.position.x).toBeLessThanOrEqual(wall.minX - c.radius + 1e-6);
        expect(c.position.x).toBeGreaterThanOrEqual(wall.minX - c.radius - 0.02);
    });

    it('se detiene contra un muro al retroceder', () => {
        const wall = { minX: -1, maxX: 0, minZ: -10, maxZ: 10 };
        const c = new WalkController({
            x: 0,
            z: 0,
            yaw: 0,
            colliders: [wall],
            keyboard: fakeKeyboard(new Set(['KeyS']))
        });
        step(c, 10);
        expect(c.position.x).toBeGreaterThanOrEqual(wall.maxX + c.radius - 1e-6);
    });

    it('se desliza en la esquina de un obstáculo sin entrar en él', () => {
        const wall = { minX: -1, maxX: 0, minZ: -0.6, maxZ: 0.6 };
        const c = new WalkController({
            x: -1.5,
            z: 0,
            yaw: 0,
            colliders: [wall],
            keyboard: fakeKeyboard(new Set(['KeyW']))
        });
        step(c, 10);
        const inside =
            c.position.x + c.radius > wall.minX &&
            c.position.x - c.radius < wall.maxX &&
            c.position.z > wall.minZ &&
            c.position.z < wall.maxZ;
        expect(inside).toBe(false);
    });

    it('limita la inclinación (pitch) de la mirada', () => {
        const c = new WalkController({});
        c.setPointerLook(0, -1e6); // ratón arriba → mirar arriba
        expect(c.pitch).toBe(c.maxPitch);
        c.setPointerLook(0, 1e6); // ratón abajo → mirar abajo
        expect(c.pitch).toBe(c.minPitch);
    });

    it('sin entrada de teclado permanece quieto y sin NaN', () => {
        const c = new WalkController({ yaw: 0 });
        step(c, 1);
        expect(c.position.x).toBe(0);
        expect(c.position.z).toBe(0);
        expect(Number.isFinite(c.position.x)).toBe(true);
    });

    it('el ratón gira la mirada (yaw) proporcionalmente', () => {
        const c = new WalkController({});
        c.setPointerLook(500, 0);
        expect(c.yaw).toBeCloseTo(500 * 0.0022, 6);
    });
});

describe('APARTMENT.viewpoints & WalkController.teleportTo', () => {
    it('cada viewpoint (spawn, living, study, kitchen, calibration) está dentro de bounds y mantiene >= player.radius de holgura con todos los colisionadores', () => {
        const { bounds, player, viewpoints } = APARTMENT;
        const r = player.radius; // 0.32m
        const colliders = getAllColliders();

        expect(Object.keys(viewpoints)).toEqual(
            expect.arrayContaining(['spawn', 'living', 'study', 'kitchen', 'calibration'])
        );
        expect(viewpoints.calibration).toEqual({
            x: 0.15,
            z: 0.15,
            yaw: -0.35,
            pitch: -0.86
        });

        // Verify calibration viewpoint has unobstructed front view of grayCard (rotX = -0.25 -> normal (0, sin(0.25), cos(0.25)))
        const grayCardPos = { x: 1.05, y: 0.485, z: -0.14 };
        const calCam = {
            x: viewpoints.calibration.x,
            y: player.eyeHeight,
            z: viewpoints.calibration.z
        };
        const toCam = {
            x: calCam.x - grayCardPos.x,
            y: calCam.y - grayCardPos.y,
            z: calCam.z - grayCardPos.z
        };
        const len = Math.hypot(toCam.x, toCam.y, toCam.z);
        const grayCardNormal = { x: 0, y: Math.sin(0.25), z: Math.cos(0.25) };
        const dot =
            (toCam.x / len) * grayCardNormal.x +
            (toCam.y / len) * grayCardNormal.y +
            (toCam.z / len) * grayCardNormal.z;
        expect(dot).toBeGreaterThan(0.35);

        for (const [name, vp] of Object.entries(viewpoints)) {
            expect(Number.isFinite(vp.x), `${name}.x finito`).toBe(true);
            expect(Number.isFinite(vp.z), `${name}.z finito`).toBe(true);
            expect(Number.isFinite(vp.yaw), `${name}.yaw finito`).toBe(true);
            expect(Number.isFinite(vp.pitch), `${name}.pitch finito`).toBe(true);

            // Estrictamente dentro de bounds considerando el grosor del muro y el radio del jugador
            expect(vp.x, `${name}.x > minX + wall + r`).toBeGreaterThanOrEqual(
                bounds.minX + bounds.wallThickness + r
            );
            expect(vp.x, `${name}.x < maxX - wall - r`).toBeLessThanOrEqual(
                bounds.maxX - bounds.wallThickness - r
            );
            expect(vp.z, `${name}.z > minZ + wall + r`).toBeGreaterThanOrEqual(
                bounds.minZ + bounds.wallThickness + r
            );
            expect(vp.z, `${name}.z < maxZ - wall - r`).toBeLessThanOrEqual(
                bounds.maxZ - bounds.wallThickness - r
            );

            // Distancia euclidiana >= player.radius respecto a cada muro y mueble
            for (const box of colliders) {
                const clampedX = Math.max(box.minX, Math.min(vp.x, box.maxX));
                const clampedZ = Math.max(box.minZ, Math.min(vp.z, box.maxZ));
                const dist = Math.hypot(vp.x - clampedX, vp.z - clampedZ);
                expect(
                    dist,
                    `viewpoint "${name}" demasiado cerca de ${box.id ?? 'muro'} (${dist.toFixed(3)}m < ${r}m)`
                ).toBeGreaterThanOrEqual(r);
            }
        }
    });

    it('teleportTo actualiza pose, limita pitch, pone velocity y virtualInput a cero y deja isIdle === true', () => {
        const c = new WalkController({
            x: 0,
            z: 0,
            yaw: 0,
            pitch: 0,
            colliders: getAllColliders()
        });

        // Simula movimiento activo previo
        c.setVirtualInput(1, 0.5, true);
        step(c, 0.5);
        expect(c.isIdle).toBe(false);
        expect(Math.hypot(c.velocity.x, c.velocity.z)).toBeGreaterThan(0.1);

        const target = APARTMENT.viewpoints.kitchen;
        const ok = c.teleportTo({
            x: target.x,
            z: target.z,
            yaw: target.yaw,
            pitch: 99 // debe limitarse a maxPitch
        });

        expect(ok).toBe(true);
        expect(c.position.x).toBe(target.x);
        expect(c.position.z).toBe(target.z);
        expect(c.yaw).toBe(target.yaw);
        expect(c.pitch).toBe(c.maxPitch);
        expect(c.velocity).toEqual({ x: 0, z: 0 });
        expect(c.virtualInput).toEqual({ fx: 0, fz: 0, sprint: false });
        expect(c.hasActiveInput()).toBe(false);
        expect(c.isIdle).toBe(true);

        // Pitch negativo extremo se limita a minPitch
        expect(c.teleportTo({ x: -1.1, z: 1.6, yaw: -0.45, pitch: -99 })).toBe(true);
        expect(c.pitch).toBe(c.minPitch);
    });

    it('teleportTo rechaza entradas no finitas sin corromper la pose previa', () => {
        const c = new WalkController({ x: -1.1, z: 1.6, yaw: -0.45, pitch: -0.08 });

        expect(c.teleportTo({ x: Number.NaN, z: 0, yaw: 0, pitch: 0 })).toBe(false);
        expect(c.teleportTo({ x: 0, z: Number.POSITIVE_INFINITY, yaw: 0, pitch: 0 })).toBe(false);
        expect(c.teleportTo({ x: 0, z: 0, yaw: undefined, pitch: 0 })).toBe(false);
        expect(c.teleportTo({ x: 0, z: 0, yaw: 0, pitch: Number.NaN })).toBe(false);
        expect(c.teleportTo({})).toBe(false);
        expect(c.teleportTo()).toBe(false);
        expect(c.teleportTo(null)).toBe(false);
        expect(c.teleportTo('bad')).toBe(false);
        expect(c.teleportTo(42)).toBe(false);
        expect(c.teleportTo([1, 2, 3])).toBe(false);

        expect(c.position).toEqual({ x: -1.1, z: 1.6 });
        expect(c.yaw).toBe(-0.45);
        expect(c.pitch).toBe(-0.08);
        expect(c.isIdle).toBe(true);
    });

    it('teleportTo acepta tanto pose plana como anidada { position: { x, z }, yaw, pitch }, limita bounds, resuelve colisiones y elimina -0', () => {
        const { bounds, player } = APARTMENT;
        const inset = bounds.wallThickness + player.radius;
        const colliders = getAllColliders();
        const c = new WalkController({
            x: APARTMENT.spawn.x,
            z: APARTMENT.spawn.z,
            yaw: 0,
            radius: player.radius,
            colliders
        });

        // 1. Nested { position: { x, y, z }, yaw, pitch } shape (from importUnityPresetToApartment)
        expect(
            c.teleportTo({
                position: { x: -1.1, y: 1.62, z: 1.6 },
                yaw: -0.45,
                pitch: -0.08
            })
        ).toBe(true);
        expect(c.position).toEqual({ x: -1.1, z: 1.6 });
        expect(c.yaw).toBe(-0.45);
        expect(c.pitch).toBe(-0.08);

        // 2. Clamps out-of-bounds positions strictly inside interior bounds and avoids corner furniture (plant)
        for (const pose of [
            { x: 999, z: 999, yaw: 0, pitch: 10 },
            { position: { x: -1e308, z: -1e308 }, yaw: 0, pitch: -10 },
            { x: 2.7, z: -0.25, yaw: 0, pitch: 0 }, // inside couch
            { x: 1.05, z: 0.3, yaw: 0, pitch: 0 }, // inside coffeeTable
            { x: 1.7, z: 0.3, yaw: 0, pitch: 0 } // tight gap between coffeeTable and couch
        ]) {
            expect(c.teleportTo(pose)).toBe(true);
            expect(c.position.x).toBeGreaterThanOrEqual(bounds.minX + inset - 1e-6);
            expect(c.position.x).toBeLessThanOrEqual(bounds.maxX - inset + 1e-6);
            expect(c.position.z).toBeGreaterThanOrEqual(bounds.minZ + inset - 1e-6);
            expect(c.position.z).toBeLessThanOrEqual(bounds.maxZ - inset + 1e-6);
            expect(c.pitch).toBeGreaterThanOrEqual(-1.45);
            expect(c.pitch).toBeLessThanOrEqual(1.45);

            for (const box of colliders) {
                const cx = Math.max(box.minX, Math.min(c.position.x, box.maxX));
                const cz = Math.max(box.minZ, Math.min(c.position.z, box.maxZ));
                const dist = Math.hypot(c.position.x - cx, c.position.z - cz);
                expect(
                    dist,
                    `teleported pose collided with ${box.id ?? 'wall'} (${dist.toFixed(4)}m < ${player.radius}m)`
                ).toBeGreaterThanOrEqual(player.radius - 1e-4);
            }
        }

        // 3. Eliminates -0 on x, z, yaw, pitch
        expect(c.teleportTo({ position: { x: -0, z: -0 }, yaw: -0, pitch: -0 })).toBe(true);
        expect(Object.is(c.position.x, -0)).toBe(false);
        expect(Object.is(c.position.z, -0)).toBe(false);
        expect(Object.is(c.yaw, -0)).toBe(false);
        expect(Object.is(c.pitch, -0)).toBe(false);
    });
});

describe('config.js exact wall/opening interval partition, 17 furniture colliders & switch placement', () => {
    it('partitions all 4 perimeter walls gaplessly and without overlap when merging solid segments, windows, and doors', () => {
        const { bounds, walls, windows, doors } = APARTMENT;
        const axisSpan = {
            north: [bounds.minX, bounds.maxX],
            south: [bounds.minX, bounds.maxX],
            west: [bounds.minZ, bounds.maxZ],
            east: [bounds.minZ, bounds.maxZ]
        };

        for (const dir of ['north', 'south', 'west', 'east']) {
            const segments = walls[dir].map(([from, to]) => ({ from, to, kind: 'wall' }));
            if (dir === 'north') {
                for (const win of Object.values(windows)) {
                    segments.push({ from: win.from, to: win.to, kind: 'window' });
                }
            }
            for (const door of Object.values(doors)) {
                if (door.wall === dir) {
                    segments.push({ from: door.from, to: door.to, kind: 'door' });
                }
            }

            segments.sort((a, b) => a.from - b.from);
            const [expectedStart, expectedEnd] = axisSpan[dir];

            expect(segments.length, `${dir} wall must have segments`).toBeGreaterThan(0);
            expect(segments[0].from, `${dir} starts at ${expectedStart}`).toBeCloseTo(
                expectedStart,
                6
            );
            expect(segments.at(-1).to, `${dir} ends at ${expectedEnd}`).toBeCloseTo(expectedEnd, 6);

            for (let i = 0; i < segments.length; i++) {
                expect(segments[i].to).toBeGreaterThan(segments[i].from);
                if (i > 0) {
                    expect(
                        segments[i].from,
                        `${dir} gap/overlap between segment ${i - 1} and ${i}`
                    ).toBeCloseTo(segments[i - 1].to, 6);
                }
            }
        }
    });

    it('returns exactly 17 furniture colliders excluding rug and places all 3 wall switches flush to walls outside furniture', () => {
        const furnitureColliders = getFurnitureColliders();
        expect(furnitureColliders).toHaveLength(17);
        expect(furnitureColliders.some((c) => c.id === 'rug')).toBe(false);
        expect(APARTMENT.furniture.rug.collider).toBe(false);

        const { bounds, switches } = APARTMENT;
        const t = bounds.wallThickness;
        expect(Object.keys(switches)).toEqual(['living', 'study', 'kitchen']);

        for (const [zoneId, sw] of Object.entries(switches)) {
            expect(sw.x).toBeGreaterThanOrEqual(bounds.minX + t);
            expect(sw.x).toBeLessThanOrEqual(bounds.maxX - t);
            expect(sw.z).toBeGreaterThanOrEqual(bounds.minZ + t);
            expect(sw.z).toBeLessThanOrEqual(bounds.maxZ - t);
            expect(sw.y).toBeGreaterThanOrEqual(0.9);
            expect(sw.y).toBeLessThanOrEqual(1.5);

            // Flush to declared wall (within 0.05m of inner wall face)
            if (sw.wall === 'west') expect(sw.x).toBeCloseTo(bounds.minX + t + 0.02, 2);
            if (sw.wall === 'east') expect(sw.x).toBeCloseTo(bounds.maxX - t - 0.02, 2);
            if (sw.wall === 'north') expect(sw.z).toBeCloseTo(bounds.minZ + t + 0.02, 2);
            if (sw.wall === 'south') expect(sw.z).toBeCloseTo(bounds.maxZ - t - 0.02, 2);

            for (const [fId, f] of Object.entries(APARTMENT.furniture)) {
                if (f.collider === false) continue;
                const b = f.box;
                const overlapsXZ = sw.x > b.minX && sw.x < b.maxX && sw.z > b.minZ && sw.z < b.maxZ;
                const reachesSwitchHeight = (f.height ?? 0) >= sw.y - 0.08;
                expect(
                    overlapsXZ && reachesSwitchHeight,
                    `switch ${zoneId} blocked by ${fId} (height=${f.height})`
                ).toBe(false);
            }
        }
    });
});

describe('WalkController Z-axis collision, diagonal wall sliding, multi-collider nearest-hit, input clamping & createKeyboardTracker', () => {
    const originalDocument = globalThis.document;

    afterEach(() => {
        globalThis.document = originalDocument;
    });

    it('stops cleanly against north (-Z) and south (+Z) walls', () => {
        const northWall = { minX: -10, maxX: 10, minZ: -3, maxZ: -2 };
        const northWalk = new WalkController({
            x: 0,
            z: 0,
            yaw: 0,
            colliders: [northWall],
            keyboard: fakeKeyboard(new Set(['KeyA'])) // left at yaw=0 is -Z
        });
        step(northWalk, 5);
        expect(northWalk.position.z).toBeGreaterThanOrEqual(
            northWall.maxZ + northWalk.radius - 1e-6
        );
        expect(northWalk.position.z).toBeLessThanOrEqual(northWall.maxZ + northWalk.radius + 0.02);

        const southWall = { minX: -10, maxX: 10, minZ: 2, maxZ: 3 };
        const southWalk = new WalkController({
            x: 0,
            z: 0,
            yaw: 0,
            colliders: [southWall],
            keyboard: fakeKeyboard(new Set(['KeyD'])) // right at yaw=0 is +Z
        });
        step(southWalk, 5);
        expect(southWalk.position.z).toBeLessThanOrEqual(southWall.minZ - southWalk.radius + 1e-6);
        expect(southWalk.position.z).toBeGreaterThanOrEqual(
            southWall.minZ - southWalk.radius - 0.02
        );
    });

    it('slides cleanly along the orthogonal axis when walking diagonally (W+D) into an east or south wall', () => {
        // Blocked in +X by eastWall, slides freely along +Z
        const eastWall = { minX: 1, maxX: 2, minZ: -20, maxZ: 20 };
        const slideZ = new WalkController({
            x: 0,
            z: 0,
            yaw: 0,
            colliders: [eastWall],
            keyboard: fakeKeyboard(new Set(['KeyW', 'KeyD']))
        });
        step(slideZ, 2);
        expect(slideZ.position.x).toBeCloseTo(eastWall.minX - slideZ.radius, 4);
        expect(slideZ.position.z).toBeGreaterThan(2.5);

        // Blocked in +Z by southWall, slides freely along +X
        const southWall = { minX: -20, maxX: 20, minZ: 1, maxZ: 2 };
        const slideX = new WalkController({
            x: 0,
            z: 0,
            yaw: 0,
            colliders: [southWall],
            keyboard: fakeKeyboard(new Set(['KeyW', 'KeyD']))
        });
        step(slideX, 2);
        expect(slideX.position.z).toBeCloseTo(southWall.minZ - slideX.radius, 4);
        expect(slideX.position.x).toBeGreaterThan(2.5);
    });

    it('treats non-positive/NaN dt as no-op and sanitizes non-finite setPointerLook deltas', () => {
        const c = new WalkController({
            x: 1,
            z: -1,
            yaw: 0.5,
            pitch: 0.2,
            keyboard: fakeKeyboard(new Set(['KeyW']))
        });
        c.update(0);
        c.update(-0.5);
        c.update(Number.NaN);
        expect(c.position).toEqual({ x: 1, z: -1 });
        expect(c.velocity).toEqual({ x: 0, z: 0 });

        c.setPointerLook(Number.NaN, Number.POSITIVE_INFINITY);
        c.setPointerLook(Number.NEGATIVE_INFINITY, Number.NaN);
        expect(Number.isFinite(c.yaw)).toBe(true);
        expect(Number.isFinite(c.pitch)).toBe(true);
        expect(c.yaw).toBe(0.5);
        expect(c.pitch).toBe(0.2);
    });

    it('clamps to the nearest collider when multiple colliders [nearBox, farBox] overlap a step (no tunneling)', () => {
        const nearBoxPos = { minX: 1.0, maxX: 2.0, minZ: -5, maxZ: 5 };
        const farBoxPos = { minX: 1.5, maxX: 2.5, minZ: -5, maxZ: 5 };

        // Positive X step with [nearBox, farBox] and reversed [farBox, nearBox]
        for (const ordered of [
            [nearBoxPos, farBoxPos],
            [farBoxPos, nearBoxPos]
        ]) {
            const c = new WalkController({ x: 0.5, z: 0, radius: 0.32, colliders: ordered });
            c._moveAxis('x', 0.8); // next = 1.3 -> overlaps both nearBoxPos [1,2] and farBoxPos [1.5,2.5]
            expect(c.position.x).toBeCloseTo(nearBoxPos.minX - 0.32, 6);
        }

        // Negative X step with [nearBox, farBox] and reversed [farBox, nearBox]
        const nearBoxNeg = { minX: -2.0, maxX: -1.0, minZ: -5, maxZ: 5 };
        const farBoxNeg = { minX: -2.5, maxX: -1.5, minZ: -5, maxZ: 5 };
        for (const ordered of [
            [nearBoxNeg, farBoxNeg],
            [farBoxNeg, nearBoxNeg]
        ]) {
            const c = new WalkController({ x: -0.5, z: 0, radius: 0.32, colliders: ordered });
            c._moveAxis('x', -0.8); // next = -1.3 -> overlaps both nearBoxNeg and farBoxNeg
            expect(c.position.x).toBeCloseTo(nearBoxNeg.maxX + 0.32, 6);
        }

        // Positive Z step with [nearBox, farBox]
        const nearBoxZ = { minX: -5, maxX: 5, minZ: 1.0, maxZ: 2.0 };
        const farBoxZ = { minX: -5, maxX: 5, minZ: 1.5, maxZ: 2.5 };
        const cz = new WalkController({
            x: 0,
            z: 0.5,
            radius: 0.32,
            colliders: [nearBoxZ, farBoxZ]
        });
        cz._moveAxis('z', 0.8);
        expect(cz.position.z).toBeCloseTo(nearBoxZ.minZ - 0.32, 6);
    });

    it('clamps duplicate/combined keyboard + virtual inputs, cancels opposing keys, and supports arrow + ShiftRight aliases', () => {
        // KeyW + ArrowUp clamps fx to 1 (identical displacement to KeyW alone)
        const single = new WalkController({ yaw: 0, keyboard: fakeKeyboard(new Set(['KeyW'])) });
        const doubled = new WalkController({
            yaw: 0,
            keyboard: fakeKeyboard(new Set(['KeyW', 'ArrowUp']))
        });
        step(single, 1);
        step(doubled, 1);
        expect(doubled.position.x).toBeCloseTo(single.position.x, 6);

        // Opposing KeyW + KeyS cancels to 0
        const cancelled = new WalkController({
            yaw: 0,
            keyboard: fakeKeyboard(new Set(['KeyW', 'KeyS']))
        });
        step(cancelled, 1);
        expect(cancelled.position).toEqual({ x: 0, z: 0 });

        // ArrowDown, ArrowLeft, ArrowRight, ShiftRight aliases
        const arrowBack = new WalkController({
            yaw: 0,
            keyboard: fakeKeyboard(new Set(['ArrowDown', 'ShiftRight']))
        });
        step(arrowBack, 1);
        expect(arrowBack.position.x).toBeLessThan(-3.0);

        const arrowLeft = new WalkController({
            yaw: 0,
            keyboard: fakeKeyboard(new Set(['ArrowLeft']))
        });
        const arrowRight = new WalkController({
            yaw: 0,
            keyboard: fakeKeyboard(new Set(['ArrowRight']))
        });
        step(arrowLeft, 1);
        step(arrowRight, 1);
        expect(arrowLeft.position.z).toBeLessThan(-1.5);
        expect(arrowRight.position.z).toBeGreaterThan(1.5);

        // Simultaneous keyboard + virtual input clamps to [-1, 1] and ORs sprint
        const combined = new WalkController({
            yaw: 0,
            keyboard: fakeKeyboard(new Set(['KeyW']))
        });
        combined.setVirtualInput(1, 0, true);
        const sprintOnly = new WalkController({
            yaw: 0,
            keyboard: fakeKeyboard(new Set(['KeyW', 'ShiftRight']))
        });
        step(combined, 1);
        step(sprintOnly, 1);
        expect(combined.position.x).toBeCloseTo(sprintOnly.position.x, 6);
    });

    it('createKeyboardTracker handles null target, Arrow/Space preventDefault, onActivity lifecycle, contenteditable attribute, and dispose()', () => {
        // 1. Null target returns safe no-op
        const noop = createKeyboardTracker(null);
        expect(noop.pressed('KeyW')).toBe(false);
        expect(() => noop.dispose()).not.toThrow();

        // 2. Full listener lifecycle with options.onActivity
        const listeners = new Map();
        const target = {
            addEventListener: vi.fn((type, fn) => {
                if (!listeners.has(type)) listeners.set(type, new Set());
                listeners.get(type).add(fn);
            }),
            removeEventListener: vi.fn((type, fn) => {
                listeners.get(type)?.delete(fn);
            }),
            dispatch(type, evt = {}) {
                for (const fn of [...(listeners.get(type) || [])]) fn(evt);
            }
        };

        globalThis.document = { querySelector: () => null };
        const onActivity = vi.fn();
        const tracker = createKeyboardTracker(target, { onActivity });

        // Arrow & Space call preventDefault; KeyW does not
        const preventW = vi.fn();
        target.dispatch('keydown', {
            code: 'KeyW',
            target: { tagName: 'CANVAS' },
            preventDefault: preventW
        });
        expect(preventW).not.toHaveBeenCalled();
        expect(tracker.pressed('KeyW')).toBe(true);
        expect(onActivity).toHaveBeenLastCalledWith('KeyW', true);

        const preventArrow = vi.fn();
        target.dispatch('keydown', {
            code: 'ArrowUp',
            target: { tagName: 'CANVAS' },
            preventDefault: preventArrow
        });
        expect(preventArrow).toHaveBeenCalledTimes(1);

        const preventSpace = vi.fn();
        target.dispatch('keydown', {
            code: 'Space',
            target: { tagName: 'CANVAS' },
            preventDefault: preventSpace
        });
        expect(preventSpace).toHaveBeenCalledTimes(1);

        // contenteditable attribute on element blocks keydown & onActivity
        onActivity.mockClear();
        target.dispatch('keydown', {
            code: 'KeyE',
            target: {
                tagName: 'DIV',
                isContentEditable: false,
                getAttribute: (name) => (name === 'contenteditable' ? 'true' : null)
            }
        });
        expect(tracker.pressed('KeyE')).toBe(false);
        expect(onActivity).not.toHaveBeenCalled();

        // keyup fires onActivity only when key was previously held (had === true)
        target.dispatch('keyup', { code: 'KeyZ' });
        expect(onActivity).not.toHaveBeenCalled();
        target.dispatch('keyup', { code: 'KeyW' });
        expect(tracker.pressed('KeyW')).toBe(false);
        expect(onActivity).toHaveBeenCalledTimes(1);
        expect(onActivity).toHaveBeenCalledWith('KeyW', false);

        // dispose() removes all 3 listeners and clears held keys
        expect(tracker.pressed('ArrowUp')).toBe(true);
        tracker.dispose();
        expect(tracker.pressed('ArrowUp')).toBe(false);
        expect(listeners.get('keydown').size).toBe(0);
        expect(listeners.get('keyup').size).toBe(0);
        expect(listeners.get('blur').size).toBe(0);
    });

    it('createKeyboardTracker ignores modifier combos, tracks/notifies only movement keys, and preserves Space/Arrow on interactive HUD elements', () => {
        const listeners = new Map();
        const target = {
            addEventListener: vi.fn((type, fn) => {
                if (!listeners.has(type)) listeners.set(type, new Set());
                listeners.get(type).add(fn);
            }),
            removeEventListener: vi.fn((type, fn) => {
                listeners.get(type)?.delete(fn);
            }),
            dispatch(type, evt = {}) {
                for (const fn of [...(listeners.get(type) || [])]) fn(evt);
            }
        };

        globalThis.document = { querySelector: () => null };
        const onActivity = vi.fn();
        const tracker = createKeyboardTracker(target, { onActivity });

        // 1. Modifier combos (ctrlKey, metaKey, altKey) are ignored completely
        for (const modEvt of [
            { code: 'KeyA', ctrlKey: true },
            { code: 'KeyS', metaKey: true },
            { code: 'ArrowLeft', altKey: true }
        ]) {
            const prevent = vi.fn();
            target.dispatch('keydown', {
                ...modEvt,
                target: { tagName: 'CANVAS' },
                preventDefault: prevent
            });
            expect(tracker.pressed(modEvt.code)).toBe(false);
            expect(prevent).not.toHaveBeenCalled();
        }
        expect(onActivity).not.toHaveBeenCalled();

        // 2. Non-movement keys (Tab, Escape, KeyM, Digit1, Space) do NOT track or wake onActivity
        for (const code of ['Tab', 'Escape', 'KeyM', 'Digit1', 'Space']) {
            const prevent = vi.fn();
            target.dispatch('keydown', {
                code,
                target: { tagName: 'CANVAS' },
                preventDefault: prevent
            });
            expect(tracker.pressed(code)).toBe(false);
            if (code === 'Space') {
                expect(prevent).toHaveBeenCalledTimes(1);
            } else {
                expect(prevent).not.toHaveBeenCalled();
            }
        }
        expect(onActivity).not.toHaveBeenCalled();

        // 3. Space and Arrow* on interactive HUD targets (button, a, summary, [role="button"], child of button) do NOT call preventDefault
        const interactiveTargets = [
            { tagName: 'BUTTON' },
            { tagName: 'A' },
            { tagName: 'SUMMARY' },
            { tagName: 'DIV', getAttribute: (k) => (k === 'role' ? 'button' : null) },
            { tagName: 'SPAN', closest: (sel) => (sel.includes('button') ? {} : null) }
        ];
        for (const el of interactiveTargets) {
            const preventSpace = vi.fn();
            target.dispatch('keydown', {
                code: 'Space',
                target: el,
                preventDefault: preventSpace
            });
            expect(preventSpace).not.toHaveBeenCalled();

            const preventArrow = vi.fn();
            target.dispatch('keydown', {
                code: 'ArrowDown',
                target: el,
                preventDefault: preventArrow
            });
            expect(preventArrow).not.toHaveBeenCalled();
        }

        // 4. Movement keys (WASD, Arrow*, Shift*) track and fire onActivity
        onActivity.mockClear();
        target.dispatch('keydown', { code: 'ShiftLeft', target: { tagName: 'CANVAS' } });
        expect(tracker.pressed('ShiftLeft')).toBe(true);
        expect(onActivity).toHaveBeenCalledWith('ShiftLeft', true);

        tracker.dispose();
    });

    it('prevents diagonal and near-edge corner clipping with true 2D circle-vs-AABB pushout', () => {
        const box = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };
        const radius = 0.32;

        // 1. Diagonal march straight into the (-,-) corner of the box
        const diag = new WalkController({
            x: -0.6,
            z: -0.6,
            yaw: Math.PI / 4, // facing (+0.707, +0.707)
            radius,
            colliders: [box],
            keyboard: fakeKeyboard(new Set(['KeyW', 'ShiftLeft']))
        });
        for (let i = 0; i < 180; i++) {
            diag.update(1 / 60);
            const cx = Math.max(box.minX, Math.min(diag.position.x, box.maxX));
            const cz = Math.max(box.minZ, Math.min(diag.position.z, box.maxZ));
            const dist = Math.hypot(diag.position.x - cx, diag.position.z - cz);
            expect(dist).toBeGreaterThanOrEqual(radius - 1e-4);
        }

        // 2. Grazing the (+Z) edge slightly inside corner reach while moving +X and -Z
        const graze = new WalkController({
            x: -0.35,
            z: 1.05,
            yaw: 0,
            radius,
            colliders: [box],
            keyboard: fakeKeyboard(new Set(['KeyW', 'KeyA'])) // +X and -Z
        });
        for (let i = 0; i < 120; i++) {
            graze.update(1 / 60);
            const cx = Math.max(box.minX, Math.min(graze.position.x, box.maxX));
            const cz = Math.max(box.minZ, Math.min(graze.position.z, box.maxZ));
            const dist = Math.hypot(graze.position.x - cx, graze.position.z - cz);
            expect(dist).toBeGreaterThanOrEqual(radius - 1e-4);
        }
    });

    it('encloses rotated/overhanging visuals inside expanded colliders (whiteboard, armchair, deskChair, plant)', () => {
        const scene = new THREE.Scene();
        const apt = buildApartment(scene);
        scene.updateMatrixWorld(true);

        const worldBoxForNames = (names) => {
            const box = new THREE.Box3();
            const posAttr = new THREE.Vector3();
            const instMat = new THREE.Matrix4();
            const worldMat = new THREE.Matrix4();
            apt.group.traverse((obj) => {
                if (!obj.isMesh || !names.includes(obj.name)) return;
                if (obj.isInstancedMesh) {
                    const attr = obj.geometry.attributes.position;
                    for (let i = 0; i < obj.count; i++) {
                        obj.getMatrixAt(i, instMat);
                        worldMat.multiplyMatrices(obj.matrixWorld, instMat);
                        for (let k = 0; k < attr.count; k++) {
                            posAttr.fromBufferAttribute(attr, k).applyMatrix4(worldMat);
                            box.expandByPoint(posAttr);
                        }
                    }
                } else {
                    box.union(new THREE.Box3().setFromObject(obj, true));
                }
            });
            return box;
        };

        // Named unbatched rotated visuals stay enclosed by their expanded colliders
        const wbBox = worldBoxForNames(['whiteboard-frame', 'whiteboard-wheel']);
        const wbCol = APARTMENT.furniture.whiteboard.box;
        expect(wbBox.isEmpty()).toBe(false);
        expect(wbBox.min.x).toBeGreaterThanOrEqual(wbCol.minX - 0.03);
        expect(wbBox.max.x).toBeLessThanOrEqual(wbCol.maxX + 0.03);
        expect(wbBox.min.z).toBeGreaterThanOrEqual(wbCol.minZ - 0.03);
        expect(wbBox.max.z).toBeLessThanOrEqual(wbCol.maxZ + 0.03);

        const chairBox = worldBoxForNames(['office-chair-seat', 'office-chair-back']);
        const chairCol = APARTMENT.furniture.deskChair.box;
        expect(chairBox.isEmpty()).toBe(false);
        expect(chairBox.min.x).toBeGreaterThanOrEqual(chairCol.minX - 0.03);
        expect(chairBox.max.x).toBeLessThanOrEqual(chairCol.maxX + 0.03);
        expect(chairBox.min.z).toBeGreaterThanOrEqual(chairCol.minZ - 0.03);
        expect(chairBox.max.z).toBeLessThanOrEqual(chairCol.maxZ + 0.03);

        // Rotated armchair (0.95 x 0.90 rotated -0.35 rad) & plant canopy fit inside their expanded colliders
        const ac = APARTMENT.furniture.armchair.box;
        const acHalfW = (0.95 * Math.abs(Math.cos(-0.35)) + 0.9 * Math.abs(Math.sin(-0.35))) / 2;
        const acHalfD = (0.95 * Math.abs(Math.sin(-0.35)) + 0.9 * Math.abs(Math.cos(-0.35))) / 2;
        expect((ac.maxX - ac.minX) / 2).toBeGreaterThanOrEqual(acHalfW - 0.03);
        expect((ac.maxZ - ac.minZ) / 2).toBeGreaterThanOrEqual(acHalfD - 0.03);

        const pl = APARTMENT.furniture.plant.box;
        expect(pl.maxX - pl.minX).toBeGreaterThanOrEqual(0.95);
        expect(pl.maxZ - pl.minZ).toBeGreaterThanOrEqual(0.85);
        expect(pl.maxX).toBeLessThanOrEqual(APARTMENT.bounds.maxX - APARTMENT.bounds.wallThickness);
        expect(pl.maxZ).toBeLessThanOrEqual(APARTMENT.bounds.maxZ - APARTMENT.bounds.wallThickness);

        apt.dispose();
    });

    it('shouldBlockApartmentKeyboard allows WASD/shortcuts on checkbox/range/color inputs while keeping Arrow keys blocked on focused range sliders', () => {
        globalThis.document = { querySelector: () => null };

        // Non-text inputs allow WASD and shortcuts
        for (const type of ['checkbox', 'radio', 'range', 'color', 'button']) {
            const el = { tagName: 'INPUT', type };
            expect(shouldBlockApartmentKeyboard(el, { code: 'KeyW', key: 'w' })).toBe(false);
            expect(shouldBlockApartmentKeyboard(el, { code: 'Digit1', key: '1' })).toBe(false);
            expect(shouldBlockApartmentKeyboard(el, { code: 'KeyM', key: 'm' })).toBe(false);
            expect(shouldBlockApartmentKeyboard(el, { code: 'KeyE', key: 'e' })).toBe(false);
        }

        // Focused range input still blocks Arrow/Page/Home/End navigation keys
        const rangeEl = { tagName: 'INPUT', type: 'range' };
        for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']) {
            expect(shouldBlockApartmentKeyboard(rangeEl, { code })).toBe(true);
        }

        // Text inputs, textarea, select, contenteditable, and open dialog block all keys
        expect(
            shouldBlockApartmentKeyboard({ tagName: 'INPUT', type: 'text' }, { code: 'KeyW' })
        ).toBe(true);
        expect(shouldBlockApartmentKeyboard({ tagName: 'INPUT' }, { code: 'KeyW' })).toBe(true);
        expect(shouldBlockApartmentKeyboard({ tagName: 'TEXTAREA' }, { code: 'KeyW' })).toBe(true);
        expect(shouldBlockApartmentKeyboard({ tagName: 'SELECT' }, { code: 'KeyW' })).toBe(true);
        expect(
            shouldBlockApartmentKeyboard(
                { tagName: 'DIV', isContentEditable: true },
                { code: 'KeyW' }
            )
        ).toBe(true);

        globalThis.document = { querySelector: (sel) => (sel === 'dialog[open]' ? {} : null) };
        expect(
            shouldBlockApartmentKeyboard({ tagName: 'INPUT', type: 'checkbox' }, { code: 'KeyW' })
        ).toBe(true);
        globalThis.document = { querySelector: () => null };

        // createKeyboardTracker end-to-end with focused checkbox & range inputs
        const listeners = new Map();
        const winTarget = {
            addEventListener: (type, fn) => {
                if (!listeners.has(type)) listeners.set(type, new Set());
                listeners.get(type).add(fn);
            },
            removeEventListener: (type, fn) => listeners.get(type)?.delete(fn),
            dispatch: (type, evt) => {
                for (const fn of [...(listeners.get(type) || [])]) fn(evt);
            }
        };
        const tracker = createKeyboardTracker(winTarget);
        winTarget.dispatch('keydown', {
            code: 'KeyW',
            target: { tagName: 'INPUT', type: 'checkbox' }
        });
        expect(tracker.pressed('KeyW')).toBe(true);

        const preventArrow = vi.fn();
        winTarget.dispatch('keydown', {
            code: 'ArrowRight',
            target: { tagName: 'INPUT', type: 'range' },
            preventDefault: preventArrow
        });
        expect(tracker.pressed('ArrowRight')).toBe(false);
        expect(preventArrow).not.toHaveBeenCalled();

        tracker.dispose();
    });
});
