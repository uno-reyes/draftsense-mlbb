import type {
  AiBuildScenarioFocus,
  BuildArchetypeOverride,
  BuildArchetypeStyle,
  BuildItemRecommendation,
  DraftSlot,
  EarlyComponentRush,
  EmblemTalentSet,
  Hero,
  HeroBuildPlan,
  Lane,
  TeamCombinationBuildInsight,
  TeamSide,
} from '../types/draft';
import {
  getHeroBuildProfile,
  NO_MANA_HERO_IDS,
  type CuratedHeroBuildProfile,
} from '../data/heroBuildProfiles';
import { estimateHeroMovementProfile } from './movementSpeed';

export interface MlbbPenetrationMathResult {
  avgEnemyDef: number;
  preferPercentPen: boolean;
  percentPenDpsGainPct: number;
  flatPenDpsGainPct: number;
  recommendedPenType: 'percent' | 'flat';
  formulaNote: string;
}

/**
 * Exact MLBB Defense & Penetration Damage Multiplier Formula:
 *   M(def) = 120 / (120 + max(-60, def))
 * Compares %Penetration (Malefic Roar/Gun 35% Phys; Divine Glaive 40% Magic)
 * against Flat Penetration (Hunter Strike/Heptaseas 15 Phys; Genius Wand 20 Magic)
 * across the actual enemy team's projected mid/late-game defense profile.
 */
export function computeMlbbPenetrationMath(
  enemyHeroes: Hero[],
  damageType: 'Physical' | 'Magic'
): MlbbPenetrationMathResult {
  const dmgMult = (def: number) => 120 / (120 + Math.max(-60, def));

  const projectedDefs =
    enemyHeroes.length > 0
      ? enemyHeroes.map((h) => {
          const isTank = h.roles[0] === 'Tank' || h.attributes.frontline >= 82;
          const isBruiser = !isTank && (h.roles.includes('Fighter') || h.attributes.frontline >= 65);
          if (damageType === 'Physical') {
            return isTank ? 155 : isBruiser ? 98 : 44;
          }
          return isTank ? 118 : isBruiser ? 76 : 36;
        })
      : [damageType === 'Physical' ? 75 : 58];

  const avgEnemyDef = Math.round(
    projectedDefs.reduce((sum, d) => sum + d, 0) / projectedDefs.length
  );

  const basePctPenRate = damageType === 'Physical' ? 0.30 : 0.40;
  // Hunter Strike / Heptaseas = +15 Flat Phys PEN; Genius Wand = +10 Flat Magic PEN + 14 avg shred (2 stacks) = 24
  const flatPenVal = damageType === 'Physical' ? 15 : 24;

  let baseSum = 0;
  let pctPenSum = 0;
  let flatPenSum = 0;
  for (const def of projectedDefs) {
    // Malefic Roar / Divine Glaive bonus %PEN scales against high-DEF targets (up to +20% bonus)
    const bonusPctPen =
      def >= 65
        ? Math.min(0.20, (def - 60) * (damageType === 'Physical' ? 0.00125 : 0.001))
        : 0;
    const effectivePctPen = basePctPenRate + bonusPctPen;
    const baseM = dmgMult(def);
    const pctM = dmgMult(def * (1 - effectivePctPen));
    const flatM = dmgMult(def - flatPenVal);
    baseSum += baseM;
    pctPenSum += pctM;
    flatPenSum += flatM;
  }

  const percentPenDpsGainPct = Math.round(((pctPenSum / baseSum) - 1) * 1000) / 10;
  const flatPenDpsGainPct = Math.round(((flatPenSum / baseSum) - 1) * 1000) / 10;
  const preferPercentPen = percentPenDpsGainPct >= flatPenDpsGainPct;

  return {
    avgEnemyDef,
    preferPercentPen,
    percentPenDpsGainPct,
    flatPenDpsGainPct,
    recommendedPenType: preferPercentPen ? 'percent' : 'flat',
    formulaNote: preferPercentPen
      ? `%PEN +${percentPenDpsGainPct}% DPS vs avg ${avgEnemyDef} ${damageType === 'Physical' ? 'Phys' : 'Magic'} DEF (beats Flat PEN +${flatPenDpsGainPct}%)`
      : `Flat PEN +${flatPenDpsGainPct}% DPS vs avg ${avgEnemyDef} ${damageType === 'Physical' ? 'Phys' : 'Magic'} DEF (beats %PEN +${percentPenDpsGainPct}%)`,
  };
}

interface ThreatProfile {
  sustainHeroes: Hero[];
  tankyHeroes: Hero[];
  magicBurstHeroes: Hero[];
  magicDpsHeroes: Hero[];
  physSkillBurstHeroes: Hero[];
  attackSpeedCritHeroes: Hero[];
  trueBurstHeroes: Hero[];
  heavyCCHeroes: Hero[];
  diveAssassins: Hero[];
}

function analyzeEnemyThreats(enemyHeroes: Hero[]): ThreatProfile {
  const sustainHeroes = enemyHeroes.filter(
    (h) =>
      h.tags.includes('Healer') ||
      h.attributes.sustain >= 82 ||
      ['estes', 'floryn', 'angela', 'uranus', 'yu_zhong', 'ruby', 'alice', 'esmeralda', 'alpha', 'lukas', 'alucard', 'thamuz', 'kalea'].includes(h.id)
  );
  const tankyHeroes = enemyHeroes.filter((h) => h.attributes.frontline >= 82);
  const magicBurstHeroes = enemyHeroes.filter(
    (h) => h.damageType === 'Magic' && h.attributes.burst >= 82
  );
  const magicDpsHeroes = enemyHeroes.filter(
    (h) =>
      (h.damageType === 'Magic' || h.damageType === 'Hybrid') &&
      h.attributes.sustainedDps >= 76 &&
      !['kadita', 'eudora'].includes(h.id)
  );
  const physSkillBurstHeroes = enemyHeroes.filter(
    (h) =>
      h.damageType === 'Physical' &&
      h.attributes.burst >= 82 &&
      (h.roles.includes('Assassin') || h.roles.includes('Fighter') || ['granger', 'brody', 'beatrix', 'clint'].includes(h.id))
  );
  const attackSpeedCritHeroes = enemyHeroes.filter(
    (h) =>
      h.roles.includes('Marksman') &&
      h.attributes.sustainedDps >= 84 &&
      !['granger', 'brody'].includes(h.id)
  );
  const trueBurstHeroes = enemyHeroes.filter(
    (h) =>
      h.damageType === 'True' ||
      ['lesley', 'karrie', 'alpha', 'x_borg', 'martis', 'gord', 'balmond', 'aldous', 'brody'].includes(h.id)
  );
  const heavyCCHeroes = enemyHeroes.filter((h) => h.attributes.cc >= 82);
  const diveAssassins = enemyHeroes.filter(
    (h) => h.roles.includes('Assassin') || h.tags.includes('Backline-Dive')
  );

  return {
    sustainHeroes,
    tankyHeroes,
    magicBurstHeroes,
    magicDpsHeroes,
    physSkillBurstHeroes,
    attackSpeedCritHeroes,
    trueBurstHeroes,
    heavyCCHeroes,
    diveAssassins,
  };
}

const DIRE_HIT_ROAMERS = new Set(['selena', 'natalia', 'helcurt', 'saber', 'kadita', 'chou', 'khaleed']);
const THUNDER_BELT_HEROES = new Set([
  'badang', 'khaleed', 'hylos', 'edith', 'gatotkaca', 'chou', 'kalea',
  'hilda', 'chip', 'baxia', 'carmilla', 'phoveus', 'marcel', 'gloo', 'minotaur',
]);
const TANK_JUNGLERS = new Set(['fredrinn', 'barats', 'baxia', 'akai', 'hylos', 'gloo']);
const SKY_PIERCER_FINISHERS = new Set([
  'hirara', 'suyou', 'fanny', 'ling', 'hayabusa', 'joy', 'nolan', 'lancelot',
  'gusion', 'aamon', 'harley', 'julian', 'kadita', 'kagura', 'helcurt', 'saber',
  'natalia', 'granger', 'sora', 'hanzo',
]);
const WAR_CRY_CORE_HEROES = new Set([
  'karrie', 'claude', 'moskov', 'obsidia', 'cici', 'alpha', 'lukas',
  'ruby', 'sora', 'thamuz', 'x_borg', 'yu_zhong', 'freya', 'alucard', 'sun', 'argus',
]);
const TEMPORAL_REIGN_HEROES = new Set([
  'harith', 'joy', 'julian', 'hayabusa', 'ling', 'valentina', 'lunox',
  'granger', 'hirara', 'lylia', 'xavier', 'pharsa', 'zetian', 'natan',
]);
const ROSE_GOLD_FIGHTERS = new Set([
  'alucard', 'alpha', 'freya', 'sun', 'argus', 'ruby', 'sora', 'masha', 'lukas',
]);

const ITEM_GOLD_COST: Record<string, number> = {
  'Tough Boots': 700,
  'Warrior Boots': 720,
  'Magic Shoes': 710,
  'Arcane Boots': 690,
  'Swift Boots': 710,
  'Rapid Boots': 750,
  'Sky Piercer': 1500,
  'Thunder Belt': 1820,
  'Clock of Destiny': 1950,
  'Dominance Ice': 2010,
  'Flask of the Oasis': 1850,
  'Fleeting Time': 2050,
  'War Axe': 2100,
  'Hunter Strike': 2010,
  'Sea Halberd': 2050,
  'Glowing Wand': 2150,
  'Genius Wand': 2000,
  'Enchanted Talisman': 1870,
  'Wishing Lantern': 2250,
  'Blade of the Heptaseas': 1950,
  'Corrosion Scythe': 2050,
  'Demon Hunter Sword': 2180,
  'Golden Staff': 2000,
  "Haas's Claws": 2020,
  "Berserker's Fury": 2390,
  'Great Dragon Spear': 2140,
  'Malefic Roar': 2060,
  'Malefic Gun': 2060,
  'Wind of Nature': 1910,
  'Windtalker': 1880,
  'Rose Gold Meteor': 1820,
  'Endless Battle': 2470,
  'Blade of Despair': 3010,
  'Holy Crystal': 3000,
  'Divine Glaive': 1970,
  'Lightning Truncheon': 2250,
  'Feather of Heaven': 2030,
  'Starlium Scythe': 2220,
  'Concentrated Energy': 2020,
  'Blood Wings': 2100,
  'Winter Crown': 1910,
  'Immortality': 2120,
  'Antique Cuirass': 2170,
  "Athena's Shield": 2150,
  'Radiant Armor': 1880,
  'Chastise Pauldron': 2100,
  'Cursed Helmet': 1910,
  'Guardian Helmet': 2200,
  'Oracle': 1850,
  'Brute Force Breastplate': 1870,
  "Queen's Wings": 2250,
  'Blade Armor': 1910,
  'Ice Queen Wand': 2240,
};

const LANE_BASE_GPM: Record<Lane, number> = {
  Gold: 810, // Patch 2.2.23 Mythic Honor+ & Pro: +60% Gold Lane Siege Minion gold bonus!
  Jungle: 740,
  Mid: 640,
  EXP: 620,
  Roam: 440,
};

export function getEffectiveLaneGpm(
  lane: Lane,
  scenarioFocus: AiBuildScenarioFocus = 'balanced'
): number {
  const base = LANE_BASE_GPM[lane] ?? 620;
  const mult =
    scenarioFocus === 'ahead_snowball'
      ? 1.14
      : scenarioFocus === 'behind_defend'
        ? 0.84
        : 1.0;
  return Math.round(base * mult);
}

export function getItemGoldCost(name: string): number {
  return ITEM_GOLD_COST[getBaseItemName(name)] ?? 2050;
}

function formatEstMinute(minFloat: number): string {
  const totalSec = Math.max(55, Math.round(minFloat * 60));
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor((totalSec % 60) / 15) * 15; // clean 15s steps
  return `~${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Checks whether an item is still useful/stackable at the estimated game minute it would finish.
 * E.g. Sky Piercer after 6:30 or Thunder Belt after 7:45 is too late to stack effectively!
 */
export function isItemUsefulAtMinute(
  itemName: string,
  slotIndex: number,
  estMinute: number
): { useful: boolean; reason?: string } {
  const base = getBaseItemName(itemName);
  if (base === 'Sky Piercer' && (slotIndex >= 2 || estMinute > 6.5)) {
    return {
      useful: false,
      reason: `Skipped Sky Piercer at ${formatEstMinute(estMinute)} (too late to stack — instant Pen/ATK is stronger).`,
    };
  }
  if (base === 'Thunder Belt' && (slotIndex >= 3 || estMinute > 7.8)) {
    return {
      useful: false,
      reason: `Skipped Thunder Belt at ${formatEstMinute(estMinute)} (too late to build Hybrid DEF stacks — instant flat EHP is stronger).`,
    };
  }
  if (base === 'Clock of Destiny' && (slotIndex >= 3 || estMinute > 8.5)) {
    return {
      useful: false,
      reason: `Skipped Clock of Destiny at ${formatEstMinute(estMinute)} (past early scaling window — immediate Magic Power is stronger).`,
    };
  }
  if (base === 'Cursed Helmet' && (slotIndex >= 3 || estMinute > 7.8)) {
    return {
      useful: false,
      reason: `Skipped Cursed Helmet at ${formatEstMinute(estMinute)} (early clear window passed — Guardian Helmet / Dominance Ice scales better).`,
    };
  }
  return { useful: true };
}

export function annotateItemBuildTimings(
  items: BuildItemRecommendation[],
  lane: Lane,
  scenarioFocus: AiBuildScenarioFocus = 'balanced'
): BuildItemRecommendation[] {
  const gpm = getEffectiveLaneGpm(lane, scenarioFocus);
  let cumGold = 0;
  return items.map((item) => {
    const cost = getItemGoldCost(item.name);
    cumGold += cost;
    const estMinute = Math.round((cumGold / gpm) * 10) / 10;
    return {
      ...item,
      costGold: cost,
      estMinute,
      estMinuteLabel: formatEstMinute(estMinute),
    };
  });
}

const ITEM_CDR_PCT: Record<string, number> = {
  'Magic Shoes': 10,
  'Enchanted Talisman': 20,
  'Fleeting Time': 15,
  'Oracle': 10,
  'War Axe': 10,
  'Hunter Strike': 10,
  'Endless Battle': 10,
  'Thunder Belt': 10,
  'Brute Force Breastplate': 10,
  "Queen's Wings": 10,
  'Wishing Lantern': 10,
  'Great Dragon Spear': 10,
  'Flask of the Oasis': 10,
  'Starlium Scythe': 10,
  'Lightning Truncheon': 10,
};

function getBaseItemName(name: string): string {
  return name.replace(/\s*\((Conceal|Favor|Encourage|Dire Hit)\)$/i, '').trim();
}

function getRoamBlessingSuffix(name: string): string {
  const m = name.match(/\s*\((Conceal|Favor|Encourage|Dire Hit)\)$/i);
  return m ? m[0] : '';
}

/**
 * Enforces MLBB's strict 40% CDR Cap (45% with Enchanted Talisman).
 * If a build exceeds the cap while wearing Magic Shoes, automatically swaps
 * Magic Shoes -> Tough Boots (or Arcane Boots for burst mages) so zero gold is wasted!
 */
export function enforceCdrCap(
  items: BuildItemRecommendation[],
  emblemName: string,
  hero: Hero
): {
  items: BuildItemRecommendation[];
  cdrSummary: NonNullable<HeroBuildPlan['cdrSummary']>;
} {
  const hasTalisman = items.some((i) => getBaseItemName(i.name) === 'Enchanted Talisman');
  const capPct = hasTalisman ? 45 : 40;
  const emblemCdr = emblemName === 'Support Emblem' ? 10 : emblemName === 'Mage Emblem' ? 5 : 0;

  const calcCdr = (list: BuildItemRecommendation[]) =>
    emblemCdr + list.reduce((sum, i) => sum + (ITEM_CDR_PCT[getBaseItemName(i.name)] ?? 0), 0);

  let totalCdrPct = calcCdr(items);
  let autoSwappedBoots = false;
  let updatedItems = items;

  if (totalCdrPct > capPct && items[0] && getBaseItemName(items[0].name) === 'Magic Shoes') {
    const suffix = getRoamBlessingSuffix(items[0].name);
    const swapTo =
      hero.damageType === 'Magic' && hero.attributes.burst >= 84 && !suffix
        ? 'Arcane Boots'
        : 'Tough Boots';
    updatedItems = items.map((item, idx) =>
      idx === 0
        ? {
            ...item,
            name: `${swapTo}${suffix}`,
            reason: `CDR Cap Guard (${totalCdrPct}% > ${capPct}% cap): swapped Magic Shoes → ${swapTo} for zero wasted CDR gold`,
          }
        : item
    );
    totalCdrPct = calcCdr(updatedItems);
    autoSwappedBoots = true;
  }

  const effectiveCdr = Math.min(capPct, totalCdrPct);
  const note = autoSwappedBoots
    ? `Auto-swapped Magic Shoes to avoid CDR overcap → ${effectiveCdr}% / ${capPct}% cap`
    : totalCdrPct > capPct
      ? `${effectiveCdr}% / ${capPct}% cap (${totalCdrPct - capPct}% excess from utility passives)`
      : `${effectiveCdr}% / ${capPct}% cap (optimal gold efficiency)`;

  return {
    items: updatedItems,
    cdrSummary: {
      totalCdrPct: effectiveCdr,
      capPct,
      autoSwappedBoots,
      note,
    },
  };
}

function chooseRoamBlessing(
  hero: Hero,
  allyHeroes: Hero[]
): NonNullable<HeroBuildPlan['roamBlessing']> {
  if (hero.tags.includes('Healer') || hero.tags.includes('Shield-Sustain') || ['angela', 'floryn', 'estes', 'rafaela', 'mathilda', 'diggie'].includes(hero.id)) {
    return {
      name: 'Favor',
      reason: `Amplifies ${hero.name}'s team heals/shields every 10s for clutch carry saves.`,
    };
  }
  if (DIRE_HIT_ROAMERS.has(hero.id)) {
    return {
      name: 'Dire Hit',
      reason: `Adds burst execute damage on pick-offs (Patch 2.2.23: poke enemies for bonus Roam gold).`,
    };
  }
  const hasHardEngageKit =
    hero.tags.includes('Hard-Engage') ||
    hero.tags.includes('Pick-Off') ||
    ['tigreal', 'atlas', 'khufra', 'minotaur', 'kaja', 'franco', 'marcel', 'kalea', 'chou', 'carmilla'].includes(hero.id);
  if (hasHardEngageKit) {
    return {
      name: 'Conceal',
      reason: `Team camouflage + MS burst unlocks surprise 5v5 sets & bush engages.`,
    };
  }
  const allyAutoAttackers = allyHeroes.filter(
    (a) => a.roles.includes('Marksman') || a.attributes.sustainedDps >= 84
  );
  return {
    name: 'Encourage',
    reason:
      allyAutoAttackers.length >= 1
        ? `Team aura (+Adaptive ATK & +ASpd) supercharges ${allyAutoAttackers[0].name} DPS in teamfights.`
        : `Consistent team-wide Adaptive ATK + Attack Speed aura for extended 5v5 brawls.`,
  };
}

function chooseRetributionBlessing(
  hero: Hero,
  enemyHeroes: Hero[]
): NonNullable<HeroBuildPlan['retributionBlessing']> {
  if (TANK_JUNGLERS.has(hero.id) || (hero.roles[0] === 'Tank' && hero.attributes.frontline >= 80)) {
    return {
      name: 'Bloody Retribution',
      reason: `S43 Buffed Retribution + Stacking Max HP Blessing — scales off ${hero.name}'s Max HP during Turtle/Lord contests.`,
    };
  }
  const highMobilityEnemies = enemyHeroes.filter((e) => e.attributes.mobility >= 82);
  const iceRetriPreferred = new Set([
    'fanny', 'ling', 'joy', 'lancelot', 'hayabusa', 'yi_sun_shin', 'granger', 'karrie', 'claude', 'roger',
  ]);
  if (highMobilityEnemies.length >= 2 || iceRetriPreferred.has(hero.id)) {
    return {
      name: 'Ice Retribution',
      reason:
        highMobilityEnemies.length >= 2
          ? `S43 Stacking Adaptive ATK Blessing — steals MS to lock down mobile enemies (${highMobilityEnemies.slice(0, 2).map((e) => e.name).join(' & ')}).`
          : `S43 Stacking Adaptive ATK Blessing — steals target MS for sticky chase & safe kite/escape after dives.`,
    };
  }
  return {
    name: 'Flame Retribution',
    reason: `S43 Buffed Retribution + Stacking Adaptive ATK Blessing — wins 1v1 river duels & bursts carries faster.`,
  };
}

