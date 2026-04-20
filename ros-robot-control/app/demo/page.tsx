'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { RosConnection } from '@/components/RosConnection';
import { DemoLidar } from '@/components/DemoLidar';
import { useRosStore } from '@/store/ros-store';
import { Radar, Wifi, WifiOff, Gamepad2, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, CircleStop, Maximize2 } from 'lucide-react';

// ═══════════════════════════════════════════════════
// Keyboard Teleop (inline, minimal)
// ═══════════════════════════════════════════════════

function useTeleop() {
  const { client, status } = useRosStore();
  const [activeKeys, setActiveKeys] = useState<Set<string>>(new Set());
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const keysRef = useRef<Set<string>>(new Set());

  const LINEAR_SPEED = 0.3;
  const ANGULAR_SPEED = 0.8;

  const publish = useCallback((linear: number, angular: number) => {
    if (!client || status !== 'connected') return;
    client.publish('/cmd_vel', 'geometry_msgs/Twist', {
      linear: { x: linear, y: 0, z: 0 },
      angular: { x: 0, y: 0, z: angular },
    });
  }, [client, status]);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
        keysRef.current.add(e.key.toLowerCase());
        setActiveKeys(new Set(keysRef.current));
      }
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
      setActiveKeys(new Set(keysRef.current));
      if (keysRef.current.size === 0) publish(0, 0);
    };

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);

    intervalRef.current = setInterval(() => {
      const k = keysRef.current;
      if (k.size === 0) return;
      let lin = 0, ang = 0;
      if (k.has('w') || k.has('arrowup')) lin = LINEAR_SPEED;
      if (k.has('s') || k.has('arrowdown')) lin = -LINEAR_SPEED;
      if (k.has('a') || k.has('arrowleft')) ang = ANGULAR_SPEED;
      if (k.has('d') || k.has('arrowright')) ang = -ANGULAR_SPEED;
      if (k.has(' ')) { lin = 0; ang = 0; }
      publish(lin, ang);
    }, 100);

    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      if (intervalRef.current) clearInterval(intervalRef.current);
      publish(0, 0);
    };
  }, [publish]);

  return activeKeys;
}

// ═══════════════════════════════════════════════════
// Demo Page
// ═══════════════════════════════════════════════════

