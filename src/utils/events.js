const events = new EventTarget();
const listeners = new Map();

export const appEvents = {
    on(event, callback) {
        const wrapper = ({ detail }) => callback(...detail);
        if (!listeners.has(event)) listeners.set(event, new Map());
        listeners.get(event).set(callback, wrapper);
        events.addEventListener(event, wrapper);
    },

    off(event, callback) {
        const wrapper = listeners.get(event)?.get(callback);
        if (!wrapper) return;
        events.removeEventListener(event, wrapper);
        listeners.get(event).delete(callback);
    },

    emit(event, ...args) {
        events.dispatchEvent(new CustomEvent(event, { detail: args }));
    }
};
