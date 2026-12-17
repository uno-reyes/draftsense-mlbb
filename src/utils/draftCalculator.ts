import type {
  ActiveTarget,
  DesiredCompSelection,
  DraftAnalysisResult,
  DraftPositionGuidance,
  DraftSlot,
  EnemyBanTelegraph,
  Hero,
  Lane,
  MapVariantId,
  MatchPowerCurve,
  MatchPowerCurvePoint,
  PairwiseMatchup,
  PickRecommendation,
  PlayerProfile,
  RankBracket,
  SmartBanRecommendation,
  TeamPillars,
  TeamSide,
  TeamWarning,
  TelegraphedEnemyTarget,
  Tier,
  TournamentTeamRoster,
} from '../types/draft';
import { getPersonalMasteryModifier } from './playerProfile';
import { computePlayerHeroReadiness } from './teamRoster';
import {
  detectTeamSkillCombos,
  evaluateDraftCombatAndScenarios,
  evaluateKitRangePairwiseEdge,
} from './combatMechanics';
import { getHeroLaneCompatibility } from './laneCompatibility';
import { computeTeamMapEdge, evaluateHeroMapFit } from './mapDraftEngine';
import {
  COMP5_SHORT,
  evaluateProDraftFramework,
  getHeroCompCounterFit,
  predictEnemyComp,
  scoreHeroComp5Affinities,
} from './proDraftFrameworks';

const TIER_BASE_SCORE: Record<Tier, number> = {
  SS: 94,
  S: 85,
  A: 74,
  B: 63,
  Trap: 42,
};

const WEIGHT_META = 0.34;
const WEIGHT_COUNTER = 0.28;
const WEIGHT_COMP = 0.24;
const WEIGHT_COMBAT = 0.14;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function isTrapPick(hero: Hero, bracket: RankBracket): boolean {
  const s = hero.stats[bracket];
  if (s.tier === 'Trap') return true;
  if (bracket === 'mythic_below') {
    return s.winRate < 45.2 && s.banRate < 3.0;
  }
  // Clean Trap rule: only flag genuinely low-WR picks that ALSO lack MPL tournament backing & ban respect!
  const mplContest = hero.proTournament?.contestRate ?? 0;
  return s.winRate < 45.8 && s.banRate < 4.5 && mplContest < 8.0;
}

/**
 * Evaluates a single hero's normalized Base Meta Strength (0-100) using our
 * Unified Multi-Signal Power Index (MPI):
 *   - Empirical Bayes shrunk Win Rate (eliminates tiny-sample 1-trick mirages)
 *   - Clean Pick/Ban Demand Quality (penalizes unvalidated high-PR/low-WR pub bait, rewards ban respect)
 *   - Live 4-Region MPL Tournament Authority (698 pro games across ID/PH/MY/KH!)
 *   - Fresh 1-day post-patch momentum & All-Lane Compatibility %
 */
export function getHeroMetaScore(
  hero: Hero,
  bracket: RankBracket,
  assignedLane?: Lane
): number {
  const stats = hero.stats[bracket];
  const tierScore = TIER_BASE_SCORE[stats.tier];

  let combined: number;
  if (typeof stats.powerIndex === 'number' && Number.isFinite(stats.powerIndex)) {
    // Use precomputed Unified Multi-Signal Power Index (fuses Bayesian WR + Demand + 698-Game MPL + Momentum)
    combined = stats.powerIndex * 0.72 + tierScore * 0.28;
  } else {
    // Dynamic fallback computation matching the exact Unified MPI formula
    const effectiveVol = stats.pickRate + stats.banRate * 0.65;
    const volWeight = effectiveVol / (effectiveVol + (bracket === 'pro_meta' ? 10 : 7.0));
    const shrunkWr = 50 + (stats.winRate - 50) * (0.28 + 0.72 * volWeight);
    const wrScore = clamp(62 + (shrunkWr - 50) * 6.5, 18, 99);
    const mplContest = hero.proTournament?.contestRate ?? 0;
    const mplAuthority =
      mplContest > 0 ? clamp(34 + 7.2 * Math.log2(1 + mplContest), 24, 96) : 32;
    const mplWeight = bracket === 'pro_meta' ? 0.52 : bracket === 'mythical_glory' ? 0.2 : 0.12;
    const trendAdj =
      typeof hero.trend1dDelta === 'number' ? clamp(hero.trend1dDelta * 1.1, -2.2, 2.2) : 0;
    combined =
      wrScore * (0.58 - mplWeight * 0.45) +
      tierScore * 0.34 +
      mplAuthority * mplWeight +
      trendAdj;
  }

  if (assignedLane) {
    // Every hero CAN play every lane — scored smoothly via live MPL Tournament Flex & Kit Compatibility %!
    const compat = getHeroLaneCompatibility(hero, assignedLane, bracket);
    if (compat.compatibilityPct >= 90) {
      combined += 1.8;
    } else if (compat.compatibilityPct >= 82) {
      combined += compat.isTournamentFlex ? 0.8 : 0;
    } else if (compat.compatibilityPct >= 70) {
      combined -= (82 - compat.compatibilityPct) * 0.25;
    } else {
      // Smooth proportional penalty for lower-compatibility off-meta lane picks (15..69%)
      combined -= 3 + (70 - compat.compatibilityPct) * 0.34;
    }
  }

  return clamp(Math.round(combined * 10) / 10, 15, 100);
}

interface PairwiseEdge {
  delta: number; // positive favors heroA (Blue), negative favors heroB (Red)
  empiricalWrDelta: number | null; // exact Moonton GMS empirical WR lift (%) if present
  reason: string;
}

/**
 * Deterministic + Empirical Pairwise Matchup Evaluator between Hero A and Hero B.
 * Prioritizes real live Moonton GMS pairwise win-rate lift (`empiricalCounters`),
 * smoothly blended with curated direct counters and systemic MLBB trait interactions.
 */
export function evaluateHeroMatchup(
  heroA: Hero,
  heroB: Hero,
  sameLane: boolean
): PairwiseEdge {
  let delta = 0;
  const reasonsA: string[] = [];
  const reasonsB: string[] = [];

  // 0. Real Live Moonton GMS Empirical Counter WR Delta (highest accuracy signal!)
  let empiricalWrDelta: number | null = null;
  const directEmpA = heroA.empiricalCounters?.[heroB.id];
  const directEmpB = heroB.empiricalCounters?.[heroA.id];
  if (typeof directEmpA === 'number' && typeof directEmpB === 'number') {
    empiricalWrDelta = Number(((directEmpA - directEmpB) / 2).toFixed(2));
  } else if (typeof directEmpA === 'number') {
    empiricalWrDelta = Number(directEmpA.toFixed(2));
  } else if (typeof directEmpB === 'number') {
    empiricalWrDelta = Number((-directEmpB).toFixed(2));
  }

  if (empiricalWrDelta !== null && Math.abs(empiricalWrDelta) >= 0.4) {
    // 1% live Moonton WR delta ≈ 3.1 matchup points (e.g. +3.5% WR = +10.85 pts, capped cleanly at ±15.5)
    const empPoints = clamp(empiricalWrDelta * 3.1, -15.5, 15.5);
    delta += empPoints;
    if (empiricalWrDelta > 0) {
      reasonsA.push(`Live GMS +${empiricalWrDelta.toFixed(1)}% WR counter`);
    } else {
      reasonsB.push(`Live GMS +${Math.abs(empiricalWrDelta).toFixed(1)}% WR counter`);
    }
  }

  const aStrongVsB = heroA.strongAgainst.includes(heroB.id);
  const bWeakVsA = heroB.weakAgainst.includes(heroA.id);
  const bStrongVsA = heroB.strongAgainst.includes(heroA.id);
  const aWeakVsB = heroA.weakAgainst.includes(heroB.id);

  // Avoid double-counting when live empirical data already captured this exact counter pair
  const curatedScale = empiricalWrDelta !== null ? 0.35 : 1.0;

  if (aStrongVsB && bWeakVsA) {
    delta += 14 * curatedScale;
    reasonsA.push('Hard direct counter');
  } else if (aStrongVsB || bWeakVsA) {
    delta += 9 * curatedScale;
    reasonsA.push('Direct kit counter');
  }

  if (bStrongVsA && aWeakVsB) {
    delta -= 14 * curatedScale;
    reasonsB.push('Hard direct counter');
  } else if (bStrongVsA || aWeakVsB) {
    delta -= 9 * curatedScale;
    reasonsB.push('Direct kit counter');
  }

  // Systemic trait matchup matrix
  const hasA = (t: Hero['tags'][number]) => heroA.tags.includes(t);
  const hasB = (t: Hero['tags'][number]) => heroB.tags.includes(t);

  // 1. Anti-Dash vs High-Mobility
  if (hasA('Anti-Dash') && hasB('High-Mobility')) {
    delta += 5.5;
    reasonsA.push('Anti-Dash shuts down mobility');
  }
  if (hasB('Anti-Dash') && hasA('High-Mobility')) {
    delta -= 5.5;
    reasonsB.push('Anti-Dash shuts down mobility');
  }

  // 2. Cleanse vs Hard-Engage / Wombo-Combo
  if (hasA('Cleanse') && (hasB('Hard-Engage') || hasB('Wombo-Combo')) && heroB.attributes.cc >= 80) {
    delta += 6;
    reasonsA.push('Cleanse negates hard engage');
  }
  if (hasB('Cleanse') && (hasA('Hard-Engage') || hasA('Wombo-Combo')) && heroA.attributes.cc >= 80) {
    delta -= 6;
    reasonsB.push('Cleanse negates hard engage');
  }

  // 3. Anti-Heal vs Healer / High Sustain
  if (hasA('Anti-Heal') && (hasB('Healer') || heroB.attributes.sustain >= 84)) {
    delta += 5.5;
    reasonsA.push('Anti-Heal cripples sustain');
  }
  if (hasB('Anti-Heal') && (hasA('Healer') || heroA.attributes.sustain >= 84)) {
    delta -= 5.5;
    reasonsB.push('Anti-Heal cripples sustain');
  }

  // 4. Anti-Projectile vs Projectile Marksman
  if (hasA('Anti-Projectile') && heroB.roles.includes('Marksman')) {
    delta += 6;
    reasonsA.push('Shield reflects projectile DPS');
  }
  if (hasB('Anti-Projectile') && heroA.roles.includes('Marksman')) {
    delta -= 6;
    reasonsB.push('Shield reflects projectile DPS');
  }

  // 5. Tank-Shredder vs Heavy Frontline
  if (hasA('Tank-Shredder') && heroB.attributes.frontline >= 85) {
    delta += 5;
    reasonsA.push('Shreds high-HP frontline');
  }
  if (hasB('Tank-Shredder') && heroA.attributes.frontline >= 85) {
    delta -= 5;
    reasonsB.push('Shreds high-HP frontline');
  }

  // 6. Backline-Dive / Burst Assassins vs Immobile Squishies
  if (
    (hasA('Backline-Dive') || heroA.attributes.burst >= 90) &&
    heroB.attributes.mobility <= 34 &&
    heroB.attributes.frontline <= 32
  ) {
    delta += 4.5;
    reasonsA.push('Dive burst punishes low mobility');
  }
  if (
    (hasB('Backline-Dive') || heroB.attributes.burst >= 90) &&
    heroA.attributes.mobility <= 34 &&
    heroA.attributes.frontline <= 32
  ) {
    delta -= 4.5;
    reasonsB.push('Dive burst punishes low mobility');
  }

  // 7. Skill-Range, Suppress-vs-Untargetable, Artillery-vs-Immobile & Dive-Reach Interactions
  const kitRangeEdge = evaluateKitRangePairwiseEdge(heroA, heroB, sameLane);
  if (kitRangeEdge.delta !== 0) {
    delta += kitRangeEdge.delta;
    if (kitRangeEdge.reason) {
      if (kitRangeEdge.delta > 0) reasonsA.push(kitRangeEdge.reason);
      else reasonsB.push(kitRangeEdge.reason);
    }
  }

  if (sameLane && delta !== 0) {
    delta *= 1.25;
  }

  const winningReasons = delta >= 0 ? reasonsA : reasonsB;
  const primaryReason =
    winningReasons[0] ?? (sameLane ? 'Favorable lane pressure' : 'Kit matchup advantage');

  return {
    delta: Math.round(delta * 10) / 10,
    empiricalWrDelta,
    reason: primaryReason,
  };
}

