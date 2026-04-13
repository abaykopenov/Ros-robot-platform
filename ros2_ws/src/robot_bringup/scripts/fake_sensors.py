#!/usr/bin/env python3
"""Publish fake sensor data for testing Phase 2 components."""

import rclpy
from rclpy.node import Node
from sensor_msgs.msg import BatteryState
from geometry_msgs.msg import Twist, Pose, PoseStamped
from nav_msgs.msg import Odometry
import math
import random

class FakeSensors(Node):
    def __init__(self):
        super().__init__('fake_sensors')
        
        # Publishers
        self.battery_pub = self.create_publisher(BatteryState, '/battery_state', 10)
        self.odom_pub = self.create_publisher(Odometry, '/odom', 10)
        
        # Create timer
        self.timer = self.create_timer(1.0, self.publish_data)  # 1 Hz
        
        # Initialize fake data
        self.battery_percentage = 85.0
        self.position_x = 0.0
        self.position_y = 0.0
        self.yaw = 0.0
        
        self.get_logger().info('Fake sensors node started')
        self.get_logger().info('Publishing to: /battery_state, /odom')
    
    def publish_data(self):
        # Simulate battery drain
        self.battery_percentage -= 0.1
        if self.battery_percentage < 10:
            self.battery_percentage = 100.0  # Reset
        
        # Create battery message
        battery_msg = BatteryState()
        battery_msg.header.stamp = self.get_clock().now().to_msg()
        battery_msg.header.frame_id = 'base_link'
        battery_msg.voltage = 12.0 + random.uniform(-0.5, 0.5)
        battery_msg.current = -2.0 + random.uniform(-0.5, 0.5)  # Negative = discharging
        battery_msg.charge = self.battery_percentage / 100.0 * 2.0  # 2Ah battery
        battery_msg.capacity = 2.0
        battery_msg.design_capacity = 2.2
        battery_msg.percentage = self.battery_percentage
        battery_msg.power_supply_status = BatteryState.POWER_SUPPLY_STATUS_DISCHARGING
        battery_msg.power_supply_health = BatteryState.POWER_SUPPLY_HEALTH_GOOD
        battery_msg.power_supply_technology = BatteryState.POWER_SUPPLY_TECHNOLOGY_LION
        battery_msg.present = True
        battery_msg.cell_voltage = [4.0 + random.uniform(-0.1, 0.1) for _ in range(3)]
        battery_msg.cell_temperature = [25.0 + random.uniform(-2, 2) for _ in range(3)]
        battery_msg.location = "robot_battery"
        battery_msg.serial_number = "TB3_001"
        
        # Simulate movement
        self.position_x += random.uniform(-0.1, 0.1)
        self.position_y += random.uniform(-0.1, 0.1)
        self.yaw += random.uniform(-0.1, 0.1)
        
        # Create odometry message
        odom_msg = Odometry()
        odom_msg.header.stamp = self.get_clock().now().to_msg()
        odom_msg.header.frame_id = 'odom'
        odom_msg.child_frame_id = 'base_link'
        
        # Position
        odom_msg.pose.pose.position.x = self.position_x
        odom_msg.pose.pose.position.y = self.position_y
        odom_msg.pose.pose.position.z = 0.0
        
        # Orientation (quaternion from yaw)
        odom_msg.pose.pose.orientation.x = 0.0
        odom_msg.pose.pose.orientation.y = 0.0
        odom_msg.pose.pose.orientation.z = math.sin(self.yaw / 2)
        odom_msg.pose.pose.orientation.w = math.cos(self.yaw / 2)
        
        # Velocity
        odom_msg.twist.twist.linear.x = random.uniform(-0.5, 0.5)
        odom_msg.twist.twist.linear.y = 0.0
        odom_msg.twist.twist.linear.z = 0.0
        odom_msg.twist.twist.angular.x = 0.0
        odom_msg.twist.twist.angular.y = 0.0
        odom_msg.twist.twist.angular.z = random.uniform(-0.5, 0.5)
        
        # Publish messages
        self.battery_pub.publish(battery_msg)
        self.odom_pub.publish(odom_msg)
        
        # Log occasionally
        if random.random() < 0.1:  # 10% chance
            self.get_logger().info(
                f'Battery: {self.battery_percentage:.1f}%, '
                f'Position: ({self.position_x:.2f}, {self.position_y:.2f})'
            )

def main(args=None):
    rclpy.init(args=args)
    node = FakeSensors()
    try:
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    finally:
        node.destroy_node()
        rclpy.shutdown()

if __name__ == '__main__':
    main()
