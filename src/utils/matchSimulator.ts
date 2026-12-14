import type {
  AmbushBushZone,
  AutonomousHappening,
  ClashParticipant,
  ClashScenarioOutcome,
  ClashSimulationResult,
  CreepCampState,
  CreepIconKind,
  EnemyMentality,
  ExperimentalFeedback,
  Hero,
  HeroBuildPlan,
  HeroScenarioFlags,
  JungleRaceSummary,
  JungleStartSide,
  Lane,
  MapCoordinate,
  MapHeroPlacement,
  MapLayoutOverrides,
  MapVariantId,
  MinionDot,
  RetributionDuelInfo,
  SimHeroState,
  SimulationSnapshot,
  StrategyEventFrame,
  StrategyEventId,
  TeamSide,
  TurretStance,
  TurretState,
  WavePriorityState,
  WhatIfBranchComparison,
  WhatIfWaypoint,
} from '../types/draft';
import { clamp } from './draftCalculator';
import { estimateHeroMovementProfile } from './movementSpeed';
import { estimateJungleClearSec } from './predictionEngine';
import {
  classifySanctumTerrain,
  detectTeamSkillCombos,
  getHeroCombatProfile,
} from './combatMechanics';

export const MAX_MATCH_TIME_SEC = 1080; // 18:00 full match simulation

export const EVENT_TIME_WINDOWS: {
  id: StrategyEventId;
  startSec: number;
  endSec: number;
  anchorSec: number;
}[] = [
  { id: 'opening_spawns', startSec: 0, endSec: 90, anchorSec: 35 },
  { id: 'first_turtle', startSec: 90, endSec: 150, anchorSec: 120 },
  { id: 'gold_plates', startSec: 150, endSec: 300, anchorSec: 225 },
  { id: 'turret_midgame', startSec: 300, endSec: 480, anchorSec: 390 },
  { id: 'first_lord', startSec: 480, endSec: 720, anchorSec: 540 },
  { id: 'enhanced_lord', startSec: 720, endSec: 900, anchorSec: 780 },
  { id: 'evolved_lord', startSec: 900, endSec: 1080, anchorSec: 990 },
];

export const ENEMY_MENTALITY_META: {
  id: EnemyMentality;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'balanced',
    label: 'Mythic Solo-Q (Balanced)',
    shortLabel: 'Solo-Q Balanced',
    description:
      'Realistic high-ELO behavior: collapses on spotted overextensions, contests Turtle/Lord, and defends turrets.',
  },
  {
    id: 'aggressive',
    label: 'Aggressive / Pick-Off Hunters',
    shortLabel: 'Aggressive',
    description:
      'High kill-hunger: immediately collapses 3–4 heroes whenever enemies are spotted or missing Flicker/Purify.',
  },
  {
    id: 'objective',
    label: 'Pro Macro / Objective-First',
    shortLabel: 'Objective Pro',
    description:
      'Disciplined MPL mentality: refuses bait chases and trades opposite-side Turtle, Lord, Buffs, or Towers immediately.',
  },
  {
    id: 'defensive',
    label: 'Defensive / Scaling Hold',
    shortLabel: 'Defensive Scale',
    description:
      'Risk-averse: hugs turrets, disengages when outnumbered, and punishes deep dives near base/towers.',
  },
];

interface CreepDefinition {
  id: string;
  name: string;
  shortLabel: string;
  kind: CreepCampState['kind'];
  campIcon: CreepIconKind;
  side: TeamSide | 'neutral';
  x: number;
  y: number;
  firstSpawn: number;
  respawnCycle: number;
  clearWindowSec: number;
  goldValue: number;
  expValue: number;
  activeUntil?: number;
}

export const TURTLE_PIT_BASE: MapCoordinate = { x: 310, y: 310 };
export const LORD_PIT_BASE: MapCoordinate = { x: 690, y: 690 };

// Authentic Mobile Legends: Bang Bang — Sanctum Island 16-camp layout (measured directly from official top-down map; 100% 180° symmetric!)
// Purple Buff side = Purple Buff + Horned Lizard (2 camps); Orange Buff side = Orange Buff + Bear (Rockursa) + Fire Beetle/Crammer (3 camps)
export const CREEP_DEFINITIONS: CreepDefinition[] = [
  // Blue Jungle — 5 Authentic MLBB Camps (Bottom-Left Half: y > x)
  { id: 'blue_purple', name: 'Blue Purple Buff (Thunder Fenrir)', shortLabel: 'P-Buff', kind: 'purple_buff', campIcon: 'purple_buff', side: 'blue', x: 254, y: 520, firstSpawn: 20, respawnCycle: 90, clearWindowSec: 52, goldValue: 118, expValue: 260 },
  { id: 'blue_lizard', name: 'Blue Horned Lizard (Scaled Lizard)', shortLabel: 'Lizard', kind: 'jungle', campIcon: 'lizard', side: 'blue', x: 174, y: 444, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 38, goldValue: 76, expValue: 170 },
  { id: 'blue_orange', name: 'Blue Orange Buff (Molten Fiend)', shortLabel: 'O-Buff', kind: 'orange_buff', campIcon: 'orange_buff', side: 'blue', x: 462, y: 782, firstSpawn: 20, respawnCycle: 90, clearWindowSec: 50, goldValue: 118, expValue: 260 },
  { id: 'blue_rockursa', name: 'Blue Bear (Rockursa · Next to Orange Buff)', shortLabel: 'Bear', kind: 'jungle', campIcon: 'bear', side: 'blue', x: 518, y: 728, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 36, goldValue: 80, expValue: 175 },
  { id: 'blue_crammer', name: 'Blue Fire Beetle / Crammer (+Mini Crammer)', shortLabel: 'Crammer', kind: 'jungle', campIcon: 'crammer', side: 'blue', x: 624, y: 816, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 36, goldValue: 86, expValue: 185 },

  // Red Jungle — 5 Authentic MLBB Camps (Top-Right Half: y < x · Exact 180° opposite of Blue)
  { id: 'red_purple', name: 'Red Purple Buff (Thunder Fenrir)', shortLabel: 'P-Buff', kind: 'purple_buff', campIcon: 'purple_buff', side: 'red', x: 746, y: 480, firstSpawn: 20, respawnCycle: 90, clearWindowSec: 52, goldValue: 118, expValue: 260 },
  { id: 'red_lizard', name: 'Red Horned Lizard (Scaled Lizard)', shortLabel: 'Lizard', kind: 'jungle', campIcon: 'lizard', side: 'red', x: 826, y: 556, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 38, goldValue: 76, expValue: 170 },
  { id: 'red_orange', name: 'Red Orange Buff (Molten Fiend)', shortLabel: 'O-Buff', kind: 'orange_buff', campIcon: 'orange_buff', side: 'red', x: 538, y: 218, firstSpawn: 20, respawnCycle: 90, clearWindowSec: 50, goldValue: 118, expValue: 260 },
  { id: 'red_rockursa', name: 'Red Bear (Rockursa · Next to Orange Buff)', shortLabel: 'Bear', kind: 'jungle', campIcon: 'bear', side: 'red', x: 482, y: 272, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 36, goldValue: 80, expValue: 175 },
  { id: 'red_crammer', name: 'Red Fire Beetle / Crammer (+Mini Crammer)', shortLabel: 'Crammer', kind: 'jungle', campIcon: 'crammer', side: 'red', x: 376, y: 184, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 36, goldValue: 86, expValue: 185 },

  // River & Side-Lane Neutral Creeps (100% 180° Symmetric along River Diagonal y = x)
  { id: 'litho_top', name: 'Lithowanderer (Turtle River · Walkie Grass)', shortLabel: 'Litho', kind: 'litho', campIcon: 'litho', side: 'neutral', x: 394, y: 394, firstSpawn: 43, respawnCycle: 120, clearWindowSec: 75, goldValue: 68, expValue: 140 },
  { id: 'litho_bot', name: 'Lithowanderer (Lord River Alt Spawn)', shortLabel: 'Litho-B', kind: 'litho', campIcon: 'litho', side: 'neutral', x: 606, y: 606, firstSpawn: 103, respawnCycle: 120, clearWindowSec: 75, goldValue: 68, expValue: 140 },
  { id: 'crab_exp', name: 'EXP Lane Scavenger Crab (Pit-Side Alcove)', shortLabel: 'EXP Crab', kind: 'crab', campIcon: 'crab', side: 'neutral', x: 184, y: 265, firstSpawn: 45, respawnCycle: 65, clearWindowSec: 30, goldValue: 85, expValue: 125 },
  { id: 'crab_gold', name: 'Gold Lane Scavenger Crab (Pit-Side Alcove)', shortLabel: 'Gold Crab', kind: 'crab', campIcon: 'crab', side: 'neutral', x: 816, y: 735, firstSpawn: 45, respawnCycle: 65, clearWindowSec: 30, goldValue: 138, expValue: 110 },

  // Major Epic Objectives (100% 180° Symmetric on Sanctum Island crescent islands)
  { id: 'turtle', name: 'Turtle / Healing Turtle', shortLabel: 'Turtle', kind: 'turtle', campIcon: 'turtle', side: 'neutral', x: TURTLE_PIT_BASE.x, y: TURTLE_PIT_BASE.y, firstSpawn: 120, respawnCycle: 120, clearWindowSec: 70, goldValue: 240, expValue: 380, activeUntil: 479 },
  { id: 'lord', name: 'Lord (First / Enhanced / Evolved)', shortLabel: 'Lord', kind: 'lord', campIcon: 'lord', side: 'neutral', x: LORD_PIT_BASE.x, y: LORD_PIT_BASE.y, firstSpawn: 480, respawnCycle: 180, clearWindowSec: 105, goldValue: 450, expValue: 600 },
];

interface BushDefinition {
  id: string;
  label: string;
  x: number;
  y: number;
  r: number;
}

const STANDARD_BUSHES: BushDefinition[] = [
  { id: 'bush-turtle-river', label: 'Turtle River Bush', x: 425, y: 340, r: 42 },
  { id: 'bush-lord-river', label: 'Lord River Bush', x: 575, y: 660, r: 42 },
  { id: 'bush-mid-top', label: 'Mid Top Side Bush', x: 402, y: 468, r: 36 },
  { id: 'bush-mid-bot', label: 'Mid Bot Side Bush', x: 598, y: 532, r: 36 },
  { id: 'bush-exp-outer', label: 'EXP Lane Bush', x: 52, y: 375, r: 36 },
  { id: 'bush-gold-outer', label: 'Gold Lane Bush', x: 948, y: 625, r: 36 },
  { id: 'bush-exp-tri', label: 'Top Tri-Bush', x: 235, y: 165, r: 36 },
  { id: 'bush-gold-tri', label: 'Bot Tri-Bush', x: 765, y: 835, r: 36 },
  { id: 'bush-top-jungle', label: 'Top Jungle Ambush', x: 150, y: 412, r: 38 },
  { id: 'bush-bot-jungle', label: 'Bot Jungle Ambush', x: 850, y: 588, r: 38 },
];

const DANGEROUS_GRASS_EXTRA: BushDefinition[] = [
  { id: 'dg-mid-west', label: 'DG Mid-West Grass', x: 430, y: 480, r: 58 },
  { id: 'dg-mid-east', label: 'DG Mid-East Grass', x: 570, y: 520, r: 58 },
  { id: 'dg-turtle-flank', label: 'DG Turtle Flank', x: 385, y: 395, r: 52 },
  { id: 'dg-lord-flank', label: 'DG Lord Flank', x: 615, y: 605, r: 52 },
  { id: 'dg-blue-buff', label: 'DG Blue Buff Bush', x: 290, y: 650, r: 46 },
  { id: 'dg-red-buff', label: 'DG Red Buff Bush', x: 710, y: 350, r: 46 },
];

interface TurretDef {
  id: string;
  side: TeamSide;
  lane: 'EXP' | 'Mid' | 'Gold';
  tier: 1 | 2 | 3;
  label: string;
  x: number;
  y: number;
  baseFallSec: number;
}

// 100% Equal & Mirrored Turrets (both 180°-symmetric AND river-symmetric so lanes & minion clashes are strictly equal)
const TURRET_DEFINITIONS: TurretDef[] = [
  { id: 'b-exp-1', side: 'blue', lane: 'EXP', tier: 1, label: 'T1', x: 68, y: 300, baseFallSec: 440 },
  { id: 'b-exp-2', side: 'blue', lane: 'EXP', tier: 2, label: 'T2', x: 68, y: 500, baseFallSec: 760 },
  { id: 'b-exp-3', side: 'blue', lane: 'EXP', tier: 3, label: 'IN', x: 68, y: 700, baseFallSec: 995 },
  { id: 'b-mid-1', side: 'blue', lane: 'Mid', tier: 1, label: 'M1', x: 412, y: 588, baseFallSec: 520 },
  { id: 'b-mid-2', side: 'blue', lane: 'Mid', tier: 2, label: 'M2', x: 315, y: 685, baseFallSec: 815 },
  { id: 'b-mid-3', side: 'blue', lane: 'Mid', tier: 3, label: 'MI', x: 232, y: 768, baseFallSec: 1020 },
  { id: 'b-gold-1', side: 'blue', lane: 'Gold', tier: 1, label: 'B1', x: 700, y: 932, baseFallSec: 410 },
  { id: 'b-gold-2', side: 'blue', lane: 'Gold', tier: 2, label: 'B2', x: 500, y: 932, baseFallSec: 730 },
  { id: 'b-gold-3', side: 'blue', lane: 'Gold', tier: 3, label: 'BI', x: 300, y: 932, baseFallSec: 985 },

  { id: 'r-exp-1', side: 'red', lane: 'EXP', tier: 1, label: 'T1', x: 300, y: 68, baseFallSec: 440 },
  { id: 'r-exp-2', side: 'red', lane: 'EXP', tier: 2, label: 'T2', x: 500, y: 68, baseFallSec: 760 },
  { id: 'r-exp-3', side: 'red', lane: 'EXP', tier: 3, label: 'IN', x: 700, y: 68, baseFallSec: 995 },
  { id: 'r-mid-1', side: 'red', lane: 'Mid', tier: 1, label: 'M1', x: 588, y: 412, baseFallSec: 520 },
  { id: 'r-mid-2', side: 'red', lane: 'Mid', tier: 2, label: 'M2', x: 685, y: 315, baseFallSec: 815 },
  { id: 'r-mid-3', side: 'red', lane: 'Mid', tier: 3, label: 'MI', x: 768, y: 232, baseFallSec: 1020 },
  { id: 'r-gold-1', side: 'red', lane: 'Gold', tier: 1, label: 'B1', x: 932, y: 700, baseFallSec: 410 },
  { id: 'r-gold-2', side: 'red', lane: 'Gold', tier: 2, label: 'B2', x: 932, y: 500, baseFallSec: 730 },
  { id: 'r-gold-3', side: 'red', lane: 'Gold', tier: 3, label: 'BI', x: 932, y: 300, baseFallSec: 985 },
];

const VISION_HERO_IDS = new Set([
  'novaria',
  'selena',
  'yi_sun_shin',
  'popol_and_kupa',
  'rafaela',
  'aldous',
]);

const SUSTAIN_HERO_IDS = new Set([
  'estes',
  'floryn',
  'angela',
  'uranus',
  'yu_zhong',
  'ruby',
  'alice',
  'esmeralda',
  'alpha',
  'lukas',
  'alucard',
  'thamuz',
  'kalea',
  'mathilda',
]);

const OBJECTIVE_SECURE_IDS = new Set([
  'fredrinn',
  'suyou',
  'nolan',
  'lancelot',
  'ling',
  'fanny',
  'hayabusa',
  'baxia',
  'barats',
  'joy',
  'alpha',
  'julian',
  'hirara',
]);

const SPLIT_PUSH_IDS = new Set([
  'zilong',
  'sun',
  'argus',
  'masha',
  'moskov',
  'bane',
  'benedetta',
  'claude',
  'hayabusa',
  'ling',
  'fanny',
  'natalia',
  'popol_and_kupa',
  'cici',
]);

const KEY_ACTIVE_ITEMS = [
  'Wind of Nature',
  'Winter Crown',
  'Immortality',
  'Rose Gold Meteor',
  'Sky Piercer',
];

const ANTI_HEAL_ITEMS = new Set(['Dominance Ice', 'Glowing Wand', 'Sea Halberd']);
const PEN_SHRED_ITEMS = new Set([
  'Malefic Roar',
  'Malefic Gun',
  'Divine Glaive',
  'Wishing Lantern',
  'Demon Hunter Sword',
]);
const MAGIC_DEF_ITEMS = new Set([
  "Athena's Shield",
  'Radiant Armor',
  'Silence Robe',
  'Dominance Ice',
  'Thunder Belt',
  'Rose Gold Meteor',
]);
const PHYS_DEF_ITEMS = new Set([
  'Chastise Pauldron',
  'Antique Cuirass',
  'Blade Armor',
  'Dominance Ice',
  'Thunder Belt',
  'Cursed Helmet',
  'Guardian Helmet',
  'Dreadnaught Armor',
  'Black Ice Shield',
  'Steel Legplates',
]);

/**
 * Diagonal reflection across the Mid Lane (Blue Base stays Bottom-Left, Red Base stays Top-Right,
 * EXP <-> Gold lanes and Turtle <-> Lord pits swap cleanly!).
 */
export function flipMapCoord(pt: MapCoordinate, flipped: boolean): MapCoordinate {
  if (!flipped) return pt;
  return { x: Math.round(1000 - pt.y), y: Math.round(1000 - pt.x) };
}

