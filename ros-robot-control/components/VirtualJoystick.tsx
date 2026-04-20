'use client';

import { useRef, useState, useCallback, useEffect } from 'react';
import { useRosStore } from '@/store/ros-store';
import type { ActiveController } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { Move } from 'lucide-react';

const CONTROLLER_ID: ActiveController = 'joystick';

interface JoystickPosition {
  x: number;
  y: number;
}

export function VirtualJoystick() {
  const { status, requestControl, releaseControl, publishVelocity: storePublish } = useRosStore();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [position, setPosition] = useState<JoystickPosition>({ x: 0, y: 0 });
  const [maxSpeed, setMaxSpeed] = useState({ linear: 0.5, angular: 1.0 });
  const animationFrameRef = useRef<number>();

  // Convert joystick position to velocity commands via multiplexer
  const publishVelocity = useCallback((x: number, y: number) => {
    const maxDistance = 75;
    const normalizedX = Math.max(-1, Math.min(1, x / maxDistance));
    const normalizedY = Math.max(-1, Math.min(1, y / maxDistance));
    const linear = -normalizedY * maxSpeed.linear;
    const angular = -normalizedX * maxSpeed.angular;
    storePublish(CONTROLLER_ID, linear, angular);
  }, [storePublish, maxSpeed]);

  // Stop robot via multiplexer
  const stopRobot = useCallback(() => {
    storePublish(CONTROLLER_ID, 0, 0);
  }, [storePublish]);

  // Handle touch/mouse start
  const handleStart = useCallback((clientX: number, clientY: number) => {
    if (!containerRef.current) return;
    // Request control through multiplexer
    requestControl(CONTROLLER_ID);
    setIsDragging(true);
    
    const rect = containerRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    
    const x = clientX - centerX;
    const y = clientY - centerY;
    
    // Clamp to max distance
    const distance = Math.sqrt(x * x + y * y);
    const maxDistance = 75;
    
    if (distance > maxDistance) {
      const angle = Math.atan2(y, x);
      setPosition({
        x: Math.cos(angle) * maxDistance,
        y: Math.sin(angle) * maxDistance,
      });
    } else {
      setPosition({ x, y });
    }
  }, []);

  // Handle touch/mouse move
  const handleMove = useCallback((clientX: number, clientY: number) => {
    if (!isDragging || !containerRef.current) return;
    
    const rect = containerRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    
    let x = clientX - centerX;
    let y = clientY - centerY;
    
    // Clamp to max distance
    const distance = Math.sqrt(x * x + y * y);
    const maxDistance = 75;
    
    if (distance > maxDistance) {
      const angle = Math.atan2(y, x);
      x = Math.cos(angle) * maxDistance;
      y = Math.sin(angle) * maxDistance;
    }
    
    setPosition({ x, y });
  }, [isDragging]);

  // Handle touch/mouse end
  const handleEnd = useCallback(() => {
    setIsDragging(false);
    setPosition({ x: 0, y: 0 });
    stopRobot();
    releaseControl(CONTROLLER_ID);
  }, [stopRobot, releaseControl]);

  // Mouse events
  const onMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    handleStart(e.clientX, e.clientY);
  };

  const onMouseMove = (e: React.MouseEvent) => {
    handleMove(e.clientX, e.clientY);
  };

  const onMouseUp = () => {
    handleEnd();
  };

  const onMouseLeave = () => {
    if (isDragging) {
      handleEnd();
    }
  };

  // Touch events
  const onTouchStart = (e: React.TouchEvent) => {
    e.preventDefault();
    const touch = e.touches[0];
    handleStart(touch.clientX, touch.clientY);
  };

  const onTouchMove = (e: React.TouchEvent) => {
    e.preventDefault();
    const touch = e.touches[0];
    handleMove(touch.clientX, touch.clientY);
  };

  const onTouchEnd = () => {
    handleEnd();
  };

  // Keep position in ref for the rAF loop to read without re-creating the effect
  const positionRef = useRef(position);
  useEffect(() => { positionRef.current = position; }, [position]);

  // Publish velocity on position change
  useEffect(() => {
    if (isDragging) {
      // Use requestAnimationFrame for smooth publishing
      const publish = () => {
        const pos = positionRef.current;
        publishVelocity(pos.x, pos.y);
        animationFrameRef.current = requestAnimationFrame(publish);
      };
      animationFrameRef.current = requestAnimationFrame(publish);
    }

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isDragging, publishVelocity]);

  // Calculate indicator position for display
  const getDirectionIndicator = () => {
    if (position.x === 0 && position.y === 0) return null;
    
    const angle = Math.atan2(-position.y, -position.x) * (180 / Math.PI);
    const distance = Math.sqrt(position.x ** 2 + position.y ** 2);
    const intensity = distance / 75;
    
    return { angle, intensity };
  };

  const indicator = getDirectionIndicator();

  return (
    <div className="border rounded-lg bg-card p-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Move className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Виртуальный джойстик</h2>
        </div>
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
              <span className="text-xs text-muted-foreground w-20">Linear:</span>
              <input
                type="range"
                min="0.1"
                max="1.0"
                step="0.1"
                value={maxSpeed.linear}
                onChange={(e) => setMaxSpeed(prev => ({ ...prev, linear: parseFloat(e.target.value) }))}
                className="flex-1 h-1 bg-muted rounded-lg appearance-none cursor-pointer"
              />
              <span className="text-xs font-mono w-12 text-right">{maxSpeed.linear.toFixed(1)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-20">Angular:</span>
              <input
                type="range"
                min="0.1"
                max="2.0"
                step="0.1"
                value={maxSpeed.angular}
                onChange={(e) => setMaxSpeed(prev => ({ ...prev, angular: parseFloat(e.target.value) }))}
                className="flex-1 h-1 bg-muted rounded-lg appearance-none cursor-pointer"
              />
              <span className="text-xs font-mono w-12 text-right">{maxSpeed.angular.toFixed(1)}</span>
            </div>
          </div>

          {/* Joystick Area */}
          <div
            ref={containerRef}
            className={cn(
              "relative w-full h-48 bg-muted rounded-lg touch-none select-none cursor-pointer",
              "flex items-center justify-center",
              isDragging && "bg-muted/80"
            )}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
            onMouseLeave={onMouseLeave}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
          >
            {/* Background circles */}
            <div className="absolute w-40 h-40 border-2 border-border rounded-full opacity-50" />
            <div className="absolute w-24 h-24 border border-border rounded-full opacity-30" />
            
            {/* Center point */}
            <div className="absolute w-2 h-2 bg-border rounded-full" />
            
            {/* Joystick handle */}
            <div
              className={cn(
                "absolute w-16 h-16 bg-primary rounded-full shadow-lg",
                "flex items-center justify-center transition-transform",
                isDragging && "scale-110 shadow-xl"
              )}
              style={{
                transform: `translate(${position.x}px, ${position.y}px)`,
              }}
            >
              <div className="w-6 h-6 bg-primary-foreground rounded-full opacity-50" />
            </div>

            {/* Direction indicators */}
            <div className="absolute top-2 text-xs text-muted-foreground">Вперёд</div>
            <div className="absolute bottom-2 text-xs text-muted-foreground">Назад</div>
            <div className="absolute left-2 text-xs text-muted-foreground -rotate-90">Влево</div>
            <div className="absolute right-2 text-xs text-muted-foreground rotate-90">Вправо</div>
          </div>

          {/* Status display */}
          <div className="mt-4 flex items-center justify-between text-xs">
            <div className="text-muted-foreground">
              {isDragging ? (
                <span className="text-primary font-semibold">● Active</span>
              ) : (
                <span>Click and drag to move</span>
              )}
            </div>
            {indicator && (
              <div className="font-mono text-muted-foreground">
                Intensity: {(indicator.intensity * 100).toFixed(0)}%
              </div>
            )}
          </div>

          {/* Instructions */}
          <div className="mt-2 text-xs text-muted-foreground space-y-1">
            <p>• Drag to control robot movement</p>
            <p>• Distance from center = speed</p>
            <p>• Release to stop</p>
          </div>
        </>
      )}
    </div>
  );
}
