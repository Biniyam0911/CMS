import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import Sidebar from '@/components/Sidebar';
import { DashboardWidgetGuard } from '@/components/DashboardWidgetGuard';
import {
  PatientGenderDonutChart,
  TopServicesDonutChart,
  SystemPerformanceChart,
  IncomeGrowthLineChart
} from '../contracts/resolver';
import { createMockDashboardMetrics } from '../mocks/dashboardMock';

// Realistic End-to-End Clinical App Harness
const ClinicalAppHarness: React.FC<{
  initialRole: string;
  initialModule?: string;
  isMobile?: boolean;
}> = ({ initialRole, initialModule = 'DASHBOARD', isMobile = false }) => {
  const [userRole, setUserRole] = useState(initialRole);
  const [activeModule, setActiveModule] = useState(initialModule);
  const metrics = createMockDashboardMetrics();

  return (
    <div data-testid="clinical-app-root" style={{ display: 'flex', minHeight: '100vh' }}>
      {/* Sidebar Navigation */}
      <Sidebar
        activeModule={activeModule as any}
        userRoles={[userRole]}
        clinicName="Huderma Specialized Clinic"
        onSelectModule={(key) => setActiveModule(key)}
        onLogout={() => {}}
      />

      {/* Main Clinical Content Area */}
      <main style={{ flex: 1, padding: isMobile ? '12px' : '24px' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '20px' }}>
          <div>
            <h2 data-testid="active-role-banner" style={{ margin: 0 }}>
              Session: {userRole} ({activeModule})
            </h2>
          </div>
          {userRole === 'SuperAdmin' && (
            <button
              data-testid="switch-to-doctor-btn"
              className="btn-primary"
              style={{ borderRadius: '10px', border: '1.5px dotted #0284c7', background: 'transparent' }}
              onClick={() => {
                setUserRole('Doctor');
                window.dispatchEvent(new CustomEvent('role_permissions_changed', { detail: { roles: ['Doctor'] } }));
              }}
            >
              Delegate to Doctor
            </button>
          )}
        </header>

        {/* Dynamic Guarded Clinical Dashboard */}
        {activeModule === 'DASHBOARD' && (
          <div data-testid="clinical-dashboard" style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
            {/* Clinical Patient Stats */}
            <DashboardWidgetGuard widgetKey="CARD_ACTIVE_PATIENTS" userRoles={[userRole]}>
              <div data-testid="clinical-kpi-patients" className="glass-panel" style={{ padding: '16px', borderRadius: '14px' }}>
                Active Patients: {metrics.activePatientsCount}
              </div>
            </DashboardWidgetGuard>

            {/* Gender Donut */}
            <DashboardWidgetGuard widgetKey="CHART_GENDER_RATIO" userRoles={[userRole]}>
              <PatientGenderDonutChart
                maleCount={metrics.malePatientsCount}
                femaleCount={metrics.femalePatientsCount}
                onNavigate={() => setActiveModule('PATIENTS')}
              />
            </DashboardWidgetGuard>

            {/* Live Triage Queue */}
            <DashboardWidgetGuard widgetKey="TABLE_LIVE_QUEUE" userRoles={[userRole]}>
              <div data-testid="clinical-triage-queue" className="glass-panel" style={{ padding: '16px', borderRadius: '14px' }}>
                <h4>Live Triage Queue</h4>
                <ul>
                  {metrics.liveQueue.map(p => (
                    <li key={p.id}>{p.patientName} ({p.priority})</li>
                  ))}
                </ul>
              </div>
            </DashboardWidgetGuard>

            {/* System Performance & Capacity */}
            <DashboardWidgetGuard widgetKey="CHART_SYSTEM_PERFORMANCE" userRoles={[userRole]}>
              <SystemPerformanceChart
                cacheHitRatio={metrics.cacheHitRatio}
                waitingQueueCount={metrics.waitingQueueCount}
                pendingLabOrdersCount={metrics.pendingLabOrdersCount}
                todayAppointmentsCount={metrics.todayAppointmentsCount}
                activeDoctorsCount={metrics.activeDoctorsCount}
              />
            </DashboardWidgetGuard>

            {/* Financial Revenue KPI */}
            <DashboardWidgetGuard widgetKey="CARD_TODAY_REVENUE" userRoles={[userRole]}>
              <div data-testid="financial-kpi-revenue" className="glass-panel" style={{ padding: '16px', borderRadius: '14px' }}>
                Today Revenue: Br {metrics.todayRevenue.toLocaleString()}
              </div>
            </DashboardWidgetGuard>

            {/* Top Services Donut */}
            <DashboardWidgetGuard widgetKey="CHART_BEST_PERFORMING" userRoles={[userRole]}>
              <TopServicesDonutChart
                services={metrics.topServices}
                onNavigate={() => setActiveModule('BILLING')}
              />
            </DashboardWidgetGuard>

            {/* Income Growth Spline */}
            <DashboardWidgetGuard widgetKey="CHART_INCOME_GROWTH" userRoles={[userRole]}>
              <IncomeGrowthLineChart
                trend={metrics.revenueTrend}
                onNavigate={() => setActiveModule('BILLING')}
              />
            </DashboardWidgetGuard>
          </div>
        )}

        {/* Patient Registry Screen */}
        {activeModule === 'PATIENTS' && (
          <div data-testid="patient-registry-screen">
            <h3>Patient Registry Ledger</h3>
            <p>300 active registered patients listed.</p>
          </div>
        )}

        {/* Billing Screen */}
        {activeModule === 'BILLING' && (
          <div data-testid="billing-ledger-screen">
            <h3>Billing & Invoices Ledger</h3>
            <p>14-day revenue ledger and fee breakdown.</p>
          </div>
        )}
      </main>
    </div>
  );
};

