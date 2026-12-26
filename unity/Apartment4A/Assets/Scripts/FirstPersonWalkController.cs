using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ChromaLab.Apartment4A {
public class FirstPersonWalkController : MonoBehaviour {
    struct ViewpointPose {
        public Vector3 position;
        public float yawDeg;
        public float pitchDeg;
    }

    const float InteractRaycastDistance = 3.2f;
    static readonly string[] ViewpointIds = { "spawn", "living", "study", "kitchen", "calibration" };

    public TextAsset layout;
    public float playerRadius = .32f, walkSpeed = 2.6f, sprintSpeed = 4.4f;
    public float minX = -6f, maxX = 6f, minZ = -4.25f, maxZ = 4.25f;
    public float wallThickness = 0.12f, minY = 0.5f, maxY = 2.5f;
    public LayerMask interactLayerMask = ~0;

    float yaw, pitch;
    CharacterController motor;
    Dictionary<string, ViewpointPose> viewpoints;
    readonly Collider[] overlapBuffer = new Collider[24];
    readonly RaycastHit[] raycastHits = new RaycastHit[16];

    void Awake() {
        motor = GetComponent<CharacterController>() ?? gameObject.AddComponent<CharacterController>();
        motor.radius = playerRadius;
        motor.height = 1.68f;
        motor.center = new Vector3(0f, -.76f, 0f);
        yaw = transform.eulerAngles.y;
        pitch = Mathf.DeltaAngle(0f, transform.eulerAngles.x);
        CacheViewpoints();
    }

    void CacheViewpoints() {
        viewpoints = new Dictionary<string, ViewpointPose>();
        if (layout == null || string.IsNullOrWhiteSpace(layout.text)) return;
        try {
            var root = JObject.Parse(layout.text);
            if (!(root["viewpoints"] is JObject vps)) return;
            foreach (var prop in vps.Properties()) {
                if (!(prop.Value is JObject view) || !(view["position"] is JObject pos)) continue;
                float x = (float?)pos["x"] ?? 0f;
                float y = (float?)pos["y"] ?? 1.62f;
                float z = (float?)pos["z"] ?? 0f;
                float yDeg = (float?)view["yawDeg"] ?? 90f;
                float pDeg = (float?)view["pitchDeg"] ?? 0f;
                if (float.IsNaN(x) || float.IsInfinity(x) ||
                    float.IsNaN(y) || float.IsInfinity(y) ||
                    float.IsNaN(z) || float.IsInfinity(z) ||
                    float.IsNaN(yDeg) || float.IsInfinity(yDeg) ||
                    float.IsNaN(pDeg) || float.IsInfinity(pDeg)) {
                    continue;
                }
                viewpoints[prop.Name] = new ViewpointPose {
                    position = new Vector3(x, y, z),
                    yawDeg = yDeg,
                    pitchDeg = pDeg
                };
            }
        } catch {
            viewpoints.Clear();
        }
    }

    void OnDisable() {
        if (Cursor.lockState == CursorLockMode.Locked) {
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;
        }
    }

    Vector3 ResolveSafeTeleportPosition(Vector3 clampedPos, float inset) {
        float xLo = minX + inset;
        float xHi = maxX - inset;
        float zLo = minZ + inset;
        float zHi = maxZ - inset;
        float r = Mathf.Max(0.1f, playerRadius);

        bool IsClear(Vector3 candidate) {
            Vector3 p0 = new Vector3(candidate.x, Mathf.Max(r, candidate.y - 1.25f), candidate.z);
            Vector3 p1 = new Vector3(candidate.x, candidate.y, candidate.z);
            int hits = Physics.OverlapCapsuleNonAlloc(p0, p1, r, overlapBuffer, interactLayerMask, QueryTriggerInteraction.Ignore);
            for (int i = 0; i < hits; i++) {
                var col = overlapBuffer[i];
                if (col == null || col == motor || col.transform.IsChildOf(transform)) continue;
                if (col.gameObject.name == "Floor" || col.gameObject.name == "Ceiling") continue;
                return false;
            }
            return true;
        }

        if (IsClear(clampedPos)) return clampedPos;

        // Expanding radial ring search inside apartment bounds so preset imports never trap player inside furniture
        const int angles = 16;
        for (float radiusStep = 0.18f; radiusStep <= 5.5f; radiusStep += 0.22f) {
            for (int i = 0; i < angles; i++) {
                float theta = (i * Mathf.PI * 2f) / angles;
                var cand = new Vector3(
                    Mathf.Clamp(clampedPos.x + Mathf.Cos(theta) * radiusStep, xLo, xHi),
                    clampedPos.y,
                    Mathf.Clamp(clampedPos.z + Mathf.Sin(theta) * radiusStep, zLo, zHi)
                );
                if (IsClear(cand)) return cand;
            }
        }
        return clampedPos;
    }

    public void TeleportTo(Vector3 position, float yawDeg, float pitchDeg) {
        if (float.IsNaN(position.x) || float.IsInfinity(position.x) ||
            float.IsNaN(position.y) || float.IsInfinity(position.y) ||
            float.IsNaN(position.z) || float.IsInfinity(position.z) ||
            float.IsNaN(yawDeg) || float.IsInfinity(yawDeg) ||
            float.IsNaN(pitchDeg) || float.IsInfinity(pitchDeg)) {
            return;
        }
        float inset = Mathf.Max(0f, wallThickness) + Mathf.Max(0f, playerRadius);
        float clampedX = Mathf.Clamp(position.x, minX + inset, maxX - inset);
        float clampedY = Mathf.Clamp(position.y, minY, maxY);
        float clampedZ = Mathf.Clamp(position.z, minZ + inset, maxZ - inset);
        float clampedPitch = Mathf.Clamp(pitchDeg, -85f, 85f);
        float normalizedYaw = Mathf.Repeat(yawDeg + 180f, 360f) - 180f;
        var clampedPos = new Vector3(clampedX, clampedY, clampedZ);
        var safePos = ResolveSafeTeleportPosition(clampedPos, inset);
        if (motor != null) motor.enabled = false;
        transform.SetPositionAndRotation(safePos, Quaternion.Euler(clampedPitch, normalizedYaw, 0f));
        yaw = normalizedYaw;
        pitch = clampedPitch;
        if (motor != null) motor.enabled = true;
    }

    public void TeleportTo(string id) {
        if (string.IsNullOrEmpty(id)) return;
        if (viewpoints == null) CacheViewpoints();
        if (viewpoints != null && viewpoints.TryGetValue(id, out var pose)) {
            TeleportTo(pose.position, pose.yawDeg, pose.pitchDeg);
        }
    }

    void Update() {
        if (Input.GetKeyDown(KeyCode.L)) {
            bool lockNow = Cursor.lockState != CursorLockMode.Locked;
            Cursor.lockState = lockNow ? CursorLockMode.Locked : CursorLockMode.None;
            Cursor.visible = !lockNow;
        } else if (Input.GetKeyDown(KeyCode.Escape) && Cursor.lockState == CursorLockMode.Locked) {
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;
        }

        if (Input.GetMouseButton(1) || Cursor.lockState == CursorLockMode.Locked) {
            yaw += Input.GetAxis("Mouse X") * 2f;
            pitch = Mathf.Clamp(pitch - Input.GetAxis("Mouse Y") * 2f, -85f, 85f);
            transform.rotation = Quaternion.Euler(pitch, yaw, 0f);
        }

        var input = new Vector3(Input.GetAxisRaw("Horizontal"), 0f, Input.GetAxisRaw("Vertical"));
        bool sprinting = Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift);
        var delta = Quaternion.Euler(0f, yaw, 0f) * Vector3.ClampMagnitude(input, 1f) * (sprinting ? sprintSpeed : walkSpeed) * Time.deltaTime;
        var p = transform.position;
        float inset = Mathf.Max(0f, wallThickness) + Mathf.Max(0f, playerRadius);
        delta.x = Mathf.Clamp(p.x + delta.x, minX + inset, maxX - inset) - p.x;
        delta.z = Mathf.Clamp(p.z + delta.z, minZ + inset, maxZ - inset) - p.z;
        if (motor != null) motor.Move(delta);

        bool interactPressed = Input.GetKeyDown(KeyCode.E)
            || (Cursor.lockState == CursorLockMode.Locked && Input.GetMouseButtonDown(0));
        if (interactPressed) {
            int hitCount = Physics.RaycastNonAlloc(
                p,
                transform.forward,
                raycastHits,
                InteractRaycastDistance,
                interactLayerMask,
                QueryTriggerInteraction.Ignore
            );
            float nearestDist = float.PositiveInfinity;
            Collider nearestCollider = null;
            for (int i = 0; i < hitCount; i++) {
                var col = raycastHits[i].collider;
                if (col == null || col == motor || col.transform.IsChildOf(transform)) continue;
                if (raycastHits[i].distance < nearestDist) {
                    nearestDist = raycastHits[i].distance;
                    nearestCollider = col;
                }
            }
            if (nearestCollider != null) {
                nearestCollider.GetComponentInParent<WallLightSwitch>()?.Toggle();
            }
        }

        for (int i = 0; i < ViewpointIds.Length; i++) {
            if (Input.GetKeyDown((KeyCode)((int)KeyCode.Alpha1 + i)) ||
                Input.GetKeyDown((KeyCode)((int)KeyCode.Keypad1 + i))) {
                TeleportTo(ViewpointIds[i]);
            }
        }
    }
}
}
