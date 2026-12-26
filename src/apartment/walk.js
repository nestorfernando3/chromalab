/**
 * Controlador de caminata en primera persona (WASD + mirada).
 *
 * La lógica de movimiento y colisión es 100% pura: recibe el teclado por
 * inyección (`keyboard.pressed(code)`) y trabaja solo en 2D (X/Z) contra
 * colisionadores AABB. El acoplamiento con el DOM (pointer lock, eventos)
 * vive en apartment-main.js, de modo que este módulo se prueba en Node.
 *
 * Convención de orientación: yaw = 0 mira hacia +X (este).
 *   forward = (cos yaw, sin yaw)   right = (-sin yaw, cos yaw)
 */
import { APARTMENT } from './config.js';
import { isEditableOrDialogTarget } from '../utils/dom.js';
import { clamp } from '../utils/math.js';
export { clamp } from '../utils/math.js';

const KEY_FORWARD = new Set(['KeyW', 'ArrowUp']);
const KEY_BACK = new Set(['KeyS', 'ArrowDown']);
const KEY_LEFT = new Set(['KeyA', 'ArrowLeft']);
const KEY_RIGHT = new Set(['KeyD', 'ArrowRight']);
const KEY_SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
const MOVEMENT_KEYS = new Set([
    ...KEY_FORWARD,
    ...KEY_BACK,
    ...KEY_LEFT,
    ...KEY_RIGHT,
    ...KEY_SPRINT
]);

const zero = (v) => (v === 0 ? 0 : v);
const PUSH_EPS = 1e-4;
const NON_TEXT_INPUT_TYPES = new Set([
    'checkbox',
    'radio',
    'range',
    'color',
    'button',
    'submit',
    'reset',
    'file'
]);
const RANGE_NAV_KEYS = new Set([
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'Home',
    'End',
    'PageUp',
    'PageDown'
]);

/**
 * Returns true if keyboard input should be suppressed (open modal <dialog>,
 * editable text fields, or Arrow/range-navigation keys on a focused range slider).
 * Allows WASD and shortcuts (1–5, M, E) to remain responsive after focusing
 * non-text controls (checkbox switches, color pickers, and range sliders).
 */
export function shouldBlockApartmentKeyboard(target, event = null) {
    if (typeof document !== 'undefined' && document.querySelector?.('dialog[open]')) {
        return true;
    }
    if (target && typeof target.closest === 'function' && target.closest('dialog[open]')) {
        return true;
    }
    const tag = target?.tagName ? String(target.tagName).toUpperCase() : '';
    if (tag === 'INPUT') {
        const rawType =
            typeof target.type === 'string' && target.type
                ? target.type
                : typeof target.getAttribute === 'function'
                  ? target.getAttribute('type') || ''
                  : '';
        const inputType = rawType.trim().toLowerCase();
        if (inputType && NON_TEXT_INPUT_TYPES.has(inputType)) {
            if (inputType === 'range' && event) {
                const key = event.key || '';
                const code = event.code || '';
                if (RANGE_NAV_KEYS.has(key) || RANGE_NAV_KEYS.has(code)) {
                    return true;
                }
            }
            return false;
        }
    }
    return isEditableOrDialogTarget(target, event);
}

function isInteractiveHudTarget(target) {
    if (!target) return false;
    const tag = target.tagName ? String(target.tagName).toUpperCase() : '';
    if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return true;
    if (typeof target.getAttribute === 'function') {
        const role = target.getAttribute('role');
        if (role && String(role).toLowerCase() === 'button') return true;
    }
    if (
        typeof target.closest === 'function' &&
        target.closest('button, a, summary, [role="button"]')
    ) {
        return true;
    }
    return false;
}

export const VIRTUAL_INPUT_DEADZONE = 0.12;

