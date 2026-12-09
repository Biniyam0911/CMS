import React, { useState, useEffect } from 'react';
import {
  Users, Calendar, FlaskConical, ListOrdered, DollarSign,
  Clock, RefreshCw, CheckCircle2, TrendingUp, BarChart3,
  Activity, ArrowUpRight, PieChart, Award, ShieldCheck, Cpu
} from 'lucide-react';
import { DashboardWidgetGuard } from '../../components/DashboardWidgetGuard';
import { DashboardChartCard } from './components/DashboardChartCard';
import { PatientGenderDonutChart } from './components/PatientGenderDonutChart';
import { TopServicesDonutChart } from './components/TopServicesDonutChart';
import { SystemPerformanceChart } from './components/SystemPerformanceChart';
import { IncomeGrowthLineChart } from './components/IncomeGrowthLineChart';
import { ConsultationGrowthLineChart } from './components/ConsultationGrowthLineChart';

interface DashboardPageProps {
  token: string;
  onNavigateModule?: (moduleKey: string, patientId?: number) => void;
  userRoles?: string[];
}

export default function DashboardPage({ token, onNavigateModule, userRoles = [] }: DashboardPageProps) {
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth <= 768 : false);
  const [, setPermVersion] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Listen to role_permissions_changed event to re-evaluate widget visibility dynamically
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePermChange = () => setPermVersion(v => v + 1);
    window.addEventListener('role_permissions_changed', handlePermChange);
    return () => window.removeEventListener('role_permissions_changed', handlePermChange);
  }, []);

  const [metrics, setMetrics] = useState<any>({
    activePatientsCount: 0,
    malePatientsCount: 0,
    femalePatientsCount: 0,
    todayAppointmentsCount: 0,
    pendingLabOrdersCount: 0,
    waitingQueueCount: 0,
    todayRevenue: 0,
    cacheHitRatio: 100,
    activeDoctorsCount: 0,
    liveQueue: [],
    revenueTrend: [],
    topServices: [],
    patientVisitGrowth: []
  });

  const [loading, setLoading] = useState(false);

  const fetchMetrics = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/dashboard/metrics', {
        headers: {
          'Authorization': `Bearer ${token || localStorage.getItem('auth_token') || 'dummy'}`,
          'x-tenant-id': '1'
        }
      });
      const data = await res.json();
      const payload = data.data || data.Data || (data.success || data.isSuccess ? data.data : null);
      if (payload) {
        setMetrics(payload);
      }
    } catch (err) {
      console.error('Failed to fetch dashboard metrics:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMetrics();
  }, []);

  // Revenue Trend helper
  const rawRevenueTrend = metrics.revenueTrend || metrics.RevenueTrend || [];
  const revenueTrend: { date: string; revenue: number; invoicesCount?: number }[] = rawRevenueTrend.map((r: any) => ({
    date: r.date || r.Date || '',
    revenue: Number(r.revenue ?? r.Revenue ?? 0),
    invoicesCount: Number(r.invoicesCount ?? r.InvoicesCount ?? 0)
  }));

  // 30-Day Patient Visit Growth helpers
  const rawVisitGrowth = metrics.patientVisitGrowth || metrics.PatientVisitGrowth || [];
  const visitGrowth: { date: string; visitCount: number }[] = rawVisitGrowth.map((v: any) => ({
    date: v.date || v.Date || '',
    visitCount: Number(v.visitCount ?? v.VisitCount ?? v.visitsCount ?? v.VisitsCount ?? 0)
  }));
  const maxVisits = Math.max(...visitGrowth.map(v => v.visitCount), 1);
  const totalVisits30Days = visitGrowth.reduce((acc, curr) => acc + curr.visitCount, 0);

  // 30-Day Best Performing Services helpers
  const rawTopServices = metrics.topServices || metrics.TopServices || [];
  const topServices: { serviceName: string; unitsSold: number; totalRevenue: number }[] = rawTopServices.map((s: any) => ({
    serviceName: s.serviceName || s.ServiceName || 'Clinical Service',
    unitsSold: Number(s.unitsSold ?? s.UnitsSold ?? s.count ?? s.Count ?? 0),
    totalRevenue: Number(s.totalRevenue ?? s.TotalRevenue ?? 0)
  }));

  return (
    <div style={{ paddingBottom: '32px' }}>
      {/* Top Header / Action Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '24px',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div>
          <h2
            style={{
              fontSize: '1.38rem',
              fontWeight: 800,
              margin: 0,
              color: 'var(--text-main)',
              letterSpacing: '-0.025em'
            }}
          >
            Clinical & Operational Dashboard
          </h2>
          <p style={{ fontSize: '0.80rem', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
            Real-time clinic activity, demographic insights, and operational analytics
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {userRoles.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 10px',
                borderRadius: '8px',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.72rem',
                color: 'var(--text-secondary)'
              }}
            >
              <ShieldCheck size={13} color="var(--accent-ocean)" />
              <span>Roles: <strong>{userRoles.join(', ')}</strong></span>
            </div>
          )}
          <button
            onClick={fetchMetrics}
            className="btn-secondary"
            style={{ padding: '6px 14px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem' }}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh Live Metrics
          </button>
        </div>
      </div>

      {/* 1. Lively KPI Cards Grid — Auto-fitting CSS Grid collapses cleanly without whitespace gaps */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '16px',
          marginBottom: '28px'
        }}
      >
        {/* KPI 1: Active Patients */}
        <DashboardWidgetGuard widgetKey="CARD_ACTIVE_PATIENTS" userRoles={userRoles}>
          <div
            className="glass-panel"
            style={{
              borderRadius: '16px',
              padding: '18px 20px',
              cursor: 'pointer',
              transition: 'all 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
              border: '1px solid var(--border-color)',
              position: 'relative',
              overflow: 'hidden'
            }}
            onClick={() => onNavigateModule?.('patients')}
            title="Click to view Patients Registry"
          >
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: '3px',
                background: 'linear-gradient(90deg, #06b6d4, #38bdf8)'
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>Active Patients</span>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'rgba(6, 182, 212, 0.12)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#06b6d4',
                  boxShadow: '0 2px 8px rgba(6, 182, 212, 0.2)'
                }}
              >
                <Users size={18} />
              </div>
            </div>
            <div className="tabular-nums" style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.1 }}>
              {(metrics.activePatientsCount || 0).toLocaleString()}
            </div>
            <div style={{ marginTop: '8px', fontSize: '0.72rem', color: '#0284c7', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
              <span>View Registry</span>
              <ArrowUpRight size={12} />
            </div>
          </div>
        </DashboardWidgetGuard>

        {/* KPI 2: Today's Appointments */}
        <DashboardWidgetGuard widgetKey="CARD_APPOINTMENTS" userRoles={userRoles}>
          <div
            className="glass-panel"
            style={{
              borderRadius: '16px',
              padding: '18px 20px',
              cursor: 'pointer',
              transition: 'all 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
              border: '1px solid var(--border-color)',
              position: 'relative',
              overflow: 'hidden'
            }}
            onClick={() => onNavigateModule?.('appointments')}
            title="Click to view Appointments Schedule"
          >
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: '3px',
                background: 'linear-gradient(90deg, #3b82f6, #93c5fd)'
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>Today's Appts</span>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'rgba(59, 130, 246, 0.12)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#3b82f6',
                  boxShadow: '0 2px 8px rgba(59, 130, 246, 0.2)'
                }}
              >
                <Calendar size={18} />
              </div>
            </div>
            <div className="tabular-nums" style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.1 }}>
              {metrics.todayAppointmentsCount || 0}
            </div>
            <div style={{ marginTop: '8px', fontSize: '0.72rem', color: '#3b82f6', fontWeight: 600 }}>
              {metrics.activeDoctorsCount || 0} Doctors Live
            </div>
          </div>
        </DashboardWidgetGuard>

        {/* KPI 3: Pending Lab Orders */}
        <DashboardWidgetGuard widgetKey="CARD_LAB_ORDERS" userRoles={userRoles}>
          <div
            className="glass-panel"
            style={{
              borderRadius: '16px',
              padding: '18px 20px',
              cursor: 'pointer',
              transition: 'all 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
              border: '1px solid var(--border-color)',
              position: 'relative',
              overflow: 'hidden'
            }}
            onClick={() => onNavigateModule?.('laboratory')}
            title="Click to view Laboratory Worklist"
          >
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: '3px',
                background: 'linear-gradient(90deg, #f59e0b, #fde68a)'
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>Pending Labs</span>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'rgba(245, 158, 11, 0.12)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#f59e0b',
                  boxShadow: '0 2px 8px rgba(245, 158, 11, 0.2)'
                }}
              >
                <FlaskConical size={18} />
              </div>
            </div>
            <div className="tabular-nums" style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.1 }}>
              {metrics.pendingLabOrdersCount || 0}
            </div>
            <div style={{ marginTop: '8px', fontSize: '0.72rem', color: '#d97706', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
              <span>Lab Worklist</span>
              <ArrowUpRight size={12} />
            </div>
          </div>
        </DashboardWidgetGuard>

        {/* KPI 4: Today's Revenue */}
        <DashboardWidgetGuard widgetKey="CARD_TODAY_REVENUE" userRoles={userRoles}>
          <div
            className="glass-panel"
            style={{
              borderRadius: '16px',
              padding: '18px 20px',
              cursor: 'pointer',
              transition: 'all 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
              border: '1px solid var(--border-color)',
              position: 'relative',
              overflow: 'hidden'
            }}
            onClick={() => onNavigateModule?.('REPORT_SALES')}
            title="Click to view Sales Report"
          >
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: '3px',
                background: 'linear-gradient(90deg, #10b981, #6ee7b7)'
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>Today's Revenue</span>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'rgba(16, 185, 129, 0.12)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#10b981',
                  boxShadow: '0 2px 8px rgba(16, 185, 129, 0.2)'
                }}
              >
                <DollarSign size={18} />
              </div>
            </div>
            <div className="tabular-nums" style={{ fontSize: '1.65rem', fontWeight: 800, color: '#059669', lineHeight: 1.1 }}>
              Br {(metrics.todayRevenue || 0).toLocaleString()}
            </div>
            <div style={{ marginTop: '8px', fontSize: '0.72rem', color: '#059669', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
              <span>Billing Ledger</span>
              <ArrowUpRight size={12} />
            </div>
          </div>
        </DashboardWidgetGuard>
      </div>

      {/* 2. Top Analytics Section: Income Growth Shaded Line & Live Triage Queue */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(440px, 1fr))',
          gap: '24px',
          marginBottom: '28px'
        }}
      >
        {/* CHART_INCOME_GROWTH: Shaded Fading Spline Line Chart */}
        <DashboardChartCard
          widgetKey="CHART_INCOME_GROWTH"
          userRoles={userRoles}
          title="Income Growth & Revenue Progression"
          subtitle="14-day income progression with shaded fading gradient"
          icon={<TrendingUp size={20} />}
          iconColor="#10b981"
          action={{
            label: 'Billing Ledger',
            onClick: () => onNavigateModule?.('REPORT_SALES')
          }}
        >
          <IncomeGrowthLineChart
            trend={revenueTrend}
            onNavigate={() => onNavigateModule?.('REPORT_SALES')}
          />
        </DashboardChartCard>

        {/* TABLE_LIVE_QUEUE: Live Triage Queue Panel */}
        <DashboardChartCard
          widgetKey="TABLE_LIVE_QUEUE"
          userRoles={userRoles}
          title="Live Triage Queue"
          subtitle="Real-time patient intake and triage status"
          icon={<ListOrdered size={20} />}
          iconColor="#06b6d4"
          badge={
            <span className="badge badge-info" style={{ fontSize: '0.74rem' }}>
              {metrics.waitingQueueCount || 0} Waiting
            </span>
          }
          action={{
            label: 'Triage Room',
            onClick: () => onNavigateModule?.('TRIAGE')
          }}
        >
          {(metrics.liveQueue || []).length === 0 ? (
            <div style={{ textAlign: 'center', padding: '42px 16px', color: 'var(--text-muted)' }}>
              <Clock size={30} style={{ margin: '0 auto 8px', opacity: 0.4 }} />
              <div style={{ fontSize: '0.85rem' }}>No patients currently waiting in triage queue.</div>
            </div>
          ) : (
            <div className="table-responsive" style={{ maxHeight: '240px', overflowY: 'auto' }}>
              <table className="cms-table" style={{ margin: 0, width: '100%' }}>
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Patient</th>
                    <th>Service</th>
                    <th>Priority</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.liveQueue.map((q: any) => (
                    <tr key={q.id}>
                      <td style={{ fontWeight: 700, color: '#06b6d4', fontFamily: 'monospace' }}>{q.tokenNumber}</td>
                      <td style={{ fontWeight: 600 }}>{q.patientName}</td>
                      <td>{q.serviceType}</td>
                      <td>
                        <span className={q.priorityName === 'Emergency' ? 'badge badge-critical' : 'badge badge-normal'}>
                          {q.priorityName}
                        </span>
                      </td>
                      <td><span className="badge badge-warning">{q.statusName}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DashboardChartCard>
      </div>

      {/* 3. Mid Analytics Section: Interactive Donut Charts (Gender Ratio & Best Performing Services) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(440px, 1fr))',
          gap: '24px',
          marginBottom: '28px'
        }}
      >
        {/* CHART_GENDER_RATIO: Female-to-Male Patient Ratio Donut Chart */}
        <DashboardChartCard
          widgetKey="CHART_GENDER_RATIO"
          userRoles={userRoles}
          title="Patient Gender Demographics"
          subtitle="Interactive Female to Male patient distribution"
          icon={<PieChart size={20} />}
          iconColor="#ec4899"
          action={{
            label: 'Patient Registry',
            onClick: () => onNavigateModule?.('patients')
          }}
        >
          <PatientGenderDonutChart
            maleCount={metrics.malePatientsCount}
            femaleCount={metrics.femalePatientsCount}
            totalCount={metrics.activePatientsCount}
            onNavigate={() => onNavigateModule?.('patients')}
          />
        </DashboardChartCard>

        {/* CHART_BEST_PERFORMING: Top Performing Clinical Services Donut Chart */}
        <DashboardChartCard
          widgetKey="CHART_BEST_PERFORMING"
          userRoles={userRoles}
          title="Best Performing Clinical Services"
          subtitle="30-day top clinical services revenue and volume distribution"
          icon={<Award size={20} />}
          iconColor="#0284c7"
          action={{
            label: 'Cashier & Billing',
            onClick: () => onNavigateModule?.('billing')
          }}
        >
          <TopServicesDonutChart
            services={topServices}
            onNavigate={() => onNavigateModule?.('billing')}
          />
        </DashboardChartCard>
      </div>

      {/* 4. Operational & Consultation Growth Section: System Performance & Patient Visit Growth */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(440px, 1fr))',
          gap: '24px',
          marginBottom: '28px'
        }}
      >
        {/* CHART_SYSTEM_PERFORMANCE: System Performance Radial Gauge & Operational Breakdown */}
        <DashboardChartCard
          widgetKey="CHART_SYSTEM_PERFORMANCE"
          userRoles={userRoles}
          title="System Operational Performance"
          subtitle="Circular health gauge and operational telemetry breakdown"
          icon={<Cpu size={20} />}
          iconColor="#0284c7"
          badge={
            <span className="badge badge-normal" style={{ fontSize: '0.74rem' }}>
              Live Telemetry
            </span>
          }
        >
          <SystemPerformanceChart
            cacheHitRatio={metrics.cacheHitRatio}
            waitingQueueCount={metrics.waitingQueueCount}
            pendingLabOrdersCount={metrics.pendingLabOrdersCount}
            todayAppointmentsCount={metrics.todayAppointmentsCount}
            activeDoctorsCount={metrics.activeDoctorsCount}
          />
        </DashboardChartCard>

        {/* CHART_VISIT_GROWTH: 30-Day Consultation Growth Graph (Shaded Line Graph) */}
        <DashboardChartCard
          widgetKey="CHART_VISIT_GROWTH"
          userRoles={userRoles}
          title="Patient Consultation Growth (Past 30 Days)"
          subtitle={`Daily consultation volume: ${totalVisits30Days} consultations total`}
          icon={<Activity size={20} />}
          iconColor="#10b981"
          action={{
            label: 'EMR Consultations',
            onClick: () => onNavigateModule?.('REPORT_PATIENT_VISIT')
          }}
        >
          <ConsultationGrowthLineChart
            growth={visitGrowth}
            onNavigate={() => onNavigateModule?.('REPORT_PATIENT_VISIT')}
          />
        </DashboardChartCard>
      </div>

      {/* 5. Infrastructure Diagnostics Section */}
      <DashboardWidgetGuard widgetKey="PANEL_DIAGNOSTICS" userRoles={userRoles}>
        <div
          className="glass-panel"
          style={{
            borderRadius: '16px',
            padding: '22px 24px',
            border: '1px solid var(--border-color)',
            boxShadow: '0 4px 16px -2px rgba(12, 35, 56, 0.05)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <Cpu size={18} color="var(--accent-ocean)" />
            <h3 style={{ fontSize: '1.02rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Infrastructure Diagnostics
            </h3>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)',
              gap: '16px',
              fontSize: '0.85rem'
            }}
          >
            <div
              style={{
                padding: '12px 16px',
                background: 'rgba(52, 211, 153, 0.08)',
                borderRadius: '10px',
                border: '1px solid rgba(52, 211, 153, 0.2)'
              }}
            >
              <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.74rem', marginBottom: '4px' }}>
                Database Engine
              </span>
              <span style={{ color: '#059669', fontWeight: 700 }}>MSSQL Server Express (Connected)</span>
            </div>
            <div
              style={{
                padding: '12px 16px',
                background: 'rgba(52, 211, 153, 0.08)',
                borderRadius: '10px',
                border: '1px solid rgba(52, 211, 153, 0.2)'
              }}
            >
              <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.74rem', marginBottom: '4px' }}>
                Cache Subsystem
              </span>
              <span style={{ color: '#059669', fontWeight: 700 }}>Hit Ratio {metrics.cacheHitRatio}%</span>
            </div>
            <div
              style={{
                padding: '12px 16px',
                background: 'rgba(56, 189, 248, 0.08)',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.2)'
              }}
            >
              <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.74rem', marginBottom: '4px' }}>
                LIS Analyzer Feed
              </span>
              <span style={{ color: '#0284c7', fontWeight: 700 }}>TCP Port 2575 (HL7 MLLP) Listening</span>
            </div>
          </div>
        </div>
      </DashboardWidgetGuard>
    </div>
  );
}
