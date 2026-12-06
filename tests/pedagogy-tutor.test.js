import { describe, it, expect, vi, afterEach } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';

import { getPresetNames, getPreset, getAllPresets, localizePreset } from '../src/presets.js';
import {
    TUTOR_MODEL,
    getStoredTutorKey,
    saveTutorKey,
    clearTutorKey,
    hasTutorKey,
    isTutorKeyRemembered,
    buildTutorContext,
    buildOfflineSelfCritique,
    requestGeminiTutorFeedback
} from '../src/ui/AiTutor.js';

const ROOT_DIR = process.cwd();

const EXPECTED_PRESET_IDS = [
    'hsv',
    'complementary',
    'analogous',
    'triadic',
    'contrast',
    'semiotics',
    'temperature',
    'sandbox'
];

const LEGACY_PRESET_FIELDS = [
    'id',
    'name',
    'category',
    'difficulty',
    'baseHue',
    'harmonyType',
    'saturation',
    'lightness',
    'goal',
    'whatToObserve',
    'practice',
    'lights'
];

function createMemoryStorage() {
    const map = new Map();
    return {
        getItem: (key) => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => map.set(key, String(value)),
        removeItem: (key) => map.delete(key)
    };
}

function collectFilesRecursive(dirPath, allowedExts = null) {
    if (!existsSync(dirPath)) return [];
    const results = [];
    for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
        const fullPath = resolve(dirPath, entry.name);
        if (entry.isDirectory()) {
            results.push(...collectFilesRecursive(fullPath, allowedExts));
        } else if (entry.isFile()) {
            if (!allowedExts || allowedExts.has(extname(entry.name).toLowerCase())) {
                results.push(fullPath);
            }
        }
    }
    return results;
}

describe('Pedagogical Capsules (src/presets.js)', () => {
    it('preserves all 8 preset IDs and required legacy fields', () => {
        const names = getPresetNames();
        expect(names).toEqual(EXPECTED_PRESET_IDS);

        const allRaw = getAllPresets();
        expect(allRaw).toHaveLength(8);

        for (const id of EXPECTED_PRESET_IDS) {
            const raw = getPreset(id);
            expect(raw.id).toBe(id);
            for (const field of LEGACY_PRESET_FIELDS) {
                expect(raw).toHaveProperty(field);
            }
            expect(Array.isArray(raw.lights)).toBe(true);
            expect(raw.lights.length).toBeGreaterThan(0);
            expect(typeof raw.baseHue).toBe('number');
            expect(typeof raw.saturation).toBe('number');
            expect(typeof raw.lightness).toBe('number');
        }
    });

    it('provides localized bilingual capsule and culturalReferences in both es and en for all 8 presets', () => {
        for (const id of EXPECTED_PRESET_IDS) {
            const raw = getPreset(id);
            expect(raw.capsule).toBeTypeOf('object');
            expect(raw.capsule.summary.es.trim().length).toBeGreaterThan(15);
            expect(raw.capsule.summary.en.trim().length).toBeGreaterThan(15);
            expect(raw.capsule.perceptualNote.es.trim().length).toBeGreaterThan(15);
            expect(raw.capsule.perceptualNote.en.trim().length).toBeGreaterThan(15);

            expect(raw.culturalReferences).toBeTypeOf('object');
            expect(raw.culturalReferences.cinema.es.trim().length).toBeGreaterThan(15);
            expect(raw.culturalReferences.cinema.en.trim().length).toBeGreaterThan(15);
            expect(raw.culturalReferences.caribbean.es.trim().length).toBeGreaterThan(15);
            expect(raw.culturalReferences.caribbean.en.trim().length).toBeGreaterThan(15);

            for (const lang of ['es', 'en']) {
                const localized = getPreset(id, lang);
                expect(typeof localized.name).toBe('string');
                expect(typeof localized.goal).toBe('string');
                expect(typeof localized.capsule.summary).toBe('string');
                expect(typeof localized.capsule.perceptualNote).toBe('string');
                expect(typeof localized.culturalReferences.cinema).toBe('string');
                expect(typeof localized.culturalReferences.caribbean).toBe('string');
                expect(localized.capsule.summary.trim().length).toBeGreaterThan(15);
                expect(localized.capsule.perceptualNote.trim().length).toBeGreaterThan(15);
                expect(localized.culturalReferences.cinema.trim().length).toBeGreaterThan(15);
                expect(localized.culturalReferences.caribbean.trim().length).toBeGreaterThan(15);

                const viaLocalize = localizePreset(raw, lang);
                expect(viaLocalize.capsule).toEqual(localized.capsule);
                expect(viaLocalize.culturalReferences).toEqual(localized.culturalReferences);
            }
        }
    });

    it('includes Caribbean/picotera and universal cinema references across the localized preset catalog', () => {
        const esPresets = getAllPresets('es');
        const enPresets = getAllPresets('en');
        expect(esPresets).toHaveLength(8);
        expect(enPresets).toHaveLength(8);

        const esCaribbeanAll = esPresets
            .map((p) => p.culturalReferences.caribbean)
            .join(' ')
            .toLowerCase();
        const enCaribbeanAll = enPresets
            .map((p) => p.culturalReferences.caribbean)
            .join(' ')
            .toLowerCase();
        const cinemaAll = enPresets
            .map((p) => p.culturalReferences.cinema)
            .join(' ')
            .toLowerCase();

        expect(esCaribbeanAll).toMatch(/picotera|picós|picó/);
        expect(esCaribbeanAll).toMatch(/caribe/);
        expect(enCaribbeanAll).toMatch(/picó|caribbean/);
        expect(cinemaAll).toMatch(
            /blade runner|moonlight|grand budapest|in the mood for love|rembrandt/
        );
    });
});

