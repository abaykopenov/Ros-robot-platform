using System;
using UnityEngine;

/// <summary>
/// Digital Twin controller — syncs robot position, orientation, and steering
/// with real robot via rosbridge.
/// Subscribes to /odom (position, velocity) and /cmd_vel (steering).
/// </summary>
[RequireComponent(typeof(RosBridgeConnection))]
[RequireComponent(typeof(RobotModelBuilder))]
public class RobotDigitalTwin : MonoBehaviour
{
    [Header("Robot Config")]
    public float wheelBase = 0.2f;
    public bool trackPosition = false; // Follow odom position (disable for demo mode)
    public float groundHeight = 0.0f; // Y position of the robot

    [Header("Telemetry (read-only)")]
    public Vector3 odomPosition;
    public float yawDeg;
    public float linearVelocity;
    public float angularVelocity;
    public float steeringAngleDeg;
    public float batteryVoltage;

    private RosBridgeConnection _ros;
    private RobotModelBuilder _model;

    private Vector3 _targetPos;
    private float _targetYaw;
    private float _currentLinearVel;
    private float _currentAngularVel;
    private float _currentSteering;
    private bool _hasOdom;

    private readonly object _lock = new object();

    private void Awake()
    {
        _ros = GetComponent<RosBridgeConnection>();
        _model = GetComponent<RobotModelBuilder>();
    }

    private void OnEnable()
    {
        _ros.OnConnected += OnConnected;
        if (_ros.IsConnected) OnConnected();
    }

    private void OnDisable()
    {
        _ros.OnConnected -= OnConnected;
    }

    private void OnConnected()
    {
        Debug.Log("[DigitalTwin] Subscribing to robot topics...");

        // Odometry — position, orientation, velocity (10Hz is enough)
        _ros.Subscribe("/odom", "nav_msgs/Odometry", OnOdom, 100);

        // IMU — heading (backup, low rate)
        _ros.Subscribe("/imu", "sensor_msgs/Imu", OnImu, 500);

        // Battery voltage (very low rate)
        _ros.Subscribe("/PowerVoltage", "std_msgs/Float32", OnBattery, 2000);
    }

    private void OnOdom(string json)
    {
        try
        {
            var odom = JsonUtility.FromJson<OdomMsg>(json);
            if (odom == null || odom.pose == null) return;

            var p = odom.pose.pose.position;
            var q = odom.pose.pose.orientation;
            var tw = odom.twist.twist;

            // Yaw from quaternion
            float yaw = Mathf.Atan2(2f * (q.w * q.z + q.x * q.y),
                                     1f - 2f * (q.y * q.y + q.z * q.z));

            // Steering angle from angular.z and linear.x (Ackermann)
            float steering = 0;
            if (Mathf.Abs(tw.linear.x) > 0.01f)
            {
                steering = Mathf.Atan2(tw.angular.z * wheelBase, tw.linear.x) * Mathf.Rad2Deg;
            }

            lock (_lock)
            {
                // ROS → Unity: X=-ROS.Y, Z=-ROS.X
                _targetPos = new Vector3(-p.y, 0, -p.x);
                _targetYaw = -yaw * Mathf.Rad2Deg + 90f;
                _currentLinearVel = tw.linear.x;
                _currentAngularVel = tw.angular.z;
                _currentSteering = steering;
                _hasOdom = true;

                // Store raw odom for HUD
                odomPosition = new Vector3(p.x, p.y, p.z);
            }
        }
        catch (Exception e)
        {
            Debug.LogWarning($"[DigitalTwin] Odom parse error: {e.Message}");
        }
    }

    private void OnImu(string json)
    {
        // Could extract angular velocity for smoother rotation
        // For now, odom is sufficient
    }

    private void OnBattery(string json)
    {
        try
        {
            int dataStart = json.IndexOf("\"data\":") + 7;
            if (dataStart < 7) return;
            int dataEnd = json.IndexOfAny(new[] { ',', '}' }, dataStart);
            string val = json.Substring(dataStart, dataEnd - dataStart);
            batteryVoltage = float.Parse(val, System.Globalization.CultureInfo.InvariantCulture);
        }
        catch { }
    }

    private void Update()
    {
        if (!_hasOdom) return;

        Vector3 targetPos;
        float targetYaw;
        float linVel;
        float angVel;
        float steering;

        lock (_lock)
        {
            targetPos = _targetPos;
            targetYaw = _targetYaw;
            linVel = _currentLinearVel;
            angVel = _currentAngularVel;
            steering = _currentSteering;
        }

        // Only move/rotate if tracking enabled
        if (trackPosition)
        {
            // Smooth rotation
            Quaternion targetRot = Quaternion.Euler(0, targetYaw, 0);
            transform.rotation = Quaternion.Slerp(transform.rotation, targetRot, Time.deltaTime * 10f);

            // Smooth position
            Vector3 pos = Vector3.Lerp(transform.position, targetPos, Time.deltaTime * 10f);
            pos.y = groundHeight;
            transform.position = pos;
        }

        // Update model
        _model.SetSteeringAngle(steering);
        _model.SetWheelSpeed(linVel / 0.035f);

        // Update public telemetry for HUD
        yawDeg = targetYaw;
        linearVelocity = linVel;
        angularVelocity = angVel;
        steeringAngleDeg = steering;
    }

    // ── JSON Message Classes ──

    [Serializable]
    private class OdomMsg
    {
        public PoseWithCov pose;
        public TwistWithCov twist;
    }

    [Serializable]
    private class PoseWithCov
    {
        public PoseData pose;
    }

    [Serializable]
    private class TwistWithCov
    {
        public TwistData twist;
    }

    [Serializable]
    private class PoseData
    {
        public Vec3 position;
        public Quat orientation;
    }

    [Serializable]
    private class TwistData
    {
        public Vec3 linear;
        public Vec3 angular;
    }

    [Serializable]
    private class Vec3
    {
        public float x, y, z;
    }

    [Serializable]
    private class Quat
    {
        public float x, y, z, w;
    }
}
