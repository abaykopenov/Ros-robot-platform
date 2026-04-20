using System;
using UnityEngine;

/// <summary>
/// Subscribes to /pointcloud_json from rosbridge and feeds data to PointCloudRenderer.
/// The pointcloud_json topic publishes: {"n": count, "x": [...], "y": [...], "z": [...]}
/// </summary>
[RequireComponent(typeof(RosBridgeConnection))]
public class LidarSubscriber : MonoBehaviour
{
    [Header("Topics")]
    public string pointcloudTopic = "/pointcloud_json";
    public string scanTopic = "/scan_filtered";

    [Header("Display")]
    public PointCloudRenderer pointCloudRenderer;

    [Header("Stats")]
    [SerializeField] public int lastPointCount;
    [SerializeField] public float messagesPerSecond;
    [SerializeField] public int totalMsgReceived;
    [SerializeField] public string activeSource = "waiting";

    private RosBridgeConnection _ros;
    private Vector3[] _pointBuffer;
    private float[] _heightBuffer;
    private bool _hasNewData;
    private readonly object _lock = new object();

    private int _msgCount;
    private float _msgTimer;

    private void Awake()
    {
        _ros = GetComponent<RosBridgeConnection>();
        _pointBuffer = new Vector3[0];
        _heightBuffer = new float[0];
    }

    private void OnEnable()
    {
        _ros.OnConnected += OnRosConnected;
        _ros.OnDisconnected += OnRosDisconnected;
        if (_ros.IsConnected) OnRosConnected();
    }

    private void OnDisable()
    {
        _ros.OnConnected -= OnRosConnected;
        _ros.OnDisconnected -= OnRosDisconnected;
    }

    private void OnRosConnected()
    {
        activeSource = "waiting";
        Debug.Log("[LidarSub] Connected, subscribing...");

        // 3D point cloud — NO throttle, maximum real-time speed
        _ros.Subscribe(pointcloudTopic, "std_msgs/String", OnPointCloudJson, 0);

        // 2D scan fallback
        _ros.Subscribe(scanTopic, "sensor_msgs/LaserScan", OnLaserScan, 0);
    }

    private void OnRosDisconnected()
    {
        activeSource = "disconnected";
    }

    private void OnPointCloudJson(string json)
    {
        try
        {
            // FAST manual parser — no JsonUtility, no Substring, no allocations
            // Format: {"data": "{\"n\":1000,\"x\":[1.2,3.4,...],\"y\":[...],\"z\":[...]}"}
            // We parse the float arrays directly from the source string

            // Find "n": value
            int nIdx = json.IndexOf("\\\"n\\\"");
            if (nIdx < 0) nIdx = json.IndexOf("\"n\"");
            if (nIdx < 0) return;

            int nStart = json.IndexOf(':', nIdx + 3) + 1;
            int nEnd = json.IndexOfAny(new[] { ',', '}', '\\' }, nStart);
            if (nStart <= 0 || nEnd <= nStart) return;

            int n = 0;
            for (int i = nStart; i < nEnd; i++)
            {
                char c = json[i];
                if (c >= '0' && c <= '9') n = n * 10 + (c - '0');
            }
            if (n == 0) return;
            n = Mathf.Min(n, 1500);

            // Parse arrays x, y, z using fast scanner
            float[] xArr = ParseFloatArray(json, "\\\"x\\\"", n);
            if (xArr == null) xArr = ParseFloatArray(json, "\"x\"", n);

            float[] yArr = ParseFloatArray(json, "\\\"y\\\"", n);
            if (yArr == null) yArr = ParseFloatArray(json, "\"y\"", n);

            float[] zArr = ParseFloatArray(json, "\\\"z\\\"", n);
            if (zArr == null) zArr = ParseFloatArray(json, "\"z\"", n);

            if (xArr == null || yArr == null || zArr == null) return;

            if (_msgCount == 0)
                Debug.Log($"[LidarSub] FAST PARSED {n} pts OK");

            lock (_lock)
            {
                if (_pointBuffer.Length != n)
                {
                    _pointBuffer = new Vector3[n];
                    _heightBuffer = new float[n];
                }

                for (int i = 0; i < n; i++)
                {
                    _pointBuffer[i] = new Vector3(-yArr[i], zArr[i], xArr[i]);
                    _heightBuffer[i] = zArr[i];
                }
                _hasNewData = true;
                activeSource = "pointcloud";
                lastPointCount = n;
            }

            _msgCount++;
            totalMsgReceived++;
        }
        catch (Exception e)
        {
            Debug.LogWarning($"[LidarSub] Parse error: {e.Message}");
        }
    }

