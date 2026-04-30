#!/bin/bash
# Line Follower Demo - Standalone Launch Script
# WheelTec Senior AKM BS + Jetson Orin NX

RED='\033[0;31m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
MODE="${1:-demo}"
ROSBRIDGE_PORT=9091
WEB_PORT=8081
VIDEO_PORT=8082

# Fix ROS network - use localhost to avoid IP conflicts
export ROS_HOSTNAME=localhost
export ROS_MASTER_URI=http://localhost:11311

# Source ROS + all workspaces
source /opt/ros/noetic/setup.bash
if [ -f /home/wheeltec/wheeltec_robot/devel/setup.bash ]; then
    source /home/wheeltec/wheeltec_robot/devel/setup.bash
fi
export ROS_PACKAGE_PATH="/home/wheeltec/ros/line-follower-ws/src:${ROS_PACKAGE_PATH}"
export PYTHONPATH="/home/wheeltec/ros/line-follower-ws/devel/lib/python3/dist-packages:${PYTHONPATH}"

PIDS=""

cleanup() {
    echo -e "\n${YELLOW}Shutting down...${NC}"
    for p in $PIDS; do
        kill "$p" 2>/dev/null
    done
    sleep 1
    echo -e "${GREEN}Stopped${NC}"
    exit 0
}
trap cleanup INT TERM

echo -e "${CYAN}"
echo "================================================"
echo "   Line Follower - WheelTec AKM"
echo "================================================"
echo -e "${NC}"

# Get robot IP
ROBOT_IP=$(hostname -I | awk '{print $1}')

# Check ROS Master
if timeout 2 rostopic list >/dev/null 2>&1; then
    echo -e "${GREEN}  ROS Master already running${NC}"
else
    echo -e "${BLUE}  Starting ROS Master...${NC}"
    roscore &
    PIDS="$PIDS $!"
    sleep 4
    echo -e "${GREEN}  ROS Master started${NC}"
fi

if [ "$MODE" = "demo" ]; then
    echo -e "${BLUE}  Mode: DEMO${NC}"

    # Robot base
    echo -e "${BLUE}  Starting robot base...${NC}"
    roslaunch turn_on_wheeltec_robot turn_on_wheeltec_robot.launch &
    PIDS="$PIDS $!"
    sleep 4
    echo -e "${GREEN}  Robot base started${NC}"

    # Camera
    echo -e "${BLUE}  Starting camera...${NC}"
    roslaunch turn_on_wheeltec_robot wheeltec_camera.launch &
    PIDS="$PIDS $!"
    sleep 3
    echo -e "${GREEN}  Camera started${NC}"

    # rosbridge
    echo -e "${BLUE}  Starting rosbridge port ${ROSBRIDGE_PORT}...${NC}"
    roslaunch rosbridge_server rosbridge_websocket.launch port:=$ROSBRIDGE_PORT &
    PIDS="$PIDS $!"
    sleep 2
    echo -e "${GREEN}  rosbridge started${NC}"

    # web_video_server
    echo -e "${BLUE}  Starting video server port ${VIDEO_PORT}...${NC}"
    rosrun web_video_server web_video_server _port:=$VIDEO_PORT &
    PIDS="$PIDS $!"
    sleep 1
    echo -e "${GREEN}  Video server started${NC}"

    # Line follower nodes
    echo -e "${BLUE}  Starting line follower...${NC}"
    roslaunch line_follower line_follower.launch &
    PIDS="$PIDS $!"
    sleep 2
    echo -e "${GREEN}  Line follower started${NC}"

    # Web UI
    echo -e "${BLUE}  Starting web UI port ${WEB_PORT}...${NC}"
    python3 -m http.server $WEB_PORT --bind 0.0.0.0 --directory "$SCRIPT_DIR/web" &
    PIDS="$PIDS $!"
    echo -e "${GREEN}  Web UI started${NC}"

    echo ""
    echo -e "${GREEN}================================================${NC}"
    echo -e "${GREEN}  Line Follower Demo Ready!${NC}"
    echo -e "${GREEN}================================================${NC}"
    echo ""
    echo "  Web UI:    http://${ROBOT_IP}:${WEB_PORT}"
    echo "  FPV:       http://${ROBOT_IP}:${VIDEO_PORT}/stream?topic=/fpv/image_raw"
    echo "  Debug:     http://${ROBOT_IP}:${VIDEO_PORT}/stream?topic=/line_debug/image_raw"
    echo "  rosbridge: ws://${ROBOT_IP}:${ROSBRIDGE_PORT}"
    echo ""
    echo "  Press Ctrl+C to stop"
    echo ""

elif [ "$MODE" = "detect" ]; then
    echo -e "${BLUE}  Mode: DETECT ONLY${NC}"
    roslaunch line_follower line_follower.launch &
    PIDS="$PIDS $!"
    echo -e "${GREEN}  Line detection started${NC}"

elif [ "$MODE" = "fpv" ]; then
    echo -e "${BLUE}  Mode: FPV ONLY${NC}"
    rosrun line_follower fpv_stream.py &
    PIDS="$PIDS $!"
    echo -e "${GREEN}  FPV stream started${NC}"

else
    echo "Usage: $0 {demo|detect|fpv}"
    exit 1
fi

# Wait forever
while true; do
    sleep 1
done
