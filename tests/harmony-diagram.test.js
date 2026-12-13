import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { HarmonyControls } from '../src/ui/HarmonyControls.js';
import { ColorWheelInstrument, renderDiagram } from '../src/diagram.js';
import { contrastRatio, hslToHex } from '../src/utils/color.js';

function createMiniDocument() {
    class MiniClassList {
        constructor(el) {
            this._el = el;
        }
        _list() {
            const raw = this._el.getAttribute('class') || '';
            return raw ? raw.split(/\s+/).filter(Boolean) : [];
        }
        _save(items) {
            this._el.setAttribute('class', items.join(' '));
        }
        add(...names) {
            const set = new Set(this._list());
            names.forEach((n) => n && set.add(n));
            this._save([...set]);
        }
        remove(...names) {
            const set = new Set(this._list());
            names.forEach((n) => set.delete(n));
            this._save([...set]);
        }
        contains(name) {
            return this._list().includes(name);
        }
        toggle(name, force) {
            const has = this.contains(name);
            const next = force === undefined ? !has : Boolean(force);
            if (next) this.add(name);
            else this.remove(name);
            return next;
        }
    }

    function camelToKebab(str) {
        return str.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
    }

    function matchesSimpleSelector(el, selector) {
        const s = selector.trim();
        if (s.startsWith('#')) return el.id === s.slice(1);
        if (s.startsWith('.')) return el.classList.contains(s.slice(1));
        const attrMatch = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(s);
        if (attrMatch) {
            const [, attr, val] = attrMatch;
            if (!el._attrs.has(attr)) return false;
            return val === undefined ? true : el.getAttribute(attr) === val;
        }
        return el.tagName.toLowerCase() === s.toLowerCase();
    }

    function matchesSelector(el, selector) {
        const trimmed = selector.trim();
        if (trimmed.startsWith(':scope > ')) {
            const rest = trimmed.slice(':scope > '.length).trim();
            return matchesSimpleSelector(el, rest);
        }
        const parts = trimmed.split(/\s+/);
        if (parts.length === 1) return matchesSimpleSelector(el, parts[0]);
        if (!matchesSimpleSelector(el, parts[parts.length - 1])) return false;
        let cur = el.parentNode;
        for (let i = parts.length - 2; i >= 0; i--) {
            let found = false;
            while (cur) {
                if (matchesSimpleSelector(cur, parts[i])) {
                    found = true;
                    cur = cur.parentNode;
                    break;
                }
                cur = cur.parentNode;
            }
            if (!found) return false;
        }
        return true;
    }

    class MiniStyle {
        constructor() {
            this._props = new Map();
        }
        setProperty(name, value) {
            this._props.set(String(name), String(value));
            this[name] = String(value);
        }
        getPropertyValue(name) {
            return this._props.get(String(name)) || '';
        }
    }

    let activeElement = null;

    class MiniElement {
        constructor(tagName, namespace = null) {
            this.tagName = tagName;
            this.namespaceURI = namespace;
            this._attrs = new Map();
            this._children = [];
            this._listeners = new Map();
            this._text = '';
            this.parentNode = null;
            this.style = new MiniStyle();
            this.classList = new MiniClassList(this);
            this.dataset = new Proxy(
                {},
                {
                    get: (_t, prop) => this.getAttribute(`data-${camelToKebab(String(prop))}`),
                    set: (_t, prop, value) => {
                        this.setAttribute(`data-${camelToKebab(String(prop))}`, String(value));
                        return true;
                    }
                }
            );
        }

        focus() {
            activeElement = this;
        }

        get firstChild() {
            return this._children[0] || null;
        }
        get children() {
            return this._children;
        }
        get childNodes() {
            return this._children;
        }
        get id() {
            return this.getAttribute('id') || '';
        }
        set id(v) {
            this.setAttribute('id', String(v));
        }
        get className() {
            return this.getAttribute('class') || '';
        }
        set className(v) {
            this.setAttribute('class', String(v));
        }
        get title() {
            return this.getAttribute('title') || '';
        }
        set title(v) {
            this.setAttribute('title', String(v));
        }
        get textContent() {
            if (this._children.length === 0) return this._text;
            return this._children.map((c) => c.textContent).join('');
        }
        set textContent(v) {
            this._children.forEach((c) => {
                c.parentNode = null;
            });
            this._children = [];
            this._text = String(v ?? '');
        }
        setAttribute(name, value) {
            this._attrs.set(name, String(value));
        }
        getAttribute(name) {
            return this._attrs.has(name) ? this._attrs.get(name) : null;
        }
        appendChild(child) {
            if (child.parentNode) child.parentNode.removeChild(child);
            child.parentNode = this;
            this._children.push(child);
            return child;
        }
        removeChild(child) {
            const idx = this._children.indexOf(child);
            if (idx >= 0) {
                this._children.splice(idx, 1);
                child.parentNode = null;
            }
            return child;
        }
        replaceChildren(...nodes) {
            this._children.forEach((c) => {
                c.parentNode = null;
            });
            this._children = [];
            nodes.forEach((n) => this.appendChild(n));
        }
        addEventListener(type, fn, options) {
            const signal = typeof options === 'object' ? options?.signal : null;
            if (signal?.aborted) return;
            if (!this._listeners.has(type)) this._listeners.set(type, []);
            this._listeners.get(type).push(fn);
            if (signal) {
                signal.addEventListener(
                    'abort',
                    () => {
                        this.removeEventListener(type, fn);
                    },
                    { once: true }
                );
            }
        }
        removeEventListener(type, fn) {
            const list = this._listeners.get(type);
            if (!list) return;
            const idx = list.indexOf(fn);
            if (idx >= 0) list.splice(idx, 1);
        }
        dispatchEvent(event) {
            event.target = event.target || this;
            event.preventDefault = event.preventDefault || (() => {});
            let stopped = false;
            const origStop = event.stopPropagation;
            event.stopPropagation = () => {
                stopped = true;
                if (typeof origStop === 'function') origStop();
            };
            let cur = this;
            while (cur) {
                const list = cur._listeners.get(event.type) || [];
                for (const fn of list) fn(event);
                if (!event.bubbles || stopped) break;
                cur = cur.parentNode;
            }
            return true;
        }
        click() {
            this.dispatchEvent({ type: 'click', bubbles: true, target: this });
        }
        closest(selector) {
            let cur = this;
            while (cur) {
                if (matchesSimpleSelector(cur, selector)) return cur;
                cur = cur.parentNode;
            }
            return null;
        }
        querySelectorAll(selector) {
            const trimmed = selector.trim();
            if (trimmed.startsWith(':scope > ')) {
                const rest = trimmed.slice(':scope > '.length).trim();
                return this._children.filter((c) => matchesSimpleSelector(c, rest));
            }
            const out = [];
            const walk = (node) => {
                for (const child of node._children) {
                    if (matchesSelector(child, trimmed)) out.push(child);
                    walk(child);
                }
            };
            walk(this);
            return out;
        }
        querySelector(selector) {
            return this.querySelectorAll(selector)[0] || null;
        }
    }

    const body = new MiniElement('body');
    activeElement = body;
    const doc = {
        body,
        get activeElement() {
            return activeElement;
        },
        set activeElement(el) {
            activeElement = el;
        },
        createElement: (tag) => new MiniElement(tag),
        createElementNS: (ns, tag) => new MiniElement(tag, ns),
        getElementById: (id) => body.querySelector(`#${id}`),
        querySelector: (sel) => body.querySelector(sel),
        querySelectorAll: (sel) => body.querySelectorAll(sel)
    };
    return doc;
}