function analyzeDirectLaneMatchup(
  hero: Hero,
  lane: Lane,
  directEnemy: Hero | null
): {
  summary?: NonNullable<HeroBuildPlan['directLaneMatchup']>;
  earlyRush?: EarlyComponentRush;
  preferredLaneBoot?: 'Tough Boots' | 'Warrior Boots';
} {
  if (!directEnemy || lane === 'Roam') return {};

  const highPressure =
    directEnemy.powerSpikes.early >= 80 ||
    directEnemy.attributes.burst >= 84 ||
    directEnemy.attributes.sustain >= 84;
  const medPressure =
    directEnemy.powerSpikes.early >= 72 ||
    directEnemy.attributes.burst >= 76 ||
    directEnemy.attributes.sustain >= 76;
  const pressureLevel: 'high' | 'medium' | 'even' = highPressure
    ? 'high'
    : medPressure
      ? 'medium'
      : 'even';

  // Magic lane opponent (e.g. Harith/Natan/Lunox Gold, or Magic EXP like Esmeralda/Guinevere/Alice)
  if (directEnemy.damageType === 'Magic' && (lane === 'Gold' || lane === 'EXP' || lane === 'Mid')) {
    return {
      summary: {
        enemyHeroName: directEnemy.name,
        pressureLevel,
        earlyCounterItem: 'Silence Robe',
        laneTip: `Direct ${lane} vs ${directEnemy.name} (Magic): grab Tough Boots / Silence Robe before finishing full core to survive Lv.4 all-in.`,
      },
      earlyRush:
        pressureLevel !== 'even'
          ? {
              itemName: 'Silence Robe',
              costGold: 1020,
              buyMinute: '2:15 – 3:30',
              buildsInto: directEnemy.attributes.sustainedDps >= 78 ? 'Radiant Armor' : "Athena's Shield",
              reason: `Direct 1v1 ${lane} counter vs ${directEnemy.name}'s early Magic lane pressure.`,
              triggeredBy: [directEnemy.name],
            }
          : undefined,
      preferredLaneBoot: lane === 'Gold' || lane === 'EXP' ? 'Tough Boots' : undefined,
    };
  }

  // High-sustain direct laner (e.g. Uranus, Ruby, Yu Zhong, Esmeralda, Alpha, Lukas, Thamuz)
  if (directEnemy.attributes.sustain >= 82 && (lane === 'EXP' || lane === 'Gold')) {
    const isCarry = hero.roles.includes('Marksman') || hero.roles.includes('Assassin');
    return {
      summary: {
        enemyHeroName: directEnemy.name,
        pressureLevel: 'high',
        earlyCounterItem: isCarry ? 'Sea Halberd' : 'Black Ice Shield',
        laneTip: `Direct ${lane} vs high-sustain ${directEnemy.name}: prioritize early Anti-Heal before extended Lv.4 trades.`,
      },
      earlyRush: !isCarry
        ? {
            itemName: 'Black Ice Shield',
            costGold: 880,
            buyMinute: '2:00 – 3:15',
            buildsInto: 'Dominance Ice',
            reason: `Direct 1v1 ${lane} rush into Dominance Ice to cut ${directEnemy.name}'s lane sustain.`,
            triggeredBy: [directEnemy.name],
          }
        : undefined,
    };
  }

  // Physical Skill-Burst laner (Brody, Clint, Beatrix, Dyrroth, Paquito, Chou, Khaleed, Arlott)
  if (
    directEnemy.damageType === 'Physical' &&
    directEnemy.attributes.burst >= 82 &&
    (lane === 'Gold' || lane === 'EXP')
  ) {
    return {
      summary: {
        enemyHeroName: directEnemy.name,
        pressureLevel: 'high',
        earlyCounterItem: 'Dreadnaught Armor',
        laneTip: `Direct ${lane} vs burst ${directEnemy.name}: Warrior Boots + 730g Dreadnaught Armor shuts down Lv.4 kill threat.`,
      },
      earlyRush: {
        itemName: 'Dreadnaught Armor',
        costGold: 730,
        buyMinute: '2:00 – 3:15',
        buildsInto: 'Antique Cuirass',
        reason: `Direct 1v1 ${lane} counter: cheap 730g armor cuts ${directEnemy.name}'s skill burst by up to 12%.`,
        triggeredBy: [directEnemy.name],
      },
      preferredLaneBoot: 'Warrior Boots',
    };
  }

  // Attack-speed Gold laner (Claude, Karrie, Moskov, Wanwan, Melissa, Miya)
  if (directEnemy.roles.includes('Marksman') && directEnemy.attributes.sustainedDps >= 84 && lane === 'Gold') {
    return {
      summary: {
        enemyHeroName: directEnemy.name,
        pressureLevel,
        earlyCounterItem: 'Steel Legplates',
        laneTip: `Direct Gold vs ASpd ${directEnemy.name}: early Steel Legplates (530g) wins short trades before 1st Turtle.`,
      },
      earlyRush: {
        itemName: 'Steel Legplates',
        costGold: 530,
        buyMinute: '1:45 – 3:00',
        buildsInto: 'Warrior Boots / Wind of Nature',
        reason: `Direct 1v1 Gold trade tax vs ${directEnemy.name}'s sustained basic-attack poke.`,
        triggeredBy: [directEnemy.name],
      },
    };
  }

  return {
    summary: {
      enemyHeroName: directEnemy.name,
      pressureLevel,
      laneTip: `Direct ${lane} vs ${directEnemy.name}: focus on wave priority & hitting your 1st-item spike cleanly.`,
    },
  };
}

function analyzeRotationTempo(
  allyHeroes: Hero[],
  enemyHeroes: Hero[],
  lane: Lane
): HeroBuildPlan['rotationTempo'] {
  if (allyHeroes.length === 0 || enemyHeroes.length === 0) return undefined;

  const avgMs = (list: Hero[]) => {
    // Focus on rotation core (Mid/Roam/Jungle) when available, else full team average
    const rotCore = list.filter(
      (h) =>
        h.lanes.includes('Mid') ||
        h.lanes.includes('Roam') ||
        h.lanes.includes('Jungle') ||
        h.roles.includes('Assassin') ||
        h.roles.includes('Mage') ||
        h.roles.includes('Support')
    );
    const sample = rotCore.length >= 2 ? rotCore.slice(0, 3) : list;
    const sum = sample.reduce(
      (acc, h) =>
        acc +
        estimateHeroMovementProfile({
          hero: h,
          lane: h.lanes[0] ?? 'Mid',
          level: 4,
          itemsCompleted: 1,
          timeSec: 120,
          pos: { x: 50, y: 50 },
          mapVariant: 'healing_turtle',
        }).effectiveMs,
      0
    );
    return Math.round(sum / sample.length);
  };

  const allyTrioMs = avgMs(allyHeroes);
  const enemyTrioMs = avgMs(enemyHeroes);
  const deltaMs = allyTrioMs - enemyTrioMs;
  const status: 'faster' | 'even' | 'slower' =
    deltaMs >= 16 ? 'faster' : deltaMs <= -16 ? 'slower' : 'even';

  const recommendation =
    status === 'slower'
      ? lane === 'Mid' || lane === 'Roam'
        ? `Enemy rotates faster (${deltaMs} MS) — equip Wilderness Blessing (+10% River MS) to avoid arriving late to 2:00 Turtle & side ganks.`
        : `Enemy Mid/Roam rotates faster (${deltaMs} MS) — respect fog & ward river bush before pushing past halfway.`
      : status === 'faster'
        ? `Your team holds river tempo (+${deltaMs} MS) — shove Mid first and invade or trap side-lane bushes early.`
        : `Even river rotation speed (${deltaMs >= 0 ? '+' : ''}${deltaMs} MS) — first Mid wave-clear decides 2:00 Turtle bush control.`;

  return { allyTrioMs, enemyTrioMs, deltaMs, status, recommendation };
}

function computeScalingTempoTag(
  hero: Hero,
  allyHeroes: Hero[],
  enemyHeroes: Hero[],
  scenarioFocus: AiBuildScenarioFocus
): string {
  if (scenarioFocus === 'ahead_snowball') return '🔥 Snowballing — Press Lead (<14m)';
  if (scenarioFocus === 'behind_defend') return '🛡️ Behind — Stabilize & High-Ground';
  if (scenarioFocus === 'split_duel') return '⚔️ 1-3-1 Split & 1v1 Duel Tempo';
  if (scenarioFocus === 'teamfight_objective') return '🏆 5v5 Objective Brawl Tempo';

  const allyEarly =
    allyHeroes.length > 0
      ? allyHeroes.reduce((s, h) => s + h.powerSpikes.early, 0) / allyHeroes.length
      : hero.powerSpikes.early;
  const allyLate =
    allyHeroes.length > 0
      ? allyHeroes.reduce((s, h) => s + h.powerSpikes.late, 0) / allyHeroes.length
      : hero.powerSpikes.late;
  const enemyLate =
    enemyHeroes.length > 0
      ? enemyHeroes.reduce((s, h) => s + h.powerSpikes.late, 0) / enemyHeroes.length
      : 75;

  if (allyEarly >= 78 && allyLate < enemyLate - 4) return '⚡ Early Snowball Comp (<14m)';
  if (allyLate >= 82 && allyLate > enemyLate + 3) return '⏳ Late-Game Scaling Comp (15m+)';
  return '⚖️ Mid-Game Power Spike (8–14m)';
}

function buildLateGameSwapChain(
  hero: Hero,
  archetype: BuildArchetypeStyle
): string[] {
  if (hero.roles.includes('Marksman') && archetype === 'damage') {
    return [
      'Immortality (popped)',
      'Wind of Nature (2s Phys Immune)',
      'Rose Gold Meteor (Lifeline Shield)',
      '20m+ Boots → Great Dragon Spear / Windtalker',
    ];
  }
  if (hero.damageType === 'Magic' && archetype === 'damage') {
    return [
      'Immortality / Blood Wings',
      'Winter Crown (2s Freeze)',
      'Immortality (CD back)',
      '20m+ Boots → Blood Wings',
    ];
  }
  if (archetype === 'damage') {
    return [
      'Immortality (popped)',
      'Winter Crown (dodge burst)',
      'Rose Gold Meteor (shield + MS)',
    ];
  }
  return [
    'Immortality (popped)',
    'Winter Crown (bait enemy engage)',
    'Guardian Helmet / Antique Cuirass',
  ];
}

const HYBRID_MAGIC_PIVOT_HEROES = new Set([
  'bane', 'natan', 'kimmy', 'julian', 'edith', 'gatotkaca', 'guinevere',
  'silvanna', 'esmeralda', 'kaja', 'angela', 'diggie', 'mathilda', 'harith',
]);
const HEAVY_SHIELD_HEROES = new Set([
  'esmeralda', 'lolita', 'angela', 'mathilda', 'diggie', 'harith', 'freya', 'hanabi', 'lapu_lapu', 'phoveus',
]);
const MULTI_TICK_MAGIC_HEROES = new Set([
  'kimmy', 'zhuxin', 'yve', 'change', 'gord', 'lylia', 'harith', 'natan', 'lunox', 'alice',
]);
const CRIT_MM_HEROES = new Set(['layla', 'miya', 'bruno', 'irithel', 'lesley', 'melissa']);
const HEAVY_SLOW_ZONE_HEROES = new Set([
  'yve', 'valir', 'lylia', 'hylos', 'zhuxin', 'rafaela', 'angela', 'floryn',
]);

function analyzeDamageMixAdaptation(
  hero: Hero,
  allyHeroes: Hero[]
): HeroBuildPlan['damageMixAdaptation'] {
  if (allyHeroes.length < 4) return undefined;
  const physCount = allyHeroes.filter((h) => h.damageType === 'Physical').length;
  const magicCount = allyHeroes.filter((h) => h.damageType === 'Magic').length;

  if (physCount >= 4) {
    if (HYBRID_MAGIC_PIVOT_HEROES.has(hero.id)) {
      return {
        severity: 'pivot',
        note: `4-Physical Draft Detected: lean into ${hero.name}'s Magic scaling (${hero.id === 'bane' ? 'Clock of Destiny + Lightning Truncheon + Holy Crystal' : 'Magic Power + Divine Glaive'}) so enemies cannot stack pure Armor!`,
      };
    }
    if (hero.damageType === 'Physical') {
      return {
        severity: 'warning',
        note: `4+ Physical allies: enemy WILL stack Antique Cuirass + Warrior Boots — finish %PEN (Malefic Roar/Gun) 1 slot earlier!`,
      };
    }
  }

  if (magicCount >= 4 && hero.damageType === 'Magic') {
    return {
      severity: 'warning',
      note: `4+ Magic allies: enemy WILL stack Athena's Shield + Radiant Armor — pair Divine Glaive + Genius Wand for double Magic shred!`,
    };
  }

  return undefined;
}

function buildProTechTip(params: {
  hero: Hero;
  lane: Lane;
  archetype: BuildArchetypeStyle;
  allyHeroes: Hero[];
  enemyHeroes: Hero[];
  threats: ThreatProfile;
}): HeroBuildPlan['proTechTip'] {
  const { hero, lane, archetype, allyHeroes, enemyHeroes, threats } = params;

  // 1. Hybrid Magic Bane Pocket Build when team is heavy Physical
  const allyPhys = allyHeroes.filter((h) => h.damageType === 'Physical').length;
  if (hero.id === 'bane' && allyPhys >= 3) {
    return {
      badge: 'POCKET TECH',
      title: 'Full Magic Push & Mega-Heal Bane',
      detail: `Your team already has ${allyPhys} Physical heroes — pivot Magic Bane (Clock of Destiny → Lightning Truncheon → Holy Crystal) for massive S2 heals & Ult turret siege!`,
      triggerItems: ['Clock of Destiny', 'Lightning Truncheon', 'Holy Crystal'],
    };
  }

  // 2. Anti-Shield Shred Tech (2+ Shield enemies)
  const shieldEnemies = enemyHeroes.filter((e) => HEAVY_SHIELD_HEROES.has(e.id));
  if (shieldEnemies.length >= 2) {
    const names = shieldEnemies.slice(0, 2).map((e) => e.name).join(' & ');
    return {
      badge: 'SHIELD SHRED',
      title: `Lifebane Cuts ${names} Shields by -50%`,
      detail: `Anti-Heal items (Dominance Ice / Glowing Wand / Sea Halberd) also cut enemy SHIELDS by 50% — rush Lifebane before mid-game clashes!`,
      triggerItems: [
        archetype === 'tank' || archetype === 'semi'
          ? 'Dominance Ice'
          : hero.damageType === 'Magic'
            ? 'Glowing Wand'
            : 'Sea Halberd',
      ],
    };
  }

  // 3. Anti-Suppress / Anti-Untargetable Outplay Tech
  const outplayThreats = enemyHeroes.filter((e) =>
    ['hayabusa', 'saber', 'chou', 'franco', 'barats'].includes(e.id)
  );
  if (outplayThreats.length >= 1 && archetype === 'damage') {
    const tName = outplayThreats[0].name;
    const isSuppress = ['franco', 'barats'].includes(outplayThreats[0].id);
    return {
      badge: 'PRO OUTPLAY',
      title: isSuppress
        ? `Countering ${tName} Suppress (Purify Fails!)`
        : `Winter Crown Cancels ${tName}'s Lock-On`,
      detail: isSuppress
        ? `Purify CANNOT cleanse ${tName}'s Suppress — rely on Flicker spacing + Rose Gold auto-shield (procs even while suppressed!).`
        : `Pop Winter Crown mid-${tName} Ult to drop targeting completely (works on Physical carries too — grants Adaptive ATK!).`,
      triggerItems: isSuppress ? ['Rose Gold Meteor'] : ['Winter Crown'],
    };
  }

  // 4. Multi-Tick Radiant Armor vs 1-Combo Athena's Shield Precision Tech
  const multiTickMagic = enemyHeroes.filter((e) => MULTI_TICK_MAGIC_HEROES.has(e.id));
  if (multiTickMagic.length >= 2 && (archetype === 'tank' || archetype === 'semi')) {
    return {
      badge: 'EHP MATH',
      title: `Radiant Armor Beats Athena's vs ${multiTickMagic.slice(0, 2).map((e) => e.name).join(' & ')}`,
      detail: `Multi-tick Magic DPS pops Athena's 3s shield early — Radiant Armor's stacking Magic DEF gives higher sustained EHP past 3+ hits.`,
      triggerItems: ['Radiant Armor'],
    };
  }

  // 5. Crit MM Blade Armor + Chastise Pauldron Combo Tech
  const critEnemies = enemyHeroes.filter((e) => CRIT_MM_HEROES.has(e.id));
  if (critEnemies.length >= 1 && archetype === 'tank') {
    return {
      badge: 'ANTI-CRIT TECH',
      title: `Chastise + Blade Armor Shuts Down ${critEnemies[0].name}`,
      detail: `Chastise Pauldron caps Attack Speed to 80% while Blade Armor cuts Crit Damage by 20% and reflects basic attacks.`,
      triggerItems: ['Chastise Pauldron', 'Blade Armor'],
    };
  }

  // 6. Tanky-Trinity Marksman Tech vs Heavy Dive
  if (['claude', 'karrie', 'moskov', 'melissa'].includes(hero.id) && threats.diveAssassins.length >= 2) {
    return {
      badge: 'MPL POCKET TECH',
      title: `Tanky-Trinity ${hero.name} (Anti-Dive)`,
      detail: `Trinity core (Corrosion + DHS + Golden Staff) already melts tanks — slot Brute Force / Rose Gold / Wind of Nature in Slot 5 so enemy divers cannot 1-shot you.`,
      triggerItems: ['Rose Gold Meteor', 'Wind of Nature'],
    };
  }

  // 7. Thunder Belt Stacker Tech
  if (THUNDER_BELT_HEROES.has(hero.id) && (lane === 'Roam' || lane === 'EXP')) {
    return {
      badge: 'STACKING TECH',
      title: `Early Thunder Belt Trading (${hero.name})`,
      detail: `Every 4s skill-enhanced basic attack permanently grants +1 Hybrid DEF — trade aggressively in lane/river to hit 25+ stacks before 12:00 Lord!`,
      triggerItems: ['Thunder Belt'],
    };
  }

  // 8. Raid-Boss Sustain Tech when enemy lacks strong Anti-Heal
  if (['esmeralda', 'uranus', 'alice', 'ruby', 'yu_zhong'].includes(hero.id) && threats.trueBurstHeroes.length === 0) {
    return {
      badge: 'RAID-BOSS TECH',
      title: `Unkillable Frontline Sustain (${hero.name})`,
      detail: `Zero enemy True-Damage shredders detected — Oracle + Hybrid DEF turns ${hero.name} into an unkillable 1v3 zone controller.`,
      triggerItems: ['Oracle'],
    };
  }

  return undefined;
}

function buildSpikeTimeline(
  hero: Hero,
  lane: Lane,
  items: BuildItemRecommendation[],
  rushes: EarlyComponentRush[]
): NonNullable<HeroBuildPlan['spikeTimeline']> {
  const rushLabel = rushes[0] ? `${items[0]?.name} + ${rushes[0].itemName}` : items[0]?.name ?? 'Boots';
  const core1 = items[1]?.name ?? '1st Core';
  const core2 = items[2]?.name ?? '2nd Core';
  const counterOrCore3 = items[3]?.name ?? 'Counter Slot';
  const closer = items[5]?.name ?? 'Defense Closer';

  const fmtGoldK = (g: number) => `~${(g / 1000).toFixed(1)}k g`;
  const g0 = (items[0]?.costGold ?? 700) + (rushes[0]?.costGold ?? 700);
  const g1 = (items[0]?.costGold ?? 700) + (items[1]?.costGold ?? 2000);
  const g3 = g1 + (items[2]?.costGold ?? 2050) + (items[3]?.costGold ?? 2050);
  const g5 = items.reduce((s, it) => s + (it.costGold ?? 2000), 0);

  return [
    {
      minute: items[0]?.estMinuteLabel ?? '~1:30',
      goldApprox: fmtGoldK(g0),
      milestone: rushLabel,
      gameplan:
        lane === 'Jungle'
          ? 'Lv.4 Retribution spike — contest 1st Turtle immediately.'
          : lane === 'Roam'
            ? 'Claim river bush vision & mirror enemy Roam to Turtle.'
            : 'Secure lane wave priority & survive Lv.4 ganks.',
    },
    {
      minute: items[1]?.estMinuteLabel ?? '~4:15',
      goldApprox: fmtGoldK(g1),
      milestone: core1,
      gameplan: `1st-item spike online — ${hero.name} wins short trades & forces outer turret plates.`,
    },
    {
      minute: items[3]?.estMinuteLabel ?? '~10:30',
      goldApprox: fmtGoldK(g3),
      milestone: `${core2} + ${counterOrCore3}`,
      gameplan: '2-core + counter online — prime window to force Lord & mid-game teamfights.',
    },
    {
      minute: items[5]?.estMinuteLabel ?? '~16:30',
      goldApprox: fmtGoldK(g5),
      milestone: `Full 6-Slot (${closer})`,
      gameplan: 'Save active/revive cooldown for decisive Enhanced Lord teamfight & instant 6th-slot swap.',
    },
  ];
}

function buildSituationalSwap(
  hero: Hero,
  items: BuildItemRecommendation[],
  enemyHeroes: Hero[],
  threats: ThreatProfile,
  archetype: BuildArchetypeStyle
): HeroBuildPlan['situationalSwap'] {
  if (enemyHeroes.length === 0 || items.length < 5) return undefined;
  const swapSlotItem = items[4]?.name ?? items[5]?.name ?? 'Slot 5';
  const itemNames = new Set(items.map((i) => getBaseItemName(i.name)));

  // Priority 1: Fed Magic Burst enemy not yet countered
  if (threats.magicBurstHeroes.length >= 1 && !itemNames.has("Athena's Shield") && !itemNames.has('Rose Gold Meteor')) {
    const mName = threats.magicBurstHeroes[0].name;
    const swapIn = archetype === 'damage' ? 'Rose Gold Meteor' : "Athena's Shield";
    return {
      ifThreat: `${mName} gets fed`,
      swapOut: swapSlotItem,
      swapIn,
      reason: `Prevents instant Magic 100-0 deletion before you can trade back.`,
    };
  }

  // Priority 2: Fed Physical Assassin/MM not yet countered
  if (
    (threats.physSkillBurstHeroes.length >= 1 || threats.attackSpeedCritHeroes.length >= 1) &&
    !itemNames.has('Wind of Nature') &&
    !itemNames.has('Antique Cuirass') &&
    !itemNames.has('Chastise Pauldron')
  ) {
    const pHero = threats.physSkillBurstHeroes[0] ?? threats.attackSpeedCritHeroes[0];
    const swapIn =
      hero.roles.includes('Marksman')
        ? 'Wind of Nature'
        : archetype === 'damage'
          ? 'Winter Crown'
          : 'Antique Cuirass';
    return {
      ifThreat: `${pHero.name} snowballs`,
      swapOut: swapSlotItem,
      swapIn,
      reason: `Buys 2s immunity or cuts Physical dive burst during decisive Lord clashes.`,
    };
  }

  // Priority 3: Fed Healer/Sustain not yet countered
  if (
    threats.sustainHeroes.length >= 1 &&
    !itemNames.has('Dominance Ice') &&
    !itemNames.has('Glowing Wand') &&
    !itemNames.has('Sea Halberd')
  ) {
    const sName = threats.sustainHeroes[0].name;
    const swapIn =
      archetype === 'tank' || archetype === 'semi'
        ? 'Dominance Ice'
        : hero.damageType === 'Magic'
          ? 'Glowing Wand'
          : 'Sea Halberd';
    return {
      ifThreat: `${sName} unkillable in fights`,
      swapOut: swapSlotItem,
      swapIn,
      reason: `Applies -50% Lifebane anti-heal/anti-shield immediately.`,
    };
  }

  return {
    ifThreat: 'Game goes 18+ mins',
    swapOut: swapSlotItem,
    swapIn: itemNames.has('Immortality') ? 'Winter Crown' : 'Immortality',
    reason: 'Extra life / stasis active wins single-mistake late-game Lord fights.',
  };
}

