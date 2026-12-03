import type {
  DeepCoachLaneNote,
  DeepCoachResponse,
  DraftAnalysisResult,
  DraftSlot,
  Hero,
  Lane,
  LineupArchetype,
  PowerPhaseComparison,
  RankBracket,
  TacticalBullet,
  TacticalReportData,
  TeamSide,
} from '../types/draft';
import { evaluateHeroMatchup, getHeroMetaScore, isTrapPick } from './draftCalculator';
import { LANES } from '../data/metaLoader';

function getDraftedHeroes(slots: DraftSlot[], heroMap: Map<string, Hero>): Hero[] {
  return slots
    .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
    .filter((h): h is Hero => h !== null);
}

/**
 * Automatically classifies a drafted team into a distinct MLBB competitive archetype.
 */
export function classifyLineupArchetype(
  slots: DraftSlot[],
  heroMap: Map<string, Hero>
): LineupArchetype {
  const heroes = getDraftedHeroes(slots, heroMap);

  if (heroes.length < 2) {
    return {
      name: 'Draft In Progress',
      shortLabel: 'Pending',
      description: 'Draft at least 2 heroes to detect team identity and macro win conditions.',
      signatureTraits: ['Awaiting Picks'],
      accent: '#64748B',
    };
  }

  const countTag = (tag: Hero['tags'][number]) =>
    heroes.filter((h) => h.tags.includes(tag)).length;
  const avg = (fn: (h: Hero) => number) =>
    heroes.reduce((sum, h) => sum + fn(h), 0) / heroes.length;

  const avgEarly = avg((h) => h.powerSpikes.early);
  const avgLate = avg((h) => h.powerSpikes.late);
  const avgCC = avg((h) => h.attributes.cc);
  const avgFrontline = avg((h) => h.attributes.frontline);
  const avgSustain = avg((h) => h.attributes.sustain);
  const avgMobility = avg((h) => h.attributes.mobility);
  const avgBurst = avg((h) => h.attributes.burst);

  const scores: { archetype: LineupArchetype; score: number }[] = [
    {
      score:
        countTag('Wombo-Combo') * 22 +
        countTag('Hard-Engage') * 16 +
        (avgCC >= 60 ? 22 : 0) +
        (avgFrontline >= 55 ? 10 : 0),
      archetype: {
        name: '5v5 Teamfight & Wombo-Combo',
        shortLabel: '5v5 Wombo-Combo',
        description:
          'Built to force grouped Turtle and Lord engagements using layered AoE crowd control and chained burst ultimates.',
        signatureTraits: ['AoE Lockdown', 'Objective Contests', 'Chained Ultimates'],
        accent: '#00E5FF',
      },
    },
    {
      score:
        countTag('Pick-Off') * 20 +
        countTag('Backline-Dive') * 18 +
        (avgEarly >= 80 ? 24 : 0) +
        (avgBurst >= 74 ? 14 : 0) +
        (avgMobility >= 70 ? 12 : 0),
      archetype: {
        name: 'Early Snowball & Pick-Off Comp',
        shortLabel: 'Snowball Pick-Off',
        description:
          'Thrives on rapid Level-4 rotations, bush traps, jungle invades, and isolating carries before they hit core items.',
        signatureTraits: ['Early Tempo', 'Jungle Invades', 'Burst Isolation'],
        accent: '#FF2A5F',
      },
    },
    {
      score:
        countTag('Hypercarry') * 22 +
        (countTag('Healer') + countTag('Cleanse') + countTag('Shield-Sustain')) * 16 +
        (avgLate >= 82 ? 26 : 0) +
        (avgFrontline >= 52 ? 12 : 0),
      archetype: {
        name: 'Protect-the-Hypercarry Late Scale',
        shortLabel: 'Late Hypercarry',
        description:
          'Prioritizes safe farming through early minutes to unlock an unstoppable late-game carry backed by peel and sustain.',
        signatureTraits: ['2+ Item Spike', 'Front-to-Back Peel', 'Late-Game Insurance'],
        accent: '#F5B700',
      },
    },
    {
      score:
        countTag('Split-Push') * 26 +
        countTag('Objective-Secure') * 15 +
        countTag('High-Mobility') * 14 +
        (avgMobility >= 72 ? 18 : 0),
      archetype: {
        name: 'Split-Push & Objective Control',
        shortLabel: 'Split & Macro',
        description:
          'Stretches enemy rotations across both sidelanes, trading turrets and securing uncontested Turtles/Lords via superior mobility.',
        signatureTraits: ['1-3-1 Lane Pressure', 'Fast Objectives', 'Cross-Map Mobility'],
        accent: '#10B981',
      },
    },
    {
      score:
        countTag('Global-Macro') * 32 +
        countTag('Pick-Off') * 14 +
        (avgMobility >= 66 ? 12 : 0),
      archetype: {
        name: 'Global Collapse & Macro Comp',
        shortLabel: 'Global Collapse',
        description:
          'Creates instant numerical advantages (4v2 / 5v3) anywhere on the map using teleports, portals, or global ultimates.',
        signatureTraits: ['Instant Numbers Edge', 'Cross-Map Ganks', 'Wave Manipulation'],
        accent: '#A855F7',
      },
    },
    {
      score:
        countTag('Poke-Zone') * 25 +
        countTag('Objective-Secure') * 12 +
        (avgFrontline >= 48 ? 10 : 0),
      archetype: {
        name: 'Poke, Siege & Zone Control',
        shortLabel: 'Poke & Siege',
        description:
          'Chunks enemy health bars from long range before objectives spawn, forcing disengages and free turret sieges.',
        signatureTraits: ['Long-Range Chip', 'Lord Pit Zoning', 'High-Ground Siege'],
        accent: '#38BDF8',
      },
    },
    {
      score:
        (avgFrontline >= 62 ? 28 : 0) +
        (avgSustain >= 64 ? 26 : 0) +
        countTag('Shield-Sustain') * 16 +
        countTag('Tank-Shredder') * 12,
      archetype: {
        name: 'Front-to-Back Sustain Brawl',
        shortLabel: 'Sustain Brawl',
        description:
          'Outlasts opponents in extended river skirmishes through high durability, healing/shields, and relentless DPS.',
        signatureTraits: ['Extended Skirmishes', 'High Durability', 'River Dominance'],
        accent: '#14B8A6',
      },
    },
  ];

  scores.sort((a, b) => b.score - a.score);
  return scores[0].archetype;
}

