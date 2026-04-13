# ROS 2 Humble Local Setup Guide

## Option 1: Quick Docker Setup (Recommended for Testing)

### Prerequisites
- Docker Desktop installed and running
- macOS or Linux

### Start Simulation

```bash
cd /Users/abay/Documents/ros/ros-robot-platform

# Start ROS 2 + Gazebo only (without Next.js)
docker-compose up ros2

# Or start everything
docker-compose up
```

### Access Simulation
- **Gazebo GUI**: Will open automatically (requires X11 on macOS)
- **ROS Bridge**: `ws://localhost:9090`
- **Dashboard**: `http://localhost:3000`

---

## Option 2: Local ROS 2 Installation

### Step 1: Install ROS 2 Humble

#### macOS (using Homebrew)

```bash
# Install Homebrew if not already installed
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# Install ROS 2 dependencies
brew install cmake python@3.10 numpy eigen poco tinyxml2 console_bridge

# Install ROS 2 Humble (using official formula)
brew install ros/humble/ros2

# Source ROS 2
source /opt/ros/humble/setup.bash
```

#### Ubuntu 22.04 (Native)

```bash
# Add ROS 2 apt repository
sudo apt update && sudo apt install -y curl gnupg lsb-release
sudo curl -sSL https://raw.githubusercontent.com/ros/rosdistro/master/ros.key -o /usr/share/keyrings/ros-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/ros-archive-keyring.gpg] http://packages.ros.org/ros2/ubuntu jammy main" | sudo tee /etc/apt/sources.list.d/ros2.list > /dev/null

# Install ROS 2
sudo apt update
sudo apt install -y ros-humble-desktop ros-humble-ros-base ros-dev-tools

# Source ROS 2
echo "source /opt/ros/humble/setup.bash" >> ~/.bashrc
source ~/.bashrc
```

### Step 2: Install TurtleBot3 Simulation

```bash
# Create workspace
mkdir -p ~/ros2_ws/src
cd ~/ros2_ws/src

# Clone TurtleBot3
git clone -b humble https://github.com/ROBOTIS-GIT/turtlebot3.git
git clone -b humble https://github.com/ROBOTIS-GIT/turtlebot3_simulations.git
git clone -b humble https://github.com/ROBOTIS-GIT/turtlebot3_msgs.git

# Install rosbridge
sudo apt install -y ros-humble-rosbridge-suite ros-humble-rosbridge-server ros-humble-rosapi

# Build workspace
cd ~/ros2_ws
colcon build --symlink-install

# Source workspace
echo "source ~/ros2_ws/install/setup.bash" >> ~/.bashrc
source ~/.bashrc
```

### Step 3: Install Dependencies

```bash
# macOS
brew install gazebo11

# Ubuntu
sudo apt install -y gazebo ros-humble-gazebo-ros-pkgs
```

---

## Launch Simulation

### Method 1: Using Provided Scripts

```bash
cd /Users/abay/Documents/ros/ros-robot-platform

# Launch everything (Gazebo + Robot + Rosbridge)
./scripts/launch-simulation.sh

# Or launch individual components:
./scripts/launch-gazebo.sh      # Just Gazebo
./scripts/launch-rosbridge.sh   # Just rosbridge
```

### Method 2: Manual Launch

```bash
# Terminal 1: Source and launch Gazebo
cd ~/ros2_ws
source install/setup.bash
export TURTLEBOT3_MODEL=burger
ros2 launch turtlebot3_gazebo turtlebot3_world.launch.py

# Terminal 2: Launch rosbridge
cd ~/ros2_ws
source install/setup.bash
ros2 launch rosbridge_server rosbridge_websocket_launch.xml port:=9090

# Terminal 3: Check topics
ros2 topic list
ros2 topic echo /odom
```

---

## Verify Installation

### Test 1: Check ROS 2 Installation

```bash
# Should show ROS 2 version
ros2 --version

# Should list all topics (empty initially)
ros2 topic list
```

### Test 2: Check Gazebo

```bash
# Should open Gazebo window
ros2 launch turtlebot3_gazebo turtlebot3_world.launch.py

# You should see:
# - Gazebo GUI with empty world
# - TurtleBot3 robot spawned
```

### Test 3: Move Robot Manually

