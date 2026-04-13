'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { AlertOctagon, Shield, CheckCircle, AlertTriangle, Wifi, WifiOff } from 'lucide-react';

export function EmergencyStop() {
  const { 
    status, 
    eStopActive, 
    eStopConfirmed, 
    watchdogConnected,
    activateEStop, 
    releaseEStop,
    activeController,
  } = useRosStore();

  const [showConfirm, setShowConfirm] = useState(false);
  const eStopIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // While E-Stop is active, keep sending stop commands every 200ms
  // until confirmed by watchdog (belt-and-suspenders approach)
  useEffect(() => {
    if (eStopActive && status === 'connected') {
      const { client } = useRosStore.getState();
      
      // Send immediately
      if (client) {
        client.publish('/emergency_stop', 'std_msgs/Bool', { data: true });
        client.publish('/cmd_vel', 'geometry_msgs/Twist', {
          linear: { x: 0, y: 0, z: 0 },
          angular: { x: 0, y: 0, z: 0 },
        });
        client.publish('/cmd_vel_raw', 'geometry_msgs/Twist', {
          linear: { x: 0, y: 0, z: 0 },
          angular: { x: 0, y: 0, z: 0 },
        });
      }

      // Keep sending until watchdog confirms
      eStopIntervalRef.current = setInterval(() => {
        const { client: c, eStopConfirmed: confirmed } = useRosStore.getState();
        if (c) {
          c.publish('/emergency_stop', 'std_msgs/Bool', { data: true });
          c.publish('/cmd_vel', 'geometry_msgs/Twist', {
            linear: { x: 0, y: 0, z: 0 },
            angular: { x: 0, y: 0, z: 0 },
          });
        }
        // If confirmed, slow down to 1Hz
        if (confirmed && eStopIntervalRef.current) {
          clearInterval(eStopIntervalRef.current);
          eStopIntervalRef.current = setInterval(() => {
            const { client: c2 } = useRosStore.getState();
            if (c2) {
              c2.publish('/cmd_vel', 'geometry_msgs/Twist', {
                linear: { x: 0, y: 0, z: 0 },
                angular: { x: 0, y: 0, z: 0 },
              });
            }
          }, 1000);
        }
      }, 200);
    }

    return () => {
      if (eStopIntervalRef.current) {
        clearInterval(eStopIntervalRef.current);
        eStopIntervalRef.current = null;
      }
    };
  }, [eStopActive, status]);

  // Handle spacebar emergency stop (global shortcut)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === ' ' && status === 'connected' && !eStopActive) {
        // Don't trigger when typing
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
          return;
        }
        e.preventDefault();
        activateEStop();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activateEStop, status, eStopActive]);

  const handleEStopClick = () => {
    if (!eStopActive) {
      activateEStop();
    } else {
      setShowConfirm(true);
    }
  };

  const handleConfirmReset = () => {
    releaseEStop();
    setShowConfirm(false);
  };

  if (status !== 'connected') {
    return (
      <div className="border rounded-lg bg-card p-4">
        <div className="flex items-center gap-2 mb-4">
          <Shield className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Экстренная остановка</h2>
        </div>
        <div className="text-center py-4 text-muted-foreground text-sm">
          Подключитесь к ROS для включения E-Stop
        </div>
      </div>
    );
  }

  return (
    <div className="border rounded-lg bg-card p-4">
      <div className="flex items-center gap-2 mb-4">
        <Shield className="w-5 h-5 text-primary" />
        <h2 className="font-semibold">Экстренная остановка</h2>
      </div>

      {/* Main E-Stop Button */}
      <button
        onClick={handleEStopClick}
        className={cn(
          "w-full py-6 rounded-lg font-bold text-lg transition-all duration-200",
          "flex flex-col items-center justify-center gap-2",
          eStopActive
            ? "bg-green-600 hover:bg-green-700 text-white"
            : "bg-red-600 hover:bg-red-700 text-white shadow-lg hover:shadow-xl active:scale-95"
        )}
      >
        {eStopActive ? (
          <>
            <CheckCircle className="w-8 h-8" />
            <span>СТОП АКТИВЕН</span>
            <span className="text-xs font-normal opacity-80">
              Нажмите для сброса
            </span>
          </>
        ) : (
          <>
            <AlertOctagon className="w-8 h-8" />
            <span>Экстренная остановка</span>
            <span className="text-xs font-normal opacity-80">
              Пробел — быстрая остановка
            </span>
          </>
        )}
      </button>

      {/* Status Display */}
      <div className={cn(
        "mt-4 p-3 rounded-lg border-2",
        eStopActive
          ? "bg-red-500/10 border-red-500/30"
          : "bg-green-500/10 border-green-500/30"
      )}>
        <div className="flex items-center gap-2">
          {eStopActive ? (
            <>
              <AlertTriangle className="w-5 h-5 text-red-500" />
              <div>
                <p className="font-semibold text-red-500">Робот остановлен</p>
                <p className="text-xs text-muted-foreground">
                  {eStopConfirmed 
                    ? '✅ Подтверждено watchdog'
                    : '⏳ Ожидание подтверждения от робота...'
                  }
                </p>
              </div>
            </>
          ) : (
            <>
              <CheckCircle className="w-5 h-5 text-green-500" />
              <div>
                <p className="font-semibold text-green-500">Система активна</p>
                <p className="text-xs text-muted-foreground">
                  Робот готов к управлению
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Watchdog Status */}
      <div className={cn(
        "mt-2 p-2 rounded-lg text-xs flex items-center gap-2",
        watchdogConnected
          ? "bg-green-500/5 text-green-500"
          : "bg-yellow-500/10 text-yellow-500"
      )}>
        {watchdogConnected ? (
          <>
            <Wifi className="w-3.5 h-3.5" />
            <span>Watchdog активен — робот под защитой</span>
          </>
        ) : (
          <>
            <WifiOff className="w-3.5 h-3.5" />
            <span>Watchdog не обнаружен — heartbeat не активен</span>
          </>
        )}
      </div>

      {/* Active Controller Info */}
      {activeController !== 'none' && !eStopActive && (
        <div className="mt-2 p-2 rounded-lg bg-blue-500/10 text-xs text-blue-400 flex items-center gap-2">
          🎮 Активный контроллер: <strong>
            {activeController === 'keyboard' ? 'Клавиатура' :
             activeController === 'gamepad' ? 'Геймпад' :
             activeController === 'joystick' ? 'Джойстик' :
             activeController === 'navigation' ? 'Навигация' : activeController}
          </strong>
        </div>
      )}

      {/* Confirm Reset Dialog */}
      {showConfirm && (
        <div className="mt-4 p-4 bg-accent rounded-lg">
          <p className="text-sm mb-3">
            Вы уверены, что хотите снять экстренную остановку?
          </p>
          <div className="flex gap-2">
            <button
              onClick={handleConfirmReset}
              className="flex-1 py-2 bg-primary text-primary-foreground rounded-md text-sm font-medium hover:bg-primary/90"
            >
              Да, снять
            </button>
            <button
              onClick={() => setShowConfirm(false)}
              className="flex-1 py-2 bg-muted text-muted-foreground rounded-md text-sm hover:bg-muted/80"
            >
              Отмена
            </button>
          </div>
        </div>
      )}

      {/* Instructions */}
      <div className="mt-4 text-xs text-muted-foreground space-y-1">
        <p>• <strong>Пробел</strong> — мгновенная остановка</p>
        <p>• Нажмите кнопку для остановки/сброса</p>
        <p>• Подтверждение требуется для возобновления</p>
      </div>
    </div>
  );
}
