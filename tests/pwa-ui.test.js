// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { resolveAppUrl, buildLocalizedPageHref } from '../src/runtime.js';
import { initPwa, PWA_COPY } from '../src/pwa.js';

describe('src/runtime.js — resolveAppUrl & baseUrl-anchored buildLocalizedPageHref', () => {
    it('passes through http(s), protocol-relative, data:, and blob: URLs unchanged', () => {
        expect(resolveAppUrl('https://cdn.example.com/models/head.glb', '/chromalab/')).toBe(
            'https://cdn.example.com/models/head.glb'
        );
        expect(resolveAppUrl('http://cdn.example.com/models/head.glb', '/chromalab/')).toBe(
            'http://cdn.example.com/models/head.glb'
        );
        expect(resolveAppUrl('//cdn.example.com/models/head.glb', '/chromalab/')).toBe(
            '//cdn.example.com/models/head.glb'
        );
        expect(resolveAppUrl('data:image/webp;base64,UklGRh4AAABXRUJQ', '/chromalab/')).toBe(
            'data:image/webp;base64,UklGRh4AAABXRUJQ'
        );
        expect(resolveAppUrl('blob:https://example.com/uuid-1234', '/chromalab/')).toBe(
            'blob:https://example.com/uuid-1234'
        );
    });

    it('normalizes null/undefined/empty baseUrl to ./ and ensures single trailing slash', () => {
        expect(resolveAppUrl('./models/head.glb', null)).toBe('./models/head.glb');
        expect(resolveAppUrl('./models/head.glb', '')).toBe('./models/head.glb');
        expect(resolveAppUrl('./models/head.glb', '   ')).toBe('./models/head.glb');
        expect(resolveAppUrl('/models/head.glb', '/chromalab')).toBe('/chromalab/models/head.glb');
        expect(resolveAppUrl('./models/head.glb', '/chromalab/')).toBe(
            '/chromalab/models/head.glb'
        );
        expect(resolveAppUrl('./models/head.glb', '/chromalab///')).toBe(
            '/chromalab/models/head.glb'
        );
        expect(resolveAppUrl('./models/head.glb', '/')).toBe('/models/head.glb');
        expect(resolveAppUrl('', '/chromalab/')).toBe('/chromalab/');
        expect(resolveAppUrl('./', '/chromalab')).toBe('/chromalab/');
        expect(resolveAppUrl('/', null)).toBe('./');
        expect(resolveAppUrl('', '')).toBe('./');
    });

    it('anchors buildLocalizedPageHref when baseUrl option is supplied without breaking legacy calls', () => {
        // Legacy behavior (no baseUrl option)
        expect(buildLocalizedPageHref('apartment.html', 'en')).toBe('apartment.html?lang=en');
        expect(buildLocalizedPageHref('./', 'es')).toBe('./?lang=es');

        // Base-anchored behavior
        expect(buildLocalizedPageHref('apartment.html', 'en', { baseUrl: '/chromalab/' })).toBe(
            '/chromalab/apartment.html?lang=en'
        );
        expect(buildLocalizedPageHref('', 'es', { baseUrl: '/chromalab' })).toBe(
            '/chromalab/?lang=es'
        );
        expect(buildLocalizedPageHref('./?embed=1', 'en', { baseUrl: '/chromalab/' })).toBe(
            '/chromalab/?embed=1&lang=en'
        );
        expect(
            buildLocalizedPageHref('apartment.html?lesson=3&lang=es#view', 'en', {
                baseUrl: '/chromalab/'
            })
        ).toBe('/chromalab/apartment.html?lesson=3&lang=en#view');
    });
});

