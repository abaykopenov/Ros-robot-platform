'use client';

import { useEffect, useState } from 'react';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { 
  Activity, 
  AlertTriangle, 
  CheckCircle, 
  XCircle, 
  Clock,
  RefreshCw,
  ChevronDown,
  ChevronRight
} from 'lucide-react';

interface DiagnosticStatus {
  level: number; // 0=OK, 1=WARN, 2=ERROR, 3=STALE
  name: string;
  message: string;
  hardware_id: string;
  values: { key: string; value: string }[];
}

interface DiagnosticArray {
  header: {
    stamp: { sec: number; nanosec: number };
    frame_id: string;
  };
  status: DiagnosticStatus[];
}

const LEVEL_NAMES = ['OK', 'WARN', 'ERROR', 'STALE'];
const LEVEL_COLORS = ['text-green-500', 'text-yellow-500', 'text-red-500', 'text-gray-500'];
const LEVEL_BG = ['bg-green-500/10', 'bg-yellow-500/10', 'bg-red-500/10', 'bg-gray-500/10'];

export function DiagnosticsPanel() {
  const { status, client } = useRosStore();
  const [diagnostics, setDiagnostics] = useState<DiagnosticArray | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<'all' | 'ok' | 'warn' | 'error'>('all');
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [errorHistory, setErrorHistory] = useState<{ name: string; count: number; lastError: string }[]>([]);

  // Subscribe to diagnostics
  useEffect(() => {
    if (!client || status !== 'connected') {
      setIsSubscribed(false);
      setDiagnostics(null);
      return;
    }

    const subscription = client.subscribe(
      '/diagnostics',
      'diagnostic_msgs/DiagnosticArray',
      (message: unknown) => {
        const diag = message as DiagnosticArray;
        setDiagnostics(diag);
        setLastUpdate(new Date());

        // Track errors
        diag.status.forEach(s => {
          if (s.level >= 2) {
            setErrorHistory(prev => {
              const existing = prev.find(e => e.name === s.name);
              if (existing) {
                return prev.map(e => 
                  e.name === s.name 
                    ? { ...e, count: e.count + 1, lastError: s.message }
                    : e
                );
              }
              return [...prev, { name: s.name, count: 1, lastError: s.message }];
            });
          }
        });
      }
    );

    setIsSubscribed(true);

    return () => {
      client.unsubscribe('/diagnostics');
      setIsSubscribed(false);
    };
  }, [client, status]);

  const toggleExpand = (name: string) => {
    setExpandedItems(prev => {
      const newSet = new Set(prev);
      if (newSet.has(name)) {
        newSet.delete(name);
      } else {
        newSet.add(name);
      }
      return newSet;
    });
  };

  const clearHistory = () => {
    setErrorHistory([]);
  };

  const getStatusCounts = () => {
    if (!diagnostics) return { ok: 0, warn: 0, error: 0, stale: 0 };
    return diagnostics.status.reduce((acc, s) => {
      if (s.level === 0) acc.ok++;
      else if (s.level === 1) acc.warn++;
      else if (s.level === 2) acc.error++;
      else acc.stale++;
      return acc;
    }, { ok: 0, warn: 0, error: 0, stale: 0 });
  };

  const filteredDiagnostics = diagnostics?.status.filter(s => {
    if (filter === 'all') return true;
    if (filter === 'ok') return s.level === 0;
    if (filter === 'warn') return s.level === 1;
    if (filter === 'error') return s.level >= 2;
    return true;
  }) || [];

  const counts = getStatusCounts();

  return (
    <div className="border rounded-lg bg-card p-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Диагностика системы</h2>
          {isSubscribed && (
            <span className="ml-auto text-xs text-green-500 flex items-center gap-1">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              Live
            </span>
          )}
        </div>
        
        {lastUpdate && (
          <span className="text-xs text-muted-foreground">
            <Clock className="w-3 h-3 inline mr-1" />
            {lastUpdate.toLocaleTimeString()}
          </span>
        )}
      </div>

      {status !== 'connected' ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          Подключитесь к ROS для диагностики
        </div>
      ) : !diagnostics ? (
        <div className="text-center py-6">
          <Activity className="w-12 h-12 text-muted-foreground mx-auto mb-2 animate-pulse" />
          <p className="text-muted-foreground text-sm">
            Ожидание /diagnostics topic...
          </p>
        </div>
      ) : (
        <>
          {/* Status Summary */}
          <div className="grid grid-cols-4 gap-2 mb-4">
            <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-2 text-center">
              <div className="text-2xl font-bold text-green-500">{counts.ok}</div>
              <div className="text-xs text-muted-foreground">OK</div>
            </div>
            <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-lg p-2 text-center">
              <div className="text-2xl font-bold text-yellow-500">{counts.warn}</div>
              <div className="text-xs text-muted-foreground">WARN</div>
            </div>
            <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-2 text-center">
              <div className="text-2xl font-bold text-red-500">{counts.error}</div>
              <div className="text-xs text-muted-foreground">ERROR</div>
            </div>
            <div className="bg-gray-500/10 border border-gray-500/20 rounded-lg p-2 text-center">
              <div className="text-2xl font-bold text-gray-500">{counts.stale}</div>
              <div className="text-xs text-muted-foreground">STALE</div>
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="flex gap-1 mb-4 p-1 bg-muted rounded-lg">
            {(['all', 'ok', 'warn', 'error'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(
                  "flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors capitalize",
                  filter === f 
                    ? "bg-background text-foreground shadow-sm" 
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {f}
                <span className="ml-1 text-muted-foreground">
                  ({f === 'all' 
                    ? diagnostics.status.length 
                    : f === 'ok' 
                      ? counts.ok 
                      : f === 'warn' 
                        ? counts.warn 
                        : counts.error
                  })
                </span>
              </button>
            ))}
          </div>

          {/* Diagnostics List */}
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {filteredDiagnostics.length === 0 ? (
              <div className="text-center py-4 text-muted-foreground text-sm">
                No diagnostics match the selected filter
              </div>
            ) : (
              filteredDiagnostics.map((item) => (
                <div
                  key={item.name}
                  className={cn(
                    "border rounded-lg overflow-hidden transition-colors",
                    LEVEL_BG[item.level],
                    expandedItems.has(item.name) && "ring-1 ring-primary"
                  )}
                >
                  <button
                    onClick={() => toggleExpand(item.name)}
                    className="w-full flex items-center justify-between p-3 text-left"
                  >
                    <div className="flex items-center gap-3">
                      {item.level === 0 ? <CheckCircle className={cn("w-4 h-4", LEVEL_COLORS[item.level])} /> :
                       item.level === 1 ? <AlertTriangle className={cn("w-4 h-4", LEVEL_COLORS[item.level])} /> :
                       <XCircle className={cn("w-4 h-4", LEVEL_COLORS[item.level])} />}
                      <div>
                        <div className="font-medium text-sm">{item.name}</div>
                        <div className={cn("text-xs", LEVEL_COLORS[item.level])}>
                          {LEVEL_NAMES[item.level]}: {item.message}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        "text-xs px-2 py-0.5 rounded font-medium",
                        item.level === 0 && "bg-green-500 text-white",
                        item.level === 1 && "bg-yellow-500 text-white",
                        item.level >= 2 && "bg-red-500 text-white"
                      )}>
                        {LEVEL_NAMES[item.level]}
                      </span>
                      {expandedItems.has(item.name) ? (
                        <ChevronDown className="w-4 h-4 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                  </button>

                  {expandedItems.has(item.name) && (
                    <div className="px-3 pb-3 pt-0 border-t border-border/50">
                      <div className="text-xs text-muted-foreground mb-2">
                        Hardware ID: {item.hardware_id}
                      </div>
                      {item.values.length > 0 && (
                        <div className="bg-background/50 rounded-md p-2 space-y-1">
                          {item.values.map((v, idx) => (
                            <div key={idx} className="flex justify-between text-xs">
                              <span className="text-muted-foreground">{v.key}:</span>
                              <span className="font-mono">{v.value}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Error History */}
          {errorHistory.length > 0 && (
            <div className="mt-4 pt-4 border-t border-border">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-medium text-sm">Error History</h3>
                <button
                  onClick={clearHistory}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
              </div>
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {errorHistory.map((error) => (
                  <div
                    key={error.name}
                    className="flex items-center justify-between p-2 bg-red-500/10 border border-red-500/20 rounded-md text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <XCircle className="w-4 h-4 text-red-500" />
                      <span>{error.name}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-muted-foreground">
                        {error.count} times
                      </span>
                      <span className="text-xs text-red-500 truncate max-w-[150px]">
                        {error.lastError}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
