import type {
  ComboRoleTag,
  CombatRangeTier,
  DetectedTeamCombo,
  DraftCombatBreakdown,
  DraftScenarioForecast,
  DraftSlot,
  HardCcType,
  Hero,
  HeroCombatProfile,
  MapCoordinate,
  PreferredTerrain,
  TeamSide,
  TurretState,
} from '../types/draft';
import { estimateHeroMovementProfile } from './movementSpeed';

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

type CuratedCombatSeed = Partial<HeroCombatProfile> & {
  pokeRangeUnits: number;
  engageRangeUnits: number;
  signatureCombo: string;
  comboRoles: ComboRoleTag[];
};

/**
 * Curated MLBB Hero Skill-Range, Combo Sequence, CC Type, & Terrain Profiles.
 * Map-unit scale (1000x1000 Sanctum Island):
 *   ~16 map units ≈ 1 MLBB yard.
 *   Melee AA ≈ 28-40u | Standard MM AA ≈ 88-105u | Artillery Poke ≈ 200-290u
 *   Flicker blink adds +46u effective engage reach when ready!
 */
const HERO_COMBAT_SEEDS: Record<string, CuratedCombatSeed> = {
  // === S41/42 NEWEST & HIGH-PRIORITY META HEROES (PATCH 2.2.23) ===
  hirara: {
    basicAttackRangeYards: 3.2,
    pokeRangeUnits: 138,
    engageRangeUnits: 192,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Energy S1 Kaerazu + S2 Meisen-e Drag-Combine → S1→S2 Infernal Torrent Burst / S2→S1 Falling Maple Untargetable',
    comboBurstSec: 1.2,
    ccDurationSec: 0.9,
    ccType: 'Stun-Knockup',
    hasUntargetable: true,
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'AoE-Followup'],
    preferredTerrain: 'Bush-Ambush',
  },
  sora: {
    basicAttackRangeYards: 2.5,
    pokeRangeUnits: 120,
    engageRangeUnits: 168,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Shifting Cloud Stance Dash → Agile Martial Burst Chain → Gap-Closer Finisher',
    comboBurstSec: 1.4,
    ccDurationSec: 1.1,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'AoE-Followup'],
    preferredTerrain: 'River-Open',
  },
  obsidia: {
    basicAttackRangeYards: 5.8,
    pokeRangeUnits: 162,
    engageRangeUnits: 135,
    rangeTier: 'Long-Range',
    signatureCombo: 'Stack Bone Shards + S1 Abyssal Bone Needle → S2 Shadowmeld Zip → Ult Hunt of Bone Anti-Dash Tether',
    comboBurstSec: 2.0,
    ccDurationSec: 1.1,
    ccType: 'Displacement-Hook',
    comboRoles: ['Poke-Artillery', 'Anti-Engage', 'Dive-Finisher'],
    preferredTerrain: 'Open-Lane',
  },
  marcel: {
    basicAttackRangeYards: 4.5,
    pokeRangeUnits: 158,
    engageRangeUnits: 148,
    rangeTier: 'Long-Range',
    signatureCombo: 'Clemar Platinum Snap Freeze + Ally Shield → S1 Framed Moment → Ult Projectile-Pause & Zone Freeze',
    comboBurstSec: 1.8,
    ccDurationSec: 2.1,
    ccType: 'Stun-Knockup',
    comboRoles: ['AoE-Setter', 'Anti-Engage'],
    preferredTerrain: 'Tight-Choke',
  },
  zetian: {
    basicAttackRangeYards: 5.4,
    pokeRangeUnits: 224,
    engageRangeUnits: 135,
    rangeTier: 'Artillery',
    signatureCombo: 'Celestial AoE Zone Traps → High-Ground Magic Barrage → Global Divine Retribution Ult',
    comboBurstSec: 1.9,
    ccDurationSec: 1.3,
    ccType: 'Stun-Knockup',
    comboRoles: ['AoE-Followup', 'Poke-Artillery', 'Global-Drop'],
    preferredTerrain: 'Tight-Choke',
  },
  kalea: {
    basicAttackRangeYards: 2.3,
    pokeRangeUnits: 94,
    engageRangeUnits: 170,
    rangeTier: 'Melee',
    signatureCombo: 'S2 Wall-Leap → Ult Tsunami Slam Kidnap → Combat Heal Loop for Nearby Allies',
    comboBurstSec: 1.4,
    ccDurationSec: 2.4,
    ccType: 'Displacement-Hook',
    wallPinOrJump: true,
    comboRoles: ['Pickoff-Hook', 'AoE-Setter', 'Wall-Combo'],
    preferredTerrain: 'Wall-Dense',
  },
  lukas: {
    basicAttackRangeYards: 2.4,
    pokeRangeUnits: 110,
    engageRangeUnits: 155,
    rangeTier: 'Melee',
    signatureCombo: 'Ult Sacred Beast → S2 Flash Step → S1 Stun Shockwave',
    comboBurstSec: 1.7,
    ccDurationSec: 1.5,
    ccType: 'Stun-Knockup',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'Dive-Finisher'],
    preferredTerrain: 'Tight-Choke',
  },
  suyou: {
    basicAttackRangeYards: 2.4,
    pokeRangeUnits: 130,
    engageRangeUnits: 175,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Hold S1 Blade Surge Stun → Hold S2 Soul Sever Execute → S3 Tap',
    comboBurstSec: 1.3,
    ccDurationSec: 1.0,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'Pickoff-Hook'],
    preferredTerrain: 'Bush-Ambush',
  },
  zhuxin: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 178,
    engageRangeUnits: 152,
    rangeTier: 'Long-Range',
    signatureCombo: 'Ult Crimson Beacon Blink → Hold S2 Lantern Lift + Toss into Team',
    comboBurstSec: 2.2,
    ccDurationSec: 2.2,
    ccType: 'Displacement-Hook',
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'AoE-Followup', 'Poke-Artillery'],
    preferredTerrain: 'Tight-Choke',
  },

  // === HYPER-MOBILITY & DIVE ASSASSINS ===
  fanny: {
    basicAttackRangeYards: 2.0,
    pokeRangeUnits: 120,
    engageRangeUnits: 265,
    rangeTier: 'Melee',
    signatureCombo: 'Double Steel Cable → S1 Tornado Strike → Ult Cut Throat → Cable Out',
    comboBurstSec: 0.9,
    ccDurationSec: 0,
    ccType: 'None',
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'Wall-Combo'],
    preferredTerrain: 'Wall-Dense',
  },
  ling: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 112,
    engageRangeUnits: 235,
    rangeTier: 'Melee',
    signatureCombo: 'Wall S1 → S2 Defiant Sword → Ult Tempest of Blades (4-Sword Reset)',
    comboBurstSec: 1.5,
    ccDurationSec: 1.0,
    ccType: 'Stun-Knockup',
    hasUntargetable: true,
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'Wall-Combo'],
    preferredTerrain: 'Wall-Dense',
  },
  hayabusa: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 132,
    engageRangeUnits: 195,
    rangeTier: 'Short-Mid',
    signatureCombo: 'S2 Quad Shadow → S1 4-Mark Shuriken → Ult Ougi: Shadow Kill → Blink Out',
    comboBurstSec: 1.2,
    ccDurationSec: 0.4,
    ccType: 'Soft-Slow',
    hasUntargetable: true,
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'Pickoff-Hook'],
    preferredTerrain: 'Open-Lane',
  },
  joy: {
    basicAttackRangeYards: 2.1,
    pokeRangeUnits: 105,
    engageRangeUnits: 198,
    rangeTier: 'Melee',
    signatureCombo: 'S1 Crystal → 4-Beat S2 Dash Chain → Ult Ha, Electrifying Beats!',
    comboBurstSec: 1.6,
    ccDurationSec: 0,
    ccType: 'None',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'AoE-Followup'],
    preferredTerrain: 'River-Open',
  },
  lancelot: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 118,
    engageRangeUnits: 192,
    rangeTier: 'Melee',
    signatureCombo: 'S1 Puncture 4-Stack → S2 Thorned Rose (i-frame) → Ult Phantom Execution',
    comboBurstSec: 1.2,
    ccDurationSec: 0.4,
    ccType: 'Soft-Slow',
    hasUntargetable: true,
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher'],
    preferredTerrain: 'Open-Lane',
  },
  nolan: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 122,
    engageRangeUnits: 185,
    rangeTier: 'Melee',
    signatureCombo: 'S2 Dash → S1 Rift Pull → Ult Fracture Cleanse + 3-Rift Detonate',
    comboBurstSec: 1.0,
    ccDurationSec: 0.7,
    ccType: 'Soft-Slow',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'Pickoff-Hook'],
    preferredTerrain: 'Bush-Ambush',
  },
  gusion: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 148,
    engageRangeUnits: 175,
    rangeTier: 'Short-Mid',
    signatureCombo: 'S1 Dagger Tag → S2 5-Dagger → Ult Reset → S2 → S1 Pull Burst',
    comboBurstSec: 0.9,
    ccDurationSec: 0.4,
    ccType: 'Soft-Slow',
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'Pickoff-Hook'],
    preferredTerrain: 'Bush-Ambush',
  },
  saber: {
    basicAttackRangeYards: 2.1,
    pokeRangeUnits: 100,
    engageRangeUnits: 158,
    rangeTier: 'Melee',
    signatureCombo: 'S1 Orbiting Swords → S2 Charge → Ult Triple Sweep One-Shot',
    comboBurstSec: 0.8,
    ccDurationSec: 1.4,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['Pickoff-Hook', 'Dive-Finisher'],
    preferredTerrain: 'Bush-Ambush',
  },
  helcurt: {
    basicAttackRangeYards: 2.1,
    pokeRangeUnits: 112,
    engageRangeUnits: 185,
    rangeTier: 'Melee',
    signatureCombo: 'Ult Dark Night Falls Blind → S1 Terrify Blink → 5-Stinger S2 Delete',
    comboBurstSec: 0.8,
    ccDurationSec: 1.1,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['Pickoff-Hook', 'Dive-Finisher', 'Global-Drop'],
    preferredTerrain: 'Bush-Ambush',
  },
  natalia: {
    basicAttackRangeYards: 2.1,
    pokeRangeUnits: 85,
    engageRangeUnits: 165,
    rangeTier: 'Melee',
    signatureCombo: 'Camouflage Ambush Silence → S2 Smoke Immunity → Ult Backstab',
    comboBurstSec: 1.0,
    ccDurationSec: 0.8,
    ccType: 'Soft-Slow',
    wallPinOrJump: true,
    comboRoles: ['Pickoff-Hook', 'Dive-Finisher'],
    preferredTerrain: 'Bush-Ambush',
  },
  benedetta: {
    basicAttackRangeYards: 2.3,
    pokeRangeUnits: 115,
    engageRangeUnits: 190,
    rangeTier: 'Melee',
    signatureCombo: 'Passive Dash → Ult Alecto: Final Blow → Petrify → S2 Parry Stun',
    comboBurstSec: 1.5,
    ccDurationSec: 1.5,
    ccType: 'Stun-Knockup',
    hasUntargetable: true,
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'AoE-Followup'],
    preferredTerrain: 'Tight-Choke',
  },

  // === SIGNATURE SETTER TANKS, SUPPRESS & GLOBAL PLAYMAKERS ===
  tigreal: {
    basicAttackRangeYards: 2.1,
    pokeRangeUnits: 92,
    engageRangeUnits: 132,
    rangeTier: 'Melee',
    signatureCombo: 'Conceal + Flicker → Implosion (Ult) 5-Man Pull → S2 Sacred Hammer Push',
    comboBurstSec: 1.5,
    ccDurationSec: 3.0,
    ccType: 'Stun-Knockup',
    comboRoles: ['AoE-Setter', 'Anti-Engage'],
    preferredTerrain: 'Tight-Choke',
  },
  atlas: {
    basicAttackRangeYards: 2.1,
    pokeRangeUnits: 88,
    engageRangeUnits: 158,
    rangeTier: 'Melee',
    signatureCombo: 'Conceal + S2 Eject + Flicker → Fatal Links (Ult) Multi-Slam',
    comboBurstSec: 1.3,
    ccDurationSec: 2.8,
    ccType: 'Displacement-Hook',
    hasCcImmunity: true,
    comboRoles: ['AoE-Setter'],
    preferredTerrain: 'Tight-Choke',
  },
  khufra: {
    basicAttackRangeYards: 2.1,
    pokeRangeUnits: 105,
    engageRangeUnits: 185,
    rangeTier: 'Melee',
    signatureCombo: 'Bush Charge S1 Tyrant Revenge → S2 Bouncing Ball Anti-Dash → Ult Wall Slam',
    comboBurstSec: 1.6,
    ccDurationSec: 2.7,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'Anti-Engage', 'Wall-Combo'],
    preferredTerrain: 'Wall-Dense',
  },
  franco: {
    basicAttackRangeYards: 2.1,
    pokeRangeUnits: 172,
    engageRangeUnits: 178,
    rangeTier: 'Short-Mid',
    signatureCombo: 'S1 Iron Hook / Flicker → Ult Bloody Hunt (1.8s Unpurifiable Suppress)',
    comboBurstSec: 1.8,
    ccDurationSec: 2.5,
    ccType: 'Suppress',
    comboRoles: ['Pickoff-Hook', 'Suppress-Lock', 'Anti-Engage'],
    preferredTerrain: 'Bush-Ambush',
  },
  kaja: {
    basicAttackRangeYards: 3.4,
    pokeRangeUnits: 128,
    engageRangeUnits: 196,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Patch 2.1.95 Revamp: S2 Soaring Wings Wall-Flight Knockup → Ult Divine Binding AoE Restraint Lasso Drag → S1 Ring of Order Heal',
    comboBurstSec: 1.6,
    ccDurationSec: 2.2,
    ccType: 'Displacement-Hook',
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'Pickoff-Hook', 'Anti-Engage'],
    preferredTerrain: 'Tight-Choke',
  },
  barats: {
    basicAttackRangeYards: 2.5,
    pokeRangeUnits: 108,
    engageRangeUnits: 122,
    rangeTier: 'Melee',
    signatureCombo: '10-Stack S2 Missile Pull → Ult Detona’s Welcome (Suppress Wall Spit)',
    comboBurstSec: 2.0,
    ccDurationSec: 2.3,
    ccType: 'Suppress',
    hasCcImmunity: true,
    comboRoles: ['Suppress-Lock', 'Wall-Combo', 'AoE-Setter'],
    preferredTerrain: 'Wall-Dense',
  },
  minotaur: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 85,
    engageRangeUnits: 138,
    rangeTier: 'Melee',
    signatureCombo: 'Flicker + S1 Despair Stomp → Ult Minoan Fury 3x Knockup → S2 Heal',
    comboBurstSec: 1.9,
    ccDurationSec: 2.6,
    ccType: 'Stun-Knockup',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'Shield-Save', 'Anti-Engage'],
    preferredTerrain: 'Tight-Choke',
  },
  grock: {
    basicAttackRangeYards: 2.3,
    pokeRangeUnits: 112,
    engageRangeUnits: 158,
    rangeTier: 'Melee',
    signatureCombo: 'Revamped Bastion of Stone (All-Skill CC-Immune): S2 Earthen Rampart Pull-Wall → Ult Tectonic Charge Shockwave → Instant S1 Mighty Swing Wall-Knockup',
    comboBurstSec: 1.4,
    ccDurationSec: 2.2,
    ccType: 'Stun-Knockup',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'Wall-Combo', 'Anti-Engage'],
    preferredTerrain: 'Wall-Dense',
  },
  chou: {
    basicAttackRangeYards: 2.1,
    pokeRangeUnits: 90,
    engageRangeUnits: 162,
    rangeTier: 'Melee',
    signatureCombo: 'S1 3rd Knockup + Flicker → Ult The Way of Dragon Kick into Team',
    comboBurstSec: 1.4,
    ccDurationSec: 2.3,
    ccType: 'Displacement-Hook',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['Pickoff-Hook', 'Anti-Engage'],
    preferredTerrain: 'Bush-Ambush',
  },
  ruby: {
    basicAttackRangeYards: 2.6,
    pokeRangeUnits: 112,
    engageRangeUnits: 136,
    rangeTier: 'Melee',
    signatureCombo: 'Ult I’m Offended! + Flicker Back-Hook → S2 Don’t Run, Wolf King! Stun',
    comboBurstSec: 1.4,
    ccDurationSec: 2.2,
    ccType: 'Displacement-Hook',
    comboRoles: ['AoE-Setter', 'Anti-Engage', 'Pickoff-Hook'],
    preferredTerrain: 'Tight-Choke',
  },
  chip: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 105,
    engageRangeUnits: 255,
    rangeTier: 'Melee',
    signatureCombo: 'Beacon Portal Flank → Ult Shortcut 5-Man Drop → S1 Crash Stun',
    comboBurstSec: 1.5,
    ccDurationSec: 1.6,
    ccType: 'Stun-Knockup',
    comboRoles: ['Global-Drop', 'AoE-Setter', 'Pickoff-Hook'],
    preferredTerrain: 'River-Open',
  },
  mathilda: {
    basicAttackRangeYards: 4.5,
    pokeRangeUnits: 145,
    engageRangeUnits: 195,
    rangeTier: 'Short-Mid',
    signatureCombo: 'S1 Soul Bloom → Ult Circling Eagle Lock-On → S2 Guiding Wind Taxi',
    comboBurstSec: 1.7,
    ccDurationSec: 1.2,
    ccType: 'Stun-Knockup',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['Global-Drop', 'Shield-Save', 'Pickoff-Hook'],
    preferredTerrain: 'River-Open',
  },
  angela: {
    basicAttackRangeYards: 5.0,
    pokeRangeUnits: 148,
    engageRangeUnits: 250,
    rangeTier: 'Long-Range',
    signatureCombo: 'Ult Heartguard Global Shield on Diver → S2 Puppet String Immobilize',
    comboBurstSec: 2.0,
    ccDurationSec: 1.5,
    ccType: 'Stun-Knockup',
    comboRoles: ['Global-Drop', 'Shield-Save'],
    preferredTerrain: 'River-Open',
  },
  diggie: {
    basicAttackRangeYards: 4.8,
    pokeRangeUnits: 150,
    engageRangeUnits: 118,
    rangeTier: 'Long-Range',
    signatureCombo: 'Ult Time Journey Team CC-Cleanse + Shield → S2 Reverse Time Pull-Back',
    comboBurstSec: 2.0,
    ccDurationSec: 1.3,
    ccType: 'Displacement-Hook',
    hasCcImmunity: true,
    comboRoles: ['Anti-Engage', 'Shield-Save'],
    preferredTerrain: 'Tight-Choke',
  },
  faramis: {
    basicAttackRangeYards: 4.8,
    pokeRangeUnits: 138,
    engageRangeUnits: 132,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Ult Cult Altar Team Death-Save → S1 Shadow Pull → S2 Ghost Bursters',
    comboBurstSec: 1.8,
    ccDurationSec: 1.2,
    ccType: 'Displacement-Hook',
    wallPinOrJump: true,
    comboRoles: ['Shield-Save', 'Anti-Engage', 'AoE-Followup'],
    preferredTerrain: 'Tight-Choke',
  },
  estes: {
    basicAttackRangeYards: 4.8,
    pokeRangeUnits: 128,
    engageRangeUnits: 95,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Ult Blessing of Moon Goddess → Linked S1 Sustain + S2 Slow Ring',
    comboBurstSec: 2.6,
    ccDurationSec: 1.2,
    ccType: 'Soft-Slow',
    comboRoles: ['Shield-Save', 'Anti-Engage'],
    preferredTerrain: 'Tight-Choke',
  },
  floryn: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 148,
    engageRangeUnits: 230,
    rangeTier: 'Long-Range',
    signatureCombo: 'Global Ult Bloom Anti-Heal-Immune Heal → S2 Sprout AoE Stun',
    comboBurstSec: 2.0,
    ccDurationSec: 1.2,
    ccType: 'Stun-Knockup',
    comboRoles: ['Global-Drop', 'Shield-Save'],
    preferredTerrain: 'Open-Lane',
  },
  lolita: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 92,
    engageRangeUnits: 135,
    rangeTier: 'Melee',
    signatureCombo: 'S2 Guardian Reflection Projectile Shield → Bush Ult Noumenon Blast + Flicker',
    comboBurstSec: 2.0,
    ccDurationSec: 2.6,
    ccType: 'Stun-Knockup',
    comboRoles: ['Anti-Engage', 'AoE-Setter', 'Shield-Save'],
    preferredTerrain: 'Tight-Choke',
  },
  johnson: {
    basicAttackRangeYards: 2.1,
    pokeRangeUnits: 95,
    engageRangeUnits: 270,
    rangeTier: 'Melee',
    signatureCombo: 'Ult Rapid Touchdown + Passenger Crash → S1 Wrench Stun + S2 Electromag',
    comboBurstSec: 1.4,
    ccDurationSec: 2.4,
    ccType: 'Stun-Knockup',
    comboRoles: ['Global-Drop', 'AoE-Setter'],
    preferredTerrain: 'Open-Lane',
  },

  // === ARTILLERY, POKE & BURST MAGES ===
  novaria: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 275,
    engageRangeUnits: 165,
    rangeTier: 'Artillery',
    signatureCombo: 'Ult Astral Echo Vision + Hitbox Expand → Max-Range S2 Astral Recall Snipe',
    comboBurstSec: 1.5,
    ccDurationSec: 0.6,
    ccType: 'Soft-Slow',
    wallPinOrJump: true,
    comboRoles: ['Poke-Artillery', 'AoE-Followup'],
    preferredTerrain: 'Open-Lane',
  },
  pharsa: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 255,
    engageRangeUnits: 170,
    rangeTier: 'Artillery',
    signatureCombo: 'S1 Curse of Crow → S2 Stun → Ult Feathered Air Strike 4-Bomb Barrage',
    comboBurstSec: 1.8,
    ccDurationSec: 1.2,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['Poke-Artillery', 'AoE-Followup'],
    preferredTerrain: 'Tight-Choke',
  },
  yve: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 242,
    engageRangeUnits: 125,
    rangeTier: 'Artillery',
    signatureCombo: 'S2 Void Crystal Slow → Ult Real World Manipulation 5x5 Zone Lockdown',
    comboBurstSec: 2.2,
    ccDurationSec: 1.8,
    ccType: 'Soft-Slow',
    comboRoles: ['Poke-Artillery', 'AoE-Followup'],
    preferredTerrain: 'Tight-Choke',
  },
  xavier: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 265,
    engageRangeUnits: 120,
    rangeTier: 'Artillery',
    signatureCombo: 'S1→S2 Mystic Field Wide Immobilize → Global Ult Dawning Light Snipe',
    comboBurstSec: 1.4,
    ccDurationSec: 1.5,
    ccType: 'Stun-Knockup',
    comboRoles: ['Poke-Artillery', 'AoE-Followup', 'Global-Drop'],
    preferredTerrain: 'Tight-Choke',
  },
  luo_yi: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 192,
    engageRangeUnits: 245,
    rangeTier: 'Long-Range',
    signatureCombo: 'Ult Diversion 5-Man Flank Teleport → Yin/Yang S1-S2 Pull + AoE Detonate',
    comboBurstSec: 1.3,
    ccDurationSec: 1.6,
    ccType: 'Displacement-Hook',
    comboRoles: ['Global-Drop', 'AoE-Setter', 'AoE-Followup'],
    preferredTerrain: 'Tight-Choke',
  },
  valentina: {
    basicAttackRangeYards: 5.0,
    pokeRangeUnits: 158,
    engageRangeUnits: 162,
    rangeTier: 'Long-Range',
    signatureCombo: 'S2 Double Dash → S1 Terrify Fear → Stolen Enemy Game-Changer Ult',
    comboBurstSec: 1.5,
    ccDurationSec: 1.4,
    ccType: 'Stun-Knockup',
    comboRoles: ['AoE-Followup', 'Anti-Engage'],
    preferredTerrain: 'River-Open',
  },
  kagura: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 185,
    engageRangeUnits: 155,
    rangeTier: 'Long-Range',
    signatureCombo: 'S1 Umbrella → Ult Yin Yang Overturn → S1 → S2 Blink → Ult Pull → S2 Out',
    comboBurstSec: 1.1,
    ccDurationSec: 1.5,
    ccType: 'Displacement-Hook',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['Pickoff-Hook', 'AoE-Followup'],
    preferredTerrain: 'Bush-Ambush',
  },
  kadita: {
    basicAttackRangeYards: 4.5,
    pokeRangeUnits: 145,
    engageRangeUnits: 185,
    rangeTier: 'Short-Mid',
    signatureCombo: 'S1 Ocean Ode CC-Immune Surf → Petrify + S2 Knockup → Ult Rough Waves',
    comboBurstSec: 1.0,
    ccDurationSec: 1.9,
    ccType: 'Stun-Knockup',
    hasUntargetable: true,
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['Pickoff-Hook', 'AoE-Followup', 'Dive-Finisher'],
    preferredTerrain: 'Bush-Ambush',
  },
  selena: {
    basicAttackRangeYards: 4.8,
    pokeRangeUnits: 245,
    engageRangeUnits: 195,
    rangeTier: 'Artillery',
    signatureCombo: 'Long-Range S2 Abyssal Arrow (3s Stun) → Abyssal Dash S1-S2 Execute',
    comboBurstSec: 1.3,
    ccDurationSec: 3.0,
    ccType: 'Stun-Knockup',
    comboRoles: ['Pickoff-Hook', 'Poke-Artillery'],
    preferredTerrain: 'Bush-Ambush',
  },
  vexana: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 185,
    engageRangeUnits: 122,
    rangeTier: 'Long-Range',
    signatureCombo: 'S1 Deathly Grasp Terrify → Ult Eternal Guard Lord Knockup → S2 Burst',
    comboBurstSec: 1.4,
    ccDurationSec: 2.0,
    ccType: 'Stun-Knockup',
    comboRoles: ['AoE-Followup', 'Anti-Engage'],
    preferredTerrain: 'Tight-Choke',
  },
  aurora: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 175,
    engageRangeUnits: 120,
    rangeTier: 'Long-Range',
    signatureCombo: 'S2 Frosty Breeze Freeze → Ult Frigid Glacier AoE Freeze → S1 Burst',
    comboBurstSec: 1.3,
    ccDurationSec: 2.3,
    ccType: 'Stun-Knockup',
    comboRoles: ['AoE-Followup', 'AoE-Setter', 'Anti-Engage'],
    preferredTerrain: 'Tight-Choke',
  },
  odette: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 172,
    engageRangeUnits: 138,
    rangeTier: 'Long-Range',
    signatureCombo: 'S2 Blue Nova Immobilize → Ult Swan Song (Flicker/Johnson Choke Nuke)',
    comboBurstSec: 2.4,
    ccDurationSec: 1.5,
    ccType: 'Stun-Knockup',
    comboRoles: ['AoE-Followup'],
    preferredTerrain: 'Tight-Choke',
  },
  lylia: {
    basicAttackRangeYards: 5.0,
    pokeRangeUnits: 168,
    engageRangeUnits: 128,
    rangeTier: 'Long-Range',
    signatureCombo: 'S2+S1 Shadow Energy Chain Slows → Ult Black Shoes Full HP Reset',
    comboBurstSec: 2.0,
    ccDurationSec: 1.2,
    ccType: 'Soft-Slow',
    comboRoles: ['Poke-Artillery', 'Anti-Engage'],
    preferredTerrain: 'Tight-Choke',
  },
  harith: {
    basicAttackRangeYards: 4.8,
    pokeRangeUnits: 148,
    engageRangeUnits: 165,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Ult Zaman Force → Infinite S2 Chrono Dash Shield + Enhanced AA Spam',
    comboBurstSec: 2.2,
    ccDurationSec: 1.0,
    ccType: 'Soft-Slow',
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'AoE-Followup'],
    preferredTerrain: 'River-Open',
  },
  lunox: {
    basicAttackRangeYards: 5.0,
    pokeRangeUnits: 155,
    engageRangeUnits: 145,
    rangeTier: 'Long-Range',
    signatureCombo: 'Dark Ult Chaos Assault Tank-Shred → Light Ult Brilliance Invulnerable Escape',
    comboBurstSec: 1.8,
    ccDurationSec: 0.5,
    ccType: 'Soft-Slow',
    hasUntargetable: true,
    comboRoles: ['AoE-Followup'],
    preferredTerrain: 'River-Open',
  },
  cecilion: {
    basicAttackRangeYards: 5.4,
    pokeRangeUnits: 215,
    engageRangeUnits: 112,
    rangeTier: 'Artillery',
    signatureCombo: 'S2 Sanguine Claws Pull → Stacked S1 Bat Impact Nukes + Ult Bats Feast',
    comboBurstSec: 1.8,
    ccDurationSec: 1.2,
    ccType: 'Displacement-Hook',
    comboRoles: ['Poke-Artillery', 'AoE-Followup'],
    preferredTerrain: 'Open-Lane',
  },
  valir: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 175,
    engageRangeUnits: 122,
    rangeTier: 'Long-Range',
    signatureCombo: 'Ult Vengeance Flame Purify → S2 Searing Torrent Knockback → S1 Stun Chain',
    comboBurstSec: 2.0,
    ccDurationSec: 1.8,
    ccType: 'Displacement-Hook',
    hasCcImmunity: true,
    comboRoles: ['Anti-Engage', 'Poke-Artillery'],
    preferredTerrain: 'Tight-Choke',
  },
  eudora: {
    basicAttackRangeYards: 5.0,
    pokeRangeUnits: 158,
    engageRangeUnits: 136,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Patch 2.1.47 Revamp: Superconductor Mark → S2 AoE Bounce-Stun + Magic DEF Shred → Ult Thunder’s Wrath AoE Thunderburst → S1 Lightning Chain (+40% MS)',
    comboBurstSec: 0.9,
    ccDurationSec: 1.3,
    ccType: 'Stun-Knockup',
    comboRoles: ['Pickoff-Hook', 'AoE-Followup'],
    preferredTerrain: 'Bush-Ambush',
  },

  // === MARKSMEN & GOLD CARRIES ===
  granger: {
    basicAttackRangeYards: 5.8,
    pokeRangeUnits: 230,
    engageRangeUnits: 148,
    rangeTier: 'Artillery',
    signatureCombo: 'Revamped Demonic Energy: Rapid S1 Rhapsody → S2 Rondo Energy Refill → Chained Death Sonata Artillery',
    comboBurstSec: 1.7,
    ccDurationSec: 0.4,
    ccType: 'Soft-Slow',
    wallPinOrJump: true,
    comboRoles: ['Poke-Artillery', 'AoE-Followup'],
    preferredTerrain: 'Open-Lane',
  },
  beatrix: {
    basicAttackRangeYards: 6.2,
    pokeRangeUnits: 238,
    engageRangeUnits: 138,
    rangeTier: 'Artillery',
    signatureCombo: 'Renner Sniper Poke → Swap Nibiru/Bennett Ult AoE Shred (or Wesker Ambush)',
    comboBurstSec: 1.5,
    ccDurationSec: 0,
    ccType: 'None',
    comboRoles: ['Poke-Artillery', 'AoE-Followup'],
    preferredTerrain: 'Open-Lane',
  },
  claude: {
    basicAttackRangeYards: 5.4,
    pokeRangeUnits: 145,
    engageRangeUnits: 185,
    rangeTier: 'Long-Range',
    signatureCombo: '10-Stack S1 → S2 Battle Mirror Dive → Ult Blazing Duet Shred → S2 Snap Back',
    comboBurstSec: 2.4,
    ccDurationSec: 0.4,
    ccType: 'Soft-Slow',
    wallPinOrJump: true,
    comboRoles: ['AoE-Followup', 'Dive-Finisher'],
    preferredTerrain: 'Open-Lane',
  },
  moskov: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 148,
    engageRangeUnits: 225,
    rangeTier: 'Long-Range',
    signatureCombo: 'Global Ult Spear Teleport → S1 Abyss Walker Dash → S2 Wall-Pin Stun',
    comboBurstSec: 1.8,
    ccDurationSec: 1.6,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['Global-Drop', 'Wall-Combo', 'Dive-Finisher'],
    preferredTerrain: 'Wall-Dense',
  },
  wanwan: {
    basicAttackRangeYards: 5.4,
    pokeRangeUnits: 148,
    engageRangeUnits: 155,
    rangeTier: 'Long-Range',
    signatureCombo: 'S1 Swallow Path → Break 3 Weaknesses → Ult Crossbow of Tang (Untargetable)',
    comboBurstSec: 2.3,
    ccDurationSec: 0.8,
    ccType: 'Stun-Knockup',
    hasUntargetable: true,
    hasCcImmunity: true,
    comboRoles: ['AoE-Followup', 'Anti-Engage'],
    preferredTerrain: 'Open-Lane',
  },
  layla: {
    basicAttackRangeYards: 7.6,
    pokeRangeUnits: 235,
    engageRangeUnits: 102,
    rangeTier: 'Artillery',
    signatureCombo: 'S1 Malefic Bomb Range Boost → Max-Range AA Kite → Ult Destruction Rush',
    comboBurstSec: 2.2,
    ccDurationSec: 0.6,
    ccType: 'Soft-Slow',
    comboRoles: ['Poke-Artillery'],
    preferredTerrain: 'Open-Lane',
  },
  lesley: {
    basicAttackRangeYards: 6.4,
    pokeRangeUnits: 222,
    engageRangeUnits: 112,
    rangeTier: 'Artillery',
    signatureCombo: 'S1 Camouflage True-Dmg Crit → S2 Knockback → Ult Ultimate Snipe Vision',
    comboBurstSec: 1.7,
    ccDurationSec: 0.5,
    ccType: 'Displacement-Hook',
    comboRoles: ['Poke-Artillery', 'Pickoff-Hook'],
    preferredTerrain: 'Open-Lane',
  },
  brody: {
    basicAttackRangeYards: 5.8,
    pokeRangeUnits: 175,
    engageRangeUnits: 132,
    rangeTier: 'Long-Range',
    signatureCombo: 'S1 Abyss Impact + 4 Stacks → S2 Corrosive Stun → Ult Torn-Apart Memory Execute',
    comboBurstSec: 1.6,
    ccDurationSec: 1.0,
    ccType: 'Stun-Knockup',
    comboRoles: ['Pickoff-Hook', 'Poke-Artillery'],
    preferredTerrain: 'Open-Lane',
  },
  melissa: {
    basicAttackRangeYards: 5.6,
    pokeRangeUnits: 162,
    engageRangeUnits: 122,
    rangeTier: 'Long-Range',
    signatureCombo: 'S2 Muddles Doll Link → S1 Dash ASpd → Ult Go Away! Anti-Dive Dome',
    comboBurstSec: 2.2,
    ccDurationSec: 1.2,
    ccType: 'Displacement-Hook',
    comboRoles: ['Anti-Engage', 'AoE-Followup'],
    preferredTerrain: 'Open-Lane',
  },
  karrie: {
    basicAttackRangeYards: 5.0,
    pokeRangeUnits: 132,
    engageRangeUnits: 128,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Ult Speedy Lightwheel → S2 Kite Dash → Passive True-Damage Tank Shred',
    comboBurstSec: 2.1,
    ccDurationSec: 0.5,
    ccType: 'Soft-Slow',
    wallPinOrJump: true,
    comboRoles: ['Anti-Engage'],
    preferredTerrain: 'Open-Lane',
  },
  natan: {
    basicAttackRangeYards: 5.6,
    pokeRangeUnits: 168,
    engageRangeUnits: 145,
    rangeTier: 'Long-Range',
    signatureCombo: 'Ult Entropy Clone → S2 Interference Pull → S1 + Double Magic-Crit Shred',
    comboBurstSec: 1.9,
    ccDurationSec: 0.8,
    ccType: 'Displacement-Hook',
    comboRoles: ['AoE-Followup'],
    preferredTerrain: 'Open-Lane',
  },
  irithel: {
    basicAttackRangeYards: 5.8,
    pokeRangeUnits: 165,
    engageRangeUnits: 142,
    rangeTier: 'Long-Range',
    signatureCombo: 'Ult Heavy Crossbow Leap → Moving AoE Crit Barrage Kite',
    comboBurstSec: 2.0,
    ccDurationSec: 0.4,
    ccType: 'Soft-Slow',
    wallPinOrJump: true,
    comboRoles: ['AoE-Followup'],
    preferredTerrain: 'Open-Lane',
  },
  bruno: {
    basicAttackRangeYards: 5.4,
    pokeRangeUnits: 152,
    engageRangeUnits: 130,
    rangeTier: 'Long-Range',
    signatureCombo: 'Double S1 Volley Ball Crit → S2 Slide Stun → Ult Worldie Bounce',
    comboBurstSec: 1.9,
    ccDurationSec: 0.6,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['AoE-Followup'],
    preferredTerrain: 'Tight-Choke',
  },

  // === FIGHTERS & EXP PLAYMAKERS ===
  yu_zhong: {
    basicAttackRangeYards: 2.5,
    pokeRangeUnits: 118,
    engageRangeUnits: 225,
    rangeTier: 'Melee',
    signatureCombo: 'Ult Black Dragon Wall-Fly Backline → S3 Furious Dive Knockup + Petrify → S1',
    comboBurstSec: 1.9,
    ccDurationSec: 1.8,
    ccType: 'Stun-Knockup',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'Dive-Finisher'],
    preferredTerrain: 'River-Open',
  },
  phoveus: {
    basicAttackRangeYards: 2.3,
    pokeRangeUnits: 105,
    engageRangeUnits: 175,
    rangeTier: 'Melee',
    signatureCombo: 'Enemy Dash Trigger → Chain Ult Infernal Pursuit Slams + S2 Pull',
    comboBurstSec: 1.9,
    ccDurationSec: 1.2,
    ccType: 'Displacement-Hook',
    wallPinOrJump: true,
    comboRoles: ['Anti-Engage', 'Dive-Finisher'],
    preferredTerrain: 'Tight-Choke',
  },
  minsitthar: {
    basicAttackRangeYards: 2.4,
    pokeRangeUnits: 148,
    engageRangeUnits: 158,
    rangeTier: 'Short-Mid',
    signatureCombo: 'S1 Spear Pull / Flicker → Ult King’s Calling (Grounds ALL Dashes!) → S2 Stun',
    comboBurstSec: 1.6,
    ccDurationSec: 2.4,
    ccType: 'Displacement-Hook',
    comboRoles: ['Anti-Engage', 'Pickoff-Hook', 'AoE-Setter'],
    preferredTerrain: 'Tight-Choke',
  },
  arlott: {
    basicAttackRangeYards: 2.5,
    pokeRangeUnits: 108,
    engageRangeUnits: 162,
    rangeTier: 'Melee',
    signatureCombo: 'Ult Final Slash Group Sweep → Chain S2 Vengeance Mark Reset Dashes',
    comboBurstSec: 1.6,
    ccDurationSec: 1.8,
    ccType: 'Displacement-Hook',
    comboRoles: ['AoE-Setter', 'Dive-Finisher'],
    preferredTerrain: 'Tight-Choke',
  },
  cici: {
    basicAttackRangeYards: 4.0,
    pokeRangeUnits: 132,
    engageRangeUnits: 145,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Ult Curtain Call 2-Hero Tether → S1 Yo-Yo Blitz Moving Shred + S2 Bounce',
    comboBurstSec: 2.4,
    ccDurationSec: 1.4,
    ccType: 'Soft-Slow',
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'Anti-Engage'],
    preferredTerrain: 'River-Open',
  },
  fredrinn: {
    basicAttackRangeYards: 2.3,
    pokeRangeUnits: 98,
    engageRangeUnits: 132,
    rangeTier: 'Melee',
    signatureCombo: 'S2 Dash Knockup → S3 Energy Eruption AoE Taunt → Ult Appraiser’s Wrath Nuke',
    comboBurstSec: 2.1,
    ccDurationSec: 2.0,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'Anti-Engage'],
    preferredTerrain: 'Tight-Choke',
  },
  terizla: {
    basicAttackRangeYards: 2.4,
    pokeRangeUnits: 105,
    engageRangeUnits: 135,
    rangeTier: 'Melee',
    signatureCombo: 'Flicker → Ult Penalty Zone Multi-Pull → 3-Swing S2 Execution Strike',
    comboBurstSec: 2.0,
    ccDurationSec: 2.2,
    ccType: 'Displacement-Hook',
    comboRoles: ['AoE-Setter', 'AoE-Followup'],
    preferredTerrain: 'Tight-Choke',
  },
  lapu_lapu: {
    basicAttackRangeYards: 2.4,
    pokeRangeUnits: 112,
    engageRangeUnits: 162,
    rangeTier: 'Melee',
    signatureCombo: 'Ult Bravest Fighter Leap → CC-Immune S3 3-Slash Backline Cleave',
    comboBurstSec: 1.9,
    ccDurationSec: 1.4,
    ccType: 'Stun-Knockup',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'AoE-Followup'],
    preferredTerrain: 'Tight-Choke',
  },
  guinevere: {
    basicAttackRangeYards: 2.3,
    pokeRangeUnits: 125,
    engageRangeUnits: 165,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Bush S2 Spatial Migration Wall-Jump Knockup → Ult Violet Requiem (CC-Immune)',
    comboBurstSec: 1.5,
    ccDurationSec: 2.5,
    ccType: 'Stun-Knockup',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'Pickoff-Hook'],
    preferredTerrain: 'Bush-Ambush',
  },
  badang: {
    basicAttackRangeYards: 2.3,
    pokeRangeUnits: 118,
    engageRangeUnits: 148,
    rangeTier: 'Melee',
    signatureCombo: 'S2 Fist Break Wall Trap → Ult Fist Crack Endless Wall-Stun Lock',
    comboBurstSec: 1.6,
    ccDurationSec: 2.4,
    ccType: 'Stun-Knockup',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['Wall-Combo', 'AoE-Setter'],
    preferredTerrain: 'Wall-Dense',
  },
  akai: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 95,
    engageRangeUnits: 152,
    rangeTier: 'Melee',
    signatureCombo: 'S1 Headbutt Knockup → Ult Heavy Spin Wall-Pin / Pit Zone-Out',
    comboBurstSec: 2.2,
    ccDurationSec: 3.0,
    ccType: 'Displacement-Hook',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['Wall-Combo', 'Anti-Engage', 'AoE-Setter'],
    preferredTerrain: 'Wall-Dense',
  },
  baxia: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 112,
    engageRangeUnits: 195,
    rangeTier: 'Melee',
    signatureCombo: 'S1 Wheel Roll Wall-Jump Stun → Ult Tortoise’s Puissance Anti-Heal Trail',
    comboBurstSec: 2.3,
    ccDurationSec: 1.5,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'Anti-Engage'],
    preferredTerrain: 'River-Open',
  },
  hylos: {
    basicAttackRangeYards: 2.3,
    pokeRangeUnits: 105,
    engageRangeUnits: 155,
    rangeTier: 'Melee',
    signatureCombo: 'Ult Glorious Pathway Team Highway → S1 Point-Click Stun + S2 Burn Ring',
    comboBurstSec: 2.5,
    ccDurationSec: 1.5,
    ccType: 'Stun-Knockup',
    comboRoles: ['AoE-Setter', 'Anti-Engage'],
    preferredTerrain: 'River-Open',
  },
  khaleed: {
    basicAttackRangeYards: 2.4,
    pokeRangeUnits: 115,
    engageRangeUnits: 178,
    rangeTier: 'Melee',
    signatureCombo: 'Sand-Surf Flank → Ult Raging Sandstorm Backline Stun → S1 Desert Tornado',
    comboBurstSec: 1.6,
    ccDurationSec: 1.5,
    ccType: 'Stun-Knockup',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'Dive-Finisher'],
    preferredTerrain: 'River-Open',
  },
  paquito: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 98,
    engageRangeUnits: 162,
    rangeTier: 'Melee',
    signatureCombo: 'Champ Stance S2-S2-Ult-S2 Knockup One-Shot Combo',
    comboBurstSec: 1.1,
    ccDurationSec: 1.4,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'Pickoff-Hook'],
    preferredTerrain: 'Bush-Ambush',
  },
  julian: {
    basicAttackRangeYards: 2.6,
    pokeRangeUnits: 138,
    engageRangeUnits: 160,
    rangeTier: 'Short-Mid',
    signatureCombo: 'S2→S3→Enhanced S1 Scythe Burst (or S1→S2→Enhanced S3 AoE Knockup)',
    comboBurstSec: 1.1,
    ccDurationSec: 1.4,
    ccType: 'Stun-Knockup',
    hasUntargetable: true,
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'AoE-Followup'],
    preferredTerrain: 'Bush-Ambush',
  },
  yin: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 95,
    engageRangeUnits: 158,
    rangeTier: 'Melee',
    signatureCombo: 'S2 Instant Blast Stun → Ult My Turn 1v1 Domain Kidnap → Lieh Smash',
    comboBurstSec: 1.4,
    ccDurationSec: 1.6,
    ccType: 'Stun-Knockup',
    comboRoles: ['Pickoff-Hook', 'Dive-Finisher'],
    preferredTerrain: 'Bush-Ambush',
  },
  aldous: {
    basicAttackRangeYards: 2.1,
    pokeRangeUnits: 85,
    engageRangeUnits: 265,
    rangeTier: 'Melee',
    signatureCombo: 'Ult Chase Fate Global Vision + Lock-On → Stacked S1 One-Punch',
    comboBurstSec: 1.3,
    ccDurationSec: 1.2,
    ccType: 'Stun-Knockup',
    comboRoles: ['Global-Drop', 'Dive-Finisher'],
    preferredTerrain: 'Open-Lane',
  },
  // === S42 / PATCH 2.2.23 MAJOR REVAMPED HEROES ===
  popol_and_kupa: {
    basicAttackRangeYards: 5.8,
    pokeRangeUnits: 175,
    engageRangeUnits: 175,
    rangeTier: 'Long-Range',
    signatureCombo: 'Patch 2.2.23 Revamp: S2 Mount Kupa Rapid Rotate + Heal → S3 Trap Vision → Alpha Wolf S1 AoE Airborne + Turret Melt',
    comboBurstSec: 1.7,
    ccDurationSec: 1.8,
    ccType: 'Stun-Knockup',
    comboRoles: ['Pickoff-Hook', 'Poke-Artillery', 'AoE-Followup'],
    preferredTerrain: 'Bush-Ambush',
  },
  rafaela: {
    basicAttackRangeYards: 5.2,
    pokeRangeUnits: 162,
    engageRangeUnits: 132,
    rangeTier: 'Long-Range',
    signatureCombo: 'Revamped Passive Divine Resurrection (Global Ally Base Revive) + S2 Holy Healing Speed Surge → Ult Holy Baptism Line Stun',
    comboBurstSec: 1.8,
    ccDurationSec: 1.5,
    ccType: 'Stun-Knockup',
    comboRoles: ['Shield-Save', 'Anti-Engage', 'Global-Drop'],
    preferredTerrain: 'Open-Lane',
  },
  aulus: {
    basicAttackRangeYards: 2.6,
    pokeRangeUnits: 108,
    engageRangeUnits: 162,
    rangeTier: 'Melee',
    signatureCombo: 'Patch 2.1.67 Revamp: S1 Charge (2s CC-Immune) → S2 Fan Slash + Recast Forward Dash → 4-Stack Fighting Spirit %Max-HP Slam → Ult Cleaving Axe 4-Strike Finisher',
    comboBurstSec: 1.6,
    ccDurationSec: 0.6,
    ccType: 'Soft-Slow',
    hasCcImmunity: true,
    comboRoles: ['Dive-Finisher', 'AoE-Followup'],
    preferredTerrain: 'River-Open',
  },
  masha: {
    basicAttackRangeYards: 2.3,
    pokeRangeUnits: 92,
    engageRangeUnits: 182,
    rangeTier: 'Melee',
    signatureCombo: 'S42 Revamp: 3-HP Bar S2 Dash Reset → Wound-Break Feral State Cleave → Ult Savage Maul Stun',
    comboBurstSec: 1.4,
    ccDurationSec: 1.3,
    ccType: 'Stun-Knockup',
    hasCcImmunity: true,
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'Anti-Engage'],
    preferredTerrain: 'Bush-Ambush',
  },
  alice: {
    basicAttackRangeYards: 4.0,
    pokeRangeUnits: 145,
    engageRangeUnits: 178,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Revamped No-Mana Tank-Mage: S1 Blood Orb Blink → S2 Root → Continuous Blood-Drain Ult + Winter Crown',
    comboBurstSec: 2.3,
    ccDurationSec: 1.4,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['AoE-Setter', 'AoE-Followup'],
    preferredTerrain: 'Tight-Choke',
  },
  kimmy: {
    basicAttackRangeYards: 5.6,
    pokeRangeUnits: 185,
    engageRangeUnits: 160,
    rangeTier: 'Long-Range',
    signatureCombo: 'Revamped ASpd→Magic Power: S1 Anti-Grav Wall-Flight → Starlium Piercing Spray → Grouping CC Ult',
    comboBurstSec: 2.1,
    ccDurationSec: 1.2,
    ccType: 'Displacement-Hook',
    wallPinOrJump: true,
    comboRoles: ['Poke-Artillery', 'AoE-Followup'],
    preferredTerrain: 'Wall-Dense',
  },
  hanzo: {
    basicAttackRangeYards: 2.4,
    pokeRangeUnits: 135,
    engageRangeUnits: 235,
    rangeTier: 'Short-Mid',
    signatureCombo: 'Revamped Safe-Body Hanekage Ghost Dive → S2 Shadow-Step Untargetable → Ame no Habakiri Burst',
    comboBurstSec: 1.5,
    ccDurationSec: 0.9,
    ccType: 'Stun-Knockup',
    hasUntargetable: true,
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'Poke-Artillery'],
    preferredTerrain: 'Wall-Dense',
  },
  gloo: {
    basicAttackRangeYards: 2.3,
    pokeRangeUnits: 125,
    engageRangeUnits: 158,
    rangeTier: 'Melee',
    signatureCombo: 'S1+S2 Sticky Drag Chain → 5-Stack Ult Grab-Grab Attach Hostage Carry into Ally Turret/Team',
    comboBurstSec: 2.2,
    ccDurationSec: 2.2,
    ccType: 'Displacement-Hook',
    comboRoles: ['Pickoff-Hook', 'AoE-Setter'],
    preferredTerrain: 'Tight-Choke',
  },
  freya: {
    basicAttackRangeYards: 2.2,
    pokeRangeUnits: 92,
    engageRangeUnits: 156,
    rangeTier: 'Melee',
    signatureCombo: 'Ult Valkyrie Descent Shield → S1 Leap Pull → Chain S2 Shield-Bash Stun Brawl',
    comboBurstSec: 1.6,
    ccDurationSec: 1.4,
    ccType: 'Stun-Knockup',
    wallPinOrJump: true,
    comboRoles: ['Dive-Finisher', 'AoE-Followup'],
    preferredTerrain: 'Tight-Choke',
  },
};

