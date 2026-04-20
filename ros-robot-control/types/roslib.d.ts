declare module 'roslib' {
  class Ros {
    constructor(options: { url: string });
    on(event: string, callback: (...args: any[]) => void): void;
    connect(url: string): void;
    close(): void;
    isConnected: boolean;
    getTopics(callback: (result: { topics: string[]; types: string[] }) => void): void;
    getServices(callback: (result: { services: string[] }) => void): void;
    getNodes(callback: (result: { nodes: string[] }) => void): void;
    getTopicType(topicName: string, callback: (type: string) => void): void;
  }

  class Topic {
    constructor(options: {
      ros: Ros;
      name: string;
      messageType: string;
      throttle_rate?: number;
      queue_length?: number;
      queue_size?: number;
      latch?: boolean;
    });
    subscribe(callback: (message: unknown) => void): void;
    unsubscribe(callback?: (message: unknown) => void): void;
    publish(message: Message): void;
  }

  class Message {
    constructor(values: Record<string, unknown>);
  }

  class Service {
    constructor(options: { ros: Ros; name: string; serviceType: string });
    callService(request: ServiceRequest, callback: (result: unknown) => void): void;
  }

  class ServiceRequest {
    constructor(values: Record<string, unknown>);
  }

  const ROSLIB: {
    Ros: typeof Ros;
    Topic: typeof Topic;
    Message: typeof Message;
    Service: typeof Service;
    ServiceRequest: typeof ServiceRequest;
  };

  export default ROSLIB;
  export { Ros, Topic, Message, Service, ServiceRequest };
}

declare namespace ROSLIB {
  class Ros {
    constructor(options: { url: string });
    on(event: string, callback: (...args: any[]) => void): void;
    connect(url: string): void;
    close(): void;
    isConnected: boolean;
    getTopics(callback: (result: { topics: string[]; types: string[] }) => void): void;
    getServices(callback: (result: { services: string[] }) => void): void;
    getNodes(callback: (result: { nodes: string[] }) => void): void;
    getTopicType(topicName: string, callback: (type: string) => void): void;
  }

  class Topic {
    constructor(options: {
      ros: Ros;
      name: string;
      messageType: string;
      throttle_rate?: number;
      queue_length?: number;
      queue_size?: number;
      latch?: boolean;
    });
    subscribe(callback: (message: unknown) => void): void;
    unsubscribe(callback?: (message: unknown) => void): void;
    publish(message: Message): void;
  }

  class Message {
    constructor(values: Record<string, unknown>);
  }

  class Service {
    constructor(options: { ros: Ros; name: string; serviceType: string });
    callService(request: ServiceRequest, callback: (result: unknown) => void): void;
  }

  class ServiceRequest {
    constructor(values: Record<string, unknown>);
  }
}
