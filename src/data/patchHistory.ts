import type { Hero, Lane } from '../types/draft';

export interface PatchHeroChange {
  heroId: string;
  heroName: string;
  type: 'new' | 'buff' | 'nerf' | 'adjust';
  summary: string;
}

export interface PatchReleaseSummary {
  id: 's43' | 'p2223' | 's42';
  version: string;
  title: string;
  date: string;
  headline: string;
  battlefieldChanges: {
    area: string;
    detail: string;
    impact: 'major' | 'moderate';
  }[];
  heroChanges: PatchHeroChange[];
  winners: string[];
  losers: string[];
}

export const LAST_THREE_PATCHES: PatchReleaseSummary[] = [
  {
    id: 's43',
    version: 'Season 43 · Patch 2.2.30',
    title: 'Whimsical Tour (LIVE TODAY)',
    date: 'Dec 16, 2026',
    headline:
      'Introduces Hero #134 Dori (Mid Poke/CC Mage), 5-minute Jungle Protection, permanent Stacking Jungle Blessings, major EXP Lane level/scaling buffs, and 1,500g comeback bounties.',
    battlefieldChanges: [
      {
        area: 'Jungle Protection (2m → 5m)',
        detail:
          'Early Jungle Area Protection extended from 2 minutes to 5 minutes — drastically weakens Lv1–Lv4 invade cheese and protects scaling carry junglers.',
        impact: 'major',
      },
      {
        area: 'Stacking Jungle Blessings & Retribution',
        detail:
          'Retribution active damage buffed; +60% post-5m creep reward removed. Jungle Blessings now grant permanent stacking Adaptive Attack or Max HP on creep kills and takedowns.',
        impact: 'major',
      },
      {
        area: 'EXP Lane Level & Skill Scaling Buff',
        detail:
          'Significantly higher EXP yield in the EXP lane + stronger skill-level progression and narrower base stat gaps so EXP laners keep pace with Junglers.',
        impact: 'major',
      },
      {
        area: 'Comeback Bounties & Mid-Game Pacing',
        detail:
          'Team comeback bounty threshold lowered (2,000g → 1,500g deficit) while protecting small leads from 1-death wipes; mid-game respawn timers shortened.',
        impact: 'moderate',
      },
    ],
    heroChanges: [
      {
        heroId: 'dori',
        heroName: 'Dori (#134)',
        type: 'new',
        summary:
          'New Mid Mage (no traditional Lv4 Ult): Merry Mark burst + 30% MS kite on every cast, S1 knockback shield, S2 low-CD ring slow, S3 outer-ring AoE stun.',
      },
      {
        heroId: 'franco',
        heroName: 'Franco',
        type: 'buff',
        summary: 'Passive regen doubled (1% → 2% Max HP/s); S1 Hook CD 14–10s & mana cut to 95–145.',
      },
      {
        heroId: 'freya',
        heroName: 'Freya',
        type: 'buff',
        summary: 'S2 creep damage scaling boosted 50% → 70% to push her back into Jungle & EXP Lane.',
      },
      {
        heroId: 'popol_and_kupa',
        heroName: 'Popol and Kupa',
        type: 'buff',
        summary: 'S1 spear & Kupa base damage heavily buffed; S2 standardized 350 shield now cleanses slows.',
      },
      {
        heroId: 'mathilda',
        heroName: 'Mathilda',
        type: 'buff',
        summary: 'S1 base damage 275–500 → 365–665 and decay 40% → 30% for stronger early/mid skirmishes.',
      },
      {
        heroId: 'joy',
        heroName: 'Joy',
        type: 'buff',
        summary: 'S2 dash CD reduced 8s → 7s; huge winner from 5-minute Jungle Protection.',
      },
      {
        heroId: 'ruby',
        heroName: 'Ruby',
        type: 'buff',
        summary: 'Improved teamfight fluidity + huge beneficiary of EXP Lane yield & skill scaling buffs.',
      },
      {
        heroId: 'lancelot',
        heroName: 'Lancelot',
        type: 'buff',
        summary: 'Favorable adjustment + thrives with 5m anti-invade shield & stacking Adaptive Attack blessing.',
      },
      {
        heroId: 'masha',
        heroName: 'Masha',
        type: 'nerf',
        summary: 'Mobility & stat reductions to tone down high-elo skirmish & Gold flex dominance.',
      },
      {
        heroId: 'gloo',
        heroName: 'Gloo',
        type: 'nerf',
        summary: 'Targeted tank/EXP priority tuning.',
      },
      {
        heroId: 'atlas',
        heroName: 'Atlas',
        type: 'nerf',
        summary: 'Targeted engage-setter priority tuning.',
      },
      {
        heroId: 'karrie',
        heroName: 'Karrie',
        type: 'adjust',
        summary: 'Fixed S2 level-scaling bug and corrected passive description values.',
      },
    ],
    winners: ['Lancelot', 'Joy', 'Freya', 'Ruby', 'Mathilda', 'Franco', 'Popol & Kupa', 'Dori'],
    losers: ['Masha', 'Gloo', 'Atlas', 'Lv1 Invade Cheese (Hilda / Jawhead / Tigreal early steals)'],
  },
  {
    id: 'p2223',
    version: 'Patch 2.2.23',
    title: 'Mid-Season Economy & Role Identity',
    date: 'Dec 2, 2026',
    headline:
      'Boosted Gold Lane Siege Minion economy (+60% GPM → 810 GPM), elevated Antique Cuirass over Chastise Pauldron, shifted EXP tanks from Concussive Blast to Brave Smite, and buffed Sprint to 75s.',
    battlefieldChanges: [
      {
        area: 'Gold Lane +60% Siege Minion GPM',
        detail: 'Traditional Marksmen reach 2–3 core items noticeably faster, punishing low-scaling Gold cheese.',
        impact: 'major',
      },
      {
        area: 'Defense & Emblem Rebalance',
        detail:
          'Antique Cuirass became the premier physical skill-burst counter; EXP tanks moved from Concussive Blast to Brave Smite; Common Emblem (+12 Hybrid Regen) rose for sustain EXP.',
        impact: 'moderate',
      },
    ],
    heroChanges: [
      {
        heroId: 'uranus',
        heroName: 'Uranus',
        type: 'buff',
        summary: 'Synergized heavily with Common Emblem regen & buffed 75s Sprint.',
      },
      {
        heroId: 'bruno',
        heroName: 'Bruno',
        type: 'adjust',
        summary: 'Post-revamp Powerball & dash smoothing kept him strong with 810 Gold GPM.',
      },
    ],
    winners: ['Scaling Gold Carries', 'Antique Cuirass Tanks', '75s Sprint Bruisers'],
    losers: ['Tank-EXP Cheese', 'Chastise Pauldron Rushers'],
  },
  {
    id: 's42',
    version: 'Season 42 · Patch 2.2.16',
    title: 'Starward Decade (Annual Map Overhaul)',
    date: 'Sept 16–28, 2026',
    headline:
      'Replaced the 2025 map pool with 4 live Annual Maps (Healing Turtle, Golden Turret, Revealing Wisps, Flying Cloud) and introduced major Masha & Bruno revamps.',
    battlefieldChanges: [
      {
        area: '4 Live Annual Maps',
        detail:
          'Healing Turtle (allied Turtle Assist siege + heal), Golden Turret (tankier towers + massive team gold), Revealing Wisps (orbiting vision wisps), and Flying Cloud (upgraded base launchpad).',
        impact: 'major',
      },
    ],
    heroChanges: [
      {
        heroId: 'masha',
        heroName: 'Masha',
        type: 'adjust',
        summary: 'Major revamp with Feral & Wound mechanics — dominated S42 until S43 nerfs.',
      },
      {
        heroId: 'bruno',
        heroName: 'Bruno',
        type: 'adjust',
        summary: 'Smoother Powerball & dash combo mechanics.',
      },
    ],
    winners: ['Objective Brawlers', 'Turret Shredders', 'Safe Artillery Mages'],
    losers: ['Pure Bush-Camp Stealth (on Revealing Wisps)'],
  },
];

