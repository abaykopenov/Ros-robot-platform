'use client';

import { useRef, useMemo, useState, useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
import * as THREE from 'three';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { 
  Box, 
  Layers, 
  Settings, 
  Eye, 
  EyeOff,
  Rotate3D,
  Maximize2,
  Minimize2
} from 'lucide-react';

interface PointCloudData {
  points: Float32Array;
  colors: Float32Array;
  count: number;
}

// Облако точек Component
function PointCloudVisualization({ 
  points, 
  colors, 
  decimation = 1 
}: { 
  points: Float32Array; 
  colors: Float32Array;
  decimation: number;
}) {
  const meshRef = useRef<THREE.Points>(null);
  
  const geometry = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    
    // Apply decimation (skip points)
    const decimatedCount = Math.floor(points.length / 3 / decimation);
    const decimatedPoints = new Float32Array(decimatedCount * 3);
    const decimatedColors = new Float32Array(decimatedCount * 3);
    
    for (let i = 0; i < decimatedCount; i++) {
      const srcIdx = i * decimation * 3;
      decimatedPoints[i * 3] = points[srcIdx];
      decimatedPoints[i * 3 + 1] = points[srcIdx + 1];
      decimatedPoints[i * 3 + 2] = points[srcIdx + 2];
      
      decimatedColors[i * 3] = colors[srcIdx];
      decimatedColors[i * 3 + 1] = colors[srcIdx + 1];
      decimatedColors[i * 3 + 2] = colors[srcIdx + 2];
    }
    
    geometry.setAttribute('position', new THREE.BufferAttribute(decimatedPoints, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(decimatedColors, 3));
    
    return geometry;
  }, [points, colors, decimation]);

  const material = useMemo(() => {
    return new THREE.PointsMaterial({
      size: 0.02,
      vertexColors: true,
      sizeAttenuation: true,
    });
  }, []);

  return (
    <points ref={meshRef} geometry={geometry} material={material} />
  );
}

// Scene Component
function Scene({ 
  pointCloud, 
  showPointCloud, 
  showGrid, 
  decimation 
}: { 
  pointCloud: PointCloudData | null;
  showPointCloud: boolean;
  showGrid: boolean;
  decimation: number;
}) {
  return (
    <>
      {/* Lighting */}
      <ambientLight intensity={0.5} />
      <directionalLight position={[10, 10, 5]} intensity={1} />

      {/* Grid */}
      {showGrid && (
        <Grid
          position={[0, 0, 0]}
          args={[20, 20]}
          cellSize={0.5}
          cellThickness={0.5}
          cellColor="#6b7280"
          sectionSize={2}
          sectionThickness={1}
          sectionColor="#374151"
          fadeDistance={25}
          fadeStrength={1}
          infiniteGrid
        />
      )}

      {/* Облако точек */}
      {showPointCloud && pointCloud && (
        <PointCloudVisualization 
          points={pointCloud.points} 
          colors={pointCloud.colors}
          decimation={decimation}
        />
      )}

      {/* Coordinate Frame */}
      <axesHelper args={[1]} />

      {/* Camera Controls */}
      <OrbitControls
        enablePan={true}
        enableZoom={true}
        enableRotate={true}
        minDistance={0.5}
        maxDistance={50}
      />
    </>
  );
}

