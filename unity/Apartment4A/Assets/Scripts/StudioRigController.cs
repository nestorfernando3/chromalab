using System;
using System.Collections.Generic;
using UnityEngine;

namespace ChromaLab.Apartment4A {
public class StudioRigController : MonoBehaviour {
    struct RigLampSpec {
        public Vector3 threeOffset;
        public float baseIntensity;
        public string hexColor;
        public bool enabled;
    }

    struct LessonRigSpec {
        public RigLampSpec key;
        public RigLampSpec fill;
        public RigLampSpec back;
    }

    static readonly Dictionary<string, LessonRigSpec> LessonPresets =
        new Dictionary<string, LessonRigSpec>(StringComparer.OrdinalIgnoreCase) {
            {
                "hsv",
                new LessonRigSpec {
                    key = new RigLampSpec { threeOffset = new Vector3(2.5f, 3.2f, 2.0f), baseIntensity = 3.0f, hexColor = "#4cb3e6", enabled = true },
                    fill = new RigLampSpec { threeOffset = new Vector3(-2.0f, 2.2f, 2.5f), baseIntensity = 0.6f, hexColor = "#e67f4c", enabled = true },
                    back = new RigLampSpec { threeOffset = new Vector3(0f, 2.8f, -2.5f), baseIntensity = 1.2f, hexColor = "#e67f4c", enabled = true }
                }
            },
            {
                "complementary",
                new LessonRigSpec {
                    key = new RigLampSpec { threeOffset = new Vector3(2.5f, 3.2f, 2.0f), baseIntensity = 3.2f, hexColor = "#52b1e0", enabled = true },
                    fill = new RigLampSpec { threeOffset = new Vector3(-2.0f, 2.2f, 2.5f), baseIntensity = 0.6f, hexColor = "#e08152", enabled = true },
                    back = new RigLampSpec { threeOffset = new Vector3(0f, 2.8f, -2.5f), baseIntensity = 1.5f, hexColor = "#e08152", enabled = true }
                }
            },
            {
                "analogous",
                new LessonRigSpec {
                    key = new RigLampSpec { threeOffset = new Vector3(2.5f, 3.2f, 2.0f), baseIntensity = 2.8f, hexColor = "#64d877", enabled = true },
                    fill = new RigLampSpec { threeOffset = new Vector3(-2.0f, 2.2f, 2.5f), baseIntensity = 0.7f, hexColor = "#64d8b1", enabled = true },
                    back = new RigLampSpec { threeOffset = new Vector3(-2.0f, 3.2f, -1.5f), baseIntensity = 1.5f, hexColor = "#64c5d8", enabled = true }
                }
            },
            {
                "triadic",
                new LessonRigSpec {
                    key = new RigLampSpec { threeOffset = new Vector3(2.5f, 3.2f, 2.0f), baseIntensity = 3.0f, hexColor = "#4c80e6", enabled = true },
                    fill = new RigLampSpec { threeOffset = new Vector3(-2.0f, 2.2f, 2.5f), baseIntensity = 0.6f, hexColor = "#e64c7f", enabled = true },
                    back = new RigLampSpec { threeOffset = new Vector3(-2.0f, 3.2f, -1.5f), baseIntensity = 1.8f, hexColor = "#7fe64c", enabled = true }
                }
            },
            {
                "contrast",
                new LessonRigSpec {
                    key = new RigLampSpec { threeOffset = new Vector3(2.8f, 3.8f, 1.4f), baseIntensity = 3.0f, hexColor = "#ffffff", enabled = true },
                    fill = new RigLampSpec { threeOffset = new Vector3(-2.2f, 1.4f, 2.2f), baseIntensity = 0.3f, hexColor = "#8888ff", enabled = true },
                    back = new RigLampSpec { threeOffset = new Vector3(-1.6f, 3.5f, -2.2f), baseIntensity = 2.0f, hexColor = "#ffaa44", enabled = true }
                }
            },
            {
                "semiotics",
                new LessonRigSpec {
                    key = new RigLampSpec { threeOffset = new Vector3(3.6f, 2.1f, 0.6f), baseIntensity = 3.0f, hexColor = "#ffcccc", enabled = true },
                    fill = new RigLampSpec { threeOffset = new Vector3(-2.6f, 1.8f, 1.8f), baseIntensity = 0.8f, hexColor = "#ccddff", enabled = true },
                    back = new RigLampSpec { threeOffset = new Vector3(-2.4f, 3.4f, -2.6f), baseIntensity = 1.5f, hexColor = "#ffeecc", enabled = true }
                }
            },
            {
                "temperature",
                new LessonRigSpec {
                    key = new RigLampSpec { threeOffset = new Vector3(2.5f, 3.2f, 2.0f), baseIntensity = 2.8f, hexColor = "#ffd4a0", enabled = true },
                    fill = new RigLampSpec { threeOffset = new Vector3(-2.0f, 2.2f, 2.5f), baseIntensity = 0.5f, hexColor = "#a0c8ff", enabled = true },
                    back = new RigLampSpec { threeOffset = new Vector3(-2.0f, 3.2f, -1.5f), baseIntensity = 1.5f, hexColor = "#ffffff", enabled = true }
                }
            },
            {
                "perceptual",
                new LessonRigSpec {
                    key = new RigLampSpec { threeOffset = new Vector3(2.4f, 3.1f, 2.0f), baseIntensity = 2.8f, hexColor = "#a69c00", enabled = true },
                    fill = new RigLampSpec { threeOffset = new Vector3(-2.2f, 2.2f, 2.3f), baseIntensity = 1.0f, hexColor = "#4c99f8", enabled = true },
                    back = new RigLampSpec { threeOffset = new Vector3(-1.8f, 3.1f, -1.8f), baseIntensity = 1.6f, hexColor = "#bd76db", enabled = true }
                }
            },
            {
                "sandbox",
                new LessonRigSpec {
                    key = new RigLampSpec { threeOffset = new Vector3(0f, 3.0f, 2.0f), baseIntensity = 0f, hexColor = "#ffffff", enabled = false },
                    fill = new RigLampSpec { threeOffset = new Vector3(0f, 3.0f, 2.0f), baseIntensity = 1.0f, hexColor = "#ffffff", enabled = true },
                    back = new RigLampSpec { threeOffset = new Vector3(0f, 2.8f, -2.0f), baseIntensity = 0f, hexColor = "#ffffff", enabled = false }
                }
            }
        };