export interface MetaDirectionPillar {
  title: string;
  trend: string;
  draftTakeaway: string;
  accent: string;
}

export const THREE_PATCH_MOONTON_DIRECTION: MetaDirectionPillar[] = [
  {
    title: '1. End of Lv1 Invade Cheese → Scaling Carry Jungler Renaissance',
    trend:
      'Extending Jungle Protection from 2m → 5m while adding permanent Stacking Jungle Blessings (Adaptive Attack / Max HP) removes early coin-flip invades and rewards clean clearing + skirmish participation.',
    draftTakeaway:
      'Assassin & Fighter carry junglers (Lancelot, Joy, Freya, Ling, Suyou) jump in draft safety — pure Lv1 invade roamers lose their win condition.',
    accent: '#00E5FF',
  },
  {
    title: '2. Restoring True 5-Role Identity (EXP Carry + Gold Marksman)',
    trend:
      'Across 2.2.23 (+60% Gold Siege GPM) and S43 (EXP yield + skill-scaling buff + Freya/Masha adjustments), Moonton is actively steering the game away from off-role tank/fighter cheese back toward real EXP Fighters and Gold Carries.',
    draftTakeaway:
      'Draft high-scaling EXP Fighters (Ruby, Freya, Yu Zhong, Lukas) who actually hit level spikes with Junglers, and pair them with 810 GPM Gold carries.',
    accent: '#F5B700',
  },
  {
    title: '3. Action-Packed Mid-Game & Smarter Comebacks',
    trend:
      'Shorter mid-game respawns + 1,500g team comeback bounties + Healing Turtle / Golden Turret map objectives mean 6:00–14:00 skirmishes decide games without 1 stray death erasing a small early lead.',
    draftTakeaway:
      'Value Mid+Roam skirmish tempo (Dori, Mathilda, Franco, Zhuxin) and mid-game 2-item powerspikes over passive 20-minute stall comps.',
    accent: '#10B981',
  },
  {
    title: '4. High-Skill Zone Control & Anti-Dive Mid Lane (Dori Era)',
    trend:
      'Dori (#134) introduces a no-ultimate, spammable outer-ring poke/stun + 30% MS kite kit with built-in knockback shield — signaling Moonton wants Mid Laners who can outplay melee dive through spacing.',
    draftTakeaway:
      'Dori punishes slow frontliners (Hylos, Terizla, Fredrinn) — counter her with multi-dash backline divers (Fanny, Ling, Hayabusa, Lancelot) who jump inside her hollow ring center.',
    accent: '#A78BFA',
  },
];

export const PATCH_DISCUSSION_PROMPTS = [
  'What new meta comps will dominate Season 43 and which sleeper heroes will excel?',
  'How does 5-minute Jungle Protection + Stacking Blessings change Season 43 drafting?',
  'How do I draft with and counter the new hero Dori (#134) in Mid Lane?',
  'Based on S42 → 2.2.23 → S43, what will Moonton nerf or buff next in Patch 2.2.34?',
] as const;

export interface RolePowerShiftRow {
  lane: Lane;
  s42Score: number;
  p2223Score: number;
  s43Score: number;
  trend: 'surging' | 'rising' | 'shifting' | 'stable';
  headline: string;
  keyDriver: string;
  s43Leaders: string[];
}

