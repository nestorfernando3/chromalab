import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';

import { APARTMENT } from '../src/apartment/config.js';
import { kelvinToHex } from '../src/apartment/apartment-lighting.js';
import {
    UNITY_SCHEMA_VERSION,
    kelvinToUnityHex,
    parseUnityPresetJson,
    exportApartmentToUnityPreset,
    importUnityPresetToApartment,
    buildUnitySceneManifest
} from '../src/apartment/unity-bridge.js';

const ROOT_DIR = process.cwd();

function collectFilesRecursive(dir) {
    if (!existsSync(dir)) return [];
    const out = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '__pycache__' || entry.name === '.DS_Store') continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...collectFilesRecursive(full));
        } else {
            out.push(full);
        }
    }
    return out;
}

function extractMetaGuid(metaPath) {
    const content = readFileSync(metaPath, 'utf8');
    const match = content.match(/^guid:\s*([0-9a-f]{32})\b/m);
    return match ? match[1] : null;
}

describe('Unity Bridge Schema, Round-Trip & Manifest Parity', () => {
    it('exposes UNITY_SCHEMA_VERSION === "1.0.0" and round-trips lighting presets safely', () => {
        expect(UNITY_SCHEMA_VERSION).toBe('1.0.0');

        const exported = exportApartmentToUnityPreset({
            lessonId: 'complementary',
            cameraPose: { position: { x: -1.1, y: 1.62, z: 1.6 }, yaw: -0.45, pitch: -0.08 },
            lightingState: {
                rigEnabled: true,
                rigIntensity: 1.4,
                zones: {
                    living: { enabled: true, intensity: 1.1, color: '#ffc98a', kelvin: 2700 },
                    study: { enabled: false, intensity: 0.85, color: '#c9e0ff', kelvin: 6500 },
                    kitchen: { enabled: true, intensity: 1.25, color: '#ff3399', kelvin: null }
                }
            }
        });

        expect(exported.schemaVersion).toBe('1.0.0');
        expect(exported.sceneName).toBe('Apartment4A');
        expect(exported.lessonId).toBe('complementary');
        expect(exported.zones.kitchen.kelvin).toBeNull();
        expect(exported.zones.kitchen.color).toBe('#ff3399');

        // Custom color passed without explicit kelvin also sets kelvin: null
        const customNoKelvin = exportApartmentToUnityPreset({
            lightingState: {
                rigEnabled: true,
                rigIntensity: 1.0,
                zones: {
                    living: { enabled: true, intensity: 1.0, color: '#22aaff' }
                }
            }
        });
        expect(customNoKelvin.zones.living.kelvin).toBeNull();

        // Round-trip import
        const imported = importUnityPresetToApartment(exported);
        expect(imported.rigEnabled).toBe(true);
        expect(imported.rigIntensity).toBe(1.4);
        expect(imported.lessonId).toBe('complementary');
        expect(imported.zones).toEqual({
            living: { enabled: true, intensity: 1.1, color: '#ffc98a', kelvin: 2700 },
            study: { enabled: false, intensity: 0.85, color: '#c9e0ff', kelvin: 6500 },
            kitchen: { enabled: true, intensity: 1.25, color: '#ff3399', kelvin: null }
        });
        expect(imported.camera.position).toEqual({ x: -1.1, y: 1.62, z: 1.6 });
        expect(imported.camera.yaw).toBeCloseTo(-0.45, 6);
        expect(imported.camera.pitch).toBeCloseTo(-0.08, 6);

        // Intensity clamping (rig [0, 3], zones [0, 2]), Kelvin precedence, and invalid hex fallback
        const sanitized = importUnityPresetToApartment({
            schemaVersion: '1.0.0',
            rig: { enabled: false, intensity: 99 },
            zones: {
                living: { enabled: true, intensity: -5, color: 'not-a-hex', kelvin: 2700 },
                study: { enabled: true, intensity: 12, color: '#123', kelvin: null },
                kitchen: { enabled: false, intensity: 1.5, color: '#AABBCC', kelvin: 4000 }
            }
        });

        expect(sanitized.rigEnabled).toBe(false);
        expect(sanitized.rigIntensity).toBe(3);
        expect(sanitized.zones.living.intensity).toBe(0);
        expect(sanitized.zones.living.color).toBe('#ffc98a');
        expect(sanitized.zones.study.intensity).toBe(2);
        expect(sanitized.zones.study.color).toBe('#ffc98a');
        expect(sanitized.zones.kitchen.color).toBe(kelvinToUnityHex(4000));
        expect(sanitized.camera).toBeUndefined();

        // Conflicting color + kelvin resolves via Kelvin precedence, while kelvin: null preserves lowercased hex
        const precedence = importUnityPresetToApartment({
            schemaVersion: '1.0.0',
            zones: {
                living: { enabled: true, intensity: 1, color: '#00ff00', kelvin: 2700 },
                study: { enabled: true, intensity: 1, color: '#AABBCC', kelvin: null },
                kitchen: { enabled: true, intensity: 1, color: '#112233', kelvin: 6500 }
            }
        });
        expect(precedence.zones.living.color).toBe(kelvinToUnityHex(2700));
        expect(precedence.zones.study.color).toBe('#aabbcc');
        expect(precedence.zones.kitchen.color).toBe(kelvinToUnityHex(6500));

        // Schema validation errors
        expect(() => importUnityPresetToApartment(null)).toThrow();
        expect(() => importUnityPresetToApartment({ schemaVersion: '2.0.0', zones: {} })).toThrow();
        expect(() =>
            importUnityPresetToApartment({ schemaVersion: '1.0.0', zones: null })
        ).toThrow();
    });

    it('matches unity/Apartment4A/Assets/Data/apartment4a-layout.json with 1:1 deepEqual parity', () => {
        const manifest = buildUnitySceneManifest(APARTMENT);
        const layoutPath = resolve(
            ROOT_DIR,
            'unity/Apartment4A/Assets/Data/apartment4a-layout.json'
        );
        const layoutJson = JSON.parse(readFileSync(layoutPath, 'utf8'));

        expect(manifest).toEqual(layoutJson);
    });

    it('maps camera yaw with <= 1e-4 forward-vector parity across all 4 viewpoints and round-trips camera poses', () => {
        const manifest = buildUnitySceneManifest(APARTMENT);
        expect(manifest.coordinateMapping.yawConversionDeg).toContain('+ 90');
        expect(manifest.spawn.yawDeg).toBeCloseTo(90, 6);

        for (const name of ['spawn', 'living', 'study', 'kitchen']) {
            const vp = manifest.viewpoints[name];
            expect(vp, `Missing viewpoint ${name}`).toBeDefined();

            const threeYaw = vp.source.yaw;
            const unityYawRad = (vp.yawDeg * Math.PI) / 180;

            // Under (x, y, z) -> (x, y, -z), Three.js forward (cos yaw, 0, sin yaw) maps to (cos yaw, 0, -sin yaw).
            // Unity Quaternion.Euler(0, yawDeg, 0) * Vector3.forward yields (sin yaw_u, 0, cos yaw_u).
            const expectedFx = Math.cos(threeYaw);
            const expectedFz = -Math.sin(threeYaw);
            const unityFx = Math.sin(unityYawRad);
            const unityFz = Math.cos(unityYawRad);

            expect(
                Math.abs(unityFx - expectedFx),
                `${name} forward.x mismatch`
            ).toBeLessThanOrEqual(1e-4);
            expect(
                Math.abs(unityFz - expectedFz),
                `${name} forward.z mismatch`
            ).toBeLessThanOrEqual(1e-4);

            // Round-trip camera export -> import -> re-export
            const exported = exportApartmentToUnityPreset({
                lessonId: 'triadic',
                cameraPose: {
                    position: { x: vp.source.x, y: vp.source.y, z: vp.source.z },
                    yaw: threeYaw,
                    pitch: vp.source.pitch
                }
            });
            expect(exported.camera.yawDeg).toBeCloseTo(vp.yawDeg, 6);
            expect(exported.camera.pitchDeg).toBeCloseTo(vp.pitchDeg, 6);

            const imported = importUnityPresetToApartment(exported);
            expect(imported.lessonId).toBe('triadic');
            expect(imported.camera.position.x).toBeCloseTo(vp.source.x, 6);
            expect(imported.camera.position.y).toBeCloseTo(vp.source.y, 6);
            expect(imported.camera.position.z).toBeCloseTo(vp.source.z, 6);
            expect(Math.cos(imported.camera.yaw)).toBeCloseTo(Math.cos(threeYaw), 5);
            expect(Math.sin(imported.camera.yaw)).toBeCloseTo(Math.sin(threeYaw), 5);
            expect(imported.camera.pitch).toBeCloseTo(vp.source.pitch, 6);
        }

        // Malformed camera objects rejected on import
        for (const badCam of [null, [], 'cam', 42]) {
            expect(() =>
                importUnityPresetToApartment({
                    schemaVersion: '1.0.0',
                    camera: badCam,
                    zones: {}
                })
            ).toThrow(/camera/i);
        }
    });

    it('maintains manifest parity for all 4 calibration trio items and per-zone light counts (living 5, study 3, kitchen 5)', () => {
        const manifest = buildUnitySceneManifest(APARTMENT);

        // All 4 coffee-table calibration trio items matching builder.js:1151-1185
        const trio = manifest.fixedProps.coffeeTableCalibrationTrio;
        expect(Object.keys(trio).sort()).toEqual([
            'grayCard',
            'matteSphere',
            'metallicCylinder',
            'pedestal'
        ]);
        expect(trio.pedestal.source).toEqual({ x: 1.05, y: 0.4375, z: -0.2 });
        expect(trio.matteSphere.source).toEqual({ x: 0.97, y: 0.515, z: -0.2 });
        expect(trio.metallicCylinder.source).toEqual({ x: 1.12, y: 0.52, z: -0.2 });
        expect(trio.grayCard.source).toEqual({ x: 1.05, y: 0.485, z: -0.14 });
        expect(trio.grayCard.position).toEqual({ x: 1.05, y: 0.485, z: 0.14 });

        // Aimed SpotLights matching builder.js:823-829 and 1561-1567
        expect(manifest.lights.kitchenHoodSpot).toMatchObject({
            zone: 'kitchen',
            type: 'SpotLight',
            position: { x: 5.69, y: 1.58, z: 1.05 },
            target: { x: 5.69, y: 0.92, z: 1.05 }
        });
        expect(manifest.lights.studyDeskSpot).toMatchObject({
            zone: 'study',
            type: 'SpotLight',
            position: { x: -4.41, y: 0.91, z: 3.65 },
            target: { x: -4.85, y: 0.74, z: 3.55 }
        });

        // Per-zone light counts: living 5, study 3, kitchen 5
        const counts = { living: 0, study: 0, kitchen: 0 };
        if (manifest.fixedProps.tvGlow) counts.living += 1;
        const lightGroups = [
            ...manifest.lights.cans,
            ...manifest.lights.pendants,
            manifest.lights.studySpot,
            manifest.lights.studyDeskSpot,
            manifest.lights.kitchenHoodSpot,
            ...manifest.lights.practicals
        ];
        for (const l of lightGroups) {
            if (l?.zone && Object.hasOwn(counts, l.zone)) {
                counts[l.zone] += 1;
            }
        }
        expect(counts).toEqual({ living: 5, study: 3, kitchen: 5 });
    });

    it('enforces C# Schema 1.0.0 parity ([0, 2] clamp, sceneName check, MaterialPropertyBlock, input & wall inset)', () => {
        const zoneCtrlCs = readFileSync(
            resolve(ROOT_DIR, 'unity/Apartment4A/Assets/Scripts/ApartmentZoneController.cs'),
            'utf8'
        );
        const walkCtrlCs = readFileSync(
            resolve(ROOT_DIR, 'unity/Apartment4A/Assets/Scripts/FirstPersonWalkController.cs'),
            'utf8'
        );
        const switchCs = readFileSync(
            resolve(ROOT_DIR, 'unity/Apartment4A/Assets/Scripts/WallLightSwitch.cs'),
            'utf8'
        );
        const builderCs = readFileSync(
            resolve(ROOT_DIR, 'unity/Apartment4A/Assets/Editor/Apartment4ASceneBuilder.cs'),
            'utf8'
        );

        // ApartmentZoneController.cs parity & URP fidelity
        expect(zoneCtrlCs).toMatch(/Mathf\.Clamp\([^)]*,\s*0f?,\s*2f?\)/);
        expect(zoneCtrlCs).not.toMatch(/z\.intensity\s*=\s*Mathf\.Clamp\([^)]*,\s*0f?,\s*3f?\)/);
        expect(zoneCtrlCs).toContain('"Apartment4A"');
        expect(zoneCtrlCs).toMatch(/sceneName/);
        expect(zoneCtrlCs).toContain('KelvinToColor(2700)');
        expect(zoneCtrlCs).toContain('MaterialPropertyBlock');
        expect(zoneCtrlCs).toContain('.linear');
        expect(zoneCtrlCs).not.toMatch(/\br\.material\b/);
        expect(zoneCtrlCs).toContain('baseIntensities');
        expect(zoneCtrlCs).toContain('TV_Glow');
        expect(zoneCtrlCs).toContain('tvScreen');
        expect(zoneCtrlCs).toMatch(/lamp\.enabled\s*=/);

        // FirstPersonWalkController.cs & WallLightSwitch.cs input parity
        expect(walkCtrlCs).toContain('3.2f');
        expect(walkCtrlCs).toContain('KeyCode.LeftShift');
        expect(walkCtrlCs).toContain('KeyCode.RightShift');
        expect(walkCtrlCs).toContain('GetMouseButtonDown(0)');
        expect(switchCs).toContain('4.0f');
        expect(switchCs).toMatch(/controller\s*==\s*null|controller\?/);

        // Apartment4ASceneBuilder.cs wall inset + grayCard + kitchenHoodSpot + studyDeskSpot
        expect(builderCs).toMatch(/t\s*\*\s*0\.5f|t\s*\/\s*2/);
        expect(builderCs).toContain('grayCard');
        expect(builderCs).toContain('kitchenHoodSpot');
        expect(builderCs).toContain('studyDeskSpot');
    });
});

