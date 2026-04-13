#!/bin/bash

# Launch full ROS 2 + Gazebo + TurtleBot3 simulation with rosbridge
# This script launches everything needed for testing

set -e

echo "🚀 Launching ROS 2 Robot Simulation"
echo "===================================="
echo ""

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Configuration
ROS_DISTRO=${ROS_DISTRO:-humble}
WORKSPACE=${WORKSPACE:-~/ros2_ws}
TURTLEBOT3_MODEL=${TURTLEBOT3_MODEL:-burger}
ROSBRIDGE_PORT=${ROSBRIDGE_PORT:-9090}

# Check if ROS 2 is installed
if ! command -v ros2 &> /dev/null; then
    echo -e "${RED}❌ ROS 2 not found!${NC}"
    echo "Please install ROS 2 Humble first:"
    echo "  See docs/ROS2-SETUP.md for instructions"
    exit 1
fi

echo -e "${GREEN}✓ ROS 2 found${NC}"
echo "  Distro: $ROS_DISTRO"
echo "  Workspace: $WORKSPACE"
echo "  Robot Model: $TURTLEBOT3_MODEL"
echo "  Rosbridge Port: $ROSBRIDGE_PORT"
echo ""

# Source ROS 2
echo "📦 Sourcing ROS 2..."
source /opt/ros/$ROS_DISTRO/setup.bash

# Source workspace if it exists
if [ -f "$WORKSPACE/install/setup.bash" ]; then
    echo "📦 Sourcing workspace..."
    source $WORKSPACE/install/setup.bash
fi

echo -e "${GREEN}✓ Environment ready${NC}"
echo ""

# Function to cleanup on exit
cleanup() {
    echo ""
    echo -e "${YELLOW}🛑 Stopping simulation...${NC}"
    
    # Kill Gazebo if running
    if pgrep -x "gzserver" > /dev/null; then
        echo "  Stopping Gazebo server..."
        killall -9 gzserver 2>/dev/null || true
    fi
    
    if pgrep -x "gzclient" > /dev/null; then
        echo "  Stopping Gazebo client..."
        killall -9 gzclient 2>/dev/null || true
    fi
    
    # Kill rosbridge
    if pgrep -f "rosbridge_websocket" > /dev/null; then
        echo "  Stopping rosbridge..."
        killall -9 rosbridge_websocket 2>/dev/null || true
    fi
    
    echo -e "${GREEN}✓ Simulation stopped${NC}"
}

# Set trap to cleanup on exit
trap cleanup EXIT INT TERM

# Launch Gazebo in background
echo "🌍 Starting Gazebo simulation..."
export TURTLEBOT3_MODEL=$TURTLEBOT3_MODEL
ros2 launch turtlebot3_gazebo turtlebot3_world.launch.py &
GAZEBO_PID=$!

echo -e "${GREEN}✓ Gazebo started (PID: $GAZEBO_PID)${NC}"
echo ""

# Wait for Gazebo to initialize
echo "⏳ Waiting for Gazebo to initialize (10s)..."
sleep 10

# Check if Gazebo is running
if ! ps -p $GAZEBO_PID > /dev/null; then
    echo -e "${RED}❌ Gazebo failed to start!${NC}"
    exit 1
fi

echo -e "${GREEN}✓ Gazebo is running${NC}"
echo ""

# Launch rosbridge
echo "🔌 Starting rosbridge server on port $ROSBRIDGE_PORT..."
ros2 launch rosbridge_server rosbridge_websocket_launch.xml port:=$ROSBRIDGE_PORT &
ROSBRIDGE_PID=$!

echo -e "${GREEN}✓ Rosbridge started (PID: $ROSBRIDGE_PID)${NC}"
echo ""

# Wait for rosbridge
echo "⏳ Waiting for rosbridge to initialize (5s)..."
sleep 5

# Check if rosbridge is running
if ! ps -p $ROSBRIDGE_PID > /dev/null; then
    echo -e "${RED}❌ Rosbridge failed to start!${NC}"
    exit 1
fi

echo -e "${GREEN}✓ Rosbridge is running${NC}"
echo ""

# Display info
echo "===================================="
echo -e "${GREEN}🎉 Simulation is ready!${NC}"
echo "===================================="
echo ""
echo "Configuration:"
echo "  ROS Bridge: ws://localhost:$ROSBRIDGE_PORT"
echo "  Dashboard:  http://localhost:3000"
echo ""
echo "Available Topics:"
echo "  /cmd_vel       - Velocity commands"
echo "  /odom          - Odometry"
echo "  /scan          - Laser scan"
echo "  /camera/image_raw - Camera feed"
echo "  /tf            - Transforms"
echo ""
echo "Commands:"
echo "  ros2 topic list              - List all topics"
echo "  ros2 topic echo /odom        - View odometry"
echo "  ros2 run turtlebot3_teleop teleop_keyboard  - Manual control"
echo ""
echo -e "${YELLOW}Press Ctrl+C to stop simulation${NC}"
echo ""

# Keep script running
wait $GAZEBO_PID $ROSBRIDGE_PID
