import type {
  CompArchetype5Id,
  DraftSlot,
  EnemyBanTellIntel,
  EnemyBanTellSignal,
  EnemyLaneForecast,
  FlexLaneProbability,
  Hero,
  HeroLaneViability,
  Lane,
  LaneMatchupPrediction,
  PredictedEnemyPick,
  RankBracket,
  TeamSide,
  TelegraphedEnemyTarget,
} from '../types/draft';
import { LANES } from '../data/metaLoader';
import {
  clamp,
  evaluateHeroMatchup,
  getHeroMetaScore,
  isTrapPick,
} from './draftCalculator';
import {
  getHeroLaneCompatibility,
  TOURNAMENT_FLEX_META,
} from './laneCompatibility';

const GOLD_FLEX_NON_MM = new Set([
  'harith',
  'ruby',
  'lunox',
  'alice',
  'bane',
  'freya',
  'esmeralda',
  'argus',
  'chou',
  'cici',
  'zhask',
  'lylia',
  'guinevere',
]);

const FAST_JUNGLE_CLEAR_IDS = new Set([
  'fanny',
  'hirara',
  'suyou',
  'nolan',
  'joy',
  'ling',
  'hayabusa',
  'lancelot',
  'baxia',
  'alpha',
  'julian',
  'karina',
  'hanzo',
  'roger',
  'helcurt',
  'aamon',
  'yi_sun_shin',
  'bane',
  'balmond',
  'sora',
]);

/**
 * Estimates a hero's realistic MLBB Level-4 first jungle clear timing (seconds).
 * Fast meta junglers hit Lv.4 around 86–95s (01:26–01:35); Tank junglers ~96–103s;
 * off-meta/low-DPS picks take 112–135s and risk early invades.
 */
export function estimateJungleClearSec(hero: Hero): number {
  const isNativeJgl = hero.lanes.includes('Jungle');
  const isFast = FAST_JUNGLE_CLEAR_IDS.has(hero.id);
  const clearPower =
    hero.attributes.objective * 0.48 +
    hero.attributes.sustainedDps * 0.34 +
    hero.powerSpikes.early * 0.18;

  let sec = 122 - (clearPower - 45) * 0.52;
  if (isNativeJgl) sec -= 8;
  if (isFast) sec -= 5;
  if (hero.roles.includes('Support') && !isNativeJgl) sec += 14;
  return Math.round(clamp(sec, 85, 138));
}

/**
 * Evaluates ANY hero's situational viability across ALL 5 MLBB lanes (`EXP`, `Jungle`, `Mid`, `Gold`, `Roam`),
 * factoring in:
 *  1. Farming / Jungle clear speed
 *  2. Laning 1v1 / 2v2 matchup against current enemies
 *  3. Partner & team synergy (e.g. Roam + Gold duo, Mid + Jungle tempo)
 *  4. Team win condition fit (e.g. Fighter/Mage Gold vs Dive Assassins or missing DPS carry)
 */
