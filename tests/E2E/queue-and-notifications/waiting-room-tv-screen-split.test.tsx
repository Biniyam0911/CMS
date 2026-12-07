import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import WaitingRoomTvScreen from '../../../frontend/cms-web/src/pages/Queue/WaitingRoomTvScreen';

// Mock api client to prevent network calls during testing
vi.mock('../../../frontend/cms-web/src/api/apiClient', () => ({
  api: {
    get: vi.fn().mockImplementation(() => Promise.resolve([])),
    post: vi.fn().mockImplementation(() => Promise.resolve({ success: true })),
  }
}));

// Mock audio announcer
vi.mock('../../../frontend/cms-web/src/utils/audioAnnouncer', () => ({
  playTicketChimeAndSpeech: vi.fn(),
  extractMrnNumber: vi.fn((raw) => String(raw || '101'))
}));

describe('WaitingRoomTvScreen 60/40 Resizable & Maximizable Split Layout Suite', () => {
  const mockOnExit = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('applies broken white background theme across TV display root and header panels', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const tvScreenPath = path.resolve(__dirname, '../../../frontend/cms-web/src/pages/Queue/WaitingRoomTvScreen.tsx');
    const code = fs.readFileSync(tvScreenPath, 'utf-8');

    // Verify Broken White / Off-White palette in TV display background
    expect(code).toContain('#fafaf8'); // Broken white top shade
    expect(code).toContain('#f4f4f0'); // Broken white mid base
    expect(code).toContain('#ecece6'); // Broken white warm contour
  });

  it('renders default 60:40 layout with both Media and Queue panels and divider bar', async () => {
    render(<WaitingRoomTvScreen onExit={mockOnExit} />);

    // Check main container
    const container = screen.getByTestId('tv-main-split-container');
    expect(container).toBeInTheDocument();
    expect(container.style.flexDirection).toBe('row'); // Default horizontal side-by-side

    // Check toolbar presets
    expect(screen.getByTestId('tv-split-controls-toolbar')).toBeInTheDocument();
    expect(screen.getByTestId('tv-layout-max-media')).toBeInTheDocument();
    expect(screen.getByTestId('tv-layout-default-split')).toBeInTheDocument();
    expect(screen.getByTestId('tv-layout-max-queue')).toBeInTheDocument();
    expect(screen.getByTestId('tv-layout-orientation-toggle')).toBeInTheDocument();

    // Check both panels are rendered with default 60/40 ratio
    const mediaPanel = screen.getByTestId('tv-media-panel');
    const queuePanel = screen.getByTestId('tv-queue-panel');
    expect(mediaPanel).toBeInTheDocument();
    expect(queuePanel).toBeInTheDocument();

    // Check divider bar is rendered between panels
    const divider = screen.getByTestId('tv-split-divider');
    expect(divider).toBeInTheDocument();
  });

  it('maximizes Media panel to 100% when "Media (100%)" or "Maximize Media" is clicked', async () => {
    render(<WaitingRoomTvScreen onExit={mockOnExit} />);

    const maxMediaBtn = screen.getByTestId('tv-layout-max-media');
    fireEvent.click(maxMediaBtn);

    // Media panel is 100%
    const mediaPanel = screen.getByTestId('tv-media-panel');
    expect(mediaPanel.style.width).toBe('100%');

    // Queue panel is minimized, collapsed strip is displayed
    expect(screen.queryByTestId('tv-queue-panel')).not.toBeInTheDocument();
    const queueCollapsed = screen.getByTestId('queue-collapsed-strip');
    expect(queueCollapsed).toBeInTheDocument();

    // LocalStorage persisted
    expect(localStorage.getItem('cms_tv_split_ratio')).toBe('100');
  });

  it('maximizes Queue panel to 100% when "Queue (100%)" or "Maximize Queue" is clicked', async () => {
    render(<WaitingRoomTvScreen onExit={mockOnExit} />);

    const maxQueueBtn = screen.getByTestId('tv-layout-max-queue');
    fireEvent.click(maxQueueBtn);

    // Queue panel is 100%
    const queuePanel = screen.getByTestId('tv-queue-panel');
    expect(queuePanel.style.width).toBe('100%');

    // Media panel is minimized, collapsed strip is displayed
    expect(screen.queryByTestId('tv-media-panel')).not.toBeInTheDocument();
    const mediaCollapsed = screen.getByTestId('media-collapsed-strip');
    expect(mediaCollapsed).toBeInTheDocument();

    // LocalStorage persisted
    expect(localStorage.getItem('cms_tv_split_ratio')).toBe('0');
  });

  it('restores default 60:40 arrangement when clicking "60:40 Default" or collapsed strip', async () => {
    render(<WaitingRoomTvScreen onExit={mockOnExit} />);

    // First maximize Media
    fireEvent.click(screen.getByTestId('tv-layout-max-media'));
    expect(screen.getByTestId('queue-collapsed-strip')).toBeInTheDocument();

    // Click collapsed strip to restore
    fireEvent.click(screen.getByTestId('queue-collapsed-strip'));

    // Both panels are back
    expect(screen.getByTestId('tv-media-panel')).toBeInTheDocument();
    expect(screen.getByTestId('tv-queue-panel')).toBeInTheDocument();
    expect(screen.getByTestId('tv-split-divider')).toBeInTheDocument();
    expect(localStorage.getItem('cms_tv_split_ratio')).toBe('60');
  });

  it('toggles orientation between Horizontal Split and Vertical Stack', async () => {
    render(<WaitingRoomTvScreen onExit={mockOnExit} />);

    const orientationBtn = screen.getByTestId('tv-layout-orientation-toggle');
    expect(orientationBtn).toHaveTextContent('Horizontal Split');

    // Toggle to Vertical Stack
    fireEvent.click(orientationBtn);

    const container = screen.getByTestId('tv-main-split-container');
    expect(container.style.flexDirection).toBe('column');
    expect(orientationBtn).toHaveTextContent('Vertical Stack');
    expect(localStorage.getItem('cms_tv_orientation_vertical')).toBe('true');

    // Toggle back to Horizontal Side-by-Side
    fireEvent.click(orientationBtn);
    expect(container.style.flexDirection).toBe('row');
    expect(orientationBtn).toHaveTextContent('Horizontal Split');
    expect(localStorage.getItem('cms_tv_orientation_vertical')).toBe('false');
  });

  it('supports divider action buttons for quick minimize and reset', async () => {
    render(<WaitingRoomTvScreen onExit={mockOnExit} />);

    // Collapse first (Media) via divider button
    const collapseFirst = screen.getByTestId('tv-divider-collapse-first');
    fireEvent.click(collapseFirst);
    expect(screen.getByTestId('media-collapsed-strip')).toBeInTheDocument();

    // Restore via media collapsed strip
    fireEvent.click(screen.getByTestId('media-collapsed-strip'));
    expect(screen.getByTestId('tv-split-divider')).toBeInTheDocument();

    // Collapse second (Queue) via divider button
    const collapseSecond = screen.getByTestId('tv-divider-collapse-second');
    fireEvent.click(collapseSecond);
    expect(screen.getByTestId('queue-collapsed-strip')).toBeInTheDocument();
  });
});
