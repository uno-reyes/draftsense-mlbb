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
  'How does 5-minute Jungle Protection + Stacking Blessings change Season 43 drafting?',
  'How do I draft with and counter the new hero Dori (#134) in Mid Lane?',
  'Looking at the last 3 patches (S42 → 2.2.23 → S43), what meta is Moonton pushing for MPL & Glory+?',
  'Which EXP Laners and Junglers are the biggest sleeper winners in Season 43?',
] as const;
