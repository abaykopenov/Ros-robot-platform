using System;
using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;

/// <summary>
/// WebSocket client for rosbridge_suite.
/// Connects to ws://robot_ip:9090 and handles JSON-RPC messaging.
/// </summary>
public class RosBridgeConnection : MonoBehaviour
{
    [Header("Connection")]
    public string robotIP = "192.168.0.131";
    public int port = 9090;
    public bool autoConnect = true;
    public float reconnectDelay = 3f;

    public bool IsConnected => _ws != null && _ws.State == WebSocketState.Open;

    public event Action OnConnected;
    public event Action OnDisconnected;
    public event Action<string, string> OnMessageReceived; // (topic, jsonPayload)

    private ClientWebSocket _ws;
    private CancellationTokenSource _cts;
    private readonly ConcurrentQueue<string> _incomingMessages = new ConcurrentQueue<string>();
    private readonly ConcurrentDictionary<string, Action<string>> _topicCallbacks = new ConcurrentDictionary<string, Action<string>>();
    private bool _wasConnected;

    private void Start()
    {
        if (autoConnect) Connect();
    }

    private void OnDestroy()
    {
        Disconnect();
    }

    private int _totalReceived;
    private float _debugTimer;

    private void Update()
    {
        // Process max 3 messages per frame to prevent FPS drop
        // If queue backs up, skip to latest messages
        int queued = _incomingMessages.Count;

        // If too many queued, drain old ones (keep latest 5)
        while (_incomingMessages.Count > 5)
        {
            _incomingMessages.TryDequeue(out _);
            _totalReceived++;
        }

        int processed = 0;
        while (processed < 5 && _incomingMessages.TryDequeue(out string msg))
        {
            _totalReceived++;
            processed++;
            if (_totalReceived <= 3)
            {
                Debug.Log($"[RosBridge] Msg #{_totalReceived} (len={msg.Length}): {msg.Substring(0, Mathf.Min(200, msg.Length))}...");
            }
            ProcessMessage(msg);
        }

        _debugTimer += Time.deltaTime;
        if (_debugTimer >= 5f)
        {
            _debugTimer = 0;
            Debug.Log($"[RosBridge] Status: connected={IsConnected}, totalMsgs={_totalReceived}, queued={_incomingMessages.Count}, dropped={queued - processed}");
        }
    }

    public async void Connect()
    {
        if (IsConnected) return;

        string url = $"ws://{robotIP}:{port}";
        Debug.Log($"[RosBridge] Connecting to {url}...");

        _cts = new CancellationTokenSource();
        _ws = new ClientWebSocket();

        try
        {
            await _ws.ConnectAsync(new Uri(url), _cts.Token);
            Debug.Log("[RosBridge] Connected!");
            _wasConnected = true;
            OnConnected?.Invoke();

            // Start receive loop
            _ = ReceiveLoop();
        }
        catch (Exception e)
        {
            Debug.LogWarning($"[RosBridge] Connection failed: {e.Message}");
            if (autoConnect)
            {
                await Task.Delay((int)(reconnectDelay * 1000));
                Connect();
            }
        }
    }