describe('Optional BYOK Gemini Tutor (src/ui/AiTutor.js)', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('pins TUTOR_MODEL to gemini-4-hydrogen', () => {
        expect(TUTOR_MODEL).toBe('gemini-4-hydrogen');
    });

    it('handles key storage safely when window/sessionStorage is absent in Node or mocked', () => {
        // Node environment (no window / sessionStorage) must never throw
        expect(getStoredTutorKey()).toBe('');
        expect(hasTutorKey()).toBe(false);
        expect(isTutorKeyRemembered()).toBe(false);
        expect(() => saveTutorKey('node-test-key')).not.toThrow();
        expect(() => clearTutorKey()).not.toThrow();

        // Throwing storage implementations must also degrade safely
        const brokenStorage = {
            getItem: () => {
                throw new Error('SecurityError');
            },
            setItem: () => {
                throw new Error('QuotaExceededError');
            },
            removeItem: () => {
                throw new Error('SecurityError');
            }
        };
        expect(
            getStoredTutorKey({ sessionStorage: brokenStorage, localStorage: brokenStorage })
        ).toBe('');
        expect(() =>
            saveTutorKey('abc', { sessionStorage: brokenStorage, localStorage: brokenStorage })
        ).not.toThrow();
        expect(() =>
            clearTutorKey({ sessionStorage: brokenStorage, localStorage: brokenStorage })
        ).not.toThrow();

        // Mocked storages: session-only vs remember-on-device
        const sessionStorage = createMemoryStorage();
        const localStorage = createMemoryStorage();
        const storages = { sessionStorage, localStorage };

        expect(saveTutorKey('  demo-byok-123  ', { remember: false, ...storages })).toBe(
            'demo-byok-123'
        );
        expect(getStoredTutorKey(storages)).toBe('demo-byok-123');
        expect(hasTutorKey(storages)).toBe(true);
        expect(isTutorKeyRemembered(storages)).toBe(false);

        saveTutorKey('demo-byok-456', { remember: true, ...storages });
        expect(getStoredTutorKey(storages)).toBe('demo-byok-456');
        expect(isTutorKeyRemembered(storages)).toBe(true);

        clearTutorKey(storages);
        expect(getStoredTutorKey(storages)).toBe('');
        expect(hasTutorKey(storages)).toBe(false);
        expect(isTutorKeyRemembered(storages)).toBe(false);
    });

    it('buildTutorContext computes valid HEX, OKLCH, key/fill ratio, rig angular separation, and warm/cool balance', () => {
        const preset = getPreset('complementary', 'en');
        const lights = [
            {
                id: 'key-1',
                name: { en: 'Key Light', es: 'Luz Principal' },
                type: 'key',
                color: '#ff9933',
                intensity: 3.0,
                position: { x: 2.0, y: 3.0, z: 2.0 },
                enabled: true
            },
            {
                id: 'fill-1',
                name: { en: 'Fill Light', es: 'Luz de Relleno' },
                type: 'fill',
                color: '#3399ff',
                intensity: 1.0,
                position: { x: -2.0, y: 2.0, z: 2.0 },
                enabled: true
            },
            {
                id: 'rim-1',
                name: { en: 'Rim Light', es: 'Luz de Borde' },
                type: 'rim',
                color: '#ffffff',
                intensity: 1.5,
                position: { x: 0, y: 3.0, z: -2.5 },
                enabled: true
            }
        ];

        const ctx = buildTutorContext({
            preset,
            lights,
            lang: 'en',
            cvdMode: 'deuteranopia',
            backdropColor: '#101420',
            hypothesis: 'Warm skin separation against cool architectural shadow.'
        });

        expect(ctx.lang).toBe('en');
        expect(ctx.presetId).toBe('complementary');
        expect(ctx.cvdMode).toBe('deuteranopia');
        expect(ctx.backdropColor).toBe('#101420');
        expect(ctx.lights).toHaveLength(3);

        for (const light of ctx.lights) {
            expect(light.hex).toMatch(/^#[0-9a-f]{6}$/i);
            expect(light.oklch).toBeTypeOf('object');
            expect(light.oklch.L).toBeGreaterThanOrEqual(0);
            expect(light.oklch.L).toBeLessThanOrEqual(1);
            expect(light.oklch.C).toBeGreaterThanOrEqual(0);
            expect(light.oklch.h).toBeGreaterThanOrEqual(0);
            expect(light.oklch.h).toBeLessThanOrEqual(360);
            expect(light.oklchCss).toMatch(/^oklch\(/);
            expect(typeof light.angleDeg).toBe('number');
        }

        expect(ctx.metrics.enabledCount).toBe(3);
        expect(ctx.metrics.keyToFillRatio).toBe(3);
        expect(ctx.metrics.keyFillAngleSep).toBe(90);
        expect(ctx.metrics.warmCount).toBe(1);
        expect(ctx.metrics.coolCount).toBe(1);
        expect(ctx.metrics.neutralCount).toBe(1);
        expect(ctx.metrics.maxBackdropContrast).toBeGreaterThan(1);
    });

    it('buildOfflineSelfCritique returns constructive bilingual feedback in es and en without any API key', () => {
        const esPreset = getPreset('temperature', 'es');
        const esCritique = buildOfflineSelfCritique({
            preset: esPreset,
            lang: 'es',
            hypothesis: 'Tensión cálida frente a penumbra fría.'
        });
        expect(esCritique.mode).toBe('offline');
        expect(esCritique.summary.length).toBeGreaterThan(20);
        expect(esCritique.observations.length).toBeGreaterThan(0);
        expect(esCritique.questions.length).toBeGreaterThan(0);
        expect(esCritique.nextStep.length).toBeGreaterThan(20);
        expect(esCritique.summary.toLowerCase()).toMatch(/sin clave|local/);

        const enPreset = getPreset('temperature', 'en');
        const enCritique = buildOfflineSelfCritique({
            preset: enPreset,
            lang: 'en',
            hypothesis: 'Warm foreground key against cool ambient fill.'
        });
        expect(enCritique.mode).toBe('offline');
        expect(enCritique.summary.length).toBeGreaterThan(20);
        expect(enCritique.observations.length).toBeGreaterThan(0);
        expect(enCritique.questions.length).toBeGreaterThan(0);
        expect(enCritique.nextStep.length).toBeGreaterThan(20);
        expect(enCritique.summary.toLowerCase()).toMatch(/offline|keyless/);
    });

    it('requestGeminiTutorFeedback rejects cleanly with missing-key error and makes zero network calls when apiKey is empty', async () => {
        const fetchSpy = vi.fn(() => {
            throw new Error('Network call must not happen without API key');
        });
        vi.stubGlobal('fetch', fetchSpy);
        const factorySpy = vi.fn();

        await expect(
            requestGeminiTutorFeedback({
                context: { preset: getPreset('hsv', 'en') },
                lang: 'en'
            })
        ).rejects.toMatchObject({
            code: 'MISSING_API_KEY',
            message: expect.stringMatching(/api key/i)
        });

        await expect(
            requestGeminiTutorFeedback({
                apiKey: '',
                context: { preset: getPreset('hsv', 'en') },
                lang: 'en',
                clientFactory: factorySpy
            })
        ).rejects.toMatchObject({
            code: 'MISSING_API_KEY',
            message: expect.stringMatching(/api key/i)
        });

        await expect(
            requestGeminiTutorFeedback({
                apiKey: '   ',
                context: { preset: getPreset('hsv', 'es') },
                lang: 'es',
                clientFactory: factorySpy
            })
        ).rejects.toMatchObject({
            code: 'MISSING_API_KEY',
            message: expect.stringMatching(/clave api/i)
        });

        expect(fetchSpy).not.toHaveBeenCalled();
        expect(factorySpy).not.toHaveBeenCalled();
    });

    it('requestGeminiTutorFeedback calls interactions.create with TUTOR_MODEL and store: false when a key is provided', async () => {
        const createMock = vi.fn().mockResolvedValue({
            output_text: 'Strong key-to-fill contrast. What shifts if you soften the rim hue?'
        });
        const clientFactory = vi.fn().mockResolvedValue({
            interactions: { create: createMock }
        });

        const res = await requestGeminiTutorFeedback({
            apiKey: 'test-user-key',
            context: buildTutorContext({
                preset: getPreset('complementary', 'en'),
                lang: 'en',
                hypothesis: 'Teal-amber contrast for portrait separation.'
            }),
            lang: 'en',
            clientFactory
        });

        expect(clientFactory).toHaveBeenCalledWith('test-user-key');
        expect(createMock).toHaveBeenCalledTimes(1);
        const payload = createMock.mock.calls[0][0];
        expect(payload.model).toBe('gemini-4-hydrogen');
        expect(payload.store).toBe(false);
        expect(payload.system_instruction).toMatch(/Socratic/i);
        expect(payload.input).toContain('complementary');
        expect(res.mode).toBe('gemini');
        expect(res.model).toBe('gemini-4-hydrogen');
        expect(res.text).toContain('Strong key-to-fill contrast');
    });
});

describe('Didactic Guides (docs/guia-pedagogica.md & docs/pedagogical-guide.md)', () => {
    const guideFiles = [
        resolve(ROOT_DIR, 'docs/guia-pedagogica.md'),
        resolve(ROOT_DIR, 'docs/pedagogical-guide.md')
    ];

    it('both guides exist, are substantive (>1000 chars), have zero arrow glyphs, and zero UPCA exclusivity', () => {
        for (const filePath of guideFiles) {
            expect(existsSync(filePath)).toBe(true);
            const content = readFileSync(filePath, 'utf8');
            expect(content.length).toBeGreaterThan(1000);
            expect(content).not.toMatch(/[→⇒]/);
            expect(content.toLowerCase()).not.toMatch(/upca|pca\.edu\.co|politécnico/);
        }
    });
});

describe('Repo-Wide R1 Non-Exclusivity & Cleanup Verification', () => {
    it('does not leave Icon\\r in repository root', () => {
        expect(existsSync(resolve(ROOT_DIR, 'Icon\r'))).toBe(false);
    });

    it('keeps public/models/ under 800 KB total with all required GLB assets and no female_portrait.glb', () => {
        const modelsDir = resolve(ROOT_DIR, 'public/models');
        expect(existsSync(modelsDir)).toBe(true);

        const requiredGlbs = [
            'oklch_solid.glb',
            'studio_still_life.glb',
            'marble_bust.glb',
            'croissant.glb',
            'rubber_duck_toy.glb',
            'head.glb',
            'female_head.glb'
        ];

        for (const filename of requiredGlbs) {
            const p = resolve(modelsDir, filename);
            expect(existsSync(p)).toBe(true);
        }

        expect(existsSync(resolve(modelsDir, 'female_portrait.glb'))).toBe(false);
        expect(statSync(resolve(modelsDir, 'marble_bust.glb')).size).toBeGreaterThan(10 * 1024);

        const allModelFiles = collectFilesRecursive(modelsDir);
        const totalBytes = allModelFiles.reduce((sum, file) => sum + statSync(file).size, 0);
        expect(totalBytes).toBeLessThan(800 * 1024);
    });

    it('has zero UPCA / pca.edu.co / politécnico de la costa references across app, docs, and media', () => {
        const textExts = new Set(['.js', '.html', '.css', '.json', '.md', '.webmanifest', '.txt']);
        const targets = [
            resolve(ROOT_DIR, 'index.html'),
            resolve(ROOT_DIR, 'apartment.html'),
            resolve(ROOT_DIR, 'package.json'),
            resolve(ROOT_DIR, 'README.md'),
            resolve(ROOT_DIR, 'media/demo-video/index.html'),
            resolve(ROOT_DIR, 'media/slideshow/index.html'),
            resolve(ROOT_DIR, 'media/slideshow/present.html'),
            ...collectFilesRecursive(resolve(ROOT_DIR, 'public'), textExts),
            ...collectFilesRecursive(resolve(ROOT_DIR, 'src'), textExts),
            ...collectFilesRecursive(resolve(ROOT_DIR, 'docs'), textExts),
            ...collectFilesRecursive(resolve(ROOT_DIR, 'media/demo-video/compositions'), textExts)
        ];

        const forbiddenPattern = /upca|pca\.edu\.co|politécnico de la costa/i;
        const violations = [];

        for (const filePath of targets) {
            expect(existsSync(filePath)).toBe(true);
            const text = readFileSync(filePath, 'utf8');
            if (forbiddenPattern.test(text)) {
                violations.push(filePath);
            }
        }

        expect(violations).toEqual([]);
    });
});
