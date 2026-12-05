package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.data.AppTab
import com.example.data.BanMode
import com.example.data.RankBracket
import com.example.ui.DraftUiState
import com.example.ui.DraftViewModel
import com.example.ui.components.HeroPickerSheet
import com.example.ui.components.PlayerPoolSheet
import com.example.ui.screens.ArenaScreen
import com.example.ui.screens.BuildsScreen
import com.example.ui.screens.SoloQueueScreen
import com.example.ui.screens.StrategyScreen
import com.example.ui.theme.*

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            DraftSenseTheme {
                DraftSenseApp()
            }
        }
    }
}

@Composable
fun DraftSenseApp(viewModel: DraftViewModel = viewModel()) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()

    if (state.isLoading) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg)
                .windowInsetsPadding(WindowInsets.safeDrawing),
            contentAlignment = Alignment.Center
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                CircularProgressIndicator(color = ElectricCyan)
                Text(
                    text = stringResource(R.string.loading_telemetry),
                    style = MaterialTheme.typography.titleMedium,
                    color = TextPrimary
                )
            }
        }
        return
    }

    if (state.loadError != null) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg)
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .padding(24.dp),
            contentAlignment = Alignment.Center
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Icon(Icons.Default.ErrorOutline, contentDescription = null, tint = CrimsonRed, modifier = Modifier.size(44.dp))
                Text(stringResource(R.string.error_load_telemetry), style = MaterialTheme.typography.headlineSmall, color = TextPrimary)
                Text(state.loadError ?: "", style = MaterialTheme.typography.bodySmall, color = SlateMuted)
                Button(onClick = { viewModel.loadData() }) {
                    Text("Retry")
                }
            }
        }
        return
    }

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xFF0E1628), ObsidianBg, ObsidianBg)
                )
            )
    ) {
        val isWideScreen = maxWidth >= 840.dp

        Row(modifier = Modifier.fillMaxSize()) {
            if (isWideScreen) {
                NavigationRail(
                    containerColor = PanelSurface,
                    modifier = Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Vertical + WindowInsetsSides.Start))
                ) {
                    Spacer(Modifier.height(12.dp))
                    AppTab.entries.forEach { tab ->
                        NavigationRailItem(
                            selected = state.activeTab == tab,
                            onClick = { viewModel.selectTab(tab) },
                            icon = { TabIcon(tab) },
                            label = { Text(tab.label) },
                            colors = NavigationRailItemDefaults.colors(
                                selectedIconColor = ElectricCyan,
                                selectedTextColor = ElectricCyan,
                                indicatorColor = ElectricCyanDim
                            )
                        )
                    }
                }
            }

            Scaffold(
                containerColor = androidx.compose.ui.graphics.Color.Transparent,
                contentWindowInsets = WindowInsets.safeDrawing,
                topBar = {
                    DraftSenseHeaderBar(
                        state = state,
                        onSelectBracket = viewModel::setBracket,
                        onToggleBanMode = {
                            viewModel.setBanMode(if (state.banMode == BanMode.TEN) BanMode.SIX else BanMode.TEN)
                        },
                        onPreset = viewModel::applyNextPreset,
                        onSwap = viewModel::swapSides,
                        onUndo = viewModel::undo,
                        onReset = viewModel::resetDraft,
                        onOpenPool = viewModel::openPoolSheet
                    )
                },
                bottomBar = {
                    if (!isWideScreen) {
                        NavigationBar(
                            containerColor = PanelSurface,
                            tonalElevation = 0.dp
                        ) {
                            AppTab.entries.forEach { tab ->
                                NavigationBarItem(
                                    selected = state.activeTab == tab,
                                    onClick = { viewModel.selectTab(tab) },
                                    icon = { TabIcon(tab) },
                                    label = { Text(tab.label, style = MaterialTheme.typography.labelSmall) },
                                    colors = NavigationBarItemDefaults.colors(
                                        selectedIconColor = ElectricCyan,
                                        selectedTextColor = ElectricCyan,
                                        unselectedIconColor = SlateMuted,
                                        unselectedTextColor = SlateMuted,
                                        indicatorColor = ElectricCyanDim
                                    ),
                                    modifier = Modifier.testTag("nav_${tab.name.lowercase()}")
                                )
                            }
                        }
                    }
                }
            ) { innerPadding ->
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding)
                ) {
                    when (state.activeTab) {
                        AppTab.ARENA -> ArenaScreen(
                            state = state,
                            onOpenPicker = viewModel::openPickerFor,
                            onClearPick = viewModel::clearPick,
                            onClearBan = viewModel::clearBan,
                            onCycleLane = viewModel::cycleSlotLane,
                            onToggleSequence = viewModel::toggleSequenceMode,
                            onGenerateDeepCoach = viewModel::generateDeepCoach,
                            onApplyPreset = viewModel::applyNextPreset
                        )
                        AppTab.SOLOQ -> SoloQueueScreen(
                            state = state,
                            onChangeSide = { viewModel.updateSoloConfig(side = it) },
                            onChangePickOrder = { viewModel.updateSoloConfig(pickOrder = it) },
                            onChangeLane = {
                                if (it == null) viewModel.updateSoloConfig(clearLaneToFlex = true)
                                else viewModel.updateSoloConfig(lane = it)
                            },
                            onOpenPicker = viewModel::openPickerFor,
                            onLockHero = viewModel::lockSoloHero,
                            onSimulateLobby = viewModel::simulateSoloLobby
                        )
                        AppTab.BUILDS -> BuildsScreen(
                            state = state,
                            onSelectSide = viewModel::setBuildsSide,
                            onApplyPreset = viewModel::applyNextPreset
                        )
                        AppTab.STRATEGY -> StrategyScreen(
                            state = state,
                            onSelectMapVariant = viewModel::setMapVariant,
                            onSelectEvent = viewModel::setStrategyEvent,
                            onToggleMapBg = viewModel::toggleMapBackground
                        )
                    }
                }
            }
        }
    }

    if (state.pickerOpen) {
        HeroPickerSheet(
            heroes = state.heroes,
            bracket = state.bracket,
            activeTarget = state.activeTarget,
            pickedIds = state.pickedHeroIds,
            bannedIds = state.bannedHeroIds,
            pickRecs = state.pickRecommendations,
            banRecs = state.banRecommendations,
            playerProfile = state.playerProfile,
            onSelectHero = viewModel::selectHeroForActiveTarget,
            onDismiss = viewModel::closePicker
        )
    }

    if (state.poolSheetOpen) {
        PlayerPoolSheet(
            heroes = state.heroes,
            profile = state.playerProfile,
            onToggleWeighting = viewModel::togglePoolWeighting,
            onCycleHeroTag = viewModel::cycleHeroPoolTag,
            onDismiss = viewModel::closePoolSheet
        )
    }
}

