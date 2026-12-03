import type {
  DraftSlot,
  EnemyLaneForecast,
  FlexLaneProbability,
  Hero,
  Lane,
  LaneMatchupPrediction,
  PredictedEnemyPick,
  RankBracket,
  TeamSide,
} from '../types/draft';
import { LANES } from '../data/metaLoader';
import {
  clamp,
  evaluateHeroMatchup,
  getHeroMetaScore,
  isTrapPick,
} from './draftCalculator';

/**
 * Softmax helper to turn raw preference logits into calibrated probabilities summing to 100%.
 */
function softmaxProbabilities(scores: number[], temperature = 10): number[] {
  if (scores.length === 0) return [];
  const maxVal = Math.max(...scores);
  const exps = scores.map((s) => Math.exp((s - maxVal) / temperature));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => Math.round((e / sum) * 1000) / 10);
}

/**
 * Predicts the probability distribution of the Enemy Team's upcoming picks
 * across every open enemy lane based on:
 *   1. Rank-bracket pick rate, ban priority & win rate
 *   2. Counter value against YOUR team's already-revealed heroes
 *   3. Synergy with ALREADY-PICKED enemy heroes & missing enemy comp pillars
 */
export function predictEnemyNextPicks(params: {
  allySide: TeamSide;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  bannedIds: Set<string>;
  heroes: Hero[];
  bracket: RankBracket;
  topPerLane?: number;
}): {
  openEnemyLanes: Lane[];
  laneForecasts: EnemyLaneForecast[];
  overallTopPredictions: PredictedEnemyPick[];
} {
  const {
    allySide,
    blueSlots,
    redSlots,
    bannedIds,
    heroes,
    bracket,
    topPerLane = 4,
  } = params;

  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const allySlots = allySide === 'blue' ? blueSlots : redSlots;
  const enemySlots = allySide === 'blue' ? redSlots : blueSlots;

  const takenIds = new Set<string>(bannedIds);
  for (const s of blueSlots) if (s.heroId) takenIds.add(s.heroId);
  for (const s of redSlots) if (s.heroId) takenIds.add(s.heroId);

  const revealedAllies = allySlots
    .filter((s) => Boolean(s.heroId))
    .map((s) => ({ lane: s.lane, hero: heroMap.get(s.heroId!)! }))
    .filter((x) => Boolean(x.hero));

  const revealedEnemies = enemySlots
    .filter((s) => Boolean(s.heroId))
    .map((s) => ({ lane: s.lane, hero: heroMap.get(s.heroId!)! }))
    .filter((x) => Boolean(x.hero));

  // Determine which lanes the enemy team still needs to fill
  const filledEnemyLanes = new Set(revealedEnemies.map((e) => e.lane));
  const openEnemyLanes = LANES.filter((l) => !filledEnemyLanes.has(l));

  // Check missing enemy pillars to predict comp-fixing behavior
  const enemyNeedsFrontline =
    revealedEnemies.length >= 1 &&
    !revealedEnemies.some((e) => e.hero.attributes.frontline >= 78);
  const enemyNeedsCC =
    revealedEnemies.length >= 1 &&
    !revealedEnemies.some((e) => e.hero.attributes.cc >= 76);
  const enemyPhysCount = revealedEnemies.filter(
    (e) => e.hero.damageType === 'Physical'
  ).length;
  const enemyNeedsMagic =
    enemyPhysCount >= 2 &&
    !revealedEnemies.some((e) => e.hero.damageType === 'Magic');

  const laneForecasts: EnemyLaneForecast[] = [];
  const allCandidatesForGlobal: {
    hero: Hero;
    lane: Lane;
    logit: number;
    counterThreatScore: number;
    reasons: string[];
  }[] = [];

  for (const lane of openEnemyLanes) {
    const lanePool = heroes.filter(
      (h) => !takenIds.has(h.id) && h.lanes.includes(lane)
    );

    const scored = lanePool.map((candidate) => {
      const st = candidate.stats[bracket];
      const meta = getHeroMetaScore(candidate, bracket, lane);
      // Popularity strongly drives real ranked pick likelihood!
      const popularityLogit =
        st.pickRate * 1.15 + st.banRate * 0.25 + (meta - 60) * 0.45;

      // Counter threat against your already-revealed picks
      let counterSum = 0;
      const countersHit: string[] = [];
      for (const ally of revealedAllies) {
        const edge = evaluateHeroMatchup(
          candidate,
          ally.hero,
          ally.lane === lane
        );
        counterSum += edge.delta;
        if (edge.delta >= 6.5) {
          countersHit.push(ally.hero.name);
        }
      }

      // Synergy with enemy team's already-picked heroes
      const synMatches = revealedEnemies
        .filter(
          (e) =>
            candidate.synergiesWith.includes(e.hero.id) ||
            e.hero.synergiesWith.includes(candidate.id)
        )
        .map((e) => e.hero.name);

      let needBoost = 0;
      let needReason: string | null = null;
      if (enemyNeedsFrontline && candidate.attributes.frontline >= 80) {
        needBoost += 6;
        needReason = 'Fills enemy Frontline gap';
      } else if (enemyNeedsCC && candidate.attributes.cc >= 80) {
        needBoost += 5.5;
        needReason = 'Fills enemy Hard CC gap';
      } else if (enemyNeedsMagic && candidate.damageType === 'Magic') {
        needBoost += 5;
        needReason = 'Adds Magic damage balance';
      }

      const primaryLaneBonus = candidate.lanes[0] === lane ? 4.5 : 0;
      const trapDampener = isTrapPick(candidate, bracket)
        ? bracket === 'pro_meta'
          ? -24
          : -5
        : 0;

      const logit =
        popularityLogit +
        counterSum * 0.85 +
        synMatches.length * 5.2 +
        needBoost +
        primaryLaneBonus +
        trapDampener;

      const counterThreatScore = clamp(Math.round(50 + counterSum * 2.2), 10, 99);

      const reasons: string[] = [];
      if (countersHit.length > 0) {
        reasons.push(`Counters your ${countersHit.slice(0, 2).join(', ')}`);
      }
      if (synMatches.length > 0) {
        reasons.push(`Pairs w/ ${synMatches[0]}`);
      }
      if (needReason) {
        reasons.push(needReason);
      }
      if (reasons.length < 2) {
        reasons.push(`${st.pickRate.toFixed(1)}% pick rate (${st.tier}-Tier)`);
      }

      return {
        hero: candidate,
        lane,
        logit,
        counterThreatScore,
        reasons: reasons.slice(0, 3),
      };
    });

    scored.sort((a, b) => b.logit - a.logit);
    const topSlice = scored.slice(0, Math.min(8, scored.length));
    const probs = softmaxProbabilities(
      topSlice.map((s) => s.logit),
      9.5
    );

    const candidates: PredictedEnemyPick[] = topSlice
      .slice(0, topPerLane)
      .map((item, idx) => ({
        hero: item.hero,
        probability: probs[idx] ?? 0,
        predictedLane: lane,
        counterThreatScore: item.counterThreatScore,
        reasons: item.reasons,
      }));

    laneForecasts.push({ lane, candidates });

    for (const item of topSlice.slice(0, 3)) {
      allCandidatesForGlobal.push(item);
    }
  }

  // Deduplicate global predictions (a flex hero may appear in 2 open lanes — keep strongest lane)
  const dedup = new Map<string, (typeof allCandidatesForGlobal)[number]>();
  for (const item of allCandidatesForGlobal) {
    const existing = dedup.get(item.hero.id);
    if (!existing || item.logit > existing.logit) {
      dedup.set(item.hero.id, item);
    }
  }

  const globalSorted = [...dedup.values()]
    .sort((a, b) => b.logit - a.logit)
    .slice(0, 8);
  const globalProbs = softmaxProbabilities(
    globalSorted.map((g) => g.logit),
    10.5
  );

  const overallTopPredictions: PredictedEnemyPick[] = globalSorted
    .slice(0, 6)
    .map((item, idx) => ({
      hero: item.hero,
      probability: globalProbs[idx] ?? 0,
      predictedLane: item.lane,
      counterThreatScore: item.counterThreatScore,
      reasons: item.reasons,
    }));

  return {
    openEnemyLanes,
    laneForecasts,
    overallTopPredictions,
  };
}