export function formatMatchClock(timeSec: number): string {
  const clamped = Math.max(0, Math.min(MAX_MATCH_TIME_SEC, Math.round(timeSec)));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseMatchClock(input: string): number | null {
  const cleaned = input.trim();
  if (!cleaned) return null;
  if (cleaned.includes(':')) {
    const parts = cleaned.split(':');
    if (parts.length !== 2) return null;
    const m = Number.parseInt(parts[0], 10);
    const s = Number.parseInt(parts[1], 10);
    if (Number.isNaN(m) || Number.isNaN(s) || m < 0 || s < 0 || s >= 60) return null;
    return clamp(m * 60 + s, 0, MAX_MATCH_TIME_SEC);
  }
  const num = Number.parseInt(cleaned, 10);
  if (Number.isNaN(num) || num < 0) return null;
  return clamp(num <= 18 ? num * 60 : num, 0, MAX_MATCH_TIME_SEC);
}

export function getEventWindowForTime(timeSec: number) {
  const t = clamp(timeSec, 0, MAX_MATCH_TIME_SEC);
  for (let i = EVENT_TIME_WINDOWS.length - 1; i >= 0; i--) {
    if (t >= EVENT_TIME_WINDOWS[i].startSec) return EVENT_TIME_WINDOWS[i];
  }
  return EVENT_TIME_WINDOWS[0];
}

export function inferBattleSpell(
  hero: Hero | null,
  lane: Lane,
  enemyHeavyCCCount: number
): string {
  if (lane === 'Jungle') {
    if (!hero) return 'Ice Retribution';
    if (hero.attributes.frontline >= 75) return 'Bloody Retribution';
    if (hero.attributes.mobility >= 80) return 'Ice Retribution';
    return 'Flame Retribution';
  }
  if (!hero) {
    return lane === 'Gold' || lane === 'Mid' ? 'Flicker' : 'Vengeance';
  }
  if (
    enemyHeavyCCCount >= 2 &&
    (lane === 'Gold' || lane === 'Mid') &&
    hero.attributes.mobility < 78
  ) {
    return 'Purify';
  }
  if (
    hero.tags.includes('Hard-Engage') ||
    ['tigreal', 'atlas', 'khufra', 'minotaur', 'chou', 'ruby', 'kalea', 'terizla', 'phoveus'].includes(
      hero.id
    )
  ) {
    return 'Flicker';
  }
  if (
    hero.attributes.frontline >= 80 &&
    (lane === 'EXP' || lane === 'Roam') &&
    !hero.tags.includes('Healer')
  ) {
    return 'Vengeance';
  }
  if (hero.tags.includes('Healer')) return 'Revitalize';
  if (
    hero.roles.includes('Marksman') &&
    ['miya', 'moskov', 'melissa', 'wanwan', 'karrie', 'natan'].includes(hero.id)
  ) {
    return 'Inspire';
  }
  if (hero.roles.includes('Mage') && hero.attributes.mobility < 60) {
    return enemyHeavyCCCount >= 2 ? 'Purify' : 'Flicker';
  }
  if (lane === 'EXP' && hero.attributes.burst >= 82) return 'Execute';
  return 'Flicker';
}

function estimateSkillRangeRadius(
  hero: Hero | null,
  battleSpell: string,
  flags: HeroScenarioFlags
): number {
  if (!hero) return 145;
  let range = 135;
  if (['novaria', 'pharsa', 'xavier', 'yve', 'selena', 'lesley', 'layla', 'beatrix'].includes(hero.id)) {
    range = 235;
  } else if (hero.roles.includes('Assassin') || hero.tags.includes('Backline-Dive')) {
    range = 205;
  } else if (hero.roles.includes('Mage') || hero.roles.includes('Marksman')) {
    range = 175;
  } else if (hero.tags.includes('Hard-Engage')) {
    range = 185;
  } else {
    range = 145;
  }

  // Flicker extends engage threat radius by ~42 units; losing Flicker shrinks it!
  if (battleSpell === 'Flicker' && !flags.spellDown) {
    range += 28;
  } else if (flags.spellDown) {
    range -= 22;
  }
  if (flags.ultDown) {
    range -= 24;
  }
  return clamp(range, 95, 265);
}

function quadBezierPoint(
  p0: MapCoordinate,
  ctrl: MapCoordinate,
  p2: MapCoordinate,
  t: number
): MapCoordinate {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * ctrl.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * ctrl.y + t * t * p2.y,
  };
}

function interpolatePlacement(p: MapHeroPlacement, progress: number): MapCoordinate {
  const t =
    progress < 0.5
      ? 4 * progress * progress * progress
      : 1 - Math.pow(-2 * progress + 2, 3) / 2;

  const dx = p.to.x - p.from.x;
  const dy = p.to.y - p.from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return { x: p.to.x, y: p.to.y };

  const ctrl = p.waypoint ?? {
    x: (p.from.x + p.to.x) / 2 - (dy / dist) * 18,
    y: (p.from.y + p.to.y) / 2 + (dx / dist) * 18,
  };
  return quadBezierPoint(p.from, ctrl, p.to, clamp(t, 0, 1));
}

function getBaseHeroPosAtTime(
  timeline: StrategyEventFrame[],
  heroKey: string,
  timeSec: number,
  flippedLanes: boolean
): MapCoordinate {
  const t = clamp(timeSec, 0, MAX_MATCH_TIME_SEC);
  const win = getEventWindowForTime(t);
  const frame = timeline.find((f) => f.id === win.id) ?? timeline[0];
  const progress = clamp((t - win.startSec) / Math.max(1, win.endSec - win.startSec), 0, 1);
  const placement = frame.placements.find((p) => `${p.side}-${p.lane}` === heroKey);
  if (!placement) return { x: 500, y: 500 };
  return flipMapCoord(interpolatePlacement(placement, progress), flippedLanes);
}

function getBranchPosAtTime(
  waypoints: WhatIfWaypoint[],
  timeSec: number,
  fallbackPos: MapCoordinate
): MapCoordinate {
  if (waypoints.length === 0) return fallbackPos;
  const sorted = [...waypoints].sort((a, b) => a.timeSec - b.timeSec);
  if (timeSec <= sorted[0].timeSec) {
    return { x: sorted[0].x, y: sorted[0].y };
  }
  const last = sorted[sorted.length - 1];
  if (timeSec >= last.timeSec) {
    return { x: last.x, y: last.y };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (timeSec >= a.timeSec && timeSec <= b.timeSec) {
      const span = Math.max(1, b.timeSec - a.timeSec);
      const raw = clamp((timeSec - a.timeSec) / span, 0, 1);
      const ease = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
      return {
        x: Math.round(a.x + (b.x - a.x) * ease),
        y: Math.round(a.y + (b.y - a.y) * ease),
      };
    }
  }
  return { x: last.x, y: last.y };
}

function moveTowardPoint(
  origin: MapCoordinate,
  target: MapCoordinate,
  maxDistance: number
): MapCoordinate {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { x: origin.x, y: origin.y };
  const step = Math.min(dist, maxDistance);
  return {
    x: Math.round(clamp(origin.x + (dx / dist) * step, 58, 942)),
    y: Math.round(clamp(origin.y + (dy / dist) * step, 58, 942)),
  };
}

function computeTurretStates(
  timeSec: number,
  blueWinProb: number,
  allySide: TeamSide,
  turretStance: TurretStance,
  flippedLanes: boolean,
  overrides?: MapLayoutOverrides
): TurretState[] {
  const blueAdv = (blueWinProb - 50) / 50;

  return TURRET_DEFINITIONS.map((def) => {
    const sideAdv = def.side === 'blue' ? blueAdv : -blueAdv;
    const stanceShift =
      def.side === allySide
        ? turretStance === 'defensive'
          ? 75
          : -20
        : turretStance === 'offensive'
          ? -55
          : 35;

    const fallTime = def.baseFallSec + sideAdv * 185 + stanceShift;
    const damageStart = Math.max(120, fallTime - 210);
    const baseCoord = overrides?.turretPositions?.[def.id] ?? { x: def.x, y: def.y };
    const pt = flipMapCoord(baseCoord, flippedLanes);
    const manualStanding = overrides?.turretStandingOverrides?.[def.id];
    const isDestroyed = manualStanding !== undefined ? !manualStanding : timeSec >= fallTime;

    if (isDestroyed) {
      return {
        id: def.id,
        side: def.side,
        lane: def.lane,
        tier: def.tier,
        label: def.label,
        x: pt.x,
        y: pt.y,
        standing: false,
        hpPct: 0,
      };
    }

    const hpPct =
      manualStanding === true && timeSec >= fallTime
        ? 100
        : timeSec <= damageStart
          ? 100
          : clamp(
              Math.round(100 - ((timeSec - damageStart) / Math.max(1, fallTime - damageStart)) * 88),
              12,
              100
            );

    return {
      id: def.id,
      side: def.side,
      lane: def.lane,
      tier: def.tier,
      label: def.label,
      x: pt.x,
      y: pt.y,
      standing: true,
      hpPct,
    };
  });
}

function computeCreepStates(
  timeSec: number,
  mapVariant: MapVariantId,
  flippedLanes: boolean,
  overrides?: MapLayoutOverrides
): CreepCampState[] {
  return CREEP_DEFINITIONS.map((def) => {
    const baseCoord = overrides?.creepPositions?.[def.id] ?? { x: def.x, y: def.y };
    const pt = flipMapCoord(baseCoord, flippedLanes);
    const manualAlive = overrides?.creepAliveOverrides?.[def.id];
    const label =
      def.id === 'turtle' && mapVariant === 'healing_turtle'
        ? 'Heal Turtle'
        : def.id === 'lord'
          ? timeSec >= 900
            ? 'Evolved Lord'
            : timeSec >= 720
              ? 'Enh. Lord'
              : 'Lord'
          : def.shortLabel;

    if (manualAlive !== undefined) {
      return {
        id: def.id,
        name: def.name,
        shortLabel: label,
        kind: def.kind,
        campIcon: def.campIcon,
        side: def.side,
        x: pt.x,
        y: pt.y,
        alive: manualAlive,
        respawnInSec: manualAlive ? 0 : Math.min(60, def.respawnCycle),
        goldValue: def.goldValue,
        expValue: def.expValue,
      };
    }

    if (def.activeUntil !== undefined && timeSec > def.activeUntil) {
      return {
        id: def.id,
        name: def.name,
        shortLabel: label,
        kind: def.kind,
        campIcon: def.campIcon,
        side: def.side,
        x: pt.x,
        y: pt.y,
        alive: false,
        respawnInSec: 0,
        goldValue: def.goldValue,
        expValue: def.expValue,
      };
    }

    if (timeSec < def.firstSpawn) {
      return {
        id: def.id,
        name: def.name,
        shortLabel: label,
        kind: def.kind,
        campIcon: def.campIcon,
        side: def.side,
        x: pt.x,
        y: pt.y,
        alive: false,
        respawnInSec: Math.ceil(def.firstSpawn - timeSec),
        goldValue: def.goldValue,
        expValue: def.expValue,
      };
    }

    const elapsed = timeSec - def.firstSpawn;
    const phaseInCycle = elapsed % def.respawnCycle;
    const aliveDuration = def.respawnCycle - def.clearWindowSec;
    const alive = phaseInCycle < aliveDuration;
    const respawnInSec = alive ? 0 : Math.ceil(def.respawnCycle - phaseInCycle);

    return {
      id: def.id,
      name: def.name,
      shortLabel: label,
      kind: def.kind,
      campIcon: def.campIcon,
      side: def.side,
      x: pt.x,
      y: pt.y,
      alive,
      respawnInSec,
      goldValue: def.goldValue,
      expValue: def.expValue,
    };
  });
}

function computeMinionWaves(
  timeSec: number,
  allySide: TeamSide,
  wavePriority: Record<'EXP' | 'Mid' | 'Gold', WavePriorityState>,
  flippedLanes: boolean
): MinionDot[] {
  if (timeSec < 8) return [];
  const dots: MinionDot[] = [];
  const waveProgress = ((timeSec - 8) % 30) / 30;
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const march = Math.min(1, waveProgress * 1.15);
  const offsets = [-0.04, 0, 0.04];

  // Shift wave clash point cleanly based on user's lane wave priority toggle
  const laneShift = (lane: 'EXP' | 'Mid' | 'Gold'): number => {
    const state = wavePriority[lane];
    const dir = allySide === 'blue' ? 1 : -1;
    if (state === 'pushing') return 0.17 * dir;
    if (state === 'crashing') return -0.17 * dir;
    return 0;
  };

  // Sample a point at normalized arc-length fraction s in [0, 1] along a symmetric lane polyline
  const samplePolyline = (pts: MapCoordinate[], s: number): MapCoordinate => {
    const u = clamp(s, 0, 1);
    const segLens: number[] = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      segLens.push(len);
      total += len;
    }
    let target = u * total;
    for (let i = 0; i < segLens.length; i++) {
      if (target <= segLens[i] || i === segLens.length - 1) {
        const frac = segLens[i] > 0 ? target / segLens[i] : 0;
        return {
          x: lerp(pts[i].x, pts[i + 1].x, frac),
          y: lerp(pts[i].y, pts[i + 1].y, frac),
        };
      }
      target -= segLens[i];
    }
    return pts[pts.length - 1];
  };

  // Equal symmetric lane paths from Blue Base -> Midpoint -> Red Base
  // At u = 0.50 (uninterrupted even lane), minions ALWAYS meet dead-center in all 3 lanes!
  const midPath: MapCoordinate[] = [
    { x: 205, y: 795 },
    { x: 500, y: 500 },
    { x: 795, y: 205 },
  ];
  const expPath: MapCoordinate[] = [
    { x: 68, y: 775 },
    { x: 68, y: 215 },
    { x: 148, y: 148 },
    { x: 215, y: 68 },
    { x: 775, y: 68 },
  ];
  const goldPath: MapCoordinate[] = [
    { x: 225, y: 932 },
    { x: 785, y: 932 },
    { x: 852, y: 852 },
    { x: 932, y: 785 },
    { x: 932, y: 225 },
  ];

  for (const [idx, off] of offsets.entries()) {
    const tBase = clamp(march + off, 0.04, 0.98);

    // Mid Lane (uninterrupted clash dead-center at (500, 500))
    const midClash = clamp(0.5 + laneShift('Mid'), 0.25, 0.75);
    const bMidPt = flipMapCoord(samplePolyline(midPath, tBase * (midClash - 0.018)), flippedLanes);
    const rMidPt = flipMapCoord(
      samplePolyline(midPath, 1 - tBase * (1 - (midClash + 0.018))),
      flippedLanes
    );
    dots.push({ id: `m-b-mid-${idx}`, side: 'blue', lane: 'Mid', x: bMidPt.x, y: bMidPt.y });
    dots.push({ id: `m-r-mid-${idx}`, side: 'red', lane: 'Mid', x: rMidPt.x, y: rMidPt.y });

    // EXP Lane (uninterrupted clash dead-center at top-left bend (148, 148))
    const expClash = clamp(0.5 + laneShift('EXP'), 0.28, 0.72);
    const bExpPt = flipMapCoord(samplePolyline(expPath, tBase * (expClash - 0.015)), flippedLanes);
    const rExpPt = flipMapCoord(
      samplePolyline(expPath, 1 - tBase * (1 - (expClash + 0.015))),
      flippedLanes
    );
    dots.push({ id: `m-b-exp-${idx}`, side: 'blue', lane: 'EXP', x: bExpPt.x, y: bExpPt.y });
    dots.push({ id: `m-r-exp-${idx}`, side: 'red', lane: 'EXP', x: rExpPt.x, y: rExpPt.y });

    // Gold Lane (uninterrupted clash dead-center at bottom-right bend (852, 852), exact 180° opposite of EXP)
    const goldClash = clamp(0.5 + laneShift('Gold'), 0.28, 0.72);
    const bGoldPt = flipMapCoord(samplePolyline(goldPath, tBase * (goldClash - 0.015)), flippedLanes);
    const rGoldPt = flipMapCoord(
      samplePolyline(goldPath, 1 - tBase * (1 - (goldClash + 0.015))),
      flippedLanes
    );
    dots.push({ id: `m-b-gold-${idx}`, side: 'blue', lane: 'Gold', x: bGoldPt.x, y: bGoldPt.y });
    dots.push({ id: `m-r-gold-${idx}`, side: 'red', lane: 'Gold', x: rGoldPt.x, y: rGoldPt.y });
  }

  return dots;
}

