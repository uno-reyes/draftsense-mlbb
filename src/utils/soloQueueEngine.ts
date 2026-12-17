import type {
  DraftPositionGuidance,
  DraftSlot,
  EnemyBanTelegraph,
  Hero,
  Lane,
  MapVariantId,
  PickOrder,
  PlayerProfile,
  RankBracket,
  SoloQBanSuggestion,
  SoloQPickContext,
  SoloQRecommendation,
  SoloQStage,
  SoloQVerdict,
  TeamSide,
} from '../types/draft';
import {
  calculateDraftAnalysis,
  clamp,
  evaluateCurveAndDamageBalance,
  evaluateEnemyBanTelegraph,
  evaluateHeroMatchup,
  evaluateSeason43PatchFit,
  evaluateTeamComposition,
  getDraftPositionGuidance,
  getHeroMetaScore,
  getRoleMatchupMultiplier,
  isTrapPick,
} from './draftCalculator';
import { getPersonalMasteryModifier } from './playerProfile';
import { getHeroLaneCompatibility } from './laneCompatibility';
import { detectTeamSkillCombos } from './combatMechanics';
import { evaluateHeroMapFit } from './mapDraftEngine';
import { LANES } from '../data/metaLoader';

/**
 * Standard MLBB Ranked / Tournament Snake Draft Order (1-2-2-2-2-1):
 *   Turn 1: Blue S1
 *   Turn 2: Red S1
 *   Turn 3: Red S2
 *   Turn 4: Blue S2
 *   Turn 5: Blue S3
 *   Turn 6: Red S3
 *   Turn 7: Red S4
 *   Turn 8: Blue S4
 *   Turn 9: Blue S5
 *   Turn 10: Red S5 (Last Pick)
 */
const GLOBAL_TURN_MAP: Record<TeamSide, Record<PickOrder, number>> = {
  blue: { 1: 1, 2: 4, 3: 5, 4: 8, 5: 9 },
  red: { 1: 2, 2: 3, 3: 6, 4: 7, 5: 10 },
};

export function getGlobalTurn(side: TeamSide, pickOrder: PickOrder): number {
  return GLOBAL_TURN_MAP[side][pickOrder];
}

export function getSoloQPickContext(
  side: TeamSide,
  pickOrder: PickOrder
): SoloQPickContext {
  const globalTurn = getGlobalTurn(side, pickOrder);
  const enemySide: TeamSide = side === 'blue' ? 'red' : 'blue';

  const allyTurnsBefore: number[] = [];
  const enemyTurnsBefore: number[] = [];

  for (let i = 1; i <= 5; i++) {
    const order = i as PickOrder;
    if (getGlobalTurn(side, order) < globalTurn) {
      allyTurnsBefore.push(i - 1); // 0-based slot index
    }
    if (getGlobalTurn(enemySide, order) < globalTurn) {
      enemyTurnsBefore.push(i - 1);
    }
  }

  const enemiesBeforeCount = enemyTurnsBefore.length;
  const hiddenEnemiesAfterCount = 5 - enemiesBeforeCount;
  const alliesBeforeCount = allyTurnsBefore.length;

  let stage: SoloQStage;
  let stageLabel: string;
  let stageAdvice: string;

  if (hiddenEnemiesAfterCount >= 4) {
    stage = 'blind_early';
    stageLabel =
      globalTurn === 1 ? 'Blind First Pick (S1)' : 'Early Rotation Pick';
    stageAdvice = `Enemy still has ${hiddenEnemiesAfterCount} hidden picks after you. Prioritize blind-safe, flex-lane, or hard-to-counter meta staples — avoid easily shut-down heroes unless their counters are banned.`;
  } else if (hiddenEnemiesAfterCount >= 2) {
    stage = 'mid_draft';
    stageLabel = 'Mid-Draft Bridge Pick';
    stageAdvice = `${enemiesBeforeCount} enemy picks are revealed and ${hiddenEnemiesAfterCount} remain hidden. Counter exposed enemy threats while covering team gaps (Frontline, Hard CC, or Magic/Physical split).`;
  } else {
    stage = 'late_counter';
    stageLabel =
      globalTurn === 10
        ? 'Ultimate Last Pick (Counter Slot)'
        : 'Late Counter & Closer Pick';
    stageAdvice =
      hiddenEnemiesAfterCount === 0
        ? 'All 5 enemy heroes are locked in! Zero blind-pick risk — lock the hardest direct counter or composition closer to swing the matchup.'
        : '4 of 5 enemy heroes are already revealed. Prioritize hard counter-matchups and fixing any missing team pillar.';
  }

  return {
    side,
    pickOrder,
    globalTurn,
    stage,
    stageLabel,
    stageAdvice,
    enemiesBeforeCount,
    hiddenEnemiesAfterCount,
    alliesBeforeCount,
    allyTurnsBefore,
    enemyTurnsBefore,
  };
}

/**
 * Evaluates a candidate hero's Solo-Q self-reliance / carry agency (0-100)
 * tailored to their lane role (e.g., Roam agency values playmaking & CC;
 * Jungle/Gold/Mid/EXP values kill threat, mobility, wave/objective control).
 */
