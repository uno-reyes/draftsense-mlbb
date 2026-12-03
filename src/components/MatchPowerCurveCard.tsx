import React, { useId } from 'react';
import { Activity, Clock, Sparkles } from 'lucide-react';
import type { MatchPowerCurve } from '../types/draft';

interface MatchPowerCurveCardProps {
  curve: MatchPowerCurve;
  activeTimeSec?: number;
  onSelectMinute?: (minute: number) => void;
  compact?: boolean;
}

export const MatchPowerCurveCard: React.FC<MatchPowerCurveCardProps> = ({
  curve,
  activeTimeSec,
  onSelectMinute,
  compact = false,
}) => {
  const gradId = `powerCurveGrad-${useId().replace(/:/g, '')}`;
  const w = 640;
  const h = compact ? 132 : 162;
  const padL = 36;
  const padR = 34;
  const padT = 16;
  const padB = 26;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const xForMin = (m: number) => padL + (m / 18) * innerW;
  // Map 20%..80% win prob smoothly across vertical axis
  const yForPct = (pct: number) => {
    const clamped = Math.max(20, Math.min(80, pct));
    return padT + ((80 - clamped) / 60) * innerH;
  };
  const midY = yForPct(50);

  const lineCoords = curve.points.map((p) => ({
    x: xForMin(p.minute),
    y: yForPct(p.blueWinPct),
    p,
  }));

  const linePath = lineCoords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    lineCoords.length > 0
      ? `${linePath} L ${lineCoords[lineCoords.length - 1].x.toFixed(1)} ${midY.toFixed(1)} L ${lineCoords[0].x.toFixed(1)} ${midY.toFixed(1)} Z`
      : '';

  const playheadX =
    activeTimeSec !== undefined
      ? xForMin(Math.max(0, Math.min(18, activeTimeSec / 60)))
      : null;

  const verdictBadge =
    curve.windowVerdict === 'early_snowball'
      ? { text: 'Early Snowball Window', cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/45' }
      : curve.windowVerdict === 'late_scale'
        ? { text: 'Late Scaling Curve', cls: 'bg-purple-500/15 text-purple-300 border-purple-400/45' }
        : curve.windowVerdict === 'mid_spike'
          ? { text: 'Mid-Game Spike (6–12m)', cls: 'bg-amber-500/15 text-amber-300 border-amber-400/45' }
          : { text: 'Balanced 0–18m Curve', cls: 'bg-slate-800 text-slate-300 border-slate-700' };

  return (
    <div className="hud-panel rounded-xl p-3.5 border border-slate-800/90 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#00E5FF]" />
          <h3 className="font-display text-xs sm:text-sm font-bold uppercase tracking-wider text-white">
            0:00 → 18:00 Win-Probability Power Curve
          </h3>
          {curve.usesEmpiricalGms && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-[9px] font-bold uppercase text-emerald-300">
              Live GMS Curve
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <span className={`px-2 py-0.5 rounded-md border font-bold ${verdictBadge.cls}`}>
            {verdictBadge.text}
          </span>
          <span className="font-mono-num px-1.5 py-0.5 rounded bg-[#0D1320] border border-slate-800 text-slate-300">
            0–6m <strong className={curve.earlyBluePct >= 50 ? 'text-[#00E5FF]' : 'text-[#FF2A5F]'}>{curve.earlyBluePct}%</strong>
          </span>
          <span className="font-mono-num px-1.5 py-0.5 rounded bg-[#0D1320] border border-slate-800 text-slate-300">
            6–12m <strong className={curve.midBluePct >= 50 ? 'text-[#00E5FF]' : 'text-[#FF2A5F]'}>{curve.midBluePct}%</strong>
          </span>
          <span className="font-mono-num px-1.5 py-0.5 rounded bg-[#0D1320] border border-slate-800 text-slate-300">
            12–18m <strong className={curve.lateBluePct >= 50 ? 'text-[#00E5FF]' : 'text-[#FF2A5F]'}>{curve.lateBluePct}%</strong>
          </span>
        </div>
      </div>

      {/* Interactive SVG Curve */}
      <div className="relative w-full rounded-lg bg-[#080C15] border border-slate-800/80 px-1 pt-1">
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto block select-none">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#00E5FF" stopOpacity="0.34" />
              <stop offset="50%" stopColor="#00E5FF" stopOpacity="0.06" />
              <stop offset="50%" stopColor="#FF2A5F" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#FF2A5F" stopOpacity="0.34" />
            </linearGradient>
          </defs>

          {/* Horizontal reference lines (70%, 50%, 30%) */}
          {[70, 50, 30].map((lvl) => {
            const y = yForPct(lvl);
            return (
              <g key={`ref-${lvl}`}>
                <line
                  x1={padL}
                  y1={y}
                  x2={w - padR}
                  y2={y}
                  stroke={lvl === 50 ? '#475569' : '#1E293B'}
                  strokeWidth={lvl === 50 ? '1.3' : '0.9'}
                  strokeDasharray={lvl === 50 ? '5 4' : undefined}
                />
                <text
                  x={padL - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-500 text-[9px] font-mono"
                >
                  {lvl}%
                </text>
              </g>
            );
          })}

          {/* Shaded area between curve and 50% line */}
          {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}

          {/* Primary Win-Probability Line */}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#00E5FF"
              strokeWidth="2.6"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Synced Strategy Map Playhead */}
          {playheadX !== null && (
            <g>
              <line
                x1={playheadX}
                y1={padT - 4}
                x2={playheadX}
                y2={h - padB + 2}
                stroke="#F5B700"
                strokeWidth="1.8"
                strokeDasharray="3 3"
              />
              <circle cx={playheadX} cy={padT - 3} r="3.5" fill="#F5B700" />
            </g>
          )}

          {/* Clickable Timestamp Nodes */}
          {lineCoords.map(({ x, y, p }) => {
            const isKeyObj = p.minute === 2 || p.minute === 8 || p.minute === 12 || p.minute === 18;
            const isBlueFav = p.blueWinPct >= 50;
            return (
              <g
                key={`pt-${p.minute}`}
                onClick={onSelectMinute ? () => onSelectMinute(p.minute) : undefined}
                className={onSelectMinute ? 'cursor-pointer' : undefined}
              >
                <title>
                  {`${p.label}: Blue ${p.blueWinPct}% vs Red ${p.redWinPct}%${
                    onSelectMinute ? ' (click to jump map clock)' : ''
                  }`}
                </title>
                <circle
                  cx={x}
                  cy={y}
                  r={isKeyObj ? '5' : '3.6'}
                  fill={isBlueFav ? '#00E5FF' : '#FF2A5F'}
                  stroke="#080C15"
                  strokeWidth="1.6"
                />
                {(!compact || isKeyObj || p.minute === 0) && (
                  <text
                    x={x}
                    y={h - 8}
                    textAnchor={p.minute === 0 ? 'start' : p.minute === 18 ? 'end' : 'middle'}
                    className={`text-[8.5px] font-mono ${
                      isKeyObj ? 'fill-slate-300 font-bold' : 'fill-slate-500'
                    }`}
                  >
                    {p.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Crisp 1-Line Win-Condition Macro Callout */}
      <div className="flex items-start gap-2 rounded-lg bg-[#0D1320] border border-slate-800 px-2.5 py-2 text-[11px] leading-snug text-slate-200">
        <Sparkles className="w-3.5 h-3.5 text-[#F5B700] shrink-0 mt-0.5" />
        <div className="flex-1">
          <span className="font-bold text-[#F5B700] uppercase text-[10px] tracking-wider mr-1.5">
            Win Condition:
          </span>
          {curve.macroCallout}
        </div>
        {onSelectMinute && (
          <span className="hidden sm:inline-flex items-center gap-1 text-[9.5px] text-slate-400 shrink-0">
            <Clock className="w-3 h-3" />
            Click point to scrub
          </span>
        )}
      </div>
    </div>
  );
};
