#!/bin/bash

# Phase 1 Integration Test Script
# Run this after Docker is running to verify Phase 1

set -e

echo "🧪 Phase 1 Integration Tests"
echo "=============================="
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Test counter
TESTS_PASSED=0
TESTS_FAILED=0

# Function to run test
run_test() {
    local test_name="$1"
    local test_command="$2"
    
    echo -n "Testing: $test_name... "
    
    if eval "$test_command" > /dev/null 2>&1; then
        echo -e "${GREEN}✅ PASS${NC}"
        ((TESTS_PASSED++))
        return 0
    else
        echo -e "${RED}❌ FAIL${NC}"
        ((TESTS_FAILED++))
        return 1
    fi
}

# Check Docker
echo "1️⃣ Checking Prerequisites..."
echo "------------------------------"

run_test "Docker installed" "docker --version"
run_test "Docker Compose installed" "docker-compose --version"
run_test "Docker daemon running" "docker ps"

echo ""
echo "2️⃣ Building Images..."
echo "----------------------"

cd "$(dirname "$0")"

run_test "Build ROS Docker image" "docker build -t ros2-test docker/ros2-humble-gazebo/"
run_test "Build Next.js Docker image" "docker build -t nextjs-test ros-robot-control/"

echo ""
echo "3️⃣ Starting Services..."
echo "------------------------"

# Start services
docker-compose up -d

# Wait for services to be ready
echo "Waiting for services to start (30s)..."
sleep 30

echo ""
echo "4️⃣ Testing ROS Service..."
echo "--------------------------"

run_test "ROS container running" "docker ps | grep ros2-robot-platform"
run_test "ROS bridge port open" "nc -z localhost 9090"
run_test "ROS topics available" "docker exec ros2-robot-platform ros2 topic list"

echo ""
echo "5️⃣ Testing Next.js Service..."
echo "------------------------------"

run_test "Next.js container running" "docker ps | grep nextjs-robot-platform"
run_test "Next.js HTTP port open" "nc -z localhost 3000"
run_test "Dashboard responds" "curl -s -o /dev/null -w '%{http_code}' http://localhost:3000 | grep -q 200"

echo ""
echo "6️⃣ Testing Integration..."
echo "--------------------------"

# Check if we can get ROS info via API
run_test "ROS info API" "curl -s http://localhost:3000/api/ros | grep -q 'rosbridge'"

echo ""
echo "=============================="
echo "📊 Test Results"
echo "=============================="
echo -e "${GREEN}Passed: $TESTS_PASSED${NC}"
echo -e "${RED}Failed: $TESTS_FAILED${NC}"
echo ""

if [ $TESTS_FAILED -eq 0 ]; then
    echo -e "${GREEN}🎉 All tests passed! Phase 1 is working correctly.${NC}"
    echo ""
    echo "Next steps:"
    echo "1. Open browser: http://localhost:3000"
    echo "2. Click 'Connect' with ws://localhost:9090"
    echo "3. Verify topics appear"
    echo ""
    echo "To stop: docker-compose down"
    exit 0
else
    echo -e "${YELLOW}⚠️  Some tests failed. Check the output above.${NC}"
    echo ""
    echo "Debug commands:"
    echo "- View logs: docker-compose logs"
    echo "- ROS logs: docker-compose logs ros2"
    echo "- Next.js logs: docker-compose logs nextjs"
    echo "- Check containers: docker ps -a"
    exit 1
fi
