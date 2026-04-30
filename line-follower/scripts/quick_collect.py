#!/usr/bin/env python3
"""
Quick data collector: saves camera frames while you drive manually.
Records frames at 5 FPS, saves with manual offset labels.

Run alongside the demo:
  rosrun line_follower quick_collect.py

Then drive the robot MANUALLY along the white line.
Each frame is saved with the robot's current steering as the label.
After collection, retrain with: python3 train_mobilenet.py --data ./data_real
"""

import rospy
import cv2
import csv
import os
import time
import numpy as np
from sensor_msgs.msg import Image
from geometry_msgs.msg import Twist
from cv_bridge import CvBridge


class QuickCollector:
    def __init__(self):
        rospy.init_node('quick_collector', anonymous=False)

        self.save_dir = rospy.get_param('~save_dir', '/home/wheeltec/ros/line-follower/data_real')
        self.interval = 0.2  # 5 FPS
        self.img_size = (224, 224)

        os.makedirs(os.path.join(self.save_dir, 'frames'), exist_ok=True)

        self.bridge = CvBridge()
        self.frame_id = 0
        self.last_save = 0
        self.latest_cmd = None
        self.latest_frame = None

        # Count existing
        existing = [f for f in os.listdir(os.path.join(self.save_dir, 'frames'))
                    if f.endswith('.jpg')] if os.path.exists(os.path.join(self.save_dir, 'frames')) else []
        self.frame_id = len(existing)

        # CSV
        self.csv_path = os.path.join(self.save_dir, 'labels.csv')
        is_new = not os.path.exists(self.csv_path)
        self.csv_file = open(self.csv_path, 'a', newline='')
        self.csv_writer = csv.writer(self.csv_file)
        if is_new:
            self.csv_writer.writerow(['filename', 'offset', 'angle', 'confidence', 'detected'])

        # Subscribe to cmd_vel (manual driving = labels)
        rospy.Subscriber('/cmd_vel', Twist, self.cmd_callback, queue_size=1)
        rospy.Subscriber('/camera/rgb/image_raw', Image, self.img_callback,
                         queue_size=1, buff_size=2**24)

        rospy.loginfo("[Collect] Starting from frame %d. Dir: %s" % (self.frame_id, self.save_dir))
        rospy.loginfo("[Collect] Drive MANUALLY along the line! Ctrl+C to stop.")

    def cmd_callback(self, msg):
        self.latest_cmd = msg

    def img_callback(self, msg):
        now = time.time()
        if now - self.last_save < self.interval:
            return
        self.last_save = now

        try:
            frame = self.bridge.imgmsg_to_cv2(msg, 'bgr8')
        except Exception:
            return

        # Only save when robot is moving (user is driving along line)
        cmd = self.latest_cmd
        if cmd is None:
            return

        is_moving = abs(cmd.linear.x) > 0.02 or abs(cmd.angular.z) > 0.05

        # Calculate offset from angular command
        # angular.z > 0 = turning left = line is to the left = negative offset
        if is_moving and abs(cmd.linear.x) > 0.02:
            # Estimate offset from steering
            offset = -cmd.angular.z / 1.0  # Normalize
            offset = max(-1.0, min(1.0, offset))
            angle = -cmd.angular.z * 0.5
            detected = 1
            conf = 0.9
        elif not is_moving:
            # Robot stopped — no line or paused
            offset = 0.0
            angle = 0.0
            detected = 0
            conf = 0.0
        else:
            return

        # Resize and save
        resized = cv2.resize(frame, self.img_size)
        fname = "frame_%06d.jpg" % self.frame_id
        cv2.imwrite(os.path.join(self.save_dir, 'frames', fname), resized)

        self.csv_writer.writerow([fname, "%.4f" % offset, "%.4f" % angle,
                                  "%.4f" % conf, detected])
        self.csv_file.flush()
        self.frame_id += 1

        if self.frame_id % 25 == 0:
            rospy.loginfo("[Collect] %d frames saved (moving=%s)" %
                          (self.frame_id, is_moving))

    def run(self):
        rospy.on_shutdown(self.shutdown)
        rospy.spin()

    def shutdown(self):
        self.csv_file.close()
        rospy.loginfo("[Collect] Done! %d frames saved to %s" %
                      (self.frame_id, self.save_dir))
        rospy.loginfo("[Collect] Retrain: python3 scripts/train_mobilenet.py --data %s --epochs 30" %
                      self.save_dir)


if __name__ == '__main__':
    try:
        QuickCollector().run()
    except rospy.ROSInterruptException:
        pass
