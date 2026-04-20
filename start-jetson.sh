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

# Free port 8080 (web_video_server) if occupied
fuser -k 8080/tcp 2>/dev/null || true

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

        # Robot pose publisher — publishes map-frame pose at 5Hz
        POSE_PUB="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/robot_pose_publisher.py"
        if [ -f "$POSE_PUB" ]; then
            echo -e "${BLUE}  Launching robot pose publisher...${NC}"
            python3 "$POSE_PUB" _rate:=5 &
            sleep 1
            echo -e "${GREEN}  ✓ Robot pose publisher started${NC}"
        fi

        # Web watchdog — stops robot if web UI loses connection
        WATCHDOG_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/web_watchdog.py"
        if [ -f "$WATCHDOG_SCRIPT" ]; then
            echo -e "${BLUE}  Launching web watchdog...${NC}"
            python3 "$WATCHDOG_SCRIPT" _timeout:=10.0 &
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

        # Launch mapping WITH navigation (SLAM + move_base)
        # Navigation is enabled but speed is limited so GMapping can keep up
        echo -e "${BLUE}  Launching SLAM + navigation...${NC}"
        roslaunch turn_on_wheeltec_robot mapping.launch mapping_mode:=gmapping navigation:=true &
        ROBOT_PID=$!
        sleep 10
        echo -e "${GREEN}  ✓ SLAM + move_base started${NC}"

        # CRITICAL: Limit speed during SLAM so GMapping doesn't lose tracking
        # Must use dynamic_reconfigure since TEB ignores rosparam after startup
        echo -e "${BLUE}  Setting SLAM speed limits (0.25 m/s)...${NC}"
        rosrun dynamic_reconfigure dynparam set /move_base/TebLocalPlannerROS max_vel_x 0.25 2>/dev/null || true
        rosrun dynamic_reconfigure dynparam set /move_base/TebLocalPlannerROS max_vel_x_backwards 0.1 2>/dev/null || true
        rosrun dynamic_reconfigure dynparam set /move_base/TebLocalPlannerROS max_vel_theta 1.0 2>/dev/null || true
        rosrun dynamic_reconfigure dynparam set /move_base/TebLocalPlannerROS acc_lim_x 0.15 2>/dev/null || true
        echo -e "${GREEN}  ✓ SLAM speed limits set${NC}"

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
            echo -e "${BLUE}  Launching laser filter chain...${NC}"
            rosparam load "$LASER_FILTER_CONFIG" scan_to_scan_filter_chain
            rosrun laser_filters scan_to_scan_filter_chain scan:=/scan scan_filtered:=/scan_filtered &
            sleep 2
            echo -e "${GREEN}  ✓ Laser filter started${NC}"
        fi

        # Collision avoidance (NO depth camera in SLAM — saves ~12% CPU)
        AVOIDANCE="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/collision_avoidance.py"
        [ -f "$AVOIDANCE" ] && python3 "$AVOIDANCE" _min_distance:=0.45 _slow_distance:=1.0 _use_depth_camera:=false _scan_topic:=/scan_filtered &
        sleep 2

        # PointCloud converter (low rate in SLAM to save CPU)
        PC_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/pointcloud_converter.py"
        [ -f "$PC_SCRIPT" ] && python3 "$PC_SCRIPT" _max_points:=500 _rate:=1 &
        sleep 1

        echo -e "${GREEN}  ✓ SLAM + Navigation ready!${NC}"
        echo -e "${YELLOW}  🗺️  Map builds as robot moves (speed limited to 0.2 m/s)${NC}"
        echo -e "${YELLOW}  🎯  Click on map to navigate — or use WASD keyboard${NC}"
        echo -e "${YELLOW}  💾  Save map: rosrun map_server map_saver -f ~/wheeltec_robot/src/turn_on_wheeltec_robot/map/mymap${NC}"

        # Robot pose publisher — publishes map-frame pose at 5Hz
        # Much lighter than subscribing to /tf over WebSocket
        POSE_PUB="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/robot_pose_publisher.py"
        [ -f "$POSE_PUB" ] && python3 "$POSE_PUB" _rate:=5 &
        sleep 1

        # Web watchdog — stops robot if web UI loses connection
        WATCHDOG_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/web_watchdog.py"
        [ -f "$WATCHDOG_SCRIPT" ] && python3 "$WATCHDOG_SCRIPT" _timeout:=10.0 &
        WATCHDOG_PID=$!
        sleep 1

        # Rear camera obstacle detector
        REAR_DET="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/rear_obstacle_detector.py"
        [ -f "$REAR_DET" ] && python3 "$REAR_DET" _rate:=3 &
        ;;

    demo)
        echo -e "${GREEN}Starting DEMO mode (exhibition)...${NC}"
        echo -e "${YELLOW}  🎪 LiDAR + Camera + Teleop + Web UI${NC}"
        echo -e "${YELLOW}  No SLAM, no navigation — just drive and see LiDAR points${NC}"
        echo ""
        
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

        # Robot base (motors, IMU, odometry — for teleop)
        if $WHEELTEC_ROS1; then
            echo -e "${BLUE}  Launching robot base...${NC}"
            roslaunch turn_on_wheeltec_robot turn_on_wheeltec_robot.launch &
            ROBOT_PID=$!
            sleep 5
            echo -e "${GREEN}  ✓ Robot base started${NC}"

            # LiDAR
            if [ -f /home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/launch/wheeltec_lidar.launch ]; then
                echo -e "${BLUE}  Launching LiDAR...${NC}"
                roslaunch turn_on_wheeltec_robot wheeltec_lidar.launch &
                LIDAR_PID=$!
                sleep 3
                echo -e "${GREEN}  ✓ LiDAR started${NC}"
            fi

            # Camera
            if [ -f /home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/launch/wheeltec_camera.launch ]; then
                echo -e "${BLUE}  Launching camera...${NC}"
                roslaunch turn_on_wheeltec_robot wheeltec_camera.launch &
                CAMERA_PID=$!
                sleep 3
                echo -e "${GREEN}  ✓ Camera started${NC}"
            fi

            # Web video server
            if rospack find web_video_server &>/dev/null; then
                rosrun web_video_server web_video_server _port:=8080 _address:=0.0.0.0 &
                sleep 2
                echo -e "${GREEN}  ✓ Video server on port 8080${NC}"
            fi

            # Laser filter
            LASER_FILTER_CONFIG="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/config/laser_filter.yaml"
            if [ -f "$LASER_FILTER_CONFIG" ]; then
                rosparam load "$LASER_FILTER_CONFIG" scan_to_scan_filter_chain
                rosrun laser_filters scan_to_scan_filter_chain scan:=/scan scan_filtered:=/scan_filtered &
                sleep 2
                echo -e "${GREEN}  ✓ Laser filter started${NC}"
            fi

            # PointCloud converter for 3D web visualization (max quality for demo)
            PC_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/pointcloud_converter.py"
            [ -f "$PC_SCRIPT" ] && python3 "$PC_SCRIPT" _max_points:=1000 _rate:=15 &
            sleep 1

            # Collision avoidance (safety!)
            AVOIDANCE="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/collision_avoidance.py"
            [ -f "$AVOIDANCE" ] && python3 "$AVOIDANCE" _min_distance:=0.35 _slow_distance:=0.8 _use_depth_camera:=false _scan_topic:=/scan_filtered &
            sleep 1
        fi

        # Rosbridge
        echo -e "${BLUE}  Starting rosbridge...${NC}"
        roslaunch rosbridge_server rosbridge_websocket.launch port:=$ROSBRIDGE_PORT &
        ROSBRIDGE_PID=$!
        sleep 3
        echo -e "${GREEN}  ✓ rosbridge started${NC}"

        # Robot pose publisher
        POSE_PUB="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/robot_pose_publisher.py"
        [ -f "$POSE_PUB" ] && python3 "$POSE_PUB" _rate:=5 &

        # Web watchdog
        WATCHDOG_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/web_watchdog.py"
        [ -f "$WATCHDOG_SCRIPT" ] && python3 "$WATCHDOG_SCRIPT" _timeout:=10.0 &
        WATCHDOG_PID=$!

        echo ""
        echo -e "${GREEN}  ✓ Demo mode ready!${NC}"
        echo -e "${YELLOW}  🎮 Управление: WASD / геймпад / джойстик в веб-UI${NC}"
        echo -e "${YELLOW}  📡 LiDAR точки видны в 3D визуализации${NC}"
        ;;

    demo-unity)
        echo -e "${GREEN}Starting DEMO-UNITY mode (Unity digital twin)...${NC}"
        echo -e "${YELLOW}  🎮 LiDAR + Camera + rosbridge — Unity only, no web UI${NC}"
        echo ""
        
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

        # Robot base
        if $WHEELTEC_ROS1; then
            echo -e "${BLUE}  Launching robot base...${NC}"
            roslaunch turn_on_wheeltec_robot turn_on_wheeltec_robot.launch &
            ROBOT_PID=$!
            sleep 5
            echo -e "${GREEN}  ✓ Robot base started${NC}"

            # LiDAR
            if [ -f /home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/launch/wheeltec_lidar.launch ]; then
                echo -e "${BLUE}  Launching LiDAR...${NC}"
                roslaunch turn_on_wheeltec_robot wheeltec_lidar.launch &
                LIDAR_PID=$!
                sleep 3
                echo -e "${GREEN}  ✓ LiDAR started${NC}"
            fi

            # Camera
            if [ -f /home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/launch/wheeltec_camera.launch ]; then
                echo -e "${BLUE}  Launching camera...${NC}"
                roslaunch turn_on_wheeltec_robot wheeltec_camera.launch &
                CAMERA_PID=$!
                sleep 3
                echo -e "${GREEN}  ✓ Camera started${NC}"
            fi

            # Web video server (needed for Unity camera stream too)
            if rospack find web_video_server &>/dev/null; then
                rosrun web_video_server web_video_server _port:=8080 _address:=0.0.0.0 &
                sleep 2
                echo -e "${GREEN}  ✓ Video server on port 8080${NC}"
            fi

            # Laser filter
            LASER_FILTER_CONFIG="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/config/laser_filter.yaml"
            if [ -f "$LASER_FILTER_CONFIG" ]; then
                rosparam load "$LASER_FILTER_CONFIG" scan_to_scan_filter_chain
                rosrun laser_filters scan_to_scan_filter_chain scan:=/scan scan_filtered:=/scan_filtered &
                sleep 2
                echo -e "${GREEN}  ✓ Laser filter started${NC}"
            fi

            # PointCloud converter (higher rate for Unity — no web competition)
            PC_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/pointcloud_converter.py"
            [ -f "$PC_SCRIPT" ] && python3 "$PC_SCRIPT" _max_points:=1500 _rate:=10 &
            sleep 1

            # Collision avoidance
            AVOIDANCE="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/collision_avoidance.py"
            [ -f "$AVOIDANCE" ] && python3 "$AVOIDANCE" _min_distance:=0.35 _slow_distance:=0.8 _use_depth_camera:=false _scan_topic:=/scan_filtered &
            sleep 1
        fi

        # Rosbridge
        echo -e "${BLUE}  Starting rosbridge...${NC}"
        roslaunch rosbridge_server rosbridge_websocket.launch port:=$ROSBRIDGE_PORT &
        ROSBRIDGE_PID=$!
        sleep 3
        echo -e "${GREEN}  ✓ rosbridge started${NC}"

        echo ""
        echo -e "${GREEN}  ✓ Unity demo mode ready!${NC}"
        echo -e "${YELLOW}  🎮 Connect Unity to ws://<robot-ip>:${ROSBRIDGE_PORT}${NC}"
        echo -e "${YELLOW}  📡 PointCloud: 1500pts @ 10Hz (no web = more bandwidth!)${NC}"
        ;;

    remote)
        echo -e "${GREEN}Starting ROS 1 REMOTE mode (drivers only)...${NC}"
        echo -e "${YELLOW}  Heavy processing runs on remote PC!${NC}"
        echo -e "${YELLOW}  Robot only: roscore + LiDAR + camera + motors${NC}"
        echo ""
        
        source /opt/ros/noetic/setup.bash
        
        # Network: prefer Tailscale IP (works with WSL2 NAT)
        ROBOT_IP=$(tailscale ip -4 2>/dev/null || echo "")
        if [ -z "$ROBOT_IP" ]; then
            ROBOT_IP=$(ip -4 addr show wlan0 2>/dev/null | grep -oP 'inet \K[\d.]+')
        fi
        if [ -z "$ROBOT_IP" ]; then
            ROBOT_IP=$(ip -4 addr show eth0 2>/dev/null | grep -oP 'inet \K[\d.]+')
        fi
        if [ -z "$ROBOT_IP" ]; then
            ROBOT_IP="localhost"
        fi
        
        export ROS_IP=$ROBOT_IP
        export ROS_MASTER_URI=http://$ROBOT_IP:11311
        export ROS_HOSTNAME=$ROBOT_IP
        
        echo -e "${BLUE}  ROS_IP=$ROS_IP${NC}"
        echo -e "${BLUE}  ROS_MASTER_URI=$ROS_MASTER_URI${NC}"
        
        if $WHEELTEC_ROS1 && [ -f /home/wheeltec/wheeltec_robot/devel/setup.bash ]; then
            source /home/wheeltec/wheeltec_robot/devel/setup.bash
        fi

        # Start roscore
        if ! timeout 3 rostopic list &>/dev/null 2>&1; then
            echo -e "${BLUE}  Starting roscore...${NC}"
            roscore &
            ROSCORE_PID=$!
            sleep 5
            echo -e "${GREEN}  ✓ roscore started (PID: $ROSCORE_PID)${NC}"
        fi

        # ONLY hardware drivers — NO SLAM, NO move_base, NO navigation
        if $WHEELTEC_ROS1; then
            # Robot base (motors, IMU, odometry)
            echo -e "${BLUE}  Launching robot base drivers...${NC}"
            roslaunch turn_on_wheeltec_robot turn_on_wheeltec_robot.launch &
            ROBOT_PID=$!
            sleep 5
            echo -e "${GREEN}  ✓ Robot base started (PID: $ROBOT_PID)${NC}"

            # LiDAR
            if [ -f /home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/launch/wheeltec_lidar.launch ]; then
                echo -e "${BLUE}  Launching LiDAR...${NC}"
                roslaunch turn_on_wheeltec_robot wheeltec_lidar.launch &
                LIDAR_PID=$!
                sleep 3
                echo -e "${GREEN}  ✓ LiDAR started (PID: $LIDAR_PID)${NC}"
            fi

            # Camera
            if [ -f /home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/launch/wheeltec_camera.launch ]; then
                echo -e "${BLUE}  Launching camera...${NC}"
                roslaunch turn_on_wheeltec_robot wheeltec_camera.launch &
                CAMERA_PID=$!
                sleep 3
                echo -e "${GREEN}  ✓ Camera started (PID: $CAMERA_PID)${NC}"
            fi

            # Web video server (MJPEG streams for camera — lightweight)
            if rospack find web_video_server &>/dev/null; then
                echo -e "${BLUE}  Launching web_video_server (port 8080)...${NC}"
                rosrun web_video_server web_video_server _port:=8080 _address:=0.0.0.0 &
                VIDEO_PID=$!
                sleep 2
                echo -e "${GREEN}  ✓ Video server started on port 8080${NC}"
            fi

            # Rear USB camera
            REAR_CAM="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/usb_camera_rear.py"
            if [ -f "$REAR_CAM" ] && [ -e /dev/video0 ]; then
                echo -e "${BLUE}  Launching rear camera...${NC}"
                python3 "$REAR_CAM" _device:=/dev/video0 _fps:=10 _flip:=false &
                sleep 2
                echo -e "${GREEN}  ✓ Rear camera started${NC}"
            fi

            # Laser filter (lightweight, keeps on robot)
            LASER_FILTER_CONFIG="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/config/laser_filter.yaml"
            if [ -f "$LASER_FILTER_CONFIG" ]; then
                echo -e "${BLUE}  Launching laser filter chain...${NC}"
                rosparam load "$LASER_FILTER_CONFIG" scan_to_scan_filter_chain
                rosrun laser_filters scan_to_scan_filter_chain scan:=/scan scan_filtered:=/scan_filtered &
                sleep 2
                echo -e "${GREEN}  ✓ Laser filter started${NC}"
            fi
        fi

        echo ""
        echo -e "${GREEN}  ✓ Robot drivers ready! Waiting for remote PC...${NC}"
        echo ""
        echo -e "${CYAN}╔══════════════════════════════════════════════════════════╗${NC}"
        echo -e "${CYAN}║  🖥️  На ПК (в WSL2) запустите:                          ║${NC}"
        echo -e "${CYAN}║                                                          ║${NC}"
        echo -e "${CYAN}║  export ROS_MASTER_URI=http://${ROBOT_IP}:11311     ║${NC}"
        echo -e "${CYAN}║  export ROS_IP=<IP_вашего_ПК>                            ║${NC}"
        echo -e "${CYAN}║  ./start-remote-pc.sh slam                               ║${NC}"
        echo -e "${CYAN}║                                                          ║${NC}"
        echo -e "${CYAN}║  Или используйте готовый скрипт:                         ║${NC}"
        echo -e "${CYAN}║  ./start-remote-pc.sh slam ${ROBOT_IP}              ║${NC}"
        echo -e "${CYAN}╚══════════════════════════════════════════════════════════╝${NC}"

        # Don't start Next.js — PC will run it
        # Skip to wait
        wait
        exit 0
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

        # Robot pose publisher — map-frame pose at 5Hz
        POSE_PUB="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/robot_pose_publisher.py"
        [ -f "$POSE_PUB" ] && python3 "$POSE_PUB" _rate:=5 &
        sleep 1

        # Web watchdog — stops robot if web UI loses connection
        WATCHDOG_SCRIPT="/home/wheeltec/wheeltec_robot/src/turn_on_wheeltec_robot/scripts/web_watchdog.py"
        [ -f "$WATCHDOG_SCRIPT" ] && python3 "$WATCHDOG_SCRIPT" _timeout:=10.0 &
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

