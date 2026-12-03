import React from 'react';
import type { TeamPillars } from '../types/draft';

interface RadarChartProps {
  bluePillars: TeamPillars;
  redPillars: TeamPillars;
  hasBlue: boolean;
  hasRed: boolean;
}

const AXES: { key: keyof TeamPillars; label: string; short: string }[] = [
  { key: 'frontlineSustain', label: 'Frontline / Sustain', short: 'Frontline' },
  { key: 'hardCC', label: 'Hard CC & Catch', short: 'Hard CC' },
  { key: 'dpsBalance', label: 'Burst / DPS Balance', short: 'DPS Bal.' },
  { key: 'damageSplit', label: 'Phys / Magic Split', short: 'Dmg Split' },
  { key: 'tempoScaling', label: 'Tempo / Scaling', short: 'Scaling' },
  { key: 'objectiveSiege', label: 'Objective & Siege', short: 'Obj / Siege' },
  { key: 'waveClearFarm', label: 'Wave Clear & Farm', short: 'Wave / Farm' },
  { key: 'mobilityMacro', label: 'Mobility & Macro', short: 'Mobility' },
];

export const RadarChart: React.FC<RadarChartProps> = ({
  bluePillars,
  redPillars,
  hasBlue,
  hasRed,
}) => {
  const cx = 165;
  const cy = 136;
  const radius = 84;
  const rings = [25, 50, 75, 100];

  const getPoint = (index: number, value: number) => {
    const angle = (Math.PI * 2 * index) / AXES.length - Math.PI / 2;
    const r = (value / 100) * radius;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    };
  };

  const buildPolygon = (pillars: TeamPillars) =>
    AXES.map((axis, idx) => {
      const pt = getPoint(idx, Math.max(8, pillars[axis.key]));
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    }).join(' ');

  return (
    <div className="w-full flex flex-col items-center">
      <svg
        viewBox="0 0 330 272"
        className="w-full max-w-[330px] h-auto overflow-visible"
        role="img"
        aria-label="8-Axis Team Composition & Synergy Radar Chart comparing Blue and Red Teams"
      >
        {/* Background Concentric Pentagons */}
        {rings.map((ring) => {
          const pts = AXES.map((_, idx) => {
            const p = getPoint(idx, ring);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          }).join(' ');
          return (
            <polygon
              key={ring}
              points={pts}
              fill={ring === 100 ? 'rgba(15, 23, 42, 0.55)' : 'none'}
              stroke="rgba(148, 163, 184, 0.16)"
              strokeWidth={ring === 100 ? '1.2' : '0.9'}
              strokeDasharray={ring === 50 ? '3 3' : undefined}
            />
          );
        })}

        {/* Axis Spokes */}
        {AXES.map((axis, idx) => {
          const outer = getPoint(idx, 100);
          const labelPt = getPoint(idx, 124);
          return (
            <g key={axis.key}>
              <line
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke="rgba(148, 163, 184, 0.16)"
                strokeWidth="1"
              />
              <text
                x={labelPt.x}
                y={labelPt.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-slate-300 text-[10.5px] font-semibold tracking-wide"
              >
                {axis.short}
              </text>
            </g>
          );
        })}

        {/* Red Team Polygon */}
        {hasRed && (
          <polygon
            points={buildPolygon(redPillars)}
            fill="rgba(255, 42, 95, 0.20)"
            stroke="#FF2A5F"
            strokeWidth="2"
            strokeLinejoin="round"
            className="transition-all duration-500 ease-out"
          />
        )}

        {/* Blue Team Polygon */}
        {hasBlue && (
          <polygon
            points={buildPolygon(bluePillars)}
            fill="rgba(0, 229, 255, 0.22)"
            stroke="#00E5FF"
            strokeWidth="2"
            strokeLinejoin="round"
            className="transition-all duration-500 ease-out"
          />
        )}

        {/* Vertex Dots */}
        {hasRed &&
          AXES.map((axis, idx) => {
            const p = getPoint(idx, Math.max(8, redPillars[axis.key]));
            return (
              <circle
                key={`red-${axis.key}`}
                cx={p.x}
                cy={p.y}
                r="3"
                fill="#FF2A5F"
                stroke="#0A0E17"
                strokeWidth="1.2"
              />
            );
          })}
        {hasBlue &&
          AXES.map((axis, idx) => {
            const p = getPoint(idx, Math.max(8, bluePillars[axis.key]));
            return (
              <circle
                key={`blue-${axis.key}`}
                cx={p.x}
                cy={p.y}
                r="3"
                fill="#00E5FF"
                stroke="#0A0E17"
                strokeWidth="1.2"
              />
            );
          })}
      </svg>

      {/* Compact Numeric Pillar Bars */}
      <div className="w-full space-y-2 mt-1">
        {AXES.map((axis) => {
          const bVal = hasBlue ? bluePillars[axis.key] : 0;
          const rVal = hasRed ? redPillars[axis.key] : 0;
          const diff = bVal - rVal;

          return (
            <div key={axis.key} className="text-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-mono-num font-bold text-[#00E5FF] w-8">
                  {hasBlue ? bVal : '--'}
                </span>
                <span className="text-[11px] font-medium text-slate-300 flex items-center gap-1.5">
                  {axis.label}
                  {hasBlue && hasRed && Math.abs(diff) >= 8 && (
                    <span
                      className={`text-[10px] font-mono-num px-1 rounded ${
                        diff > 0
                          ? 'bg-[#00E5FF]/15 text-[#00E5FF]'
                          : 'bg-[#FF2A5F]/15 text-[#FF2A5F]'
                      }`}
                    >
                      {diff > 0 ? `+${diff}` : diff}
                    </span>
                  )}
                </span>
                <span className="font-mono-num font-bold text-[#FF2A5F] w-8 text-right">
                  {hasRed ? rVal : '--'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 h-1.5">
                <div className="bg-slate-800/90 rounded-full overflow-hidden flex justify-end">
                  <div
                    className="h-full bg-gradient-to-l from-[#00E5FF] to-cyan-500/70 rounded-full transition-all duration-500"
                    style={{ width: `${bVal}%` }}
                  />
                </div>
                <div className="bg-slate-800/90 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#FF2A5F] to-rose-500/70 rounded-full transition-all duration-500"
                    style={{ width: `${rVal}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
