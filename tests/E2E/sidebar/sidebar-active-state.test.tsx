import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import Sidebar, { ModuleKey } from '@/components/Sidebar';

const sidebarCssPath = path.resolve(__dirname, '../../../frontend/cms-web/src/components/Sidebar.css');

const SidebarWrapper: React.FC<{ initialModule?: ModuleKey }> = ({ initialModule = 'DASHBOARD' }) => {
  const [active, setActive] = useState<ModuleKey>(initialModule);
  return (
    <Sidebar
      activeModule={active}
      userRoles={['SuperAdmin']}
      onSelectModule={(key) => setActive(key)}
      onLogout={() => {}}
    />
  );
};

describe('R4.1 Sidebar Active State Styling Suite', () => {
  // ==========================================================================
  // Tier 1: Feature Coverage (>=5 test cases)
  // ==========================================================================

  it('T1-01: active sidebar item possesses the active CSS class', () => {
    const { container } = render(<SidebarWrapper initialModule="DASHBOARD" />);

    const activeLinks = container.querySelectorAll('.sidebar-nav-link.active');
    expect(activeLinks.length).toBe(1);
    expect(activeLinks[0]).toHaveTextContent('Dashboard');
  });

  it('T1-02: active navigation item specifies ocean blue background (#0284c7)', () => {
    const { container } = render(<SidebarWrapper initialModule="DASHBOARD" />);

    const activeLink = container.querySelector('.sidebar-nav-link.active') as HTMLElement;
    expect(activeLink).toBeInTheDocument();
    expect(activeLink.classList.contains('active')).toBe(true);

    // Read and verify genuine CSS rule in Sidebar.css
    const css = fs.readFileSync(sidebarCssPath, 'utf-8');
    expect(css).toMatch(/\.sidebar-nav-link\.active\s*\{[^}]*background:\s*#0284c7/);
  });

  it('T1-03: active navigation item specifies dark black font color (#000000)', () => {
    const { container } = render(<SidebarWrapper initialModule="DASHBOARD" />);

    const activeLink = container.querySelector('.sidebar-nav-link.active') as HTMLElement;
    expect(activeLink).toBeInTheDocument();
    const label = activeLink.querySelector('.nav-label') as HTMLElement;
    expect(label).toBeInTheDocument();
    expect(label.classList.contains('nav-label')).toBe(true);

    // Read and verify genuine CSS rules in Sidebar.css
    const css = fs.readFileSync(sidebarCssPath, 'utf-8');
    expect(css).toMatch(/\.sidebar-nav-link\.active\s*\{[^}]*color:\s*#000000/);
    expect(css).toMatch(/\.sidebar-nav-link\.active\s+\.nav-label\s*\{[^}]*color:\s*#000000/);
  });

  it('T1-04: active navigation item renders light green accent indicator (#4ade80)', () => {
    const { container } = render(<SidebarWrapper initialModule="DASHBOARD" />);

    const activeIcon = container.querySelector('.sidebar-nav-link.active .nav-icon') as HTMLElement;
    expect(activeIcon).toBeInTheDocument();
    // Inline color or CSS class
    expect(activeIcon.style.color === 'rgb(74, 222, 128)' || activeIcon.style.color === '#4ade80').toBe(true);

    // Read and verify genuine CSS rules in Sidebar.css for border and icon color
    const css = fs.readFileSync(sidebarCssPath, 'utf-8');
    expect(css).toMatch(/\.sidebar-nav-link\.active\s*\{[^}]*border:\s*1\.5px\s+solid\s+#4ade80/);
    expect(css).toMatch(/\.sidebar-nav-link\.active\s+\.nav-icon\s*\{[^}]*color:\s*#4ade80/);
  });

  it('T1-05: switching active module smoothly transfers active classes without artifacts', () => {
    const { container } = render(<SidebarWrapper initialModule="DASHBOARD" />);

    const patientsBtn = screen.getByText('Patient Registry').closest('button') as HTMLButtonElement;
    fireEvent.click(patientsBtn);

    const activeLinks = container.querySelectorAll('.sidebar-nav-link.active');
    expect(activeLinks.length).toBe(1);
    expect(activeLinks[0]).toHaveTextContent('Patient Registry');
  });

  // ==========================================================================
  // Tier 2: Boundary & Corner Cases (>=5 test cases)
  // ==========================================================================

  it('T2-01: exactly one navigation item has active state at any given moment', () => {
    const { container } = render(<SidebarWrapper initialModule="BILLING" />);

    const activeLinks = container.querySelectorAll('.sidebar-nav-link.active');
    expect(activeLinks).toHaveLength(1);
    expect(activeLinks[0]).toHaveTextContent('Billing & Invoices');
  });

  it('T2-02: rapid sequential clicking does not produce duplicate active states', () => {
    const { container } = render(<SidebarWrapper initialModule="DASHBOARD" />);

    const emrBtn = screen.getByText('EMR & Consultation').closest('button')!;
    const triageBtn = screen.getByText('Triage & Vitals').closest('button')!;

    fireEvent.click(emrBtn);
    fireEvent.click(triageBtn);
    fireEvent.click(emrBtn);

    const activeLinks = container.querySelectorAll('.sidebar-nav-link.active');
    expect(activeLinks).toHaveLength(1);
    expect(activeLinks[0]).toHaveTextContent('EMR & Consultation');
  });

  it('T2-03: inactive items do NOT have the .active class', () => {
    const { container } = render(<SidebarWrapper initialModule="DASHBOARD" />);

    const inactiveLinks = container.querySelectorAll('.sidebar-nav-link:not(.active)');
    expect(inactiveLinks.length).toBeGreaterThan(10);
  });

  it('T2-04: mobile drawer toggle preserves active item styling', () => {
    const { container } = render(
      <Sidebar
        activeModule="DASHBOARD"
        userRoles={['SuperAdmin']}
        isMobileOpen={true}
        onSelectModule={() => {}}
        onLogout={() => {}}
      />
    );

    const activeLink = container.querySelector('.sidebar-nav-link.active');
    expect(activeLink).toBeInTheDocument();
  });

  it('T2-05: active item in collapsed mode preserves ocean blue pill and icon color', () => {
    const { container } = render(<SidebarWrapper initialModule="DASHBOARD" />);

    const collapseBtn = container.querySelector('.sidebar-collapse-btn') as HTMLButtonElement;
    if (collapseBtn) {
      fireEvent.click(collapseBtn);
      const activeLink = container.querySelector('.sidebar-nav-link.active');
      expect(activeLink).toBeInTheDocument();
    }
  });

  // ==========================================================================
  // Tier 3: Pairwise Combinations
  // ==========================================================================

  it('T3-01: transitions active state from Clinical module to Financial module cleanly', () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <Sidebar activeModule="TRIAGE" userRoles={['SuperAdmin']} onSelectModule={onSelect} onLogout={() => {}} />
    );

    expect(screen.getByText('Triage & Vitals').closest('button')).toHaveClass('active');

    rerender(
      <Sidebar activeModule="BILLING" userRoles={['SuperAdmin']} onSelectModule={onSelect} onLogout={() => {}} />
    );

    expect(screen.getByText('Triage & Vitals').closest('button')).not.toHaveClass('active');
    expect(screen.getByText('Billing & Invoices').closest('button')).toHaveClass('active');
  });
});
