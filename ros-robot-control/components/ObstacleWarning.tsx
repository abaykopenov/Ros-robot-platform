'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { Shield, ShieldAlert, ShieldOff, AlertTriangle } from 'lucide-react';

interface SectorData {
  distance: number;
  level: 'safe' | 'warning' | 'danger';
}

interface ObstacleStatus {
  enabled: boolean;
  sectors: {
    front: SectorData;
    front_left: SectorData;
    front_right: SectorData;
    left: SectorData;
    right: SectorData;
    back: SectorData;
  };
  depth_front: number;
  depth_level: 'safe' | 'warning' | 'danger';
}

export function ObstacleWarning() {
  const { status, client } = useRosStore();
  const [obstacleStatus, setObstacleStatus] = useState<ObstacleStatus | null>(null);

  useEffect(() => {
    if (!client || status !== 'connected') return;

    const cb = (msg: unknown) => {
      try {
        const data = JSON.parse((msg as { data: string }).data);
        setObstacleStatus(data);
      } catch {}
    };

    client.subscribe('/obstacle_status', 'std_msgs/String', cb);

    return () => {
      client.unsubscribe('/obstacle_status', cb);
    };
  }, [client, status]);

  if (status !== 'connected' || !obstacleStatus) {
    return (
      <div className="border rounded-lg bg-card p-4">
        <div className="flex items-center gap-2 mb-3">
          <Shield className="w-5 h-5 text-muted-foreground" />
          <h2 className="font-semibold">Защита от столкновений</h2>
        </div>
        <div className="text-center py-4 text-muted-foreground text-sm">
          Ожидание данных...
        </div>
      </div>
    );
  }

  const levelColor = (level: string) => {
    if (level === 'danger') return 'text-red-500';
    if (level === 'warning') return 'text-yellow-500';
    return 'text-green-500';
  };

  const levelBg = (level: string) => {
    if (level === 'danger') return 'bg-red-500';
    if (level === 'warning') return 'bg-yellow-500';
    return 'bg-green-500';
  };

  const levelBgLight = (level: string) => {
    if (level === 'danger') return 'bg-red-500/20 border-red-500/40';
    if (level === 'warning') return 'bg-yellow-500/20 border-yellow-500/40';
    return 'bg-green-500/10 border-green-500/30';
  };

  const hasDanger = Object.values(obstacleStatus.sectors).some(s => s.level === 'danger');
  const hasWarning = Object.values(obstacleStatus.sectors).some(s => s.level === 'warning');

  const overallLevel = hasDanger ? 'danger' : hasWarning ? 'warning' : 'safe';
  const overallIcon = hasDanger ? ShieldAlert : hasWarning ? AlertTriangle : Shield;
  const OverallIcon = overallIcon;

  return (
    <div className={cn(
      "border rounded-lg bg-card p-4 transition-colors",
      hasDanger && "border-red-500/50",
      hasWarning && !hasDanger && "border-yellow-500/30"
    )}>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <OverallIcon className={cn("w-5 h-5", levelColor(overallLevel))} />
          <h2 className="font-semibold">Защита от столкновений</h2>
        </div>
        <span className={cn(
          "text-xs px-2 py-1 rounded-full border font-medium",
          levelBgLight(overallLevel)
        )}>
          {obstacleStatus.enabled ? (
            overallLevel === 'safe' ? 'Безопасно' :
            overallLevel === 'warning' ? 'Внимание' : '⛔ СТОП'
          ) : 'ВЫКЛ'}
        </span>
      </div>

      {/* Radar-like visualization */}
      <div className="flex justify-center mb-3">
        <div className="relative w-32 h-32">
          {/* Robot center */}
          <div className="absolute top-1/2 left-1/2 w-4 h-4 -ml-2 -mt-2 bg-blue-500 rounded-sm transform rotate-45 z-10" />

          {/* Front sector */}
          <div className={cn(
            "absolute top-0 left-1/2 -ml-6 w-12 h-8 rounded-t-full border-2 transition-colors",
            levelBgLight(obstacleStatus.sectors.front.level)
          )}>
            <div className="text-center text-[9px] mt-1 font-mono">
              {obstacleStatus.sectors.front.distance < 10 ? obstacleStatus.sectors.front.distance.toFixed(1) + 'м' : '—'}
            </div>
          </div>

          {/* Back sector */}
          <div className={cn(
            "absolute bottom-0 left-1/2 -ml-6 w-12 h-8 rounded-b-full border-2 transition-colors",
            levelBgLight(obstacleStatus.sectors.back.level)
          )}>
            <div className="text-center text-[9px] mt-3 font-mono">
              {obstacleStatus.sectors.back.distance < 10 ? obstacleStatus.sectors.back.distance.toFixed(1) + 'м' : '—'}
            </div>
          </div>

          {/* Left sector */}
          <div className={cn(
            "absolute left-0 top-1/2 -mt-6 w-8 h-12 rounded-l-full border-2 transition-colors",
            levelBgLight(obstacleStatus.sectors.left.level)
          )}>
            <div className="text-center text-[9px] mt-4 font-mono">
              {obstacleStatus.sectors.left.distance < 10 ? obstacleStatus.sectors.left.distance.toFixed(1) : '—'}
            </div>
          </div>

          {/* Right sector */}
          <div className={cn(
            "absolute right-0 top-1/2 -mt-6 w-8 h-12 rounded-r-full border-2 transition-colors",
            levelBgLight(obstacleStatus.sectors.right.level)
          )}>
            <div className="text-center text-[9px] mt-4 font-mono">
              {obstacleStatus.sectors.right.distance < 10 ? obstacleStatus.sectors.right.distance.toFixed(1) : '—'}
            </div>
          </div>

          {/* Front-left */}
          <div className={cn(
            "absolute top-2 left-2 w-8 h-8 rounded-tl-full border-2 transition-colors",
            levelBgLight(obstacleStatus.sectors.front_left.level)
          )} />

          {/* Front-right */}
          <div className={cn(
            "absolute top-2 right-2 w-8 h-8 rounded-tr-full border-2 transition-colors",
            levelBgLight(obstacleStatus.sectors.front_right.level)
          )} />
        </div>
      </div>

      {/* Depth camera status */}
      <div className={cn(
        "text-xs p-2 rounded border flex items-center justify-between",
        levelBgLight(obstacleStatus.depth_level)
      )}>
        <span>📷 Камера глубины</span>
        <span className="font-mono">
          {obstacleStatus.depth_front < 10 ? obstacleStatus.depth_front.toFixed(2) + ' м' : 'Свободно'}
        </span>
      </div>

      {/* Warning overlay for danger */}
      {hasDanger && (
        <div className="mt-3 p-2 bg-red-500/10 border border-red-500/30 rounded text-xs text-red-400 text-center animate-pulse">
          ⛔ Обнаружено препятствие! Движение ограничено.
        </div>
      )}
    </div>
  );
}
