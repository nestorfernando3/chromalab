# ChromaLab · Apartment 4A

> **Optional Companion / Proyecto opcional:** The ChromaLab browser laboratory (`index.html` for Apartment 4A and `studio.html` for 3D Studio, with backward-compatible redirect at `apartment.html`) runs **100% standalone** in modern desktop and mobile browsers without Unity or a Unity license. No lesson, workshop prompt, or assessment criterion requires installing Unity. This `unity/Apartment4A` URP project is an optional companion for learners and educators who already have their own Unity Hub and Unity Editor installation under Unity's licensing terms and want to explore exported JSON lighting presets in a real-time engine.

ChromaLab is an open educational virtual laboratory for anyone. Use the three independently controlled lighting zones and the studio rig to compare how the coffee-table calibration trio (matte diffuse sphere, brushed metal cylinder, and neutral gray card) responds to changes in illumination.

ChromaLab es un laboratorio virtual educativo abierto a cualquier persona. Entra al apartamento, cambia la iluminación desde los interruptores y observa cómo responden los tres testigos de calibración sobre la mesa de centro (esfera difusa mate, cilindro de metal cepillado y tarjeta gris neutra).

## Open the project on macOS

The Unity Editor and WebGL Build Support require a multi-GB download and your own Unity ID and license. Starting from the repository root in a macOS terminal:

```sh
brew install --cask unity-hub
open -a "Unity Hub"
```

In Hub, select **Sign in** and complete the Unity ID flow in your browser. Under **Preferences > Licenses > Add**, activate Unity Personal if eligible, or activate your assigned Pro license. Complete the interactive license workflow before starting the Editor.

Install the pinned Apple Silicon Editor and WebGL toolchain with the Hub CLI:

```sh
HUB="/Applications/Unity Hub.app/Contents/MacOS/Unity Hub"
VERSION=2022.3.55f1
"$HUB" -- --headless install --version "$VERSION" --changeset 9f374180d209 --architecture arm64 --module webgl --childModules
```

Open the project using Hub’s default Editor installation path:

```sh
PROJECT="$PWD/unity/Apartment4A"
EDITOR="/Applications/Unity/Hub/Editor/2022.3.55f1/Unity.app/Contents/MacOS/Unity"
"$EDITOR" -projectPath "$PROJECT"
```

The first graphical import creates the Universal Render Pipeline asset, materials, and scene from the layout manifest (`Assets/Data/apartment4a-layout.json`). Open **Assets/Scenes/Apartment4A.unity** and press Play. To regenerate after editing the manifest, choose **ChromaLab > Build Apartment 4A Scene**. Rebuilding replaces that scene. To try Unity 6, open a copy with a Unity 6 Editor and allow the Editor and Package Manager to upgrade the project and its rendering packages.

Close the graphical Editor before launching the command-line build for the same project. The output is written under **Builds/WebGL** inside the project and the process exits with an error if Unity reports a failed build:

```sh
PROJECT="$PWD/unity/Apartment4A"
EDITOR="/Applications/Unity/Hub/Editor/2022.3.55f1/Unity.app/Contents/MacOS/Unity"
"$EDITOR" -batchmode -quit -projectPath "$PROJECT" -buildTarget WebGL \
  -executeMethod ChromaLab.Apartment4A.Editor.Apartment4ASceneBuilder.BuildWebGL \
  -logFile "$PROJECT/webgl-build.log"
```

