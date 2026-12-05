package com.example.domain

import com.example.data.*
import kotlin.math.roundToInt

object BuildEngine {

    private data class ThreatProfile(
        val sustain: List<Hero>,
        val tanky: List<Hero>,
        val magicBurst: List<Hero>,
        val magicDps: List<Hero>,
        val physBurst: List<Hero>,
        val aspdCrit: List<Hero>,
        val heavyCC: List<Hero>,
        val diveAssassins: List<Hero>
    )

    private fun analyzeThreats(enemies: List<Hero>): ThreatProfile = ThreatProfile(
        sustain = enemies.filter { "Healer" in it.tags || it.attributes.sustain >= 82 },
        tanky = enemies.filter { it.attributes.frontline >= 82 },
        magicBurst = enemies.filter { it.damageType == "Magic" && it.attributes.burst >= 82 },
        magicDps = enemies.filter { (it.damageType == "Magic" || it.damageType == "Hybrid") && it.attributes.sustainedDps >= 76 },
        physBurst = enemies.filter { it.damageType == "Physical" && it.attributes.burst >= 82 },
        aspdCrit = enemies.filter { "Marksman" in it.roles && it.attributes.sustainedDps >= 84 },
        heavyCC = enemies.filter { it.attributes.cc >= 82 },
        diveAssassins = enemies.filter { "Assassin" in it.roles || "Backline-Dive" in it.tags }
    )

    fun buildPlansForTeam(
        side: TeamSide,
        allySlots: List<DraftSlot>,
        enemySlots: List<DraftSlot>,
        heroMap: Map<String, Hero>
    ): List<HeroBuildPlan> {
        val enemies = enemySlots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
        val threats = analyzeThreats(enemies)
        return allySlots.mapNotNull { slot ->
            val hero = slot.heroId?.let { heroMap[it] } ?: return@mapNotNull null
            buildHeroPlan(hero, side, slot.lane, threats)
        }
    }