/**
 * Computes Early (0-6m), Mid (6-12m), and Late (12+m) power spike comparisons.
 */
export function computePowerTimeline(
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[],
  heroMap: Map<string, Hero>
): PowerPhaseComparison[] {
  const blueHeroes = getDraftedHeroes(blueSlots, heroMap);
  const redHeroes = getDraftedHeroes(redSlots, heroMap);

  const avgPhase = (list: Hero[], phase: 'early' | 'mid' | 'late') => {
    if (list.length === 0) return 50;
    return Math.round(
      list.reduce((sum, h) => sum + h.powerSpikes[phase], 0) / list.length
    );
  };

  const phases: {
    phase: 'early' | 'mid' | 'late';
    label: string;
    timeWindow: string;
    context: string;
  }[] = [
    {
      phase: 'early',
      label: 'Early Game',
      timeWindow: '0–6 mins',
      context: 'Laning, Lv.4 skirmishes & 1st/2nd Turtle',
    },
    {
      phase: 'mid',
      label: 'Mid Game',
      timeWindow: '6–12 mins',
      context: '2-item spikes, outer turrets & 1st Lord',
    },
    {
      phase: 'late',
      label: 'Late Game',
      timeWindow: '12+ mins',
      context: 'Full-build 5v5 & Evolved Lord siege',
    },
  ];

  return phases.map(({ phase, label, timeWindow, context }) => {
    const blueScore = avgPhase(blueHeroes, phase);
    const redScore = avgPhase(redHeroes, phase);
    const delta = blueScore - redScore;
    const leader: TeamSide | 'even' =
      Math.abs(delta) < 3 ? 'even' : delta > 0 ? 'blue' : 'red';

    let note = context;
    if (blueHeroes.length > 0 && redHeroes.length > 0) {
      if (leader === 'blue') {
        note = `Blue holds +${delta} tempo edge — ${context}`;
      } else if (leader === 'red') {
        note = `Red holds +${Math.abs(delta)} tempo edge — ${context}`;
      } else {
        note = `Even power curve — execution decides ${context.toLowerCase()}`;
      }
    }

    return {
      phase,
      label,
      timeWindow,
      blueScore,
      redScore,
      delta,
      leader,
      note,
    };
  });
}