export function evaluateHeroInAll5Lanes(params: {
  hero: Hero;
  side: TeamSide;
  allySlots: DraftSlot[];
  enemySlots: DraftSlot[];
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
}): HeroLaneViability[] {
  const { hero, allySlots, enemySlots, heroMap, bracket } = params;

  const allies = allySlots
    .filter((s) => s.heroId && s.heroId !== hero.id)
    .map((s) => ({ lane: s.lane, hero: heroMap.get(s.heroId!)! }))
    .filter((x) => Boolean(x.hero));
  const enemies = enemySlots
    .filter((s) => s.heroId)
    .map((s) => ({ lane: s.lane, hero: heroMap.get(s.heroId!)! }))
    .filter((x) => Boolean(x.hero));

  const teamHasMarksman = allies.some((a) => a.hero.roles.includes('Marksman'));
  const teamHasLateCarry = allies.some(
    (a) => a.hero.powerSpikes.late >= 85 && a.hero.attributes.sustainedDps >= 78
  );
  const enemyHasHeavyDive = enemies.some(
    (e) => e.hero.roles.includes('Assassin') || e.hero.tags.includes('Backline-Dive')
  );
  const allyRoam = allies.find((a) => a.lane === 'Roam')?.hero ?? null;
  const allyMid = allies.find((a) => a.lane === 'Mid')?.hero ?? null;
  const allyJgl = allies.find((a) => a.lane === 'Jungle')?.hero ?? null;

  const metaBase = getHeroMetaScore(hero, bracket);

  return LANES.map((lane) => {
    const laneIdx = hero.lanes.indexOf(lane);
    const compat = getHeroLaneCompatibility(hero, lane, bracket);
    const baseFamiliarity = compat.compatibilityPct;

    // 1. Farming / Clear Speed Score for this specific lane
    let farmSpeedScore = 62;
    let jungleClearSec: number | undefined;
    if (lane === 'Jungle') {
      jungleClearSec = estimateJungleClearSec(hero);
      farmSpeedScore = clamp(Math.round(135 - jungleClearSec * 0.65), 18, 99);
    } else if (lane === 'Mid') {
      farmSpeedScore = clamp(
        Math.round(
          hero.attributes.burst * 0.45 +
            hero.attributes.sustainedDps * 0.35 +
            (hero.roles.includes('Mage') ? 16 : 0)
        ),
        25,
        98
      );
    } else if (lane === 'Gold') {
      farmSpeedScore = clamp(
        Math.round(
          hero.attributes.sustainedDps * 0.5 +
            hero.powerSpikes.late * 0.35 +
            (hero.roles.includes('Marksman') || GOLD_FLEX_NON_MM.has(hero.id) ? 14 : 0)
        ),
        25,
        98
      );
    } else if (lane === 'EXP') {
      farmSpeedScore = clamp(
        Math.round(
          hero.attributes.sustain * 0.45 +
            hero.powerSpikes.early * 0.35 +
            hero.attributes.frontline * 0.2
        ),
        25,
        98
      );
    } else {
      // Roam does not farm waves — measures vision/roam tempo & utility value on low gold
      farmSpeedScore = clamp(
        Math.round(
          hero.attributes.cc * 0.45 +
            hero.attributes.frontline * 0.3 +
            hero.attributes.mobility * 0.25 +
            (hero.roles.includes('Support') || hero.roles.includes('Tank') ? 12 : 0)
        ),
        22,
        98
      );
    }

    // 2. Direct Laning Matchup Score against enemy hero in that lane
    const laneEnemy = enemies.find((e) => e.lane === lane)?.hero ?? null;
    let laningScore = 62;
    if (laneEnemy) {
      const m = evaluateHeroMatchup(hero, laneEnemy, true);
      laningScore = clamp(
        Math.round(62 + m.delta * 1.45 + (hero.powerSpikes.early - laneEnemy.powerSpikes.early) * 0.2),
        20,
        98
      );
    } else {
      laningScore = clamp(
        Math.round(52 + hero.powerSpikes.early * 0.35 + (laneIdx >= 0 ? 10 : -8)),
        25,
        92
      );
    }

    // 3. Partner Synergy Score (Gold+Roam, Mid+Jungle, EXP+Roam combos)
    let partnerSynergyScore = 62;
    const partners =
      lane === 'Gold'
        ? [allyRoam, allyMid].filter((x): x is Hero => Boolean(x))
        : lane === 'Jungle'
          ? [allyMid, allyRoam].filter((x): x is Hero => Boolean(x))
          : lane === 'Mid'
            ? [allyJgl, allyRoam].filter((x): x is Hero => Boolean(x))
            : allies.slice(0, 2).map((a) => a.hero);

    for (const p of partners) {
      if (hero.synergiesWith.includes(p.id) || p.synergiesWith.includes(hero.id)) {
        partnerSynergyScore += 14;
      }
      if (lane === 'Gold' && p.tags.includes('Healer') && hero.attributes.sustainedDps >= 80) {
        partnerSynergyScore += 10;
      }
      if (lane === 'Roam' && hero.tags.includes('Healer') && p.attributes.frontline >= 75) {
        partnerSynergyScore += 9;
      }
      if (
        (lane === 'Jungle' || lane === 'Mid') &&
        hero.attributes.burst >= 82 &&
        p.attributes.cc >= 76
      ) {
        partnerSynergyScore += 8;
      }
    }
    partnerSynergyScore = clamp(Math.round(partnerSynergyScore), 30, 98);

    // 4. Win Condition Alignment (accounts for pro tournament flex tech like Minotaur EXP & Fighter/Mage Gold!)
    let winConditionFit = 64;
    let specialNote = compat.isTournamentFlex && laneIdx === -1 ? compat.proNote : '';
    if (compat.isTournamentFlex && laneIdx === -1) {
      winConditionFit += bracket === 'pro_meta' ? 14 : 10;
    }
    if (lane === 'Gold' && !hero.roles.includes('Marksman')) {
      if (GOLD_FLEX_NON_MM.has(hero.id) || (hero.attributes.sustain >= 76 && hero.attributes.burst >= 74)) {
        if (enemyHasHeavyDive) {
          winConditionFit += 18;
          specialNote = 'Anti-dive Gold Lane tech neutralizes enemy Assassins';
        } else if (teamHasLateCarry) {
          winConditionFit += 10;
          specialNote = 'Viable non-MM Gold flex (team already has late DPS)';
        } else {
          winConditionFit -= 6;
          specialNote = 'Early Gold dominance, but team must end before 15m';
        }
      } else {
        winConditionFit -= 20;
        specialNote = 'Lacks late tower siege & sustained Gold scaling';
      }
    } else if (lane === 'Jungle' && laneIdx === -1) {
      if (jungleClearSec && jungleClearSec <= 98) {
        winConditionFit += 6;
        specialNote = `Fast Lv.4 clear (${jungleClearSec}s) makes flex Jungle playable`;
      } else {
        winConditionFit -= 22;
        specialNote = `Slow Lv.4 clear (${jungleClearSec}s) — vulnerable to Lv.1–2 invades`;
      }
    } else if (lane === 'Roam' && laneIdx === -1) {
      if (hero.attributes.cc >= 75 || hero.tags.includes('Pick-Off')) {
        winConditionFit += 8;
        specialNote = 'Playmaking / Pick-Off Roam snowballs side lanes';
      } else {
        winConditionFit -= 22;
        specialNote = 'Too item-dependent to function on Roam gold income';
      }
    } else if (lane === 'EXP' && !hero.lanes.includes('EXP')) {
      if (hero.attributes.frontline < 45 && hero.attributes.sustain < 55) {
        winConditionFit -= 22;
        specialNote = 'Too squishy for solo EXP lane — easily frozen & dove';
      } else {
        winConditionFit += 4;
        specialNote = 'Durable enough to contest EXP wave & 2:00 Turtle';
      }
    } else if (lane === 'Gold' && hero.roles.includes('Marksman') && !teamHasMarksman) {
      winConditionFit += 14;
      specialNote = 'Primary late-game turret siege & DPS win condition';
    } else if (laneIdx === 0) {
      winConditionFit += 14;
    }

    winConditionFit = clamp(Math.round(winConditionFit), 18, 98);

    const viabilityScore = clamp(
      Math.round(
        baseFamiliarity * 0.28 +
          farmSpeedScore * 0.24 +
          laningScore * 0.18 +
          partnerSynergyScore * 0.14 +
          winConditionFit * 0.16
      ),
      15,
      98
    );

    // Express realistic win-probability impact relative to hero's standard baseline
    const winProbDelta = Number(
      clamp(((viabilityScore - 68) * 0.22 + (metaBase - 68) * 0.05), -9.5, 6.5).toFixed(1)
    );

    const verdict: HeroLaneViability['verdict'] =
      viabilityScore >= 78
        ? 'Optimal'
        : viabilityScore >= 64
          ? 'Strong Flex'
          : viabilityScore >= 50
            ? 'Situational'
            : 'Off-Meta Risk';

    const reason =
      specialNote ||
      (lane === 'Jungle' && jungleClearSec
        ? `Est. Lv.4 @ ${Math.floor(jungleClearSec / 60)}:${String(jungleClearSec % 60).padStart(2, '0')} · ${
            partnerSynergyScore >= 74 ? 'Strong Mid/Roam gank synergy' : 'Standard farm tempo'
          }`
        : laneEnemy
          ? `${laningScore >= 66 ? 'Favorable' : laningScore <= 52 ? 'Tough' : 'Even'} ${lane} lane vs ${laneEnemy.name}`
          : `${verdict} ${lane} fit (${farmSpeedScore}/100 farm · ${partnerSynergyScore}/100 partner synergy)`);

    return {
      lane,
      viabilityScore,
      winProbDelta,
      farmSpeedScore,
      laningScore,
      partnerSynergyScore,
      winConditionFit,
      jungleClearSec,
      verdict,
      reason,
    };
  });
}

function softmaxProbabilities(scores: number[], temperature = 10): number[] {
  if (scores.length === 0) return [];
  const maxVal = Math.max(...scores);
  const exps = scores.map((s) => Math.exp((s - maxVal) / temperature));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => Math.round((e / sum) * 1000) / 10);
}

interface ProBanTellRule {
  archetype: string;
  comp5: CompArchetype5Id;
  targetIds: string[];
  action: string;
  reason: string;
}

/**
 * Curated MPL / Mythical Immortal Patch 2.2.23 Ban-Tell Rules:
 * When the enemy spends a ban on a specific counter-hero, it telegraphs the exact
 * archetype or combo piece they plan to pick (or protect) next!
 */
