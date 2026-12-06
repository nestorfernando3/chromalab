import { describe, it, expect } from 'vitest';
import {
    APARTMENT,
    getWallColliders,
    getFurnitureColliders,
    getAllColliders
} from '../src/apartment/config.js';
import { WalkController } from '../src/apartment/walk.js';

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
    it('cada viewpoint (spawn, living, study, kitchen) está dentro de bounds y mantiene >= player.radius de holgura con todos los colisionadores', () => {
        const { bounds, player, viewpoints } = APARTMENT;
        const r = player.radius; // 0.32m
        const colliders = getAllColliders();

        expect(Object.keys(viewpoints)).toEqual(
            expect.arrayContaining(['spawn', 'living', 'study', 'kitchen'])
        );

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
});
