import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Crown,
  Eye,
  EyeOff,
  Loader2,
  Play,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Undo2,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import type {
  ActiveTarget,
  AiSoloQPickAdvice,
  BanMode,
  DraftAnalysisResult,
  DraftSlot,
  Hero,
  Lane,
  MapVariantId,
  PickOrder,
  PlayerProfile,
  RankBracket,
  SoloQVerdict,
  TeamSide,
} from '../types/draft';
import { LANES } from '../data/metaLoader';
import { isTrapPick } from '../utils/draftCalculator';
import {
  getGlobalTurn,
  getRoleTailoredBans,
  getSoloQRecommendations,
} from '../utils/soloQueueEngine';
import {
  predictEnemyNextPicks,
  predictTeamLaning,
} from '../utils/predictionEngine';
import { getHeroLaneCompatibility } from '../utils/laneCompatibility';
import { getSeason42MapGameplan } from '../utils/mapDraftEngine';
import { generateAiSoloQPickAdvice } from '../utils/geminiCoach';
import {
  getDidYouMeanHeroes,
  scoreSmartHeroSearch,
  type QuickInputAction,
} from '../utils/quickHeroParser';
import {
  DAMAGE_BADGE,
  HeroAvatar,
  LANE_COLORS,
  LaneIcon,
  TierBadge,
} from './HeroAvatar';

interface SoloQueueAssistantProps {
  heroes: Hero[];
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
  banMode: BanMode;
  onBanModeChange?: (m: BanMode) => void;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  blueBans: (string | null)[];
  redBans: (string | null)[];
  analysis: DraftAnalysisResult;
  mySide: TeamSide;
  myPickOrder: PickOrder;
  myLane: Lane | 'ALL';
  mapVariant?: MapVariantId;
  onChangeMapVariant?: (m: MapVariantId) => void;
  soloTarget: ActiveTarget;
  playerProfile?: PlayerProfile | null;
  onChangeMySide: (side: TeamSide) => void;
  onChangeMyPickOrder: (order: PickOrder) => void;
  onChangeMyLane: (lane: Lane | 'ALL') => void;
  onQuickSetRedLastPick?: () => void;
  onSelectSoloTarget: (target: ActiveTarget) => void;
  onAssignHeroToTarget: (heroId: string, overrideTarget?: ActiveTarget) => void;
  onClearPick: (side: TeamSide, index: number) => void;
  onClearBan: (side: TeamSide, index: number) => void;
  onChangeSlotLane: (side: TeamSide, index: number, lane: Lane | 'AUTO') => void;
  onAutoSolveAllyLanes?: () => void;
  onAutoSolveEnemyLanes: () => void;
  onQuickCommit: (action: QuickInputAction, heroIds: string[]) => void;
  canUndo: boolean;
  onUndo: () => void;
  onSimulateLobby: () => void;
  onResetLobby: () => void;
  onJumpToMyBuild?: () => void;
}

const PICK_ORDERS: PickOrder[] = [1, 2, 3, 4, 5];

const VERDICT_STYLE: Record<SoloQVerdict, string> = {
  'Safe Blind Pick': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/45',
  'Hard Counter Pick': 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/50',
  'Comp Fixer': 'bg-violet-500/15 text-violet-300 border-violet-500/45',
  'Solo Carry': 'bg-[#F5B700]/18 text-[#F5B700] border-[#F5B700]/50',
  'Meta Staple': 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  'Risky Blind Pick': 'bg-[#FF2A5F]/18 text-[#FF2A5F] border-[#FF2A5F]/50',
};