function computeSoloCarryScore(hero: Hero, lane: Lane): number {
  const a = hero.attributes;
  if (lane === 'Roam') {
    // Solo-Q roam agency comes from reliable engage, pick-off & tempo rather than passive reliance
    const playmaking =
      a.cc * 0.42 + a.frontline * 0.24 + a.mobility * 0.18 + a.burst * 0.16;
    return clamp(Math.round(playmaking), 30, 98);
  }
  const dmg = Math.max(a.burst, a.sustainedDps) * 0.35 + (a.burst + a.sustainedDps) * 0.14;
  const agency = dmg + a.mobility * 0.22 + a.objective * 0.18 + a.sustain * 0.11;
  return clamp(Math.round(agency), 30, 98);
}

/**
 * Evaluates Blind-Pick Safety (0-100) given which counters are currently open vs banned,
 * and how many hidden enemy picks remain after the player's turn.
 */
function computeBlindSafety(
  candidate: Hero,
  heroMap: Map<string, Hero>,
  bannedIds: Set<string>,
  allyPickedIds: Set<string>,
  enemyPickedIds: Set<string>,
  bracket: RankBracket,
  hiddenEnemiesAfterCount: number
): {
  blindSafetyScore: number;
  openThreats: string[];
  bannedCounters: string[];
} {
  const openThreats: { name: string; danger: number }[] = [];
  const bannedCounters: string[] = [];

  // Combine curated weakAgainst + live empirical Moonton GMS hard counters (delta <= -1.8%)
  const counterIds = new Set<string>(candidate.weakAgainst);
  for (const [oppId, delta] of Object.entries(candidate.empiricalCounters ?? {})) {
    if (delta <= -1.8) counterIds.add(oppId);
  }

  for (const counterId of counterIds) {
    const counterHero = heroMap.get(counterId);
    if (!counterHero) continue;

    if (bannedIds.has(counterId)) {
      bannedCounters.push(counterHero.name);
      continue;
    }
    if (allyPickedIds.has(counterId) || enemyPickedIds.has(counterId)) {
      continue;
    }

    const st = counterHero.stats[bracket];
    const empDrop = candidate.empiricalCounters?.[counterId];
    const empWeight = typeof empDrop === 'number' && empDrop < 0 ? Math.abs(empDrop) * 2.2 : 5.5;
    // Meta-viable open counters are far more dangerous than unplayed 43% WR heroes
    const viability = st.winRate >= 50 ? 1.18 : st.winRate >= 47 ? 0.85 : 0.45;
    const danger = (empWeight + st.pickRate * 0.35) * viability;
    openThreats.push({ name: counterHero.name, danger });
  }

  openThreats.sort((a, b) => b.danger - a.danger);

  // If 0 enemy picks remain after you (Red S5), blind-pick risk is completely eliminated!
  if (hiddenEnemiesAfterCount === 0) {
    return {
      blindSafetyScore: 98,
      openThreats: [],
      bannedCounters,
    };
  }

  const totalDanger = openThreats.slice(0, 4).reduce((s, t) => s + t.danger, 0);
  const exposureRatio = hiddenEnemiesAfterCount / 5; // 1.0 for B1, 0.2 for B4/B5
  const flexBonus = candidate.lanes.length >= 2 ? 11 : 0;
  const bannedRelief = Math.min(bannedCounters.length * 5, 16);
  const durableBonus =
    candidate.attributes.frontline >= 70 && candidate.attributes.sustain >= 70 ? 6 : 0;

  // Extra penalty for notoriously easy-to-counter blind picks when counters are open
  const immobileRisk =
    candidate.attributes.mobility <= 28 && candidate.attributes.frontline <= 30 ? 12 : 0;
  const hardCounterableRisk =
    openThreats.length >= 4 && candidate.lanes.length === 1 && candidate.attributes.frontline < 45
      ? 9
      : 0;

  const rawSafety =
    92 -
    totalDanger * 0.52 * exposureRatio -
    (immobileRisk + hardCounterableRisk) * exposureRatio +
    flexBonus +
    durableBonus +
    bannedRelief;

  return {
    blindSafetyScore: clamp(Math.round(rawSafety), 24, 98),
    openThreats: openThreats.slice(0, 3).map((t) => t.name),
    bannedCounters: bannedCounters.slice(0, 3),
  };
}

/**
 * Pick-Order Aware Solo-Q Recommendation Engine.
 * Evaluates all available heroes for the player's chosen lane/role, side, and pick order (S1..S5).
 */
