import type {
  DraftSlot,
  Hero,
  HistoricalStrategyId,
  HistoricalStrategyTemplate,
  Lane,
  MapHeroPlacement,
  MapVariantId,
  MapZoneCallout,
  StrategyEventFrame,
  StrategyEventId,
  TeamSide,
  TurretStance,
} from '../types/draft';
import { LANES } from '../data/metaLoader';
import { clamp } from './draftCalculator';

export interface MapVariantInfo {
  id: MapVariantId;
  name: string;
  shortName: string;
  seasonTag: string;
  accent: string;
  mechanic: string;
  draftEdge: string;
}

export const MAP_VARIANTS: MapVariantInfo[] = [
  {
    id: 'healing_turtle',
    name: 'Healing Turtle & Golden Turrets',
    shortName: 'Healing Turtle',
    seasonTag: 'Season 42 Latest',
    accent: '#10B981',
    mechanic:
      'Slaying the Healing Turtle triggers a team-wide HP recovery + shield surge; Golden Turrets grant bonus plating gold before 5:00 while Revealing Wisps expose river flanks.',
    draftEdge:
      'Rewards early skirmishers, AoE teamfighters & Anti-Heal (Dominance Ice / Glowing Wand) to win extended Healing Turtle brawls.',
  },
  {
    id: 'dangerous_grass',
    name: 'Dangerous Grass',
    shortName: 'Dangerous Grass',
    seasonTag: 'Project NEXT Map',
    accent: '#22C55E',
    mechanic:
      'Expanded dense bushes wrap around Mid Lane, Inner Turrets, Buffs, and the Lord Pit — creating deadly fog-of-war ambush corridors.',
    draftEdge:
      'Heavily buffs burst assassins, bush-trap mages & vision-check roamers (Novaria, Selena, Hilda, Saber, Eudora, Kadita).',
  },
  {
    id: 'broken_walls',
    name: 'Broken Walls',
    shortName: 'Broken Walls',
    seasonTag: 'Project NEXT Map',
    accent: '#F59E0B',
    mechanic:
      'Structural breaches open shortcut lanes through Jungle buff walls and behind the Turtle/Lord pits for surprise rear engages and quick escapes.',
    draftEdge:
      'Boosts mobile junglers, invade tanks, and flanking engagers who can sneak into objective pits without crossing main river chokes.',
  },
  {
    id: 'flying_cloud',
    name: 'Flying Cloud',
    shortName: 'Flying Cloud',
    seasonTag: 'Upgraded High-Ground',
    accent: '#38BDF8',
    mechanic:
      'Magical launch platform outside Base gives respawned heroes a 5-second high-ground glide to rapidly defend turrets or rejoin Mid/Lord fights.',
    draftEdge:
      'Strengthens late-game scaling hypercarries and high-ground defenders; attacking teams must sync all 3 waves before sieging Inhibitor turrets.',
  },
  {
    id: 'expanding_rivers',
    name: 'Expanding Rivers',
    shortName: 'Expanding Rivers',
    seasonTag: 'Project NEXT Map',
    accent: '#00E5FF',
    mechanic:
      'Surging widened river currents grant high bonus movement speed along the diagonal river, supercharging 4-man rotations.',
    draftEdge:
      'Elevates immobile burst mages & tank roamers by letting them rotate between EXP and Gold lanes in seconds to snowball kills.',
  },
];

export const STRATEGY_EVENTS_META: {
  id: StrategyEventId;
  timeRange: string;
  shortLabel: string;
  title: string;
}[] = [
  { id: 'opening_spawns', timeRange: '0:00 – 1:30', shortLabel: '0:00 Spawns', title: 'Opening Spawns, Buffs & Litho / Invade' },
  { id: 'first_turtle', timeRange: '1:30 – 2:30', shortLabel: '2:00 Turtle', title: 'First Turtle Fight & River Skirmish' },
  { id: 'gold_plates', timeRange: '2:30 – 5:00', shortLabel: '3:30 Plates', title: 'Gold Turret Plates & Mid Rotation Tempo' },
  { id: 'turret_midgame', timeRange: '5:00 – 8:00', shortLabel: '6:00 Turrets', title: 'Mid-Game Turret Push / Defense Formation' },
  { id: 'first_lord', timeRange: '8:00 – 12:00', shortLabel: '8:00 Lord', title: 'First Lord Clash & Vision Trap' },
  { id: 'enhanced_lord', timeRange: '12:00 – 15:00', shortLabel: '12:00 Siege', title: 'Enhanced Lord Siege / High-Ground Hold' },
  { id: 'evolved_lord', timeRange: '15:00 – 18:00+', shortLabel: '16:00 Endgame', title: 'Evolved Lord Decider & Base Closeout' },
];

const STRATEGY_DEFINITIONS: Omit<HistoricalStrategyTemplate, 'fitScore' | 'fitReasons'>[] = [
  {
    id: 'ube_sustain',
    name: 'UBE Sustain Deathball',
    proOrigin: 'Blacklist International (M3 World Champions)',
    eraTag: '5-Man Group & Heal',
    summary:
      'Move as a tight 5-man unit around a durable Tank Jungler/Frontline and Support peel, taking every Turtle and Lord through superior HP sustain and counter-engage.',
    winCondition:
      'Group tightly at 2:00 Turtle and 8:00 Lord; outlast enemy burst with heals/shields and steamroll Mid turrets with unbroken momentum.',
    keyWeakness:
      'Vulnerable to heavy AoE wombocombo (Luo Yi, Atlas) and early Anti-Heal (Baxia, Dominance Ice) if caught clumped in chokes.',
    preferredMaps: ['healing_turtle', 'expanding_rivers'],
  },
  {
    id: 'one_three_one',
    name: '1-3-1 Mid-Priority River Stranglehold',
    proOrigin: 'ONIC Esports / MPL Classic Tempo',
    eraTag: 'Mid Trio Control',
    summary:
      'Mid, Roam, and Jungle permanently own Mid-lane wave priority and river bushes, collapsing 4v1 onto sidelane turrets while sidelaners stretch the map.',
    winCondition:
      'Strip Mid Outer Turret before 6:00 to open the entire enemy jungle, choke buffs, and convert every Turtle into outer towers.',
    keyWeakness:
      'Falls behind if Mid loses wave-clear speed early or enemy sidelaner wins 1v1 solo kills uncontested.',
    preferredMaps: ['expanding_rivers', 'healing_turtle', 'broken_walls'],
  },
  {
    id: 'dive_pickoff',
    name: 'Bush Ambush & Backline Dive Pick-Off',
    proOrigin: 'ECHO (M4) / Team Liquid ID',
    eraTag: 'Flank & Burst',
    summary:
      'Establish deep bush vision traps along river crossings, assassinating enemy carries 15 seconds before Turtle/Lord spawns so objectives become uncontested 5v4s.',
    winCondition:
      'Never fight fair 5v5 front-to-back — hunt isolated carries rotating through Mid/River bushes and snowball Sky Piercer / gold leads.',
    keyWeakness:
      'Struggles against grouped tanky deathballs (UBE) or Purify/Diggie comps that survive the initial burst window.',
    preferredMaps: ['dangerous_grass', 'broken_walls'],
  },
  {
    id: 'split_four_one',
    name: '4-1 Split-Push & Cross-Map Macro',
    proOrigin: 'Falcons AP.Bren (M5 World Champions)',
    eraTag: 'Cross-Map Trade',
    summary:
      'Send your mobile duelist/splitter to pressure the lane opposite the active objective, forcing enemies to either lose Inhibitor turrets or fight 4v3 at Lord.',
    winCondition:
      'Sync opposite-side minion waves 25 seconds before Lord; force enemy split rotations and punish whichever side is outnumbered.',
    keyWeakness:
      'Requires disciplined 4-man disengagement — if the 4-man group gets hard-engaged and wiped 4v5, the split push collapses.',
    preferredMaps: ['broken_walls', 'expanding_rivers'],
  },
  {
    id: 'lv1_invade',
    name: 'Lv.1 Buff Invade & Tempo Snowball',
    proOrigin: 'MPL Aggressive Jungle-Disrupt Meta',
    eraTag: '0:30 Invade',
    summary:
      'Invade enemy Purple/Orange Buff at 0:30 with strong Lv.1 Roam/Mid/EXP brawlers to delay enemy Jungler Level 4 past the 2:00 Turtle spawn.',
    winCondition:
      'Delay enemy Retribution timing, win the first 2 Turtles uncontested, and end the game before 12:00 while ahead 6k+ gold.',
    keyWeakness:
      'High risk if enemy lanes collapse cleanly at Lv.1 or your lineup lacks late-game scaling past 14 minutes.',
    preferredMaps: ['broken_walls', 'dangerous_grass', 'healing_turtle'],
  },
  {
    id: 'highground_scale',
    name: 'High-Ground Defense & Late-Game Hypercarry',
    proOrigin: 'Comeback Scaling / M-Series Late Meta',
    eraTag: '12+ Min Spike',
    summary:
      'Concede risky early Turtles in exchange for safe Gold plates, clear waves cleanly under Inner/Inhibitor turrets, and wipe enemies in one decisive 15-min Evolved Lord fight.',
    winCondition:
      'Keep your hypercarry deathless to 3 core items, use high-ground turret range + defensive actives to punish over-eager dives, then counter-push Mid to win.',
    keyWeakness:
      'If enemy strips all 3 outer turrets before 6:00 and freezes waves cleanly, your hypercarry runs out of safe jungle farm.',
    preferredMaps: ['flying_cloud', 'healing_turtle'],
  },
];