/**
 * Evaluates a team's 5 critical MLBB draft pillars on a 0-100 scale,
 * plus exact damage mix and intra-team synergy score.
 */
export function evaluateTeamComposition(
  slots: DraftSlot[],
  heroMap: Map<string, Hero>
): {
  pillars: TeamPillars;
  synergyBonus: number;
  compositeScore: number;
  damageMix: { physical: number; magic: number; trueDmg: number };
} {
  const drafted = slots
    .map((s) => ({ slot: s, hero: s.heroId ? heroMap.get(s.heroId) ?? null : null }))
    .filter((x): x is { slot: DraftSlot; hero: Hero } => x.hero !== null);

  if (drafted.length === 0) {
    return {
      pillars: {
        frontlineSustain: 0,
        hardCC: 0,
        dpsBalance: 0,
        damageSplit: 0,
        tempoScaling: 0,
        objectiveSiege: 0,
        waveClearFarm: 0,
        mobilityMacro: 0,
      },
      synergyBonus: 0,
      compositeScore: 50,
      damageMix: { physical: 0, magic: 0, trueDmg: 0 },
    };
  }

  const heroes = drafted.map((d) => d.hero);
  const count = heroes.length;
  // Scale factor avoids harshly punishing 1-2 hero partial drafts while showing realistic trajectory
  const completeness = count / 5;

  // 1. Frontline / Sustain (0-100)
  const frontlines = heroes.map((h) => h.attributes.frontline).sort((a, b) => b - a);
  const sustains = heroes.map((h) => h.attributes.sustain).sort((a, b) => b - a);
  const primaryFront = frontlines[0] ?? 0;
  const secondaryFront = frontlines[1] ?? primaryFront * 0.55;
  const avgTopSustain =
    sustains.length >= 2 ? (sustains[0] + sustains[1]) / 2 : sustains[0] ?? 0;
  const hasHealerOrShield = heroes.some(
    (h) => h.tags.includes('Healer') || h.tags.includes('Shield-Sustain')
  );
  let frontlineSustain =
    primaryFront * 0.45 +
    secondaryFront * 0.3 +
    avgTopSustain * 0.25 +
    (hasHealerOrShield ? 6 : 0);
  if (count >= 3 && primaryFront < 68) {
    // Harsh penalty for squishy paper lineups
    frontlineSustain -= 18;
  }
  frontlineSustain = clamp(Math.round(frontlineSustain), 10, 100);

  // 2. Hard Crowd Control (CC) (0-100)
  const ccs = heroes.map((h) => h.attributes.cc).sort((a, b) => b - a);
  const topCC = ccs[0] ?? 0;
  const secondCC = ccs[1] ?? topCC * 0.6;
  const thirdCC = ccs[2] ?? secondCC * 0.55;
  const hardEngageCount = heroes.filter((h) => h.tags.includes('Hard-Engage')).length;
  let hardCC =
    topCC * 0.46 +
    secondCC * 0.32 +
    thirdCC * 0.22 +
    (hardEngageCount >= 2 ? 7 : hardEngageCount === 1 ? 3 : -6);
  if (count >= 3 && topCC < 60) {
    hardCC -= 16;
  }
  hardCC = clamp(Math.round(hardCC), 8, 100);

  // 3. Burst vs Sustained DPS Balance (0-100)
  const bursts = heroes.map((h) => h.attributes.burst).sort((a, b) => b - a);
  const dpsList = heroes.map((h) => h.attributes.sustainedDps).sort((a, b) => b - a);
  const topBurst =
    bursts.length >= 2 ? bursts[0] * 0.6 + bursts[1] * 0.4 : bursts[0] ?? 0;
  const topDps =
    dpsList.length >= 2 ? dpsList[0] * 0.6 + dpsList[1] * 0.4 : dpsList[0] ?? 0;
  const balanceGap = Math.abs(topBurst - topDps);
  const hasObjectiveThreat = heroes.some((h) => h.attributes.objective >= 82);
  let dpsBalance =
    (topBurst * 0.5 + topDps * 0.5) -
    balanceGap * 0.28 +
    (hasObjectiveThreat ? 6 : -4);
  // Penalize drafts lacking either burst or sustained DPS when 3+ heroes are picked
  if (count >= 3 && (topDps < 68 || topBurst < 65)) {
    dpsBalance -= 14;
  }
  dpsBalance = clamp(Math.round(dpsBalance), 12, 100);

  // 4. Physical / Magic Damage Split (0-100) — strongly penalizes 4+ single-damage-type drafts
  let physWeight = 0;
  let magicWeight = 0;
  let trueWeight = 0;

  for (const h of heroes) {
    // Carry heroes count slightly more for damage type profile than pure utility tanks
    const carryFactor =
      h.attributes.burst + h.attributes.sustainedDps >= 135 ? 1.25 : 0.85;
    if (h.damageType === 'Physical') physWeight += carryFactor;
    else if (h.damageType === 'Magic') magicWeight += carryFactor;
    else if (h.damageType === 'Hybrid') {
      physWeight += carryFactor * 0.5;
      magicWeight += carryFactor * 0.5;
    } else if (h.damageType === 'True') {
      trueWeight += carryFactor * 0.7;
      physWeight += carryFactor * 0.3;
    }
  }

  const totalDmgWeight = physWeight + magicWeight + trueWeight || 1;
  const physicalPct = Math.round((physWeight / totalDmgWeight) * 100);
  const magicPct = Math.round((magicWeight / totalDmgWeight) * 100);
  const truePct = Math.max(0, 100 - physicalPct - magicPct);

  const purePhysCount = heroes.filter((h) => h.damageType === 'Physical').length;
  const pureMagicCount = heroes.filter((h) => h.damageType === 'Magic').length;
  const hasTrue = heroes.some((h) => h.damageType === 'True');

  let damageSplit = 92;
  if (count === 1) {
    damageSplit = 72;
  } else if (count === 2) {
    damageSplit = purePhysCount === 2 || pureMagicCount === 2 ? 62 : 86;
  } else {
    const dominantShare = Math.max(physicalPct, magicPct);
    // Ideal dominant share is 50-65%
    if (dominantShare <= 65) {
      damageSplit = 94 - Math.abs(dominantShare - 55) * 0.4;
    } else {
      damageSplit = 90 - (dominantShare - 65) * 1.85;
    }
    if (purePhysCount >= 4 || pureMagicCount >= 4) {
      damageSplit = Math.min(damageSplit, purePhysCount === 5 || pureMagicCount === 5 ? 24 : 44);
    }
    if (hasTrue) {
      damageSplit += 8;
    }
  }
  damageSplit = clamp(Math.round(damageSplit), 18, 100);

  // 5. Early-Game Tempo vs Late-Game Scaling (0-100)
  const avgEarly = heroes.reduce((sum, h) => sum + h.powerSpikes.early, 0) / count;
  const avgMid = heroes.reduce((sum, h) => sum + h.powerSpikes.mid, 0) / count;
  const avgLate = heroes.reduce((sum, h) => sum + h.powerSpikes.late, 0) / count;

  const peakPhase = Math.max(avgEarly, avgMid, avgLate);
  const minPhase = Math.min(avgEarly, avgMid, avgLate);
  const curveAvg = avgEarly * 0.32 + avgMid * 0.36 + avgLate * 0.32;
  let tempoScaling = curveAvg * 0.72 + peakPhase * 0.28 - Math.max(0, 62 - minPhase) * 0.55;
  tempoScaling = clamp(Math.round(tempoScaling), 20, 100);

  // 6. Objective Burn & High-Ground Siege (0-100)
  const objs = heroes.map((h) => h.attributes.objective).sort((a, b) => b - a);
  const topObj = objs[0] ?? 0;
  const secondObj = objs[1] ?? topObj * 0.65;
  const hasMarksmanOrSiege = heroes.some(
    (h) =>
      h.roles.includes('Marksman') ||
      h.tags.includes('Split-Push') ||
      h.tags.includes('Poke-Zone') ||
      ['bane', 'natan', 'harith', 'zhask', 'change', 'popol_and_kupa'].includes(h.id)
  );
  const hasObjSecure = heroes.some((h) => h.tags.includes('Objective-Secure'));
  let objectiveSiege =
    topObj * 0.44 +
    secondObj * 0.28 +
    topDps * 0.22 +
    (hasMarksmanOrSiege ? 8 : count >= 4 ? -12 : 0) +
    (hasObjSecure ? 6 : 0);
  objectiveSiege = clamp(Math.round(objectiveSiege), 15, 100);

  // 7. Wave Clear, Farm Speed & Base Defense (0-100)
  const waveScores = heroes
    .map((h) => {
      const aoeBonus =
        h.roles.includes('Mage') || h.tags.includes('Poke-Zone') || h.tags.includes('Split-Push')
          ? 12
          : 0;
      return clamp(
        h.attributes.sustainedDps * 0.42 +
          h.attributes.burst * 0.3 +
          h.attributes.objective * 0.28 +
          aoeBonus,
        20,
        100
      );
    })
    .sort((a, b) => b - a);
  const avgTopWave =
    waveScores.length >= 3
      ? (waveScores[0] + waveScores[1] + waveScores[2]) / 3
      : waveScores.reduce((s, v) => s + v, 0) / Math.max(1, waveScores.length);
  const hasHighGroundMage = heroes.some(
    (h) => h.roles.includes('Mage') && (h.attributes.burst >= 78 || h.tags.includes('Poke-Zone'))
  );
  let waveClearFarm = avgTopWave + (hasHighGroundMage ? 7 : count >= 4 ? -7 : 0);
  waveClearFarm = clamp(Math.round(waveClearFarm), 18, 100);

  // 8. Mobility, Rotation Tempo & Macro Reach (0-100)
  const mobs = heroes.map((h) => h.attributes.mobility).sort((a, b) => b - a);
  const avgMob = mobs.reduce((s, v) => s + v, 0) / count;
  const topTwoMob = mobs.length >= 2 ? (mobs[0] + mobs[1]) / 2 : mobs[0] ?? 50;
  const globalCount = heroes.filter((h) => h.tags.includes('Global-Macro')).length;
  const splitCount = heroes.filter((h) => h.tags.includes('Split-Push')).length;
  let mobilityMacro =
    avgMob * 0.54 +
    topTwoMob * 0.34 +
    globalCount * 8 +
    splitCount * 5 +
    (heroes.some((h) => h.tags.includes('High-Mobility')) ? 5 : 0);
  mobilityMacro = clamp(Math.round(mobilityMacro), 16, 100);

  // Intra-team explicit + live empirical Moonton GMS synergy & anti-synergy pairs
  let synergyPairs = 0;
  let empiricalSynAccum = 0;
  for (let i = 0; i < heroes.length; i++) {
    for (let j = i + 1; j < heroes.length; j++) {
      const a = heroes[i];
      const b = heroes[j];
      const empA = a.empiricalSynergies?.[b.id];
      const empB = b.empiricalSynergies?.[a.id];
      const empPair =
        typeof empA === 'number' && typeof empB === 'number'
          ? (empA + empB) / 2
          : typeof empA === 'number'
            ? empA
            : typeof empB === 'number'
              ? empB
              : null;

      if (empPair !== null) {
        // Real Moonton empirical ally synergy lift (+2..+9% WR) or anti-synergy clash (-5..-15% WR)
        empiricalSynAccum += clamp(empPair * 1.35, -9, 7);
      }

      if (a.synergiesWith.includes(b.id) || b.synergiesWith.includes(a.id)) {
        synergyPairs += 1;
      }
    }
  }
  const synergyBonus = clamp(synergyPairs * 2.1 + empiricalSynAccum, -14, 14);

  // Duplicate lane role check (e.g., drafting two pure Roams or zero Gold carry)
  const lanesPicked = drafted.map((d) => d.slot.lane);
  const uniqueLanes = new Set(lanesPicked).size;
  const lanePenalty = uniqueLanes < drafted.length ? (drafted.length - uniqueLanes) * 5 : 0;

  const rawPillarAvg =
    frontlineSustain * 0.16 +
    hardCC * 0.16 +
    dpsBalance * 0.14 +
    damageSplit * 0.13 +
    tempoScaling * 0.11 +
    objectiveSiege * 0.11 +
    waveClearFarm * 0.1 +
    mobilityMacro * 0.09;

  // Blend slightly toward 50 for very small partial drafts so scores stay balanced
  const stabilized =
    rawPillarAvg * (0.45 + 0.55 * completeness) + 50 * (0.55 * (1 - completeness));
  const compositeScore = clamp(
    Math.round((stabilized + synergyBonus - lanePenalty) * 10) / 10,
    10,
    100
  );

  return {
    pillars: {
      frontlineSustain,
      hardCC,
      dpsBalance,
      damageSplit,
      tempoScaling,
      objectiveSiege,
      waveClearFarm,
      mobilityMacro,
    },
    synergyBonus: Math.round(synergyBonus * 10) / 10,
    compositeScore,
    damageMix: {
      physical: physicalPct,
      magic: magicPct,
      trueDmg: truePct,
    },
  };
}