export function getSoloQRecommendations(params: {
  side: TeamSide;
  pickOrder: PickOrder;
  lane: Lane | 'ALL';
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  bannedIds: Set<string>;
  heroes: Hero[];
  bracket: RankBracket;
  limit?: number;
  playerProfile?: PlayerProfile | null;
  mapVariant?: MapVariantId;
  enemyBanIds?: string[];
}): {
  context: SoloQPickContext;
  recommendations: SoloQRecommendation[];
  wildCardPick: SoloQRecommendation | null;
  positionGuidance: DraftPositionGuidance;
  banTelegraph: EnemyBanTelegraph;
} {
  const {
    side,
    pickOrder,
    lane,
    blueSlots,
    redSlots,
    bannedIds,
    heroes,
    bracket,
    limit = 5,
    playerProfile,
    mapVariant,
    enemyBanIds = [],
  } = params;

  const context = getSoloQPickContext(side, pickOrder);
  const heroMap = new Map(heroes.map((h) => [h.id, h]));

  const allySlots = side === 'blue' ? blueSlots : redSlots;
  const enemySlots = side === 'blue' ? redSlots : blueSlots;
  const mySlotIndex = pickOrder - 1;

  const allyPickedIds = new Set<string>();
  const enemyPickedIds = new Set<string>();
  const takenIds = new Set<string>(bannedIds);
  const myCurrentHeroId = allySlots[mySlotIndex]?.heroId ?? null;
  if (myCurrentHeroId) {
    // Exclude already-locked hero so "Best Picks For You" immediately updates to top swap alternatives!
    takenIds.add(myCurrentHeroId);
  }

  const filledAllyLanes = new Set<Lane>();
  for (const s of allySlots) {
    if (s.slotIndex !== mySlotIndex && s.heroId) {
      allyPickedIds.add(s.heroId);
      takenIds.add(s.heroId);
      filledAllyLanes.add(s.lane);
    }
  }
  for (const s of enemySlots) {
    if (s.heroId) {
      enemyPickedIds.add(s.heroId);
      takenIds.add(s.heroId);
    }
  }

  const allyHeroes = [...allyPickedIds]
    .map((id) => heroMap.get(id))
    .filter((h): h is Hero => Boolean(h));

  const enemyDrafted = enemySlots
    .filter((s) => Boolean(s.heroId))
    .map((s) => ({ lane: s.lane, hero: heroMap.get(s.heroId!)! }))
    .filter((x) => Boolean(x.hero));

  // React dynamically to ACTUAL enemies & allies currently on the board (even if user tests picks out of strict S1..S5 order!)
  const actualEnemies = enemyDrafted.length;
  const effectiveHiddenEnemies = Math.max(
    0,
    Math.min(context.hiddenEnemiesAfterCount, 5 - actualEnemies)
  );
  const effectiveStage: SoloQStage =
    actualEnemies >= 4 || context.stage === 'late_counter'
      ? 'late_counter'
      : actualEnemies >= 2 || context.stage === 'mid_draft'
        ? 'mid_draft'
        : 'blind_early';

  const effectiveContext: SoloQPickContext = {
    ...context,
    stage: effectiveStage,
    enemiesBeforeCount: Math.max(context.enemiesBeforeCount, actualEnemies),
    hiddenEnemiesAfterCount: effectiveHiddenEnemies,
    alliesBeforeCount: Math.max(context.alliesBeforeCount, allyHeroes.length),
  };

  const slotsWithoutMine = allySlots.map((s) =>
    s.slotIndex === mySlotIndex ? { ...s, heroId: null } : s
  );
  const baselineComp = evaluateTeamComposition(slotsWithoutMine, heroMap);

  const baselineCombos = detectTeamSkillCombos(
    allyHeroes.map((h) => ({ hero: h })),
    enemyDrafted.map((e) => ({ hero: e.hero })),
    side
  );

  const needsFrontline =
    allyHeroes.length >= 1 && !allyHeroes.some((h) => h.attributes.frontline >= 78);
  const needsCC =
    allyHeroes.length >= 1 && !allyHeroes.some((h) => h.attributes.cc >= 76);
  const physCount = allyHeroes.filter((h) => h.damageType === 'Physical').length;
  const magicCount = allyHeroes.filter((h) => h.damageType === 'Magic').length;
  const needsMagic = physCount >= 2 && magicCount === 0;
  const needsPhysical = magicCount >= 2 && physCount === 0;
  const openTeamLanes = LANES.filter((l) => !filledAllyLanes.has(l));

  const results: (SoloQRecommendation & { _rawSortScore: number })[] = [];

  for (const candidate of heroes) {
    if (takenIds.has(candidate.id)) continue;

    // Determine best lane for candidate: exact chosen `lane`, OR in FLEX ('ALL') mode the highest-fit OPEN team lane!
    let effectiveLane: Lane;
    if (lane !== 'ALL') {
      effectiveLane = lane;
    } else {
      const candidateLanes = openTeamLanes.length > 0 ? openTeamLanes : LANES;
      effectiveLane = candidateLanes.reduce((best, l) =>
        getHeroLaneCompatibility(candidate, l, bracket).compatibilityPct >
        getHeroLaneCompatibility(candidate, best, bracket).compatibilityPct
          ? l
          : best
      );
    }

    const laneCompat = getHeroLaneCompatibility(candidate, effectiveLane, bracket);
    // Allow ALL heroes including MPL Tournament Flexes (e.g., Minotaur EXP 85%), pruning only sub-58% off-meta clutter from Top 6
    if (laneCompat.compatibilityPct < 58 && !candidate.lanes.includes(effectiveLane)) {
      continue;
    }

    const trap = isTrapPick(candidate, bracket);
    const metaScore = getHeroMetaScore(candidate, bracket, effectiveLane);

    // 1. Blind-Pick Safety based on effective remaining hidden enemy slots & unbanned counters
    const { blindSafetyScore, openThreats, bannedCounters } = computeBlindSafety(
      candidate,
      heroMap,
      bannedIds,
      allyPickedIds,
      enemyPickedIds,
      bracket,
      effectiveHiddenEnemies
    );

    // 2. Counter Matchup Score against ALL currently revealed enemies (with Role-Specific Matchup Weighting!)
    let rawCounter = 0;
    const countersMatched: string[] = [];
    for (const enemy of enemyDrafted) {
      const sameLane = enemy.lane === effectiveLane;
      const edge = evaluateHeroMatchup(candidate, enemy.hero, sameLane);
      const roleMult = getRoleMatchupMultiplier(effectiveLane, enemy.lane);
      rawCounter += edge.delta * roleMult;
      if (edge.delta >= 5.5) {
        countersMatched.push(enemy.hero.name);
      }
    }
    const counterScore =
      enemyDrafted.length > 0
        ? clamp(Math.round(50 + rawCounter * 3.1), 8, 100)
        : 52;

    // 3. Team Comp Gap Fix, Empirical Synergy & Multi-Hero Skill Combo Unlocks
    const simulatedSlots = allySlots.map((s) =>
      s.slotIndex === mySlotIndex
        ? { ...s, lane: effectiveLane, heroId: candidate.id }
        : s
    );
    const simComp = evaluateTeamComposition(simulatedSlots, heroMap);
    const compGain = simComp.compositeScore - baselineComp.compositeScore;

    const allySynergies: string[] = [];
    let antiSynPenalty = 0;
    for (const ally of allyHeroes) {
      const empSyn =
        candidate.empiricalSynergies?.[ally.id] ?? ally.empiricalSynergies?.[candidate.id];
      if (typeof empSyn === 'number') {
        if (empSyn >= 1.8) allySynergies.push(ally.name);
        if (empSyn <= -4.0) antiSynPenalty += Math.min(18, Math.abs(empSyn) * 1.5);
      } else if (
        candidate.synergiesWith.includes(ally.id) ||
        ally.synergiesWith.includes(candidate.id)
      ) {
        allySynergies.push(ally.name);
      }
    }

    const simCombos = detectTeamSkillCombos(
      [...allyHeroes, candidate].map((h) => ({ hero: h })),
      enemyDrafted.map((e) => ({ hero: e.hero })),
      side
    );
    const unlockedCombo = simCombos.find(
      (c) =>
        c.heroIds.includes(candidate.id) &&
        !baselineCombos.some((bc) => bc.id === c.id)
    );
    const comboBonus = unlockedCombo
      ? clamp(Math.round((unlockedCombo.synergyStrength - 52) * 0.28), 5, 13)
      : 0;

    let gapBonus = 0;
    let fillsGap: string | null = null;
    if (needsFrontline && candidate.attributes.frontline >= 80) {
      gapBonus += 16;
      fillsGap = 'Adds Frontline Tank';
    } else if (needsCC && candidate.attributes.cc >= 80) {
      gapBonus += 14;
      fillsGap = 'Fixes Missing Hard CC';
    } else if (needsMagic && candidate.damageType === 'Magic') {
      gapBonus += 13;
      fillsGap = 'Balances Magic Damage';
    } else if (needsPhysical && candidate.damageType === 'Physical') {
      gapBonus += 13;
      fillsGap = 'Balances Physical Damage';
    }

    const synergyScore = clamp(
      Math.round(
        52 +
          compGain * 1.65 +
          allySynergies.length * 9.5 +
          gapBonus +
          comboBonus -
          antiSynPenalty
      ),
      12,
      100
    );

    // 4. Solo-Q Carry Agency
    const carryScore = computeSoloCarryScore(candidate, effectiveLane);

    // 5. Dynamic Pick-Order + Live Board State Weighting (strongly responsive to enemies, allies & bans!)
    let weighted = 0;
    if (effectiveStage === 'blind_early') {
      const hasAnyEnemy = enemyDrafted.length > 0;
      const hasAnyAlly = allyHeroes.length > 0;
      // All 4 board-state branches sum to exact 1.00 so scores never deflate or inflate!
      if (hasAnyEnemy && hasAnyAlly) {
        weighted =
          metaScore * 0.25 +
          blindSafetyScore * 0.23 +
          counterScore * 0.22 +
          synergyScore * 0.18 +
          carryScore * 0.12;
      } else if (hasAnyEnemy) {
        weighted =
          metaScore * 0.28 +
          blindSafetyScore * 0.28 +
          counterScore * 0.22 +
          synergyScore * 0.10 +
          carryScore * 0.12;
      } else if (hasAnyAlly) {
        weighted =
          metaScore * 0.30 +
          blindSafetyScore * 0.32 +
          counterScore * 0.06 +
          synergyScore * 0.18 +
          carryScore * 0.14;
      } else {
        weighted =
          metaScore * 0.30 +
          blindSafetyScore * 0.38 +
          carryScore * 0.18 +
          synergyScore * 0.08 +
          counterScore * 0.06;
      }
    } else if (effectiveStage === 'mid_draft') {
      weighted =
        metaScore * 0.22 +
        counterScore * 0.34 +
        synergyScore * 0.24 +
        blindSafetyScore * 0.12 +
        carryScore * 0.08;
    } else {
      weighted =
        counterScore * 0.44 +
        synergyScore * 0.30 +
        metaScore * 0.18 +
        carryScore * 0.08;
    }

    // Subtle flex-disguise bonus on Blue S1 / Red S1-S2 so Pick Slot changes visibly reshape early picks!
    const isMultiFlex = candidate.lanes.length >= 2 || laneCompat.isTournamentFlex;
    const pickOrderFlexLift =
      context.globalTurn <= 3 && isMultiFlex ? 4.5 : context.globalTurn >= 8 && countersMatched.length > 0 ? 4 : 0;

    const isNativeLane = candidate.lanes.includes(effectiveLane);
    const laneFitAdj = isNativeLane
      ? laneCompat.compatibilityPct >= 86
        ? 2.5
        : 1.0
      : effectiveLane === 'Gold' && !candidate.roles.includes('Marksman') && countersMatched.length === 0
        ? -6.5
        : laneCompat.isTournamentFlex && laneCompat.compatibilityPct >= 80
          ? -2.5
          : -(84 - laneCompat.compatibilityPct) * 0.36 - 3.0;

    const mastery = getPersonalMasteryModifier(candidate.id, playerProfile);
    // Preserve & elevate authentic non-meta / sleeper hard-counter picks even when pick volume is low!
    const metaSig = candidate.stats[bracket].metaSignal;
    const isMultiHardCounter = countersMatched.length >= 2 || (countersMatched.length >= 1 && counterScore >= 78);
    const isSurgicalOffMetaCounter =
      countersMatched.length >= 1 &&
      counterScore >= 70 &&
      (candidate.stats[bracket].tier === 'B' ||
        candidate.stats[bracket].tier === 'A' ||
        metaSig === 'sleeper_counter' ||
        metaSig === 'pro_staple' ||
        trap);
    const surgicalCounterLift = isSurgicalOffMetaCounter
      ? clamp(
          Math.round((counterScore - 62) * (isMultiHardCounter ? 0.56 : 0.45)) +
            (countersMatched.length >= 2 ? 4 : 0),
          5,
          18
        )
      : 0;
    const trapPenalty = trap ? (isMultiHardCounter ? 0 : isSurgicalOffMetaCounter ? 6 : 28) : 0;
    const mapFit = mapVariant ? evaluateHeroMapFit(candidate, mapVariant) : null;
    const mapFitDelta = mapFit ? mapFit.scoreDelta : 0;
    const s43PatchFit = evaluateSeason43PatchFit(candidate, effectiveLane);
    const curveDmgFit = evaluateCurveAndDamageBalance(candidate, allyHeroes);
    const banTelegraphEval = evaluateEnemyBanTelegraph(enemyBanIds);
    const banTelegraphDelta =
      banTelegraphEval.detected && banTelegraphEval.boostHeroIds.includes(candidate.id) ? 3.4 : 0;

    const rawTotal =
      weighted +
      surgicalCounterLift +
      pickOrderFlexLift +
      laneFitAdj +
      mastery.scoreDelta +
      mapFitDelta +
      s43PatchFit.scoreDelta +
      curveDmgFit.scoreDelta +
      banTelegraphDelta -
      trapPenalty;
    // Soft-compress above 88 so #1..#5 display distinct scores instead of clamping to identical 99s
    const compressedTotal = rawTotal > 88 ? 88 + (rawTotal - 88) * 0.38 : rawTotal;
    const totalScore = clamp(Math.round(compressedTotal), 1, 99);

    // Verdict label
    let verdict: SoloQVerdict = 'Meta Staple';
    if (effectiveStage === 'blind_early' && blindSafetyScore < 58 && enemyDrafted.length === 0) {
      verdict = 'Risky Blind Pick';
    } else if (countersMatched.length >= 2 || (counterScore >= 72 && countersMatched.length >= 1)) {
      verdict = 'Hard Counter Pick';
    } else if (fillsGap) {
      verdict = 'Comp Fixer';
    } else if (effectiveStage === 'blind_early' && blindSafetyScore >= 74) {
      verdict = 'Safe Blind Pick';
    } else if (carryScore >= 82 && candidate.stats[bracket].winRate >= 51.5) {
      verdict = 'Solo Carry';
    }

    const reasons: string[] = [];
    if (banTelegraphDelta > 0 && banTelegraphEval.badgeText) {
      reasons.push(banTelegraphEval.badgeText);
    }
    if (curveDmgFit.badge) {
      reasons.push(curveDmgFit.badge);
    }
    if (s43PatchFit.badge && s43PatchFit.scoreDelta >= 2.0) {
      reasons.push(s43PatchFit.badge);
    }
    if (mapFit?.badge && (mapFit.scoreDelta >= 1.4 || mapFit.scoreDelta <= -1.0)) {
      reasons.push(mapFit.badge);
    }
    if (mastery.badgeText) {
      reasons.push(mastery.badgeText);
    }
    if (isSurgicalOffMetaCounter && (candidate.stats[bracket].tier === 'B' || isMultiHardCounter)) {
      reasons.push(`Hard Counter Override vs ${countersMatched[0]}`);
    }
    if (laneCompat.isTournamentFlex && !candidate.lanes.includes(effectiveLane)) {
      reasons.push(`Pro Flex ${laneCompat.compatibilityPct}% ${effectiveLane}`);
    }
    if (countersMatched.length > 0) {
      reasons.push(`Counters ${countersMatched.slice(0, 2).join(', ')}`);
    }
    if (fillsGap) {
      reasons.push(fillsGap);
    }
    if (unlockedCombo) {
      reasons.push(`Combo: ${unlockedCombo.name}`);
    }
    if (effectiveStage === 'blind_early' && isMultiFlex) {
      reasons.push(`Flex (${candidate.lanes.slice(0, 2).join('/')}) hides lane`);
    }
    if (bannedCounters.length > 0 && effectiveHiddenEnemies > 0) {
      reasons.push(`Safer: ${bannedCounters[0]} banned`);
    }
    if (allySynergies.length > 0) {
      reasons.push(`Synergy w/ ${allySynergies.slice(0, 2).join(', ')}`);
    }
    const tier = candidate.stats[bracket].tier;
    const mplContest = candidate.proTournament?.contestRate ?? 0;
    if (reasons.length < 3 && candidate.stats[bracket].metaSignal === 'pro_staple' && mplContest >= 12) {
      reasons.push(`MPL Pro Staple (${Math.round(mplContest)}% C)`);
    } else if (reasons.length < 2 && (tier === 'SS' || tier === 'S')) {
      const mpi = candidate.stats[bracket].powerIndex;
      reasons.push(
        mpi
          ? `${tier}-Tier · MPI ${Math.round(mpi)} (${candidate.stats[bracket].winRate.toFixed(1)}% WR)`
          : `${tier}-Tier (${candidate.stats[bracket].winRate.toFixed(1)}% WR)`
      );
    }
    if (reasons.length === 0) {
      reasons.push(`${laneCompat.compatibilityPct}% ${effectiveLane} fit`);
    }

    results.push({
      hero: candidate,
      totalScore,
      metaScore: Math.round(metaScore),
      blindSafetyScore,
      counterScore,
      synergyScore,
      carryScore,
      isTrap: trap,
      isFlex: isMultiFlex,
      verdict,
      reasons: reasons.slice(0, 3),
      countersMatched,
      openThreats,
      bannedCounters,
      fillsGap,
      laneCompatPct: laneCompat.compatibilityPct,
      laneCompatLabel: laneCompat.tierLabel,
      isTournamentFlex: laneCompat.isTournamentFlex,
      recommendedLane: effectiveLane,
      _rawSortScore: rawTotal,
    });
  }

  results.sort((a, b) => b._rawSortScore - a._rawSortScore || b.counterScore - a.counterScore);
  const cleanResults: SoloQRecommendation[] = results.map(({ _rawSortScore: _ignore, ...rec }) => rec);
  const topRecommendations = cleanResults.slice(0, limit);
  const topIds = new Set(topRecommendations.map((r) => r.hero.id));

  // Select 1 "Crazy / Dark-Horse Pocket Pick" — an unrecognized low-pick-rate sleeper or off-meta flex
  // that isn't in the Top 5 yet secretly fits/counters THIS exact draft!
  const wildCardCandidates = cleanResults
    .filter((r) => {
      if (topIds.has(r.hero.id)) return false;
      if (r.totalScore < 50) return false;
      if (r.isTrap && r.counterScore < 68) return false;
      const st = r.hero.stats[bracket];
      const isLowRecognition = st.pickRate <= 6.0 && st.banRate <= 15.0;
      const isOffMetaFlex =
        Boolean(r.recommendedLane) && !r.hero.lanes.includes(r.recommendedLane!);
      return isLowRecognition || isOffMetaFlex;
    })
    .map((r) => {
      const st = r.hero.stats[bracket];
      const isOffMetaFlex =
        Boolean(r.recommendedLane) && !r.hero.lanes.includes(r.recommendedLane!);
      const rarityBonus = Math.max(0, 6.5 - Math.min(6.5, st.pickRate)) * 2.1;
      const flexSurprise = isOffMetaFlex ? 7.5 : 0;
      const s43Bonus =
        r.hero.patchStatus === 'new' || r.hero.patchStatus === 'buffed' ? 5.5 : 0;
      const crazyScore =
        r.counterScore * 0.42 +
        r.synergyScore * 0.24 +
        r.blindSafetyScore * 0.14 +
        r.totalScore * 0.2 +
        rarityBonus +
        flexSurprise +
        s43Bonus;

      const wildCardTag = isOffMetaFlex
        ? `OFF-META ${r.recommendedLane} FLEX`
        : st.pickRate <= 2.5
          ? `HIDDEN SLEEPER · ${st.pickRate.toFixed(1)}% PICK`
          : `DARK HORSE · ${st.pickRate.toFixed(1)}% PICK`;

      const whyParts: string[] = [];
      if (r.countersMatched.length > 0) {
        whyParts.push(`surprise hard-counters ${r.countersMatched.slice(0, 2).join(' & ')}`);
      }
      if (r.fillsGap) {
        whyParts.push(`quietly fixes ${r.fillsGap.toLowerCase()}`);
      }
      if (r.hero.patchStatus === 'new' || r.hero.patchStatus === 'buffed') {
        whyParts.push('boosted in Season 43 Patch 2.2.30');
      }
      if (whyParts.length === 0) {
        whyParts.push(
          isOffMetaFlex
            ? `unexpected ${r.recommendedLane} angle (${r.laneCompatPct ?? 72}% fit) that catches opponents off-guard`
            : `strong ${r.synergyScore} team fit & ${r.blindSafetyScore}% blind safety that nobody expects`
        );
      }

      return {
        rec: {
          ...r,
          wildCardTag,
          wildCardReason: `Unrecognized pocket angle (${st.pickRate.toFixed(1)}% PR) — ${whyParts.join('; ')}.`,
        },
        crazyScore,
      };
    })
    .sort((a, b) => b.crazyScore - a.crazyScore);

  const wildCardPickRaw = wildCardCandidates[0]?.rec ?? null;

  // Upgrade 5: Exact Simulated +Δ% Win Prob Preview on Top 5 + Crazy Pick
  const baseBlue =
    side === 'blue' ? slotsWithoutMine : blueSlots;
  const baseRed =
    side === 'red' ? slotsWithoutMine : redSlots;
  const baseAnalysis = calculateDraftAnalysis(baseBlue, baseRed, heroes, bracket, { mapVariant });
  const baseMyProb = side === 'blue' ? baseAnalysis.blueWinProb : baseAnalysis.redWinProb;

  const attachWinDelta = (rec: SoloQRecommendation): SoloQRecommendation => {
    const recLane = rec.recommendedLane ?? (lane === 'ALL' ? 'Mid' : lane);
    const simBlue =
      side === 'blue'
        ? blueSlots.map((s) =>
            s.slotIndex === mySlotIndex ? { ...s, lane: recLane, heroId: rec.hero.id } : s
          )
        : blueSlots;
    const simRed =
      side === 'red'
        ? redSlots.map((s) =>
            s.slotIndex === mySlotIndex ? { ...s, lane: recLane, heroId: rec.hero.id } : s
          )
        : redSlots;
    const simAnalysis = calculateDraftAnalysis(simBlue, simRed, heroes, bracket, { mapVariant });
    const simMyProb = side === 'blue' ? simAnalysis.blueWinProb : simAnalysis.redWinProb;
    return {
      ...rec,
      winProbDelta: Number((simMyProb - baseMyProb).toFixed(1)),
    };
  };

  return {
    context: effectiveContext,
    recommendations: topRecommendations.map(attachWinDelta),
    wildCardPick: wildCardPickRaw ? attachWinDelta(wildCardPickRaw) : null,
    positionGuidance: getDraftPositionGuidance(side, mySlotIndex, openTeamLanes),
    banTelegraph: evaluateEnemyBanTelegraph(enemyBanIds),
  };
}

