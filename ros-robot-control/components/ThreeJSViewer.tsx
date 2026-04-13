'use client';

import { useRef, useMemo, useState, useEffect, useCallback } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid, Box, Cylinder, Line } from '@react-three/drei';
import * as THREE from 'three';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { Maximize2, Minimize2, Rotate3D, RotateCcw, Eye } from 'lucide-react';

// Robot 3D Model
function RobotModel() {
  return (
    <group>
      {/* Chassis */}
      <Box args={[0.32, 0.08, 0.26]} position={[0, 0.06, 0]}>
        <meshStandardMaterial color="#2563eb" metalness={0.3} roughness={0.7} />
      </Box>
      {/* Top plate */}
      <Box args={[0.28, 0.02, 0.22]} position={[0, 0.11, 0]}>
        <meshStandardMaterial color="#1e40af" metalness={0.4} roughness={0.6} />
      </Box>
      {/* Left wheel */}
      <Cylinder args={[0.045, 0.045, 0.03]} position={[0, 0.045, 0.14]} rotation={[Math.PI / 2, 0, 0]}>
        <meshStandardMaterial color="#111" roughness={0.9} />
      </Cylinder>
      <Cylinder args={[0.045, 0.045, 0.03]} position={[0, 0.045, -0.14]} rotation={[Math.PI / 2, 0, 0]}>
        <meshStandardMaterial color="#111" roughness={0.9} />
      </Cylinder>
      {/* Caster */}
      <mesh position={[-0.12, 0.02, 0]}>
        <sphereGeometry args={[0.02, 8, 8]} />
        <meshStandardMaterial color="#555" metalness={0.6} />
      </mesh>
      {/* Lidar tower */}
      <Cylinder args={[0.035, 0.035, 0.04]} position={[0, 0.14, 0]}>
        <meshStandardMaterial color="#dc2626" metalness={0.5} roughness={0.5} />
      </Cylinder>
      {/* Camera module */}
      <Box args={[0.02, 0.03, 0.08]} position={[0.15, 0.1, 0]}>
        <meshStandardMaterial color="#059669" metalness={0.3} />
      </Box>
      {/* Direction arrow */}
      <Line
        points={[[0.16, 0.02, 0], [0.24, 0.02, 0]]}
        color="#22c55e"
        lineWidth={3}
      />
      <Line
        points={[[0.22, 0.02, 0.02], [0.24, 0.02, 0], [0.22, 0.02, -0.02]]}
        color="#22c55e"
        lineWidth={3}
      />
    </group>
  );
}



// 3D point cloud dots as instanced mesh
function ScanDots({ points }: { points: Float32Array }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const maxCount = 2000;

  useEffect(() => {
    if (!meshRef.current || points.length < 3) return;

    const count = Math.min(points.length / 3, maxCount);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      const x = points[idx], y = points[idx + 1], z = points[idx + 2];
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(i, dummy.matrix);

      // Color by height (y in Three.js = z in ROS)
      // Low = blue/green, mid = yellow, high = red
      const h = y; // height in meters
      if (h < 0) {
        color.setHSL(0.6, 0.8, 0.4); // Blue = below lidar
      } else if (h < 0.15) {
        color.setHSL(0.35, 0.9, 0.45); // Green = ground level
      } else if (h < 0.5) {
        color.setHSL(0.15, 1, 0.5); // Yellow = mid
      } else if (h < 1.0) {
        color.setHSL(0.06, 1, 0.5); // Orange = upper
      } else {
        color.setHSL(0, 1, 0.5); // Red = ceiling
      }
      meshRef.current!.setColorAt(i, color);
    }

    meshRef.current.count = count;
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  }, [points, dummy]);

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, maxCount]}>
      <circleGeometry args={[0.015, 6]} />
      <meshBasicMaterial side={THREE.DoubleSide} />
    </instancedMesh>
  );
}

// Trail path
function Trail({ positions }: { positions: THREE.Vector3[] }) {
  if (positions.length < 2) return null;
  const pts = positions.map(p => [p.x, p.y, p.z] as [number, number, number]);
  return (
    <Line
      points={pts}
      color="#22c55e"
      lineWidth={2}
      transparent
      opacity={0.6}
    />
  );
}

