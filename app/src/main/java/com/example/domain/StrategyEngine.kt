package com.example.domain

import com.example.data.*
import kotlin.math.roundToInt

object StrategyEngine {

    private data class StrategyDef(
        val id: String,
        val name: String,
        val proOrigin: String,
        val eraTag: String,
        val summary: String,
        val winCondition: String,
        val keyWeakness: String,
        val preferredMaps: Set<MapVariantId>
    )

    private val defs = listOf(
        StrategyDef(
            "ube_sustain", "UBE Sustain Deathball", "Blacklist International (M3)", "5-Man Group & Heal",
            "Move as a tight 5-man unit around a Tank Jungler & Support peel, winning every Turtle and Lord via HP sustain.",
            "Group tightly at 2:00 Turtle & 8:00 Lord; outlast burst and steamroll Mid turrets.",
            "Vulnerable to heavy AoE wombo (Luo Yi, Atlas) and early Anti-Heal.",
            setOf(MapVariantId.HEALING_TURTLE, MapVariantId.EXPANDING_RIVERS)
        ),
        StrategyDef(
            "one_three_one", "1-3-1 Mid-Priority River Stranglehold", "ONIC Esports / MPL Classic", "Mid Trio Control",
            "Mid, Roam, and Jungle permanently own Mid-lane wave priority and river bushes, collapsing 4v1 onto sidelanes.",
            "Strip Mid Outer Turret before 6:00 to choke enemy jungle buffs.",
            "Falls behind if Mid loses early wave-clear speed.",
            setOf(MapVariantId.EXPANDING_RIVERS, MapVariantId.HEALING_TURTLE, MapVariantId.BROKEN_WALLS)
        ),
        StrategyDef(
            "dive_pickoff", "Bush Ambush & Backline Dive Pick-Off", "ECHO (M4) / Team Liquid ID", "Flank & Burst",
            "Establish deep bush traps along river crossings, deleting carries 15s before Turtle/Lord for uncontested 5v4s.",
            "Hunt isolated carries rotating through river bushes; avoid fair front-to-back 5v5s.",
            "Struggles vs grouped UBE deathballs or Purify/Diggie savers.",
            setOf(MapVariantId.DANGEROUS_GRASS, MapVariantId.BROKEN_WALLS)
        ),
        StrategyDef(
            "split_four_one", "4-1 Split-Push & Cross-Map Macro", "Falcons AP.Bren (M5)", "Cross-Map Trade",
            "Send mobile duelist/splitter to pressure opposite side of active objective, forcing Inhibitor loss or 4v3 Lord.",
            "Sync opposite minion waves 25s before Lord and punish outnumbered rotations.",
            "Collapses if 4-man group gets hard-engaged 4v5.",
            setOf(MapVariantId.BROKEN_WALLS, MapVariantId.EXPANDING_RIVERS)
        ),
        StrategyDef(
            "lv1_invade", "Lv.1 Buff Invade & Tempo Snowball", "MPL Aggressive Disrupt Meta", "0:30 Invade",
            "Invade enemy Purple/Orange Buff at 0:30 with strong Lv.1 brawlers to delay enemy Jungler Lv.4 past 2:00 Turtle.",
            "Win first 2 Turtles uncontested and close before 12:00 with a 6k+ gold lead.",
            "High risk if enemy lanes collapse cleanly at Lv.1.",
            setOf(MapVariantId.BROKEN_WALLS, MapVariantId.DANGEROUS_GRASS, MapVariantId.HEALING_TURTLE)
        ),
        StrategyDef(
            "highground_scale", "High-Ground Defense & Hypercarry Scale", "M-Series Late Comeback Meta", "12+ Min Spike",
            "Concede risky early Turtles for safe Gold plates, clear waves under turrets, and wipe at 15m Evolved Lord.",
            "Keep hypercarry deathless to 3 core items, punish dives, and counter-push Mid.",
            "Starves for jungle farm if all 3 outer turrets fall before 6:00.",
            setOf(MapVariantId.FLYING_CLOUD, MapVariantId.HEALING_TURTLE)
        )
    )

