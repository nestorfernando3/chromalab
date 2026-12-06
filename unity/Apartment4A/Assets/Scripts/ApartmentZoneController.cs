using System;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ChromaLab.Apartment4A {
public class ApartmentZoneController : MonoBehaviour {
    [Serializable] public class Zone {
        public string id;
        public bool enabled=true;
        public float intensity=1;
        public string color="#ffc98a";
        public int kelvin=2700; // Zero represents an explicit tint.
        public Light[] lights;
        public Renderer[] emitters;
        public WallLightSwitch plate;
    }
    public Zone[] zones;
    public StudioRigController rig;
    public FirstPersonWalkController walker;
    public string lessonId="hsv";
    static readonly int[] temperatures={1800,2700,4000,6500,10000};
    static readonly Color32[] anchors={new Color32(255,158,66,255),new Color32(255,201,138,255),new Color32(255,241,224,255),new Color32(201,224,255,255),new Color32(166,200,255,255)};
    public static Color KelvinToColor(int k){
        for(int i=1;i<temperatures.Length;i++)
            if(k<=temperatures[i]) return Color.Lerp(anchors[i-1],anchors[i],Mathf.InverseLerp(temperatures[i-1],temperatures[i],k));
        return anchors[4];
    }
    static Color Tint(Zone z){
        if(z.kelvin>0)return KelvinToColor(z.kelvin);
        ColorUtility.TryParseHtmlString(z.color,out var c);return c;
    }
    void Sync(Zone z){if(z.plate)z.plate.SetState(z.enabled,Tint(z));}
    void Start(){foreach(var z in zones)Sync(z);}
    public void Toggle(string id){foreach(var z in zones)if(z.id==id){z.enabled=!z.enabled;Sync(z);}}
    void Update(){
        float t=1-Mathf.Exp(-10*Time.deltaTime);
        if(zones==null)return;
        foreach(var z in zones){
            Color c=Tint(z); float power=z.enabled?z.intensity:0;
            if(z.lights!=null)foreach(var lamp in z.lights){
                if(!lamp)continue;
                lamp.intensity=Mathf.Lerp(lamp.intensity,power,t);lamp.color=Color.Lerp(lamp.color,c,t);
            }
            if(z.emitters!=null)foreach(var r in z.emitters){
                if(!r)continue;
                var m=r.material;m.EnableKeyword("_EMISSION");
                m.SetColor("_EmissionColor",Color.Lerp(m.GetColor("_EmissionColor"),c*power,t));
            }
        }
    }
    static JObject Point(Vector3 v)=>new JObject{{"x",v.x},{"y",v.y},{"z",v.z}};
    public string ExportPreset(){
        var values=new JObject();
        foreach(var z in zones)values[z.id]=new JObject{{"enabled",z.enabled},{"intensity",z.intensity},{"color",z.color},{"kelvin",z.kelvin==0?JValue.CreateNull():new JValue(z.kelvin)}};
        var tr=walker.transform;
        return new JObject{{"schemaVersion","1.0.0"},{"sceneName","Apartment4A"},{"lessonId",lessonId},{"zones",values},
            {"rig",new JObject{{"enabled",rig.rigEnabled},{"intensity",rig.intensity},{"focalPoint",Point(rig.focalPoint)}}},
            {"camera",new JObject{{"position",Point(tr.position)},{"yawDeg",Mathf.DeltaAngle(0,tr.eulerAngles.y)},{"pitchDeg",Mathf.DeltaAngle(0,tr.eulerAngles.x)}}},{"exportedAt",DateTime.UtcNow.ToString("o")}}.ToString();
    }
    public void ImportPreset(string json){
        var p=JObject.Parse(json);
        if((string)p["schemaVersion"]!="1.0.0" || !(p["zones"] is JObject))throw new ArgumentException("Invalid apartment preset schema or zones");
        foreach(var z in zones){
            var v=p["zones"][z.id]; z.enabled=(bool?)v?["enabled"]??true;z.intensity=Mathf.Clamp((float?)v?["intensity"]??1,0,3);
            string hex=(string)v?["color"]??"";
            z.color=System.Text.RegularExpressions.Regex.IsMatch(hex,"^#[0-9a-fA-F]{6}$")?hex.ToLowerInvariant():"#ffc98a";
            var k=(float?)v?["kelvin"];z.kelvin=k.HasValue?Mathf.RoundToInt(Mathf.Clamp(k.Value,1800,10000)):0;Sync(z);
        }
        var r=p["rig"];if(rig!=null)rig.Apply((bool?)r?["enabled"]??true,(float?)r?["intensity"]??1.35f);
        lessonId=(string)p["lessonId"]??"hsv";
        var camera=p["camera"];if(walker!=null && camera?["position"]!=null)walker.TeleportTo(camera["position"].ToObject<Vector3>(),(float?)camera["yawDeg"]??0,(float?)camera["pitchDeg"]??0);
    }
}}
