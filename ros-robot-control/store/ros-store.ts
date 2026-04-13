import { create } from 'zustand';
import { RosClient } from '@/lib/ros-client';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

/**
 * Active controller type — only ONE controller can send commands at a time.
 * This prevents conflicts between keyboard, gamepad, and joystick.
 */
export type ActiveController = 'none' | 'keyboard' | 'gamepad' | 'joystick' | 'navigation';

export interface RosTopic {
  name: string;
  messageType: string;
}

export interface RosState {
  // Connection
  status: ConnectionStatus;
  error: string | null;
  url: string;
  
  // ROS Info
  topics: RosTopic[];
  services: string[];
  nodes: string[];
  
  // Data
  lastMessage: Record<string, unknown>;
  messageCount: Record<string, number>;
  
  // Client
  client: RosClient | null;

  // --- SAFETY: E-Stop ---
  eStopActive: boolean;
  eStopConfirmed: boolean;       // Confirmed by watchdog on the robot side
  watchdogConnected: boolean;    // Whether watchdog node is running

  // --- CONTROLLER MULTIPLEXER ---
  activeController: ActiveController;
  
  // --- HEARTBEAT ---
  heartbeatInterval: ReturnType<typeof setInterval> | null;
  
  // Actions
  connect: (url: string) => void;
  disconnect: () => void;
  setStatus: (status: ConnectionStatus) => void;
  setError: (error: string | null) => void;
  setTopics: (topics: RosTopic[]) => void;
  setServices: (services: string[]) => void;
  setNodes: (nodes: string[]) => void;
  updateMessage: (topic: string, message: unknown) => void;
  clearError: () => void;

  // Safety actions
  activateEStop: () => void;
  releaseEStop: () => void;
  setEStopConfirmed: (confirmed: boolean) => void;
  setWatchdogConnected: (connected: boolean) => void;

  // Controller multiplexer actions
  requestControl: (controller: ActiveController) => boolean;
  releaseControl: (controller: ActiveController) => void;
  
  /**
   * Publish cmd_vel ONLY if the caller is the active controller
   * and E-Stop is NOT active. Returns true if published.
   */
  publishVelocity: (controller: ActiveController, linear: number, angular: number) => boolean;
}