/**
 * Generates all permutations of an array (used for exact 5! = 120 optimal lane matching).
 */
function permutations<T>(arr: T[]): T[][] {
  if (arr.length <= 1) return [arr];
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const p of permutations(rest)) {
      out.push([arr[i], ...p]);
    }
  }
  return out;
}

const ALL_LANE_PERMS = permutations(LANES);

/**
 * Solves ambiguous flex-pick laning for a team using exact 5-lane assignment optimization
 * and outputs per-hero predicted lane + flex ambiguity probabilities.
 */
export function predictTeamLaning(
  slots: DraftSlot[],
  heroMap: Map<string, Hero>
): FlexLaneProbability[] {
  const drafted = slots
    .map((s) => ({
      slot: s,
      hero: s.heroId ? heroMap.get(s.heroId) ?? null : null,
    }))
    .filter((x): x is { slot: DraftSlot; hero: Hero } => x.hero !== null);

  if (drafted.length === 0) return [];

  // Score each hero-to-lane fit: primary lane = 30, secondary = 25.5, tertiary = 21, off-lane = 2
  const fitScore = (hero: Hero, lane: Lane, assigned: Lane): number => {
    const idx = hero.lanes.indexOf(lane);
    const base = idx === 0 ? 30 : idx === 1 ? 25.5 : idx >= 2 ? 21 : 2;
    const assignedHint = lane === assigned ? 1.5 : 0;
    return base + assignedHint;
  };

  // Evaluate all 120 assignments for the drafted heroes to compute exact posterior lane probabilities
  const assignmentScores: { perm: Lane[]; score: number }[] = [];
  for (const perm of ALL_LANE_PERMS) {
    let score = 0;
    for (let i = 0; i < drafted.length; i++) {
      score += fitScore(drafted[i].hero, perm[i], drafted[i].slot.lane);
    }
    assignmentScores.push({ perm, score });
  }

  const maxScore = Math.max(...assignmentScores.map((a) => a.score));
  const weights = assignmentScores.map((a) => Math.exp((a.score - maxScore) / 9.5));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  return drafted.map((entry, heroIdx) => {
    const laneTotals = new Map<Lane, number>();
    for (const l of LANES) laneTotals.set(l, 0);

    for (let pIdx = 0; pIdx < assignmentScores.length; pIdx++) {
      const assignedLane = assignmentScores[pIdx].perm[heroIdx];
      laneTotals.set(
        assignedLane,
        (laneTotals.get(assignedLane) ?? 0) + weights[pIdx]
      );
    }

    const ranked = [...laneTotals.entries()]
      .map(([lane, w]) => ({ lane, pct: Math.round((w / totalWeight) * 100) }))
      .sort((a, b) => b.pct - a.pct);

    const best = ranked[0];
    const second = ranked[1];
    const isAmbiguousFlex =
      entry.hero.lanes.length >= 2 && second && second.pct >= 18;

    return {
      heroId: entry.hero.id,
      heroName: entry.hero.name,
      assignedLane: entry.slot.lane,
      predictedLane: best.lane,
      confidence: best.pct,
      altLane: second && second.pct >= 10 ? second.lane : null,
      altConfidence: second ? second.pct : 0,
      isAmbiguousFlex,
    };
  });
}

