'use client';

import { useRef, useMemo, useState, useEffect, useCallback } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Line } from '@react-three/drei';
import * as THREE from 'three';
import { useRosStore } from '@/store/ros-store';

// ═══════════════════════════════════════════════════
// Jet colormap by Z height (like RViz AxisColor)
// ═══════════════════════════════════════════════════
function jetColor(t: number): [number, number, number] {
  const tc = Math.max(0, Math.min(1, t));
  if (tc < 0.125) return [0, 0, 0.5 + tc * 4];
  if (tc < 0.375) return [0, (tc - 0.125) * 4, 1];
  if (tc < 0.625) return [(tc - 0.375) * 4, 1, 1 - (tc - 0.375) * 4];
  if (tc < 0.875) return [1, 1 - (tc - 0.625) * 4, 0];
  return [1 - (tc - 0.875) * 4, 0, 0];
}

// ═══════════════════════════════════════════════════
// Direct LiDAR buffer — raw sensor data, NO odom transform
// Just show exactly what the LiDAR sees
// ═══════════════════════════════════════════════════
const MAX_POINTS = 1000;

class DirectBuffer {
  positions: Float32Array;
  colors: Float32Array;
  count: number;

  constructor() {
    this.positions = new Float32Array(MAX_POINTS * 3);
    this.colors = new Float32Array(MAX_POINTS * 3);
    this.count = 0;
    this.hide();
  }

  /**
   * Set 3D point cloud directly from /pointcloud_json
   * Data is in LiDAR local frame — no transform needed!
   * ROS coords: x=forward, y=left, z=up
   * Three.js:   x=right, y=up, z=toward viewer
   * Mapping: ThreeX=ROS_x, ThreeY=ROS_z, ThreeZ=-ROS_y
   */
  setPointCloudLocal(x: number[], y: number[], z: number[]) {
    const n = Math.min(x.length, MAX_POINTS);
    for (let i = 0; i < n; i++) {
      const idx = i * 3;
      this.positions[idx] = -y[i];
      this.positions[idx + 1] = Math.max(z[i], 0.02);
      this.positions[idx + 2] = -x[i];

      // Rainbow by distance (jet colormap)
      const dist = Math.sqrt(x[i] * x[i] + y[i] * y[i]);
      const t = Math.min(dist / 10.0, 1.0);
      const [cr, cg, cb] = jetColor(t);
      this.colors[idx] = cr;
      this.colors[idx + 1] = cg;
      this.colors[idx + 2] = cb;
    }
    for (let i = n; i < MAX_POINTS; i++) {
      this.positions[i * 3 + 1] = -9999;
    }
    this.count = n;
  }

  /**
   * Set 2D laser scan from /scan_filtered
   * Show as flat ring at sensor height
   */
  setScanLocal(
    ranges: number[], angleMin: number, angleInc: number,
    rangeMin: number, rangeMax: number
  ) {
    let n = 0;
    for (let i = 0; i < ranges.length && n < MAX_POINTS; i++) {
      const r = ranges[i];
      if (r === null || r === undefined || !isFinite(r)) continue;
      if (r < Math.max(rangeMin, 0.15) || r > rangeMax) continue;

      const angle = angleMin + i * angleInc;
      const lx = r * Math.cos(angle);
      const ly = r * Math.sin(angle);

      const idx = n * 3;
      this.positions[idx]     = -ly;
      this.positions[idx + 1] = 0;
      this.positions[idx + 2] = -lx;

      // Rainbow color by distance (jet colormap)
      const t = Math.min(r / 10.0, 1.0);
      const [cr, cg, cb] = jetColor(t);
      this.colors[idx] = cr;
      this.colors[idx + 1] = cg;
      this.colors[idx + 2] = cb;
      n++;
    }
    for (let i = n; i < MAX_POINTS; i++) {
      this.positions[i * 3 + 1] = -9999;
    }
    this.count = n;
  }

  hide() {
    for (let i = 0; i < MAX_POINTS; i++) {
      this.positions[i * 3 + 1] = -9999;
    }
    this.count = 0;
  }
}

// ═══════════════════════════════════════════════════
// GPU Renderer — small crisp pixels
// ═══════════════════════════════════════════════════

const VERT = `
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vVis;
  uniform float uSize;
  void main() {
    vColor = aColor;
    vVis = position.y < -999.0 ? 0.0 : 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = uSize;
  }
`;
const FRAG = `
  varying vec3 vColor;
  varying float vVis;
  void main() {
    if (vVis < 0.5) discard;
    gl_FragColor = vec4(vColor, 1.0);
  }
`;

function CloudRenderer({
  buf, ver, pxSize
}: {
  buf: DirectBuffer; ver: number; pxSize: number;
}) {
  const ref = useRef<THREE.Points>(null);

  const { geo, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(buf.positions, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(buf.colors, 3));
    g.setDrawRange(0, MAX_POINTS);
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uSize: { value: pxSize } },
    });
    return { geo: g, mat: m };
  }, []);

  useEffect(() => {
    if (!ref.current) return;
    ref.current.geometry.attributes.position.needsUpdate = true;
    (ref.current.geometry.attributes as any).aColor.needsUpdate = true;
    (ref.current.material as THREE.ShaderMaterial).uniforms.uSize.value = pxSize;
  }, [ver, pxSize]);

  return <points ref={ref} geometry={geo} material={mat} frustumCulled={false} />;
}

