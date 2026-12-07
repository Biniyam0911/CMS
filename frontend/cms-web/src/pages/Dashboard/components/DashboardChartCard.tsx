import React from 'react';
import { DashboardWidgetGuard } from '../../../components/DashboardWidgetGuard';
import { DashboardWidgetKey } from '../../../utils/permissions';
import { ArrowUpRight } from 'lucide-react';

export interface DashboardChartCardProps {
  widgetKey: DashboardWidgetKey;
  userRoles?: string[];
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  iconColor?: string;
  iconBg?: string;
  badge?: React.ReactNode;
  action?: {
    label: string;
    onClick?: () => void;
    icon?: React.ReactNode;
  };
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
  titleExtra?: React.ReactNode;
}

export const DashboardChartCard: React.FC<DashboardChartCardProps> = ({
  widgetKey,
  userRoles = [],
  title,
  subtitle,
  icon,
  iconColor = '#0284c7',
  iconBg,
  badge,
  action,
  children,
  className = '',
  style,
  onClick,
  titleExtra
}) => {
  // Derive soft gradient squircle background from iconColor if not specified
  const computedIconBg = iconBg || `${iconColor}14`; // 8% opacity tint

  return (
    <DashboardWidgetGuard widgetKey={widgetKey} userRoles={userRoles}>
      <div
        className={`glass-panel ${className}`}
        style={{
          borderRadius: '16px',
          padding: '22px 24px',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          overflow: 'hidden',
          transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
          cursor: onClick ? 'pointer' : 'default',
          border: '1px solid var(--border-color)',
          boxShadow: '0 4px 16px -2px rgba(12, 35, 56, 0.05)',
          ...style
        }}
        onClick={onClick}
      >
        {/* Ambient Top Micro-Gradient Accent Line */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '3px',
            background: `linear-gradient(90deg, ${iconColor} 0%, ${iconColor}40 60%, transparent 100%)`
          }}
        />

        {/* Card Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: '18px',
            gap: '12px',
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {icon && (
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '12px',
                  background: computedIconBg,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: iconColor,
                  boxShadow: `0 2px 8px ${iconColor}22`,
                  flexShrink: 0
                }}
              >
                {icon}
              </div>
            )}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h3
                  style={{
                    fontSize: '1.02rem',
                    fontWeight: 800,
                    margin: 0,
                    color: 'var(--text-main)',
                    letterSpacing: '-0.02em',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  {title}
                </h3>
                {titleExtra}
              </div>
              {subtitle && (
                <p
                  style={{
                    fontSize: '0.74rem',
                    color: 'var(--text-muted)',
                    margin: '3px 0 0 0',
                    fontWeight: 500
                  }}
                >
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {/* Action or Badge on Right */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {badge && <div>{badge}</div>}
            {action && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  action.onClick?.();
                }}
                className="btn-secondary"
                style={{
                  padding: '4px 10px',
                  fontSize: '0.74rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  cursor: 'pointer'
                }}
              >
                <span>{action.label}</span>
                {action.icon || <ArrowUpRight size={12} />}
              </button>
            )}
          </div>
        </div>

        {/* Card Body */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          {children}
        </div>
      </div>
    </DashboardWidgetGuard>
  );
};

export default DashboardChartCard;
