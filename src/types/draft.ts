export type Lane = 'EXP' | 'Jungle' | 'Mid' | 'Gold' | 'Roam';

export type HeroRole =
  | 'Tank'
  | 'Fighter'
  | 'Assassin'
  | 'Mage'
  | 'Marksman'
  | 'Support';

export type DamageType = 'Physical' | 'Magic' | 'Hybrid' | 'True';

export type RankBracket = 'mythical_glory' | 'legend_mythic' | 'pro_meta' | 'mythic_below';

export type Tier = 'SS' | 'S' | 'A' | 'B' | 'Trap';

export type TeamSide = 'blue' | 'red';

export type BanMode = 6 | 10;

export type DraftSequenceMode = 'custom' | 'tournament' | 'ranked';

export type AppMode = 'arena' | 'soloq' | 'builds' | 'strategy' | 'patch';

export type MapVariantId =
  | 'healing_turtle'
  | 'golden_turret'
  | 'revealing_wisps'
  | 'flying_cloud'
  // Legacy 2025 Project NEXT annual map IDs kept for backward-compatible share links:
  | 'dangerous_grass'
  | 'broken_walls'
  | 'expanding_rivers';

export type StrategyEventId =
  | 'opening_spawns'
  | 'first_turtle'
  | 'gold_plates'
  | 'turret_midgame'
  | 'first_lord'
  | 'enhanced_lord'
  | 'evolved_lord';

export type HistoricalStrategyId =
  | 'ube_sustain'
  | 'one_three_one'
  | 'dive_pickoff'
  | 'split_four_one'
  | 'lv1_invade'
  | 'highground_scale';

export type TurretStance = 'offensive' | 'defensive';

export interface PredictedEnemyPick {
  hero: Hero;
  probability: number; // 0-100 %
  predictedLane: Lane;
  counterThreatScore: number;
  reasons: string[];
}

export interface EnemyLaneForecast {
  lane: Lane;
  candidates: PredictedEnemyPick[];
}

export interface HeroLaneCompatibility {
  lane: Lane;
  compatibilityPct: number; // 15-99 %
  tierLabel: 'Natural Meta' | 'Tournament Flex' | 'Viable Flex' | 'Situational' | 'Off-Meta Risk';
  isTournamentFlex: boolean;
  proNote: string;
}

export type StrategyTriangleId = 'group_up' | 'pick_off' | 'split_push';

export type CompArchetype5Id = 'poke' | 'engage' | 'split' | 'catch' | 'protect';

export type DesiredCompSelection = CompArchetype5Id | 'auto';

export interface CompOptionSuitability {
  compId: CompArchetype5Id;
  label: string;
  suitabilityPct: number;
  counterVsEnemyPct: number; // 0-99% pure counter matchup rating against predicted enemy comp
  enemyCounterScore: number;
  rosterDropFitPct: number;
  lockedPicksFitPct: number;
  verdict: 'Best Counter' | 'Strong Fit' | 'Playable' | 'Countered Risk';
  reason: string;
}

export interface HeroCompContribution {
  heroId: string;
  heroName: string;
  lane: Lane;
  side: TeamSide | 'open';
  affinities: Record<CompArchetype5Id, number>; // 0-100 across Poke, Engage, Split, Catch, Defend/Protect
  bestComp: CompArchetype5Id;
  bestCompPct: number;
  targetCompFitPct: number;
  contributionTitle: string;
  contributionDetail: string;
  targetContribution: string;
}

export interface CompRecommendedPick {
  heroId: string;
  heroName: string;
  lane: Lane;
  compFitPct: number;
  matchesTeamDrop: boolean;
  playerDropBadge: string | null;
  totalScore: number;
  contributionTitle: string;
  contributionDetail: string;
  reason: string;
}

export interface BiasedCoachPlaybook {
  yourSideLabel: string;
  enemySideLabel: string;
  headline: string;
  yourWinCondition: string;
  enemyWinCondition: string;
  howToDefeatEnemy: string;
  recommendedNextLane: Lane | null;
  recommendedNextLaneReason: string;
}

export interface EnemyCompPrediction {
  enemySide: TeamSide;
  predictedComp: CompArchetype5Id;
  predictedLabel: string;
  confidencePct: number;
  probabilities: Record<CompArchetype5Id, number>;
  clues: string[];
  counterComps: [CompArchetype5Id, CompArchetype5Id];
  counterHeadline: string;
  recommendedCounterHeroes: {
    heroId: string;
    heroName: string;
    lane: Lane;
    compStyle: CompArchetype5Id;
    reason: string;
  }[];
}

export interface CompMatrixMatchup {
  blueComp: CompArchetype5Id;
  redComp: CompArchetype5Id;
  winner: TeamSide | 'even';
  edgePts: number;
  headline: string;
  explanation: string;
}

export interface SlotRoleRule {
  code: string;
  side: TeamSide;
  type: 'ban' | 'pick';
  phase: 'phase1' | 'phase2';
  title: string;
  objective: string;
  doRule: string;
  avoidRule: string;
  isCurrentTurn: boolean;
  isYourTurn: boolean;
}

export type PlayerConfidenceLevel = 1 | 2 | 3 | 4 | 5;

export type PlayerMasteryTier = 'global' | 'local' | 'expert' | 'learning';

export type PlayerRecentForm = 'hot' | 'steady' | 'rusty';

