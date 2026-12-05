package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Casino
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.*
import com.example.ui.DraftUiState
import com.example.ui.components.*
import com.example.ui.theme.*

@Composable
fun SoloQueueScreen(
    state: DraftUiState,
    onChangeSide: (TeamSide) -> Unit,
    onChangePickOrder: (Int) -> Unit,
    onChangeLane: (Lane?) -> Unit,
    onOpenPicker: (ActiveTarget) -> Unit,
    onLockHero: (String) -> Unit,
    onSimulateLobby: () -> Unit,
    modifier: Modifier = Modifier
) {
    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Solo-Q Configuration Panel
        item {
            HudPanelCard(borderColor = ElectricCyan.copy(alpha = 0.5f)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("SOLO-Q DRAFT ASSISTANT", style = MaterialTheme.typography.titleMedium, color = ElectricCyan)
                        Text("1-2-2-2-2-1 Snake Draft · Blind-Safety & Counter Engine", style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                    }
                    FilledTonalButton(
                        onClick = onSimulateLobby,
                        colors = ButtonDefaults.filledTonalButtonColors(
                            containerColor = TacticalGoldDim,
                            contentColor = TacticalGold
                        ),
                        modifier = Modifier.testTag("solo_simulate_lobby_btn")
                    ) {
                        Icon(Icons.Default.Casino, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Simulate", style = MaterialTheme.typography.labelLarge)
                    }
                }

                Spacer(Modifier.height(10.dp))
                // Side + Pick Order Row
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    TeamSide.entries.forEach { side ->
                        val active = state.soloSide == side
                        val color = if (side == TeamSide.BLUE) ElectricCyan else CrimsonRed
                        FilterChip(
                            selected = active,
                            onClick = { onChangeSide(side) },
                            label = { Text(side.label) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = color.copy(alpha = 0.2f),
                                selectedLabelColor = color
                            ),
                            modifier = Modifier.testTag("solo_side_${side.name.lowercase()}")
                        )
                    }
                    Spacer(Modifier.width(4.dp))
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        (1..5).forEach { order ->
                            val active = state.soloPickOrder == order
                            FilterChip(
                                selected = active,
                                onClick = { onChangePickOrder(order) },
                                label = { Text("S$order") },
                                modifier = Modifier.testTag("solo_order_$order")
                            )
                        }
                    }
                }

                Spacer(Modifier.height(6.dp))
                // Lane Filter Row
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    FilterChip(
                        selected = state.soloLane == null,
                        onClick = { onChangeLane(null) },
                        label = { Text("Flex") }
                    )
                    Lane.ALL.forEach { lane ->
                        FilterChip(
                            selected = state.soloLane == lane,
                            onClick = { onChangeLane(lane) },
                            label = { Text(lane.label) },
                            modifier = Modifier.testTag("solo_lane_${lane.name.lowercase()}")
                        )
                    }
                }
            }
        }

        // Pick Stage Tactical Callout
        item {
            val ctx = state.soloContext
            val stageColor = when (ctx.stage) {
                "blind_early" -> AmberWarn
                "late_counter" -> EmeraldWin
                else -> ElectricCyan
            }
            HudPanelCard(borderColor = stageColor.copy(alpha = 0.55f)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(ctx.stageLabel.uppercase(), style = MaterialTheme.typography.titleMedium, color = stageColor)
                    Text("TURN #${ctx.globalTurn} OF 10", style = MaterialTheme.typography.labelSmall, color = SlateMuted)
                }
                Spacer(Modifier.height(4.dp))
                Text(ctx.stageAdvice, style = MaterialTheme.typography.bodySmall, color = TextPrimary)
            }
        }

        // Compact Lobby Strip (Tap any slot to assign enemy/ally picks!)
        item {
            HudPanelCard {
                Text("LOBBY SNAPSHOT (TAP ANY SLOT TO EDIT)", style = MaterialTheme.typography.labelSmall, color = SlateMuted)
                Spacer(Modifier.height(8.dp))
                LobbySideRow("BLUE", ElectricCyan, state.blueSlots, state.heroMap, state.soloSide == TeamSide.BLUE, state.soloPickOrder - 1) { idx ->
                    onOpenPicker(ActiveTarget.Pick(TeamSide.BLUE, idx))
                }
                Spacer(Modifier.height(8.dp))
                LobbySideRow("RED", CrimsonRed, state.redSlots, state.heroMap, state.soloSide == TeamSide.RED, state.soloPickOrder - 1) { idx ->
                    onOpenPicker(ActiveTarget.Pick(TeamSide.RED, idx))
                }
            }
        }

        // Smart Priority Bans
        if (state.banRecommendations.isNotEmpty()) {
            item {
                Text("PRIORITY SOLO-Q BANS", style = MaterialTheme.typography.labelMedium, color = CrimsonRed)
                Spacer(Modifier.height(6.dp))
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    state.banRecommendations.forEach { ban ->
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = CrimsonRedDim,
                            border = BorderStroke(1.dp, CrimsonRed.copy(alpha = 0.5f))
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                HeroAvatar(ban.hero, size = 32.dp, borderColor = CrimsonRed)
                                Column {
                                    Text(ban.hero.name, style = MaterialTheme.typography.titleSmall, color = TextPrimary)
                                    Text("${"%.0f".format(ban.banRate)}% Ban · ${ban.strategyTag}", style = MaterialTheme.typography.labelSmall, color = TacticalGold)
                                }
                            }
                        }
                    }
                }
            }
        }

        // Top Recommended Picks for Your Slot
        item {
            Text(
                text = "BEST PICKS FOR ${state.soloSide.label.uppercase()} S${state.soloPickOrder} (${state.soloLane?.label ?: "Flex"})",
                style = MaterialTheme.typography.titleMedium,
                color = TacticalGold
            )
        }

        items(state.soloRecommendations, key = { it.hero.id }) { rec ->
            val verdictColor = when (rec.verdict) {
                "Hard Counter Pick", "Safe Blind Pick" -> EmeraldWin
                "Risky Blind Pick" -> CrimsonRed
                "Solo Carry" -> TacticalGold
                else -> ElectricCyan
            }
            HudPanelCard(
                modifier = Modifier.fillMaxWidth().testTag("solo_rec_${rec.hero.id}"),
                borderColor = verdictColor.copy(alpha = 0.45f)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    HeroAvatar(rec.hero, size = 48.dp, borderColor = verdictColor)
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Text(rec.hero.name, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                            TierBadge(rec.hero.statsFor(state.bracket).tier)
                        }
                        Text(rec.verdict, style = MaterialTheme.typography.labelSmall, color = verdictColor, fontWeight = FontWeight.Bold)
                        Text(
                            rec.reasons.joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall,
                            color = SlateMuted,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            "${rec.totalScore.toInt()}",
                            style = MaterialTheme.typography.headlineSmall.copy(fontFamily = JetBrainsMonoFontFamily),
                            color = verdictColor
                        )
                        FilledTonalButton(
                            onClick = { onLockHero(rec.hero.id) },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                            modifier = Modifier.height(32.dp).testTag("solo_lock_${rec.hero.id}")
                        ) {
                            Icon(Icons.Default.CheckCircle, contentDescription = null, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Lock", style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }

                Spacer(Modifier.height(8.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text("Blind Safe: ${rec.blindSafetyScore}%", style = MaterialTheme.typography.labelSmall, color = ElectricCyan)
                    Text("Carry: ${rec.carryScore}", style = MaterialTheme.typography.labelSmall, color = TacticalGold)
                    if (rec.openThreats.isNotEmpty()) {
                        Text(
                            "Watch: ${rec.openThreats.take(2).joinToString(", ")}",
                            style = MaterialTheme.typography.labelSmall,
                            color = CrimsonRed,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun LobbySideRow(
    label: String,
    color: androidx.compose.ui.graphics.Color,
    slots: List<DraftSlot>,
    heroMap: Map<String, Hero>,
    isMySide: Boolean,
    myIdx: Int,
    onTapSlot: (Int) -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = color, modifier = Modifier.width(34.dp))
        slots.forEachIndexed { idx, slot ->
            val hero = slot.heroId?.let { heroMap[it] }
            val isMine = isMySide && idx == myIdx
            Surface(
                modifier = Modifier
                    .weight(1f)
                    .height(56.dp)
                    .clickable { onTapSlot(idx) },
                shape = RoundedCornerShape(8.dp),
                color = if (isMine) TacticalGoldDim else ObsidianBg,
                border = BorderStroke(if (isMine) 1.5.dp else 1.dp, if (isMine) TacticalGold else PanelBorder)
            ) {
                Column(
                    modifier = Modifier.padding(4.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    if (hero != null) {
                        HeroAvatar(hero, size = 28.dp, borderColor = color)
                        Text(hero.name, style = MaterialTheme.typography.labelSmall, color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    } else {
                        Text(if (isMine) "YOU" else "S${idx + 1}", style = MaterialTheme.typography.labelSmall, color = if (isMine) TacticalGold else SlateSubtle)
                        Text(slot.lane.shortLabel, style = MaterialTheme.typography.labelSmall, color = SlateMuted)
                    }
                }
            }
        }
    }
}
