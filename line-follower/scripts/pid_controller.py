#!/usr/bin/env python3
"""
PID Controller for white line following with PREDICTIVE steering.
Uses both offset AND angle for anticipatory turning.
Subscribes to /line_detection and publishes /cmd_vel.
"""

import rospy
import json
import math
from geometry_msgs.msg import Twist
from std_msgs.msg import String
from line_follower.msg import LineDetection


class PIDController:
    def __init__(self):
        rospy.init_node('line_pid_controller', anonymous=False)

        # PID parameters for offset
        self.kp = rospy.get_param('~kp', 0.8)
        self.ki = rospy.get_param('~ki', 0.0)
        self.kd = rospy.get_param('~kd', 0.3)

        # Angle feedforward gain — KEY for anticipatory turning
        self.ka = rospy.get_param('~ka', 1.2)  # Angle weight (high = turn early)

        # Speed limits
        self.linear_speed = rospy.get_param('~linear_speed', 0.2)
        self.max_angular = rospy.get_param('~max_angular', 1.0)   # Increased from 0.6
        self.min_confidence = rospy.get_param('~min_confidence', 0.5)
        self.lost_timeout = rospy.get_param('~lost_timeout', 2.0)

        # Speed reduction on turns
        self.turn_slowdown = rospy.get_param('~turn_slowdown', 0.6)  # How much to slow on turns
        self.min_speed = rospy.get_param('~min_speed', 0.08)  # Minimum forward speed

        # State
        self.mode = "stop"
        self.integral = 0.0
        self.prev_error = 0.0
        self.last_detection_time = rospy.Time.now()
        self.line_detected = False
        self.last_angular = 0.0
        self.last_offset = 0.0
        self.last_angle = 0.0

        # Publishers
        self.cmd_pub = rospy.Publisher('/cmd_vel', Twist, queue_size=1)
        self.status_pub = rospy.Publisher('/line_follower/status', String, queue_size=1)

        # Subscribers
        self.detection_sub = rospy.Subscriber('/line_detection', LineDetection,
                                              self.detection_callback, queue_size=1)
        self.mode_sub = rospy.Subscriber('/line_follower/mode', String,
                                         self.mode_callback, queue_size=1)

        # Control loop timer (20Hz)
        self.timer = rospy.Timer(rospy.Duration(0.05), self.control_loop)

        rospy.loginfo("[PID] Started. Kp=%.1f Ki=%.1f Kd=%.1f Ka=%.1f" %
                      (self.kp, self.ki, self.kd, self.ka))
        rospy.loginfo("[PID] Speed=%.1fm/s MaxAng=%.1frad/s" %
                      (self.linear_speed, self.max_angular))

    def mode_callback(self, msg):
        new_mode = msg.data.lower().strip()
        if new_mode in ("auto", "manual", "stop"):
            if new_mode != self.mode:
                rospy.loginfo("[PID] Mode changed: %s -> %s" % (self.mode, new_mode))
                self.mode = new_mode
                self.integral = 0.0
                self.prev_error = 0.0
                if new_mode != "auto":
                    self.stop_robot()

    def detection_callback(self, msg):
        if msg.detected and msg.confidence >= self.min_confidence:
            self.line_detected = True
            self.last_detection_time = rospy.Time.now()
            self.last_offset = msg.offset
            self.last_angle = msg.angle
        else:
            self.line_detected = False

        if self.mode != "auto":
            return

        if not msg.detected or msg.confidence < self.min_confidence:
            # Line lost — use last known angle to keep turning
            if (rospy.Time.now() - self.last_detection_time).to_sec() < self.lost_timeout:
                # Continue turning in the direction we were going
                twist = Twist()
                twist.linear.x = self.min_speed
                twist.angular.z = self.last_angular * 0.8  # Fade out
                self.cmd_pub.publish(twist)
            return

        # ═══ PREDICTIVE PID ═══
        # Error = offset (where the line IS) + angle lookahead (where it WILL BE)
        offset = msg.offset    # -1..1 current position
        angle = msg.angle      # radians, line direction

        # Lookahead: predict where the line will be
        # angle > 0 means line curves right → robot needs to turn right
        lookahead = angle * 0.5  # Predicted future offset from angle

        # Combined error: current position + predicted direction
        error = offset + lookahead

        dt = 0.05  # 20Hz

        # PID on combined error
        self.integral += error * dt
        self.integral = max(-1.0, min(1.0, self.integral))

        derivative = (error - self.prev_error) / dt if dt > 0 else 0.0
        self.prev_error = error

        # PID output → angular velocity
        angular = -(self.kp * error + self.ki * self.integral + self.kd * derivative)

        # Add direct angle feedforward — anticipatory steering
        # This makes the robot START turning before the line moves off center
        angular += -self.ka * angle

        # Clamp
        angular = max(-self.max_angular, min(self.max_angular, angular))
        self.last_angular = angular

        # ═══ ADAPTIVE SPEED ═══
        # Slow down proportionally to how sharp the turn is
        turn_severity = abs(offset) + abs(angle) * 0.5
        speed_factor = 1.0 - self.turn_slowdown * min(turn_severity, 1.0)
        linear = self.linear_speed * max(speed_factor, self.min_speed / self.linear_speed)

        # Publish
        twist = Twist()
        twist.linear.x = linear
        twist.angular.z = angular
        self.cmd_pub.publish(twist)

    def control_loop(self, event):
        if self.mode == "auto":
            time_since = (rospy.Time.now() - self.last_detection_time).to_sec()
            if time_since > self.lost_timeout:
                self.stop_robot()
                if int(time_since * 10) % 30 == 0:
                    rospy.logwarn("[PID] Line lost for %.1fs — STOPPED" % time_since)

        # Publish status
        status = {
            "mode": self.mode,
            "line_detected": self.line_detected,
            "kp": self.kp,
            "ki": self.ki,
            "kd": self.kd,
            "ka": self.ka,
            "linear_speed": self.linear_speed,
            "error": self.prev_error,
            "integral": self.integral,
            "angle": self.last_angle
        }
        self.status_pub.publish(String(data=json.dumps(status)))

    def stop_robot(self):
        twist = Twist()
        self.cmd_pub.publish(twist)

    def run(self):
        rospy.on_shutdown(self.stop_robot)
        rospy.spin()


if __name__ == '__main__':
    try:
        PIDController().run()
    except rospy.ROSInterruptException:
        pass
