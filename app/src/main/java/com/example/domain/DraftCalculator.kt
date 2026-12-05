package com.example.domain

import com.example.data.*
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

object DraftCalculator {

    private val tierBaseScore = mapOf(
        "SS" to 94.0,
        "S" to 85.0,
        "A" to 74.0,
        "B" to 63.0,
        "Trap" to 42.0
    )

    // MPL S15-S17 / M6-M7 Pro Tournament Flex Compatibility Database
    private val tournamentFlexMeta: Map<String, Map<Lane, Pair<Int, String>>> = mapOf(
        "minotaur" to mapOf(Lane.Roam to (94 to "Primary Roam tank"), Lane.EXP to (85 to "MPL EXP Flex")),
        "kalea" to mapOf(Lane.Roam to (95 to "S-Tier Roam"), Lane.EXP to (87 to "Pro MPL EXP Flex")),
        "gloo" to mapOf(Lane.EXP to (93 to "MPL EXP bully"), Lane.Roam to (88 to "MPL Roam flex")),
        "hylos" to mapOf(Lane.Roam to (93 to "Top MPL Roam"), Lane.EXP to (89 to "MPL EXP Flex"), Lane.Jungle to (81 to "Utility Jungle")),
        "gatotkaca" to mapOf(Lane.EXP to (91 to "MPL EXP meta"), Lane.Roam to (90 to "Pro Roam flex")),
        "edith" to mapOf(Lane.EXP to (91 to "MPL EXP staple"), Lane.Roam to (88 to "MPL Roam flex"), Lane.Gold to (76 to "Anti-dive Gold")),
        "khaleed" to mapOf(Lane.EXP to (92 to "High-tempo EXP"), Lane.Roam to (89 to "MPL Roam meta")),
        "hilda" to mapOf(Lane.Roam to (91 to "Pro invade Roam"), Lane.EXP to (89 to "MPL EXP flex")),
        "badang" to mapOf(Lane.EXP to (91 to "MPL EXP staple"), Lane.Roam to (88 to "Thunder Belt Roam")),
        "arlott" to mapOf(Lane.EXP to (92 to "Top MPL EXP"), Lane.Roam to (85 to "Pro Roam flex")),
        "chou" to mapOf(Lane.Roam to (93 to "MPL Roam flex"), Lane.EXP to (88 to "Classic EXP"), Lane.Gold to (77 to "Anti-MM Gold")),
        "ruby" to mapOf(Lane.EXP to (93 to "MPL EXP staple"), Lane.Gold to (89 to "MPL Gold flex"), Lane.Roam to (87 to "Pro Roam flex")),
        "harith" to mapOf(Lane.Gold to (94 to "S-Tier Gold Mage"), Lane.Mid to (89 to "Strong Mid flex"), Lane.Jungle to (80 to "Hyper Jungle")),
        "lunox" to mapOf(Lane.Mid to (90 to "Anti-tank Mid"), Lane.Gold to (88 to "MPL Gold flex"), Lane.EXP to (81 to "Tank-buster EXP")),
        "fredrinn" to mapOf(Lane.Jungle to (92 to "Tank-Jungler"), Lane.EXP to (86 to "Pro EXP flex")),
        "akai" to mapOf(Lane.Roam to (90 to "Pro Roam"), Lane.Jungle to (88 to "Utility Jungle"), Lane.EXP to (82 to "Tank EXP flex")),
        "baxia" to mapOf(Lane.Jungle to (92 to "Utility Jungle"), Lane.Roam to (85 to "Anti-heal Roam"), Lane.EXP to (82 to "Anti-sustain EXP")),
        "phoveus" to mapOf(Lane.EXP to (94 to "Anti-dash EXP"), Lane.Roam to (80 to "Counter-Roam flex")),
        "suyou" to mapOf(Lane.Jungle to (94 to "S-Tier Jungle"), Lane.EXP to (85 to "High-tempo EXP")),
        "julian" to mapOf(Lane.Jungle to (92 to "Burst Jungle"), Lane.EXP to (86 to "Flex EXP"), Lane.Mid to (84 to "Mid flex"))
    )

    private val comp5Beats: Map<CompArchetype5, Pair<CompArchetype5, CompArchetype5>> = mapOf(
        CompArchetype5.ENGAGE to (CompArchetype5.POKE to CompArchetype5.SPLIT),
        CompArchetype5.PROTECT to (CompArchetype5.ENGAGE to CompArchetype5.CATCH),
        CompArchetype5.POKE to (CompArchetype5.PROTECT to CompArchetype5.CATCH),
        CompArchetype5.SPLIT to (CompArchetype5.POKE to CompArchetype5.PROTECT),
        CompArchetype5.CATCH to (CompArchetype5.ENGAGE to CompArchetype5.SPLIT)
    )

    fun clamp(v: Double, lo: Double, hi: Double): Double = max(lo, min(hi, v))
    fun clampInt(v: Int, lo: Int, hi: Int): Int = max(lo, min(hi, v))

    fun isTrapPick(hero: Hero, bracket: RankBracket): Boolean {
        val s = hero.statsFor(bracket)
        if (s.tier == "Trap") return true
        val mplContest = hero.proTournament?.contestRate ?: 0.0
        return s.winRate < 45.8 && s.banRate < 4.5 && mplContest < 8.0
    }

