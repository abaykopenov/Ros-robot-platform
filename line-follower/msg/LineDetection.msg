# LineDetection.msg
# White line detection result

float32 offset       # Deviation from center: -1.0 (left) to 1.0 (right)
float32 angle        # Line angle in radians
float32 confidence   # Detection confidence 0.0 to 1.0
bool detected        # True if line is detected
string method        # "cv" or "cnn"