function computeHeroEconomy(params: {
  lane: Lane;
  timeSec: number;
  sideAdvantage: number;
  mapVariant: MapVariantId;
  extraGoldPerMin?: number;
  extraExpPerMin?: number;
}): {
  gold: number;
  exp: number;
  level: number;
  expToNextPct: number;
  itemsCompleted: number;
} {
  const {
    lane,
    timeSec,
    sideAdvantage,
    mapVariant,
    extraGoldPerMin = 0,
    extraExpPerMin = 0,
  } = params;

  const mins = timeSec / 60;
  const baseRates: Record<Lane, { gpm: number; epm: number }> = {
    Gold: { gpm: 760, epm: 685 },
    Jungle: { gpm: 735, epm: 725 },
    Mid: { gpm: 635, epm: 675 },
    EXP: { gpm: 640, epm: 745 },
    Roam: { gpm: 475, epm: 560 },
  };

  let { gpm, epm } = baseRates[lane];

  if (mins <= 5) {
    if (lane === 'Gold') gpm += mapVariant === 'healing_turtle' ? 95 : 60;
    if (lane === 'EXP') epm += 95;
  }

  const lateScaleMult = mins > 5 ? 1 + Math.min(0.28, (mins - 5) * 0.025) : 1;
  const advMult = 1 + sideAdvantage * 0.085;
  const effectiveGpm = Math.max(260, gpm * advMult * lateScaleMult + extraGoldPerMin);
  const effectiveEpm = Math.max(260, epm * advMult * lateScaleMult + extraExpPerMin);

  const gold = Math.round(300 + effectiveGpm * mins);
  const exp = Math.round(effectiveEpm * mins);

  const levelThresholds = [
    0, 320, 720, 1180, 1740, 2380, 3100, 3900, 4780, 5740, 6780, 7900, 9100,
    10380, 11750,
  ];

  let level = 1;
  for (let i = 1; i < levelThresholds.length; i++) {
    if (exp >= levelThresholds[i]) level = i + 1;
    else break;
  }

  let expToNextPct = 100;
  if (level < 15) {
    const prev = levelThresholds[level - 1];
    const next = levelThresholds[level];
    expToNextPct = clamp(Math.round(((exp - prev) / (next - prev)) * 100), 0, 99);
  }

  const itemsCompleted = clamp(
    gold < 750 ? 0 : Math.min(6, 1 + Math.floor((gold - 750) / 2050)),
    0,
    6
  );

  return { gold, exp, level, expToNextPct, itemsCompleted };
}

function getMapBushes(mapVariant: MapVariantId, flippedLanes: boolean): BushDefinition[] {
  const list =
    mapVariant === 'dangerous_grass'
      ? [...STANDARD_BUSHES, ...DANGEROUS_GRASS_EXTRA]
      : STANDARD_BUSHES;
  if (!flippedLanes) return list;
  return list.map((b) => {
    const pt = flipMapCoord({ x: b.x, y: b.y }, true);
    return { ...b, x: pt.x, y: pt.y };
  });
}

function isPointInBush(
  pt: MapCoordinate,
  mapVariant: MapVariantId,
  flippedLanes: boolean
): boolean {
  return getMapBushes(mapVariant, flippedLanes).some(
    (b) => Math.hypot(pt.x - b.x, pt.y - b.y) <= b.r
  );
}

function isHeroSpottedBySide(params: {
  target: SimHeroState;
  observerSide: TeamSide;
  heroes: SimHeroState[];
  turrets: TurretState[];
  minions: MinionDot[];
  mapVariant: MapVariantId;
  flippedLanes: boolean;
}): { spotted: boolean; spottedBy: string[]; inBush: boolean } {
  const { target, observerSide, heroes, turrets, minions, mapVariant, flippedLanes } =
    params;
  const inBush = isPointInBush({ x: target.x, y: target.y }, mapVariant, flippedLanes);
  const spottedBy: string[] = [];

  for (const obs of heroes) {
    if (obs.side !== observerSide) continue;
    const dist = Math.hypot(obs.x - target.x, obs.y - target.y);
    const effectiveSight = inBush
      ? obs.hero && VISION_HERO_IDS.has(obs.hero.id)
        ? 125
        : 58
      : obs.sightRadius;
    if (dist <= effectiveSight) {
      spottedBy.push(obs.hero ? obs.hero.name : `${obs.side} ${obs.lane}`);
    }
  }

  const obsTurrets = turrets.filter((tr) => tr.side === observerSide && tr.standing);
  const obsBase = observerSide === 'blue' ? { x: 108, y: 895 } : { x: 892, y: 105 };

  if (
    obsTurrets.some((tr) => Math.hypot(tr.x - target.x, tr.y - target.y) <= 108) ||
    Math.hypot(obsBase.x - target.x, obsBase.y - target.y) <= 145
  ) {
    spottedBy.push('Turret');
  }

  if (
    !inBush &&
    minions.some(
      (m) =>
        m.side === observerSide &&
        Math.hypot(m.x - target.x, m.y - target.y) <= 78
    )
  ) {
    spottedBy.push('Minion Wave');
  }

  if (mapVariant === 'healing_turtle') {
    const wispA = flipMapCoord({ x: 405, y: 405 }, flippedLanes);
    const wispB = flipMapCoord({ x: 595, y: 595 }, flippedLanes);
    if (
      Math.hypot(target.x - wispA.x, target.y - wispA.y) <= 75 ||
      Math.hypot(target.x - wispB.x, target.y - wispB.y) <= 75
    ) {
      spottedBy.push('Revealing Wisp');
    }
  }

  return { spotted: spottedBy.length > 0, spottedBy, inBush };
}

/**
 * Highest-Probability Autonomous What-If Happenings Engine!
 * Now also factors in Live Built Items (Sky Piercer, Wind of Nature, Winter Crown, Immortality),
 * Cooldown Flags (Ult Down, Flicker/Purify Down), and Lane Wave Priority (Pushing vs Crashing)!
 */
function applyAutonomousWhatIfHappenings(params: {
  heroes: SimHeroState[];
  controlledKeys: Set<string>;
  creeps: CreepCampState[];
  turrets: TurretState[];
  minions: MinionDot[];
  allySide: TeamSide;
  mapVariant: MapVariantId;
  enemyMentality: EnemyMentality;
  wavePriority: Record<'EXP' | 'Mid' | 'Gold', WavePriorityState>;
  flippedLanes: boolean;
}): AutonomousHappening[] {
  const {
    heroes,
    controlledKeys,
    creeps,
    turrets,
    minions,
    allySide,
    mapVariant,
    enemyMentality,
    wavePriority,
    flippedLanes,
  } = params;

  if (controlledKeys.size === 0) return [];

  const controlledHeroes = heroes.filter((h) => controlledKeys.has(h.key));
  const activeObj = creeps.find(
    (c) =>
      (c.kind === 'turtle' || c.kind === 'lord') &&
      (c.alive || (c.respawnInSec > 0 && c.respawnInSec <= 18))
  );
  const bushes = getMapBushes(mapVariant, flippedLanes);

  const spottedMap = new Map<string, { spotted: boolean; inBush: boolean }>();
  for (const ch of controlledHeroes) {
    const oppSide: TeamSide = ch.side === 'blue' ? 'red' : 'blue';
    const vis = isHeroSpottedBySide({
      target: ch,
      observerSide: oppSide,
      heroes,
      turrets,
      minions,
      mapVariant,
      flippedLanes,
    });
    spottedMap.set(ch.key, { spotted: vis.spotted, inBush: vis.inBush });
  }

  const happenings: AutonomousHappening[] = [];

  interface CandidateDecision {
    score: number;
    actionCode: string;
    actionLabel: string;
    target: MapCoordinate;
    moveSecBudget: number;
    reason: string;
  }

  for (const agent of heroes) {
    if (controlledKeys.has(agent.key)) continue;

    const isEnemyToUser = agent.side !== allySide;
    const oppSide: TeamSide = agent.side === 'blue' ? 'red' : 'blue';
    const agentName = agent.hero ? agent.hero.name : `${agent.side} ${agent.lane}`;
    const speed = agent.movement.mapUnitsPerSec;
    const maxReach = speed * 7.5 + (agent.movement.globalReach && !agent.scenarioFlags.ultDown ? 320 : 0);

    const agentHasSkyPiercer = agent.liveItems.includes('Sky Piercer');
    const agentUltPenalty = agent.scenarioFlags.ultDown ? -16 : 0;

    const aggroMult = isEnemyToUser
      ? enemyMentality === 'aggressive'
        ? 1.24
        : enemyMentality === 'balanced'
          ? 1.0
          : enemyMentality === 'objective'
            ? 0.86
            : 0.68
      : 1.04;

    const myStandingTurrets = turrets.filter((tr) => tr.side === agent.side && tr.standing);
    const enemyStandingTurrets = turrets.filter((tr) => tr.side === oppSide && tr.standing);
    const controlledOpponents = controlledHeroes.filter((c) => c.side === oppSide);
    const controlledAllies = controlledHeroes.filter((c) => c.side === agent.side);

    // Check if agent's own lane wave is crashing into their turret!
    const myLaneKey =
      agent.lane === 'EXP' || agent.lane === 'Mid' || agent.lane === 'Gold'
        ? agent.lane
        : null;
    const waveCrashingMyTower =
      myLaneKey !== null &&
      ((agent.side === allySide && wavePriority[myLaneKey] === 'crashing') ||
        (agent.side !== allySide && wavePriority[myLaneKey] === 'pushing'));
    const wavePushingEnemyTower =
      myLaneKey !== null &&
      ((agent.side === allySide && wavePriority[myLaneKey] === 'pushing') ||
        (agent.side !== allySide && wavePriority[myLaneKey] === 'crashing'));

    const candidates: CandidateDecision[] = [];

    // 1. INTERCEPT / COLLAPSE GANK on a SPOTTED controlled opponent (accounts for items + spell CDs!)
    for (const opp of controlledOpponents) {
      const oppVis = spottedMap.get(opp.key);
      const dist = Math.hypot(opp.x - agent.x, opp.y - agent.y);
      if (oppVis?.spotted && dist <= maxReach) {
        const oppIsSquishy = !opp.hero || opp.hero.attributes.frontline < 55;
        const oppNoEscapeSpell = Boolean(opp.scenarioFlags.spellDown);
        const oppHasSurvivalItemUp =
          Boolean(opp.keyItemActive) &&
          ['Wind of Nature', 'Winter Crown', 'Immortality'].includes(opp.keyItemActive ?? '') &&
          !opp.scenarioFlags.itemActiveDown;
        const isHunter =
          agent.lane === 'Jungle' ||
          agent.lane === 'Roam' ||
          agent.lane === 'Mid' ||
          Boolean(
            agent.hero &&
              (agent.hero.roles.includes('Assassin') ||
                agent.hero.tags.includes('Pick-Off') ||
                agent.hero.tags.includes('Hard-Engage'))
          );
        const alliesNearTarget = heroes.filter(
          (h) => h.side === agent.side && Math.hypot(h.x - opp.x, h.y - opp.y) <= 270
        ).length;
        const enemiesNearTarget = heroes.filter(
          (h) => h.side === oppSide && Math.hypot(h.x - opp.x, h.y - opp.y) <= 240
        ).length;

        const base =
          49 +
          clamp((1 - dist / Math.max(200, maxReach)) * 27, 4, 27) +
          (isHunter ? 14 : -4) +
          (oppIsSquishy && agent.hero?.roles.includes('Assassin') ? 11 : 0) +
          (oppNoEscapeSpell ? 15 : 0) +
          (oppHasSurvivalItemUp ? -11 : 0) +
          (agentHasSkyPiercer ? 8 : 0) +
          agentUltPenalty +
          (alliesNearTarget >= enemiesNearTarget ? 9 : -14) +
          (agent.level >= 4 ? 6 : -8) +
          (agent.movement.globalReach && !agent.scenarioFlags.ultDown ? 10 : 0);

        const targetName = opp.hero ? opp.hero.name : opp.lane;
        const actionCode =
          agent.movement.globalReach && !agent.scenarioFlags.ultDown && dist > 310
            ? 'GLOBAL'
            : 'INTERCEPT';

        const cdHint = oppNoEscapeSpell
          ? ` (${opp.battleSpell} DOWN!)`
          : agentHasSkyPiercer
            ? ' (Sky Piercer online)'
            : '';

        candidates.push({
          score: base * aggroMult,
          actionCode,
          actionLabel:
            actionCode === 'GLOBAL'
              ? `Global Rotate onto ${targetName}`
              : `Intercept / Collapse ${targetName}`,
          target: { x: opp.x, y: opp.y },
          moveSecBudget: actionCode === 'GLOBAL' ? 3.8 : 2.9,
          reason: `${targetName} spotted${cdHint} — ${Math.max(1, Math.round(dist / speed))}s ETA (${agent.movement.effectiveMs} MS)`,
        });
      }
    }

    // 2. DEFEND THREATENED TURRET OR CRASHING WAVE
    if (waveCrashingMyTower && myLaneKey) {
      const myLaneTurret = myStandingTurrets.find((tr) => tr.lane === myLaneKey);
      if (myLaneTurret) {
        candidates.push({
          score: 74 + (isEnemyToUser && enemyMentality === 'defensive' ? 10 : 0),
          actionCode: 'CLEAR-WAVE',
          actionLabel: `Clear Crashing ${myLaneKey} Wave`,
          target: { x: myLaneTurret.x, y: myLaneTurret.y },
          moveSecBudget: 2.8,
          reason: `Double wave crashing ${myLaneKey} ${myLaneTurret.label} — pinned to clear before rotating`,
        });
      }
    }

    for (const opp of controlledOpponents) {
      const oppVis = spottedMap.get(opp.key);
      if (!oppVis?.spotted) continue;
      const threatenedTurret = myStandingTurrets.find(
        (tr) => Math.hypot(tr.x - opp.x, tr.y - opp.y) <= 185
      );
      if (threatenedTurret) {
        const dist = Math.hypot(threatenedTurret.x - agent.x, threatenedTurret.y - agent.y);
        if (dist <= maxReach + 90) {
          const isWaveClear =
            agent.lane === 'Mid' || agent.lane === 'Gold' || agent.lane === 'EXP';
          const score =
            (62 +
              (isWaveClear ? 16 : 2) +
              clamp((1 - dist / 460) * 20, 0, 20) +
              (isEnemyToUser && enemyMentality === 'defensive' ? 14 : 0)) *
            (threatenedTurret.hpPct < 55 ? 1.12 : 1.0);
          candidates.push({
            score,
            actionCode: 'DEFEND',
            actionLabel: `Defend ${threatenedTurret.lane} ${threatenedTurret.label}`,
            target: { x: threatenedTurret.x, y: threatenedTurret.y },
            moveSecBudget: 3.1,
            reason: `Protecting ${threatenedTurret.lane} turret (${threatenedTurret.hpPct}% HP) against ${opp.hero?.name ?? opp.lane}`,
          });
        }
      }
    }

    // 3. COUNTER-INVADE UNGUARDED ENEMY BUFF
    if (
      agent.lane === 'Jungle' ||
      (agent.hero && (agent.hero.roles.includes('Assassin') || agent.hero.id === 'hilda'))
    ) {
      const oppJungler = heroes.find((h) => h.side === oppSide && h.lane === 'Jungle');
      const oppBuffs = creeps.filter(
        (c) =>
          c.side === oppSide &&
          c.alive &&
          (c.kind === 'purple_buff' || c.kind === 'orange_buff')
      );
      for (const buff of oppBuffs) {
        const junglerFar =
          oppJungler && Math.hypot(oppJungler.x - buff.x, oppJungler.y - buff.y) >= 310;
        const dist = Math.hypot(buff.x - agent.x, buff.y - agent.y);
        if (junglerFar && dist <= maxReach) {
          const objMentalityBoost =
            isEnemyToUser && enemyMentality === 'objective' ? 18 : 6;
          candidates.push({
            score:
              62 +
              objMentalityBoost +
              (agent.lane === 'Jungle' ? 14 : 4) +
              clamp((1 - dist / 420) * 16, 0, 16),
            actionCode: 'INVADE',
            actionLabel: `Counter-Invade ${buff.shortLabel}`,
            target: { x: buff.x, y: buff.y },
            moveSecBudget: 3.2,
            reason: `${oppJungler?.hero?.name ?? 'Enemy Jungler'} showed cross-map — stealing live ${buff.shortLabel}`,
          });
        }
      }
    }

    // 4. CROSS-MAP TURRET SPLIT-PUSH (amplified when wave is pushing enemy turret!)
    const isSplitCapable =
      agent.lane === 'EXP' ||
      agent.lane === 'Gold' ||
      Boolean(
        agent.hero &&
          (agent.hero.tags.includes('Split-Push') ||
            SPLIT_PUSH_IDS.has(agent.hero.id) ||
            agent.hero.roles.includes('Marksman'))
      );
    if (isSplitCapable && enemyStandingTurrets.length > 0 && !waveCrashingMyTower) {
      const laneTurret =
        enemyStandingTurrets.find((tr) => tr.lane === agent.lane) ??
        enemyStandingTurrets
          .filter((tr) => tr.lane !== 'Mid')
          .sort(
            (a, b) =>
              Math.hypot(a.x - agent.x, a.y - agent.y) -
              Math.hypot(b.x - agent.x, b.y - agent.y)
          )[0];

      if (laneTurret) {
        const enemiesDefendingIt = heroes.filter(
          (h) => h.side === oppSide && Math.hypot(h.x - laneTurret.x, h.y - laneTurret.y) <= 230
        ).length;
        const dist = Math.hypot(laneTurret.x - agent.x, laneTurret.y - agent.y);
        if (enemiesDefendingIt === 0 && dist <= maxReach + 120) {
          const splitTrait =
            agent.hero &&
            (agent.hero.tags.includes('Split-Push') || SPLIT_PUSH_IDS.has(agent.hero.id))
              ? 18
              : 6;
          const objMentalityBoost =
            isEnemyToUser && enemyMentality === 'objective' ? 16 : 6;
          const wavePushBonus = wavePushingEnemyTower ? 13 : 0;
          candidates.push({
            score:
              56 +
              splitTrait +
              objMentalityBoost +
              wavePushBonus +
              clamp((1 - dist / 460) * 16, 0, 16),
            actionCode: 'SPLIT-PUSH',
            actionLabel: `Cross-Map Push ${laneTurret.lane} ${laneTurret.label}`,
            target: { x: laneTurret.x, y: laneTurret.y },
            moveSecBudget: 3.1,
            reason: `Zero defenders near enemy ${laneTurret.lane} ${laneTurret.label}${
              wavePushingEnemyTower ? ' with pushing wave' : ''
            }`,
          });
        }
      }
    }

    // 5. PEEL / BACKUP FOR AN ALLIED CONTROLLED HERO
    for (const allyCtrl of controlledAllies) {
      const dist = Math.hypot(allyCtrl.x - agent.x, allyCtrl.y - agent.y);
      const enemiesNearAlly = heroes.filter(
        (h) => h.side === oppSide && Math.hypot(h.x - allyCtrl.x, h.y - allyCtrl.y) <= 290
      ).length;
      if (enemiesNearAlly >= 1 && dist <= maxReach) {
        const isPeelRole =
          agent.lane === 'Roam' ||
          agent.lane === 'Mid' ||
          Boolean(
            agent.hero &&
              (agent.hero.tags.includes('Healer') ||
                agent.hero.tags.includes('Cleanse') ||
                agent.hero.tags.includes('Shield-Sustain'))
          );
        const allyName = allyCtrl.hero ? allyCtrl.hero.name : allyCtrl.lane;
        const score =
          56 +
          (isPeelRole ? 20 : 6) +
          enemiesNearAlly * 7 +
          (agent.movement.globalReach && !agent.scenarioFlags.ultDown ? 14 : 0) +
          clamp((1 - dist / maxReach) * 18, 0, 18);
        candidates.push({
          score,
          actionCode: agent.hero?.tags.includes('Healer') ? 'HEAL/PEEL' : 'BACKUP',
          actionLabel: `Rotate Backup for ${allyName}`,
          target: { x: allyCtrl.x, y: allyCtrl.y },
          moveSecBudget: agent.movement.globalReach && !agent.scenarioFlags.ultDown ? 3.8 : 2.9,
          reason: `${allyName} facing ${enemiesNearAlly} nearby enemies — ${agentName} arrives in ${Math.max(1, Math.round(dist / speed))}s`,
        });
      }
    }

    // 6. CONTEST / SECURE ACTIVE TURTLE OR LORD
    if (activeObj) {
      const dist = Math.hypot(activeObj.x - agent.x, activeObj.y - agent.y);
      if (dist <= maxReach + 80) {
        const isObjPriority =
          agent.lane === 'Jungle' ||
          agent.lane === 'Roam' ||
          agent.lane === 'EXP' ||
          Boolean(agent.hero?.tags.includes('Objective-Secure'));
        const retriDownPen =
          agent.lane === 'Jungle' && agent.scenarioFlags.spellDown ? -22 : 0;
        const score =
          50 +
          (isObjPriority ? 18 : 2) +
          (isEnemyToUser && enemyMentality === 'objective' ? 18 : 6) +
          retriDownPen +
          clamp((1 - dist / 430) * 18, 0, 18);
        candidates.push({
          score,
          actionCode: 'OBJECTIVE',
          actionLabel: `Zone & Secure ${activeObj.shortLabel}`,
          target: { x: activeObj.x, y: activeObj.y },
          moveSecBudget: 2.8,
          reason: `${activeObj.shortLabel} active — ${agent.lane} rotating to lock pit control`,
        });
      }
    }

    // 7. BUSH AMBUSH / TRAP SETUP
    const unseenNearbyOpp = controlledOpponents.find((opp) => {
      const vis = spottedMap.get(opp.key);
      return !vis?.spotted && Math.hypot(opp.x - agent.x, opp.y - agent.y) <= 280;
    });
    if (
      unseenNearbyOpp &&
      (agent.lane === 'Roam' ||
        agent.lane === 'Mid' ||
        agent.hero?.tags.includes('Pick-Off') ||
        agent.hero?.tags.includes('Hard-Engage'))
    ) {
      const nearestBush = bushes
        .slice()
        .sort(
          (a, b) =>
            Math.hypot(a.x - agent.x, a.y - agent.y) -
            Math.hypot(b.x - agent.x, b.y - agent.y)
        )[0];
      if (nearestBush && Math.hypot(nearestBush.x - agent.x, nearestBush.y - agent.y) <= 185) {
        const dgBonus =
          mapVariant === 'dangerous_grass'
            ? 12
            : mapVariant === 'revealing_wisps'
              ? -14
              : 0;
        candidates.push({
          score: 54 + dgBonus + (isEnemyToUser && enemyMentality === 'aggressive' ? 10 : 0),
          actionCode: 'AMBUSH',
          actionLabel: `Check / Trap ${nearestBush.label}`,
          target: { x: nearestBush.x, y: nearestBush.y },
          moveSecBudget: 2.2,
          reason: `Missing enemy pressure — ${agentName} anchoring ${nearestBush.label} for vision/pick-off`,
        });
      }
    }

    // 7B. FAST WAVE-CLEAR & LANE PRIORITY RESET (realistic chance heroes clear crashing/even waves first!)
    if (myLaneKey) {
      const enemyLaneMinions = minions.filter((m) => m.side === oppSide && m.lane === myLaneKey);
      if (enemyLaneMinions.length > 0) {
        const waveCenter = enemyLaneMinions[Math.floor(enemyLaneMinions.length / 2)];
        const distWave = Math.hypot(waveCenter.x - agent.x, waveCenter.y - agent.y);
        if (distWave <= maxReach) {
          const clearScore =
            52 +
            (waveCrashingMyTower ? 24 : 8) +
            (agent.lane === 'Mid' || agent.lane === 'Gold' ? 8 : 4) +
            (isEnemyToUser && enemyMentality === 'defensive' ? 12 : 0) +
            clamp((1 - distWave / 360) * 14, 0, 14);
          candidates.push({
            score: clearScore,
            actionCode: 'CLEAR WAVE',
            actionLabel: `Fast-Clear ${myLaneKey} Wave`,
            target: { x: waveCenter.x, y: waveCenter.y },
            moveSecBudget: 2.3,
            reason: waveCrashingMyTower
              ? `${myLaneKey} wave crashing turret — ${agentName} clears minions first to protect tower & gain gold`
              : `${agentName} clears ${myLaneKey} wave fast for lane priority before rotating`,
          });
        }
      }
    }

    // 7C. JUNGLE CAMP CLEAR / SAFE FARM (when Jungler or side carry has alive camps nearby)
    if (agent.lane === 'Jungle' || agent.lane === 'Gold' || agent.lane === 'EXP') {
      const nearestAliveCamp = creeps
        .filter(
          (c) =>
            c.alive &&
            c.kind !== 'turtle' &&
            c.kind !== 'lord' &&
            (c.side === agent.side || c.side === 'neutral')
        )
        .sort(
          (a, b) =>
            Math.hypot(a.x - agent.x, a.y - agent.y) -
            Math.hypot(b.x - agent.x, b.y - agent.y)
        )[0];
      if (nearestAliveCamp) {
        const distCamp = Math.hypot(nearestAliveCamp.x - agent.x, nearestAliveCamp.y - agent.y);
        if (distCamp <= 250) {
          candidates.push({
            score:
              51 +
              (agent.lane === 'Jungle' ? 14 : 4) +
              (nearestAliveCamp.kind === 'purple_buff' || nearestAliveCamp.kind === 'orange_buff' ? 10 : 0) +
              (isEnemyToUser && enemyMentality === 'defensive' ? 10 : 0),
            actionCode: 'CLEAR CAMP',
            actionLabel: `Clear ${nearestAliveCamp.shortLabel}`,
            target: { x: nearestAliveCamp.x, y: nearestAliveCamp.y },
            moveSecBudget: 2.1,
            reason: `${nearestAliveCamp.shortLabel} is alive (+${nearestAliveCamp.goldValue}g) — ${agentName} clears camp cleanly before contesting`,
          });
        }
      }
    }

    // 8. TACTICAL DISENGAGE if locally outnumbered or missing Ult/Spell
    const localEnemies = heroes.filter(
      (h) => h.side === oppSide && Math.hypot(h.x - agent.x, h.y - agent.y) <= 210
    ).length;
    const localAllies = heroes.filter(
      (h) =>
        h.side === agent.side &&
        h.key !== agent.key &&
        Math.hypot(h.x - agent.x, h.y - agent.y) <= 230
    ).length;
    if (localEnemies >= localAllies + 2 && myStandingTurrets.length > 0) {
      const safeTurret = myStandingTurrets
        .slice()
        .sort(
          (a, b) =>
            Math.hypot(a.x - agent.x, a.y - agent.y) -
            Math.hypot(b.x - agent.x, b.y - agent.y)
        )[0];
      const defBoost = isEnemyToUser && enemyMentality === 'defensive' ? 18 : 8;
      candidates.push({
        score:
          68 +
          defBoost +
          (agent.scenarioFlags.ultDown ? 10 : 0) +
          (agent.hero && agent.hero.attributes.frontline < 50 ? 12 : 0),
        actionCode: 'DISENGAGE',
        actionLabel: `Kite Back to ${safeTurret.lane} ${safeTurret.label}`,
        target: { x: safeTurret.x, y: safeTurret.y },
        moveSecBudget: 2.6,
        reason: `Outnumbered ${localAllies + 1}v${localEnemies} — retreating to turret safety`,
      });
    }

    if (candidates.length === 0) continue;

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (best.score < 56) continue;

    const rawScore = best.score;
    const compressed =
      rawScore <= 72 ? rawScore : 72 + 24 * (1 - Math.exp(-(rawScore - 72) / 28));
    const prob = clamp(Math.round(compressed), 46, 95);

    const origPos = { x: agent.x, y: agent.y };
    const distToTarget = Math.hypot(best.target.x - origPos.x, best.target.y - origPos.y);
    const maxStep = speed * best.moveSecBudget * (best.actionCode === 'GLOBAL' ? 1.5 : 0.72);
    const nextPos = moveTowardPoint(origPos, best.target, maxStep);
    const etaSec = Number(clamp(distToTarget / Math.max(36, speed), 0.5, 14).toFixed(1));

    agent.from = origPos;
    agent.x = nextPos.x;
    agent.y = nextPos.y;
    agent.to = moveTowardPoint(origPos, best.target, Math.min(distToTarget, maxStep * 1.45));
    agent.waypoint = undefined;
    agent.isAutonomousAdjusted = true;
    agent.reactionProb = prob;
    agent.reactionTag = `${prob}% ${best.actionCode}`;
    agent.reactionReason = best.reason;
    agent.actionLabel = best.actionLabel;

    happenings.push({
      heroKey: agent.key,
      heroName: agentName,
      side: agent.side,
      lane: agent.lane,
      probability: prob,
      actionCode: best.actionCode,
      actionLabel: best.actionLabel,
      reason: best.reason,
      effectiveMs: agent.movement.effectiveMs,
      etaSec,
    });
  }

  return happenings.sort((a, b) => b.probability - a.probability);
}

