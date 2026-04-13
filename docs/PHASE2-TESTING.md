# Phase 2 Testing with Robot Simulation

## 🎯 Goal

Test all Phase 2 features using **TurtleBot3 Gazebo simulation** - no real hardware needed!

## 🚀 Quick Start (Easiest Method)

### Option 1: Docker (Recommended)

```bash
cd /Users/abay/Documents/ros/ros-robot-platform

# Start full simulation with one command
docker-compose up

# This starts:
# - ROS 2 Humble with Gazebo
# - TurtleBot3 robot in simulation
# - Rosbridge server (port 9090)
# - Next.js dashboard (port 3000)
```

### Access Points

| Service | URL | Purpose |
|---------|-----|---------|
| Dashboard | http://localhost:3000 | Control interface |
| ROS Bridge | ws://localhost:9090 | WebSocket connection |
| Gazebo | (GUI window) | 3D simulation view |

---

## 🧪 Testing Checklist

### Test 1: Connection

1. Open http://localhost:3000
2. In "ROS Connection" panel, click **Connect**
3. URL should be: `ws://localhost:9090`
4. **Expected:**
   - Status turns **green** ✅
   - Shows "Connected"
   - Topics count appears (e.g., "12 topics")
   - List shows topics like:
     - /cmd_vel
     - /odom
     - /scan
     - /battery_state

### Test 2: Keyboard Teleoperation

1. In "Keyboard Control" panel, click **Activate**
2. Click on the page to focus
3. Press keys:
   - **W** - Robot should move forward in Gazebo
   - **S** - Robot moves backward
   - **A** - Robot rotates left
   - **D** - Robot rotates right
   - **Space** - Emergency stop (immediate halt)
4. **Expected:**
   - Key indicators light up
   - Robot moves in Gazebo
   - Speed sliders affect movement speed

### Test 3: Virtual Joystick

1. In "Virtual Joystick" panel, drag the circle:
   - **Up** - Forward
   - **Down** - Backward
   - **Left/Right** - Rotation
2. **Expected:**
   - Robot follows joystick direction
   - Speed proportional to distance from center
   - Robot stops when released

### Test 4: Emergency Stop

1. Click big **red Emergency Stop** button
2. **Expected:**
   - Robot stops immediately
   - Button turns **green**
   - Shows "EMERGENCY STOP ACTIVE"
   - Message: "Click to reset"
3. Click green button to reset
4. **Expected:**
   - Confirmation dialog appears
   - Click "Yes, Reset" to resume
   - Button turns red again

### Test 5: Spacebar Emergency Stop

1. Activate keyboard control
2. Press **Space** anywhere on page
3. **Expected:**
   - Same as button E-stop
   - Works globally (anywhere on page)

### Test 6: Odometry Panel

1. Look at "Odometry" panel in main area
2. **Expected:**
   - Position X, Y, Z updating
   - Yaw angle in degrees and radians
   - Linear velocity (m/s)
   - Angular velocity (rad/s)
   - Green "Live" indicator

### Test 7: Battery Panel

1. Look at "Battery" panel
2. **Expected:**
   - Percentage displayed (with battery icon)
   - Voltage and current
   - Temperature
   - Health status
   - Progress bar showing charge level
   - Color changes on low battery (<20% yellow, <10% red)

### Test 8: Topic Monitor

1. In sidebar, expand "Topic Monitor"
2. **Expected:**
   - List of all ROS topics
   - Message types shown
   - Click topic to see message preview
   - Refresh button updates list

### Test 9: Auto-Reconnect

1. With connection active, disconnect network OR stop rosbridge:
   ```bash
   # In another terminal:
   docker-compose stop ros2
   ```
2. **Expected:**
   - Dashboard shows "Reconnecting... (1/5)"
   - Attempt counter increments
   - Error message visible
3. Restart rosbridge:
   ```bash
   docker-compose start ros2
   ```
4. **Expected:**
   - Connection restored automatically
   - Counter resets to 0
   - Status turns green

### Test 10: Speed Adjustment

1. In Keyboard Control, adjust sliders:
   - Linear: 0.1 - 1.0 m/s
   - Angular: 0.1 - 2.0 rad/s
