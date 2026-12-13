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

    class MiniElement {
        constructor(tagName, namespace = null) {
            this.tagName = tagName;
            this.namespaceURI = namespace;
            this._attrs = new Map();
            this._children = [];
            this._listeners = new Map();
            this._text = '';
            this.parentNode = null;
            this.style = {};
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
        addEventListener(type, fn) {
            if (!this._listeners.has(type)) this._listeners.set(type, []);
            this._listeners.get(type).push(fn);
        }
        dispatchEvent(event) {
            event.target = event.target || this;
            event.preventDefault = event.preventDefault || (() => {});
            let cur = this;
            while (cur) {
                const list = cur._listeners.get(event.type) || [];
                for (const fn of list) fn(event);
                if (!event.bubbles) break;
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
    const doc = {
        body,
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
        expect(svg.getAttribute('role')).toBe('img');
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
});
