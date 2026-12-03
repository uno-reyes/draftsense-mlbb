import type {
  ClassifiedHeroPick,
  DraftChecklistBox,
  DraftPatternId,
  DraftSlot,
  Hero,
  ProDraftFrameworkAnalysis,
  ProPickCategory,
  RankBracket,
  StrategyTriangleId,
  TeamProBlueprint,
  TeamSide,
} from '../types/draft';
import { getHeroCombatProfile } from './combatMechanics';
import { getHeroLaneCompatibility, TOURNAMENT_FLEX_META } from './laneCompatibility';

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const TRIANGLE_LABELS: Record<StrategyTriangleId, string> = {
  group_up: 'Group Up (5v5 Teamfight)',
  pick_off: 'Pick Off (Catch & Burst)',
  split_push: 'Split Push (1-3-1 Macro)',
};

const PATTERN_LABELS: Record<DraftPatternId, string> = {
  aoe_teamfight: 'AoE Teamfight Wipe',
  pickoff_catch: 'Pick-Off / Catch Comp',
  split_macro: 'Split-Push / Global Macro',
  protect_carry: 'Protect-the-Carry (Hyper-Carry)',
};

/**
 * Lav's Strategy Triangle Rock-Paper-Scissors rule:
 *   Group Up > Split Push > Pick Off > Group Up
 */
function triangleBeats(a: StrategyTriangleId, b: StrategyTriangleId): boolean {
  return (
    (a === 'group_up' && b === 'split_push') ||
    (a === 'split_push' && b === 'pick_off') ||
    (a === 'pick_off' && b === 'group_up')
  );
}

function counterStyleFor(enemyStyle: StrategyTriangleId): string {
  if (enemyStyle === 'group_up') {
    return 'Pick Off (Catch & Burst) or Disengage/Cleanse — catch rotators before 5v5 sets form (Chou, Kaja, Franco, Saber, Diggie, Faramis).';
  }
  if (enemyStyle === 'pick_off') {
    return 'Split Push (1-3-1 Macro) & Durable Frontline — push opposite waves with mobile splitters so pick-off heroes find no isolated squishies (Benedetta, Ling, Claude, Hylos, Minotaur).';
  }
  return 'Group Up (5v5 Hard Engage) — force decisive 5v4 Turtle/Lord fights & Mid pushes before split-pushers take inhibitor towers (Tigreal, Minotaur, Khufra, Pharsa, Zhuxin).';
}