function chooseBoots(
  hero: Hero,
  lane: Lane,
  threats: ThreatProfile,
  directLaneBoot?: 'Tough Boots' | 'Warrior Boots',
  preferredBoots?: CuratedHeroBuildProfile['preferredBoots'],
  roamBlessingName?: 'Conceal' | 'Favor' | 'Encourage' | 'Dire Hit'
): BuildItemRecommendation {
  const roamBlessing = lane === 'Roam' && roamBlessingName ? ` (${roamBlessingName})` : '';
  const roamIncomeNote =
    roamBlessing === ' (Conceal)' || roamBlessing === ' (Dire Hit)'
      ? ' · Patch 2.2.23: poke/damage enemy heroes to trigger bonus Roam gold'
      : '';

  if (threats.heavyCCHeroes.length >= 2 || threats.magicBurstHeroes.length >= 2) {
    return {
      name: `Tough Boots${roamBlessing}`,
      slotType: 'boots',
      category: 'Movement',
      reason: `30% CC reduction + Magic DEF vs ${threats.heavyCCHeroes
        .concat(threats.magicBurstHeroes)
        .slice(0, 2)
        .map((h) => h.name)
        .join(' & ')}${roamIncomeNote}`,
      triggeredBy: threats.heavyCCHeroes.slice(0, 2).map((h) => h.name),
    };
  }

  // Direct 1v1 lane-opponent boot lock (e.g. Gold MM vs Magic Harith -> Tough Boots; vs Brody/Clint -> Warrior Boots)
  if (directLaneBoot && !roamBlessing) {
    return {
      name: directLaneBoot,
      slotType: 'boots',
      category: 'Movement',
      reason:
        directLaneBoot === 'Tough Boots'
          ? `Direct ${lane} lane counter: 30% CC reduction + Magic DEF vs enemy Magic laner`
          : `Direct ${lane} lane counter: stacking Physical DEF vs enemy Physical burst laner`,
    };
  }

  // Respect curated signature preferredBoots when neither heavy-CC nor direct-lane counter forces defensive boots
  if (preferredBoots) {
    const bootReasonMap: Record<NonNullable<CuratedHeroBuildProfile['preferredBoots']>, string> = {
      'Arcane Boots': `Signature +10 flat Magic PEN burst spike for ${hero.name}`,
      'Magic Shoes': `Signature 10% CDR for faster ${hero.name} skill & Ultimate rotations`,
      'Swift Boots': `Signature +15% Attack Speed early DPS spike for ${hero.name}`,
      'Rapid Boots': `Signature +65 out-of-combat MS for fast river & bush rotations`,
      'Warrior Boots': `Signature stacking Physical DEF for ${hero.name} lane trades`,
      'Tough Boots': `Signature 30% CC reduction + Magic DEF for ${hero.name} teamfights`,
    };
    return {
      name: `${preferredBoots}${roamBlessing}`,
      slotType: 'boots',
      category: 'Movement',
      reason: `${bootReasonMap[preferredBoots]}${roamIncomeNote}`,
    };
  }

  if (
    threats.physSkillBurstHeroes.length + threats.attackSpeedCritHeroes.length >= 3 &&
    (hero.attributes.frontline >= 60 || lane === 'EXP' || lane === 'Roam')
  ) {
    return {
      name: `Warrior Boots${roamBlessing}`,
      slotType: 'boots',
      category: 'Movement',
      reason: `Stacking Physical DEF vs heavy enemy physical lineup${roamIncomeNote}`,
      triggeredBy: threats.physSkillBurstHeroes.slice(0, 2).map((h) => h.name),
    };
  }

  if (hero.id === 'masha') {
    return {
      name: `Rapid Boots${roamBlessing}`,
      slotType: 'boots',
      category: 'Movement',
      reason: 'High roam speed + slow resistance to flank & break Wounds in Feral State',
    };
  }

  if (hero.roles.includes('Mage') || hero.damageType === 'Magic') {
    const needCdr =
      hero.tags.includes('Healer') ||
      hero.tags.includes('Poke-Zone') ||
      ['harith', 'zhuxin', 'luo_yi', 'faramis', 'valentina', 'lylia', 'xavier', 'zetian', 'alice'].includes(hero.id);
    return {
      name: needCdr ? `Magic Shoes${roamBlessing}` : `Arcane Boots${roamBlessing}`,
      slotType: 'boots',
      category: 'Movement',
      reason: needCdr
        ? `10% Cooldown Reduction for faster spell cycling & rotations${roamIncomeNote}`
        : `Flat Magic Penetration for early mid-lane burst${roamIncomeNote}`,
    };
  }

  if (
    (hero.roles.includes('Marksman') && hero.attributes.sustainedDps >= 84 && !['brody', 'granger', 'clint', 'beatrix'].includes(hero.id)) ||
    ['popol_and_kupa', 'obsidia', 'bruno'].includes(hero.id)
  ) {
    return {
      name: `Swift Boots${roamBlessing}`,
      slotType: 'boots',
      category: 'Movement',
      reason: 'Attack Speed spike for faster wave clear, shard/crit procs & DPS scaling',
    };
  }

  return {
    name: `Tough Boots${roamBlessing}`,
    slotType: 'boots',
    category: 'Movement',
    reason: `Safe default resilience against mid-game crowd control${roamIncomeNote}`,
  };
}

// True unpurifiable Suppress heroes in Patch 2.2.23 (Kaja was revamped in Patch 2.1.95 to AoE Divine Binding lasso!)
const SUPPRESS_HERO_IDS = new Set(['franco', 'barats']);

function chooseBattleSpellAndEmblem(
  hero: Hero,
  lane: Lane,
  threats: ThreatProfile,
  allyHeroes: Hero[] = []
): { spell: string; spellReason: string; emblem: string } {
  const allyHasDiggieCleanse = allyHeroes.some((a) => a.id === 'diggie' && a.id !== hero.id);
  const allyHasPeelSupport = allyHeroes.some(
    (a) =>
      a.id !== hero.id &&
      (a.tags.includes('Healer') || a.tags.includes('Cleanse') || a.tags.includes('Shield-Sustain'))
  );
  const purifiableHeavyCC = threats.heavyCCHeroes.filter((e) => !SUPPRESS_HERO_IDS.has(e.id));
  const suppressEnemies = threats.heavyCCHeroes.filter((e) => SUPPRESS_HERO_IDS.has(e.id));
  const slowZoneEnemies = threats.magicDpsHeroes
    .concat(threats.sustainHeroes)
    .filter((e) => HEAVY_SLOW_ZONE_HEROES.has(e.id));

  // Jungle always takes Retribution (unified with chooseRetributionBlessing!)
  if (lane === 'Jungle') {
    const retri = chooseRetributionBlessing(hero, threats.diveAssassins.concat(threats.magicBurstHeroes, threats.attackSpeedCritHeroes, threats.tankyHeroes));
    const emblem =
      hero.attributes.frontline >= 75
        ? 'Tank Emblem · Firmness + Seasoned Hunter + Concussive Blast'
        : hero.damageType === 'Magic'
          ? 'Assassin Emblem · Rupture + Seasoned Hunter + Lethal Ignition'
          : 'Assassin Emblem · Thrill + Seasoned Hunter + Killing Spree';
    return {
      spell: retri.name,
      spellReason: retri.reason,
      emblem,
    };
  }

  // Purify counter check: ONLY for Purifiable CC (never waste Purify for true Suppress like Franco/Barats, or when Ally Diggie already cleanses!)
  const needsPurify =
    purifiableHeavyCC.length >= 2 &&
    !allyHasDiggieCleanse &&
    hero.attributes.frontline <= 50 &&
    !hero.tags.includes('Cleanse') &&
    lane !== 'Roam';

  if (needsPurify) {
    return {
      spell: 'Purify',
      spellReason: `Mandatory CC cleanse vs ${purifiableHeavyCC
        .slice(0, 2)
        .map((h) => h.name)
        .join(' & ')}${suppressEnemies.length > 0 ? ` (note: dodge ${suppressEnemies[0].name} Suppress via spacing)` : ''}`,
      emblem: hero.roles.includes('Mage')
        ? 'Mage Emblem · Rupture + Bargain Hunter + Impure Rage'
        : 'Marksman Emblem · Swift + Tenacity + Quantum Charge',
    };
  }

  if (lane === 'Roam') {
    if (hero.tags.includes('Hard-Engage') || hero.tags.includes('Wombo-Combo')) {
      return {
        spell: 'Flicker',
        spellReason: 'Enables surprise Flicker-Ultimate wombo-combo engages',
        emblem: 'Tank Emblem · Vitality + Pull Yourself Together + Concussive Blast',
      };
    }
    if (hero.tags.includes('Healer')) {
      return {
        spell: 'Revitalize',
        spellReason: 'Amplifies teamfight sustain around Turtle & Lord pits',
        emblem: 'Support Emblem · Agility + Pull Yourself Together + Focusing Mark',
      };
    }
    return {
      spell: 'Flicker',
      spellReason: 'Flexible engage, peel, and escape mobility',
      emblem: 'Support Emblem · Agility + Wilderness Blessing + Focusing Mark',
    };
  }

  if (lane === 'EXP') {
    const usePetrify = ['yu_zhong', 'benedetta', 'arlott', 'kalea'].includes(hero.id);
    const useSprintExp =
      !usePetrify &&
      suppressEnemies.length === 0 &&
      (['uranus', 'hylos', 'terizla', 'balmond'].includes(hero.id) && slowZoneEnemies.length >= 2);
    const useVengeance =
      !usePetrify &&
      !useSprintExp &&
      (['gatotkaca', 'belerick', 'uranus', 'edith', 'phoveus', 'gloo', 'alice'].includes(hero.id) ||
        (hero.attributes.frontline >= 78 &&
          (threats.attackSpeedCritHeroes.length >= 1 || threats.physSkillBurstHeroes.length >= 2)));
    return {
      spell: usePetrify ? 'Petrify' : useSprintExp ? 'Sprint' : useVengeance ? 'Vengeance' : 'Flicker',
      spellReason: usePetrify
        ? `Guarantees ${hero.name} dive/combo stun lock onto mobile enemy carries`
        : useSprintExp
          ? `Patch 2.2.23 buffed Sprint (75s CD): ignores heavy enemy slows (${slowZoneEnemies.slice(0, 2).map((e) => e.name).join(' & ')}) to run down backline`
          : useVengeance
            ? '35% damage reduction + reflect into heavy enemy DPS & extended front-line brawls'
            : 'Surprise engage angle & dive follow-up onto enemy backline',
      emblem:
        hero.attributes.sustain >= 78
          ? 'Fighter Emblem · Firmness + Festival of Blood + War Cry'
          : 'Assassin Emblem · Thrill + Master Assassin + Quantum Charge',
    };
  }

  if (lane === 'Mid') {
    const usePetrifyMid = hero.id === 'kadita';
    const useSprintMid =
      (['yve', 'kimmy', 'gord', 'lylia', 'change'].includes(hero.id) || slowZoneEnemies.length >= 2) &&
      threats.heavyCCHeroes.length <= 1 &&
      suppressEnemies.length === 0;
    const useFlameshot = ['novaria', 'xavier', 'cecilion', 'pharsa', 'gord', 'zetian'].includes(hero.id);
    const safeForFlameshot =
      useFlameshot && (threats.diveAssassins.length === 0 || allyHasPeelSupport) && suppressEnemies.length === 0;
    return {
      spell: usePetrifyMid ? 'Petrify' : useSprintMid ? 'Sprint' : safeForFlameshot ? 'Flameshot' : 'Flicker',
      spellReason: usePetrifyMid
        ? 'Locks enemies inside S1→Ult Rough Waves combo so they cannot Flicker out'
        : useSprintMid
          ? 'Patch 2.2.23 buffed Sprint (75s CD): slow immunity + kiting speed for continuous zoning & side rotations'
          : safeForFlameshot
            ? `Long-range poke finish + self-peel${allyHasPeelSupport ? ' (backed by ally peel)' : ''}`
            : suppressEnemies.length > 0
              ? `Reposition out of ${suppressEnemies[0].name} Suppress range (Purify cannot cleanse Suppress!)`
              : allyHasDiggieCleanse
                ? 'Ally Diggie handles CC cleanse — Flicker gives superior dodge & combo reach'
                : 'Reposition away from enemy dive or extend combo reach',
      emblem: 'Mage Emblem · Rupture + Bargain Hunter + Lethal Ignition',
    };
  }

  // Gold lane default (considers ally Diggie/peel + enemy dive/suppress + Patch 2.2.23 75s Sprint!)
  const useInspire = ['moskov', 'miya', 'wanwan', 'melissa', 'obsidia', 'popol_and_kupa'].includes(hero.id);
  const useSprintGold =
    (hero.id === 'irithel' || (['kimmy', 'claude'].includes(hero.id) && slowZoneEnemies.length >= 2)) &&
    suppressEnemies.length === 0;
  const safeForInspire =
    useInspire &&
    (threats.diveAssassins.length <= 1 || allyHasPeelSupport) &&
    suppressEnemies.length === 0;
  return {
    spell: useSprintGold ? 'Sprint' : safeForInspire ? 'Inspire' : 'Flicker',
    spellReason: useSprintGold
      ? 'Patch 2.2.23 buffed Sprint (75s CD): slow immunity + kiting speed while firing on the move'
      : safeForInspire
        ? `Maximizes attack-speed burst & lifesteal${allyHasDiggieCleanse ? ' (Ally Diggie covers CC cleanse!)' : allyHasPeelSupport ? ' (protected by ally peel)' : ''}`
        : suppressEnemies.length > 0
          ? `Keep Flicker to dodge ${suppressEnemies[0].name} Suppress — Purify cannot remove Suppress!`
          : allyHasDiggieCleanse
            ? 'Ally Diggie covers CC cleanse — Flicker gives top escape & kiting mobility'
            : 'Essential escape & kiting mobility vs enemy engage/assassins',
    emblem:
      hero.damageType === 'Magic'
        ? 'Mage Emblem · Agility + Bargain Hunter + Impure Rage'
        : 'Marksman Emblem · Swift + Weapons Master + Weakness Finder',
  };
}

function buildEmblemTalentSet(
  hero: Hero,
  lane: Lane,
  threats: ThreatProfile,
  profile?: CuratedHeroBuildProfile | null,
  archetype?: BuildArchetypeStyle
): EmblemTalentSet {
  const highEnemyBurst =
    threats.magicBurstHeroes.length + threats.physSkillBurstHeroes.length >= 2;
  const highEnemyTanks = threats.tankyHeroes.length >= 2;

  // Curated Hero-Signature Emblem & Talent Engine (with dynamic lane & enemy-threat EV swaps)
  if (profile) {
    const emblemName = profile.emblemName;
    let tier1 = profile.tier1;
    let tier2 = profile.tier2;
    let tier3 = profile.tier3;
    let reason = `Patch 2.2.23 Pro/Immortal signature setup for ${hero.name} (${profile.subArchetype.replace(/_/g, ' ')}).`;

    // Patch 2.2.23 Concussive Blast Rebalance (-50% minion dmg, 8% HP hero dmg):
    // In EXP lane, swap Concussive Blast -> Brave Smite for better 1v1 sustain trades!
    if (lane === 'EXP' && tier3.startsWith('Concussive Blast')) {
      tier3 = 'Brave Smite (5% Max HP Heal on Skill)';
      reason = `${reason} Patch 2.2.23 EXP swap: Concussive Blast lost 50% minion dmg — Brave Smite wins EXP sustain trades.`;
    }

    // Jungle always prioritizes Seasoned Hunter; non-Jungle lanes MUST NEVER keep Seasoned Hunter!
    if (lane === 'Jungle') {
      if (!tier2.startsWith('Seasoned Hunter')) {
        tier2 = 'Seasoned Hunter (+15% Turtle/Lord Dmg)';
        reason = `${reason} Jungle swap: Seasoned Hunter speeds Lv.4 clear by ~6s & secures Turtle/Lord.`;
      }
    } else {
      if (tier2.startsWith('Seasoned Hunter')) {
        if (lane === 'Mid') {
          tier2 =
            hero.attributes.mobility >= 72
              ? 'Wilderness Blessing (+10% River/Jungle MS)'
              : 'Bargain Hunter (-5% Item Cost)';
        } else if (lane === 'EXP') {
          tier2 =
            hero.attributes.sustain >= 76
              ? 'Festival of Blood (+Spell Vamp)'
              : 'Master Assassin (+7% 1v1 Dmg)';
        } else if (lane === 'Gold') {
          tier2 =
            hero.damageType === 'Magic'
              ? 'Bargain Hunter (-5% Item Cost)'
              : 'Weapons Master (+5% Extra Item ATK)';
        } else {
          tier2 = 'Wilderness Blessing (+10% River/Jungle MS)';
        }
        reason = `${reason} ${lane} lane swap: replaced Jungle-only Seasoned Hunter with ${tier2.split(' (')[0]}.`;
      }

      if (
        highEnemyBurst &&
        (archetype === 'tank' || archetype === 'semi' || lane === 'Roam') &&
        !tier2.startsWith('Pull Yourself Together') &&
        !tier2.startsWith('Tenacity')
      ) {
        tier2 = 'Tenacity (+15 Hybrid DEF <50% HP)';
        reason = `${reason} Enemy burst swap: Tenacity prevents 100-0 deletion during engages.`;
      }
    }

    // Tank-heavy enemy EV swap: flat pen Rupture beats Agility/Thrill on damage carries
    if (
      highEnemyTanks &&
      archetype === 'damage' &&
      (tier1.startsWith('Thrill') || tier1.startsWith('Agility'))
    ) {
      tier1 = 'Rupture (+5 Adaptive Pen)';
    }

    return {
      emblemName,
      tier1Talent: tier1,
      tier2Talent: tier2,
      tier3Talent: tier3,
      reason,
      jungleClearDeltaSec: lane === 'Jungle' ? -6 : undefined,
      riverMsBonus: tier2.startsWith('Wilderness') ? 26 : tier1.startsWith('Agility') ? 14 : 0,
      clashPowerBonus: tier2.startsWith('Tenacity') ? 11 : 10,
    };
  }

  if (lane === 'Jungle') {
    const isTankJgl = hero.roles[0] === 'Tank' || hero.attributes.frontline >= 80;
    const isMagicJgl = hero.damageType === 'Magic';
    const emblemName = isTankJgl
      ? 'Tank Emblem'
      : isMagicJgl
        ? 'Mage Emblem'
        : 'Assassin Emblem';
    const tier1 = isTankJgl
      ? 'Vitality (+225 HP)'
      : hero.attributes.mobility >= 80
        ? 'Agility (+4% MS)'
        : 'Rupture (+5 Adaptive Pen)';
    const tier2 = 'Seasoned Hunter (+15% Turtle/Lord Dmg)';
    const tier3 = isTankJgl
      ? 'Concussive Blast (HP-scaling AoE)'
      : TEMPORAL_REIGN_HEROES.has(hero.id)
        ? 'Temporal Reign (1.5x Skill CD after Ult)'
        : WAR_CRY_CORE_HEROES.has(hero.id)
          ? 'War Cry (+8% All Dmg after 3 Hits)'
          : hero.roles.includes('Assassin')
            ? 'Killing Spree (Heal + MS on Kill)'
            : 'Lethal Ignition (Combo Burn)';
    return {
      emblemName,
      tier1Talent: tier1,
      tier2Talent: tier2,
      tier3Talent: tier3,
      reason:
        'Seasoned Hunter cuts Lv.4 clear by ~6s and boosts 2:00 Turtle & 8:00 Lord Retribution secure.',
      jungleClearDeltaSec: -6,
      riverMsBonus: tier1.startsWith('Agility') ? 14 : 0,
      clashPowerBonus: 9,
    };
  }

  if (lane === 'Roam') {
    const isHealer = hero.tags.includes('Healer');
    const emblemName = isHealer ? 'Support Emblem' : 'Tank Emblem';
    const tier1 = isHealer ? 'Agility (+4% MS)' : 'Vitality (+225 HP)';
    const tier2 =
      highEnemyBurst && !isHealer
        ? 'Tenacity (+15 Hybrid DEF <50% HP)'
        : isHealer
          ? 'Pull Yourself Together (-15% Spell/Active CD)'
          : 'Wilderness Blessing (+10% River/Jungle MS)';
    const tier3 = isHealer
      ? 'Focusing Mark (+6% Ally Teamfight Dmg)'
      : 'Concussive Blast (Wave & Brawl AoE)';
    return {
      emblemName,
      tier1Talent: tier1,
      tier2Talent: tier2,
      tier3Talent: tier3,
      reason: tier2.startsWith('Tenacity')
        ? 'Tenacity prevents getting 100-0 bursted during front-line engages.'
        : tier2.startsWith('Wilderness')
          ? 'Wilderness Blessing lets you beat enemy Roam to river bushes 2–3s earlier.'
          : 'Faster Flask/Spell cooldowns + Focusing Mark amplifies carry burst.',
      riverMsBonus: tier2.startsWith('Wilderness') ? 26 : tier1.startsWith('Agility') ? 14 : 0,
      clashPowerBonus: tier2.startsWith('Tenacity') ? 10 : 8,
    };
  }

  if (lane === 'EXP') {
    const isSustain = hero.attributes.sustain >= 76;
    const emblemName = isSustain ? 'Fighter Emblem' : 'Assassin Emblem';
    const tier1 = isSustain ? 'Firmness (+6 Hybrid DEF)' : 'Thrill (+16 Adaptive ATK)';
    const tier2 = highEnemyBurst
      ? 'Tenacity (+15 Hybrid DEF <50% HP)'
      : isSustain
        ? 'Festival of Blood (+Spell Vamp)'
        : 'Master Assassin (+7% 1v1 Dmg)';
    const tier3 = WAR_CRY_CORE_HEROES.has(hero.id)
      ? 'War Cry (+8% All Dmg after 3 Hits)'
      : isSustain
        ? 'Brave Smite (5% Max HP Heal on Skill)'
        : 'Quantum Charge (Basic ATK MS + Heal)';
    return {
      emblemName,
      tier1Talent: tier1,
      tier2Talent: tier2,
      tier3Talent: tier3,
      reason: highEnemyBurst
        ? 'Tenacity keeps you alive at low HP when diving enemy backline carries.'
        : 'Maximizes 1v1 lane sustain & 2:00 Turtle zone control.',
      riverMsBonus: 0,
      clashPowerBonus: 9,
    };
  }

  if (lane === 'Mid') {
    const roamHeavy =
      hero.attributes.mobility >= 68 || ['pharsa', 'luo_yi', 'novaria', 'valentina', 'kadita'].includes(hero.id);
    const tier1 = highEnemyTanks ? 'Rupture (+5 Adaptive Pen)' : 'Agility (+4% MS)';
    const tier2 = roamHeavy
      ? 'Wilderness Blessing (+10% River/Jungle MS)'
      : 'Bargain Hunter (-5% Item Cost)';
    const tier3 = TEMPORAL_REIGN_HEROES.has(hero.id)
      ? 'Temporal Reign (1.5x Skill CD after Ult)'
      : hero.attributes.burst >= 84
        ? 'Lethal Ignition (3-Hit Burst Burn)'
        : 'Impure Rage (+4% Max HP Skill Burn)';
    return {
      emblemName: 'Mage Emblem',
      tier1Talent: tier1,
      tier2Talent: tier2,
      tier3Talent: tier3,
      reason: roamHeavy
        ? 'Wilderness Blessing accelerates side-lane Gold ganks & river bush rotations.'
        : 'Bargain Hunter hits 2-item Mid power spike ~45s faster before 8:00 Lord.',
      riverMsBonus: roamHeavy ? 26 : 12,
      clashPowerBonus: 8,
    };
  }

  // Gold Lane
  const isMagicGold = hero.damageType === 'Magic';
  const emblemName = isMagicGold ? 'Mage Emblem' : 'Marksman Emblem';
  const tier1 = isMagicGold ? 'Agility (+4% MS)' : 'Swift (+10% Attack Speed)';
  const tier2 =
    threats.diveAssassins.length >= 2
      ? 'Tenacity (+15 Hybrid DEF <50% HP)'
      : isMagicGold
        ? 'Bargain Hunter (-5% Item Cost)'
        : 'Weapons Master (+5% Extra Item ATK)';
  const tier3 = TEMPORAL_REIGN_HEROES.has(hero.id)
    ? 'Temporal Reign (1.5x Skill CD after Ult)'
    : isMagicGold
      ? 'Impure Rage (4% Max HP Burn + Mana)'
      : WAR_CRY_CORE_HEROES.has(hero.id)
        ? 'War Cry (+8% All Dmg after 3 Hits)'
        : hero.attributes.sustainedDps >= 86
          ? 'Weakness Finder (Slow + ASpd Debuff)'
          : 'Quantum Charge (Kite MS + Heal)';
  return {
    emblemName,
    tier1Talent: tier1,
    tier2Talent: tier2,
    tier3Talent: tier3,
    reason:
      threats.diveAssassins.length >= 2
        ? 'Tenacity buys crucial extra split-seconds to press Flicker / Wind of Nature vs dive.'
        : 'Accelerates Gold-lane scaling & late-game carry DPS.',
    riverMsBonus: tier1.startsWith('Agility') ? 12 : 0,
    clashPowerBonus: 9,
  };
}