export interface TeamPlayerHeroStat {
  heroId: string;
  winRate: number; // 0-100 personal WR from MLBB profile
  matches: number; // total games played (Bayesian confidence + log experience volume)
  masteryTier?: PlayerMasteryTier; // Global/Supreme, Local Title, Expert, Learning
  recentForm?: PlayerRecentForm; // Last 5-10 ranked/scrim games: Hot / Steady / Rusty
  confidence: PlayerConfidenceLevel; // Match-day confidence (1=Cold .. 5=Peak)
  isSignature?: boolean;
  /** @deprecated Kept optional only for backwards-compatible JSON imports */
  pickRate?: number;
}

export interface TeamRosterPlayer {
  lane: Lane;
  playerName: string;
  heroPool: TeamPlayerHeroStat[];
}

export interface TournamentTeamRoster {
  teamName: string;
  enabled: boolean;
  players: Record<Lane, TeamRosterPlayer>;
}

export interface PlayerHeroReadiness {
  lane: Lane;
  playerName: string;
  heroId: string;
  scoreDelta: number; // -16 .. +24
  readinessScore: number; // 10-99
  confidence: PlayerConfidenceLevel;
  winRate: number;
  matches: number;
  masteryTier: PlayerMasteryTier;
  recentForm: PlayerRecentForm;
  /** @deprecated Optional legacy field */
  pickRate?: number;
  badgeText: string;
}

export interface EnemyPositionForecast {
  heroId: string;
  heroName: string;
  predictedLane: Lane;
  laneConfidencePct: number;
  altLane: Lane | null;
  altConfidencePct: number;
}

export interface PredictedNextEnemyThreat {
  heroId: string;
  heroName: string;
  predictedLane: Lane;
  probabilityPct: number;
  compStyle: CompArchetype5Id;
  reason: string;
}

export interface LaneTimingRecommendation {
  lane: Lane;
  status: 'LOCKED' | 'PICK_NOW_COUNTER' | 'PICK_NOW_SAFE' | 'FLEX_BAIT' | 'WAIT_FOR_ENEMY';
  pickNowScore: number;
  enemyRevealedHero: string | null;
  enemyRevealedHeroId: string | null;
  enemyLaneProbPct: number; // 0 if open, 40-98% if enemy hero is predicted for this lane
  poolScarcityCount: number;
  blindVulnerability: 'Low' | 'Medium' | 'High';
  predictedWinProbIfPickedNow: number;
  topHeroSuggestion: { heroId: string; heroName: string; reason: string } | null;
  playerReadiness?: PlayerHeroReadiness | null;
  predictedThreatNote?: string | null;
  formulaBreakdown: string;
  verdictText: string;
}

export type DraftPatternId =
  | 'aoe_teamfight'
  | 'pickoff_catch'
  | 'split_macro'
  | 'protect_carry';

export type ProPickCategory =
  | 'Meta Anchor'
  | 'Flex Disguise'
  | 'Hard Counter'
  | 'Combo Synergy'
  | 'Deny / Secure';

export interface DraftChecklistBox {
  id: 'frontline' | 'engage' | 'peel' | 'damage_split' | 'wave_lord';
  label: string;
  passed: boolean;
  score: number; // 0-100
  detail: string;
}

export interface ClassifiedHeroPick {
  heroId: string;
  heroName: string;
  slotIndex: number;
  lane: Lane;
  category: ProPickCategory;
  laneCompatPct: number;
  isTournamentFlex: boolean;
  note: string;
}

export interface TeamProBlueprint {
  side: TeamSide;
  primaryTriangle: StrategyTriangleId;
  triangleLabel: string;
  triangleScores: Record<StrategyTriangleId, number>;
  primaryComp5: CompArchetype5Id;
  comp5Label: string;
  comp5Scores: Record<CompArchetype5Id, number>;
  draftPattern: DraftPatternId;
  draftPatternLabel: string;
  winConditionClock: string;
  flexDisguiseScore: number; // 0-100: how well lanes are hidden in early draft
  contradictionWarning: string | null;
  checklist: DraftChecklistBox[];
  checklistPassedCount: number;
  classifiedPicks: ClassifiedHeroPick[];
  confessionSummary: string;
}

export interface ProDraftFrameworkAnalysis {
  userSide: TeamSide;
  blue: TeamProBlueprint;
  red: TeamProBlueprint;
  triangleWinner: TeamSide | 'even';
  triangleHeadline: string;
  triangleExplanation: string;
  triangleEdgePts: number; // signed advantage for blue (-5..+5)
  compMatrix: CompMatrixMatchup;
  enemyCompPrediction: EnemyCompPrediction;
  activeSlotRule: SlotRoleRule;
  allSlotRules: SlotRoleRule[];
  laneTimingPlan: LaneTimingRecommendation[];
  enemyPositionForecasts: EnemyPositionForecast[];
  predictedNextEnemyPicks: PredictedNextEnemyThreat[];
  selectedCompMode: DesiredCompSelection;
  activeTargetComp: CompArchetype5Id;
  compOptions: CompOptionSuitability[];
  compBestPicks: CompRecommendedPick[];
  yourHeroContributions: HeroCompContribution[];
  enemyHeroContributions: HeroCompContribution[];
  topOpenCompHeroes: HeroCompContribution[];
  biasedCoach: BiasedCoachPlaybook;
  phaseCoachStep: string;
  phaseCoachAdvice: string;
  recommendedCounterStyle: string;
  strategicBanTip: string;
}

