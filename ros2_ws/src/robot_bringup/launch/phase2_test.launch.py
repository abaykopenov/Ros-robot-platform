from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument
from launch.substitutions import LaunchConfiguration
from launch_ros.actions import Node

def generate_launch_description():
    """Launch file for Phase 2 testing with simulated sensors."""
    
    # Arguments
    rosbridge_port = LaunchConfiguration('rosbridge_port', default='9090')
    
    return LaunchDescription([
        # Declare arguments
        DeclareLaunchArgument(
            'rosbridge_port',
            default_value='9090',
            description='Port for rosbridge WebSocket server'
        ),
        
        # Start rosbridge server
        Node(
            package='rosbridge_server',
            executable='rosbridge_websocket',
            name='rosbridge_websocket',
            parameters=[{
                'port': rosbridge_port,
                'address': '0.0.0.0',
                'ssl': False,
                'authenticate': False,
            }],
            output='screen'
        ),
        
        # Start rosapi node
        Node(
            package='rosapi',
            executable='rosapi_node',
            name='rosapi',
            output='screen'
        ),
        
        # Publish fake battery data for testing
        Node(
            package='robot_bringup',
            executable='fake_sensors.py',
            name='fake_sensors',
            output='screen'
        ),
    ])