/**
 * Returns the hero's real MLBB Combat Profile (skill ranges, signature combo,
 * CC type, untargetable/CC-immunity flags, and preferred terrain).
 * Dynamically adapts to live in-game state (Flicker ready, Ult CD, Lv < 4, Malefic Gun!).
 */
export function getHeroCombatProfile(
  hero: Hero | null,
  opts?: {
    battleSpell?: string;
    spellReady?: boolean;
    ultReady?: boolean;
    level?: number;
    liveItems?: string[];
  }
): HeroCombatProfile {
  const spellReady = opts?.spellReady ?? true;
  const ultReady = opts?.ultReady ?? true;
  const level = opts?.level ?? 8;
  const liveItems = opts?.liveItems ?? [];
  const hasFlickerReady = opts?.battleSpell === 'Flicker' && spellReady;
  const hasMaleficGun = liveItems.includes('Malefic Gun');

  if (!hero) {
    return {
      basicAttackRangeYards: 3.5,
      pokeRangeUnits: 120,
      engageRangeUnits: 120,
      rangeTier: 'Short-Mid',
      signatureCombo: 'Standard Skill Rotation',
      comboBurstSec: 2.0,
      ccDurationSec: 0.8,
      ccType: 'Soft-Slow',
      hasUntargetable: false,
      hasCcImmunity: false,
      wallPinOrJump: false,
      comboRoles: [],
      preferredTerrain: 'River-Open',
    };
  }

  const seed = HERO_COMBAT_SEEDS[hero.id];
  const primaryRole = hero.roles[0];

  let profile: HeroCombatProfile;

  if (seed) {
    profile = {
      basicAttackRangeYards:
        seed.basicAttackRangeYards ??
        (primaryRole === 'Marksman' ? 5.6 : primaryRole === 'Mage' ? 5.1 : 2.3),
      pokeRangeUnits: seed.pokeRangeUnits,
      engageRangeUnits: seed.engageRangeUnits,
      rangeTier:
        seed.rangeTier ??
        (seed.pokeRangeUnits >= 210
          ? 'Artillery'
          : seed.pokeRangeUnits >= 150
            ? 'Long-Range'
            : seed.pokeRangeUnits >= 115
              ? 'Short-Mid'
              : 'Melee'),
      signatureCombo: seed.signatureCombo,
      comboBurstSec: seed.comboBurstSec ?? 1.6,
      ccDurationSec: seed.ccDurationSec ?? 1.0,
      ccType: seed.ccType ?? 'Stun-Knockup',
      hasUntargetable: Boolean(seed.hasUntargetable),
      hasCcImmunity: Boolean(seed.hasCcImmunity),
      wallPinOrJump: Boolean(seed.wallPinOrJump),
      comboRoles: [...seed.comboRoles],
      preferredTerrain: seed.preferredTerrain ?? 'River-Open',
    };
  } else {
    // High-fidelity derivation for all remaining MLBB heroes from role, tags & attributes
    const isRanged =
      primaryRole === 'Marksman' || primaryRole === 'Mage' || primaryRole === 'Support';
    const isPoke = hero.tags.includes('Poke-Zone');
    const isDive = hero.tags.includes('Backline-Dive') || hero.tags.includes('High-Mobility');
    const isSetter = hero.tags.includes('Hard-Engage') || hero.tags.includes('Wombo-Combo');
    const isGlobal = hero.tags.includes('Global-Macro');

    const basicAttackRangeYards =
      primaryRole === 'Marksman'
        ? 5.5
        : primaryRole === 'Mage'
          ? 5.1
          : primaryRole === 'Support'
            ? 4.6
            : 2.3;

    const pokeRangeUnits = Math.round(
      clampVal(
        (isPoke ? 195 : isRanged ? 148 : 96) + (hero.attributes.burst - 65) * 0.45,
        85,
        245
      )
    );
    const engageRangeUnits = Math.round(
      clampVal(
        (isGlobal ? 220 : isDive ? 165 : isSetter ? 140 : 112) +
          (hero.attributes.mobility - 55) * 0.65,
        92,
        240
      )
    );

    const rangeTier: CombatRangeTier =
      pokeRangeUnits >= 205
        ? 'Artillery'
        : pokeRangeUnits >= 148
          ? 'Long-Range'
          : pokeRangeUnits >= 112
            ? 'Short-Mid'
            : 'Melee';

    const ccType: HardCcType =
      hero.attributes.cc >= 80
        ? 'Stun-Knockup'
        : hero.attributes.cc >= 62
          ? 'Soft-Slow'
          : 'None';

    const comboRoles: ComboRoleTag[] = [];
    if (isSetter && hero.attributes.cc >= 76) comboRoles.push('AoE-Setter');
    if (hero.tags.includes('Wombo-Combo') || (primaryRole === 'Mage' && hero.attributes.burst >= 80)) {
      comboRoles.push('AoE-Followup');
    }
    if (hero.tags.includes('Pick-Off')) comboRoles.push('Pickoff-Hook');
    if (isDive) comboRoles.push('Dive-Finisher');
    if (isGlobal) comboRoles.push('Global-Drop');
    if (hero.tags.includes('Healer') || hero.tags.includes('Shield-Sustain') || hero.tags.includes('Cleanse')) {
      comboRoles.push('Shield-Save');
    }
    if (hero.tags.includes('Anti-Dash') || hero.tags.includes('Cleanse') || hero.tags.includes('Anti-Projectile')) {
      comboRoles.push('Anti-Engage');
    }
    if (isPoke) comboRoles.push('Poke-Artillery');

    const preferredTerrain: PreferredTerrain = isSetter
      ? 'Tight-Choke'
      : hero.tags.includes('Pick-Off')
        ? 'Bush-Ambush'
        : isPoke || primaryRole === 'Marksman'
          ? 'Open-Lane'
          : hero.attributes.mobility >= 82
            ? 'Wall-Dense'
            : 'River-Open';

    profile = {
      basicAttackRangeYards,
      pokeRangeUnits,
      engageRangeUnits,
      rangeTier,
      signatureCombo: isSetter
        ? 'Engage Gap-Close → Primary Hard-CC Ult → Follow-Up Combo'
        : isDive
          ? 'Dash/Flank Entry → Burst Combo → Reset/Disengage'
          : isPoke
            ? 'Max-Range Skill Poke → Zone Control → Ult Finisher'
            : 'Core Skill Rotation + Sustained Damage',
      comboBurstSec: Number(clampVal(2.8 - hero.attributes.burst * 0.017, 1.0, 2.8).toFixed(1)),
      ccDurationSec: Number(clampVal((hero.attributes.cc - 35) * 0.04, 0, 2.5).toFixed(1)),
      ccType,
      hasUntargetable: false,
      hasCcImmunity: hero.tags.includes('Cleanse'),
      wallPinOrJump: hero.attributes.mobility >= 80,
      comboRoles,
      preferredTerrain,
    };
  }

  // Live in-game modifiers (Flicker blink, Ult cooldown, Pre-Lv.4, Malefic Gun range extension!)
  let livePoke = profile.pokeRangeUnits + (hasMaleficGun ? 24 : 0);
  let liveEngage = profile.engageRangeUnits;
  if (level < 4) {
    liveEngage = Math.round(liveEngage * 0.78);
    livePoke = Math.round(livePoke * 0.88);
  } else if (!ultReady) {
    liveEngage = Math.round(liveEngage * 0.8);
  }
  if (hasFlickerReady) {
    liveEngage += 46;
  }

  return {
    ...profile,
    pokeRangeUnits: clampVal(livePoke, 75, 310),
    engageRangeUnits: clampVal(liveEngage, 80, 320),
  };
}

