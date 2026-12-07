import React, { useState } from 'react';
import { DollarSign, Layers, ArrowUpRight } from 'lucide-react';

export interface TopServiceItem {
  serviceName: string;
  count?: number;
  unitsSold?: number;
  totalRevenue: number;
}

export interface TopServicesDonutChartProps {
  services: TopServiceItem[];
  onNavigate?: () => void;
}

interface ProcessedSlice {
  id: string;
  serviceName: string;
  unitsSold: number;
  totalRevenue: number;
  percentage: number;
  color: string;
  hoverColor: string;
  startAngle: number;
  endAngle: number;
}

const PALETTE = [
  { color: '#0284c7', hoverColor: '#38bdf8' }, // Ocean Azure
  { color: '#10b981', hoverColor: '#34d399' }, // Emerald
  { color: '#8b5cf6', hoverColor: '#a78bfa' }, // Vibrant Violet
  { color: '#f59e0b', hoverColor: '#fbbf24' }, // Amber
  { color: '#ec4899', hoverColor: '#f472b6' }, // Rose Pink
  { color: '#06b6d4', hoverColor: '#22d3ee' }, // Cyan Teal
  { color: '#64748b', hoverColor: '#94a3b8' }  // Slate (Other)
];

export const TopServicesDonutChart: React.FC<TopServicesDonutChartProps> = ({
  services = [],
  onNavigate
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  // Normalize incoming services
  const sanitizedServices = (services || []).map(s => ({
    serviceName: s.serviceName || 'Clinical Service',
    unitsSold: Number(s.unitsSold ?? s.count ?? 0),
    totalRevenue: Number(s.totalRevenue ?? 0)
  })).filter(s => s.totalRevenue > 0 || s.unitsSold > 0);

  // Take top 5 services, combine remainder into "Other Services"
  const MAX_MAIN_SLICES = 5;
  const topItems = sanitizedServices.slice(0, MAX_MAIN_SLICES);
  const remainderItems = sanitizedServices.slice(MAX_MAIN_SLICES);

  const combinedItems: Array<{ serviceName: string; unitsSold: number; totalRevenue: number }> = [...topItems];
  if (remainderItems.length > 0) {
    const otherRevenue = remainderItems.reduce((acc, curr) => acc + curr.totalRevenue, 0);
    const otherUnits = remainderItems.reduce((acc, curr) => acc + curr.unitsSold, 0);
    combinedItems.push({
      serviceName: `Other Services (${remainderItems.length})`,
      unitsSold: otherUnits,
      totalRevenue: otherRevenue
    });
  }

  const grandTotalRevenue = combinedItems.reduce((sum, item) => sum + item.totalRevenue, 0);
  const grandTotalUnits = combinedItems.reduce((sum, item) => sum + item.unitsSold, 0);

  // Calculate angles and percentages
  let runningAngle = 0;
  const slices: ProcessedSlice[] = combinedItems.map((item, idx) => {
    const paletteEntry = PALETTE[idx % PALETTE.length];
    const pct = grandTotalRevenue > 0 ? (item.totalRevenue / grandTotalRevenue) * 100 : 0;
    const angleSpan = grandTotalRevenue > 0 ? (item.totalRevenue / grandTotalRevenue) * 360 : 0;
    const startAngle = runningAngle;
    const endAngle = runningAngle + angleSpan;
    runningAngle = endAngle;

    return {
      id: `slice-${idx}`,
      serviceName: item.serviceName,
      unitsSold: item.unitsSold,
      totalRevenue: item.totalRevenue,
      percentage: pct,
      color: paletteEntry.color,
      hoverColor: paletteEntry.hoverColor,
      startAngle,
      endAngle
    };
  });

  // SVG Geometry Dimensions
  const size = 260;
  const cx = size / 2;
  const cy = size / 2;
  const outerRadius = 105;
  const innerRadius = 66;

  // SVG Arc generator
  const getSlicePath = (
    startDeg: number,
    endDeg: number,
    isHovered: boolean
  ) => {
    const angleDiff = Math.min(endDeg - startDeg, 359.999);
    if (angleDiff <= 0.001) return '';

    const midAngleRad = ((startDeg + endDeg) / 2 - 90) * (Math.PI / 180);
    const offset = isHovered ? 6 : 0;
    const ox = offset * Math.cos(midAngleRad);
    const oy = offset * Math.sin(midAngleRad);

    const startRad = (startDeg - 90) * (Math.PI / 180);
    const endRad = (startDeg + angleDiff - 90) * (Math.PI / 180);

    const rOut = isHovered ? outerRadius + 3 : outerRadius;
    const rIn = isHovered ? innerRadius - 2 : innerRadius;

    const x1 = cx + ox + rOut * Math.cos(startRad);
    const y1 = cy + oy + rOut * Math.sin(startRad);
    const x2 = cx + ox + rOut * Math.cos(endRad);
    const y2 = cy + oy + rOut * Math.sin(endRad);

    const x3 = cx + ox + rIn * Math.cos(endRad);
    const y3 = cy + oy + rIn * Math.sin(endRad);
    const x4 = cx + ox + rIn * Math.cos(startRad);
    const y4 = cy + oy + rIn * Math.sin(startRad);

    const largeArcFlag = angleDiff > 180 ? 1 : 0;

    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} ` +
      `A ${rOut} ${rOut} 0 ${largeArcFlag} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} ` +
      `L ${x3.toFixed(2)} ${y3.toFixed(2)} ` +
      `A ${rIn} ${rIn} 0 ${largeArcFlag} 0 ${x4.toFixed(2)} ${y4.toFixed(2)} ` +
      `Z`;
  };

  const activeSlice = hoveredIndex !== null ? slices[hoveredIndex] : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
      {/* Subtitle / context */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
        <span>Top clinical services ranked by 30-day billable revenue</span>
        <span style={{ fontWeight: 600, color: 'var(--accent-ocean)' }}>
          {grandTotalUnits.toLocaleString()} total units
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(220px, 280px) 1fr',
          gap: '20px',
          alignItems: 'center'
        }}
        className="top-services-donut-layout"
      >
        {/* SVG Donut Canvas */}
        <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <svg
            width="100%"
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            style={{ overflow: 'visible', maxWidth: `${size}px` }}
          >
            <defs>
              <filter id="serviceDonutGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="2" stdDeviation="5" floodOpacity="0.25" />
              </filter>
            </defs>

            {/* Empty state if no revenue */}
            {grandTotalRevenue === 0 ? (
              <circle
                cx={cx}
                cy={cy}
                r={(outerRadius + innerRadius) / 2}
                fill="none"
                stroke="var(--border-color)"
                strokeWidth={outerRadius - innerRadius}
                strokeDasharray="4,4"
              />
            ) : (
              slices.map((slice, idx) => {
                const isHovered = hoveredIndex === idx;
                const pathData = getSlicePath(slice.startAngle, slice.endAngle, isHovered);
                if (!pathData) return null;

                return (
                  <path
                    key={slice.id}
                    d={pathData}
                    fill={isHovered ? slice.hoverColor : slice.color}
                    filter={isHovered ? 'url(#serviceDonutGlow)' : undefined}
                    style={{
                      cursor: 'pointer',
                      transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                      opacity: hoveredIndex !== null && !isHovered ? 0.55 : 1
                    }}
                    onMouseEnter={() => setHoveredIndex(idx)}
                    onMouseLeave={() => setHoveredIndex(null)}
                    onClick={() => onNavigate?.()}
                  >
                    <title>{`${slice.serviceName}: Br ${slice.totalRevenue.toLocaleString()} (${slice.percentage.toFixed(1)}%)`}</title>
                  </path>
                );
              })
            )}

            {/* Center Hole Circle */}
            <circle
              cx={cx}
              cy={cy}
              r={innerRadius - 4}
              fill="var(--bg-card)"
              stroke="var(--border-subtle)"
              strokeWidth="1.5"
            />
          </svg>

          {/* Center HTML Content */}
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              textAlign: 'center',
              pointerEvents: 'none',
              width: `${(innerRadius - 6) * 2}px`
            }}
          >
            {activeSlice ? (
              <>
                <div
                  style={{
                    fontSize: '0.64rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: activeSlice.color,
                    letterSpacing: '0.04em',
                    marginBottom: '2px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                >
                  {activeSlice.serviceName}
                </div>
                <div
                  className="tabular-nums"
                  style={{
                    fontSize: '1.25rem',
                    fontWeight: 800,
                    lineHeight: 1.05,
                    color: 'var(--text-main)',
                    letterSpacing: '-0.02em'
                  }}
                >
                  Br {activeSlice.totalRevenue >= 1000000
                    ? `${(activeSlice.totalRevenue / 1000000).toFixed(1)}M`
                    : activeSlice.totalRevenue >= 1000
                    ? `${(activeSlice.totalRevenue / 1000).toFixed(1)}k`
                    : activeSlice.totalRevenue.toLocaleString()}
                </div>
                <div
                  style={{
                    fontSize: '0.70rem',
                    fontWeight: 700,
                    color: activeSlice.color,
                    marginTop: '2px'
                  }}
                >
                  {activeSlice.percentage.toFixed(1)}% • {activeSlice.unitsSold} units
                </div>
              </>
            ) : (
              <>
                <DollarSign size={16} color="#10b981" style={{ margin: '0 auto 2px', opacity: 0.8 }} />
                <div
                  className="tabular-nums"
                  style={{
                    fontSize: '1.35rem',
                    fontWeight: 800,
                    lineHeight: 1.05,
                    color: 'var(--text-main)',
                    letterSpacing: '-0.02em'
                  }}
                >
                  Br {grandTotalRevenue >= 1000000
                    ? `${(grandTotalRevenue / 1000000).toFixed(1)}M`
                    : grandTotalRevenue >= 1000
                    ? `${(grandTotalRevenue / 1000).toFixed(0)}k`
                    : grandTotalRevenue.toLocaleString()}
                </div>
                <div
                  style={{
                    fontSize: '0.66rem',
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                    letterSpacing: '0.02em',
                    marginTop: '3px'
                  }}
                >
                  Total Revenue
                </div>
              </>
            )}
          </div>
        </div>

        {/* Synchronized Companion Legend */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '250px', overflowY: 'auto' }}>
          {slices.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px 8px', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
              <Layers size={24} style={{ margin: '0 auto 6px', opacity: 0.4 }} />
              <div>No services recorded in the past 30 days.</div>
            </div>
          ) : (
            slices.map((slice, idx) => {
              const isHovered = hoveredIndex === idx;

              return (
                <div
                  key={slice.id}
                  onMouseEnter={() => setHoveredIndex(idx)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  onClick={() => onNavigate?.()}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    borderRadius: '10px',
                    background: isHovered ? `${slice.color}14` : 'var(--bg-subtle)',
                    border: `1px solid ${isHovered ? slice.color : 'transparent'}`,
                    cursor: 'pointer',
                    transition: 'all 0.18s ease',
                    transform: isHovered ? 'translateX(4px)' : 'none'
                  }}
                  title={`Click to view billing details for ${slice.serviceName}`}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span
                      style={{
                        width: '18px',
                        height: '18px',
                        borderRadius: '6px',
                        backgroundColor: slice.color,
                        color: '#ffffff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.64rem',
                        fontWeight: 800,
                        flexShrink: 0
                      }}
                    >
                      {idx + 1}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: '0.80rem',
                          fontWeight: 700,
                          color: 'var(--text-main)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {slice.serviceName}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                        {slice.unitsSold} units • {slice.percentage.toFixed(1)}% share
                      </div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', flexShrink: 0, paddingLeft: '8px' }}>
                    <div
                      className="tabular-nums"
                      style={{
                        fontSize: '0.88rem',
                        fontWeight: 800,
                        color: slice.color,
                        fontFamily: 'monospace'
                      }}
                    >
                      Br {slice.totalRevenue.toLocaleString()}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default TopServicesDonutChart;
