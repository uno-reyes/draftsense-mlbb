package com.example.domain

import com.example.BuildConfig
import com.example.data.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.roundToInt

object TacticalEngine {

    private val json = Json { ignoreUnknownKeys = true; isLenient = true }
    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()

    fun classifyLineupArchetype(slots: List<DraftSlot>, heroMap: Map<String, Hero>): LineupArchetype {
        val heroes = slots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
        if (heroes.size < 2) {
            return LineupArchetype(
                name = "Draft In Progress",
                shortLabel = "Pending",
                description = "Draft at least 2 heroes to detect team identity and macro win conditions.",
                signatureTraits = listOf("Awaiting Picks"),
                accentHex = "#64748B"
            )
        }
        fun countTag(tag: String) = heroes.count { tag in it.tags }
        val avgEarly = heroes.map { it.powerSpikes.early }.average()
        val avgLate = heroes.map { it.powerSpikes.late }.average()
        val avgCC = heroes.map { it.attributes.cc }.average()
        val avgFront = heroes.map { it.attributes.frontline }.average()
        val avgSustain = heroes.map { it.attributes.sustain }.average()
        val avgMob = heroes.map { it.attributes.mobility }.average()
        val avgBurst = heroes.map { it.attributes.burst }.average()

        val candidates = listOf(
            (countTag("Wombo-Combo") * 22 + countTag("Hard-Engage") * 16 + (if (avgCC >= 60) 22 else 0) + (if (avgFront >= 55) 10 else 0)) to LineupArchetype(
                "5v5 Teamfight & Wombo-Combo", "5v5 Wombo-Combo",
                "Forces grouped Turtle & Lord engagements with layered AoE CC and chained ultimates.",
                listOf("AoE Lockdown", "Objective Contests", "Chained Ults"), "#00E5FF"
            ),
            (countTag("Pick-Off") * 20 + countTag("Backline-Dive") * 18 + (if (avgEarly >= 80) 24 else 0) + (if (avgBurst >= 74) 14 else 0)) to LineupArchetype(
                "Early Snowball & Pick-Off Comp", "Snowball Pick-Off",
                "Thrives on Lv.4 rotations, bush traps, jungle invades, and isolating carries early.",
                listOf("Early Tempo", "Jungle Invades", "Burst Isolation"), "#FF2A5F"
            ),
            (countTag("Hypercarry") * 22 + (countTag("Healer") + countTag("Cleanse") + countTag("Shield-Sustain")) * 16 + (if (avgLate >= 82) 26 else 0)) to LineupArchetype(
                "Protect-the-Hypercarry Late Scale", "Late Hypercarry",
                "Scales safely through early minutes to unlock an unstoppable late-game carry backed by peel.",
                listOf("2+ Item Spike", "Front-to-Back Peel", "Late Insurance"), "#F5B700"
            ),
            (countTag("Split-Push") * 26 + countTag("Objective-Secure") * 15 + countTag("High-Mobility") * 14 + (if (avgMob >= 72) 18 else 0)) to LineupArchetype(
                "Split-Push & Objective Control", "Split & Macro",
                "Stretches enemy rotations across sidelanes, trading turrets and uncontested objectives.",
                listOf("1-3-1 Pressure", "Fast Objectives", "Cross-Map Speed"), "#10B981"
            ),
            (countTag("Global-Macro") * 32 + countTag("Pick-Off") * 14) to LineupArchetype(
                "Global Collapse & Macro Comp", "Global Collapse",
                "Creates instant 4v2 / 5v3 numbers advantages anywhere on the map via portals or globals.",
                listOf("Instant Numbers", "Cross-Map Ganks", "Wave Control"), "#A855F7"
            ),
            (countTag("Poke-Zone") * 25 + countTag("Objective-Secure") * 12) to LineupArchetype(
                "Poke, Siege & Zone Control", "Poke & Siege",
                "Chunks HP from long range before objectives spawn, forcing disengages and free sieges.",
                listOf("Long-Range Chip", "Lord Pit Zoning", "High-Ground Siege"), "#38BDF8"
            ),
            ((if (avgFront >= 62) 28 else 0) + (if (avgSustain >= 64) 26 else 0) + countTag("Shield-Sustain") * 16) to LineupArchetype(
                "Front-to-Back Sustain Brawl", "Sustain Brawl",
                "Outlasts opponents in extended river skirmishes via high durability and relentless DPS.",
                listOf("Extended Skirmishes", "High Durability", "River Dominance"), "#14B8A6"
            )
        )
        return candidates.maxBy { it.first }.second
    }

