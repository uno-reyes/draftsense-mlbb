package com.example.domain

import com.example.data.*
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.roundToInt

object SoloQueueEngine {

    private val blueTurns = mapOf(1 to 1, 2 to 4, 3 to 5, 4 to 8, 5 to 9)
    private val redTurns = mapOf(1 to 2, 2 to 3, 3 to 6, 4 to 7, 5 to 10)

    fun getGlobalTurn(side: TeamSide, pickOrder: Int): Int =
        (if (side == TeamSide.BLUE) blueTurns[pickOrder] else redTurns[pickOrder]) ?: 1

    fun getPickContext(side: TeamSide, pickOrder: Int): SoloQPickContext {
        val globalTurn = getGlobalTurn(side, pickOrder)
        val enemySide = side.opposite()
        var alliesBefore = 0
        var enemiesBefore = 0
        for (i in 1..5) {
            if (getGlobalTurn(side, i) < globalTurn) alliesBefore++
            if (getGlobalTurn(enemySide, i) < globalTurn) enemiesBefore++
        }
        val hiddenAfter = 5 - enemiesBefore
        val (stage, label, advice) = when {
            hiddenAfter >= 4 -> Triple(
                "blind_early",
                if (globalTurn == 1) "Blind First Pick (S1)" else "Early Rotation Pick",
                "Enemy still has $hiddenAfter hidden picks. Prioritize blind-safe, flex-lane, or hard-to-counter meta staples."
            )
            hiddenAfter >= 2 -> Triple(
                "mid_draft",
                "Mid-Draft Bridge Pick",
                "$enemiesBefore enemy picks revealed, $hiddenAfter hidden. Counter exposed threats while covering Frontline, CC, or Magic/Physical split."
            )
            else -> Triple(
                "late_counter",
                if (globalTurn == 10) "Ultimate Last Pick (Counter Slot)" else "Late Counter & Closer Pick",
                if (hiddenAfter == 0) "All 5 enemies revealed! Zero blind-pick risk — lock the hardest direct counter to swing the match."
                else "4 of 5 enemies revealed. Prioritize hard counters and closing any missing team pillar."
            )
        }
        return SoloQPickContext(side, pickOrder, globalTurn, stage, label, advice, enemiesBefore, hiddenAfter, alliesBefore)
    }

    private fun computeCarryScore(hero: Hero, lane: Lane): Int {
        val a = hero.attributes
        val raw = if (lane == Lane.Roam) {
            a.cc * 0.42 + a.frontline * 0.24 + a.mobility * 0.18 + a.burst * 0.16
        } else {
            val dmg = maxOf(a.burst, a.sustainedDps) * 0.35 + (a.burst + a.sustainedDps) * 0.14
            dmg + a.mobility * 0.22 + a.objective * 0.18 + a.sustain * 0.11
        }
        return DraftCalculator.clampInt(raw.roundToInt(), 30, 98)
    }

