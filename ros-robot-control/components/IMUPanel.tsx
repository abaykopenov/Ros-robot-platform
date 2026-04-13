'use client';

import { useEffect, useState } from 'react';
import { useRosStore } from '@/store/ros-store';
import { Activity, RotateCw, ArrowUp, ArrowRight } from 'lucide-react';
import { CartesianGrid, XAxis, YAxis, ResponsiveContainer, LineChart, Line } from 'recharts';

interface IMUData {
  header: {
    stamp: { sec: number; nanosec: number };
    frame_id: string;
  };
  orientation: {
    x: number;
    y: number;
    z: number;
    w: number;
  };
  angular_velocity: {
    x: number;
    y: number;
    z: number;
  };
  linear_acceleration: {
    x: number;
    y: number;
    z: number;
  };
}

interface GraphData {
  time: string;
  accelX: number;
  accelY: number;
  accelZ: number;
  gyroX: number;
  gyroY: number;
  gyroZ: number;
}

export function IMUPanel() {
  const { status, client } = useRosStore();
  const [imuData, setImuData] = useState<IMUData | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [graphData, setGraphData] = useState<GraphData[]>([]);
  const [showGraphs, setShowGraphs] = useState(true);

  useEffect(() => {
    if (!client || status !== 'connected') {
      setIsSubscribed(false);
      return;
    }

    // Subscribe to IMU topic
    const subscription = client.subscribe(
      '/imu',
      'sensor_msgs/Imu',
      (message: unknown) => {
        const imu = message as IMUData;
        setImuData(imu);

        // Add to graph data (keep last 50 points)
        const now = new Date();
        const timeStr = now.toLocaleTimeString('en-US', { 
          hour12: false, 
          hour: '2-digit', 
          minute: '2-digit', 
          second: '2-digit' 
        });

        setGraphData(prev => {
          const newData = [...prev, {
            time: timeStr,
            accelX: imu.linear_acceleration.x,
            accelY: imu.linear_acceleration.y,
            accelZ: imu.linear_acceleration.z,
            gyroX: imu.angular_velocity.x,
            gyroY: imu.angular_velocity.y,
            gyroZ: imu.angular_velocity.z,
          }];
          return newData.slice(-50); // Keep last 50 points
        });
      }
    );

    setIsSubscribed(true);

    return () => {
      client.unsubscribe('/imu');
      setIsSubscribed(false);
    };
  }, [client, status]);

  // Convert quaternion to Euler angles
  const quaternionToEuler = (q: { x: number; y: number; z: number; w: number }) => {
    // Roll (x-axis rotation)
    const sinr_cosp = 2 * (q.w * q.x + q.y * q.z);
    const cosr_cosp = 1 - 2 * (q.x * q.x + q.y * q.y);
    const roll = Math.atan2(sinr_cosp, cosr_cosp);

    // Pitch (y-axis rotation)
    const sinp = 2 * (q.w * q.y - q.z * q.x);
    const pitch = Math.abs(sinp) >= 1 
      ? Math.sign(sinp) * (Math.PI / 2) 
      : Math.asin(sinp);

    // Yaw (z-axis rotation)
    const siny_cosp = 2 * (q.w * q.z + q.x * q.y);
    const cosy_cosp = 1 - 2 * (q.y * q.y + q.z * q.z);
    const yaw = Math.atan2(siny_cosp, cosy_cosp);

    return {
      roll: (roll * 180) / Math.PI,
      pitch: (pitch * 180) / Math.PI,
      yaw: (yaw * 180) / Math.PI,
    };
  };

  const formatNumber = (num: number, decimals = 3) => {
    return num.toFixed(decimals);
  };

  const orientation = imuData ? quaternionToEuler(imuData.orientation) : null;

  return (
    <div className="border rounded-lg bg-card p-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Данные IMU</h2>
          {isSubscribed && (
            <span className="ml-auto text-xs text-green-500 flex items-center gap-1">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              Live
            </span>
          )}
        </div>
        <button
          onClick={() => setShowGraphs(!showGraphs)}
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          {showGraphs ? 'Hide Graphs' : 'Show Graphs'}
        </button>
      </div>

      {status !== 'connected' ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          Подключитесь к ROS для данных IMU
        </div>
      ) : !imuData ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          Ожидание данных с /imu...
        </div>
      ) : (
        <div className="space-y-4">
          {/* Ориентация */}
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2 text-muted-foreground">
              <RotateCw className="w-4 h-4" />
              <span className="text-xs font-medium uppercase">Ориентация (°)</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-lg font-mono font-semibold">
                  {orientation ? formatNumber(orientation.roll) : '--'}
                </div>
                <div className="text-xs text-muted-foreground">Roll</div>
              </div>
              <div>
                <div className="text-lg font-mono font-semibold">
                  {orientation ? formatNumber(orientation.pitch) : '--'}
                </div>
                <div className="text-xs text-muted-foreground">Pitch</div>
              </div>
              <div>
                <div className="text-lg font-mono font-semibold">
                  {orientation ? formatNumber(orientation.yaw) : '--'}
                </div>
                <div className="text-xs text-muted-foreground">Yaw</div>
              </div>
            </div>
          </div>

          {/* Линейное ускорение */}
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2 text-muted-foreground">
              <ArrowUp className="w-4 h-4" />
              <span className="text-xs font-medium uppercase">Acceleration (m/s²)</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-lg font-mono font-semibold">
                  {formatNumber(imuData.linear_acceleration.x)}
                </div>
                <div className="text-xs text-muted-foreground">X</div>
              </div>
              <div>
                <div className="text-lg font-mono font-semibold">
                  {formatNumber(imuData.linear_acceleration.y)}
                </div>
                <div className="text-xs text-muted-foreground">Y</div>
              </div>
              <div>
                <div className="text-lg font-mono font-semibold">
                  {formatNumber(imuData.linear_acceleration.z)}
                </div>
                <div className="text-xs text-muted-foreground">Z</div>
              </div>
            </div>
          </div>

          {/* Угловая скорость */}
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2 text-muted-foreground">
              <ArrowRight className="w-4 h-4 rotate-90" />
              <span className="text-xs font-medium uppercase">Угловая скорость (rad/s)</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-lg font-mono font-semibold">
                  {formatNumber(imuData.angular_velocity.x)}
                </div>
                <div className="text-xs text-muted-foreground">X</div>
              </div>
              <div>
                <div className="text-lg font-mono font-semibold">
                  {formatNumber(imuData.angular_velocity.y)}
                </div>
                <div className="text-xs text-muted-foreground">Y</div>
              </div>
              <div>
                <div className="text-lg font-mono font-semibold">
                  {formatNumber(imuData.angular_velocity.z)}
                </div>
                <div className="text-xs text-muted-foreground">Z</div>
              </div>
            </div>
          </div>

          {/* Graphs */}
          {showGraphs && graphData.length > 0 && (
            <div className="space-y-4">
              {/* Acceleration Graph */}
              <div className="bg-muted/50 rounded-lg p-3">
                <div className="text-xs text-muted-foreground mb-2">Acceleration History</div>
                <div className="h-32">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={graphData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="time" hide />
                      <YAxis domain={['auto', 'auto']} />
                      <Line type="monotone" dataKey="accelX" stroke="#ef4444" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="accelY" stroke="#22c55e" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="accelZ" stroke="#3b82f6" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex justify-center gap-4 mt-2 text-xs">
                  <span className="text-red-500">● X</span>
                  <span className="text-green-500">● Y</span>
                  <span className="text-blue-500">● Z</span>
                </div>
              </div>

              {/* Gyro Graph */}
              <div className="bg-muted/50 rounded-lg p-3">
                <div className="text-xs text-muted-foreground mb-2">Gyroscope History</div>
                <div className="h-32">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={graphData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="time" hide />
                      <YAxis domain={['auto', 'auto']} />
                      <Line type="monotone" dataKey="gyroX" stroke="#ef4444" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="gyroY" stroke="#22c55e" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="gyroZ" stroke="#3b82f6" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex justify-center gap-4 mt-2 text-xs">
                  <span className="text-red-500">● Roll</span>
                  <span className="text-green-500">● Pitch</span>
                  <span className="text-blue-500">● Yaw</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
