import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { globSync } from 'glob';
import viteConfigExport, {
    createSiteUrlHtmlPlugin,
    manualChunks,
    normalizeSiteUrl,
    pwaOptions
} from '../vite.config.js';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

describe('Vite manualChunks strategy', () => {
    it('wires manualChunks into build.rollupOptions.output', () => {
        const resolved = viteConfigExport({
            command: 'build',
            mode: 'production',
            isPreview: false
        });

        expect(resolved.build?.target).toBe('es2022');
        expect(resolved.build?.chunkSizeWarningLimit).toBe(600);
        expect(resolved.build?.rollupOptions?.output?.manualChunks).toBeTypeOf('function');
        expect(resolved.build?.rollupOptions?.input).toEqual({
            main: resolve(ROOT_DIR, 'index.html'),
            studio: resolve(ROOT_DIR, 'studio.html'),
            apartment: resolve(ROOT_DIR, 'apartment.html')
        });
    });

    it('normalizes VITE_SITE_URL and replaces %VITE_SITE_URL% placeholders in HTML', () => {
        expect(normalizeSiteUrl(undefined)).toBe('https://nestorfernando3.github.io');
        expect(normalizeSiteUrl('   ')).toBe('https://nestorfernando3.github.io');
        expect(normalizeSiteUrl('https://chromalab.example.org///')).toBe(
            'https://chromalab.example.org'
        );

        const defaultPlugin = createSiteUrlHtmlPlugin(undefined);
        expect(defaultPlugin.config?.()).toEqual({
            define: {
                'import.meta.env.VITE_SITE_URL': JSON.stringify('https://nestorfernando3.github.io')
            }
        });
        expect(
            defaultPlugin.transformIndexHtml(
                '<meta property="og:image" content="%VITE_SITE_URL%%BASE_URL%og-image.png" />'
            )
        ).toBe(
            '<meta property="og:image" content="https://nestorfernando3.github.io%BASE_URL%og-image.png" />'
        );

        const customPlugin = createSiteUrlHtmlPlugin('https://lab.example.org/');
        expect(customPlugin.config?.()).toEqual({
            define: {
                'import.meta.env.VITE_SITE_URL': JSON.stringify('https://lab.example.org')
            }
        });
        expect(
            customPlugin.transformIndexHtml(
                '<link rel="canonical" href="%VITE_SITE_URL%%BASE_URL%" />'
            )
        ).toBe('<link rel="canonical" href="https://lab.example.org%BASE_URL%" />');

        const prevSite = process.env.VITE_SITE_URL;
        try {
            process.env.VITE_SITE_URL = 'https://custom.example.org/';
            const resolved = viteConfigExport({
                command: 'build',
                mode: 'production',
                isPreview: false
            });
            const htmlPlugin = resolved.plugins.find(
                (p) => p && !Array.isArray(p) && p.name === 'chromalab-site-url-html'
            );
            expect(htmlPlugin).toBeDefined();
            expect(htmlPlugin.transformIndexHtml('%VITE_SITE_URL%/x')).toBe(
                'https://custom.example.org/x'
            );
        } finally {
            if (prevSite === undefined) delete process.env.VITE_SITE_URL;
            else process.env.VITE_SITE_URL = prevSite;
        }
    });

    it('isolates three.js core, studio-only JSM, and @google/genai into dedicated vendor chunks', () => {
        expect(manualChunks('/workspace/node_modules/three/build/three.module.js')).toBe(
            'vendor-three'
        );
        expect(manualChunks('C:\\workspace\\node_modules\\three\\build\\three.core.js')).toBe(
            'vendor-three'
        );
        expect(
            manualChunks('/workspace/node_modules/three/examples/jsm/controls/OrbitControls.js')
        ).toBe('vendor-three-studio');
        expect(
            manualChunks(
                'C:\\workspace\\node_modules\\three\\examples\\jsm\\controls\\OrbitControls.js'
            )
        ).toBe('vendor-three-studio');
        expect(
            manualChunks('/workspace/node_modules/three/examples/jsm/loaders/GLTFLoader.js')
        ).toBe('vendor-three-studio');
        expect(
            manualChunks(
                '/workspace/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js'
            )
        ).toBe('vendor-three-studio');
        expect(
            manualChunks('/workspace/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js')
        ).toBe('vendor-three-studio');
        expect(
            manualChunks(
                'C:\\workspace\\node_modules\\three\\examples\\jsm\\utils\\BufferGeometryUtils.js'
            )
        ).toBe('vendor-three-studio');
        expect(manualChunks('/workspace/node_modules/@google/genai/dist/web/index.mjs')).toBe(
            'vendor-genai'
        );
        expect(
            manualChunks('C:\\workspace\\node_modules\\@google\\genai\\dist\\web\\index.mjs')
        ).toBe('vendor-genai');
    });

    it('normalizes VITE_BASE to always end with a trailing slash for build and preview', () => {
        const prevBase = process.env.VITE_BASE;
        try {
            delete process.env.VITE_BASE;
            expect(
                viteConfigExport({ command: 'build', mode: 'production', isPreview: false }).base
            ).toBe('/chromalab/');

            process.env.VITE_BASE = '/chromalab';
            expect(
                viteConfigExport({ command: 'build', mode: 'production', isPreview: false }).base
            ).toBe('/chromalab/');

            process.env.VITE_BASE = '/custom/app';
            expect(
                viteConfigExport({ command: 'serve', mode: 'production', isPreview: true }).base
            ).toBe('/custom/app/');

            process.env.VITE_BASE = '/';
            expect(
                viteConfigExport({ command: 'build', mode: 'production', isPreview: false }).base
            ).toBe('/');

            process.env.VITE_BASE = '   ';
            expect(
                viteConfigExport({ command: 'build', mode: 'production', isPreview: false }).base
            ).toBe('/chromalab/');
        } finally {
            if (prevBase === undefined) delete process.env.VITE_BASE;
            else process.env.VITE_BASE = prevBase;
        }
    });

    it('keeps lazy RectAreaLight modules out of eager vendor-three, names shared app modules shared-core, and leaves entry-specific code unpinned', () => {
        expect(
            manualChunks(
                '/workspace/node_modules/three/examples/jsm/lights/RectAreaLightUniformsLib.js'
            )
        ).not.toBe('vendor-three');
        expect(
            manualChunks(
                '/workspace/node_modules/three/examples/jsm/lights/RectAreaLightTexturesLib.js'
            )
        ).not.toBe('vendor-three');
        expect(
            manualChunks(
                '/workspace/node_modules/three/examples/jsm/helpers/RectAreaLightHelper.js'
            )
        ).not.toBe('vendor-three');

        const sharedModules = [
            'src/presets.js',
            'src/lighting-core.js',
            'src/runtime.js',
            'src/utils/cvd.js',
            'src/utils/math.js',
            'src/utils/dom.js',
            'src/utils/color-core.js'
        ];
        for (const rel of sharedModules) {
            expect(manualChunks(`/workspace/${rel}`), `POSIX ${rel}`).toBe('shared-core');
            expect(manualChunks(`C:\\workspace\\${rel.replace(/\//g, '\\')}`), `Win32 ${rel}`).toBe(
                'shared-core'
            );
        }

        expect(manualChunks('/workspace/src/lighting.js')).toBeUndefined();
        expect(manualChunks('/workspace/src/utils/color.js')).toBeUndefined();
        expect(manualChunks('/workspace/main.js')).toBeUndefined();
    });
});

