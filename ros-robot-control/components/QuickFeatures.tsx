'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import {
  Gauge, Turtle, Rabbit, Zap, Volume2, VolumeX,
  Camera, Download, Timer, Route, TrendingUp, Shield
} from 'lucide-react';

// ========== SPEED PROFILES ==========
interface SpeedProfile {
  id: string;
  name: string;
  icon: React.ReactNode;
  linear: number;
  angular: number;
  color: string;
}

const PROFILES: SpeedProfile[] = [
  { id: 'slow', name: 'Медленный', icon: <Turtle className="w-4 h-4" />, linear: 0.1, angular: 0.3, color: 'text-blue-400' },
  { id: 'normal', name: 'Нормальный', icon: <Gauge className="w-4 h-4" />, linear: 0.3, angular: 0.8, color: 'text-green-400' },
  { id: 'fast', name: 'Быстрый', icon: <Rabbit className="w-4 h-4" />, linear: 0.5, angular: 1.2, color: 'text-yellow-400' },
  { id: 'turbo', name: 'Турбо', icon: <Zap className="w-4 h-4" />, linear: 0.8, angular: 1.5, color: 'text-red-400' },
];

export function SpeedProfiles({ onSpeedChange }: { onSpeedChange?: (linear: number, angular: number) => void }) {
  const [activeProfile, setActiveProfile] = useState('normal');

  const selectProfile = (profile: SpeedProfile) => {
    setActiveProfile(profile.id);
    onSpeedChange?.(profile.linear, profile.angular);
  };

  return (
    <div className="border rounded-lg bg-card p-3">
      <div className="flex items-center gap-2 mb-2">
        <Gauge className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold">Профиль скорости</h3>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {PROFILES.map(p => (
          <button
            key={p.id}
            onClick={() => selectProfile(p)}
            className={cn(
              "flex flex-col items-center gap-1 py-2 px-1 rounded-md text-xs transition-all",
              activeProfile === p.id
                ? "bg-primary/20 ring-1 ring-primary " + p.color
                : "hover:bg-accent text-muted-foreground"
            )}
          >
            {p.icon}
            <span className="text-[10px]">{p.name}</span>
            <span className="text-[9px] font-mono opacity-70">{p.linear}м/с</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ========== SOUND ALERTS (simple toggle, no subscription) ==========
export function SoundAlerts() {
  const [soundEnabled, setSoundEnabled] = useState(false);

  return (
    <button
      onClick={() => setSoundEnabled(!soundEnabled)}
      className={cn(
        "p-2 rounded-md transition-colors",
        soundEnabled ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-accent"
      )}
      title={soundEnabled ? 'Звук вкл' : 'Звук выкл'}
    >
      {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
    </button>
  );
}

// ========== CAMERA SCREENSHOT ==========
export function CameraScreenshot() {
  const [saving, setSaving] = useState(false);

  const takeScreenshot = async () => {
    setSaving(true);
    try {
      // Find active video stream img tag
      const imgs = document.querySelectorAll('img[src*="/stream"]');
      if (imgs.length === 0) {
        alert('Нет активного видеопотока');
        setSaving(false);
        return;
      }

      const img = imgs[0] as HTMLImageElement;
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        const link = document.createElement('a');
        const timestamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
        link.download = `robot_${timestamp}.jpg`;
        link.href = canvas.toDataURL('image/jpeg', 0.9);
        link.click();
      }
    } catch (e) {
      console.error('Screenshot error:', e);
    }
    setSaving(false);
  };

  return (
    <button
      onClick={takeScreenshot}
      disabled={saving}
      className={cn(
        "p-2 rounded-md transition-colors hover:bg-accent",
        saving ? "text-primary animate-pulse" : "text-muted-foreground"
      )}
      title="Снимок камеры"
    >
      <Camera className="w-4 h-4" />
    </button>
  );
}

// ========== STATISTICS PANEL ==========
export function StatisticsPanel() {
  const { status, client } = useRosStore();
  const [stats, setStats] = useState({
    uptime: 0,
    distance: 0,
    maxSpeed: 0,
    stops: 0,
    voltage: 0,
  });
  const prevPosRef = useRef<{ x: number; y: number } | null>(null);
  const startTimeRef = useRef(Date.now());
  const stopsRef = useRef(0);
  const distRef = useRef(0);
  const maxSpeedRef = useRef(0);

  useEffect(() => {
    if (!client || status !== 'connected') return;

    const odomCb = (msg: unknown) => {
      const odom = msg as {
        pose: { pose: { position: { x: number; y: number } } };
        twist: { twist: { linear: { x: number } } };
      };

      const pos = odom.pose.pose.position;
      const speed = Math.abs(odom.twist.twist.linear.x);

      // Track distance
      if (prevPosRef.current) {
        const dx = pos.x - prevPosRef.current.x;
        const dy = pos.y - prevPosRef.current.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < 1.0) distRef.current += d; // filter jumps
      }
      prevPosRef.current = { x: pos.x, y: pos.y };

      // Track max speed
      if (speed > maxSpeedRef.current) maxSpeedRef.current = speed;
    };

    const statusCb = (msg: unknown) => {
      try {
        const data = JSON.parse((msg as { data: string }).data);
        const sectors = data.sectors || {};
        const hasDanger = Object.values(sectors).some((s: any) => s.level === 'danger');
        if (hasDanger) stopsRef.current++;
      } catch (e) {}
    };

    const voltageCb = (msg: unknown) => {
      const v = (msg as { data: number }).data;
      setStats(prev => ({ ...prev, voltage: v }));
    };

    client.subscribe('/odom', 'nav_msgs/Odometry', odomCb);
    client.subscribe('/PowerVoltage', 'std_msgs/Float32', voltageCb);

    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000);
      setStats(prev => ({
        ...prev,
        uptime: elapsed,
        distance: distRef.current,
        maxSpeed: maxSpeedRef.current,
      }));
    }, 1000);

    return () => {
      clearInterval(interval);
      client.unsubscribe('/odom');
      client.unsubscribe('/PowerVoltage');
    };
  }, [client, status]);

  const formatTime = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return h > 0 ? `${h}ч ${m}м` : `${m}м ${sec}с`;
  };

  return (
    <div className="border rounded-lg bg-card p-3">
      <div className="flex items-center gap-2 mb-3">
        <TrendingUp className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold">Статистика</h3>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-muted/30 rounded-md p-2 text-center">
          <Timer className="w-4 h-4 mx-auto mb-1 text-blue-400" />
          <div className="text-xs font-mono font-bold">{formatTime(stats.uptime)}</div>
          <div className="text-[10px] text-muted-foreground">Время работы</div>
        </div>
        <div className="bg-muted/30 rounded-md p-2 text-center">
          <Route className="w-4 h-4 mx-auto mb-1 text-green-400" />
          <div className="text-xs font-mono font-bold">{stats.distance.toFixed(1)}м</div>
          <div className="text-[10px] text-muted-foreground">Пробег</div>
        </div>
        <div className="bg-muted/30 rounded-md p-2 text-center">
          <Zap className="w-4 h-4 mx-auto mb-1 text-yellow-400" />
          <div className="text-xs font-mono font-bold">{stats.maxSpeed.toFixed(2)}м/с</div>
          <div className="text-[10px] text-muted-foreground">Макс скорость</div>
        </div>
        <div className="bg-muted/30 rounded-md p-2 text-center">
          <Shield className="w-4 h-4 mx-auto mb-1 text-red-400" />
          <div className="text-xs font-mono font-bold">{stats.stops}</div>
          <div className="text-[10px] text-muted-foreground">Остановок</div>
        </div>
      </div>
    </div>
  );
}
