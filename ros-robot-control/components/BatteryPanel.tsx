'use client';

import { useEffect, useState } from 'react';
import { useRosStore } from '@/store/ros-store';
import { Battery, Zap, AlertTriangle, Thermometer, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

interface BatteryData {
  voltage: number;
  percentage: number;
}

// WheelTec uses 6S LiPo: 25.2V full, 20V empty
const VOLTAGE_MAX = 25.2;
const VOLTAGE_MIN = 20.0;

function voltageToPercentage(voltage: number): number {
  const pct = ((voltage - VOLTAGE_MIN) / (VOLTAGE_MAX - VOLTAGE_MIN)) * 100;
  return Math.max(0, Math.min(100, pct));
}

export function BatteryPanel() {
  const { status, client } = useRosStore();
  const [battery, setBattery] = useState<BatteryData | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);

  useEffect(() => {
    if (!client || status !== 'connected') {
      setIsSubscribed(false);
      return;
    }

    // Subscribe to WheelTec PowerVoltage topic (std_msgs/Float32)
    const subscription = client.subscribe(
      '/PowerVoltage',
      'std_msgs/Float32',
      (message: unknown) => {
        const msg = message as { data: number };
        setBattery({
          voltage: msg.data,
          percentage: voltageToPercentage(msg.data),
        });
      }
    );

    setIsSubscribed(true);

    return () => {
      client.unsubscribe('/PowerVoltage');
      setIsSubscribed(false);
    };
  }, [client, status]);

  const getBatteryColor = (percentage: number) => {
    if (percentage > 50) return 'text-green-500';
    if (percentage > 20) return 'text-yellow-500';
    return 'text-red-500';
  };

  const getBatteryBgColor = (percentage: number) => {
    if (percentage > 50) return 'bg-green-500';
    if (percentage > 20) return 'bg-yellow-500';
    return 'bg-red-500';
  };

  const getStatusText = (status: number) => {
    const statuses = ['Unknown', 'Charging', 'Discharging', 'Not Charging', 'Full'];
    return statuses[status] || 'Unknown';
  };

  const getHealthText = (health: number) => {
    const healths = ['Unknown', 'Good', 'Overheat', 'Dead', 'Overvoltage', 'Unspecified Failure', 'Cold'];
    return healths[health] || 'Unknown';
  };

  const formatNumber = (num: number, decimals = 2) => {
    if (num === undefined || num === null) return '--';
    return num.toFixed(decimals);
  };

  const percentage = battery?.percentage ?? 0;
  const isLowBattery = percentage < 20;
  const isCritical = percentage < 10;

  return (
    <div className="border rounded-lg bg-card p-4">
      <div className="flex items-center gap-2 mb-4">
        <Battery className="w-5 h-5 text-primary" />
        <h2 className="font-semibold">Battery Status</h2>
        {isSubscribed && (
          <span className="ml-auto text-xs text-green-500 flex items-center gap-1">
            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            Live
          </span>
        )}
      </div>

      {status !== 'connected' ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          Подключитесь к ROS для просмотра батареи
        </div>
      ) : !battery ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          Ожидание данных с /PowerVoltage...
        </div>
      ) : (
        <div className="space-y-4">
          {/* Main Battery Display */}
          <div className={cn(
            "rounded-lg p-4",
            isCritical ? "bg-red-500/10 border border-red-500/30" : "bg-muted/50"
          )}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className={cn("text-4xl", getBatteryColor(percentage))}>
                  <Battery 
                    className="w-10 h-10" 
                    style={{ 
                      fill: percentage > 20 ? 'currentColor' : 'transparent',
                      fillOpacity: percentage / 100 
                    }} 
                  />
                </div>
                <div>
                  <div className={cn("text-3xl font-bold font-mono", getBatteryColor(percentage))}>
                    {formatNumber(percentage, 1)}%
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {percentage > 80 ? 'Заряжена' : percentage > 20 ? 'Разрядка' : 'Низкий заряд'}
                  </div>
                </div>
              </div>
              
              {isLowBattery && (
                <div className="flex items-center gap-1 text-red-500">
                  <AlertTriangle className="w-5 h-5" />
                  <span className="text-sm font-semibold">
                    {isCritical ? 'CRITICAL' : 'LOW'}
                  </span>
                </div>
              )}
            </div>

            {/* Battery Bar */}
            <div className="w-full h-3 bg-muted rounded-full overflow-hidden">
              <div
                className={cn("h-full transition-all duration-500", getBatteryBgColor(percentage))}
                style={{ width: `${Math.max(0, Math.min(100, percentage))}%` }}
              />
            </div>
          </div>

          {/* Voltage Display */}
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-1 text-muted-foreground">
              <Zap className="w-4 h-4" />
              <span className="text-xs font-medium">Напряжение</span>
            </div>
            <div className="text-lg font-mono font-semibold">
              {formatNumber(battery.voltage)} <span className="text-xs text-muted-foreground">V</span>
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              Диапазон: {VOLTAGE_MIN}V — {VOLTAGE_MAX}V
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