    fun getRecommendations(
        side: TeamSide,
        pickOrder: Int,
        preferredLane: Lane?, // null = Flex (ALL)
        blueSlots: List<DraftSlot>,
        redSlots: List<DraftSlot>,
        bannedIds: Set<String>,
        heroes: List<Hero>,
        bracket: RankBracket,
        profile: PlayerProfile,
        limit: Int = 8
    ): List<SoloQRecommendation> {
        val ctx = getPickContext(side, pickOrder)
        val heroMap = heroes.associateBy { it.id }
        val allySlots = if (side == TeamSide.BLUE) blueSlots else redSlots
        val enemySlots = if (side == TeamSide.BLUE) redSlots else blueSlots
        val ownSlotHeroId = allySlots.getOrNull(pickOrder - 1)?.heroId
        val used = (blueSlots.mapNotNull { it.heroId } + redSlots.mapNotNull { it.heroId } + bannedIds)
            .filter { it != ownSlotHeroId }.toSet()

        val allies = allySlots.filterIndexed { idx, _ -> idx != pickOrder - 1 }.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
        val enemies = enemySlots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
        val allyIds = allies.map { it.id }.toSet()
        val enemyIds = enemies.map { it.id }.toSet()

        return heroes
            .filter { it.id !in used }
            .map { hero ->
                val targetLane = preferredLane ?: hero.parsedLanes().firstOrNull() ?: Lane.Gold
                val compat = DraftCalculator.getHeroLaneCompatibility(hero, targetLane, bracket)
                val meta = DraftCalculator.getHeroMetaScore(hero, bracket, targetLane)

                // Blind Safety
                val openThreats = mutableListOf<Pair<String, Double>>()
                val bannedCounters = mutableListOf<String>()
                val counterIds = hero.weakAgainst.toMutableSet()
                hero.empiricalCounters?.forEach { (opp, d) -> if (d <= -1.8) counterIds += opp }

                for (cid in counterIds) {
                    val ch = heroMap[cid] ?: continue
                    when {
                        cid in bannedIds -> bannedCounters += ch.name
                        cid in allyIds || cid in enemyIds -> Unit
                        else -> {
                            val st = ch.statsFor(bracket)
                            val emp = hero.empiricalCounters?.get(cid)
                            val w = if (emp != null && emp < 0) abs(emp) * 2.2 else 5.5
                            val viab = if (st.winRate >= 50) 1.18 else if (st.winRate >= 47) 0.85 else 0.45
                            openThreats += ch.name to ((w + st.pickRate * 0.35) * viab)
                        }
                    }
                }
                openThreats.sortByDescending { it.second }
                val blindSafety = if (ctx.hiddenEnemiesAfterCount == 0) {
                    98
                } else {
                    val danger = openThreats.take(4).sumOf { it.second }
                    val exposure = ctx.hiddenEnemiesAfterCount / 5.0
                    val flexBonus = if (hero.lanes.size >= 2) 11 else 0
                    val banRelief = min(bannedCounters.size * 5, 16)
                    val immobileRisk = if (hero.attributes.mobility <= 28 && hero.attributes.frontline <= 30) 12 else 0
                    DraftCalculator.clampInt((88.0 - danger * exposure * 1.15 + flexBonus + banRelief - immobileRisk).roundToInt(), 18, 98)
                }

                // Counter Score
                var counterDelta = 0.0
                val matched = mutableListOf<String>()
                for (en in enemies) {
                    val e = DraftCalculator.evaluateHeroMatchup(hero, en, false)
                    counterDelta += e.delta
                    if (e.delta >= 5.5) matched += en.name
                }
                val counterScore = DraftCalculator.clamp(55.0 + counterDelta * 1.6, 15.0, 99.0)

                // Synergy
                var syn = 62.0
                for (al in allies) {
                    if (al.id in hero.synergiesWith || hero.id in al.synergiesWith) syn += 9.0
                    val emp = hero.empiricalSynergies?.get(al.id)
                    if (emp != null) syn += DraftCalculator.clamp(emp * 2.2, -12.0, 10.0)
                }
                val synergyScore = DraftCalculator.clamp(syn, 20.0, 99.0)
                val carryScore = computeCarryScore(hero, targetLane)

                val total = when (ctx.stage) {
                    "blind_early" -> meta * 0.36 + blindSafety * 0.32 + carryScore * 0.16 + synergyScore * 0.10 + counterScore * 0.06
                    "mid_draft" -> meta * 0.30 + counterScore * 0.28 + blindSafety * 0.16 + synergyScore * 0.14 + carryScore * 0.12
                    else -> counterScore * 0.38 + meta * 0.28 + synergyScore * 0.18 + carryScore * 0.16
                } - (if (compat.compatibilityPct < 75) (75 - compat.compatibilityPct) * 0.75 else 0.0) +
                    (if (profile.usePoolWeighting) when (profile.tagFor(hero.id)) {
                        HeroMasteryTag.MAIN -> 6.0
                        HeroMasteryTag.COMFORT -> 2.5
                        HeroMasteryTag.AVOID -> -9.0
                        null -> 0.0
                    } else 0.0)

                val verdict = when {
                    ctx.stage == "blind_early" && blindSafety < 55 -> "Risky Blind Pick"
                    matched.size >= 2 || (ctx.stage == "late_counter" && counterScore >= 76) -> "Hard Counter Pick"
                    ctx.stage == "blind_early" && blindSafety >= 76 -> "Safe Blind Pick"
                    carryScore >= 82 -> "Solo Carry"
                    else -> "Meta Staple"
                }

                val reasons = buildList {
                    val st = hero.statsFor(bracket)
                    add("${st.tier}-Tier · ${"%.1f".format(st.winRate)}% WR")
                    if (matched.isNotEmpty()) add("Counters ${matched.take(2).joinToString(" & ")}")
                    if (ctx.stage == "blind_early" && hero.lanes.size >= 2) add("Flex hides lane (${hero.lanes.joinToString("/")})")
                    if (bannedCounters.isNotEmpty()) add("${bannedCounters.first()} banned — safer pick")
                }

                SoloQRecommendation(
                    hero = hero,
                    totalScore = (DraftCalculator.clamp(total, 10.0, 99.0) * 10.0).roundToInt() / 10.0,
                    blindSafetyScore = blindSafety,
                    counterScore = counterScore,
                    synergyScore = synergyScore,
                    carryScore = carryScore,
                    verdict = verdict,
                    reasons = reasons,
                    countersMatched = matched,
                    openThreats = openThreats.take(3).map { it.first },
                    bannedCounters = bannedCounters.take(3),
                    recommendedLane = targetLane
                )
            }
            .sortedByDescending { it.totalScore }
            .take(limit)
    }

