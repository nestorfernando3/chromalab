import './pwa.css';
import { normalizeLanguage } from './runtime.js';
import { createElement } from './utils/dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEFAULT_AUTO_DISMISS_MS = 4500;
const DEFAULT_UPDATE_FALLBACK_MS = 4000;
const PRELOAD_RELOAD_GUARD_KEY = 'chromalab:pwa:preload-reload-at';

export const PWA_COPY = {
    es: {
        updateRegionAria: 'Actualización de la aplicación',
        updateTitle: 'Nueva versión disponible',
        updateBody: 'Actualiza para cargar las últimas mejoras de ChromaLab.',
        updateBodyOtherTab:
            'ChromaLab se actualizó en otra pestaña. Recarga cuando quieras aplicar los cambios.',
        updateBodyStaleChunk:
            'Hay una versión más reciente disponible. Recarga para cargar este módulo.',
        updateAction: 'Actualizar',
        reloadAction: 'Recargar',
        dismissAction: 'Más tarde',
        offlineReady: 'Listo para uso sin conexión',
        offlineNotice: 'Sin conexión · Modo local activo',
        onlineRestored: 'Conexión restablecida',
        closeAria: 'Cerrar aviso'
    },
    en: {
        updateRegionAria: 'Application update',
        updateTitle: 'New version available',
        updateBody: 'Update to load the latest ChromaLab improvements.',
        updateBodyOtherTab:
            'ChromaLab updated in another tab. Reload whenever you are ready to apply changes.',
        updateBodyStaleChunk: 'A newer version is available. Reload to load this module.',
        updateAction: 'Update',
        reloadAction: 'Reload',
        dismissAction: 'Later',
        offlineReady: 'Ready for offline use',
        offlineNotice: 'Offline · Local mode active',
        onlineRestored: 'Connection restored',
        closeAria: 'Dismiss notification'
    }
};

function getCopy(lang) {
    return PWA_COPY[normalizeLanguage(lang)] || PWA_COPY.es;
}

function createCloseIconSvg(doc) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    const line1 = doc.createElementNS(SVG_NS, 'line');
    line1.setAttribute('x1', '18');
    line1.setAttribute('y1', '6');
    line1.setAttribute('x2', '6');
    line1.setAttribute('y2', '18');

    const line2 = doc.createElementNS(SVG_NS, 'line');
    line2.setAttribute('x1', '6');
    line2.setAttribute('y1', '6');
    line2.setAttribute('x2', '18');
    line2.setAttribute('y2', '18');

    svg.append(line1, line2);
    return svg;
}

async function registerVirtualPwa(callbacks) {
    try {
        const mod = await import('virtual:pwa-register');
        if (typeof mod?.registerSW === 'function') {
            return mod.registerSW({
                immediate: true,
                ...callbacks
            });
        }
    } catch {
        // Safely ignore when virtual:pwa-register is unavailable (Node/test environments)
    }
    return null;
}

/**
 * Initialize PWA service worker registration (prompt update lifecycle), offline-ready toast,
 * and subtle window online/offline indicators. Self-contained so both Studio and Apartment
 * share it without pulling Studio localization or waking the 3D render loop.
 *
 * @param {Object} [options]
 * @param {string} [options.lang='es']
 * @param {boolean} [options.embed=false]
 * @param {Function} [options.registerFn]
 * @param {number} [options.autoDismissMs=4500]
 * @returns {{ setLanguage: (nextLang: string) => void, destroy: () => void }}
 */
