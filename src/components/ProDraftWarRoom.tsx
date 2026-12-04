import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  Crosshair,
  Eye,
  Flame,
  Hourglass,
  Layers,
  Radar,
  Shield,
  Sparkles,
  Swords,
  Target,
  Triangle,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  CompArchetype5Id,
  DesiredCompSelection,
  Hero,
  HeroCompContribution,
  Lane,
  LaneTimingRecommendation,
  ProDraftFrameworkAnalysis,
  ProPickCategory,
  TeamProBlueprint,
  TeamSide,
} from '../types/draft';
import {
  analyzeHeroCompContribution,
  COMP5_BEATS,
  COMP5_IDS,
  COMP5_SHORT,
} from '../utils/proDraftFrameworks';
import { searchQuickHeroes } from '../utils/quickHeroParser';

interface ProDraftWarRoomProps {
  framework: ProDraftFrameworkAnalysis;
  heroes?: Hero[];
  onChangeUserSide?: (side: TeamSide) => void;
  teamRosterHeroCount?: number;
  onOpenTeamRoster?: () => void;
  onChangeDesiredComp?: (comp: DesiredCompSelection) => void;
  onSelectRecommendedLane?: (lane: Lane) => void;
}

const CATEGORY_STYLE: Record<ProPickCategory, string> = {
  'Meta Anchor': 'bg-[#F5B700]/18 text-[#F5B700] border-[#F5B700]/50',
  'Flex Disguise': 'bg-violet-500/18 text-violet-200 border-violet-400/50',
  'Hard Counter': 'bg-[#00E5FF]/18 text-[#00E5FF] border-[#00E5FF]/50',
  'Combo Synergy': 'bg-emerald-500/18 text-emerald-300 border-emerald-400/50',
  'Deny / Secure': 'bg-[#FF2A5F]/18 text-rose-200 border-[#FF2A5F]/50',
};

const COMP5_COLOR: Record<CompArchetype5Id, string> = {
  poke: 'text-sky-300',
  engage: 'text-[#FF2A5F]',
  split: 'text-emerald-300',
  catch: 'text-amber-300',
  protect: 'text-violet-300',
};

const COMP5_BAR: Record<CompArchetype5Id, string> = {
  poke: 'bg-sky-400',
  engage: 'bg-[#FF2A5F]',
  split: 'bg-emerald-400',
  catch: 'bg-amber-400',
  protect: 'bg-violet-400',
};

const LANE_STATUS_STYLE: Record<
  LaneTimingRecommendation['status'],
  { label: string; badge: string; border: string }
> = {
  PICK_NOW_COUNTER: {
    label: 'PICK NOW · COUNTER',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50',
    border: 'border-emerald-500/45 bg-emerald-500/[0.06]',
  },
  PICK_NOW_SAFE: {
    label: 'PICK NOW · SAFE',
    badge: 'bg-[#00E5FF]/18 text-[#00E5FF] border-[#00E5FF]/45',
    border: 'border-[#00E5FF]/35 bg-[#00E5FF]/[0.05]',
  },
  FLEX_BAIT: {
    label: 'SAFE FLEX BAIT',
    badge: 'bg-violet-500/20 text-violet-200 border-violet-400/50',
    border: 'border-violet-400/35 bg-violet-500/[0.05]',
  },
  WAIT_FOR_ENEMY: {
    label: 'WAIT FOR ENEMY',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
    border: 'border-amber-500/35 bg-amber-500/[0.05]',
  },
  LOCKED: {
    label: 'LOCKED',
    badge: 'bg-slate-800 text-slate-400 border-slate-700',
    border: 'border-slate-800 bg-[#0B111E]/60 opacity-75',
  },
};

