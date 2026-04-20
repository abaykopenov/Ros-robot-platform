'use client';

import { useRef, useMemo, useState, useEffect, useCallback } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Line } from '@react-three/drei';
import * as THREE from 'three';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import {
  Maximize2,
  Minimize2,
  Rotate3D,
  Eye,
  Layers,
  Trash2,
  Pause,
  Play,
  Camera,
  Map,
  Settings2,
} from 'lucide-react';

// ═══════════════════════════════════════════════════
// Classic RViz Rainbow (Jet) Colormap by height
// ═══════════════════════════════════════════════════

function jetColor(t: number): [number, number, number] {
  // t: 0..1 → blue→cyan→green→yellow→red
  const tc = Math.max(0, Math.min(1, t));
  let r: number, g: number, b: number;
  if (tc < 0.25) {
    r = 0;
    g = 4 * tc;
    b = 1;
  } else if (tc < 0.5) {
    r = 0;
    g = 1;
    b = 1 - 4 * (tc - 0.25);
  } else if (tc < 0.75) {
    r = 4 * (tc - 0.5);
    g = 1;
    b = 0;
  } else {
    r = 1;
    g = 1 - 4 * (tc - 0.75);
    b = 0;
  }
  return [r, g, b];
}

// ═══════════════════════════════════════════════════
// Accumulated Point Cloud Buffer
// ═══════════════════════════════════════════════════
// Scan Ring Buffer — keeps last N scans (frames)
// Dynamic objects disappear after N frames
// Static objects stay because they're constantly re-scanned  
// ═══════════════════════════════════════════════════

const NUM_SCAN_SLOTS = 15;  // Keep last 15 scans (~3 sec at 5Hz)
const MAX_PER_SLOT = 5000;  // Max points per scan
const TOTAL_BUFFER = NUM_SCAN_SLOTS * MAX_PER_SLOT;

class ScanRingBuffer {
  positions: Float32Array;
  colors: Float32Array;
  slotSize: number;
  numSlots: number;
  currentSlot: number;
  totalPoints: number;

  constructor() {
    this.numSlots = NUM_SCAN_SLOTS;
    this.slotSize = MAX_PER_SLOT;
    const total = this.numSlots * this.slotSize;
    this.positions = new Float32Array(total * 3);
    this.colors = new Float32Array(total * 3);
    this.currentSlot = 0;
    this.totalPoints = 0;

    // Initialize all points off-screen
    for (let i = 0; i < total; i++) {
      this.positions[i * 3 + 1] = -9999;
    }
  }

  addScan(
    worldX: Float32Array,
    worldY: Float32Array,
    worldZ: Float32Array,
    minZ: number,
    maxZ: number
  ) {
    const n = Math.min(worldX.length, this.slotSize);
    const baseIdx = this.currentSlot * this.slotSize * 3;

    // Write new points into current slot
    for (let i = 0; i < n; i++) {
      const idx = baseIdx + i * 3;
      this.positions[idx] = -worldY[i];   // ROS Y(left) → Three -X(right)
      this.positions[idx + 1] = worldZ[i]; // ROS Z(up) → Three Y(up)
      this.positions[idx + 2] = -worldX[i]; // ROS X(fwd) → Three -Z(into screen)

      // Rainbow by height (jet colormap)
      const h = worldZ[i];
      const t = Math.max(0, Math.min(1, (h - minZ) / (maxZ - minZ + 0.01)));
      const [r, g, b] = jetColor(t);
      this.colors[idx] = r;
      this.colors[idx + 1] = g;
      this.colors[idx + 2] = b;
    }

    // Hide unused space in this slot (move off-screen)
    for (let i = n; i < this.slotSize; i++) {
      const idx = baseIdx + i * 3;
      this.positions[idx] = 0;
      this.positions[idx + 1] = -9999;
      this.positions[idx + 2] = 0;
    }

    this.currentSlot = (this.currentSlot + 1) % this.numSlots;
    this.totalPoints = Math.min(
      this.numSlots * this.slotSize,
      Math.max(this.totalPoints, (this.currentSlot) * this.slotSize)
    );
  }