/**
 * Evaluates all 6 Historical Pro MLBB Strategies for a drafted lineup & active Map Variant,
 * ranking the best-fitting strategy first with concrete reasons.
 */
export function evaluateHistoricalStrategies(
  slots: DraftSlot[],
  heroMap: Map<string, Hero>,
  mapVariant: MapVariantId
): HistoricalStrategyTemplate[] {
  const heroes = slots
    .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
    .filter((h): h is Hero => h !== null);

  const countTag = (tag: Hero['tags'][number]) =>
    heroes.filter((h) => h.tags.includes(tag)).length;
  const avg = (fn: (h: Hero) => number) =>
    heroes.length > 0
      ? heroes.reduce((sum, h) => sum + fn(h), 0) / heroes.length
      : 65;

  const avgEarly = avg((h) => h.powerSpikes.early);
  const avgMid = avg((h) => h.powerSpikes.mid);
  const avgLate = avg((h) => h.powerSpikes.late);
  const avgFront = avg((h) => h.attributes.frontline);
  const avgSustain = avg((h) => h.attributes.sustain);
  const avgMob = avg((h) => h.attributes.mobility);
  const avgBurst = avg((h) => h.attributes.burst);
  const avgObj = avg((h) => h.attributes.objective);

  return STRATEGY_DEFINITIONS.map((def) => {
    let score = 58;
    const reasons: string[] = [];

    if (def.preferredMaps.includes(mapVariant)) {
      score += 8;
      const mapName = MAP_VARIANTS.find((m) => m.id === mapVariant)?.shortName;
      reasons.push(`Strong on ${mapName} map`);
    }

    if (heroes.length >= 2) {
      switch (def.id) {
        case 'ube_sustain': {
          const sustainCnt = countTag('Healer') + countTag('Shield-Sustain');
          score += sustainCnt * 9 + (avgFront - 55) * 0.45 + (avgSustain - 55) * 0.45;
          if (countTag('Healer') >= 1) reasons.push('Healer/Support peel enables 5-man deathball');
          if (avgFront >= 62) reasons.push('High frontline durability wins extended brawls');
          break;
        }
        case 'one_three_one': {
          score += (avgMid - 75) * 0.6 + (avgEarly - 70) * 0.4 + countTag('Poke-Zone') * 7 + countTag('Wombo-Combo') * 5;
          if (avgMid >= 84) reasons.push('Dominant mid-game wave & river trio');
          if (countTag('Poke-Zone') >= 1) reasons.push('Strong Mid wave-clear unlocks first rotation');
          break;
        }
        case 'dive_pickoff': {
          score += countTag('Pick-Off') * 8 + countTag('Backline-Dive') * 8 + (avgBurst - 68) * 0.55 + (avgMob - 60) * 0.35;
          if (countTag('Backline-Dive') >= 2) reasons.push('Multiple dive threats isolate carries');
          if (avgBurst >= 74) reasons.push('High burst deletes targets before teamfight starts');
          break;
        }
        case 'split_four_one': {
          score += countTag('Split-Push') * 12 + countTag('Global-Macro') * 10 + (avgMob - 60) * 0.45 + (avgObj - 65) * 0.4;
          if (countTag('Split-Push') >= 1) reasons.push('Dedicated sidelane splitter forces cross-map trades');
          if (countTag('Global-Macro') >= 1) reasons.push('Global macro creates instant numbers edges');
          break;
        }
        case 'lv1_invade': {
          score += (avgEarly - 72) * 1.15 + countTag('Hard-Engage') * 5 + countTag('Anti-Heal') * 6;
          if (avgEarly >= 82) reasons.push(`Explosive early curve (${Math.round(avgEarly)}/100) wins Lv.1–4`);
          if (heroes.some((h) => ['hilda', 'khaleed', 'baxia', 'hylos', 'jawhead', 'suyou', 'fanny', 'kalea', 'lukas'].includes(h.id))) {
            score += 10;
            reasons.push('Features elite Lv.1 invade specialists');
          }
          break;
        }
        case 'highground_scale': {
          score += (avgLate - 74) * 1.15 + countTag('Hypercarry') * 9 + countTag('Poke-Zone') * 6 + countTag('Cleanse') * 6;
          if (avgLate >= 82) reasons.push(`Superior late-game scaling (${Math.round(avgLate)}/100)`);
          if (countTag('Hypercarry') >= 1) reasons.push('Late hypercarry wins 15+ min high-ground fights');
          break;
        }
      }
    }

    if (reasons.length === 0) {
      reasons.push('Adaptable macro blueprint for balanced drafts');
    }

    return {
      ...def,
      fitScore: clamp(Math.round(score), 28, 98),
      fitReasons: reasons.slice(0, 3),
    };
  }).sort((a, b) => b.fitScore - a.fitScore);
}

interface CoordPair {
  from: { x: number; y: number };
  to: { x: number; y: number };
  waypoint?: { x: number; y: number };
  actionLabel: string;
  roleOrder: string;
}

/**
 * Generates timed SVG map placements, curved rotation arrows, objective/danger zones,
 * enemy predicted counter-moves, and map-variant guidance for every event in the match.
 */