    public Vector3 focalPoint = new Vector3(1.5f, 0.9f, -0.2f);
    public bool rigEnabled = true;
    [Range(0f, 3f)] public float intensity = 1.35f;
    public string lessonId = "hsv";

    void Start() {
        Apply(rigEnabled, intensity, lessonId);
    }

    Vector3 AdaptThreePositionToUnity(Vector3 threePos) {
        // Mirror adaptPresetForApartment (x/z * 0.65 around focalPoint, y * 0.74, Z inverted for Unity)
        float threeFocalZ = -focalPoint.z;
        float x = Mathf.Clamp(focalPoint.x + threePos.x * 0.65f, -5.25f, 5.25f);
        float y = Mathf.Clamp(threePos.y * 0.74f, 0.85f, 2.45f);
        float threeZ = Mathf.Clamp(threeFocalZ + threePos.z * 0.65f, -3.5f, 3.5f);
        return new Vector3(x, y, -threeZ);
    }

    public void Apply(bool on, float power) {
        Apply(on, power, lessonId);
    }

    public void Apply(bool on, float power, string nextLessonId) {
        rigEnabled = on;
        intensity = Mathf.Clamp(power, 0f, 3f);
        if (!string.IsNullOrEmpty(nextLessonId) && LessonPresets.ContainsKey(nextLessonId)) {
            lessonId = nextLessonId;
        } else if (string.IsNullOrEmpty(lessonId) || !LessonPresets.ContainsKey(lessonId)) {
            lessonId = "hsv";
        }

        LessonRigSpec preset = LessonPresets[lessonId];
        foreach (var lamp in GetComponentsInChildren<Light>()) {
            RigLampSpec spec;
            if (string.Equals(lamp.name, "Fill", StringComparison.OrdinalIgnoreCase)) {
                spec = preset.fill;
            } else if (string.Equals(lamp.name, "Back", StringComparison.OrdinalIgnoreCase)) {
                spec = preset.back;
            } else {
                spec = preset.key;
            }

            lamp.transform.position = AdaptThreePositionToUnity(spec.threeOffset);
            lamp.transform.LookAt(focalPoint);
            if (ColorUtility.TryParseHtmlString(spec.hexColor, out var c)) {
                lamp.color = c;
            }
            bool active = rigEnabled && spec.enabled && spec.baseIntensity > 0f;
            lamp.enabled = active;
            lamp.intensity = active ? spec.baseIntensity * intensity : 0f;
        }
    }
}
}
