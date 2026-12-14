import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Crosshair,
  Flame,
  Layers,
  Loader2,
  Sparkles,
  Swords,
  Target,
  Zap,
} from 'lucide-react';
import type {
  AiBuildPrecisionAdvice,
  AiBuildScenarioFocus,
  BuildArchetypeOverride,
  DraftSlot,
  Hero,
  HeroBuildPlan,
  Lane,
  RankBracket,
  TeamSide,
} from '../types/draft';
import {
  evaluateHeroInAll5Lanes,
  predictAllLaneMatchups,
  predictEnemyNextPicks,
  predictTeamLaning,
} from '../utils/predictionEngine';
import { LANES } from '../data/metaLoader';
import { generateCombinedBuildAnalysis } from '../utils/buildEngine';
import { getHeroCombatProfile } from '../utils/combatMechanics';
import { generateAiBuildPrecision } from '../utils/geminiCoach';
import {
  HeroAvatar,
  LANE_COLORS,
  LaneIcon,
  TierBadge,
} from './HeroAvatar';
import {
  EmblemCrestBadge,
  ItemCategoryIcon,
  SpellIconBadge,
} from './LoadoutIcons';

interface BuildsAndLaningHubProps {
  heroes: Hero[];
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
  draftContext?: 'arena' | 'soloq';
  onSwitchDraftContext?: (ctx: 'arena' | 'soloq') => void;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  bannedHeroIds: Set<string>;
  enemyBanIds?: string[];
  userSide: TeamSide;
  userSlotIndex: number | null;
  initialBuildFilter?: BuildFilter;
  onQuickFill: () => void;
  onApplyPredictedLanes?: (
    side: TeamSide,
    assignments: { heroId: string; lane: Lane }[]
  ) => void;
  onChangeSlotLane?: (side: TeamSide, slotIndex: number, lane: Lane) => void;
}

type BuildFilter = 'all' | 'ally' | 'enemy' | 'user';
type BuildsSubTab = 'builds' | 'laning' | 'predictor';

