import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Ban,
  CheckCircle2,
  Compass,
  Crown,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type {
  ActiveTarget,
  AiLiveDraftPrediction,
  Hero,
  HeroRole,
  Lane,
  LaneTimingRecommendation,
  PickRecommendation,
  RankBracket,
  SmartBanRecommendation,
  TeamSide,
  Tier,
} from '../types/draft';
import { LANES } from '../data/metaLoader';
import { isTrapPick } from '../utils/draftCalculator';
import { getHeroLaneCompatibility } from '../utils/laneCompatibility';
import {
  DAMAGE_BADGE,
  HeroAvatar,
  LANE_COLORS,
  LaneIcon,
  ROLE_COLORS,
  TierBadge,
} from './HeroAvatar';

interface HeroPoolProps {
  heroes: Hero[];
  bracket: RankBracket;
  userSide?: TeamSide;
  activeTarget: ActiveTarget;
  activeLane: Lane | null;
  pickedHeroIds: Set<string>;
  bannedHeroIds: Set<string>;
  recommendations: PickRecommendation[];
  banRecommendations: Hero[];
  smartBans?: SmartBanRecommendation[];
  blueFirstPickTip?: string | null;
  laneTimingPlan?: LaneTimingRecommendation[];
  onSelectRecommendedLane?: (lane: Lane) => void;
  aiDraftPrediction?: AiLiveDraftPrediction | null;
  aiDraftLoading?: boolean;
  aiDraftNotice?: string | null;
  aiDraftStale?: boolean;
  autoAiDraft?: boolean;
  onToggleAutoAiDraft?: () => void;
  autoSwitchLane?: boolean;
  onToggleAutoSwitchLane?: () => void;
  onRunAiDraftPrediction?: () => void;
  onCloseAiDraftPrediction?: () => void;
  disableSpeedDraft?: boolean;
  onSelectHero: (heroId: string, preferredLane?: Lane) => void;
}

const ROLES: HeroRole[] = ['Tank', 'Fighter', 'Assassin', 'Mage', 'Marksman', 'Support'];
const TIER_ORDER: Record<Tier, number> = { SS: 0, S: 1, A: 2, B: 3, Trap: 4 };

type SortMode =
  | 'laneFit'
  | 'recommended'
  | 'tier'
  | 'mpi'
  | 'mplContest'
  | 'winRate'
  | 'banRate'
  | 'name';