function computeAllyVisibilityAndAmbushZones(params: {
  heroes: SimHeroState[];
  turrets: TurretState[];
  minions: MinionDot[];
  creeps: CreepCampState[];
  allySide: TeamSide;
  mapVariant: MapVariantId;
  enemyMentality: EnemyMentality;
  flippedLanes: boolean;
}): AmbushBushZone[] {
  const {
    heroes,
    turrets,
    minions,
    creeps,
    allySide,
    mapVariant,
    enemyMentality,
    flippedLanes,
  } = params;

  const allies = heroes.filter((h) => h.side === allySide);
  const enemies = heroes.filter((h) => h.side !== allySide);
  const standingAllyTurrets = turrets.filter(
    (tr) => tr.side === allySide && tr.standing
  );

  for (const enemy of enemies) {
    const vis = isHeroSpottedBySide({
      target: enemy,
      observerSide: allySide,
      heroes,
      turrets,
      minions,
      mapVariant,
      flippedLanes,
    });
    enemy.visibleToAlly = vis.spotted;
  }

  for (const ally of allies) {
    ally.visibleToAlly = true;
  }

  const activeObj = creeps.find(
    (c) => (c.kind === 'turtle' || c.kind === 'lord') && c.alive
  );
  const mentalityBonus =
    enemyMentality === 'aggressive'
      ? 14
      : enemyMentality === 'balanced'
        ? 5
        : enemyMentality === 'objective'
          ? 4
          : -10;

  return getMapBushes(mapVariant, flippedLanes).map((bush) => {
    const isVisibleToAlly =
      allies.some((a) => {
        const d = Math.hypot(a.x - bush.x, a.y - bush.y);
        return d <= (a.hero && VISION_HERO_IDS.has(a.hero.id) ? 130 : bush.r + 34);
      }) ||
      standingAllyTurrets.some((tr) => Math.hypot(tr.x - bush.x, tr.y - bush.y) <= 108) ||
      (mapVariant === 'healing_turtle' &&
        (Math.hypot(bush.x - 440, bush.y - 440) <= 78 ||
          Math.hypot(bush.x - 560, bush.y - 560) <= 78));

    if (isVisibleToAlly) {
      return {
        id: bush.id,
        x: bush.x,
        y: bush.y,
        r: bush.r,
        label: bush.label,
        dangerPct: 0,
        likelyAmbushers: [],
        isVisibleToAlly: true,
      };
    }

    const scoredAmbushers = enemies
      .map((e) => {
        const dist = Math.hypot(e.x - bush.x, e.y - bush.y);
        const isAmbusher =
          e.hero &&
          (e.hero.roles.includes('Assassin') ||
            e.hero.tags.includes('Pick-Off') ||
            e.hero.tags.includes('Hard-Engage') ||
            e.hero.attributes.burst >= 82);
        const fogWeight = e.visibleToAlly ? 0.52 : 1.0;
        const proximityScore =
          clamp(1 - dist / 330, 0, 1) * (isAmbusher ? 50 : 32) * fogWeight;
        return {
          name: e.hero ? e.hero.name : `Enemy ${e.lane}`,
          score: proximityScore,
        };
      })
      .filter((item) => item.score > 5)
      .sort((a, b) => b.score - a.score);

    const sumScore = scoredAmbushers
      .slice(0, 2)
      .reduce((acc, item) => acc + item.score, 0);

    const objBoost =
      activeObj && Math.hypot(activeObj.x - bush.x, activeObj.y - bush.y) <= 210
        ? enemyMentality === 'objective'
          ? 24
          : 15
        : 0;

    const lostTurretBoost = turrets.some(
      (tr) =>
        tr.side === allySide &&
        !tr.standing &&
        Math.hypot(tr.x - bush.x, tr.y - bush.y) <= 220
    )
      ? 10
      : 0;

    const dgBoost = mapVariant === 'dangerous_grass' ? 12 : 0;

    const dangerPct = clamp(
      Math.round(sumScore + objBoost + lostTurretBoost + dgBoost + mentalityBonus),
      0,
      96
    );

    return {
      id: bush.id,
      x: bush.x,
      y: bush.y,
      r: bush.r,
      label: bush.label,
      dangerPct: scoredAmbushers.length === 0 && objBoost === 0 ? 0 : dangerPct,
      likelyAmbushers: scoredAmbushers.slice(0, 2).map((s) => s.name),
      isVisibleToAlly: false,
    };
  });
}