    fun evaluateHistoricalStrategies(
        slots: List<DraftSlot>,
        heroMap: Map<String, Hero>,
        mapVariant: MapVariantId
    ): List<HistoricalStrategyTemplate> {
        val heroes = slots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
        fun countTag(tag: String) = heroes.count { tag in it.tags }
        fun avg(fn: (Hero) -> Int) = if (heroes.isEmpty()) 65.0 else heroes.map(fn).average()

        return defs.map { d ->
            val mapBonus = if (mapVariant in d.preferredMaps) 12 else 0
            val reasons = mutableListOf<String>()
            if (mapBonus > 0) reasons += "Boosted by ${mapVariant.shortName} map"

            val rawScore = when (d.id) {
                "ube_sustain" -> {
                    val s = 48 + countTag("Healer") * 18 + countTag("Shield-Sustain") * 12 + (avg { it.attributes.sustain } * 0.25).roundToInt() + mapBonus
                    if (countTag("Healer") > 0) reasons += "Healer/Shield core sustains 5v5"
                    s
                }
                "one_three_one" -> {
                    val s = 54 + countTag("Hard-Engage") * 10 + (avg { it.attributes.mobility } * 0.26).roundToInt() + mapBonus
                    reasons += "Mid-trio controls river wave priority"
                    s
                }
                "dive_pickoff" -> {
                    val s = 48 + countTag("Pick-Off") * 15 + countTag("Backline-Dive") * 14 + (avg { it.attributes.burst } * 0.24).roundToInt() + mapBonus
                    if (countTag("Pick-Off") + countTag("Backline-Dive") > 0) reasons += "High burst isolation & bush pick threat"
                    s
                }
                "split_four_one" -> {
                    val s = 46 + countTag("Split-Push") * 18 + countTag("Global-Macro") * 16 + (avg { it.attributes.mobility } * 0.22).roundToInt() + mapBonus
                    if (countTag("Split-Push") + countTag("Global-Macro") > 0) reasons += "Cross-map pressure stretches enemy defenses"
                    s
                }
                "lv1_invade" -> {
                    val s = 46 + (avg { it.powerSpikes.early } * 0.45).roundToInt() + mapBonus
                    if (avg { it.powerSpikes.early } >= 76) reasons += "High Lv.1–4 early power spike"
                    s
                }
                else -> {
                    val s = 46 + countTag("Hypercarry") * 16 + (avg { it.powerSpikes.late } * 0.42).roundToInt() + mapBonus
                    if (avg { it.powerSpikes.late } >= 78) reasons += "Dominant 12+ min scaling curve"
                    s
                }
            }
            HistoricalStrategyTemplate(
                id = d.id, name = d.name, proOrigin = d.proOrigin, eraTag = d.eraTag,
                summary = d.summary, fitScore = DraftCalculator.clampInt(rawScore, 35, 98),
                fitReasons = reasons.ifEmpty { listOf("Playable macro blueprint for this lineup") },
                winCondition = d.winCondition, keyWeakness = d.keyWeakness
            )
        }.sortedByDescending { it.fitScore }
    }

