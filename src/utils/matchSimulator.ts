import type {
  AmbushBushZone,
  ClashParticipant,
  ClashSimulationResult,
  CreepCampState,
  EnemyMentality,
  ExperimentalFeedback,
  Hero,
  Lane,
  MapCoordinate,
  MapHeroPlacement,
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
  WhatIfBranchComparison,
  WhatIfWaypoint,
} from '../types/draft';
import { clamp } from './draftCalculator';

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
      'High kill-hunger: immediately collapses 3–4 heroes whenever your hero is spotted out of position.',
  },
  {
    id: 'objective',
    label: 'Pro Macro / Objective-First',
    shortLabel: 'Objective Pro',
    description:
      'Disciplined MPL mentality: refuses bait chases and trades opposite-side Turtle, Lord, or Towers immediately.',
  },
  {
    id: 'defensive',
    label: 'Defensive / Scaling Hold',
    shortLabel: 'Defensive Scale',
    description:
      'Risk-averse: hugs turrets, retreats if outnumbered, and only punishes deep dives near base/towers.',
  },
];

// All 18 authentic Land of Dawn neutral camps & objectives
interface CreepDefinition {
  id: string;
  name: string;
  shortLabel: string;
  kind: CreepCampState['kind'];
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

const CREEP_DEFINITIONS: CreepDefinition[] = [
  // Blue Jungle (Bottom-Left)
  { id: 'blue_purple', name: 'Blue Purple Buff (Thunder Fenrir)', shortLabel: 'P-Buff', kind: 'purple_buff', side: 'blue', x: 325, y: 605, firstSpawn: 20, respawnCycle: 90, clearWindowSec: 58, goldValue: 118, expValue: 260 },
  { id: 'blue_orange', name: 'Blue Orange Buff (Molten Fiend)', shortLabel: 'O-Buff', kind: 'orange_buff', side: 'blue', x: 465, y: 765, firstSpawn: 20, respawnCycle: 90, clearWindowSec: 55, goldValue: 118, expValue: 260 },
  { id: 'blue_beetle', name: 'Blue Fire Beetle (Top Camp)', shortLabel: 'Beetle', kind: 'jungle', side: 'blue', x: 245, y: 510, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 42, goldValue: 74, expValue: 165 },
  { id: 'blue_lizard', name: 'Blue Scaled Lizard', shortLabel: 'Lizard', kind: 'jungle', side: 'blue', x: 365, y: 705, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 44, goldValue: 76, expValue: 170 },
  { id: 'blue_crammer', name: 'Blue Crammer (Bot Camp)', shortLabel: 'Crammer', kind: 'jungle', side: 'blue', x: 545, y: 815, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 40, goldValue: 82, expValue: 175 },
  { id: 'blue_golem', name: 'Blue Lava Golem', shortLabel: 'Golem', kind: 'jungle', side: 'blue', x: 235, y: 685, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 38, goldValue: 78, expValue: 170 },

  // Red Jungle (Top-Right)
  { id: 'red_purple', name: 'Red Purple Buff (Thunder Fenrir)', shortLabel: 'P-Buff', kind: 'purple_buff', side: 'red', x: 675, y: 395, firstSpawn: 20, respawnCycle: 90, clearWindowSec: 58, goldValue: 118, expValue: 260 },
  { id: 'red_orange', name: 'Red Orange Buff (Molten Fiend)', shortLabel: 'O-Buff', kind: 'orange_buff', side: 'red', x: 535, y: 235, firstSpawn: 20, respawnCycle: 90, clearWindowSec: 55, goldValue: 118, expValue: 260 },
  { id: 'red_beetle', name: 'Red Fire Beetle', shortLabel: 'Beetle', kind: 'jungle', side: 'red', x: 755, y: 490, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 42, goldValue: 74, expValue: 165 },
  { id: 'red_lizard', name: 'Red Scaled Lizard', shortLabel: 'Lizard', kind: 'jungle', side: 'red', x: 635, y: 295, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 44, goldValue: 76, expValue: 170 },
  { id: 'red_crammer', name: 'Red Crammer', shortLabel: 'Crammer', kind: 'jungle', side: 'red', x: 455, y: 185, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 40, goldValue: 82, expValue: 175 },
  { id: 'red_golem', name: 'Red Lava Golem', shortLabel: 'Golem', kind: 'jungle', side: 'red', x: 765, y: 315, firstSpawn: 25, respawnCycle: 75, clearWindowSec: 38, goldValue: 78, expValue: 170 },

  // River & Sidelane Neutral Creeps
  { id: 'litho_top', name: 'Top River Lithowanderer', shortLabel: 'Litho', kind: 'litho', side: 'neutral', x: 425, y: 425, firstSpawn: 45, respawnCycle: 120, clearWindowSec: 85, goldValue: 68, expValue: 140 },
  { id: 'litho_bot', name: 'Bot River Lithowanderer', shortLabel: 'Litho', kind: 'litho', side: 'neutral', x: 575, y: 575, firstSpawn: 45, respawnCycle: 120, clearWindowSec: 85, goldValue: 68, expValue: 140 },
  { id: 'crab_exp', name: 'EXP Lane Scavenger Crab', shortLabel: 'Crab', kind: 'crab', side: 'neutral', x: 165, y: 160, firstSpawn: 45, respawnCycle: 65, clearWindowSec: 35, goldValue: 85, expValue: 120 },
  { id: 'crab_gold', name: 'Gold Lane Scavenger Crab', shortLabel: 'Gold Crab', kind: 'crab', side: 'neutral', x: 835, y: 840, firstSpawn: 45, respawnCycle: 65, clearWindowSec: 35, goldValue: 135, expValue: 110 },

  // Major Epic Objectives
  { id: 'turtle', name: 'Turtle / Healing Turtle', shortLabel: 'Turtle', kind: 'turtle', side: 'neutral', x: 340, y: 340, firstSpawn: 120, respawnCycle: 120, clearWindowSec: 75, goldValue: 240, expValue: 380, activeUntil: 479 },
  { id: 'lord', name: 'Lord (First / Enhanced / Evolved)', shortLabel: 'Lord', kind: 'lord', side: 'neutral', x: 660, y: 660, firstSpawn: 480, respawnCycle: 180, clearWindowSec: 110, goldValue: 450, expValue: 600 },
];

interface BushDefinition {
  id: string;
  label: string;
  x: number;
  y: number;
  r: number;
}

const STANDARD_BUSHES: BushDefinition[] = [
  { id: 'bush-turtle-river', label: 'Turtle River Bush', x: 420, y: 310, r: 42 },
  { id: 'bush-lord-river', label: 'Lord River Bush', x: 580, y: 690, r: 42 },
  { id: 'bush-mid-top', label: 'Mid Top Side Bush', x: 410, y: 485, r: 36 },
  { id: 'bush-mid-bot', label: 'Mid Bot Side Bush', x: 590, y: 515, r: 36 },
  { id: 'bush-exp-outer', label: 'EXP Lane Bush', x: 170, y: 270, r: 38 },
  { id: 'bush-gold-outer', label: 'Gold Lane Bush', x: 830, y: 730, r: 38 },
  { id: 'bush-exp-tri', label: 'Top Tri-Bush', x: 290, y: 155, r: 36 },
  { id: 'bush-gold-tri', label: 'Bot Tri-Bush', x: 710, y: 845, r: 36 },
  { id: 'bush-bot-jungle', label: 'Bot Jungle Ambush', x: 695, y: 545, r: 40 },
  { id: 'bush-top-jungle', label: 'Top Jungle Ambush', x: 305, y: 455, r: 40 },
];

const DANGEROUS_GRASS_EXTRA: BushDefinition[] = [
  { id: 'dg-mid-west', label: 'DG Mid-West Grass', x: 430, y: 480, r: 58 },
  { id: 'dg-mid-east', label: 'DG Mid-East Grass', x: 570, y: 520, r: 58 },
  { id: 'dg-turtle-flank', label: 'DG Turtle Flank', x: 385, y: 395, r: 52 },
  { id: 'dg-lord-flank', label: 'DG Lord Flank', x: 625, y: 595, r: 56 },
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
  baseFallSec: number; // nominal fall time for the losing side
}

const TURRET_DEFINITIONS: TurretDef[] = [
  // Blue turrets (Bottom-Left)
  { id: 'b-exp-1', side: 'blue', lane: 'EXP', tier: 1, label: 'T1', x: 115, y: 330, baseFallSec: 440 },
  { id: 'b-exp-2', side: 'blue', lane: 'EXP', tier: 2, label: 'T2', x: 115, y: 520, baseFallSec: 760 },
  { id: 'b-exp-3', side: 'blue', lane: 'EXP', tier: 3, label: 'IN', x: 115, y: 700, baseFallSec: 995 },
  { id: 'b-mid-1', side: 'blue', lane: 'Mid', tier: 1, label: 'M1', x: 385, y: 615, baseFallSec: 520 },
  { id: 'b-mid-2', side: 'blue', lane: 'Mid', tier: 2, label: 'M2', x: 290, y: 710, baseFallSec: 815 },
  { id: 'b-mid-3', side: 'blue', lane: 'Mid', tier: 3, label: 'MI', x: 210, y: 790, baseFallSec: 1020 },
  { id: 'b-gold-1', side: 'blue', lane: 'Gold', tier: 1, label: 'B1', x: 670, y: 885, baseFallSec: 410 },
  { id: 'b-gold-2', side: 'blue', lane: 'Gold', tier: 2, label: 'B2', x: 480, y: 885, baseFallSec: 730 },
  { id: 'b-gold-3', side: 'blue', lane: 'Gold', tier: 3, label: 'BI', x: 300, y: 885, baseFallSec: 985 },

  // Red turrets (Top-Right)
  { id: 'r-exp-1', side: 'red', lane: 'EXP', tier: 1, label: 'T1', x: 330, y: 115, baseFallSec: 440 },
  { id: 'r-exp-2', side: 'red', lane: 'EXP', tier: 2, label: 'T2', x: 520, y: 115, baseFallSec: 760 },
  { id: 'r-exp-3', side: 'red', lane: 'EXP', tier: 3, label: 'IN', x: 700, y: 115, baseFallSec: 995 },
  { id: 'r-mid-1', side: 'red', lane: 'Mid', tier: 1, label: 'M1', x: 615, y: 385, baseFallSec: 520 },
  { id: 'r-mid-2', side: 'red', lane: 'Mid', tier: 2, label: 'M2', x: 710, y: 290, baseFallSec: 815 },
  { id: 'r-mid-3', side: 'red', lane: 'Mid', tier: 3, label: 'MI', x: 790, y: 210, baseFallSec: 1020 },
  { id: 'r-gold-1', side: 'red', lane: 'Gold', tier: 1, label: 'B1', x: 885, y: 670, baseFallSec: 410 },
  { id: 'r-gold-2', side: 'red', lane: 'Gold', tier: 2, label: 'B2', x: 885, y: 480, baseFallSec: 730 },
  { id: 'r-gold-3', side: 'red', lane: 'Gold', tier: 3, label: 'BI', x: 885, y: 300, baseFallSec: 985 },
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
]);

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
  timeSec: number
): MapCoordinate {
  const t = clamp(timeSec, 0, MAX_MATCH_TIME_SEC);
  const win = getEventWindowForTime(t);
  const frame = timeline.find((f) => f.id === win.id) ?? timeline[0];
  const progress = clamp((t - win.startSec) / Math.max(1, win.endSec - win.startSec), 0, 1);
  const placement = frame.placements.find((p) => `${p.side}-${p.lane}` === heroKey);
  if (!placement) return { x: 500, y: 500 };
  return interpolatePlacement(placement, progress);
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

function computeTurretStates(
  timeSec: number,
  blueWinProb: number,
  allySide: TeamSide,
  turretStance: TurretStance
): TurretState[] {
  const blueAdv = (blueWinProb - 50) / 50; // -1..+1

  return TURRET_DEFINITIONS.map((def) => {
    // Disadvantaged team loses outer turrets slightly earlier; defensive stance delays allied tower loss
    const sideAdv = def.side === 'blue' ? blueAdv : -blueAdv;
    const stanceShift =
      def.side === allySide
        ? turretStance === 'defensive'
          ? 75
          : -20
        : turretStance === 'offensive'
          ? -55
          : 35;

    // Even in close games, Tier 1 turrets fall mid-game; Tier 2/Inhib mostly fall on losing side
    const fallTime = def.baseFallSec + sideAdv * 185 + stanceShift;
    const damageStart = Math.max(120, fallTime - 210);

    if (timeSec >= fallTime) {
      return {
        id: def.id,
        side: def.side,
        lane: def.lane,
        tier: def.tier,
        label: def.label,
        x: def.x,
        y: def.y,
        standing: false,
        hpPct: 0,
      };
    }

    const hpPct =
      timeSec <= damageStart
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
      x: def.x,
      y: def.y,
      standing: true,
      hpPct,
    };
  });
}

