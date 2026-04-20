#!/bin/bash
#
# ROS Robot Platform — Remote PC Script
# Runs heavy computation on your PC (WSL2/Linux), robot runs only drivers.
#
# Usage:
#   ./start-remote-pc.sh slam [ROBOT_IP]
#   ./start-remote-pc.sh nav  [ROBOT_IP] [MAP_FILE]
#
# Prerequisites:
#   - ROS Noetic installed (see docs/remote-pc-setup.md)
#   - Robot running: ./start-jetson.sh remote
#

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

MODE="${1:-slam}"
ROBOT_IP="${2:-100.86.110.73}"

echo -e "${CYAN}╔══════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║   🖥️  ROS Remote PC — Heavy Computation     ║${NC}"
echo -e "${CYAN}║   Robot sends data, PC does the thinking     ║${NC}"
echo -e "${CYAN}╚══════════════════════════════════════════════╝${NC}"
echo ""

# --- Detect PC IP ---
# Prefer Tailscale IP (works through NAT/WSL2)
PC_IP=$(tailscale ip -4 2>/dev/null || echo "")
if [ -z "$PC_IP" ]; then
    # Fallback: try regular interface
    PC_IP=$(ip -4 addr show | grep -oP 'inet \K[\d.]+' | grep -v '127.0.0.1' | grep -v '172\.' | head -1)
fi
if [ -z "$PC_IP" ]; then
    echo -e "${RED}✗ Cannot detect PC IP address${NC}"
    echo "  Set manually: export ROS_IP=<your_ip>"
    exit 1
fi

echo -e "${BLUE}  Robot IP:  ${YELLOW}${ROBOT_IP}${NC}"
echo -e "${BLUE}  PC IP:     ${YELLOW}${PC_IP}${NC}"
echo -e "${BLUE}  Mode:      ${YELLOW}${MODE}${NC}"
echo ""

# --- Check ROS ---
if [ ! -f /opt/ros/noetic/setup.bash ]; then
    echo -e "${RED}✗ ROS Noetic not found!${NC}"
    echo "  Install it first — see docs/remote-pc-setup.md"
    exit 1
fi

source /opt/ros/noetic/setup.bash

# --- Configure ROS Multi-Machine ---
export ROS_MASTER_URI=http://${ROBOT_IP}:11311
export ROS_IP=${PC_IP}
export ROS_HOSTNAME=${PC_IP}

echo -e "${BLUE}  ROS_MASTER_URI=${ROS_MASTER_URI}${NC}"
echo -e "${BLUE}  ROS_IP=${ROS_IP}${NC}"
echo ""

# --- Test connection to robot ---
echo -e "${BLUE}Testing connection to robot...${NC}"
if ! timeout 5 rostopic list &>/dev/null 2>&1; then
    echo -e "${RED}✗ Cannot connect to roscore at ${ROBOT_IP}:11311${NC}"
    echo ""
    echo "  Checklist:"
    echo "  1. Robot running?  ./start-jetson.sh remote"
    echo "  2. Same WiFi network?"
    echo "  3. Firewall?  sudo ufw allow 11311"
    echo "  4. Ping test: ping ${ROBOT_IP}"
    exit 1
fi
echo -e "${GREEN}✓ Connected to ROS master at ${ROBOT_IP}${NC}"

# Check we can see robot topics
TOPIC_COUNT=$(rostopic list 2>/dev/null | wc -l)
echo -e "${GREEN}✓ Found ${TOPIC_COUNT} topics from robot${NC}"

# Verify key topics exist
echo -n "  /scan: "
if rostopic list 2>/dev/null | grep -q "/scan$"; then
    echo -e "${GREEN}✓${NC}"
else
    echo -e "${RED}✗ (LiDAR not running on robot?)${NC}"
fi
echo -n "  /odom: "
if rostopic list 2>/dev/null | grep -q "/odom$"; then
    echo -e "${GREEN}✓${NC}"
else
    echo -e "${RED}✗ (Robot base not running?)${NC}"
fi
echo ""

# --- Cleanup function ---
cleanup() {
    echo ""
    echo -e "${YELLOW}Shutting down remote processes...${NC}"
    kill $(jobs -p) 2>/dev/null || true
    echo -e "${GREEN}✓ Stopped${NC}"
    exit 0
}
trap cleanup SIGINT SIGTERM

# --- Install missing ROS packages ---
check_pkg() {
    if ! rospack find "$1" &>/dev/null 2>&1; then
        echo -e "${YELLOW}  Installing $1...${NC}"
        sudo apt-get install -y "ros-noetic-$1" 2>/dev/null || true
    fi
}

