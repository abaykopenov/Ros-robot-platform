#!/bin/bash
#
# ROS Robot Control Platform — Universal Startup Script
# Auto-detects ROS 1 or ROS 2 and launches rosbridge + web UI
#

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
WEB_DIR="$PROJECT_DIR/ros-robot-control"
ROSBRIDGE_PORT=9090

echo -e "${CYAN}╔══════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║   🤖 ROS Robot Control Platform              ║${NC}"
echo -e "${CYAN}║   Universal Launcher (ROS 1 & ROS 2)         ║${NC}"
echo -e "${CYAN}╚══════════════════════════════════════════════╝${NC}"
echo ""

# --- Cleanup old processes to free memory ---
echo -e "${YELLOW}Cleaning up old processes...${NC}"

# Kill old ROS processes
killall -q roscore rosmaster roslaunch rosout 2>/dev/null || true
killall -q rosbridge_websocket rosapi_node 2>/dev/null || true

# Stop old Docker ROS containers (skip if no permission)
if command -v docker &>/dev/null; then
    docker stop ros2-jetson 2>/dev/null || true
    docker-compose -f "$PROJECT_DIR/docker-compose.jetson.yml" down 2>/dev/null || true
fi

# Kill old Next.js dev server on port 3000
fuser -k 3000/tcp 2>/dev/null || true

# Free port 9090 if occupied
fuser -k $ROSBRIDGE_PORT/tcp 2>/dev/null || true

