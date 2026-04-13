#!/bin/bash

# Phase 2 Static Test Script
# Tests file structure, imports, and basic syntax without Docker

set -e

echo "🧪 Phase 2 Static Tests"
echo "========================"
echo ""

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

TESTS_PASSED=0
TESTS_FAILED=0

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

echo "1️⃣ File Structure Tests"
echo "-------------------------"

cd "$(dirname "$0")/../ros-robot-control"

# Check all Phase 2 components exist
run_test "KeyboardTeleop.tsx exists" "test -f components/KeyboardTeleop.tsx"
run_test "VirtualJoystick.tsx exists" "test -f components/VirtualJoystick.tsx"
run_test "EmergencyStop.tsx exists" "test -f components/EmergencyStop.tsx"
run_test "OdometryPanel.tsx exists" "test -f components/OdometryPanel.tsx"
run_test "BatteryPanel.tsx exists" "test -f components/BatteryPanel.tsx"
run_test "RosConnection.tsx exists" "test -f components/RosConnection.tsx"
run_test "TopicMonitor.tsx exists" "test -f components/TopicMonitor.tsx"

echo ""
echo "2️⃣ Import Tests"
echo "----------------"

# Check imports in components
run_test "KeyboardTeleop imports valid" "grep -q 'useRosStore' components/KeyboardTeleop.tsx && grep -q 'lucide-react' components/KeyboardTeleop.tsx"
run_test "VirtualJoystick imports valid" "grep -q 'useRosStore' components/VirtualJoystick.tsx && grep -q 'useRef' components/VirtualJoystick.tsx"
run_test "EmergencyStop imports valid" "grep -q 'useRosStore' components/EmergencyStop.tsx && grep -q 'AlertOctagon' components/EmergencyStop.tsx"
run_test "OdometryPanel imports valid" "grep -q 'useRosStore' components/OdometryPanel.tsx && grep -q 'Navigation' components/OdometryPanel.tsx"
run_test "BatteryPanel imports valid" "grep -q 'useRosStore' components/BatteryPanel.tsx && grep -q 'Battery' components/BatteryPanel.tsx"

echo ""
echo "3️⃣ Store Tests"
echo "---------------"

run_test "ros-store.ts exists" "test -f store/ros-store.ts"
run_test "Auto-reconnect in store" "grep -q 'autoReconnect' store/ros-store.ts"
run_test "Reconnect attempts in store" "grep -q 'reconnectAttempts' store/ros-store.ts"
run_test "Max reconnect in store" "grep -q 'maxReconnectAttempts' store/ros-store.ts"

echo ""
echo "4️⃣ Page Tests"
echo "--------------"

run_test "page.tsx imports all components" "grep -q 'KeyboardTeleop' app/page.tsx && grep -q 'VirtualJoystick' app/page.tsx && grep -q 'EmergencyStop' app/page.tsx"
run_test "page.tsx uses EmergencyStop first" "grep -B5 'EmergencyStop' app/page.tsx | grep -q 'Emergency Stop'"
run_test "page.tsx shows Phase 2" "grep -q 'Phase 2' app/page.tsx"

echo ""
echo "5️⃣ Syntax Tests"
echo "----------------"

# Check for common syntax issues
run_test "No 'use client' missing" "grep -l 'useState\|useEffect\|useRef' components/*.tsx | xargs -I {} grep -q \"'use client'\" {}"
run_test "All components exported" "grep -q 'export function' components/KeyboardTeleop.tsx && grep -q 'export function' components/VirtualJoystick.tsx"
run_test "TypeScript interfaces defined" "grep -q 'interface' components/KeyboardTeleop.tsx || grep -q 'type' components/KeyboardTeleop.tsx"

echo ""
echo "6️⃣ Package.json Tests"
echo "---------------------"

run_test "package.json valid JSON" "cat package.json | python3 -c 'import json,sys; json.load(sys.stdin)'"
run_test "Vitest in devDependencies" "grep -q 'vitest' package.json"
run_test "React Testing Library present" "grep -q '@testing-library/react' package.json"

echo ""
echo "========================"
echo "📊 Test Results"
echo "========================"
echo -e "${GREEN}Passed: $TESTS_PASSED${NC}"
echo -e "${RED}Failed: $TESTS_FAILED${NC}"
echo ""

if [ $TESTS_FAILED -eq 0 ]; then
    echo -e "${GREEN}🎉 All Phase 2 static tests passed!${NC}"
    echo ""
    echo "Next steps:"
    echo "1. Start Docker: open -a Docker"
    echo "2. Run: docker-compose up"
    echo "3. Test live at http://localhost:3000"
    exit 0
else
    echo -e "${YELLOW}⚠️  Some tests failed. Review output above.${NC}"
    exit 1
fi