    private fun buildHeroPlan(hero: Hero, side: TeamSide, lane: Lane, t: ThreatProfile): HeroBuildPlan {
        val roamBlessing = when {
            lane != Lane.Roam -> ""
            "Healer" in hero.tags || "Shield-Sustain" in hero.tags -> " (Favor)"
            "Hard-Engage" in hero.tags || "Pick-Off" in hero.tags -> " (Conceal)"
            else -> " (Encourage)"
        }

        val boots = when {
            t.heavyCC.size >= 2 || t.magicBurst.size >= 2 -> BuildItemRecommendation(
                "Tough Boots$roamBlessing", "boots", "Movement",
                "30% CC reduction + Magic DEF vs heavy enemy control/magic.",
                (t.heavyCC + t.magicBurst).take(2).map { it.name }
            )
            t.physBurst.size + t.aspdCrit.size >= 3 && (hero.attributes.frontline >= 60 || lane == Lane.EXP || lane == Lane.Roam) -> BuildItemRecommendation(
                "Warrior Boots$roamBlessing", "boots", "Movement",
                "Stacking Physical DEF vs heavy enemy physical lineup.",
                t.physBurst.take(2).map { it.name }
            )
            "Mage" in hero.roles || hero.damageType == "Magic" -> BuildItemRecommendation(
                if ("Poke-Zone" in hero.tags || "Healer" in hero.tags) "Magic Shoes$roamBlessing" else "Arcane Boots$roamBlessing",
                "boots", "Movement",
                "Early magic damage tempo & faster spell cycling."
            )
            "Marksman" in hero.roles && hero.attributes.sustainedDps >= 86 -> BuildItemRecommendation(
                "Swift Boots$roamBlessing", "boots", "Movement",
                "Attack Speed spike for faster wave clear & DPS scaling."
            )
            else -> BuildItemRecommendation(
                "Tough Boots$roamBlessing", "boots", "Movement",
                "Reliable CC resilience for mid-game river contests."
            )
        }

        val (spell, spellReason, emblem) = when {
            lane == Lane.Jungle -> {
                val retri = when {
                    hero.attributes.frontline >= 75 -> "Bloody Retribution"
                    hero.attributes.mobility >= 80 -> "Ice Retribution"
                    else -> "Flame Retribution"
                }
                val emb = if (hero.attributes.frontline >= 75) {
                    "Tank Emblem · Firmness · Seasoned Hunter · Concussive Blast"
                } else {
                    "Assassin Emblem · Rupture · Seasoned Hunter · Killing Spree"
                }
                Triple(retri, "Objective secure & jungle clear tempo for Turtle/Lord duels.", emb)
            }
            t.heavyCC.size >= 2 && hero.attributes.frontline <= 50 && "Cleanse" !in hero.tags && lane != Lane.Roam -> Triple(
                "Purify",
                "Mandatory CC cleanse vs ${t.heavyCC.take(2).joinToString(" & ") { it.name }}.",
                if ("Mage" in hero.roles) "Mage · Rupture · Bargain Hunter · Impure Rage"
                else "Marksman · Swift · Tenacity · Quantum Charge"
            )
            lane == Lane.Roam && "Healer" in hero.tags -> Triple(
                "Revitalize",
                "Amplifies teamfight sustain around Turtle & Lord pits.",
                "Support · Agility · Pull Yourself Together · Focusing Mark"
            )
            lane == Lane.EXP && hero.attributes.frontline >= 75 -> Triple(
                "Vengeance",
                "Damage reflection & mitigation when diving backlines.",
                "Tank · Firmness · Festival of Blood · Brave Smite"
            )
            else -> Triple(
                "Flicker",
                "Flexible engage, peel, and survival flash against dives.",
                when {
                    "Mage" in hero.roles -> "Mage · Rupture · Weapons Master · Lethal Ignition"
                    "Marksman" in hero.roles -> "Marksman · Fatal · Weapons Master · Weakness Finder"
                    "Tank" in hero.roles -> "Tank · Vitality · Pull Yourself Together · Concussive Blast"
                    else -> "Fighter · Thrill · Festival of Blood · Brave Smite"
                }
            )
        }

        val items = mutableListOf(boots)
        val isTank = hero.attributes.frontline >= 76 || lane == Lane.Roam
        val isMagic = hero.damageType == "Magic" || "Mage" in hero.roles
        val isMM = "Marksman" in hero.roles

        if (isTank) {
            if (t.sustain.isNotEmpty() || t.aspdCrit.isNotEmpty()) {
                items += BuildItemRecommendation(
                    "Dominance Ice", "counter", "Defense",
                    "Lifebane Anti-Heal & Attack Speed slow.",
                    (t.sustain + t.aspdCrit).take(2).map { it.name }
                )
            } else {
                items += BuildItemRecommendation("Thunder Belt", "core", "Defense", "Hybrid DEF stacks + true-damage slow on auto.")
            }
            if (t.magicBurst.isNotEmpty()) {
                items += BuildItemRecommendation("Athena's Shield", "counter", "Defense", "25% Magic burst shield vs combo mages.", t.magicBurst.take(2).map { it.name })
            } else if (t.magicDps.isNotEmpty()) {
                items += BuildItemRecommendation("Radiant Armor", "counter", "Defense", "Stacking Magic DEF vs sustained DPS.", t.magicDps.take(2).map { it.name })
            } else {
                items += BuildItemRecommendation("Oracle", "core", "Defense", "Boosts shields & HP regen by 30%.")
            }
            if (t.physBurst.isNotEmpty()) {
                items += BuildItemRecommendation("Antique Cuirass", "counter", "Defense", "Reduces enemy physical skill damage.", t.physBurst.take(2).map { it.name })
            } else if (t.aspdCrit.isNotEmpty()) {
                items += BuildItemRecommendation("Blade Armor", "counter", "Defense", "Reflects crit & basic-attack Marksman DPS.", t.aspdCrit.take(2).map { it.name })
            } else {
                items += BuildItemRecommendation("Twilight Armor", "defense", "Defense", "Caps incoming high burst hits.")
            }
            items += BuildItemRecommendation("Immortality", "defense", "Defense", "Second life for decisive late-game Lord fights.")
            items += BuildItemRecommendation("Guardian Helmet", "defense", "Defense", "Massive HP pool & out-of-combat regen.")
        } else if (isMagic) {
            items += if (t.sustain.isNotEmpty()) {
                BuildItemRecommendation("Glowing Wand", "counter", "Magic", "Core burn + 50% Lifebane Anti-Heal.", t.sustain.take(2).map { it.name })
            } else {
                BuildItemRecommendation("Sky Piercer", "core", "Attack", "Snowball execute threshold on low-HP targets.")
            }
            items += BuildItemRecommendation("Holy Crystal", "core", "Magic", "Huge Magic Power scaling spike.")
            items += if (t.tanky.isNotEmpty()) {
                BuildItemRecommendation("Divine Glaive", "counter", "Magic", "% Magic PEN melts enemy frontline.", t.tanky.take(2).map { it.name })
            } else {
                BuildItemRecommendation("Lightning Truncheon", "core", "Magic", "AoE wave clear & burst echo.")
            }
            items += BuildItemRecommendation("Blood Wings", "core", "Magic", "High Magic Power + safety shield & MS.")
            items += BuildItemRecommendation(
                "Winter Crown", "defense", "Defense",
                "Frozen invulnerability cancels assassin dives.",
                t.diveAssassins.take(2).map { it.name }
            )
        } else if (isMM) {
            items += if (t.tanky.size >= 2) {
                BuildItemRecommendation("Demon Hunter Sword", "counter", "Attack", "% Current-HP shred vs double frontline.", t.tanky.take(2).map { it.name })
            } else {
                BuildItemRecommendation("Berserker's Fury", "core", "Attack", "Core Crit DPS multiplier.")
            }
            items += if (t.sustain.isNotEmpty()) {
                BuildItemRecommendation("Sea Halberd", "counter", "Attack", "Anti-Heal + bonus damage vs higher-HP foes.", t.sustain.take(2).map { it.name })
            } else {
                BuildItemRecommendation("Haas's Claws", "core", "Attack", "Crit + Lifesteal dueling sustain.")
            }
            items += BuildItemRecommendation("Malefic Gun", "core", "Attack", "Physical PEN + extended attack range.")
            items += if (t.physBurst.isNotEmpty() || t.diveAssassins.isNotEmpty()) {
                BuildItemRecommendation("Wind of Nature", "counter", "Attack", "2s Physical Immunity turns assassin dives.", (t.physBurst + t.diveAssassins).take(2).map { it.name })
            } else {
                BuildItemRecommendation("Rose Gold Meteor", "defense", "Attack", "Lifeline shield vs sudden burst.")
            }
            items += BuildItemRecommendation("Immortality", "defense", "Defense", "Late-game insurance for Evolved Lord.")
        } else {
            // Fighter / Physical Assassin
            items += BuildItemRecommendation("War Axe", "core", "Attack", "Stacking True Damage, CDR & Spell Vamp.")
            items += if (t.sustain.isNotEmpty()) {
                BuildItemRecommendation("Sea Halberd", "counter", "Attack", "Anti-Heal & extra HP-diff damage.", t.sustain.take(2).map { it.name })
            } else {
                BuildItemRecommendation("Hunter Strike", "core", "Attack", "Flat Physical PEN & burst movement speed.")
            }
            items += if (t.tanky.isNotEmpty()) {
                BuildItemRecommendation("Malefic Roar", "counter", "Attack", "Armor-shredding % Physical PEN.", t.tanky.take(2).map { it.name })
            } else {
                BuildItemRecommendation("Blade of Despair", "core", "Attack", "Massive finisher physical attack spike.")
            }
            items += if (t.magicBurst.isNotEmpty()) {
                BuildItemRecommendation("Rose Gold Meteor", "counter", "Attack", "Magic DEF + lifeline burst shield.", t.magicBurst.take(2).map { it.name })
            } else {
                BuildItemRecommendation("Brute Force Breastplate", "defense", "Defense", "Adaptive stats + CC resilience in brawls.")
            }
            items += BuildItemRecommendation("Immortality", "defense", "Defense", "Revive active for late-game turret sieges.")
        }

        val note = when {
            t.sustain.isNotEmpty() -> "Prioritize Anti-Heal by 4:30 before ${t.sustain.first().name} scales."
            t.diveAssassins.isNotEmpty() -> "Hold defensive active strictly for ${t.diveAssassins.first().name}'s backline dive."
            t.tanky.size >= 2 -> "Rush % Penetration as 3rd slot to melt enemy double frontline."
            else -> "Hit your 2-item core spike before forcing the 8:00 First Lord."
        }
        return HeroBuildPlan(hero, side, lane, spell, spellReason, emblem, items.take(6), note)
    }

