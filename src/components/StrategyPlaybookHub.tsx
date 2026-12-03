import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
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
  GitBranch,
  Link2,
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
  Zap,
} from 'lucide-react';
import type {
  DraftSlot,
  EnemyMentality,
  Hero,
  HistoricalStrategyId,
  InitialStrategySimState,
  MapCoordinate,
  MapVariantId,
  TeamSide,
  TurretStance,
  WhatIfWaypoint,
} from '../types/draft';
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
  formatMatchClock,
  MAX_MATCH_TIME_SEC,
  parseMatchClock,
  simulateClashAtPoint,
} from '../utils/matchSimulator';
import { exportPlaybookSnapshotPng } from '../utils/playbookShare';
import { TacticalMapBoard } from './TacticalMapBoard';
import { HeroAvatar, LANE_COLORS, LaneIcon } from './HeroAvatar';

interface StrategyPlaybookHubProps {
  heroMap: Map<string, Hero>;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  allySide: TeamSide;
  userSlotIndex: number | null;
  blueWinProb: number;
  initialSimState?: InitialStrategySimState | null;
  onQuickFill: () => void;
  onCopyShareLink: (simState: InitialStrategySimState) => Promise<boolean>;
}

type PlaybackDirection = 'paused' | 'forward' | 'rewind';
type ConsoleTab = 'sandbox' | 'clash' | 'playbook';
const SPEED_OPTIONS = [0.5, 1, 2, 4] as const;

