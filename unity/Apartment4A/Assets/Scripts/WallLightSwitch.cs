using UnityEngine;
namespace ChromaLab.Apartment4A {
public class WallLightSwitch : MonoBehaviour {
    public string zone;
    public Transform rocker;
    public Renderer led;
    public ApartmentZoneController controller;
    Quaternion target;
    public void Toggle(){controller.Toggle(zone);}
    void OnMouseDown(){Toggle();}
    public void SetState(bool on,Color tint){
        target=Quaternion.Euler(on?-15:15,0,0);
        if(led) {
            var m=led.material;
            m.color=on?tint:Color.gray;
            m.EnableKeyword("_EMISSION"); m.SetColor("_EmissionColor",on?tint:Color.black);
        }
    }
    void Update(){if(rocker) rocker.localRotation=Quaternion.RotateTowards(rocker.localRotation,target,180*Time.deltaTime);}
}}