    fun getHeroLaneCompatibility(hero: Hero, lane: Lane, bracket: RankBracket): HeroLaneCompatibility {
        val flex = tournamentFlexMeta[hero.id]?.get(lane)
        if (flex != null) {
            val isNatural = hero.parsedLanes().contains(lane)
            return HeroLaneCompatibility(
                lane = lane,
                compatibilityPct = flex.first,
                tierLabel = if (isNatural) "Natural Meta" else "Tournament Flex",
                isTournamentFlex = !isNatural,
                proNote = flex.second
            )
        }
        val parsed = hero.parsedLanes()
        if (parsed.contains(lane)) {
            val pct = if (parsed.firstOrNull() == lane) 94 else 88
            return HeroLaneCompatibility(lane, pct, "Natural Meta", false, "Primary ${lane.label} kit")
        }
        val mplLane = hero.proTournament?.mplLanes?.get(lane.label)
        if (mplLane != null && mplLane.picks >= 2) {
            val pct = clampInt(78 + mplLane.picks * 2, 78, 91)
            return HeroLaneCompatibility(lane, pct, "Tournament Flex", true, "MPL ${lane.label} (${mplLane.picks}g)")
        }
        // Kit heuristic for off-role lanes
        val a = hero.attributes
        val score = when (lane) {
            Lane.EXP -> 32 + a.frontline * 0.28 + a.sustain * 0.25
            Lane.Jungle -> 30 + a.objective * 0.28 + a.mobility * 0.22 + a.burst * 0.14
            Lane.Mid -> 30 + (if (hero.damageType == "Magic") 22 else 4) + a.burst * 0.22
            Lane.Gold -> 28 + a.sustainedDps * 0.30 + hero.powerSpikes.late * 0.20
            Lane.Roam -> 30 + a.cc * 0.28 + a.frontline * 0.22 + (if (hero.roles.contains("Support")) 18 else 0)
        }
        val pct = clampInt(score.roundToInt(), 24, 74)
        val label = when {
            pct >= 68 -> "Viable Flex"
            pct >= 52 -> "Situational"
            else -> "Off-Meta Risk"
        }
        return HeroLaneCompatibility(lane, pct, label, false, "Off-role ${lane.label} adaptation")
    }

    fun getHeroMetaScore(hero: Hero, bracket: RankBracket, assignedLane: Lane? = null): Double {
        val stats = hero.statsFor(bracket)
        val tierScore = tierBaseScore[stats.tier] ?: 63.0

        var combined = if (stats.powerIndex != null && stats.powerIndex.isFinite()) {
            stats.powerIndex * 0.72 + tierScore * 0.28
        } else {
            val effectiveVol = stats.pickRate + stats.banRate * 0.65
            val volWeight = effectiveVol / (effectiveVol + if (bracket == RankBracket.PRO_META) 10.0 else 7.0)
            val shrunkWr = 50.0 + (stats.winRate - 50.0) * (0.28 + 0.72 * volWeight)
            val wrScore = clamp(62.0 + (shrunkWr - 50.0) * 6.5, 18.0, 99.0)
            val mplContest = hero.proTournament?.contestRate ?: 0.0
            val mplAuthority = if (mplContest > 0.0) {
                clamp(34.0 + 7.2 * (ln(1.0 + mplContest) / ln(2.0)), 24.0, 96.0)
            } else 32.0
            val mplWeight = when (bracket) {
                RankBracket.PRO_META -> 0.52
                RankBracket.MYTHICAL_GLORY -> 0.20
                RankBracket.LEGEND_MYTHIC -> 0.12
            }
            val trendAdj = clamp((hero.trend1dDelta ?: 0.0) * 1.1, -2.2, 2.2)
            wrScore * (0.58 - mplWeight * 0.45) + tierScore * 0.34 + mplAuthority * mplWeight + trendAdj
        }

        if (assignedLane != null) {
            val compat = getHeroLaneCompatibility(hero, assignedLane, bracket)
            combined += when {
                compat.compatibilityPct >= 90 -> 1.8
                compat.compatibilityPct >= 82 -> if (compat.isTournamentFlex) 0.8 else 0.0
                compat.compatibilityPct >= 70 -> -(82 - compat.compatibilityPct) * 0.25
                else -> -(3.0 + (70 - compat.compatibilityPct) * 0.34)
            }
        }
        return clamp((combined * 10.0).roundToInt() / 10.0, 15.0, 100.0)
    }

    data class PairwiseEdge(val delta: Double, val empiricalWrDelta: Double?, val reason: String)

