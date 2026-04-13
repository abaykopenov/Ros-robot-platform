'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend
} from 'recharts';
import {
  Activity, Plus, X, Pause, Play, Trash2, Settings,
  ChevronDown, ChevronUp
} from 'lucide-react';

interface PlotSeries {
  id: string;
  topic: string;
  field: string;
  color: string;
  label: string;
}

interface DataPoint {
  time: number;
  [key: string]: number;
}

const COLORS = ['#3b82f6', '#ef4444', '#22c55e', '#f59e0b', '#8b5cf6', '#ec4899'];

const PRESET_TOPICS = [
  { topic: '/odom', field: 'pose.pose.position.x', label: 'Одометрия X' },
  { topic: '/odom', field: 'pose.pose.position.y', label: 'Одометрия Y' },
  { topic: '/odom', field: 'twist.twist.linear.x', label: 'Скорость линейная' },
  { topic: '/odom', field: 'twist.twist.angular.z', label: 'Скорость угловая' },
  { topic: '/PowerVoltage', field: 'data', label: 'Напряжение' },
  { topic: '/imu', field: 'linear_acceleration.x', label: 'IMU Ускорение X' },
  { topic: '/imu', field: 'linear_acceleration.y', label: 'IMU Ускорение Y' },
  { topic: '/imu', field: 'linear_acceleration.z', label: 'IMU Ускорение Z' },
  { topic: '/imu', field: 'angular_velocity.z', label: 'IMU Гироскоп Z' },
];

function getNestedValue(obj: unknown, path: string): number | null {
  const parts = path.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return null;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'number' ? current : null;
}

// Map ROS topic to message type
function getMessageType(topic: string): string {
  if (topic.includes('odom')) return 'nav_msgs/Odometry';
  if (topic.includes('imu')) return 'sensor_msgs/Imu';
  if (topic.includes('PowerVoltage')) return 'std_msgs/Float32';
  if (topic.includes('cmd_vel')) return 'geometry_msgs/Twist';
  if (topic.includes('scan')) return 'sensor_msgs/LaserScan';
  return 'std_msgs/String';
}

