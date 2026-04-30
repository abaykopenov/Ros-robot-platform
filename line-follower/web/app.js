/**
 * Line Follower — Web Interface Logic
 * Connects to rosbridge, handles mode switching, PID tuning, and manual control.
 */

const CONFIG = {
    rosbridgePort: 9091,
    videoPort: 8082,
    reconnectDelay: 3000,
};

// ── State ──
let ros = null;
let connected = false;
let currentMode = 'auto';
let currentTopic = '/fpv/image_raw';
let joystickActive = false;
let cmdInterval = null;

// ── ROS Topics ──
let modePub, cmdPub;
let lineDetSub, statusSub, odomSub, batterySub;

// ── Init ──
document.addEventListener('DOMContentLoaded', () => {
    connectROS();
    setupStreamSelector();
    setupModeButtons();
    setupPIDSliders();
    setupJoystick();
    startVideoStream();
});

// ═══════════════════════════════════════════
//  ROS Connection
// ═══════════════════════════════════════════

function connectROS() {
    const host = window.location.hostname || 'localhost';
    const url = `ws://${host}:${CONFIG.rosbridgePort}`;

    ros = new ROSLIB.Ros({ url });

    ros.on('connection', () => {
        connected = true;
        updateConnectionUI(true);
        console.log('[ROS] Connected to', url);
        subscribeTopics();
        setupPublishers();
    });

    ros.on('error', (err) => {
        console.warn('[ROS] Error:', err);
    });

    ros.on('close', () => {
        connected = false;
        updateConnectionUI(false);
        console.log('[ROS] Disconnected. Reconnecting...');
        setTimeout(connectROS, CONFIG.reconnectDelay);
    });
}

function updateConnectionUI(isConnected) {
    const badge = document.getElementById('connectionBadge');
    if (isConnected) {
        badge.textContent = 'CONNECTED';
        badge.classList.add('connected');
    } else {
        badge.textContent = 'DISCONNECTED';
        badge.classList.remove('connected');
    }
}

// ═══════════════════════════════════════════
//  Publishers
// ═══════════════════════════════════════════

function setupPublishers() {
    modePub = new ROSLIB.Topic({
        ros,
        name: '/line_follower/mode',
        messageType: 'std_msgs/String'
    });

    cmdPub = new ROSLIB.Topic({
        ros,
        name: '/cmd_vel',
        messageType: 'geometry_msgs/Twist'
    });
}

// ═══════════════════════════════════════════
//  Subscribers
// ═══════════════════════════════════════════

function subscribeTopics() {
    // Line detection
    lineDetSub = new ROSLIB.Topic({
        ros,
        name: '/line_detection',
        messageType: 'line_follower/LineDetection'
    });
    lineDetSub.subscribe(onLineDetection);

    // PID status
    statusSub = new ROSLIB.Topic({
        ros,
        name: '/line_follower/status',
        messageType: 'std_msgs/String'
    });
    statusSub.subscribe(onStatus);

    // Odometry
    odomSub = new ROSLIB.Topic({
        ros,
        name: '/odom',
        messageType: 'nav_msgs/Odometry',
        throttle_rate: 200
    });
    odomSub.subscribe(onOdom);

    // Battery
    batterySub = new ROSLIB.Topic({
        ros,
        name: '/PowerVoltage',
        messageType: 'std_msgs/Float32',
        throttle_rate: 2000
    });
    batterySub.subscribe(onBattery);
}

// ═══════════════════════════════════════════
//  Callbacks
// ═══════════════════════════════════════════

function onLineDetection(msg) {
    const statusEl = document.getElementById('lineStatus');
    const offsetEl = document.getElementById('lineOffset');
    const angleEl = document.getElementById('lineAngle');
    const confBar = document.getElementById('confidenceBar');
    const offsetDot = document.getElementById('offsetDot');

    if (msg.detected) {
        statusEl.textContent = '✅ Линия найдена';
        statusEl.className = 'status-on';
    } else {
        statusEl.textContent = '❌ Нет линии';
        statusEl.className = 'status-off';
    }

    offsetEl.textContent = msg.offset.toFixed(2);
    angleEl.textContent = (msg.angle * 180 / Math.PI).toFixed(1) + '°';
    confBar.style.width = (msg.confidence * 100) + '%';

    // Move offset dot
    const percent = 50 + msg.offset * 45; // 5% to 95%
    offsetDot.style.left = percent + '%';

    // Color based on offset magnitude
    if (Math.abs(msg.offset) < 0.2) {
        offsetDot.style.background = 'var(--accent-green)';
    } else if (Math.abs(msg.offset) < 0.5) {
        offsetDot.style.background = 'var(--accent-orange)';
    } else {
        offsetDot.style.background = 'var(--accent-red)';
    }
}

function onStatus(msg) {
    try {
        const data = JSON.parse(msg.data);
        // Update PID sliders if changed externally
    } catch (e) {}
}

function onOdom(msg) {
    const pos = msg.pose.pose.position;
    const vel = msg.twist.twist;

    document.getElementById('velocity').textContent = vel.linear.x.toFixed(2) + ' m/s';
    document.getElementById('angular').textContent = vel.angular.z.toFixed(2) + ' rad/s';
    document.getElementById('position').textContent =
        `X:${pos.x.toFixed(2)} Y:${pos.y.toFixed(2)}`;
}

function onBattery(msg) {
    const v = msg.data;
    document.getElementById('battery').textContent = v.toFixed(1) + 'V';
    document.getElementById('batteryDisplay').textContent = 'BAT: ' + v.toFixed(1) + 'V';
}

// ═══════════════════════════════════════════
//  Video Stream
// ═══════════════════════════════════════════