export const StrategyPlaybookHub: React.FC<StrategyPlaybookHubProps> = ({
  heroMap,
  blueSlots,
  redSlots,
  allySide,
  userSlotIndex,
  blueWinProb,
  initialSimState,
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

  // Continuous match timer state (0..1080 seconds = 0:00..18:00)
  const [timeSec, setTimeSec] = useState<number>(initialSimState?.timeSec ?? 120);
  const [playback, setPlayback] = useState<PlaybackDirection>('paused');
  const [speedMult, setSpeedMult] = useState<number>(1);
  const [editingTime, setEditingTime] = useState(false);
  const [timeDraft, setTimeDraft] = useState('02:00');

  // Map layers & interactive controls
  const [showAllyArrows, setShowAllyArrows] = useState(true);
  const [showEnemyArrows, setShowEnemyArrows] = useState(true);
  const [showSightRanges, setShowSightRanges] = useState(true);
  const [fogOfWar, setFogOfWar] = useState<boolean>(
    initialSimState?.fogOfWar ?? false
  );
  const [showAmbushHeatmap, setShowAmbushHeatmap] = useState<boolean>(true);
  const [dragAnyHero, setDragAnyHero] = useState(false);
  const [draggedHeroKey, setDraggedHeroKey] = useState<string | null>(null);
  const [draggedPos, setDraggedPos] = useState<MapCoordinate | null>(null);
  const [selectedHeroKey, setSelectedHeroKey] = useState<string | null>(null);

  // Branching What-If Path Recording
  const [branchModeActive, setBranchModeActive] = useState<boolean>(
    Boolean(initialSimState?.whatIfWaypoints?.length)
  );
  const [whatIfHeroKey, setWhatIfHeroKey] = useState<string | null>(
    initialSimState?.whatIfHeroKey ?? null
  );
  const [whatIfWaypoints, setWhatIfWaypoints] = useState<WhatIfWaypoint[]>(
    initialSimState?.whatIfWaypoints ?? []
  );

  // Click-to-Simulate Teamfight & Retribution Clash
  const [clashPoint, setClashPoint] = useState<MapCoordinate | null>(null);
  const [pickClashMode, setPickClashMode] = useState(false);

  // Compact Right-Column Tactical Console Tab
  const [consoleTab, setConsoleTab] = useState<ConsoleTab>('sandbox');

  // Share / Export visual feedback
  const [shareCopied, setShareCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);

  const timerWheelRef = useRef<HTMLDivElement | null>(null);
  const mapSvgRef = useRef<SVGSVGElement | null>(null);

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

  // Pro-Coach Keyboard Shortcuts (ignored while typing in form inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
  }, []);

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
        whatIfHeroKey,
        whatIfWaypoints,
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
      whatIfHeroKey,
      whatIfWaypoints,
    ]
  );

  // Compute live Teamfight & Retribution Clash Simulation when clashPoint is active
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

  // Upsert a What-If waypoint at current timestamp (merges if within 4 seconds of an existing waypoint)
  const recordWhatIfWaypoint = (heroKey: string, pos: MapCoordinate, atSec: number) => {
    const roundedSec = Math.round(atSec);
    setWhatIfHeroKey(heroKey);
    setWhatIfWaypoints((prev) => {
      const base = whatIfHeroKey && whatIfHeroKey !== heroKey ? [] : prev;
      const filtered = base.filter((w) => Math.abs(w.timeSec - roundedSec) > 4);
      return [...filtered, { timeSec: roundedSec, x: pos.x, y: pos.y }]
        .sort((a, b) => a.timeSec - b.timeSec)
        .slice(0, 12);
    });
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
      // Release static drag override so branch interpolation drives playback seamlessly
      setDraggedHeroKey(null);
      setDraggedPos(null);
    }
  };

  const clearExperimentalDrag = () => {
    setDraggedHeroKey(null);
    setDraggedPos(null);
  };

  const handleStartWhatIfBranch = () => {
    const targetHero =
      snapshot.heroes.find((h) => h.key === draggedHeroKey) ??
      snapshot.heroes.find((h) => h.isUserHero) ??
      allyHeroesSim[0];
    if (!targetHero) return;

    setPlayback('paused');
    setBranchModeActive(true);
    setConsoleTab('sandbox');
    if (whatIfWaypoints.length === 0 || whatIfHeroKey !== targetHero.key) {
      recordWhatIfWaypoint(
        targetHero.key,
        { x: Math.round(targetHero.x), y: Math.round(targetHero.y) },
        timeSec
      );
      setDraggedHeroKey(null);
      setDraggedPos(null);
    }
  };

  const handleClearBranch = () => {
    setBranchModeActive(false);
    setWhatIfHeroKey(null);
    setWhatIfWaypoints([]);
    clearExperimentalDrag();
  };

  const handleTriggerQuickClash = (targetPos?: MapCoordinate) => {
    setPlayback('paused');
    setPickClashMode(false);
    setConsoleTab('clash');

    if (targetPos) {
      setClashPoint(targetPos);
      return;
    }

    // Default clash target: dragged hero -> active Turtle/Lord -> center of user hero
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
      whatIfHeroKey,
      whatIfWaypoints,
    });
    if (ok) {
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2200);
    }
  };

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

      const subCallout = snapshot.feedback.active
        ? snapshot.feedback.tacticalVerdict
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
      {/* Top Control Header: Map Type Selector + Turret Stance + Share / Export */}
      <section className="hud-panel rounded-xl p-4 border border-[#F5B700]/30 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#F5B700]/18 text-[#F5B700] border border-[#F5B700]/45 text-[10px] font-mono-num font-bold uppercase tracking-wider">
                LIVE TACTICAL SIMULATOR
              </span>
              <h2 className="font-display text-lg sm:text-xl font-bold uppercase tracking-wide text-white">
                Strategy Map, Fog-of-War, What-If Branches &amp; Clash Sim
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Simulate rotations, Fog-of-War bush ambushes, What-If alternative routes, and Retribution/Teamfight clashes at any exact timestamp.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!hasDrafted && (
              <button
                type="button"
                onClick={onQuickFill}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] hover:brightness-110 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                Fill 5v5 Meta Heroes
              </button>
            )}

            {/* Turret Stance Toggle */}
            <div className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80">
              <button
                type="button"
                onClick={() => setTurretStance('offensive')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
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
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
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
              title="Copy a shareable link with the full 5v5 draft, timestamp, fog setting, and What-If route"
            >
              {shareCopied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Link Copied
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  Share Playbook
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportPng}
              disabled={exportingPng}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#0D1320] text-slate-200 border border-slate-700 hover:border-[#F5B700] hover:text-[#F5B700] transition-colors cursor-pointer disabled:opacity-50"
              title="Download a broadcast-ready PNG snapshot of this tactical map & callout"
            >
              <Camera className="w-3.5 h-3.5" />
              {exportingPng ? 'Exporting...' : 'Export PNG'}
            </button>
          </div>
        </div>

        {/* Latest MLBB Map Variant Picker */}
        <div className="pt-2 border-t border-slate-800/80">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
            <MapIcon className="w-3.5 h-3.5 text-emerald-400" />
            Active MLBB Map Type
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

      {/* VOD Match Clock, Slow-Rewind, Scrubber & Tactical Layer Controls */}
      <section className="hud-panel rounded-xl p-3.5 border border-[#00E5FF]/30 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Interactive Click & Mouse-Wheel Timer Label + Playback */}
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

            {/* Speed Selector */}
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

          {/* Tactical Layer & Tool Toggles */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFogOfWar((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                fogOfWar
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60'
                  : 'bg-[#0D1320] text-slate-300 border-slate-700 hover:text-white'
              }`}
              title="Toggle True Allied Fog-of-War darkening (Shortcut: F)"
            >
              <EyeOff className="w-3.5 h-3.5" />
              Fog of War
            </button>

            <button
              type="button"
              onClick={() => setShowAmbushHeatmap((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                showAmbushHeatmap
                  ? 'bg-[#FF2A5F]/18 text-rose-200 border-[#FF2A5F]/55'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
              title="Highlight unlit bushes with high enemy ambush probability"
            >
              <Flame className="w-3.5 h-3.5" />
              Ambush Heat
            </button>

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
              title="Record a multi-waypoint What-If alternative route and compare Gold & Win Odds vs default"
            >
              <GitBranch className="w-3.5 h-3.5" />
              What-If
              {whatIfWaypoints.length > 0 && (
                <span className="font-mono-num text-[10px] px-1 rounded bg-[#F5B700]/20">
                  {whatIfWaypoints.length}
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
              onClick={() => setShowSightRanges((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                showSightRanges
                  ? 'bg-[#F5B700]/15 text-[#F5B700] border-[#F5B700]/45'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
              title="Show hero vision rings"
            >
              <Radar className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setDragAnyHero((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                dragAnyHero
                  ? 'bg-violet-500/18 text-violet-300 border-violet-400/50'
                  : 'bg-[#0D1320] text-slate-300 border-slate-700'
              }`}
              title="Toggle dragging only your hero ball vs dragging any hero"
            >
              <Move className="w-3.5 h-3.5" />
              {dragAnyHero ? 'Any' : 'My Hero'}
            </button>

            <button
              type="button"
              onClick={() => setShowAllyArrows((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                showAllyArrows
                  ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/45'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
            >
              <Eye className="w-3 h-3" />
              Ally
            </button>
            <button
              type="button"
              onClick={() => setShowEnemyArrows((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                showEnemyArrows
                  ? 'bg-[#FF2A5F]/15 text-[#FF2A5F] border-[#FF2A5F]/45'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
            >
              <Eye className="w-3 h-3" />
              Enemy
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
        </div>
      </section>

      {/* Main Workspace: Left Interactive Map + Economy | Right 3-Tab Tactical Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left 7 Cols */}
        <div className="lg:col-span-7 space-y-3.5">
          <TacticalMapBoard
            snapshot={snapshot}
            mapVariant={mapVariant}
            allySide={allySide}
            showAllyArrows={showAllyArrows}
            showEnemyArrows={showEnemyArrows}
            showSightRanges={showSightRanges}
            fogOfWar={fogOfWar}
            showAmbushHeatmap={showAmbushHeatmap}
            dragAnyHero={dragAnyHero}
            branchModeActive={branchModeActive}
            whatIfWaypoints={whatIfWaypoints}
            clashResult={clashResult}
            pickClashMode={pickClashMode}
            selectedPlacementKey={selectedHeroKey}
            svgRefExternal={mapSvgRef}
            onSelectPlacement={setSelectedHeroKey}
            onDragHero={handleDragHero}
            onDragEndHero={handleDragEndHero}
            onClearDrag={clearExperimentalDrag}
            onPickMapPoint={(pt) => handleTriggerQuickClash(pt)}
          />

          {/* Live Economy & Turret Scoreboard */}
          <div className="hud-panel rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-[#F5B700]" />
                <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-wider text-white">
                  Live Economy &amp; Turrets @ {formatMatchClock(timeSec)}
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
                          <span className="font-mono-num text-[11px] font-bold text-[#F5B700]">
                            {h.gold.toLocaleString()}g
                          </span>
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
          {/* Console Tab Switcher */}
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
              <span>Sandbox &amp; What-If</span>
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
              <span>Orders</span>
            </button>
          </div>

          {/* TAB 1: SANDBOX, WHAT-IF BRANCH COMPARISON & AMBUSH RADAR */}
          {consoleTab === 'sandbox' && (
            <div className="space-y-3">
              {/* Branching What-If Route Recorder & Side-by-Side Comparison */}
              <div className="hud-panel rounded-xl p-4 border border-[#F5B700]/45 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <GitBranch className="w-4 h-4 text-[#F5B700]" />
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                      What-If Branch Recorder
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!branchModeActive ? (
                      <button
                        type="button"
                        onClick={handleStartWhatIfBranch}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#F5B700] text-[#0A0E17] hover:brightness-110 cursor-pointer"
                      >
                        Start Branch @ {formatMatchClock(timeSec)}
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
                            Play Branch
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleClearBranch}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold bg-slate-800 text-slate-300 hover:text-[#FF2A5F] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Clear
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {!snapshot.whatIfComparison ? (
                  <p className="text-[11.5px] text-slate-300 leading-relaxed">
                    Rewind with <strong className="text-[#F5B700]">Slow Back</strong>, click{' '}
                    <strong className="text-white">Start Branch</strong>, then drag your hero and step the clock forward to record an alternative play (e.g., trading Gold Turret instead of contesting 1st Turtle).
                  </p>
                ) : (
                  <div className="space-y-2.5">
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

                    {/* Recorded Waypoint Chips */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {whatIfWaypoints.map((wp, idx) => (
                        <button
                          key={`chip-${idx}-${wp.timeSec}`}
                          type="button"
                          onClick={() => {
                            setPlayback('paused');
                            setTimeSec(wp.timeSec);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0A0E17] border border-[#F5B700]/50 text-[10px] font-mono-num font-bold text-[#F5B700] hover:bg-[#F5B700]/15 cursor-pointer"
                          title="Jump to this recorded waypoint"
                        >
                          #{idx + 1} · {formatMatchClock(wp.timeSec)}
                        </button>
                      ))}
                      <span className="text-[10px] text-slate-400">
                        Step +10s &amp; drag hero to extend route
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Enemy Mentality & Sight Sandbox */}
              <div className="hud-panel rounded-xl p-4 border border-slate-700/80 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Brain className="w-4 h-4 text-[#00E5FF]" />
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                      Sight Range &amp; Enemy Mentality AI
                    </h3>
                  </div>
                  {snapshot.feedback.active && (
                    <button
                      type="button"
                      onClick={clearExperimentalDrag}
                      className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-300 hover:text-[#00E5FF] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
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
                  <div className="rounded-lg bg-[#0D1320] border border-slate-800 p-2">
                    <div className="text-[9.5px] uppercase text-slate-400">Ambush Edge</div>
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

                {snapshot.feedback.reactiveAgents.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      Reactive Enemy &amp; Ally Movement Odds
                    </div>
                    {snapshot.feedback.reactiveAgents.map((ra, i) => {
                      const isAlly = ra.side === allySide;
                      return (
                        <div
                          key={`ra-${ra.side}-${ra.lane}-${i}`}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[#0D1320] border border-slate-800 px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span
                              className={`font-bold ${
                                isAlly ? 'text-[#00E5FF]' : 'text-[#FF2A5F]'
                              }`}
                            >
                              {ra.heroName}
                            </span>
                            <span className="text-slate-500 mx-1">·</span>
                            <span className="text-slate-300">{ra.action}</span>
                          </div>
                          <span
                            className={`font-mono-num font-extrabold shrink-0 ${
                              isAlly ? 'text-[#00E5FF]' : 'text-[#FF2A5F]'
                            }`}
                          >
                            {ra.probability}%
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Top Unlit Ambush Threat Bushes */}
                {showAmbushHeatmap && topAmbushBushes.length > 0 && (
                  <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-rose-300">
                      <Flame className="w-3.5 h-3.5 text-[#FF2A5F]" />
                      Highest Unlit Bush Ambush Risks
                    </div>
                    {topAmbushBushes.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#FF2A5F]/[0.07] border border-[#FF2A5F]/30 px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-white">{b.label}</span>
                          {b.likelyAmbushers.length > 0 && (
                            <span className="text-slate-400 ml-1.5 text-[10px]">
                              ({b.likelyAmbushers.join(', ')})
                            </span>
                          )}
                        </div>
                        <span className="font-mono-num font-extrabold text-[#FF2A5F] shrink-0">
                          {b.dangerPct}%
                        </span>
                      </div>
                    ))}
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

              {/* Quick Target Selectors */}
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
                  onClick={() => handleTriggerQuickClash({ x: 340, y: 340 })}
                  className="px-2 py-1.5 rounded-lg text-[10.5px] font-bold bg-[#0D1320] text-slate-300 border border-slate-700 hover:text-emerald-300 cursor-pointer"
                >
                  Turtle Pit
                </button>
                <button
                  type="button"
                  onClick={() => handleTriggerQuickClash({ x: 660, y: 660 })}
                  className="px-2 py-1.5 rounded-lg text-[10.5px] font-bold bg-[#0D1320] text-slate-300 border border-slate-700 hover:text-purple-300 cursor-pointer"
                >
                  Lord Pit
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
                  <strong>Lv, Gold, Completed Items, Counter Matchups, Anti-Heal, Battle Spells, and Retribution Smite damage</strong> at{' '}
                  <span className="font-mono-num text-[#00E5FF]">
                    {formatMatchClock(timeSec)}
                  </span>.
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Callout Banner */}
                  <div
                    className={`rounded-xl p-3 border ${
                      clashResult.call === 'ENGAGE'
                        ? 'bg-emerald-500/14 border-emerald-400/55'
                        : clashResult.call === 'CONTEST'
                          ? 'bg-[#F5B700]/14 border-[#F5B700]/55'
                          : 'bg-[#FF2A5F]/14 border-[#FF2A5F]/55'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono-num font-bold uppercase text-slate-300">
                        {clashResult.locationLabel} @ {formatMatchClock(clashResult.timeSec)}
                      </span>
                      {clashResult.ambushBonusSide && (
                        <span className="px-1.5 py-0.5 rounded bg-[#F5B700]/20 text-[#F5B700] text-[9.5px] font-bold uppercase">
                          {clashResult.ambushBonusSide} Ambush +13%
                        </span>
                      )}
                    </div>
                    <div className="font-display text-base font-extrabold text-white mt-0.5">
                      {clashResult.callHeadline}
                    </div>
                    <p className="text-[11.5px] text-slate-200 mt-1 leading-snug">
                      {clashResult.tacticalBreakdown}
                    </p>
                  </div>

                  {/* Fight Win Probability Bar */}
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

                  {/* Key Metrics: Priority Target TTK & Retribution Smite Duel */}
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

                  {/* Retribution Smite Duel Box (Turtle / Lord Pit) */}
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

                  {/* Battle Spell & Anti-Heal Notes */}
                  <div className="space-y-1.5 text-[11px]">
                    <div className="rounded-lg bg-[#0D1320] border border-slate-800 px-2.5 py-1.5 text-amber-100">
                      <strong className="text-[#F5B700]">Spell Swing: </strong>
                      {clashResult.keySpellSwing}
                    </div>
                    <div className="rounded-lg bg-[#0D1320] border border-slate-800 px-2.5 py-1.5 text-cyan-100">
                      <strong className="text-[#00E5FF]">Anti-Heal: </strong>
                      {clashResult.antiHealNote}
                    </div>
                  </div>

                  {/* Participating Heroes & Arrival Timings */}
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
                              className="rounded bg-[#0D1320] border border-slate-800 px-2 py-1 text-[10.5px] flex items-center justify-between gap-1"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-white truncate">
                                  {p.name}
                                </div>
                                <div className="text-[9.5px] text-slate-400">
                                  Lv.{p.level} · {p.itemsCompleted}i · {p.battleSpell.split(' ')[0]}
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
                        </div>
                        <span className="text-[10px] font-bold text-[#00E5FF] shrink-0">
                          {h.actionLabel}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-slate-300 mt-1 leading-snug">
                        {h.roleOrder}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Historical Strategy Maker + Predicted Enemy Strategy */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 hud-panel rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#F5B700]" />
              <h3 className="font-display text-base font-bold uppercase tracking-wider text-white">
                Historical Pro Strategy Maker (Applied To Live Simulation)
              </h3>
            </div>
            {manualStrategyId && (
              <button
                type="button"
                onClick={() => setManualStrategyId(null)}
                className="text-[11px] text-[#00E5FF] hover:underline cursor-pointer"
              >
                Reset to Auto-Recommended
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {allyStrategies.map((st, idx) => {
              const selected = activeStrategy.id === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setManualStrategyId(st.id)}
                  className={`text-left rounded-xl p-2.5 border transition-all cursor-pointer ${
                    selected
                      ? 'bg-[#00E5FF]/12 border-[#00E5FF]/65 hud-glow-blue'
                      : 'bg-[#0D1320] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9.5px] font-mono-num font-bold uppercase px-1.5 py-0.5 rounded bg-slate-800 text-[#F5B700]">
                      {idx === 0 ? '★ BEST FIT' : st.eraTag}
                    </span>
                    <span className="font-mono-num text-xs font-extrabold text-[#10B981]">
                      {st.fitScore}% Fit
                    </span>
                  </div>
                  <div className="font-display font-bold text-sm text-white mt-1 leading-tight">
                    {st.name}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                    {st.proOrigin}
                  </div>
                  <div className="text-[10px] text-cyan-200/90 mt-1 line-clamp-1">
                    • {st.fitReasons[0]}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 hud-panel rounded-xl p-4 border border-[#FF2A5F]/35 bg-[#FF2A5F]/[0.03] flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FF2A5F]">
                <AlertTriangle className="w-4 h-4" />
                Predicted Enemy Strategy
              </span>
              <span className="font-mono-num text-xs font-bold text-[#FF2A5F]">
                {predictedEnemyStrategy.fitScore}% Match
              </span>
            </div>
            <div className="font-display text-lg font-bold text-white">
              {predictedEnemyStrategy.name}
            </div>
            <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
              {predictedEnemyStrategy.summary}
            </p>
          </div>
          <div className="rounded-lg bg-[#0A0E17]/85 border border-[#FF2A5F]/30 p-2.5 text-[11px]">
            <div className="font-bold text-[#10B981] uppercase text-[10px] tracking-wider mb-0.5">
              How To Break Their Strategy
            </div>
            <p className="text-slate-300 leading-snug">
              {predictedEnemyStrategy.keyWeakness}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