/**
 * Pairwise Skill-Range, CC-Type & Kit Interaction Modifier between Hero A and Hero B.
 * Positive favors heroA; negative favors heroB.
 */
export function evaluateKitRangePairwiseEdge(
  heroA: Hero,
  heroB: Hero,
  sameLane: boolean
): { delta: number; reason: string | null } {
  const cA = getHeroCombatProfile(heroA);
  const cB = getHeroCombatProfile(heroB);

  let delta = 0;
  let reason: string | null = null;

  // 1. Suppress ignores Purify & destroys Untargetable / Hyper-Mobile assassins!
  // (Independent checks ensure exact antisymmetry delta(A,B) === -delta(B,A)!)
  const aSuppressesB = cA.ccType === 'Suppress' && (cB.hasUntargetable || heroB.attributes.mobility >= 84);
  const bSuppressesA = cB.ccType === 'Suppress' && (cA.hasUntargetable || heroA.attributes.mobility >= 84);
  if (aSuppressesB && !bSuppressesA) {
    delta += 4.5;
    reason = `${heroA.name} Suppress bypasses ${heroB.name}'s mobility & Purify`;
  } else if (bSuppressesA && !aSuppressesB) {
    delta -= 4.5;
    reason = `${heroB.name} Suppress locks down ${heroA.name} through Purify`;
  }

  // 2. Artillery / Long-Range out-ranges short immobile melee (huge in same lane or siege)
  const pokeGap = cA.pokeRangeUnits - cB.pokeRangeUnits;
  if (pokeGap >= 75 && cB.engageRangeUnits < cA.pokeRangeUnits - 30 && !cB.wallPinOrJump) {
    delta += sameLane ? 3.8 : 2.1;
    if (!reason) reason = `${heroA.name} (${cA.pokeRangeUnits}u range) kites immobile ${heroB.name}`;
  } else if (pokeGap <= -75 && cA.engageRangeUnits < cB.pokeRangeUnits - 30 && !cA.wallPinOrJump) {
    delta -= sameLane ? 3.8 : 2.1;
    if (!reason) reason = `${heroB.name} (${cB.pokeRangeUnits}u range) out-ranges ${heroA.name}`;
  }

  // 3. Long-Reach Dive Assassin punishes immobile Artillery backliners!
  const aDivesB =
    cA.comboRoles.includes('Dive-Finisher') &&
    cA.engageRangeUnits >= 175 &&
    cB.rangeTier === 'Artillery' &&
    heroB.attributes.mobility <= 55 &&
    !cB.hasCcImmunity;
  const bDivesA =
    cB.comboRoles.includes('Dive-Finisher') &&
    cB.engageRangeUnits >= 175 &&
    cA.rangeTier === 'Artillery' &&
    heroA.attributes.mobility <= 55 &&
    !cA.hasCcImmunity;
  if (aDivesB && !bDivesA) {
    delta += 3.2;
    if (!reason) reason = `${heroA.name} (${cA.engageRangeUnits}u dive reach) punishes immobile ${heroB.name}`;
  } else if (bDivesA && !aDivesB) {
    delta -= 3.2;
    if (!reason) reason = `${heroB.name} (${cB.engageRangeUnits}u dive reach) punishes immobile ${heroA.name}`;
  }

  // 4. CC-Immunity / Cleanse nullifies pure AoE-Setter telegraphed engage
  const aCleansesB = cA.hasCcImmunity && heroA.tags.includes('Cleanse') && cB.comboRoles.includes('AoE-Setter');
  const bCleansesA = cB.hasCcImmunity && heroB.tags.includes('Cleanse') && cA.comboRoles.includes('AoE-Setter');
  if (aCleansesB && !bCleansesA) {
    delta += 3.6;
    if (!reason) reason = `${heroA.name} CC-Cleanse neutralizes ${heroB.name}'s engage combo`;
  } else if (bCleansesA && !aCleansesB) {
    delta -= 3.6;
    if (!reason) reason = `${heroB.name} CC-Cleanse neutralizes ${heroA.name}'s engage combo`;
  }

  return { delta: Number(delta.toFixed(1)), reason };
}

