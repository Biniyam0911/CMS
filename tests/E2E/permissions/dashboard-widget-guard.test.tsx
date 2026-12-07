import React, { useState, useEffect } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { DashboardWidgetGuard } from '@/components/DashboardWidgetGuard';
import { DashboardWidgetKey, hasWidgetAccess } from '@/utils/permissions';

// Dynamic wrapper simulating live dashboard event-driven permission reflow
const DynamicGuardedSection: React.FC<{
  widgetKey: DashboardWidgetKey;
  initialRoles: string[];
}> = ({ widgetKey, initialRoles }) => {
  const [roles, setRoles] = useState<string[]>(initialRoles);

  useEffect(() => {
    const handlePermissionsChanged = (e: any) => {
      if (e.detail?.roles) {
        setRoles(e.detail.roles);
      } else {
        // Trigger re-render to pick up localStorage changes
        setRoles([...roles]);
      }
    };
    window.addEventListener('role_permissions_changed', handlePermissionsChanged);
    return () => window.removeEventListener('role_permissions_changed', handlePermissionsChanged);
  }, [roles]);

  return (
    <DashboardWidgetGuard
      widgetKey={widgetKey}
      userRoles={roles}
      fallback={<div data-testid="widget-locked-placeholder">Restricted Widget</div>}
    >
      <div data-testid="protected-widget-content">Confidential Clinical Content</div>
    </DashboardWidgetGuard>
  );
};

describe('R2.2 DashboardWidgetGuard & Reflow Integration Suite', () => {
  // ==========================================================================
  // Tier 1: Feature Coverage (>=5 test cases)
  // ==========================================================================

  it('T1-01: renders wrapped children when user role has permission', () => {
    render(
      <DashboardWidgetGuard widgetKey="CARD_ACTIVE_PATIENTS" userRoles={['Doctor']}>
        <div data-testid="patient-card">Active Patients: 300</div>
      </DashboardWidgetGuard>
    );

    expect(screen.getByTestId('patient-card')).toBeInTheDocument();
  });

  it('T1-02: hides children and returns null when user lacks permission and no fallback is specified', () => {
    render(
      <DashboardWidgetGuard widgetKey="CARD_TODAY_REVENUE" userRoles={['Doctor']}>
        <div data-testid="revenue-card">Revenue: Br 31,500</div>
      </DashboardWidgetGuard>
    );

    expect(screen.queryByTestId('revenue-card')).not.toBeInTheDocument();
  });

  it('T1-03: renders custom fallback element when permission is denied', () => {
    render(
      <DashboardWidgetGuard
        widgetKey="CARD_TODAY_REVENUE"
        userRoles={['Doctor']}
        fallback={<div data-testid="permission-denied-badge">Access Restricted</div>}
      >
        <div data-testid="revenue-card">Revenue: Br 31,500</div>
      </DashboardWidgetGuard>
    );

    expect(screen.queryByTestId('revenue-card')).not.toBeInTheDocument();
    expect(screen.getByTestId('permission-denied-badge')).toBeInTheDocument();
  });

  it('T1-04: always renders for SuperAdmin regardless of widget key', () => {
    render(
      <DashboardWidgetGuard widgetKey="PANEL_DIAGNOSTICS" userRoles={['SuperAdmin']}>
        <div data-testid="diagnostics-panel">System Diagnostics OK</div>
      </DashboardWidgetGuard>
    );

    expect(screen.getByTestId('diagnostics-panel')).toBeInTheDocument();
  });

  it('T1-05: dynamically reflows widget when role_permissions_changed event is dispatched', () => {
    render(
      <DynamicGuardedSection
        widgetKey="CARD_TODAY_REVENUE"
        initialRoles={['Nurse']}
      />
    );

    // Initially restricted for Nurse
    expect(screen.getByTestId('widget-locked-placeholder')).toBeInTheDocument();
    expect(screen.queryByTestId('protected-widget-content')).not.toBeInTheDocument();

    // Dynamically grant BillingOfficer role via event
    act(() => {
      window.dispatchEvent(
        new CustomEvent('role_permissions_changed', {
          detail: { roles: ['BillingOfficer'] }
        })
      );
    });

    // Content should now be visible
    expect(screen.getByTestId('protected-widget-content')).toBeInTheDocument();
    expect(screen.queryByTestId('widget-locked-placeholder')).not.toBeInTheDocument();
  });

  // ==========================================================================
  // Tier 2: Boundary & Corner Cases (>=5 test cases)
  // ==========================================================================

  it('T2-01: handles empty userRoles without crashing and applies fallback', () => {
    render(
      <DashboardWidgetGuard
        widgetKey="CHART_INCOME_GROWTH"
        userRoles={[]}
        fallback={<span data-testid="fallback-empty">Locked</span>}
      >
        <div data-testid="chart">Income Growth Chart</div>
      </DashboardWidgetGuard>
    );

    expect(screen.queryByTestId('chart')).not.toBeInTheDocument();
    expect(screen.getByTestId('fallback-empty')).toBeInTheDocument();
  });

  it('T2-02: handles undefined userRoles with default empty array', () => {
    render(
      <DashboardWidgetGuard widgetKey="CHART_INCOME_GROWTH">
        <div data-testid="chart">Income Growth Chart</div>
      </DashboardWidgetGuard>
    );

    expect(screen.queryByTestId('chart')).not.toBeInTheDocument();
  });

  it('T2-03: handles null children gracefully when authorized', () => {
    const { container } = render(
      <DashboardWidgetGuard widgetKey="CARD_ACTIVE_PATIENTS" userRoles={['SuperAdmin']}>
        {null}
      </DashboardWidgetGuard>
    );

    expect(container.firstChild).toBeNull();
  });

  it('T2-04: multi-role user with at least one authorized role passes guard', () => {
    render(
      <DashboardWidgetGuard
        widgetKey="CHART_BEST_PERFORMING"
        userRoles={['Receptionist', 'Billing']}
      >
        <div data-testid="best-performing-chart">Best Performing Donut</div>
      </DashboardWidgetGuard>
    );

    expect(screen.getByTestId('best-performing-chart')).toBeInTheDocument();
  });

  it('T2-05: prevents leaking any child component lifecycle or DOM nodes when unauthorized', () => {
    let childMounted = false;
    const TestProbe = () => {
      useEffect(() => {
        childMounted = true;
      }, []);
      return <div data-testid="probe">Active Probe</div>;
    };

    render(
      <DashboardWidgetGuard widgetKey="CARD_TODAY_REVENUE" userRoles={['Nurse']}>
        <TestProbe />
      </DashboardWidgetGuard>
    );

    expect(childMounted).toBe(false);
    expect(screen.queryByTestId('probe')).not.toBeInTheDocument();
  });
});