describe('Unity Bridge Security Hardening', () => {
    it('parseUnityPresetJson validates string type, byte limits, depth limits, and plain-object root', () => {
        const valid = exportApartmentToUnityPreset({ lessonId: 'hsv' });
        const rawValid = JSON.stringify(valid);
        const parsed = parseUnityPresetJson(rawValid);
        expect(parsed.schemaVersion).toBe(UNITY_SCHEMA_VERSION);
        expect(parsed.sceneName).toBe('Apartment4A');

        // Rejects non-string inputs
        expect(() => parseUnityPresetJson(null)).toThrow();
        expect(() => parseUnityPresetJson(undefined)).toThrow();
        expect(() => parseUnityPresetJson(123)).toThrow();
        expect(() => parseUnityPresetJson({})).toThrow();

        // Rejects non-object top-level JSON
        expect(() => parseUnityPresetJson('[]')).toThrow();
        expect(() => parseUnityPresetJson('null')).toThrow();
        expect(() => parseUnityPresetJson('"hello"')).toThrow();

        // Rejects oversized payloads (default 65536 and custom maxBytes)
        const huge = JSON.stringify({ pad: 'a'.repeat(70000) });
        expect(() => parseUnityPresetJson(huge)).toThrow(/size|bytes/i);
        expect(() => parseUnityPresetJson(rawValid, { maxBytes: 32 })).toThrow(/size|bytes/i);

        // Rejects deeply nested objects and arrays (default 16 and custom maxDepth)
        let deepObj = '{"a":';
        for (let i = 0; i < 18; i++) deepObj += '{"a":';
        deepObj += '1' + '}'.repeat(19);
        expect(() => parseUnityPresetJson(deepObj)).toThrow(/depth/i);

        const deepArr = '{"a":' + '['.repeat(18) + '1' + ']'.repeat(18) + '}';
        expect(() => parseUnityPresetJson(deepArr)).toThrow(/depth/i);

        const shallowNested = '{"a":{"b":{"c":1}}}';
        expect(() => parseUnityPresetJson(shallowNested, { maxDepth: 2 })).toThrow(/depth/i);
        expect(parseUnityPresetJson(shallowNested, { maxDepth: 4 })).toEqual({
            a: { b: { c: 1 } }
        });

        // Strips prototype-pollution keys safely
        const poisoned =
            '{"schemaVersion":"1.0.0","sceneName":"Apartment4A","__proto__":{"polluted":true},"constructor":{"polluted":true},"zones":{}}';
        const safeParsed = parseUnityPresetJson(poisoned);
        expect({}.polluted).toBeUndefined();
        expect(Object.hasOwn(safeParsed, '__proto__')).toBe(false);
        expect(Object.hasOwn(safeParsed, 'constructor')).toBe(false);
    });

    it('importUnityPresetToApartment rejects invalid sceneName and malformed rig/zone entries while enforcing [0,2] zone clamp', () => {
        // Invalid sceneName when present
        expect(() =>
            importUnityPresetToApartment({
                schemaVersion: '1.0.0',
                sceneName: 'EvilScene',
                zones: {}
            })
        ).toThrow(/sceneName/i);
        expect(() =>
            importUnityPresetToApartment({
                schemaVersion: '1.0.0',
                sceneName: '',
                zones: {}
            })
        ).toThrow(/sceneName/i);
        expect(() =>
            importUnityPresetToApartment({
                schemaVersion: '1.0.0',
                sceneName: 42,
                zones: {}
            })
        ).toThrow(/sceneName/i);

        // Valid sceneName === 'Apartment4A' passes
        const ok = importUnityPresetToApartment({
            schemaVersion: '1.0.0',
            sceneName: 'Apartment4A',
            zones: { living: { intensity: 2.8 } }
        });
        expect(ok.zones.living.intensity).toBe(2);

        // Malformed rig entries rejected
        for (const badRig of [null, [], 'rig', 42, true]) {
            expect(() =>
                importUnityPresetToApartment({
                    schemaVersion: '1.0.0',
                    rig: badRig,
                    zones: {}
                })
            ).toThrow(/rig/i);
        }

        // Malformed zone entries rejected
        for (const badZone of [null, [], 'zone', 42, false]) {
            expect(() =>
                importUnityPresetToApartment({
                    schemaVersion: '1.0.0',
                    zones: { living: badZone }
                })
            ).toThrow(/zone/i);
        }

        // Inherited properties on zones object are ignored (Object.hasOwn)
        const inheritedZones = Object.create({
            living: { enabled: false, intensity: 0.2, color: '#112233', kelvin: 6500 }
        });
        const noProtoZones = Object.assign(Object.create(null), {
            schemaVersion: '1.0.0',
            zones: { study: { enabled: true, intensity: 1.5 } }
        });
        expect(importUnityPresetToApartment(noProtoZones).zones.study.intensity).toBe(1.5);
        // Non-plain prototype on zones is already rejected by record()
        expect(() =>
            importUnityPresetToApartment({ schemaVersion: '1.0.0', zones: inheritedZones })
        ).toThrow();
    });

    it('guards recursive merge() in buildUnitySceneManifest against prototype keys and excessive depth', () => {
        const protoPatch = JSON.parse(
            '{"__proto__":{"pollutedManifest":true},"constructor":{"prototype":{"pollutedManifest":true}},"prototype":{"pollutedManifest":true},"bounds":{"__proto__":{"pollutedBounds":true}}}'
        );
        const manifest = buildUnitySceneManifest(protoPatch);
        expect(manifest.sceneName).toBe('Apartment4A');
        expect({}.pollutedManifest).toBeUndefined();
        expect({}.pollutedBounds).toBeUndefined();

        // Depth > 16 throws
        const deepPatch = {};
        let cursor = deepPatch;
        for (let i = 0; i < 20; i++) {
            cursor.nested = {};
            cursor = cursor.nested;
        }
        expect(() => buildUnitySceneManifest(deepPatch)).toThrow(/depth/i);
    });
});