/**
 * Detects real multi-hero MLBB Skill Combos on a team (both during Draft and live In-Game Clashes),
 * discounting combo reliability when the enemy drafted direct combo-breakers!
 */
export function detectTeamSkillCombos(
  teamHeroes: { hero: Hero; ultReady?: boolean; spellReady?: boolean; battleSpell?: string }[],
  enemyHeroes: { hero: Hero; ultReady?: boolean; spellReady?: boolean; battleSpell?: string }[],
  side: TeamSide
): DetectedTeamCombo[] {
  if (teamHeroes.length < 2) return [];

  const withProfile = teamHeroes.map((t) => ({
    ...t,
    combat: getHeroCombatProfile(t.hero, {
      ultReady: t.ultReady ?? true,
      spellReady: t.spellReady ?? true,
      battleSpell: t.battleSpell,
    }),
  }));
  const enemyWithProfile = enemyHeroes.map((e) => ({
    ...e,
    combat: getHeroCombatProfile(e.hero, {
      ultReady: e.ultReady ?? true,
      spellReady: e.spellReady ?? true,
      battleSpell: e.battleSpell,
    }),
  }));

  const combos: DetectedTeamCombo[] = [];

  const enemyHasDiggie = enemyWithProfile.some((e) => e.hero.id === 'diggie' && (e.ultReady ?? true));
  const enemyHasFaramis = enemyWithProfile.some((e) => e.hero.id === 'faramis' && (e.ultReady ?? true));
  const enemyHasLolita = enemyWithProfile.some((e) => e.hero.id === 'lolita');
  const enemyHasPurify = enemyWithProfile.some((e) => e.battleSpell === 'Purify' && (e.spellReady ?? true));
  const enemyAntiDash = enemyWithProfile.filter(
    (e) => e.hero.tags.includes('Anti-Dash') || e.combat.ccType === 'Suppress'
  );

  // 1. AoE Wombo-Combo Lock Chain (AoE-Setter + AoE-Followup)
  const setters = withProfile
    .filter((x) => x.combat.comboRoles.includes('AoE-Setter'))
    .sort((a, b) => b.combat.ccDurationSec - a.combat.ccDurationSec);
  const followups = withProfile
    .filter(
      (x) =>
        x.combat.comboRoles.includes('AoE-Followup') &&
        x.hero.id !== setters[0]?.hero.id
    )
    .sort((a, b) => b.hero.attributes.burst - a.hero.attributes.burst);

  if (setters.length > 0 && followups.length > 0) {
    const s = setters[0];
    const f = followups[0];
    const f2 = followups[1];
    const members = f2 ? [s, f, f2] : [s, f];
    const counteredBy: string[] = [];
    let strength = 82 + (f2 ? 8 : 0) + (s.combat.ccDurationSec >= 2.4 ? 5 : 0);
    if (enemyHasDiggie) {
      strength -= 28;
      counteredBy.push('Diggie Time Journey Cleanse');
    }
    if (enemyHasFaramis) {
      strength -= 18;
      counteredBy.push('Faramis Cult Altar Save');
    }
    if (enemyHasPurify && !enemyHasDiggie) {
      strength -= 8;
      counteredBy.push('Enemy Purify');
    }
    const activeNow = members.every((m) => (m.ultReady ?? true));
    combos.push({
      id: `${side}-wombo`,
      name: 'AoE Wombo-Combo Lockdown',
      side,
      heroes: members.map((m) => m.hero.name),
      heroIds: members.map((m) => m.hero.id),
      comboChain: members
        .map((m) => `${m.hero.name} [${m.combat.signatureCombo.split('→')[0].trim()}]`)
        .join(' ➔ '),
      synergyStrength: clampVal(Math.round(strength), 32, 98),
      counteredBy,
      bestTerrain: 'Turtle / Lord Pit Choke',
      activeNow,
    });
  }

  // 2. Global Delivery / Ambush Taxi (Global-Drop + Setter/Diver/Burst)
  const globals = withProfile.filter((x) => x.combat.comboRoles.includes('Global-Drop'));
  const deliveryPartner = withProfile.find(
    (x) =>
      x.hero.id !== globals[0]?.hero.id &&
      (x.combat.comboRoles.includes('Dive-Finisher') ||
        x.combat.comboRoles.includes('AoE-Setter') ||
        x.hero.attributes.burst >= 82)
  );
  if (globals.length > 0 && deliveryPartner) {
    const g = globals[0];
    const counteredBy: string[] = [];
    let strength = 84;
    if (enemyAntiDash.length >= 2) {
      strength -= 14;
      counteredBy.push(`${enemyAntiDash[0].hero.name} Anti-Dive`);
    }
    combos.push({
      id: `${side}-global-drop`,
      name: 'Global Delivery / Ambush Drop',
      side,
      heroes: [g.hero.name, deliveryPartner.hero.name],
      heroIds: [g.hero.id, deliveryPartner.hero.id],
      comboChain: `${g.hero.name} [Global Drop] ➔ ${deliveryPartner.hero.name} [${deliveryPartner.combat.signatureCombo.split('→')[0].trim()}]`,
      synergyStrength: clampVal(strength, 45, 96),
      counteredBy,
      bestTerrain: 'Side Lanes & River Flanks',
      activeNow: (g.ultReady ?? true) && (deliveryPartner.ultReady ?? true),
    });
  }

  // 3. Suppress / Hook Single-Target Delete Chain (prioritize Unpurifiable Suppress over standard Hook!)
  const suppressOrHook =
    withProfile.find((x) => x.combat.ccType === 'Suppress') ??
    withProfile.find((x) => x.combat.comboRoles.includes('Pickoff-Hook'));
  const burster = withProfile.find(
    (x) =>
      x.hero.id !== suppressOrHook?.hero.id &&
      (x.combat.comboBurstSec <= 1.5 || x.hero.attributes.burst >= 84)
  );
  if (suppressOrHook && burster) {
    const isSuppress = suppressOrHook.combat.ccType === 'Suppress';
    const counteredBy: string[] = [];
    let strength = isSuppress ? 88 : 78;
    if (!isSuppress && enemyHasDiggie) {
      strength -= 20;
      counteredBy.push('Diggie Cleanse');
    } else if (!isSuppress && enemyHasPurify) {
      strength -= 10;
      counteredBy.push('Purify');
    }
    if (enemyHasFaramis) {
      strength -= 10;
      counteredBy.push('Faramis Save');
    }
    combos.push({
      id: `${side}-pickoff`,
      name: isSuppress ? 'Unpurifiable Suppress Delete' : 'Pick-Off Burst Chain',
      side,
      heroes: [suppressOrHook.hero.name, burster.hero.name],
      heroIds: [suppressOrHook.hero.id, burster.hero.id],
      comboChain: `${suppressOrHook.hero.name} [${isSuppress ? 'Suppress Lock' : 'Pick-Off Catch'}] ➔ ${burster.hero.name} [${burster.combat.comboBurstSec}s Burst]`,
      synergyStrength: clampVal(strength, 42, 97),
      counteredBy,
      bestTerrain: 'River & Jungle Bushes',
      activeNow: (suppressOrHook.ultReady ?? true) && (burster.ultReady ?? true),
    });
  }

  // 4. Artillery Poke & Siege Out-Range Chain (2+ Long-Range/Artillery)
  const artillery = withProfile
    .filter((x) => x.combat.pokeRangeUnits >= 185 || x.combat.rangeTier === 'Artillery')
    .sort((a, b) => b.combat.pokeRangeUnits - a.combat.pokeRangeUnits);
  if (artillery.length >= 2) {
    const counteredBy: string[] = [];
    let strength = 80 + Math.min(10, (artillery.length - 2) * 5);
    if (enemyHasLolita) {
      strength -= 24;
      counteredBy.push('Lolita Projectile Reflection');
    }
    const enemyDivers = enemyWithProfile.filter(
      (e) => e.combat.comboRoles.includes('Dive-Finisher') && e.combat.engageRangeUnits >= 180
    );
    if (enemyDivers.length >= 2) {
      strength -= 14;
      counteredBy.push(`${enemyDivers[0].hero.name} Backline Dive`);
    }
    combos.push({
      id: `${side}-artillery`,
      name: 'Artillery Out-Range Siege',
      side,
      heroes: artillery.slice(0, 3).map((a) => a.hero.name),
      heroIds: artillery.slice(0, 3).map((a) => a.hero.id),
      comboChain: `${artillery[0].hero.name} (${artillery[0].combat.pokeRangeUnits}u) + ${artillery[1].hero.name} (${artillery[1].combat.pokeRangeUnits}u) Pre-Fight Poke`,
      synergyStrength: clampVal(strength, 38, 95),
      counteredBy,
      bestTerrain: 'Open Lanes & Turret Siege',
      activeNow: true,
    });
  }

  // 5. Dive-Reset Pack (2+ Dive-Finishers or Diver + Shield-Save)
  const divers = withProfile.filter((x) => x.combat.comboRoles.includes('Dive-Finisher'));
  const saver = withProfile.find(
    (x) =>
      x.combat.comboRoles.includes('Shield-Save') &&
      x.hero.id !== divers[0]?.hero.id
  );
  if (divers.length >= 2 || (divers.length >= 1 && saver && divers[0].combat.engageRangeUnits >= 175)) {
    const members = divers.length >= 2 ? [divers[0], divers[1]] : [divers[0], saver!];
    const counteredBy: string[] = [];
    let strength = 81;
    if (enemyAntiDash.length >= 1) {
      strength -= Math.min(24, enemyAntiDash.length * 13);
      counteredBy.push(enemyAntiDash.map((e) => e.hero.name).slice(0, 2).join(' / '));
    }
    combos.push({
      id: `${side}-dive-pack`,
      name: saver && divers.length === 1 ? 'Pocket-Shield Hyper Dive' : 'Multi-Angle Backline Dive',
      side,
      heroes: members.map((m) => m.hero.name),
      heroIds: members.map((m) => m.hero.id),
      comboChain: members
        .map((m) => `${m.hero.name} (${m.combat.engageRangeUnits}u)`)
        .join(' + '),
      synergyStrength: clampVal(strength, 40, 95),
      counteredBy,
      bestTerrain: 'Open River & Side Flanks',
      activeNow: members.every((m) => (m.ultReady ?? true)),
    });
  }

  // 6. Wall-Pin / Jungle Terrain Trap
  const wallHeroes = withProfile.filter((x) => x.combat.comboRoles.includes('Wall-Combo'));
  if (wallHeroes.length >= 2) {
    combos.push({
      id: `${side}-wall-trap`,
      name: 'Jungle Wall-Pin Lockdown',
      side,
      heroes: wallHeroes.slice(0, 2).map((w) => w.hero.name),
      heroIds: wallHeroes.slice(0, 2).map((w) => w.hero.id),
      comboChain: `${wallHeroes[0].hero.name} + ${wallHeroes[1].hero.name} Wall-Slam / Cable Choke`,
      synergyStrength: 82,
      counteredBy: enemyHasDiggie ? ['Diggie Cleanse'] : [],
      bestTerrain: 'Jungle Corridors & Pit Walls',
      activeNow: wallHeroes.slice(0, 2).every((w) => (w.ultReady ?? true)),
    });
  }

  // 7. Patch 2.2.23 MPL UBE / Unkillable Sustain Core (Healer/Pocket + Multi-HP / Tank-Jungle Brawler)
  const UBE_ENABLERS = new Set(['angela', 'floryn', 'estes', 'mathilda', 'rafaela']);
  const UBE_ANCHORS = new Set(['masha', 'fredrinn', 'lukas', 'yu_zhong', 'barats', 'baxia', 'lapu_lapu', 'hylos', 'uranus', 'freya', 'aulus']);
  const ubeEnabler = withProfile.find(
    (x) => UBE_ENABLERS.has(x.hero.id) || x.hero.tags.includes('Healer')
  );
  const ubeAnchor = withProfile.find(
    (x) =>
      x.hero.id !== ubeEnabler?.hero.id &&
      (UBE_ANCHORS.has(x.hero.id) || (x.hero.attributes.frontline >= 80 && x.hero.attributes.sustain >= 82))
  );
  if (ubeEnabler && ubeAnchor) {
    const counteredBy: string[] = [];
    let strength = 85;
    // Signature MPL Patch 2.2.23 duo boosts (Angela + Revamped Masha / Fredrinn / Lukas; Mathilda + Fredrinn/Barats)
    if (
      (ubeEnabler.hero.id === 'angela' && (ubeAnchor.hero.id === 'masha' || ubeAnchor.hero.id === 'fredrinn' || ubeAnchor.hero.id === 'lukas')) ||
      (ubeEnabler.hero.id === 'mathilda' && (ubeAnchor.hero.id === 'fredrinn' || ubeAnchor.hero.id === 'barats'))
    ) {
      strength += 6;
    }
    const enemyTankMelters = enemyWithProfile.filter(
      (e) => e.hero.id === 'karrie' || e.hero.id === 'lunox' || e.hero.id === 'baxia' || e.hero.id === 'cici'
    );
    if (enemyTankMelters.length > 0) {
      strength -= Math.min(20, enemyTankMelters.length * 11);
      counteredBy.push(`${enemyTankMelters.map((e) => e.hero.name).slice(0, 2).join(' / ')} %HP / Anti-Heal`);
    }
    combos.push({
      id: `${side}-ube-sustain`,
      name: 'UBE Unkillable Sustain Core',
      side,
      heroes: [ubeEnabler.hero.name, ubeAnchor.hero.name],
      heroIds: [ubeEnabler.hero.id, ubeAnchor.hero.id],
      comboChain: `${ubeEnabler.hero.name} [Heal/Pocket Shield] ➔ ${ubeAnchor.hero.name} [Unkillable Frontline Brawl]`,
      synergyStrength: clampVal(strength, 45, 96),
      counteredBy,
      bestTerrain: 'Extended 5v5 Lord & River Brawls',
      activeNow: (ubeEnabler.ultReady ?? true) && (ubeAnchor.ultReady ?? true),
    });
  }

  // 8. Patch 2.2.23 MPL Global Vision & Pick-Off Web (Yi Sun-shin / Zetian / Novaria / Selena / Chip + Finisher)
  const VISION_REVEALERS = new Set(['yi_sun_shin', 'zetian', 'novaria', 'selena', 'aldous', 'chip']);
  const visionHero = withProfile.find((x) => VISION_REVEALERS.has(x.hero.id));
  const visionFinisher = withProfile.find(
    (x) =>
      x.hero.id !== visionHero?.hero.id &&
      (VISION_REVEALERS.has(x.hero.id) ||
        x.combat.comboRoles.includes('Dive-Finisher') ||
        x.combat.comboRoles.includes('Poke-Artillery') ||
        x.hero.attributes.burst >= 84)
  );
  if (visionHero && visionFinisher) {
    let strength = 82;
    if (VISION_REVEALERS.has(visionFinisher.hero.id)) strength += 5;
    combos.push({
      id: `${side}-vision-web`,
      name: 'Global Vision & Pick-Off Web',
      side,
      heroes: [visionHero.hero.name, visionFinisher.hero.name],
      heroIds: [visionHero.hero.id, visionFinisher.hero.id],
      comboChain: `${visionHero.hero.name} [Map Reveal] ➔ ${visionFinisher.hero.name} [Fog Snipe / Collapse]`,
      synergyStrength: clampVal(strength, 50, 94),
      counteredBy: enemyHasDiggie ? ['Diggie Vision Denial'] : [],
      bestTerrain: 'Fog Bushes & Cross-Map Rotations',
      activeNow: (visionHero.ultReady ?? true) && (visionFinisher.ultReady ?? true),
    });
  }

  return combos
    .sort((a, b) => b.synergyStrength - a.synergyStrength)
    .slice(0, 3);
}

