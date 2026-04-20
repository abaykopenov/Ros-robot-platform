using UnityEngine;

/// <summary>
/// Builds 3D model of WheelTec Senior AKM BS robot using real STL meshes from URDF.
/// Includes chassis, 4 wheels (steering front), LiDAR, camera, and controller screen.
/// Falls back to procedural primitives if STL files not found.
/// Joint positions from senior_akm_bs_robot.urdf.
/// </summary>
public class RobotModelBuilder : MonoBehaviour
{
    private Transform _modelRoot;
    [Header("Wheel References (auto-created)")]
    public Transform frontLeftWheel;
    public Transform frontRightWheel;
    public Transform rearLeftWheel;
    public Transform rearRightWheel;

    [Header("LiDAR")]
    public Transform lidarHead;
    public float lidarSpinSpeed = 300f;

    [Header("Scale")]
    public float modelScale = 5.0f;

    [Header("Meshes")]
    public string meshPath = "";

    private void Awake()
    {
        if (string.IsNullOrEmpty(meshPath))
        {
            string[] searchPaths = new string[]
            {
                Application.dataPath + "/Models/V550",
                "/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/meshes/senior_akm_bs_meshes",
                Application.streamingAssetsPath + "/Models/V550"
            };
            foreach (var p in searchPaths)
            {
                if (System.IO.Directory.Exists(p) && System.IO.File.Exists(p + "/base_link.STL"))
                {
                    meshPath = p;
                    break;
                }
            }
        }
        BuildRobot();
    }

    private void Update()
    {
        if (lidarHead != null)
            lidarHead.Rotate(Vector3.up, lidarSpinSpeed * Time.deltaTime, Space.Self);
    }

    public void SetSteeringAngle(float angleDeg)
    {
        if (frontLeftWheel != null)
            frontLeftWheel.localRotation = Quaternion.Euler(0, angleDeg, 0);
        if (frontRightWheel != null)
            frontRightWheel.localRotation = Quaternion.Euler(0, angleDeg, 0);
    }

    public void SetWheelSpeed(float speedRadPerSec)
    {
        float degPerFrame = speedRadPerSec * Mathf.Rad2Deg * Time.deltaTime;
        RotateWheel(rearLeftWheel, degPerFrame);
        RotateWheel(rearRightWheel, degPerFrame);
        RotateWheel(frontLeftWheel, degPerFrame);
        RotateWheel(frontRightWheel, degPerFrame);
    }

    private void RotateWheel(Transform wheel, float deg)
    {
        if (wheel != null && wheel.childCount > 0)
            wheel.GetChild(0).Rotate(Vector3.right, deg, Space.Self);
    }

    private void BuildRobot()
    {
        var modelRoot = new GameObject("ModelRoot");
        modelRoot.transform.SetParent(transform, false);
        modelRoot.transform.localScale = Vector3.one * modelScale;
        _modelRoot = modelRoot.transform;

        bool hasStl = !string.IsNullOrEmpty(meshPath) &&
                      System.IO.File.Exists(meshPath + "/base_link.STL");

        if (hasStl)
        {
            Debug.Log($"[RobotModel] Loading Senior AKM BS meshes from {meshPath}");
            BuildFromSTL();
        }
        else
        {
            Debug.Log("[RobotModel] STL not found, using procedural model");
            BuildProcedural();
        }
    }

