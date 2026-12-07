import React, { useState } from 'react';
import { Users, Filter } from 'lucide-react';

export interface PatientGenderDonutChartProps {
  maleCount: number;
  femaleCount: number;
  totalCount?: number;
  onNavigate?: () => void;
}

interface SliceData {
  id: string;
  label: string;
  count: number;
  percentage: number;
  color: string;
  hoverColor: string;
  startAngle: number;
  endAngle: number;
}

export const PatientGenderDonutChart: React.FC<PatientGenderDonutChartProps> = ({
  maleCount = 0,
  femaleCount = 0,
  totalCount,
  onNavigate
}) => {
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<string | null>(null);

  const safeMale = Math.max(0, maleCount || 0);
  const safeFemale = Math.max(0, femaleCount || 0);
  const calcTotal = safeMale + safeFemale;
  const effectiveTotal = Math.max(calcTotal, totalCount && totalCount > calcTotal ? totalCount : calcTotal);
  const safeOther = Math.max(0, effectiveTotal - calcTotal);

  // Raw segments data
  const rawSegments = [
    { id: 'female', label: 'Female Patients', count: safeFemale, color: '#ec4899', hoverColor: '#f472b6' },
    { id: 'male', label: 'Male Patients', count: safeMale, color: '#0284c7', hoverColor: '#38bdf8' }
  ];
  if (safeOther > 0) {
    rawSegments.push({
      id: 'other',
      label: 'Other / Unspecified',
      count: safeOther,
      color: '#8b5cf6',
      hoverColor: '#a78bfa'
    });
  }

  // Filter if user clicked a specific segment
  const displayedSegments = activeFilter
    ? rawSegments.filter(s => s.id === activeFilter)
    : rawSegments;

  const totalDisplayed = displayedSegments.reduce((sum, s) => sum + s.count, 0);

  // Compute angles for donut slices
  let currentAngle = 0;
  const slices: SliceData[] = displayedSegments.map(s => {
    const percentage = totalDisplayed > 0 ? (s.count / totalDisplayed) * 100 : 0;
    const angleSpan = totalDisplayed > 0 ? (s.count / totalDisplayed) * 360 : 0;
    const startAngle = currentAngle;
    const endAngle = currentAngle + angleSpan;
    currentAngle = endAngle;
    return {
      ...s,
      percentage,
      startAngle,
      endAngle
    };
  });

  // SVG Geometry Dimensions
  const size = 260;
  const cx = size / 2;
  const cy = size / 2;
  const outerRadius = 105;
  const innerRadius = 68;

  // Arc path generator
  const getSlicePath = (
    startDeg: number,
    endDeg: number,
    isHovered: boolean
  ) => {
    const angleDiff = Math.min(endDeg - startDeg, 359.999);
    if (angleDiff <= 0.001) return '';

    // Subtle outward expansion offset for hovered slice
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

  const activeSliceData = slices.find(s => s.id === hoveredSlice);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
      {/* Chart Top Info */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          Demographic distribution of registered active patients
        </div>
        {activeFilter && (
          <button
            type="button"
            onClick={() => setActiveFilter(null)}
            className="btn-secondary"
            style={{ fontSize: '0.72rem', padding: '2px 8px', display: 'flex', alignItems: 'center', gap: '4px' }}
          >
            <Filter size={10} /> Reset Filter
          </button>
        )}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(220px, 280px) 1fr',
          gap: '20px',
          alignItems: 'center'
        }}
        className="donut-chart-layout"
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
              <filter id="genderGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="2" stdDeviation="4" floodOpacity="0.25" />
              </filter>
            </defs>

            {/* Empty State Ring if total is 0 */}
            {totalDisplayed === 0 ? (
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
              slices.map(slice => {
                const isHovered = hoveredSlice === slice.id;
                const pathData = getSlicePath(slice.startAngle, slice.endAngle, isHovered);
                if (!pathData) return null;

                return (
                  <path
                    key={slice.id}
                    d={pathData}
                    fill={isHovered ? slice.hoverColor : slice.color}
                    filter={isHovered ? 'url(#genderGlow)' : undefined}
                    style={{
                      cursor: 'pointer',
                      transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                      opacity: hoveredSlice && !isHovered ? 0.6 : 1
                    }}
                    onMouseEnter={() => setHoveredSlice(slice.id)}
                    onMouseLeave={() => setHoveredSlice(null)}
                    onClick={() => {
                      if (onNavigate) {
                        onNavigate();
                      } else {
                        setActiveFilter(activeFilter === slice.id ? null : slice.id);
                      }
                    }}
                  />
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

          {/* Center HTML Overlay for perfect responsive typography */}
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
            {activeSliceData ? (
              <>
                <div
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: activeSliceData.color,
                    letterSpacing: '0.04em',
                    marginBottom: '2px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                >
                  {activeSliceData.label.split(' ')[0]}
                </div>
                <div
                  className="tabular-nums"
                  style={{
                    fontSize: '1.45rem',
                    fontWeight: 800,
                    lineHeight: 1,
                    color: 'var(--text-main)',
                    letterSpacing: '-0.02em'
                  }}
                >
                  {activeSliceData.count.toLocaleString()}
                </div>
                <div
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    color: activeSliceData.color,
                    marginTop: '2px'
                  }}
                >
                  {activeSliceData.percentage.toFixed(1)}%
                </div>
              </>
            ) : (
              <>
                <Users size={16} color="var(--accent-ocean)" style={{ margin: '0 auto 2px', opacity: 0.8 }} />
                <div
                  className="tabular-nums"
                  style={{
                    fontSize: '1.45rem',
                    fontWeight: 800,
                    lineHeight: 1.1,
                    color: 'var(--text-main)',
                    letterSpacing: '-0.02em'
                  }}
                >
                  {effectiveTotal.toLocaleString()}
                </div>
                <div
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                    letterSpacing: '0.02em',
                    marginTop: '2px'
                  }}
                >
                  Total Patients
                </div>
              </>
            )}
          </div>
        </div>

        {/* Companion Interactive Legend */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {slices.map(slice => {
            const isHovered = hoveredSlice === slice.id;
            const isFiltered = activeFilter === slice.id;

            return (
              <div
                key={slice.id}
                onMouseEnter={() => setHoveredSlice(slice.id)}
                onMouseLeave={() => setHoveredSlice(null)}
                onClick={() => {
                  if (onNavigate) {
                    onNavigate();
                  } else {
                    setActiveFilter(activeFilter === slice.id ? null : slice.id);
                  }
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  borderRadius: '12px',
                  background: isHovered
                    ? `${slice.color}14`
                    : isFiltered
                    ? `${slice.color}1a`
                    : 'var(--bg-subtle)',
                  border: `1px solid ${isHovered || isFiltered ? slice.color : 'transparent'}`,
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  transform: isHovered ? 'translateX(4px)' : 'none'
                }}
                title={`Click to filter or drill down into ${slice.label}`}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span
                    style={{
                      width: '12px',
                      height: '12px',
                      borderRadius: '4px',
                      backgroundColor: slice.color,
                      boxShadow: `0 0 8px ${slice.color}66`,
                      flexShrink: 0
                    }}
                  />
                  <div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-main)' }}>
                      {slice.label}
                    </div>
                    <div style={{ fontSize: '0.70rem', color: 'var(--text-muted)' }}>
                      {slice.percentage.toFixed(1)}% of total
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div className="tabular-nums" style={{ fontSize: '0.98rem', fontWeight: 800, color: slice.color }}>
                    {slice.count.toLocaleString()}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                    Patients
                  </div>
                </div>
              </div>
            );
          })}

          {/* Quick Ratio Indicator */}
          {safeMale > 0 && safeFemale > 0 && (
            <div
              style={{
                marginTop: '4px',
                padding: '8px 12px',
                borderRadius: '8px',
                background: 'rgba(2, 132, 199, 0.05)',
                border: '1px dashed var(--border-color)',
                fontSize: '0.74rem',
                color: 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <span>Gender Ratio (F:M)</span>
              <strong style={{ color: 'var(--text-main)', fontFamily: 'monospace' }}>
                {(safeFemale / safeMale).toFixed(2)} : 1
              </strong>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PatientGenderDonutChart;
