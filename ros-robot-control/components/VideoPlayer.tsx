'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useRosStore } from '@/store/ros-store';
import { cn } from '@/lib/utils';
import { Camera, Eye, Maximize2, Minimize2, RefreshCw, PictureInPicture2 } from 'lucide-react';

interface CameraMode {
  id: string;
  label: string;
  topic: string;
  description: string;
}

const CAMERA_MODES: CameraMode[] = [
  { id: 'rgb', label: '📷 Фронт', topic: '/camera/rgb/image_raw', description: 'RGB камера' },
  { id: 'rear', label: '🔙 Зад', topic: '/camera_rear/image_raw', description: 'Задняя камера' },
  { id: 'depth', label: '📏 Глубина', topic: '/camera/depth/image_color', description: 'Карта глубины' },
];

/** Kill a MJPEG stream by clearing img.src and removing from DOM */
function killImg(ref: React.MutableRefObject<HTMLImageElement | null>) {
  if (ref.current) {
    ref.current.onload = null;
    ref.current.onerror = null;
    ref.current.src = '';
    if (ref.current.parentNode) {
      ref.current.parentNode.removeChild(ref.current);
    }
    ref.current = null;
  }
}

/** Create a new MJPEG <img> in container */
function createImg(
  container: HTMLDivElement,
  ref: React.MutableRefObject<HTMLImageElement | null>,
  url: string,
  className: string,
  onLoad?: () => void,
  onError?: () => void,
) {
  killImg(ref);
  const img = document.createElement('img');
  img.className = className;
  img.alt = 'camera';
  if (onLoad) img.onload = onLoad;
  if (onError) img.onerror = onError;
  img.src = url;
  container.appendChild(img);
  ref.current = img;
}

