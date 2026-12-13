using UnityEngine;

namespace ChromaLab.Apartment4A {
public class WallLightSwitch : MonoBehaviour {
    const float MaxPointerClickDistance = 4.0f;
    static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");
    static readonly int EmissionColorId = Shader.PropertyToID("_EmissionColor");

    public string zone;
    public Transform rocker;
    public Renderer led;
    public ApartmentZoneController controller;

    Quaternion target;
    MaterialPropertyBlock mpb;

    public void Toggle() {
        if (controller == null || string.IsNullOrEmpty(zone)) return;
        controller.Toggle(zone);
    }

    void OnMouseDown() {
        if (Cursor.lockState == CursorLockMode.Locked) return;
        var cam = Camera.main;
        if (cam != null && Vector3.Distance(cam.transform.position, transform.position) > MaxPointerClickDistance) {
            return;
        }
        Toggle();
    }

    public void SetState(bool on, Color tint) {
        target = Quaternion.Euler(on ? -15f : 15f, 0f, 0f);
        if (led != null) {
            if (mpb == null) mpb = new MaterialPropertyBlock();
            led.GetPropertyBlock(mpb);
            mpb.SetColor(BaseColorId, on ? tint : Color.gray);
            mpb.SetColor(EmissionColorId, on ? new Color(tint.r, tint.g, tint.b, 1f).linear : Color.black);
            led.SetPropertyBlock(mpb);
        }
    }

    void Update() {
        if (rocker != null) {
            rocker.localRotation = Quaternion.RotateTowards(rocker.localRotation, target, 180f * Time.deltaTime);
        }
    }
}
}