    fun evaluateHeroMatchup(heroA: Hero, heroB: Hero, sameLane: Boolean): PairwiseEdge {
        var delta = 0.0
        val reasonsA = mutableListOf<String>()
        val reasonsB = mutableListOf<String>()

        val directEmpA = heroA.empiricalCounters?.get(heroB.id)
        val directEmpB = heroB.empiricalCounters?.get(heroA.id)
        val empiricalWrDelta: Double? = when {
            directEmpA != null && directEmpB != null -> (directEmpA - directEmpB) / 2.0
            directEmpA != null -> directEmpA
            directEmpB != null -> -directEmpB
            else -> null
        }

        if (empiricalWrDelta != null && abs(empiricalWrDelta) >= 0.4) {
            delta += clamp(empiricalWrDelta * 3.1, -15.5, 15.5)
            val txt = "Live GMS +${"%.1f".format(abs(empiricalWrDelta))}% WR counter"
            if (empiricalWrDelta > 0) reasonsA += txt else reasonsB += txt
        }

        val curatedScale = if (empiricalWrDelta != null) 0.35 else 1.0
        val aStrongVsB = heroA.strongAgainst.contains(heroB.id)
        val bWeakVsA = heroB.weakAgainst.contains(heroA.id)
        val bStrongVsA = heroB.strongAgainst.contains(heroA.id)
        val aWeakVsB = heroA.weakAgainst.contains(heroB.id)

        if (aStrongVsB && bWeakVsA) {
            delta += 14.0 * curatedScale; reasonsA += "Hard direct counter"
        } else if (aStrongVsB || bWeakVsA) {
            delta += 9.0 * curatedScale; reasonsA += "Direct kit counter"
        }
        if (bStrongVsA && aWeakVsB) {
            delta -= 14.0 * curatedScale; reasonsB += "Hard direct counter"
        } else if (bStrongVsA || aWeakVsB) {
            delta -= 9.0 * curatedScale; reasonsB += "Direct kit counter"
        }

        val tagsA = heroA.tags
        val tagsB = heroB.tags
        if ("Anti-Dash" in tagsA && "High-Mobility" in tagsB) { delta += 5.5; reasonsA += "Anti-Dash shuts down mobility" }
        if ("Anti-Dash" in tagsB && "High-Mobility" in tagsA) { delta -= 5.5; reasonsB += "Anti-Dash shuts down mobility" }
        if ("Cleanse" in tagsA && ("Hard-Engage" in tagsB || "Wombo-Combo" in tagsB) && heroB.attributes.cc >= 80) {
            delta += 6.0; reasonsA += "Cleanse negates hard engage"
        }
        if ("Cleanse" in tagsB && ("Hard-Engage" in tagsA || "Wombo-Combo" in tagsA) && heroA.attributes.cc >= 80) {
            delta -= 6.0; reasonsB += "Cleanse negates hard engage"
        }
        if ("Anti-Heal" in tagsA && ("Healer" in tagsB || heroB.attributes.sustain >= 84)) {
            delta += 5.5; reasonsA += "Anti-Heal cripples sustain"
        }
        if ("Anti-Heal" in tagsB && ("Healer" in tagsA || heroA.attributes.sustain >= 84)) {
            delta -= 5.5; reasonsB += "Anti-Heal cripples sustain"
        }
        if ("Anti-Projectile" in tagsA && "Marksman" in heroB.roles) { delta += 6.0; reasonsA += "Shield reflects projectile DPS" }
        if ("Anti-Projectile" in tagsB && "Marksman" in heroA.roles) { delta -= 6.0; reasonsB += "Shield reflects projectile DPS" }
        if ("Tank-Shredder" in tagsA && heroB.attributes.frontline >= 85) { delta += 5.0; reasonsA += "Shreds high-HP frontline" }
        if ("Tank-Shredder" in tagsB && heroA.attributes.frontline >= 85) { delta -= 5.0; reasonsB += "Shreds high-HP frontline" }
        if (("Backline-Dive" in tagsA || heroA.attributes.burst >= 90) && heroB.attributes.mobility <= 34 && heroB.attributes.frontline <= 32) {
            delta += 4.5; reasonsA += "Dive burst punishes low mobility"
        }
        if (("Backline-Dive" in tagsB || heroB.attributes.burst >= 90) && heroA.attributes.mobility <= 34 && heroA.attributes.frontline <= 32) {
            delta -= 4.5; reasonsB += "Dive burst punishes low mobility"
        }

        if (sameLane && delta != 0.0) delta *= 1.25
        val winReasons = if (delta >= 0.0) reasonsA else reasonsB
        val reason = winReasons.firstOrNull() ?: if (sameLane) "Favorable lane pressure" else "Kit matchup advantage"
        return PairwiseEdge((delta * 10.0).roundToInt() / 10.0, empiricalWrDelta, reason)
    }

    data class CompEval(
        val pillars: TeamPillars,
        val synergyBonus: Double,
        val compositeScore: Double,
        val damageMix: DamageMix,
        val primaryComp: CompArchetype5
    )