export interface HeroLaneViability {
  lane: Lane;
  viabilityScore: number; // 0-100
  winProbDelta: number; // estimated +/- % impact vs baseline
  farmSpeedScore: number; // 0-100
  laningScore: number; // 0-100
  partnerSynergyScore: number; // 0-100
  winConditionFit: number; // 0-100
  jungleClearSec?: number; // estimated Lv.4 clear seconds if Jungle
  verdict: 'Optimal' | 'Strong Flex' | 'Situational' | 'Off-Meta Risk';
  reason: string;
}

export interface FlexLaneProbability {
  heroId: string;
  heroName: string;
  assignedLane: Lane;
  predictedLane: Lane;
  confidence: number; // 0-100 %
  altLane: Lane | null;
  altConfidence: number;
  isAmbiguousFlex: boolean;
  allLaneProbs: Record<Lane, number>;
  situationalReason: string;
}

export interface LaneMatchupPrediction {
  lane: Lane;
  blueHero: Hero | null;
  redHero: Hero | null;
  blueLaneWinProb: number; // 0-100
  redLaneWinProb: number;
  pushPriority: TeamSide | 'even';
  killThreat: 'High' | 'Medium' | 'Low';
  summary: string;
  earlyTip: string;
}

export interface BuildItemRecommendation {
  name: string;
  slotType: 'boots' | 'core' | 'counter' | 'defense';
  category: 'Attack' | 'Magic' | 'Defense' | 'Movement' | 'Jungle/Roam';
  reason: string;
  triggeredBy?: string[]; // Enemy hero names that triggered this counter item
  costGold?: number;
  estMinuteLabel?: string; // e.g. "~4:15" computed from Lane GPM + Scenario pace
  estMinute?: number; // numeric minutes for timing-viability validation
}

export interface EmblemTalentSet {
  emblemName: string;
  tier1Talent: string;
  tier2Talent: string;
  tier3Talent: string;
  reason: string;
  jungleClearDeltaSec?: number;
  riverMsBonus?: number;
  clashPowerBonus?: number;
}

export interface EarlyComponentRush {
  itemName: string;
  costGold: number;
  buyMinute: string;
  buildsInto: string;
  reason: string;
  triggeredBy: string[];
}

export type BuildArchetypeStyle = 'tank' | 'semi' | 'damage' | 'support';

export type BuildArchetypeOverride = BuildArchetypeStyle | 'auto';

export interface HeroBuildPlan {
  hero: Hero;
  side: TeamSide;
  lane: Lane;
  isUserHero: boolean;
  buildArchetype?: BuildArchetypeStyle;
  buildArchetypeLabel?: string;
  buildArchetypeReason?: string;
  supportsFlexArchetype?: boolean;
  battleSpell: string;
  battleSpellReason: string;
  roamBlessing?: {
    name: 'Conceal' | 'Favor' | 'Encourage' | 'Dire Hit';
    reason: string;
  };
  retributionBlessing?: {
    name: 'Ice Retribution' | 'Flame Retribution' | 'Bloody Retribution';
    reason: string;
  };
  directLaneMatchup?: {
    enemyHeroName: string;
    pressureLevel: 'high' | 'medium' | 'even';
    laneTip: string;
    earlyCounterItem?: string;
  };
  rotationTempo?: {
    allyTrioMs: number;
    enemyTrioMs: number;
    deltaMs: number;
    status: 'faster' | 'even' | 'slower';
    recommendation: string;
  };
  scalingTempoTag?: string;
  cdrSummary?: {
    totalCdrPct: number;
    capPct: number;
    autoSwappedBoots?: boolean;
    note: string;
  };
  proTechTip?: {
    badge: string;
    title: string;
    detail: string;
    triggerItems?: string[];
  };
  damageMixAdaptation?: {
    severity: 'balanced' | 'warning' | 'pivot';
    note: string;
  };
  spikeTimeline?: {
    minute: string;
    goldApprox: string;
    milestone: string;
    gameplan: string;
  }[];
  situationalSwap?: {
    ifThreat: string;
    swapOut: string;
    swapIn: string;
    reason: string;
  };
  lateGameSwapChain?: string[];
  scenarioFocusApplied?: AiBuildScenarioFocus;
  emblem: string;
  emblemSet?: EmblemTalentSet;
  earlyComponentRushes?: EarlyComponentRush[];
  items: BuildItemRecommendation[];
  playstyleNote: string;
}

export interface TeamCombinationBuildInsight {
  id: string;
  side: 'ally' | 'enemy' | 'combined';
  severity: 'good' | 'warning' | 'action';
  title: string;
  detail: string;
}

export interface MapCoordinate {
  x: number; // 0..1000 SVG coordinate space
  y: number; // 0..1000 SVG coordinate space
}

export interface MapHeroPlacement {
  side: TeamSide;
  lane: Lane;
  hero: Hero | null;
  isUserHero: boolean;
  from: MapCoordinate;
  to: MapCoordinate;
  waypoint?: MapCoordinate;
  actionLabel: string;
  roleOrder: string;
}

export interface MapZoneCallout {
  id: string;
  x: number;
  y: number;
  radius: number;
  label: string;
  tone: 'objective' | 'danger' | 'turret_off' | 'turret_def' | 'map_feature';
}