export const useRosStore = create<RosState>((set, get) => ({
  // Initial state
  status: 'disconnected',
  error: null,
  url: typeof window !== 'undefined' 
    ? `ws://${window.location.hostname}:9090`
    : 'ws://localhost:9090',
  topics: [],
  services: [],
  nodes: [],
  lastMessage: {},
  messageCount: {},
  client: null,

  // Safety
  eStopActive: false,
  eStopConfirmed: false,
  watchdogConnected: false,

  // Controller multiplexer
  activeController: 'none',

  // Heartbeat
  heartbeatInterval: null,

  // ======== CONNECTION ========
  // Reconnect logic is ONLY in RosClient — no duplicate here.

  connect: (url: string) => {
    const { client, heartbeatInterval } = get();
    
    // Disconnect existing
    if (client) {
      client.disconnect();
    }
    // Clear old heartbeat
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
    }

    set({ status: 'connecting', url, error: null });

    const newClient = new RosClient({
      url,
      onConnect: () => {
        set({ 
          status: 'connected', 
          error: null,
        });

        // Fetch ROS info
        newClient.getTopics((topics) => set({ topics }));
        newClient.getServices((services) => set({ services }));
        newClient.getNodes((nodes) => set({ nodes }));

        // Start heartbeat: sends /web_heartbeat every 500ms
        const hbInterval = setInterval(() => {
          const { client: c, status: s } = get();
          if (c && s === 'connected') {
            try {
              c.publish('/web_heartbeat', 'std_msgs/String', {
                data: JSON.stringify({ 
                  timestamp: Date.now(),
                  estop: get().eStopActive,
                }),
              });
            } catch {
              // Ignore publish errors during reconnect
            }
          }
        }, 500);
        set({ heartbeatInterval: hbInterval });

        // Subscribe to watchdog status
        newClient.subscribe('/watchdog_status', 'std_msgs/String', (msg: unknown) => {
          try {
            const data = JSON.parse((msg as { data: string }).data);
            set({ 
              watchdogConnected: data.watchdog_active === true,
              eStopConfirmed: data.estop_confirmed === true,
            });
          } catch {}
        });

        // Subscribe to E-Stop confirmation from watchdog
        newClient.subscribe('/estop_confirmed', 'std_msgs/Bool', (msg: unknown) => {
          const confirmed = (msg as { data: boolean }).data;
          set({ eStopConfirmed: confirmed });
        });
      },
      onDisconnect: () => {
        set({ 
          status: 'disconnected',
          watchdogConnected: false,
          error: 'Соединение потеряно. Переподключение...',
        });
        // RosClient handles reconnect internally — no duplicate here
      },
      onError: (error) => {
        set({ 
          status: 'error', 
          error: `Ошибка: ${error.message}`,
        });
        // RosClient handles reconnect internally
      },
    });

    set({ client: newClient });
    newClient.connect();
  },

  disconnect: () => {
    const { client, heartbeatInterval } = get();
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
    }
    if (client) {
      client.disconnect();
    }
    set({ 
      status: 'disconnected', 
      client: null,
      topics: [],
      services: [],
      nodes: [],
      heartbeatInterval: null,
      watchdogConnected: false,
      eStopConfirmed: false,
      activeController: 'none',
    });
  },

  setStatus: (status) => set({ status }),
  setError: (error) => set({ error }),
  setTopics: (topics) => set({ topics }),
  setServices: (services) => set({ services }),
  setNodes: (nodes) => set({ nodes }),
  
  updateMessage: (topic, message) => {
    // Direct mutation + shallow notify — avoids O(N) spread on every message
    const state = get();
    state.lastMessage[topic] = message;
    state.messageCount[topic] = (state.messageCount[topic] || 0) + 1;
    // Only trigger re-render every 10th message to reduce overhead
    if (state.messageCount[topic] % 10 === 0) {
      set({ lastMessage: { ...state.lastMessage }, messageCount: { ...state.messageCount } });
    }
  },
  
  clearError: () => set({ error: null }),

  // ======== E-STOP ========

  activateEStop: () => {
    const { client, status } = get();
    set({ eStopActive: true, activeController: 'none' });

    if (client && status === 'connected') {
      // Send E-Stop to watchdog node
      client.publish('/emergency_stop', 'std_msgs/Bool', { data: true });
      // Also send zero velocity directly as immediate backup
      client.publish('/cmd_vel', 'geometry_msgs/Twist', {
        linear: { x: 0, y: 0, z: 0 },
        angular: { x: 0, y: 0, z: 0 },
      });
      client.publish('/cmd_vel_raw', 'geometry_msgs/Twist', {
        linear: { x: 0, y: 0, z: 0 },
        angular: { x: 0, y: 0, z: 0 },
      });
    }
  },

  releaseEStop: () => {
    const { client, status } = get();
    set({ eStopActive: false, eStopConfirmed: false });

    if (client && status === 'connected') {
      client.publish('/emergency_stop', 'std_msgs/Bool', { data: false });
    }
  },

  setEStopConfirmed: (confirmed) => set({ eStopConfirmed: confirmed }),
  setWatchdogConnected: (connected) => set({ watchdogConnected: connected }),

  // ======== CONTROLLER MULTIPLEXER ========

  requestControl: (controller: ActiveController) => {
    const { eStopActive, activeController } = get();
    
    // Cannot take control while E-Stop is active
    if (eStopActive) return false;
    
    // Already owned by this controller
    if (activeController === controller) return true;
    
    // Take control (steal from previous)
    set({ activeController: controller });
    return true;
  },

  releaseControl: (controller: ActiveController) => {
    const { activeController } = get();
    if (activeController === controller) {
      set({ activeController: 'none' });

      // Send stop when releasing control
      const { client, status } = get();
      if (client && status === 'connected') {
        client.publish('/cmd_vel_raw', 'geometry_msgs/Twist', {
          linear: { x: 0, y: 0, z: 0 },
          angular: { x: 0, y: 0, z: 0 },
        });
      }
    }
  },

  publishVelocity: (controller: ActiveController, linear: number, angular: number) => {
    const { client, status, eStopActive, activeController } = get();

    // Block if E-Stop active
    if (eStopActive) return false;

    // Block if not the active controller
    if (activeController !== controller) return false;

    // Block if not connected
    if (!client || status !== 'connected') return false;

    client.publish('/cmd_vel_raw', 'geometry_msgs/Twist', {
      linear: { x: linear, y: 0, z: 0 },
      angular: { x: 0, y: 0, z: angular },
    });
    return true;
  },
}));
