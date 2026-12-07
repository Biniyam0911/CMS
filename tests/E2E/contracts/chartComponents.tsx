import React, { useState } from 'react';

// ============================================================================
// 1. PatientGenderDonutChart Contract & Component
// ============================================================================

export interface PatientGenderDonutProps {
  maleCount: number;
  femaleCount: number;
  totalCount?: number;
  onNavigate?: () => void;
}

export const PatientGenderDonutChart: React.FC<PatientGenderDonutProps> = ({
  maleCount,
  femaleCount,
  totalCount,
  onNavigate
}) => {
  const [hoveredSegment, setHoveredSegment] = useState<'female' | 'male' | null>(null);

  const total = totalCount !== undefined ? totalCount : maleCount + femaleCount;
  const femalePct = total > 0 ? (femaleCount / total) * 100 : 0;
  const malePct = total > 0 ? (maleCount / total) * 100 : 0;

  // Donut geometry: radius = 70, circumference = 2 * PI * 70 = 439.82
  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  const femaleDash = (femalePct / 100) * circumference;
  const maleDash = (malePct / 100) * circumference;

  return (
    <div
      data-testid="gender-donut-card"
      className="glass-panel"
      style={{ padding: '16px', position: 'relative' }}
      onClick={() => onNavigate?.()}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>Patient Gender Distribution</h3>
        {onNavigate && (
          <button
            data-testid="navigate-patients-btn"
            className="btn-secondary"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate();
            }}
            style={{ fontSize: '0.75rem', padding: '4px 8px' }}
          >
            View Registry
          </button>
        )}
      </div>

      <div style={{ position: 'relative', width: '200px', height: '200px', margin: '0 auto' }}>
        <svg
          data-testid="gender-donut-chart"
          viewBox="0 0 200 200"
          width="200"
          height="200"
          style={{ transform: 'rotate(-90deg)', transformOrigin: 'center' }}
        >
          {/* Neutral Background Ring */}
          <circle
            cx="100"
            cy="100"
            r={radius}
            fill="transparent"
            stroke="#f1f5f9"
            strokeWidth="24"
          />

          {total === 0 ? (
            <circle
              data-testid="empty-gender-ring"
              cx="100"
              cy="100"
              r={radius}
              fill="transparent"
              stroke="#e2e8f0"
              strokeWidth="24"
            />
          ) : (
            <>
              {/* Female Arc (Pink) */}
              {femalePct > 0 && (
                <circle
                  data-testid="female-donut-arc"
                  cx="100"
                  cy="100"
                  r={radius}
                  fill="transparent"
                  stroke="#ec4899"
                  strokeWidth="24"
                  strokeDasharray={`${femaleDash} ${circumference}`}
                  strokeDashoffset={0}
                  onMouseEnter={() => setHoveredSegment('female')}
                  onMouseLeave={() => setHoveredSegment(null)}
                  style={{ cursor: 'pointer', transition: 'stroke-width 0.2s' }}
                />
              )}

              {/* Male Arc (Ocean Blue) */}
              {malePct > 0 && (
                <circle
                  data-testid="male-donut-arc"
                  cx="100"
                  cy="100"
                  r={radius}
                  fill="transparent"
                  stroke="#0284c7"
                  strokeWidth="24"
                  strokeDasharray={`${maleDash} ${circumference}`}
                  strokeDashoffset={-femaleDash}
                  onMouseEnter={() => setHoveredSegment('male')}
                  onMouseLeave={() => setHoveredSegment(null)}
                  style={{ cursor: 'pointer', transition: 'stroke-width 0.2s' }}
                />
              )}
            </>
          )}
        </svg>

        {/* Center Hole Summary */}
        <div
          data-testid="gender-donut-center"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none'
          }}
        >
          {total === 0 ? (
            <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>0 Patients</span>
          ) : (
            <>
              <span style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-main, #0f172a)' }}>
                {total.toLocaleString()}
              </span>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Total Patients</span>
            </>
          )}
        </div>

        {/* Interactive Hover Tooltip */}
        {hoveredSegment && (
          <div
            data-testid="gender-donut-tooltip"
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              background: 'rgba(15, 23, 42, 0.92)',
              color: '#ffffff',
              padding: '6px 10px',
              borderRadius: '8px',
              fontSize: '0.75rem',
              fontWeight: 600,
              pointerEvents: 'none',
              zIndex: 10,
              whiteSpace: 'nowrap'
            }}
          >
            {hoveredSegment === 'female'
              ? `Female: ${femaleCount.toLocaleString()} (${femalePct.toFixed(1)}%)`
              : `Male: ${maleCount.toLocaleString()} (${malePct.toFixed(1)}%)`}
          </div>
        )}
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', marginTop: '12px', fontSize: '0.8rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#ec4899', display: 'inline-block' }} />
          <span>Female: {femalePct.toFixed(1)}% ({femaleCount.toLocaleString()})</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#0284c7', display: 'inline-block' }} />
          <span>Male: {malePct.toFixed(1)}% ({maleCount.toLocaleString()})</span>
        </div>
      </div>
    </div>
  );
};


