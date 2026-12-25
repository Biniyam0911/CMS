/**
 * =========================================================================================
 * HUDERMA CLINIC MANAGEMENT SYSTEM (CMS) - ROLE-BASED ACCESS CONTROL (RBAC)
 * =========================================================================================
 * DEVELOPER GUIDE:
 * 1. Role Matrix:
 *    - `DEFAULT_ROLE_PERMISSIONS` defines which `ModuleKey` screens are visible to each role.
 * 2. Overrides:
 *    - Administrators can customize role permissions via Module Management, which saves
 *      custom rules to `cms_role_permissions`.
 * 3. Adding Permissions for a New Module:
 *    - When you create a new module, add its `ModuleKey` to the roles permitted to access it
 *      in `DEFAULT_ROLE_PERMISSIONS` (e.g. SuperAdmin, Admin, Doctor).
 * =========================================================================================
 */

import { ModuleKey } from '../components/Sidebar';

export interface RolePermissionMap {
  [roleName: string]: ModuleKey[];
}

export const DEFAULT_ROLE_PERMISSIONS: RolePermissionMap = {
  SuperAdmin: [
    'DASHBOARD', 'PATIENTS', 'TRIAGE', 'EMR', 'FACIAL', 'COSMETICS', 'ANC', 'INPATIENT', 'APPOINTMENTS', 'QUEUE', 'TELEMED',
    'LAB', 'PHARMACY', 'BILLING', 'PAYROLL', 'REPORTS', 'REPORT_BUILDER',
    'REPORT_SALES', 'REPORT_COSMETICS_SALES', 'REPORT_LAB_SALES', 'REPORT_LAB_TEST_SALES', 'REPORT_PATIENT_VISIT', 'REPORT_FACIAL_PLC', 'REPORT_FACIAL_OTHER', 'REPORT_AGE_STRATIFIED', 'REPORT_SEX_STRATIFIED', 'REPORT_DOCTOR_PERFORMANCE', 'REPORT_DIAGNOSIS', 'REPORT_PROCEDURE', 'REPORT_PROCEDURE_OTHER',
    'COSMETICS_STOCK_TAB', 'COSMETICS_ITEMS_TAB', 'COSMETICS_LEDGER', 'COSMETICS_ADD_ITEM', 'COSMETICS_ITEM_MANAGE', 'COSMETICS_DELETE_ITEM', 'COSMETICS_RESTOCK', 'COSMETICS_STOCK_EDIT',
    'REPORT_MY_PATIENT_SUMMARY', 'REPORT_NURSE_ORDERS',
    'PATIENT_PORTAL', 'SERVICE_MGMT', 'USER_MGMT', 'AUDIT_LOG', 'MODULE_MGMT', 'API_MGMT',
    'SETTINGS', 'APPEARANCE', 'INTEGRATIONS', 'SMS_MESSAGING'
  ],
  Admin: [
    'DASHBOARD', 'PATIENTS', 'TRIAGE', 'EMR', 'FACIAL', 'COSMETICS', 'ANC', 'INPATIENT', 'APPOINTMENTS', 'QUEUE', 'TELEMED',
    'LAB', 'PHARMACY', 'BILLING', 'PAYROLL', 'REPORTS', 'REPORT_BUILDER',
    'REPORT_SALES', 'REPORT_COSMETICS_SALES', 'REPORT_LAB_SALES', 'REPORT_LAB_TEST_SALES', 'REPORT_PATIENT_VISIT', 'REPORT_FACIAL_PLC', 'REPORT_FACIAL_OTHER', 'REPORT_AGE_STRATIFIED', 'REPORT_SEX_STRATIFIED', 'REPORT_DOCTOR_PERFORMANCE', 'REPORT_DIAGNOSIS', 'REPORT_PROCEDURE', 'REPORT_PROCEDURE_OTHER',
    'COSMETICS_STOCK_TAB', 'COSMETICS_ITEMS_TAB', 'COSMETICS_LEDGER', 'COSMETICS_ADD_ITEM', 'COSMETICS_ITEM_MANAGE', 'COSMETICS_DELETE_ITEM', 'COSMETICS_RESTOCK', 'COSMETICS_STOCK_EDIT',
    'REPORT_MY_PATIENT_SUMMARY', 'REPORT_NURSE_ORDERS',
    'SERVICE_MGMT', 'USER_MGMT', 'AUDIT_LOG', 'SETTINGS', 'APPEARANCE', 'INTEGRATIONS', 'SMS_MESSAGING'
  ],
  Doctor: [
    'DASHBOARD', 'PATIENTS', 'TRIAGE', 'EMR', 'FACIAL', 'COSMETICS', 'ANC', 'INPATIENT', 'APPOINTMENTS', 'QUEUE', 'TELEMED',
    'LAB', 'PHARMACY', 'PAYROLL', 'REPORTS',
    'REPORT_COSMETICS_SALES', 'REPORT_LAB_SALES', 'REPORT_LAB_TEST_SALES', 'REPORT_PATIENT_VISIT', 'REPORT_FACIAL_PLC', 'REPORT_FACIAL_OTHER', 'REPORT_AGE_STRATIFIED', 'REPORT_SEX_STRATIFIED', 'REPORT_DOCTOR_PERFORMANCE', 'REPORT_DIAGNOSIS', 'REPORT_PROCEDURE', 'REPORT_PROCEDURE_OTHER',
    'REPORT_MY_PATIENT_SUMMARY', 'REPORT_NURSE_ORDERS'
  ],
  Nurse: [
    'DASHBOARD', 'PATIENTS', 'TRIAGE', 'FACIAL', 'COSMETICS', 'ANC', 'INPATIENT', 'APPOINTMENTS', 'QUEUE',
    'REPORT_NURSE_ORDERS'
  ],
  LabTechnician: [
    'DASHBOARD', 'PATIENTS', 'LAB', 'QUEUE', 'INTEGRATIONS', 'REPORT_NURSE_ORDERS'
  ],
  Pharmacist: [
    'DASHBOARD', 'PATIENTS', 'PHARMACY', 'COSMETICS', 'BILLING', 'QUEUE', 'REPORTS', 'REPORT_COSMETICS_SALES', 'REPORT_LAB_SALES', 'REPORT_LAB_TEST_SALES', 'REPORT_PATIENT_VISIT'
  ],
  BillingOfficer: [
    'DASHBOARD', 'PATIENTS', 'FACIAL', 'COSMETICS', 'BILLING', 'PAYROLL', 'QUEUE', 'REPORTS',
    'REPORT_SALES', 'REPORT_COSMETICS_SALES', 'REPORT_LAB_SALES', 'REPORT_LAB_TEST_SALES', 'REPORT_PATIENT_VISIT', 'REPORT_FACIAL_PLC', 'REPORT_FACIAL_OTHER'
  ],
  Receptionist: [
    'DASHBOARD', 'PATIENTS', 'TRIAGE', 'FACIAL', 'COSMETICS', 'APPOINTMENTS', 'QUEUE', 'BILLING', 'REPORTS',
    'REPORT_SALES', 'REPORT_COSMETICS_SALES', 'REPORT_LAB_SALES', 'REPORT_LAB_TEST_SALES', 'REPORT_PATIENT_VISIT', 'REPORT_FACIAL_PLC', 'REPORT_FACIAL_OTHER', 'REPORT_SEX_STRATIFIED'
  ],
  Radiologist: [
    'DASHBOARD', 'PATIENTS', 'EMR', 'QUEUE', 'REPORTS',
    'REPORT_DIAGNOSIS', 'REPORT_PROCEDURE', 'REPORT_PROCEDURE_OTHER'
  ],
  Pathologist: [
    'DASHBOARD', 'PATIENTS', 'LAB', 'QUEUE', 'REPORTS',
    'REPORT_DIAGNOSIS', 'REPORT_PROCEDURE', 'REPORT_PROCEDURE_OTHER'
  ]
};