    public void Disconnect()
    {
        _cts?.Cancel();
        if (_ws != null && _ws.State == WebSocketState.Open)
        {
            _ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "bye", CancellationToken.None);
        }
        _ws = null;
        _topicCallbacks.Clear();
        if (_wasConnected)
        {
            _wasConnected = false;
            OnDisconnected?.Invoke();
        }
    }

    /// <summary>
    /// Subscribe to a ROS topic via rosbridge.
    /// </summary>
    public void Subscribe(string topic, string msgType, Action<string> callback, int throttleRate = 0)
    {
        _topicCallbacks[topic] = callback;

        var sub = new RosBridgeSubscribe
        {
            op = "subscribe",
            topic = topic,
            type = msgType,
            throttle_rate = throttleRate
        };
        SendJson(JsonUtility.ToJson(sub));
        Debug.Log($"[RosBridge] Subscribed to {topic}");
    }

    /// <summary>
    /// Publish to a ROS topic.
    /// </summary>
    public void Publish(string topic, string msgType, string msgJson)
    {
        string json = $"{{\"op\":\"publish\",\"topic\":\"{topic}\",\"type\":\"{msgType}\",\"msg\":{msgJson}}}";
        SendJson(json);
    }

    public void Unsubscribe(string topic)
    {
        _topicCallbacks.TryRemove(topic, out _);
        string json = $"{{\"op\":\"unsubscribe\",\"topic\":\"{topic}\"}}";
        SendJson(json);
    }

    private async void SendJson(string json)
    {
        if (!IsConnected) return;
        try
        {
            byte[] data = Encoding.UTF8.GetBytes(json);
            await _ws.SendAsync(new ArraySegment<byte>(data), WebSocketMessageType.Text, true, _cts.Token);
        }
        catch (Exception e)
        {
            Debug.LogWarning($"[RosBridge] Send error: {e.Message}");
        }
    }

    private async Task ReceiveLoop()
    {
        byte[] buffer = new byte[1024 * 256]; // 256KB receive buffer
        try
        {
            while (_ws.State == WebSocketState.Open && !_cts.Token.IsCancellationRequested)
            {
                var result = await _ws.ReceiveAsync(new ArraySegment<byte>(buffer), _cts.Token);
                if (result.MessageType == WebSocketMessageType.Close) break;

                string msg = Encoding.UTF8.GetString(buffer, 0, result.Count);

                // Handle fragmented messages
                if (!result.EndOfMessage)
                {
                    StringBuilder sb = new StringBuilder(msg);
                    while (!result.EndOfMessage)
                    {
                        result = await _ws.ReceiveAsync(new ArraySegment<byte>(buffer), _cts.Token);
                        sb.Append(Encoding.UTF8.GetString(buffer, 0, result.Count));
                    }
                    msg = sb.ToString();
                }

                _incomingMessages.Enqueue(msg);
            }
        }
        catch (Exception e)
        {
            if (!_cts.Token.IsCancellationRequested)
                Debug.LogWarning($"[RosBridge] Receive error: {e.Message}");
        }

        Debug.Log("[RosBridge] Disconnected");
        OnDisconnected?.Invoke();

        // Auto-reconnect
        if (autoConnect && !_cts.Token.IsCancellationRequested)
        {
            await Task.Delay((int)(reconnectDelay * 1000));
            Connect();
        }
    }

    private void ProcessMessage(string json)
    {
        try
        {
            // Find topic — handle both "topic":"value" and "topic": "value" (with space)
            int topicIdx = json.IndexOf("\"topic\"");
            if (topicIdx < 0) return;
            // Skip past "topic", then find the next quote (which starts the value)
            int quoteAfterColon = json.IndexOf('"', topicIdx + 7); // skip "topic" (7 chars)
            if (quoteAfterColon < 0) return;
            int topicStart = quoteAfterColon + 1;
            int topicEnd = json.IndexOf('"', topicStart);
            if (topicEnd < 0) return;
            string topic = json.Substring(topicStart, topicEnd - topicStart);

            // Also fix "msg" extraction — find "msg" then skip to next {
            // (handled below in callback section)

            if (_topicCallbacks.TryGetValue(topic, out Action<string> callback))
            {
                // Find "msg" key, then extract the msg object with brace counting
                int msgIdx = json.IndexOf("\"msg\"");
                if (msgIdx < 0) return;

                int msgObjStart = json.IndexOf('{', msgIdx + 5);
                if (msgObjStart < 0) return;

                // Count braces to find matching closing brace
                int depth = 0;
                int msgObjEnd = -1;
                for (int i = msgObjStart; i < json.Length; i++)
                {
                    if (json[i] == '{') depth++;
                    else if (json[i] == '}') depth--;
                    if (depth == 0) { msgObjEnd = i; break; }
                }
                if (msgObjEnd < 0) return;

                string msgPayload = json.Substring(msgObjStart, msgObjEnd - msgObjStart + 1);
                callback(msgPayload);
            }

            OnMessageReceived?.Invoke(topic, json);
        }
        catch (Exception e)
        {
            Debug.LogWarning($"[RosBridge] Parse error: {e.Message}");
        }
    }

    [Serializable]
    private class RosBridgeSubscribe
    {
        public string op;
        public string topic;
        public string type;
        public int throttle_rate;
    }
}