const TeamBlueprintCard: React.FC<{ team: TeamProBlueprint; isUserSide: boolean }> = ({
  team,
  isUserSide,
}) => {
  const isBlue = team.side === 'blue';
  const accentText = isBlue ? 'text-[#00E5FF]' : 'text-[#FF2A5F]';
  const accentBorder = isBlue ? 'border-[#00E5FF]/35' : 'border-[#FF2A5F]/35';

  return (
    <div className={`rounded-xl bg-[#0B111E] border ${accentBorder} p-3.5 space-y-3`}>
      {/* Header: Comp5 + Flex Disguise */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
        <div>
          <div className={`text-[10px] font-mono-num font-bold uppercase tracking-widest ${accentText}`}>
            {isBlue ? 'Blue Side (1st Pick)' : 'Red Side (2nd Pick)'}
            {isUserSide ? ' · YOUR TEAM' : ' · ENEMY'}
          </div>
          <div className="font-display font-bold text-base text-white leading-tight mt-0.5">
            {team.comp5Label}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/15 border border-violet-400/40 text-[10px] font-mono-num font-bold text-violet-200"
            title="How effectively this team disguises lane assignments during early picks using multi-lane & MPL flexes"
          >
            <Eye className="w-3 h-3" />
            Flex {team.flexDisguiseScore}%
          </span>
          <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10px] font-mono-num font-bold text-slate-200">
            {team.checklistPassedCount}/5 Boxes
          </span>
        </div>
      </div>

      {/* Lav's 5-Comp Affinity Bars (Poke | Engage | Split | Catch | Protect) */}
      <div className="grid grid-cols-5 gap-1">
        {COMP5_IDS.map((cid) => {
          const val = team.comp5Scores[cid];
          const isPrimary = team.primaryComp5 === cid && team.classifiedPicks.length > 0;
          return (
            <div
              key={`${team.side}-c5-${cid}`}
              className={`rounded-lg px-1.5 py-1.5 border ${
                isPrimary
                  ? isBlue
                    ? 'bg-[#00E5FF]/12 border-[#00E5FF]/50'
                    : 'bg-[#FF2A5F]/12 border-[#FF2A5F]/50'
                  : 'bg-[#0F1626] border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between text-[9px] font-bold">
                <span className={isPrimary ? 'text-white' : 'text-slate-400'}>
                  {COMP5_SHORT[cid]}
                </span>
                <span className={`font-mono-num ${isPrimary ? COMP5_COLOR[cid] : 'text-slate-400'}`}>
                  {val}
                </span>
              </div>
              <div className="h-1 rounded-full bg-slate-800 overflow-hidden mt-1">
                <div className={`h-full ${COMP5_BAR[cid]}`} style={{ width: `${val}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Win-Condition Clock */}
      <div className="rounded-lg bg-[#0F1626] border border-slate-800 px-2.5 py-1.5 flex items-start gap-2 text-[11px]">
        <Clock className="w-3.5 h-3.5 text-[#F5B700] shrink-0 mt-0.5" />
        <div className="text-slate-200 leading-snug">
          <span className="font-bold text-[#F5B700]">Win Clock: </span>
          {team.winConditionClock}
        </div>
      </div>

      {/* Identity Contradiction Warning */}
      {team.contradictionWarning && (
        <div className="rounded-lg bg-[#FF2A5F]/12 border border-[#FF2A5F]/45 px-2.5 py-1.5 flex items-start gap-2 text-[11px] text-rose-100">
          <AlertTriangle className="w-3.5 h-3.5 text-[#FF2A5F] shrink-0 mt-0.5" />
          <span className="leading-snug">{team.contradictionWarning}</span>
        </div>
      )}

      {/* 5-Box Pro Composition Checklist */}
      <div className="space-y-1.5">
        <div className="text-[9.5px] font-bold uppercase tracking-widest text-slate-400">
          5-Box Pro Composition Checklist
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

      {/* Pick Role Classifications + Lane Fit % */}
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

export const ProDraftWarRoom: React.FC<ProDraftWarRoomProps> = ({
  framework,
  heroes = [],
  onChangeUserSide,
  teamRosterHeroCount = 0,
  onOpenTeamRoster,
  onChangeDesiredComp,
  onSelectRecommendedLane,
}) => {
  const [selectedSlotCode, setSelectedSlotCode] = useState<string | null>(null);
  const [contribTab, setContribTab] = useState<'yours' | 'enemy' | 'open' | 'search'>('yours');
  const [heroInspectQuery, setHeroInspectQuery] = useState('');
  const {
    enemyCompPrediction,
    compMatrix,
    laneTimingPlan,
    enemyPositionForecasts,
    predictedNextEnemyPicks,
    selectedCompMode,
    activeTargetComp,
    compOptions,
    compBestPicks,
    yourHeroContributions,
    enemyHeroContributions,
    topOpenCompHeroes,
    biasedCoach,
    allSlotRules,
    activeSlotRule,
    userSide,
  } = framework;

  const searchedHeroContributions: HeroCompContribution[] = React.useMemo(() => {
    if (heroes.length === 0) return [];
    const pool = heroInspectQuery.trim()
      ? searchQuickHeroes(heroes, heroInspectQuery, new Set(), 8)
      : heroes.slice(0, 8);
    return pool.map((h) =>
      analyzeHeroCompContribution(h, h.lanes[0] ?? 'Mid', activeTargetComp, 'open')
    );
  }, [heroes, heroInspectQuery, activeTargetComp]);

  const activeContribList: HeroCompContribution[] =
    contribTab === 'yours'
      ? yourHeroContributions
      : contribTab === 'enemy'
        ? enemyHeroContributions
        : contribTab === 'open'
          ? topOpenCompHeroes
          : searchedHeroContributions;

  const displayedSlotRule =
    (selectedSlotCode ? allSlotRules.find((r) => r.code === selectedSlotCode) : null) ??
    activeSlotRule;

  return (
    <section
      className="hud-panel rounded-xl p-4 sm:p-5 border border-violet-500/35 space-y-4"
      aria-label="MPL Tournament Draft War Room — 5-Comp Matrix, Enemy Predictor & Lane Timing Formula"
    >
      {/* Top Banner + Blue (1st Pick) vs Red (2nd Pick) Side Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-violet-500/18 border border-violet-400/45 flex items-center justify-center shrink-0">
            <Triangle className="w-4 h-4 text-violet-300" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold uppercase tracking-wider text-white">
                MPL Tournament Draft War Room — Lav 5-Comp Blueprint
              </h2>
              <span className="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-400/40 text-[9.5px] font-mono-num font-bold uppercase text-violet-200">
                Poke · Engage · Split · Catch · Defend
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Live Enemy Comp Predictor (Picks + Ban Confessions), 5-Comp Counter Matrix, B1–R5 Slot Rules &amp; Guaranteed Lane-Win Pick-Order Formula.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenTeamRoster && (
            <button
              type="button"
              onClick={onOpenTeamRoster}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer ${
                teamRosterHeroCount > 0
                  ? 'bg-[#F5B700]/20 text-[#F5B700] border-[#F5B700]/50 hover:bg-[#F5B700]/30'
                  : 'bg-[#0A0E17] text-slate-300 border-slate-700 hover:text-[#F5B700]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>
                {teamRosterHeroCount > 0 ? `5P Team Sheet (${teamRosterHeroCount})` : 'Drop 5P Team Info'}
              </span>
            </button>
          )}

          {onChangeUserSide && (
            <div
              className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80"
              role="group"
              aria-label="War Room Side Perspective"
            >
              <button
                type="button"
                onClick={() => onChangeUserSide('blue')}
                className={`px-2.5 py-1 rounded text-[10.5px] font-bold transition-colors cursor-pointer ${
                  userSide === 'blue'
                    ? 'bg-[#00E5FF]/22 text-[#00E5FF] border border-[#00E5FF]/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                You: Blue (1st Pick)
              </button>
              <button
                type="button"
                onClick={() => onChangeUserSide('red')}
                className={`px-2.5 py-1 rounded text-[10.5px] font-bold transition-colors cursor-pointer ${
                  userSide === 'red'
                    ? 'bg-[#FF2A5F]/22 text-[#FF2A5F] border border-[#FF2A5F]/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                You: Red (2nd Pick)
              </button>
            </div>
          )}

          <span
            className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono-num font-bold border ${
              compMatrix.winner === 'blue'
                ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/50'
                : compMatrix.winner === 'red'
                  ? 'bg-[#FF2A5F]/15 text-[#FF2A5F] border-[#FF2A5F]/50'
                  : 'bg-slate-800 text-slate-200 border-slate-700'
            }`}
          >
            {compMatrix.winner === 'blue'
              ? `BLUE COMP EDGE (+${compMatrix.edgePts.toFixed(1)})`
              : compMatrix.winner === 'red'
                ? `RED COMP EDGE (${compMatrix.edgePts.toFixed(1)})`
                : 'EVEN COMP MATRIX'}
          </span>
        </div>
      </div>

      {/* ROW 0: 100% YOUR-SIDE BIASED HEAD COACH PLAYBOOK + INTERACTIVE 5-COMP DECIDER */}
      <div className="rounded-xl bg-gradient-to-br from-[#0E1728] via-[#0B1220] to-[#111528] border border-[#00E5FF]/40 p-3.5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[10px] font-mono-num font-bold uppercase tracking-widest text-[#00E5FF]">
              <Sparkles className="w-3.5 h-3.5" />
              Head Coach Playbook (Biased For {biasedCoach.yourSideLabel})
            </div>
            <div className="font-display font-bold text-base text-white leading-snug mt-0.5">
              {biasedCoach.headline}
            </div>
          </div>
          {biasedCoach.recommendedNextLane && (
            <button
              type="button"
              onClick={() => onSelectRecommendedLane?.(biasedCoach.recommendedNextLane!)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/18 border border-emerald-400/50 text-[10.5px] font-mono-num font-bold text-emerald-300 hover:bg-emerald-500/28 transition-colors cursor-pointer"
              title={biasedCoach.recommendedNextLaneReason}
            >
              <Target className="w-3.5 h-3.5" />
              Next Recommended Lane: {biasedCoach.recommendedNextLane}
            </button>
          )}
        </div>

        {/* Both Win Conditions + How YOU Defeat the Enemy */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
          <div className="rounded-lg bg-[#00E5FF]/[0.06] border border-[#00E5FF]/30 p-2.5">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#00E5FF] mb-0.5">
              Your Win Condition ({biasedCoach.yourSideLabel})
            </div>
            <p className="text-slate-200 leading-snug">{biasedCoach.yourWinCondition}</p>
          </div>
          <div className="rounded-lg bg-[#FF2A5F]/[0.06] border border-[#FF2A5F]/30 p-2.5">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#FF2A5F] mb-0.5">
              Enemy Win Condition ({biasedCoach.enemySideLabel})
            </div>
            <p className="text-slate-200 leading-snug">{biasedCoach.enemyWinCondition}</p>
          </div>
          <div className="rounded-lg bg-emerald-500/[0.06] border border-emerald-500/30 p-2.5">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-300 mb-0.5">
              How YOU Defeat Them
            </div>
            <p className="text-slate-200 leading-snug">{biasedCoach.howToDefeatEnemy}</p>
          </div>
        </div>

        {/* Interactive 5-Comp Decider (Choose Comp to Build + Live Suitability % vs Enemy & Team Drop) */}
        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#F5B700]">
              Comp Decider — Choose Your Target Comp (Suitability % vs Enemy &amp; 5P Team Drop)
            </span>
            {onChangeDesiredComp && (
              <button
                type="button"
                onClick={() => onChangeDesiredComp('auto')}
                className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                  selectedCompMode === 'auto'
                    ? 'bg-[#F5B700]/22 text-[#F5B700] border-[#F5B700]/55'
                    : 'bg-[#0A0E17] text-slate-400 border-slate-700 hover:text-white'
                }`}
              >
                Auto Best ({COMP5_SHORT[activeTargetComp]})
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            {compOptions.map((opt) => {
              const isSelected = activeTargetComp === opt.compId;
              const isManual = selectedCompMode === opt.compId;
              return (
                <button
                  key={`decider-${opt.compId}`}
                  type="button"
                  onClick={() => onChangeDesiredComp?.(opt.compId)}
                  title={`${opt.label}: ${opt.reason} (Team Drop Fit ${opt.rosterDropFitPct}%)`}
                  className={`rounded-lg p-2 border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#F5B700]/15 border-[#F5B700]/65 shadow-[0_0_12px_rgba(245,183,0,0.16)]'
                      : 'bg-[#0A0E17] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`font-display font-bold text-xs ${COMP5_COLOR[opt.compId]}`}>
                      {COMP5_SHORT[opt.compId]}
                      {isManual ? ' ★' : ''}
                    </span>
                    <span className="font-mono-num text-xs font-extrabold text-white">
                      {opt.suitabilityPct}%
                    </span>
                  </div>
                  <div className="h-1 rounded-full bg-slate-800 overflow-hidden mt-1">
                    <div
                      className={`h-full ${COMP5_BAR[opt.compId]}`}
                      style={{ width: `${opt.suitabilityPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-1 text-[9px]">
                    <span
                      className={
                        opt.verdict === 'Best Counter'
                          ? 'text-emerald-300 font-bold'
                          : opt.verdict === 'Countered Risk'
                            ? 'text-rose-300 font-bold'
                            : 'text-slate-400'
                      }
                    >
                      {opt.verdict}
                    </span>
                    <span
                      className="font-mono-num text-[#00E5FF]"
                      title="Pure counter matchup percentage against predicted enemy comp"
                    >
                      Ctr {opt.counterVsEnemyPct}%
                    </span>
                  </div>
                  <div className="text-[8.5px] font-mono-num text-slate-500 mt-0.5 truncate">
                    5P Drop {opt.rosterDropFitPct}% · {opt.reason}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Best Recommended Picks Suited To Your Chosen Comp + Exact Contribution + Team Drop Fit */}
          {compBestPicks.length > 0 && (
            <div className="space-y-1 pt-1">
              <div className="text-[9.5px] font-bold uppercase tracking-widest text-slate-400">
                Best Open Picks Suited For {COMP5_SHORT[activeTargetComp]} Comp · Contribution &amp; Team Drop Fit
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5">
                {compBestPicks.map((p) => (
                  <div
                    key={`cpick-${p.heroId}`}
                    title={`${p.contributionTitle}: ${p.contributionDetail}`}
                    className="rounded-lg bg-[#0A0E17] border border-slate-800 px-2.5 py-2 space-y-1 text-[10px]"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display font-bold text-xs text-white truncate">
                        {p.heroName}
                      </span>
                      <span className="font-mono-num text-[10px] font-bold text-[#00E5FF]">
                        {p.compFitPct}%
                      </span>
                    </div>
                    <div className="text-[9.5px] text-slate-400">
                      {p.lane} · Score {p.totalScore}
                    </div>
                    <div className="text-[9.5px] font-semibold text-violet-200 leading-tight line-clamp-2">
                      {p.contributionTitle}
                    </div>
                    {p.playerDropBadge ? (
                      <div className="text-[9px] font-bold text-emerald-300 truncate">
                        ✓ {p.playerDropBadge}
                      </div>
                    ) : (
                      <div className="text-[9px] text-slate-500">
                        Not in 5P Team Drop
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Hero-by-Hero 5-Comp Suitability & Contribution Analyzer */}
          <div className="space-y-2 pt-2.5 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#00E5FF]">
                  Hero Comp-Suitability &amp; Contribution Analyzer (All 5 Comps)
                </div>
                <p className="text-[10.5px] text-slate-400">
                  Inspect which comp each hero fits best (Poke · Engage · Split · Catch · Defend) and what exact job they contribute.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'yours', label: `Your Draft (${yourHeroContributions.length})` },
                    { id: 'enemy', label: `Enemy AI (${enemyHeroContributions.length})` },
                    { id: 'open', label: `Best Open (${topOpenCompHeroes.length})` },
                    { id: 'search', label: 'Inspect Any Hero' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setContribTab(t.id)}
                    className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                      contribTab === t.id
                        ? 'bg-[#00E5FF]/18 text-[#00E5FF] border-[#00E5FF]/50'
                        : 'bg-[#0A0E17] text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {contribTab === 'search' && (
              <input
                type="text"
                value={heroInspectQuery}
                onChange={(e) => setHeroInspectQuery(e.target.value)}
                placeholder='Search any hero (e.g. "mino", "diggie", "xavier", "fanny", "atlas") to see their 5-comp fit & contribution...'
                className="w-full px-3 py-1.5 rounded-lg bg-[#0A0E17] border border-slate-700 text-xs text-white focus:outline-none focus:border-[#00E5FF]"
              />
            )}

            {activeContribList.length === 0 ? (
              <div className="rounded-lg bg-[#0A0E17] border border-dashed border-slate-800 px-3 py-3 text-center text-[11px] text-slate-400">
                {contribTab === 'yours'
                  ? 'Pick a hero on your team to inspect their 5-comp suitability & contribution — or switch to "Best Open" / "Inspect Any Hero".'
                  : contribTab === 'enemy'
                    ? 'Input an enemy pick (AI predicts their lane automatically) to see their comp contribution.'
                    : 'No matching heroes found.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {activeContribList.map((hc) => (
                  <div
                    key={`hc-${hc.side}-${hc.heroId}`}
                    className="rounded-lg bg-[#0A0E17] border border-slate-800 p-2.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-display font-bold text-sm text-white truncate">
                          {hc.heroName}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[9.5px] font-mono-num text-slate-300">
                          {hc.side !== 'open' && hc.side !== userSide ? `AI:${hc.lane}` : hc.lane}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[9.5px] font-mono-num font-bold">
                        <span className={`px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 ${COMP5_COLOR[hc.bestComp]}`}>
                          Best: {COMP5_SHORT[hc.bestComp]} {hc.bestCompPct}%
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#F5B700]/15 border border-[#F5B700]/40 text-[#F5B700]">
                          {COMP5_SHORT[activeTargetComp]} {hc.targetCompFitPct}%
                        </span>
                      </div>
                    </div>

                    {/* 5-Comp Suitability Mini Bars */}
                    <div className="grid grid-cols-5 gap-1">
                      {COMP5_IDS.map((cid) => {
                        const val = hc.affinities[cid];
                        const isBest = hc.bestComp === cid;
                        return (
                          <div key={`hc-${hc.heroId}-${cid}`} className="text-[9px]">
                            <div className="flex items-center justify-between">
                              <span className={isBest ? 'text-white font-bold' : 'text-slate-500'}>
                                {COMP5_SHORT[cid]}
                              </span>
                              <span className={`font-mono-num ${isBest ? COMP5_COLOR[cid] : 'text-slate-400'}`}>
                                {val}
                              </span>
                            </div>
                            <div className="h-1 rounded-full bg-slate-800 overflow-hidden mt-0.5">
                              <div className={`h-full ${COMP5_BAR[cid]}`} style={{ width: `${val}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Exact Hero Contribution */}
                    <div className="rounded bg-[#111827] border border-slate-800/90 px-2 py-1.5 text-[10.5px] leading-snug">
                      <span className="font-bold text-emerald-300">Contribution: </span>
                      <span className="font-semibold text-white">{hc.contributionTitle}</span>
                      <span className="text-slate-300"> — {hc.contributionDetail}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ROW 1: Live Enemy Comp Predictor (Picks + Bans) & Lav's 5-Comp Counter Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Live Enemy Comp Predictor */}
        <div className="rounded-xl bg-[#0D1320] border border-[#FF2A5F]/35 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#FF2A5F]">
              <Crosshair className="w-3.5 h-3.5" />
              Enemy Comp Predictor ({enemyCompPrediction.enemySide === 'red' ? 'Red' : 'Blue'} Intent)
            </div>
            <span className="px-2 py-0.5 rounded bg-[#FF2A5F]/15 border border-[#FF2A5F]/40 text-[10px] font-mono-num font-bold text-rose-200">
              {COMP5_SHORT[enemyCompPrediction.predictedComp]} · {enemyCompPrediction.confidencePct}% Conf
            </span>
          </div>

          {/* 5 Comp Probability Bars */}
          <div className="grid grid-cols-5 gap-1.5">
            {COMP5_IDS.map((cid) => {
              const pct = enemyCompPrediction.probabilities[cid];
              const isTop = enemyCompPrediction.predictedComp === cid;
              return (
                <div
                  key={`pred-${cid}`}
                  className={`rounded-lg px-2 py-1.5 border ${
                    isTop
                      ? 'bg-[#FF2A5F]/14 border-[#FF2A5F]/55'
                      : 'bg-[#0A0E17] border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between text-[9.5px] font-bold">
                    <span className={isTop ? 'text-white' : 'text-slate-400'}>
                      {COMP5_SHORT[cid]}
                    </span>
                    <span className={`font-mono-num ${isTop ? 'text-[#FF2A5F]' : 'text-slate-400'}`}>
                      {pct}%
                    </span>
                  </div>
                  <div className="h-1 rounded-full bg-slate-800 overflow-hidden mt-1">
                    <div className={`h-full ${COMP5_BAR[cid]}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Counter Pivot Headline */}
          <div className="rounded-lg bg-emerald-500/[0.08] border border-emerald-500/35 px-2.5 py-2 text-[11px] text-emerald-100">
            <span className="font-bold text-emerald-300">Counter Strategy: </span>
            {enemyCompPrediction.counterHeadline}
          </div>

          {/* Pick & Ban Confession Clues */}
          {enemyCompPrediction.clues.length > 0 && (
            <div className="space-y-1">
              <div className="text-[9.5px] font-bold uppercase tracking-widest text-slate-400">
                Detected Pick &amp; Ban Confessions
              </div>
              <div className="flex flex-wrap gap-1.5">
                {enemyCompPrediction.clues.map((clue, idx) => (
                  <span
                    key={`clue-${idx}`}
                    className="px-2 py-0.5 rounded bg-[#0A0E17] border border-slate-800 text-[10px] text-slate-300"
                  >
                    {clue}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Top Available Counter-Comp Heroes */}
          {enemyCompPrediction.recommendedCounterHeroes.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-slate-800/80">
              <div className="text-[9.5px] font-bold uppercase tracking-widest text-slate-400">
                Top Open Counter-Comp Picks For Your Side
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {enemyCompPrediction.recommendedCounterHeroes.map((c) => (
                  <div
                    key={`ctr-${c.heroId}`}
                    className="rounded-lg bg-[#0A0E17] border border-slate-800 px-2 py-1.5 flex items-center justify-between gap-1 text-[10.5px]"
                    title={c.reason}
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-white truncate block">{c.heroName}</span>
                      <span className="text-[9.5px] text-slate-400">{c.lane}</span>
                    </div>
                    <span className={`font-mono-num text-[9.5px] font-bold shrink-0 ${COMP5_COLOR[c.compStyle]}`}>
                      {COMP5_SHORT[c.compStyle]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Lav's 5-Comp Counter Matrix */}
        <div className="rounded-xl bg-[#0D1320] border border-violet-500/35 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-violet-300">
              <Swords className="w-3.5 h-3.5" />
              5-Comp Counter Matrix (What Counters What)
            </div>
            <span className="text-[10px] font-mono-num text-slate-400">
              Each Beats 2 · Loses to 2
            </span>
          </div>

          <div
            className={`rounded-lg p-2.5 border text-[11px] space-y-1 ${
              compMatrix.winner === 'blue'
                ? 'bg-[#00E5FF]/[0.07] border-[#00E5FF]/40'
                : compMatrix.winner === 'red'
                  ? 'bg-[#FF2A5F]/[0.07] border-[#FF2A5F]/40'
                  : 'bg-[#0A0E17] border-slate-800'
            }`}
          >
            <div className="font-display font-bold text-sm text-white">{compMatrix.headline}</div>
            <p className="text-slate-300 leading-snug">{compMatrix.explanation}</p>
          </div>

          {/* 5-Row Counter Cheat Sheet */}
          <div className="space-y-1">
            {COMP5_IDS.map((cid) => {
              const beats = COMP5_BEATS[cid];
              const isEnemyPred = enemyCompPrediction.predictedComp === cid;
              const isCounterRec = enemyCompPrediction.counterComps.includes(cid);
              return (
                <div
                  key={`mat-${cid}`}
                  className={`rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 text-[10.5px] ${
                    isCounterRec
                      ? 'bg-emerald-500/[0.08] border-emerald-500/40'
                      : isEnemyPred
                        ? 'bg-[#FF2A5F]/[0.08] border-[#FF2A5F]/40'
                        : 'bg-[#0A0E17] border-slate-800/90'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className={`font-bold ${COMP5_COLOR[cid]}`}>{COMP5_SHORT[cid]}</span>
                    {isCounterRec && (
                      <span className="text-[8.5px] font-mono-num font-bold uppercase px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
                        PICK THIS
                      </span>
                    )}
                    {isEnemyPred && (
                      <span className="text-[8.5px] font-mono-num font-bold uppercase px-1 py-0.2 rounded bg-[#FF2A5F]/20 text-rose-200">
                        ENEMY
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 font-mono-num text-[10px]">
                    <span className="text-slate-500">counters</span>
                    <ArrowRight className="w-3 h-3 text-slate-500" />
                    <span className={`font-bold ${COMP5_COLOR[beats[0]]}`}>{COMP5_SHORT[beats[0]]}</span>
                    <span className="text-slate-500">&amp;</span>
                    <span className={`font-bold ${COMP5_COLOR[beats[1]]}`}>{COMP5_SHORT[beats[1]]}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ROW 1.5: Probabilistic Enemy Position & Next-Pick Radar (Unknown Enemy Pick Forecaster) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Predicted Enemy Positions (for already-picked enemy heroes) */}
        <div className="rounded-xl bg-[#0D1320] border border-slate-800 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-amber-300">
              <Eye className="w-3.5 h-3.5" />
              Enemy Pick Position Forecast (Locked Picks)
            </div>
            <span className="text-[9.5px] text-slate-400 font-mono-num">
              Probabilistic · Flex-Aware
            </span>
          </div>
          {enemyPositionForecasts.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              No enemy picks locked yet — once enemy picks appear, their probable lane &amp; flex swap % will display here.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {enemyPositionForecasts.map((f) => (
                <div
                  key={`epos-${f.heroId}`}
                  className="rounded-lg bg-[#0A0E17] border border-slate-800 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px]"
                >
                  <span className="font-bold text-white truncate">{f.heroName}</span>
                  <div className="text-right font-mono-num shrink-0">
                    <span className="text-amber-300 font-bold">
                      {f.predictedLane} {f.laneConfidencePct}%
                    </span>
                    {f.altLane && (
                      <span className="text-[9.5px] text-slate-400 block">
                        or {f.altLane} {f.altConfidencePct}%
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Predicted Enemy Next Picks (for unrevealed enemy slots!) */}
        <div className="rounded-xl bg-[#0D1320] border border-[#FF2A5F]/30 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#FF2A5F]">
              <Radar className="w-3.5 h-3.5" />
              Predicted Next Enemy Picks (Unrevealed Slots)
            </div>
            <span className="text-[9.5px] text-slate-400 font-mono-num">
              Open Lanes + Comp + Counters
            </span>
          </div>
          {predictedNextEnemyPicks.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              All 5 enemy heroes are already revealed — zero hidden pick uncertainty remaining.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {predictedNextEnemyPicks.map((p) => (
                <div
                  key={`nexte-${p.heroId}`}
                  title={p.reason}
                  className="rounded-lg bg-[#0A0E17] border border-slate-800 px-2 py-1.5 text-[10px]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-white truncate">{p.heroName}</span>
                    <span className="font-mono-num font-bold text-[#FF2A5F] shrink-0">
                      {p.probabilityPct}%
                    </span>
                  </div>
                  <div className="text-[9.5px] text-slate-400 truncate mt-0.5">
                    {p.predictedLane} · {p.reason}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ROW 2: Guaranteed Lane-Win Pick-Order Formula (When to PICK NOW vs WAIT FOR ENEMY) */}
      <div className="rounded-xl bg-[#0D1320] border border-[#00E5FF]/35 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#00E5FF]">
              <Hourglass className="w-3.5 h-3.5" />
              Guaranteed Lane-Win Pick-Order Formula ({userSide === 'blue' ? 'Blue' : 'Red'} Side Timing)
            </div>
            <p className="text-[10.5px] text-slate-400 mt-0.5 font-mono-num">
              PickNow(L) = 42 + EnemyRevealed(+38) + Counter/FlexEdge + PoolPinch − BlindRisk(EXP -26, Gold -22, JGL -12, Mid -5, Roam -3)
            </p>
          </div>
          <span className="px-2 py-0.5 rounded bg-[#00E5FF]/12 border border-[#00E5FF]/35 text-[10px] font-mono-num font-bold text-[#00E5FF]">
            Sorted: Pick #1 First → Wait Last
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
          {laneTimingPlan.map((item, idx) => {
            const st = LANE_STATUS_STYLE[item.status];
            const canClick = item.status !== 'LOCKED' && Boolean(onSelectRecommendedLane);
            return (
              <div
                key={`timing-${item.lane}`}
                onClick={canClick ? () => onSelectRecommendedLane?.(item.lane) : undefined}
                role={canClick ? 'button' : undefined}
                tabIndex={canClick ? 0 : undefined}
                onKeyDown={
                  canClick
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectRecommendedLane?.(item.lane);
                        }
                      }
                    : undefined
                }
                className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 transition-all ${st.border} ${
                  canClick ? 'cursor-pointer hover:border-[#00E5FF]/70 hover:-translate-y-0.5' : ''
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display font-bold text-sm text-white">
                      {item.status !== 'LOCKED' ? `#${idx + 1} ` : ''}
                      {item.lane}
                    </span>
                    {item.status !== 'LOCKED' && (
                      <span className="font-mono-num text-xs font-extrabold text-white">
                        {item.pickNowScore}
                      </span>
                    )}
                  </div>

                  <span
                    className={`inline-block text-[9px] font-mono-num font-bold uppercase px-1.5 py-0.5 rounded border ${st.badge}`}
                  >
                    {st.label}
                  </span>

                  <p className="text-[10.5px] text-slate-200 leading-snug">{item.verdictText}</p>
                </div>

                <div className="space-y-1 pt-1.5 border-t border-slate-800/80 text-[10px]">
                  {item.topHeroSuggestion && item.status !== 'LOCKED' && (
                    <div className="text-slate-200">
                      <span className="text-slate-400">Best: </span>
                      <strong className="text-white">{item.topHeroSuggestion.heroName}</strong>
                      <span className="ml-1 font-mono-num text-emerald-300 font-bold">
                        {item.predictedWinProbIfPickedNow}%
                      </span>
                    </div>
                  )}
                  {item.playerReadiness && (
                    <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F5B700]/15 border border-[#F5B700]/40 text-[9.5px] font-bold text-[#F5B700]">
                      <Flame className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{item.playerReadiness.badgeText}</span>
                    </div>
                  )}
                  {item.predictedThreatNote && item.status !== 'LOCKED' && (
                    <div className="text-[9.5px] text-rose-300/90 leading-tight">
                      ⚠ {item.predictedThreatNote}
                    </div>
                  )}
                  <div className="text-[9.5px] font-mono-num text-slate-400 leading-tight">
                    {item.formulaBreakdown}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ROW 3: Lav's B1–R5 Complete Slot-by-Slot Rulebook + Strategic Ban Advisor */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
        <div className="lg:col-span-2 rounded-xl p-3.5 bg-[#0D1320] border border-[#F5B700]/35 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#F5B700]">
              <Compass className="w-3.5 h-3.5" />
              B1–R5 Tournament Slot Rulebook (Click Any Turn)
            </span>
            <span
              className={`font-mono-num text-[9.5px] font-bold px-2 py-0.5 rounded border ${
                displayedSlotRule.isYourTurn
                  ? 'bg-emerald-500/18 text-emerald-300 border-emerald-400/50'
                  : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
            >
              {displayedSlotRule.code} · {displayedSlotRule.isYourTurn ? 'YOUR TURN' : 'ENEMY TURN'}
            </span>
          </div>

          {/* Clickable 11-Slot Turn Strip */}
          <div className="flex flex-wrap gap-1">
            {allSlotRules.map((rule) => {
              const isSelected = displayedSlotRule.code === rule.code;
              const isBlueSlot = rule.side === 'blue';
              return (
                <button
                  key={rule.code}
                  type="button"
                  onClick={() =>
                    setSelectedSlotCode(rule.code === activeSlotRule.code ? null : rule.code)
                  }
                  className={`px-2 py-1 rounded text-[10px] font-mono-num font-bold border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#F5B700]/22 text-[#F5B700] border-[#F5B700]/60'
                      : rule.isCurrentTurn
                        ? isBlueSlot
                          ? 'bg-[#00E5FF]/18 text-[#00E5FF] border-[#00E5FF]/50'
                          : 'bg-[#FF2A5F]/18 text-[#FF2A5F] border-[#FF2A5F]/50'
                        : 'bg-[#0A0E17] text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {rule.code}
                  {rule.isCurrentTurn ? ' ●' : ''}
                </button>
              );
            })}
          </div>

          {/* Active / Inspected Slot Rule Details */}
          <div className="rounded-lg bg-[#0A0E17] border border-slate-800 p-2.5 space-y-1.5 text-[11px]">
            <div className="font-display font-bold text-sm text-white">
              {displayedSlotRule.title}
            </div>
            <p className="text-slate-300 leading-snug">{displayedSlotRule.objective}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[10.5px]">
              <div className="rounded bg-emerald-500/[0.08] border border-emerald-500/30 px-2 py-1.5 text-emerald-100">
                <strong className="text-emerald-300">DO: </strong>
                {displayedSlotRule.doRule}
              </div>
              <div className="rounded bg-[#FF2A5F]/[0.08] border border-[#FF2A5F]/30 px-2 py-1.5 text-rose-100">
                <strong className="text-[#FF2A5F]">AVOID: </strong>
                {displayedSlotRule.avoidRule}
              </div>
            </div>
          </div>
        </div>

        {/* Strategic Ban / Bait Theory */}
        <div className="rounded-xl p-3.5 bg-[#0D1320] border border-emerald-500/35 flex flex-col justify-between gap-2">
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">
              <Shield className="w-3.5 h-3.5" />
              Strategic Counter-Ban &amp; Pinch Theory
            </div>
            <p className="text-[11px] text-slate-200 leading-relaxed">
              {framework.strategicBanTip}
            </p>
          </div>
          <div className="space-y-1.5 pt-2 border-t border-slate-800/80 text-[10px]">
            <div className="flex items-center gap-1.5 text-emerald-300/90">
              <Target className="w-3 h-3 shrink-0" />
              <span>Phase 1: Control OP/Flex · Phase 2: Pinch open enemy lanes &amp; block counters.</span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-400">
              <Layers className="w-3 h-3 text-violet-300 shrink-0" />
              <span>Rule: Draft cohesive 5-Comp identities, not 5 disconnected comfort picks.</span>
            </div>
          </div>
        </div>
      </div>

      {/* ROW 4: Side-by-Side Blue vs Red Pro Draft Blueprints */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <TeamBlueprintCard team={framework.blue} isUserSide={userSide === 'blue'} />
        <TeamBlueprintCard team={framework.red} isUserSide={userSide === 'red'} />
      </div>

      {/* Compact Macro Reference Footer */}
      <div className="rounded-lg bg-[#0A0E17]/90 border border-slate-800/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-400">
        <span className="inline-flex items-center gap-1.5 text-slate-300 font-semibold">
          <Sparkles className="w-3.5 h-3.5 text-[#F5B700]" />
          Lav 5-Comp Counter Rule:
        </span>
        <span className="font-mono-num">
          <strong className="text-[#FF2A5F]">Engage</strong> &gt; Poke/Split ·{' '}
          <strong className="text-violet-300">Protect</strong> &gt; Engage/Catch ·{' '}
          <strong className="text-sky-300">Poke</strong> &gt; Protect/Catch ·{' '}
          <strong className="text-emerald-300">Split</strong> &gt; Poke/Protect ·{' '}
          <strong className="text-amber-300">Catch</strong> &gt; Engage/Split
        </span>
      </div>
    </section>
  );
};