export const PERMISSION_STORAGE_KEY = 'role_permissions_v1';

export function getRolePermissions(): RolePermissionMap {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(PERMISSION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return { ...DEFAULT_ROLE_PERMISSIONS, ...parsed };
      }
    }
  } catch (err) {
    console.error('Error loading role permissions from cache:', err);
  }
  return DEFAULT_ROLE_PERMISSIONS;
}

export async function initRolePermissions(): Promise<RolePermissionMap> {
  try {
    const res = await fetch('/api/v1/settings');
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        const found = json.data.find((s: any) => s.settingKey === 'RolePermissions' || s.SettingKey === 'RolePermissions');
        if (found && (found.settingValue || found.SettingValue)) {
          const remotePerms = JSON.parse(found.settingValue || found.SettingValue);
          const merged = { ...DEFAULT_ROLE_PERMISSIONS, ...remotePerms };
          localStorage.setItem(PERMISSION_STORAGE_KEY, JSON.stringify(merged));
          window.dispatchEvent(new Event('role_permissions_changed'));
          return merged;
        }
      }
    }
  } catch (err) {
    console.warn('Could not fetch role permissions from backend, using cached/default:', err);
  }
  return getRolePermissions();
}

export async function saveRolePermissions(perms: RolePermissionMap): Promise<void> {
  try {
    // 1. Save to localStorage immediately for instant local UI responsiveness
    localStorage.setItem(PERMISSION_STORAGE_KEY, JSON.stringify(perms));
    window.dispatchEvent(new Event('role_permissions_changed'));

    // 2. Persist to backend ClinicSettings table
    await fetch('/api/v1/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        settingKey: 'RolePermissions',
        settingValue: JSON.stringify(perms)
      })
    });
  } catch (err) {
    console.error('Error persisting role permissions to backend:', err);
  }
}

