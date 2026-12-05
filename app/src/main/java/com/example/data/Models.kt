package com.example.data

import kotlinx.serialization.Serializable

enum class Lane(val label: String, val shortLabel: String) {
    EXP("EXP", "EXP"),
    Jungle("Jungle", "JGL"),
    Mid("Mid", "MID"),
    Gold("Gold", "GLD"),
    Roam("Roam", "RM");

    companion object {
        val ALL = entries.toList()
        fun fromString(raw: String): Lane =
            entries.firstOrNull { it.label.equals(raw, ignoreCase = true) } ?: EXP
    }
}

enum class RankBracket(val key: String, val label: String, val shortLabel: String) {
    MYTHICAL_GLORY("mythical_glory", "Mythical Glory+ (Live)", "Glory+ Live"),
    LEGEND_MYTHIC("legend_mythic", "Glory+ (7d Stable)", "Glory+ 7d"),
    PRO_META("pro_meta", "Pro / Tournament", "Pro Meta")
}

enum class TeamSide(val label: String) {
    BLUE("Blue"),
    RED("Red");

    fun opposite(): TeamSide = if (this == BLUE) RED else BLUE
}

enum class BanMode(val totalBans: Int) {
    SIX(6),
    TEN(10);

    val perSide: Int get() = totalBans / 2
}

enum class DraftSequenceMode(val label: String) {
    RANKED("Ranked"),
    TOURNAMENT("MPL Pro")
}

enum class AppTab(val label: String) {
    ARENA("5v5 Arena"),
    SOLOQ("Solo-Q"),
    BUILDS("Builds"),
    STRATEGY("Strategy")
}

enum class HeroMasteryTag(val label: String) {
    MAIN("Main"),
    COMFORT("Comfort"),
    AVOID("Avoid")
}

enum class CompArchetype5(val label: String, val shortLabel: String) {
    POKE("Poke (Siege & Range)", "Poke"),
    ENGAGE("Engage (5v5 Initiation)", "Engage"),
    SPLIT("Split (1-3-1 Macro)", "Split"),
    CATCH("Catch (Pick-Off & Burst)", "Catch"),
    PROTECT("Defend / Protect (Peel & Sustain)", "Defend")
}

enum class MapVariantId(
    val title: String,
    val shortName: String,
    val seasonTag: String,
    val accentHex: String,
    val mechanic: String,
    val draftEdge: String
) {
    HEALING_TURTLE(
        title = "Healing Turtle & Golden Turrets",
        shortName = "Healing Turtle",
        seasonTag = "Season 42",
        accentHex = "#10B981",
        mechanic = "Slaying the Healing Turtle triggers team-wide HP recovery + shield surge; Golden Turrets grant bonus plating gold before 5:00.",
        draftEdge = "Rewards early skirmishers, AoE teamfighters & Anti-Heal (Dominance Ice / Glowing Wand)."
    ),
    DANGEROUS_GRASS(
        title = "Dangerous Grass",
        shortName = "Dangerous Grass",
        seasonTag = "Project NEXT",
        accentHex = "#22C55E",
        mechanic = "Expanded dense bushes wrap around Mid Lane, Inner Turrets, Buffs, and the Lord Pit creating deadly fog-of-war ambush corridors.",
        draftEdge = "Heavily buffs burst assassins, bush-trap mages & vision-check roamers (Novaria, Selena, Hilda, Saber, Kadita)."
    ),
    BROKEN_WALLS(
        title = "Broken Walls",
        shortName = "Broken Walls",
        seasonTag = "Project NEXT",
        accentHex = "#F59E0B",
        mechanic = "Structural breaches open shortcut lanes through Jungle buff walls and behind Turtle/Lord pits for rear engages and quick escapes.",
        draftEdge = "Boosts mobile junglers, invade tanks, and flanking engagers sneaking into objective pits."
    ),
    FLYING_CLOUD(
        title = "Flying Cloud",
        shortName = "Flying Cloud",
        seasonTag = "High-Ground",
        accentHex = "#38BDF8",
        mechanic = "Magical launch platform outside Base gives respawned heroes a 5-second glide to defend turrets or rejoin Mid/Lord fights.",
        draftEdge = "Strengthens late-game scaling hypercarries and high-ground defenders; sync all 3 waves before sieging."
    ),
    EXPANDING_RIVERS(
        title = "Expanding Rivers",
        shortName = "Expanding Rivers",
        seasonTag = "Project NEXT",
        accentHex = "#00E5FF",
        mechanic = "Surging widened river currents grant high bonus movement speed along the diagonal river, supercharging 4-man rotations.",
        draftEdge = "Elevates immobile burst mages & tank roamers with ultra-fast EXP/Gold lane roams."
    )
}

