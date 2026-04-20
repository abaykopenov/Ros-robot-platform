using UnityEngine;

/// <summary>
/// Full-featured HUD: LiDAR stats, robot telemetry, WASD keyboard control.
/// Always visible in screen space, scales with resolution.
/// </summary>
[RequireComponent(typeof(RosBridgeConnection))]
public class LidarHUD : MonoBehaviour
{
    [Header("References")]
    public LidarSubscriber subscriber;
    public PointCloudRenderer cloudRenderer;
    public RobotDigitalTwin digitalTwin;

    private RosBridgeConnection _ros;
    private float _fps;
    private float _fpsTimer;
    private int _frameCount;

    private GUIStyle _bgStyle;
    private GUIStyle _titleStyle;
    private GUIStyle _valueStyle;
    private GUIStyle _warnStyle;
    private GUIStyle _controlStyle;
    private bool _stylesInit;
    private int _lastScreenH;

    private void Awake()
    {
        _ros = GetComponent<RosBridgeConnection>();
    }

    private void Update()
    {
        _frameCount++;
        _fpsTimer += Time.unscaledDeltaTime;
        if (_fpsTimer >= 1f)
        {
            _fps = _frameCount / _fpsTimer;
            _frameCount = 0;
            _fpsTimer = 0f;
        }
    }

    private void InitStyles()
    {
        float scale = Mathf.Max(Screen.height / 1080f, 0.7f);
        int titleSize = Mathf.RoundToInt(20 * scale);
        int valueSize = Mathf.RoundToInt(16 * scale);

        _bgStyle = new GUIStyle(GUI.skin.box);
        Texture2D bgTex = new Texture2D(1, 1);
        bgTex.SetPixel(0, 0, new Color(0.05f, 0.05f, 0.12f, 0.9f));
        bgTex.Apply();
        _bgStyle.normal.background = bgTex;

        _titleStyle = new GUIStyle(GUI.skin.label)
        {
            fontSize = titleSize, fontStyle = FontStyle.Bold,
            richText = true, normal = { textColor = Color.white }
        };
        _valueStyle = new GUIStyle(GUI.skin.label)
        {
            fontSize = valueSize, richText = true,
            normal = { textColor = new Color(0.4f, 1f, 1f) }
        };
        _warnStyle = new GUIStyle(GUI.skin.label)
        {
            fontSize = valueSize, fontStyle = FontStyle.Bold,
            richText = true, normal = { textColor = new Color(1f, 0.3f, 0.3f) }
        };
        _controlStyle = new GUIStyle(GUI.skin.label)
        {
            fontSize = valueSize, richText = true,
            normal = { textColor = new Color(1f, 0.9f, 0.3f) }
        };
        _stylesInit = true;
        _lastScreenH = Screen.height;
    }

    private void OnGUI()
    {
        if (!_stylesInit || Screen.height != _lastScreenH) InitStyles();

        float scale = Mathf.Max(Screen.height / 1080f, 0.7f);
        float w = 380 * scale;
        float lineH = 24 * scale;
        float pad = 10 * scale;
        float sectionGap = 6 * scale;

        // Calculate total height
        int lines = 3; // status, fps, separator
        if (cloudRenderer != null) lines += 2;
        if (subscriber != null) lines += 2;
        if (digitalTwin != null) lines += 5;

        float totalH = pad * 2 + lines * lineH + sectionGap * 3;
        GUI.Box(new Rect(10, 10, w, totalH), "", _bgStyle);

        float x = 10 + pad;
        float y = 10 + pad;

        // ── Connection ──
        bool conn = _ros != null && _ros.IsConnected;
        string col = conn ? "#00ff88" : "#ff4444";
        string txt = conn ? "CONNECTED" : "DISCONNECTED";
        GUI.Label(new Rect(x, y, w, lineH), $"<color={col}>● {txt}</color>  <color=#888>{_ros?.robotIP}</color>", _titleStyle);
        y += lineH;

        GUI.Label(new Rect(x, y, w, lineH), $"FPS: <color=#ffdd44>{_fps:F0}</color>", _valueStyle);
        y += lineH;

        // ── LiDAR ──
        y += sectionGap;
        if (cloudRenderer != null)
        {
            string uc = cloudRenderer.totalUpdates > 0 ? "#00ff88" : "#ff4444";
            GUI.Label(new Rect(x, y, w, lineH),
                $"Points: <color=white>{cloudRenderer.currentPointCount}</color>  Updates: <color={uc}>{cloudRenderer.totalUpdates}</color>", _valueStyle);
            y += lineH;
        }
        if (subscriber != null)
        {
            string mc = subscriber.totalMsgReceived > 0 ? "#00ff88" : "#ff4444";
            GUI.Label(new Rect(x, y, w, lineH),
                $"Msgs: <color={mc}>{subscriber.totalMsgReceived}</color>  <color=#aaa>{subscriber.messagesPerSecond:F1}/s</color>  Src: <color=white>{subscriber.activeSource}</color>", _valueStyle);
            y += lineH;
        }

        // ── Robot Telemetry ──
        if (digitalTwin != null)
        {
            y += sectionGap;
            GUI.Label(new Rect(x, y, w, lineH), "<color=#ffaa00>── Robot Telemetry ──</color>", _titleStyle);
            y += lineH;

            var p = digitalTwin.odomPosition;
            GUI.Label(new Rect(x, y, w, lineH),
                $"Pos: <color=white>X={p.x:F2}  Y={p.y:F2}</color>  Yaw: <color=white>{digitalTwin.yawDeg:F1}°</color>", _valueStyle);
            y += lineH;

            GUI.Label(new Rect(x, y, w, lineH),
                $"Speed: <color=white>{digitalTwin.linearVelocity:F2}</color> m/s  ω: <color=white>{digitalTwin.angularVelocity:F2}</color> rad/s", _valueStyle);
            y += lineH;

            GUI.Label(new Rect(x, y, w, lineH),
                $"Steering: <color=white>{digitalTwin.steeringAngleDeg:F1}°</color>  Battery: <color=#44ff44>{digitalTwin.batteryVoltage:F1}V</color>", _valueStyle);
            y += lineH;
        }


    }
}
