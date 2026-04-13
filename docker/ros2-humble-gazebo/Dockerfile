# ROS 2 Humble + Gazebo + TurtleBot3 + rosbridge
FROM ros:humble-ros-base-jammy

LABEL maintainer="ros-robot-platform"
LABEL description="ROS 2 Humble with Gazebo, TurtleBot3 simulation, and rosbridge"

# Avoid interactive prompts during build
ENV DEBIAN_FRONTEND=noninteractive
ENV ROS_DISTRO=humble

# Install system dependencies
RUN apt-get update && apt-get install -y \
    # Development tools
    git \
    wget \
    curl \
    python3-pip \
    python3-colcon-common-extensions \
    python3-rosdep \
    python3-vcstool \
    build-essential \
    # Gazebo and simulation
    gazebo \
    ros-${ROS_DISTRO}-gazebo-ros-pkgs \
    ros-${ROS_DISTRO}-gazebo-ros2-control \
    # TurtleBot3 packages
    ros-${ROS_DISTRO}-turtlebot3 \
    ros-${ROS_DISTRO}-turtlebot3-bringup \
    ros-${ROS_DISTRO}-turtlebot3-cartographer \
    ros-${ROS_DISTRO}-turtlebot3-description \
    ros-${ROS_DISTRO}-turtlebot3-gazebo \
    ros-${ROS_DISTRO}-turtlebot3-navigation2 \
    ros-${ROS_DISTRO}-turtlebot3-simulations \
    # Navigation
    ros-${ROS_DISTRO}-navigation2 \
    ros-${ROS_DISTRO}-nav2-bringup \
    ros-${ROS_DISTRO}-nav2-simple-commander \
    # ROS Bridge
    ros-${ROS_DISTRO}-rosbridge-suite \
    ros-${ROS_DISTRO}-rosbridge-server \
    ros-${ROS_DISTRO}-rosbridge-library \
    ros-${ROS_DISTRO}-rosapi \
    # TF and visualization
    ros-${ROS_DISTRO}-tf2-ros \
    ros-${ROS_DISTRO}-tf2-tools \
    ros-${ROS_DISTRO}-robot-state-publisher \
    ros-${ROS_DISTRO}-joint-state-publisher \
    ros-${ROS_DISTRO}-joint-state-publisher-gui \
    ros-${ROS_DISTRO}-xacro \
    # Camera and sensors
    ros-${ROS_DISTRO}-image-transport \
    ros-${ROS_DISTRO}-image-transport-plugins \
    ros-${ROS_DISTRO}-camera-info-manager \
    ros-${ROS_DISTRO}-v4l2-camera \
    # Teleop
    ros-${ROS_DISTRO}-teleop-twist-keyboard \
    ros-${ROS_DISTRO}-teleop-twist-joy \
    # Additional utilities
    ros-${ROS_DISTRO}-diagnostic-aggregator \
    ros-${ROS_DISTRO}-diagnostic-updater \
    ros-${ROS_DISTRO}-diagnostic-msgs \
    ros-${ROS_DISTRO}-sensor-msgs-py \
    # Cleanup
    && rm -rf /var/lib/apt/lists/*

# Initialize rosdep
RUN rosdep init || echo "rosdep already initialized" && \
    rosdep update

# Create workspace for robot packages
WORKDIR /ros2_ws
RUN mkdir -p src

# Set environment variables
ENV TURTLEBOT3_MODEL=burger
ENV ROS_BRIDGE_PORT=9090
ENV GAZEBO_MODEL_PATH=/opt/ros/${ROS_DISTRO}/share/turtlebot3_gazebo/models:${GAZEBO_MODEL_PATH}

# Copy launch scripts
COPY launch/ /ros2_ws/launch/
COPY entrypoint.sh /ros2_ws/
RUN chmod +x /ros2_ws/entrypoint.sh

# Expose ports
# 9090 - rosbridge WebSocket
# 11311 - ROS Master (for ROS1 compatibility, not used in ROS2)
# 5000 - Gazebo (if running GUI)
EXPOSE 9090 11311

# Set entrypoint
ENTRYPOINT ["/ros2_ws/entrypoint.sh"]
CMD ["ros2", "launch", "rosbridge_server", "rosbridge_websocket_launch.xml", "port:=9090"]
