# Testing Guide

This directory contains tests and testing documentation for the ROS Robot Control Platform.

## Phase 1: Infrastructure Tests

### Quick Test (Static Analysis)
```bash
# Verify file structure
ls -la ros-robot-platform/

# Check package.json validity
cat ros-robot-control/package.json | python3 -m json.tool > /dev/null && echo "✅ Valid JSON"

# Count TypeScript files
find ros-robot-control -name "*.ts" -o -name "*.tsx" | grep -v node_modules | wc -l
# Expected: 10 files
```

### Full Integration Test (Requires Docker)

#### Prerequisites
1. Install Docker Desktop: https://docs.docker.com/get-docker/
2. Start Docker:
   ```bash
   # macOS
   open -a Docker
   
   # Wait for Docker to start (green indicator in menu bar)
   ```

#### Run Tests
```bash
cd ros-robot-platform

# Option 1: Automated test script
./tests/phase1-test.sh

# Option 2: Manual testing
docker-compose up --build

# In another terminal, verify:
docker ps                          # Should show 2 containers
curl http://localhost:3000         # Should return HTML
open http://localhost:3000         # Open dashboard in browser
```

#### Expected Results
- Dashboard loads at http://localhost:3000
- Dark theme applied
- "Connect" button visible
- After connecting (ws://localhost:9090):
  - Status turns green
  - Topics list populated
  - Can click on topics to see messages

### Manual Testing Checklist

#### Dashboard UI
- [ ] Page loads without errors
- [ ] Dark theme is active
- [ ] Header shows "ROS Robot Control"
- [ ] 3-panel layout visible

#### Connection Component
- [ ] URL input shows default (ws://localhost:9090)
- [ ] "Connect" button clickable
- [ ] After connect: status indicator turns green
- [ ] Topics count displayed
- [ ] Can view topic list

#### Topic Monitor
- [ ] Shows "Connect to ROS to see topics" when disconnected
- [ ] After connect: shows topic count
- [ ] Topics are clickable
- [ ] Message preview works for selected topic
- [ ] Refresh button works

#### Docker Services
- [ ] `docker ps` shows ros2-robot-platform
- [ ] `docker ps` shows nextjs-robot-platform
- [ ] No container restarts (check STATUS column)
- [ ] Logs show no critical errors

### Troubleshooting

#### Docker not running
```bash
# Error: "Cannot connect to the Docker daemon"
# Fix: Start Docker Desktop
open -a Docker
```

#### Port conflicts
```bash
# Error: "Bind for 0.0.0.0:3000 failed"
# Fix: Kill process using port 3000
lsof -ti:3000 | xargs kill -9
lsof -ti:9090 | xargs kill -9
```

#### ROS topics not appearing
```bash
# Check ROS container
docker exec -it ros2-robot-platform bash
ros2 topic list

# If empty, restart:
docker-compose restart ros2
```

#### Next.js build errors
```bash
# Check Next.js logs
docker-compose logs nextjs

# Rebuild:
docker-compose build nextjs
```

### Performance Tests

#### Load Test (Optional)
```bash
# Test with multiple connections
for i in {1..10}; do
  curl -s http://localhost:3000 > /dev/null &
done
wait
echo "Load test complete"
```

#### WebSocket Test
```bash
# Install wscat for testing
npm install -g wscat

# Test ROS bridge connection
wscat -c ws://localhost:9090

# In wscat prompt, try:
{"op": "advertise", "topic": "/test", "type": "std_msgs/String"}
{"op": "publish", "topic": "/test", "msg": {"data": "hello"}}
```

## Phase 2+ Tests

Tests for subsequent phases will be added as features are implemented.

### Planned Tests
- **Phase 2**: Teleoperation (keyboard, joystick, gamepad)
- **Phase 3**: Video streaming latency (<500ms)
- **Phase 3**: 3D visualization (60 FPS)
- **Phase 4**: Navigation (click-to-navigate)
- **Phase 5**: End-to-end deployment

## Continuous Integration

Future: Add GitHub Actions workflow for automated testing on PRs.

```yaml
# .github/workflows/test.yml (planned)
name: Test
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Build Docker images
        run: docker-compose build
      - name: Run tests
        run: ./tests/phase1-test.sh
```