export class WalkController {
    constructor({
        x = 0,
        z = 0,
        yaw = 0,
        pitch = 0,
        radius = 0.32,
        eyeHeight = 1.62,
        walkSpeed = 2.6,
        sprintSpeed = 4.4,
        colliders = [],
        bounds = APARTMENT.bounds,
        keyboard = null,
        minPitch = -1.45,
        maxPitch = 1.45,
        lookSensitivity = 0.0022,
        smoothing = 12
    } = {}) {
        this.position = { x: zero(x), z: zero(z) };
        this.yaw = zero(yaw);
        this.pitch = zero(clamp(pitch, minPitch, maxPitch));
        this.radius = radius;
        this.eyeHeight = eyeHeight;
        this.walkSpeed = walkSpeed;
        this.sprintSpeed = sprintSpeed;
        this.colliders = colliders;
        this.bounds = bounds;
        this.keyboard = keyboard;
        this.minPitch = minPitch;
        this.maxPitch = maxPitch;
        this.lookSensitivity = lookSensitivity;
        this.smoothing = smoothing;
        // velocidad actual en X/Z para aceleración suave (m/s)
        this.velocity = { x: 0, z: 0 };
        // entrada analógica de joystick virtual (fx: adelante/atrás, fz: izq/der)
        this.virtualInput = { fx: 0, fz: 0, sprint: false };
        // scratch reutilizable para evitar GC por frame en update/isIdle
        this._inputScratch = { fx: 0, fz: 0, sprint: false };
    }

    /** Gira la mirada con el delta del ratón (píxeles). */
    setPointerLook(dx, dy) {
        const safeDx = Number.isFinite(dx) ? dx : 0;
        const safeDy = Number.isFinite(dy) ? dy : 0;
        this.yaw += safeDx * this.lookSensitivity;
        this.pitch = clamp(
            this.pitch - safeDy * this.lookSensitivity,
            this.minPitch,
            this.maxPitch
        );
    }

    _getInteriorBounds() {
        const b = this.bounds;
        if (
            !b ||
            !Number.isFinite(b.minX) ||
            !Number.isFinite(b.maxX) ||
            !Number.isFinite(b.minZ) ||
            !Number.isFinite(b.maxZ)
        ) {
            return null;
        }
        const t = Number.isFinite(b.wallThickness) ? b.wallThickness : 0;
        const inset = t + this.radius;
        return {
            minX: b.minX + inset,
            maxX: b.maxX - inset,
            minZ: b.minZ + inset,
            maxZ: b.maxZ - inset
        };
    }

    _clampToInterior(x, z, interior) {
        if (!interior) return { x, z };
        return {
            x: interior.minX <= interior.maxX ? clamp(x, interior.minX, interior.maxX) : x,
            z: interior.minZ <= interior.maxZ ? clamp(z, interior.minZ, interior.maxZ) : z
        };
    }

    _isPoseClear(x, z, interior) {
        if (interior) {
            if (
                x < interior.minX - 1e-6 ||
                x > interior.maxX + 1e-6 ||
                z < interior.minZ - 1e-6 ||
                z > interior.maxZ + 1e-6
            ) {
                return false;
            }
        }
        const r = this.radius;
        for (const box of this.colliders) {
            const cx = clamp(x, box.minX, box.maxX);
            const cz = clamp(z, box.minZ, box.maxZ);
            if (Math.hypot(x - cx, z - cz) < r - 1e-6) {
                return false;
            }
        }
        return true;
    }

