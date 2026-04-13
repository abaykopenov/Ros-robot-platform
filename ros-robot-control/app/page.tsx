'use client';

import { RosConnection } from '@/components/RosConnection';
import { TopicMonitor } from '@/components/TopicMonitor';
import { KeyboardTeleop } from '@/components/KeyboardTeleop';
import { VirtualJoystick } from '@/components/VirtualJoystick';
import { GamepadTeleop } from '@/components/GamepadTeleop';
import { EmergencyStop } from '@/components/EmergencyStop';
import { OdometryPanel } from '@/components/OdometryPanel';
import { BatteryPanel } from '@/components/BatteryPanel';
import { IMUPanel } from '@/components/IMUPanel';
import { VideoPlayer } from '@/components/VideoPlayer';
import { ThreeJSViewer } from '@/components/ThreeJSViewer';

import { NavigationMap } from '@/components/NavigationMap';
import { DiagnosticsPanel } from '@/components/DiagnosticsPanel';
import { RecordingPlayback } from '@/components/RecordingPlayback';
import { MissionPlanner } from '@/components/MissionPlanner';
import { ObstacleWarning } from '@/components/ObstacleWarning';
import { RealtimePlot } from '@/components/RealtimePlot';
import { TopicInspector } from '@/components/TopicInspector';
import { SpeedProfiles, SoundAlerts, CameraScreenshot, StatisticsPanel } from '@/components/QuickFeatures';
import { Bot, Settings, Video, Map, Wrench, Eye, Activity, Database } from 'lucide-react';
import { useState } from 'react';

export default function Home() {
  const [activeTab, setActiveTab] = useState<'visualization' | 'sensors' | 'navigation' | 'diagnostics'>('visualization');

  return (
    <main className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-primary rounded-lg">
                <Bot className="w-6 h-6 text-primary-foreground" />
              </div>
              <div>
                <h1 className="text-xl font-bold">Управление роботом</h1>
                <p className="text-xs text-muted-foreground">
                  Веб-платформа управления роботом
                </p>
              </div>
            </div>
            
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const host = window.location.hostname;
                  const wsUrl = `ws://${host}:9090`;
                  window.open('https://app.foxglove.dev/', '_blank');
                  alert(`Foxglove Studio открыт!\n\nДля подключения:\n1. Нажмите "Open connection"\n2. Выберите "Rosbridge (ROS 1)"\n3. Введите: ${wsUrl}\n4. Нажмите "Open"`);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-md text-sm font-medium transition-colors"
                title="Открыть RViz в браузере"
              >
                <Eye className="w-4 h-4" />
                RViz
              </button>
              <CameraScreenshot />
              <SoundAlerts />
              <button className="p-2 hover:bg-accent rounded-md transition-colors">
                <Settings className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="container mx-auto px-4 py-6">
        {/* Connection Panel */}
        <section className="mb-6">
          <RosConnection />
        </section>

        {/* Tab Navigation */}
        <div className="flex gap-1 mb-6 p-1 bg-muted rounded-lg">
          <button
            onClick={() => setActiveTab('visualization')}
            className={"flex-1 py-2 px-4 rounded-md text-sm font-medium transition-colors flex items-center justify-center gap-2 " + 
              (activeTab === 'visualization' ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            <Video className="w-4 h-4" />
            Визуализация
          </button>
          <button
            onClick={() => setActiveTab('navigation')}
            className={"flex-1 py-2 px-4 rounded-md text-sm font-medium transition-colors flex items-center justify-center gap-2 " + 
              (activeTab === 'navigation' ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            <Map className="w-4 h-4" />
            Навигация
          </button>
          <button
            onClick={() => setActiveTab('sensors')}
            className={"flex-1 py-2 px-4 rounded-md text-sm font-medium transition-colors flex items-center justify-center gap-2 " + 
              (activeTab === 'sensors' ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            <Activity className="w-4 h-4" />
            Датчики
          </button>
          <button
            onClick={() => setActiveTab('diagnostics')}
            className={"flex-1 py-2 px-4 rounded-md text-sm font-medium transition-colors flex items-center justify-center gap-2 " + 
              (activeTab === 'diagnostics' ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            <Database className="w-4 h-4" />
            Инспектор
          </button>
        </div>

        {/* Dashboard Content Based on Tab */}
        {activeTab === 'visualization' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Main Content Area */}
            <div className="lg:col-span-2 space-y-6">
              {/* Video Player */}
              <VideoPlayer />

              {/* 3D Point Cloud Visualization */}
              <ThreeJSViewer />

              {/* Sensor Data Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <OdometryPanel />
                <BatteryPanel />
              </div>

              {/* IMU Data - Phase 3 */}
              <IMUPanel />
            </div>

            {/* Sidebar - Controls */}
            <div className="space-y-4">
              {/* Emergency Stop - Always on top */}
              <EmergencyStop />

              {/* Speed Profiles */}
              <SpeedProfiles />

              {/* Obstacle Avoidance Status */}
              <ObstacleWarning />

              {/* Teleoperation Controls */}
              <div className="space-y-4">
                <KeyboardTeleop />
                <VirtualJoystick />
                <GamepadTeleop />
              </div>

              {/* Statistics */}
              <StatisticsPanel />

              {/* Topic Monitor */}
              <TopicMonitor />
            </div>
          </div>
        )}

        {activeTab === 'navigation' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Navigation Map - Phase 4 */}
            <div className="lg:col-span-2">
              <NavigationMap />
            </div>

            {/* Mission Planner - Phase 4 */}
            <div className="space-y-6">
              <MissionPlanner />
              
              {/* Recording Playback - Phase 4 */}
              <RecordingPlayback />
            </div>
          </div>
        )}

        {activeTab === 'sensors' && (
          <div className="space-y-6">
            {/* Real-time plots */}
            <RealtimePlot />

            {/* Sensor panels */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <OdometryPanel />
              <BatteryPanel />
              <IMUPanel />
            </div>

            {/* Diagnostics */}
            <DiagnosticsPanel />
          </div>
        )}

        {activeTab === 'diagnostics' && (
          <div className="space-y-6">
            {/* Topic Inspector */}
            <TopicInspector />
          </div>
        )}
      </div>

      {/* Footer */}
      <footer className="border-t border-border mt-12 py-6">
        <div className="container mx-auto px-4">
          <div className="flex justify-between items-center text-sm text-muted-foreground">
            <p>Платформа управления роботом v0.4.0</p>
            <p>WheelTec ROS</p>
          </div>
        </div>
      </footer>
    </main>
  );
}