function findPrimaryThreat(
  enemySlots: DraftSlot[],
  allySlots: DraftSlot[],
  heroMap: Map<string, Hero>,
  bracket: RankBracket
): { hero: Hero; lane: Lane; threatScore: number; reason: string } | null {
  const enemyDrafted = enemySlots
    .map((s) => ({ lane: s.lane, hero: s.heroId ? heroMap.get(s.heroId) ?? null : null }))
    .filter((x): x is { lane: Lane; hero: Hero } => x.hero !== null);

  if (enemyDrafted.length === 0) return null;

  const allyHeroes = getDraftedHeroes(allySlots, heroMap);

  let best: { hero: Hero; lane: Lane; threatScore: number; reason: string } | null = null;

  for (const enemy of enemyDrafted) {
    const meta = getHeroMetaScore(enemy.hero, bracket, enemy.lane);
    let matchupScore = 0;
    const counteredAllies: string[] = [];

    for (const ally of allyHeroes) {
      const edge = evaluateHeroMatchup(enemy.hero, ally, false);
      matchupScore += edge.delta;
      if (edge.delta >= 7) counteredAllies.push(ally.name);
    }

    const carryWeight =
      (enemy.hero.attributes.burst + enemy.hero.attributes.sustainedDps) * 0.14 +
      enemy.hero.attributes.cc * 0.08;
    const threatScore = meta * 0.55 + matchupScore * 1.4 + carryWeight;

    let reason = `High ${bracket === 'pro_meta' ? 'pro-tier' : 'meta'} priority (${enemy.hero.stats[bracket].winRate.toFixed(1)}% WR)`;
    if (counteredAllies.length > 0) {
      reason = `Directly threatens ${counteredAllies.slice(0, 2).join(' & ')} while bringing ${enemy.hero.tags[0]?.replace('-', ' ') ?? 'high carry output'}`;
    } else if (enemy.hero.tags.includes('Hypercarry')) {
      reason = `Primary late-game hypercarry (${enemy.hero.powerSpikes.late}/100 late spike) who takes over past 12 mins`;
    } else if (enemy.hero.attributes.cc >= 88) {
      reason = `Primary teamfight engager (${enemy.hero.attributes.cc}/100 CC) enabling enemy wombo-combos`;
    }

    if (!best || threatScore > best.threatScore) {
      best = { hero: enemy.hero, lane: enemy.lane, threatScore, reason };
    }
  }

  return best;
}

/**
 * Generates the "Why They Are Winning" Tactical Breakdown Report.
 */
