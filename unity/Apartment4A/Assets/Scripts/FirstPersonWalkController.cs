using UnityEngine;
using Newtonsoft.Json.Linq;

namespace ChromaLab.Apartment4A {
public class FirstPersonWalkController : MonoBehaviour {
    public TextAsset layout;
    public float playerRadius=.32f, walkSpeed=2.6f, sprintSpeed=4.4f;
    public float minX=-6,maxX=6,minZ=-4.25f,maxZ=4.25f;
    float yaw,pitch;
    CharacterController motor;
    void Awake() {
        motor=GetComponent<CharacterController>() ?? gameObject.AddComponent<CharacterController>();
        motor.radius=playerRadius; motor.height=1.68f; motor.center=new Vector3(0,-.76f,0);
        yaw=transform.eulerAngles.y; pitch=Mathf.DeltaAngle(0,transform.eulerAngles.x);
    }
    public void TeleportTo(Vector3 position,float yawDeg,float pitchDeg) {
        if(motor) motor.enabled=false;
        transform.SetPositionAndRotation(position,Quaternion.Euler(pitchDeg,yawDeg,0));
        yaw=yawDeg; pitch=pitchDeg;
        if(motor) motor.enabled=true;
    }
    public void TeleportTo(string id) {
        var view=JObject.Parse(layout.text)["viewpoints"][id];
        if(view!=null) TeleportTo(view["position"].ToObject<Vector3>(),(float)view["yawDeg"],(float)view["pitchDeg"]);
    }
    void Update() {
        if(Input.GetMouseButton(1) || Cursor.lockState==CursorLockMode.Locked) {
            yaw+=Input.GetAxis("Mouse X")*2; pitch=Mathf.Clamp(pitch-Input.GetAxis("Mouse Y")*2,-85,85);
            transform.rotation=Quaternion.Euler(pitch,yaw,0);
        }
        var input=new Vector3(Input.GetAxisRaw("Horizontal"),0,Input.GetAxisRaw("Vertical"));
        var delta=Quaternion.Euler(0,yaw,0)*Vector3.ClampMagnitude(input,1)*(Input.GetKey(KeyCode.LeftShift)?sprintSpeed:walkSpeed)*Time.deltaTime;
        var p=transform.position;
        delta.x=Mathf.Clamp(p.x+delta.x,minX+playerRadius,maxX-playerRadius)-p.x;
        delta.z=Mathf.Clamp(p.z+delta.z,minZ+playerRadius,maxZ-playerRadius)-p.z;
        motor.Move(delta);
        if(Input.GetKeyDown(KeyCode.E) && Physics.Raycast(p,transform.forward,out var hit,2.3f))
            hit.collider.GetComponentInParent<WallLightSwitch>()?.Toggle();
        string[] ids={"spawn","living","study","kitchen"};
        for(int i=0;i<4;i++) if(Input.GetKeyDown((KeyCode)((int)KeyCode.Alpha1+i))) TeleportTo(ids[i]);
    }
}}
