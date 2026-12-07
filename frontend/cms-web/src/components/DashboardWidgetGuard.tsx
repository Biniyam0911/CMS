import React from 'react';
import { DashboardWidgetKey, hasWidgetAccess } from '../utils/permissions';

interface Props {
  widgetKey: DashboardWidgetKey;
  userRoles?: string[];
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export const DashboardWidgetGuard: React.FC<Props> = ({
  widgetKey,
  userRoles = [],
  children,
  fallback = null
}) => {
  if (!hasWidgetAccess(userRoles, widgetKey)) {
    return fallback ? <>{fallback}</> : null;
  }
  return <>{children}</>;
};

export default DashboardWidgetGuard;
