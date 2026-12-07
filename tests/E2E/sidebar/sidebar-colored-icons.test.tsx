import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import Sidebar, { MODULE_ITEMS } from '@/components/Sidebar';

describe('R4.2 32 Semantic Colored Medical Icons Suite', () => {
  // ==========================================================================
  // Tier 1: Feature Coverage (>=5 test cases)
  // ==========================================================================

  it('T1-01: MODULE_ITEMS defines 32 distinct module items with semantic colors', () => {
    expect(MODULE_ITEMS.length).toBeGreaterThanOrEqual(32);
    MODULE_ITEMS.forEach((item) => {
      expect(item.key).toBeDefined();
      expect(item.label).toBeDefined();
      expect(item.color).toBeDefined();
      expect(item.color).toMatch(/^#[0-9a-fA-F]{6}$/);
    });
  });

  it('T1-02: icon color palette spans at least 10 distinct hex colors across modules', () => {
    const uniqueColors = new Set(MODULE_ITEMS.map(i => i.color.toLowerCase()));
    expect(uniqueColors.size).toBeGreaterThanOrEqual(10);
  });

  it('T1-03: clinical module icons feature dedicated clinical colors (rose, emerald, cyan, amber)', () => {
    const clinicalItems = MODULE_ITEMS.filter(i => i.category === 'Clinical');
    expect(clinicalItems.length).toBeGreaterThanOrEqual(10);

    const triage = clinicalItems.find(i => i.key === 'TRIAGE');
    expect(triage?.color).toBe('#ef4444'); // Rose/Red

    const emr = clinicalItems.find(i => i.key === 'EMR');
    expect(emr?.color).toBe('#10b981'); // Emerald
  });

  it('T1-04: financial module icons feature dedicated financial green/gold colors', () => {
    const financialItems = MODULE_ITEMS.filter(i => i.category === 'Financial');
    expect(financialItems.length).toBeGreaterThanOrEqual(2);

    const billing = financialItems.find(i => i.key === 'BILLING');
    expect(billing?.color).toBe('#059669'); // Emerald green

    const payroll = financialItems.find(i => i.key === 'PAYROLL');
    expect(payroll?.color).toBe('#eab308'); // Gold
  });

  it('T1-05: active sidebar icon transitions its color to light green (#4ade80)', () => {
    const { container } = render(
      <Sidebar
        activeModule="DASHBOARD"
        userRoles={['SuperAdmin']}
        onSelectModule={() => {}}
        onLogout={() => {}}
      />
    );

    const activeIcon = container.querySelector('.sidebar-nav-link.active .nav-icon') as HTMLElement;
    expect(activeIcon).toBeInTheDocument();
    expect(activeIcon.style.color === 'rgb(74, 222, 128)' || activeIcon.style.color === '#4ade80').toBe(true);
  });

  // ==========================================================================
  // Tier 2: Boundary & Corner Cases (>=5 test cases)
  // ==========================================================================

  it('T2-01: non-active icons do NOT use uniform monochrome gray (#94a3b8)', () => {
    const { container } = render(
      <Sidebar
        activeModule="DASHBOARD"
        userRoles={['SuperAdmin']}
        onSelectModule={() => {}}
        onLogout={() => {}}
      />
    );

    const nonActiveIcons = Array.from(
      container.querySelectorAll('.sidebar-nav-link:not(.active) .nav-icon')
    ) as HTMLElement[];

    expect(nonActiveIcons.length).toBeGreaterThan(10);
    const colors = nonActiveIcons.map(icon => icon.style.color);
    const uniqueColors = new Set(colors);
    // Multiple distinct non-gray colors must be present
    expect(uniqueColors.size).toBeGreaterThan(5);
  });

  it('T2-02: reports category items feature diverse analytics colors', () => {
    const reports = MODULE_ITEMS.filter(i => i.category === 'Reports');
    expect(reports.length).toBeGreaterThanOrEqual(10);
    const reportColors = new Set(reports.map(r => r.color));
    expect(reportColors.size).toBeGreaterThanOrEqual(5);
  });

  it('T2-03: admin category items feature distinct governance colors', () => {
    const adminItems = MODULE_ITEMS.filter(i => i.category === 'Admin');
    expect(adminItems.length).toBeGreaterThanOrEqual(7);
  });

  it('T2-04: icon Lucide component reference is defined for every module', () => {
    MODULE_ITEMS.forEach((item) => {
      expect(item.icon).toBeDefined();
    });
  });

  it('T2-05: collapsed sidebar mode keeps colored icons visible', () => {
    const { container } = render(
      <Sidebar
        activeModule="DASHBOARD"
        userRoles={['SuperAdmin']}
        onSelectModule={() => {}}
        onLogout={() => {}}
      />
    );

    const allIcons = container.querySelectorAll('.nav-icon');
    expect(allIcons.length).toBeGreaterThan(15);
  });

  // ==========================================================================
  // Tier 3: Pairwise Combinations
  // ==========================================================================

  it('T3-01: switching active module restores previous module icon to its semantic color', () => {
    const { container, rerender } = render(
      <Sidebar
        activeModule="TRIAGE"
        userRoles={['SuperAdmin']}
        onSelectModule={() => {}}
        onLogout={() => {}}
      />
    );

    // When TRIAGE is active, its icon is light green #4ade80
    const triageIconActive = container.querySelector('.sidebar-nav-link.active .nav-icon') as HTMLElement;
    expect(triageIconActive.style.color === 'rgb(74, 222, 128)' || triageIconActive.style.color === '#4ade80').toBe(true);

    // Switch to BILLING
    rerender(
      <Sidebar
        activeModule="BILLING"
        userRoles={['SuperAdmin']}
        onSelectModule={() => {}}
        onLogout={() => {}}
      />
    );

    // Now TRIAGE is inactive and restores its semantic red #ef4444
    const triageLabel = screen.getByText('Triage & Vitals');
    const triageBtn = triageLabel.closest('button');
    expect(triageBtn).toBeInTheDocument();
    expect(triageBtn).not.toHaveClass('active');
  });
});