    fun evaluateTeamComposition(slots: List<DraftSlot>, heroMap: Map<String, Hero>): CompEval {
        val drafted = slots.mapNotNull { slot -> slot.heroId?.let { heroMap[it] }?.let { slot to it } }
        if (drafted.isEmpty()) {
            return CompEval(TeamPillars(), 0.0, 50.0, DamageMix(), CompArchetype5.ENGAGE)
        }

        val heroes = drafted.map { it.second }
        val count = heroes.size
        val completeness = count / 5.0

        val frontlines = heroes.map { it.attributes.frontline }.sortedDescending()
        val sustains = heroes.map { it.attributes.sustain }.sortedDescending()
        val pFront = frontlines[0].toDouble()
        val sFront = frontlines.getOrNull(1)?.toDouble() ?: (pFront * 0.55)
        val topSus = if (sustains.size >= 2) (sustains[0] + sustains[1]) / 2.0 else sustains[0].toDouble()
        val hasHeal = heroes.any { "Healer" in it.tags || "Shield-Sustain" in it.tags }
        var frontScore = pFront * 0.45 + sFront * 0.30 + topSus * 0.25 + (if (hasHeal) 6.0 else 0.0)
        if (count >= 3 && pFront < 68.0) frontScore -= 18.0
        val frontlineSustain = clampInt(frontScore.roundToInt(), 10, 100)

        val ccs = heroes.map { it.attributes.cc }.sortedDescending()
        val topCC = ccs[0].toDouble()
        val secCC = ccs.getOrNull(1)?.toDouble() ?: (topCC * 0.6)
        val thdCC = ccs.getOrNull(2)?.toDouble() ?: (secCC * 0.55)
        val hardEng = heroes.count { "Hard-Engage" in it.tags }
        var ccScore = topCC * 0.46 + secCC * 0.32 + thdCC * 0.22 + when {
            hardEng >= 2 -> 7.0; hardEng == 1 -> 3.0; else -> -6.0
        }
        if (count >= 3 && topCC < 60.0) ccScore -= 16.0
        val hardCC = clampInt(ccScore.roundToInt(), 8, 100)

        val bursts = heroes.map { it.attributes.burst }.sortedDescending()
        val dpsList = heroes.map { it.attributes.sustainedDps }.sortedDescending()
        val topBurst = if (bursts.size >= 2) bursts[0] * 0.6 + bursts[1] * 0.4 else bursts[0].toDouble()
        val topDps = if (dpsList.size >= 2) dpsList[0] * 0.6 + dpsList[1] * 0.4 else dpsList[0].toDouble()
        var dpsScore = (topBurst + topDps) * 0.5 - abs(topBurst - topDps) * 0.28 +
            (if (heroes.any { it.attributes.objective >= 82 }) 6.0 else -4.0)
        if (count >= 3 && (topDps < 68.0 || topBurst < 65.0)) dpsScore -= 14.0
        val dpsBalance = clampInt(dpsScore.roundToInt(), 12, 100)

        var physW = 0.0; var magW = 0.0; var trueW = 0.0
        for (h in heroes) {
            val f = if (h.attributes.burst + h.attributes.sustainedDps >= 135) 1.25 else 0.85
            when (h.damageType) {
                "Physical" -> physW += f
                "Magic" -> magW += f
                "Hybrid" -> { physW += f * 0.5; magW += f * 0.5 }
                "True" -> { trueW += f * 0.7; physW += f * 0.3 }
            }
        }
        val totW = (physW + magW + trueW).coerceAtLeast(1.0)
        val physPct = ((physW / totW) * 100.0).roundToInt()
        val magPct = ((magW / totW) * 100.0).roundToInt()
        val truePct = max(0, 100 - physPct - magPct)

        val purePhys = heroes.count { it.damageType == "Physical" }
        val pureMag = heroes.count { it.damageType == "Magic" }
        var splitScore = when (count) {
            1 -> 72.0
            2 -> if (purePhys == 2 || pureMag == 2) 62.0 else 86.0
            else -> {
                val dom = max(physPct, magPct).toDouble()
                var s = if (dom <= 65.0) 94.0 - abs(dom - 55.0) * 0.4 else 90.0 - (dom - 65.0) * 1.85
                if (purePhys >= 4 || pureMag >= 4) s = min(s, if (purePhys == 5 || pureMag == 5) 24.0 else 44.0)
                if (heroes.any { it.damageType == "True" }) s += 8.0
                s
            }
        }
        val damageSplit = clampInt(splitScore.roundToInt(), 18, 100)

        val avgE = heroes.map { it.powerSpikes.early }.average()
        val avgM = heroes.map { it.powerSpikes.mid }.average()
        val avgL = heroes.map { it.powerSpikes.late }.average()
        val tempoScaling = clampInt(
            ((avgE * 0.32 + avgM * 0.36 + avgL * 0.32) * 0.72 +
                max(avgE, max(avgM, avgL)) * 0.28 -
                max(0.0, 62.0 - min(avgE, min(avgM, avgL))) * 0.55).roundToInt(),
            20, 100
        )

        val objs = heroes.map { it.attributes.objective }.sortedDescending()
        val objSiege = clampInt(
            (objs[0] * 0.44 + (objs.getOrNull(1)?.toDouble() ?: objs[0] * 0.65) * 0.28 + topDps * 0.22 +
                (if (heroes.any { "Marksman" in it.roles || "Split-Push" in it.tags }) 8.0 else if (count >= 4) -12.0 else 0.0) +
                (if (heroes.any { "Objective-Secure" in it.tags }) 6.0 else 0.0)).roundToInt(),
            15, 100
        )

        val waveScores = heroes.map { h ->
            val bonus = if ("Mage" in h.roles || "Poke-Zone" in h.tags || "Split-Push" in h.tags) 12.0 else 0.0
            clamp(h.attributes.sustainedDps * 0.42 + h.attributes.burst * 0.30 + h.attributes.objective * 0.28 + bonus, 20.0, 100.0)
        }.sortedDescending()
        val waveClearFarm = clampInt(
            (waveScores.take(3).average() + if (heroes.any { "Mage" in it.roles && it.attributes.burst >= 78 }) 7.0 else 0.0).roundToInt(),
            18, 100
        )

        val mobs = heroes.map { it.attributes.mobility }.sortedDescending()
        val mobilityMacro = clampInt(
            (mobs.average() * 0.54 + (if (mobs.size >= 2) (mobs[0] + mobs[1]) / 2.0 else mobs[0].toDouble()) * 0.34 +
                heroes.count { "Global-Macro" in it.tags } * 8.0 +
                heroes.count { "Split-Push" in it.tags } * 5.0).roundToInt(),
            16, 100
        )

        var synPairs = 0
        var empSyn = 0.0
        for (i in heroes.indices) {
            for (j in i + 1 until heroes.size) {
                val a = heroes[i]; val b = heroes[j]
                val empA = a.empiricalSynergies?.get(b.id)
                val empB = b.empiricalSynergies?.get(a.id)
                val pair = when {
                    empA != null && empB != null -> (empA + empB) / 2.0
                    empA != null -> empA
                    empB != null -> empB
                    else -> null
                }
                if (pair != null) empSyn += clamp(pair * 1.35, -9.0, 7.0)
                if (b.id in a.synergiesWith || a.id in b.synergiesWith) synPairs++
            }
        }
        val synergyBonus = clamp(synPairs * 2.1 + empSyn, -14.0, 14.0)
        val rawPillarAvg = frontlineSustain * 0.16 + hardCC * 0.16 + dpsBalance * 0.14 +
            damageSplit * 0.13 + tempoScaling * 0.11 + objSiege * 0.11 + waveClearFarm * 0.10 + mobilityMacro * 0.09
        val stabilized = rawPillarAvg * (0.45 + 0.55 * completeness) + 50.0 * (0.55 * (1.0 - completeness))
        val compositeScore = clamp(((stabilized + synergyBonus) * 10.0).roundToInt() / 10.0, 10.0, 100.0)

        // Classify primary 5-Comp archetype
        val compScores = CompArchetype5.entries.associateWith { comp ->
            heroes.sumOf { h -> scoreHeroCompAffinity(h, comp) }
        }
        val primaryComp = compScores.maxByOrNull { it.value }?.key ?: CompArchetype5.ENGAGE

        return CompEval(
            pillars = TeamPillars(frontlineSustain, hardCC, dpsBalance, damageSplit, tempoScaling, objSiege, waveClearFarm, mobilityMacro),
            synergyBonus = (synergyBonus * 10.0).roundToInt() / 10.0,
            compositeScore = compositeScore,
            damageMix = DamageMix(physPct, magPct, truePct),
            primaryComp = primaryComp
        )
    }