const PRO_BAN_TELL_RULES: Record<string, ProBanTellRule> = {
  diggie: {
    archetype: 'AoE Hard-CC Setter / Wombo-Combo',
    comp5: 'engage',
    targetIds: ['atlas', 'tigreal', 'minotaur', 'kalea', 'kaja', 'guinevere', 'khufra', 'gatotkaca', 'terizla'],
    action: 'STEAL or DENY-BAN their top open AoE Setter (Atlas / Tigreal / Minotaur / Kalea)',
    reason: 'Banning Diggie clears the #1 cleanse counter so enemy can freely lock an AoE Wombo Setter.',
  },
  khufra: {
    archetype: 'Hyper-Mobility Dash Carry',
    comp5: 'split',
    targetIds: ['fanny', 'ling', 'joy', 'lancelot', 'hayabusa', 'wanwan', 'benedetta', 'harith', 'nolan'],
    action: 'STEAL or DENY-BAN Fanny / Ling / Joy / Hayabusa or lock Phoveus / Minsitthar',
    reason: 'Banning Khufra removes anti-dash ball disruption, telegraphing a high-mobility Assassin/Gold carry.',
  },
  phoveus: {
    archetype: 'Multi-Dash Diver / Blink Comp',
    comp5: 'split',
    targetIds: ['joy', 'wanwan', 'harith', 'fanny', 'ling', 'lancelot', 'benedetta', 'suyou', 'hirara', 'arlott'],
    action: 'STEAL or DENY-BAN Joy / Harith / Wanwan / Suyou or pick Khufra / Minsitthar',
    reason: 'Banning Phoveus protects dash-heavy carries from non-stop ultimate resets.',
  },
  minsitthar: {
    archetype: 'Blink-Dependent Dive / Assassin',
    comp5: 'catch',
    targetIds: ['joy', 'lancelot', 'fanny', 'ling', 'hayabusa', 'harith', 'wanwan', 'benedetta', 'hirara'],
    action: 'STEAL or DENY-BAN top dash carry or draft Khufra / Phoveus / Franco',
    reason: 'Banning Minsitthar clears the King’s Calling ground-lock so enemy divers can dash freely.',
  },
  franco: {
    archetype: 'Slippery Hyper-Carry / Untargetable Assassin',
    comp5: 'catch',
    targetIds: ['fanny', 'ling', 'joy', 'hayabusa', 'nolan', 'lancelot', 'wanwan', 'hirara'],
    action: 'STEAL or DENY-BAN Fanny / Ling / Hayabusa or lock Barats / Khufra',
    reason: 'Banning Franco removes unpurifiable Suppress lockdown for slippery hyper-carries.',
  },
  barats: {
    archetype: 'Dive Assassin / Melee Engage Core',
    comp5: 'catch',
    targetIds: ['fanny', 'ling', 'hayabusa', 'joy', 'lukas', 'masha', 'fredrinn'],
    action: 'STEAL or DENY-BAN enemy dive carry or answer with Franco / Karrie',
    reason: 'Banning Barats removes unpurifiable Detona’s Welcome Suppress against dive/melee threats.',
  },
  baxia: {
    archetype: 'UBE Healer / Heavy Sustain Comp',
    comp5: 'protect',
    targetIds: ['estes', 'angela', 'floryn', 'masha', 'fredrinn', 'yu_zhong', 'uranus', 'lukas', 'lapu_lapu', 'ruby'],
    action: 'STEAL or DENY-BAN Angela / Floryn / Estes / Masha and plan early Anti-Heal',
    reason: 'Banning Baxia removes built-in 50% passive Anti-Heal, telegraphing a Heal/Sustain UBE comp.',
  },
  luo_yi: {
    archetype: 'Clustered UBE / 5-Man Deathball',
    comp5: 'protect',
    targetIds: ['estes', 'floryn', 'angela', 'minotaur', 'fredrinn', 'barats', 'faramis'],
    action: 'STEAL or DENY-BAN Estes / Floryn / Faramis or answer with AoE punish (Zhuxin / Yve)',
    reason: 'Banning Luo Yi prevents Yin-Yang splash punishment on tightly stacked UBE deathballs.',
  },
  valentina: {
    archetype: 'Game-Changing Teamfight Ultimate',
    comp5: 'engage',
    targetIds: ['atlas', 'tigreal', 'faramis', 'diggie', 'kalea', 'yve', 'zetian', 'angela', 'estes', 'minotaur'],
    action: 'STEAL or DENY-BAN their high-value Ult anchor (Faramis / Atlas / Kalea / Zetian)',
    reason: 'Banning Valentina protects a high-impact teamfight Ultimate from being stolen and mirrored.',
  },
  lolita: {
    archetype: 'Projectile Marksman / Artillery Mage',
    comp5: 'poke',
    targetIds: ['granger', 'kimmy', 'beatrix', 'change', 'cyclops', 'moskov', 'clint', 'harley', 'bane'],
    action: 'STEAL or DENY-BAN Granger / Beatrix / Kimmy or draft Hard-Engage divers',
    reason: 'Banning Lolita removes projectile shield reflection, telegraphing projectile-heavy carries.',
  },
  esmeralda: {
    archetype: 'Heavy Shield / Pocket-Protect Comp',
    comp5: 'protect',
    targetIds: ['angela', 'mathilda', 'harith', 'hanabi', 'freya', 'diggie', 'lolita'],
    action: 'STEAL or DENY-BAN Angela / Mathilda / Harith / Freya',
    reason: 'Banning Esmeralda stops shield-stealing, telegraphing a heavy Shield-Sustain lineup.',
  },
  karrie: {
    archetype: 'Tank-Jungle / Multi-HP Frontline',
    comp5: 'protect',
    targetIds: ['fredrinn', 'masha', 'barats', 'baxia', 'hylos', 'lukas', 'gatotkaca', 'uranus'],
    action: 'STEAL or DENY-BAN Fredrinn / Masha / Hylos or lock Lunox / Cici / Claude (%HP melt)',
    reason: 'Banning Karrie removes the #1 %HP true-damage tank-shredder, telegraphing a bulky frontline comp.',
  },
  lunox: {
    archetype: 'High-HP Tank / Sustain Frontline',
    comp5: 'protect',
    targetIds: ['fredrinn', 'masha', 'barats', 'hylos', 'uranus', 'yu_zhong', 'lukas'],
    action: 'Lock Karrie or Cici to shred their telegraphed Tank/Brawler core',
    reason: 'Banning Lunox removes magic %HP melt, telegraphing a durable frontline composition.',
  },
  saber: {
    archetype: 'Squishy Immobile Carry / Artillery',
    comp5: 'poke',
    targetIds: ['layla', 'miya', 'lesley', 'xavier', 'pharsa', 'zetian', 'novaria', 'fanny', 'ling'],
    action: 'Draft Backline Dive (Hayabusa / Joy / Suyou / Helcurt) to punish their squishy carry',
    reason: 'Banning Saber protects a fragile backline carry or hyper-mobile assassin from point-click lock.',
  },
  helcurt: {
    archetype: 'Squishy Artillery / Split-Map Carry',
    comp5: 'poke',
    targetIds: ['pharsa', 'yve', 'xavier', 'zetian', 'novaria', 'layla', 'lesley', 'claude'],
    action: 'Prepare Dive/Catch pressure against their telegraphed squishy backline',
    reason: 'Banning Helcurt removes global darkness dive threats against immobile backliners.',
  },
  faramis: {
    archetype: 'All-In Burst / AoE Wombo',
    comp5: 'engage',
    targetIds: ['atlas', 'tigreal', 'kalea', 'kadita', 'zhuxin', 'pharsa', 'zetian', 'eudora'],
    action: 'STEAL or DENY-BAN their AoE Wombo combo or answer with Diggie / Mathilda',
    reason: 'Banning Faramis removes Cult Altar team-save, telegraphing a 1-rotation AoE wipe comp.',
  },
};