function evaluateMultiHeroWhatIfBranches(params: {
  timeline: StrategyEventFrame[];
  branches: Record<string, WhatIfWaypoint[]>;
  heroes: SimHeroState[];
  happenings: AutonomousHappening[];
  currentTimeSec: number;
  allySide: TeamSide;
  mapVariant: MapVariantId;
  enemyMentality: EnemyMentality;
  blueWinProb: number;
  turretStance: TurretStance;
  wavePriority: Record<'EXP' | 'Mid' | 'Gold', WavePriorityState>;
  flippedLanes: boolean;
}): WhatIfBranchComparison | null {
  const {
    timeline,
    branches,
    heroes,
    happenings,
    currentTimeSec,
    allySide,
    mapVariant,
    enemyMentality,
    blueWinProb,
    turretStance,
    wavePriority,
    flippedLanes,
  } = params;

  const entries = Object.entries(branches).filter(([, wps]) => wps.length > 0);
  if (entries.length === 0) return null;

  let globalStart = MAX_MATCH_TIME_SEC;
  let globalEnd = 0;
  let totalWaypoints = 0;

  for (const [, wps] of entries) {
    const sorted = [...wps].sort((a, b) => a.timeSec - b.timeSec);
    globalStart = Math.min(globalStart, sorted[0].timeSec);
    globalEnd = Math.max(globalEnd, sorted[sorted.length - 1].timeSec);
    totalWaypoints += sorted.length;
  }

  const startSec = globalStart;
  const endSec = Math.max(
    startSec + 25,
    Math.min(MAX_MATCH_TIME_SEC, Math.max(globalEnd, currentTimeSec))
  );
  const durationMin = Math.max(0.45, (endSec - startSec) / 60);

  const steps = 7;
  const heroPaths: WhatIfBranchComparison['heroPaths'] = [];

  let totalAllyGoldSwing = 0;
  let totalAllyExpSwing = 0;
  let origRiskAccum = 0;
  let branchRiskAccum = 0;
  let origRiskCount = 0;
  let allyTowerPressure = 0;
  let allyObjDelta = 0;
  let allyAmbushTicks = 0;

  const aggroMult =
    enemyMentality === 'aggressive'
      ? 1.28
      : enemyMentality === 'balanced'
        ? 1.0
        : enemyMentality === 'objective'
          ? 0.8
          : 0.65;

  const controlledHeroNames: string[] = [];

  for (const [heroKey, rawWps] of entries) {
    const sorted = [...rawWps].sort((a, b) => a.timeSec - b.timeSec);
    const heroObj = heroes.find((h) => h.key === heroKey);
    if (!heroObj) continue;

    controlledHeroNames.push(heroObj.hero ? heroObj.hero.name : heroObj.lane);

    const subjectSide = heroObj.side;
    const oppSide: TeamSide = subjectSide === 'blue' ? 'red' : 'blue';
    const sideSign = subjectSide === allySide ? 1 : -1;

    const origPath: MapCoordinate[] = [];
    const brPath: MapCoordinate[] = [];

    let origGoldBonus = 0;
    let branchGoldBonus = 0;
    let origExpBonus = 0;
    let branchExpBonus = 0;
    let origRiskSum = 0;
    let branchRiskSum = 0;

    for (let i = 0; i <= steps; i++) {
      const sampleT = startSec + ((endSec - startSec) * i) / steps;
      const origPos = getBaseHeroPosAtTime(timeline, heroKey, sampleT, flippedLanes);
      const branchPos = getBranchPosAtTime(sorted, sampleT, origPos);
      origPath.push({ x: Math.round(origPos.x), y: Math.round(origPos.y) });
      brPath.push({ x: Math.round(branchPos.x), y: Math.round(branchPos.y) });

      const creeps = computeCreepStates(sampleT, mapVariant, flippedLanes);
      const minions = computeMinionWaves(sampleT, allySide, wavePriority, flippedLanes);
      const turrets = computeTurretStates(sampleT, blueWinProb, allySide, turretStance, flippedLanes);
      const oppTurrets = turrets.filter((tr) => tr.side === oppSide && tr.standing);

      const win = getEventWindowForTime(sampleT);
      const frame = timeline.find((f) => f.id === win.id) ?? timeline[0];
      const progress = clamp((sampleT - win.startSec) / Math.max(1, win.endSec - win.startSec), 0, 1);

      const oppPositions = frame.placements
        .filter((p) => p.side === oppSide)
        .map((p) => {
          const k = `${p.side}-${p.lane}`;
          const bWps = branches[k];
          const base = flipMapCoord(interpolatePlacement(p, progress), flippedLanes);
          return bWps && bWps.length > 0 ? getBranchPosAtTime(bWps, sampleT, base) : base;
        });

      const allyPositions = frame.placements
        .filter((p) => p.side === subjectSide && `${p.side}-${p.lane}` !== heroKey)
        .map((p) => {
          const k = `${p.side}-${p.lane}`;
          const bWps = branches[k];
          const base = flipMapCoord(interpolatePlacement(p, progress), flippedLanes);
          return bWps && bWps.length > 0 ? getBranchPosAtTime(bWps, sampleT, base) : base;
        });

      const scorePt = (pt: MapCoordinate) => {
        const inBush = isPointInBush(pt, mapVariant, flippedLanes);
        const nearCreep = creeps.find((c) => c.alive && Math.hypot(c.x - pt.x, c.y - pt.y) <= 115);
        const nearWave = minions.some(
          (m) => m.side === oppSide && Math.hypot(m.x - pt.x, m.y - pt.y) <= 125
        );
        const nearOppTower = oppTurrets.some(
          (tr) => Math.hypot(tr.x - pt.x, tr.y - pt.y) <= 165
        );
        const nearObj = creeps.some(
          (c) =>
            (c.kind === 'turtle' || c.kind === 'lord') &&
            c.alive &&
            Math.hypot(c.x - pt.x, c.y - pt.y) <= 165
        );

        const oppClose = oppPositions.filter((ep) => Math.hypot(ep.x - pt.x, ep.y - pt.y) <= 275).length;
        const allyClose = allyPositions.filter((ap) => Math.hypot(ap.x - pt.x, ap.y - pt.y) <= 240).length;
        const spotted =
          oppPositions.some((ep) => Math.hypot(ep.x - pt.x, ep.y - pt.y) <= (inBush ? 58 : 128)) ||
          oppTurrets.some((tr) => Math.hypot(tr.x - pt.x, tr.y - pt.y) <= 108);

        let g = 0;
        let xp = 0;
        if (nearCreep) {
          g += nearCreep.goldValue * 0.72;
          xp += nearCreep.expValue * 0.55;
        }
        if (nearWave) {
          g += 105;
          xp += 120;
        }
        if (nearOppTower && oppClose <= 1) {
          g += sampleT < 300 ? 145 : 115;
          xp += 45;
        }
        if (!nearCreep && !nearWave && inBush) {
          g -= 45;
          xp -= 30;
        }

        const risk = spotted
          ? clamp((24 + oppClose * 18 + (nearOppTower ? 15 : 0) - allyClose * 13) * aggroMult, 10, 95)
          : clamp(12 + oppClose * 6, 6, 36);

        return { g, xp, risk, nearOppTower, nearObj, inBush, spotted };
      };

      const o = scorePt(origPos);
      const b = scorePt(branchPos);

      origGoldBonus += o.g / (steps + 1);
      branchGoldBonus += b.g / (steps + 1);
      origExpBonus += o.xp / (steps + 1);
      branchExpBonus += b.xp / (steps + 1);
      origRiskSum += o.risk / (steps + 1);
      branchRiskSum += b.risk / (steps + 1);

      if (subjectSide === allySide) {
        if (b.nearOppTower) allyTowerPressure += 1;
        if (b.nearObj) allyObjDelta += 1;
        if (o.nearObj) allyObjDelta -= 1;
        if (b.inBush && !b.spotted) allyAmbushTicks += 1;
      }
    }

    totalAllyGoldSwing += Math.round((branchGoldBonus - origGoldBonus) * durationMin * 1.45) * sideSign;
    totalAllyExpSwing += Math.round((branchExpBonus - origExpBonus) * durationMin * 1.35) * sideSign;

    if (subjectSide === allySide) {
      origRiskAccum += origRiskSum;
      branchRiskAccum += branchRiskSum;
      origRiskCount += 1;
    } else {
      origRiskAccum += 35;
      branchRiskAccum += clamp(35 - (branchRiskSum - origRiskSum) * 0.45, 10, 85);
      origRiskCount += 1;
    }

    heroPaths.push({
      heroKey,
      side: subjectSide,
      isUserHero: heroObj.isUserHero,
      originalPath: origPath,
      branchPath: brPath,
      waypoints: sorted,
    });
  }

  const primary = heroPaths.find((hp) => hp.isUserHero) ?? heroPaths[0];
  const primaryHero = heroes.find((h) => h.key === primary.heroKey);
  const baseEcon = computeHeroEconomy({
    lane: primaryHero?.lane ?? 'Gold',
    timeSec: endSec,
    sideAdvantage: (allySide === 'blue' ? 1 : -1) * ((blueWinProb - 50) / 50),
    mapVariant,
  });

  const goldSwing = totalAllyGoldSwing;
  const expSwing = totalAllyExpSwing;
  const originalGold = baseEcon.gold;
  const branchGold = Math.max(300, baseEcon.gold + goldSwing);

  const originalRiskPct = Math.round(origRiskAccum / Math.max(1, origRiskCount));
  const branchRiskPct = Math.round(branchRiskAccum / Math.max(1, origRiskCount));
  const riskDelta = branchRiskPct - originalRiskPct;

  const allyAutoEdges = happenings
    .filter((h) => h.side === allySide && ['INVADE', 'SPLIT-PUSH', 'GLOBAL', 'BACKUP'].includes(h.actionCode))
    .length;
  const enemyAutoPunish = happenings
    .filter((h) => h.side !== allySide && ['INTERCEPT', 'INVADE', 'SPLIT-PUSH'].includes(h.actionCode) && h.probability >= 72)
    .length;

  const rawWinDelta =
    goldSwing / 245 +
    allyObjDelta * 0.65 +
    (allyTowerPressure >= 2 && branchRiskPct < 58 ? 1.8 : 0) +
    (allyAmbushTicks >= 2 ? 1.2 : 0) +
    allyAutoEdges * 0.55 -
    enemyAutoPunish * 0.5 -
    riskDelta * 0.09;

  const winProbDelta = Number(clamp(rawWinDelta, -12.5, 12.5).toFixed(1));

  let tradeCallout =
    entries.length > 1
      ? `${entries.length}-Hero Custom Macro Scenario`
      : 'Balanced Rotation Alternative';
  if (allyTowerPressure >= 2 && allyObjDelta < 0) {
    tradeCallout = `Cross-Map Turret Trade (${goldSwing >= 0 ? '+' : ''}${goldSwing}g) vs. Enemy Objective`;
  } else if (allyTowerPressure >= 2) {
    tradeCallout = `Side-Lane Turret Siege Pressure (${goldSwing >= 0 ? '+' : ''}${goldSwing}g)`;
  } else if (allyObjDelta > 0) {
    tradeCallout = `Proactive Objective Control Setup (+${allyObjDelta} windows)`;
  } else if (allyAmbushTicks >= 2) {
    tradeCallout = `Fog-of-War Pick-Off Ambush Setup (${branchRiskPct}% risk)`;
  } else if (goldSwing >= 160) {
    tradeCallout = `Accelerated Economy & Tempo Swing (+${goldSwing}g)`;
  } else if (branchRiskPct >= 62) {
    tradeCallout = `High-Exposure Overextension (${branchRiskPct}% Collapse Risk)`;
  }

  const verdict: WhatIfBranchComparison['verdict'] =
    winProbDelta >= 1.0 ? 'better' : winProbDelta <= -1.0 ? 'risky' : 'even';

  const topAuto = happenings[0];
  const autoNote = topAuto
    ? ` Highest-prob reaction: ${topAuto.heroName} (${topAuto.probability}% ${topAuto.actionLabel}).`
    : '';

  const summary =
    verdict === 'better'
      ? `Outperforms default playbook by +${winProbDelta}% win odds (${goldSwing >= 0 ? '+' : ''}${goldSwing}g, ${branchRiskPct}% vs ${originalRiskPct}% risk).${autoNote}`
      : verdict === 'risky'
        ? `Riskier than default (${winProbDelta}% win odds, ${branchRiskPct}% risk).${autoNote}`
        : `Even macro trade (${winProbDelta >= 0 ? '+' : ''}${winProbDelta}% win odds, ${goldSwing >= 0 ? '+' : ''}${goldSwing}g).${autoNote}`;

  return {
    active: true,
    heroKey: primary.heroKey,
    heroName: primaryHero?.hero?.name ?? primaryHero?.lane ?? 'Hero',
    controlledCount: entries.length,
    controlledHeroNames,
    startSec: Math.round(startSec),
    endSec: Math.round(endSec),
    waypointCount: totalWaypoints,
    originalGold,
    branchGold,
    goldSwing,
    expSwing,
    winProbDelta,
    originalRiskPct,
    branchRiskPct,
    tradeCallout,
    verdict,
    summary,
    originalPath: primary.originalPath,
    branchPath: primary.branchPath,
    heroPaths,
    happenings: happenings.slice(0, 6),
  };
}

/**
 * Full Continuous-Time Match Simulation + Live Built Items + Cooldown Flags
 * + Jungle Lv.4 Race + Wave Priority + Flip EXP/Gold Side + Movement Speed Physics
 * + Multi-Hero What-If + Highest-Probability Autonomous Happenings + Fog-of-War Engine.
 */