    private fun scoreHeroCompAffinity(hero: Hero, comp: CompArchetype5): Int {
        val tags = hero.tags
        return when (comp) {
            CompArchetype5.POKE -> (if ("Poke-Zone" in tags) 40 else 0) + (if ("Mage" in hero.roles) 18 else 0) + hero.attributes.burst / 4
            CompArchetype5.ENGAGE -> (if ("Hard-Engage" in tags) 38 else 0) + (if ("Wombo-Combo" in tags) 26 else 0) + hero.attributes.cc / 3
            CompArchetype5.SPLIT -> (if ("Split-Push" in tags) 40 else 0) + (if ("Global-Macro" in tags) 24 else 0) + hero.attributes.mobility / 3
            CompArchetype5.CATCH -> (if ("Pick-Off" in tags) 38 else 0) + (if ("Backline-Dive" in tags) 24 else 0) + hero.attributes.burst / 3
            CompArchetype5.PROTECT -> (if ("Healer" in tags || "Cleanse" in tags) 40 else 0) +
                (if ("Hypercarry" in tags || "Shield-Sustain" in tags) 28 else 0) + hero.powerSpikes.late / 4
        }
    }

    fun detectTeamWarnings(
        slots: List<DraftSlot>,
        heroMap: Map<String, Hero>,
        pillars: TeamPillars,
        bracket: RankBracket
    ): List<TeamWarning> {
        val warnings = mutableListOf<TeamWarning>()
        val drafted = slots.mapNotNull { s -> s.heroId?.let { heroMap[it] }?.let { s to it } }
        if (drafted.isEmpty()) return warnings
        val heroes = drafted.map { it.second }

        for (h in heroes) {
            if (isTrapPick(h, bracket)) {
                val st = h.statsFor(bracket)
                warnings += TeamWarning(
                    "trap-${h.id}",
                    WarningSeverity.CRITICAL,
                    "Trap Pick: ${h.name} (${"%.1f".format(st.winRate)}% WR)",
                    "Sub-46% WR in this bracket with low tournament backing drags lineup reliability."
                )
            }
        }
        for (i in heroes.indices) {
            for (j in i + 1 until heroes.size) {
                val a = heroes[i]; val b = heroes[j]
                val emp = a.empiricalSynergies?.get(b.id) ?: b.empiricalSynergies?.get(a.id)
                if (emp != null && emp <= -4.5) {
                    warnings += TeamWarning(
                        "antisyn-${a.id}-${b.id}",
                        if (emp <= -7.5) WarningSeverity.CRITICAL else WarningSeverity.WARNING,
                        "Anti-Synergy: ${a.name} + ${b.name} (${"%.1f".format(emp)}% WR)",
                        "Live ranked telemetry shows overlapping farm/role conflict."
                    )
                }
            }
        }
        if (drafted.size >= 3) {
            if (heroes.maxOf { it.attributes.frontline } < 70 || pillars.frontlineSustain < 52) {
                warnings += TeamWarning("no-front", WarningSeverity.CRITICAL, "Missing Frontline Tank", "Squishy lineup cannot check river bushes or zone Turtle/Lord pits.")
            }
            if (heroes.maxOf { it.attributes.cc } < 62 || pillars.hardCC < 50) {
                warnings += TeamWarning("no-cc", WarningSeverity.WARNING, "Low Hard Crowd Control", "Struggles to stop hyper-mobile assassins or cancel channeled ultimates.")
            }
            val purePhys = heroes.count { it.damageType == "Physical" }
            val pureMag = heroes.count { it.damageType == "Magic" }
            if (purePhys >= 4) {
                warnings += TeamWarning("all-phys", WarningSeverity.CRITICAL, "Heavy Physical Damage ($purePhys heroes)", "Enemy tanks can stack Antique Cuirass & Blade Armor cheaply.")
            } else if (pureMag >= 4) {
                warnings += TeamWarning("all-mag", WarningSeverity.CRITICAL, "Heavy Magic Damage ($pureMag heroes)", "Enemy team can nullify damage with Athena's Shield & Radiant Armor.")
            }
        }
        return warnings
    }

