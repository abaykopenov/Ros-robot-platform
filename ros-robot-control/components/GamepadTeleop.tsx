'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRosStore } from '@/store/ros-store';
import type { ActiveController } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { Gamepad2, AlertCircle, CheckCircle } from 'lucide-react';

const CONTROLLER_ID: ActiveController = 'gamepad';

interface GamepadState {
  connected: boolean;
  id: string | null;
  timestamp: number;
}

export function GamepadTeleop() {
  const { status, activeController, eStopActive, requestControl, releaseControl, publishVelocity: storePublish } = useRosStore();
  const [gamepadState, setGamepadState] = useState<GamepadState>({
    connected: false,
    id: null,
    timestamp: 0,
  });
  const [isActive, setIsActive] = useState(false);
  const [linearSpeed, setLinearSpeed] = useState(0.5);
  const [angularSpeed, setAngularSpeed] = useState(1.0);
  const [deadzone, setDeadzone] = useState(0.15);
  const [vibrationEnabled, setVibrationEnabled] = useState(true);
  const animationFrameRef = useRef<number>();

  // Publish velocity through multiplexer
  const publishVelocity = useCallback((linear: number, angular: number) => {
    storePublish(CONTROLLER_ID, linear, angular);
  }, [storePublish]);

  // Handle gamepad input
  const handleGamepadInput = useCallback(() => {
    if (!isActive || !navigator.getGamepads) return;

    const gamepads = navigator.getGamepads();
    const gamepad = gamepads[0];

    if (!gamepad) {
      if (gamepadState.connected) {
        setGamepadState({ connected: false, id: null, timestamp: 0 });
      }
      return;
    }

    if (!gamepadState.connected) {
      setGamepadState({
        connected: true,
        id: gamepad.id,
        timestamp: Date.now(),
      });
    }

    let linear = -gamepad.axes[1];
    let angular = -gamepad.axes[2];

    if (Math.abs(linear) < deadzone) linear = 0;
    if (Math.abs(angular) < deadzone) angular = 0;

    linear *= linearSpeed;
    angular *= angularSpeed;

    publishVelocity(linear, angular);
  }, [isActive, gamepadState.connected, linearSpeed, angularSpeed, deadzone, publishVelocity]);

  // Gamepad connection event handlers
  useEffect(() => {
    const handleGamepadConnected = (e: GamepadEvent) => {
      console.log('Gamepad connected:', e.gamepad.id);
      setGamepadState({
        connected: true,
        id: e.gamepad.id,
        timestamp: Date.now(),
      });
    };

    const handleGamepadDisconnected = (e: GamepadEvent) => {
      console.log('Gamepad disconnected:', e.gamepad.id);
      setGamepadState({ connected: false, id: null, timestamp: 0 });
      setIsActive(false);
    };

    window.addEventListener('gamepadconnected', handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', handleGamepadDisconnected);

    // Check for already connected gamepads
    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    if (gamepads[0]) {
      setGamepadState({
        connected: true,
        id: gamepads[0].id,
        timestamp: Date.now(),
      });
    }

    return () => {
      window.removeEventListener('gamepadconnected', handleGamepadConnected);
      window.removeEventListener('gamepaddisconnected', handleGamepadDisconnected);
    };
  }, []);

  // Animation loop for gamepad input
  useEffect(() => {
    if (isActive) {
      const animate = () => {
        handleGamepadInput();
        animationFrameRef.current = requestAnimationFrame(animate);
      };
      animationFrameRef.current = requestAnimationFrame(animate);
    }

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      // Stop robot when deactivating
      storePublish(CONTROLLER_ID, 0, 0);
    };
  }, [isActive, handleGamepadInput, publishVelocity]);

  const toggleActive = () => {
    if (isActive) {
      storePublish(CONTROLLER_ID, 0, 0);
      releaseControl(CONTROLLER_ID);
      setIsActive(false);
    } else {
      const granted = requestControl(CONTROLLER_ID);
      if (granted) {
        setIsActive(true);
      }
    }
  };

  return (
    <div className="border rounded-lg bg-card p-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Gamepad2 className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Управление геймпадом</h2>
        </div>

        {gamepadState.connected && (
          <span className="text-xs text-green-500 flex items-center gap-1">
            <CheckCircle className="w-3 h-3" />
            Connected
          </span>
        )}
      </div>

      {status !== 'connected' ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          Connect to ROS to use gamepad control
        </div>
      ) : !gamepadState.connected ? (
        <div className="text-center py-6">
          <Gamepad2 className="w-12 h-12 text-muted-foreground mx-auto mb-2" />
          <p className="text-muted-foreground text-sm">
            Геймпад не найден
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Connect a gamepad and press any button
          </p>
          <div className="mt-3 flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <AlertCircle className="w-3 h-3" />
            <span>Supported: Xbox, PlayStation, generic USB</span>
          </div>
        </div>
      ) : (
        <>
          {/* Controls */}
          <div className="mb-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-20">Linear:</span>
              <input
                type="range"
                min="0.1"
                max="1.0"
                step="0.1"
                value={linearSpeed}
                onChange={(e) => setLinearSpeed(parseFloat(e.target.value))}
                className="flex-1 h-1 bg-muted rounded-lg appearance-none cursor-pointer"
              />
              <span className="text-xs font-mono w-12 text-right">{linearSpeed.toFixed(1)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-20">Angular:</span>
              <input
                type="range"
                min="0.1"
                max="2.0"
                step="0.1"
                value={angularSpeed}
                onChange={(e) => setAngularSpeed(parseFloat(e.target.value))}
                className="flex-1 h-1 bg-muted rounded-lg appearance-none cursor-pointer"
              />
              <span className="text-xs font-mono w-12 text-right">{angularSpeed.toFixed(1)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-20">Мёртвая зона:</span>
              <input
                type="range"
                min="0.05"
                max="0.3"
                step="0.05"
                value={deadzone}
                onChange={(e) => setDeadzone(parseFloat(e.target.value))}
                className="flex-1 h-1 bg-muted rounded-lg appearance-none cursor-pointer"
              />
              <span className="text-xs font-mono w-12 text-right">{(deadzone * 100).toFixed(0)}%</span>
            </div>
          </div>

          {/* Gamepad Info */}
          <div className="bg-muted/50 rounded-lg p-3 mb-4">
            <div className="text-xs text-muted-foreground mb-1">Detected Gamepad</div>
            <div className="text-sm font-medium truncate">{gamepadState.id || 'Unknown'}</div>
          </div>

          {/* Activate Button */}
          <button
            onClick={toggleActive}
            className={cn(
              "w-full py-3 rounded-lg font-medium transition-all",
              isActive
                ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                : "bg-primary text-primary-foreground hover:bg-primary/90"
            )}
          >
            {isActive ? 'Deactivate Gamepad' : 'Activate Gamepad'}
          </button>

          {/* Instructions */}
          <div className="mt-4 text-xs text-muted-foreground space-y-1">
            <p>• <strong>Левый стик</strong> - Вперёд/Назад</p>
            <p>• <strong>Правый стик</strong> - Поворот</p>
            <p>• Мёртвая зона предотвращает дрифт</p>
          </div>

          {/* Status */}
          {isActive && (
            <div className="mt-4 p-2 bg-primary/10 border border-primary/20 rounded-md">
              <div className="flex items-center gap-2 text-sm text-primary">
                <Gamepad2 className="w-4 h-4 animate-pulse" />
                <span>Gamepad control active - use sticks to drive</span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
