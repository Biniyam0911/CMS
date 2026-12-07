import React, { useState } from 'react';
import { Cpu, Users, FlaskConical, Calendar, Info, CheckCircle2, AlertTriangle, ShieldCheck } from 'lucide-react';

export interface SystemPerformanceChartProps {
  cacheHitRatio: number;
  waitingQueueCount: number;
  pendingLabOrdersCount: number;
  todayAppointmentsCount: number;
  activeDoctorsCount: number;
}

interface MetricBreakdown {
  id: string;
  name: string;
  icon: React.ReactNode;
  iconColor: string;
  rawValue: string;
  score: number;
  target: string;
  status: 'optimal' | 'normal' | 'warning';
  explanation: string;
}

export const SystemPerformanceChart: React.FC<SystemPerformanceChartProps> = ({
  cacheHitRatio = 100,
  waitingQueueCount = 0,
  pendingLabOrdersCount = 0,
  todayAppointmentsCount = 0,
  activeDoctorsCount = 0
}) => {
  const [hoveredMetricId, setHoveredMetricId] = useState<string | null>(null);

  // 1. Cache Hit Performance (0-100)
  const safeCacheHit = Math.max(0, Math.min(100, Number(cacheHitRatio) || 0));
  const cacheScore = safeCacheHit >= 95 ? 100 : Math.max(20, safeCacheHit);

  // 2. Triage Queue Flow Performance (0-100)
  // Low queue waiting = higher flow efficiency
  const queueScore = Math.max(25, 100 - Math.min(65, (waitingQueueCount || 0) * 3.5));

  // 3. Lab Turnaround Readiness (0-100)
  // Low pending orders backlog = high readiness
  const labScore = Math.max(30, 100 - Math.min(65, (pendingLabOrdersCount || 0) * 4));

  // 4. Clinical Capacity Flow (0-100)
  const capacityPerDoc = activeDoctorsCount > 0 ? todayAppointmentsCount / activeDoctorsCount : todayAppointmentsCount;
  let capacityScore = 96;
  if (activeDoctorsCount > 0) {
    if (capacityPerDoc > 25) {
      capacityScore = 70; // high overload
    } else if (capacityPerDoc > 18) {
      capacityScore = 82; // moderate load
    } else {
      capacityScore = 98; // balanced capacity
    }
  } else if (todayAppointmentsCount > 0) {
    capacityScore = 65; // appointments exist with no doctor recorded on duty
  }

  // Composite Health Score (Weighted)
  const compositeScore = Math.round(
    cacheScore * 0.30 +
    queueScore * 0.25 +
    labScore * 0.25 +
    capacityScore * 0.20
  );

  const getStatus = (score: number): 'optimal' | 'normal' | 'warning' => {
    if (score >= 90) return 'optimal';
    if (score >= 75) return 'normal';
    return 'warning';
  };

  const overallStatus = getStatus(compositeScore);

  const breakdownMetrics: MetricBreakdown[] = [
    {
      id: 'cache',
      name: 'Cache Subsystem Hit Ratio',
      icon: <Cpu size={14} />,
      iconColor: '#0284c7',
      rawValue: `${safeCacheHit.toFixed(1)}%`,
      score: cacheScore,
      target: 'Target: >95%',
      status: getStatus(cacheScore),
      explanation: 'In-memory L1/L2 Redis & MemoryCache hit ratio for patient records, billing tariffs, and session state.'
    },
    {
      id: 'triage',
      name: 'Triage Queue Flow Index',
      icon: <Users size={14} />,
      iconColor: '#06b6d4',
      rawValue: `${waitingQueueCount} waiting`,
      score: queueScore,
      target: 'Target: <5 in triage',
      status: getStatus(queueScore),
      explanation: 'Measures live patient triage throughput and waiting room congestion index.'
    },
    {
      id: 'lab',
      name: 'Diagnostic Lab Readiness',
      icon: <FlaskConical size={14} />,
      iconColor: '#f59e0b',
      rawValue: `${pendingLabOrdersCount} pending`,
      score: labScore,
      target: 'Target: <8 queued',
      status: getStatus(labScore),
      explanation: 'Specimen turnaround adherence and LIS analyzer worklist processing rate.'
    },
    {
      id: 'capacity',
      name: 'Clinical Consultation Capacity',
      icon: <Calendar size={14} />,
      iconColor: '#10b981',
      rawValue: `${todayAppointmentsCount} appts / ${activeDoctorsCount} MDs`,
      score: capacityScore,
      target: 'Balanced ratio',
      status: getStatus(capacityScore),
      explanation: 'Ratio of daily booked patient appointments to active on-duty consultation physicians.'
    }
  ];

  // Radial Gauge Geometry (220-degree arc from 160 deg to 380 deg)
  const gaugeRadius = 78;
  const gaugeWidth = 200;
  const gaugeHeight = 160;
  const cx = gaugeWidth / 2;
  const cy = 100;

  // Arc angles (in radians)
  const startAngle = (150 * Math.PI) / 180;
  const endAngle = (390 * Math.PI) / 180;
  const totalArcSpan = endAngle - startAngle; // 240 degrees (4.188 rad)
  const circumference = totalArcSpan * gaugeRadius;

  // Active arc offset
  const progressRatio = Math.max(0, Math.min(1, compositeScore / 100));
  const activeLength = progressRatio * circumference;

  // Start & end points of track arc
  const startX = cx + gaugeRadius * Math.cos(startAngle);
  const startY = cy + gaugeRadius * Math.sin(startAngle);
  const endX = cx + gaugeRadius * Math.cos(endAngle);
  const endY = cy + gaugeRadius * Math.sin(endAngle);

  // SVG arc path for track
  const trackPath = `M ${startX.toFixed(2)} ${startY.toFixed(2)} ` +
    `A ${gaugeRadius} ${gaugeRadius} 0 1 1 ${endX.toFixed(2)} ${endY.toFixed(2)}`;

  const activeMetric = breakdownMetrics.find(m => m.id === hoveredMetricId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
      {/* Top Header info */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
        <span>Composite operational throughput & infrastructure health matrix</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <ShieldCheck size={14} color="#10b981" />
          <span style={{ fontWeight: 600, color: 'var(--accent-emerald)' }}>Telemetry Real-Time</span>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(210px, 240px) 1fr',
          gap: '24px',
          alignItems: 'center'
        }}
        className="system-performance-layout"
      >
        {/* Left: Circular Radial Health Gauge */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '12px',
            background: 'var(--bg-subtle)',
            borderRadius: '16px',
            border: '1px solid var(--border-subtle)',
            position: 'relative'
          }}
        >
          <svg width={gaugeWidth} height={gaugeHeight} viewBox={`0 0 ${gaugeWidth} ${gaugeHeight}`}>
            <defs>
              <linearGradient id="gaugeGradient" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0%" stopColor="#0284c7" />
                <stop offset="60%" stopColor="#14b8a6" />
                <stop offset="100%" stopColor="#10b981" />
              </linearGradient>
              <filter id="gaugeGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#10b981" floodOpacity="0.3" />
              </filter>
            </defs>

            {/* Background Track Arc */}
            <path
              d={trackPath}
              fill="none"
              stroke="var(--border-color)"
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray="4,4"
              opacity={0.7}
            />

            {/* Active Progress Arc */}
            <path
              d={trackPath}
              fill="none"
              stroke="url(#gaugeGradient)"
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={`${activeLength} ${circumference}`}
              strokeDashoffset={0}
              filter="url(#gaugeGlow)"
              style={{
                transition: 'stroke-dasharray 0.8s cubic-bezier(0.16, 1, 0.3, 1)'
              }}
            />
          </svg>

          {/* Gauge Center Overlay */}
          <div
            style={{
              position: 'absolute',
              top: '68px',
              left: '50%',
              transform: 'translateX(-50%)',
              textAlign: 'center',
              pointerEvents: 'none'
            }}
          >
            <div
              className="tabular-nums"
              style={{
                fontSize: '2rem',
                fontWeight: 800,
                color: overallStatus === 'optimal' ? '#10b981' : overallStatus === 'normal' ? '#0284c7' : '#f59e0b',
                lineHeight: 1,
                letterSpacing: '-0.03em'
              }}
            >
              {compositeScore}%
            </div>
            <div style={{ fontSize: '0.70rem', fontWeight: 600, color: 'var(--text-muted)', marginTop: '4px' }}>
              Overall Health
            </div>
          </div>

          {/* Status Badge */}
          <div style={{ marginTop: '-12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span
              className={
                overallStatus === 'optimal'
                  ? 'badge badge-normal'
                  : overallStatus === 'normal'
                  ? 'badge badge-info'
                  : 'badge badge-warning'
              }
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.72rem', padding: '3px 10px' }}
            >
              {overallStatus === 'optimal' ? (
                <>
                  <CheckCircle2 size={12} color="#10b981" /> Optimal Performance
                </>
              ) : (
                <>
                  <AlertTriangle size={12} color="#f59e0b" /> Attention Recommended
                </>
              )}
            </span>
          </div>
        </div>

        {/* Right: Operational Metric Breakdown Bars */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {breakdownMetrics.map(metric => {
            const isHovered = hoveredMetricId === metric.id;
            const barColor =
              metric.status === 'optimal'
                ? '#10b981'
                : metric.status === 'normal'
                ? '#0284c7'
                : '#f59e0b';

            return (
              <div
                key={metric.id}
                onMouseEnter={() => setHoveredMetricId(metric.id)}
                onMouseLeave={() => setHoveredMetricId(null)}
                style={{
                  padding: '9px 12px',
                  borderRadius: '10px',
                  background: isHovered ? `${metric.iconColor}14` : 'var(--bg-subtle)',
                  border: `1px solid ${isHovered ? metric.iconColor : 'transparent'}`,
                  transition: 'all 0.2s ease',
                  cursor: 'pointer'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span
                      style={{
                        color: metric.iconColor,
                        display: 'flex',
                        alignItems: 'center'
                      }}
                    >
                      {metric.icon}
                    </span>
                    <span style={{ fontSize: '0.80rem', fontWeight: 700, color: 'var(--text-main)' }}>
                      {metric.name}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                      {metric.target}
                    </span>
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 800,
                        color: barColor,
                        fontFamily: 'monospace'
                      }}
                    >
                      {metric.rawValue}
                    </span>
                  </div>
                </div>

                {/* Progress Bar */}
                <div
                  style={{
                    width: '100%',
                    height: '6px',
                    background: 'var(--border-subtle)',
                    borderRadius: '4px',
                    overflow: 'hidden',
                    position: 'relative'
                  }}
                >
                  <div
                    style={{
                      width: `${metric.score}%`,
                      height: '100%',
                      background: `linear-gradient(90deg, ${barColor}aa, ${barColor})`,
                      borderRadius: '4px',
                      transition: 'width 0.5s cubic-bezier(0.16, 1, 0.3, 1)'
                    }}
                  />
                </div>

                {/* Hover Explanation Card */}
                {isHovered && (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '0.70rem',
                      color: 'var(--text-secondary)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      animation: 'fadeIn 0.15s ease'
                    }}
                  >
                    <Info size={11} color={metric.iconColor} style={{ flexShrink: 0 }} />
                    <span>{metric.explanation}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default SystemPerformanceChart;
