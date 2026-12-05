package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.*
import com.example.ui.DraftUiState
import com.example.ui.components.HudPanelCard
import com.example.ui.theme.*

@Composable
fun StrategyScreen(
    state: DraftUiState,
    onSelectMapVariant: (MapVariantId) -> Unit,
    onSelectEvent: (StrategyEventId) -> Unit,
    onToggleMapBg: () -> Unit,
    modifier: Modifier = Modifier
) {
    val frame = state.strategyFrame

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Map Variant Selector
        item {
            HudPanelCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("LAND OF DAWN STRATEGY PLAYBOOK", style = MaterialTheme.typography.titleMedium, color = ElectricCyan)
                        Text("${state.mapVariant.title} · ${state.mapVariant.seasonTag}", style = MaterialTheme.typography.bodySmall, color = TacticalGold)
                    }
                    IconButton(onClick = onToggleMapBg, modifier = Modifier.testTag("toggle_map_bg_btn")) {
                        Icon(Icons.Default.Layers, contentDescription = "Switch map view", tint = ElectricCyan)
                    }
                }
                Spacer(Modifier.height(8.dp))
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    MapVariantId.entries.forEach { variant ->
                        FilterChip(
                            selected = state.mapVariant == variant,
                            onClick = { onSelectMapVariant(variant) },
                            label = { Text(variant.shortName) },
                            modifier = Modifier.testTag("map_variant_${variant.name.lowercase()}")
                        )
                    }
                }
                Spacer(Modifier.height(6.dp))
                Text(state.mapVariant.mechanic, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
            }
        }

        // Interactive Tactical Map Canvas + Timeline Event Scrubber
        if (frame != null) {
            item {
                HudPanelCard(borderColor = ElectricCyan.copy(alpha = 0.5f)) {
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        StrategyEventId.entries.forEach { ev ->
                            FilterChip(
                                selected = state.strategyEvent == ev,
                                onClick = { onSelectEvent(ev) },
                                label = { Text(ev.shortLabel) },
                                modifier = Modifier.testTag("event_${ev.name.lowercase()}")
                            )
                        }
                    }

                    Spacer(Modifier.height(10.dp))

                    // Land of Dawn Map Artwork + Tactical Vector Overlay
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .aspectRatio(1f)
                            .clip(RoundedCornerShape(12.dp))
                    ) {
                        Image(
                            painter = painterResource(
                                if (state.useTerrainMap) R.drawable.map_land_of_dawn else R.drawable.map_sanctum_vector
                            ),
                            contentDescription = stringResource(R.string.cd_tactical_map),
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                        Canvas(modifier = Modifier.fillMaxSize()) {
                            val w = size.width
                            val h = size.height

                            // Objective / Danger Zones
                            frame.zones.forEach { z ->
                                val center = Offset(z.x * w, z.y * h)
                                val r = z.radiusFraction * size.minDimension
                                val zoneColor = if (z.isDanger) TacticalGold else ElectricCyan
                                drawCircle(color = zoneColor.copy(alpha = 0.22f), radius = r, center = center)
                                drawCircle(
                                    color = zoneColor,
                                    radius = r,
                                    center = center,
                                    style = Stroke(width = 3f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 8f)))
                                )
                            }

                            // Hero Rotation Vectors & Tokens
                            frame.placements.forEach { p ->
                                val fromPt = Offset(p.from.x * w, p.from.y * h)
                                val toPt = Offset(p.to.x * w, p.to.y * h)
                                val sideColor = if (p.side == TeamSide.BLUE) ElectricCyan else CrimsonRed

                                // Dashed path from origin to target
                                drawLine(
                                    color = sideColor.copy(alpha = 0.7f),
                                    start = fromPt,
                                    end = toPt,
                                    strokeWidth = 3.5f,
                                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 6f))
                                )
                                // Origin dot
                                drawCircle(color = sideColor.copy(alpha = 0.45f), radius = 5f, center = fromPt)
                                // Destination hero token ring
                                drawCircle(color = ObsidianBg, radius = 15f, center = toPt)
                                drawCircle(color = sideColor, radius = 15f, center = toPt, style = Stroke(width = 3.5f))
                                drawCircle(color = sideColor.copy(alpha = 0.28f), radius = 11f, center = toPt)
                            }
                        }

                        // Subtle Legend Overlay
                        Surface(
                            modifier = Modifier.align(Alignment.TopStart).padding(8.dp),
                            shape = RoundedCornerShape(8.dp),
                            color = ObsidianBg.copy(alpha = 0.82f),
                            border = BorderStroke(1.dp, PanelBorder)
                        ) {
                            Text(
                                text = "${frame.eventId.timeRange} · ${frame.zones.firstOrNull()?.label ?: ""}",
                                style = MaterialTheme.typography.labelSmall,
                                color = TacticalGold,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                            )
                        }
                    }

                    Spacer(Modifier.height(10.dp))
                    Text(frame.eventId.title, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                    Spacer(Modifier.height(4.dp))
                    Text(frame.objectiveSummary, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                    Spacer(Modifier.height(6.dp))
                    Text("Enemy Move: ${frame.enemyExpectedMove}", style = MaterialTheme.typography.bodySmall, color = CrimsonRed)
                    Text("Counter Call: ${frame.counterCallout}", style = MaterialTheme.typography.bodySmall, color = EmeraldWin)
                }
            }
        }

        // Ranked Historical Pro MLBB Strategies
        item {
            Text("PRO HISTORICAL STRATEGIES (RANKED BY FIT)", style = MaterialTheme.typography.titleMedium, color = TacticalGold)
        }

        items(state.historicalStrategies, key = { it.id }) { strat ->
            HudPanelCard(
                borderColor = if (strat.fitScore >= 80) EmeraldWin.copy(alpha = 0.5f) else PanelBorder
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(strat.name, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
                        Text("${strat.proOrigin} · ${strat.eraTag}", style = MaterialTheme.typography.labelSmall, color = ElectricCyan)
                    }
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = if (strat.fitScore >= 80) EmeraldDim else PanelElevated,
                        border = BorderStroke(1.dp, if (strat.fitScore >= 80) EmeraldWin else PanelBorder)
                    ) {
                        Text(
                            text = "${strat.fitScore}% FIT",
                            style = MaterialTheme.typography.labelMedium,
                            color = if (strat.fitScore >= 80) EmeraldWin else TacticalGold,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                        )
                    }
                }
                Spacer(Modifier.height(6.dp))
                Text(strat.summary, style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                Spacer(Modifier.height(6.dp))
                Text("Win Condition: ${strat.winCondition}", style = MaterialTheme.typography.bodySmall, color = EmeraldWin)
                Text("Weakness: ${strat.keyWeakness}", style = MaterialTheme.typography.bodySmall, color = CrimsonRed)
            }
        }
    }
}