/**
 * Generates actionable team composition warnings (Missing CC, Missing Frontline,
 * 4+ Single Damage Type, Trap Picks, Off-Lane Picks, Weak Early/Late).
 */
export function detectTeamWarnings(
  slots: DraftSlot[],
  heroMap: Map<string, Hero>,
  pillars: TeamPillars,
  bracket: RankBracket
): TeamWarning[] {
  const warnings: TeamWarning[] = [];
  const drafted = slots
    .map((s) => ({ slot: s, hero: s.heroId ? heroMap.get(s.heroId) ?? null : null }))
    .filter((x): x is { slot: DraftSlot; hero: Hero } => x.hero !== null);

  if (drafted.length === 0) return warnings;

  const heroes = drafted.map((d) => d.hero);

  // Trap Pick Alert(s)
  for (const { hero } of drafted) {
    if (isTrapPick(hero, bracket)) {
      const st = hero.stats[bracket];
      warnings.push({
        id: `trap-${hero.id}`,
        severity: 'critical',
        title: `Trap Pick: ${hero.name} (${st.winRate.toFixed(1)}% WR)`,
        detail: `${hero.name} holds a sub-46% win rate in this rank bracket (${st.pickRate.toFixed(
          1
        )}% pick rate) and drags down expected lineup reliability.`,
      });
    }
  }

  // Live Moonton GMS Empirical Anti-Synergy Warning (e.g., Double Jungler / Double Healer clash!)
  for (let i = 0; i < heroes.length; i++) {
    for (let j = i + 1; j < heroes.length; j++) {
      const a = heroes[i];
      const b = heroes[j];
      const emp = a.empiricalSynergies?.[b.id] ?? b.empiricalSynergies?.[a.id];
      if (typeof emp === 'number' && emp <= -4.5) {
        warnings.push({
          id: `antisyn-${a.id}-${b.id}`,
          severity: emp <= -7.5 ? 'critical' : 'warning',
          title: `Anti-Synergy: ${a.name} + ${b.name} (${emp.toFixed(1)}% WR)`,
          detail: `Live Moonton ranked data shows pairing ${a.name} with ${b.name} drops team win rate by ${Math.abs(
            emp
          ).toFixed(1)}% due to overlapping farm/role conflict.`,
        });
      }
    }
  }

  // Off-lane alert
  for (const { slot, hero } of drafted) {
    if (!hero.lanes.includes(slot.lane)) {
      warnings.push({
        id: `offlane-${hero.id}-${slot.lane}`,
        severity: 'warning',
        title: `Off-Lane: ${hero.name} in ${slot.lane}`,
        detail: `${hero.name} normally plays ${hero.lanes.join(
          ' / '
        )}. Expect laning inefficiency against standard ${slot.lane} opponents.`,
      });
    }
  }

  if (drafted.length >= 3) {
    const maxFrontline = Math.max(...heroes.map((h) => h.attributes.frontline));
    if (maxFrontline < 70 || pillars.frontlineSustain < 52) {
      warnings.push({
        id: 'missing-frontline',
        severity: 'critical',
        title: 'Missing Frontline Tank',
        detail:
          'No durable frontline anchor to check bushes, zone Lord pit, or absorb enemy engage.',
      });
    }

    const maxCC = Math.max(...heroes.map((h) => h.attributes.cc));
    if (maxCC < 64 || pillars.hardCC < 52) {
      warnings.push({
        id: 'missing-cc',
        severity: 'critical',
        title: 'No Reliable Hard CC',
        detail:
          'Lineup lacks hard lockdown to interrupt channeling ultimates or punish mobile assassins.',
      });
    }

    const purePhys = heroes.filter((h) => h.damageType === 'Physical').length;
    const pureMagic = heroes.filter((h) => h.damageType === 'Magic').length;
    if (purePhys >= 4) {
      warnings.push({
        id: 'all-physical',
        severity: 'critical',
        title: `${purePhys} Physical Damage Heroes`,
        detail:
          'Enemy tanks can stack Antique Cuirass, Blade Armor, and Dominance Ice for massive value.',
      });
    } else if (pureMagic >= 4) {
      warnings.push({
        id: 'all-magic',
        severity: 'critical',
        title: `${pureMagic} Magic Damage Heroes`,
        detail:
          'Enemy lineup can neutralize your burst by rushing Athena’s Shield and Radiant Armor.',
      });
    }

    const maxDps = Math.max(...heroes.map((h) => h.attributes.sustainedDps));
    if (maxDps < 72 && drafted.length >= 4) {
      warnings.push({
        id: 'low-dps',
        severity: 'warning',
        title: 'Low Sustained Objective DPS',
        detail:
          'Slow Lord/Turret taking speed and difficulty burning through tanky enemy frontlines.',
      });
    }

    const avgEarly = heroes.reduce((s, h) => s + h.powerSpikes.early, 0) / heroes.length;
    if (avgEarly < 63 && drafted.length >= 4) {
      warnings.push({
        id: 'weak-early',
        severity: 'info',
        title: 'Vulnerable Early Game (0–6m)',
        detail:
          'Draft scales for late game — avoid forced 1st Turtle fights and protect Jungle invades.',
      });
    }

    if (pillars.objectiveSiege < 58 && drafted.length >= 4) {
      warnings.push({
        id: 'weak-siege',
        severity: 'warning',
        title: 'Weak High-Ground Turret Siege',
        detail:
          'Limited ranged tower push — you must secure Enhanced/Evolved Lord to crack base inhibitors.',
      });
    }

    if (pillars.mobilityMacro < 52 && drafted.length >= 4) {
      warnings.push({
        id: 'low-mobility',
        severity: 'info',
        title: 'Low Map Rotation Mobility',
        detail:
          'Slower river rotations — establish vision 20 seconds earlier before Turtle/Lord spawns.',
      });
    }
  }

  return warnings;
}

/**
 * Main deterministic Blue vs Red Predictive Win-Rate Engine.
 * Weights: 40% Base Meta Strength | 30% Counter-Matchup Matrix | 30% Team Composition & Synergy
 */
