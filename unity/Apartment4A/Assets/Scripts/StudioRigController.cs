using UnityEngine;
namespace ChromaLab.Apartment4A {
public class StudioRigController : MonoBehaviour {
    public Vector3 focalPoint=new Vector3(1.5f,.9f,-.2f);
    public bool rigEnabled=true;
    [Range(0,3)] public float intensity=1.35f;
    void Start() { Apply(rigEnabled,intensity); }
    public void Apply(bool on,float power) {
        rigEnabled=on; intensity=Mathf.Clamp(power,0,3);
        foreach(var lamp in GetComponentsInChildren<Light>()) {
            lamp.transform.LookAt(focalPoint); lamp.enabled=on;
            lamp.intensity=intensity*(lamp.name=="Fill"?.55f:lamp.name=="Back"?.8f:1f);
        }
    }
}}
