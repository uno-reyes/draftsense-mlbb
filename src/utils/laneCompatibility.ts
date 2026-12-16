import type { Hero, HeroLaneCompatibility, Lane, RankBracket } from '../types/draft';

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

interface TournamentFlexEntry {
  pct: number; // Tournament-calibrated lane compatibility (0-99)
  note: string;
}

/**
 * Current MPL S15–S17 / M6–M7 / MSC Tournament Pro Flex Meta Database.
 * Captures real pro-scene off-role and multi-lane picks (such as Minotaur EXP,
 * Kalea EXP, Badang Roam, Ruby Gold, Harith Gold, Lunox Gold/EXP, Chou Gold/Roam,
 * Hylos/Gloo/Gatotkaca/Edith/Khaleed EXP↔Roam flexes) so EVERY hero can be played
 * in ANY lane with accurate, tournament-grounded Compatibility %.
 */
export const TOURNAMENT_FLEX_META: Record<string, Partial<Record<Lane, TournamentFlexEntry>>> = {
  // === PRO TANK / SUPPORT -> EXP & JUNGLE TOURNAMENT FLEXES ===
  minotaur: {
    Roam: { pct: 94, note: 'Primary Roam tank — Minoan Fury AoE knock-up & team heal.' },
    EXP: {
      pct: 85,
      note: 'MPL Tournament EXP Flex — S2 sustain survives lane into unstoppable 5v5 Minoan Fury double-frontline.',
    },
    Jungle: { pct: 58, note: 'Utility tank-jungle niche — slow early clear, strong Turtle zoning.' },
  },
  kalea: {
    Roam: { pct: 95, note: 'S-Tier M7/MPL Roam — Tsunami Slam wall kidnap & heal zone.' },
    EXP: { pct: 87, note: 'Pro MPL EXP Flex — lane bully sustain + level-4 Turtle kidnap threat.' },
    Jungle: { pct: 76, note: 'Utility Jungle flex — wall-leap ganks & objective disruption.' },
  },
  gloo: {
    EXP: { pct: 87, note: 'S43 Nerfed: Still playable EXP lane bully, slightly toned down vs S43 fighters.' },
    Roam: { pct: 79, note: 'S43 Nerfed: Situational Roam flex — less dominant than pre-S43.' },
    Jungle: { pct: 68, note: 'Niche tank-jungle flex.' },
  },
  hylos: {
    Roam: { pct: 93, note: 'Top MPL Roam wall — Glorious Pathway team engage & invade.' },
    EXP: { pct: 89, note: 'MPL EXP Flex — Revitalize/Ring lane pressure & unkillable mid-game wall.' },
    Jungle: { pct: 81, note: 'Utility Jungle flex — fast AoE camp clear & Lv.2 invade pressure.' },
  },
  gatotkaca: {
    EXP: { pct: 91, note: 'MPL EXP meta — Vengeance passive destroys physical divers.' },
    Roam: { pct: 90, note: 'Pro Roam flex — long-range Avatar of Guardian counter-engage.' },
  },
  edith: {
    EXP: { pct: 91, note: 'MPL EXP staple — Tank frontline that flips into Marksman DPS.' },
    Roam: { pct: 88, note: 'MPL Roam flex — double CC catch + unexpected Primal Wrath burst.' },
    Gold: { pct: 76, note: 'Anti-dive Gold flex — neutralizes assassin Gold-lane dives.' },
  },
  khaleed: {
    EXP: { pct: 92, note: 'High-tempo MPL EXP — fast desert wave-clear & Mid roams.' },
    Roam: { pct: 89, note: 'MPL Roam meta — Lv.1 passive speed harass & Raging Sandstorm engage.' },
  },
  hilda: {
    EXP: { pct: 91, note: 'S43 Primary Lane: EXP yield buff favors her oppressive 1v1 & fast Mid-river rotate.' },
    Roam: { pct: 74, note: 'S43 Shift: 5-minute Jungle Protection heavily weakens Lv1 invade Roam cheese.' },
    Jungle: { pct: 70, note: 'Invade-style Jungle flex — weaker late scaling vs S43 carry junglers.' },
  },
  badang: {
    EXP: { pct: 91, note: 'MPL EXP staple — Thunder Belt stacks + S2 wall-pin lockdown.' },
    Roam: { pct: 88, note: 'MPL Roam meta — low-gold Thunder Belt stun-bot & flank walls.' },
  },
  arlott: {
    EXP: { pct: 92, note: 'Top MPL EXP — Final Slash multi-man sweep & mark dash sustain.' },
    Roam: { pct: 85, note: 'Pro Roam flex — deadly pair with heavy CC Mid/Jungle marks.' },
  },
  chou: {
    Roam: { pct: 93, note: 'Ultimate MPL Roam flex — Flicker Dragon Kick pick-off.' },
    EXP: { pct: 88, note: 'Classic pro EXP flex — split-push safety & backline isolation.' },
    Gold: { pct: 77, note: 'MPL anti-MM Gold tech — freezes & dives squishy marksmen.' },
    Jungle: { pct: 73, note: 'Surprise Assassin Jungle flex — pick-off tempo.' },
  },
  jawhead: {
    EXP: { pct: 89, note: 'S43 Primary Lane: Strong Lv1–4 EXP bully benefiting from S43 EXP yield & skill scaling.' },
    Jungle: { pct: 85, note: 'Fast-clear tempo Jungler with S43 Stacking Blessing snowball.' },
    Roam: { pct: 76, note: 'S43 Shift: 5m Jungle Protection cuts Lv1 invade, though mid-game Ejector pick-offs remain playable.' },
  },
  grock: {
    Roam: { pct: 91, note: 'MPL Roam — CC-immune wall clear & Guardian Barrier traps.' },
    EXP: { pct: 86, note: 'Pro EXP flex — instant wave cut + early river rotation.' },
  },
  carmilla: {
    Roam: { pct: 90, note: 'Wombo Roam — Curse of Blood links AoE burst across 3–5 targets.' },
    EXP: { pct: 81, note: 'Tournament EXP flex — drains melee fighters & scales into 5v5 Curse.' },
    Jungle: { pct: 73, note: 'Utility tank-jungle niche — S1 sustain clear + teamfight Ult.' },
  },
  khufra: {
    Roam: { pct: 94, note: 'Premier anti-dash Roam — Bouncing Ball shuts down Fanny/Ling/Joy.' },
    EXP: { pct: 79, note: 'Pro anti-dash EXP flex — pairs with healer Roam (Estes/Mathilda).' },
  },
  tigreal: {
    Roam: { pct: 92, note: 'Classic 5v5 AoE setter — Flicker Implosion team wipe.' },
    EXP: { pct: 78, note: 'Situational Double-Frontline EXP flex into physical lanes.' },
  },
  atlas: {
    Roam: { pct: 84, note: 'S43 Nerfed: Still a strong AoE Wombo setter when Diggie is banned, but lower priority.' },
    EXP: { pct: 68, note: 'S43 Nerf Drop-Off: Double-tank EXP flex struggles into buffed S43 EXP fighters.' },
  },
  lolita: {
    Roam: { pct: 93, note: 'Counter-draft queen — reflects Chang-e, Granger, Moskov, Kimmy.' },
    EXP: { pct: 79, note: 'Counter-EXP flex when team already locked a support Roam.' },
  },
  belerick: {
    Roam: { pct: 88, note: 'Attack-speed counter Roam — punishes Claude/Karrie/Moskov.' },
    EXP: { pct: 84, note: 'High-WR Ranked & Pro EXP flex — Vengeance taunt melts DPS.' },
  },
  chip: {
    Roam: { pct: 93, note: 'Global MPL Roam — Shortcut Portal forces instant 5v2 flanks.' },
    EXP: { pct: 78, note: 'Global EXP flex — fast lane sustain + cross-map portal fights.' },
  },
  akai: {
    Roam: { pct: 90, note: 'Pro disengage/pin Roam — Heavy Spin isolates jungler off Lord.' },
    Jungle: { pct: 88, note: 'MPL Utility Jungle — uncontested Retri secure via Heavy Spin.' },
    EXP: { pct: 82, note: 'Tank EXP flex — wall-pin kills near outer turret.' },
  },
  baxia: {
    Jungle: { pct: 92, note: 'MPL Utility Jungle — built-in anti-heal & ultra-fast S1 roam.' },
    Roam: { pct: 85, note: 'Pro Roam flex — permanent anti-heal into Estes/Floryn/Uranus.' },
    EXP: { pct: 82, note: 'Anti-sustain EXP flex — neutralizes Yu Zhong/Ruby/Lukas heal.' },
  },
  barats: {
    Jungle: { pct: 90, note: 'Tank-Jungle staple — Suppress Detona Welcome secures objectives.' },
    EXP: { pct: 85, note: 'Durable EXP lane bully once Detona stacks stay high.' },
    Roam: { pct: 75, note: 'Situational Suppress Roam flex.' },
  },
  fredrinn: {
    Jungle: { pct: 92, note: 'Premier MPL Tank-Jungler — taunt chain + Appraiser Wrath burst.' },
    EXP: { pct: 86, note: 'Pro EXP flex — unkillable frontline & 1v1 crystal sustain.' },
    Roam: { pct: 76, note: 'Situational frontline Roam flex.' },
  },
  phoveus: {
    EXP: { pct: 94, note: 'S-Tier anti-dash EXP — resets endlessly on Joy/Harith/Wanwan.' },
    Roam: { pct: 80, note: 'Counter-Roam flex into heavy-dash teams when EXP is filled.' },
  },
  uranus: {
    EXP: { pct: 91, note: 'Classic wave-cutting EXP tank — draws 3 enemies top.' },
    Roam: { pct: 75, note: 'Disruptive invade Roam — soaks poke and baits cooldowns.' },
    Jungle: { pct: 74, note: 'Fast-clear utility Jungle flex.' },
  },
  // === PRO GOLD / MID / EXP / JUNGLE MULTI-LANE FLEXES ===
  ruby: {
    EXP: { pct: 95, note: 'S43 Buffed: Fluidity buff + EXP Lane yield & skill scaling make Ruby a premier EXP staple.' },
    Gold: { pct: 89, note: 'Signature MPL Gold Lane flex — destroys assassin dive & bullies MM.' },
    Roam: { pct: 86, note: 'Pro Roam flex — Flicker Ult hook setup & constant peel.' },
  },
  harith: {
    Gold: { pct: 94, note: 'S-Tier MPL Gold Lane Mage — dashes, shields, & melts turrets.' },
    Mid: { pct: 89, note: 'Strong Mid flex — skirmish god around 2:00 Turtle.' },
    Jungle: { pct: 80, note: 'Classic MPL Purple-Buff Hyper Harith Jungle flex.' },
    EXP: { pct: 74, note: 'Situational counter-EXP flex into immobile melee.' },
  },
  lunox: {
    Mid: { pct: 90, note: 'Anti-tank Mid Mage — Chaos Assault melts tank junglers.' },
    Gold: { pct: 88, note: 'MPL Gold Lane flex — Order invulnerability survives dive & shreds tanks.' },
    EXP: { pct: 81, note: 'Pro tank-buster EXP flex vs Hylos/Gloo/Uranus/Minotaur.' },
    Jungle: { pct: 78, note: 'Fast Lord-shred Jungle flex.' },
  },
  alice: {
    EXP: { pct: 87, note: 'High-sustain late-scaling EXP mage-tank.' },
    Gold: { pct: 85, note: 'MPL Gold flex — out-sustains marksmen & dives backline.' },
    Jungle: { pct: 84, note: 'MPL Purple-Buff Jungle — infinite Blood Ode uptime.' },
    Mid: { pct: 80, note: 'Tanky Mid flex with fast lane clear.' },
  },
  bane: {
    Jungle: { pct: 88, note: 'Fast clear + Deadly Catch turret-push tempo Jungler.' },
    Gold: { pct: 86, note: 'MPL Gold flex — Magic/Phys burst + instant tower demolition.' },
    EXP: { pct: 85, note: 'Strong poke & wave-clear EXP lane flex.' },
    Mid: { pct: 79, note: 'Magic Bane Mid flex — huge S2 sustain + AoE shark burst.' },
  },
  cici: {
    EXP: { pct: 93, note: 'Top MPL EXP kite-fighter — shreds tanky frontlines.' },
    Gold: { pct: 84, note: 'Pro anti-dive Gold flex — dominates early 1v1 lane trades.' },
    Jungle: { pct: 75, note: 'Mobile skirmish Jungle flex.' },
  },
  lukas: {
    EXP: { pct: 94, note: 'S-Tier M7/MPL EXP — Sacred Beast CC-immunity & dive burst.' },
    Jungle: { pct: 89, note: 'Pro Jungle flex — fast Lv.4 clear & dominant Turtle fights.' },
    Roam: { pct: 74, note: 'Aggressive bruiser Roam niche.' },
  },
  suyou: {
    Jungle: { pct: 94, note: 'Premier MPL Jungler — Hold/Tap combo secures Retri & dives.' },
    EXP: { pct: 87, note: 'MPL EXP flex — high burst mobility & strong 2:00 Turtle timing.' },
  },
  zhuxin: {
    Mid: { pct: 97, note: 'Top M7/MPL Pick-Ban Mid — endless Lantern lift zone control.' },
    Roam: { pct: 82, note: 'MPL Roam flex — low-item Lantern disruption & Crimson Beacon.' },
  },
  granger: {
    Gold: { pct: 94, note: 'Top MPL Gold Lane — Rhapsody poke & Death Sonata range.' },
    Jungle: { pct: 88, note: 'Classic tempo Jungle flex — early snowball burst.' },
  },
  esmeralda: {
    EXP: { pct: 90, note: 'Shield-stealing EXP counter into Harith/Phoveus/Mathilda/Angela.' },
    Gold: { pct: 83, note: 'Pro Gold counter-flex directly into Harith Gold Lane.' },
    Jungle: { pct: 78, note: 'Fast-clear durable Jungle flex.' },
    Mid: { pct: 75, note: 'Anti-shield Mid flex.' },
  },
  guinevere: {
    EXP: { pct: 88, note: 'Burst knock-up EXP threat.' },
    Roam: { pct: 85, note: 'MPL Roam flex — bush jump AoE knock-up engage.' },
    Jungle: { pct: 84, note: 'Pro Jungle flex — fast clear & high-pressure Lv.4 ganks.' },
    Gold: { pct: 78, note: 'Anti-MM Gold lane burst flex.' },
  },
  joy: {
    Jungle: { pct: 96, note: 'S43 Buffed: S2 7s CD + 5m Jungle Protection & Stacking Adaptive ATK make Joy S+ Jungle.' },
    EXP: { pct: 89, note: 'MPL EXP flex — fast wave cut & unstoppable backline flank.' },
    Mid: { pct: 80, note: 'Pro assassin-mid flex.' },
  },
  julian: {
    Jungle: { pct: 92, note: 'Lv.3 spike Jungler — instant enhanced combo & sustain.' },
    EXP: { pct: 87, note: 'Strong Lv.3 EXP bully with enhanced S2 immunity.' },
    Mid: { pct: 85, note: 'High-tempo Mid flex — fast wave clear & Lv.3 gank.' },
    Gold: { pct: 80, note: 'Burst Gold flex — punishes squishy marksmen at Lv.3.' },
  },
  benedetta: {
    EXP: { pct: 92, note: 'Premier MPL Split-Push EXP — out-rotates every lane.' },
    Jungle: { pct: 84, note: 'Pro Jungle flex — wall-dash tempo & CC immunity.' },
    Gold: { pct: 78, note: 'Aggressive anti-MM Gold flex.' },
  },
  valentina: {
    Mid: { pct: 94, note: 'S-Tier MPL Mid — steals game-changing enemy Ultimates.' },
    EXP: { pct: 79, note: 'Situational sustain EXP flex vs AoE ult frontlines.' },
    Roam: { pct: 77, note: 'Utility Ult-steal Roam flex.' },
  },
  novaria: {
    Mid: { pct: 92, note: 'Premier artillery & vision Mid Mage.' },
    Roam: { pct: 83, note: 'MPL Vision Roam flex — Astral Echo reveals bushes & steals Lord.' },
  },
  faramis: {
    Mid: { pct: 90, note: 'MPL Mid — Cult Altar anti-burst & fast Shadow Stampede roam.' },
    Roam: { pct: 88, note: 'Pro Roam flex — teamwide second-life save in 5v5 clashes.' },
  },
  mathilda: {
    Roam: { pct: 96, note: 'S43 Buffed: Huge S1 damage buff (365–665) + Guiding Wind taxi makes her top S43 Roam.' },
    Mid: { pct: 85, note: 'S43 Buffed Mid Flex: Stronger S1 burst Soul Bloom + fast jungle skirmish tempo.' },
  },
  selena: {
    Roam: { pct: 88, note: 'Pick-Off Roam — Abyssal Arrow vision & 3s stun catch.' },
    Mid: { pct: 86, note: 'High-tempo Mid pick-off threat.' },
    Jungle: { pct: 79, note: 'Early snowball Assassin Jungle flex.' },
  },
  masha: {
    EXP: { pct: 86, note: 'S43 Nerfed: Still playable as split-push EXP scaler, but needs gold & levels now.' },
    Jungle: { pct: 78, note: 'Situational Lord-melting Jungle flex — relies on Stacking Blessings to scale.' },
    Roam: { pct: 56, note: 'S43 Nerf Drop-Off: Mobility & base stat nerfs gutted low-gold Masha Roam viability.' },
  },
  freya: {
    Jungle: { pct: 94, note: 'S43 Buffed: S2 70% creep scaling + 5m Jungle Protection & Stacking Blessings.' },
    EXP: { pct: 91, note: 'S43 Buffed: EXP Lane yield & skill-scaling buff turn Freya into a mid-game raid boss.' },
    Gold: { pct: 81, note: 'Situational anti-dive Gold flex — S43 pushes her primarily to Jungle & EXP.' },
  },
  popol_and_kupa: {
    Gold: { pct: 93, note: 'S43 Buffed: S1 spear/Kupa damage spike + S2 slow-cleanse shield + 810 GPM Gold Lane.' },
    Jungle: { pct: 91, note: 'S43 Buffed: Fast objective clear + 5m Jungle Protection & Stacking Adaptive ATK.' },
    Roam: { pct: 66, note: 'Niche trap-vision Roam — S43 damage buffs strongly favor Gold & Jungle.' },
  },
  dori: {
    Mid: { pct: 94, note: 'S43 New Hero #134: Primary Mid Lane outer-ring poke/stun & +30% MS kite mage.' },
    Roam: { pct: 68, note: 'Niche S43 Flex: Lv2–3 S2 ring slow & S1 knockback peel, but scales best with Mid gold.' },
  },
  franco: {
    Roam: { pct: 91, note: 'S43 Buffed: 2x passive regen + cheaper 95-mana Hook — premier suppress vs carry junglers.' },
  },
  helcurt: {
    Roam: { pct: 88, note: 'MPL Pick-Off Roam — Dark Night Falls vision denial + burst.' },
    Jungle: { pct: 87, note: 'Fast-clear snowball Assassin Jungle.' },
    EXP: { pct: 74, note: 'Situational bush-burst EXP flex.' },
  },
  natalia: {
    Roam: { pct: 87, note: 'Stealth pick-off Roam — hunts immobile marksmen & mages.' },
    Jungle: { pct: 82, note: 'Fast ambush Jungle flex.' },
  },
  saber: {
    Roam: { pct: 85, note: 'Pick-Off Roam — one-shots hyper-mobile assassins (Fanny/Ling).' },
    Jungle: { pct: 86, note: 'Point-and-click burst Jungle.' },
    EXP: { pct: 72, note: 'Situational assassin-counter EXP.' },
  },
  claude: {
    Gold: { pct: 94, note: 'MPL Gold staple — Blazing Duet 5v5 & split-push mobility.' },
    Jungle: { pct: 79, note: 'Classic Hyper-Farm Jungle flex.' },
  },
  roger: {
    Gold: { pct: 91, note: 'MPL Gold Lane bully — Wolf form executes & dodges burst.' },
    Jungle: { pct: 90, note: 'Fast-clear early-tempo Jungler.' },
    EXP: { pct: 79, note: 'Situational skirmish EXP flex.' },
  },
  natan: {
    Gold: { pct: 91, note: 'Late-game magic DPS Gold Lane carry.' },
    Jungle: { pct: 82, note: 'High-DPS scaling Jungle flex.' },
    Mid: { pct: 78, note: 'Magic wave-clear Mid flex.' },
  },
  yi_sun_shin: {
    Jungle: { pct: 91, note: 'Global vision & fast-scaling Jungle hypercarry.' },
    Gold: { pct: 80, note: 'Global Ult Gold Lane flex.' },
  },
  kimmy: {
    Mid: { pct: 88, note: 'Siege/poke magic Mid Lane flex.' },
    Gold: { pct: 87, note: 'High-tempo turret-push Gold Lane.' },
    Jungle: { pct: 82, note: 'Fast clear early-snowball Jungle.' },
  },
  moskov: {
    Gold: { pct: 93, note: 'Global Spear split-push & late-game Gold hypercarry.' },
    Jungle: { pct: 76, note: 'Fast-farm global Jungle flex.' },
  },
  karrie: {
    Gold: { pct: 92, note: 'Premier True-Damage tank-shredder Gold Lane.' },
    Jungle: { pct: 78, note: 'Anti-tank Jungle flex.' },
  },
  hirara: {
    Jungle: { pct: 93, note: 'High-mobility S41/42 Assassin Jungler.' },
    EXP: { pct: 82, note: 'Mobile skirmish EXP flex — strong flank & wall jumps.' },
    Mid: { pct: 76, note: 'Situational assassin-mid flex.' },
  },
  sora: {
    EXP: { pct: 91, note: 'Stance-shifting S41/42 EXP bruiser.' },
    Jungle: { pct: 86, note: 'Fast-clear skirmish Jungle flex.' },
  },
  marcel: {
    Roam: { pct: 91, note: 'Temporal Field control Roam setter.' },
    Mid: { pct: 83, note: 'Utility zoning Mid flex.' },
    EXP: { pct: 77, note: 'Situational control EXP flex.' },
  },
  zetian: {
    Mid: { pct: 93, note: 'Global Phoenix artillery Mid Mage.' },
    Roam: { pct: 76, note: 'Global vision/poke Roam flex.' },
  },
  obsidia: {
    Gold: { pct: 92, note: 'High-range execution Gold Lane Marksman.' },
    Jungle: { pct: 78, note: 'Scaling marksman Jungle flex.' },
  },
};