/**
 * Full Draft-Stage Combat Mechanics, Skill-Range, Movement-Speed Tempo &
 * 5-Scenario Win Probability Predictor (Objective 5v5, Bush Pick-Off, Siege Poke,
 * 1-3-1 Split Macro, and Early Lv.1-4 Invade).
 */
export function evaluateDraftCombatAndScenarios(
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[],
  heroMap: Map<string, Hero>
): DraftCombatBreakdown {
  const blueDrafted = blueSlots
    .map((s) => ({ lane: s.lane, hero: s.heroId ? heroMap.get(s.heroId) ?? null : null }))
    .filter((x): x is { lane: DraftSlot['lane']; hero: Hero } => x.hero !== null);
  const redDrafted = redSlots
    .map((s) => ({ lane: s.lane, hero: s.heroId ? heroMap.get(s.heroId) ?? null : null }))
    .filter((x): x is { lane: DraftSlot['lane']; hero: Hero } => x.hero !== null);

  if (blueDrafted.length === 0 && redDrafted.length === 0) {
    return {
      blueAvgPokeUnits: 0,
      redAvgPokeUnits: 0,
      blueAvgEngageUnits: 0,
      redAvgEngageUnits: 0,
      blueAvgEffectiveMs: 0,
      redAvgEffectiveMs: 0,
      blueComboScore: 50,
      redComboScore: 50,
      rangeVerdict: 'Draft heroes to compare effective skill ranges & gap-close reach.',
      speedVerdict: 'Draft heroes to compare team rotation speed & wall-hop tempo.',
      blueCombos: [],
      redCombos: [],
      scenarios: [],
      combatScoreBlue: 50,
      combatScoreRed: 50,
    };
  }

  const teamStats = (drafted: { lane: DraftSlot['lane']; hero: Hero }[]) => {
    if (drafted.length === 0) {
      return {
        avgPoke: 130,
        maxPoke: 130,
        avgEngage: 135,
        maxEngage: 135,
        avgMs: 370,
        avgBurstSpeed: 1.8,
        totalCcSec: 0,
        wallHoppers: 0,
        globals: 0,
        earlyAvg: 70,
        frontlineMax: 60,
        antiHealCount: 0,
        sustainCount: 0,
        siegeScore: 60,
      };
    }

    const profiles = drafted.map((d) => ({
      ...d,
      combat: getHeroCombatProfile(d.hero, { level: 8 }),
      move: estimateHeroMovementProfile({
        hero: d.hero,
        lane: d.lane,
        level: 8,
        itemsCompleted: 2,
        timeSec: 360,
        pos: { x: 500, y: 500 },
        mapVariant: 'healing_turtle',
      }),
    }));

    const n = profiles.length;
    const avgPoke = Math.round(profiles.reduce((s, p) => s + p.combat.pokeRangeUnits, 0) / n);
    const maxPoke = Math.max(...profiles.map((p) => p.combat.pokeRangeUnits));
    const avgEngage = Math.round(profiles.reduce((s, p) => s + p.combat.engageRangeUnits, 0) / n);
    const maxEngage = Math.max(...profiles.map((p) => p.combat.engageRangeUnits));
    const avgMs = Math.round(profiles.reduce((s, p) => s + p.move.effectiveMs, 0) / n);
    const avgBurstSpeed =
      profiles.reduce((s, p) => s + p.combat.comboBurstSec, 0) / n;
    const totalCcSec = profiles.reduce((s, p) => s + p.combat.ccDurationSec, 0);
    const wallHoppers = profiles.filter((p) => p.move.wallIgnore || p.combat.wallPinOrJump).length;
    const globals = profiles.filter((p) => p.move.globalReach || p.combat.comboRoles.includes('Global-Drop')).length;
    const earlyAvg = profiles.reduce((s, p) => s + p.hero.powerSpikes.early, 0) / n;
    const frontlineMax = Math.max(...profiles.map((p) => p.hero.attributes.frontline));
    const antiHealCount = profiles.filter((p) => p.hero.tags.includes('Anti-Heal')).length;
    const sustainCount = profiles.filter(
      (p) => p.hero.tags.includes('Healer') || p.hero.tags.includes('Shield-Sustain') || p.hero.attributes.sustain >= 82
    ).length;
    const siegeScore =
      profiles.reduce(
        (s, p) =>
          s +
          p.combat.pokeRangeUnits * 0.35 +
          p.hero.attributes.objective * 0.4 +
          (p.hero.roles.includes('Marksman') ? 18 : 0),
        0
      ) / n;

    return {
      avgPoke,
      maxPoke,
      avgEngage,
      maxEngage,
      avgMs,
      avgBurstSpeed,
      totalCcSec,
      wallHoppers,
      globals,
      earlyAvg,
      frontlineMax,
      antiHealCount,
      sustainCount,
      siegeScore,
    };
  };

  const b = teamStats(blueDrafted);
  const r = teamStats(redDrafted);

  const blueCombos = detectTeamSkillCombos(
    blueDrafted.map((d) => ({ hero: d.hero })),
    redDrafted.map((d) => ({ hero: d.hero })),
    'blue'
  );
  const redCombos = detectTeamSkillCombos(
    redDrafted.map((d) => ({ hero: d.hero })),
    blueDrafted.map((d) => ({ hero: d.hero })),
    'red'
  );

  const blueComboScore = clampVal(
    Math.round(
      50 + blueCombos.reduce((s, c) => s + (c.synergyStrength - 52) * 0.45, 0)
    ),
    25,
    98
  );
  const redComboScore = clampVal(
    Math.round(
      50 + redCombos.reduce((s, c) => s + (c.synergyStrength - 52) * 0.45, 0)
    ),
    25,
    98
  );

  // Range & Gap-Close Verdict
  const pokeDiff = b.avgPoke - r.avgPoke;
  const engageDiff = b.avgEngage - r.avgEngage;
  let rangeVerdict = 'Balanced poke & engage reach — positioning decides first-strike.';
  if (pokeDiff >= 22 && engageDiff >= -12) {
    rangeVerdict = `Blue out-ranges Red (${b.avgPoke}u vs ${r.avgPoke}u poke) — chip before committing!`;
  } else if (pokeDiff <= -22 && engageDiff <= 12) {
    rangeVerdict = `Red out-ranges Blue (${r.avgPoke}u vs ${b.avgPoke}u poke) — force flank engages, avoid slow standoffs!`;
  } else if (engageDiff >= 22) {
    rangeVerdict = `Blue holds superior dive/engage reach (${b.avgEngage}u vs ${r.avgEngage}u) to collapse backliners.`;
  } else if (engageDiff <= -22) {
    rangeVerdict = `Red holds longer dive/engage reach (${r.avgEngage}u vs ${b.avgEngage}u) — respect Fog-of-War flanks!`;
  }

  // Movement Speed & Rotation Tempo Verdict
  const msDiff = b.avgMs - r.avgMs;
  let speedVerdict = `Equal map tempo (${b.avgMs} vs ${r.avgMs} avg MS).`;
  if (msDiff >= 22) {
    speedVerdict = `Blue rotates faster (+${msDiff} avg MS · ${b.globals} global / ${b.wallHoppers} wall-hop) — arrives first at Turtle & Lord!`;
  } else if (msDiff <= -22) {
    speedVerdict = `Red rotates faster (+${Math.abs(msDiff)} avg MS · ${r.globals} global / ${r.wallHoppers} wall-hop) — rotate 5s earlier to avoid traps!`;
  }

  // 5 Concrete Match Scenarios Predictor
  const toScenarioPct = (diff: number) => {
    const p = Math.round(100 / (1 + Math.exp(-0.065 * diff)));
    return clampVal(p, 16, 84);
  };

  // S1: Front-to-Back 5v5 Objective Fight (Turtle / Lord Pit)
  const s1Blue =
    b.frontlineMax * 0.34 +
    b.totalCcSec * 7.5 +
    blueComboScore * 0.45 +
    b.sustainCount * 7 -
    r.antiHealCount * 5;
  const s1Red =
    r.frontlineMax * 0.34 +
    r.totalCcSec * 7.5 +
    redComboScore * 0.45 +
    r.sustainCount * 7 -
    b.antiHealCount * 5;
  const s1Pct = toScenarioPct(s1Blue - s1Red);

  // S2: River Bush Ambush / Pick-Off Skirmish
  const bPick =
    (2.6 - b.avgBurstSpeed) * 28 +
    b.avgEngage * 0.25 +
    blueCombos.filter((c) => c.id.includes('pickoff') || c.id.includes('global')).length * 14;
  const rPick =
    (2.6 - r.avgBurstSpeed) * 28 +
    r.avgEngage * 0.25 +
    redCombos.filter((c) => c.id.includes('pickoff') || c.id.includes('global')).length * 14;
  const s2Pct = toScenarioPct(bPick - rPick);

  // S3: Long-Range Siege & Poke Standoff
  const s3Blue = b.avgPoke * 0.35 + b.maxPoke * 0.22 + b.siegeScore * 0.35 - r.avgEngage * 0.14;
  const s3Red = r.avgPoke * 0.35 + r.maxPoke * 0.22 + r.siegeScore * 0.35 - b.avgEngage * 0.14;
  const s3Pct = toScenarioPct(s3Blue - s3Red);

  // S4: 1-3-1 Split-Push & Cross-Map Macro Tempo
  const s4Blue = b.avgMs * 0.18 + b.globals * 14 + b.wallHoppers * 6 + b.avgEngage * 0.1;
  const s4Red = r.avgMs * 0.18 + r.globals * 14 + r.wallHoppers * 6 + r.avgEngage * 0.1;
  const s4Pct = toScenarioPct(s4Blue - s4Red);

  // S5: Early Lv.1–4 Invade & Snowball (0:20–2:30)
  const s5Blue = b.earlyAvg * 0.72 + b.avgMs * 0.08 + b.totalCcSec * 3.5;
  const s5Red = r.earlyAvg * 0.72 + r.avgMs * 0.08 + r.totalCcSec * 3.5;
  const s5Pct = toScenarioPct(s5Blue - s5Red);

  const scenarios: DraftScenarioForecast[] = [
    {
      id: 'objective_5v5',
      label: '5v5 Turtle / Lord Pit Brawl',
      shortLabel: '5v5 Pit Fight',
      blueWinPct: s1Pct,
      redWinPct: 100 - s1Pct,
      favoredSide: s1Pct >= 53 ? 'blue' : s1Pct <= 47 ? 'red' : 'even',
      keyDriver:
        s1Pct >= 53
          ? blueCombos[0]
            ? `Blue ${blueCombos[0].name} + ${b.totalCcSec.toFixed(1)}s CC chain`
            : `Stronger Blue frontline (${b.frontlineMax}) & ${b.totalCcSec.toFixed(1)}s CC`
          : s1Pct <= 47
            ? redCombos[0]
              ? `Red ${redCombos[0].name} + ${r.totalCcSec.toFixed(1)}s CC chain`
              : `Stronger Red frontline (${r.frontlineMax}) & ${r.totalCcSec.toFixed(1)}s CC`
            : 'Even pit brawl — first engage & Retribution decide',
    },
    {
      id: 'bush_pickoff',
      label: 'Fog-of-War Bush Pick-Off',
      shortLabel: 'Bush Pick-Off',
      blueWinPct: s2Pct,
      redWinPct: 100 - s2Pct,
      favoredSide: s2Pct >= 53 ? 'blue' : s2Pct <= 47 ? 'red' : 'even',
      keyDriver:
        s2Pct >= 53
          ? `Faster Blue combo unload (${b.avgBurstSpeed.toFixed(1)}s avg) & catch reach`
          : s2Pct <= 47
            ? `Faster Red combo unload (${r.avgBurstSpeed.toFixed(1)}s avg) & catch reach`
            : 'Even pick-off lethality — track enemy Roam vision',
    },
    {
      id: 'siege_poke',
      label: 'Long-Range Siege & Poke',
      shortLabel: 'Siege / Poke',
      blueWinPct: s3Pct,
      redWinPct: 100 - s3Pct,
      favoredSide: s3Pct >= 53 ? 'blue' : s3Pct <= 47 ? 'red' : 'even',
      keyDriver:
        s3Pct >= 53
          ? `Blue range edge (${b.avgPoke}u avg / ${b.maxPoke}u max poke)`
          : s3Pct <= 47
            ? `Red range edge (${r.avgPoke}u avg / ${r.maxPoke}u max poke)`
            : 'Matched siege range — play wave sync with Lord',
    },
    {
      id: 'split_macro',
      label: '1-3-1 Split & Rotation Tempo',
      shortLabel: 'Split / Tempo',
      blueWinPct: s4Pct,
      redWinPct: 100 - s4Pct,
      favoredSide: s4Pct >= 53 ? 'blue' : s4Pct <= 47 ? 'red' : 'even',
      keyDriver:
        s4Pct >= 53
          ? `Blue faster (${b.avgMs} MS · ${b.globals} global · ${b.wallHoppers} wall-hop)`
          : s4Pct <= 47
            ? `Red faster (${r.avgMs} MS · ${r.globals} global · ${r.wallHoppers} wall-hop)`
            : 'Equal macro tempo — ward river entrances',
    },
    {
      id: 'early_invade',
      label: 'Early Lv.1–4 Invade & Tempo',
      shortLabel: 'Early Invade',
      blueWinPct: s5Pct,
      redWinPct: 100 - s5Pct,
      favoredSide: s5Pct >= 53 ? 'blue' : s5Pct <= 47 ? 'red' : 'even',
      keyDriver:
        s5Pct >= 53
          ? `Blue early spike (${Math.round(b.earlyAvg)}/100) wins 0:43 Litho & invades`
          : s5Pct <= 47
            ? `Red early spike (${Math.round(r.earlyAvg)}/100) threatens Lv.1–2 invades`
            : 'Even early skirmish — guard starting buff',
    },
  ];

  // Composite 0-100 Combat Score per side (blends Skill Range, Combo Strength, MS Tempo, & Scenario Avg)
  const avgScenarioBlue =
    scenarios.reduce((s, sc) => s + sc.blueWinPct, 0) / scenarios.length;
  const combatDiff =
    (avgScenarioBlue - 50) * 1.15 +
    (blueComboScore - redComboScore) * 0.25 +
    clampVal((b.avgMs - r.avgMs) * 0.08, -6, 6);

  const combatScoreBlue = clampVal(Math.round((50 + combatDiff * 0.65) * 10) / 10, 22, 78);
  const combatScoreRed = clampVal(Math.round((100 - combatScoreBlue) * 10) / 10, 22, 78);

  return {
    blueAvgPokeUnits: b.avgPoke,
    redAvgPokeUnits: r.avgPoke,
    blueAvgEngageUnits: b.avgEngage,
    redAvgEngageUnits: r.avgEngage,
    blueAvgEffectiveMs: b.avgMs,
    redAvgEffectiveMs: r.avgMs,
    blueComboScore,
    redComboScore,
    rangeVerdict,
    speedVerdict,
    blueCombos,
    redCombos,
    scenarios,
    combatScoreBlue,
    combatScoreRed,
  };
}