# --- Check rosbridge is actually listening (with retry) ---
ROSBRIDGE_OK=false
for i in $(seq 1 10); do
    if ss -tlnp | grep -q ":${ROSBRIDGE_PORT}"; then
        ROSBRIDGE_OK=true
        echo -e "${GREEN}✓ rosbridge listening on port ${ROSBRIDGE_PORT}${NC}"
        break
    fi
    sleep 1
done
if [ "$ROSBRIDGE_OK" = false ]; then
    echo -e "${YELLOW}⚠ rosbridge may still be starting on port ${ROSBRIDGE_PORT}${NC}"
    echo "  (continuing anyway — it usually starts within 15 seconds)"
fi

# --- Start Next.js (skip for unity-only mode) ---
WLAN_IP=$(ip -4 addr show wlan0 2>/dev/null | grep -oP 'inet \K[\d.]+')
ETH_IP=$(ip -4 addr show eth0 2>/dev/null | grep -oP 'inet \K[\d.]+')
IP=${WLAN_IP:-${ETH_IP:-localhost}}

if [ "$MODE" = "demo-unity" ]; then
    echo ""
    echo -e "${CYAN}╔══════════════════════════════════════════════╗${NC}"
    echo -e "${CYAN}║   🎮 Unity Mode Ready!                       ║${NC}"
    echo -e "${CYAN}╠══════════════════════════════════════════════╣${NC}"
    echo -e "${CYAN}║${NC}  Mode:      ${YELLOW}${MODE}${NC}"
    echo -e "${CYAN}║${NC}  rosbridge: ${GREEN}ws://${IP}:${ROSBRIDGE_PORT}${NC}"
    echo -e "${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}  ${YELLOW}No web UI — all bandwidth for Unity!${NC}"
    echo -e "${CYAN}║${NC}  Connect Unity to ws://${IP}:${ROSBRIDGE_PORT}"
    echo -e "${CYAN}║${NC}"
    echo -e "${CYAN}║${NC}  Press ${RED}Ctrl+C${NC} to stop"
    echo -e "${CYAN}╚══════════════════════════════════════════════╝${NC}"
else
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
fi

# Wait for any background process to exit
wait