enum class StrategyEventId(
    val timeRange: String,
    val shortLabel: String,
    val title: String
) {
    OPENING_SPAWNS("0:00 – 1:30", "0:00 Spawns", "Opening Spawns, Buffs & Litho / Invade"),
    FIRST_TURTLE("1:30 – 2:30", "2:00 Turtle", "First Turtle Fight & River Skirmish"),
    GOLD_PLATES("2:30 – 5:00", "3:30 Plates", "Gold Turret Plates & Mid Rotation Tempo"),
    TURRET_MIDGAME("5:00 – 8:00", "6:00 Turrets", "Mid-Game Turret Push / Defense Formation"),
    FIRST_LORD("8:00 – 12:00", "8:00 Lord", "First Lord Clash & Vision Trap"),
    ENHANCED_LORD("12:00 – 15:00", "12:00 Siege", "Enhanced Lord Siege / High-Ground Hold"),
    EVOLVED_LORD("15:00 – 18:00+", "16:00 Endgame", "Evolved Lord Decider & Base Closeout")
}

// --- JSON Dataset Models (assets/meta_heroes.json) ---

@Serializable
data class MetaDataset(
    val schemaVersion: String = "1.5.0",
    val patchVersion: String = "",
    val lastUpdated: String = "",
    val source: String = "",
    val heroes: List<Hero> = emptyList()
)

@Serializable
data class BracketStats(
    val winRate: Double = 50.0,
    val pickRate: Double = 1.0,
    val banRate: Double = 0.5,
    val tier: String = "B",
    val powerIndex: Double? = null,
    val metaSignal: String? = null
)

@Serializable
data class HeroAttributes(
    val burst: Int = 50,
    val sustainedDps: Int = 50,
    val cc: Int = 50,
    val frontline: Int = 50,
    val mobility: Int = 50,
    val sustain: Int = 50,
    val objective: Int = 50
)

@Serializable
data class PowerSpikes(
    val early: Int = 70,
    val mid: Int = 75,
    val late: Int = 70
)

@Serializable
data class HeroTimeCurve(
    val m6: Double = 50.0,
    val m10: Double = 50.0,
    val m14: Double = 50.0,
    val m18: Double = 50.0
)

@Serializable
data class MplLaneStat(
    val picks: Int = 0,
    val winRate: Double = 50.0
)

@Serializable
data class ProTournamentInfo(
    val picks: Int = 0,
    val bans: Int = 0,
    val winRate: Double = 50.0,
    val contestRate: Double = 0.0,
    val totalGames: Int? = null,
    val mplLanes: Map<String, MplLaneStat>? = null
)

@Serializable
data class Hero(
    val id: String,
    val name: String,
    val title: String = "",
    val initials: String = "",
    val roles: List<String> = emptyList(),
    val lanes: List<String> = emptyList(),
    val damageType: String = "Physical",
    val accentColor: String = "#00E5FF",
    val avatarUrl: String? = null,
    val stats: Map<String, BracketStats> = emptyMap(),
    val attributes: HeroAttributes = HeroAttributes(),
    val powerSpikes: PowerSpikes = PowerSpikes(),
    val tags: List<String> = emptyList(),
    val strongAgainst: List<String> = emptyList(),
    val weakAgainst: List<String> = emptyList(),
    val synergiesWith: List<String> = emptyList(),
    val counterItems: List<String> = emptyList(),
    val empiricalCounters: Map<String, Double>? = null,
    val empiricalSynergies: Map<String, Double>? = null,
    val timeCurve: HeroTimeCurve? = null,
    val blindPickScore: Int? = null,
    val patchStatus: String? = null,
    val patchNote: String? = null,
    val trend1dDelta: Double? = null,
    val proTournament: ProTournamentInfo? = null
) {
    fun statsFor(bracket: RankBracket): BracketStats =
        stats[bracket.key] ?: stats["mythical_glory"] ?: BracketStats()

    fun parsedLanes(): List<Lane> = lanes.map { Lane.fromString(it) }
}

// --- Draft State & Engine Output Models ---

data class DraftSlot(
    val slotIndex: Int,
    val lane: Lane,
    val heroId: String? = null
)

sealed interface ActiveTarget {
    val side: TeamSide
    val index: Int

