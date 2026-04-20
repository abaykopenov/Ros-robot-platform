'use client';

import { useRef, useMemo, useState, useEffect, useCallback } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
import * as THREE from 'three';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import {
  Box,
  Layers,
  Eye,
  EyeOff,
  Rotate3D,
  Maximize2,
  Minimize2,
  Zap,
  CircleDot,
  Palette,
} from 'lucide-react';

// ═══════════════════════════════════════════════════
// Standalone fullscreen-capable 3D point cloud viewer
// Subscribes to /pointcloud_json and renders points
// with beautiful shader-based glow effects
// ═══════════════════════════════════════════════════

interface PointCloudData {
  positions: Float32Array;
  count: number;
}

// Shader for beautiful glowing points
const VERTEX_SHADER = `
  attribute vec3 aColor;
  varying vec3 vColor;
  uniform float uSize;

  void main() {
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = uSize * (250.0 / max(-mvPos.z, 0.1));
    gl_PointSize = clamp(gl_PointSize, 1.0, 48.0);
  }
`;

const FRAGMENT_SHADER = `
  varying vec3 vColor;
  uniform float uTime;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    
    float alpha = 1.0 - smoothstep(0.0, 0.5, d);
    float glow = exp(-d * d * 6.0);
    vec3 col = vColor * (1.0 + glow * 0.4);
    
    gl_FragColor = vec4(col, alpha * 0.85);
  }
`;

type ColorScheme = 'plasma' | 'ocean' | 'fire';

const PALETTES: Record<ColorScheme, [number, number, number][]> = {
  plasma: [
    [0.05, 0.03, 0.53], [0.49, 0.02, 0.65],
    [0.80, 0.18, 0.49], [0.98, 0.50, 0.20], [0.94, 0.97, 0.13],
  ],
  ocean: [
    [0.00, 0.05, 0.15], [0.02, 0.20, 0.45],
    [0.05, 0.45, 0.65], [0.20, 0.75, 0.80], [0.70, 0.95, 0.98],
  ],
  fire: [
    [0.07, 0.02, 0.02], [0.50, 0.05, 0.00],
    [0.85, 0.20, 0.00], [1.00, 0.55, 0.00], [1.00, 0.95, 0.50],
  ],
};

function lerpPalette(pal: [number, number, number][], t: number): [number, number, number] {
  const tc = Math.max(0, Math.min(1, t));
  const segs = pal.length - 1;
  const idx = tc * segs;
  const i = Math.min(Math.floor(idx), segs - 1);
  const f = idx - i;
  return [
    pal[i][0] + (pal[i + 1][0] - pal[i][0]) * f,
    pal[i][1] + (pal[i + 1][1] - pal[i][1]) * f,
    pal[i][2] + (pal[i + 1][2] - pal[i][2]) * f,
  ];
}

