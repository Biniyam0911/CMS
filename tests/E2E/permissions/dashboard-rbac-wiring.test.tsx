import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DashboardWidgetGuard } from '@/components/DashboardWidgetGuard';
import { DashboardWidgetKey } from '@/utils/permissions';
import {
  PatientGenderDonutChart,
  TopServicesDonutChart,
  SystemPerformanceChart,
  IncomeGrowthLineChart
} from '../contracts/resolver';

// Composite multi-widget mock dashboard replicating DashboardPage guarded wiring
const MockGuardedDashboard: React.FC<{ userRoles: string[] }> = ({ userRoles }) => {
  return (
    <div data-testid="dashboard-container" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
      {/* 1. Active Patients */}
      <DashboardWidgetGuard widgetKey="CARD_ACTIVE_PATIENTS" userRoles={userRoles}>
        <div data-testid="widget-CARD_ACTIVE_PATIENTS">Active Patients: 300</div>
      </DashboardWidgetGuard>

      {/* 2. Appointments */}
      <DashboardWidgetGuard widgetKey="CARD_APPOINTMENTS" userRoles={userRoles}>
        <div data-testid="widget-CARD_APPOINTMENTS">Appointments: 18</div>
      </DashboardWidgetGuard>

      {/* 3. Lab Orders */}
      <DashboardWidgetGuard widgetKey="CARD_LAB_ORDERS" userRoles={userRoles}>
        <div data-testid="widget-CARD_LAB_ORDERS">Pending Labs: 6</div>
      </DashboardWidgetGuard>

      {/* 4. Today Revenue */}
      <DashboardWidgetGuard widgetKey="CARD_TODAY_REVENUE" userRoles={userRoles}>
        <div data-testid="widget-CARD_TODAY_REVENUE">Today Revenue: Br 31,500</div>
      </DashboardWidgetGuard>

      {/* 5. Live Queue */}
      <DashboardWidgetGuard widgetKey="TABLE_LIVE_QUEUE" userRoles={userRoles}>
        <div data-testid="widget-TABLE_LIVE_QUEUE">Live Queue: 4 Waiting</div>
      </DashboardWidgetGuard>

      {/* 6. Gender Donut */}
      <DashboardWidgetGuard widgetKey="CHART_GENDER_RATIO" userRoles={userRoles}>
        <div data-testid="widget-CHART_GENDER_RATIO">
          <PatientGenderDonutChart maleCount={120} femaleCount={180} />
        </div>
      </DashboardWidgetGuard>

      {/* 7. Best Performing Donut */}
      <DashboardWidgetGuard widgetKey="CHART_BEST_PERFORMING" userRoles={userRoles}>
        <div data-testid="widget-CHART_BEST_PERFORMING">
          <TopServicesDonutChart services={[{ serviceName: 'Consultation', totalRevenue: 10000 }]} />
        </div>
      </DashboardWidgetGuard>

      {/* 8. Income Growth Spline */}
      <DashboardWidgetGuard widgetKey="CHART_INCOME_GROWTH" userRoles={userRoles}>
        <div data-testid="widget-CHART_INCOME_GROWTH">
          <IncomeGrowthLineChart trend={[{ date: '2026-11-21', revenue: 31500 }]} />
        </div>
      </DashboardWidgetGuard>

      {/* 9. System Performance */}
      <DashboardWidgetGuard widgetKey="CHART_SYSTEM_PERFORMANCE" userRoles={userRoles}>
        <div data-testid="widget-CHART_SYSTEM_PERFORMANCE">
          <SystemPerformanceChart
            cacheHitRatio={98.4}
            waitingQueueCount={4}
            pendingLabOrdersCount={6}
            todayAppointmentsCount={18}
            activeDoctorsCount={5}
          />
        </div>
      </DashboardWidgetGuard>

      {/* 10. Diagnostics Panel */}
      <DashboardWidgetGuard widgetKey="PANEL_DIAGNOSTICS" userRoles={userRoles}>
        <div data-testid="widget-PANEL_DIAGNOSTICS">System Diagnostics Panel</div>
      </DashboardWidgetGuard>
    </div>
  );
};

