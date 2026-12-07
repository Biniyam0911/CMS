/**
 * Dashboard Metrics Mock Data Factory
 * For E2E & Component Contract Testing across R1, R2, R3, and R4.
 */

export interface MockRevenueTrendItem {
  date: string;
  revenue: number;
  invoicesCount?: number;
}

export interface MockTopServiceItem {
  serviceName: string;
  unitsSold?: number;
  count?: number;
  totalRevenue: number;
}

export interface MockVisitGrowthItem {
  date: string;
  visitCount: number;
}

export interface MockDashboardMetrics {
  activePatientsCount: number;
  malePatientsCount: number;
  femalePatientsCount: number;
  todayAppointmentsCount: number;
  pendingLabOrdersCount: number;
  waitingQueueCount: number;
  todayRevenue: number;
  cacheHitRatio: number;
  activeDoctorsCount: number;
  liveQueue: Array<{
    id: number;
    patientId: number;
    patientName: string;
    mrn: string;
    tokenNumber: number;
    status: string;
    priority: string;
  }>;
  criticalAlerts: any[];
  recentActivities: any[];
  revenueTrend: MockRevenueTrendItem[];
  topServices: MockTopServiceItem[];
  patientVisitGrowth: MockVisitGrowthItem[];
}

export function createMockDashboardMetrics(
  overrides?: Partial<MockDashboardMetrics>
): MockDashboardMetrics {
  const defaultRevenueTrend: MockRevenueTrendItem[] = [
    { date: '2026-11-08', revenue: 12500, invoicesCount: 14 },
    { date: '2026-11-09', revenue: 15200, invoicesCount: 18 },
    { date: '2026-11-10', revenue: 18400, invoicesCount: 22 },
    { date: '2026-11-11', revenue: 14100, invoicesCount: 16 },
    { date: '2026-11-12', revenue: 21000, invoicesCount: 25 },
    { date: '2026-11-13', revenue: 19800, invoicesCount: 23 },
    { date: '2026-11-14', revenue: 24500, invoicesCount: 29 },
    { date: '2026-11-15', revenue: 16200, invoicesCount: 19 },
    { date: '2026-11-16', revenue: 22100, invoicesCount: 26 },
    { date: '2026-11-17', revenue: 25800, invoicesCount: 30 },
    { date: '2026-11-18', revenue: 23400, invoicesCount: 27 },
    { date: '2026-11-19', revenue: 27600, invoicesCount: 32 },
    { date: '2026-11-20', revenue: 29100, invoicesCount: 34 },
    { date: '2026-11-21', revenue: 31500, invoicesCount: 37 }
  ];

  const defaultTopServices: MockTopServiceItem[] = [
    { serviceName: 'General Consultation', unitsSold: 48, count: 48, totalRevenue: 24000 },
    { serviceName: 'Ultrasound Scan', unitsSold: 22, count: 22, totalRevenue: 22000 },
    { serviceName: 'Complete Blood Count (CBC)', unitsSold: 35, count: 35, totalRevenue: 10500 },
    { serviceName: 'Facial Laser Rejuvenation', unitsSold: 12, count: 12, totalRevenue: 18000 },
    { serviceName: 'Wound Dressing & Suturing', unitsSold: 18, count: 18, totalRevenue: 5400 },
    { serviceName: 'Antenatal Checkup', unitsSold: 26, count: 26, totalRevenue: 7800 },
    { serviceName: 'Dental Scaling & Polish', unitsSold: 15, count: 15, totalRevenue: 9000 },
    { serviceName: 'Lipid Profile Screen', unitsSold: 20, count: 20, totalRevenue: 6000 }
  ];

  const defaultVisitGrowth: MockVisitGrowthItem[] = [
    { date: '2026-11-15', visitCount: 42 },
    { date: '2026-11-16', visitCount: 49 },
    { date: '2026-11-17', visitCount: 55 },
    { date: '2026-11-18', visitCount: 51 },
    { date: '2026-11-19', visitCount: 62 },
    { date: '2026-11-20', visitCount: 68 },
    { date: '2026-11-21', visitCount: 74 }
  ];

  return {
    activePatientsCount: 300,
    malePatientsCount: 120,
    femalePatientsCount: 180,
    todayAppointmentsCount: 18,
    pendingLabOrdersCount: 6,
    waitingQueueCount: 4,
    todayRevenue: 31500,
    cacheHitRatio: 98.4,
    activeDoctorsCount: 5,
    liveQueue: [
      { id: 1, patientId: 101, patientName: 'Abebe Bikila', mrn: 'MRN-1001', tokenNumber: 1, status: 'Waiting', priority: 'Standard' },
      { id: 2, patientId: 102, patientName: 'Fatima Zahra', mrn: 'MRN-1002', tokenNumber: 2, status: 'InConsultation', priority: 'Urgent' },
      { id: 3, patientId: 103, patientName: 'Chala Tadesse', mrn: 'MRN-1003', tokenNumber: 3, status: 'Waiting', priority: 'Standard' },
      { id: 4, patientId: 104, patientName: 'Marta Hailu', mrn: 'MRN-1004', tokenNumber: 4, status: 'Waiting', priority: 'Standard' }
    ],
    criticalAlerts: [],
    recentActivities: [],
    revenueTrend: defaultRevenueTrend,
    topServices: defaultTopServices,
    patientVisitGrowth: defaultVisitGrowth,
    ...overrides
  };
}
