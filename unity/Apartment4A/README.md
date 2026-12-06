# ChromaLab · Apartment 4A

ChromaLab is an open educational virtual laboratory for anyone. Use the three independently controlled lighting zones and the studio rig to compare how matte and metallic surfaces respond to changes in illumination.

ChromaLab es un laboratorio virtual educativo abierto a cualquier persona. Entra al apartamento, cambia la iluminación desde los interruptores y observa la esfera mate y el cilindro metálico en la mesa de centro.

## Open the project on macOS

The evaluation host has neither Unity Hub nor Unity Editor preinstalled. Homebrew encountered a sandbox TLS certificate failure (curl error 60). The Editor and WebGL Build Support require a multi-GB download. Use the following commands in a normal macOS terminal, starting in the repository root.

```sh
brew install --cask unity-hub
open -a "Unity Hub"
```

In Hub, select **Sign in** and complete the Unity ID flow in your browser. Under **Preferences → Licenses → Add**, activate Unity Personal if eligible, or activate your assigned Pro license. Complete the interactive license workflow before starting the Editor.

Install the pinned Apple Silicon Editor and WebGL toolchain with the Hub CLI.

```sh
HUB="/Applications/Unity Hub.app/Contents/MacOS/Unity Hub"
VERSION=2022.3.55f1
"$HUB" -- --headless install --version "$VERSION" --changeset 9f374180d209 --architecture arm64 --module webgl --childModules
```

Open the project using Hub’s default Editor installation path.

```sh
PROJECT="$PWD/unity/Apartment4A"
EDITOR="/Applications/Unity/Hub/Editor/2022.3.55f1/Unity.app/Contents/MacOS/Unity"
"$EDITOR" -projectPath "$PROJECT"
```

The first graphical import creates the Universal Render Pipeline asset, materials and scene from the layout. Open **Assets/Scenes/Apartment4A.unity** and press Play. To regenerate after editing the manifest, choose **ChromaLab → Build Apartment 4A Scene**. Rebuilding replaces that scene. To try Unity 6, open a copy with a Unity 6 Editor and allow the Editor and Package Manager to upgrade the project and its rendering packages.

Close the graphical Editor before launching the command-line build for the same project. The output is written under **Builds/WebGL** inside the project and the process exits with an error if Unity reports a failed build.

```sh
PROJECT="$PWD/unity/Apartment4A"
EDITOR="/Applications/Unity/Hub/Editor/2022.3.55f1/Unity.app/Contents/MacOS/Unity"
"$EDITOR" -batchmode -quit -projectPath "$PROJECT" -buildTarget WebGL \
  -executeMethod ChromaLab.Apartment4A.Editor.Apartment4ASceneBuilder.BuildWebGL \
  -logFile "$PROJECT/webgl-build.log"
```

The interactive equivalent is **ChromaLab → Build WebGL**. Version and platform downloads are listed in the [Unity release archive](https://unity.com/releases/editor/whats-new/2022.3.55f1).

## Walk and interact · Recorrido

| Input                                  | Action / Acción                                                     |
| -------------------------------------- | ------------------------------------------------------------------- |
| W A S D, Shift                         | Walk, sprint / caminar, correr                                      |
| Right-drag                             | Look around / mirar                                                 |
| Click a switch, or face it and press E | Toggle its zone / encender o apagar la zona                         |
| 1, 2, 3, 4                             | Entry, living room, study, kitchen / entrada, sala, estudio, cocina |

## Coordinates and presets

Both scenes use metres. Inputs to the JavaScript exporter use Three.js coordinates, including the nested camera form with angles in degrees. The JSON preset stores Unity coordinates. Pass its camera directly to the Unity walker.

| Three.js source               | Unity target                             |
| ----------------------------- | ---------------------------------------- |
| x, east                       | x                                        |
| y, up                         | y                                        |
| z, south                      | −z, north positive                       |
| Camera yaw and pitch, radians | Negate each angle and convert to degrees |
| Camera yaw and pitch, degrees | Negate each angle                        |

From the repository root, the following ESM example creates a preset, recovers its lighting state, and reads the geometry manifest.

```js
import {
  exportApartmentToUnityPreset,
  importUnityPresetToApartment,
  buildUnitySceneManifest
} from "./src/apartment/unity-bridge.js";

const preset = exportApartmentToUnityPreset({
  lessonId: "hsv",
  cameraPose: { x: -4.55, y: 1.62, z: 1.7, yaw: 0, pitch: 0 }
});
const json = JSON.stringify(preset);
const lightingState = importUnityPresetToApartment(JSON.parse(json));
const layout = buildUnitySceneManifest();
```

Schema **1.0.0** includes the scene name, lesson ID, export timestamp, rig enable state, intensity and focal point, three named zones, and camera pose. Each zone carries an enable state, intensity from 0 to 3, a six-digit hex color, and a nullable Kelvin value. Kelvin takes precedence for rendering when present. In Unity, call **ApartmentZoneController.ImportPreset(json)** to apply the lighting and camera, or **ExportPreset()** to read the current preset. In JavaScript the importer returns the zone and rig controls.
