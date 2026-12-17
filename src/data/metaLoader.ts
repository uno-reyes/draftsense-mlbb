import type {
  BanMode,
  DraftSequenceMode,
  DraftStep,
  Lane,
  MetaDataset,
  RankBracket,
} from '../types/draft';

export const LANES: Lane[] = ['EXP', 'Jungle', 'Mid', 'Gold', 'Roam'];

export const BRACKET_OPTIONS: {
  id: RankBracket;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'mythic_below',
    label: 'Mythic & Below',
    shortLabel: 'Mythic & Below',
    description: 'Epic / Legend / Mythic Honor climbing meta — favors forgiving teamfight carries, solo-carry consistency & lower mechanical tax.',
  },
  {
    id: 'mythical_glory',
    label: 'Glory+ (Live)',
    shortLabel: 'Glory+ Live',
    description: 'Live 1d+7d Mythical Glory+ (50+ Stars) telemetry fused with 4-region MPL meta for fast patch shifts.',
  },
  {
    id: 'legend_mythic',
    label: 'Glory+ (7d Stable)',
    shortLabel: 'Glory+ 7d',
    description: '7-day Mythical Glory+ stability (filters 1-day spikes) — emphasizes proven consistent win rates.',
  },
  {
    id: 'pro_meta',
    label: 'Pro / MPL Meta',
    shortLabel: 'Pro Meta',
    description: 'Coordinated 5-man 4-region MPL (ID/PH/MY/KH) tournament meta + Glory+ high-rank data.',
  },
];

export interface QuickFillPreset {
  name: string;
  subtitle: string;
  blueBans: string[];
  redBans: string[];
  bluePicks: { lane: Lane; heroId: string }[];
  redPicks: { lane: Lane; heroId: string }[];
}

export const QUICK_FILL_PRESETS: QuickFillPreset[] = [
  {
    name: 'MPL Grand Finals — Wombo-Combo vs Hyper-Dive',
    subtitle: 'Blue Teamfight Control vs Red High-Mobility Snowball',
    blueBans: ['fanny', 'zhuxin', 'suyou', 'chip', 'mathilda'],
    redBans: ['hayabusa', 'harith', 'hylos', 'luo_yi', 'granger'],
    bluePicks: [
      { lane: 'EXP', heroId: 'terizla' },
      { lane: 'Jungle', heroId: 'fredrinn' },
      { lane: 'Mid', heroId: 'aurora' },
      { lane: 'Gold', heroId: 'claude' },
      { lane: 'Roam', heroId: 'khufra' },
    ],
    redPicks: [
      { lane: 'EXP', heroId: 'arlott' },
      { lane: 'Jungle', heroId: 'ling' },
      { lane: 'Mid', heroId: 'valentina' },
      { lane: 'Gold', heroId: 'moskov' },
      { lane: 'Roam', heroId: 'angela' },
    ],
  },
  {
    name: 'Anti-Dash Lockdown vs Global Dive',
    subtitle: 'Blue Phoveus/Minsitthar Counter Draft vs Red Dash Comp',
    blueBans: ['zhuxin', 'diggie', 'chip', 'fanny', 'karrie'],
    redBans: ['suyou', 'mathilda', 'hylos', 'tigreal', 'granger'],
    bluePicks: [
      { lane: 'EXP', heroId: 'phoveus' },
      { lane: 'Jungle', heroId: 'alpha' },
      { lane: 'Mid', heroId: 'luo_yi' },
      { lane: 'Gold', heroId: 'beatrix' },
      { lane: 'Roam', heroId: 'minsitthar' },
    ],
    redPicks: [
      { lane: 'EXP', heroId: 'benedetta' },
      { lane: 'Jungle', heroId: 'joy' },
      { lane: 'Mid', heroId: 'novaria' },
      { lane: 'Gold', heroId: 'harith' },
      { lane: 'Roam', heroId: 'gatotkaca' },
    ],
  },
  {
    name: 'Protect-the-Carry vs Early Brawl Snowball',
    subtitle: 'Blue Late-Game Tank-Shred vs Red Tempo Invade',
    blueBans: ['fanny', 'hayabusa', 'khaleed', 'chip', 'baxia'],
    redBans: ['zhuxin', 'mathilda', 'harith', 'lolita', 'suyou'],
    bluePicks: [
      { lane: 'EXP', heroId: 'edith' },
      { lane: 'Jungle', heroId: 'fredrinn' },
      { lane: 'Mid', heroId: 'faramis' },
      { lane: 'Gold', heroId: 'karrie' },
      { lane: 'Roam', heroId: 'diggie' },
    ],
    redPicks: [
      { lane: 'EXP', heroId: 'yu_zhong' },
      { lane: 'Jungle', heroId: 'julian' },
      { lane: 'Mid', heroId: 'vexana' },
      { lane: 'Gold', heroId: 'bruno' },
      { lane: 'Roam', heroId: 'tigreal' },
    ],
  },
  {
    name: 'Mythic Glory Punisher — Meta Draft vs Trap Picks',
    subtitle: 'Shows how disciplined Meta + Anti-Projectile counters popular Trap Picks',
    blueBans: ['zhuxin', 'suyou', 'fanny', 'mathilda', 'hylos'],
    redBans: ['hayabusa', 'granger', 'chip', 'tigreal', 'harith'],
    bluePicks: [
      { lane: 'EXP', heroId: 'khaleed' },
      { lane: 'Jungle', heroId: 'ling' },
      { lane: 'Mid', heroId: 'luo_yi' },
      { lane: 'Gold', heroId: 'moskov' },
      { lane: 'Roam', heroId: 'lolita' },
    ],
    redPicks: [
      { lane: 'EXP', heroId: 'zilong' },
      { lane: 'Jungle', heroId: 'yin' },
      { lane: 'Mid', heroId: 'vexana' },
      { lane: 'Gold', heroId: 'hanabi' },
      { lane: 'Roam', heroId: 'franco' },
    ],
  },
];

