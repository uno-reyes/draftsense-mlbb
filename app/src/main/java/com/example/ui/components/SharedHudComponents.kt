package com.example.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.SubcomposeAsyncImage
import com.example.R
import com.example.data.*
import com.example.ui.theme.*
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

@Composable
fun HudPanelCard(
    modifier: Modifier = Modifier,
    borderColor: Color = PanelBorder,
    content: @Composable ColumnScope.() -> Unit
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        color = PanelSurface,
        border = BorderStroke(1.dp, borderColor)
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            content = content
        )
    }
}

@Composable
fun HeroAvatar(
    hero: Hero?,
    size: Dp = 42.dp,
    borderColor: Color = PanelBorder,
    modifier: Modifier = Modifier
) {
    val accent = parseHexColor(hero?.accentColor, ElectricCyan)
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(
                Brush.linearGradient(listOf(accent.copy(alpha = 0.28f), PanelElevated))
            )
            .border(1.5.dp, borderColor, CircleShape),
        contentAlignment = Alignment.Center
    ) {
        if (hero == null) {
            Text(
                text = "?",
                style = MaterialTheme.typography.titleMedium,
                color = SlateSubtle
            )
        } else {
            val fallback = @Composable {
                Text(
                    text = hero.initials.ifEmpty { hero.name.take(2).uppercase() },
                    style = MaterialTheme.typography.labelMedium,
                    color = TextPrimary,
                    fontWeight = FontWeight.Bold
                )
            }
            if (!hero.avatarUrl.isNullOrBlank()) {
                SubcomposeAsyncImage(
                    model = hero.avatarUrl,
                    contentDescription = hero.name,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize().clip(CircleShape),
                    loading = { fallback() },
                    error = { fallback() }
                )
            } else {
                fallback()
            }
        }
    }
}

@Composable
fun TierBadge(tier: String, modifier: Modifier = Modifier) {
    val (bg, fg) = when (tier) {
        "SS" -> TacticalGoldDim to TacticalGold
        "S" -> ElectricCyanDim to ElectricCyan
        "A" -> EmeraldDim to EmeraldWin
        "Trap" -> CrimsonRedDim to CrimsonRed
        else -> PanelElevated to SlateMuted
    }
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(5.dp),
        color = bg,
        border = BorderStroke(1.dp, fg.copy(alpha = 0.5f))
    ) {
        Text(
            text = tier,
            style = MaterialTheme.typography.labelSmall,
            color = fg,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp)
        )
    }
}

@Composable
fun WinProbabilityBar(
    blueWinProb: Double,
    redWinProb: Double,
    confidence: Int,
    modifier: Modifier = Modifier
) {
    val blueFraction = (blueWinProb / 100.0).toFloat().coerceIn(0.12f, 0.88f)
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("BLUE", style = MaterialTheme.typography.labelSmall, color = ElectricCyan)
                Text(
                    text = "${"%.1f".format(blueWinProb)}%",
                    style = MaterialTheme.typography.titleMedium.copy(fontFamily = JetBrainsMonoFontFamily),
                    color = ElectricCyan
                )
            }
            Text(
                text = "CONF $confidence%",
                style = MaterialTheme.typography.labelSmall,
                color = SlateMuted
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "${"%.1f".format(redWinProb)}%",
                    style = MaterialTheme.typography.titleMedium.copy(fontFamily = JetBrainsMonoFontFamily),
                    color = CrimsonRed
                )
                Text("RED", style = MaterialTheme.typography.labelSmall, color = CrimsonRed)
            }
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(10.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(CrimsonRed.copy(alpha = 0.85f))
        ) {
            Box(
                modifier = Modifier
                    .fillMaxHeight()
                    .fillMaxWidth(blueFraction)
                    .background(
                        Brush.horizontalGradient(listOf(ElectricCyan.copy(alpha = 0.8f), ElectricCyan))
                    )
            )
        }
    }
}

