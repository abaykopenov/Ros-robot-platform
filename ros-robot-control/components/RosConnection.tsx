'use client';

import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { 
  Wifi, 
  WifiOff, 
  Loader2, 
  AlertCircle,
  Unplug
} from 'lucide-react';
import { useState } from 'react';

export function RosConnection() {
  const { 
    status, 
    error, 
    url, 
    topics, 
    connect, 
    disconnect,
    clearError 
  } = useRosStore();
  
  const [inputUrl, setInputUrl] = useState(url);
  const [showDetails, setShowDetails] = useState(false);

  const handleConnect = () => {
    clearError();
    connect(inputUrl);
  };

  const handleDisconnect = () => {
    disconnect();
  };

  // Status indicator config
  const statusConfig = {
    disconnected: {
      icon: WifiOff,
      color: 'text-gray-500',
      bgColor: 'bg-gray-500/10',
      borderColor: 'border-gray-500/20',
      label: 'Отключено',
    },
    connecting: {
      icon: Loader2,
      color: 'text-yellow-500',
      bgColor: 'bg-yellow-500/10',
      borderColor: 'border-yellow-500/20',
      label: 'Подключение...',
      spin: true,
    },
    connected: {
      icon: Wifi,
      color: 'text-green-500',
      bgColor: 'bg-green-500/10',
      borderColor: 'border-green-500/20',
      label: 'Подключено',
    },
    error: {
      icon: AlertCircle,
      color: 'text-red-500',
      bgColor: 'bg-red-500/10',
      borderColor: 'border-red-500/20',
      label: 'Error',
    },
  };

  const config = statusConfig[status];
  const Icon = config.icon;

  return (
    <div className={cn(
      "rounded-lg border p-4",
      config.bgColor,
      config.borderColor
    )}>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Icon 
            className={cn(
              "w-5 h-5", 
              config.color,
              'spin' in config && (config as { spin?: boolean }).spin && "animate-spin"
            )} 
          />
          <span className={cn("font-medium", config.color)}>
            {config.label}
          </span>
        </div>
        
        {/* Connection count badge */}
        {status === 'connected' && (
          <span className="text-xs text-muted-foreground bg-background/50 px-2 py-1 rounded">
            {topics.length} topics
          </span>
        )}
      </div>

      {/* URL Input */}
      <div className="flex gap-2 mb-3">
        <input
          type="text"
          value={inputUrl}
          onChange={(e) => setInputUrl(e.target.value)}
          disabled={status === 'connected' || status === 'connecting'}
          placeholder="ws://localhost:9090"
          className="flex-1 px-3 py-2 bg-background border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
        />
        
        {status === 'connected' ? (
          <button
            onClick={handleDisconnect}
            className="px-4 py-2 bg-destructive text-destructive-foreground rounded-md text-sm font-medium hover:bg-destructive/90 transition-colors flex items-center gap-2"
          >
            <Unplug className="w-4 h-4" />
            Отключить
          </button>
        ) : (
          <button
            onClick={handleConnect}
            disabled={status === 'connecting'}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            {status === 'connecting' ? 'Подключение...' : 'Подключить'}
          </button>
        )}
      </div>

      {/* Error message */}
      {error && (
        <div className="text-sm text-red-500 bg-red-500/10 border border-red-500/20 rounded-md p-2 mb-3">
          {error}
        </div>
      )}

      {/* Details toggle */}
      {status === 'connected' && topics.length > 0 && (
        <div className="border-t pt-3">
          <button
            onClick={() => setShowDetails(!showDetails)}
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            {showDetails ? 'Hide' : 'Show'} available topics ({topics.length})
          </button>
          
          {showDetails && (
            <div className="mt-2 max-h-40 overflow-y-auto">
              <ul className="text-xs space-y-1">
                {topics.slice(0, 20).map((topic) => (
                  <li 
                    key={topic.name}
                    className="flex justify-between items-center py-1 px-2 bg-background/50 rounded"
                  >
                    <span className="font-mono truncate">{topic.name}</span>
                    <span className="text-muted-foreground text-[10px] truncate max-w-[150px]">
                      {topic.messageType}
                    </span>
                  </li>
                ))}
                {topics.length > 20 && (
                  <li className="text-muted-foreground text-center py-1">
                    ... and {topics.length - 20} more topics
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
