package com.example.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class MetaRepository(private val context: Context) {

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    private val prefs by lazy {
        context.getSharedPreferences("draftsense_prefs", Context.MODE_PRIVATE)
    }

    suspend fun loadMetaDataset(): MetaDataset = withContext(Dispatchers.IO) {
        val raw = context.assets.open("meta_heroes.json").bufferedReader().use { it.readText() }
        json.decodeFromString<MetaDataset>(raw)
    }

    fun loadPlayerProfile(): PlayerProfile {
        val raw = prefs.getString(KEY_PLAYER_PROFILE, null) ?: return PlayerProfile()
        return try {
            json.decodeFromString<PlayerProfile>(raw)
        } catch (_: Exception) {
            PlayerProfile()
        }
    }

    fun savePlayerProfile(profile: PlayerProfile) {
        prefs.edit().putString(KEY_PLAYER_PROFILE, json.encodeToString(profile)).apply()
    }

    companion object {
        private const val KEY_PLAYER_PROFILE = "player_profile_v1"

        val QUICK_FILL_PRESETS: List<QuickFillPreset> = listOf(
            QuickFillPreset(
                name = "MPL Grand Finals — Wombo-Combo vs Hyper-Dive",
                subtitle = "Blue Teamfight Control vs Red High-Mobility Snowball",
                blueBans = listOf("fanny", "zhuxin", "suyou", "chip", "mathilda"),
                redBans = listOf("hayabusa", "harith", "hylos", "luo_yi", "granger"),
                bluePicks = listOf(
                    Lane.EXP to "terizla",
                    Lane.Jungle to "fredrinn",
                    Lane.Mid to "aurora",
                    Lane.Gold to "claude",
                    Lane.Roam to "khufra"
                ),
                redPicks = listOf(
                    Lane.EXP to "arlott",
                    Lane.Jungle to "ling",
                    Lane.Mid to "valentina",
                    Lane.Gold to "moskov",
                    Lane.Roam to "angela"
                )
            ),
            QuickFillPreset(
                name = "Anti-Dash Lockdown vs Global Dive",
                subtitle = "Blue Phoveus/Minsitthar Counter Draft vs Red Dash Comp",
                blueBans = listOf("zhuxin", "diggie", "chip", "fanny", "karrie"),
                redBans = listOf("suyou", "mathilda", "hylos", "tigreal", "granger"),
                bluePicks = listOf(
                    Lane.EXP to "phoveus",
                    Lane.Jungle to "alpha",
                    Lane.Mid to "luo_yi",
                    Lane.Gold to "beatrix",
                    Lane.Roam to "minsitthar"
                ),
                redPicks = listOf(
                    Lane.EXP to "benedetta",
                    Lane.Jungle to "joy",
                    Lane.Mid to "novaria",
                    Lane.Gold to "harith",
                    Lane.Roam to "gatotkaca"
                )
            ),
            QuickFillPreset(
                name = "Protect-the-Carry vs Early Brawl Snowball",
                subtitle = "Blue Late-Game Tank-Shred vs Red Tempo Invade",
                blueBans = listOf("fanny", "hayabusa", "khaleed", "chip", "baxia"),
                redBans = listOf("zhuxin", "mathilda", "harith", "lolita", "suyou"),
                bluePicks = listOf(
                    Lane.EXP to "edith",
                    Lane.Jungle to "fredrinn",
                    Lane.Mid to "faramis",
                    Lane.Gold to "karrie",
                    Lane.Roam to "diggie"
                ),
                redPicks = listOf(
                    Lane.EXP to "yu_zhong",
                    Lane.Jungle to "julian",
                    Lane.Mid to "vexana",
                    Lane.Gold to "bruno",
                    Lane.Roam to "tigreal"
                )
            ),
            QuickFillPreset(
                name = "Mythic Glory Punisher — Meta Draft vs Trap Picks",
                subtitle = "Disciplined Meta + Anti-Projectile vs Popular Trap Picks",
                blueBans = listOf("zhuxin", "suyou", "fanny", "mathilda", "hylos"),
                redBans = listOf("hayabusa", "granger", "chip", "tigreal", "harith"),
                bluePicks = listOf(
                    Lane.EXP to "khaleed",
                    Lane.Jungle to "ling",
                    Lane.Mid to "luo_yi",
                    Lane.Gold to "moskov",
                    Lane.Roam to "lolita"
                ),
                redPicks = listOf(
                    Lane.EXP to "zilong",
                    Lane.Jungle to "yin",
                    Lane.Mid to "vexana",
                    Lane.Gold to "hanabi",
                    Lane.Roam to "franco"
                )
            )
        )

        fun getDraftSequence(
            banMode: BanMode,
            sequenceMode: DraftSequenceMode
        ): List<DraftStep> {
            val steps = mutableListOf<DraftStep>()
            var num = 1

            if (sequenceMode == DraftSequenceMode.RANKED) {
                for (i in 0 until banMode.perSide) {
                    steps += DraftStep(num++, "ban1", true, TeamSide.BLUE, i, "Ranked Ban · Blue B${i + 1}", "B-B${i + 1}")
                    steps += DraftStep(num++, "ban1", true, TeamSide.RED, i, "Ranked Ban · Red B${i + 1}", "R-B${i + 1}")
                }
                val picks = listOf(
                    Triple(TeamSide.BLUE, 0, "Pick · Blue S1 (First Pick)"),
                    Triple(TeamSide.RED, 0, "Pick · Red S1"),
                    Triple(TeamSide.RED, 1, "Pick · Red S2"),
                    Triple(TeamSide.BLUE, 1, "Pick · Blue S2"),
                    Triple(TeamSide.BLUE, 2, "Pick · Blue S3"),
                    Triple(TeamSide.RED, 2, "Pick · Red S3"),
                    Triple(TeamSide.RED, 3, "Pick · Red S4"),
                    Triple(TeamSide.BLUE, 3, "Pick · Blue S4"),
                    Triple(TeamSide.BLUE, 4, "Pick · Blue S5"),
                    Triple(TeamSide.RED, 4, "Pick · Red S5 (Last Counter)")
                )
                for ((side, idx, label) in picks) {
                    val prefix = if (side == TeamSide.BLUE) "B" else "R"
                    steps += DraftStep(num++, "pick1", false, side, idx, label, "$prefix-S${idx + 1}")
                }
                return steps
            }

            // MPL / M-Series 2-Phase Tournament Order
            val phase1Bans = if (banMode == BanMode.SIX) 2 else 3
            for (i in 0 until phase1Bans) {
                steps += DraftStep(num++, "ban1", true, TeamSide.BLUE, i, "Phase 1 · Blue Ban ${i + 1}", "B-B${i + 1}")
                steps += DraftStep(num++, "ban1", true, TeamSide.RED, i, "Phase 1 · Red Ban ${i + 1}", "R-B${i + 1}")
            }
            val phase1Picks = listOf(
                TeamSide.BLUE to 0,
                TeamSide.RED to 0,
                TeamSide.RED to 1,
                TeamSide.BLUE to 1,
                TeamSide.BLUE to 2,
                TeamSide.RED to 2
            )
            for ((side, idx) in phase1Picks) {
                val p = if (side == TeamSide.BLUE) "B" else "R"
                steps += DraftStep(num++, "pick1", false, side, idx, "Phase 1 · ${side.label} Pick ${idx + 1}", "$p-S${idx + 1}")
            }
            for (i in phase1Bans until banMode.perSide) {
                steps += DraftStep(num++, "ban2", true, TeamSide.RED, i, "Phase 2 · Red Ban ${i + 1}", "R-B${i + 1}")
                steps += DraftStep(num++, "ban2", true, TeamSide.BLUE, i, "Phase 2 · Blue Ban ${i + 1}", "B-B${i + 1}")
            }
            val phase2Picks = listOf(
                TeamSide.RED to 3,
                TeamSide.BLUE to 3,
                TeamSide.BLUE to 4,
                TeamSide.RED to 4
            )
            for ((side, idx) in phase2Picks) {
                val p = if (side == TeamSide.BLUE) "B" else "R"
                steps += DraftStep(num++, "pick2", false, side, idx, "Phase 2 · ${side.label} Pick ${idx + 1}", "$p-S${idx + 1}")
            }
            return steps
        }
    }
}
