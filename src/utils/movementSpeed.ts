import type {
  Hero,
  HeroMovementProfile,
  Lane,
  MapCoordinate,
  MapVariantId,
} from '../types/draft';
import { clamp } from './draftCalculator';

interface HeroMobilityKit {
  baseMs: number;
  kitBonusMs: number;
  kitNote: string;
  wallIgnore?: boolean;
  globalReach?: boolean;
  rapidBootsUser?: boolean;
  requiresLv4?: boolean; // Ult-based mobility activates strongly at Level 4+
}

/**
 * Authentic MLBB hero base movement speeds + skill/passive effective rotation bonuses.
 * Effective MS models practical map traversal speed (dashes, blinks, sprints, wall-hops,
 * portals, and global ultimates) rather than raw walking speed alone.
 */
const HERO_MOBILITY_KITS: Record<string, HeroMobilityKit> = {
  // Tier-0 Hyper-Mobility & Global Rotation Kits
  fanny: { baseMs: 265, kitBonusMs: 395, kitNote: 'Steel Cables wall-to-wall zip', wallIgnore: true },
  johnson: { baseMs: 255, kitBonusMs: 335, kitNote: 'Rapid Touchdown overdrive', globalReach: true, requiresLv4: true },
  chip: { baseMs: 255, kitBonusMs: 320, kitNote: 'Shortcut Portals + Beacon', globalReach: true, rapidBootsUser: true },
  aldous: { baseMs: 260, kitBonusMs: 305, kitNote: 'Chase Fate global lock-on', globalReach: true, requiresLv4: true },
  luo_yi: { baseMs: 250, kitBonusMs: 295, kitNote: 'Diversion team teleport', globalReach: true, requiresLv4: true },
  ling: { baseMs: 260, kitBonusMs: 285, kitNote: 'Finch Poise wall-hopping', wallIgnore: true },
  angela: { baseMs: 250, kitBonusMs: 285, kitNote: 'Heartguard global attach + Smart Heart MS', globalReach: true, requiresLv4: true },
  moskov: { baseMs: 245, kitBonusMs: 230, kitNote: 'Spear of Destruction global blink + Abyss Walker', globalReach: true, requiresLv4: true },
  baxia: { baseMs: 255, kitBonusMs: 235, kitNote: 'Baxia-Shield Unity wheel roll', wallIgnore: true },

  // Signature High-Mobility Assassins & Recent Roster (#126–#133)
  joy: { baseMs: 260, kitBonusMs: 235, kitNote: '4-beat Meow Rhythm dashes + 30% passive MS' },
  hirara: { baseMs: 265, kitBonusMs: 225, kitNote: 'Meisen-e double dash + Twin Fan Ukifune combos' },
  benedetta: { baseMs: 260, kitBonusMs: 220, kitNote: 'Elapsed Daytime passive sword-out dash' },
  hayabusa: { baseMs: 265, kitBonusMs: 215, kitNote: 'Ninjutsu: Quad Shadow blinks' },
  lancelot: { baseMs: 265, kitBonusMs: 210, kitNote: 'Puncture chain dashes + Phantom Execution' },
  nolan: { baseMs: 265, kitBonusMs: 210, kitNote: 'Expansion low-CD dash + Fracture' },
  helcurt: { baseMs: 265, kitBonusMs: 195, kitNote: 'Prowler passive out-of-sight MS + Shadow Transition', rapidBootsUser: true },
  mathilda: { baseMs: 252, kitBonusMs: 195, kitNote: 'Ancestral Guidance passive MS + Guiding Wind dash' },
  pharsa: { baseMs: 245, kitBonusMs: 195, kitNote: 'Wings by Wings bird flight over walls', wallIgnore: true },
  zilong: { baseMs: 265, kitBonusMs: 190, kitNote: 'Supreme Warrior +40% MS sprint + Spear Strike', requiresLv4: true },
  natalia: { baseMs: 265, kitBonusMs: 185, kitNote: 'Assassin Instinct stealth MS + Claw Dash', rapidBootsUser: true },
  khaleed: { baseMs: 255, kitBonusMs: 185, kitNote: 'Sand Walk passive +35% desert surf MS' },
  yu_zhong: { baseMs: 255, kitBonusMs: 185, kitNote: 'Black Dragon Form wall-flying dive', wallIgnore: true, requiresLv4: true },
  suyou: { baseMs: 260, kitBonusMs: 180, kitNote: 'Blade Surge tap/hold dash + Immortal form MS' },
  sora: { baseMs: 260, kitBonusMs: 175, kitNote: 'Fluid stance dash & dive engage' },
  hilda: { baseMs: 260, kitBonusMs: 175, kitNote: 'Combat Ritual +60% sprint + bush regen', rapidBootsUser: true },
  gusion: { baseMs: 265, kitBonusMs: 175, kitNote: 'Sword Spike blink + Incandescence reset dash' },
  claude: { baseMs: 245, kitBonusMs: 175, kitNote: 'Art of Thievery MS stacks + Battle Mirror blink' },
  wanwan: { baseMs: 245, kitBonusMs: 170, kitNote: 'Tiger Pace continuous attack hops' },
  harith: { baseMs: 245, kitBonusMs: 165, kitNote: 'Chrono Dash low-CD resets' },
  novaria: { baseMs: 245, kitBonusMs: 165, kitNote: 'Astral Recall wall-phasing + MS', wallIgnore: true },
  masha: { baseMs: 255, kitBonusMs: 165, kitNote: 'Wild Power +30% MS sprint' },
  kalea: { baseMs: 255, kitBonusMs: 160, kitNote: 'Tidal Strike wall-hop + Surge of Life', rapidBootsUser: true },
  yi_sun_shin: { baseMs: 255, kitBonusMs: 155, kitNote: 'Turtle Ship base boost + Traceless dash', globalReach: true },
  karina: { baseMs: 260, kitBonusMs: 155, kitNote: 'Dance of Blades +45% MS + Shadow Assault' },
  chou: { baseMs: 260, kitBonusMs: 155, kitNote: 'Jeet Kune Do 3-step dash + Shunpo', rapidBootsUser: true },
  paquito: { baseMs: 260, kitBonusMs: 155, kitNote: 'Jab chain dash + Champ Stance MS' },
  lukas: { baseMs: 255, kitBonusMs: 145, kitNote: 'Flash Step dash + Sacred Beast leap' },
  arlott: { baseMs: 260, kitBonusMs: 145, kitNote: 'Vengeance mark dash resets' },
  obsidia: { baseMs: 245, kitBonusMs: 140, kitNote: 'Shadow stride reposition & kite' },
  marcel: { baseMs: 250, kitBonusMs: 135, kitNote: 'Temporal field reposition & zone speed' },
  zetian: { baseMs: 245, kitBonusMs: 115, kitNote: 'Phoenix zone control + passive shield MS' },
  saber: { baseMs: 260, kitBonusMs: 135, kitNote: 'Charge dash + Triple Sweep lock-on', rapidBootsUser: true },
  aamon: { baseMs: 260, kitBonusMs: 145, kitNote: 'Camouflage stealth +60% MS' },
  roger: { baseMs: 255, kitBonusMs: 145, kitNote: 'Wolf Bloodthirsty Howl +40% hunt MS' },
  julian: { baseMs: 260, kitBonusMs: 135, kitNote: 'Enhanced Sword dash & untargetable dive' },
  yin: { baseMs: 260, kitBonusMs: 140, kitNote: 'Charged Punch +60% MS + Instant Blast' },
  cici: { baseMs: 255, kitBonusMs: 140, kitNote: 'Performer Delight passive +30% MS + Buoyant Bounce' },
  esmeralda: { baseMs: 255, kitBonusMs: 135, kitNote: 'Frostmoon Shield +40% decaying MS' },
  uranus: { baseMs: 255, kitBonusMs: 130, kitNote: 'Transcendent Ward +30% MS + Consecration' },
  khufra: { baseMs: 255, kitBonusMs: 135, kitNote: 'Tyrant Revenge long-range wall leap', wallIgnore: true, rapidBootsUser: true },
  atlas: { baseMs: 250, kitBonusMs: 145, kitNote: 'Perfect Match +40% MS ejected cruise' },
  hylos: { baseMs: 260, kitBonusMs: 135, kitNote: 'Glorious Pathway +60% highway MS', requiresLv4: true },
  grock: { baseMs: 260, kitBonusMs: 135, kitNote: 'Revamped Bastion of Stone CC-immune skills + Tectonic Charge dash' },
  kaja: { baseMs: 260, kitBonusMs: 195, kitNote: 'Patch 2.1.95 S2 Soaring Wings wall-flying engage & obstacle ignore', wallIgnore: true, rapidBootsUser: true },
  popol_and_kupa: { baseMs: 245, kitBonusMs: 165, kitNote: 'Patch 2.2.23 S2 Mount Kupa rapid map rotation & wolf heal' },
  aulus: { baseMs: 260, kitBonusMs: 160, kitNote: 'Patch 2.1.67 S1 Charge slow-cleanse MS + S2 Recast Forward Dash' },
  eudora: { baseMs: 245, kitBonusMs: 115, kitNote: 'Patch 2.1.47 Superconductor S1 Lightning Chain +40% MS burst' },
  kagura: { baseMs: 245, kitBonusMs: 120, kitNote: 'Rasho Umbrella Flee double blink' },
  valentina: { baseMs: 245, kitBonusMs: 125, kitNote: 'Arcane Shade double dash' },
  lylia: { baseMs: 245, kitBonusMs: 130, kitNote: 'Angry Gloom passive +15% MS + Black Shoes' },
  kadita: { baseMs: 245, kitBonusMs: 140, kitNote: 'Ocean Ode wave surf over walls', wallIgnore: true },
  selena: { baseMs: 250, kitBonusMs: 150, kitNote: 'Primal Darkness +30% form MS + Soul Eater', rapidBootsUser: true },
  franco: { baseMs: 260, kitBonusMs: 125, kitNote: 'Wasteland Force +10% out-of-combat MS', rapidBootsUser: true },
  rafaela: { baseMs: 250, kitBonusMs: 145, kitNote: 'Holy Healing +30% team MS surge + Divine Resurrection global ally revive', globalReach: true, requiresLv4: true },
  granger: { baseMs: 245, kitBonusMs: 125, kitNote: 'Rondo dash + Death Sonata recoil steps' },
  beatrix: { baseMs: 245, kitBonusMs: 115, kitNote: 'Tactical Reposition roll' },
  karrie: { baseMs: 245, kitBonusMs: 120, kitNote: 'Phantom Step low-CD dash + Speedy Lightwheel +20% MS' },
  irithel: { baseMs: 250, kitBonusMs: 135, kitNote: 'Jungle Heart moving attack + Heavy Crossbow +30% MS' },
  bruno: { baseMs: 245, kitBonusMs: 115, kitNote: 'Flying Tackle slide + ball bounce' },
  brody: { baseMs: 245, kitBonusMs: 105, kitNote: 'Corrosive Strike dash + passive MS on stacks' },
  melissa: { baseMs: 245, kitBonusMs: 115, kitNote: 'Falling! dash resets with basic attacks' },
  natan: { baseMs: 245, kitBonusMs: 120, kitNote: 'Theory of Everything +MS stacks + Entropy blink' },
  sun: { baseMs: 260, kitBonusMs: 135, kitNote: 'Swift Exchange dash + split-push pressure' },
  argus: { baseMs: 260, kitBonusMs: 130, kitNote: 'Demonic Grip two-stage gap close' },
  jawhead: { baseMs: 260, kitBonusMs: 145, kitNote: 'Ejector +30% MS sprint', rapidBootsUser: true },
  guinevere: { baseMs: 260, kitBonusMs: 135, kitNote: 'Spatial Migration wall jump', wallIgnore: true },
  ruby: { baseMs: 255, kitBonusMs: 125, kitNote: 'Let’s Dance! passive hop after every skill' },
  fredrinn: { baseMs: 255, kitBonusMs: 95, kitNote: 'Brave Assault short dash' },
  tigreal: { baseMs: 255, kitBonusMs: 85, kitNote: 'Sacred Hammer charge + Flicker engage' },
  minotaur: { baseMs: 255, kitBonusMs: 85, kitNote: 'Despair Stomp short leap' },
  estes: { baseMs: 245, kitBonusMs: 65, kitNote: 'Low mobility — stays tethered to core carry' },
  floryn: { baseMs: 245, kitBonusMs: 75, kitNote: 'Global Bloom heal, moderate foot speed', globalReach: true },
  layla: { baseMs: 240, kitBonusMs: 70, kitNote: 'Malefic Bomb +30% hit MS, no dash' },
  hanabi: { baseMs: 245, kitBonusMs: 75, kitNote: 'Equinox shield +20% MS, no dash' },
  miya: { baseMs: 245, kitBonusMs: 110, kitNote: 'Hidden Moonlight stealth +35% MS', requiresLv4: true },
  zhuxin: { baseMs: 245, kitBonusMs: 105, kitNote: 'Crimson Beacon blink + lantern kite' },
  aurora: { baseMs: 245, kitBonusMs: 65, kitNote: 'Immobile burst mage — relies on Flicker' },
  vexana: { baseMs: 245, kitBonusMs: 65, kitNote: 'Immobile control mage — relies on Flicker' },
};