const SCENARIO_FOCUS_OPTIONS: { id: AiBuildScenarioFocus; label: string; hint: string }[] = [
  { id: 'balanced', label: 'Balanced Match', hint: 'Standard competitive game pace' },
  { id: 'ahead_snowball', label: 'Ahead / Snowball', hint: 'Press early damage & penetration to close fast' },
  { id: 'behind_defend', label: 'Behind / Defend', hint: 'Prioritize survival & high-ground wave-clear' },
  { id: 'teamfight_objective', label: '5v5 Objectives', hint: 'Optimize for Turtle & Lord teamfight brawls' },
  { id: 'split_duel', label: '1-3-1 Split / 1v1', hint: 'Maximize side-lane 1v1 duel & turret melt' },
];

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
  draftContext = 'arena',
  onSwitchDraftContext,
  blueSlots,
  redSlots,
  bannedHeroIds,
  enemyBanIds = [],
  userSide,
  userSlotIndex,
  initialBuildFilter,
  onQuickFill,
  onApplyPredictedLanes,
  onChangeSlotLane,
}) => {
  const [subTab, setSubTab] = useState<BuildsSubTab>('builds');
  const [buildFilter, setBuildFilter] = useState<BuildFilter>(initialBuildFilter ?? 'all');

  useEffect(() => {
    if (initialBuildFilter) {
      setBuildFilter(initialBuildFilter);
      setSubTab('builds');
    }
  }, [initialBuildFilter]);

  useEffect(() => {
    if (draftContext === 'arena' && buildFilter === 'user') {
      setBuildFilter('all');
    }
  }, [draftContext, buildFilter]);
  const [scenarioFocus, setScenarioFocus] = useState<AiBuildScenarioFocus>('balanced');
  const [archetypeOverrides, setArchetypeOverrides] = useState<Record<string, BuildArchetypeOverride>>({});
  const [expandedDetailsKeys, setExpandedDetailsKeys] = useState<Record<string, boolean>>({});
  const [copiedLoadoutKey, setCopiedLoadoutKey] = useState<string | null>(null);
  const [viabilityHeroKey, setViabilityHeroKey] = useState<string | null>(null);

  const handleCopyLoadout = (plan: HeroBuildPlan, key: string) => {
    const itemsLine = plan.items.map((it) => `${it.name}${it.estMinuteLabel ? ` (${it.estMinuteLabel})` : ''}`).join(' → ');
    const text = `${plan.hero.name} (${plan.lane}) | Spell: ${plan.battleSpell}${plan.roamBlessing ? ` [${plan.roamBlessing.name}]` : ''} | ${plan.emblem} | Build: ${itemsLine}`;
    try {
      navigator.clipboard?.writeText(text);
    } catch {
      // ignore clipboard restriction
    }
    setCopiedLoadoutKey(key);
    window.setTimeout(() => {
      setCopiedLoadoutKey((cur) => (cur === key ? null : cur));
    }, 1800);
  };

  // Optional Per-Hero AI Precision Build, Emblem & Battle Spell state
  const [aiAdviceByKey, setAiAdviceByKey] = useState<
    Record<string, { data: AiBuildPrecisionAdvice; notice?: string }>
  >({});
  const [aiLoadingKey, setAiLoadingKey] = useState<string | null>(null);
  const [batchAiLoading, setBatchAiLoading] = useState(false);

  const enemySide: TeamSide = userSide === 'blue' ? 'red' : 'blue';

  const enemyForecast = useMemo(
    () =>
      predictEnemyNextPicks({
        allySide: userSide,
        blueSlots,
        redSlots,
        bannedIds: bannedHeroIds,
        enemyBanIds,
        heroes,
        bracket,
        topPerLane: 3,
      }),
    [userSide, blueSlots, redSlots, bannedHeroIds, enemyBanIds, heroes, bracket]
  );

  const blueFlex = useMemo(
    () => predictTeamLaning(blueSlots, heroMap, redSlots, bracket),
    [blueSlots, heroMap, redSlots, bracket]
  );
  const redFlex = useMemo(
    () => predictTeamLaning(redSlots, heroMap, blueSlots, bracket),
    [redSlots, heroMap, blueSlots, bracket]
  );

  const enemyFlex = enemySide === 'red' ? redFlex : blueFlex;

  const allDraftedHeroes = useMemo(() => {
    const list: { key: string; side: TeamSide; slotIndex: number; lane: Lane; hero: Hero }[] = [];
    for (const s of blueSlots) {
      const h = s.heroId ? heroMap.get(s.heroId) : null;
      if (h) list.push({ key: `blue-${s.slotIndex}`, side: 'blue', slotIndex: s.slotIndex, lane: s.lane, hero: h });
    }
    for (const s of redSlots) {
      const h = s.heroId ? heroMap.get(s.heroId) : null;
      if (h) list.push({ key: `red-${s.slotIndex}`, side: 'red', slotIndex: s.slotIndex, lane: s.lane, hero: h });
    }
    return list;
  }, [blueSlots, redSlots, heroMap]);

  const activeViabilityTarget = useMemo(() => {
    if (viabilityHeroKey) {
      const found = allDraftedHeroes.find((d) => d.key === viabilityHeroKey);
      if (found) return found;
    }
    if (userSlotIndex !== null) {
      const userMatch = allDraftedHeroes.find(
        (d) => d.side === userSide && d.slotIndex === userSlotIndex
      );
      if (userMatch) return userMatch;
    }
    return allDraftedHeroes[0] ?? null;
  }, [viabilityHeroKey, allDraftedHeroes, userSide, userSlotIndex]);

  const hero5LaneViability = useMemo(() => {
    if (!activeViabilityTarget) return [];
    return evaluateHeroInAll5Lanes({
      hero: activeViabilityTarget.hero,
      side: activeViabilityTarget.side,
      allySlots: activeViabilityTarget.side === 'blue' ? blueSlots : redSlots,
      enemySlots: activeViabilityTarget.side === 'blue' ? redSlots : blueSlots,
      heroMap,
      bracket,
    });
  }, [activeViabilityTarget, blueSlots, redSlots, heroMap, bracket]);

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
        archetypeOverrides,
        scenarioFocus,
      }),
    [blueSlots, redSlots, heroMap, userSide, userSlotIndex, archetypeOverrides, scenarioFocus]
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

  const handleRunAiBuildPrecision = async (plan: HeroBuildPlan) => {
    const cacheKey = `${plan.side}-${plan.hero.id}-${scenarioFocus}-${plan.buildArchetype ?? 'auto'}`;
    setAiLoadingKey(cacheKey);
    try {
      const ownSlots = plan.side === 'blue' ? blueSlots : redSlots;
      const oppSlots = plan.side === 'blue' ? redSlots : blueSlots;
      const ownHeroes = ownSlots
        .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
        .filter((h): h is Hero => h !== null);
      const oppHeroes = oppSlots
        .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
        .filter((h): h is Hero => h !== null);

      const res = await generateAiBuildPrecision({
        plan,
        allyHeroes: ownHeroes,
        enemyHeroes: oppHeroes,
        bracket,
        scenarioFocus,
      });
      setAiAdviceByKey((prev) => ({ ...prev, [cacheKey]: res }));
    } finally {
      setAiLoadingKey(null);
    }
  };

  const handleRunAiForMyTeam = async () => {
    if (allyBuilds.length === 0 || batchAiLoading) return;
    setBatchAiLoading(true);
    try {
      for (const plan of allyBuilds) {
        await handleRunAiBuildPrecision(plan);
      }
    } finally {
      setBatchAiLoading(false);
    }
  };

  const allyReadiness = useMemo(() => {
    let tankCount = 0;
    let semiCount = 0;
    let dmgCount = 0;
    let physCount = 0;
    let magicCount = 0;
    let antiHealCount = 0;

    for (const plan of allyBuilds) {
      if (plan.buildArchetype === 'tank' || plan.buildArchetype === 'support') tankCount++;
      else if (plan.buildArchetype === 'semi') semiCount++;
      else dmgCount++;

      if (plan.hero.damageType === 'Physical') physCount++;
      else if (plan.hero.damageType === 'Magic') magicCount++;
      else {
        physCount += 0.5;
        magicCount += 0.5;
      }

      const hasAntiHeal = plan.items.some(
        (it) =>
          it.name.includes('Dominance Ice') ||
          it.name.includes('Sea Halberd') ||
          it.name.includes('Glowing Wand')
      );
      if (hasAntiHeal) antiHealCount++;
    }

    return {
      total: allyBuilds.length,
      tankCount,
      semiCount,
      dmgCount,
      physCount: Math.round(physCount),
      magicCount: Math.round(magicCount),
      antiHealCount,
    };
  }, [allyBuilds]);

  return (
    <div className="space-y-4">
      {/* Compact Unified Header + 3-Tab Sub-Navigation (Slimmed so builds appear above the fold!) */}
      <section className="hud-panel rounded-xl px-3.5 py-2.5 border border-violet-500/35 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-base sm:text-lg font-bold uppercase tracking-wide text-white">
              Builds, Emblems &amp; Lanes
            </h2>
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 text-[9.5px] font-mono-num font-bold">
              PATCH 2.2.23 · 133 HEROES
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onSwitchDraftContext && (
              <div
                className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80"
                role="group"
                aria-label="Draft Source Workspace"
              >
                <button
                  type="button"
                  onClick={() => onSwitchDraftContext('arena')}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                    draftContext === 'arena'
                      ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  5v5 Draft
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchDraftContext('soloq')}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                    draftContext === 'soloq'
                      ? 'bg-[#F5B700]/22 text-[#F5B700] border border-[#F5B700]/55'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  Solo-Q Lobby
                </button>
              </div>
            )}
            {!hasAnyDrafted && (
              <button
                type="button"
                onClick={onQuickFill}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] hover:brightness-110 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                {draftContext === 'soloq' ? 'Simulate Solo-Q Lobby' : 'Load 5v5 Meta Draft'}
              </button>
            )}
          </div>
        </div>

        {/* Clean 3-Tab Bar: Keeps Builds, 1v1 Laning, and Enemy Predictor cleanly separated */}
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-800/80"
          role="tablist"
          aria-label="Builds and Laning Sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'builds'}
            onClick={() => setSubTab('builds')}
            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
              subTab === 'builds'
                ? 'bg-[#F5B700]/16 border-[#F5B700]/65 text-white shadow-[0_0_14px_rgba(245,183,0,0.14)]'
                : 'bg-[#0D1320] border-slate-800 text-slate-400 hover:text-white hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#F5B700]" />
              <div>
                <div className="font-display font-bold text-sm leading-tight">
                  1. Builds, Emblems &amp; Spells
                </div>
                <div className="text-[10px] opacity-80">
                  6-Item + Talents + Optional AI Precision
                </div>
              </div>
            </div>
            <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-[#F5B700]">
              {allyBuilds.length + enemyBuilds.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'laning'}
            onClick={() => setSubTab('laning')}
            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
              subTab === 'laning'
                ? 'bg-[#00E5FF]/16 border-[#00E5FF]/65 text-white shadow-[0_0_14px_rgba(0,229,255,0.14)]'
                : 'bg-[#0D1320] border-slate-800 text-slate-400 hover:text-white hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-2">
              <Swords className="w-4 h-4 text-[#00E5FF]" />
              <div>
                <div className="font-display font-bold text-sm leading-tight">
                  2. 1v1 Lane Matchups &amp; 5-Lane Fit
                </div>
                <div className="text-[10px] opacity-80">
                  Lane Win % + Any-Hero Flex Viability
                </div>
              </div>
            </div>
            <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-[#00E5FF]">
              5 Lanes
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'predictor'}
            onClick={() => setSubTab('predictor')}
            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
              subTab === 'predictor'
                ? 'bg-[#FF2A5F]/16 border-[#FF2A5F]/65 text-white shadow-[0_0_14px_rgba(255,42,95,0.14)]'
                : 'bg-[#0D1320] border-slate-800 text-slate-400 hover:text-white hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-[#FF2A5F]" />
              <div>
                <div className="font-display font-bold text-sm leading-tight">
                  3. Enemy Next-Pick &amp; Flex Solver
                </div>
                <div className="text-[10px] opacity-80">
                  Incoming Threat % + AI Enemy Lane Guess
                </div>
              </div>
            </div>
            <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-rose-300">
              {enemyForecast.openEnemyLanes.length} Open
            </span>
          </button>
        </div>
      </section>

      {/* ========================================================================
          TAB 1 (DEFAULT): BUILDS, EMBLEMS, BATTLE SPELLS + OPTIONAL AI PRECISION
         ======================================================================== */}
      {subTab === 'builds' && (
        <section className="hud-panel rounded-xl p-4 space-y-4">
          {/* Connected Build Filter + Match Scenario Context Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
            {/* Left: Team Filter */}
            <div className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-800">
              {(
                [
                  { id: 'all', label: `All (${allyBuilds.length + enemyBuilds.length})` },
                  { id: 'ally', label: `Your Team (${allyBuilds.length})` },
                  { id: 'enemy', label: `Enemy (${enemyBuilds.length})` },
                  ...(userBuild ? [{ id: 'user' as BuildFilter, label: `My Build (${userBuild.hero.name})` }] : []),
                ] as { id: BuildFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBuildFilter(tab.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    buildFilter === tab.id
                      ? 'bg-[#F5B700]/20 text-[#F5B700] border border-[#F5B700]/45'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Right: Match Scenario Focus + 1-Click Team AI Optimize */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-violet-300 mr-0.5">
                AI Scenario Focus:
              </span>
              {SCENARIO_FOCUS_OPTIONS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setScenarioFocus(sc.id)}
                  title={sc.hint}
                  className={`px-2 py-1 rounded-md text-[10.5px] font-bold border transition-colors cursor-pointer ${
                    scenarioFocus === sc.id
                      ? 'bg-violet-500/22 text-violet-200 border-violet-400/60'
                      : 'bg-[#0A0E17] text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {sc.label}
                </button>
              ))}
              {allyBuilds.length > 0 && (
                <button
                  type="button"
                  onClick={handleRunAiForMyTeam}
                  disabled={batchAiLoading || aiLoadingKey !== null}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10.5px] font-bold bg-gradient-to-r from-[#F5B700]/25 to-violet-500/25 text-amber-100 border border-[#F5B700]/55 hover:brightness-125 transition-all cursor-pointer disabled:opacity-50 ml-1"
                  title="Run Gemini AI precision build, emblem & battle spell optimization across all drafted teammates"
                >
                  {batchAiLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F5B700]" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[#F5B700]" />
                  )}
                  <span>
                    {batchAiLoading
                      ? 'Optimizing Team...'
                      : `AI Optimize My Team (${allyBuilds.length})`}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Compact Your Team Loadout Readiness Strip */}
          {allyReadiness.total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0A101E] border border-slate-800/90 px-3 py-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Your Team Loadout Readiness:
                </span>
                <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-200 border border-sky-400/35 font-mono-num font-bold">
                  {allyReadiness.tankCount} Tank · {allyReadiness.semiCount} Semi · {allyReadiness.dmgCount} Dmg
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-800/90 text-slate-200 border border-slate-700 font-mono-num">
                  Phys {allyReadiness.physCount} / Magic {allyReadiness.magicCount}
                </span>
                <span
                  className={`px-2 py-0.5 rounded border font-mono-num font-bold ${
                    allyReadiness.antiHealCount >= 1
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                      : 'bg-amber-500/15 text-amber-200 border-amber-400/45'
                  }`}
                >
                  Anti-Heal Carriers: {allyReadiness.antiHealCount}
                </span>
              </div>
              <span className="text-[10px] text-slate-400">
                Click <strong className="text-violet-200">AI Precision</strong> on any card to factor hero skill scaling, emblems &amp; all 10 heroes.
              </span>
            </div>
          )}

          {/* Combination Build Synergy Insights (All 5 Teammates Anti-Heal / Pen / Frontline Coverage) */}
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

          {/* Individual Reactive 6-Item Hero Build Cards + Optional Gemini AI Precision Button */}
          {visibleBuilds.length === 0 ? (
            <div className="text-center py-8 text-sm text-slate-400">
              Draft heroes in <strong>5v5 Draft Arena</strong> or <strong>Solo-Q Copilot</strong> (or click <strong>Load 5v5 Meta Draft</strong> above) to generate tailored 6-item builds, emblems, battle spells, and optional AI precision optimizations.
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
              {visibleBuilds.map((plan) => {
                const isBlue = plan.side === 'blue';
                const overrideKey = `${plan.side}-${plan.hero.id}`;
                const activeOverride: BuildArchetypeOverride = archetypeOverrides[overrideKey] ?? 'auto';
                const cacheKey = `${plan.side}-${plan.hero.id}-${scenarioFocus}-${plan.buildArchetype ?? 'auto'}`;
                const aiRes = aiAdviceByKey[cacheKey];
                const isAiLoading = aiLoadingKey === cacheKey;
                const combatProfile = getHeroCombatProfile(plan.hero);

                return (
                  <div
                    key={`build-${plan.side}-${plan.hero.id}`}
                    className={`rounded-xl p-3.5 border space-y-2.5 ${
                      plan.isUserHero
                        ? 'bg-[#F5B700]/[0.06] border-[#F5B700]/60 hud-glow-gold'
                        : isBlue
                          ? 'bg-[#0D1320] border-[#00E5FF]/30'
                          : 'bg-[#0D1320] border-[#FF2A5F]/30'
                    }`}
                  >
                    {/* Card Top Row: Hero Identity + Battle Spell + Optional AI Precision CTA */}
                    <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-slate-800/80">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <HeroAvatar
                          hero={plan.hero}
                          size="md"
                          ringColor={plan.isUserHero ? '#F5B700' : isBlue ? '#00E5FF' : '#FF2A5F'}
                        />
                        <div className="min-w-0">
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
                              {plan.isUserHero ? 'YOUR BUILD' : isBlue ? 'BLUE' : 'RED'}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>
                              {plan.hero.roles.join(' / ')} · {plan.hero.damageType}
                            </span>
                            <span className="font-mono-num text-[9.5px] text-cyan-300/90">
                              Spike E:{plan.hero.powerSpikes.early} M:{plan.hero.powerSpikes.mid} L:{plan.hero.powerSpikes.late}
                            </span>
                          </div>
                          {combatProfile.signatureCombo && (
                            <div className="text-[9.5px] text-slate-400/95 truncate max-w-[340px]" title={combatProfile.signatureCombo}>
                              <strong className="text-slate-300">Kit:</strong> {combatProfile.signatureCombo}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRunAiBuildPrecision(plan)}
                          disabled={isAiLoading}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-gradient-to-r from-violet-500/25 to-[#00E5FF]/20 text-cyan-100 border border-violet-400/55 hover:brightness-125 transition-all cursor-pointer disabled:opacity-50"
                          title="Run optional live Gemini AI analysis considering all 5 teammates, enemy hero skills, Suppress vs Purify, and selected scenario"
                        >
                          {isAiLoading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00E5FF]" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5 text-[#F5B700]" />
                          )}
                          <span>
                            {isAiLoading
                              ? 'Optimizing...'
                              : aiRes
                                ? 'Re-Run AI Precision'
                                : 'AI Precision Build/Spell'}
                          </span>
                        </button>

                        <div className="flex flex-wrap items-center justify-end gap-1">
                          <SpellIconBadge spell={plan.battleSpell} title={plan.battleSpellReason} />
                          {plan.roamBlessing && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 text-[10px] font-bold"
                              title={plan.roamBlessing.reason}
                            >
                              Roam: {plan.roamBlessing.name}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopyLoadout(plan, overrideKey)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                              copiedLoadoutKey === overrideKey
                                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                                : 'bg-[#0A101E] text-slate-300 border-slate-700 hover:border-[#00E5FF]/55 hover:text-white'
                            }`}
                            title="Copy locked 1-line build, emblem & battle spell for Discord or squad chat"
                          >
                            {copiedLoadoutKey === overrideKey ? (
                              <>
                                <Check className="w-3 h-3" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Copy
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Dynamic Build Archetype Banner + 1-Click Tank / Semi / Damage Flex Switcher */}
                    {plan.buildArchetypeLabel && (
                      <div className="rounded-lg bg-[#0A101E] border border-slate-800 px-2.5 py-2 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono-num font-extrabold uppercase border ${
                              plan.buildArchetype === 'tank'
                                ? 'bg-sky-500/18 text-sky-200 border-sky-400/50'
                                : plan.buildArchetype === 'semi'
                                  ? 'bg-amber-500/18 text-amber-200 border-amber-400/50'
                                  : plan.buildArchetype === 'support'
                                    ? 'bg-emerald-500/18 text-emerald-200 border-emerald-400/50'
                                    : 'bg-[#FF2A5F]/18 text-rose-200 border-[#FF2A5F]/50'
                            }`}
                          >
                            {plan.buildArchetypeLabel}
                          </span>
                          {plan.supportsFlexArchetype && (
                            <div
                              className="inline-flex items-center gap-1"
                              role="group"
                              aria-label={`Build style for ${plan.hero.name}`}
                            >
                              {(
                                [
                                  { id: 'auto', label: 'Auto' },
                                  { id: 'tank', label: 'Tank' },
                                  { id: 'semi', label: 'Semi' },
                                  { id: 'damage', label: 'Dmg' },
                                ] as { id: BuildArchetypeOverride; label: string }[]
                              ).map((opt) => {
                                const selected = activeOverride === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() =>
                                      setArchetypeOverrides((prev) => ({
                                        ...prev,
                                        [overrideKey]: opt.id,
                                      }))
                                    }
                                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border transition-colors cursor-pointer ${
                                      selected
                                        ? 'bg-[#00E5FF]/20 text-[#00E5FF] border-[#00E5FF]/60'
                                        : 'bg-[#0D1424] text-slate-400 border-slate-700/80 hover:text-white'
                                    }`}
                                    title={`Switch ${plan.hero.name} build to ${opt.label}`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                        {plan.buildArchetypeReason && (
                          <p className="text-[10px] text-slate-300 leading-snug">
                            {plan.buildArchetypeReason}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Battle Spell Reason + Structured 3-Tier Emblem Strip */}
                    <div className="rounded-lg bg-[#090E1A] border border-violet-500/30 px-2.5 py-2 space-y-1.5">
                      <div className="text-[10.5px] text-indigo-200/95 leading-snug">
                        <strong className="text-indigo-300">Spell Logic: </strong>
                        {plan.battleSpellReason}
                      </div>
                      {plan.emblemSet && (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-slate-800/80">
                            <EmblemCrestBadge emblemName={plan.emblemSet.emblemName} />
                            <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                              <span className="px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-200 border border-slate-700">
                                T1: {plan.emblemSet.tier1Talent.split(' (')[0]}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200 border border-cyan-500/35 font-semibold">
                                T2: {plan.emblemSet.tier2Talent.split(' (')[0]}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-violet-500/18 text-violet-200 border border-violet-400/40 font-semibold">
                                T3: {plan.emblemSet.tier3Talent.split(' (')[0]}
                              </span>
                            </div>
                          </div>
                          <p className="text-[10px] text-slate-400 leading-snug">
                            {plan.emblemSet.reason}
                          </p>
                        </>
                      )}
                    </div>

                    {/* OPTIONAL EXPANDED AI PRECISION BUILD / EMBLEM / SPELL PANEL */}
                    {aiRes && (
                      <div className="rounded-xl bg-gradient-to-br from-violet-950/55 via-[#0B1222] to-cyan-950/35 border border-violet-400/55 p-3 space-y-2.5 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-violet-400/25">
                          <div className="inline-flex items-center gap-1.5 font-bold text-[#F5B700] uppercase text-[10px] tracking-wider">
                            <Sparkles className="w-3.5 h-3.5" />
                            AI Precision Loadout ({aiRes.data.modelUsed})
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            {aiRes.data.recommendedArchetype && (
                              <span className="text-[9.5px] font-mono-num font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/45">
                                {aiRes.data.recommendedArchetype}
                              </span>
                            )}
                            <span className="text-[9.5px] font-mono-num px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-400/40">
                              {SCENARIO_FOCUS_OPTIONS.find((s) => s.id === aiRes.data.scenarioFocus)?.label}
                            </span>
                          </div>
                        </div>

                        {aiRes.notice && (
                          <div className="text-[10px] text-amber-300/90">{aiRes.notice}</div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="rounded-lg bg-[#0A0E17]/85 border border-indigo-400/35 p-2 space-y-0.5">
                            <div className="text-[9.5px] font-bold uppercase text-indigo-300">
                              AI Battle Spell: {aiRes.data.battleSpell}
                            </div>
                            <p className="text-[10.5px] text-slate-200 leading-snug">
                              {aiRes.data.battleSpellReason}
                            </p>
                            <p className="text-[9.5px] text-slate-400 leading-snug">
                              <strong>Alt Swap:</strong> {aiRes.data.altSpellScenario}
                            </p>
                          </div>

                          <div className="rounded-lg bg-[#0A0E17]/85 border border-violet-400/35 p-2 space-y-1">
                            <div className="text-[9.5px] font-bold uppercase text-violet-300">
                              AI Emblem: {aiRes.data.emblemName}
                            </div>
                            <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                              {aiRes.data.emblemTalents.map((t, ti) => (
                                <span
                                  key={`ai-tal-${ti}`}
                                  className={`px-1.5 py-0.5 rounded border font-semibold ${
                                    ti === 0
                                      ? 'bg-slate-800/90 text-slate-200 border-slate-700'
                                      : ti === 1
                                        ? 'bg-cyan-500/15 text-cyan-200 border-cyan-500/35'
                                        : 'bg-violet-500/20 text-violet-200 border-violet-400/45'
                                  }`}
                                >
                                  T{ti + 1}: {t.split(' (')[0]}
                                </span>
                              ))}
                            </div>
                            <p className="text-[10px] text-slate-300 leading-snug">
                              {aiRes.data.emblemReason}
                            </p>
                          </div>
                        </div>

                        {(aiRes.data.scalingAndPowerSpikeNote || aiRes.data.buyOrderNote) && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px]">
                            {aiRes.data.scalingAndPowerSpikeNote && (
                              <div className="rounded-lg bg-[#0A0E17]/85 border border-amber-400/35 p-2 leading-snug text-amber-100">
                                <div className="text-[9.5px] font-bold uppercase text-[#F5B700] mb-0.5">
                                  Hero Skill Scaling &amp; Power Spike
                                </div>
                                {aiRes.data.scalingAndPowerSpikeNote}
                              </div>
                            )}
                            {aiRes.data.buyOrderNote && (
                              <div className="rounded-lg bg-[#0A0E17]/85 border border-emerald-400/35 p-2 leading-snug text-emerald-100">
                                <div className="text-[9.5px] font-bold uppercase text-emerald-300 mb-0.5">
                                  Early Buy Order &amp; Component Rush
                                </div>
                                {aiRes.data.buyOrderNote}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="rounded-lg bg-[#0A0E17]/85 border border-[#00E5FF]/30 p-2 text-[10.5px] text-cyan-100 leading-snug">
                          <strong className="text-[#00E5FF]">Teammate Synergy Adaptation: </strong>
                          {aiRes.data.teammateComboNote}
                        </div>

                        {aiRes.data.enemySkillWatchlist.length > 0 && (
                          <div className="rounded-lg bg-[#FF2A5F]/[0.08] border border-[#FF2A5F]/35 p-2 space-y-1">
                            <div className="text-[9.5px] font-bold uppercase text-[#FF2A5F]">
                              Enemy Skills To Respect &amp; Counter
                            </div>
                            <ul className="space-y-0.5 text-[10px] text-rose-100 list-disc pl-4">
                              {aiRes.data.enemySkillWatchlist.map((w, i) => (
                                <li key={`wl-${i}`}>{w}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div className="space-y-1">
                          <div className="text-[9.5px] font-bold uppercase text-emerald-300">
                            AI 6-Item Precision Sequence
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                            {aiRes.data.items.map((it, idx) => (
                              <div
                                key={`ai-it-${idx}`}
                                className="rounded bg-[#0A0E17]/90 border border-slate-700/80 px-2 py-1.5"
                              >
                                <div className="text-[10.5px] font-bold text-white leading-tight">
                                  {idx + 1}. {it.name}
                                </div>
                                <div className="text-[9.5px] text-slate-400 leading-snug mt-0.5">
                                  {it.why}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[10px]">
                          <div className="rounded bg-emerald-500/10 border border-emerald-500/30 p-1.5">
                            <div className="font-bold text-emerald-300">If Ahead</div>
                            <div className="text-slate-200 leading-snug mt-0.5">
                              {aiRes.data.scenarioSwaps.ifAhead}
                            </div>
                          </div>
                          <div className="rounded bg-amber-500/10 border border-amber-500/30 p-1.5">
                            <div className="font-bold text-amber-300">If Behind</div>
                            <div className="text-slate-200 leading-snug mt-0.5">
                              {aiRes.data.scenarioSwaps.ifBehind}
                            </div>
                          </div>
                          <div className="rounded bg-violet-500/10 border border-violet-400/30 p-1.5">
                            <div className="font-bold text-violet-200">15+ Min Late Swap</div>
                            <div className="text-slate-200 leading-snug mt-0.5">
                              {aiRes.data.scenarioSwaps.lateGameSwap}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ONE SURE 6-ITEM BUILD (Locked for active scenario & verified compatible) */}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                        <span className="inline-flex items-center gap-1 font-bold uppercase tracking-wider text-emerald-300">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          One Sure Build · {SCENARIO_FOCUS_OPTIONS.find((s) => s.id === scenarioFocus)?.label}
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {plan.cdrSummary && (
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono-num text-[9px] font-bold border ${
                                plan.cdrSummary.autoSwappedBoots
                                  ? 'bg-emerald-500/18 text-emerald-200 border-emerald-400/45'
                                  : 'bg-slate-800/80 text-slate-300 border-slate-700'
                              }`}
                              title={plan.cdrSummary.note}
                            >
                              CDR {plan.cdrSummary.totalCdrPct}/{plan.cdrSummary.capPct}%
                            </span>
                          )}
                          {plan.rotationTempo && (
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono-num text-[9px] font-semibold border ${
                                plan.rotationTempo.status === 'faster'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                  : plan.rotationTempo.status === 'slower'
                                    ? 'bg-[#FF2A5F]/15 text-rose-200 border-[#FF2A5F]/40'
                                    : 'bg-slate-800/80 text-slate-300 border-slate-700'
                              }`}
                              title={plan.rotationTempo.recommendation}
                            >
                              Tempo {plan.rotationTempo.deltaMs >= 0 ? '+' : ''}
                              {plan.rotationTempo.deltaMs} MS
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {plan.items.map((item, idx) => (
                          <div
                            key={`${plan.hero.id}-${item.name}`}
                            className={`rounded-lg p-2 border flex flex-col justify-between transition-colors ${
                              item.slotType === 'counter'
                                ? 'bg-[#F5B700]/[0.07] border-[#F5B700]/45'
                                : 'bg-[#121826] border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-start gap-1.5">
                              <ItemCategoryIcon
                                name={item.name}
                                category={item.category}
                                slotType={item.slotType}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-1">
                                  <span className="text-[11px] font-bold text-white leading-tight">
                                    {idx + 1}. {item.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 mt-0.5">
                                  {item.estMinuteLabel && (
                                    <span
                                      className="font-mono-num text-[8.5px] font-bold px-1 py-0.2 rounded bg-cyan-500/12 text-cyan-300 border border-cyan-500/30"
                                      title={item.costGold ? `Item cost: ${item.costGold}g` : undefined}
                                    >
                                      {item.estMinuteLabel}
                                    </span>
                                  )}
                                  <span
                                    className={`text-[8px] font-bold uppercase px-1 py-0.2 rounded border ${SLOT_BADGE[item.slotType].className}`}
                                  >
                                    {SLOT_BADGE[item.slotType].label}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <p className="text-[9.5px] text-slate-400 mt-1.5 leading-snug">
                              {item.reason}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Concise 1-Line Build Reason + Optional Expandable Deep Details */}
                    <div className="pt-2 border-t border-slate-800/80 space-y-2 text-[10.5px] text-slate-300">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="leading-snug flex-1 min-w-[200px]">
                          <span className="text-[#00E5FF] font-semibold">Why This Build: </span>
                          {plan.playstyleNote}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDetailsKeys((prev) => ({
                              ...prev,
                              [overrideKey]: !prev[overrideKey],
                            }))
                          }
                          className="shrink-0 px-2 py-0.5 rounded-md text-[9.5px] font-semibold bg-[#0A101E] text-slate-300 border border-slate-700 hover:border-[#00E5FF]/50 hover:text-white transition-colors cursor-pointer"
                        >
                          {expandedDetailsKeys[overrideKey]
                            ? '▾ Hide Buy Timing & 18m+ Swap'
                            : '▸ Buy Timing, 1v1 Lane & 18m+ Swap'}
                        </button>
                      </div>

                      {expandedDetailsKeys[overrideKey] && (
                        <div className="space-y-2 pt-1">
                          {plan.directLaneMatchup && (
                            <div className="rounded-lg bg-[#080D18] border border-slate-800 px-2.5 py-1.5 text-[10px] leading-snug">
                              <span
                                className={`font-bold ${
                                  plan.directLaneMatchup.pressureLevel === 'high'
                                    ? 'text-[#FF2A5F]'
                                    : 'text-[#00E5FF]'
                                }`}
                              >
                                1v1 vs {plan.directLaneMatchup.enemyHeroName}:{' '}
                              </span>
                              {plan.directLaneMatchup.laneTip}
                            </div>
                          )}

                          {plan.earlyComponentRushes && plan.earlyComponentRushes.length > 0 && (
                            <div className="rounded-lg bg-[#F5B700]/[0.06] border border-[#F5B700]/35 px-2.5 py-2 space-y-1.5">
                              <div className="text-[9px] font-bold uppercase tracking-wider text-[#F5B700]">
                                Early Component Rush (Min 2:00 – 4:30)
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {plan.earlyComponentRushes.map((rush) => (
                                  <div
                                    key={`${plan.hero.id}-rush-${rush.itemName}`}
                                    className="rounded-md bg-[#0B101D] border border-slate-800 px-2 py-1.5"
                                  >
                                    <div className="flex items-center justify-between gap-1 text-[10px]">
                                      <span className="font-bold text-amber-200">{rush.itemName}</span>
                                      <span className="font-mono-num text-[9px] text-emerald-300 font-bold">
                                        {rush.costGold}g · {rush.buyMinute}
                                      </span>
                                    </div>
                                    <div className="text-[9px] text-slate-400 leading-snug mt-0.5">
                                      {rush.reason}{' '}
                                      <span className="text-slate-500">(→ {rush.buildsInto})</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {plan.spikeTimeline && plan.spikeTimeline.length > 0 && (
                            <div className="rounded-lg bg-[#080D18] border border-slate-800/90 px-2.5 py-2 space-y-1.5">
                              <div className="text-[9px] font-bold uppercase tracking-wider text-cyan-300">
                                Power-Spike Buy Timeline
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                {plan.spikeTimeline.map((st) => (
                                  <div
                                    key={`${plan.hero.id}-spike-${st.minute}`}
                                    className="rounded-md bg-[#0E1525] border border-slate-800 px-2 py-1.5"
                                    title={st.gameplan}
                                  >
                                    <div className="flex items-center justify-between text-[9px] font-mono-num">
                                      <span className="font-bold text-[#00E5FF]">{st.minute}</span>
                                      <span className="text-emerald-300/90">{st.goldApprox}</span>
                                    </div>
                                    <div className="text-[9.5px] font-semibold text-white leading-tight mt-0.5 truncate" title={st.milestone}>
                                      {st.milestone}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {plan.lateGameSwapChain && plan.lateGameSwapChain.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 text-[9.5px] text-slate-400">
                              <span className="font-bold text-violet-300 uppercase tracking-wider mr-0.5">
                                18m+ Active Swap:
                              </span>
                              {plan.lateGameSwapChain.map((step, si) => (
                                <React.Fragment key={`${plan.hero.id}-swap-${si}`}>
                                  <span className="px-1.5 py-0.5 rounded bg-violet-500/12 text-violet-200 border border-violet-500/30">
                                    {step}
                                  </span>
                                  {si < plan.lateGameSwapChain!.length - 1 && (
                                    <span className="text-slate-600">→</span>
                                  )}
                                </React.Fragment>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ========================================================================
          TAB 2: 1v1 LANE MATCHUPS + ANY-HERO 5-LANE FLEX VIABILITY MATRIX
         ======================================================================== */}
      {subTab === 'laning' && (
        <section className="hud-panel rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#00E5FF]" />
              <h3 className="font-display text-base font-bold uppercase tracking-wider text-white">
                1v1 Lane Win-Rate Predictions &amp; 5-Lane Flex Viability
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              Blue vs Red laning dominance, kill threat &amp; flexible role swaps
            </span>
          </div>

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

          {activeViabilityTarget && hero5LaneViability.length > 0 && (
            <div className="pt-3 border-t border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-sm font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#F5B700]" />
                    Any-Hero 5-Lane Viability Matrix ({activeViabilityTarget.hero.name})
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Compare how farming/clear speed, 1v1 laning, partner synergy, and win condition shift when flexing lanes.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {allDraftedHeroes.map((d) => {
                    const active = d.key === activeViabilityTarget.key;
                    return (
                      <button
                        key={`viab-pick-${d.key}`}
                        type="button"
                        onClick={() => setViabilityHeroKey(d.key)}
                        className={`px-2 py-1 rounded-md text-[10.5px] font-bold border cursor-pointer ${
                          active
                            ? d.side === 'blue'
                              ? 'bg-[#00E5FF]/20 text-[#00E5FF] border-[#00E5FF]/55'
                              : 'bg-[#FF2A5F]/20 text-rose-200 border-[#FF2A5F]/55'
                            : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-white'
                        }`}
                      >
                        {d.hero.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                {hero5LaneViability.map((v) => {
                  const isAssigned = activeViabilityTarget.lane === v.lane;
                  return (
                    <div
                      key={`v-${v.lane}`}
                      className={`rounded-xl p-2.5 border space-y-2 ${
                        isAssigned
                          ? 'bg-[#00E5FF]/[0.08] border-[#00E5FF]/55'
                          : 'bg-[#0D1320] border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold ${LANE_COLORS[v.lane]}`}
                        >
                          <LaneIcon lane={v.lane} className="w-2.5 h-2.5" />
                          {v.lane}
                        </span>
                        <span
                          className={`font-mono-num text-xs font-extrabold ${
                            v.winProbDelta >= 0 ? 'text-[#10B981]' : 'text-[#FF2A5F]'
                          }`}
                        >
                          {v.winProbDelta >= 0 ? '+' : ''}
                          {v.winProbDelta}% WR
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[10.5px]">
                        <span
                          className={`font-bold ${
                            v.verdict === 'Optimal'
                              ? 'text-emerald-300'
                              : v.verdict === 'Strong Flex'
                                ? 'text-[#00E5FF]'
                                : v.verdict === 'Situational'
                                  ? 'text-[#F5B700]'
                                  : 'text-[#FF2A5F]'
                          }`}
                        >
                          {v.verdict}
                        </span>
                        <span className="font-mono-num text-slate-400">
                          Fit {v.viabilityScore}/100
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[9.5px] font-mono-num text-slate-400">
                        <span>Farm: <strong className="text-slate-200">{v.farmSpeedScore}</strong></span>
                        <span>Lane: <strong className="text-slate-200">{v.laningScore}</strong></span>
                        <span>Partner: <strong className="text-slate-200">{v.partnerSynergyScore}</strong></span>
                        <span>WinCon: <strong className="text-slate-200">{v.winConditionFit}</strong></span>
                      </div>

                      <p className="text-[10px] text-slate-300 leading-snug">{v.reason}</p>

                      {onChangeSlotLane && !isAssigned && activeViabilityTarget.side === userSide && (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeSlotLane(
                              activeViabilityTarget.side,
                              activeViabilityTarget.slotIndex,
                              v.lane
                            )
                          }
                          className="w-full py-1 rounded-md text-[10px] font-bold bg-slate-800/90 hover:bg-[#00E5FF]/20 text-slate-200 hover:text-[#00E5FF] border border-slate-700 cursor-pointer"
                        >
                          Assign {activeViabilityTarget.hero.name} → {v.lane}
                        </button>
                      )}
                      {isAssigned && (
                        <div className="text-center py-1 rounded-md text-[10px] font-bold bg-[#00E5FF]/15 text-[#00E5FF]">
                          Current Lane
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ========================================================================
          TAB 3: ENEMY NEXT-PICK PROBABILITY & AI FLEX-LANE SOLVER
         ======================================================================== */}
      {subTab === 'predictor' && (
        <div className="space-y-4">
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
                All 5 enemy heroes are locked in — Builds, Emblems &amp; Spells are calculated with full draft certainty!
              </div>
            ) : (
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
            )}
          </section>

          {/* AI Enemy Flex-Lane Ambiguity Solver */}
          {enemyFlex.length > 0 && (
            <section className="hud-panel rounded-xl p-4 border border-[#FF2A5F]/35 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <div className="flex items-center gap-1.5">
                  <Crosshair className="w-4 h-4 text-[#FF2A5F]" />
                  <h4 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                    AI Enemy Lane Probability Solver (Lanes Are Unknown Until Load!)
                  </h4>
                </div>
                {onApplyPredictedLanes && (
                  <button
                    type="button"
                    onClick={() =>
                      onApplyPredictedLanes(
                        enemySide,
                        enemyFlex.map((f) => ({ heroId: f.heroId, lane: f.predictedLane }))
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#FF2A5F]/20 text-rose-200 border border-[#FF2A5F]/55 hover:bg-[#FF2A5F]/30 cursor-pointer"
                  >
                    <ArrowRightLeft className="w-3 h-3" />
                    Sync AI Enemy Lanes
                  </button>
                )}
              </div>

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

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                {enemyFlex.map((fx) => {
                  const hero = heroMap.get(fx.heroId);
                  return (
                    <div
                      key={`epred-lane-${fx.heroId}`}
                      className="rounded-lg bg-[#0D1320] border border-slate-800 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center gap-2">
                        {hero && <HeroAvatar hero={hero} size="xs" ringColor="#FF2A5F" />}
                        <div className="min-w-0 flex-1">
                          <div className="font-display font-bold text-xs text-white truncate">
                            {fx.heroName}
                          </div>
                          <div className="flex items-center gap-1 mt-0.5">
                            <span
                              className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${LANE_COLORS[fx.predictedLane]}`}
                            >
                              AI:{fx.predictedLane} {fx.confidence}%
                            </span>
                            {fx.altLane && (
                              <span className="text-[9.5px] font-mono-num text-slate-400">
                                / {fx.altLane} {fx.altConfidence}%
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-5 gap-1 pt-0.5">
                        {LANES.map((ln) => {
                          const pct = fx.allLaneProbs[ln] ?? 0;
                          return (
                            <div key={ln} className="text-center">
                              <div className="h-5 rounded bg-slate-900 flex items-end overflow-hidden">
                                <div
                                  className={`w-full transition-all ${
                                    ln === fx.predictedLane ? 'bg-[#FF2A5F]' : 'bg-slate-600'
                                  }`}
                                  style={{ height: `${Math.max(8, pct)}%` }}
                                />
                              </div>
                              <div className="text-[8px] font-mono-num text-slate-400 mt-0.5">
                                {ln.slice(0, 3)}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="text-[10px] text-slate-300 leading-snug">
                        {fx.situationalReason}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