    _resolveTeleportPosition(rawX, rawZ) {
        const interior = this._getInteriorBounds();
        const clamped = this._clampToInterior(rawX, rawZ, interior);
        if (this._isPoseClear(clamped.x, clamped.z, interior)) {
            return clamped;
        }

        const r = this.radius;
        const pushDist = r + PUSH_EPS;
        let px = clamped.x;
        let pz = clamped.z;

        for (let iter = 0; iter < 8; iter++) {
            let moved = false;
            for (const box of this.colliders) {
                const cx = clamp(px, box.minX, box.maxX);
                const cz = clamp(pz, box.minZ, box.maxZ);
                const dx = px - cx;
                const dz = pz - cz;
                const dist = Math.hypot(dx, dz);
                if (dist >= r) continue;

                if (dist > 1e-9) {
                    const nx = cx + (dx / dist) * pushDist;
                    const nz = cz + (dz / dist) * pushDist;
                    const next = this._clampToInterior(nx, nz, interior);
                    px = next.x;
                    pz = next.z;
                } else {
                    const candidates = [
                        { x: box.minX - pushDist, z: pz },
                        { x: box.maxX + pushDist, z: pz },
                        { x: px, z: box.minZ - pushDist },
                        { x: px, z: box.maxZ + pushDist },
                        { x: box.minX - pushDist, z: box.minZ - pushDist },
                        { x: box.minX - pushDist, z: box.maxZ + pushDist },
                        { x: box.maxX + pushDist, z: box.minZ - pushDist },
                        { x: box.maxX + pushDist, z: box.maxZ + pushDist }
                    ];
                    let best = null;
                    let bestDist = Infinity;
                    for (const cand of candidates) {
                        const inBounds =
                            !interior ||
                            (cand.x >= interior.minX &&
                                cand.x <= interior.maxX &&
                                cand.z >= interior.minZ &&
                                cand.z <= interior.maxZ);
                        if (!inBounds) continue;
                        const d = Math.hypot(cand.x - px, cand.z - pz);
                        if (d < bestDist) {
                            bestDist = d;
                            best = cand;
                        }
                    }
                    if (best) {
                        px = best.x;
                        pz = best.z;
                    }
                }
                moved = true;
            }
            if (!moved || this._isPoseClear(px, pz, interior)) {
                break;
            }
        }

        if (this._isPoseClear(px, pz, interior)) {
            return { x: px, z: pz };
        }

        // Expanding radial ring search around clamped target if sandwiched between close colliders
        const angles = 16;
        for (let radiusStep = 0.15; radiusStep <= 6.0; radiusStep += 0.2) {
            for (let i = 0; i < angles; i++) {
                const theta = (i * Math.PI * 2) / angles;
                const cand = this._clampToInterior(
                    clamped.x + Math.cos(theta) * radiusStep,
                    clamped.z + Math.sin(theta) * radiusStep,
                    interior
                );
                if (this._isPoseClear(cand.x, cand.z, interior)) {
                    return cand;
                }
            }
        }

        return { x: px, z: pz };
    }

    /** Teleporta al jugador instantáneamente a una pose válida y detiene la velocidad. */
    teleportTo(pose) {
        if (!pose || typeof pose !== 'object' || Array.isArray(pose)) {
            return false;
        }
        const hasNestedPos =
            pose.position !== undefined &&
            pose.position !== null &&
            typeof pose.position === 'object' &&
            !Array.isArray(pose.position);
        const rawX = hasNestedPos ? pose.position.x : pose.x;
        const rawZ = hasNestedPos ? pose.position.z : pose.z;
        const { yaw, pitch = 0 } = pose;
        if (
            !Number.isFinite(rawX) ||
            !Number.isFinite(rawZ) ||
            !Number.isFinite(yaw) ||
            !Number.isFinite(pitch)
        ) {
            return false;
        }
        const resolved = this._resolveTeleportPosition(rawX, rawZ);
        const minPitch = Math.max(this.minPitch, -1.45);
        const maxPitch = Math.min(this.maxPitch, 1.45);
        this.position = { x: zero(resolved.x), z: zero(resolved.z) };
        this.yaw = zero(yaw);
        this.pitch = zero(clamp(pitch, minPitch, maxPitch));
        this.velocity = { x: 0, z: 0 };
        this.virtualInput = { fx: 0, fz: 0, sprint: false };
        return true;
    }