// ═══════════════════════════════════════════════════
// 3D Robot Model (WheelTec Ackermann)
// Scale: ~30cm long, 20cm wide, 10cm tall
// ═══════════════════════════════════════════════════

function Wheel({ position }: { position: [number, number, number] }) {
  return (
    <mesh position={position} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.035, 0.035, 0.025, 12]} />
      <meshStandardMaterial color="#1a1a1a" roughness={0.8} />
    </mesh>
  );
}

function RobotModel() {
  const lidarRef = useRef<THREE.Mesh>(null);

  // Animate LiDAR spinning
  useFrame((_, delta) => {
    if (lidarRef.current) {
      lidarRef.current.rotation.y += delta * 5;
    }
  });

  return (
    <group position={[0, 0, 0]} scale={[4, 4, 4]}>
      {/* ── Chassis ── */}
      <mesh position={[0, 0.03, 0]}>
        <boxGeometry args={[0.18, 0.04, 0.28]} />
        <meshStandardMaterial color="#2d2d2d" metalness={0.3} roughness={0.6} />
      </mesh>

      {/* ── Top plate ── */}
      <mesh position={[0, 0.055, 0]}>
        <boxGeometry args={[0.16, 0.01, 0.24]} />
        <meshStandardMaterial color="#404040" metalness={0.4} roughness={0.5} />
      </mesh>

      {/* ── Electronics box ── */}
      <mesh position={[0, 0.08, -0.02]}>
        <boxGeometry args={[0.12, 0.04, 0.14]} />
        <meshStandardMaterial color="#1a1a2e" metalness={0.2} roughness={0.7} />
      </mesh>

      {/* ── LiDAR sensor (spinning) ── */}
      <group position={[0, 0.115, 0.04]}>
        {/* Base */}
        <mesh>
          <cylinderGeometry args={[0.03, 0.035, 0.02, 16]} />
          <meshStandardMaterial color="#111111" metalness={0.5} roughness={0.4} />
        </mesh>
        {/* Spinning head */}
        <mesh ref={lidarRef} position={[0, 0.02, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.025, 16]} />
          <meshStandardMaterial color="#0a0a0a" metalness={0.6} roughness={0.3} />
        </mesh>
        {/* Laser window (cyan glow) */}
        <mesh position={[0, 0.02, 0]}>
          <cylinderGeometry args={[0.026, 0.026, 0.015, 16]} />
          <meshBasicMaterial color="#00cccc" transparent opacity={0.15} />
        </mesh>
        {/* Scan beam indicator */}
        <pointLight color="#00ffcc" intensity={0.3} distance={0.5} position={[0, 0.03, 0]} />
      </group>

      {/* ── Camera (front) ── */}
      <mesh position={[0, 0.07, 0.135]}>
        <boxGeometry args={[0.04, 0.03, 0.015]} />
        <meshStandardMaterial color="#222233" metalness={0.5} roughness={0.3} />
      </mesh>
      {/* Camera lens */}
      <mesh position={[0, 0.07, 0.143]}>
        <cylinderGeometry args={[0.008, 0.008, 0.003, 12]} />
        <meshStandardMaterial color="#0a0a0a" metalness={0.8} roughness={0.2} />
      </mesh>

      {/* ── Headlights ── */}
      <mesh position={[0.06, 0.035, 0.14]}>
        <sphereGeometry args={[0.008, 8, 8]} />
        <meshBasicMaterial color="#ffdd44" />
      </mesh>
      <mesh position={[-0.06, 0.035, 0.14]}>
        <sphereGeometry args={[0.008, 8, 8]} />
        <meshBasicMaterial color="#ffdd44" />
      </mesh>
      {/* Headlight glow */}
      <pointLight color="#ffdd44" intensity={0.2} distance={0.5} position={[0, 0.04, 0.15]} />

      {/* ── Tail lights ── */}
      <mesh position={[0.06, 0.035, -0.14]}>
        <sphereGeometry args={[0.006, 8, 8]} />
        <meshBasicMaterial color="#ff2222" />
      </mesh>
      <mesh position={[-0.06, 0.035, -0.14]}>
        <sphereGeometry args={[0.006, 8, 8]} />
        <meshBasicMaterial color="#ff2222" />
      </mesh>

      {/* ── Wheels ── */}
      {/* Front left/right */}
      <Wheel position={[0.1, 0, 0.09]} />
      <Wheel position={[-0.1, 0, 0.09]} />
      {/* Rear left/right */}
      <Wheel position={[0.1, 0, -0.09]} />
      <Wheel position={[-0.1, 0, -0.09]} />

      {/* ── Direction arrow (forward = +Z in Three.js = ROS X) ── */}
      <group position={[0, 0.005, 0]}>
        <Line points={[[0, 0, 0], [0, 0, 0.25]]} color="#00ffcc" lineWidth={2} />
        <Line points={[[0.04, 0, 0.2], [0, 0, 0.25], [-0.04, 0, 0.2]]} color="#00ffcc" lineWidth={2} />
      </group>

      {/* ── Shadow ── */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.038, 0]} scale={[1, 1.5, 1]}>
        <circleGeometry args={[0.12, 24]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.15} />
      </mesh>
    </group>
  );
}