export const ROLE_POWER_SHIFT_MATRIX: RolePowerShiftRow[] = [
  {
    lane: 'EXP',
    s42Score: 68,
    p2223Score: 73,
    s43Score: 92,
    trend: 'surging',
    headline: 'Biggest 3-Patch Winner (+24)',
    keyDriver:
      'S43 EXP yield + skill-level scaling buff lets Fighters match Jungler levels by 4:00 Turtle; Brave Smite & Common Emblem sustain lock in real bruisers over tank cheese.',
    s43Leaders: ['Ruby', 'Freya', 'Lukas', 'Yu Zhong', 'Arlott'],
  },
  {
    lane: 'Jungle',
    s42Score: 76,
    p2223Score: 78,
    s43Score: 94,
    trend: 'surging',
    headline: 'Carry Assassin Renaissance (+18)',
    keyDriver:
      '2m → 5m Jungle Protection removes Lv1 buff-steal cheese; permanent Stacking Adaptive ATK / Max HP Blessings reward high-tempo carry junglers over passive farmers.',
    s43Leaders: ['Joy', 'Lancelot', 'Freya', 'Suyou', 'Ling'],
  },
  {
    lane: 'Mid',
    s42Score: 75,
    p2223Score: 77,
    s43Score: 86,
    trend: 'rising',
    headline: 'Spacing & Zone Control Rise (+11)',
    keyDriver:
      'Hero #134 Dori sets a new anti-dive poke/kite standard at Lv2–3; shorter mid-game respawns amplify fast-wave Mid+Roam skirmish tempo.',
    s43Leaders: ['Dori', 'Zhuxin', 'Luo Yi', 'Xavier', 'Valentina'],
  },
  {
    lane: 'Gold',
    s42Score: 72,
    p2223Score: 88,
    s43Score: 87,
    trend: 'stable',
    headline: '810 GPM Carries Locked In (+15)',
    keyDriver:
      '2.2.23 +60% Siege Minion GPM stays intact, while S43 Masha nerfs + 1,500g comeback bounties give true Marksmen safer 2–3 item scaling.',
    s43Leaders: ['Popol & Kupa', 'Karrie', 'Obsidia', 'Harith', 'Granger'],
  },
  {
    lane: 'Roam',
    s42Score: 84,
    p2223Score: 78,
    s43Score: 74,
    trend: 'shifting',
    headline: 'Invade Nerfed → Peel & Pick-Off (-10)',
    keyDriver:
      '5m Jungle Protection & Atlas nerfs gut Lv1 invade cheese; value shifts sharply to skirmish enablers & pick-off punishers (Mathilda, Franco, Kalea).',
    s43Leaders: ['Mathilda', 'Franco', 'Kalea', 'Minotaur', 'Chip'],
  },
];

export interface ArchetypeShiftRow {
  archetype: string;
  deltaLabel: string;
  direction: 'up' | 'down' | 'neutral';
  reason: string;
  exampleShell: string;
}

export const ARCHETYPE_SHIFT_MATRIX: ArchetypeShiftRow[] = [
  {
    archetype: 'Carry Assassin + Stacking Tempo',
    deltaLabel: '▲ +22% Meta Share',
    direction: 'up',
    reason: '5m Jungle Protection guarantees safe Lv4 + Turtle contest; Stacking Adaptive ATK snowballs mid-game.',
    exampleShell: 'Joy / Lancelot + Mathilda + Ruby',
  },
  {
    archetype: 'Level-Spike EXP Fighter Frontline',
    deltaLabel: '▲ +19% Meta Share',
    direction: 'up',
    reason: 'Higher EXP yield + stronger skill scaling turns EXP Fighters into co-carries at 6:00–12:00 fights.',
    exampleShell: 'Freya / Ruby / Lukas + Yu Zhong',
  },
  {
    archetype: 'Outer-Ring Zone & Anti-Dive Poke',
    deltaLabel: '▲ +14% Meta Share',
    direction: 'up',
    reason: 'Dori (#134) + Zhuxin punish slow melee frontlines while 1,500g comeback bounties reward safe spacing.',
    exampleShell: 'Dori / Zhuxin + Minotaur / Fredrinn',
  },
  {
    archetype: 'Lv1 Jungle Invade Cheese',
    deltaLabel: '▼ -28% Meta Share',
    direction: 'down',
    reason: '2m → 5m Jungle Area Protection makes early buff steals high-risk and low-reward.',
    exampleShell: 'Hilda / Jawhead / Tigreal Lv1 steals',
  },
  {
    archetype: 'Passive 20-Min Late-Game Stall',
    deltaLabel: '▼ -13% Meta Share',
    direction: 'down',
    reason: 'Removed post-5m +60% creep bonus + shorter mid-game respawns punish zero-skirmish farming.',
    exampleShell: 'Zero-prio double-scaling stall comps',
  },
];

export interface EmergingMetaComp {
  id: string;
  name: string;
  tierPrediction: 'S+ Breakout' | 'S-Tier Core' | 'High-Elo Sleeper';
  peakWindow: string;
  coreShell: string[];
  whyItPopsUp: string;
  howToCounter: string;
  accent: string;
}