function makePreset(overrides = {}) {
    return {
        id: 'test-preset',
        harmonyType: 'complementary',
        baseHue: 200,
        saturation: 0.75,
        lightness: 0.5,
        lights: [
            {
                id: 'key-light',
                name: { es: 'Luz Principal', en: 'Key Light' },
                type: 'key',
                color: '#0044ff',
                intensity: 3.0,
                position: { x: 2, y: 2.5, z: 2 },
                enabled: true
            },
            {
                id: 'fill-light',
                name: { es: 'Luz de Relleno', en: 'Fill Light' },
                type: 'fill',
                color: '#ffdd55',
                intensity: 1.5,
                position: { x: -2, y: 2, z: 2 },
                enabled: true
            },
            {
                id: 'rim-light',
                name: { es: 'Luz de Borde', en: 'Rim Light' },
                type: 'rim',
                color: '#221166',
                intensity: 2.0,
                position: { x: 0, y: 3, z: -2.5 },
                enabled: true
            }
        ],
        ...overrides
    };
}

function makeSvg() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 200 200');
    svg.id = 'lighting-diagram';
    svg.getBoundingClientRect = () => ({
        left: 0,
        top: 0,
        width: 200,
        height: 200,
        right: 200,
        bottom: 200
    });
    document.body.appendChild(svg);
    return svg;
}

function angleToClient(angleDeg, radius = 63) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
        clientX: 100 + Math.cos(rad) * radius,
        clientY: 100 + Math.sin(rad) * radius
    };
}

function dispatchPointer(target, type, clientX, clientY) {
    target.dispatchEvent({
        type,
        bubbles: true,
        cancelable: true,
        clientX,
        clientY,
        pointerId: 1,
        target,
        preventDefault: () => {}
    });
}

let originalDocument;

beforeEach(() => {
    originalDocument = globalThis.document;
    globalThis.document = createMiniDocument();
});

afterEach(() => {
    globalThis.document = originalDocument;
});

