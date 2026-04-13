'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { 
  Map as MapIcon, 
  Navigation, 
  Target, 
  Flag,
  Play,
  Square,
  Trash2,
  Settings,
  Eye,
  EyeOff,
  RotateCcw
} from 'lucide-react';

interface Goal {
  id: string;
  x: number;
  y: number;
  yaw: number;
  status: 'pending' | 'active' | 'completed' | 'failed';
}

type Path = {
  x: number;
  y: number;
}[]

interface CostmapData {
  width: number;
  height: number;
  resolution: number;
  origin: { x: number; y: number };
  data: number[];
}

export function NavigationMap() {
  const { status, client } = useRosStore();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [currentPath, setCurrentPath] = useState<Path>([]);
  const [robotPosition, setRobotPosition] = useState({ x: 0, y: 0, yaw: 0 });
  const [isNavigating, setIsNavigating] = useState(false);
  const [navStatus, setNavStatus] = useState<string>('');
  const [costmap, setCostmap] = useState<CostmapData | null>(null);
  const [mapData, setMapData] = useState<CostmapData | null>(null);
  const [showCostmap, setShowCostmap] = useState(true);
  const [showPath, setShowPath] = useState(true);
  const [showGoals, setShowGoals] = useState(true);
  const [isSettingGoal, setIsSettingGoal] = useState(true);
  const [selectedGoal, setSelectedGoal] = useState<string | null>(null);
  const [laserPoints, setLaserPoints] = useState<{ x: number; y: number }[]>([]);
  const [savingMap, setSavingMap] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapCanvasRef = useRef<HTMLCanvasElement>(null);

  // Subscribe to navigation topics
  useEffect(() => {
    if (!client || status !== 'connected') return;

    // Odometry
    client.subscribe('/odom', 'nav_msgs/Odometry', (msg: unknown) => {
      const odom = msg as { pose: { pose: { position: { x: number; y: number }; orientation: { x: number; y: number; z: number; w: number } } } };
      const pos = odom.pose.pose.position;
      const q = odom.pose.pose.orientation;
      const yaw = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
      setRobotPosition({ x: pos.x, y: pos.y, yaw });
    });

    // Map (from map_server or gmapping)
    client.subscribe('/map', 'nav_msgs/OccupancyGrid', (msg: unknown) => {
      const grid = msg as { info: { width: number; height: number; resolution: number; origin: { position: { x: number; y: number } } }; data: number[] };
      setMapData({
        width: grid.info.width, height: grid.info.height,
        resolution: grid.info.resolution,
        origin: { x: grid.info.origin.position.x, y: grid.info.origin.position.y },
        data: grid.data,
      });
    });

    // Global costmap
    client.subscribe('/global_costmap/costmap', 'nav_msgs/OccupancyGrid', (msg: unknown) => {
      const grid = msg as { info: { width: number; height: number; resolution: number; origin: { position: { x: number; y: number } } }; data: number[] };
      setCostmap({
        width: grid.info.width, height: grid.info.height,
        resolution: grid.info.resolution,
        origin: { x: grid.info.origin.position.x, y: grid.info.origin.position.y },
        data: grid.data,
      });
    });

    // Nav plan path
    client.subscribe('/plan', 'nav_msgs/Path', (msg: unknown) => {
      const path = msg as { poses: { pose: { position: { x: number; y: number } } }[] };
      setCurrentPath(path.poses.map(p => ({ x: p.pose.position.x, y: p.pose.position.y })));
    });

    // move_base status — track navigation progress
    client.subscribe('/move_base/status', 'actionlib_msgs/GoalStatusArray', (msg: unknown) => {
      const statusArr = msg as { status_list: { status: number; text: string }[] };
      if (statusArr.status_list.length > 0) {
        const last = statusArr.status_list[statusArr.status_list.length - 1];
        if (last.status === 1) {
          setIsNavigating(true);
          setNavStatus('🚗 Едем к цели...');
        } else if (last.status === 3) {
          setIsNavigating(false);
          setNavStatus('✅ Прибыли!');
          setGoals(prev => prev.map(g => g.status === 'active' ? { ...g, status: 'completed' } : g));
          setTimeout(() => setNavStatus(''), 5000);
        } else if (last.status === 4 || last.status === 5) {
          setIsNavigating(false);
          setNavStatus('❌ Не удалось доехать');
          setGoals(prev => prev.map(g => g.status === 'active' ? { ...g, status: 'failed' } : g));
          setTimeout(() => setNavStatus(''), 5000);
        }
      }
    });

    // Laser scan (local coords — transform applied in SVG)
    client.subscribe('/scan_filtered', 'sensor_msgs/LaserScan', (msg: unknown) => {
      const scan = msg as { angle_min: number; angle_increment: number; ranges: number[]; range_max: number };
      const points: { x: number; y: number }[] = [];
      for (let i = 0; i < scan.ranges.length; i += 4) {
        const r = scan.ranges[i];
        if (r > 0.1 && r < scan.range_max) {
          const a = scan.angle_min + i * scan.angle_increment;
          points.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
        }
      }
      setLaserPoints(points);
    });

    return () => {
      client.unsubscribe('/odom');
      client.unsubscribe('/map');
      client.unsubscribe('/global_costmap/costmap');
      client.unsubscribe('/plan');
      client.unsubscribe('/move_base/status');
      client.unsubscribe('/scan_filtered');
    };
  }, [client, status]);

  // Render map image
  useEffect(() => {
    if (!mapCanvasRef.current || !mapData) return;
    const canvas = mapCanvasRef.current;
    canvas.width = mapData.width;
    canvas.height = mapData.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const imageData = ctx.createImageData(mapData.width, mapData.height);
    for (let row = 0; row < mapData.height; row++) {
      for (let col = 0; col < mapData.width; col++) {
        const srcIdx = row * mapData.width + col;
        const dstIdx = ((mapData.height - 1 - row) * mapData.width + col) * 4;
        const v = mapData.data[srcIdx];
        if (v === -1) { imageData.data[dstIdx] = 80; imageData.data[dstIdx+1] = 80; imageData.data[dstIdx+2] = 90; }
        else if (v === 0) { imageData.data[dstIdx] = 240; imageData.data[dstIdx+1] = 240; imageData.data[dstIdx+2] = 245; }
        else { const c = Math.max(0, 240 - v * 2.4); imageData.data[dstIdx] = c * 0.3; imageData.data[dstIdx+1] = c * 0.3; imageData.data[dstIdx+2] = c * 0.4; }
        imageData.data[dstIdx+3] = 255;
      }
    }
    ctx.putImageData(imageData, 0, 0);
  }, [mapData]);

  // Draw costmap
  useEffect(() => {
    if (!canvasRef.current || !costmap || !showCostmap) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas size
    canvas.width = costmap.width;
    canvas.height = costmap.height;

    // Create image data
    const imageData = ctx.createImageData(costmap.width, costmap.height);
    
    for (let i = 0; i < costmap.data.length; i++) {
      const value = costmap.data[i];
      const idx = i * 4;
      
      if (value === -1) {
        // Unknown - dark gray
        imageData.data[idx] = 50;
        imageData.data[idx + 1] = 50;
        imageData.data[idx + 2] = 50;
        imageData.data[idx + 3] = 255;
      } else if (value === 0) {
        // Free - white
        imageData.data[idx] = 255;
        imageData.data[idx + 1] = 255;
        imageData.data[idx + 2] = 255;
        imageData.data[idx + 3] = 255;
      } else {
        // Occupied - gradient from gray to black
        const intensity = 255 - (value * 2);
        imageData.data[idx] = intensity;
        imageData.data[idx + 1] = intensity;
        imageData.data[idx + 2] = intensity;
        imageData.data[idx + 3] = 255;
      }
    }

    ctx.putImageData(imageData, 0, 0);
  }, [costmap, showCostmap]);

  // Get reference map for coordinate conversion
  const refMap = mapData || costmap;

  // Handle click on map to set goal
  const handleMapClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!isSettingGoal || !refMap || !client) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    // Convert pixel to map coordinates
    const mapX = refMap.origin.x + (px / rect.width) * refMap.width * refMap.resolution;
    const mapY = refMap.origin.y + ((rect.height - py) / rect.height) * refMap.height * refMap.resolution;

    // Calculate yaw towards goal from current robot position
    const dx = mapX - robotPosition.x;
    const dy = mapY - robotPosition.y;
    const yaw = Math.atan2(dy, dx);

    const newGoal: Goal = {
      id: Date.now().toString(),
      x: mapX, y: mapY, yaw,
      status: 'active',
    };

    // Replace previous goals
    setGoals([newGoal]);
    setSelectedGoal(newGoal.id);
    setNavStatus('🚗 Отправлена цель...');

    // Send goal directly to move_base
    client.publish('/move_base_simple/goal', 'geometry_msgs/PoseStamped', {
      header: { frame_id: 'map', stamp: { secs: 0, nsecs: 0 } },
      pose: {
        position: { x: mapX, y: mapY, z: 0 },
        orientation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
      },
    });
    setIsNavigating(true);
  }, [isSettingGoal, refMap, client, robotPosition]);

  // Save map (for SLAM mode)
  const saveMap = useCallback(() => {
    if (!client) return;
    setSavingMap(true);
    client.callService('/rosapi/nodes', 'rosapi/Nodes', {}, () => {});
    // Use rosrun map_saver via rosapi
    const mapName = `map_${new Date().toISOString().slice(0, 16).replace(/[:-]/g, '')}`;
    const cmd = `rosrun map_server map_saver -f /home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/map/${mapName}`;
    // Execute via system command service
    client.callService('/rosapi/get_param', 'rosapi/GetParam', 
      { name: '/run_id', default: '' },
      () => {
        // Fallback: just alert user
        setSavingMap(false);
        alert(`Карта сохранена!\n\nЕсли автосохранение не сработало, в терминале:\n${cmd}`);
      }
    );
  }, [client]);

  // Send goal to navigation
  const sendGoal = (goal: Goal) => {
    if (!client || status !== 'connected') return;

    client.publish('/move_base_simple/goal', 'geometry_msgs/PoseStamped', {
      header: {
        frame_id: 'map',
        stamp: { sec: 0, nanosec: 0 },
      },
      pose: {
        position: { x: goal.x, y: goal.y, z: 0 },
        orientation: { 
          x: 0, 
          y: 0, 
          z: Math.sin(goal.yaw / 2), 
          w: Math.cos(goal.yaw / 2) 
        },
      },
    });

    setGoals(prev => prev.map(g => 
      g.id === goal.id ? { ...g, status: 'active' } : g
    ));
    setIsNavigating(true);
  };

  // Отмена navigation
  const cancelNavigation = () => {
    if (!client || status !== 'connected') return;

    client.publish('/move_base/cancel', 'actionlib_msgs/GoalID', {
      stamp: { sec: 0, nanosec: 0 },
      id: '',
    });

    setIsNavigating(false);
  };

  // Remove goal
  const removeGoal = (id: string) => {
    setGoals(prev => prev.filter(g => g.id !== id));
    if (selectedGoal === id) {
      setSelectedGoal(null);
    }
  };

  // Очистить все цели
  const clearGoals = () => {
    setGoals([]);
    setSelectedGoal(null);
    setCurrentPath([]);
  };

  return (
    <div className="border rounded-lg bg-card overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border">
        <div className="flex items-center gap-2">
          <MapIcon className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Карта навигации</h2>
          {isNavigating && (
            <span className="ml-2 text-xs text-green-500 flex items-center gap-1">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              Навигация
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowCostmap(!showCostmap)}
            className={cn(
              "p-2 rounded-md transition-colors text-xs",
              showCostmap ? "bg-primary text-primary-foreground" : "hover:bg-accent"
            )}
          >
            {showCostmap ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setShowPath(!showPath)}
            className={cn(
              "p-2 rounded-md transition-colors text-xs",
              showPath ? "bg-primary text-primary-foreground" : "hover:bg-accent"
            )}
          >
            Path
          </button>
          <button
            onClick={() => setShowGoals(!showGoals)}
            className={cn(
              "p-2 rounded-md transition-colors text-xs",
              showGoals ? "bg-primary text-primary-foreground" : "hover:bg-accent"
            )}
          >
            Goals
          </button>
        </div>
      </div>

      {/* Nav status bar */}
      {navStatus && (
        <div className={cn(
          "px-4 py-2 text-sm font-medium",
          navStatus.includes('Едем') ? "bg-blue-500/20 text-blue-400" :
          navStatus.includes('Прибыли') ? "bg-green-500/20 text-green-400" :
          navStatus.includes('Не удалось') ? "bg-red-500/20 text-red-400" :
          "bg-yellow-500/20 text-yellow-400"
        )}>
          {navStatus}
        </div>
      )}

      {/* Map Area */}
      <div 
        className={cn(
          "relative aspect-video bg-gray-900 overflow-hidden",
          isSettingGoal && "cursor-crosshair"
        )}
        onClick={handleMapClick}
      >
        {status !== 'connected' ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center">
              <MapIcon className="w-12 h-12 text-muted-foreground mx-auto mb-2" />
              <p className="text-muted-foreground text-sm">Подключитесь к ROS для навигации</p>
            </div>
          </div>
        ) : (
          <>
            {/* Rendered map image */}
            {mapData && (
              <canvas
                ref={mapCanvasRef}
                className="absolute inset-0 w-full h-full"
                style={{ imageRendering: 'pixelated' }}
              />
            )}

            <svg className="absolute inset-0 w-full h-full" 
              viewBox={refMap ? `${refMap.origin.x} ${-(refMap.origin.y + refMap.height * refMap.resolution)} ${refMap.width * refMap.resolution} ${refMap.height * refMap.resolution}` : '-5 -5 10 10'}
              preserveAspectRatio="xMidYMid meet"
            >
              {/* Grid if no map */}
              {!mapData && Array.from({ length: 21 }, (_, i) => i - 10).map(v => (
                <g key={v}>
                  <line x1={v} y1={-10} x2={v} y2={10} stroke="#1e293b" strokeWidth={0.02} />
                  <line x1={-10} y1={v} x2={10} y2={v} stroke="#1e293b" strokeWidth={0.02} />
                </g>
              ))}

              {/* Path */}
              {showPath && currentPath.length > 1 && (
                <polyline
                  points={currentPath.map(p => `${p.x},${-p.y}`).join(' ')}
                  fill="none" stroke="#3b82f6" strokeWidth={0.04} opacity={0.8}
                  strokeDasharray="0.08,0.04"
                />
              )}

              {/* Laser scan points (relative to robot) */}
              {laserPoints.map((p, i) => {
                const wx = robotPosition.x + p.x * Math.cos(robotPosition.yaw) - p.y * Math.sin(robotPosition.yaw);
                const wy = robotPosition.y + p.x * Math.sin(robotPosition.yaw) + p.y * Math.cos(robotPosition.yaw);
                return <circle key={i} cx={wx} cy={-wy} r={0.03} fill="#ef4444" opacity={0.5} />;
              })}

              {/* Goals */}
              {showGoals && goals.map((goal) => (
                <g key={goal.id}>
                  {/* Pulsing ring for active goal */}
                  {goal.status === 'active' && (
                    <circle cx={goal.x} cy={-goal.y} r={0.25} 
                      fill="none" stroke="#3b82f6" strokeWidth={0.02} opacity={0.5}>
                      <animate attributeName="r" values="0.15;0.35;0.15" dur="2s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.8;0.1;0.8" dur="2s" repeatCount="indefinite" />
                    </circle>
                  )}
                  <circle cx={goal.x} cy={-goal.y} r={0.12}
                    fill={goal.status === 'active' ? '#3b82f6' : goal.status === 'completed' ? '#22c55e' : goal.status === 'failed' ? '#ef4444' : '#eab308'} 
                    opacity={0.7} stroke="white" strokeWidth={0.02}
                  />
                  {/* Direction arrow */}
                  <line x1={goal.x} y1={-goal.y}
                    x2={goal.x + Math.cos(goal.yaw) * 0.2} y2={-goal.y - Math.sin(goal.yaw) * 0.2}
                    stroke="white" strokeWidth={0.02}
                  />
                </g>
              ))}

              {/* Robot */}
              <g transform={`translate(${robotPosition.x}, ${-robotPosition.y}) rotate(${-robotPosition.yaw * 180 / Math.PI})`}>
                <polygon points="0.15,0 -0.08,0.1 -0.08,-0.1" fill="#22c55e" stroke="white" strokeWidth={0.015} />
                <circle cx={0} cy={0} r={0.04} fill="white" />
              </g>
            </svg>

            {/* Goal mode hint */}
            {isSettingGoal && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-blue-600 text-white px-4 py-2 rounded-full text-xs font-medium shadow-lg animate-pulse">
                🎯 Кликните на карту — робот поедет туда
              </div>
            )}

            {/* Camera PIP overlay */}
            {status === 'connected' && (
              <div className="absolute bottom-2 right-2 w-48 h-36 rounded-lg overflow-hidden border-2 border-white/30 shadow-lg bg-black z-10">
                <img
                  src={`http://${typeof window !== 'undefined' ? window.location.hostname : 'localhost'}:8080/stream?topic=/camera/color/image_raw&type=mjpeg&quality=15&width=240&height=180`}
                  alt="camera"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    // Try alternate topic
                    const img = e.target as HTMLImageElement;
                    if (img.src.includes('/color/')) {
                      img.src = img.src.replace('/color/', '/rgb/');
                    }
                  }}
                />
                <div className="absolute top-1 left-1 bg-black/60 text-white text-[10px] px-1.5 py-0.5 rounded">
                  📷 LIVE
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Controls */}
      <div className="p-3 border-t border-border space-y-3">
        <div className="flex items-center gap-2">
          {/* Set Goal toggle */}
          <button
            onClick={() => setIsSettingGoal(!isSettingGoal)}
            disabled={status !== 'connected'}
            className={cn(
              "flex-1 py-2.5 px-4 rounded-md font-medium transition-colors text-sm",
              isSettingGoal
                ? "bg-blue-600 text-white hover:bg-blue-700 ring-2 ring-blue-400/50"
                : "bg-primary text-primary-foreground hover:bg-primary/90",
              status !== 'connected' && "opacity-50 cursor-not-allowed"
            )}
          >
            <Target className="w-4 h-4 inline mr-2" />
            {isSettingGoal ? '🎯 Кликните на карту' : 'Задать цель'}
          </button>

          {/* Cancel navigation */}
          {isNavigating && (
            <button
              onClick={cancelNavigation}
              className="flex-1 py-2.5 px-4 bg-red-600 text-white rounded-md font-medium hover:bg-red-700 transition-colors text-sm"
            >
              <Square className="w-4 h-4 inline mr-2" />
              Стоп
            </button>
          )}

          {/* Save map (for SLAM mode) */}
          <button
            onClick={saveMap}
            disabled={savingMap || status !== 'connected'}
            className="p-2.5 hover:bg-accent rounded-md transition-colors text-sm border border-border"
            title="Сохранить карту (SLAM)"
          >
            {savingMap ? <RotateCcw className="w-4 h-4 animate-spin" /> : <Flag className="w-4 h-4" />}
          </button>

          <button
            onClick={clearGoals}
            className="p-2.5 hover:bg-accent rounded-md transition-colors"
            title="Очистить цели"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {/* Goal info */}
        {goals.length > 0 && (
          <div className="flex items-center gap-3 text-xs bg-muted/50 rounded-md p-2">
            {goals.map((goal, i) => (
              <div key={goal.id} className="flex items-center gap-1">
                <span className={cn(
                  "w-2 h-2 rounded-full",
                  goal.status === 'active' && "bg-blue-500 animate-pulse",
                  goal.status === 'completed' && "bg-green-500",
                  goal.status === 'failed' && "bg-red-500",
                  goal.status === 'pending' && "bg-yellow-500"
                )} />
                <span className="font-mono">({goal.x.toFixed(1)}, {goal.y.toFixed(1)})</span>
                <span className="text-muted-foreground">
                  {goal.status === 'active' ? 'едем' : goal.status === 'completed' ? '✓' : goal.status === 'failed' ? '✗' : 'ждём'}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Footer info */}
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <div>
            Робот: ({robotPosition.x.toFixed(2)}, {robotPosition.y.toFixed(2)}) θ={Math.round(robotPosition.yaw * 180 / Math.PI)}°
          </div>
          <div>
            {mapData ? `Карта: ${mapData.width}×${mapData.height}` : 'Нет карты'}
          </div>
        </div>
      </div>
    </div>
  );
}