    // ══════════════════════════════════════════════
    //  REAL STL MODEL — Senior AKM BS (from URDF)
    //  Joint positions: senior_akm_bs_robot.urdf
    // ══════════════════════════════════════════════
    private void BuildFromSTL()
    {
        // ── Base link (chassis) ──
        LoadPart("Chassis", "base_link.STL", Vector3.zero, HexColor("#2d2d2d"));

        // ── Camera ── camera_joint: xyz=0.16578 0.00095 0.089704
        LoadPart("Camera", "camera_link.STL",
            RosToUnity(0.16578f, 0.00095f, 0.089704f), HexColor("#444455"));

        // ── LiDAR ── laser_joint: xyz=0.087145 0.00067 0.11102
        var lidarObj = LoadPart("LidarHead", "laser.STL",
            RosToUnity(0.087145f, 0.00067f, 0.11102f), HexColor("#333333"));
        if (lidarObj != null)
        {
            lidarHead = lidarObj.transform;
            // Glow ring
            var glow = CreateCylinder("LidarGlow",
                lidarObj.transform.localPosition + new Vector3(0, 0.015f, 0),
                0.042f, 0.01f, new Color(0, 0.8f, 0.8f, 0.3f));
            var glowMat = glow.GetComponent<Renderer>().material;
            glowMat.EnableKeyword("_EMISSION");
            glowMat.SetColor("_EmissionColor", new Color(0, 0.8f, 0.8f) * 2f);
        }

        // ── Controller/Screen ── controller_joint: xyz=0.046179 -0.0078 0.028
        var screen = LoadPart("Screen", "controller_link.STL",
            RosToUnity(0.046179f, -0.0078f, 0.028f), HexColor("#111122"));
        if (screen != null)
        {
            // Add screen glow
            var screenGlow = CreateBox("ScreenGlow",
                screen.transform.localPosition + new Vector3(0, 0.03f, 0.01f),
                new Vector3(0.06f, 0.04f, 0.002f), new Color(0.1f, 0.3f, 0.8f, 0.5f));
            var sgMat = screenGlow.GetComponent<Renderer>().material;
            sgMat.EnableKeyword("_EMISSION");
            sgMat.SetColor("_EmissionColor", new Color(0.1f, 0.3f, 0.8f) * 1.5f);
        }

        // ── Front Left Wheel ── lf_joint: xyz=0.16117 0.15428 0.0241
        frontLeftWheel = CreateWheelFromSTL("FrontLeft",
            "lf_wheel_link.STL",
            RosToUnity(0.16117f, 0.15428f, 0.0241f));

        // ── Front Right Wheel ── rf_joint: xyz=0.16118 -0.15295 0.0241
        frontRightWheel = CreateWheelFromSTL("FrontRight",
            "rf_wheel_link.STL",
            RosToUnity(0.16118f, -0.15295f, 0.0241f));

        // ── Rear Left Wheel ── lb_joint: xyz=-0.15752 0.15588 0.024
        rearLeftWheel = CreateWheelFromSTL("RearLeft",
            "lb_wheel_link.STL",
            RosToUnity(-0.15752f, 0.15588f, 0.024f));

        // ── Rear Right Wheel ── rb_joint: xyz=-0.15752 -0.15435 0.024
        rearRightWheel = CreateWheelFromSTL("RearRight",
            "rb_wheel_link.STL",
            RosToUnity(-0.15752f, -0.15435f, 0.024f));

        // ── Headlights ──
        CreateSphere("HeadlightL", RosToUnity(0.20f, 0.10f, 0.05f), 0.008f, HexColor("#ffdd44"), true);
        CreateSphere("HeadlightR", RosToUnity(0.20f, -0.10f, 0.05f), 0.008f, HexColor("#ffdd44"), true);

        // ── Tail lights ──
        CreateSphere("TaillightL", RosToUnity(-0.20f, 0.10f, 0.05f), 0.006f, HexColor("#ff2222"), true);
        CreateSphere("TaillightR", RosToUnity(-0.20f, -0.10f, 0.05f), 0.006f, HexColor("#ff2222"), true);
    }

    private GameObject LoadPart(string name, string stlFile, Vector3 pos, Color color)
    {
        // Try multiple file name variations
        string[] candidates = new string[] {
            meshPath + "/" + stlFile,
            meshPath + "/" + stlFile.Replace(".STL", "_link.STL"),
            meshPath + "/" + stlFile.Replace("_link.STL", ".STL")
        };

        Mesh mesh = null;
        foreach (var path in candidates)
        {
            if (System.IO.File.Exists(path))
            {
                mesh = StlLoader.LoadStl(path);
                if (mesh != null) break;
            }
        }

        if (mesh == null)
        {
            Debug.LogWarning($"[RobotModel] Missing mesh: {stlFile}");
            return null;
        }

        var obj = CreateMeshObject(name, mesh, pos, color);
        obj.transform.SetParent(_modelRoot, false);
        return obj;
    }

