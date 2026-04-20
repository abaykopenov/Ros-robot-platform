using UnityEngine;

/// <summary>
/// Point cloud renderer — matches web DemoLidar.tsx aesthetics.
/// Ring buffer keeps last N scans. Jet colormap dist/10.
/// World space particles — not affected by parent model scale.
/// </summary>
public class PointCloudRenderer : MonoBehaviour
{
    [Header("Rendering")]
    public float pointSize = 0.03f;
    public int maxScans = 1; // 1 = web-like (latest only), 30+ = accumulated

    [Header("Color Mapping")]
    public float maxDistance = 10f;

    [Header("Debug (read-only)")]
    [SerializeField] public int currentPointCount;
    [SerializeField] public int totalUpdates;

    private ParticleSystem _ps;
    private ParticleSystemRenderer _psRenderer;
    private ParticleSystem.Particle[] _particles;

    // Ring buffer
    private Vector3[][] _scanBuffer;
    private Color[][] _colorBuffer;
    private int[] _scanSizes;
    private int _scanHead;
    private int _scanCount;
    private int _maxParticles = 2000;

    private void Awake()
    {
        // Dark background like web (#303030)
        if (Camera.main != null)
        {
            Camera.main.clearFlags = CameraClearFlags.SolidColor;
            Camera.main.backgroundColor = HexColor("#303030");
        }

        var go = new GameObject("PointCloudParticles");
        go.transform.SetParent(transform, false);
        go.transform.localPosition = Vector3.zero;
        go.transform.localRotation = Quaternion.identity;
        go.transform.localScale = Vector3.one;

        _ps = go.AddComponent<ParticleSystem>();
        _ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);

        var main = _ps.main;
        main.loop = false;
        main.playOnAwake = false;
        main.maxParticles = 100000;
        main.startLifetime = 999f;
        main.startSpeed = 0f;
        main.startSize = pointSize;
        main.startColor = Color.white;
        main.simulationSpace = ParticleSystemSimulationSpace.World;
        main.gravityModifier = 0f;
        main.scalingMode = ParticleSystemScalingMode.Shape;

        var emission = _ps.emission;
        emission.enabled = false;
        var shape = _ps.shape;
        shape.enabled = false;

        _psRenderer = go.GetComponent<ParticleSystemRenderer>();
        _psRenderer.renderMode = ParticleSystemRenderMode.Billboard;
        _psRenderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        _psRenderer.receiveShadows = false;

        // Opaque unlit — crisp dots (like web gl.POINTS)
        var mat = new Material(Shader.Find("Particles/Standard Unlit"));
        mat.SetFloat("_Surface", 0);
        mat.SetFloat("_ColorMode", 1);
        _psRenderer.material = mat;

        // Init ring buffer
        InitBuffer();

        Debug.Log($"[PointCloud] Ready — maxScans={maxScans}");
    }

    private void InitBuffer()
    {
        int ms = Mathf.Max(1, maxScans);
        _scanBuffer = new Vector3[ms][];
        _colorBuffer = new Color[ms][];
        _scanSizes = new int[ms];
        for (int i = 0; i < ms; i++)
        {
            _scanBuffer[i] = new Vector3[0];
            _colorBuffer[i] = new Color[0];
        }
        _scanHead = 0;
        _scanCount = 0;
        _maxParticles = ms * 1500;
        _particles = new ParticleSystem.Particle[_maxParticles];
        var main = _ps.main;
        main.maxParticles = _maxParticles;
    }

    /// <summary>
    /// Called by LidarSubscriber each new scan.
    /// </summary>
    public void UpdatePoints(Vector3[] positions, float[] heights)
    {
        if (_ps == null || positions == null || positions.Length == 0) return;

        totalUpdates++;

        // Re-init if maxScans changed
        if (_scanBuffer == null || _scanBuffer.Length != Mathf.Max(1, maxScans))
            InitBuffer();

        int n = Mathf.Min(positions.Length, 1500);
        currentPointCount = n;

        // Build colors
        Color[] colors = new Color[n];
        for (int i = 0; i < n; i++)
        {
            float dist = Mathf.Sqrt(positions[i].x * positions[i].x +
                                     positions[i].z * positions[i].z);
            float t = Mathf.Clamp01(dist / maxDistance);
            colors[i] = JetColor(t);
        }

        // Store in ring buffer
        _scanBuffer[_scanHead] = new Vector3[n];
        System.Array.Copy(positions, _scanBuffer[_scanHead], n);
        _colorBuffer[_scanHead] = colors;
        _scanSizes[_scanHead] = n;
        _scanHead = (_scanHead + 1) % _scanBuffer.Length;
        if (_scanCount < _scanBuffer.Length) _scanCount++;

        // Rebuild particles from all scans
        Vector3 origin = transform.position;
        int idx = 0;

        for (int s = 0; s < _scanCount && idx < _maxParticles; s++)
        {
            int scanIdx = (_scanHead - _scanCount + s + _scanBuffer.Length) % _scanBuffer.Length;
            float ageFactor = (_scanCount == 1) ? 1f : (float)(s + 1) / _scanCount;

            for (int i = 0; i < _scanSizes[scanIdx] && idx < _maxParticles; i++)
            {
                _particles[idx].position = origin + _scanBuffer[scanIdx][i];
                _particles[idx].startSize = pointSize;
                _particles[idx].remainingLifetime = 999f;
                _particles[idx].startLifetime = 999f;

                Color c = _colorBuffer[scanIdx][i];
                c.a = Mathf.Lerp(0.3f, 1f, ageFactor);
                _particles[idx].startColor = c;
                idx++;
            }
        }

        _ps.SetParticles(_particles, idx);
    }

    private static Color JetColor(float t)
    {
        t = Mathf.Clamp01(t);
        if (t < 0.125f) return new Color(0, 0, 0.5f + t * 4f);
        if (t < 0.375f) return new Color(0, (t - 0.125f) * 4f, 1f);
        if (t < 0.625f) return new Color((t - 0.375f) * 4f, 1f, 1f - (t - 0.375f) * 4f);
        if (t < 0.875f) return new Color(1f, 1f - (t - 0.625f) * 4f, 0);
        return new Color(1f - (t - 0.875f) * 4f, 0, 0);
    }

    private static Color HexColor(string hex)
    {
        ColorUtility.TryParseHtmlString(hex, out Color c);
        return c;
    }

    private void OnDestroy()
    {
        if (_ps != null) Destroy(_ps.gameObject);
    }
}