function chooseEarlyComponentRushes(
  hero: Hero,
  lane: Lane,
  threats: ThreatProfile,
  items: BuildItemRecommendation[]
): EarlyComponentRush[] {
  const rushes: EarlyComponentRush[] = [];
  const itemNames = new Set(items.map((i) => i.name));

  // 1. Offensive Early Snowball Component (Minute 1:45 - 3:30)
  if (
    (itemNames.has('Hunter Strike') || itemNames.has('Blade of the Heptaseas')) &&
    (lane === 'Jungle' || lane === 'EXP' || hero.roles.includes('Assassin'))
  ) {
    rushes.push({
      itemName: 'Fury Hammer',
      costGold: 830,
      buyMinute: '2:00 – 3:15',
      buildsInto: itemNames.has('Hunter Strike') ? 'Hunter Strike' : 'Blade of the Heptaseas',
      reason: '+12 flat Physical PEN right at 1st Turtle — melts squishy Lv.4 enemies before armor exists.',
      triggeredBy: [],
    });
  } else if (
    (itemNames.has('Corrosion Scythe') || itemNames.has('Feather of Heaven')) &&
    (lane === 'Gold' || lane === 'Jungle')
  ) {
    rushes.push({
      itemName: 'Swift Crossbow',
      costGold: 1000,
      buyMinute: '2:15 – 3:45',
      buildsInto: itemNames.has('Corrosion Scythe') ? 'Corrosion Scythe' : 'Feather of Heaven',
      reason: 'Huge early attack-speed + on-hit wave & Gold Plate shred spike.',
      triggeredBy: [],
    });
  } else if (
    (itemNames.has('Clock of Destiny') || itemNames.has('Wishing Lantern')) &&
    (lane === 'Mid' || hero.damageType === 'Magic')
  ) {
    rushes.push({
      itemName: 'Elegant Gem',
      costGold: 700,
      buyMinute: '1:45 – 2:45',
      buildsInto: itemNames.has('Clock of Destiny') ? 'Clock of Destiny' : 'Wishing Lantern',
      reason: 'Restores 20% HP & Mana on every level-up — win Mid wave prio without recalling before 2:00 Turtle.',
      triggeredBy: [],
    });
  } else if (itemNames.has('Cursed Helmet') || (lane === 'Jungle' && hero.attributes.frontline >= 80)) {
    rushes.push({
      itemName: 'Molten Essence',
      costGold: 800,
      buyMinute: '2:00 – 3:15',
      buildsInto: 'Cursed Helmet',
      reason: 'Accelerates Tank Jungler camp clear speed & adds AoE burn in 2:00 Turtle brawls.',
      triggeredBy: [],
    });
  }

  // 2. Reactive Anti-Burst / Anti-Lane Sub-Item Rush (Minute 2:30 - 4:30)
  if (
    threats.magicBurstHeroes.length >= 1 &&
    (itemNames.has("Athena's Shield") || itemNames.has('Radiant Armor') || lane === 'Roam' || lane === 'EXP')
  ) {
    const names = threats.magicBurstHeroes.slice(0, 2).map((h) => h.name);
    rushes.push({
      itemName: 'Silence Robe',
      costGold: 1020,
      buyMinute: '2:45 – 4:15',
      buildsInto: itemNames.has('Radiant Armor') ? 'Radiant Armor' : "Athena's Shield",
      reason: `Instant +540 HP & +23 Magic DEF shuts down ${names.join(' & ')} Lv.4 one-shot combos before full item completes.`,
      triggeredBy: names,
    });
  }

  if (
    threats.physSkillBurstHeroes.length >= 1 &&
    (itemNames.has('Antique Cuirass') || lane === 'EXP' || lane === 'Roam' || lane === 'Gold')
  ) {
    const names = threats.physSkillBurstHeroes.slice(0, 2).map((h) => h.name);
    rushes.push({
      itemName: 'Dreadnaught Armor',
      costGold: 730,
      buyMinute: '2:30 – 4:00',
      buildsInto: 'Antique Cuirass',
      reason: `Cheap 730g passive cuts enemy physical skill ATK by up to 12% vs ${names.join(' & ')}!`,
      triggeredBy: names,
    });
  }

  if (
    threats.attackSpeedCritHeroes.length >= 1 &&
    itemNames.has('Chastise Pauldron')
  ) {
    const names = threats.attackSpeedCritHeroes.slice(0, 2).map((h) => h.name);
    rushes.push({
      itemName: 'Steel Legplates',
      costGold: 530,
      buyMinute: '2:00 – 3:30',
      buildsInto: 'Chastise Pauldron',
      reason: `Cheap early armor component rushing into Chastise Pauldron to cap ${names.join(' & ')} Attack Speed!`,
      triggeredBy: names,
    });
  } else if (
    threats.sustainHeroes.length >= 1 &&
    itemNames.has('Dominance Ice')
  ) {
    const names = threats.sustainHeroes.slice(0, 2).map((h) => h.name);
    rushes.push({
      itemName: 'Black Ice Shield',
      costGold: 880,
      buyMinute: '2:45 – 4:30',
      buildsInto: 'Dominance Ice',
      reason: `Early defense component rushing into Dominance Ice (Hybrid DEF + Lifebane Anti-Heal) vs ${names.join(' & ')}.`,
      triggeredBy: names,
    });
  } else if (
    rushes.length < 2 &&
    (lane === 'Gold' || lane === 'EXP') &&
    threats.attackSpeedCritHeroes.length + threats.physSkillBurstHeroes.length >= 2
  ) {
    rushes.push({
      itemName: 'Steel Legplates',
      costGold: 530,
      buyMinute: '1:45 – 3:00',
      buildsInto: 'Blade Armor / Chastise Pauldron',
      reason: '+35 cheap Physical DEF lets you trade aggressively and survive early 3:30 Gold dives.',
      triggeredBy: threats.physSkillBurstHeroes.concat(threats.attackSpeedCritHeroes).slice(0, 2).map((h) => h.name),
    });
  }

  return rushes.slice(0, 2);
}

// Flex-archetype heroes whose optimal build shifts between Full Tank, Semi-Tank Bruiser & Full Damage
// depending on Lane (e.g. Masha Roam Tank vs EXP Semi/Damage), Ally Frontline count & Enemy Comp!
const FLEX_ARCHETYPE_HERO_IDS = new Set([
  'masha',
  'chou',
  'khaleed',
  'arlott',
  'badang',
  'hilda',
  'jawhead',
  'kaja',
  'grock',
  'edith',
  'paquito',
  'suyou',
  'lukas',
  'freya',
  'ruby',
  'guinevere',
  'silvanna',
  'gatotkaca',
  'alice',
  'esmeralda',
  'fredrinn',
  'baxia',
  'carmilla',
  'minotaur',
  'belerick',
  'yu_zhong',
  'phoveus',
  'terizla',
  'alpha',
  'sora',
  'lapu_lapu',
  'thamuz',
  'sun',
  'julian',
  'mathilda',
  'natalia',
]);

const PURE_SETTER_FLEX_IDS = new Set([
  'grock',
  'chou',
  'badang',
  'hilda',
  'kaja',
  'gatotkaca',
  'edith',
  'fredrinn',
  'baxia',
  'carmilla',
  'minotaur',
  'belerick',
]);

const DAMAGE_CAPABLE_FLEX_IDS = new Set([
  'masha',
  'chou',
  'paquito',
  'suyou',
  'khaleed',
  'arlott',
  'badang',
  'hilda',
  'jawhead',
  'kaja',
  'grock',
  'guinevere',
  'freya',
  'alice',
  'julian',
  'sora',
  'lukas',
  'sun',
  'thamuz',
  'alpha',
  'silvanna',
  'natalia',
  'mathilda',
]);

function resolveDynamicBuildArchetype(params: {
  hero: Hero;
  lane: Lane;
  allyHeroes: Hero[];
  enemyHeroes: Hero[];
  threats: ThreatProfile;
  override?: BuildArchetypeOverride;
}): {
  archetype: BuildArchetypeStyle;
  label: string;
  reason: string;
  supportsFlex: boolean;
} {
  const { hero, lane, allyHeroes, enemyHeroes, threats, override } = params;
  const supportsFlex = FLEX_ARCHETYPE_HERO_IDS.has(hero.id);
  const isHealerSupport =
    hero.tags.includes('Healer') ||
    ['mathilda', 'angela', 'floryn', 'estes', 'rafaela', 'diggie'].includes(hero.id);

  const otherAllies = allyHeroes.filter((a) => a.id !== hero.id);
  const allyFrontliners = otherAllies.filter(
    (a) => a.attributes.frontline >= 80 || a.roles.includes('Tank')
  );
  const enemySquishies = enemyHeroes.filter((e) => e.attributes.frontline <= 45);
  const enemyHeavyBurst =
    threats.magicBurstHeroes.length + threats.physSkillBurstHeroes.length >= 2;

  if (override && override !== 'auto') {
    const labelMap: Record<BuildArchetypeStyle, string> = {
      tank: '🛡 Full Tank (Manual)',
      semi: '⚔️ Semi-Tank Bruiser (Manual)',
      damage: '💥 Full Damage (Manual)',
      support: '✨ Support Utility (Manual)',
    };
    return {
      archetype: override,
      label: labelMap[override],
      reason: `Manually locked ${hero.name} (${lane}) to ${override.toUpperCase()} build style.`,
      supportsFlex,
    };
  }

  // 1. ROAM LANE
  if (lane === 'Roam') {
    if (isHealerSupport) {
      return {
        archetype: 'support',
        label: '✨ Support Utility',
        reason: `Roam support core (Flask of the Oasis + Fleeting Time) maximizing ally peel & sustain.`,
        supportsFlex,
      };
    }
    if (hero.id === 'masha') {
      return {
        archetype: 'tank',
        label: '🛡 Full Tank (Roam)',
        reason: `Revamped Masha in Roam maximizes her 3-HP-bar scaling with Guardian Helmet + Thunder Belt + utility tanking.`,
        supportsFlex: true,
      };
    }
    if (allyFrontliners.length >= 2 && DAMAGE_CAPABLE_FLEX_IDS.has(hero.id) && enemySquishies.length >= 3) {
      return {
        archetype: 'semi',
        label: '⚔️ Semi-Tank Roam',
        reason: `Team already has ${allyFrontliners.length} tanky frontliners (${allyFrontliners.map((a) => a.name).slice(0, 2).join(' + ')}) — pivots Semi-Tank for extra pick-off threat vs ${enemySquishies.length} squishies.`,
        supportsFlex,
      };
    }
    return {
      archetype: 'tank',
      label: '🛡 Full Tank (Roam)',
      reason: `Roam frontline & vision anchor — absorbs engage and carries Hybrid DEF + Anti-Heal.`,
      supportsFlex,
    };
  }

  // 2. FLEX HEROES IN EXP / JUNGLE / GOLD / MID (e.g. Revamped Masha, Chou, Khaleed, Arlott, Badang, Paquito, Suyou, Grock, Kaja...)
  if (supportsFlex) {
    // Special Patch 2.2.23 Revamped Masha multi-style intelligence
    if (hero.id === 'masha') {
      if (allyFrontliners.length === 0 && otherAllies.length >= 2) {
        return {
          archetype: 'semi',
          label: '⚔️ Semi-Tank (Team Needs Frontline)',
          reason: `Your team has 0 other Tank frontliners — Masha (${lane}) pivots Semi-Tank (Thunder Belt + Sea Halberd + Guardian Helmet + Rose Gold) to absorb engage while melting carries.`,
          supportsFlex: true,
        };
      }
      if (enemyHeavyBurst) {
        return {
          archetype: 'semi',
          label: '⚔️ Semi-Tank (Vs Enemy Burst)',
          reason: `Heavy enemy burst detected — Masha (${lane}) builds Semi-Tank (Thunder Belt + Sea Halberd + Rose Gold) so she survives initial burst to trigger Feral state.`,
          supportsFlex: true,
        };
      }
      return {
        archetype: 'damage',
        label: '💥 Full Damage (Feral Carry)',
        reason:
          allyFrontliners.length >= 1
            ? `Ally frontline (${allyFrontliners[0].name}) absorbs engage — Masha (${lane}) goes Full Damage (Sea Halberd + Heptaseas + BoD) to delete backline & shred objectives.`
            : `Masha (${lane}) Full Damage Feral burst maximizes 1v1 Wound-break kills and turret/Lord shred.`,
        supportsFlex: true,
      };
    }

    // Team has 0 other frontliners -> flex fighter/tank MUST step up as Tank or Semi-Tank!
    if (allyFrontliners.length === 0 && otherAllies.length >= 2) {
      if (PURE_SETTER_FLEX_IDS.has(hero.id)) {
        return {
          archetype: 'tank',
          label: '🛡 Full Tank (Frontline Anchor)',
          reason: `Your team has 0 other Tank frontliners — ${hero.name} (${lane}) pivots Full Tank so your carries have a real frontline.`,
          supportsFlex: true,
        };
      }
      return {
        archetype: 'semi',
        label: '⚔️ Semi-Tank (Team Needs Frontline)',
        reason: `Your team lacks a primary Tank — ${hero.name} (${lane}) builds Semi-Tank Bruiser to front-to-back safely while keeping dive threat.`,
        supportsFlex: true,
      };
    }

    // Team HAS frontline AND enemy has 3+ squishy targets & low burst -> Full Damage punish!
    if (
      allyFrontliners.length >= 1 &&
      enemySquishies.length >= 3 &&
      !enemyHeavyBurst &&
      DAMAGE_CAPABLE_FLEX_IDS.has(hero.id) &&
      !TANK_JUNGLERS.has(hero.id)
    ) {
      return {
        archetype: 'damage',
        label: '💥 Full Damage (Squishy Punish)',
        reason: `Ally ${allyFrontliners[0].name} covers frontline & enemy has ${enemySquishies.length} squishies — ${hero.name} (${lane}) goes Full Damage to 1-shot carries.`,
        supportsFlex: true,
      };
    }

    // Tank Junglers default Tank; Sustain/Bruisers default Semi-Tank; Assassins default Damage
    if (TANK_JUNGLERS.has(hero.id) || (hero.roles[0] === 'Tank' && hero.attributes.frontline >= 85)) {
      return {
        archetype: 'tank',
        label: '🛡 Full Tank',
        reason: `Primary Tank frontline & objective anchor for ${lane}.`,
        supportsFlex: true,
      };
    }
    if (hero.roles[0] === 'Assassin' && !enemyHeavyBurst) {
      return {
        archetype: 'damage',
        label: '💥 Full Damage',
        reason: `High-tempo assassin burst to eliminate enemy backline carries.`,
        supportsFlex: true,
      };
    }
    return {
      archetype: 'semi',
      label: '⚔️ Semi-Tank Bruiser',
      reason: `Balanced damage + survivability for ${lane} trades, 2:00 Turtle & 5v5 skirmishes.`,
      supportsFlex: true,
    };
  }

  // 3. Standard Non-Flex Heroes
  if (hero.roles[0] === 'Tank' && hero.attributes.frontline >= 85) {
    return {
      archetype: 'tank',
      label: '🛡 Full Tank',
      reason: `Primary Tank frontline & CC anchor.`,
      supportsFlex: false,
    };
  }
  if (hero.roles[0] === 'Fighter' && hero.attributes.burst < 84) {
    return {
      archetype: 'semi',
      label: '⚔️ Semi-Tank Bruiser',
      reason: `Fighter sustain & bruiser teamfight durability.`,
      supportsFlex: false,
    };
  }
  return {
    archetype: 'damage',
    label: '💥 Full Damage',
    reason: `Primary carry DPS & burst scaling for ${lane}.`,
    supportsFlex: false,
  };
}

const EASY_THUNDER_BELT_STACKERS = new Set([
  'edith', 'badang', 'khaleed', 'chou', 'kalea', 'hilda', 'marcel', 'chip', 'arlott', 'masha',
]);

const PURE_PHYSICAL_ONLY_ITEMS = new Set([
  'Blade of Despair', 'Malefic Roar', 'Malefic Gun', 'Hunter Strike',
  'Blade of the Heptaseas', 'War Axe', 'Sea Halberd', 'Corrosion Scythe',
  'Demon Hunter Sword', 'Golden Staff', "Berserker's Fury", "Haas's Claws",
  'Great Dragon Spear', 'Wind of Nature', 'Endless Battle',
]);

const PURE_MAGIC_ONLY_ITEMS = new Set([
  'Holy Crystal', 'Divine Glaive', 'Lightning Truncheon', 'Genius Wand',
  'Glowing Wand', 'Wishing Lantern', 'Enchanted Talisman', 'Clock of Destiny',
  'Concentrated Energy', 'Feather of Heaven', 'Starlium Scythe', 'Blood Wings',
  'Flask of the Oasis', 'Ice Queen Wand',
]);

const MAGIC_ITEM_ALLOWED_NON_MAGES = new Set([
  'bane', 'hylos', 'minotaur', 'kaja', 'edith', 'gatotkaca', 'kimmy', 'natan',
  'esmeralda', 'julian', 'guinevere', 'silvanna', 'angela', 'mathilda',
  'floryn', 'estes', 'rafaela', 'diggie', 'carmilla', 'alice', 'joy', 'karina',
  'gusion', 'aamon', 'harley', 'harith', 'gloo', 'belerick', 'uranus', 'lolita', 'faramis',
]);

function isRangedOrKiteHero(h: Hero): boolean {
  return (
    h.roles.includes('Marksman') ||
    h.roles.includes('Mage') ||
    (h.roles.includes('Support') && !['kaja', 'carmilla', 'lolita', 'minotaur'].includes(h.id)) ||
    ['fanny', 'ling', 'joy', 'hayabusa', 'nolan', 'wanwan', 'harith', 'kimmy'].includes(h.id)
  );
}

/**
 * Practicality Formula for Thunder Belt:
 * Thunder Belt requires landing a basic attack on an enemy hero every 4s to stack Hybrid DEF.
 * Returns viable=false whenever stacking is unreliable (Jungle farming, Behind/Defending high-ground,
 * or facing 3–4+ ranged/kite enemies with a melee hero that cannot trade freely).
 */
export function evaluateThunderBeltViability(params: {
  hero: Hero;
  lane: Lane;
  enemyHeroes: Hero[];
  directEnemyHero?: Hero | null;
  scenarioFocus: AiBuildScenarioFocus;
}): { viable: boolean; reason: string } {
  const { hero, lane, enemyHeroes, directEnemyHero = null, scenarioFocus } = params;

  if (lane === 'Jungle') {
    return {
      viable: false,
      reason: 'Skipped Thunder Belt in Jungle (you farm camps, not 4s lane trades) — instant flat EHP is stronger.',
    };
  }
  if (scenarioFocus === 'behind_defend') {
    return {
      viable: false,
      reason: 'Skipped Thunder Belt while Behind/Defending (too risky to walk up for 4s basic-attack stacks) — instant flat DEF/HP is safer.',
    };
  }

  if (enemyHeroes.length >= 3) {
    const rangedKiteCount = enemyHeroes.filter(isRangedOrKiteHero).length;
    const meleeEnemyCount = enemyHeroes.length - rangedKiteCount;

    // 4+ ranged/kite enemies (0-1 melee targets on the whole enemy team) -> almost impossible to stack unless ranged Edith
    if (rangedKiteCount >= 4 && meleeEnemyCount <= 1 && hero.id !== 'edith') {
      return {
        viable: false,
        reason: `Skipped Thunder Belt (hard to stack vs ${rangedKiteCount} ranged/kite enemies) — instant Dominance Ice / flat EHP gives immediate value.`,
      };
    }

    // 3+ ranged/kite enemies and hero is a slower melee tank/fighter without a melee lane opponent
    const directIsRanged = directEnemyHero ? isRangedOrKiteHero(directEnemyHero) : true;
    if (
      rangedKiteCount >= 3 &&
      !EASY_THUNDER_BELT_STACKERS.has(hero.id) &&
      directIsRanged
    ) {
      return {
        viable: false,
        reason: `Skipped Thunder Belt (low-mobility melee vs ${rangedKiteCount} ranged/kite enemies) — instant flat EHP beats slow stacking.`,
      };
    }
  }

  return {
    viable: true,
    reason: 'Enemy lineup gives reliable melee/skirmish uptime to stack Thunder Belt Hybrid DEF.',
  };
}

/**
 * Generates a complete, reactive 6-item build for a single hero based on
 * their dynamic build archetype (Full Tank / Semi-Tank / Full Damage), lane, allies & enemies.
 */