export interface HistoricalStrategyTemplate {
  id: HistoricalStrategyId;
  name: string;
  proOrigin: string;
  eraTag: string;
  summary: string;
  fitScore: number;
  fitReasons: string[];
  winCondition: string;
  keyWeakness: string;
  preferredMaps: MapVariantId[];
}

export interface StrategyEventFrame {
  id: StrategyEventId;
  timeRange: string;
  title: string;
  eventTag: string;
  objectiveSummary: string;
  mapVariantNote: string;
  enemyExpectedMove: string;
  counterCallout: string;
  placements: MapHeroPlacement[];
  zones: MapZoneCallout[];
}

export type EnemyMentality =
  | 'aggressive'
  | 'objective'
  | 'defensive'
  | 'balanced';

export type CreepIconKind =
  | 'purple_buff'
  | 'orange_buff'
  | 'bear'
  | 'lizard'
  | 'beetle'
  | 'crammer'
  | 'crab'
  | 'litho'
  | 'turtle'
  | 'lord';

export interface CreepCampState {
  id: string;
  name: string;
  shortLabel: string;
  kind: 'purple_buff' | 'orange_buff' | 'jungle' | 'crab' | 'litho' | 'turtle' | 'lord';
  campIcon: CreepIconKind;
  side: TeamSide | 'neutral';
  x: number;
  y: number;
  alive: boolean;
  respawnInSec: number;
  goldValue: number;
  expValue: number;
}

export interface MinionDot {
  id: string;
  side: TeamSide;
  lane: 'EXP' | 'Mid' | 'Gold';
  x: number;
  y: number;
}

export interface TurretState {
  id: string;
  side: TeamSide;
  lane: 'EXP' | 'Mid' | 'Gold';
  tier: 1 | 2 | 3;
  label: string;
  x: number;
  y: number;
  standing: boolean;
  hpPct: number;
}

export interface AmbushBushZone {
  id: string;
  x: number;
  y: number;
  r: number;
  label: string;
  dangerPct: number; // 0-100 likelihood of unseen enemy ambush
  likelyAmbushers: string[];
  isVisibleToAlly: boolean;
}

export interface WhatIfWaypoint {
  timeSec: number;
  x: number;
  y: number;
}

export type CombatRangeTier = 'Melee' | 'Short-Mid' | 'Long-Range' | 'Artillery';

export type HardCcType =
  | 'None'
  | 'Soft-Slow'
  | 'Stun-Knockup'
  | 'Displacement-Hook'
  | 'Suppress';

export type ComboRoleTag =
  | 'AoE-Setter'
  | 'AoE-Followup'
  | 'Pickoff-Hook'
  | 'Dive-Finisher'
  | 'Global-Drop'
  | 'Shield-Save'
  | 'Anti-Engage'
  | 'Poke-Artillery'
  | 'Suppress-Lock'
  | 'Wall-Combo';

export type PreferredTerrain =
  | 'Tight-Choke'
  | 'Open-Lane'
  | 'Wall-Dense'
  | 'Bush-Ambush'
  | 'River-Open';

export interface HeroCombatProfile {
  basicAttackRangeYards: number;
  pokeRangeUnits: number;      // effective poke/harass skill reach in 1000x1000 map units
  engageRangeUnits: number;    // effective threat/engage reach (dash/hook/ult) in 1000x1000 map units
  rangeTier: CombatRangeTier;
  signatureCombo: string;      // e.g. "Flicker → Implosion (Ult) → Sacred Hammer (S2)"
  comboBurstSec: number;       // seconds to unload full lethal combo
  ccDurationSec: number;       // total hard-CC chain seconds
  ccType: HardCcType;
  hasUntargetable: boolean;
  hasCcImmunity: boolean;
  wallPinOrJump: boolean;
  comboRoles: ComboRoleTag[];
  preferredTerrain: PreferredTerrain;
}

export interface DetectedTeamCombo {
  id: string;
  name: string;
  side: TeamSide;
  heroes: string[];
  heroIds: string[];
  comboChain: string;          // e.g. "Tigreal [Flicker-Ult] → Zhuxin [Lantern Lift] → Granger [Death Sonata]"
  synergyStrength: number;     // 0-100 net strength after enemy combo-breakers
  counteredBy: string[];       // enemy heroes/mechanics dampening this combo (e.g. "Diggie Ult", "Franco Suppress")
  bestTerrain: string;
  activeNow?: boolean;         // for live clash: all combo heroes present & Ults ready
}

export interface DraftScenarioForecast {
  id:
    | 'objective_5v5'
    | 'bush_pickoff'
    | 'siege_poke'
    | 'split_macro'
    | 'early_invade';
  label: string;
  shortLabel: string;
  blueWinPct: number;
  redWinPct: number;
  favoredSide: TeamSide | 'even';
  keyDriver: string;
}

export interface DraftCombatBreakdown {
  blueAvgPokeUnits: number;
  redAvgPokeUnits: number;
  blueAvgEngageUnits: number;
  redAvgEngageUnits: number;
  blueAvgEffectiveMs: number;
  redAvgEffectiveMs: number;
  blueComboScore: number;
  redComboScore: number;
  rangeVerdict: string;
  speedVerdict: string;
  blueCombos: DetectedTeamCombo[];
  redCombos: DetectedTeamCombo[];
  scenarios: DraftScenarioForecast[];
  combatScoreBlue: number;
  combatScoreRed: number;
}