    fun computeLaneMatchups(
        blueSlots: List<DraftSlot>,
        redSlots: List<DraftSlot>,
        heroMap: Map<String, Hero>
    ): List<LaneMatchupPrediction> = Lane.ALL.map { lane ->
        val b = blueSlots.firstOrNull { it.lane == lane }?.heroId?.let { heroMap[it] }
        val r = redSlots.firstOrNull { it.lane == lane }?.heroId?.let { heroMap[it] }
        if (b == null || r == null) {
            LaneMatchupPrediction(lane, b, r, 50, 50, "Draft both ${lane.label} heroes to compare lane priority.")
        } else {
            val pair = DraftCalculator.evaluateHeroMatchup(b, r, true)
            val earlyDiff = (b.powerSpikes.early - r.powerSpikes.early) * 0.28
            val bProb = DraftCalculator.clampInt((50.0 + pair.delta * 1.15 + earlyDiff).roundToInt(), 25, 75)
            val summary = when {
                bProb >= 55 -> "${b.name} wins lane priority (${pair.reason.lowercase()})."
                bProb <= 45 -> "${r.name} pressures lane (${pair.reason.lowercase()})."
                else -> "Even ${lane.label} skill matchup — jungle pathing decides."
            }
            LaneMatchupPrediction(lane, b, r, bProb, 100 - bProb, summary)
        }
    }

