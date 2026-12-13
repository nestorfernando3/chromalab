/**
 * DOM utility helpers
 * Safe alternatives to innerHTML string interpolation.
 */

const DANGEROUS_ATTR_KEYS = new Set(['innerhtml', 'outerhtml', 'srcdoc']);
const URL_ATTR_KEYS = new Set([
    'href',
    'src',
    'formaction',
    'action',
    'srcset',
    'poster',
    'xlink:href'
]);
const UNSAFE_URI_RE =
    /^(?:javascript:|vbscript:|data:(?:text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/xml|text\/javascript|application\/javascript))/i;

function isUnsafeUri(value) {
    const normalized = String(value ?? '').replace(/[\u0000-\u001f\u007f\s]+/g, '');
    return UNSAFE_URI_RE.test(normalized);
}

function isUnsafeUrlAttr(lowerKey, value) {
    if (isUnsafeUri(value)) {
        return true;
    }
    if (lowerKey === 'srcset') {
        return String(value ?? '')
            .split(',')
            .some((entry) => isUnsafeUri(entry.trim().split(/\s+/)[0]));
    }
    return false;
}

/**
 * Create a DOM element with optional attributes and children.
 * Silently ignores dangerous HTML/script sinks (`innerHTML`, `outerHTML`, `srcdoc`, `on*`)
 * and unsafe URI schemes (`javascript:`, `vbscript:`, script-capable `data:` URIs) on URL attributes.
 * @param {string} tag - HTML tag name
 * @param {Object} [attrs] - key/value attributes (class, id, style, dataset.*, aria-*, etc.)
 * @param {Array<Node|string>} [children] - child nodes or text strings
 * @returns {HTMLElement}
 */
export function createElement(tag, attrs = {}, children = []) {
    const el = document.createElement(tag);

    if (attrs && typeof attrs === 'object') {
        for (const [key, value] of Object.entries(attrs)) {
            const lowerKey = String(key).toLowerCase();
            if (DANGEROUS_ATTR_KEYS.has(lowerKey) || /^on/i.test(key)) {
                continue;
            }
            if (URL_ATTR_KEYS.has(lowerKey) && isUnsafeUrlAttr(lowerKey, value)) {
                continue;
            }

            if (key === 'className') {
                el.className = value;
            } else if (key.startsWith('data-')) {
                const datasetKey = key
                    .slice(5)
                    .replace(/-([a-z])/g, (_, char) => char.toUpperCase());
                el.dataset[datasetKey] = value;
            } else if (key.startsWith('aria-')) {
                el.setAttribute(key, value);
            } else if (key === 'style' && typeof value === 'object' && value !== null) {
                Object.assign(el.style, value);
            } else if (key in el) {
                el[key] = value;
            } else {
                el.setAttribute(key, value);
            }
        }
    }

    for (const child of children) {
        if (typeof child === 'string') {
            el.appendChild(document.createTextNode(child));
        } else if (typeof Node !== 'undefined' && child instanceof Node) {
            el.appendChild(child);
        }
    }

    return el;
}

/**
 * Attach fallback backdrop light-dismiss to a <dialog> for browsers without `closedby="any"`.
 * Closes only when both pointerdown and pointerup occur outside the dialog bounds.
 * @param {HTMLDialogElement} dialog
 * @param {Function} onClose
 * @returns {Function} cleanup function detaching listeners
 */
export function attachDialogLightDismiss(dialog, onClose) {
    if (!dialog || typeof onClose !== 'function') return () => {};
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
        return () => {};
    }

    let pressedOutside = false;
    const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return (
            e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
        );
    };

    const onPointerDown = (e) => {
        pressedOutside = isOutside(e);
    };
    const onPointerUp = (e) => {
        if (pressedOutside && isOutside(e)) {
            pressedOutside = false;
            onClose();
        } else {
            pressedOutside = false;
        }
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);

    return () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
    };
}

/**
 * Return true if keyboard input is targeting an editable control or if any modal <dialog open> is active.
 * @param {EventTarget|Element|null} target
 * @returns {boolean}
 */
export function isEditableOrDialogTarget(target) {
    if (typeof document !== 'undefined' && document.querySelector?.('dialog[open]')) {
        return true;
    }
    if (!target) return false;
    const tag = target.tagName ? String(target.tagName).toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (target.isContentEditable) return true;
    if (typeof target.getAttribute === 'function') {
        const ce = target.getAttribute('contenteditable');
        if (ce === '' || ce === 'true') return true;
    }
    if (typeof target.closest === 'function' && target.closest('dialog[open]')) return true;
    return false;
}

/**
 * Bind an input event listener to a range slider.
 * @param {string} id - The slider element ID
 * @param {function(number): void} callback - Called with the parsed float value on input
 * @param {number} [decimals=1] - Decimal places for the auto-updated display element
 * @returns {HTMLElement|null} The slider element, or null if not found
 */
export function bindSlider(id, callback, decimals = 1) {
    const slider = document.getElementById(id);
    if (!slider) return null;

    const displayId = id.replace('ctrl', 'val');
    const display = document.getElementById(displayId);

    slider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        if (display) display.textContent = val.toFixed(decimals);
        callback(val);
    });

    return slider;
}

/**
 * Safely set textContent on an element by ID.
 * @param {string} id
 * @param {string} text
 */
export function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
}

/**
 * Clear all children from a container element.
 * @param {HTMLElement} container
 */
export const clearChildren = (container) => container.replaceChildren();
