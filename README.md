# ROS Robot Control Platform

Web-based control platform for ROS 2 robots with real-time video streaming, 3D visualization, and teleoperation.

## Features

- **Real-time Control**: Keyboard, virtual joystick, gamepad support
- **Video Streaming**: WebRTC and WebSocket streaming with <500ms latency
- **3D Visualization**: Full RViz-level visualization in browser (Three.js)
- **Sensor Data**: Live monitoring of all robot sensors
- **ROS 2 Integration**: Native ROS 2 Humble support with rosbridge

## Tech Stack

- **Frontend**: Next.js 14, React 18, TypeScript, Tailwind CSS
- **Backend**: Next.js API Routes, WebSocket
- **ROS**: ROS 2 Humble, rosbridge_suite, roslibjs
- **3D**: Three.js, ros3djs
- **Video**: WebRTC, H.264 encoding
- **State**: Zustand

## Quick Start

### Требования

- Ubuntu 20.04 с ROS 1 Noetic (WheelTec робот)
- Node.js 18+ (для веб-интерфейса)
- Установленный `rosbridge_server`: `sudo apt install ros-noetic-rosbridge-suite`

### 🚀 Запуск (одна команда)

```bash
cd ~/ros/ros-robot-platform && ./start-jetson.sh
```

Скрипт автоматически:
- Определит ROS 1/ROS 2
- Запустит roscore, rosbridge, драйверы робота
- Запустит камеры, лидар, collision avoidance
- Запустит **web watchdog** (защита от потери связи)
- Запустит веб-интерфейс на порту 3000
- Покажет URL для доступа с любого устройства в сети

### Режимы запуска

```bash
# Телеуправление (по умолчанию)
./start-jetson.sh

# Демо — LiDAR + камера + телеуправление + Web UI
./start-jetson.sh demo

# Демо для Unity — без Web UI (больше пропускной способности)
./start-jetson.sh demo-unity

# SLAM — построение карты + навигация
./start-jetson.sh slam

# Навигация по готовой карте
./start-jetson.sh nav
./start-jetson.sh nav /path/to/map.yaml
```

### 🎮 Unity Digital Twin

Для работы с Unity цифровым двойником:

```bash
# На роботе:
./start-jetson.sh demo-unity

# В Unity: нажмите Play
# Подключится к ws://<robot-ip>:9090
```

Подробная инструкция: [`unity-lidar-viewer/README.md`](unity-lidar-viewer/README.md)

### Доступ с другого устройства

После запуска скрипт покажет IP. Откройте в браузере:
```
http://<IP-робота>:3000
```

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    DOCKER ENVIRONMENT                       │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │   ROS 2      │  │  Next.js     │  │   Browser    │      │
│  │   + Gazebo   │  │  (API + UI)  │  │   (Client)   │      │
│  │              │  │              │  │              │      │
│  │ Port: 9090   │  │  Port: 3000  │  │              │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
│         ▲                   │                   ▲            │
│         │                   │                   │            │
│         └───────────────────┴───────────────────┘            │
│                        WebSocket                             │
└─────────────────────────────────────────────────────────────┘
```

## Development Phases

1. **Phase 1**: Infrastructure (✅ Complete)
   - Docker setup with ROS 2 + Gazebo
   - Next.js project scaffold
   - WebSocket connection
   - Basic dashboard layout

2. **Phase 2**: Core Communication (✅ Complete)
   - Teleoperation controls (keyboard, joystick, gamepad)
   - Sensor data display
   - Connection management with auto-reconnect
   - Controller multiplexer (prevents conflicts)

3. **Phase 3**: Video & 3D (✅ Complete)
   - MJPEG streaming
   - Three.js visualization
   - Gamepad support

4. **Phase 4**: Advanced Features (✅ Complete)
   - Navigation with click-to-navigate
   - Point cloud visualization
   - Multi-camera
   - Safety watchdog + E-Stop

5. **Phase 5**: Deployment (🔄 In Progress)
   - Production Docker
   - ARM64 optimization
   - Documentation

## Project Structure

```
ros-robot-platform/
├── docker/
│   └── ros2-humble-gazebo/    # ROS 2 Docker image
├── ros-robot-control/          # Next.js application
│   ├── app/                    # Next.js App Router
│   │   ├── api/ros/route.ts    # ROS API endpoint
│   │   ├── page.tsx            # Dashboard
│   │   └── layout.tsx          # Root layout
│   ├── components/             # React components
│   │   ├── RosConnection.tsx   # Connection status
│   │   └── TopicMonitor.tsx    # Topic viewer
│   ├── lib/                    # Utilities
│   │   ├── ros-client.ts       # ROS client library
│   │   └── utils.ts            # Helpers
│   ├── store/                  # Zustand stores
│   │   └── ros-store.ts        # ROS state
│   └── package.json
├── ros2_ws/                    # ROS 2 workspace
│   └── src/robot_bringup/      # Launch files
└── docker-compose.yml          # Orchestration
```

## ROS Topics

The platform works with standard ROS 2 topics:

- `/cmd_vel` - Velocity commands (geometry_msgs/Twist)
- `/odom` - Odometry (nav_msgs/Odometry)
- `/scan` - Laser scan (sensor_msgs/LaserScan)
- `/camera/image_raw` - Camera feed (sensor_msgs/Image)
- `/tf` - Transforms (tf2_msgs/TFMessage)
- `/battery_state` - Battery status (sensor_msgs/BatteryState)

## Contributing

1. Create a feature branch
2. Make changes
3. Test with Docker
4. Submit PR

## License

MIT License - See LICENSE file

## Acknowledgments

- [RobotWebTools](https://robotwebtools.github.io/) - ROS web libraries
- [TurtleBot3](https://emanual.robotis.com/docs/en/platform/turtlebot3/overview/) - Simulation robot
- [rosbridge_suite](https://github.com/RobotWebTools/rosbridge_suite) - ROS WebSocket bridge