export function hasModuleAccess(userRoles: any = [], moduleKey: ModuleKey): boolean {
  if (!Array.isArray(userRoles) || userRoles.length === 0) return false;
  const safeRoles = userRoles.filter((r): r is string => typeof r === 'string' && r.trim().length > 0);
  if (safeRoles.length === 0) return false;
  
  // Everyone has access to change their own password
  if (moduleKey === 'CHANGE_PASSWORD') return true;

  // SuperAdmin has access to all modules
  if (safeRoles.some(r => r.trim().toLowerCase() === 'superadmin')) return true;

  const rolePerms = getRolePermissions();
  for (const rawRole of safeRoles) {
    const role = rawRole.trim();
    // Direct match or case-insensitive match among role permission keys
    const matchKey = Object.prototype.hasOwnProperty.call(rolePerms, role)
      ? role
      : Object.keys(rolePerms).find(k => k.toLowerCase() === role.toLowerCase());
    if (matchKey && Object.prototype.hasOwnProperty.call(rolePerms, matchKey)) {
      const allowed = rolePerms[matchKey];
      if (Array.isArray(allowed) && allowed.includes(moduleKey)) {
        return true;
      }
    }
  }
  return false;
}

export type DashboardWidgetKey =
  | 'CARD_ACTIVE_PATIENTS'
  | 'CARD_MALE_PATIENTS'
  | 'CARD_FEMALE_PATIENTS'
  | 'CARD_APPOINTMENTS'
  | 'CARD_LAB_ORDERS'
  | 'CARD_TODAY_REVENUE'
  | 'CHART_REVENUE_TREND'
  | 'TABLE_LIVE_QUEUE'
  | 'CHART_GENDER_RATIO'
  | 'CHART_BEST_PERFORMING'
  | 'CHART_VISIT_GROWTH'
  | 'CHART_SYSTEM_PERFORMANCE'
  | 'CHART_INCOME_GROWTH'
  | 'PANEL_DIAGNOSTICS';

export const WIDGET_REQUIRED_PERMISSIONS: Record<DashboardWidgetKey, ModuleKey[]> = {
  CARD_ACTIVE_PATIENTS: ['PATIENTS'],
  CARD_MALE_PATIENTS: ['PATIENTS'],
  CARD_FEMALE_PATIENTS: ['PATIENTS'],
  CARD_APPOINTMENTS: ['APPOINTMENTS'],
  CARD_LAB_ORDERS: ['LAB'],
  CARD_TODAY_REVENUE: ['BILLING', 'REPORT_SALES'],
  CHART_REVENUE_TREND: ['BILLING', 'REPORT_SALES'],
  TABLE_LIVE_QUEUE: ['QUEUE', 'TRIAGE'],
  CHART_GENDER_RATIO: ['PATIENTS', 'REPORT_SEX_STRATIFIED'],
  CHART_BEST_PERFORMING: ['BILLING', 'REPORT_SALES', 'REPORTS'],
  CHART_VISIT_GROWTH: ['EMR', 'REPORTS'],
  CHART_SYSTEM_PERFORMANCE: ['SETTINGS', 'MODULE_MGMT', 'AUDIT_LOG'],
  CHART_INCOME_GROWTH: ['BILLING', 'REPORT_SALES'],
  PANEL_DIAGNOSTICS: ['SETTINGS', 'API_MGMT', 'AUDIT_LOG']
};

export function hasWidgetAccess(userRoles: any = [], widgetKey: any): boolean {
  // 1. First validate widgetKey
  if (!widgetKey || typeof widgetKey !== 'string' || !Object.prototype.hasOwnProperty.call(WIDGET_REQUIRED_PERMISSIONS, widgetKey)) {
    return false;
  }

  // 2. Validate and sanitize userRoles
  if (!Array.isArray(userRoles) || userRoles.length === 0) return false;
  const safeRoles = userRoles.filter((r): r is string => typeof r === 'string' && r.trim().length > 0);
  if (safeRoles.length === 0) return false;

  // 3. SuperAdmin check (using safeRoles, strictly after validating widgetKey)
  if (safeRoles.some(r => r.trim().toLowerCase() === 'superadmin')) return true;

  // 4. Module check
  const requiredModules = WIDGET_REQUIRED_PERMISSIONS[widgetKey as DashboardWidgetKey];
  if (!Array.isArray(requiredModules)) return false;
  return requiredModules.some(modKey => hasModuleAccess(safeRoles, modKey));
}

