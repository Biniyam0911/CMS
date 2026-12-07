import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SystemPerformanceChart } from '../contracts/resolver';

describe('R1.3 System Performance Radial Gauge & Metrics Suite', () => {
  const defaultMetrics = {
    cacheHitRatio: 98.4,
    waitingQueueCount: 4,
    pendingLabOrdersCount: 7,
    todayAppointmentsCount: 18,
    activeDoctorsCount: 5
  };

  // ==========================================================================
  // Tier 1: Feature Coverage (>=5 test cases)
  // ==========================================================================

  it('T1-01: renders system performance chart container with dual radial gauges', () => {
    render(<SystemPerformanceChart {...defaultMetrics} />);

    expect(screen.getByTestId('system-performance-chart')).toBeInTheDocument();
    expect(screen.getByTestId('cache-gauge-circle')).toBeInTheDocument();
  });

  it('T1-02: displays formatted cache hit ratio percentage accurately', () => {
    render(<SystemPerformanceChart {...defaultMetrics} />);

    expect(screen.getByTestId('cache-hit-text')).toHaveTextContent('98.4%');
  });

  it('T1-03: renders Optimal health status badge when capacity is healthy', () => {
    render(<SystemPerformanceChart {...defaultMetrics} />);

    const badge = screen.getByTestId('system-health-badge');
    expect(badge).toHaveTextContent(/Optimal/i);
  });

  it('T1-04: renders all 4 operational capacity breakdown metrics', () => {
    render(<SystemPerformanceChart {...defaultMetrics} />);

    expect(screen.getByTestId('metric-waiting-queue')).toHaveTextContent('4');
    expect(screen.getByTestId('metric-pending-labs')).toHaveTextContent('7');
    expect(screen.getByTestId('metric-today-appts')).toHaveTextContent('18');
    expect(screen.getByTestId('metric-active-doctors')).toHaveTextContent('5');
  });

  it('T1-05: displays memory subsystem descriptor labels', () => {
    render(<SystemPerformanceChart {...defaultMetrics} />);

    expect(screen.getByText('Memory Subsystem')).toBeInTheDocument();
    expect(screen.getByText('MSSQL Buffer Cache')).toBeInTheDocument();
  });

  // ==========================================================================
  // Tier 2: Boundary & Corner Cases (>=5 test cases)
  // ==========================================================================

  it('T2-01: switches to Warning badge when activeDoctorsCount is 0', () => {
    render(<SystemPerformanceChart {...defaultMetrics} activeDoctorsCount={0} />);

    const badge = screen.getByTestId('system-health-badge');
    expect(badge).toHaveTextContent(/Warning/i);
    expect(screen.getByText('0 Doctors Available')).toBeInTheDocument();
  });

  it('T2-02: switches to Warning badge when waiting queue exceeds 50 patients', () => {
    render(<SystemPerformanceChart {...defaultMetrics} waitingQueueCount={85} />);

    const badge = screen.getByTestId('system-health-badge');
    expect(badge).toHaveTextContent(/Warning/i);
    expect(screen.getByTestId('metric-waiting-queue')).toHaveTextContent('85');
  });

  it('T2-03: clamps cache hit ratio if value exceeds 100%', () => {
    render(<SystemPerformanceChart {...defaultMetrics} cacheHitRatio={105.2} />);

    expect(screen.getByTestId('cache-hit-text')).toHaveTextContent('100.0%');
  });

  it('T2-04: clamps cache hit ratio if value is negative', () => {
    render(<SystemPerformanceChart {...defaultMetrics} cacheHitRatio={-12.0} />);

    expect(screen.getByTestId('cache-hit-text')).toHaveTextContent('0.0%');
  });

  it('T2-05: handles 0 appointments and 0 pending labs without errors', () => {
    render(
      <SystemPerformanceChart
        {...defaultMetrics}
        todayAppointmentsCount={0}
        pendingLabOrdersCount={0}
      />
    );

    expect(screen.getByTestId('metric-today-appts')).toHaveTextContent('0');
    expect(screen.getByTestId('metric-pending-labs')).toHaveTextContent('0');
  });

  // ==========================================================================
  // Tier 3: Pairwise Combinations
  // ==========================================================================

  it('T3-01: warns when cache hit ratio degrades below 90% even if doctors are present', () => {
    render(<SystemPerformanceChart {...defaultMetrics} cacheHitRatio={78.5} />);

    const badge = screen.getByTestId('system-health-badge');
    expect(badge).toHaveTextContent(/Warning/i);
    expect(screen.getByTestId('cache-hit-text')).toHaveTextContent('78.5%');
  });
});