export function calculateDraftAnalysis(
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[],
  heroes: Hero[],
  bracket: RankBracket,
  options?: {
    userSide?: TeamSide;
    blueBans?: (string | null)[];
    redBans?: (string | null)[];
    activeTarget?: ActiveTarget;
    teamRoster?: TournamentTeamRoster | null;
    selectedCompMode?: DesiredCompSelection;
    mapVariant?: MapVariantId;
  }
): DraftAnalysisResult {
  const heroMap = new Map(heroes.map((h) => [h.id, h]));

  const blueDrafted = blueSlots
    .map((s) => ({ slot: s, hero: s.heroId ? heroMap.get(s.heroId) ?? null : null }))
    .filter((x): x is { slot: DraftSlot; hero: Hero } => x.hero !== null);
  const redDrafted = redSlots
    .map((s) => ({ slot: s, hero: s.heroId ? heroMap.get(s.heroId) ?? null : null }))
    .filter((x): x is { slot: DraftSlot; hero: Hero } => x.hero !== null);

  // 1. Base Meta Strength (40% weight)
  const metaScoreBlue =
    blueDrafted.length > 0
      ? blueDrafted.reduce(
          (sum, d) => sum + getHeroMetaScore(d.hero, bracket, d.slot.lane),
          0
        ) / blueDrafted.length
      : 50;

  const metaScoreRed =
    redDrafted.length > 0
      ? redDrafted.reduce(
          (sum, d) => sum + getHeroMetaScore(d.hero, bracket, d.slot.lane),
          0
        ) / redDrafted.length
      : 50;

  // 2. Counter-Matchup Matrix (30% weight)
  let totalCounterDelta = 0;
  let pairCount = 0;
  const keyMatchups: PairwiseMatchup[] = [];

  for (const b of blueDrafted) {
    for (const r of redDrafted) {
      const sameLane = b.slot.lane === r.slot.lane;
      const edge = evaluateHeroMatchup(b.hero, r.hero, sameLane);
      totalCounterDelta += edge.delta;
      pairCount += 1;

      if (Math.abs(edge.delta) >= 5.5) {
        keyMatchups.push({
          blueHeroId: b.hero.id,
          blueHeroName: b.hero.name,
          redHeroId: r.hero.id,
          redHeroName: r.hero.name,
          advantageSide: edge.delta > 0 ? 'blue' : 'red',
          magnitude: Math.abs(edge.delta),
          reason: edge.reason,
        });
      }
    }
  }

  keyMatchups.sort((a, b) => b.magnitude - a.magnitude);

  // Normalize pairwise counter edge onto 0-100 scale centered at 50
  const normalizedCounterShift =
    pairCount > 0 ? clamp((totalCounterDelta / Math.sqrt(pairCount)) * 1.15, -24, 24) : 0;
  const counterScoreBlue = clamp(Math.round((50 + normalizedCounterShift) * 10) / 10, 26, 74);
  const counterScoreRed = clamp(Math.round((50 - normalizedCounterShift) * 10) / 10, 26, 74);

  // 3. Team Composition & Synergy Score (24% weight)
  const blueComp = evaluateTeamComposition(blueSlots, heroMap);
  const redComp = evaluateTeamComposition(redSlots, heroMap);

  const compScoreBlue = blueComp.compositeScore;
  const compScoreRed = redComp.compositeScore;

  // 4. Combat Mechanics: Skill Ranges, Multi-Hero Combos, MS Tempo & 5-Scenario Outlook (14% weight)
  const combatBreakdown = evaluateDraftCombatAndScenarios(blueSlots, redSlots, heroMap);
  const combatScoreBlue = combatBreakdown.combatScoreBlue;
  const combatScoreRed = combatBreakdown.combatScoreRed;

  // 5. MPL Pro Draft Blueprint (Lav 5-Comp Matrix, Enemy Comp Predictor, B1-R5 Rules & Lane Timing Formula)
  const proFramework = evaluateProDraftFramework({
    blueSlots,
    redSlots,
    heroMap,
    bracket,
    userSide: options?.userSide ?? 'blue',
    blueBans: options?.blueBans ?? [],
    redBans: options?.redBans ?? [],
    activeTarget: options?.activeTarget ?? null,
    teamRoster: options?.teamRoster ?? null,
    selectedCompMode: options?.selectedCompMode ?? 'auto',
  });

  // Compute weighted component deltas (Blue - Red)
  const metaDiff = metaScoreBlue - metaScoreRed;
  const counterDiff = counterScoreBlue - counterScoreRed;
  const compDiff = compScoreBlue - compScoreRed;
  const combatDiff = combatScoreBlue - combatScoreRed;
  const macroCompEdge =
    proFramework.compMatrix.edgePts * 0.42 + proFramework.triangleEdgePts * 0.28;

  const wMeta = WEIGHT_META * metaDiff;
  const wCounter = WEIGHT_COUNTER * counterDiff;
  const wComp = WEIGHT_COMP * compDiff + macroCompEdge;
  const wCombat = WEIGHT_COMBAT * combatDiff;

  const rawAdvantage = wMeta + wCounter + wComp + wCombat;

  // Smooth confidence scaling based on how many heroes are drafted on both sides
  const totalDrafted = blueDrafted.length + redDrafted.length;
  const balancedDraftFactor =
    Math.min(blueDrafted.length, redDrafted.length) > 0
      ? 0.45 + 0.55 * (totalDrafted / 10)
      : totalDrafted > 0
        ? 0.25 + 0.2 * (totalDrafted / 5)
        : 0;

  const effectiveAdvantage = rawAdvantage * balancedDraftFactor;

  const mapEdge = options?.mapVariant
    ? computeTeamMapEdge(
        blueDrafted.map((d) => d.hero),
        redDrafted.map((d) => d.hero),
        options.mapVariant
      )
    : null;

  // Logistic calibration: k = 0.052 produces realistic MLBB broadcast probabilities
  // (+6 diff -> ~57.7%, +15 diff -> ~68.6%, +28 diff -> ~81.1%)
  const sigmoid = 1 / (1 + Math.exp(-0.052 * effectiveAdvantage));
  // Scale subtle map tie-breaker smoothly with draft completeness (0 at 0 picks -> full +/-1.0% at 10 picks)
  const scaledMapShift = mapEdge ? mapEdge.blueEdgePct * balancedDraftFactor : 0;
  const rawBlueWinProb =
    totalDrafted === 0
      ? 50.0
      : clamp(sigmoid * 100 + scaledMapShift, 6, 94);
  const blueWinProb =
    totalDrafted === 0
      ? 50.0
      : Math.round(rawBlueWinProb * 10) / 10;
  const redWinProb = Math.round((100 - blueWinProb) * 10) / 10;

  // Exact Mean-Value-Theorem logistic attribution from core sigmoid shift so map tie-breaker never distorts the 4 HUD pillars!
  const coreProbShift = clamp(sigmoid * 100, 6, 94) - 50;
  const probPerAdvantageUnit =
    totalDrafted === 0
      ? 0
      : Math.abs(rawAdvantage) > 0.05
        ? coreProbShift / rawAdvantage
        : 0.052 * balancedDraftFactor * 25;

  const scaleToProbPoints = (weightedComponent: number): number => {
    if (totalDrafted === 0) return 0;
    return Math.round(weightedComponent * probPerAdvantageUnit * 10) / 10;
  };

  const favoredSide: TeamSide | 'even' =
    Math.abs(blueWinProb - 50) < 1.2
      ? 'even'
      : blueWinProb > 50
        ? 'blue'
        : 'red';

  const blueWarnings = detectTeamWarnings(
    blueSlots,
    heroMap,
    blueComp.pillars,
    bracket
  );
  const redWarnings = detectTeamWarnings(
    redSlots,
    heroMap,
    redComp.pillars,
    bracket
  );

  return {
    blueWinProb,
    redWinProb,
    confidence: Math.round((totalDrafted / 10) * 100),
    favoredSide,
    blueHeroCount: blueDrafted.length,
    redHeroCount: redDrafted.length,
    components: {
      metaScoreBlue: Math.round(metaScoreBlue * 10) / 10,
      metaScoreRed: Math.round(metaScoreRed * 10) / 10,
      metaDeltaWeighted: scaleToProbPoints(wMeta),
      counterScoreBlue,
      counterScoreRed,
      counterDeltaWeighted: scaleToProbPoints(wCounter),
      compScoreBlue,
      compScoreRed,
      compDeltaWeighted: scaleToProbPoints(wComp),
      combatScoreBlue,
      combatScoreRed,
      combatDeltaWeighted: scaleToProbPoints(wCombat),
    },
    bluePillars: blueComp.pillars,
    redPillars: redComp.pillars,
    keyMatchups: keyMatchups.slice(0, 6),
    blueWarnings,
    redWarnings,
    blueDamageMix: blueComp.damageMix,
    redDamageMix: redComp.damageMix,
    combatBreakdown,
    proFramework,
  };
}

/**
 * Smart Pick & Counter Recommendation Engine (Pick-Order + Live Empirical GMS + Personal Pool Aware).
 * Dynamically adapts scoring weights:
 *   - Early Blind Slots (0-1 enemies revealed): strongly prioritizes high empirical Blind-Pick Safety & Flex picks
 *   - Mid Draft (2-3 enemies revealed): balanced Meta + Counter + Synergy + Blind Safety
 *   - Late Counter Slots (4-5 enemies revealed): doubles weight on Direct Empirical Hard Counters!
 */
/**
 * Season 43 ("Whimsical Tour" · Patch 2.2.30) live balance & battlefield modifier:
 *  - Direct S43 hero buffs/new hero (+2.4..+2.8) & nerfs (-3.0)
 *  - Indirect S43 battlefield rules: 5m Jungle Protection + Stacking Jungle Blessings,
 *    EXP Lane yield & skill-level scaling buff, and Lv1 invade cheese reduction.
 * Kept calibrated (-3.0..+3.5) so empirical counters & team comp math remain primary.
 */
const S43_DIRECT_BUFF_IDS = new Set([
  'joy',
  'lancelot',
  'freya',
  'ruby',
  'mathilda',
  'popol_and_kupa',
  'franco',
]);
const S43_DIRECT_NERF_IDS = new Set(['masha', 'gloo', 'atlas']);
const S43_LV1_INVADE_ROAM_IDS = new Set(['hilda', 'jawhead']);

export function evaluateSeason43PatchFit(
  hero: Hero,
  lane: Lane
): { scoreDelta: number; badge: string | null } {
  let scoreDelta = 0;
  let badge: string | null = null;

  if (hero.id === 'dori') {
    scoreDelta += 2.5;
    badge = 'S43 New #134';
  } else if (S43_DIRECT_BUFF_IDS.has(hero.id)) {
    scoreDelta += 2.6;
    badge = 'S43 Buffed';
  } else if (hero.id === 'karrie') {
    scoreDelta += 1.4;
    badge = 'S43 S2 Fix';
  } else if (S43_DIRECT_NERF_IDS.has(hero.id)) {
    scoreDelta -= 3.0;
    badge = 'S43 Nerfed';
  }

  // Indirect S43 battlefield rules
  if (
    lane === 'Jungle' &&
    (hero.roles.includes('Assassin') || hero.attributes.mobility >= 78) &&
    hero.powerSpikes.mid >= 82
  ) {
    scoreDelta += 1.5;
    if (!badge) badge = 'S43 5m Shield + Stacks';
  } else if (
    lane === 'EXP' &&
    hero.roles.includes('Fighter') &&
    hero.powerSpikes.mid >= 80 &&
    !S43_DIRECT_NERF_IDS.has(hero.id)
  ) {
    scoreDelta += 1.3;
    if (!badge) badge = 'S43 EXP Scaling Buff';
  } else if (lane === 'Roam' && S43_LV1_INVADE_ROAM_IDS.has(hero.id)) {
    scoreDelta -= 1.6;
    if (!badge) badge = 'S43 5m Jungle Shield';
  }

  return { scoreDelta: clamp(scoreDelta, -3.5, 3.8), badge };
}