/**
 * Decodes WHAT the Enemy Team's bans telegraph about their intended picks, combos, and comp!
 * Combines curated MPL Patch 2.2.23 ban-tell rules + generalized counter-graph inference for all 130+ heroes.
 */
export function inferEnemyBanTells(params: {
  enemyBanIds: string[];
  takenIds: Set<string>;
  openEnemyLanes: Lane[];
  heroes: Hero[];
  bracket: RankBracket;
  turnType?: 'pick' | 'ban';
}): EnemyBanTellIntel {
  const { enemyBanIds, takenIds, openEnemyLanes, heroes, bracket, turnType = 'pick' } = params;
  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const openLaneSet = new Set(openEnemyLanes.length > 0 ? openEnemyLanes : LANES);

  const signals: EnemyBanTellSignal[] = [];
  const targetScoreMap = new Map<
    string,
    {
      hero: Hero;
      lane: Lane;
      score: number;
      bans: Set<string>;
      reasons: string[];
    }
  >();
  const compVotes: Record<CompArchetype5Id, number> = {
    poke: 0,
    engage: 0,
    split: 0,
    catch: 0,
    protect: 0,
  };

  for (const banId of enemyBanIds) {
    const bannedHero = heroMap.get(banId);
    if (!bannedHero) continue;

    const rule = PRO_BAN_TELL_RULES[banId];
    const matchedOpenTargets: Hero[] = [];

    if (rule) {
      compVotes[rule.comp5] += 2;
      for (const tid of rule.targetIds) {
        if (takenIds.has(tid)) continue;
        const th = heroMap.get(tid);
        if (!th) continue;
        const fitsOpenLane = th.lanes.some((l) => openLaneSet.has(l));
        if (!fitsOpenLane) continue;
        matchedOpenTargets.push(th);
        const preferredLane = th.lanes.find((l) => openLaneSet.has(l)) ?? th.lanes[0] ?? 'Mid';
        const metaBonus = Math.max(0, (getHeroMetaScore(th, bracket, preferredLane) - 55) * 0.25);
        const existing = targetScoreMap.get(th.id);
        const pts = 12 + metaBonus;
        if (existing) {
          existing.score += pts;
          existing.bans.add(bannedHero.name);
        } else {
          targetScoreMap.set(th.id, {
            hero: th,
            lane: preferredLane,
            score: pts,
            bans: new Set([bannedHero.name]),
            reasons: [rule.reason],
          });
        }
      }

      if (matchedOpenTargets.length > 0) {
        matchedOpenTargets.sort(
          (a, b) => getHeroMetaScore(b, bracket) - getHeroMetaScore(a, bracket)
        );
        const top3 = matchedOpenTargets.slice(0, 3);
        signals.push({
          bannedHeroId: bannedHero.id,
          bannedHeroName: bannedHero.name,
          telegraphedArchetype: rule.archetype,
          telegraphedComp5: rule.comp5,
          likelyTargetHeroIds: top3.map((h) => h.id),
          likelyTargetHeroNames: top3.map((h) => h.name),
          stealOrDenyAction: rule.action,
          reason: rule.reason,
        });
      }
      continue;
    }

    // Generalized Counter-Graph Ban-Tell for ANY of the 130+ heroes:
    // If enemy bans Hero X, check which OPEN meta heroes Hero X strongly counters!
    const victims: { hero: Hero; edge: number; lane: Lane }[] = [];
    for (const candidate of heroes) {
      if (takenIds.has(candidate.id) || candidate.id === bannedHero.id) continue;
      const lane = candidate.lanes.find((l) => openLaneSet.has(l));
      if (!lane) continue;
      const emp = bannedHero.empiricalCounters?.[candidate.id] ?? 0;
      const staticHit =
        bannedHero.strongAgainst.includes(candidate.id) ||
        candidate.weakAgainst.includes(bannedHero.id);
      if (!staticHit && emp < 1.8) continue;
      const meta = getHeroMetaScore(candidate, bracket, lane);
      if (meta < 58 && candidate.stats[bracket].pickRate < 0.8) continue;
      const edge = (staticHit ? 6.5 : 0) + Math.max(0, emp * 2.4) + (meta - 55) * 0.18;
      victims.push({ hero: candidate, edge, lane });
    }

    victims.sort((a, b) => b.edge - a.edge);
    const topVictims = victims.slice(0, 3);
    if (topVictims.length > 0) {
      const lead = topVictims[0].hero;
      const inferredComp: CompArchetype5Id =
        lead.tags.includes('Hard-Engage') || lead.tags.includes('Wombo-Combo')
          ? 'engage'
          : lead.tags.includes('Healer') || lead.tags.includes('Hypercarry')
            ? 'protect'
            : lead.tags.includes('Split-Push')
              ? 'split'
              : lead.tags.includes('Poke-Zone')
                ? 'poke'
                : 'catch';
      compVotes[inferredComp] += 1;

      for (const v of topVictims) {
        const existing = targetScoreMap.get(v.hero.id);
        const pts = Math.min(11, 5 + v.edge * 0.45);
        if (existing) {
          existing.score += pts;
          existing.bans.add(bannedHero.name);
        } else {
          targetScoreMap.set(v.hero.id, {
            hero: v.hero,
            lane: v.lane,
            score: pts,
            bans: new Set([bannedHero.name]),
            reasons: [`${bannedHero.name} directly counters ${v.hero.name}; banning it clears the path.`],
          });
        }
      }

      signals.push({
        bannedHeroId: bannedHero.id,
        bannedHeroName: bannedHero.name,
        telegraphedArchetype: `${lead.roles[0]} / ${lead.lanes[0]} Priority`,
        telegraphedComp5: inferredComp,
        likelyTargetHeroIds: topVictims.map((v) => v.hero.id),
        likelyTargetHeroNames: topVictims.map((v) => v.hero.name),
        stealOrDenyAction:
          turnType === 'ban'
            ? `Consider DENY-BANNING ${topVictims[0].hero.name} if it threatens your comp`
            : `Watch for enemy ${topVictims[0].hero.name} — STEAL or prep counter`,
        reason: `Enemy banned ${bannedHero.name}, which hard-counters open ${topVictims.map((v) => v.hero.name).join(' / ')}.`,
      });
    }
  }

  const telegraphedTargets: TelegraphedEnemyTarget[] = [...targetScoreMap.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((entry) => {
      const triggeredByBans = [...entry.bans];
      const recommendedAction: TelegraphedEnemyTarget['recommendedAction'] =
        turnType === 'ban'
          ? 'DENY_BAN'
          : entry.score >= 12
            ? 'STEAL'
            : 'COUNTER_PREP';
      return {
        heroId: entry.hero.id,
        heroName: entry.hero.name,
        lane: entry.lane,
        signalScore: Math.round(clamp(55 + entry.score * 2.1, 58, 97)),
        triggeredByBans,
        recommendedAction,
        reason: `Telegraphed by enemy ${triggeredByBans.join(' + ')} ban${triggeredByBans.length > 1 ? 's' : ''} — ${entry.reasons[0]}`,
      };
    });

  let telegraphedComp5: CompArchetype5Id | null = null;
  let maxCompVote = 0;
  for (const [cid, count] of Object.entries(compVotes) as [CompArchetype5Id, number][]) {
    if (count > maxCompVote) {
      maxCompVote = count;
      telegraphedComp5 = cid;
    }
  }

  const summaryHeadline =
    signals.length > 0 && telegraphedTargets.length > 0
      ? `Ban-Tell Alert: Enemy banned ${signals[0].bannedHeroName} → telegraphs ${signals[0].telegraphedArchetype} (${telegraphedTargets
          .slice(0, 3)
          .map((t) => t.heroName)
          .join(' / ')}) — ${turnType === 'ban' ? 'Deny-Ban or Bait!' : 'Steal or Counter-Prep!'}`
      : enemyBanIds.length > 0
        ? 'Enemy bans look standard meta-denial so far — watch their next ban/pick for comp tells.'
        : 'No enemy bans locked yet — enemy ban-tells will appear automatically as they ban.';

  return {
    signals: signals.slice(0, 4),
    telegraphedTargets,
    telegraphedComp5,
    summaryHeadline,
  };
}

/**
 * Predicts the probability distribution of the Enemy Team's upcoming picks
 * across every open enemy lane — now enhanced with Enemy Ban-Tell Foresight!
 */
export function predictEnemyNextPicks(params: {
  allySide: TeamSide;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  bannedIds: Set<string>;
  enemyBanIds?: string[];
  heroes: Hero[];
  bracket: RankBracket;
  topPerLane?: number;
}): {
  openEnemyLanes: Lane[];
  laneForecasts: EnemyLaneForecast[];
  overallTopPredictions: PredictedEnemyPick[];
  banTellIntel: EnemyBanTellIntel;
} {
  const {
    allySide,
    blueSlots,
    redSlots,
    bannedIds,
    enemyBanIds = [],
    heroes,
    bracket,
    topPerLane = 4,
  } = params;

  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const allySlots = allySide === 'blue' ? blueSlots : redSlots;
  const enemySlots = allySide === 'blue' ? redSlots : blueSlots;

  const takenIds = new Set<string>(bannedIds);
  for (const s of blueSlots) if (s.heroId) takenIds.add(s.heroId);
  for (const s of redSlots) if (s.heroId) takenIds.add(s.heroId);

  const revealedAllies = allySlots
    .filter((s) => Boolean(s.heroId))
    .map((s) => ({ lane: s.lane, hero: heroMap.get(s.heroId!)! }))
    .filter((x) => Boolean(x.hero));

  const revealedEnemies = enemySlots
    .filter((s) => Boolean(s.heroId))
    .map((s) => ({ lane: s.lane, hero: heroMap.get(s.heroId!)! }))
    .filter((x) => Boolean(x.hero));

  // Use situational lane solver to infer which lanes enemy has ALREADY covered even when picks were entered in pick order!
  const predictedEnemyLanes = predictTeamLaning(enemySlots, heroMap, allySlots, bracket);
  const filledEnemyLanes = new Set(predictedEnemyLanes.map((p) => p.predictedLane));
  const openEnemyLanes = LANES.filter((l) => !filledEnemyLanes.has(l));

  // Decode Enemy Ban-Tell signals so telegraphed targets jump in next-pick probability!
  const banTellIntel = inferEnemyBanTells({
    enemyBanIds,
    takenIds,
    openEnemyLanes,
    heroes,
    bracket,
    turnType: 'pick',
  });
  const banTellBoostMap = new Map(
    banTellIntel.telegraphedTargets.map((t) => [t.heroId, t])
  );

  const enemyNeedsFrontline =
    revealedEnemies.length >= 1 &&
    !revealedEnemies.some((e) => e.hero.attributes.frontline >= 78);
  const enemyNeedsCC =
    revealedEnemies.length >= 1 &&
    !revealedEnemies.some((e) => e.hero.attributes.cc >= 76);
  const enemyPhysCount = revealedEnemies.filter(
    (e) => e.hero.damageType === 'Physical'
  ).length;
  const enemyNeedsMagic =
    enemyPhysCount >= 2 &&
    !revealedEnemies.some((e) => e.hero.damageType === 'Magic');

  const laneForecasts: EnemyLaneForecast[] = [];
  const allCandidatesForGlobal: {
    hero: Hero;
    lane: Lane;
    logit: number;
    counterThreatScore: number;
    reasons: string[];
  }[] = [];

  for (const lane of openEnemyLanes) {
    const lanePool = heroes.filter((h) => {
      if (takenIds.has(h.id)) return false;
      if (h.lanes.includes(lane)) return true;
      // Include genuine MPL tournament flex picks (e.g., Minotaur EXP, Ruby Gold, Badang Roam)!
      const flex = TOURNAMENT_FLEX_META[h.id]?.[lane];
      return Boolean(flex && flex.pct >= 80);
    });

    const scored = lanePool.map((candidate) => {
      const st = candidate.stats[bracket];
      const meta = getHeroMetaScore(candidate, bracket, lane);
      const popularityLogit =
        st.pickRate * 1.15 + st.banRate * 0.25 + (meta - 60) * 0.45;

      let counterSum = 0;
      const countersHit: string[] = [];
      for (const ally of revealedAllies) {
        const edge = evaluateHeroMatchup(
          candidate,
          ally.hero,
          ally.lane === lane
        );
        counterSum += edge.delta;
        if (edge.delta >= 6.5) {
          countersHit.push(ally.hero.name);
        }
      }

      const synMatches = revealedEnemies
        .filter(
          (e) =>
            candidate.synergiesWith.includes(e.hero.id) ||
            e.hero.synergiesWith.includes(candidate.id)
        )
        .map((e) => e.hero.name);

      let needBoost = 0;
      let needReason: string | null = null;
      if (enemyNeedsFrontline && candidate.attributes.frontline >= 80) {
        needBoost += 6;
        needReason = 'Fills enemy Frontline gap';
      } else if (enemyNeedsCC && candidate.attributes.cc >= 80) {
        needBoost += 5.5;
        needReason = 'Fills enemy Hard CC gap';
      } else if (enemyNeedsMagic && candidate.damageType === 'Magic') {
        needBoost += 5;
        needReason = 'Adds Magic damage balance';
      }

      const primaryLaneBonus = candidate.lanes[0] === lane ? 4.5 : 0;
      const banTellMatch = banTellBoostMap.get(candidate.id);
      const banTellBoost = banTellMatch
        ? clamp((banTellMatch.signalScore - 55) * 0.34, 5.5, 13.5)
        : 0;
      const trapDampener = isTrapPick(candidate, bracket)
        ? bracket === 'pro_meta'
          ? -24
          : -5
        : 0;

      const logit =
        popularityLogit +
        counterSum * 0.85 +
        synMatches.length * 5.2 +
        needBoost +
        primaryLaneBonus +
        banTellBoost +
        trapDampener;

      const counterThreatScore = clamp(Math.round(50 + counterSum * 2.2), 10, 99);

      const reasons: string[] = [];
      if (banTellMatch) {
        reasons.push(`Telegraphed by enemy ${banTellMatch.triggeredByBans[0]} ban`);
      }
      if (countersHit.length > 0) {
        reasons.push(`Counters your ${countersHit.slice(0, 2).join(', ')}`);
      }
      if (synMatches.length > 0) {
        reasons.push(`Pairs w/ ${synMatches[0]}`);
      }
      if (needReason) {
        reasons.push(needReason);
      }
      if (reasons.length < 2) {
        reasons.push(`${st.pickRate.toFixed(1)}% pick rate (${st.tier}-Tier)`);
      }

      return {
        hero: candidate,
        lane,
        logit,
        counterThreatScore,
        reasons: reasons.slice(0, 3),
      };
    });

    scored.sort((a, b) => b.logit - a.logit);
    const topSlice = scored.slice(0, Math.min(8, scored.length));
    const probs = softmaxProbabilities(
      topSlice.map((s) => s.logit),
      9.5
    );

    const candidates: PredictedEnemyPick[] = topSlice
      .slice(0, topPerLane)
      .map((item, idx) => ({
        hero: item.hero,
        probability: probs[idx] ?? 0,
        predictedLane: lane,
        counterThreatScore: item.counterThreatScore,
        reasons: item.reasons,
      }));

    laneForecasts.push({ lane, candidates });

    for (const item of topSlice.slice(0, 3)) {
      allCandidatesForGlobal.push(item);
    }
  }

  const dedup = new Map<string, (typeof allCandidatesForGlobal)[number]>();
  for (const item of allCandidatesForGlobal) {
    const existing = dedup.get(item.hero.id);
    if (!existing || item.logit > existing.logit) {
      dedup.set(item.hero.id, item);
    }
  }

  const globalSorted = [...dedup.values()]
    .sort((a, b) => b.logit - a.logit)
    .slice(0, 8);
  const globalProbs = softmaxProbabilities(
    globalSorted.map((g) => g.logit),
    10.5
  );

  const overallTopPredictions: PredictedEnemyPick[] = globalSorted
    .slice(0, 6)
    .map((item, idx) => ({
      hero: item.hero,
      probability: globalProbs[idx] ?? 0,
      predictedLane: item.lane,
      counterThreatScore: item.counterThreatScore,
      reasons: item.reasons,
    }));

  return {
    openEnemyLanes,
    laneForecasts,
    overallTopPredictions,
    banTellIntel,
  };
}

function permutations<T>(arr: T[]): T[][] {
  if (arr.length <= 1) return [arr];
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const p of permutations(rest)) {
      out.push([arr[i], ...p]);
    }
  }
  return out;
}