export function RealtimePlot() {
  const { status, client } = useRosStore();
  const [series, setSeries] = useState<PlotSeries[]>([
    { id: '1', topic: '/PowerVoltage', field: 'data', color: COLORS[0], label: 'Напряжение' },
  ]);
  const [data, setData] = useState<DataPoint[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [windowSeconds, setWindowSeconds] = useState(30);
  const dataRef = useRef<DataPoint[]>([]);
  const startTimeRef = useRef<number>(Date.now());
  const pendingRef = useRef<Record<string, number>>({});

  // Collect data from subscriptions
  useEffect(() => {
    if (!client || status !== 'connected' || isPaused) return;

    const callbacks: Array<{ topic: string; cb: (msg: unknown) => void }> = [];
    const subscribedTopics = new Set<string>();

    for (const s of series) {
      if (subscribedTopics.has(s.topic)) continue;
      subscribedTopics.add(s.topic);

      const msgType = getMessageType(s.topic);
      const cb = (msg: unknown) => {
        // Extract values for ALL series on this topic
        for (const ss of series) {
          if (ss.topic === s.topic) {
            const val = getNestedValue(msg, ss.field);
            if (val !== null) {
              pendingRef.current[ss.id] = val;
            }
          }
        }
      };
      client.subscribe(s.topic, msgType, cb);
      callbacks.push({ topic: s.topic, cb });
    }

    // Flush pending data at 10Hz
    const interval = setInterval(() => {
      if (Object.keys(pendingRef.current).length === 0) return;

      const elapsed = (Date.now() - startTimeRef.current) / 1000;
      const point: DataPoint = { time: parseFloat(elapsed.toFixed(1)) };

      for (const [key, val] of Object.entries(pendingRef.current)) {
        point[key] = parseFloat(val.toFixed(4));
      }

      pendingRef.current = {};
      dataRef.current = [...dataRef.current, point].filter(
        p => elapsed - p.time < windowSeconds
      );
      setData([...dataRef.current]);
    }, 100);

    return () => {
      clearInterval(interval);
      for (const { topic } of callbacks) {
        client.unsubscribe(topic);
      }
    };
  }, [client, status, series, isPaused, windowSeconds]);

  const addSeries = (preset: typeof PRESET_TOPICS[0]) => {
    const id = Date.now().toString();
    setSeries(prev => [...prev, {
      id,
      topic: preset.topic,
      field: preset.field,
      color: COLORS[prev.length % COLORS.length],
      label: preset.label,
    }]);
  };

  const removeSeries = (id: string) => {
    setSeries(prev => prev.filter(s => s.id !== id));
  };

  const clearData = () => {
    dataRef.current = [];
    setData([]);
    startTimeRef.current = Date.now();
  };

  return (
    <div className="border rounded-lg bg-card overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-border">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Графики</h2>
          <span className="text-xs text-muted-foreground">
            {series.length} {series.length === 1 ? 'линия' : 'линий'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setIsPaused(!isPaused)}
            className={cn(
              "p-1.5 rounded-md transition-colors",
              isPaused ? "bg-yellow-500/20 text-yellow-500" : "hover:bg-accent"
            )}
            title={isPaused ? 'Возобновить' : 'Пауза'}
          >
            {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button onClick={clearData} className="p-1.5 hover:bg-accent rounded-md" title="Очистить">
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowSettings(!showSettings)}
            className={cn("p-1.5 rounded-md transition-colors", showSettings && "bg-accent")}
          >
            {showSettings ? <ChevronUp className="w-4 h-4" /> : <Settings className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Settings */}
      {showSettings && (
        <div className="p-3 border-b border-border bg-muted/30 space-y-3">
          {/* Active series */}
          <div className="space-y-1">
            <div className="text-xs font-medium text-muted-foreground">Активные линии:</div>
            {series.map(s => (
              <div key={s.id} className="flex items-center justify-between bg-background rounded px-2 py-1">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: s.color }} />
                  <span className="text-xs">{s.label}</span>
                  <span className="text-[10px] text-muted-foreground font-mono">{s.topic}:{s.field}</span>
                </div>
                <button onClick={() => removeSeries(s.id)} className="p-0.5 hover:text-red-500">
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>

          {/* Add preset */}
          <div>
            <div className="text-xs font-medium text-muted-foreground mb-1">Добавить:</div>
            <div className="flex flex-wrap gap-1">
              {PRESET_TOPICS.filter(p => !series.some(s => s.topic === p.topic && s.field === p.field)).map((preset, i) => (
                <button
                  key={i}
                  onClick={() => addSeries(preset)}
                  className="text-[10px] px-2 py-1 bg-background hover:bg-accent border rounded transition-colors"
                >
                  <Plus className="w-3 h-3 inline mr-1" />
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Window size */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Окно:</span>
            {[10, 30, 60].map(s => (
              <button
                key={s}
                onClick={() => setWindowSeconds(s)}
                className={cn(
                  "text-xs px-2 py-0.5 rounded",
                  windowSeconds === s ? "bg-primary text-primary-foreground" : "bg-background hover:bg-accent"
                )}
              >
                {s}с
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Chart */}
      <div className="p-3" style={{ height: 250 }}>
        {status !== 'connected' ? (
          <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
            Подключитесь к ROS для графиков
          </div>
        ) : data.length < 2 ? (
          <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
            <Activity className="w-5 h-5 mr-2 animate-pulse" />
            Ожидание данных...
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
              <XAxis
                dataKey="time"
                stroke="#6b7280"
                fontSize={10}
                tickFormatter={(v) => `${v.toFixed(0)}с`}
              />
              <YAxis stroke="#6b7280" fontSize={10} />
              <Tooltip
                contentStyle={{ background: '#1f2937', border: '1px solid #374151', borderRadius: 8, fontSize: 12 }}
                labelFormatter={(v) => `${v}с`}
              />
              <Legend
                wrapperStyle={{ fontSize: 11 }}
                formatter={(value: string) => {
                  const s = series.find(s => s.id === value);
                  return s?.label || value;
                }}
              />
              {series.map(s => (
                <Line
                  key={s.id}
                  type="monotone"
                  dataKey={s.id}
                  stroke={s.color}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