// Point cloud visualization component
function PointCloudMesh({
  data,
  colorScheme,
  pointSize,
}: {
  data: PointCloudData;
  colorScheme: ColorScheme;
  pointSize: number;
}) {
  const ref = useRef<THREE.Points>(null);
  const timeRef = useRef(0);

  const { geometry, material } = useMemo(() => {
    const count = data.count;
    const colors = new Float32Array(count * 3);
    const pal = PALETTES[colorScheme];

    for (let i = 0; i < count; i++) {
      const y = data.positions[i * 3 + 1]; // height
      const t = Math.max(0, Math.min(1, (y + 0.1) / 1.6));
      const [r, g, b] = lerpPalette(pal, t);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uSize: { value: pointSize },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return { geometry: geo, material: mat };
  }, [data, colorScheme, pointSize]);

  useFrame((_, dt) => {
    timeRef.current += dt;
    if (material.uniforms) {
      material.uniforms.uTime.value = timeRef.current;
    }
  });

  return <points ref={ref} geometry={geometry} material={material} />;
}

// Scene component
function Scene({
  data,
  showGrid,
  colorScheme,
  pointSize,
}: {
  data: PointCloudData | null;
  showGrid: boolean;
  colorScheme: ColorScheme;
  pointSize: number;
}) {
  return (
    <>
      <ambientLight intensity={0.3} />
      <directionalLight position={[10, 10, 5]} intensity={0.6} />
      <hemisphereLight args={['#1a1a3e', '#000', 0.2]} />

      {showGrid && (
        <Grid
          position={[0, 0, 0]}
          args={[20, 20]}
          cellSize={0.5}
          cellThickness={0.3}
          cellColor="#1a1a3e"
          sectionSize={2}
          sectionThickness={0.5}
          sectionColor="#2a2a5e"
          fadeDistance={20}
          infiniteGrid
        />
      )}

      {data && data.count > 0 && (
        <PointCloudMesh data={data} colorScheme={colorScheme} pointSize={pointSize} />
      )}

      <axesHelper args={[1]} />

      <OrbitControls
        enablePan={true}
        enableZoom={true}
        enableRotate={true}
        minDistance={0.5}
        maxDistance={50}
        enableDamping
        dampingFactor={0.08}
      />
    </>
  );
}

export function PointCloud3D() {
  const { status, client } = useRosStore();
  const [pointCloud, setPointCloud] = useState<PointCloudData | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [colorScheme, setColorScheme] = useState<ColorScheme>('plasma');
  const [pointSize, setPointSize] = useState(0.8);
  const [pointCount, setPointCount] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // Subscribe to real point cloud data
  useEffect(() => {
    if (!client || status !== 'connected') {
      setIsSubscribed(false);
      return;
    }

    client.subscribe('/pointcloud_json', 'std_msgs/String', (msg: unknown) => {
      try {
        const data = JSON.parse((msg as { data: string }).data);
        if (!data.x || !data.y || !data.z) return;

        const n = data.n || data.x.length;
        const positions = new Float32Array(n * 3);

        for (let i = 0; i < n; i++) {
          // ROS: x=forward, y=left, z=up → Three.js: x=x, y=z(up), z=-y
          positions[i * 3] = data.x[i];
          positions[i * 3 + 1] = data.z[i];
          positions[i * 3 + 2] = -data.y[i];
        }

        setPointCloud({ positions, count: n });
        setPointCount(n);
      } catch (e) {}
    });

    setIsSubscribed(true);

    return () => {
      client.unsubscribe('/pointcloud_json');
      setIsSubscribed(false);
    };
  }, [client, status]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className={cn(
        'border rounded-xl bg-card overflow-hidden shadow-lg',
        isFullscreen && 'fixed inset-0 z-50 rounded-none'
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="p-1.5 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-lg">
            <Box className="w-4 h-4 text-white" />
          </div>
          <div>
            <h2 className="font-bold text-sm">3D Облако точек</h2>
            <p className="text-[10px] text-muted-foreground">sensor_msgs/PointCloud2</p>
          </div>
          {isSubscribed && pointCount > 0 && (
            <div className="flex items-center gap-1.5 ml-2 px-2.5 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-full">
              <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse" />
              <span className="text-[10px] font-medium text-emerald-400">
                {pointCount.toLocaleString()} pts
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          {/* Color scheme toggle */}
          {(['plasma', 'ocean', 'fire'] as const).map((scheme) => (
            <button
              key={scheme}
              onClick={() => setColorScheme(scheme)}
              className={cn(
                'px-2 py-1 rounded-md text-[10px] font-medium transition-all',
                colorScheme === scheme
                  ? 'bg-violet-500/20 text-violet-300 ring-1 ring-violet-500/30'
                  : 'hover:bg-accent text-muted-foreground'
              )}
            >
              {scheme === 'plasma' ? '🔮' : scheme === 'ocean' ? '🌊' : '🔥'}
            </button>
          ))}

          <div className="w-px h-5 bg-border mx-1" />

          <button
            onClick={() => setShowGrid(!showGrid)}
            className={cn(
              'p-1.5 rounded-md transition-colors',
              showGrid ? 'bg-violet-500/20 text-violet-400' : 'hover:bg-accent text-muted-foreground'
            )}
          >
            <Layers className="w-4 h-4" />
          </button>

          <button
            onClick={toggleFullscreen}
            className="p-1.5 hover:bg-accent rounded-md transition-colors text-muted-foreground"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Settings bar */}
      <div className="px-4 py-2 border-b border-border bg-muted/30 flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <CircleDot className="w-3 h-3 text-muted-foreground" />
          <span className="text-[10px] text-muted-foreground">Размер:</span>
          <input
            type="range"
            min="0.2"
            max="3.0"
            step="0.1"
            value={pointSize}
            onChange={(e) => setPointSize(parseFloat(e.target.value))}
            className="w-20 h-1 accent-violet-500"
          />
          <span className="text-[10px] font-mono text-muted-foreground">{pointSize.toFixed(1)}</span>
        </div>

        {pointCloud && (
          <div className="text-[10px] text-muted-foreground ml-auto">
            Точек: <span className="font-mono text-white">{pointCount.toLocaleString()}</span>
          </div>
        )}
      </div>

      {/* 3D Canvas */}
      <div className={cn('relative', isFullscreen ? 'h-[calc(100vh-110px)]' : 'aspect-video')}>
        {status !== 'connected' ? (
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-[#0a0a1a] to-[#0f0f2e]">
            <div className="text-center space-y-3">
              <div className="relative mx-auto w-16 h-16">
                <div className="absolute inset-0 rounded-full bg-cyan-500/10 animate-ping" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <Box className="w-8 h-8 text-cyan-400" />
                </div>
              </div>
              <p className="text-muted-foreground text-sm">Подключитесь к ROS</p>
              <p className="text-muted-foreground/50 text-xs">для облака точек</p>
            </div>
          </div>
        ) : !pointCloud ? (
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-[#0a0a1a] to-[#0f0f2e]">
            <div className="text-center space-y-3">
              <Rotate3D className="w-10 h-10 text-cyan-400 mx-auto animate-spin" />
              <p className="text-muted-foreground text-sm">Ожидание данных...</p>
              <p className="text-muted-foreground/50 text-xs font-mono">/pointcloud_json</p>
            </div>
          </div>
        ) : (
          <Canvas
            camera={{ position: [5, 5, 5], fov: 50 }}
            gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
            style={{ background: 'linear-gradient(180deg, #0a0a1a 0%, #0f0f2e 100%)' }}
            dpr={[1, 1.5]}
          >
            <Scene
              data={pointCloud}
              showGrid={showGrid}
              colorScheme={colorScheme}
              pointSize={pointSize}
            />
          </Canvas>
        )}

        {/* Color gradient legend */}
        <div className="absolute bottom-3 left-3 bg-black/60 backdrop-blur-sm text-white px-3 py-2 rounded-lg text-[10px] border border-white/5">
          <div className="flex items-center gap-1.5 mb-1">
            <Zap className="w-3 h-3 text-cyan-400" />
            <span className="font-bold">По высоте</span>
          </div>
          <div
            className="h-1.5 rounded-full w-28"
            style={{
              background: `linear-gradient(to right, ${PALETTES[colorScheme]
                .map(([r, g, b]) => `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`)
                .join(', ')})`,
            }}
          />
          <div className="flex justify-between text-muted-foreground w-28 mt-0.5">
            <span>-0.1m</span>
            <span>1.5m</span>
          </div>
        </div>
      </div>
    </div>
  );
}