const ALL_LANE_PERMS = permutations(LANES);

/**
 * Situational Team / Enemy Lane Predictor (exact 5! = 120 solver).
 * Predicts where each enemy (or ally) hero is ACTUALLY going based on:
 *  - Hero lane familiarity + Jungle Lv.4 clear speed race
 *  - Missing Marksman / Gold Mage-Fighter flexes (Harith, Ruby, Lunox, Alice, Bane)
 *  - Counter-matchup lane dodging against revealed opposing heroes
 *  - Partner synergy & bracket tendencies
 */
export function predictTeamLaning(
  slots: DraftSlot[],
  heroMap: Map<string, Hero>,
  opposingSlots?: DraftSlot[],
  bracket: RankBracket = 'mythical_glory'
): FlexLaneProbability[] {
  const drafted = slots
    .map((s) => ({
      slot: s,
      hero: s.heroId ? heroMap.get(s.heroId) ?? null : null,
    }))
    .filter((x): x is { slot: DraftSlot; hero: Hero } => x.hero !== null);

  if (drafted.length === 0) return [];

  const opposing = (opposingSlots ?? [])
    .map((s) => ({
      lane: s.lane,
      hero: s.heroId ? heroMap.get(s.heroId) ?? null : null,
    }))
    .filter((x): x is { lane: Lane; hero: Hero } => x.hero !== null);

  const teamHasPureMarksman = drafted.some((d) => d.hero.roles.includes('Marksman'));
  const oppHasDiveAssassins = opposing.some(
    (o) => o.hero.roles.includes('Assassin') || o.hero.tags.includes('Backline-Dive')
  );

  // Precompute fastest jungle clear among drafted heroes
  const clearTimes = drafted.map((d) => estimateJungleClearSec(d.hero));
  const fastestClear = Math.min(...clearTimes);

  const fitScore = (
    hero: Hero,
    lane: Lane,
    assigned: Lane,
    clearSec: number,
    isAuto: boolean
  ): number => {
    const idx = hero.lanes.indexOf(lane);
    const compat = getHeroLaneCompatibility(hero, lane, bracket);
    const proFlex = TOURNAMENT_FLEX_META[hero.id]?.[lane];
    const mplLane = hero.proTournament?.mplLanes?.[lane];
    let score =
      idx === 0
        ? 31.5
        : idx === 1
          ? 27.5
          : (proFlex && proFlex.pct >= 80) || (mplLane && mplLane.picks >= 6)
            ? 23.5 + (compat.compatibilityPct - 75) * 0.35 + (bracket === 'pro_meta' ? 1.8 : 0.7)
            : idx >= 2
              ? 22.5
              : Math.max(5, compat.compatibilityPct * 0.24);

    // Live empirical MPL role frequency bonus (e.g. Minotaur EXP 16g, Cici Gold 60g, Paquito Gold 56g!)
    if (mplLane && mplLane.picks >= 3) {
      score += Math.min(3.5, Math.log2(mplLane.picks + 1) * 0.75);
    }

    // 1. Jungle clear-speed tiebreaker: fastest jungler strongly claims Jungle
    if (lane === 'Jungle') {
      const clearGap = clearSec - fastestClear;
      score += clamp(6 - clearGap * 0.35, -10, 6);
    }

    // 2. No Marksman drafted -> Mage/Fighter Gold flexes (Harith, Ruby, Lunox, Alice, Bane, Cici, Paquito) spike in Gold!
    if (
      lane === 'Gold' &&
      !teamHasPureMarksman &&
      (GOLD_FLEX_NON_MM.has(hero.id) || (mplLane && mplLane.picks >= 8))
    ) {
      score += oppHasDiveAssassins ? 9.5 : 6.5;
    }

    // 3. Situational Counter-Matchup Lane Dodging vs Revealed Opponents!
    const oppInLane = opposing.find((o) => o.lane === lane)?.hero ?? null;
    if (oppInLane) {
      const edge = evaluateHeroMatchup(hero, oppInLane, true);
      // Teams actively swap flex picks into favorable matchups and dodge hard counters!
      score += clamp(edge.delta * 0.32, -5.5, 5.5);
    }

    // 4. Pro meta flex comfort boost
    if (bracket === 'pro_meta' && idx === 1) {
      score += 1.8;
    }

    // Strong boost when user explicitly locked this slot's lane (`laneAuto === false`)
    if (!isAuto && lane === assigned) {
      score += 1.8;
    }

    return score;
  };

  // Evaluate all 120 exact lane assignments
  const assignmentScores: { perm: Lane[]; score: number }[] = [];
  for (const perm of ALL_LANE_PERMS) {
    let score = 0;
    for (let i = 0; i < drafted.length; i++) {
      score += fitScore(
        drafted[i].hero,
        perm[i],
        drafted[i].slot.lane,
        clearTimes[i],
        Boolean(drafted[i].slot.laneAuto)
      );
    }
    assignmentScores.push({ perm, score });
  }

  const maxScore = Math.max(...assignmentScores.map((a) => a.score));
  const weights = assignmentScores.map((a) => Math.exp((a.score - maxScore) / 5.2));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  // Joint MAP (Maximum A Posteriori) optimal collision-free lane assignment
  let bestPerm = assignmentScores[0].perm;
  let bestPermScore = -Infinity;
  for (const entry of assignmentScores) {
    if (entry.score > bestPermScore) {
      bestPermScore = entry.score;
      bestPerm = entry.perm;
    }
  }

  return drafted.map((entry, heroIdx) => {
    const laneTotals = new Map<Lane, number>();
    for (const l of LANES) laneTotals.set(l, 0);

    for (let pIdx = 0; pIdx < assignmentScores.length; pIdx++) {
      const assignedLane = assignmentScores[pIdx].perm[heroIdx];
      laneTotals.set(
        assignedLane,
        (laneTotals.get(assignedLane) ?? 0) + weights[pIdx]
      );
    }

    const allLaneProbs: Record<Lane, number> = {
      EXP: 0,
      Jungle: 0,
      Mid: 0,
      Gold: 0,
      Roam: 0,
    };
    for (const l of LANES) {
      allLaneProbs[l] = Math.round(((laneTotals.get(l) ?? 0) / totalWeight) * 100);
    }

    const mapLane = bestPerm[heroIdx];
    const ranked = LANES.map((lane) => ({ lane, pct: allLaneProbs[lane] })).sort(
      (a, b) =>
        b.pct - a.pct || (a.lane === mapLane ? -1 : b.lane === mapLane ? 1 : 0)
    );

    const best = ranked[0];
    const second = ranked[1];
    const isAmbiguousFlex = second && second.pct >= 16;

    // Build concrete situational reasoning for why the predictor chose this lane!
    const reasonParts: string[] = [];
    if (best.lane === 'Gold' && !teamHasPureMarksman && GOLD_FLEX_NON_MM.has(entry.hero.id)) {
      reasonParts.push(
        oppHasDiveAssassins
          ? 'No MM + anti-dive Gold tech'
          : 'No pure Marksman → Gold flex'
      );
    } else if (best.lane === 'Jungle') {
      reasonParts.push(`Fastest clear (${clearTimes[heroIdx]}s Lv.4)`);
    } else if (entry.hero.lanes[0] === best.lane) {
      reasonParts.push(`Primary ${best.lane} role`);
    } else {
      reasonParts.push(`Team comp flex into ${best.lane}`);
    }

    const oppFacing = opposing.find((o) => o.lane === best.lane)?.hero;
    if (oppFacing) {
      const m = evaluateHeroMatchup(entry.hero, oppFacing, true);
      if (m.delta >= 5) {
        reasonParts.push(`favorable vs ${oppFacing.name}`);
      } else if (m.delta <= -5 && second && second.pct >= 18) {
        reasonParts.push(`may swap ${second.lane} to dodge ${oppFacing.name}`);
      }
    }

    return {
      heroId: entry.hero.id,
      heroName: entry.hero.name,
      assignedLane: entry.slot.lane,
      predictedLane: best.lane,
      confidence: best.pct,
      altLane: second && second.pct >= 10 ? second.lane : null,
      altConfidence: second ? second.pct : 0,
      isAmbiguousFlex,
      allLaneProbs,
      situationalReason: reasonParts.join(' · '),
    };
  });
}

