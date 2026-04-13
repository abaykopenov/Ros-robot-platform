import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { KeyboardTeleop } from '../components/KeyboardTeleop';
import { useRosStore } from '../store/ros-store';

// Mock Zustand store
vi.mock('../store/ros-store', () => ({
  useRosStore: vi.fn(),
}));

describe('KeyboardTeleop', () => {
  const mockPublish = vi.fn();
  const mockClient = {
    publish: mockPublish,
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    (useRosStore as any).mockReturnValue({
      status: 'connected',
      client: mockClient,
    });
  });

  it('renders correctly when connected', () => {
    render(<KeyboardTeleop />);
    
    expect(screen.getByText('Keyboard Control')).toBeInTheDocument();
    expect(screen.getByText('Activate')).toBeInTheDocument();
    expect(screen.getByText('W/S - Forward/Backward')).toBeInTheDocument();
  });

  it('shows connect message when disconnected', () => {
    (useRosStore as any).mockReturnValue({
      status: 'disconnected',
      client: null,
    });

    render(<KeyboardTeleop />);
    
    expect(screen.getByText('Connect to ROS to use keyboard control')).toBeInTheDocument();
  });

  it('activates on button click', () => {
    render(<KeyboardTeleop />);
    
    const activateButton = screen.getByText('Activate');
    fireEvent.click(activateButton);
    
    expect(screen.getByText('Deactivate')).toBeInTheDocument();
    expect(screen.getByText('✓ Keyboard control active')).toBeInTheDocument();
  });

  it('publishes velocity on W key press when active', async () => {
    render(<KeyboardTeleop />);
    
    // Activate
    fireEvent.click(screen.getByText('Activate'));
    
    // Press W
    fireEvent.keyDown(window, { key: 'w' });
    
    await waitFor(() => {
      expect(mockPublish).toHaveBeenCalledWith(
        '/cmd_vel',
        'geometry_msgs/Twist',
        expect.objectContaining({
          linear: expect.objectContaining({ x: expect.any(Number) }),
        })
      );
    });
  });

  it('stops robot on space key', async () => {
    render(<KeyboardTeleop />);
    
    fireEvent.click(screen.getByText('Activate'));
    fireEvent.keyDown(window, { key: ' ' });
    
    await waitFor(() => {
      expect(mockPublish).toHaveBeenCalledWith(
        '/cmd_vel',
        'geometry_msgs/Twist',
        expect.objectContaining({
          linear: { x: 0, y: 0, z: 0 },
          angular: { x: 0, y: 0, z: 0 },
        })
      );
    });
  });
});