// ============================================================================
// 2. TopServicesDonutChart Contract & Component
// ============================================================================

export interface TopServiceItem {
  serviceName: string;
  count?: number;
  unitsSold?: number;
  totalRevenue: number;
}

export interface TopServicesDonutProps {
  services: TopServiceItem[];
  onNavigate?: () => void;
}

const CATEGORICAL_COLORS = [
  '#0284c7', '#10b981', '#f59e0b', '#ec4899',
  '#8b5cf6', '#06b6d4', '#14b8a6', '#f43f5e'
];

export const TopServicesDonutChart: React.FC<TopServicesDonutProps> = ({
  services,
  onNavigate
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const totalRevenue = services.reduce((acc, s) => acc + (s.totalRevenue || 0), 0);
  const radius = 70;
  const circumference = 2 * Math.PI * radius;

  // Precompute cumulative offsets for donut arcs
  let accumulatedPercent = 0;
  const slices = services.map((s, idx) => {
    const pct = totalRevenue > 0 ? (s.totalRevenue / totalRevenue) * 100 : 0;
    const dash = (pct / 100) * circumference;
    const offset = -(accumulatedPercent / 100) * circumference;
    accumulatedPercent += pct;
    const color = CATEGORICAL_COLORS[idx % CATEGORICAL_COLORS.length];
    return { ...s, pct, dash, offset, color, index: idx };
  });

  return (
    <div
      data-testid="top-services-card"
      className="glass-panel"
      style={{ padding: '16px' }}
      onClick={() => onNavigate?.()}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>Top Performing Services (30 Days)</h3>
        {onNavigate && (
          <button
            data-testid="navigate-billing-btn"
            className="btn-secondary"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate();
            }}
            style={{ fontSize: '0.75rem', padding: '4px 8px' }}
          >
            Billing Ledger
          </button>
        )}
      </div>

      {services.length === 0 || totalRevenue === 0 ? (
        <div data-testid="top-services-empty" style={{ textAlign: 'center', padding: '32px 16px', color: '#64748b' }}>
          <p>No service invoice transactions recorded in the past 30 days.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap', justifyContent: 'center' }}>
          <div style={{ position: 'relative', width: '200px', height: '200px' }}>
            <svg
              data-testid="top-services-donut"
              viewBox="0 0 200 200"
              width="200"
              height="200"
              style={{ transform: 'rotate(-90deg)', transformOrigin: 'center' }}
            >
              <circle cx="100" cy="100" r={radius} fill="transparent" stroke="#f1f5f9" strokeWidth="24" />
              {slices.map((slice) => (
                <circle
                  key={slice.index}
                  data-testid={`top-service-slice-${slice.index}`}
                  cx="100"
                  cy="100"
                  r={radius}
                  fill="transparent"
                  stroke={slice.color}
                  strokeWidth="24"
                  strokeDasharray={`${slice.dash} ${circumference}`}
                  strokeDashoffset={slice.offset}
                  onMouseEnter={() => setHoveredIndex(slice.index)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  style={{ cursor: 'pointer', transition: 'stroke-width 0.15s' }}
                />
              ))}
            </svg>

            {/* Center Summary */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none'
              }}
            >
              <span style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-main, #0f172a)' }}>
                Br {totalRevenue >= 1000000 ? `${(totalRevenue / 1000000).toFixed(1)}M` : totalRevenue.toLocaleString()}
              </span>
              <span style={{ fontSize: '0.7rem', color: '#64748b' }}>Total Revenue</span>
            </div>

            {/* Hover Tooltip */}
            {hoveredIndex !== null && slices[hoveredIndex] && (
              <div
                data-testid="top-services-tooltip"
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  background: 'rgba(15, 23, 42, 0.95)',
                  color: '#ffffff',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  pointerEvents: 'none',
                  zIndex: 10,
                  textAlign: 'center',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.2)'
                }}
              >
                <div>{slices[hoveredIndex].serviceName}</div>
                <div style={{ color: '#38bdf8', marginTop: '2px' }}>
                  Br {slices[hoveredIndex].totalRevenue.toLocaleString()} ({slices[hoveredIndex].pct.toFixed(1)}%)
                </div>
                <div style={{ color: '#94a3b8', fontSize: '0.7rem' }}>
                  {slices[hoveredIndex].unitsSold ?? slices[hoveredIndex].count ?? 0} units
                </div>
              </div>
            )}
          </div>

          {/* Legend */}
          <div data-testid="top-services-legend" style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxWidth: '220px' }}>
            {slices.map((slice) => (
              <div key={slice.index} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: slice.color, flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={slice.serviceName}>
                  {slice.serviceName}
                </span>
                <span style={{ marginLeft: 'auto', fontWeight: 600, color: '#64748b' }}>
                  {slice.pct.toFixed(0)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};


// ============================================================================
// 3. SystemPerformanceChart Contract & Component
// ============================================================================

export interface SystemPerformanceProps {
  cacheHitRatio: number;
  waitingQueueCount: number;
  pendingLabOrdersCount: number;
  todayAppointmentsCount: number;
  activeDoctorsCount: number;
}

export const SystemPerformanceChart: React.FC<SystemPerformanceProps> = ({
  cacheHitRatio,
  waitingQueueCount,
  pendingLabOrdersCount,
  todayAppointmentsCount,
  activeDoctorsCount
}) => {
  const clampedCache = Math.max(0, Math.min(100, cacheHitRatio));
  const isHealthy = clampedCache >= 90 && activeDoctorsCount > 0 && waitingQueueCount < 50;

  // Radial gauge geometry
  const radius = 45;
  const circumference = 2 * Math.PI * radius;
  const strokeDash = (clampedCache / 100) * circumference;

  return (
    <div data-testid="system-performance-chart" className="glass-panel" style={{ padding: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>System Performance & Capacity</h3>
        <span
          data-testid="system-health-badge"
          style={{
            fontSize: '0.75rem',
            padding: '3px 8px',
            borderRadius: '999px',
            fontWeight: 700,
            background: isHealthy ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
            color: isHealthy ? '#10b981' : '#ef4444',
            border: `1px solid ${isHealthy ? '#10b981' : '#ef4444'}`
          }}
        >
          {isHealthy ? 'Optimal' : 'Warning'}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px', alignItems: 'center' }}>
        {/* Radial Gauge: Cache Hit Ratio */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ position: 'relative', width: '100px', height: '100px' }}>
            <svg viewBox="0 0 100 100" width="100" height="100" style={{ transform: 'rotate(-90deg)' }}>
              <circle cx="50" cy="50" r={radius} fill="transparent" stroke="#e2e8f0" strokeWidth="10" />
              <circle
                data-testid="cache-gauge-circle"
                cx="50"
                cy="50"
                r={radius}
                fill="transparent"
                stroke={clampedCache >= 90 ? '#10b981' : '#f59e0b'}
                strokeWidth="10"
                strokeDasharray={`${strokeDash} ${circumference}`}
                strokeDashoffset={0}
                strokeLinecap="round"
              />
            </svg>
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <span data-testid="cache-hit-text" style={{ fontSize: '1.1rem', fontWeight: 800 }}>
                {clampedCache.toFixed(1)}%
              </span>
              <span style={{ fontSize: '0.65rem', color: '#64748b' }}>Cache Hit</span>
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>Memory Subsystem</div>
            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>MSSQL Buffer Cache</div>
          </div>
        </div>

        {/* Operational Metrics Breakdown */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '0.8rem' }}>
          <div data-testid="metric-waiting-queue" style={{ padding: '8px', background: 'rgba(2, 132, 199, 0.05)', borderRadius: '8px' }}>
            <div style={{ color: '#64748b', fontSize: '0.7rem' }}>Triage Queue</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#0284c7' }}>{waitingQueueCount}</div>
            <div style={{ fontSize: '0.65rem', color: '#64748b' }}>Waiting Patients</div>
          </div>

          <div data-testid="metric-pending-labs" style={{ padding: '8px', background: 'rgba(245, 158, 11, 0.05)', borderRadius: '8px' }}>
            <div style={{ color: '#64748b', fontSize: '0.7rem' }}>Pending Labs</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#f59e0b' }}>{pendingLabOrdersCount}</div>
            <div style={{ fontSize: '0.65rem', color: '#64748b' }}>LIS Test Orders</div>
          </div>

          <div data-testid="metric-today-appts" style={{ padding: '8px', background: 'rgba(16, 185, 129, 0.05)', borderRadius: '8px' }}>
            <div style={{ color: '#64748b', fontSize: '0.7rem' }}>Appointments</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#10b981' }}>{todayAppointmentsCount}</div>
            <div style={{ fontSize: '0.65rem', color: '#64748b' }}>Scheduled Today</div>
          </div>

          <div
            data-testid="metric-active-doctors"
            style={{
              padding: '8px',
              background: activeDoctorsCount > 0 ? 'rgba(99, 102, 241, 0.05)' : 'rgba(239, 68, 68, 0.1)',
              borderRadius: '8px'
            }}
          >
            <div style={{ color: '#64748b', fontSize: '0.7rem' }}>Active Doctors</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: activeDoctorsCount > 0 ? '#6366f1' : '#ef4444' }}>
              {activeDoctorsCount}
            </div>
            <div style={{ fontSize: '0.65rem', color: activeDoctorsCount > 0 ? '#64748b' : '#ef4444' }}>
              {activeDoctorsCount > 0 ? 'On Duty Live' : '0 Doctors Available'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};


// ============================================================================
// 4. IncomeGrowthLineChart Contract & Component
// ============================================================================

export interface RevenueTrendItem {
  date: string;
  revenue: number;
  invoicesCount?: number;
}

export interface IncomeGrowthLineProps {
  trend: RevenueTrendItem[];
  onNavigate?: () => void;
}

export const IncomeGrowthLineChart: React.FC<IncomeGrowthLineProps> = ({
  trend,
  onNavigate
}) => {
  const [hoveredPoint, setHoveredPoint] = useState<{ item: RevenueTrendItem; x: number; y: number } | null>(null);

  const width = 400;
  const height = 160;
  const paddingX = 24;
  const paddingY = 24;

  const validData = trend && trend.length > 0;
  const maxRevenue = validData ? Math.max(...trend.map(t => t.revenue), 1) : 1;

  // Build points
  const points = validData
    ? trend.map((item, idx) => {
        const x = trend.length > 1
          ? paddingX + (idx / (trend.length - 1)) * (width - 2 * paddingX)
          : width / 2;
        const normalized = item.revenue / maxRevenue;
        const y = (height - paddingY) - normalized * (height - 2 * paddingY);
        return { x, y, item };
      })
    : [];

  // Generate smooth cubic Bezier spline
  let splinePath = '';
  let areaPath = '';
  if (points.length === 1) {
    splinePath = `M ${points[0].x} ${points[0].y}`;
    areaPath = `M ${points[0].x} ${points[0].y} L ${points[0].x} ${height - paddingY} Z`;
  } else if (points.length > 1) {
    splinePath = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cp1x = p0.x + (p1.x - p0.x) / 2;
      const cp1y = p0.y;
      const cp2x = p0.x + (p1.x - p0.x) / 2;
      const cp2y = p1.y;
      splinePath += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    const lastX = points[points.length - 1].x;
    const firstX = points[0].x;
    const baseY = height - paddingY;
    areaPath = `${splinePath} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
  }

  return (
    <div
      data-testid="income-growth-card"
      className="glass-panel"
      style={{ padding: '16px', position: 'relative' }}
      onClick={() => onNavigate?.()}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <div>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>Recent Income Progression</h3>
          <p style={{ fontSize: '0.75rem', color: '#64748b', margin: '2px 0 0 0' }}>14-day daily revenue spline with shaded fading linear gradient</p>
        </div>
        {onNavigate && (
          <button
            data-testid="navigate-income-billing-btn"
            className="btn-secondary"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate();
            }}
            style={{ fontSize: '0.75rem', padding: '4px 8px' }}
          >
            Billing Module
          </button>
        )}
      </div>

      {!validData ? (
        <div data-testid="income-growth-empty" style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
          No revenue data recorded yet.
        </div>
      ) : (
        <div style={{ position: 'relative', width: '100%', overflow: 'hidden' }}>
          <svg
            data-testid="income-growth-line"
            viewBox={`0 0 ${width} ${height}`}
            width="100%"
            height={height}
            style={{ display: 'block', overflow: 'visible' }}
          >
            <defs>
              <linearGradient id="revenue-fading-gradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0284c7" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#0284c7" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Baseline Grid Line */}
            <line
              x1={paddingX}
              y1={height - paddingY}
              x2={width - paddingX}
              y2={height - paddingY}
              stroke="#e2e8f0"
              strokeWidth="1"
              strokeDasharray="4 4"
            />

            {/* Shaded Fading Area Fill */}
            {areaPath && (
              <path
                data-testid="income-area-fill"
                d={areaPath}
                fill="url(#revenue-fading-gradient)"
              />
            )}

            {/* Smooth Spline Stroke */}
            {splinePath && (
              <path
                data-testid="income-spline-path"
                d={splinePath}
                fill="none"
                stroke="#0284c7"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Interactive Points and Crosshair */}
            {points.map((pt, idx) => (
              <circle
                key={idx}
                data-testid={`income-point-${idx}`}
                cx={pt.x}
                cy={pt.y}
                r={hoveredPoint?.item === pt.item ? 5 : 3}
                fill={hoveredPoint?.item === pt.item ? '#0284c7' : '#ffffff'}
                stroke="#0284c7"
                strokeWidth="2"
                style={{ cursor: 'pointer', transition: 'r 0.15s' }}
                onMouseEnter={() => setHoveredPoint(pt)}
                onMouseLeave={() => setHoveredPoint(null)}
              />
            ))}

            {/* Crosshair Vertical Line */}
            {hoveredPoint && (
              <line
                data-testid="income-crosshair-line"
                x1={hoveredPoint.x}
                y1={paddingY}
                x2={hoveredPoint.x}
                y2={height - paddingY}
                stroke="#0284c7"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            )}
          </svg>

          {/* Interactive Crosshair Tooltip */}
          {hoveredPoint && (
            <div
              data-testid="income-growth-tooltip"
              style={{
                position: 'absolute',
                top: `${hoveredPoint.y - 42}px`,
                left: `${hoveredPoint.x}px`,
                transform: 'translateX(-50%)',
                background: 'rgba(15, 23, 42, 0.95)',
                color: '#ffffff',
                padding: '4px 8px',
                borderRadius: '6px',
                fontSize: '0.75rem',
                fontWeight: 600,
                pointerEvents: 'none',
                whiteSpace: 'nowrap',
                boxShadow: '0 4px 10px rgba(0,0,0,0.2)'
              }}
            >
              <div>{hoveredPoint.item.date}</div>
              <div style={{ color: '#38bdf8' }}>Br {hoveredPoint.item.revenue.toLocaleString()}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
