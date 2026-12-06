import { defineConfig } from 'vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VitePWA } from 'vite-plugin-pwa';

const rootDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ command, isPreview }) => ({
    base: command === 'build' || isPreview ? process.env.VITE_BASE || '/chromalab/' : '/',
    plugins: [
        VitePWA({
            registerType: 'autoUpdate',
            includeAssets: [
                'icons/*.png',
                'og-image.png',
                'models/*.glb',
                'thumbnails/**/*.png',
                'textures/apartment/*.webp'
            ],
            manifest: {
                name: 'ChromaLab — Color & Lighting Lab',
                short_name: 'ChromaLab',
                description:
                    'Open virtual 3D laboratory for learning color theory, perceptual harmony, and studio lighting',
                theme_color: '#C41E3A',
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
                maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
                globPatterns: ['**/*.{js,css,html,ico,png,svg,json,webmanifest,glb,webp}'],
                navigateFallback: null
            }
        })
    ],
    build: {
        target: 'esnext',
        rollupOptions: {
            input: {
                main: resolve(rootDir, 'index.html'),
                apartment: resolve(rootDir, 'apartment.html')
            }
        }
    },
    test: {
        environment: 'node',
        include: ['tests/**/*.test.js'],
        globals: false
    }
}));
