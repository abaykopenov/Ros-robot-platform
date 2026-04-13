'use client';

import { useEffect, useCallback, useState } from 'react';
import { useRosStore } from '@/store/ros-store';
import type { ActiveController } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { 
  ArrowUp, 
  ArrowDown, 
  ArrowLeft, 
  ArrowRight,
  CircleStop,
  RotateCcw,
  Command
} from 'lucide-react';

interface KeyState {
  w: boolean;
  a: boolean;
  s: boolean;
  d: boolean;
  space: boolean;
}

const CONTROLLER_ID: ActiveController = 'keyboard';

export function KeyboardTeleop() {
  const { status, activeController, eStopActive, requestControl, releaseControl, publishVelocity: storePublish } = useRosStore();
  const [keyState, setKeyState] = useState<KeyState>({
    w: false,
    a: false,
    s: false,
    d: false,
    space: false,
  });
  const [isActive, setIsActive] = useState(false);
  const [linearSpeed, setLinearSpeed] = useState(0.2);
  const [angularSpeed, setAngularSpeed] = useState(0.5);

  const isOwner = activeController === CONTROLLER_ID;

  // Publish velocity command through multiplexer
  const publishVelocity = useCallback((linear: number, angular: number) => {
    storePublish(CONTROLLER_ID, linear, angular);
  }, [storePublish]);

  // Handle key events
  useEffect(() => {
    if (!isActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      
      if (['w', 'a', 's', 'd', ' '].includes(key)) {
        e.preventDefault();
        
        setKeyState(prev => {
          const newState = { ...prev };
          if (key === ' ') newState.space = true;
          else if (key in newState) newState[key as keyof KeyState] = true;
          return newState;
        });
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      
      if (['w', 'a', 's', 'd', ' '].includes(key)) {
        setKeyState(prev => {
          const newState = { ...prev };
          if (key === ' ') newState.space = false;
          else if (key in newState) newState[key as keyof KeyState] = false;
          return newState;
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      // Stop robot when component unmounts or deactivated
      storePublish(CONTROLLER_ID, 0, 0);
    };
  }, [isActive, storePublish]);

  // Calculate and publish velocity based on key state
  useEffect(() => {
    if (!isActive || status !== 'connected') {
      storePublish(CONTROLLER_ID, 0, 0);
      return;
    }

    let linear = 0;
    let angular = 0;

    if (keyState.space) {
      // Emergency stop - all movement stops
      linear = 0;
      angular = 0;
    } else {
      // W/S - Linear movement
      if (keyState.w) linear += linearSpeed;
      if (keyState.s) linear -= linearSpeed;

      // A/D - Angular movement
      if (keyState.a) angular += angularSpeed;
      if (keyState.d) angular -= angularSpeed;
    }

    publishVelocity(linear, angular);
  }, [keyState, isActive, linearSpeed, angularSpeed, status, publishVelocity, storePublish]);

  const toggleActive = () => {
    if (isActive) {
      // Stop robot and release control
      storePublish(CONTROLLER_ID, 0, 0);
      releaseControl(CONTROLLER_ID);
      setIsActive(false);
    } else {
      // Request control through multiplexer
      const granted = requestControl(CONTROLLER_ID);
      if (granted) {
        setIsActive(true);
      }
    }
  };

  const getKeyClass = (key: keyof KeyState) => {
    return cn(
      "w-12 h-12 flex items-center justify-center rounded-lg border-2 transition-all duration-100",
      keyState[key] 
        ? "bg-primary text-primary-foreground border-primary scale-95" 
        : "bg-card text-card-foreground border-border hover:border-primary/50"
    );
  };

  return (
    <div className="border rounded-lg bg-card p-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Command className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Управление с клавиатуры</h2>
        </div>
        
        <button
          onClick={toggleActive}
          disabled={status !== 'connected'}
          className={cn(
            "px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
            isActive
              ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
              : "bg-primary text-primary-foreground hover:bg-primary/90",
            status !== 'connected' && "opacity-50 cursor-not-allowed"
          )}
        >
          {isActive ? 'Выключить' : 'Включить'}
        </button>
      </div>

      {status !== 'connected' ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          Подключитесь к ROS для управления
        </div>
      ) : (
        <>
          {/* Speed controls */}
          <div className="mb-4 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-28">Линейная:</span>
              <input
                type="range"
                min="0.05"
                max="1.0"
                step="0.05"
                value={linearSpeed}
                onChange={(e) => setLinearSpeed(parseFloat(e.target.value))}
                className="flex-1 h-1 bg-muted rounded-lg appearance-none cursor-pointer"
              />
              <span className="text-xs font-mono w-20 text-right">{linearSpeed.toFixed(2)} м/с</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-28">Угловая:</span>
              <input
                type="range"
                min="0.1"
                max="2.0"
                step="0.1"
                value={angularSpeed}
                onChange={(e) => setAngularSpeed(parseFloat(e.target.value))}
                className="flex-1 h-1 bg-muted rounded-lg appearance-none cursor-pointer"
              />
              <span className="text-xs font-mono w-20 text-right">{angularSpeed.toFixed(1)} рад/с</span>
            </div>
          </div>

          {/* WASD Display */}
          <div className="flex flex-col items-center gap-1 mb-4">
            <div className={getKeyClass('w')}>
              <ArrowUp className="w-5 h-5" />
            </div>
            <div className="flex gap-1">
              <div className={getKeyClass('a')}>
                <ArrowLeft className="w-5 h-5" />
              </div>
              <div className={getKeyClass('s')}>
                <ArrowDown className="w-5 h-5" />
              </div>
              <div className={getKeyClass('d')}>
                <ArrowRight className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Instructions */}
          <div className="text-xs text-muted-foreground space-y-1">
            <p><strong>W/S</strong> — Вперёд/Назад</p>
            <p><strong>A/D</strong> — Поворот Влево/Вправо</p>
            <p><strong>Пробел</strong> — Экстренная остановка</p>
            <p className="text-primary mt-2">
              {isActive ? '✓ Управление активно' : 'Нажмите Включить для начала'}
            </p>
          </div>

          {/* Active indicator */}
          {isActive && (
            <div className="mt-4 p-2 bg-primary/10 border border-primary/20 rounded-md">
              <div className="flex items-center gap-2 text-sm">
                <RotateCcw className="w-4 h-4 animate-spin text-primary" />
                <span>Ожидание нажатий клавиш...</span>
              </div>
              {keyState.space && (
                <div className="mt-2 text-xs text-destructive font-semibold">
                  ⚠️ EMERGENCY STOP ACTIVE
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