/**
 * Upgrade 1: Role-Specific Matchup Weighting (1v1 Lane vs 3v3 River vs 5v5 Teamfight).
 * Since evaluateHeroMatchup already applies 1.25x for sameLane, we refine by role:
 *  - EXP & Gold 1v1 lane matchup -> 1.55x total (1.24x extra on sameLane)
 *  - Jungle vs Jungle Retri/tempo mirror -> 1.35x total (1.08x extra on sameLane)
 *  - Mid & Roam vs enemy Jungle / Gold / Mid (river 3v3 & backline access) -> 1.30x
 */
export function getRoleMatchupMultiplier(myLane: Lane, enemyLane: Lane): number {
  const sameLane = myLane === enemyLane;
  if (sameLane && (myLane === 'EXP' || myLane === 'Gold')) return 1.24;
  if (sameLane && myLane === 'Jungle') return 1.08;
  if (
    !sameLane &&
    (myLane === 'Mid' || myLane === 'Roam') &&
    (enemyLane === 'Jungle' || enemyLane === 'Gold' || enemyLane === 'Mid')
  ) {
    return 1.3;
  }
  return 1.0;
}

/**
 * Upgrade 2: Phase-Aware Drafting Position Advisor (Which roles to lock NOW vs hold for Last Pick).
 */
export function getDraftPositionGuidance(
  side: TeamSide,
  pickSlotIndex: number,
  openLanes: Lane[]
): DraftPositionGuidance {
  const slotNum = pickSlotIndex + 1;
  const has = (l: Lane) => openLanes.includes(l);

  if (side === 'blue' && slotNum === 1) {
    return {
      phaseLabel: 'Phase 1 · First Pick (T1)',
      headline: 'Lock high-contest Flex / Jungle / Mid — hold EXP & Gold to avoid free counters.',
      optimalLanes: (['Jungle', 'Mid', 'Roam'] as Lane[]).filter(has),
      holdLanes: (['EXP', 'Gold'] as Lane[]).filter(has),
      isLastPickWindow: false,
    };
  }
  if (side === 'red' && slotNum <= 2) {
    return {
      phaseLabel: `Phase 1 · Double Pick (S${slotNum})`,
      headline: 'Pair a safe Jungle/Roam/Mid core + flex disguise — save S4/S5 for EXP/Gold counters.',
      optimalLanes: (['Jungle', 'Roam', 'Mid'] as Lane[]).filter(has),
      holdLanes: (['EXP', 'Gold'] as Lane[]).filter(has),
      isLastPickWindow: false,
    };
  }
  if (side === 'blue' && slotNum <= 3) {
    return {
      phaseLabel: `Phase 1 Answer (S${slotNum})`,
      headline: 'Lock Mid/Roam synergy or flexible side-laner while keeping 1 counter lane hidden.',
      optimalLanes: (['Mid', 'Roam', 'Jungle'] as Lane[]).filter(has),
      holdLanes: (['EXP', 'Gold'] as Lane[]).filter(has),
      isLastPickWindow: false,
    };
  }
  if (side === 'red' && slotNum === 5) {
    return {
      phaseLabel: 'Last-Pick Trump Card (T10)',
      headline: '100% enemy roster visible — lock a surgical Hard Counter (EXP / Gold / Jungle)!',
      optimalLanes: (['EXP', 'Gold', 'Jungle'] as Lane[]).filter(has),
      holdLanes: [],
      isLastPickWindow: true,
    };
  }
  return {
    phaseLabel: `Phase 2 · Counter Window (S${slotNum})`,
    headline: 'Punish revealed enemy lanes & close missing frontline, CC, or Magic/Physical gaps.',
    optimalLanes: (['EXP', 'Gold', 'Jungle', 'Mid', 'Roam'] as Lane[]).filter(has),
    holdLanes: [],
    isLastPickWindow: slotNum >= 4,
  };
}

/**
 * Upgrade 3: Enemy Ban-Telegraph Counter & Steal Boost.
 */
export function evaluateEnemyBanTelegraph(enemyBanIds: string[]): EnemyBanTelegraph {
  const bans = new Set(enemyBanIds.filter(Boolean));
  if (bans.has('diggie')) {
    return {
      detected: true,
      headline: 'Enemy banned Diggie → Telegraphing AoE Wombo-Combo (Atlas/Tigreal/Minotaur/Kalea)!',
      telegraphedStyle: 'wombo',
      boostHeroIds: ['akai', 'faramis', 'chou', 'wanwan', 'valentina', 'khufra', 'valir'],
      badgeText: 'Anti-Wombo (Diggie Ban Read)',
    };
  }
  if (bans.has('phoveus') || bans.has('khufra') || bans.has('minsitthar')) {
    return {
      detected: true,
      headline: 'Enemy banned anti-dash → Telegraphing Hyper-Dash Divers (Fanny/Ling/Joy/Lancelot/Harith)!',
      telegraphedStyle: 'dash',
      boostHeroIds: ['franco', 'kaja', 'phoveus', 'khufra', 'minsitthar', 'saber', 'ruby'],
      badgeText: 'Anti-Dash (Enemy Ban Read)',
    };
  }
  if (bans.has('baxia') || bans.has('luo_yi')) {
    return {
      detected: true,
      headline: 'Enemy banned anti-heal/clump → Telegraphing Heavy Heal / UBE Sustain (Estes/Floryn/Uranus)!',
      telegraphedStyle: 'sustain',
      boostHeroIds: ['baxia', 'luo_yi', 'dyrroth', 'karrie', 'lunox', 'dori'],
      badgeText: 'Anti-Sustain (Ban Read)',
    };
  }
  if (bans.has('esmeralda') || bans.has('karrie') || bans.has('lunox')) {
    return {
      detected: true,
      headline: 'Enemy banned tank/shield buster → Telegraphing Shield/Tank Wall (Harith/Mathilda/Fredrinn/Freya)!',
      telegraphedStyle: 'shield_tank',
      boostHeroIds: ['karrie', 'lunox', 'esmeralda', 'cici', 'obsidia', 'dyrroth'],
      badgeText: 'Tank/Shield Buster (Ban Read)',
    };
  }
  return {
    detected: false,
    headline: '',
    telegraphedStyle: null,
    boostHeroIds: [],
    badgeText: '',
  };
}

/**
 * Upgrade 4: Team Power-Spike Curve (6m/10m/14m/18m) & Damage-Split Auto-Balancing.
 */
export function evaluateCurveAndDamageBalance(
  candidate: Hero,
  allyHeroes: Hero[]
): { scoreDelta: number; badge: string | null } {
  if (allyHeroes.length === 0) return { scoreDelta: 0, badge: null };
  let scoreDelta = 0;
  let badge: string | null = null;

  const avgEarly = allyHeroes.reduce((s, h) => s + h.powerSpikes.early, 0) / allyHeroes.length;
  const avgLate = allyHeroes.reduce((s, h) => s + h.powerSpikes.late, 0) / allyHeroes.length;

  if (allyHeroes.length >= 2 && avgEarly < 64 && avgLate >= 78) {
    if (candidate.powerSpikes.early >= 78) {
      scoreDelta += 3.2;
      badge = 'Early-Tempo Stabilizer';
    } else if (candidate.powerSpikes.early < 56) {
      scoreDelta -= 2.4;
    }
  } else if (allyHeroes.length >= 3 && avgEarly >= 80 && avgLate < 70) {
    if (candidate.powerSpikes.late >= 84) {
      scoreDelta += 2.8;
      badge = 'Late-Game Insurance';
    }
  }

  const physCount = allyHeroes.filter((h) => h.damageType === 'Physical').length;
  const magicOrTrueCount = allyHeroes.filter(
    (h) => h.damageType === 'Magic' || h.damageType === 'True' || h.damageType === 'Hybrid'
  ).length;
  if (physCount >= 2 && magicOrTrueCount === 0) {
    if (candidate.damageType === 'Magic' || candidate.damageType === 'True' || candidate.damageType === 'Hybrid') {
      scoreDelta += 3.5;
      if (!badge) badge = 'Fixes Full-AD Risk';
    } else {
      scoreDelta -= 2.2;
    }
  } else if (magicOrTrueCount >= 2 && physCount === 0) {
    if (candidate.damageType === 'Physical' || candidate.damageType === 'True') {
      scoreDelta += 3.2;
      if (!badge) badge = 'Fixes Full-AP Risk';
    } else {
      scoreDelta -= 1.8;
    }
  }

  return { scoreDelta: clamp(scoreDelta, -4.5, 5.5), badge };
}