The interactive equivalent is **ChromaLab > Build WebGL**. Version and platform downloads are listed in the [Unity release archive](https://unity.com/releases/editor/whats-new/2022.3.55f1).

## Unity Editor / Player controls · Controles en Unity Editor / Player

These controls apply inside the **Unity Editor and Unity Player** build (they differ from the standalone browser Apartment 4A controls, which use pointer-lock look, `W A S D` or Arrow keys, and mobile dual touch pads).

| Unity Editor / Player Input                                                            | Action / Acción                                                                                    |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `W A S D`, `Left Shift` / `Right Shift`                                                | Walk, sprint / caminar, correr                                                                     |
| Right-drag (or locked cursor look)                                                     | Look around / mirar                                                                                |
| `L` / `Esc`                                                                            | Toggle cursor lock / release cursor lock (`Alternar bloqueo del cursor / liberar cursor`)          |
| Face a switch and press `E` or left-click (`≤ 3.2 m` locked / `≤ 4.0 m` pointer click) | Toggle its zone / encender o apagar la zona                                                        |
| `1`, `2`, `3`, `4`, `5` (top row or Numpad `1`–`5`)                                    | Entry, living room, study, kitchen, calibration trio / entrada, sala, estudio, cocina, calibración |

### Optional Mono / Grayscale Value Inspection in URP (`ColorAdjustments`)

Full CVD simulation and the instant `M` Mono luminance toggle are built into the standalone browser laboratory (`index.html` and `studio.html`). To mirror grayscale value inspection inside the Unity URP Editor companion:

1. Select **Main Camera** and enable **Rendering > Post Processing** (`Camera.renderPostProcessing = true`).
2. Create an empty GameObject with a global **Volume** component (`Is Global = true`) and assign a new Volume Profile.
3. Click **Add Override > Post-processing > ColorAdjustments**, enable **Saturation**, and set it to `-100` (toggle the Volume component on/off to compare full-color vs. Mono luminance values).

## Coordinates, calibration manifest, and presets

Both scenes use metres. Inputs to the JavaScript exporter use Three.js coordinates (where `yaw = 0` faces `+X` east with `forward = (cos yaw, 0, sin yaw)`). The JSON preset stores Unity left-handed coordinates (`+Z` north). Pass its camera directly to the Unity walker.

| Three.js source                       | Unity target                                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `x`, east                             | `x`                                                                                               |
| `y`, up                               | `y`                                                                                               |
| `z`, south                            | `-z`, north positive                                                                              |
| Camera `yaw` (radians, `0 = +X` east) | `yawDeg = (yaw * 180 / Math.PI) + 90` (normalized so Unity forward matches `(cos yaw, -sin yaw)`) |
| Camera `pitch` (radians)              | `-pitch * 180 / Math.PI` (negated degrees; degree inputs negate pitch directly)                   |

From the repository root, the following ESM example creates a preset, safely parses raw JSON, recovers its lighting and camera state, and reads the geometry manifest:

```js
import {
  exportApartmentToUnityPreset,
  parseUnityPresetJson,
  importUnityPresetToApartment,
  buildUnitySceneManifest
} from "./src/apartment/unity-bridge.js";

const preset = exportApartmentToUnityPreset({
  lessonId: "hsv",
  cameraPose: { x: -4.55, y: 1.62, z: 1.7, yaw: 0, pitch: 0 }
});
const json = JSON.stringify(preset);
const parsed = parseUnityPresetJson(json);
const lightingState = importUnityPresetToApartment(parsed);
const layout = buildUnitySceneManifest();
```

### Schema `1.0.0` & Validation Bounds

- **Scene & metadata:** Schema `1.0.0` includes `sceneName` (validated against `"Apartment4A"` when present in both JavaScript `importUnityPresetToApartment` and C# `ApartmentZoneController.ImportPreset`), `lessonId`, export timestamp, studio `rig` state, three named `zones` (`living`, `study`, `kitchen`), and `camera` pose.
- **Intensity ranges:**
  - **Zones (`living`, `study`, `kitchen`):** clamped to `[0, 2]` in both JavaScript (`unity-bridge.js`, `apartment-lighting.js`, web UI sliders) and Unity C# (`ApartmentZoneController`).
  - **Studio rig (`rig.intensity`):** clamped to `[0, 3]` in the bridge schema (the browser Apartment 4A slider spans `0` to `2.5`).
- **Color & Kelvin precedence:** Each zone carries `enabled`, `intensity` (`0` to `2`), a six-digit hex `color`, and a nullable `kelvin` (`1800`–`10000`). When `kelvin` is present, Kelvin takes precedence for rendering in both JavaScript import and Unity `ApartmentZoneController.Tint()`; invalid hex strings fall back to warm `2700K` (`#ffc98a`).
- **Safe JSON parsing (`parseUnityPresetJson` & C# `ImportPreset`):** Both JavaScript (`parseUnityPresetJson`) and Unity C# (`ApartmentZoneController.ImportPreset`) enforce a `64 KiB` (`65536` UTF-8 bytes) payload limit, a maximum nesting depth of `16`, leading UTF-8 BOM tolerance, plain-object root validation, and atomic parse-then-apply (no partial scene mutations on error). JavaScript additionally enforces a `1024`-entry node cap and strips prototype-pollution keys (`__proto__`, `constructor`, `prototype`) across objects and nested arrays.
- **Calibration trio & layout manifest:** `Assets/Data/apartment4a-layout.json` maintains 1:1 parity with `buildUnitySceneManifest()`, including all 5 viewpoints (`spawn`, `living`, `study`, `kitchen`, `calibration`) and all three coffee-table calibration witnesses (**matte diffuse sphere**, **brushed metal cylinder**, and **neutral gray card**) alongside the practical fixtures for each zone.
- **Unity & JS entry points (in-memory & path-safe file I/O):** In Unity, call `ApartmentZoneController.ImportPreset(json)` / `ExportPreset()` for in-memory JSON strings, or `SavePresetToFile(fileName)` / `LoadPresetFromFile(fileName)` for path-safe disk I/O strictly confined to `Application.persistentDataPath/Presets` (rejecting rooted paths, `..` traversal, directory separators, non-`.json` names, and files exceeding `65536` bytes prior to reading). In JavaScript, `importUnityPresetToApartment(parsed)` returns the sanitized zone/rig controls, always includes a sanitized `lessonId` (`<= 64` chars, defaulting to `"hsv"`), and clamps any imported `camera` pose strictly inside apartment bounds and `[-1.45, 1.45]` pitch radians.