export function computeSimulationSnapshot(params: {
  timeSec: number;
  timeline: StrategyEventFrame[];
  allySide: TeamSide;
  mapVariant: MapVariantId;
  enemyMentality: EnemyMentality;
  blueWinProb: number;
  draggedHeroKey: string | null;
  draggedPos: MapCoordinate | null;
  turretStance?: TurretStance;
  whatIfHeroKey?: string | null;
  whatIfWaypoints?: WhatIfWaypoint[];
  whatIfBranches?: Record<string, WhatIfWaypoint[]>;
  flippedLanes?: boolean;
  blueJungleStart?: JungleStartSide;
  redJungleStart?: JungleStartSide;
  wavePriority?: Record<'EXP' | 'Mid' | 'Gold', WavePriorityState>;
  heroBuildsByKey?: Map<string, HeroBuildPlan>;
  heroFlags?: Record<string, HeroScenarioFlags>;
  mapOverrides?: MapLayoutOverrides;
}): SimulationSnapshot {
  const {
    timeSec,
    timeline,
    allySide,
    mapVariant,
    enemyMentality,
    blueWinProb,
    draggedHeroKey,
    draggedPos,
    turretStance = 'offensive',
    whatIfHeroKey = null,
    whatIfWaypoints = [],
    whatIfBranches = {},
    flippedLanes = false,
    blueJungleStart = 'purple',
    redJungleStart = 'purple',
    wavePriority = { EXP: 'even', Mid: 'even', Gold: 'even' },
    heroBuildsByKey,
    heroFlags = {},
    mapOverrides,
  } = params;

  const t = clamp(timeSec, 0, MAX_MATCH_TIME_SEC);
  const win = getEventWindowForTime(t);
  const rawFrame = timeline.find((f) => f.id === win.id) ?? timeline[0];
  const activeFrame: StrategyEventFrame = flippedLanes
    ? {
        ...rawFrame,
        zones: rawFrame.zones.map((z) => {
          const pt = flipMapCoord({ x: z.x, y: z.y }, true);
          return { ...z, x: pt.x, y: pt.y };
        }),
      }
    : rawFrame;

  const progress = clamp(
    (t - win.startSec) / Math.max(1, win.endSec - win.startSec),
    0,
    1
  );

  const mergedBranches: Record<string, WhatIfWaypoint[]> = { ...whatIfBranches };
  if (whatIfHeroKey && whatIfWaypoints.length > 0 && !mergedBranches[whatIfHeroKey]) {
    mergedBranches[whatIfHeroKey] = whatIfWaypoints;
  }

  const creeps = computeCreepStates(t, mapVariant, flippedLanes, mapOverrides);
  const minions = computeMinionWaves(t, allySide, wavePriority, flippedLanes);
  const turrets = computeTurretStates(t, blueWinProb, allySide, turretStance, flippedLanes, mapOverrides);
  const blueAdvantage = (blueWinProb - 50) / 50;

  const blueHeavyCC = rawFrame.placements.filter(
    (p) => p.side === 'blue' && p.hero && p.hero.attributes.cc >= 82
  ).length;
  const redHeavyCC = rawFrame.placements.filter(
    (p) => p.side === 'red' && p.hero && p.hero.attributes.cc >= 82
  ).length;

  // Compute Jungler Lv.4 Race Timings (now factoring in Seasoned Hunter Emblem Talent from live builds!)
  const blueJglHero = rawFrame.placements.find((p) => p.side === 'blue' && p.lane === 'Jungle')?.hero ?? null;
  const redJglHero = rawFrame.placements.find((p) => p.side === 'red' && p.lane === 'Jungle')?.hero ?? null;
  const blueJglEmblemDelta = heroBuildsByKey?.get('blue-Jungle')?.emblemSet?.jungleClearDeltaSec ?? 0;
  const redJglEmblemDelta = heroBuildsByKey?.get('red-Jungle')?.emblemSet?.jungleClearDeltaSec ?? 0;
  const blueLv4Sec = clamp(
    (blueJglHero ? estimateJungleClearSec(blueJglHero) : 96) + blueJglEmblemDelta,
    80,
    138
  );
  const redLv4Sec = clamp(
    (redJglHero ? estimateJungleClearSec(redJglHero) : 96) + redJglEmblemDelta,
    80,
    138
  );
  const jungleRace: JungleRaceSummary = {
    blueJungler: blueJglHero?.name ?? 'Blue Jungler',
    blueStart: blueJungleStart,
    blueLv4Sec,
    redJungler: redJglHero?.name ?? 'Red Jungler',
    redStart: redJungleStart,
    redLv4Sec,
    leader:
      Math.abs(blueLv4Sec - redLv4Sec) <= 2
        ? 'even'
        : blueLv4Sec < redLv4Sec
          ? 'blue'
          : 'red',
    note:
      Math.abs(blueLv4Sec - redLv4Sec) <= 2
        ? `Neck-and-neck Lv.4 timing (${formatMatchClock(blueLv4Sec)} vs ${formatMatchClock(redLv4Sec)}) — Mid lane priority decides 0:43 Litho.`
        : blueLv4Sec < redLv4Sec
          ? `${blueJglHero?.name ?? 'Blue'} hits Lv.4 ${redLv4Sec - blueLv4Sec}s faster (${formatMatchClock(blueLv4Sec)}) — owns first Ult + Retri window at 2:00 Turtle!`
          : `${redJglHero?.name ?? 'Red'} hits Lv.4 ${blueLv4Sec - redLv4Sec}s faster (${formatMatchClock(redLv4Sec)}) — watch early invade & Litho contest.`,
  };

  const controlledKeys = new Set<string>();

  // 1. Base smoothly-interpolated positions + Economy + Live Items + MS + Skill Range for all 10 heroes
  const baseHeroes: SimHeroState[] = rawFrame.placements.map((p) => {
    const key = `${p.side}-${p.lane}`;
    const isDragged = Boolean(draggedHeroKey && draggedPos && draggedHeroKey === key);
    const branchWps = mergedBranches[key];
    const sortedWps =
      branchWps && branchWps.length > 0
        ? [...branchWps].sort((a, b) => a.timeSec - b.timeSec)
        : [];
    const isBranchControlled =
      !isDragged && sortedWps.length > 0 && t >= sortedWps[0].timeSec - 1;

    if (isDragged || isBranchControlled) {
      controlledKeys.add(key);
    }

    // Apply Jungle Start opening pathing (0:00-1:25) when user switches Purple vs Orange Start!
    // At 0:00-0:20, Junglers walk cleanly out of their own Base gate directly to their chosen Start Buff;
    // at 0:20-1:25, they clear cleanly from Start Buff toward their second Buff!
    let baseFrom = flipMapCoord(p.from, flippedLanes);
    let baseTo = flipMapCoord(p.to, flippedLanes);
    let baseWp = p.waypoint ? flipMapCoord(p.waypoint, flippedLanes) : undefined;
    let effectiveProgress = progress;
    if (p.lane === 'Jungle' && t < 85 && !isDragged && !isBranchControlled) {
      const startPref = p.side === 'blue' ? blueJungleStart : redJungleStart;
      const startCampId = `${p.side}_${startPref}`;
      const secondCampId = `${p.side}_${startPref === 'purple' ? 'orange' : 'purple'}`;
      const c1 = creeps.find((c) => c.id === startCampId);
      const c2 = creeps.find((c) => c.id === secondCampId);
      if (c1 && c2) {
        if (t < 20) {
          const baseGate = flipMapCoord(
            p.side === 'blue' ? { x: 205, y: 795 } : { x: 795, y: 205 },
            flippedLanes
          );
          baseFrom = baseGate;
          baseTo = { x: c1.x, y: c1.y };
          baseWp = undefined;
          effectiveProgress = clamp(t / 20, 0, 1);
        } else {
          baseFrom = { x: c1.x, y: c1.y };
          baseTo = { x: c2.x, y: c2.y };
          baseWp = undefined;
          effectiveProgress = clamp((t - 20) / 65, 0, 1);
        }
      }
    }

    const interp = interpolatePlacement(
      { ...p, from: baseFrom, to: baseTo, waypoint: baseWp },
      effectiveProgress
    );
    const pos = isDragged && draggedPos
      ? draggedPos
      : isBranchControlled
        ? getBranchPosAtTime(sortedWps, t, interp)
        : interp;

    const bonusVision = p.hero && VISION_HERO_IDS.has(p.hero.id) ? 32 : 0;
    const sightRadius = 122 + bonusVision;

    const econ = computeHeroEconomy({
      lane: p.lane,
      timeSec: t,
      sideAdvantage: p.side === 'blue' ? blueAdvantage : -blueAdvantage,
      mapVariant,
    });

    // Authentic Jungle Lv.4 timing adjustment between 1:20 and 1:55
    let level = econ.level;
    const jungleLv4Sec =
      p.lane === 'Jungle' ? (p.side === 'blue' ? blueLv4Sec : redLv4Sec) : null;
    if (jungleLv4Sec !== null && t >= jungleLv4Sec && level < 4) {
      level = 4;
    }

    const buildPlan = heroBuildsByKey?.get(key);
    const enemyCCCount = p.side === 'blue' ? redHeavyCC : blueHeavyCC;
    const battleSpell = buildPlan?.battleSpell ?? inferBattleSpell(p.hero, p.lane, enemyCCCount);
    const completedItems = buildPlan
      ? buildPlan.items.slice(0, econ.itemsCompleted).map((i) => i.name)
      : [];
    const earlySubItems =
      t >= 115 && t <= 360 && econ.itemsCompleted <= 2 && buildPlan?.earlyComponentRushes
        ? buildPlan.earlyComponentRushes.slice(0, 1).map((r) => r.itemName)
        : [];
    const liveItems = [...completedItems, ...earlySubItems];
    const keyItemActive =
      KEY_ACTIVE_ITEMS.find((itemName) => liveItems.includes(itemName)) ?? null;

    const flags: HeroScenarioFlags = heroFlags[key] ?? {};
    const combat = getHeroCombatProfile(p.hero, {
      battleSpell,
      spellReady: !flags.spellDown,
      ultReady: !flags.ultDown,
      level,
      liveItems,
    });
    const skillRangeRadius = Math.max(
      combat.pokeRangeUnits,
      estimateSkillRangeRadius(p.hero, battleSpell, flags)
    );
    const engageRangeRadius = combat.engageRangeUnits;

    const movement = estimateHeroMovementProfile({
      hero: p.hero,
      lane: p.lane,
      level,
      itemsCompleted: econ.itemsCompleted,
      timeSec: t,
      pos,
      mapVariant,
      emblemRiverMsBonus: buildPlan?.emblemSet?.riverMsBonus ?? 0,
    });

    return {
      key,
      side: p.side,
      lane: p.lane,
      hero: p.hero,
      isUserHero: p.isUserHero,
      isDragged,
      isBranchControlled,
      isAutonomousAdjusted: false,
      visibleToAlly: p.side === allySide,
      battleSpell,
      movement,
      liveItems,
      keyItemActive,
      skillRangeRadius,
      engageRangeRadius,
      combat,
      scenarioFlags: flags,
      jungleLv4Sec,
      x: pos.x,
      y: pos.y,
      from: baseFrom,
      to: isDragged && draggedPos
        ? draggedPos
        : isBranchControlled
          ? sortedWps[sortedWps.length - 1]
          : baseTo,
      waypoint: isDragged || isBranchControlled ? undefined : baseWp,
      level,
      gold: econ.gold,
      exp: econ.exp,
      expToNextPct: econ.expToNextPct,
      itemsCompleted: econ.itemsCompleted,
      sightRadius,
      actionLabel: isDragged
        ? 'Manual Position'
        : isBranchControlled
          ? 'What-If Controlled'
          : p.actionLabel,
      roleOrder: p.roleOrder,
    };
  });

  // 2. Highest-Probability Autonomous Happenings for ALL uncontrolled heroes!
  const happenings = applyAutonomousWhatIfHappenings({
    heroes: baseHeroes,
    controlledKeys,
    creeps,
    turrets,
    minions,
    allySide,
    mapVariant,
    enemyMentality,
    wavePriority,
    flippedLanes,
  });

  // 3. Detailed Sight-Range & Economy Feedback for the primary controlled/dragged subject
  const focusKey =
    draggedHeroKey ??
    Array.from(controlledKeys).find((k) =>
      baseHeroes.some((h) => h.key === k && h.isUserHero)
    ) ??
    Array.from(controlledKeys)[0] ??
    null;

  const subject =
    (focusKey ? baseHeroes.find((h) => h.key === focusKey) : null) ??
    baseHeroes.find((h) => h.isUserHero) ??
    null;

  let feedback: ExperimentalFeedback = {
    active: false,
    inBush: false,
    isSpottedByEnemy: false,
    spottedBy: [],
    gankRiskPct: 18,
    ambushOpportunityPct: 40,
    objectiveSwingPct: 0,
    goldRateDelta: 0,
    expRateDelta: 0,
    enemyMentalitySummary:
      ENEMY_MENTALITY_META.find((m) => m.id === enemyMentality)?.description ?? '',
    tacticalVerdict:
      'Click any hero to inspect live built items & toggle Ult/Spell/Active CDs, or drag any hero to simulate real-time autonomous reactions!',
    reactiveAgents: [],
  };

  if (subject && focusKey && controlledKeys.has(focusKey)) {
    const oppSide: TeamSide = subject.side === 'blue' ? 'red' : 'blue';
    const vis = isHeroSpottedBySide({
      target: subject,
      observerSide: oppSide,
      heroes: baseHeroes,
      turrets,
      minions,
      mapVariant,
      flippedLanes,
    });
    const inBush = vis.inBush;
    const isSpotted = vis.spotted;
    const spottedBy = vis.spottedBy;

    const enemyStandingTurrets = turrets.filter(
      (tr) => tr.side === oppSide && tr.standing
    );
    const nearbyAllies = baseHeroes.filter(
      (h) =>
        h.side === subject.side &&
        h.key !== subject.key &&
        Math.hypot(h.x - subject.x, h.y - subject.y) <= 240
    );
    const nearbyEnemies = baseHeroes.filter(
      (h) =>
        h.side === oppSide &&
        Math.hypot(h.x - subject.x, h.y - subject.y) <= 340
    );

    const mentalityAggro: Record<EnemyMentality, number> = {
      aggressive: 1.32,
      balanced: 1.0,
      objective: 0.78,
      defensive: 0.62,
    };
    const aggro = mentalityAggro[enemyMentality];

    const nearAliveCreep = creeps.find(
      (c) => c.alive && Math.hypot(c.x - subject.x, c.y - subject.y) <= 115
    );
    const nearMinionWave = minions.some(
      (m) => m.side === oppSide && Math.hypot(m.x - subject.x, m.y - subject.y) <= 125
    );
    const nearEnemyTower = enemyStandingTurrets.some(
      (tr) => Math.hypot(tr.x - subject.x, tr.y - subject.y) <= 165
    );
    const nearObjective = creeps.find(
      (c) =>
        (c.kind === 'turtle' || c.kind === 'lord') &&
        c.alive &&
        Math.hypot(c.x - subject.x, c.y - subject.y) <= 155
    );

    let goldRateDelta = 0;
    let expRateDelta = 0;
    if (nearAliveCreep) {
      goldRateDelta += Math.round(nearAliveCreep.goldValue * 0.75);
      expRateDelta += Math.round(nearAliveCreep.expValue * 0.55);
    }
    if (nearMinionWave) {
      goldRateDelta += 95;
      expRateDelta += 110;
    }
    if (nearEnemyTower && nearbyEnemies.length <= 1) {
      goldRateDelta += 115;
    }
    if (!nearAliveCreep && !nearMinionWave && inBush) {
      goldRateDelta -= 65;
      expRateDelta -= 45;
    }

    const expEcon = computeHeroEconomy({
      lane: subject.lane,
      timeSec: t,
      sideAdvantage: subject.side === 'blue' ? blueAdvantage : -blueAdvantage,
      mapVariant,
      extraGoldPerMin: goldRateDelta,
      extraExpPerMin: expRateDelta,
    });
    subject.gold = expEcon.gold;
    subject.exp = expEcon.exp;
    subject.level = expEcon.level;
    subject.expToNextPct = expEcon.expToNextPct;
    subject.itemsCompleted = expEcon.itemsCompleted;

    // Factor subject's live survival items, spell readiness, enemy SKILL ENGAGE RANGES & MS chase speed!
    const survivalRelief =
      (subject.keyItemActive &&
      ['Wind of Nature', 'Winter Crown', 'Immortality'].includes(subject.keyItemActive) &&
      !subject.scenarioFlags.itemActiveDown
        ? -14
        : 0) + (subject.scenarioFlags.spellDown ? 15 : 0);

    // Check which enemies can INSTANTLY reach subject via their real Engage Range (incl. Flicker/Ult/Hook)
    const oppHeroes = baseHeroes.filter((e) => e.side === oppSide);
    const enemiesInEngageReach = oppHeroes.filter((e) => {
      const dist = Math.hypot(e.x - subject.x, e.y - subject.y);
      const reach = e.engageRangeRadius ?? e.skillRangeRadius;
      return dist <= reach;
    });
    const inEnemyEngageRangeOf = enemiesInEngageReach.map((e) => {
      const name = e.hero ? e.hero.name : e.lane;
      const reach = e.engageRangeRadius ?? e.skillRangeRadius;
      const ccLabel = e.combat?.ccType === 'Suppress' ? 'Suppress' : e.battleSpell === 'Flicker' && !e.scenarioFlags.spellDown ? 'Flicker' : 'Engage';
      return `${name} (${ccLabel} ${reach}u)`;
    });
    const suppressThreatBonus = enemiesInEngageReach.some((e) => e.combat?.ccType === 'Suppress')
      ? 10
      : 0;
    const engageRangeThreat = Math.min(28, enemiesInEngageReach.length * 11) + suppressThreatBonus;

    // Movement Speed Chase vs Escape Odds against fastest nearby enemy
    const fastestPursuer = [...nearbyEnemies].sort(
      (a, b) => b.movement.effectiveMs - a.movement.effectiveMs
    )[0];
    let escapeOddsPct = 82;
    let msChaseSummary = `Safe spacing (${subject.movement.effectiveMs} MS) — no enemy inside chase range.`;
    if (fastestPursuer) {
      const msGap = subject.movement.effectiveMs - fastestPursuer.movement.effectiveMs;
      const wallEdge =
        (subject.movement.wallIgnore ? 12 : 0) -
        (fastestPursuer.movement.wallIgnore ? 12 : 0);
      const spellEdge =
        !subject.scenarioFlags.spellDown &&
        ['Flicker', 'Sprint', 'Purify'].includes(subject.battleSpell)
          ? 14
          : -10;
      escapeOddsPct = clamp(
        Math.round(58 + msGap * 0.22 + wallEdge + spellEdge - enemiesInEngageReach.length * 14),
        8,
        95
      );
      const pName = fastestPursuer.hero ? fastestPursuer.hero.name : fastestPursuer.lane;
      msChaseSummary =
        msGap >= 20
          ? `Can outrun/kite ${pName} (+${msGap} MS · ${escapeOddsPct}% escape)`
          : msGap <= -20
            ? `Out-sped by ${pName} (${msGap} MS gap · ${escapeOddsPct}% escape)`
            : `Even foot speed vs ${pName} (${subject.movement.effectiveMs} vs ${fastestPursuer.movement.effectiveMs} MS · ${escapeOddsPct}% escape)`;
    }

    const gankRiskPct = isSpotted
      ? clamp(
          Math.round(
            (22 +
              nearbyEnemies.length * 16 +
              engageRangeThreat +
              (nearEnemyTower ? 18 : 0) -
              nearbyAllies.length * 14 +
              survivalRelief) *
              aggro
          ),
          8,
          98
        )
      : clamp(Math.round(10 + nearbyEnemies.length * 6 + enemiesInEngageReach.length * 5), 5, 44);

    const ambushOpportunityPct =
      !isSpotted && inBush
        ? clamp(
            Math.round(
              52 +
                nearbyEnemies.length * 14 +
                nearbyAllies.length * 8 +
                (subject.combat && subject.combat.comboBurstSec <= 1.4 ? 8 : 0) +
                (mapVariant === 'dangerous_grass' ? 12 : 0)
            ),
            25,
            96
          )
        : isSpotted
          ? 14
          : 36;

    const objectiveSwingPct = nearObjective
      ? clamp(12 + nearbyAllies.length * 6 - nearbyEnemies.length * 4, -18, 28)
      : nearEnemyTower && !isSpotted
        ? 11
        : isSpotted && gankRiskPct >= 68
          ? -14
          : 4;

    const subjectName = subject.hero ? subject.hero.name : subject.lane;
    let tacticalVerdict = '';
    if (!isSpotted && inBush) {
      tacticalVerdict = `${subjectName} (${subject.movement.effectiveMs} MS · ${subject.engageRangeRadius ?? subject.skillRangeRadius}u reach) hidden in bush (${ambushOpportunityPct}% First-Strike edge).`;
    } else if (isSpotted && (gankRiskPct >= 65 || enemiesInEngageReach.length > 0)) {
      tacticalVerdict = `High Danger (${gankRiskPct}% Risk)! ${subjectName} ${
        inEnemyEngageRangeOf.length > 0
          ? `inside ${inEnemyEngageRangeOf.slice(0, 2).join(', ')} reach`
          : `spotted by ${spottedBy.join(', ')}`
      }${subject.scenarioFlags.spellDown ? ` with ${subject.battleSpell} DOWN` : ''} — ${msChaseSummary}.`;
    } else if (nearObjective) {
      tacticalVerdict = `${subjectName} controls ${nearObjective.shortLabel} angle (+${Math.max(
        0,
        objectiveSwingPct
      )}% objective swing) with ${nearbyAllies.length} ally backup.`;
    } else if (nearAliveCreep) {
      tacticalVerdict = `Efficient farm route (+${goldRateDelta} GPM / +${expRateDelta} EPM) around ${nearAliveCreep.shortLabel} — ${
        isSpotted ? 'spotted, watch enemy rotations.' : 'safe in Fog of War.'
      }`;
    } else {
      tacticalVerdict = isSpotted
        ? `${subjectName} visible to ${spottedBy.join(', ')} (${gankRiskPct}% risk). ${msChaseSummary}`
        : `${subjectName} hidden in Fog of War (${gankRiskPct}% risk, ${subject.movement.effectiveMs} MS) — prime flank angle.`;
    }

    feedback = {
      active: true,
      inBush,
      isSpottedByEnemy: isSpotted,
      spottedBy,
      gankRiskPct,
      ambushOpportunityPct,
      objectiveSwingPct,
      goldRateDelta,
      expRateDelta,
      enemyMentalitySummary:
        ENEMY_MENTALITY_META.find((m) => m.id === enemyMentality)?.description ?? '',
      tacticalVerdict,
      inEnemyEngageRangeOf,
      msChaseSummary,
      escapeOddsPct,
      reactiveAgents: happenings.slice(0, 6).map((h) => ({
        heroName: h.heroName,
        side: h.side,
        lane: h.lane,
        probability: h.probability,
        action: `${h.actionLabel} (${h.effectiveMs} MS)`,
      })),
    };
  }

  // 4. True Allied Fog-of-War Visibility & Unlit Bush Ambush Heatmap
  const ambushZones = computeAllyVisibilityAndAmbushZones({
    heroes: baseHeroes,
    turrets,
    minions,
    creeps,
    allySide,
    mapVariant,
    enemyMentality,
    flippedLanes,
  });

  // 5. Multi-Hero Side-by-Side What-If Branch Comparison
  const whatIfComparison = evaluateMultiHeroWhatIfBranches({
    timeline,
    branches: mergedBranches,
    heroes: baseHeroes,
    happenings,
    currentTimeSec: t,
    allySide,
    mapVariant,
    enemyMentality,
    blueWinProb,
    turretStance,
    wavePriority,
    flippedLanes,
  });

  const blueTotalGold = baseHeroes
    .filter((h) => h.side === 'blue')
    .reduce((sum, h) => sum + h.gold, 0);
  const redTotalGold = baseHeroes
    .filter((h) => h.side === 'red')
    .reduce((sum, h) => sum + h.gold, 0);
  const blueTotalExp = baseHeroes
    .filter((h) => h.side === 'blue')
    .reduce((sum, h) => sum + h.exp, 0);
  const redTotalExp = baseHeroes
    .filter((h) => h.side === 'red')
    .reduce((sum, h) => sum + h.exp, 0);

  return {
    timeSec: t,
    activeEventId: win.id,
    activeFrame,
    flippedLanes,
    creeps,
    minions,
    turrets,
    ambushZones,
    heroes: baseHeroes,
    blueTotalGold,
    redTotalGold,
    blueTotalExp,
    redTotalExp,
    jungleRace,
    feedback,
    whatIfComparison,
    happenings,
  };
}

