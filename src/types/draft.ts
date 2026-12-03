export type Lane = 'EXP' | 'Jungle' | 'Mid' | 'Gold' | 'Roam';

export type HeroRole =
  | 'Tank'
  | 'Fighter'
  | 'Assassin'
  | 'Mage'
  | 'Marksman'
  | 'Support';

export type DamageType = 'Physical' | 'Magic' | 'Hybrid' | 'True';

export type RankBracket = 'mythical_glory' | 'legend_mythic' | 'pro_meta';

export type Tier = 'SS' | 'S' | 'A' | 'B' | 'Trap';

export type TeamSide = 'blue' | 'red';

export type BanMode = 6 | 10;

export type AppMode = 'arena' | 'soloq';

export type PickOrder = 1 | 2 | 3 | 4 | 5;

export type SoloQStage = 'blind_early' | 'mid_draft' | 'late_counter';

export type SoloQVerdict =
  | 'Safe Blind Pick'
  | 'Hard Counter Pick'
  | 'Comp Fixer'
  | 'Solo Carry'
  | 'Meta Staple'
  | 'Risky Blind Pick';

export interface SoloQPickContext {
  side: TeamSide;
  pickOrder: PickOrder;
  globalTurn: number;
  stage: SoloQStage;
  stageLabel: string;
  stageAdvice: string;
  enemiesBeforeCount: number;
  hiddenEnemiesAfterCount: number;
  alliesBeforeCount: number;
  allyTurnsBefore: number[];
  enemyTurnsBefore: number[];
}

export interface SoloQRecommendation {
  hero: Hero;
  totalScore: number;
  metaScore: number;
  blindSafetyScore: number;
  counterScore: number;
  synergyScore: number;
  carryScore: number;
  isTrap: boolean;
  isFlex: boolean;
  verdict: SoloQVerdict;
  reasons: string[];
  countersMatched: string[];
  openThreats: string[];
  bannedCounters: string[];
  fillsGap: string | null;
}

export interface SoloQBanSuggestion {
  hero: Hero;
  reason: string;
  banRate: number;
  winRate: number;
}

export type HeroTag =
  | 'Anti-Dash'
  | 'High-Mobility'
  | 'Hard-Engage'
  | 'Anti-Heal'
  | 'Tank-Shredder'
  | 'Global-Macro'
  | 'Cleanse'
  | 'Healer'
  | 'Split-Push'
  | 'Pick-Off'
  | 'Wombo-Combo'
  | 'Hypercarry'
  | 'Poke-Zone'
  | 'Shield-Sustain'
  | 'Backline-Dive'
  | 'Anti-Projectile'
  | 'Objective-Secure';

export interface BracketStats {
  winRate: number;
  pickRate: number;
  banRate: number;
  tier: Tier;
}

export interface HeroAttributes {
  burst: number;
  sustainedDps: number;
  cc: number;
  frontline: number;
  mobility: number;
  sustain: number;
  objective: number;
}

export interface PowerSpikes {
  early: number;
  mid: number;
  late: number;
}

export interface Hero {
  id: string;
  name: string;
  title: string;
  initials: string;
  roles: HeroRole[];
  lanes: Lane[];
  damageType: DamageType;
  accentColor: string;
  avatarUrl?: string;
  stats: Record<RankBracket, BracketStats>;
  attributes: HeroAttributes;
  powerSpikes: PowerSpikes;
  tags: HeroTag[];
  strongAgainst: string[];
  weakAgainst: string[];
  synergiesWith: string[];
  counterItems: string[];
}

export interface MetaDataset {
  schemaVersion: string;
  patchVersion: string;
  lastUpdated: string;
  source: string;
  heroes: Hero[];
}

export interface DraftSlot {
  slotIndex: number;
  lane: Lane;
  heroId: string | null;
}

export type ActiveTarget =
  | { type: 'pick'; side: TeamSide; index: number }
  | { type: 'ban'; side: TeamSide; index: number }
  | null;

export interface DraftStep {
  stepNumber: number;
  type: 'ban' | 'pick';
  side: TeamSide;
  index: number;
  label: string;
}

export interface TeamPillars {
  frontlineSustain: number;
  hardCC: number;
  dpsBalance: number;
  damageSplit: number;
  tempoScaling: number;
}

export interface PairwiseMatchup {
  blueHeroId: string;
  blueHeroName: string;
  redHeroId: string;
  redHeroName: string;
  advantageSide: TeamSide;
  magnitude: number;
  reason: string;
}

export interface TeamWarning {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
}

export interface ComponentBreakdown {
  metaScoreBlue: number;
  metaScoreRed: number;
  metaDeltaWeighted: number;
  counterScoreBlue: number;
  counterScoreRed: number;
  counterDeltaWeighted: number;
  compScoreBlue: number;
  compScoreRed: number;
  compDeltaWeighted: number;
}

export interface DraftAnalysisResult {
  blueWinProb: number;
  redWinProb: number;
  confidence: number;
  favoredSide: TeamSide | 'even';
  blueHeroCount: number;
  redHeroCount: number;
  components: ComponentBreakdown;
  bluePillars: TeamPillars;
  redPillars: TeamPillars;
  keyMatchups: PairwiseMatchup[];
  blueWarnings: TeamWarning[];
  redWarnings: TeamWarning[];
  blueDamageMix: { physical: number; magic: number; trueDmg: number };
  redDamageMix: { physical: number; magic: number; trueDmg: number };
}

export interface PickRecommendation {
  hero: Hero;
  totalScore: number;
  metaScore: number;
  counterScore: number;
  synergyScore: number;
  isTrap: boolean;
  reasons: string[];
  countersMatched: string[];
  fillsGap: string | null;
}

export interface LineupArchetype {
  name: string;
  shortLabel: string;
  description: string;
  signatureTraits: string[];
  accent: string;
}

export interface PowerPhaseComparison {
  phase: 'early' | 'mid' | 'late';
  label: string;
  timeWindow: string;
  blueScore: number;
  redScore: number;
  delta: number;
  leader: TeamSide | 'even';
  note: string;
}

export interface TacticalBullet {
  category: 'win_condition' | 'key_threat' | 'execution';
  title: string;
  body: string;
  highlightHero?: string;
  recommendedItems?: string[];
}

export interface TacticalReportData {
  blueArchetype: LineupArchetype;
  redArchetype: LineupArchetype;
  powerTimeline: PowerPhaseComparison[];
  headline: string;
  summary: string;
  tactics: TacticalBullet[];
}

export interface DeepCoachLaneNote {
  lane: Lane;
  blueHero: string;
  redHero: string;
  edge: TeamSide | 'even';
  advice: string;
}

export interface DeepCoachResponse {
  source: 'gemini' | 'builtin';
  modelUsed: string;
  generatedAt: string;
  executiveSummary: string;
  laneMatchups: DeepCoachLaneNote[];
  macroGameplan: {
    early: string;
    mid: string;
    late: string;
  };
  itemizationPriorities: {
    forBlue: string[];
    forRed: string[];
  };
  draftAdjustmentNote: string;
}