export function buildHeroPlan(params: {
  hero: Hero;
  side: TeamSide;
  lane: Lane;
  enemyHeroes: Hero[];
  allyHeroes: Hero[];
  isUserHero?: boolean;
  archetypeOverride?: BuildArchetypeOverride;
  directEnemyHero?: Hero | null;
  scenarioFocus?: AiBuildScenarioFocus;
}): HeroBuildPlan {
  const {
    hero,
    side,
    lane,
    enemyHeroes,
    allyHeroes,
    isUserHero = false,
    archetypeOverride = 'auto',
    directEnemyHero = null,
    scenarioFocus = 'balanced',
  } = params;
  const threats = analyzeEnemyThreats(enemyHeroes);
  const archInfo = resolveDynamicBuildArchetype({
    hero,
    lane,
    allyHeroes,
    enemyHeroes,
    threats,
    override: archetypeOverride,
  });
  const directLaneInfo = analyzeDirectLaneMatchup(hero, lane, directEnemyHero);
  const rotationTempo = analyzeRotationTempo(allyHeroes, enemyHeroes, lane);
  const scalingTempoTag = computeScalingTempoTag(hero, allyHeroes, enemyHeroes, scenarioFocus);
  const roamBlessing = lane === 'Roam' ? chooseRoamBlessing(hero, allyHeroes) : undefined;
  const retributionBlessing =
    lane === 'Jungle' ? chooseRetributionBlessing(hero, enemyHeroes) : undefined;

  // Projected Enemy Max-HP Threshold Formula (for %HP shred boost)
  const avgEnemyHp =
    enemyHeroes.length > 0
      ? Math.round(
          enemyHeroes.reduce((sum, e) => {
            const isTank = e.roles[0] === 'Tank' || e.attributes.frontline >= 82;
            const isBruiser = !isTank && (e.roles.includes('Fighter') || e.attributes.frontline >= 65);
            return sum + (isTank ? 8900 : isBruiser ? 6900 : 4800);
          }, 0) / enemyHeroes.length
        )
      : 6000;
  const highHpEnemyTeam = avgEnemyHp >= 6900 || threats.tankyHeroes.length >= 2;

  // Team-Wide Economy: check if allies already cover Anti-Heal (Roam Tank Dominance Ice or Burn Mage Glowing Wand)
  const otherAllies = allyHeroes.filter((a) => a.id !== hero.id);
  const allyCoversAntiHeal = otherAllies.some(
    (a) =>
      a.roles.includes('Tank') ||
      a.attributes.frontline >= 82 ||
      a.roles.includes('Mage')
  );
  const allyHasArmorShred = otherAllies.some((a) => ['dyrroth', 'saber', 'silvanna'].includes(a.id));
  const allyHealerInTeam = otherAllies.find(
    (a) => a.tags.includes('Healer') || ['estes', 'floryn', 'angela', 'mathilda', 'rafaela'].includes(a.id)
  );

  const heroProfile = getHeroBuildProfile(hero, lane);
  const boots = chooseBoots(
    hero,
    lane,
    threats,
    directLaneInfo.preferredLaneBoot,
    heroProfile?.preferredBoots,
    roamBlessing?.name
  );
  const { spell, spellReason } = chooseBattleSpellAndEmblem(hero, lane, threats, allyHeroes);
  const thunderBeltCheck = evaluateThunderBeltViability({
    hero,
    lane,
    enemyHeroes,
    directEnemyHero,
    scenarioFocus,
  });

  // Auto-bake Hybrid Magic Bane directly into the 1 Sure Build when team has 3+ Physical heroes!
  const allyPhysCount = allyHeroes.filter((h) => h.damageType === 'Physical').length;
  const useMagicBanePivot =
    hero.id === 'bane' && allyPhysCount >= 3 && archInfo.archetype !== 'tank';

  const effectiveDamageType: 'Physical' | 'Magic' =
    useMagicBanePivot || hero.damageType === 'Magic' ? 'Magic' : 'Physical';
  const penMath = computeMlbbPenetrationMath(enemyHeroes, effectiveDamageType);

  const enemyMagicCount = enemyHeroes.filter(
    (e) => e.damageType === 'Magic' || e.damageType === 'Hybrid'
  ).length;
  const enemyPhysCount = enemyHeroes.filter(
    (e) => e.damageType === 'Physical' || e.damageType === 'Hybrid'
  ).length;

  const effectiveGpm = getEffectiveLaneGpm(lane, scenarioFocus);
  const timingSkipNotes: string[] = [];

  const CRIT_CONFLICT_ITEMS = new Set(["Berserker's Fury", "Haas's Claws", 'Great Dragon Spear']);
  const items: BuildItemRecommendation[] = [boots];
  const pushUnique = (item: BuildItemRecommendation) => {
    if (items.length >= 6) return;
    if (items.some((x) => x.name === item.name)) return;
    const baseName = getBaseItemName(item.name);

    // Time-Window Usefulness Cutoff: check exact estimated build minute before allowing stacking/early items!
    const currentCumGold = items.reduce((sum, x) => sum + getItemGoldCost(x.name), 0);
    const projectedMin = (currentCumGold + getItemGoldCost(baseName)) / effectiveGpm;
    const timingCheck = isItemUsefulAtMinute(baseName, items.length, projectedMin);
    if (!timingCheck.useful) {
      if (timingCheck.reason && !timingSkipNotes.includes(timingCheck.reason)) {
        timingSkipNotes.push(timingCheck.reason);
      }
      return;
    }

    // Practicality Guard #1: Never recommend Thunder Belt when hard to stack (Jungle / Behind / 4+ ranged kite)
    if (baseName === 'Thunder Belt' && !thunderBeltCheck.viable) {
      return;
    }
    // Hard Anti-Synergy Guard #2: Never recommend mana-only Enchanted Talisman on no-mana/energy heroes
    if (baseName === 'Enchanted Talisman' && (NO_MANA_HERO_IDS.has(hero.id) || heroProfile?.noMana)) {
      return;
    }
    // Hard Anti-Synergy Guard #3: Never mix Golden Staff with Crit items (Golden Staff converts Crit to 0%)
    if (baseName === 'Golden Staff' && items.some((x) => CRIT_CONFLICT_ITEMS.has(x.name))) {
      return;
    }
    if (
      baseName === "Berserker's Fury" &&
      (items.some((x) => x.name === 'Golden Staff') || heroProfile?.usesTrinity)
    ) {
      return;
    }
    // Practicality Guard #4: Drop Sky Piercer when Behind/Defending OR vs 3+ ultra-tanky enemies
    if (
      baseName === 'Sky Piercer' &&
      (scenarioFocus === 'behind_defend' || threats.tankyHeroes.length >= 3)
    ) {
      return;
    }
    // Practicality Guard #5: Wind of Nature is Marksman-only (2s) AND requires Physical enemy threats
    if (
      baseName === 'Wind of Nature' &&
      (!hero.roles.includes('Marksman') || (enemyHeroes.length > 0 && enemyPhysCount === 0))
    ) {
      return;
    }
    // Practicality Guard #6: Never build pure Magic DEF (Athena's / Radiant) into a 0-Magic enemy team
    if (
      (baseName === "Athena's Shield" || baseName === 'Radiant Armor') &&
      enemyHeroes.length >= 3 &&
      enemyMagicCount === 0
    ) {
      return;
    }
    // Practicality Guard #7: Never build Blade Armor if enemy has 0 Marksman/ASpd threats
    if (
      baseName === 'Blade Armor' &&
      enemyHeroes.length >= 2 &&
      threats.attackSpeedCritHeroes.length === 0
    ) {
      return;
    }
    // Hero-Kit Compatibility Guard #8: Never put Physical-only items on pure Magic heroes, or Magic-only on pure Physical heroes
    if (
      PURE_PHYSICAL_ONLY_ITEMS.has(baseName) &&
      (useMagicBanePivot || (hero.damageType === 'Magic' && !hero.roles.includes('Marksman') && !hero.roles.includes('Fighter')))
    ) {
      return;
    }
    if (
      PURE_MAGIC_ONLY_ITEMS.has(baseName) &&
      !useMagicBanePivot &&
      hero.damageType === 'Physical' &&
      !MAGIC_ITEM_ALLOWED_NON_MAGES.has(hero.id)
    ) {
      return;
    }

    items.push(item);
  };

  // If Magic Bane pivot is active, seed the 1 Sure Magic Bane build immediately!
  if (useMagicBanePivot) {
    pushUnique({
      name: 'Clock of Destiny',
      slotType: 'core',
      category: 'Magic',
      reason: `Auto-pivoted Magic Bane (team has ${allyPhysCount} Physical heroes): HP, Mana & Hybrid DEF scaling`,
    });
    pushUnique({
      name: 'Lightning Truncheon',
      slotType: 'core',
      category: 'Magic',
      reason: 'Massive AoE Magic burst on S2 Venom & Ult turret siege',
    });
    pushUnique({
      name: 'Holy Crystal',
      slotType: 'core',
      category: 'Magic',
      reason: 'Supercharges Bane S2 self-heal & Shark Ult magic scaling',
    });
    pushUnique({
      name: 'Divine Glaive',
      slotType: 'counter',
      category: 'Magic',
      reason: `MLBB DEF Math (${penMath.formulaNote}) — melts enemy Magic DEF`,
    });
    pushUnique({
      name: 'Winter Crown',
      slotType: 'defense',
      category: 'Defense',
      reason: '2s freeze invulnerability while S2 heal & Ult zone enemies',
    });
  }

  // Seed Curated Hero-Signature Core Items (slots 2-4) before reactive counter slots,
  // preserving Masha's dedicated Tank/Semi/Damage paths, Magic Bane pivot, and manual Full-Tank overrides.
  const allowCuratedCoreSeed =
    Boolean(heroProfile) &&
    hero.id !== 'masha' &&
    !useMagicBanePivot &&
    !(
      archInfo.archetype === 'tank' &&
      heroProfile!.subArchetype !== 'tank_setter' &&
      heroProfile!.subArchetype !== 'tank_thunderbelt'
    );
  if (allowCuratedCoreSeed && heroProfile) {
    const inferCategory = (name: string): BuildItemRecommendation['category'] => {
      if (
        [
          'Dominance Ice', 'Thunder Belt', 'Guardian Helmet', 'Antique Cuirass',
          "Athena's Shield", 'Radiant Armor', 'Chastise Pauldron', 'Cursed Helmet',
          'Oracle', 'Immortality', 'Brute Force Breastplate', "Queen's Wings",
          'Blade Armor', 'Winter Crown',
        ].includes(name)
      ) {
        return 'Defense';
      }
      if (
        [
          'Clock of Destiny', 'Glowing Wand', 'Wishing Lantern', 'Holy Crystal',
          'Divine Glaive', 'Lightning Truncheon', 'Feather of Heaven', 'Starlium Scythe',
          'Concentrated Energy', 'Genius Wand', 'Enchanted Talisman', 'Fleeting Time',
          'Flask of the Oasis', 'Blood Wings', 'Ice Queen Wand',
        ].includes(name)
      ) {
        return 'Magic';
      }
      return 'Attack';
    };
    const subArchLabel = heroProfile.subArchetype.replace(/_/g, ' ');
    for (const coreItemName of heroProfile.coreItems.slice(0, 3)) {
      pushUnique({
        name: coreItemName,
        slotType: 'core',
        category: inferCategory(coreItemName),
        reason: `Patch 2.2.23 ${hero.name} signature ${subArchLabel} core item`,
      });
    }
  }

  const isTankOrSupport = archInfo.archetype === 'tank' || archInfo.archetype === 'support';
  const isSemiTankFlex = archInfo.archetype === 'semi';
  const isMageStyle =
    !isTankOrSupport &&
    !isSemiTankFlex &&
    (hero.damageType === 'Magic' || (hero.roles.includes('Mage') && hero.damageType !== 'Physical'));
  const isMarksmanStyle =
    !isTankOrSupport && !isSemiTankFlex && !isMageStyle && hero.roles.includes('Marksman');
  const isAssassinBurst =
    !isTankOrSupport &&
    !isSemiTankFlex &&
    !isMageStyle &&
    !isMarksmanStyle &&
    (archInfo.archetype === 'damage' || hero.roles.includes('Assassin') || hero.attributes.burst >= 84);

  // Determine if ally team already covers anti-heal on a tank/mage
  const needAntiHeal = threats.sustainHeroes.length >= 1;
  const sustainNames = threats.sustainHeroes.slice(0, 2).map((h) => h.name);
  const tankNames = threats.tankyHeroes.slice(0, 2).map((h) => h.name);

  if (isTankOrSupport) {
    // Tank Junglers open Cursed Helmet for fast clear & Turtle burn
    if (lane === 'Jungle' && TANK_JUNGLERS.has(hero.id)) {
      pushUnique({
        name: 'Cursed Helmet',
        slotType: 'core',
        category: 'Defense',
        reason: 'Fastest Tank Jungler clear speed + AoE burn aura in Turtle/Lord pits',
      });
    }

    // Healer supports get Flask of the Oasis first
    if (hero.tags.includes('Healer') || ['mathilda', 'angela', 'floryn', 'estes', 'rafaela', 'diggie'].includes(hero.id)) {
      pushUnique({
        name: 'Flask of the Oasis',
        slotType: 'core',
        category: 'Magic',
        reason: 'Clutch lifesaving shield + healing amplification for carries',
      });
      pushUnique({
        name: 'Fleeting Time',
        slotType: 'core',
        category: 'Magic',
        reason: 'Adaptive ATK + HP + 30% Ultimate CD reset on kills/assists for constant teamfight uptime',
      });
    } else if (THUNDER_BELT_HEROES.has(hero.id)) {
      // S42 Meta Core: Thunder Belt Hybrid Defense stacking + True-Damage slow proc!
      pushUnique({
        name: 'Thunder Belt',
        slotType: 'core',
        category: 'Defense',
        reason: 'Infinite Hybrid Defense stacking + AoE True-Damage slow on basic attack after skills',
      });
    }

    // Revamped Masha Full Tank (Roam / Frontline): Guardian Helmet + Thunder Belt supercharges 3 HP bars!
    if (hero.id === 'masha') {
      pushUnique({
        name: 'Guardian Helmet',
        slotType: 'core',
        category: 'Defense',
        reason: 'Massive HP pool & regen directly multiplies Revamped Masha’s 3-HP-bar durability & Roam presence',
      });
      pushUnique({
        name: 'Thunder Belt',
        slotType: 'core',
        category: 'Defense',
        reason: 'Infinite Hybrid DEF stacking + True-Damage slow on Masha’s rapid claw trades',
      });
    }

    // Marcel converts extra HP into Hybrid Defense (Guardian Helmet huge value!)
    if (hero.id === 'marcel') {
      pushUnique({
        name: 'Guardian Helmet',
        slotType: 'core',
        category: 'Defense',
        reason: 'Synergizes directly with Marcel Passive (extra HP converts to Hybrid DEF & bigger Clemar shields)',
      });
    }

    // True-Damage EHP Counter Formula: Armor/Magic DEF gives 0% mitigation vs True Damage -> prioritize Raw HP (Guardian Helmet)!
    if (threats.trueBurstHeroes.length >= 1) {
      const trueNames = threats.trueBurstHeroes.slice(0, 2).map((h) => h.name);
      pushUnique({
        name: 'Guardian Helmet',
        slotType: 'counter',
        category: 'Defense',
        reason: `True-Damage EHP Formula: pure Armor gives 0% reduction vs ${trueNames.join(' & ')} — stack Raw Max HP (+1550 HP) instead`,
        triggeredBy: trueNames,
      });
    }

    // Ally Healer Oracle Synergy (+30% incoming heals/shields EHP)
    if (allyHealerInTeam) {
      pushUnique({
        name: 'Oracle',
        slotType: 'core',
        category: 'Defense',
        reason: `Team Synergy: +30% amplified heals & shields from ally ${allyHealerInTeam.name}`,
      });
    }

    // Patch 2.2.23 Tank Physical Defense Reshuffle:
    // Antique Cuirass was BUFFED (default premier Phys DEF vs skill casters), while Chastise Pauldron was NERFED into a situational Anti-Trinity/ASpd counter!
    const HEAVY_TRINITY_ASPD_IDS = new Set([
      'claude', 'karrie', 'moskov', 'wanwan', 'melissa', 'obsidia', 'miya', 'hanabi', 'sun',
    ]);
    const heavyTrinityThreats = threats.attackSpeedCritHeroes.filter((h) =>
      HEAVY_TRINITY_ASPD_IDS.has(h.id)
    );

    if (!needAntiHeal && threats.physSkillBurstHeroes.length >= 2) {
      const physNames = threats.physSkillBurstHeroes.slice(0, 2).map((h) => h.name);
      pushUnique({
        name: 'Antique Cuirass',
        slotType: 'counter',
        category: 'Defense',
        reason: `Patch 2.2.23 Buffed Antique Cuirass: cuts ${physNames.join(' & ')} Physical skill burst immediately`,
        triggeredBy: physNames,
      });
    }

    // Reworked Dominance Ice: Hybrid Defense (Phys + Magic DEF) + Lifebane Anti-Heal + Fortress Shield!
    if (needAntiHeal) {
      pushUnique({
        name: 'Dominance Ice',
        slotType: 'counter',
        category: 'Defense',
        reason: `Patch 2.2.23 Hybrid DEF + Lifebane Anti-Heal (-50% heal/shield) + Fortress Shield vs ${sustainNames.join(' & ')}`,
        triggeredBy: sustainNames,
      });
    } else if (!hero.tags.includes('Healer')) {
      pushUnique({
        name: 'Dominance Ice',
        slotType: 'core',
        category: 'Defense',
        reason: 'Reworked Hybrid DEF (Phys + Magic) + Lifebane anti-heal + Fortress Shield when surrounded',
      });
    }

    // Buffed Antique Cuirass takes priority vs 2+ Physical skill-burst enemies OR when no heavy Trinity carry exists;
    // against a true Trinity carry (Claude/Karrie/Moskov/Wanwan/Obsidia) with <=1 phys skill caster, Chastise Pauldron goes first!
    const preferChastiseFirst =
      (heavyTrinityThreats.length >= 1 && threats.physSkillBurstHeroes.length <= 1) ||
      threats.attackSpeedCritHeroes.length >= 2;

    if (preferChastiseFirst) {
      const asNames = (heavyTrinityThreats.length >= 1 ? heavyTrinityThreats : threats.attackSpeedCritHeroes)
        .slice(0, 2)
        .map((h) => h.name);
      pushUnique({
        name: 'Chastise Pauldron',
        slotType: 'counter',
        category: 'Defense',
        reason: `Situational Anti-ASpd counter vs ${asNames.join(' & ')} (caps Attack Speed + Redemption heal <30% HP)`,
        triggeredBy: asNames,
      });
    }

    if (threats.physSkillBurstHeroes.length >= 1) {
      const physNames = threats.physSkillBurstHeroes.slice(0, 2).map((h) => h.name);
      pushUnique({
        name: 'Antique Cuirass',
        slotType: 'counter',
        category: 'Defense',
        reason: `Patch 2.2.23 Buffed Antique Cuirass: slashes ${physNames.join(' & ')} Physical ATK during dives`,
        triggeredBy: physNames,
      });
    }

    if (!preferChastiseFirst && heavyTrinityThreats.length >= 1) {
      const asNames = heavyTrinityThreats.slice(0, 2).map((h) => h.name);
      pushUnique({
        name: 'Chastise Pauldron',
        slotType: 'counter',
        category: 'Defense',
        reason: `Situational Anti-ASpd counter vs ${asNames.join(' & ')} (caps Attack Speed + Redemption heal <30% HP)`,
        triggeredBy: asNames,
      });
    }

    // Reactive Magic DEF: Athena's Shield (burst) vs Radiant Armor (DPS)
    if (threats.magicBurstHeroes.length >= 1) {
      pushUnique({
        name: "Athena's Shield",
        slotType: 'counter',
        category: 'Defense',
        reason: `25% Magic damage reduction shield vs burst (${threats.magicBurstHeroes
          .slice(0, 2)
          .map((h) => h.name)
          .join(', ')})`,
        triggeredBy: threats.magicBurstHeroes.slice(0, 2).map((h) => h.name),
      });
    } else if (threats.magicDpsHeroes.length >= 1) {
      pushUnique({
        name: 'Radiant Armor',
        slotType: 'counter',
        category: 'Defense',
        reason: `Stacking Magic DEF vs continuous DPS (${threats.magicDpsHeroes
          .slice(0, 2)
          .map((h) => h.name)
          .join(', ')})`,
        triggeredBy: threats.magicDpsHeroes.slice(0, 2).map((h) => h.name),
      });
    }

    // Reactive Physical DEF & True-Burst HP Buffer (Twilight Armor REMOVED — Guardian Helmet + Antique Cuirass + Blade Armor!)
    if (threats.trueBurstHeroes.length >= 1) {
      pushUnique({
        name: 'Guardian Helmet',
        slotType: 'counter',
        category: 'Defense',
        reason: `Massive raw Max HP buffer + regen to survive true/single-hit burst from ${threats.trueBurstHeroes
          .slice(0, 2)
          .map((h) => h.name)
          .join(', ')} (Twilight Armor removed in S42)`,
        triggeredBy: threats.trueBurstHeroes.slice(0, 2).map((h) => h.name),
      });
    }
    if (threats.attackSpeedCritHeroes.length >= 1) {
      pushUnique({
        name: 'Blade Armor',
        slotType: 'counter',
        category: 'Defense',
        reason: `Pairs with Chastise Pauldron to reflect basic-attack DPS & cut Crit from ${threats.attackSpeedCritHeroes
          .slice(0, 2)
          .map((h) => h.name)
          .join(', ')}`,
        triggeredBy: threats.attackSpeedCritHeroes.slice(0, 2).map((h) => h.name),
      });
    }
    if (threats.physSkillBurstHeroes.length >= 1) {
      pushUnique({
        name: 'Antique Cuirass',
        slotType: 'counter',
        category: 'Defense',
        reason: `Deter passive cuts enemy Physical skill attack vs ${threats.physSkillBurstHeroes
          .slice(0, 2)
          .map((h) => h.name)
          .join(', ')}`,
        triggeredBy: threats.physSkillBurstHeroes.slice(0, 2).map((h) => h.name),
      });
    }

    // Fill remaining tank slots
    if (hero.attributes.sustain >= 78 || hero.id === 'kalea') {
      pushUnique({
        name: 'Oracle',
        slotType: 'core',
        category: 'Defense',
        reason: '+30% self-healing & shield absorption amplification',
      });
    }
    pushUnique({
      name: 'Immortality',
      slotType: 'defense',
      category: 'Defense',
      reason: 'Late-game revive insurance for 12+ min Lord contests',
    });
    pushUnique({
      name: 'Guardian Helmet',
      slotType: 'core',
      category: 'Defense',
      reason: 'Massive HP pool + out-of-combat regen for continuous zoning',
    });
    pushUnique({
      name: 'Antique Cuirass',
      slotType: 'core',
      category: 'Defense',
      reason: 'All-around Physical durability in teamfights',
    });
  } else if (isMageStyle) {
    // Hero-specific S42 Revamped Mage Core Openers
    if (hero.id === 'alice') {
      // Revamped Alice (NO MANA — pure HP/Hybrid Tank-Mage blood-drain!)
      pushUnique({
        name: 'Clock of Destiny',
        slotType: 'core',
        category: 'Magic',
        reason: 'Revamped No-Mana Alice core: stacking Hybrid DEF & HP sustain in the middle of teamfights',
      });
      pushUnique({
        name: 'Oracle',
        slotType: 'core',
        category: 'Defense',
        reason: '+30% Blood-Drain Ult healing + Hybrid DEF for revamped Tank-Mage Alice',
      });
      pushUnique({
        name: needAntiHeal ? 'Dominance Ice' : 'Concentrated Energy',
        slotType: needAntiHeal ? 'counter' : 'core',
        category: needAntiHeal ? 'Defense' : 'Magic',
        reason: needAntiHeal
          ? `Hybrid DEF + Lifebane Anti-Heal while brawling inside ${sustainNames.join(' & ')}`
          : 'Massive Hybrid Lifesteal + stacking Magic Power during extended Ult drain',
        triggeredBy: needAntiHeal ? sustainNames : undefined,
      });
      pushUnique({
        name: "Queen's Wings",
        slotType: 'defense',
        category: 'Defense',
        reason: 'Adaptive ATK + Spell Vamp + 30% damage reduction at low HP while draining frontline',
      });
      pushUnique({
        name: 'Winter Crown',
        slotType: 'defense',
        category: 'Defense',
        reason: 'Stasis freeze while Ultimate blood-drain stays active to bait burst & heal back up',
      });
    } else if (hero.id === 'kimmy') {
      // Revamped Kimmy (Extra Attack Speed converts 1:1 into Magic Power + Starlium pierce!)
      pushUnique({
        name: 'Feather of Heaven',
        slotType: 'core',
        category: 'Magic',
        reason: 'Revamped Kimmy core: Attack Speed converts 1:1 into Magic Power + on-hit magic spray DPS',
      });
      pushUnique({
        name: 'Glowing Wand',
        slotType: needAntiHeal ? 'counter' : 'core',
        category: 'Magic',
        reason: needAntiHeal
          ? `Continuous %HP Burn + Lifebane Anti-Heal vs ${sustainNames.join(' & ')}`
          : 'Constant Scorched burn + Lifebane anti-heal applied by rapid Starlium spray',
        triggeredBy: needAntiHeal ? sustainNames : undefined,
      });
      pushUnique({
        name: 'Holy Crystal',
        slotType: 'core',
        category: 'Magic',
        reason: 'Multiplies total Magic Power (including ASpd-converted Magic Power)',
      });
    } else if (['harith', 'natan'].includes(hero.id)) {
      pushUnique({
        name: 'Feather of Heaven',
        slotType: 'core',
        category: 'Magic',
        reason: 'Attack Speed + Magic basic-attack scaling core',
      });
      pushUnique({
        name: 'Starlium Scythe',
        slotType: 'core',
        category: 'Magic',
        reason: 'True-damage basic attack procs + hybrid lifesteal',
      });
    } else if (['cecilion', 'zhuxin', 'xavier', 'yve', 'lylia'].includes(hero.id)) {
      pushUnique({
        name: 'Clock of Destiny',
        slotType: 'core',
        category: 'Magic',
        reason: 'Hybrid defenses, mana pool & scaling sustain for extended fights',
      });
    } else if (SKY_PIERCER_FINISHERS.has(hero.id)) {
      pushUnique({
        name: 'Sky Piercer',
        slotType: 'core',
        category: 'Attack',
        reason: 'Snowball execute passive to secure early pick-offs & burst chains',
      });
      pushUnique({
        name: 'Lightning Truncheon',
        slotType: 'core',
        category: 'Magic',
        reason: 'High AoE magic burst + movement speed burst on combo',
      });
    } else if (hero.attributes.burst >= 86) {
      pushUnique({
        name: 'Lightning Truncheon',
        slotType: 'core',
        category: 'Magic',
        reason: 'High AoE magic burst + movement speed burst on skill combos',
      });
      pushUnique({
        name: 'Wishing Lantern',
        slotType: 'core',
        category: 'Magic',
        reason: '10% CDR + % Current-HP Butterfly Goddess procs on high-burst spells',
      });
    } else {
      pushUnique({
        name: 'Enchanted Talisman',
        slotType: 'core',
        category: 'Magic',
        reason: '20% CDR + unlimited mana regen for wave clear & poke',
      });
    }

    // Reactive Magic Anti-Heal (Glowing Wand — inherited Lifebane after Necklace of Durance removal!)
    if (needAntiHeal) {
      pushUnique({
        name: 'Glowing Wand',
        slotType: 'counter',
        category: 'Magic',
        reason: `Inflicts Burn + Lifebane Anti-Heal cutting ${sustainNames.join(' & ')} sustain`,
        triggeredBy: sustainNames,
      });
    } else {
      pushUnique({
        name: 'Glowing Wand',
        slotType: 'core',
        category: 'Magic',
        reason: 'Max-HP burn damage + built-in Lifebane heal reduction',
      });
    }

    // Reactive Tank-Melting Magic (Wishing Lantern + Divine Glaive)
    if (threats.tankyHeroes.length >= 2 || hero.id === 'zetian') {
      pushUnique({
        name: 'Wishing Lantern',
        slotType: threats.tankyHeroes.length >= 2 ? 'counter' : 'core',
        category: 'Magic',
        reason:
          threats.tankyHeroes.length >= 2
            ? `Shreds high-HP frontline (${tankNames.join(' & ')}) with % HP procs`
            : 'Synergizes with continuous artillery poke & global Ult ticks',
        triggeredBy: threats.tankyHeroes.length >= 2 ? tankNames : undefined,
      });
    }
    if (penMath.preferPercentPen) {
      pushUnique({
        name: 'Divine Glaive',
        slotType: threats.tankyHeroes.length >= 1 ? 'counter' : 'core',
        category: 'Magic',
        reason: `MLBB DEF Math (${penMath.formulaNote}) — melts ${tankNames.join(' & ') || 'enemy Magic DEF'}`,
        triggeredBy: threats.tankyHeroes.length >= 1 ? tankNames : undefined,
      });
    } else {
      pushUnique({
        name: 'Genius Wand',
        slotType: 'core',
        category: 'Magic',
        reason: `MLBB DEF Math (${penMath.formulaNote}) — shreds low-DEF squishies into negative Magic DEF`,
      });
      pushUnique({
        name: 'Divine Glaive',
        slotType: 'core',
        category: 'Magic',
        reason: 'Late-game % Magic Penetration insurance vs Athena’s Shield & Radiant Armor',
      });
    }

    // Core AP amplifier
    pushUnique({
      name: 'Holy Crystal',
      slotType: 'core',
      category: 'Magic',
      reason: 'Massive late-game Magic Power multiplier',
    });

    // Defensive closer vs dive assassins
    if (threats.diveAssassins.length >= 1) {
      pushUnique({
        name: 'Winter Crown',
        slotType: 'defense',
        category: 'Defense',
        reason: `Frozen stasis invulnerability + Adaptive ATK to dodge ${threats.diveAssassins
          .slice(0, 2)
          .map((h) => h.name)
          .join(' & ')} burst`,
        triggeredBy: threats.diveAssassins.slice(0, 2).map((h) => h.name),
      });
    } else {
      pushUnique({
        name: 'Blood Wings',
        slotType: 'defense',
        category: 'Magic',
        reason: 'High Magic Power + regenerating protective shield',
      });
    }
  } else if (isMarksmanStyle) {
    const isTrinityAS = ['karrie', 'claude', 'moskov', 'wanwan', 'melissa', 'hanabi', 'obsidia'].includes(hero.id);
    const isSkillBurstMM = ['granger', 'brody', 'beatrix', 'clint', 'lesley'].includes(hero.id);

    if (hero.id === 'popol_and_kupa') {
      // Patch 2.2.23 Revamped Popol & Kupa (Mount Kupa + Alpha Wolf synergy)
      pushUnique({
        name: 'Corrosion Scythe',
        slotType: 'core',
        category: 'Attack',
        reason: 'Kupa inherits on-hit slow & Attack Speed for relentless chase & turret shred',
      });
      pushUnique({
        name: 'Blade of Despair',
        slotType: 'core',
        category: 'Attack',
        reason: 'Huge Physical ATK spike directly inherited by Alpha Wolf Kupa',
      });
      pushUnique({
        name: "Haas's Claws",
        slotType: 'core',
        category: 'Attack',
        reason: 'Crit + heavy Lifesteal keeps both Popol and Kupa sustained through trades',
      });
    } else if (isTrinityAS) {
      pushUnique({
        name: 'Corrosion Scythe',
        slotType: 'core',
        category: 'Attack',
        reason: 'Early attack-speed slow & on-hit kiting power',
      });
      pushUnique({
        name: 'Demon Hunter Sword',
        slotType: threats.tankyHeroes.length >= 1 ? 'counter' : 'core',
        category: 'Attack',
        reason:
          threats.tankyHeroes.length >= 1
            ? `Melts high-HP tanks (${tankNames.join(' & ')}) with % current-HP hits`
            : 'Core % HP on-hit shred + lifesteal sustain',
        triggeredBy: threats.tankyHeroes.length >= 1 ? tankNames : undefined,
      });
      pushUnique({
        name: 'Golden Staff',
        slotType: 'core',
        category: 'Attack',
        reason: 'Triples on-hit passive procs (and Obsidia Bone Shards / Karrie true damage)',
      });
    } else if (isSkillBurstMM) {
      if (hero.id === 'granger') {
        // Revamped Demonic Energy Granger
        pushUnique({
          name: 'Sky Piercer',
          slotType: 'core',
          category: 'Attack',
          reason: 'Revamped Granger infinite Rhapsody/Death Sonata poke guarantees high execute value',
        });
        pushUnique({
          name: 'Hunter Strike',
          slotType: 'core',
          category: 'Attack',
          reason: 'Flat Physical PEN + kiting speed burst across rapid S1/Ult volleys',
        });
        pushUnique({
          name: 'Blade of Despair',
          slotType: 'core',
          category: 'Attack',
          reason: 'Massive Physical Attack amplifier for Demonic Energy artillery',
        });
      } else if (hero.id === 'clint') {
        pushUnique({
          name: 'Endless Battle',
          slotType: 'core',
          category: 'Attack',
          reason: 'Core true-damage enhanced basic attack proc after every Clint skill',
        });
        pushUnique({
          name: 'Great Dragon Spear',
          slotType: 'core',
          category: 'Attack',
          reason: 'CDR + Crit + Movement Speed burst on Ult spam for safe kiting',
        });
        pushUnique({
          name: 'Blade of Despair',
          slotType: 'core',
          category: 'Attack',
          reason: 'Massive AD spike amplifying Passive piercing shots',
        });
      } else if (hero.id === 'beatrix') {
        pushUnique({
          name: 'Blade of Despair',
          slotType: 'core',
          category: 'Attack',
          reason: 'Highest raw Physical ATK spike for Renner/Wesker/Nibiru (Beatrix cannot Crit)',
        });
        pushUnique({
          name: 'Hunter Strike',
          slotType: 'core',
          category: 'Attack',
          reason: 'Flat Physical PEN + kiting MS procs instantly with Nibiru SMG',
        });
        pushUnique({
          name: 'Blade of the Heptaseas',
          slotType: 'core',
          category: 'Attack',
          reason: 'Ambush burst + flat PEN for lethal Renner sniper & Wesker bush traps',
        });
      } else if (hero.id === 'brody') {
        pushUnique({
          name: 'Blade of the Heptaseas',
          slotType: 'core',
          category: 'Attack',
          reason: 'Dominant early lane poke + flat Physical PEN for Abyss stack burst',
        });
        pushUnique({
          name: 'Hunter Strike',
          slotType: 'core',
          category: 'Attack',
          reason: 'Physical PEN + chase/kite speed to line up 4-stack Torn-Apart Memory',
        });
        pushUnique({
          name: 'Blade of Despair',
          slotType: 'core',
          category: 'Attack',
          reason: 'Massive execute scaling on Ultimate',
        });
      } else {
        // Lesley True-Damage Crit Sniper
        pushUnique({
          name: "Berserker's Fury",
          slotType: 'core',
          category: 'Attack',
          reason: 'Core critical true-damage multiplier',
        });
        pushUnique({
          name: 'Endless Battle',
          slotType: 'core',
          category: 'Attack',
          reason: 'Stacked True Damage + lifesteal + kite speed on S1 camo weave',
        });
        pushUnique({
          name: 'Blade of Despair',
          slotType: 'core',
          category: 'Attack',
          reason: 'Highest raw Physical ATK to 2-shot late-game carries & tanks',
        });
      }
    } else {
      // Crit Marksman (Miya, Layla, Bruno, Irithel)
      pushUnique({
        name: "Haas's Claws",
        slotType: 'core',
        category: 'Attack',
        reason: 'Critical Chance + massive lifesteal for lane & fight sustain',
      });
      pushUnique({
        name: "Berserker's Fury",
        slotType: 'core',
        category: 'Attack',
        reason: 'Amplifies Critical Damage spike',
      });
      pushUnique({
        name: 'Great Dragon Spear',
        slotType: 'core',
        category: 'Attack',
        reason: 'Crit + movement speed burst on Ultimate for safe positioning',
      });
    }

    // Team Anti-Heal Deduplication + Direct 1v1 Sustain Laner Override:
    // If your direct lane opponent is high-sustain, build Sea Halberd even if Roam covers team anti-heal!
    const directLanerIsSustain = Boolean(directEnemyHero && directEnemyHero.attributes.sustain >= 82);
    if (
      directLanerIsSustain ||
      (needAntiHeal && (threats.sustainHeroes.length >= 3 || (!allyCoversAntiHeal && threats.sustainHeroes.length >= 2)))
    ) {
      pushUnique({
        name: 'Sea Halberd',
        slotType: 'counter',
        category: 'Attack',
        reason: directLanerIsSustain
          ? `Direct 1v1 Anti-Heal vs ${directEnemyHero!.name} + bonus damage vs high-HP targets`
          : `Anti-Heal + bonus damage vs high-HP/regen (${sustainNames.join(' & ')})`,
        triggeredBy: directLanerIsSustain ? [directEnemyHero!.name] : sustainNames,
      });
    }

    // Enemy Max-HP Threshold Formula: boost Demon Hunter Sword on ASpd MM when enemy avg HP >= 6900
    if (highHpEnemyTeam && isTrinityAS) {
      pushUnique({
        name: 'Demon Hunter Sword',
        slotType: 'counter',
        category: 'Attack',
        reason: `Enemy Max-HP Formula (avg ~${avgEnemyHp} HP): 8% current-HP shred melts enemy tanks`,
        triggeredBy: tankNames,
      });
    }

    // Penetration / Range Extender (Malefic Gun or Malefic Roar)
    if (hero.id !== 'lesley') {
      pushUnique({
        name: isSkillBurstMM ? 'Malefic Roar' : 'Malefic Gun',
        slotType: penMath.preferPercentPen || threats.tankyHeroes.length >= 1 ? 'counter' : 'core',
        category: 'Attack',
        reason: isSkillBurstMM
          ? `MLBB Armor Math (${penMath.formulaNote}) vs ${tankNames.join(', ') || 'enemy frontline'}`
          : `Extends Basic Attack range + MLBB Armor Math (${penMath.formulaNote})`,
        triggeredBy: threats.tankyHeroes.length >= 1 ? tankNames : undefined,
      });
    }

    // Reactive Defense slot (Wind of Nature vs Phys Dive, Revamped Rose Gold Meteor vs Magic/Mixed Burst)
    if (threats.physSkillBurstHeroes.length + threats.attackSpeedCritHeroes.length >= 2) {
      pushUnique({
        name: 'Wind of Nature',
        slotType: 'defense',
        category: 'Attack',
        reason: `2s Physical Immunity active vs ${threats.physSkillBurstHeroes
          .concat(threats.attackSpeedCritHeroes)
          .slice(0, 2)
          .map((h) => h.name)
          .join(' & ')}`,
        triggeredBy: threats.physSkillBurstHeroes.slice(0, 2).map((h) => h.name),
      });
    } else if (threats.magicBurstHeroes.length >= 1 || threats.diveAssassins.length >= 1) {
      pushUnique({
        name: 'Rose Gold Meteor',
        slotType: 'defense',
        category: 'Attack',
        reason: `Revamped +20% ASpd, Lifesteal, Dragon Scale Hybrid DEF & Lifeline shield + 50% MS vs ${threats.magicBurstHeroes
          .concat(threats.diveAssassins)
          .slice(0, 2)
          .map((h) => h.name)
          .join(' & ')}`,
        triggeredBy: threats.magicBurstHeroes.concat(threats.diveAssassins).slice(0, 2).map((h) => h.name),
      });
    } else {
      pushUnique({
        name: 'Immortality',
        slotType: 'defense',
        category: 'Defense',
        reason: 'Second-life safety net for decisive late-game teamfights',
      });
    }
  } else if (isAssassinBurst) {
    if (hero.id === 'masha') {
      // Patch 2.2.23 Revamped Masha (3-HP Bar Wound-Break Feral Berserker!)
      pushUnique({
        name: 'Sea Halberd',
        slotType: needAntiHeal ? 'counter' : 'core',
        category: 'Attack',
        reason: 'Attack Speed + Punish bonus damage + Lifebane Anti-Heal for Feral claw sweeps',
        triggeredBy: needAntiHeal ? sustainNames : undefined,
      });
      pushUnique({
        name: 'Blade of the Heptaseas',
        slotType: 'core',
        category: 'Attack',
        reason: 'Ambush flat PEN burst for instant Wound-break dives',
      });
      pushUnique({
        name: 'Blade of Despair',
        slotType: 'core',
        category: 'Attack',
        reason: 'Massive raw ATK scaling on Savage Maul & Feral claw combos',
      });
    } else {
      if (SKY_PIERCER_FINISHERS.has(hero.id)) {
        pushUnique({
          name: 'Sky Piercer',
          slotType: 'core',
          category: 'Attack',
          reason: 'Execute snowball item for securing low-HP backline targets',
        });
      }
      pushUnique({
        name: 'Hunter Strike',
        slotType: 'core',
        category: 'Attack',
        reason: 'Flat Physical PEN, 10% CDR & burst chase speed',
      });
      pushUnique({
        name: 'Blade of the Heptaseas',
        slotType: 'core',
        category: 'Attack',
        reason: 'Ambush burst proc + extra HP & flat Physical PEN',
      });
    }

    if (needAntiHeal) {
      pushUnique({
        name: 'Sea Halberd',
        slotType: 'counter',
        category: 'Attack',
        reason: `Cuts ${sustainNames.join(' & ')} healing & shields during dives`,
        triggeredBy: sustainNames,
      });
    }

    if (penMath.preferPercentPen) {
      pushUnique({
        name: 'Malefic Roar',
        slotType: threats.tankyHeroes.length >= 1 ? 'counter' : 'core',
        category: 'Attack',
        reason: `MLBB Armor Math (${penMath.formulaNote}) — cuts through Antique Cuirass & tank armor`,
        triggeredBy: threats.tankyHeroes.length >= 1 ? tankNames : undefined,
      });
    } else {
      pushUnique({
        name: 'Blade of Despair',
        slotType: 'core',
        category: 'Attack',
        reason: `MLBB Armor Math (${penMath.formulaNote}) — raw Physical ATK + Flat PEN snowballs harder vs squishies`,
      });
      pushUnique({
        name: 'Malefic Roar',
        slotType: 'core',
        category: 'Attack',
        reason: 'Late-game % Physical PEN closer if enemies buy Antique Cuirass or Immortality',
      });
    }

    pushUnique({
      name:
        ROSE_GOLD_FIGHTERS.has(hero.id) || threats.magicBurstHeroes.length >= 2
          ? 'Rose Gold Meteor'
          : 'Immortality',
      slotType: 'defense',
      category: 'Defense',
      reason:
        ROSE_GOLD_FIGHTERS.has(hero.id) || threats.magicBurstHeroes.length >= 2
          ? 'Revamped Dragon Scale Hybrid DEF + Lifeline shield + 50% MS to survive counter-burst'
          : 'Revive safety to escape or finish backline combos',
    });
  } else {
    // Semi-Tank / Sustain Bruiser (Masha Semi-Tank, Terizla, Yu Zhong, Phoveus, Lukas, Arlott, Alpha, Ruby, Cici, Khaleed, Sora, Chou/Paquito Semi)
    if (hero.id === 'masha') {
      // Patch 2.2.23 Revamped Masha Semi-Tank Bruiser (survives engage + shreds carries!)
      pushUnique({
        name: 'Thunder Belt',
        slotType: 'core',
        category: 'Defense',
        reason: 'Stacking Hybrid DEF + True-Damage slow lets Semi-Tank Masha frontline while sticking to carries',
      });
      pushUnique({
        name: 'Sea Halberd',
        slotType: needAntiHeal ? 'counter' : 'core',
        category: 'Attack',
        reason: 'Attack Speed + Punish bonus damage + Anti-Heal for Feral claw sweeps',
        triggeredBy: needAntiHeal ? sustainNames : undefined,
      });
      pushUnique({
        name: 'Guardian Helmet',
        slotType: 'core',
        category: 'Defense',
        reason: 'Huge HP boost amplifying Masha’s 3 HP bars & out-of-combat sustain',
      });
      pushUnique({
        name: 'Rose Gold Meteor',
        slotType: 'core',
        category: 'Attack',
        reason: 'Dragon Scale Hybrid DEF + Lifeline shield + 50% MS to survive counter-burst',
      });
    } else {
      if (THUNDER_BELT_HEROES.has(hero.id)) {
        pushUnique({
          name: 'Thunder Belt',
          slotType: 'core',
          category: 'Defense',
          reason: 'Infinite Hybrid Defense stacking + True-Damage slow on trades',
        });
      }
      pushUnique({
        name: 'War Axe',
        slotType: 'core',
        category: 'Attack',
        reason: 'Core Fighter spell vamp, true damage stacks & 10% CDR (absorbed Bloodlust Axe)',
      });
      pushUnique({
        name: ROSE_GOLD_FIGHTERS.has(hero.id)
          ? 'Rose Gold Meteor'
          : hero.attributes.sustain >= 82
            ? "Queen's Wings"
            : 'Hunter Strike',
        slotType: 'core',
        category: ROSE_GOLD_FIGHTERS.has(hero.id) ? 'Attack' : 'Defense',
        reason: ROSE_GOLD_FIGHTERS.has(hero.id)
          ? 'Full Fighter Dragon Scale value (+50 Hybrid DEF) + Lifesteal + Lifeline shield'
          : hero.attributes.sustain >= 82
            ? 'Adaptive ATK + Spell Vamp + 30% damage reduction at low HP'
            : 'Physical PEN & chase speed for diving backline carries',
      });
    }

    if (needAntiHeal) {
      pushUnique({
        name: 'Dominance Ice',
        slotType: 'counter',
        category: 'Defense',
        reason: `Reworked Hybrid DEF + Lifebane Anti-Heal + Fortress Shield vs ${sustainNames.join(' & ')}`,
        triggeredBy: sustainNames,
      });
    } else if (threats.attackSpeedCritHeroes.length >= 1) {
      const asNames = threats.attackSpeedCritHeroes.slice(0, 2).map((h) => h.name);
      pushUnique({
        name: 'Chastise Pauldron',
        slotType: 'counter',
        category: 'Defense',
        reason: `Caps ${asNames.join(' & ')} Attack Speed to 80% + Redemption 20% Max HP heal <30% HP`,
        triggeredBy: asNames,
      });
    } else {
      pushUnique({
        name: 'Brute Force Breastplate',
        slotType: 'core',
        category: 'Defense',
        reason: 'Stacking Hybrid DEF, movement speed & CC reduction',
      });
    }

    if (threats.magicBurstHeroes.length >= 1) {
      pushUnique({
        name: "Athena's Shield",
        slotType: 'counter',
        category: 'Defense',
        reason: `Absorbs enemy Magic burst (${threats.magicBurstHeroes
          .slice(0, 2)
          .map((h) => h.name)
          .join(', ')})`,
        triggeredBy: threats.magicBurstHeroes.slice(0, 2).map((h) => h.name),
      });
    } else if (threats.magicDpsHeroes.length >= 1) {
      pushUnique({
        name: 'Radiant Armor',
        slotType: 'counter',
        category: 'Defense',
        reason: `Mitigates sustained Magic DPS (${threats.magicDpsHeroes
          .slice(0, 2)
          .map((h) => h.name)
          .join(', ')})`,
        triggeredBy: threats.magicDpsHeroes.slice(0, 2).map((h) => h.name),
      });
    } else if (threats.physSkillBurstHeroes.length >= 1) {
      pushUnique({
        name: 'Antique Cuirass',
        slotType: 'counter',
        category: 'Defense',
        reason: 'Cuts Physical skill damage from enemy dives',
        triggeredBy: threats.physSkillBurstHeroes.slice(0, 2).map((h) => h.name),
      });
    }

    if (hero.attributes.sustain >= 80) {
      pushUnique({
        name: 'Oracle',
        slotType: 'core',
        category: 'Defense',
        reason: 'Boosts self-healing & teammate shield/heal synergy',
      });
    }

    pushUnique({
      name: 'Immortality',
      slotType: 'defense',
      category: 'Defense',
      reason: 'Essential late-game engage survivability',
    });
    pushUnique({
      name: 'Sea Halberd',
      slotType: 'core',
      category: 'Attack',
      reason: 'Anti-heal + extra damage into high-HP targets',
    });
  }

  // Ensure exactly 6 clean, 100%-compatible slots (role-aware fillers!)
  const fallbackFillers: BuildItemRecommendation[] =
    isTankOrSupport
      ? [
          {
            name: 'Guardian Helmet',
            slotType: 'core',
            category: 'Defense',
            reason: 'Massive raw Max HP & out-of-combat sustain for continuous frontline presence',
          },
          {
            name: 'Brute Force Breastplate',
            slotType: 'defense',
            category: 'Defense',
            reason: 'Stacking Hybrid DEF, movement speed & CC reduction',
          },
          {
            name: 'Immortality',
            slotType: 'defense',
            category: 'Defense',
            reason: 'Late-game revive safety net',
          },
          {
            name: 'Winter Crown',
            slotType: 'defense',
            category: 'Defense',
            reason: 'Active freeze invulnerability to bait enemy combos',
          },
        ]
      : isMageStyle || useMagicBanePivot
        ? [
            {
              name: 'Blood Wings',
              slotType: 'defense',
              category: 'Magic',
              reason: 'High Magic Power + regenerating protective shield',
            },
            {
              name: 'Holy Crystal',
              slotType: 'core',
              category: 'Magic',
              reason: 'Late-game Magic Power amplifier',
            },
            {
              name: 'Winter Crown',
              slotType: 'defense',
              category: 'Defense',
              reason: 'Active freeze invulnerability vs dive burst',
            },
            {
              name: 'Immortality',
              slotType: 'defense',
              category: 'Defense',
              reason: 'Late-game revive safety net',
            },
          ]
        : [
            {
              name: 'Blade of Despair',
              slotType: 'core',
              category: 'Attack',
              reason: 'High late-game Physical damage closer',
            },
            {
              name: 'Rose Gold Meteor',
              slotType: 'defense',
              category: 'Attack',
              reason: 'Hybrid DEF + Lifeline shield + 50% MS vs counter-burst',
            },
            {
              name: 'Immortality',
              slotType: 'defense',
              category: 'Defense',
              reason: 'Late-game revive safety net',
            },
            {
              name: 'Winter Crown',
              slotType: 'defense',
              category: 'Defense',
              reason: 'Active freeze invulnerability vs burst combos',
            },
          ];
  for (const f of fallbackFillers) {
    if (items.length < 6) pushUnique(f);
  }

  const allyHealer = allyHeroes.find(
    (a) => a.id !== hero.id && a.tags.includes('Healer')
  );
  const playstyleNote = allyHealer
    ? `Paired with ${allyHealer.name}: consider Oracle / aggressive trades once ${items[1]?.name} finishes.`
    : threats.sustainHeroes.length >= 2
      ? `Rush ${items.find((i) => ['Dominance Ice', 'Glowing Wand', 'Sea Halberd'].includes(i.name))?.name ?? 'Anti-Heal'} by 6 mins before enemy sustain takes over.`
      : `Spike around ${items[1]?.name} + ${items[2]?.name} (approx. 6–8 mins) to control Turtle/Mid pressure.`;

  const rawFinalItems = items.slice(0, 6);
  const baseEmblemSet = useMagicBanePivot
    ? {
        emblemName: 'Mage Emblem',
        tier1Talent: 'Rupture (+5 Adaptive Pen)',
        tier2Talent: 'Bargain Hunter (-5% Item Cost)',
        tier3Talent: 'Lethal Ignition (3-Hit Burst Burn)',
        reason: `Auto-pivoted Magic Bane (team has ${allyPhysCount} Physical allies): maximizes Magic burst, S2 heal & turret Ult.`,
        riverMsBonus: 0,
        clashPowerBonus: 10,
      }
    : buildEmblemTalentSet(hero, lane, threats, heroProfile, archInfo.archetype);
  let emblemSet: EmblemTalentSet =
    archInfo.archetype === 'tank' && lane !== 'Roam' && baseEmblemSet.emblemName !== 'Common Emblem'
      ? {
          emblemName: 'Tank Emblem',
          tier1Talent: 'Vitality (+225 Max HP)',
          tier2Talent:
            lane === 'Jungle'
              ? 'Seasoned Hunter (+15% Turtle/Lord Dmg)'
              : 'Tenacity (+15 Hybrid DEF <50% HP)',
          tier3Talent:
            lane === 'EXP'
              ? 'Brave Smite (5% Max HP Heal on Skill)'
              : 'Concussive Blast (8% Max HP AoE Brawl)',
          reason: `Full Tank archetype: maximizes HP/Hybrid DEF frontline durability (${archInfo.label}).`,
          jungleClearDeltaSec: lane === 'Jungle' ? -6 : undefined,
          riverMsBonus: 0,
          clashPowerBonus: 11,
        }
      : archInfo.archetype === 'damage' && lane === 'EXP' && !useMagicBanePivot
        ? {
            emblemName: 'Assassin Emblem',
            tier1Talent: 'Rupture (+5 Adaptive Pen)',
            tier2Talent: 'Master Assassin (+7% 1v1 Dmg)',
            tier3Talent: WAR_CRY_CORE_HEROES.has(hero.id)
              ? 'War Cry (+8% All Dmg after 3 Hits)'
              : 'Lethal Ignition (3-Hit Burst Burn)',
            reason: `Full Damage archetype: maximizes penetration & backline 1-shot burst (${archInfo.label}).`,
            riverMsBonus: 0,
            clashPowerBonus: 10,
          }
        : baseEmblemSet;

  // Rotation Tempo Emblem Adaptation: if enemy Mid+Roam+Jungle out-rotates us, Mid/Roam upgrades T2 -> Wilderness Blessing
  if (
    rotationTempo?.status === 'slower' &&
    (lane === 'Mid' || lane === 'Roam') &&
    !emblemSet.tier2Talent.startsWith('Wilderness') &&
    !emblemSet.tier2Talent.startsWith('Pull Yourself Together') &&
    !emblemSet.tier2Talent.startsWith('Tenacity')
  ) {
    emblemSet = {
      ...emblemSet,
      tier2Talent: 'Wilderness Blessing (+10% River/Jungle MS)',
      reason: `${emblemSet.reason} Rotation swap: Wilderness Blessing closes the ${Math.abs(rotationTempo.deltaMs)} MS river tempo gap.`,
      riverMsBonus: 26,
    };
  }

  // Scenario-Focus Emblem Pivot (Behind -> Bargain Hunter / Tenacity; Split -> Master Assassin)
  if (scenarioFocus === 'behind_defend' && lane !== 'Jungle') {
    if (emblemSet.tier2Talent.startsWith('Master Assassin') || emblemSet.tier2Talent.startsWith('Weapons Master')) {
      emblemSet = {
        ...emblemSet,
        tier2Talent:
          archInfo.archetype === 'damage'
            ? 'Bargain Hunter (-5% Item Cost)'
            : 'Tenacity (+15 Hybrid DEF <50% HP)',
        reason: `${emblemSet.reason} Behind-state swap: stabilizes economy & survivability while defending high-ground.`,
      };
    }
  } else if (scenarioFocus === 'split_duel' && (lane === 'EXP' || lane === 'Gold') && archInfo.archetype !== 'tank') {
    emblemSet = {
      ...emblemSet,
      tier2Talent: 'Master Assassin (+7% 1v1 Dmg)',
      reason: `${emblemSet.reason} 1-3-1 Split focus: Master Assassin maximizes isolated 1v1 side-lane kill threat.`,
    };
  }

  // Enforce MLBB 40% (45% w/ Enchanted Talisman) CDR Cap Guard + Annotate Exact Estimated Build Minutes!
  const { items: cdrSafeItems, cdrSummary } = enforceCdrCap(rawFinalItems, emblemSet.emblemName, hero);
  const finalItems = annotateItemBuildTimings(cdrSafeItems, lane, scenarioFocus);

  const baseRushes = chooseEarlyComponentRushes(hero, lane, threats, finalItems);
  const earlyComponentRushes =
    directLaneInfo.earlyRush &&
    !baseRushes.some((r) => r.itemName === directLaneInfo.earlyRush!.itemName)
      ? [directLaneInfo.earlyRush, ...baseRushes].slice(0, 3)
      : baseRushes;

  const lateGameSwapChain = buildLateGameSwapChain(hero, archInfo.archetype);
  const proTechTip = buildProTechTip({
    hero,
    lane,
    archetype: archInfo.archetype,
    allyHeroes,
    enemyHeroes,
    threats,
  });
  const damageMixAdaptation = analyzeDamageMixAdaptation(hero, allyHeroes);
  const spikeTimeline = buildSpikeTimeline(hero, lane, finalItems, earlyComponentRushes);
  const situationalSwap = buildSituationalSwap(
    hero,
    finalItems,
    enemyHeroes,
    threats,
    archInfo.archetype
  );
  const structuredEmblemLabel = `${emblemSet.emblemName} · ${emblemSet.tier1Talent.split(' (')[0]} + ${emblemSet.tier2Talent.split(' (')[0]} + ${emblemSet.tier3Talent.split(' (')[0]}`;

  // Ensure Jungle battleSpell matches retributionBlessing 100% (single source of truth)
  const finalBattleSpell = retributionBlessing ? retributionBlessing.name : spell;
  const finalBattleSpellReason = retributionBlessing ? retributionBlessing.reason : spellReason;

  const thunderBeltSkipNote =
    !thunderBeltCheck.viable &&
    (THUNDER_BELT_HEROES.has(hero.id) || heroProfile?.coreItems.includes('Thunder Belt'))
      ? ` ${thunderBeltCheck.reason}`
      : '';

  const timingSkipSummary = timingSkipNotes.length > 0 ? ` ${timingSkipNotes[0]}` : '';
  const enhancedPlaystyleNote = useMagicBanePivot
    ? `Locked Magic Bane build (your team has ${allyPhysCount} Physical heroes) — forces mixed damage so enemies cannot stack pure armor.`
    : scenarioFocus === 'behind_defend'
      ? `Locked Behind/Defend build: dropped snowball/stacking traps (Sky Piercer / Thunder Belt) for instant survival.${thunderBeltSkipNote}${timingSkipSummary}`
      : `${playstyleNote}${allyHasArmorShred && hero.damageType === 'Physical' ? ' Ally armor shred active — raw Physical ATK/Crit spikes harder.' : ''}${thunderBeltSkipNote}${timingSkipSummary}`;

  return {
    hero,
    side,
    lane,
    isUserHero,
    buildArchetype: archInfo.archetype,
    buildArchetypeLabel: archInfo.label,
    buildArchetypeReason: archInfo.reason,
    supportsFlexArchetype: archInfo.supportsFlex,
    battleSpell: finalBattleSpell,
    battleSpellReason: finalBattleSpellReason,
    roamBlessing,
    retributionBlessing,
    directLaneMatchup: directLaneInfo.summary,
    rotationTempo,
    scalingTempoTag,
    cdrSummary,
    proTechTip,
    damageMixAdaptation,
    spikeTimeline,
    situationalSwap,
    lateGameSwapChain,
    scenarioFocusApplied: scenarioFocus,
    emblem: structuredEmblemLabel,
    emblemSet,
    earlyComponentRushes,
    items: finalItems,
    playstyleNote: enhancedPlaystyleNote,
  };
}