/**
 * Classifies the exact Sanctum Island terrain type at a clash coordinate so terrain-dependent
 * kits (AoE Wombo in Pit Chokes, Fanny/Ling/Khufra/Badang/Grock/Kalea in Jungle Walls,
 * Artillery/Kite Marksmen in Open Lanes) get authentic tactical bonuses.
 */
export function classifySanctumTerrain(
  center: MapCoordinate,
  turrets: TurretState[],
  turtlePit: MapCoordinate,
  lordPit: MapCoordinate
): {
  terrainType: 'Pit Choke' | 'Jungle Corridor' | 'Open Lane / River' | 'Turret Siege';
  terrainNote: string;
} {
  if (
    Math.hypot(center.x - turtlePit.x, center.y - turtlePit.y) <= 130 ||
    Math.hypot(center.x - lordPit.x, center.y - lordPit.y) <= 135
  ) {
    return {
      terrainType: 'Pit Choke',
      terrainNote: 'Tight objective basin choke — amplifies AoE Wombo-Combo setters & wall-pin kits (+10%).',
    };
  }

  // Real MLBB turret attack radius (~105 map units); dead-center Mid River (500,500) is 124u from Mid T1 -> Open River!
  const nearTurret = turrets.find(
    (tr) => tr.standing && Math.hypot(tr.x - center.x, tr.y - center.y) <= 105
  );
  if (nearTurret) {
    return {
      terrainType: 'Turret Siege',
      terrainNote: 'Turret siege corridor — rewards long-range artillery poke & high-ground clear.',
    };
  }

  // Open diagonal river or outer lane corridors
  const distFromRiver = Math.abs(center.x - center.y) / Math.SQRT2;
  const distFromMid = Math.abs(center.x + center.y - 1000) / Math.SQRT2;
  const onOuterLane =
    center.x <= 135 || center.x >= 865 || center.y <= 135 || center.y >= 865;

  if (onOuterLane || distFromRiver <= 65 || distFromMid <= 65) {
    return {
      terrainType: 'Open Lane / River',
      terrainNote: 'Wide open sightlines — favors long-range artillery, marksman kiting & fast MS flanking.',
    };
  }

  return {
    terrainType: 'Jungle Corridor',
    terrainNote: 'Dense jungle walls & brush — strongly favors wall-pin/wall-hop kits & Fog-of-War burst.',
  };
}