/**
 * Evaluates all 5 lane matchups (EXP, Jungle, Mid, Gold, Roam) with exact
 * Lane Win Probability %, Push Priority, Kill Threat, and 0-5m tactical micro advice.
 */
export function predictAllLaneMatchups(
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[],
  heroMap: Map<string, Hero>,
  bracket: RankBracket
): LaneMatchupPrediction[] {
  const blueFlex = predictTeamLaning(blueSlots, heroMap);
  const redFlex = predictTeamLaning(redSlots, heroMap);

  const findHeroForLane = (
    slots: DraftSlot[],
    flex: FlexLaneProbability[],
    lane: Lane
  ): Hero | null => {
    // Prefer predicted optimal lane when all 5 are filled, otherwise fall back to slot lane
    const bySlot = slots.find((s) => s.lane === lane && s.heroId);
    if (bySlot?.heroId) return heroMap.get(bySlot.heroId) ?? null;
    const byPred = flex.find((f) => f.predictedLane === lane);
    return byPred ? heroMap.get(byPred.heroId) ?? null : null;
  };

  return LANES.map((lane) => {
    const blueHero = findHeroForLane(blueSlots, blueFlex, lane);
    const redHero = findHeroForLane(redSlots, redFlex, lane);

    if (!blueHero && !redHero) {
      return {
        lane,
        blueHero: null,
        redHero: null,
        blueLaneWinProb: 50,
        redLaneWinProb: 50,
        pushPriority: 'even',
        killThreat: 'Low',
        summary: `Open ${lane} matchup — draft heroes to forecast laning priority.`,
        earlyTip: `Control wave 1–2 and track enemy Roam pathing.`,
      };
    }

    if (blueHero && !redHero) {
      return {
        lane,
        blueHero,
        redHero: null,
        blueLaneWinProb: 60,
        redLaneWinProb: 40,
        pushPriority: 'blue',
        killThreat: blueHero.attributes.burst >= 82 ? 'High' : 'Medium',
        summary: `Blue locked ${blueHero.name} (${blueHero.powerSpikes.early}/100 early spike).`,
        earlyTip: `Watch for enemy counter-picks: ${blueHero.weakAgainst
          .map((id) => heroMap.get(id)?.name)
          .filter(Boolean)
          .slice(0, 2)
          .join(', ') || 'sustain lane bullies'}.`,
      };
    }

    if (!blueHero && redHero) {
      return {
        lane,
        blueHero: null,
        redHero,
        blueLaneWinProb: 40,
        redLaneWinProb: 60,
        pushPriority: 'red',
        killThreat: redHero.attributes.burst >= 82 ? 'High' : 'Medium',
        summary: `Red locked ${redHero.name} (${redHero.powerSpikes.early}/100 early spike).`,
        earlyTip: `Best Blue lane answers: ${redHero.weakAgainst
          .map((id) => heroMap.get(id)?.name)
          .filter(Boolean)
          .slice(0, 2)
          .join(', ') || 'strong early clear'}.`,
      };
    }

    const b = blueHero!;
    const r = redHero!;
    const matchup = evaluateHeroMatchup(b, r, true);
    const earlyDiff = (b.powerSpikes.early - r.powerSpikes.early) * 0.25;
    const sustainDiff = (b.attributes.sustain - r.attributes.sustain) * 0.12;
    const metaDiff =
      (getHeroMetaScore(b, bracket, lane) - getHeroMetaScore(r, bracket, lane)) * 0.18;

    const totalDelta = matchup.delta * 1.15 + earlyDiff + sustainDiff + metaDiff;
    const blueLaneWinProb = Math.round(
      clamp(100 / (1 + Math.exp(-0.075 * totalDelta)), 22, 78)
    );
    const redLaneWinProb = 100 - blueLaneWinProb;

    const bWave = b.powerSpikes.early * 0.55 + b.attributes.sustainedDps * 0.45;
    const rWave = r.powerSpikes.early * 0.55 + r.attributes.sustainedDps * 0.45;
    const pushPriority: TeamSide | 'even' =
      Math.abs(bWave - rWave) < 5 ? 'even' : bWave > rWave ? 'blue' : 'red';

    const maxBurst = Math.max(b.attributes.burst, r.attributes.burst);
    const maxCC = Math.max(b.attributes.cc, r.attributes.cc);
    const killThreat: 'High' | 'Medium' | 'Low' =
      maxBurst >= 86 || (maxBurst >= 76 && maxCC >= 76)
        ? 'High'
        : maxBurst >= 68
          ? 'Medium'
          : 'Low';

    let summary = '';
    let earlyTip = '';
    if (blueLaneWinProb >= 56) {
      summary = `${b.name} holds a ${blueLaneWinProb}% laning advantage over ${r.name} (${matchup.reason.toLowerCase()}).`;
      earlyTip =
        lane === 'Jungle'
          ? `${b.name} should contest Lithowanderer at 0:45 and force the 2:00 Turtle fight.`
          : `${b.name} can shove wave 2 first to rotate into river vision before ${r.name} can follow.`;
    } else if (redLaneWinProb >= 56) {
      summary = `${r.name} pressures ${b.name} (${redLaneWinProb}% edge — ${matchup.reason.toLowerCase()}).`;
      earlyTip =
        lane === 'Jungle'
          ? `${b.name} should start opposite buff from ${r.name} and trade cross-map Gold ganks.`
          : `${b.name} should freeze near outer turret, concede risky Lv.2 trades, and wait for Mid/Roam cover.`;
    } else {
      summary = `Even skill matchup between ${b.name} and ${r.name} (${blueLaneWinProb}% vs ${redLaneWinProb}%).`;
      earlyTip = `First side to reach Level 4 with Roam river vision secures priority for the 2:00 Turtle.`;
    }

    return {
      lane,
      blueHero: b,
      redHero: r,
      blueLaneWinProb,
      redLaneWinProb,
      pushPriority,
      killThreat,
      summary,
      earlyTip,
    };
  });
}