/**
 * Recommends the Top 4 Bans tailored specifically to the Solo-Q player's chosen role/lane
 * and current rank bracket.
 */
export function getRoleTailoredBans(params: {
  lane: Lane | 'ALL';
  bannedIds: Set<string>;
  pickedIds: Set<string>;
  heroes: Hero[];
  bracket: RankBracket;
  limit?: number;
  playerProfile?: PlayerProfile | null;
}): SoloQBanSuggestion[] {
  const { lane, bannedIds, pickedIds, heroes, bracket, limit = 4, playerProfile } = params;

  const mainIds = new Set<string>(
    playerProfile
      ? Object.values(playerProfile.heroPool)
          .filter((e) => e.tag === 'main')
          .map((e) => e.heroId)
      : []
  );
  const heroMap = new Map(heroes.map((h) => [h.id, h]));

  const laneThreatRoles: Record<Lane, (h: Hero) => boolean> = {
    Gold: (h) =>
      h.roles.includes('Assassin') ||
      h.tags.includes('Anti-Projectile') ||
      h.lanes.includes('Gold'),
    Mid: (h) =>
      h.roles.includes('Assassin') ||
      h.lanes.includes('Mid') ||
      h.tags.includes('Backline-Dive'),
    Jungle: (h) =>
      h.tags.includes('Anti-Dash') ||
      h.lanes.includes('Jungle') ||
      h.tags.includes('Objective-Secure'),
    EXP: (h) =>
      h.lanes.includes('EXP') ||
      h.tags.includes('Tank-Shredder') ||
      h.tags.includes('Anti-Heal'),
    Roam: (h) =>
      h.tags.includes('Cleanse') ||
      h.lanes.includes('Roam') ||
      h.tags.includes('Global-Macro'),
  };

  const candidates = heroes.filter(
    (h) => !bannedIds.has(h.id) && !pickedIds.has(h.id)
  );

  return candidates
    .map((hero) => {
      const st = hero.stats[bracket];
      const matchesRoleThreat = lane !== 'ALL' ? laneThreatRoles[lane](hero) : true;
      const score =
        st.banRate * 1.15 +
        (st.winRate - 50) * 4.2 +
        (matchesRoleThreat ? 14 : 0);

      let reason = `High-priority meta threat (${st.banRate.toFixed(1)}% ban rate)`;
      let poolAdj = 0;

      // Never suggest banning the user's own tagged Main hero; boost counters to their Mains!
      if (mainIds.has(hero.id)) {
        poolAdj -= 45;
      } else {
        for (const mId of mainIds) {
          const emp = hero.empiricalCounters?.[mId];
          const mainHero = heroMap.get(mId);
          if (typeof emp === 'number' && emp >= 1.8 && mainHero) {
            poolAdj += emp * 7;
            reason = `Protects your ${mainHero.name} (-${emp.toFixed(1)}% GMS WR)`;
            break;
          }
        }
      }

      if (poolAdj === 0 && lane !== 'ALL' && matchesRoleThreat) {
        if (hero.tags.includes('Cleanse') && lane === 'Roam') {
          reason = 'Negates engage roamers completely';
        } else if (hero.tags.includes('Anti-Projectile') && lane === 'Gold') {
          reason = 'Shuts down projectile Marksmen';
        } else if (hero.tags.includes('Anti-Dash') && lane === 'Jungle') {
          reason = 'Hard-punishes mobile Junglers';
        } else if (hero.roles.includes('Assassin') && (lane === 'Gold' || lane === 'Mid')) {
          reason = `High dive threat against ${lane} carries`;
        } else if (hero.lanes.includes(lane)) {
          reason = `Dominant contested ${lane} meta pick`;
        }
      }

      return {
        hero,
        score: score + poolAdj,
        reason,
        banRate: st.banRate,
        winRate: st.winRate,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ hero, reason, banRate, winRate }) => ({
      hero,
      reason,
      banRate,
      winRate,
    }));
}

