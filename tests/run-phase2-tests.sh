#!/bin/bash

# Complete Phase 2 Testing Suite
# Run this to test all Phase 2 features with Gazebo simulation

set -e

echo "🧪 Phase 2 Testing Suite"
echo "========================="
echo ""

YELLOW='\033[1;33m'
GREEN='\033[0;32m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}Prerequisites:${NC}"
echo "1. Docker Desktop installed and running"
echo "2. Ports 3000 and 9090 available"
echo ""

# Step 1: Check Docker
echo -e "${YELLOW}Step 1: Checking Docker...${NC}"
if ! docker ps > /dev/null 2>&1; then
    echo -e "${RED}❌ Docker not running!${NC}"
    echo "Start Docker Desktop: open -a Docker"
    exit 1
fi
echo -e "${GREEN}✓ Docker is running${NC}"
echo ""

# Step 2: Start simulation
echo -e "${YELLOW}Step 2: Starting Robot Simulation...${NC}"
echo "This will start:"
echo "  - ROS 2 Humble"
echo "  - Gazebo simulator"
echo "  - TurtleBot3 robot"
echo "  - Rosbridge server"
echo "  - Next.js dashboard"
echo ""
echo "Running: docker-compose up -d"
docker-compose up -d
echo ""

# Step 3: Wait for services
echo -e "${YELLOW}Step 3: Waiting for services to start...${NC}"
echo "⏳ Waiting 30 seconds for initialization..."
sleep 30

# Step 4: Check services
echo -e "${YELLOW}Step 4: Verifying services...${NC}"
if docker ps | grep -q "ros2-robot-platform"; then
    echo -e "${GREEN}✓ ROS 2 container running${NC}"
else
    echo -e "${RED}❌ ROS 2 container not running!${NC}"
    exit 1
fi

if docker ps | grep -q "nextjs-robot-platform"; then
    echo -e "${GREEN}✓ Next.js container running${NC}"
else
    echo -e "${RED}❌ Next.js container not running!${NC}"
    exit 1
fi

echo ""

# Step 5: Test endpoints
echo -e "${YELLOW}Step 5: Testing endpoints...${NC}"
if curl -s -o /dev/null -w "%{http_code}" http://localhost:3000 | grep -q "200"; then
    echo -e "${GREEN}✓ Dashboard accessible at http://localhost:3000${NC}"
else
    echo -e "${RED}❌ Dashboard not responding${NC}"
fi

if nc -z localhost 9090 2>/dev/null; then
    echo -e "${GREEN}✓ ROS Bridge port 9090 open${NC}"
else
    echo -e "${RED}❌ ROS Bridge port 9090 not accessible${NC}"
fi

echo ""

# Summary
echo "========================="
echo -e "${GREEN}🎉 Phase 2 Test Environment Ready!${NC}"
echo "========================="
echo ""
echo -e "${BLUE}Access Points:${NC}"
echo "  Dashboard:   http://localhost:3000"
echo "  ROS Bridge:  ws://localhost:9090"
echo ""
echo -e "${YELLOW}Testing Steps:${NC}"
echo "1. Open http://localhost:3000"
echo "2. Click 'Connect' with ws://localhost:9090"
echo "3. Test Keyboard Control (WASD + Space)"
echo "4. Test Virtual Joystick (drag circle)"
echo "5. Test Emergency Stop (red button)"
echo "6. Check Odometry and Battery panels"
echo ""
echo -e "${YELLOW}Press Ctrl+C to stop${NC}"

# Show status
docker-compose logs -f
