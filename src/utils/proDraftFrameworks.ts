import type {
  ActiveTarget,
  BiasedCoachPlaybook,
  ClassifiedHeroPick,
  CompArchetype5Id,
  CompMatrixMatchup,
  CompOptionSuitability,
  CompRecommendedPick,
  DesiredCompSelection,
  DraftChecklistBox,
  DraftPatternId,
  DraftSlot,
  EnemyCompPrediction,
  EnemyPositionForecast,
  Hero,
  HeroCompContribution,
  Lane,
  LaneTimingRecommendation,
  PlayerHeroReadiness,
  PredictedNextEnemyThreat,
  ProDraftFrameworkAnalysis,
  ProPickCategory,
  RankBracket,
  SlotRoleRule,
  StrategyTriangleId,
  TeamProBlueprint,
  TeamSide,
  TournamentTeamRoster,
} from '../types/draft';
import { LANES } from '../data/metaLoader';
import { getHeroCombatProfile } from './combatMechanics';
import { getHeroLaneCompatibility, TOURNAMENT_FLEX_META } from './laneCompatibility';
import { computePlayerHeroReadiness } from './teamRoster';

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const TRIANGLE_LABELS: Record<StrategyTriangleId, string> = {
  group_up: 'Group Up (5v5 Teamfight)',
  pick_off: 'Pick Off (Catch & Burst)',
  split_push: 'Split Push (1-3-1 Macro)',
};

export const COMP5_IDS: CompArchetype5Id[] = ['poke', 'engage', 'split', 'catch', 'protect'];

export const COMP5_LABELS: Record<CompArchetype5Id, string> = {
  poke: 'Poke (Siege & Range)',
  engage: 'Engage (5v5 Initiation)',
  split: 'Split (1-3-1 Macro)',
  catch: 'Catch (Pick-Off & Burst)',
  protect: 'Defend / Protect (Peel & Sustain)',
};

export const COMP5_SHORT: Record<CompArchetype5Id, string> = {
  poke: 'Poke',
  engage: 'Engage',
  split: 'Split',
  catch: 'Catch',
  protect: 'Defend',
};

/**
 * Balanced 5-Comp Tournament Counter Matrix (Lav's MPL Composition Guide):
 * Each of the 5 comps beats exactly 2 comps and loses to exactly 2 comps:
 *   - Engage  > Poke, Split
 *   - Protect > Engage, Catch
 *   - Poke    > Protect, Catch
 *   - Split   > Poke, Protect
 *   - Catch   > Engage, Split
 */
export const COMP5_BEATS: Record<CompArchetype5Id, [CompArchetype5Id, CompArchetype5Id]> = {
  engage: ['poke', 'split'],
  protect: ['engage', 'catch'],
  poke: ['protect', 'catch'],
  split: ['poke', 'protect'],
  catch: ['engage', 'split'],
};

export function comp5Beats(a: CompArchetype5Id, b: CompArchetype5Id): boolean {
  return COMP5_BEATS[a][0] === b || COMP5_BEATS[a][1] === b;
}

export function getCounterCompsFor(
  enemyComp: CompArchetype5Id
): [CompArchetype5Id, CompArchetype5Id] {
  const counters = COMP5_IDS.filter((c) => comp5Beats(c, enemyComp));
  return [counters[0] ?? 'engage', counters[1] ?? 'protect'];
}

function getComp5MatchupExplanation(winner: CompArchetype5Id, loser: CompArchetype5Id): string {
  const key = `${winner}>${loser}`;
  switch (key) {
    case 'engage>poke':
      return 'Hard Engage dives onto squishy long-range Poke before artillery can chip HP bars down.';
    case 'engage>split':
      return '5v5 Engage forces decisive 5v4 Turtle/Lord pushes whenever the enemy attempts 1-3-1 split pressure.';
    case 'protect>engage':
      return 'Protect (Cleanse/Heal/Peel) absorbs the initial Engage wombo and melts overcommitted divers on the counter-punch.';
    case 'protect>catch':
      return 'Protect savers (Diggie/Mathilda/Angela/Faramis/Estes) deny isolated Catch kills and turn ambushes around.';
    case 'poke>protect':
      return 'Long-range Poke chips down clustered Protect frontlines & healers from safe distance before the carry can free-hit.';
    case 'poke>catch':
      return 'Artillery vision and long-range zone control deny Fog bush Catch setups from ever getting in range.';
    case 'split>poke':
      return 'High-mobility Split flankers stretch slow Poke formations across 3 lanes and collapse from side angles.';
    case 'split>protect':
      return '1-3-1 Split macro forces immobile Protect-the-Carry deathballs to break formation and chase side waves.';
    case 'catch>engage':
      return 'Fog Catch pick-offs delete the enemy’s primary setter or carry in rotation before a 5v5 Engage can form.';
    case 'catch>split':
      return 'Suppress & global Catch tools trap and delete isolated side-lane split-pushers who overextend.';
    default:
      return `${COMP5_LABELS[winner]} holds structural macro leverage over ${COMP5_LABELS[loser]}.`;
  }
}

const PATTERN_LABELS: Record<DraftPatternId, string> = {
  aoe_teamfight: 'AoE Teamfight Wipe',
  pickoff_catch: 'Pick-Off / Catch Comp',
  split_macro: 'Split-Push / Global Macro',
  protect_carry: 'Protect-the-Carry (Hyper-Carry)',
};

/**
 * Scores a single hero's affinity (0-100) across all 5 MPL Team Composition Archetypes:
 * Poke | Engage | Split | Catch | Protect.
 */
export function scoreHeroComp5Affinities(hero: Hero): Record<CompArchetype5Id, number> {
  const combat = getHeroCombatProfile(hero, { level: 8 });
  const tags = new Set(hero.tags);
  const roles = new Set(hero.roles);

  let poke = 18;
  if (tags.has('Poke-Zone')) poke += 34;
  if (combat.pokeRangeUnits >= 650) poke += 26;
  else if (combat.pokeRangeUnits >= 540) poke += 15;
  if (roles.has('Mage') && hero.attributes.frontline < 55) poke += 12;
  if (combat.comboRoles.includes('Poke-Artillery')) poke += 16;
  if (tags.has('Anti-Projectile')) poke -= 6;

  let engage = 18;
  if (tags.has('Hard-Engage')) engage += 34;
  if (tags.has('Wombo-Combo')) engage += 24;
  if (combat.comboRoles.includes('AoE-Setter')) engage += 26;
  if (combat.comboRoles.includes('AoE-Followup')) engage += 14;
  if (hero.attributes.frontline >= 78 && hero.attributes.cc >= 76) engage += 14;

  let split = 16;
  if (tags.has('Split-Push')) split += 38;
  if (tags.has('Global-Macro')) split += 22;
  if (tags.has('High-Mobility')) split += 18;
  if (combat.comboRoles.includes('Global-Drop')) split += 16;
  if (hero.attributes.objective >= 82 && hero.attributes.mobility >= 76) split += 14;

  let catchScore = 18;
  if (tags.has('Pick-Off')) catchScore += 36;
  if (combat.comboRoles.includes('Pickoff-Hook')) catchScore += 28;
  if (combat.ccType === 'Suppress') catchScore += 28;
  if (tags.has('Backline-Dive') && hero.attributes.burst >= 82) catchScore += 16;
  if (combat.comboRoles.includes('Dive-Finisher')) catchScore += 14;

  let protect = 16;
  if (tags.has('Healer')) protect += 38;
  if (tags.has('Cleanse')) protect += 36;
  if (tags.has('Shield-Sustain')) protect += 28;
  if (tags.has('Hypercarry')) protect += 28;
  if (tags.has('Anti-Projectile')) protect += 20;
  if (roles.has('Support')) protect += 18;
  if (roles.has('Marksman') && hero.powerSpikes.late >= 86) protect += 18;

  return {
    poke: clampVal(Math.round(poke), 10, 99),
    engage: clampVal(Math.round(engage), 10, 99),
    split: clampVal(Math.round(split), 10, 99),
    catch: clampVal(Math.round(catchScore), 10, 99),
    protect: clampVal(Math.round(protect), 10, 99),
  };
}

/**
 * Generates a concrete, gameplay-specific description of WHAT a hero contributes to a given 5-Comp archetype.
 */