```bash
# Terminal 1: Launch simulation
ros2 launch turtlebot3_gazebo turtlebot3_world.launch.py

# Terminal 2: Teleop control
ros2 run turtlebot3_teleop teleop_keyboard

# Use keys to move robot:
# w - forward
# x - backward
# a - left
# d - right
# s - stop
# Space - emergency stop
```

### Test 4: Check Rosbridge

```bash
# Terminal 1: Launch rosbridge
ros2 launch rosbridge_server rosbridge_websocket_launch.xml port:=9090

# Terminal 2: Test WebSocket (using wscat)
npm install -g wscat
wscat -c ws://localhost:9090

# In wscat, try:
{"op": "advertise", "topic": "/test", "type": "std_msgs/String"}
{"op": "publish", "topic": "/test", "msg": {"data": "hello"}}

# Should see messages published
```

---

## Connect Next.js to Simulation

### Step 1: Start ROS 2 Simulation

```bash
# Use Docker (easiest)
cd /Users/abay/Documents/ros/ros-robot-platform
docker-compose up ros2

# Or use local ROS 2
./scripts/launch-simulation.sh
```

### Step 2: Start Next.js

```bash
# Option A: Docker
cd /Users/abay/Documents/ros/ros-robot-platform
docker-compose up nextjs

# Option B: Local development
cd ros-robot-control
npm install
npm run dev
```

### Step 3: Test Connection

1. Open browser: `http://localhost:3000`
2. Click "Connect" with URL: `ws://localhost:9090`
3. Status should turn green
4. Topics should appear in list
5. Try keyboard control (activate, press WASD)
6. Robot should move in Gazebo!

---

## Troubleshooting

### Issue 1: Docker not running

```bash
# macOS
open -a Docker

# Check status
docker ps
```

### Issue 2: Gazebo GUI doesn't open (macOS)

```bash
# Install XQuartz for X11 forwarding
brew install --cask xquartz

# Start XQuartz
open -a XQuartz

# Enable X11 in Docker Desktop preferences
# Settings -> Resources -> Advanced -> Enable "Allow connections from network clients"

# Set DISPLAY
export DISPLAY=host.docker.internal:0

# Run with display forwarding
docker-compose up ros2
```

### Issue 3: Port already in use

```bash
# Find and kill process using port
lsof -ti:9090 | xargs kill -9
lsof -ti:3000 | xargs kill -9
```

### Issue 4: ROS 2 not found

```bash
# Source ROS 2 manually
source /opt/ros/humble/setup.bash

# Or add to .bashrc/.zshrc
echo "source /opt/ros/humble/setup.bash" >> ~/.zshrc
```

### Issue 5: TurtleBot3 model not found

```bash
# Set model environment variable
export TURTLEBOT3_MODEL=burger

# Or add to .bashrc
echo "export TURTLEBOT3_MODEL=burger" >> ~/.bashrc
```

---

## Quick Reference

### Commands

```bash
# Start everything with Docker
docker-compose up

# Start only ROS 2
docker-compose up ros2

# Start only Next.js
docker-compose up nextjs

# Check ROS topics
docker exec ros2-robot-platform ros2 topic list

# View robot camera
docker exec ros2-robot-platform ros2 topic echo /camera/image_raw

# Check odometry
docker exec ros2-robot-platform ros2 topic echo /odom

# Manual control
docker exec -it ros2-robot-platform bash
ros2 run turtlebot3_teleop teleop_keyboard
```

### URLs

| Service | URL | Notes |
|---------|-----|-------|
| Dashboard | http://localhost:3000 | Next.js app |
| ROS Bridge | ws://localhost:9090 | WebSocket |
| Gazebo GUI | (requires display) | 3D simulation |

### File Locations

| File | Location | Purpose |
|------|----------|---------|
| Simulation launch | `ros2_ws/src/robot_bringup/launch/robot_simulation.launch.py` | Launch file |
| Docker compose | `docker-compose.yml` | Orchestration |
| ROS Dockerfile | `docker/ros2-humble-gazebo/Dockerfile` | ROS image |

---

## Next Steps

1. ✅ Start simulation (Docker or local)
2. ✅ Connect Next.js
3. ✅ Test keyboard control
4. ✅ Test virtual joystick
5. ✅ Verify sensor data (odometry, battery)
6. ✅ Test emergency stop
7. ✅ Test auto-reconnect

Ready to test Phase 2 features!
