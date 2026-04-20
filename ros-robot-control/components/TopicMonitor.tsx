'use client';

import { useRosStore } from '@/store/ros-store';
import { useEffect, useState } from 'react';
import { MessageSquare, Activity, RefreshCw } from 'lucide-react';

export function TopicMonitor() {
  const { status, topics, client } = useRosStore();
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [lastMessage, setLastMessage] = useState<Record<string, unknown>>({});
  const [refreshing, setRefreshing] = useState(false);

  // Subscribe to selected topic
  useEffect(() => {
    if (!client || !selectedTopic || status !== 'connected') return;

    // Find topic type
    const topicInfo = topics.find(t => t.name === selectedTopic);
    if (!topicInfo) return;

    const subscription = client.subscribe(
      selectedTopic,
      topicInfo.messageType,
      (message) => {
        setLastMessage(prev => ({
          ...prev,
          [selectedTopic]: message
        }));
      }
    );

    return () => {
      client.unsubscribe(selectedTopic);
    };
  }, [client, selectedTopic, status, topics]);

  const handleRefresh = () => {
    if (!client || status !== 'connected') return;
    
    setRefreshing(true);
    client.getTopics((newTopics) => {
      // Update would happen through store
      setTimeout(() => setRefreshing(false), 500);
    });
  };

  // Filter out parameter topics
  const displayTopics = topics.filter(t => 
    !t.name.startsWith('/rosbridge') && 
    !t.name.startsWith('/parameter_events')
  );

  return (
    <div className="border rounded-lg bg-card p-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Монитор топиков</h2>
        </div>
        
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {displayTopics.length} topics
          </span>
          <button
            onClick={handleRefresh}
            disabled={status !== 'connected' || refreshing}
            className="p-1 hover:bg-accent rounded-md transition-colors disabled:opacity-50"
          >
            <RefreshCw className={cn("w-4 h-4", refreshing && "animate-spin")} />
          </button>
        </div>
      </div>

      {status !== 'connected' ? (
        <div className="text-center py-8 text-muted-foreground">
          <Activity className="w-8 h-8 mx-auto mb-2 opacity-50" />
          <p className="text-sm">Подключитесь к ROS для просмотра топиков</p>
        </div>
      ) : displayTopics.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          <p className="text-sm">No topics available</p>
        </div>
      ) : (
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {displayTopics.map((topic) => (
            <div
              key={topic.name}
              onClick={() => setSelectedTopic(
                selectedTopic === topic.name ? null : topic.name
              )}
              className={cn(
                "p-2 rounded-md cursor-pointer transition-colors",
                selectedTopic === topic.name 
                  ? "bg-accent" 
                  : "hover:bg-accent/50"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs truncate flex-1">
                  {topic.name}
                </span>
                <span className="text-[10px] text-muted-foreground ml-2">
                  {topic.messageType.split('/').pop()}
                </span>
              </div>
              
              {/* Show message preview if selected */}
              {selectedTopic === topic.name && !!lastMessage[topic.name] && (
                <div className="mt-2 p-2 bg-background/50 rounded text-[10px] font-mono overflow-x-auto">
                  <pre className="whitespace-pre-wrap break-all">
                    {String(JSON.stringify(lastMessage[topic.name], null, 2)).slice(0, 200)}
                    {String(JSON.stringify(lastMessage[topic.name])).length > 200 ? '...' : ''}
                  </pre>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Helper for className merging
function cn(...classes: (string | boolean | undefined)[]) {
  return classes.filter(Boolean).join(' ');
}