    data class Pick(override val side: TeamSide, override val index: Int) : ActiveTarget
    data class Ban(override val side: TeamSide, override val index: Int) : ActiveTarget
}

data class DraftStep(
    val stepNumber: Int,
    val phase: String,
    val isBan: Boolean,
    val side: TeamSide,
    val index: Int,
    val label: String,
    val shortLabel: String
)

data class QuickFillPreset(
    val name: String,
    val subtitle: String,
    val blueBans: List<String>,
    val redBans: List<String>,
    val bluePicks: List<Pair<Lane, String>>,
    val redPicks: List<Pair<Lane, String>>
)

data class HeroLaneCompatibility(
    val lane: Lane,
    val compatibilityPct: Int,
    val tierLabel: String,
    val isTournamentFlex: Boolean,
    val proNote: String
)

data class TeamPillars(
    val frontlineSustain: Int = 0,
    val hardCC: Int = 0,
    val dpsBalance: Int = 0,
    val damageSplit: Int = 0,
    val tempoScaling: Int = 0,
    val objectiveSiege: Int = 0,
    val waveClearFarm: Int = 0,
    val mobilityMacro: Int = 0
)

data class DamageMix(
    val physical: Int = 0,
    val magic: Int = 0,
    val trueDmg: Int = 0
)

data class PairwiseMatchup(
    val blueHeroId: String,
    val blueHeroName: String,
    val redHeroId: String,
    val redHeroName: String,
    val advantageSide: TeamSide,
    val magnitude: Double,
    val reason: String
)

enum class WarningSeverity { CRITICAL, WARNING, INFO }

data class TeamWarning(
    val id: String,
    val severity: WarningSeverity,
    val title: String,
    val detail: String
)

data class ComponentBreakdown(
    val metaScoreBlue: Double = 50.0,
    val metaScoreRed: Double = 50.0,
    val counterScoreBlue: Double = 50.0,
    val counterScoreRed: Double = 50.0,
    val compScoreBlue: Double = 50.0,
    val compScoreRed: Double = 50.0
)

data class CompMatrixSummary(
    val blueComp: CompArchetype5,
    val redComp: CompArchetype5,
    val winner: TeamSide?,
    val headline: String,
    val explanation: String
)

data class DraftAnalysisResult(
    val blueWinProb: Double = 50.0,
    val redWinProb: Double = 50.0,
    val confidence: Int = 0,
    val favoredSide: TeamSide? = null,
    val blueHeroCount: Int = 0,
    val redHeroCount: Int = 0,
    val components: ComponentBreakdown = ComponentBreakdown(),
    val bluePillars: TeamPillars = TeamPillars(),
    val redPillars: TeamPillars = TeamPillars(),
    val keyMatchups: List<PairwiseMatchup> = emptyList(),
    val blueWarnings: List<TeamWarning> = emptyList(),
    val redWarnings: List<TeamWarning> = emptyList(),
    val blueDamageMix: DamageMix = DamageMix(),
    val redDamageMix: DamageMix = DamageMix(),
    val compMatrix: CompMatrixSummary? = null
)

data class MatchPowerCurvePoint(
    val minute: Int,
    val blueWinPct: Double,
    val redWinPct: Double,
    val label: String
)

data class MatchPowerCurve(
    val points: List<MatchPowerCurvePoint> = emptyList(),
    val bluePeakMinute: Int = 10,
    val bluePeakPct: Double = 50.0,
    val redPeakMinute: Int = 10,
    val redPeakPct: Double = 50.0,
    val macroCallout: String = "Draft heroes to project 0–18m win-rate power spikes."
)

data class PickRecommendation(
    val hero: Hero,
    val totalScore: Double,
    val metaScore: Double,
    val counterScore: Double,
    val synergyScore: Double,
    val isTrap: Boolean,
    val laneCompatPct: Int,
    val poolStatus: HeroMasteryTag? = null,
    val reasons: List<String> = emptyList(),
    val countersMatched: List<String> = emptyList(),
    val fillsGap: String? = null
)

data class SmartBanRecommendation(
    val hero: Hero,
    val priorityScore: Double,
    val strategyTag: String,
    val reason: String,
    val banRate: Double,
    val winRate: Double
)

data class LineupArchetype(
    val name: String,
    val shortLabel: String,
    val description: String,
    val signatureTraits: List<String>,
    val accentHex: String
)

data class PowerPhaseComparison(
    val phase: String,
    val label: String,
    val timeWindow: String,
    val blueScore: Int,
    val redScore: Int,
    val delta: Int,
    val leader: TeamSide?,
    val note: String
)

