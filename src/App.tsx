import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BrainCircuit,
  LayoutGrid,
  Loader2,
  Users,
} from 'lucide-react';
import type {
  ActiveTarget,
  AiLiveDraftPrediction,
  AppMode,
  BanMode,
  DeepCoachResponse,
  DesiredCompSelection,
  DraftSequenceMode,
  DraftSlot,
  Hero,
  InitialStrategySimState,
  Lane,
  MapVariantId,
  MetaDataset,
  PickOrder,
  PlayerProfile,
  RankBracket,
  SeriesGameAdaptation,
  TeamSide,
  TournamentTeamRoster,
} from './types/draft';
import {
  buildPlaybookShareUrl,
  decodePlaybookShareParam,
} from './utils/playbookShare';
import {
  getDraftSequence,
  LANES,
  loadMetaDataset,
  QUICK_FILL_PRESETS,
} from './data/metaLoader';
import {
  calculateDraftAnalysis,
  computeMatchPowerCurve,
  getSmartBanRecommendations,
  getTopRecommendations,
} from './utils/draftCalculator';
import { loadPlayerProfile } from './utils/playerProfile';
import { countRosterHeroes, loadTeamRoster } from './utils/teamRoster';
import {
  countScoutedHeroes,
  getScoutedHeroLaneMap,
  loadEnemyScout,
  type EnemyScoutProfile,
} from './utils/enemyScout';
import { generateTacticalReport } from './utils/tacticalEngine';
import {
  checkServerCoachStatus,
  generateAiLiveDraftPrediction,
  generateDeepCoachBreakdown,
  getSavedGeminiConfig,
} from './utils/geminiCoach';
import {
  buildSimulatedSoloQLobby,
  getGlobalTurn,
} from './utils/soloQueueEngine';
import { inferEnemyBanTells, resolveAutoSlotLanes } from './utils/predictionEngine';
import { computeTeamMapEdge, SEASON42_MAP_OPTIONS } from './utils/mapDraftEngine';
import {
  addSavedDraft,
  deleteSavedDraft,
  importSavedDraftsJson,
  loadSavedDrafts,
  type SavedDraftEntry,
} from './utils/savedDrafts';
import { COMP5_SHORT } from './utils/proDraftFrameworks';
import type { QuickInputAction } from './utils/quickHeroParser';
import { Header } from './components/Header';
import { DraftPhaseBanner } from './components/DraftPhaseBanner';
import {
  SeriesTrackerBar,
  type SeriesFormat,
  type SeriesGameRecord,
} from './components/SeriesTrackerBar';
import { QuickDraftOmnibox } from './components/QuickDraftOmnibox';
import { TeamColumn } from './components/TeamColumn';
import { CenterAnalytics } from './components/CenterAnalytics';
import { TacticalReport } from './components/TacticalReport';
import { HeroPool } from './components/HeroPool';
import { AISettingsModal } from './components/AISettingsModal';
import { PlayerProfileModal } from './components/PlayerProfileModal';
import { TeamRosterModal } from './components/TeamRosterModal';

const ProDraftWarRoom = lazy(() =>
  import('./components/ProDraftWarRoom').then((m) => ({
    default: m.ProDraftWarRoom,
  }))
);
const SoloQueueAssistant = lazy(() =>
  import('./components/SoloQueueAssistant').then((m) => ({
    default: m.SoloQueueAssistant,
  }))
);
const BuildsAndLaningHub = lazy(() =>
  import('./components/BuildsAndLaningHub').then((m) => ({
    default: m.BuildsAndLaningHub,
  }))
);
const StrategyPlaybookHub = lazy(() =>
  import('./components/StrategyPlaybookHub').then((m) => ({
    default: m.StrategyPlaybookHub,
  }))
);
const SavedDraftsModal = lazy(() =>
  import('./components/SavedDraftsModal').then((m) => ({
    default: m.SavedDraftsModal,
  }))
);
const EnemyScoutModal = lazy(() =>
  import('./components/EnemyScoutModal').then((m) => ({
    default: m.EnemyScoutModal,
  }))
);
const PickCompareModal = lazy(() =>
  import('./components/PickCompareModal').then((m) => ({
    default: m.PickCompareModal,
  }))
);
const DraftBroadcastCardModal = lazy(() =>
  import('./components/DraftBroadcastCardModal').then((m) => ({
    default: m.DraftBroadcastCardModal,
  }))
);
const PostGameScoutModal = lazy(() =>
  import('./components/PostGameScoutModal').then((m) => ({
    default: m.PostGameScoutModal,
  }))
);

type MobileTab = 'draft' | 'pool' | 'analytics';

function createInitialSlots(): DraftSlot[] {
  return LANES.map((lane, slotIndex) => ({
    slotIndex,
    lane,
    heroId: null,
  }));
}

function createInitialBans(): (string | null)[] {
  return [null, null, null, null, null];
}

function findNextSoloTarget(
  mySide: TeamSide,
  myPickOrder: PickOrder,
  blueSlots: DraftSlot[],
  redSlots: DraftSlot[]
): ActiveTarget {
  const myTurn = getGlobalTurn(mySide, myPickOrder);
  const preTurnSlots: { turn: number; side: TeamSide; index: number }[] = [];

  for (let idx = 0; idx < 5; idx++) {
    const order = (idx + 1) as PickOrder;
    const bTurn = getGlobalTurn('blue', order);
    const rTurn = getGlobalTurn('red', order);
    if (bTurn < myTurn && !blueSlots[idx]?.heroId) {
      preTurnSlots.push({ turn: bTurn, side: 'blue', index: idx });
    }
    if (rTurn < myTurn && !redSlots[idx]?.heroId) {
      preTurnSlots.push({ turn: rTurn, side: 'red', index: idx });
    }
  }

  preTurnSlots.sort((a, b) => a.turn - b.turn);
  if (preTurnSlots.length > 0) {
    return {
      type: 'pick',
      side: preTurnSlots[0].side,
      index: preTurnSlots[0].index,
    };
  }

  // All pre-turn picks filled — focus player's own slot if empty
  const mySlots = mySide === 'blue' ? blueSlots : redSlots;
  if (!mySlots[myPickOrder - 1]?.heroId) {
    return { type: 'pick', side: mySide, index: myPickOrder - 1 };
  }

  // Otherwise focus next remaining empty pick in turn order
  const postTurnSlots: { turn: number; side: TeamSide; index: number }[] = [];
  for (let idx = 0; idx < 5; idx++) {
    const order = (idx + 1) as PickOrder;
    if (!blueSlots[idx]?.heroId) {
      postTurnSlots.push({
        turn: getGlobalTurn('blue', order),
        side: 'blue',
        index: idx,
      });
    }
    if (!redSlots[idx]?.heroId) {
      postTurnSlots.push({
        turn: getGlobalTurn('red', order),
        side: 'red',
        index: idx,
      });
    }
  }
  postTurnSlots.sort((a, b) => a.turn - b.turn);
  return postTurnSlots.length > 0
    ? { type: 'pick', side: postTurnSlots[0].side, index: postTurnSlots[0].index }
    : { type: 'pick', side: mySide, index: myPickOrder - 1 };
}