/**
 * Generates full team build plans for Blue & Red AND analyzes the COMBINATION
 * of Enemy + Ally + User builds for macro item synergy & counter-itemization timing.
 */
export function generateCombinedBuildAnalysis(params: {
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  heroMap: Map<string, Hero>;
  userSide: TeamSide;
  userSlotIndex: number | null;
  archetypeOverrides?: Record<string, BuildArchetypeOverride>;
  scenarioFocus?: AiBuildScenarioFocus;
}): {
  blueBuilds: HeroBuildPlan[];
  redBuilds: HeroBuildPlan[];
  combinationInsights: TeamCombinationBuildInsight[];
} {
  const {
    blueSlots,
    redSlots,
    heroMap,
    userSide,
    userSlotIndex,
    archetypeOverrides,
    scenarioFocus = 'balanced',
  } = params;

  const blueDrafted = blueSlots
    .map((s) => ({ slot: s, hero: s.heroId ? heroMap.get(s.heroId) ?? null : null }))
    .filter((x): x is { slot: DraftSlot; hero: Hero } => x.hero !== null);
  const redDrafted = redSlots
    .map((s) => ({ slot: s, hero: s.heroId ? heroMap.get(s.heroId) ?? null : null }))
    .filter((x): x is { slot: DraftSlot; hero: Hero } => x.hero !== null);

  const blueHeroes = blueDrafted.map((d) => d.hero);
  const redHeroes = redDrafted.map((d) => d.hero);

  const blueBuilds = blueDrafted.map((d) =>
    buildHeroPlan({
      hero: d.hero,
      side: 'blue',
      lane: d.slot.lane,
      enemyHeroes: redHeroes,
      allyHeroes: blueHeroes,
      isUserHero: userSide === 'blue' && userSlotIndex === d.slot.slotIndex,
      archetypeOverride: archetypeOverrides?.[`blue-${d.hero.id}`],
      directEnemyHero: redDrafted.find((e) => e.slot.lane === d.slot.lane)?.hero ?? null,
      scenarioFocus,
    })
  );

  const redBuilds = redDrafted.map((d) =>
    buildHeroPlan({
      hero: d.hero,
      side: 'red',
      lane: d.slot.lane,
      enemyHeroes: blueHeroes,
      allyHeroes: redHeroes,
      isUserHero: userSide === 'red' && userSlotIndex === d.slot.slotIndex,
      archetypeOverride: archetypeOverrides?.[`red-${d.hero.id}`],
      directEnemyHero: blueDrafted.find((e) => e.slot.lane === d.slot.lane)?.hero ?? null,
      scenarioFocus,
    })
  );

  const combinationInsights: TeamCombinationBuildInsight[] = [];
  const allyBuilds = userSide === 'blue' ? blueBuilds : redBuilds;
  const enemyBuilds = userSide === 'blue' ? redBuilds : blueBuilds;
  const allyHeroes = userSide === 'blue' ? blueHeroes : redHeroes;
  const enemyHeroes = userSide === 'blue' ? redHeroes : blueHeroes;

  if (allyBuilds.length > 0 && enemyBuilds.length > 0) {
    const enemyThreats = analyzeEnemyThreats(enemyHeroes);
    const antiHealCarriers = allyBuilds.filter((b) =>
      b.items.some((i) =>
        ['Dominance Ice', 'Glowing Wand', 'Sea Halberd'].includes(i.name)
      )
    );

    if (enemyThreats.sustainHeroes.length >= 1) {
      combinationInsights.push({
        id: 'combo-antiheal',
        side: 'ally',
        severity: antiHealCarriers.length >= 1 ? 'good' : 'warning',
        title: `Team Anti-Heal Coordination (${antiHealCarriers.length} carriers)`,
        detail: `Enemy has ${enemyThreats.sustainHeroes
          .map((h) => h.name)
          .join(', ')}. Assign ${antiHealCarriers
          .slice(0, 2)
          .map((b) => `${b.hero.name} (${b.items.find((i) => ['Dominance Ice', 'Glowing Wand', 'Sea Halberd'].includes(i.name))?.name})`)
          .join(' & ')} to rush Anti-Heal by 5–6 mins so your other carries keep full damage scaling.`,
      });
    }

    const allyPhys = allyHeroes.filter((h) => h.damageType === 'Physical').length;
    const allyMagic = allyHeroes.filter((h) => h.damageType === 'Magic').length;
    if (allyPhys >= 3) {
      combinationInsights.push({
        id: 'combo-enemy-armor',
        side: 'combined',
        severity: 'warning',
        title: 'Enemy Armor-Stacking Alert (3+ Physical Allies)',
        detail: `Expect enemy frontline (${enemyThreats.tankyHeroes
          .slice(0, 2)
          .map((h) => h.name)
          .join(', ') || 'Roam/EXP'}) to rush Chastise Pauldron + Antique Cuirass + Blade Armor. Your Gold/Jungle carries MUST build Malefic Roar / Malefic Gun by 3rd item.`,
      });
    } else if (allyMagic >= 3) {
      combinationInsights.push({
        id: 'combo-enemy-mr',
        side: 'combined',
        severity: 'warning',
        title: 'Enemy Magic-DEF Alert (3+ Magic Allies)',
        detail: `Enemy team will stack Athena’s Shield & Radiant Armor early. Build Divine Glaive 3rd item on your primary Mage/Magic Carry to prevent mid-game damage drop-off.`,
      });
    } else {
      combinationInsights.push({
        id: 'combo-balanced-dmg',
        side: 'ally',
        severity: 'good',
        title: 'Balanced Hybrid Threat — Forces Split Enemy Defense',
        detail: `Your team mixes Physical and Magic threats cleanly, forcing enemy tanks to split gold between Armor and Magic DEF — leaving them vulnerable to your 2-item spike.`,
      });
    }

    // Predict enemy defensive actives against user/allies
    const enemyActives = enemyBuilds
      .map((b) => ({
        hero: b.hero.name,
        active: b.items.find((i) =>
          ['Wind of Nature', 'Winter Crown', 'Immortality'].includes(i.name)
        )?.name,
      }))
      .filter((x) => Boolean(x.active));

    if (enemyActives.length > 0) {
      combinationInsights.push({
        id: 'combo-enemy-actives',
        side: 'enemy',
        severity: 'action',
        title: 'Predicted Enemy Counter-Actives To Track',
        detail: `Expect ${enemyActives
          .slice(0, 3)
          .map((x) => `${x.hero} → ${x.active}`)
          .join(' | ')}. Bait defensive actives with poke/skirmishes before committing your main teamfight ultimates.`,
      });
    }
  }

  return { blueBuilds, redBuilds, combinationInsights };
}

