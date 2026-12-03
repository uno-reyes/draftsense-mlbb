import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Flame,
  Layers,
  Shield,
  Sparkles,
  Swords,
  Target,
  Zap,
} from 'lucide-react';
import type {
  DraftSlot,
  Hero,
  HeroBuildPlan,
  RankBracket,
  TeamSide,
} from '../types/draft';
import {
  predictAllLaneMatchups,
  predictEnemyNextPicks,
  predictTeamLaning,
} from '../utils/predictionEngine';
import { generateCombinedBuildAnalysis } from '../utils/buildEngine';
import {
  HeroAvatar,
  LANE_COLORS,
  LaneIcon,
  TierBadge,
} from './HeroAvatar';

interface BuildsAndLaningHubProps {
  heroes: Hero[];
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  bannedHeroIds: Set<string>;
  userSide: TeamSide;
  userSlotIndex: number | null;
  onQuickFill: () => void;
}

type BuildFilter = 'all' | 'ally' | 'enemy' | 'user';

const SLOT_BADGE: Record<
  HeroBuildPlan['items'][number]['slotType'],
  { label: string; className: string }
> = {
  boots: {
    label: 'Boots',
    className: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  },
  core: {
    label: 'Core',
    className: 'bg-slate-700/60 text-slate-200 border-slate-600/80',
  },
  counter: {
    label: 'Counter',
    className: 'bg-[#F5B700]/18 text-[#F5B700] border-[#F5B700]/50',
  },
  defense: {
    label: 'Defense',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  },
};

