import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import viteConfigExport, { manualChunks, pwaOptions } from '../vite.config.js';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

describe('Vite manualChunks strategy', () => {
    it('wires manualChunks into build.rollupOptions.output', () => {
        const resolved = viteConfigExport({
            command: 'build',
            mode: 'production',
            isPreview: false
        });

        expect(resolved.build?.rollupOptions?.output?.manualChunks).toBeTypeOf('function');
        expect(resolved.build?.rollupOptions?.input).toEqual({
            main: resolve(ROOT_DIR, 'index.html'),
            apartment: resolve(ROOT_DIR, 'apartment.html')
        });
    });

    it('isolates three.js core and @google/genai into dedicated vendor chunks', () => {
        expect(manualChunks('/workspace/node_modules/three/build/three.module.js')).toBe(
            'vendor-three'
        );
        expect(manualChunks('C:\\workspace\\node_modules\\three\\build\\three.core.js')).toBe(
            'vendor-three'
        );
        expect(
            manualChunks('/workspace/node_modules/three/examples/jsm/controls/OrbitControls.js')
        ).toBe('vendor-three');
        expect(manualChunks('/workspace/node_modules/@google/genai/dist/web/index.mjs')).toBe(
            'vendor-genai'
        );
        expect(
            manualChunks('C:\\workspace\\node_modules\\@google\\genai\\dist\\web\\index.mjs')
        ).toBe('vendor-genai');
    });

    it('keeps lazy RectAreaLight modules out of eager vendor-three and leaves app code unpinned', () => {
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

        expect(manualChunks('/workspace/src/presets.js')).toBeUndefined();
        expect(manualChunks('/workspace/src/lighting.js')).toBeUndefined();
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

    it('excludes vendor-genai, lazy rect-light, og-image.png, legacy manifest.json, and auto-injected manifest.webmanifest from glob precache', () => {
        const ignores = pwaOptions.workbox.globIgnores;
        expect(ignores).toContain('**/vendor-genai-*.js');
        expect(ignores).toContain('**/vendor-three-rect-light-*.js');
        expect(ignores).toContain('**/og-image.png');
        expect(ignores).toContain('**/manifest.json');
        expect(ignores).toContain('**/manifest.webmanifest');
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

    it('aligns manifest id, lang, and theme_color with DESIGN.md and index.html', () => {
        const { manifest } = pwaOptions;
        expect(manifest.id).toBe('./');
        expect(manifest.lang).toBe('es');
        expect(manifest.theme_color).toBe('#0F0F12');
        expect(manifest.background_color).toBe('#0F0F12');
        expect(manifest.start_url).toBe('./');
        expect(manifest.scope).toBe('./');
    });

    it('removes dead legacy public/manifest.json', () => {
        expect(existsSync(resolve(ROOT_DIR, 'public/manifest.json'))).toBe(false);
    });
});