/**
 * Computes ANY hero's exact Lane Compatibility % (15–99%) in ANY of the 5 MLBB lanes,
 * combining:
 *  1. Curated MPL/M7 Tournament Pro Flex Meta (e.g. Minotaur EXP 85%, Kalea EXP 87%, Ruby Gold 89%)
 *  2. Hero's natural lane priority (`hero.lanes`)
 *  3. Kit-based mathematical role fit (frontline/sustain for EXP, objective/DPS for Jungle,
 *     burst/magic/waveclear for Mid, sustained DPS/scaling for Gold, CC/utility/low-gold value for Roam)
 */
export function getHeroLaneCompatibility(
  hero: Hero,
  lane: Lane,
  bracket: RankBracket = 'mythical_glory'
): HeroLaneCompatibility {
  const curated = TOURNAMENT_FLEX_META[hero.id]?.[lane];
  const nativeIdx = hero.lanes.indexOf(lane);
  const a = hero.attributes;

  // Kit-derived universal compatibility for all 133 heroes in any of the 5 lanes
  let kitPct = 42;
  if (lane === 'EXP') {
    kitPct =
      26 +
      a.sustain * 0.24 +
      a.frontline * 0.24 +
      hero.powerSpikes.early * 0.14 +
      a.cc * 0.1 +
      (hero.roles.includes('Fighter') || hero.roles.includes('Tank') ? 10 : 0) -
      (hero.roles.includes('Marksman') && a.frontline < 40 ? 14 : 0) -
      (hero.roles.includes('Support') && a.frontline < 55 ? 12 : 0);
  } else if (lane === 'Jungle') {
    kitPct =
      22 +
      a.objective * 0.28 +
      a.sustainedDps * 0.18 +
      a.burst * 0.14 +
      a.mobility * 0.14 +
      (hero.roles.includes('Assassin') || hero.roles.includes('Fighter') ? 8 : 0) -
      (hero.roles.includes('Support') && a.objective < 55 ? 18 : 0);
  } else if (lane === 'Mid') {
    kitPct =
      24 +
      a.burst * 0.26 +
      a.cc * 0.18 +
      a.mobility * 0.1 +
      (hero.roles.includes('Mage') ? 16 : hero.damageType === 'Magic' ? 9 : 0) -
      (hero.roles.includes('Tank') && a.burst < 55 ? 14 : 0);
  } else if (lane === 'Gold') {
    kitPct =
      22 +
      a.sustainedDps * 0.28 +
      hero.powerSpikes.late * 0.22 +
      a.burst * 0.12 +
      (hero.roles.includes('Marksman') ? 18 : hero.roles.includes('Mage') && a.sustainedDps >= 70 ? 8 : 0) -
      (hero.roles.includes('Tank') && a.sustainedDps < 55 ? 16 : 0) -
      (hero.roles.includes('Support') && a.sustainedDps < 55 ? 16 : 0);
  } else {
    // Roam: CC, frontline/peel, vision/utility, low-gold effectiveness
    kitPct =
      24 +
      a.cc * 0.3 +
      a.frontline * 0.2 +
      a.mobility * 0.14 +
      a.sustain * 0.1 +
      (hero.roles.includes('Tank') || hero.roles.includes('Support') ? 14 : 0) +
      (hero.tags.includes('Pick-Off') || hero.tags.includes('Hard-Engage') || hero.tags.includes('Healer') ? 8 : 0) -
      (hero.roles.includes('Marksman') && a.cc < 55 ? 18 : 0);
  }

  let compatibilityPct: number;
  let isTournamentFlex = false;
  let proNote = '';

  // Check LIVE empirical MPL tournament role picks first (e.g., Minotaur EXP 16g 71.7% WR, Cici Gold 60g 60.2% WR!)
  const liveMplLane = hero.proTournament?.mplLanes?.[lane];
  const hasStrongLiveMpl = Boolean(liveMplLane && liveMplLane.picks >= 3);

  if (hasStrongLiveMpl && liveMplLane) {
    const pickBoost = Math.min(12, Math.round(Math.log2(liveMplLane.picks + 1) * 2.5));
    const wrBoost = clampVal(Math.round((liveMplLane.winRate - 50) * 0.2), -5, 6);
    const baseLive = nativeIdx === 0 ? 86 : 79;
    const livePct = clampVal(baseLive + pickBoost + wrBoost + (bracket === 'pro_meta' ? 2 : 0), 76, 98);
    const curatedPct = curated ? curated.pct + (bracket === 'pro_meta' && nativeIdx === -1 ? 3 : 0) : 0;
    compatibilityPct = clampVal(Math.max(livePct, Math.round(curatedPct)), 76, 98);
    isTournamentFlex = nativeIdx !== 0;
    proNote = `Live MPL Data: ${liveMplLane.picks} pro games (${liveMplLane.winRate.toFixed(1)}% WR) in ${lane}${
      curated ? ` — ${curated.note}` : ''
    }`;
  } else if (curated) {
    // Boost tournament flex recognition slightly in Pro / Tournament bracket!
    const proLift = bracket === 'pro_meta' && nativeIdx === -1 ? 3 : 0;
    compatibilityPct = clampVal(Math.round(curated.pct + proLift), 20, 99);
    isTournamentFlex = nativeIdx !== 0 && curated.pct >= 74;
    proNote = curated.note;
  } else if (nativeIdx === 0) {
    compatibilityPct = clampVal(Math.round(86 + (kitPct - 60) * 0.28), 86, 97);
    proNote = `Primary natural ${lane} role (${hero.roles.join('/')}).`;
  } else if (nativeIdx === 1) {
    compatibilityPct = clampVal(Math.round(78 + (kitPct - 55) * 0.28), 75, 90);
    isTournamentFlex = compatibilityPct >= 80;
    proNote = `Natural secondary ${lane} flex option.`;
  } else if (nativeIdx >= 2) {
    compatibilityPct = clampVal(Math.round(70 + (kitPct - 50) * 0.25), 66, 84);
    proNote = `Multi-lane flex into ${lane}.`;
  } else {
    // Off-role hero: EVERY hero is playable, scored transparently by kit fit!
    compatibilityPct = clampVal(Math.round(kitPct), 18, 76);
    if (compatibilityPct >= 66) {
      proNote = `Pocket off-role ${lane} flex — kit stats hold up surprisingly well.`;
    } else if (compatibilityPct >= 48) {
      proNote = `Situational off-meta ${lane} pick — requires specific comp support.`;
    } else {
      proNote = `High-risk off-meta ${lane} pick — kit lacks core ${lane} wave/tempo tools.`;
    }
  }

  let tierLabel: HeroLaneCompatibility['tierLabel'];
  if (nativeIdx === 0 || (nativeIdx !== -1 && compatibilityPct >= 90)) {
    tierLabel = 'Natural Meta';
  } else if (isTournamentFlex && compatibilityPct >= 78) {
    tierLabel = 'Tournament Flex';
  } else if (compatibilityPct >= 70) {
    tierLabel = 'Viable Flex';
  } else if (compatibilityPct >= 50) {
    tierLabel = 'Situational';
  } else {
    tierLabel = 'Off-Meta Risk';
  }

  return {
    lane,
    compatibilityPct,
    tierLabel,
    isTournamentFlex,
    proNote,
  };
}

export function getAllLaneCompatibilities(
  hero: Hero,
  bracket: RankBracket = 'mythical_glory'
): Record<Lane, HeroLaneCompatibility> {
  return {
    EXP: getHeroLaneCompatibility(hero, 'EXP', bracket),
    Jungle: getHeroLaneCompatibility(hero, 'Jungle', bracket),
    Mid: getHeroLaneCompatibility(hero, 'Mid', bracket),
    Gold: getHeroLaneCompatibility(hero, 'Gold', bracket),
    Roam: getHeroLaneCompatibility(hero, 'Roam', bracket),
  };
}
