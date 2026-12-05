package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.*
import com.example.ui.DraftUiState
import com.example.ui.components.*
import com.example.ui.theme.*

@Composable
fun ArenaScreen(
    state: DraftUiState,
    onOpenPicker: (ActiveTarget) -> Unit,
    onClearPick: (TeamSide, Int) -> Unit,
    onClearBan: (TeamSide, Int) -> Unit,
    onCycleLane: (TeamSide, Int) -> Unit,
    onToggleSequence: () -> Unit,
    onGenerateDeepCoach: () -> Unit,
    onApplyPreset: () -> Unit,
    modifier: Modifier = Modifier
) {
    var subTab by remember { mutableIntStateOf(0) } // 0 = Live Draft Board, 1 = Analytics & Coach

    Column(modifier = modifier.fillMaxSize()) {
        // Live Scoreboard Bar
        Surface(
            color = PanelSurface.copy(alpha = 0.96f),
            border = BorderStroke(1.dp, PanelBorder)
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                WinProbabilityBar(
                    blueWinProb = state.analysis.blueWinProb,
                    redWinProb = state.analysis.redWinProb,
                    confidence = state.analysis.confidence
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    listOf("Draft Board" to 0, "Analytics & AI Coach" to 1).forEach { (label, idx) ->
                        val active = subTab == idx
                        Surface(
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 40.dp)
                                .clickable { subTab = idx }
                                .testTag("arena_subtab_$idx"),
                            shape = RoundedCornerShape(10.dp),
                            color = if (active) ElectricCyanDim else PanelElevated,
                            border = BorderStroke(1.dp, if (active) ElectricCyan else PanelBorder)
                        ) {
                            Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(vertical = 8.dp)) {
                                Text(
                                    label,
                                    style = MaterialTheme.typography.labelLarge,
                                    color = if (active) ElectricCyan else SlateMuted
                                )
                            }
                        }
                    }
                }
            }
        }

        LazyColumn(
            modifier = Modifier.weight(1f),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (subTab == 0) {
                // Draft Phase Banner
                item {
                    val activeText = when (val t = state.activeTarget) {
                        is ActiveTarget.Ban -> "ACTIVE TURN · ${t.side.label.uppercase()} BAN #${t.index + 1}"
                        is ActiveTarget.Pick -> "ACTIVE TURN · ${t.side.label.uppercase()} PICK S${t.index + 1}"
                        null -> "DRAFT COMPLETE · TAP ANY SLOT TO EDIT"
                    }
                    HudPanelCard(
                        borderColor = if (state.activeTarget?.side == TeamSide.RED) CrimsonRed.copy(alpha = 0.6f)
                        else ElectricCyan.copy(alpha = 0.6f)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(activeText, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                                Text(
                                    text = state.activePresetLabel ?: "${state.sequenceMode.label} ${state.banMode.totalBans}-Ban · Tap any slot to pick or ban",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = SlateMuted
                                )
                            }
                            TextButton(
                                onClick = onToggleSequence,
                                modifier = Modifier.testTag("toggle_sequence_btn")
                            ) {
                                Text(state.sequenceMode.label, color = TacticalGold, style = MaterialTheme.typography.labelLarge)
                            }
                        }
                    }
                }

                // Bans Row (Blue & Red)
                item {
                    HudPanelCard {
                        Text("BAN PHASE (${state.banMode.totalBans} BANS)", style = MaterialTheme.typography.labelMedium, color = SlateMuted)
                        Spacer(Modifier.height(8.dp))
                        BanRowStrip(
                            side = TeamSide.BLUE,
                            bans = state.blueBans.take(state.activeBanPerSide),
                            heroMap = state.heroMap,
                            activeTarget = state.activeTarget,
                            onTapBan = { onOpenPicker(ActiveTarget.Ban(TeamSide.BLUE, it)) },
                            onClearBan = { onClearBan(TeamSide.BLUE, it) }
                        )
                        Spacer(Modifier.height(8.dp))
                        BanRowStrip(
                            side = TeamSide.RED,
                            bans = state.redBans.take(state.activeBanPerSide),
                            heroMap = state.heroMap,
                            activeTarget = state.activeTarget,
                            onTapBan = { onOpenPicker(ActiveTarget.Ban(TeamSide.RED, it)) },
                            onClearBan = { onClearBan(TeamSide.RED, it) }
                        )
                    }
                }

                // Side-by-Side 5v5 Pick Columns
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        TeamPickColumn(
                            side = TeamSide.BLUE,
                            slots = state.blueSlots,
                            heroMap = state.heroMap,
                            bracket = state.bracket,
                            activeTarget = state.activeTarget,
                            onTapSlot = { onOpenPicker(ActiveTarget.Pick(TeamSide.BLUE, it)) },
                            onClearSlot = { onClearPick(TeamSide.BLUE, it) },
                            onCycleLane = { onCycleLane(TeamSide.BLUE, it) },
                            modifier = Modifier.weight(1f)
                        )
                        TeamPickColumn(
                            side = TeamSide.RED,
                            slots = state.redSlots,
                            heroMap = state.heroMap,
                            bracket = state.bracket,
                            activeTarget = state.activeTarget,
                            onTapSlot = { onOpenPicker(ActiveTarget.Pick(TeamSide.RED, it)) },
                            onClearSlot = { onClearPick(TeamSide.RED, it) },
                            onCycleLane = { onCycleLane(TeamSide.RED, it) },
                            modifier = Modifier.weight(1f)
                        )
                    }
                }

                // Quick Tactical Preview Footer
                item {
                    HudPanelCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(state.tacticalReport.headline, style = MaterialTheme.typography.titleMedium, color = TacticalGold)
                                Text(state.tacticalReport.summary, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                            }
                            if (state.analysis.blueHeroCount + state.analysis.redHeroCount == 0) {
                                Button(
                                    onClick = onApplyPreset,
                                    colors = ButtonDefaults.buttonColors(containerColor = ElectricCyan, contentColor = ObsidianBg),
                                    modifier = Modifier.testTag("empty_preset_btn")
                                ) {
                                    Text("Load MPL Preset")
                                }
                            }
                        }
                    }
                }
            } else {
                // ANALYTICS & AI COACH SUBTAB
                item {
                    HudPanelCard {
                        Text("8-PILLAR COMPOSITION RADAR", style = MaterialTheme.typography.titleMedium, color = ElectricCyan)
                        Spacer(Modifier.height(6.dp))
                        RadarChartCanvas(blue = state.analysis.bluePillars, red = state.analysis.redPillars)
                        Spacer(Modifier.height(10.dp))
                        // Score Breakdown Trio
                        val comp = state.analysis.components
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            ScoreStatPill("Meta", comp.metaScoreBlue, comp.metaScoreRed, Modifier.weight(1f))
                            ScoreStatPill("Counter", comp.counterScoreBlue, comp.counterScoreRed, Modifier.weight(1f))
                            ScoreStatPill("Comp", comp.compScoreBlue, comp.compScoreRed, Modifier.weight(1f))
                        }
                    }
                }

                // 5-Comp Counter Matrix Card
                state.analysis.compMatrix?.let { matrix ->
                    item {
                        HudPanelCard(
                            borderColor = when (matrix.winner) {
                                TeamSide.BLUE -> ElectricCyan.copy(alpha = 0.6f)
                                TeamSide.RED -> CrimsonRed.copy(alpha = 0.6f)
                                null -> TacticalGold.copy(alpha = 0.5f)
                            }
                        ) {
                            Text("MPL 5-COMP COUNTER MATRIX", style = MaterialTheme.typography.labelSmall, color = TacticalGold)
                            Spacer(Modifier.height(4.dp))
                            Text(matrix.headline, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                            Text(matrix.explanation, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                        }
                    }
                }

                // 0-18m Win-Probability Power Curve
                item {
                    HudPanelCard {
                        Text("MATCH POWER-SPIKE CURVE (6M – 18M)", style = MaterialTheme.typography.titleMedium, color = ElectricCyan)
                        Spacer(Modifier.height(8.dp))
                        PowerCurveCanvas(curve = state.powerCurve)
                    }
                }

                // Key Pairwise Matchups
                if (state.analysis.keyMatchups.isNotEmpty()) {
                    item {
                        HudPanelCard {
                            Text("DECISIVE COUNTER MATCHUPS", style = MaterialTheme.typography.titleMedium, color = TacticalGold)
                            Spacer(Modifier.height(8.dp))
                            state.analysis.keyMatchups.forEach { m ->
                                val edgeColor = if (m.advantageSide == TeamSide.BLUE) ElectricCyan else CrimsonRed
                                val winner = if (m.advantageSide == TeamSide.BLUE) m.blueHeroName else m.redHeroName
                                val loser = if (m.advantageSide == TeamSide.BLUE) m.redHeroName else m.blueHeroName
                                Surface(
                                    modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
                                    shape = RoundedCornerShape(8.dp),
                                    color = PanelElevated
                                ) {
                                    Row(
                                        modifier = Modifier.padding(10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("$winner > $loser", style = MaterialTheme.typography.titleSmall, color = edgeColor)
                                            Text(m.reason, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                                        }
                                        Text(
                                            "+${"%.1f".format(m.magnitude)}",
                                            style = MaterialTheme.typography.labelMedium,
                                            color = edgeColor
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                // Team Composition Warnings
                if (state.analysis.blueWarnings.isNotEmpty() || state.analysis.redWarnings.isNotEmpty()) {
                    item {
                        HudPanelCard(borderColor = AmberWarn.copy(alpha = 0.5f)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(Icons.Default.Warning, contentDescription = null, tint = AmberWarn, modifier = Modifier.size(18.dp))
                                Text("DRAFT VULNERABILITY ALERTS", style = MaterialTheme.typography.titleMedium, color = AmberWarn)
                            }
                            Spacer(Modifier.height(8.dp))
                            state.analysis.blueWarnings.forEach { w -> WarningRow("BLUE", ElectricCyan, w) }
                            state.analysis.redWarnings.forEach { w -> WarningRow("RED", CrimsonRed, w) }
                        }
                    }
                }

                // Tactical Report & Deep AI Coach
                item {
                    HudPanelCard(borderColor = ElectricCyan.copy(alpha = 0.5f)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("TACTICAL COACH BREAKDOWN", style = MaterialTheme.typography.titleMedium, color = ElectricCyan)
                                Text(state.tacticalReport.headline, style = MaterialTheme.typography.bodySmall, color = TacticalGold)
                            }
                            Button(
                                onClick = onGenerateDeepCoach,
                                enabled = !state.deepCoachLoading,
                                colors = ButtonDefaults.buttonColors(containerColor = ElectricCyan, contentColor = ObsidianBg),
                                modifier = Modifier.testTag("generate_deep_coach_btn")
                            ) {
                                if (state.deepCoachLoading) {
                                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = ObsidianBg)
                                } else {
                                    Icon(Icons.Default.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Deep Coach", style = MaterialTheme.typography.labelLarge)
                                }
                            }
                        }

                        Spacer(Modifier.height(8.dp))
                        state.tacticalReport.tactics.forEach { bullet ->
                            Surface(
                                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                                shape = RoundedCornerShape(10.dp),
                                color = PanelElevated
                            ) {
                                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(bullet.title, style = MaterialTheme.typography.titleSmall, color = TextPrimary)
                                    Text(bullet.body, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                                    if (bullet.recommendedItems.isNotEmpty()) {
                                        Text(
                                            "Key Items: ${bullet.recommendedItems.joinToString(" · ")}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = TacticalGold
                                        )
                                    }
                                }
                            }
                        }

                        // Deep Coach Response Block
                        state.deepCoach?.let { coach ->
                            HorizontalDivider(modifier = Modifier.padding(vertical = 10.dp), color = PanelBorder)
                            Text(
                                text = "DEEP COACH · ${coach.modelUsed}",
                                style = MaterialTheme.typography.labelSmall,
                                color = EmeraldWin
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(coach.executiveSummary, style = MaterialTheme.typography.bodyMedium, color = TextPrimary)
                            Spacer(Modifier.height(8.dp))
                            CoachPhaseBox("EARLY (0–6m)", coach.macroGameplan.early)
                            CoachPhaseBox("MID (6–12m)", coach.macroGameplan.mid)
                            CoachPhaseBox("LATE (12m+)", coach.macroGameplan.late)
                            Spacer(Modifier.height(6.dp))
                            Text("Blue Priority Items: ${coach.itemizationPriorities.forBlue.joinToString(", ")}", style = MaterialTheme.typography.bodySmall, color = ElectricCyan)
                            Text("Red Priority Items: ${coach.itemizationPriorities.forRed.joinToString(", ")}", style = MaterialTheme.typography.bodySmall, color = CrimsonRed)
                            Spacer(Modifier.height(4.dp))
                            Text(coach.draftAdjustmentNote, style = MaterialTheme.typography.bodySmall, color = TacticalGold)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun BanRowStrip(
    side: TeamSide,
    bans: List<String?>,
    heroMap: Map<String, Hero>,
    activeTarget: ActiveTarget?,
    onTapBan: (Int) -> Unit,
    onClearBan: (Int) -> Unit
) {
    val sideColor = if (side == TeamSide.BLUE) ElectricCyan else CrimsonRed
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Text(
            text = if (side == TeamSide.BLUE) "B" else "R",
            style = MaterialTheme.typography.labelMedium,
            color = sideColor,
            modifier = Modifier.width(16.dp)
        )
        bans.forEachIndexed { idx, heroId ->
            val hero = heroId?.let { heroMap[it] }
            val isTargeted = activeTarget is ActiveTarget.Ban && activeTarget.side == side && activeTarget.index == idx
            Surface(
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp)
                    .clickable { if (hero != null) onClearBan(idx) else onTapBan(idx) }
                    .testTag("ban_${side.name.lowercase()}_$idx"),
                shape = RoundedCornerShape(8.dp),
                color = if (isTargeted) sideColor.copy(alpha = 0.18f) else ObsidianBg,
                border = BorderStroke(if (isTargeted) 1.5.dp else 1.dp, if (isTargeted) sideColor else PanelBorder)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    if (hero != null) {
                        HeroAvatar(hero = hero, size = 34.dp, borderColor = CrimsonRed.copy(alpha = 0.7f))
                    } else {
                        Text("B${idx + 1}", style = MaterialTheme.typography.labelSmall, color = SlateSubtle)
                    }
                }
            }
        }
    }
}

@Composable
private fun TeamPickColumn(
    side: TeamSide,
    slots: List<DraftSlot>,
    heroMap: Map<String, Hero>,
    bracket: RankBracket,
    activeTarget: ActiveTarget?,
    onTapSlot: (Int) -> Unit,
    onClearSlot: (Int) -> Unit,
    onCycleLane: (Int) -> Unit,
    modifier: Modifier = Modifier
) {
    val sideColor = if (side == TeamSide.BLUE) ElectricCyan else CrimsonRed
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Icon(Icons.Default.Shield, contentDescription = null, tint = sideColor, modifier = Modifier.size(16.dp))
            Text("${side.label.uppercase()} TEAM", style = MaterialTheme.typography.titleMedium, color = sideColor)
        }
        slots.forEachIndexed { idx, slot ->
            val hero = slot.heroId?.let { heroMap[it] }
            val isTargeted = activeTarget is ActiveTarget.Pick && activeTarget.side == side && activeTarget.index == idx
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 64.dp)
                    .clickable { onTapSlot(idx) }
                    .testTag("pick_${side.name.lowercase()}_$idx"),
                shape = RoundedCornerShape(12.dp),
                color = if (isTargeted) sideColor.copy(alpha = 0.14f) else PanelSurface,
                border = BorderStroke(if (isTargeted) 1.5.dp else 1.dp, if (isTargeted) sideColor else PanelBorder)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    HeroAvatar(hero = hero, size = 38.dp, borderColor = if (hero != null) sideColor else PanelBorder)
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = hero?.name ?: "Pick S${idx + 1}",
                            style = MaterialTheme.typography.titleSmall,
                            color = if (hero != null) TextPrimary else SlateSubtle,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Surface(
                                modifier = Modifier.clickable { onCycleLane(idx) },
                                shape = RoundedCornerShape(4.dp),
                                color = PanelElevated
                            ) {
                                Text(
                                    text = slot.lane.shortLabel,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = TacticalGold,
                                    modifier = Modifier.padding(horizontal = 4.dp, vertical = 1.dp)
                                )
                            }
                            if (hero != null) {
                                TierBadge(hero.statsFor(bracket).tier)
                            }
                        }
                    }
                    if (hero != null) {
                        IconButton(
                            onClick = { onClearSlot(idx) },
                            modifier = Modifier.size(28.dp)
                        ) {
                            Icon(
                                Icons.Default.Close,
                                contentDescription = stringResource(R.string.cd_clear_slot),
                                tint = SlateMuted,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ScoreStatPill(label: String, blue: Double, red: Double, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(10.dp),
        color = PanelElevated,
        border = BorderStroke(1.dp, PanelBorder)
    ) {
        Column(
            modifier = Modifier.padding(8.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(label.uppercase(), style = MaterialTheme.typography.labelSmall, color = SlateMuted)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("${blue.toInt()}", style = MaterialTheme.typography.titleMedium, color = ElectricCyan)
                Text("${red.toInt()}", style = MaterialTheme.typography.titleMedium, color = CrimsonRed)
            }
        }
    }
}

@Composable
private fun WarningRow(sideLabel: String, sideColor: Color, w: TeamWarning) {
    Surface(
        modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
        shape = RoundedCornerShape(8.dp),
        color = PanelElevated
    ) {
        Column(modifier = Modifier.padding(9.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(sideLabel, style = MaterialTheme.typography.labelSmall, color = sideColor, fontWeight = FontWeight.Bold)
                Text(w.title, style = MaterialTheme.typography.titleSmall, color = if (w.severity == WarningSeverity.CRITICAL) CrimsonRed else AmberWarn)
            }
            Text(w.detail, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
        }
    }
}

@Composable
private fun CoachPhaseBox(title: String, body: String) {
    Column(modifier = Modifier.padding(vertical = 3.dp)) {
        Text(title, style = MaterialTheme.typography.labelSmall, color = ElectricCyan)
        Text(body, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
    }
}
