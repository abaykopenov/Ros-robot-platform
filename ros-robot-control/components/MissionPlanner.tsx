'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { 
  Route, 
  Plus, 
  Trash2, 
  Play, 
  Square,
  Save,
  FolderOpen,
  ChevronUp,
  ChevronDown,
  MapPin,
  Flag
} from 'lucide-react';

interface Waypoint {
  id: string;
  x: number;
  y: number;
  yaw: number;
  action: 'move' | 'wait' | 'photo' | 'scan';
  waitTime?: number;
}

interface Mission {
  id: string;
  name: string;
  waypoints: Waypoint[];
  createdAt: Date;
  status: 'draft' | 'ready' | 'running' | 'completed' | 'paused';
}

export function MissionPlanner() {
  const { status, client } = useRosStore();
  const [missions, setMissions] = useState<Mission[]>([]);
  const [currentMission, setCurrentMission] = useState<Mission | null>(null);
  const [selectedWaypoint, setSelectedWaypoint] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [currentWaypointIndex, setCurrentWaypointIndex] = useState(0);
  const [showNewMission, setShowNewMission] = useState(false);
  const [newMissionName, setNewMissionName] = useState('');

  // Load missions from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('missions');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setMissions(parsed.map((m: any) => ({ ...m, createdAt: new Date(m.createdAt) })));
      } catch (e) {
        console.error('Failed to load missions', e);
      }
    }
  }, []);

  // Save missions to localStorage
  useEffect(() => {
    localStorage.setItem('missions', JSON.stringify(missions));
  }, [missions]);

  // Send waypoint to navigation
  const sendWaypoint = useCallback((waypoint: Waypoint) => {
    if (!client || status !== 'connected') return;

    client.publish('/move_base_simple/goal', 'geometry_msgs/PoseStamped', {
      header: {
        seq: 0,
        frame_id: 'map',
        stamp: { secs: 0, nsecs: 0 },
      },
      pose: {
        position: { x: waypoint.x, y: waypoint.y, z: 0 },
        orientation: {
          x: 0,
          y: 0,
          z: Math.sin(waypoint.yaw / 2),
          w: Math.cos(waypoint.yaw / 2),
        },
      },
    });
  }, [client, status]);


  // Subscribe to move_base status
  useEffect(() => {
    if (!client || !isRunning) return;

    const listener = client.subscribe('/move_base/status', 'actionlib_msgs/GoalStatusArray', (msg: any) => {
      if (msg.status_list.length > 0) {
        const lastStatus = msg.status_list[msg.status_list.length - 1].status;
        // 3 = SUCCEEDED
        if (lastStatus === 3) {
          if (currentMission && currentWaypointIndex < currentMission.waypoints.length - 1) {
            const nextIndex = currentWaypointIndex + 1;
            setCurrentWaypointIndex(nextIndex);
            sendWaypoint(currentMission.waypoints[nextIndex]);
          } else {
            setIsRunning(false);
            setCurrentWaypointIndex(0);
          }
        }
      }
    });

    return () => listener.unsubscribe();
  }, [client, isRunning, currentMission, currentWaypointIndex, sendWaypoint]);

  // Add waypoint to current mission
  const addWaypoint = () => {
    if (!currentMission) return;

    const newWaypoint: Waypoint = {
      id: Date.now().toString(),
      x: 0,
      y: 0,
      yaw: 0,
      action: 'move',
    };

    setCurrentMission({
      ...currentMission,
      waypoints: [...currentMission.waypoints, newWaypoint],
    });
  };

  // Remove waypoint
  const removeWaypoint = (waypointId: string) => {
    if (!currentMission) return;

    setCurrentMission({
      ...currentMission,
      waypoints: currentMission.waypoints.filter(w => w.id !== waypointId),
    });
  };

  // Update waypoint
  const updateWaypoint = (waypointId: string, updates: Partial<Waypoint>) => {
    if (!currentMission) return;

    setCurrentMission({
      ...currentMission,
      waypoints: currentMission.waypoints.map(w =>
        w.id === waypointId ? { ...w, ...updates } : w
      ),
    });
  };

  // Move waypoint up/down
  const moveWaypoint = (index: number, direction: 'up' | 'down') => {
    if (!currentMission) return;

    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= currentMission.waypoints.length) return;

    const waypoints = [...currentMission.waypoints];
    [waypoints[index], waypoints[newIndex]] = [waypoints[newIndex], waypoints[index]];

    setCurrentMission({ ...currentMission, waypoints });
  };

  // Create new mission
  const createMission = () => {
    if (!newMissionName.trim()) return;

    const newMission: Mission = {
      id: Date.now().toString(),
      name: newMissionName,
      waypoints: [],
      createdAt: new Date(),
      status: 'draft',
    };

    setMissions(prev => [...prev, newMission]);
    setCurrentMission(newMission);
    setNewMissionName('');
    setShowNewMission(false);
  };

  // Save current mission
  const saveMission = () => {
    if (!currentMission) return;

    setMissions(prev =>
      prev.map(m =>
        m.id === currentMission.id ? { ...currentMission, status: 'ready' as const } : m
      )
    );
  };

  // Delete mission
  const deleteMission = (missionId: string) => {
    setMissions(prev => prev.filter(m => m.id !== missionId));
    if (currentMission?.id === missionId) {
      setCurrentMission(null);
    }
  };

  // Start mission
  const startMission = () => {
    if (!currentMission || currentMission.waypoints.length === 0 || status !== 'connected') return;

    setIsRunning(true);
    setCurrentWaypointIndex(0);

    // Send first waypoint
    sendWaypoint(currentMission.waypoints[0]);
  };


  // Stop mission — cancel active navigation
  const stopMission = () => {
    if (client && status === 'connected') {
      // Cancel the active move_base goal
      client.publish('/move_base/cancel', 'actionlib_msgs/GoalID', {
        stamp: { secs: 0, nsecs: 0 },
        id: '',
      });
    }
    setIsRunning(false);
    setCurrentWaypointIndex(0);
  };

  return (
    <div className="border rounded-lg bg-card p-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Route className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Планировщик миссий</h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowNewMission(!showNewMission)}
            className="p-2 hover:bg-accent rounded-md transition-colors"
            title="New Mission"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {status !== 'connected' ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          Connect to ROS to plan missions
        </div>
      ) : (
        <>
          {/* New Mission Form */}
          {showNewMission && (
            <div className="bg-muted/50 rounded-lg p-3 mb-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Mission name..."
                  value={newMissionName}
                  onChange={(e) => setNewMissionName(e.target.value)}
                  className="flex-1 px-3 py-2 bg-background border rounded-md text-sm"
                />
                <button
                  onClick={createMission}
                  className="px-3 py-2 bg-primary text-primary-foreground rounded-md text-sm hover:bg-primary/90"
                >
                  Create
                </button>
              </div>
            </div>
          )}

          {/* Миссии List */}
          <div className="mb-4">
            <div className="text-xs text-muted-foreground mb-2">Миссии ({missions.length})</div>
            <div className="flex flex-wrap gap-2">
              {missions.map((mission) => (
                <button
                  key={mission.id}
                  onClick={() => setCurrentMission(mission)}
                  className={cn(
                    "px-3 py-1.5 rounded-md text-sm transition-colors flex items-center gap-1",
                    currentMission?.id === mission.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted hover:bg-accent"
                  )}
                >
                  <Route className="w-3 h-3" />
                  {mission.name}
                  <span className={cn(
                    "ml-1 text-xs",
                    mission.status === 'ready' && "text-green-500",
                    mission.status === 'running' && "text-blue-500",
                    mission.status === 'completed' && "text-gray-500"
                  )}>
                    ({mission.waypoints.length})
                  </span>
                </button>
              ))}
            </div>
          </div>

          {currentMission && (
            <>
              {/* Mission Controls */}
              <div className="flex items-center gap-2 mb-4">
                {isRunning ? (
                  <button
                    onClick={stopMission}
                    className="flex-1 py-2 px-4 bg-red-500 text-white rounded-md font-medium hover:bg-red-600 transition-colors flex items-center justify-center gap-2"
                  >
                    <Square className="w-4 h-4" />
                    Stop Mission
                  </button>
                ) : (
                  <button
                    onClick={startMission}
                    disabled={currentMission.waypoints.length === 0}
                    className="flex-1 py-2 px-4 bg-primary text-primary-foreground rounded-md font-medium hover:bg-primary/90 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <Play className="w-4 h-4" />
                    Start Mission
                  </button>
                )}

                <button
                  onClick={saveMission}
                  className="p-2 bg-muted hover:bg-accent rounded-md transition-colors"
                  title="Save Mission"
                >
                  <Save className="w-4 h-4" />
                </button>

                <button
                  onClick={() => deleteMission(currentMission.id)}
                  className="p-2 text-destructive hover:bg-destructive/10 rounded-md transition-colors"
                  title="Delete Mission"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Progress */}
              {isRunning && (
                <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-3 mb-4">
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="text-blue-500">Mission Running</span>
                    <span className="text-muted-foreground">
                      {currentWaypointIndex + 1} / {currentMission.waypoints.length}
                    </span>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all"
                      style={{
                        width: `${((currentWaypointIndex + 1) / currentMission.waypoints.length) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Waypoints List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">
                    Waypoints ({currentMission.waypoints.length})
                  </span>
                  <button
                    onClick={addWaypoint}
                    className="text-xs text-primary hover:underline"
                  >
                    + Add Waypoint
                  </button>
                </div>

                {currentMission.waypoints.length === 0 ? (
                  <div className="text-center py-4 text-muted-foreground text-sm">
                    No waypoints. Click &quot;Add Waypoint&quot; to start planning.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {currentMission.waypoints.map((waypoint, index) => (
                      <div
                        key={waypoint.id}
                        className={cn(
                          "border rounded-lg p-3 transition-colors",
                          selectedWaypoint === waypoint.id && "ring-1 ring-primary",
                          isRunning && currentWaypointIndex === index && "bg-blue-500/10 border-blue-500/30"
                        )}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-2">
                            <span className="w-6 h-6 bg-muted rounded-full flex items-center justify-center text-xs font-medium">
                              {index + 1}
                            </span>
                            <MapPin className="w-4 h-4 text-muted-foreground" />
                            {isRunning && currentWaypointIndex === index && (
                              <span className="text-xs text-blue-500 animate-pulse">Active</span>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => moveWaypoint(index, 'up')}
                              disabled={index === 0}
                              className="p-1 hover:bg-accent rounded disabled:opacity-30"
                            >
                              <ChevronUp className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => moveWaypoint(index, 'down')}
                              disabled={index === currentMission.waypoints.length - 1}
                              className="p-1 hover:bg-accent rounded disabled:opacity-30"
                            >
                              <ChevronDown className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => removeWaypoint(waypoint.id)}
                              className="p-1 text-destructive hover:bg-destructive/10 rounded"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {/* Waypoint Coordinates */}
                        <div className="grid grid-cols-3 gap-2 mb-2">
                          <div>
                            <label className="text-xs text-muted-foreground block mb-1">X</label>
                            <input
                              type="number"
                              step="0.1"
                              value={waypoint.x}
                              onChange={(e) => updateWaypoint(waypoint.id, { x: parseFloat(e.target.value) })}
                              className="w-full px-2 py-1 bg-background border rounded text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-muted-foreground block mb-1">Y</label>
                            <input
                              type="number"
                              step="0.1"
                              value={waypoint.y}
                              onChange={(e) => updateWaypoint(waypoint.id, { y: parseFloat(e.target.value) })}
                              className="w-full px-2 py-1 bg-background border rounded text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-muted-foreground block mb-1">Yaw</label>
                            <input
                              type="number"
                              step="0.1"
                              value={waypoint.yaw}
                              onChange={(e) => updateWaypoint(waypoint.id, { yaw: parseFloat(e.target.value) })}
                              className="w-full px-2 py-1 bg-background border rounded text-sm"
                            />
                          </div>
                        </div>

                        {/* Action */}
                        <div>
                          <label className="text-xs text-muted-foreground block mb-1">Action</label>
                          <select
                            value={waypoint.action}
                            onChange={(e) => updateWaypoint(waypoint.id, { action: e.target.value as Waypoint['action'] })}
                            className="w-full px-2 py-1 bg-background border rounded text-sm"
                          >
                            <option value="move">Move</option>
                            <option value="wait">Wait</option>
                            <option value="photo">Take Photo</option>
                            <option value="scan">Scan</option>
                          </select>
                        </div>

                        {waypoint.action === 'wait' && (
                          <div className="mt-2">
                            <label className="text-xs text-muted-foreground block mb-1">Wait Time (s)</label>
                            <input
                              type="number"
                              value={waypoint.waitTime || 5}
                              onChange={(e) => updateWaypoint(waypoint.id, { waitTime: parseInt(e.target.value) })}
                              className="w-full px-2 py-1 bg-background border rounded text-sm"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