export interface HeroScenarioBuildPreset {
  id: 'standard' | 'defensive' | 'anti_tank';
  buildName: string;
  tag: string;
  accent: string;
  whenToUse: string;
  items: { name: string; category: string; reason: string }[];
  backupItems: { name: string; swapNote: string }[];
  emblem: {
    name: string;
    tier1: string;
    tier2: string;
    tier3: string;
  };
  spell: {
    name: string;
    reason: string;
    altSpell?: string;
  };
}

const WEAKNESS_FINDER_KITS = new Set([
  'silvanna', 'badang', 'minsitthar', 'edith', 'gatotkaca', 'belerick', 'thamuz',
  'freya', 'argus', 'sun', 'moskov', 'claude', 'karrie', 'melissa', 'wanwan',
  'miya', 'hanabi', 'natan', 'popol_and_kupa', 'layla', 'irithel', 'bruno',
  'kimmy', 'zhask', 'aulus', 'masha', 'zilong', 'roger', 'obsidia', 'beatrix',
]);

const PETRIFY_COMBO_KITS = new Set([
  'silvanna', 'yu_zhong', 'kadita', 'benedetta', 'guinevere', 'arlott', 'kalea',
  'badang', 'lapu_lapu', 'khaleed', 'dyrroth',
]);

const VENGEANCE_FRONTLINERS = new Set([
  'silvanna', 'gatotkaca', 'belerick', 'hylos', 'uranus', 'gloo', 'edith',
  'fredrinn', 'barats', 'terizla', 'thamuz', 'ruby', 'phoveus', 'minotaur',
  'tigreal', 'atlas', 'khufra', 'esmeralda', 'alice', 'lukas', 'yu_zhong',
  'lapu_lapu', 'hilda', 'masha', 'baxia', 'carmilla', 'akai', 'grock', 'badang',
]);

const IMPURE_RAGE_KITS = new Set([
  'dori', 'zhuxin', 'cecilion', 'vexana', 'yve', 'lylia', 'xavier', 'gord',
  'valir', 'novaria', 'pharsa', 'zetian', 'change', 'lunox', 'luo_yi', 'aurora',
  'vale', 'alice', 'uranus', 'gloo', 'baxia', 'hylos', 'kagura', 'odette', 'harith',
]);

const INSPIRE_ASPD_KITS = new Set([
  'miya', 'moskov', 'melissa', 'wanwan', 'hanabi', 'natan', 'irithel',
  'freya', 'argus', 'sun', 'zilong', 'karrie', 'popol_and_kupa', 'silvanna',
]);

const PYT_SETTER_KITS = new Set([
  'tigreal', 'atlas', 'minotaur', 'khufra', 'kalea', 'kaja', 'franco', 'ruby',
  'chou', 'lolita', 'carmilla', 'terizla', 'arlott', 'marcel', 'chip', 'faramis',
  'diggie', 'mathilda', 'silvanna', 'edith', 'gatotkaca', 'belerick',
]);

