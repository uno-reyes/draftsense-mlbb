import type { Hero, MapVariantId, TeamSide } from '../types/draft';

export interface Season42MapOption {
  id: MapVariantId;
  shortLabel: string;
  name: string;
  accent: string;
  quickMechanic: string;
}

/**
 * Official Season 42 ("Starward Decade" · Patch 2.2.23) Active Annual Maps.
 * (Replaced the removed 2025 Dangerous Grass / Broken Walls / Expanding Rivers set.)
 */
export const SEASON42_MAP_OPTIONS: Season42MapOption[] = [
  {
    id: 'healing_turtle',
    shortLabel: 'Healing Turtle',
    name: 'Healing Turtle (Turtle Assist)',
    accent: '#10B981',
    quickMechanic: 'Turtle grants push assist + AoE heal — favors early Turtle-contest & river brawlers',
  },
  {
    id: 'golden_turret',
    shortLabel: 'Golden Turret',
    name: 'Golden Turret',
    accent: '#F5B700',
    quickMechanic: 'Tankier turrets drop massive bonus gold — favors pushers, turret-melters & 1-3-1 siege',
  },
  {
    id: 'revealing_wisps',
    shortLabel: 'Revealing Wisps',
    name: 'Revealing Wisps',
    accent: '#00E5FF',
    quickMechanic: 'Pickable jungle/river vision wisps expose ambushers — weakens stealth, buffs front-to-back',
  },
  {
    id: 'flying_cloud',
    shortLabel: 'Flying Cloud',
    name: 'Flying Cloud (Upgraded)',
    accent: '#38BDF8',
    quickMechanic: 'Base launchpad speeds high-ground defense — favors late hyper-carries & wave-clear',
  },
];

// Skill-kit calibrated Season 42/43 Annual Map Specialist Sets (all 134 heroes incl. Dori #134)
const HEALING_TURTLE_SPECIALISTS = new Set([
  // Early Lv2-4 Turtle-pit skirmishers, Retri/objective secures & instant pit teleports
  'fredrinn', 'barats', 'baxia', 'akai', 'fanny', 'suyou', 'joy', 'lukas',
  'yu_zhong', 'tigreal', 'minotaur', 'mathilda', 'angela', 'estes', 'floryn',
  'kalea', 'marcel', 'hylos', 'alpha', 'arlott', 'khaleed', 'hirara',
  'dori', 'freya', 'ruby', 'lancelot', 'chip', 'luo_yi',
  'julian', 'balmond', 'martis', 'jawhead', 'kaja', 'franco', 'carmilla',
  'gloo', 'uranus', 'hilda', 'cici', 'terizla', 'lapu_lapu', 'benedetta',
]);

const HEALING_TURTLE_SLOW_SCALERS = new Set([
  // Stack/item-gated kits with weak Lv2-4 Turtle pit presence
  'aldous', 'cecilion', 'layla', 'miya', 'hanabi', 'lesley', 'zilong', 'argus', 'aulus', 'sun', 'natan', 'irithel',
]);

const GOLDEN_TURRET_PUSHERS = new Set([
  // Skills that hit turrets, summon tower-tankers, shred towers with ASPD, or 5-man portal siege
  'popol_and_kupa', 'moskov', 'claude', 'sun', 'bane', 'zilong', 'layla', 'miya',
  'beatrix', 'brody', 'natan', 'zhask', 'change', 'kimmy', 'masha', 'argus',
  'obsidia', 'wanwan', 'melissa', 'karrie', 'hanabi', 'roger', 'harith', 'bruno',
  'freya', 'chip', 'luo_yi', 'vexana', 'yi_sun_shin', 'aulus',
]);

const STEALTH_AMBUSH_HEROES = new Set([
  // Stealth, camouflage, dark-vision, & bush-camp one-shot kits exposed by Revealing Wisps
  'natalia', 'helcurt', 'saber', 'kadita', 'eudora', 'aamon', 'lesley', 'hilda', 'yin', 'selena', 'miya',
]);

const BUSH_FLANK_RISK_HEROES = new Set([
  // Bush-dependent engage/flank kits slightly telegraphed by river/jungle vision wisps
  'guinevere', 'gusion', 'vale', 'aurora', 'kagura', 'chip', 'chou', 'badang', 'kalea',
]);

const REVEALING_WISPS_BENEFICIARIES = new Set([
  // Artillery, global vision, & safe front-to-back spacing kits that thrive when flankers are revealed
  'pharsa', 'yve', 'xavier', 'novaria', 'cecilion', 'layla', 'bruno', 'irithel',
  'claude', 'harith', 'hylos', 'tigreal', 'floryn', 'estes', 'melissa', 'zetian',
  'zhuxin', 'dori', 'gord', 'lylia', 'odette', 'vexana',
]);

