import type {
  DraftAnalysisResult,
  DraftSlot,
  Hero,
  Lane,
  PairwiseMatchup,
  PickRecommendation,
  RankBracket,
  TeamPillars,
  TeamSide,
  TeamWarning,
  Tier,
} from '../types/draft';

const TIER_BASE_SCORE: Record<Tier, number> = {
  SS: 94,
  S: 85,
  A: 74,
  B: 63,
  Trap: 42,
};

const WEIGHT_META = 0.4;
const WEIGHT_COUNTER = 0.3;
const WEIGHT_COMP = 0.3;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function isTrapPick(hero: Hero, bracket: RankBracket): boolean {
  const s = hero.stats[bracket];
  return s.winRate < 46.0 || s.tier === 'Trap';
}

/**
 * Evaluates a single hero's normalized Base Meta Strength (0-100)
 * in the selected rank bracket, accounting for win rate, tier, draft presence,
 * and whether the hero is assigned to a viable lane.
 */
export function getHeroMetaScore(
  hero: Hero,
  bracket: RankBracket,
  assignedLane?: Lane
): number {
  const stats = hero.stats[bracket];
  // Win rate mapped so 50% = 70, 55% = 95, 45% = 45, 41% = 25
  const wrScore = clamp(70 + (stats.winRate - 50) * 5.0, 20, 100);
  const tierScore = TIER_BASE_SCORE[stats.tier];
  // Presence bonus rewards contested meta staples without over-valuing trap picks
  const presenceBonus =
    stats.winRate >= 48
      ? clamp((stats.banRate * 0.55 + stats.pickRate * 0.45) * 0.14, 0, 8)
      : -4;

  let combined = wrScore * 0.58 + tierScore * 0.42 + presenceBonus;

  if (assignedLane && !hero.lanes.includes(assignedLane)) {
    // Realistic off-lane penalty
    combined -= 11;
  } else if (assignedLane && hero.lanes[0] === assignedLane) {
    // Slight primary-lane comfort edge
    combined += 1.5;
  }

  return clamp(Math.round(combined * 10) / 10, 15, 100);
}

interface PairwiseEdge {
  delta: number; // positive favors heroA (Blue), negative favors heroB (Red)
  reason: string;
}

/**
 * Deterministic pairwise matchup evaluator between Hero A and Hero B.
 * Combines explicit counter lists with systemic MLBB archetype/trait interactions
 * and applies a lane-opponent multiplier when they directly face off.
 */