export const EMERGING_S43_METAS: EmergingMetaComp[] = [
  {
    id: 'protected-carry-tempo',
    name: 'Protected Carry-Jungle Tempo',
    tierPrediction: 'S+ Breakout',
    peakWindow: '4:00 – 12:00 (1st Turtle → 2nd Lord)',
    coreShell: ['Joy / Lancelot / Freya', 'Mathilda', 'Ruby / Lukas'],
    whyItPopsUp:
      '5-minute Jungle Protection removes the #1 weakness of carry junglers (Lv1–Lv3 invades), while permanent Stacking Jungle Blessings reward aggressive 6:00–12:00 skirmishes.',
    howToCounter:
      'Lock instant point-click suppress/lockdown (Franco, Kaja, Khufra, Phoveus) and draft a 2-item anti-burst frontline with Antique Cuirass.',
    accent: '#00E5FF',
  },
  {
    id: 'dori-zone-control',
    name: 'Dori Outer-Ring Zone & Kite',
    tierPrediction: 'S+ Breakout',
    peakWindow: '2:00 – 11:00 (Immediate Lv2–3 Spike)',
    coreShell: ['Dori (#134)', 'Minotaur / Fredrinn', 'Popol & Kupa / Karrie'],
    whyItPopsUp:
      'Dori has no Lv4 ult tax — she zones waves and 1st Turtle right at Lv2–3 with spammable S2 rings, Merry Mark bursts, and +30% MS per cast.',
    howToCounter:
      'Draft multi-dash Assassins who blink INSIDE her hollow ring center (Fanny, Ling, Hayabusa, Lancelot) or long-range artillery (Xavier, Pharsa).',
    accent: '#F5B700',
  },
  {
    id: 'exp-co-carry-brawl',
    name: 'EXP Co-Carry & Objective Brawl',
    tierPrediction: 'S-Tier Core',
    peakWindow: '5:00 – 14:00 (Turtle & Golden Turret)',
    coreShell: ['Ruby / Freya / Yu Zhong', 'Suyou / Fredrinn', 'Zhuxin / Luo Yi'],
    whyItPopsUp:
      'S43 EXP yield & skill-level scaling buffs let EXP Fighters hit Lv8–11 right alongside the Jungler, turning side-lane bruisers into unstoppable river-fight raid bosses.',
    howToCounter:
      'Build early Sea Halberd / Glowing Wand anti-heal + %HP shred (Karrie, Obsidia, Lunox) and avoid clumping in narrow river chokes.',
    accent: '#10B981',
  },
  {
    id: 'pickoff-comeback-810gpm',
    name: 'Pick-Off Skirmish + 810 GPM Carry',
    tierPrediction: 'High-Elo Sleeper',
    peakWindow: '7:00 – 16:00 (1,500g Comeback Bounties)',
    coreShell: ['Franco / Mathilda', 'Popol & Kupa / Granger / Harith', 'Valentina / Dori'],
    whyItPopsUp:
      'With 1,500g comeback bounties and Franco/Mathilda/Popol buffs, one clean pick-off flips gold leads immediately and feeds 810 GPM Marksmen to 3-item power.',
    howToCounter:
      'Run Purify / Diggie / Cleanse peel, maintain bush vision (especially on Revealing Wisps), and never facecheck river solo.',
    accent: '#A78BFA',
  },
];

export interface NextPatchForecastItem {
  id: string;
  title: string;
  likelihoodPct: number;
  category: 'Hotfix Nerf Watch' | 'System Tuning' | 'Compensation Buff' | 'Meta Calibration';
  rationale: string;
  affectedHeroes: string[];
  aiDebatePrompt: string;
}

export const NEXT_PATCH_FORECASTS: NextPatchForecastItem[] = [
  {
    id: 'dori-tuning',
    title: 'Dori (#134) S2 Cooldown / Merry Mark Ratio Hotfix',
    likelihoodPct: 86,
    category: 'Hotfix Nerf Watch',
    rationale:
      'New heroes without a Lv4 ult tax historically over-perform once Glory+ mids master spacing; expect a small S2 CD or +30% MS duration trim in Patch 2.2.34.',
    affectedHeroes: ['Dori'],
    aiDebatePrompt: 'Will Moonton hotfix-nerf Dori in the next patch, and is she still worth banning/maining?',
  },
  {
    id: 'jungle-blessing-cap',
    title: 'Stacking Jungle Blessing Snowball Cap',
    likelihoodPct: 78,
    category: 'System Tuning',
    rationale:
      'Combining 5m Jungle Protection with permanent Stacking Adaptive ATK creates a huge spike for Joy, Lancelot, and Freya — Moonton likely trims stack gain on assists or caps late stacks.',
    affectedHeroes: ['Joy', 'Lancelot', 'Freya', 'Ling'],
    aiDebatePrompt: 'Are Stacking Jungle Blessings + 5m protection too strong for Joy and Lancelot? What will Moonton tune next?',
  },
  {
    id: 'roam-economy-buff',
    title: 'Roam Blessing Gold/EXP Compensation',
    likelihoodPct: 73,
    category: 'Compensation Buff',
    rationale:
      'Across 2.2.23 (Gold +60% Siege GPM) and S43 (EXP yield buff + 5m Jungle shield), Roam is the only role that lost early agency — expect Roam passive gold/EXP tick buffs next.',
    affectedHeroes: ['Atlas', 'Tigreal', 'Khufra', 'Hilda'],
    aiDebatePrompt: 'With Gold, EXP, and Jungle all buffed across the last 3 patches, how will Moonton buff Roam next?',
  },
  {
    id: 'masha-atlas-recheck',
    title: 'Masha & Atlas Follow-Up Cushion Check',
    likelihoodPct: 64,
    category: 'Meta Calibration',
    rationale:
      'Whenever Moonton nerfs high-contest MPL staples (Masha, Atlas, Gloo) alongside a battlefield rework, any hero that drops below 47.5% WR usually receives a small base-stat cushion.',
    affectedHeroes: ['Masha', 'Atlas', 'Gloo'],
    aiDebatePrompt: 'Did Season 43 over-nerf Masha, Gloo, and Atlas, or are they still viable in 5v5 drafts?',
  },
  {
    id: 'bounty-smoothing',
    title: '1,500g Comeback Bounty Fine-Tuning',
    likelihoodPct: 60,
    category: 'System Tuning',
    rationale:
      'Lowered comeback thresholds (2,000g → 1,500g) + shorter mid-game respawns can make 10-minute pro leads swing too sharply; expect minor bounty payout smoothing.',
    affectedHeroes: ['Popol & Kupa', 'Franco', 'Mathilda'],
    aiDebatePrompt: 'How does the 1,500g comeback bounty change how teams should close out leads in Season 43?',
  },
];