export const SoloQueueAssistant: React.FC<SoloQueueAssistantProps> = ({
  heroes,
  heroMap,
  bracket,
  banMode,
  onBanModeChange,
  blueSlots,
  redSlots,
  blueBans,
  redBans,
  analysis,
  mySide,
  myPickOrder,
  myLane,
  mapVariant = 'healing_turtle',
  soloTarget,
  playerProfile,
  onChangeMySide,
  onChangeMyPickOrder,
  onChangeMyLane,
  onQuickSetRedLastPick,
  onSelectSoloTarget,
  onAssignHeroToTarget,
  onClearPick,
  onClearBan,
  onChangeSlotLane,
  onAutoSolveAllyLanes,
  onAutoSolveEnemyLanes,
  canUndo,
  onUndo,
  onSimulateLobby,
  onResetLobby,
  onJumpToMyBuild,
}) => {
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerLane, setPickerLane] = useState<Lane | 'ALL'>('ALL');
  const [compareHeroId, setCompareHeroId] = useState<string | null>(null);
  const [aiPickAdvice, setAiPickAdvice] = useState<{
    data: AiSoloQPickAdvice;
    notice?: string;
  } | null>(null);
  const [aiPickLoading, setAiPickLoading] = useState(false);
  const [autoAiSoloQ, setAutoAiSoloQ] = useState(false);
  const aiSoloReqRef = useRef(0);
  const recsSectionRef = useRef<HTMLDivElement | null>(null);
  const pickerSearchInputRef = useRef<HTMLInputElement | null>(null);

  const activeBanPerSide = banMode / 2;
  const enemySide: TeamSide = mySide === 'blue' ? 'red' : 'blue';
  const allySlots = mySide === 'blue' ? blueSlots : redSlots;
  const enemySlots = mySide === 'blue' ? redSlots : blueSlots;
  const mySlotIndex = myPickOrder - 1;
  const myCurrentHeroId = allySlots[mySlotIndex]?.heroId ?? null;
  const myCurrentHero = myCurrentHeroId ? heroMap.get(myCurrentHeroId) ?? null : null;

  const pickedHeroIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of blueSlots) if (s.heroId) set.add(s.heroId);
    for (const s of redSlots) if (s.heroId) set.add(s.heroId);
    return set;
  }, [blueSlots, redSlots]);

  const bannedHeroIds = useMemo(() => {
    const set = new Set<string>();
    for (const id of blueBans.slice(0, activeBanPerSide)) if (id) set.add(id);
    for (const id of redBans.slice(0, activeBanPerSide)) if (id) set.add(id);
    return set;
  }, [blueBans, redBans, activeBanPerSide]);

  const enemyBanIdsList = useMemo(
    () =>
      (mySide === 'blue' ? redBans : blueBans)
        .slice(0, activeBanPerSide)
        .filter((x): x is string => Boolean(x)),
    [mySide, blueBans, redBans, activeBanPerSide]
  );

  const { context, recommendations, wildCardPick, positionGuidance, banTelegraph } = useMemo(
    () =>
      getSoloQRecommendations({
        side: mySide,
        pickOrder: myPickOrder,
        lane: myLane,
        blueSlots,
        redSlots,
        bannedIds: bannedHeroIds,
        heroes,
        bracket,
        limit: 5,
        playerProfile,
        mapVariant,
        enemyBanIds: enemyBanIdsList,
      }),
    [
      mySide,
      myPickOrder,
      myLane,
      blueSlots,
      redSlots,
      bannedHeroIds,
      heroes,
      bracket,
      playerProfile,
      mapVariant,
      enemyBanIdsList,
    ]
  );

  const roleBans = useMemo(
    () =>
      getRoleTailoredBans({
        lane: myLane,
        bannedIds: bannedHeroIds,
        pickedIds: pickedHeroIds,
        heroes,
        bracket,
        limit: 4,
        playerProfile,
      }),
    [myLane, bannedHeroIds, pickedHeroIds, heroes, bracket, playerProfile]
  );

  const enemyNextForecast = useMemo(
    () =>
      predictEnemyNextPicks({
        allySide: mySide,
        blueSlots,
        redSlots,
        bannedIds: bannedHeroIds,
        enemyBanIds: (mySide === 'blue' ? redBans : blueBans)
          .slice(0, activeBanPerSide)
          .filter((x): x is string => Boolean(x)),
        heroes,
        bracket,
        topPerLane: 2,
      }),
    [mySide, blueSlots, redSlots, bannedHeroIds, blueBans, redBans, activeBanPerSide, heroes, bracket]
  );

  // Live 120-permutation Auto-Lane solver for BOTH Enemy picks AND Solo-Q Teammates (in case allies swap heroes!)
  const enemyFlexByHeroId = useMemo(() => {
    const preds = predictTeamLaning(enemySlots, heroMap, allySlots, bracket);
    return new Map(preds.map((p) => [p.heroId, p]));
  }, [enemySlots, heroMap, allySlots, bracket]);

  const allyFlexByHeroId = useMemo(() => {
    const preds = predictTeamLaning(allySlots, heroMap, enemySlots, bracket);
    return new Map(preds.map((p) => [p.heroId, p]));
  }, [allySlots, heroMap, enemySlots, bracket]);

  const runAiSoloQCoach = async () => {
    const reqId = ++aiSoloReqRef.current;
    setAiPickLoading(true);
    try {
      const lockedAllies = allySlots
        .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
        .filter((h): h is Hero => h !== null);
      const lockedEnemies = enemySlots
        .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
        .filter((h): h is Hero => h !== null);
      const banNames = Array.from(bannedHeroIds).map(
        (id) => heroMap.get(id)?.name ?? id
      );
      const res = await generateAiSoloQPickAdvice({
        mySide,
        myPickOrder,
        myLane,
        allyHeroes: lockedAllies,
        enemyHeroes: lockedEnemies,
        bannedNames: banNames,
        topRecs: recommendations,
        bracket,
      });
      if (reqId !== aiSoloReqRef.current) return;
      setAiPickAdvice(res);
    } finally {
      if (reqId === aiSoloReqRef.current) {
        setAiPickLoading(false);
      }
    }
  };

  const soloAiFingerprint = [
    mySide,
    myPickOrder,
    myLane,
    bracket,
    blueSlots.map((s) => s.heroId ?? '').join(','),
    redSlots.map((s) => s.heroId ?? '').join(','),
    blueBans.slice(0, activeBanPerSide).join(','),
    redBans.slice(0, activeBanPerSide).join(','),
  ].join('|');

  useEffect(() => {
    if (!autoAiSoloQ || heroes.length === 0) return;
    const timer = window.setTimeout(() => {
      void runAiSoloQCoach();
    }, 320);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAiSoloQ, soloAiFingerprint, heroes.length]);

  const unavailableHeroIds = useMemo(() => {
    const set = new Set<string>(bannedHeroIds);
    for (const id of pickedHeroIds) set.add(id);
    return set;
  }, [bannedHeroIds, pickedHeroIds]);

  // 2-Second Solo-Q Speed-Input ('/' to focus, Enter to instant-lock!)
  // Phase 1: Simultaneous Blind Bans (auto-dedupes mirror bans when both teams ban the same hero!)
  // Phase 2: Exact 1-2-2-2-2-1 Snake Picks (Blue S1 -> Red S1/S2 -> Blue S2/S3 -> Red S3/S4 -> Blue S4/S5 -> Red S5)
  const [speedQuery, setSpeedQuery] = useState('');
  const [soloInputPhase, setSoloInputPhase] = useState<'bans' | 'picks'>(() =>
    pickedHeroIds.size > 0 ? 'picks' : 'bans'
  );
  const speedInputRef = useRef<HTMLInputElement | null>(null);

  const unifiedBlindBans = useMemo(() => {
    const list: { heroId: string; hero: Hero; side: TeamSide; index: number }[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < activeBanPerSide; i++) {
      const bId = blueBans[i];
      if (bId && !seen.has(bId)) {
        const h = heroMap.get(bId);
        if (h) {
          seen.add(bId);
          list.push({ heroId: bId, hero: h, side: 'blue', index: i });
        }
      }
      const rId = redBans[i];
      if (rId && !seen.has(rId)) {
        const h = heroMap.get(rId);
        if (h) {
          seen.add(rId);
          list.push({ heroId: rId, hero: h, side: 'red', index: i });
        }
      }
    }
    return list;
  }, [blueBans, redBans, activeBanPerSide, heroMap]);

  // If user clicks a specific pick slot or picks begin, auto-switch Speed Input to 1-2-2-2-2-1 Picks mode
  useEffect(() => {
    if (pickedHeroIds.size > 0 && soloInputPhase === 'bans') {
      setSoloInputPhase('picks');
    }
  }, [pickedHeroIds.size, soloInputPhase]);

  useEffect(() => {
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
        speedInputRef.current?.focus();
        speedInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const speedMatches = useMemo(() => {
    const q = speedQuery.trim().toLowerCase();
    if (!q) return [];
    return heroes
      .filter(
        (h) =>
          !unavailableHeroIds.has(h.id) &&
          (h.name.toLowerCase().includes(q) || h.id.includes(q))
      )
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return (b.stats[bracket].powerIndex ?? b.stats[bracket].winRate) - (a.stats[bracket].powerIndex ?? a.stats[bracket].winRate);
      })
      .slice(0, 5);
  }, [speedQuery, heroes, unavailableHeroIds, bracket]);

  // Find the exact next open pick in MLBB 1-2-2-2-2-1 snake order
  const findFirstOpenSnakePick = (): ActiveTarget => {
    const order: { side: TeamSide; index: number }[] = [
      { side: 'blue', index: 0 }, // T1: Blue S1 (1)
      { side: 'red', index: 0 },  // T2: Red S1 (2)
      { side: 'red', index: 1 },  // T3: Red S2
      { side: 'blue', index: 1 }, // T4: Blue S2 (2)
      { side: 'blue', index: 2 }, // T5: Blue S3
      { side: 'red', index: 2 },  // T6: Red S3 (2)
      { side: 'red', index: 3 },  // T7: Red S4
      { side: 'blue', index: 3 }, // T8: Blue S4 (2)
      { side: 'blue', index: 4 }, // T9: Blue S5
      { side: 'red', index: 4 },  // T10: Red S5 (1)
    ];
    for (const step of order) {
      const list = step.side === 'blue' ? blueSlots : redSlots;
      if (!list[step.index]?.heroId) {
        return { type: 'pick', side: step.side, index: step.index };
      }
    }
    return { type: 'pick', side: mySide, index: myPickOrder - 1 };
  };

  const handleStartSnakePicks = () => {
    setSoloInputPhase('picks');
    const nextPick = findFirstOpenSnakePick();
    onSelectSoloTarget(nextPick);
    requestAnimationFrame(() => speedInputRef.current?.focus());
  };

  const handleSpeedLock = (heroId: string) => {
    if (soloInputPhase === 'bans') {
      handleQuickBan(heroId);
      setSpeedQuery('');
      // If all unique ban slots are full, automatically transition into 1-2-2-2-2-1 Picks!
      if (unifiedBlindBans.length + 1 >= banMode) {
        setSoloInputPhase('picks');
        onSelectSoloTarget(findFirstOpenSnakePick());
      }
      return;
    }
    const target: ActiveTarget =
      soloTarget && soloTarget.type === 'pick' ? soloTarget : findFirstOpenSnakePick();
    onAssignHeroToTarget(heroId, target);
    setSpeedQuery('');
  };

  // Quick-assign ban into the next open ban slot
  const handleQuickBan = (heroId: string) => {
    const myBans = mySide === 'blue' ? blueBans : redBans;
    const otherBans = mySide === 'blue' ? redBans : blueBans;
    const openMyIdx = myBans.slice(0, activeBanPerSide).findIndex((b) => !b);
    if (openMyIdx !== -1) {
      onAssignHeroToTarget(heroId, { type: 'ban', side: mySide, index: openMyIdx });
      return;
    }
    const openOtherIdx = otherBans.slice(0, activeBanPerSide).findIndex((b) => !b);
    if (openOtherIdx !== -1) {
      onAssignHeroToTarget(heroId, { type: 'ban', side: enemySide, index: openOtherIdx });
    }
  };

  const targetEvalLane: Lane | null = useMemo(() => {
    if (pickerLane !== 'ALL') return pickerLane;
    if (soloTarget?.type === 'pick') {
      const slotList = soloTarget.side === 'blue' ? blueSlots : redSlots;
      return slotList[soloTarget.index]?.lane ?? null;
    }
    return myLane !== 'ALL' ? myLane : null;
  }, [pickerLane, soloTarget, blueSlots, redSlots, myLane]);

  const pickerCompatMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getHeroLaneCompatibility>>();
    if (!targetEvalLane) return map;
    for (const h of heroes) {
      map.set(h.id, getHeroLaneCompatibility(h, targetEvalLane, bracket));
    }
    return map;
  }, [heroes, targetEvalLane, bracket]);

  const filteredPickerHeroes = useMemo(() => {
    const q = pickerSearch.trim();
    const searchScores = new Map<string, number>();
    return heroes
      .filter((h) => {
        if (!q) return true;
        const compat = pickerCompatMap.get(h.id);
        const extraText = `${compat?.tierLabel ?? ''} ${compat?.proNote ?? ''}`;
        const hit = scoreSmartHeroSearch(h, q, heroes, extraText);
        if (hit.score <= 0) return false;
        searchScores.set(h.id, hit.score);
        return true;
      })
      .sort((a, b) => {
        if (q) {
          const saQ = searchScores.get(a.id) ?? 0;
          const sbQ = searchScores.get(b.id) ?? 0;
          if (sbQ !== saQ) return sbQ - saQ;
        }
        if (pickerLane !== 'ALL') {
          const ca = pickerCompatMap.get(a.id)?.compatibilityPct ?? 50;
          const cb = pickerCompatMap.get(b.id)?.compatibilityPct ?? 50;
          if (cb !== ca) return cb - ca;
        }
        return b.stats[bracket].winRate - a.stats[bracket].winRate;
      });
  }, [heroes, pickerSearch, pickerLane, bracket, pickerCompatMap]);

  const myWinProb = mySide === 'blue' ? analysis.blueWinProb : analysis.redWinProb;
  const enemyWinProb = mySide === 'blue' ? analysis.redWinProb : analysis.blueWinProb;
  const myWarnings = mySide === 'blue' ? analysis.blueWarnings : analysis.redWarnings;

  const describeTarget = (target: ActiveTarget): string => {
    if (!target) return 'Click any teammate, enemy, or ban slot to input a hero';
    if (target.type === 'ban') {
      return `${target.side === mySide ? 'My Team' : 'Enemy'} Ban #${target.index + 1}`;
    }
    if (target.side === mySide && target.index === mySlotIndex) {
      return `YOUR PICK (S${myPickOrder} · ${allySlots[mySlotIndex]?.lane ?? 'Flex'})`;
    }
    const slot =
      target.side === 'blue' ? blueSlots[target.index] : redSlots[target.index];
    return `${target.side === mySide ? 'Teammate' : 'Enemy'} S${target.index + 1} (${
      slot?.lane ?? 'Flex'
    })`;
  };

  const renderSlotCard = (
    slot: DraftSlot,
    idx: number,
    slotSide: TeamSide,
    isMine: boolean
  ) => {
    const hero = slot.heroId ? heroMap.get(slot.heroId) ?? null : null;
    const isMyTeam = slotSide === mySide;
    const slotTurn = getGlobalTurn(slotSide, (idx + 1) as PickOrder);
    const happensBeforeMe = slotTurn < context.globalTurn;
    const isSelected =
      soloTarget?.type === 'pick' &&
      soloTarget.side === slotSide &&
      soloTarget.index === idx;
    const st = hero ? hero.stats[bracket] : null;
    const trap = hero ? isTrapPick(hero, bracket) : false;

    const accentBorder = isMine
      ? 'border-[#F5B700] bg-[#F5B700]/[0.09] hud-glow-gold'
      : isSelected
        ? slotSide === 'blue'
          ? 'border-[#00E5FF] bg-[#00E5FF]/12 hud-glow-blue'
          : 'border-[#FF2A5F] bg-[#FF2A5F]/12 hud-glow-red'
        : hero
          ? trap
            ? 'border-[#FF2A5F]/50 bg-[#1B121D]'
            : 'border-slate-700/85 bg-[#151D2E]/90 hover:border-slate-500'
          : happensBeforeMe
            ? isMyTeam
              ? 'border-[#00E5FF]/35 bg-[#0D1626] hover:border-[#00E5FF]'
              : 'border-[#FF2A5F]/40 bg-[#1A1019] hover:border-[#FF2A5F]'
            : 'border-dashed border-slate-800 bg-[#0B101C]/70 hover:border-slate-600';

    return (
      <div
        key={`sq-${slotSide}-${idx}`}
        onClick={() => onSelectSoloTarget({ type: 'pick', side: slotSide, index: idx })}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectSoloTarget({ type: 'pick', side: slotSide, index: idx });
          }
        }}
        className={`rounded-xl p-2.5 border transition-all cursor-pointer ${accentBorder}`}
      >
        <div className="flex items-center justify-between gap-1.5 mb-1.5">
          <div className="flex items-center gap-1.5">
            <span
              className={`font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded ${
                isMine
                  ? 'bg-[#F5B700] text-[#0A0E17]'
                  : isMyTeam
                    ? 'bg-[#00E5FF]/15 text-[#00E5FF]'
                    : 'bg-[#FF2A5F]/15 text-[#FF2A5F]'
              }`}
            >
              S{idx + 1} · T{slotTurn}
            </span>

            {isMine ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#F5B700]">
                <UserCheck className="w-3 h-3" />
                YOU
              </span>
            ) : happensBeforeMe ? (
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                  isMyTeam ? 'text-cyan-300/90' : 'text-rose-300/90'
                }`}
              >
                <Eye className="w-3 h-3" />
                {isMyTeam ? 'Picks Before You' : 'Revealed Before You'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                <EyeOff className="w-3 h-3" />
                {isMyTeam ? 'After You / Show' : 'Hidden After You'}
              </span>
            )}
          </div>

          {/* Lane Picker (Both Enemy & Solo-Q Teammate slots support AI AUTO-Predict + manual override!) */}
          <div onClick={(e) => e.stopPropagation()}>
            {(() => {
              const supportsAutoLane = !isMine;
              const isAutoLane = supportsAutoLane && slot.laneAuto !== false;
              const flexInfo =
                supportsAutoLane && hero
                  ? isMyTeam
                    ? allyFlexByHeroId.get(hero.id)
                    : enemyFlexByHeroId.get(hero.id)
                  : undefined;
              return (
                <div
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${
                    isAutoLane
                      ? isMyTeam
                        ? 'bg-[#00E5FF]/14 text-cyan-200 border-[#00E5FF]/45'
                        : 'bg-violet-500/18 text-violet-200 border-violet-400/50'
                      : LANE_COLORS[slot.lane]
                  }`}
                  title={
                    isAutoLane && flexInfo
                      ? `AI Auto-Lane (${isMyTeam ? 'Teammate' : 'Enemy'}): ${flexInfo.predictedLane} (${flexInfo.confidence}%)${
                          flexInfo.altLane ? ` · Alt: ${flexInfo.altLane} (${flexInfo.altConfidence}%)` : ''
                        } — Click dropdown to manually lock a specific lane`
                      : isAutoLane
                        ? `Auto-Lane: AI automatically predicts ${isMyTeam ? 'teammate' : 'enemy'} lane when hero is entered (click dropdown to adjust yourself)`
                        : `Locked lane: ${slot.lane}`
                  }
                >
                  {isAutoLane ? (
                    <Sparkles
                      className={`w-3 h-3 shrink-0 ${
                        isMyTeam ? 'text-[#00E5FF]' : 'text-violet-300'
                      }`}
                    />
                  ) : (
                    <LaneIcon lane={slot.lane} className="w-3 h-3" />
                  )}
                  <select
                    aria-label={`Lane for ${slotSide} S${idx + 1}`}
                    value={isAutoLane ? 'AUTO' : slot.lane}
                    onChange={(e) =>
                      onChangeSlotLane(slotSide, idx, e.target.value as Lane | 'AUTO')
                    }
                    className="bg-transparent text-[10px] font-bold uppercase focus:outline-none cursor-pointer"
                  >
                    {supportsAutoLane && (
                      <option
                        value="AUTO"
                        className={`bg-[#121826] ${isMyTeam ? 'text-cyan-200' : 'text-violet-200'}`}
                      >
                        {hero
                          ? `AUTO: ${slot.lane}${flexInfo ? ` ${flexInfo.confidence}%` : ''}`
                          : 'AUTO (AI)'}
                      </option>
                    )}
                    {LANES.map((l) => (
                      <option key={l} value={l} className="bg-[#121826] text-slate-100">
                        {supportsAutoLane ? `Lock ${l}` : l}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })()}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {hero && st ? (
            <>
              <HeroAvatar
                hero={hero}
                size="sm"
                ringColor={isMine ? '#F5B700' : isMyTeam ? '#00E5FF' : '#FF2A5F'}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-display font-bold text-sm text-white truncate">
                    {hero.name}
                  </span>
                  <TierBadge tier={st.tier} compact />
                </div>
                <div className="flex items-center gap-1.5 mt-0.5 text-[10px]">
                  <span
                    className={`px-1 rounded border font-mono-num font-bold ${DAMAGE_BADGE[hero.damageType].className}`}
                  >
                    {DAMAGE_BADGE[hero.damageType].short}
                  </span>
                  <span className="text-slate-400 truncate">
                    {!isMine &&
                    slot.laneAuto !== false &&
                    (isMyTeam ? allyFlexByHeroId : enemyFlexByHeroId).get(hero.id)?.altLane
                      ? (() => {
                          const fl = (isMyTeam ? allyFlexByHeroId : enemyFlexByHeroId).get(hero.id)!;
                          return `AI: ${slot.lane} ${fl.confidence}% · or ${fl.altLane} ${fl.altConfidence}%`;
                        })()
                      : hero.roles.join('/')}
                  </span>
                  <span
                    className={`ml-auto font-mono-num font-semibold ${
                      st.winRate >= 52
                        ? 'text-[#10B981]'
                        : st.winRate < 46
                          ? 'text-[#FF2A5F]'
                          : 'text-slate-300'
                    }`}
                  >
                    {st.winRate.toFixed(1)}%
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearPick(slotSide, idx);
                }}
                className="p-1 rounded text-slate-500 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label={`Clear ${hero.name}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-between py-1">
              <span className="text-xs text-slate-400">
                {isMine
                  ? 'Pick from recommendations →'
                  : happensBeforeMe
                    ? `Click to input ${isMyTeam ? 'teammate' : 'enemy'} pick`
                    : `Optional (${isMyTeam ? 'pre-pick show' : 'later pick'})`}
              </span>
              <Plus className="w-4 h-4 text-slate-500" />
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Solo-Q Lobby Configuration HUD (Set ONCE pre-match) */}
      <section className="hud-panel rounded-xl p-4 border border-[#00E5FF]/25 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40 text-[10px] font-mono-num font-bold uppercase tracking-wider">
                SOLO-Q COPILOT
              </span>
              <h2 className="font-display text-lg sm:text-xl font-bold text-white uppercase tracking-wide">
                Live Ranked Pick-Order Assistant
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Set your side, pick slot (S1–S5), and role, then enter teammate &amp; enemy picks as they happen to get pick-order-safe counter recommendations across all {heroes.length} MLBB heroes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onBanModeChange && (
              <div
                className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80"
                role="group"
                aria-label="Solo-Q Ban Format"
              >
                {([6, 10] as BanMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onBanModeChange(mode)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10.5px] font-mono-num font-bold transition-colors cursor-pointer ${
                      banMode === mode
                        ? 'bg-[#F5B700]/20 text-[#F5B700] border border-[#F5B700]/45'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                    title={mode === 6 ? '6 Bans (3 per side)' : '10 Bans (5 per side — Mythic+)'}
                  >
                    <Shield className="w-3 h-3" />
                    {mode}B
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={onSimulateLobby}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#F5B700] text-[#0A0E17] hover:brightness-110 transition-all shadow-[0_0_16px_rgba(245,183,0,0.25)] cursor-pointer"
              title="Auto-fill realistic bans and picks up to your turn so you can test recommendations immediately"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Simulate Lobby Up To My Turn
            </button>
            <button
              type="button"
              onClick={onResetLobby}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0D1320] border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 cursor-pointer"
            >
              Clear Lobby
            </button>
          </div>
        </div>

        {/* 3-Step Selector Controls: Side | Pick Order | My Role */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
          {/* 1. Side */}
          <div className="rounded-xl bg-[#0B101D] border border-slate-800 p-2.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                1. My Team Side
              </span>
              <span
                className={`text-[10px] font-mono-num font-bold ${
                  mySide === 'blue' ? 'text-[#00E5FF]' : 'text-[#FF2A5F]'
                }`}
              >
                {mySide === 'blue' ? '1st Pick (Blue)' : '2nd Pick (Red)'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onChangeMySide('blue')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                  mySide === 'blue'
                    ? 'bg-[#00E5FF]/18 text-[#00E5FF] border-[#00E5FF]/60 shadow-[0_0_12px_rgba(0,229,255,0.2)]'
                    : 'bg-[#121826] text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                Blue · First Pick
              </button>
              <button
                type="button"
                onClick={() => onChangeMySide('red')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                  mySide === 'red'
                    ? 'bg-[#FF2A5F]/18 text-[#FF2A5F] border-[#FF2A5F]/60 shadow-[0_0_12px_rgba(255,42,95,0.2)]'
                    : 'bg-[#121826] text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                Red · Last Pick
              </button>
            </div>
            {!(mySide === 'red' && myPickOrder === 5) && onQuickSetRedLastPick && (
              <button
                type="button"
                onClick={onQuickSetRedLastPick}
                className="mt-1.5 w-full py-1 px-2 rounded-md text-[10px] font-bold bg-[#FF2A5F]/12 text-rose-200 border border-[#FF2A5F]/35 hover:bg-[#FF2A5F]/22 transition-colors cursor-pointer"
              >
                Quick Set: Red Side · S5 Last Pick (Turn #10/10)
              </button>
            )}
          </div>

          {/* 2. Pick Order (1st..5th) */}
          <div className="rounded-xl bg-[#0B101D] border border-slate-800 p-2.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                2. My Pick Slot
              </span>
              <span className="text-[10px] font-mono-num text-[#F5B700]">
                Draft Turn #{context.globalTurn}/10
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {PICK_ORDERS.map((order) => {
                const active = myPickOrder === order;
                const turn = getGlobalTurn(mySide, order);
                const ordLabel =
                  order === 1
                    ? '1st'
                    : order === 2
                      ? '2nd'
                      : order === 3
                        ? '3rd'
                        : `${order}th`;
                return (
                  <button
                    key={order}
                    type="button"
                    onClick={() => onChangeMyPickOrder(order)}
                    className={`py-1.5 px-1 rounded-lg border text-center transition-all cursor-pointer ${
                      active
                        ? 'bg-[#F5B700]/20 text-[#F5B700] border-[#F5B700]/70'
                        : 'bg-[#121826] text-slate-400 border-slate-800 hover:text-white'
                    }`}
                    title={`S${order} (${ordLabel} Pick on ${mySide} side — Global Draft Turn #${turn})`}
                  >
                    <div className="font-mono-num text-xs font-bold leading-none">
                      S{order}
                    </div>
                    <div className="text-[9px] opacity-80 mt-0.5">{ordLabel}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. My Role / Lane */}
          <div className="rounded-xl bg-[#0B101D] border border-slate-800 p-2.5">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
              3. My Role / Lane
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
              {LANES.map((lane) => {
                const active = myLane === lane;
                return (
                  <button
                    key={lane}
                    type="button"
                    onClick={() => onChangeMyLane(lane)}
                    className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-lg border text-[10px] font-bold transition-all cursor-pointer ${
                      active
                        ? LANE_COLORS[lane]
                        : 'bg-[#121826] text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    <LaneIcon lane={lane} className="w-3.5 h-3.5 mb-0.5" />
                    <span>{lane === 'Jungle' ? 'JGL' : lane}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => onChangeMyLane('ALL')}
                className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-lg border text-[10px] font-bold transition-all cursor-pointer ${
                  myLane === 'ALL'
                    ? 'bg-emerald-500/18 text-emerald-300 border-emerald-500/50'
                    : 'bg-[#121826] text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 mb-0.5" />
                <span>FLEX</span>
              </button>
            </div>
          </div>
        </div>

        {/* Pick-Order Context Advisory Strip + Mini Live Odds */}
        <div className="rounded-xl bg-[#0B101D] border border-slate-800/90 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span
              className={`shrink-0 px-2 py-1 rounded-md text-[10px] font-mono-num font-bold uppercase border ${
                context.stage === 'blind_early'
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  : context.stage === 'mid_draft'
                    ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/40'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
              }`}
            >
              {context.stageLabel}
            </span>
            <p className="text-xs text-slate-300 leading-relaxed">
              {context.stageAdvice}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 bg-[#121826] border border-slate-800 rounded-lg px-3 py-1.5">
            <span className="text-[10px] uppercase text-slate-400 font-semibold">
              My Team Odds
            </span>
            <span
              className={`font-mono-num text-sm font-bold ${
                myWinProb >= 52
                  ? 'text-[#10B981]'
                  : myWinProb <= 48
                    ? 'text-[#FF2A5F]'
                    : 'text-slate-200'
              }`}
            >
              {myWinProb.toFixed(1)}%
            </span>
            <span className="text-slate-600 text-xs">vs</span>
            <span className="font-mono-num text-xs text-slate-400">
              {enemyWinProb.toFixed(1)}%
            </span>
          </div>
        </div>
      </section>

      {/* Unified Ranked Solo-Q 2-Phase Input Bar: (1) Simultaneous Blind Bans -> (2) Auto 1-2-2-2-2-1 Snake Picks */}
      <div className="hud-panel rounded-xl px-3 py-2.5 border border-[#F5B700]/45 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* 2-Phase Toggle: Blind Bans vs 1-2-2-2-2-1 Picks */}
          <div className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSoloInputPhase('bans');
                requestAnimationFrame(() => speedInputRef.current?.focus());
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                soloInputPhase === 'bans'
                  ? 'bg-[#FF2A5F]/22 text-rose-200 border border-[#FF2A5F]/55'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
              title="Simultaneous Blind Bans — enter all revealed banned heroes (mirror bans auto-deduped!)"
            >
              <Ban className="w-3 h-3" />
              <span>1. Blind Bans ({unifiedBlindBans.length}/{banMode})</span>
            </button>
            <button
              type="button"
              onClick={handleStartSnakePicks}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                soloInputPhase === 'picks'
                  ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/55'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
              title="Start or continue the exact MLBB 1-2-2-2-2-1 Pick Pattern"
            >
              <Zap className="w-3 h-3 fill-current" />
              <span>2. Picks (1-2-2-2-2-1)</span>
            </button>
          </div>

          {/* Active Step Pill */}
          {soloInputPhase === 'picks' && soloTarget && soloTarget.type === 'pick' && (
            <span
              className={`px-2 py-1 rounded-md text-[10.5px] font-mono-num font-extrabold uppercase border shrink-0 ${
                soloTarget.side === mySide && soloTarget.index === myPickOrder - 1
                  ? 'bg-[#F5B700]/22 text-[#F5B700] border-[#F5B700]/60'
                  : soloTarget.side === 'blue'
                    ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/45'
                    : 'bg-[#FF2A5F]/15 text-[#FF2A5F] border-[#FF2A5F]/45'
              }`}
            >
              T{getGlobalTurn(soloTarget.side, (soloTarget.index + 1) as PickOrder)} ·{' '}
              {soloTarget.side === mySide && soloTarget.index === myPickOrder - 1
                ? `YOUR PICK (${soloTarget.side} S${soloTarget.index + 1})`
                : `${soloTarget.side} S${soloTarget.index + 1}`}
            </span>
          )}

          {/* Fast Keyboard Input */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              ref={speedInputRef}
              type="text"
              value={speedQuery}
              onChange={(e) => setSpeedQuery(e.target.value.replace(/^\/+/, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && speedMatches[0]) {
                  e.preventDefault();
                  handleSpeedLock(speedMatches[0].id);
                } else if (e.key === 'Escape') {
                  setSpeedQuery('');
                  speedInputRef.current?.blur();
                }
              }}
              placeholder={
                soloInputPhase === 'bans'
                  ? "Type revealed blind bans + Enter (mirror bans auto-deduped)..."
                  : "Press '/' to type next 1-2-2-2-2-1 pick + Enter..."
              }
              className="w-full pl-8 pr-28 py-1.5 rounded-lg bg-[#0A0E17] border border-slate-700/80 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F5B700]"
            />
            {speedMatches[0] ? (
              <button
                type="button"
                onClick={() => handleSpeedLock(speedMatches[0].id)}
                className={`absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold hover:brightness-110 cursor-pointer ${
                  soloInputPhase === 'bans'
                    ? 'bg-[#FF2A5F] text-white'
                    : 'bg-[#F5B700] text-[#0A0E17]'
                }`}
              >
                Enter: {soloInputPhase === 'bans' ? 'Ban' : 'Lock'} {speedMatches[0].name}
              </button>
            ) : (
              <span className="hidden sm:inline-flex items-center gap-1 absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono-num text-slate-500 pointer-events-none">
                <kbd className="px-1 rounded bg-slate-800 border border-slate-700 text-slate-300">/</kbd>
                Fast Log
              </span>
            )}
          </div>

          {speedMatches.length > 1 && (
            <div className="flex flex-wrap items-center gap-1">
              {speedMatches.slice(1, 4).map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => handleSpeedLock(h.id)}
                  className="px-2 py-1 rounded-md text-[10.5px] font-semibold bg-[#0A0E17] border border-slate-700 text-slate-200 hover:border-[#00E5FF] hover:text-[#00E5FF] cursor-pointer"
                >
                  {h.name}
                </button>
              ))}
            </div>
          )}

          {soloInputPhase === 'bans' && (
            <button
              type="button"
              onClick={handleStartSnakePicks}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold bg-[#00E5FF] text-[#0A0E17] hover:brightness-110 cursor-pointer shrink-0"
              title="Done entering blind bans (even if mirror bans left fewer than 10) — jump straight to Blue S1!"
            >
              <span>Done Bans → Start Picks</span>
            </button>
          )}

          {onUndo && (
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#0A0E17] border border-slate-700 text-slate-200 hover:border-[#F5B700] hover:text-[#F5B700] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
              title="Undo last Solo-Q pick or ban (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
          )}
        </div>

        {/* Unified Blind-Ban Chip Strip (handles 6-10 unique bans cleanly when teams mirror-ban!) */}
        {soloInputPhase === 'bans' && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-800/80 text-[10.5px]">
            <span className="text-slate-400 font-semibold mr-1">
              Revealed Bans ({unifiedBlindBans.length} unique):
            </span>
            {unifiedBlindBans.length === 0 ? (
              <span className="text-slate-500">
                Type banned heroes above or tap hot bans:
              </span>
            ) : (
              unifiedBlindBans.map((b) => (
                <button
                  key={`ub-${b.heroId}`}
                  type="button"
                  onClick={() => onClearBan(b.side, b.index)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FF2A5F]/15 border border-[#FF2A5F]/40 text-rose-200 hover:bg-[#FF2A5F]/25 cursor-pointer"
                  title={`Remove ${b.hero.name} ban`}
                >
                  <span>{b.hero.name}</span>
                  <X className="w-3 h-3 opacity-75" />
                </button>
              ))
            )}
            {/* 1-Tap Hot Meta Bans for 2-second blind ban entry */}
            {roleBans
              .filter((rb) => !bannedHeroIds.has(rb.hero.id) && !pickedHeroIds.has(rb.hero.id))
              .slice(0, 5)
              .map((rb) => (
                <button
                  key={`quick-ban-${rb.hero.id}`}
                  type="button"
                  onClick={() => handleSpeedLock(rb.hero.id)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0A0E17] border border-slate-700/80 text-slate-300 hover:border-[#FF2A5F]/60 hover:text-rose-200 cursor-pointer"
                  title={`1-tap ban ${rb.hero.name} (${rb.reason})`}
                >
                  <Plus className="w-2.5 h-2.5 text-[#FF2A5F]" />
                  <span>{rb.hero.name}</span>
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Main 3-Column Solo-Q Workspace: Blue Side (Left) | Smart Recommendations | Red Side (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[295px_minmax(0,1fr)_295px] xl:grid-cols-[320px_minmax(0,1fr)_320px] gap-4 items-start">
        {/* Left: Blue Side (Always Left like MLBB Lobby — Your Team when Blue, Enemy when Red!) */}
          {/* Left: ALWAYS YOUR TEAM (just like MLBB Ranked — Blue 1st Pick or Red 2nd Pick!) */}
          <section className="hud-panel rounded-xl p-3 space-y-2 border border-[#00E5FF]/45">
            <div className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-slate-800">
              <h3 className="font-display text-base font-bold uppercase tracking-wider text-[#00E5FF] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#00E5FF]" />
                {mySide === 'blue' ? 'My Team (1st Pick · Blue)' : 'My Team (2nd Pick · Red)'}
              </h3>
              <div className="flex items-center gap-1.5">
                {onAutoSolveAllyLanes && (
                  <button
                    type="button"
                    onClick={onAutoSolveAllyLanes}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#00E5FF]/15 border border-[#00E5FF]/45 text-[9.5px] font-bold text-cyan-200 hover:bg-[#00E5FF]/25 cursor-pointer"
                    title="Auto-predict all teammate lanes around your locked lane (you can still manually adjust any dropdown)"
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    Auto Lanes
                  </button>
                )}
                <span className="text-[10px] font-mono-num text-slate-400">
                  {allySlots.filter((s) => s.heroId).length}/5
                </span>
              </div>
            </div>

            <div className="space-y-2">
              {allySlots.map((slot, idx) =>
                renderSlotCard(slot, idx, mySide, idx === mySlotIndex)
              )}
            </div>

            {myWarnings.length > 0 && (
              <div className="pt-2 space-y-1.5">
                {myWarnings.slice(0, 3).map((w) => (
                  <div
                    key={w.id}
                    className="rounded-lg bg-[#FF2A5F]/12 border border-[#FF2A5F]/40 px-2.5 py-1.5 text-[10.5px] text-rose-200 flex items-start gap-1.5"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-[#FF2A5F] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">{w.title}: </span>
                      <span className="opacity-85">{w.detail}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

        {/* Center: Pick-Order Smart Recommendations + Role Ban Advice + Bans Strip */}
        <section className="space-y-3.5">
          {/* Top 5 + 1 Crazy Pick Recommendations For YOU */}
          <div ref={recsSectionRef} className="hud-panel rounded-xl p-4 border border-[#F5B700]/30">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold uppercase tracking-wider text-white flex items-center gap-2">
                  <Crown className="w-4 h-4 text-[#F5B700]" />
                  Top 5 Best Picks + 1 Crazy Pick —{' '}
                  <span className="text-[#F5B700]">
                    S{myPickOrder} {myLane === 'ALL' ? 'Flex' : myLane}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {myCurrentHero
                    ? `Currently locked: ${myCurrentHero.name} — showing Top 5 live swap alternatives + 1 Crazy Pick.`
                    : `${positionGuidance.phaseLabel}: ${positionGuidance.headline}`}
                </p>
                {banTelegraph.detected && (
                  <div className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#FF2A5F]/15 border border-[#FF2A5F]/45 text-[10.5px] font-semibold text-rose-200">
                    <AlertTriangle className="w-3 h-3 text-[#FF2A5F] shrink-0" />
                    <span>{banTelegraph.headline}</span>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAutoAiSoloQ((v) => !v)}
                  className={`px-2 py-1 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer ${
                    autoAiSoloQ
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/55'
                      : 'bg-[#0D1320] text-slate-400 border-slate-700 hover:text-white'
                  }`}
                  title="Automatically refresh Gemini Solo-Q Pick Coach whenever picks or bans update"
                >
                  Auto AI: {autoAiSoloQ ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  disabled={aiPickLoading}
                  onClick={runAiSoloQCoach}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-gradient-to-r from-violet-500/25 to-[#00E5FF]/20 text-cyan-100 border border-violet-400/55 hover:brightness-125 transition-all cursor-pointer disabled:opacity-50"
                  title="Optional live Gemini AI Solo-Q verdict covering best pick, Battle Spell, Emblem & enemy skills to respect"
                >
                  {aiPickLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00E5FF]" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[#F5B700]" />
                  )}
                  <span>{aiPickLoading ? 'Asking AI...' : aiPickAdvice ? 'Refresh AI Coach' : 'Ask AI Coach'}</span>
                </button>
                <span className="px-2 py-0.5 rounded-md bg-[#0D1320] border border-slate-700 text-[10px] font-mono-num text-cyan-300">
                  Live: {enemySlots.filter((s) => s.heroId).length} Enemies ·{' '}
                  {allySlots.filter((s, i) => i !== mySlotIndex && s.heroId).length} Allies ·{' '}
                  {bannedHeroIds.size} Bans
                </span>
                {myCurrentHero && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 text-xs font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Locked: {myCurrentHero.name}
                  </span>
                )}
                {myCurrentHero && onJumpToMyBuild && (
                  <button
                    type="button"
                    onClick={onJumpToMyBuild}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#F5B700] to-amber-400 text-[#0A0E17] text-xs font-extrabold shadow-[0_0_12px_rgba(245,183,0,0.3)] hover:brightness-110 transition-all cursor-pointer"
                    title="Jump straight to Builds, Emblems & Spells filtered to your locked hero"
                  >
                    <span>My Build &amp; Emblem →</span>
                  </button>
                )}
              </div>
            </div>

            {/* Optional Expanded AI Solo-Q Verdict Card */}
            {aiPickAdvice && (
              <div className="mb-3 rounded-xl bg-gradient-to-br from-violet-950/55 via-[#0C1324] to-cyan-950/35 border border-violet-400/55 p-3 space-y-2 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-violet-400/25">
                  <div className="flex items-center gap-1.5 font-bold text-[#F5B700]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      AI Solo-Q Verdict: Lock <strong className="text-white">{aiPickAdvice.data.recommendedHero}</strong>
                    </span>
                    <span className="text-[10px] font-normal text-slate-300">
                      (Backup: {aiPickAdvice.data.backupHero})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9.5px] font-mono-num px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-400/40">
                      {aiPickAdvice.data.modelUsed}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAiPickAdvice(null)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                      aria-label="Close AI Solo-Q advice"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {aiPickAdvice.notice && (
                  <div className="text-[10px] text-amber-300">{aiPickAdvice.notice}</div>
                )}
                <p className="text-slate-200 leading-snug">{aiPickAdvice.data.whyThisPick}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[10.5px]">
                  <div className="rounded-lg bg-[#0A0E17]/80 border border-indigo-400/35 p-2">
                    <div className="font-bold text-indigo-300 text-[9.5px] uppercase">
                      Recommended Spell &amp; Emblem
                    </div>
                    <p className="text-slate-200 mt-0.5 leading-snug">
                      {aiPickAdvice.data.spellAndEmblemTip}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#0A0E17]/80 border border-emerald-400/35 p-2">
                    <div className="font-bold text-emerald-300 text-[9.5px] uppercase">
                      Solo-Q Win Plan
                    </div>
                    <p className="text-slate-200 mt-0.5 leading-snug">
                      {aiPickAdvice.data.winPlan}
                    </p>
                  </div>
                </div>
                {(() => {
                  const mapPlan = getSeason42MapGameplan(mapVariant);
                  return (
                    <div className="rounded-lg bg-[#0A0E17]/80 border border-slate-700/70 px-2.5 py-1.5 text-[10.5px] flex items-start gap-2">
                      <span
                        className="w-2 h-2 rounded-full mt-1 shrink-0"
                        style={{ backgroundColor: mapPlan.accent }}
                      />
                      <span className="text-slate-300 leading-snug">
                        <strong className="text-white">{mapPlan.label}:</strong> {mapPlan.tip}
                      </span>
                    </div>
                  );
                })()}
                {aiPickAdvice.data.enemySkillsToRespect.length > 0 && (
                  <div className="text-[10px] text-rose-200 bg-[#FF2A5F]/10 border border-[#FF2A5F]/35 rounded-lg px-2.5 py-1.5">
                    <strong className="text-[#FF2A5F]">Watch Enemy Skills: </strong>
                    {aiPickAdvice.data.enemySkillsToRespect.join(' · ')}
                  </div>
                )}
              </div>
            )}

            {/* 1-Tap Head-to-Head Compare Drawer (#1 vs Selected Alternative or Crazy Pick) */}
            {compareHeroId && recommendations[0] && (() => {
              const pickA = recommendations[0];
              const pickB =
                recommendations.find((r) => r.hero.id === compareHeroId) ??
                (wildCardPick?.hero.id === compareHeroId ? wildCardPick : null);
              if (!pickB || pickB.hero.id === pickA.hero.id) return null;
              const isCrazy = wildCardPick?.hero.id === pickB.hero.id;
              const winDiff = Number(((pickB.winProbDelta ?? 0) - (pickA.winProbDelta ?? 0)).toFixed(1));
              const ctrDiff = pickB.counterScore - pickA.counterScore;
              const safeDiff = pickB.blindSafetyScore - pickA.blindSafetyScore;
              const verdictText =
                winDiff >= 0.8
                  ? `${pickB.hero.name} swings win rate higher (+${winDiff.toFixed(1)}% edge) — great punish pick.`
                  : ctrDiff >= 8
                    ? `${pickB.hero.name} has a sharper direct counter edge (+${ctrDiff} Ctr), while ${pickA.hero.name} is steadier overall.`
                    : safeDiff >= 8
                      ? `${pickB.hero.name} is safer blind (+${safeDiff}% Blind Safe) if enemy counters are still open.`
                      : `${pickA.hero.name} leads overall (${pickA.totalScore} vs ${pickB.totalScore}); lock ${pickB.hero.name} if you prefer ${pickB.hero.damageType} damage or its spike curve.`;

              return (
                <div className="mb-3 rounded-xl bg-gradient-to-r from-[#0A1324] via-[#10182B] to-[#171128] border border-[#00E5FF]/45 p-3 space-y-2.5 animate-fade-in-up">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-mono-num font-extrabold uppercase tracking-wider text-[#00E5FF]">
                      Head-to-Head Pick Compare · #1 vs {isCrazy ? 'Crazy Pick ★' : pickB.hero.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCompareHeroId(null)}
                      className="text-[10.5px] font-bold text-slate-400 hover:text-white px-2 py-0.5 rounded bg-slate-800/80 cursor-pointer"
                    >
                      Close ×
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {[
                      { rec: pickA, label: '#1 TOP PICK', accent: '#F5B700' },
                      { rec: pickB, label: isCrazy ? 'CRAZY PICK ★' : 'ALTERNATIVE', accent: isCrazy ? '#E879F9' : '#00E5FF' },
                    ].map(({ rec, label, accent }) => (
                      <div
                        key={`cmp-${rec.hero.id}`}
                        className="rounded-lg bg-[#0B101D]/90 border border-slate-700/80 p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <HeroAvatar hero={rec.hero} size="sm" ringColor={accent} />
                            <div className="min-w-0">
                              <div className="text-[9px] font-mono-num font-extrabold uppercase" style={{ color: accent }}>
                                {label}
                              </div>
                              <div className="text-xs font-bold text-white truncate">
                                {rec.hero.name} <span className="text-slate-400 font-normal">({rec.hero.damageType})</span>
                              </div>
                            </div>
                          </div>
                          <div className="text-right font-mono-num shrink-0">
                            <div className="text-xs font-extrabold text-emerald-300">
                              {(rec.winProbDelta ?? 0) >= 0 ? `+${(rec.winProbDelta ?? 0).toFixed(1)}%` : `${(rec.winProbDelta ?? 0).toFixed(1)}%`} Win
                            </div>
                            <div className="text-[10px] text-slate-400">{rec.totalScore}/99</div>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-1 text-[9.5px] font-mono-num text-center">
                          <div className="rounded bg-slate-900/90 py-1">
                            <div className="text-slate-400">Early</div>
                            <div className="font-bold text-white">{rec.hero.powerSpikes.early}</div>
                          </div>
                          <div className="rounded bg-slate-900/90 py-1">
                            <div className="text-slate-400">Mid</div>
                            <div className="font-bold text-[#00E5FF]">{rec.hero.powerSpikes.mid}</div>
                          </div>
                          <div className="rounded bg-slate-900/90 py-1">
                            <div className="text-slate-400">Late</div>
                            <div className="font-bold text-[#F5B700]">{rec.hero.powerSpikes.late}</div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            onAssignHeroToTarget(rec.hero.id, {
                              type: 'pick',
                              side: mySide,
                              index: mySlotIndex,
                            });
                            setCompareHeroId(null);
                          }}
                          className="w-full py-1 rounded text-[10.5px] font-bold bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40 hover:bg-[#00E5FF] hover:text-[#0A0E17] transition-colors cursor-pointer"
                        >
                          Lock {rec.hero.name}
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="text-[11px] text-cyan-100/95 bg-[#00E5FF]/10 border border-[#00E5FF]/25 rounded-lg px-2.5 py-1.5">
                    <strong className="text-[#00E5FF]">Verdict:</strong> {verdictText}
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {recommendations.map((rec, idx) => {
                const st = rec.hero.stats[bracket];
                return (
                  <div
                    key={rec.hero.id}
                    className="card-interactive rounded-xl bg-[#0D1320]/95 border border-slate-700/85 hover:border-[#F5B700]/70 p-3 flex flex-col justify-between transition-all"
                  >
                    <div>
                      <div className="flex items-start gap-2.5">
                        <div className="relative">
                          <HeroAvatar hero={rec.hero} size="md" />
                          <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-[#F5B700] text-[#0A0E17] text-[10px] font-mono-num font-extrabold flex items-center justify-center shadow">
                            #{idx + 1}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display font-bold text-base text-white truncate">
                              {rec.hero.name}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {typeof rec.winProbDelta === 'number' && (
                                <span
                                  className={`font-mono-num text-[10px] font-extrabold px-1.5 py-0.5 rounded border ${
                                    rec.winProbDelta >= 0
                                      ? 'bg-emerald-500/18 text-emerald-300 border-emerald-400/40'
                                      : 'bg-[#FF2A5F]/15 text-rose-300 border-[#FF2A5F]/40'
                                  }`}
                                  title="Exact simulated Win Probability shift if you lock this hero now"
                                >
                                  {rec.winProbDelta >= 0 ? `+${rec.winProbDelta.toFixed(1)}%` : `${rec.winProbDelta.toFixed(1)}%`} Win
                                </span>
                              )}
                              <span className="font-mono-num text-sm font-extrabold text-[#10B981]">
                                {rec.totalScore}
                                <span className="text-[10px] text-slate-500">/99</span>
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <TierBadge tier={st.tier} compact />
                            <span
                              className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${VERDICT_STYLE[rec.verdict]}`}
                            >
                              {rec.verdict}
                            </span>
                            {rec.laneCompatPct !== undefined && (
                              <span
                                className={`text-[9px] font-mono-num font-bold px-1.5 py-0.5 rounded border ${
                                  rec.isTournamentFlex
                                    ? 'bg-violet-500/20 text-violet-200 border-violet-400/45'
                                    : 'bg-emerald-500/12 text-emerald-300 border-emerald-500/35'
                                }`}
                              >
                                {rec.laneCompatPct}% {rec.recommendedLane ?? (myLane === 'ALL' ? 'Flex' : myLane)}
                                {rec.isTournamentFlex ? ' Flex' : ''}
                              </span>
                            )}
                            <span className="text-[10px] font-mono-num text-slate-300 ml-auto">
                              {st.winRate.toFixed(1)}% WR
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Mini Telemetry Meters */}
                      <div className="grid grid-cols-3 gap-1.5 mt-2.5 text-[10px]">
                        <div className="rounded bg-[#121826] border border-slate-800 px-2 py-1 text-center">
                          <div className="text-slate-400">Blind Safe</div>
                          <div
                            className={`font-mono-num font-bold ${
                              rec.blindSafetyScore >= 75
                                ? 'text-emerald-400'
                                : rec.blindSafetyScore < 58
                                  ? 'text-[#FF2A5F]'
                                  : 'text-amber-300'
                            }`}
                          >
                            {rec.blindSafetyScore}%
                          </div>
                        </div>
                        <div className="rounded bg-[#121826] border border-slate-800 px-2 py-1 text-center">
                          <div className="text-slate-400">Counter</div>
                          <div className="font-mono-num font-bold text-[#00E5FF]">
                            {rec.counterScore}
                          </div>
                        </div>
                        <div className="rounded bg-[#121826] border border-slate-800 px-2 py-1 text-center">
                          <div className="text-slate-400">Team Fit</div>
                          <div className="font-mono-num font-bold text-violet-300">
                            {rec.synergyScore}
                          </div>
                        </div>
                      </div>

                      {/* Reasons & Open Threat Warnings */}
                      <div className="mt-2 space-y-1">
                        <div className="flex flex-wrap gap-1">
                          {rec.reasons.map((r) => (
                            <span
                              key={r}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-200 border border-slate-700/80"
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                        {rec.openThreats.length > 0 && context.hiddenEnemiesAfterCount > 0 && (
                          <div className="text-[10px] text-amber-300/90 flex items-center gap-1 pt-0.5">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              Open counters: {rec.openThreats.join(', ')}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onAssignHeroToTarget(rec.hero.id, {
                            type: 'pick',
                            side: mySide,
                            index: mySlotIndex,
                          })
                        }
                        className="flex-1 py-1.5 rounded-lg text-xs font-bold bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/45 hover:bg-[#00E5FF] hover:text-[#0A0E17] transition-colors cursor-pointer"
                      >
                        Lock {rec.hero.name}
                      </button>
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setCompareHeroId((prev) => (prev === rec.hero.id ? null : rec.hero.id))
                          }
                          className={`px-2 py-1.5 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer shrink-0 ${
                            compareHeroId === rec.hero.id
                              ? 'bg-[#F5B700] text-[#0A0E17] border-[#F5B700]'
                              : 'bg-[#0A0E17] text-slate-300 border-slate-700 hover:border-[#F5B700]/60 hover:text-white'
                          }`}
                          title="Compare side-by-side against #1 Pick"
                        >
                          vs #1
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* 6th Card: 1 CRAZY / DARK-HORSE POCKET PICK (Suitable but unrecognized!) */}
              {wildCardPick && (() => {
                const wc = wildCardPick;
                const st = wc.hero.stats[bracket];
                return (
                  <div
                    key={`wildcard-${wc.hero.id}`}
                    className="card-interactive rounded-xl bg-gradient-to-br from-fuchsia-950/55 via-[#131026] to-[#0D1320] border-2 border-fuchsia-400/65 hover:border-fuchsia-300 p-3 flex flex-col justify-between transition-all shadow-[0_0_24px_rgba(217,70,239,0.16)]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5 mb-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-extrabold uppercase tracking-wider bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/55">
                          <Sparkles className="w-3 h-3 text-fuchsia-300" />
                          CRAZY POCKET PICK
                        </span>
                        <span className="text-[9.5px] font-mono-num font-bold text-fuchsia-300/90 uppercase">
                          {wc.wildCardTag ?? 'OFF-RADAR SLEEPER'}
                        </span>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <div className="relative">
                          <HeroAvatar hero={wc.hero} size="md" ringColor="#E879F9" />
                          <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-fuchsia-400 text-[#0A0E17] text-[10px] font-mono-num font-extrabold flex items-center justify-center shadow">
                            ★
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display font-bold text-base text-white truncate">
                              {wc.hero.name}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {typeof wc.winProbDelta === 'number' && (
                                <span
                                  className={`font-mono-num text-[10px] font-extrabold px-1.5 py-0.5 rounded border ${
                                    wc.winProbDelta >= 0
                                      ? 'bg-emerald-500/18 text-emerald-300 border-emerald-400/40'
                                      : 'bg-[#FF2A5F]/15 text-rose-300 border-[#FF2A5F]/40'
                                  }`}
                                  title="Exact simulated Win Probability shift if you lock this Crazy Pick now"
                                >
                                  {wc.winProbDelta >= 0 ? `+${wc.winProbDelta.toFixed(1)}%` : `${wc.winProbDelta.toFixed(1)}%`} Win
                                </span>
                              )}
                              <span className="font-mono-num text-sm font-extrabold text-fuchsia-300">
                                {wc.totalScore}
                                <span className="text-[10px] text-slate-400">/99</span>
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <TierBadge tier={st.tier} compact />
                            {wc.laneCompatPct !== undefined && (
                              <span className="text-[9px] font-mono-num font-bold px-1.5 py-0.5 rounded border bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/45">
                                {wc.laneCompatPct}% {wc.recommendedLane ?? (myLane === 'ALL' ? 'Flex' : myLane)}
                              </span>
                            )}
                            <span className="text-[10px] font-mono-num text-slate-300 ml-auto">
                              {st.winRate.toFixed(1)}% WR
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Mini Telemetry Meters */}
                      <div className="grid grid-cols-3 gap-1.5 mt-2.5 text-[10px]">
                        <div className="rounded bg-[#121024] border border-fuchsia-500/25 px-2 py-1 text-center">
                          <div className="text-slate-400">Blind Safe</div>
                          <div className="font-mono-num font-bold text-fuchsia-200">
                            {wc.blindSafetyScore}%
                          </div>
                        </div>
                        <div className="rounded bg-[#121024] border border-fuchsia-500/25 px-2 py-1 text-center">
                          <div className="text-slate-400">Counter</div>
                          <div className="font-mono-num font-bold text-[#00E5FF]">
                            {wc.counterScore}
                          </div>
                        </div>
                        <div className="rounded bg-[#121024] border border-fuchsia-500/25 px-2 py-1 text-center">
                          <div className="text-slate-400">Team Fit</div>
                          <div className="font-mono-num font-bold text-emerald-300">
                            {wc.synergyScore}
                          </div>
                        </div>
                      </div>

                      {wc.wildCardReason && (
                        <div className="mt-2 rounded-lg bg-fuchsia-500/12 border border-fuchsia-400/30 px-2 py-1.5 text-[10.5px] text-fuchsia-100 leading-snug">
                          {wc.wildCardReason}
                        </div>
                      )}
                    </div>

                    <div className="mt-2.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onAssignHeroToTarget(wc.hero.id, {
                            type: 'pick',
                            side: mySide,
                            index: mySlotIndex,
                          })
                        }
                        className="flex-1 py-1.5 rounded-lg text-xs font-bold bg-fuchsia-500/25 text-fuchsia-100 border border-fuchsia-400/60 hover:bg-fuchsia-400 hover:text-[#0A0E17] transition-colors cursor-pointer"
                      >
                        Lock Crazy Pick: {wc.hero.name}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCompareHeroId((prev) => (prev === wc.hero.id ? null : wc.hero.id))
                        }
                        className={`px-2 py-1.5 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer shrink-0 ${
                          compareHeroId === wc.hero.id
                            ? 'bg-fuchsia-400 text-[#0A0E17] border-fuchsia-300'
                            : 'bg-[#121024] text-fuchsia-200 border-fuchsia-400/45 hover:border-fuchsia-300'
                        }`}
                        title="Compare Crazy Pocket Pick side-by-side against #1 Pick"
                      >
                        vs #1
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Enemy Next-Pick Probability Strip (Solo-Q Live Prediction) */}
          {enemyNextForecast.openEnemyLanes.length > 0 && (
            <div className="hud-panel rounded-xl p-3.5 border border-[#FF2A5F]/35 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-[#FF2A5F]" />
                  <h3 className="font-display text-sm font-bold uppercase tracking-widest text-white">
                    Predicted Next Enemy Picks
                  </h3>
                </div>
                <span className="text-[10px] font-mono-num text-slate-400">
                  Open: {enemyNextForecast.openEnemyLanes.join(', ')}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {enemyNextForecast.overallTopPredictions.slice(0, 4).map((p) => (
                  <div
                    key={`sq-epred-${p.hero.id}`}
                    className="rounded-lg bg-[#0D1320] border border-[#FF2A5F]/30 p-2 flex items-center gap-2"
                  >
                    <HeroAvatar hero={p.hero} size="sm" ringColor="#FF2A5F" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-display font-bold text-xs text-white truncate">
                          {p.hero.name}
                        </span>
                        <span className="font-mono-num text-[11px] font-extrabold text-[#FF2A5F]">
                          {p.probability.toFixed(0)}%
                        </span>
                      </div>
                      <div className="text-[9.5px] text-slate-400 leading-snug line-clamp-2 mt-0.5">
                        {p.predictedLane} · {p.reasons[0]}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Role-Tailored Ban Recommendations + Active Ban Slots */}
          <div className="hud-panel rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Ban className="w-4 h-4 text-[#FF2A5F]" />
                <h3 className="font-display text-sm font-bold uppercase tracking-widest text-slate-200">
                  Suggested Bans For Your Role ({myLane === 'ALL' ? 'Flex' : myLane})
                </h3>
              </div>
              <span className="text-[10px] text-slate-400">
                Click to add to lobby bans
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {roleBans.map((b) => (
                <button
                  key={b.hero.id}
                  type="button"
                  onClick={() => handleQuickBan(b.hero.id)}
                  className="text-left rounded-lg p-2 bg-[#0D1320] border border-[#FF2A5F]/30 hover:border-[#FF2A5F] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <HeroAvatar hero={b.hero} size="xs" />
                    <div className="min-w-0">
                      <div className="font-display font-bold text-xs text-white truncate">
                        {b.hero.name}
                      </div>
                      <div className="text-[9.5px] font-mono-num text-[#FF2A5F]">
                        {b.banRate.toFixed(0)}% Ban
                      </div>
                    </div>
                  </div>
                  <div className="text-[9.5px] text-slate-400 mt-1 leading-snug line-clamp-2">
                    {b.reason}
                  </div>
                </button>
              ))}
            </div>

            {/* Active Lobby Bans Bar */}
            <div className="pt-2.5 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { label: 'Blue Bans', side: 'blue' as TeamSide, list: blueBans },
                { label: 'Red Bans', side: 'red' as TeamSide, list: redBans },
              ].map((group) => (
                <div key={group.side}>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 flex items-center gap-1">
                    <Shield className="w-3 h-3" />
                    {group.label}
                  </div>
                  <div
                    className={`grid gap-1.5 ${
                      activeBanPerSide === 5 ? 'grid-cols-5' : 'grid-cols-3'
                    }`}
                  >
                    {group.list.slice(0, activeBanPerSide).map((banId, idx) => {
                      const h = banId ? heroMap.get(banId) ?? null : null;
                      const sel =
                        soloTarget?.type === 'ban' &&
                        soloTarget.side === group.side &&
                        soloTarget.index === idx;
                      return (
                        <div
                          key={`sq-ban-${group.side}-${idx}`}
                          onClick={() =>
                            onSelectSoloTarget({
                              type: 'ban',
                              side: group.side,
                              index: idx,
                            })
                          }
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectSoloTarget({
                                type: 'ban',
                                side: group.side,
                                index: idx,
                              });
                            }
                          }}
                          className={`relative group rounded-lg p-1 border flex flex-col items-center justify-center min-h-[46px] cursor-pointer ${
                            sel
                              ? 'border-[#FF2A5F] bg-[#FF2A5F]/15'
                              : h
                                ? 'border-slate-700 bg-[#121826]'
                                : 'border-dashed border-slate-800 bg-[#0A0E17]/60 hover:border-slate-600'
                          }`}
                        >
                          {h ? (
                            <>
                              <HeroAvatar hero={h} size="xs" banned />
                              <span className="text-[8.5px] text-slate-400 truncate max-w-full mt-0.5">
                                {h.name}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onClearBan(group.side, idx);
                                }}
                                className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-slate-900 border border-slate-600 text-slate-300 hover:bg-[#FF2A5F] hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer"
                                aria-label={`Remove ${h.name} ban`}
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            </>
                          ) : (
                            <span className="text-[9px] font-mono-num text-slate-500">
                              B{idx + 1}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Right: ALWAYS ENEMY TEAM (just like MLBB Ranked — Red 2nd Pick or Blue 1st Pick!) */}
        <section className="hud-panel rounded-xl p-3 space-y-2 border border-[#FF2A5F]/40">
          <div className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-slate-800">
            <h3 className="font-display text-base font-bold uppercase tracking-wider text-[#FF2A5F] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#FF2A5F]" />
              {enemySide === 'red' ? 'Enemy (2nd Pick · Red)' : 'Enemy (1st Pick · Blue)'}
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onAutoSolveEnemyLanes}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-500/18 border border-violet-400/45 text-[9.5px] font-bold text-violet-200 hover:bg-violet-500/30 cursor-pointer"
                title="Reset all enemy slots to AI Auto-Lane and re-solve their most likely lanes live"
              >
                <Sparkles className="w-2.5 h-2.5" />
                Auto Lanes
              </button>
              <span className="text-[10px] font-mono-num text-slate-400">
                {enemySlots.filter((s) => s.heroId).length}/5
              </span>
            </div>
          </div>

          <div className="space-y-2">
            {enemySlots.map((slot, idx) =>
              renderSlotCard(slot, idx, enemySide, false)
            )}
          </div>
        </section>
      </div>

      {/* Fast 133-Hero Lobby Input Picker */}
      <section className="hud-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h3 className="font-display text-base font-bold uppercase tracking-wider text-white">
              Quick Input Hero Picker ({heroes.length} MLBB Heroes)
            </h3>
            <div className="text-xs text-[#00E5FF] font-semibold mt-0.5">
              Assigning to: {describeTarget(soloTarget)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
            <div className="relative min-w-[210px] flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={pickerSearchInputRef}
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && pickerSearch.trim() && soloTarget) {
                    const firstAvail = filteredPickerHeroes.find(
                      (h) => !pickedHeroIds.has(h.id) && !bannedHeroIds.has(h.id)
                    );
                    if (firstAvail) {
                      e.preventDefault();
                      onAssignHeroToTarget(firstAvail.id);
                      setPickerSearch('');
                    }
                  }
                }}
                placeholder='Smart Search: hero, alias ("yz","xb"), typo, "s43", or "vs fanny" · Enter locks...'
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#0A0E17] border border-slate-700/80 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00E5FF]"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setPickerLane('ALL')}
                className={`px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                  pickerLane === 'ALL'
                    ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/45'
                    : 'bg-[#0D1320] text-slate-400 border-slate-800'
                }`}
              >
                All
              </button>
              {LANES.map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setPickerLane(pickerLane === l ? 'ALL' : l)}
                  className={`px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                    pickerLane === l
                      ? LANE_COLORS[l]
                      : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {l === 'Jungle' ? 'JGL' : l}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2 max-h-[340px] overflow-y-auto pr-1">
          {filteredPickerHeroes.map((hero) => {
            const st = hero.stats[bracket];
            const taken = pickedHeroIds.has(hero.id) || bannedHeroIds.has(hero.id);
            const banned = bannedHeroIds.has(hero.id);
            const trap = isTrapPick(hero, bracket);
            const compat = targetEvalLane ? pickerCompatMap.get(hero.id) : undefined;

            return (
              <button
                key={`picker-${hero.id}`}
                type="button"
                disabled={taken || !soloTarget}
                title={
                  compat && targetEvalLane
                    ? `${hero.name} in ${targetEvalLane}: ${compat.compatibilityPct}% (${compat.tierLabel}) — ${compat.proNote}`
                    : undefined
                }
                onClick={() => {
                  onAssignHeroToTarget(hero.id);
                  setPickerSearch('');
                }}
                className={`relative text-left rounded-lg p-2 border transition-all flex items-center gap-2 ${
                  taken
                    ? 'bg-[#0A0E17]/60 border-slate-800/60 opacity-40 cursor-not-allowed'
                    : trap
                      ? 'bg-[#19111B] border-[#FF2A5F]/40 hover:border-[#FF2A5F] cursor-pointer'
                      : 'bg-[#121826] border-slate-800 hover:border-[#00E5FF] cursor-pointer'
                }`}
              >
                <HeroAvatar hero={hero} size="sm" banned={banned} />
                <div className="min-w-0 flex-1">
                  <div className="font-display font-bold text-xs text-white truncate leading-tight">
                    {hero.name}
                  </div>
                  <div className="flex items-center justify-between text-[9.5px] font-mono-num mt-0.5 gap-1">
                    {compat ? (
                      <span
                        className={`font-bold ${
                          compat.isTournamentFlex && !hero.lanes.includes(targetEvalLane!)
                            ? 'text-violet-300'
                            : compat.compatibilityPct >= 82
                              ? 'text-emerald-400'
                              : compat.compatibilityPct >= 62
                                ? 'text-cyan-300'
                                : 'text-amber-300'
                        }`}
                      >
                        {compat.compatibilityPct}%{compat.isTournamentFlex && !hero.lanes.includes(targetEvalLane!) ? 'F' : ''}
                      </span>
                    ) : (
                      <span
                        className={
                          st.tier === 'SS'
                            ? 'text-[#F5B700] font-bold'
                            : st.tier === 'Trap'
                              ? 'text-[#FF2A5F] font-bold'
                              : 'text-slate-400'
                        }
                      >
                        {st.tier}
                      </span>
                    )}
                    <span className="text-slate-300">{st.winRate.toFixed(0)}%</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        {filteredPickerHeroes.length === 0 && pickerSearch.trim().length >= 2 && (() => {
          const suggestions = getDidYouMeanHeroes(heroes, pickerSearch, 4);
          return (
            <div className="text-center py-4 space-y-2">
              <div className="text-xs text-slate-400">
                No exact match for <span className="text-white font-semibold">&ldquo;{pickerSearch}&rdquo;</span>.
              </div>
              {suggestions.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="text-xs text-amber-300 font-semibold">Did you mean:</span>
                  {suggestions.map((sug) => {
                    const taken = pickedHeroIds.has(sug.id) || bannedHeroIds.has(sug.id);
                    return (
                      <button
                        key={`sq-dym-${sug.id}`}
                        type="button"
                        disabled={taken || !soloTarget}
                        onClick={() => {
                          if (!taken && soloTarget) {
                            onAssignHeroToTarget(sug.id);
                            setPickerSearch('');
                          } else {
                            setPickerSearch(sug.name);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/45 hover:bg-[#00E5FF] hover:text-[#0A0E17] transition-colors cursor-pointer disabled:opacity-40"
                      >
                        <HeroAvatar hero={sug} size="xs" />
                        <span>{sug.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}
      </section>

      {/* One-Thumb Mobile Quick-Draft Dock (< md screens) */}
      <div className="md:hidden fixed bottom-3 left-3 right-3 z-40 mobile-dock-glass rounded-2xl border border-[#00E5FF]/35 px-2.5 py-2 flex items-center justify-between gap-2 shadow-[0_8px_30px_rgba(0,0,0,0.65)]">
        <button
          type="button"
          onClick={() => {
            pickerSearchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            window.setTimeout(() => pickerSearchInputRef.current?.focus(), 220);
          }}
          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold bg-[#00E5FF]/18 text-[#00E5FF] border border-[#00E5FF]/45"
        >
          <Search className="w-3.5 h-3.5" />
          <span>Search Hero</span>
        </button>
        <button
          type="button"
          onClick={() =>
            recsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold bg-[#F5B700]/18 text-[#F5B700] border border-[#F5B700]/45"
        >
          <Crown className="w-3.5 h-3.5" />
          <span>Top 5 + ★</span>
        </button>
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-800/90 text-slate-200 border border-slate-700 disabled:opacity-40"
        >
          Undo
        </button>
      </div>
    </div>
  );
};
