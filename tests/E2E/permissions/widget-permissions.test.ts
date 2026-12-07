import { describe, it, expect } from 'vitest';
import {
  DashboardWidgetKey,
  WIDGET_REQUIRED_PERMISSIONS,
  hasWidgetAccess,
  DEFAULT_ROLE_PERMISSIONS
} from '@/utils/permissions';

describe('R2.1 Role-Based Widget Permissions Matrix Suite', () => {
  const ALL_14_WIDGETS: DashboardWidgetKey[] = [
    'CARD_ACTIVE_PATIENTS',
    'CARD_MALE_PATIENTS',
    'CARD_FEMALE_PATIENTS',
    'CARD_APPOINTMENTS',
    'CARD_LAB_ORDERS',
    'CARD_TODAY_REVENUE',
    'CHART_REVENUE_TREND',
    'TABLE_LIVE_QUEUE',
    'CHART_GENDER_RATIO',
    'CHART_BEST_PERFORMING',
    'CHART_VISIT_GROWTH',
    'CHART_SYSTEM_PERFORMANCE',
    'CHART_INCOME_GROWTH',
    'PANEL_DIAGNOSTICS'
  ];

  // ==========================================================================
  // Tier 1: Feature Coverage (>=5 test cases)
  // ==========================================================================

  it('T1-01: verifies all 14 dashboard widget keys are mapped in WIDGET_REQUIRED_PERMISSIONS', () => {
    expect(Object.keys(WIDGET_REQUIRED_PERMISSIONS)).toHaveLength(14);
    ALL_14_WIDGETS.forEach((widgetKey) => {
      expect(WIDGET_REQUIRED_PERMISSIONS[widgetKey]).toBeDefined();
      expect(WIDGET_REQUIRED_PERMISSIONS[widgetKey].length).toBeGreaterThan(0);
    });
  });

  it('T1-02: SuperAdmin role receives access to all 14 dashboard widgets unconditionally', () => {
    ALL_14_WIDGETS.forEach((widgetKey) => {
      expect(hasWidgetAccess(['SuperAdmin'], widgetKey)).toBe(true);
    });
  });

  it('T1-03: Doctor role can view clinical widgets but cannot view financial revenue widgets', () => {
    // Clinical widgets permitted
    expect(hasWidgetAccess(['Doctor'], 'CARD_ACTIVE_PATIENTS')).toBe(true);
    expect(hasWidgetAccess(['Doctor'], 'CARD_APPOINTMENTS')).toBe(true);
    expect(hasWidgetAccess(['Doctor'], 'TABLE_LIVE_QUEUE')).toBe(true);
    expect(hasWidgetAccess(['Doctor'], 'CHART_GENDER_RATIO')).toBe(true);
    expect(hasWidgetAccess(['Doctor'], 'CHART_VISIT_GROWTH')).toBe(true);

    // Financial widgets forbidden
    expect(hasWidgetAccess(['Doctor'], 'CARD_TODAY_REVENUE')).toBe(false);
    expect(hasWidgetAccess(['Doctor'], 'CHART_REVENUE_TREND')).toBe(false);
    expect(hasWidgetAccess(['Doctor'], 'CHART_INCOME_GROWTH')).toBe(false);
  });

  it('T1-04: BillingOfficer role can view financial widgets but cannot view diagnostics panel', () => {
    expect(hasWidgetAccess(['BillingOfficer'], 'CARD_TODAY_REVENUE')).toBe(true);
    expect(hasWidgetAccess(['BillingOfficer'], 'CHART_REVENUE_TREND')).toBe(true);
    expect(hasWidgetAccess(['BillingOfficer'], 'CHART_INCOME_GROWTH')).toBe(true);
    expect(hasWidgetAccess(['BillingOfficer'], 'CHART_BEST_PERFORMING')).toBe(true);

    // Diagnostics / System Performance forbidden
    expect(hasWidgetAccess(['BillingOfficer'], 'PANEL_DIAGNOSTICS')).toBe(false);
  });

  it('T1-05: Receptionist role can view operational queue and appointments but not lab or diagnostics', () => {
    expect(hasWidgetAccess(['Receptionist'], 'CARD_ACTIVE_PATIENTS')).toBe(true);
    expect(hasWidgetAccess(['Receptionist'], 'CARD_APPOINTMENTS')).toBe(true);
    expect(hasWidgetAccess(['Receptionist'], 'TABLE_LIVE_QUEUE')).toBe(true);

    expect(hasWidgetAccess(['Receptionist'], 'CARD_LAB_ORDERS')).toBe(false);
    expect(hasWidgetAccess(['Receptionist'], 'CHART_SYSTEM_PERFORMANCE')).toBe(false);
    expect(hasWidgetAccess(['Receptionist'], 'PANEL_DIAGNOSTICS')).toBe(false);
  });

  // ==========================================================================
  // Tier 2: Boundary & Corner Cases (>=5 test cases)
  // ==========================================================================

  it('T2-01: empty roles array returns false for all restricted widgets', () => {
    ALL_14_WIDGETS.forEach((widgetKey) => {
      expect(hasWidgetAccess([], widgetKey)).toBe(false);
    });
  });

  it('T2-02: undefined or null roles parameter safely defaults to false without throwing', () => {
    ALL_14_WIDGETS.forEach((widgetKey) => {
      expect(hasWidgetAccess(undefined as any, widgetKey)).toBe(false);
      expect(hasWidgetAccess(null as any, widgetKey)).toBe(false);
    });
  });

  it('T2-03: unrecognized arbitrary role string returns false for all widgets', () => {
    const unknownRoles = ['GuestUser', 'TemporaryAuditor', 'ExternalConsultant'];
    ALL_14_WIDGETS.forEach((widgetKey) => {
      expect(hasWidgetAccess(unknownRoles, widgetKey)).toBe(false);
    });
  });

  it('T2-04: role names with leading/trailing whitespace and mixed casing are normalized', () => {
    expect(hasWidgetAccess(['  superadmin  '], 'CARD_TODAY_REVENUE')).toBe(true);
    expect(hasWidgetAccess(['  DOCTOR '], 'TABLE_LIVE_QUEUE')).toBe(true);
    expect(hasWidgetAccess(['  doctor '], 'CARD_TODAY_REVENUE')).toBe(false);
  });

  it('T2-05: composite multi-role user unions capabilities across roles', () => {
    // Nurse has clinical queue, BillingOfficer has revenue
    const multiRole = ['Nurse', 'BillingOfficer'];

    expect(hasWidgetAccess(multiRole, 'TABLE_LIVE_QUEUE')).toBe(true);
    expect(hasWidgetAccess(multiRole, 'CARD_TODAY_REVENUE')).toBe(true);
    expect(hasWidgetAccess(multiRole, 'CHART_INCOME_GROWTH')).toBe(true);
  });

  // ==========================================================================
  // Tier 3: Pairwise Matrix Validation
  // ==========================================================================

  it('T3-01: validates capability matrix consistency across 10 distinct CMS roles', () => {
    const TESTED_ROLES = [
      'SuperAdmin', 'Admin', 'Doctor', 'Nurse', 'LabTechnician',
      'Pharmacist', 'BillingOfficer', 'Receptionist', 'Radiologist', 'Pathologist'
    ];

    TESTED_ROLES.forEach((role) => {
      ALL_14_WIDGETS.forEach((widgetKey) => {
        const hasAccess = hasWidgetAccess([role], widgetKey);
        expect(typeof hasAccess).toBe('boolean');

        if (role === 'SuperAdmin') {
          expect(hasAccess).toBe(true);
        }
      });
    });
  });
});