function describeHeroCompContribution(
  hero: Hero,
  comp: CompArchetype5Id
): { title: string; detail: string } {
  const combat = getHeroCombatProfile(hero, { level: 8 });
  const tags = new Set(hero.tags);
  const roles = new Set(hero.roles);

  switch (comp) {
    case 'poke': {
      if (combat.comboRoles.includes('Poke-Artillery') || combat.pokeRangeUnits >= 650) {
        return {
          title: 'Long-Range Artillery & Siege',
          detail: `Chips enemy HP from ${combat.pokeRangeUnits}u range before fights start and forces recalls on objectives.`,
        };
      }
      if (tags.has('Poke-Zone') || roles.has('Mage')) {
        return {
          title: 'Zone Control & Wave Siege',
          detail: 'Controls river chokes with poke spells and clears waves fast to keep turrets under pressure.',
        };
      }
      if (hero.attributes.frontline >= 70) {
        return {
          title: 'Poke Frontline & Disengage Wall',
          detail: 'Anchors vision and peels enemy divers off your artillery carries while they chip from range.',
        };
      }
      return {
        title: 'Safe Chip & Objective Deterrent',
        detail: 'Adds ranged harass and follow-up damage without overcommitting into enemy engage range.',
      };
    }
    case 'engage': {
      if (combat.comboRoles.includes('AoE-Setter') || (tags.has('Hard-Engage') && hero.attributes.cc >= 75)) {
        return {
          title: 'Primary AoE Initiator & Setter',
          detail: 'Starts 5v5 brawls with multi-target CC lockdown and forces enemy Flickers/Purifies.',
        };
      }
      if (tags.has('Wombo-Combo') || combat.comboRoles.includes('AoE-Followup')) {
        return {
          title: 'AoE Wombo Follow-Up Burst',
          detail: 'Layers massive AoE damage onto your setter’s CC chain to wipe clumped enemies in 2 seconds.',
        };
      }
      if (hero.attributes.frontline >= 75) {
        return {
          title: 'Frontline Dive & Space Maker',
          detail: 'Absorbs enemy cooldowns, disrupts the backline, and creates free-hit space for carries.',
        };
      }
      return {
        title: 'Dive Follow-Up & Cleanup DPS',
        detail: 'Follows hard engage immediately to secure kills and snowball Turtle/Lord teamfights.',
      };
    }
    case 'split': {
      if (tags.has('Split-Push') && (tags.has('Global-Macro') || combat.comboRoles.includes('Global-Drop'))) {
        return {
          title: 'Global 1-3-1 Split Threat',
          detail: 'Pressures opposite side-lanes and joins objective fights instantly with global map presence.',
        };
      }
      if (tags.has('Split-Push') || hero.attributes.objective >= 82) {
        return {
          title: 'Side-Lane 1v1 Duelist & Turret Melt',
          detail: 'Forces 2+ enemies to answer side waves or lose inner turrets, opening free Lord/Turtle windows.',
        };
      }
      if (tags.has('High-Mobility') || hero.attributes.mobility >= 78) {
        return {
          title: 'Fast Rotator & Flank Stretcher',
          detail: 'Out-rotates slower enemy formations, cuts waves safely, and escapes collapses.',
        };
      }
      return {
        title: 'Mid-Wave Anchor & Stall Support',
        detail: 'Holds mid priority and stalls 4v5 safely while your side-laner takes towers.',
      };
    }
    case 'catch': {
      if (combat.ccType === 'Suppress' || combat.comboRoles.includes('Pickoff-Hook')) {
        return {
          title: 'Unpurifiable Suppress / Hook Catch',
          detail: 'Deletes an isolated target from Fog with lockdown that Purify/Diggie cannot easily shrug off.',
        };
      }
      if (tags.has('Pick-Off') || (tags.has('Backline-Dive') && hero.attributes.burst >= 80)) {
        return {
          title: 'Fog Bush Assassin & Burst Closer',
          detail: 'Explodes isolated carries or rotating junglers before the enemy team can group for 5v5.',
        };
      }
      if (hero.attributes.cc >= 72) {
        return {
          title: 'Single-Target Lockdown Chain',
          detail: 'Traps overextended enemies in jungle corridors so your burst carry gets a clean 5v4.',
        };
      }
      return {
        title: 'Pick-Off Burst Follow-Up',
        detail: 'Converts every bush trap into an instant kill to snowball vision and objective control.',
      };
    }
    case 'protect':
    default: {
      if (tags.has('Cleanse') || tags.has('Healer')) {
        return {
          title: 'Anti-Engage Cleanse / Heal Anchor',
          detail: 'Negates enemy hard engage & catch burst, keeping your hyper-carry alive to wipe the counter-fight.',
        };
      }
      if (tags.has('Shield-Sustain') || roles.has('Support')) {
        return {
          title: 'Peel, Shield & Disengage Bodyguard',
          detail: 'Absorbs dive pressure and resets HP bars so your team out-sustains every extended brawl.',
        };
      }
      if (tags.has('Hypercarry') || (roles.has('Marksman') && hero.powerSpikes.late >= 84)) {
        return {
          title: 'Protected Late-Game Hyper-Carry',
          detail: 'Primary win-condition DPS — melts the entire enemy frontline once peeled through initial dive.',
        };
      }
      if (tags.has('Anti-Projectile') || hero.attributes.frontline >= 75) {
        return {
          title: 'Frontline Peel Wall & Counter-Engage',
          detail: 'Blocks enemy dive angles and punishes assassins who jump onto your backline carry.',
        };
      }
      return {
        title: 'Defensive Zone & Counter-Punch DPS',
        detail: 'Holds choke points safely and punishes enemy teams that overcommit into your defensive shell.',
      };
    }
  }
}

/**
 * Full 5-Comp Suitability & Contribution Analyzer for ANY MLBB Hero:
 * Returns exact 0-100% affinity across Poke / Engage / Split / Catch / Defend (Protect),
 * identifies the hero's best comp, and explains their exact contribution.
 */
export function analyzeHeroCompContribution(
  hero: Hero,
  lane: Lane,
  targetComp: CompArchetype5Id,
  side: TeamSide | 'open' = 'open'
): HeroCompContribution {
  const affinities = scoreHeroComp5Affinities(hero);
  const ranked = [...COMP5_IDS].sort((a, b) => affinities[b] - affinities[a]);
  const bestComp = ranked[0];
  const bestCompPct = affinities[bestComp];
  const targetCompFitPct = affinities[targetComp];

  const primaryDesc = describeHeroCompContribution(hero, bestComp);
  const targetDesc = describeHeroCompContribution(hero, targetComp);

  return {
    heroId: hero.id,
    heroName: hero.name,
    lane,
    side,
    affinities,
    bestComp,
    bestCompPct,
    targetCompFitPct,
    contributionTitle: primaryDesc.title,
    contributionDetail: primaryDesc.detail,
    targetContribution: `${targetDesc.title} — ${targetDesc.detail}`,
  };
}

/**
 * Returns how strongly a candidate hero fits the counter-comps needed to beat the enemy's predicted comp (0-100).
 */
