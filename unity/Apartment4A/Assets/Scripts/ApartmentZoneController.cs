using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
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
        [NonSerialized] internal bool converged;
        [NonSerialized] internal bool lastTargetEnabled;
        [NonSerialized] internal float lastTargetIntensity;
        [NonSerialized] internal int lastTargetKelvin;
        [NonSerialized] internal string lastTargetColor;
    }

    public Zone[] zones;
    public StudioRigController rig;
    public FirstPersonWalkController walker;
    public string lessonId = "hsv";

    public const int MinKelvin = 1800;
    public const int MaxKelvin = 10000;
    public const int MaxPresetBytes = 65536;
    public const int MaxJsonDepth = 16;
    public const int MaxLessonIdLength = 64;
    const float ConvergenceEps = 0.001f;

    static readonly int EmissionColorId = Shader.PropertyToID("_EmissionColor");
    static readonly Regex HexColorRegex = new Regex("^#[0-9a-fA-F]{6}$", RegexOptions.Compiled);
    static readonly Regex LessonIdRegex = new Regex("^[a-zA-Z0-9_-]+$", RegexOptions.Compiled);
    static readonly Regex SafePresetFileNameRegex = new Regex(
        "^[a-zA-Z0-9][a-zA-Z0-9._-]{0,90}\\.json$",
        RegexOptions.Compiled | RegexOptions.IgnoreCase
    );

    struct PendingZoneState {
        public Zone zone;
        public bool enabled;
        public float intensity;
        public int kelvin;
        public string color;
    }

    MaterialPropertyBlock mpb;

    /// <summary>
    /// D65-referenced Planckian blackbody curve [1800K..10000K] matching ChromaLab
    /// src/utils/color-core.js kelvinToRgb/kelvinToHex 1:1 (max(R,G,B) == 255, zero flux dip).
    /// </summary>
    public static Color KelvinToColor(int k) {
        double clamped = Mathf.Clamp(k, MinKelvin, MaxKelvin);
        double t = clamped / 100.0;
        double r, g, b;
        if (t <= 66.0) {
            r = 255.0;
            g = 99.4708025861 * Math.Log(t) - 161.1195681661;
            b = t <= 19.0 ? 0.0 : 138.5177312231 * Math.Log(t - 10.0) - 305.0447927307;
        } else {
            r = 329.698727446 * Math.Pow(t - 60.0, -0.1332047592);
            g = 288.1221695283 * Math.Pow(t - 60.0, -0.0755148492);
            b = 255.0;
        }
        byte rb = (byte)Mathf.Clamp((int)Math.Round(r, MidpointRounding.AwayFromZero), 0, 255);
        byte gb = (byte)Mathf.Clamp((int)Math.Round(g, MidpointRounding.AwayFromZero), 0, 255);
        byte bb = (byte)Mathf.Clamp((int)Math.Round(b, MidpointRounding.AwayFromZero), 0, 255);
        return new Color32(rb, gb, bb, 255);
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

    static bool ColorApproximately(Color a, Color b, float eps) {
        return Mathf.Abs(a.r - b.r) <= eps &&
            Mathf.Abs(a.g - b.g) <= eps &&
            Mathf.Abs(a.b - b.b) <= eps;
    }

    void Sync(Zone z) {
        if (z == null) return;
        z.converged = false;
        if (z.plate != null) z.plate.SetState(z.enabled, Tint(z));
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
                z.converged = false;
            }

            float clampedIntensity = Mathf.Clamp(z.intensity, 0f, 2f);
            bool targetChanged =
                z.lastTargetEnabled != z.enabled ||
                Mathf.Abs(z.lastTargetIntensity - clampedIntensity) > ConvergenceEps ||
                z.lastTargetKelvin != z.kelvin ||
                !string.Equals(z.lastTargetColor, z.color, StringComparison.OrdinalIgnoreCase);

            if (targetChanged) {
                z.lastTargetEnabled = z.enabled;
                z.lastTargetIntensity = clampedIntensity;
                z.lastTargetKelvin = z.kelvin;
                z.lastTargetColor = z.color;
                z.converged = false;
                if (z.plate != null) z.plate.SetState(z.enabled, Tint(z));
            }

            if (z.converged) continue;

            Color zoneTint = Tint(z);
            float power = z.enabled ? clampedIntensity : 0f;
            bool allSettled = true;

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
                    float nextIntensity = Mathf.Lerp(lamp.intensity, targetIntensity, t);
                    Color nextColor = Color.Lerp(lamp.color, targetColor, t);
                    if (Mathf.Abs(nextIntensity - targetIntensity) <= ConvergenceEps &&
                        ColorApproximately(nextColor, targetColor, ConvergenceEps)) {
                        lamp.intensity = targetIntensity;
                        lamp.color = targetColor;
                    } else {
                        lamp.intensity = nextIntensity;
                        lamp.color = nextColor;
                        allSettled = false;
                    }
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
                    if (ColorApproximately(next, targetHdr, ConvergenceEps)) {
                        next = targetHdr;
                    } else {
                        allSettled = false;
                    }
                    if (z.currentEmissionColors != null && i < z.currentEmissionColors.Length)
                        z.currentEmissionColors[i] = next;
                    r.GetPropertyBlock(mpb);
                    mpb.SetColor(EmissionColorId, next);
                    r.SetPropertyBlock(mpb);
                }
            }

            z.converged = allSettled;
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
            { "lessonId", !string.IsNullOrEmpty(lessonId) && lessonId.Length <= MaxLessonIdLength && LessonIdRegex.IsMatch(lessonId) ? lessonId : "hsv" },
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

    static string ResolveSafePresetPath(string fileName) {
        if (string.IsNullOrWhiteSpace(fileName))
            throw new ArgumentException("Preset file name cannot be null or empty");
        if (Path.IsPathRooted(fileName) ||
            fileName.Contains("..") ||
            fileName.Contains("/") ||
            fileName.Contains("\\") ||
            fileName.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) {
            throw new ArgumentException("Preset file name must be a plain basename without directory separators");
        }
        string baseName = Path.GetFileName(fileName);
        if (!string.Equals(baseName, fileName, StringComparison.Ordinal) ||
            !SafePresetFileNameRegex.IsMatch(baseName)) {
            throw new ArgumentException("Preset file name must be a sanitized .json filename");
        }

        string baseDir = Path.GetFullPath(Path.Combine(Application.persistentDataPath, "Presets"));
        string fullPath = Path.GetFullPath(Path.Combine(baseDir, baseName));
        string baseWithSep = baseDir.EndsWith(Path.DirectorySeparatorChar.ToString(), StringComparison.Ordinal)
            ? baseDir
            : baseDir + Path.DirectorySeparatorChar;
        if (!fullPath.StartsWith(baseWithSep, StringComparison.Ordinal))
            throw new ArgumentException("Preset path escapes persistent preset directory");
        return fullPath;
    }

    public string SavePresetToFile(string fileName) {
        string fullPath = ResolveSafePresetPath(fileName);
        string dir = Path.GetDirectoryName(fullPath);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        string json = ExportPreset();
        if (Encoding.UTF8.GetByteCount(json) > MaxPresetBytes)
            throw new ArgumentException("Exported preset JSON exceeds maximum byte size");
        File.WriteAllText(fullPath, json, new UTF8Encoding(false));
        return fullPath;
    }

    public void LoadPresetFromFile(string fileName) {
        string fullPath = ResolveSafePresetPath(fileName);
        var info = new FileInfo(fullPath);
        if (!info.Exists)
            throw new FileNotFoundException("Preset file not found", fullPath);
        if (info.Length > MaxPresetBytes)
            throw new ArgumentException("Preset file exceeds maximum byte size (65536 bytes)");
        string json = File.ReadAllText(fullPath, Encoding.UTF8);
        ImportPreset(json);
    }

    public void ImportPreset(string json) {
        if (string.IsNullOrWhiteSpace(json))
            throw new ArgumentException("Preset JSON cannot be null or empty");
        if (Encoding.UTF8.GetByteCount(json) > MaxPresetBytes)
            throw new ArgumentException("Preset JSON exceeds maximum byte size (65536 bytes)");

        string normalizedJson = json.Length > 0 && json[0] == '\uFEFF' ? json.Substring(1) : json;

        JObject p;
        try {
            using (var stringReader = new StringReader(normalizedJson))
            using (var reader = new JsonTextReader(stringReader) { MaxDepth = MaxJsonDepth }) {
                p = JObject.Load(reader);
            }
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
            if (lessonToken.Type != JTokenType.String)
                throw new ArgumentException("Invalid preset lessonId");
            string rawLesson = (string)lessonToken;
            if (rawLesson.Length > MaxLessonIdLength || !LessonIdRegex.IsMatch(rawLesson))
                throw new ArgumentException("Invalid preset lessonId");
            nextLessonId = rawLesson;
        }

        var cameraToken = p["camera"];
        JObject cameraObj = null;
        if (cameraToken != null && cameraToken.Type != JTokenType.Null) {
            cameraObj = cameraToken as JObject;
            if (cameraObj == null) throw new ArgumentException("Preset camera must be a JSON object");
        }

        // Phase 1: Parse and validate all fields into temporary locals before mutating scene state (atomic).
        var pendingZones = new List<PendingZoneState>();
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
                bool nextEnabled = enabledToken != null && enabledToken.Type == JTokenType.Boolean
                    ? enabledToken.Value<bool>()
                    : true;

                float rawIntensity = ReadFiniteFloat(v?["intensity"], 1f, $"zones.{z.id}.intensity");
                float nextIntensity = Mathf.Clamp(rawIntensity, 0f, 2f);

                int nextKelvin;
                string nextColor;
                var kelvinToken = v?["kelvin"];
                if (kelvinToken != null && kelvinToken.Type != JTokenType.Null) {
                    float rawKelvin = ReadFiniteFloat(kelvinToken, 2700f, $"zones.{z.id}.kelvin");
                    if (rawKelvin > 0f) {
                        nextKelvin = Mathf.RoundToInt(Mathf.Clamp(rawKelvin, 1800f, 10000f));
                        nextColor = "#" + ColorUtility.ToHtmlStringRGB(KelvinToColor(nextKelvin)).ToLowerInvariant();
                    } else {
                        nextKelvin = 0;
                        string hex = v?["color"]?.Type == JTokenType.String ? (string)v["color"] : "";
                        nextColor = HexColorRegex.IsMatch(hex) ? hex.ToLowerInvariant() : "#ffc98a";
                    }
                } else {
                    nextKelvin = 0;
                    string hex = v?["color"]?.Type == JTokenType.String ? (string)v["color"] : "";
                    nextColor = HexColorRegex.IsMatch(hex) ? hex.ToLowerInvariant() : "#ffc98a";
                }

                pendingZones.Add(new PendingZoneState {
                    zone = z,
                    enabled = nextEnabled,
                    intensity = nextIntensity,
                    kelvin = nextKelvin,
                    color = nextColor
                });
            }
        }

        bool applyRig = rig != null;
        bool nextRigOn = true;
        float nextRigPower = 1.35f;
        if (applyRig) {
            var rigEnabledToken = rigObj?["enabled"];
            nextRigOn = rigEnabledToken != null && rigEnabledToken.Type == JTokenType.Boolean
                ? rigEnabledToken.Value<bool>()
                : true;
            nextRigPower = Mathf.Clamp(
                ReadFiniteFloat(rigObj?["intensity"], 1.35f, "rig.intensity"),
                0f,
                3f
            );
        }

        bool applyCamera = false;
        Vector3 nextCamPos = Vector3.zero;
        float nextYawDeg = 90f;
        float nextPitchDeg = 0f;
        if (cameraObj != null) {
            var posToken = cameraObj["position"];
            if (posToken != null && posToken.Type != JTokenType.Null) {
                if (!(posToken is JObject posObj))
                    throw new ArgumentException("Preset camera.position must be a JSON object");
                Vector3 fallbackPos = walker != null ? walker.transform.position : Vector3.zero;
                float px = ReadFiniteFloat(posObj["x"], fallbackPos.x, "camera.position.x");
                float py = ReadFiniteFloat(posObj["y"], fallbackPos.y, "camera.position.y");
                float pz = ReadFiniteFloat(posObj["z"], fallbackPos.z, "camera.position.z");
                nextYawDeg = ReadFiniteFloat(cameraObj["yawDeg"], 90f, "camera.yawDeg");
                nextPitchDeg = ReadFiniteFloat(cameraObj["pitchDeg"], 0f, "camera.pitchDeg");
                nextCamPos = new Vector3(px, py, pz);
                applyCamera = walker != null;
            }
        }

        // Phase 2: Commit all validated mutations atomically.
        for (int i = 0; i < pendingZones.Count; i++) {
            var pending = pendingZones[i];
            pending.zone.enabled = pending.enabled;
            pending.zone.intensity = pending.intensity;
            pending.zone.kelvin = pending.kelvin;
            pending.zone.color = pending.color;
            Sync(pending.zone);
        }

        if (applyRig) {
            rig.Apply(nextRigOn, nextRigPower, nextLessonId);
        }

        lessonId = nextLessonId;

        if (applyCamera) {
            walker.TeleportTo(nextCamPos, nextYawDeg, nextPitchDeg);
        }
    }
}
}
