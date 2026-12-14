import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Brain,
  Camera,
  Check,
  Clock,
  Coins,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  Flag,
  Flame,
  Gauge,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Map as MapIcon,
  Move,
  Pause,
  Play,
  Radar,
  Rewind,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Upload,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import type {
  AiStrategyMapAdvice,
  ArrowPresentationSettings,
  ArrowTone,
  CustomTacticalArrow,
  DraftSlot,
  EnemyMentality,
  Hero,
  HeroArrowOverride,
  HeroBuildPlan,
  HeroScenarioFlags,
  HistoricalStrategyId,
  InitialStrategySimState,
  JungleStartSide,
  MapBackgroundMode,
  MapCoordinate,
  MapLayoutOverrides,
  MapReplayScenarioId,
  MapReplayScenarioPreset,
  MapVariantId,
  MatchPowerCurve,
  TeamSide,
  TurretStance,
  WavePriorityState,
  WhatIfWaypoint,
} from '../types/draft';
import {
  buildScenarioBranches,
  computeDynamicScenarioChances,
  MAP_REPLAY_SCENARIOS,
} from '../utils/mapReplayScenarios';
import {
  evaluateHistoricalStrategies,
  generateStrategyTimeline,
  MAP_VARIANTS,
  STRATEGY_EVENTS_META,
} from '../utils/strategyPlaybook';
import {
  computeSimulationSnapshot,
  ENEMY_MENTALITY_META,
  EVENT_TIME_WINDOWS,
  flipMapCoord,
  formatMatchClock,
  LORD_PIT_BASE,
  MAX_MATCH_TIME_SEC,
  parseMatchClock,
  simulateClashAtPoint,
  TURTLE_PIT_BASE,
} from '../utils/matchSimulator';
import { generateCombinedBuildAnalysis } from '../utils/buildEngine';
import { generateAiStrategyMapAdvice } from '../utils/geminiCoach';
import { exportPlaybookSnapshotPng } from '../utils/playbookShare';
import { TacticalMapBoard } from './TacticalMapBoard';
import { MatchPowerCurveCard } from './MatchPowerCurveCard';
import { HeroAvatar, LANE_COLORS, LaneIcon } from './HeroAvatar';

interface StrategyPlaybookHubProps {
  heroMap: Map<string, Hero>;
  draftContext?: 'arena' | 'soloq';
  onSwitchDraftContext?: (ctx: 'arena' | 'soloq') => void;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  allySide: TeamSide;
  userSlotIndex: number | null;
  blueWinProb: number;
  powerCurve?: MatchPowerCurve;
  initialSimState?: InitialStrategySimState | null;
  disableShortcuts?: boolean;
  onQuickFill: () => void;
  onCopyShareLink: (simState: InitialStrategySimState) => Promise<boolean>;
}

type PlaybackDirection = 'paused' | 'forward' | 'rewind';
type ConsoleTab = 'sandbox' | 'clash' | 'playbook';
const SPEED_OPTIONS = [0.5, 1, 2, 4] as const;
const MAP_OVERRIDES_STORAGE_KEY = 'draftsense_mlbb_map_overrides_v1';

function loadSavedMapOverrides(): MapLayoutOverrides {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(MAP_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as MapLayoutOverrides;
    return {
      creepPositions: parsed.creepPositions ?? {},
      turretPositions: parsed.turretPositions ?? {},
    };
  } catch {
    return {};
  }
}