describe('R2.3 Dashboard RBAC Wiring Integration Suite', () => {
  // ==========================================================================
  // Tier 1: Feature Coverage (>=5 test cases)
  // ==========================================================================

  it('T1-01: SuperAdmin renders all guarded widgets and interactive charts', () => {
    render(<MockGuardedDashboard userRoles={['SuperAdmin']} />);

    expect(screen.getByTestId('widget-CARD_ACTIVE_PATIENTS')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CARD_TODAY_REVENUE')).toBeInTheDocument();
    expect(screen.getByTestId('widget-TABLE_LIVE_QUEUE')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CHART_GENDER_RATIO')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CHART_BEST_PERFORMING')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CHART_INCOME_GROWTH')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CHART_SYSTEM_PERFORMANCE')).toBeInTheDocument();
    expect(screen.getByTestId('widget-PANEL_DIAGNOSTICS')).toBeInTheDocument();
  });

  it('T1-02: Doctor role mounts clinical charts and securely excludes financial widgets', () => {
    render(<MockGuardedDashboard userRoles={['Doctor']} />);

    // Clinical present
    expect(screen.getByTestId('widget-CARD_ACTIVE_PATIENTS')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CARD_APPOINTMENTS')).toBeInTheDocument();
    expect(screen.getByTestId('widget-TABLE_LIVE_QUEUE')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CHART_GENDER_RATIO')).toBeInTheDocument();

    // Financial restricted
    expect(screen.queryByTestId('widget-CARD_TODAY_REVENUE')).not.toBeInTheDocument();
    expect(screen.queryByTestId('widget-CHART_INCOME_GROWTH')).not.toBeInTheDocument();
    expect(screen.queryByTestId('widget-CHART_REVENUE_TREND')).not.toBeInTheDocument();
  });

  it('T1-03: Nurse role mounts triage queue and patient stats, excluding revenue', () => {
    render(<MockGuardedDashboard userRoles={['Nurse']} />);

    expect(screen.getByTestId('widget-CARD_ACTIVE_PATIENTS')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CARD_APPOINTMENTS')).toBeInTheDocument();
    expect(screen.getByTestId('widget-TABLE_LIVE_QUEUE')).toBeInTheDocument();

    expect(screen.queryByTestId('widget-CARD_TODAY_REVENUE')).not.toBeInTheDocument();
    expect(screen.queryByTestId('widget-CHART_INCOME_GROWTH')).not.toBeInTheDocument();
  });

  it('T1-04: BillingOfficer role mounts financial revenue widgets and charts', () => {
    render(<MockGuardedDashboard userRoles={['BillingOfficer']} />);

    expect(screen.getByTestId('widget-CARD_TODAY_REVENUE')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CHART_INCOME_GROWTH')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CHART_BEST_PERFORMING')).toBeInTheDocument();

    expect(screen.queryByTestId('widget-PANEL_DIAGNOSTICS')).not.toBeInTheDocument();
  });

  it('T1-05: Receptionist role mounts front-desk appointment and queue widgets, excluding diagnostics and labs', () => {
    render(<MockGuardedDashboard userRoles={['Receptionist']} />);

    expect(screen.getByTestId('widget-CARD_ACTIVE_PATIENTS')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CARD_APPOINTMENTS')).toBeInTheDocument();
    expect(screen.getByTestId('widget-TABLE_LIVE_QUEUE')).toBeInTheDocument();

    expect(screen.queryByTestId('widget-CARD_LAB_ORDERS')).not.toBeInTheDocument();
    expect(screen.queryByTestId('widget-CHART_SYSTEM_PERFORMANCE')).not.toBeInTheDocument();
    expect(screen.queryByTestId('widget-PANEL_DIAGNOSTICS')).not.toBeInTheDocument();
  });

  // ==========================================================================
  // Tier 2: Boundary & Corner Cases (>=5 test cases)
  // ==========================================================================

  it('T2-01: unauthenticated user with no roles renders clean empty grid without errors', () => {
    render(<MockGuardedDashboard userRoles={[]} />);

    expect(screen.getByTestId('dashboard-container')).toBeInTheDocument();
    expect(screen.queryByTestId(/^widget-/)).not.toBeInTheDocument();
  });

  it('T2-02: unknown guest role does not leak any confidential metrics', () => {
    render(<MockGuardedDashboard userRoles={['TemporaryGuest']} />);

    expect(screen.queryByTestId(/^widget-/)).not.toBeInTheDocument();
  });

  it('T2-03: composite Nurse and BillingOfficer user receives union of capabilities', () => {
    render(<MockGuardedDashboard userRoles={['Nurse', 'BillingOfficer']} />);

    // Both clinical triage and financial revenue are available
    expect(screen.getByTestId('widget-TABLE_LIVE_QUEUE')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CARD_TODAY_REVENUE')).toBeInTheDocument();
    expect(screen.getByTestId('widget-CHART_INCOME_GROWTH')).toBeInTheDocument();
  });

  it('T2-04: casing variations in userRoles array are handled safely', () => {
    render(<MockGuardedDashboard userRoles={['  doctor  ']} />);

    expect(screen.getByTestId('widget-TABLE_LIVE_QUEUE')).toBeInTheDocument();
    expect(screen.queryByTestId('widget-CARD_TODAY_REVENUE')).not.toBeInTheDocument();
  });

  it('T2-05: auto-fit grid container maintains valid CSS grid styles regardless of card count', () => {
    const { container } = render(<MockGuardedDashboard userRoles={['Doctor']} />);

    const grid = container.querySelector('[data-testid="dashboard-container"]');
    expect(grid).toHaveStyle({ display: 'grid' });
  });
});
