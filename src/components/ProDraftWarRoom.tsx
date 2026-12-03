import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  Layers,
  Shield,
  Sparkles,
  Swords,
  Target,
  Triangle,
  XCircle,
} from 'lucide-react';
import type {
  ProDraftFrameworkAnalysis,
  ProPickCategory,
  StrategyTriangleId,
  TeamProBlueprint,
} from '../types/draft';

interface ProDraftWarRoomProps {
  framework: ProDraftFrameworkAnalysis;
}

const CATEGORY_STYLE: Record<ProPickCategory, string> = {
  'Meta Anchor': 'bg-[#F5B700]/18 text-[#F5B700] border-[#F5B700]/50',
  'Flex Disguise': 'bg-violet-500/18 text-violet-200 border-violet-400/50',
  'Hard Counter': 'bg-[#00E5FF]/18 text-[#00E5FF] border-[#00E5FF]/50',
  'Combo Synergy': 'bg-emerald-500/18 text-emerald-300 border-emerald-400/50',
  'Deny / Secure': 'bg-[#FF2A5F]/18 text-rose-200 border-[#FF2A5F]/50',
};

const TRIANGLE_SHORT: Record<StrategyTriangleId, string> = {
  group_up: 'Group Up',
  pick_off: 'Pick Off',
  split_push: 'Split Push',
};

