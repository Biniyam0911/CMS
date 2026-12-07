import React, { useState, useRef } from 'react';
import { Activity, TrendingUp, Calendar, ArrowUpRight, ArrowDownRight, Minus, Stethoscope } from 'lucide-react';

export interface ConsultationGrowthItem {
  date: string;
  visitCount: number;
}

export interface ConsultationGrowthLineChartProps {
  growth: ConsultationGrowthItem[];
  onNavigate?: () => void;
}

export const ConsultationGrowthLineChart: React.FC<ConsultationGrowthLineChartProps> = ({
  growth = [],
  onNavigate
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Normalize data
  const data: ConsultationGrowthItem[] = (growth || []).map((g: any) => ({
    date: g.date || g.Date || '',
    visitCount: Number(g.visitCount ?? g.VisitCount ?? g.visitsCount ?? g.VisitsCount ?? 0)
  }));

  const totalVisits = data.reduce((sum, d) => sum + d.visitCount, 0);
  const maxVisits = Math.max(...data.map(d => d.visitCount), 4);
  const avgVisits = data.length > 0 ? (totalVisits / data.length).toFixed(1) : '0';
  const peakDay = data.reduce((prev, curr) => (curr.visitCount > (prev?.visitCount || 0) ? curr : prev), data[0]);

  // SVG Coordinate mapping
  const width = 640;
  const height = 210;
  const paddingLeft = 46;
  const paddingRight = 24;
  const paddingTop = 26;
  const paddingBottom = 38;

  const plotWidth = width - paddingLeft - paddingRight;
  const plotHeight = height - paddingTop - paddingBottom;
  const baselineY = paddingTop + plotHeight;

  // Calculate coordinates for points
  const points = data.map((d, i) => {
    const x = data.length > 1
      ? paddingLeft + (i / (data.length - 1)) * plotWidth
      : paddingLeft + plotWidth / 2;
    const y = baselineY - (d.visitCount / maxVisits) * plotHeight;
    return { x, y, data: d, index: i };
  });

  // Catmull-Rom to Cubic Bezier smooth spline generator
  const getCubicSplinePath = (pts: { x: number; y: number }[]): string => {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;

    let path = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i === 0 ? i : i - 1];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
    }
    return path;
  };

  const linePath = getCubicSplinePath(points);
  const areaPath = points.length > 0
    ? `${linePath} L ${points[points.length - 1].x.toFixed(2)} ${baselineY} L ${points[0].x.toFixed(2)} ${baselineY} Z`
    : '';

  // Calculate day-over-day growth for hovered point
  const activePoint = hoveredIndex !== null && points[hoveredIndex] ? points[hoveredIndex] : null;
  let growthPct: number | null = null;
  if (activePoint && activePoint.index > 0) {
    const prevVisits = points[activePoint.index - 1].data.visitCount;
    const currVisits = activePoint.data.visitCount;
    if (prevVisits > 0) {
      growthPct = ((currVisits - prevVisits) / prevVisits) * 100;
    } else if (currVisits > 0) {
      growthPct = 100;
    } else {
      growthPct = 0;
    }
  }

  // Handle pointer tracking
  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!containerRef.current || points.length === 0) return;
    const svgRect = e.currentTarget.getBoundingClientRect();
    const mouseX = e.clientX - svgRect.left;
    const svgX = (mouseX / svgRect.width) * width;

    // Find nearest point along x axis
    let nearestIndex = 0;
    let minDiff = Infinity;
    points.forEach((pt, idx) => {
      const diff = Math.abs(pt.x - svgX);
      if (diff < minDiff) {
        minDiff = diff;
        nearestIndex = idx;
      }
    });

    setHoveredIndex(nearestIndex);
  };

  const handleMouseLeave = () => {
    setHoveredIndex(null);
  };

  // Format short date (e.g. "11-22" -> "Nov 22")
  const formatShortDate = (dStr: string) => {
    if (!dStr) return '';
    try {
      const parts = dStr.split('-');
      if (parts.length === 3) {
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const m = parseInt(parts[1], 10) - 1;
        const d = parseInt(parts[2], 10);
        if (m >= 0 && m < 12) return `${monthNames[m]} ${d}`;
      }
      return dStr.slice(5);
    } catch {
      return dStr;
    }
  };

  return (
    <div
      ref={containerRef}
      data-testid="consultation-growth-line"
      style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', position: 'relative' }}
    >
      {/* Top Meta Details */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 500 }}>
              30-Day Consultation Volume
            </div>
            <div
              className="tabular-nums"
              style={{ fontSize: '1.25rem', fontWeight: 800, color: '#10b981', letterSpacing: '-0.02em', lineHeight: 1.2 }}
            >
              {totalVisits.toLocaleString()} visits
            </div>
          </div>

          <div style={{ borderLeft: '1px solid var(--border-color)', paddingLeft: '14px' }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 500 }}>Daily Average</div>
            <div className="tabular-nums" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)', lineHeight: 1.2 }}>
              {avgVisits} / day
            </div>
          </div>

          {peakDay && peakDay.visitCount > 0 && (
            <div style={{ borderLeft: '1px solid var(--border-color)', paddingLeft: '14px' }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 500 }}>Peak Volume</div>
              <div className="tabular-nums" style={{ fontSize: '1.05rem', fontWeight: 700, color: '#059669', lineHeight: 1.2 }}>
                {peakDay.visitCount} visits
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            className="badge"
            style={{
              fontSize: '0.72rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px 10px',
              borderRadius: '8px',
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.25)',
              color: '#10b981',
              fontWeight: 700
            }}
          >
            <Activity size={12} /> Shaded Spline Curve
          </span>
        </div>
      </div>

      {/* Empty State Check */}
      {data.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '42px 16px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
          <Stethoscope size={30} color="#10b981" style={{ margin: '0 auto 8px', opacity: 0.4 }} />
          <div>No consultation visits logged in the past 30 days.</div>
        </div>
      ) : (
        <div style={{ position: 'relative', width: '100%', overflowX: 'auto' }}>
          <svg
            width="100%"
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            style={{ minWidth: '340px', overflow: 'visible', cursor: 'crosshair' }}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
          >
            <defs>
              {/* Shaded Fading Area Gradient */}
              <linearGradient id="consultationGrowthGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.45" />
                <stop offset="50%" stopColor="#10b981" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
              </linearGradient>

              {/* Stroke Glow Filter */}
              <filter id="consultationLineGlow" x="-10%" y="-10%" width="120%" height="130%">
                <feDropShadow dx="0" dy="4" stdDeviation="5" floodColor="#10b981" floodOpacity="0.32" />
              </filter>
            </defs>

            {/* Horizontal Grid Lines & Y-Axis Labels */}
            {[0, 0.33, 0.66, 1].map((pct, idx) => {
              const y = baselineY - pct * plotHeight;
              const val = Math.round(pct * maxVisits);
              return (
                <g key={idx}>
                  <line
                    x1={paddingLeft}
                    y1={y}
                    x2={width - paddingRight}
                    y2={y}
                    stroke="var(--border-color)"
                    strokeWidth={0.7}
                    strokeDasharray={idx === 0 ? undefined : '3,3'}
                    opacity={idx === 0 ? 0.9 : 0.6}
                  />
                  <text
                    x={paddingLeft - 8}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="9.5"
                    fill="var(--text-muted)"
                    fontFamily="var(--font-family)"
                    className="tabular-nums"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Shaded Gradient Area Under Curve */}
            {areaPath && (
              <path
                data-testid="consultation-area-fill"
                d={areaPath}
                fill="url(#consultationGrowthGradient)"
                style={{ transition: 'all 0.2s ease' }}
              />
            )}

            {/* Smooth Spline Line */}
            {linePath && (
              <path
                data-testid="consultation-spline-path"
                d={linePath}
                fill="none"
                stroke="#10b981"
                strokeWidth={2.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#consultationLineGlow)"
              />
            )}

            {/* Data Point Markers (rendered lightly across points) */}
            {points.map((pt, idx) => {
              const isHovered = hoveredIndex === idx;
              const showDot = isHovered || pt.data.visitCount === maxVisits || (idx % 6 === 0 && pt.data.visitCount > 0);
              if (!showDot) return null;
              return (
                <circle
                  key={idx}
                  data-testid={`consultation-point-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 5.5 : 3.5}
                  fill={isHovered ? '#10b981' : '#ffffff'}
                  stroke="#10b981"
                  strokeWidth={isHovered ? 2.5 : 2}
                  style={{
                    filter: isHovered ? 'drop-shadow(0 0 6px rgba(16, 185, 129, 0.8))' : 'none',
                    transition: 'r 0.15s ease'
                  }}
                />
              );
            })}

            {/* Active Crosshair Guideline & Dot */}
            {activePoint && (
              <g>
                <line
                  data-testid="consultation-crosshair-line"
                  x1={activePoint.x}
                  y1={paddingTop}
                  x2={activePoint.x}
                  y2={baselineY}
                  stroke="#10b981"
                  strokeWidth={1.2}
                  strokeDasharray="4,4"
                  opacity={0.8}
                />
                <circle
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r={7}
                  fill="rgba(16, 185, 129, 0.2)"
                />
                <circle
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r={4.5}
                  fill="#ffffff"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  style={{ filter: 'drop-shadow(0 0 6px #10b981)' }}
                />
              </g>
            )}

            {/* X-Axis Date Labels */}
            {points.map((pt, idx) => {
              const isBoundary = idx === 0 || idx === points.length - 1;
              const isKeyStep = idx % 5 === 0;
              if (!isBoundary && !isKeyStep) return null;

              const shortDate = formatShortDate(pt.data.date);
              return (
                <text
                  key={idx}
                  x={pt.x}
                  y={height - 12}
                  textAnchor="middle"
                  fontSize="9"
                  fill="var(--text-muted)"
                  fontFamily="var(--font-family)"
                >
                  {shortDate}
                </text>
              );
            })}
          </svg>

          {/* Interactive Floating Tooltip */}
          {activePoint && (
            <div
              data-testid="consultation-growth-tooltip"
              style={{
                position: 'absolute',
                top: Math.max(0, (activePoint.y / height) * 100 - 32) + '%',
                left: `clamp(10px, ${(activePoint.x / width) * 100}%, calc(100% - 190px))`,
                transform: 'translate(-50%, -100%)',
                background: 'rgba(15, 23, 42, 0.94)',
                border: '1px solid rgba(16, 185, 129, 0.45)',
                borderRadius: '10px',
                padding: '8px 12px',
                color: '#ffffff',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
                pointerEvents: 'none',
                zIndex: 20,
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
                minWidth: '150px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.68rem', color: '#94a3b8', marginBottom: '3px' }}>
                <Calendar size={11} color="#10b981" />
                <span>{activePoint.data.date || 'Consultation Date'}</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
                <div style={{ fontSize: '0.98rem', fontWeight: 800, color: '#34d399', fontFamily: 'var(--font-family)' }} className="tabular-nums">
                  {activePoint.data.visitCount} visits
                </div>

                {growthPct !== null && (
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '2px',
                      color: growthPct >= 0 ? '#34d399' : '#f43f5e'
                    }}
                  >
                    {growthPct > 0 ? <ArrowUpRight size={10} /> : growthPct < 0 ? <ArrowDownRight size={10} /> : <Minus size={10} />}
                    {growthPct >= 0 ? `+${growthPct.toFixed(1)}%` : `${growthPct.toFixed(1)}%`}
                  </span>
                )}
              </div>

              <div style={{ fontSize: '0.62rem', color: '#64748b', marginTop: '2px' }}>
                {activePoint.data.visitCount > 0 ? 'Patient Consultations Logged' : 'No consultations logged'}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ConsultationGrowthLineChart;
