cmake_minimum_required(VERSION 3.0.2)
project(line_follower)

find_package(catkin REQUIRED COMPONENTS
  rospy
  std_msgs
  geometry_msgs
  sensor_msgs
  cv_bridge
  message_generation
)

add_message_files(FILES
  LineDetection.msg
)

generate_messages(DEPENDENCIES
  std_msgs
)

catkin_package(
  CATKIN_DEPENDS rospy std_msgs geometry_msgs sensor_msgs cv_bridge message_runtime
)

catkin_install_python(PROGRAMS
  scripts/line_detector_cv.py
  scripts/pid_controller.py
  scripts/fpv_stream.py
  DESTINATION ${CATKIN_PACKAGE_BIN_DESTINATION}
)
