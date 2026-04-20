using System.Collections;
using UnityEngine;
using UnityEngine.Networking;

/// <summary>
/// Streams camera from robot's web_video_server (HTTP MJPEG/snapshot).
/// Displays on a 3D quad floating near the robot or as UI texture.
/// Supports RGB camera and depth camera.
/// </summary>
public class CameraStream : MonoBehaviour
{
    [Header("Camera Config")]
    public string robotIP = "192.168.0.131";
    public int videoServerPort = 8080;
    public string topicName = "/camera/rgb/image_raw";
    public int quality = 30;
    public int width = 320;
    public int height = 240;
    public float refreshRate = 2f; // frames per second

    [Header("Display")]
    public string label = "RGB";
    public Vector3 displayOffset = new Vector3(0.4f, 0.3f, 0);
    public float displayScale = 0.3f;
    public bool billboard = true; // always face camera

    private Texture2D _texture;
    private Material _material;
    private GameObject _displayQuad;
    private GameObject _labelObj;
    private bool _streaming;

    private void Start()
    {
        // Create display quad
        _displayQuad = GameObject.CreatePrimitive(PrimitiveType.Quad);
        _displayQuad.name = $"CameraDisplay_{label}";
        _displayQuad.transform.SetParent(transform, false);
        _displayQuad.transform.localPosition = displayOffset;
        _displayQuad.transform.localScale = new Vector3(displayScale, displayScale * 0.75f, 1);

        // Remove collider
        var col = _displayQuad.GetComponent<Collider>();
        if (col) Destroy(col);

        // Material
        _material = new Material(Shader.Find("Unlit/Texture"));
        _displayQuad.GetComponent<Renderer>().material = _material;

        // Border frame
        var border = GameObject.CreatePrimitive(PrimitiveType.Quad);
        border.name = "Border";
        border.transform.SetParent(_displayQuad.transform, false);
        border.transform.localPosition = new Vector3(0, 0, 0.001f);
        border.transform.localScale = new Vector3(1.05f, 1.07f, 1);
        border.GetComponent<Renderer>().material = new Material(Shader.Find("Sprites/Default"));
        border.GetComponent<Renderer>().material.color = new Color(0, 0.8f, 0.8f, 0.5f);
        var borderCol = border.GetComponent<Collider>();
        if (borderCol) Destroy(borderCol);

        // Label
        _labelObj = new GameObject($"Label_{label}");
        _labelObj.transform.SetParent(_displayQuad.transform, false);
        _labelObj.transform.localPosition = new Vector3(-0.45f, 0.55f, 0);
        _labelObj.transform.localScale = Vector3.one * 0.01f;
        var tm = _labelObj.AddComponent<TextMesh>();
        tm.text = label;
        tm.fontSize = 40;
        tm.color = new Color(0, 1f, 0.8f);
        tm.anchor = TextAnchor.UpperLeft;
        tm.characterSize = 0.5f;

        // Texture
        _texture = new Texture2D(width, height, TextureFormat.RGB24, false);

        // Start streaming
        _streaming = true;
        StartCoroutine(SnapshotLoop());
    }

    private void Update()
    {
        // Billboard — face camera
        if (billboard && _displayQuad != null && Camera.main != null)
        {
            _displayQuad.transform.rotation = Camera.main.transform.rotation;
        }
    }

    private IEnumerator SnapshotLoop()
    {
        float interval = 1f / refreshRate;
        string url = $"http://{robotIP}:{videoServerPort}/snapshot" +
                     $"?topic={topicName}&quality={quality}&width={width}&height={height}";

        bool errorLogged = false;
        yield return new WaitForSeconds(2f);

        while (_streaming)
        {
            UnityWebRequest req = null;
            bool failed = false;

            try
            {
                req = UnityWebRequestTexture.GetTexture(url);
                req.timeout = 3;
            }
            catch (System.Exception e)
            {
                if (!errorLogged)
                {
                    Debug.LogWarning($"[CameraStream] {label}: {e.Message}. Enable Insecure HTTP in Player Settings.");
                    errorLogged = true;
                }
                failed = true;
            }

            if (failed)
            {
                yield return new WaitForSeconds(5f);
                continue;
            }

            yield return req.SendWebRequest();

            if (req.result == UnityWebRequest.Result.Success)
            {
                var tex = DownloadHandlerTexture.GetContent(req);
                if (tex != null)
                {
                    _material.mainTexture = tex;
                }
            }
            else if (!errorLogged)
            {
                Debug.LogWarning($"[CameraStream] {label}: {req.error}");
                errorLogged = true;
            }

            req.Dispose();
            yield return new WaitForSeconds(1f / refreshRate);
        }
    }

    private void OnDestroy()
    {
        _streaming = false;
        StopAllCoroutines();
        if (_texture) Destroy(_texture);
        if (_material) Destroy(_material);
    }

    /// <summary>
    /// Change IP at runtime.
    /// </summary>
    public void SetRobotIP(string ip)
    {
        robotIP = ip;
        // Restart stream
        _streaming = false;
        StopAllCoroutines();
        _streaming = true;
        StartCoroutine(SnapshotLoop());
    }
}