    fun computePowerTimeline(
        blueSlots: List<DraftSlot>,
        redSlots: List<DraftSlot>,
        heroMap: Map<String, Hero>
    ): List<PowerPhaseComparison> {
        val blue = blueSlots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
        val red = redSlots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
        fun avgPhase(list: List<Hero>, fn: (Hero) -> Int) =
            if (list.isEmpty()) 50 else list.map(fn).average().roundToInt()

        val defs = listOf(
            Triple("early", "Early Game", "0–6 mins" to { h: Hero -> h.powerSpikes.early }),
            Triple("mid", "Mid Game", "6–12 mins" to { h: Hero -> h.powerSpikes.mid }),
            Triple("late", "Late Game", "12+ mins" to { h: Hero -> h.powerSpikes.late })
        )
        return defs.map { (id, label, pair) ->
            val b = avgPhase(blue, pair.second)
            val r = avgPhase(red, pair.second)
            val delta = b - r
            val leader = when {
                abs(delta) < 3 -> null
                delta > 0 -> TeamSide.BLUE
                else -> TeamSide.RED
            }
            val note = when (leader) {
                TeamSide.BLUE -> "Blue holds +$delta tempo edge in ${pair.first}"
                TeamSide.RED -> "Red holds +${abs(delta)} tempo edge in ${pair.first}"
                null -> "Even power curve — execution decides ${pair.first}"
            }
            PowerPhaseComparison(id, label, pair.first, b, r, delta, leader, note)
        }
    }

    fun generateTacticalReport(
        blueSlots: List<DraftSlot>,
        redSlots: List<DraftSlot>,
        heroes: List<Hero>,
        analysis: DraftAnalysisResult,
        bracket: RankBracket
    ): TacticalReportData {
        val heroMap = heroes.associateBy { it.id }
        val blueArch = classifyLineupArchetype(blueSlots, heroMap)
        val redArch = classifyLineupArchetype(redSlots, heroMap)
        val timeline = computePowerTimeline(blueSlots, redSlots, heroMap)

        if (analysis.blueHeroCount == 0 && analysis.redHeroCount == 0) {
            return TacticalReportData(
                blueArch, redArch, timeline,
                headline = "Awaiting Draft Telemetry",
                summary = "Pick heroes or tap Preset to unlock live win-condition coaching and counter itemization.",
                tactics = emptyList()
            )
        }

        val favored = analysis.favoredSide ?: TeamSide.BLUE
        val favoredLabel = if (analysis.favoredSide == null) "Coin-Flip Matchup" else "${favored.label} Side Favored"
        val edgePct = abs(analysis.blueWinProb - 50.0)
        val headline = if (analysis.favoredSide == null) {
            "Even Draft (${"%.1f".format(analysis.blueWinProb)}% vs ${"%.1f".format(analysis.redWinProb)}%)"
        } else {
            "$favoredLabel (+${"%.1f".format(edgePct * 2)}% Edge)"
        }
        val summary = "Blue (${blueArch.shortLabel}) faces Red (${redArch.shortLabel}). " +
            (analysis.compMatrix?.headline ?: "Control river vision 20s before Turtle & Lord spawns.")

        val winCond = if (favored == TeamSide.BLUE) {
            "Execute ${blueArch.name}: ${blueArch.description}"
        } else {
            "Execute ${redArch.name}: ${redArch.description}"
        }

        val topMatchup = analysis.keyMatchups.firstOrNull()
        val enemySlots = if (favored == TeamSide.BLUE) redSlots else blueSlots
        val enemyHeroes = enemySlots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
        val topThreat = enemyHeroes.maxByOrNull { DraftCalculator.getHeroMetaScore(it, bracket) }
        val counterItems = topThreat?.counterItems?.take(3) ?: listOf("Dominance Ice", "Winter Crown")

        val bullets = buildList {
            add(TacticalBullet("win_condition", "Win Condition (${favored.label})", winCond))
            if (topThreat != null) {
                add(
                    TacticalBullet(
                        "key_threat",
                        "Primary Threat: ${topThreat.name}",
                        "Track ${topThreat.name}'s cooldowns & rush counter itemization before the 8:00 Lord window.",
                        counterItems
                    )
                )
            }
            if (topMatchup != null) {
                val winner = if (topMatchup.advantageSide == TeamSide.BLUE) topMatchup.blueHeroName else topMatchup.redHeroName
                val loser = if (topMatchup.advantageSide == TeamSide.BLUE) topMatchup.redHeroName else topMatchup.blueHeroName
                add(
                    TacticalBullet(
                        "execution",
                        "Decisive Matchup: $winner vs $loser",
                        "$winner swings fights against $loser (${topMatchup.reason}). Mirror rotations onto this lane."
                    )
                )
            }
        }
        return TacticalReportData(blueArch, redArch, timeline, headline, summary, bullets)
    }

