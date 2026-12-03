import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Clock,
  Coins,
  Compass,
  Eye,
  Flag,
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
  Trophy,
  Zap,
} from 'lucide-react';
import type {
  DraftSlot,
  EnemyMentality,
  Hero,
  HistoricalStrategyId,
  MapCoordinate,
  MapVariantId,
  TeamSide,
  TurretStance,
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
} from '../utils/matchSimulator';
import { TacticalMapBoard } from './TacticalMapBoard';
import { HeroAvatar, LANE_COLORS, LaneIcon } from './HeroAvatar';

interface StrategyPlaybookHubProps {
  heroMap: Map<string, Hero>;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  allySide: TeamSide;
  userSlotIndex: number | null;
  blueWinProb: number;
  onQuickFill: () => void;
}

type PlaybackDirection = 'paused' | 'forward' | 'rewind';
const SPEED_OPTIONS = [0.5, 1, 2, 4] as const;

export const StrategyPlaybookHub: React.FC<StrategyPlaybookHubProps> = ({
  heroMap,
  blueSlots,
  redSlots,
  allySide,
  userSlotIndex,
  blueWinProb,
  onQuickFill,
}) => {
  const [mapVariant, setMapVariant] = useState<MapVariantId>('healing_turtle');
  const [turretStance, setTurretStance] = useState<TurretStance>('offensive');
  const [manualStrategyId, setManualStrategyId] =
    useState<HistoricalStrategyId | null>(null);
  const [enemyMentality, setEnemyMentality] =
    useState<EnemyMentality>('balanced');

  // Continuous match timer state (0..1080 seconds = 0:00..18:00)
  const [timeSec, setTimeSec] = useState<number>(120); // Starts right at 2:00 Turtle!
  const [playback, setPlayback] = useState<PlaybackDirection>('paused');
  const [speedMult, setSpeedMult] = useState<number>(1);
  const [editingTime, setEditingTime] = useState(false);
  const [timeDraft, setTimeDraft] = useState('02:00');

  // Map overlays & interactive hero drag state
  const [showAllyArrows, setShowAllyArrows] = useState(true);
  const [showEnemyArrows, setShowEnemyArrows] = useState(true);
  const [showSightRanges, setShowSightRanges] = useState(true);
  const [dragAnyHero, setDragAnyHero] = useState(false);
  const [draggedHeroKey, setDraggedHeroKey] = useState<string | null>(null);
  const [draggedPos, setDraggedPos] = useState<MapCoordinate | null>(null);
  const [selectedHeroKey, setSelectedHeroKey] = useState<string | null>(null);

  const timerWheelRef = useRef<HTMLDivElement | null>(null);

  const allySlots = allySide === 'blue' ? blueSlots : redSlots;
  const enemySlots = allySide === 'blue' ? redSlots : blueSlots;

  // Evaluate Historical Pro MLBB Strategies for BOTH Ally & Enemy teams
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

  // Smooth 60 FPS continuous match simulation loop (forward OR slow rewind!)
  useEffect(() => {
    if (playback === 'paused') return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      // 1x speed = 10 game seconds per real second; slow rewind = -5 game seconds per real second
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

  // Attach non-passive mouse wheel listener on the timer label so scrolling adjusts time cleanly without scrolling the page!
  useEffect(() => {
    const el = timerWheelRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setPlayback('paused');
      const stepDelta = e.shiftKey ? 1 : 5;
      // Scroll up = forward (+), scroll down = slowly go back (-)
      const dir = e.deltaY < 0 ? 1 : -1;
      setTimeSec((prev) =>
        Math.max(0, Math.min(MAX_MATCH_TIME_SEC, Math.round(prev + dir * stepDelta)))
      );
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Compute complete real-time simulation snapshot (animated hero balls, 18 creeps, minions, Gold/EXP, sight & AI mentality!)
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
    ]
  );

  const activeFrame = snapshot.activeFrame;
  const activeMapInfo =
    MAP_VARIANTS.find((m) => m.id === mapVariant) ?? MAP_VARIANTS[0];
  const allyHeroesSim = snapshot.heroes.filter((h) => h.side === allySide);
  const enemyHeroesSim = snapshot.heroes.filter((h) => h.side !== allySide);
  const hasDrafted =
    blueSlots.some((s) => s.heroId) || redSlots.some((s) => s.heroId);

  const blueGoldDiff = snapshot.blueTotalGold - snapshot.redTotalGold;

  const commitManualTime = () => {
    const parsed = parseMatchClock(timeDraft);
    if (parsed !== null) {
      setPlayback('paused');
      setTimeSec(parsed);
    }
    setEditingTime(false);
  };

  const handleDragHero = (heroKey: string, pos: MapCoordinate) => {
    setPlayback('paused');
    setDraggedHeroKey(heroKey);
    setDraggedPos(pos);
    setSelectedHeroKey(heroKey);
  };

  const clearExperimentalDrag = () => {
    setDraggedHeroKey(null);
    setDraggedPos(null);
  };

  return (
    <div className="space-y-4">
      {/* Top Control Header: Map Type Selector + Turret Stance */}
      <section className="hud-panel rounded-xl p-4 border border-[#F5B700]/30 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#F5B700]/18 text-[#F5B700] border border-[#F5B700]/45 text-[10px] font-mono-num font-bold uppercase tracking-wider">
                LIVE TACTICAL SIMULATOR
              </span>
              <h2 className="font-display text-lg sm:text-xl font-bold uppercase tracking-wide text-white">
                Animated Strategy Map, Creeps, Gold/EXP &amp; Experimental AI Sandbox
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Watch all 10 hero balls, 18 jungle/river creeps, minion waves, and Gold/EXP evolve over time — scroll or tap the clock to slow-rewind, and drag your hero ball anywhere to simulate sight range &amp; enemy mentality reactions.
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
                Turret Offense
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
                Turret Defense
              </button>
            </div>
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
          <div className="mt-2 rounded-lg bg-[#0B101D] border border-slate-800 px-3 py-1.5 text-[11px] text-slate-300">
            <strong className="text-emerald-300">{activeMapInfo.name}: </strong>
            {activeMapInfo.mechanic}
          </div>
        </div>
      </section>

      {/* VOD-Style Interactive Match Clock, Slow-Rewind & Scrubber */}
      <section className="hud-panel rounded-xl p-3.5 border border-[#00E5FF]/30 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Interactive Click & Mouse-Wheel Timer Label */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              ref={timerWheelRef}
              title="Hover and scroll mouse wheel to scrub time (±5s, Shift ±1s), or click to type MM:SS manually"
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
              <span className="hidden sm:inline text-[9.5px] text-slate-400 border-l border-slate-700 pl-2">
                Scroll or tap time
              </span>
            </div>

            {/* Playback & Slow-Rewind Controls */}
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
                title="Smoothly rewind match time slowly to test alternative paths"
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
              >
                {playback === 'forward' ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Play Match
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

          {/* Overlay & Drag Toggles */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowSightRanges((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                showSightRanges
                  ? 'bg-[#F5B700]/15 text-[#F5B700] border-[#F5B700]/45'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
            >
              <Radar className="w-3.5 h-3.5" />
              Sight Rings
            </button>
            <button
              type="button"
              onClick={() => setDragAnyHero((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                dragAnyHero
                  ? 'bg-violet-500/18 text-violet-300 border-violet-400/50'
                  : 'bg-[#0D1320] text-slate-300 border-slate-700'
              }`}
              title="Toggle dragging only your hero ball vs dragging any hero on either team"
            >
              <Move className="w-3.5 h-3.5" />
              {dragAnyHero ? 'Drag: Any Hero' : 'Drag: My Hero'}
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

      {/* Main Simulation Workspace: Left Map + Economy | Right Experimental AI + Role Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left 7 Cols: Interactive Animated Strategy Map + Live Gold/EXP Scoreboard */}
        <div className="lg:col-span-7 space-y-3.5">
          <TacticalMapBoard
            snapshot={snapshot}
            mapVariant={mapVariant}
            allySide={allySide}
            showAllyArrows={showAllyArrows}
            showEnemyArrows={showEnemyArrows}
            showSightRanges={showSightRanges}
            dragAnyHero={dragAnyHero}
            selectedPlacementKey={selectedHeroKey}
            onSelectPlacement={setSelectedHeroKey}
            onDragHero={handleDragHero}
            onClearDrag={clearExperimentalDrag}
          />

          {/* Live Match Currency & Economy Simulator (Gold, EXP, Level, Core Items) */}
          <div className="hud-panel rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-[#F5B700]" />
                <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-wider text-white">
                  Live Economy Simulation (Gold, EXP &amp; Levels @ {formatMatchClock(timeSec)})
                </h3>
              </div>

              <div className="flex items-center gap-2 font-mono-num text-xs font-bold">
                <span className="text-[#00E5FF]">
                  Blue {(snapshot.blueTotalGold / 1000).toFixed(1)}k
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
                  Red {(snapshot.redTotalGold / 1000).toFixed(1)}k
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
                        h.isUserHero || h.isDragged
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
                            {h.itemsCompleted}/6 items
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

        {/* Right 5 Cols: Experimental Sight/Mentality AI Sandbox + Event Briefing + Role Orders */}
        <div className="lg:col-span-5 space-y-3">
          {/* Experimental Drag Sandbox & Enemy Mentality AI Panel */}
          <div className="hud-panel rounded-xl p-4 border border-[#F5B700]/40 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Brain className="w-4 h-4 text-[#F5B700]" />
                <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-wider text-white">
                  Experimental Sandbox · Sight &amp; AI Mentality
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

            {/* Enemy Mentality Selector */}
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">
                Enemy Team Mentality Profile
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5">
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
            </div>

            {/* Live Sandbox Metrics */}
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

            {/* Live Verdict */}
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

            {/* Probabilistic Enemy & Ally Reactions List */}
            {snapshot.feedback.reactiveAgents.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Live Enemy &amp; Ally Movement Probabilities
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
          </div>

          {/* Active Event Coaching Briefing */}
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

          {/* Role-by-Role Timed Orders */}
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
