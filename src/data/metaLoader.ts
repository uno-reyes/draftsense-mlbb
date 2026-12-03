import type {
  BanMode,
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
    id: 'mythical_glory',
    label: 'Mythical Glory+',
    shortLabel: 'Glory+',
    description: 'High-ELO ranked telemetry (50+ Stars) — mechanical assassins & macro roams dominate.',
  },
  {
    id: 'legend_mythic',
    label: 'Legend / Mythic',
    shortLabel: 'Legend–Mythic',
    description: 'Mid-to-high ladder meta — reliable teamfight tanks, sustain fighters & burst mages shine.',
  },
  {
    id: 'pro_meta',
    label: 'Pro / Tournament',
    shortLabel: 'Pro Meta',
    description: 'MPL / M-Series coordinated 5-man meta — global rotations, flex picks & draft counters.',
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

export function getDraftSequence(banMode: BanMode): DraftStep[] {
  if (banMode === 6) {
    return [
      { stepNumber: 1, type: 'ban', side: 'blue', index: 0, label: 'Blue Ban 1' },
      { stepNumber: 2, type: 'ban', side: 'red', index: 0, label: 'Red Ban 1' },
      { stepNumber: 3, type: 'ban', side: 'blue', index: 1, label: 'Blue Ban 2' },
      { stepNumber: 4, type: 'ban', side: 'red', index: 1, label: 'Red Ban 2' },
      { stepNumber: 5, type: 'ban', side: 'blue', index: 2, label: 'Blue Ban 3' },
      { stepNumber: 6, type: 'ban', side: 'red', index: 2, label: 'Red Ban 3' },
      { stepNumber: 7, type: 'pick', side: 'blue', index: 0, label: 'Blue Pick 1' },
      { stepNumber: 8, type: 'pick', side: 'red', index: 0, label: 'Red Pick 1' },
      { stepNumber: 9, type: 'pick', side: 'red', index: 1, label: 'Red Pick 2' },
      { stepNumber: 10, type: 'pick', side: 'blue', index: 1, label: 'Blue Pick 2' },
      { stepNumber: 11, type: 'pick', side: 'blue', index: 2, label: 'Blue Pick 3' },
      { stepNumber: 12, type: 'pick', side: 'red', index: 2, label: 'Red Pick 3' },
      { stepNumber: 13, type: 'pick', side: 'red', index: 3, label: 'Red Pick 4' },
      { stepNumber: 14, type: 'pick', side: 'blue', index: 3, label: 'Blue Pick 4' },
      { stepNumber: 15, type: 'pick', side: 'blue', index: 4, label: 'Blue Pick 5' },
      { stepNumber: 16, type: 'pick', side: 'red', index: 4, label: 'Red Pick 5' },
    ];
  }

  // Standard 10-Ban Mythical Honor+ / MPL Tournament Draft Order
  return [
    { stepNumber: 1, type: 'ban', side: 'blue', index: 0, label: 'Phase 1 · Blue Ban 1' },
    { stepNumber: 2, type: 'ban', side: 'red', index: 0, label: 'Phase 1 · Red Ban 1' },
    { stepNumber: 3, type: 'ban', side: 'blue', index: 1, label: 'Phase 1 · Blue Ban 2' },
    { stepNumber: 4, type: 'ban', side: 'red', index: 1, label: 'Phase 1 · Red Ban 2' },
    { stepNumber: 5, type: 'ban', side: 'blue', index: 2, label: 'Phase 1 · Blue Ban 3' },
    { stepNumber: 6, type: 'ban', side: 'red', index: 2, label: 'Phase 1 · Red Ban 3' },
    { stepNumber: 7, type: 'pick', side: 'blue', index: 0, label: 'Phase 1 · Blue Pick 1' },
    { stepNumber: 8, type: 'pick', side: 'red', index: 0, label: 'Phase 1 · Red Pick 1' },
    { stepNumber: 9, type: 'pick', side: 'red', index: 1, label: 'Phase 1 · Red Pick 2' },
    { stepNumber: 10, type: 'pick', side: 'blue', index: 1, label: 'Phase 1 · Blue Pick 2' },
    { stepNumber: 11, type: 'pick', side: 'blue', index: 2, label: 'Phase 1 · Blue Pick 3' },
    { stepNumber: 12, type: 'pick', side: 'red', index: 2, label: 'Phase 1 · Red Pick 3' },
    { stepNumber: 13, type: 'ban', side: 'red', index: 3, label: 'Phase 2 · Red Ban 4' },
    { stepNumber: 14, type: 'ban', side: 'blue', index: 3, label: 'Phase 2 · Blue Ban 4' },
    { stepNumber: 15, type: 'ban', side: 'red', index: 4, label: 'Phase 2 · Red Ban 5' },
    { stepNumber: 16, type: 'ban', side: 'blue', index: 4, label: 'Phase 2 · Blue Ban 5' },
    { stepNumber: 17, type: 'pick', side: 'red', index: 3, label: 'Phase 2 · Red Pick 4' },
    { stepNumber: 18, type: 'pick', side: 'blue', index: 3, label: 'Phase 2 · Blue Pick 4' },
    { stepNumber: 19, type: 'pick', side: 'blue', index: 4, label: 'Phase 2 · Blue Pick 5' },
    { stepNumber: 20, type: 'pick', side: 'red', index: 4, label: 'Phase 2 · Red Pick 5' },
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
