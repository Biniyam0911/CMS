import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PatientGenderDonutChart } from '../contracts/resolver';

describe('R1.1 Patient Gender Donut Chart Suite', () => {
  // ==========================================================================
  // Tier 1: Feature Coverage (>=5 test cases)
  // ==========================================================================

  it('T1-01: renders SVG donut chart with female and male arcs and validates genuine SVG arc geometry', () => {
    render(<PatientGenderDonutChart maleCount={120} femaleCount={180} />);

    const svg = screen.getByTestId('gender-donut-chart');
    expect(svg).toBeInTheDocument();
    
    const femaleArc = screen.getByTestId('female-donut-arc');
    const maleArc = screen.getByTestId('male-donut-arc');
    expect(femaleArc).toBeInTheDocument();
    expect(maleArc).toBeInTheDocument();

    // Genuine SVG Arc Geometry Validation: stroke-dasharray, stroke-dashoffset, radius geometry
    expect(femaleArc.getAttribute('r')).toBe('70');
    expect(maleArc.getAttribute('r')).toBe('70');

    // Expected circumference: 2 * PI * 70 = 439.82297...
    // Female (180/300 = 60%): dash = 0.6 * 439.82297... ≈ 263.89
    // Male (120/300 = 40%): dash = 0.4 * 439.82297... ≈ 175.93
    const femaleDashAttr = femaleArc.getAttribute('stroke-dasharray');
    expect(femaleDashAttr).toBeTruthy();
    const [femaleDash, femaleCirc] = femaleDashAttr!.split(' ').map(Number);
    expect(femaleCirc).toBeCloseTo(439.82, 1);
    expect(femaleDash).toBeCloseTo(263.89, 1);
    expect(femaleArc.getAttribute('stroke-dashoffset')).toBe('0');

    const maleDashAttr = maleArc.getAttribute('stroke-dasharray');
    expect(maleDashAttr).toBeTruthy();
    const [maleDash, maleCirc] = maleDashAttr!.split(' ').map(Number);
    expect(maleCirc).toBeCloseTo(439.82, 1);
    expect(maleDash).toBeCloseTo(175.93, 1);
    expect(Number(maleArc.getAttribute('stroke-dashoffset'))).toBeCloseTo(-263.89, 1);
  });

  it('T1-02: computes correct female (60%) and male (40%) proportions', () => {
    render(<PatientGenderDonutChart maleCount={120} femaleCount={180} />);

    // Total = 300; female = 180 (60%), male = 120 (40%)
    expect(screen.getByText(/\bFemale: 60\.0%/i)).toBeInTheDocument();
    expect(screen.getByText(/\bMale: 40\.0%/i)).toBeInTheDocument();
  });

  it('T1-03: renders total patient summary in the center hole', () => {
    render(<PatientGenderDonutChart maleCount={120} femaleCount={180} />);

    const center = screen.getByTestId('gender-donut-center');
    expect(center).toHaveTextContent('300');
    expect(center).toHaveTextContent(/Total Patients/i);
  });

  it('T1-04: shows interactive tooltip on arc segment hover', () => {
    render(<PatientGenderDonutChart maleCount={120} femaleCount={180} />);

    const femaleArc = screen.getByTestId('female-donut-arc');
    fireEvent.mouseEnter(femaleArc);

    const tooltip = screen.getByTestId('gender-donut-tooltip');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveTextContent(/Female: 180 \(60\.0%\)/i);

    fireEvent.mouseLeave(femaleArc);
    expect(screen.queryByTestId('gender-donut-tooltip')).not.toBeInTheDocument();
  });

  it('T1-05: invokes onNavigate callback when chart or button is clicked', () => {
    const onNavigate = vi.fn();
    render(<PatientGenderDonutChart maleCount={120} femaleCount={180} onNavigate={onNavigate} />);

    const btn = screen.getByTestId('navigate-patients-btn');
    fireEvent.click(btn);
    expect(onNavigate).toHaveBeenCalledTimes(1);

    const card = screen.getByTestId('gender-donut-card');
    fireEvent.click(card);
    expect(onNavigate).toHaveBeenCalledTimes(2);
  });

  // ==========================================================================
  // Tier 2: Boundary & Corner Cases (>=5 test cases)
  // ==========================================================================

  it('T2-01: handles 0 patients without NaN or divide-by-zero crashes', () => {
    render(<PatientGenderDonutChart maleCount={0} femaleCount={0} />);

    const emptyRing = screen.getByTestId('empty-gender-ring');
    expect(emptyRing).toBeInTheDocument();
    expect(screen.getByText('0 Patients')).toBeInTheDocument();
    expect(screen.queryByTestId('female-donut-arc')).not.toBeInTheDocument();
    expect(screen.queryByTestId('male-donut-arc')).not.toBeInTheDocument();
  });

  it('T2-02: handles 100% single gender (100% female, 0% male)', () => {
    render(<PatientGenderDonutChart maleCount={0} femaleCount={250} />);

    expect(screen.getByTestId('female-donut-arc')).toBeInTheDocument();
    expect(screen.queryByTestId('male-donut-arc')).not.toBeInTheDocument();
    expect(screen.getByText(/\bFemale: 100\.0%/i)).toBeInTheDocument();
    expect(screen.getByText(/\bMale: 0\.0%/i)).toBeInTheDocument();
  });

  it('T2-03: handles 100% single gender (100% male, 0% female)', () => {
    render(<PatientGenderDonutChart maleCount={500} femaleCount={0} />);

    expect(screen.getByTestId('male-donut-arc')).toBeInTheDocument();
    expect(screen.queryByTestId('female-donut-arc')).not.toBeInTheDocument();
    expect(screen.getByText(/\bMale: 100\.0%/i)).toBeInTheDocument();
    expect(screen.getByText(/\bFemale: 0\.0%/i)).toBeInTheDocument();
  });

  it('T2-04: formats large patient populations cleanly with comma grouping', () => {
    render(<PatientGenderDonutChart maleCount={45000} femaleCount={55000} />);

    const center = screen.getByTestId('gender-donut-center');
    expect(center).toHaveTextContent('100,000');
  });

  it('T2-05: respects explicit totalCount override when provided', () => {
    render(<PatientGenderDonutChart maleCount={50} femaleCount={50} totalCount={200} />);

    // With totalCount=200, 50 is 25.0%
    expect(screen.getByText(/\bFemale: 25\.0%/i)).toBeInTheDocument();
    expect(screen.getByText(/\bMale: 25\.0%/i)).toBeInTheDocument();
    expect(screen.getByTestId('gender-donut-center')).toHaveTextContent('200');
  });

  // ==========================================================================
  // Tier 3: Pairwise Combinations
  // ==========================================================================

  it('T3-01: transitions tooltip cleanly when switching hover between male and female segments', () => {
    render(<PatientGenderDonutChart maleCount={80} femaleCount={120} />);

    const femaleArc = screen.getByTestId('female-donut-arc');
    const maleArc = screen.getByTestId('male-donut-arc');

    fireEvent.mouseEnter(femaleArc);
    expect(screen.getByTestId('gender-donut-tooltip')).toHaveTextContent(/Female: 120/i);

    fireEvent.mouseLeave(femaleArc);
    fireEvent.mouseEnter(maleArc);
    expect(screen.getByTestId('gender-donut-tooltip')).toHaveTextContent(/Male: 80/i);
  });
});
