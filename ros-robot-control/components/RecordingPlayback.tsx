'use client';

import { useState, useRef } from 'react';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { 
  Disc3, 
  Play, 
  Square, 
  Pause,
  Download,
  Trash2,
  Clock,
  Database,
  ChevronDown,
  ChevronRight,
  CheckCircle
} from 'lucide-react';

interface Recording {
  id: string;
  name: string;
  date: Date;
  duration: number; // seconds
  size: number; // MB
  topics: string[];
  status: 'recording' | 'completed' | 'error';
}

export function RecordingPlayback() {
  const { status } = useRosStore();
  const [recordings, setRecordings] = useState<Recording[]>([
    {
      id: '1',
      name: 'Mission-2024-04-01',
      date: new Date('2024-04-01T10:30:00'),
      duration: 120,
      size: 45.2,
      topics: ['/odom', '/cmd_vel', '/camera/image_raw'],
      status: 'completed',
    },
    {
      id: '2',
      name: 'Test-Navigation',
      date: new Date('2024-04-01T09:15:00'),
      duration: 60,
      size: 23.1,
      topics: ['/odom', '/scan'],
      status: 'completed',
    },
  ]);
  const [isRecording, setIsRecording] = useState(false);
  const [currentRecording, setCurrentRecording] = useState<Recording | null>(null);
  const [recordingTime, setRecordingTime] = useState(0);
  const [selectedRecording, setSelectedRecording] = useState<string | null>(null);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [expandedRecording, setExpandedRecording] = useState<string | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const startRecording = () => {
    if (status !== 'connected') return;

    const newRecording: Recording = {
      id: Date.now().toString(),
      name: `Recording-${new Date().toISOString().split('T')[0]}-${recordings.length + 1}`,
      date: new Date(),
      duration: 0,
      size: 0,
      topics: ['/odom', '/cmd_vel', '/camera/image_raw', '/scan'],
      status: 'recording',
    };

    setCurrentRecording(newRecording);
    setIsRecording(true);
    setRecordingTime(0);

    // Simulate recording timer
    timerRef.current = setInterval(() => {
      setRecordingTime(prev => prev + 1);
    }, 1000);
  };

  const stopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
    }

    if (currentRecording) {
      const completedRecording: Recording = {
        ...currentRecording,
        duration: recordingTime,
        size: (recordingTime * 0.5), // Simulate ~0.5 MB per second
        status: 'completed',
      };

      setRecordings(prev => [completedRecording, ...prev]);
    }

    setIsRecording(false);
    setCurrentRecording(null);
    setRecordingTime(0);
  };

  const deleteRecording = (id: string) => {
    setRecordings(prev => prev.filter(r => r.id !== id));
    if (selectedRecording === id) {
      setSelectedRecording(null);
    }
  };

  const downloadRecording = (recording: Recording) => {
    // In real implementation, this would download the rosbag file
    const element = document.createElement('a');
    const file = new Blob([`ROS Bag Recording: ${recording.name}\nDuration: ${recording.duration}s\nTopics: ${recording.topics.join(', ')}`], { type: 'text/plain' });
    element.href = URL.createObjectURL(file);
    element.download = `${recording.name}.info.txt`;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const toggleExpand = (id: string) => {
    setExpandedRecording(expandedRecording === id ? null : id);
  };

  return (
    <div className="border rounded-lg bg-card p-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Disc3 className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Запись и воспроизведение</h2>
        </div>
        
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Database className="w-3 h-3" />
          {recordings.length} записей
        </div>
      </div>

      {status !== 'connected' ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          Подключитесь к ROS для записи
        </div>
      ) : (
        <>
          {/* Recording Controls */}
          <div className="bg-muted/50 rounded-lg p-4 mb-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className={cn(
                  "w-3 h-3 rounded-full",
                  isRecording ? "bg-red-500 animate-pulse" : "bg-gray-400"
                )} />
                <span className="font-medium">
                  {isRecording ? 'Запись...' : 'Готов к записи'}
                </span>
              </div>
              
              {isRecording && (
                <div className="flex items-center gap-2 text-sm">
                  <Clock className="w-4 h-4" />
                  <span className="font-mono">{formatTime(recordingTime)}</span>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              {isRecording ? (
                <button
                  onClick={stopRecording}
                  className="flex-1 py-2 px-4 bg-red-500 text-white rounded-md font-medium hover:bg-red-600 transition-colors flex items-center justify-center gap-2"
                >
                  <Square className="w-4 h-4" />
                  Остановить
                </button>
              ) : (
                <button
                  onClick={startRecording}
                  className="flex-1 py-2 px-4 bg-primary text-primary-foreground rounded-md font-medium hover:bg-primary/90 transition-colors flex items-center justify-center gap-2"
                >
                  <Disc3 className="w-4 h-4" />
                  Начать запись
                </button>
              )}
            </div>

            {isRecording && currentRecording && (
              <div className="mt-3 text-xs text-muted-foreground space-y-1">
                <div>Recording: <span className="font-mono">{currentRecording.name}</span></div>
                <div>Topics: {currentRecording.topics.join(', ')}</div>
              </div>
            )}
          </div>

          {/* Playback Controls */}
          {selectedRecording && (
            <div className="bg-muted/50 rounded-lg p-4 mb-4">
              <div className="flex items-center justify-between mb-3">
                <span className="font-medium text-sm">
                  Playback: {recordings.find(r => r.id === selectedRecording)?.name}
                </span>
                <button
                  onClick={() => setSelectedRecording(null)}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Close
                </button>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => setIsPlaying(!isPlaying)}
                  className="p-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>

                <div className="flex-1">
                  <div className="h-1 bg-muted rounded-full overflow-hidden">
                    <div className="h-full bg-primary w-1/3" />
                  </div>
                </div>

                <select
                  value={playbackSpeed}
                  onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                  className="px-2 py-1 bg-background border rounded text-sm"
                >
                  <option value={0.5}>0.5x</option>
                  <option value={1}>1x</option>
                  <option value={2}>2x</option>
                  <option value={4}>4x</option>
                </select>
              </div>
            </div>
          )}

          {/* Recordings List */}
          <div className="space-y-2 max-h-64 overflow-y-auto">
            <div className="text-xs text-muted-foreground mb-2">
              Записанные сессии ({recordings.length})
            </div>

            {recordings.length === 0 ? (
              <div className="text-center py-4 text-muted-foreground text-sm">
                Нет записей
              </div>
            ) : (
              recordings.map((recording) => (
                <div
                  key={recording.id}
                  className={cn(
                    "border rounded-lg overflow-hidden",
                    selectedRecording === recording.id && "ring-1 ring-primary"
                  )}
                >
                  <button
                    onClick={() => toggleExpand(recording.id)}
                    className="w-full flex items-center justify-between p-3 text-left hover:bg-accent/50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <CheckCircle className="w-4 h-4 text-green-500" />
                      <div>
                        <div className="font-medium text-sm">{recording.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {recording.date.toLocaleDateString()} • {formatTime(recording.duration)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {recording.size.toFixed(1)} MB
                      </span>
                      {expandedRecording === recording.id ? (
                        <ChevronDown className="w-4 h-4 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                  </button>

                  {expandedRecording === recording.id && (
                    <div className="px-3 pb-3 pt-0 border-t border-border/50 bg-muted/30">
                      <div className="text-xs text-muted-foreground mb-2">Topics:</div>
                      <div className="flex flex-wrap gap-1 mb-3">
                        {recording.topics.map((topic, idx) => (
                          <span key={idx} className="px-2 py-0.5 bg-background rounded text-xs">
                            {topic}
                          </span>
                        ))}
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={() => setSelectedRecording(recording.id)}
                          className="flex-1 py-1.5 px-3 bg-primary text-primary-foreground rounded text-sm hover:bg-primary/90 transition-colors flex items-center justify-center gap-1"
                        >
                          <Play className="w-3 h-3" />
                          Play
                        </button>
                        <button
                          onClick={() => downloadRecording(recording)}
                          className="flex-1 py-1.5 px-3 bg-muted text-foreground rounded text-sm hover:bg-accent transition-colors flex items-center justify-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          Download
                        </button>
                        <button
                          onClick={() => deleteRecording(recording.id)}
                          className="p-1.5 text-destructive hover:bg-destructive/10 rounded transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