    fun generateBuiltInDeepCoach(
        blueSlots: List<DraftSlot>,
        redSlots: List<DraftSlot>,
        heroes: List<Hero>,
        analysis: DraftAnalysisResult,
        report: TacticalReportData,
        bracket: RankBracket
    ): DeepCoachResponse {
        val heroMap = heroes.associateBy { it.id }
        val laneNotes = Lane.ALL.map { lane ->
            val bHero = blueSlots.firstOrNull { it.lane == lane }?.heroId?.let { heroMap[it] }
            val rHero = redSlots.firstOrNull { it.lane == lane }?.heroId?.let { heroMap[it] }
            when {
                bHero == null && rHero == null -> DeepCoachLaneNote(lane.label, "Open", "Open", "even", "Prioritize wave priority and draft synergy.")
                bHero != null && rHero == null -> DeepCoachLaneNote(
                    lane.label, bHero.name, "Open", "blue",
                    "Blue locked ${bHero.name}. Red can answer with ${bHero.weakAgainst.mapNotNull { heroMap[it]?.name }.take(2).joinToString(" or ").ifEmpty { "a counter pick" }}."
                )
                bHero == null && rHero != null -> DeepCoachLaneNote(
                    lane.label, "Open", rHero.name, "red",
                    "Red locked ${rHero.name}. Blue can punish with ${rHero.weakAgainst.mapNotNull { heroMap[it]?.name }.take(2).joinToString(" or ").ifEmpty { "a lane counter" }}."
                )
                else -> {
                    val pair = DraftCalculator.evaluateHeroMatchup(bHero!!, rHero!!, true)
                    val totalEdge = pair.delta + (bHero.powerSpikes.early - rHero.powerSpikes.early) * 0.2
                    val edge = when {
                        abs(totalEdge) < 3.5 -> "even"
                        totalEdge > 0 -> "blue"
                        else -> "red"
                    }
                    val advice = when (edge) {
                        "blue" -> "${bHero.name} holds priority over ${rHero.name} (${pair.reason.lowercase()}). Shove wave and rotate to river first."
                        "red" -> "${rHero.name} pressures ${bHero.name} (${pair.reason.lowercase()}). Freeze near turret and call Jungle/Roam cover."
                        else -> "Skill matchup between ${bHero.name} and ${rHero.name}. First to clear wave 2 dictates Litho/Turtle tempo."
                    }
                    DeepCoachLaneNote(lane.label, bHero.name, rHero.name, edge, advice)
                }
            }
        }

        fun collectItems(slots: List<DraftSlot>): List<String> =
            slots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
                .flatMap { it.counterItems }
                .groupingBy { it }.eachCount()
                .entries.sortedByDescending { it.value }
                .take(4)
                .map { (item, n) -> if (n > 1) "$item (counters ${n}x)" else item }

        val earlyP = report.powerTimeline.getOrNull(0)?.note ?: "Secure Lithowanderer & Lv.4 Turtle setup."
        val midP = report.powerTimeline.getOrNull(1)?.note ?: "Crack Mid Outer Turret to unlock enemy jungle."
        val lateP = report.powerTimeline.getOrNull(2)?.note ?: "Sync all 3 waves before Evolved Lord."

        val adj = analysis.blueWarnings.firstOrNull()?.let { "Blue Fix: ${it.title} — ${it.detail}" }
            ?: analysis.redWarnings.firstOrNull()?.let { "Red Fix: ${it.title} — ${it.detail}" }
            ?: "Both drafts cover core pillars cleanly. Mid wave priority 25s before Turtle/Lord decides the match."

        return DeepCoachResponse(
            source = "builtin",
            modelUsed = "DraftSense Tactical Rule Engine v1.2",
            executiveSummary = "${report.headline}. Blue (${report.blueArchetype.shortLabel}) vs Red (${report.redArchetype.shortLabel}) at ${"%.1f".format(analysis.blueWinProb)}% vs ${"%.1f".format(analysis.redWinProb)}%.",
            laneMatchups = laneNotes,
            macroGameplan = DeepCoachMacroPlan(
                early = "$earlyP Mirror enemy Jungle pathing to protect Gold Lane at Lv.4.",
                mid = "$midP Control Mid Outer Turret to starve enemy buffs.",
                late = "$lateP Save Purify/defensive spells strictly for primary engage threats."
            ),
            itemizationPriorities = DeepCoachItems(
                forBlue = collectItems(redSlots).ifEmpty { listOf("Dominance Ice", "Athena's Shield", "Winter Crown") },
                forRed = collectItems(blueSlots).ifEmpty { listOf("Dominance Ice", "Antique Cuirass", "Wind of Nature") }
            ),
            draftAdjustmentNote = adj
        )
    }

