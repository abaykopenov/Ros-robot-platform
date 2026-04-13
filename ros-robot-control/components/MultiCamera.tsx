'use client';

import { useState } from 'react';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { 
  Video, 
  Grid3X3, 
  LayoutGrid, 
  Maximize2, 
  Plus, 
  Trash2,
  Settings,
  Eye,
  EyeOff
} from 'lucide-react';

interface Camera {
  id: string;
  name: string;
  topic: string;
  активных: boolean;
  resolution: { width: number; height: number };
  mjpegUrl: string;
}

export function MultiCamera() {
  const { status } = useRosStore();
  const videoServerBase = typeof window !== 'undefined' 
    ? `http://${window.location.hostname}:8080` 
    : 'http://localhost:8080';
  const [cameras, setCameras] = useState<Camera[]>([
    {
      id: '1',
      name: 'RGB Camera',
      topic: '/camera/rgb/image_raw',
      активных: true,
      resolution: { width: 640, height: 480 },
      mjpegUrl: `${videoServerBase}/stream?topic=/camera/rgb/image_raw&type=mjpeg&quality=50`,
    },
    {
      id: '2',
      name: 'Depth Camera',
      topic: '/camera/depth/image_raw',
      активных: false,
      resolution: { width: 640, height: 480 },
      mjpegUrl: `${videoServerBase}/stream?topic=/camera/depth/image_raw&type=mjpeg&quality=50`,
    },
    {
      id: '3',
      name: 'IR Camera',
      topic: '/camera/ir/image_raw',
      активных: false,
      resolution: { width: 640, height: 480 },
      mjpegUrl: `${videoServerBase}/stream?topic=/camera/ir/image_raw&type=mjpeg&quality=50`,
    },
  ]);
  
  const [activeCamera, setActiveCamera] = useState<string | null>('1');
  const [layout, setLayout] = useState<'single' | 'grid' | 'pip'>('single');
  const [showSettings, setShowSettings] = useState(false);

  const toggleCamera = (id: string) => {
    setCameras(prev => prev.map(cam => 
      cam.id === id ? { ...cam, активных: !cam.активных } : cam
    ));
    if (activeCamera === id && !cameras.find(c => c.id === id)?.активных) {
      setActiveCamera(null);
    }
  };

  const addCamera = () => {
    const newId = (cameras.length + 1).toString();
    setCameras(prev => [...prev, {
      id: newId,
      name: `Camera ${newId}`,
      topic: `/camera/cam${newId}/image_raw`,
      активных: false,
      resolution: { width: 640, height: 480 },
      mjpegUrl: `http://localhost:8080/stream?topic=/camera/cam${newId}/image_raw`,
    }]);
  };

  const removeCamera = (id: string) => {
    setCameras(prev => prev.filter(cam => cam.id !== id));
    if (activeCamera === id) {
      setActiveCamera(null);
    }
  };

  const activeCameras = cameras.filter(cam => cam.активных);

  return (
    <div className="border rounded-lg bg-card overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border">
        <div className="flex items-center gap-2">
          <Grid3X3 className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Система камер</h2>
        </div>
        
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {activeCameras.length} активных
          </span>
          
          {/* Layout Toggle */}
          <div className="flex items-center bg-muted rounded-md p-1">
            <button
              onClick={() => setLayout('single')}
              className={cn(
                "p-1.5 rounded transition-colors",
                layout === 'single' ? "bg-background shadow-sm" : "hover:bg-accent"
              )}
              title="Single View"
            >
              <Video className="w-4 h-4" />
            </button>
            <button
              onClick={() => setLayout('grid')}
              className={cn(
                "p-1.5 rounded transition-colors",
                layout === 'grid' ? "bg-background shadow-sm" : "hover:bg-accent"
              )}
              title="Grid View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setLayout('pip')}
              className={cn(
                "p-1.5 rounded transition-colors",
                layout === 'pip' ? "bg-background shadow-sm" : "hover:bg-accent"
              )}
              title="Picture in Picture"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={() => setShowSettings(!showSettings)}
            className="p-2 hover:bg-accent rounded-md transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Settings Panel */}
      {showSettings && (
        <div className="p-4 border-b border-border bg-muted/30">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-medium text-sm">Настройка камер</h3>
            <button
              onClick={addCamera}
              className="flex items-center gap-1 px-3 py-1.5 bg-primary text-primary-foreground rounded-md text-sm hover:bg-primary/90"
            >
              <Plus className="w-4 h-4" />
              Добавить камеру
            </button>
          </div>
          
          <div className="space-y-2">
            {cameras.map((camera) => (
              <div 
                key={camera.id}
                className="flex items-center justify-between p-2 bg-background rounded-md"
              >
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => toggleCamera(camera.id)}
                    className={cn(
                      "p-1.5 rounded transition-colors",
                      camera.активных ? "text-green-500" : "text-muted-foreground"
                    )}
                  >
                    {camera.активных ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  <div>
                    <div className="text-sm font-medium">{camera.name}</div>
                    <div className="text-xs text-muted-foreground font-mono">
                      {camera.topic}
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setActiveCamera(activeCamera === camera.id ? null : camera.id)}
                    className={cn(
                      "px-2 py-1 rounded text-xs transition-colors",
                      activeCamera === camera.id 
                        ? "bg-primary text-primary-foreground" 
                        : "bg-muted hover:bg-accent"
                    )}
                  >
                    {activeCamera === camera.id ? 'Main' : 'Set Main'}
                  </button>
                  <button
                    onClick={() => removeCamera(camera.id)}
                    className="p-1.5 text-destructive hover:bg-destructive/10 rounded transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Camera Feeds */}
      <div className="p-4">
        {status !== 'connected' ? (
          <div className="aspect-video bg-muted rounded-lg flex items-center justify-center">
            <div className="text-center">
              <Video className="w-12 h-12 text-muted-foreground mx-auto mb-2" />
              <p className="text-muted-foreground text-sm">
                Подключитесь к ROS для камер
              </p>
            </div>
          </div>
        ) : activeCameras.length === 0 ? (
          <div className="aspect-video bg-muted rounded-lg flex items-center justify-center">
            <div className="text-center">
              <Grid3X3 className="w-12 h-12 text-muted-foreground mx-auto mb-2" />
              <p className="text-muted-foreground text-sm">
                No cameras активных
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Enable cameras in settings
              </p>
            </div>
          </div>
        ) : layout === 'single' ? (
          // Single View - Show main camera
          <div className="aspect-video bg-black rounded-lg overflow-hidden relative">
            {activeCamera && cameras.find(c => c.id === activeCamera)?.активных ? (
              <img
                src={cameras.find(c => c.id === activeCamera)?.mjpegUrl}
                alt="Main Camera"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <p className="text-muted-foreground">Select a main camera</p>
              </div>
            )}
            
            {/* Camera switcher overlay */}
            <div className="absolute bottom-4 left-4 right-4 flex gap-2 overflow-x-auto">
              {activeCameras.map((cam) => (
                <button
                  key={cam.id}
                  onClick={() => setActiveCamera(cam.id)}
                  className={cn(
                    "flex-shrink-0 w-24 h-16 rounded-md overflow-hidden border-2 transition-all",
                    activeCamera === cam.id ? "border-primary" : "border-transparent"
                  )}
                >
                  <img
                    src={cam.mjpegUrl}
                    alt={cam.name}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
            
            {/* Camera label */}
            {activeCamera && (
              <div className="absolute top-4 left-4 bg-black/70 text-white px-3 py-1 rounded-md text-sm">
                {cameras.find(c => c.id === activeCamera)?.name}
              </div>
            )}
          </div>
        ) : layout === 'grid' ? (
          // Grid View
          <div className={cn(
            "grid gap-2",
            activeCameras.length === 1 ? "grid-cols-1" :
            activeCameras.length === 2 ? "grid-cols-2" :
            activeCameras.length <= 4 ? "grid-cols-2" :
            "grid-cols-3"
          )}>
            {activeCameras.map((cam) => (
              <div key={cam.id} className="aspect-video bg-black rounded-lg overflow-hidden relative">
                <img
                  src={cam.mjpegUrl}
                  alt={cam.name}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-2 left-2 bg-black/70 text-white px-2 py-1 rounded text-xs">
                  {cam.name}
                </div>
              </div>
            ))}
          </div>
        ) : (
          // Picture in Picture
          <div className="aspect-video bg-black rounded-lg overflow-hidden relative">
            {/* Main camera */}
            {activeCamera && cameras.find(c => c.id === activeCamera)?.активных && (
              <img
                src={cameras.find(c => c.id === activeCamera)?.mjpegUrl}
                alt="Main"
                className="w-full h-full object-cover"
              />
            )}
            
            {/* PIP cameras */}
            <div className="absolute top-4 right-4 flex flex-col gap-2">
              {activeCameras
                .filter(cam => cam.id !== activeCamera)
                .slice(0, 2)
                .map((cam, idx) => (
                  <div 
                    key={cam.id}
                    className="w-48 h-36 bg-black rounded-lg overflow-hidden border-2 border-white/20 shadow-lg"
                    style={{ marginTop: idx > 0 ? '-20px' : 0 }}
                  >
                    <img
                      src={cam.mjpegUrl}
                      alt={cam.name}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-1 left-1 bg-black/70 text-white px-1.5 py-0.5 rounded text-xs">
                      {cam.name}
                    </div>
                  </div>
                ))}
            </div>
            
            {/* Main camera label */}
            {activeCamera && (
              <div className="absolute bottom-4 left-4 bg-black/70 text-white px-3 py-1 rounded-md text-sm">
                {cameras.find(c => c.id === activeCamera)?.name}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
        <div>
          Layout: <span className="font-medium capitalize">{layout}</span>
        </div>
        <div>
          {activeCameras.length} of {cameras.length} cameras активных
        </div>
      </div>
    </div>
  );
}