function buildTeamBlueprint(params: {
  side: TeamSide;
  slots: DraftSlot[];
  enemySlots: DraftSlot[];
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
}): TeamProBlueprint {
  const { side, slots, enemySlots, heroMap, bracket } = params;

  const drafted = slots
    .map((s) => ({
      slot: s,
      hero: s.heroId ? heroMap.get(s.heroId) ?? null : null,
    }))
    .filter((x): x is { slot: DraftSlot; hero: Hero } => x.hero !== null);

  const enemies = enemySlots
    .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
    .filter((h): h is Hero => h !== null);

  if (drafted.length === 0) {
    return {
      side,
      primaryTriangle: 'group_up',
      triangleLabel: 'Undetermined (Draft Heroes)',
      triangleScores: { group_up: 33, pick_off: 33, split_push: 33 },
      draftPattern: 'aoe_teamfight',
      draftPatternLabel: 'Awaiting Core Picks',
      winConditionClock: 'Draft 2+ heroes to lock Win-Condition Clock',
      flexDisguiseScore: 50,
      contradictionWarning: null,
      checklist: [
        { id: 'frontline', label: 'Frontline / Bush Check', passed: false, score: 0, detail: 'No frontline drafted yet' },
        { id: 'engage', label: 'Engage / Catch Tool', passed: false, score: 0, detail: 'No primary engage yet' },
        { id: 'peel', label: 'Peel / Backline Save', passed: false, score: 0, detail: 'No peel/save drafted yet' },
        { id: 'damage_split', label: 'Hybrid Phys + Magic', passed: false, score: 0, detail: 'Needs balanced damage split' },
        { id: 'wave_lord', label: 'Wave Clear & Lord', passed: false, score: 0, detail: 'Needs wave/objective control' },
      ],
      checklistPassedCount: 0,
      classifiedPicks: [],
      confessionSummary: 'No heroes locked yet — strategy remains hidden.',
    };
  }

  const heroes = drafted.map((d) => d.hero);
  const n = heroes.length;
  const profiles = heroes.map((h) => ({ hero: h, combat: getHeroCombatProfile(h, { level: 8 }) }));

  // 1. Lav's 3-Corner Strategy Triangle Scores (Group Up | Pick Off | Split Push)
  const aoeSetters = profiles.filter(
    (p) =>
      p.combat.comboRoles.includes('AoE-Setter') ||
      p.combat.comboRoles.includes('AoE-Followup') ||
      p.hero.tags.includes('Wombo-Combo') ||
      p.hero.tags.includes('Healer')
  ).length;
  const avgFrontline = heroes.reduce((s, h) => s + h.attributes.frontline, 0) / n;
  const avgCc = heroes.reduce((s, h) => s + h.attributes.cc, 0) / n;
  const avgSustain = heroes.reduce((s, h) => s + h.attributes.sustain, 0) / n;
  const groupUpRaw = clampVal(
    Math.round(avgFrontline * 0.34 + avgCc * 0.32 + avgSustain * 0.16 + aoeSetters * 11),
    20,
    98
  );

  const pickOffCount = profiles.filter(
    (p) =>
      p.hero.tags.includes('Pick-Off') ||
      p.combat.comboRoles.includes('Pickoff-Hook') ||
      p.combat.ccType === 'Suppress' ||
      (p.hero.tags.includes('Backline-Dive') && !p.hero.tags.includes('Split-Push'))
  ).length;
  const avgBurst = heroes.reduce((s, h) => s + h.attributes.burst, 0) / n;
  const avgMob = heroes.reduce((s, h) => s + h.attributes.mobility, 0) / n;
  const pickOffRaw = clampVal(
    Math.round(avgBurst * 0.38 + avgMob * 0.24 + pickOffCount * 11),
    20,
    98
  );

  const splitCount = profiles.filter(
    (p) =>
      p.hero.tags.includes('Split-Push') ||
      p.hero.tags.includes('Global-Macro') ||
      p.combat.comboRoles.includes('Global-Drop')
  ).length;
  const avgObj = heroes.reduce((s, h) => s + h.attributes.objective, 0) / n;
  const splitPushRaw = clampVal(
    Math.round(avgMob * 0.38 + avgObj * 0.30 + splitCount * 15),
    20,
    98
  );

  const triangleScores: Record<StrategyTriangleId, number> = {
    group_up: groupUpRaw,
    pick_off: pickOffRaw,
    split_push: splitPushRaw,
  };

  const primaryTriangle = (
    Object.entries(triangleScores) as [StrategyTriangleId, number][]
  ).sort((a, b) => b[1] - a[1])[0][0];

  // 2. Monkeyplay's 4 Main Draft Patterns + Win-Condition Clock
  const hasHypercarry = heroes.some(
    (h) => h.tags.includes('Hypercarry') || (h.roles.includes('Marksman') && h.powerSpikes.late >= 88)
  );
  const supportPeelCount = heroes.filter(
    (h) =>
      h.tags.includes('Healer') ||
      h.tags.includes('Shield-Sustain') ||
      h.tags.includes('Cleanse') ||
      h.roles.includes('Support')
  ).length;

  let draftPattern: DraftPatternId;
  if (hasHypercarry && supportPeelCount >= 1 && (avgFrontline >= 56 || supportPeelCount >= 2)) {
    draftPattern = 'protect_carry';
  } else if (primaryTriangle === 'pick_off') {
    draftPattern = 'pickoff_catch';
  } else if (primaryTriangle === 'split_push') {
    draftPattern = 'split_macro';
  } else {
    draftPattern = 'aoe_teamfight';
  }

  const avgEarly = heroes.reduce((s, h) => s + h.powerSpikes.early, 0) / n;
  const avgMid = heroes.reduce((s, h) => s + h.powerSpikes.mid, 0) / n;
  const avgLate = heroes.reduce((s, h) => s + h.powerSpikes.late, 0) / n;

  let winConditionClock: string;
  if (avgEarly >= avgLate + 6) {
    winConditionClock = 'Early Snowball Clock (0–11m) — Invade, stack Turtles, end before enemy scales.';
  } else if (avgLate >= avgEarly + 6 || draftPattern === 'protect_carry') {
    winConditionClock = 'Late Scaling Clock (14m+) — Avoid coin-flip Lv.4 brawls; protect carry to 3+ core items.';
  } else if (avgMid >= Math.max(avgEarly, avgLate)) {
    winConditionClock = 'Mid-Game Spike Clock (7–14m) — Peak on 2nd/3rd Turtle & 1st Lord skirmishes.';
  } else {
    winConditionClock = 'Balanced Tempo Clock — Contest every neutral objective on power-item spikes.';
  }

  // 3. Draft Coach's 5-Box Pro Composition Checklist
  const maxFrontline = Math.max(...heroes.map((h) => h.attributes.frontline));
  const frontliners = heroes.filter((h) => h.attributes.frontline >= 75);
  const hasFrontline = maxFrontline >= 78 || frontliners.length >= 2;

  const engagers = profiles.filter(
    (p) =>
      p.hero.tags.includes('Hard-Engage') ||
      p.combat.comboRoles.includes('AoE-Setter') ||
      p.combat.comboRoles.includes('Pickoff-Hook') ||
      p.hero.attributes.cc >= 80
  );
  const hasEngage = engagers.length >= 1;

  const peelers = heroes.filter(
    (h) =>
      h.tags.includes('Healer') ||
      h.tags.includes('Cleanse') ||
      h.tags.includes('Shield-Sustain') ||
      h.tags.includes('Anti-Dash') ||
      h.tags.includes('Anti-Projectile') ||
      (h.attributes.cc >= 78 && h.attributes.frontline >= 74)
  );
  const hasPeel = peelers.length >= 1;

  const physDmg = heroes.filter(
    (h) => h.damageType === 'Physical' || h.damageType === 'Hybrid' || h.damageType === 'True'
  ).length;
  const magicDmg = heroes.filter(
    (h) => h.damageType === 'Magic' || h.damageType === 'Hybrid'
  ).length;
  const hasDamageSplit = n < 2 ? true : physDmg >= 1 && magicDmg >= 1;

  const maxObj = Math.max(...heroes.map((h) => h.attributes.objective));
  const hasWaveClear = heroes.some(
    (h) => h.roles.includes('Mage') || h.roles.includes('Marksman') || h.attributes.sustainedDps >= 80
  );
  const hasWaveLord = maxObj >= 74 && hasWaveClear;

  const checklist: DraftChecklistBox[] = [
    {
      id: 'frontline',
      label: 'Frontline / Bush Check',
      passed: hasFrontline,
      score: clampVal(Math.round(maxFrontline), 20, 100),
      detail: hasFrontline
        ? `${frontliners.map((h) => h.name).slice(0, 2).join(', ') || heroes[0].name} can facecheck & soak engage`
        : 'No durable bush-checker — vulnerable to Fog ambushes',
    },
    {
      id: 'engage',
      label: 'Engage / Catch Tool',
      passed: hasEngage,
      score: clampVal(Math.round(Math.max(...heroes.map((h) => h.attributes.cc))), 20, 100),
      detail: hasEngage
        ? `${engagers.map((e) => e.hero.name).slice(0, 2).join(', ')} can start fights on your terms`
        : 'Passive lineup — forced to react to enemy engages',
    },
    {
      id: 'peel',
      label: 'Peel / Backline Save',
      passed: hasPeel,
      score: clampVal(Math.round(peelers.length * 42 + avgCc * 0.4), 20, 100),
      detail: hasPeel
        ? `${peelers.map((h) => h.name).slice(0, 2).join(', ')} protects carries from dives`
        : 'Zero peel — assassins have free access to backline',
    },
    {
      id: 'damage_split',
      label: 'Hybrid Phys + Magic',
      passed: hasDamageSplit,
      score: hasDamageSplit ? 92 : 34,
      detail: hasDamageSplit
        ? `${physDmg} Phys/True · ${magicDmg} Magic — blocks single-stat armor stacking`
        : physDmg === 0
          ? 'All Magic — enemy stacks Athena/Radiant Armor cheaply'
          : 'All Physical — enemy stacks Blade Armor & Antique Cuirass cheaply',
    },
    {
      id: 'wave_lord',
      label: 'Wave Clear & Lord',
      passed: hasWaveLord,
      score: clampVal(Math.round(maxObj * 0.65 + (hasWaveClear ? 30 : 0)), 20, 100),
      detail: hasWaveLord
        ? 'Reliable high-ground wave clear & Lord burn speed'
        : 'Slow Lord melt or weak high-ground wave clear',
    },
  ];
  const checklistPassedCount = checklist.filter((b) => b.passed).length;

  // 4. Monkeyplay Identity Contradiction Check (prevent contradictory drafts!)
  let contradictionWarning: string | null = null;
  if (n >= 3) {
    const pureEarlySnowballers = heroes.filter(
      (h) => h.powerSpikes.early >= 84 && h.powerSpikes.late <= 68
    );
    const pureLateScalers = heroes.filter(
      (h) => h.powerSpikes.late >= 88 && h.powerSpikes.early <= 65
    );
    if (!hasDamageSplit && n >= 3) {
      contradictionWarning =
        physDmg === 0
          ? 'Draft Trap (Lav Rule): Full Magic damage lets enemy tank negate your whole team with Radiant/Athena.'
          : 'Draft Trap (Lav Rule): Full Physical damage lets enemy stack Blade Armor + Dominance Ice for free.';
    } else if (!hasFrontline && draftPattern === 'aoe_teamfight') {
      contradictionWarning =
        'Identity Contradiction (Monkeyplay Rule): AoE Teamfight comp has ZERO Frontline to walk into bushes or absorb first engage.';
    } else if (draftPattern === 'protect_carry' && !hasPeel) {
      contradictionWarning =
        'Identity Contradiction: Hypercarry drafted without Peel/Save — enemy dive deletes your win condition.';
    } else if (pureEarlySnowballers.length >= 2 && pureLateScalers.length >= 2) {
      contradictionWarning = `Split Clock Contradiction: Mixing early snowballers (${pureEarlySnowballers
        .map((h) => h.name)
        .slice(0, 2)
        .join('/')}) with slow late scalers (${pureLateScalers
        .map((h) => h.name)
        .slice(0, 2)
        .join('/')}) muddies your win-condition timing.`;
    }
  }

  // 5. Lav's 5 Pro Pick Categories + Flex Disguise Score (Information Warfare)
  let flexSum = 0;
  const classifiedPicks: ClassifiedHeroPick[] = drafted.map(({ slot, hero }) => {
    const compat = getHeroLaneCompatibility(hero, slot.lane, bracket);
    const st = hero.stats[bracket];
    const proFlexLanes = Object.values(TOURNAMENT_FLEX_META[hero.id] ?? {}).filter(
      (e) => e && e.pct >= 78
    ).length;
    const isStrongFlex = hero.lanes.length >= 2 || proFlexLanes >= 2 || compat.isTournamentFlex;
    if (isStrongFlex) flexSum += slot.slotIndex <= 2 ? 26 : 16;

    const countersAnyEnemy = enemies.some(
      (e) =>
        hero.strongAgainst.includes(e.id) ||
        (typeof hero.empiricalCounters?.[e.id] === 'number' && hero.empiricalCounters[e.id] >= 1.8)
    );
    const synergiesWithAlly = heroes.some(
      (a) => a.id !== hero.id && (hero.synergiesWith.includes(a.id) || a.synergiesWith.includes(hero.id))
    );

    let category: ProPickCategory;
    let note: string;
    if (slot.slotIndex <= 1 && (st.tier === 'SS' || st.banRate >= 35)) {
      category = 'Meta Anchor';
      note = `${st.tier}-Tier priority anchor (${st.banRate.toFixed(0)}% ban pressure)`;
    } else if (slot.slotIndex <= 2 && isStrongFlex) {
      category = 'Flex Disguise';
      note = compat.isTournamentFlex
        ? `Hides lanes via MPL flex (${compat.compatibilityPct}% ${slot.lane})`
        : `Multi-lane flex (${hero.lanes.slice(0, 2).join('/')}) conceals matchup`;
    } else if (countersAnyEnemy && slot.slotIndex >= 2) {
      category = 'Hard Counter';
      const target = enemies.find(
        (e) =>
          hero.strongAgainst.includes(e.id) ||
          (typeof hero.empiricalCounters?.[e.id] === 'number' && hero.empiricalCounters[e.id] >= 1.8)
      );
      note = target ? `Directly punishes enemy ${target.name}` : 'Counter-draft answer';
    } else if (synergiesWithAlly) {
      category = 'Combo Synergy';
      note = `Amplifies ${PATTERN_LABELS[draftPattern]} combo chain`;
    } else if (st.banRate >= 22 || st.pickRate >= 12) {
      category = 'Deny / Secure';
      note = 'Secured contested staple away from enemy draft';
    } else {
      category = isStrongFlex ? 'Flex Disguise' : 'Combo Synergy';
      note = `${compat.compatibilityPct}% ${slot.lane} fit (${compat.tierLabel})`;
    }

    return {
      heroId: hero.id,
      heroName: hero.name,
      slotIndex: slot.slotIndex,
      lane: slot.lane,
      category,
      laneCompatPct: compat.compatibilityPct,
      isTournamentFlex: compat.isTournamentFlex,
      note,
    };
  });

  const flexDisguiseScore = clampVal(Math.round(32 + flexSum), 25, 98);

  // 6. Draft Coach's "Enemy Confession" Reader
  const sideName = side === 'blue' ? 'Blue' : 'Red';
  let confessionSummary: string;
  if (n === 1) {
    const first = classifiedPicks[0];
    confessionSummary =
      first.category === 'Flex Disguise'
        ? `${sideName} opened ${first.heroName} as a Flex Disguise — lane & win condition remain concealed.`
        : `${sideName} opened ${first.heroName} (${first.category}) — signals early lean toward ${TRIANGLE_LABELS[primaryTriangle]}.`;
  } else {
    confessionSummary = `${sideName} has confessed ${PATTERN_LABELS[draftPattern]} (${TRIANGLE_LABELS[primaryTriangle]}). ${
      checklistPassedCount < 4 && n >= 3
        ? `Exposed gap: missing ${checklist
            .filter((b) => !b.passed)
            .map((b) => b.label)
            .slice(0, 2)
            .join(' & ')}.`
        : `Balanced ${checklistPassedCount}/5 pro draft boxes covered.`
    }`;
  }

  return {
    side,
    primaryTriangle,
    triangleLabel: TRIANGLE_LABELS[primaryTriangle],
    triangleScores,
    draftPattern,
    draftPatternLabel: PATTERN_LABELS[draftPattern],
    winConditionClock,
    flexDisguiseScore,
    contradictionWarning,
    checklist,
    checklistPassedCount,
    classifiedPicks,
    confessionSummary,
  };
}