@Composable
fun RadarChartCanvas(
    blue: TeamPillars,
    red: TeamPillars,
    modifier: Modifier = Modifier
) {
    val labels = listOf("Frontline", "Hard CC", "DPS Bal", "Dmg Split", "Scaling", "Siege", "Wave", "Mobility")
    val blueVals = listOf(
        blue.frontlineSustain, blue.hardCC, blue.dpsBalance, blue.damageSplit,
        blue.tempoScaling, blue.objectiveSiege, blue.waveClearFarm, blue.mobilityMacro
    )
    val redVals = listOf(
        red.frontlineSustain, red.hardCC, red.dpsBalance, red.damageSplit,
        red.tempoScaling, red.objectiveSiege, red.waveClearFarm, red.mobilityMacro
    )

    Column(modifier = modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(210.dp),
            contentAlignment = Alignment.Center
        ) {
            Canvas(modifier = Modifier.size(185.dp)) {
                val cx = size.width / 2f
                val cy = size.height / 2f
                val maxR = size.minDimension * 0.44f
                val count = labels.size

                // Concentric grid octagons
                listOf(0.25f, 0.5f, 0.75f, 1.0f).forEach { ring ->
                    val path = Path()
                    for (i in 0 until count) {
                        val angle = (-PI / 2 + i * (2 * PI / count)).toFloat()
                        val px = cx + maxR * ring * cos(angle)
                        val py = cy + maxR * ring * sin(angle)
                        if (i == 0) path.moveTo(px, py) else path.lineTo(px, py)
                    }
                    path.close()
                    drawPath(path, color = PanelBorder.copy(alpha = 0.7f), style = Stroke(width = 1.2f))
                }

                // Spokes
                for (i in 0 until count) {
                    val angle = (-PI / 2 + i * (2 * PI / count)).toFloat()
                    drawLine(
                        color = PanelBorder.copy(alpha = 0.55f),
                        start = Offset(cx, cy),
                        end = Offset(cx + maxR * cos(angle), cy + maxR * sin(angle)),
                        strokeWidth = 1f
                    )
                }

                fun buildPoly(vals: List<Int>): Path {
                    val p = Path()
                    vals.forEachIndexed { i, v ->
                        val frac = (v / 100f).coerceIn(0.08f, 1f)
                        val angle = (-PI / 2 + i * (2 * PI / count)).toFloat()
                        val px = cx + maxR * frac * cos(angle)
                        val py = cy + maxR * frac * sin(angle)
                        if (i == 0) p.moveTo(px, py) else p.lineTo(px, py)
                    }
                    p.close()
                    return p
                }

                val redPath = buildPoly(redVals)
                drawPath(redPath, color = CrimsonRed.copy(alpha = 0.20f))
                drawPath(redPath, color = CrimsonRed, style = Stroke(width = 2.4f))

                val bluePath = buildPoly(blueVals)
                drawPath(bluePath, color = ElectricCyan.copy(alpha = 0.24f))
                drawPath(bluePath, color = ElectricCyan, style = Stroke(width = 2.6f))
            }
        }
        // Compact 8-pillar numerical legend grid
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            labels.forEachIndexed { idx, label ->
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = PanelElevated,
                    border = BorderStroke(1.dp, PanelBorder)
                ) {
                    Column(
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(label, style = MaterialTheme.typography.labelSmall, color = SlateMuted)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("${blueVals[idx]}", style = MaterialTheme.typography.labelMedium, color = ElectricCyan)
                            Text("${redVals[idx]}", style = MaterialTheme.typography.labelMedium, color = CrimsonRed)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun PowerCurveCanvas(
    curve: MatchPowerCurve,
    modifier: Modifier = Modifier
) {
    if (curve.points.isEmpty()) return
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(120.dp)
                .padding(horizontal = 8.dp, vertical = 4.dp)
        ) {
            val w = size.width
            val h = size.height
            // 50% equilibrium line
            drawLine(
                color = SlateSubtle.copy(alpha = 0.5f),
                start = Offset(0f, h * 0.5f),
                end = Offset(w, h * 0.5f),
                strokeWidth = 1.5f
            )
            val pts = curve.points
            val stepX = if (pts.size > 1) w / (pts.size - 1) else w
            val bluePath = Path()
            val redPath = Path()
            pts.forEachIndexed { idx, pt ->
                val x = idx * stepX
                val yBlue = h * (1f - ((pt.blueWinPct - 15.0) / 70.0).toFloat().coerceIn(0f, 1f))
                val yRed = h * (1f - ((pt.redWinPct - 15.0) / 70.0).toFloat().coerceIn(0f, 1f))
                if (idx == 0) {
                    bluePath.moveTo(x, yBlue)
                    redPath.moveTo(x, yRed)
                } else {
                    bluePath.lineTo(x, yBlue)
                    redPath.lineTo(x, yRed)
                }
                drawCircle(ElectricCyan, radius = 5f, center = Offset(x, yBlue))
                drawCircle(CrimsonRed, radius = 5f, center = Offset(x, yRed))
            }
            drawPath(redPath, color = CrimsonRed, style = Stroke(width = 3f))
            drawPath(bluePath, color = ElectricCyan, style = Stroke(width = 3.5f))
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            curve.points.forEach { pt ->
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(pt.label, style = MaterialTheme.typography.labelSmall, color = SlateMuted)
                    Text(
                        "${"%.0f".format(pt.blueWinPct)}% / ${"%.0f".format(pt.redWinPct)}%",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (pt.blueWinPct >= pt.redWinPct) ElectricCyan else CrimsonRed
                    )
                }
            }
        }
        Text(
            text = curve.macroCallout,
            style = MaterialTheme.typography.bodySmall,
            color = SlateMuted
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HeroPickerSheet(
    heroes: List<Hero>,
    bracket: RankBracket,
    activeTarget: ActiveTarget?,
    pickedIds: Set<String>,
    bannedIds: Set<String>,
    pickRecs: List<PickRecommendation>,
    banRecs: List<SmartBanRecommendation>,
    playerProfile: PlayerProfile,
    onSelectHero: (String) -> Unit,
    onDismiss: () -> Unit
) {
    var search by remember { mutableStateOf("") }
    var laneFilter by remember { mutableStateOf<Lane?>(null) }

    val isBan = activeTarget is ActiveTarget.Ban
    val sideColor = if (activeTarget?.side == TeamSide.RED) CrimsonRed else ElectricCyan
    val headerLabel = when (activeTarget) {
        is ActiveTarget.Ban -> "${activeTarget.side.label.uppercase()} BAN #${activeTarget.index + 1}"
        is ActiveTarget.Pick -> "${activeTarget.side.label.uppercase()} PICK S${activeTarget.index + 1}"
        null -> "SELECT HERO"
    }

    val filtered = remember(heroes, search, laneFilter, bracket) {
        heroes.filter { h ->
            val matchQuery = search.isBlank() ||
                h.name.contains(search, ignoreCase = true) ||
                h.roles.any { it.contains(search, ignoreCase = true) }
            val matchLane = laneFilter == null || laneFilter in h.parsedLanes()
            matchQuery && matchLane
        }.sortedByDescending { it.statsFor(bracket).winRate }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = PanelSurface,
        contentColor = TextPrimary,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.88f)
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        text = headerLabel,
                        style = MaterialTheme.typography.headlineSmall,
                        color = sideColor
                    )
                    Text(
                        text = "${filtered.size} heroes · ${bracket.shortLabel}",
                        style = MaterialTheme.typography.bodySmall,
                        color = SlateMuted
                    )
                }
                IconButton(onClick = onDismiss, modifier = Modifier.testTag("close_hero_picker")) {
                    Icon(Icons.Default.Close, contentDescription = stringResource(R.string.cd_close), tint = SlateMuted)
                }
            }

            // Smart Recommendations Strip
            if (isBan && banRecs.isNotEmpty()) {
                Text("SMART PRIORITY BANS", style = MaterialTheme.typography.labelSmall, color = TacticalGold)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    banRecs.forEach { rec ->
                        Surface(
                            modifier = Modifier
                                .clickable { onSelectHero(rec.hero.id) }
                                .testTag("ban_rec_${rec.hero.id}"),
                            shape = RoundedCornerShape(10.dp),
                            color = CrimsonRedDim,
                            border = BorderStroke(1.dp, CrimsonRed.copy(alpha = 0.6f))
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                HeroAvatar(rec.hero, size = 30.dp, borderColor = CrimsonRed)
                                Column {
                                    Text(rec.hero.name, style = MaterialTheme.typography.titleSmall, color = TextPrimary)
                                    Text(rec.strategyTag, style = MaterialTheme.typography.labelSmall, color = TacticalGold)
                                }
                            }
                        }
                    }
                }
            } else if (!isBan && pickRecs.isNotEmpty()) {
                Text("TOP RECOMMENDED PICKS", style = MaterialTheme.typography.labelSmall, color = ElectricCyan)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    pickRecs.forEach { rec ->
                        Surface(
                            modifier = Modifier
                                .clickable { onSelectHero(rec.hero.id) }
                                .testTag("pick_rec_${rec.hero.id}"),
                            shape = RoundedCornerShape(10.dp),
                            color = ElectricCyanDim,
                            border = BorderStroke(1.dp, ElectricCyan.copy(alpha = 0.6f))
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                HeroAvatar(rec.hero, size = 30.dp, borderColor = ElectricCyan)
                                Column {
                                    Text(
                                        "${rec.hero.name} · ${rec.totalScore.toInt()}",
                                        style = MaterialTheme.typography.titleSmall,
                                        color = TextPrimary
                                    )
                                    Text(
                                        rec.reasons.firstOrNull() ?: "",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = ElectricCyan
                                    )
                                }
                            }
                        }
                    }
                }
            }

            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                modifier = Modifier.fillMaxWidth().testTag("hero_search_input"),
                placeholder = { Text(stringResource(R.string.search_heroes_hint), color = SlateSubtle) },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = SlateMuted) },
                singleLine = true,
                shape = RoundedCornerShape(10.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = ElectricCyan,
                    unfocusedBorderColor = PanelBorder,
                    focusedContainerColor = ObsidianBg,
                    unfocusedContainerColor = ObsidianBg
                )
            )

            // Lane Filter Chips
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                FilterChip(
                    selected = laneFilter == null,
                    onClick = { laneFilter = null },
                    label = { Text("All") }
                )
                Lane.ALL.forEach { lane ->
                    FilterChip(
                        selected = laneFilter == lane,
                        onClick = { laneFilter = if (laneFilter == lane) null else lane },
                        label = { Text(lane.label) }
                    )
                }
            }

            LazyVerticalGrid(
                columns = GridCells.Adaptive(minSize = 86.dp),
                modifier = Modifier.weight(1f),
                contentPadding = PaddingValues(bottom = 24.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(filtered, key = { it.id }) { hero ->
                    val isUsed = hero.id in pickedIds || hero.id in bannedIds
                    val st = hero.statsFor(bracket)
                    val poolTag = playerProfile.tagFor(hero.id)
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(enabled = !isUsed) { onSelectHero(hero.id) }
                            .testTag("hero_grid_${hero.id}"),
                        shape = RoundedCornerShape(10.dp),
                        color = if (isUsed) ObsidianBg.copy(alpha = 0.5f) else PanelElevated,
                        border = BorderStroke(
                            1.dp,
                            if (poolTag == HeroMasteryTag.MAIN) TacticalGold.copy(alpha = 0.7f) else PanelBorder
                        )
                    ) {
                        Column(
                            modifier = Modifier.padding(8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Box {
                                HeroAvatar(
                                    hero = hero,
                                    size = 44.dp,
                                    borderColor = if (isUsed) SlateSubtle else parseHexColor(hero.accentColor, ElectricCyan)
                                )
                                if (poolTag == HeroMasteryTag.MAIN) {
                                    Icon(
                                        Icons.Default.Star,
                                        contentDescription = "Main",
                                        tint = TacticalGold,
                                        modifier = Modifier.size(14.dp).align(Alignment.TopEnd)
                                    )
                                }
                            }
                            Text(
                                text = hero.name,
                                style = MaterialTheme.typography.labelLarge,
                                color = if (isUsed) SlateSubtle else TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                textAlign = TextAlign.Center
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                TierBadge(st.tier)
                                Text(
                                    text = "${"%.0f".format(st.winRate)}%",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (st.winRate >= 51.0) EmeraldWin else SlateMuted
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