# --- Start services based on mode ---
case "$MODE" in
    slam)
        echo -e "${GREEN}Starting SLAM + Navigation on PC...${NC}"
        
        # Check required packages
        check_pkg gmapping
        check_pkg move-base
        check_pkg teb-local-planner
        check_pkg rosbridge-server
        
        # Start GMapping SLAM
        echo -e "${BLUE}  Launching gmapping SLAM...${NC}"
        rosrun gmapping slam_gmapping \
            scan:=/scan_filtered \
            _xmin:=-5.0 _ymin:=-5.0 _xmax:=5.0 _ymax:=5.0 \
            _delta:=0.05 \
            _maxUrange:=8.0 \
            _particles:=30 \
            _linearUpdate:=0.2 \
            _angularUpdate:=0.15 \
            _temporalUpdate:=3.0 &
        SLAM_PID=$!
        sleep 3
        echo -e "${GREEN}  ✓ SLAM started (PID: $SLAM_PID)${NC}"
        
        # Start move_base (navigation)
        echo -e "${BLUE}  Launching move_base...${NC}"
        
        # Use robot's params if available, otherwise defaults
        PARAMS_DIR="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/params_costmap_car"
        if [ ! -d "$PARAMS_DIR" ]; then
            echo -e "${YELLOW}  Using default navigation params${NC}"
            rosrun move_base move_base \
                cmd_vel:=cmd_vel_raw \
                _base_local_planner:=teb_local_planner/TebLocalPlannerROS &
        else
            rosrun move_base move_base cmd_vel:=cmd_vel_raw \
                _base_local_planner:=teb_local_planner/TebLocalPlannerROS &
        fi
        MOVE_BASE_PID=$!
        sleep 5
        echo -e "${GREEN}  ✓ move_base started (PID: $MOVE_BASE_PID)${NC}"
        
        # Limit speed for SLAM
        echo -e "${BLUE}  Setting SLAM speed limits...${NC}"
        rosrun dynamic_reconfigure dynparam set /move_base/TebLocalPlannerROS max_vel_x 0.25 2>/dev/null || true
        rosrun dynamic_reconfigure dynparam set /move_base/TebLocalPlannerROS max_vel_x_backwards 0.1 2>/dev/null || true
        rosrun dynamic_reconfigure dynparam set /move_base/TebLocalPlannerROS max_vel_theta 1.0 2>/dev/null || true
        echo -e "${GREEN}  ✓ Speed limits set${NC}"
        ;;
    
    nav)
        MAP_FILE="${3:-$HOME/maps/mymap.yaml}"
        echo -e "${GREEN}Starting Navigation on PC (map: ${MAP_FILE})...${NC}"
        
        if [ ! -f "$MAP_FILE" ]; then
            echo -e "${RED}✗ Map file not found: $MAP_FILE${NC}"
            echo "  Usage: ./start-remote-pc.sh nav ROBOT_IP /path/to/map.yaml"
            exit 1
        fi
        
        check_pkg map-server
        check_pkg amcl
        check_pkg move-base
        check_pkg teb-local-planner
        check_pkg rosbridge-server
        
        # Map server
        echo -e "${BLUE}  Launching map_server...${NC}"
        rosrun map_server map_server "$MAP_FILE" &
        sleep 2
        
        # AMCL
        echo -e "${BLUE}  Launching AMCL...${NC}"
        rosrun amcl amcl scan:=/scan_filtered &
        sleep 2
        
        # move_base
        echo -e "${BLUE}  Launching move_base...${NC}"
        rosrun move_base move_base cmd_vel:=cmd_vel_raw &
        sleep 5
        
        echo -e "${GREEN}  ✓ Navigation ready${NC}"
        ;;
esac

# --- Start rosbridge (for web UI) ---
echo -e "${BLUE}  Starting rosbridge...${NC}"
check_pkg rosbridge-server
roslaunch rosbridge_server rosbridge_websocket.launch port:=9090 &
ROSBRIDGE_PID=$!
sleep 3
echo -e "${GREEN}  ✓ rosbridge started on port 9090${NC}"

# --- Collision avoidance ---
AVOIDANCE="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/collision_avoidance.py"
if [ -f "$AVOIDANCE" ]; then
    echo -e "${BLUE}  Launching collision avoidance...${NC}"
    python3 "$AVOIDANCE" _min_distance:=0.45 _slow_distance:=1.0 _use_depth_camera:=false _scan_topic:=/scan_filtered &
    sleep 1
    echo -e "${GREEN}  ✓ Collision avoidance started${NC}"
fi

# --- Robot pose publisher ---
POSE_PUB="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/robot_pose_publisher.py"
if [ -f "$POSE_PUB" ]; then
    python3 "$POSE_PUB" _rate:=5 &
    sleep 1
fi

# --- Web watchdog ---
WATCHDOG="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/web_watchdog.py"
[ -f "$WATCHDOG" ] && python3 "$WATCHDOG" _timeout:=10.0 &

# --- Start Next.js Web UI ---
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
WEB_DIR="$(dirname "$SCRIPT_DIR")/ros-robot-control"

if [ -d "$WEB_DIR" ]; then
    echo -e "${BLUE}  Starting web UI...${NC}"
    cd "$WEB_DIR"
    [ ! -d node_modules ] && npm install --legacy-peer-deps
    npm run dev &
    NEXTJS_PID=$!
    sleep 3
    echo -e "${GREEN}  ✓ Web UI started${NC}"
fi

echo ""
echo -e "${CYAN}╔══════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║   🚀 Remote PC Ready!                        ║${NC}"
echo -e "${CYAN}╠══════════════════════════════════════════════╣${NC}"
echo -e "${CYAN}║${NC}  Mode:       ${YELLOW}${MODE}${NC}"
echo -e "${CYAN}║${NC}  Robot:      ${GREEN}${ROBOT_IP}${NC}"
echo -e "${CYAN}║${NC}  Web UI:     ${GREEN}http://localhost:3000${NC}"
echo -e "${CYAN}║${NC}  rosbridge:  ${GREEN}ws://localhost:9090${NC}"
echo -e "${CYAN}║${NC}  Camera:     ${GREEN}http://${ROBOT_IP}:8080${NC}"
echo -e "${CYAN}║${NC}"
echo -e "${CYAN}║${NC}  Press ${RED}Ctrl+C${NC} to stop"
echo -e "${CYAN}╚══════════════════════════════════════════════╝${NC}"

wait