describe('PWA precache diet & zero-duplicate configuration', () => {
    it('removes includeAssets and includeManifestIcons overlap with workbox.globPatterns', () => {
        expect(pwaOptions.includeAssets ?? []).toEqual([]);
        expect(pwaOptions.includeManifestIcons).toBe(false);
    });

    it('tightens maximumFileSizeToCacheInBytes to 2 MiB', () => {
        expect(pwaOptions.workbox.maximumFileSizeToCacheInBytes).toBe(2 * 1024 * 1024);
    });

    it('anchors root SW ignores and excludes vendor-genai, lazy rect-light, og-image.png, legacy manifest.json, and manifest.webmanifest from glob precache', () => {
        const ignores = pwaOptions.workbox.globIgnores;
        expect(ignores).toContain('sw.js');
        expect(ignores).toContain('workbox-*.js');
        expect(ignores).not.toContain('**/sw.js');
        expect(ignores).not.toContain('**/workbox-*.js');
        expect(ignores).toContain('**/vendor-genai-*.js');
        expect(ignores).toContain('**/AiTutorGemini-*.js');
        expect(ignores).toContain('**/vendor-three-rect-light-*.js');
        expect(ignores).toContain('**/og-image.png');
        expect(ignores).toContain('**/manifest.json');
        expect(ignores).toContain('**/manifest.webmanifest');
    });

    it('enforces exact Workbox precache inclusion/exclusion policy across app, vendor, and root SW files', async () => {
        const fixtureDir = mkdtempSync(join(tmpdir(), 'chromalab-pwa-glob-'));
        const touch = (relPath) => {
            const fullPath = join(fixtureDir, relPath);
            mkdirSync(dirname(fullPath), { recursive: true });
            writeFileSync(fullPath, '// fixture');
        };

        const expectedIncluded = [
            'index.html',
            'studio.html',
            'apartment.html',
            'models/head.glb',
            'icons/icon-192.png',
            'icons/apple-touch-icon.png',
            'assets/workbox-window.prod.es5-BBnX5xw4.js',
            'assets/shared-core-A1b2C3d4.js',
            'assets/vendor-three-studio-BuHaCJfY.js',
            'assets/pwa-DJ9GnLWW.js',
            'assets/unity-bridge-ByaPLPGC.js',
            'assets/PracticeExporter-CgK60k7f.js',
            'assets/AiTutor-Cloyby-m.js'
        ];
        const expectedExcluded = [
            'sw.js',
            'workbox-54d0af47.js',
            'assets/vendor-genai-DeadBeef.js',
            'assets/AiTutorGemini-CafeBabe.js',
            'assets/vendor-three-rect-light-D9kvD43G.js',
            'og-image.png',
            'manifest.json',
            'manifest.webmanifest',
            'models/croissant.glb',
            'textures/apartment/floor_albedo.webp',
            'thumbnails/models/head.webp'
        ];

        try {
            for (const f of [...expectedIncluded, ...expectedExcluded]) {
                touch(f);
            }
            const matched = new Set();
            for (const pattern of pwaOptions.workbox.globPatterns) {
                for (const file of globSync(pattern, {
                    cwd: fixtureDir,
                    ignore: pwaOptions.workbox.globIgnores,
                    nodir: true
                })) {
                    matched.add(file.replace(/\\/g, '/'));
                }
            }
            const urls = [...matched];

            for (const inc of expectedIncluded) {
                expect(urls, `Expected ${inc} to be precached`).toContain(inc);
            }
            for (const exc of expectedExcluded) {
                expect(urls, `Expected ${exc} to be excluded from precache`).not.toContain(exc);
            }
            expect(new Set(urls).size).toBe(urls.length);
        } finally {
            rmSync(fixtureDir, { recursive: true, force: true });
        }
    });

    it('precaches core app shell and default head.glb without duplicating manifest.webmanifest or eagerly globbing secondary media', () => {
        const patterns = pwaOptions.workbox.globPatterns;
        const joined = patterns.join(' ');

        expect(joined).toContain('html');
        expect(joined).toContain('js');
        expect(joined).toContain('css');
        // vite-plugin-pwa injects manifest.webmanifest via additionalManifestEntries;
        // globPatterns must NOT also match it or Workbox emits duplicate precache URLs.
        expect(joined).not.toContain('webmanifest');
        expect(patterns).toContain('models/head.glb');
        expect(patterns.some((p) => p.includes('icons/'))).toBe(true);

        // Must NOT wildcard-precache all glb/webp/png files
        expect(patterns.some((p) => /\bglb\b/.test(p) && !p.includes('head.glb'))).toBe(false);
        expect(patterns.some((p) => /\bwebp\b/.test(p))).toBe(false);
        expect(patterns.some((p) => p.includes('thumbnails'))).toBe(false);
    });

    it('configures CacheFirst + expiration runtimeCaching for secondary GLBs, thumbnails, and apartment textures', () => {
        const rules = pwaOptions.workbox.runtimeCaching;
        expect(Array.isArray(rules)).toBe(true);

        const matchRule = (url) =>
            rules.find((rule) =>
                rule.urlPattern instanceof RegExp
                    ? rule.urlPattern.test(url)
                    : rule.urlPattern({ url: new URL(url, 'https://example.test') })
            );

        const samples = [
            '/chromalab/models/croissant.glb',
            '/models/marble_bust.glb',
            '/chromalab/thumbnails/models/croissant.png',
            '/thumbnails/models/head.webp',
            '/chromalab/textures/apartment/floor_albedo.webp',
            '/chromalab/assets/vendor-three-rect-light-D9kvD43G.js'
        ];

        for (const sample of samples) {
            const rule = matchRule(sample);
            expect(rule, `Expected runtimeCaching rule for ${sample}`).toBeDefined();
            expect(rule.handler).toBe('CacheFirst');
            expect(rule.options?.cacheName).toBeTruthy();
            expect(rule.options?.expiration?.maxEntries).toBeGreaterThan(0);
            expect(rule.options?.expiration?.maxAgeSeconds).toBeGreaterThan(0);
            expect(rule.options?.cacheableResponse?.statuses).toEqual([200]);
        }

        // Zero runtimeCaching entries may allow opaque status 0
        for (const rule of rules) {
            const statuses = rule.options?.cacheableResponse?.statuses;
            expect(statuses, `Rule ${rule.options?.cacheName} must define statuses`).toEqual([200]);
            expect(statuses).not.toContain(0);
        }
    });
});

