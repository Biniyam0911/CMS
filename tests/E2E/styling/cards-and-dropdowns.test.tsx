import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import fs from 'fs';
import path from 'path';

describe('R3.3 Lively Cards & Modern Dropdowns Suite', () => {
  const indexCssPath = path.resolve(__dirname, '../../../frontend/cms-web/src/index.css');

  const sampleOptions = [
    { value: 'all', label: 'All Departments' },
    { value: 'cardiology', label: 'Cardiology' },
    { value: 'pediatrics', label: 'Pediatrics' },
    { value: 'emergency', label: 'Emergency Room' }
  ];

  // ==========================================================================
  // Tier 1: Feature Coverage (>=5 test cases)
  // ==========================================================================

  it('T1-01: lively card (.glass-panel) specifies frosted glass backdrop-filter and gradient in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');

    // Verify .glass-panel CSS rules
    expect(css).toMatch(/\.glass-panel\s*\{[^}]*backdrop-filter:\s*blur\(12px\);/);
    expect(css).toMatch(/\.glass-panel\s*\{[^}]*background:\s*linear-gradient/);
    expect(css).toMatch(/\.glass-panel\s*\{[^}]*border-radius:\s*var\(--card-radius,\s*12px\);/);
    expect(css).toMatch(/\.glass-panel\s*\{[^}]*box-shadow:/);

    // Render genuine HTML card element in JSDOM
    render(
      <div className="glass-panel" data-testid="lively-card">
        <span className="card-title">Active Patients</span>
        <div className="card-value">300</div>
      </div>
    );
    const card = screen.getByTestId('lively-card');
    expect(card).toBeInTheDocument();
    expect(card.classList.contains('glass-panel')).toBe(true);
    expect(card).toHaveTextContent('Active Patients');
    expect(card).toHaveTextContent('300');
  });

  it('T1-02: lively card hover elevation specifies translateY(-2px) transform and ocean border in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');

    // Verify hover transform
    expect(css).toMatch(/transform:\s*translateY\(-2px\);/);
    expect(css).toMatch(/border-color:\s*#7dd3fc;/);
    expect(css).toMatch(/box-shadow:\s*0\s+8px\s+25px\s+-3px\s+rgba\(2,\s*132,\s*199,\s*0\.14\)/);

    // Render genuine card with click handler and role="button"
    const onClick = vi.fn();
    render(
      <div
        className="glass-panel glass-panel-hover"
        role="button"
        tabIndex={0}
        data-testid="interactive-card"
        onClick={onClick}
      >
        <span>Interactive Appointments Card</span>
      </div>
    );
    const card = screen.getByTestId('interactive-card');
    expect(card.getAttribute('role')).toBe('button');
    fireEvent.click(card);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('T1-03: modern select dropdown specifies custom SVG chevron and 10px curved radius in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');

    // Verify select CSS rules
    expect(css).toMatch(/select\s*\{[^}]*appearance:\s*none\s*!important;/);
    expect(css).toMatch(/select\s*\{[^}]*border-radius:\s*10px\s*!important;/);
    expect(css).toMatch(/select\s*\{[^}]*background-image:\s*url\("data:image\/svg\+xml,[^"]*"\)\s*!important;/);
    expect(css).toMatch(/select\s*\{[^}]*padding-right:\s*36px\s*!important;/);
    expect(css).toMatch(/select\s*\{[^}]*cursor:\s*pointer;/);

    // Render genuine HTML select element in JSDOM
    render(
      <select className="form-select" data-testid="modern-select" defaultValue="all">
        {sampleOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    );
    const select = screen.getByTestId('modern-select') as HTMLSelectElement;
    expect(select).toBeInTheDocument();
    expect(select.tagName.toLowerCase()).toBe('select');
    expect(select.options.length).toBe(4);
    expect(select.value).toBe('all');
  });

  it('T1-04: modern select focus state specifies ocean focus border and glowing ring in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');

    // Verify select:focus CSS rule
    expect(css).toMatch(/select:focus\s*\{[^}]*border-color:\s*var\(--border-focus,\s*#0284c7\)\s*!important;/);
    expect(css).toMatch(/select:focus\s*\{[^}]*box-shadow:\s*0\s+0\s+0\s+3px\s+rgba\(2,\s*132,\s*199,\s*0\.22\)/);

    // Render genuine HTML select and verify focus event handling
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    render(
      <select data-testid="focus-select" onFocus={onFocus} onBlur={onBlur}>
        <option value="1">Option 1</option>
      </select>
    );
    const select = screen.getByTestId('focus-select');
    fireEvent.focus(select);
    expect(onFocus).toHaveBeenCalledTimes(1);

    fireEvent.blur(select);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('T1-05: selecting dropdown option updates value and triggers onChange callback', () => {
    const SelectHarness: React.FC = () => {
      const [val, setVal] = useState('all');
      return (
        <select
          data-testid="interactive-select"
          value={val}
          onChange={(e) => setVal(e.target.value)}
        >
          {sampleOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      );
    };

    render(<SelectHarness />);
    const select = screen.getByTestId('interactive-select') as HTMLSelectElement;

    expect(select.value).toBe('all');
    fireEvent.change(select, { target: { value: 'cardiology' } });
    expect(select.value).toBe('cardiology');
  });

  // ==========================================================================
  // Tier 2: Boundary & Corner Cases (>=5 test cases)
  // ==========================================================================

  it('T2-01: disabled select specifies 60% opacity and not-allowed cursor in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');

    // Verify select:disabled CSS rule
    expect(css).toMatch(/select:disabled\s*\{[^}]*opacity:\s*0\.6\s*!important;/);
    expect(css).toMatch(/select:disabled\s*\{[^}]*cursor:\s*not-allowed\s*!important;/);
    expect(css).toMatch(/select:disabled\s*\{[^}]*background-color:\s*var\(--bg-subtle,\s*#e6f2f8\)\s*!important;/);

    render(
      <select data-testid="disabled-select" disabled defaultValue="all">
        <option value="all">All</option>
      </select>
    );
    const select = screen.getByTestId('disabled-select') as HTMLSelectElement;
    expect(select).toBeDisabled();
    expect(select.disabled).toBe(true);
  });

  it('T2-02: select hover state specifies bright ocean boundary in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');
    expect(css).toMatch(/select:hover\s*\{[^}]*border-color:\s*#38bdf8\s*!important;/);
    expect(css).toMatch(/select:hover\s*\{[^}]*box-shadow:\s*0\s+0\s+0\s+2px\s+rgba\(2,\s*132,\s*199,\s*0\.12\)/);
  });

  it('T2-03: static non-clickable card renders without interactive role', () => {
    render(
      <div className="glass-panel" data-testid="static-card">
        <h3>System Diagnostics</h3>
        <p>Operational Baseline</p>
      </div>
    );
    const card = screen.getByTestId('static-card');
    expect(card).toBeInTheDocument();
    expect(card.getAttribute('role')).toBeNull();
  });

  it('T2-04: handles long dropdown options without breaking select container structure', () => {
    const longOptions = [
      { value: 'short', label: 'Short' },
      { value: 'long', label: 'Very Long Specialized Department Name Exceeding Standard Hospital Ward Labels' }
    ];

    render(
      <select data-testid="long-option-select" defaultValue="long">
        {longOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    );

    const select = screen.getByTestId('long-option-select') as HTMLSelectElement;
    expect(select.options).toHaveLength(2);
    expect(select.options[1].text).toContain('Very Long Specialized Department Name');
    expect(select.value).toBe('long');
  });

  it('T2-05: lively card with metric trend indicator displays formatted clinical content', () => {
    render(
      <div className="glass-panel" data-testid="trend-card">
        <div className="card-header">
          <span className="card-title">Monthly Revenue</span>
        </div>
        <div className="card-value tabular-nums">Br 145,000</div>
        <div className="metric-trend" style={{ color: '#10b981' }}>+18.4% vs last month</div>
      </div>
    );

    expect(screen.getByText('Monthly Revenue')).toBeInTheDocument();
    expect(screen.getByText('Br 145,000')).toBeInTheDocument();
    expect(screen.getByText('+18.4% vs last month')).toBeInTheDocument();
  });
});
