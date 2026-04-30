#!/usr/bin/env python3
"""
FPV Stream with HUD overlay.
Captures camera, overlays telemetry and line detection info,
publishes as /fpv/image_raw for web_video_server MJPEG streaming.
"""

import rospy
import cv2
import numpy as np
import json
from sensor_msgs.msg import Image
from nav_msgs.msg import Odometry
from std_msgs.msg import String, Float32
from geometry_msgs.msg import Twist
from cv_bridge import CvBridge
from line_follower.msg import LineDetection


class FPVStream:
    def __init__(self):
        rospy.init_node('fpv_stream', anonymous=False)

        self.bridge = CvBridge()
        self.frame_width = rospy.get_param('~width', 640)
        self.frame_height = rospy.get_param('~height', 480)
        self.fps_target = rospy.get_param('~fps', 15)

        # State
        self.latest_frame = None
        self.line_detection = None
        self.odom_x = 0.0
        self.odom_y = 0.0
        self.linear_vel = 0.0
        self.angular_vel = 0.0
        self.battery = 0.0
        self.mode = "auto"
        self.pid_error = 0.0
        self.fps_counter = 0
        self.fps_actual = 0.0
        self.fps_timer = rospy.Time.now()

        # Publishers
        self.fpv_pub = rospy.Publisher('/fpv/image_raw', Image, queue_size=1)

        # Subscribers
        rospy.Subscriber('/camera/rgb/image_raw', Image,
                         self.camera_callback, queue_size=1, buff_size=2**24)
        rospy.Subscriber('/line_detection', LineDetection,
                         self.line_callback, queue_size=1)
        rospy.Subscriber('/odom', Odometry,
                         self.odom_callback, queue_size=1)
        rospy.Subscriber('/cmd_vel', Twist,
                         self.cmd_callback, queue_size=1)
        rospy.Subscriber('/PowerVoltage', Float32,
                         self.battery_callback, queue_size=1)
        rospy.Subscriber('/line_follower/status', String,
                         self.status_callback, queue_size=1)

        # Timer for FPV output
        self.timer = rospy.Timer(rospy.Duration(1.0 / self.fps_target), self.publish_fpv)

        rospy.loginfo(f"[FPV] Started. Output: /fpv/image_raw @ {self.fps_target}Hz")

    def camera_callback(self, msg):
        try:
            self.latest_frame = self.bridge.imgmsg_to_cv2(msg, 'bgr8')
        except Exception:
            pass

    def line_callback(self, msg):
        self.line_detection = msg

    def odom_callback(self, msg):
        self.odom_x = msg.pose.pose.position.x
        self.odom_y = msg.pose.pose.position.y

    def cmd_callback(self, msg):
        self.linear_vel = msg.linear.x
        self.angular_vel = msg.angular.z

    def battery_callback(self, msg):
        self.battery = msg.data

    def status_callback(self, msg):
        try:
            data = json.loads(msg.data)
            self.mode = data.get("mode", "?")
            self.pid_error = data.get("error", 0.0)
        except Exception:
            pass

    def publish_fpv(self, event):
        if self.latest_frame is None:
            return

        # Resize frame
        frame = cv2.resize(self.latest_frame, (self.frame_width, self.frame_height))
        h, w = frame.shape[:2]

        # ── FPS counter ──
        self.fps_counter += 1
        elapsed = (rospy.Time.now() - self.fps_timer).to_sec()
        if elapsed >= 1.0:
            self.fps_actual = self.fps_counter / elapsed
            self.fps_counter = 0
            self.fps_timer = rospy.Time.now()

        # ── Draw HUD ──
        self.draw_hud(frame, w, h)

        # ── Publish ──
        try:
            fpv_msg = self.bridge.cv2_to_imgmsg(frame, 'bgr8')
            self.fpv_pub.publish(fpv_msg)
        except Exception:
            pass

    def draw_hud(self, frame, w, h):
        # Semi-transparent overlay
        overlay = frame.copy()

        # ── Top bar ──
        cv2.rectangle(overlay, (0, 0), (w, 45), (0, 0, 0), -1)
        cv2.addWeighted(overlay, 0.6, frame, 0.4, 0, frame)

        # Mode indicator
        mode_colors = {"auto": (0, 255, 0), "manual": (0, 200, 255), "stop": (0, 0, 255)}
        mode_color = mode_colors.get(self.mode, (200, 200, 200))
        cv2.putText(frame, f"[{self.mode.upper()}]", (10, 30),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, mode_color, 2)

        # Speed
        cv2.putText(frame, f"{self.linear_vel:.2f}m/s", (180, 30),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)

        # Battery
        bat_color = (0, 255, 0) if self.battery > 11.0 else (0, 0, 255)
        cv2.putText(frame, f"BAT:{self.battery:.1f}V", (w - 150, 30),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, bat_color, 1)

        # FPS
        cv2.putText(frame, f"FPV:{self.fps_actual:.0f}fps", (w - 150, 15),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.4, (150, 150, 150), 1)

        # ── Crosshair ──
        cx, cy = w // 2, h // 2 + 50  # Lower center (looking at floor)
        cv2.line(frame, (cx - 20, cy), (cx + 20, cy), (0, 255, 255), 1)
        cv2.line(frame, (cx, cy - 15), (cx, cy + 15), (0, 255, 255), 1)

        # ── Line detection overlay ──
        if self.line_detection and self.line_detection.detected:
            ld = self.line_detection

            # Offset indicator bar
            bar_y = h - 50
            bar_w = int(w * 0.6)
            bar_x = (w - bar_w) // 2
            cv2.rectangle(frame, (bar_x, bar_y), (bar_x + bar_w, bar_y + 20), (50, 50, 50), -1)

            # Center marker
            center_x = bar_x + bar_w // 2
            cv2.line(frame, (center_x, bar_y), (center_x, bar_y + 20), (0, 255, 255), 2)

            # Offset indicator (green dot)
            offset_x = int(center_x + ld.offset * bar_w / 2)
            offset_color = (0, 255, 0) if abs(ld.offset) < 0.3 else (0, 165, 255)
            cv2.circle(frame, (offset_x, bar_y + 10), 8, offset_color, -1)

            # Confidence bar
            conf_w = int(ld.confidence * 100)
            cv2.rectangle(frame, (10, h - 30), (10 + conf_w, h - 15), (0, 255, 0), -1)
            cv2.putText(frame, f"CONF:{ld.confidence:.0%}", (10, h - 35),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 255, 0), 1)

            # Line angle indicator
            angle_deg = np.degrees(ld.angle)
            cv2.putText(frame, f"ANG:{angle_deg:.1f}", (w - 120, h - 35),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 0), 1)
        else:
            # No line warning
            cv2.putText(frame, "! NO LINE !", (w // 2 - 60, h - 40),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)

        # ── Bottom info bar ──
        info = f"X:{self.odom_x:.2f} Y:{self.odom_y:.2f} w:{self.angular_vel:.2f}"
        cv2.putText(frame, info, (10, h - 5),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.4, (180, 180, 180), 1)

    def run(self):
        rospy.spin()


if __name__ == '__main__':
    try:
        fpv = FPVStream()
        fpv.run()
    except rospy.ROSInterruptException:
        pass