export interface PredictedBreakoutHero {
  hero: Hero;
  primaryLane: Lane;
  breakoutScore: number;
  category: 'new' | 'direct_buff' | 'indirect_winner';
  categoryLabel: string;
  whyExcel: string;
  projectedTier: 'SS+' | 'SS' | 'S+';
}

const DIRECT_S43_BUFF_REASONS: Record<string, { bonus: number; reason: string }> = {
  dori: {
    bonus: 22,
    reason: 'New Hero #134: Zero Lv4 ult tax, spammable S2 ring poke + Merry Mark burst + 30% MS kite.',
  },
  joy: {
    bonus: 20,
    reason: 'Direct S2 CD buff (8s → 7s) + 5m Jungle Protection & Stacking Adaptive ATK Blessing.',
  },
  freya: {
    bonus: 19,
    reason: 'S2 creep scaling 50% → 70% + EXP Lane yield buff makes her a top Jungle/EXP dual flex.',
  },
  lancelot: {
    bonus: 18,
    reason: 'Direct S43 buff + 5m anti-invade shield + permanent Stacking Adaptive ATK snowball.',
  },
  ruby: {
    bonus: 18,
    reason: 'Fluidity buff + massive beneficiary of S43 EXP Lane yield & skill-level scaling buffs.',
  },
  mathilda: {
    bonus: 18,
    reason: 'Huge S1 damage buff (365–665) + decay cut (40% → 30%) makes her the #1 skirmish roamer.',
  },
  popol_and_kupa: {
    bonus: 17,
    reason: 'S1 damage spike + S2 slow-cleanse shield + 810 GPM Gold Lane economy.',
  },
  franco: {
    bonus: 15,
    reason: '2x passive regen + cheaper 95-mana Hook — premier punish into protected carry junglers.',
  },
  karrie: {
    bonus: 12,
    reason: 'S2 scaling bug fixed + shreds high-level EXP bruisers & Max HP Jungle Blessing stacks.',
  },
};

const DIRECT_S43_NERFS = new Set(['masha', 'gloo', 'atlas']);

export interface PocketStrategyEntry {
  id: string;
  name: string;
  category: 'unique_build' | 'combo_strat' | 'anti_meta' | 'flex_cheese';
  categoryLabel: string;
  accent: string;
  coreHeroes: string[];
  roleLane: string;
  whyS43UnlocksIt: string;
  keyBuild: string[];
  emblemAndSpell: string;
  howToPlay: string;
  howToCounter: string;
  aiPrompt: string;
}