export function initPwa({
    lang = 'es',
    embed = false,
    registerFn,
    reloadFn,
    autoDismissMs = DEFAULT_AUTO_DISMISS_MS,
    updateFallbackMs = DEFAULT_UPDATE_FALLBACK_MS
} = {}) {
    let currentLang = normalizeLanguage(lang);
    let destroyed = false;

    if (typeof document === 'undefined' || typeof window === 'undefined') {
        return {
            setLanguage(nextLang) {
                currentLang = normalizeLanguage(nextLang);
            },
            destroy() {
                destroyed = true;
            }
        };
    }

    let rootEl = null;
    let liveRegionEl = null;
    let announceFlip = false;
    let updateBannerEl = null;
    let updateBannerReason = 'refresh';
    let offlineReadyToastEl = null;
    let offlineToastEl = null;
    let onlineToastEl = null;
    let offlineReadyTimer = null;
    let onlineTimer = null;
    let updateFallbackTimer = null;
    let wasOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    let updateSW = null;
    let registrationPromise = null;
    let userRequestedUpdate = false;
    let previousFocusEl = null;

    function reloadPage() {
        if (typeof reloadFn === 'function') {
            reloadFn();
            return;
        }
        try {
            window.location?.reload?.();
        } catch {
            // Ignore reload restrictions in non-browser/sandboxed environments
        }
    }

    function writePreloadGuard() {
        try {
            window.sessionStorage?.setItem(PRELOAD_RELOAD_GUARD_KEY, String(Date.now()));
        } catch {
            // Ignore SecurityError / QuotaExceededError in sandboxed contexts
        }
    }

    function clearUpdateFallbackTimer() {
        if (updateFallbackTimer !== null) {
            clearTimeout(updateFallbackTimer);
            updateFallbackTimer = null;
        }
    }

    function capturePreviousFocus(candidate = document.activeElement) {
        if (
            candidate &&
            candidate !== document.body &&
            candidate !== document.documentElement &&
            typeof candidate.focus === 'function' &&
            (!rootEl || !rootEl.contains(candidate))
        ) {
            previousFocusEl = candidate;
        }
    }

    function restoreFocusIfInside(container) {
        if (!container || !container.contains(document.activeElement)) return;
        const target =
            previousFocusEl &&
            previousFocusEl.isConnected &&
            !previousFocusEl.disabled &&
            (!rootEl || !rootEl.contains(previousFocusEl))
                ? previousFocusEl
                : null;
        if (target) {
            try {
                target.focus();
                return;
            } catch {
                // Fall through to landmark fallback
            }
        }
        const fallback = document.querySelector(
            'header a[href], header button:not([disabled]), main [tabindex]:not([tabindex="-1"]), button:not([disabled])'
        );
        if (fallback && (!rootEl || !rootEl.contains(fallback))) {
            try {
                fallback.focus();
            } catch {
                // Ignore focus failures
            }
        }
    }

    function getRoot() {
        if (destroyed || !document.body) return null;
        if (!rootEl || !rootEl.isConnected) {
            rootEl = createElement('div', {
                className: 'chromalab-pwa-stack',
                'data-pwa-root': 'true'
            });
            rootEl.addEventListener('focusin', (event) => {
                if (event.relatedTarget) {
                    capturePreviousFocus(event.relatedTarget);
                }
            });
            liveRegionEl = createElement('div', {
                className: 'chromalab-pwa-sr-only',
                'data-pwa-live': 'true',
                role: 'status',
                'aria-live': 'polite',
                'aria-atomic': 'true'
            });
            rootEl.appendChild(liveRegionEl);
            document.body.appendChild(rootEl);
        } else if (!liveRegionEl || !liveRegionEl.isConnected) {
            liveRegionEl = createElement('div', {
                className: 'chromalab-pwa-sr-only',
                'data-pwa-live': 'true',
                role: 'status',
                'aria-live': 'polite',
                'aria-atomic': 'true'
            });
            rootEl.prepend(liveRegionEl);
        }
        return rootEl;
    }

    function announce(message) {
        if (destroyed || embed || !message) return;
        const root = getRoot();
        if (!root || !liveRegionEl) return;
        announceFlip = !announceFlip;
        liveRegionEl.textContent = announceFlip ? `${message}\u200B` : message;
    }

    function getBannerCopy(copy) {
        if (updateBannerReason === 'other-tab') {
            return { body: copy.updateBodyOtherTab, action: copy.reloadAction };
        }
        if (updateBannerReason === 'stale-chunk') {
            return { body: copy.updateBodyStaleChunk, action: copy.reloadAction };
        }
        return { body: copy.updateBody, action: copy.updateAction };
    }

    function removeUpdateBanner({ restoreFocus = false } = {}) {
        clearUpdateFallbackTimer();
        if (updateBannerEl) {
            if (restoreFocus) {
                restoreFocusIfInside(updateBannerEl);
            }
            updateBannerEl.remove();
            updateBannerEl = null;
        }
    }

    function removeOfflineReadyToast({ restoreFocus = false } = {}) {
        if (offlineReadyTimer !== null) {
            clearTimeout(offlineReadyTimer);
            offlineReadyTimer = null;
        }
        if (offlineReadyToastEl) {
            if (restoreFocus) {
                restoreFocusIfInside(offlineReadyToastEl);
            }
            offlineReadyToastEl.remove();
            offlineReadyToastEl = null;
        }
    }

    function removeOfflineToast({ restoreFocus = false } = {}) {
        if (offlineToastEl) {
            if (restoreFocus) {
                restoreFocusIfInside(offlineToastEl);
            }
            offlineToastEl.remove();
            offlineToastEl = null;
        }
    }

    function removeOnlineToast({ restoreFocus = false } = {}) {
        if (onlineTimer !== null) {
            clearTimeout(onlineTimer);
            onlineTimer = null;
        }
        if (onlineToastEl) {
            if (restoreFocus) {
                restoreFocusIfInside(onlineToastEl);
            }
            onlineToastEl.remove();
            onlineToastEl = null;
        }
    }

    function syncCopy() {
        const copy = getCopy(currentLang);
        if (updateBannerEl) {
            const { body, action } = getBannerCopy(copy);
            updateBannerEl.setAttribute('aria-label', copy.updateRegionAria);
            const titleEl = updateBannerEl.querySelector('[data-pwa-field="updateTitle"]');
            const bodyEl = updateBannerEl.querySelector('[data-pwa-field="updateBody"]');
            const updateBtn = updateBannerEl.querySelector('[data-pwa-action="update"]');
            const dismissBtn = updateBannerEl.querySelector('[data-pwa-action="dismiss"]');
            if (titleEl) titleEl.textContent = copy.updateTitle;
            if (bodyEl) bodyEl.textContent = body;
            if (updateBtn) updateBtn.textContent = action;
            if (dismissBtn) dismissBtn.textContent = copy.dismissAction;
        }
        if (offlineReadyToastEl) {
            const labelEl = offlineReadyToastEl.querySelector('[data-pwa-field="offlineReady"]');
            const closeBtn = offlineReadyToastEl.querySelector('[data-pwa-action="close-toast"]');
            if (labelEl) labelEl.textContent = copy.offlineReady;
            if (closeBtn) closeBtn.setAttribute('aria-label', copy.closeAria);
        }
        if (offlineToastEl) {
            const labelEl = offlineToastEl.querySelector('[data-pwa-field="offlineNotice"]');
            const closeBtn = offlineToastEl.querySelector('[data-pwa-action="close-toast"]');
            if (labelEl) labelEl.textContent = copy.offlineNotice;
            if (closeBtn) closeBtn.setAttribute('aria-label', copy.closeAria);
        }
        if (onlineToastEl) {
            const labelEl = onlineToastEl.querySelector('[data-pwa-field="onlineRestored"]');
            const closeBtn = onlineToastEl.querySelector('[data-pwa-action="close-toast"]');
            if (labelEl) labelEl.textContent = copy.onlineRestored;
            if (closeBtn) closeBtn.setAttribute('aria-label', copy.closeAria);
        }
    }

    function triggerSwUpdate(updateBtn) {
        if (typeof updateSW !== 'function') {
            updateBtn.disabled = false;
            return;
        }
        userRequestedUpdate = true;
        updateBtn.disabled = true;
        clearUpdateFallbackTimer();
        updateFallbackTimer = setTimeout(() => {
            updateFallbackTimer = null;
            userRequestedUpdate = false;
            if (!destroyed && updateBtn.isConnected) {
                updateBtn.disabled = false;
            }
        }, updateFallbackMs);

        try {
            Promise.resolve(updateSW(true)).catch(() => {
                clearUpdateFallbackTimer();
                userRequestedUpdate = false;
                if (!destroyed && updateBtn.isConnected) {
                    updateBtn.disabled = false;
                }
            });
        } catch {
            clearUpdateFallbackTimer();
            userRequestedUpdate = false;
            if (!destroyed && updateBtn.isConnected) {
                updateBtn.disabled = false;
            }
        }
    }

    function showUpdateBanner(reason = 'refresh') {
        if (destroyed || embed) return;
        updateBannerReason = reason;
        const copy = getCopy(currentLang);
        const { body, action } = getBannerCopy(copy);

        if (updateBannerEl && updateBannerEl.isConnected) {
            const updateBtn = updateBannerEl.querySelector('[data-pwa-action="update"]');
            if (updateBtn && (reason === 'other-tab' || reason === 'stale-chunk')) {
                updateBtn.disabled = false;
            }
            syncCopy();
            announce(`${copy.updateTitle}. ${body}`);
            return;
        }

        capturePreviousFocus();
        const root = getRoot();
        if (!root) return;

        const titleEl = createElement(
            'strong',
            { className: 'chromalab-pwa-title', 'data-pwa-field': 'updateTitle' },
            [copy.updateTitle]
        );
        const bodyEl = createElement(
            'p',
            { className: 'chromalab-pwa-body', 'data-pwa-field': 'updateBody' },
            [body]
        );

        const updateBtn = createElement(
            'button',
            {
                type: 'button',
                className: 'chromalab-pwa-btn chromalab-pwa-btn-primary',
                'data-pwa-action': 'update'
            },
            [action]
        );
        updateBtn.addEventListener('click', () => {
            if (updateBannerReason === 'other-tab') {
                reloadPage();
                return;
            }
            if (updateBannerReason === 'stale-chunk') {
                writePreloadGuard();
                reloadPage();
                return;
            }
            if (typeof updateSW === 'function') {
                triggerSwUpdate(updateBtn);
                return;
            }
            if (registrationPromise) {
                updateBtn.disabled = true;
                clearUpdateFallbackTimer();
                updateFallbackTimer = setTimeout(() => {
                    updateFallbackTimer = null;
                    if (!destroyed && updateBtn.isConnected) {
                        updateBtn.disabled = false;
                    }
                }, updateFallbackMs);
                registrationPromise.finally(() => {
                    if (destroyed || !updateBtn.isConnected) return;
                    if (typeof updateSW === 'function') {
                        triggerSwUpdate(updateBtn);
                    } else {
                        clearUpdateFallbackTimer();
                        updateBtn.disabled = false;
                    }
                });
                return;
            }
            // updateSW is null and no registration is pending: never lock disabled
            updateBtn.disabled = false;
        });

        const dismissBtn = createElement(
            'button',
            {
                type: 'button',
                className: 'chromalab-pwa-btn chromalab-pwa-btn-secondary',
                'data-pwa-action': 'dismiss'
            },
            [copy.dismissAction]
        );
        dismissBtn.addEventListener('click', () => removeUpdateBanner({ restoreFocus: true }));

        updateBannerEl = createElement(
            'div',
            {
                className: 'chromalab-pwa-banner',
                'data-pwa-banner': 'update',
                role: 'region',
                'aria-label': copy.updateRegionAria
            },
            [
                createElement('div', { className: 'chromalab-pwa-banner-text' }, [titleEl, bodyEl]),
                createElement('div', { className: 'chromalab-pwa-actions' }, [
                    dismissBtn,
                    updateBtn
                ])
            ]
        );
        updateBannerEl.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                removeUpdateBanner({ restoreFocus: true });
            }
        });

        root.appendChild(updateBannerEl);
        announce(`${copy.updateTitle}. ${body}`);
    }

    function createToast({ kind, field, text, extraClass = '', onClose }) {
        const copy = getCopy(currentLang);
        const closeBtn = createElement(
            'button',
            {
                type: 'button',
                className: 'chromalab-pwa-close',
                'data-pwa-action': 'close-toast',
                'aria-label': copy.closeAria
            },
            [createCloseIconSvg(document)]
        );
        closeBtn.addEventListener('click', () => onClose({ restoreFocus: true }));

        const content = createElement('div', { className: 'chromalab-pwa-toast-content' }, [
            createElement('span', { className: 'chromalab-pwa-dot', 'aria-hidden': 'true' }),
            createElement('span', { 'data-pwa-field': field }, [text])
        ]);

        const toastEl = createElement(
            'div',
            {
                className: `chromalab-pwa-toast${extraClass ? ` ${extraClass}` : ''}`,
                'data-pwa-toast': kind,
                role: 'status',
                'aria-live': 'polite'
            },
            [content, closeBtn]
        );
        toastEl.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                onClose({ restoreFocus: true });
            }
        });
        return toastEl;
    }

    function showOfflineReadyToast() {
        if (destroyed || embed) return;
        capturePreviousFocus();
        const root = getRoot();
        if (!root) return;

        removeOfflineReadyToast();
        const copy = getCopy(currentLang);
        offlineReadyToastEl = createToast({
            kind: 'offline-ready',
            field: 'offlineReady',
            text: copy.offlineReady,
            onClose: removeOfflineReadyToast
        });
        root.appendChild(offlineReadyToastEl);
        announce(copy.offlineReady);
        offlineReadyTimer = setTimeout(() => removeOfflineReadyToast(), autoDismissMs);
    }

    function showOfflineToast() {
        if (destroyed || embed) return;
        capturePreviousFocus();
        const root = getRoot();
        if (!root) return;

        removeOnlineToast();
        if (offlineToastEl && offlineToastEl.isConnected) {
            syncCopy();
            return;
        }
        const copy = getCopy(currentLang);
        offlineToastEl = createToast({
            kind: 'offline',
            field: 'offlineNotice',
            text: copy.offlineNotice,
            extraClass: 'chromalab-pwa-toast-offline',
            onClose: removeOfflineToast
        });
        root.appendChild(offlineToastEl);
        announce(copy.offlineNotice);
    }

    function showOnlineRestoredToast() {
        if (destroyed || embed) return;
        capturePreviousFocus();
        const root = getRoot();
        if (!root) return;

        removeOnlineToast();
        const copy = getCopy(currentLang);
        onlineToastEl = createToast({
            kind: 'online',
            field: 'onlineRestored',
            text: copy.onlineRestored,
            extraClass: 'chromalab-pwa-toast-online',
            onClose: removeOnlineToast
        });
        root.appendChild(onlineToastEl);
        announce(copy.onlineRestored);
        onlineTimer = setTimeout(() => removeOnlineToast(), autoDismissMs);
    }

    const handleOffline = () => {
        wasOffline = true;
        showOfflineToast();
    };

    const handleOnline = () => {
        const hadBeenOffline = wasOffline || Boolean(offlineToastEl);
        wasOffline = false;
        removeOfflineToast();
        if (hadBeenOffline) {
            showOnlineRestoredToast();
        }
    };

    const handlePreloadError = (event) => {
        if (destroyed || embed) return;
        event?.preventDefault?.();
        // Never auto-reload in a loop; always surface a non-destructive reload prompt
        // so unsaved work is preserved until the user confirms.
        showUpdateBanner('stale-chunk');
    };

    let langObserver = null;
    if (!embed) {
        // Pre-mount persistent live region so screen readers observe announcements reliably
        getRoot();

        window.addEventListener('offline', handleOffline);
        window.addEventListener('online', handleOnline);
        window.addEventListener('vite:preloadError', handlePreloadError);

        if (wasOffline) {
            showOfflineToast();
        }

        if (typeof MutationObserver === 'function' && document.documentElement) {
            langObserver = new MutationObserver(() => {
                if (destroyed) return;
                const docLang = document.documentElement?.lang;
                if (docLang) {
                    setLanguage(docLang);
                }
            });
            langObserver.observe(document.documentElement, {
                attributes: true,
                attributeFilter: ['lang']
            });
        }

        const hasInjectedRegister = typeof registerFn === 'function';
        const hasNativeSw =
            typeof navigator !== 'undefined' &&
            'serviceWorker' in navigator &&
            Boolean(navigator.serviceWorker);

        if (hasInjectedRegister || hasNativeSw) {
            const register = hasInjectedRegister ? registerFn : registerVirtualPwa;
            const callbacks = {
                immediate: true,
                onNeedRefresh: () => showUpdateBanner('refresh'),
                onNeedReload: () => {
                    if (destroyed || embed) return;
                    clearUpdateFallbackTimer();
                    if (userRequestedUpdate) {
                        userRequestedUpdate = false;
                        reloadPage();
                        return;
                    }
                    showUpdateBanner('other-tab');
                },
                onOfflineReady: showOfflineReadyToast
            };

            try {
                const result = register(callbacks);
                if (typeof result === 'function') {
                    updateSW = result;
                } else if (result && typeof result.then === 'function') {
                    registrationPromise = result
                        .then((fn) => {
                            if (!destroyed && typeof fn === 'function') {
                                updateSW = fn;
                            }
                        })
                        .catch(() => {})
                        .finally(() => {
                            registrationPromise = null;
                        });
                }
            } catch {
                // Keep app boot resilient even if SW registration throws
            }
        }
    }

    function setLanguage(nextLang) {
        const normalized = normalizeLanguage(nextLang);
        if (normalized === currentLang) return;
        currentLang = normalized;
        syncCopy();
    }

    function destroy() {
        if (destroyed) return;
        destroyed = true;
        clearUpdateFallbackTimer();
        userRequestedUpdate = false;
        registrationPromise = null;
        window.removeEventListener('offline', handleOffline);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('vite:preloadError', handlePreloadError);
        langObserver?.disconnect();
        langObserver = null;
        removeOfflineReadyToast();
        removeOnlineToast();
        removeOfflineToast();
        removeUpdateBanner();
        liveRegionEl = null;
        previousFocusEl = null;
        if (rootEl) {
            rootEl.remove();
            rootEl = null;
        }
    }

    return {
        setLanguage,
        destroy
    };
}