describe('PWA offline query params & manifest metadata', () => {
    it('ignores runtime query params (utm_*, fbclid, lang, lesson, embed) during SW precache matching', () => {
        const patterns = pwaOptions.workbox.ignoreURLParametersMatching;
        expect(Array.isArray(patterns)).toBe(true);

        const matchesAny = (param) => patterns.some((re) => re.test(param));

        expect(matchesAny('utm_source')).toBe(true);
        expect(matchesAny('fbclid')).toBe(true);
        expect(matchesAny('lang')).toBe(true);
        expect(matchesAny('lesson')).toBe(true);
        expect(matchesAny('embed')).toBe(true);
        expect(matchesAny('unrelatedParam')).toBe(false);
    });

    it('aligns manifest id, lang, theme_color, categories, and shortcuts with DESIGN.md and index.html', () => {
        const { manifest } = pwaOptions;
        expect(manifest.id).toBe('./');
        expect(manifest.lang).toBe('es');
        expect(manifest.theme_color).toBe('#0F0F12');
        expect(manifest.background_color).toBe('#0F0F12');
        expect(manifest.start_url).toBe('./');
        expect(manifest.scope).toBe('./');
        expect(manifest.categories).toEqual(['education', 'graphics', 'utilities']);
        expect(Array.isArray(manifest.shortcuts)).toBe(true);
        expect(manifest.shortcuts.map((s) => s.url)).toEqual(['./', './studio.html']);
    });

    it('declares strict CSP style-src self (without unsafe-inline) and worker-src self on all HTML entrypoints', () => {
        for (const page of ['index.html', 'studio.html', 'apartment.html']) {
            const html = readFileSync(resolve(ROOT_DIR, page), 'utf8');
            const match = html.match(
                /http-equiv="Content-Security-Policy"[\s\S]*?content="([^"]+)"/i
            );
            expect(match, `${page} must define CSP meta tag`).not.toBeNull();
            const csp = match[1];
            const styleSrcMatch = csp.match(/(?:^|;\s*)style-src\s+([^;]+)/i);
            expect(styleSrcMatch, `${page} must define style-src directive`).not.toBeNull();
            expect(styleSrcMatch[1].trim()).toBe("'self'");
            expect(styleSrcMatch[1]).not.toContain("'unsafe-inline'");
            expect(csp).not.toContain("'unsafe-inline'");
            expect(csp).toMatch(/(?:^|;\s*)worker-src\s+'self'(?:\s*;|\s*$)/i);
        }
    });

    it('removes dead legacy public/manifest.json', () => {
        expect(existsSync(resolve(ROOT_DIR, 'public/manifest.json'))).toBe(false);
    });
});

