using System;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ChromaLab.Apartment4A {
public class ApartmentZoneController : MonoBehaviour {
    [Serializable] public class Zone {
        public string id;
        public bool enabled = true;
        public float intensity = 1f;
        public string color = "#ffc98a";
        public int kelvin = 2700; // Zero represents an explicit tint.
        public Light[] lights;
        public Renderer[] emitters;
        public WallLightSwitch plate;

        [NonSerialized] internal float[] baseIntensities;
        [NonSerialized] internal Color[] baseLightColors;
        [NonSerialized] internal bool[] preserveLightTint;
        [NonSerialized] internal Color[] baseEmitterColors;
        [NonSerialized] internal bool[] preserveEmitterTint;
        [NonSerialized] internal Color[] currentEmissionColors;
    }

    public Zone[] zones;
    public StudioRigController rig;
    public FirstPersonWalkController walker;
    public string lessonId = "hsv";

    static readonly int[] temperatures = { 1800, 2700, 4000, 6500, 10000 };
    static readonly Color32[] anchors = {
        new Color32(255, 158, 66, 255),
        new Color32(255, 201, 138, 255),
        new Color32(255, 241, 224, 255),
        new Color32(201, 224, 255, 255),
        new Color32(166, 200, 255, 255)
    };
    static readonly int EmissionColorId = Shader.PropertyToID("_EmissionColor");
    static readonly Regex HexColorRegex = new Regex("^#[0-9a-fA-F]{6}$", RegexOptions.Compiled);
    static readonly Regex LessonIdRegex = new Regex("^[a-zA-Z0-9_-]+$", RegexOptions.Compiled);

    MaterialPropertyBlock mpb;

    public static Color KelvinToColor(int k) {
        int clamped = Mathf.Clamp(k, temperatures[0], temperatures[temperatures.Length - 1]);
        for (int i = 1; i < temperatures.Length; i++)
            if (clamped <= temperatures[i])
                return Color.Lerp(
                    anchors[i - 1],
                    anchors[i],
                    Mathf.InverseLerp(temperatures[i - 1], temperatures[i], clamped)
                );
        return anchors[anchors.Length - 1];
    }

    static Color Tint(Zone z) {
        if (z == null) return KelvinToColor(2700);
        if (z.kelvin > 0) return KelvinToColor(z.kelvin);
        if (!string.IsNullOrEmpty(z.color) && ColorUtility.TryParseHtmlString(z.color, out var c))
            return c;
        return KelvinToColor(2700);
    }

    static void InitializeZoneDefaults(Zone z) {
        if (z == null) return;
        if (z.lights != null) {
            int n = z.lights.Length;
            z.baseIntensities = new float[n];
            z.baseLightColors = new Color[n];
            z.preserveLightTint = new bool[n];
            for (int i = 0; i < n; i++) {
                var lamp = z.lights[i];
                if (!lamp) {
                    z.baseIntensities[i] = 1f;
                    z.baseLightColors[i] = KelvinToColor(2700);
                    continue;
                }
                z.baseIntensities[i] = lamp.intensity > 0f ? lamp.intensity : 1f;
                z.baseLightColors[i] = lamp.color;
                z.preserveLightTint[i] = string.Equals(
                    lamp.gameObject.name,
                    "TV_Glow",
                    StringComparison.OrdinalIgnoreCase
                );
            }
        }
        if (z.emitters != null) {
            int m = z.emitters.Length;
            z.baseEmitterColors = new Color[m];
            z.preserveEmitterTint = new bool[m];
            z.currentEmissionColors = new Color[m];
            for (int i = 0; i < m; i++) {
                var r = z.emitters[i];
                if (!r) {
                    z.baseEmitterColors[i] = Color.white;
                    continue;
                }
                string goName = r.gameObject.name;
                bool keepTint =
                    string.Equals(goName, "tvScreen", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(goName, "monitor", StringComparison.OrdinalIgnoreCase);
                z.preserveEmitterTint[i] = keepTint;
                var sharedMat = r.sharedMaterial;
                Color baseCol = Color.white;
                if (sharedMat != null) {
                    if (sharedMat.HasProperty("_BaseColor")) baseCol = sharedMat.GetColor("_BaseColor");
                    else if (sharedMat.HasProperty("_Color")) baseCol = sharedMat.color;
                }
                z.baseEmitterColors[i] = baseCol;
                z.currentEmissionColors[i] = Color.black;
            }
        }
    }

    void Sync(Zone z) {
        if (z != null && z.plate != null) z.plate.SetState(z.enabled, Tint(z));
    }

    void Start() {
        mpb = new MaterialPropertyBlock();
        if (zones == null) return;
        foreach (var z in zones) {
            if (z == null) continue;
            InitializeZoneDefaults(z);
            Sync(z);
        }
    }

    public void Toggle(string id) {
        if (zones == null || string.IsNullOrEmpty(id)) return;
        foreach (var z in zones) {
            if (z != null && z.id == id) {
                z.enabled = !z.enabled;
                Sync(z);
            }
        }
    }

    void Update() {
        if (zones == null) return;
        if (mpb == null) mpb = new MaterialPropertyBlock();
        float t = 1f - Mathf.Exp(-10f * Time.deltaTime);
        foreach (var z in zones) {
            if (z == null) continue;
            if ((z.lights != null && (z.baseIntensities == null || z.baseIntensities.Length != z.lights.Length)) ||
                (z.emitters != null && (z.currentEmissionColors == null || z.currentEmissionColors.Length != z.emitters.Length))) {
                InitializeZoneDefaults(z);
            }

            Color zoneTint = Tint(z);
            float power = z.enabled ? Mathf.Clamp(z.intensity, 0f, 2f) : 0f;

            if (z.lights != null) {
                for (int i = 0; i < z.lights.Length; i++) {
                    var lamp = z.lights[i];
                    if (!lamp) continue;
                    float baseInt = z.baseIntensities != null && i < z.baseIntensities.Length
                        ? z.baseIntensities[i]
                        : 1f;
                    bool keepTint = z.preserveLightTint != null && i < z.preserveLightTint.Length && z.preserveLightTint[i];
                    Color targetColor = keepTint && z.baseLightColors != null && i < z.baseLightColors.Length
                        ? z.baseLightColors[i]
                        : zoneTint;
                    float targetIntensity = baseInt * power;
                    lamp.intensity = Mathf.Lerp(lamp.intensity, targetIntensity, t);
                    lamp.color = Color.Lerp(lamp.color, targetColor, t);
                    lamp.enabled = z.enabled || lamp.intensity > 0.005f;
                }
            }

            if (z.emitters != null) {
                for (int i = 0; i < z.emitters.Length; i++) {
                    var r = z.emitters[i];
                    if (!r) continue;
                    bool keepTint = z.preserveEmitterTint != null && i < z.preserveEmitterTint.Length && z.preserveEmitterTint[i];
                    Color emitTint = keepTint && z.baseEmitterColors != null && i < z.baseEmitterColors.Length
                        ? z.baseEmitterColors[i]
                        : zoneTint;
                    Color targetHdr = new Color(emitTint.r, emitTint.g, emitTint.b, 1f).linear * power;
                    Color prev = z.currentEmissionColors != null && i < z.currentEmissionColors.Length
                        ? z.currentEmissionColors[i]
                        : Color.black;
                    Color next = Color.Lerp(prev, targetHdr, t);
                    if (z.currentEmissionColors != null && i < z.currentEmissionColors.Length)
                        z.currentEmissionColors[i] = next;
                    r.GetPropertyBlock(mpb);
                    mpb.SetColor(EmissionColorId, next);
                    r.SetPropertyBlock(mpb);
                }
            }
        }
    }

    static JObject Point(Vector3 v) => new JObject { { "x", v.x }, { "y", v.y }, { "z", v.z } };

    static float ReadFiniteFloat(JToken token, float fallback, string fieldName) {
        if (token == null || token.Type == JTokenType.Null) return fallback;
        if (token.Type != JTokenType.Float && token.Type != JTokenType.Integer)
            throw new ArgumentException($"Field '{fieldName}' must be a finite number");
        float val = token.Value<float>();
        if (float.IsNaN(val) || float.IsInfinity(val))
            throw new ArgumentException($"Field '{fieldName}' must be finite");
        return val;
    }

    public string ExportPreset() {
        var values = new JObject();
        if (zones != null) {
            foreach (var z in zones) {
                if (z == null || string.IsNullOrEmpty(z.id)) continue;
                values[z.id] = new JObject {
                    { "enabled", z.enabled },
                    { "intensity", Mathf.Clamp(z.intensity, 0f, 2f) },
                    { "color", z.kelvin > 0 ? "#" + ColorUtility.ToHtmlStringRGB(KelvinToColor(z.kelvin)).ToLowerInvariant() : z.color },
                    { "kelvin", z.kelvin == 0 ? JValue.CreateNull() : new JValue(z.kelvin) }
                };
            }
        }

        bool rigOn = rig != null ? rig.rigEnabled : true;
        float rigInt = rig != null ? Mathf.Clamp(rig.intensity, 0f, 3f) : 1.35f;
        Vector3 rigFocal = rig != null ? rig.focalPoint : new Vector3(1.5f, 0.9f, -0.2f);
        Transform tr = walker != null ? walker.transform : (Camera.main != null ? Camera.main.transform : transform);

        var root = new JObject {
            { "schemaVersion", "1.0.0" },
            { "sceneName", "Apartment4A" },
            { "lessonId", !string.IsNullOrEmpty(lessonId) && LessonIdRegex.IsMatch(lessonId) ? lessonId : "hsv" },
            { "zones", values },
            {
                "rig",
                new JObject {
                    { "enabled", rigOn },
                    { "intensity", rigInt },
                    { "focalPoint", Point(rigFocal) }
                }
            },
            {
                "camera",
                new JObject {
                    { "position", Point(tr != null ? tr.position : Vector3.zero) },
                    { "yawDeg", tr != null ? Mathf.DeltaAngle(0f, tr.eulerAngles.y) : 90f },
                    { "pitchDeg", tr != null ? Mathf.DeltaAngle(0f, tr.eulerAngles.x) : 0f }
                }
            },
            { "exportedAt", DateTime.UtcNow.ToString("o") }
        };
        return root.ToString();
    }

    public void ImportPreset(string json) {
        if (string.IsNullOrWhiteSpace(json))
            throw new ArgumentException("Preset JSON cannot be null or empty");

        JObject p;
        try {
            p = JObject.Parse(json);
        } catch (Exception ex) {
            throw new ArgumentException("Malformed apartment preset JSON", ex);
        }

        if (p["schemaVersion"]?.Type != JTokenType.String || (string)p["schemaVersion"] != "1.0.0")
            throw new ArgumentException("Unsupported preset schemaVersion");

        var sceneToken = p["sceneName"];
        if (sceneToken != null && sceneToken.Type != JTokenType.Null) {
            if (sceneToken.Type != JTokenType.String || (string)sceneToken != "Apartment4A")
                throw new ArgumentException("Unsupported preset sceneName");
        }

        if (!(p["zones"] is JObject zonesObj))
            throw new ArgumentException("Preset zones must be a JSON object");

        var rigToken = p["rig"];
        JObject rigObj = null;
        if (rigToken != null && rigToken.Type != JTokenType.Null) {
            rigObj = rigToken as JObject;
            if (rigObj == null) throw new ArgumentException("Preset rig must be a JSON object");
        }

        var lessonToken = p["lessonId"];
        string nextLessonId = "hsv";
        if (lessonToken != null && lessonToken.Type != JTokenType.Null) {
            if (lessonToken.Type != JTokenType.String || !LessonIdRegex.IsMatch((string)lessonToken))
                throw new ArgumentException("Invalid preset lessonId");
            nextLessonId = (string)lessonToken;
        }

        var cameraToken = p["camera"];
        JObject cameraObj = null;
        if (cameraToken != null && cameraToken.Type != JTokenType.Null) {
            cameraObj = cameraToken as JObject;
            if (cameraObj == null) throw new ArgumentException("Preset camera must be a JSON object");
        }

        if (zones != null) {
            foreach (var z in zones) {
                if (z == null || string.IsNullOrEmpty(z.id)) continue;
                var zToken = zonesObj[z.id];
                JObject v = null;
                if (zToken != null && zToken.Type != JTokenType.Null) {
                    v = zToken as JObject;
                    if (v == null) throw new ArgumentException($"Preset zone '{z.id}' must be a JSON object");
                }

                var enabledToken = v?["enabled"];
                z.enabled = enabledToken != null && enabledToken.Type == JTokenType.Boolean
                    ? enabledToken.Value<bool>()
                    : true;

                float rawIntensity = ReadFiniteFloat(v?["intensity"], 1f, $"zones.{z.id}.intensity");
                z.intensity = Mathf.Clamp(rawIntensity, 0f, 2f);

                var kelvinToken = v?["kelvin"];
                if (kelvinToken != null && kelvinToken.Type != JTokenType.Null) {
                    float rawKelvin = ReadFiniteFloat(kelvinToken, 2700f, $"zones.{z.id}.kelvin");
                    z.kelvin = Mathf.RoundToInt(Mathf.Clamp(rawKelvin, 1800f, 10000f));
                    z.color = "#" + ColorUtility.ToHtmlStringRGB(KelvinToColor(z.kelvin)).ToLowerInvariant();
                } else {
                    z.kelvin = 0;
                    string hex = v?["color"]?.Type == JTokenType.String ? (string)v["color"] : "";
                    z.color = HexColorRegex.IsMatch(hex) ? hex.ToLowerInvariant() : "#ffc98a";
                }
                Sync(z);
            }
        }

        if (rig != null) {
            var rigEnabledToken = rigObj?["enabled"];
            bool rigOn = rigEnabledToken != null && rigEnabledToken.Type == JTokenType.Boolean
                ? rigEnabledToken.Value<bool>()
                : true;
            float rigPower = Mathf.Clamp(
                ReadFiniteFloat(rigObj?["intensity"], 1.35f, "rig.intensity"),
                0f,
                3f
            );
            rig.Apply(rigOn, rigPower);
        }

        lessonId = nextLessonId;

        if (walker != null && cameraObj != null) {
            var posToken = cameraObj["position"];
            if (posToken != null && posToken.Type != JTokenType.Null) {
                if (!(posToken is JObject posObj))
                    throw new ArgumentException("Preset camera.position must be a JSON object");
                float px = ReadFiniteFloat(posObj["x"], walker.transform.position.x, "camera.position.x");
                float py = ReadFiniteFloat(posObj["y"], walker.transform.position.y, "camera.position.y");
                float pz = ReadFiniteFloat(posObj["z"], walker.transform.position.z, "camera.position.z");
                float yawDeg = ReadFiniteFloat(cameraObj["yawDeg"], 90f, "camera.yawDeg");
                float pitchDeg = ReadFiniteFloat(cameraObj["pitchDeg"], 0f, "camera.pitchDeg");
                walker.TeleportTo(new Vector3(px, py, pz), yawDeg, pitchDeg);
            }
        }
    }
}
}