export interface ClashScenarioOutcome {
  id: 'standard' | 'ally_ambush' | 'enemy_ambush' | 'poke_kite';
  label: string;
  allyWinPct: number;
  deltaFromBase: number;
  note: string;
}

export interface HeroMovementProfile {
  baseMs: number;
  bootsMs: number;
  kitBonusMs: number;
  mapBonusMs: number;
  effectiveMs: number;
  mapUnitsPerSec: number;
  kitNote: string;
  wallIgnore: boolean;
  globalReach: boolean;
}

export interface AutonomousHappening {
  heroKey: string;
  heroName: string;
  side: TeamSide;
  lane: Lane;
  probability: number;
  actionCode: string; // e.g. 'INTERCEPT', 'CROSS-PUSH', 'COUNTER-INVADE', 'PEEL', 'CONTEST', 'AMBUSH', 'DEFEND', 'DISENGAGE'
  actionLabel: string;
  reason: string;
  effectiveMs: number;
  etaSec: number;
}

export interface WhatIfBranchComparison {
  active: boolean;
  heroKey: string;
  heroName: string;
  controlledCount: number;
  controlledHeroNames: string[];
  startSec: number;
  endSec: number;
  waypointCount: number;
  originalGold: number;
  branchGold: number;
  goldSwing: number;
  expSwing: number;
  winProbDelta: number; // percentage point swing for ally side
  originalRiskPct: number;
  branchRiskPct: number;
  tradeCallout: string;
  verdict: 'better' | 'risky' | 'even';
  summary: string;
  originalPath: MapCoordinate[];
  branchPath: MapCoordinate[];
  heroPaths: {
    heroKey: string;
    side: TeamSide;
    isUserHero: boolean;
    originalPath: MapCoordinate[];
    branchPath: MapCoordinate[];
    waypoints: WhatIfWaypoint[];
  }[];
  happenings: AutonomousHappening[];
}

export interface ClashParticipant {
  key: string;
  side: TeamSide;
  lane: Lane;
  name: string;
  hero: Hero | null;
  level: number;
  gold: number;
  itemsCompleted: number;
  liveItems: string[];
  battleSpell: string;
  effectiveMs: number;
  arrivalSec: number; // 0 = already in clash radius
  effectivePower: number;
  hasAntiHeal: boolean;
  ultReady: boolean;
  spellReady: boolean;
  keyItemReady: string | null;
  pokeRangeUnits?: number;
  engageRangeUnits?: number;
  rangedContribution?: boolean; // true if contributing via long-range poke/artillery from outside core clash circle
  signatureCombo?: string;
}

export interface RetributionDuelInfo {
  objectiveName: string;
  blueJungler: string;
  blueLevel: number;
  blueRetriDmg: number;
  redJungler: string;
  redLevel: number;
  redRetriDmg: number;
  blueSmiteWinPct: number;
}

export interface ClashSimulationResult {
  center: MapCoordinate;
  radius: number;
  locationLabel: string;
  timeSec: number;
  blueWinPct: number;
  redWinPct: number;
  expectedBlueSurvivors: number;
  expectedRedSurvivors: number;
  estimatedTtkSec: number;
  priorityTarget: {
    side: TeamSide;
    name: string;
    lane: Lane;
    ttkSec: number;
  } | null;
  retributionDuel: RetributionDuelInfo | null;
  keySpellSwing: string;
  antiHealNote: string;
  ambushBonusSide: TeamSide | null;
  turretSupportSide: TeamSide | null;
  call: 'ENGAGE' | 'CONTEST' | 'DISENGAGE' | 'TRADE_CROSSMAP';
  callHeadline: string;
  tacticalBreakdown: string;
  blueParticipants: ClashParticipant[];
  redParticipants: ClashParticipant[];
  terrainType?: 'Pit Choke' | 'Jungle Corridor' | 'Open Lane / River' | 'Turret Siege';
  terrainNote?: string;
  rangeEdgeNote?: string;
  speedEdgeNote?: string;
  activeBlueCombos?: DetectedTeamCombo[];
  activeRedCombos?: DetectedTeamCombo[];
  scenarioMatrix?: ClashScenarioOutcome[];
}

export type MapBackgroundMode = 'vector' | 'terrain' | 'custom';

export type WavePriorityState = 'pushing' | 'even' | 'crashing';

export type JungleStartSide = 'purple' | 'orange';

export interface HeroScenarioFlags {
  ultDown?: boolean;
  spellDown?: boolean;
  itemActiveDown?: boolean;
}

export interface MapLayoutOverrides {
  creepPositions?: Record<string, MapCoordinate>; // base unflipped coords
  creepAliveOverrides?: Record<string, boolean>; // true = alive, false = killed/cleared
  turretPositions?: Record<string, MapCoordinate>; // base unflipped coords
  turretStandingOverrides?: Record<string, boolean>; // true = standing, false = destroyed
}

export type ArrowTone = 'ally' | 'enemy' | 'objective' | 'clear';

export interface CustomTacticalArrow {
  id: string;
  from: MapCoordinate;
  to: MapCoordinate;
  control: MapCoordinate;
  tone: ArrowTone;
  dashed: boolean;
  strokeWidth: number;
  label?: string;
}

