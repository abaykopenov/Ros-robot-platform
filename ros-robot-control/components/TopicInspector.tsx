'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import {
  Search, Database, Pause, Play, ChevronRight, ChevronDown,
  Copy, Radio, Zap
} from 'lucide-react';

interface TopicInfo {
  name: string;
  type: string;
}

function getMessageType(topic: string): string {
  if (topic.includes('odom')) return 'nav_msgs/Odometry';
  if (topic.includes('imu')) return 'sensor_msgs/Imu';
  if (topic.includes('scan')) return 'sensor_msgs/LaserScan';
  if (topic.includes('cmd_vel')) return 'geometry_msgs/Twist';
  if (topic.includes('PowerVoltage')) return 'std_msgs/Float32';
  if (topic.includes('obstacle_status')) return 'std_msgs/String';
  if (topic.includes('image_raw')) return 'sensor_msgs/Image';
  if (topic.includes('camera_info')) return 'sensor_msgs/CameraInfo';
  if (topic.includes('points')) return 'sensor_msgs/PointCloud2';
  if (topic.includes('diagnostics')) return 'diagnostic_msgs/DiagnosticArray';
  if (topic.includes('Path') || topic.includes('plan')) return 'nav_msgs/Path';
  if (topic.includes('map')) return 'nav_msgs/OccupancyGrid';
  if (topic.includes('goal')) return 'geometry_msgs/PoseStamped';
  if (topic.includes('tf')) return 'tf2_msgs/TFMessage';
  return 'std_msgs/String';
}

function JsonView({ data, depth = 0 }: { data: unknown; depth?: number }) {
  const [collapsed, setCollapsed] = useState(depth > 2);

  if (data === null || data === undefined) {
    return <span className="text-gray-500">null</span>;
  }

  if (typeof data === 'number') {
    return <span className="text-blue-400">{typeof data === 'number' && !Number.isInteger(data) ? data.toFixed(4) : data}</span>;
  }

  if (typeof data === 'string') {
    const truncated = data.length > 100 ? data.slice(0, 100) + '...' : data;
    return <span className="text-green-400">&quot;{truncated}&quot;</span>;
  }

  if (typeof data === 'boolean') {
    return <span className="text-yellow-400">{data ? 'true' : 'false'}</span>;
  }

  if (Array.isArray(data)) {
    if (data.length === 0) return <span className="text-gray-500">[]</span>;
    if (data.length > 20) {
      return (
        <span>
          <button onClick={() => setCollapsed(!collapsed)} className="text-gray-400 hover:text-white">
            {collapsed ? '▶' : '▼'} Array[{data.length}]
          </button>
          {!collapsed && (
            <div className="ml-4 border-l border-gray-700 pl-2">
              {data.slice(0, 10).map((item, i) => (
                <div key={i}>
                  <span className="text-gray-500">[{i}]: </span>
                  <JsonView data={item} depth={depth + 1} />
                </div>
              ))}
              {data.length > 10 && <div className="text-gray-500">... +{data.length - 10} элементов</div>}
            </div>
          )}
        </span>
      );
    }
    return (
      <span>
        <button onClick={() => setCollapsed(!collapsed)} className="text-gray-400 hover:text-white">
          {collapsed ? '▶' : '▼'} [{data.length}]
        </button>
        {!collapsed && (
          <div className="ml-4 border-l border-gray-700 pl-2">
            {data.map((item, i) => (
              <div key={i}>
                <span className="text-gray-500">[{i}]: </span>
                <JsonView data={item} depth={depth + 1} />
              </div>
            ))}
          </div>
        )}
      </span>
    );
  }

  if (typeof data === 'object') {
    const entries = Object.entries(data as Record<string, unknown>);
    if (entries.length === 0) return <span className="text-gray-500">{'{}'}</span>;

    return (
      <span>
        {depth > 0 && (
          <button onClick={() => setCollapsed(!collapsed)} className="text-gray-400 hover:text-white">
            {collapsed ? '▶' : '▼'} {'{'}...{'}'}
          </button>
        )}
        {(!collapsed || depth === 0) && (
          <div className={cn(depth > 0 && "ml-4 border-l border-gray-700 pl-2")}>
            {entries.map(([key, val]) => (
              <div key={key}>
                <span className="text-purple-400">{key}</span>
                <span className="text-gray-500">: </span>
                <JsonView data={val} depth={depth + 1} />
              </div>
            ))}
          </div>
        )}
      </span>
    );
  }

  return <span className="text-gray-400">{String(data)}</span>;
}