/**
 * Automatically assigns collision-free optimal predicted lanes (exact Joint MAP across
 * all 120 permutations) to any drafted slots whose lane is unknown (`laneAuto: true`),
 * while strictly respecting any slots whose lane the user manually locked (`laneAuto === false`).
 */
export function resolveAutoSlotLanes(
  slots: DraftSlot[],
  heroMap: Map<string, Hero>,
  opposingSlots: DraftSlot[],
  bracket: RankBracket
): DraftSlot[] {
  const drafted = slots
    .map((s) => ({
      slot: s,
      hero: s.heroId ? heroMap.get(s.heroId) ?? null : null,
    }))
    .filter((x): x is { slot: DraftSlot; hero: Hero } => x.hero !== null);

  // Reserve lanes explicitly locked on EMPTY slots (e.g., player's chosen Solo-Q lane before picking!)
  const lockedEmptyLanes = new Set<Lane>(
    slots
      .filter((s) => !s.heroId && s.laneAuto === false)
      .map((s) => s.lane)
  );

  const autoDrafted = drafted.filter((d) => d.slot.laneAuto !== false);
  if (autoDrafted.length === 0) return slots;

  const preds = predictTeamLaning(slots, heroMap, opposingSlots, bracket);
  const predByHero = new Map(preds.map((p) => [p.heroId, p]));

  // Find the single highest-scoring collision-free joint permutation that obeys ALL locked slots (drafted AND empty)!
  let bestPerm: Lane[] | null = null;
  let bestLogProb = -Infinity;

  for (const perm of ALL_LANE_PERMS) {
    let valid = true;
    let jointScore = 0;
    for (let i = 0; i < drafted.length; i++) {
      const d = drafted[i];
      const lane = perm[i];
      if (d.slot.laneAuto === false) {
        if (lane !== d.slot.lane) {
          valid = false;
          break;
        }
      } else if (lockedEmptyLanes.has(lane)) {
        // Never allow an auto-predicted teammate to steal an empty slot's explicitly locked lane!
        valid = false;
        break;
      }
      const p = predByHero.get(d.hero.id);
      const prob = Math.max(0.5, p?.allLaneProbs[lane] ?? 1);
      // Combine log-probability with hero's direct lane compatibility so joint optimum never leaves Roam/Jungle stranded!
      const compat = getHeroLaneCompatibility(d.hero, lane, bracket);
      const primaryBonus = d.hero.lanes[0] === lane ? 6 : 0;
      jointScore += Math.log(prob) * 14 + compat.compatibilityPct * 0.45 + primaryBonus;
    }
    if (valid && jointScore > bestLogProb) {
      bestLogProb = jointScore;
      bestPerm = perm;
    }
  }

  const assignedByIdx = new Map<number, Lane>();
  const usedLanes = new Set<Lane>(lockedEmptyLanes);

  if (bestPerm) {
    for (let i = 0; i < drafted.length; i++) {
      const lane = bestPerm[i];
      assignedByIdx.set(drafted[i].slot.slotIndex, lane);
      usedLanes.add(lane);
    }
  } else {
    // Fallback if user manually locked two slots into the exact same lane
    for (const d of drafted) {
      if (d.slot.laneAuto === false) {
        assignedByIdx.set(d.slot.slotIndex, d.slot.lane);
        usedLanes.add(d.slot.lane);
      }
    }
    for (const d of autoDrafted) {
      const p = predByHero.get(d.hero.id);
      const ranked = p
        ? [...LANES].sort((l1, l2) => (p.allLaneProbs[l2] ?? 0) - (p.allLaneProbs[l1] ?? 0))
        : LANES;
      const chosen = ranked.find((l) => !usedLanes.has(l)) ?? d.slot.lane;
      usedLanes.add(chosen);
      assignedByIdx.set(d.slot.slotIndex, chosen);
    }
  }

  // Assign leftover lanes cleanly to unlocked empty slots (NEVER overwrite empty slots with laneAuto === false!)
  const remaining = LANES.filter((l) => !usedLanes.has(l));
  let remCursor = 0;

  return slots.map((s) => {
    if (s.laneAuto === false) return s;
    if (s.heroId && assignedByIdx.has(s.slotIndex)) {
      return { ...s, lane: assignedByIdx.get(s.slotIndex)!, laneAuto: true };
    }
    const nextLane = remaining[remCursor++] ?? s.lane;
    return { ...s, lane: nextLane };
  });
}

