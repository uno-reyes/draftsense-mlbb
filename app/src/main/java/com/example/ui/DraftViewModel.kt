package com.example.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.*
import com.example.domain.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DraftSnapshot(
    val blueSlots: List<DraftSlot>,
    val redSlots: List<DraftSlot>,
    val blueBans: List<String?>,
    val redBans: List<String?>
)

data class DraftUiState(
    val isLoading: Boolean = true,
    val loadError: String? = null,
    val patchVersion: String = "",
    val heroes: List<Hero> = emptyList(),
    val heroMap: Map<String, Hero> = emptyMap(),
    val activeTab: AppTab = AppTab.ARENA,
    val bracket: RankBracket = RankBracket.MYTHICAL_GLORY,
    val banMode: BanMode = BanMode.TEN,
    val sequenceMode: DraftSequenceMode = DraftSequenceMode.RANKED,
    val blueBans: List<String?> = List(5) { null },
    val redBans: List<String?> = List(5) { null },
    val blueSlots: List<DraftSlot> = Lane.ALL.mapIndexed { i, lane -> DraftSlot(i, lane, null) },
    val redSlots: List<DraftSlot> = Lane.ALL.mapIndexed { i, lane -> DraftSlot(i, lane, null) },
    val activeTarget: ActiveTarget? = ActiveTarget.Ban(TeamSide.BLUE, 0),
    val activePresetLabel: String? = null,
    val presetCursor: Int = 0,
    val history: List<DraftSnapshot> = emptyList(),
    val pickerOpen: Boolean = false,
    val poolSheetOpen: Boolean = false,
    val playerProfile: PlayerProfile = PlayerProfile(),
    // Solo-Q state
    val soloSide: TeamSide = TeamSide.BLUE,
    val soloPickOrder: Int = 3,
    val soloLane: Lane? = Lane.Gold,
    // Builds state
    val buildsSideFilter: TeamSide = TeamSide.BLUE,
    // Strategy state
    val mapVariant: MapVariantId = MapVariantId.HEALING_TURTLE,
    val strategyEvent: StrategyEventId = StrategyEventId.FIRST_TURTLE,
    val useTerrainMap: Boolean = false,
    // Deep Coach state
    val deepCoach: DeepCoachResponse? = null,
    val deepCoachLoading: Boolean = false,
    // Derived analytics
    val analysis: DraftAnalysisResult = DraftAnalysisResult(),
    val powerCurve: MatchPowerCurve = MatchPowerCurve(),
    val tacticalReport: TacticalReportData = TacticalReportData(
        LineupArchetype("Draft In Progress", "Pending", "", emptyList(), "#64748B"),
        LineupArchetype("Draft In Progress", "Pending", "", emptyList(), "#64748B"),
        emptyList(), "Awaiting Draft Telemetry", "", emptyList()
    ),
    val pickRecommendations: List<PickRecommendation> = emptyList(),
    val banRecommendations: List<SmartBanRecommendation> = emptyList(),
    val soloContext: SoloQPickContext = SoloQueueEngine.getPickContext(TeamSide.BLUE, 3),
    val soloRecommendations: List<SoloQRecommendation> = emptyList(),
    val blueBuilds: List<HeroBuildPlan> = emptyList(),
    val redBuilds: List<HeroBuildPlan> = emptyList(),
    val laneMatchups: List<LaneMatchupPrediction> = emptyList(),
    val teamBuildInsights: List<TeamBuildInsight> = emptyList(),
    val historicalStrategies: List<HistoricalStrategyTemplate> = emptyList(),
    val strategyFrame: StrategyEventFrame? = null
) {
    val activeBanPerSide: Int get() = banMode.perSide
    val pickedHeroIds: Set<String> get() = (blueSlots.mapNotNull { it.heroId } + redSlots.mapNotNull { it.heroId }).toSet()
    val bannedHeroIds: Set<String> get() = (blueBans.take(activeBanPerSide).filterNotNull() + redBans.take(activeBanPerSide).filterNotNull()).toSet()
    val canUndo: Boolean get() = history.isNotEmpty()
    val draftSequence: List<DraftStep> get() = MetaRepository.getDraftSequence(banMode, sequenceMode)
}

class DraftViewModel(application: Application) : AndroidViewModel(application) {