export default function DemoPage() {
  const { status, connect } = useRosStore();
  const activeKeys = useTeleop();
  const [stats, setStats] = useState({ points: 0, fps: 0, source: 'waiting' });
  const [hostname, setHostname] = useState('localhost');
  const [showCamera, setShowCamera] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    setHostname(window.location.hostname);
  }, []);

  // Auto-connect to rosbridge
  useEffect(() => {
    if (status === 'disconnected') {
      const wsUrl = `ws://${window.location.hostname}:9090`;
      connect(wsUrl);
    }
  }, [status, connect]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFs = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  };

  const isActive = (key: string) => activeKeys.has(key);

  return (
    <div ref={containerRef} className="h-screen w-screen bg-[#303030] text-white overflow-hidden flex flex-col">
      {/* ═══ Header ═══ */}
      <header className="flex items-center justify-between px-4 py-2 bg-[#0d1117]/80 backdrop-blur-sm border-b border-cyan-900/30 z-20 shrink-0">
        <div className="flex items-center gap-3">
          <div className="relative">
            <Radar className="w-6 h-6 text-cyan-400" />
            <div className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-cyan-400 rounded-full animate-ping" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-wide">
              <span className="text-cyan-400">LIDAR</span>
              <span className="text-gray-400 font-light"> • 3D Визуализация</span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Stats */}
          <div className="flex items-center gap-4 text-[11px] font-mono text-gray-400">
            <span>{stats.points.toLocaleString()} <span className="text-cyan-500/60">pts</span></span>
            <span>{stats.fps} <span className="text-cyan-500/60">fps</span></span>
            <span className="text-cyan-300/50">{stats.source}</span>
          </div>

          {/* Connection */}
          <div className="flex items-center gap-1.5">
            {status === 'connected' ? (
              <Wifi className="w-4 h-4 text-emerald-400" />
            ) : (
              <WifiOff className="w-4 h-4 text-red-400" />
            )}
            <span className={`text-[11px] font-medium ${status === 'connected' ? 'text-emerald-400' : 'text-red-400'}`}>
              {status === 'connected' ? 'ROS' : 'OFFLINE'}
            </span>
          </div>

          <button onClick={toggleFs} className="p-1 text-gray-500 hover:text-white transition-colors">
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* ═══ Connection bar (only when disconnected) ═══ */}
      {status !== 'connected' && (
        <div className="px-4 py-2 bg-[#0d1117] border-b border-red-900/30 z-20">
          <RosConnection />
        </div>
      )}

      {/* ═══ Main 3D View ═══ */}
      <div className="flex-1 relative">
        <DemoLidar onStats={setStats} />

        {/* ═══ Camera PiP — bottom left ═══ */}
        {status === 'connected' && showCamera && (
          <div className="absolute bottom-16 left-3 z-10 flex gap-2">
            {/* Front camera */}
            <div className="relative w-52 h-36 rounded-lg overflow-hidden border border-cyan-800/40 shadow-2xl bg-black">
              <img
                src={`http://${hostname}:8080/stream?topic=/camera/rgb/image_raw&type=mjpeg&quality=30&width=320&height=240`}
                alt="front"
                className="w-full h-full object-cover"
              />
              <div className="absolute top-1 left-1 bg-black/60 text-cyan-300 text-[8px] px-1.5 py-0.5 rounded font-mono">
                RGB CAMERA
              </div>
              <button
                onClick={() => setShowCamera(false)}
                className="absolute top-1 right-1 bg-black/60 text-gray-400 hover:text-white text-[10px] w-5 h-5 flex items-center justify-center rounded-full border border-white/20 transition-colors"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Show camera button if hidden */}
        {status === 'connected' && !showCamera && (
          <button
            onClick={() => setShowCamera(true)}
            className="absolute bottom-16 left-3 z-10 bg-black/50 backdrop-blur-sm border border-cyan-800/40 px-3 py-1.5 rounded-lg text-[11px] text-cyan-300 hover:bg-cyan-900/20 transition-colors"
          >
            📷 CAM
          </button>
        )}

        {/* ═══ Controls — bottom center ═══ */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10">
          <div className="flex items-center gap-4 bg-black/40 backdrop-blur-sm border border-white/10 rounded-2xl px-5 py-3">
            {/* WASD visual keys */}
            <div className="flex flex-col items-center gap-1">
              <button
                className={`w-9 h-7 rounded flex items-center justify-center text-[11px] font-bold transition-all duration-100
                  ${isActive('w') || isActive('arrowup')
                    ? 'bg-cyan-500 text-black shadow-lg shadow-cyan-500/50 scale-95'
                    : 'bg-white/10 text-gray-400 hover:bg-white/15'}`}
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <div className="flex gap-1">
                <button
                  className={`w-9 h-7 rounded flex items-center justify-center text-[11px] font-bold transition-all duration-100
                    ${isActive('a') || isActive('arrowleft')
                      ? 'bg-cyan-500 text-black shadow-lg shadow-cyan-500/50 scale-95'
                      : 'bg-white/10 text-gray-400 hover:bg-white/15'}`}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  className={`w-9 h-7 rounded flex items-center justify-center text-[11px] font-bold transition-all duration-100
                    ${isActive('s') || isActive('arrowdown')
                      ? 'bg-cyan-500 text-black shadow-lg shadow-cyan-500/50 scale-95'
                      : 'bg-white/10 text-gray-400 hover:bg-white/15'}`}
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
                <button
                  className={`w-9 h-7 rounded flex items-center justify-center text-[11px] font-bold transition-all duration-100
                    ${isActive('d') || isActive('arrowright')
                      ? 'bg-cyan-500 text-black shadow-lg shadow-cyan-500/50 scale-95'
                      : 'bg-white/10 text-gray-400 hover:bg-white/15'}`}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Divider */}
            <div className="w-px h-10 bg-white/10" />

            {/* Stop button */}
            <button
              className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all duration-100
                ${isActive(' ')
                  ? 'bg-red-500 text-white shadow-lg shadow-red-500/50 scale-95'
                  : 'bg-red-900/30 text-red-400 hover:bg-red-800/40 border border-red-800/40'}`}
              onMouseDown={() => {
                document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
              }}
              onMouseUp={() => {
                document.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
              }}
            >
              <CircleStop className="w-5 h-5" />
            </button>

            {/* Divider */}
            <div className="w-px h-10 bg-white/10" />

            {/* Gamepad hint */}
            <div className="flex items-center gap-1.5 text-gray-500">
              <Gamepad2 className="w-4 h-4" />
              <span className="text-[10px]">WASD / ↑↓←→</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