export const BuildsAndLaningHub: React.FC<BuildsAndLaningHubProps> = ({
  heroes,
  heroMap,
  bracket,
  blueSlots,
  redSlots,
  bannedHeroIds,
  userSide,
  userSlotIndex,
  onQuickFill,
}) => {
  const [buildFilter, setBuildFilter] = useState<BuildFilter>('all');

  const enemyForecast = useMemo(
    () =>
      predictEnemyNextPicks({
        allySide: userSide,
        blueSlots,
        redSlots,
        bannedIds: bannedHeroIds,
        heroes,
        bracket,
        topPerLane: 3,
      }),
    [userSide, blueSlots, redSlots, bannedHeroIds, heroes, bracket]
  );

  const blueFlex = useMemo(
    () => predictTeamLaning(blueSlots, heroMap),
    [blueSlots, heroMap]
  );
  const redFlex = useMemo(
    () => predictTeamLaning(redSlots, heroMap),
    [redSlots, heroMap]
  );

  const laneMatchups = useMemo(
    () => predictAllLaneMatchups(blueSlots, redSlots, heroMap, bracket),
    [blueSlots, redSlots, heroMap, bracket]
  );

  const buildReport = useMemo(
    () =>
      generateCombinedBuildAnalysis({
        blueSlots,
        redSlots,
        heroMap,
        userSide,
        userSlotIndex,
      }),
    [blueSlots, redSlots, heroMap, userSide, userSlotIndex]
  );

  const allyBuilds =
    userSide === 'blue' ? buildReport.blueBuilds : buildReport.redBuilds;
  const enemyBuilds =
    userSide === 'blue' ? buildReport.redBuilds : buildReport.blueBuilds;
  const userBuild = allyBuilds.find((b) => b.isUserHero) ?? null;

  const visibleBuilds = useMemo(() => {
    if (buildFilter === 'user') return userBuild ? [userBuild] : allyBuilds.slice(0, 1);
    if (buildFilter === 'ally') return allyBuilds;
    if (buildFilter === 'enemy') return enemyBuilds;
    return [...allyBuilds, ...enemyBuilds];
  }, [buildFilter, allyBuilds, enemyBuilds, userBuild]);

  const hasAnyDrafted = buildReport.blueBuilds.length + buildReport.redBuilds.length > 0;
  const ambiguousFlexes = [
    ...blueFlex.filter((f) => f.isAmbiguousFlex).map((f) => ({ ...f, side: 'blue' as TeamSide })),
    ...redFlex.filter((f) => f.isAmbiguousFlex).map((f) => ({ ...f, side: 'red' as TeamSide })),
  ];

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <section className="hud-panel rounded-xl p-4 border border-[#00E5FF]/25 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40 text-[10px] font-mono-num font-bold uppercase tracking-wider">
              PRECISION TELEMETRY
            </span>
            <h2 className="font-display text-lg sm:text-xl font-bold uppercase tracking-wide text-white">
              Enemy Pick Predictor, Laning Forecast &amp; Counter-Build Engine
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Predicts enemy next-pick probabilities, solves flex-lane ambiguity, forecasts 1v1 lane win rates, and generates reactive 6-item builds + combination team itemization.
          </p>
        </div>

        {!hasAnyDrafted && (
          <button
            type="button"
            onClick={onQuickFill}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] hover:brightness-110 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5 fill-current" />
            Load 5v5 Meta Draft To Preview
          </button>
        )}
      </section>

      {/* 1. Enemy Next-Pick Probability Predictor */}
      <section className="hud-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-[#FF2A5F]" />
            <h3 className="font-display text-base font-bold uppercase tracking-wider text-white">
              Enemy Next-Pick Probability Forecast
            </h3>
          </div>
          <span className="text-[11px] font-mono-num text-slate-400">
            {enemyForecast.openEnemyLanes.length > 0
              ? `Open Enemy Lanes: ${enemyForecast.openEnemyLanes.join(', ')}`
              : 'All 5 Enemy Picks Locked In'}
          </span>
        </div>

        {enemyForecast.openEnemyLanes.length === 0 ? (
          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            All 5 enemy heroes are locked in — full laning matchups and reactive counter-builds below are calculated with 100% draft certainty!
          </div>
        ) : (
          <div className="space-y-3">
            {/* Overall Most Likely Next Enemy Picks */}
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                Highest-Probability Incoming Enemy Picks (Ranked by Counter Threat + Meta Priority + Synergy)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {enemyForecast.overallTopPredictions.map((pred) => (
                  <div
                    key={`epred-${pred.hero.id}`}
                    className="rounded-xl bg-[#0D1320] border border-[#FF2A5F]/30 p-2.5 flex items-center gap-2.5"
                  >
                    <HeroAvatar hero={pred.hero} size="md" ringColor="#FF2A5F" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-display font-bold text-sm text-white truncate">
                          {pred.hero.name}
                        </span>
                        <span className="font-mono-num text-sm font-extrabold text-[#FF2A5F]">
                          {pred.probability.toFixed(1)}%
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span
                          className={`inline-flex items-center gap-0.5 text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${LANE_COLORS[pred.predictedLane]}`}
                        >
                          <LaneIcon lane={pred.predictedLane} className="w-2.5 h-2.5" />
                          {pred.predictedLane}
                        </span>
                        <TierBadge tier={pred.hero.stats[bracket].tier} compact />
                        {pred.counterThreatScore >= 65 && (
                          <span className="text-[9.5px] font-bold text-amber-300 ml-auto">
                            Counter Threat!
                          </span>
                        )}
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1.5">
                        <div
                          className="h-full bg-gradient-to-r from-[#FF2A5F] to-amber-400 rounded-full"
                          style={{ width: `${Math.min(100, pred.probability * 2.2)}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-slate-400 truncate mt-1">
                        {pred.reasons.join(' · ')}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Per-Open-Lane Probability Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2">
              {enemyForecast.laneForecasts.map((lf) => (
                <div
                  key={`lf-${lf.lane}`}
                  className="rounded-lg bg-[#0B101D] border border-slate-800 p-2.5 space-y-1.5"
                >
                  <div className="flex items-center gap-1 text-xs font-bold uppercase text-slate-200">
                    <LaneIcon lane={lf.lane} className="w-3.5 h-3.5 text-[#FF2A5F]" />
                    <span>Open {lf.lane}</span>
                  </div>
                  {lf.candidates.map((c) => (
                    <div
                      key={`${lf.lane}-${c.hero.id}`}
                      className="flex items-center justify-between gap-1.5 text-[11px]"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <HeroAvatar hero={c.hero} size="xs" />
                        <span className="text-slate-200 truncate">{c.hero.name}</span>
                      </div>
                      <span className="font-mono-num font-bold text-[#FF2A5F] shrink-0">
                        {c.probability.toFixed(0)}%
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Hero Laning Prediction & 5-Lane Matchup Forecast */}
      <section className="hud-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-[#00E5FF]" />
            <h3 className="font-display text-base font-bold uppercase tracking-wider text-white">
              Predicted Hero Laning &amp; 5-Lane Matchup Odds
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            Solves multi-lane flex ambiguity &amp; 0–5 min lane win rates
          </span>
        </div>

        {/* Flex Lane Ambiguity Alerts */}
        {ambiguousFlexes.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {ambiguousFlexes.map((fx) => (
              <div
                key={`flex-${fx.side}-${fx.heroId}`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] ${
                  fx.side === 'blue'
                    ? 'bg-[#00E5FF]/10 border-[#00E5FF]/35 text-cyan-200'
                    : 'bg-[#FF2A5F]/10 border-[#FF2A5F]/35 text-rose-200'
                }`}
              >
                <Sparkles className="w-3 h-3 shrink-0" />
                <span className="font-bold">{fx.heroName} Flex:</span>
                <span className="font-mono-num">
                  {fx.confidence}% {fx.predictedLane}
                  {fx.altLane ? ` / ${fx.altConfidence}% ${fx.altLane}` : ''}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
          {laneMatchups.map((lm) => (
            <div
              key={`lane-pred-${lm.lane}`}
              className="rounded-xl bg-[#0D1320] border border-slate-800 p-3 flex flex-col justify-between space-y-2.5"
            >
              <div>
                <div className="flex items-center justify-between gap-1 mb-2">
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${LANE_COLORS[lm.lane]}`}
                  >
                    <LaneIcon lane={lm.lane} className="w-3 h-3" />
                    {lm.lane}
                  </span>
                  <span
                    className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded ${
                      lm.killThreat === 'High'
                        ? 'bg-[#FF2A5F]/20 text-[#FF2A5F]'
                        : lm.killThreat === 'Medium'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {lm.killThreat} Kill Threat
                  </span>
                </div>

                {/* Blue vs Red Faceoff */}
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex flex-col items-center w-[44%] text-center">
                    {lm.blueHero ? (
                      <>
                        <HeroAvatar hero={lm.blueHero} size="sm" ringColor="#00E5FF" />
                        <span className="text-[11px] font-bold text-[#00E5FF] truncate max-w-full mt-1">
                          {lm.blueHero.name}
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] text-slate-500 py-3">Open</span>
                    )}
                  </div>

                  <Swords className="w-3.5 h-3.5 text-slate-600 shrink-0" />

                  <div className="flex flex-col items-center w-[44%] text-center">
                    {lm.redHero ? (
                      <>
                        <HeroAvatar hero={lm.redHero} size="sm" ringColor="#FF2A5F" />
                        <span className="text-[11px] font-bold text-[#FF2A5F] truncate max-w-full mt-1">
                          {lm.redHero.name}
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] text-slate-500 py-3">Open</span>
                    )}
                  </div>
                </div>

                {/* Lane Win Prob Bar */}
                <div className="mt-2">
                  <div className="flex justify-between text-[10px] font-mono-num font-bold mb-0.5">
                    <span className="text-[#00E5FF]">{lm.blueLaneWinProb}%</span>
                    <span className="text-slate-500 font-normal">Lane Edge</span>
                    <span className="text-[#FF2A5F]">{lm.redLaneWinProb}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#FF2A5F]/80 overflow-hidden">
                    <div
                      className="h-full bg-[#00E5FF] transition-all duration-300"
                      style={{ width: `${lm.blueLaneWinProb}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1 pt-2 border-t border-slate-800/80 text-[10.5px] leading-snug">
                <p className="text-slate-200">{lm.summary}</p>
                <p className="text-slate-400">
                  <span className="text-[#F5B700] font-semibold">Tip: </span>
                  {lm.earlyTip}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Combination Build Audit + Dynamic 6-Item Builds & Counter-Builds */}
      <section className="hud-panel rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#F5B700]" />
            <h3 className="font-display text-base sm:text-lg font-bold uppercase tracking-wider text-white">
              Dynamic Hero Builds, Counter-Builds &amp; Team Combination Build
            </h3>
          </div>

          <div className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-800">
            {(
              [
                { id: 'all', label: `All (${allyBuilds.length + enemyBuilds.length})` },
                { id: 'ally', label: `Allies (${allyBuilds.length})` },
                { id: 'enemy', label: `Enemies (${enemyBuilds.length})` },
                ...(userBuild ? [{ id: 'user' as BuildFilter, label: `My Build (${userBuild.hero.name})` }] : []),
              ] as { id: BuildFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBuildFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  buildFilter === tab.id
                    ? 'bg-[#F5B700]/20 text-[#F5B700] border border-[#F5B700]/45'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Combination Build Synergy Insights (Enemy + Ally + User) */}
        {buildReport.combinationInsights.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {buildReport.combinationInsights.map((insight) => (
              <div
                key={insight.id}
                className={`rounded-xl p-3 border text-xs ${
                  insight.severity === 'good'
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                    : insight.severity === 'warning'
                      ? 'bg-[#F5B700]/10 border-[#F5B700]/40 text-amber-100'
                      : 'bg-[#FF2A5F]/10 border-[#FF2A5F]/35 text-rose-100'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold mb-1">
                  {insight.severity === 'good' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : insight.severity === 'warning' ? (
                    <AlertTriangle className="w-4 h-4 text-[#F5B700] shrink-0" />
                  ) : (
                    <Flame className="w-4 h-4 text-[#FF2A5F] shrink-0" />
                  )}
                  <span>{insight.title}</span>
                </div>
                <p className="text-[11px] opacity-90 leading-relaxed">{insight.detail}</p>
              </div>
            ))}
          </div>
        )}

        {/* Individual Reactive 6-Item Hero Build Cards */}
        {visibleBuilds.length === 0 ? (
          <div className="text-center py-8 text-sm text-slate-400">
            Draft heroes in <strong>5v5 Arena</strong> or <strong>Solo-Q Assistant</strong> to generate tailored 6-item builds, emblems, battle spells, and counter-build swaps.
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            {visibleBuilds.map((plan) => {
              const isBlue = plan.side === 'blue';
              return (
                <div
                  key={`build-${plan.side}-${plan.hero.id}`}
                  className={`rounded-xl p-3.5 border ${
                    plan.isUserHero
                      ? 'bg-[#F5B700]/[0.06] border-[#F5B700]/60 hud-glow-gold'
                      : isBlue
                        ? 'bg-[#0D1320] border-[#00E5FF]/30'
                        : 'bg-[#0D1320] border-[#FF2A5F]/30'
                  }`}
                >
                  {/* Card Top Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
                    <div className="flex items-center gap-2.5">
                      <HeroAvatar
                        hero={plan.hero}
                        size="md"
                        ringColor={plan.isUserHero ? '#F5B700' : isBlue ? '#00E5FF' : '#FF2A5F'}
                      />
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-display text-base font-bold text-white">
                            {plan.hero.name}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${LANE_COLORS[plan.lane]}`}
                          >
                            {plan.lane}
                          </span>
                          <span
                            className={`text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded ${
                              plan.isUserHero
                                ? 'bg-[#F5B700] text-[#0A0E17]'
                                : isBlue
                                  ? 'bg-[#00E5FF]/15 text-[#00E5FF]'
                                  : 'bg-[#FF2A5F]/15 text-[#FF2A5F]'
                            }`}
                          >
                            {plan.isUserHero
                              ? 'YOUR BUILD'
                              : isBlue
                                ? 'BLUE'
                                : 'RED'}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5">
                          {plan.emblem}
                        </div>
                      </div>
                    </div>

                    {/* Battle Spell Badge */}
                    <div className="text-right">
                      <div className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-500/15 border border-indigo-400/40 text-indigo-200 text-xs font-bold">
                        <Shield className="w-3 h-3" />
                        {plan.battleSpell}
                      </div>
                      <div className="text-[9.5px] text-slate-400 mt-0.5 max-w-[200px] truncate">
                        {plan.battleSpellReason}
                      </div>
                    </div>
                  </div>

                  {/* 6-Item Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2.5">
                    {plan.items.map((item, idx) => (
                      <div
                        key={`${plan.hero.id}-${item.name}`}
                        className={`rounded-lg p-2 border flex flex-col justify-between ${
                          item.slotType === 'counter'
                            ? 'bg-[#F5B700]/[0.07] border-[#F5B700]/45'
                            : 'bg-[#121826] border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-[11.5px] font-bold text-white leading-tight">
                            {idx + 1}. {item.name}
                          </span>
                          <span
                            className={`shrink-0 text-[8.5px] font-bold uppercase px-1 py-0.5 rounded border ${SLOT_BADGE[item.slotType].className}`}
                          >
                            {SLOT_BADGE[item.slotType].label}
                          </span>
                        </div>
                        <p className="text-[9.5px] text-slate-400 mt-1 leading-snug">
                          {item.reason}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Build Timing / Synergy Footer */}
                  <div className="mt-2.5 pt-2 border-t border-slate-800/80 text-[10.5px] text-slate-300">
                    <span className="text-[#00E5FF] font-semibold">Build Timing: </span>
                    {plan.playstyleNote}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
