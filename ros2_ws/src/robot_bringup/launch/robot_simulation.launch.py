from launch import LaunchDescription
from launch.actions import ExecuteProcess
from launch_ros.actions import Node

def generate_launch_description():
    return LaunchDescription([
        # Start rosbridge server
        Node(
            package='rosbridge_server',
            executable='rosbridge_websocket',
            name='rosbridge_websocket',
            parameters=[{
                'port': 9090,
                'address': '0.0.0.0',
                'ssl': False,
                'authenticate': False,
                'bson_only_mode': False,
                'topics_glob': '',
                'services_glob': '',
                'params_glob': '',
                'bailout_publisher': 0,
                'default_call_timeout': 0,
                'max_call_timeouts': 1000000,
            }],
            output='screen'
        ),
        # Start rosapi node
        Node(
            package='rosapi',
            executable='rosapi_node',
            name='rosapi',
            parameters=[{
                'topics_glob': '',
                'services_glob': '',
                'params_glob': '',
            }],
            output='screen'
        ),
        # Start Gazebo with TurtleBot3
        ExecuteProcess(
            cmd=['ros2', 'launch', 'turtlebot3_gazebo', 'turtlebot3_world.launch.py'],
            output='screen'
        ),
    ])