export function VideoPlayer() {
  const { status } = useRosStore();
  const [mainCamera, setMainCamera] = useState('rgb');
  const [quality, setQuality] = useState(30);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [showPip, setShowPip] = useState(true);
  const [pipCamera, setPipCamera] = useState('rear');

  const mainContainerRef = useRef<HTMLDivElement>(null);
  const pipContainerRef = useRef<HTMLDivElement>(null);
  const mainImgRef = useRef<HTMLImageElement | null>(null);
  const pipImgRef = useRef<HTMLImageElement | null>(null);

  // Store quality in ref so changes don't trigger stream restart
  const qualityRef = useRef(quality);
  useEffect(() => { qualityRef.current = quality; }, [quality]);

  const videoServerBase = typeof window !== 'undefined'
    ? `http://${window.location.hostname}:8080`
    : 'http://localhost:8080';

  const mainMode = CAMERA_MODES.find(m => m.id === mainCamera) || CAMERA_MODES[0];
  const pipMode = CAMERA_MODES.find(m => m.id === pipCamera) || CAMERA_MODES[1];

  // Auto-detect working front camera topic (rgb vs color differs by launch mode)
  const [frontTopic, setFrontTopic] = useState('/camera/rgb/image_raw');
  useEffect(() => {
    if (status !== 'connected') return;
    // Probe which topic actually has frames via snapshot
    const probe = new Image();
    probe.onload = () => {
      if (probe.naturalWidth > 0) {
        setFrontTopic('/camera/rgb/image_raw');
      }
    };
    probe.onerror = () => {
      setFrontTopic('/camera/color/image_raw');
    };
    // Use snapshot (single frame) to test - faster than stream
    probe.src = `${videoServerBase}/snapshot?topic=/camera/rgb/image_raw&quality=10&width=64&height=48&_=${Date.now()}`;
    
    return () => { probe.onload = null; probe.onerror = null; probe.src = ''; };
  }, [status, videoServerBase]);

  // Build effective topic for main camera
  const getEffectiveTopic = (cameraId: string) => {
    if (cameraId === 'rgb') return frontTopic;
    return CAMERA_MODES.find(m => m.id === cameraId)?.topic || frontTopic;
  };

  // Main stream: depends only on status + mainCamera + detected topic
  useEffect(() => {
    if (status !== 'connected' || !mainContainerRef.current) {
      killImg(mainImgRef);
      return;
    }

    const container = mainContainerRef.current;
    const topic = getEffectiveTopic(mainCamera);
    const q = qualityRef.current;
    const url = `${videoServerBase}/stream?topic=${topic}&type=mjpeg&quality=${q}&width=640&height=480`;

    const timer = setTimeout(() => {
      setIsLoading(true);
      setHasError(false);
      createImg(
        container, mainImgRef, url,
        'w-full h-full object-contain',
        () => { setIsLoading(false); setHasError(false); },
        () => { setIsLoading(false); setHasError(true); },
      );
    }, 300);

    return () => { clearTimeout(timer); killImg(mainImgRef); };
  }, [status, mainCamera, frontTopic, videoServerBase]);

  // PIP stream: depends only on status + pipCamera + showPip
  useEffect(() => {
    if (status !== 'connected' || !showPip || !pipContainerRef.current) {
      killImg(pipImgRef);
      return;
    }

    const container = pipContainerRef.current;
    const topic = CAMERA_MODES.find(m => m.id === pipCamera)?.topic || CAMERA_MODES[1].topic;

    const timer = setTimeout(() => {
      const url = `${videoServerBase}/stream?topic=${topic}&type=mjpeg&quality=20&width=320&height=240&_=${Date.now()}`;
      createImg(container, pipImgRef, url, 'w-full h-full object-cover rounded');
    }, 300);

    return () => { clearTimeout(timer); killImg(pipImgRef); };
  }, [status, pipCamera, showPip, videoServerBase]);

  // Quality change — debounced restart of main stream only (skip initial render!)
  const isFirstQualityRender = useRef(true);
  useEffect(() => {
    if (isFirstQualityRender.current) {
      isFirstQualityRender.current = false;
      return;
    }
    if (status !== 'connected' || !mainContainerRef.current) return;

    const timer = setTimeout(() => {
      const topic = CAMERA_MODES.find(m => m.id === mainCamera)?.topic || CAMERA_MODES[0].topic;
      const url = `${videoServerBase}/stream?topic=${topic}&type=mjpeg&quality=${quality}&width=640&height=480`;
      setIsLoading(true);
      createImg(
        mainContainerRef.current!, mainImgRef, url,
        'w-full h-full object-contain',
        () => { setIsLoading(false); setHasError(false); },
        () => { setIsLoading(false); setHasError(true); },
      );
    }, 600);

    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality]);

  const handleRefresh = () => {
    // Force restart both streams
    setMainCamera(prev => prev); // Trigger re-render
    if (status === 'connected' && mainContainerRef.current) {
      const topic = mainMode.topic;
      const url = `${videoServerBase}/stream?topic=${topic}&type=mjpeg&quality=${quality}&width=640&height=480&_=${Date.now()}`;
      createImg(
        mainContainerRef.current, mainImgRef, url,
        'w-full h-full object-contain',
        () => { setIsLoading(false); setHasError(false); },
        () => { setIsLoading(false); setHasError(true); },
      );
    }
    if (status === 'connected' && showPip && pipContainerRef.current) {
      const topic = pipMode.topic;
      const url = `${videoServerBase}/stream?topic=${topic}&type=mjpeg&quality=20&width=320&height=240&_=${Date.now()}`;
      createImg(pipContainerRef.current, pipImgRef, url, 'w-full h-full object-cover rounded');
    }
  };

  const swapCameras = () => {
    const oldMain = mainCamera;
    const oldPip = pipCamera;
    setMainCamera(oldPip);
    setPipCamera(oldMain);
  };

  const pipOptions = CAMERA_MODES.filter(m => m.id !== mainCamera);

  return (
    <div className={cn(
      "border rounded-lg bg-card overflow-hidden",
      isFullscreen && "fixed inset-4 z-50"
    )}>
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-border">
        <div className="flex items-center gap-2">
          <Camera className="w-5 h-5 text-primary" />
          <h2 className="font-semibold">Камеры</h2>
          {status === 'connected' && !hasError && !isLoading && (
            <span className="text-xs text-green-500 flex items-center gap-1">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              LIVE
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowPip(!showPip)}
            className={cn(
              "p-1.5 rounded-md transition-colors",
              showPip ? "bg-primary/20 text-primary" : "hover:bg-accent text-muted-foreground"
            )}
            title="Картинка-в-картинке"
          >
            <PictureInPicture2 className="w-4 h-4" />
          </button>
          <button onClick={handleRefresh} className="p-1.5 hover:bg-accent rounded-md transition-colors" title="Обновить">
            <RefreshCw className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <Eye className="w-3 h-3" />
            <span>{quality}%</span>
          </div>
          <input
            type="range" min="10" max="80" step="5" value={quality}
            onChange={(e) => setQuality(parseInt(e.target.value))}
            className="w-16 h-1 bg-muted rounded-lg appearance-none cursor-pointer"
          />
          <button
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-1.5 hover:bg-accent rounded-md transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Camera Selection Tabs */}
      <div className="flex border-b border-border">
        {CAMERA_MODES.map(mode => (
          <button
            key={mode.id}
            onClick={() => setMainCamera(mode.id)}
            className={cn(
              "flex-1 py-2 px-3 text-xs font-medium transition-colors",
              mainCamera === mode.id
                ? "text-primary border-b-2 border-primary bg-primary/5"
                : "text-muted-foreground hover:text-foreground hover:bg-accent/50"
            )}
          >
            {mode.label}
          </button>
        ))}
      </div>

      {/* Video Area */}
      <div className={cn(
        "relative bg-black",
        isFullscreen ? "flex-1 h-[calc(100vh-160px)]" : "aspect-video"
      )}>
        {status !== 'connected' ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center">
              <Camera className="w-12 h-12 text-muted-foreground mx-auto mb-2" />
              <p className="text-muted-foreground text-sm">Подключитесь к ROS</p>
            </div>
          </div>
        ) : (
          <>
            {/* Main stream container */}
            <div ref={mainContainerRef} className="w-full h-full" />

            {/* PIP overlay */}
            {showPip && (
              <div
                className="absolute top-3 right-3 w-[180px] h-[135px] border-2 border-white/30 rounded-lg overflow-hidden shadow-2xl bg-black cursor-pointer group"
                onClick={swapCameras}
                title="Нажмите чтобы поменять камеры местами"
              >
                <div ref={pipContainerRef} className="w-full h-full" />
                <div className="absolute bottom-0 left-0 right-0 bg-black/70 text-white text-[9px] px-2 py-0.5 flex justify-between items-center">
                  <span>{pipMode.label}</span>
                  <select
                    className="bg-transparent text-white text-[9px] outline-none cursor-pointer"
                    value={pipCamera}
                    onChange={(e) => { e.stopPropagation(); setPipCamera(e.target.value); }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {pipOptions.map(m => (
                      <option key={m.id} value={m.id} className="bg-black">{m.description}</option>
                    ))}
                  </select>
                </div>
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                  <RefreshCw className="w-5 h-5 text-white" />
                </div>
              </div>
            )}

            {/* Loading */}
            {isLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50 pointer-events-none">
                <div className="text-center text-white">
                  <RefreshCw className="w-8 h-8 mx-auto mb-2 animate-spin" />
                  <p className="text-sm">Загрузка {mainMode.description}...</p>
                </div>
              </div>
            )}

            {/* Error */}
            {hasError && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/80">
                <div className="text-center text-white">
                  <Camera className="w-10 h-10 mx-auto mb-2 text-red-400" />
                  <p className="text-sm text-red-400">Камера недоступна</p>
                  <button onClick={handleRefresh} className="mt-3 px-3 py-1.5 bg-primary text-primary-foreground rounded text-sm">
                    Повторить
                  </button>
                </div>
              </div>
            )}

            {/* Badge */}
            <div className="absolute bottom-3 left-3 bg-black/70 text-white px-3 py-1.5 rounded-md text-xs pointer-events-none">
              <div className="font-medium">{mainMode.description}</div>
              <div className="text-gray-400 font-mono text-[10px]">{mainMode.topic}</div>
            </div>
          </>
        )}
      </div>

      {/* Footer */}
      <div className="p-2 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
        <span>Основная: <span className="font-mono">{mainMode.topic}</span></span>
        {showPip && <span>PIP: <span className="font-mono">{pipMode.topic}</span></span>}
        <span>MJPEG • {quality}%</span>
      </div>
    </div>
  );
}