    /** Define entrada analógica del joystick virtual en [-1, 1] con zona muerta radial del 12%. */
    setVirtualInput(fx = 0, fz = 0, sprint = false) {
        const safeFx = Number.isFinite(fx) ? clamp(fx, -1, 1) : 0;
        const safeFz = Number.isFinite(fz) ? clamp(fz, -1, 1) : 0;
        const mag = Math.hypot(safeFx, safeFz);

        if (mag <= VIRTUAL_INPUT_DEADZONE) {
            this.virtualInput = { fx: 0, fz: 0, sprint: false };
            return;
        }

        const clampedMag = Math.min(1, mag);
        const scaledMag = (clampedMag - VIRTUAL_INPUT_DEADZONE) / (1 - VIRTUAL_INPUT_DEADZONE);
        const scale = scaledMag / mag;

        this.virtualInput = {
            fx: safeFx * scale,
            fz: safeFz * scale,
            sprint: Boolean(sprint)
        };
    }

    _readInput() {
        let kbFx = 0;
        let kbFz = 0;
        let kbSprint = false;

        if (this.keyboard) {
            for (const code of KEY_FORWARD) if (this.keyboard.pressed(code)) kbFx += 1;
            for (const code of KEY_BACK) if (this.keyboard.pressed(code)) kbFx -= 1;
            for (const code of KEY_LEFT) if (this.keyboard.pressed(code)) kbFz -= 1;
            for (const code of KEY_RIGHT) if (this.keyboard.pressed(code)) kbFz += 1;
            for (const code of KEY_SPRINT) if (this.keyboard.pressed(code)) kbSprint = true;
        }

        const out = this._inputScratch;
        out.fx = clamp(kbFx + this.virtualInput.fx, -1, 1);
        out.fz = clamp(kbFz + this.virtualInput.fz, -1, 1);
        out.sprint = kbSprint || this.virtualInput.sprint;
        return out;
    }

    hasActiveInput() {
        const input = this._readInput();
        return input.fx !== 0 || input.fz !== 0;
    }

    get isIdle() {
        return !this.hasActiveInput() && this.velocity.x === 0 && this.velocity.z === 0;
    }

    /** Avanza la simulación dt segundos. */
    update(dt) {
        if (!(dt > 0)) return;
        const input = this._readInput();
        const fx = input.fx;
        const fz = input.fz;
        const sprint = input.sprint;

        const cosYaw = Math.cos(this.yaw);
        const sinYaw = Math.sin(this.yaw);

        let vx = cosYaw * fx - sinYaw * fz;
        let vz = sinYaw * fx + cosYaw * fz;

        const length = Math.hypot(vx, vz);
        if (length > 0) {
            const inputMag = Math.min(1, Math.hypot(fx, fz));
            const speed = (sprint ? this.sprintSpeed : this.walkSpeed) * inputMag;
            vx = (vx / length) * speed;
            vz = (vz / length) * speed;
        }

        // aceleración exponencial suave hacia el objetivo
        const blend = 1 - Math.exp(-this.smoothing * dt);
        this.velocity.x += (vx - this.velocity.x) * blend;
        this.velocity.z += (vz - this.velocity.z) * blend;

        if (length === 0 && Math.hypot(this.velocity.x, this.velocity.z) < 1e-4) {
            this.velocity.x = 0;
            this.velocity.z = 0;
        }

        const dx = this.velocity.x * dt;
        const dz = this.velocity.z * dt;
        this._moveAxis('x', dx);
        this._moveAxis('z', dz);
        if (dx !== 0 || dz !== 0) {
            this._resolveCircleCollisions();
        }
    }