export function App() {
  const [dataset, setDataset] = useState<MetaDataset | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [appMode, setAppMode] = useState<AppMode>('arena');
  const [draftContext, setDraftContext] = useState<'arena' | 'soloq'>('arena');
  const [bracket, setBracket] = useState<RankBracket>('mythical_glory');
  const [banMode, setBanMode] = useState<BanMode>(10);
  const [sequenceMode, setSequenceMode] = useState<DraftSequenceMode>('custom');
  const [blueBans, setBlueBans] = useState<(string | null)[]>(createInitialBans);
  const [redBans, setRedBans] = useState<(string | null)[]>(createInitialBans);
  const [blueSlots, setBlueSlots] = useState<DraftSlot[]>(createInitialSlots);
  const [redSlots, setRedSlots] = useState<DraftSlot[]>(createInitialSlots);
  const [activeTarget, setActiveTarget] = useState<ActiveTarget>({
    type: 'ban',
    side: 'blue',
    index: 0,
  });
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [presetCursor, setPresetCursor] = useState(0);
  const [activePresetLabel, setActivePresetLabel] = useState<string | null>(null);

  // Solo-Q Assistant state
  const [mySide, setMySide] = useState<TeamSide>('blue');
  const [myPickOrder, setMyPickOrder] = useState<PickOrder>(3);
  const [myLane, setMyLane] = useState<Lane | 'ALL'>('Gold');
  const [soloTarget, setSoloTarget] = useState<ActiveTarget>({
    type: 'pick',
    side: 'blue',
    index: 0,
  });

  // Mobile tab navigation & Desktop Logical Sub-Tab Workspaces
  const [mobileTab, setMobileTab] = useState<MobileTab>('draft');
  const [arenaSubTab, setArenaSubTab] = useState<'draft' | 'comp_studio' | 'coach'>('draft');
  const [soloSubTab, setSoloSubTab] = useState<'lobby' | 'analytics'>('lobby');

  // Deep AI Coach, Personal Hero Pool & 5-Player Tournament Team Sheet state
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [teamRosterModalOpen, setTeamRosterModalOpen] = useState(false);
  const [playerProfile, setPlayerProfile] = useState<PlayerProfile>(() =>
    loadPlayerProfile()
  );
  const [teamRoster, setTeamRoster] = useState<TournamentTeamRoster>(() =>
    loadTeamRoster()
  );
  const [desiredComp, setDesiredComp] = useState<DesiredCompSelection>('auto');
  const teamRosterHeroCount = useMemo(() => countRosterHeroes(teamRoster), [teamRoster]);
  const [serverKeyConfigured, setServerKeyConfigured] = useState(false);
  const [hasGeminiKey, setHasGeminiKey] = useState(() =>
    Boolean(getSavedGeminiConfig().apiKey)
  );

  useEffect(() => {
    let active = true;
    checkServerCoachStatus().then((status) => {
      if (!active) return;
      setServerKeyConfigured(status.serverKeyConfigured);
      if (status.serverKeyConfigured) {
        setHasGeminiKey(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  const [deepCoach, setDeepCoach] = useState<DeepCoachResponse | null>(null);
  const [deepCoachLoading, setDeepCoachLoading] = useState(false);
  const [deepCoachNotice, setDeepCoachNotice] = useState<string | null>(null);
  const [aiDraftPrediction, setAiDraftPrediction] = useState<AiLiveDraftPrediction | null>(null);
  const [aiDraftLoading, setAiDraftLoading] = useState(false);
  const [aiDraftNotice, setAiDraftNotice] = useState<string | null>(null);
  const [aiDraftStale, setAiDraftStale] = useState(false);
  const [autoAiDraft, setAutoAiDraft] = useState(true);
  const [autoSwitchLane, setAutoSwitchLane] = useState(true);
  const [manualLaneOverrideTurnKey, setManualLaneOverrideTurnKey] = useState<string | null>(null);
  const [lastActionNotice, setLastActionNotice] = useState<string | null>(null);
  const [seriesFormat, setSeriesFormat] = useState<SeriesFormat>('single');
  const [globalBanEnabled, setGlobalBanEnabled] = useState<boolean>(false);
  const [seriesGames, setSeriesGames] = useState<SeriesGameRecord[]>([]);
  const [buildsInitialFilter, setBuildsInitialFilter] = useState<'all' | 'user' | undefined>(
    undefined
  );
  const [enemyScout, setEnemyScout] = useState<EnemyScoutProfile>(() => loadEnemyScout());
  const [enemyScoutModalOpen, setEnemyScoutModalOpen] = useState(false);
  const [broadcastCardOpen, setBroadcastCardOpen] = useState(false);
  const [postGameModalOpen, setPostGameModalOpen] = useState(false);
  const [savedDraftsModalOpen, setSavedDraftsModalOpen] = useState(false);
  const [savedDrafts, setSavedDrafts] = useState<SavedDraftEntry[]>(() => loadSavedDrafts());
  const myPoolHeroIds = useMemo(
    () =>
      new Set(
        Object.entries(playerProfile.heroPool)
          .filter(([, entry]) => entry.tag !== 'avoid')
          .map(([heroId]) => heroId)
      ),
    [playerProfile.heroPool]
  );
  const [pickCompareState, setPickCompareState] = useState<{
    open: boolean;
    heroAId: string | null;
    heroBId: string | null;
  }>({ open: false, heroAId: null, heroBId: null });
  const aiRequestIdRef = useRef(0);
  const [sharedSimState, setSharedSimState] =
    useState<InitialStrategySimState | null>(null);
  const [mapVariant, setMapVariant] = useState<MapVariantId>(() => {
    if (typeof window === 'undefined') return 'healing_turtle';
    try {
      const savedMap = window.localStorage.getItem('draftsense_s42_map_v1') as MapVariantId | null;
      if (
        savedMap === 'healing_turtle' ||
        savedMap === 'golden_turret' ||
        savedMap === 'revealing_wisps' ||
        savedMap === 'flying_cloud'
      ) {
        return savedMap;
      }
    } catch {
      // ignore storage errors
    }
    return 'healing_turtle';
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('draftsense_s42_map_v1', mapVariant);
    } catch {
      // ignore storage errors
    }
  }, [mapVariant]);
  const [headerShareCopied, setHeaderShareCopied] = useState(false);

  // 1-Click Undo Stack for fast on-site / live lobby drafting (Ctrl+Z supported — restores exact turn!)
  type DraftHistoryEntry = {
    blueSlots: DraftSlot[];
    redSlots: DraftSlot[];
    blueBans: (string | null)[];
    redBans: (string | null)[];
    activeTarget: ActiveTarget;
    soloTarget: ActiveTarget;
  };
  const [draftHistory, setDraftHistory] = useState<DraftHistoryEntry[]>([]);

  // Completely independent workspaces for 5v5 Draft Arena vs Solo-Q Copilot
  // so 5v5 scrims/tournaments and Solo-Q lobbies NEVER overwrite each other!
  type DraftWorkspaceSnapshot = {
    blueBans: (string | null)[];
    redBans: (string | null)[];
    blueSlots: DraftSlot[];
    redSlots: DraftSlot[];
    activeTarget: ActiveTarget;
    soloTarget: ActiveTarget;
    activePresetLabel: string | null;
    history: DraftHistoryEntry[];
  };
  const createEmptyWorkspace = (forContext: 'arena' | 'soloq'): DraftWorkspaceSnapshot => {
    const bSlots = createInitialSlots();
    const rSlots = createInitialSlots();
    return {
      blueBans: createInitialBans(),
      redBans: createInitialBans(),
      blueSlots: bSlots,
      redSlots: rSlots,
      activeTarget: { type: 'ban', side: 'blue', index: 0 },
      soloTarget:
        forContext === 'soloq'
          ? findNextSoloTarget('blue', 3, bSlots, rSlots)
          : { type: 'pick', side: 'blue', index: 0 },
      activePresetLabel: null,
      history: [],
    };
  };
  const workspaceStoreRef = useRef<Record<'arena' | 'soloq', DraftWorkspaceSnapshot>>({
    arena: createEmptyWorkspace('arena'),
    soloq: createEmptyWorkspace('soloq'),
  });

  const switchDraftContext = (
    nextContext: 'arena' | 'soloq'
  ): { blueSlots: DraftSlot[]; redSlots: DraftSlot[] } => {
    if (nextContext === draftContext) {
      return { blueSlots, redSlots };
    }
    // 1. Save outgoing workspace snapshot
    workspaceStoreRef.current[draftContext] = {
      blueBans: [...blueBans],
      redBans: [...redBans],
      blueSlots: blueSlots.map((s) => ({ ...s })),
      redSlots: redSlots.map((s) => ({ ...s })),
      activeTarget: activeTarget ? { ...activeTarget } : null,
      soloTarget: soloTarget ? { ...soloTarget } : null,
      activePresetLabel,
      history: draftHistory,
    };
    // 2. Restore incoming workspace snapshot
    const incoming = workspaceStoreRef.current[nextContext];
    aiRequestIdRef.current += 1;
    setDraftContext(nextContext);
    setBlueBans([...incoming.blueBans]);
    setRedBans([...incoming.redBans]);
    setBlueSlots(incoming.blueSlots.map((s) => ({ ...s })));
    setRedSlots(incoming.redSlots.map((s) => ({ ...s })));
    setActiveTarget(incoming.activeTarget ? { ...incoming.activeTarget } : null);
    setSoloTarget(incoming.soloTarget ? { ...incoming.soloTarget } : null);
    setActivePresetLabel(incoming.activePresetLabel);
    setDraftHistory(incoming.history);
    setManualLaneOverrideTurnKey(null);
    setAiDraftPrediction(null);
    setAiDraftNotice(null);
    setAiDraftLoading(false);
    setDeepCoach(null);
    setDeepCoachNotice(null);
    return { blueSlots: incoming.blueSlots, redSlots: incoming.redSlots };
  };

  const pushDraftHistory = () => {
    setDraftHistory((prev) => [
      ...prev.slice(-19),
      {
        blueSlots: blueSlots.map((s) => ({ ...s })),
        redSlots: redSlots.map((s) => ({ ...s })),
        blueBans: [...blueBans],
        redBans: [...redBans],
        activeTarget: activeTarget ? { ...activeTarget } : null,
        soloTarget: soloTarget ? { ...soloTarget } : null,
      },
    ]);
  };

  const handleUndoDraft = () => {
    if (draftHistory.length === 0) return;
    const last = draftHistory[draftHistory.length - 1];
    aiRequestIdRef.current += 1;
    setDraftHistory((prev) => prev.slice(0, -1));
    setBlueSlots(last.blueSlots);
    setRedSlots(last.redSlots);
    setBlueBans(last.blueBans);
    setRedBans(last.redBans);
    setActiveTarget(last.activeTarget);
    setSoloTarget(last.soloTarget);
    setManualLaneOverrideTurnKey(null);
    setDeepCoach(null);
    setDeepCoachNotice(null);
    setAiDraftStale(true);
    setAiDraftLoading(false);
    setLastActionNotice('↩ Undid last step');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const t = e.target as HTMLElement | null;
        if (
          t &&
          (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
        ) {
          return;
        }
        if (draftHistory.length > 0) {
          e.preventDefault();
          handleUndoDraft();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftHistory]);

  const WORKSPACE_STORAGE_KEY = 'draftsense_workspaces_v1';

  useEffect(() => {
    let mounted = true;
    loadMetaDataset()
      .then((data) => {
        if (!mounted) return;
        let hydratedFromShare = false;
        // Hydrate full Draft + Strategy Playbook state from ?p=... share link if present
        if (typeof window !== 'undefined') {
          const shareParam = new URLSearchParams(window.location.search).get('p');
          if (shareParam) {
            const loadedMap = new Map(data.heroes.map((h) => [h.id, h]));
            const decoded = decodePlaybookShareParam(shareParam, loadedMap);
            if (decoded) {
              hydratedFromShare = true;
              setAppMode(decoded.appMode);
              setDraftContext(decoded.appMode === 'soloq' ? 'soloq' : 'arena');
              setBracket(decoded.bracket);
              setBanMode(decoded.banMode);
              setBlueSlots(decoded.blueSlots);
              setRedSlots(decoded.redSlots);
              setBlueBans(decoded.blueBans);
              setRedBans(decoded.redBans);
              setMySide(decoded.mySide);
              setMyPickOrder(decoded.myPickOrder);
              setMyLane(decoded.myLane);
              setActiveTarget(null);
              setActivePresetLabel('Shared Playbook');
              if (decoded.sim) {
                setSharedSimState(decoded.sim);
                if (decoded.sim.mapVariant) {
                  setMapVariant(decoded.sim.mapVariant);
                }
              }
            }
          }
          // Otherwise restore persisted 5v5 & Solo-Q workspaces so F5 refresh never wipes active drafts!
          if (!hydratedFromShare) {
            try {
              const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
              if (raw) {
                const saved = JSON.parse(raw) as {
                  draftContext?: 'arena' | 'soloq';
                  mySide?: TeamSide;
                  myPickOrder?: PickOrder;
                  myLane?: Lane | 'ALL';
                  workspaces?: Partial<Record<'arena' | 'soloq', DraftWorkspaceSnapshot>>;
                };
                const ctx: 'arena' | 'soloq' = saved.draftContext === 'soloq' ? 'soloq' : 'arena';
                if (saved.workspaces?.arena) workspaceStoreRef.current.arena = saved.workspaces.arena;
                if (saved.workspaces?.soloq) workspaceStoreRef.current.soloq = saved.workspaces.soloq;
                const activeWs = workspaceStoreRef.current[ctx];
                if (activeWs && Array.isArray(activeWs.blueSlots) && activeWs.blueSlots.length === 5) {
                  setDraftContext(ctx);
                  setBlueSlots(activeWs.blueSlots);
                  setRedSlots(activeWs.redSlots);
                  setBlueBans(activeWs.blueBans);
                  setRedBans(activeWs.redBans);
                  setActiveTarget(activeWs.activeTarget ?? null);
                  setSoloTarget(activeWs.soloTarget ?? null);
                  setActivePresetLabel(activeWs.activePresetLabel ?? null);
                }
                if (saved.mySide === 'blue' || saved.mySide === 'red') setMySide(saved.mySide);
                if (saved.myPickOrder && saved.myPickOrder >= 1 && saved.myPickOrder <= 5) {
                  setMyPickOrder(saved.myPickOrder);
                }
                if (saved.myLane) setMyLane(saved.myLane);
              }
            } catch {
              // Ignore corrupt localStorage
            }
          }
        }
        setDataset(data);
      })
      .catch((err) => {
        if (mounted) {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to load meta data.'
          );
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const heroes: Hero[] = useMemo(() => dataset?.heroes ?? [], [dataset]);
  const heroMap = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);

  const draftSequence = useMemo(
    () => getDraftSequence(banMode, sequenceMode),
    [banMode, sequenceMode]
  );
  const activeBanCountPerSide = banMode / 2;

  const isStepFilled = (
    step: { type: 'ban' | 'pick'; side: TeamSide; index: number },
    bBans = blueBans,
    rBans = redBans,
    bSlots = blueSlots,
    rSlots = redSlots
  ): boolean => {
    if (step.type === 'ban') {
      return Boolean(step.side === 'blue' ? bBans[step.index] : rBans[step.index]);
    }
    return Boolean(
      step.side === 'blue' ? bSlots[step.index]?.heroId : rSlots[step.index]?.heroId
    );
  };

  const completedSteps = useMemo(
    () => draftSequence.filter((step) => isStepFilled(step)).length,
    [draftSequence, blueBans, redBans, blueSlots, redSlots]
  );

  const nextStep = useMemo(
    () => draftSequence.find((step) => !isStepFilled(step)) ?? null,
    [draftSequence, blueBans, redBans, blueSlots, redSlots]
  );

  // Preview the step immediately FOLLOWING the active turn so coaches can prep 1 step ahead!
  const followingStep = useMemo(() => {
    if (!activeTarget) return null;
    const curIdx = draftSequence.findIndex(
      (step) =>
        step.type === activeTarget.type &&
        step.side === activeTarget.side &&
        step.index === activeTarget.index
    );
    if (curIdx === -1) return null;
    for (let i = curIdx + 1; i < draftSequence.length; i++) {
      if (!isStepFilled(draftSequence[i])) return draftSequence[i];
    }
    for (let i = 0; i < curIdx; i++) {
      if (!isStepFilled(draftSequence[i])) return draftSequence[i];
    }
    return null;
  }, [activeTarget, draftSequence, blueBans, redBans, blueSlots, redSlots]);

  const pickedHeroIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of blueSlots) if (s.heroId) set.add(s.heroId);
    for (const s of redSlots) if (s.heroId) set.add(s.heroId);
    return set;
  }, [blueSlots, redSlots]);

  const globalBannedHeroIds = useMemo(() => {
    const set = new Set<string>();
    if (seriesFormat === 'single' || !globalBanEnabled) return set;
    for (const g of seriesGames) {
      for (const id of g.blueHeroIds) set.add(id);
      for (const id of g.redHeroIds) set.add(id);
    }
    return set;
  }, [seriesFormat, globalBanEnabled, seriesGames]);

  const seriesAdaptations = useMemo(
    () =>
      seriesFormat === 'single'
        ? []
        : seriesGames
            .map((g) => g.adaptation)
            .filter((a): a is SeriesGameAdaptation => Boolean(a)),
    [seriesFormat, seriesGames]
  );

  const seriesRespectBanIds = useMemo(() => {
    const set = new Set<string>();
    for (const ad of seriesAdaptations.slice(-2)) {
      for (const id of ad.mustBanNextGameHeroIds) set.add(id);
    }
    return set;
  }, [seriesAdaptations]);

  const bannedHeroIds = useMemo(() => {
    const set = new Set<string>(globalBannedHeroIds);
    for (const id of blueBans.slice(0, activeBanCountPerSide)) if (id) set.add(id);
    for (const id of redBans.slice(0, activeBanCountPerSide)) if (id) set.add(id);
    return set;
  }, [blueBans, redBans, activeBanCountPerSide, globalBannedHeroIds]);

  // Deterministic Predictive Win-Rate Engine + MPL Tournament Pro Draft War Room + Season 42 Map Edge
  const teamMapEdge = useMemo(() => {
    const blueHeroes = blueSlots
      .map((s) => (s.heroId ? heroMap.get(s.heroId) : undefined))
      .filter((h): h is Hero => Boolean(h));
    const redHeroes = redSlots
      .map((s) => (s.heroId ? heroMap.get(s.heroId) : undefined))
      .filter((h): h is Hero => Boolean(h));
    return computeTeamMapEdge(blueHeroes, redHeroes, mapVariant);
  }, [blueSlots, redSlots, heroMap, mapVariant]);

  const analysis = useMemo(
    () =>
      calculateDraftAnalysis(blueSlots, redSlots, heroes, bracket, {
        userSide: mySide,
        blueBans: blueBans.slice(0, activeBanCountPerSide),
        redBans: redBans.slice(0, activeBanCountPerSide),
        activeTarget,
        teamRoster,
        selectedCompMode: desiredComp,
        mapVariant,
      }),
    [
      blueSlots,
      redSlots,
      heroes,
      bracket,
      mySide,
      blueBans,
      redBans,
      activeBanCountPerSide,
      activeTarget,
      teamRoster,
      desiredComp,
      mapVariant,
    ]
  );

  // "Why They Are Winning" Tactical Breakdown Engine
  const tacticalReport = useMemo(
    () => generateTacticalReport(blueSlots, redSlots, heroes, analysis, bracket),
    [blueSlots, redSlots, heroes, analysis, bracket]
  );

  const activeLane: Lane | null = useMemo(() => {
    if (!activeTarget || activeTarget.type !== 'pick') return null;
    const list = activeTarget.side === 'blue' ? blueSlots : redSlots;
    return list[activeTarget.index]?.lane ?? null;
  }, [activeTarget, blueSlots, redSlots]);

  // Live 0:00 -> 18:00 Moonton Win-Probability Power-Spike Curve
  const powerCurve = useMemo(
    () =>
      computeMatchPowerCurve(
        blueSlots,
        redSlots,
        heroes,
        analysis.blueWinProb
      ),
    [blueSlots, redSlots, heroes, analysis.blueWinProb]
  );

  // Smart Top 5 Recommended Picks (Pick-Order + Live Empirical GMS + Personal Hero Pool Aware)
  const recommendations = useMemo(() => {
    if (!activeTarget || activeTarget.type !== 'pick' || !activeLane) return [];
    return getTopRecommendations(
      activeTarget.side,
      activeTarget.index,
      activeLane,
      blueSlots,
      redSlots,
      bannedHeroIds,
      heroes,
      bracket,
      5,
      playerProfile,
      activeTarget.side === mySide ? teamRoster : null,
      activeTarget.side === mySide ? desiredComp : 'auto',
      mapVariant
    );
  }, [
    activeTarget,
    activeLane,
    blueSlots,
    redSlots,
    bannedHeroIds,
    heroes,
    bracket,
    playerProfile,
    mySide,
    teamRoster,
    desiredComp,
    mapVariant,
  ]);

  // Smart Priority Bans (Live GMS Ban/WR + Protects Locked Allies & Personal Mains + Enemy Ban-Tell Denial + Blue FP Open Logic)
  const smartBanResult = useMemo(() => {
    if (!activeTarget || activeTarget.type !== 'ban') {
      return { bans: [], blueFirstPickTip: null as string | null };
    }
    const oppBanList = (activeTarget.side === 'blue' ? redBans : blueBans)
      .slice(0, activeBanCountPerSide)
      .filter((x): x is string => Boolean(x));
    const oppSlots = activeTarget.side === 'blue' ? redSlots : blueSlots;
    const oppFilledLanes = new Set<Lane>(
      oppSlots.filter((s) => Boolean(s.heroId)).map((s) => s.lane)
    );
    const oppOpenLanes = LANES.filter((l) => !oppFilledLanes.has(l));
    const takenForTell = new Set<string>(bannedHeroIds);
    for (const s of blueSlots) if (s.heroId) takenForTell.add(s.heroId);
    for (const s of redSlots) if (s.heroId) takenForTell.add(s.heroId);
    const tellIntel = inferEnemyBanTells({
      enemyBanIds: oppBanList,
      takenIds: takenForTell,
      openEnemyLanes: oppOpenLanes,
      heroes,
      bracket,
      turnType: 'ban',
    });

    const scoutMap =
      activeTarget.side === mySide ? getScoutedHeroLaneMap(enemyScout) : undefined;

    return getSmartBanRecommendations({
      banningSide: activeTarget.side,
      bannedIds: bannedHeroIds,
      blueSlots,
      redSlots,
      heroes,
      bracket,
      playerProfile,
      telegraphedEnemyTargets: tellIntel.telegraphedTargets,
      scoutedHeroLanes: scoutMap,
      scoutSquadName: enemyScout.squadName,
      seriesRespectBanIds: activeTarget.side === mySide ? seriesRespectBanIds : undefined,
      mapVariant,
      limit: 5,
    });
  }, [activeTarget, bannedHeroIds, blueBans, redBans, activeBanCountPerSide, blueSlots, redSlots, heroes, bracket, playerProfile, mySide, enemyScout, seriesRespectBanIds, mapVariant]);

  const banRecommendations = useMemo(
    () => smartBanResult.bans.map((b) => b.hero),
    [smartBanResult]
  );

  const invalidateDeepCoach = () => {
    setDeepCoach(null);
    setDeepCoachNotice(null);
    setAiDraftStale(true);
  };

  const handleChangeSlotLane = (
    side: TeamSide,
    index: number,
    newLane: Lane | 'AUTO'
  ) => {
    const targetSlots = side === 'blue' ? blueSlots : redSlots;
    const oppSlots = side === 'blue' ? redSlots : blueSlots;

    if (newLane === 'AUTO') {
      const marked = targetSlots.map((slot, i) =>
        i === index ? { ...slot, laneAuto: true } : slot
      );
      const resolved = resolveAutoSlotLanes(marked, heroMap, oppSlots, bracket);
      if (side === 'blue') setBlueSlots(resolved);
      else setRedSlots(resolved);
      if (side === mySide) {
        setManualLaneOverrideTurnKey(null);
      }
      invalidateDeepCoach();
      return;
    }

    const currentLane = targetSlots[index]?.lane;
    const existingIdx = targetSlots.findIndex((s, i) => i !== index && s.lane === newLane);
    const swappedSlots = targetSlots.map((slot, i) => {
      if (i === index) return { ...slot, lane: newLane, laneAuto: false };
      if (i === existingIdx && currentLane) return { ...slot, lane: currentLane };
      return slot;
    });
    // Re-run AI auto-lane solver for all remaining laneAuto slots so manual changes never scramble AI teammates/enemies!
    const nextSlots = resolveAutoSlotLanes(swappedSlots, heroMap, oppSlots, bracket);

    if (side === 'blue') setBlueSlots(nextSlots);
    else setRedSlots(nextSlots);

    // Respect manual lane selection from TeamPanel dropdown on YOUR active empty pick slot
    if (
      side === mySide &&
      activeTarget?.type === 'pick' &&
      activeTarget.side === mySide &&
      activeTarget.index === index
    ) {
      setManualLaneOverrideTurnKey(`pick-${side}-${index}`);
    }

    // Keep Solo-Q `myLane` strictly synchronized whenever the player's own slot lane changes (directly or via swap)!
    if (side === mySide && myLane !== 'ALL') {
      const updatedMyLane = nextSlots[myPickOrder - 1]?.lane;
      if (updatedMyLane && updatedMyLane !== myLane) {
        setMyLane(updatedMyLane);
      }
    }
    invalidateDeepCoach();
  };

  const handleAutoSolveEnemyLanes = () => {
    const enemySide: TeamSide = mySide === 'blue' ? 'red' : 'blue';
    const targetSlots = enemySide === 'blue' ? blueSlots : redSlots;
    const oppSlots = enemySide === 'blue' ? redSlots : blueSlots;
    const marked = targetSlots.map((s) => ({ ...s, laneAuto: true }));
    const resolved = resolveAutoSlotLanes(marked, heroMap, oppSlots, bracket);
    if (enemySide === 'blue') setBlueSlots(resolved);
    else setRedSlots(resolved);
    invalidateDeepCoach();
  };

  const handleAutoSolveAllyLanes = () => {
    const targetSlots = mySide === 'blue' ? blueSlots : redSlots;
    const oppSlots = mySide === 'blue' ? redSlots : blueSlots;
    const myIdx = myPickOrder - 1;
    // Auto-solve all teammate lanes while keeping YOUR chosen lane strictly locked (unless Flex ALL)
    const marked = targetSlots.map((s, i) => ({
      ...s,
      laneAuto: i === myIdx && myLane !== 'ALL' ? false : true,
    }));
    const resolved = resolveAutoSlotLanes(marked, heroMap, oppSlots, bracket);
    if (mySide === 'blue') setBlueSlots(resolved);
    else setRedSlots(resolved);
    invalidateDeepCoach();
  };

  const handleSelectHero = (heroId: string, preferredLane?: Lane) => {
    if (!activeTarget) return;
    if (pickedHeroIds.has(heroId) || bannedHeroIds.has(heroId)) return;
    pushDraftHistory();

    let nextBlueBans = blueBans;
    let nextRedBans = redBans;
    let nextBlueSlots = blueSlots;
    let nextRedSlots = redSlots;

    if (activeTarget.type === 'ban') {
      if (activeTarget.side === 'blue') {
        nextBlueBans = blueBans.map((id, i) => (i === activeTarget.index ? heroId : id));
        setBlueBans(nextBlueBans);
      } else {
        nextRedBans = redBans.map((id, i) => (i === activeTarget.index ? heroId : id));
        setRedBans(nextRedBans);
      }
    } else {
      const isEnemyPick = activeTarget.side !== mySide;
      const applyPickWithPreferredLane = (slots: DraftSlot[]) => {
        let adjusted = slots;
        if (!isEnemyPick && preferredLane && slots[activeTarget.index]?.lane !== preferredLane) {
          const oldLane = slots[activeTarget.index]?.lane;
          const swapIdx = slots.findIndex(
            (s, i) => i !== activeTarget.index && !s.heroId && s.lane === preferredLane
          );
          if (swapIdx !== -1 && oldLane) {
            adjusted = slots.map((s, i) => {
              if (i === activeTarget.index) return { ...s, lane: preferredLane, laneAuto: false };
              if (i === swapIdx) return { ...s, lane: oldLane };
              return s;
            });
          }
        }
        return adjusted.map((slot, i) =>
          i === activeTarget.index
            ? { ...slot, heroId, laneAuto: isEnemyPick ? true : false }
            : slot
        );
      };

      if (activeTarget.side === 'blue') {
        const rawBlue = applyPickWithPreferredLane(blueSlots);
        nextBlueSlots = isEnemyPick
          ? resolveAutoSlotLanes(rawBlue, heroMap, redSlots, bracket)
          : rawBlue;
        setBlueSlots(nextBlueSlots);
      } else {
        const rawRed = applyPickWithPreferredLane(redSlots);
        nextRedSlots = isEnemyPick
          ? resolveAutoSlotLanes(rawRed, heroMap, blueSlots, bracket)
          : rawRed;
        setRedSlots(nextRedSlots);
      }
    }

    setActivePresetLabel(null);
    invalidateDeepCoach();

    const lockedHeroName = heroMap.get(heroId)?.name ?? heroId;
    const lockedByYou = activeTarget.side === mySide;
    const lockedActionLabel =
      activeTarget.type === 'ban'
        ? `${lockedByYou ? 'YOUR' : 'ENEMY'} ${activeTarget.side.toUpperCase()} B${activeTarget.index + 1}`
        : `${lockedByYou ? 'YOUR' : 'ENEMY'} ${activeTarget.side.toUpperCase()} S${activeTarget.index + 1}`;

    if (autoAdvance) {
      // Exact chronological advance through draftSequence (NEVER skips Tournament Phase-2 Bans!)
      const currentIdx = draftSequence.findIndex(
        (st) =>
          st.type === activeTarget.type &&
          st.side === activeTarget.side &&
          st.index === activeTarget.index
      );
      let upcoming = null;
      if (currentIdx !== -1) {
        for (let i = currentIdx + 1; i < draftSequence.length; i++) {
          if (!isStepFilled(draftSequence[i], nextBlueBans, nextRedBans, nextBlueSlots, nextRedSlots)) {
            upcoming = draftSequence[i];
            break;
          }
        }
        if (!upcoming) {
          for (let i = 0; i < currentIdx; i++) {
            if (!isStepFilled(draftSequence[i], nextBlueBans, nextRedBans, nextBlueSlots, nextRedSlots)) {
              upcoming = draftSequence[i];
              break;
            }
          }
        }
      } else {
        upcoming =
          draftSequence.find(
            (st) => !isStepFilled(st, nextBlueBans, nextRedBans, nextBlueSlots, nextRedSlots)
          ) ?? null;
      }

      setActiveTarget(
        upcoming
          ? { type: upcoming.type, side: upcoming.side, index: upcoming.index }
          : null
      );
      setLastActionNotice(
        upcoming
          ? `✓ ${lockedActionLabel}: ${lockedHeroName} → Now ${upcoming.side === mySide ? 'YOUR' : 'ENEMY'} ${upcoming.shortLabel}`
          : `✓ ${lockedActionLabel}: ${lockedHeroName} · Draft Complete!`
      );
    } else {
      setLastActionNotice(`✓ ${lockedActionLabel}: ${lockedHeroName}`);
    }
  };

  // Solo-Q hero assignment with smart pre-turn slot progression
  const handleSoloAssignHero = (heroId: string, overrideTarget?: ActiveTarget) => {
    const target = overrideTarget ?? soloTarget;
    if (!target) return;

    // Allow swapping player's own locked hero cleanly via recommendation button
    const isReplacingOwnSlot =
      target.type === 'pick' &&
      target.side === mySide &&
      target.index === myPickOrder - 1;
    const currentSlotHeroId =
      target.type === 'pick'
        ? (target.side === 'blue' ? blueSlots : redSlots)[target.index]?.heroId
        : null;

    if (bannedHeroIds.has(heroId)) return;
    if (pickedHeroIds.has(heroId) && !(isReplacingOwnSlot && currentSlotHeroId === heroId)) {
      return;
    }
    pushDraftHistory();

    let nextBlueSlots = blueSlots;
    let nextRedSlots = redSlots;

    if (target.type === 'ban') {
      if (target.side === 'blue') {
        setBlueBans((prev) => prev.map((id, i) => (i === target.index ? heroId : id)));
      } else {
        setRedBans((prev) => prev.map((id, i) => (i === target.index ? heroId : id)));
      }
    } else {
      const pickedHero = heroMap.get(heroId);
      const isEnemyAssign = target.side !== mySide;
      const myIdx = myPickOrder - 1;
      const applySlot = (prev: DraftSlot[], oppSlots: DraftSlot[]) => {
        let updated = prev.map((slot, i) => {
          if (i === target.index) {
            return {
              ...slot,
              heroId,
              // Both Enemy slots AND Solo-Q Teammates default to AUTO lane prediction unless manually locked!
              // Player's own slot locks its lane cleanly so YOUR lane is never moved.
              laneAuto: isReplacingOwnSlot
                ? false
                : slot.laneAuto !== false,
            };
          }
          // Anchor player's own slot lane when myLane is explicitly chosen so teammate auto-solve works around YOU
          if (!isEnemyAssign && i === myIdx && myLane !== 'ALL') {
            return { ...slot, laneAuto: false };
          }
          return slot;
        });

        // If assigning player's own pick and myLane is ALL (Flex), sync slot lane to hero primary lane
        if (isReplacingOwnSlot && myLane === 'ALL' && pickedHero) {
          const desiredLane = pickedHero.lanes[0];
          const oldLane = updated[target.index].lane;
          const swapIdx = updated.findIndex(
            (s, i) => i !== target.index && s.lane === desiredLane
          );
          updated = updated.map((slot, i) => {
            if (i === target.index) return { ...slot, lane: desiredLane, laneAuto: false };
            if (i === swapIdx) return { ...slot, lane: oldLane };
            return slot;
          });
        }

        // Auto-resolve unknown enemy OR Solo-Q teammate lanes live via 120-permutation situational solver!
        return resolveAutoSlotLanes(updated, heroMap, oppSlots, bracket);
      };

      if (target.side === 'blue') {
        nextBlueSlots = applySlot(blueSlots, redSlots);
        setBlueSlots(nextBlueSlots);
      } else {
        nextRedSlots = applySlot(redSlots, blueSlots);
        setRedSlots(nextRedSlots);
      }
    }

    setActivePresetLabel(null);
    invalidateDeepCoach();

    // Advance soloTarget smoothly to the next empty pre-turn slot
    if (!overrideTarget && target.type === 'pick') {
      setSoloTarget(
        findNextSoloTarget(mySide, myPickOrder, nextBlueSlots, nextRedSlots)
      );
    }
  };

  /**
   * Blazing-Fast On-Site Omnibox Commit Handler (supports single OR multi-hero batch entry
   * like "e hirara mino harith" or "b atlas freya masha", with automatic unknown-lane solving!).
   */
  const handleQuickCommit = (action: QuickInputAction, heroIds: string[]) => {
    if (heroIds.length === 0) return;
    pushDraftHistory();

    let bSlots = blueSlots.map((s) => ({ ...s }));
    let rSlots = redSlots.map((s) => ({ ...s }));
    const bBans = [...blueBans];
    const rBans = [...redBans];
    const used = new Set<string>([...pickedHeroIds, ...bannedHeroIds]);

    const enemySide: TeamSide = mySide === 'blue' ? 'red' : 'blue';
    const allySideTarget: TeamSide = mySide;

    let enemyTouched = false;
    let allySoloTouched = false;
    let lastArenaTarget = activeTarget;
    let lastSoloTarget = soloTarget;

    const advanceArenaStep = (
      fromStep: ActiveTarget,
      curBBans: (string | null)[],
      curRBans: (string | null)[],
      curBSlots: DraftSlot[],
      curRSlots: DraftSlot[]
    ): ActiveTarget => {
      const curIdx = fromStep
        ? draftSequence.findIndex(
            (st) =>
              st.type === fromStep.type &&
              st.side === fromStep.side &&
              st.index === fromStep.index
          )
        : -1;
      if (curIdx !== -1) {
        for (let i = curIdx + 1; i < draftSequence.length; i++) {
          if (!isStepFilled(draftSequence[i], curBBans, curRBans, curBSlots, curRSlots)) {
            const nxt = draftSequence[i];
            return { type: nxt.type, side: nxt.side, index: nxt.index };
          }
        }
      }
      const firstOpen = draftSequence.find(
        (st) => !isStepFilled(st, curBBans, curRBans, curBSlots, curRSlots)
      );
      return firstOpen
        ? { type: firstOpen.type, side: firstOpen.side, index: firstOpen.index }
        : null;
    };

    for (const heroId of heroIds) {
      if (used.has(heroId) && action !== 'me') continue;

      if (action === 'ban') {
        if (appMode === 'arena') {
          // Follow exact Custom / Tournament ban order (B1->R1->B2->R2... or R4->B4->R5->B5 in P2!)
          const banSteps = draftSequence.filter((st) => st.type === 'ban');
          const curBanIdx =
            lastArenaTarget?.type === 'ban'
              ? banSteps.findIndex(
                  (st) => st.side === lastArenaTarget!.side && st.index === lastArenaTarget!.index
                )
              : -1;
          let chosenBan = null;
          if (curBanIdx !== -1) {
            for (let i = curBanIdx; i < banSteps.length; i++) {
              if (!isStepFilled(banSteps[i], bBans, rBans, bSlots, rSlots)) {
                chosenBan = banSteps[i];
                break;
              }
            }
          }
          if (!chosenBan) {
            chosenBan = banSteps.find((st) => !isStepFilled(st, bBans, rBans, bSlots, rSlots)) ?? null;
          }
          if (chosenBan) {
            if (chosenBan.side === 'blue') bBans[chosenBan.index] = heroId;
            else rBans[chosenBan.index] = heroId;
            used.add(heroId);
            lastArenaTarget = advanceArenaStep(
              { type: chosenBan.type, side: chosenBan.side, index: chosenBan.index },
              bBans,
              rBans,
              bSlots,
              rSlots
            );
          }
        } else {
          // Solo-Q 10-Ban blind simultaneous: alternate Blue/Red ban slots cleanly
          let placed = false;
          for (let i = 0; i < activeBanCountPerSide && !placed; i++) {
            if (!bBans[i]) {
              bBans[i] = heroId;
              used.add(heroId);
              placed = true;
            } else if (!rBans[i]) {
              rBans[i] = heroId;
              used.add(heroId);
              placed = true;
            }
          }
        }
      } else if (action === 'me') {
        const myArr = mySide === 'blue' ? bSlots : rSlots;
        const myIdx = myPickOrder - 1;
        if (myArr[myIdx]) {
          myArr[myIdx] = { ...myArr[myIdx], heroId, laneAuto: false };
          used.add(heroId);
        }
      } else if (action === 'enemy') {
        const arr = enemySide === 'blue' ? bSlots : rSlots;
        const openIdx = arr.findIndex((s) => !s.heroId);
        if (openIdx !== -1) {
          arr[openIdx] = {
            ...arr[openIdx],
            heroId,
            laneAuto: true,
          };
          used.add(heroId);
          enemyTouched = true;
        }
      } else if (action === 'ally') {
        const arr = allySideTarget === 'blue' ? bSlots : rSlots;
        const openIdx = arr.findIndex(
          (s, i) => !s.heroId && !(appMode === 'soloq' && i === myPickOrder - 1)
        );
        if (openIdx !== -1) {
          arr[openIdx] = {
            ...arr[openIdx],
            heroId,
            laneAuto: appMode === 'soloq' ? arr[openIdx].laneAuto !== false : false,
          };
          used.add(heroId);
          if (appMode === 'soloq') allySoloTouched = true;
        }
      } else if (action === 'auto') {
        if (appMode === 'soloq') {
          // Solo-Q exact sequence fill (respects clicked ban slot OR 1-2-2-2-2-1 Snake Pick order!)
          const step =
            lastSoloTarget && !isStepFilled(lastSoloTarget, bBans, rBans, bSlots, rSlots)
              ? lastSoloTarget
              : findNextSoloTarget(mySide, myPickOrder, bSlots, rSlots);
          if (!step) continue;
          if (step.type === 'ban') {
            if (step.side === 'blue') bBans[step.index] = heroId;
            else rBans[step.index] = heroId;
            used.add(heroId);
            // Advance through remaining ban slots cleanly if user clicked a ban slot, else move to Snake Picks
            let nextBan: ActiveTarget = null;
            for (let i = 0; i < activeBanCountPerSide && !nextBan; i++) {
              if (!bBans[i]) nextBan = { type: 'ban', side: 'blue', index: i };
              else if (!rBans[i]) nextBan = { type: 'ban', side: 'red', index: i };
            }
            lastSoloTarget = nextBan ?? findNextSoloTarget(mySide, myPickOrder, bSlots, rSlots);
          } else {
            const isEnemyStep = step.side !== mySide;
            const isOwnStep = step.side === mySide && step.index === myPickOrder - 1;
            if (step.side === 'blue') {
              bSlots[step.index] = {
                ...bSlots[step.index],
                heroId,
                laneAuto: isOwnStep ? false : bSlots[step.index].laneAuto !== false,
              };
            } else {
              rSlots[step.index] = {
                ...rSlots[step.index],
                heroId,
                laneAuto: isOwnStep ? false : rSlots[step.index].laneAuto !== false,
              };
            }
            if (isEnemyStep) enemyTouched = true;
            else allySoloTouched = true;
            used.add(heroId);
            lastSoloTarget = findNextSoloTarget(mySide, myPickOrder, bSlots, rSlots);
          }
        } else {
          // 5v5 Arena Active-Turn chronological sequential fill (respects Tournament P2 Bans + enemy AI lanes!)
          const step =
            lastArenaTarget &&
            !isStepFilled(lastArenaTarget, bBans, rBans, bSlots, rSlots)
              ? lastArenaTarget
              : draftSequence.find((st) => !isStepFilled(st, bBans, rBans, bSlots, rSlots));
          if (!step) continue;
          if (step.type === 'ban') {
            if (step.side === 'blue') bBans[step.index] = heroId;
            else rBans[step.index] = heroId;
          } else {
            const isEnemyStep = step.side !== mySide;
            if (step.side === 'blue') {
              bSlots[step.index] = {
                ...bSlots[step.index],
                heroId,
                laneAuto: isEnemyStep ? true : false,
              };
            } else {
              rSlots[step.index] = {
                ...rSlots[step.index],
                heroId,
                laneAuto: isEnemyStep ? true : false,
              };
            }
            if (isEnemyStep) enemyTouched = true;
          }
          used.add(heroId);
          lastArenaTarget = advanceArenaStep(
            { type: step.type, side: step.side, index: step.index },
            bBans,
            rBans,
            bSlots,
            rSlots
          );
        }
      }
    }

    if (enemyTouched) {
      if (enemySide === 'blue') {
        bSlots = resolveAutoSlotLanes(bSlots, heroMap, rSlots, bracket);
      } else {
        rSlots = resolveAutoSlotLanes(rSlots, heroMap, bSlots, bracket);
      }
    }
    if (allySoloTouched && appMode === 'soloq') {
      const myIdx = myPickOrder - 1;
      if (allySideTarget === 'blue') {
        if (myLane !== 'ALL' && bSlots[myIdx]) bSlots[myIdx] = { ...bSlots[myIdx], laneAuto: false };
        bSlots = resolveAutoSlotLanes(bSlots, heroMap, rSlots, bracket);
      } else {
        if (myLane !== 'ALL' && rSlots[myIdx]) rSlots[myIdx] = { ...rSlots[myIdx], laneAuto: false };
        rSlots = resolveAutoSlotLanes(rSlots, heroMap, bSlots, bracket);
      }
    }

    setBlueSlots(bSlots);
    setRedSlots(rSlots);
    setBlueBans(bBans);
    setRedBans(rBans);
    if (appMode === 'arena') {
      const syncedTarget =
        lastArenaTarget && !isStepFilled(lastArenaTarget, bBans, rBans, bSlots, rSlots)
          ? lastArenaTarget
          : advanceArenaStep(lastArenaTarget, bBans, rBans, bSlots, rSlots);
      setActiveTarget(syncedTarget);
    }
    if (appMode === 'soloq') {
      setSoloTarget(
        action === 'auto'
          ? lastSoloTarget
          : findNextSoloTarget(mySide, myPickOrder, bSlots, rSlots)
      );
    }
    setActivePresetLabel(null);
    invalidateDeepCoach();
  };

  const activeTurnSlotKey = activeTarget
    ? `${activeTarget.type}-${activeTarget.side}-${activeTarget.index}`
    : null;

  // Auto-switch YOUR active empty pick slot to the #1 Best Lane (AI's fresh call first, else Lane-Win Formula!)
  // Automatically respects manual lane selection on the current turn and never touches already-locked lanes!
  const recommendedNextLane =
    (!aiDraftStale && aiDraftPrediction?.recommendedLaneNow.lane) ||
    analysis.proFramework?.biasedCoach.recommendedNextLane ||
    null;

  useEffect(() => {
    if (!autoSwitchLane || appMode !== 'arena' || !recommendedNextLane) return;
    if (!activeTarget || activeTarget.type !== 'pick' || activeTarget.side !== mySide) return;
    if (manualLaneOverrideTurnKey && manualLaneOverrideTurnKey === activeTurnSlotKey) return;

    const slots = mySide === 'blue' ? blueSlots : redSlots;
    const current = slots[activeTarget.index];
    if (!current || current.heroId) return;
    if (current.lane === recommendedNextLane) return;

    // Only swap with another EMPTY slot holding `recommendedNextLane` so locked lanes are never touched
    const swapIdx = slots.findIndex(
      (s, i) => i !== activeTarget.index && !s.heroId && s.lane === recommendedNextLane
    );
    if (swapIdx === -1) return;

    const oldLane = current.lane;
    const adjusted = slots.map((s, i) => {
      if (i === activeTarget.index) return { ...s, lane: recommendedNextLane, laneAuto: true };
      if (i === swapIdx) return { ...s, lane: oldLane };
      return s;
    });
    if (mySide === 'blue') setBlueSlots(adjusted);
    else setRedSlots(adjusted);
  }, [
    autoSwitchLane,
    appMode,
    activeTarget,
    activeTurnSlotKey,
    manualLaneOverrideTurnKey,
    mySide,
    recommendedNextLane,
    blueSlots,
    redSlots,
  ]);

  const handleChooseRecommendedLane = (lane: Lane) => {
    const slots = mySide === 'blue' ? blueSlots : redSlots;
    const targetIdx =
      activeTarget && activeTarget.type === 'pick' && activeTarget.side === mySide && !slots[activeTarget.index]?.heroId
        ? activeTarget.index
        : slots.findIndex((s) => !s.heroId);
    if (targetIdx === -1) return;
    setManualLaneOverrideTurnKey(`pick-${mySide}-${targetIdx}`);
    handleChangeSlotLane(mySide, targetIdx, lane);
    setActiveTarget({ type: 'pick', side: mySide, index: targetIdx });
  };

  const handleSelectSlot = (target: ActiveTarget) => {
    setActiveTarget(target);
    if (typeof window !== 'undefined' && window.innerWidth < 1024 && target) {
      const filled = isStepFilled(target);
      if (!filled) {
        setMobileTab('pool');
      }
    }
  };

  const handleClearPick = (side: TeamSide, index: number) => {
    pushDraftHistory();
    const isOwnLockedSoloSlot =
      draftContext === 'soloq' && side === mySide && index === myPickOrder - 1 && myLane !== 'ALL';
    const nextLaneAuto = isOwnLockedSoloSlot ? false : true;
    const targetSlots = side === 'blue' ? blueSlots : redSlots;
    const oppSlots = side === 'blue' ? redSlots : blueSlots;
    const cleared = targetSlots.map((s, i) =>
      i === index ? { ...s, heroId: null, laneAuto: nextLaneAuto } : s
    );
    const resolved = resolveAutoSlotLanes(cleared, heroMap, oppSlots, bracket);
    if (side === 'blue') setBlueSlots(resolved);
    else setRedSlots(resolved);
    setManualLaneOverrideTurnKey(null);
    setActiveTarget({ type: 'pick', side, index });
    setSoloTarget({ type: 'pick', side, index });
    setActivePresetLabel(null);
    invalidateDeepCoach();
  };

  const handleClearBan = (side: TeamSide, index: number) => {
    pushDraftHistory();
    if (side === 'blue') {
      setBlueBans((prev) => prev.map((id, i) => (i === index ? null : id)));
    } else {
      setRedBans((prev) => prev.map((id, i) => (i === index ? null : id)));
    }
    setActiveTarget({ type: 'ban', side, index });
    setSoloTarget({ type: 'ban', side, index });
    setActivePresetLabel(null);
    invalidateDeepCoach();
  };

  const handleQuickFill = () => {
    if (draftContext === 'soloq') {
      handleSimulateSoloLobby();
      return;
    }

    const preset = QUICK_FILL_PRESETS[presetCursor % QUICK_FILL_PRESETS.length];
    setPresetCursor((c) => (c + 1) % QUICK_FILL_PRESETS.length);

    setBlueBans(preset.blueBans.slice(0, 5));
    setRedBans(preset.redBans.slice(0, 5));
    setBlueSlots(
      preset.bluePicks.map((p, slotIndex) => ({
        slotIndex,
        lane: p.lane,
        heroId: p.heroId,
      }))
    );
    setRedSlots(
      preset.redPicks.map((p, slotIndex) => ({
        slotIndex,
        lane: p.lane,
        heroId: p.heroId,
      }))
    );
    setActiveTarget(null);
    setActivePresetLabel(preset.name);
    invalidateDeepCoach();
  };

  const handleSimulateSoloLobby = () => {
    if (heroes.length === 0) return;
    const effectiveLane: Lane = myLane === 'ALL' ? 'Gold' : myLane;
    const sim = buildSimulatedSoloQLobby({
      side: mySide,
      pickOrder: myPickOrder,
      myLane: effectiveLane,
      heroes,
      bracket,
    });
    setBlueBans(sim.blueBans);
    setRedBans(sim.redBans);
    setBlueSlots(sim.blueSlots);
    setRedSlots(sim.redSlots);
    setSoloTarget({ type: 'pick', side: mySide, index: myPickOrder - 1 });
    setActivePresetLabel(null);
    invalidateDeepCoach();
  };

  const handleChangeSoloConfig = (
    nextSide: TeamSide,
    nextOrder: PickOrder,
    nextLane: Lane | 'ALL'
  ) => {
    let nextBlue = blueSlots.map((s) => ({ ...s }));
    let nextRed = redSlots.map((s) => ({ ...s }));

    const prevIdx = myPickOrder - 1;
    const nextIdx = nextOrder - 1;
    const positionChanged = nextSide !== mySide || nextOrder !== myPickOrder;

    // 1. If the user switched pick position or side, release their OLD slot back to AI Auto-Lane!
    if (positionChanged) {
      if (mySide === 'blue') {
        nextBlue = nextBlue.map((slot, i) =>
          i === prevIdx ? { ...slot, laneAuto: true } : slot
        );
      } else {
        nextRed = nextRed.map((slot, i) =>
          i === prevIdx ? { ...slot, laneAuto: true } : slot
        );
      }
    }

    // 2. Apply the user's new lane preference on their NEW slot (locked lane OR Flex AUTO)
    const updateTargetTeam = (team: DraftSlot[]): DraftSlot[] => {
      if (nextLane === 'ALL') {
        return team.map((slot, i) =>
          i === nextIdx ? { ...slot, laneAuto: true } : slot
        );
      }
      const currentLane = team[nextIdx]?.lane;
      const existingIdx = team.findIndex((s, i) => i !== nextIdx && s.lane === nextLane);
      return team.map((slot, i) => {
        if (i === nextIdx) return { ...slot, lane: nextLane, laneAuto: false };
        if (i === existingIdx && currentLane) return { ...slot, lane: currentLane };
        return slot;
      });
    };

    if (nextSide === 'blue') {
      nextBlue = updateTargetTeam(nextBlue);
    } else {
      nextRed = updateTargetTeam(nextRed);
    }

    // 3. Re-solve AI auto-lanes on BOTH teams so teammate & enemy AI lane predictions never get lost!
    nextBlue = resolveAutoSlotLanes(nextBlue, heroMap, nextRed, bracket);
    nextRed = resolveAutoSlotLanes(nextRed, heroMap, nextBlue, bracket);

    setBlueSlots(nextBlue);
    setRedSlots(nextRed);
    setMySide(nextSide);
    setMyPickOrder(nextOrder);
    setMyLane(nextLane);
    setSoloTarget(findNextSoloTarget(nextSide, nextOrder, nextBlue, nextRed));
    invalidateDeepCoach();
  };

  const handleJumpToMyBuild = () => {
    const ownSlots = mySide === 'blue' ? blueSlots : redSlots;
    const hasOwnHero = Boolean(ownSlots[myPickOrder - 1]?.heroId);
    setBuildsInitialFilter(hasOwnHero ? 'user' : 'all');
    setAppMode('builds');
  };

  const handleLogSeriesGame = (winner: TeamSide, adaptation?: SeriesGameAdaptation) => {
    const blueHeroIds = blueSlots.map((s) => s.heroId).filter((x): x is string => Boolean(x));
    const redHeroIds = redSlots.map((s) => s.heroId).filter((x): x is string => Boolean(x));
    const record: SeriesGameRecord = {
      gameNumber: seriesGames.length + 1,
      winner,
      predictedWinner: analysis.favoredSide,
      blueWinProb: analysis.blueWinProb,
      blueHeroIds,
      redHeroIds,
      adaptation,
    };
    setSeriesGames((prev) => [...prev, record]);
    handleReset();
    setLastActionNotice(
      `✓ Logged Game ${record.gameNumber} (${winner.toUpperCase()} won)${
        adaptation ? ' with AI Screenshot Adaptation' : ''
      } — Ready for Game ${record.gameNumber + 1}${
        globalBanEnabled ? ` (${blueHeroIds.length + redHeroIds.length} heroes added to Global Ban)` : ''
      }!`
    );
  };

  const handleResetSeries = () => {
    setSeriesGames([]);
    handleReset();
  };

  // Global On-Site Keyboard Hotkeys: Ctrl+Z Undo & 1–5 Quick-Lock Top-5 Pick/Ban!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        profileModalOpen ||
        aiModalOpen ||
        teamRosterModalOpen ||
        enemyScoutModalOpen ||
        broadcastCardOpen ||
        postGameModalOpen ||
        pickCompareState.open
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (draftHistory.length > 0) {
          e.preventDefault();
          handleUndoDraft();
        }
        return;
      }
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        appMode === 'arena' &&
        arenaSubTab === 'draft' &&
        activeTarget &&
        e.key >= '1' &&
        e.key <= '5'
      ) {
        const idx = Number(e.key) - 1;
        // Match the exact Top-5 cards displayed in HeroPool (AI-fused order first when fresh!)
        const freshAiMatch =
          aiDraftPrediction &&
          !aiDraftStale &&
          aiDraftPrediction.turnType === activeTarget.type
            ? aiDraftPrediction.topActionRecommendations[idx]
            : null;
        if (freshAiMatch?.heroId && !pickedHeroIds.has(freshAiMatch.heroId) && !bannedHeroIds.has(freshAiMatch.heroId)) {
          e.preventDefault();
          const laneOverride =
            freshAiMatch.lane !== 'BAN' && activeTarget.type === 'pick'
              ? freshAiMatch.lane
              : undefined;
          handleSelectHero(freshAiMatch.heroId, laneOverride);
          return;
        }
        const heroId =
          activeTarget.type === 'ban'
            ? smartBanResult.bans[idx]?.hero.id
            : recommendations[idx]?.hero.id;
        if (heroId) {
          e.preventDefault();
          handleSelectHero(heroId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    profileModalOpen,
    aiModalOpen,
    teamRosterModalOpen,
    enemyScoutModalOpen,
    broadcastCardOpen,
    postGameModalOpen,
    pickCompareState.open,
    draftHistory.length,
    appMode,
    arenaSubTab,
    activeTarget,
    aiDraftPrediction,
    aiDraftStale,
    pickedHeroIds,
    bannedHeroIds,
    smartBanResult.bans,
    recommendations,
  ]);

  const handleSwapSides = () => {
    if (appMode === 'soloq') {
      const nextSide: TeamSide = mySide === 'blue' ? 'red' : 'blue';
      handleChangeSoloConfig(nextSide, myPickOrder, myLane);
      return;
    }
    setBlueSlots(redSlots);
    setRedSlots(blueSlots);
    setBlueBans(redBans);
    setRedBans(blueBans);
    setMySide((s) => (s === 'blue' ? 'red' : 'blue'));
    if (activeTarget) {
      setActiveTarget({
        ...activeTarget,
        side: activeTarget.side === 'blue' ? 'red' : 'blue',
      });
    }
    if (soloTarget) {
      setSoloTarget({
        ...soloTarget,
        side: soloTarget.side === 'blue' ? 'red' : 'blue',
      });
    }
    setManualLaneOverrideTurnKey(null);
    invalidateDeepCoach();
  };

  const handleReset = () => {
    aiRequestIdRef.current += 1;
    let freshBlue = createInitialSlots();
    let freshRed = createInitialSlots();
    // Preserve the user's chosen Solo-Q lane lock ONLY when resetting the Solo-Q workspace!
    if (draftContext === 'soloq' && myLane !== 'ALL') {
      const idx = myPickOrder - 1;
      const alignMyLane = (slots: DraftSlot[]): DraftSlot[] => {
        const curLane = slots[idx]?.lane;
        const swapIdx = slots.findIndex((s, i) => i !== idx && s.lane === myLane);
        return slots.map((s, i) => {
          if (i === idx) return { ...s, lane: myLane, laneAuto: false };
          if (i === swapIdx && curLane) return { ...s, lane: curLane };
          return s;
        });
      };
      if (mySide === 'blue') freshBlue = alignMyLane(freshBlue);
      else freshRed = alignMyLane(freshRed);
    }
    setBlueBans(createInitialBans());
    setRedBans(createInitialBans());
    setBlueSlots(freshBlue);
    setRedSlots(freshRed);
    setDraftHistory([]);
    setActiveTarget({ type: 'ban', side: 'blue', index: 0 });
    setSoloTarget(findNextSoloTarget(mySide, myPickOrder, freshBlue, freshRed));
    setManualLaneOverrideTurnKey(null);
    setAiDraftPrediction(null);
    setAiDraftNotice(null);
    setAiDraftLoading(false);
    setActivePresetLabel(null);
    setLastActionNotice(null);
    invalidateDeepCoach();
  };

  const handleBanModeChange = (mode: BanMode) => {
    setBanMode(mode);
    const maxPerSide = mode / 2;
    // Clear hidden excess ban slots cleanly so switching 10B -> 6B -> 10B can never collide with picked heroes
    setBlueBans((prev) => prev.map((id, i) => (i >= maxPerSide ? null : id)));
    setRedBans((prev) => prev.map((id, i) => (i >= maxPerSide ? null : id)));
    if (activeTarget?.type === 'ban' && activeTarget.index >= maxPerSide) {
      setActiveTarget({ type: 'pick', side: 'blue', index: 0 });
    }
    if (soloTarget?.type === 'ban' && soloTarget.index >= maxPerSide) {
      setSoloTarget(findNextSoloTarget(mySide, myPickOrder, blueSlots, redSlots));
    }
  };

  const handleRunAiDraftPrediction = async () => {
    if (heroes.length === 0) return;
    const reqId = ++aiRequestIdRef.current;
    setAiDraftLoading(true);
    setAiDraftNotice(null);
    try {
      const res = await generateAiLiveDraftPrediction({
        userSide: mySide,
        sequenceMode,
        banMode,
        activeTarget,
        activeLane,
        blueSlots,
        redSlots,
        blueBans,
        redBans,
        globalBannedIds: globalBannedHeroIds,
        heroes,
        bracket,
        analysis,
        recommendations,
        smartBans: smartBanResult.bans,
        teamRoster,
        seriesAdaptations,
      });
      // Ignore stale responses if the user already locked another pick while Gemini was responding
      if (reqId !== aiRequestIdRef.current) return;
      setAiDraftPrediction(res.data);
      setAiDraftNotice(res.notice ?? null);
      setAiDraftStale(false);
    } finally {
      if (reqId === aiRequestIdRef.current) {
        setAiDraftLoading(false);
      }
    }
  };

  // Auto-Refresh Gemini AI right after EVERY pick, ban, or explicit manual lane override (zero loop on Auto-Lane!)
  const manualLaneKey =
    manualLaneOverrideTurnKey && manualLaneOverrideTurnKey === activeTurnSlotKey
      ? `${manualLaneOverrideTurnKey}:${activeLane ?? ''}`
      : '';

  const aiTriggerFingerprint = useMemo(
    () =>
      [
        mySide,
        sequenceMode,
        banMode,
        desiredComp,
        activeTarget?.type ?? 'none',
        activeTarget?.side ?? 'none',
        activeTarget?.index ?? -1,
        manualLaneKey,
        blueSlots.map((s) => s.heroId ?? '').join(','),
        redSlots.map((s) => s.heroId ?? '').join(','),
        blueBans.slice(0, activeBanCountPerSide).join(','),
        redBans.slice(0, activeBanCountPerSide).join(','),
        [...globalBannedHeroIds].sort().join(','),
        String(seriesAdaptations.length),
      ].join('|'),
    [
      mySide,
      sequenceMode,
      banMode,
      desiredComp,
      activeTarget,
      manualLaneKey,
      blueSlots,
      redSlots,
      blueBans,
      redBans,
      activeBanCountPerSide,
      globalBannedHeroIds,
      seriesAdaptations.length,
    ]
  );

  useEffect(() => {
    if (!autoAiDraft || appMode !== 'arena' || arenaSubTab !== 'draft') return;
    if (heroes.length === 0) return;
    // Partner live AI across EVERY phase from Turn 1 (Ban #1 -> Picks -> Phase-2 Bans -> Draft Complete!)
    const shouldAutoRun = completedSteps > 0 || activeTarget !== null;
    if (!shouldAutoRun) return;
    const timer = window.setTimeout(() => {
      void handleRunAiDraftPrediction();
    }, 280);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAiDraft, appMode, arenaSubTab, heroes.length, aiTriggerFingerprint]);

  const handleGenerateDeepCoach = async () => {
    if (heroes.length === 0) return;
    setDeepCoachLoading(true);
    setDeepCoachNotice(null);
    try {
      const result = await generateDeepCoachBreakdown({
        blueSlots,
        redSlots,
        blueBans: blueBans.slice(0, activeBanCountPerSide),
        redBans: redBans.slice(0, activeBanCountPerSide),
        heroes,
        analysis,
        report: tacticalReport,
        bracket,
      });
      setDeepCoach(result.data);
      setDeepCoachNotice(result.fallbackNotice ?? null);
    } finally {
      setDeepCoachLoading(false);
    }
  };

  // Auto-persist 5v5 & Solo-Q workspaces to localStorage (MUST be declared before any early return!)
  useEffect(() => {
    if (!dataset || typeof window === 'undefined') return;
    workspaceStoreRef.current[draftContext] = {
      blueBans: [...blueBans],
      redBans: [...redBans],
      blueSlots: blueSlots.map((s) => ({ ...s })),
      redSlots: redSlots.map((s) => ({ ...s })),
      activeTarget: activeTarget ? { ...activeTarget } : null,
      soloTarget: soloTarget ? { ...soloTarget } : null,
      activePresetLabel,
      history: [],
    };
    try {
      window.localStorage.setItem(
        WORKSPACE_STORAGE_KEY,
        JSON.stringify({
          draftContext,
          mySide,
          myPickOrder,
          myLane,
          workspaces: {
            arena: { ...workspaceStoreRef.current.arena, history: [] },
            soloq: { ...workspaceStoreRef.current.soloq, history: [] },
          },
        })
      );
    } catch {
      // Ignore quota errors
    }
  }, [dataset, draftContext, blueSlots, redSlots, blueBans, redBans, activeTarget, soloTarget, activePresetLabel, mySide, myPickOrder, myLane]);

  if (loadError) {
    return (
      <div className="min-h-screen esports-grid-bg flex items-center justify-center p-6">
        <div className="hud-panel rounded-xl p-6 max-w-md text-center space-y-3 border border-[#FF2A5F]/40">
          <AlertCircle className="w-10 h-10 text-[#FF2A5F] mx-auto" />
          <h1 className="font-display text-xl font-bold text-white">
            Failed to Load Meta Telemetry
          </h1>
          <p className="text-xs text-slate-300">{loadError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!dataset) {
    return (
      <div className="min-h-screen esports-grid-bg flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="w-9 h-9 text-[#00E5FF] animate-spin" />
        <div className="font-display text-lg font-bold tracking-wider text-white">
          LOADING DRAFTSENSE MLBB TELEMETRY...
        </div>
      </div>
    );
  }

  const handleCopyShareLink = async (
    simOverride?: InitialStrategySimState
  ): Promise<boolean> => {
    const shareUrl = buildPlaybookShareUrl({
      appMode: simOverride ? 'strategy' : appMode,
      bracket,
      banMode,
      blueSlots,
      redSlots,
      blueBans,
      redBans,
      mySide,
      myPickOrder,
      myLane,
      sim: simOverride ?? sharedSimState ?? undefined,
    });

    if (typeof window !== 'undefined') {
      try {
        window.history.replaceState(null, '', shareUrl);
      } catch {
        // Ignore history restrictions in embedded previews
      }
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        return true;
      }
    } catch {
      // Fallback below
    }

    try {
      const input = document.createElement('textarea');
      input.value = shareUrl;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
      return true;
    } catch {
      return false;
    }
  };

  const handleApplyPredictedLanes = (
    side: TeamSide,
    assignments: { heroId: string; lane: Lane }[]
  ) => {
    const updater = (prev: DraftSlot[]): DraftSlot[] => {
      const assignedByHero = new Map(assignments.map((a) => [a.heroId, a.lane]));
      const usedLanes = new Set<Lane>();
      const next: DraftSlot[] = prev.map((s) => {
        if (s.heroId && assignedByHero.has(s.heroId)) {
          const pred = assignedByHero.get(s.heroId)!;
          if (!usedLanes.has(pred)) {
            usedLanes.add(pred);
            return { ...s, lane: pred };
          }
        }
        return { ...s };
      });
      const remainingLanes = LANES.filter((l) => !usedLanes.has(l));
      let remIdx = 0;
      return next.map((s) => {
        if (s.heroId && assignedByHero.has(s.heroId) && s.lane === assignedByHero.get(s.heroId)) {
          return s;
        }
        const lane = remainingLanes[remIdx++] ?? s.lane;
        return { ...s, lane };
      });
    };
    if (side === 'blue') setBlueSlots(updater);
    else setRedSlots(updater);
    invalidateDeepCoach();
  };

  const handleHeaderShare = async () => {
    const ok = await handleCopyShareLink();
    if (ok) {
      setHeaderShareCopied(true);
      window.setTimeout(() => setHeaderShareCopied(false), 2200);
    }
  };

  const hasAnyPicks = analysis.blueHeroCount + analysis.redHeroCount > 0;

  return (
    <div className="min-h-screen esports-grid-bg text-slate-100 flex flex-col">
      <Header
        appMode={appMode}
        onAppModeChange={(m) => {
          if (m === 'arena') {
            switchDraftContext('arena');
            setAppMode('arena');
            return;
          }
          if (m === 'soloq') {
            const restored = switchDraftContext('soloq');
            setAppMode('soloq');
            let bSlots = restored.blueSlots.map((s) => ({ ...s }));
            let rSlots = restored.redSlots.map((s) => ({ ...s }));
            const slotsForMySide = mySide === 'blue' ? bSlots : rSlots;
            const mySlot = slotsForMySide[myPickOrder - 1];
            if (myLane !== 'ALL' && mySlot && !mySlot.heroId && mySlot.lane !== myLane) {
              const curLane = mySlot.lane;
              const swapIdx = slotsForMySide.findIndex((s, i) => i !== myPickOrder - 1 && s.lane === myLane);
              const updated = slotsForMySide.map((s, i) => {
                if (i === myPickOrder - 1) return { ...s, lane: myLane, laneAuto: false };
                if (i === swapIdx && curLane) return { ...s, lane: curLane };
                return s;
              });
              if (mySide === 'blue') {
                bSlots = updated;
                setBlueSlots(bSlots);
              } else {
                rSlots = updated;
                setRedSlots(rSlots);
              }
            }
            setSoloTarget(findNextSoloTarget(mySide, myPickOrder, bSlots, rSlots));
            return;
          }
          if (m === 'builds') {
            if (draftContext === 'soloq') {
              const ownSlots = mySide === 'blue' ? blueSlots : redSlots;
              setBuildsInitialFilter(ownSlots[myPickOrder - 1]?.heroId ? 'user' : 'all');
            } else {
              setBuildsInitialFilter('all');
            }
          }
          setAppMode(m);
        }}
        bracket={bracket}
        onBracketChange={(b) => {
          setBracket(b);
          invalidateDeepCoach();
        }}
        onQuickFill={handleQuickFill}
        onSwapSides={handleSwapSides}
        onReset={handleReset}
        onShareDraft={handleHeaderShare}
        shareCopied={headerShareCopied}
        onOpenSavedDrafts={() => setSavedDraftsModalOpen(true)}
        savedDraftCount={savedDrafts.length}
        onOpenProfile={() => setProfileModalOpen(true)}
        poolCount={
          Object.values(playerProfile.heroPool).filter((e) => e.tag !== 'avoid').length
        }
        loggedMatchCount={playerProfile.matches.length}
        onOpenAISettings={() => setAiModalOpen(true)}
        hasGeminiKey={hasGeminiKey}
        lastUpdated={dataset.lastUpdated}
        patchVersion={dataset.patchVersion}
        heroCount={heroes.length}
        activePresetLabel={activePresetLabel}
      />

      {/* Mobile Compact Scoreboard & Tab Navigation (5v5 Arena Mode) */}
      {appMode === 'arena' && (
        <div className="lg:hidden sticky top-[61px] z-30 bg-[#0A0E17]/95 backdrop-blur-md border-b border-slate-800 px-3 py-2 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono-num font-bold">
            <span className="text-[#00E5FF]">{analysis.blueWinProb.toFixed(1)}%</span>
            <div className="flex-1 h-2 rounded-full bg-[#FF2A5F]/80 overflow-hidden">
              <div
                className="h-full bg-[#00E5FF] transition-all duration-300"
                style={{ width: `${analysis.blueWinProb}%` }}
              />
            </div>
            <span className="text-[#FF2A5F]">{analysis.redWinProb.toFixed(1)}%</span>
          </div>

          <div className="grid grid-cols-3 gap-1.5" role="tablist">
            {[
              { id: 'draft' as MobileTab, label: 'Draft Arena', icon: Users },
              { id: 'pool' as MobileTab, label: 'Hero Pool', icon: LayoutGrid },
              { id: 'analytics' as MobileTab, label: 'Analytics & Coach', icon: BrainCircuit },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = mobileTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMobileTab(tab.id)}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/50'
                      : 'bg-[#121826] text-slate-400 border-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <main
        key={appMode}
        className="flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-5 py-4 space-y-4 animate-fade-in-up"
      >
        {appMode === 'builds' ? (
          <Suspense
            fallback={
              <div className="hud-panel rounded-xl p-10 flex items-center justify-center gap-2 text-sm text-slate-300">
                <Loader2 className="w-5 h-5 text-[#00E5FF] animate-spin" />
                Loading Builds &amp; Laning Engine...
              </div>
            }
          >
            <BuildsAndLaningHub
              heroes={heroes}
              heroMap={heroMap}
              bracket={bracket}
              draftContext={draftContext}
              onSwitchDraftContext={(ctx) => {
                const restored = switchDraftContext(ctx);
                if (ctx === 'soloq') {
                  const ownSlots = mySide === 'blue' ? restored.blueSlots : restored.redSlots;
                  setBuildsInitialFilter(ownSlots[myPickOrder - 1]?.heroId ? 'user' : 'all');
                } else {
                  setBuildsInitialFilter('all');
                }
              }}
              blueSlots={blueSlots}
              redSlots={redSlots}
              bannedHeroIds={bannedHeroIds}
              enemyBanIds={(mySide === 'blue' ? redBans : blueBans)
                .slice(0, activeBanCountPerSide)
                .filter((x): x is string => Boolean(x))}
              userSide={mySide}
              userSlotIndex={draftContext === 'soloq' ? myPickOrder - 1 : null}
              initialBuildFilter={buildsInitialFilter}
              onQuickFill={handleQuickFill}
              onApplyPredictedLanes={handleApplyPredictedLanes}
              onChangeSlotLane={handleChangeSlotLane}
            />
          </Suspense>
        ) : appMode === 'strategy' ? (
          <Suspense
            fallback={
              <div className="hud-panel rounded-xl p-10 flex items-center justify-center gap-2 text-sm text-slate-300">
                <Loader2 className="w-5 h-5 text-[#00E5FF] animate-spin" />
                Loading Live Strategy Map Simulator...
              </div>
            }
          >
            <StrategyPlaybookHub
              heroMap={heroMap}
              draftContext={draftContext}
              onSwitchDraftContext={(ctx) => switchDraftContext(ctx)}
              blueSlots={blueSlots}
              redSlots={redSlots}
              allySide={mySide}
              userSlotIndex={draftContext === 'soloq' ? myPickOrder - 1 : null}
              blueWinProb={analysis.blueWinProb}
              powerCurve={powerCurve}
              initialSimState={sharedSimState}
              activeMapVariant={mapVariant}
              onChangeMapVariant={setMapVariant}
              disableShortcuts={profileModalOpen || aiModalOpen}
              onQuickFill={handleQuickFill}
              onCopyShareLink={handleCopyShareLink}
            />
          </Suspense>
        ) : appMode === 'soloq' ? (
          <>
            {/* Solo-Q Logical 2-Tab Sub-Switcher (keeps Live Picking separate from Long Analytics/AI Reports!) */}
            <div className="hud-panel rounded-xl px-3 py-2 border border-[#F5B700]/35 flex flex-wrap items-center justify-between gap-2.5">
              <div
                className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80 gap-0.5"
                role="tablist"
                aria-label="Solo-Q Workspace Views"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={soloSubTab === 'lobby'}
                  onClick={() => setSoloSubTab('lobby')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    soloSubTab === 'lobby'
                      ? 'bg-[#F5B700]/22 text-[#F5B700] border border-[#F5B700]/55'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  1. Live Solo-Q Lobby &amp; Best Picks
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={soloSubTab === 'analytics'}
                  onClick={() => setSoloSubTab('analytics')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    soloSubTab === 'analytics'
                      ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  <BrainCircuit className="w-3.5 h-3.5" />
                  <span>2. Matchup Analytics &amp; AI Coach</span>
                </button>
              </div>

              <div className="flex items-center gap-2 text-[11px] font-mono-num">
                <span className="text-[#00E5FF] font-bold">
                  Blue {analysis.blueWinProb.toFixed(1)}%
                </span>
                <span className="text-slate-600">vs</span>
                <span className="text-[#FF2A5F] font-bold">
                  Red {analysis.redWinProb.toFixed(1)}%
                </span>
              </div>
            </div>

            {/* Season 42 Annual Map Selector Bar (Synced with Solo-Q Picks, Win% & Strategy Map) */}
            <div className="hud-panel rounded-xl px-3 py-2 border border-slate-700/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mr-1">
                  S42 Map
                </span>
                {SEASON42_MAP_OPTIONS.map((m) => {
                  const active = mapVariant === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMapVariant(m.id)}
                      title={m.quickMechanic}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/55'
                          : 'bg-[#0A0E17] text-slate-400 border-slate-800 hover:text-white hover:border-slate-600'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: m.accent }}
                      />
                      <span>{m.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-slate-400 hidden sm:inline">
                  {SEASON42_MAP_OPTIONS.find((m) => m.id === mapVariant)?.quickMechanic}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-bold border ${
                    teamMapEdge.blueEdgePct > 0.25
                      ? 'bg-[#00E5FF]/12 text-[#00E5FF] border-[#00E5FF]/35'
                      : teamMapEdge.blueEdgePct < -0.25
                        ? 'bg-[#FF2A5F]/12 text-[#FF2A5F] border-[#FF2A5F]/35'
                        : 'bg-slate-800/80 text-slate-300 border-slate-700'
                  }`}
                >
                  {teamMapEdge.headline}
                </span>
              </div>
            </div>

            {soloSubTab === 'lobby' ? (
              <Suspense
                fallback={
                  <div className="hud-panel rounded-xl p-10 flex items-center justify-center gap-2 text-sm text-slate-300">
                    <Loader2 className="w-5 h-5 text-[#F5B700] animate-spin" />
                    Loading Solo-Q Ranked Copilot...
                  </div>
                }
              >
                <SoloQueueAssistant
                  heroes={heroes}
                  heroMap={heroMap}
                  bracket={bracket}
                  banMode={banMode}
                  onBanModeChange={handleBanModeChange}
                  blueSlots={blueSlots}
                  redSlots={redSlots}
                  blueBans={blueBans}
                  redBans={redBans}
                  analysis={analysis}
                  mySide={mySide}
                  myPickOrder={myPickOrder}
                  myLane={myLane}
                  soloTarget={soloTarget}
                  playerProfile={playerProfile}
                  mapVariant={mapVariant}
                  onChangeMapVariant={setMapVariant}
                  onChangeMySide={(side) =>
                    handleChangeSoloConfig(side, myPickOrder, myLane)
                  }
                  onChangeMyPickOrder={(order) =>
                    handleChangeSoloConfig(mySide, order, myLane)
                  }
                  onChangeMyLane={(lane) =>
                    handleChangeSoloConfig(mySide, myPickOrder, lane)
                  }
                  onQuickSetRedLastPick={() =>
                    handleChangeSoloConfig('red', 5, myLane)
                  }
                  onSelectSoloTarget={setSoloTarget}
                  onAssignHeroToTarget={handleSoloAssignHero}
                  onClearPick={handleClearPick}
                  onClearBan={handleClearBan}
                  onChangeSlotLane={handleChangeSlotLane}
                  onAutoSolveAllyLanes={handleAutoSolveAllyLanes}
                  onAutoSolveEnemyLanes={handleAutoSolveEnemyLanes}
                  onQuickCommit={handleQuickCommit}
                  canUndo={draftHistory.length > 0}
                  onUndo={handleUndoDraft}
                  onSimulateLobby={handleSimulateSoloLobby}
                  onResetLobby={handleReset}
                  onJumpToMyBuild={handleJumpToMyBuild}
                />
              </Suspense>
            ) : (
              /* Full Tactical & Win-Rate Analytics synced with Solo-Q Lobby */
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-5">
                  <CenterAnalytics
                    analysis={analysis}
                    report={tacticalReport}
                    powerCurve={powerCurve}
                  />
                </div>
                <div className="lg:col-span-7">
                  <TacticalReport
                    report={tacticalReport}
                    mapVariant={mapVariant}
                    deepCoach={deepCoach}
                    deepCoachLoading={deepCoachLoading}
                    deepCoachNotice={deepCoachNotice}
                    hasAnyPicks={hasAnyPicks}
                    hasGeminiKey={hasGeminiKey}
                    onGenerateDeepCoach={handleGenerateDeepCoach}
                    onOpenAISettings={() => setAiModalOpen(true)}
                  />
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Interactive On-Site Custom Lobby / Tournament Lobby Draft Turn & Shot-Clock Banner */}
            <DraftPhaseBanner
              activeTarget={activeTarget}
              nextStep={nextStep}
              followingStep={followingStep}
              draftSequence={draftSequence}
              banMode={banMode}
              onBanModeChange={handleBanModeChange}
              sequenceMode={sequenceMode}
              onChangeSequenceMode={(mode) => {
                setSequenceMode(mode);
                const effectiveBanMode: BanMode = mode === 'tournament' ? 10 : banMode;
                if (mode === 'tournament' && banMode !== 10) {
                  setBanMode(10);
                }
                const newSeq = getDraftSequence(effectiveBanMode, mode);
                const firstOpen = newSeq.find((st) => !isStepFilled(st));
                if (firstOpen) {
                  setActiveTarget({
                    type: firstOpen.type,
                    side: firstOpen.side,
                    index: firstOpen.index,
                  });
                }
              }}
              userSide={mySide}
              onChangeUserSide={setMySide}
              teamRosterHeroCount={teamRosterHeroCount}
              onOpenTeamRoster={() => setTeamRosterModalOpen(true)}
              enemyScoutHeroCount={countScoutedHeroes(enemyScout)}
              onOpenEnemyScout={() => setEnemyScoutModalOpen(true)}
              completedSteps={completedSteps}
              totalSteps={draftSequence.length}
              blueSlots={blueSlots}
              redSlots={redSlots}
              blueBans={blueBans}
              redBans={redBans}
              heroMap={heroMap}
              autoAdvance={autoAdvance}
              onToggleAutoAdvance={() => setAutoAdvance((v) => !v)}
              canUndo={draftHistory.length > 0}
              onUndo={handleUndoDraft}
              lastActionNotice={lastActionNotice}
              onSelectStep={handleSelectSlot}
            />

            {/* Season 42 Annual Map Selector Bar (Synced with 5v5 Picks, Bans, Win% & Strategy Map) */}
            <div className="hud-panel rounded-xl px-3 py-2 border border-slate-700/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mr-1">
                  S42 Map
                </span>
                {SEASON42_MAP_OPTIONS.map((m) => {
                  const active = mapVariant === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMapVariant(m.id)}
                      title={m.quickMechanic}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/55'
                          : 'bg-[#0A0E17] text-slate-400 border-slate-800 hover:text-white hover:border-slate-600'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: m.accent }}
                      />
                      <span>{m.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-slate-400 hidden xl:inline">
                  {SEASON42_MAP_OPTIONS.find((m) => m.id === mapVariant)?.quickMechanic}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-bold border ${
                    teamMapEdge.blueEdgePct > 0.25
                      ? 'bg-[#00E5FF]/12 text-[#00E5FF] border-[#00E5FF]/35'
                      : teamMapEdge.blueEdgePct < -0.25
                        ? 'bg-[#FF2A5F]/12 text-[#FF2A5F] border-[#FF2A5F]/35'
                        : 'bg-slate-800/80 text-slate-300 border-slate-700'
                  }`}
                >
                  {teamMapEdge.headline}
                </span>
              </div>
            </div>

            {/* Optional BO3 / BO5 Series Tracker + Optional Global Ban (Fearless Draft) + Draft Card & Build Handoff */}
            <SeriesTrackerBar
              seriesFormat={seriesFormat}
              onChangeSeriesFormat={setSeriesFormat}
              globalBanEnabled={globalBanEnabled}
              onToggleGlobalBan={() => setGlobalBanEnabled((v) => !v)}
              seriesGames={seriesGames}
              globalBannedHeroIds={globalBannedHeroIds}
              heroMap={heroMap}
              blueSlots={blueSlots}
              redSlots={redSlots}
              blueBans={blueBans.slice(0, activeBanCountPerSide)}
              redBans={redBans.slice(0, activeBanCountPerSide)}
              analysis={analysis}
              isDraftComplete={completedSteps >= draftSequence.length && !activeTarget}
              onLogGameResult={handleLogSeriesGame}
              onResetSeries={handleResetSeries}
              onJumpToBuilds={() => {
                setBuildsInitialFilter('all');
                setAppMode('builds');
              }}
              onOpenBroadcastCard={() => setBroadcastCardOpen(true)}
              onOpenPostGameScout={() => setPostGameModalOpen(true)}
            />

            {/* 5v5 Arena Logical 3-Tab Workspace Switcher + Always-Visible Live Comp Decider Strip */}
            {analysis.proFramework && (
              <div className="hud-panel rounded-xl px-3 py-2.5 border border-violet-500/35 flex flex-wrap items-center justify-between gap-2.5">
                {/* Arena 3-Tab Switcher: Keeps Live Picking, Comp Strategy, and Deep AI Breakdown cleanly organized! */}
                <div
                  className="inline-flex flex-wrap items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80 gap-0.5"
                  role="tablist"
                  aria-label="5v5 Arena Workspace Views"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={arenaSubTab === 'draft'}
                    onClick={() => setArenaSubTab('draft')}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                      arenaSubTab === 'draft'
                        ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    1. Live Draft Board
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={arenaSubTab === 'comp_studio'}
                    onClick={() => setArenaSubTab('comp_studio')}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                      arenaSubTab === 'comp_studio'
                        ? 'bg-violet-500/22 text-violet-200 border border-violet-400/55'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    2. Comp Decider &amp; Contributions
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={arenaSubTab === 'coach'}
                    onClick={() => setArenaSubTab('coach')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                      arenaSubTab === 'coach'
                        ? 'bg-[#F5B700]/22 text-[#F5B700] border border-[#F5B700]/55'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    <BrainCircuit className="w-3.5 h-3.5" />
                    <span>3. AI Coach &amp; Report</span>
                  </button>
                </div>

                {/* Live 4-Phase Draft Progress Pill */}
                <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono-num">
                  {(['ban1', 'pick1', 'ban2', 'pick2'] as const).map((phaseId) => {
                    const phaseSteps = draftSequence.filter((s) => s.phase === phaseId);
                    if (phaseSteps.length === 0) return null;
                    const doneCount = phaseSteps.filter((s) => isStepFilled(s)).length;
                    const isCurrent =
                      activeTarget !== null &&
                      phaseSteps.some(
                        (s) =>
                          s.type === activeTarget.type &&
                          s.side === activeTarget.side &&
                          s.index === activeTarget.index
                      );
                    const isDone = doneCount === phaseSteps.length;
                    const label =
                      phaseId === 'ban1'
                        ? 'Ban 1'
                        : phaseId === 'pick1'
                          ? 'Pick 1'
                          : phaseId === 'ban2'
                            ? 'Ban 2'
                            : 'Pick 2';
                    return (
                      <span
                        key={phaseId}
                        className={`px-2 py-0.5 rounded-md border font-bold transition-all ${
                          isCurrent
                            ? 'bg-[#00E5FF]/20 text-[#00E5FF] border-[#00E5FF]/60 animate-turn-spotlight'
                            : isDone
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                              : 'bg-[#0A0E17] text-slate-500 border-slate-800'
                        }`}
                      >
                        {label} {doneCount}/{phaseSteps.length}
                      </span>
                    );
                  })}
                </div>

                {/* Live Enemy Predicted Comp + 1-Click 5-Comp Decider Bar */}
                <div className="flex flex-wrap items-center gap-1.5 flex-1 justify-end">
                  <span className="px-2 py-1 rounded-md bg-[#FF2A5F]/14 border border-[#FF2A5F]/40 text-[10.5px] font-mono-num font-bold text-rose-200">
                    Enemy: {COMP5_SHORT[analysis.proFramework.enemyCompPrediction.predictedComp]}{' '}
                    {analysis.proFramework.enemyCompPrediction.confidencePct}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setDesiredComp('auto')}
                    className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                      desiredComp === 'auto'
                        ? 'bg-[#F5B700]/22 text-[#F5B700] border-[#F5B700]/55'
                        : 'bg-[#0A0E17] text-slate-400 border-slate-700 hover:text-white'
                    }`}
                  >
                    Auto ({COMP5_SHORT[analysis.proFramework.activeTargetComp]})
                  </button>
                  {analysis.proFramework.compOptions.map((opt) => {
                    const active = analysis.proFramework!.activeTargetComp === opt.compId;
                    return (
                      <button
                        key={`strip-comp-${opt.compId}`}
                        type="button"
                        onClick={() => setDesiredComp(opt.compId)}
                        title={`${opt.label} — Suitability ${opt.suitabilityPct}% · Counter vs Enemy ${opt.counterVsEnemyPct}%`}
                        className={`px-2 py-1 rounded-md text-[10px] font-mono-num font-bold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/55'
                            : 'bg-[#0A0E17] text-slate-300 border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        {COMP5_SHORT[opt.compId]} {opt.counterVsEnemyPct}%
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {arenaSubTab === 'draft' ? (
              <>
                {/* Blazing-Fast On-Site Draft Omnibox (Strictly Synced to Custom / Tournament Sequence + Undo) */}
                <QuickDraftOmnibox
                  mode="arena"
                  mySide={mySide}
                  sequenceTag={
                    sequenceMode === 'tournament'
                      ? `Tournament Lobby (${banMode}B 2-Phase)`
                      : `Custom Lobby (${banMode}B Snake)`
                  }
                  activeStepLabel={
                    activeTarget
                      ? `${activeTarget.side === mySide ? 'YOUR' : 'ENEMY'} ${activeTarget.side.toUpperCase()} ${
                          activeTarget.type === 'ban'
                            ? `BAN #${activeTarget.index + 1}`
                            : `PICK #${activeTarget.index + 1}${activeLane ? ` (${activeLane})` : ''}`
                        }`
                      : 'Draft Complete'
                  }
                  activeStepShort={
                    activeTarget
                      ? `${activeTarget.side === 'blue' ? 'B' : 'R'}-${activeTarget.type === 'ban' ? 'B' : 'S'}${activeTarget.index + 1}`
                      : null
                  }
                  activeStepType={activeTarget?.type ?? null}
                  activeStepIsYours={Boolean(activeTarget && activeTarget.side === mySide)}
                  heroes={heroes}
                  bracket={bracket}
                  unavailableIds={new Set([...pickedHeroIds, ...bannedHeroIds])}
                  canUndo={draftHistory.length > 0}
                  onUndo={handleUndoDraft}
                  onQuickCommit={handleQuickCommit}
                />

                {/* Desktop 3-Column Esports Draft Arena (Blue | Center Analytics | Red) */}
                <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)_300px] xl:grid-cols-[350px_minmax(0,1fr)_350px] gap-4 items-start">
                  <div className={mobileTab === 'draft' ? 'block' : 'hidden lg:block'}>
                    <TeamColumn
                      side="blue"
                      isUserSide={mySide === 'blue'}
                      slots={blueSlots}
                      bans={blueBans}
                      banMode={banMode}
                      heroMap={heroMap}
                      bracket={bracket}
                      activeTarget={activeTarget}
                      archetype={tacticalReport.blueArchetype}
                      warnings={analysis.blueWarnings}
                      damageMix={analysis.blueDamageMix}
                      winProb={analysis.blueWinProb}
                      enemyPositionForecasts={analysis.proFramework?.enemyPositionForecasts}
                      onSelectSlot={handleSelectSlot}
                      onClearPick={handleClearPick}
                      onClearBan={handleClearBan}
                      onChangeSlotLane={handleChangeSlotLane}
                    />
                  </div>

                  <div className={mobileTab === 'analytics' ? 'block' : 'hidden lg:block'}>
                    <CenterAnalytics
                      analysis={analysis}
                      report={tacticalReport}
                      powerCurve={powerCurve}
                    />
                  </div>

                  <div className={mobileTab === 'draft' ? 'block' : 'hidden lg:block'}>
                    <TeamColumn
                      side="red"
                      isUserSide={mySide === 'red'}
                      slots={redSlots}
                      bans={redBans}
                      banMode={banMode}
                      heroMap={heroMap}
                      bracket={bracket}
                      activeTarget={activeTarget}
                      archetype={tacticalReport.redArchetype}
                      warnings={analysis.redWarnings}
                      damageMix={analysis.redDamageMix}
                      winProb={analysis.redWinProb}
                      enemyPositionForecasts={analysis.proFramework?.enemyPositionForecasts}
                      onSelectSlot={handleSelectSlot}
                      onClearPick={handleClearPick}
                      onClearBan={handleClearBan}
                      onChangeSlotLane={handleChangeSlotLane}
                    />
                  </div>
                </div>

                {/* Searchable, Role-Filterable Hero Pool + Live Recommended Lane + AI My-Draft Predictor */}
                <div className={mobileTab === 'pool' ? 'block' : 'hidden lg:block'}>
                  <HeroPool
                    heroes={heroes}
                    bracket={bracket}
                    userSide={mySide}
                    mapVariant={mapVariant}
                    myPoolHeroIds={myPoolHeroIds}
                    activeTarget={activeTarget}
                    activeLane={activeLane}
                    pickedHeroIds={pickedHeroIds}
                    bannedHeroIds={bannedHeroIds}
                    recommendations={recommendations}
                    banRecommendations={banRecommendations}
                    smartBans={smartBanResult.bans}
                    blueFirstPickTip={smartBanResult.blueFirstPickTip}
                    laneTimingPlan={analysis.proFramework?.laneTimingPlan ?? []}
                    onSelectRecommendedLane={handleChooseRecommendedLane}
                    aiDraftPrediction={aiDraftPrediction}
                    aiDraftLoading={aiDraftLoading}
                    aiDraftNotice={aiDraftNotice}
                    aiDraftStale={aiDraftStale}
                    autoAiDraft={autoAiDraft}
                    onToggleAutoAiDraft={() => setAutoAiDraft((v) => !v)}
                    autoSwitchLane={autoSwitchLane}
                    onToggleAutoSwitchLane={() => {
                      setManualLaneOverrideTurnKey(null);
                      setAutoSwitchLane((v) => !v);
                    }}
                    onRunAiDraftPrediction={handleRunAiDraftPrediction}
                    onCloseAiDraftPrediction={() => setAiDraftPrediction(null)}
                    disableSpeedDraft={
                      profileModalOpen ||
                      aiModalOpen ||
                      teamRosterModalOpen ||
                      enemyScoutModalOpen ||
                      broadcastCardOpen ||
                      postGameModalOpen ||
                      pickCompareState.open
                    }
                    onSelectHero={handleSelectHero}
                    onOpenPickCompare={(heroAId, heroBId) =>
                      setPickCompareState({ open: true, heroAId, heroBId })
                    }
                  />
                </div>
              </>
            ) : arenaSubTab === 'comp_studio' ? (
              /* Dedicated Comp Decider, Enemy Comp Predictor & Hero Contribution Studio Tab */
              analysis.proFramework && (
                <Suspense
                  fallback={
                    <div className="hud-panel rounded-xl p-10 flex items-center justify-center gap-2 text-sm text-slate-300">
                      <Loader2 className="w-5 h-5 text-violet-400 animate-spin" />
                      Loading MPL Pro Comp Studio...
                    </div>
                  }
                >
                  <ProDraftWarRoom
                    framework={analysis.proFramework}
                    heroes={heroes}
                    onChangeDesiredComp={setDesiredComp}
                    onSelectRecommendedLane={(lane) => {
                      handleChooseRecommendedLane(lane);
                      setArenaSubTab('draft');
                    }}
                  />
                </Suspense>
              )
            ) : (
              /* Dedicated AI Coach & Full Tactical Breakdown Tab (Zero clutter on Live Draft Board!) */
              <div className="space-y-4">
                <TacticalReport
                  report={tacticalReport}
                  mapVariant={mapVariant}
                  deepCoach={deepCoach}
                  deepCoachLoading={deepCoachLoading}
                  deepCoachNotice={deepCoachNotice}
                  hasAnyPicks={hasAnyPicks}
                  hasGeminiKey={hasGeminiKey}
                  onGenerateDeepCoach={handleGenerateDeepCoach}
                  onOpenAISettings={() => setAiModalOpen(true)}
                />
              </div>
            )}
          </>
        )}
      </main>

      {/* Mobile / Tablet Thumb-Friendly Sticky Action Bar (On-Site Draft Ergonomics) */}
      {(appMode === 'arena' || appMode === 'soloq') && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0A0E17]/95 backdrop-blur-md border-t border-slate-800 px-3 py-2 flex items-center justify-between gap-2 shadow-[0_-8px_24px_rgba(0,0,0,0.45)]">
          <div className="min-w-0 flex-1">
            {appMode === 'arena' && activeTarget ? (
              <div
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[10.5px] font-bold border truncate max-w-full ${
                  activeTarget.side === mySide
                    ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/50'
                    : 'bg-[#FF2A5F]/15 text-rose-200 border-[#FF2A5F]/50'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-current animate-pulse shrink-0" />
                <span className="truncate">
                  {activeTarget.side === mySide ? 'YOUR TURN' : 'ENEMY TURN'}:{' '}
                  {activeTarget.type.toUpperCase()} {activeTarget.index + 1}
                </span>
              </div>
            ) : (
              <span className="text-[11px] font-bold text-slate-300">
                {appMode === 'soloq' ? `Solo-Q · ${myLane} (P${myPickOrder})` : '5v5 Draft Ready'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleUndoDraft}
              disabled={draftHistory.length === 0}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#121826] text-slate-200 border border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              ↩ Undo
            </button>
            <button
              type="button"
              onClick={() => {
                setBuildsInitialFilter(appMode === 'soloq' ? 'user' : 'all');
                setAppMode('builds');
              }}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#F5B700] text-[#0A0E17] cursor-pointer"
            >
              Builds →
            </button>
          </div>
        </div>
      )}

      {/* Footer Telemetry Strip + Creator & AI Engineering Credits */}
      <footer className="border-t border-slate-800/80 bg-[#0A0E17]/95 py-4 px-4 mt-4">
        <div className="max-w-[1600px] mx-auto space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-slate-800/70">
            <div className="flex items-center gap-2.5">
              <img
                src="/logo-draftsense.png"
                alt="DraftSense MLBB Logo"
                className="w-8 h-8 rounded-lg object-cover border border-[#00E5FF]/55 shrink-0"
              />
              <div className="text-xs leading-snug">
                <div className="text-slate-200 font-semibold flex flex-wrap items-center gap-1.5">
                  <span>Created &amp; Directed by</span>
                  <a
                    href="https://github.com/uno-reyes"
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold text-[#F5B700] hover:underline"
                  >
                    Reyes, Uno C.
                  </a>
                  <span className="text-slate-500">·</span>
                  <span>Contributor:</span>
                  <a
                    href="https://github.com/Sky-1Disciple1"
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold text-pink-300 hover:underline"
                    title="Aron James Lusares (@Sky-1Disciple1) on GitHub"
                  >
                    Aron James Lusares (@Sky-1Disciple1)
                  </a>
                  <span className="text-slate-500">·</span>
                  <span>Co-Engineered with</span>
                  <span className="font-bold text-[#00E5FF]">
                    Antigravity AI (Google DeepMind)
                  </span>
                </div>
                <div className="text-[10.5px] text-slate-400">
                  Patch 2.2.23 Tactical Draft Architecture, Glory+ &amp; MPL Data Fusion, Custom &amp; Tournament Draft Lobbies, Interactive Strategy Map &amp; Solo-Q Copilot
                </div>
              </div>
            </div>

            <a
              href="https://github.com/uno-reyes/draftsense-mlbb"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#121826] border border-slate-700/80 text-[11px] font-mono-num font-semibold text-slate-300 hover:border-[#00E5FF] hover:text-[#00E5FF] transition-colors"
            >
              github.com/uno-reyes/draftsense-mlbb
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <div className="flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-[#00E5FF]" />
              <span>
                <strong className="text-slate-300">DraftSense MLBB</strong> — 4-Engine
                Precision Model (34% Meta · 28% Counter &amp; Kit · 24% Comp Pillars · 14%
                Range, Skill Combos &amp; MS) &amp; Solo-Q Copilot
              </span>
            </div>
            <div>
              Data Pipeline: <code className="text-slate-400">/public/data/meta_heroes.json</code> ·{' '}
              {heroes.length} MLBB Heroes · Source: {dataset.source}
            </div>
          </div>
        </div>
      </footer>

      {/* Optional Gemini API Settings Modal */}
      <AISettingsModal
        open={aiModalOpen}
        onConfigChanged={() =>
          setHasGeminiKey(Boolean(getSavedGeminiConfig().apiKey) || serverKeyConfigured)
        }
        onClose={() => {
          setAiModalOpen(false);
          setHasGeminiKey(Boolean(getSavedGeminiConfig().apiKey) || serverKeyConfigured);
        }}
      />

      {/* Personal Hero Pool & Match Log Calibration Modal */}
      <PlayerProfileModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        heroes={heroes}
        profile={playerProfile}
        activeMapVariant={mapVariant}
        onChangeProfile={setPlayerProfile}
        blueSlots={blueSlots}
        redSlots={redSlots}
        mySide={mySide}
        myLane={myLane}
        blueWinProb={analysis.blueWinProb}
      />

      {/* Full 5-Player Tournament Team Info Drop Modal */}
      <TeamRosterModal
        open={teamRosterModalOpen}
        onClose={() => setTeamRosterModalOpen(false)}
        heroes={heroes}
        roster={teamRoster}
        onChangeRoster={setTeamRoster}
      />

      {/* Lazy-Loaded Enemy Squad Scout, What-If Pick Comparator & Broadcast PNG Card Modals */}
      {enemyScoutModalOpen && (
        <Suspense fallback={null}>
          <EnemyScoutModal
            open={enemyScoutModalOpen}
            profile={enemyScout}
            heroes={heroes}
            heroMap={heroMap}
            bracket={bracket}
            onSave={(next) => {
              setEnemyScout(next);
              invalidateDeepCoach();
            }}
            onClose={() => setEnemyScoutModalOpen(false)}
          />
        </Suspense>
      )}

      {pickCompareState.open && (
        <Suspense fallback={null}>
          <PickCompareModal
            open={pickCompareState.open}
            initialHeroAId={pickCompareState.heroAId}
            initialHeroBId={pickCompareState.heroBId}
            lane={activeLane ?? 'Gold'}
            pickingSide={activeTarget?.type === 'pick' ? activeTarget.side : mySide}
            slotIndex={
              activeTarget?.type === 'pick'
                ? activeTarget.index
                : Math.max(0, (mySide === 'blue' ? blueSlots : redSlots).findIndex((s) => !s.heroId))
            }
            blueSlots={blueSlots}
            redSlots={redSlots}
            heroes={heroes}
            heroMap={heroMap}
            unavailableIds={new Set([...pickedHeroIds, ...bannedHeroIds])}
            bracket={bracket}
            currentAnalysis={analysis}
            onLockHero={(heroId, laneChoice) => handleSelectHero(heroId, laneChoice)}
            onClose={() => setPickCompareState({ open: false, heroAId: null, heroBId: null })}
          />
        </Suspense>
      )}

      {broadcastCardOpen && (
        <Suspense fallback={null}>
          <DraftBroadcastCardModal
            open={broadcastCardOpen}
            blueSlots={blueSlots}
            redSlots={redSlots}
            blueBans={blueBans.slice(0, activeBanCountPerSide)}
            redBans={redBans.slice(0, activeBanCountPerSide)}
            heroMap={heroMap}
            analysis={analysis}
            report={tacticalReport}
            seriesLabel={
              seriesFormat !== 'single'
                ? `${seriesFormat.toUpperCase()} · Game ${seriesGames.length + 1}`
                : null
            }
            onClose={() => setBroadcastCardOpen(false)}
          />
        </Suspense>
      )}

      {postGameModalOpen && (
        <Suspense fallback={null}>
          <PostGameScoutModal
            open={postGameModalOpen}
            gameNumber={seriesGames.length + 1}
            seriesFormatLabel={seriesFormat.toUpperCase()}
            userSide={mySide}
            blueSlots={blueSlots}
            redSlots={redSlots}
            heroes={heroes}
            activeMapVariant={mapVariant}
            globalBanEnabled={globalBanEnabled}
            globalBannedHeroIds={globalBannedHeroIds}
            onSaveGameWithAdaptation={(winner, adaptation) =>
              handleLogSeriesGame(winner, adaptation)
            }
            onClose={() => setPostGameModalOpen(false)}
          />
        </Suspense>
      )}
      {savedDraftsModalOpen && (
        <Suspense fallback={null}>
          <SavedDraftsModal
            open={savedDraftsModalOpen}
            onClose={() => setSavedDraftsModalOpen(false)}
            savedDrafts={savedDrafts}
            heroMap={heroMap}
            onSaveCurrent={(name) => {
              const updated = addSavedDraft({
                name,
                draftContext,
                bracket,
                banMode,
                mapVariant,
                blueSlots: blueSlots.map((s) => ({ ...s })),
                redSlots: redSlots.map((s) => ({ ...s })),
                blueBans: [...blueBans],
                redBans: [...redBans],
                blueWinProb: analysis.blueWinProb,
              });
              setSavedDrafts(updated);
              setLastActionNotice(`Saved scrim "${name}"`);
            }}
            onLoadDraft={(entry) => {
              if (entry.draftContext !== draftContext) {
                switchDraftContext(entry.draftContext);
              }
              setBracket(entry.bracket);
              setBanMode(entry.banMode);
              setMapVariant(entry.mapVariant);
              setBlueSlots(entry.blueSlots.map((s) => ({ ...s })));
              setRedSlots(entry.redSlots.map((s) => ({ ...s })));
              setBlueBans([...entry.blueBans]);
              setRedBans([...entry.redBans]);
              setActivePresetLabel(entry.name);
              setActiveTarget(null);
              invalidateDeepCoach();
              setLastActionNotice(`Loaded scrim "${entry.name}"`);
            }}
            onDeleteDraft={(id) => setSavedDrafts(deleteSavedDraft(id))}
            onImportJson={(jsonText) => {
              const updated = importSavedDraftsJson(jsonText);
              if (!updated) return false;
              setSavedDrafts(updated);
              return true;
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