describe('PWA update prompt lifecycle & MPA offline navigation fallbacks', () => {
    it('uses prompt registerType with auto injectRegister so entrypoints control SW updates', () => {
        expect(pwaOptions.registerType).toBe('prompt');
        expect(pwaOptions.injectRegister).toBe('auto');
    });

    it('configures navigateFallback to index.html while denying /apartment and static assets', () => {
        expect(pwaOptions.workbox.navigateFallback).toBe('index.html');
        const denylist = pwaOptions.workbox.navigateFallbackDenylist;
        expect(Array.isArray(denylist)).toBe(true);
        expect(denylist.length).toBeGreaterThanOrEqual(3);

        const isDenied = (pathname) => denylist.some((re) => re.test(pathname));

        // Clean & .html studio and apartment URLs (with or without query params) must NOT be hijacked to index.html
        expect(isDenied('/chromalab/studio')).toBe(true);
        expect(isDenied('/chromalab/studio/')).toBe(true);
        expect(isDenied('/chromalab/studio.html')).toBe(true);
        expect(isDenied('/chromalab/studio.html?lang=en')).toBe(true);
        expect(isDenied('/chromalab/apartment')).toBe(true);
        expect(isDenied('/chromalab/apartment/')).toBe(true);
        expect(isDenied('/chromalab/apartment.html')).toBe(true);
        expect(isDenied('/chromalab/apartment.html?ref=1')).toBe(true);
        expect(isDenied('/chromalab/apartment?lang=en')).toBe(true);
        expect(isDenied('/apartment')).toBe(true);
        expect(isDenied('/apartment/')).toBe(true);
        expect(isDenied('/apartment.html?ref=1')).toBe(true);

        // Static directories and asset extensions must NOT fall back to index.html
        expect(isDenied('/chromalab/assets/main-abc.js')).toBe(true);
        expect(isDenied('/chromalab/models/head.glb')).toBe(true);
        expect(isDenied('/chromalab/textures/apartment/floor.webp')).toBe(true);
        expect(isDenied('/chromalab/thumbnails/models/head.webp')).toBe(true);
        expect(isDenied('/chromalab/icons/icon-192.png')).toBe(true);
        expect(isDenied('/chromalab/manifest.webmanifest')).toBe(true);
        expect(isDenied('/chromalab/fonts/inter.woff2')).toBe(true);

        // Unknown in-scope SPA/MPA paths should fall back to index.html
        expect(isDenied('/chromalab/')).toBe(false);
        expect(isDenied('/chromalab/lesson/2')).toBe(false);
        expect(isDenied('/chromalab/unknown-route')).toBe(false);
    });

    it('adds a same-origin bounded NetworkFirst runtimeCaching navigation route for /apartment and /apartment.html with apartment.html precacheFallback', () => {
        const prevSelf = globalThis.self;
        globalThis.self = { location: { origin: 'https://example.test' } };
        try {
            const rules = pwaOptions.workbox.runtimeCaching;
            const aptRule = rules.find(
                (rule) =>
                    typeof rule.urlPattern === 'function' &&
                    rule.urlPattern({
                        request: { mode: 'navigate' },
                        url: new URL('https://example.test/chromalab/apartment')
                    })
            );

            expect(aptRule).toBeDefined();
            expect(aptRule.handler).toBe('NetworkFirst');
            expect(aptRule.options?.cacheName).toBe('chromalab-apartment-nav');
            expect(aptRule.options?.networkTimeoutSeconds).toBe(3);
            expect(aptRule.options?.expiration).toEqual({
                maxEntries: 5,
                maxAgeSeconds: 60 * 60 * 24 * 7
            });
            expect(aptRule.options?.cacheableResponse).toEqual({ statuses: [200] });
            expect(aptRule.options?.precacheFallback).toEqual({ fallbackURL: 'apartment.html' });

            // Matches /apartment/, /apartment.html, and query-param variants like ?ref=1
            expect(
                aptRule.urlPattern({
                    request: { mode: 'navigate' },
                    url: new URL('https://example.test/chromalab/apartment/')
                })
            ).toBe(true);
            expect(
                aptRule.urlPattern({
                    request: { mode: 'navigate' },
                    url: new URL('https://example.test/chromalab/apartment.html')
                })
            ).toBe(true);
            expect(
                aptRule.urlPattern({
                    request: { mode: 'navigate' },
                    url: new URL('https://example.test/chromalab/apartment.html?ref=1')
                })
            ).toBe(true);
            expect(
                aptRule.urlPattern({
                    request: { mode: 'navigate' },
                    url: new URL('https://example.test/apartment?lang=en')
                })
            ).toBe(true);

            // Rejects cross-origin navigations, non-navigate requests, and root navigations
            expect(
                aptRule.urlPattern({
                    request: { mode: 'navigate' },
                    url: new URL('https://other-origin.test/chromalab/apartment.html?ref=1')
                })
            ).toBe(false);
            expect(
                aptRule.urlPattern({
                    request: { mode: 'cors' },
                    url: new URL('https://example.test/chromalab/apartment')
                })
            ).toBe(false);
            expect(
                aptRule.urlPattern({
                    request: { mode: 'navigate' },
                    url: new URL('https://example.test/chromalab/')
                })
            ).toBe(false);

            // Studio route also has NetworkFirst with studio.html precacheFallback
            const studioRule = rules.find(
                (rule) =>
                    typeof rule.urlPattern === 'function' &&
                    rule.urlPattern({
                        request: { mode: 'navigate' },
                        url: new URL('https://example.test/chromalab/studio.html')
                    })
            );
            expect(studioRule).toBeDefined();
            expect(studioRule.handler).toBe('NetworkFirst');
            expect(studioRule.options?.cacheName).toBe('chromalab-studio-nav');
            expect(studioRule.options?.precacheFallback).toEqual({ fallbackURL: 'studio.html' });
        } finally {
            if (prevSelf === undefined) delete globalThis.self;
            else globalThis.self = prevSelf;
        }
    });
});
