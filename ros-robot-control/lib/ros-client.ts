/**
 * ROS Client Library (Optimized)
 * Wrapper around roslib with throttling and network optimization
 */

import ROSLIB from 'roslib';

export interface RosClientOptions {
  url: string;
  onConnect?: () => void;
  onDisconnect?: () => void;
  onError?: (error: Error) => void;
  onClose?: () => void;
}

export interface RosTopic {
  name: string;
  messageType: string;
}

// Default throttle rates (ms) per topic pattern
const THROTTLE_RATES: Record<string, number> = {
  '/scan': 0,                // LiDAR: no throttle
  '/scan_filtered': 0,       // Filtered scan: no throttle
  '/odom': 100,              // Odometry: 10 Hz
  '/imu': 200,               // IMU: 5 Hz (10x reduction)
  '/PowerVoltage': 2000,     // Battery: every 2s
  '/diagnostics': 3000,      // Diagnostics: every 3s
  '/obstacle_status': 200,   // Obstacle: 5 Hz
  '/cmd_vel': 50,            // Commands: low latency
  '/tf': 500,                // Transforms: 2 Hz
  '/map': 5000,              // Map: every 5s
  '/plan': 1000,             // Nav plan: every 1s
  '/global_costmap': 2000,   // Costmap: every 2s
  '/pointcloud_json': 0,     // 3D cloud: no throttle — fastest possible
  '/move_base/status': 1000, // Nav status: 1 Hz
};

function getThrottleRate(topicName: string): number {
  // Exact match first
  if (THROTTLE_RATES[topicName]) return THROTTLE_RATES[topicName];
  // Partial match
  for (const [pattern, rate] of Object.entries(THROTTLE_RATES)) {
    if (topicName.includes(pattern)) return rate;
  }
  // Default: 200ms (5 Hz)
  return 200;
}

export class RosClient {
  private ros: ROSLIB.Ros;
  private options: RosClientOptions;
  private topics: Map<string, ROSLIB.Topic> = new Map();
  private callbacks: Map<string, Set<(message: unknown) => void>> = new Map();
  private publishers: Map<string, ROSLIB.Topic> = new Map();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 50;

  constructor(options: RosClientOptions) {
    this.options = options;
    this.ros = new ROSLIB.Ros({
      url: options.url,
    });

    this.ros.on('connection', () => {
      console.log('Connected to ROS');
      this.reconnectAttempts = 0;
      options.onConnect?.();
    });

    this.ros.on('error', (error) => {
      console.error('ROS connection error:', error);
      options.onError?.(error);
    });

    this.ros.on('close', () => {
      console.log('ROS connection closed');
      options.onClose?.();
      options.onDisconnect?.();
      // Auto-reconnect
      this.scheduleReconnect();
    });
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    if (this.reconnectAttempts >= this.maxReconnectAttempts) return;

    const delay = Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), 10000);
    this.reconnectAttempts++;

    console.log(`Reconnecting in ${Math.round(delay)}ms (attempt ${this.reconnectAttempts})...`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      try {
        this.ros.connect(this.options.url);
      } catch (e) {
        this.scheduleReconnect();
      }
    }, delay);
  }

  connect(): void {
    if (!this.ros.isConnected) {
      console.log('Attempting to connect to ROS at:', this.options.url);
    }
  }

  disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.topics.forEach((topic) => {
      topic.unsubscribe();
    });
    this.topics.clear();
    this.callbacks.clear();
    this.ros.close();
  }

  isConnected(): boolean {
    return this.ros.isConnected;
  }

  subscribe(
    topicName: string,
    messageType: string,
    callback: (message: unknown) => void
  ): ROSLIB.Topic {
    // Add callback to set
    if (!this.callbacks.has(topicName)) {
      this.callbacks.set(topicName, new Set());
    }
    this.callbacks.get(topicName)!.add(callback);

    // Create topic if first subscriber
    if (!this.topics.has(topicName)) {
      const throttleRate = getThrottleRate(topicName);

      const topic = new ROSLIB.Topic({
        ros: this.ros,
        name: topicName,
        messageType: messageType,
        throttle_rate: throttleRate,  // Limit message rate from server
        queue_length: 1,             // Only keep latest message
        queue_size: 1,               // Server-side queue
      });

      topic.subscribe((msg: unknown) => {
        const cbs = this.callbacks.get(topicName);
        if (cbs) {
          cbs.forEach((cb) => cb(msg));
        }
      });

      this.topics.set(topicName, topic);
    }

    return this.topics.get(topicName)!;
  }

  unsubscribe(topicName: string, callback?: (message: unknown) => void): void {
    if (callback) {
      const cbs = this.callbacks.get(topicName);
      if (cbs) {
        cbs.delete(callback);
        if (cbs.size === 0) {
          const topic = this.topics.get(topicName);
          if (topic) {
            topic.unsubscribe();
            this.topics.delete(topicName);
          }
          this.callbacks.delete(topicName);
        }
      }
    } else {
      const topic = this.topics.get(topicName);
      if (topic) {
        topic.unsubscribe();
        this.topics.delete(topicName);
      }
      this.callbacks.delete(topicName);
    }
  }

  publish(topicName: string, messageType: string, message: unknown): void {
    let topic = this.publishers.get(topicName);

    if (!topic) {
      topic = new ROSLIB.Topic({
        ros: this.ros,
        name: topicName,
        messageType: messageType,
        latch: false,
        queue_size: 1,
      });
      this.publishers.set(topicName, topic);
    }

    topic.publish(new ROSLIB.Message(message as Record<string, unknown>));
  }

  callService(
    serviceName: string,
    serviceType: string,
    request: unknown,
    callback: (result: unknown) => void
  ): void {
    const service = new ROSLIB.Service({
      ros: this.ros,
      name: serviceName,
      serviceType: serviceType,
    });

    service.callService(new ROSLIB.ServiceRequest(request as Record<string, unknown>), callback);
  }

  getTopics(callback: (topics: RosTopic[]) => void): void {
    this.ros.getTopics((result) => {
      const topics: RosTopic[] = result.topics.map((name: string, index: number) => ({
        name,
        messageType: result.types[index],
      }));
      callback(topics);
    });
  }

  getServices(callback: (services: string[]) => void): void {
    this.ros.getServices((result) => {
      callback(result.services);
    });
  }

  getNodes(callback: (nodes: string[]) => void): void {
    this.ros.getNodes((result) => {
      callback(result.nodes);
    });
  }

  getTopicType(topicName: string, callback: (type: string) => void): void {
    this.ros.getTopicType(topicName, callback);
  }
}