/**
 * Unified Pro Draft War Room Engine synthesizing all 4 MLBB Pro-Drafting YouTube Guides:
 *  - Lav ("How MPL Teams Build the Perfect Draft" & "So you don't draft like a fool"):
 *      Strategy Triangle (Group Up > Split Push > Pick Off > Group Up), 5 Pick Categories, B1-R5 Info Flow
 *  - Monkeyplay MLBB ("I Studied Pro Player Draft So You Don't Have To"):
 *      4 Main Draft Patterns, Win-Condition Clocks, Identity Contradiction Detection, Strategic Bans
 *  - Draft Coach ("Mlbb draft explained"):
 *      5-Box Composition Checklist, Reading the Enemy's Confession, R5 Surgical Salvage Protocol
 */
export function evaluateProDraftFramework(params: {
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
}): ProDraftFrameworkAnalysis {
  const { blueSlots, redSlots, heroMap, bracket } = params;

  const blue = buildTeamBlueprint({
    side: 'blue',
    slots: blueSlots,
    enemySlots: redSlots,
    heroMap,
    bracket,
  });
  const red = buildTeamBlueprint({
    side: 'red',
    slots: redSlots,
    enemySlots: blueSlots,
    heroMap,
    bracket,
  });

  const blueCount = blue.classifiedPicks.length;
  const redCount = red.classifiedPicks.length;
  const totalPicked = blueCount + redCount;

  // Evaluate Strategy Triangle counter edge once both sides have >= 2 picks
  let triangleWinner: TeamSide | 'even' = 'even';
  let triangleEdgePts = 0;
  let triangleHeadline = 'Draft 2+ heroes per side to unlock Lav’s Strategy Triangle matchup';
  let triangleExplanation =
    'Rule of MPL Macro: Group Up (5v5) beats Split Push · Pick Off (Catch) beats Group Up · Split Push (1-3-1) beats Pick Off.';

  if (blueCount >= 2 && redCount >= 2) {
    if (triangleBeats(blue.primaryTriangle, red.primaryTriangle)) {
      triangleWinner = 'blue';
      triangleEdgePts = blueCount >= 3 && redCount >= 3 ? 3.2 : 1.8;
      triangleHeadline = `Blue Macro Triangle Edge: ${blue.triangleLabel} counters Red’s ${red.triangleLabel}`;
      triangleExplanation =
        blue.primaryTriangle === 'pick_off'
          ? 'Pick-Off dismantles Group-Up: Blue can isolate rotating Red targets from Fog before Red can set a clean 5v5.'
          : blue.primaryTriangle === 'group_up'
            ? 'Group-Up crushes Split-Push: Blue can force decisive 5v4 Turtle/Lord pushes whenever Red splits.'
            : 'Split-Push out-macros Pick-Off: Blue’s side-lane pressure & mobility denies Red clean isolated catches.';
    } else if (triangleBeats(red.primaryTriangle, blue.primaryTriangle)) {
      triangleWinner = 'red';
      triangleEdgePts = blueCount >= 3 && redCount >= 3 ? -3.2 : -1.8;
      triangleHeadline = `Red Macro Triangle Edge: ${red.triangleLabel} counters Blue’s ${blue.triangleLabel}`;
      triangleExplanation =
        red.primaryTriangle === 'pick_off'
          ? 'Pick-Off dismantles Group-Up: Red can delete Blue’s key setter/carry before a 5-man wombo forms.'
          : red.primaryTriangle === 'group_up'
            ? 'Group-Up crushes Split-Push: Red forces 5v4 objective brawls whenever Blue attempts 1-3-1 pressure.'
            : 'Split-Push out-macros Pick-Off: Red’s lane pressure forces Blue to spread out and lose pick-off tempo.';
    } else {
      triangleWinner = 'even';
      const blueLead = blue.triangleScores[blue.primaryTriangle];
      const redLead = red.triangleScores[red.primaryTriangle];
      triangleEdgePts = clampVal(Number(((blueLead - redLead) * 0.08).toFixed(1)), -2.0, 2.0);
      triangleHeadline = `Mirror Style Clash: Both teams play ${blue.triangleLabel}`;
      triangleExplanation = `Even Strategy Triangle — execution, skill-range edge, and ${
        blue.checklistPassedCount !== red.checklistPassedCount
          ? `draft completeness (Blue ${blue.checklistPassedCount}/5 vs Red ${red.checklistPassedCount}/5 checklist)`
          : 'objective timing'
      } decide the match.`;
    }
  }

  // Live B1–R5 Phase-Specific Pro Coach Guidance (Lav's Info-Flow Framework)
  let phaseCoachStep: string;
  let phaseCoachAdvice: string;
  if (totalPicked === 0) {
    phaseCoachStep = 'Phase 1 · B1 Opening Anchor';
    phaseCoachAdvice =
      'Blue S1 reveals information first — lock an uncounterable Meta Anchor or Multi-Lane Flex (e.g. Zhuxin, Kalea, Harith, Lukas, Minotaur) so Red cannot read your lanes.';
  } else if (totalPicked <= 2) {
    phaseCoachStep = 'Phase 1 · R1–R2 Flex Pair & Deny';
    phaseCoachAdvice =
      'Red answers B1 with two picks together — pair a high-synergy Flex core or snatch Blue’s best combo partner while keeping lanes disguised.';
  } else if (totalPicked <= 5) {
    phaseCoachStep = 'Phase 1→2 · B2–B3 / R3 Bridge & Ban-2 Prep';
    phaseCoachAdvice =
      'Lock your primary Engage + Damage spine, then check Phase-2 Bans to remove direct counters to your win condition (e.g. ban Diggie for Group-Up, or anti-dash for Dive).';
  } else if (totalPicked <= 8) {
    phaseCoachStep = 'Phase 2 · R4 / B4–B5 Counter Adaptation';
    phaseCoachAdvice =
      'Both teams have confessed their core identities. Patch any missing Draft Coach Checklist box (Frontline, Engage, Peel, Hybrid Damage, Lord Secure) and counter enemy carries.';
  } else if (totalPicked === 9) {
    phaseCoachStep = 'Final Turn · R5 Surgical Counter Closer';
    phaseCoachAdvice = `All 5 Blue heroes are revealed (${blue.draftPatternLabel})! Zero blind-pick risk — Red R5 should lock the hardest direct counter or Strategy Triangle breaker.`;
  } else {
    phaseCoachStep = 'Draft Locked · Execution Blueprint';
    phaseCoachAdvice = `Both 5-man drafts are complete. ${
      triangleWinner === 'blue'
        ? `Blue must force ${blue.triangleLabel} tempo.`
        : triangleWinner === 'red'
          ? `Red must force ${red.triangleLabel} tempo.`
          : `Mirror ${blue.triangleLabel} clash — prioritize cleaner 5-box execution & power-spike windows.`
    }`;
  }

  const recommendedCounterStyle =
    redCount >= blueCount && redCount > 0
      ? `To beat Red’s ${red.triangleLabel}: ${counterStyleFor(red.primaryTriangle)}`
      : blueCount > 0
        ? `To beat Blue’s ${blue.triangleLabel}: ${counterStyleFor(blue.primaryTriangle)}`
        : 'Open with high-flex Meta Anchors, then pivot into the triangle style that counters the enemy’s first confession.';

  // Strategic Ban Tip (Monkeyplay & Lav Ban Theory: Protect Win-Con / Deny Synergy / Bait Ban)
  let strategicBanTip =
    'Ban Theory (Monkeyplay/Lav): Use Phase-1 bans on Meta/Flex powerhouses & Bait Bans; save Phase-2 bans to protect your revealed Win Condition from direct counter-picks.';
  if (blue.draftPattern === 'aoe_teamfight' || red.draftPattern === 'aoe_teamfight') {
    strategicBanTip =
      'Strategic Counter-Ban Alert: AoE Teamfight comps MUST ban Diggie (Time Journey) & Faramis (Cult Altar), or leave one OP bait open to force enemy into an awkward R1–R2.';
  } else if (blue.draftPattern === 'protect_carry' || red.draftPattern === 'protect_carry') {
    strategicBanTip =
      'Strategic Counter-Ban Alert: Protect-the-Carry comps MUST ban backline diving Assassins (Fanny, Ling, Hayabusa, Joy) & burst Suppressors (Franco, Kaja).';
  } else if (blue.draftPattern === 'pickoff_catch' || red.draftPattern === 'pickoff_catch') {
    strategicBanTip =
      'Strategic Counter-Ban Alert: Pick-Off comps should ban Tanky anti-pick frontline & global savers (Mathilda, Chip, Diggie, Hylos) that deny clean 1-shot catches.';
  } else if (blue.draftPattern === 'split_macro' || red.draftPattern === 'split_macro') {
    strategicBanTip =
      'Strategic Counter-Ban Alert: Split-Push comps should ban Global-Catch & Hard-Engage punishers (Chip, Aldous, Khufra, Minsitthar, Phoveus) that collapse on side waves.';
  }

  return {
    blue,
    red,
    triangleWinner,
    triangleHeadline,
    triangleExplanation,
    triangleEdgePts,
    phaseCoachStep,
    phaseCoachAdvice,
    recommendedCounterStyle,
    strategicBanTip,
  };
}
