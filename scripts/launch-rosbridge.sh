#!/bin/bash

# Launch only rosbridge server
# Useful when Gazebo is already running

echo "🔌 Launching Rosbridge Server"
echo "=============================="
echo ""

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

# Configuration
PORT=${1:-9090}

# Check ROS 2
if ! command -v ros2 &> /dev/null; then
    echo "❌ ROS 2 not found!"
    exit 1
fi

# Source ROS 2
source /opt/ros/humble/setup.bash

# Check workspace
if [ -f ~/ros2_ws/install/setup.bash ]; then
    source ~/ros2_ws/install/setup.bash
fi

echo "🚀 Starting Rosbridge..."
echo "  Port: $PORT"
echo "  URL: ws://localhost:$PORT"
echo ""

# Launch rosbridge
ros2 launch rosbridge_server rosbridge_websocket_launch.xml port:=$PORT
