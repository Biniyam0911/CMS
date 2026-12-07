import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConsultationGrowthLineChart } from '@/pages/Dashboard/components/ConsultationGrowthLineChart';

describe('R1.5 Patient Consultation Growth Shaded Spline Line Chart Suite', () => {
  const sampleGrowth = [
    { date: '2026-11-15', visitCount: 6 },
    { date: '2026-11-16', visitCount: 9 },
    { date: '2026-11-17', visitCount: 12 },
    { date: '2026-11-18', visitCount: 10 },
    { date: '2026-11-19', visitCount: 15 },
    { date: '2026-11-20', visitCount: 18 },
    { date: '2026-11-21', visitCount: 20 }
  ];

  it('T1-01: renders SVG chart with smooth cubic Bezier spline path', () => {
    render(<ConsultationGrowthLineChart growth={sampleGrowth} />);

    expect(screen.getByTestId('consultation-growth-line')).toBeInTheDocument();
    const spline = screen.getByTestId('consultation-spline-path');
    expect(spline).toBeInTheDocument();
    // Path contains cubic Bezier 'C' commands
    expect(spline.getAttribute('d')).toMatch(/C\s*[\d\.\-]+/);
  });

  it('T1-02: defines vertical fading linear gradient with opacity drop to baseline', () => {
    const { container } = render(<ConsultationGrowthLineChart growth={sampleGrowth} />);

    const gradient = container.querySelector('#consultationGrowthGradient');
    expect(gradient).toBeInTheDocument();
    const stops = gradient?.querySelectorAll('stop');
    expect(stops).toHaveLength(3);
    expect(stops?.[0].getAttribute('stop-opacity')).toBe('0.45');
    expect(stops?.[2].getAttribute('stop-opacity')).toBe('0.01');
  });

  it('T1-03: renders shaded fading area fill referencing the linear gradient', () => {
    render(<ConsultationGrowthLineChart growth={sampleGrowth} />);

    const areaFill = screen.getByTestId('consultation-area-fill');
    expect(areaFill).toBeInTheDocument();
    expect(areaFill.getAttribute('fill')).toBe('url(#consultationGrowthGradient)');
  });

  it('T1-04: renders summary metrics including total volume and daily average', () => {
    render(<ConsultationGrowthLineChart growth={sampleGrowth} />);

    // Total visits = 6+9+12+10+15+18+20 = 90
    expect(screen.getByText(/90 visits/i)).toBeInTheDocument();
    // Average = 90 / 7 = 12.9
    expect(screen.getByText(/12\.9 \/ day/i)).toBeInTheDocument();
  });

  it('T1-05: handles empty dataset gracefully with informational placeholder', () => {
    render(<ConsultationGrowthLineChart growth={[]} />);

    expect(screen.getByText(/No consultation visits logged in the past 30 days/i)).toBeInTheDocument();
  });

  it('T1-06: shows peak volume metric when visits are recorded', () => {
    render(<ConsultationGrowthLineChart growth={sampleGrowth} />);

    expect(screen.getByText(/Peak Volume/i)).toBeInTheDocument();
    expect(screen.getByText(/20 visits/i)).toBeInTheDocument();
  });
});