function startVideoStream() {
    const host = window.location.hostname || 'localhost';
    const url = `http://${host}:${CONFIG.videoPort}/stream?topic=${currentTopic}&type=mjpeg&quality=50&width=640`;

    const img = document.getElementById('fpvStream');
    img.src = url;
    img.onload = () => {
        document.getElementById('videoOverlay').classList.add('hidden');
    };
    img.onerror = () => {
        document.getElementById('videoOverlay').classList.remove('hidden');
    };
}

function setupStreamSelector() {
    document.querySelectorAll('.btn-stream').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.btn-stream').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentTopic = btn.dataset.topic;
            startVideoStream();
        });
    });
}

// ═══════════════════════════════════════════
//  Mode Selection
// ═══════════════════════════════════════════

function setupModeButtons() {
    document.querySelectorAll('.btn-mode').forEach(btn => {
        btn.addEventListener('click', () => {
            const mode = btn.dataset.mode;
            setMode(mode);
        });
    });
}

function setMode(mode) {
    currentMode = mode;

    // Update UI
    document.querySelectorAll('.btn-mode').forEach(btn => {
        btn.classList.remove('active');
        if (btn.dataset.mode === mode) btn.classList.add('active');
    });

    document.getElementById('modeBadge').textContent = mode.toUpperCase();
    document.getElementById('manualControl').style.display =
        mode === 'manual' ? 'block' : 'none';

    // Publish mode to ROS
    if (connected && modePub) {
        modePub.publish(new ROSLIB.Message({ data: mode }));
    }

    // Stop manual control interval
    if (mode !== 'manual' && cmdInterval) {
        clearInterval(cmdInterval);
        cmdInterval = null;
    }
}

// ═══════════════════════════════════════════
//  PID Sliders
// ═══════════════════════════════════════════

function setupPIDSliders() {
    const sliders = [
        { id: 'kpSlider', display: 'kpValue', param: '/line_pid_controller/kp' },
        { id: 'kiSlider', display: 'kiValue', param: '/line_pid_controller/ki' },
        { id: 'kdSlider', display: 'kdValue', param: '/line_pid_controller/kd' },
        { id: 'speedSlider', display: 'speedValue', param: '/line_pid_controller/linear_speed' },
    ];

    sliders.forEach(s => {
        const slider = document.getElementById(s.id);
        const display = document.getElementById(s.display);

        slider.addEventListener('input', () => {
            display.textContent = slider.value;

            if (connected) {
                const param = new ROSLIB.Param({ ros, name: s.param });
                param.set(parseFloat(slider.value));
            }
        });
    });
}

// ═══════════════════════════════════════════
//  Manual Joystick
// ═══════════════════════════════════════════

function setupJoystick() {
    const container = document.querySelector('.joystick-bg');
    const knob = document.getElementById('joystickKnob');
    let manLinear = 0, manAngular = 0;

    function handleMove(clientX, clientY) {
        const rect = container.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const maxR = rect.width / 2 - 25;

        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > maxR) {
            dx = dx / dist * maxR;
            dy = dy / dist * maxR;
        }

        knob.style.left = `calc(50% + ${dx}px)`;
        knob.style.top = `calc(50% + ${dy}px)`;

        manLinear = -dy / maxR * 0.3;   // Forward/back
        manAngular = -dx / maxR * 0.6;  // Left/right

        document.getElementById('manLinear').textContent = manLinear.toFixed(2);
        document.getElementById('manAngular').textContent = manAngular.toFixed(2);
    }

    function resetJoystick() {
        knob.style.left = '50%';
        knob.style.top = '50%';
        manLinear = 0;
        manAngular = 0;
        document.getElementById('manLinear').textContent = '0.00';
        document.getElementById('manAngular').textContent = '0.00';
        joystickActive = false;

        // Stop sending
        if (cmdInterval) {
            clearInterval(cmdInterval);
            cmdInterval = null;
        }
        // Send stop
        if (connected && cmdPub) {
            cmdPub.publish(new ROSLIB.Message({
                linear: { x: 0, y: 0, z: 0 },
                angular: { x: 0, y: 0, z: 0 }
            }));
        }
    }

    // Mouse events
    container.addEventListener('mousedown', (e) => {
        joystickActive = true;
        handleMove(e.clientX, e.clientY);
        cmdInterval = setInterval(() => {
            if (connected && cmdPub && currentMode === 'manual') {
                cmdPub.publish(new ROSLIB.Message({
                    linear: { x: manLinear, y: 0, z: 0 },
                    angular: { x: 0, y: 0, z: manAngular }
                }));
            }
        }, 100);
    });

    window.addEventListener('mousemove', (e) => {
        if (joystickActive) handleMove(e.clientX, e.clientY);
    });

    window.addEventListener('mouseup', resetJoystick);

    // Touch events
    container.addEventListener('touchstart', (e) => {
        e.preventDefault();
        joystickActive = true;
        const touch = e.touches[0];
        handleMove(touch.clientX, touch.clientY);
        cmdInterval = setInterval(() => {
            if (connected && cmdPub && currentMode === 'manual') {
                cmdPub.publish(new ROSLIB.Message({
                    linear: { x: manLinear, y: 0, z: 0 },
                    angular: { x: 0, y: 0, z: manAngular }
                }));
            }
        }, 100);
    }, { passive: false });

    container.addEventListener('touchmove', (e) => {
        e.preventDefault();
        if (joystickActive) {
            const touch = e.touches[0];
            handleMove(touch.clientX, touch.clientY);
        }
    }, { passive: false });

    container.addEventListener('touchend', resetJoystick);
}
