import { NextResponse } from 'next/server';

/**
 * ROS Connection Info API
 * Returns configuration for ROS bridge connection
 * 
 * GET /api/ros - Returns ROS bridge configuration
 */

export async function GET() {
  // In development, connect directly to rosbridge
  // In production, this could return different config based on environment
  const rosBridgeUrl = process.env.NEXT_PUBLIC_ROS_BRIDGE_URL || 'ws://localhost:9090';
  
  return NextResponse.json({
    url: rosBridgeUrl,
    status: 'available',
    protocol: 'rosbridge_v2',
    features: [
      'topics',
      'services',
      'actions',
      'parameters'
    ]
  });
}

/**
 * Health check endpoint
 * Check if ROS bridge is reachable
 */
export async function HEAD(): Promise<Response> {
  try {
    const rosBridgeUrl = process.env.NEXT_PUBLIC_ROS_BRIDGE_URL || 'ws://localhost:9090';
    
    // Try to connect briefly
    const ws = new WebSocket(rosBridgeUrl);
    
    return new Promise<Response>((resolve) => {
      ws.onopen = () => {
        ws.close();
        resolve(new NextResponse(null, { status: 200 }));
      };
      
      ws.onerror = () => {
        resolve(new NextResponse(null, { status: 503 }));
      };
      
      // Timeout
      setTimeout(() => {
        ws.close();
        resolve(new NextResponse(null, { status: 503 }));
      }, 3000);
    });
    
  } catch {
    return new NextResponse(null, { status: 503 });
  }
}

/**
 * POST handler for proxying commands to ROS
 * This is used when we need to proxy specific requests
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, topic, messageType, message } = body;
    
    // Log the action
    console.log('ROS API Action:', action, 'Topic:', topic);
    
    // Return success - actual ROS communication happens via WebSocket from browser
    return NextResponse.json({ 
      success: true, 
      action,
      topic,
      message: 'Use direct WebSocket connection for real-time communication'
    });
    
  } catch (error) {
    return NextResponse.json(
      { error: 'Invalid request', details: (error as Error).message },
      { status: 400 }
    );
  }
}