    fun calculateDraftAnalysis(
        blueSlots: List<DraftSlot>,
        redSlots: List<DraftSlot>,
        heroes: List<Hero>,
        bracket: RankBracket
    ): DraftAnalysisResult {
        val heroMap = heroes.associateBy { it.id }
        val blueDrafted = blueSlots.mapNotNull { s -> s.heroId?.let { heroMap[it] }?.let { s to it } }
        val redDrafted = redSlots.mapNotNull { s -> s.heroId?.let { heroMap[it] }?.let { s to it } }

        val blueComp = evaluateTeamComposition(blueSlots, heroMap)
        val redComp = evaluateTeamComposition(redSlots, heroMap)

        val metaBlue = if (blueDrafted.isEmpty()) 50.0 else blueDrafted.map { (s, h) -> getHeroMetaScore(h, bracket, s.lane) }.average()
        val metaRed = if (redDrafted.isEmpty()) 50.0 else redDrafted.map { (s, h) -> getHeroMetaScore(h, bracket, s.lane) }.average()

        var rawCounterDelta = 0.0
        val matchups = mutableListOf<PairwiseMatchup>()
        for ((bSlot, bHero) in blueDrafted) {
            for ((rSlot, rHero) in redDrafted) {
                val edge = evaluateHeroMatchup(bHero, rHero, bSlot.lane == rSlot.lane)
                rawCounterDelta += edge.delta
                if (abs(edge.delta) >= 5.0) {
                    matchups += PairwiseMatchup(
                        blueHeroId = bHero.id,
                        blueHeroName = bHero.name,
                        redHeroId = rHero.id,
                        redHeroName = rHero.name,
                        advantageSide = if (edge.delta >= 0) TeamSide.BLUE else TeamSide.RED,
                        magnitude = abs(edge.delta),
                        reason = edge.reason
                    )
                }
            }
        }
        val pairCount = max(1, blueDrafted.size * redDrafted.size)
        val normalizedCounter = clamp(rawCounterDelta / (pairCount * 0.45), -32.0, 32.0)
        val counterBlue = clamp(50.0 + normalizedCounter * 0.9, 15.0, 85.0)
        val counterRed = clamp(50.0 - normalizedCounter * 0.9, 15.0, 85.0)

        // 5-Comp Matrix Edge
        val compMatrix = if (blueDrafted.size >= 2 && redDrafted.size >= 2) {
            val bBeatsR = comp5Beats[blueComp.primaryComp]?.let { it.first == redComp.primaryComp || it.second == redComp.primaryComp } == true
            val rBeatsB = comp5Beats[redComp.primaryComp]?.let { it.first == blueComp.primaryComp || it.second == blueComp.primaryComp } == true
            val winner = when {
                bBeatsR -> TeamSide.BLUE
                rBeatsB -> TeamSide.RED
                else -> null
            }
            val headline = when (winner) {
                TeamSide.BLUE -> "Blue ${blueComp.primaryComp.shortLabel} counters Red ${redComp.primaryComp.shortLabel}"
                TeamSide.RED -> "Red ${redComp.primaryComp.shortLabel} counters Blue ${blueComp.primaryComp.shortLabel}"
                null -> "Mirror / Neutral Comp: ${blueComp.primaryComp.shortLabel} vs ${redComp.primaryComp.shortLabel}"
            }
            val explanation = when (winner) {
                TeamSide.BLUE -> "${blueComp.primaryComp.label} holds structural macro leverage over ${redComp.primaryComp.label}."
                TeamSide.RED -> "${redComp.primaryComp.label} holds structural macro leverage over ${blueComp.primaryComp.label}."
                null -> "Execution, vision control, and objective timing decide this matchup."
            }
            CompMatrixSummary(blueComp.primaryComp, redComp.primaryComp, winner, headline, explanation)
        } else null

        val compEdge = when (compMatrix?.winner) {
            TeamSide.BLUE -> 3.0
            TeamSide.RED -> -3.0
            null -> 0.0
        }

        val totalDelta = (metaBlue - metaRed) * 0.36 +
            (counterBlue - counterRed) * 0.34 +
            (blueComp.compositeScore - redComp.compositeScore) * 0.30 +
            compEdge

        val totalHeroes = blueDrafted.size + redDrafted.size
        val damping = if (totalHeroes == 0) 0.0 else (0.35 + 0.65 * (totalHeroes / 10.0))
        val logistic = 1.0 / (1.0 + exp(-(totalDelta * damping) / 11.5))
        val blueProb = if (totalHeroes == 0) 50.0 else clamp((logistic * 1000.0).roundToInt() / 10.0, 12.0, 88.0)
        val redProb = ((100.0 - blueProb) * 10.0).roundToInt() / 10.0

        val favored = when {
            abs(blueProb - 50.0) < 1.8 -> null
            blueProb > 50.0 -> TeamSide.BLUE
            else -> TeamSide.RED
        }

        return DraftAnalysisResult(
            blueWinProb = blueProb,
            redWinProb = redProb,
            confidence = (totalHeroes * 10).coerceIn(0, 100),
            favoredSide = favored,
            blueHeroCount = blueDrafted.size,
            redHeroCount = redDrafted.size,
            components = ComponentBreakdown(
                metaScoreBlue = (metaBlue * 10.0).roundToInt() / 10.0,
                metaScoreRed = (metaRed * 10.0).roundToInt() / 10.0,
                counterScoreBlue = (counterBlue * 10.0).roundToInt() / 10.0,
                counterScoreRed = (counterRed * 10.0).roundToInt() / 10.0,
                compScoreBlue = blueComp.compositeScore,
                compScoreRed = redComp.compositeScore
            ),
            bluePillars = blueComp.pillars,
            redPillars = redComp.pillars,
            keyMatchups = matchups.sortedByDescending { it.magnitude }.take(6),
            blueWarnings = detectTeamWarnings(blueSlots, heroMap, blueComp.pillars, bracket),
            redWarnings = detectTeamWarnings(redSlots, heroMap, redComp.pillars, bracket),
            blueDamageMix = blueComp.damageMix,
            redDamageMix = redComp.damageMix,
            compMatrix = compMatrix
        )
    }