const FLYING_CLOUD_SCALERS = new Set([
  // High-ground wave-clear, anti-siege ults, launchpad+portal macro, & late hyper-carries
  'cecilion', 'xavier', 'vexana', 'yve', 'pharsa', 'layla', 'miya', 'claude',
  'moskov', 'sun', 'ling', 'tigreal', 'atlas', 'minotaur', 'faramis', 'natan',
  'irithel', 'harith', 'alice', 'zetian', 'obsidia', 'zhuxin', 'dori', 'chip',
  'gord', 'change', 'lylia', 'aldous', 'aulus',
]);

export interface HeroMapFitResult {
  scoreDelta: number; // roughly -3.0 .. +6.5 pts for draft pick/ban scoring
  badge: string | null;
  reason: string | null;
}

/**
 * Computes a subtle, realistic tie-breaker adjustment for how a hero fits the active
 * MLBB Season 42 Map Variant. Intentionally capped small (-1.4 .. +2.2) so maps
 * break close ties without ever overriding core counters, synergies, or meta strength.
 */
export function evaluateHeroMapFit(
  hero: Hero,
  mapVariant: MapVariantId = 'healing_turtle'
): HeroMapFitResult {
  if (mapVariant === 'healing_turtle') {
    const isSpec = HEALING_TURTLE_SPECIALISTS.has(hero.id);
    const earlyObj = hero.attributes.objective >= 80 && hero.powerSpikes.early >= 76;
    const riverSustain = hero.attributes.sustain >= 82 || hero.tags.includes('Healer');
    if (!isSpec && (HEALING_TURTLE_SLOW_SCALERS.has(hero.id) || (hero.powerSpikes.early <= 54 && hero.attributes.objective < 78))) {
      return {
        scoreDelta: -1.0,
        badge: 'Slow 2:00 Turtle',
        reason: 'Healing Turtle Map (-1.0 tie-breaker): stack/item-gated Lv2–4 kit concedes early Turtle Assist',
      };
    }
    let delta = 0;
    if (isSpec) delta += 1.4;
    if (earlyObj) delta += 0.5;
    if (riverSustain) delta += 0.3;
    delta = Math.min(2.0, Math.round(delta * 10) / 10);
    if (delta >= 1.4) {
      return {
        scoreDelta: delta,
        badge: 'Healing Turtle Fit',
        reason: `Healing Turtle Map (+${delta.toFixed(1)} tie-breaker): edge in 2:00 Turtle Assist contests`,
      };
    }
    return { scoreDelta: delta, badge: null, reason: null };
  }

  if (mapVariant === 'golden_turret') {
    const isPusher = GOLDEN_TURRET_PUSHERS.has(hero.id);
    const highObj = hero.attributes.objective >= 82 || hero.tags.includes('Split-Push');
    if (!isPusher && !highObj && hero.attributes.objective <= 48) {
      return {
        scoreDelta: -1.0,
        badge: 'Low Turret Push',
        reason: 'Golden Turret Map (-1.0 tie-breaker): low tower-shredding DPS struggles to crack reinforced gold turrets',
      };
    }
    let delta = 0;
    if (isPusher) delta += 1.6;
    if (highObj) delta += 0.6;
    delta = Math.min(2.2, Math.round(delta * 10) / 10);
    if (delta >= 1.5) {
      return {
        scoreDelta: delta,
        badge: 'Golden Turret Pusher',
        reason: `Golden Turret Map (+${delta.toFixed(1)} tie-breaker): faster turret gold plates on reinforced towers`,
      };
    }
    return { scoreDelta: delta, badge: null, reason: null };
  }

  if (mapVariant === 'revealing_wisps') {
    if (STEALTH_AMBUSH_HEROES.has(hero.id)) {
      return {
        scoreDelta: -1.4,
        badge: 'Wisp-Exposed Risk',
        reason: 'Revealing Wisps Map (-1.4 tie-breaker): jungle vision wisps expose bush/stealth angles',
      };
    }
    if (BUSH_FLANK_RISK_HEROES.has(hero.id)) {
      return {
        scoreDelta: -0.9,
        badge: 'Bush-Flank Risk',
        reason: 'Revealing Wisps Map (-0.9 tie-breaker): roaming vision wisps reduce surprise bush setups',
      };
    }
    const isBen = REVEALING_WISPS_BENEFICIARIES.has(hero.id);
    const safeCarry =
      hero.roles.includes('Marksman') ||
      (hero.roles.includes('Mage') && hero.attributes.frontline <= 55);
    let delta = (isBen ? 1.4 : 0) + (safeCarry ? 0.5 : 0);
    delta = Math.min(1.9, Math.round(delta * 10) / 10);
    if (delta >= 1.4) {
      return {
        scoreDelta: delta,
        badge: 'Wisp-Safe Carry',
        reason: `Revealing Wisps Map (+${delta.toFixed(1)} tie-breaker): extra river vision favors safe scaling`,
      };
    }
    return { scoreDelta: delta, badge: null, reason: null };
  }

  if (mapVariant === 'flying_cloud') {
    const isScaler = FLYING_CLOUD_SCALERS.has(hero.id);
    const highLate =
      hero.powerSpikes.late >= 84 ||
      hero.tags.includes('Hypercarry') ||
      hero.tags.includes('Poke-Zone');
    if (!isScaler && hero.powerSpikes.early >= 80 && hero.powerSpikes.late <= 62) {
      return {
        scoreDelta: -1.1,
        badge: 'Early Fall-Off Risk',
        reason: 'Flying Cloud Map (-1.1 tie-breaker): base launchpad stalls early sieges and punishes fall-off comps',
      };
    }
    let delta = (isScaler ? 1.5 : 0) + (highLate ? 0.6 : 0);
    delta = Math.min(2.1, Math.round(delta * 10) / 10);
    if (delta >= 1.5) {
      return {
        scoreDelta: delta,
        badge: 'Flying Cloud Scaler',
        reason: `Flying Cloud Map (+${delta.toFixed(1)} tie-breaker): launchpad helps high-ground defense & late scaling`,
      };
    }
    return { scoreDelta: delta, badge: null, reason: null };
  }

  // Legacy 2025 maps fallback
  return { scoreDelta: 0, badge: null, reason: null };
}

