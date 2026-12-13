// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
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

    it('re-enables Update button with zero unhandled rejections when updateSW(true) rejects', async () => {
        vi.useRealTimers();
        const unhandledRejections = [];
        const onUnhandledRejection = (reason) => {
            unhandledRejections.push(reason);
        };
        process.on('unhandledRejection', onUnhandledRejection);

        try {
            const updateSW = vi.fn(() => Promise.reject(new Error('SW update failed')));
            let capturedCallbacks = null;
            activePwa = initPwa({
                lang: 'en',
                embed: false,
                registerFn: (cbs) => {
                    capturedCallbacks = cbs;
                    return updateSW;
                }
            });

            capturedCallbacks.onNeedRefresh();
            const updateBtn = document.querySelector('[data-pwa-action="update"]');
            expect(updateBtn).not.toBeNull();
            expect(updateBtn.disabled).toBe(false);

            updateBtn.click();
            expect(updateSW).toHaveBeenCalledTimes(1);
            expect(updateSW).toHaveBeenCalledWith(true);
            expect(updateBtn.disabled).toBe(true);

            // Allow rejection microtasks and unhandledRejection check to settle
            await new Promise((r) => setTimeout(r, 15));

            expect(updateBtn.disabled).toBe(false);
            expect(unhandledRejections).toHaveLength(0);
        } finally {
            process.off('unhandledRejection', onUnhandledRejection);
        }
    });

    it('aligns injected PWA styles with DESIGN.md colors and radii', () => {
        let capturedCallbacks = null;
        activePwa = initPwa({
            lang: 'en',
            embed: false,
            registerFn: (cbs) => {
                capturedCallbacks = cbs;
                return vi.fn();
            }
        });

        capturedCallbacks.onNeedRefresh();

        const styleEl = document.getElementById('chromalab-pwa-styles');
        expect(styleEl).not.toBeNull();
        expect(styleEl.textContent).toContain('#eef0f6');
        expect(styleEl.textContent).toContain('#b8bfd1');
        expect(styleEl.textContent).not.toContain('#f2f2f5');
        expect(styleEl.textContent).not.toContain('#b2b2c2');
        expect(styleEl.textContent).toContain('border-radius: 16px');
        expect(styleEl.textContent).toContain('border-radius: 12px');
        expect(styleEl.textContent).not.toContain('border-radius: 14px');
    });
});

describe('Public PNG icons & OG image integrity and size budget', () => {
    const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    function inspectPng(relPath) {
        const fullPath = resolve(process.cwd(), relPath);
        expect(existsSync(fullPath), `${relPath} must exist`).toBe(true);
        const buf = readFileSync(fullPath);

        expect(buf.length).toBeGreaterThan(33);
        expect(buf.subarray(0, 8).equals(PNG_SIGNATURE), `${relPath} PNG magic bytes`).toBe(true);

        const ihdrLen = buf.readUInt32BE(8);
        const ihdrType = buf.subarray(12, 16).toString('ascii');
        expect(ihdrLen).toBe(13);
        expect(ihdrType).toBe('IHDR');

        const width = buf.readUInt32BE(16);
        const height = buf.readUInt32BE(20);
        const colorType = buf[25];

        const chunks = [];
        let offset = 8;
        while (offset + 12 <= buf.length) {
            const len = buf.readUInt32BE(offset);
            const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
            chunks.push(type);
            offset += 12 + len;
            if (type === 'IEND') break;
        }

        const hasAlpha = colorType === 4 || colorType === 6 || chunks.includes('tRNS');
        return {
            bytes: buf.length,
            width,
            height,
            colorType,
            hasAlpha,
            hasIend: chunks.includes('IEND')
        };
    }

    it('preserves valid PNG signatures, exact IHDR dimensions, and transparency on alpha icons', () => {
        const expected = [
            { path: 'public/icons/apple-touch-icon.png', width: 180, height: 180, alpha: false },
            { path: 'public/icons/icon-192.png', width: 192, height: 192, alpha: true },
            { path: 'public/icons/icon-512.png', width: 512, height: 512, alpha: true },
            { path: 'public/icons/icon-maskable-512.png', width: 512, height: 512, alpha: true },
            { path: 'public/og-image.png', width: 1200, height: 630, alpha: false }
        ];

        for (const spec of expected) {
            const info = inspectPng(spec.path);
            expect(info.hasIend, `${spec.path} should terminate with IEND`).toBe(true);
            expect(info.width, `${spec.path} width`).toBe(spec.width);
            expect(info.height, `${spec.path} height`).toBe(spec.height);
            if (spec.alpha) {
                expect(info.hasAlpha, `${spec.path} must preserve alpha/tRNS transparency`).toBe(
                    true
                );
            }
        }
    });

    it('keeps public/icons/*.png total under 85 kB and public/og-image.png under 75 kB', () => {
        const iconPaths = [
            'public/icons/apple-touch-icon.png',
            'public/icons/icon-192.png',
            'public/icons/icon-512.png',
            'public/icons/icon-maskable-512.png'
        ];
        const iconsTotalBytes = iconPaths.reduce(
            (sum, relPath) => sum + readFileSync(resolve(process.cwd(), relPath)).length,
            0
        );
        const ogBytes = readFileSync(resolve(process.cwd(), 'public/og-image.png')).length;

        expect(iconsTotalBytes).toBeLessThan(85_000);
        expect(ogBytes).toBeLessThan(75_000);
    });
});