    data class SimulatedLobby(
        val blueBans: List<String?>,
        val redBans: List<String?>,
        val blueSlots: List<DraftSlot>,
        val redSlots: List<DraftSlot>
    )

    fun buildSimulatedLobby(
        side: TeamSide,
        pickOrder: Int,
        myLane: Lane,
        heroes: List<Hero>,
        bracket: RankBracket
    ): SimulatedLobby {
        val sortedByBan = heroes.sortedByDescending { it.statsFor(bracket).banRate }
        val topBans = sortedByBan.take(10).map { it.id }
        val blueBans = topBans.filterIndexed { i, _ -> i % 2 == 0 }.take(5)
        val redBans = topBans.filterIndexed { i, _ -> i % 2 == 1 }.take(5)

        val used = topBans.toMutableSet()
        val myTurn = getGlobalTurn(side, pickOrder)

        val blueLanes = Lane.ALL.toMutableList()
        val redLanes = Lane.ALL.toMutableList()
        val myList = if (side == TeamSide.BLUE) blueLanes else redLanes
        val curIdx = myList.indexOf(myLane)
        if (curIdx >= 0 && curIdx != pickOrder - 1) {
            val tmp = myList[pickOrder - 1]
            myList[pickOrder - 1] = myLane
            myList[curIdx] = tmp
        }

        fun pickForLane(lane: Lane): String? {
            val candidate = heroes
                .filter { it.id !in used && lane in it.parsedLanes() }
                .sortedByDescending { DraftCalculator.getHeroMetaScore(it, bracket, lane) }
                .take(8)
                .shuffled()
                .firstOrNull()
            candidate?.let { used += it.id }
            return candidate?.id
        }

        val blueSlots = blueLanes.mapIndexed { idx, lane ->
            val turn = getGlobalTurn(TeamSide.BLUE, idx + 1)
            val heroId = if (turn < myTurn) pickForLane(lane) else null
            DraftSlot(idx, lane, heroId)
        }
        val redSlots = redLanes.mapIndexed { idx, lane ->
            val turn = getGlobalTurn(TeamSide.RED, idx + 1)
            val heroId = if (turn < myTurn) pickForLane(lane) else null
            DraftSlot(idx, lane, heroId)
        }
        return SimulatedLobby(blueBans, redBans, blueSlots, redSlots)
    }
}