// Distance rings around robot
function DistanceRings() {
  const rings = [0.25, 0.6, 1, 2, 3];
  return (
    <group position={[0, 0.001, 0]}>
      {rings.map(r => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[r - 0.005, r + 0.005, 64]} />
          <meshBasicMaterial
            color={r <= 0.25 ? '#ef4444' : r <= 0.6 ? '#f59e0b' : '#374151'}
            transparent
            opacity={r <= 0.6 ? 0.4 : 0.15}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

// Main scene
function Scene({ showGrid, follow }: { showGrid: boolean; follow: boolean }) {
  const { status, client } = useRosStore();
  const robotGroupRef = useRef<THREE.Group>(null);
  const cameraTarget = useRef(new THREE.Vector3());
  const [laserData, setLaserData] = useState<Float32Array>(new Float32Array(0));
  const [laserCount, setLaserCount] = useState(0);
  const [trail, setTrail] = useState<THREE.Vector3[]>([]);
  const lastTrailTime = useRef(0);
  const controlsRef = useRef<any>(null);

  // Subscribe to data
  useEffect(() => {
    if (!client || status !== 'connected') return;

    client.subscribe('/odom', 'nav_msgs/Odometry', (msg: unknown) => {
      const odom = msg as {
        pose: { pose: { position: { x: number; y: number }; orientation: { x: number; y: number; z: number; w: number } } };
      };
      const pos = odom.pose.pose.position;
      const q = odom.pose.pose.orientation;
      const yaw = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));

      if (robotGroupRef.current) {
        robotGroupRef.current.position.lerp(new THREE.Vector3(pos.x, 0, -pos.y), 0.15);
        robotGroupRef.current.rotation.y = yaw;
      }

      cameraTarget.current.set(pos.x, 0, -pos.y);

      const now = Date.now();
      if (now - lastTrailTime.current > 500) {
        lastTrailTime.current = now;
        setTrail(prev => {
          const next = [...prev, new THREE.Vector3(pos.x, 0.01, -pos.y)];
          return next.length > 300 ? next.slice(-300) : next;
        });
      }
    });

    // Subscribe to 3D pointcloud JSON
    client.subscribe('/pointcloud_json', 'std_msgs/String', (msg: unknown) => {
      try {
        const data = JSON.parse((msg as { data: string }).data);
        if (!data.x || !data.y || !data.z) return;

        const pts: number[] = [];
        const n = data.n || data.x.length;
        for (let i = 0; i < n; i++) {
          // ROS: x=forward, y=left, z=up → Three.js: x=x, y=z(up), z=-y
          pts.push(data.x[i], data.z[i], -data.y[i]);
        }
        setLaserData(new Float32Array(pts));
        setLaserCount(n);
      } catch (e) {}
    });

    return () => {
      client.unsubscribe('/odom');
      client.unsubscribe('/pointcloud_json');
    };
  }, [client, status]);

  // Follow camera
  useFrame(() => {
    if (follow && controlsRef.current && cameraTarget.current) {
      controlsRef.current.target.lerp(cameraTarget.current, 0.05);
    }
  });

  return (
    <>
      <ambientLight intensity={0.4} />
      <directionalLight position={[5, 8, 3]} intensity={0.8} castShadow />
      <hemisphereLight args={['#b1e1ff', '#333', 0.3]} />

      {/* Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]} receiveShadow>
        <planeGeometry args={[50, 50]} />
        <meshStandardMaterial color="#1a1a2e" />
      </mesh>

      {showGrid && (
        <Grid
          position={[0, 0.002, 0]}
          args={[20, 20]}
          cellSize={0.5}
          cellThickness={0.3}
          cellColor="#2a2a3e"
          sectionSize={2}
          sectionThickness={0.6}
          sectionColor="#3a3a5e"
          fadeDistance={15}
          infiniteGrid
        />
      )}

      {/* Robot + 3D point cloud */}
      <group ref={robotGroupRef}>
        <DistanceRings />
        <RobotModel />
        <ScanDots points={laserData} />
      </group>

      {/* Trail */}
      <Trail positions={trail} />

      <OrbitControls
        ref={controlsRef}
        enablePan={true}
        enableZoom={true}
        minDistance={0.5}
        maxDistance={25}
        maxPolarAngle={Math.PI / 2.05}
      />
    </>
  );
}

export function ThreeJSViewer() {
  const { status } = useRosStore();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [followRobot, setFollowRobot] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);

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
        "border rounded-lg bg-card overflow-hidden",
        isFullscreen && "fixed inset-0 z-50 rounded-none"
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-border">
        <div className="flex items-center gap-2">
          <Rotate3D className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">3D Визуализация</h2>
          {status === 'connected' && (
            <span className="text-xs text-green-500 flex items-center gap-1">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              Live
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowGrid(!showGrid)}
            className={cn(
              "p-1.5 rounded-md transition-colors text-xs",
              showGrid ? "bg-primary/20 text-primary" : "hover:bg-accent text-muted-foreground"
            )}
            title="Сетка"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18"/></svg>
          </button>
          <button
            onClick={() => setFollowRobot(!followRobot)}
            className={cn(
              "p-1.5 rounded-md transition-colors text-xs",
              followRobot ? "bg-primary/20 text-primary" : "hover:bg-accent text-muted-foreground"
            )}
            title="Следить за роботом"
          >
            <Eye className="w-4 h-4" />
          </button>
          <button
            onClick={toggleFullscreen}
            className="p-1.5 hover:bg-accent rounded-md transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* 3D Canvas */}
      <div className={cn("relative", isFullscreen ? "h-[calc(100vh-56px)]" : "aspect-video")}>
        {status !== 'connected' ? (
          <div className="absolute inset-0 flex items-center justify-center bg-[#1a1a2e]">
            <div className="text-center">
              <Rotate3D className="w-12 h-12 text-muted-foreground mx-auto mb-2" />
              <p className="text-muted-foreground text-sm">
                Подключитесь к ROS
              </p>
            </div>
          </div>
        ) : (
          <Canvas
            camera={{ position: [2, 3, 2], fov: 50 }}
            gl={{ antialias: true, alpha: false }}
            style={{ background: '#0f0f23' }}
          >
            <Scene showGrid={showGrid} follow={followRobot} />
          </Canvas>
        )}

        <div className="absolute bottom-3 left-3 bg-black/70 text-white px-3 py-2 rounded-md text-[10px] space-y-1">
          <div className="font-bold mb-1">3D PointCloud (C32)</div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full" style={{background:'#3366cc'}} /> Ниже лидара
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full" style={{background:'#44bb44'}} /> Уровень пола
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full" style={{background:'#ddcc22'}} /> Середина
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full" style={{background:'#ee5522'}} /> Выше 0.5м
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full" style={{background:'#ee2222'}} /> Потолок
          </div>
        </div>
      </div>
    </div>
  );
}