    /// <summary>
    /// Fast float array parser — scans JSON string in-place without allocations.
    /// Finds "key":[ and parses up to maxN floats.
    /// </summary>
    private static float[] ParseFloatArray(string json, string key, int maxN)
    {
        int keyIdx = json.IndexOf(key);
        if (keyIdx < 0) return null;

        // Find [ after key
        int bracketStart = json.IndexOf('[', keyIdx + key.Length);
        if (bracketStart < 0) return null;

        float[] result = new float[maxN];
        int count = 0;
        int i = bracketStart + 1;
        int len = json.Length;

        while (i < len && count < maxN)
        {
            // Skip whitespace and commas
            char c = json[i];
            if (c == ' ' || c == ',' || c == '\n' || c == '\r' || c == '\t') { i++; continue; }
            if (c == ']') break;

            // Parse one float number
            bool neg = false;
            if (c == '-') { neg = true; i++; }

            float val = 0f;
            // Integer part
            while (i < len && json[i] >= '0' && json[i] <= '9')
            {
                val = val * 10f + (json[i] - '0');
                i++;
            }
            // Decimal part
            if (i < len && json[i] == '.')
            {
                i++;
                float frac = 0.1f;
                while (i < len && json[i] >= '0' && json[i] <= '9')
                {
                    val += (json[i] - '0') * frac;
                    frac *= 0.1f;
                    i++;
                }
            }
            // Scientific notation (e.g., 1.5e-3)
            if (i < len && (json[i] == 'e' || json[i] == 'E'))
            {
                i++;
                bool expNeg = false;
                if (i < len && json[i] == '-') { expNeg = true; i++; }
                else if (i < len && json[i] == '+') { i++; }
                int exp = 0;
                while (i < len && json[i] >= '0' && json[i] <= '9')
                {
                    exp = exp * 10 + (json[i] - '0');
                    i++;
                }
                float mult = 1f;
                for (int e = 0; e < exp; e++) mult *= 10f;
                if (expNeg) val /= mult; else val *= mult;
            }

            result[count] = neg ? -val : val;
            count++;
        }

        if (count < maxN)
        {
            // Array shorter than expected, resize
            float[] trimmed = new float[count];
            System.Array.Copy(result, trimmed, count);
            return trimmed;
        }
        return result;
    }

    private void OnLaserScan(string json)
    {
        if (activeSource == "pointcloud") return; // prefer 3D cloud

        try
        {
            var scan = JsonUtility.FromJson<LaserScanMsg>(json);
            if (scan == null || scan.ranges == null || scan.ranges.Length == 0) return;

            int valid = 0;
            for (int i = 0; i < scan.ranges.Length; i++)
            {
                float r = scan.ranges[i];
                if (float.IsFinite(r) && r > scan.range_min + 0.15f && r < scan.range_max)
                    valid++;
            }

            lock (_lock)
            {
                if (_pointBuffer.Length != valid)
                {
                    _pointBuffer = new Vector3[valid];
                    _heightBuffer = new float[valid];
                }

                int idx = 0;
                for (int i = 0; i < scan.ranges.Length && idx < valid; i++)
                {
                    float r = scan.ranges[i];
                    if (!float.IsFinite(r) || r < scan.range_min + 0.15f || r > scan.range_max) continue;

                    float angle = scan.angle_min + i * scan.angle_increment;
                    float lx = r * Mathf.Cos(angle);
                    float ly = r * Mathf.Sin(angle);

                    // ROS → Unity
                    _pointBuffer[idx] = new Vector3(-ly, 0f, lx);
                    _heightBuffer[idx] = 0f;
                    idx++;
                }

                _hasNewData = true;
                activeSource = "scan";
                lastPointCount = valid;
            }

            _msgCount++;
        }
        catch (Exception e)
        {
            Debug.LogWarning($"[LidarSub] LaserScan parse error: {e.Message}");
        }
    }

    private void Update()
    {
        // Stats
        _msgTimer += Time.deltaTime;
        if (_msgTimer >= 1f)
        {
            messagesPerSecond = _msgCount / _msgTimer;
            _msgCount = 0;
            _msgTimer = 0f;
        }

        // Push data to renderer
        if (_hasNewData)
        {
            if (pointCloudRenderer == null)
            {
                Debug.LogError("[LidarSub] pointCloudRenderer is NULL! Assign it in Inspector.");
                _hasNewData = false;
                return;
            }
            lock (_lock)
            {
                pointCloudRenderer.UpdatePoints(_pointBuffer, _heightBuffer);
                _hasNewData = false;
            }
        }
    }

    [Serializable]
    private class PointCloudData
    {
        public int n;
        public float[] x;
        public float[] y;
        public float[] z;
    }

    [Serializable]
    private class LaserScanMsg
    {
        public float angle_min;
        public float angle_max;
        public float angle_increment;
        public float range_min;
        public float range_max;
        public float[] ranges;
    }
}