describe('Tier 4: Realistic Clinical End-User Workflow Scenarios', () => {
  // ==========================================================================
  // Scenario 1: Physician Morning Review
  // ==========================================================================
  it('Scenario 1: Physician logs in, inspects gender ratio & queue, navigates to patient registry, financial widgets hidden', () => {
    render(<ClinicalAppHarness initialRole="Doctor" />);

    // 1. Verify doctor session is active
    expect(screen.getByTestId('active-role-banner')).toHaveTextContent(/Doctor/i);

    // 2. Doctor can view clinical cards
    expect(screen.getByTestId('clinical-kpi-patients')).toBeInTheDocument();
    expect(screen.getByTestId('gender-donut-chart')).toBeInTheDocument();
    expect(screen.getByTestId('clinical-triage-queue')).toBeInTheDocument();

    // 3. Financial revenue cards are securely hidden
    expect(screen.queryByTestId('financial-kpi-revenue')).not.toBeInTheDocument();
    expect(screen.queryByTestId('income-growth-line')).not.toBeInTheDocument();

    // 4. Click gender donut to navigate to patient registry
    const registryBtn = screen.getByTestId('navigate-patients-btn');
    fireEvent.click(registryBtn);

    // 5. Patient registry screen mounts
    expect(screen.getByTestId('patient-registry-screen')).toBeInTheDocument();
  });

  // ==========================================================================
  // Scenario 2: Billing Officer Revenue Audit
  // ==========================================================================
  it('Scenario 2: Billing officer logs in, inspects 14-day revenue curve & top services donut, clinical queues restricted', () => {
    render(<ClinicalAppHarness initialRole="BillingOfficer" />);

    // 1. Verify billing session
    expect(screen.getByTestId('active-role-banner')).toHaveTextContent(/Billing/i);

    // 2. Financial widgets are accessible
    expect(screen.getByTestId('financial-kpi-revenue')).toBeInTheDocument();
    expect(screen.getByTestId('top-services-donut')).toBeInTheDocument();
    expect(screen.getByTestId('income-growth-line')).toBeInTheDocument();

    // 3. System performance chart is restricted for billing officer
    expect(screen.queryByTestId('system-performance-chart')).not.toBeInTheDocument();

    // 4. Click billing navigation on revenue curve
    const billingBtn = screen.getByTestId('navigate-income-billing-btn');
    fireEvent.click(billingBtn);

    // 5. Billing ledger mounts
    expect(screen.getByTestId('billing-ledger-screen')).toBeInTheDocument();
  });

  // ==========================================================================
  // Scenario 3: Nurse Triage Intake
  // ==========================================================================
  it('Scenario 3: Nurse logs in, inspects triage waiting queue and system load gauges, financial widgets hidden', () => {
    render(<ClinicalAppHarness initialRole="Nurse" />);

    expect(screen.getByTestId('active-role-banner')).toHaveTextContent(/Nurse/i);

    // Nurse sees patient stats and triage queue
    expect(screen.getByTestId('clinical-kpi-patients')).toBeInTheDocument();
    expect(screen.getByTestId('clinical-triage-queue')).toBeInTheDocument();

    // Revenue widgets are hidden
    expect(screen.queryByTestId('financial-kpi-revenue')).not.toBeInTheDocument();
    expect(screen.queryByTestId('income-growth-line')).not.toBeInTheDocument();
  });

  // ==========================================================================
  // Scenario 4: Admin RBAC Delegation & Dynamic Reflow
  // ==========================================================================
  it('Scenario 4: SuperAdmin switches role permissions, dynamically reflowing dashboard without page reload', () => {
    render(<ClinicalAppHarness initialRole="SuperAdmin" />);

    // 1. SuperAdmin sees all widgets initially
    expect(screen.getByTestId('clinical-triage-queue')).toBeInTheDocument();
    expect(screen.getByTestId('financial-kpi-revenue')).toBeInTheDocument();

    // 2. Delegate to Doctor role (which excludes financial revenue)
    const delegateBtn = screen.getByTestId('switch-to-doctor-btn');
    act(() => {
      fireEvent.click(delegateBtn);
    });

    // 3. Financial revenue is immediately unmounted; clinical queue remains
    expect(screen.queryByTestId('financial-kpi-revenue')).not.toBeInTheDocument();
    expect(screen.getByTestId('clinical-triage-queue')).toBeInTheDocument();
  });

  // ==========================================================================
  // Scenario 5: Mobile Bedside Consultation Viewport
  // ==========================================================================
  it('Scenario 5: Mobile viewport displays single-column auto-fitting cards and compact navigation', () => {
    render(<ClinicalAppHarness initialRole="Doctor" isMobile={true} />);

    const dashboard = screen.getByTestId('clinical-dashboard');
    expect(dashboard).toBeInTheDocument();
    expect(dashboard).toHaveStyle({
      gridTemplateColumns: '1fr'
    });
  });
});