export const S43_POCKET_STRATEGIES: PocketStrategyEntry[] = [
  {
    id: 'mathilda-mid-burst',
    name: 'Full-Burst Mathilda Mid Flex (Assassin Taxi)',
    category: 'flex_cheese',
    categoryLabel: 'Flex Cheese',
    accent: '#F5B700',
    coreHeroes: ['Mathilda (Mid)', 'Joy / Lancelot (Jungle)', 'Franco / Minotaur (Roam)'],
    roleLane: 'Mid Lane Flex',
    whyS43UnlocksIt:
      'S43 buffed Mathilda S1 base damage massively (275–500 → 365–665) & cut decay (40% → 30%) — full Magic Mathilda now one-shots carries at Lv4.',
    keyBuild: ['Arcane Boots', 'Genius Wand', 'Glowing Wand', 'Holy Crystal', 'Divine Glaive', 'Winter Crown'],
    emblemAndSpell: 'Mage Emblem (Rupture / Bargain Hunter / Lethal Ignition) · Flicker',
    howToPlay:
      'Clear Mid wave fast, taxi your buffed Assassin jungler into side-lanes with Guiding Wind, and delete squishy Gold/Mid carries with S1 + Ult.',
    howToCounter:
      'Rush Silence Robe / Athena’s Shield early and lock instant point-click CC (Minsitthar, Khufra, Phoveus) to stop Guiding Wind escapes.',
    aiPrompt: 'How do I draft and execute Full-Burst Mathilda Mid in Season 43, and what team comps pair best with her?',
  },
  {
    id: 'silvanna-weakness-tank',
    name: 'Silvanna Anti-Carry Cage Tank (Weakness Finder)',
    category: 'unique_build',
    categoryLabel: 'Unique Build',
    accent: '#00E5FF',
    coreHeroes: ['Silvanna (Roam / EXP)'],
    roleLane: 'Roam / EXP Tank',
    whyS43UnlocksIt:
      '5m Jungle Protection + Stacking Adaptive ATK makes carry junglers (Joy, Lancelot, Freya) dominant — Silvanna’s S2 multi-hits inside Ult proc Weakness Finder (-50% MS & -30% ASPD).',
    keyBuild: ['Tough Boots', 'Thunder Belt', 'Dominance Ice', 'Antique Cuirass', 'Concentrated Energy', 'Immortality'],
    emblemAndSpell: 'Tank Emblem (Firmness / Tenacity / Weakness Finder) · Petrify or Vengeance',
    howToPlay:
      'Trap the enemy carry inside Imperial Justice, tap Petrify so S2 cannot be interrupted, and stack Thunder Belt + Weakness Finder to neutralize their DPS.',
    howToCounter:
      'Take Purify or Diggie to break Imperial Justice immediately, or interrupt her S2 channel with instant knock-up/stun.',
    aiPrompt: 'Why is Tank Silvanna with Weakness Finder + Thunder Belt strong in Season 43, and when should I pick Petrify vs Vengeance?',
  },
  {
    id: 'dori-lv2-turtle-trap',
    name: 'Dori (#134) Lv2 "Ring Trap" Turtle Rush',
    category: 'combo_strat',
    categoryLabel: 'Combo Strat',
    accent: '#A78BFA',
    coreHeroes: ['Dori (Mid)', 'Minotaur / Kalea / Fredrinn (Frontline)'],
    roleLane: 'Mid + Roam/JG Combo',
    whyS43UnlocksIt:
      'Dori has zero Lv4 Ult tax — her full S2 ring slow + Merry Mark burst + 30% MS kite is online at Lv2–3, crushing 2:00 Healing Turtle fights.',
    keyBuild: ['Arcane Boots', 'Genius Wand', 'Ice Queen Wand', 'Glowing Wand', 'Wishing Lantern', 'Winter Crown'],
    emblemAndSpell: 'Mage Emblem (Agility / Bargain Hunter / Impure Rage) · Sprint or Purify',
    howToPlay:
      'Have your frontline tank stun enemies right on Dori’s outer ring edge at 2:00 Turtle before the enemy Mid even unlocks their Lv4 Ult.',
    howToCounter:
      'Lock multi-dash assassins (Fanny, Ling, Hayabusa, Lancelot) who blink INSIDE Dori’s hollow ring center.',
    aiPrompt: 'How do we execute the Dori (#134) Lv2 Ring Trap Turtle Rush and what is her best Ice Queen Wand kite build?',
  },
  {
    id: 'freya-raidboss-stacker',
    name: 'Semi-Tank "Raid-Boss Stacker" Freya Jungle',
    category: 'unique_build',
    categoryLabel: 'Unique Build',
    accent: '#10B981',
    coreHeroes: ['Freya (Jungle / EXP)', 'Mathilda / Angela (Support)'],
    roleLane: 'Jungle / EXP Bruiser',
    whyS43UnlocksIt:
      'S43 5m Jungle Shield + permanent Stacking Max HP Blessing + Freya’s 70% S2 creep scaling let her farm safely and become an unkillable 1v3 bruiser by 10:00.',
    keyBuild: ['Tough Boots', 'War Axe', 'Thunder Belt', 'Endless Battle', 'Oracle', 'Immortality'],
    emblemAndSpell: 'Fighter Emblem (Firmness / Seasoned Hunter / Brave Smite) · Bloody Retribution',
    howToPlay:
      'Power-farm safely to 5:00, stack Max HP Jungle Blessing + Thunder Belt Hybrid DEF in skirmishes, and dive turrets with infinite S2 shields.',
    howToCounter:
      'Draft Esmeralda (steals Freya’s massive shields), Minsitthar (blocks S2 dashes), or Phoveus.',
    aiPrompt: 'Is Semi-Tank Thunder Belt + Bloody Retribution Freya better than Full-Damage Freya in Season 43?',
  },
  {
    id: 'zero-throw-comeback-pickoff',
    name: '"Zero-Throw" Anti-Comeback Pick-Off Shell',
    category: 'combo_strat',
    categoryLabel: 'Combo Strat',
    accent: '#FF2A5F',
    coreHeroes: ['Franco (Roam)', 'Popol & Kupa (Gold/JG)', 'Ruby (EXP)'],
    roleLane: '5-Man Macro Shell',
    whyS43UnlocksIt:
      'S43 lowered team comeback bounties (2,000g → 1,500g) — one messy 5v5 throw flips leads. Buffed Franco (95-mana Hook) + Popol (S1/S2 buff) + Ruby never coin-flip 5v5s.',
    keyBuild: ['Popol: Swift Boots · Windtalker · Malefic Roar · Sea Halberd · DHS · WoN'],
    emblemAndSpell: 'Franco: Support/Tank (Pull Yourself Together) · Flicker | Popol: Marksman (Weakness Finder)',
    howToPlay:
      'Control river vision with Popol’s S3 traps, hook 1 isolated target with Franco, melt a Golden Turret in 4 seconds, and reset without ever over-chasing.',
    howToCounter:
      'Draft heavy bush-check frontliners (Hylos, Grock, Barats) + Purify/Diggie and force decisive 5v5 Lord engages.',
    aiPrompt: 'How does the Franco + Popol & Kupa + Ruby zero-throw pick-off comp abuse Season 43 comeback bounties?',
  },
  {
    id: 'magic-bane-siege',
    name: 'Magic-Burst Bane Mid / Gold Siege Cannon',
    category: 'unique_build',
    categoryLabel: 'Unique Build',
    accent: '#38BDF8',
    coreHeroes: ['Bane (Mid / Gold / EXP)'],
    roleLane: 'Mid / Gold Flex',
    whyS43UnlocksIt:
      'Golden Turret & Flying Cloud reward massive turret siege + high-ground stall — Magic Bane’s S2 heals 60%+ HP while Shark Ult deletes reinforced towers & squishies.',
    keyBuild: ['Arcane Boots', 'Clock of Destiny', 'Lightning Truncheon', 'Holy Crystal', 'Divine Glaive', 'Winter Crown'],
    emblemAndSpell: 'Mage Emblem (Rupture / Bargain Hunter / Impure Rage) · Flicker',
    howToPlay:
      'Poke with S2 Venom, drop Shark Ult directly onto Golden Turrets or choke points, and bait assassin dives with massive S2 heal + Winter Crown.',
    howToCounter:
      'Build early Sea Halberd / Glowing Wand anti-heal and dive him while S2 is on cooldown.',
    aiPrompt: 'When should I run Magic-Burst Bane vs Physical Bane in Season 43, especially on Golden Turret?',
  },
  {
    id: 'karrie-bruiser-tankmelter',
    name: 'Bruiser Hybrid-Tank Karrie (Unkillable Shredder)',
    category: 'anti_meta',
    categoryLabel: 'Anti-Meta Counter',
    accent: '#10B981',
    coreHeroes: ['Karrie (Gold)'],
    roleLane: 'Gold Lane',
    whyS43UnlocksIt:
      'S43 fixed Karrie’s S2 level-scaling bug + buffed EXP Fighters & Max HP Jungle Blessings — Hybrid-Tank Karrie survives dive while still shredding 10k-HP frontliners via True Damage.',
    keyBuild: ['Tough Boots', 'Thunder Belt', 'Golden Staff', 'Endless Battle', "Queen's Wings", 'Immortality'],
    emblemAndSpell: 'Marksman Emblem (Firmness / Tenacity / Weakness Finder) · Vengeance or Purify',
    howToPlay:
      'Stack Thunder Belt true-damage procs off S2 dashes, tank assassin dive with Queen’s Wings + Vengeance, and melt enemy EXP/Tank frontlines.',
    howToCounter:
      'Outrange her with long-range artillery (Pharsa, Xavier, Layla, Beatrix Sniper) so she cannot freely auto-attack.',
    aiPrompt: 'Why does Hybrid-Tank Thunder Belt Karrie work so well into Season 43 EXP fighters and Max HP junglers?',
  },
  {
    id: 'badang-thunderbelt-roam',
    name: 'Badang Tank Roam (Infinite Thunder Belt + Weakness)',
    category: 'unique_build',
    categoryLabel: 'Unique Build',
    accent: '#F5B700',
    coreHeroes: ['Badang (Roam / EXP)'],
    roleLane: 'Roam Tank',
    whyS43UnlocksIt:
      'With Lv1 invade Roams nerfed by 5m Jungle Protection, Badang Tank Roam scales safely by stacking Thunder Belt & Weakness Finder off S1 fist waves while trapping divers in S2 walls.',
    keyBuild: ['Tough Boots', 'Thunder Belt', 'Dominance Ice', 'Antique Cuirass', "Athena's Shield", 'Immortality'],
    emblemAndSpell: 'Tank Emblem (Agility / Tenacity / Weakness Finder) · Flicker',
    howToPlay:
      'Spam S1 to stack Thunder Belt safely in lane/river, then Flicker-S2 wall-pin enemy carry junglers or immobile mages (Dori/Zhuxin) during 6:00–14:00 clashes.',
    howToCounter:
      'Pick dash-through-wall heroes (Fanny, Ling, Joy, Benedetta) or Purify/Diggie to escape S2 Fist Break.',
    aiPrompt: 'How do you play Tank Roam Badang with Thunder Belt + Weakness Finder in Season 43?',
  },
  {
    id: 'edith-gold-anti-dive',
    name: 'Edith Gold Lane Flex (Anti-Dive Starlium Counter)',
    category: 'anti_meta',
    categoryLabel: 'Anti-Meta Counter',
    accent: '#00E5FF',
    coreHeroes: ['Edith (Gold / EXP)'],
    roleLane: 'Gold Lane Flex',
    whyS43UnlocksIt:
      '810 GPM Gold Lane lets Edith hit Thunder Belt + Starlium Scythe lightning fast — she baits S43 Assassin dives (Joy/Lancelot/Hayabusa), absorbs full burst, and 3-shots them in Ult.',
    keyBuild: ['Tough Boots', 'Thunder Belt', 'Starlium Scythe', 'Dominance Ice', "Athena's Shield", 'Immortality'],
    emblemAndSpell: 'Tank Emblem (Firmness / Tenacity / Weakness Finder) · Vengeance or Inspire',
    howToPlay:
      'Build Wrath bar by tanking enemy engage, then pop Vengeance + Primal Wrath to turn into a life-stealing, true-damage Marksman.',
    howToCounter:
      'Avoid hitting Edith while she has high Wrath and burst her with long-range poke or anti-heal before she transforms.',
    aiPrompt: 'When is Edith Gold Lane Flex with Starlium Scythe + Thunder Belt the best pick in Season 43?',
  },
  {
    id: 'chip-luoyi-double-global',
    name: 'Chip + Luo Yi Double-Global "Instant 5v1" Collapse',
    category: 'combo_strat',
    categoryLabel: 'Combo Strat',
    accent: '#A78BFA',
    coreHeroes: ['Chip (Roam)', 'Luo Yi (Mid)', 'Popol & Kupa / Claude (Gold)'],
    roleLane: 'Global Macro Comp',
    whyS43UnlocksIt:
      'On Golden Turret & Flying Cloud, pairing Chip’s Shortcut portals with Luo Yi’s Diversion lets your 5-man instantly collapse on any sidelaner, melt a Golden Turret, and port back to Lord.',
    keyBuild: ['Chip: Tough Boots · Dominance Ice · Athena · Cuirass · Oracle · Immortality'],
    emblemAndSpell: 'Chip: Tank (Pull Yourself Together) · Flicker | Luo Yi: Mage (Impure Rage) · Flicker',
    howToPlay:
      'Alternate Chip Portal and Luo Yi Ult every 45 seconds so the enemy side-laners can never safely push past river.',
    howToCounter:
      'Draft strong disengage (Akai, Tigreal, Diggie) and keep Revealing Wisps / lane vision so flanks are spotted early.',
    aiPrompt: 'How do you execute and counter the Chip + Luo Yi Double-Global collapse on Golden Turret & Flying Cloud?',
  },
  {
    id: 'ruby-exp-co-carry',
    name: 'Immortal Spell-Vamp Ruby EXP Co-Carry',
    category: 'unique_build',
    categoryLabel: 'Unique Build',
    accent: '#FF2A5F',
    coreHeroes: ['Ruby (EXP / Roam / Gold)'],
    roleLane: 'EXP Lane',
    whyS43UnlocksIt:
      'S43 fluidity buff + EXP Lane yield & skill-level scaling let Ruby hit Lv8–11 right alongside the Jungler — War Axe + Oracle + Brave Smite makes her virtually unkillable.',
    keyBuild: ['Tough Boots', 'War Axe', 'Thunder Belt', 'Oracle', 'Dominance Ice', "Queen's Wings"],
    emblemAndSpell: 'Fighter Emblem (Firmness / Festival of Blood / Brave Smite) · Flicker or Vengeance',
    howToPlay:
      'Freeze early EXP wave for level lead, weave dashes between every skill to stack Thunder Belt, and turn 1st/2nd Turtle fights with Flicker-Ult multi-hooks.',
    howToCounter:
      'Lock Baxia (built-in anti-heal), Phoveus (resets off every Ruby passive dash!), or Minsitthar.',
    aiPrompt: 'What is the highest-winrate Season 43 EXP Ruby build and how do I play around Phoveus/Baxia?',
  },
  {
    id: 'faramis-second-life-brawl',
    name: 'Faramis + Double-Frontline "Second-Life" Lord Brawl',
    category: 'anti_meta',
    categoryLabel: 'Anti-Meta Counter',
    accent: '#38BDF8',
    coreHeroes: ['Faramis (Mid / Roam)', 'Minotaur / Fredrinn', 'Ruby / Lukas'],
    roleLane: 'Mid / Roam Utility',
    whyS43UnlocksIt:
      'S43 shorter mid-game respawns + 1,500g comeback bounties + Cult Altar revive mean you win every 8:00–14:00 objective pit fight even from behind — especially on Flying Cloud!',
    keyBuild: ['Magic Shoes', 'Enchanted Talisman', 'Glowing Wand', 'Fleeting Time', 'Holy Crystal', 'Winter Crown'],
    emblemAndSpell: 'Mage Emblem (Agility / Pull Yourself Together / Impure Rage) · Flicker or Purify',
    howToPlay:
      'Force tight river/Lord pit fights, pop Cult Altar right as enemy burst lands, and chain Fleeting Time resets into nonstop objective pushes.',
    howToCounter:
      'Draft Valentina (steals Cult Altar!) or disengage resetters (Akai, Valir) to wait out Cult Altar’s duration.',
    aiPrompt: 'Why is Faramis + Double-Frontline so strong with Season 43 shorter respawns and 1,500g comeback bounties?',
  },
];