    private Transform CreateWheelFromSTL(string name, string stlFile, Vector3 position)
    {
        var pivot = new GameObject($"Wheel_{name}");
        pivot.transform.SetParent(_modelRoot, false);
        pivot.transform.localPosition = position;

        string path = meshPath + "/" + stlFile;
        Mesh mesh = System.IO.File.Exists(path) ? StlLoader.LoadStl(path) : null;

        if (mesh != null)
        {
            var wheelObj = CreateMeshObject($"WheelMesh_{name}", mesh, Vector3.zero, HexColor("#1a1a1a"));
            wheelObj.transform.SetParent(pivot.transform, false);
        }
        else
        {
            var wheel = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            wheel.name = $"WheelMesh_{name}";
            wheel.transform.SetParent(pivot.transform, false);
            wheel.transform.localRotation = Quaternion.Euler(0, 0, 90);
            wheel.transform.localScale = new Vector3(0.065f, 0.02f, 0.065f);
            wheel.GetComponent<Renderer>().material.color = HexColor("#1a1a1a");
            var col = wheel.GetComponent<Collider>();
            if (col) Destroy(col);
        }

        return pivot.transform;
    }

    private GameObject CreateMeshObject(string name, Mesh mesh, Vector3 pos, Color color)
    {
        var obj = new GameObject(name);
        var mf = obj.AddComponent<MeshFilter>();
        mf.mesh = mesh;
        var mr = obj.AddComponent<MeshRenderer>();
        mr.material = CreateMaterial(color);
        obj.transform.localPosition = pos;
        return obj;
    }

    private static Material CreateMaterial(Color color)
    {
        Shader shader = Shader.Find("Universal Render Pipeline/Lit")
            ?? Shader.Find("Standard")
            ?? Shader.Find("Legacy Shaders/Diffuse")
            ?? Shader.Find("Sprites/Default");

        var mat = new Material(shader);
        mat.color = color;
        if (mat.HasProperty("_BaseColor"))
            mat.SetColor("_BaseColor", color);
        if (mat.HasProperty("_Metallic"))
            mat.SetFloat("_Metallic", 0.3f);
        if (mat.HasProperty("_Smoothness"))
            mat.SetFloat("_Smoothness", 0.5f);
        if (mat.HasProperty("_Glossiness"))
            mat.SetFloat("_Glossiness", 0.5f);
        return mat;
    }

    /// <summary>
    /// Convert ROS coordinates (x=fwd, y=left, z=up) to Unity (x=right, y=up, z=fwd)
    /// </summary>
    private static Vector3 RosToUnity(float rosX, float rosY, float rosZ)
    {
        return new Vector3(-rosY, rosZ, rosX);
    }