    fun buildEventFrame(
        eventId: StrategyEventId,
        mapVariant: MapVariantId,
        blueSlots: List<DraftSlot>,
        redSlots: List<DraftSlot>,
        heroMap: Map<String, Hero>
    ): StrategyEventFrame {
        fun heroFor(slots: List<DraftSlot>, lane: Lane) =
            slots.firstOrNull { it.lane == lane }?.heroId?.let { heroMap[it] }

        // Land of Dawn normalized coordinates (Blue Base bottom-left ~0.12,0.88 | Red Base top-right ~0.88,0.12)
        // EXP top-left, Gold bottom-right, Mid diagonal, Turtle top-river (0.34,0.34), Lord bottom-river (0.66,0.66)
        val bluePts: Map<Lane, Pair<MapPoint, MapPoint>>
        val redPts: Map<Lane, Pair<MapPoint, MapPoint>>
        val zones: List<MapZoneCallout>
        val objSummary: String
        val enemyMove: String
        val counterCall: String

        when (eventId) {
            StrategyEventId.OPENING_SPAWNS -> {
                bluePts = mapOf(
                    Lane.EXP to (MapPoint(0.14f, 0.44f) to MapPoint(0.16f, 0.22f)),
                    Lane.Jungle to (MapPoint(0.24f, 0.56f) to MapPoint(0.36f, 0.42f)),
                    Lane.Mid to (MapPoint(0.40f, 0.60f) to MapPoint(0.47f, 0.50f)),
                    Lane.Gold to (MapPoint(0.60f, 0.86f) to MapPoint(0.80f, 0.84f)),
                    Lane.Roam to (MapPoint(0.36f, 0.64f) to MapPoint(0.44f, 0.45f))
                )
                redPts = mapOf(
                    Lane.EXP to (MapPoint(0.42f, 0.14f) to MapPoint(0.22f, 0.16f)),
                    Lane.Jungle to (MapPoint(0.60f, 0.30f) to MapPoint(0.46f, 0.40f)),
                    Lane.Mid to (MapPoint(0.58f, 0.42f) to MapPoint(0.52f, 0.48f)),
                    Lane.Gold to (MapPoint(0.86f, 0.60f) to MapPoint(0.84f, 0.78f)),
                    Lane.Roam to (MapPoint(0.54f, 0.36f) to MapPoint(0.48f, 0.43f))
                )
                zones = listOf(MapZoneCallout(0.42f, 0.42f, 0.08f, "0:45 Litho"))
                objSummary = "Clear first buff cleanly, contest 0:45 Lithowanderer with Mid+Roam priority, and track enemy Jungler start side."
                enemyMove = "Enemy Roam + Mid may invade Purple Buff or trap Mid river bush at 0:45."
                counterCall = "Shove first Mid wave fast; never face-check river bush without Roam vision."
            }
            StrategyEventId.FIRST_TURTLE -> {
                bluePts = mapOf(
                    Lane.EXP to (MapPoint(0.16f, 0.22f) to MapPoint(0.28f, 0.30f)),
                    Lane.Jungle to (MapPoint(0.28f, 0.48f) to MapPoint(0.34f, 0.35f)),
                    Lane.Mid to (MapPoint(0.47f, 0.50f) to MapPoint(0.38f, 0.41f)),
                    Lane.Gold to (MapPoint(0.76f, 0.85f) to MapPoint(0.82f, 0.82f)),
                    Lane.Roam to (MapPoint(0.42f, 0.46f) to MapPoint(0.36f, 0.29f))
                )
                redPts = mapOf(
                    Lane.EXP to (MapPoint(0.24f, 0.16f) to MapPoint(0.32f, 0.26f)),
                    Lane.Jungle to (MapPoint(0.48f, 0.28f) to MapPoint(0.38f, 0.33f)),
                    Lane.Mid to (MapPoint(0.54f, 0.46f) to MapPoint(0.44f, 0.38f)),
                    Lane.Gold to (MapPoint(0.84f, 0.76f) to MapPoint(0.85f, 0.82f)),
                    Lane.Roam to (MapPoint(0.44f, 0.34f) to MapPoint(0.41f, 0.28f))
                )
                zones = listOf(MapZoneCallout(0.35f, 0.34f, 0.10f, "2:00 Turtle", isDanger = true))
                objSummary = "4v4 river clash around the 2:00 Turtle! EXP Laner hits Lv.4 first and zones the pit entrance while Gold Lane farms safely."
                enemyMove = "Enemy EXP + Roam collapse into top river bush 10s before Turtle spawns."
                counterCall = "Claim top river bush first at 1:48; if outnumbered, trade for Gold Lane turret shield."
            }
            StrategyEventId.GOLD_PLATES -> {
                bluePts = mapOf(
                    Lane.EXP to (MapPoint(0.16f, 0.28f) to MapPoint(0.20f, 0.18f)),
                    Lane.Jungle to (MapPoint(0.44f, 0.56f) to MapPoint(0.70f, 0.78f)),
                    Lane.Mid to (MapPoint(0.48f, 0.52f) to MapPoint(0.68f, 0.74f)),
                    Lane.Gold to (MapPoint(0.74f, 0.85f) to MapPoint(0.82f, 0.80f)),
                    Lane.Roam to (MapPoint(0.54f, 0.64f) to MapPoint(0.76f, 0.76f))
                )
                redPts = mapOf(
                    Lane.EXP to (MapPoint(0.24f, 0.16f) to MapPoint(0.18f, 0.22f)),
                    Lane.Jungle to (MapPoint(0.66f, 0.52f) to MapPoint(0.78f, 0.72f)),
                    Lane.Mid to (MapPoint(0.56f, 0.46f) to MapPoint(0.72f, 0.68f)),
                    Lane.Gold to (MapPoint(0.85f, 0.74f) to MapPoint(0.84f, 0.78f)),
                    Lane.Roam to (MapPoint(0.72f, 0.60f) to MapPoint(0.81f, 0.74f))
                )
                zones = listOf(MapZoneCallout(0.81f, 0.80f, 0.10f, "Gold Plates"))
                objSummary = "4-man Gold Lane dive before the 5:00 Golden Turret plate timer expires to accelerate your Marksman's 1st core item."
                enemyMove = "Enemy Mid + Jungle counter-gank bottom river bush to save their Gold outer turret."
                counterCall = "Push Mid wave first so enemy Mid loses minions if they rotate late to Gold."
            }
            StrategyEventId.TURRET_MIDGAME -> {
                bluePts = mapOf(
                    Lane.EXP to (MapPoint(0.24f, 0.16f) to MapPoint(0.36f, 0.16f)),
                    Lane.Jungle to (MapPoint(0.42f, 0.48f) to MapPoint(0.55f, 0.44f)),
                    Lane.Mid to (MapPoint(0.46f, 0.54f) to MapPoint(0.56f, 0.48f)),
                    Lane.Gold to (MapPoint(0.60f, 0.66f) to MapPoint(0.58f, 0.52f)),
                    Lane.Roam to (MapPoint(0.50f, 0.46f) to MapPoint(0.61f, 0.42f))
                )
                redPts = mapOf(
                    Lane.EXP to (MapPoint(0.44f, 0.16f) to MapPoint(0.38f, 0.18f)),
                    Lane.Jungle to (MapPoint(0.64f, 0.36f) to MapPoint(0.60f, 0.40f)),
                    Lane.Mid to (MapPoint(0.62f, 0.42f) to MapPoint(0.60f, 0.44f)),
                    Lane.Gold to (MapPoint(0.74f, 0.54f) to MapPoint(0.66f, 0.46f)),
                    Lane.Roam to (MapPoint(0.60f, 0.38f) to MapPoint(0.58f, 0.42f))
                )
                zones = listOf(MapZoneCallout(0.59f, 0.44f, 0.10f, "Mid Outer"))
                objSummary = "Crack the Mid Outer Turret! Opening Mid breaks enemy jungle vision and unlocks safe deep buff invades."
                enemyMove = "Enemy defends Mid T1 with wave clear while sending EXP to split top."
                counterCall = "Poke Mid turret with siege wave; immediately invade enemy Orange/Purple buff once T1 drops."
            }
            StrategyEventId.FIRST_LORD -> {
                bluePts = mapOf(
                    Lane.EXP to (MapPoint(0.42f, 0.24f) to MapPoint(0.58f, 0.54f)),
                    Lane.Jungle to (MapPoint(0.54f, 0.64f) to MapPoint(0.65f, 0.64f)),
                    Lane.Mid to (MapPoint(0.52f, 0.58f) to MapPoint(0.60f, 0.60f)),
                    Lane.Gold to (MapPoint(0.56f, 0.72f) to MapPoint(0.62f, 0.69f)),
                    Lane.Roam to (MapPoint(0.60f, 0.54f) to MapPoint(0.68f, 0.56f))
                )
                redPts = mapOf(
                    Lane.EXP to (MapPoint(0.62f, 0.38f) to MapPoint(0.64f, 0.52f)),
                    Lane.Jungle to (MapPoint(0.72f, 0.48f) to MapPoint(0.68f, 0.60f)),
                    Lane.Mid to (MapPoint(0.70f, 0.44f) to MapPoint(0.72f, 0.56f)),
                    Lane.Gold to (MapPoint(0.78f, 0.58f) to MapPoint(0.74f, 0.64f)),
                    Lane.Roam to (MapPoint(0.66f, 0.48f) to MapPoint(0.69f, 0.54f))
                )
                zones = listOf(MapZoneCallout(0.66f, 0.64f, 0.11f, "8:00 Lord", isDanger = true))
                objSummary = "8:00 First Lord Dance! Push Mid + opposite sidelane waves first, then trap the river bush before pulling Lord."
                enemyMove = "Enemy waits in Pit bush to ambush your Jungler or force a 50/50 Retribution flip."
                counterCall = "Zone enemy Jungler off pit wall with Roam/EXP — never flip Retri while enemy setter has Flicker up."
            }
            StrategyEventId.ENHANCED_LORD -> {
                bluePts = mapOf(
                    Lane.EXP to (MapPoint(0.52f, 0.16f) to MapPoint(0.68f, 0.16f)),
                    Lane.Jungle to (MapPoint(0.62f, 0.42f) to MapPoint(0.72f, 0.30f)),
                    Lane.Mid to (MapPoint(0.60f, 0.44f) to MapPoint(0.70f, 0.32f)),
                    Lane.Gold to (MapPoint(0.64f, 0.48f) to MapPoint(0.74f, 0.36f)),
                    Lane.Roam to (MapPoint(0.66f, 0.38f) to MapPoint(0.76f, 0.28f))
                )
                redPts = mapOf(
                    Lane.EXP to (MapPoint(0.74f, 0.22f) to MapPoint(0.76f, 0.20f)),
                    Lane.Jungle to (MapPoint(0.78f, 0.26f) to MapPoint(0.80f, 0.24f)),
                    Lane.Mid to (MapPoint(0.78f, 0.30f) to MapPoint(0.80f, 0.26f)),
                    Lane.Gold to (MapPoint(0.82f, 0.32f) to MapPoint(0.82f, 0.28f)),
                    Lane.Roam to (MapPoint(0.76f, 0.28f) to MapPoint(0.78f, 0.26f))
                )
                zones = listOf(MapZoneCallout(0.76f, 0.26f, 0.10f, "Inhibitor Siege"))
                objSummary = "Sync all 3 minion waves with the Enhanced Lord charge to crack two Inhibitor turrets simultaneously."
                enemyMove = "Defending team clears Lord wave from high-ground and looks for a desperate Flicker catch."
                counterCall = "Hold Lord lane pressure while EXP chips top Inhibitor; do not dive fountain turret unnecessarily."
            }
            StrategyEventId.EVOLVED_LORD -> {
                bluePts = mapOf(
                    Lane.EXP to (MapPoint(0.70f, 0.24f) to MapPoint(0.80f, 0.18f)),
                    Lane.Jungle to (MapPoint(0.72f, 0.32f) to MapPoint(0.83f, 0.20f)),
                    Lane.Mid to (MapPoint(0.68f, 0.36f) to MapPoint(0.80f, 0.24f)),
                    Lane.Gold to (MapPoint(0.74f, 0.38f) to MapPoint(0.84f, 0.25f)),
                    Lane.Roam to (MapPoint(0.76f, 0.28f) to MapPoint(0.85f, 0.18f))
                )
                redPts = mapOf(
                    Lane.EXP to (MapPoint(0.84f, 0.18f) to MapPoint(0.86f, 0.16f)),
                    Lane.Jungle to (MapPoint(0.86f, 0.20f) to MapPoint(0.87f, 0.18f)),
                    Lane.Mid to (MapPoint(0.85f, 0.22f) to MapPoint(0.86f, 0.19f)),
                    Lane.Gold to (MapPoint(0.88f, 0.22f) to MapPoint(0.88f, 0.18f)),
                    Lane.Roam to (MapPoint(0.84f, 0.20f) to MapPoint(0.85f, 0.17f))
                )
                zones = listOf(MapZoneCallout(0.86f, 0.16f, 0.10f, "Base Closeout", isDanger = true))
                objSummary = "16:00+ Evolved Lord Endgame! Death timers exceed 55 seconds — one clean pick-off or teamfight wipe ends the Base."
                enemyMove = "Final Base defense with Immortality/Winter Crown swaps ready."
                counterCall = "Focus Base Crystal once Inhibitor falls; track enemy Immortality pop timers."
            }
        }

        val placements = buildList {
            for (lane in Lane.ALL) {
                val bp = bluePts[lane]!!
                add(MapHeroPlacement(TeamSide.BLUE, lane, heroFor(blueSlots, lane), bp.first, bp.second, lane.shortLabel))
                val rp = redPts[lane]!!
                add(MapHeroPlacement(TeamSide.RED, lane, heroFor(redSlots, lane), rp.first, rp.second, lane.shortLabel))
            }
        }

        return StrategyEventFrame(
            eventId = eventId,
            objectiveSummary = objSummary,
            mapVariantNote = "${mapVariant.shortName}: ${mapVariant.draftEdge}",
            enemyExpectedMove = enemyMove,
            counterCallout = counterCall,
            placements = placements,
            zones = zones
        )
    }
}