export function TopicInspector() {
  const { status, client } = useRosStore();
  const [topics, setTopics] = useState<TopicInfo[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [messageData, setMessageData] = useState<unknown>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [messageCount, setMessageCount] = useState(0);
  const [hz, setHz] = useState(0);
  const countRef = useRef(0);
  const lastCountRef = useRef(0);

  // Get topics list
  useEffect(() => {
    if (!client || status !== 'connected') return;

    const getTopics = () => {
      client.getTopics((topicList: { name: string; messageType: string }[]) => {
        const mapped = topicList.map(t => ({
          name: t.name,
          type: t.messageType || 'unknown',
        }));
        setTopics(mapped.sort((a, b) => a.name.localeCompare(b.name)));
      });
    };

    getTopics();
    const interval = setInterval(getTopics, 5000);
    return () => clearInterval(interval);
  }, [client, status]);

  // Subscribe to selected topic
  useEffect(() => {
    if (!client || status !== 'connected' || !selectedTopic) return;

    countRef.current = 0;
    lastCountRef.current = 0;
    setMessageCount(0);

    const msgType = getMessageType(selectedTopic);
    const cb = (msg: unknown) => {
      countRef.current++;
      if (!isPaused) {
        setMessageData(msg);
        setMessageCount(countRef.current);
      }
    };

    client.subscribe(selectedTopic, msgType, cb);

    // Hz counter
    const hzInterval = setInterval(() => {
      setHz(countRef.current - lastCountRef.current);
      lastCountRef.current = countRef.current;
    }, 1000);

    return () => {
      client.unsubscribe(selectedTopic);
      clearInterval(hzInterval);
    };
  }, [client, status, selectedTopic, isPaused]);

  const filteredTopics = topics.filter(t =>
    t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.type.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const copyToClipboard = () => {
    if (messageData) {
      navigator.clipboard.writeText(JSON.stringify(messageData, null, 2));
    }
  };

  return (
    <div className="border rounded-lg bg-card overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-border">
        <div className="flex items-center gap-2">
          <Database className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Инспектор топиков</h2>
          <span className="text-xs text-muted-foreground">
            {topics.length} топиков
          </span>
        </div>
        {selectedTopic && (
          <div className="flex items-center gap-2">
            <span className="text-xs bg-primary/20 text-primary px-2 py-0.5 rounded-full flex items-center gap-1">
              <Radio className="w-3 h-3" />
              {hz} Hz
            </span>
            <span className="text-xs text-muted-foreground">
              #{messageCount}
            </span>
            <button
              onClick={() => setIsPaused(!isPaused)}
              className={cn(
                "p-1 rounded",
                isPaused ? "bg-yellow-500/20 text-yellow-500" : "hover:bg-accent"
              )}
            >
              {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>
            <button onClick={copyToClipboard} className="p-1 hover:bg-accent rounded" title="Копировать">
              <Copy className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="flex" style={{ height: 350 }}>
        {/* Topic list */}
        <div className="w-56 border-r border-border flex flex-col">
          {/* Search */}
          <div className="p-2">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск..."
                className="w-full pl-7 pr-2 py-1.5 bg-background border rounded text-xs"
              />
            </div>
          </div>

          {/* Topics */}
          <div className="flex-1 overflow-y-auto">
            {status !== 'connected' ? (
              <div className="p-3 text-xs text-muted-foreground text-center">
                Подключитесь к ROS
              </div>
            ) : filteredTopics.length === 0 ? (
              <div className="p-3 text-xs text-muted-foreground text-center">
                Топики не найдены
              </div>
            ) : (
              filteredTopics.map(t => (
                <button
                  key={t.name}
                  onClick={() => { setSelectedTopic(t.name); setMessageData(null); }}
                  className={cn(
                    "w-full text-left px-3 py-1.5 text-xs hover:bg-accent/50 transition-colors border-b border-border/50",
                    selectedTopic === t.name && "bg-accent"
                  )}
                >
                  <div className="font-mono truncate">{t.name}</div>
                  <div className="text-[10px] text-muted-foreground truncate">{t.type}</div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Message viewer */}
        <div className="flex-1 overflow-auto p-3 bg-gray-950 font-mono text-xs">
          {!selectedTopic ? (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              <div className="text-center">
                <Database className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p>Выберите топик слева</p>
              </div>
            </div>
          ) : !messageData ? (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              <Zap className="w-5 h-5 mr-2 animate-pulse" />
              Ожидание данных с {selectedTopic}...
            </div>
          ) : (
            <div>
              <div className="mb-2 pb-2 border-b border-gray-800">
                <span className="text-purple-400">{selectedTopic}</span>
                {isPaused && <span className="ml-2 text-yellow-500">[ПАУЗА]</span>}
              </div>
              <JsonView data={messageData} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