describe('HarmonyControls unlocked hues, slider shift, and SVG lock toggle', () => {
    beforeEach(() => {
        const root = document.createElement('div');
        root.id = 'harmony-controls-content';
        document.body.appendChild(root);
    });

    it('returns exact normalized customHues without doubling baseHue when unlocked', () => {
        const preset = makePreset({ harmonyType: 'complementary', baseHue: 200 });
        const lightingSystem = { updateLightColor: vi.fn() };
        const onHarmonyApplied = vi.fn();

        const controls = new HarmonyControls(
            lightingSystem,
            null,
            null,
            () => preset,
            () => 'en',
            onHarmonyApplied
        );
        controls.syncFromPreset(preset);
        controls.setAngleLocked(false);
        controls.setCustomHues([200, 45], { apply: true });

        expect(controls.getHues()).toEqual([200, 45]);
        expect(lightingSystem.updateLightColor).toHaveBeenCalledWith(
            'key-light',
            hslToHex(200, 0.75, 0.5)
        );
        expect(lightingSystem.updateLightColor).toHaveBeenCalledWith(
            'fill-light',
            hslToHex(45, 0.75, 0.5)
        );
    });

    it('shifts customHues consistently when moving #harmony-hue while unlocked', () => {
        const preset = makePreset({ harmonyType: 'complementary', baseHue: 200 });
        const lightingSystem = { updateLightColor: vi.fn() };
        const onHarmonyApplied = vi.fn();

        const controls = new HarmonyControls(
            lightingSystem,
            null,
            null,
            () => preset,
            () => 'en',
            onHarmonyApplied
        );
        controls.syncFromPreset(preset);
        controls.setAngleLocked(false);
        controls.setCustomHues([200, 45], { apply: true });
        controls.render();

        const hueSlider = document.getElementById('harmony-hue');
        expect(hueSlider).not.toBeNull();
        hueSlider.value = '230';
        hueSlider.dispatchEvent({ type: 'input', bubbles: true, target: hueSlider });

        expect(controls.baseHue).toBe(230);
        expect(controls.customHues).toEqual([230, 75]);
        expect(controls.getHues()).toEqual([230, 75]);

        const lastCall = onHarmonyApplied.mock.calls.at(-1)[0];
        expect(lastCall.hues).toEqual([230, 75]);
    });

    it('renders lock toggle button with inline SVG and state classes instead of lock emojis', () => {
        const preset = makePreset();
        const controls = new HarmonyControls(
            { updateLightColor: vi.fn() },
            null,
            null,
            () => preset,
            () => 'en',
            vi.fn()
        );
        controls.syncFromPreset(preset);

        const lockBtn = document.querySelector('.lock-toggle-btn');
        expect(lockBtn).not.toBeNull();
        expect(lockBtn.textContent).not.toMatch(/🔒|🔓/);
        expect(lockBtn.querySelector('svg')).not.toBeNull();
        expect(lockBtn.getAttribute('aria-pressed')).toBe('true');
        expect(lockBtn.classList.contains('is-locked')).toBe(true);

        lockBtn.click();

        const unlockedBtn = document.querySelector('.lock-toggle-btn');
        expect(unlockedBtn.textContent).not.toMatch(/🔒|🔓/);
        expect(unlockedBtn.querySelector('svg')).not.toBeNull();
        expect(unlockedBtn.getAttribute('aria-pressed')).toBe('false');
        expect(unlockedBtn.classList.contains('is-unlocked')).toBe(true);
    });
});