export function computeS43BreakoutHeroes(
  heroes: Hero[],
  laneFilter: Lane | 'ALL' = 'ALL',
  limit = 12
): PredictedBreakoutHero[] {
  const scored: PredictedBreakoutHero[] = [];

  for (const hero of heroes) {
    if (DIRECT_S43_NERFS.has(hero.id)) continue;
    const primaryLane = hero.lanes[0] ?? 'Mid';
    if (laneFilter !== 'ALL' && !hero.lanes.includes(laneFilter)) continue;

    const mg = hero.stats.mythical_glory;
    const proContest = hero.proTournament?.contestRate ?? 0;
    const baseScore = (mg.powerIndex ?? 60) * 0.55 + Math.min(18, proContest * 0.22) + (mg.winRate - 48) * 1.4;

    const direct = DIRECT_S43_BUFF_REASONS[hero.id];
    let bonus = 0;
    let category: PredictedBreakoutHero['category'] = 'indirect_winner';
    let categoryLabel = 'S43 Battlefield Winner';
    let whyExcel = '';

    if (direct) {
      bonus = direct.bonus;
      category = hero.id === 'dori' ? 'new' : 'direct_buff';
      categoryLabel = hero.id === 'dori' ? 'New Hero #134' : 'Direct S43 Buff';
      whyExcel = direct.reason;
    } else if (
      hero.lanes.includes('Jungle') &&
      (hero.roles.includes('Assassin') || hero.attributes.mobility >= 78) &&
      hero.powerSpikes.mid >= 82
    ) {
      bonus = 12;
      whyExcel = 'Indirect Winner: 5m Jungle Protection guarantees safe Lv4 + Stacking Adaptive ATK scaling.';
    } else if (
      hero.lanes.includes('EXP') &&
      hero.roles.includes('Fighter') &&
      hero.powerSpikes.mid >= 80
    ) {
      bonus = 11;
      whyExcel = 'Indirect Winner: S43 EXP yield & skill-level scaling buff accelerates 4:00–10:00 raid-boss spike.';
    } else if (
      hero.lanes.includes('Mid') &&
      (hero.tags.includes('Poke-Zone') || hero.tags.includes('Wombo-Combo') || hero.attributes.cc >= 76)
    ) {
      bonus = 9;
      whyExcel = 'Indirect Winner: Excels in faster 6:00–14:00 mid-game skirmishes & Dori outer-ring meta.';
    } else if (
      hero.lanes.includes('Gold') &&
      hero.roles.includes('Marksman') &&
      (hero.powerSpikes.late >= 86 || hero.powerSpikes.mid >= 84)
    ) {
      bonus = 8;
      whyExcel = 'Indirect Winner: 810 GPM Siege economy + 1,500g comeback bounties + Masha nerf open Gold lane.';
    } else if (
      hero.lanes.includes('Roam') &&
      (hero.tags.includes('Pick-Off') || hero.tags.includes('Healer') || hero.tags.includes('Shield-Sustain'))
    ) {
      bonus = 8;
      whyExcel = 'Indirect Winner: Replaces Lv1 invade roamers with mid-game peel & pick-off tempo.';
    } else {
      continue;
    }

    const breakoutScore = Math.min(99, Math.round(baseScore + bonus));
    const projectedTier: PredictedBreakoutHero['projectedTier'] =
      breakoutScore >= 86 ? 'SS+' : breakoutScore >= 78 ? 'SS' : 'S+';

    scored.push({
      hero,
      primaryLane: laneFilter === 'ALL' ? primaryLane : laneFilter,
      breakoutScore,
      category,
      categoryLabel,
      whyExcel,
      projectedTier,
    });
  }

  return scored
    .sort((a, b) => {
      // Slightly prioritize direct S43 new/buffed heroes when scores are close
      const aBoost = a.category === 'new' ? 4 : a.category === 'direct_buff' ? 2.5 : 0;
      const bBoost = b.category === 'new' ? 4 : b.category === 'direct_buff' ? 2.5 : 0;
      return b.breakoutScore + bBoost - (a.breakoutScore + aBoost);
    })
    .slice(0, limit);
}
