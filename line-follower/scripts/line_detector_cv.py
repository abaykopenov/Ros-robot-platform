#!/usr/bin/env python3
"""
White Line Detector — simplified and robust.
Uses HSV filtering + contour shape analysis.
Designed for white tape/line on dark floor.
"""

import rospy
import cv2
import numpy as np
from sensor_msgs.msg import Image
from cv_bridge import CvBridge
from line_follower.msg import LineDetection


class LineDetectorCV:
    def __init__(self):
        rospy.init_node('line_detector_cv', anonymous=False)

        # Parameters
        self.roi_top = rospy.get_param('~roi_top', 0.45)
        self.roi_bottom = rospy.get_param('~roi_bottom', 0.95)
        self.white_v_min = rospy.get_param('~white_v_min', 180)
        self.white_s_max = rospy.get_param('~white_s_max', 50)
        self.min_area = rospy.get_param('~min_area', 500)
        self.max_area_ratio = rospy.get_param('~max_area_ratio', 0.25)
        self.min_aspect = rospy.get_param('~min_aspect', 2.0)
        self.debug_view = rospy.get_param('~debug_view', True)

        self.bridge = CvBridge()

        # Publishers
        self.detection_pub = rospy.Publisher('/line_detection', LineDetection, queue_size=1)
        self.debug_pub = rospy.Publisher('/line_debug/image_raw', Image, queue_size=1)

        # Subscriber
        self.image_sub = rospy.Subscriber(
            '/camera/rgb/image_raw', Image, self.image_callback, queue_size=1, buff_size=2**24
        )

        self.frame_count = 0
        rospy.loginfo("[LineDetector] ROI: %.0f%%-%.0f%% | V_min=%d S_max=%d" %
                      (self.roi_top*100, self.roi_bottom*100, self.white_v_min, self.white_s_max))

    def image_callback(self, msg):
        try:
            frame = self.bridge.imgmsg_to_cv2(msg, 'bgr8')
        except Exception as e:
            return

        self.frame_count += 1
        h, w = frame.shape[:2]

        # ROI — only floor area
        y1 = int(h * self.roi_top)
        y2 = int(h * self.roi_bottom)
        roi = frame[y1:y2, :]
        rh, rw = roi.shape[:2]
        roi_area = rh * rw

        # HSV threshold for white
        hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
        mask = cv2.inRange(hsv,
                           np.array([0, 0, self.white_v_min]),
                           np.array([180, self.white_s_max, 255]))

        # Cleanup
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5))
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)

        # Find contours (OpenCV 3.x compatible)
        res = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        contours = res[1] if len(res) == 3 else res[0]

        detection = LineDetection()
        detection.method = "cv"
        detection.detected = False

        # Filter contours — find LINE shapes
        candidates = []
        for cnt in contours:
            area = cv2.contourArea(cnt)
            if area < self.min_area or area > roi_area * self.max_area_ratio:
                continue

            rect = cv2.minAreaRect(cnt)
            rw2, rh2 = rect[1]
            if min(rw2, rh2) < 1:
                continue

            aspect = max(rw2, rh2) / min(rw2, rh2)
            if aspect < self.min_aspect:
                continue

            # Line width should be reasonable
            line_w = min(rw2, rh2)
            if line_w > rw * 0.3:
                continue

            candidates.append((cnt, area, aspect, rect))

        if candidates:
            # Best = largest valid line
            candidates.sort(key=lambda x: x[1], reverse=True)
            best = candidates[0]
            cnt, area, aspect, rect = best

            M = cv2.moments(cnt)
            if M["m00"] > 0:
                cx = int(M["m10"] / M["m00"])
                cy = int(M["m01"] / M["m00"])

                detection.offset = float((cx - rw / 2.0) / (rw / 2.0))
                detection.detected = True

                # Angle from minAreaRect
                angle = rect[2]
                if rect[1][0] < rect[1][1]:
                    angle += 90
                detection.angle = float(np.radians(angle - 90))

                detection.confidence = min(float(aspect / 5.0), 1.0)
                detection.confidence = max(detection.confidence, 0.2)

                # Debug draw
                if self.debug_view:
                    cv2.drawContours(frame[y1:y2], [cnt], -1, (0, 255, 0), 2)
                    box = cv2.boxPoints(rect)
                    box = np.int0(box)
                    cv2.drawContours(frame[y1:y2], [box], 0, (0, 255, 255), 2)
                    cv2.circle(frame, (cx, cy + y1), 6, (0, 0, 255), -1)
                    cv2.line(frame, (w // 2, y1), (w // 2, y2), (255, 255, 0), 1)

        if self.debug_view:
            # ROI lines
            cv2.line(frame, (0, y1), (w, y1), (100, 100, 255), 2)
            cv2.line(frame, (0, y2), (w, y2), (100, 100, 255), 1)

            # Status
            n_valid = len(candidates)
            n_raw = len(contours)
            if detection.detected:
                txt = "LINE OFF:%.2f AR:%.1f C:%.0f%%" % (detection.offset, candidates[0][2], detection.confidence*100)
                color = (0, 255, 0)
            else:
                txt = "NO LINE [%d/%d contours]" % (n_valid, n_raw)
                color = (0, 0, 255)
            cv2.putText(frame, txt, (10, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2)

            # Show mask in corner (small preview)
            mask_small = cv2.resize(mask, (160, 90))
            mask_bgr = cv2.cvtColor(mask_small, cv2.COLOR_GRAY2BGR)
            frame[5:95, w-165:w-5] = mask_bgr

        # Publish
        self.detection_pub.publish(detection)

        if self.debug_view and self.frame_count % 2 == 0:
            try:
                self.debug_pub.publish(self.bridge.cv2_to_imgmsg(frame, 'bgr8'))
            except Exception:
                pass

    def run(self):
        rospy.spin()


if __name__ == '__main__':
    try:
        LineDetectorCV().run()
    except rospy.ROSInterruptException:
        pass
