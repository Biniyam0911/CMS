import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { IncomeGrowthLineChart } from '../contracts/resolver';

describe('R1.4 Income Growth Fading Spline Line Chart Suite', () => {
  const sampleTrend = [
    { date: '2026-11-15', revenue: 16200, invoicesCount: 19 },
    { date: '2026-11-16', revenue: 22100, invoicesCount: 26 },
    { date: '2026-11-17', revenue: 25800, invoicesCount: 30 },
    { date: '2026-11-18', revenue: 23400, invoicesCount: 27 },
    { date: '2026-11-19', revenue: 27600, invoicesCount: 32 },
    { date: '2026-11-20', revenue: 29100, invoicesCount: 34 },
    { date: '2026-11-21', revenue: 31500, invoicesCount: 37 }
  ];

  // ==========================================================================
  // Tier 1: Feature Coverage (>=5 test cases)
  // ==========================================================================

  it('T1-01: renders SVG chart with smooth cubic Bezier spline path', () => {
    render(<IncomeGrowthLineChart trend={sampleTrend} />);

    expect(screen.getByTestId('income-growth-line')).toBeInTheDocument();
    const spline = screen.getByTestId('income-spline-path');
    expect(spline).toBeInTheDocument();
    // Path contains cubic Bezier 'C' commands
    expect(spline.getAttribute('d')).toMatch(/C\s*[\d\.\-]+/);
  });

  it('T1-02: defines vertical fading linear gradient with opacity drop to baseline', () => {
    const { container } = render(<IncomeGrowthLineChart trend={sampleTrend} />);

    const gradient = container.querySelector('#revenue-fading-gradient');
    expect(gradient).toBeInTheDocument();
    const stops = gradient?.querySelectorAll('stop');
    expect(stops).toHaveLength(2);
    expect(stops?.[0].getAttribute('stop-opacity')).toBe('0.4');
    expect(stops?.[1].getAttribute('stop-opacity')).toBe('0.0');
  });

  it('T1-03: renders shaded fading area fill referencing the linear gradient', () => {
    render(<IncomeGrowthLineChart trend={sampleTrend} />);

    const areaFill = screen.getByTestId('income-area-fill');
    expect(areaFill).toBeInTheDocument();
    expect(areaFill.getAttribute('fill')).toBe('url(#revenue-fading-gradient)');
  });

  it('T1-04: shows interactive crosshair line and tooltip on point hover', () => {
    render(<IncomeGrowthLineChart trend={sampleTrend} />);

    const point = screen.getByTestId('income-point-2');
    fireEvent.mouseEnter(point);

    expect(screen.getByTestId('income-crosshair-line')).toBeInTheDocument();
    const tooltip = screen.getByTestId('income-growth-tooltip');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveTextContent('2026-11-17');
    expect(tooltip).toHaveTextContent(/Br 25,800/i);

    fireEvent.mouseLeave(point);
    expect(screen.queryByTestId('income-crosshair-line')).not.toBeInTheDocument();
  });

  it('T1-05: invokes onNavigate callback when card or billing button is clicked', () => {
    const onNavigate = vi.fn();
    render(<IncomeGrowthLineChart trend={sampleTrend} onNavigate={onNavigate} />);

    const btn = screen.getByTestId('navigate-income-billing-btn');
    fireEvent.click(btn);
    expect(onNavigate).toHaveBeenCalledTimes(1);

    const card = screen.getByTestId('income-growth-card');
    fireEvent.click(card);
    expect(onNavigate).toHaveBeenCalledTimes(2);
  });

  // ==========================================================================
  // Tier 2: Boundary & Corner Cases (>=5 test cases)
  // ==========================================================================

  it('T2-01: handles empty trend array gracefully with placeholder message', () => {
    render(<IncomeGrowthLineChart trend={[]} />);

    expect(screen.getByTestId('income-growth-empty')).toBeInTheDocument();
    expect(screen.getByText(/No revenue data recorded yet/i)).toBeInTheDocument();
    expect(screen.queryByTestId('income-growth-line')).not.toBeInTheDocument();
  });

  it('T2-02: handles flat zero revenue across all days without SVG NaN errors', () => {
    const flatTrend = sampleTrend.map(t => ({ ...t, revenue: 0 }));
    render(<IncomeGrowthLineChart trend={flatTrend} />);

    const spline = screen.getByTestId('income-spline-path');
    expect(spline.getAttribute('d')).not.toContain('NaN');
  });

  it('T2-03: handles single data point without division by zero', () => {
    const singleTrend = [{ date: '2026-11-21', revenue: 5000 }];
    render(<IncomeGrowthLineChart trend={singleTrend} />);

    expect(screen.getByTestId('income-growth-line')).toBeInTheDocument();
    expect(screen.getByTestId('income-point-0')).toBeInTheDocument();
  });

  it('T2-04: formats high revenue values cleanly with Birr currency symbol', () => {
    const highTrend = [{ date: '2026-11-21', revenue: 750000 }];
    render(<IncomeGrowthLineChart trend={highTrend} />);

    const pt = screen.getByTestId('income-point-0');
    fireEvent.mouseEnter(pt);

    expect(screen.getByTestId('income-growth-tooltip')).toHaveTextContent(/Br 750,000/i);
  });

  it('T2-05: renders distinct circle nodes for each data point', () => {
    render(<IncomeGrowthLineChart trend={sampleTrend} />);

    expect(screen.getAllByTestId(/^income-point-/)).toHaveLength(sampleTrend.length);
  });

  // ==========================================================================
  // Tier 3: Pairwise Combinations
  // ==========================================================================

  it('T3-01: snaps crosshair vertical line to hovered point x-coordinate dynamically', () => {
    render(<IncomeGrowthLineChart trend={sampleTrend} />);

    const pt0 = screen.getByTestId('income-point-0');
    const pt3 = screen.getByTestId('income-point-3');

    fireEvent.mouseEnter(pt0);
    const line0 = screen.getByTestId('income-crosshair-line');
    const x0 = line0.getAttribute('x1');

    fireEvent.mouseLeave(pt0);
    fireEvent.mouseEnter(pt3);
    const line3 = screen.getByTestId('income-crosshair-line');
    const x3 = line3.getAttribute('x1');

    expect(x0).not.toBe(x3);
    expect(Number(x3)).toBeGreaterThan(Number(x0));
  });
});