export function PointCloud3D() {
  const { status, client } = useRosStore();
  const [pointCloud, setPointCloud] = useState<PointCloudData | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showPointCloud, setShowPointCloud] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [decimation, setDecimation] = useState(2);
  const [colorMode, setColorMode] = useState<'height' | 'intensity' | 'rgb'>('height');
  const [pointCount, setPointCount] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // Subscribe to point cloud topic
  useEffect(() => {
    if (!client || status !== 'connected') {
      setIsSubscribed(false);
      return;
    }

    // For demo, generate synthetic point cloud
    const interval = setInterval(() => {
      const numPoints = 10000;
      const points = new Float32Array(numPoints * 3);
      const colors = new Float32Array(numPoints * 3);
      
      for (let i = 0; i < numPoints; i++) {
        // Generate points in a sphere around robot
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const r = 2 + Math.random() * 3;
        
        points[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        points[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        points[i * 3 + 2] = r * Math.cos(phi);
        
        // Color based on height
        if (colorMode === 'height') {
          const normalizedHeight = (points[i * 3 + 2] + 2) / 4;
          colors[i * 3] = normalizedHeight;
          colors[i * 3 + 1] = 1 - normalizedHeight;
          colors[i * 3 + 2] = 0.5;
        } else if (colorMode === 'intensity') {
          const intensity = Math.random();
          colors[i * 3] = intensity;
          colors[i * 3 + 1] = intensity;
          colors[i * 3 + 2] = intensity;
        } else {
          colors[i * 3] = Math.random();
          colors[i * 3 + 1] = Math.random();
          colors[i * 3 + 2] = Math.random();
        }
      }
      
      setPointCloud({ points, colors, count: numPoints });
      setPointCount(numPoints);
    }, 200);

    setIsSubscribed(true);

    return () => {
      clearInterval(interval);
      setIsSubscribed(false);
    };
  }, [client, status, colorMode]);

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
      <div className="flex items-center justify-between p-4 border-b border-border">
        <div className="flex items-center gap-2">
          <Box className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">3D Облако точек</h2>
          {isSubscribed && pointCloud && (
            <span className="ml-auto text-xs text-green-500 flex items-center gap-1">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              {(pointCount / decimation).toLocaleString()} points
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowPointCloud(!showPointCloud)}
            className={cn(
              "p-2 rounded-md transition-colors",
              showPointCloud ? "bg-primary text-primary-foreground" : "hover:bg-accent"
            )}
            title={showPointCloud ? 'Hide Облако точек' : 'Show Облако точек'}
          >
            {showPointCloud ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </button>

          <button
            onClick={() => setShowGrid(!showGrid)}
            className={cn(
              "p-2 rounded-md transition-colors",
              showGrid ? "bg-primary text-primary-foreground" : "hover:bg-accent"
            )}
            title={showGrid ? 'Hide Grid' : 'Show Grid'}
          >
            <Layers className="w-4 h-4" />
          </button>

          <button
            onClick={toggleFullscreen}
            className="p-2 hover:bg-accent rounded-md transition-colors"
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Settings */}
      <div className="p-3 border-b border-border bg-muted/30 flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Прореживание:</span>
          <select
            value={decimation}
            onChange={(e) => setDecimation(parseInt(e.target.value))}
            className="px-2 py-1 bg-background border rounded text-sm"
          >
            <option value={1}>1:1 (All points)</option>
            <option value={2}>1:2 (50%)</option>
            <option value={4}>1:4 (25%)</option>
            <option value={10}>1:10 (10%)</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Цвет:</span>
          <select
            value={colorMode}
            onChange={(e) => setColorMode(e.target.value as 'height' | 'intensity' | 'rgb')}
            className="px-2 py-1 bg-background border rounded text-sm"
          >
            <option value="height">By Height</option>
            <option value="intensity">By Intensity</option>
            <option value="rgb">RGB</option>
          </select>
        </div>

        {pointCloud && (
          <div className="text-xs text-muted-foreground">
            Точки: {(pointCloud.count / decimation).toLocaleString()} / {pointCloud.count.toLocaleString()}
          </div>
        )}
      </div>

      {/* 3D Canvas */}
      <div className={cn("relative", isFullscreen ? "h-[calc(100vh-140px)]" : "aspect-video")}>
        {status !== 'connected' ? (
          <div className="absolute inset-0 flex items-center justify-center bg-muted">
            <div className="text-center">
              <Box className="w-12 h-12 text-muted-foreground mx-auto mb-2" />
              <p className="text-muted-foreground text-sm">
                Подключитесь к ROS для облака точек
              </p>
            </div>
          </div>
        ) : !pointCloud ? (
          <div className="absolute inset-0 flex items-center justify-center bg-muted">
            <div className="text-center">
              <Rotate3D className="w-12 h-12 text-muted-foreground mx-auto mb-2 animate-spin" />
              <p className="text-muted-foreground text-sm">
                Ожидание облака точек data...
              </p>
            </div>
          </div>
        ) : (
          <Canvas
            camera={{ position: [5, 5, 5], fov: 60 }}
            gl={{ antialias: true, alpha: false }}
            style={{ background: '#111827' }}
          >
            <Scene 
              pointCloud={pointCloud}
              showPointCloud={showPointCloud}
              showGrid={showGrid}
              decimation={decimation}
            />
          </Canvas>
        )}

        {/* Info Overlay */}
        <div className="absolute bottom-4 left-4 bg-black/70 text-white px-3 py-2 rounded-md text-xs">
          <div>3D облако точек</div>
          <div className="text-muted-foreground">
            {colorMode} coloring • {decimation}:1 decimation
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
        <div>
          Topic: <span className="font-mono">/velodyne_points</span> or <span className="font-mono">/camera/depth/color/points</span>
        </div>
        <div>
          Format: sensor_msgs/PointCloud2
        </div>
      </div>
    </div>
  );
}