describe('Unity Project YAML, GUID & BuildSettings Integrity', () => {
    it('matches all MonoBehaviour m_Script GUIDs in Apartment4A.unity with .cs.meta GUIDs and links EditorBuildSettings', () => {
        const unityScenePath = resolve(
            ROOT_DIR,
            'unity/Apartment4A/Assets/Scenes/Apartment4A.unity'
        );
        const sceneMetaPath = `${unityScenePath}.meta`;
        const buildSettingsPath = resolve(
            ROOT_DIR,
            'unity/Apartment4A/ProjectSettings/EditorBuildSettings.asset'
        );

        const sceneYaml = readFileSync(unityScenePath, 'utf8');
        const buildSettingsYaml = readFileSync(buildSettingsPath, 'utf8');

        const scriptMetaDirs = [
            resolve(ROOT_DIR, 'unity/Apartment4A/Assets/Scripts'),
            resolve(ROOT_DIR, 'unity/Apartment4A/Assets/Editor')
        ];
        const validScriptGuids = new Set();
        for (const dir of scriptMetaDirs) {
            for (const file of collectFilesRecursive(dir)) {
                if (file.endsWith('.cs.meta')) {
                    const guid = extractMetaGuid(file);
                    expect(guid, `Missing GUID in ${file}`).toMatch(/^[0-9a-f]{32}$/);
                    validScriptGuids.add(guid);
                }
            }
        }
        expect(validScriptGuids.size).toBeGreaterThanOrEqual(5);

        const scriptRefs = [
            ...sceneYaml.matchAll(
                /m_Script:\s*\{fileID:\s*11500000,\s*guid:\s*([0-9a-f]{32}),\s*type:\s*3\}/g
            )
        ];
        expect(scriptRefs.length).toBeGreaterThan(0);

        for (const match of scriptRefs) {
            const guid = match[1];
            expect(
                validScriptGuids.has(guid),
                `Apartment4A.unity references unknown script GUID ${guid}`
            ).toBe(true);
        }

        const sceneGuid = extractMetaGuid(sceneMetaPath);
        expect(sceneGuid).toMatch(/^[0-9a-f]{32}$/);
        expect(buildSettingsYaml).toContain('Assets/Scenes/Apartment4A.unity');
        expect(buildSettingsYaml).toContain(`guid: ${sceneGuid}`);
    });

    it('matches kelvinToUnityHex with kelvinToHex across [1500, 1800, 2700, 4000, 6500, 10000, 12000]', () => {
        for (const k of [1500, 1800, 2700, 4000, 6500, 10000, 12000]) {
            expect(kelvinToUnityHex(k)).toBe(kelvinToHex(k));
        }
    });

    it('wires TV_Glow Light, flush tvScreen, and per-zone practical lights cleanly in Apartment4A.unity', () => {
        const unityScenePath = resolve(
            ROOT_DIR,
            'unity/Apartment4A/Assets/Scenes/Apartment4A.unity'
        );
        const sceneYaml = readFileSync(unityScenePath, 'utf8');
        const docs = sceneYaml.split(/^--- !u!/m).slice(1);

        const findGameObjectByName = (name) =>
            docs.find(
                (doc) => doc.startsWith('1 &') && new RegExp(`m_Name:\\s*${name}\\b`).test(doc)
            );
        const findDocByTypeAndId = (typeNum, fileId) =>
            docs.find(
                (doc) =>
                    doc.startsWith(`${typeNum} &${fileId}\n`) ||
                    doc.startsWith(`${typeNum} &${fileId}\r\n`)
            );

        // 1. TV_Glow has a Light (--- !u!108) component at (-5.08, 1.18, 0.0)
        const tvGlowGo = findGameObjectByName('TV_Glow');
        expect(tvGlowGo).toBeDefined();
        const tvGlowComps = [...tvGlowGo.matchAll(/component:\s*\{fileID:\s*(\d+)\}/g)].map(
            (m) => m[1]
        );
        const tvGlowTransform = tvGlowComps.map((id) => findDocByTypeAndId(4, id)).find(Boolean);
        const tvGlowLight = tvGlowComps.map((id) => findDocByTypeAndId(108, id)).find(Boolean);
        expect(tvGlowLight).toBeDefined();
        expect(tvGlowTransform).toContain('m_LocalPosition: {x: -5.08, y: 1.18, z: 0.0}');
        const tvGlowLightId = tvGlowLight.match(/^108 &(\d+)/)[1];

        // 2. tvScreen flush on tvConsole at (-5.625, 1.01, 0.0)
        const tvScreenGo = findGameObjectByName('tvScreen');
        expect(tvScreenGo).toBeDefined();
        const tvScreenComps = [...tvScreenGo.matchAll(/component:\s*\{fileID:\s*(\d+)\}/g)].map(
            (m) => m[1]
        );
        const tvScreenTransform = tvScreenComps
            .map((id) => findDocByTypeAndId(4, id))
            .find(Boolean);
        expect(tvScreenTransform).toContain('m_LocalPosition: {x: -5.625, y: 1.01, z: 0.0}');

        // 3. Living floorLamp, Study_Desk_Practical, Kitchen_UnderCabinet_Practical Light IDs
        const livingFloorLampGo = docs.find(
            (doc) =>
                doc.startsWith('1 &') && /m_Name:\s*practicals\b/.test(doc) && doc.includes('1700')
        );
        expect(livingFloorLampGo).toBeDefined();
        const livingFloorLampLightId = livingFloorLampGo
            .match(/component:\s*\{fileID:\s*(\d+)\}/g)
            .map((m) => m.match(/(\d+)/)[1])
            .find((id) => Boolean(findDocByTypeAndId(108, id)));
        expect(livingFloorLampLightId).toBeDefined();

        const studyDeskGo = findGameObjectByName('Study_Desk_Practical');
        expect(studyDeskGo).toBeDefined();
        const studyDeskLightId = [...studyDeskGo.matchAll(/component:\s*\{fileID:\s*(\d+)\}/g)]
            .map((m) => m[1])
            .find((id) => Boolean(findDocByTypeAndId(108, id)));
        expect(studyDeskLightId).toBeDefined();

        const kitchenUnderCabGo = findGameObjectByName('Kitchen_UnderCabinet_Practical');
        expect(kitchenUnderCabGo).toBeDefined();
        const kitchenUnderCabLightId = [
            ...kitchenUnderCabGo.matchAll(/component:\s*\{fileID:\s*(\d+)\}/g)
        ]
            .map((m) => m[1])
            .find((id) => Boolean(findDocByTypeAndId(108, id)));
        expect(kitchenUnderCabLightId).toBeDefined();

        // 4. ApartmentZoneController zone light wiring
        const zoneCtrlDoc = docs.find((doc) =>
            doc.includes('guid: 01d3c0ec3697aa4fc86be5ed5a448c86')
        );
        expect(zoneCtrlDoc).toBeDefined();

        const livingBlock = zoneCtrlDoc.match(/- id: living[\s\S]*?(?=- id: study)/)?.[0];
        const studyBlock = zoneCtrlDoc.match(/- id: study[\s\S]*?(?=- id: kitchen)/)?.[0];
        const kitchenBlock = zoneCtrlDoc.match(/- id: kitchen[\s\S]*/)?.[0];

        expect(livingBlock).toBeDefined();
        expect(livingBlock).toContain(`{fileID: ${tvGlowLightId}}`);
        expect(livingBlock).toContain(`{fileID: ${livingFloorLampLightId}}`);

        expect(studyBlock).toBeDefined();
        expect(studyBlock).toContain(`{fileID: ${studyDeskLightId}}`);
        expect(studyBlock).not.toContain(`{fileID: ${livingFloorLampLightId}}`);

        expect(kitchenBlock).toBeDefined();
        expect(kitchenBlock).toContain(`{fileID: ${kitchenUnderCabLightId}}`);
    });
});

