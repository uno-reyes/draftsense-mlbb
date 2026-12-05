package com.example.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.Hero
import com.example.data.HeroMasteryTag
import com.example.data.PlayerProfile
import com.example.ui.theme.*

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlayerPoolSheet(
    heroes: List<Hero>,
    profile: PlayerProfile,
    onToggleWeighting: (Boolean) -> Unit,
    onCycleHeroTag: (String) -> Unit,
    onDismiss: () -> Unit
) {
    var query by remember { mutableStateOf("") }
    val filtered = remember(heroes, query, profile.heroPool) {
        heroes.filter { query.isBlank() || it.name.contains(query, ignoreCase = true) }
            .sortedByDescending {
                when (profile.tagFor(it.id)) {
                    HeroMasteryTag.MAIN -> 3
                    HeroMasteryTag.COMFORT -> 2
                    HeroMasteryTag.AVOID -> 1
                    null -> 0
                }
            }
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
                .fillMaxHeight(0.85f)
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text("PERSONAL HERO POOL", style = MaterialTheme.typography.headlineSmall, color = TacticalGold)
                    Text("Tap a hero to cycle: Main → Comfort → Avoid → Clear", style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = stringResource(R.string.cd_close), tint = SlateMuted)
                }
            }

            Surface(
                shape = RoundedCornerShape(10.dp),
                color = PanelElevated,
                border = BorderStroke(1.dp, PanelBorder)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Weight Recommendations by My Pool", style = MaterialTheme.typography.titleSmall, color = TextPrimary)
                        Text("Boosts Mains (+6.5) & penalizes Avoids (-10)", style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                    }
                    Switch(
                        checked = profile.usePoolWeighting,
                        onCheckedChange = onToggleWeighting,
                        modifier = Modifier.testTag("pool_weighting_switch")
                    )
                }
            }

            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text("Search heroes to tag…", color = SlateSubtle) },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = SlateMuted) },
                singleLine = true,
                shape = RoundedCornerShape(10.dp)
            )

            LazyColumn(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(6.dp),
                contentPadding = PaddingValues(bottom = 24.dp)
            ) {
                items(filtered, key = { it.id }) { hero ->
                    val tag = profile.tagFor(hero.id)
                    val (badgeBg, badgeFg, badgeText) = when (tag) {
                        HeroMasteryTag.MAIN -> Triple(TacticalGoldDim, TacticalGold, "MAIN")
                        HeroMasteryTag.COMFORT -> Triple(ElectricCyanDim, ElectricCyan, "COMFORT")
                        HeroMasteryTag.AVOID -> Triple(CrimsonRedDim, CrimsonRed, "AVOID")
                        null -> Triple(ObsidianBg, SlateSubtle, "UNSET")
                    }
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onCycleHeroTag(hero.id) }
                            .testTag("pool_row_${hero.id}"),
                        shape = RoundedCornerShape(10.dp),
                        color = PanelElevated,
                        border = BorderStroke(1.dp, if (tag != null) badgeFg.copy(alpha = 0.45f) else PanelBorder)
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            HeroAvatar(hero, size = 36.dp, borderColor = badgeFg)
                            Column(modifier = Modifier.weight(1f)) {
                                Text(hero.name, style = MaterialTheme.typography.titleSmall, color = TextPrimary)
                                Text(hero.lanes.joinToString(" / "), style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                            }
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                color = badgeBg,
                                border = BorderStroke(1.dp, badgeFg.copy(alpha = 0.5f))
                            ) {
                                Text(
                                    badgeText,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = badgeFg,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
