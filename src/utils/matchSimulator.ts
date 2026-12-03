import type {
  CreepCampState,
  EnemyMentality,
  ExperimentalFeedback,
  Lane,
  MapCoordinate,
  MapHeroPlacement,
  MapVariantId,
  MinionDot,
  SimHeroState,
  SimulationSnapshot,
  StrategyEventFrame,
  StrategyEventId,
  TeamSide,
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
    description: 'Realistic high-ELO behavior: collapses on spotted overextensions, contests Turtle/Lord, and defends turrets.',
  },
  {
    id: 'aggressive',
    label: 'Aggressive / Pick-Off Hunters',
    shortLabel: 'Aggressive',
    description: 'High kill-hunger: immediately collapses 3–4 heroes whenever your hero is spotted out of position.',
  },
  {
    id: 'objective',
    label: 'Pro Macro / Objective-First',
    shortLabel: 'Objective Pro',
    description: 'Disciplined MPL mentality: refuses bait chases and trades opposite-side Turtle, Lord, or Towers immediately.',
  },
  {
    id: 'defensive',
    label: 'Defensive / Scaling Hold',
    shortLabel: 'Defensive Scale',
    description: 'Risk-averse: hugs turrets, retreats if outnumbered, and only punishes deep dives near base/towers.',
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
  clearWindowSec: number; // approx seconds camp stays dead per cycle during active farming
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

// Bush polygons / centers for stealth detection (expanded on Dangerous Grass!)
const STANDARD_BUSHES: { x: number; y: number; r: number }[] = [
  { x: 420, y: 310, r: 42 },
  { x: 580, y: 690, r: 42 },
  { x: 410, y: 485, r: 36 },
  { x: 590, y: 515, r: 36 },
  { x: 170, y: 270, r: 38 },
  { x: 830, y: 730, r: 38 },
  { x: 290, y: 155, r: 36 },
  { x: 710, y: 845, r: 36 },
  { x: 695, y: 545, r: 40 },
  { x: 305, y: 455, r: 40 },
];

const DANGEROUS_GRASS_EXTRA: { x: number; y: number; r: number }[] = [
  { x: 430, y: 480, r: 58 },
  { x: 570, y: 520, r: 58 },
  { x: 385, y: 395, r: 52 },
  { x: 625, y: 595, r: 56 },
  { x: 290, y: 650, r: 46 },
  { x: 710, y: 350, r: 46 },
];

const BLUE_TURRET_COORDS: MapCoordinate[] = [
  { x: 115, y: 330 },
  { x: 115, y: 520 },
  { x: 115, y: 700 },
  { x: 385, y: 615 },
  { x: 290, y: 710 },
  { x: 210, y: 790 },
  { x: 670, y: 885 },
  { x: 480, y: 885 },
  { x: 300, y: 885 },
  { x: 108, y: 895 },
];

const RED_TURRET_COORDS: MapCoordinate[] = [
  { x: 330, y: 115 },
  { x: 520, y: 115 },
  { x: 700, y: 115 },
  { x: 615, y: 385 },
  { x: 710, y: 290 },
  { x: 790, y: 210 },
  { x: 885, y: 670 },
  { x: 885, y: 480 },
  { x: 885, y: 300 },
  { x: 892, y: 105 },
];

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
  // Interpret plain small numbers (<=18) as minutes, larger numbers as seconds
  return clamp(num <= 18 ? num * 60 : num, 0, MAX_MATCH_TIME_SEC);
}