export interface TeamMapEdgeSummary {
  mapVariant: MapVariantId;
  mapLabel: string;
  blueMapScore: number;
  redMapScore: number;
  blueEdgePct: number; // subtle calibrated +/- win-probability tie-breaker (-1.0% .. +1.0%)
  favoredSide: TeamSide | 'even';
  headline: string;
}

/**
 * Computes exact pairwise-symmetric Team Map Edge between Blue and Red on the active Map Variant.
 * Capped at +/-1.0% so map choice stays a realistic secondary factor behind counters, comp & meta.
 */
export function computeTeamMapEdge(
  blueHeroes: Hero[],
  redHeroes: Hero[],
  mapVariant: MapVariantId = 'healing_turtle'
): TeamMapEdgeSummary {
  const opt = SEASON42_MAP_OPTIONS.find((m) => m.id === mapVariant) ?? SEASON42_MAP_OPTIONS[0];
  const avgScore = (list: Hero[]) =>
    list.length === 0
      ? 0
      : list.reduce((sum, h) => sum + evaluateHeroMapFit(h, mapVariant).scoreDelta, 0) / list.length;

  const blueMapScore = Math.round(avgScore(blueHeroes) * 10) / 10;
  const redMapScore = Math.round(avgScore(redHeroes) * 10) / 10;
  const rawDiff = blueMapScore - redMapScore;
  const blueEdgePct = Math.max(-1.0, Math.min(1.0, Math.round(rawDiff * 0.45 * 10) / 10));
  const favoredSide: TeamSide | 'even' =
    blueEdgePct >= 0.3 ? 'blue' : blueEdgePct <= -0.3 ? 'red' : 'even';

  const headline =
    favoredSide === 'even'
      ? `Even fit on ${opt.shortLabel}`
      : `${favoredSide === 'blue' ? 'Blue' : 'Red'} +${Math.abs(blueEdgePct).toFixed(1)}% edge on ${opt.shortLabel}`;

  return {
    mapVariant,
    mapLabel: opt.shortLabel,
    blueMapScore,
    redMapScore,
    blueEdgePct,
    favoredSide,
    headline,
  };
}

/**
 * Concise 1-line pro macro gameplan for the active Season 42 Annual Map,
 * displayed inside Solo-Q Verdict & 5v5 Tactical Report.
 */
export function getSeason42MapGameplan(mapVariant: MapVariantId = 'healing_turtle'): {
  label: string;
  accent: string;
  tip: string;
} {
  if (mapVariant === 'golden_turret') {
    return {
      label: 'Golden Turret Gameplan',
      accent: '#F5B700',
      tip: 'Prioritize 3:00–5:00 outer turret plates & siege timings — reinforced towers drop bonus gold that snowballs early tempo.',
    };
  }
  if (mapVariant === 'revealing_wisps') {
    return {
      label: 'Revealing Wisps Gameplan',
      accent: '#00E5FF',
      tip: 'Clear pickable river/jungle wisps before setting bush traps; lean on safe front-to-back teamfights and vision control.',
    };
  }
  if (mapVariant === 'flying_cloud') {
    return {
      label: 'Flying Cloud Gameplan',
      accent: '#38BDF8',
      tip: 'Expect fast base respawn counter-engages via the launchpad — respect over-chasing high ground and scale cleanly to Lord.',
    };
  }
  return {
    label: 'Healing Turtle Gameplan',
    accent: '#10B981',
    tip: 'Contest 2:00 & 4:00 Turtle early with Mid+Roam priority — Turtle Assist heals allies and accelerates early lane pushes.',
  };
}