describe('ColorWheelInstrument & renderDiagram — Analogous drag, caching, typography & A11y', () => {
    it('places analogous handle 0 directly under the pointer with 0° lag when locked', () => {
        const svg = makeSvg();
        const preset = makePreset({ harmonyType: 'analogous', baseHue: 100 });
        const onHueChange = vi.fn();

        const wheel = new ColorWheelInstrument(svg, { onHueChange });
        wheel.setState({ preset, lang: 'en', colorSpace: 'hsl', locked: true });

        const handle0 = svg.querySelector('[data-hue-index="0"]');
        expect(handle0).not.toBeNull();

        // Start at 70° (baseHue 100 - 30), drag handle 0 to 120°
        const start = angleToClient(70);
        const end = angleToClient(120);
        dispatchPointer(handle0, 'pointerdown', start.clientX, start.clientY);
        dispatchPointer(svg, 'pointermove', end.clientX, end.clientY);
        dispatchPointer(svg, 'pointerup', end.clientX, end.clientY);

        expect(onHueChange).toHaveBeenCalled();
        const [nextBaseHue, hues] = onHueChange.mock.calls.at(-1);
        expect(hues[0]).toBe(120);
        expect(nextBaseHue).toBe(150);
        expect(hues).toEqual([120, 150, 180]);
    });

    it('keeps wheel handles, swatches, and lights 100% synced during unlocked drag', () => {
        const root = document.createElement('div');
        root.id = 'harmony-controls-content';
        document.body.appendChild(root);

        const svg = makeSvg();
        const preset = makePreset({ harmonyType: 'complementary', baseHue: 200 });
        const lightingSystem = { updateLightColor: vi.fn() };

        let wheel;
        const controls = new HarmonyControls(
            lightingSystem,
            null,
            null,
            () => preset,
            () => 'en',
            () => {
                wheel.setState({
                    preset,
                    lang: 'en',
                    colorSpace: controls.colorSpace,
                    locked: controls.angleLocked,
                    customHues: controls.customHues
                });
            }
        );

        wheel = new ColorWheelInstrument(svg, {
            onHueChange: (h) => controls.setBaseHue(h, { apply: true }),
            onIndividualHueChange: (_idx, _h, hues) => controls.setCustomHues(hues, { apply: true })
        });

        controls.syncFromPreset(preset);
        controls.setAngleLocked(false);
        wheel.setState({ preset, lang: 'en', colorSpace: 'hsl', locked: false });

        const renderSpy = vi.spyOn(wheel, 'render');
        const handle1 = svg.querySelector('[data-hue-index="1"]');
        const start = angleToClient(20);
        const target = angleToClient(45);
        dispatchPointer(handle1, 'pointerdown', start.clientX, start.clientY);
        dispatchPointer(svg, 'pointermove', target.clientX, target.clientY);
        dispatchPointer(svg, 'pointerup', target.clientX, target.clientY);

        const expectedKeyHex = hslToHex(200, 0.75, 0.5);
        const expectedFillHex = hslToHex(45, 0.75, 0.5);

        expect(controls.getHues()).toEqual([200, 45]);
        expect(renderSpy).toHaveBeenCalledTimes(1);
        expect(lightingSystem.updateLightColor).toHaveBeenCalledWith('key-light', expectedKeyHex);
        expect(lightingSystem.updateLightColor).toHaveBeenCalledWith('fill-light', expectedFillHex);

        // Rig marker fill & contrasting ink must reflect the newly applied light colors immediately (not stale)
        const fillRigHandle = svg.querySelector('[data-rig-light-id="fill-light"]');
        expect(fillRigHandle).not.toBeNull();
        const visibleRigCircle = fillRigHandle
            .querySelectorAll('circle')
            .find((c) => c.getAttribute('fill') !== 'transparent');
        expect(visibleRigCircle?.getAttribute('fill')).toBe(expectedFillHex);
        const fillRigText = fillRigHandle.querySelector('text');
        expect(
            contrastRatio(expectedFillHex, fillRigText.getAttribute('fill'))
        ).toBeGreaterThanOrEqual(4.5);
    });

    it('caches the 36-segment static hue ring across pointermove drags and rebuilds on colorSpace change', () => {
        const svg = makeSvg();
        const preset = makePreset({ harmonyType: 'complementary', baseHue: 200 });
        const wheel = new ColorWheelInstrument(svg, { onHueChange: vi.fn() });
        wheel.setState({ preset, lang: 'en', colorSpace: 'hsl', locked: true });

        const initialRing = svg.querySelector('.diagram-wheel-ring');
        const initialFirstPath = initialRing?.querySelector('path');
        expect(initialRing).not.toBeNull();
        expect(initialRing.querySelectorAll('path')).toHaveLength(36);

        // Drag hue handle several times
        const handle0 = svg.querySelector('[data-hue-index="0"]');
        const p0 = angleToClient(200);
        dispatchPointer(handle0, 'pointerdown', p0.clientX, p0.clientY);
        for (const deg of [210, 225, 240, 260]) {
            const pt = angleToClient(deg);
            dispatchPointer(svg, 'pointermove', pt.clientX, pt.clientY);
        }
        dispatchPointer(svg, 'pointerup', p0.clientX, p0.clientY);

        // Exact same <g> and <path> DOM nodes reused (0 wheel-ring recreations)
        expect(svg.querySelector('.diagram-wheel-ring')).toBe(initialRing);
        expect(svg.querySelector('.diagram-wheel-ring path')).toBe(initialFirstPath);

        // Changing colorSpace rebuilds the ring
        wheel.setState({ colorSpace: 'oklch' });
        const rebuiltRing = svg.querySelector('.diagram-wheel-ring');
        expect(rebuiltRing).not.toBeNull();
        expect(rebuiltRing.querySelectorAll('path')).toHaveLength(36);
        expect(rebuiltRing.querySelector('path')).not.toBe(initialFirstPath);
    });

    it('enforces >= 8.5 user-unit SVG text sizes, >= 4.5:1 rig tag contrast, and localized A11y semantics', () => {
        const svg = makeSvg();
        const preset = makePreset({ harmonyType: 'complementary', baseHue: 109 });
        renderDiagram(preset, svg, 'es', { colorSpace: 'oklch', locked: true });

        // Role, aria-label, and <title> on SVG
        expect(svg.getAttribute('role')).toBe('group');
        expect(svg.getAttribute('aria-label')).toBeTruthy();
        const rootTitle = svg.querySelector(':scope > title');
        expect(rootTitle?.textContent).toBeTruthy();

        // All SVG functional text >= 8.5 user units
        const texts = svg.querySelectorAll('text');
        expect(texts.length).toBeGreaterThan(0);
        for (const t of texts) {
            const size = parseFloat(t.getAttribute('font-size') || '0');
            expect(size).toBeGreaterThanOrEqual(8.5);
        }

        // Dynamic contrast on rig node tags (>= 4.5:1 for dark blue, dark indigo, and light yellow)
        const rigHandles = svg.querySelectorAll('.diagram-rig-handle');
        expect(rigHandles).toHaveLength(3);
        for (const handle of rigHandles) {
            const title = handle.querySelector('title');
            expect(title?.textContent).toBeTruthy();

            const lightId = handle.getAttribute('data-rig-light-id');
            const lightCfg = preset.lights.find((l) => l.id === lightId);
            const tagText = handle.querySelector('text');
            const fill = tagText.getAttribute('fill');
            expect(['#0f0f12', '#ffffff']).toContain(fill);
            expect(contrastRatio(lightCfg.color, fill)).toBeGreaterThanOrEqual(4.5);
        }

        // OKLCH perceptual hue name at 109° in ES should be Amarillo (not Verde lima)
        const hueLabels = texts.map((t) => t.textContent);
        expect(hueLabels).toContain('Amarillo');
    });

    it('exposes keyboard-accessible slider ARIA attributes and <title> on hue and rig handles', () => {
        const svg = makeSvg();
        const preset = makePreset({ harmonyType: 'complementary', baseHue: 200 });
        renderDiagram(preset, svg, 'es', { colorSpace: 'hsl', locked: true });

        expect(svg.getAttribute('role')).toBe('group');

        const hueHandles = svg.querySelectorAll('.diagram-hue-handle');
        expect(hueHandles).toHaveLength(2);
        hueHandles.forEach((h, idx) => {
            expect(h.getAttribute('tabindex')).toBe('0');
            expect(h.getAttribute('role')).toBe('slider');
            expect(h.getAttribute('aria-label')).toBeTruthy();
            expect(h.getAttribute('aria-valuemin')).toBe('0');
            expect(h.getAttribute('aria-valuemax')).toBe('359');
            expect(h.getAttribute('aria-valuenow')).toBe(idx === 0 ? '200' : '20');
            expect(h.getAttribute('aria-valuetext')).toMatch(/° · /);
            expect(h.querySelector('title')?.textContent).toBeTruthy();
        });

        const rigHandles = svg.querySelectorAll('.diagram-rig-handle');
        expect(rigHandles).toHaveLength(3);
        rigHandles.forEach((r) => {
            expect(r.getAttribute('tabindex')).toBe('0');
            expect(r.getAttribute('role')).toBe('slider');
            expect(r.getAttribute('aria-label')).toBeTruthy();
            expect(r.getAttribute('aria-valuemin')).toBe('0');
            expect(r.getAttribute('aria-valuemax')).toBe('359');
            const now = Number(r.getAttribute('aria-valuenow'));
            expect(now).toBeGreaterThanOrEqual(0);
            expect(now).toBeLessThanOrEqual(359);
            expect(r.getAttribute('aria-valuetext')).toMatch(/· \d+°, r=\d+%/);
        });
    });

    it('supports keyboard adjustment on hue handles (arrows, Shift, Home, End), stops propagation, and preserves focus', () => {
        const svg = makeSvg();
        const preset = makePreset({ harmonyType: 'complementary', baseHue: 200 });
        const onHueChange = vi.fn();
        const wheel = new ColorWheelInstrument(svg, { onHueChange });
        wheel.setState({ preset, lang: 'es', colorSpace: 'hsl', locked: true });

        const sendKey = (target, key, opts = {}) => {
            const preventDefault = vi.fn();
            const stopPropagation = vi.fn();
            target.dispatchEvent({
                type: 'keydown',
                bubbles: true,
                key,
                shiftKey: Boolean(opts.shiftKey),
                altKey: Boolean(opts.altKey),
                target,
                preventDefault,
                stopPropagation
            });
            return { preventDefault, stopPropagation };
        };

        let handle0 = svg.querySelector('[data-hue-index="0"]');
        handle0.focus();
        expect(document.activeElement).toBe(handle0);

        // ArrowRight -> +5° (205°)
        let ev = sendKey(handle0, 'ArrowRight');
        expect(ev.preventDefault).toHaveBeenCalled();
        expect(ev.stopPropagation).toHaveBeenCalled();
        expect(preset.baseHue).toBe(205);
        expect(document.activeElement.getAttribute('data-hue-index')).toBe('0');
        expect(document.activeElement.getAttribute('aria-valuenow')).toBe('205');

        // Shift+ArrowLeft -> -15° (190°)
        handle0 = document.activeElement;
        ev = sendKey(handle0, 'ArrowLeft', { shiftKey: true });
        expect(preset.baseHue).toBe(190);
        expect(document.activeElement.getAttribute('data-hue-index')).toBe('0');

        // Home -> 0°, End -> 355°
        sendKey(document.activeElement, 'Home');
        expect(preset.baseHue).toBe(0);
        expect(document.activeElement.getAttribute('data-hue-index')).toBe('0');

        sendKey(document.activeElement, 'End');
        expect(preset.baseHue).toBe(355);
        expect(document.activeElement.getAttribute('data-hue-index')).toBe('0');

        // Unrelated keys (e.g. Tab) are not hijacked
        const tabEv = sendKey(document.activeElement, 'Tab');
        expect(tabEv.preventDefault).not.toHaveBeenCalled();
        expect(tabEv.stopPropagation).not.toHaveBeenCalled();

        // Unlocked mode adjusts individual secondary handle via keyboard and preserves its focus
        const onIndividualHueChange = vi.fn();
        wheel.callbacks.onIndividualHueChange = onIndividualHueChange;
        wheel.setState({ locked: false });
        const handle1 = svg.querySelector('[data-hue-index="1"]');
        handle1.focus();
        const prevHue1 = Number(handle1.getAttribute('aria-valuenow'));
        sendKey(handle1, 'ArrowUp');
        expect(onIndividualHueChange).toHaveBeenCalled();
        expect(document.activeElement.getAttribute('data-handle-idx')).toBe('1');
        expect(Number(document.activeElement.getAttribute('aria-valuenow'))).toBe(
            (prevHue1 + 5) % 360
        );
    });

    it('supports keyboard angle and radius adjustment on rig handles and preserves focus across rebuilds', () => {
        const svg = makeSvg();
        const preset = makePreset({ harmonyType: 'complementary', baseHue: 200 });
        const onRigPositionChange = vi.fn();
        const wheel = new ColorWheelInstrument(svg, { onRigPositionChange });
        wheel.setState({ preset, lang: 'en', colorSpace: 'hsl', locked: true });

        const sendKey = (target, key, opts = {}) => {
            const preventDefault = vi.fn();
            const stopPropagation = vi.fn();
            target.dispatchEvent({
                type: 'keydown',
                bubbles: true,
                key,
                shiftKey: Boolean(opts.shiftKey),
                altKey: Boolean(opts.altKey),
                target,
                preventDefault,
                stopPropagation
            });
            return { preventDefault, stopPropagation };
        };

        const keyCfg = preset.lights.find((l) => l.id === 'key-light');
        const initialDist = Math.hypot(keyCfg.position.x, keyCfg.position.z);

        let rigHandle = svg.querySelector('[data-rig-light-id="key-light"]');
        rigHandle.focus();
        const initialAngle = Number(rigHandle.getAttribute('aria-valuenow'));

        // ArrowRight -> +5°
        const ev = sendKey(rigHandle, 'ArrowRight');
        expect(ev.preventDefault).toHaveBeenCalled();
        expect(ev.stopPropagation).toHaveBeenCalled();
        expect(onRigPositionChange).toHaveBeenCalled();
        expect(document.activeElement.getAttribute('data-rig-light-id')).toBe('key-light');
        expect(Number(document.activeElement.getAttribute('aria-valuenow'))).toBe(
            (initialAngle + 5) % 360
        );

        // Alt+ArrowUp increases radius
        sendKey(document.activeElement, 'ArrowUp', { altKey: true });
        const widerDist = Math.hypot(keyCfg.position.x, keyCfg.position.z);
        expect(widerDist).toBeGreaterThan(initialDist);
        expect(document.activeElement.getAttribute('data-rig-light-id')).toBe('key-light');

        // PageDown decreases radius
        sendKey(document.activeElement, 'PageDown');
        const narrowerDist = Math.hypot(keyCfg.position.x, keyCfg.position.z);
        expect(narrowerDist).toBeLessThan(widerDist);
        expect(document.activeElement.getAttribute('data-rig-light-id')).toBe('key-light');
    });
});

