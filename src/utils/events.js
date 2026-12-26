const events = new EventTarget();
const listeners = new Map();

export const appEvents = {
    on(event, callback) {
        if (!listeners.has(event)) listeners.set(event, new Map());
        const eventMap = listeners.get(event);
        if (eventMap.has(callback)) return;
        const wrapper = ({ detail }) => callback(...detail);
        eventMap.set(callback, wrapper);
        events.addEventListener(event, wrapper);
    },

    off(event, callback) {
        const eventMap = listeners.get(event);
        const wrapper = eventMap?.get(callback);
        if (!wrapper) return;
        events.removeEventListener(event, wrapper);
        eventMap.delete(callback);
        if (eventMap.size === 0) {
            listeners.delete(event);
        }
    },

    emit(event, ...args) {
        events.dispatchEvent(new CustomEvent(event, { detail: args }));
    }
};
