#!/bin/bash

# Launch only Gazebo with TurtleBot3
# Useful for debugging or manual testing

echo "🌍 Launching Gazebo Simulation"
echo "=============================="
echo ""

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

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

# Set robot model
export TURTLEBOT3_MODEL=burger

echo "🚀 Starting Gazebo..."
echo "  Model: TurtleBot3 Burger"
echo "  World: turtlebot3_world"
echo ""

# Launch Gazebo
ros2 launch turtlebot3_gazebo turtlebot3_world.launch.py