describe('R1 Universal Non-Exclusivity Check (Unity, Scripts, Docs & Spec Files)', () => {
    it('contains zero UPCA exclusivity across unity/**, scripts/**, PRODUCT.md, DESIGN.md, apartment.html, src/**, docs/**, and README.md', () => {
        const forbidden = new RegExp(
            ['up' + 'ca', 'pca\\.edu\\.co', 'poli' + 'técnico', 'poli' + 'tecnico'].join('|'),
            'i'
        );

        const targets = [
            ...collectFilesRecursive(resolve(ROOT_DIR, 'unity')),
            ...collectFilesRecursive(resolve(ROOT_DIR, 'scripts')),
            ...collectFilesRecursive(resolve(ROOT_DIR, 'src')),
            ...collectFilesRecursive(resolve(ROOT_DIR, 'docs')),
            resolve(ROOT_DIR, 'PRODUCT.md'),
            resolve(ROOT_DIR, 'DESIGN.md'),
            resolve(ROOT_DIR, 'apartment.html'),
            resolve(ROOT_DIR, 'README.md')
        ];

        expect(targets.length).toBeGreaterThan(20);
        for (const filePath of targets) {
            expect(existsSync(filePath), `Expected file to exist: ${filePath}`).toBe(true);
            if (/\.(png|jpg|jpeg|webp|glb|bin|ico)$/i.test(filePath)) continue;
            const content = readFileSync(filePath, 'utf8');
            expect(content, `Institutional string found in ${filePath}`).not.toMatch(forbidden);
        }
    });
});