export interface HeroArrowOverride {
  to?: MapCoordinate;
  control?: MapCoordinate;
  hidden?: boolean;
}

export interface ArrowPresentationSettings {
  widthScale: number; // 0.7..1.8
  opacity: number; // 0.35..1
  curved: boolean;
}

export type MapReplayScenarioId =
  | 'standard_contest'
  | 'fast_clear_gold_dive'
  | 'clear_crossmap_trade'
  | 'double_clear_invade'
  | 'split_wave_clear'
  | 'clear_bush_trap'
  | 'highground_clear_stall'
  | 'fake_clear_sneak_lord';

export interface LiveScenarioBranchChance {
  id: string;
  label: string;
  probabilityPct: number;
  category: 'clear' | 'objective' | 'gank' | 'trade';
  enemyAction: string;
  yourBestAnswer: string;
}

export interface MapReplayScenarioPreset {
  id: MapReplayScenarioId;
  shortName: string;
  name: string;
  timeSec: number;
  tag: string;
  description: string;
  clearAssumptionNote: string;
  recommendedMentality: EnemyMentality;
  recommendedStance: TurretStance;
  wavePriority: Record<'EXP' | 'Mid' | 'Gold', WavePriorityState>;
  clearedCreepIds?: string[];
  destroyedTurretIds?: string[];
  /** Relative What-If branches generated dynamically for allySide/enemySide */
  branches: {
    team: 'ally' | 'enemy';
    lane: Lane;
    waypoints: { timeOffsetSec: number; x: number; y: number }[];
  }[];
  possibleOutcomes: LiveScenarioBranchChance[];
}

export interface InitialStrategySimState {
  mapVariant?: MapVariantId;
  turretStance?: TurretStance;
  strategyId?: HistoricalStrategyId | null;
  enemyMentality?: EnemyMentality;
  timeSec?: number;
  fogOfWar?: boolean;
  mapBgMode?: MapBackgroundMode;
  flippedLanes?: boolean;
  blueJungleStart?: JungleStartSide;
  redJungleStart?: JungleStartSide;
  whatIfHeroKey?: string | null;
  whatIfWaypoints?: WhatIfWaypoint[];
  whatIfBranches?: Record<string, WhatIfWaypoint[]>;
}

export interface SimHeroState {
  key: string;
  side: TeamSide;
  lane: Lane;
  hero: Hero | null;
  isUserHero: boolean;
  isDragged: boolean;
  isBranchControlled?: boolean;
  isAutonomousAdjusted?: boolean;
  visibleToAlly: boolean;
  battleSpell: string;
  movement: HeroMovementProfile;
  liveItems: string[];
  keyItemActive: string | null;
  skillRangeRadius: number;
  engageRangeRadius?: number;
  combat?: HeroCombatProfile;
  scenarioFlags: HeroScenarioFlags;
  jungleLv4Sec: number | null;
  x: number;
  y: number;
  from: MapCoordinate;
  to: MapCoordinate;
  waypoint?: MapCoordinate;
  level: number;
  gold: number;
  exp: number;
  expToNextPct: number;
  itemsCompleted: number;
  sightRadius: number;
  actionLabel: string;
  roleOrder: string;
  reactionProb?: number; // 0-100 probability of reactive move toward/away from user
  reactionTag?: string;  // e.g. "78% GANK", "82% DEFEND", "64% PEEL"
  reactionReason?: string;
}

export interface ExperimentalFeedback {
  active: boolean;
  inBush: boolean;
  isSpottedByEnemy: boolean;
  spottedBy: string[];
  gankRiskPct: number;
  ambushOpportunityPct: number;
  objectiveSwingPct: number;
  goldRateDelta: number; // +/- gold/min from experimental positioning
  expRateDelta: number;  // +/- exp/min from experimental positioning
  enemyMentalitySummary: string;
  tacticalVerdict: string;
  inEnemyEngageRangeOf?: string[];
  msChaseSummary?: string;
  escapeOddsPct?: number;
  reactiveAgents: {
    heroName: string;
    side: TeamSide;
    lane: Lane;
    probability: number;
    action: string;
  }[];
}

export interface JungleRaceSummary {
  blueJungler: string;
  blueStart: JungleStartSide;
  blueLv4Sec: number;
  redJungler: string;
  redStart: JungleStartSide;
  redLv4Sec: number;
  leader: TeamSide | 'even';
  note: string;
}

export interface SimulationSnapshot {
  timeSec: number;
  activeEventId: StrategyEventId;
  activeFrame: StrategyEventFrame;
  flippedLanes: boolean;
  creeps: CreepCampState[];
  minions: MinionDot[];
  turrets: TurretState[];
  ambushZones: AmbushBushZone[];
  heroes: SimHeroState[];
  blueTotalGold: number;
  redTotalGold: number;
  blueTotalExp: number;
  redTotalExp: number;
  jungleRace: JungleRaceSummary;
  feedback: ExperimentalFeedback;
  whatIfComparison: WhatIfBranchComparison | null;
  happenings: AutonomousHappening[];
}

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
  laneCompatPct?: number;
  laneCompatLabel?: string;
  isTournamentFlex?: boolean;
  recommendedLane?: Lane;
  winProbDelta?: number;
  wildCardTag?: string;
  wildCardReason?: string;
}