export function getEventWindowForTime(timeSec: number) {
  const t = clamp(timeSec, 0, MAX_MATCH_TIME_SEC);
  for (let i = EVENT_TIME_WINDOWS.length - 1; i >= 0; i--) {
    if (t >= EVENT_TIME_WINDOWS[i].startSec) return EVENT_TIME_WINDOWS[i];
  }
  return EVENT_TIME_WINDOWS[0];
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
  // Smooth easeInOutCubic curve for organic hero rotation pacing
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

/**
 * Generates moving minion wave positions along Top (EXP), Mid, and Bot (Gold) lanes
 * based on MLBB's 30-second wave spawn cadence.
 */
function computeMinionWaves(timeSec: number): MinionDot[] {
  if (timeSec < 8) return [];
  const dots: MinionDot[] = [];
  const waveProgress = ((timeSec - 8) % 30) / 30; // 0 (at base) -> 1 (at mid clash point)

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const march = Math.min(1, waveProgress * 1.15);

  const offsets = [-0.04, 0, 0.04];

  for (const [idx, off] of offsets.entries()) {
    const t = clamp(march + off, 0.04, 0.98);
    // Mid lane (Blue base 160,840 -> clash 500,500 <- Red base 840,160)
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

    // Top / EXP lane (Blue 115,780 -> corner 115,115 -> clash 240,115; Red 780,115 -> clash 275,115)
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

    // Bot / Gold lane (Blue 220,885 -> clash 735,885; Red 885,220 -> corner 885,885 -> clash 765,885)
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

/**
 * Computes realistic MLBB Gold, EXP, Level (1-15), and Core Items completed for a hero
 * at timestamp `timeSec`, factoring in role income curves, map variant bonuses,
 * draft advantage, and experimental positioning deltas.
 */
function computeHeroEconomy(params: {
  lane: Lane;
  timeSec: number;
  sideAdvantage: number; // -1 to +1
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
  // Realistic Mythical Glory GPM & EPM curves per role
  const baseRates: Record<Lane, { gpm: number; epm: number }> = {
    Gold: { gpm: 760, epm: 685 },
    Jungle: { gpm: 735, epm: 725 },
    Mid: { gpm: 635, epm: 675 },
    EXP: { gpm: 640, epm: 745 },
    Roam: { gpm: 475, epm: 560 },
  };

  let { gpm, epm } = baseRates[lane];

  // Early lane siege bonuses (0-5 mins): Gold lane gets +Gold, EXP lane gets +EXP
  if (mins <= 5) {
    if (lane === 'Gold') gpm += mapVariant === 'healing_turtle' ? 95 : 60; // Golden Turret bonus
    if (lane === 'EXP') epm += 95;
  }

  // Minions & camps scale EXP/Gold slightly in mid-to-late game in MLBB
  const lateScaleMult = mins > 5 ? 1 + Math.min(0.28, (mins - 5) * 0.025) : 1;
  const advMult = 1 + sideAdvantage * 0.085;
  const effectiveGpm = Math.max(260, gpm * advMult * lateScaleMult + extraGoldPerMin);
  const effectiveEpm = Math.max(260, epm * advMult * lateScaleMult + extraExpPerMin);

  const gold = Math.round(300 + effectiveGpm * mins);
  const exp = Math.round(effectiveEpm * mins);

  // Calibrated MLBB cumulative EXP milestones (Lv.4 ~ 1:45-2:00, Lv.15 ~ 13:00-14:30)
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

  // Approximate finished Tier-3 items (Boots ~710g + ~2050g per core item)
  const itemsCompleted = clamp(
    gold < 750 ? 0 : Math.min(6, 1 + Math.floor((gold - 750) / 2050)),
    0,
    6
  );

  return { gold, exp, level, expToNextPct, itemsCompleted };
}

function isPointInBush(pt: MapCoordinate, mapVariant: MapVariantId): boolean {
  const bushes =
    mapVariant === 'dangerous_grass'
      ? [...STANDARD_BUSHES, ...DANGEROUS_GRASS_EXTRA]
      : STANDARD_BUSHES;
  return bushes.some((b) => Math.hypot(pt.x - b.x, pt.y - b.y) <= b.r);
}

/**
 * Full Continuous-Time Match Simulation + Sight-Range & Mentality AI Engine.
 * Smoothly animates all 10 heroes, 18 creeps, 3-lane minion waves, Gold/EXP economy,
 * and recalculates probabilistic enemy/ally reactions when the user drags their hero!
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

  const blueAdvantage = (blueWinProb - 50) / 50; // -1..+1
  const enemySide: TeamSide = allySide === 'blue' ? 'red' : 'blue';

  // 1. Base smoothly-interpolated positions for all 10 heroes
  const baseHeroes: SimHeroState[] = activeFrame.placements.map((p) => {
    const key = `${p.side}-${p.lane}`;
    const isDragged = Boolean(draggedHeroKey && draggedPos && draggedHeroKey === key);
    const interp = interpolatePlacement(p, progress);
    const pos = isDragged && draggedPos ? draggedPos : interp;

    // Sight radius: standard MLBB hero vision (~175 units on 1000px map), extended for Novaria/Selena/YSS
    const bonusVision =
      p.hero && ['novaria', 'selena', 'yi_sun_shin', 'popol_and_kupa'].includes(p.hero.id)
        ? 35
        : 0;
    const sightRadius = 170 + bonusVision;

    const econ = computeHeroEconomy({
      lane: p.lane,
      timeSec: t,
      sideAdvantage: p.side === 'blue' ? blueAdvantage : -blueAdvantage,
      mapVariant,
    });

    return {
      key,
      side: p.side,
      lane: p.lane,
      hero: p.hero,
      isUserHero: p.isUserHero,
      isDragged,
      x: pos.x,
      y: pos.y,
      from: p.from,
      to: isDragged && draggedPos ? draggedPos : p.to,
      waypoint: isDragged ? undefined : p.waypoint,
      level: econ.level,
      gold: econ.gold,
      exp: econ.exp,
      expToNextPct: econ.expToNextPct,
      itemsCompleted: econ.itemsCompleted,
      sightRadius,
      actionLabel: isDragged ? 'Experimental Position' : p.actionLabel,
      roleOrder: p.roleOrder,
    };
  });

  // 2. Experimental Drag Sight-Range & Mentality AI Simulation
  const subject =
    (draggedHeroKey ? baseHeroes.find((h) => h.key === draggedHeroKey) : null) ??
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
      'Drag your gold-ringed hero circle anywhere on the map to test alternative rotations, bush ambushes, or split-push plays.',
    reactiveAgents: [],
  };

  if (subject && draggedHeroKey && draggedPos) {
    const subjectPos = { x: subject.x, y: subject.y };
    const inBush = isPointInBush(subjectPos, mapVariant);
    const enemyTurrets =
      subject.side === 'blue' ? RED_TURRET_COORDS : BLUE_TURRET_COORDS;

    const spottedBy: string[] = [];

    // Check vision against Enemy Heroes
    for (const other of baseHeroes) {
      if (other.side === subject.side) continue;
      const dist = Math.hypot(other.x - subject.x, other.y - subject.y);
      // If subject is inside a bush, enemy must enter close proximity (bush check ~68u) OR use vision hero
      const effectiveSight = inBush
        ? other.hero && ['novaria', 'selena', 'yi_sun_shin', 'rafaela', 'aldous'].includes(other.hero.id)
          ? 145
          : 68
        : other.sightRadius;

      if (dist <= effectiveSight) {
        spottedBy.push(other.hero ? other.hero.name : `Enemy ${other.lane}`);
      }
    }

    // Check vision against Enemy Turrets
    if (enemyTurrets.some((tr) => Math.hypot(tr.x - subject.x, tr.y - subject.y) <= 135)) {
      spottedBy.push('Enemy Turret');
    }

    // Check vision against Enemy Minion Waves (unless hiding in bush!)
    if (
      !inBush &&
      minions.some(
        (m) =>
          m.side !== subject.side &&
          Math.hypot(m.x - subject.x, m.y - subject.y) <= 105
      )
    ) {
      spottedBy.push('Enemy Minion Wave');
    }

    // Check Revealing Wisps on Healing Turtle map
    if (
      mapVariant === 'healing_turtle' &&
      (Math.hypot(subject.x - 440, subject.y - 440) <= 75 ||
        Math.hypot(subject.x - 560, subject.y - 560) <= 75)
    ) {
      spottedBy.push('Revealing Wisp');
    }

    const isSpotted = spottedBy.length > 0;

    // Proximity to allies (safety backup) & enemies (gank threat)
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

    // Mentality aggressiveness multiplier
    const mentalityAggro: Record<EnemyMentality, number> = {
      aggressive: 1.32,
      balanced: 1.0,
      objective: 0.78,
      defensive: 0.62,
    };
    const aggro = mentalityAggro[enemyMentality];

    // Check proximity to active Turtle / Lord / Camps for economy & objective swing
    const nearAliveCreep = creeps.find(
      (c) => c.alive && Math.hypot(c.x - subject.x, c.y - subject.y) <= 115
    );
    const nearMinionWave = minions.some(
      (m) => m.side !== subject.side && Math.hypot(m.x - subject.x, m.y - subject.y) <= 125
    );
    const nearEnemyTower = enemyTurrets.some(
      (tr) => Math.hypot(tr.x - subject.x, tr.y - subject.y) <= 165
    );
    const nearObjective = creeps.find(
      (c) =>
        (c.kind === 'turtle' || c.kind === 'lord') &&
        c.alive &&
        Math.hypot(c.x - subject.x, c.y - subject.y) <= 155
    );

    // Compute dynamic Gold/EXP rate deltas from experimental positioning!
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
    if (!nearAliveCreep && !nearMinionWave && inBush) {
      // Waiting in ambush bush trades minor farm for pick-off chance
      goldRateDelta -= 65;
      expRateDelta -= 45;
    }

    // Recompute subject's economy with experimental rate delta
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

    // Reactive AI movement & probability calculation for Enemy & Ally agents!
    const reactiveAgents: ExperimentalFeedback['reactiveAgents'] = [];

    for (const agent of baseHeroes) {
      if (agent.key === subject.key) continue;
      const dist = Math.hypot(agent.x - subject.x, agent.y - subject.y);

      if (agent.side !== subject.side) {
        // ENEMY REACTION (depends strictly on whether subject IS SPOTTED + enemy mentality + distance!)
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

          // Redirect enemy arrow toward/away from user to visually depict reactive mentality!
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
          // Subject is hidden in fog/bush! Enemy does NOT know exact location -> only cautious bush check on Aggressive/Balanced!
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
        // ALLY REACTION (backup, peel, or cross-map trade!)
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

    // Aggregate tactical probabilities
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

    const ambushOpportunityPct = !isSpotted && inBush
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
      tacticalVerdict = `Strong Fog-of-War Ambush! You are unseen in bush (${ambushOpportunityPct}% First-Strike edge) with only ${gankRiskPct}% gank risk.`;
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

  void enemySide;

  return {
    timeSec: t,
    activeEventId: win.id,
    activeFrame,
    creeps,
    minions,
    heroes: baseHeroes,
    blueTotalGold,
    redTotalGold,
    blueTotalExp,
    redTotalExp,
    feedback,
  };
}