  get count() {
    return this.numSlots * this.slotSize; // always draw all slots
  }

  clear() {
    this.currentSlot = 0;
    this.totalPoints = 0;
    for (let i = 0; i < this.numSlots * this.slotSize; i++) {
      this.positions[i * 3 + 1] = -9999;
    }
  }
}

// ═══════════════════════════════════════════════════
// Accumulated Point Cloud Renderer
// ═══════════════════════════════════════════════════

const CLOUD_VERTEX = `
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
const CLOUD_FRAGMENT = `
  varying vec3 vColor;
  varying float vVis;
  void main() {
    if (vVis < 0.5) discard;
    gl_FragColor = vec4(vColor, 1.0);
  }
`;

function AccumulatedCloud({
  buffer,
  version,
  pointSize,
}: {
  buffer: ScanRingBuffer;
  version: number;
  pointSize: number;
}) {
  const ref = useRef<THREE.Points>(null);

  const { geometry, material } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(buffer.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(buffer.colors, 3));
    geo.setDrawRange(0, buffer.count);

    const mat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERTEX,
      fragmentShader: CLOUD_FRAGMENT,
      uniforms: { uSize: { value: pointSize } },
      transparent: false,
      depthWrite: true,
      depthTest: true,
    });
    return { geometry: geo, material: mat };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update on new data
  useEffect(() => {
    if (!ref.current) return;
    const geo = ref.current.geometry;
    geo.attributes.position.needsUpdate = true;
    (geo.attributes as any).aColor.needsUpdate = true;
    geo.setDrawRange(0, buffer.count);
    (ref.current.material as THREE.ShaderMaterial).uniforms.uSize.value = pointSize;
  }, [version, buffer, pointSize]);

  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}

// ═══════════════════════════════════════════════════
// Map Overlay on ground plane (Occupancy Grid)
// ═══════════════════════════════════════════════════

function MapOverlay({ mapData }: {
  mapData: {
    width: number;
    height: number;
    resolution: number;
    origin: { x: number; y: number };
    imageData: Uint8Array;
  } | null;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const textureRef = useRef<THREE.DataTexture | null>(null);

  useEffect(() => {
    if (!mapData || !meshRef.current) return;

    const { width, height, imageData } = mapData;
    // Create RGBA texture
    const rgba = new Uint8Array(width * height * 4);
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const srcIdx = row * width + col;
        // Flip Y for Three.js
        const dstIdx = ((height - 1 - row) * width + col) * 4;
        const v = imageData[srcIdx];
        if (v === 255) {
          // Unknown → transparent
          rgba[dstIdx] = 50; rgba[dstIdx + 1] = 50; rgba[dstIdx + 2] = 60; rgba[dstIdx + 3] = 60;
        } else if (v === 0) {
          // Free → light purple/white, visible
          rgba[dstIdx] = 180; rgba[dstIdx + 1] = 170; rgba[dstIdx + 2] = 210; rgba[dstIdx + 3] = 200;
        } else {
          // Occupied → dark solid
          rgba[dstIdx] = 15; rgba[dstIdx + 1] = 15; rgba[dstIdx + 2] = 25; rgba[dstIdx + 3] = 240;
        }
      }
    }

    if (textureRef.current) textureRef.current.dispose();
    const tex = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat);
    tex.needsUpdate = true;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    textureRef.current = tex;

    if (meshRef.current) {
      (meshRef.current.material as THREE.MeshBasicMaterial).map = tex;
      (meshRef.current.material as THREE.MeshBasicMaterial).needsUpdate = true;
    }
  }, [mapData]);

  if (!mapData) return null;

  const w = mapData.width * mapData.resolution;
  const h = mapData.height * mapData.resolution;
  // Map origin in ROS → Three.js coords (Three.X=-ROS.Y, Three.Z=-ROS.X)
  const cx = -(mapData.origin.y + h / 2);
  const cz = -(mapData.origin.x + w / 2);

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, Math.PI / 2, 0]} position={[cx, 0.01, cz]} renderOrder={-1}>
      <planeGeometry args={[h, w]} />
      <meshBasicMaterial transparent opacity={0.85} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

// ═══════════════════════════════════════════════════
// Robot Marker (simple glowing dot + direction)
// ═══════════════════════════════════════════════════

function Wheel3D({ position }: { position: [number, number, number] }) {
  return (
    <mesh position={position} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.035, 0.035, 0.025, 12]} />
      <meshStandardMaterial color="#1a1a1a" roughness={0.8} />
    </mesh>
  );
}

function RobotMarker({ position, yaw }: { position: { x: number; y: number }; yaw: number }) {
  const lidarRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    if (lidarRef.current) lidarRef.current.rotation.y += delta * 5;
  });

  // ROS → Three.js position mapping
  const px = -position.y;
  const pz = -position.x;
  // ROS yaw → Three.js yaw (rotate around Y)
  const threeYaw = -yaw + Math.PI / 2;

  return (
    <group position={[px, 0, pz]} rotation={[0, threeYaw, 0]} scale={[1.5, 1.5, 1.5]}>
      {/* Chassis */}
      <mesh position={[0, 0.07, 0]}>
        <boxGeometry args={[0.18, 0.04, 0.28]} />
        <meshStandardMaterial color="#2d2d2d" metalness={0.3} roughness={0.6} />
      </mesh>
      {/* Top plate */}
      <mesh position={[0, 0.095, 0]}>
        <boxGeometry args={[0.16, 0.01, 0.24]} />
        <meshStandardMaterial color="#404040" metalness={0.4} roughness={0.5} />
      </mesh>
      {/* Electronics */}
      <mesh position={[0, 0.12, -0.02]}>
        <boxGeometry args={[0.12, 0.04, 0.14]} />
        <meshStandardMaterial color="#1a1a2e" metalness={0.2} roughness={0.7} />
      </mesh>
      {/* LiDAR base */}
      <mesh position={[0, 0.155, 0.04]}>
        <cylinderGeometry args={[0.03, 0.035, 0.02, 16]} />
        <meshStandardMaterial color="#111" metalness={0.5} />
      </mesh>
      {/* LiDAR head (spinning) */}
      <mesh ref={lidarRef} position={[0, 0.175, 0.04]}>
        <cylinderGeometry args={[0.025, 0.025, 0.025, 16]} />
        <meshStandardMaterial color="#0a0a0a" metalness={0.6} />
      </mesh>
      <pointLight color="#00ffcc" intensity={0.3} distance={0.5} position={[0, 0.19, 0.04]} />
      {/* Camera front */}
      <mesh position={[0, 0.1, 0.135]}>
        <boxGeometry args={[0.04, 0.03, 0.015]} />
        <meshStandardMaterial color="#222233" metalness={0.5} />
      </mesh>
      {/* Headlights */}
      <mesh position={[0.06, 0.075, 0.14]}>
        <sphereGeometry args={[0.008, 8, 8]} />
        <meshBasicMaterial color="#ffdd44" />
      </mesh>
      <mesh position={[-0.06, 0.075, 0.14]}>
        <sphereGeometry args={[0.008, 8, 8]} />
        <meshBasicMaterial color="#ffdd44" />
      </mesh>
      {/* Tail lights */}
      <mesh position={[0.06, 0.075, -0.14]}>
        <sphereGeometry args={[0.006, 8, 8]} />
        <meshBasicMaterial color="#ff2222" />
      </mesh>
      <mesh position={[-0.06, 0.075, -0.14]}>
        <sphereGeometry args={[0.006, 8, 8]} />
        <meshBasicMaterial color="#ff2222" />
      </mesh>
      {/* Wheels */}
      <Wheel3D position={[0.1, 0.04, 0.09]} />
      <Wheel3D position={[-0.1, 0.04, 0.09]} />
      <Wheel3D position={[0.1, 0.04, -0.09]} />
      <Wheel3D position={[-0.1, 0.04, -0.09]} />
      {/* Direction arrow */}
      <Line points={[[0, 0.05, 0], [0, 0.05, 0.25]]} color="#00ffcc" lineWidth={2} />
      <Line points={[[0.04, 0.05, 0.2], [0, 0.05, 0.25], [-0.04, 0.05, 0.2]]} color="#00ffcc" lineWidth={2} />
    </group>
  );
}

// ═══════════════════════════════════════════════════
// Robot Trajectory
// ═══════════════════════════════════════════════════

function Trajectory({ points, show }: { points: [number, number, number][]; show: boolean }) {
  if (!show || points.length < 2) return null;
  return <Line points={points} color="#ff2222" lineWidth={1.5} transparent opacity={0.7} />;
}

// ═══════════════════════════════════════════════════
// Grid (floor)
// ═══════════════════════════════════════════════════

function FloorGrid({ show }: { show: boolean }) {
  if (!show) return null;
  const lines: [number, number, number][][] = [];
  const size = 30;
  const step = 1;
  for (let i = -size; i <= size; i += step) {
    lines.push([[-size, 0, i], [size, 0, i]]);
    lines.push([[i, 0, -size], [i, 0, size]]);
  }
  return (
    <group>
      {lines.map((pts, i) => (
        <Line key={i} points={pts} color="#333344" lineWidth={0.5} transparent opacity={0.3} />
      ))}
    </group>
  );
}

// ═══════════════════════════════════════════════════
// Main 3D Scene
// ═══════════════════════════════════════════════════

interface SceneProps {
  showGrid: boolean;
  showMap: boolean;
  showTrajectory: boolean;
  accumulating: boolean;
  pointSize: number;
  pointBuffer: React.MutableRefObject<ScanRingBuffer>;
  onStats: (stats: { pointCount: number; fps: number }) => void;
}

function Scene({
  showGrid,
  showMap,
  showTrajectory,
  accumulating,
  pointSize,
  pointBuffer,
  onStats,
}: SceneProps) {
  const { status, client } = useRosStore();
  const [robotPos, setRobotPos] = useState({ x: 0, y: 0 });
  const [robotYaw, setRobotYaw] = useState(0);
  const [trajectory, setTrajectory] = useState<[number, number, number][]>([]);
  const [mapData, setMapData] = useState<{
    width: number; height: number; resolution: number;
    origin: { x: number; y: number }; imageData: Uint8Array;
  } | null>(null);
  const [cloudVersion, setCloudVersion] = useState(0);
  const lastTrailTime = useRef(0);
  const controlsRef = useRef<any>(null);
  const frameCount = useRef(0);
  const lastFpsTime = useRef(Date.now());
  // Keep latest pose in refs so pointcloud callback always has current values
  const robotPosRef = useRef({ x: 0, y: 0 });
  const robotYawRef = useRef(0);

  // FPS counter
  useFrame(() => {
    frameCount.current++;
    const now = Date.now();
    if (now - lastFpsTime.current > 1000) {
      const fps = Math.round(frameCount.current * 1000 / (now - lastFpsTime.current));
      frameCount.current = 0;
      lastFpsTime.current = now;
      onStats({ pointCount: pointBuffer.current.totalPoints, fps });
    }
  });

  useEffect(() => {
    if (!client || status !== 'connected') return;

    // Robot pose (map frame)
    client.subscribe('/robot_pose_map', 'geometry_msgs/PoseStamped', (msg: unknown) => {
      const pose = msg as { pose: { position: { x: number; y: number }; orientation: { x: number; y: number; z: number; w: number } } };
      const p = pose.pose.position;
      const q = pose.pose.orientation;
      const yaw = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
      setRobotPos({ x: p.x, y: p.y });
      setRobotYaw(yaw);
      robotPosRef.current = { x: p.x, y: p.y };
      robotYawRef.current = yaw;

      // Trajectory
      const now = Date.now();
      if (now - lastTrailTime.current > 300) {
        lastTrailTime.current = now;
        setTrajectory(prev => {
          const next = [...prev, [-p.y, 0.02, -p.x] as [number, number, number]];
          return next.length > 2000 ? next.slice(-2000) : next;
        });
      }
    });

    // Fallback: odom
    client.subscribe('/odom', 'nav_msgs/Odometry', (msg: unknown) => {
      const odom = msg as { pose: { pose: { position: { x: number; y: number }; orientation: { x: number; y: number; z: number; w: number } } } };
      const p = odom.pose.pose.position;
      const q = odom.pose.pose.orientation;
      const yaw = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
      setRobotPos(prev => prev.x === 0 && prev.y === 0 ? { x: p.x, y: p.y } : prev);
      setRobotYaw(prev => prev === 0 ? yaw : prev);
    });

    // Point cloud (accumulate — transform local→world)
    client.subscribe('/pointcloud_json', 'std_msgs/String', (msg: unknown) => {
      if (!accumulating) return;
      try {
        const data = JSON.parse((msg as { data: string }).data);
        if (!data.x || !data.y || !data.z) return;
        const n = data.n || data.x.length;

        // Robot pose at time of scan
        const rx = robotPosRef.current.x;
        const ry = robotPosRef.current.y;
        const ryaw = robotYawRef.current;
        const totalYaw = ryaw + Math.PI;
        const cosA = Math.cos(totalYaw);
        const sinA = Math.sin(totalYaw);

        // Transform each point: local laser frame → world frame
        const wx = new Float32Array(n);
        const wy = new Float32Array(n);
        const wz = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          // Local lidar: x=forward, y=left
          const lx = data.x[i];
          const ly = data.y[i];
          // Rotate by robot yaw + lidar offset, then translate
          wx[i] = rx + lx * cosA - ly * sinA;
          wy[i] = ry + lx * sinA + ly * cosA;
          wz[i] = data.z[i]; // Z stays as-is (height)
        }

        pointBuffer.current.addScan(wx, wy, wz, -0.3, 2.5);
        setCloudVersion(v => v + 1);
      } catch (e) { /* skip */ }
    });

    // Map (occupancy grid)
    client.subscribe('/map', 'nav_msgs/OccupancyGrid', (msg: unknown) => {
      const grid = msg as {
        info: { width: number; height: number; resolution: number; origin: { position: { x: number; y: number } } };
        data: number[];
      };
      // Convert -1/0..100 to 0..255
      const imgData = new Uint8Array(grid.data.length);
      for (let i = 0; i < grid.data.length; i++) {
        const v = grid.data[i];
        if (v === -1) imgData[i] = 255; // unknown
        else if (v === 0) imgData[i] = 0; // free
        else imgData[i] = Math.min(254, Math.max(1, v)); // occupied
      }
      setMapData({
        width: grid.info.width,
        height: grid.info.height,
        resolution: grid.info.resolution,
        origin: { x: grid.info.origin.position.x, y: grid.info.origin.position.y },
        imageData: imgData,
      });
    });

    return () => {
      client.unsubscribe('/robot_pose_map');
      client.unsubscribe('/odom');
      client.unsubscribe('/pointcloud_json');
      client.unsubscribe('/map');
    };
  }, [client, status, accumulating, pointBuffer]);

  return (
    <>
      {/* Dark ambiance like RViz */}
      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 10, 5]} intensity={0.3} />

      {/* Dark ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <planeGeometry args={[200, 200]} />
        <meshBasicMaterial color="#2a2a2a" />
      </mesh>

      <FloorGrid show={showGrid} />

      {/* Map overlay */}
      {showMap && <MapOverlay mapData={mapData} />}

      {/* Accumulated point cloud */}
      <AccumulatedCloud
        buffer={pointBuffer.current}
        version={cloudVersion}
        pointSize={pointSize}
      />

      {/* Robot marker */}
      <RobotMarker position={robotPos} yaw={robotYaw} />

      {/* Trajectory */}
      <Trajectory points={trajectory} show={showTrajectory} />

      {/* Coordinate axes */}
      <group position={[0, 0.01, 0]}>
        <Line points={[[0, 0, 0], [1, 0, 0]]} color="#ff0000" lineWidth={2} />
        <Line points={[[0, 0, 0], [0, 1, 0]]} color="#00ff00" lineWidth={2} />
        <Line points={[[0, 0, 0], [0, 0, 1]]} color="#0000ff" lineWidth={2} />
      </group>

      <OrbitControls
        ref={controlsRef}
        enablePan={true}
        enableZoom={true}
        minDistance={0.5}
        maxDistance={80}
        maxPolarAngle={Math.PI / 2.01}
        enableDamping
        dampingFactor={0.1}
        // RViz default: top-down slightly angled
        target={[robotPos.x, 0, -robotPos.y]}
      />
    </>
  );
}

// ═══════════════════════════════════════════════════
// Main Component — RViz-style viewer
// ═══════════════════════════════════════════════════

export function ThreeJSViewer() {
  const { status } = useRosStore();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showMap, setShowMap] = useState(true);
  const [showTrajectory, setShowTrajectory] = useState(true);
  const [accumulating, setAccumulating] = useState(true);
  const [pointSize, setPointSize] = useState(3.0);
  const [stats, setStats] = useState({ pointCount: 0, fps: 0 });
  const [showCamera, setShowCamera] = useState(true);
  const [hostname, setHostname] = useState('localhost');
  const containerRef = useRef<HTMLDivElement>(null);
  const pointBuffer = useRef(new ScanRingBuffer());

  // Get hostname client-side to avoid hydration mismatch
  useEffect(() => {
    setHostname(window.location.hostname);
  }, []);

  const handleStats = useCallback((s: { pointCount: number; fps: number }) => {
    setStats(s);
  }, []);

  const clearCloud = useCallback(() => {
    pointBuffer.current.clear();
    setStats(s => ({ ...s, pointCount: 0 }));
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  return (
    <div
      ref={containerRef}
      className={cn(
        'border rounded-lg bg-[#2a2a2a] overflow-hidden',
        isFullscreen && 'fixed inset-0 z-50 rounded-none'
      )}
    >
      {/* ═══ Toolbar — RViz style ═══ */}
      <div className="flex items-center justify-between px-3 py-2 bg-[#3a3a3a] border-b border-[#555]">
        <div className="flex items-center gap-2">
          <Rotate3D className="w-4 h-4 text-cyan-400" />
          <span className="font-bold text-sm text-white">3D Карта</span>
          {status === 'connected' && (
            <span className="text-[10px] text-green-400 flex items-center gap-1 ml-2">
              <span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-pulse" />
              {stats.pointCount} pts • {stats.fps} fps
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {/* Toggles */}
          <button
            onClick={() => setShowGrid(!showGrid)}
            className={cn('p-1.5 rounded text-xs transition-colors',
              showGrid ? 'bg-cyan-600/30 text-cyan-300' : 'text-gray-400 hover:text-white')}
            title="Сетка"
          >
            <Layers className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setShowMap(!showMap)}
            className={cn('p-1.5 rounded text-xs transition-colors',
              showMap ? 'bg-purple-600/30 text-purple-300' : 'text-gray-400 hover:text-white')}
            title="Карта"
          >
            <Map className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setShowTrajectory(!showTrajectory)}
            className={cn('p-1.5 rounded text-xs transition-colors',
              showTrajectory ? 'bg-red-600/30 text-red-300' : 'text-gray-400 hover:text-white')}
            title="Траектория"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setShowCamera(!showCamera)}
            className={cn('p-1.5 rounded text-xs transition-colors',
              showCamera ? 'bg-green-600/30 text-green-300' : 'text-gray-400 hover:text-white')}
            title="Камера"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-[#555] mx-1" />

          {/* Accumulate toggle */}
          <button
            onClick={() => setAccumulating(!accumulating)}
            className={cn('flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium transition-colors',
              accumulating ? 'bg-green-600/30 text-green-300' : 'bg-yellow-600/30 text-yellow-300')}
            title={accumulating ? 'Накопление вкл' : 'Накопление пауза'}
          >
            {accumulating ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            {accumulating ? 'REC' : 'STOP'}
          </button>

          {/* Clear */}
          <button
            onClick={clearCloud}
            className="p-1.5 rounded text-gray-400 hover:text-red-400 hover:bg-red-600/20 transition-colors"
            title="Очистить облако"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-[#555] mx-1" />

          {/* Point size */}
          <div className="flex items-center gap-1">
            <span className="text-[10px] text-gray-400">Size:</span>
            <input
              type="range"
              min="0.3"
              max="4.0"
              step="0.1"
              value={pointSize}
              onChange={(e) => setPointSize(parseFloat(e.target.value))}
              className="w-16 h-1 accent-cyan-500"
            />
          </div>

          <div className="w-px h-4 bg-[#555] mx-1" />

          <button
            onClick={toggleFullscreen}
            className="p-1.5 text-gray-400 hover:text-white rounded transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* ═══ 3D Canvas ═══ */}
      <div className={cn('relative', isFullscreen ? 'h-[calc(100vh-40px)]' : 'aspect-[16/9]')}>
        {status !== 'connected' ? (
          <div className="absolute inset-0 flex items-center justify-center bg-[#2a2a2a]">
            <div className="text-center space-y-3">
              <Rotate3D className="w-12 h-12 text-gray-500 mx-auto" />
              <p className="text-gray-400 text-sm">Подключитесь к ROS</p>
              <p className="text-gray-500 text-xs">для 3D визуализации облака точек</p>
            </div>
          </div>
        ) : (
          <Canvas
            camera={{ position: [0, 12, 8], fov: 50, near: 0.01, far: 200 }}
            gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
            style={{ background: '#2a2a2a' }}
            dpr={[1, 1.5]}
          >
            <Scene
              showGrid={showGrid}
              showMap={showMap}
              showTrajectory={showTrajectory}
              accumulating={accumulating}
              pointSize={pointSize}
              pointBuffer={pointBuffer}
              onStats={handleStats}
            />
          </Canvas>
        )}

        {/* Camera PIP — bottom left, like RViz reference */}
        {status === 'connected' && showCamera && (
          <div className="absolute bottom-2 left-2 w-48 h-36 rounded-lg overflow-hidden border-2 border-white/20 shadow-xl bg-black z-10">
            <img
              src={`http://${hostname}:8080/stream?topic=/camera/color/image_raw&type=mjpeg&quality=20&width=240&height=180`}
              alt="camera"
              className="w-full h-full object-cover"
              onError={(e) => {
                const img = e.target as HTMLImageElement;
                if (img.src.includes('/color/')) {
                  img.src = img.src.replace('/color/', '/rgb/');
                }
              }}
            />
            <div className="absolute top-1 left-1 bg-black/70 text-white text-[9px] px-1.5 py-0.5 rounded font-mono">
              Image
            </div>
          </div>
        )}

        {/* Height color legend — bottom right */}
        <div className="absolute bottom-2 right-2 bg-black/60 text-white px-2 py-1.5 rounded text-[9px] z-10 border border-white/10">
          <div className="font-bold mb-1">Height</div>
          <div
            className="h-24 w-3 rounded-sm"
            style={{
              background: 'linear-gradient(to top, #0000ff, #00ffff, #00ff00, #ffff00, #ff0000)',
            }}
          />
          <div className="flex flex-col justify-between h-24 absolute right-8 top-6 text-[8px] text-gray-300">
            <span>2.0m</span>
            <span>1.0m</span>
            <span>0.0m</span>
          </div>
        </div>

        {/* Status bar — bottom */}
        <div className="absolute bottom-0 left-0 right-0 bg-black/50 text-[9px] text-gray-400 px-2 py-0.5 flex items-center gap-4 font-mono z-10">
          <span>Points: {stats.pointCount} / {TOTAL_BUFFER}</span>
          <span>FPS: {stats.fps}</span>
          <span>Size: {pointSize.toFixed(1)}</span>
          {accumulating && <span className="text-green-400">● ACCUMULATING</span>}
        </div>
      </div>
    </div>
  );
}