    fun computeMatchPowerCurve(
        blueSlots: List<DraftSlot>,
        redSlots: List<DraftSlot>,
        heroes: List<Hero>,
        overallBlueProb: Double
    ): MatchPowerCurve {
        val heroMap = heroes.associateBy { it.id }
        val blue = blueSlots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
        val red = redSlots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
        if (blue.isEmpty() && red.isEmpty()) return MatchPowerCurve()

        val minutes = listOf(6 to "06m", 10 to "10m", 14 to "14m", 18 to "18m")
        val rawPoints = minutes.map { (min, label) ->
            val bVal = if (blue.isEmpty()) 50.0 else blue.map { h ->
                when (min) {
                    6 -> h.timeCurve?.m6 ?: (42.0 + h.powerSpikes.early * 0.16)
                    10 -> h.timeCurve?.m10 ?: (42.0 + (h.powerSpikes.early + h.powerSpikes.mid) * 0.08)
                    14 -> h.timeCurve?.m14 ?: (42.0 + h.powerSpikes.mid * 0.16)
                    else -> h.timeCurve?.m18 ?: (42.0 + h.powerSpikes.late * 0.16)
                }
            }.average()
            val rVal = if (red.isEmpty()) 50.0 else red.map { h ->
                when (min) {
                    6 -> h.timeCurve?.m6 ?: (42.0 + h.powerSpikes.early * 0.16)
                    10 -> h.timeCurve?.m10 ?: (42.0 + (h.powerSpikes.early + h.powerSpikes.mid) * 0.08)
                    14 -> h.timeCurve?.m14 ?: (42.0 + h.powerSpikes.mid * 0.16)
                    else -> h.timeCurve?.m18 ?: (42.0 + h.powerSpikes.late * 0.16)
                }
            }.average()
            val shift = (bVal - rVal) * 0.95
            val bProb = clamp(((overallBlueProb + shift) * 10.0).roundToInt() / 10.0, 15.0, 85.0)
            MatchPowerCurvePoint(min, bProb, ((100.0 - bProb) * 10.0).roundToInt() / 10.0, label)
        }

        val bPeak = rawPoints.maxBy { it.blueWinPct }
        val rPeak = rawPoints.maxBy { it.redWinPct }
        val callout = when {
            bPeak.minute <= 10 && rPeak.minute >= 14 -> "Blue must snowball early (${bPeak.label}) before Red outscales at ${rPeak.label}."
            rPeak.minute <= 10 && bPeak.minute >= 14 -> "Red holds early tempo (${rPeak.label}); Blue wins if game reaches ${bPeak.label}."
            bPeak.blueWinPct >= 56.0 -> "Blue peaks hardest at ${bPeak.label} (${"%.1f".format(bPeak.blueWinPct)}%) — force Lord/Turtle fights then."
            rPeak.redWinPct >= 56.0 -> "Red peaks hardest at ${rPeak.label} (${"%.1f".format(rPeak.redWinPct)}%) — play around that spike window."
            else -> "Balanced power curve across 6m–18m; mid-lane priority and Retribution contests decide."
        }
        return MatchPowerCurve(rawPoints, bPeak.minute, bPeak.blueWinPct, rPeak.minute, rPeak.redWinPct, callout)
    }

    fun getTopPickRecommendations(
        side: TeamSide,
        targetLane: Lane,
        blueSlots: List<DraftSlot>,
        redSlots: List<DraftSlot>,
        bannedIds: Set<String>,
        heroes: List<Hero>,
        bracket: RankBracket,
        profile: PlayerProfile,
        limit: Int = 5
    ): List<PickRecommendation> {
        val heroMap = heroes.associateBy { it.id }
        val used = (blueSlots.mapNotNull { it.heroId } + redSlots.mapNotNull { it.heroId } + bannedIds).toSet()
        val allySlots = if (side == TeamSide.BLUE) blueSlots else redSlots
        val enemySlots = if (side == TeamSide.BLUE) redSlots else blueSlots
        val allies = allySlots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
        val enemies = enemySlots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }

        val needsFrontline = allies.size >= 2 && allies.none { it.attributes.frontline >= 75 }
        val needsCC = allies.size >= 2 && allies.none { it.attributes.cc >= 75 }
        val needsMagic = allies.size >= 2 && allies.none { it.damageType == "Magic" }

        return heroes
            .filter { it.id !in used }
            .map { hero ->
                val compat = getHeroLaneCompatibility(hero, targetLane, bracket)
                val metaScore = getHeroMetaScore(hero, bracket, targetLane)

                var counterSum = 0.0
                val matched = mutableListOf<String>()
                for (enemy in enemies) {
                    val edge = evaluateHeroMatchup(hero, enemy, enemySlots.any { it.heroId == enemy.id && it.lane == targetLane })
                    counterSum += edge.delta
                    if (edge.delta >= 5.5) matched += enemy.name
                }
                val counterScore = clamp(55.0 + counterSum * 1.4, 15.0, 99.0)

                var synScore = 60.0
                for (ally in allies) {
                    if (ally.id in hero.synergiesWith || hero.id in ally.synergiesWith) synScore += 9.0
                    val emp = hero.empiricalSynergies?.get(ally.id)
                    if (emp != null) synScore += clamp(emp * 2.5, -14.0, 12.0)
                }
                var fillsGap: String? = null
                if (needsFrontline && hero.attributes.frontline >= 76) { synScore += 10.0; fillsGap = "Adds Frontline" }
                else if (needsCC && hero.attributes.cc >= 76) { synScore += 9.0; fillsGap = "Adds Hard CC" }
                else if (needsMagic && hero.damageType == "Magic") { synScore += 8.0; fillsGap = "Balances Magic DMG" }
                synScore = clamp(synScore, 20.0, 99.0)

                val poolTag = profile.tagFor(hero.id)
                val poolMod = if (profile.usePoolWeighting) {
                    when (poolTag) {
                        HeroMasteryTag.MAIN -> 6.5
                        HeroMasteryTag.COMFORT -> 3.0
                        HeroMasteryTag.AVOID -> -10.0
                        null -> 0.0
                    }
                } else 0.0

                val lanePenalty = if (compat.compatibilityPct < 75) (75 - compat.compatibilityPct) * 0.7 else 0.0
                val total = clamp(metaScore * 0.44 + counterScore * 0.34 + synScore * 0.22 + poolMod - lanePenalty, 10.0, 99.0)

                val reasons = buildList {
                    val st = hero.statsFor(bracket)
                    add("${st.tier}-Tier · ${"%.1f".format(st.winRate)}% WR")
                    if (matched.isNotEmpty()) add("Counters ${matched.take(2).joinToString(" & ")}")
                    if (fillsGap != null) add(fillsGap)
                    if (compat.isTournamentFlex) add("MPL ${targetLane.label} Flex")
                }
                PickRecommendation(
                    hero = hero,
                    totalScore = (total * 10.0).roundToInt() / 10.0,
                    metaScore = metaScore,
                    counterScore = counterScore,
                    synergyScore = synScore,
                    isTrap = isTrapPick(hero, bracket),
                    laneCompatPct = compat.compatibilityPct,
                    poolStatus = poolTag,
                    reasons = reasons,
                    countersMatched = matched,
                    fillsGap = fillsGap
                )
            }
            .sortedByDescending { it.totalScore }
            .take(limit)
    }

    fun getSmartBanRecommendations(
        banningSide: TeamSide,
        bannedIds: Set<String>,
        blueSlots: List<DraftSlot>,
        redSlots: List<DraftSlot>,
        heroes: List<Hero>,
        bracket: RankBracket,
        limit: Int = 5
    ): List<SmartBanRecommendation> {
        val heroMap = heroes.associateBy { it.id }
        val picked = (blueSlots.mapNotNull { it.heroId } + redSlots.mapNotNull { it.heroId }).toSet()
        val allies = (if (banningSide == TeamSide.BLUE) blueSlots else redSlots).mapNotNull { it.heroId?.let { id -> heroMap[id] } }

        return heroes
            .filter { it.id !in bannedIds && it.id !in picked }
            .map { hero ->
                val st = hero.statsFor(bracket)
                val mplContest = hero.proTournament?.contestRate ?: 0.0
                var threatToAllies = 0.0
                val threatens = mutableListOf<String>()
                for (ally in allies) {
                    val edge = evaluateHeroMatchup(hero, ally, false)
                    if (edge.delta >= 6.0) {
                        threatToAllies += edge.delta
                        threatens += ally.name
                    }
                }
                val score = st.banRate * 1.15 + max(0.0, st.winRate - 49.0) * 4.5 + mplContest * 0.4 + threatToAllies * 1.8
                val tag = when {
                    threatens.isNotEmpty() -> "Protects ${threatens.first()}"
                    st.banRate >= 35.0 || st.tier == "SS" -> "Must-Ban Meta"
                    else -> "High Contest"
                }
                val reason = if (threatens.isNotEmpty()) {
                    "Hard-counters ${threatens.take(2).joinToString(" & ")} · ${"%.1f".format(st.banRate)}% ban rate"
                } else {
                    "${st.tier}-Tier priority threat · ${"%.1f".format(st.winRate)}% WR / ${"%.1f".format(st.banRate)}% BR"
                }
                SmartBanRecommendation(hero, score, tag, reason, st.banRate, st.winRate)
            }
            .sortedByDescending { it.priorityScore }
            .take(limit)
    }
}