function describeMapPoint(
  pt: MapCoordinate,
  mapVariant: MapVariantId,
  flippedLanes: boolean
): string {
  const turtlePt = flipMapCoord(TURTLE_PIT_BASE, flippedLanes);
  const lordPt = flipMapCoord(LORD_PIT_BASE, flippedLanes);
  if (Math.hypot(pt.x - turtlePt.x, pt.y - turtlePt.y) <= 135) {
    return mapVariant === 'healing_turtle' ? 'Healing Turtle Basin' : 'Turtle Basin';
  }
  if (Math.hypot(pt.x - lordPt.x, pt.y - lordPt.y) <= 145) return 'Lord Basin';
  if (Math.hypot(pt.x - 500, pt.y - 500) <= 115) return 'Mid Lane River';
  if (pt.x < 240 && pt.y < 360) return flippedLanes ? 'Top / Gold Lane' : 'Top / EXP Lane';
  if (pt.x > 740 && pt.y > 640) return flippedLanes ? 'Bot / EXP Lane' : 'Bot / Gold Lane';
  if (pt.x < 460 && pt.y > 540) return 'Blue Jungle Quadrant';
  if (pt.x > 540 && pt.y < 460) return 'Red Jungle Quadrant';
  return 'Mid-River Skirmish Zone';
}

/**
 * Deterministic Teamfight & Retribution Clash Simulator powered by:
 * - Authentic Skill/Passive Movement Speed & Global Reach ETAs
 * - Real Built Items at `MM:SS` (Anti-Heal, Pen/Shred, Magic/Phys Def, Sky Piercer, Wind of Nature, Winter Crown, Immortality)
 * - Live Hero Cooldown Flags (Ult Down, Spell Down, Active Item Down)
 */
