package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Build
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.*
import com.example.ui.DraftUiState
import com.example.ui.components.HeroAvatar
import com.example.ui.components.HudPanelCard
import com.example.ui.theme.*

@Composable
fun BuildsScreen(
    state: DraftUiState,
    onSelectSide: (TeamSide) -> Unit,
    onApplyPreset: () -> Unit,
    modifier: Modifier = Modifier
) {
    val plans = if (state.buildsSideFilter == TeamSide.BLUE) state.blueBuilds else state.redBuilds

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Header + Side Switcher
        item {
            HudPanelCard {
                Text("ADAPTIVE COUNTER-BUILDS & LANING", style = MaterialTheme.typography.titleMedium, color = ElectricCyan)
                Text("Live enemy threat detection auto-adjusts Boots, Anti-Heal, Penetration & Defensive Actives.", style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                Spacer(Modifier.height(10.dp))
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TeamSide.entries.forEach { side ->
                        val active = state.buildsSideFilter == side
                        val accent = if (side == TeamSide.BLUE) ElectricCyan else CrimsonRed
                        Surface(
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 42.dp)
                                .clickable { onSelectSide(side) }
                                .testTag("builds_side_${side.name.lowercase()}"),
                            shape = RoundedCornerShape(10.dp),
                            color = if (active) accent.copy(alpha = 0.18f) else PanelElevated,
                            border = BorderStroke(1.dp, if (active) accent else PanelBorder)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text("${side.label} Team Builds", style = MaterialTheme.typography.labelLarge, color = if (active) accent else SlateMuted)
                            }
                        }
                    }
                }
            }
        }

        // Team Combination Insights
        if (state.teamBuildInsights.isNotEmpty()) {
            item {
                HudPanelCard(borderColor = TacticalGold.copy(alpha = 0.45f)) {
                    Text("TEAM ITEMIZATION TRIGGERS", style = MaterialTheme.typography.labelMedium, color = TacticalGold)
                    Spacer(Modifier.height(6.dp))
                    state.teamBuildInsights.forEach { insight ->
                        val color = when (insight.severity) {
                            WarningSeverity.CRITICAL -> CrimsonRed
                            WarningSeverity.WARNING -> AmberWarn
                            WarningSeverity.INFO -> ElectricCyan
                        }
                        Column(modifier = Modifier.padding(vertical = 4.dp)) {
                            Text(insight.title, style = MaterialTheme.typography.titleSmall, color = color)
                            Text(insight.detail, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                        }
                    }
                }
            }
        }

        // Lane-by-Lane Matchup Win Probability Strip
        item {
            HudPanelCard {
                Text("LANE MATCHUP PRIORITY (1v1)", style = MaterialTheme.typography.titleMedium, color = ElectricCyan)
                Spacer(Modifier.height(8.dp))
                state.laneMatchups.forEach { m ->
                    Column(modifier = Modifier.padding(vertical = 5.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                "${m.lane.shortLabel}: ${m.blueHero?.name ?: "Open"} (${m.blueLaneWinProb}%)",
                                style = MaterialTheme.typography.labelMedium,
                                color = ElectricCyan
                            )
                            Text(
                                "${m.redHero?.name ?: "Open"} (${m.redLaneWinProb}%)",
                                style = MaterialTheme.typography.labelMedium,
                                color = CrimsonRed
                            )
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(99.dp))
                                .background(CrimsonRed.copy(alpha = 0.75f))
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxHeight()
                                    .fillMaxWidth((m.blueLaneWinProb / 100f).coerceIn(0.15f, 0.85f))
                                    .background(ElectricCyan)
                            )
                        }
                        Text(m.summary, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                    }
                }
            }
        }

        if (plans.isEmpty()) {
            item {
                HudPanelCard {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 18.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(Icons.Default.Build, contentDescription = null, tint = SlateMuted, modifier = Modifier.size(36.dp))
                        Text("No Heroes Drafted Yet", style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                        Text("Draft heroes in the 5v5 Arena or tap below to load a live MPL matchup.", style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                        Button(
                            onClick = onApplyPreset,
                            colors = ButtonDefaults.buttonColors(containerColor = ElectricCyan, contentColor = ObsidianBg),
                            modifier = Modifier.testTag("builds_load_preset_btn")
                        ) {
                            Text("Load MPL Preset")
                        }
                    }
                }
            }
        } else {
            items(plans, key = { "${it.side}_${it.hero.id}" }) { plan ->
                val sideColor = if (plan.side == TeamSide.BLUE) ElectricCyan else CrimsonRed
                HudPanelCard(borderColor = sideColor.copy(alpha = 0.45f)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        HeroAvatar(plan.hero, size = 44.dp, borderColor = sideColor)
                        Column(modifier = Modifier.weight(1f)) {
                            Text("${plan.hero.name} · ${plan.lane.label}", style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                            Text("Spell: ${plan.battleSpell}", style = MaterialTheme.typography.labelSmall, color = TacticalGold)
                            Text(plan.emblem, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                        }
                    }

                    Spacer(Modifier.height(10.dp))
                    plan.items.forEachIndexed { index, item ->
                        val tagColor = when (item.slotType) {
                            "counter" -> CrimsonRed
                            "defense" -> EmeraldWin
                            "boots" -> ElectricCyan
                            else -> TacticalGold
                        }
                        Surface(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
                            shape = RoundedCornerShape(8.dp),
                            color = PanelElevated
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Text("${index + 1}.", style = MaterialTheme.typography.labelMedium, color = tagColor)
                                Column(modifier = Modifier.weight(1f)) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Text(item.name, style = MaterialTheme.typography.titleSmall, color = TextPrimary, fontWeight = FontWeight.SemiBold)
                                        Text(item.slotType.uppercase(), style = MaterialTheme.typography.labelSmall, color = tagColor)
                                    }
                                    Text(item.reason, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                                    if (item.triggeredBy.isNotEmpty()) {
                                        Text(
                                            "Counter vs: ${item.triggeredBy.joinToString(", ")}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = CrimsonRed
                                        )
                                    }
                                }
                            }
                        }
                    }

                    Spacer(Modifier.height(6.dp))
                    Text(plan.playstyleNote, style = MaterialTheme.typography.bodySmall, color = EmeraldWin)
                }
            }
        }
    }
}
