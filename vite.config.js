import { defineConfig } from 'vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VitePWA } from 'vite-plugin-pwa';

const rootDir = dirname(fileURLToPath(import.meta.url));
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;

export function normalizeBasePath(rawBase, fallback = '/chromalab/') {
    const trimmed = typeof rawBase === 'string' ? rawBase.trim() : '';
    if (!trimmed) return fallback;
    return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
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
        // Keep Studio-only Three.js JSM (OrbitControls, GLTFLoader, MeshoptDecoder WASM)
        // out of shared vendor-three so apartment.html skips ~23 kB gz of unused code.
        if (
            normalized.includes('/examples/jsm/controls/') ||
            normalized.includes('/examples/jsm/loaders/') ||
            normalized.includes('/examples/jsm/libs/meshopt')
        ) {
            return 'vendor-three-studio';
        }
        return 'vendor-three';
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
            '**/sw.js',
            '**/workbox-*.js',
            '**/vendor-genai-*.js',
            '**/vendor-three-rect-light-*.js',
            '**/og-image.png',
            '**/manifest.json',
            '**/manifest.webmanifest'
        ],
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^lang$/, /^lesson$/, /^embed$/],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [
            /\/apartment(?:\/)?$/i,
            /\/(?:assets|models|textures|thumbnails|icons)\//i,
            /\.(?:js|css|glb|webp|png|jpe?g|avif|svg|ico|json|webmanifest|woff2?)$/i
        ],
        runtimeCaching: [
            {
                urlPattern: ({ request, url }) =>
                    Boolean(request) &&
                    request.mode === 'navigate' &&
                    /\/apartment(?:\/)?$/i.test(url.pathname),
                handler: 'NetworkFirst',
                options: {
                    cacheName: 'chromalab-apartment-nav',
                    networkTimeoutSeconds: 3,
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
                        statuses: [0, 200]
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
                        statuses: [0, 200]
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
                        statuses: [0, 200]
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
                        statuses: [0, 200]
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
                        statuses: [0, 200]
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
    plugins: [VitePWA(pwaOptions)],
    build: {
        target: 'esnext',
        rollupOptions: {
            input: {
                main: resolve(rootDir, 'index.html'),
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