    /**
     * Mueve en un eje y resuelve colisiones círculo-vs-AABB con alcance exacto en esquinas
     * (`reach = sqrt(r² - dOther²)`), evitando clipping y saltos bruscos en vértices.
     */
    _moveAxis(axis, delta) {
        if (delta === 0) return;
        const isX = axis === 'x';
        const other = isX ? 'z' : 'x';
        const start = this.position[axis];
        const next = start + delta;
        const otherPos = this.position[other];
        const r = this.radius;
        const rSq = r * r;
        let resolved = next;

        for (let i = 0; i < this.colliders.length; i++) {
            const box = this.colliders[i];
            const min = isX ? box.minX : box.minZ;
            const max = isX ? box.maxX : box.maxZ;
            const minOther = isX ? box.minZ : box.minX;
            const maxOther = isX ? box.maxZ : box.maxX;

            const clampedOther = clamp(otherPos, minOther, maxOther);
            const dOther = otherPos - clampedOther;
            const dOtherSq = dOther * dOther;
            if (dOtherSq >= rSq) continue;

            const reach = Math.sqrt(rSq - dOtherSq);
            if (resolved + reach <= min || resolved - reach >= max) continue;
            resolved =
                delta > 0 ? Math.min(resolved, min - reach) : Math.max(resolved, max + reach);
        }

        this.position[axis] = resolved;
    }

    /**
     * Empuje iterativo 2D círculo-vs-AABB tras el desplazamiento para garantizar
     * holgura >= radius incluso en aproximaciones diagonales a esquinas estrechas.
     */
    _resolveCircleCollisions() {
        const colliders = this.colliders;
        if (!colliders || colliders.length === 0) return;
        const r = this.radius;
        const rSq = r * r;
        let px = this.position.x;
        let pz = this.position.z;

        for (let iter = 0; iter < 4; iter++) {
            let pushed = false;
            for (let i = 0; i < colliders.length; i++) {
                const box = colliders[i];
                const cx = clamp(px, box.minX, box.maxX);
                const cz = clamp(pz, box.minZ, box.maxZ);
                const dx = px - cx;
                const dz = pz - cz;
                const distSq = dx * dx + dz * dz;
                if (distSq >= rSq) continue;

                if (distSq > 1e-12) {
                    const dist = Math.sqrt(distSq);
                    const scale = (r + PUSH_EPS) / dist;
                    px = cx + dx * scale;
                    pz = cz + dz * scale;
                } else {
                    const leftPen = Math.abs(px - box.minX);
                    const rightPen = Math.abs(box.maxX - px);
                    const topPen = Math.abs(pz - box.minZ);
                    const bottomPen = Math.abs(box.maxZ - pz);
                    const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
                    if (minPen === leftPen) px = box.minX - r - PUSH_EPS;
                    else if (minPen === rightPen) px = box.maxX + r + PUSH_EPS;
                    else if (minPen === topPen) pz = box.minZ - r - PUSH_EPS;
                    else pz = box.maxZ + r + PUSH_EPS;
                }
                pushed = true;
            }
            if (!pushed) break;
        }

        this.position.x = px;
        this.position.z = pz;
    }
}

/**
 * Crea un rastreador de teclado compatible con WalkController.
 * Devuelve { pressed, dispose }.
 */
export function createKeyboardTracker(
    target = typeof window !== 'undefined' ? window : null,
    options = {}
) {
    const keys = new Set();
    if (!target) return { pressed: () => false, dispose: () => {} };
    const onActivity = typeof options?.onActivity === 'function' ? options.onActivity : null;

    const down = (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (shouldBlockApartmentKeyboard(e.target, e)) return;
        const interactive = isInteractiveHudTarget(e.target);
        if ((e.code?.startsWith('Arrow') || e.code === 'Space') && !interactive) {
            e.preventDefault?.();
        }
        if (!MOVEMENT_KEYS.has(e.code)) return;
        keys.add(e.code);
        if (onActivity) onActivity(e.code, true);
    };
    const up = (e) => {
        const had = keys.delete(e.code);
        if (had && onActivity) onActivity(e.code, false);
    };
    const blur = () => keys.clear();

    target.addEventListener('keydown', down);
    target.addEventListener('keyup', up);
    target.addEventListener('blur', blur);

    return {
        pressed: (code) => keys.has(code),
        dispose() {
            target.removeEventListener('keydown', down);
            target.removeEventListener('keyup', up);
            target.removeEventListener('blur', blur);
            keys.clear();
        }
    };
}