2. **Expected:**
   - Movement speed changes proportionally
   - Fast speed = robot moves quickly
   - Slow speed = precise control

---

## 📊 Manual Test with ROS Commands

### Check ROS Topics

```bash
# Enter ROS container
docker exec -it ros2-robot-platform bash

# List all topics
ros2 topic list

# Expected output:
# /battery_state
# /cmd_vel
# /joint_states
# /odom
# /parameter_events
# /rosout
# /scan
# /tf
# /tf_static

# Echo odometry
ros2 topic echo /odom

# Echo battery
ros2 topic echo /battery_state

# Check robot is moving
ros2 topic echo /cmd_vel
```

### Manual Robot Control (Command Line)

```bash
# In container
docker exec -it ros2-robot-platform bash

# Publish velocity command manually
ros2 topic pub /cmd_vel geometry_msgs/Twist "{linear: {x: 0.5}, angular: {z: 0.0}}" --once

# Robot should move forward

# Stop robot
ros2 topic pub /cmd_vel geometry_msgs/Twist "{linear: {x: 0}, angular: {z: 0}}" --once
```

### View Camera Feed

```bash
# Check camera topic exists
ros2 topic list | grep camera

# Expected: /camera/image_raw

# Echo camera (will show raw data)
ros2 topic echo /camera/image_raw
```

---

## 🐛 Troubleshooting

### Issue: "Cannot connect to Docker"

```bash
# macOS
open -a Docker

# Wait for Docker to start (green icon in menu bar)
```

### Issue: "Port already in use"

```bash
# Kill processes using ports
lsof -ti:9090 | xargs kill -9
lsof -ti:3000 | xargs kill -9

# Restart
docker-compose up
```

### Issue: "Gazebo doesn't open"

```bash
# Check if Gazebo is running (headless mode)
docker ps

# View logs
docker-compose logs ros2

# Gazebo might be running without GUI (normal for servers)
# Simulation still works, just no visual window
```

### Issue: "No topics in dashboard"

```bash
# Check rosbridge is running
docker exec ros2-robot-platform ros2 node list

# Should show:
# /rosapi
# /rosbridge_websocket

# If not, restart:
docker-compose restart ros2
```

### Issue: "Robot doesn't move"

1. Check connection is green
2. Check /cmd_vel topic exists
3. Try keyboard control first (simplest)
4. Check Gazebo logs for errors
5. Verify TurtleBot3 model loaded:
   ```bash
   docker exec ros2-robot-platform ros2 topic list | grep turtlebot3
   ```

---

## 📝 Test Report Template

After testing, document results:

```markdown
## Phase 2 Test Results - Date: YYYY-MM-DD

### Environment
- OS: macOS / Linux / Windows
- Docker: Yes / No
- ROS 2: Local / Docker

### Tests
| Test | Status | Notes |
|------|--------|-------|
| Connection | ✅/❌ | |
| Keyboard Control | ✅/❌ | |
| Virtual Joystick | ✅/❌ | |
| Emergency Stop | ✅/❌ | |
| Spacebar E-stop | ✅/❌ | |
| Odometry Panel | ✅/❌ | |
| Battery Panel | ✅/❌ | |
| Topic Monitor | ✅/❌ | |
| Auto-Reconnect | ✅/❌ | |
| Speed Adjustment | ✅/❌ | |

### Issues Found
1. Issue description
2. Steps to reproduce
3. Expected vs actual

### Performance
- Connection latency: ___ ms
- Topic update rate: ___ Hz
- UI responsiveness: Good / OK / Slow
```

---

## 🎉 Success Criteria

Phase 2 is **complete and working** when:

- ✅ Dashboard connects to ROS
- ✅ Keyboard controls move robot
- ✅ Virtual joystick works
- ✅ Emergency stop functions
- ✅ Odometry displays correctly
- ✅ Battery shows status
- ✅ Auto-reconnect works
- ✅ All tests pass

Ready for **Phase 3: Video Streaming & 3D Visualization**!

---

## 📚 Additional Resources

- Full setup guide: `docs/ROS2-SETUP.md`
- Phase 2 summary: `.planning/2-SUMMARY.md`
- Phase 2 tests: `.planning/2-TEST-REPORT.md`
- Launch scripts: `scripts/`
