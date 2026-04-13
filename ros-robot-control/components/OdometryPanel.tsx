'use client';

import { useEffect, useState } from 'react';
import { useRosStore } from '@/store/ros-store';
import { Navigation, Move, Compass, Gauge } from 'lucide-react';

interface OdometryData {
  position: {
    x: number;
    y: number;
    z: number;
  };
  orientation: {
    x: number;
    y: number;
    z: number;
    w: number;
  };
  linear_velocity: {
    x: number;
    y: number;
    z: number;
  };
  angular_velocity: {
    x: number;
    y: number;
    z: number;
  };
}

export function OdometryPanel() {
  const { status, client } = useRosStore();
  const [odometry, setOdometry] = useState<OdometryData | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);

  useEffect(() => {
    if (!client || status !== 'connected') {
      setIsSubscribed(false);
      return;
    }

    // Subscribe to odometry topic
    const subscription = client.subscribe(
      '/odom',
      'nav_msgs/Odometry',
      (message: unknown) => {
        const odom = message as {
          pose: {
            pose: {
              position: { x: number; y: number; z: number };
              orientation: { x: number; y: number; z: number; w: number };
            };
          };
          twist: {
            twist: {
              linear: { x: number; y: number; z: number };
              angular: { x: number; y: number; z: number };
            };
          };
        };

        setOdometry({
          position: odom.pose.pose.position,
          orientation: odom.pose.pose.orientation,
          linear_velocity: odom.twist.twist.linear,
          angular_velocity: odom.twist.twist.angular,
        });
      }
    );

    setIsSubscribed(true);

    return () => {
      client.unsubscribe('/odom');
      setIsSubscribed(false);
    };
  }, [client, status]);

  // Convert quaternion to Euler angles (simplified)
  const getYawFromQuaternion = (q: { x: number; y: number; z: number; w: number }) => {
    // yaw (z-axis rotation)
    const siny = 2 * (q.w * q.z + q.x * q.y);
    const cosy = 1 - 2 * (q.y * q.y + q.z * q.z);
    return Math.atan2(siny, cosy);
  };

  const formatNumber = (num: number, decimals = 3) => {
    return num.toFixed(decimals);
  };

  const yaw = odometry ? getYawFromQuaternion(odometry.orientation) : 0;
  const yawDegrees = (yaw * 180 / Math.PI).toFixed(1);

  return (
    <div className="border rounded-lg bg-card p-4">
      <div className="flex items-center gap-2 mb-4">
        <Navigation className="w-5 h-5 text-primary" />
        <h2 className="font-semibold">Odometry</h2>
        {isSubscribed && (
          <span className="ml-auto text-xs text-green-500 flex items-center gap-1">
            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            Live
          </span>
        )}
      </div>

      {status !== 'connected' ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          Подключитесь к ROS для данных одометрии
        </div>
      ) : !odometry ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          Ожидание данных с /odom...
        </div>
      ) : (
        <div className="space-y-4">
          {/* Позиция */}
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2 text-muted-foreground">
              <Move className="w-4 h-4" />
              <span className="text-xs font-medium uppercase">Позиция (m)</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-lg font-mono font-semibold">{formatNumber(odometry.position.x)}</div>
                <div className="text-xs text-muted-foreground">X</div>
              </div>
              <div>
                <div className="text-lg font-mono font-semibold">{formatNumber(odometry.position.y)}</div>
                <div className="text-xs text-muted-foreground">Y</div>
              </div>
              <div>
                <div className="text-lg font-mono font-semibold">{formatNumber(odometry.position.z)}</div>
                <div className="text-xs text-muted-foreground">Z</div>
              </div>
            </div>
          </div>

          {/* Orientation */}
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2 text-muted-foreground">
              <Compass className="w-4 h-4" />
              <span className="text-xs font-medium uppercase">Orientation</span>
            </div>
            <div className="flex items-center justify-between">
              <div className="text-center flex-1">
                <div className="text-lg font-mono font-semibold">{yawDegrees}°</div>
                <div className="text-xs text-muted-foreground">Yaw</div>
              </div>
              <div className="text-center flex-1">
                <div className="text-lg font-mono font-semibold">{formatNumber(yaw, 2)}</div>
                <div className="text-xs text-muted-foreground">rad</div>
              </div>
            </div>
          </div>

          {/* Скорость */}
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2 text-muted-foreground">
              <Gauge className="w-4 h-4" />
              <span className="text-xs font-medium uppercase">Скорость</span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-sm text-muted-foreground mb-1">Linear</div>
                <div className="text-lg font-mono font-semibold">
                  {formatNumber(odometry.linear_velocity.x)} <span className="text-xs text-muted-foreground">m/s</span>
                </div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground mb-1">Angular</div>
                <div className="text-lg font-mono font-semibold">
                  {formatNumber(odometry.angular_velocity.z)} <span className="text-xs text-muted-foreground">rad/s</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