@Composable
private fun TabIcon(tab: AppTab) {
    val icon = when (tab) {
        AppTab.ARENA -> Icons.Default.SportsEsports
        AppTab.SOLOQ -> Icons.Default.PersonSearch
        AppTab.BUILDS -> Icons.Default.Construction
        AppTab.STRATEGY -> Icons.Default.Map
    }
    Icon(icon, contentDescription = tab.label)
}

@Composable
private fun DraftSenseHeaderBar(
    state: DraftUiState,
    onSelectBracket: (RankBracket) -> Unit,
    onToggleBanMode: () -> Unit,
    onPreset: () -> Unit,
    onSwap: () -> Unit,
    onUndo: () -> Unit,
    onReset: () -> Unit,
    onOpenPool: () -> Unit
) {
    var bracketMenuOpen by remember { mutableStateOf(false) }

    Surface(
        color = PanelSurface,
        border = BorderStroke(1.dp, PanelBorder)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            text = "DRAFTSENSE",
                            style = MaterialTheme.typography.headlineSmall,
                            color = ElectricCyan,
                            fontWeight = FontWeight.Bold
                        )
                        Surface(
                            shape = RoundedCornerShape(4.dp),
                            color = TacticalGoldDim,
                            border = BorderStroke(1.dp, TacticalGold.copy(alpha = 0.6f))
                        ) {
                            Text(
                                "MLBB",
                                style = MaterialTheme.typography.labelSmall,
                                color = TacticalGold,
                                modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp)
                            )
                        }
                    }
                    Text(
                        text = state.patchVersion.ifEmpty { "133 Heroes Telemetry" },
                        style = MaterialTheme.typography.bodySmall,
                        color = SlateMuted,
                        maxLines = 1
                    )
                }

                Box {
                    Surface(
                        modifier = Modifier
                            .clickable { bracketMenuOpen = true }
                            .testTag("bracket_selector_btn"),
                        shape = RoundedCornerShape(8.dp),
                        color = PanelElevated,
                        border = BorderStroke(1.dp, ElectricCyan.copy(alpha = 0.45f))
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Text(state.bracket.shortLabel, style = MaterialTheme.typography.labelLarge, color = ElectricCyan)
                            Icon(Icons.Default.ArrowDropDown, contentDescription = "Select rank bracket", tint = ElectricCyan, modifier = Modifier.size(18.dp))
                        }
                    }
                    DropdownMenu(
                        expanded = bracketMenuOpen,
                        onDismissRequest = { bracketMenuOpen = false },
                        containerColor = PanelElevated
                    ) {
                        RankBracket.entries.forEach { b ->
                            DropdownMenuItem(
                                text = { Text(b.label, color = TextPrimary) },
                                onClick = {
                                    onSelectBracket(b)
                                    bracketMenuOpen = false
                                }
                            )
                        }
                    }
                }
            }

            // Fast Action Strip
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                HeaderActionChip("${state.banMode.totalBans}B", ElectricCyan, onToggleBanMode, "ban_mode_chip")
                HeaderActionChip("Preset", TacticalGold, onPreset, "quick_fill_chip")
                HeaderActionChip("Swap", TextPrimary, onSwap, "swap_sides_chip")
                HeaderActionChip(
                    label = "Pool (${state.playerProfile.heroPool.size})",
                    color = EmeraldWin,
                    onClick = onOpenPool,
                    tag = "player_pool_chip"
                )
                if (state.canUndo) {
                    Surface(
                        modifier = Modifier
                            .clickable(onClick = onUndo)
                            .testTag("undo_chip"),
                        shape = RoundedCornerShape(8.dp),
                        color = PanelElevated,
                        border = BorderStroke(1.dp, PanelBorder)
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Icon(Icons.AutoMirrored.Filled.Undo, contentDescription = "Undo", tint = TextPrimary, modifier = Modifier.size(14.dp))
                            Text("Undo", style = MaterialTheme.typography.labelMedium, color = TextPrimary)
                        }
                    }
                }
                HeaderActionChip("Reset", CrimsonRed, onReset, "reset_draft_chip")
            }
        }
    }
}

@Composable
private fun HeaderActionChip(
    label: String,
    color: androidx.compose.ui.graphics.Color,
    onClick: () -> Unit,
    tag: String
) {
    Surface(
        modifier = Modifier
            .clickable(onClick = onClick)
            .testTag(tag),
        shape = RoundedCornerShape(8.dp),
        color = PanelElevated,
        border = BorderStroke(1.dp, color.copy(alpha = 0.45f))
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = color,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
        )
    }
}