    // ══════════════════════════════════════════════
    //  FALLBACK PROCEDURAL MODEL
    // ══════════════════════════════════════════════
    private void BuildProcedural()
    {
        _modelRoot.localRotation = Quaternion.Euler(0, 270, 0);

        CreateBox("Chassis", new Vector3(0, 0.12f, 0),
            new Vector3(0.70f, 0.08f, 0.80f), HexColor("#2d2d2d"));
        CreateBox("TopPlate", new Vector3(0, 0.17f, 0),
            new Vector3(0.68f, 0.01f, 0.78f), HexColor("#404040"));
        CreateBox("Electronics", new Vector3(0, 0.22f, -0.05f),
            new Vector3(0.40f, 0.08f, 0.45f), HexColor("#1a1a2e"));

        var lidarObj = CreateCylinder("LidarHead", new Vector3(0, 0.32f, 0.10f),
            0.04f, 0.04f, HexColor("#0a0a0a"));
        lidarHead = lidarObj.transform;

        CreateBox("CameraBody", new Vector3(0, 0.18f, 0.40f),
            new Vector3(0.08f, 0.06f, 0.03f), HexColor("#222233"));
        CreateBox("Screen", new Vector3(0, 0.26f, 0),
            new Vector3(0.12f, 0.08f, 0.01f), HexColor("#111122"));

        CreateSphere("HeadlightL", new Vector3(0.28f, 0.14f, 0.40f), 0.015f, HexColor("#ffdd44"), true);
        CreateSphere("HeadlightR", new Vector3(-0.28f, 0.14f, 0.40f), 0.015f, HexColor("#ffdd44"), true);
        CreateSphere("TaillightL", new Vector3(0.28f, 0.14f, -0.40f), 0.012f, HexColor("#ff2222"), true);
        CreateSphere("TaillightR", new Vector3(-0.28f, 0.14f, -0.40f), 0.012f, HexColor("#ff2222"), true);

        float wheelY = 0.065f, wheelTrack = 0.37f, wheelBase = 0.30f;
        frontLeftWheel = CreateWheelProcedural("FrontLeft", new Vector3(wheelTrack, wheelY, wheelBase));
        frontRightWheel = CreateWheelProcedural("FrontRight", new Vector3(-wheelTrack, wheelY, wheelBase));
        rearLeftWheel = CreateWheelProcedural("RearLeft", new Vector3(wheelTrack, wheelY, -wheelBase));
        rearRightWheel = CreateWheelProcedural("RearRight", new Vector3(-wheelTrack, wheelY, -wheelBase));
    }

    private Transform CreateWheelProcedural(string name, Vector3 pos)
    {
        var pivot = new GameObject($"Wheel_{name}");
        pivot.transform.SetParent(_modelRoot, false);
        pivot.transform.localPosition = pos;

        var wheel = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        wheel.name = $"WheelMesh_{name}";
        wheel.transform.SetParent(pivot.transform, false);
        wheel.transform.localRotation = Quaternion.Euler(0, 0, 90);
        wheel.transform.localScale = new Vector3(0.13f, 0.04f, 0.13f);
        wheel.GetComponent<Renderer>().material.color = HexColor("#1a1a1a");
        var col = wheel.GetComponent<Collider>();
        if (col) Destroy(col);
        return pivot.transform;
    }

    // ── Primitive Helpers ──
    private GameObject CreateBox(string name, Vector3 pos, Vector3 size, Color color)
    {
        var obj = GameObject.CreatePrimitive(PrimitiveType.Cube);
        obj.name = name;
        obj.transform.SetParent(_modelRoot, false);
        obj.transform.localPosition = pos;
        obj.transform.localScale = size;
        obj.GetComponent<Renderer>().material = CreateMaterial(color);
        var col = obj.GetComponent<Collider>();
        if (col) Destroy(col);
        return obj;
    }

    private GameObject CreateCylinder(string name, Vector3 pos, float radius, float height, Color color)
    {
        var obj = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        obj.name = name;
        obj.transform.SetParent(_modelRoot, false);
        obj.transform.localPosition = pos;
        obj.transform.localScale = new Vector3(radius * 2, height / 2, radius * 2);
        obj.GetComponent<Renderer>().material = CreateMaterial(color);
        var col = obj.GetComponent<Collider>();
        if (col) Destroy(col);
        return obj;
    }

    private GameObject CreateSphere(string name, Vector3 pos, float radius, Color color, bool emissive = false)
    {
        var obj = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        obj.name = name;
        obj.transform.SetParent(_modelRoot, false);
        obj.transform.localPosition = pos;
        obj.transform.localScale = Vector3.one * radius * 2;
        var mat = CreateMaterial(color);
        if (emissive)
        {
            mat.EnableKeyword("_EMISSION");
            mat.SetColor("_EmissionColor", color * 2f);
        }
        obj.GetComponent<Renderer>().material = mat;
        var col = obj.GetComponent<Collider>();
        if (col) Destroy(col);
        return obj;
    }

    private static Color HexColor(string hex)
    {
        ColorUtility.TryParseHtmlString(hex, out Color c);
        return c;
    }
}