/**
 * Generates a realistic partial Solo-Q lobby draft filled right up to the player's turn
 * (all bans + teammates & enemies who pick BEFORE the player's turn), leaving the player's
 * slot open so they can immediately test pick-order recommendations in one click!
 */
export function buildSimulatedSoloQLobby(params: {
  side: TeamSide;
  pickOrder: PickOrder;
  myLane: Lane;
  heroes: Hero[];
  bracket: RankBracket;
}): {
  blueBans: (string | null)[];
  redBans: (string | null)[];
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
} {
  const { side, pickOrder, myLane, heroes, bracket } = params;
  const context = getSoloQPickContext(side, pickOrder);
  const allLanes: Lane[] = ['EXP', 'Jungle', 'Mid', 'Gold', 'Roam'];
  const otherLanes = allLanes.filter((l) => l !== myLane);

  // Assign lanes so the player's slot index holds `myLane` and teammates cover the other 4 lanes
  const buildSideLanes = (isMySide: boolean): Lane[] => {
    if (!isMySide) return [...allLanes];
    const arr: Lane[] = new Array(5);
    arr[pickOrder - 1] = myLane;
    let cursor = 0;
    for (let i = 0; i < 5; i++) {
      if (i !== pickOrder - 1) {
        arr[i] = otherLanes[cursor++];
      }
    }
    return arr;
  };

  const blueLanes = buildSideLanes(side === 'blue');
  const redLanes = buildSideLanes(side === 'red');

  // Pick realistic high-ban heroes for bans
  const byBan = [...heroes].sort(
    (a, b) => b.stats[bracket].banRate - a.stats[bracket].banRate
  );
  const used = new Set<string>();
  const blueBans: (string | null)[] = [];
  const redBans: (string | null)[] = [];

  for (let i = 0; i < 10 && i < byBan.length; i++) {
    const id = byBan[i].id;
    used.add(id);
    if (i % 2 === 0) blueBans.push(id);
    else redBans.push(id);
  }

  const pickMetaForLane = (lane: Lane): string | null => {
    const pool = heroes
      .filter(
        (h) =>
          !used.has(h.id) &&
          h.lanes.includes(lane) &&
          h.stats[bracket].winRate >= 50.5
      )
      .sort((a, b) => b.stats[bracket].winRate - a.stats[bracket].winRate);
    // Pick from top 3 deterministically based on used.size so matchups feel lively & balanced
    const chosen = pool[used.size % Math.min(3, pool.length)] ?? pool[0];
    if (!chosen) return null;
    used.add(chosen.id);
    return chosen.id;
  };

  const myGlobalTurn = context.globalTurn;
  const blueSlots: DraftSlot[] = blueLanes.map((lane, idx) => {
    const turn = getGlobalTurn('blue', (idx + 1) as PickOrder);
    const isMySlot = side === 'blue' && idx === pickOrder - 1;
    return {
      slotIndex: idx,
      lane,
      heroId: turn < myGlobalTurn ? pickMetaForLane(lane) : null,
      laneAuto: isMySlot ? false : true,
    };
  });

  const redSlots: DraftSlot[] = redLanes.map((lane, idx) => {
    const turn = getGlobalTurn('red', (idx + 1) as PickOrder);
    const isMySlot = side === 'red' && idx === pickOrder - 1;
    return {
      slotIndex: idx,
      lane,
      heroId: turn < myGlobalTurn ? pickMetaForLane(lane) : null,
      laneAuto: isMySlot ? false : true,
    };
  });

  return { blueBans, redBans, blueSlots, redSlots };
}
