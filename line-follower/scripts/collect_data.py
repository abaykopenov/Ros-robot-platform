#!/usr/bin/env python3
"""
Data Collection Script for MobileNet-v2 Line Follower.
Captures camera frames and labels them using the classical CV detector.
Saves frames as JPEG + labels.csv with (offset, angle, detected).

Usage:
  rosrun line_follower collect_data.py

Drive the robot manually along the line — the CV detector provides weak labels.
Then manually review and clean up bad labels.
"""

import rospy
import cv2
import csv
import os
import time
import numpy as np
from sensor_msgs.msg import Image
from cv_bridge import CvBridge
from line_follower.msg import LineDetection


class DataCollector:
    def __init__(self):
        rospy.init_node('data_collector', anonymous=False)

        self.save_dir = rospy.get_param('~save_dir', '/home/wheeltec/ros/line-follower/data')
        self.interval = rospy.get_param('~interval', 0.2)  # Save every 0.2s (5 FPS)
        self.img_size = (224, 224)  # MobileNet-v2 input size

        os.makedirs(self.save_dir, exist_ok=True)
        os.makedirs(os.path.join(self.save_dir, 'frames'), exist_ok=True)

        self.bridge = CvBridge()
        self.frame_id = 0
        self.last_save = 0
        self.latest_detection = None
        self.collecting = True

        # CSV file for labels
        self.csv_path = os.path.join(self.save_dir, 'labels.csv')
        self.csv_exists = os.path.exists(self.csv_path)
        self.csv_file = open(self.csv_path, 'a', newline='')
        self.csv_writer = csv.writer(self.csv_file)
        if not self.csv_exists:
            self.csv_writer.writerow(['filename', 'offset', 'angle', 'confidence', 'detected'])

        # Count existing frames
        existing = len([f for f in os.listdir(os.path.join(self.save_dir, 'frames'))
                        if f.endswith('.jpg')])
        self.frame_id = existing
        rospy.loginfo("[Collector] Starting from frame %d. Save dir: %s" %
                      (self.frame_id, self.save_dir))

        # Subscribers
        rospy.Subscriber('/camera/rgb/image_raw', Image,
                         self.image_callback, queue_size=1, buff_size=2**24)
        rospy.Subscriber('/line_detection', LineDetection,
                         self.detection_callback, queue_size=1)

    def detection_callback(self, msg):
        self.latest_detection = msg

    def image_callback(self, msg):
        if not self.collecting:
            return

        now = time.time()
        if now - self.last_save < self.interval:
            return
        self.last_save = now

        try:
            frame = self.bridge.imgmsg_to_cv2(msg, 'bgr8')
        except Exception:
            return

        # Resize to MobileNet input
        resized = cv2.resize(frame, self.img_size)

        # Save frame
        fname = "frame_%06d.jpg" % self.frame_id
        fpath = os.path.join(self.save_dir, 'frames', fname)
        cv2.imwrite(fpath, resized)

        # Save label from CV detector
        det = self.latest_detection
        if det and det.detected:
            offset = det.offset
            angle = det.angle
            conf = det.confidence
            detected = 1
        else:
            offset = 0.0
            angle = 0.0
            conf = 0.0
            detected = 0

        self.csv_writer.writerow([fname, "%.4f" % offset, "%.4f" % angle,
                                  "%.4f" % conf, detected])
        self.csv_file.flush()

        self.frame_id += 1
        if self.frame_id % 50 == 0:
            rospy.loginfo("[Collector] Saved %d frames" % self.frame_id)

    def run(self):
        rospy.loginfo("[Collector] Recording... Press Ctrl+C to stop")
        rospy.on_shutdown(self.shutdown)
        rospy.spin()

    def shutdown(self):
        self.collecting = False
        self.csv_file.close()
        rospy.loginfo("[Collector] Saved %d frames total to %s" %
                      (self.frame_id, self.save_dir))


if __name__ == '__main__':
    try:
        DataCollector().run()
    except rospy.ROSInterruptException:
        pass
