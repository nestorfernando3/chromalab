import { defineConfig } from 'vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VitePWA } from 'vite-plugin-pwa';

const rootDir = dirname(fileURLToPath(import.meta.url));
const SEVEN_DAYS_SECONDS = 60 * 60 * 24 * 7;
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;
const SHARED_CORE_MODULES = [
    '/src/presets.js',
    '/src/lighting-core.js',
    '/src/runtime.js',
    '/src/utils/cvd.js',
    '/src/utils/math.js',
    '/src/utils/dom.js',
    '/src/utils/color-core.js'
];

export function normalizeBasePath(rawBase, fallback = '/chromalab/') {
    const trimmed = typeof rawBase === 'string' ? rawBase.trim() : '';
    if (!trimmed) return fallback;
    return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

export function normalizeSiteUrl(rawUrl, fallback = 'https://nestorfernando3.github.io') {
    const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
    const candidate = trimmed || fallback;
    return candidate.replace(/\/+$/, '');
}

export function createSiteUrlHtmlPlugin(siteUrl = normalizeSiteUrl(process.env.VITE_SITE_URL)) {
    const normalized = normalizeSiteUrl(siteUrl);
    return {
        name: 'chromalab-site-url-html',
        config() {
            return {
                define: {
                    'import.meta.env.VITE_SITE_URL': JSON.stringify(normalized)
                }
            };
        },
        transformIndexHtml(html) {
            return html.replace(/%VITE_SITE_URL%/g, normalized);
        }
    };
}

export function manualChunks(id) {
    const normalized = id.replace(/\\/g, '/');
    if (normalized.includes('/node_modules/@google/genai/')) {
        return 'vendor-genai';
    }
    if (normalized.includes('/node_modules/three/')) {
        // Keep lazy-loaded RectAreaLight LTC lookup tables (~307 KB raw) out of
        // the eager vendor-three chunk so dynamic import() splits them cleanly.
        if (normalized.includes('/RectAreaLight')) {
            return 'vendor-three-rect-light';
        }
        // Keep lazy-loaded post-processing & shader passes out of initial vendor-three chunk
        if (
            normalized.includes('/examples/jsm/postprocessing/') ||
            normalized.includes('/examples/jsm/shaders/') ||
            normalized.includes('/examples/jsm/math/SimplexNoise')
        ) {
            return 'vendor-three-postfx';
        }
        // Keep Studio-only Three.js JSM (OrbitControls, GLTFLoader, MeshoptDecoder WASM,
        // BufferGeometryUtils) out of shared vendor-three so apartment.html skips unused code.
        if (
            normalized.includes('/examples/jsm/controls/') ||
            normalized.includes('/examples/jsm/loaders/') ||
            normalized.includes('/examples/jsm/libs/meshopt') ||
            normalized.includes('/examples/jsm/utils/')
        ) {
            return 'vendor-three-studio';
        }
        return 'vendor-three';
    }
    if (
        SHARED_CORE_MODULES.some(
            (suffix) => normalized.endsWith(suffix) || normalized === suffix.slice(1)
        )
    ) {
        return 'shared-core';
    }
    return undefined;
}

export const pwaOptions = {
    registerType: 'prompt',
    injectRegister: 'auto',
    includeManifestIcons: false,
    manifest: {
        id: './',
        lang: 'es',
        name: 'ChromaLab — Color & Lighting Lab',
        short_name: 'ChromaLab',
        description:
            'Open virtual 3D laboratory for learning color theory, perceptual harmony, and studio lighting',
        theme_color: '#0F0F12',
        background_color: '#0F0F12',
        display: 'standalone',
        start_url: './',
        scope: './',
        categories: ['education', 'graphics', 'utilities'],
        shortcuts: [
            {
                name: 'Apartamento 4A',
                short_name: 'Apartamento 4A',
                description: 'Walkable 3D architectural lighting and Kelvin color-temperature lab',
                url: './'
            },
            {
                name: 'Estudio 3D',
                short_name: 'Estudio 3D',
                description:
                    'Interactive 3D lighting rig, HSL/OKLCH harmony wheel, and CVD simulator',
                url: './studio.html'
            }
        ],
        icons: [
            {
                src: './icons/icon-192.png',
                sizes: '192x192',
                type: 'image/png'
            },
            {
                src: './icons/icon-512.png',
                sizes: '512x512',
                type: 'image/png'
            },
            {
                src: './icons/icon-maskable-512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'maskable'
            }
        ]
    },
    workbox: {
        maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        globPatterns: [
            '**/*.{html,js,css,ico,svg}',
            'icons/icon-192.png',
            'icons/apple-touch-icon.png',
            'models/head.glb'
        ],
        globIgnores: [
            '**/node_modules/**/*',
            'sw.js',
            'workbox-*.js',
            '**/vendor-genai-*.js',
            '**/AiTutorGemini-*.js',
            '**/vendor-three-rect-light-*.js',
            '**/og-image.png',
            '**/manifest.json',
            '**/manifest.webmanifest'
        ],
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^lang$/, /^lesson$/, /^embed$/],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [
            /\/studio(?:\.html|\/)?(?:\?|$)/i,
            /\/apartment(?:\.html|\/)?(?:\?|$)/i,
            /\/(?:assets|models|textures|thumbnails|icons)\//i,
            /\.(?:js|css|glb|webp|png|jpe?g|avif|svg|ico|json|webmanifest|woff2?)(?:\?|$)/i
        ],
        runtimeCaching: [
            {
                urlPattern: ({ request, url }) =>
                    Boolean(request) &&
                    request.mode === 'navigate' &&
                    (typeof self === 'undefined' ||
                        !self.location ||
                        url.origin === self.location.origin) &&
                    /\/studio(?:\.html|\/)?$/i.test(url.pathname),
                handler: 'NetworkFirst',
                options: {
                    cacheName: 'chromalab-studio-nav',
                    networkTimeoutSeconds: 3,
                    expiration: {
                        maxEntries: 5,
                        maxAgeSeconds: SEVEN_DAYS_SECONDS
                    },
                    cacheableResponse: {
                        statuses: [200]
                    },
                    precacheFallback: {
                        fallbackURL: 'studio.html'
                    }
                }
            },
            {
                urlPattern: ({ request, url }) =>
                    Boolean(request) &&
                    request.mode === 'navigate' &&
                    (typeof self === 'undefined' ||
                        !self.location ||
                        url.origin === self.location.origin) &&
                    /\/apartment(?:\.html|\/)?$/i.test(url.pathname),
                handler: 'NetworkFirst',
                options: {
                    cacheName: 'chromalab-apartment-nav',
                    networkTimeoutSeconds: 3,
                    expiration: {
                        maxEntries: 5,
                        maxAgeSeconds: SEVEN_DAYS_SECONDS
                    },
                    cacheableResponse: {
                        statuses: [200]
                    },
                    precacheFallback: {
                        fallbackURL: 'apartment.html'
                    }
                }
            },
            {
                urlPattern: /\/models\/.+\.glb$/i,
                handler: 'CacheFirst',
                options: {
                    cacheName: 'chromalab-models',
                    expiration: {
                        maxEntries: 20,
                        maxAgeSeconds: THIRTY_DAYS_SECONDS
                    },
                    cacheableResponse: {
                        statuses: [200]
                    }
                }
            },
            {
                urlPattern: /\/thumbnails\/.+\.(?:png|webp|jpg|jpeg|avif)$/i,
                handler: 'CacheFirst',
                options: {
                    cacheName: 'chromalab-thumbnails',
                    expiration: {
                        maxEntries: 40,
                        maxAgeSeconds: THIRTY_DAYS_SECONDS
                    },
                    cacheableResponse: {
                        statuses: [200]
                    }
                }
            },
            {
                urlPattern: /\/textures\/apartment\/.+\.webp$/i,
                handler: 'CacheFirst',
                options: {
                    cacheName: 'chromalab-apartment-textures',
                    expiration: {
                        maxEntries: 30,
                        maxAgeSeconds: THIRTY_DAYS_SECONDS
                    },
                    cacheableResponse: {
                        statuses: [200]
                    }
                }
            },
            {
                urlPattern: /\/icons\/.+\.png$/i,
                handler: 'CacheFirst',
                options: {
                    cacheName: 'chromalab-icons',
                    expiration: {
                        maxEntries: 10,
                        maxAgeSeconds: THIRTY_DAYS_SECONDS
                    },
                    cacheableResponse: {
                        statuses: [200]
                    }
                }
            },
            {
                urlPattern: /\/assets\/vendor-three-rect-light-.*\.js$/i,
                handler: 'CacheFirst',
                options: {
                    cacheName: 'chromalab-lazy-chunks',
                    expiration: {
                        maxEntries: 10,
                        maxAgeSeconds: THIRTY_DAYS_SECONDS
                    },
                    cacheableResponse: {
                        statuses: [200]
                    }
                }
            }
        ]
    }
};

export default defineConfig(({ command, isPreview }) => ({
    base:
        command === 'build' || isPreview
            ? normalizeBasePath(process.env.VITE_BASE, '/chromalab/')
            : '/',
    plugins: [createSiteUrlHtmlPlugin(process.env.VITE_SITE_URL), VitePWA(pwaOptions)],
    build: {
        // Safari 15.4+/16+ compatibility without bloating modern evergreen bundles
        target: 'es2022',
        // vendor-three WebGL core is inherently ~568 kB raw (~146 kB gz); raising the
        // threshold to 600 kB keeps warning signal focused on app-chunk regressions.
        chunkSizeWarningLimit: 600,
        rollupOptions: {
            input: {
                main: resolve(rootDir, 'index.html'),
                studio: resolve(rootDir, 'studio.html'),
                apartment: resolve(rootDir, 'apartment.html')
            },
            output: {
                manualChunks
            }
        }
    },
    test: {
        environment: 'node',
        include: ['tests/**/*.test.js'],
        globals: false
    }
}));