// ═══════════════════════════════════════════════════
// Grid + Range circles
// ═══════════════════════════════════════════════════

function SceneHelpers() {
  const gridLines: [number, number, number][][] = [];
  for (let i = -10; i <= 10; i++) {
    gridLines.push([[-10, 0, i], [10, 0, i]]);
    gridLines.push([[i, 0, -10], [i, 0, 10]]);
  }

  return (
    <group>
      {/* Grid */}
      {gridLines.map((pts, i) => (
        <Line key={i} points={pts} color="#303030" lineWidth={0.5} />
      ))}
      {/* Range circles */}
      {[2, 4, 6, 8].map(r => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
          <ringGeometry args={[r - 0.015, r + 0.015, 64]} />
          <meshBasicMaterial color="#404040" side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

// ═══════════════════════════════════════════════════
// Scene
// ═══════════════════════════════════════════════════

function LiveScene({
  buf, pxSize, onStats
}: {
  buf: React.MutableRefObject<DirectBuffer>;
  pxSize: number;
  onStats: (s: { points: number; fps: number; source: string }) => void;
}) {
  const { status, client } = useRosStore();
  const [ver, setVer] = useState(0);
  const fc = useRef(0);
  const lastT = useRef(Date.now());
  const src = useRef('waiting');

  useFrame(() => {
    fc.current++;
    const now = Date.now();
    if (now - lastT.current > 1000) {
      onStats({
        points: buf.current.count,
        fps: Math.round(fc.current * 1000 / (now - lastT.current)),
        source: src.current,
      });
      fc.current = 0;
      lastT.current = now;
    }
  });

  useEffect(() => {
    if (!client || status !== 'connected') return;

    // Reset on every (re)connect so subscriptions aren't blocked
    src.current = 'waiting';

    // Prefer 3D point cloud — direct LiDAR data, has Z height
    client.subscribe('/pointcloud_json', 'std_msgs/String', (msg: any) => {
      try {
        const d = JSON.parse(msg.data);
        if (!d.x || !d.y || !d.z || d.n === 0) return;
        src.current = `cloud ${d.n}pts`;
        buf.current.setPointCloudLocal(d.x, d.y, d.z);
        setVer(v => v + 1);
      } catch {}
    });

    // 2D scan fallback
    client.subscribe('/scan_filtered', 'sensor_msgs/LaserScan', (msg: any) => {
      if (src.current.startsWith('cloud')) return;
      src.current = 'scan';
      buf.current.setScanLocal(
        msg.ranges, msg.angle_min, msg.angle_increment,
        msg.range_min, msg.range_max
      );
      setVer(v => v + 1);
    });

    return () => {
      client.unsubscribe('/pointcloud_json');
      client.unsubscribe('/scan_filtered');
    };
  }, [client, status, buf]);

  return (
    <>
      <color attach="background" args={['#303030']} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[5, 10, 5]} intensity={0.8} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial color="#2a2a2a" />
      </mesh>

      <SceneHelpers />
      <RobotModel />

      <CloudRenderer buf={buf.current} ver={ver} pxSize={pxSize} />

      <OrbitControls
        enablePan enableZoom enableDamping dampingFactor={0.15}
        minDistance={0.5} maxDistance={40}
        target={[0, 0.1, 0]}
      />
    </>
  );
}

// ═══════════════════════════════════════════════════
// Export
// ═══════════════════════════════════════════════════

export function DemoLidar({
  onStats
}: {
  onStats?: (s: { points: number; fps: number; source: string }) => void;
}) {
  const [pxSize, setPxSize] = useState(1.5);
  const buf = useRef(new DirectBuffer());

  const handleStats = useCallback((s: { points: number; fps: number; source: string }) => {
    onStats?.(s);
  }, [onStats]);

  return (
    <div className="relative w-full h-full">
      <Canvas
        camera={{ position: [3, 5, 5], fov: 50, near: 0.01, far: 100 }}
        gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
        style={{ background: '#303030' }}
        dpr={[1, 1.5]}
      >
        <LiveScene buf={buf} pxSize={pxSize} onStats={handleStats} />
      </Canvas>

      <div className="absolute top-3 right-3 flex items-center gap-2 bg-black/50 backdrop-blur-sm rounded-lg px-3 py-1.5 border border-white/10">
        <span className="text-[10px] text-gray-300 font-mono">PX</span>
        <input
          type="range" min="1" max="6" step="0.5" value={pxSize}
          onChange={(e) => setPxSize(parseFloat(e.target.value))}
          className="w-16 h-1 accent-cyan-500"
        />
        <span className="text-[10px] text-gray-400 font-mono w-4">{pxSize}</span>
      </div>
    </div>
  );
}