# Clear ROS logs (can grow large)
rm -rf /home/wheeltec/.ros/log/* 2>/dev/null || true

# Drop caches to free memory (optional, skip if no sudo)
sync
sh -c 'echo 3 > /proc/sys/vm/drop_caches' 2>/dev/null || true

sleep 1
echo -e "${GREEN}✓ Cleanup done${NC}"
echo ""

# --- Detect ROS version ---
ROS_VERSION_DETECTED=""
ROS1_AVAILABLE=false
ROS2_AVAILABLE=false

if [ -f /opt/ros/noetic/setup.bash ]; then
    ROS1_AVAILABLE=true
    echo -e "${GREEN}✓${NC} ROS 1 Noetic found"
fi

if [ -f /opt/ros/humble/setup.bash ] || [ -f /opt/ros/humble/install/setup.bash ]; then
    ROS2_AVAILABLE=true
    echo -e "${GREEN}✓${NC} ROS 2 Humble found"
fi

# Check if Docker ROS 2 image exists
DOCKER_ROS2=false
if command -v docker &>/dev/null && sudo docker images -q ros-robot-platform-ros2 2>/dev/null | grep -q .; then
    DOCKER_ROS2=true
    echo -e "${GREEN}✓${NC} Docker ROS 2 image found"
fi

# Check if ROS 1 rosbridge is installed
ROS1_ROSBRIDGE=false
if $ROS1_AVAILABLE; then
    if dpkg -l ros-noetic-rosbridge-server &>/dev/null 2>&1; then
        ROS1_ROSBRIDGE=true
        echo -e "${GREEN}✓${NC} ROS 1 rosbridge_server installed"
    else
        echo -e "${YELLOW}!${NC} ROS 1 rosbridge_server NOT installed"
        echo -e "  Install with: sudo apt install ros-noetic-rosbridge-suite"
    fi
fi

echo ""

# --- Auto-detect: prefer ROS 1 if wheeltec robot is present ---
WHEELTEC_ROS1=false
if [ -d /home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot ]; then
    WHEELTEC_ROS1=true
    echo -e "${BLUE}ℹ${NC} WheelTec ROS 1 robot workspace detected"
fi

# --- Choose mode ---
if [ -n "$1" ]; then
    # User specified mode
    MODE="$1"
else
    # Auto-detect
    if $WHEELTEC_ROS1 && $ROS1_ROSBRIDGE; then
        MODE="ros1"
    elif $DOCKER_ROS2; then
        MODE="ros2-docker"
    elif $ROS2_AVAILABLE; then
        MODE="ros2"
    elif $ROS1_ROSBRIDGE; then
        MODE="ros1"
    else
        echo -e "${RED}✗ No ROS environment found!${NC}"
        echo "  Options:"
        echo "    - Install ROS 1: sudo apt install ros-noetic-rosbridge-suite"
        echo "    - Build ROS 2 Docker: docker-compose -f docker-compose.jetson.yml build"
        exit 1
    fi
fi

echo -e "${CYAN}▸ Mode: ${YELLOW}${MODE}${NC}"
echo ""

# --- Cleanup function ---
cleanup() {
    echo ""
    echo -e "${YELLOW}Shutting down...${NC}"
    
    # Kill background processes
    if [ -n "$ROSBRIDGE_PID" ]; then
        kill $ROSBRIDGE_PID 2>/dev/null || true
    fi
    if [ -n "$ROSCORE_PID" ]; then
        kill $ROSCORE_PID 2>/dev/null || true
    fi
    if [ -n "$ROBOT_PID" ]; then
        kill $ROBOT_PID 2>/dev/null || true
    fi
    if [ -n "$LIDAR_PID" ]; then
        kill $LIDAR_PID 2>/dev/null || true
    fi
    if [ -n "$CAMERA_PID" ]; then
        kill $CAMERA_PID 2>/dev/null || true
    fi
    if [ -n "$WATCHDOG_PID" ]; then
        kill $WATCHDOG_PID 2>/dev/null || true
    fi
    if [ -n "$NEXTJS_PID" ]; then
        kill $NEXTJS_PID 2>/dev/null || true
    fi
    if [ "$MODE" = "ros2-docker" ]; then
        sudo docker-compose -f "$PROJECT_DIR/docker-compose.jetson.yml" down 2>/dev/null || true
    fi
    
    echo -e "${GREEN}✓ Stopped${NC}"
    exit 0
}
trap cleanup SIGINT SIGTERM

# --- Start rosbridge ---
case "$MODE" in
    ros1)
        echo -e "${GREEN}Starting ROS 1 rosbridge...${NC}"
        
        source /opt/ros/noetic/setup.bash
        export ROS_HOSTNAME=localhost
        export ROS_MASTER_URI=http://localhost:11311
        
        # Check if roscore is running (with timeout)
        if ! timeout 3 rostopic list &>/dev/null 2>&1; then
            echo -e "${BLUE}  Starting roscore...${NC}"
            roscore &
            ROSCORE_PID=$!
            sleep 5
            echo -e "${GREEN}  ✓ roscore started (PID: $ROSCORE_PID)${NC}"
        else
            echo -e "${GREEN}  ✓ roscore already running${NC}"
        fi
        
        # Source wheeltec workspace if available
        if $WHEELTEC_ROS1 && [ -f /home/wheeltec/wheeltec_robot/devel/setup.bash ]; then
            source /home/wheeltec/wheeltec_robot/devel/setup.bash
            echo -e "${GREEN}  ✓ WheelTec workspace loaded${NC}"
        fi
        
        # Start rosbridge
        echo -e "${BLUE}  Launching rosbridge_websocket...${NC}"
        roslaunch rosbridge_server rosbridge_websocket.launch port:=$ROSBRIDGE_PORT &
        ROSBRIDGE_PID=$!
        sleep 5
        echo -e "${GREEN}  ✓ rosbridge launched (PID: $ROSBRIDGE_PID)${NC}"
        
        # Start WheelTec robot drivers
        if $WHEELTEC_ROS1; then
            echo -e "${BLUE}  Launching WheelTec robot drivers...${NC}"
            roslaunch turn_on_wheeltec_robot turn_on_wheeltec_robot.launch &
            ROBOT_PID=$!
            sleep 5
            echo -e "${GREEN}  ✓ Robot drivers started (PID: $ROBOT_PID)${NC}"
            
            # Start lidar if available
            if [ -f /home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/launch/wheeltec_lidar.launch ]; then
                echo -e "${BLUE}  Launching lidar...${NC}"
                roslaunch turn_on_wheeltec_robot wheeltec_lidar.launch &
                LIDAR_PID=$!
                sleep 3
                echo -e "${GREEN}  ✓ Lidar started (PID: $LIDAR_PID)${NC}"
            fi
            
            # Start camera if available
            if [ -f /home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/launch/wheeltec_camera.launch ]; then
                echo -e "${BLUE}  Launching camera...${NC}"
                roslaunch turn_on_wheeltec_robot wheeltec_camera.launch &
                CAMERA_PID=$!
                sleep 3
                echo -e "${GREEN}  ✓ Camera started (PID: $CAMERA_PID)${NC}"
                
                # Start web_video_server for MJPEG streaming
                if rospack find web_video_server &>/dev/null; then
                    echo -e "${BLUE}  Launching web_video_server (port 8080)...${NC}"
                    rosrun web_video_server web_video_server _port:=8080 _address:=0.0.0.0 &
                    VIDEO_PID=$!
                    sleep 2
                    echo -e "${GREEN}  ✓ Video server started on port 8080 (PID: $VIDEO_PID)${NC}"
                fi
            fi
            # Start rear USB camera
            REAR_CAM_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/usb_camera_rear.py"
            if [ -f "$REAR_CAM_SCRIPT" ] && [ -e /dev/video0 ]; then
                echo -e "${BLUE}  Launching rear camera (/dev/video0)...${NC}"
                python3 "$REAR_CAM_SCRIPT" _device:=/dev/video0 _fps:=10 _flip:=false &
                REAR_CAM_PID=$!
                sleep 2
                echo -e "${GREEN}  ✓ Rear camera started (PID: $REAR_CAM_PID)${NC}"
            fi

            # Start depth colorizer (converts 16UC1 depth to colorized BGR8)
            COLORIZER_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/depth_colorizer.py"
            if [ -f "$COLORIZER_SCRIPT" ]; then
                echo -e "${BLUE}  Launching depth colorizer...${NC}"
                python3 "$COLORIZER_SCRIPT" &
                COLORIZER_PID=$!
                sleep 1
                echo -e "${GREEN}  ✓ Depth colorizer started (PID: $COLORIZER_PID)${NC}"
            fi

            # Start laser filter chain (removes noise, robot body, speckles)
            LASER_FILTER_CONFIG="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/config/laser_filter.yaml"
            if [ -f "$LASER_FILTER_CONFIG" ]; then
                echo -e "${BLUE}  Launching laser filter chain...${NC}"
                rosparam load "$LASER_FILTER_CONFIG" scan_to_scan_filter_chain
                rosrun laser_filters scan_to_scan_filter_chain scan:=/scan scan_filtered:=/scan_filtered &
                LASER_FILTER_PID=$!
                sleep 2
                echo -e "${GREEN}  ✓ Laser filter chain started (PID: $LASER_FILTER_PID)${NC}"
            fi

            # Start collision avoidance safety node (uses filtered scan)
            AVOIDANCE_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/collision_avoidance.py"
            if [ -f "$AVOIDANCE_SCRIPT" ]; then
                echo -e "${BLUE}  Launching collision avoidance...${NC}"
                python3 "$AVOIDANCE_SCRIPT" _min_distance:=0.45 _slow_distance:=1.0 _use_depth_camera:=true _scan_topic:=/scan_filtered &
                AVOIDANCE_PID=$!
                sleep 2
                echo -e "${GREEN}  ✓ Collision avoidance started (PID: $AVOIDANCE_PID)${NC}"
            fi

            # Start pointcloud converter for 3D web visualization
            PC_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/pointcloud_converter.py"
            if [ -f "$PC_SCRIPT" ]; then
                echo -e "${BLUE}  Launching pointcloud converter...${NC}"
                python3 "$PC_SCRIPT" _max_points:=1500 _rate:=3 &
                PC_PID=$!
                sleep 1
                echo -e "${GREEN}  ✓ PointCloud converter started (PID: $PC_PID)${NC}"
            fi
        fi

        # Web watchdog — stops robot if web UI loses connection
        WATCHDOG_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/web_watchdog.py"
        if [ -f "$WATCHDOG_SCRIPT" ]; then
            echo -e "${BLUE}  Launching web watchdog...${NC}"
            python3 "$WATCHDOG_SCRIPT" _timeout:=2.0 &
            WATCHDOG_PID=$!
            sleep 1
            echo -e "${GREEN}  ✓ Web watchdog started (PID: $WATCHDOG_PID)${NC}"
        fi

        # Rear camera obstacle detector (OpenCV-based distance estimation)
        REAR_DET="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/rear_obstacle_detector.py"
        if [ -f "$REAR_DET" ]; then
            echo -e "${BLUE}  Launching rear obstacle detector...${NC}"
            python3 "$REAR_DET" _rate:=3 &
            sleep 1
            echo -e "${GREEN}  ✓ Rear obstacle detector started${NC}"
        fi
        ;;

    slam)
        echo -e "${GREEN}Starting ROS 1 SLAM + Navigation mode...${NC}"
        echo -e "${YELLOW}  Robot builds map AND navigates simultaneously!${NC}"
        
        source /opt/ros/noetic/setup.bash
        export ROS_HOSTNAME=localhost
        export ROS_MASTER_URI=http://localhost:11311
        
        if $WHEELTEC_ROS1 && [ -f /home/wheeltec/wheeltec_robot/devel/setup.bash ]; then
            source /home/wheeltec/wheeltec_robot/devel/setup.bash
        fi

        # Start roscore
        if ! timeout 3 rostopic list &>/dev/null 2>&1; then
            echo -e "${BLUE}  Starting roscore...${NC}"
            roscore &
            ROSCORE_PID=$!
            sleep 5
            echo -e "${GREEN}  ✓ roscore started${NC}"
        fi

        # Launch mapping WITH navigation enabled (gmapping + move_base)
        echo -e "${BLUE}  Launching SLAM + move_base...${NC}"
        roslaunch turn_on_wheeltec_robot mapping.launch mapping_mode:=gmapping navigation:=true &
        ROBOT_PID=$!
        sleep 10
        echo -e "${GREEN}  ✓ SLAM + move_base started${NC}"

        # Start rosbridge
        echo -e "${BLUE}  Starting rosbridge...${NC}"
        roslaunch rosbridge_server rosbridge_websocket.launch port:=$ROSBRIDGE_PORT &
        ROSBRIDGE_PID=$!
        sleep 3
        echo -e "${GREEN}  ✓ rosbridge started${NC}"

        # Camera
        echo -e "${BLUE}  Launching camera...${NC}"
        roslaunch astra_camera astra.launch &
        CAMERA_PID=$!
        sleep 5

        # Web video server
        rosrun web_video_server web_video_server _port:=8080 &
        sleep 2

        # Rear camera
        REAR_CAM="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/usb_camera_rear.py"
        [ -f "$REAR_CAM" ] && python3 "$REAR_CAM" &
        sleep 1

        # Depth colorizer
        COLORIZER="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/depth_colorizer.py"
        [ -f "$COLORIZER" ] && python3 "$COLORIZER" &
        sleep 1

        # Laser filter chain
        FILTER_YAML="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/launch/include/laser_filter_chain.yaml"
        if [ -f "$FILTER_YAML" ]; then
            echo -e "${BLUE}  Launching laser filter chain...${NC}"
            ROS_NAMESPACE="" rosrun laser_filters scan_to_scan_filter_chain scan:=/scan scan_filtered:=/scan_filtered _filter_chain:="$FILTER_YAML" &
            sleep 2
        fi

        # Collision avoidance
        AVOIDANCE="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/collision_avoidance.py"
        [ -f "$AVOIDANCE" ] && python3 "$AVOIDANCE" _min_distance:=0.45 _slow_distance:=1.0 _use_depth_camera:=true _scan_topic:=/scan_filtered &
        sleep 2

        # PointCloud converter
        PC_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/pointcloud_converter.py"
        [ -f "$PC_SCRIPT" ] && python3 "$PC_SCRIPT" _max_points:=1500 _rate:=3 &
        sleep 1

        echo -e "${GREEN}  ✓ SLAM + Navigation ready!${NC}"
        echo -e "${YELLOW}  🗺️  Map builds in real-time as robot moves${NC}"
        echo -e "${YELLOW}  🎯  Click on map in web UI to send navigation goals${NC}"
        echo -e "${YELLOW}  💾  Save map: rosrun map_server map_saver -f ~/wheeltec_robot/src/turn_on_wheeltec_robot/map/mymap${NC}"

        # Web watchdog — stops robot if web UI loses connection
        WATCHDOG_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/web_watchdog.py"
        [ -f "$WATCHDOG_SCRIPT" ] && python3 "$WATCHDOG_SCRIPT" _timeout:=2.0 &
        WATCHDOG_PID=$!
        sleep 1

        # Rear camera obstacle detector
        REAR_DET="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/rear_obstacle_detector.py"
        [ -f "$REAR_DET" ] && python3 "$REAR_DET" _rate:=3 &
        ;;

    nav)
        echo -e "${GREEN}Starting ROS 1 Navigation mode...${NC}"
        
        source /opt/ros/noetic/setup.bash
        export ROS_HOSTNAME=localhost
        export ROS_MASTER_URI=http://localhost:11311
        
        if $WHEELTEC_ROS1 && [ -f /home/wheeltec/wheeltec_robot/devel/setup.bash ]; then
            source /home/wheeltec/wheeltec_robot/devel/setup.bash
        fi

        # Map file (default or user-specified)
        MAP_FILE="${2:-/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/map/mymap.yaml}"
        if [ ! -f "$MAP_FILE" ]; then
            echo -e "${RED}✗ Map file not found: $MAP_FILE${NC}"
            echo "  Available maps:"
            ls /home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/map/*.yaml 2>/dev/null | sed 's/^/    /'
            echo ""
            echo "  Usage: ./start-jetson.sh nav [path/to/map.yaml]"
            echo "  Or build a map first: ./start-jetson.sh slam"
            exit 1
        fi
        echo -e "${BLUE}  Using map: ${MAP_FILE}${NC}"

        # Start roscore
        if ! timeout 3 rostopic list &>/dev/null 2>&1; then
            echo -e "${BLUE}  Starting roscore...${NC}"
            roscore &
            ROSCORE_PID=$!
            sleep 5
            echo -e "${GREEN}  ✓ roscore started${NC}"
        fi

        # Launch navigation (includes robot base + lidar + amcl + move_base)
        echo -e "${BLUE}  Launching navigation stack...${NC}"
        roslaunch turn_on_wheeltec_robot navigation.launch map_file:="$MAP_FILE" &
        ROBOT_PID=$!
        sleep 10
        echo -e "${GREEN}  ✓ Navigation stack started (amcl + move_base)${NC}"

        # Start rosbridge
        echo -e "${BLUE}  Starting rosbridge...${NC}"
        roslaunch rosbridge_server rosbridge_websocket.launch port:=$ROSBRIDGE_PORT &
        ROSBRIDGE_PID=$!
        sleep 3
        echo -e "${GREEN}  ✓ rosbridge started${NC}"

        # Camera
        echo -e "${BLUE}  Launching camera...${NC}"
        roslaunch astra_camera astra.launch &
        CAMERA_PID=$!
        sleep 5

        # Web video server
        rosrun web_video_server web_video_server _port:=8080 &
        sleep 2

        # Rear camera
        REAR_CAM="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/usb_camera_rear.py"
        [ -f "$REAR_CAM" ] && python3 "$REAR_CAM" &
        sleep 1

        # Depth colorizer
        COLORIZER="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/depth_colorizer.py"
        [ -f "$COLORIZER" ] && python3 "$COLORIZER" &
        sleep 1

        # Laser filter chain
        LASER_FILTER_CONFIG="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/config/laser_filter.yaml"
        if [ -f "$LASER_FILTER_CONFIG" ]; then
            rosparam load "$LASER_FILTER_CONFIG" scan_to_scan_filter_chain
            rosrun laser_filters scan_to_scan_filter_chain scan:=/scan scan_filtered:=/scan_filtered &
            sleep 2
        fi

        # Collision avoidance
        AVOIDANCE="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/collision_avoidance.py"
        [ -f "$AVOIDANCE" ] && python3 "$AVOIDANCE" _min_distance:=0.45 _slow_distance:=1.0 _use_depth_camera:=true _scan_topic:=/scan_filtered &
        sleep 2

        # PointCloud converter
        PC_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/pointcloud_converter.py"
        [ -f "$PC_SCRIPT" ] && python3 "$PC_SCRIPT" _max_points:=1500 _rate:=3 &
        sleep 1

        echo -e "${GREEN}  ✓ Navigation mode ready — set goals from web interface!${NC}"

        # Web watchdog — stops robot if web UI loses connection
        WATCHDOG_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/web_watchdog.py"
        [ -f "$WATCHDOG_SCRIPT" ] && python3 "$WATCHDOG_SCRIPT" _timeout:=2.0 &
        WATCHDOG_PID=$!
        sleep 1

        # Rear camera obstacle detector
        REAR_DET="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/rear_obstacle_detector.py"
        [ -f "$REAR_DET" ] && python3 "$REAR_DET" _rate:=3 &
        ;;
    ros2-docker)
        echo -e "${GREEN}Starting ROS 2 Docker container...${NC}"
        
        # Stop existing container
        sudo docker-compose -f "$PROJECT_DIR/docker-compose.jetson.yml" down 2>/dev/null || true
        
        # Start container
        sudo docker-compose -f "$PROJECT_DIR/docker-compose.jetson.yml" up -d
        sleep 3
        echo -e "${GREEN}  ✓ ROS 2 rosbridge running on ws://0.0.0.0:${ROSBRIDGE_PORT}${NC}"
        ;;
        
    ros2)
        echo -e "${GREEN}Starting ROS 2 rosbridge (native)...${NC}"
        
        source /opt/ros/humble/setup.bash 2>/dev/null || source /opt/ros/humble/install/setup.bash
        
        ros2 launch rosbridge_server rosbridge_websocket_launch.xml port:=$ROSBRIDGE_PORT &
        ROSBRIDGE_PID=$!
        sleep 2
        echo -e "${GREEN}  ✓ rosbridge running on ws://0.0.0.0:${ROSBRIDGE_PORT}${NC}"
        ;;
esac

# --- Check rosbridge is actually listening ---
sleep 1
if ss -tlnp | grep -q ":${ROSBRIDGE_PORT}"; then
    echo -e "${GREEN}✓ rosbridge listening on port ${ROSBRIDGE_PORT}${NC}"
else
    echo -e "${RED}✗ rosbridge failed to start on port ${ROSBRIDGE_PORT}${NC}"
    echo "  Check logs above for errors"
    cleanup
fi

# --- Start Next.js ---
echo ""
echo -e "${GREEN}Starting web interface...${NC}"

cd "$WEB_DIR"

# Install deps if needed
if [ ! -d node_modules ]; then
    echo -e "${BLUE}  Installing npm dependencies...${NC}"
    npm install --legacy-peer-deps
fi

# Start Next.js
npm run dev &
NEXTJS_PID=$!
sleep 3

# Get IP — prefer Wi-Fi (wlan0) over Ethernet
WLAN_IP=$(ip -4 addr show wlan0 2>/dev/null | grep -oP 'inet \K[\d.]+')
ETH_IP=$(ip -4 addr show eth0 2>/dev/null | grep -oP 'inet \K[\d.]+')
IP=${WLAN_IP:-${ETH_IP:-localhost}}
echo ""
echo -e "${CYAN}╔══════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║   🚀 System Ready!                           ║${NC}"
echo -e "${CYAN}╠══════════════════════════════════════════════╣${NC}"
echo -e "${CYAN}║${NC}  Mode:      ${YELLOW}${MODE}${NC}"
echo -e "${CYAN}║${NC}  Web UI:    ${GREEN}http://${IP}:3000${NC}"
echo -e "${CYAN}║${NC}  rosbridge: ${GREEN}ws://${IP}:${ROSBRIDGE_PORT}${NC}"
echo -e "${CYAN}║${NC}"
echo -e "${CYAN}║${NC}  Press ${RED}Ctrl+C${NC} to stop"
echo -e "${CYAN}╚══════════════════════════════════════════════╝${NC}"

# Wait for any background process to exit
wait