export function generateTacticalReport(
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[],
  heroes: Hero[],
  analysis: DraftAnalysisResult,
  bracket: RankBracket
): TacticalReportData {
  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const blueArchetype = classifyLineupArchetype(blueSlots, heroMap);
  const redArchetype = classifyLineupArchetype(redSlots, heroMap);
  const powerTimeline = computePowerTimeline(blueSlots, redSlots, heroMap);

  const blueHeroes = getDraftedHeroes(blueSlots, heroMap);
  const redHeroes = getDraftedHeroes(redSlots, heroMap);

  if (blueHeroes.length === 0 && redHeroes.length === 0) {
    return {
      blueArchetype,
      redArchetype,
      powerTimeline,
      headline: 'Awaiting Draft Picks',
      summary:
        'Select heroes on the Blue or Red side — or click "Quick Test / Auto-Fill Meta" — to unlock live win-condition analysis, power spikes, and counterplay coaching.',
      tactics: [
        {
          category: 'win_condition',
          title: 'Win Condition Engine Ready',
          body: 'Once heroes are locked in, DraftSense evaluates power spikes, Turtle/Lord control, and item windows to map out the exact closing path.',
        },
        {
          category: 'key_threat',
          title: 'Threat & Target Priority',
          body: 'Automatically flags the highest-threat enemy carry or engager along with optimal defensive itemization (Dominance Ice, Athena’s Shield, Winter Crown).',
        },
        {
          category: 'execution',
          title: 'Draft Counterplay & Pivot',
          body: 'Detects composition blind spots such as missing Hard CC, single-damage-type drafts, and Trap Picks under 46% win rate.',
        },
      ],
    };
  }

  const favored: TeamSide = analysis.favoredSide === 'red' ? 'red' : 'blue';
  const underdog: TeamSide = favored === 'blue' ? 'red' : 'blue';
  const favoredLabel = favored === 'blue' ? 'Blue Team' : 'Red Team';
  const underdogLabel = underdog === 'blue' ? 'Blue Team' : 'Red Team';
  const favoredArchetype = favored === 'blue' ? blueArchetype : redArchetype;
  const favoredSlots = favored === 'blue' ? blueSlots : redSlots;
  const underdogSlots = favored === 'blue' ? redSlots : blueSlots;
  const favoredHeroes = favored === 'blue' ? blueHeroes : redHeroes;
  const underdogHeroes = favored === 'blue' ? redHeroes : blueHeroes;

  // Identify primary driver of lead
  const drivers = [
    {
      label: 'meta hero strength',
      val: Math.abs(analysis.components.metaDeltaWeighted),
    },
    {
      label: 'direct counter-matchups',
      val: Math.abs(analysis.components.counterDeltaWeighted),
    },
    {
      label: 'team composition & 5-pillar synergy',
      val: Math.abs(analysis.components.compDeltaWeighted),
    },
  ].sort((a, b) => b.val - a.val);

  const headline =
    analysis.favoredSide === 'even'
      ? `Dead-Even Draft (${analysis.blueWinProb.toFixed(1)}% vs ${analysis.redWinProb.toFixed(1)}%) — Execution Decides`
      : `${favoredLabel} Favored (${(favored === 'blue'
          ? analysis.blueWinProb
          : analysis.redWinProb
        ).toFixed(1)}%) via ${drivers[0].label}`;

  const summary =
    analysis.favoredSide === 'even'
      ? `Both lineups trade advantages cleanly. Blue runs a ${blueArchetype.shortLabel} shell against Red's ${redArchetype.shortLabel} setup — objective timing and target selection will decide the match.`
      : `${favoredLabel}'s ${favoredArchetype.name} holds the superior draft profile, led by ${drivers[0].label} and ${drivers[1].label}.`;

  // Bullet 1: Concrete Win Condition
  const strongestPhase = [...powerTimeline].sort((a, b) => {
    const aLead = favored === 'blue' ? a.delta : -a.delta;
    const bLead = favored === 'blue' ? b.delta : -b.delta;
    return bLead - aLead;
  })[0];

  const favoredCarry = [...favoredHeroes].sort(
    (a, b) =>
      b.attributes.sustainedDps + b.attributes.burst - (a.attributes.sustainedDps + a.attributes.burst)
  )[0];
  const favoredEngager = [...favoredHeroes].sort(
    (a, b) => b.attributes.cc + b.attributes.frontline - (a.attributes.cc + a.attributes.frontline)
  )[0];
  const underdogGold = underdogSlots.find((s) => s.lane === 'Gold' && s.heroId);
  const underdogGoldHero = underdogGold?.heroId ? heroMap.get(underdogGold.heroId) : null;

  let winCondBody = '';
  if (strongestPhase.phase === 'early') {
    winCondBody = `${favoredLabel} peaks in Early Game (${strongestPhase.timeWindow}). Force aggressive 4v4 Turtle contests and invade opposite-side buffs${
      favoredEngager ? ` behind ${favoredEngager.name}` : ''
    } before ${
      underdogGoldHero ? `enemy ${underdogGoldHero.name}` : `${underdogLabel}'s carries`
    } complete 2 core items. Convert early kills into outer Gold/Mid plating to choke map vision.`;
  } else if (strongestPhase.phase === 'late') {
    winCondBody = `${favoredLabel} outscales heavily past 12 minutes (${strongestPhase.timeWindow}). Trade 1st Turtle for cross-map Gold plates, keep ${
      favoredCarry ? favoredCarry.name : 'your primary hypercarry'
    } farming safely, and force front-to-back 5v5 Lord fights once core penetration & defensive items come online.`;
  } else {
    winCondBody = `${favoredLabel} dominates the Mid-Game transition (6–12 mins). Group around ${
      favoredEngager ? favoredEngager.name : 'your primary engage'
    } to strip inner turrets, establish river bush control 30s before Lord spawns, and leverage ${favoredArchetype.shortLabel} combos to close out before the enemy stabilizes.`;
  }

  // Bullet 2: Key Threat & Target Priority
  const threat = findPrimaryThreat(underdogSlots, favoredSlots, heroMap, bracket);
  const keyThreatBullet: TacticalBullet = threat
    ? {
        category: 'key_threat',
        title: `Key Threat & Target Priority: Shut Down ${threat.hero.name} (${threat.lane})`,
        body: `${threat.reason}. Prioritize denying ${threat.hero.name}'s farm/angles first in teamfights and rush ${threat.hero.counterItems.join(
          ', '
        )} on frontline/carry slots.`,
        highlightHero: threat.hero.name,
        recommendedItems: threat.hero.counterItems,
      }
    : {
        category: 'key_threat',
        title: 'Key Threat & Target Priority',
        body: `Draft enemy heroes to identify the primary carry/initiator target and exact counter-item timings.`,
      };

  // Bullet 3: Counterplay / Execution Path
  const underdogWarnings = favored === 'blue' ? analysis.redWarnings : analysis.blueWarnings;
  const trapUnderdog = underdogHeroes.find((h) => isTrapPick(h, bracket));
  const topCounter = analysis.keyMatchups[0];

  let executionTitle = `${underdogLabel} Comeback Path & Execution`;
  let executionBody = '';

  if (trapUnderdog) {
    executionTitle = `Exploit ${underdogLabel}'s Trap Pick (${trapUnderdog.name})`;
    executionBody = `${trapUnderdog.name} averages only ${trapUnderdog.stats[
      bracket
    ].winRate.toFixed(
      1
    )}% WR in this bracket. Camp ${trapUnderdog.name}'s lane repeatedly before 6 minutes to snowball Gold lead, while ${underdogLabel} must avoid 5v5 coinflips and look for staggered pick-offs.`;
  } else if (underdogWarnings.length > 0) {
    const primaryWarn = underdogWarnings[0];
    executionTitle = `Punish ${underdogLabel}'s Draft Gap: ${primaryWarn.title}`;
    executionBody = `${primaryWarn.detail} ${favoredLabel} should lean directly into this weakness on every Lord setup, whereas ${underdogLabel} must stall waves and force isolated skirmishes rather than fair 5v5s.`;
  } else if (topCounter) {
    const winner =
      topCounter.advantageSide === 'blue'
        ? topCounter.blueHeroName
        : topCounter.redHeroName;
    const loser =
      topCounter.advantageSide === 'blue'
        ? topCounter.redHeroName
        : topCounter.blueHeroName;
    executionTitle = `Play Around the Decisive Counter: ${winner} vs ${loser}`;
    executionBody = `${winner} creates a major swing against ${loser} (${topCounter.reason}). Match ${winner}'s rotations onto ${loser}'s side of the map during Turtle/Lord timers; ${underdogLabel} must force cross-map trades whenever ${winner} shows on vision.`;
  } else {
    const underdogBestPhase = [...powerTimeline].sort((a, b) => {
      const aLead = underdog === 'blue' ? a.delta : -a.delta;
      const bLead = underdog === 'blue' ? b.delta : -b.delta;
      return bLead - aLead;
    })[0];
    executionBody = `${underdogLabel}'s cleanest window to flip the game is during ${underdogBestPhase.label} (${underdogBestPhase.timeWindow}). Avoid giving away uncontested outer mid turret and save Purify/defensive spells strictly for ${favoredLabel}'s primary engage.`;
  }

  return {
    blueArchetype,
    redArchetype,
    powerTimeline,
    headline,
    summary,
    tactics: [
      {
        category: 'win_condition',
        title: `Win Condition (${favoredLabel})`,
        body: winCondBody,
      },
      keyThreatBullet,
      {
        category: 'execution',
        title: executionTitle,
        body: executionBody,
      },
    ],
  };
}

