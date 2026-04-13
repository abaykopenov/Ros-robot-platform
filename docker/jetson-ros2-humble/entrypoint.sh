#!/bin/bash
set -e

# ROS 2 Humble entrypoint for Jetson

# Source ROS 2
source /opt/ros/humble/install/setup.bash

# Source rosbridge workspace
if [ -f /rosbridge_ws/install/setup.bash ]; then
    source /rosbridge_ws/install/setup.bash
fi

# Source robot workspace if it exists
if [ -f /ros2_ws/install/setup.bash ]; then
    source /ros2_ws/install/setup.bash
fi

# Set environment
export ROS_DOMAIN_ID=${ROS_DOMAIN_ID:-0}
export ROS_LOCALHOST_ONLY=${ROS_LOCALHOST_ONLY:-0}

# Default: run rosbridge server
if [ $# -eq 0 ]; then
    echo "Starting rosbridge_server on port 9090..."
    exec ros2 launch rosbridge_server rosbridge_websocket_launch.xml port:=9090
fi

# Execute command
exec "$@"