    fun computeTeamInsights(
        allySlots: List<DraftSlot>,
        enemySlots: List<DraftSlot>,
        heroMap: Map<String, Hero>
    ): List<TeamBuildInsight> {
        val enemies = enemySlots.mapNotNull { it.heroId?.let { id -> heroMap[id] } }
        val t = analyzeThreats(enemies)
        return buildList {
            if (t.sustain.isNotEmpty()) {
                add(TeamBuildInsight(
                    "Mandatory Anti-Heal Triggered",
                    "Enemy drafted ${t.sustain.joinToString(", ") { it.name }}. Build Dominance Ice / Glowing Wand / Sea Halberd early.",
                    WarningSeverity.CRITICAL
                ))
            }
            if (t.heavyCC.size >= 2) {
                add(TeamBuildInsight(
                    "Purify & Tough Boots Window",
                    "${t.heavyCC.size} hard-CC threats (${t.heavyCC.take(3).joinToString(", ") { it.name }}). Squishy carries should run Purify + Tough Boots.",
                    WarningSeverity.WARNING
                ))
            }
            if (t.tanky.size >= 2) {
                add(TeamBuildInsight(
                    "Frontline Shred Required",
                    "Enemy runs heavy frontline (${t.tanky.joinToString(", ") { it.name }}). Prioritize Demon Hunter Sword / Malefic Roar / Divine Glaive.",
                    WarningSeverity.INFO
                ))
            }
            if (isEmpty()) {
                add(TeamBuildInsight(
                    "Standard Core Scaling",
                    "No extreme single-vector enemy threat detected — optimize 2-item core power spikes for the 8:00 Lord fight.",
                    WarningSeverity.INFO
                ))
            }
        }
    }
}