data class TacticalBullet(
    val category: String,
    val title: String,
    val body: String,
    val recommendedItems: List<String> = emptyList()
)

data class TacticalReportData(
    val blueArchetype: LineupArchetype,
    val redArchetype: LineupArchetype,
    val powerTimeline: List<PowerPhaseComparison>,
    val headline: String,
    val summary: String,
    val tactics: List<TacticalBullet>
)

@Serializable
data class DeepCoachLaneNote(
    val lane: String,
    val blueHero: String,
    val redHero: String,
    val edge: String,
    val advice: String
)

@Serializable
data class DeepCoachMacroPlan(
    val early: String,
    val mid: String,
    val late: String
)

@Serializable
data class DeepCoachItems(
    val forBlue: List<String> = emptyList(),
    val forRed: List<String> = emptyList()
)

@Serializable
data class DeepCoachResponse(
    val source: String = "builtin",
    val modelUsed: String = "DraftSense Tactical Rule Engine v1.2",
    val executiveSummary: String = "",
    val laneMatchups: List<DeepCoachLaneNote> = emptyList(),
    val macroGameplan: DeepCoachMacroPlan = DeepCoachMacroPlan("", "", ""),
    val itemizationPriorities: DeepCoachItems = DeepCoachItems(),
    val draftAdjustmentNote: String = ""
)

// --- Solo-Q Assistant Models ---

data class SoloQPickContext(
    val side: TeamSide,
    val pickOrder: Int,
    val globalTurn: Int,
    val stage: String,
    val stageLabel: String,
    val stageAdvice: String,
    val enemiesBeforeCount: Int,
    val hiddenEnemiesAfterCount: Int,
    val alliesBeforeCount: Int
)

data class SoloQRecommendation(
    val hero: Hero,
    val totalScore: Double,
    val blindSafetyScore: Int,
    val counterScore: Double,
    val synergyScore: Double,
    val carryScore: Int,
    val verdict: String,
    val reasons: List<String>,
    val countersMatched: List<String>,
    val openThreats: List<String>,
    val bannedCounters: List<String>,
    val recommendedLane: Lane
)

// --- Builds & Laning Models ---

data class BuildItemRecommendation(
    val name: String,
    val slotType: String, // boots, core, counter, defense
    val category: String,
    val reason: String,
    val triggeredBy: List<String> = emptyList()
)

data class HeroBuildPlan(
    val hero: Hero,
    val side: TeamSide,
    val lane: Lane,
    val battleSpell: String,
    val battleSpellReason: String,
    val emblem: String,
    val items: List<BuildItemRecommendation>,
    val playstyleNote: String
)

data class LaneMatchupPrediction(
    val lane: Lane,
    val blueHero: Hero?,
    val redHero: Hero?,
    val blueLaneWinProb: Int,
    val redLaneWinProb: Int,
    val summary: String
)

data class TeamBuildInsight(
    val title: String,
    val detail: String,
    val severity: WarningSeverity
)

// --- Strategy Playbook & Tactical Map Models ---

data class MapPoint(val x: Float, val y: Float) // 0f..1f normalized map coords

data class MapHeroPlacement(
    val side: TeamSide,
    val lane: Lane,
    val hero: Hero?,
    val from: MapPoint,
    val to: MapPoint,
    val actionLabel: String
)

data class MapZoneCallout(
    val x: Float,
    val y: Float,
    val radiusFraction: Float,
    val label: String,
    val isDanger: Boolean = false
)

data class HistoricalStrategyTemplate(
    val id: String,
    val name: String,
    val proOrigin: String,
    val eraTag: String,
    val summary: String,
    val fitScore: Int,
    val fitReasons: List<String>,
    val winCondition: String,
    val keyWeakness: String
)

data class StrategyEventFrame(
    val eventId: StrategyEventId,
    val objectiveSummary: String,
    val mapVariantNote: String,
    val enemyExpectedMove: String,
    val counterCallout: String,
    val placements: List<MapHeroPlacement>,
    val zones: List<MapZoneCallout>
)

@Serializable
data class PlayerProfile(
    val usePoolWeighting: Boolean = true,
    val heroPool: Map<String, String> = emptyMap() // heroId -> MAIN / COMFORT / AVOID
) {
    fun tagFor(heroId: String): HeroMasteryTag? =
        heroPool[heroId]?.let { raw -> HeroMasteryTag.entries.firstOrNull { it.name == raw } }
}