export function getHeroCompCounterFit(
  hero: Hero,
  counterComps: [CompArchetype5Id, CompArchetype5Id]
): { score: number; bestStyle: CompArchetype5Id } {
  const aff = scoreHeroComp5Affinities(hero);
  const s0 = aff[counterComps[0]];
  const s1 = aff[counterComps[1]];
  if (s0 >= s1) return { score: s0, bestStyle: counterComps[0] };
  return { score: s1, bestStyle: counterComps[1] };
}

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
    return 'Pick Off (Catch & Burst) or Disengage/Cleanse — catch rotators before 5v5 sets form (Chou, Franco, Saber, Kalea, Diggie, Faramis).';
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
      primaryComp5: 'engage',
      comp5Label: 'Undetermined (Draft Heroes)',
      comp5Scores: { poke: 20, engage: 20, split: 20, catch: 20, protect: 20 },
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

  // 0. Lav's 5-Archetype Composition Scores (Poke | Engage | Split | Catch | Protect)
  const heroAffs = heroes.map((h) => scoreHeroComp5Affinities(h));
  const comp5Scores: Record<CompArchetype5Id, number> = {
    poke: 20,
    engage: 20,
    split: 20,
    catch: 20,
    protect: 20,
  };
  for (const cid of COMP5_IDS) {
    const avg = heroAffs.reduce((s, a) => s + a[cid], 0) / n;
    const peak = Math.max(...heroAffs.map((a) => a[cid]));
    const specialists = heroAffs.filter((a) => a[cid] >= 62).length;
    comp5Scores[cid] = clampVal(Math.round(avg * 0.52 + peak * 0.28 + specialists * 9), 15, 99);
  }
  // Protect bonus requires BOTH a carry AND a peel/healer/cleanse enabler
  const hasCarry = heroes.some(
    (h) => h.tags.includes('Hypercarry') || (h.roles.includes('Marksman') && h.powerSpikes.late >= 85)
  );
  const hasEnabler = heroes.some(
    (h) => h.tags.includes('Healer') || h.tags.includes('Cleanse') || h.tags.includes('Shield-Sustain')
  );
  if (hasCarry && hasEnabler) {
    comp5Scores.protect = clampVal(comp5Scores.protect + 14, 15, 99);
  } else if (!hasEnabler && n >= 3) {
    comp5Scores.protect = clampVal(comp5Scores.protect - 12, 15, 99);
  }

  const primaryComp5 = (Object.entries(comp5Scores) as [CompArchetype5Id, number][]).sort(
    (a, b) => b[1] - a[1]
  )[0][0];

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

  // 4. Identity Contradiction Check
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
    } else if (!hasFrontline && (draftPattern === 'aoe_teamfight' || primaryComp5 === 'engage')) {
      contradictionWarning =
        'Identity Contradiction (Lav/Monkeyplay Rule): Engage/Teamfight comp has ZERO Frontline to facecheck or start fights.';
    } else if ((draftPattern === 'protect_carry' || primaryComp5 === 'protect') && !hasPeel) {
      contradictionWarning =
        'Identity Contradiction: Protect comp drafted without Peel/Save — enemy dive deletes your win condition.';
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

  // 5. Lav's 5 Pro Pick Categories + Flex Disguise Score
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
      note = `Amplifies ${COMP5_LABELS[primaryComp5]} combo chain`;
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

  // 6. Confession Reader
  const sideName = side === 'blue' ? 'Blue' : 'Red';
  let confessionSummary: string;
  if (n === 1) {
    const first = classifiedPicks[0];
    confessionSummary =
      first.category === 'Flex Disguise'
        ? `${sideName} opened ${first.heroName} as a Flex Disguise — lane & comp remain concealed.`
        : `${sideName} opened ${first.heroName} (${first.category}) — signals early lean toward ${COMP5_LABELS[primaryComp5]}.`;
  } else {
    confessionSummary = `${sideName} has confessed ${COMP5_LABELS[primaryComp5]} (${PATTERN_LABELS[draftPattern]}). ${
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
    primaryComp5,
    comp5Label: COMP5_LABELS[primaryComp5],
    comp5Scores,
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
 * Predicts what Team Composition (Poke | Engage | Split | Catch | Protect) the ENEMY is trying to build
 * even from 0-2 picks by reading BOTH enemy picks AND enemy ban confessions!
 */
export function predictEnemyComp(params: {
  enemySide: TeamSide;
  enemySlots: DraftSlot[];
  enemyBans: (string | null)[];
  yourSlots: DraftSlot[];
  allTakenIds: Set<string>;
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
}): EnemyCompPrediction {
  const { enemySide, enemySlots, enemyBans, yourSlots, allTakenIds, heroMap, bracket } = params;

  const enemyHeroes = enemySlots
    .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
    .filter((h): h is Hero => h !== null);

  const enemyBanHeroes = enemyBans
    .map((id) => (id ? heroMap.get(id) ?? null : null))
    .filter((h): h is Hero => h !== null);

  const raw: Record<CompArchetype5Id, number> = {
    poke: 20,
    engage: 20,
    split: 20,
    catch: 20,
    protect: 20,
  };
  const clues: string[] = [];

  // 1. Read Enemy Pick Confessions (strongest weight!)
  for (const h of enemyHeroes) {
    const aff = scoreHeroComp5Affinities(h);
    for (const cid of COMP5_IDS) {
      raw[cid] += (aff[cid] - 32) * 0.55;
    }
    const topStyle = (Object.entries(aff) as [CompArchetype5Id, number][]).sort(
      (a, b) => b[1] - a[1]
    )[0];
    if (topStyle[1] >= 60) {
      clues.push(`Picked ${h.name} → ${COMP5_SHORT[topStyle[0]]} signal (${topStyle[1]})`);
    }
  }

  // 2. Read Enemy Ban Confessions (Lav's Ban Theory: bans reveal the counters the enemy fears!)
  for (const banHero of enemyBanHeroes) {
    const tags = new Set(banHero.tags);
    if (banHero.id === 'diggie' || banHero.id === 'faramis' || tags.has('Cleanse')) {
      raw.engage += 18;
      raw.catch += 8;
      clues.push(`Banned ${banHero.name} (Cleanse/Save) → telegraphs Engage/Wombo intent`);
    } else if (banHero.id === 'lolita' || tags.has('Anti-Projectile')) {
      raw.poke += 17;
      clues.push(`Banned ${banHero.name} (Anti-Projectile) → telegraphs Poke/Siege intent`);
    } else if (tags.has('Anti-Dash') || banHero.id === 'phoveus' || banHero.id === 'khufra' || banHero.id === 'minsitthar') {
      raw.split += 15;
      raw.engage += 7;
      clues.push(`Banned ${banHero.name} (Anti-Dash) → telegraphs mobile Split/Dive intent`);
    } else if (tags.has('Backline-Dive') || banHero.id === 'fanny' || banHero.id === 'ling' || banHero.id === 'hayabusa' || banHero.id === 'joy') {
      raw.protect += 13;
      raw.poke += 11;
      clues.push(`Banned ${banHero.name} (Backline Dive) → protecting Poke or Protect-Carry`);
    } else if (tags.has('Hard-Engage') || banHero.id === 'atlas' || banHero.id === 'tigreal' || banHero.id === 'minotaur') {
      raw.poke += 10;
      raw.split += 9;
      clues.push(`Banned ${banHero.name} (Hard Engage) → clears lane for Poke or Split`);
    } else if (tags.has('Pick-Off') || banHero.id === 'franco' || banHero.id === 'chou' || banHero.id === 'chip' || banHero.id === 'kalea') {
      raw.protect += 9;
      raw.split += 9;
      clues.push(`Banned ${banHero.name} (Catch/Suppress) → avoids side-lane/carry pick-offs`);
    }
  }

  // Convert raw scores to softmax probabilities summing cleanly to 100%
  const maxRaw = Math.max(...Object.values(raw));
  const temp = enemyHeroes.length >= 2 ? 14 : 18;
  const exps: Record<CompArchetype5Id, number> = {
    poke: Math.exp((raw.poke - maxRaw) / temp),
    engage: Math.exp((raw.engage - maxRaw) / temp),
    split: Math.exp((raw.split - maxRaw) / temp),
    catch: Math.exp((raw.catch - maxRaw) / temp),
    protect: Math.exp((raw.protect - maxRaw) / temp),
  };
  const sumExp = Object.values(exps).reduce((a, b) => a + b, 0) || 1;
  const probabilities: Record<CompArchetype5Id, number> = {
    poke: Math.round((exps.poke / sumExp) * 100),
    engage: Math.round((exps.engage / sumExp) * 100),
    split: Math.round((exps.split / sumExp) * 100),
    catch: Math.round((exps.catch / sumExp) * 100),
    protect: Math.round((exps.protect / sumExp) * 100),
  };

  const ranked = (Object.entries(probabilities) as [CompArchetype5Id, number][]).sort(
    (a, b) => b[1] - a[1]
  );
  const predictedComp = ranked[0][0];
  const confidencePct =
    enemyHeroes.length === 0 && enemyBanHeroes.length === 0
      ? 20
      : clampVal(ranked[0][1], 22, 95);

  const counterComps = getCounterCompsFor(predictedComp);
  const sideWord = enemySide === 'blue' ? 'Blue' : 'Red';
  const counterHeadline =
    enemyHeroes.length === 0 && enemyBanHeroes.length === 0
      ? `Awaiting ${sideWord} picks/bans — open with high-flex anchors until enemy comp reveals.`
      : `Counter ${sideWord}’s ${COMP5_SHORT[predictedComp]} (${confidencePct}%) with ${COMP5_SHORT[counterComps[0]]} or ${COMP5_SHORT[counterComps[1]]}!`;

  // Pick top 4 available counter-comp heroes across your open lanes
  const openYourLanes = new Set<Lane>(
    yourSlots.filter((s) => !s.heroId).map((s) => s.lane)
  );
  const targetLanes = openYourLanes.size > 0 ? openYourLanes : new Set<Lane>(LANES);

  const candidateCounters = [...heroMap.values()]
    .filter((h) => !allTakenIds.has(h.id) && h.stats[bracket].tier !== 'Trap')
    .map((h) => {
      const fit = getHeroCompCounterFit(h, counterComps);
      const bestOpenLane =
        h.lanes.find((l) => targetLanes.has(l)) ??
        [...targetLanes].sort(
          (a, b) =>
            getHeroLaneCompatibility(h, b, bracket).compatibilityPct -
            getHeroLaneCompatibility(h, a, bracket).compatibilityPct
        )[0];
      const compat = getHeroLaneCompatibility(h, bestOpenLane, bracket);
      const mpi = h.stats[bracket].powerIndex ?? 58;
      const total = fit.score * 0.52 + mpi * 0.32 + compat.compatibilityPct * 0.16;
      return { hero: h, lane: bestOpenLane, compStyle: fit.bestStyle, fitScore: fit.score, total };
    })
    .filter((x) => x.fitScore >= 60)
    .sort((a, b) => b.total - a.total)
    .slice(0, 4)
    .map((x) => ({
      heroId: x.hero.id,
      heroName: x.hero.name,
      lane: x.lane,
      compStyle: x.compStyle,
      reason: `${COMP5_SHORT[x.compStyle]} counter vs ${COMP5_SHORT[predictedComp]}`,
    }));

  return {
    enemySide,
    predictedComp,
    predictedLabel: COMP5_LABELS[predictedComp],
    confidencePct,
    probabilities,
    clues: clues.slice(0, 4),
    counterComps,
    counterHeadline,
    recommendedCounterHeroes: candidateCounters,
  };
}

/**
 * Lav's Complete B1–R5 Tournament Slot Rulebook:
 * Defines what EVERY Ban and Pick turn in MPL 2-phase drafting is supposed to accomplish.
 */
function buildTournamentSlotRules(params: {
  userSide: TeamSide;
  activeTarget: ActiveTarget | null;
  blueBansCount: number;
  redBansCount: number;
  bluePicksCount: number;
  redPicksCount: number;
}): { activeSlotRule: SlotRoleRule; allSlotRules: SlotRoleRule[] } {
  const { userSide, activeTarget, blueBansCount, redBansCount, bluePicksCount, redPicksCount } =
    params;

  // Determine active slot code from activeTarget or current draft progression
  let currentCode = 'B-B1..B3';
  if (activeTarget) {
    if (activeTarget.type === 'ban') {
      if (activeTarget.index <= 2) {
        currentCode = activeTarget.side === 'blue' ? 'B-B1..B3' : 'R-B1..B3';
      } else {
        currentCode = activeTarget.side === 'red' ? 'R-B4..B5' : 'B-B4..B5';
      }
    } else {
      if (activeTarget.side === 'blue') {
        if (activeTarget.index === 0) currentCode = 'B1';
        else if (activeTarget.index <= 2) currentCode = 'B2–B3';
        else currentCode = 'B4–B5';
      } else {
        if (activeTarget.index <= 1) currentCode = 'R1–R2';
        else if (activeTarget.index === 2) currentCode = 'R3';
        else if (activeTarget.index === 3) currentCode = 'R4';
        else currentCode = 'R5';
      }
    }
  } else {
    const totalPicks = bluePicksCount + redPicksCount;
    const totalBans = blueBansCount + redBansCount;
    if (totalPicks === 0 && totalBans < 6) {
      currentCode = blueBansCount <= redBansCount ? 'B-B1..B3' : 'R-B1..B3';
    } else if (totalPicks === 0) currentCode = 'B1';
    else if (totalPicks <= 2) currentCode = 'R1–R2';
    else if (totalPicks <= 4) currentCode = 'B2–B3';
    else if (totalPicks === 5) currentCode = 'R3';
    else if (totalBans < 10 && totalPicks === 6) {
      currentCode = redBansCount <= blueBansCount ? 'R-B4..B5' : 'B-B4..B5';
    } else if (totalPicks === 6) currentCode = 'R4';
    else if (totalPicks <= 8) currentCode = 'B4–B5';
    else currentCode = 'R5';
  }

  const defs: Omit<SlotRoleRule, 'isCurrentTurn' | 'isYourTurn'>[] = [
    {
      code: 'B-B1..B3',
      side: 'blue',
      type: 'ban',
      phase: 'phase1',
      title: 'Blue Phase-1 Bans (OP Control & Bait)',
      objective: 'Ban enemy comfort/flex monsters OR leave 2 OP picks open so Blue guarantees 1 at B1.',
      doRule: 'Ban counters to your planned B1 anchor; use "Leave 2 OP Open" when 2+ S+ titans are up.',
      avoidRule: 'Never waste all 3 bans removing every OP hero if you want first-pick leverage.',
    },
    {
      code: 'R-B1..B3',
      side: 'red',
      type: 'ban',
      phase: 'phase1',
      title: 'Red Phase-1 Bans (Deny Unfair B1)',
      objective: 'Prevent Blue from getting a free, unanswerable #1 meta titan at B1.',
      doRule: 'Ban the single most broken S+ priority (e.g. Hirara/Freya/Atlas/Masha) or leave 2+ up to trade at R1–R2.',
      avoidRule: 'Never leave exactly 1 broken hero open — Blue will snap it at B1 for free.',
    },
    {
      code: 'B1',
      side: 'blue',
      type: 'pick',
      phase: 'phase1',
      title: 'Blue Pick 1 (Uncounterable Anchor / Flex)',
      objective: 'Secure the strongest Meta Anchor or Multi-Lane Flex while hiding your exact comp & lanes.',
      doRule: 'Prioritize blind-safe Roam/Mid/Jungle or 2-lane MPL flexes (Minotaur, Kalea, Hirara, Zhuxin, Harith).',
      avoidRule: 'NEVER blind-pick a counter-sensitive EXP or immobile Gold Lane at B1.',
    },
    {
      code: 'R1–R2',
      side: 'red',
      type: 'pick',
      phase: 'phase1',
      title: 'Red Picks 1–2 (Synergy Pair & Deny)',
      objective: 'Answer B1 with two synergistic heroes together and steal Blue’s best combo partner.',
      doRule: 'Lock a Roam+Mid or Jungle+Roam duo that keeps your EXP & Gold hidden for Phase 2.',
      avoidRule: 'Do not reveal both sidelanes (EXP + Gold) in R1–R2 — you throw away Red’s counter advantage.',
    },
    {
      code: 'B2–B3',
      side: 'blue',
      type: 'pick',
      phase: 'phase1',
      title: 'Blue Picks 2–3 (Core Spine & Comp Lock)',
      objective: 'Establish your core 3-man spine (Mid/Jungle/Roam) and punish any early Red lane reveal.',
      doRule: 'Counter any lane Red already showed in R1–R2; hold your most counterable sidelane until B4–B5.',
      avoidRule: 'Avoid revealing a fragile win-condition without banning its hard counter in Phase 2.',
    },
    {
      code: 'R3',
      side: 'red',
      type: 'pick',
      phase: 'phase1',
      title: 'Red Pick 3 (Phase-1 Bridge & Disguise)',
      objective: 'Complete your 3-man core while holding R4 and R5 open for double sidelane counters.',
      doRule: 'Lock a blind-safe Mid/Jungle/Flex so Blue cannot pinch your remaining 2 roles in Phase-2 bans.',
      avoidRule: 'Do not leave two low-pool roles open at once or Blue B4–B5 will pinch you out.',
    },
    {
      code: 'R-B4..B5',
      side: 'red',
      type: 'ban',
      phase: 'phase2',
      title: 'Red Phase-2 Bans (Pinch Blue & Protect Comp)',
      objective: 'Red bans FIRST in Phase 2 — choke Blue’s remaining open roles & ban counters to R1–R3.',
      doRule: 'Target the 2 lanes Blue hasn’t picked yet (Role Pinch) + remove enemy comp counters (e.g. Diggie/Lolita).',
      avoidRule: 'Never ban a lane Blue already filled in Phase 1.',
    },
    {
      code: 'B-B4..B5',
      side: 'blue',
      type: 'ban',
      phase: 'phase2',
      title: 'Blue Phase-2 Bans (Shield B1–B3 & Deny R5)',
      objective: 'Eliminate the deadliest R4/R5 counter-picks to your revealed 3-man core.',
      doRule: 'Ban direct counters to your B1–B3 win condition AND pinch Red’s remaining open sidelane.',
      avoidRule: 'Never leave a free R5 hard-counter (e.g. Phoveus vs dash, Diggie vs Atlas) unbanned.',
    },
    {
      code: 'R4',
      side: 'red',
      type: 'pick',
      phase: 'phase2',
      title: 'Red Pick 4 (Counter Reveal / Anti-Pinch)',
      objective: 'Counter one of Blue’s revealed Phase-1 lanes OR secure the last S-tier hero in a pinched role.',
      doRule: 'Pick the lane Blue already showed (or the pinched role), saving R5 for whichever lane Blue hides.',
      avoidRule: 'Do not blind-pick your EXP lane at R4 if Blue hasn’t shown EXP yet.',
    },
    {
      code: 'B4–B5',
      side: 'blue',
      type: 'pick',
      phase: 'phase2',
      title: 'Blue Picks 4–5 (Final Counters & 5-Box Fix)',
      objective: 'Counter Red’s R1–R4 revealed lanes and close every missing 5-Box Checklist gap.',
      doRule: 'Counter Red’s R4 lane directly; pick a blind-safe hero in whichever single lane Red holds for R5!',
      avoidRule: 'Do not pick a brittle, easily hard-countered hero into Red’s unrevealed R5 lane.',
    },
    {
      code: 'R5',
      side: 'red',
      type: 'pick',
      phase: 'phase2',
      title: 'Red Pick 5 (Guaranteed Counter Closer)',
      objective: 'All 5 Blue heroes are revealed — zero blind-pick risk. Lock the match-winning counter!',
      doRule: 'Counter Blue’s lane opponent AND complete the 5-Comp Counter Matrix (e.g. Catch/Protect vs Engage).',
      avoidRule: 'Never autopilot a comfort pick when a 65%+ lane + comp hard counter is wide open.',
    },
  ];

  const allSlotRules: SlotRoleRule[] = defs.map((d) => ({
    ...d,
    isCurrentTurn: d.code === currentCode,
    isYourTurn: d.side === userSide,
  }));

  const activeSlotRule =
    allSlotRules.find((r) => r.isCurrentTurn) ?? allSlotRules[0];

  return { activeSlotRule, allSlotRules };
}

/**
 * Probabilistic Enemy Position Forecaster:
 * Because in live tournament drafting we NEVER know with 100% certainty which lane an enemy
 * flex pick (e.g. Minotaur, Kalea, Harith, Lukas) will actually play until the match loads,
 * this infers each locked enemy hero's predicted lane probability % + alternate flex lane %.
 */
export function forecastEnemyPositions(
  enemySlots: DraftSlot[],
  heroMap: Map<string, Hero>,
  bracket: RankBracket
): EnemyPositionForecast[] {
  const locked = enemySlots
    .map((s) => ({ slot: s, hero: s.heroId ? heroMap.get(s.heroId) ?? null : null }))
    .filter((x): x is { slot: DraftSlot; hero: Hero } => x.hero !== null);

  if (locked.length === 0) return [];

  // Score each locked enemy across all 5 lanes using live MPL role pools + lane compatibility
  const rawProbs = locked.map(({ hero }) => {
    const scores = LANES.map((lane) => {
      const compat = getHeroLaneCompatibility(hero, lane, bracket);
      const mplPicks = hero.proTournament?.mplLanes?.[lane]?.picks ?? 0;
      const primaryBoost = hero.lanes[0] === lane ? 10 : hero.lanes.includes(lane) ? 4 : 0;
      const mplBoost = mplPicks >= 3 ? Math.min(10, Math.log2(mplPicks + 1) * 2.1) : 0;
      return { lane, score: compat.compatibilityPct * 0.55 + primaryBoost + mplBoost };
    });
    const maxS = Math.max(...scores.map((s) => s.score));
    const exps = scores.map((s) => ({ lane: s.lane, w: Math.exp((s.score - maxS) / 6.5) }));
    const sumW = exps.reduce((a, b) => a + b.w, 0) || 1;
    const probs = exps
      .map((e) => ({ lane: e.lane, pct: Math.round((e.w / sumW) * 100) }))
      .sort((a, b) => b.pct - a.pct);
    return { hero, probs };
  });

  // Resolve lane collisions cleanly (highest-confidence specialist claims lane first)
  const sorted = [...rawProbs].sort((a, b) => b.probs[0].pct - a.probs[0].pct);
  const claimed = new Set<Lane>();
  const resolved = new Map<string, EnemyPositionForecast>();

  for (const item of sorted) {
    const primary = item.probs.find((p) => !claimed.has(p.lane)) ?? item.probs[0];
    claimed.add(primary.lane);
    const alt = item.probs.find((p) => p.lane !== primary.lane && p.pct >= 12) ?? null;
    resolved.set(item.hero.id, {
      heroId: item.hero.id,
      heroName: item.hero.name,
      predictedLane: primary.lane,
      laneConfidencePct: clampVal(primary.pct, 35, 98),
      altLane: alt ? alt.lane : null,
      altConfidencePct: alt ? alt.pct : 0,
    });
  }

  return locked.map(({ hero }) => resolved.get(hero.id)!);
}

/**
 * Probabilistic Enemy Next-Pick Forecaster:
 * Since we CANNOT know what unrevealed heroes the enemy will pick, this predicts the Top 6 most likely
 * upcoming enemy heroes & positions based on:
 *   1. Open enemy lanes (not yet covered by enemyPositionForecasts)
 *   2. Predicted enemy 5-Comp archetype (Poke / Engage / Split / Catch / Protect)
 *   3. Direct counter threat against YOUR already-revealed picks
 *   4. Synergy with enemy's already-revealed picks + live 698-game MPL contest & MPI
 */
export function forecastNextEnemyPicks(params: {
  enemySlots: DraftSlot[];
  yourSlots: DraftSlot[];
  allTakenIds: Set<string>;
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
  enemyCompPrediction: EnemyCompPrediction;
  enemyPositionForecasts: EnemyPositionForecast[];
}): PredictedNextEnemyThreat[] {
  const {
    enemySlots,
    yourSlots,
    allTakenIds,
    heroMap,
    bracket,
    enemyCompPrediction,
    enemyPositionForecasts,
  } = params;

  const enemyLockedCount = enemySlots.filter((s) => s.heroId).length;
  if (enemyLockedCount >= 5) return [];

  const claimedEnemyLanes = new Set<Lane>(
    enemyPositionForecasts.filter((f) => f.laneConfidencePct >= 55).map((f) => f.predictedLane)
  );
  const openEnemyLanes = LANES.filter((l) => !claimedEnemyLanes.has(l));
  const targetLanes = openEnemyLanes.length > 0 ? openEnemyLanes : LANES;

  const yourHeroes = yourSlots
    .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
    .filter((h): h is Hero => h !== null);
  const enemyHeroes = enemySlots
    .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
    .filter((h): h is Hero => h !== null);

  const available = [...heroMap.values()].filter(
    (h) => !allTakenIds.has(h.id) && h.stats[bracket].tier !== 'Trap'
  );

  const scored: {
    hero: Hero;
    lane: Lane;
    logit: number;
    compStyle: CompArchetype5Id;
    reason: string;
  }[] = [];

  for (const lane of targetLanes) {
    const laneCands = available.filter(
      (h) => getHeroLaneCompatibility(h, lane, bracket).compatibilityPct >= 82
    );
    for (const cand of laneCands) {
      const st = cand.stats[bracket];
      const mpi = st.powerIndex ?? 58;
      const mplContest = cand.proTournament?.contestRate ?? 0;
      const aff = scoreHeroComp5Affinities(cand);
      const compFit = aff[enemyCompPrediction.predictedComp];

      let counterBonus = 0;
      let counteredAlly: string | null = null;
      for (const ally of yourHeroes) {
        const emp = cand.empiricalCounters?.[ally.id];
        const staticHit = cand.strongAgainst.includes(ally.id) || ally.weakAgainst.includes(cand.id);
        if (typeof emp === 'number' && emp >= 1.5) {
          const pts = emp * 3.2;
          if (pts > counterBonus) {
            counterBonus = pts;
            counteredAlly = ally.name;
          }
        } else if (staticHit && counterBonus < 8) {
          counterBonus = 8;
          counteredAlly = ally.name;
        }
      }

      let synBonus = 0;
      let synPartner: string | null = null;
      for (const eh of enemyHeroes) {
        if (cand.synergiesWith.includes(eh.id) || eh.synergiesWith.includes(cand.id)) {
          synBonus += 6;
          synPartner = eh.name;
        }
      }

      const logit =
        mpi * 0.44 +
        Math.min(24, mplContest * 0.28) +
        compFit * 0.28 +
        counterBonus +
        Math.min(12, synBonus);

      const reasonParts: string[] = [];
      if (counteredAlly) reasonParts.push(`Counters your ${counteredAlly}`);
      if (compFit >= 64) reasonParts.push(`Fits ${COMP5_SHORT[enemyCompPrediction.predictedComp]}`);
      if (synPartner) reasonParts.push(`Pairs w/ ${synPartner}`);
      if (reasonParts.length === 0) {
        reasonParts.push(mplContest >= 25 ? `MPL ${Math.round(mplContest)}% staple` : `Top ${lane} MPI ${Math.round(mpi)}`);
      }

      scored.push({
        hero: cand,
        lane,
        logit,
        compStyle: enemyCompPrediction.predictedComp,
        reason: reasonParts.slice(0, 2).join(' · '),
      });
    }
  }

  // Deduplicate by heroId (keep highest logit lane) and softmax top 12 into realistic % probabilities
  const bestByHero = new Map<string, (typeof scored)[number]>();
  for (const row of scored) {
    const prev = bestByHero.get(row.hero.id);
    if (!prev || row.logit > prev.logit) bestByHero.set(row.hero.id, row);
  }
  const topPool = [...bestByHero.values()].sort((a, b) => b.logit - a.logit).slice(0, 12);
  if (topPool.length === 0) return [];

  const maxLogit = topPool[0].logit;
  const weights = topPool.map((r) => Math.exp((r.logit - maxLogit) / 9.5));
  const sumW = weights.reduce((a, b) => a + b, 0) || 1;

  return topPool.slice(0, 6).map((row, idx) => ({
    heroId: row.hero.id,
    heroName: row.hero.name,
    predictedLane: row.lane,
    probabilityPct: clampVal(Math.round((weights[idx] / sumW) * 100), 5, 48),
    compStyle: row.compStyle,
    reason: row.reason,
  }));
}

/**
 * Guaranteed Lane-Win Pick-Order Formula (Probabilistic + 5-Player Roster Aware!):
 * Computes PickNow(L) for every lane on `userSide`:
 *   PickNow(L) = 42 + R_opp(L)*P(enemyLane) + S_blind(L) + P_scarcity(L) + C_comp(L) + PlayerReadiness(L) - V_counter(L) - PredictedRisk(L)
 */
function computeLaneTimingPlan(params: {
  userSide: TeamSide;
  yourSlots: DraftSlot[];
  enemySlots: DraftSlot[];
  allTakenIds: Set<string>;
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
  enemyCompPrediction: EnemyCompPrediction;
  yourBlueprint: TeamProBlueprint;
  enemyPositionForecasts: EnemyPositionForecast[];
  predictedNextEnemyPicks: PredictedNextEnemyThreat[];
  teamRoster?: TournamentTeamRoster | null;
  activeTargetComp?: CompArchetype5Id;
}): LaneTimingRecommendation[] {
  const {
    yourSlots,
    enemySlots,
    allTakenIds,
    heroMap,
    bracket,
    enemyCompPrediction,
    yourBlueprint,
    enemyPositionForecasts,
    predictedNextEnemyPicks,
    teamRoster,
    activeTargetComp,
  } = params;

  const yourLockedHeroes = yourSlots
    .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
    .filter((h): h is Hero => h !== null);
  const yourPhysCount = yourLockedHeroes.filter((h) => h.damageType === 'Physical').length;
  const yourMagicCount = yourLockedHeroes.filter((h) => h.damageType === 'Magic').length;
  const needsMagicSplit = yourLockedHeroes.length >= 2 && yourMagicCount === 0 && yourPhysCount >= 2;
  const needsPhysSplit = yourLockedHeroes.length >= 2 && yourPhysCount === 0 && yourMagicCount >= 2;

  const yourLockedCount = yourSlots.filter((s) => s.heroId).length;
  const enemyLockedCount = enemySlots.filter((s) => s.heroId).length;
  const isLatePhase = yourLockedCount >= 3 || enemyLockedCount >= 4;

  const BLIND_VULN_PENALTY: Record<Lane, number> = {
    EXP: 26,
    Gold: 22,
    Jungle: 12,
    Mid: 5,
    Roam: 3,
  };
  const BLIND_VULN_LABEL: Record<Lane, 'Low' | 'Medium' | 'High'> = {
    EXP: 'High',
    Gold: 'High',
    Jungle: 'Medium',
    Mid: 'Low',
    Roam: 'Low',
  };

  const allAvailable = [...heroMap.values()].filter(
    (h) => !allTakenIds.has(h.id) && h.stats[bracket].tier !== 'Trap'
  );

  const missingFrontline = !yourBlueprint.checklist.find((b) => b.id === 'frontline')?.passed;
  const missingEngage = !yourBlueprint.checklist.find((b) => b.id === 'engage')?.passed;
  const missingPeel = !yourBlueprint.checklist.find((b) => b.id === 'peel')?.passed;

  const results: LaneTimingRecommendation[] = LANES.map((lane) => {
    const yourSlot = yourSlots.find((s) => s.lane === lane && s.heroId);
    // Match enemy hero probabilistically via enemyPositionForecasts (or fallback to slot assignment)
    const forecastForLane = enemyPositionForecasts.find((f) => f.predictedLane === lane) ?? null;
    const enemySlotDirect = enemySlots.find((s) => s.lane === lane && s.heroId);
    const enemyHero = forecastForLane
      ? heroMap.get(forecastForLane.heroId) ?? null
      : enemySlotDirect?.heroId
        ? heroMap.get(enemySlotDirect.heroId) ?? null
        : null;
    const enemyLaneProbPct = forecastForLane
      ? forecastForLane.laneConfidencePct
      : enemyHero
        ? 85
        : 0;

    const lanePool = allAvailable.filter((h) => {
      const compat = getHeroLaneCompatibility(h, lane, bracket);
      return compat.compatibilityPct >= 80;
    });
    const topPoolCount = lanePool.filter((h) => (h.stats[bracket].powerIndex ?? 55) >= 62).length;

    if (yourSlot && yourSlot.heroId) {
      const lockedHero = heroMap.get(yourSlot.heroId);
      const lockedReadiness = computePlayerHeroReadiness(teamRoster, lane, yourSlot.heroId);
      return {
        lane,
        status: 'LOCKED',
        pickNowScore: 0,
        enemyRevealedHero: enemyHero?.name ?? null,
        enemyRevealedHeroId: enemyHero?.id ?? null,
        enemyLaneProbPct,
        poolScarcityCount: topPoolCount,
        blindVulnerability: BLIND_VULN_LABEL[lane],
        predictedWinProbIfPickedNow: 50,
        topHeroSuggestion: lockedHero
          ? { heroId: lockedHero.id, heroName: lockedHero.name, reason: 'Already locked' }
          : null,
        playerReadiness: lockedReadiness,
        predictedThreatNote: null,
        formulaBreakdown: `Locked: ${lockedHero?.name ?? yourSlot.heroId}`,
        verdictText: `Locked ${lockedHero?.name ?? yourSlot.heroId}`,
      };
    }

    // Evaluate best available hero for this lane RIGHT NOW (fusing MPI + Matchup + 5-Player Readiness + EV vs Predicted Next Enemies!)
    let bestHero: Hero | null = null;
    let bestHeroEdge = -Infinity;
    let bestWinProb = 54;
    let bestReason = '';
    let bestReadiness: PlayerHeroReadiness | null = null;
    let bestThreatNote: string | null = null;
    let bestPredictedRisk = 0;

    for (const cand of lanePool) {
      const mpi = cand.stats[bracket].powerIndex ?? 58;
      const compat = getHeroLaneCompatibility(cand, lane, bracket);
      const compFit = getHeroCompCounterFit(cand, enemyCompPrediction.counterComps);
      const targetCompAffinity = activeTargetComp
        ? scoreHeroComp5Affinities(cand)[activeTargetComp]
        : compFit.score;
      const targetCompLift = activeTargetComp
        ? (targetCompAffinity - 55) * 0.28
        : compFit.score * 0.22;
      const isFlex = cand.lanes.length >= 2 || compat.isTournamentFlex;
      const readiness = computePlayerHeroReadiness(teamRoster, lane, cand.id);
      const readinessLift = readiness ? readiness.scoreDelta * 0.85 : 0;

      // Ally empirical synergy + damage-split balance lift!
      let allySynergyLift = 0;
      for (const ally of yourLockedHeroes) {
        const empSyn = cand.empiricalSynergies?.[ally.id] ?? ally.empiricalSynergies?.[cand.id];
        if (typeof empSyn === 'number') {
          allySynergyLift += clampVal(empSyn * 1.4, -6, 6);
        } else if (cand.synergiesWith.includes(ally.id) || ally.synergiesWith.includes(cand.id)) {
          allySynergyLift += 3;
        }
      }
      allySynergyLift = clampVal(allySynergyLift, -8, 10);
      const dmgSplitLift =
        (needsMagicSplit && cand.damageType === 'Magic') || (needsPhysSplit && cand.damageType === 'Physical')
          ? 7
          : (needsMagicSplit && cand.damageType === 'Physical') || (needsPhysSplit && cand.damageType === 'Magic')
            ? -5
            : 0;

      // Probabilistic Expected Threat Risk against Enemy's Top Predicted Next Picks!
      let expectedRisk = 0;
      let topThreatName: string | null = null;
      let topThreatProb = 0;
      for (const pred of predictedNextEnemyPicks) {
        const predHero = heroMap.get(pred.heroId);
        if (!predHero) continue;
        const empThreat = predHero.empiricalCounters?.[cand.id];
        const staticThreat = predHero.strongAgainst.includes(cand.id) || cand.weakAgainst.includes(predHero.id);
        if ((typeof empThreat === 'number' && empThreat >= 1.8) || staticThreat) {
          const severity = typeof empThreat === 'number' && empThreat >= 1.8 ? empThreat * 2.8 : 7.5;
          const weighted = severity * (pred.probabilityPct / 100);
          expectedRisk += weighted;
          if (pred.probabilityPct > topThreatProb) {
            topThreatProb = pred.probabilityPct;
            topThreatName = `${pred.heroName} (${pred.probabilityPct}%)`;
          }
        }
      }
      expectedRisk = Math.min(10, expectedRisk);

      if (enemyHero) {
        const empDirect = cand.empiricalCounters?.[enemyHero.id];
        const empRev = enemyHero.empiricalCounters?.[cand.id];
        const empDelta =
          typeof empDirect === 'number' && typeof empRev === 'number'
            ? (empDirect - empRev) / 2
            : typeof empDirect === 'number'
              ? empDirect
              : typeof empRev === 'number'
                ? -empRev
                : 0;
        const staticCounter =
          (cand.strongAgainst.includes(enemyHero.id) ? 1 : 0) +
          (enemyHero.weakAgainst.includes(cand.id) ? 1 : 0) -
          (enemyHero.strongAgainst.includes(cand.id) ? 1.2 : 0) -
          (cand.weakAgainst.includes(enemyHero.id) ? 1.2 : 0);

        const matchupPts = empDelta * 3.2 + staticCounter * 7.5;
        const score =
          matchupPts * 1.35 +
          mpi * 0.45 +
          targetCompLift +
          allySynergyLift +
          dmgSplitLift +
          compat.compatibilityPct * 0.14 +
          readinessLift -
          expectedRisk * 0.8;

        if (score > bestHeroEdge) {
          bestHeroEdge = score;
          bestHero = cand;
          bestReadiness = readiness;
          bestPredictedRisk = Math.round(expectedRisk);
          bestThreatNote = topThreatName ? `Watch predicted enemy: ${topThreatName}` : null;
          bestWinProb = clampVal(
            Math.round(52 + matchupPts * 1.0 + (mpi - 58) * 0.16 + (readiness ? readiness.scoreDelta * 0.35 : 0)),
            46,
            82
          );
          bestReason =
            readiness && readiness.confidence >= 4
              ? `${readiness.badgeText} · counters ${enemyHero.name}`
              : empDelta >= 1.5
                ? `+${empDelta.toFixed(1)}% GMS counter vs ${enemyHero.name} · ${COMP5_SHORT[compFit.bestStyle]}`
                : staticCounter > 0
                  ? `Direct counter vs ${enemyHero.name} · MPI ${Math.round(mpi)}`
                  : `Strongest ${lane} answer vs ${enemyHero.name} · MPI ${Math.round(mpi)}`;
        }
      } else {
        const blindSafety = cand.blindPickScore ?? (isFlex ? 80 : 66);
        const flexLift = isFlex ? 12 : 0;
        const score =
          blindSafety * 0.62 +
          mpi * 0.52 +
          flexLift +
          targetCompLift +
          allySynergyLift +
          dmgSplitLift +
          readinessLift -
          expectedRisk * 1.1;

        if (score > bestHeroEdge) {
          bestHeroEdge = score;
          bestHero = cand;
          bestReadiness = readiness;
          bestPredictedRisk = Math.round(expectedRisk);
          bestThreatNote = topThreatName ? `Predicted enemy threat: ${topThreatName}` : null;
          bestWinProb = clampVal(
            Math.round(50 + (mpi - 58) * 0.2 + (isFlex ? 3 : 0) + (readiness ? readiness.scoreDelta * 0.32 : 0) - expectedRisk * 0.5),
            45,
            72
          );
          bestReason =
            readiness && readiness.confidence >= 4
              ? `${readiness.badgeText} · ${isFlex ? 'Flex' : 'Blind-Safe'}`
              : isFlex
                ? `Flex Disguise (${cand.lanes.slice(0, 2).join('/')}) · hides lane · MPI ${Math.round(mpi)}`
                : `Blind-safe anchor (${blindSafety} safe) · MPI ${Math.round(mpi)}`;
        }
      }
    }

    // Compute exact terms of PickNow(L) (probabilistically weighted by enemyLaneProbPct!)
    const rOpp = enemyHero ? Math.round(38 * (enemyLaneProbPct / 100)) : 0;
    const vCounter = enemyHero
      ? Math.round(BLIND_VULN_PENALTY[lane] * Math.max(0, (100 - enemyLaneProbPct) / 100) * 0.5)
      : Math.round(BLIND_VULN_PENALTY[lane] * (isLatePhase ? 0.45 : 1.0));
    const pScarcity = topPoolCount <= 2 ? 22 : topPoolCount <= 4 ? 14 : topPoolCount <= 6 ? 6 : 0;
    const sBlind = enemyHero
      ? clampVal(Math.round((bestWinProb - 52) * 0.85), 0, 18)
      : bestHero && (bestHero.lanes.length >= 2 || getHeroLaneCompatibility(bestHero, lane, bracket).isTournamentFlex)
        ? 11
        : 4;
    const rosterBonus = bestReadiness ? clampVal(Math.round(bestReadiness.scoreDelta * 0.4), -5, 8) : 0;
    let cComp = 0;
    if ((lane === 'Roam' || lane === 'EXP') && (missingFrontline || missingEngage)) cComp += 7;
    if (lane === 'Roam' && missingPeel && (activeTargetComp === 'protect' || enemyCompPrediction.counterComps.includes('protect'))) cComp += 8;
    if (lane === 'Mid' && (yourLockedCount <= 2 || needsMagicSplit)) cComp += 6;
    if (lane === 'Jungle' && activeTargetComp === 'catch' && yourLockedCount <= 2) cComp += 5;
    if (lane === 'Gold' && needsPhysSplit && yourLockedCount >= 2) cComp += 5;

    const pickNowScore = clampVal(
      Math.round(42 + rOpp + sBlind + pScarcity + cComp + rosterBonus - vCounter - bestPredictedRisk),
      12,
      99
    );

    let status: LaneTimingRecommendation['status'];
    let verdictText: string;
    if (enemyHero && enemyLaneProbPct >= 50) {
      status = 'PICK_NOW_COUNTER';
      verdictText =
        enemyLaneProbPct >= 80
          ? `PICK NOW — Enemy predicted ${enemyHero.name} (${enemyLaneProbPct}%)! ${bestWinProb}% lane counter open.`
          : `COUNTER WINDOW — Enemy ${enemyHero.name} likely ${lane} (${enemyLaneProbPct}%, watch flex)! ${bestWinProb}% edge.`;
    } else if (pScarcity >= 14) {
      status = 'PICK_NOW_SAFE';
      verdictText = `PICK NOW (Anti-Pinch) — Only ${topPoolCount} top-tier ${lane} heroes left before enemy bans choke it.`;
    } else if (vCounter >= 18) {
      status = 'WAIT_FOR_ENEMY';
      verdictText = `WAIT FOR ENEMY ${lane.toUpperCase()} — High blind risk (-${vCounter}). Hold until enemy commits or flex-bait!`;
    } else if (bestHero && (bestHero.lanes.length >= 2 || getHeroLaneCompatibility(bestHero, lane, bracket).isTournamentFlex)) {
      status = 'FLEX_BAIT';
      verdictText = `SAFE FLEX OPEN — Lock ${bestHero.name} to anchor core & disguise lanes.`;
    } else {
      status = 'PICK_NOW_SAFE';
      verdictText = `SAFE EARLY PICK — Low blind counter-risk; anchors your comp spine safely.`;
    }

    const parts: string[] = [];
    if (rOpp > 0) parts.push(`+${rOpp} Enemy ${lane} (${enemyLaneProbPct}% prob)`);
    if (sBlind > 0) parts.push(enemyHero ? `+${sBlind} Counter Edge` : `+${sBlind} Flex/Blind Safe`);
    if (rosterBonus !== 0) parts.push(`${rosterBonus > 0 ? '+' : ''}${rosterBonus} Player Ready`);
    if (pScarcity > 0) parts.push(`+${pScarcity} Pool Pinch`);
    if (cComp > 0) parts.push(`+${cComp} Comp Need`);
    if (vCounter > 0) parts.push(`-${vCounter} Blind Risk`);
    if (bestPredictedRisk > 0) parts.push(`-${bestPredictedRisk} Predicted Counter Risk`);

    return {
      lane,
      status,
      pickNowScore,
      enemyRevealedHero: enemyHero?.name ?? null,
      enemyRevealedHeroId: enemyHero?.id ?? null,
      enemyLaneProbPct,
      poolScarcityCount: topPoolCount,
      blindVulnerability: BLIND_VULN_LABEL[lane],
      predictedWinProbIfPickedNow: bestWinProb,
      topHeroSuggestion: bestHero
        ? { heroId: bestHero.id, heroName: bestHero.name, reason: bestReason }
        : null,
      playerReadiness: bestReadiness,
      predictedThreatNote: bestThreatNote,
      formulaBreakdown: parts.join(' · ') || 'Balanced Priority',
      verdictText,
    };
  });

  return results.sort((a, b) => {
    if (a.status === 'LOCKED' && b.status !== 'LOCKED') return 1;
    if (b.status === 'LOCKED' && a.status !== 'LOCKED') return -1;
    return b.pickNowScore - a.pickNowScore;
  });
}

/**
 * Unified Pro Draft War Room Engine synthesizing Lav's MPL Perfect Draft Guide (8I8pkqUY1kY)
 * + Monkeyplay + Draft Coach:
 *  - 5-Comp Counter Matrix (Poke / Engage / Split / Catch / Protect — 10/10 balanced counter rules)
 *  - Live Enemy Comp Predictor (reads BOTH Picks & Ban Confessions from turn 1!)
 *  - Blue Side (First Pick) vs Red Side (Second Pick) Perspective Toggle
 *  - Complete B1–R5 Every-Slot Ban & Pick Rulebook
 *  - Guaranteed Lane-Win Pick-Order Formula (when to PICK NOW vs WAIT FOR ENEMY)
 */
/**
 * Evaluates all 5 Team Compositions (Poke | Engage | Split | Catch | Protect) for YOUR side
 * with an exact Suitability % combining:
 *   1. Counter Matchup vs Enemy's Current Picks & Ban Confessions (5-Comp Counter Matrix)
 *   2. Compatibility with YOUR 5-Player Team Info Drop (signature/confident heroes!)
 *   3. Fit with YOUR Already-Locked Picks
 * Also produces the Top 5 Best Recommended Picks suited to your chosen/auto comp with
 * explicit Team-Drop compatibility flags!
 */
function evaluateCompDeciderAndPicks(params: {
  selectedCompMode: DesiredCompSelection;
  yourSlots: DraftSlot[];
  enemyCompPrediction: EnemyCompPrediction;
  yourBlueprint: TeamProBlueprint;
  allTakenIds: Set<string>;
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
  teamRoster?: TournamentTeamRoster | null;
}): {
  activeTargetComp: CompArchetype5Id;
  compOptions: CompOptionSuitability[];
  compBestPicks: CompRecommendedPick[];
} {
  const {
    selectedCompMode,
    yourSlots,
    enemyCompPrediction,
    yourBlueprint,
    allTakenIds,
    heroMap,
    bracket,
    teamRoster,
  } = params;

  const yourLockedCount = yourSlots.filter((s) => s.heroId).length;
  const hasEnemySignals =
    enemyCompPrediction.clues.length > 0 || enemyCompPrediction.confidencePct > 22;

  const openYourLanes = LANES.filter((l) => !yourSlots.some((s) => s.lane === l && s.heroId));
  const targetLanes = openYourLanes.length > 0 ? openYourLanes : LANES;

  // Evaluate suitability % for each of the 5 comps
  const compOptions: CompOptionSuitability[] = COMP5_IDS.map((cid) => {
    // 1. Expected counter score against the enemy's FULL 5-comp probability distribution!
    let expectedMatrixEdge = 0;
    for (const enemyCid of COMP5_IDS) {
      const p = (enemyCompPrediction.probabilities[enemyCid] ?? 20) / 100;
      if (comp5Beats(cid, enemyCid)) expectedMatrixEdge += 28 * p;
      else if (comp5Beats(enemyCid, cid)) expectedMatrixEdge -= 24 * p;
    }
    const enemyCounterScore = hasEnemySignals ? Math.round(expectedMatrixEdge) : 0;

    // 2. Compatibility with YOUR 5-Player Team Info Drop (if enabled & populated!)
    let rosterDropFitPct = 62;
    let rosterMatchedCount = 0;
    if (teamRoster && teamRoster.enabled) {
      let fitSum = 0;
      let lanesWithPool = 0;
      for (const lane of LANES) {
        const pool = teamRoster.players[lane]?.heroPool ?? [];
        if (pool.length === 0) continue;
        lanesWithPool++;
        let bestLaneFit = 40;
        for (const entry of pool) {
          if (allTakenIds.has(entry.heroId) && !yourSlots.some((s) => s.heroId === entry.heroId)) {
            continue;
          }
          const h = heroMap.get(entry.heroId);
          if (!h) continue;
          const aff = scoreHeroComp5Affinities(h)[cid];
          const confWeight = entry.confidence >= 4 ? 1.08 : entry.confidence <= 2 ? 0.72 : 1.0;
          const eff = clampVal(Math.round(aff * confWeight), 20, 99);
          if (eff > bestLaneFit) bestLaneFit = eff;
        }
        fitSum += bestLaneFit;
        if (bestLaneFit >= 65) rosterMatchedCount++;
      }
      if (lanesWithPool > 0) {
        rosterDropFitPct = clampVal(Math.round(fitSum / lanesWithPool), 30, 98);
      }
    }

    // 3. Compatibility with YOUR already-locked picks
    const lockedPicksFitPct =
      yourLockedCount > 0 ? yourBlueprint.comp5Scores[cid] : 65;

    // Combined Suitability % (0-99%) + pure Counter-vs-Enemy % (0-99%)
    const counterVsEnemyPct = hasEnemySignals
      ? clampVal(Math.round(52 + expectedMatrixEdge * 1.45), 14, 96)
      : 55;
    const base = 54 + enemyCounterScore * 1.05;
    const rosterAdj = (rosterDropFitPct - 62) * 0.34;
    const lockedAdj = yourLockedCount > 0 ? (lockedPicksFitPct - 55) * 0.36 : 0;
    const suitabilityPct = clampVal(Math.round(base + rosterAdj + lockedAdj), 18, 98);

    const beatsEnemyTop = comp5Beats(cid, enemyCompPrediction.predictedComp);
    const losesEnemyTop = comp5Beats(enemyCompPrediction.predictedComp, cid);

    let verdict: CompOptionSuitability['verdict'];
    if (hasEnemySignals && beatsEnemyTop && suitabilityPct >= 68) {
      verdict = 'Best Counter';
    } else if (suitabilityPct >= 66) {
      verdict = 'Strong Fit';
    } else if (hasEnemySignals && losesEnemyTop && suitabilityPct < 52) {
      verdict = 'Countered Risk';
    } else {
      verdict = 'Playable';
    }

    const reasonParts: string[] = [];
    if (hasEnemySignals && beatsEnemyTop) {
      reasonParts.push(`Counters Enemy ${COMP5_SHORT[enemyCompPrediction.predictedComp]}`);
    } else if (hasEnemySignals && losesEnemyTop) {
      reasonParts.push(`Countered by Enemy ${COMP5_SHORT[enemyCompPrediction.predictedComp]}`);
    }
    if (rosterMatchedCount > 0) {
      reasonParts.push(`Fits ${rosterMatchedCount}/5 Team Drop players`);
    }
    if (yourLockedCount > 0 && lockedPicksFitPct >= 66) {
      reasonParts.push(`Matches your locked picks (${lockedPicksFitPct}%)`);
    }
    if (reasonParts.length === 0) {
      reasonParts.push(`Balanced ${COMP5_SHORT[cid]} gameplan`);
    }

    return {
      compId: cid,
      label: COMP5_LABELS[cid],
      suitabilityPct,
      counterVsEnemyPct,
      enemyCounterScore,
      rosterDropFitPct,
      lockedPicksFitPct,
      verdict,
      reason: reasonParts.join(' · '),
    };
  });

  const sortedBySuitability = [...compOptions].sort((a, b) => b.suitabilityPct - a.suitabilityPct);
  const activeTargetComp: CompArchetype5Id =
    selectedCompMode === 'auto' ? sortedBySuitability[0].compId : selectedCompMode;

  // Build Top 5 Best Recommended Picks specifically suited to `activeTargetComp` + Team Drop!
  const available = [...heroMap.values()].filter(
    (h) => !allTakenIds.has(h.id) && h.stats[bracket].tier !== 'Trap'
  );

  const pickCands: CompRecommendedPick[] = [];
  for (const h of available) {
    const compFitPct = scoreHeroComp5Affinities(h)[activeTargetComp];
    if (compFitPct < 56) continue;

    // Choose best open lane for this hero
    let bestLane: Lane = targetLanes[0];
    let bestLaneScore = -Infinity;
    let bestReadiness: PlayerHeroReadiness | null = null;

    for (const lane of targetLanes) {
      const compat = getHeroLaneCompatibility(h, lane, bracket);
      if (compat.compatibilityPct < 78) continue;
      const readiness = computePlayerHeroReadiness(teamRoster, lane, h.id);
      const lScore = compat.compatibilityPct + (readiness ? readiness.scoreDelta * 1.4 : 0);
      if (lScore > bestLaneScore) {
        bestLaneScore = lScore;
        bestLane = lane;
        bestReadiness = readiness;
      }
    }

    if (bestLaneScore === -Infinity) continue;

    const mpi = h.stats[bracket].powerIndex ?? 58;
    const readinessDelta = bestReadiness ? bestReadiness.scoreDelta : 0;
    const totalScore = clampVal(
      Math.round(compFitPct * 0.46 + mpi * 0.36 + Math.min(95, bestLaneScore) * 0.14 + readinessDelta * 0.65),
      20,
      99
    );

    const contrib = describeHeroCompContribution(h, activeTargetComp);
    pickCands.push({
      heroId: h.id,
      heroName: h.name,
      lane: bestLane,
      compFitPct,
      matchesTeamDrop: Boolean(bestReadiness && bestReadiness.confidence >= 3),
      playerDropBadge: bestReadiness ? bestReadiness.badgeText : null,
      totalScore,
      contributionTitle: contrib.title,
      contributionDetail: contrib.detail,
      reason: bestReadiness
        ? `${COMP5_SHORT[activeTargetComp]} (${compFitPct}%) · ${bestReadiness.badgeText}`
        : `${COMP5_SHORT[activeTargetComp]} (${compFitPct}%) · MPI ${Math.round(mpi)}`,
    });
  }

  const compBestPicks = pickCands
    .sort((a, b) => b.totalScore - a.totalScore)
    .slice(0, 5);

  return {
    activeTargetComp,
    compOptions: sortedBySuitability,
    compBestPicks,
  };
}

/**
 * Generates a 100% YOUR-SIDE BIASED Head Coach Playbook (never neutral, never coaches the enemy!).
 * Automatically flips when you switch Blue (1st Pick) <-> Red (2nd Pick).
 */
function buildBiasedCoachPlaybook(params: {
  userSide: TeamSide;
  yourBlueprint: TeamProBlueprint;
  enemyBlueprint: TeamProBlueprint;
  enemyCompPrediction: EnemyCompPrediction;
  activeTargetComp: CompArchetype5Id;
  laneTimingPlan: LaneTimingRecommendation[];
}): BiasedCoachPlaybook {
  const {
    userSide,
    yourBlueprint,
    enemyBlueprint,
    enemyCompPrediction,
    activeTargetComp,
    laneTimingPlan,
  } = params;

  const yourSideLabel = userSide === 'blue' ? 'Blue Side (1st Pick)' : 'Red Side (2nd Pick)';
  const enemySideLabel = userSide === 'blue' ? 'Enemy Red (2nd Pick)' : 'Enemy Blue (1st Pick)';
  const enemyComp = enemyCompPrediction.predictedComp;
  const beatsEnemy = comp5Beats(activeTargetComp, enemyComp);
  const losesEnemy = comp5Beats(enemyComp, activeTargetComp);

  const nextLaneRec = laneTimingPlan.find((l) => l.status !== 'LOCKED') ?? null;

  const headline = beatsEnemy
    ? `YOUR ADVANTAGE: Build ${COMP5_SHORT[activeTargetComp]} to dismantle ${enemySideLabel}’s predicted ${COMP5_SHORT[enemyComp]} (${enemyCompPrediction.confidencePct}%).`
    : losesEnemy
      ? `PIVOT ALERT: Your ${COMP5_SHORT[activeTargetComp]} is weak into ${enemySideLabel}’s ${COMP5_SHORT[enemyComp]} — pivot to ${COMP5_SHORT[enemyCompPrediction.counterComps[0]]} or ${COMP5_SHORT[enemyCompPrediction.counterComps[1]]}!`
      : `GAMEPLAN FOR ${yourSideLabel.toUpperCase()}: Execute ${COMP5_SHORT[activeTargetComp]} cleanly and punish ${enemySideLabel}’s open gaps.`;

  const yourMissingBoxes = yourBlueprint.checklist
    .filter((b) => !b.passed)
    .map((b) => b.label)
    .slice(0, 2);

  const yourWinCondition = `${yourBlueprint.winConditionClock}${
    yourMissingBoxes.length > 0
      ? ` Still needed before draft ends: ${yourMissingBoxes.join(' + ')}.`
      : ' All 5 pro draft boxes covered!'
  }`;

  const enemyWinCondition =
    enemyBlueprint.classifiedPicks.length > 0
      ? `Enemy wants ${COMP5_LABELS[enemyComp]} — ${enemyBlueprint.winConditionClock}`
      : `Enemy hasn't locked picks yet (leaning ${COMP5_SHORT[enemyComp]} from bans).`;

  const howToDefeatEnemy = `${getComp5MatchupExplanation(
    enemyCompPrediction.counterComps[0],
    enemyComp
  )} Focus on denying their ${COMP5_SHORT[enemyComp]} win window and counter-picking revealed enemy lanes.`;

  return {
    yourSideLabel,
    enemySideLabel,
    headline,
    yourWinCondition,
    enemyWinCondition,
    howToDefeatEnemy,
    recommendedNextLane: nextLaneRec ? nextLaneRec.lane : null,
    recommendedNextLaneReason: nextLaneRec
      ? `${nextLaneRec.lane} (${nextLaneRec.pickNowScore} pts): ${nextLaneRec.verdictText}`
      : 'All 5 of your lanes are locked — execute your win-condition clock!',
  };
}

export function evaluateProDraftFramework(params: {
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
  userSide?: TeamSide;
  blueBans?: (string | null)[];
  redBans?: (string | null)[];
  activeTarget?: ActiveTarget;
  teamRoster?: TournamentTeamRoster | null;
  selectedCompMode?: DesiredCompSelection;
}): ProDraftFrameworkAnalysis {
  const {
    blueSlots,
    redSlots,
    heroMap,
    bracket,
    userSide = 'blue',
    blueBans = [],
    redBans = [],
    activeTarget = null,
    teamRoster = null,
    selectedCompMode = 'auto',
  } = params;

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

  // 1. Evaluate Lav's 5-Comp Tournament Counter Matrix (Blue vs Red)
  let compMatrix: CompMatrixMatchup = {
    blueComp: blue.primaryComp5,
    redComp: red.primaryComp5,
    winner: 'even',
    edgePts: 0,
    headline: 'Draft 2+ heroes per side to unlock the 5-Comp Counter Matrix (Poke · Engage · Split · Catch · Protect)',
    explanation:
      'Engage > Poke & Split · Protect > Engage & Catch · Poke > Protect & Catch · Split > Poke & Protect · Catch > Engage & Split.',
  };

  if (blueCount >= 2 && redCount >= 2) {
    if (comp5Beats(blue.primaryComp5, red.primaryComp5)) {
      const pts = blueCount >= 3 && redCount >= 3 ? 3.5 : 2.0;
      compMatrix = {
        blueComp: blue.primaryComp5,
        redComp: red.primaryComp5,
        winner: 'blue',
        edgePts: pts,
        headline: `Blue Comp Counter: ${COMP5_LABELS[blue.primaryComp5]} counters Red’s ${COMP5_LABELS[red.primaryComp5]}`,
        explanation: getComp5MatchupExplanation(blue.primaryComp5, red.primaryComp5),
      };
    } else if (comp5Beats(red.primaryComp5, blue.primaryComp5)) {
      const pts = blueCount >= 3 && redCount >= 3 ? -3.5 : -2.0;
      compMatrix = {
        blueComp: blue.primaryComp5,
        redComp: red.primaryComp5,
        winner: 'red',
        edgePts: pts,
        headline: `Red Comp Counter: ${COMP5_LABELS[red.primaryComp5]} counters Blue’s ${COMP5_LABELS[blue.primaryComp5]}`,
        explanation: getComp5MatchupExplanation(red.primaryComp5, blue.primaryComp5),
      };
    } else {
      const diff = blue.comp5Scores[blue.primaryComp5] - red.comp5Scores[red.primaryComp5];
      compMatrix = {
        blueComp: blue.primaryComp5,
        redComp: red.primaryComp5,
        winner: 'even',
        edgePts: clampVal(Number((diff * 0.08).toFixed(1)), -2.0, 2.0),
        headline: `Mirror ${COMP5_SHORT[blue.primaryComp5]} Comp Clash`,
        explanation: `Both teams drafted ${COMP5_LABELS[blue.primaryComp5]} — lane counters, 5-box completeness, and execution tempo decide the game.`,
      };
    }
  }

  // 2. Classic 3-Corner Strategy Triangle (retained for compatibility & macro view)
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

  // 3. Predict Enemy Comp (from userSide's perspective!) & Compute Guaranteed Lane-Win Timing Plan
  const enemySide: TeamSide = userSide === 'blue' ? 'red' : 'blue';
  const yourSlots = userSide === 'blue' ? blueSlots : redSlots;
  const enemySlots = userSide === 'blue' ? redSlots : blueSlots;
  const enemyBans = userSide === 'blue' ? redBans : blueBans;
  const yourBlueprint = userSide === 'blue' ? blue : red;

  const allTakenIds = new Set<string>();
  for (const s of blueSlots) if (s.heroId) allTakenIds.add(s.heroId);
  for (const s of redSlots) if (s.heroId) allTakenIds.add(s.heroId);
  for (const id of blueBans) if (id) allTakenIds.add(id);
  for (const id of redBans) if (id) allTakenIds.add(id);

  const enemyCompPrediction = predictEnemyComp({
    enemySide,
    enemySlots,
    enemyBans,
    yourSlots,
    allTakenIds,
    heroMap,
    bracket,
  });

  const { activeSlotRule, allSlotRules } = buildTournamentSlotRules({
    userSide,
    activeTarget,
    blueBansCount: blueBans.filter(Boolean).length,
    redBansCount: redBans.filter(Boolean).length,
    bluePicksCount: blueCount,
    redPicksCount: redCount,
  });

  const enemyPositionForecasts = forecastEnemyPositions(enemySlots, heroMap, bracket);

  const predictedNextEnemyPicks = forecastNextEnemyPicks({
    enemySlots,
    yourSlots,
    allTakenIds,
    heroMap,
    bracket,
    enemyCompPrediction,
    enemyPositionForecasts,
  });

  const enemyBlueprint = userSide === 'blue' ? red : blue;

  const { activeTargetComp, compOptions, compBestPicks } = evaluateCompDeciderAndPicks({
    selectedCompMode,
    yourSlots,
    enemyCompPrediction,
    yourBlueprint,
    allTakenIds,
    heroMap,
    bracket,
    teamRoster,
  });

  const laneTimingPlan = computeLaneTimingPlan({
    userSide,
    yourSlots,
    enemySlots,
    allTakenIds,
    heroMap,
    bracket,
    enemyCompPrediction,
    yourBlueprint,
    enemyPositionForecasts,
    predictedNextEnemyPicks,
    teamRoster,
    activeTargetComp,
  });

  // Hero-by-Hero 5-Comp Suitability & Contribution Breakdown (Your Picks, Enemy Picks with AI Lanes, & Top Open Heroes for Target Comp)
  const yourHeroContributions: HeroCompContribution[] = yourSlots
    .map((s) => {
      const h = s.heroId ? heroMap.get(s.heroId) ?? null : null;
      return h ? analyzeHeroCompContribution(h, s.lane, activeTargetComp, userSide) : null;
    })
    .filter((x): x is HeroCompContribution => x !== null);

  const enemyForecastMap = new Map(enemyPositionForecasts.map((f) => [f.heroId, f.predictedLane]));
  const enemyHeroContributions: HeroCompContribution[] = enemySlots
    .map((s) => {
      const h = s.heroId ? heroMap.get(s.heroId) ?? null : null;
      if (!h) return null;
      const aiLane = enemyForecastMap.get(h.id) ?? s.lane;
      return analyzeHeroCompContribution(h, aiLane, enemyCompPrediction.predictedComp, enemySide);
    })
    .filter((x): x is HeroCompContribution => x !== null);

  const topOpenCompHeroes: HeroCompContribution[] = compBestPicks
    .map((p) => {
      const h = heroMap.get(p.heroId);
      return h ? analyzeHeroCompContribution(h, p.lane, activeTargetComp, 'open') : null;
    })
    .filter((x): x is HeroCompContribution => x !== null);

  const biasedCoach = buildBiasedCoachPlaybook({
    userSide,
    yourBlueprint,
    enemyBlueprint,
    enemyCompPrediction,
    activeTargetComp,
    laneTimingPlan,
  });

  // Live B1–R5 Phase-Specific Pro Coach Guidance
  const phaseCoachStep = `${activeSlotRule.code} · ${activeSlotRule.title}`;
  const phaseCoachAdvice = `${activeSlotRule.objective} DO: ${activeSlotRule.doRule}`;

  const recommendedCounterStyle =
    enemySlots.some((s) => s.heroId) || enemyBans.some(Boolean)
      ? enemyCompPrediction.counterHeadline
      : redCount >= blueCount && redCount > 0
        ? `To beat Red’s ${red.triangleLabel}: ${counterStyleFor(red.primaryTriangle)}`
        : blueCount > 0
          ? `To beat Blue’s ${blue.triangleLabel}: ${counterStyleFor(blue.primaryTriangle)}`
          : 'Open with high-flex Meta Anchors, then pivot into the comp that counters the enemy’s first confession.';

  // Strategic Ban Tip (Tailored to your side & predicted enemy comp!)
  let strategicBanTip =
    'Ban Theory (Lav): Phase-1 bans control broken OP/flex anchors (Blue can Leave 2 OP Open); Phase-2 bans (Red first) pinch enemy open roles & protect your revealed win condition.';
  if (blue.draftPattern === 'aoe_teamfight' || red.draftPattern === 'aoe_teamfight') {
    strategicBanTip =
      'Strategic Counter-Ban Alert: Engage / AoE Teamfight comps MUST ban Diggie (Time Journey) & Faramis (Cult Altar), or leave 2 OP baits open to force an awkward R1–R2.';
  } else if (blue.draftPattern === 'protect_carry' || red.draftPattern === 'protect_carry') {
    strategicBanTip =
      'Strategic Counter-Ban Alert: Protect-the-Carry comps MUST ban backline diving Assassins (Fanny, Ling, Hayabusa, Joy) & burst Suppressors (Franco, Barats) or AoE Setters (Kaja, Atlas).';
  } else if (blue.draftPattern === 'pickoff_catch' || red.draftPattern === 'pickoff_catch') {
    strategicBanTip =
      'Strategic Counter-Ban Alert: Catch / Pick-Off comps should ban global savers & peelers (Mathilda, Chip, Diggie, Estes) that deny clean 1-shot catches.';
  } else if (blue.draftPattern === 'split_macro' || red.draftPattern === 'split_macro') {
    strategicBanTip =
      'Strategic Counter-Ban Alert: Split comps should ban Global-Catch & Hard-Engage punishers (Chip, Aldous, Khufra, Minsitthar, Phoveus) that collapse on side waves.';
  } else if (totalPicked === 0 && userSide === 'blue') {
    strategicBanTip =
      'Blue Side First-Pick Rule: Leave 2 broken S+ anchors open in Phase-1 Bans so Red cannot ban both — you guarantee stealing one at B1!';
  } else if (totalPicked === 0 && userSide === 'red') {
    strategicBanTip =
      'Red Side 2nd-Pick Rule: Never leave exactly 1 broken hero open for Blue B1 — either ban all S+ threats or leave 2+ open to trade 1-for-2 at R1–R2!';
  }

  return {
    userSide,
    blue,
    red,
    triangleWinner,
    triangleHeadline,
    triangleExplanation,
    triangleEdgePts,
    compMatrix,
    enemyCompPrediction,
    activeSlotRule,
    allSlotRules,
    laneTimingPlan,
    enemyPositionForecasts,
    predictedNextEnemyPicks,
    selectedCompMode,
    activeTargetComp,
    compOptions,
    compBestPicks,
    yourHeroContributions,
    enemyHeroContributions,
    topOpenCompHeroes,
    biasedCoach,
    phaseCoachStep,
    phaseCoachAdvice,
    recommendedCounterStyle,
    strategicBanTip,
  };
}
