using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace ChromaLab.Apartment4A.Editor {
public static class Apartment4ASceneBuilder {
    const string ScenePath = "Assets/Scenes/Apartment4A.unity", Data = "Assets/Data/apartment4a-layout.json";
    static Vector3 V(JToken p) => new Vector3((float)p["x"], (float)p["y"], (float)p["z"]);
    static GameObject Node(string name, Vector3 position, Transform parent = null) {
        var go = new GameObject(name);
        go.transform.SetParent(parent);
        go.transform.position = position;
        return go;
    }
    static Material Surface(string hex, bool metal = false) {
        string path = "Assets/Data/Surface" + hex + (metal ? "Metal" : "") + ".mat";
        var mat = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (mat) return mat;
        var shader = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");
        if (shader == null) throw new InvalidOperationException("No compatible lit shader found.");
        mat = new Material(shader);
        ColorUtility.TryParseHtmlString("#" + hex, out var c);
        mat.color = c;
        mat.SetFloat("_Metallic", metal ? 1f : 0f);
        mat.SetFloat("_Smoothness", metal ? .85f : .18f);
        mat.EnableKeyword("_EMISSION");
        AssetDatabase.CreateAsset(mat, path);
        return mat;
    }
    static GameObject Shape(string name, Vector3 p, Vector3 size, string color, Transform parent = null, PrimitiveType type = PrimitiveType.Cube) {
        var go = GameObject.CreatePrimitive(type);
        go.name = name;
        go.transform.SetParent(parent);
        go.transform.position = p;
        go.transform.localScale = size;
        go.GetComponent<Renderer>().sharedMaterial = Surface(color, name == "metallicCylinder");
        return go;
    }
    static GameObject Furniture(string id, Vector3 center, Vector3 size, string tint) {
        var root = Node(id, center);
        float w = size.x, h = size.y, d = size.z;
        void Part(string name, float x, float y, float z, float width, float height, float depth, string finish, PrimitiveType type = PrimitiveType.Cube) {
            var shape = Shape(name, center + new Vector3(x, y - h / 2, z), new Vector3(width, height, depth), finish, root.transform, type);
            UnityEngine.Object.DestroyImmediate(shape.GetComponent<Collider>());
        }
        switch (id) {
            case "coffeeTable": case "desk": case "sofaTable": case "sideTable":
                Part("Top", 0, h - .035f, 0, w, .07f, d, tint);
                foreach (int x in new[] { -1, 1 }) foreach (int z in new[] { -1, 1 })
                    Part("Leg", x * (w / 2 - .06f), h / 2, z * (d / 2 - .06f), .065f, h - .07f, .065f, "594436");
                break;
            case "couch": case "armchair": case "deskChair":
                Part("Seat", 0, h * .34f, 0, w, h * .34f, d, tint);
                if (id != "deskChair") Part("Back", w * .42f, h * .64f, 0, w * .16f, h * .72f, d, tint);
                foreach (int side in new[] { -1, 1 }) Part("Support", 0, h * .13f, side * d * .38f, w * .8f, h * .26f, d * .12f, "493C37");
                break;
            case "bookshelf":
                foreach (int side in new[] { -1, 1 }) Part("Upright", side * (w - .05f) / 2, h / 2, 0, .05f, h, d, tint);
                for (int i = 0; i < 6; i++) Part("Shelf", 0, .025f + i * (h - .05f) / 5, 0, w, .05f, d, tint);
                break;
            case "floorLamp": case "stoolA": case "stoolB":
                Part("Foot", 0, .025f, 0, w, .025f, d, "474847", PrimitiveType.Cylinder);
                Part("Stem", 0, h * .5f, 0, .045f, h * .48f, .045f, "575955", PrimitiveType.Cylinder);
                Part("Top", 0, h * .94f, 0, w, h * .06f, d, tint, PrimitiveType.Cylinder);
                break;
            case "plant":
                Part("Pot", 0, h * .13f, 0, w * .65f, h * .13f, d * .65f, "A76F55", PrimitiveType.Cylinder);
                Part("Foliage", 0, h * .60f, 0, w, h * .8f, d, "587449", PrimitiveType.Sphere);
                break;
            default: Part(id + " surface", 0, h / 2, 0, w, h, d, tint); break;
        }
        root.AddComponent<BoxCollider>().size = size;
        return root;
    }
    static Light Lamp(string name, Vector3 p, LightType type, Transform parent, Vector3 target, float intensity = 1f, float range = 8f, float spotAngle = 68f, bool castShadows = false) {
        var lamp = Node(name, p, parent).AddComponent<Light>();
        lamp.type = type;
        lamp.transform.LookAt(target);
        lamp.intensity = intensity;
        lamp.range = range;
        lamp.spotAngle = spotAngle;
        lamp.shadows = castShadows ? LightShadows.Soft : LightShadows.None;
        return lamp;
    }
    static void Pipeline() {
        const string path = "Assets/Data/ApartmentURP.asset";
        const string rendererPath = "Assets/Data/ApartmentURPRenderer.asset";
        var asset = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(path);
        if (!asset) {
            var rendererData = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(rendererPath);
            if (!rendererData) {
                rendererData = ScriptableObject.CreateInstance<UniversalRendererData>();
                rendererData.name = "ApartmentURPRenderer";
                rendererData.renderingMode = RenderingMode.ForwardPlus;
                AssetDatabase.CreateAsset(rendererData, rendererPath);
            }
            asset = UniversalRenderPipelineAsset.Create(rendererData);
            asset.maxAdditionalLightsCount = 8;
            AssetDatabase.CreateAsset(asset, path);
        }
        GraphicsSettings.defaultRenderPipeline = asset;
        QualitySettings.renderPipeline = asset;
    }
    [InitializeOnLoadMethod] static void FirstImport() {
        EditorApplication.delayCall += () => {
            if (!Application.isBatchMode && !AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>("Assets/Data/ApartmentURP.asset")
                && !UnityEngine.SceneManagement.SceneManager.GetActiveScene().isDirty) BuildScene();
        };
    }
    [MenuItem("ChromaLab/Build Apartment 4A Scene")]
    public static void BuildScene() {
        if (!Application.isBatchMode && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
        Assemble();
    }
    static void Assemble() {
        Pipeline();
        var data = AssetDatabase.LoadAssetAtPath<TextAsset>(Data);
        if (data == null || string.IsNullOrWhiteSpace(data.text))
            throw new InvalidOperationException("Missing layout manifest at " + Data);
        var m = JObject.Parse(data.text);
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var b = m["bounds"];
        float h = (float)b["height"], t = (float)b["wallThickness"];
        float halfT = t * 0.5f;
        float x0 = (float)b["minX"], x1 = (float)b["maxX"], z0 = (float)b["minZ"], z1 = (float)b["maxZ"];
        Vector3 mid = new Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2), slab = new Vector3(x1 - x0, .1f, z1 - z0);
        Shape("Floor", mid - Vector3.up * .05f, slab, "987255");
        Shape("Ceiling", mid + Vector3.up * (h + .05f), slab, "E5E0D8");
        var walls = Node("Walls", Vector3.zero).transform;
        void Panel(string name, string side, float a, float end, float low, float high, string tint, float thick) {
            bool alongX = side == "north" || side == "south";
            float length = end - a, center = (a + end) / 2, y = (low + high) / 2;
            var p = alongX
                ? new Vector3(center, y, side == "north" ? z1 - halfT : z0 + halfT)
                : new Vector3(side == "west" ? x0 + halfT : x1 - halfT, y, center);
            Shape(name, p, alongX ? new Vector3(length, high - low, thick) : new Vector3(thick, high - low, length), tint, walls);
        }
        foreach (var side in ((JObject)m["walls"]).Properties())
            foreach (var span in side.Value) Panel(side.Name, side.Name, (float)span[0], (float)span[1], 0, h, "D4C6B3", t);
        foreach (var window in ((JObject)m["windows"]).Properties()) {
            var v = window.Value;
            float a = (float)v["from"], end = (float)v["to"], s = (float)v["sillY"], top = (float)v["topY"];
            Panel("Sill", "north", a, end, 0, s, "D4C6B3", t);
            Panel("Lintel", "north", a, end, top, h, "D4C6B3", t);
            Panel(window.Name, "north", a, end, s, top, "638AA2", .025f);
        }
        foreach (var door in ((JObject)m["doors"]).Properties()) {
            var v = door.Value;
            string side = (string)v["wall"];
            float a = (float)v["from"], end = (float)v["to"], top = (float)v["height"];
            Panel(door.Name, side, a, end, 0, top, "775543", .065f);
            Panel("Header", side, a, end, top, h, "D4C6B3", t);
        }
        foreach (var item in ((JObject)m["furniture"]).Properties()) {
            var v = item.Value;
            var s = v["size"];
            var size = new Vector3((float)s["w"], (float)s["h"], (float)s["d"]);
            string tint = item.Name == "whiteboard" ? "EFEFEF" : item.Name == "rug" ? "935543" : item.Name == "couch" ? "716951" : "87674F";
            var go = Furniture(item.Name, V(v["center"]), size, tint);
            if (!(bool)v["collider"]) UnityEngine.Object.DestroyImmediate(go.GetComponent<Collider>());
        }
        var f = m["fixedProps"];
        Vector3 At(string id) => V(f[id]["position"]);
        var tv = Shape("tvScreen", new Vector3(-5.625f, 1.01f, 0), new Vector3(.016f, (float)f["tvScreen"]["height"], (float)f["tvScreen"]["width"]), "395777");
        UnityEngine.Object.DestroyImmediate(tv.GetComponent<Collider>());
        Shape("tv-frame", new Vector3(-5.653f, 1.01f, 0), new Vector3(.05f, .89f, 1.55f), "282D33");
        var tvGlowLight = Lamp("TV_Glow", At("tvGlow"), LightType.Point, null, At("tvGlow") + Vector3.right, 2.5f, 3.5f);
        tvGlowLight.color = new Color(.384f, .518f, .784f);
        Shape("Monitor housing", At("monitor") + Vector3.forward * .032f, new Vector3(.54f, .34f, .055f), "24282B");
        Shape("Microwave", At("microwaveWindow") + Vector3.right * .21f, new Vector3(.4f, .30f, .49f), "909697");
        var monitorGo = Shape("monitor", At("monitor"), new Vector3(.52f, .32f, .045f), "293E53");
        UnityEngine.Object.DestroyImmediate(monitorGo.GetComponent<Collider>());
        Shape("officeChair", At("officeChair"), new Vector3(.45f, .42f, .06f), "354149");
        var microwaveWindow = Shape("microwave-window", At("microwaveWindow"), new Vector3(.025f, .22f, .34f), "353D48");
        UnityEngine.Object.DestroyImmediate(microwaveWindow.GetComponent<Collider>());

        var trio = f["coffeeTableCalibrationTrio"];
        var group = Node("CoffeeTable_CalibrationTrio", V(trio["pedestal"]["position"])).transform;
        foreach (var prop in ((JObject)trio).Properties()) {
            Vector3 propPos = V(prop.Value["position"]);
            GameObject trioGo = null;
            if (prop.Name == "pedestal") {
                trioGo = Shape(prop.Name, propPos, new Vector3(.24f, .025f, .16f), "4A3728", group, PrimitiveType.Cube);
            } else if (prop.Name == "matteSphere") {
                trioGo = Shape(prop.Name, propPos, Vector3.one * .13f, "F0EDE6", group, PrimitiveType.Sphere);
            } else if (prop.Name == "metallicCylinder") {
                // Unity Cylinder default height is 2.0m, so scale.y = 0.07f produces 0.14m height.
                trioGo = Shape(prop.Name, propPos, new Vector3(.084f, .07f, .084f), "D4D9E0", group, PrimitiveType.Cylinder);
            } else if (prop.Name == "grayCard") {
                trioGo = Shape(prop.Name, propPos, new Vector3(.08f, .07f, .012f), "7A7A7A", group, PrimitiveType.Cube);
                float rotXDeg = (float?)prop.Value["rotXDeg"] ?? 14.3239f;
                trioGo.transform.localRotation = Quaternion.Euler(rotXDeg, 0f, 0f);
            }
            if (trioGo != null) UnityEngine.Object.DestroyImmediate(trioGo.GetComponent<Collider>());
        }

        var camera = Node("Main Camera", V(m["spawn"]));
        camera.tag = "MainCamera";
        var camComp = camera.AddComponent<Camera>();
        camComp.nearClipPlane = .04f;
        camComp.fieldOfView = 72f;
        camera.transform.rotation = Quaternion.Euler(0, (float)m["spawn"]["yawDeg"], 0);
        camera.AddComponent<AudioListener>();
        var controller = Node("ApartmentZones", Vector3.zero).AddComponent<ApartmentZoneController>();
        var walker = camera.AddComponent<FirstPersonWalkController>();
        walker.layout = data;
        walker.minX = x0;
        walker.maxX = x1;
        walker.minZ = z0;
        walker.maxZ = z1;
        walker.playerRadius = (float)m["player"]["radius"];
        walker.walkSpeed = (float)m["player"]["walkSpeed"];
        walker.sprintSpeed = (float)m["player"]["sprintSpeed"];
        controller.walker = walker;
        var rig = Node("StudioRig", Vector3.zero).AddComponent<StudioRigController>();
        controller.rig = rig;
        rig.focalPoint = V(m["studioFocal"]);
        Lamp("Key", new Vector3(-.7f, 2.4f, 1.4f), LightType.Spot, rig.transform, rig.focalPoint, 3.0f, 12f, 45f, true);
        Lamp("Fill", new Vector3(3, 2.2f, 1.7f), LightType.Point, rig.transform, rig.focalPoint, 0.6f, 12f, 68f, false);
        Lamp("Back", new Vector3(2, 2.45f, -2), LightType.Spot, rig.transform, rig.focalPoint, 1.2f, 12f, 60f, false);
        rig.Apply(true, 1.35f, "hsv");
        var lights = m["lights"];
        var moon = lights["moon"];
        var sun = Lamp("MoonLight", V(moon["position"]), LightType.Directional, null, V(moon["target"]), 0.35f, 8f, 68f, true);
        sun.color = new Color(.65f, .77f, 1);
        RenderSettings.sun = sun;
        var pendants = Node("Kitchen_Island_Pendants", V(lights["pendants"][0]["position"])).transform;
        var zones = new List<ApartmentZoneController.Zone>();
        foreach (var sw in ((JObject)m["switches"]).Properties()) {
            string id = sw.Name;
            var zone = new ApartmentZoneController.Zone { id = id };
            zones.Add(zone);
            if (id == "study") { zone.color = "#ffc27a"; zone.kelvin = 0; }
            var plate = Node("Switch_" + char.ToUpperInvariant(id[0]) + id.Substring(1), V(sw.Value["position"]));
            plate.transform.rotation = Quaternion.Euler(0, (float)sw.Value["rotYDeg"], 0);
            var toggle = plate.AddComponent<WallLightSwitch>();
            toggle.controller = controller;
            toggle.zone = id;
            zone.plate = toggle;
            var collider = plate.AddComponent<BoxCollider>();
            collider.size = new Vector3(.14f, .21f, .1f);
            GameObject Part(string n, Vector3 offset, Vector3 size, string tint) {
                var go = Shape(n, plate.transform.TransformPoint(offset), size, tint, plate.transform);
                go.transform.localRotation = Quaternion.identity;
                UnityEngine.Object.DestroyImmediate(go.GetComponent<Collider>());
                return go;
            }
            Part("Plate", Vector3.zero, new Vector3(.14f, .21f, .025f), "DDDBD1");
            toggle.rocker = Part("Rocker", Vector3.back * .027f, new Vector3(.085f, .12f, .035f), "B5B4AA").transform;
            toggle.led = Part("LED", new Vector3(0, .085f, -.02f), Vector3.one * .018f, "EEEEEE").GetComponent<Renderer>();
            var lamps = new List<Light>();
            var emitters = new List<Renderer>();
            if (id == "living") {
                lamps.Add(tvGlowLight);
                emitters.Add(tv.GetComponent<Renderer>());
            } else if (id == "study" && monitorGo != null) {
                emitters.Add(monitorGo.GetComponent<Renderer>());
            }
            foreach (string kind in new[] { "cans", "pendants", "studySpot", "studyDeskSpot", "kitchenHoodSpot", "practicals" }) {
                var token = lights[kind];
                if (token == null) continue;
                IEnumerable<JToken> entries = token is JArray array ? (IEnumerable<JToken>)array : new[] { token };
                foreach (var v in entries.Where(o => o is JObject && (string)o["zone"] == id)) {
                    Vector3 p = V(v["position"]);
                    Vector3 target = v["target"] == null ? p + Vector3.down : V(v["target"]);
                    string typeName = (string)v["type"];
                    LightType lightType = typeName == "SpotLight" || (typeName == null && kind != "practicals")
                        ? LightType.Spot
                        : LightType.Point;
                    string entryId = (string)v["id"];
                    string lampName = kind == "studySpot"
                        ? "Study_Whiteboard_Spot"
                        : kind == "studyDeskSpot"
                            ? "Study_Desk_Spot"
                            : kind == "kitchenHoodSpot"
                                ? "Kitchen_Hood_Spot"
                                : entryId ?? kind;
                    float lampIntensity = kind == "cans" ? 4.6f
                        : kind == "pendants" ? 7.5f
                        : kind == "studySpot" ? 9.0f
                        : kind == "studyDeskSpot" ? 6.0f
                        : kind == "kitchenHoodSpot" ? 4.5f
                        : entryId == "living-floor-lamp" ? 4.2f
                        : 3.0f;
                    float lampRange = kind == "cans" ? 5.2f
                        : kind == "pendants" ? 4.5f
                        : kind == "studySpot" ? 6.5f
                        : kind == "studyDeskSpot" ? 3.4f
                        : kind == "kitchenHoodSpot" ? 2.8f
                        : entryId == "living-floor-lamp" ? 4.8f
                        : 2.6f;
                    float lampAngle = kind == "pendants" ? 43f
                        : kind == "studySpot" ? 36f
                        : kind == "studyDeskSpot" ? 48f
                        : kind == "kitchenHoodSpot" ? 56f
                        : 68f;
                    var lamp = Lamp(lampName, p, lightType, kind == "pendants" ? pendants : null, target, lampIntensity, lampRange, lampAngle, false);
                    lamps.Add(lamp);
                    var diffuser = Shape(lampName + " diffuser", p + Vector3.up * .035f, new Vector3(.15f, .025f, .15f), "FFF1D8", null, PrimitiveType.Cylinder);
                    UnityEngine.Object.DestroyImmediate(diffuser.GetComponent<Collider>());
                    emitters.Add(diffuser.GetComponent<Renderer>());
                }
            }
            zone.lights = lamps.ToArray();
            zone.emitters = emitters.ToArray();
        }
        controller.zones = zones.ToArray();
        EditorSceneManager.SaveScene(scene, ScenePath);
        AssetDatabase.SaveAssets();
    }
    [MenuItem("ChromaLab/Build WebGL")]
    public static void BuildWebGL() {
        if (!Application.isBatchMode && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
        Assemble();
        var report = BuildPipeline.BuildPlayer(new[] { ScenePath }, "Builds/WebGL", BuildTarget.WebGL, BuildOptions.None);
        if (report.summary.result != BuildResult.Succeeded) throw new Exception("WebGL build " + report.summary.result);
    }
}
}
