# ROS 2 Humble for NVIDIA Jetson (JetPack 5.x / L4T R35.x)
# Based on dustynv/ros which is pre-built and tested for Jetson
FROM dustynv/ros:humble-desktop-l4t-r35.4.1

LABEL maintainer="ros-robot-platform"
LABEL description="ROS 2 Humble with rosbridge for Jetson Orin NX"

ENV DEBIAN_FRONTEND=noninteractive

# Fix expired ROS GPG key, then install system dependencies
RUN curl -sSL https://raw.githubusercontent.com/ros/rosdistro/master/ros.asc | apt-key add - && \
    apt-get update --allow-insecure-repositories && \
    apt-get install -y --allow-unauthenticated --no-install-recommends \
    git \
    wget \
    curl \
    python3-pip \
    python3-colcon-common-extensions \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Install rosbridge dependencies via pip
RUN pip3 install --no-cache-dir \
    twisted \
    autobahn \
    cbor \
    pyOpenSSL \
    service_identity \
    tornado \
    pymongo \
    bson \
    Pillow

# Build rosbridge_suite from source (pinned to Python 3.8 compatible version)
WORKDIR /rosbridge_ws/src
RUN git clone --depth 1 --single-branch -b 1.3.2 https://github.com/RobotWebTools/rosbridge_suite.git && \
    find rosbridge_suite -name "CMakeLists.txt" -exec sed -i '/ament_cmake_mypy/d; /ament_mypy/d' {} \;

WORKDIR /rosbridge_ws
RUN /bin/bash -c "source /opt/ros/humble/install/setup.bash && \
    colcon build --symlink-install --cmake-args -DCMAKE_BUILD_TYPE=Release"

# Create workspace for robot packages
WORKDIR /ros2_ws
RUN mkdir -p src

# Set environment variables
ENV TURTLEBOT3_MODEL=burger
ENV ROS_BRIDGE_PORT=9090
ENV ROS_DOMAIN_ID=0
ENV ROS_LOCALHOST_ONLY=0

# Copy entrypoint
COPY entrypoint.sh /ros2_ws/
RUN chmod +x /ros2_ws/entrypoint.sh

# Expose ports
EXPOSE 9090

ENTRYPOINT ["/ros2_ws/entrypoint.sh"]
CMD ["ros2", "launch", "rosbridge_server", "rosbridge_websocket_launch.xml", "port:=9090"]