function saveMapPositionOverrides(ov: MapLayoutOverrides): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      MAP_OVERRIDES_STORAGE_KEY,
      JSON.stringify({
        creepPositions: ov.creepPositions ?? {},
        turretPositions: ov.turretPositions ?? {},
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

function buildInitialBranches(
  init?: InitialStrategySimState | null
): Record<string, WhatIfWaypoint[]> {
  if (!init) return {};
  if (init.whatIfBranches && Object.keys(init.whatIfBranches).length > 0) {
    return init.whatIfBranches;
  }
  if (init.whatIfHeroKey && init.whatIfWaypoints && init.whatIfWaypoints.length > 0) {
    return { [init.whatIfHeroKey]: init.whatIfWaypoints };
  }
  return {};
}

export const StrategyPlaybookHub: React.FC<StrategyPlaybookHubProps> = ({
  heroMap,
  draftContext = 'arena',
  onSwitchDraftContext,
  blueSlots,
  redSlots,
  allySide,
  userSlotIndex,
  blueWinProb,
  powerCurve,
  initialSimState,
  disableShortcuts = false,
  onQuickFill,
  onCopyShareLink,
}) => {
  const [mapVariant, setMapVariant] = useState<MapVariantId>(
    initialSimState?.mapVariant ?? 'healing_turtle'
  );
  const [turretStance, setTurretStance] = useState<TurretStance>(
    initialSimState?.turretStance ?? 'offensive'
  );
  const [manualStrategyId, setManualStrategyId] =
    useState<HistoricalStrategyId | null>(initialSimState?.strategyId ?? null);
  const [enemyMentality, setEnemyMentality] = useState<EnemyMentality>(
    initialSimState?.enemyMentality ?? 'balanced'
  );

  // Map surface: Built-in Land of Dawn Terrain, Vector HUD, or Custom Uploaded Map Image
  const [mapBgMode, setMapBgMode] = useState<MapBackgroundMode>(
    initialSimState?.mapBgMode ?? 'terrain'
  );
  const [customMapImageUrl, setCustomMapImageUrl] = useState<string | null>(null);
  const [customMapName, setCustomMapName] = useState<string | null>(null);
  const [customMapOpacity, setCustomMapOpacity] = useState<number>(0.82);

  // Advanced MLBB Map Scenario Controls: Flip EXP/Gold Side, Jungle Start, Wave Priority, Hero CD Flags
  const [flippedLanes, setFlippedLanes] = useState<boolean>(
    initialSimState?.flippedLanes ?? false
  );
  const [blueJungleStart, setBlueJungleStart] = useState<JungleStartSide>(
    initialSimState?.blueJungleStart ?? 'purple'
  );
  const [redJungleStart, setRedJungleStart] = useState<JungleStartSide>(
    initialSimState?.redJungleStart ?? 'purple'
  );
  const [wavePriority, setWavePriority] = useState<
    Record<'EXP' | 'Mid' | 'Gold', WavePriorityState>
  >({ EXP: 'even', Mid: 'even', Gold: 'even' });
  const [heroFlags, setHeroFlags] = useState<Record<string, HeroScenarioFlags>>({});

  // Continuous match timer state (0..1080 seconds = 0:00..18:00)
  const [timeSec, setTimeSec] = useState<number>(initialSimState?.timeSec ?? 120);
  const [playback, setPlayback] = useState<PlaybackDirection>('paused');
  const [speedMult, setSpeedMult] = useState<number>(1);
  const [editingTime, setEditingTime] = useState(false);
  const [timeDraft, setTimeDraft] = useState('02:00');

  // Map layers & interactive controls (clean decluttered defaults so map artwork & 18 creeps shine)
  const [showAllyArrows, setShowAllyArrows] = useState(true);
  const [showEnemyArrows, setShowEnemyArrows] = useState(true);
  const [showSightRanges, setShowSightRanges] = useState(false);
  const [showSkillRanges, setShowSkillRanges] = useState(true);
  const [fogOfWar, setFogOfWar] = useState<boolean>(
    initialSimState?.fogOfWar ?? false
  );
  const [showAmbushHeatmap, setShowAmbushHeatmap] = useState<boolean>(false);
  const [showCreeps, setShowCreeps] = useState<boolean>(true);
  const [showEventZones, setShowEventZones] = useState<boolean>(false);
  const [dragAnyHero, setDragAnyHero] = useState(true);
  const [draggedHeroKey, setDraggedHeroKey] = useState<string | null>(null);
  const [draggedPos, setDraggedPos] = useState<MapCoordinate | null>(null);
  const [selectedHeroKey, setSelectedHeroKey] = useState<string | null>(null);

  // Multi-Hero Branching What-If Control (can control ANY or ALL 10 heroes!)
  const [whatIfBranches, setWhatIfBranches] = useState<
    Record<string, WhatIfWaypoint[]>
  >(() => buildInitialBranches(initialSimState));
  const [branchModeActive, setBranchModeActive] = useState<boolean>(
    () => Object.keys(buildInitialBranches(initialSimState)).length > 0
  );

  // Click-to-Simulate Teamfight & Retribution Clash
  const [clashPoint, setClashPoint] = useState<MapCoordinate | null>(null);
  const [pickClashMode, setPickClashMode] = useState(false);

  // Compact Right-Column Tactical Console Tab
  const [consoleTab, setConsoleTab] = useState<ConsoleTab>('sandbox');

  // Replay Scenario Presets (with Clear Wave / Clear Camps / Cross-Map Trade / Bush Trap assumptions!)
  const [activeScenarioId, setActiveScenarioId] = useState<MapReplayScenarioId | null>(null);

  // Interactive Map Editor: Draggable & Killable Creeps + Turrets (saved to localStorage)
  const [editMapLayoutMode, setEditMapLayoutMode] = useState(false);
  const [mapOverrides, setMapOverrides] = useState<MapLayoutOverrides>(() => loadSavedMapOverrides());

  // Controllable & Adjustable Presentation Arrows Studio
  const [showArrowStudio, setShowArrowStudio] = useState(false);
  const [editArrowsMode, setEditArrowsMode] = useState(false);
  const [drawArrowMode, setDrawArrowMode] = useState(false);
  const [drawArrowTone, setDrawArrowTone] = useState<ArrowTone>('objective');
  const [drawArrowDashed, setDrawArrowDashed] = useState(false);
  const [drawArrowLabel, setDrawArrowLabel] = useState('');
  const [arrowSettings, setArrowSettings] = useState<ArrowPresentationSettings>({
    widthScale: 1.0,
    opacity: 0.9,
    curved: true,
  });
  const [heroArrowOverrides, setHeroArrowOverrides] = useState<Record<string, HeroArrowOverride>>({});
  const [customArrows, setCustomArrows] = useState<CustomTacticalArrow[]>([]);
  const [presentationMode, setPresentationMode] = useState(false);

  // Optional Gemini AI Live Strategy Map Shotcaller
  const [aiShotcall, setAiShotcall] = useState<{
    data: AiStrategyMapAdvice;
    notice?: string;
  } | null>(null);
  const [aiShotcallLoading, setAiShotcallLoading] = useState(false);

  // Share / Export visual feedback
  const [shareCopied, setShareCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);

  const timerWheelRef = useRef<HTMLDivElement | null>(null);
  const mapSvgRef = useRef<SVGSVGElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allySlots = allySide === 'blue' ? blueSlots : redSlots;
  const enemySlots = allySide === 'blue' ? redSlots : blueSlots;

  const allyStrategies = useMemo(
    () => evaluateHistoricalStrategies(allySlots, heroMap, mapVariant),
    [allySlots, heroMap, mapVariant]
  );

  const enemyStrategies = useMemo(
    () => evaluateHistoricalStrategies(enemySlots, heroMap, mapVariant),
    [enemySlots, heroMap, mapVariant]
  );

  const activeStrategy = useMemo(() => {
    if (manualStrategyId) {
      return (
        allyStrategies.find((s) => s.id === manualStrategyId) ?? allyStrategies[0]
      );
    }
    return allyStrategies[0];
  }, [allyStrategies, manualStrategyId]);

  const predictedEnemyStrategy = enemyStrategies[0];

  const timeline = useMemo(
    () =>
      generateStrategyTimeline({
        allySide,
        blueSlots,
        redSlots,
        heroMap,
        userSlotIndex,
        strategyId: activeStrategy.id,
        enemyStrategyId: predictedEnemyStrategy.id,
        mapVariant,
        turretStance,
      }),
    [
      allySide,
      blueSlots,
      redSlots,
      heroMap,
      userSlotIndex,
      activeStrategy.id,
      predictedEnemyStrategy.id,
      mapVariant,
      turretStance,
    ]
  );

  // Smooth 60 FPS continuous match simulation loop (forward OR slow rewind)
  useEffect(() => {
    if (playback === 'paused') return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const rate = playback === 'forward' ? 10 * speedMult : -5 * speedMult;

      setTimeSec((prev) => {
        const next = prev + dtSec * rate;
        if (next >= MAX_MATCH_TIME_SEC) {
          setPlayback('paused');
          return MAX_MATCH_TIME_SEC;
        }
        if (next <= 0) {
          setPlayback('paused');
          return 0;
        }
        return next;
      });

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [playback, speedMult]);

  // Non-passive mouse wheel listener on timer label
  useEffect(() => {
    const el = timerWheelRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setPlayback('paused');
      const stepDelta = e.shiftKey ? 1 : 5;
      const dir = e.deltaY < 0 ? 1 : -1;
      setTimeSec((prev) =>
        Math.max(0, Math.min(MAX_MATCH_TIME_SEC, Math.round(prev + dir * stepDelta)))
      );
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Pro-Coach Keyboard Shortcuts
  useEffect(() => {
    if (disableShortcuts) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setPlayback((p) => (p === 'forward' ? 'paused' : 'forward'));
      } else if (e.key === 'r' || e.key === 'R') {
        setPlayback((p) => (p === 'rewind' ? 'paused' : 'rewind'));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setPlayback('paused');
        const delta = e.shiftKey ? 1 : 5;
        setTimeSec((t) => Math.max(0, Math.round(t - delta)));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setPlayback('paused');
        const delta = e.shiftKey ? 1 : 5;
        setTimeSec((t) => Math.min(MAX_MATCH_TIME_SEC, Math.round(t + delta)));
      } else if (e.key === 'f' || e.key === 'F') {
        setFogOfWar((v) => !v);
      } else if (e.key === 'c' || e.key === 'C') {
        setPickClashMode((v) => !v);
        setConsoleTab('clash');
      } else if (e.key === 'Escape') {
        setPickClashMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disableShortcuts]);

  // Compute real reactive 6-item build plans for all 10 heroes so live built items & actives feed the map!
  const heroBuildsByKey = useMemo(() => {
    const report = generateCombinedBuildAnalysis({
      blueSlots,
      redSlots,
      heroMap,
      userSide: allySide,
      userSlotIndex,
    });
    const map = new Map<string, HeroBuildPlan>();
    for (const b of [...report.blueBuilds, ...report.redBuilds]) {
      map.set(`${b.side}-${b.lane}`, b);
    }
    return map;
  }, [blueSlots, redSlots, heroMap, allySide, userSlotIndex]);

  // Compute complete real-time simulation snapshot
  const snapshot = useMemo(
    () =>
      computeSimulationSnapshot({
        timeSec,
        timeline,
        allySide,
        mapVariant,
        enemyMentality,
        blueWinProb,
        draggedHeroKey,
        draggedPos,
        turretStance,
        whatIfBranches,
        flippedLanes,
        blueJungleStart,
        redJungleStart,
        wavePriority,
        heroBuildsByKey,
        heroFlags,
        mapOverrides,
      }),
    [
      timeSec,
      timeline,
      allySide,
      mapVariant,
      enemyMentality,
      blueWinProb,
      draggedHeroKey,
      draggedPos,
      turretStance,
      whatIfBranches,
      flippedLanes,
      blueJungleStart,
      redJungleStart,
      wavePriority,
      heroBuildsByKey,
      heroFlags,
      mapOverrides,
    ]
  );

  // Live "What Could Happen Next?" probability assumptions (includes Clear Wave / Clear Camp chances!)
  const liveScenarioChances = useMemo(
    () =>
      computeDynamicScenarioChances({
        snapshot,
        allySide,
        enemyMentality,
        activeScenarioId,
      }),
    [snapshot, allySide, enemyMentality, activeScenarioId]
  );

  const activeScenarioPreset = useMemo(
    () => MAP_REPLAY_SCENARIOS.find((s) => s.id === activeScenarioId) ?? null,
    [activeScenarioId]
  );

  const handleRunAiShotcaller = async () => {
    setAiShotcallLoading(true);
    setConsoleTab('sandbox');
    try {
      const allyNames = snapshot.heroes
        .filter((h) => h.side === allySide)
        .map((h) => `${h.hero?.name ?? h.lane} (${h.lane}, Lv.${h.level})`);
      const enemyNames = snapshot.heroes
        .filter((h) => h.side !== allySide)
        .map((h) => `${h.hero?.name ?? h.lane} (${h.lane}, Lv.${h.level})`);
      const res = await generateAiStrategyMapAdvice({
        timeLabel: formatMatchClock(timeSec),
        mapVariant,
        allySide,
        allyHeroes: allyNames,
        enemyHeroes: enemyNames,
        activeScenarioName: activeScenarioPreset?.name ?? activeFrame.title,
        scenarioChances: liveScenarioChances,
        blueTurretsUp: snapshot.turrets.filter((tr) => tr.side === 'blue' && tr.standing).length,
        redTurretsUp: snapshot.turrets.filter((tr) => tr.side === 'red' && tr.standing).length,
        blueGoldDiff: snapshot.blueTotalGold - snapshot.redTotalGold,
      });
      setAiShotcall(res);
    } finally {
      setAiShotcallLoading(false);
    }
  };

  const handleApplyReplayScenario = (preset: MapReplayScenarioPreset) => {
    setPlayback('paused');
    setActiveScenarioId(preset.id);
    setTimeSec(preset.timeSec);
    setEnemyMentality(preset.recommendedMentality);
    setTurretStance(preset.recommendedStance);
    setWavePriority({ ...preset.wavePriority });

    const branches = buildScenarioBranches(preset, allySide, flippedLanes);
    setWhatIfBranches(branches);
    setBranchModeActive(Object.keys(branches).length > 0);
    setDraggedHeroKey(null);
    setDraggedPos(null);

    // Apply scenario's cleared creeps & destroyed turrets cleanly while preserving user's custom map positions!
    const nextCreepAlive: Record<string, boolean> = {};
    for (const cid of preset.clearedCreepIds ?? []) nextCreepAlive[cid] = false;
    const nextTurretStand: Record<string, boolean> = {};
    for (const tid of preset.destroyedTurretIds ?? []) nextTurretStand[tid] = false;
    setMapOverrides((prev) => ({
      ...prev,
      creepAliveOverrides: nextCreepAlive,
      turretStandingOverrides: nextTurretStand,
    }));

    if (preset.id === 'clear_bush_trap') {
      setShowAmbushHeatmap(true);
    }
    setConsoleTab('sandbox');
  };

  const handleMoveCreep = (creepId: string, visualPos: MapCoordinate) => {
    const basePos = flipMapCoord(visualPos, flippedLanes);
    setMapOverrides((prev) => {
      const next: MapLayoutOverrides = {
        ...prev,
        creepPositions: { ...(prev.creepPositions ?? {}), [creepId]: basePos },
      };
      saveMapPositionOverrides(next);
      return next;
    });
  };

  const handleToggleCreepAlive = (creepId: string, nextAlive: boolean) => {
    setMapOverrides((prev) => ({
      ...prev,
      creepAliveOverrides: { ...(prev.creepAliveOverrides ?? {}), [creepId]: nextAlive },
    }));
  };

  const handleMoveTurret = (turretId: string, visualPos: MapCoordinate) => {
    const basePos = flipMapCoord(visualPos, flippedLanes);
    setMapOverrides((prev) => {
      const next: MapLayoutOverrides = {
        ...prev,
        turretPositions: { ...(prev.turretPositions ?? {}), [turretId]: basePos },
      };
      saveMapPositionOverrides(next);
      return next;
    });
  };

  const handleToggleTurretStanding = (turretId: string, nextStanding: boolean) => {
    setMapOverrides((prev) => ({
      ...prev,
      turretStandingOverrides: { ...(prev.turretStandingOverrides ?? {}), [turretId]: nextStanding },
    }));
  };

  const handleResetMapPositions = () => {
    const next: MapLayoutOverrides = {
      creepPositions: {},
      turretPositions: {},
      creepAliveOverrides: mapOverrides.creepAliveOverrides,
      turretStandingOverrides: mapOverrides.turretStandingOverrides,
    };
    saveMapPositionOverrides(next);
    setMapOverrides(next);
  };

  const handleReviveAllObjects = () => {
    setMapOverrides((prev) => ({
      ...prev,
      creepAliveOverrides: {},
      turretStandingOverrides: {},
    }));
  };

  const customPosCount =
    Object.keys(mapOverrides.creepPositions ?? {}).length +
    Object.keys(mapOverrides.turretPositions ?? {}).length;
  const killedOverrideCount =
    Object.values(mapOverrides.creepAliveOverrides ?? {}).filter((v) => v === false).length +
    Object.values(mapOverrides.turretStandingOverrides ?? {}).filter((v) => v === false).length;

  // Live Teamfight & Retribution Clash Simulation
  const clashResult = useMemo(() => {
    if (!clashPoint) return null;
    return simulateClashAtPoint({
      snapshot,
      center: clashPoint,
      allySide,
      mapVariant,
    });
  }, [snapshot, clashPoint, allySide, mapVariant]);

  const activeFrame = snapshot.activeFrame;
  const activeMapInfo =
    MAP_VARIANTS.find((m) => m.id === mapVariant) ?? MAP_VARIANTS[0];
  const allyHeroesSim = snapshot.heroes.filter((h) => h.side === allySide);
  const enemyHeroesSim = snapshot.heroes.filter((h) => h.side !== allySide);
  const hasDrafted =
    blueSlots.some((s) => s.heroId) || redSlots.some((s) => s.heroId);

  const blueGoldDiff = snapshot.blueTotalGold - snapshot.redTotalGold;
  const blueTurretsUp = snapshot.turrets.filter(
    (tr) => tr.side === 'blue' && tr.standing
  ).length;
  const redTurretsUp = snapshot.turrets.filter(
    (tr) => tr.side === 'red' && tr.standing
  ).length;

  const controlledBranchCount = Object.keys(whatIfBranches).filter(
    (k) => (whatIfBranches[k]?.length ?? 0) > 0
  ).length;

  const topAmbushBushes = useMemo(
    () =>
      snapshot.ambushZones
        .filter((b) => !b.isVisibleToAlly && b.dangerPct >= 40)
        .sort((a, b) => b.dangerPct - a.dangerPct)
        .slice(0, 3),
    [snapshot.ambushZones]
  );

  const commitManualTime = () => {
    const parsed = parseMatchClock(timeDraft);
    if (parsed !== null) {
      setPlayback('paused');
      setTimeSec(parsed);
    }
    setEditingTime(false);
  };

  // Upsert a What-If waypoint for ANY hero at current timestamp
  const recordWhatIfWaypoint = (
    heroKey: string,
    pos: MapCoordinate,
    atSec: number
  ) => {
    const roundedSec = Math.round(atSec);
    setWhatIfBranches((prev) => {
      const existing = prev[heroKey] ?? [];
      const filtered = existing.filter((w) => Math.abs(w.timeSec - roundedSec) > 4);
      const updated = [...filtered, { timeSec: roundedSec, x: pos.x, y: pos.y }]
        .sort((a, b) => a.timeSec - b.timeSec)
        .slice(0, 10);
      return { ...prev, [heroKey]: updated };
    });
  };

  const removeHeroBranch = (heroKey: string) => {
    setWhatIfBranches((prev) => {
      const next = { ...prev };
      delete next[heroKey];
      return next;
    });
    if (draggedHeroKey === heroKey) {
      setDraggedHeroKey(null);
      setDraggedPos(null);
    }
  };

  const handleDragHero = (heroKey: string, pos: MapCoordinate) => {
    setPlayback('paused');
    setDraggedHeroKey(heroKey);
    setDraggedPos(pos);
    setSelectedHeroKey(heroKey);
  };

  const handleDragEndHero = (heroKey: string, pos: MapCoordinate) => {
    if (branchModeActive) {
      recordWhatIfWaypoint(heroKey, pos, timeSec);
      setDraggedHeroKey(null);
      setDraggedPos(null);
    }
  };

  const clearExperimentalDrag = () => {
    setDraggedHeroKey(null);
    setDraggedPos(null);
  };

  const handleStartWhatIfBranch = () => {
    setPlayback('paused');
    setBranchModeActive(true);
    setConsoleTab('sandbox');
    if (draggedHeroKey && draggedPos) {
      recordWhatIfWaypoint(draggedHeroKey, draggedPos, timeSec);
      setDraggedHeroKey(null);
      setDraggedPos(null);
    }
  };

  const handleClearAllBranches = () => {
    setBranchModeActive(false);
    setWhatIfBranches({});
    clearExperimentalDrag();
  };

  const handleMapFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomMapImageUrl(reader.result);
        setCustomMapName(file.name);
        setMapBgMode('custom');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleTriggerQuickClash = (targetPos?: MapCoordinate) => {
    setPlayback('paused');
    setPickClashMode(false);
    setConsoleTab('clash');

    if (targetPos) {
      setClashPoint(targetPos);
      return;
    }

    const dragged = snapshot.heroes.find((h) => h.isDragged || h.isBranchControlled);
    if (dragged) {
      setClashPoint({ x: Math.round(dragged.x), y: Math.round(dragged.y) });
      return;
    }
    const activeObj = snapshot.creeps.find(
      (c) => (c.kind === 'turtle' || c.kind === 'lord') && c.alive
    );
    if (activeObj) {
      setClashPoint({ x: activeObj.x, y: activeObj.y });
      return;
    }
    const userHero = snapshot.heroes.find((h) => h.isUserHero) ?? allyHeroesSim[0];
    setClashPoint(
      userHero
        ? { x: Math.round(userHero.x), y: Math.round(userHero.y) }
        : { x: 500, y: 500 }
    );
  };

  const handleShareClick = async () => {
    const ok = await onCopyShareLink({
      mapVariant,
      turretStance,
      strategyId: manualStrategyId,
      enemyMentality,
      timeSec: Math.round(timeSec),
      fogOfWar,
      mapBgMode: mapBgMode === 'custom' ? 'terrain' : mapBgMode,
      flippedLanes,
      blueJungleStart,
      redJungleStart,
      whatIfBranches,
    });
    if (ok) {
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2200);
    }
  };

  const toggleHeroFlag = (heroKey: string, flag: keyof HeroScenarioFlags) => {
    setHeroFlags((prev) => ({
      ...prev,
      [heroKey]: {
        ...(prev[heroKey] ?? {}),
        [flag]: !prev[heroKey]?.[flag],
      },
    }));
  };

  const cycleWavePriority = (lane: 'EXP' | 'Mid' | 'Gold') => {
    setWavePriority((prev) => {
      const order: WavePriorityState[] = ['even', 'pushing', 'crashing'];
      const next = order[(order.indexOf(prev[lane]) + 1) % order.length];
      return { ...prev, [lane]: next };
    });
  };

  const inspectedHero =
    snapshot.heroes.find((h) => h.key === selectedHeroKey) ??
    snapshot.heroes.find((h) => h.isUserHero) ??
    allyHeroesSim[0] ??
    null;

  const handleExportPng = async () => {
    if (!mapSvgRef.current || exportingPng) return;
    setExportingPng(true);
    try {
      const mainCallout = clashResult
        ? `${clashResult.callHeadline} — ${clashResult.tacticalBreakdown}`
        : snapshot.whatIfComparison
          ? `${snapshot.whatIfComparison.tradeCallout} (${
              snapshot.whatIfComparison.winProbDelta >= 0 ? '+' : ''
            }${snapshot.whatIfComparison.winProbDelta}% Win Odds)`
          : activeFrame.counterCallout;

      const subCallout = snapshot.happenings[0]
        ? `Top AI Reaction: ${snapshot.happenings[0].heroName} (${snapshot.happenings[0].probability}% ${snapshot.happenings[0].actionLabel})`
        : activeFrame.mapVariantNote;

      await exportPlaybookSnapshotPng(mapSvgRef.current, {
        timeSec,
        mapName: activeMapInfo.shortName,
        strategyName: activeStrategy.name,
        eventTitle: `${activeFrame.timeRange} · ${activeFrame.title}`,
        blueWinProb,
        blueGoldDiff,
        calloutLine: mainCallout,
        subCalloutLine: subCallout,
      });
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Hidden File Input for Custom Map Image Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleMapFileChange}
        className="hidden"
      />

      {/* Top Control Header: Map Type Selector + Surface Mode + Turret Stance + Share / Export */}
      <section className="hud-panel rounded-xl p-4 border border-[#F5B700]/30 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#F5B700]/18 text-[#F5B700] border border-[#F5B700]/45 text-[10px] font-mono-num font-bold uppercase tracking-wider">
                LIVE TACTICAL SIMULATOR
              </span>
              <h2 className="font-display text-lg sm:text-xl font-bold uppercase tracking-wide text-white">
                Multi-Hero What-If AI, Hero Speed Physics &amp; Land of Dawn Map
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Move any of the 10 heroes to trigger highest-probability autonomous reactions powered by hero skill ranges, combos, passive movement speed, vision, and all 16 Sanctum Island creeps.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onSwitchDraftContext && (
              <div
                className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80"
                role="group"
                aria-label="Draft Source Workspace"
              >
                <button
                  type="button"
                  onClick={() => onSwitchDraftContext('arena')}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                    draftContext === 'arena'
                      ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  5v5 Draft
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchDraftContext('soloq')}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                    draftContext === 'soloq'
                      ? 'bg-[#F5B700]/22 text-[#F5B700] border border-[#F5B700]/55'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  Solo-Q Lobby
                </button>
              </div>
            )}
            {!hasDrafted && (
              <button
                type="button"
                onClick={onQuickFill}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] hover:brightness-110 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                {draftContext === 'soloq' ? 'Simulate Solo-Q Lobby' : 'Fill 5v5 Meta Heroes'}
              </button>
            )}

            {/* Map Background Surface Selector (Map Image | Vector | Upload Custom Map Image) */}
            <div className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80">
              <button
                type="button"
                onClick={() => setMapBgMode('terrain')}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-bold cursor-pointer ${
                  mapBgMode === 'terrain'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
                title="High-resolution Land of Dawn map image (auto-mirrors when EXP/Gold is flipped)"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                Map Image
              </button>
              <button
                type="button"
                onClick={() => setMapBgMode('vector')}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-bold cursor-pointer ${
                  mapBgMode === 'vector'
                    ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
                title="Minimal dark esports tactical vector grid"
              >
                Vector
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-bold cursor-pointer ${
                  mapBgMode === 'custom' && customMapImageUrl
                    ? 'bg-[#F5B700]/22 text-[#F5B700] border border-[#F5B700]/55'
                    : 'text-slate-300 hover:text-[#F5B700] border border-transparent'
                }`}
                title="Upload your own MLBB Land of Dawn map image (PNG/JPG/WebP)"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Map
              </button>
            </div>

            {/* Flip EXP / Gold Side Toggle (Mirrored MLBB Map Support — mirrors Clash, Drag & What-If routes cleanly!) */}
            <button
              type="button"
              onClick={() => {
                setFlippedLanes((prev) => !prev);
                setClashPoint((cp) => (cp ? flipMapCoord(cp, true) : null));
                setDraggedPos((dp) => (dp ? flipMapCoord(dp, true) : null));
                setWhatIfBranches((prev) => {
                  const next: Record<string, WhatIfWaypoint[]> = {};
                  for (const [k, list] of Object.entries(prev)) {
                    next[k] = list.map((wp) => {
                      const pt = flipMapCoord({ x: wp.x, y: wp.y }, true);
                      return { timeSec: wp.timeSec, x: pt.x, y: pt.y };
                    });
                  }
                  return next;
                });
                setCustomArrows((prev) =>
                  prev.map((a) => ({
                    ...a,
                    from: flipMapCoord(a.from, true),
                    to: flipMapCoord(a.to, true),
                    control: flipMapCoord(a.control, true),
                  }))
                );
                setHeroArrowOverrides((prev) => {
                  const next: Record<string, HeroArrowOverride> = {};
                  for (const [k, ov] of Object.entries(prev)) {
                    next[k] = {
                      ...ov,
                      to: ov.to ? flipMapCoord(ov.to, true) : undefined,
                      control: ov.control ? flipMapCoord(ov.control, true) : undefined,
                    };
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                flippedLanes
                  ? 'bg-orange-500/20 text-orange-200 border-orange-400/60'
                  : 'bg-[#0D1320] text-slate-300 border-slate-700 hover:text-orange-200'
              }`}
              title="Mirror EXP Lane <-> Gold Lane and Turtle <-> Lord to match your live MLBB game side"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              {flippedLanes ? 'Flipped (Gold Top)' : 'Flip EXP/Gold'}
            </button>

            {/* Turret Stance Toggle */}
            <div className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80">
              <button
                type="button"
                onClick={() => setTurretStance('offensive')}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  turretStance === 'offensive'
                    ? 'bg-[#F5B700]/20 text-[#F5B700] border border-[#F5B700]/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <Swords className="w-3.5 h-3.5" />
                Offense
              </button>
              <button
                type="button"
                onClick={() => setTurretStance('defensive')}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  turretStance === 'defensive'
                    ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                Defense
              </button>
            </div>

            {/* Share Playbook Link & Export Coach PNG */}
            <button
              type="button"
              onClick={handleShareClick}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                shareCopied
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/60'
                  : 'bg-[#0D1320] text-slate-200 border-slate-700 hover:border-[#00E5FF] hover:text-[#00E5FF]'
              }`}
              title="Copy a shareable link with the full 5v5 draft, timestamp, fog setting, and all What-If hero routes"
            >
              {shareCopied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  Share
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportPng}
              disabled={exportingPng}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#0D1320] text-slate-200 border border-slate-700 hover:border-[#F5B700] hover:text-[#F5B700] transition-colors cursor-pointer disabled:opacity-50"
              title="Download a broadcast-ready PNG snapshot of this tactical board"
            >
              <Camera className="w-3.5 h-3.5" />
              {exportingPng ? '...' : 'PNG'}
            </button>
          </div>
        </div>

        {/* Custom Map Image Opacity Strip (only visible when a custom map is uploaded) */}
        {mapBgMode === 'custom' && customMapImageUrl && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F5B700]/10 border border-[#F5B700]/35 px-3 py-1.5 text-xs">
            <div className="flex items-center gap-2 text-amber-100">
              <ImageIcon className="w-3.5 h-3.5 text-[#F5B700]" />
              <span className="font-semibold truncate max-w-[220px]">
                Custom Map: {customMapName ?? 'Uploaded Image'}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
                Opacity
                <input
                  type="range"
                  min={35}
                  max={100}
                  value={Math.round(customMapOpacity * 100)}
                  onChange={(e) => setCustomMapOpacity(Number(e.target.value) / 100)}
                  className="w-20 accent-[#F5B700] cursor-pointer"
                />
                <span className="font-mono-num w-8">{Math.round(customMapOpacity * 100)}%</span>
              </label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-[11px] font-bold text-[#00E5FF] hover:underline cursor-pointer"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={() => {
                  setCustomMapImageUrl(null);
                  setCustomMapName(null);
                  setMapBgMode('terrain');
                }}
                className="text-[11px] font-bold text-slate-300 hover:text-[#FF2A5F] cursor-pointer"
              >
                Remove
              </button>
            </div>
          </div>
        )}

        {/* Latest MLBB Map Variant Picker */}
        <div className="pt-2 border-t border-slate-800/80">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
            <MapIcon className="w-3.5 h-3.5 text-emerald-400" />
            Active MLBB Map Type (Affects Movement Speed &amp; Bushes)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {MAP_VARIANTS.map((mv) => {
              const active = mapVariant === mv.id;
              return (
                <button
                  key={mv.id}
                  type="button"
                  onClick={() => setMapVariant(mv.id)}
                  className={`text-left rounded-xl p-2 border transition-all cursor-pointer ${
                    active
                      ? 'bg-emerald-500/12 border-emerald-400/65 shadow-[0_0_14px_rgba(16,185,129,0.16)]'
                      : 'bg-[#0D1320] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display font-bold text-sm text-white truncate">
                      {mv.shortName}
                    </span>
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: mv.accent }}
                    />
                  </div>
                  <div className="text-[9.5px] font-mono-num text-slate-400 mt-0.5">
                    {mv.seasonTag}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Live Synced 0:00 -> 18:00 Moonton Win-Probability Power-Spike Curve */}
      {powerCurve && hasDrafted && (
        <MatchPowerCurveCard
          curve={powerCurve}
          activeTimeSec={timeSec}
          onSelectMinute={(minute) => {
            setPlayback('paused');
            setTimeSec(minute * 60);
          }}
        />
      )}

      {/* VOD Match Clock, Slow-Rewind, Scrubber & Tactical Layer Controls */}
      <section className="hud-panel rounded-xl p-3.5 border border-[#00E5FF]/30 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div
              ref={timerWheelRef}
              title="Scroll mouse wheel over clock (±5s, Shift ±1s), or click to type MM:SS manually"
              className="inline-flex items-center gap-2 rounded-xl bg-[#0A0E17] border border-[#00E5FF]/55 px-3 py-1.5 shadow-[0_0_14px_rgba(0,229,255,0.16)]"
            >
              <Clock className="w-4 h-4 text-[#00E5FF]" />
              {editingTime ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitManualTime();
                  }}
                  className="inline-flex items-center gap-1"
                >
                  <input
                    type="text"
                    autoFocus
                    value={timeDraft}
                    onChange={(e) => setTimeDraft(e.target.value)}
                    onBlur={commitManualTime}
                    placeholder="MM:SS"
                    className="w-16 bg-slate-900 border border-[#00E5FF] rounded px-1.5 py-0.5 font-mono-num text-sm font-bold text-white focus:outline-none"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTimeDraft(formatMatchClock(timeSec));
                    setEditingTime(true);
                  }}
                  className="font-mono-num text-base font-extrabold text-[#00E5FF] hover:text-cyan-200 cursor-ns-resize"
                >
                  {formatMatchClock(timeSec)}
                </button>
              )}
              <span className="text-[10px] font-mono-num text-slate-500">
                / 18:00
              </span>
            </div>

            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setPlayback('paused');
                  setTimeSec((t) => Math.max(0, t - 10));
                }}
                className="px-2 py-1.5 rounded-lg bg-[#0D1320] border border-slate-700 text-xs font-mono-num font-bold text-slate-300 hover:text-white cursor-pointer"
                title="Rewind 10 seconds"
              >
                −10s
              </button>

              <button
                type="button"
                onClick={() =>
                  setPlayback((p) => (p === 'rewind' ? 'paused' : 'rewind'))
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                  playback === 'rewind'
                    ? 'bg-[#F5B700]/22 text-[#F5B700] border-[#F5B700]/65'
                    : 'bg-[#0D1320] text-slate-300 border-slate-700 hover:text-[#F5B700]'
                }`}
                title="Smoothly rewind match time slowly (Shortcut: R)"
              >
                <Rewind className="w-3.5 h-3.5" />
                <span>{playback === 'rewind' ? 'Rewinding' : 'Slow Back'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setPlayback((p) => (p === 'forward' ? 'paused' : 'forward'))
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                  playback === 'forward'
                    ? 'bg-[#FF2A5F]/20 text-[#FF2A5F] border-[#FF2A5F]/55'
                    : 'bg-[#00E5FF] text-[#0A0E17] border-[#00E5FF]'
                }`}
                title="Play / Pause Match Timeline (Shortcut: Space)"
              >
                {playback === 'forward' ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Play
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setPlayback('paused');
                  setTimeSec((t) => Math.min(MAX_MATCH_TIME_SEC, t + 10));
                }}
                className="px-2 py-1.5 rounded-lg bg-[#0D1320] border border-slate-700 text-xs font-mono-num font-bold text-slate-300 hover:text-white cursor-pointer"
                title="Skip forward 10 seconds"
              >
                +10s
              </button>
            </div>

            <div className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-800">
              {SPEED_OPTIONS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpeedMult(sp)}
                  className={`px-2 py-1 rounded text-[10.5px] font-mono-num font-bold cursor-pointer ${
                    speedMult === sp
                      ? 'bg-[#00E5FF]/20 text-[#00E5FF]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {sp}×
                </button>
              ))}
            </div>
          </div>

          {/* Primary Interactive Tools Quick-Action: What-If | Clash Sim | Optional AI Shotcaller */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                branchModeActive
                  ? setBranchModeActive(false)
                  : handleStartWhatIfBranch()
              }
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                branchModeActive
                  ? 'bg-[#F5B700]/22 text-[#F5B700] border-[#F5B700]/65'
                  : 'bg-[#0D1320] text-slate-300 border-slate-700 hover:text-[#F5B700]'
              }`}
              title="Control ANY of the 10 heroes and record multi-hero What-If scenarios"
            >
              <GitBranch className="w-3.5 h-3.5" />
              What-If (All 10)
              {controlledBranchCount > 0 && (
                <span className="font-mono-num text-[10px] px-1 rounded bg-[#F5B700]/25">
                  {controlledBranchCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (clashResult && !pickClashMode) {
                  setPickClashMode(true);
                  setConsoleTab('clash');
                } else if (pickClashMode) {
                  setPickClashMode(false);
                } else {
                  handleTriggerQuickClash();
                }
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                clashResult || pickClashMode
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60'
                  : 'bg-[#0D1320] text-slate-300 border-slate-700 hover:text-emerald-300'
              }`}
              title="Simulate a teamfight & Retribution smite duel at any map location (Shortcut: C)"
            >
              <Crosshair className="w-3.5 h-3.5" />
              Clash Sim
            </button>

            <button
              type="button"
              disabled={aiShotcallLoading}
              onClick={handleRunAiShotcaller}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-gradient-to-r from-violet-500/25 to-[#00E5FF]/20 text-cyan-100 border border-violet-400/55 hover:brightness-125 transition-all cursor-pointer disabled:opacity-50"
              title="Optional live Gemini AI MPL Shotcaller for this exact timestamp, map & scenario"
            >
              {aiShotcallLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00E5FF]" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[#F5B700]" />
              )}
              <span>{aiShotcallLoading ? 'Calling...' : 'AI Shotcaller'}</span>
            </button>
          </div>
        </div>

        {/* Clean 2-Cluster Map Layers & Presentation Editor Dock (Connected Controls Strictly Grouped Together!) */}
        <div className="pt-2 border-t border-slate-800/75 flex flex-wrap items-center justify-between gap-2">
          {/* Cluster A: Vision & Tactical Overlays */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#0A0E17] px-2 py-1 border border-slate-800/90">
            <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 pr-1">
              Vision &amp; Layers:
            </span>
            <button
              type="button"
              onClick={() => setFogOfWar((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-bold border cursor-pointer ${
                fogOfWar
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60'
                  : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-white'
              }`}
              title="Toggle True Allied Fog-of-War darkening (Shortcut: F)"
            >
              <EyeOff className="w-3 h-3" />
              Fog
            </button>

            <button
              type="button"
              onClick={() => setShowAmbushHeatmap((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-bold border cursor-pointer ${
                showAmbushHeatmap
                  ? 'bg-[#FF2A5F]/18 text-rose-200 border-[#FF2A5F]/55'
                  : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-white'
              }`}
              title="Show dark bushes where enemies are likely hiding (click any highlighted bush for advice)"
            >
              <Flame className="w-3 h-3" />
              Bush Traps
            </button>

            <button
              type="button"
              onClick={() => setShowSkillRanges((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold border cursor-pointer ${
                showSkillRanges
                  ? 'bg-cyan-500/18 text-cyan-200 border-cyan-400/50'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
              title="Show selected hero live Poke & Flicker/Engage range rings"
            >
              <Crosshair className="w-3 h-3" />
              Ranges
            </button>

            <button
              type="button"
              onClick={() => setShowSightRanges((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold border cursor-pointer ${
                showSightRanges
                  ? 'bg-[#F5B700]/15 text-[#F5B700] border-[#F5B700]/45'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
              title="Show hero vision rings"
            >
              <Radar className="w-3 h-3" />
              Sight
            </button>

            <button
              type="button"
              onClick={() => setShowCreeps((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold border cursor-pointer ${
                showCreeps
                  ? 'bg-amber-500/18 text-amber-200 border-amber-400/50'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
              title="Toggle all 16 Sanctum Island creeps"
            >
              Creeps (16)
            </button>

            <button
              type="button"
              onClick={() => setShowEventZones((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold border cursor-pointer ${
                showEventZones
                  ? 'bg-emerald-500/18 text-emerald-200 border-emerald-400/50'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
              title="Toggle event objective callout rings"
            >
              Zones
            </button>
          </div>

          {/* Cluster B: Map & Arrow Editors (All Presentation & Board Editing Tools Together!) */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#0A0E17] px-2 py-1 border border-slate-800/90">
            <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 pr-1">
              Board &amp; Arrows:
            </span>
            <button
              type="button"
              onClick={() => {
                setEditMapLayoutMode((v) => !v);
                setDrawArrowMode(false);
                setEditArrowsMode(false);
                setPickClashMode(false);
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-bold border cursor-pointer ${
                editMapLayoutMode
                  ? 'bg-[#F5B700]/22 text-[#F5B700] border-[#F5B700]/65'
                  : 'bg-[#0D1320] text-slate-300 border-slate-800 hover:text-[#F5B700]'
              }`}
              title="Drag any Creep or Turret to adjust position, or click to Kill/Destroy/Revive"
            >
              <Move className="w-3 h-3" />
              Edit Creeps/Turrets
            </button>

            <button
              type="button"
              onClick={() => {
                setShowArrowStudio((v) => {
                  const next = !v;
                  if (!next) {
                    setDrawArrowMode(false);
                    setEditArrowsMode(false);
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-bold border cursor-pointer ${
                showArrowStudio || drawArrowMode || editArrowsMode
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60'
                  : 'bg-[#0D1320] text-slate-300 border-slate-800 hover:text-emerald-300'
              }`}
              title="Adjust hero arrows, draw custom coaching arrows & toggle Presentation Mode"
            >
              <Compass className="w-3 h-3" />
              Arrows Studio
              {customArrows.length > 0 && (
                <span className="font-mono-num text-[9px] px-1 rounded bg-emerald-500/25">
                  {customArrows.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowAllyArrows((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold border cursor-pointer ${
                showAllyArrows
                  ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/45'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
              title="Show/Hide Ally arrows"
            >
              <Eye className="w-3 h-3" />
              Ally
            </button>
            <button
              type="button"
              onClick={() => setShowEnemyArrows((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold border cursor-pointer ${
                showEnemyArrows
                  ? 'bg-[#FF2A5F]/15 text-[#FF2A5F] border-[#FF2A5F]/45'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
              title="Show/Hide Enemy arrows"
            >
              <Eye className="w-3 h-3" />
              Enemy
            </button>
            <button
              type="button"
              onClick={() => setDragAnyHero((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold border cursor-pointer ${
                dragAnyHero || branchModeActive
                  ? 'bg-violet-500/18 text-violet-300 border-violet-400/50'
                  : 'bg-[#0D1320] text-slate-400 border-slate-800'
              }`}
              title="Allow dragging any of the 10 heroes"
            >
              {dragAnyHero || branchModeActive ? 'Drag: All 10' : 'Drag: My Hero'}
            </button>
          </div>
        </div>

        {/* Continuous Range Scrubber Slider */}
        <div className="space-y-1.5">
          <input
            type="range"
            min={0}
            max={MAX_MATCH_TIME_SEC}
            step={1}
            value={Math.round(timeSec)}
            onChange={(e) => {
              setPlayback('paused');
              setTimeSec(Number(e.target.value));
            }}
            aria-label="Match Timeline Scrubber (Seconds)"
            className="w-full accent-[#00E5FF] cursor-pointer h-2 bg-slate-800 rounded-lg"
          />

          {/* 7 Event Quick-Jump Pills */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
            {STRATEGY_EVENTS_META.map((ev, idx) => {
              const win = EVENT_TIME_WINDOWS.find((w) => w.id === ev.id)!;
              const active = snapshot.activeEventId === ev.id;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => {
                    setPlayback('paused');
                    setTimeSec(win.anchorSec);
                    setActiveScenarioId(null);
                  }}
                  className={`text-left rounded-lg px-2 py-1.5 border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#F5B700]/18 border-[#F5B700]/70 text-white'
                      : 'bg-[#0D1320] border-slate-800 text-slate-400 hover:text-white hover:border-slate-600'
                  }`}
                >
                  <div className="font-mono-num text-[9.5px] font-bold text-[#00E5FF]">
                    {idx + 1}. {ev.timeRange}
                  </div>
                  <div className="font-display font-bold text-xs truncate">
                    {ev.shortLabel}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 8 One-Click Replay Scenarios (Including Wave-Clear, Camp-Clear, Cross-Map Trade & Bush Traps!) */}
          <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                <Sparkles className="w-3 h-3" />
                Tactical Replay Scenarios (Assumes Wave Clear, Camp Clear, Trades &amp; Traps)
              </span>
              {activeScenarioPreset && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveScenarioId(null);
                    handleClearAllBranches();
                    handleReviveAllObjects();
                  }}
                  className="text-[10px] font-bold text-slate-400 hover:text-[#00E5FF] cursor-pointer"
                >
                  Reset Scenario
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-1.5">
              {MAP_REPLAY_SCENARIOS.map((sc) => {
                const active = activeScenarioId === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => handleApplyReplayScenario(sc)}
                    title={`${sc.name}: ${sc.description}`}
                    className={`text-left rounded-lg px-2 py-1.5 border transition-all cursor-pointer ${
                      active
                        ? 'bg-emerald-500/18 border-emerald-400/70 text-white shadow-[0_0_12px_rgba(16,185,129,0.16)]'
                        : 'bg-[#0A0E17] border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    <div className="font-mono-num text-[9px] font-bold text-[#F5B700] truncate">
                      {sc.tag}
                    </div>
                    <div className="font-display font-bold text-[11px] truncate">
                      {sc.shortName}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Map Editor Sub-Bar (Draggable & Killable Creeps + Turrets!) */}
          {editMapLayoutMode && (
            <div className="rounded-lg bg-[#F5B700]/10 border border-[#F5B700]/45 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-amber-100">
                <strong className="text-[#F5B700]">Map Editor Active:</strong> Drag any of the 16 Creeps or 18 Turrets to adjust its exact spot (auto-saved!).{' '}
                <strong>Click</strong> any Creep or Turret to Kill / Destroy / Revive it.
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {killedOverrideCount > 0 && (
                  <button
                    type="button"
                    onClick={handleReviveAllObjects}
                    className="px-2 py-1 rounded-md text-[10.5px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 cursor-pointer"
                  >
                    Revive All ({killedOverrideCount})
                  </button>
                )}
                {customPosCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetMapPositions}
                    className="px-2 py-1 rounded-md text-[10.5px] font-bold bg-[#0A0E17] text-slate-200 border border-slate-600 hover:border-[#FF2A5F] hover:text-[#FF2A5F] cursor-pointer"
                  >
                    Reset Positions ({customPosCount})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditMapLayoutMode(false)}
                  className="px-2.5 py-1 rounded-md text-[10.5px] font-bold bg-[#F5B700] text-[#0A0E17] cursor-pointer"
                >
                  Done Editing
                </button>
              </div>
            </div>
          )}

          {/* Controllable & Adjustable Presentation Arrows Studio Bar */}
          {showArrowStudio && (
            <div className="rounded-lg bg-[#0B1422] border border-emerald-400/45 px-3 py-2.5 space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditArrowsMode((v) => !v);
                      setDrawArrowMode(false);
                      setEditMapLayoutMode(false);
                    }}
                    className={`px-2.5 py-1 rounded-md font-bold border cursor-pointer ${
                      editArrowsMode
                        ? 'bg-[#00E5FF]/22 text-[#00E5FF] border-[#00E5FF]/60'
                        : 'bg-[#0A0E17] text-slate-300 border-slate-700 hover:text-white'
                    }`}
                  >
                    {editArrowsMode ? '✓ Reshaping Hero & Custom Arrows' : 'Adjust / Bend Arrows'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDrawArrowMode((v) => !v);
                      setEditArrowsMode(false);
                      setEditMapLayoutMode(false);
                      setPickClashMode(false);
                    }}
                    className={`px-2.5 py-1 rounded-md font-bold border cursor-pointer ${
                      drawArrowMode
                        ? 'bg-emerald-500 text-[#0A0E17] border-emerald-400'
                        : 'bg-[#0A0E17] text-emerald-300 border-emerald-500/45 hover:bg-emerald-500/15'
                    }`}
                  >
                    {drawArrowMode ? 'Drawing (Drag On Map)...' : '+ Draw Custom Arrow'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setPresentationMode((v) => !v)}
                    className={`px-2 py-1 rounded-md font-bold border cursor-pointer ${
                      presentationMode
                        ? 'bg-violet-500/25 text-violet-200 border-violet-400/60'
                        : 'bg-[#0A0E17] text-slate-300 border-slate-700 hover:text-white'
                    }`}
                    title="Clean presentation canvas mode (hides bottom shortcut clutter)"
                  >
                    {presentationMode ? '✓ Presentation Clean' : 'Presentation Mode'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {Object.keys(heroArrowOverrides).length > 0 && (
                    <button
                      type="button"
                      onClick={() => setHeroArrowOverrides({})}
                      className="px-2 py-1 rounded text-[10px] font-bold bg-[#0A0E17] text-slate-300 border border-slate-700 hover:text-white cursor-pointer"
                    >
                      Reset Hero Arrows
                    </button>
                  )}
                  {customArrows.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setCustomArrows((prev) => prev.slice(0, -1))}
                        className="px-2 py-1 rounded text-[10px] font-bold bg-[#0A0E17] text-slate-300 border border-slate-700 hover:text-white cursor-pointer"
                      >
                        Undo Arrow
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomArrows([])}
                        className="px-2 py-1 rounded text-[10px] font-bold bg-[#FF2A5F]/15 text-rose-200 border border-[#FF2A5F]/40 cursor-pointer"
                      >
                        Clear All ({customArrows.length})
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-slate-800/80">
                {/* Tone Picker */}
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-slate-400 font-bold uppercase">Color:</span>
                  {(
                    [
                      { id: 'ally', label: 'Ally', cls: 'bg-[#00E5FF]/20 text-[#00E5FF] border-[#00E5FF]/60' },
                      { id: 'enemy', label: 'Enemy', cls: 'bg-[#FF2A5F]/20 text-rose-200 border-[#FF2A5F]/60' },
                      { id: 'objective', label: 'Win Play', cls: 'bg-[#F5B700]/20 text-[#F5B700] border-[#F5B700]/60' },
                      { id: 'clear', label: 'Clear/Split', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDrawArrowTone(t.id)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                        drawArrowTone === t.id
                          ? t.cls
                          : 'bg-[#0A0E17] text-slate-400 border-slate-800'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* Style Toggles */}
                <button
                  type="button"
                  onClick={() => setDrawArrowDashed((v) => !v)}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                    drawArrowDashed
                      ? 'bg-slate-700 text-white border-slate-500'
                      : 'bg-[#0A0E17] text-slate-400 border-slate-800'
                  }`}
                >
                  {drawArrowDashed ? 'Dashed' : 'Solid'}
                </button>

                <button
                  type="button"
                  onClick={() => setArrowSettings((s) => ({ ...s, curved: !s.curved }))}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                    arrowSettings.curved
                      ? 'bg-cyan-500/18 text-cyan-200 border-cyan-400/50'
                      : 'bg-[#0A0E17] text-slate-400 border-slate-800'
                  }`}
                >
                  {arrowSettings.curved ? 'Curved' : 'Straight'}
                </button>

                {/* Thickness & Opacity Sliders */}
                <label className="inline-flex items-center gap-1.5 text-[10px] text-slate-300">
                  Size
                  <input
                    type="range"
                    min={70}
                    max={180}
                    value={Math.round(arrowSettings.widthScale * 100)}
                    onChange={(e) =>
                      setArrowSettings((s) => ({ ...s, widthScale: Number(e.target.value) / 100 }))
                    }
                    className="w-16 accent-[#00E5FF] cursor-pointer"
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 text-[10px] text-slate-300">
                  Opacity
                  <input
                    type="range"
                    min={35}
                    max={100}
                    value={Math.round(arrowSettings.opacity * 100)}
                    onChange={(e) =>
                      setArrowSettings((s) => ({ ...s, opacity: Number(e.target.value) / 100 }))
                    }
                    className="w-16 accent-[#F5B700] cursor-pointer"
                  />
                </label>

                {/* Optional Callout Label for Drawn Arrow */}
                <input
                  type="text"
                  value={drawArrowLabel}
                  onChange={(e) => setDrawArrowLabel(e.target.value)}
                  placeholder='Arrow label (e.g. "Clear & Dive")'
                  maxLength={24}
                  className="px-2 py-0.5 rounded bg-[#0A0E17] border border-slate-700 text-[10.5px] text-white w-44 focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Main Workspace: Left Interactive Map + Economy/Speed | Right 3-Tab Tactical Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left 7 Cols */}
        <div className="lg:col-span-7 space-y-3.5">
          <TacticalMapBoard
            snapshot={snapshot}
            mapVariant={mapVariant}
            allySide={allySide}
            mapBgMode={mapBgMode}
            customMapImageUrl={customMapImageUrl}
            customMapOpacity={customMapOpacity}
            showAllyArrows={showAllyArrows}
            showEnemyArrows={showEnemyArrows}
            showSightRanges={showSightRanges}
            showSkillRanges={showSkillRanges}
            fogOfWar={fogOfWar}
            showAmbushHeatmap={showAmbushHeatmap}
            showCreeps={showCreeps}
            showEventZones={showEventZones}
            dragAnyHero={dragAnyHero}
            branchModeActive={branchModeActive}
            clashResult={clashResult}
            pickClashMode={pickClashMode}
            selectedPlacementKey={selectedHeroKey}
            svgRefExternal={mapSvgRef}
            editMapLayoutMode={editMapLayoutMode}
            onMoveCreep={handleMoveCreep}
            onToggleCreepAlive={handleToggleCreepAlive}
            onMoveTurret={handleMoveTurret}
            onToggleTurretStanding={handleToggleTurretStanding}
            arrowSettings={arrowSettings}
            heroArrowOverrides={heroArrowOverrides}
            editArrowsMode={editArrowsMode}
            drawArrowMode={drawArrowMode}
            drawArrowTone={drawArrowTone}
            drawArrowDashed={drawArrowDashed}
            drawArrowLabel={drawArrowLabel}
            customArrows={customArrows}
            onUpdateHeroArrow={(heroKey, patch) =>
              setHeroArrowOverrides((prev) => ({
                ...prev,
                [heroKey]: { ...(prev[heroKey] ?? {}), ...patch },
              }))
            }
            onAddCustomArrow={(arrow) => setCustomArrows((prev) => [...prev, arrow])}
            onUpdateCustomArrow={(id, patch) =>
              setCustomArrows((prev) =>
                prev.map((a) => (a.id === id ? { ...a, ...patch } : a))
              )
            }
            onDeleteCustomArrow={(id) =>
              setCustomArrows((prev) => prev.filter((a) => a.id !== id))
            }
            presentationMode={presentationMode}
            onSelectPlacement={setSelectedHeroKey}
            onDragHero={handleDragHero}
            onDragEndHero={handleDragEndHero}
            onClearDrag={clearExperimentalDrag}
            onPickMapPoint={(pt) => handleTriggerQuickClash(pt)}
          />

          {/* Selected Hero Live Skills, Built Items & Cooldown Scenario Inspector + Wave/Jungle Controls */}
          <div className="hud-panel rounded-xl p-3.5 border border-[#00E5FF]/25 space-y-3">
            {/* Selected Hero Tactical Strip */}
            {inspectedHero && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {inspectedHero.hero && (
                      <HeroAvatar
                        hero={inspectedHero.hero}
                        size="sm"
                        ringColor={
                          inspectedHero.isUserHero
                            ? '#F5B700'
                            : inspectedHero.side === allySide
                              ? '#00E5FF'
                              : '#FF2A5F'
                        }
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display font-bold text-sm text-white">
                          {inspectedHero.hero ? inspectedHero.hero.name : inspectedHero.lane}
                        </span>
                        <span
                          className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${LANE_COLORS[inspectedHero.lane]}`}
                        >
                          {inspectedHero.lane}
                        </span>
                        <span className="font-mono-num text-[10.5px] font-bold text-cyan-300">
                          Lv.{inspectedHero.level}
                        </span>
                        <span className="font-mono-num text-[10.5px] font-bold text-emerald-300">
                          {inspectedHero.movement.effectiveMs} MS
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {inspectedHero.movement.kitNote} · Poke {inspectedHero.skillRangeRadius}u · Engage{' '}
                        {inspectedHero.engageRangeRadius ?? inspectedHero.skillRangeRadius}u
                        {inspectedHero.combat ? ` · ${inspectedHero.combat.rangeTier}` : ''}
                      </div>
                    </div>
                  </div>

                  {/* Interactive Cooldown Scenario Toggles (Ult / Spell / Key Item Active) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleHeroFlag(inspectedHero.key, 'ultDown')}
                      className={`px-2 py-1 rounded-md text-[10.5px] font-mono-num font-bold border cursor-pointer ${
                        inspectedHero.scenarioFlags.ultDown
                          ? 'bg-[#FF2A5F]/20 text-rose-200 border-[#FF2A5F]/60'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                      }`}
                      title="Toggle whether this hero's Ultimate is available or on cooldown in this scenario"
                    >
                      Ult: {inspectedHero.scenarioFlags.ultDown ? 'ON CD' : 'READY'}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleHeroFlag(inspectedHero.key, 'spellDown')}
                      className={`px-2 py-1 rounded-md text-[10.5px] font-mono-num font-bold border cursor-pointer ${
                        inspectedHero.scenarioFlags.spellDown
                          ? 'bg-[#FF2A5F]/20 text-rose-200 border-[#FF2A5F]/60'
                          : 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/40'
                      }`}
                      title="Toggle whether this hero's Battle Spell is ready or on cooldown"
                    >
                      {inspectedHero.battleSpell.split(' ')[0]}:{' '}
                      {inspectedHero.scenarioFlags.spellDown ? 'CD' : 'UP'}
                    </button>

                    {inspectedHero.keyItemActive && (
                      <button
                        type="button"
                        onClick={() =>
                          toggleHeroFlag(inspectedHero.key, 'itemActiveDown')
                        }
                        className={`px-2 py-1 rounded-md text-[10.5px] font-mono-num font-bold border cursor-pointer ${
                          inspectedHero.scenarioFlags.itemActiveDown
                            ? 'bg-[#FF2A5F]/20 text-rose-200 border-[#FF2A5F]/60'
                            : 'bg-[#F5B700]/18 text-[#F5B700] border-[#F5B700]/50'
                        }`}
                        title={`Toggle ${inspectedHero.keyItemActive} passive/active availability`}
                      >
                        {inspectedHero.keyItemActive}:{' '}
                        {inspectedHero.scenarioFlags.itemActiveDown ? 'CD' : 'UP'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Signature Skill Combo, CC & Preferred Terrain */}
                {inspectedHero.combat && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] rounded-lg bg-[#0D1320]/90 border border-slate-800/90 px-2.5 py-1.5">
                    <span className="inline-flex items-center gap-1 text-[#00E5FF] font-bold uppercase text-[9.5px] shrink-0">
                      <Zap className="w-3 h-3" />
                      Combo:
                    </span>
                    <span className="text-slate-200 font-medium">
                      {inspectedHero.combat.signatureCombo}
                    </span>
                    <span className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-bold">
                      {inspectedHero.combat.comboBurstSec}s burst
                    </span>
                    {inspectedHero.combat.ccType !== 'None' && (
                      <span
                        className={`font-mono-num text-[9.5px] px-1.5 py-0.5 rounded font-bold border ${
                          inspectedHero.combat.ccType === 'Suppress'
                            ? 'bg-[#FF2A5F]/20 text-rose-200 border-[#FF2A5F]/50'
                            : 'bg-purple-500/15 text-purple-200 border-purple-400/40'
                        }`}
                      >
                        {inspectedHero.combat.ccType} {inspectedHero.combat.ccDurationSec}s
                      </span>
                    )}
                    <span className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                      Best: {inspectedHero.combat.preferredTerrain}
                    </span>
                  </div>
                )}

                {/* Live Built Items at Current Match Minute */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                  <span className="inline-flex items-center gap-1 text-slate-400 font-semibold">
                    <Layers className="w-3 h-3 text-[#F5B700]" />
                    Built @ {formatMatchClock(timeSec)}:
                  </span>
                  {inspectedHero.liveItems.length === 0 ? (
                    <span className="text-slate-500 italic">Starting Boots / Components</span>
                  ) : (
                    inspectedHero.liveItems.map((item, idx) => (
                      <span
                        key={`${inspectedHero.key}-it-${idx}`}
                        className={`px-2 py-0.5 rounded border font-semibold ${
                          item === inspectedHero.keyItemActive
                            ? 'bg-[#F5B700]/15 text-[#F5B700] border-[#F5B700]/45'
                            : 'bg-[#0D1320] text-slate-200 border-slate-700'
                        }`}
                      >
                        {item}
                      </span>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Jungle Lv.4 Clear Race & 3-Lane Wave Priority Strip */}
            <div className="pt-2.5 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px]">
              {/* Jungle Opening Start & Lv.4 Race */}
              <div className="rounded-lg bg-[#0D1320] border border-slate-800 p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                    Jungle Lv.4 Race &amp; Start Buff
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setBlueJungleStart((s) => (s === 'purple' ? 'orange' : 'purple'))
                      }
                      className="px-1.5 py-0.5 rounded bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40 text-[9.5px] font-mono-num font-bold cursor-pointer"
                      title="Toggle Blue Jungler opening buff"
                    >
                      B: {blueJungleStart === 'purple' ? 'P-Start' : 'O-Start'} (
                      {formatMatchClock(snapshot.jungleRace.blueLv4Sec)})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRedJungleStart((s) => (s === 'purple' ? 'orange' : 'purple'))
                      }
                      className="px-1.5 py-0.5 rounded bg-[#FF2A5F]/15 text-rose-200 border border-[#FF2A5F]/40 text-[9.5px] font-mono-num font-bold cursor-pointer"
                      title="Toggle Red Jungler opening buff"
                    >
                      R: {redJungleStart === 'purple' ? 'P-Start' : 'O-Start'} (
                      {formatMatchClock(snapshot.jungleRace.redLv4Sec)})
                    </button>
                  </div>
                </div>
                <p className="text-[10px] text-slate-300 leading-snug">
                  {snapshot.jungleRace.note}
                </p>
              </div>

              {/* Interactive 3-Lane Wave Priority Control */}
              <div className="rounded-lg bg-[#0D1320] border border-slate-800 p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                    <Waves className="w-3 h-3" />
                    Lane Wave Priority (Click To Cycle)
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['EXP', 'Mid', 'Gold'] as const).map((ln) => {
                    const state = wavePriority[ln];
                    return (
                      <button
                        key={`wave-${ln}`}
                        type="button"
                        onClick={() => cycleWavePriority(ln)}
                        className={`px-2 py-1 rounded border text-[10px] font-bold cursor-pointer transition-colors ${
                          state === 'pushing'
                            ? 'bg-emerald-500/18 text-emerald-300 border-emerald-400/50'
                            : state === 'crashing'
                              ? 'bg-[#FF2A5F]/18 text-rose-200 border-[#FF2A5F]/55'
                              : 'bg-[#0A0E17] text-slate-300 border-slate-700 hover:text-white'
                        }`}
                        title="Cycle between Even, Pushing Enemy Turret, and Crashing Allied Turret (affects AI Split-Push & Defend!)"
                      >
                        {ln}: {state === 'pushing' ? 'PUSH' : state === 'crashing' ? 'CRASH' : 'EVEN'}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Live Economy, Turrets & Estimated Hero Movement Speed */}
          <div className="hud-panel rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-[#F5B700]" />
                <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-wider text-white">
                  Live Economy, Turrets &amp; Movement Speed @ {formatMatchClock(timeSec)}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs font-bold">
                <span className="text-[#00E5FF]">
                  Blue {(snapshot.blueTotalGold / 1000).toFixed(1)}k ({blueTurretsUp}/9T)
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10.5px] ${
                    blueGoldDiff >= 0
                      ? 'bg-[#00E5FF]/15 text-[#00E5FF]'
                      : 'bg-[#FF2A5F]/15 text-[#FF2A5F]'
                  }`}
                >
                  {blueGoldDiff >= 0
                    ? `+${blueGoldDiff.toLocaleString()}g`
                    : `${blueGoldDiff.toLocaleString()}g`}
                </span>
                <span className="text-[#FF2A5F]">
                  Red {(snapshot.redTotalGold / 1000).toFixed(1)}k ({redTurretsUp}/9T)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                {
                  title: `My Team (${allySide === 'blue' ? 'Blue' : 'Red'})`,
                  list: allyHeroesSim,
                  accent: '#00E5FF',
                },
                {
                  title: `Enemy Team (${allySide === 'blue' ? 'Red' : 'Blue'})`,
                  list: enemyHeroesSim,
                  accent: '#FF2A5F',
                },
              ].map((team) => (
                <div key={team.title} className="space-y-1.5">
                  <div
                    className="text-[10px] font-bold uppercase tracking-widest"
                    style={{ color: team.accent }}
                  >
                    {team.title}
                  </div>
                  {team.list.map((h) => (
                    <div
                      key={`econ-${h.key}`}
                      title={`Speed Breakdown: Base ${h.movement.baseMs} + Boots/Items ${h.movement.bootsMs} + Kit ${h.movement.kitBonusMs} + Map ${h.movement.mapBonusMs} = ${h.movement.effectiveMs} eff. MS (${h.movement.kitNote})`}
                      className={`rounded-lg px-2.5 py-1.5 border flex items-center gap-2 ${
                        h.isUserHero || h.isDragged || h.isBranchControlled
                          ? 'bg-[#F5B700]/[0.08] border-[#F5B700]/55'
                          : 'bg-[#0D1320] border-slate-800/90'
                      }`}
                    >
                      {h.hero ? (
                        <HeroAvatar
                          hero={h.hero}
                          size="xs"
                          ringColor={h.isUserHero ? '#F5B700' : team.accent}
                        />
                      ) : (
                        <div className="w-7 h-7 rounded bg-slate-800 flex items-center justify-center text-slate-400">
                          <LaneIcon lane={h.lane} className="w-3.5 h-3.5" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1 text-xs">
                          <span className="font-semibold text-white truncate">
                            {h.hero ? h.hero.name : h.lane}
                            {h.isUserHero && (
                              <span className="ml-1 text-[9px] font-extrabold text-[#F5B700]">
                                (YOU)
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="inline-flex items-center gap-0.5 font-mono-num text-[10px] font-bold text-emerald-300">
                              <Gauge className="w-2.5 h-2.5" />
                              {h.movement.effectiveMs}
                            </span>
                            <span className="font-mono-num text-[11px] font-bold text-[#F5B700]">
                              {h.gold.toLocaleString()}g
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="font-mono-num text-[9.5px] font-bold px-1 rounded bg-slate-800 text-cyan-300">
                            Lv.{h.level}
                          </span>
                          <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-[#00E5FF] to-emerald-400 transition-all duration-150"
                              style={{ width: `${h.expToNextPct}%` }}
                            />
                          </div>
                          <span className="font-mono-num text-[9.5px] text-slate-400 shrink-0">
                            {h.itemsCompleted}/6 · {h.battleSpell.split(' ')[0]}
                          </span>
                        </div>
                        <div className="text-[9.5px] text-slate-500 truncate mt-0.5">
                          {h.movement.kitNote}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right 5 Cols: Clean 3-Tab Tactical Console */}
        <div className="lg:col-span-5 space-y-3">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#0B101D] p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => setConsoleTab('sandbox')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                consoleTab === 'sandbox'
                  ? 'bg-[#F5B700]/18 text-[#F5B700] border border-[#F5B700]/55'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Brain className="w-3.5 h-3.5" />
              <span>What-If &amp; AI</span>
            </button>
            <button
              type="button"
              onClick={() => setConsoleTab('clash')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                consoleTab === 'clash'
                  ? 'bg-emerald-500/18 text-emerald-300 border border-emerald-400/55'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>Clash &amp; Retri</span>
            </button>
            <button
              type="button"
              onClick={() => setConsoleTab('playbook')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                consoleTab === 'playbook'
                  ? 'bg-[#00E5FF]/18 text-[#00E5FF] border border-[#00E5FF]/55'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Orders &amp; Playbooks</span>
            </button>
          </div>

          {/* TAB 1: MULTI-HERO WHAT-IF + AUTONOMOUS HAPPENINGS + OPTIONAL AI SHOTCALLER */}
          {consoleTab === 'sandbox' && (
            <div className="space-y-3">
              {/* Optional Live Gemini AI MPL Shotcaller Card */}
              {aiShotcall && (
                <div className="hud-panel rounded-xl p-3.5 border border-violet-400/60 bg-gradient-to-br from-violet-950/55 via-[#0B1222] to-cyan-950/35 space-y-2 text-[11px]">
                  <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-violet-400/25">
                    <div>
                      <div className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[#F5B700]">
                        <Sparkles className="w-3 h-3" />
                        AI MPL Shotcaller ({aiShotcall.data.modelUsed})
                      </div>
                      <div className="font-display font-bold text-sm text-white mt-0.5">
                        {aiShotcall.data.headline}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAiShotcall(null)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                      aria-label="Close AI Shotcaller"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {aiShotcall.notice && (
                    <div className="text-[10px] text-amber-300">{aiShotcall.notice}</div>
                  )}
                  <div className="rounded-lg bg-[#0A0E17]/85 border border-[#00E5FF]/35 p-2 text-cyan-100 leading-snug">
                    <strong className="text-[#00E5FF]">Next 30s Call: </strong>
                    {aiShotcall.data.next30sCall}
                  </div>
                  <div className="rounded-lg bg-[#0A0E17]/85 border border-emerald-400/35 p-2 text-emerald-100 leading-snug">
                    <strong className="text-emerald-300">Wave Clear vs Objective: </strong>
                    {aiShotcall.data.waveClearVsObjective}
                  </div>
                  <div className="rounded-lg bg-[#0A0E17]/85 border border-[#FF2A5F]/35 p-2 text-rose-100 leading-snug">
                    <strong className="text-[#FF2A5F]">Bush &amp; Trap Alert: </strong>
                    {aiShotcall.data.bushAndTrapWarning}
                  </div>
                  <div className="rounded-lg bg-[#0A0E17]/85 border border-[#F5B700]/35 p-2 text-amber-100 leading-snug">
                    <strong className="text-[#F5B700]">Teamfight Execution: </strong>
                    {aiShotcall.data.teamfightExecution}
                  </div>
                </div>
              )}

              {/* Multi-Hero What-If Control & Comparison Card */}
              <div className="hud-panel rounded-xl p-4 border border-[#F5B700]/45 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <GitBranch className="w-4 h-4 text-[#F5B700]" />
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                      Multi-Hero What-If Controller
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!branchModeActive ? (
                      <button
                        type="button"
                        onClick={handleStartWhatIfBranch}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#F5B700] text-[#0A0E17] hover:brightness-110 cursor-pointer"
                      >
                        Enable What-If @ {formatMatchClock(timeSec)}
                      </button>
                    ) : (
                      <>
                        {snapshot.whatIfComparison && (
                          <button
                            type="button"
                            onClick={() => {
                              setTimeSec(snapshot.whatIfComparison!.startSec);
                              setPlayback('forward');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Play
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleClearAllBranches}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold bg-slate-800 text-slate-300 hover:text-[#FF2A5F] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Clear All
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {!snapshot.whatIfComparison ? (
                  <p className="text-[11.5px] text-slate-300 leading-relaxed">
                    Click <strong className="text-[#F5B700]">Enable What-If</strong> (or drag any hero ball directly) to reposition{' '}
                    <strong className="text-white">any ally or enemy hero</strong> across timestamps. Every uncontrolled hero automatically recalculates and moves toward their{' '}
                    <strong className="text-cyan-300">highest-probability reaction</strong> using their skills, passive movement speed, and vision.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {/* Controlled Hero Chips (click to jump, × to release individual hero) */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {snapshot.whatIfComparison.heroPaths.map((hp) => {
                        const heroObj = snapshot.heroes.find((h) => h.key === hp.heroKey);
                        const label = heroObj?.hero?.name ?? heroObj?.lane ?? hp.heroKey;
                        const isAlly = hp.side === allySide;
                        return (
                          <span
                            key={`ctrl-${hp.heroKey}`}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                              hp.isUserHero
                                ? 'bg-[#F5B700]/18 text-[#F5B700] border-[#F5B700]/55'
                                : isAlly
                                  ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/50'
                                  : 'bg-[#FF2A5F]/15 text-rose-200 border-[#FF2A5F]/50'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setPlayback('paused');
                                setTimeSec(hp.waypoints[0].timeSec);
                                setSelectedHeroKey(hp.heroKey);
                              }}
                              className="cursor-pointer hover:underline"
                              title="Jump to start of this hero's What-If path"
                            >
                              {label} ({hp.waypoints.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => removeHeroBranch(hp.heroKey)}
                              className="opacity-75 hover:opacity-100 cursor-pointer"
                              title={`Release ${label} back to autonomous AI`}
                              aria-label={`Remove ${label} branch`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        );
                      })}
                    </div>

                    {/* Side-by-Side Comparison Metrics */}
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-lg bg-[#0D1320] border border-slate-800 p-2">
                        <div className="text-[9.5px] uppercase text-slate-400">Gold Swing</div>
                        <div
                          className={`font-mono-num text-sm font-extrabold ${
                            snapshot.whatIfComparison.goldSwing >= 0
                              ? 'text-[#10B981]'
                              : 'text-[#FF2A5F]'
                          }`}
                        >
                          {snapshot.whatIfComparison.goldSwing >= 0 ? '+' : ''}
                          {snapshot.whatIfComparison.goldSwing}g
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#0D1320] border border-slate-800 p-2">
                        <div className="text-[9.5px] uppercase text-slate-400">Win Prob Δ</div>
                        <div
                          className={`font-mono-num text-sm font-extrabold ${
                            snapshot.whatIfComparison.winProbDelta >= 0
                              ? 'text-[#00E5FF]'
                              : 'text-[#FF2A5F]'
                          }`}
                        >
                          {snapshot.whatIfComparison.winProbDelta >= 0 ? '+' : ''}
                          {snapshot.whatIfComparison.winProbDelta}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#0D1320] border border-slate-800 p-2">
                        <div className="text-[9.5px] uppercase text-slate-400">Risk vs Orig</div>
                        <div className="font-mono-num text-xs font-extrabold text-slate-200 mt-0.5">
                          <span
                            className={
                              snapshot.whatIfComparison.branchRiskPct >
                              snapshot.whatIfComparison.originalRiskPct + 8
                                ? 'text-[#FF2A5F]'
                                : 'text-emerald-300'
                            }
                          >
                            {snapshot.whatIfComparison.branchRiskPct}%
                          </span>{' '}
                          <span className="text-slate-500">
                            vs {snapshot.whatIfComparison.originalRiskPct}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      className={`rounded-lg p-2.5 border text-[11.5px] leading-snug ${
                        snapshot.whatIfComparison.verdict === 'better'
                          ? 'bg-emerald-500/12 border-emerald-400/45 text-emerald-100'
                          : snapshot.whatIfComparison.verdict === 'risky'
                            ? 'bg-[#FF2A5F]/12 border-[#FF2A5F]/45 text-rose-100'
                            : 'bg-[#0D1320] border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="font-bold text-[#F5B700] text-[10.5px] uppercase mb-0.5">
                        {snapshot.whatIfComparison.tradeCallout}
                      </div>
                      {snapshot.whatIfComparison.summary}
                    </div>
                  </div>
                )}
              </div>

              {/* Highest-Probability Autonomous Happenings & Enemy Mentality AI */}
              <div className="hud-panel rounded-xl p-4 border border-slate-700/80 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Brain className="w-4 h-4 text-[#00E5FF]" />
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                      Predicted Happenings &amp; Mentality AI
                    </h3>
                  </div>
                  {snapshot.feedback.active && (
                    <button
                      type="button"
                      onClick={clearExperimentalDrag}
                      className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-300 hover:text-[#00E5FF] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset Drag
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {ENEMY_MENTALITY_META.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setEnemyMentality(m.id)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border text-left transition-all cursor-pointer ${
                        enemyMentality === m.id
                          ? 'bg-[#FF2A5F]/18 text-rose-200 border-[#FF2A5F]/55'
                          : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-white'
                      }`}
                      title={m.description}
                    >
                      {m.shortLabel}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-[#0D1320] border border-slate-800 p-2">
                    <div className="text-[9.5px] uppercase text-slate-400">Gank Risk</div>
                    <div
                      className={`font-mono-num text-base font-extrabold ${
                        snapshot.feedback.gankRiskPct >= 60
                          ? 'text-[#FF2A5F]'
                          : snapshot.feedback.gankRiskPct >= 35
                            ? 'text-[#F5B700]'
                            : 'text-[#10B981]'
                      }`}
                    >
                      {snapshot.feedback.gankRiskPct}%
                    </div>
                  </div>
                  <div
                    className="rounded-lg bg-[#0D1320] border border-slate-800 p-2"
                    title="Your chance to catch an enemy off-guard from Fog/Bushes right now"
                  >
                    <div className="text-[9.5px] uppercase text-slate-400">Trap Edge</div>
                    <div className="font-mono-num text-base font-extrabold text-[#00E5FF]">
                      {snapshot.feedback.ambushOpportunityPct}%
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#0D1320] border border-slate-800 p-2">
                    <div className="text-[9.5px] uppercase text-slate-400">GPM / EPM</div>
                    <div
                      className={`font-mono-num text-xs font-extrabold mt-1 ${
                        snapshot.feedback.goldRateDelta >= 0
                          ? 'text-[#10B981]'
                          : 'text-amber-300'
                      }`}
                    >
                      {snapshot.feedback.goldRateDelta >= 0 ? '+' : ''}
                      {snapshot.feedback.goldRateDelta}g /{' '}
                      {snapshot.feedback.expRateDelta >= 0 ? '+' : ''}
                      {snapshot.feedback.expRateDelta}xp
                    </div>
                  </div>
                </div>

                <div
                  className={`rounded-lg p-2.5 border text-xs leading-relaxed ${
                    snapshot.feedback.active
                      ? snapshot.feedback.isSpottedByEnemy &&
                        snapshot.feedback.gankRiskPct >= 60
                        ? 'bg-[#FF2A5F]/12 border-[#FF2A5F]/45 text-rose-100'
                        : 'bg-emerald-500/12 border-emerald-500/40 text-emerald-100'
                      : 'bg-[#0B101D] border-slate-800 text-slate-300'
                  }`}
                >
                  {snapshot.feedback.tacticalVerdict}
                </div>

                {/* Live Enemy Skill/Flicker Engage Threat & MS Chase/Escape Odds */}
                {snapshot.feedback.active &&
                  ((snapshot.feedback.inEnemyEngageRangeOf &&
                    snapshot.feedback.inEnemyEngageRangeOf.length > 0) ||
                    snapshot.feedback.msChaseSummary) && (
                    <div className="space-y-1.5 text-[10.5px]">
                      {snapshot.feedback.inEnemyEngageRangeOf &&
                        snapshot.feedback.inEnemyEngageRangeOf.length > 0 && (
                          <div className="rounded-lg bg-[#FF2A5F]/12 border border-[#FF2A5F]/45 px-2.5 py-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 font-bold uppercase text-[9.5px] text-[#FF2A5F]">
                              <AlertTriangle className="w-3 h-3" />
                              In Engage Range:
                            </span>
                            {snapshot.feedback.inEnemyEngageRangeOf.map((threat) => (
                              <span
                                key={`eng-threat-${threat}`}
                                className="px-1.5 py-0.5 rounded bg-[#0A0E17]/85 border border-[#FF2A5F]/50 text-rose-200 font-semibold"
                              >
                                {threat}
                              </span>
                            ))}
                          </div>
                        )}

                      {snapshot.feedback.msChaseSummary && (
                        <div className="rounded-lg bg-[#0D1320] border border-slate-700/80 px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <span className="text-slate-200 leading-snug">
                            <strong className="text-emerald-300">MS Escape / Chase: </strong>
                            {snapshot.feedback.msChaseSummary}
                          </span>
                          {typeof snapshot.feedback.escapeOddsPct === 'number' && (
                            <span
                              className={`font-mono-num text-[10.5px] font-extrabold px-1.5 py-0.5 rounded shrink-0 border ${
                                snapshot.feedback.escapeOddsPct >= 62
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/45'
                                  : snapshot.feedback.escapeOddsPct >= 42
                                    ? 'bg-[#F5B700]/15 text-[#F5B700] border-[#F5B700]/45'
                                    : 'bg-[#FF2A5F]/15 text-rose-200 border-[#FF2A5F]/50'
                              }`}
                            >
                              {snapshot.feedback.escapeOddsPct}% Escape
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                {/* Live Highest-Probability Autonomous Happenings Feed */}
                {snapshot.happenings.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      Highest-Probability Autonomous Happenings ({snapshot.happenings.length})
                    </div>
                    {snapshot.happenings.slice(0, 6).map((h, i) => {
                      const isAlly = h.side === allySide;
                      return (
                        <div
                          key={`hap-${h.heroKey}-${i}`}
                          className="rounded-lg bg-[#0D1320] border border-slate-800 px-2.5 py-2 text-[11px] space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 truncate">
                              <span
                                className={`font-bold ${
                                  isAlly ? 'text-[#00E5FF]' : 'text-[#FF2A5F]'
                                }`}
                              >
                                {h.heroName}
                              </span>
                              <span className="text-slate-500 mx-1">·</span>
                              <span className="font-semibold text-white">{h.actionLabel}</span>
                            </div>
                            <span
                              className={`font-mono-num font-extrabold shrink-0 ${
                                isAlly ? 'text-[#00E5FF]' : 'text-[#FF2A5F]'
                              }`}
                            >
                              {h.probability}%
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                            <span className="truncate">{h.reason}</span>
                            <span className="font-mono-num text-emerald-300 shrink-0">
                              {h.effectiveMs} MS · {h.etaSec}s
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Live Possible Scenarios — Always Assumes Clear Wave / Camp Clear vs Contest / Trap! */}
                <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                      {activeScenarioPreset
                        ? `Scenario Chances: ${activeScenarioPreset.shortName}`
                        : 'What Enemy Could Do Next (Incl. Wave/Camp Clear)'}
                    </div>
                  </div>
                  {activeScenarioPreset && (
                    <p className="text-[10.5px] text-amber-200/90 bg-[#F5B700]/[0.08] border border-[#F5B700]/30 rounded-lg px-2.5 py-1.5 leading-snug">
                      {activeScenarioPreset.clearAssumptionNote}
                    </p>
                  )}
                  <div className="space-y-1.5">
                    {liveScenarioChances.map((ch) => (
                      <div
                        key={ch.id}
                        className="rounded-lg bg-[#0D1320] border border-slate-800 px-2.5 py-2 space-y-1 text-[10.5px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white flex items-center gap-1.5 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono-num uppercase font-extrabold shrink-0 ${
                                ch.category === 'clear'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : ch.category === 'objective'
                                    ? 'bg-[#F5B700]/20 text-[#F5B700]'
                                    : ch.category === 'trade'
                                      ? 'bg-[#00E5FF]/20 text-[#00E5FF]'
                                      : 'bg-[#FF2A5F]/20 text-rose-200'
                              }`}
                            >
                              {ch.category}
                            </span>
                            <span className="truncate">{ch.label}</span>
                          </span>
                          <span className="font-mono-num font-extrabold text-emerald-300 shrink-0">
                            {ch.probabilityPct}%
                          </span>
                        </div>
                        <div className="text-slate-300 leading-snug">{ch.enemyAction}</div>
                        <div className="text-cyan-200 leading-snug">
                          <strong className="text-[#00E5FF]">Your Answer: </strong>
                          {ch.yourBestAnswer}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Plain-English Bush Trap Guide (Easy to Understand!) */}
                {showAmbushHeatmap && (
                  <div className="pt-2 border-t border-slate-800/80 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-rose-300">
                        <Flame className="w-3.5 h-3.5 text-[#FF2A5F]" />
                        Bush Trap Guide (Dark Bushes Where Enemy May Hide)
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#0A0E17] border border-slate-800 px-2.5 py-2 text-[10.5px] text-slate-300 leading-snug space-y-1">
                      <div>
                        <strong className="text-white">How to read the map badges:</strong> The % shows the chance an enemy is waiting inside a dark (unlit) bush right now.
                      </div>
                      <div className="flex flex-wrap gap-2 text-[10px]">
                        <span className="text-amber-300 font-bold">
                          ● CHECK 40–59%: Poke with a skill first
                        </span>
                        <span className="text-rose-300 font-bold">
                          ● TRAP 60%+: High danger — let Tank check first!
                        </span>
                      </div>
                    </div>
                    {topAmbushBushes.length === 0 ? (
                      <div className="text-[10.5px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-2.5 py-1.5">
                        All nearby bushes look safe right now — low trap risk!
                      </div>
                    ) : (
                      topAmbushBushes.map((b) => (
                        <div
                          key={b.id}
                          className="rounded-lg bg-[#FF2A5F]/[0.07] border border-[#FF2A5F]/35 px-2.5 py-2 text-[10.5px] space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-white">{b.label}</span>
                            <span className="font-mono-num font-extrabold text-[#FF2A5F] shrink-0">
                              {b.dangerPct >= 60 ? `TRAP ${b.dangerPct}%` : `CHECK ${b.dangerPct}%`}
                            </span>
                          </div>
                          {b.likelyAmbushers.length > 0 && (
                            <div className="text-rose-200 text-[10px]">
                              Likely hiding: <strong>{b.likelyAmbushers.join(', ')}</strong>
                            </div>
                          )}
                          <div className="text-slate-300 text-[10px]">
                            {b.dangerPct >= 60
                              ? 'Do NOT walk in alone — check with skill or send Tank/Roam first.'
                              : 'Caution — scout with a skill or take the safe path behind tower.'}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: CLICK-TO-SIMULATE TEAMFIGHT & RETRIBUTION CLASH CALCULATOR */}
          {consoleTab === 'clash' && (
            <div className="hud-panel rounded-xl p-4 border border-emerald-500/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Crosshair className="w-4 h-4 text-emerald-400" />
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                    Teamfight &amp; Retribution Clash Sim
                  </h3>
                </div>
                {clashResult && (
                  <button
                    type="button"
                    onClick={() => {
                      setClashPoint(null);
                      setPickClashMode(false);
                    }}
                    className="text-[10.5px] font-bold text-slate-400 hover:text-white cursor-pointer"
                  >
                    Clear Pin
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPickClashMode((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    pickClashMode
                      ? 'bg-[#FF2A5F] text-white border-[#FF2A5F]'
                      : 'bg-emerald-500/18 text-emerald-200 border-emerald-400/55 hover:brightness-110'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  {pickClashMode ? 'Click Map Now...' : 'Pick Map Point'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleTriggerQuickClash(flipMapCoord(TURTLE_PIT_BASE, flippedLanes))
                  }
                  className="px-2 py-1.5 rounded-lg text-[10.5px] font-bold bg-[#0D1320] text-slate-300 border border-slate-700 hover:text-emerald-300 cursor-pointer"
                >
                  Turtle Basin
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleTriggerQuickClash(flipMapCoord(LORD_PIT_BASE, flippedLanes))
                  }
                  className="px-2 py-1.5 rounded-lg text-[10.5px] font-bold bg-[#0D1320] text-slate-300 border border-slate-700 hover:text-purple-300 cursor-pointer"
                >
                  Lord Basin
                </button>
                <button
                  type="button"
                  onClick={() => handleTriggerQuickClash({ x: 500, y: 500 })}
                  className="px-2 py-1.5 rounded-lg text-[10.5px] font-bold bg-[#0D1320] text-slate-300 border border-slate-700 hover:text-cyan-300 cursor-pointer"
                >
                  Mid River
                </button>
              </div>

              {!clashResult ? (
                <div className="rounded-lg bg-[#0D1320] border border-slate-800 p-3 text-xs text-slate-300 leading-relaxed">
                  Click <strong className="text-emerald-300">Pick Map Point</strong> (or press{' '}
                  <kbd className="px-1 py-0.5 rounded bg-slate-800 text-[10px]">C</kbd>) and click anywhere on the map to simulate a live skirmish using every hero's exact{' '}
                  <strong>Lv, Gold, Completed Items, Skill/Passive MS Arrival ETAs, Counter Matchups, Anti-Heal, Battle Spells, and Retribution Smite damage</strong> at{' '}
                  <span className="font-mono-num text-[#00E5FF]">
                    {formatMatchClock(timeSec)}
                  </span>.
                </div>
              ) : (
                <div className="space-y-3">
                  <div
                    className={`rounded-xl p-3 border ${
                      clashResult.call === 'ENGAGE'
                        ? 'bg-emerald-500/14 border-emerald-400/55'
                        : clashResult.call === 'CONTEST'
                          ? 'bg-[#F5B700]/14 border-[#F5B700]/55'
                          : 'bg-[#FF2A5F]/14 border-[#FF2A5F]/55'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[10px] font-mono-num font-bold uppercase text-slate-300">
                        {clashResult.locationLabel} @ {formatMatchClock(clashResult.timeSec)}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {clashResult.terrainType && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200 border border-cyan-400/45 text-[9.5px] font-bold uppercase">
                            {clashResult.terrainType}
                          </span>
                        )}
                        {clashResult.ambushBonusSide && (
                          <span className="px-1.5 py-0.5 rounded bg-[#F5B700]/20 text-[#F5B700] text-[9.5px] font-bold uppercase">
                            {clashResult.ambushBonusSide} Ambush +13%
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="font-display text-base font-extrabold text-white mt-0.5">
                      {clashResult.callHeadline}
                    </div>
                    <p className="text-[11.5px] text-slate-200 mt-1 leading-snug">
                      {clashResult.tacticalBreakdown}
                    </p>
                    {clashResult.terrainNote && (
                      <p className="text-[10px] text-slate-400 mt-1 leading-snug">
                        Terrain: {clashResult.terrainNote}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between font-mono-num text-xs font-extrabold">
                      <span className="text-[#00E5FF]">
                        Blue {clashResult.blueWinPct}% ({clashResult.expectedBlueSurvivors} alive)
                      </span>
                      <span className="text-[#FF2A5F]">
                        ({clashResult.expectedRedSurvivors} alive) Red {clashResult.redWinPct}%
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#FF2A5F]/85 overflow-hidden flex">
                      <div
                        className="h-full bg-[#00E5FF] transition-all duration-300"
                        style={{ width: `${clashResult.blueWinPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg bg-[#0D1320] border border-slate-800 p-2.5">
                      <div className="text-[9.5px] uppercase text-slate-400">
                        Priority Target TTK
                      </div>
                      <div className="font-display font-bold text-sm text-white mt-0.5 truncate">
                        {clashResult.priorityTarget
                          ? `${clashResult.priorityTarget.name} · ${clashResult.priorityTarget.ttkSec}s`
                          : 'No enemy in range'}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#0D1320] border border-slate-800 p-2.5">
                      <div className="text-[9.5px] uppercase text-slate-400">
                        Turret Fire Support
                      </div>
                      <div className="font-display font-bold text-sm text-slate-200 mt-0.5 capitalize">
                        {clashResult.turretSupportSide
                          ? `${clashResult.turretSupportSide} Turret Active`
                          : 'Open Ground'}
                      </div>
                    </div>
                  </div>

                  {clashResult.retributionDuel && (
                    <div className="rounded-lg bg-purple-500/12 border border-purple-400/45 p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-purple-200">
                        <span>
                          Retribution Smite Duel · {clashResult.retributionDuel.objectiveName}
                        </span>
                        <span className="font-mono-num text-[#00E5FF]">
                          Blue {clashResult.retributionDuel.blueSmiteWinPct}% Secure
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded bg-[#0A0E17]/80 px-2 py-1 border border-[#00E5FF]/30">
                          <div className="font-bold text-[#00E5FF] truncate">
                            {clashResult.retributionDuel.blueJungler} (Lv.
                            {clashResult.retributionDuel.blueLevel})
                          </div>
                          <div className="font-mono-num text-white font-extrabold">
                            {clashResult.retributionDuel.blueRetriDmg} True DMG
                          </div>
                        </div>
                        <div className="rounded bg-[#0A0E17]/80 px-2 py-1 border border-[#FF2A5F]/30">
                          <div className="font-bold text-[#FF2A5F] truncate">
                            {clashResult.retributionDuel.redJungler} (Lv.
                            {clashResult.retributionDuel.redLevel})
                          </div>
                          <div className="font-mono-num text-white font-extrabold">
                            {clashResult.retributionDuel.redRetriDmg} True DMG
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 4-Scenario Fight Outcomes Matrix */}
                  {clashResult.scenarioMatrix && clashResult.scenarioMatrix.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                        4-Scenario Fight Outcomes (Your Side Win Odds)
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {clashResult.scenarioMatrix.map((sc) => (
                          <div
                            key={sc.id}
                            title={sc.note}
                            className={`rounded-lg p-2 border space-y-0.5 ${
                              sc.allyWinPct >= 60
                                ? 'bg-emerald-500/10 border-emerald-500/35'
                                : sc.allyWinPct >= 46
                                  ? 'bg-[#0D1320] border-slate-700'
                                  : 'bg-[#FF2A5F]/10 border-[#FF2A5F]/35'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-bold text-slate-200 truncate">
                                {sc.label}
                              </span>
                              <span
                                className={`font-mono-num text-xs font-extrabold shrink-0 ${
                                  sc.allyWinPct >= 60
                                    ? 'text-emerald-300'
                                    : sc.allyWinPct >= 46
                                      ? 'text-[#F5B700]'
                                      : 'text-[#FF2A5F]'
                                }`}
                              >
                                {sc.allyWinPct}%
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-1 text-[9.5px]">
                              <span className="text-slate-400 truncate">{sc.note}</span>
                              {sc.deltaFromBase !== 0 && (
                                <span
                                  className={`font-mono-num font-bold shrink-0 ${
                                    sc.deltaFromBase > 0 ? 'text-emerald-400' : 'text-[#FF2A5F]'
                                  }`}
                                >
                                  {sc.deltaFromBase > 0 ? '+' : ''}
                                  {sc.deltaFromBase}%
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Active Multi-Hero Skill Combos in This Clash */}
                  {((clashResult.activeBlueCombos && clashResult.activeBlueCombos.length > 0) ||
                    (clashResult.activeRedCombos && clashResult.activeRedCombos.length > 0)) && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                        Active Skill Combos In Range
                      </div>
                      <div className="space-y-1">
                        {[
                          ...(clashResult.activeBlueCombos ?? []),
                          ...(clashResult.activeRedCombos ?? []),
                        ].map((combo) => (
                          <div
                            key={`clash-combo-${combo.id}`}
                            className={`rounded-lg px-2.5 py-1.5 border text-[10.5px] space-y-0.5 ${
                              combo.side === 'blue'
                                ? 'bg-[#00E5FF]/[0.06] border-[#00E5FF]/35'
                                : 'bg-[#FF2A5F]/[0.06] border-[#FF2A5F]/35'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`text-[9px] font-extrabold uppercase px-1 py-0.5 rounded ${
                                    combo.side === 'blue'
                                      ? 'bg-[#00E5FF]/20 text-[#00E5FF]'
                                      : 'bg-[#FF2A5F]/20 text-rose-200'
                                  }`}
                                >
                                  {combo.side}
                                </span>
                                <span className="font-bold text-white truncate">
                                  {combo.name}
                                </span>
                              </div>
                              <span
                                className={`font-mono-num text-[9.5px] font-extrabold px-1.5 py-0.5 rounded shrink-0 ${
                                  combo.activeNow
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-slate-800 text-rose-300'
                                }`}
                              >
                                {combo.activeNow ? `READY · ${combo.synergyStrength}` : 'ULT CD'}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-300 truncate">
                              {combo.comboChain}
                            </div>
                            {combo.counteredBy.length > 0 && (
                              <div className="text-[9.5px] text-amber-300">
                                Checked by: {combo.counteredBy.join(' · ')}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 text-[11px]">
                    {clashResult.rangeEdgeNote && (
                      <div className="rounded-lg bg-[#0D1320] border border-slate-800 px-2.5 py-1.5 text-cyan-100">
                        <strong className="text-[#00E5FF]">Skill Range: </strong>
                        {clashResult.rangeEdgeNote}
                      </div>
                    )}
                    {clashResult.speedEdgeNote && (
                      <div className="rounded-lg bg-[#0D1320] border border-slate-800 px-2.5 py-1.5 text-emerald-100">
                        <strong className="text-emerald-400">MS Tempo: </strong>
                        {clashResult.speedEdgeNote}
                      </div>
                    )}
                    <div className="rounded-lg bg-[#0D1320] border border-slate-800 px-2.5 py-1.5 text-amber-100">
                      <strong className="text-[#F5B700]">Spell Swing: </strong>
                      {clashResult.keySpellSwing}
                    </div>
                    <div className="rounded-lg bg-[#0D1320] border border-slate-800 px-2.5 py-1.5 text-slate-200">
                      <strong className="text-purple-300">Anti-Heal: </strong>
                      {clashResult.antiHealNote}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {[
                      { label: 'Blue In Clash', list: clashResult.blueParticipants, color: 'text-[#00E5FF]' },
                      { label: 'Red In Clash', list: clashResult.redParticipants, color: 'text-[#FF2A5F]' },
                    ].map((grp) => (
                      <div key={grp.label} className="space-y-1">
                        <div className={`text-[10px] font-bold uppercase ${grp.color}`}>
                          {grp.label} ({grp.list.length})
                        </div>
                        {grp.list.length === 0 ? (
                          <div className="text-[10.5px] text-slate-500 italic">None in range</div>
                        ) : (
                          grp.list.map((p) => (
                            <div
                              key={p.key}
                              title={
                                p.signatureCombo
                                  ? `${p.name} · Poke ${p.pokeRangeUnits ?? 120}u / Engage ${p.engageRangeUnits ?? 130}u · Combo: ${p.signatureCombo}`
                                  : undefined
                              }
                              className="rounded bg-[#0D1320] border border-slate-800 px-2 py-1 text-[10.5px] flex items-center justify-between gap-1"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-white truncate flex items-center gap-1">
                                  <span className="truncate">{p.name}</span>
                                  {p.rangedContribution && (
                                    <span className="text-[8.5px] font-mono-num uppercase px-1 rounded bg-cyan-500/20 text-cyan-300 shrink-0">
                                      Ranged
                                    </span>
                                  )}
                                </div>
                                <div className="text-[9.5px] text-slate-400">
                                  Lv.{p.level} · {p.effectiveMs} MS · {p.pokeRangeUnits ?? 120}u · {p.battleSpell.split(' ')[0]}
                                  {!p.ultReady && (
                                    <span className="ml-1 text-[#FF2A5F] font-bold">UltCD</span>
                                  )}
                                  {!p.spellReady && (
                                    <span className="ml-1 text-amber-300 font-bold">SpCD</span>
                                  )}
                                  {p.keyItemReady && (
                                    <span className="ml-1 text-[#F5B700] font-semibold">
                                      · {p.keyItemReady.split(' ')[0]}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span
                                className={`font-mono-num text-[9.5px] font-bold shrink-0 ${
                                  p.arrivalSec === 0 ? 'text-emerald-400' : 'text-amber-300'
                                }`}
                              >
                                {p.arrivalSec === 0 ? 'NOW' : `+${p.arrivalSec}s`}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PLAYBOOK BRIEFING & ROLE-BY-ROLE TIMED ORDERS */}
          {consoleTab === 'playbook' && (
            <div className="space-y-3">
              <div className="hud-panel rounded-xl p-4 space-y-2.5 border border-[#00E5FF]/25">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40 text-[10px] font-mono-num font-bold uppercase">
                    {activeFrame.timeRange} · {activeFrame.eventTag}
                  </span>
                  <span className="text-[10.5px] font-semibold text-[#F5B700]">
                    {activeStrategy.name}
                  </span>
                </div>

                <h3 className="font-display text-base font-bold text-white leading-snug">
                  {activeFrame.title}
                </h3>

                <p className="text-xs text-slate-300 leading-relaxed">
                  {activeFrame.objectiveSummary}
                </p>

                <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2 text-[11px] text-emerald-200 flex items-start gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{activeFrame.mapVariantNote}</span>
                </div>

                <div className="rounded-lg bg-[#FF2A5F]/10 border border-[#FF2A5F]/35 p-2 text-[11px] text-rose-200">
                  <span className="font-bold text-[#FF2A5F] inline-flex items-center gap-1 mr-1">
                    <Compass className="w-3 h-3" />
                    Enemy Plan:
                  </span>
                  {activeFrame.enemyExpectedMove}
                </div>

                <div className="rounded-lg bg-[#F5B700]/10 border border-[#F5B700]/35 p-2 text-[11px] text-amber-100">
                  <span className="font-bold text-[#F5B700] inline-flex items-center gap-1 mr-1">
                    <Flag className="w-3 h-3" />
                    Counter Callout:
                  </span>
                  {activeFrame.counterCallout}
                </div>
              </div>

              <div className="hud-panel rounded-xl p-3.5 space-y-2">
                <h4 className="font-display text-xs font-bold uppercase tracking-widest text-slate-300">
                  Role Execution Orders ({activeFrame.timeRange})
                </h4>
                {allyHeroesSim.map((h) => {
                  const highlighted = selectedHeroKey === h.key || h.isUserHero;
                  return (
                    <div
                      key={`order-${h.key}`}
                      onClick={() => setSelectedHeroKey(h.key)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedHeroKey(h.key);
                        }
                      }}
                      className={`rounded-lg p-2 border transition-all cursor-pointer ${
                        highlighted
                          ? 'bg-[#F5B700]/[0.08] border-[#F5B700]/55'
                          : 'bg-[#0D1320] border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${LANE_COLORS[h.lane]}`}
                          >
                            {h.lane}
                          </span>
                          <span className="font-display font-bold text-xs text-white truncate">
                            {h.hero ? h.hero.name : `Open ${h.lane}`}
                          </span>
                          <span className="font-mono-num text-[9.5px] text-cyan-300">
                            Lv.{h.level}
                          </span>
                          <span className="font-mono-num text-[9.5px] text-emerald-300">
                            {h.movement.effectiveMs} MS
                          </span>
                        </div>
                        <span className="text-[10px] font-bold text-[#00E5FF] shrink-0">
                          {h.actionLabel}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-slate-300 mt-1 leading-snug">
                        {h.reactionReason ?? h.roleOrder}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Historical Pro Strategy Maker & Predicted Enemy Strategy (Grouped right inside Orders & Playbook Tab!) */}
              <div className="hud-panel rounded-xl p-3.5 space-y-2.5 border border-[#F5B700]/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Trophy className="w-4 h-4 text-[#F5B700]" />
                    <h4 className="font-display text-xs font-bold uppercase tracking-widest text-white">
                      Pro Strategy Playbook ({activeStrategy.name})
                    </h4>
                  </div>
                  {manualStrategyId && (
                    <button
                      type="button"
                      onClick={() => setManualStrategyId(null)}
                      className="text-[10px] text-[#00E5FF] hover:underline cursor-pointer"
                    >
                      Auto-Best
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {allyStrategies.map((st, idx) => {
                    const selected = activeStrategy.id === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setManualStrategyId(st.id)}
                        title={`${st.proOrigin}: ${st.summary}`}
                        className={`text-left rounded-lg p-2 border transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#00E5FF]/12 border-[#00E5FF]/65'
                            : 'bg-[#0D1320] border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[9px] font-mono-num">
                          <span className="font-bold text-[#F5B700]">
                            {idx === 0 ? '★ BEST' : st.eraTag}
                          </span>
                          <span className="font-extrabold text-[#10B981]">{st.fitScore}%</span>
                        </div>
                        <div className="font-display font-bold text-xs text-white truncate mt-0.5">
                          {st.name}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="rounded-lg bg-[#FF2A5F]/[0.07] border border-[#FF2A5F]/35 p-2.5 text-[10.5px] space-y-1">
                  <div className="flex items-center justify-between gap-1 font-bold text-[#FF2A5F]">
                    <span>Enemy Playbook: {predictedEnemyStrategy.name}</span>
                    <span className="font-mono-num">{predictedEnemyStrategy.fitScore}%</span>
                  </div>
                  <p className="text-slate-300 leading-snug">
                    <strong className="text-emerald-300">How to break it: </strong>
                    {predictedEnemyStrategy.keyWeakness}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