export interface DraftPositionGuidance {
  phaseLabel: string;
  headline: string;
  optimalLanes: Lane[];
  holdLanes: Lane[];
  isLastPickWindow: boolean;
}

export interface EnemyBanTelegraph {
  detected: boolean;
  headline: string;
  telegraphedStyle: 'wombo' | 'dash' | 'sustain' | 'shield_tank' | null;
  boostHeroIds: string[];
  badgeText: string;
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

export type MetaSignalType =
  | 'meta_titan'
  | 'pro_staple'
  | 'high_skill'
  | 'sleeper_counter'
  | 'overpicked_trap';

export interface BracketStats {
  winRate: number;
  pickRate: number;
  banRate: number;
  tier: Tier;
  powerIndex?: number; // Unified Multi-Signal Power Index (0-100: Bayesian WR + Demand Quality + 4-Region MPL)
  metaSignal?: MetaSignalType;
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

export interface HeroTimeCurve {
  m6: number;
  m10: number;
  m14: number;
  m18: number;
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
  empiricalCounters?: Record<string, number>;
  empiricalSynergies?: Record<string, number>;
  timeCurve?: HeroTimeCurve;
  blindPickScore?: number;
  patchStatus?: 'revamped' | 'buffed' | 'nerfed' | 'adjusted' | 'new';
  patchNote?: string;
  trend1dDelta?: number; // Live 1-day vs 7-day Mythical Glory+ win-rate trend (%)
  proTournament?: {
    picks: number;
    bans: number;
    winRate: number;
    contestRate: number; // % of MPL games picked or banned
    totalGames?: number; // Total live pro tournament games aggregated across MPL ID/PH/MY/KH
    mplLanes?: Partial<Record<Lane, { picks: number; winRate: number }>>;
  };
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
  laneAuto?: boolean; // When true, lane is unknown and auto-inferred live by the 120-perm situational solver
}

export type ActiveTarget =
  | { type: 'pick'; side: TeamSide; index: number }
  | { type: 'ban'; side: TeamSide; index: number }
  | null;

export interface DraftStep {
  stepNumber: number;
  phase: 'ban1' | 'pick1' | 'ban2' | 'pick2';
  type: 'ban' | 'pick';
  side: TeamSide;
  index: number;
  label: string;
  shortLabel: string;
}

export interface TeamPillars {
  frontlineSustain: number;
  hardCC: number;
  dpsBalance: number;
  damageSplit: number;
  tempoScaling: number;
  objectiveSiege: number;
  waveClearFarm: number;
  mobilityMacro: number;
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
  combatScoreBlue?: number;
  combatScoreRed?: number;
  combatDeltaWeighted?: number;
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
  combatBreakdown?: DraftCombatBreakdown;
  proFramework?: ProDraftFrameworkAnalysis;
}

export type HeroMasteryTag = 'main' | 'comfort' | 'avoid';

export interface PlayerHeroEntry {
  heroId: string;
  tag: HeroMasteryTag;
  personalWinRate?: number;
  matches?: number;
}

export interface LoggedMatch {
  id: string;
  dateIso: string;
  result: 'win' | 'loss';
  mySide: TeamSide;
  myLane: Lane;
  myHeroId: string;
  myHeroName: string;
  predictedWinPct: number;
  enemyHeroIds: string[];
  decidingPhase: 'early' | 'mid' | 'late';
  mapVariant?: MapVariantId;
  note?: string;
}

export interface PlayerProfile {
  usePoolWeighting: boolean;
  heroPool: Record<string, PlayerHeroEntry>;
  matches: LoggedMatch[];
}

export interface SmartBanRecommendation {
  hero: Hero;
  priorityScore: number;
  category:
    | 'must_ban'
    | 'pool_counter'
    | 'draft_threat'
    | 'leave_open_bait'
    | 'deny_ban_tell'
    | 'scout_target'
    | 'series_respect';
  strategyTag: string;
  reason: string;
  banRate: number;
  winRate: number;
}

export interface MatchPowerCurvePoint {
  minute: number;
  blueWinPct: number;
  redWinPct: number;
  label: string;
}

export interface MatchPowerCurve {
  points: MatchPowerCurvePoint[];
  bluePeakMinute: number;
  bluePeakPct: number;
  redPeakMinute: number;
  redPeakPct: number;
  earlyBluePct: number;
  midBluePct: number;
  lateBluePct: number;
  macroCallout: string;
  windowVerdict: 'early_snowball' | 'mid_spike' | 'late_scale' | 'balanced';
  usesEmpiricalGms: boolean;
}

export interface PickRecommendation {
  hero: Hero;
  totalScore: number;
  metaScore: number;
  counterScore: number;
  synergyScore: number;
  blindSafetyScore?: number;
  pickStageLabel?: string;
  empiricalEdgePct?: number;
  poolStatus?: HeroMasteryTag | null;
  personalWinRate?: number | null;
  isTrap: boolean;
  reasons: string[];
  countersMatched: string[];
  fillsGap: string | null;
  laneCompatPct?: number;
  laneCompatLabel?: string;
  isTournamentFlex?: boolean;
  winProbDelta?: number;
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

export type AiBuildScenarioFocus =
  | 'balanced'
  | 'ahead_snowball'
  | 'behind_defend'
  | 'teamfight_objective'
  | 'split_duel';

export interface AiBuildPrecisionAdvice {
  source: 'gemini' | 'builtin';
  modelUsed: string;
  generatedAt: string;
  heroId: string;
  heroName: string;
  lane: Lane;
  scenarioFocus: AiBuildScenarioFocus;
  recommendedArchetype?: string;
  scalingAndPowerSpikeNote?: string;
  buyOrderNote?: string;
  battleSpell: string;
  battleSpellReason: string;
  altSpellScenario: string;
  emblemName: string;
  emblemTalents: [string, string, string];
  emblemReason: string;
  items: { name: string; role: string; why: string }[];
  teammateComboNote: string;
  enemySkillWatchlist: string[];
  scenarioSwaps: {
    ifAhead: string;
    ifBehind: string;
    lateGameSwap: string;
  };
}

export interface AiSoloQPickAdvice {
  source: 'gemini' | 'builtin';
  modelUsed: string;
  generatedAt: string;
  recommendedHero: string;
  backupHero: string;
  confidenceLabel: string;
  whyThisPick: string;
  spellAndEmblemTip: string;
  enemySkillsToRespect: string[];
  winPlan: string;
}

export interface AiStrategyMapAdvice {
  source: 'gemini' | 'builtin';
  modelUsed: string;
  generatedAt: string;
  headline: string;
  next30sCall: string;
  waveClearVsObjective: string;
  bushAndTrapWarning: string;
  teamfightExecution: string;
}

export interface AiLiveDraftActionPick {
  heroId: string | null;
  heroName: string;
  lane: Lane | 'BAN';
  roleTag: string;
  whyNow: string;
  spellOrCounterTip: string;
  projectedWinDeltaPct?: number;
  mplContestPct?: number;
  mplWinRatePct?: number;
  recommendedSpell?: string;
}

export interface AiLiveDraftCompletion {
  lane: Lane;
  heroId: string | null;
  heroName: string;
  why: string;
}

export type AiDraftTurnOwner = 'you' | 'enemy' | 'complete';

export interface AiDraftWinTrajectory {
  status: 'WINNING_DRAFT' | 'EVEN_PIVOT_NOW' | 'BEHIND_MUST_COUNTER';
  currentWinPct: number;
  projectedWinPctAfterTopMove: number;
  winDeltaPct: number;
  verdictHeadline: string;
  proTournamentSignal: string;
  comboAndSetupEdge: string;
  spellAndCounterCheck: string;
  mobilityAndRotationEdge: string;
  weakestScenarioToFix: string;
  criticalGaps: string[];
}

export interface AiLiveBanStrategy {
  phaseLabel: string;
  focusTag:
    | 'Meta Priority'
    | 'Protect Our Comp'
    | 'Pinch Open Role'
    | 'Leave Open Bait'
    | 'Deny Enemy Combo';
  headline: string;
  leaveOpenOrTradeTip: string;
  protectOurPlanNote: string;
  enemyBanPrediction: string;
  enemyOpenLanesToPinch: Lane[];
}

export interface EnemyBanTellSignal {
  bannedHeroId: string;
  bannedHeroName: string;
  telegraphedArchetype: string;
  telegraphedComp5: CompArchetype5Id;
  likelyTargetHeroIds: string[];
  likelyTargetHeroNames: string[];
  stealOrDenyAction: string;
  reason: string;
}

export interface TelegraphedEnemyTarget {
  heroId: string;
  heroName: string;
  lane: Lane;
  signalScore: number;
  triggeredByBans: string[];
  recommendedAction: 'STEAL' | 'DENY_BAN' | 'COUNTER_PREP';
  reason: string;
}

export interface EnemyBanTellIntel {
  signals: EnemyBanTellSignal[];
  telegraphedTargets: TelegraphedEnemyTarget[];
  telegraphedComp5: CompArchetype5Id | null;
  summaryHeadline: string;
}

export interface AiLiveDraftPrediction {
  source: 'gemini' | 'builtin';
  modelUsed: string;
  generatedAt: string;
  turnType: 'pick' | 'ban';
  turnOwner: AiDraftTurnOwner;
  turnLabel: string;
  userSide: TeamSide;
  winTrajectory?: AiDraftWinTrajectory;
  banStrategy?: AiLiveBanStrategy;
  banTellIntel?: EnemyBanTellIntel;
  myDraftPrediction: {
    predictedComp: CompArchetype5Id;
    predictedCompLabel: string;
    confidencePct: number;
    winOutlook: string;
    draftVulnerability: string;
    predictedRemainingPicks: AiLiveDraftCompletion[];
  };
  enemyDraftPrediction: {
    predictedComp: CompArchetype5Id;
    predictedCompLabel: string;
    confidencePct: number;
    predictedNextMove: string;
  };
  recommendedLaneNow: {
    lane: Lane;
    timingTag: 'Counter Now' | 'Blind Safe' | 'Flex Disguise' | 'Anti-Pinch';
    reason: string;
  };
  topActionRecommendations: AiLiveDraftActionPick[];
}

export interface SeriesGameAdaptation {
  gameNumber: number;
  winner: TeamSide;
  mapVariant?: MapVariantId;
  matchDuration: string;
  scoreline: string;
  enemyCarryThreat: string;
  whyOutcomeHappened: string;
  mustBanNextGameHeroIds: string[];
  mustBanNextGameNames: string[];
  draftPivotNextGame: string;
  itemBuildLesson: string;
  modelUsed: string;
  analyzedAt: string;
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
