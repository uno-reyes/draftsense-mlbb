import React, { useMemo, useState } from 'react';
import { Crown, Scale, Shield, Sparkles, Swords, X } from 'lucide-react';
import type {
  DraftAnalysisResult,
  DraftSlot,
  Hero,
  Lane,
  RankBracket,
  TeamSide,
} from '../types/draft';
import { calculateDraftAnalysis } from '../utils/draftCalculator';
import { buildHeroPlan } from '../utils/buildEngine';
import { getHeroLaneCompatibility } from '../utils/laneCompatibility';
import { HeroAvatar, LaneIcon, TierBadge } from './HeroAvatar';

interface PickCompareModalProps {
  open: boolean;
  initialHeroAId: string | null;
  initialHeroBId: string | null;
  lane: Lane;
  pickingSide: TeamSide;
  slotIndex: number;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  heroes: Hero[];
  heroMap: Map<string, Hero>;
  unavailableIds: Set<string>;
  bracket: RankBracket;
  currentAnalysis: DraftAnalysisResult;
  onLockHero: (heroId: string, lane: Lane) => void;
  onClose: () => void;
}

export const PickCompareModal: React.FC<PickCompareModalProps> = ({
  open,
  initialHeroAId,
  initialHeroBId,
  lane,
  pickingSide,
  slotIndex,
  blueSlots,
  redSlots,
  heroes,
  heroMap,
  unavailableIds,
  bracket,
  currentAnalysis,
  onLockHero,
  onClose,
}) => {
  const openCandidates = useMemo(
    () =>
      heroes
        .filter((h) => !unavailableIds.has(h.id))
        .sort(
          (a, b) =>
            getHeroLaneCompatibility(b, lane, bracket).compatibilityPct -
              getHeroLaneCompatibility(a, lane, bracket).compatibilityPct ||
            b.stats[bracket].winRate - a.stats[bracket].winRate
        ),
    [heroes, unavailableIds, lane, bracket]
  );

  const [heroAId, setHeroAId] = useState<string>(
    initialHeroAId ?? openCandidates[0]?.id ?? ''
  );
  const [heroBId, setHeroBId] = useState<string>(
    initialHeroBId ?? openCandidates[1]?.id ?? ''
  );

  React.useEffect(() => {
    if (!open) return;
    setHeroAId(initialHeroAId ?? openCandidates[0]?.id ?? '');
    setHeroBId(initialHeroBId ?? openCandidates[1]?.id ?? '');
  }, [open, initialHeroAId, initialHeroBId, openCandidates]);

  const baseWinPct =
    pickingSide === 'blue' ? currentAnalysis.blueWinProb : currentAnalysis.redWinProb;

  const simulateCandidate = (heroId: string) => {
    const hero = heroMap.get(heroId);
    if (!hero) return null;

    const simBlue = blueSlots.map((s, i) =>
      pickingSide === 'blue' && i === slotIndex ? { ...s, heroId, lane } : s
    );
    const simRed = redSlots.map((s, i) =>
      pickingSide === 'red' && i === slotIndex ? { ...s, heroId, lane } : s
    );
    const simAnalysis = calculateDraftAnalysis(simBlue, simRed, heroes, bracket, {
      userSide: pickingSide,
    });
    const simWinPct =
      pickingSide === 'blue' ? simAnalysis.blueWinProb : simAnalysis.redWinProb;
    const winDelta = Number((simWinPct - baseWinPct).toFixed(1));

    const ownSlots = pickingSide === 'blue' ? simBlue : simRed;
    const oppSlots = pickingSide === 'blue' ? simRed : simBlue;
    const ownHeroes = ownSlots
      .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
      .filter((h): h is Hero => Boolean(h));
    const oppHeroes = oppSlots
      .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
      .filter((h): h is Hero => Boolean(h));

    const plan = buildHeroPlan({
      hero,
      side: pickingSide,
      lane,
      allyHeroes: ownHeroes,
      enemyHeroes: oppHeroes,
    });
    const compat = getHeroLaneCompatibility(hero, lane, bracket);
    const combos =
      pickingSide === 'blue'
        ? simAnalysis.combatBreakdown?.blueCombos ?? []
        : simAnalysis.combatBreakdown?.redCombos ?? [];
    const scenarios = (simAnalysis.combatBreakdown?.scenarios ?? []).map((sc) => ({
      id: sc.id,
      label: sc.shortLabel,
      pct: pickingSide === 'blue' ? sc.blueWinPct : sc.redWinPct,
    }));

    return {
      hero,
      simWinPct,
      winDelta,
      plan,
      compat,
      combos,
      scenarios,
      mplContest: Math.round(hero.proTournament?.contestRate ?? 0),
      mplWr: hero.proTournament ? Number(hero.proTournament.winRate.toFixed(1)) : null,
    };
  };

  const simA = useMemo(() => (open ? simulateCandidate(heroAId) : null), [open, heroAId, blueSlots, redSlots, lane, pickingSide, slotIndex, bracket]);
  const simB = useMemo(() => (open ? simulateCandidate(heroBId) : null), [open, heroBId, blueSlots, redSlots, lane, pickingSide, slotIndex, bracket]);

  if (!open) return null;

  const winner: 'A' | 'B' | 'tie' =
    simA && simB
      ? simA.simWinPct > simB.simWinPct + 0.15
        ? 'A'
        : simB.simWinPct > simA.simWinPct + 0.15
          ? 'B'
          : 'tie'
      : 'tie';

  const renderCard = (
    sim: ReturnType<typeof simulateCandidate>,
    sideKey: 'A' | 'B',
    selectedId: string,
    onChangeId: (id: string) => void
  ) => {
    const isA = sideKey === 'A';
    const isWin = winner === sideKey;
    const accentBorder = isA ? 'border-[#00E5FF]/55' : 'border-[#F5B700]/55';
    const accentBg = isA ? 'from-[#00E5FF]/14' : 'from-[#F5B700]/14';
    const accentText = isA ? 'text-[#00E5FF]' : 'text-[#F5B700]';
    const barColor = isA ? 'bg-[#00E5FF]' : 'bg-[#F5B700]';

    return (
      <div
        className={`rounded-xl border ${accentBorder} bg-gradient-to-b ${accentBg} via-[#0E1525] to-[#0A0E17] p-3.5 space-y-3 relative`}
      >
        {/* Selector + Winner Badge */}
        <div className="flex items-center justify-between gap-2">
          <select
            value={selectedId}
            onChange={(e) => onChangeId(e.target.value)}
            aria-label={`Select Hero ${sideKey} to compare`}
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0A0E17] border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-[#00E5FF] cursor-pointer"
          >
            {openCandidates.map((h) => (
              <option key={h.id} value={h.id} className="bg-[#0A0E17] text-white">
                {h.name} ({getHeroLaneCompatibility(h, lane, bracket).compatibilityPct}% {lane} · {h.stats[bracket].tier})
              </option>
            ))}
          </select>
          {isWin && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 text-[10px] font-mono-num font-extrabold uppercase shrink-0">
              <Crown className="w-3 h-3 text-[#F5B700]" />
              Best Edge
            </span>
          )}
        </div>

        {sim ? (
          <>
            {/* Hero Identity + Simulated Win % */}
            <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-slate-800/80">
              <div className="flex items-center gap-2.5 min-w-0">
                <HeroAvatar
                  hero={sim.hero}
                  size="md"
                  ringColor={isA ? '#00E5FF' : '#F5B700'}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-display text-lg font-extrabold text-white truncate">
                      {sim.hero.name}
                    </span>
                    <TierBadge tier={sim.hero.stats[bracket].tier} compact />
                  </div>
                  <div className="text-[10.5px] text-slate-400">
                    {sim.compat.compatibilityPct}% {lane} Fit · {sim.hero.damageType}
                    {sim.mplContest >= 5 ? ` · MPL ${sim.mplContest}% P/B` : ''}
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className={`font-mono-num text-2xl font-extrabold leading-none ${accentText}`}>
                  {sim.simWinPct.toFixed(1)}%
                </div>
                <div
                  className={`font-mono-num text-[11px] font-bold mt-0.5 ${
                    sim.winDelta > 0
                      ? 'text-emerald-300'
                      : sim.winDelta < 0
                        ? 'text-rose-300'
                        : 'text-slate-400'
                  }`}
                >
                  {sim.winDelta >= 0 ? '+' : ''}
                  {sim.winDelta.toFixed(1)}% Win Lift
                </div>
              </div>
            </div>

            {/* Power Spikes Visual Bars (Early / Mid / Late) */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Power Spike Curve
              </div>
              <div className="grid grid-cols-3 gap-2 text-[10px]">
                {(
                  [
                    { label: 'Early 0–6m', val: sim.hero.powerSpikes.early },
                    { label: 'Mid 6–12m', val: sim.hero.powerSpikes.mid },
                    { label: 'Late 12+m', val: sim.hero.powerSpikes.late },
                  ] as const
                ).map((sp) => (
                  <div key={sp.label} className="rounded-lg bg-[#0A0E17]/80 border border-slate-800 p-1.5">
                    <div className="flex justify-between font-mono-num text-[9.5px] text-slate-300 mb-1">
                      <span>{sp.label.split(' ')[0]}</span>
                      <span className="font-bold text-white">{sp.val}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div className={`h-full rounded-full ${barColor}`} style={{ width: `${sp.val}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 5 Combat Scenarios Bars */}
            {sim.scenarios.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  5 Combat Scenarios After Lock
                </div>
                <div className="space-y-1">
                  {sim.scenarios.map((sc) => (
                    <div key={sc.id} className="flex items-center gap-2 text-[10px]">
                      <span className="w-24 text-slate-300 truncate">{sc.label}</span>
                      <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            sc.pct >= 53 ? 'bg-emerald-400' : sc.pct <= 47 ? 'bg-[#FF2A5F]' : barColor
                          }`}
                          style={{ width: `${sc.pct}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-mono-num font-bold text-slate-200">
                        {sc.pct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Spell + Archetype + Combos */}
            <div className="rounded-lg bg-[#0A0E17]/85 border border-slate-800 p-2.5 space-y-1.5 text-[10.5px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/45 text-indigo-200 font-bold">
                  <Shield className="w-3 h-3" />
                  {sim.plan.battleSpell}
                </span>
                {sim.plan.buildArchetypeLabel && (
                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200 font-semibold">
                    {sim.plan.buildArchetypeLabel}
                  </span>
                )}
              </div>
              {sim.combos.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 text-[10px] text-emerald-200">
                  <Sparkles className="w-3 h-3 text-[#F5B700] shrink-0" />
                  <span className="font-semibold">
                    Combos: {sim.combos.slice(0, 2).map((c) => `${c.name} (${c.synergyStrength})`).join(' · ')}
                  </span>
                </div>
              )}
            </div>

            {/* 1-Click Lock CTA */}
            <button
              type="button"
              onClick={() => {
                onLockHero(sim.hero.id, lane);
                onClose();
              }}
              className={`w-full py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer ${
                isA
                  ? 'bg-[#00E5FF] text-[#0A0E17] hover:brightness-110 shadow-[0_0_16px_rgba(0,229,255,0.28)]'
                  : 'bg-[#F5B700] text-[#0A0E17] hover:brightness-110 shadow-[0_0_16px_rgba(245,183,0,0.28)]'
              }`}
            >
              Lock {sim.hero.name} ({lane}) Now
            </button>
          </>
        ) : null}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/78 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Side-by-Side What-If Pick Comparator"
    >
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto hud-panel rounded-2xl border border-[#00E5FF]/45 bg-[#0A0E17] shadow-[0_0_44px_rgba(0,229,255,0.18)]">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 py-3.5 bg-gradient-to-r from-[#00E5FF]/15 via-[#0E1526] to-[#F5B700]/15 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-400/50 flex items-center justify-center">
              <Scale className="w-5 h-5 text-[#00E5FF]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-extrabold uppercase tracking-wide text-white">
                  What-If Pick Comparator
                </h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#00E5FF]/15 border border-[#00E5FF]/45 text-[10px] font-mono-num font-bold text-[#00E5FF]">
                  <LaneIcon lane={lane} className="w-3 h-3" />
                  {pickingSide.toUpperCase()} {lane}
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                Simulates locking either hero into your exact 5v5 draft — compare live Win % Lift, 5 Combat Scenarios, Combos &amp; Spells.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Dual Side-by-Side Comparison */}
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 relative">
          {renderCard(simA, 'A', heroAId, setHeroAId)}
          {renderCard(simB, 'B', heroBId, setHeroBId)}
        </div>

        {simA && simB && (
          <div className="px-4 pb-4">
            <div className="rounded-xl bg-[#0F1626] border border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Swords className="w-4 h-4 text-[#F5B700] shrink-0" />
                <span className="text-slate-200">
                  {winner === 'tie' ? (
                    <>
                      Dead even (<strong className="text-white">{simA.hero.name}</strong> vs{' '}
                      <strong className="text-white">{simB.hero.name}</strong> both project{' '}
                      <strong className="text-emerald-300">{simA.simWinPct.toFixed(1)}%</strong>) — pick your higher comfort hero!
                    </>
                  ) : (
                    <>
                      <strong className={winner === 'A' ? 'text-[#00E5FF]' : 'text-[#F5B700]'}>
                        {winner === 'A' ? simA.hero.name : simB.hero.name}
                      </strong>{' '}
                      edges ahead by{' '}
                      <strong className="text-emerald-300">
                        +{Math.abs(simA.simWinPct - simB.simWinPct).toFixed(1)}%
                      </strong>{' '}
                      simulated 5v5 win probability!
                    </>
                  )}
                </span>
              </div>
              <span className="text-[10px] font-mono-num text-slate-400">
                Baseline: {baseWinPct.toFixed(1)}%
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
