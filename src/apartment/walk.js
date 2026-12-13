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
const KEY_FORWARD = new Set(['KeyW', 'ArrowUp']);
const KEY_BACK = new Set(['KeyS', 'ArrowDown']);
const KEY_LEFT = new Set(['KeyA', 'ArrowLeft']);
const KEY_RIGHT = new Set(['KeyD', 'ArrowRight']);
const KEY_SPRINT = new Set(['ShiftLeft', 'ShiftRight']);

export const VIRTUAL_INPUT_DEADZONE = 0.12;

export function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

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
        keyboard = null,
        minPitch = -1.45,
        maxPitch = 1.45,
        lookSensitivity = 0.0022,
        smoothing = 12
    } = {}) {
        this.position = { x, z };
        this.yaw = yaw;
        this.pitch = clamp(pitch, minPitch, maxPitch);
        this.radius = radius;
        this.eyeHeight = eyeHeight;
        this.walkSpeed = walkSpeed;
        this.sprintSpeed = sprintSpeed;
        this.colliders = colliders;
        this.keyboard = keyboard;
        this.minPitch = minPitch;
        this.maxPitch = maxPitch;
        this.lookSensitivity = lookSensitivity;
        this.smoothing = smoothing;
        // velocidad actual en X/Z para aceleración suave (m/s)
        this.velocity = { x: 0, z: 0 };
        // entrada analógica de joystick virtual (fx: adelante/atrás, fz: izq/der)
        this.virtualInput = { fx: 0, fz: 0, sprint: false };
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

    /** Teleporta al jugador instantáneamente a una pose válida y detiene la velocidad. */
    teleportTo(pose) {
        if (!pose || typeof pose !== 'object' || Array.isArray(pose)) {
            return false;
        }
        const { x, z, yaw, pitch = 0 } = pose;
        if (
            !Number.isFinite(x) ||
            !Number.isFinite(z) ||
            !Number.isFinite(yaw) ||
            !Number.isFinite(pitch)
        ) {
            return false;
        }
        this.position = { x, z };
        this.yaw = yaw;
        this.pitch = clamp(pitch, this.minPitch, this.maxPitch);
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

        const fx = clamp(kbFx + this.virtualInput.fx, -1, 1);
        const fz = clamp(kbFz + this.virtualInput.fz, -1, 1);
        const sprint = kbSprint || this.virtualInput.sprint;
        return { fx, fz, sprint };
    }

    hasActiveInput() {
        const { fx, fz } = this._readInput();
        return fx !== 0 || fz !== 0;
    }

    get isIdle() {
        return !this.hasActiveInput() && this.velocity.x === 0 && this.velocity.z === 0;
    }

    /** Avanza la simulación dt segundos. */
    update(dt) {
        if (!(dt > 0)) return;
        const { fx, fz, sprint } = this._readInput();

        const forward = { x: Math.cos(this.yaw), z: Math.sin(this.yaw) };
        const right = { x: -Math.sin(this.yaw), z: Math.cos(this.yaw) };

        let vx = forward.x * fx + right.x * fz;
        let vz = forward.z * fx + right.z * fz;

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

        this._moveAxis('x', this.velocity.x * dt);
        this._moveAxis('z', this.velocity.z * dt);
    }

    /**
     * Mueve en un eje y resuelve colisiones círculo-vs-AABB (por eje).
     * Al moverse por ejes separados, basta con comparar el radio en el eje
     * en movimiento y la posición sin radio en el otro.
     */
    _moveAxis(axis, delta) {
        if (delta === 0) return;
        const next = this.position[axis] + delta;
        const other = axis === 'x' ? 'z' : 'x';
        const otherPos = this.position[other];
        const r = this.radius;
        let resolved = next;

        for (const box of this.colliders) {
            const min = box[axis === 'x' ? 'minX' : 'minZ'];
            const max = box[axis === 'x' ? 'maxX' : 'maxZ'];
            const minOther = box[axis === 'x' ? 'minZ' : 'minX'];
            const maxOther = box[axis === 'x' ? 'maxZ' : 'maxX'];
            if (otherPos <= minOther || otherPos >= maxOther) continue;
            if (next + r <= min || next - r >= max) continue;
            resolved = delta > 0 ? min - r : max + r;
        }

        this.position[axis] = resolved;
    }
}

function isEditableOrDialogTarget(el) {
    if (!el) return false;
    const tag = el.tagName?.toUpperCase?.();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    if (typeof el.closest === 'function' && el.closest('dialog[open]')) return true;
    if (typeof document !== 'undefined' && document.querySelector?.('dialog[open]')) return true;
    return false;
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
        if (isEditableOrDialogTarget(e.target)) return;
        keys.add(e.code);
        if (e.code?.startsWith('Arrow') || e.code === 'Space') e.preventDefault?.();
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