const TeamBlueprintCard: React.FC<{ team: TeamProBlueprint }> = ({ team }) => {
  const isBlue = team.side === 'blue';
  const accentText = isBlue ? 'text-[#00E5FF]' : 'text-[#FF2A5F]';
  const accentBorder = isBlue ? 'border-[#00E5FF]/35' : 'border-[#FF2A5F]/35';

  return (
    <div className={`rounded-xl bg-[#0B111E] border ${accentBorder} p-3.5 space-y-3`}>
      {/* Header: Pattern + Flex Disguise */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
        <div>
          <div className={`text-[10px] font-mono-num font-bold uppercase tracking-widest ${accentText}`}>
            {isBlue ? 'Blue Side Blueprint' : 'Red Side Blueprint'}
          </div>
          <div className="font-display font-bold text-base text-white leading-tight mt-0.5">
            {team.draftPatternLabel}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/15 border border-violet-400/40 text-[10px] font-mono-num font-bold text-violet-200"
            title="How effectively this team disguises lane assignments during early picks using multi-lane & MPL flexes"
          >
            <Eye className="w-3 h-3" />
            Flex Disguise {team.flexDisguiseScore}%
          </span>
          <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10px] font-mono-num font-bold text-slate-200">
            {team.checklistPassedCount}/5 Boxes
          </span>
        </div>
      </div>

      {/* Lav's 3-Corner Triangle Affinity Bars */}
      <div className="grid grid-cols-3 gap-1.5">
        {(['group_up', 'pick_off', 'split_push'] as StrategyTriangleId[]).map((id) => {
          const val = team.triangleScores[id];
          const isPrimary = team.primaryTriangle === id && team.classifiedPicks.length > 0;
          return (
            <div
              key={`${team.side}-${id}`}
              className={`rounded-lg px-2 py-1.5 border ${
                isPrimary
                  ? isBlue
                    ? 'bg-[#00E5FF]/12 border-[#00E5FF]/50'
                    : 'bg-[#FF2A5F]/12 border-[#FF2A5F]/50'
                  : 'bg-[#0F1626] border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between text-[9.5px] font-bold">
                <span className={isPrimary ? 'text-white' : 'text-slate-400'}>
                  {TRIANGLE_SHORT[id]}
                </span>
                <span className={`font-mono-num ${isPrimary ? accentText : 'text-slate-400'}`}>
                  {val}
                </span>
              </div>
              <div className="h-1 rounded-full bg-slate-800 overflow-hidden mt-1">
                <div
                  className={isBlue ? 'h-full bg-[#00E5FF]' : 'h-full bg-[#FF2A5F]'}
                  style={{ width: `${val}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Monkeyplay Win-Condition Clock */}
      <div className="rounded-lg bg-[#0F1626] border border-slate-800 px-2.5 py-1.5 flex items-start gap-2 text-[11px]">
        <Clock className="w-3.5 h-3.5 text-[#F5B700] shrink-0 mt-0.5" />
        <div className="text-slate-200 leading-snug">
          <span className="font-bold text-[#F5B700]">Win Clock: </span>
          {team.winConditionClock}
        </div>
      </div>

      {/* Identity Contradiction Warning (Monkeyplay & Lav Draft Trap Guard) */}
      {team.contradictionWarning && (
        <div className="rounded-lg bg-[#FF2A5F]/12 border border-[#FF2A5F]/45 px-2.5 py-1.5 flex items-start gap-2 text-[11px] text-rose-100">
          <AlertTriangle className="w-3.5 h-3.5 text-[#FF2A5F] shrink-0 mt-0.5" />
          <span className="leading-snug">{team.contradictionWarning}</span>
        </div>
      )}

      {/* Draft Coach's 5-Box Pro Composition Checklist */}
      <div className="space-y-1.5">
        <div className="text-[9.5px] font-bold uppercase tracking-widest text-slate-400">
          Draft Coach 5-Box Checklist
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {team.checklist.map((box) => (
            <div
              key={`${team.side}-box-${box.id}`}
              title={box.detail}
              className={`rounded-lg px-2 py-1.5 border flex items-center gap-1.5 text-[10.5px] ${
                box.passed
                  ? 'bg-emerald-500/[0.08] border-emerald-500/35 text-emerald-100'
                  : 'bg-[#0F1626] border-slate-800 text-slate-400'
              }`}
            >
              {box.passed ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-rose-400/80 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-bold truncate">{box.label}</div>
                <div className="text-[9.5px] opacity-80 truncate">{box.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Lav's 5 Pro Pick Categories + All-Lane Compatibility % */}
      {team.classifiedPicks.length > 0 && (
        <div className="space-y-1.5 pt-1 border-t border-slate-800/70">
          <div className="text-[9.5px] font-bold uppercase tracking-widest text-slate-400">
            Pro Pick Role Classification &amp; Lane Fit %
          </div>
          <div className="space-y-1">
            {team.classifiedPicks.map((p) => (
              <div
                key={`${team.side}-cls-${p.slotIndex}-${p.heroId}`}
                className="rounded-lg bg-[#0F1626] border border-slate-800/90 px-2 py-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[10.5px]"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono-num text-[9.5px] text-slate-500">
                    S{p.slotIndex + 1}
                  </span>
                  <span className="font-bold text-white truncate">{p.heroName}</span>
                  <span className="text-[9.5px] text-slate-400">({p.lane})</span>
                  <span
                    className={`font-mono-num text-[9px] font-bold px-1 py-0.5 rounded border ${
                      p.isTournamentFlex
                        ? 'bg-violet-500/20 text-violet-200 border-violet-400/45'
                        : p.laneCompatPct >= 84
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                          : 'bg-amber-500/15 text-amber-200 border-amber-400/35'
                    }`}
                  >
                    {p.laneCompatPct}%{p.isTournamentFlex ? ' MPL Flex' : ' Fit'}
                  </span>
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold border shrink-0 ${CATEGORY_STYLE[p.category]}`}
                  title={p.note}
                >
                  {p.category}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Confession Reader */}
      <div className="text-[10.5px] text-slate-300 leading-snug pt-1 border-t border-slate-800/70">
        <span className={`font-bold ${accentText}`}>Draft Confession: </span>
        {team.confessionSummary}
      </div>
    </div>
  );
};

export const ProDraftWarRoom: React.FC<ProDraftWarRoomProps> = ({ framework }) => {
  return (
    <section
      className="hud-panel rounded-xl p-4 sm:p-5 border border-violet-500/35 space-y-4"
      aria-label="MPL Pro Draft Blueprint & Strategy Triangle"
    >
      {/* Top Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-violet-500/18 border border-violet-400/45 flex items-center justify-center">
            <Triangle className="w-4 h-4 text-violet-300" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold uppercase tracking-wider text-white">
                Pro Draft War Room — MPL Strategy Triangle &amp; Info Warfare
              </h2>
              <span className="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-400/40 text-[9.5px] font-mono-num font-bold uppercase text-violet-200">
                Lav · Monkeyplay · Draft Coach Blueprint
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Live rock-paper-scissors macro triangle (Group Up &gt; Split Push &gt; Pick Off &gt; Group Up), 4 pro draft patterns, 5-box audit, and B1–R5 confession tracking.
            </p>
          </div>
        </div>

        <span
          className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono-num font-bold border ${
            framework.triangleWinner === 'blue'
              ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/50'
              : framework.triangleWinner === 'red'
                ? 'bg-[#FF2A5F]/15 text-[#FF2A5F] border-[#FF2A5F]/50'
                : 'bg-slate-800 text-slate-200 border-slate-700'
          }`}
        >
          {framework.triangleWinner === 'blue'
            ? `BLUE TRIANGLE EDGE (+${framework.triangleEdgePts.toFixed(1)})`
            : framework.triangleWinner === 'red'
              ? `RED TRIANGLE EDGE (${framework.triangleEdgePts.toFixed(1)})`
              : 'EVEN MACRO TRIANGLE'}
        </span>
      </div>

      {/* Strategy Triangle Matchup + B1–R5 Phase Coach + Strategic Ban Tip */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
        {/* 1. Strategy Triangle Callout */}
        <div
          className={`rounded-xl p-3 border space-y-1.5 ${
            framework.triangleWinner === 'blue'
              ? 'bg-[#00E5FF]/[0.06] border-[#00E5FF]/40'
              : framework.triangleWinner === 'red'
                ? 'bg-[#FF2A5F]/[0.06] border-[#FF2A5F]/40'
                : 'bg-[#0D1320] border-slate-800'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-300">
            <Swords className="w-3.5 h-3.5" />
            Strategy Triangle Verdict
          </div>
          <div className="font-display font-bold text-sm text-white leading-snug">
            {framework.triangleHeadline}
          </div>
          <p className="text-[11px] text-slate-300 leading-snug">
            {framework.triangleExplanation}
          </p>
          <div className="text-[10.5px] text-cyan-200 pt-1 border-t border-slate-800/80">
            <strong className="text-[#00E5FF]">Counter Pivot: </strong>
            {framework.recommendedCounterStyle}
          </div>
        </div>

        {/* 2. B1-R5 Information Warfare Coach */}
        <div className="rounded-xl p-3 bg-[#0D1320] border border-[#F5B700]/35 space-y-1.5">
          <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider text-[#F5B700]">
            <span className="inline-flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" />
              B1–R5 Information Warfare
            </span>
            <span className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[#F5B700]/15">
              {framework.phaseCoachStep}
            </span>
          </div>
          <p className="text-[11px] text-slate-200 leading-relaxed">
            {framework.phaseCoachAdvice}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] text-slate-400">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">
              <Layers className="w-3 h-3 text-violet-300" />
              Rule: Draft Archetypes, Not Random Comfort
            </span>
          </div>
        </div>

        {/* 3. Monkeyplay & Lav Strategic Ban / Bait-Ban Advisor */}
        <div className="rounded-xl p-3 bg-[#0D1320] border border-emerald-500/35 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            <Shield className="w-3.5 h-3.5" />
            Strategic Counter-Ban &amp; Bait Theory
          </div>
          <p className="text-[11px] text-slate-200 leading-relaxed">
            {framework.strategicBanTip}
          </p>
          <div className="flex items-center gap-1.5 pt-1 text-[10px] text-emerald-300/90">
            <Target className="w-3 h-3 shrink-0" />
            <span>
              Priority: Protect your Win-Condition Clock &amp; punish enemy draft confessions.
            </span>
          </div>
        </div>
      </div>

      {/* Side-by-Side Blue vs Red Pro Draft Blueprints */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <TeamBlueprintCard team={framework.blue} />
        <TeamBlueprintCard team={framework.red} />
      </div>

      {/* Compact Macro Triangle Reference Footer */}
      <div className="rounded-lg bg-[#0A0E17]/90 border border-slate-800/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-400">
        <span className="inline-flex items-center gap-1.5 text-slate-300 font-semibold">
          <Sparkles className="w-3.5 h-3.5 text-[#F5B700]" />
          MPL Pro Macro Rule:
        </span>
        <span className="font-mono-num">
          <strong className="text-[#00E5FF]">Group Up</strong> &gt;{' '}
          <strong className="text-emerald-300">Split Push</strong> &gt;{' '}
          <strong className="text-[#FF2A5F]">Pick Off</strong> &gt;{' '}
          <strong className="text-[#00E5FF]">Group Up</strong>
        </span>
        <span>
          Synergy &amp; Win-Condition alignment beats 5 disconnected high-tier picks.
        </span>
      </div>
    </section>
  );
};