export function simulateClashAtPoint(params: {
  snapshot: SimulationSnapshot;
  center: MapCoordinate;
  allySide: TeamSide;
  mapVariant: MapVariantId;
}): ClashSimulationResult {
  const { snapshot, center, allySide, mapVariant } = params;
  const engageRadius = 210;
  const baseReinforcementRadius = 395;
  const mins = snapshot.timeSec / 60;

  const turtlePit = flipMapCoord(TURTLE_PIT_BASE, snapshot.flippedLanes);
  const lordPit = flipMapCoord(LORD_PIT_BASE, snapshot.flippedLanes);
  const { terrainType, terrainNote } = classifySanctumTerrain(
    center,
    snapshot.turrets,
    turtlePit,
    lordPit
  );

  const inClashReach = (h: SimHeroState): boolean => {
    const dist = Math.hypot(h.x - center.x, h.y - center.y);
    const pokeExt = (h.combat?.pokeRangeUnits ?? 120) >= 195 ? 70 : 0;
    const reach =
      baseReinforcementRadius +
      pokeExt +
      (h.movement.globalReach && !h.scenarioFlags.ultDown ? 290 : 0) +
      (h.movement.wallIgnore ? 65 : 0);
    return dist <= reach;
  };

  const toParticipant = (
    h: SimHeroState,
    opposingSideHeroes: SimHeroState[]
  ): ClashParticipant | null => {
    const dist = Math.hypot(h.x - center.x, h.y - center.y);
    if (!inClashReach(h)) return null;

    const combat =
      h.combat ??
      getHeroCombatProfile(h.hero, {
        battleSpell: h.battleSpell,
        spellReady: !h.scenarioFlags.spellDown,
        ultReady: !h.scenarioFlags.ultDown,
        level: h.level,
        liveItems: h.liveItems,
      });

    // Long-range artillery (Pharsa/Novaria/Yve/Xavier/Granger/Beatrix/Layla) contributes with 0.0s ETA from outside core engageRadius!
    const rangedContribution =
      dist > engageRadius && dist <= engageRadius + combat.pokeRangeUnits * 0.55 && combat.pokeRangeUnits >= 180;

    const speedPerSec = h.movement.mapUnitsPerSec;
    const rawEta =
      dist <= engageRadius || rangedContribution
        ? 0
        : h.movement.globalReach && !h.scenarioFlags.ultDown && dist > 320
          ? 2.0
          : (dist - engageRadius) / Math.max(36, speedPerSec);

    const arrivalSec =
      dist <= engageRadius || rangedContribution ? 0 : Number(clamp(rawEta, 0.5, 4.8).toFixed(1));

    const spikes = h.hero?.powerSpikes ?? { early: 72, mid: 75, late: 75 };
    const phaseWeight =
      mins < 6 ? spikes.early : mins < 12 ? spikes.mid : spikes.late;

    const levelPower = 52 + h.level * 6.8 + (h.level >= 4 ? 14 : 0);
    const itemPower = h.itemsCompleted * 15 + (h.gold / 1000) * 2.4;

    // Terrain synergy bonus tailored to exact Sanctum Island terrain at `center`
    let terrainBonus = 0;
    if (terrainType === 'Pit Choke' && (combat.preferredTerrain === 'Tight-Choke' || combat.comboRoles.includes('AoE-Setter') || combat.comboRoles.includes('AoE-Followup'))) {
      terrainBonus = 14;
    } else if (terrainType === 'Jungle Corridor' && (combat.preferredTerrain === 'Wall-Dense' || combat.preferredTerrain === 'Bush-Ambush' || combat.comboRoles.includes('Wall-Combo') || h.movement.wallIgnore)) {
      terrainBonus = 15;
    } else if (terrainType === 'Open Lane / River' && (combat.rangeTier === 'Artillery' || combat.preferredTerrain === 'Open-Lane' || h.movement.effectiveMs >= 430)) {
      terrainBonus = 12;
    } else if (terrainType === 'Turret Siege' && (combat.rangeTier === 'Artillery' || combat.rangeTier === 'Long-Range')) {
      terrainBonus = 11;
    }

    // Live item passive bonuses evaluated directly against actual enemy lineup in this clash!
    let liveItemBonus = 0;
    const enemyHasTank = opposingSideHeroes.some((o) => (o.hero?.attributes.frontline ?? 0) >= 80);
    const enemyHasMagic = opposingSideHeroes.some((o) => o.hero?.damageType === 'Magic');
    const enemyHasPhys = opposingSideHeroes.some((o) => o.hero?.damageType === 'Physical');

    if (h.liveItems.some((it) => PEN_SHRED_ITEMS.has(it)) && enemyHasTank) {
      liveItemBonus += 14;
    }
    if (h.liveItems.some((it) => MAGIC_DEF_ITEMS.has(it)) && enemyHasMagic) {
      liveItemBonus += 12;
    }
    if (h.liveItems.some((it) => PHYS_DEF_ITEMS.has(it)) && enemyHasPhys) {
      liveItemBonus += 12;
    }
    if (h.liveItems.includes('Sky Piercer')) {
      liveItemBonus += 10;
    }

    const keyItemReady =
      h.keyItemActive && !h.scenarioFlags.itemActiveDown ? h.keyItemActive : null;
    if (
      keyItemReady &&
      ['Wind of Nature', 'Winter Crown', 'Immortality', 'Rose Gold Meteor'].includes(keyItemReady)
    ) {
      liveItemBonus += 16;
    }

    let counterMod = 0;
    if (h.hero) {
      for (const opp of opposingSideHeroes) {
        if (!opp.hero) continue;
        if (h.hero.strongAgainst.includes(opp.hero.id)) counterMod += 8.5;
        if (h.hero.weakAgainst.includes(opp.hero.id)) counterMod -= 7.5;
        // Suppress beats untargetable hyper-mobility even in clash!
        if (combat.ccType === 'Suppress' && opp.combat?.hasUntargetable && !h.scenarioFlags.ultDown) {
          counterMod += 9;
        }
      }
    }

    const arrivalFactor = clamp(1 - arrivalSec * 0.135, 0.42, 1);
    const ultFactor = h.scenarioFlags.ultDown ? 0.81 : 1.0;
    const spellFactor = h.scenarioFlags.spellDown ? 0.91 : 1.0;

    // Anti-heal check: real built item OR innate Anti-Heal tag!
    const hasAntiHeal = Boolean(
      h.hero?.tags.includes('Anti-Heal') ||
        h.liveItems.some((it) => ANTI_HEAL_ITEMS.has(it)) ||
        (h.liveItems.length === 0 &&
          h.itemsCompleted >= 2 &&
          (h.lane === 'Roam' || h.lane === 'Mid' || h.lane === 'EXP'))
    );

    const rawPower =
      (levelPower + itemPower + liveItemBonus + terrainBonus + phaseWeight * 0.45 + counterMod) *
      arrivalFactor *
      ultFactor *
      spellFactor;

    return {
      key: h.key,
      side: h.side,
      lane: h.lane,
      name: h.hero ? h.hero.name : h.lane,
      hero: h.hero,
      level: h.level,
      gold: h.gold,
      itemsCompleted: h.itemsCompleted,
      liveItems: h.liveItems,
      battleSpell: h.battleSpell,
      effectiveMs: h.movement.effectiveMs,
      arrivalSec,
      effectivePower: Math.round(rawPower),
      hasAntiHeal,
      ultReady: !h.scenarioFlags.ultDown,
      spellReady: !h.scenarioFlags.spellDown,
      keyItemReady,
      pokeRangeUnits: combat.pokeRangeUnits,
      engageRangeUnits: combat.engageRangeUnits,
      rangedContribution,
      signatureCombo: combat.signatureCombo,
    };
  };

  const nearBlueRaw = snapshot.heroes.filter(
    (h) => h.side === 'blue' && inClashReach(h)
  );
  const nearRedRaw = snapshot.heroes.filter(
    (h) => h.side === 'red' && inClashReach(h)
  );

  const blueParticipants = nearBlueRaw
    .map((h) => toParticipant(h, nearRedRaw))
    .filter((p): p is ClashParticipant => p !== null)
    .sort((a, b) => a.arrivalSec - b.arrivalSec);

  const redParticipants = nearRedRaw
    .map((h) => toParticipant(h, nearBlueRaw))
    .filter((p): p is ClashParticipant => p !== null)
    .sort((a, b) => a.arrivalSec - b.arrivalSec);

  let bluePower = blueParticipants.reduce((s, p) => s + p.effectivePower, 0);
  let redPower = redParticipants.reduce((s, p) => s + p.effectivePower, 0);

  // Detect live multi-hero team skill combos among heroes actually in this clash!
  const blueComboInput = blueParticipants
    .filter((p): p is ClashParticipant & { hero: Hero } => p.hero !== null)
    .map((p) => ({
      hero: p.hero,
      ultReady: p.ultReady,
      spellReady: p.spellReady,
      battleSpell: p.battleSpell,
    }));
  const redComboInput = redParticipants
    .filter((p): p is ClashParticipant & { hero: Hero } => p.hero !== null)
    .map((p) => ({
      hero: p.hero,
      ultReady: p.ultReady,
      spellReady: p.spellReady,
      battleSpell: p.battleSpell,
    }));

  const activeBlueCombos = detectTeamSkillCombos(blueComboInput, redComboInput, 'blue');
  const activeRedCombos = detectTeamSkillCombos(redComboInput, blueComboInput, 'red');

  const comboPowerForSide = (combos: typeof activeBlueCombos): number =>
    combos.reduce((sum, c) => {
      if (!c.activeNow) return sum;
      let val = Math.max(8, (c.synergyStrength - 45) * 0.85);
      if (terrainType === 'Pit Choke' && c.id.endsWith('-wombo')) val *= 1.25;
      else if (terrainType === 'Jungle Corridor' && c.id.endsWith('-wall-trap')) val *= 1.25;
      else if (terrainType === 'Turret Siege' && c.id.endsWith('-artillery')) val *= 1.22;
      return sum + val;
    }, 0);

  bluePower += comboPowerForSide(activeBlueCombos);
  redPower += comboPowerForSide(activeRedCombos);

  // Skill Range / Artillery Out-Range & Movement Speed Chase/Kite Power Modifiers
  const blueAvgPoke =
    blueParticipants.length > 0
      ? Math.round(
          blueParticipants.reduce((s, p) => s + (p.pokeRangeUnits ?? 125), 0) /
            blueParticipants.length
        )
      : 0;
  const redAvgPoke =
    redParticipants.length > 0
      ? Math.round(
          redParticipants.reduce((s, p) => s + (p.pokeRangeUnits ?? 125), 0) /
            redParticipants.length
        )
      : 0;
  const blueAvgEngage =
    blueParticipants.length > 0
      ? Math.round(
          blueParticipants.reduce((s, p) => s + (p.engageRangeUnits ?? 135), 0) /
            blueParticipants.length
        )
      : 0;
  const redAvgEngage =
    redParticipants.length > 0
      ? Math.round(
          redParticipants.reduce((s, p) => s + (p.engageRangeUnits ?? 135), 0) /
            redParticipants.length
        )
      : 0;
  const blueAvgMs =
    blueParticipants.length > 0
      ? Math.round(
          blueParticipants.reduce((s, p) => s + p.effectiveMs, 0) /
            blueParticipants.length
        )
      : 0;
  const redAvgMs =
    redParticipants.length > 0
      ? Math.round(
          redParticipants.reduce((s, p) => s + p.effectiveMs, 0) /
            redParticipants.length
        )
      : 0;

  let rangeEdgeNote = `Even skill reach (Blue ${blueAvgPoke}u vs Red ${redAvgPoke}u poke) — engage execution decides.`;
  let speedEdgeNote = `Even combat mobility (Blue ${blueAvgMs} vs Red ${redAvgMs} eff. MS).`;

  if (blueParticipants.length > 0 && redParticipants.length > 0) {
    const pokeDiff = blueAvgPoke - redAvgPoke;
    const rangeTerrainMult =
      terrainType === 'Open Lane / River' || terrainType === 'Turret Siege' ? 1.25 : 0.9;
    const rangePowerDelta = clamp(pokeDiff * 0.32 * rangeTerrainMult, -24, 24);
    if (rangePowerDelta > 0) bluePower += rangePowerDelta;
    else redPower += Math.abs(rangePowerDelta);

    const rangedHelpersBlue = blueParticipants.filter((p) => p.rangedContribution).length;
    const rangedHelpersRed = redParticipants.filter((p) => p.rangedContribution).length;

    if (pokeDiff >= 18) {
      rangeEdgeNote = `Blue out-ranges Red (${blueAvgPoke}u vs ${redAvgPoke}u poke${
        rangedHelpersBlue > 0 ? `, ${rangedHelpersBlue} artillery zoning outside pit` : ''
      }) — chip 3–4s before hard-engaging.`;
    } else if (pokeDiff <= -18) {
      rangeEdgeNote = `Red out-ranges Blue (${redAvgPoke}u vs ${blueAvgPoke}u poke${
        rangedHelpersRed > 0 ? `, ${rangedHelpersRed} artillery zoning outside pit` : ''
      }) — force instant flank/Flicker engage (${blueAvgEngage}u reach) instead of eating poke.`;
    } else if (Math.abs(blueAvgEngage - redAvgEngage) >= 20) {
      const engSide = blueAvgEngage > redAvgEngage ? 'Blue' : 'Red';
      rangeEdgeNote = `${engSide} holds longer hard-engage reach (Blue ${blueAvgEngage}u vs Red ${redAvgEngage}u) — first-strike initiation favors ${engSide}.`;
    }

    const msDiff = blueAvgMs - redAvgMs;
    const msPowerDelta = clamp(msDiff * 0.24, -20, 20);
    if (msPowerDelta > 0) bluePower += msPowerDelta;
    else redPower += Math.abs(msPowerDelta);

    if (msDiff >= 18) {
      speedEdgeNote = `Blue MS tempo edge (${blueAvgMs} vs ${redAvgMs} eff. MS) — superior chase-down, kiting, and flank arrival speed.`;
    } else if (msDiff <= -18) {
      speedEdgeNote = `Red MS tempo edge (${redAvgMs} vs ${blueAvgMs} eff. MS) — hard to escape if Blue overcommits without hard CC.`;
    }
  }

  const blueCC = blueParticipants.reduce(
    (s, p) => s + (p.hero?.attributes.cc ?? 55) * (p.ultReady ? 1 : 0.65),
    0
  );
  const redCC = redParticipants.reduce(
    (s, p) => s + (p.hero?.attributes.cc ?? 55) * (p.ultReady ? 1 : 0.65),
    0
  );
  const blueHasPurify = blueParticipants.some((p) => p.battleSpell === 'Purify' && p.spellReady);
  const redHasPurify = redParticipants.some((p) => p.battleSpell === 'Purify' && p.spellReady);
  const blueHasFlickerEngage = blueParticipants.some(
    (p) =>
      p.battleSpell === 'Flicker' &&
      p.spellReady &&
      p.ultReady &&
      (p.hero?.tags.includes('Hard-Engage') || p.lane === 'Roam')
  );
  const redHasFlickerEngage = redParticipants.some(
    (p) =>
      p.battleSpell === 'Flicker' &&
      p.spellReady &&
      p.ultReady &&
      (p.hero?.tags.includes('Hard-Engage') || p.lane === 'Roam')
  );

  bluePower += blueCC * (redHasPurify ? 0.1 : 0.16);
  redPower += redCC * (blueHasPurify ? 0.1 : 0.16);

  const blueSustain = blueParticipants.filter(
    (p) => p.hero && (p.hero.tags.includes('Healer') || SUSTAIN_HERO_IDS.has(p.hero.id))
  );
  const redSustain = redParticipants.filter(
    (p) => p.hero && (p.hero.tags.includes('Healer') || SUSTAIN_HERO_IDS.has(p.hero.id))
  );
  const blueAntiHeal = blueParticipants.some((p) => p.hasAntiHeal);
  const redAntiHeal = redParticipants.some((p) => p.hasAntiHeal);

  let antiHealNote = 'Balanced sustain trade — no critical anti-heal gap at this minute.';
  if (redSustain.length > 0 && !blueAntiHeal) {
    redPower += 38 * redSustain.length;
    antiHealNote = `Warning: Enemy sustain (${redSustain.map((s) => s.name).join(', ')}) unchecked — Blue has not built Anti-Heal yet!`;
  } else if (blueSustain.length > 0 && !redAntiHeal) {
    bluePower += 38 * blueSustain.length;
    antiHealNote = `Advantage: Blue sustain (${blueSustain.map((s) => s.name).join(', ')}) heals freely — Red has no Anti-Heal built yet.`;
  } else if (redSustain.length > 0 && blueAntiHeal) {
    antiHealNote = `Anti-Heal built (Dominance Ice / Glowing Wand / Sea Halberd) — cuts ${redSustain[0].name}'s healing by 50%.`;
  }

  let ambushBonusSide: TeamSide | null = null;
  if (snapshot.feedback.active && snapshot.feedback.inBush && !snapshot.feedback.isSpottedByEnemy) {
    const subj = snapshot.heroes.find((h) => h.isDragged || h.isBranchControlled);
    if (subj && Math.hypot(subj.x - center.x, subj.y - center.y) <= 210) {
      ambushBonusSide = subj.side;
      if (subj.side === 'blue') bluePower *= 1.13;
      else redPower *= 1.13;
    }
  } else {
    const hotBush = snapshot.ambushZones.find(
      (b) => !b.isVisibleToAlly && b.dangerPct >= 58 && Math.hypot(b.x - center.x, b.y - center.y) <= 155
    );
    if (hotBush) {
      ambushBonusSide = allySide === 'blue' ? 'red' : 'blue';
      if (ambushBonusSide === 'blue') bluePower *= 1.1;
      else redPower *= 1.1;
    }
  }

  let turretSupportSide: TeamSide | null = null;
  const nearbyTurret = snapshot.turrets.find(
    (tr) => tr.standing && Math.hypot(tr.x - center.x, tr.y - center.y) <= 105
  );
  if (nearbyTurret) {
    turretSupportSide = nearbyTurret.side;
    const turretBonus = mins < 7 ? 78 : 52;
    if (nearbyTurret.side === 'blue') bluePower += turretBonus;
    else redPower += turretBonus;
  }

  let blueWinPct = 50;
  if (blueParticipants.length === 0 && redParticipants.length > 0) {
    blueWinPct = 6;
  } else if (redParticipants.length === 0 && blueParticipants.length > 0) {
    blueWinPct = 94;
  } else if (bluePower + redPower > 0) {
    const ratioDiff =
      (bluePower - redPower) / Math.max(180, (bluePower + redPower) * 0.5);
    blueWinPct = clamp(Math.round(100 / (1 + Math.exp(-3.1 * ratioDiff))), 5, 95);
  }
  const redWinPct = 100 - blueWinPct;

  const expectedBlueSurvivors =
    blueParticipants.length === 0
      ? 0
      : clamp(
          Math.round((blueWinPct / 100) * blueParticipants.length),
          blueWinPct >= 55 ? 1 : 0,
          blueParticipants.length
        );
  const expectedRedSurvivors =
    redParticipants.length === 0
      ? 0
      : clamp(
          Math.round((redWinPct / 100) * redParticipants.length),
          redWinPct >= 55 ? 1 : 0,
          redParticipants.length
        );

  const enemyParticipants = allySide === 'blue' ? redParticipants : blueParticipants;
  const allyParticipants = allySide === 'blue' ? blueParticipants : redParticipants;
  const priorityCandidate =
    enemyParticipants.find((p) => p.lane === 'Gold') ??
    enemyParticipants.find((p) => p.lane === 'Mid') ??
    enemyParticipants.find((p) => p.lane === 'Jungle') ??
    enemyParticipants[0] ??
    null;

  const allyHasSkyPiercer = allyParticipants.some((p) =>
    p.liveItems.includes('Sky Piercer')
  );
  const allyBurstSum = allyParticipants.reduce(
    (s, p) =>
      s +
      ((p.hero?.attributes.burst ?? 65) + p.itemsCompleted * 10) *
        (p.ultReady ? 1 : 0.78),
    0
  );
  const targetSurvivalBoost =
    priorityCandidate?.keyItemReady &&
    ['Wind of Nature', 'Winter Crown', 'Immortality'].includes(priorityCandidate.keyItemReady)
      ? 24
      : 0;
  const targetTankiness = priorityCandidate
    ? (priorityCandidate.hero?.attributes.frontline ?? 42) +
      priorityCandidate.level * 4.5 +
      targetSurvivalBoost
    : 65;

  const estimatedTtkSec = Number(
    clamp(
      ((targetTankiness * 4.8) / Math.max(90, allyBurstSum * 0.72)) *
        (allyHasSkyPiercer ? 0.88 : 1),
      1.4,
      8.8
    ).toFixed(1)
  );

  const priorityTarget = priorityCandidate
    ? {
        side: priorityCandidate.side,
        name: priorityCandidate.name,
        lane: priorityCandidate.lane,
        ttkSec: estimatedTtkSec,
      }
    : null;

  let retributionDuel: RetributionDuelInfo | null = null;
  const nearEpic = snapshot.creeps.find(
    (c) =>
      (c.kind === 'turtle' || c.kind === 'lord') &&
      (c.alive || (c.respawnInSec > 0 && c.respawnInSec <= 25)) &&
      Math.hypot(c.x - center.x, c.y - center.y) <= 175
  );

  if (nearEpic) {
    const blueJgl = snapshot.heroes.find((h) => h.side === 'blue' && h.lane === 'Jungle');
    const redJgl = snapshot.heroes.find((h) => h.side === 'red' && h.lane === 'Jungle');
    const bLv = blueJgl?.level ?? 4;
    const rLv = redJgl?.level ?? 4;
    const bRetriUp = !blueJgl?.scenarioFlags.spellDown;
    const rRetriUp = !redJgl?.scenarioFlags.spellDown;
    const blueRetriDmg = bRetriUp ? 520 + 80 * bLv : 0;
    const redRetriDmg = rRetriUp ? 520 + 80 * rLv : 0;
    const bSecureBonus =
      blueJgl?.hero &&
      (OBJECTIVE_SECURE_IDS.has(blueJgl.hero.id) || blueJgl.hero.tags.includes('Objective-Secure'))
        ? 8
        : 0;
    const rSecureBonus =
      redJgl?.hero &&
      (OBJECTIVE_SECURE_IDS.has(redJgl.hero.id) || redJgl.hero.tags.includes('Objective-Secure'))
        ? 8
        : 0;
    const bPresent = blueParticipants.some((p) => p.lane === 'Jungle');
    const rPresent = redParticipants.some((p) => p.lane === 'Jungle');

    let blueSmiteWinPct = clamp(
      Math.round(50 + (bLv - rLv) * 9 + (bSecureBonus - rSecureBonus) + (blueWinPct - 50) * 0.25),
      12,
      88
    );
    if ((bPresent && bRetriUp) && (!rPresent || !rRetriUp)) blueSmiteWinPct = 94;
    else if ((!bPresent || !bRetriUp) && (rPresent && rRetriUp)) blueSmiteWinPct = 6;

    retributionDuel = {
      objectiveName: nearEpic.shortLabel,
      blueJungler: blueJgl?.hero?.name ?? 'Blue Jungler',
      blueLevel: bLv,
      blueRetriDmg,
      redJungler: redJgl?.hero?.name ?? 'Red Jungler',
      redLevel: rLv,
      redRetriDmg,
      blueSmiteWinPct,
    };
  }

  let keySpellSwing = 'Standard cooldown trade — track active Wind of Nature / Winter Crown timers.';
  const downCallouts = [...blueParticipants, ...redParticipants].filter(
    (p) => !p.ultReady || !p.spellReady
  );
  if (downCallouts.length > 0) {
    const sample = downCallouts
      .slice(0, 2)
      .map((p) => `${p.name} (${!p.ultReady ? 'Ult CD' : `${p.battleSpell} CD`})`)
      .join(', ');
    keySpellSwing = `Cooldown Window: ${sample} — punish before timers reset!`;
  } else if (blueHasFlickerEngage && redHasPurify) {
    keySpellSwing = 'Blue Flicker-engage vs Red Purify — bait enemy Purify before committing full wombo.';
  } else if (redHasFlickerEngage && blueHasPurify) {
    keySpellSwing = 'Blue Purify counters Red Flicker-engage — hold Purify strictly for primary hard CC.';
  } else if (blueHasFlickerEngage && !redHasPurify) {
    keySpellSwing = 'Blue holds unanswered Flicker Hard-Engage — Red carries have no Purify escape!';
  } else if (redHasFlickerEngage && !blueHasPurify) {
    keySpellSwing = 'Danger: Red holds Flicker Hard-Engage with no allied Purify — spread formation!';
  } else if (
    allyParticipants.some((p) => p.battleSpell === 'Vengeance' && p.spellReady) ||
    enemyParticipants.some((p) => p.battleSpell === 'Vengeance' && p.spellReady)
  ) {
    keySpellSwing = 'Vengeance active on frontline — avoid dumping sustained Marksman DPS during reflect window.';
  }

  const allyWinPct = allySide === 'blue' ? blueWinPct : redWinPct;
  const allyCount = allyParticipants.length;
  const enemyCount = enemyParticipants.length;

  // 4-Scenario Clash Outcome Matrix (Standard Front-to-Back, Allied Ambush, Enemy Ambush, 4s Poke & Kite)
  const allyPower = allySide === 'blue' ? bluePower : redPower;
  const enemyPower = allySide === 'blue' ? redPower : bluePower;
  const allyCombos = allySide === 'blue' ? activeBlueCombos : activeRedCombos;
  const enemyCombos = allySide === 'blue' ? activeRedCombos : activeBlueCombos;
  const activeAllyComboCount = allyCombos.filter((c) => c.activeNow).length;
  const activeEnemyComboCount = enemyCombos.filter((c) => c.activeNow).length;
  const allyAvgPoke = allySide === 'blue' ? blueAvgPoke : redAvgPoke;
  const enemyAvgPoke = allySide === 'blue' ? redAvgPoke : blueAvgPoke;
  const allyAvgMs = allySide === 'blue' ? blueAvgMs : redAvgMs;
  const enemyAvgMs = allySide === 'blue' ? redAvgMs : blueAvgMs;

  const winPctForPowers = (aP: number, eP: number): number => {
    if (allyCount === 0 && enemyCount > 0) return 6;
    if (enemyCount === 0 && allyCount > 0) return 94;
    if (aP + eP <= 0) return 50;
    const diff = (aP - eP) / Math.max(180, (aP + eP) * 0.5);
    return clamp(Math.round(100 / (1 + Math.exp(-3.1 * diff))), 5, 95);
  };

  const allyAmbushPct =
    allyCount === 0
      ? 6
      : enemyCount === 0
        ? 95
        : clamp(
            Math.max(
              allyWinPct + 3,
              winPctForPowers(
                allyPower * (1.15 + activeAllyComboCount * 0.045),
                enemyPower * 0.96
              )
            ),
            6,
            95
          );
  const enemyAmbushPct =
    enemyCount === 0
      ? 94
      : allyCount === 0
        ? 5
        : clamp(
            Math.min(
              allyWinPct - 3,
              winPctForPowers(
                allyPower * 0.96,
                enemyPower * (1.15 + activeEnemyComboCount * 0.045)
              )
            ),
            5,
            94
          );
  const pokeMult =
    1 +
    clamp(
      (allyAvgPoke - enemyAvgPoke) * 0.0024 + (allyAvgMs - enemyAvgMs) * 0.0009,
      -0.16,
      0.2
    );
  const pokeKitePct = winPctForPowers(allyPower * pokeMult, enemyPower);

  const scenarioMatrix: ClashScenarioOutcome[] = [
    {
      id: 'standard',
      label: 'Standard Front-to-Back',
      allyWinPct,
      deltaFromBase: 0,
      note: `${terrainType} · Clean ${allyCount}v${enemyCount} head-on engage with current HP/Ult timers.`,
    },
    {
      id: 'ally_ambush',
      label: 'Allied First-Strike Ambush',
      allyWinPct: allyAmbushPct,
      deltaFromBase: allyAmbushPct - allyWinPct,
      note:
        allyCombos[0]?.activeNow
          ? `Land ${allyCombos[0].name} from Fog before enemy can react.`
          : 'Catch enemy carry first from unlit bush / flank angle.',
    },
    {
      id: 'enemy_ambush',
      label: 'Enemy Ambush / Facecheck',
      allyWinPct: enemyAmbushPct,
      deltaFromBase: enemyAmbushPct - allyWinPct,
      note:
        enemyCombos[0]?.activeNow
          ? `Warning: Eating ${enemyCombos[0].name} drops odds sharply — check bush with skills.`
          : 'Facechecking unlit grass gives enemy free first-strike CC burst.',
    },
    {
      id: 'poke_kite',
      label: '4s Pre-Fight Poke & Kite',
      allyWinPct: pokeKitePct,
      deltaFromBase: pokeKitePct - allyWinPct,
      note:
        allyAvgPoke >= enemyAvgPoke + 12
          ? `Out-range (${allyAvgPoke}u vs ${enemyAvgPoke}u) & kite (${allyAvgMs} MS) to chip HP before all-in.`
          : `Enemy out-pokes (${enemyAvgPoke}u vs ${allyAvgPoke}u) — skip poking and hard-engage fast.`,
    },
  ];

  let call: ClashSimulationResult['call'];
  let callHeadline: string;
  if (allyWinPct >= 60) {
    call = 'ENGAGE';
    callHeadline = `FORCE ENGAGE (${allyWinPct}% Fight Win · ${allyCount}v${enemyCount})`;
  } else if (allyWinPct >= 46) {
    call = 'CONTEST';
    callHeadline = `SKILL-CHECK CONTEST (${allyWinPct}% Odds · ${allyCount}v${enemyCount})`;
  } else if (enemyCount >= allyCount + 2) {
    call = 'TRADE_CROSSMAP';
    callHeadline = `DO NOT FIGHT (${allyCount}v${enemyCount}) — TRADE OPPOSITE LANE`;
  } else {
    call = 'DISENGAGE';
    callHeadline = `DISENGAGE / KITE BACK (${allyWinPct}% Fight Odds)`;
  }

  const locationLabel = describeMapPoint(center, mapVariant, snapshot.flippedLanes);
  const tacticalBreakdown =
    call === 'ENGAGE'
      ? `Favorable ${allyCount}v${enemyCount} at ${locationLabel} (${terrainType}). Focus ${
          priorityTarget ? `${priorityTarget.name} (${priorityTarget.ttkSec}s TTK)` : 'enemy backline'
        }${ambushBonusSide === allySide ? ' using Fog-of-War First-Strike burst' : ''}.`
      : call === 'CONTEST'
        ? `Close ${allyCount}v${enemyCount} skirmish at ${locationLabel} (${terrainType}). Wait for reinforcements (${
            allyParticipants.find((p) => p.arrivalSec > 0)?.name ?? 'flankers'
          }) and play around ${keySpellSwing.split('—')[0].trim()}.`
        : `Disadvantaged clash at ${locationLabel} (${allyWinPct}% win odds${
            turretSupportSide && turretSupportSide !== allySide ? ', under enemy turret fire' : ''
          }). Give space and cross-map trade turrets/camps instead.`;

  return {
    center,
    radius: engageRadius,
    locationLabel,
    timeSec: snapshot.timeSec,
    blueWinPct,
    redWinPct,
    expectedBlueSurvivors,
    expectedRedSurvivors,
    estimatedTtkSec,
    priorityTarget,
    retributionDuel,
    keySpellSwing,
    antiHealNote,
    ambushBonusSide,
    turretSupportSide,
    call,
    callHeadline,
    tacticalBreakdown,
    blueParticipants,
    redParticipants,
    terrainType,
    terrainNote,
    rangeEdgeNote,
    speedEdgeNote,
    activeBlueCombos,
    activeRedCombos,
    scenarioMatrix,
  };
}