    /**
     * Calls Gemini REST API when GEMINI_API_KEY is configured in AI Studio Secrets (.env),
     * falling back gracefully to the rich deterministic Deep Coach Rule Engine otherwise.
     */
    suspend fun generateDeepCoachWithOptionalGemini(
        blueSlots: List<DraftSlot>,
        redSlots: List<DraftSlot>,
        heroes: List<Hero>,
        analysis: DraftAnalysisResult,
        report: TacticalReportData,
        bracket: RankBracket
    ): DeepCoachResponse = withContext(Dispatchers.IO) {
        val builtIn = generateBuiltInDeepCoach(blueSlots, redSlots, heroes, analysis, report, bracket)
        val apiKey = BuildConfig.GEMINI_API_KEY.trim()
        if (apiKey.isEmpty() || apiKey.contains("YOUR_", ignoreCase = true)) {
            return@withContext builtIn
        }

        val heroMap = heroes.associateBy { it.id }
        val blueLineup = blueSlots.joinToString(", ") { "${it.lane.label}: ${it.heroId?.let { id -> heroMap[id]?.name } ?: "Open"}" }
        val redLineup = redSlots.joinToString(", ") { "${it.lane.label}: ${it.heroId?.let { id -> heroMap[id]?.name } ?: "Open"}" }
        val model = BuildConfig.GEMINI_MODEL.trim().ifEmpty { "gemini-2.5-flash" }

        val prompt = """
            You are an MPL Mobile Legends: Bang Bang (MLBB) Pro Head Coach.
            Analyze this draft in ${bracket.label}:
            Blue Team (${"%.1f".format(analysis.blueWinProb)}%): $blueLineup
            Red Team (${"%.1f".format(analysis.redWinProb)}%): $redLineup
            Return ONLY valid JSON with keys:
            {"executiveSummary":"...","macroGameplan":{"early":"...","mid":"...","late":"..."},"itemizationPriorities":{"forBlue":["..."],"forRed":["..."]},"draftAdjustmentNote":"..."}
        """.trimIndent()

        try {
            val url = "https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent?key=$apiKey"
            val escaped = prompt.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n")
            val bodyJson = """{"contents":[{"role":"user","parts":[{"text":"$escaped"}]}],"generationConfig":{"temperature":0.4,"responseMimeType":"application/json"}}"""
            val req = Request.Builder()
                .url(url)
                .post(bodyJson.toRequestBody("application/json".toMediaType()))
                .build()

            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@withContext builtIn
                val rawBody = resp.body?.string() ?: return@withContext builtIn
                val root = json.parseToJsonElement(rawBody).jsonObject
                val text = root["candidates"]?.jsonArray?.firstOrNull()
                    ?.jsonObject?.get("content")?.jsonObject?.get("parts")?.jsonArray
                    ?.firstOrNull()?.jsonObject?.get("text")?.jsonPrimitive?.content ?: return@withContext builtIn

                val cleaned = text.removePrefix("```json").removePrefix("```").removeSuffix("```").trim()
                val parsed = json.decodeFromString<DeepCoachResponse>(cleaned)
                parsed.copy(
                    source = "gemini",
                    modelUsed = "Gemini ($model)",
                    laneMatchups = builtIn.laneMatchups
                )
            }
        } catch (_: Exception) {
            builtIn
        }
    }
}