/**
 * Rich built-in rule-based Deep Coach Breakdown (instant fallback when Gemini API key is not configured).
 */
export function generateBuiltInDeepCoach(
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[],
  heroes: Hero[],
  analysis: DraftAnalysisResult,
  report: TacticalReportData,
  bracket: RankBracket
): DeepCoachResponse {
  const heroMap = new Map(heroes.map((h) => [h.id, h]));

  const laneMatchups: DeepCoachLaneNote[] = LANES.map((lane) => {
    const bSlot = blueSlots.find((s) => s.lane === lane);
    const rSlot = redSlots.find((s) => s.lane === lane);
    const bHero = bSlot?.heroId ? heroMap.get(bSlot.heroId) ?? null : null;
    const rHero = rSlot?.heroId ? heroMap.get(rSlot.heroId) ?? null : null;

    if (!bHero && !rHero) {
      return {
        lane,
        blueHero: 'Open',
        redHero: 'Open',
        edge: 'even',
        advice: `No ${lane} heroes drafted yet — prioritize lane priority and composition needs.`,
      };
    }
    if (bHero && !rHero) {
      return {
        lane,
        blueHero: bHero.name,
        redHero: 'Open',
        edge: 'blue',
        advice: `Blue locked ${bHero.name} (${bHero.stats[bracket].tier}-Tier). Red should answer with ${
          bHero.weakAgainst
            .map((id) => heroMap.get(id)?.name)
            .filter(Boolean)
            .slice(0, 2)
            .join(' or ') || 'a safe counter-lane pick'
        }.`,
      };
    }
    if (!bHero && rHero) {
      return {
        lane,
        blueHero: 'Open',
        redHero: rHero.name,
        edge: 'red',
        advice: `Red locked ${rHero.name} (${rHero.stats[bracket].tier}-Tier). Blue can punish with ${
          rHero.weakAgainst
            .map((id) => heroMap.get(id)?.name)
            .filter(Boolean)
            .slice(0, 2)
            .join(' or ') || 'a strong lane counter'
        }.`,
      };
    }

    const pair = evaluateHeroMatchup(bHero!, rHero!, true);
    const earlyDiff = bHero!.powerSpikes.early - rHero!.powerSpikes.early;
    const totalEdge = pair.delta + earlyDiff * 0.2;
    const edge: TeamSide | 'even' =
      Math.abs(totalEdge) < 3.5 ? 'even' : totalEdge > 0 ? 'blue' : 'red';

    let advice = '';
    if (edge === 'blue') {
      advice = `${bHero!.name} holds priority over ${rHero!.name} (${pair.reason.toLowerCase()}). Push lane waves first to rotate early for river vision and Turtle setups.`;
    } else if (edge === 'red') {
      advice = `${rHero!.name} pressures ${bHero!.name} (${pair.reason.toLowerCase()}). ${bHero!.name} should freeze near outer turret, concede risky trades, and call Jungle/Roam cover on cannon waves.`;
    } else {
      advice = `Skill-dependent ${lane} lane between ${bHero!.name} and ${rHero!.name}. First side to clear wave 2 and secure Lithowanderer/river bush vision dictates early tempo.`;
    }

    return {
      lane,
      blueHero: bHero!.name,
      redHero: rHero!.name,
      edge,
      advice,
    };
  });

  const collectCounterItems = (enemySlots: DraftSlot[]): string[] => {
    const counts = new Map<string, number>();
    const enemyHeroes = getDraftedHeroes(enemySlots, heroMap);
    for (const h of enemyHeroes) {
      for (const item of h.counterItems) {
        counts.set(item, (counts.get(item) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([item, n]) => (n > 1 ? `${item} (counters ${n} enemies)` : item));
  };

  const forBlueItems = collectCounterItems(redSlots);
  const forRedItems = collectCounterItems(blueSlots);

  const earlyP = report.powerTimeline[0];
  const midP = report.powerTimeline[1];
  const lateP = report.powerTimeline[2];

  const draftAdj =
    analysis.blueWarnings.length > 0
      ? `Blue Priority Fix: ${analysis.blueWarnings[0].title} — ${analysis.blueWarnings[0].detail}`
      : analysis.redWarnings.length > 0
        ? `Red Priority Fix: ${analysis.redWarnings[0].title} — ${analysis.redWarnings[0].detail}`
        : `Both drafts cover core pillars cleanly. Winning team will be the side that controls Mid-lane wave priority 25 seconds prior to every Turtle and Evolved Lord spawn.`;

  return {
    source: 'builtin',
    modelUsed: 'DraftSense Tactical Rule Engine v1.2',
    generatedAt: new Date().toISOString(),
    executiveSummary: `${report.headline}. Blue (${report.blueArchetype.shortLabel}) faces Red (${report.redArchetype.shortLabel}) with a ${analysis.blueWinProb.toFixed(
      1
    )}% vs ${analysis.redWinProb.toFixed(1)}% projected win split.`,
    laneMatchups,
    macroGameplan: {
      early: `${earlyP.note}. Secure Lithowanderer at 0:45 and mirror enemy Jungle pathing so your Gold Laner isn't dove at Lv.4.`,
      mid: `${midP.note}. Crack the Mid Outer Turret first to unlock deep river vision and starve the opposing Jungler's buff cycle.`,
      late: `${lateP.note}. Sync all three lane waves before pulling Evolved Lord; hold key CC/Purify cooldowns strictly for primary win-condition threats.`,
    },
    itemizationPriorities: {
      forBlue:
        forBlueItems.length > 0
          ? forBlueItems
          : ['Dominance Ice', 'Athena’s Shield', 'Winter Crown'],
      forRed:
        forRedItems.length > 0
          ? forRedItems
          : ['Dominance Ice', 'Antique Cuirass', 'Wind of Nature'],
    },
    draftAdjustmentNote: draftAdj,
  };
}