export function getDraftSequence(
  banMode: BanMode,
  sequenceMode: DraftSequenceMode = 'custom'
): DraftStep[] {
  // 1. CUSTOM LOBBY SEQUENCE (Standard In-Game Custom Draft Pick / Ranked Style:
  //    All Bans upfront [6B = 3+3, 10B = 5+5] -> Continuous 1-2-2-2-2-1 Snake Picks)
  if (sequenceMode === 'custom' || sequenceMode === 'ranked') {
    const bansPerSide = banMode === 6 ? 3 : 5;
    const steps: DraftStep[] = [];
    let num = 1;

    for (let i = 0; i < bansPerSide; i++) {
      steps.push({
        stepNumber: num++,
        phase: 'ban1',
        type: 'ban',
        side: 'blue',
        index: i,
        label: `Custom Ban · Blue B${i + 1}`,
        shortLabel: `B-B${i + 1}`,
      });
      steps.push({
        stepNumber: num++,
        phase: 'ban1',
        type: 'ban',
        side: 'red',
        index: i,
        label: `Custom Ban · Red B${i + 1}`,
        shortLabel: `R-B${i + 1}`,
      });
    }

    const pickOrder: { side: 'blue' | 'red'; index: number; label: string; shortLabel: string }[] = [
      { side: 'blue', index: 0, label: 'Custom Pick · Blue S1 (First Pick)', shortLabel: 'B-S1' },
      { side: 'red', index: 0, label: 'Custom Pick · Red S1', shortLabel: 'R-S1' },
      { side: 'red', index: 1, label: 'Custom Pick · Red S2', shortLabel: 'R-S2' },
      { side: 'blue', index: 1, label: 'Custom Pick · Blue S2', shortLabel: 'B-S2' },
      { side: 'blue', index: 2, label: 'Custom Pick · Blue S3', shortLabel: 'B-S3' },
      { side: 'red', index: 2, label: 'Custom Pick · Red S3', shortLabel: 'R-S3' },
      { side: 'red', index: 3, label: 'Custom Pick · Red S4', shortLabel: 'R-S4' },
      { side: 'blue', index: 3, label: 'Custom Pick · Blue S4', shortLabel: 'B-S4' },
      { side: 'blue', index: 4, label: 'Custom Pick · Blue S5', shortLabel: 'B-S5' },
      { side: 'red', index: 4, label: 'Custom Pick · Red S5 (Last Counter)', shortLabel: 'R-S5' },
    ];

    for (const p of pickOrder) {
      steps.push({
        stepNumber: num++,
        phase: 'pick1',
        type: 'pick',
        ...p,
      });
    }

    return steps;
  }

  // 2. TOURNAMENT LOBBY SEQUENCE (Official MPL / M-Series 2-Phase Alternating Ban-Pick!)
  if (banMode === 6) {
    // 6-Ban Tournament Lobby (4 Phase-1 Bans -> 6 Picks -> 2 Phase-2 Bans Red First -> 4 Picks Red First)
    return [
      { stepNumber: 1, phase: 'ban1', type: 'ban', side: 'blue', index: 0, label: 'Phase 1 · Blue Ban 1', shortLabel: 'B-B1' },
      { stepNumber: 2, phase: 'ban1', type: 'ban', side: 'red', index: 0, label: 'Phase 1 · Red Ban 1', shortLabel: 'R-B1' },
      { stepNumber: 3, phase: 'ban1', type: 'ban', side: 'blue', index: 1, label: 'Phase 1 · Blue Ban 2', shortLabel: 'B-B2' },
      { stepNumber: 4, phase: 'ban1', type: 'ban', side: 'red', index: 1, label: 'Phase 1 · Red Ban 2', shortLabel: 'R-B2' },
      { stepNumber: 5, phase: 'pick1', type: 'pick', side: 'blue', index: 0, label: 'Phase 1 · Blue Pick 1', shortLabel: 'B-S1' },
      { stepNumber: 6, phase: 'pick1', type: 'pick', side: 'red', index: 0, label: 'Phase 1 · Red Pick 1', shortLabel: 'R-S1' },
      { stepNumber: 7, phase: 'pick1', type: 'pick', side: 'red', index: 1, label: 'Phase 1 · Red Pick 2', shortLabel: 'R-S2' },
      { stepNumber: 8, phase: 'pick1', type: 'pick', side: 'blue', index: 1, label: 'Phase 1 · Blue Pick 2', shortLabel: 'B-S2' },
      { stepNumber: 9, phase: 'pick1', type: 'pick', side: 'blue', index: 2, label: 'Phase 1 · Blue Pick 3', shortLabel: 'B-S3' },
      { stepNumber: 10, phase: 'pick1', type: 'pick', side: 'red', index: 2, label: 'Phase 1 · Red Pick 3', shortLabel: 'R-S3' },
      { stepNumber: 11, phase: 'ban2', type: 'ban', side: 'red', index: 2, label: 'Phase 2 · Red Ban 3', shortLabel: 'R-B3' },
      { stepNumber: 12, phase: 'ban2', type: 'ban', side: 'blue', index: 2, label: 'Phase 2 · Blue Ban 3', shortLabel: 'B-B3' },
      { stepNumber: 13, phase: 'pick2', type: 'pick', side: 'red', index: 3, label: 'Phase 2 · Red Pick 4', shortLabel: 'R-S4' },
      { stepNumber: 14, phase: 'pick2', type: 'pick', side: 'blue', index: 3, label: 'Phase 2 · Blue Pick 4', shortLabel: 'B-S4' },
      { stepNumber: 15, phase: 'pick2', type: 'pick', side: 'blue', index: 4, label: 'Phase 2 · Blue Pick 5', shortLabel: 'B-S5' },
      { stepNumber: 16, phase: 'pick2', type: 'pick', side: 'red', index: 4, label: 'Phase 2 · Red Pick 5', shortLabel: 'R-S5' },
    ];
  }

  // Official 10-Ban MPL / M-Series Tournament Lobby Order (6 Bans -> 6 Picks -> 4 Bans Red First -> 4 Picks Red First)
  return [
    { stepNumber: 1, phase: 'ban1', type: 'ban', side: 'blue', index: 0, label: 'Phase 1 · Blue Ban 1', shortLabel: 'B-B1' },
    { stepNumber: 2, phase: 'ban1', type: 'ban', side: 'red', index: 0, label: 'Phase 1 · Red Ban 1', shortLabel: 'R-B1' },
    { stepNumber: 3, phase: 'ban1', type: 'ban', side: 'blue', index: 1, label: 'Phase 1 · Blue Ban 2', shortLabel: 'B-B2' },
    { stepNumber: 4, phase: 'ban1', type: 'ban', side: 'red', index: 1, label: 'Phase 1 · Red Ban 2', shortLabel: 'R-B2' },
    { stepNumber: 5, phase: 'ban1', type: 'ban', side: 'blue', index: 2, label: 'Phase 1 · Blue Ban 3', shortLabel: 'B-B3' },
    { stepNumber: 6, phase: 'ban1', type: 'ban', side: 'red', index: 2, label: 'Phase 1 · Red Ban 3', shortLabel: 'R-B3' },
    { stepNumber: 7, phase: 'pick1', type: 'pick', side: 'blue', index: 0, label: 'Phase 1 · Blue Pick 1', shortLabel: 'B-S1' },
    { stepNumber: 8, phase: 'pick1', type: 'pick', side: 'red', index: 0, label: 'Phase 1 · Red Pick 1', shortLabel: 'R-S1' },
    { stepNumber: 9, phase: 'pick1', type: 'pick', side: 'red', index: 1, label: 'Phase 1 · Red Pick 2', shortLabel: 'R-S2' },
    { stepNumber: 10, phase: 'pick1', type: 'pick', side: 'blue', index: 1, label: 'Phase 1 · Blue Pick 2', shortLabel: 'B-S2' },
    { stepNumber: 11, phase: 'pick1', type: 'pick', side: 'blue', index: 2, label: 'Phase 1 · Blue Pick 3', shortLabel: 'B-S3' },
    { stepNumber: 12, phase: 'pick1', type: 'pick', side: 'red', index: 2, label: 'Phase 1 · Red Pick 3', shortLabel: 'R-S3' },
    { stepNumber: 13, phase: 'ban2', type: 'ban', side: 'red', index: 3, label: 'Phase 2 · Red Ban 4', shortLabel: 'R-B4' },
    { stepNumber: 14, phase: 'ban2', type: 'ban', side: 'blue', index: 3, label: 'Phase 2 · Blue Ban 4', shortLabel: 'B-B4' },
    { stepNumber: 15, phase: 'ban2', type: 'ban', side: 'red', index: 4, label: 'Phase 2 · Red Ban 5', shortLabel: 'R-B5' },
    { stepNumber: 16, phase: 'ban2', type: 'ban', side: 'blue', index: 4, label: 'Phase 2 · Blue Ban 5', shortLabel: 'B-B5' },
    { stepNumber: 17, phase: 'pick2', type: 'pick', side: 'red', index: 3, label: 'Phase 2 · Red Pick 4', shortLabel: 'R-S4' },
    { stepNumber: 18, phase: 'pick2', type: 'pick', side: 'blue', index: 3, label: 'Phase 2 · Blue Pick 4', shortLabel: 'B-S4' },
    { stepNumber: 19, phase: 'pick2', type: 'pick', side: 'blue', index: 4, label: 'Phase 2 · Blue Pick 5', shortLabel: 'B-S5' },
    { stepNumber: 20, phase: 'pick2', type: 'pick', side: 'red', index: 4, label: 'Phase 2 · Red Pick 5', shortLabel: 'R-S5' },
  ];
}

export async function loadMetaDataset(): Promise<MetaDataset> {
  const response = await fetch('/data/meta_heroes.json', {
    cache: 'no-cache',
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch meta_heroes.json (HTTP ${response.status})`);
  }
  const data = (await response.json()) as MetaDataset;
  if (!data || !Array.isArray(data.heroes) || data.heroes.length === 0) {
    throw new Error('Loaded meta_heroes.json contains no hero records.');
  }
  return data;
}

export function formatMetaTimestamp(isoString: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoString.trim())) {
    const [year, month, day] = isoString.trim().split('-').map(Number);
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(utcDate);
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);
}