export function generateStrategyTimeline(params: {
  allySide: TeamSide;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  heroMap: Map<string, Hero>;
  userSlotIndex: number | null;
  strategyId: HistoricalStrategyId;
  enemyStrategyId: HistoricalStrategyId;
  mapVariant: MapVariantId;
  turretStance: TurretStance;
}): StrategyEventFrame[] {
  const {
    allySide,
    blueSlots,
    redSlots,
    heroMap,
    userSlotIndex,
    strategyId,
    enemyStrategyId,
    mapVariant,
    turretStance,
  } = params;

  const getHeroByLane = (slots: DraftSlot[], lane: Lane): { hero: Hero | null; slotIdx: number } => {
    const slot = slots.find((s) => s.lane === lane);
    if (!slot) return { hero: null, slotIdx: -1 };
    return {
      hero: slot.heroId ? heroMap.get(slot.heroId) ?? null : null,
      slotIdx: slot.slotIndex,
    };
  };

  // Reflect across the diagonal River (x = y) for Red Side so Blue & Red ALWAYS stay in their true matching lanes!
  // Proof:
  //   Blue Base (115, 885) <-> Red Base (885, 115)
  //   Blue EXP (Top-Left, x=74) <-> Red EXP (Top-Left, y=74)  -> BOTH EXP Laners meet Top-Left!
  //   Blue Mid (center-SW) <-> Red Mid (center-NE)            -> BOTH Mid Laners meet Mid Bridge!
  //   Blue Gold (Bot-Right, y=926) <-> Red Gold (Bot-Right, x=926) -> BOTH Gold Laners meet Bot-Right!
  //   Turtle Basin (Top-Left) & Lord Basin (Bot-Right) keep BOTH teams converging on the exact same pit!
  // (Previously using 1000-x, 1000-y performed 180° rotation, which erroneously swapped Red EXP <-> Gold!)
  const orientSide = (pt: { x: number; y: number }, side: TeamSide) =>
    side === 'blue' ? pt : { x: pt.y, y: pt.x };

  const enemySide: TeamSide = allySide === 'blue' ? 'red' : 'blue';
  const mapInfo = MAP_VARIANTS.find((m) => m.id === mapVariant)!;

  // Helper to construct placements for Blue & Red sides for an event.
  // Both allyMap and enemyMap are authored in canonical Blue-perspective (y > x = own side of river,
  // EXP = Top-Left, Gold = Bottom-Right, Mid = Center), and orientSide mirrors Red cleanly across x = y.
  const buildPlacements = (
    allyMap: Record<Lane, CoordPair>,
    enemyMap: Record<Lane, CoordPair>
  ): MapHeroPlacement[] => {
    const out: MapHeroPlacement[] = [];
    for (const side of ['blue', 'red'] as TeamSide[]) {
      const slots = side === 'blue' ? blueSlots : redSlots;
      const isAlly = side === allySide;
      const coords = isAlly ? allyMap : enemyMap;

      for (const lane of LANES) {
        const { hero, slotIdx } = getHeroByLane(slots, lane);
        const c = coords[lane];
        out.push({
          side,
          lane,
          hero,
          isUserHero: isAlly && userSlotIndex !== null && slotIdx === userSlotIndex,
          from: orientSide(c.from, side),
          to: orientSide(c.to, side),
          waypoint: c.waypoint ? orientSide(c.waypoint, side) : undefined,
          actionLabel: c.actionLabel,
          roleOrder: c.roleOrder,
        });
      }
    }
    return out;
  };

  const mapNoteForEvent = (eventId: StrategyEventId): string => {
    if (mapVariant === 'healing_turtle') {
      if (eventId === 'first_turtle') {
        return 'Healing Turtle Map: Slaying this 2:00 Turtle heals & shields your whole squad — commit Anti-Heal early and stay grouped inside the pit zone!';
      }
      if (eventId === 'gold_plates') {
        return 'Golden Turrets active before 5:00 — prioritize Gold Lane plate gold after winning the 2:00 Turtle skirmish.';
      }
      return 'Healing Turtle & Revealing Wisps: Trigger river wisps before pulling Lord to expose hidden enemy flanks.';
    }
    if (mapVariant === 'dangerous_grass') {
      return 'Dangerous Grass active: NEVER face-check Mid/River bushes on carries — let Tank/Roam or long-range poke scout expanded grass first.';
    }
    if (mapVariant === 'broken_walls') {
      return 'Broken Walls active: Use breached Jungle wall shortcuts to sneak behind the objective pit or invade enemy buffs at unexpected angles.';
    }
    if (mapVariant === 'flying_cloud') {
      return 'Flying Cloud active: Respawning defenders can glide rapidly out of Base — sync all 3 waves on Offense or use the cloud to catch dives on Defense.';
    }
    return 'Expanding Rivers active: Ride the surging river speed stream to collapse 4-man onto sidelanes 3–4 seconds faster than normal.';
  };

  // Construct all 7 timed match events dynamically conditioned on Strategy, Enemy Strategy, Turret Stance, & Map Variant!
  // All allyMap and enemyMap entries are written in canonical Blue-side perspective (y > x = own side of river;
  // EXP = Top-Left; Mid = Center Bridge; Gold = Bottom-Right). orientSide mirrors Red cleanly across x = y
  // so Blue EXP & Red EXP ALWAYS lane Top-Left and Blue Gold & Red Gold ALWAYS lane Bottom-Right!
  const frames: StrategyEventFrame[] = [
    // 1. 0:00 - 1:30 Opening Spawns & Litho / Invade
    (() => {
      const isInvade = strategyId === 'lv1_invade';
      const enemyInvades = enemyStrategyId === 'lv1_invade';

      const allyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: { x: 74, y: 505 },
          to: isInvade ? { x: 245, y: 125 } : { x: 108, y: 180 },
          waypoint: { x: 78, y: 295 },
          actionLabel: isInvade ? 'Cut Wave & Pinch' : 'Fast Lv.2 Wave',
          roleOrder: isInvade
            ? 'Clear wave 1 fast and pinch enemy top jungle entrance to trap their Jungler.'
            : 'Take EXP lane brush control, hit Level 2 first, and keep HP high for 2:00 Turtle.',
        },
        Jungle: {
          from: { x: 268, y: 495 },
          to: isInvade ? { x: 528, y: 255 } : { x: 405, y: 405 },
          waypoint: isInvade ? { x: 405, y: 405 } : { x: 345, y: 445 },
          actionLabel: isInvade ? 'Invade Enemy Buff' : 'Buff → Litho 0:43',
          roleOrder: isInvade
            ? 'Secure your first Buff then immediately invade enemy Top-side Buff with Mid + Roam backup.'
            : 'Start opposite enemy pressure, hit Lv.3 and contest Lithowanderer at 0:43.',
        },
        Mid: {
          from: { x: 345, y: 655 },
          to: isInvade ? { x: 515, y: 270 } : { x: 465, y: 535 },
          actionLabel: isInvade ? 'Shove & Invade' : 'Clear Wave → Litho',
          roleOrder: isInvade
            ? 'Fast-clear wave 1 with Roam and rotate straight into enemy Buff pit at 0:35.'
            : 'Clear wave 1 immediately to secure Mid river vision for your Jungler.',
        },
        Gold: {
          from: { x: 485, y: 926 },
          to: { x: 820, y: 895 },
          waypoint: { x: 695, y: 924 },
          actionLabel: 'Safe Last-Hit',
          roleOrder:
            'Prioritize Gold siege minion last-hits; avoid overextending before 1:30 Lv.4 gank timer.',
        },
        Roam: {
          from: { x: 365, y: 605 },
          to: isInvade ? { x: 545, y: 210 } : { x: 420, y: 375 },
          waypoint: isInvade ? { x: 465, y: 355 } : undefined,
          actionLabel: isInvade ? 'Disrupt Enemy Buff' : 'Scout Buff & Litho',
          roleOrder: isInvade
            ? 'Walk straight into enemy Buff at 0:25 to reset or steal their first camp!'
            : 'Reveal which buff enemy Jungler started so your Gold Laner knows exact Lv.4 gank timing.',
        },
      };

      const enemyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: { x: 74, y: 505 },
          to: { x: 112, y: 185 },
          waypoint: { x: 78, y: 295 },
          actionLabel: 'Hold EXP Wave',
          roleOrder: 'Enemy EXP contests wave 1 in EXP lane.',
        },
        Jungle: {
          from: { x: 268, y: 495 },
          to: enemyInvades ? { x: 528, y: 255 } : { x: 405, y: 405 },
          actionLabel: enemyInvades ? 'Enemy Buff Invade!' : 'Enemy Buff Path',
          roleOrder: 'Enemy Jungler clears buff toward Lithowanderer.',
        },
        Mid: {
          from: { x: 350, y: 650 },
          to: enemyInvades ? { x: 515, y: 280 } : { x: 470, y: 530 },
          actionLabel: 'Mid Clear',
          roleOrder: 'Enemy Mid shoves wave 1.',
        },
        Gold: {
          from: { x: 485, y: 926 },
          to: { x: 815, y: 895 },
          waypoint: { x: 695, y: 924 },
          actionLabel: 'Gold Farm',
          roleOrder: 'Enemy Gold farms safely in Gold lane.',
        },
        Roam: {
          from: { x: 375, y: 595 },
          to: enemyInvades ? { x: 540, y: 225 } : { x: 430, y: 395 },
          actionLabel: enemyInvades ? 'Invade Threat!' : 'River Vision',
          roleOrder: 'Enemy Roam checks Mid/Jungle entry.',
        },
      };

      const invadeTarget =
        allySide === 'blue' ? { x: 528, y: 255 } : { x: 268, y: 495 };

      const zones: MapZoneCallout[] = [
        {
          id: 'litho-zone',
          x: 405,
          y: 405,
          radius: 42,
          label: '0:43 Lithowanderer',
          tone: 'objective',
        },
        ...(isInvade
          ? [
              {
                id: 'invade-zone',
                x: invadeTarget.x,
                y: invadeTarget.y,
                radius: 52,
                label: 'Lv.1 Buff Invade',
                tone: 'danger' as const,
              },
            ]
          : []),
      ];

      return {
        id: 'opening_spawns',
        timeRange: '0:00 – 1:30',
        title: 'Opening Spawns, Buff Pathing & Lithowanderer',
        eventTag: isInvade ? 'Lv.1 Invade Setup' : 'Lv.1–4 Tempo',
        objectiveSummary:
          'Buffs spawn at 0:20, Lithowanderer spawns at 0:43, and Junglers hit Level 4 around 1:25–1:35.',
        mapVariantNote: mapNoteForEvent('opening_spawns'),
        enemyExpectedMove: enemyInvades
          ? 'HIGH ALERT: Enemy draft favors a Lv.1 Buff Invade — protect your Purple/Orange Buff with Mid + Roam at 0:25!'
          : 'Enemy Jungler will likely path from opposite buff into a 1:30 Level-4 gank on Gold Lane or 1st Turtle prep.',
        counterCallout:
          'Ping which enemy buff their Roam guards at 0:25; your Gold Laner must hug turret if enemy Jungler finishes bottom side.',
        placements: buildPlacements(allyMap, enemyMap),
        zones,
      };
    })(),

    // 2. 1:30 - 2:30 First Turtle Fight (2:00 Spawn in Top-Left Sanctum Water Basin)
    (() => {
      const isScale = strategyId === 'highground_scale';
      const isDive = strategyId === 'dive_pickoff';
      const isUbe = strategyId === 'ube_sustain';
      const turtlePt = { x: 310, y: 310 };

      const allyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: { x: 112, y: 188 },
          to: isScale ? { x: 190, y: 245 } : { x: 268, y: 302 },
          actionLabel: isScale ? 'Hold Wave / Zone' : 'Collapse 4v4 Turtle',
          roleOrder: isScale
            ? 'Hit Level 4, poke enemy entry, and avoid dying if enemy holds stronger Lv.4 burst.'
            : 'Shove EXP wave at 1:45, hit Level 4, and zone enemy Jungler away from Turtle basin.',
        },
        Jungle: {
          from: { x: 285, y: 462 },
          to: isScale ? { x: 645, y: 792 } : { x: 308, y: 318 },
          waypoint: isScale ? { x: 505, y: 695 } : undefined,
          actionLabel: isScale ? 'Trade Cross-Map Gold' : 'Pull & Retri Turtle',
          roleOrder: isScale
            ? 'Trade 1st Turtle safely — dive enemy Gold Laner & steal enemy bottom jungle camps instead.'
            : 'Hit Level 4 before 1:55, pull Turtle slightly toward your side, and hold Retribution for the execute threshold.',
        },
        Mid: {
          from: { x: 455, y: 545 },
          to: isDive ? { x: 372, y: 392 } : { x: 368, y: 408 },
          actionLabel: isDive ? 'Bush Ambush Burst' : 'Zone Pit Entrance',
          roleOrder: isDive
            ? 'Hold burst combo in river bush to one-shot enemy Mid/Jungler walking toward basin.'
            : 'Clear 1:45 Mid wave first, rotate river immediately, and layer AoE poke into basin choke.',
        },
        Gold: {
          from: { x: 775, y: 908 },
          to: isUbe ? { x: 535, y: 635 } : { x: 838, y: 892 },
          actionLabel: isUbe ? 'Rotate Mid-River' : 'Farm Gold Plates',
          roleOrder: isUbe
            ? 'Freeze wave or shove fast to join UBE group if fight extends past 2:15.'
            : 'Stay alive 1v1 and chip Gold Turret plating while 8 players contest top river.',
        },
        Roam: {
          from: { x: 422, y: 472 },
          to: isDive ? { x: 342, y: 352 } : { x: 332, y: 365 },
          actionLabel: isDive ? 'Flank Enemy Bush' : 'Zone Enemy Jungler',
          roleOrder:
            'Arrive at 1:45 BEFORE Turtle spawns to claim the river bush and block enemy Jungler from walking into Retribution range.',
        },
      };

      const enemyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: { x: 112, y: 188 },
          to: { x: 258, y: 308 },
          actionLabel: 'Enemy EXP Rotate',
          roleOrder: 'Enemy EXP collapses from EXP lane toward Turtle basin.',
        },
        Jungle: {
          from: { x: 285, y: 462 },
          to: { x: 298, y: 325 },
          actionLabel: 'Enemy Retri Contest',
          roleOrder: 'Enemy Jungler contests Turtle.',
        },
        Mid: {
          from: { x: 455, y: 545 },
          to: { x: 378, y: 412 },
          actionLabel: 'Enemy Mid Poke',
          roleOrder: 'Enemy Mid supports Turtle fight.',
        },
        Gold: {
          from: { x: 775, y: 908 },
          to: { x: 835, y: 892 },
          actionLabel: 'Enemy Gold Push',
          roleOrder: 'Enemy Gold farms opposite Gold lane.',
        },
        Roam: {
          from: { x: 422, y: 472 },
          to: { x: 335, y: 360 },
          actionLabel: 'Enemy Engage Bush',
          roleOrder: 'Enemy Roam looks for bush engage.',
        },
      };

      return {
        id: 'first_turtle',
        timeRange: '1:30 – 2:30',
        title:
          mapVariant === 'healing_turtle'
            ? 'First Healing Turtle Clash (2:00 Spawn)'
            : 'First Turtle Setup & 4v4 River Skirmish (2:00 Spawn)',
        eventTag: mapVariant === 'healing_turtle' ? 'Healing Turtle' : '2:00 Turtle Fight',
        objectiveSummary:
          'First Turtle spawns at 2:00 on the EXP-lane river basin. Winning it grants teamwide Gold, EXP, shield/healing aura, and Mid-game momentum.',
        mapVariantNote: mapNoteForEvent('first_turtle'),
        enemyExpectedMove:
          'Enemy Roam + Mid will sweep river bush at 1:45 before their Jungler engages. Expect a flank from enemy EXP lane.',
        counterCallout: isScale
          ? 'Do not coinflip a losing 4v4 — trade 1st Turtle for enemy bottom jungle + 2 Gold Turret plates.'
          : 'Secure river bush 15s early (1:45); force enemy Jungler to burn mobility/Retribution before Turtle hits 25% HP.',
        placements: buildPlacements(allyMap, enemyMap),
        zones: [
          {
            id: 'turtle-pit',
            x: turtlePt.x,
            y: turtlePt.y,
            radius: 58,
            label:
              mapVariant === 'healing_turtle'
                ? '2:00 HEALING TURTLE'
                : '2:00 FIRST TURTLE',
            tone: 'objective',
          },
          {
            id: 'turtle-danger',
            x: 465,
            y: 290,
            radius: 34,
            label: 'Key Vision Bush',
            tone: 'danger',
          },
        ],
      };
    })(),

    // 3. 2:30 - 5:00 Gold Plates & Mid Rotation Tempo
    (() => {
      const isOffense = turretStance === 'offensive';
      const allyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: { x: 122, y: 175 },
          to: { x: 215, y: 98 },
          actionLabel: 'Freeze / Plate EXP',
          roleOrder:
            'Hold EXP side 1v1 and force enemy Jungler to show top if they want to protect their turret.',
        },
        Jungle: {
          from: { x: 472, y: 745 },
          to: isOffense ? { x: 855, y: 742 } : { x: 675, y: 862 },
          waypoint: { x: 635, y: 775 },
          actionLabel: isOffense ? '4-Man Dive Gold' : 'Counter-Gank Gold',
          roleOrder: isOffense
            ? 'Rotate straight down to Gold Lane at 3:15 to dive enemy Marksman and harvest Golden Turret plates before 5:00!'
            : 'Hover behind your Gold Outer Turret to turn enemy 4-man dive into a double-kill counter-gank.',
        },
        Mid: {
          from: { x: 468, y: 532 },
          to: isOffense ? { x: 765, y: 792 } : { x: 615, y: 830 },
          waypoint: { x: 600, y: 660 },
          actionLabel: isOffense ? 'Shove → Dive Gold' : 'Rotate Peel Gold',
          roleOrder:
            'Clear Mid cannon wave cleanly, ride river stream down to Gold Lane, and pressure enemy Marksman off CS.',
        },
        Gold: {
          from: { x: 755, y: 922 },
          to: isOffense ? { x: 888, y: 785 } : { x: 705, y: 924 },
          actionLabel: isOffense ? 'Take Gold Plates' : 'Freeze Under Tower',
          roleOrder: isOffense
            ? 'Crash cannon wave into enemy Gold Outer Turret and collect all Energy Shield / Golden Turret plates before 5:00.'
            : 'Freeze minion wave just outside your Gold Outer Turret so enemy cannot dive without taking tower shots.',
        },
        Roam: {
          from: { x: 565, y: 690 },
          to: isOffense ? { x: 865, y: 705 } : { x: 735, y: 862 },
          actionLabel: isOffense ? 'Tank Tower Dive' : 'Guard Flank Bush',
          roleOrder: isOffense
            ? 'Tank 2 turret shots cleanly during the 4v2 Gold dive so your carries secure plates effortlessly.'
            : 'Sit in the tri-bush to spot incoming enemy Mid+Jungle rotation before they reach your Marksman.',
        },
      };

      const enemyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: { x: 130, y: 190 },
          to: { x: 195, y: 125 },
          actionLabel: 'EXP Push',
          roleOrder: 'Enemy EXP pressures EXP lane.',
        },
        Jungle: {
          from: { x: 485, y: 735 },
          to: isOffense ? { x: 730, y: 845 } : { x: 855, y: 745 },
          actionLabel: isOffense ? 'Defend Gold Dive' : 'Enemy Dive Threat',
          roleOrder: 'Enemy Jungler rotates to Gold lane.',
        },
        Mid: {
          from: { x: 472, y: 528 },
          to: isOffense ? { x: 705, y: 825 } : { x: 775, y: 790 },
          actionLabel: 'Enemy Mid Roam',
          roleOrder: 'Enemy Mid collapses to Gold lane.',
        },
        Gold: {
          from: { x: 775, y: 918 },
          to: isOffense ? { x: 715, y: 922 } : { x: 878, y: 795 },
          actionLabel: isOffense ? 'Hold Gold Tower' : 'Siege Gold Plates',
          roleOrder: 'Enemy Gold contests Gold lane turret plates.',
        },
        Roam: {
          from: { x: 575, y: 695 },
          to: isOffense ? { x: 765, y: 870 } : { x: 860, y: 710 },
          actionLabel: isOffense ? 'Peel Gold' : 'Enemy Roam Dive',
          roleOrder: 'Enemy Roam positions around Gold lane.',
        },
      };

      const goldTurretFocus = orientSide(
        isOffense ? { x: 932, y: 695 } : { x: 695, y: 932 },
        allySide
      );

      return {
        id: 'gold_plates',
        timeRange: '2:30 – 5:00',
        title: isOffense
          ? 'Offensive Gold Plate Siege (Pre-5:00 Shield)'
          : 'Defensive Gold-Lane Freeze & Counter-Gank',
        eventTag: isOffense ? 'Turret Offense' : 'Turret Defense',
        objectiveSummary:
          'Outer Turret Energy Shields / Golden Plates expire at 5:00 — this is the highest gold-swing window of the early game.',
        mapVariantNote: mapNoteForEvent('gold_plates'),
        enemyExpectedMove:
          'Enemy Mid + Roam + Jungle will try to 4-man your Gold Laner before 5:00 to break open the Gold side of the map.',
        counterCallout: isOffense
          ? 'Time your dive with the 3:30 / 4:30 cannon wave; back out immediately after breaking 2 plates before enemy respawns.'
          : 'Never greed for 1 minion at 40% HP — give 1 plate rather than dying and losing the entire outer tower.',
        placements: buildPlacements(allyMap, enemyMap),
        zones: [
          {
            id: 'gold-plate-zone',
            x: goldTurretFocus.x,
            y: goldTurretFocus.y,
            radius: 56,
            label: isOffense ? 'SIEGE GOLD PLATES' : 'DEFEND GOLD TOWER',
            tone: isOffense ? 'turret_off' : 'turret_def',
          },
        ],
      };
    })(),

    // 4. 5:00 - 8:00 Mid-Game Turret Push / Defense (1-3-1 / Split / Hold)
    (() => {
      const isOffense = turretStance === 'offensive';
      const isSplit = strategyId === 'split_four_one';

      const allyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: { x: 215, y: 95 },
          to: isSplit
            ? { x: 495, y: 74 }
            : isOffense
              ? { x: 525, y: 305 }
              : { x: 265, y: 545 },
          actionLabel: isSplit ? 'Split Inner EXP' : isOffense ? 'Flank Mid Siege' : 'Protect Mid Flank',
          roleOrder: isSplit
            ? 'Push EXP Inner Turret aggressively to pull 2 enemy defenders away from Mid.'
            : isOffense
              ? 'Cut behind enemy Mid Outer Turret to cut off their retreat during the Mid push.'
              : 'Guard river flanks so enemy assassins cannot dive your Mid wave-clearer.',
        },
        Jungle: {
          from: { x: 465, y: 535 },
          to: isOffense ? { x: 580, y: 390 } : { x: 350, y: 650 },
          actionLabel: isOffense ? 'Crack Mid Outer' : 'Steal / Secure Buffs',
          roleOrder: isOffense
            ? 'Group Mid to destroy Enemy Mid Outer Turret — unlocking complete control of both enemy jungles.'
            : 'Protect your own buffs and pick off overextended enemy sidelaners.',
        },
        Mid: {
          from: { x: 455, y: 545 },
          to: isOffense ? { x: 558, y: 442 } : { x: 375, y: 625 },
          actionLabel: isOffense ? 'Poke Mid Tower' : 'Clear Mid Waves',
          roleOrder: isOffense
            ? 'Poke enemy defenders off Mid Outer Turret; cracking Mid opens the map for 8:00 Lord.'
            : 'Prioritize instant wave-clear on Mid Outer/Inner Turret — never let Mid tower fall for free!',
        },
        Gold: {
          from: { x: 755, y: 882 },
          to: isOffense ? { x: 615, y: 482 } : { x: 425, y: 735 },
          waypoint: { x: 665, y: 690 },
          actionLabel: isOffense ? 'Rotate Mid Siege' : 'Safe Mid/Gold Farm',
          roleOrder: isOffense
            ? 'Swap to Mid with your Roam after 5:00 to shred Mid Outer Turret with ranged DPS.'
            : 'Catch bouncing side & mid waves safely to reach your 2-item power spike before 8:00 Lord.',
        },
        Roam: {
          from: { x: 515, y: 550 },
          to: isOffense ? { x: 632, y: 355 } : { x: 410, y: 590 },
          actionLabel: isOffense ? 'Zone Behind Tower' : 'Anchor Frontline',
          roleOrder: isOffense
            ? 'Claim the enemy jungle bush behind Mid Outer to deny reinforcements while your Marksman takes the tower.'
            : 'Stand in front of your Mid turret to absorb poke and threaten counter-engage.',
        },
      };

      const enemyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: { x: 185, y: 215 },
          to: isOffense ? { x: 335, y: 520 } : { x: 520, y: 325 },
          actionLabel: 'Enemy Flank',
          roleOrder: 'Enemy EXP defends/flanks Mid.',
        },
        Jungle: {
          from: { x: 440, y: 560 },
          to: isOffense ? { x: 385, y: 615 } : { x: 575, y: 395 },
          actionLabel: 'Enemy Mid Contest',
          roleOrder: 'Enemy Jungler contests Mid.',
        },
        Mid: {
          from: { x: 395, y: 605 },
          to: isOffense ? { x: 425, y: 575 } : { x: 555, y: 445 },
          actionLabel: 'Enemy Wave Clear',
          roleOrder: 'Enemy Mid clears Mid wave.',
        },
        Gold: {
          from: { x: 745, y: 855 },
          to: isOffense ? { x: 455, y: 645 } : { x: 610, y: 485 },
          actionLabel: 'Enemy Gold Rotate',
          roleOrder: 'Enemy Gold rotates Mid.',
        },
        Roam: {
          from: { x: 465, y: 535 },
          to: isOffense ? { x: 435, y: 565 } : { x: 625, y: 365 },
          actionLabel: 'Enemy Zone',
          roleOrder: 'Enemy Roam screens Mid.',
        },
      };

      const midTowerPt = orientSide(
        isOffense ? { x: 608, y: 392 } : { x: 392, y: 608 },
        allySide
      );

      return {
        id: 'turret_midgame',
        timeRange: '5:00 – 8:00',
        title: isOffense
          ? 'Mid-Game Offensive Turret Break (Mid Priority)'
          : 'Mid-Game Defensive Hold & Wave Freeze',
        eventTag: isOffense ? 'Turret Offense' : 'Turret Defense',
        objectiveSummary:
          'Mid Outer Turret is the #1 strategic structure on the map. Breaking it before 8:00 unlocks deep river vision for the First Lord.',
        mapVariantNote: mapNoteForEvent('turret_midgame'),
        enemyExpectedMove:
          'Enemy will rotate their Gold Laner to Mid and set bush traps near the Mid-to-Jungle entrances.',
        counterCallout: isOffense
          ? 'Once Mid Outer falls, immediately ward/sweep enemy Jungle buffs and sync sidelane waves for the 8:00 Lord spawn.'
          : 'Defend Mid Outer as long as safe; if forced off, trade by pushing opposite sidelane waves so enemy cannot pull 8:00 Lord cleanly.',
        placements: buildPlacements(allyMap, enemyMap),
        zones: [
          {
            id: 'mid-turret-zone',
            x: midTowerPt.x,
            y: midTowerPt.y,
            radius: 58,
            label: isOffense ? 'CRACK MID OUTER' : 'HOLD MID OUTER',
            tone: isOffense ? 'turret_off' : 'turret_def',
          },
        ],
      };
    })(),

    // 5. 8:00 - 12:00 First Lord Clash (8:00 Spawn in Bottom-Right Sanctum Water Basin)
    (() => {
      const isSplit = strategyId === 'split_four_one';
      const isDive = strategyId === 'dive_pickoff';
      const lordPt = { x: 690, y: 690 };

      const allyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: { x: 265, y: 115 },
          to: isSplit ? { x: 655, y: 78 } : { x: 645, y: 595 },
          waypoint: isSplit ? undefined : { x: 525, y: 420 },
          actionLabel: isSplit ? '4-1 EXP Split Push' : 'Zone Lord Backline',
          roleOrder: isSplit
            ? 'Push EXP lane all the way to Enemy Inner/Inhib Turret — force 2 enemies top so your 4 allies take free Lord!'
            : 'Clear EXP wave at 7:40 then flank behind the Lord Basin to zone enemy Mid & Gold carries.',
        },
        Jungle: {
          from: { x: 515, y: 645 },
          to: { x: 678, y: 705 },
          actionLabel: 'Start / Bait Lord',
          roleOrder:
            'Only commit Lord after killing enemy Jungler or winning bush control — bait Lord to force enemy into your choke!',
        },
        Mid: {
          from: { x: 510, y: 555 },
          to: isDive ? { x: 585, y: 608 } : { x: 575, y: 645 },
          actionLabel: isDive ? 'Bush Ambush Trap' : 'Control River Entry',
          roleOrder:
            'Shove Mid wave first at 7:45 so enemy loses Mid vision, then hold AoE zone/burst on enemy river entrance.',
        },
        Gold: {
          from: { x: 760, y: 885 },
          to: { x: 640, y: 765 },
          actionLabel: 'Safe DPS Position',
          roleOrder:
            'Stay behind your Frontline on the safe side of Lord Basin — keep Wind of Nature / Flicker ready for enemy dive.',
        },
        Roam: {
          from: { x: 565, y: 665 },
          to: { x: 655, y: 625 },
          actionLabel: 'Vision & Engage Bush',
          roleOrder:
            'Camp the enemy-side river bush 20s before 8:00; spot enemy approach and deny their Jungler any clean path into basin.',
        },
      };

      const enemyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: { x: 245, y: 185 },
          to: { x: 575, y: 685 },
          actionLabel: 'Enemy EXP Flank',
          roleOrder: 'Enemy EXP flanks Lord basin.',
        },
        Jungle: {
          from: { x: 590, y: 735 },
          to: { x: 652, y: 722 },
          actionLabel: 'Enemy Steal Path',
          roleOrder: 'Enemy Jungler looks for Retri steal.',
        },
        Mid: {
          from: { x: 525, y: 575 },
          to: { x: 595, y: 638 },
          actionLabel: 'Enemy Mid Zone',
          roleOrder: 'Enemy Mid pokes Lord basin.',
        },
        Gold: {
          from: { x: 825, y: 878 },
          to: { x: 748, y: 778 },
          actionLabel: 'Enemy Gold DPS',
          roleOrder: 'Enemy Gold sets up behind tank.',
        },
        Roam: {
          from: { x: 550, y: 635 },
          to: { x: 580, y: 678 },
          actionLabel: 'Enemy Bush Check',
          roleOrder: 'Enemy Roam checks river bushes.',
        },
      };

      return {
        id: 'first_lord',
        timeRange: '8:00 – 12:00',
        title: 'First Lord Clash & River Vision Trap (8:00 Spawn)',
        eventTag: '8:00 Lord Clash',
        objectiveSummary:
          'First Lord spawns at 8:00. Never flip a 50/50 Retribution — establish river bush control 25s early and force a pick-off or Lord bait first.',
        mapVariantNote: mapNoteForEvent('first_lord'),
        enemyExpectedMove:
          'Enemy Roam will face-check the mid-river bush while their Jungler waits behind the basin island for a Retribution steal.',
        counterCallout:
          'Pull Lord out of the basin slightly toward your side, clear Mid wave before starting, and save Hard CC strictly for the enemy Jungler at 20% Lord HP.',
        placements: buildPlacements(allyMap, enemyMap),
        zones: [
          {
            id: 'lord-pit',
            x: lordPt.x,
            y: lordPt.y,
            radius: 62,
            label: '8:00 FIRST LORD',
            tone: 'objective',
          },
          {
            id: 'lord-trap',
            x: 540,
            y: 565,
            radius: 36,
            label: 'Ambush Choke',
            tone: 'danger',
          },
        ],
      };
    })(),

    // 6. 12:00 - 15:00 Enhanced Lord Siege OR High-Ground Defense
    (() => {
      const isOffense = turretStance === 'offensive';

      const allyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: isOffense ? { x: 515, y: 95 } : { x: 255, y: 745 },
          to: isOffense ? { x: 695, y: 82 } : { x: 168, y: 705 },
          actionLabel: isOffense ? 'Sync EXP Wave' : 'Defend EXP Inhib',
          roleOrder: isOffense
            ? 'Sync EXP minion wave to hit Enemy EXP Inhibitor at the exact same second Enhanced Lord hits Mid/Gold!'
            : 'Hold EXP Inhibitor flank and zone enemy divers away from your high-ground carries.',
        },
        Jungle: {
          from: isOffense ? { x: 640, y: 420 } : { x: 240, y: 760 },
          to: isOffense ? { x: 745, y: 270 } : { x: 245, y: 745 },
          actionLabel: isOffense ? 'Dive Backline / Zoning' : 'Clear Enhanced Lord',
          roleOrder: isOffense
            ? 'Threaten enemy wave-clear Mage behind their Inhibitor so Enhanced Lord lands its charge onto the turret.'
            : 'Burn Enhanced Lord down BEFORE it charges into your Inhibitor turret; watch for enemy Assassin dive.',
        },
        Mid: {
          from: isOffense ? { x: 660, y: 340 } : { x: 192, y: 808 },
          to: isOffense ? { x: 758, y: 242 } : { x: 230, y: 770 },
          actionLabel: isOffense ? 'Siege Mid Inhib' : 'Instant Wave Clear',
          roleOrder: isOffense
            ? 'Poke enemy high-ground defenders off the tower; never dive fountain before Inhibitor falls.'
            : 'Focus 100% on clearing the minion wave FIRST — without minions, enemy team cannot hit your Inhibitor!',
        },
        Gold: {
          from: isOffense ? { x: 710, y: 420 } : { x: 175, y: 832 },
          to: isOffense ? { x: 788, y: 272 } : { x: 268, y: 828 },
          actionLabel: isOffense ? 'Hit Inhibitor (Max Range)' : 'DPS Lord Safely',
          roleOrder: isOffense
            ? 'Hit the Inhibitor Turret at max Malefic Gun / basic-attack range while Enhanced Lord tanks tower fire.'
            : 'Stay deep inside Base range and melt Lord + enemy frontline from safety.',
        },
        Roam: {
          from: isOffense ? { x: 690, y: 310 } : { x: 235, y: 765 },
          to: isOffense ? { x: 802, y: 222 } : { x: 278, y: 722 },
          actionLabel: isOffense ? 'Peel & Block Engage' : 'Counter-Engage Dive',
          roleOrder: isOffense
            ? 'Stand beside your Gold Laner to cancel enemy counter-engage while your squad takes the Inhibitor.'
            : 'Save Hard CC strictly for whoever dives your carries under Inhibitor turret.',
        },
      };

      // Enemy mirrors cleanly: when Ally is on Offense, Enemy defends own base; when Ally is on Defense, Enemy sieges Ally base!
      const enemyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: isOffense ? { x: 255, y: 745 } : { x: 515, y: 95 },
          to: isOffense ? { x: 175, y: 710 } : { x: 695, y: 85 },
          actionLabel: isOffense ? 'Defend Inhib' : 'Siege EXP Wave',
          roleOrder: 'Enemy EXP manages side wave.',
        },
        Jungle: {
          from: isOffense ? { x: 240, y: 760 } : { x: 640, y: 420 },
          to: isOffense ? { x: 255, y: 745 } : { x: 745, y: 270 },
          actionLabel: isOffense ? 'Clear Lord' : 'Dive High-Ground',
          roleOrder: 'Enemy Jungler contests high ground.',
        },
        Mid: {
          from: isOffense ? { x: 192, y: 808 } : { x: 660, y: 340 },
          to: isOffense ? { x: 225, y: 775 } : { x: 758, y: 242 },
          actionLabel: isOffense ? 'Wave Clear' : 'Poke Inhib',
          roleOrder: 'Enemy Mid plays high ground.',
        },
        Gold: {
          from: isOffense ? { x: 175, y: 832 } : { x: 710, y: 420 },
          to: isOffense ? { x: 252, y: 822 } : { x: 788, y: 272 },
          actionLabel: isOffense ? 'Hold Base' : 'Hit Inhib',
          roleOrder: 'Enemy Gold shoots turret/Lord.',
        },
        Roam: {
          from: isOffense ? { x: 235, y: 765 } : { x: 690, y: 310 },
          to: isOffense ? { x: 272, y: 728 } : { x: 802, y: 222 },
          actionLabel: isOffense ? 'Peel Base' : 'Frontline Siege',
          roleOrder: 'Enemy Roam anchors formation.',
        },
      };

      const inhibTarget = orientSide(
        isOffense ? { x: 782, y: 218 } : { x: 218, y: 782 },
        allySide
      );

      return {
        id: 'enhanced_lord',
        timeRange: '12:00 – 15:00',
        title: isOffense
          ? 'Enhanced Lord 3-Lane Wave Sync Siege (12:00+)'
          : 'High-Ground Inhibitor Defense & Wave-Clear Hold',
        eventTag: isOffense ? 'High-Ground Siege' : 'Base Defense',
        objectiveSummary: isOffense
          ? 'Enhanced Lord (12:00+) charges turrets with massive damage. Sync all 3 waves to crack 2 Inhibitor turrets in one clean push.'
          : 'Defending against Enhanced Lord: clear minion waves first, deny tower chip, and look for a game-turning counter-engage under Inhibitor.',
        mapVariantNote: mapNoteForEvent('enhanced_lord'),
        enemyExpectedMove: isOffense
          ? 'Enemy will burn all AoE ultimates on the Lord wave and look for a desperate Flicker-engage onto your Gold Laner.'
          : 'Enemy will sync 2–3 lanes simultaneously so you cannot clear everywhere at once — stay calm and defend Mid/Lord lane first.',
        counterCallout: isOffense
          ? 'Never throw the game diving fountain! Take 1–2 Inhibitors, recall cleanly, buy Immortality/Winter Crown, and suffocate their jungle.'
          : 'Buy Immortality / Winter Crown now; one clean turret-assisted wipe at 14 mins gives a 45-second death timer to end Mid!',
        placements: buildPlacements(allyMap, enemyMap),
        zones: [
          {
            id: 'inhib-zone',
            x: inhibTarget.x,
            y: inhibTarget.y,
            radius: 66,
            label: isOffense ? 'CRACK INHIBITOR' : 'HIGH-GROUND HOLD',
            tone: isOffense ? 'turret_off' : 'turret_def',
          },
        ],
      };
    })(),

    // 7. 15:00 - 18:00+ Evolved Lord Decider & Base Closeout
    (() => {
      const isOffense = turretStance === 'offensive';
      const isSplit = strategyId === 'split_four_one';

      const allyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: { x: 545, y: 445 },
          to: isSplit
            ? { x: 780, y: 88 }
            : isOffense
              ? { x: 820, y: 185 }
              : { x: 645, y: 590 },
          actionLabel: isSplit ? 'Backdoor / Side Pressure' : isOffense ? 'Flank Base Nexus' : 'Zone Evolved Lord',
          roleOrder: isSplit
            ? 'Threaten exposed Enemy Base via sidelane wave so enemies cannot commit all 5 to Evolved Lord!'
            : 'Anchor the enemy flank entrance and zone enemy carries off the decisive objective.',
        },
        Jungle: {
          from: { x: 575, y: 565 },
          to: isOffense ? { x: 825, y: 155 } : { x: 682, y: 702 },
          waypoint: isOffense ? { x: 720, y: 310 } : undefined,
          actionLabel: isOffense ? 'End Game Push' : 'Evolved Lord Lock',
          roleOrder: isOffense
            ? 'Escort Evolved Lord straight into Enemy Base Nexus — focus carries or end the crystal immediately!'
            : 'Coordinate exact burst + Retribution with your squad at 18:00 Evolved Lord; 1 death means 60s timer = Game Over.',
        },
        Mid: {
          from: { x: 555, y: 525 },
          to: isOffense ? { x: 798, y: 205 } : { x: 585, y: 635 },
          actionLabel: isOffense ? 'Zone Fountain' : 'Hold Burst Ultimate',
          roleOrder:
            'Keep Winter Crown / Immortality ready — one clean AoE combo in the 18:00 river fight closes the match.',
        },
        Gold: {
          from: { x: 545, y: 595 },
          to: isOffense ? { x: 835, y: 185 } : { x: 640, y: 760 },
          actionLabel: isOffense ? 'Lock Base Crystal' : 'Win Final 5v5',
          roleOrder: isOffense
            ? 'Hit the Base Crystal directly once minions enter! Ignore bait tanks and end the game.'
            : 'Never step forward alone at 18:00 — stay glued to your Roam/Support until enemy engage spells are burned.',
        },
        Roam: {
          from: { x: 595, y: 585 },
          to: isOffense ? { x: 842, y: 145 } : { x: 655, y: 625 },
          actionLabel: isOffense ? 'Conceal Final Engage' : 'Decisive Bush Vision',
          roleOrder:
            'Pop Conceal right as both teams converge — whoever lands the cleaner 5v5 engage wins the match.',
        },
      };

      const enemyMap: Record<Lane, CoordPair> = {
        EXP: {
          from: isOffense ? { x: 245, y: 755 } : { x: 255, y: 195 },
          to: isOffense ? { x: 185, y: 815 } : { x: 580, y: 685 },
          actionLabel: isOffense ? 'Defend Nexus' : 'Enemy Flank',
          roleOrder: 'Enemy EXP defends/flanks.',
        },
        Jungle: {
          from: isOffense ? { x: 230, y: 775 } : { x: 595, y: 735 },
          to: isOffense ? { x: 175, y: 830 } : { x: 655, y: 720 },
          actionLabel: 'Enemy Last Stand',
          roleOrder: 'Enemy Jungler contests.',
        },
        Mid: {
          from: isOffense ? { x: 205, y: 805 } : { x: 525, y: 575 },
          to: isOffense ? { x: 162, y: 842 } : { x: 598, y: 640 },
          actionLabel: 'Enemy Burst',
          roleOrder: 'Enemy Mid holds ultimate.',
        },
        Gold: {
          from: isOffense ? { x: 190, y: 825 } : { x: 820, y: 878 },
          to: isOffense ? { x: 155, y: 855 } : { x: 745, y: 775 },
          actionLabel: 'Enemy Carry',
          roleOrder: 'Enemy carry positions safely.',
        },
        Roam: {
          from: isOffense ? { x: 225, y: 785 } : { x: 555, y: 635 },
          to: isOffense ? { x: 195, y: 805 } : { x: 585, y: 678 },
          actionLabel: 'Enemy Engage',
          roleOrder: 'Enemy Roam looks for game-winning set.',
        },
      };

      const targetPt = isOffense
        ? orientSide({ x: 850, y: 150 }, allySide)
        : { x: 690, y: 690 };

      return {
        id: 'evolved_lord',
        timeRange: '15:00 – 18:00+',
        title: isOffense
          ? 'Evolved Lord Base Closeout & Nexus Finish'
          : '18:00 Evolved Lord Decider Fight',
        eventTag: '18:00 Game Decider',
        objectiveSummary:
          'At 18:00+, death timers exceed 55 seconds and Evolved Lord grants massive teamwide damage reduction + turret shred. One teamfight ends the match.',
        mapVariantNote: mapNoteForEvent('evolved_lord'),
        enemyExpectedMove:
          'Enemy will conceal-flank from river fog looking for a pick on your Gold or Mid carry — never face-check without Roam.',
        counterCallout:
          'Pre-swap Immortality → Winter Crown / Rose Gold in shop! If you win the fight with 3+ alive, ignore jungle camps and end Mid immediately.',
        placements: buildPlacements(allyMap, enemyMap),
        zones: [
          {
            id: 'endgame-zone',
            x: targetPt.x,
            y: targetPt.y,
            radius: 68,
            label: isOffense ? 'END NEXUS' : '18:00 EVOLVED LORD',
            tone: isOffense ? 'turret_off' : 'objective',
          },
        ],
      };
    })(),
  ];

  // Keep mapInfo referenced cleanly
  void mapInfo;
  void enemySide;

  return frames;
}