describe('HarmonyControls OKLCH Hue Track Gradient, Gamut-Clipping Badge & ARIA', () => {
    beforeEach(() => {
        const root = document.createElement('div');
        root.id = 'harmony-controls-content';
        document.body.appendChild(root);
    });

    it('computes 13-stop --hue-track-gradient dynamically for HSL vs OKLCH and updates on lightness/chroma/sat changes', () => {
        const preset = makePreset({ harmonyType: 'complementary', baseHue: 200 });
        const controls = new HarmonyControls(
            { updateLightColor: vi.fn() },
            null,
            null,
            () => preset,
            () => 'es',
            vi.fn()
        );
        controls.syncFromPreset(preset);

        const hueSliderHsl = document.getElementById('harmony-hue');
        const hslGrad = hueSliderHsl.style.getPropertyValue('--hue-track-gradient');
        expect(hslGrad).toMatch(/^linear-gradient\(90deg,/);
        expect(hslGrad.match(/#[0-9a-f]{6}/gi)).toHaveLength(13);

        // Changing saturation updates HSL gradient
        const satSlider = document.getElementById('harmony-sat');
        satSlider.value = '35';
        satSlider.dispatchEvent({ type: 'input', bubbles: true, target: satSlider });
        const hslLowSatGrad = hueSliderHsl.style.getPropertyValue('--hue-track-gradient');
        expect(hslLowSatGrad).not.toBe(hslGrad);
        expect(hslLowSatGrad.match(/#[0-9a-f]{6}/gi)).toHaveLength(13);

        // Switching to OKLCH updates gradient to OKLCH-sampled 13 stops (distinct from HSL)
        controls.setColorSpace('oklch');
        const hueSliderOklch = document.getElementById('harmony-hue');
        const oklchGrad = hueSliderOklch.style.getPropertyValue('--hue-track-gradient');
        expect(oklchGrad).toMatch(/^linear-gradient\(90deg,/);
        expect(oklchGrad.match(/#[0-9a-f]{6}/gi)).toHaveLength(13);
        expect(oklchGrad).not.toBe(hslGrad);

        // Adjusting OKLCH lightness updates gradient
        const lSlider = document.getElementById('harmony-oklch-l');
        lSlider.value = '82';
        lSlider.dispatchEvent({ type: 'input', bubbles: true, target: lSlider });
        const oklchBrightGrad = hueSliderOklch.style.getPropertyValue('--hue-track-gradient');
        expect(oklchBrightGrad).not.toBe(oklchGrad);
    });

    it('renders visible .swatch-gamut-badge with localized aria-label on clipped OKLCH swatches and omits it when in gamut', () => {
        const preset = makePreset({ harmonyType: 'monochromatic', baseHue: 195 });
        const controls = new HarmonyControls(
            { updateLightColor: vi.fn() },
            null,
            null,
            () => preset,
            () => 'en',
            vi.fn()
        );
        controls.syncFromPreset(preset);
        controls.colorSpace = 'oklch';
        controls.oklchLightness = 0.68;
        controls.chroma = 0.34; // Out of sRGB gamut at h=195
        controls.render();

        const clippedBadge = document.querySelector('.swatch-gamut-badge');
        expect(clippedBadge).not.toBeNull();
        expect(clippedBadge.textContent).toMatch(/^sRGB · C \d\.\d{2}$/);
        expect(clippedBadge.getAttribute('aria-label')).toMatch(/sRGB gamut clipped/i);

        // In-gamut chroma should not render badge
        controls.chroma = 0.08;
        controls.render();
        expect(document.querySelector('.swatch-gamut-badge')).toBeNull();
    });

    it('synchronizes aria-pressed on .harmony-btn and formatted aria-valuetext on all harmony sliders', () => {
        const preset = makePreset({
            harmonyType: 'complementary',
            baseHue: 200,
            saturation: 0.7,
            lightness: 0.6
        });
        const controls = new HarmonyControls(
            { updateLightColor: vi.fn() },
            null,
            null,
            () => preset,
            () => 'es',
            vi.fn()
        );
        controls.syncFromPreset(preset);

        const buttons = document.querySelectorAll('.harmony-btn');
        expect(buttons).toHaveLength(6);
        const pressedButtons = buttons.filter((b) => b.getAttribute('aria-pressed') === 'true');
        const unpressedButtons = buttons.filter((b) => b.getAttribute('aria-pressed') === 'false');
        expect(pressedButtons).toHaveLength(1);
        expect(unpressedButtons).toHaveLength(5);

        // Clicking another harmony button updates aria-pressed
        buttons[2].click();
        const refreshed = document.querySelectorAll('.harmony-btn');
        expect(refreshed[2].getAttribute('aria-pressed')).toBe('true');
        expect(refreshed[0].getAttribute('aria-pressed')).toBe('false');

        // HSL slider aria-valuetext
        const hueSlider = document.getElementById('harmony-hue');
        const satSlider = document.getElementById('harmony-sat');
        const lightSlider = document.getElementById('harmony-light');
        expect(hueSlider.getAttribute('aria-valuetext')).toMatch(/^200° · /);
        expect(satSlider.getAttribute('aria-valuetext')).toBe('70%');
        expect(lightSlider.getAttribute('aria-valuetext')).toBe('L 60%');

        // Programmatic baseHue update refreshes hue aria-valuetext
        controls.setBaseHue(180, { apply: false });
        expect(hueSlider.getAttribute('aria-valuetext')).toBe('180° · Cian');

        // OKLCH slider aria-valuetext
        controls.setColorSpace('oklch');
        const chromaSlider = document.getElementById('harmony-chroma');
        const oklchLSlider = document.getElementById('harmony-oklch-l');
        expect(chromaSlider.getAttribute('aria-valuetext')).toBe('C 0.16');
        expect(oklchLSlider.getAttribute('aria-valuetext')).toBe('L 68%');
    });
});

describe('ColorWheelInstrument lifecycle — destroy(), lostpointercapture & non-finite hue guard', () => {
    it('destroy() aborts all pointer and keyboard listeners idempotently and clears active drag state', () => {
        const svg = makeSvg();
        const preset = makePreset({ harmonyType: 'complementary', baseHue: 200 });
        const onHueChange = vi.fn();
        const onRigPositionChange = vi.fn();

        const wheel = new ColorWheelInstrument(svg, { onHueChange, onRigPositionChange });
        wheel.setState({ preset, lang: 'en-US', colorSpace: 'hsl', locked: true });

        // en-US resolves to English ARIA labels via normalizeLanguage
        const rigHandle = svg.querySelector('[data-rig-light-id="key-light"]');
        expect(rigHandle.getAttribute('aria-label')).toContain('Key Light');
        expect(rigHandle.getAttribute('aria-label')).toContain('rig angle');

        const handle0 = svg.querySelector('[data-hue-index="0"]');
        const p0 = angleToClient(200);
        const p1 = angleToClient(240);
        dispatchPointer(handle0, 'pointerdown', p0.clientX, p0.clientY);

        // Destroy mid-drag and call a second time to verify idempotency
        wheel.destroy();
        wheel.destroy();

        onHueChange.mockClear();
        onRigPositionChange.mockClear();

        // Subsequent pointer and keyboard events must not invoke callbacks
        dispatchPointer(svg, 'pointermove', p1.clientX, p1.clientY);
        dispatchPointer(handle0, 'pointerdown', p0.clientX, p0.clientY);
        dispatchPointer(svg, 'pointermove', p1.clientX, p1.clientY);
        handle0.dispatchEvent({
            type: 'keydown',
            bubbles: true,
            key: 'ArrowRight',
            target: handle0,
            preventDefault: vi.fn(),
            stopPropagation: vi.fn()
        });

        expect(onHueChange).not.toHaveBeenCalled();
        expect(onRigPositionChange).not.toHaveBeenCalled();
    });

    it('guards setPointerCapture/releasePointerCapture throws and ends drag cleanly on lostpointercapture', () => {
        const svg = makeSvg();
        svg.setPointerCapture = vi.fn(() => {
            throw new Error('NotSupportedError');
        });
        svg.releasePointerCapture = vi.fn(() => {
            throw new Error('NotFoundError');
        });

        const preset = makePreset({ harmonyType: 'complementary', baseHue: 180 });
        const onHueChange = vi.fn();
        const wheel = new ColorWheelInstrument(svg, { onHueChange });
        wheel.setState({ preset, lang: 'en', colorSpace: 'hsl', locked: true });

        const handle0 = svg.querySelector('[data-hue-index="0"]');
        const start = angleToClient(180);
        const mid = angleToClient(210);
        const afterLost = angleToClient(260);

        expect(() => {
            dispatchPointer(handle0, 'pointerdown', start.clientX, start.clientY);
        }).not.toThrow();
        expect(svg.setPointerCapture).toHaveBeenCalledTimes(1);

        dispatchPointer(svg, 'pointermove', mid.clientX, mid.clientY);
        expect(onHueChange).toHaveBeenCalledTimes(1);

        // lostpointercapture must cleanly end the drag without throwing even if releasePointerCapture throws
        expect(() => {
            dispatchPointer(svg, 'lostpointercapture', mid.clientX, mid.clientY);
        }).not.toThrow();

        onHueChange.mockClear();
        dispatchPointer(svg, 'pointermove', afterLost.clientX, afterLost.clientY);
        expect(onHueChange).not.toHaveBeenCalled();

        wheel.destroy();
    });

    it('guards normalizeHue against NaN and Infinity without emitting NaN attributes', () => {
        const svg = makeSvg();
        const preset = makePreset({ baseHue: Number.NaN, harmonyType: 'complementary' });
        renderDiagram(preset, svg, 'es', {
            colorSpace: 'hsl',
            locked: true,
            customHues: [Number.NaN, Number.POSITIVE_INFINITY]
        });

        const hueHandles = svg.querySelectorAll('.diagram-hue-handle');
        expect(hueHandles).toHaveLength(2);
        hueHandles.forEach((h) => {
            expect(h.getAttribute('aria-valuenow')).toBe('0');
        });
    });
});