export const HeroPool: React.FC<HeroPoolProps> = ({
  heroes,
  bracket,
  userSide = 'blue',
  activeTarget,
  activeLane,
  pickedHeroIds,
  bannedHeroIds,
  recommendations,
  banRecommendations,
  smartBans = [],
  blueFirstPickTip = null,
  laneTimingPlan = [],
  onSelectRecommendedLane,
  aiDraftPrediction = null,
  aiDraftLoading = false,
  aiDraftNotice = null,
  aiDraftStale = false,
  autoAiDraft = false,
  onToggleAutoAiDraft,
  autoSwitchLane = true,
  onToggleAutoSwitchLane,
  onRunAiDraftPrediction,
  onCloseAiDraftPrediction,
  disableSpeedDraft = false,
  onSelectHero,
}) => {
  const [search, setSearch] = useState('');
  const [laneFilter, setLaneFilter] = useState<Lane | 'ALL'>('ALL');
  const [roleFilter, setRoleFilter] = useState<HeroRole | 'ALL'>('ALL');
  const [sortBy, setSortBy] = useState<SortMode>('tier');
  const [hideTraps, setHideTraps] = useState(false);
  const [onlyNativeLane, setOnlyNativeLane] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Speed-Draft Hotkey: Press '/' anywhere in Arena to focus instant hero search without leaking '/'!
  useEffect(() => {
    if (disableSpeedDraft) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [disableSpeedDraft]);

  const recRankMap = useMemo(() => {
    const map = new Map<string, { rank: number; rec: PickRecommendation }>();
    recommendations.forEach((rec, i) => {
      map.set(rec.hero.id, { rank: i + 1, rec });
    });
    return map;
  }, [recommendations]);

  const evalLane: Lane | null = laneFilter !== 'ALL' ? laneFilter : activeLane;

  const compatMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getHeroLaneCompatibility>>();
    if (!evalLane) return map;
    for (const h of heroes) {
      map.set(h.id, getHeroLaneCompatibility(h, evalLane, bracket));
    }
    return map;
  }, [heroes, evalLane, bracket]);

  const filteredHeroes = useMemo(() => {
    const q = search.trim().toLowerCase();

    const list = heroes.filter((hero) => {
      if (hideTraps && isTrapPick(hero, bracket)) return false;
      // All 133 heroes remain playable in EVERY lane unless user explicitly toggles "Native Only"!
      if (laneFilter !== 'ALL' && onlyNativeLane && !hero.lanes.includes(laneFilter)) {
        return false;
      }
      if (roleFilter !== 'ALL' && !hero.roles.includes(roleFilter)) return false;
      if (q) {
        const compat = compatMap.get(hero.id);
        const hay = [
          hero.name,
          hero.title,
          ...hero.roles,
          ...hero.lanes,
          ...hero.tags,
          hero.damageType,
          compat?.tierLabel ?? '',
          compat?.proNote ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const sa = a.stats[bracket];
      const sb = b.stats[bracket];
      if (sortBy === 'laneFit' || (laneFilter !== 'ALL' && sortBy === 'tier')) {
        const ca = compatMap.get(a.id)?.compatibilityPct ?? 50;
        const cb = compatMap.get(b.id)?.compatibilityPct ?? 50;
        if (cb !== ca) return cb - ca;
        return sb.winRate - sa.winRate;
      }
      if (sortBy === 'recommended') {
        const ra = recRankMap.get(a.id)?.rec.totalScore ?? -1;
        const rb = recRankMap.get(b.id)?.rec.totalScore ?? -1;
        if (ra !== rb) return rb - ra;
      }
      if (sortBy === 'mpi') {
        return (sb.powerIndex ?? sb.winRate) - (sa.powerIndex ?? sa.winRate);
      }
      if (sortBy === 'mplContest') {
        const ma = a.proTournament?.contestRate ?? 0;
        const mb = b.proTournament?.contestRate ?? 0;
        if (mb !== ma) return mb - ma;
        return (sb.powerIndex ?? sb.winRate) - (sa.powerIndex ?? sa.winRate);
      }
      if (sortBy === 'winRate') {
        return sb.winRate - sa.winRate;
      }
      if (sortBy === 'banRate') {
        return sb.banRate - sa.banRate;
      }
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      // Default 'tier': sort by Clean Tier, then Unified MPI Power Index, then Win Rate
      const td = TIER_ORDER[sa.tier] - TIER_ORDER[sb.tier];
      if (td !== 0) return td;
      const mpiDiff = (sb.powerIndex ?? sb.winRate) - (sa.powerIndex ?? sa.winRate);
      if (Math.abs(mpiDiff) > 0.05) return mpiDiff;
      return sb.winRate - sa.winRate;
    });
  }, [
    heroes,
    bracket,
    search,
    laneFilter,
    onlyNativeLane,
    roleFilter,
    sortBy,
    hideTraps,
    recRankMap,
    compatMap,
  ]);

  const isBanning = activeTarget?.type === 'ban';
  const isPicking = activeTarget?.type === 'pick';

  // Speed-Draft top available instant-lock candidate when typing in search box
  const firstAvailableMatch = useMemo(() => {
    if (!search.trim() || !activeTarget) return null;
    return (
      filteredHeroes.find(
        (h) => !pickedHeroIds.has(h.id) && !bannedHeroIds.has(h.id)
      ) ?? null
    );
  }, [search, activeTarget, filteredHeroes, pickedHeroIds, bannedHeroIds]);

  const handleSpeedDraftSubmit = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && firstAvailableMatch && activeTarget) {
      e.preventDefault();
      onSelectHero(firstAvailableMatch.id);
      setSearch('');
    } else if (e.key === 'Escape') {
      setSearch('');
      searchInputRef.current?.blur();
    }
  };

  const activeStageLabel = recommendations[0]?.pickStageLabel;
  const heroById = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  const openLanePlans = useMemo(
    () => laneTimingPlan.filter((l) => l.status !== 'LOCKED'),
    [laneTimingPlan]
  );
  const isYourPickTurn = Boolean(isPicking && activeTarget?.side === userSide);

  // Fuse live Gemini AI Top 5 picks directly into the unified Top 5 Recommended Picks cards!
  const unifiedTop5Picks = useMemo(() => {
    const items: {
      hero: Hero;
      recommendedLane: Lane | undefined;
      totalScore: number;
      laneCompatPct?: number;
      laneCompatLabel?: string;
      isTournamentFlex?: boolean;
      empiricalEdgePct?: number;
      aiRank: number | null;
      aiRoleTag: string | null;
      aiWhy: string | null;
      aiTip: string | null;
      reasons: string[];
    }[] = [];
    const seen = new Set<string>();
    const recById = new Map(recommendations.map((r) => [r.hero.id, r]));

    // 1. Apply fresh, verified-open Gemini AI Top 5 recommendations first when on YOUR pick turn
    if (
      isPicking &&
      aiDraftPrediction &&
      !aiDraftStale &&
      aiDraftPrediction.turnType === 'pick' &&
      activeTarget?.side === userSide
    ) {
      const openLaneSet = new Set(openLanePlans.map((lp) => lp.lane));
      aiDraftPrediction.topActionRecommendations.forEach((act, idx) => {
        if (!act.heroId || seen.has(act.heroId)) return;
        if (pickedHeroIds.has(act.heroId) || bannedHeroIds.has(act.heroId)) return;
        const h = heroById.get(act.heroId);
        if (!h) return;
        seen.add(h.id);
        const det = recById.get(h.id);
        const candidateLane = act.lane !== 'BAN' ? act.lane : activeLane ?? undefined;
        const recLaneVal =
          candidateLane && (openLaneSet.size === 0 || openLaneSet.has(candidateLane))
            ? candidateLane
            : activeLane ?? undefined;
        const compat = recLaneVal ? getHeroLaneCompatibility(h, recLaneVal, bracket) : null;
        items.push({
          hero: h,
          recommendedLane: recLaneVal,
          totalScore: det?.totalScore ?? Math.min(99, Math.round((h.stats[bracket].powerIndex ?? 72) + (5 - idx) * 2)),
          laneCompatPct: det?.laneCompatPct ?? compat?.compatibilityPct,
          laneCompatLabel: det?.laneCompatLabel ?? compat?.tierLabel,
          isTournamentFlex: det?.isTournamentFlex ?? compat?.isTournamentFlex,
          empiricalEdgePct: det?.empiricalEdgePct,
          aiRank: idx + 1,
          aiRoleTag: act.roleTag,
          aiWhy: act.whyNow,
          aiTip: act.spellOrCounterTip,
          reasons: det?.reasons ?? [act.roleTag],
        });
      });
    }

    // 2. Backfill up to 5 from the deterministic Pick-Order / GMS engine
    for (const rec of recommendations) {
      if (items.length >= 5) break;
      if (seen.has(rec.hero.id)) continue;
      seen.add(rec.hero.id);
      items.push({
        hero: rec.hero,
        recommendedLane: activeLane ?? undefined,
        totalScore: rec.totalScore,
        laneCompatPct: rec.laneCompatPct,
        laneCompatLabel: rec.laneCompatLabel,
        isTournamentFlex: rec.isTournamentFlex,
        empiricalEdgePct: rec.empiricalEdgePct,
        aiRank: null,
        aiRoleTag: null,
        aiWhy: null,
        aiTip: null,
        reasons: rec.reasons,
      });
    }

    return items.slice(0, 5);
  }, [
    isPicking,
    aiDraftPrediction,
    aiDraftStale,
    activeTarget,
    userSide,
    openLanePlans,
    recommendations,
    pickedHeroIds,
    bannedHeroIds,
    heroById,
    activeLane,
    bracket,
  ]);

  // Fuse live Gemini AI Top 5 bans directly into Smart Ban Priority during YOUR Ban turns!
  const unifiedTop5Bans = useMemo(() => {
    const items: {
      hero: Hero;
      banRate: number;
      category: SmartBanRecommendation['category'];
      strategyTag: string;
      reason: string;
      aiRank: number | null;
    }[] = [];
    const seen = new Set<string>();
    const detMap = new Map(smartBans.map((b) => [b.hero.id, b]));

    if (
      isBanning &&
      aiDraftPrediction &&
      !aiDraftStale &&
      aiDraftPrediction.turnType === 'ban' &&
      activeTarget?.side === userSide
    ) {
      aiDraftPrediction.topActionRecommendations.forEach((act, idx) => {
        if (!act.heroId || seen.has(act.heroId)) return;
        if (pickedHeroIds.has(act.heroId) || bannedHeroIds.has(act.heroId)) return;
        const h = heroById.get(act.heroId);
        if (!h) return;
        seen.add(h.id);
        const det = detMap.get(h.id);
        items.push({
          hero: h,
          banRate: det?.banRate ?? h.stats[bracket].banRate,
          category: det?.category ?? 'draft_threat',
          strategyTag: act.roleTag || det?.strategyTag || 'AI Priority Ban',
          reason: act.whyNow,
          aiRank: idx + 1,
        });
      });
    }

    const baseList =
      smartBans.length > 0
        ? smartBans
        : banRecommendations.map((h) => ({
            hero: h,
            priorityScore: 80,
            category: 'must_ban' as const,
            strategyTag: `${h.stats[bracket].tier}-Tier`,
            reason: `${h.stats[bracket].banRate.toFixed(1)}% Ban · ${h.stats[bracket].winRate.toFixed(1)}% WR`,
            banRate: h.stats[bracket].banRate,
            winRate: h.stats[bracket].winRate,
          }));

    for (const sb of baseList) {
      if (items.length >= 5) break;
      if (seen.has(sb.hero.id)) continue;
      seen.add(sb.hero.id);
      items.push({
        hero: sb.hero,
        banRate: sb.banRate,
        category: sb.category,
        strategyTag: sb.strategyTag,
        reason: sb.reason,
        aiRank: null,
      });
    }

    return items.slice(0, 5);
  }, [
    isBanning,
    aiDraftPrediction,
    aiDraftStale,
    activeTarget,
    userSide,
    smartBans,
    banRecommendations,
    pickedHeroIds,
    bannedHeroIds,
    heroById,
    bracket,
  ]);

  return (
    <section className="hud-panel rounded-xl p-4 sm:p-5 space-y-4" aria-label="MLBB Hero Pool">
      {/* LIVE RECOMMENDED LANE BAR + OPTIONAL GEMINI AI MY-DRAFT PREDICTOR */}
      {(laneTimingPlan.length > 0 || onRunAiDraftPrediction) && (
        <div className="rounded-xl p-3 bg-[#0B111E]/95 border border-violet-500/35 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Left: Interactive Recommended Lane Priority Strip (click any open lane to target it next!) */}
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="inline-flex items-center gap-1 text-[10px] font-mono-num font-bold uppercase tracking-wider text-slate-300 mr-1">
                <Compass className="w-3.5 h-3.5 text-[#00E5FF]" />
                Rec Lane ({userSide === 'blue' ? 'Blue' : 'Red'}):
              </span>
              {laneTimingPlan.map((lp, idx) => {
                const isLocked = lp.status === 'LOCKED';
                const isSelectedLane =
                  activeTarget?.type === 'pick' &&
                  activeTarget.side === userSide &&
                  activeLane === lp.lane;
                const badgeText =
                  lp.status === 'LOCKED'
                    ? 'LOCKED'
                    : lp.status === 'PICK_NOW_COUNTER'
                      ? `COUNTER ${lp.pickNowScore}`
                      : lp.status === 'FLEX_BAIT'
                        ? `FLEX ${lp.pickNowScore}`
                        : lp.status === 'WAIT_FOR_ENEMY'
                          ? 'WAIT'
                          : `SAFE ${lp.pickNowScore}`;

                const pillStyle = isLocked
                  ? 'bg-slate-900/70 border-slate-800 text-slate-500 cursor-default opacity-65'
                  : isSelectedLane
                    ? 'bg-[#00E5FF]/22 border-[#00E5FF] text-white shadow-[0_0_10px_rgba(0,229,255,0.22)] cursor-pointer'
                    : lp.status === 'PICK_NOW_COUNTER'
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/25 cursor-pointer'
                      : lp.status === 'FLEX_BAIT'
                        ? 'bg-violet-500/15 border-violet-400/45 text-violet-200 hover:bg-violet-500/25 cursor-pointer'
                        : lp.status === 'WAIT_FOR_ENEMY'
                          ? 'bg-amber-500/10 border-amber-500/35 text-amber-200 hover:bg-amber-500/20 cursor-pointer'
                          : 'bg-[#121826] border-slate-700 text-slate-200 hover:border-[#00E5FF]/50 cursor-pointer';

                return (
                  <button
                    key={`live-lane-${lp.lane}`}
                    type="button"
                    disabled={isLocked || !onSelectRecommendedLane}
                    onClick={() => !isLocked && onSelectRecommendedLane?.(lp.lane)}
                    title={`${lp.verdictText}${lp.topHeroSuggestion ? ` · Top Pick: ${lp.topHeroSuggestion.heroName}` : ''}`}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-bold transition-all ${pillStyle}`}
                  >
                    {idx === 0 && !isLocked && (
                      <span className="text-[9px] font-mono-num px-1 rounded bg-[#F5B700] text-[#0A0E17] font-extrabold">
                        #1
                      </span>
                    )}
                    <LaneIcon lane={lp.lane} className="w-3 h-3" />
                    <span>{lp.lane}</span>
                    <span className="font-mono-num text-[9.5px] opacity-85">{badgeText}</span>
                  </button>
                );
              })}
            </div>

            {/* Right: Auto-Lane + Auto-AI + Live AI My-Draft Predictor Controls */}
            {onRunAiDraftPrediction && (
              <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                {onToggleAutoSwitchLane && (
                  <button
                    type="button"
                    onClick={onToggleAutoSwitchLane}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer ${
                      autoSwitchLane
                        ? 'bg-[#00E5FF]/16 text-[#00E5FF] border-[#00E5FF]/45'
                        : 'bg-[#0A0E17] text-slate-400 border-slate-700 hover:text-white'
                    }`}
                    title="Automatically switch your active pick slot to AI / Formula's #1 Best Lane on every pick turn (click any lane pill to manually override)"
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        autoSwitchLane ? 'bg-[#00E5FF]' : 'bg-slate-500'
                      }`}
                    />
                    Auto-Lane
                  </button>
                )}

                {onToggleAutoAiDraft && (
                  <button
                    type="button"
                    onClick={onToggleAutoAiDraft}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer ${
                      autoAiDraft
                        ? 'bg-emerald-500/18 text-emerald-200 border-emerald-400/50'
                        : 'bg-[#0A0E17] text-slate-400 border-slate-700 hover:text-white'
                    }`}
                    title="Automatically refresh Gemini AI Draft Predictor & Top 5 Recommended Picks after every pick or ban"
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        autoAiDraft ? 'bg-emerald-400' : 'bg-slate-500'
                      }`}
                    />
                    Auto-AI
                  </button>
                )}

                <button
                  type="button"
                  disabled={aiDraftLoading}
                  onClick={onRunAiDraftPrediction}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-violet-500 to-cyan-500 text-white hover:brightness-110 transition-all shadow-[0_0_14px_rgba(139,92,246,0.3)] disabled:opacity-60 cursor-pointer"
                  title="Ask Gemini AI to predict YOUR emerging 5v5 draft, ideal open-lane completions, enemy's next move, best lane NOW, and top 5 picks/bans"
                >
                  {aiDraftLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {aiDraftLoading
                      ? 'AI Predicting Draft...'
                      : aiDraftPrediction
                        ? aiDraftStale
                          ? '✨ Refresh AI Draft Prediction'
                          : '✨ Re-Run AI Predictor'
                        : '✨ AI Predict My Draft & Best Pick'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Expandable Live AI My-Draft Predictor + Best Lane & Top 3 Picks/Bans Card */}
          {aiDraftPrediction && (
            <div className="rounded-xl p-3.5 bg-gradient-to-br from-violet-950/50 via-[#0E1526] to-cyan-950/35 border border-violet-400/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-violet-400/25">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-500/25 border border-violet-400/50 text-[10px] font-mono-num font-bold uppercase text-violet-100">
                    <Sparkles className="w-3 h-3" />
                    {aiDraftPrediction.source === 'gemini'
                      ? `GEMINI AI · ${aiDraftPrediction.modelUsed}`
                      : aiDraftPrediction.modelUsed}
                  </span>
                  <span className="text-xs font-display font-bold uppercase tracking-wide text-white">
                    Live Draft Prediction · {aiDraftPrediction.turnLabel}
                  </span>
                  {aiDraftStale && (
                    <button
                      type="button"
                      onClick={onRunAiDraftPrediction}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-bold text-amber-200 hover:bg-amber-500/30 cursor-pointer"
                    >
                      <RefreshCw className="w-2.5 h-2.5" />
                      Board changed — Refresh
                    </button>
                  )}
                </div>

                {onCloseAiDraftPrediction && (
                  <button
                    type="button"
                    onClick={onCloseAiDraftPrediction}
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                    title="Hide AI prediction panel"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {aiDraftNotice && (
                <div className="text-[10.5px] text-amber-200/90 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1">
                  {aiDraftNotice}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                {/* Left 5 Cols: AI Prediction of YOUR Draft + Open-Lane Dream Completions + Enemy Next Move */}
                <div className="lg:col-span-5 space-y-2.5">
                  <div className="rounded-lg bg-[#0A0E17]/80 border border-[#00E5FF]/35 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono-num font-bold uppercase tracking-wider text-[#00E5FF]">
                        AI Predicts YOUR Draft ({aiDraftPrediction.userSide.toUpperCase()})
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#00E5FF]/18 border border-[#00E5FF]/45 text-[10px] font-mono-num font-bold text-cyan-200">
                        {aiDraftPrediction.myDraftPrediction.predictedCompLabel}{' '}
                        {aiDraftPrediction.myDraftPrediction.confidencePct}%
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-200 leading-snug">
                      {aiDraftPrediction.myDraftPrediction.winOutlook}
                    </p>
                    <div className="rounded-md bg-amber-500/10 border border-amber-500/30 px-2 py-1 text-[10.5px] text-amber-200 flex items-start gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-amber-100">Fix Risk:</strong>{' '}
                        {aiDraftPrediction.myDraftPrediction.draftVulnerability}
                      </span>
                    </div>

                    {/* AI Completed Remaining Blueprint for YOUR Open Lanes */}
                    {aiDraftPrediction.myDraftPrediction.predictedRemainingPicks.length > 0 && (
                      <div className="pt-1 border-t border-slate-800 space-y-1">
                        <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                          AI Ideal Completion For Your Open Lanes
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                          {aiDraftPrediction.myDraftPrediction.predictedRemainingPicks.map((comp) => {
                            const h = comp.heroId ? heroById.get(comp.heroId) ?? null : null;
                            const isOpen = Boolean(
                              h && !pickedHeroIds.has(h.id) && !bannedHeroIds.has(h.id)
                            );
                            return (
                              <div
                                key={`ai-comp-${comp.lane}-${comp.heroName}`}
                                className="rounded-md bg-[#111828] border border-slate-800 px-2 py-1 flex items-center justify-between gap-1.5"
                                title={comp.why}
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {h && <HeroAvatar hero={h} size="xs" />}
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1 text-[10.5px] font-bold text-white truncate">
                                      <span className="text-[9px] font-mono-num text-[#00E5FF]">
                                        {comp.lane}
                                      </span>
                                      <span className="truncate">{comp.heroName}</span>
                                    </div>
                                    <div className="text-[9px] text-slate-400 truncate">
                                      {comp.why}
                                    </div>
                                  </div>
                                </div>
                                {isOpen && isYourPickTurn && h && (
                                  <button
                                    type="button"
                                    onClick={() => onSelectHero(h.id, comp.lane)}
                                    className="px-1.5 py-0.5 rounded bg-[#00E5FF]/18 border border-[#00E5FF]/45 text-[9.5px] font-bold text-[#00E5FF] hover:bg-[#00E5FF]/30 shrink-0 cursor-pointer"
                                  >
                                    Pick
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Enemy Draft & Next Move Prediction */}
                  <div className="rounded-lg bg-[#0A0E17]/80 border border-[#FF2A5F]/35 p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono-num font-bold uppercase tracking-wider text-[#FF2A5F]">
                        AI Enemy Prediction
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#FF2A5F]/15 border border-[#FF2A5F]/40 text-[10px] font-mono-num font-bold text-rose-200">
                        {aiDraftPrediction.enemyDraftPrediction.predictedCompLabel}{' '}
                        {aiDraftPrediction.enemyDraftPrediction.confidencePct}%
                      </span>
                    </div>
                    <p className="text-[11px] text-rose-100/90 leading-snug">
                      {aiDraftPrediction.enemyDraftPrediction.predictedNextMove}
                    </p>
                  </div>
                </div>

                {/* Right 7 Cols: AI Best Lane Right Now + AI Enemy Prediction (Top 5 AI Picks are fused directly into Top 5 Recommended Picks below!) */}
                <div className="lg:col-span-7 space-y-2.5 flex flex-col justify-between">
                  {/* AI Recommended Lane Right Now */}
                  <div className="rounded-lg bg-emerald-500/[0.08] border border-emerald-400/45 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                        <span className="text-[10px] font-mono-num font-bold uppercase tracking-wider text-emerald-300">
                          AI Best Lane Right Now:
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/55 text-xs font-bold text-white">
                          <LaneIcon
                            lane={aiDraftPrediction.recommendedLaneNow.lane}
                            className="w-3 h-3"
                          />
                          {aiDraftPrediction.recommendedLaneNow.lane}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#F5B700]/20 border border-[#F5B700]/45 text-[9.5px] font-bold text-[#F5B700]">
                          {aiDraftPrediction.recommendedLaneNow.timingTag}
                        </span>
                        {autoSwitchLane && activeLane === aiDraftPrediction.recommendedLaneNow.lane && (
                          <span className="px-1.5 py-0.5 rounded bg-[#00E5FF]/18 border border-[#00E5FF]/45 text-[9.5px] font-bold text-[#00E5FF]">
                            ✓ Auto-Switched
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-emerald-100/90 leading-snug">
                        {aiDraftPrediction.recommendedLaneNow.reason}
                      </p>
                    </div>
                    {onSelectRecommendedLane &&
                      activeLane !== aiDraftPrediction.recommendedLaneNow.lane &&
                      openLanePlans.some((l) => l.lane === aiDraftPrediction.recommendedLaneNow.lane) && (
                        <button
                          type="button"
                          onClick={() =>
                            onSelectRecommendedLane(aiDraftPrediction.recommendedLaneNow.lane)
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500/22 border border-emerald-400/60 text-[11px] font-bold text-emerald-100 hover:bg-emerald-500/35 shrink-0 cursor-pointer"
                        >
                          Switch to {aiDraftPrediction.recommendedLaneNow.lane}
                        </button>
                      )}
                  </div>

                  {/* Quick Summary Pill: AI Top 5 Picks/Bans are integrated straight into the unified strip below! */}
                  <div className="rounded-lg bg-violet-500/10 border border-violet-400/35 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-violet-100">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                      <span>
                        <strong>AI Top 5 {aiDraftPrediction.turnType === 'ban' ? 'Bans' : 'Picks'}</strong> are fused directly into the{' '}
                        <strong>{aiDraftPrediction.turnType === 'ban' ? 'Smart Ban Priority' : 'Top 5 Recommended Picks'}</strong> cards below — 1 click locks hero &amp; auto-refreshes!
                      </span>
                    </span>
                    {aiDraftLoading && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono-num text-cyan-200">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Updating...
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* UNIFIED AI + GMS TOP 5 RECOMMENDED PICKS STRIP */}
      {isPicking && unifiedTop5Picks.length > 0 && (
        <div
          className={`rounded-xl p-3.5 border ${
            activeTarget.side === 'blue'
              ? 'bg-[#00E5FF]/[0.06] border-[#00E5FF]/40'
              : 'bg-[#FF2A5F]/[0.06] border-[#FF2A5F]/40'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Crown className="w-4 h-4 text-[#F5B700]" />
              <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-wider text-white">
                Top 5 Recommended Picks —{' '}
                <span
                  className={
                    activeTarget.side === 'blue' ? 'text-[#00E5FF]' : 'text-[#FF2A5F]'
                  }
                >
                  {activeTarget.side === 'blue' ? 'Blue' : 'Red'} {activeLane}
                </span>
              </h3>
              {unifiedTop5Picks.some((p) => p.aiRank !== null) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/22 border border-violet-400/55 text-[10px] font-mono-num font-bold uppercase text-violet-100">
                  <Sparkles className="w-3 h-3" />
                  {aiDraftPrediction?.source === 'gemini' ? 'Gemini AI + GMS Ranked' : 'AI + GMS Ranked'}
                </span>
              )}
              {aiDraftLoading && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/18 border border-cyan-400/45 text-[10px] font-mono-num font-bold text-cyan-200">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Refreshing AI...
                </span>
              )}
              {activeStageLabel && (
                <span className="px-2 py-0.5 rounded-md bg-[#F5B700]/15 border border-[#F5B700]/45 text-[10px] font-bold uppercase tracking-wider text-[#F5B700]">
                  {activeStageLabel}
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-400">
              AI Draft Predictor + Live Moonton Glory+ Counters + Auto Best Lane + My Pool
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {unifiedTop5Picks.map((rec, idx) => {
              const st = rec.hero.stats[bracket];
              const isAiRanked = rec.aiRank !== null;
              return (
                <button
                  key={rec.hero.id}
                  type="button"
                  onClick={() => onSelectHero(rec.hero.id, rec.recommendedLane)}
                  className={`text-left rounded-xl p-2.5 bg-[#121826]/95 border hover:-translate-y-0.5 transition-all cursor-pointer group flex flex-col justify-between gap-1.5 ${
                    isAiRanked
                      ? 'border-violet-400/55 hover:border-[#00E5FF] shadow-[0_0_12px_rgba(139,92,246,0.14)]'
                      : 'border-[#F5B700]/35 hover:border-[#00E5FF]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                        <HeroAvatar hero={rec.hero} size="sm" />
                        <span
                          className={`absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full text-[#0A0E17] text-[10px] font-mono-num font-extrabold flex items-center justify-center shadow ${
                            isAiRanked
                              ? 'bg-gradient-to-br from-violet-400 to-cyan-300'
                              : 'bg-[#F5B700]'
                          }`}
                        >
                          {idx + 1}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-display font-bold text-sm text-white truncate group-hover:text-[#00E5FF] transition-colors">
                            {rec.hero.name}
                          </span>
                          <span className="font-mono-num text-[11px] font-bold text-[#10B981]">
                            {rec.totalScore}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                          {isAiRanked && (
                            <span className="text-[8.5px] font-mono-num font-extrabold px-1 rounded bg-violet-500/25 text-violet-200 border border-violet-400/50">
                              ✨ AI #{rec.aiRank}
                            </span>
                          )}
                          {rec.recommendedLane && (
                            <span className="text-[8.5px] font-mono-num font-bold px-1 rounded bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40">
                              {rec.recommendedLane}
                            </span>
                          )}
                          <TierBadge tier={st.tier} compact />
                          <span className="text-[10px] font-mono-num text-slate-300">
                            {st.winRate.toFixed(1)}%
                          </span>
                          {rec.laneCompatPct !== undefined && (
                            <span
                              className={`text-[9px] font-mono-num font-bold px-1 rounded border ${
                                rec.isTournamentFlex
                                  ? 'bg-violet-500/20 text-violet-200 border-violet-400/45'
                                  : rec.laneCompatPct >= 85
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                    : 'bg-amber-500/15 text-amber-200 border-amber-400/35'
                              }`}
                              title={`${rec.laneCompatPct}% ${rec.recommendedLane ?? activeLane} compatibility (${rec.laneCompatLabel})`}
                            >
                              {rec.laneCompatPct}%{rec.isTournamentFlex ? ' Flex' : ' Fit'}
                            </span>
                          )}
                          {rec.empiricalEdgePct !== undefined && Math.abs(rec.empiricalEdgePct) >= 0.5 && (
                            <span
                              className={`text-[9.5px] font-mono-num font-bold px-1 rounded ${
                                rec.empiricalEdgePct > 0
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-[#FF2A5F]/20 text-rose-300'
                              }`}
                            >
                              GMS {rec.empiricalEdgePct > 0 ? '+' : ''}
                              {rec.empiricalEdgePct}%
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {rec.aiWhy ? (
                      <p className="mt-1.5 text-[10px] text-slate-200 leading-snug line-clamp-2">
                        {rec.aiWhy}
                      </p>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {rec.reasons.slice(0, 2).map((reason) => (
                          <span
                            key={reason}
                            className={`text-[9.5px] leading-tight px-1.5 py-0.5 rounded border truncate max-w-full ${
                              reason.startsWith('★')
                                ? 'bg-[#F5B700]/18 text-[#F5B700] border-[#F5B700]/45 font-bold'
                                : 'bg-slate-800/90 text-slate-200 border-slate-700/80'
                            }`}
                          >
                            {reason}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {rec.aiTip && (
                    <div className="text-[9.5px] text-cyan-200/90 bg-cyan-500/10 border border-cyan-500/25 rounded px-1.5 py-0.5 truncate">
                      {rec.aiTip}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {isBanning && unifiedTop5Bans.length > 0 && (
        <div className="rounded-xl p-3.5 border border-[#FF2A5F]/40 bg-[#FF2A5F]/[0.06] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Ban className="w-4 h-4 text-[#FF2A5F]" />
              <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-wider text-white">
                Smart Ban Priority —{' '}
                <span
                  className={
                    activeTarget.side === 'blue' ? 'text-[#00E5FF]' : 'text-[#FF2A5F]'
                  }
                >
                  {activeTarget.side === 'blue' ? 'Blue' : 'Red'} Ban #
                  {activeTarget.index + 1}
                </span>
              </h3>
              {unifiedTop5Bans.some((b) => b.aiRank !== null) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/22 border border-violet-400/55 text-[10px] font-mono-num font-bold uppercase text-violet-100">
                  <Sparkles className="w-3 h-3" />
                  AI + GMS Bans
                </span>
              )}
              {aiDraftLoading && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/18 border border-cyan-400/45 text-[10px] font-mono-num font-bold text-cyan-200">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Refreshing AI...
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-400">
              AI Draft Predictor + Live Glory+ Ban/WR + Protects Your Locked Allies &amp; Main Pool
            </span>
          </div>

          {blueFirstPickTip && (
            <div className="rounded-lg bg-[#00E5FF]/10 border border-[#00E5FF]/35 px-2.5 py-1.5 text-[11px] text-cyan-100 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#00E5FF] shrink-0" />
              <span>{blueFirstPickTip}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {unifiedTop5Bans.map((sb) => (
              <button
                key={sb.hero.id}
                type="button"
                onClick={() => onSelectHero(sb.hero.id)}
                className={`text-left rounded-xl p-2 bg-[#121826]/95 border hover:border-[#FF2A5F] transition-all flex items-start gap-2 cursor-pointer ${
                  sb.aiRank !== null ? 'border-violet-400/55' : 'border-[#FF2A5F]/35'
                }`}
              >
                <HeroAvatar hero={sb.hero} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display font-bold text-sm text-white truncate">
                      {sb.hero.name}
                    </span>
                    <span className="text-[9.5px] font-mono-num text-[#FF2A5F] font-bold shrink-0">
                      {sb.banRate.toFixed(0)}%B
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 mt-0.5">
                    {sb.aiRank !== null && (
                      <span className="px-1 py-0.2 rounded text-[8.5px] font-mono-num font-extrabold bg-violet-500/25 text-violet-200 border border-violet-400/50">
                        ✨ AI #{sb.aiRank}
                      </span>
                    )}
                    <span
                      className={`inline-block px-1.5 py-0.2 rounded text-[9px] font-bold border ${
                        sb.category === 'pool_counter'
                          ? 'bg-[#F5B700]/18 text-[#F5B700] border-[#F5B700]/45'
                          : sb.category === 'draft_threat'
                            ? 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                            : sb.category === 'leave_open_bait'
                              ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/45'
                              : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      {sb.strategyTag}
                    </span>
                  </div>
                  <div className="text-[9.5px] text-slate-300 line-clamp-2 mt-0.5">
                    {sb.reason}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* LIVE CLICK-TARGET STRIP: Unmistakable YOUR TURN vs ENEMY TURN indicator right above the Hero Pool! */}
      {activeTarget && (
        <div
          className={`rounded-xl px-3 py-2 border flex flex-wrap items-center justify-between gap-2 text-xs ${
            activeTarget.side === userSide
              ? activeTarget.type === 'ban'
                ? 'bg-[#F5B700]/14 border-[#F5B700]/55 text-amber-100'
                : 'bg-emerald-500/14 border-emerald-400/55 text-emerald-100'
              : 'bg-[#FF2A5F]/14 border-[#FF2A5F]/55 text-rose-100'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-mono-num font-extrabold uppercase tracking-wider ${
                activeTarget.side === userSide
                  ? activeTarget.type === 'ban'
                    ? 'bg-[#F5B700] text-[#0A0E17]'
                    : 'bg-emerald-400 text-[#0A0E17]'
                  : 'bg-[#FF2A5F] text-white'
              }`}
            >
              {activeTarget.side === userSide
                ? activeTarget.type === 'ban'
                  ? 'YOUR BAN NOW'
                  : 'YOUR PICK NOW'
                : activeTarget.type === 'ban'
                  ? 'ENEMY BAN NOW'
                  : 'ENEMY PICK NOW'}
            </span>
            <span className="font-semibold">
              {activeTarget.side === userSide
                ? activeTarget.type === 'ban'
                  ? `Clicking any hero bans for YOUR ${activeTarget.side.toUpperCase()} Ban #${activeTarget.index + 1} & jumps to next turn`
                  : `Clicking any hero locks YOUR ${activeTarget.side.toUpperCase()} Pick #${activeTarget.index + 1} (${activeLane ?? 'Flex'}) & jumps to next turn`
                : activeTarget.type === 'ban'
                  ? `Clicking any hero logs ENEMY ${activeTarget.side.toUpperCase()} Ban #${activeTarget.index + 1} & jumps to next turn`
                  : `Clicking any hero logs ENEMY ${activeTarget.side.toUpperCase()} Pick #${activeTarget.index + 1} (AI auto-predicts lane) & jumps to next turn`}
            </span>
          </div>
          <span className="hidden md:inline text-[10.5px] font-mono-num opacity-80">
            Tip: Press <kbd className="px-1 rounded bg-[#0A0E17]/80 border border-slate-700">/</kbd> then <kbd className="px-1 rounded bg-[#0A0E17]/80 border border-slate-700">Enter</kbd>
          </span>
        </div>
      )}

      {/* Search (Speed-Draft Mode: '/' to focus, Enter to instant-lock!) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Speed-Draft Search Box */}
          <div className="relative flex-1 min-w-[240px] max-w-lg">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value.replace(/^\/+/, ''))}
              onKeyDown={handleSpeedDraftSubmit}
              placeholder="Speed-Draft: press '/' to search, Enter to lock hero instantly..."
              className="w-full pl-9 pr-32 py-2 rounded-lg bg-[#0A0E17] border border-slate-700/80 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00E5FF]"
            />
            {firstAvailableMatch ? (
              <button
                type="button"
                onClick={() => {
                  onSelectHero(firstAvailableMatch.id);
                  setSearch('');
                }}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-1 rounded bg-[#00E5FF] text-[#0A0E17] text-[10px] font-extrabold hover:brightness-110 cursor-pointer"
                title="Press Enter to instant-lock"
              >
                <Zap className="w-3 h-3 fill-current" />
                Enter: {firstAvailableMatch.name}
              </button>
            ) : (
              <span className="hidden sm:inline-flex items-center gap-1 absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono-num text-slate-500 pointer-events-none">
                <kbd className="px-1 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">/</kbd>
                Speed Draft
              </span>
            )}
          </div>

          {/* Lane Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLaneFilter('ALL')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                laneFilter === 'ALL'
                  ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/45'
                  : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              All Lanes
            </button>
            {LANES.map((lane) => {
              const active = laneFilter === lane;
              const matchesSlot = activeLane === lane;
              return (
                <button
                  key={lane}
                  type="button"
                  onClick={() => setLaneFilter(active ? 'ALL' : lane)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? LANE_COLORS[lane]
                      : matchesSlot
                        ? 'bg-[#0D1320] text-white border-[#F5B700]/45'
                        : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  <LaneIcon lane={lane} className="w-3.5 h-3.5" />
                  {lane}
                </button>
              );
            })}
          </div>
        </div>

        {/* Role Filter + Sort + Hide Trap Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 mr-1">
              <Filter className="w-3 h-3" />
              Role:
            </span>
            <button
              type="button"
              onClick={() => setRoleFilter('ALL')}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                roleFilter === 'ALL'
                  ? 'bg-slate-700 text-white border-slate-500'
                  : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              All
            </button>
            {ROLES.map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => setRoleFilter(roleFilter === role ? 'ALL' : role)}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                  roleFilter === role
                    ? ROLE_COLORS[role]
                    : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {role}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {laneFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setOnlyNativeLane((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                  !onlyNativeLane
                    ? 'bg-violet-500/18 text-violet-200 border-violet-400/50'
                    : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
                title="Every hero can play every lane — toggle between All 133 ranked by Compatibility % or Native Lane Only"
              >
                <Sparkles className="w-3 h-3" />
                {onlyNativeLane ? 'Native Only' : `All 133 (${laneFilter} Fit %)`}
              </button>
            )}

            <button
              type="button"
              onClick={() => setHideTraps((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                hideTraps
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              <AlertTriangle className="w-3 h-3" />
              {hideTraps ? 'Traps Hidden' : 'Hide Trap Picks'}
            </button>

            <div className="inline-flex items-center gap-1.5 bg-[#0A0E17] border border-slate-700/80 rounded-lg px-2 py-1">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
              <label className="sr-only" htmlFor="hero-sort-select">
                Sort Heroes
              </label>
              <select
                id="hero-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortMode)}
                className="bg-transparent text-xs font-semibold text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="tier" className="bg-[#121826]">
                  Sort: Meta Tier (MPI)
                </option>
                <option value="mpi" className="bg-[#121826]">
                  Sort: Unified MPI Power
                </option>
                <option value="mplContest" className="bg-[#121826]">
                  Sort: MPL Pro % (698g)
                </option>
                <option value="laneFit" className="bg-[#121826]">
                  Sort: Lane Fit %
                </option>
                <option value="recommended" className="bg-[#121826]">
                  Sort: Smart Recommend
                </option>
                <option value="winRate" className="bg-[#121826]">
                  Sort: Win Rate
                </option>
                <option value="banRate" className="bg-[#121826]">
                  Sort: Ban Rate
                </option>
                <option value="name" className="bg-[#121826]">
                  Sort: A–Z
                </option>
              </select>
            </div>

            <span className="text-[11px] font-mono-num text-slate-400">
              {filteredHeroes.length} heroes
            </span>
          </div>
        </div>
      </div>

      {/* Hero Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 max-h-[540px] overflow-y-auto pr-1">
        {filteredHeroes.map((hero) => {
          const st = hero.stats[bracket];
          const trap = isTrapPick(hero, bracket);
          const isPicked = pickedHeroIds.has(hero.id);
          const isBanned = bannedHeroIds.has(hero.id);
          const unavailable = isPicked || isBanned;
          const recInfo = isPicking ? recRankMap.get(hero.id) : undefined;
          const laneCompat = evalLane ? compatMap.get(hero.id) : undefined;

          const mplContest = hero.proTournament?.contestRate ?? 0;
          const mplSummary = hero.proTournament
            ? `MPL: ${hero.proTournament.picks}P/${hero.proTournament.bans}B (${hero.proTournament.contestRate}% C, ${hero.proTournament.winRate}% WR)`
            : 'MPL: 0% contested';
          const mpiText = typeof st.powerIndex === 'number' ? `MPI ${st.powerIndex}/100` : '';

          return (
            <button
              key={hero.id}
              type="button"
              disabled={unavailable || !activeTarget}
              onClick={() => onSelectHero(hero.id)}
              title={
                laneCompat && evalLane
                  ? `${hero.name} in ${evalLane}: ${laneCompat.compatibilityPct}% (${laneCompat.tierLabel}) · ${mpiText} · ${mplSummary} — ${laneCompat.proNote}`
                  : `${hero.name} · ${mpiText} · WR ${st.winRate.toFixed(1)}% / PR ${st.pickRate.toFixed(1)}% / BR ${st.banRate.toFixed(1)}% · ${mplSummary}`
              }
              className={`relative text-left rounded-xl p-2.5 border transition-all flex flex-col justify-between ${
                unavailable
                  ? 'bg-[#0A0E17]/70 border-slate-800/70 opacity-45 cursor-not-allowed'
                  : !activeTarget
                    ? 'bg-[#121826]/90 border-slate-800/90 opacity-85 cursor-default'
                    : recInfo
                      ? 'bg-[#141F30] border-[#F5B700]/65 hud-glow-gold hover:-translate-y-0.5 cursor-pointer'
                      : trap
                        ? 'bg-[#19111B] border-[#FF2A5F]/45 hover:border-[#FF2A5F] hover:-translate-y-0.5 cursor-pointer'
                        : 'bg-[#121826]/95 border-slate-800 hover:border-[#00E5FF]/70 hover:bg-[#162033] hover:-translate-y-0.5 cursor-pointer'
              }`}
            >
              {/* Top Recommendation Ribbon */}
              {recInfo && !unavailable && (
                <div className="flex items-center justify-between mb-1.5 px-1.5 py-0.5 rounded bg-[#F5B700]/18 border border-[#F5B700]/40 text-[9.5px] font-bold text-[#F5B700]">
                  <span className="inline-flex items-center gap-0.5">
                    <Sparkles className="w-2.5 h-2.5" />
                    REC #{recInfo.rank}
                  </span>
                  <span className="font-mono-num">{recInfo.rec.totalScore}</span>
                </div>
              )}

              {/* True Overpicked Trap Pick Ribbon (Low WR + Zero Pro/Ban Backing) */}
              {!recInfo && trap && !unavailable && (
                <div className="flex items-center gap-1 mb-1.5 px-1.5 py-0.5 rounded bg-[#FF2A5F]/18 border border-[#FF2A5F]/45 text-[9.5px] font-bold text-[#FF2A5F]">
                  <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                  TRAP (LOW WR · 0% PRO)
                </div>
              )}

              {/* Pro-Staple / Skill-Cap Ribbon (prevents confusion when MPL staple has low pub WR!) */}
              {!recInfo && !trap && st.metaSignal === 'pro_staple' && !unavailable && (
                <div className="flex items-center justify-between gap-1 mb-1.5 px-1.5 py-0.5 rounded bg-violet-500/18 border border-violet-400/45 text-[9.5px] font-bold text-violet-200">
                  <span>MPL PRO STAPLE</span>
                  <span className="font-mono-num">{Math.round(mplContest)}% C</span>
                </div>
              )}

              {/* Main Card Body */}
              <div className="flex items-center gap-2.5">
                <HeroAvatar hero={hero} size="md" banned={isBanned} />
                <div className="min-w-0 flex-1">
                  <div className="font-display font-bold text-sm text-white leading-tight truncate">
                    {hero.name}
                  </div>
                  <div className="flex items-center gap-1 mt-1 flex-wrap">
                    <TierBadge tier={st.tier} compact />
                    <span
                      className={`text-[9px] font-mono-num font-bold px-1 py-0.5 rounded border ${DAMAGE_BADGE[hero.damageType].className}`}
                    >
                      {DAMAGE_BADGE[hero.damageType].short}
                    </span>
                    {mplContest >= 12 && (
                      <span
                        title={mplSummary}
                        className="text-[8.5px] font-mono-num font-bold px-1 py-0.5 rounded border bg-violet-500/15 text-violet-200 border-violet-400/35"
                      >
                        MPL {Math.round(mplContest)}%
                      </span>
                    )}
                    {hero.patchStatus && (
                      <span
                        title={hero.patchNote}
                        className={`text-[8.5px] font-mono-num font-extrabold uppercase px-1 py-0.5 rounded border ${
                          hero.patchStatus === 'buffed'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45'
                            : hero.patchStatus === 'nerfed'
                              ? 'bg-[#FF2A5F]/20 text-rose-200 border-[#FF2A5F]/45'
                              : hero.patchStatus === 'revamped'
                                ? 'bg-[#F5B700]/20 text-[#F5B700] border-[#F5B700]/45'
                                : 'bg-cyan-500/18 text-cyan-200 border-cyan-400/45'
                        }`}
                      >
                        {hero.patchStatus === 'buffed'
                          ? 'BUFF'
                          : hero.patchStatus === 'nerfed'
                            ? 'NERF'
                            : hero.patchStatus === 'revamped'
                              ? 'REVAMP'
                              : hero.patchStatus === 'new'
                                ? 'NEW'
                                : 'ADJ'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Stats & Lane Compatibility % Footer */}
              <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-1 text-[10px]">
                {laneCompat && evalLane ? (
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono-num text-[9.5px] font-bold border truncate ${
                      laneCompat.isTournamentFlex && !hero.lanes.includes(evalLane)
                        ? 'bg-violet-500/20 text-violet-200 border-violet-400/50'
                        : laneCompat.compatibilityPct >= 84
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                          : laneCompat.compatibilityPct >= 66
                            ? 'bg-cyan-500/15 text-cyan-200 border-cyan-500/35'
                            : laneCompat.compatibilityPct >= 48
                              ? 'bg-amber-500/15 text-amber-200 border-amber-400/35'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                    }`}
                  >
                    {laneCompat.compatibilityPct}%{' '}
                    {laneCompat.isTournamentFlex && !hero.lanes.includes(evalLane)
                      ? 'MPL Flex'
                      : evalLane === 'Jungle'
                        ? 'JGL'
                        : evalLane}
                  </span>
                ) : (
                  <div className="flex items-center gap-1 text-slate-400">
                    {hero.lanes.slice(0, 2).map((l) => (
                      <span
                        key={l}
                        className="inline-flex items-center gap-0.5 text-[9.5px] font-semibold text-slate-300"
                        title={l}
                      >
                        <LaneIcon lane={l} className="w-3 h-3 opacity-80" />
                        {l === 'Jungle' ? 'JGL' : l}
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-1.5 shrink-0 font-mono-num">
                  {typeof st.powerIndex === 'number' && (
                    <span
                      title={`Unified MPI ${st.powerIndex}/100 (Ranked Bayesian WR + Demand Quality + 698-Game MPL Meta)`}
                      className={`text-[9.5px] font-bold ${
                        st.powerIndex >= 74
                          ? 'text-[#00E5FF]'
                          : st.powerIndex >= 58
                            ? 'text-slate-300'
                            : trap
                              ? 'text-[#FF2A5F]'
                              : 'text-slate-400'
                      }`}
                    >
                      P{Math.round(st.powerIndex)}
                    </span>
                  )}
                  <span
                    className={`font-bold ${
                      st.winRate >= 53
                        ? 'text-[#10B981]'
                        : trap
                          ? 'text-[#FF2A5F]'
                          : st.winRate < 46
                            ? 'text-amber-300'
                            : 'text-slate-200'
                    }`}
                  >
                    {st.winRate.toFixed(1)}%
                  </span>
                </div>
              </div>

              {/* Picked / Banned Status Stamp */}
              {unavailable && (
                <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-[#0A0E17]/40">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono-num font-bold uppercase tracking-widest border ${
                      isBanned
                        ? 'bg-[#FF2A5F]/25 text-[#FF2A5F] border-[#FF2A5F]/60'
                        : 'bg-[#00E5FF]/20 text-[#00E5FF] border-[#00E5FF]/50'
                    }`}
                  >
                    {isBanned ? 'BANNED' : 'PICKED'}
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {filteredHeroes.length === 0 && (
        <div className="text-center py-8 text-sm text-slate-400">
          No heroes match the current search and filter criteria.
        </div>
      )}
    </section>
  );
};
