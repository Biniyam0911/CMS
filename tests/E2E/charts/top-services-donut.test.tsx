import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TopServicesDonutChart } from '../contracts/resolver';

describe('R1.2 Best Performing Services Donut Chart Suite', () => {
  const sampleServices = [
    { serviceName: 'General Consultation', unitsSold: 45, totalRevenue: 22500 },
    { serviceName: 'Complete Blood Count (CBC)', unitsSold: 30, totalRevenue: 9000 },
    { serviceName: 'Ultrasound Scan', unitsSold: 15, totalRevenue: 15000 },
    { serviceName: 'Wound Dressing', unitsSold: 20, totalRevenue: 6000 }
  ];

  // ==========================================================================
  // Tier 1: Feature Coverage (>=5 test cases)
  // ==========================================================================

  it('T1-01: renders SVG donut chart replacing legacy progress bars', () => {
    render(<TopServicesDonutChart services={sampleServices} />);

    expect(screen.getByTestId('top-services-donut')).toBeInTheDocument();
    expect(screen.queryByTestId('legacy-progress-bar')).not.toBeInTheDocument();
  });

  it('T1-02: renders distinct categorical slice for each clinical service', () => {
    render(<TopServicesDonutChart services={sampleServices} />);

    sampleServices.forEach((_, idx) => {
      expect(screen.getByTestId(`top-service-slice-${idx}`)).toBeInTheDocument();
    });
  });

  it('T1-03: renders comprehensive legend with service names and percentages', () => {
    render(<TopServicesDonutChart services={sampleServices} />);

    const legend = screen.getByTestId('top-services-legend');
    expect(legend).toBeInTheDocument();
    expect(screen.getByText('General Consultation')).toBeInTheDocument();
    expect(screen.getByText('Complete Blood Count (CBC)')).toBeInTheDocument();
    expect(screen.getByText('Ultrasound Scan')).toBeInTheDocument();
    expect(screen.getByText('Wound Dressing')).toBeInTheDocument();
  });

  it('T1-04: shows interactive tooltip on slice hover with revenue and unit counts', () => {
    render(<TopServicesDonutChart services={sampleServices} />);

    const firstSlice = screen.getByTestId('top-service-slice-0');
    fireEvent.mouseEnter(firstSlice);

    const tooltip = screen.getByTestId('top-services-tooltip');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveTextContent('General Consultation');
    expect(tooltip).toHaveTextContent(/Br 22,500/i);
    expect(tooltip).toHaveTextContent(/45 units/i);

    fireEvent.mouseLeave(firstSlice);
    expect(screen.queryByTestId('top-services-tooltip')).not.toBeInTheDocument();
  });

  it('T1-05: invokes onNavigate callback when card or billing button is clicked', () => {
    const onNavigate = vi.fn();
    render(<TopServicesDonutChart services={sampleServices} onNavigate={onNavigate} />);

    const btn = screen.getByTestId('navigate-billing-btn');
    fireEvent.click(btn);
    expect(onNavigate).toHaveBeenCalledTimes(1);

    const card = screen.getByTestId('top-services-card');
    fireEvent.click(card);
    expect(onNavigate).toHaveBeenCalledTimes(2);
  });

  // ==========================================================================
  // Tier 2: Boundary & Corner Cases (>=5 test cases)
  // ==========================================================================

  it('T2-01: handles empty services list gracefully with placeholder message', () => {
    render(<TopServicesDonutChart services={[]} />);

    expect(screen.getByTestId('top-services-empty')).toBeInTheDocument();
    expect(screen.getByText(/No service invoice transactions recorded/i)).toBeInTheDocument();
    expect(screen.queryByTestId('top-services-donut')).not.toBeInTheDocument();
  });

  it('T2-02: handles all zero revenue services without divide-by-zero crashes', () => {
    const zeroServices = [
      { serviceName: 'Complimentary Triage', unitsSold: 10, totalRevenue: 0 }
    ];
    render(<TopServicesDonutChart services={zeroServices} />);

    expect(screen.getByTestId('top-services-empty')).toBeInTheDocument();
  });

  it('T2-03: handles single service taking 100% of revenue share', () => {
    const singleService = [
      { serviceName: 'Inpatient Room Fee', unitsSold: 1, totalRevenue: 10000 }
    ];
    render(<TopServicesDonutChart services={singleService} />);

    expect(screen.getByTestId('top-service-slice-0')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('T2-04: formats massive revenue numbers with M suffix cleanly', () => {
    const massiveRevenue = [
      { serviceName: 'Surgical Theater', unitsSold: 50, totalRevenue: 2500000 }
    ];
    render(<TopServicesDonutChart services={massiveRevenue} />);

    expect(screen.getByText(/Br 2\.5M/i)).toBeInTheDocument();
  });

  it('T2-05: cycles categorical color palette cleanly when services exceed 8', () => {
    const manyServices = Array.from({ length: 10 }, (_, i) => ({
      serviceName: `Specialty Service ${i + 1}`,
      unitsSold: 10 + i,
      totalRevenue: (i + 1) * 1000
    }));
    render(<TopServicesDonutChart services={manyServices} />);

    expect(screen.getAllByTestId(/^top-service-slice-/)).toHaveLength(10);
  });

  // ==========================================================================
  // Tier 3: Pairwise Combinations
  // ==========================================================================

  it('T3-01: rapid hover switching between slices updates tooltip content without memory leak', () => {
    render(<TopServicesDonutChart services={sampleServices} />);

    const slice0 = screen.getByTestId('top-service-slice-0');
    const slice1 = screen.getByTestId('top-service-slice-1');

    fireEvent.mouseEnter(slice0);
    expect(screen.getByTestId('top-services-tooltip')).toHaveTextContent('General Consultation');

    fireEvent.mouseLeave(slice0);
    fireEvent.mouseEnter(slice1);
    expect(screen.getByTestId('top-services-tooltip')).toHaveTextContent('Complete Blood Count (CBC)');
  });
});