export function getTopRecommendations(
  targetSide: TeamSide,
  targetSlotIndex: number,
  targetLane: Lane,
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[],
  bannedIds: Set<string>,
  heroes: Hero[],
  bracket: RankBracket,
  limit = 5,
  playerProfile?: PlayerProfile | null,
  teamRoster?: TournamentTeamRoster | null,
  desiredComp?: DesiredCompSelection,
  mapVariant?: MapVariantId,
  enemyBanIds?: string[]
): PickRecommendation[] {
  const heroMap = new Map(heroes.map((h) => [h.id, h]));

  const takenIds = new Set<string>(bannedIds);
  for (const s of blueSlots) if (s.heroId) takenIds.add(s.heroId);
  for (const s of redSlots) if (s.heroId) takenIds.add(s.heroId);

  const allySlots = targetSide === 'blue' ? blueSlots : redSlots;
  const enemySlots = targetSide === 'blue' ? redSlots : blueSlots;

  const allyHeroes = allySlots
    .filter((s) => s.slotIndex !== targetSlotIndex && s.heroId)
    .map((s) => heroMap.get(s.heroId!)!)
    .filter(Boolean);
  const enemyDrafted = enemySlots
    .filter((s) => s.heroId)
    .map((s) => ({ lane: s.lane, hero: heroMap.get(s.heroId!)! }))
    .filter((x) => Boolean(x.hero));

  const enemiesRevealed = enemyDrafted.length;
  const pickStage: 'blind_early' | 'mid_draft' | 'late_counter' =
    enemiesRevealed <= 1
      ? 'blind_early'
      : enemiesRevealed <= 3
        ? 'mid_draft'
        : 'late_counter';
  const pickStageLabel =
    pickStage === 'blind_early'
      ? 'Blind-Safe Priority'
      : pickStage === 'mid_draft'
        ? 'Mid-Draft Flex'
        : 'Last-Pick Counter';

  const baselineComp = evaluateTeamComposition(allySlots, heroMap);
  // Predict enemy team composition (Poke/Engage/Split/Catch/Protect) to boost counter-comp picks!
  const enemyCompPred =
    enemiesRevealed >= 1
      ? predictEnemyComp({
          enemySide: targetSide === 'blue' ? 'red' : 'blue',
          enemySlots,
          enemyBans: [],
          yourSlots: allySlots,
          allTakenIds: takenIds,
          heroMap,
          bracket,
        })
      : null;
  const needsFrontline =
    allyHeroes.length >= 1 &&
    !allyHeroes.some((h) => h.attributes.frontline >= 78);
  const needsCC =
    allyHeroes.length >= 1 && !allyHeroes.some((h) => h.attributes.cc >= 76);
  const physCount = allyHeroes.filter((h) => h.damageType === 'Physical').length;
  const magicCount = allyHeroes.filter((h) => h.damageType === 'Magic').length;
  const needsMagic = physCount >= 2 && magicCount === 0;
  const needsPhysical = magicCount >= 2 && physCount === 0;

  const scored: (PickRecommendation & { _rawSortScore: number })[] = [];

  for (const candidate of heroes) {
    if (takenIds.has(candidate.id)) continue;

    // EVERY hero is eligible for EVERY lane — scored smoothly by live MPL Tournament Flex & Kit Compatibility %!
    const laneCompat = getHeroLaneCompatibility(candidate, targetLane, bracket);
    // Keep genuinely playable natural + tournament flex picks competitive while letting lower-fit off-meta stay ranked lower
    if (laneCompat.compatibilityPct < 58 && !candidate.lanes.includes(targetLane)) {
      continue;
    }

    const trap = isTrapPick(candidate, bracket);
    const metaScore = getHeroMetaScore(candidate, bracket, targetLane);

    // 1. Live Empirical + Curated Counter Value against enemy picks (Role-Specific Matchup Weighting)
    let rawCounter = 0;
    let empWrSum = 0;
    let empMatches = 0;
    const countersMatched: string[] = [];
    for (const enemy of enemyDrafted) {
      const edge = evaluateHeroMatchup(
        candidate,
        enemy.hero,
        enemy.lane === targetLane
      );
      const roleMult = getRoleMatchupMultiplier(targetLane, enemy.lane);
      rawCounter += edge.delta * roleMult;
      if (edge.empiricalWrDelta !== null) {
        empWrSum += edge.empiricalWrDelta;
        empMatches++;
      }
      if (edge.delta >= 6.5) {
        countersMatched.push(enemy.hero.name);
      }
    }
    const counterScore =
      enemiesRevealed > 0
        ? clamp(Math.round(50 + rawCounter * 2.25), 10, 100)
        : 56;

    // 2. Empirical Blind-Pick Safety (uses Moonton GMS counter-variance + whether top counters are banned)
    let blindSafetyScore = candidate.blindPickScore ?? (candidate.lanes.length >= 2 ? 74 : 60);
    if (pickStage !== 'late_counter') {
      const empEntries = Object.entries(candidate.empiricalCounters ?? {});
      const openHardCounters = empEntries.filter(
        ([oppId, delta]) => delta <= -2.0 && !bannedIds.has(oppId) && !takenIds.has(oppId)
      );
      const bannedHardCounters = empEntries.filter(
        ([oppId, delta]) => delta <= -2.0 && bannedIds.has(oppId)
      );
      blindSafetyScore = clamp(
        Math.round(
          blindSafetyScore -
            openHardCounters.length * 4 +
            Math.min(12, bannedHardCounters.length * 5) +
            (candidate.lanes.length >= 2 ? 5 : 0)
        ),
        22,
        98
      );
    } else {
      blindSafetyScore = 96;
    }

    // 3. Team need & empirical ally synergy simulation
    const simulatedSlots = allySlots.map((s) =>
      s.slotIndex === targetSlotIndex ? { ...s, heroId: candidate.id } : s
    );
    const simComp = evaluateTeamComposition(simulatedSlots, heroMap);
    const compGain = simComp.compositeScore - baselineComp.compositeScore;

    const allySynergies: string[] = [];
    let antiSynPenalty = 0;
    for (const ally of allyHeroes) {
      const empSyn =
        candidate.empiricalSynergies?.[ally.id] ?? ally.empiricalSynergies?.[candidate.id];
      if (typeof empSyn === 'number') {
        empWrSum += empSyn * 0.6;
        empMatches++;
        if (empSyn >= 2.0) allySynergies.push(ally.name);
        if (empSyn <= -4.5) antiSynPenalty += Math.min(16, Math.abs(empSyn) * 1.4);
      } else if (
        candidate.synergiesWith.includes(ally.id) ||
        ally.synergiesWith.includes(candidate.id)
      ) {
        allySynergies.push(ally.name);
      }
    }

    let gapBonus = 0;
    let fillsGap: string | null = null;
    if (needsFrontline && candidate.attributes.frontline >= 80) {
      gapBonus += 12;
      fillsGap = 'Adds Frontline Tank';
    } else if (needsCC && candidate.attributes.cc >= 80) {
      gapBonus += 11;
      fillsGap = 'Fixes Missing Hard CC';
    } else if (needsMagic && candidate.damageType === 'Magic') {
      gapBonus += 12;
      fillsGap = 'Balances Magic Damage';
    } else if (needsPhysical && candidate.damageType === 'Physical') {
      gapBonus += 12;
      fillsGap = 'Balances Physical Damage';
    } else if (
      allyHeroes.length >= 3 &&
      ((needsMagic && candidate.damageType === 'Physical') ||
        (needsPhysical && candidate.damageType === 'Magic'))
    ) {
      // Prevent 4-5 single-damage-type armor/magic-DEF stacking traps!
      gapBonus -= 7;
    }

    const baselineCombos = detectTeamSkillCombos(
      allyHeroes.map((h) => ({ hero: h })),
      enemyDrafted.map((e) => ({ hero: e.hero })),
      targetSide
    );
    const simCombos = detectTeamSkillCombos(
      [...allyHeroes, candidate].map((h) => ({ hero: h })),
      enemyDrafted.map((e) => ({ hero: e.hero })),
      targetSide
    );
    const unlockedCombo = simCombos.find(
      (c) =>
        c.heroIds.includes(candidate.id) &&
        !baselineCombos.some((bc) => bc.id === c.id)
    );
    const comboBonus = unlockedCombo ? clamp(Math.round((unlockedCombo.synergyStrength - 55) * 0.24), 4, 10) : 0;

    const synergyScore = clamp(
      Math.round(
        55 +
          compGain * 1.4 +
          allySynergies.length * 8.5 +
          gapBonus +
          comboBonus -
          antiSynPenalty
      ),
      12,
      100
    );

    // 4. Dynamic Pick-Order Weighting + Personal Mastery Calibration
    let weighted = 0;
    if (pickStage === 'blind_early') {
      weighted =
        metaScore * 0.36 +
        blindSafetyScore * 0.30 +
        counterScore * 0.12 +
        synergyScore * 0.22;
    } else if (pickStage === 'mid_draft') {
      weighted =
        metaScore * 0.38 +
        blindSafetyScore * 0.14 +
        counterScore * 0.24 +
        synergyScore * 0.24;
    } else {
      weighted =
        metaScore * 0.28 +
        blindSafetyScore * 0.04 +
        counterScore * 0.44 +
        synergyScore * 0.24;
    }

    const mastery = getPersonalMasteryModifier(candidate.id, playerProfile);
    const teamReadiness = computePlayerHeroReadiness(teamRoster, targetLane, candidate.id);
    const teamReadinessDelta = teamReadiness ? Math.round(teamReadiness.scoreDelta * 0.65) : 0;
    // Preserve & elevate authentic non-meta / sleeper hard-counter picks! (e.g. Diggie/Lolita/Phoveus/Belerick/Minsitthar/Franco)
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
    const isNativeLane = candidate.lanes.includes(targetLane);
    const laneFitAdjustment = isNativeLane
      ? laneCompat.compatibilityPct >= 86
        ? 2.5
        : 1.0
      : targetLane === 'Gold' && !candidate.roles.includes('Marksman') && countersMatched.length === 0
        ? -6.0
        : laneCompat.isTournamentFlex && laneCompat.compatibilityPct >= 80
          ? -2.0
          : -(84 - laneCompat.compatibilityPct) * 0.38 - 2.5;

    // Lav 5-Comp Counter Matrix OR User-Selected Desired Comp lift!
    const compFit = enemyCompPred
      ? getHeroCompCounterFit(candidate, enemyCompPred.counterComps)
      : null;
    const explicitCompAff =
      desiredComp && desiredComp !== 'auto'
        ? scoreHeroComp5Affinities(candidate)[desiredComp]
        : null;
    const compCounterLift =
      explicitCompAff !== null
        ? explicitCompAff >= 60
          ? clamp(Math.round((explicitCompAff - 52) * 0.28), 3, 12)
          : explicitCompAff < 45
            ? -5
            : 0
        : compFit && compFit.score >= 65 && enemyCompPred && enemyCompPred.confidencePct >= 26
          ? clamp(Math.round((compFit.score - 56) * 0.2), 2, 8)
          : 0;

    const mapFit = mapVariant ? evaluateHeroMapFit(candidate, mapVariant) : null;
    const mapFitDelta = mapFit ? mapFit.scoreDelta : 0;
    const s43PatchFit = evaluateSeason43PatchFit(candidate, targetLane);
    const curveDmgFit = evaluateCurveAndDamageBalance(candidate, allyHeroes);
    const banTelegraph = enemyBanIds && enemyBanIds.length > 0 ? evaluateEnemyBanTelegraph(enemyBanIds) : null;
    const banTelegraphDelta =
      banTelegraph?.detected && banTelegraph.boostHeroIds.includes(candidate.id) ? 3.4 : 0;

    const rawTotal =
      weighted +
      surgicalCounterLift +
      compCounterLift +
      mastery.scoreDelta +
      teamReadinessDelta +
      laneFitAdjustment +
      mapFitDelta +
      s43PatchFit.scoreDelta +
      curveDmgFit.scoreDelta +
      banTelegraphDelta -
      trapPenalty;
    // Soft-compress above 88 so #1..#5 display distinct scores (e.g. 98, 95, 92) instead of tying at 99
    const compressedTotal = rawTotal > 88 ? 88 + (rawTotal - 88) * 0.38 : rawTotal;
    const totalScore = clamp(Math.round(compressedTotal), 1, 99);

    const empiricalEdgePct =
      empMatches > 0 ? Number((empWrSum / empMatches).toFixed(1)) : undefined;

    const reasons: string[] = [];
    if (banTelegraphDelta > 0 && banTelegraph?.badgeText) {
      reasons.push(banTelegraph.badgeText);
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
    if (teamReadiness) {
      reasons.push(teamReadiness.badgeText);
    } else if (mastery.badgeText) {
      reasons.push(mastery.badgeText);
    }
    if (isSurgicalOffMetaCounter && (candidate.stats[bracket].tier === 'B' || isMultiHardCounter)) {
      reasons.push(`Hard Counter Override vs ${countersMatched[0]}`);
    }
    if (laneCompat.isTournamentFlex && !candidate.lanes.includes(targetLane)) {
      reasons.push(`Pro Flex ${laneCompat.compatibilityPct}% ${targetLane}`);
    }
    if (countersMatched.length > 0) {
      reasons.push(`Counters ${countersMatched.slice(0, 2).join(', ')}`);
    }
    if (explicitCompAff !== null && explicitCompAff >= 64 && desiredComp && desiredComp !== 'auto') {
      reasons.push(`Suited: ${COMP5_SHORT[desiredComp]} (${explicitCompAff}%)`);
    } else if (compCounterLift >= 3 && compFit && enemyCompPred) {
      reasons.push(
        `Counters ${COMP5_SHORT[enemyCompPred.predictedComp]} (${COMP5_SHORT[compFit.bestStyle]})`
      );
    }
    if (pickStage === 'blind_early' && blindSafetyScore >= 78) {
      reasons.push(
        candidate.lanes.length >= 2 || laneCompat.isTournamentFlex
          ? `Safe Blind Flex (${candidate.lanes.slice(0, 2).join('/')})`
          : `Safe Blind Pick (${blindSafetyScore})`
      );
    }
    if (fillsGap) {
      reasons.push(fillsGap);
    }
    if (unlockedCombo) {
      reasons.push(`Combo: ${unlockedCombo.name}`);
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
      reasons.push(`${laneCompat.compatibilityPct}% ${targetLane} fit`);
    }

    scored.push({
      hero: candidate,
      totalScore,
      metaScore: Math.round(metaScore),
      counterScore,
      synergyScore,
      blindSafetyScore,
      pickStageLabel,
      empiricalEdgePct,
      poolStatus: mastery.tag,
      personalWinRate: mastery.personalWinRate,
      isTrap: trap,
      reasons: reasons.slice(0, 3),
      countersMatched,
      fillsGap,
      laneCompatPct: laneCompat.compatibilityPct,
      laneCompatLabel: laneCompat.tierLabel,
      isTournamentFlex: laneCompat.isTournamentFlex,
      _rawSortScore: rawTotal,
    });
  }

  scored.sort((a, b) => b._rawSortScore - a._rawSortScore || b.counterScore - a.counterScore);
  const topList = scored.slice(0, limit).map(({ _rawSortScore: _ignore, ...rec }) => rec);

  // Upgrade 5: Exact Simulated +Δ% Win Prob Preview on the Top N Picks
  const baseBlue =
    targetSide === 'blue'
      ? blueSlots.map((s) => (s.slotIndex === targetSlotIndex ? { ...s, heroId: null } : s))
      : blueSlots;
  const baseRed =
    targetSide === 'red'
      ? redSlots.map((s) => (s.slotIndex === targetSlotIndex ? { ...s, heroId: null } : s))
      : redSlots;
  const baseAnalysis = calculateDraftAnalysis(baseBlue, baseRed, heroes, bracket, { mapVariant });
  const baseSideProb = targetSide === 'blue' ? baseAnalysis.blueWinProb : baseAnalysis.redWinProb;

  return topList.map((rec) => {
    const simBlue =
      targetSide === 'blue'
        ? blueSlots.map((s) =>
            s.slotIndex === targetSlotIndex ? { ...s, lane: targetLane, heroId: rec.hero.id } : s
          )
        : blueSlots;
    const simRed =
      targetSide === 'red'
        ? redSlots.map((s) =>
            s.slotIndex === targetSlotIndex ? { ...s, lane: targetLane, heroId: rec.hero.id } : s
          )
        : redSlots;
    const simAnalysis = calculateDraftAnalysis(simBlue, simRed, heroes, bracket, { mapVariant });
    const simSideProb = targetSide === 'blue' ? simAnalysis.blueWinProb : simAnalysis.redWinProb;
    return {
      ...rec,
      winProbDelta: Number((simSideProb - baseSideProb).toFixed(1)),
    };
  });
}

/**
 * Smart Strategic Ban Recommender:
 *  - Evaluates live Moonton ban/win priority
 *  - Protects your personal Hero Pool Mains & already-locked Allies from empirical hard counters
 *  - Incorporates Blue-side First-Pick "Leave 2 OP Open" strategy so Blue doesn't waste bans!
 */
export function getSmartBanRecommendations(params: {
  banningSide: TeamSide;
  bannedIds: Set<string>;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  heroes: Hero[];
  bracket: RankBracket;
  playerProfile?: PlayerProfile | null;
  telegraphedEnemyTargets?: TelegraphedEnemyTarget[];
  scoutedHeroLanes?: Map<string, Lane>;
  scoutSquadName?: string;
  seriesRespectBanIds?: Set<string>;
  mapVariant?: MapVariantId;
  limit?: number;
}): {
  bans: SmartBanRecommendation[];
  blueFirstPickTip: string | null;
} {
  const {
    banningSide,
    bannedIds,
    blueSlots,
    redSlots,
    heroes,
    bracket,
    playerProfile,
    telegraphedEnemyTargets = [],
    scoutedHeroLanes,
    scoutSquadName = 'Enemy Squad',
    seriesRespectBanIds,
    mapVariant,
    limit = 5,
  } = params;

  const telegraphedMap = new Map(
    telegraphedEnemyTargets.map((t) => [t.heroId, t])
  );

  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const taken = new Set<string>(bannedIds);
  for (const s of blueSlots) if (s.heroId) taken.add(s.heroId);
  for (const s of redSlots) if (s.heroId) taken.add(s.heroId);

  const allySlots = banningSide === 'blue' ? blueSlots : redSlots;
  const lockedAllies = allySlots
    .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
    .filter((h): h is Hero => Boolean(h));

  // Identify user's personal Main heroes to protect during Ban Phase!
  const userMains: Hero[] = playerProfile
    ? Object.values(playerProfile.heroPool)
        .filter((e) => e.tag === 'main' && !taken.has(e.heroId))
        .map((e) => heroMap.get(e.heroId))
        .filter((h): h is Hero => Boolean(h))
    : [];

  const available = heroes.filter((h) => !taken.has(h.id));

  // Detect Blue First-Pick "Leave 2 OP Open" opportunity (Phase 1 when 0 picks are locked yet)
  const totalPicks =
    blueSlots.filter((s) => s.heroId).length + redSlots.filter((s) => s.heroId).length;
  const openOpMonsters = available.filter(
    (h) => h.stats[bracket].banRate >= 45 && h.stats[bracket].winRate >= 50.5
  );
  let blueFirstPickTip: string | null = null;
  if (banningSide === 'blue' && totalPicks === 0 && openOpMonsters.length >= 2) {
    const names = openOpMonsters
      .sort((a, b) => b.stats[bracket].banRate - a.stats[bracket].banRate)
      .slice(0, 2)
      .map((h) => h.name)
      .join(' & ');
    blueFirstPickTip = `Blue S1 Tech: ${names} are both open — consider banning counters to your planned S1 rather than removing every OP pick so you guarantee stealing one!`;
  }

  const scored: SmartBanRecommendation[] = available.map((candidate) => {
    const st = candidate.stats[bracket];
    const mplGames = candidate.proTournament?.totalGames ?? 698;
    const mplBanRate = candidate.proTournament
      ? (candidate.proTournament.bans / Math.max(1, mplGames)) * 100
      : 0;
    const mplWeight = bracket === 'pro_meta' ? 0.55 : bracket === 'mythical_glory' ? 0.24 : 0.12;
    const mpiBonus = typeof st.powerIndex === 'number' ? Math.max(0, st.powerIndex - 62) * 0.45 : 0;
    const basePriority =
      st.banRate * 1.0 +
      mplBanRate * mplWeight +
      Math.max(0, st.winRate - 49.5) * 3.8 +
      mpiBonus;

    // Check if candidate empirically hard-counters our locked Allies
    let allyThreatBonus = 0;
    let counteredAllyName: string | null = null;
    for (const ally of lockedAllies) {
      const emp = candidate.empiricalCounters?.[ally.id];
      const staticHit = candidate.strongAgainst.includes(ally.id) || ally.weakAgainst.includes(candidate.id);
      if (typeof emp === 'number' && emp >= 1.8) {
        const gain = emp * 7.5;
        if (gain > allyThreatBonus) {
          allyThreatBonus = gain;
          counteredAllyName = `${ally.name} (+${emp.toFixed(1)}% GMS)`;
        }
      } else if (staticHit && allyThreatBonus < 12) {
        allyThreatBonus = 12;
        counteredAllyName = ally.name;
      }
    }

    // Check if candidate empirically hard-counters user's personal Mains
    let poolCounterBonus = 0;
    let counteredMainName: string | null = null;
    for (const mainHero of userMains) {
      if (mainHero.id === candidate.id) continue;
      const emp = candidate.empiricalCounters?.[mainHero.id];
      const staticHit =
        candidate.strongAgainst.includes(mainHero.id) ||
        mainHero.weakAgainst.includes(candidate.id);
      if (typeof emp === 'number' && emp >= 1.8) {
        const gain = emp * 7.2 + (st.pickRate >= 1.0 ? 6 : 0);
        if (gain > poolCounterBonus) {
          poolCounterBonus = gain;
          counteredMainName = `${mainHero.name} (-${emp.toFixed(1)}% WR)`;
        }
      } else if (staticHit && poolCounterBonus < 11) {
        poolCounterBonus = 11;
        counteredMainName = mainHero.name;
      }
    }

    // Enemy Ban-Tell Denial Bonus: if the enemy's bans telegraph this open hero, boost Deny-Ban priority!
    const banTellTarget = telegraphedMap.get(candidate.id);
    const banTellDenyBonus = banTellTarget
      ? Math.round(clamp((banTellTarget.signalScore - 55) * 0.55, 9, 22))
      : 0;

    // Enemy Squad Scout Target-Ban Bonus: enemy comfort mains logged in Opponent Scout!
    const scoutedLane = scoutedHeroLanes?.get(candidate.id) ?? null;
    const scoutBonus = scoutedLane ? 22 : 0;

    // Series Post-Game Respect-Ban Bonus: hero dominated previous game's Equipment/Data screenshot!
    const isSeriesRespectBan = Boolean(seriesRespectBanIds?.has(candidate.id));
    const seriesRespectBonus = isSeriesRespectBan ? 24 : 0;

    // Don't recommend banning a hero the user explicitly marked as their own Main!
    const isUserOwnMain = userMains.some((m) => m.id === candidate.id);
    const selfMainPenalty = isUserOwnMain ? 38 : 0;

    // Blue FP discount slightly on top-2 OP monsters when 2+ remain open (prefer banning counters!)
    const isBlueLeaveOpen =
      banningSide === 'blue' &&
      totalPicks === 0 &&
      openOpMonsters.length >= 2 &&
      st.banRate >= 50 &&
      allyThreatBonus === 0 &&
      poolCounterBonus === 0 &&
      banTellDenyBonus === 0 &&
      scoutBonus === 0 &&
      seriesRespectBonus === 0;

    const priorityScore = Math.round(
      basePriority +
        allyThreatBonus +
        poolCounterBonus +
        banTellDenyBonus +
        scoutBonus +
        seriesRespectBonus -
        selfMainPenalty -
        (isBlueLeaveOpen ? 8 : 0)
    );

    let category: SmartBanRecommendation['category'] = 'must_ban';
    let strategyTag = `${st.tier}-Tier Priority`;
    let reason = `${st.banRate.toFixed(0)}% ban · ${st.winRate.toFixed(1)}% WR in ${bracket.replace('_', ' ')}`;

    if (isSeriesRespectBan) {
      category = 'series_respect';
      strategyTag = 'Series Respect-Ban';
      reason = 'Dominated previous game scoreboard — high-priority respect ban for next game';
    } else if (scoutedLane) {
      category = 'scout_target';
      strategyTag = 'Scout Target-Ban';
      reason = `${scoutSquadName} ${scoutedLane} comfort main — respect/target ban`;
    } else if (counteredAllyName) {
      category = 'draft_threat';
      strategyTag = 'Protects Locked Ally';
      reason = `Hard-counters your ${counteredAllyName}`;
    } else if (banTellTarget && banTellDenyBonus >= 9) {
      category = 'deny_ban_tell';
      strategyTag = 'Deny Ban-Tell';
      reason = `Enemy banned ${banTellTarget.triggeredByBans.join(' + ')} → telegraphs ${candidate.name} (${banTellTarget.lane})`;
    } else if (counteredMainName) {
      category = 'pool_counter';
      strategyTag = 'Protects Your Main';
      reason = `Counters your main ${counteredMainName}`;
    } else if (isBlueLeaveOpen) {
      category = 'leave_open_bait';
      strategyTag = 'Blue FP Open Option';
      reason = `${st.banRate.toFixed(0)}% ban — can leave open if you plan to First-Pick`;
    } else if (st.banRate >= 50) {
      category = 'must_ban';
      strategyTag = 'Meta Permaban';
      reason = `Massive ${st.banRate.toFixed(0)}% ban presence (${st.winRate.toFixed(1)}% WR)`;
    }

    const mapBanFit = mapVariant ? evaluateHeroMapFit(candidate, mapVariant) : null;
    const mapBanBoost = mapBanFit && mapBanFit.scoreDelta >= 1.5 ? Math.min(2, Math.round(mapBanFit.scoreDelta)) : 0;
    const finalPriorityScore = Math.min(99, priorityScore + mapBanBoost);

    return {
      hero: candidate,
      priorityScore: finalPriorityScore,
      category,
      strategyTag,
      reason:
        mapBanBoost >= 2 && mapBanFit?.badge && category === 'must_ban'
          ? `${reason} · ${mapBanFit.badge}`
          : reason,
      banRate: st.banRate,
      winRate: st.winRate,
    };
  });

  scored.sort((a, b) => b.priorityScore - a.priorityScore);
  return {
    bans: scored.slice(0, limit),
    blueFirstPickTip,
  };
}

/**
 * Backwards-compatible wrapper returning the Top Ban heroes list.
 */
export function getTopBanRecommendations(
  bannedIds: Set<string>,
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[],
  heroes: Hero[],
  bracket: RankBracket,
  limit = 5,
  banningSide: TeamSide = 'blue',
  playerProfile?: PlayerProfile | null
): Hero[] {
  return getSmartBanRecommendations({
    banningSide,
    bannedIds,
    blueSlots,
    redSlots,
    heroes,
    bracket,
    playerProfile,
    limit,
  }).bans.map((b) => b.hero);
}

/**
 * Computes a live 0:00 -> 18:00 Minute-by-Minute Win-Probability Curve for Blue vs Red
 * powered by Moonton's REAL GMS time-bucket win rates (`m6, m10, m14, m18`) blended with
 * hero power spikes and overall draft advantage.
 */
export function computeMatchPowerCurve(
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[],
  heroes: Hero[],
  overallBlueWinProb: number
): MatchPowerCurve {
  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const blueHeroes = blueSlots
    .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
    .filter((h): h is Hero => Boolean(h));
  const redHeroes = redSlots
    .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
    .filter((h): h is Hero => Boolean(h));

  const minutes: { m: number; label: string }[] = [
    { m: 0, label: '0:00' },
    { m: 2, label: '2:00 Turtle' },
    { m: 4, label: '4:00 Plates' },
    { m: 6, label: '6:00 Mid' },
    { m: 8, label: '8:00 Lord' },
    { m: 10, label: '10:00' },
    { m: 12, label: '12:00 Enh.' },
    { m: 14, label: '14:00' },
    { m: 16, label: '16:00' },
    { m: 18, label: '18:00 Evo' },
  ];

  const usesEmpiricalGms = [...blueHeroes, ...redHeroes].some((h) => Boolean(h.timeCurve));

  const heroStrengthAtMinute = (h: Hero, m: number): number => {
    // 1. Live Moonton GMS time-bucket interpolation (m6, m10, m14, m18)
    let empWr = 50;
    if (h.timeCurve) {
      const tc = h.timeCurve;
      if (m <= 6) empWr = tc.m6;
      else if (m <= 10) empWr = tc.m6 + ((tc.m10 - tc.m6) * (m - 6)) / 4;
      else if (m <= 14) empWr = tc.m10 + ((tc.m14 - tc.m10) * (m - 10)) / 4;
      else empWr = tc.m14 + ((tc.m18 - tc.m14) * Math.min(4, m - 14)) / 4;
    }

    // 2. Hero kit power spike curve (early -> mid -> late)
    const ps = h.powerSpikes;
    let kitScore = 75;
    if (m <= 6) {
      kitScore = ps.early + ((ps.mid - ps.early) * (m / 6)) * 0.35;
    } else if (m <= 12) {
      kitScore = ps.mid + ((ps.late - ps.mid) * ((m - 6) / 6)) * 0.45;
    } else {
      kitScore = ps.mid * 0.2 + ps.late * 0.8 + (m - 12) * 0.35 * ((ps.late - 75) / 25);
    }

    // Center kitScore around 50% scale (75 -> 50%, 95 -> 58%, 55 -> 42%)
    const kitWr = 50 + (kitScore - 75) * 0.42;
    return h.timeCurve ? empWr * 0.62 + kitWr * 0.38 : kitWr;
  };

  if (blueHeroes.length === 0 && redHeroes.length === 0) {
    return {
      points: minutes.map((x) => ({
        minute: x.m,
        blueWinPct: 50,
        redWinPct: 50,
        label: x.label,
      })),
      bluePeakMinute: 8,
      bluePeakPct: 50,
      redPeakMinute: 8,
      redPeakPct: 50,
      earlyBluePct: 50,
      midBluePct: 50,
      lateBluePct: 50,
      macroCallout: 'Draft heroes to unlock the live 0:00–18:00 Moonton power-spike win curve.',
      windowVerdict: 'balanced',
      usesEmpiricalGms: false,
    };
  }

  // Compute raw time-varying Blue edge relative to each team's average across the match
  const rawEdges = minutes.map(({ m }) => {
    const bAvg =
      blueHeroes.length > 0
        ? blueHeroes.reduce((s, h) => s + heroStrengthAtMinute(h, m), 0) / blueHeroes.length
        : 50;
    const rAvg =
      redHeroes.length > 0
        ? redHeroes.reduce((s, h) => s + heroStrengthAtMinute(h, m), 0) / redHeroes.length
        : 50;
    return bAvg - rAvg;
  });

  const meanEdge = rawEdges.reduce((a, b) => a + b, 0) / rawEdges.length;

  const points: MatchPowerCurvePoint[] = minutes.map(({ m, label }, idx) => {
    // Anchor the curve's mean right onto the draft's overallBlueWinProb, letting time-of-game shift smoothly around it!
    const timeShift = (rawEdges[idx] - meanEdge) * 1.45;
    const blueWinPct = Number(clamp(overallBlueWinProb + timeShift, 18, 82).toFixed(1));
    return {
      minute: m,
      blueWinPct,
      redWinPct: Number((100 - blueWinPct).toFixed(1)),
      label,
    };
  });

  const avgSlice = (arr: MatchPowerCurvePoint[]) =>
    Number((arr.reduce((s, p) => s + p.blueWinPct, 0) / arr.length).toFixed(1));

  const earlyBluePct = avgSlice(points.filter((p) => p.minute <= 6));
  const midBluePct = avgSlice(points.filter((p) => p.minute >= 6 && p.minute <= 12));
  const lateBluePct = avgSlice(points.filter((p) => p.minute >= 12));

  const bluePeak = points.reduce((best, p) => (p.blueWinPct > best.blueWinPct ? p : best), points[0]);
  const redPeak = points.reduce((best, p) => (p.redWinPct > best.redWinPct ? p : best), points[0]);

  const swingLateVsEarly = lateBluePct - earlyBluePct;
  let windowVerdict: MatchPowerCurve['windowVerdict'] = 'balanced';
  let macroCallout = '';

  if (swingLateVsEarly <= -4.5) {
    windowVerdict = 'early_snowball';
    macroCallout = `Blue peaks early at ${bluePeak.blueWinPct}% (${bluePeak.minute}:00), dropping to ${lateBluePct}% past 12:00 — force 2:00 Turtle + 8:00 Lord and close before 13:00! Red wins if they stall to late game (${redPeak.redWinPct}% at ${redPeak.minute}:00).`;
  } else if (swingLateVsEarly >= 4.5) {
    windowVerdict = 'late_scale';
    macroCallout = `Red spikes early (${(100 - earlyBluePct).toFixed(1)}% at 0–6m), while Blue outscales to ${lateBluePct}% past 12:00 — Blue should trade cross-map safely early & play for Enhanced/Evolved Lord!`;
  } else if (midBluePct >= earlyBluePct + 2 && midBluePct >= lateBluePct + 2) {
    windowVerdict = 'mid_spike';
    macroCallout = `Blue hits maximum power in Mid-Game (${midBluePct}% at 6–12m) — break Mid Outer Turret & force 8:00 First Lord fight before enemy hypercarries finish 5 items.`;
  } else {
    windowVerdict = 'balanced';
    const leader = overallBlueWinProb >= 51 ? 'Blue' : overallBlueWinProb <= 49 ? 'Red' : 'Neither side';
    macroCallout =
      leader === 'Neither side'
        ? `Even scaling curve (${earlyBluePct}% early → ${lateBluePct}% late) — vision control around 2:00 Turtle & 8:00 Lord decides the match.`
        : `${leader} holds a steady edge across all phases (Blue ${earlyBluePct}% early → ${midBluePct}% mid → ${lateBluePct}% late) — play disciplined objectives without coinflipping.`;
  }

  return {
    points,
    bluePeakMinute: bluePeak.minute,
    bluePeakPct: bluePeak.blueWinPct,
    redPeakMinute: redPeak.minute,
    redPeakPct: redPeak.redWinPct,
    earlyBluePct,
    midBluePct,
    lateBluePct,
    macroCallout,
    windowVerdict,
    usesEmpiricalGms,
  };
}
