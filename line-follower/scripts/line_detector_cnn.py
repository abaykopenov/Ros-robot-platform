#!/usr/bin/env python3
"""
CNN Line Detector using MobileNet-v2.
Supports: TensorRT (native), PyTorch fallback.
No pycuda needed — uses TensorRT Python API with CUDA tensors via torch.
"""

import rospy
import cv2
import numpy as np
import os
from sensor_msgs.msg import Image
from cv_bridge import CvBridge
from line_follower.msg import LineDetection

BACKEND = None


class LineDetectorCNN:
    def __init__(self):
        rospy.init_node('line_detector_cnn', anonymous=False)

        model_dir = rospy.get_param('~model_dir', '/home/wheeltec/ros/line-follower/models')
        self.img_size = (224, 224)
        self.bridge = CvBridge()
        self.frame_count = 0
        self.backend = None

        # ImageNet normalization
        self.mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
        self.std = np.array([0.229, 0.224, 0.225], dtype=np.float32)

        # Try backends in order: TensorRT+torch, PyTorch
        trt_path = os.path.join(model_dir, 'mobilenet_v2_line.trt')
        pth_path = os.path.join(model_dir, 'mobilenet_v2_line_best.pth')

        # --- TensorRT via torch.cuda ---
        if os.path.exists(trt_path):
            try:
                import tensorrt as trt
                import torch
                self.torch = torch

                logger = trt.Logger(trt.Logger.WARNING)
                with open(trt_path, 'rb') as f:
                    runtime = trt.Runtime(logger)
                    self.engine = runtime.deserialize_cuda_engine(f.read())
                self.context = self.engine.create_execution_context()

                # Allocate GPU tensors via torch
                self.d_input = torch.zeros(1, 3, 224, 224, dtype=torch.float32, device='cuda')
                self.d_output = torch.zeros(1, 3, dtype=torch.float32, device='cuda')
                self.stream = torch.cuda.Stream()

                self.backend = 'tensorrt'
                rospy.loginfo("[CNN] TensorRT loaded: %s" % trt_path)
            except Exception as e:
                rospy.logwarn("[CNN] TensorRT failed: %s" % str(e))

        # --- PyTorch fallback ---
        if self.backend is None and os.path.exists(pth_path):
            try:
                import torch
                import torch.nn as nn
                from torchvision import models
                self.torch = torch

                self.device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')

                class Net(nn.Module):
                    def __init__(self):
                        super().__init__()
                        self.backbone = models.mobilenet_v2(pretrained=False)
                        nf = self.backbone.classifier[1].in_features
                        self.backbone.classifier = nn.Sequential(
                            nn.Dropout(0.3), nn.Linear(nf, 128),
                            nn.ReLU(True), nn.Dropout(0.2), nn.Linear(128, 3))
                    def forward(self, x):
                        return self.backbone(x)

                self.model = Net()
                self.model.load_state_dict(torch.load(pth_path, map_location=self.device))
                self.model.eval().to(self.device)
                self.backend = 'pytorch'
                rospy.loginfo("[CNN] PyTorch loaded on %s: %s" % (self.device, pth_path))
            except Exception as e:
                rospy.logerr("[CNN] PyTorch failed: %s" % str(e))

        if self.backend is None:
            rospy.logerr("[CNN] No model found! Train first.")
            return

        # Publishers
        self.detection_pub = rospy.Publisher('/line_detection', LineDetection, queue_size=1)
        self.debug_pub = rospy.Publisher('/line_debug/image_raw', Image, queue_size=1)

        # Subscriber
        self.image_sub = rospy.Subscriber(
            '/camera/rgb/image_raw', Image, self.image_callback,
            queue_size=1, buff_size=2**24)

        rospy.loginfo("[CNN] Ready! Backend: %s" % self.backend)

    def preprocess(self, frame):
        img = cv2.resize(frame, self.img_size)
        img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        img = img.astype(np.float32) / 255.0
        img = (img - self.mean) / self.std
        img = np.transpose(img, (2, 0, 1))
        return img

    def predict_trt(self, img_np):
        torch = self.torch
        with torch.cuda.stream(self.stream):
            self.d_input.copy_(torch.from_numpy(img_np).unsqueeze(0))
            bindings = [self.d_input.data_ptr(), self.d_output.data_ptr()]
            self.context.execute_v2(bindings)
        self.stream.synchronize()
        return self.d_output.cpu().numpy()[0]

    def predict_pytorch(self, img_np):
        torch = self.torch
        with torch.no_grad():
            tensor = torch.from_numpy(img_np).unsqueeze(0).to(self.device)
            output = self.model(tensor)
            return output.cpu().numpy()[0]

    def image_callback(self, msg):
        try:
            frame = self.bridge.imgmsg_to_cv2(msg, 'bgr8')
        except Exception:
            return

        self.frame_count += 1

        # Preprocess
        img_np = self.preprocess(frame)

        # Predict
        if self.backend == 'tensorrt':
            pred = self.predict_trt(img_np)
        else:
            pred = self.predict_pytorch(img_np)

        offset = float(np.clip(pred[0], -1.0, 1.0))
        angle = float(np.clip(pred[1], -1.57, 1.57))
        conf = float(np.clip(pred[2], 0.0, 1.0))

        detection = LineDetection()
        detection.method = "cnn"
        detection.detected = conf > 0.5
        detection.offset = offset
        detection.angle = angle
        detection.confidence = conf
        self.detection_pub.publish(detection)

        # Debug visualization
        if self.frame_count % 2 == 0:
            h, w = frame.shape[:2]
            color = (0, 255, 0) if detection.detected else (0, 0, 255)

            # ── Find white tape using adaptive threshold (better than HSV) ──
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

            # ROI
            roi_top = int(h * 0.40)
            side_crop = int(w * 0.10)

            # Adaptive threshold highlights bright areas relative to local region
            blur = cv2.GaussianBlur(gray, (15, 15), 0)
            # Pixels brighter than local average = candidate white
            tape_mask = cv2.subtract(gray, blur)
            _, tape_mask = cv2.threshold(tape_mask, 25, 255, cv2.THRESH_BINARY)

            # Also require absolute brightness (tape is bright white)
            _, bright_mask = cv2.threshold(gray, 200, 255, cv2.THRESH_BINARY)
            tape_mask = cv2.bitwise_and(tape_mask, bright_mask)

            # Apply ROI
            tape_mask[:roi_top, :] = 0
            tape_mask[:, :side_crop] = 0
            tape_mask[:, w - side_crop:] = 0

            # Morphology: close gaps in tape, remove noise
            k_close = cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7))
            k_open = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
            tape_mask = cv2.morphologyEx(tape_mask, cv2.MORPH_CLOSE, k_close)
            tape_mask = cv2.morphologyEx(tape_mask, cv2.MORPH_OPEN, k_open)

            # Draw green highlight (subtle)
            green_overlay = frame.copy()
            green_overlay[tape_mask > 0] = (0, 255, 0)
            cv2.addWeighted(green_overlay, 0.35, frame, 0.65, 0, frame)

            # Find contours
            result = cv2.findContours(tape_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            contours = result[1] if len(result) == 3 else result[0]
            if contours:
                # Filter: narrow & elongated only (tape, not tile)
                tape_contours = []
                for c in contours:
                    area = cv2.contourArea(c)
                    if area < 500:
                        continue
                    x, y, bw, bh = cv2.boundingRect(c)
                    # Tape is narrow: min dimension should be small
                    narrow = min(bw, bh)
                    aspect = max(bw, bh) / (narrow + 1)
                    # Tape: narrow < 80px AND elongated (aspect > 2)
                    if narrow < 80 and aspect > 2.0:
                        tape_contours.append(c)

                cv2.drawContours(frame, tape_contours, -1, (0, 255, 0), 2)

                if tape_contours:
                    largest = max(tape_contours, key=cv2.contourArea)
                    x, y, bw, bh = cv2.boundingRect(largest)
                    cv2.rectangle(frame, (x, y), (x + bw, y + bh), (0, 255, 255), 2)

                    M = cv2.moments(largest)
                    if M["m00"] > 0:
                        cx_vis = int(M["m10"] / M["m00"])
                        cy_vis = int(M["m01"] / M["m00"])
                        cv2.circle(frame, (cx_vis, cy_vis), 8, (0, 0, 255), -1)

            # ── CNN predicted line (from neural network) ──
            if detection.detected:
                cx = int(w / 2 + offset * w / 2)
                length = h * 0.6
                dx = np.sin(angle) * length
                dy = np.cos(angle) * length
                x_bot = cx
                y_bot = h
                x_top = int(cx - dx)
                y_top = int(h - dy)

                # Predicted line
                cv2.line(frame, (x_bot, y_bot), (x_top, y_top), (255, 0, 255), 3)

                # Direction arrow
                mx = (x_bot + x_top) // 2
                my = (y_bot + y_top) // 2
                arrow_dx = int(np.sin(angle) * 40)
                arrow_dy = int(-np.cos(angle) * 40)
                cv2.arrowedLine(frame, (mx, my), (mx - arrow_dx, my - arrow_dy),
                                (255, 0, 255), 2, tipLength=0.3)

            # ROI line
            cv2.line(frame, (0, roi_top), (w, roi_top), (0, 0, 255), 1)

            # Center reference line
            cv2.line(frame, (w // 2, h), (w // 2, roi_top), (0, 255, 255), 1)

            # Offset bar at bottom
            bar_y = h - 12
            bar_cx = w // 2
            bar_x = int(bar_cx + offset * (w // 2 - 20))
            cv2.rectangle(frame, (20, bar_y - 4), (w - 20, bar_y + 4), (40, 40, 40), -1)
            cv2.circle(frame, (bar_cx, bar_y), 3, (0, 255, 255), -1)
            cv2.circle(frame, (bar_x, bar_y), 6, color, -1)

            # Status text
            status = "LINE" if detection.detected else "NO LINE"
            txt = "%s OFF:%.2f AR:%.1f C:%.0f%%" % (
                status, offset, np.degrees(angle), conf * 100)
            cv2.putText(frame, txt, (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.65, color, 2)

            try:
                self.debug_pub.publish(self.bridge.cv2_to_imgmsg(frame, 'bgr8'))
            except Exception:
                pass

    def run(self):
        rospy.spin()


if __name__ == '__main__':
    try:
        node = LineDetectorCNN()
        if node.backend:
            node.run()
    except rospy.ROSInterruptException:
        pass