const TEMPORAL_REIGN_KITS = new Set([
  'joy', 'lancelot', 'hayabusa', 'ling', 'suyou', 'benedetta', 'julian',
  'gusion', 'paquito', 'chou', 'arlott', 'nolan', 'fanny', 'harith', 'hirara',
]);

function resolveScenarioEmblemAndSpell(params: {
  hero: Hero;
  lane: Lane;
  scenarioId: 'standard' | 'defensive' | 'anti_tank';
  isTankOrSupport: boolean;
  isMagicDamage: boolean;
  baseEmblem: { name: string; tier1: string; tier2: string; tier3: string };
  baseSpell: string;
  baseSpellReason: string;
}): {
  emblem: { name: string; tier1: string; tier2: string; tier3: string };
  spell: { name: string; reason: string; altSpell?: string };
} {
  const { hero, lane, scenarioId, isTankOrSupport, isMagicDamage, baseEmblem, baseSpell, baseSpellReason } = params;
  const id = hero.id;
  const isJungle = lane === 'Jungle';
  const usesWeakness = WEAKNESS_FINDER_KITS.has(id);
  const usesPetrify = PETRIFY_COMBO_KITS.has(id);
  const usesVengeance = VENGEANCE_FRONTLINERS.has(id);
  const usesImpure = IMPURE_RAGE_KITS.has(id);
  const usesInspire = INSPIRE_ASPD_KITS.has(id);
  const usesPyt = PYT_SETTER_KITS.has(id);
  const usesTemporal = TEMPORAL_REIGN_KITS.has(id);

  // Special hero signature: Silvanna Tank / Roam / Cage Specialist -> Weakness Finder on S2 multi-hits!
  if (id === 'silvanna') {
    if (scenarioId === 'standard') {
      return {
        emblem: {
          name: isTankOrSupport ? 'Tank Emblem' : 'Mage Emblem',
          tier1: isTankOrSupport ? 'Agility (+4% Movement Speed)' : 'Rupture (+5 Adaptive Pen)',
          tier2: isTankOrSupport ? 'Pull Yourself Together (-15% Spell/Active CD)' : 'Bargain Hunter (-5% Item Cost)',
          tier3: isTankOrSupport
            ? 'Weakness Finder (-50% MS & -30% ASPD on S2 multi-hits)'
            : 'Lethal Ignition (3-Hit Burst Burn)',
        },
        spell: {
          name: isJungle ? 'Flame Retribution' : 'Petrify',
          reason: isJungle
            ? 'Steals Adaptive ATK while trapping carries in Imperial Justice'
            : 'Locks target inside Ult cage so full S2 Spiral Strangling lands uninterrupted',
          altSpell: 'Flicker (extended Ult engage)',
        },
      };
    }
    if (scenarioId === 'defensive') {
      return {
        emblem: {
          name: 'Tank Emblem',
          tier1: 'Firmness (+6 Hybrid DEF)',
          tier2: 'Tenacity (+15 Hybrid DEF below 50% HP)',
          tier3: 'Weakness Finder (-50% MS & -30% ASPD on S2 multi-hits)',
        },
        spell: {
          name: isJungle ? 'Ice Retribution' : 'Vengeance',
          reason: isJungle
            ? 'Steals MS to stick onto mobile divers & survive counter-burst'
            : 'Reflects 35% Crit/Burst DPS while S2 + Weakness Finder cripples enemies inside Ult',
          altSpell: 'Purify (vs heavy CC chains)',
        },
      };
    }
    return {
      emblem: {
        name: isTankOrSupport ? 'Tank Emblem' : 'Mage Emblem',
        tier1: 'Rupture (+5 Adaptive Pen)',
        tier2: 'Pull Yourself Together (-15% Spell & Active CD)',
        tier3: 'Weakness Finder (-50% MS & -30% ASPD on S2 multi-hits)',
      },
      spell: {
        name: isJungle ? 'Bloody Retribution' : 'Purify',
        reason: isJungle
          ? 'HP-steal sustain while shredding tanky frontlines inside Imperial Justice'
          : 'Prevents CC from interrupting S2 Spiral Strangling channel during long tank brawls',
        altSpell: 'Vengeance',
      },
    };
  }

  // Scenario #1: Standard / Natural Powerspike
  if (scenarioId === 'standard') {
    if (isJungle) {
      return {
        emblem: {
          ...baseEmblem,
          tier2: 'Seasoned Hunter (+15% Jungle/Turtle/Lord Dmg)',
          tier3: usesTemporal
            ? 'Temporal Reign (Faster Skill Resets After Ult)'
            : usesWeakness && hero.roles.includes('Marksman')
              ? 'Weakness Finder (-50% MS & -30% ASPD)'
              : baseEmblem.tier3,
        },
        spell: {
          name: hero.roles[0] === 'Tank' ? 'Bloody Retribution' : 'Flame Retribution',
          reason:
            hero.roles[0] === 'Tank'
              ? 'S43 Stacking Max HP Blessing + HP-steal for uncontested Turtle/Lord secures'
              : 'S43 Stacking Adaptive ATK Blessing + ATK steal for early snowball duels',
          altSpell: 'Ice Retribution (vs mobile kite comps)',
        },
      };
    }
    if (usesPetrify && !isTankOrSupport) {
      return {
        emblem: baseEmblem,
        spell: {
          name: 'Petrify',
          reason: 'Guarantees full combo burst & cancels enemy escape dashes in 1v1/river fights',
          altSpell: 'Flicker',
        },
      };
    }
    return {
      emblem: baseEmblem,
      spell: {
        name: baseSpell,
        reason: baseSpellReason,
      },
    };
  }

  // Scenario #2: Defensive / Anti-Burst / Anti-Physical & Crit Wall
  if (scenarioId === 'defensive') {
    if (isJungle) {
      return {
        emblem: {
          name: hero.roles[0] === 'Tank' ? 'Tank Emblem' : baseEmblem.name,
          tier1: 'Firmness (+6 Hybrid DEF)',
          tier2: 'Tenacity (+15 Hybrid DEF below 50% HP)',
          tier3: usesWeakness
            ? 'Weakness Finder (-50% MS & -30% ASPD vs divers)'
            : 'Quantum Charge (HP Heal + 30% MS Kite)',
        },
        spell: {
          name: 'Ice Retribution',
          reason: 'Steals Movement Speed to kite dive combos & safely disengage after burst',
          altSpell: 'Bloody Retribution (extra HP buffer)',
        },
      };
    }
    if (isTankOrSupport) {
      return {
        emblem: {
          name: 'Tank Emblem',
          tier1: 'Firmness (+6 Hybrid DEF)',
          tier2: 'Tenacity (+15 Hybrid DEF below 50% HP)',
          tier3: usesWeakness
            ? 'Weakness Finder (-50% MS & -30% ASPD vs Crit/Marksmen)'
            : 'Brave Smite (+5% Max HP Heal on Skill Dmg)',
        },
        spell: {
          name: usesVengeance ? 'Vengeance' : 'Flicker',
          reason: usesVengeance
            ? 'Reflects 35% of Physical/Crit DPS back onto enemy Marksmen & Assassins'
            : 'Instant peel/re-engage timing against high-speed physical dive',
          altSpell: usesVengeance ? 'Flicker' : 'Revitalize',
        },
      };
    }
    // Carry / Mage / Assassin / Fighter vs Dive & Chain CC
    const useVengFighter = usesVengeance && hero.roles.includes('Fighter');
    return {
      emblem: {
        name: baseEmblem.name,
        tier1: 'Agility (+4% Movement Speed)',
        tier2: usesPyt
          ? 'Pull Yourself Together (-15% Spell & Winter Crown/WoN CD)'
          : 'Tenacity (+15 Hybrid DEF below 50% HP)',
        tier3: usesWeakness
          ? 'Weakness Finder (-50% MS & -30% ASPD to kite divers)'
          : 'Quantum Charge (HP Heal + 30% MS Kite)',
      },
      spell: {
        name: useVengFighter ? 'Vengeance' : 'Purify',
        reason: useVengFighter
          ? 'Turns enemy dive burst into reflected damage while surviving CC focus'
          : 'Instant CC cleanse + 1.2s immunity vs Tigreal/Arlott/Kadita/Hayabusa dive',
        altSpell: isMagicDamage ? 'Flicker / Sprint' : 'Flicker / Aegis',
      },
    };
  }

  // Scenario #3: Tank-Shredder & Anti-Heal / Anti-Magic Burst & Sustain
  if (isJungle) {
    return {
      emblem: {
        name: baseEmblem.name,
        tier1: 'Rupture (+5 Adaptive Pen)',
        tier2: 'Seasoned Hunter (+15% Objective Clear)',
        tier3: usesWeakness
          ? 'Weakness Finder (-50% MS & -30% ASPD on frontliners)'
          : usesImpure
            ? 'Impure Rage (+4% Max HP Skill Burn vs tanks)'
            : 'Brave Smite (+5% Max HP Heal in extended brawls)',
      },
      spell: {
        name: 'Bloody Retribution',
        reason: 'Drains %Max HP from tanky frontliners (Uranus/Fredrinn/Hylos) & wins long brawls',
        altSpell: 'Flame Retribution',
      },
    };
  }
  if (isTankOrSupport) {
    return {
      emblem: {
        name: hero.roles.includes('Support') ? 'Support Emblem' : 'Tank Emblem',
        tier1: 'Agility (+4% Movement Speed)',
        tier2: usesPyt ? 'Pull Yourself Together (-15% Spell & Active CD)' : 'Tenacity (+15 Hybrid DEF <50% HP)',
        tier3: usesImpure
          ? 'Impure Rage (+4% Max HP Skill Burn)'
          : usesWeakness
            ? 'Weakness Finder (-50% MS & -30% ASPD)'
            : 'Focusing Mark (+6% Team Dmg on Marked Targets)',
      },
      spell: {
        name: hero.roles.includes('Support') || id === 'hylos' || id === 'uranus' || id === 'belerick'
          ? 'Revitalize'
          : 'Flicker',
        reason:
          hero.roles.includes('Support') || id === 'hylos' || id === 'uranus' || id === 'belerick'
            ? 'Out-sustains Magic poke & Estes/Floryn teamfight attrition in river clashes'
            : 'Closes the gap past frontliners onto backline Mages & Healers',
        altSpell: 'Purify (vs heavy Magic CC)',
      },
    };
  }
  // Carry / Mage / Fighter vs Tank Wall & Heavy Heal
  return {
    emblem: {
      name: baseEmblem.name,
      tier1: 'Rupture (+5 Adaptive Pen)',
      tier2: 'Weapon Master (+5% Bonus ATK/Magic Power)',
      tier3: usesImpure
        ? 'Impure Rage (+4% Max HP Skill Burn vs high-HP tanks)'
        : usesWeakness
          ? 'Weakness Finder (-50% MS & -30% ASPD to kite tank walls)'
          : usesTemporal
            ? 'Temporal Reign (Rapid skill cycles in long tank fights)'
            : 'Brave Smite (+5% Max HP Heal for extended front-to-back)',
    },
    spell: {
      name: usesInspire && !isMagicDamage ? 'Inspire' : isMagicDamage ? 'Sprint' : 'Flicker',
      reason:
        usesInspire && !isMagicDamage
          ? 'Ignores Armor & accelerates DHS/Malefic Roar tank shred through heavy heals'
          : isMagicDamage
            ? 'Slow-immunity kite around tank walls (Hylos/Fredrinn/Uranus) for nonstop DPS'
            : 'Reposition past frontline tanks to finish healers & backline carries',
      altSpell: usesInspire ? 'Flicker / Purify' : 'Purify',
    },
  };
}

/**
 * Generates Top 3 Named Scenario Builds (Full 6-Item Build + 2 Distinct Backup Swap Slots +
 * Creative Scenario-Specific Full Emblem & Battle Spell) for ANY of the 134 Season 43 heroes.
 */
export function generateHeroThreeScenarioBuilds(
  hero: Hero,
  lane: Lane,
  allHeroes: Hero[]
): HeroScenarioBuildPreset[] {
  const byId = new Map(allHeroes.map((h) => [h.id, h]));
  const pickHeroes = (ids: string[]) =>
    ids
      .map((id) => byId.get(id))
      .filter((h): h is Hero => h !== undefined && h.id !== hero.id);

  const isTankOrSupport =
    lane === 'Roam' ||
    hero.roles[0] === 'Tank' ||
    hero.roles[0] === 'Support';
  const isMagicDamage = hero.damageType === 'Magic';
  const isMarksman = hero.roles.includes('Marksman');

  const scenarios = isTankOrSupport
    ? [
        {
          id: 'standard' as const,
          buildName: 'Balanced Frontline Engage',
          tag: 'Scenario #1 · Standard',
          accent: '#00E5FF',
          whenToUse: 'Mixed Physical & Magic enemies — standard 5v5 teamfight, objective control & peel.',
          enemies: pickHeroes(['lukas', 'suyou', 'zhuxin', 'granger', 'minotaur']),
          allies: pickHeroes(['joy', 'dori', 'claude', 'ruby']),
          focus: 'balanced' as const,
          fallbackBackups: [
            { name: 'Immortality', swapNote: 'Late-game revive swap for final Lord fights' },
            { name: 'Winter Crown', swapNote: 'Swap while Immortality is on 210s CD' },
            { name: 'Guardian Helmet', swapNote: 'Out-of-combat HP regen vs long poke sieges' },
            { name: 'Dominance Ice', swapNote: 'Swap in if enemy builds heavy lifesteal/heals' },
          ],
        },
        {
          id: 'defensive' as const,
          buildName: 'Anti-Physical & Crit Wall',
          tag: 'Scenario #2 · vs Phys/Crit',
          accent: '#F5B700',
          whenToUse: 'Enemy stacks Attack-Speed Marksmen, Crit carries, or Physical Assassin divers.',
          enemies: pickHeroes(['freya', 'lancelot', 'claude', 'moskov', 'chou']),
          allies: pickHeroes(['zhuxin', 'dori', 'karrie', 'lukas']),
          focus: 'behind_defend' as const,
          fallbackBackups: [
            { name: 'Blade Armor', swapNote: 'Reflects Crit & Attack-Speed Marksman DPS' },
            { name: 'Antique Cuirass', swapNote: 'Cuts Physical skill-burst from Assassins/Fighters' },
            { name: 'Immortality', swapNote: 'Late-game second life in 5v5 engages' },
            { name: 'Winter Crown', swapNote: 'Swap while Immortality is on cooldown' },
          ],
        },
        {
          id: 'anti_tank' as const,
          buildName: 'Anti-Magic Burst & Anti-Heal',
          tag: 'Scenario #3 · vs Magic/Heal',
          accent: '#A78BFA',
          whenToUse: 'Enemy drafts heavy Magic burst mages, Magic junglers, or Estes/Floryn heal comps.',
          enemies: pickHeroes(['esmeralda', 'joy', 'zhuxin', 'harith', 'estes']),
          allies: pickHeroes(['freya', 'claude', 'ruby', 'dori']),
          focus: 'teamfight_objective' as const,
          fallbackBackups: [
            { name: "Athena's Shield", swapNote: 'Blocks 25% Magic burst combos on engage' },
            { name: 'Radiant Armor', swapNote: 'Shuts down continuous Magic DPS (Joy/Zhuxin/Harith)' },
            { name: 'Oracle', swapNote: 'Boosts self-heals & shields by +30%' },
            { name: 'Immortality', swapNote: 'Late-game revive insurance at Lord pit' },
          ],
        },
      ]
    : [
        {
          id: 'standard' as const,
          buildName: lane === 'Jungle' ? 'S43 Snowball Carry Jungle' : 'Standard Snowball & Tempo',
          tag: 'Scenario #1 · Standard',
          accent: '#00E5FF',
          whenToUse: 'Balanced enemy comp — maximize your natural 2–3 item powerspike & skirmish carry.',
          enemies: pickHeroes(['lukas', 'suyou', 'zhuxin', 'granger', 'minotaur']),
          allies: pickHeroes(['tigreal', 'mathilda', 'ruby', 'dori']),
          focus: 'balanced' as const,
          fallbackBackups: isMagicDamage
            ? [
                { name: 'Winter Crown', swapNote: '2s stasis dodge vs sudden dive/ult combos' },
                { name: 'Immortality', swapNote: 'Late-game revive swap for 15m+ Lord fights' },
                { name: 'Blood Wings', swapNote: 'Huge Magic Power + regenerating shield' },
                { name: 'Divine Glaive', swapNote: 'Swap in once enemies stack Magic DEF' },
              ]
            : [
                { name: 'Immortality', swapNote: 'Late-game revive swap for final Lord fights' },
                { name: isMarksman ? 'Wind of Nature' : 'Rose Gold Meteor', swapNote: isMarksman ? '2s Physical immunity vs Assassin dive' : 'Lifeline shield + Magic DEF vs burst' },
                { name: 'Winter Crown', swapNote: 'Swap while Immortality is on 210s CD' },
                { name: 'Malefic Roar', swapNote: 'Swap in if enemy tanks stack Armor late' },
              ],
        },
        {
          id: 'defensive' as const,
          buildName: 'Anti-Burst & Dive Survival',
          tag: 'Scenario #2 · vs Dive/CC',
          accent: '#FF2A5F',
          whenToUse: 'Enemy locks heavy backline Assassins, chain CC, or instant Magic/Physical one-shot dive.',
          enemies: pickHeroes(['arlott', 'joy', 'kadita', 'hayabusa', 'tigreal']),
          allies: pickHeroes(['minotaur', 'mathilda', 'ruby', 'zhuxin']),
          focus: 'behind_defend' as const,
          fallbackBackups: isMagicDamage
            ? [
                { name: 'Immortality', swapNote: 'Revive swap after burning Winter Crown' },
                { name: 'Winter Crown', swapNote: 'Freeze through Kadita/Hayabusa/Joy burst' },
                { name: "Athena's Shield", swapNote: 'Emergency anti-Magic one-shot shield' },
                { name: 'Blood Wings', swapNote: 'Extra HP shield + MS kite against divers' },
              ]
            : [
                { name: isMarksman ? 'Wind of Nature' : "Queen's Wings", swapNote: isMarksman ? '2s Physical immunity vs Hayabusa/Arlott' : 'Damage reduction + spell vamp at low HP' },
                { name: 'Rose Gold Meteor', swapNote: 'Anti-burst Lifeline shield + Magic DEF' },
                { name: 'Immortality', swapNote: 'Late-game revive swap at Lord pit' },
                { name: 'Winter Crown', swapNote: 'Quick active swap when Immortality pops' },
              ],
        },
        {
          id: 'anti_tank' as const,
          buildName: 'Tank-Shredder & Anti-Heal',
          tag: 'Scenario #3 · vs Tanks/Heal',
          accent: '#10B981',
          whenToUse: 'Enemy stacks 2–3 high-HP frontliners, heavy shields, or Estes/Floryn/Uranus sustain.',
          enemies: pickHeroes(['uranus', 'fredrinn', 'estes', 'hylos', 'gatotkaca']),
          allies: pickHeroes(['tigreal', 'mathilda', 'dori', 'lukas']),
          focus: 'teamfight_objective' as const,
          fallbackBackups: isMagicDamage
            ? [
                { name: 'Divine Glaive', swapNote: 'Mandatory %Magic PEN vs Radiant/Athena tanks' },
                { name: 'Wishing Lantern', swapNote: 'Melts high-HP frontliners with %HP Magic dmg' },
                { name: 'Glowing Wand', swapNote: 'Applies 50% Anti-Heal burn across tank clusters' },
                { name: 'Winter Crown', swapNote: 'Late-game survival active in extended fights' },
              ]
            : [
                { name: 'Malefic Roar', swapNote: 'Mandatory %Phys PEN vs Blade Armor / Cuirass' },
                { name: 'Sea Halberd', swapNote: '50% Anti-Heal + +8% bonus dmg vs higher-HP tanks' },
                { name: 'Demon Hunter Sword', swapNote: '%Current-HP shred vs Hylos/Fredrinn/Uranus' },
                { name: 'Immortality', swapNote: 'Late-game revive insurance for long teamfights' },
              ],
        },
      ];

  return scenarios.map((sc) => {
    const plan = buildHeroPlan({
      hero,
      side: 'blue',
      lane,
      enemyHeroes: sc.enemies,
      allyHeroes: sc.allies,
      isUserHero: true,
      scenarioFocus: sc.focus,
    });

    const coreItems = plan.items.slice(0, 6).map((it) => ({
      name: it.name,
      category: it.category,
      reason: it.reason,
    }));
    const coreNameSet = new Set(coreItems.map((i) => i.name.toLowerCase()));

    const backupItems: { name: string; swapNote: string }[] = [];
    if (plan.situationalSwap?.swapIn) {
      const cleanName = plan.situationalSwap.swapIn.trim();
      if (!coreNameSet.has(cleanName.toLowerCase())) {
        backupItems.push({
          name: cleanName,
          swapNote: `Swap out ${plan.situationalSwap.swapOut} ${plan.situationalSwap.ifThreat}`,
        });
      }
    }
    const universalBackups = [
      { name: 'Winter Crown', swapNote: '2s stasis active swap while Immortality is on CD' },
      { name: 'Immortality', swapNote: 'Late-game revive insurance for Lord pit fights' },
      { name: 'Guardian Helmet', swapNote: 'High HP + out-of-combat regen vs poke sieges' },
      { name: 'Brute Force Breastplate', swapNote: 'Extra MS, resilience & hybrid stats in long fights' },
      { name: 'Oracle', swapNote: 'Boosts shields & regen effects by +30%' },
    ];
    for (const fb of [...sc.fallbackBackups, ...universalBackups]) {
      if (backupItems.length >= 2) break;
      if (!coreNameSet.has(fb.name.toLowerCase()) && !backupItems.some((b) => b.name.toLowerCase() === fb.name.toLowerCase())) {
        backupItems.push(fb);
      }
    }

    const embSet = plan.emblemSet;
    const baseEmblem = {
      name: embSet?.emblemName || plan.emblem || 'Custom Emblem',
      tier1: embSet?.tier1Talent || 'Agility (+4% Movement Speed)',
      tier2: embSet?.tier2Talent || 'Bargain Hunter (-5% Item Cost)',
      tier3: embSet?.tier3Talent || 'Lethal Ignition (3-Hit Burst Burn)',
    };
    const resolved = resolveScenarioEmblemAndSpell({
      hero,
      lane,
      scenarioId: sc.id,
      isTankOrSupport,
      isMagicDamage,
      baseEmblem,
      baseSpell: plan.retributionBlessing
        ? `${plan.battleSpell} (${plan.retributionBlessing.name})`
        : plan.battleSpell,
      baseSpellReason: plan.battleSpellReason,
    });

    return {
      id: sc.id,
      buildName: sc.buildName,
      tag: sc.tag,
      accent: sc.accent,
      whenToUse: sc.whenToUse,
      items: coreItems,
      backupItems,
      emblem: resolved.emblem,
      spell: resolved.spell,
    };
  });
}