function computeCreepStates(timeSec: number, mapVariant: MapVariantId): CreepCampState[] {
  return CREEP_DEFINITIONS.map((def) => {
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

    if (def.activeUntil !== undefined && timeSec > def.activeUntil) {
      return {
        id: def.id,
        name: def.name,
        shortLabel: label,
        kind: def.kind,
        side: def.side,
        x: def.x,
        y: def.y,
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
        side: def.side,
        x: def.x,
        y: def.y,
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
      side: def.side,
      x: def.x,
      y: def.y,
      alive,
      respawnInSec,
      goldValue: def.goldValue,
      expValue: def.expValue,
    };
  });
}

function computeMinionWaves(timeSec: number): MinionDot[] {
  if (timeSec < 8) return [];
  const dots: MinionDot[] = [];
  const waveProgress = ((timeSec - 8) % 30) / 30;

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const march = Math.min(1, waveProgress * 1.15);
  const offsets = [-0.04, 0, 0.04];

  for (const [idx, off] of offsets.entries()) {
    const t = clamp(march + off, 0.04, 0.98);
    dots.push({
      id: `m-b-mid-${idx}`,
      side: 'blue',
      lane: 'Mid',
      x: lerp(180, 488, t),
      y: lerp(820, 512, t),
    });
    dots.push({
      id: `m-r-mid-${idx}`,
      side: 'red',
      lane: 'Mid',
      x: lerp(820, 512, t),
      y: lerp(180, 488, t),
    });

    const blueTop =
      t < 0.72
        ? { x: 115, y: lerp(780, 125, t / 0.72) }
        : { x: lerp(115, 240, (t - 0.72) / 0.28), y: 115 };
    dots.push({
      id: `m-b-exp-${idx}`,
      side: 'blue',
      lane: 'EXP',
      x: blueTop.x,
      y: blueTop.y,
    });
    dots.push({
      id: `m-r-exp-${idx}`,
      side: 'red',
      lane: 'EXP',
      x: lerp(780, 275, t),
      y: 115,
    });

    dots.push({
      id: `m-b-gold-${idx}`,
      side: 'blue',
      lane: 'Gold',
      x: lerp(220, 735, t),
      y: 885,
    });
    const redBot =
      t < 0.72
        ? { x: 885, y: lerp(220, 875, t / 0.72) }
        : { x: lerp(885, 765, (t - 0.72) / 0.28), y: 885 };
    dots.push({
      id: `m-r-gold-${idx}`,
      side: 'red',
      lane: 'Gold',
      x: redBot.x,
      y: redBot.y,
    });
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

function getMapBushes(mapVariant: MapVariantId): BushDefinition[] {
  return mapVariant === 'dangerous_grass'
    ? [...STANDARD_BUSHES, ...DANGEROUS_GRASS_EXTRA]
    : STANDARD_BUSHES;
}

function isPointInBush(pt: MapCoordinate, mapVariant: MapVariantId): boolean {
  return getMapBushes(mapVariant).some(
    (b) => Math.hypot(pt.x - b.x, pt.y - b.y) <= b.r
  );
}

function computeAllyVisibilityAndAmbushZones(params: {
  heroes: SimHeroState[];
  turrets: TurretState[];
  minions: MinionDot[];
  creeps: CreepCampState[];
  allySide: TeamSide;
  mapVariant: MapVariantId;
  enemyMentality: EnemyMentality;
}): AmbushBushZone[] {
  const { heroes, turrets, minions, creeps, allySide, mapVariant, enemyMentality } =
    params;

  const allies = heroes.filter((h) => h.side === allySide);
  const enemies = heroes.filter((h) => h.side !== allySide);
  const standingAllyTurrets = turrets.filter(
    (tr) => tr.side === allySide && tr.standing
  );
  const allyMinions = minions.filter((m) => m.side === allySide);
  const allyBase = allySide === 'blue' ? { x: 108, y: 895 } : { x: 892, y: 105 };

  // 1. Mark each enemy hero as visibleToAlly or hidden in Fog of War
  for (const enemy of enemies) {
    const inBush = isPointInBush({ x: enemy.x, y: enemy.y }, mapVariant);
    let visible = false;

    for (const ally of allies) {
      const dist = Math.hypot(ally.x - enemy.x, ally.y - enemy.y);
      const effectiveSight = inBush
        ? ally.hero && VISION_HERO_IDS.has(ally.hero.id)
          ? 125
          : 58
        : ally.sightRadius;
      if (dist <= effectiveSight) {
        visible = true;
        break;
      }
    }

    if (
      !visible &&
      standingAllyTurrets.some((tr) => Math.hypot(tr.x - enemy.x, tr.y - enemy.y) <= 105)
    ) {
      visible = true;
    }

    if (!visible && Math.hypot(allyBase.x - enemy.x, allyBase.y - enemy.y) <= 145) {
      visible = true;
    }

    if (
      !visible &&
      !inBush &&
      allyMinions.some((m) => Math.hypot(m.x - enemy.x, m.y - enemy.y) <= 78)
    ) {
      visible = true;
    }

    if (
      !visible &&
      mapVariant === 'healing_turtle' &&
      (Math.hypot(enemy.x - 440, enemy.y - 440) <= 75 ||
        Math.hypot(enemy.x - 560, enemy.y - 560) <= 75)
    ) {
      visible = true;
    }

    enemy.visibleToAlly = visible;
  }

  for (const ally of allies) {
    ally.visibleToAlly = true;
  }

  // 2. Score every bush for Ambush Danger Heatmap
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

  return getMapBushes(mapVariant).map((bush) => {
    // Is this bush lit by an ally standing inside/right next to it or vision hero/wisp?
    const isVisibleToAlly =
      allies.some((a) => {
        const d = Math.hypot(a.x - bush.x, a.y - bush.y);
        return d <= (a.hero && VISION_HERO_IDS.has(a.hero.id) ? 140 : bush.r + 36);
      }) ||
      standingAllyTurrets.some((tr) => Math.hypot(tr.x - bush.x, tr.y - bush.y) <= 125) ||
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

    // Score threat based on enemy ambushers near this unlit bush (unseen enemies in fog carry full weight; approaching spotted enemies carry partial rotation threat)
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

    // Objective control bushes spike in danger when Turtle/Lord is alive nearby
    const objBoost =
      activeObj && Math.hypot(activeObj.x - bush.x, activeObj.y - bush.y) <= 210
        ? enemyMentality === 'objective'
          ? 24
          : 15
        : 0;

    // Missing fallen allied turret near this bush increases ambush risk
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

function evaluateWhatIfBranch(params: {
  timeline: StrategyEventFrame[];
  whatIfHeroKey: string;
  whatIfWaypoints: WhatIfWaypoint[];
  currentTimeSec: number;
  allySide: TeamSide;
  mapVariant: MapVariantId;
  enemyMentality: EnemyMentality;
  blueWinProb: number;
  turretStance: TurretStance;
  heroName: string;
  heroLane: Lane;
}): WhatIfBranchComparison | null {
  const {
    timeline,
    whatIfHeroKey,
    whatIfWaypoints,
    currentTimeSec,
    allySide,
    mapVariant,
    enemyMentality,
    blueWinProb,
    turretStance,
    heroName,
    heroLane,
  } = params;

  if (whatIfWaypoints.length === 0) return null;

  const sorted = [...whatIfWaypoints].sort((a, b) => a.timeSec - b.timeSec);
  const startSec = sorted[0].timeSec;
  const rawEndSec = Math.max(sorted[sorted.length - 1].timeSec, currentTimeSec);
  const endSec = Math.max(startSec + 25, Math.min(MAX_MATCH_TIME_SEC, rawEndSec));
  const durationMin = Math.max(0.45, (endSec - startSec) / 60);

  const steps = 7;
  const originalPath: MapCoordinate[] = [];
  const branchPath: MapCoordinate[] = [];

  let origGoldBonus = 0;
  let branchGoldBonus = 0;
  let origExpBonus = 0;
  let branchExpBonus = 0;
  let origRiskSum = 0;
  let branchRiskSum = 0;
  let branchTowerPressure = 0;
  let branchObjPresence = 0;
  let origObjPresence = 0;
  let branchBushAmbushTicks = 0;

  const subjectSide: TeamSide = whatIfHeroKey.startsWith('blue-') ? 'blue' : 'red';
  const enemySide: TeamSide = subjectSide === 'blue' ? 'red' : 'blue';
  const aggroMult =
    enemyMentality === 'aggressive'
      ? 1.28
      : enemyMentality === 'balanced'
        ? 1.0
        : enemyMentality === 'objective'
          ? 0.8
          : 0.65;

  for (let i = 0; i <= steps; i++) {
    const sampleT = startSec + ((endSec - startSec) * i) / steps;
    const origPos = getBaseHeroPosAtTime(timeline, whatIfHeroKey, sampleT);
    const branchPos = getBranchPosAtTime(sorted, sampleT, origPos);
    originalPath.push({ x: Math.round(origPos.x), y: Math.round(origPos.y) });
    branchPath.push({ x: Math.round(branchPos.x), y: Math.round(branchPos.y) });

    const creeps = computeCreepStates(sampleT, mapVariant);
    const minions = computeMinionWaves(sampleT);
    const turrets = computeTurretStates(sampleT, blueWinProb, allySide, turretStance);
    const enemyStandingTurrets = turrets.filter((tr) => tr.side === enemySide && tr.standing);

    const win = getEventWindowForTime(sampleT);
    const frame = timeline.find((f) => f.id === win.id) ?? timeline[0];
    const progress = clamp((sampleT - win.startSec) / Math.max(1, win.endSec - win.startSec), 0, 1);
    const enemyPositions = frame.placements
      .filter((p) => p.side === enemySide)
      .map((p) => interpolatePlacement(p, progress));
    const allyPositions = frame.placements
      .filter((p) => p.side === subjectSide && `${p.side}-${p.lane}` !== whatIfHeroKey)
      .map((p) => interpolatePlacement(p, progress));

    const scorePoint = (pt: MapCoordinate) => {
      const inBush = isPointInBush(pt, mapVariant);
      const nearCreep = creeps.find((c) => c.alive && Math.hypot(c.x - pt.x, c.y - pt.y) <= 115);
      const nearWave = minions.some(
        (m) => m.side === enemySide && Math.hypot(m.x - pt.x, m.y - pt.y) <= 125
      );
      const nearEnemyTower = enemyStandingTurrets.some(
        (tr) => Math.hypot(tr.x - pt.x, tr.y - pt.y) <= 165
      );
      const nearObj = creeps.some(
        (c) =>
          (c.kind === 'turtle' || c.kind === 'lord') &&
          c.alive &&
          Math.hypot(c.x - pt.x, c.y - pt.y) <= 165
      );

      const enemiesClose = enemyPositions.filter((ep) => Math.hypot(ep.x - pt.x, ep.y - pt.y) <= 290).length;
      const alliesClose = allyPositions.filter((ap) => Math.hypot(ap.x - pt.x, ap.y - pt.y) <= 240).length;
      const spotted =
        enemyPositions.some((ep) => Math.hypot(ep.x - pt.x, ep.y - pt.y) <= (inBush ? 68 : 170)) ||
        enemyStandingTurrets.some((tr) => Math.hypot(tr.x - pt.x, tr.y - pt.y) <= 135);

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
      if (nearEnemyTower && enemiesClose <= 1) {
        // Uncontested turret plate / siege gold!
        g += sampleT < 300 ? 145 : 115;
        xp += 45;
      }
      if (!nearCreep && !nearWave && inBush) {
        g -= 45;
        xp -= 30;
      }

      const risk = spotted
        ? clamp((24 + enemiesClose * 18 + (nearEnemyTower ? 15 : 0) - alliesClose * 13) * aggroMult, 10, 95)
        : clamp(12 + enemiesClose * 6, 6, 36);

      return { g, xp, risk, nearEnemyTower, nearObj, inBush, spotted };
    };

    const o = scorePoint(origPos);
    const b = scorePoint(branchPos);

    origGoldBonus += o.g / (steps + 1);
    branchGoldBonus += b.g / (steps + 1);
    origExpBonus += o.xp / (steps + 1);
    branchExpBonus += b.xp / (steps + 1);
    origRiskSum += o.risk / (steps + 1);
    branchRiskSum += b.risk / (steps + 1);

    if (b.nearEnemyTower) branchTowerPressure += 1;
    if (b.nearObj) branchObjPresence += 1;
    if (o.nearObj) origObjPresence += 1;
    if (b.inBush && !b.spotted) branchBushAmbushTicks += 1;
  }

  const baseEcon = computeHeroEconomy({
    lane: heroLane,
    timeSec: endSec,
    sideAdvantage: (subjectSide === 'blue' ? 1 : -1) * ((blueWinProb - 50) / 50),
    mapVariant,
  });

  const goldSwing = Math.round((branchGoldBonus - origGoldBonus) * durationMin * 1.45);
  const expSwing = Math.round((branchExpBonus - origExpBonus) * durationMin * 1.35);
  const originalGold = baseEcon.gold;
  const branchGold = Math.max(300, baseEcon.gold + goldSwing);

  const originalRiskPct = Math.round(origRiskSum);
  const branchRiskPct = Math.round(branchRiskSum);
  const riskDelta = branchRiskPct - originalRiskPct;

  // Win probability impact combines net gold swing, objective trade value, ambush setups, and death risk
  const objDeltaPts = (branchObjPresence - origObjPresence) * 0.65;
  const towerPts = branchTowerPressure >= 2 && branchRiskPct < 58 ? 1.8 : 0;
  const ambushPts = branchBushAmbushTicks >= 2 ? 1.2 : 0;
  const rawWinDelta =
    goldSwing / 240 + objDeltaPts + towerPts + ambushPts - riskDelta * 0.095;
  const winProbDelta = Number(clamp(rawWinDelta, -9.5, 9.5).toFixed(1));

  let tradeCallout = 'Balanced Rotation Alternative';
  if (branchTowerPressure >= 2 && origObjPresence > branchObjPresence) {
    tradeCallout = `Cross-Map Turret Trade (${goldSwing >= 0 ? '+' : ''}${goldSwing}g) vs. Enemy Objective`;
  } else if (branchTowerPressure >= 2) {
    tradeCallout = `Side-Lane Turret Siege Pressure (${goldSwing >= 0 ? '+' : ''}${goldSwing}g)`;
  } else if (branchObjPresence > origObjPresence) {
    tradeCallout = `Early Objective Zone Setup (+${Math.max(1, branchObjPresence)} control windows)`;
  } else if (branchBushAmbushTicks >= 2) {
    tradeCallout = `Fog-of-War Pick-Off Ambush Path (${branchRiskPct}% risk)`;
  } else if (goldSwing >= 160) {
    tradeCallout = `Accelerated Farm / Power-Spike Route (+${goldSwing}g)`;
  } else if (branchRiskPct >= 62) {
    tradeCallout = `High-Exposure Overextension (${branchRiskPct}% Collapse Risk)`;
  }

  const verdict: WhatIfBranchComparison['verdict'] =
    winProbDelta >= 1.0 ? 'better' : winProbDelta <= -1.0 ? 'risky' : 'even';

  const summary =
    verdict === 'better'
      ? `Your What-If branch outperforms the default playbook by ${winProbDelta >= 0 ? '+' : ''}${winProbDelta}% win odds (${goldSwing >= 0 ? '+' : ''}${goldSwing}g, ${branchRiskPct}% risk vs ${originalRiskPct}%).`
      : verdict === 'risky'
        ? `Riskier than default (${winProbDelta}% win odds): exposure rises to ${branchRiskPct}% risk (${goldSwing >= 0 ? '+' : ''}${goldSwing}g). Rewind to ${formatMatchClock(startSec)} to tighten the angle.`
        : `Even macro trade (${winProbDelta >= 0 ? '+' : ''}${winProbDelta}% win odds, ${goldSwing >= 0 ? '+' : ''}${goldSwing}g) — viable situational call depending on enemy spells.`;

  return {
    active: true,
    heroKey: whatIfHeroKey,
    heroName,
    startSec: Math.round(startSec),
    endSec: Math.round(endSec),
    waypointCount: sorted.length,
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
    originalPath,
    branchPath,
  };
}

/**
 * Full Continuous-Time Match Simulation + Fog-of-War Vision + Ambush Heatmap
 * + What-If Branch Comparison + Mentality AI Engine.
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
  } = params;

  const t = clamp(timeSec, 0, MAX_MATCH_TIME_SEC);
  const win = getEventWindowForTime(t);
  const activeFrame = timeline.find((f) => f.id === win.id) ?? timeline[0];
  const progress = clamp(
    (t - win.startSec) / Math.max(1, win.endSec - win.startSec),
    0,
    1
  );

  const creeps = computeCreepStates(t, mapVariant);
  const minions = computeMinionWaves(t);
  const turrets = computeTurretStates(t, blueWinProb, allySide, turretStance);
  const blueAdvantage = (blueWinProb - 50) / 50;

  // Count heavy CC per side for accurate Battle Spell deduction
  const blueHeavyCC = activeFrame.placements.filter(
    (p) => p.side === 'blue' && p.hero && p.hero.attributes.cc >= 82
  ).length;
  const redHeavyCC = activeFrame.placements.filter(
    (p) => p.side === 'red' && p.hero && p.hero.attributes.cc >= 82
  ).length;

  const sortedWaypoints =
    whatIfHeroKey && whatIfWaypoints.length > 0
      ? [...whatIfWaypoints].sort((a, b) => a.timeSec - b.timeSec)
      : [];
  const branchActiveForTime =
    Boolean(whatIfHeroKey && sortedWaypoints.length > 0) &&
    t >= sortedWaypoints[0].timeSec - 1;

  // 1. Base smoothly-interpolated positions for all 10 heroes (with What-If branch override)
  const baseHeroes: SimHeroState[] = activeFrame.placements.map((p) => {
    const key = `${p.side}-${p.lane}`;
    const isDragged = Boolean(draggedHeroKey && draggedPos && draggedHeroKey === key);
    const isBranchControlled =
      !isDragged && branchActiveForTime && whatIfHeroKey === key;

    const interp = interpolatePlacement(p, progress);
    const pos = isDragged && draggedPos
      ? draggedPos
      : isBranchControlled
        ? getBranchPosAtTime(sortedWaypoints, t, interp)
        : interp;

    const bonusVision = p.hero && VISION_HERO_IDS.has(p.hero.id) ? 32 : 0;
    const sightRadius = 122 + bonusVision;

    const econ = computeHeroEconomy({
      lane: p.lane,
      timeSec: t,
      sideAdvantage: p.side === 'blue' ? blueAdvantage : -blueAdvantage,
      mapVariant,
    });

    const enemyCCCount = p.side === 'blue' ? redHeavyCC : blueHeavyCC;
    const battleSpell = inferBattleSpell(p.hero, p.lane, enemyCCCount);

    return {
      key,
      side: p.side,
      lane: p.lane,
      hero: p.hero,
      isUserHero: p.isUserHero,
      isDragged,
      isBranchControlled,
      visibleToAlly: p.side === allySide,
      battleSpell,
      x: pos.x,
      y: pos.y,
      from: p.from,
      to: isDragged && draggedPos
        ? draggedPos
        : isBranchControlled
          ? sortedWaypoints[sortedWaypoints.length - 1]
          : p.to,
      waypoint: isDragged || isBranchControlled ? undefined : p.waypoint,
      level: econ.level,
      gold: econ.gold,
      exp: econ.exp,
      expToNextPct: econ.expToNextPct,
      itemsCompleted: econ.itemsCompleted,
      sightRadius,
      actionLabel: isDragged
        ? 'Experimental Position'
        : isBranchControlled
          ? 'What-If Branch Route'
          : p.actionLabel,
      roleOrder: p.roleOrder,
    };
  });

  // 2. Experimental Drag OR Active Branch Sight-Range & Mentality AI Simulation
  const activeSubjectKey = draggedHeroKey ?? (branchActiveForTime ? whatIfHeroKey : null);
  const subject =
    (activeSubjectKey ? baseHeroes.find((h) => h.key === activeSubjectKey) : null) ??
    baseHeroes.find((h) => h.isUserHero) ??
    null;
  const hasCustomSubjectPos = Boolean(
    subject && (Boolean(draggedHeroKey && draggedPos) || branchActiveForTime)
  );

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
      'Drag your gold-ringed hero ball anywhere on the map (or start a What-If Branch) to test alternative rotations, Fog-of-War ambushes, and mentality reactions.',
    reactiveAgents: [],
  };

  if (subject && hasCustomSubjectPos) {
    const subjectPos = { x: subject.x, y: subject.y };
    const inBush = isPointInBush(subjectPos, mapVariant);
    const enemyStandingTurrets = turrets.filter(
      (tr) => tr.side !== subject.side && tr.standing
    );
    const enemyBase = subject.side === 'blue' ? { x: 892, y: 105 } : { x: 108, y: 895 };

    const spottedBy: string[] = [];

    for (const other of baseHeroes) {
      if (other.side === subject.side) continue;
      const dist = Math.hypot(other.x - subject.x, other.y - subject.y);
      const effectiveSight = inBush
        ? other.hero && VISION_HERO_IDS.has(other.hero.id)
          ? 125
          : 58
        : other.sightRadius;

      if (dist <= effectiveSight) {
        spottedBy.push(other.hero ? other.hero.name : `Enemy ${other.lane}`);
      }
    }

    if (
      enemyStandingTurrets.some((tr) => Math.hypot(tr.x - subject.x, tr.y - subject.y) <= 108) ||
      Math.hypot(enemyBase.x - subject.x, enemyBase.y - subject.y) <= 145
    ) {
      spottedBy.push('Enemy Turret');
    }

    if (
      !inBush &&
      minions.some(
        (m) =>
          m.side !== subject.side &&
          Math.hypot(m.x - subject.x, m.y - subject.y) <= 78
      )
    ) {
      spottedBy.push('Enemy Minion Wave');
    }

    if (
      mapVariant === 'healing_turtle' &&
      (Math.hypot(subject.x - 440, subject.y - 440) <= 75 ||
        Math.hypot(subject.x - 560, subject.y - 560) <= 75)
    ) {
      spottedBy.push('Revealing Wisp');
    }

    const isSpotted = spottedBy.length > 0;

    const nearbyAllies = baseHeroes.filter(
      (h) =>
        h.side === subject.side &&
        h.key !== subject.key &&
        Math.hypot(h.x - subject.x, h.y - subject.y) <= 230
    );
    const nearbyEnemies = baseHeroes.filter(
      (h) =>
        h.side !== subject.side &&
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
      (m) => m.side !== subject.side && Math.hypot(m.x - subject.x, m.y - subject.y) <= 125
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

    const reactiveAgents: ExperimentalFeedback['reactiveAgents'] = [];

    for (const agent of baseHeroes) {
      if (agent.key === subject.key) continue;
      const dist = Math.hypot(agent.x - subject.x, agent.y - subject.y);

      if (agent.side !== subject.side) {
        if (isSpotted && dist <= 420) {
          const proximityFactor = clamp(1 - dist / 460, 0.2, 0.95);
          const outnumberedEdge = nearbyEnemies.length >= nearbyAllies.length + 1 ? 14 : -10;
          const roleChaseBonus =
            agent.lane === 'Jungle' || agent.lane === 'Roam' || agent.lane === 'Mid'
              ? 12
              : nearEnemyTower
                ? 16
                : 0;

          let prob = clamp(
            Math.round((48 * proximityFactor + roleChaseBonus + outnumberedEdge + 26) * aggro),
            20,
            96
          );

          let action = 'Collapse Gank';
          let pullRatio = 0.42;

          if (enemyMentality === 'objective' && !nearObjective && dist > 260) {
            action = 'Ignore & Trade Objective';
            prob = clamp(Math.round(68 - proximityFactor * 20), 35, 86);
            pullRatio = 0.08;
          } else if (enemyMentality === 'defensive' && nearbyAllies.length >= 2) {
            action = 'Retreat to Turret';
            prob = 74;
            pullRatio = -0.18;
          } else if (nearEnemyTower) {
            action = 'Defend Turret';
            pullRatio = 0.38;
          } else if (agent.lane === 'Roam') {
            action = 'Cut-Off Escape';
            pullRatio = 0.48;
          }

          agent.from = { x: agent.x, y: agent.y };
          agent.to = {
            x: clamp(agent.x + (subject.x - agent.x) * pullRatio, 65, 935),
            y: clamp(agent.y + (subject.y - agent.y) * pullRatio, 65, 935),
          };
          agent.waypoint = undefined;
          agent.reactionProb = prob;
          agent.reactionTag = `${prob}% ${action.split(' ')[0].toUpperCase()}`;

          reactiveAgents.push({
            heroName: agent.hero ? agent.hero.name : `Enemy ${agent.lane}`,
            side: agent.side,
            lane: agent.lane,
            probability: prob,
            action,
          });
        } else if (!isSpotted && dist <= 260) {
          const checkProb =
            enemyMentality === 'aggressive'
              ? 46
              : enemyMentality === 'balanced'
                ? 32
                : 18;
          if (agent.lane === 'Roam' || agent.lane === 'EXP') {
            agent.reactionProb = checkProb;
            agent.reactionTag = `${checkProb}% CHECK?`;
            reactiveAgents.push({
              heroName: agent.hero ? agent.hero.name : `Enemy ${agent.lane}`,
              side: agent.side,
              lane: agent.lane,
              probability: checkProb,
              action: 'Uncertain Bush Check (No Vision)',
            });
          }
        }
      } else {
        if (dist <= 320 && (nearbyEnemies.length >= 1 || nearObjective)) {
          const assistProb = clamp(
            Math.round(
              58 +
                (1 - dist / 340) * 28 +
                (agent.lane === 'Roam' || agent.lane === 'Mid' ? 10 : 0)
            ),
            40,
            95
          );
          const action = nearObjective
            ? 'Join Objective'
            : isSpotted && nearbyEnemies.length >= 2
              ? 'Rotate Peel / Backup'
              : 'Follow Ambush';

          agent.from = { x: agent.x, y: agent.y };
          agent.to = {
            x: clamp(agent.x + (subject.x - agent.x) * 0.35, 65, 935),
            y: clamp(agent.y + (subject.y - agent.y) * 0.35, 65, 935),
          };
          agent.waypoint = undefined;
          agent.reactionProb = assistProb;
          agent.reactionTag = `${assistProb}% ${nearObjective ? 'OBJ' : 'BACKUP'}`;

          reactiveAgents.push({
            heroName: agent.hero ? agent.hero.name : `Ally ${agent.lane}`,
            side: agent.side,
            lane: agent.lane,
            probability: assistProb,
            action,
          });
        }
      }
    }

    const gankRiskPct = isSpotted
      ? clamp(
          Math.round(
            (24 +
              nearbyEnemies.length * 19 +
              (nearEnemyTower ? 18 : 0) -
              nearbyAllies.length * 14) *
              aggro
          ),
          8,
          96
        )
      : clamp(Math.round(10 + nearbyEnemies.length * 6), 5, 38);

    const ambushOpportunityPct =
      !isSpotted && inBush
        ? clamp(
            Math.round(
              52 +
                nearbyEnemies.length * 14 +
                nearbyAllies.length * 8 +
                (mapVariant === 'dangerous_grass' ? 12 : 0)
            ),
            25,
            94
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

    let tacticalVerdict = '';
    if (!isSpotted && inBush) {
      tacticalVerdict = `Strong Fog-of-War Ambush! Unseen in bush (${ambushOpportunityPct}% First-Strike edge) with only ${gankRiskPct}% gank risk.`;
    } else if (isSpotted && gankRiskPct >= 65) {
      tacticalVerdict = `High Danger (${gankRiskPct}% Collapse Risk)! Spotted by ${spottedBy.join(
        ', '
      )} — ${
        ENEMY_MENTALITY_META.find((m) => m.id === enemyMentality)?.shortLabel
      } enemies are converging. Rewind 10s or wait for ally peel!`;
    } else if (nearObjective) {
      tacticalVerdict = `Strong ${nearObjective.shortLabel} Contest Angle (+${Math.max(
        0,
        objectiveSwingPct
      )}% objective control) with ${nearbyAllies.length} ally backup nearby.`;
    } else if (nearAliveCreep) {
      tacticalVerdict = `Efficient Farm Route (+${goldRateDelta} GPM / +${expRateDelta} EPM) around ${nearAliveCreep.shortLabel} — ${
        isSpotted ? 'spotted, keep escape skill ready.' : 'safe in fog of war.'
      }`;
    } else {
      tacticalVerdict = isSpotted
        ? `Visible to ${spottedBy.join(', ')} (${gankRiskPct}% gank risk). Good pressure if allies are trading opposite map!`
        : `Hidden in Fog of War (${gankRiskPct}% risk) — ideal flank rotation positioning.`;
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
      reactiveAgents: reactiveAgents
        .sort((a, b) => b.probability - a.probability)
        .slice(0, 6),
    };
  }

  // 3. True Allied Fog-of-War Visibility & Unlit Bush Ambush Heatmap
  const ambushZones = computeAllyVisibilityAndAmbushZones({
    heroes: baseHeroes,
    turrets,
    minions,
    creeps,
    allySide,
    mapVariant,
    enemyMentality,
  });

  // 4. Side-by-Side What-If Branch Comparison (when user records waypoints)
  let whatIfComparison: WhatIfBranchComparison | null = null;
  if (whatIfHeroKey && sortedWaypoints.length > 0) {
    const branchHero = baseHeroes.find((h) => h.key === whatIfHeroKey);
    if (branchHero) {
      whatIfComparison = evaluateWhatIfBranch({
        timeline,
        whatIfHeroKey,
        whatIfWaypoints: sortedWaypoints,
        currentTimeSec: t,
        allySide,
        mapVariant,
        enemyMentality,
        blueWinProb,
        turretStance,
        heroName: branchHero.hero ? branchHero.hero.name : branchHero.lane,
        heroLane: branchHero.lane,
      });
    }
  }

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
    creeps,
    minions,
    turrets,
    ambushZones,
    heroes: baseHeroes,
    blueTotalGold,
    redTotalGold,
    blueTotalExp,
    redTotalExp,
    feedback,
    whatIfComparison,
  };
}

function describeMapPoint(pt: MapCoordinate, mapVariant: MapVariantId): string {
  if (Math.hypot(pt.x - 340, pt.y - 340) <= 135) {
    return mapVariant === 'healing_turtle' ? 'Healing Turtle Pit' : 'Turtle Pit';
  }
  if (Math.hypot(pt.x - 660, pt.y - 660) <= 145) return 'Lord Pit';
  if (Math.hypot(pt.x - 500, pt.y - 500) <= 115) return 'Mid Lane River';
  if (pt.x < 240 && pt.y < 360) return 'Top / EXP Lane';
  if (pt.x > 740 && pt.y > 640) return 'Bot / Gold Lane';
  if (pt.x < 460 && pt.y > 540) return 'Blue Jungle Quadrant';
  if (pt.x > 540 && pt.y < 460) return 'Red Jungle Quadrant';
  if (pt.y < 230) return 'Upper EXP Corridor';
  if (pt.y > 770) return 'Lower Gold Corridor';
  return 'Mid-River Skirmish Zone';
}

/**
 * Deterministic Teamfight & Retribution Clash Simulator at any point on the map.
 * Factors in exact simulated Level, Gold/Items, phase power spikes, CC chains,
 * anti-heal coverage, Battle Spells, ambush surprise, turret fire, and Retribution smite damage!
 */
export function simulateClashAtPoint(params: {
  snapshot: SimulationSnapshot;
  center: MapCoordinate;
  allySide: TeamSide;
  mapVariant: MapVariantId;
}): ClashSimulationResult {
  const { snapshot, center, allySide, mapVariant } = params;
  const engageRadius = 210;
  const reinforcementRadius = 395;
  const mins = snapshot.timeSec / 60;

  const toParticipant = (h: SimHeroState, opposingSideHeroes: SimHeroState[]): ClashParticipant | null => {
    const dist = Math.hypot(h.x - center.x, h.y - center.y);
    if (dist > reinforcementRadius) return null;

    const mobility = h.hero ? h.hero.attributes.mobility : 68;
    const speedPerSec = 58 + (mobility / 100) * 32; // ~60–90 map units/sec
    const arrivalSec =
      dist <= engageRadius
        ? 0
        : Number(clamp((dist - engageRadius) / speedPerSec, 0.5, 4.5).toFixed(1));

    // Phase combat multiplier from hero powerSpikes
    const spikes = h.hero?.powerSpikes ?? { early: 72, mid: 75, late: 75 };
    const phaseWeight =
      mins < 6
        ? spikes.early
        : mins < 12
          ? spikes.mid
          : spikes.late;

    // Level & Ult spike + Item power scaling
    const levelPower = 52 + h.level * 6.8 + (h.level >= 4 ? 14 : 0);
    const itemPower = h.itemsCompleted * 15 + (h.gold / 1000) * 2.4;

    // Pairwise counter advantage against enemies actually showing up to this clash
    let counterMod = 0;
    if (h.hero) {
      for (const opp of opposingSideHeroes) {
        if (!opp.hero) continue;
        if (h.hero.strongAgainst.includes(opp.hero.id)) counterMod += 8.5;
        if (h.hero.weakAgainst.includes(opp.hero.id)) counterMod -= 7.5;
      }
    }

    // Arrival delay penalty (late reinforcements contribute less to opening burst)
    const arrivalFactor = clamp(1 - arrivalSec * 0.14, 0.42, 1);

    // Anti-heal check: innate anti-heal tag or 2+ items completed on Roam/Mid/EXP/Gold
    const hasAntiHeal = Boolean(
      h.hero?.tags.includes('Anti-Heal') ||
        (h.itemsCompleted >= 2 && (h.lane === 'Roam' || h.lane === 'Mid' || h.lane === 'EXP'))
    );

    const rawPower = (levelPower + itemPower + phaseWeight * 0.45 + counterMod) * arrivalFactor;

    return {
      key: h.key,
      side: h.side,
      lane: h.lane,
      name: h.hero ? h.hero.name : h.lane,
      hero: h.hero,
      level: h.level,
      gold: h.gold,
      itemsCompleted: h.itemsCompleted,
      battleSpell: h.battleSpell,
      arrivalSec,
      effectivePower: Math.round(rawPower),
      hasAntiHeal,
    };
  };

  const nearBlueRaw = snapshot.heroes.filter(
    (h) => h.side === 'blue' && Math.hypot(h.x - center.x, h.y - center.y) <= reinforcementRadius
  );
  const nearRedRaw = snapshot.heroes.filter(
    (h) => h.side === 'red' && Math.hypot(h.x - center.x, h.y - center.y) <= reinforcementRadius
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

  // Teamfight synergy & CC chain bonus
  const blueCC = blueParticipants.reduce((s, p) => s + (p.hero?.attributes.cc ?? 55), 0);
  const redCC = redParticipants.reduce((s, p) => s + (p.hero?.attributes.cc ?? 55), 0);
  const blueHasPurify = blueParticipants.some((p) => p.battleSpell === 'Purify');
  const redHasPurify = redParticipants.some((p) => p.battleSpell === 'Purify');
  const blueHasFlickerEngage = blueParticipants.some(
    (p) => p.battleSpell === 'Flicker' && (p.hero?.tags.includes('Hard-Engage') || p.lane === 'Roam')
  );
  const redHasFlickerEngage = redParticipants.some(
    (p) => p.battleSpell === 'Flicker' && (p.hero?.tags.includes('Hard-Engage') || p.lane === 'Roam')
  );

  bluePower += blueCC * (redHasPurify ? 0.1 : 0.16);
  redPower += redCC * (blueHasPurify ? 0.1 : 0.16);

  // Sustain vs Anti-Heal check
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
    antiHealNote = `Warning: Enemy sustain (${redSustain.map((s) => s.name).join(', ')}) unchecked — Blue lacks Anti-Heal itemization yet!`;
  } else if (blueSustain.length > 0 && !redAntiHeal) {
    bluePower += 38 * blueSustain.length;
    antiHealNote = `Advantage: Blue sustain (${blueSustain.map((s) => s.name).join(', ')}) heals freely — Red has no Anti-Heal online yet.`;
  } else if (redSustain.length > 0 && blueAntiHeal) {
    antiHealNote = `Anti-Heal online (Dominance Ice / Glowing Wand / Sea Halberd) — cuts ${redSustain[0].name}'s healing by 50%.`;
  }

  // Bush Ambush First-Strike Bonus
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

  // Standing Turret Support
  let turretSupportSide: TeamSide | null = null;
  const nearbyTurret = snapshot.turrets.find(
    (tr) => tr.standing && Math.hypot(tr.x - center.x, tr.y - center.y) <= 160
  );
  if (nearbyTurret) {
    turretSupportSide = nearbyTurret.side;
    const turretBonus = mins < 7 ? 78 : 52;
    if (nearbyTurret.side === 'blue') bluePower += turretBonus;
    else redPower += turretBonus;
  }

  // Logistic fight win probability
  let blueWinPct = 50;
  if (blueParticipants.length === 0 && redParticipants.length > 0) {
    blueWinPct = 6;
  } else if (redParticipants.length === 0 && blueParticipants.length > 0) {
    blueWinPct = 94;
  } else if (bluePower + redPower > 0) {
    const ratioDiff = (bluePower - redPower) / Math.max(180, (bluePower + redPower) * 0.5);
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

  // Priority target & TTK calculation
  const enemyParticipants = allySide === 'blue' ? redParticipants : blueParticipants;
  const allyParticipants = allySide === 'blue' ? blueParticipants : redParticipants;
  const priorityCandidate =
    enemyParticipants.find((p) => p.lane === 'Gold') ??
    enemyParticipants.find((p) => p.lane === 'Mid') ??
    enemyParticipants.find((p) => p.lane === 'Jungle') ??
    enemyParticipants[0] ??
    null;

  const allyBurstSum = allyParticipants.reduce(
    (s, p) => s + ((p.hero?.attributes.burst ?? 65) + p.itemsCompleted * 10),
    0
  );
  const targetTankiness = priorityCandidate
    ? (priorityCandidate.hero?.attributes.frontline ?? 42) + priorityCandidate.level * 4.5
    : 65;

  const estimatedTtkSec = Number(
    clamp(
      (targetTankiness * 4.8) / Math.max(90, allyBurstSum * 0.72),
      1.6,
      8.5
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

  // Retribution Smite Duel (when near Turtle or Lord pit!)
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
    // Authentic MLBB Retribution true damage formula: 520 + 80 * Level
    const blueRetriDmg = 520 + 80 * bLv;
    const redRetriDmg = 520 + 80 * rLv;
    const bSecureBonus =
      blueJgl?.hero && (OBJECTIVE_SECURE_IDS.has(blueJgl.hero.id) || blueJgl.hero.tags.includes('Objective-Secure'))
        ? 8
        : 0;
    const rSecureBonus =
      redJgl?.hero && (OBJECTIVE_SECURE_IDS.has(redJgl.hero.id) || redJgl.hero.tags.includes('Objective-Secure'))
        ? 8
        : 0;
    const bPresent = blueParticipants.some((p) => p.lane === 'Jungle');
    const rPresent = redParticipants.some((p) => p.lane === 'Jungle');

    let blueSmiteWinPct = clamp(
      Math.round(50 + (bLv - rLv) * 9 + (bSecureBonus - rSecureBonus) + (blueWinPct - 50) * 0.25),
      12,
      88
    );
    if (bPresent && !rPresent) blueSmiteWinPct = 92;
    else if (!bPresent && rPresent) blueSmiteWinPct = 8;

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

  // Key Battle Spell Swing description
  let keySpellSwing = 'Standard cooldown trade — save Flicker for backline reposition.';
  if (blueHasFlickerEngage && redHasPurify) {
    keySpellSwing = 'Blue Flicker-engage vs Red Purify — bait enemy Purify before committing full wombo.';
  } else if (redHasFlickerEngage && blueHasPurify) {
    keySpellSwing = 'Blue Purify counters Red Flicker-engage — hold Purify strictly for primary hard CC.';
  } else if (blueHasFlickerEngage && !redHasPurify) {
    keySpellSwing = 'Blue holds unanswered Flicker Hard-Engage — Red carries have no Purify escape!';
  } else if (redHasFlickerEngage && !blueHasPurify) {
    keySpellSwing = 'Danger: Red holds Flicker Hard-Engage with no allied Purify — spread formation!';
  } else if (
    allyParticipants.some((p) => p.battleSpell === 'Vengeance') ||
    enemyParticipants.some((p) => p.battleSpell === 'Vengeance')
  ) {
    keySpellSwing = 'Vengeance active on frontline — avoid dumping sustained Marksman DPS during reflect window.';
  }

  const allyWinPct = allySide === 'blue' ? blueWinPct : redWinPct;
  const allyCount = allyParticipants.length;
  const enemyCount = enemyParticipants.length;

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

  const locationLabel = describeMapPoint(center, mapVariant);
  const tacticalBreakdown =
    call === 'ENGAGE'
      ? `Favorable ${allyCount}v${enemyCount} at ${locationLabel}. Focus ${
          priorityTarget ? `${priorityTarget.name} (${priorityTarget.ttkSec}s TTK)` : 'enemy backline'
        }${ambushBonusSide === allySide ? ' using Fog-of-War First-Strike burst' : ''}.`
      : call === 'CONTEST'
        ? `Close ${allyCount}v${enemyCount} skirmish at ${locationLabel}. Wait for late reinforcements (${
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
  };
}
