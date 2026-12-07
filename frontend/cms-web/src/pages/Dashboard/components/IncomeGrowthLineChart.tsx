import React, { useState, useRef } from 'react';
import { TrendingUp, DollarSign, Calendar, ArrowUpRight, ArrowDownRight, Minus } from 'lucide-react';

export interface RevenueTrendItem {
  date: string;
  revenue: number;
  invoicesCount?: number;
}

export interface IncomeGrowthLineChartProps {
  trend: RevenueTrendItem[];
  onNavigate?: () => void;
}

export const IncomeGrowthLineChart: React.FC<IncomeGrowthLineChartProps> = ({
  trend = [],
  onNavigate
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Normalize data
  const data: RevenueTrendItem[] = (trend || []).map((t: any) => ({
    date: t.date || t.Date || '',
    revenue: Number(t.revenue ?? t.Revenue ?? 0),
    invoicesCount: Number(t.invoicesCount ?? t.InvoicesCount ?? 0)
  }));

  const totalPeriodRevenue = data.reduce((sum, d) => sum + d.revenue, 0);
  const totalInvoices = data.reduce((sum, d) => sum + (d.invoicesCount || 0), 0);
  const maxRevenue = Math.max(...data.map(d => d.revenue), 1);

  // SVG Coordinate mapping
  const width = 640;
  const height = 220;
  const paddingLeft = 60;
  const paddingRight = 24;
  const paddingTop = 28;
  const paddingBottom = 42;

  const plotWidth = width - paddingLeft - paddingRight;
  const plotHeight = height - paddingTop - paddingBottom;
  const baselineY = paddingTop + plotHeight;

  // Calculate points
  const points = data.map((d, i) => {
    const x = data.length > 1
      ? paddingLeft + (i / (data.length - 1)) * plotWidth
      : paddingLeft + plotWidth / 2;
    const y = baselineY - (d.revenue / maxRevenue) * plotHeight;
    return { x, y, data: d, index: i };
  });

  // Smooth Catmull-Rom to Cubic Bezier spline generator
  const getCubicSplinePath = (pts: { x: number; y: number }[]): string => {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;

    let path = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i === 0 ? i : i - 1];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];

      // Catmull-Rom to Bezier control points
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
    const prevRev = points[activePoint.index - 1].data.revenue;
    const currRev = activePoint.data.revenue;
    if (prevRev > 0) {
      growthPct = ((currRev - prevRev) / prevRev) * 100;
    } else if (currRev > 0) {
      growthPct = 100;
    } else {
      growthPct = 0;
    }
  }

  // Format currency helpers
  const formatBirr = (val: number) => {
    if (val >= 1000000) return `${(val / 1000000).toFixed(1)}M`;
    if (val >= 1000) return `${(val / 1000).toFixed(0)}k`;
    return val.toLocaleString();
  };

  return (
    <div
      ref={containerRef}
      style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%', position: 'relative' }}
    >
      {/* Top Meta Details */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>14-Day Cumulative Income</div>
            <div
              className="tabular-nums"
              style={{ fontSize: '1.25rem', fontWeight: 800, color: '#10b981', letterSpacing: '-0.02em' }}
            >
              Br {totalPeriodRevenue.toLocaleString()}
            </div>
          </div>
          {totalInvoices > 0 && (
            <div style={{ borderLeft: '1px solid var(--border-color)', paddingLeft: '12px' }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Invoices Paid</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                {totalInvoices} bills
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span className="badge badge-normal" style={{ fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
            <TrendingUp size={12} color="#10b981" /> Shaded Trend Spline
          </span>
        </div>
      </div>

      {/* Empty State Check */}
      {data.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
          <DollarSign size={32} color="#10b981" style={{ margin: '0 auto 8px', opacity: 0.4 }} />
          <div>No income transactions logged during the selected period.</div>
        </div>
      ) : (
        <div style={{ position: 'relative', width: '100%', overflowX: 'auto' }}>
          <svg
            width="100%"
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            style={{ minWidth: '380px', overflow: 'visible', cursor: 'crosshair' }}
            onClick={() => onNavigate?.()}
          >
            <defs>
              {/* Vertical Fading Area Gradient (#10b981 fading to 0% at baseline) */}
              <linearGradient id="incomeAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.42" />
                <stop offset="45%" stopColor="#10b981" stopOpacity="0.14" />
                <stop offset="90%" stopColor="#10b981" stopOpacity="0.02" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.00" />
              </linearGradient>

              {/* Vibrant Line Stroke Gradient */}
              <linearGradient id="incomeLineGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#059669" />
                <stop offset="60%" stopColor="#10b981" />
                <stop offset="100%" stopColor="#34d399" />
              </linearGradient>

              {/* Glowing Active Dot Filter */}
              <filter id="activeDotGlow" x="-50%" y="-50%" width="200%" height="200%">
                <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#10b981" floodOpacity="0.6" />
              </filter>
            </defs>

            {/* Horizontal Gridlines & Y-Axis Labels */}
            {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
              const yVal = baselineY - pct * plotHeight;
              const revVal = pct * maxRevenue;
              return (
                <g key={idx}>
                  <line
                    x1={paddingLeft}
                    y1={yVal}
                    x2={width - paddingRight}
                    y2={yVal}
                    stroke="var(--border-color)"
                    strokeWidth="0.8"
                    strokeDasharray={pct === 0 ? undefined : '3,3'}
                    opacity={pct === 0 ? 0.7 : 0.4}
                  />
                  <text
                    x={paddingLeft - 8}
                    y={yVal + 3.5}
                    textAnchor="end"
                    fontSize="9"
                    fill="var(--text-muted)"
                    fontWeight="600"
                    fontFamily="monospace"
                  >
                    {formatBirr(revVal)}
                  </text>
                </g>
              );
            })}

            {/* Shaded Fading Area Fill */}
            {areaPath && (
              <path
                d={areaPath}
                fill="url(#incomeAreaGrad)"
                style={{ transition: 'd 0.3s ease' }}
              />
            )}

            {/* Smooth Vibrant Spline Line */}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="url(#incomeLineGrad)"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ transition: 'd 0.3s ease' }}
              />
            )}

            {/* Interactive Crosshairs & Tracking Dot */}
            {activePoint && (
              <g>
                {/* Vertical Guideline */}
                <line
                  x1={activePoint.x}
                  y1={paddingTop - 6}
                  x2={activePoint.x}
                  y2={baselineY}
                  stroke="#10b981"
                  strokeWidth="1.5"
                  strokeDasharray="3,3"
                  opacity="0.8"
                />

                {/* Pulsing Outer Halo */}
                <circle
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r="9"
                  fill="#10b981"
                  fillOpacity="0.25"
                />

                {/* Solid Foreground Dot */}
                <circle
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r="5"
                  fill="#ffffff"
                  stroke="#10b981"
                  strokeWidth="3"
                  filter="url(#activeDotGlow)"
                />
              </g>
            )}

            {/* X-Axis Date Labels & Hit Targets */}
            {points.map((p, idx) => {
              const shortDate = p.data.date ? p.data.date.slice(5) : `D${idx + 1}`;
              const sliceWidth = plotWidth / (points.length || 1);

              return (
                <g key={idx}>
                  {/* Date label: show on every 2nd or 3rd bar if dense, and on first/last */}
                  {(points.length <= 8 || idx % 2 === 0 || idx === points.length - 1) && (
                    <text
                      x={p.x}
                      y={baselineY + 16}
                      textAnchor="middle"
                      fontSize="9"
                      fill={hoveredIndex === idx ? 'var(--text-main)' : 'var(--text-muted)'}
                      fontWeight={hoveredIndex === idx ? '700' : '500'}
                    >
                      {shortDate}
                    </text>
                  )}

                  {/* Full-height Transparent Column for Smooth Mouse Detection */}
                  <rect
                    x={p.x - sliceWidth / 2}
                    y={paddingTop}
                    width={sliceWidth}
                    height={plotHeight + 20}
                    fill="transparent"
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoveredIndex(idx)}
                    onMouseLeave={() => setHoveredIndex(null)}
                  />
                </g>
              );
            })}
          </svg>

          {/* Floating Tooltip Card */}
          {activePoint && (
            <div
              style={{
                position: 'absolute',
                top: `${Math.max(10, (activePoint.y / height) * 100 - 35)}%`,
                left: `${Math.max(12, Math.min(84, (activePoint.x / width) * 100))}%`,
                transform: 'translate(-50%, -100%)',
                background: 'rgba(255, 255, 255, 0.96)',
                backdropFilter: 'blur(10px)',
                border: '1px solid #10b981',
                borderRadius: '10px',
                padding: '8px 12px',
                boxShadow: '0 8px 20px -4px rgba(16, 185, 129, 0.25)',
                pointerEvents: 'none',
                zIndex: 10,
                minWidth: '150px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '2px' }}>
                <span style={{ fontSize: '0.70rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Calendar size={10} /> {activePoint.data.date}
                </span>
                {growthPct !== null && (
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      color: growthPct >= 0 ? '#10b981' : '#f43f5e',
                      display: 'inline-flex',
                      alignItems: 'center'
                    }}
                  >
                    {growthPct > 0 ? <ArrowUpRight size={10} /> : growthPct < 0 ? <ArrowDownRight size={10} /> : <Minus size={10} />}
                    {growthPct >= 0 ? `+${growthPct.toFixed(1)}%` : `${growthPct.toFixed(1)}%`}
                  </span>
                )}
              </div>

              <div
                className="tabular-nums"
                style={{ fontSize: '1.08rem', fontWeight: 800, color: '#059669', fontFamily: 'monospace' }}
              >
                Br {activePoint.data.revenue.toLocaleString()}
              </div>

              {activePoint.data.invoicesCount !== undefined && activePoint.data.invoicesCount > 0 && (
                <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {activePoint.data.invoicesCount} {activePoint.data.invoicesCount === 1 ? 'invoice settled' : 'invoices settled'}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default IncomeGrowthLineChart;