describe('src/pwa.js — localized update prompt, offline-ready & online/offline UX', () => {
    let activePwa = null;

    beforeEach(() => {
        document.body.innerHTML = '';
        document.head.innerHTML = '';
        document.documentElement.lang = 'es';
        vi.useFakeTimers();
    });

    afterEach(() => {
        activePwa?.destroy();
        activePwa = null;
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('maintains 100% ES/EN copy key parity', () => {
        expect(Object.keys(PWA_COPY.es).sort()).toEqual(Object.keys(PWA_COPY.en).sort());
        for (const lang of ['es', 'en']) {
            for (const value of Object.values(PWA_COPY[lang])) {
                expect(typeof value).toBe('string');
                expect(value.trim().length).toBeGreaterThan(0);
            }
        }
    });

    it('skips SW registration in embed mode even when registerFn is provided', () => {
        const registerFn = vi.fn();
        activePwa = initPwa({ lang: 'es', embed: true, registerFn });
        expect(registerFn).not.toHaveBeenCalled();
    });

    it('skips SW registration cleanly when navigator.serviceWorker is absent and no registerFn is injected', () => {
        expect(() => {
            activePwa = initPwa({ lang: 'es', embed: false });
        }).not.toThrow();
        expect(document.querySelector('[data-pwa-banner="update"]')).toBeNull();
    });

    it('renders accessible localized update banner on onNeedRefresh, wires updateSW(true) & dismiss, and updates live on setLanguage', async () => {
        const updateSW = vi.fn();
        let capturedCallbacks = null;
        const registerFn = vi.fn((cbs) => {
            capturedCallbacks = cbs;
            return updateSW;
        });

        activePwa = initPwa({ lang: 'es', embed: false, registerFn });
        expect(registerFn).toHaveBeenCalledTimes(1);

        capturedCallbacks.onNeedRefresh();

        const banner = document.querySelector('[data-pwa-banner="update"]');
        expect(banner).not.toBeNull();
        expect(banner.getAttribute('role')).toBe('status');
        expect(banner.getAttribute('aria-live')).toBe('polite');

        const updateBtn = banner.querySelector('[data-pwa-action="update"]');
        const dismissBtn = banner.querySelector('[data-pwa-action="dismiss"]');
        expect(updateBtn.textContent).toBe('Actualizar');
        expect(dismissBtn.textContent).toBe('Más tarde');

        // Stylesheet injected with 44px touch targets, safe-area positioning, brass focus ring, zero idle animations
        const styleEl = document.getElementById('chromalab-pwa-styles');
        expect(styleEl).not.toBeNull();
        expect(styleEl.textContent).toContain('44px');
        expect(styleEl.textContent).toContain('safe-area-inset-bottom');
        expect(styleEl.textContent).toContain('#e5b978');
        expect(styleEl.textContent).not.toContain('@keyframes');

        // Live language switch updates visible banner copy
        activePwa.setLanguage('en');
        expect(updateBtn.textContent).toBe('Update');
        expect(dismissBtn.textContent).toBe('Later');

        // MutationObserver also syncs when document.documentElement.lang changes
        document.documentElement.lang = 'es';
        await Promise.resolve();
        expect(updateBtn.textContent).toBe('Actualizar');
        expect(dismissBtn.textContent).toBe('Más tarde');

        // Clicking Update invokes updateSW(true)
        updateBtn.click();
        expect(updateSW).toHaveBeenCalledTimes(1);
        expect(updateSW).toHaveBeenCalledWith(true);

        // Clicking Later dismisses banner
        dismissBtn.click();
        expect(document.querySelector('[data-pwa-banner="update"]')).toBeNull();
    });

    it('shows brief auto-dismissing localized toast on onOfflineReady', () => {
        let capturedCallbacks = null;
        activePwa = initPwa({
            lang: 'es',
            embed: false,
            registerFn: (cbs) => {
                capturedCallbacks = cbs;
                return vi.fn();
            }
        });

        capturedCallbacks.onOfflineReady();

        const toast = document.querySelector('[data-pwa-toast="offline-ready"]');
        expect(toast).not.toBeNull();
        expect(toast.getAttribute('role')).toBe('status');
        expect(toast.getAttribute('aria-live')).toBe('polite');
        expect(toast.textContent).toContain('Listo para uso sin conexión');

        activePwa.setLanguage('en');
        expect(toast.textContent).toContain('Ready for offline use');

        // Auto-dismisses after timeout
        vi.advanceTimersByTime(5000);
        expect(document.querySelector('[data-pwa-toast="offline-ready"]')).toBeNull();
    });

    it('reacts to window offline/online events without calling requestAnimationFrame', () => {
        const rafSpy = vi.spyOn(window, 'requestAnimationFrame');

        activePwa = initPwa({
            lang: 'en',
            embed: false,
            registerFn: () => vi.fn()
        });

        window.dispatchEvent(new Event('offline'));
        const offlineToast = document.querySelector('[data-pwa-toast="offline"]');
        expect(offlineToast).not.toBeNull();
        expect(offlineToast.textContent).toContain('Offline');

        activePwa.setLanguage('es');
        expect(offlineToast.textContent).toContain('Sin conexión');

        window.dispatchEvent(new Event('online'));
        expect(document.querySelector('[data-pwa-toast="offline"]')).toBeNull();
        const onlineToast = document.querySelector('[data-pwa-toast="online"]');
        expect(onlineToast).not.toBeNull();
        expect(onlineToast.textContent).toContain('Conexión restablecida');

        vi.advanceTimersByTime(5000);
        expect(document.querySelector('[data-pwa-toast="online"]')).toBeNull();
        expect(rafSpy).not.toHaveBeenCalled();
    });

    it('destroy() removes mounted UI and detaches window online/offline listeners', () => {
        let capturedCallbacks = null;
        activePwa = initPwa({
            lang: 'es',
            embed: false,
            registerFn: (cbs) => {
                capturedCallbacks = cbs;
                return vi.fn();
            }
        });

        capturedCallbacks.onNeedRefresh();
        expect(document.querySelector('[data-pwa-banner="update"]')).not.toBeNull();

        activePwa.destroy();
        expect(document.querySelector('[data-pwa-root="true"]')).toBeNull();

        window.dispatchEvent(new Event('offline'));
        expect(document.querySelector('[data-pwa-toast="offline"]')).toBeNull();
    });

    it('main.js wires initPwa inside browser boot', () => {
        const mainSource = readFileSync(resolve(process.cwd(), 'main.js'), 'utf8');
        expect(mainSource).toContain("from './src/pwa.js'");
        expect(mainSource).toContain('initPwa(');
    });
});