function roleBaseMs(hero: Hero | null): number {
  if (!hero) return 250;
  const primary = hero.roles[0];
  switch (primary) {
    case 'Assassin':
      return 262;
    case 'Fighter':
      return 256;
    case 'Tank':
      return 252;
    case 'Support':
      return 250;
    case 'Mage':
      return 246;
    case 'Marksman':
      return 243;
    default:
      return 250;
  }
}

/**
 * Computes a hero's realistic estimated Movement Speed (MS) and map rotation speed
 * (mapUnitsPerSec on our 1000×1000 Land of Dawn board) factoring in:
 * - Base hero MS
 * - Boots & item MS progression (Tier-2 Boots / Rapid Boots / Conceal / Speed items)
 * - Hero-specific skill/passive/ult mobility kit (scaled cleanly for pre-Lv.4 vs Lv.4+)
 * - Active MLBB Map Variant terrain boosts (Expanding Rivers, Flying Cloud, Broken Walls)
 */
export function estimateHeroMovementProfile(params: {
  hero: Hero | null;
  lane: Lane;
  level: number;
  itemsCompleted: number;
  timeSec: number;
  pos: MapCoordinate;
  mapVariant: MapVariantId;
  emblemRiverMsBonus?: number;
}): HeroMovementProfile {
  const {
    hero,
    lane,
    level,
    itemsCompleted,
    timeSec,
    pos,
    mapVariant,
    emblemRiverMsBonus = 0,
  } = params;
  const kit = hero ? HERO_MOBILITY_KITS[hero.id] : undefined;

  const baseMs = kit ? kit.baseMs : roleBaseMs(hero);

  // Boots & item movement bonuses
  let bootsMs = 0;
  if (itemsCompleted >= 1) {
    bootsMs = kit?.rapidBootsUser && lane === 'Roam' ? 55 : 40;
  } else if (timeSec >= 45) {
    // Tier-1 basic boots (+20 MS) bought early before first full item
    bootsMs = 20;
  }

  // Mid/Late item speed bonuses (Hunter Strike, Windtalker, Glowing Wand, Brute Force, Roam Conceal)
  if (itemsCompleted >= 2) {
    if (lane === 'Roam' && hero && (hero.tags.includes('Hard-Engage') || hero.tags.includes('Pick-Off'))) {
      bootsMs += 22; // Conceal roaming burst
    } else if (hero && (hero.roles.includes('Assassin') || hero.roles.includes('Marksman'))) {
      bootsMs += itemsCompleted >= 4 ? 26 : 16;
    } else if (itemsCompleted >= 3) {
      bootsMs += 12;
    }
  }

  // Skill & Passive Mobility Bonus
  let kitBonusMs = 0;
  let kitNote = 'Standard foot rotation';
  let wallIgnore = false;
  let globalReach = false;

  if (kit) {
    const ultReadyMult = kit.requiresLv4 && level < 4 ? 0.35 : 1.0;
    kitBonusMs = Math.round(kit.kitBonusMs * ultReadyMult);
    kitNote =
      kit.requiresLv4 && level < 4
        ? `${kit.kitNote} (unlocks Lv.4)`
        : kit.kitNote;
    wallIgnore = Boolean(kit.wallIgnore);
    globalReach = Boolean(kit.globalReach) && (!kit.requiresLv4 || level >= 4);
  } else if (hero) {
    // Deterministic fallback for remaining heroes based on mobility attribute & tags
    const mob = hero.attributes.mobility;
    kitBonusMs = Math.round(clamp((mob - 30) * 2.4, 35, 195));
    globalReach = hero.tags.includes('Global-Macro') && level >= 4;
    wallIgnore = mob >= 85;
    kitNote = globalReach
      ? 'Global macro presence + mobility skills'
      : mob >= 82
        ? 'High-mobility dash / blink skills'
        : mob >= 65
          ? 'Standard dash / speed-up skill'
          : 'Low-mobility kit (position carefully)';
  }

  // Active MLBB Map Variant movement modifiers
  let mapBonusMs = 0;
  const distFromRiver = Math.abs(pos.x - pos.y) / Math.SQRT2;
  if (mapVariant === 'expanding_rivers' && distFromRiver <= 95 && pos.x >= 180 && pos.x <= 820) {
    mapBonusMs += 45; // Expanding Rivers current boost
  } else if (mapVariant === 'broken_walls' && pos.x > 175 && pos.x < 825 && pos.y > 175 && pos.y < 825) {
    mapBonusMs += 24; // Broken wall shortcut paths
  } else if (
    mapVariant === 'flying_cloud' &&
    timeSec >= 300 &&
    (Math.hypot(pos.x - 195, pos.y - 805) <= 130 || Math.hypot(pos.x - 805, pos.y - 195) <= 130)
  ) {
    mapBonusMs += 85; // Flying Cloud launch platform
  } else if (mapVariant === 'healing_turtle' && distFromRiver <= 65 && timeSec >= 55) {
    mapBonusMs += 16; // Walkie Grass / river tempo
  }

  // Wilderness Blessing / Agility Emblem bonus when moving through River or Jungle
  const inRiverOrJungle =
    distFromRiver <= 110 || (pos.x > 165 && pos.x < 835 && pos.y > 165 && pos.y < 835);
  if (emblemRiverMsBonus > 0 && inRiverOrJungle) {
    mapBonusMs += emblemRiverMsBonus;
  }

  const effectiveMs = Math.round(baseMs + bootsMs + kitBonusMs + mapBonusMs);

  // Calibrated conversion to 1000×1000 Land of Dawn map units per second
  // ~260 MS -> 43 u/s (~11.5s half-map); ~380 MS -> 63 u/s (~7.9s); ~690 MS -> 114 u/s (~4.4s)
  const mapUnitsPerSec = Math.round(clamp(effectiveMs * 0.165, 36, 130));

  return {
    baseMs,
    bootsMs,
    kitBonusMs,
    mapBonusMs,
    effectiveMs,
    mapUnitsPerSec,
    kitNote,
    wallIgnore,
    globalReach,
  };
}