/**
 * Evaluates all 5 lane matchups (EXP, Jungle, Mid, Gold, Roam) with exact
 * Lane Win Probability %, Push Priority, Kill Threat, and 0-5m tactical micro advice.
 */
export function predictAllLaneMatchups(
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[],
  heroMap: Map<string, Hero>,
  bracket: RankBracket
): LaneMatchupPrediction[] {
  const blueFlex = predictTeamLaning(blueSlots, heroMap, redSlots, bracket);
  const redFlex = predictTeamLaning(redSlots, heroMap, blueSlots, bracket);

  const findHeroForLane = (
    slots: DraftSlot[],
    flex: FlexLaneProbability[],
    lane: Lane
  ): Hero | null => {
    const bySlot = slots.find((s) => s.lane === lane && s.heroId);
    if (bySlot?.heroId) return heroMap.get(bySlot.heroId) ?? null;
    const byPred = flex.find((f) => f.predictedLane === lane);
    return byPred ? heroMap.get(byPred.heroId) ?? null : null;
  };

  return LANES.map((lane) => {
    const blueHero = findHeroForLane(blueSlots, blueFlex, lane);
    const redHero = findHeroForLane(redSlots, redFlex, lane);

    if (!blueHero && !redHero) {
      return {
        lane,
        blueHero: null,
        redHero: null,
        blueLaneWinProb: 50,
        redLaneWinProb: 50,
        pushPriority: 'even',
        killThreat: 'Low',
        summary: `Open ${lane} matchup — draft heroes to forecast laning priority.`,
        earlyTip: `Control wave 1–2 and track enemy Roam pathing.`,
      };
    }

    if (blueHero && !redHero) {
      return {
        lane,
        blueHero,
        redHero: null,
        blueLaneWinProb: 60,
        redLaneWinProb: 40,
        pushPriority: 'blue',
        killThreat: blueHero.attributes.burst >= 82 ? 'High' : 'Medium',
        summary: `Blue locked ${blueHero.name} (${blueHero.powerSpikes.early}/100 early spike).`,
        earlyTip: `Watch for enemy counter-picks: ${
          blueHero.weakAgainst
            .map((id) => heroMap.get(id)?.name)
            .filter(Boolean)
            .slice(0, 2)
            .join(', ') || 'sustain lane bullies'
        }.`,
      };
    }

    if (!blueHero && redHero) {
      return {
        lane,
        blueHero: null,
        redHero,
        blueLaneWinProb: 40,
        redLaneWinProb: 60,
        pushPriority: 'red',
        killThreat: redHero.attributes.burst >= 82 ? 'High' : 'Medium',
        summary: `Red locked ${redHero.name} (${redHero.powerSpikes.early}/100 early spike).`,
        earlyTip: `Best Blue lane answers: ${
          redHero.weakAgainst
            .map((id) => heroMap.get(id)?.name)
            .filter(Boolean)
            .slice(0, 2)
            .join(', ') || 'strong early clear'
        }.`,
      };
    }

    const b = blueHero!;
    const r = redHero!;
    const matchup = evaluateHeroMatchup(b, r, true);
    const earlyDiff = (b.powerSpikes.early - r.powerSpikes.early) * 0.25;
    const sustainDiff = (b.attributes.sustain - r.attributes.sustain) * 0.12;
    const metaDiff =
      (getHeroMetaScore(b, bracket, lane) - getHeroMetaScore(r, bracket, lane)) * 0.18;

    const totalDelta = matchup.delta * 1.15 + earlyDiff + sustainDiff + metaDiff;
    const blueLaneWinProb = Math.round(
      clamp(100 / (1 + Math.exp(-0.075 * totalDelta)), 22, 78)
    );
    const redLaneWinProb = 100 - blueLaneWinProb;

    const bWave = b.powerSpikes.early * 0.55 + b.attributes.sustainedDps * 0.45;
    const rWave = r.powerSpikes.early * 0.55 + r.attributes.sustainedDps * 0.45;
    const pushPriority: TeamSide | 'even' =
      Math.abs(bWave - rWave) < 5 ? 'even' : bWave > rWave ? 'blue' : 'red';

    const maxBurst = Math.max(b.attributes.burst, r.attributes.burst);
    const maxCC = Math.max(b.attributes.cc, r.attributes.cc);
    const killThreat: 'High' | 'Medium' | 'Low' =
      maxBurst >= 86 || (maxBurst >= 76 && maxCC >= 76)
        ? 'High'
        : maxBurst >= 68
          ? 'Medium'
          : 'Low';

    let summary = '';
    let earlyTip = '';
    if (blueLaneWinProb >= 56) {
      summary = `${b.name} holds a ${blueLaneWinProb}% laning advantage over ${r.name} (${matchup.reason.toLowerCase()}).`;
      earlyTip =
        lane === 'Jungle'
          ? `${b.name} (${estimateJungleClearSec(b)}s Lv.4) should contest Litho at 0:43 and force 2:00 Turtle.`
          : `${b.name} can shove wave 2 first to rotate into river vision before ${r.name} can follow.`;
    } else if (redLaneWinProb >= 56) {
      summary = `${r.name} pressures ${b.name} (${redLaneWinProb}% edge — ${matchup.reason.toLowerCase()}).`;
      earlyTip =
        lane === 'Jungle'
          ? `${b.name} (${estimateJungleClearSec(b)}s Lv.4 vs ${estimateJungleClearSec(r)}s) should start opposite buff and cross-map trade.`
          : `${b.name} should freeze near outer turret, concede risky Lv.2 trades, and wait for Mid/Roam cover.`;
    } else {
      summary = `Even skill matchup between ${b.name} and ${r.name} (${blueLaneWinProb}% vs ${redLaneWinProb}%).`;
      earlyTip = `First side to reach Level 4 with Roam river vision secures priority for the 2:00 Turtle.`;
    }

    return {
      lane,
      blueHero: b,
      redHero: r,
      blueLaneWinProb,
      redLaneWinProb,
      pushPriority,
      killThreat,
      summary,
      earlyTip,
    };
  });
}