    private val repository = MetaRepository(application.applicationContext)
    private val _uiState = MutableStateFlow(DraftUiState())
    val uiState: StateFlow<DraftUiState> = _uiState.asStateFlow()

    init {
        loadData()
    }

    fun loadData() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, loadError = null) }
            try {
                val dataset = repository.loadMetaDataset()
                val profile = repository.loadPlayerProfile()
                val heroMap = dataset.heroes.associateBy { it.id }
                _uiState.update { state ->
                    recompute(
                        state.copy(
                            isLoading = false,
                            patchVersion = dataset.patchVersion,
                            heroes = dataset.heroes,
                            heroMap = heroMap,
                            playerProfile = profile
                        )
                    )
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(isLoading = false, loadError = e.message ?: "Unable to load hero telemetry.")
                }
            }
        }
    }

    fun selectTab(tab: AppTab) {
        _uiState.update { it.copy(activeTab = tab) }
    }

    fun setBracket(bracket: RankBracket) {
        _uiState.update { recompute(it.copy(bracket = bracket, deepCoach = null)) }
    }

    fun setBanMode(banMode: BanMode) {
        _uiState.update { state ->
            val max = banMode.perSide
            val bBans = state.blueBans.mapIndexed { i, id -> if (i >= max) null else id }
            val rBans = state.redBans.mapIndexed { i, id -> if (i >= max) null else id }
            val target = if (state.activeTarget is ActiveTarget.Ban && state.activeTarget.index >= max) {
                ActiveTarget.Pick(TeamSide.BLUE, 0)
            } else state.activeTarget
            recompute(state.copy(banMode = banMode, blueBans = bBans, redBans = rBans, activeTarget = target))
        }
    }

    fun toggleSequenceMode() {
        _uiState.update { state ->
            val next = if (state.sequenceMode == DraftSequenceMode.RANKED) DraftSequenceMode.TOURNAMENT else DraftSequenceMode.RANKED
            recompute(state.copy(sequenceMode = next))
        }
    }

    fun openPickerFor(target: ActiveTarget) {
        _uiState.update { recompute(it.copy(activeTarget = target, pickerOpen = true)) }
    }

    fun closePicker() {
        _uiState.update { it.copy(pickerOpen = false) }
    }

    fun openPoolSheet() {
        _uiState.update { it.copy(poolSheetOpen = true) }
    }

    fun closePoolSheet() {
        _uiState.update { it.copy(poolSheetOpen = false) }
    }

    fun selectHeroForActiveTarget(heroId: String) {
        _uiState.update { state ->
            val target = state.activeTarget ?: return@update state
            if (heroId in state.pickedHeroIds || heroId in state.bannedHeroIds) return@update state
            val snap = DraftSnapshot(state.blueSlots, state.redSlots, state.blueBans, state.redBans)
            var bBans = state.blueBans
            var rBans = state.redBans
            var bSlots = state.blueSlots
            var rSlots = state.redSlots

            when (target) {
                is ActiveTarget.Ban -> {
                    if (target.side == TeamSide.BLUE) bBans = bBans.mapIndexed { i, v -> if (i == target.index) heroId else v }
                    else rBans = rBans.mapIndexed { i, v -> if (i == target.index) heroId else v }
                }
                is ActiveTarget.Pick -> {
                    if (target.side == TeamSide.BLUE) bSlots = bSlots.mapIndexed { i, s -> if (i == target.index) s.copy(heroId = heroId) else s }
                    else rSlots = rSlots.mapIndexed { i, s -> if (i == target.index) s.copy(heroId = heroId) else s }
                }
            }

            val seq = MetaRepository.getDraftSequence(state.banMode, state.sequenceMode)
            val nextStep = seq.firstOrNull { step ->
                if (step.isBan) {
                    (if (step.side == TeamSide.BLUE) bBans[step.index] else rBans[step.index]) == null
                } else {
                    (if (step.side == TeamSide.BLUE) bSlots[step.index].heroId else rSlots[step.index].heroId) == null
                }
            }
            val nextTarget: ActiveTarget? = nextStep?.let {
                if (it.isBan) ActiveTarget.Ban(it.side, it.index) else ActiveTarget.Pick(it.side, it.index)
            }

            recompute(
                state.copy(
                    blueBans = bBans,
                    redBans = rBans,
                    blueSlots = bSlots,
                    redSlots = rSlots,
                    activeTarget = nextTarget,
                    activePresetLabel = null,
                    deepCoach = null,
                    pickerOpen = false,
                    history = (state.history + snap).takeLast(20)
                )
            )
        }
    }

    fun lockSoloHero(heroId: String) {
        _uiState.update { state ->
            val idx = state.soloPickOrder - 1
            val snap = DraftSnapshot(state.blueSlots, state.redSlots, state.blueBans, state.redBans)
            val bSlots = if (state.soloSide == TeamSide.BLUE) {
                state.blueSlots.mapIndexed { i, s -> if (i == idx) s.copy(heroId = heroId) else s }
            } else state.blueSlots
            val rSlots = if (state.soloSide == TeamSide.RED) {
                state.redSlots.mapIndexed { i, s -> if (i == idx) s.copy(heroId = heroId) else s }
            } else state.redSlots
            recompute(
                state.copy(
                    blueSlots = bSlots,
                    redSlots = rSlots,
                    deepCoach = null,
                    history = (state.history + snap).takeLast(20)
                )
            )
        }
    }

    fun clearPick(side: TeamSide, index: Int) {
        _uiState.update { state ->
            val snap = DraftSnapshot(state.blueSlots, state.redSlots, state.blueBans, state.redBans)
            val bSlots = if (side == TeamSide.BLUE) state.blueSlots.mapIndexed { i, s -> if (i == index) s.copy(heroId = null) else s } else state.blueSlots
            val rSlots = if (side == TeamSide.RED) state.redSlots.mapIndexed { i, s -> if (i == index) s.copy(heroId = null) else s } else state.redSlots
            recompute(
                state.copy(
                    blueSlots = bSlots,
                    redSlots = rSlots,
                    activeTarget = ActiveTarget.Pick(side, index),
                    deepCoach = null,
                    history = (state.history + snap).takeLast(20)
                )
            )
        }
    }

    fun clearBan(side: TeamSide, index: Int) {
        _uiState.update { state ->
            val snap = DraftSnapshot(state.blueSlots, state.redSlots, state.blueBans, state.redBans)
            val bBans = if (side == TeamSide.BLUE) state.blueBans.mapIndexed { i, v -> if (i == index) null else v } else state.blueBans
            val rBans = if (side == TeamSide.RED) state.redBans.mapIndexed { i, v -> if (i == index) null else v } else state.redBans
            recompute(
                state.copy(
                    blueBans = bBans,
                    redBans = rBans,
                    activeTarget = ActiveTarget.Ban(side, index),
                    deepCoach = null,
                    history = (state.history + snap).takeLast(20)
                )
            )
        }
    }

    fun cycleSlotLane(side: TeamSide, index: Int) {
        _uiState.update { state ->
            val slots = if (side == TeamSide.BLUE) state.blueSlots else state.redSlots
            val currentLane = slots[index].lane
            val nextLane = Lane.ALL[(Lane.ALL.indexOf(currentLane) + 1) % Lane.ALL.size]
            val swapIdx = slots.indexOfFirst { it.slotIndex != index && it.lane == nextLane }
            val updated = slots.mapIndexed { i, s ->
                when (i) {
                    index -> s.copy(lane = nextLane)
                    swapIdx -> s.copy(lane = currentLane)
                    else -> s
                }
            }
            recompute(
                if (side == TeamSide.BLUE) state.copy(blueSlots = updated, deepCoach = null)
                else state.copy(redSlots = updated, deepCoach = null)
            )
        }
    }

    fun applyNextPreset() {
        _uiState.update { state ->
            if (state.activeTab == AppTab.SOLOQ) {
                return@update simulateSoloLobbyInternal(state)
            }
            val presets = MetaRepository.QUICK_FILL_PRESETS
            val preset = presets[state.presetCursor % presets.size]
            val snap = DraftSnapshot(state.blueSlots, state.redSlots, state.blueBans, state.redBans)
            val bSlots = preset.bluePicks.mapIndexed { idx, (lane, id) -> DraftSlot(idx, lane, id) }
            val rSlots = preset.redPicks.mapIndexed { idx, (lane, id) -> DraftSlot(idx, lane, id) }
            recompute(
                state.copy(
                    blueBans = preset.blueBans.take(5),
                    redBans = preset.redBans.take(5),
                    blueSlots = bSlots,
                    redSlots = rSlots,
                    activeTarget = null,
                    activePresetLabel = preset.name,
                    presetCursor = (state.presetCursor + 1) % presets.size,
                    deepCoach = null,
                    history = (state.history + snap).takeLast(20)
                )
            )
        }
    }

    fun simulateSoloLobby() {
        _uiState.update { simulateSoloLobbyInternal(it) }
    }

    private fun simulateSoloLobbyInternal(state: DraftUiState): DraftUiState {
        if (state.heroes.isEmpty()) return state
        val snap = DraftSnapshot(state.blueSlots, state.redSlots, state.blueBans, state.redBans)
        val sim = SoloQueueEngine.buildSimulatedLobby(
            side = state.soloSide,
            pickOrder = state.soloPickOrder,
            myLane = state.soloLane ?: Lane.Gold,
            heroes = state.heroes,
            bracket = state.bracket
        )
        return recompute(
            state.copy(
                blueBans = sim.blueBans,
                redBans = sim.redBans,
                blueSlots = sim.blueSlots,
                redSlots = sim.redSlots,
                activePresetLabel = "Simulated Solo-Q Lobby",
                deepCoach = null,
                history = (state.history + snap).takeLast(20)
            )
        )
    }

    fun swapSides() {
        _uiState.update { state ->
            val snap = DraftSnapshot(state.blueSlots, state.redSlots, state.blueBans, state.redBans)
            recompute(
                state.copy(
                    blueSlots = state.redSlots,
                    redSlots = state.blueSlots,
                    blueBans = state.redBans,
                    redBans = state.blueBans,
                    soloSide = state.soloSide.opposite(),
                    deepCoach = null,
                    history = (state.history + snap).takeLast(20)
                )
            )
        }
    }

    fun undo() {
        _uiState.update { state ->
            val last = state.history.lastOrNull() ?: return@update state
            recompute(
                state.copy(
                    blueSlots = last.blueSlots,
                    redSlots = last.redSlots,
                    blueBans = last.blueBans,
                    redBans = last.redBans,
                    deepCoach = null,
                    history = state.history.dropLast(1)
                )
            )
        }
    }

    fun resetDraft() {
        _uiState.update { state ->
            recompute(
                state.copy(
                    blueBans = List(5) { null },
                    redBans = List(5) { null },
                    blueSlots = Lane.ALL.mapIndexed { i, lane -> DraftSlot(i, lane, null) },
                    redSlots = Lane.ALL.mapIndexed { i, lane -> DraftSlot(i, lane, null) },
                    activeTarget = ActiveTarget.Ban(TeamSide.BLUE, 0),
                    activePresetLabel = null,
                    deepCoach = null,
                    history = emptyList()
                )
            )
        }
    }

    fun updateSoloConfig(side: TeamSide? = null, pickOrder: Int? = null, lane: Lane? = null, clearLaneToFlex: Boolean = false) {
        _uiState.update { state ->
            val nextSide = side ?: state.soloSide
            val nextOrder = pickOrder ?: state.soloPickOrder
            val nextLane = if (clearLaneToFlex) null else (lane ?: state.soloLane)
            recompute(state.copy(soloSide = nextSide, soloPickOrder = nextOrder, soloLane = nextLane))
        }
    }

    fun setBuildsSide(side: TeamSide) {
        _uiState.update { it.copy(buildsSideFilter = side) }
    }

    fun setMapVariant(variant: MapVariantId) {
        _uiState.update { recompute(it.copy(mapVariant = variant)) }
    }

    fun setStrategyEvent(eventId: StrategyEventId) {
        _uiState.update { recompute(it.copy(strategyEvent = eventId)) }
    }

    fun toggleMapBackground() {
        _uiState.update { it.copy(useTerrainMap = !it.useTerrainMap) }
    }

    fun togglePoolWeighting(enabled: Boolean) {
        _uiState.update { state ->
            val updated = state.playerProfile.copy(usePoolWeighting = enabled)
            repository.savePlayerProfile(updated)
            recompute(state.copy(playerProfile = updated))
        }
    }

    fun cycleHeroPoolTag(heroId: String) {
        _uiState.update { state ->
            val current = state.playerProfile.tagFor(heroId)
            val next = when (current) {
                null -> HeroMasteryTag.MAIN
                HeroMasteryTag.MAIN -> HeroMasteryTag.COMFORT
                HeroMasteryTag.COMFORT -> HeroMasteryTag.AVOID
                HeroMasteryTag.AVOID -> null
            }
            val map = state.playerProfile.heroPool.toMutableMap()
            if (next == null) map.remove(heroId) else map[heroId] = next.name
            val updated = state.playerProfile.copy(heroPool = map)
            repository.savePlayerProfile(updated)
            recompute(state.copy(playerProfile = updated))
        }
    }

    fun generateDeepCoach() {
        val snapshot = _uiState.value
        if (snapshot.heroes.isEmpty() || snapshot.deepCoachLoading) return
        viewModelScope.launch {
            _uiState.update { it.copy(deepCoachLoading = true) }
            val response = TacticalEngine.generateDeepCoachWithOptionalGemini(
                blueSlots = snapshot.blueSlots,
                redSlots = snapshot.redSlots,
                heroes = snapshot.heroes,
                analysis = snapshot.analysis,
                report = snapshot.tacticalReport,
                bracket = snapshot.bracket
            )
            _uiState.update { it.copy(deepCoach = response, deepCoachLoading = false) }
        }
    }

    private fun recompute(state: DraftUiState): DraftUiState {
        if (state.heroes.isEmpty()) return state
        val analysis = DraftCalculator.calculateDraftAnalysis(state.blueSlots, state.redSlots, state.heroes, state.bracket)
        val powerCurve = DraftCalculator.computeMatchPowerCurve(state.blueSlots, state.redSlots, state.heroes, analysis.blueWinProb)
        val report = TacticalEngine.generateTacticalReport(state.blueSlots, state.redSlots, state.heroes, analysis, state.bracket)

        val bannedSet = state.bannedHeroIds
        val pickRecs = when (val t = state.activeTarget) {
            is ActiveTarget.Pick -> {
                val lane = (if (t.side == TeamSide.BLUE) state.blueSlots else state.redSlots)[t.index].lane
                DraftCalculator.getTopPickRecommendations(t.side, lane, state.blueSlots, state.redSlots, bannedSet, state.heroes, state.bracket, state.playerProfile)
            }
            else -> emptyList()
        }
        val banRecs = DraftCalculator.getSmartBanRecommendations(
            banningSide = state.activeTarget?.side ?: TeamSide.BLUE,
            bannedIds = bannedSet,
            blueSlots = state.blueSlots,
            redSlots = state.redSlots,
            heroes = state.heroes,
            bracket = state.bracket
        )
        val soloCtx = SoloQueueEngine.getPickContext(state.soloSide, state.soloPickOrder)
        val soloRecs = SoloQueueEngine.getRecommendations(
            state.soloSide, state.soloPickOrder, state.soloLane,
            state.blueSlots, state.redSlots, bannedSet, state.heroes, state.bracket, state.playerProfile
        )
        val blueBuilds = BuildEngine.buildPlansForTeam(TeamSide.BLUE, state.blueSlots, state.redSlots, state.heroMap)
        val redBuilds = BuildEngine.buildPlansForTeam(TeamSide.RED, state.redSlots, state.blueSlots, state.heroMap)
        val laneMatchups = BuildEngine.computeLaneMatchups(state.blueSlots, state.redSlots, state.heroMap)
        val insights = BuildEngine.computeTeamInsights(
            if (state.buildsSideFilter == TeamSide.BLUE) state.blueSlots else state.redSlots,
            if (state.buildsSideFilter == TeamSide.BLUE) state.redSlots else state.blueSlots,
            state.heroMap
        )
        val strategies = StrategyEngine.evaluateHistoricalStrategies(state.blueSlots, state.heroMap, state.mapVariant)
        val frame = StrategyEngine.buildEventFrame(state.strategyEvent, state.mapVariant, state.blueSlots, state.redSlots, state.heroMap)

        return state.copy(
            analysis = analysis,
            powerCurve = powerCurve,
            tacticalReport = report,
            pickRecommendations = pickRecs,
            banRecommendations = banRecs,
            soloContext = soloCtx,
            soloRecommendations = soloRecs,
            blueBuilds = blueBuilds,
            redBuilds = redBuilds,
            laneMatchups = laneMatchups,
            teamBuildInsights = insights,
            historicalStrategies = strategies,
            strategyFrame = frame
        )
    }
}