export function evaluateHeroMatchup(
  heroA: Hero,
  heroB: Hero,
  sameLane: boolean
): PairwiseEdge {
  let delta = 0;
  const reasonsA: string[] = [];
  const reasonsB: string[] = [];

  const aStrongVsB = heroA.strongAgainst.includes(heroB.id);
  const bWeakVsA = heroB.weakAgainst.includes(heroA.id);
  const bStrongVsA = heroB.strongAgainst.includes(heroA.id);
  const aWeakVsB = heroA.weakAgainst.includes(heroB.id);

  if (aStrongVsB && bWeakVsA) {
    delta += 14;
    reasonsA.push('Hard direct counter');
  } else if (aStrongVsB || bWeakVsA) {
    delta += 9;
    reasonsA.push('Direct kit counter');
  }

  if (bStrongVsA && aWeakVsB) {
    delta -= 14;
    reasonsB.push('Hard direct counter');
  } else if (bStrongVsA || aWeakVsB) {
    delta -= 9;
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

  if (sameLane && delta !== 0) {
    delta *= 1.25;
  }

  const winningReasons = delta >= 0 ? reasonsA : reasonsB;
  const primaryReason =
    winningReasons[0] ?? (sameLane ? 'Favorable lane pressure' : 'Kit matchup advantage');

  return {
    delta: Math.round(delta * 10) / 10,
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
  // Reward strong curve average + coherent win peak, penalize gaping weaknesses (<58 floor)
  let tempoScaling = curveAvg * 0.72 + peakPhase * 0.28 - Math.max(0, 62 - minPhase) * 0.55;
  tempoScaling = clamp(Math.round(tempoScaling), 20, 100);

  // Intra-team explicit synergy pairs
  let synergyPairs = 0;
  for (let i = 0; i < heroes.length; i++) {
    for (let j = i + 1; j < heroes.length; j++) {
      if (
        heroes[i].synergiesWith.includes(heroes[j].id) ||
        heroes[j].synergiesWith.includes(heroes[i].id)
      ) {
        synergyPairs += 1;
      }
    }
  }
  const synergyBonus = clamp(synergyPairs * 2.6, 0, 12);

  // Duplicate lane role check (e.g., drafting two pure Roams or zero Gold carry)
  const lanesPicked = drafted.map((d) => d.slot.lane);
  const uniqueLanes = new Set(lanesPicked).size;
  const lanePenalty = uniqueLanes < drafted.length ? (drafted.length - uniqueLanes) * 5 : 0;

  const rawPillarAvg =
    frontlineSustain * 0.22 +
    hardCC * 0.22 +
    dpsBalance * 0.2 +
    damageSplit * 0.18 +
    tempoScaling * 0.18;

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
  bracket: RankBracket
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

  // 3. Team Composition & Synergy Score (30% weight)
  const blueComp = evaluateTeamComposition(blueSlots, heroMap);
  const redComp = evaluateTeamComposition(redSlots, heroMap);

  const compScoreBlue = blueComp.compositeScore;
  const compScoreRed = redComp.compositeScore;

  // Compute weighted component deltas (Blue - Red)
  const metaDiff = metaScoreBlue - metaScoreRed;
  const counterDiff = counterScoreBlue - counterScoreRed;
  const compDiff = compScoreBlue - compScoreRed;

  const rawAdvantage =
    WEIGHT_META * metaDiff + WEIGHT_COUNTER * counterDiff + WEIGHT_COMP * compDiff;

  // Smooth confidence scaling based on how many heroes are drafted on both sides
  const totalDrafted = blueDrafted.length + redDrafted.length;
  const balancedDraftFactor =
    Math.min(blueDrafted.length, redDrafted.length) > 0
      ? 0.45 + 0.55 * (totalDrafted / 10)
      : totalDrafted > 0
        ? 0.25 + 0.2 * (totalDrafted / 5)
        : 0;

  const effectiveAdvantage = rawAdvantage * balancedDraftFactor;

  // Logistic calibration: k = 0.052 produces realistic MLBB broadcast probabilities
  // (+6 diff -> ~57.7%, +15 diff -> ~68.6%, +28 diff -> ~81.1%)
  const sigmoid = 1 / (1 + Math.exp(-0.052 * effectiveAdvantage));
  const blueWinProb =
    totalDrafted === 0
      ? 50.0
      : Math.round(clamp(sigmoid * 100, 6, 94) * 10) / 10;
  const redWinProb = Math.round((100 - blueWinProb) * 10) / 10;

  // Translate weighted deltas into approximate percentage-point impact for HUD telemetry
  const totalProbShift = blueWinProb - 50;
  const absWeightedSum =
    Math.abs(WEIGHT_META * metaDiff) +
    Math.abs(WEIGHT_COUNTER * counterDiff) +
    Math.abs(WEIGHT_COMP * compDiff);

  const scaleToProbPoints = (weightedComponent: number): number => {
    if (totalDrafted === 0 || absWeightedSum < 0.01) return 0;
    const share = weightedComponent / absWeightedSum;
    return Math.round(share * Math.abs(totalProbShift) * 10) / 10;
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
      metaDeltaWeighted: scaleToProbPoints(WEIGHT_META * metaDiff),
      counterScoreBlue,
      counterScoreRed,
      counterDeltaWeighted: scaleToProbPoints(WEIGHT_COUNTER * counterDiff),
      compScoreBlue,
      compScoreRed,
      compDeltaWeighted: scaleToProbPoints(WEIGHT_COMP * compDiff),
    },
    bluePillars: blueComp.pillars,
    redPillars: redComp.pillars,
    keyMatchups: keyMatchups.slice(0, 6),
    blueWarnings,
    redWarnings,
    blueDamageMix: blueComp.damageMix,
    redDamageMix: redComp.damageMix,
  };
}

/**
 * Smart Pick & Counter Recommendation Engine.
 * Evaluates every available hero for a specific empty slot based on:
 *   (a) Patch Meta Strength & Lane Fit
 *   (b) Direct Counter Value against already-picked Enemy Heroes
 *   (c) Missing Team Needs & Teammate Synergies
 */
export function getTopRecommendations(
  targetSide: TeamSide,
  targetSlotIndex: number,
  targetLane: Lane,
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[],
  bannedIds: Set<string>,
  heroes: Hero[],
  bracket: RankBracket,
  limit = 5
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

  const baselineComp = evaluateTeamComposition(allySlots, heroMap);
  const needsFrontline =
    allyHeroes.length >= 1 &&
    !allyHeroes.some((h) => h.attributes.frontline >= 78);
  const needsCC =
    allyHeroes.length >= 1 && !allyHeroes.some((h) => h.attributes.cc >= 76);
  const physCount = allyHeroes.filter((h) => h.damageType === 'Physical').length;
  const magicCount = allyHeroes.filter((h) => h.damageType === 'Magic').length;
  const needsMagic = physCount >= 2 && magicCount === 0;
  const needsPhysical = magicCount >= 2 && physCount === 0;

  const scored: PickRecommendation[] = [];

  for (const candidate of heroes) {
    if (takenIds.has(candidate.id)) continue;
    // Recommend viable heroes for the selected lane
    if (!candidate.lanes.includes(targetLane)) continue;

    const trap = isTrapPick(candidate, bracket);
    const metaScore = getHeroMetaScore(candidate, bracket, targetLane);

    // Counter value against enemy picks
    let rawCounter = 0;
    const countersMatched: string[] = [];
    for (const enemy of enemyDrafted) {
      const edge = evaluateHeroMatchup(
        candidate,
        enemy.hero,
        enemy.lane === targetLane
      );
      rawCounter += edge.delta;
      if (edge.delta >= 7) {
        countersMatched.push(enemy.hero.name);
      }
    }
    const counterScore = clamp(Math.round(50 + rawCounter * 2.2), 10, 100);

    // Team need & synergy improvement simulation
    const simulatedSlots = allySlots.map((s) =>
      s.slotIndex === targetSlotIndex ? { ...s, heroId: candidate.id } : s
    );
    const simComp = evaluateTeamComposition(simulatedSlots, heroMap);
    const compGain = simComp.compositeScore - baselineComp.compositeScore;

    const allySynergies = allyHeroes
      .filter(
        (ally) =>
          candidate.synergiesWith.includes(ally.id) ||
          ally.synergiesWith.includes(candidate.id)
      )
      .map((a) => a.name);

    let gapBonus = 0;
    let fillsGap: string | null = null;
    if (needsFrontline && candidate.attributes.frontline >= 80) {
      gapBonus += 12;
      fillsGap = 'Adds Frontline Tank';
    } else if (needsCC && candidate.attributes.cc >= 80) {
      gapBonus += 11;
      fillsGap = 'Fixes Missing Hard CC';
    } else if (needsMagic && candidate.damageType === 'Magic') {
      gapBonus += 10;
      fillsGap = 'Balances Magic Damage';
    } else if (needsPhysical && candidate.damageType === 'Physical') {
      gapBonus += 10;
      fillsGap = 'Balances Physical Damage';
    }

    const synergyScore = clamp(
      Math.round(55 + compGain * 1.4 + allySynergies.length * 9 + gapBonus),
      15,
      100
    );

    // Weighted total recommendation score (penalize traps so they don't top suggestions)
    const trapPenalty = trap ? 28 : 0;
    const totalScore = clamp(
      Math.round(
        metaScore * 0.44 + counterScore * 0.3 + synergyScore * 0.26 - trapPenalty
      ),
      1,
      99
    );

    const reasons: string[] = [];
    if (countersMatched.length > 0) {
      reasons.push(`Counters ${countersMatched.slice(0, 2).join(', ')}`);
    }
    if (fillsGap) {
      reasons.push(fillsGap);
    }
    if (allySynergies.length > 0) {
      reasons.push(`Synergy w/ ${allySynergies.slice(0, 2).join(', ')}`);
    }
    const tier = candidate.stats[bracket].tier;
    if (tier === 'SS' || tier === 'S') {
      reasons.push(`${tier}-Tier (${candidate.stats[bracket].winRate.toFixed(1)}% WR)`);
    }
    if (reasons.length === 0) {
      reasons.push(`Solid ${targetLane} fit`);
    }

    scored.push({
      hero: candidate,
      totalScore,
      metaScore: Math.round(metaScore),
      counterScore,
      synergyScore,
      isTrap: trap,
      reasons: reasons.slice(0, 3),
      countersMatched,
      fillsGap,
    });
  }

  scored.sort((a, b) => b.totalScore - a.totalScore);
  return scored.slice(0, limit);
}

/**
 * Recommends high-priority bans when a Ban slot is active.
 */
export function getTopBanRecommendations(
  bannedIds: Set<string>,
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[],
  heroes: Hero[],
  bracket: RankBracket,
  limit = 5
): Hero[] {
  const taken = new Set<string>(bannedIds);
  for (const s of blueSlots) if (s.heroId) taken.add(s.heroId);
  for (const s of redSlots) if (s.heroId) taken.add(s.heroId);

  return [...heroes]
    .filter((h) => !taken.has(h.id))
    .sort((a, b) => {
      const sa = a.stats[bracket];
      const sb = b.stats[bracket];
      const scoreA = sa.banRate * 1.15 + (sa.winRate - 50) * 3.5;
      const scoreB = sb.banRate * 1.15 + (sb.winRate - 50) * 3.5;
      return scoreB - scoreA;
    })
    .slice(0, limit);
}
