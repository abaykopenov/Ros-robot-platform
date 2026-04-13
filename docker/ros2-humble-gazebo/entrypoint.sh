#!/bin/bash
set -e

# ROS 2 Humble entrypoint script

# Source ROS 2
source /opt/ros/humble/setup.bash

# Source workspace if it exists
if [ -f /ros2_ws/install/setup.bash ]; then
    source /ros2_ws/install/setup.bash
fi

# Set environment
export ROS_DOMAIN_ID=${ROS_DOMAIN_ID:-0}
export ROS_LOCALHOST_ONLY=${ROS_LOCALHOST_ONLY:-0}

# Check if we need to run Gazebo
if [ "$1" = "gazebo" ]; then
    echo "Starting Gazebo simulation with TurtleBot3..."
    exec ros2 launch turtlebot3_gazebo turtlebot3_world.launch.py
fi

# Check if we need to run turtlebot3 teleop
if [ "$1" = "teleop" ]; then
    echo "Starting TurtleBot3 teleoperation..."
    exec ros2 run turtlebot3_teleop teleop_keyboard
fi

# Default: run rosbridge server
if [ $# -eq 0 ]; then
    echo "Starting rosbridge_server on port 9090..."
    exec ros2 launch rosbridge_server rosbridge_websocket_launch.xml port:=9090
fi

# Execute command
exec "$@"
