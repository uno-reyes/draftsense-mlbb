import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Crosshair,
  Flame,
  Gauge,
  Scale,
  Sparkles,
  Swords,
  TrendingUp,
} from 'lucide-react';
import type {
  DraftAnalysisResult,
  MatchPowerCurve,
  TacticalReportData,
} from '../types/draft';
import { RadarChart } from './RadarChart';
import { MatchPowerCurveCard } from './MatchPowerCurveCard';

interface CenterAnalyticsProps {
  analysis: DraftAnalysisResult;
  report: TacticalReportData;
  powerCurve?: MatchPowerCurve;
}

export const CenterAnalytics: React.FC<CenterAnalyticsProps> = ({
  analysis,
  report,
  powerCurve,
}) => {
  const { blueWinProb, redWinProb, components, keyMatchups } = analysis;
  const hasAny = analysis.blueHeroCount + analysis.redHeroCount > 0;
  const [showDeepAnalytics, setShowDeepAnalytics] = useState(false);

  // SVG semicircular arc math (radius 90, arc length = pi * 90 = 282.74)
  const radius = 90;
  const semiCircumference = Math.PI * radius;
  const blueArcLength = (blueWinProb / 100) * semiCircumference;

  // Needle angle: -90deg (100% blue left) to +90deg (100% red right) -> 50% is 0deg top
  const needleAngle = ((50 - blueWinProb) / 50) * 84;

  const formatSignedDelta = (val: number) => {
    if (Math.abs(val) < 0.1) return '0.0%';
    return val > 0 ? `+${val.toFixed(1)}% Blue` : `+${Math.abs(val).toFixed(1)}% Red`;
  };

  return (
    <div className="space-y-3.5">
      {/* Win Probability Broadcast Gauge Card */}
      <div className="hud-panel rounded-xl p-4 relative overflow-hidden">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-[#00E5FF]" />
            <h2 className="font-display text-sm font-bold uppercase tracking-widest text-slate-200">
              Predicted Win Probability
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono-num font-semibold bg-slate-800/90 border border-slate-700 text-slate-300">
            <Cpu className="w-3 h-3 text-[#F5B700]" />
            Draft Lock: {analysis.confidence}%
          </span>
        </div>

        {/* Semicircular Esports Gauge */}
        <div className="relative flex flex-col items-center pt-1 pb-2">
          <svg
            viewBox="0 0 240 130"
            className="w-full max-w-[260px] h-auto"
            role="img"
            aria-label={`Win Probability Gauge: Blue ${blueWinProb}% versus Red ${redWinProb}%`}
          >
            {/* Red base track */}
            <path
              d="M 30 112 A 90 90 0 0 1 210 112"
              fill="none"
              stroke={hasAny ? '#FF2A5F' : '#1E293B'}
              strokeWidth="16"
              strokeLinecap="round"
              opacity={hasAny ? '0.88' : '1'}
            />

            {/* Blue overlay arc */}
            {hasAny && (
              <path
                d="M 30 112 A 90 90 0 0 1 210 112"
                fill="none"
                stroke="#00E5FF"
                strokeWidth="16"
                strokeLinecap="round"
                strokeDasharray={`${blueArcLength} ${semiCircumference}`}
                className="transition-all duration-500 ease-out"
                style={{
                  filter: 'drop-shadow(0 0 8px rgba(0,229,255,0.45))',
                }}
              />
            )}

            {/* Center 50% tick */}
            <line
              x1="120"
              y1="14"
              x2="120"
              y2="30"
              stroke="#94A3B8"
              strokeWidth="1.5"
              opacity="0.7"
            />

            {/* Needle pivot */}
            <g
              transform={`translate(120 112) rotate(${-needleAngle})`}
              className="transition-transform duration-500 ease-out"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="-72"
                stroke="#F8FAFC"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <circle cx="0" cy="0" r="6" fill="#121826" stroke="#F8FAFC" strokeWidth="2.5" />
            </g>

            {/* Left / Right Labels */}
            <text
              x="28"
              y="128"
              textAnchor="start"
              className="fill-[#00E5FF] text-[10px] font-bold uppercase tracking-wider"
            >
              BLUE
            </text>
            <text
              x="212"
              y="128"
              textAnchor="end"
              className="fill-[#FF2A5F] text-[10px] font-bold uppercase tracking-wider"
            >
              RED
            </text>
          </svg>

          {/* Big Scoreboard Readout */}
          <div className="w-full grid grid-cols-3 items-center mt-1 px-1">
            <div className="text-left">
              <div className="font-mono-num text-2xl sm:text-3xl font-bold text-[#00E5FF] leading-none">
                {blueWinProb.toFixed(1)}%
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-1">
                Allied Blue
              </div>
            </div>

            <div className="text-center">
              <span
                className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                  analysis.favoredSide === 'blue'
                    ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/40'
                    : analysis.favoredSide === 'red'
                      ? 'bg-[#FF2A5F]/15 text-[#FF2A5F] border-[#FF2A5F]/40'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {analysis.favoredSide === 'blue'
                  ? 'Blue Edge'
                  : analysis.favoredSide === 'red'
                    ? 'Red Edge'
                    : 'Even Match'}
              </span>
            </div>

            <div className="text-right">
              <div className="font-mono-num text-2xl sm:text-3xl font-bold text-[#FF2A5F] leading-none">
                {redWinProb.toFixed(1)}%
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-1">
                Enemy Red
              </div>
            </div>
          </div>

          {/* Linear Tug-of-War Bar with Broadcast Sheen */}
          <div className="w-full h-2.5 rounded-full bg-[#FF2A5F]/80 overflow-hidden mt-3 flex broadcast-sheen-bar shadow-inner">
            <div
              className="h-full bg-gradient-to-r from-[#00B8D4] via-[#00E5FF] to-[#67F0FF] transition-all duration-500 ease-out"
              style={{ width: `${blueWinProb}%` }}
            />
          </div>
        </div>

        {/* 4 Weighted Precision Engine Pillars (34% / 28% / 24% / 14%) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 pt-3 border-t border-slate-800/80">
          {[
            {
              label: 'Meta Strength',
              weight: '34%',
              blue: components.metaScoreBlue,
              red: components.metaScoreRed,
              delta: components.metaDeltaWeighted,
              icon: TrendingUp,
            },
            {
              label: 'Counter & Kit',
              weight: '28%',
              blue: components.counterScoreBlue,
              red: components.counterScoreRed,
              delta: components.counterDeltaWeighted,
              icon: Swords,
            },
            {
              label: 'Comp Pillars',
              weight: '24%',
              blue: components.compScoreBlue,
              red: components.compScoreRed,
              delta: components.compDeltaWeighted,
              icon: Scale,
            },
            {
              label: 'Range & Combo',
              weight: '14%',
              blue: components.combatScoreBlue ?? 50,
              red: components.combatScoreRed ?? 50,
              delta: components.combatDeltaWeighted ?? 0,
              icon: Crosshair,
            },
          ].map((item) => {
            const Icon = item.icon;
            const positiveForBlue = item.delta > 0.05;
            const positiveForRed = item.delta < -0.05;
            return (
              <div
                key={item.label}
                className="rounded-lg bg-[#0D1320]/90 border border-slate-800 p-2 text-center"
              >
                <div className="flex items-center justify-center gap-1 text-[10px] font-semibold text-slate-400">
                  <Icon className="w-3 h-3 text-[#F5B700]" />
                  <span className="truncate">{item.label}</span>
                </div>
                <div className="text-[9px] font-mono-num text-slate-500 mt-0.5">
                  Weight {item.weight}
                </div>
                <div className="flex items-center justify-center gap-1.5 mt-1 font-mono-num text-xs font-bold">
                  <span className="text-[#00E5FF]">{item.blue.toFixed(0)}</span>
                  <span className="text-slate-600">/</span>
                  <span className="text-[#FF2A5F]">{item.red.toFixed(0)}</span>
                </div>
                <div
                  className={`text-[10px] font-mono-num font-semibold mt-1 ${
                    positiveForBlue
                      ? 'text-[#10B981]'
                      : positiveForRed
                        ? 'text-[#FF2A5F]'
                        : 'text-slate-500'
                  }`}
                >
                  {formatSignedDelta(item.delta)}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Power Spike Timeline Card */}
      <div className="hud-panel rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-[#F5B700]" />
            <h3 className="font-display text-sm font-bold uppercase tracking-widest text-slate-200">
              Power Spike Timeline
            </h3>
          </div>
          <span className="text-[10px] text-slate-400">0m → 12+ mins</span>
        </div>

        <div className="space-y-2.5">
          {report.powerTimeline.map((phase) => {
            const total = Math.max(phase.blueScore + phase.redScore, 1);
            const blueShare = Math.round((phase.blueScore / total) * 100);
            return (
              <div
                key={phase.phase}
                className="rounded-lg bg-[#0D1320]/85 border border-slate-800/90 p-2.5"
              >
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-100">{phase.label}</span>
                    <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                      {phase.timeWindow}
                    </span>
                  </div>
                  <span
                    className={`text-[11px] font-mono-num font-bold ${
                      phase.leader === 'blue'
                        ? 'text-[#00E5FF]'
                        : phase.leader === 'red'
                          ? 'text-[#FF2A5F]'
                          : 'text-slate-400'
                    }`}
                  >
                    {phase.leader === 'blue'
                      ? `Blue +${phase.delta}`
                      : phase.leader === 'red'
                        ? `Red +${Math.abs(phase.delta)}`
                        : 'Even'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono-num font-bold text-[#00E5FF] w-6">
                    {phase.blueScore}
                  </span>
                  <div className="flex-1 h-2 rounded-full bg-[#FF2A5F]/75 overflow-hidden flex">
                    <div
                      className="h-full bg-[#00E5FF] transition-all duration-500"
                      style={{ width: `${blueShare}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono-num font-bold text-[#FF2A5F] w-6 text-right">
                    {phase.redScore}
                  </span>
                </div>

                <p className="text-[10px] text-slate-400 mt-1.5 leading-snug">
                  {phase.note}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live 0:00 -> 18:00 Moonton Power-Spike Win-Probability Curve */}
      {powerCurve && hasAny && <MatchPowerCurveCard curve={powerCurve} compact />}

      {/* Collapsible Secondary Analytics Toggle (keeps main draft board clean & breathable!) */}
      <button
        type="button"
        onClick={() => setShowDeepAnalytics((v) => !v)}
        className="w-full hud-panel rounded-xl px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-200 hover:border-[#00E5FF]/45 transition-colors cursor-pointer"
      >
        <span className="inline-flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-[#00E5FF]" />
          <span>8-Axis Comp Radar, Skill Combos &amp; 5-Scenario Matrix</span>
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] text-[#00E5FF]">
          {showDeepAnalytics ? (
            <>
              Hide <ChevronUp className="w-3.5 h-3.5" />
            </>
          ) : (
            <>
              Expand <ChevronDown className="w-3.5 h-3.5" />
            </>
          )}
        </span>
      </button>

      {showDeepAnalytics && (
        <>
      {/* 8-Axis Team Composition & Synergy Radar Card */}
      <div className="hud-panel rounded-xl p-4 animate-fade-in-up">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-[#00E5FF]" />
            <h3 className="font-display text-sm font-bold uppercase tracking-widest text-slate-200">
              8-Axis Comp &amp; Synergy Radar
            </h3>
          </div>
          <div className="flex items-center gap-2 text-[10px] font-semibold">
            <span className="flex items-center gap-1 text-[#00E5FF]">
              <span className="w-2 h-2 rounded-full bg-[#00E5FF]" />
              Blue
            </span>
            <span className="flex items-center gap-1 text-[#FF2A5F]">
              <span className="w-2 h-2 rounded-full bg-[#FF2A5F]" />
              Red
            </span>
          </div>
        </div>

        <RadarChart
          bluePillars={analysis.bluePillars}
          redPillars={analysis.redPillars}
          hasBlue={analysis.blueHeroCount > 0}
          hasRed={analysis.redHeroCount > 0}
        />
      </div>

      {/* Skill Ranges, Movement Tempo, Detected Team Combos & 5-Scenario Match Predictor */}
      {analysis.combatBreakdown && hasAny && (
        <div className="hud-panel rounded-xl p-4 space-y-3 border border-cyan-500/25">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Crosshair className="w-4 h-4 text-[#00E5FF]" />
              <h3 className="font-display text-sm font-bold uppercase tracking-widest text-slate-200">
                Ranges, Skill Combos &amp; Scenarios
              </h3>
            </div>
            <span className="text-[10px] font-mono-num text-slate-400">
              Kit + MS + Terrain
            </span>
          </div>

          {/* Effective Skill Range & Team Movement Speed Comparison */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-[#0D1320]/90 border border-slate-800 p-2">
              <div className="text-[9.5px] uppercase text-slate-400">Avg Poke Range</div>
              <div className="font-mono-num text-xs font-bold mt-0.5">
                <span className="text-[#00E5FF]">{analysis.combatBreakdown.blueAvgPokeUnits}u</span>
                <span className="text-slate-600 mx-1">/</span>
                <span className="text-[#FF2A5F]">{analysis.combatBreakdown.redAvgPokeUnits}u</span>
              </div>
            </div>
            <div className="rounded-lg bg-[#0D1320]/90 border border-slate-800 p-2">
              <div className="text-[9.5px] uppercase text-slate-400">Engage Reach</div>
              <div className="font-mono-num text-xs font-bold mt-0.5">
                <span className="text-[#00E5FF]">{analysis.combatBreakdown.blueAvgEngageUnits}u</span>
                <span className="text-slate-600 mx-1">/</span>
                <span className="text-[#FF2A5F]">{analysis.combatBreakdown.redAvgEngageUnits}u</span>
              </div>
            </div>
            <div className="rounded-lg bg-[#0D1320]/90 border border-slate-800 p-2">
              <div className="text-[9.5px] uppercase text-slate-400 flex items-center justify-center gap-1">
                <Gauge className="w-2.5 h-2.5 text-[#F5B700]" />
                Avg Eff. MS
              </div>
              <div className="font-mono-num text-xs font-bold mt-0.5">
                <span className="text-[#00E5FF]">{analysis.combatBreakdown.blueAvgEffectiveMs}</span>
                <span className="text-slate-600 mx-1">/</span>
                <span className="text-[#FF2A5F]">{analysis.combatBreakdown.redAvgEffectiveMs}</span>
              </div>
            </div>
          </div>

          <div className="rounded-lg bg-[#0B111E] border border-slate-800/90 px-2.5 py-2 space-y-1 text-[10.5px] text-slate-300 leading-snug">
            <div>
              <span className="text-[#00E5FF] font-bold">Range:</span>{' '}
              {analysis.combatBreakdown.rangeVerdict}
            </div>
            <div>
              <span className="text-[#F5B700] font-bold">Tempo:</span>{' '}
              {analysis.combatBreakdown.speedVerdict}
            </div>
          </div>

          {/* Detected Multi-Hero Skill Combos */}
          {(analysis.combatBreakdown.blueCombos.length > 0 ||
            analysis.combatBreakdown.redCombos.length > 0) && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                <Sparkles className="w-3 h-3 text-[#F5B700]" />
                Detected Team Skill Combos
              </div>
              {[
                ...analysis.combatBreakdown.blueCombos.slice(0, 2),
                ...analysis.combatBreakdown.redCombos.slice(0, 2),
              ].map((c) => {
                const isBlue = c.side === 'blue';
                return (
                  <div
                    key={c.id}
                    className={`rounded-lg px-2.5 py-2 border text-[11px] space-y-0.5 ${
                      isBlue
                        ? 'bg-[#00E5FF]/[0.06] border-[#00E5FF]/30'
                        : 'bg-[#FF2A5F]/[0.06] border-[#FF2A5F]/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-bold ${
                          isBlue ? 'text-[#00E5FF]' : 'text-[#FF2A5F]'
                        }`}
                      >
                        {isBlue ? 'BLUE' : 'RED'} · {c.name}
                      </span>
                      <span className="font-mono-num text-[10px] font-extrabold text-amber-300 shrink-0">
                        {c.synergyStrength}/100
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-200 leading-snug">
                      {c.comboChain}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] text-slate-400">
                      <span>Best in: {c.bestTerrain}</span>
                      {c.counteredBy.length > 0 && (
                        <span className="text-amber-300">
                          Checked by: {c.counteredBy.join(', ')}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 5 Possible Match Scenarios Win-Odds Breakdown */}
          {analysis.combatBreakdown.scenarios.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                5 Possible Match Scenarios (Blue vs Red)
              </div>
              {analysis.combatBreakdown.scenarios.map((sc) => (
                <div
                  key={sc.id}
                  className="rounded-lg bg-[#0D1320]/85 border border-slate-800/90 px-2.5 py-1.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="font-bold text-slate-200">{sc.label}</span>
                    <span className="font-mono-num font-extrabold shrink-0">
                      <span className="text-[#00E5FF]">{sc.blueWinPct}%</span>
                      <span className="text-slate-600 mx-1">·</span>
                      <span className="text-[#FF2A5F]">{sc.redWinPct}%</span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full overflow-hidden bg-slate-800 flex">
                    <div
                      className="h-full bg-[#00E5FF]"
                      style={{ width: `${sc.blueWinPct}%` }}
                    />
                    <div
                      className="h-full bg-[#FF2A5F]"
                      style={{ width: `${sc.redWinPct}%` }}
                    />
                  </div>
                  <div className="text-[9.5px] text-slate-400 leading-snug">
                    {sc.keyDriver}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Key Pairwise Counter Matchups */}
      {keyMatchups.length > 0 && (
        <div className="hud-panel rounded-xl p-4">
          <div className="flex items-center gap-1.5 mb-2.5">
            <Flame className="w-4 h-4 text-[#F5B700]" />
            <h3 className="font-display text-sm font-bold uppercase tracking-widest text-slate-200">
              Key Counter Matchups Detected
            </h3>
          </div>

          <div className="space-y-1.5">
            {keyMatchups.map((m, idx) => {
              const isBlueWin = m.advantageSide === 'blue';
              const winner = isBlueWin ? m.blueHeroName : m.redHeroName;
              const loser = isBlueWin ? m.redHeroName : m.blueHeroName;
              return (
                <div
                  key={`${m.blueHeroId}-${m.redHeroId}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[#0D1320]/90 border border-slate-800 px-2.5 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <span
                        className={
                          isBlueWin ? 'text-[#00E5FF]' : 'text-[#FF2A5F]'
                        }
                      >
                        {winner}
                      </span>
                      <span className="text-slate-500 text-[10px]">counters</span>
                      <span className="text-slate-300">{loser}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">
                      {m.reason}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded border ${
                      isBlueWin
                        ? 'bg-[#00E5FF]/12 text-[#00E5FF] border-[#00E5FF]/35'
                        : 'bg-[#FF2A5F]/12 text-[#FF2A5F] border-[#FF2A5F]/35'
                    }`}
                  >
                    +{m.magnitude.toFixed(0)} pts
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
