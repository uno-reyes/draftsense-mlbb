import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Compass,
  Eye,
  Flag,
  Map as MapIcon,
  Pause,
  Play,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import type {
  DraftSlot,
  Hero,
  HistoricalStrategyId,
  MapVariantId,
  StrategyEventId,
  TeamSide,
  TurretStance,
} from '../types/draft';
import {
  evaluateHistoricalStrategies,
  generateStrategyTimeline,
  MAP_VARIANTS,
  STRATEGY_EVENTS_META,
} from '../utils/strategyPlaybook';
import { TacticalMapBoard } from './TacticalMapBoard';
import { HeroAvatar, LANE_COLORS, LaneIcon } from './HeroAvatar';

interface StrategyPlaybookHubProps {
  heroMap: Map<string, Hero>;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  allySide: TeamSide;
  userSlotIndex: number | null;
  onQuickFill: () => void;
}

export const StrategyPlaybookHub: React.FC<StrategyPlaybookHubProps> = ({
  heroMap,
  blueSlots,
  redSlots,
  allySide,
  userSlotIndex,
  onQuickFill,
}) => {
  const [mapVariant, setMapVariant] = useState<MapVariantId>('healing_turtle');
  const [turretStance, setTurretStance] = useState<TurretStance>('offensive');
  const [selectedEventId, setSelectedEventId] =
    useState<StrategyEventId>('first_turtle');
  const [manualStrategyId, setManualStrategyId] =
    useState<HistoricalStrategyId | null>(null);
  const [showAllyArrows, setShowAllyArrows] = useState(true);
  const [showEnemyArrows, setShowEnemyArrows] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedHeroKey, setSelectedHeroKey] = useState<string | null>(null);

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

  // Auto-advance timeline animation when Play is active
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setSelectedEventId((cur) => {
        const idx = STRATEGY_EVENTS_META.findIndex((e) => e.id === cur);
        return STRATEGY_EVENTS_META[(idx + 1) % STRATEGY_EVENTS_META.length].id;
      });
    }, 3200);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const activeFrame =
    timeline.find((f) => f.id === selectedEventId) ?? timeline[0];
  const activeMapInfo =
    MAP_VARIANTS.find((m) => m.id === mapVariant) ?? MAP_VARIANTS[0];

  const allyPlacements = activeFrame.placements.filter((p) => p.side === allySide);
  const hasDrafted =
    blueSlots.some((s) => s.heroId) || redSlots.some((s) => s.heroId);

  return (
    <div className="space-y-4">
      {/* Top Control Header: Map Type Selector + Turret Stance */}
      <section className="hud-panel rounded-xl p-4 border border-[#F5B700]/30 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#F5B700]/18 text-[#F5B700] border border-[#F5B700]/45 text-[10px] font-mono-num font-bold uppercase tracking-wider">
                TACTICAL PLAYBOOK MAKER
              </span>
              <h2 className="font-display text-lg sm:text-xl font-bold uppercase tracking-wide text-white">
                Visual Strategy Map, Rotations &amp; Historical Pro Blueprints
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Choose the active MLBB battlefield map, apply proven MPL/M-Series historical strategies to your exact 10 heroes, and step through timed events from 0:00 Spawns to 18:00 Evolved Lord.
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

            {/* Turret Stance Toggle (Offensive Siege vs Defensive Hold) */}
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
            Select Active MLBB Map Type
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {MAP_VARIANTS.map((mv) => {
              const active = mapVariant === mv.id;
              return (
                <button
                  key={mv.id}
                  type="button"
                  onClick={() => setMapVariant(mv.id)}
                  className={`text-left rounded-xl p-2.5 border transition-all cursor-pointer ${
                    active
                      ? 'bg-emerald-500/12 border-emerald-400/65 shadow-[0_0_16px_rgba(16,185,129,0.16)]'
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
          <div className="mt-2 rounded-lg bg-[#0B101D] border border-slate-800 px-3 py-2 text-[11px] text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
            <span>
              <strong className="text-emerald-300">{activeMapInfo.name}: </strong>
              {activeMapInfo.mechanic}
            </span>
            <span className="text-slate-400">
              <strong className="text-[#F5B700]">Draft Edge: </strong>
              {activeMapInfo.draftEdge}
            </span>
          </div>
        </div>
      </section>

      {/* Historical Strategy Maker + Predicted Enemy Strategy */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 hud-panel rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#F5B700]" />
              <h3 className="font-display text-base font-bold uppercase tracking-wider text-white">
                Historical Pro Strategy Maker (Best Fit For Your Team)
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
                  <div className="text-[10px] text-cyan-200/90 mt-1.5 line-clamp-1">
                    • {st.fitReasons[0]}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Predicted Enemy Strategy & Counter Panel */}
        <div className="lg:col-span-4 hud-panel rounded-xl p-4 border border-[#FF2A5F]/35 bg-[#FF2A5F]/[0.03] flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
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
            <div className="text-[10.5px] text-slate-400">
              Style: {predictedEnemyStrategy.proOrigin}
            </div>
            <p className="text-xs text-slate-300 mt-2 leading-relaxed">
              {predictedEnemyStrategy.summary}
            </p>
          </div>

          <div className="rounded-lg bg-[#0A0E17]/85 border border-[#FF2A5F]/30 p-2.5 text-[11px] space-y-1">
            <div className="font-bold text-[#10B981] uppercase text-[10px] tracking-wider">
              How To Break Their Strategy
            </div>
            <p className="text-slate-300 leading-snug">
              {predictedEnemyStrategy.keyWeakness}
            </p>
          </div>
        </div>
      </section>

      {/* Timed Game-Event Timeline Scrubber (0:00 -> 18:00+) */}
      <section className="hud-panel rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#00E5FF]" />
            <h3 className="font-display text-sm sm:text-base font-bold uppercase tracking-wider text-white">
              Timed Match Event Timeline (0:00 → 18:00+)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                isPlaying
                  ? 'bg-[#FF2A5F]/20 text-[#FF2A5F] border-[#FF2A5F]/50'
                  : 'bg-[#00E5FF] text-[#0A0E17] border-[#00E5FF]'
              }`}
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  Pause Walkthrough
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Play Match Timeline
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowAllyArrows((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                showAllyArrows
                  ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/45'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
            >
              <Eye className="w-3 h-3" />
              Ally Paths
            </button>
            <button
              type="button"
              onClick={() => setShowEnemyArrows((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                showEnemyArrows
                  ? 'bg-[#FF2A5F]/15 text-[#FF2A5F] border-[#FF2A5F]/45'
                  : 'bg-[#0D1320] text-slate-500 border-slate-800'
              }`}
            >
              <Eye className="w-3 h-3" />
              Enemy Paths
            </button>
          </div>
        </div>

        {/* 7 Timed Event Step Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
          {STRATEGY_EVENTS_META.map((ev, idx) => {
            const active = selectedEventId === ev.id;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setSelectedEventId(ev.id);
                }}
                className={`text-left rounded-lg px-2.5 py-2 border transition-all cursor-pointer ${
                  active
                    ? 'bg-[#F5B700]/18 border-[#F5B700]/70 text-white shadow-[0_0_12px_rgba(245,183,0,0.18)]'
                    : 'bg-[#0D1320] border-slate-800 text-slate-400 hover:text-white hover:border-slate-600'
                }`}
              >
                <div className="font-mono-num text-[10px] font-bold text-[#00E5FF]">
                  {idx + 1}. {ev.timeRange}
                </div>
                <div className="font-display font-bold text-xs mt-0.5 truncate">
                  {ev.shortLabel}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Visual Canvas + Timed Role Orders Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left 7 Cols: Interactive SVG Land of Dawn Tactical Map */}
        <div className="lg:col-span-7">
          <TacticalMapBoard
            frame={activeFrame}
            mapVariant={mapVariant}
            allySide={allySide}
            showAllyArrows={showAllyArrows}
            showEnemyArrows={showEnemyArrows}
            selectedPlacementKey={selectedHeroKey}
            onSelectPlacement={setSelectedHeroKey}
          />
        </div>

        {/* Right 5 Cols: Active Event Coaching Briefing + Role-by-Role Timed Orders */}
        <div className="lg:col-span-5 space-y-3">
          {/* Active Event Card */}
          <div className="hud-panel rounded-xl p-4 space-y-2.5 border border-[#00E5FF]/30">
            <div className="flex items-center justify-between gap-2">
              <span className="px-2 py-0.5 rounded bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40 text-[10px] font-mono-num font-bold uppercase">
                {activeFrame.timeRange} · {activeFrame.eventTag}
              </span>
              <span className="text-[10.5px] font-semibold text-[#F5B700]">
                {activeStrategy.name}
              </span>
            </div>

            <h3 className="font-display text-lg font-bold text-white leading-snug">
              {activeFrame.title}
            </h3>

            <p className="text-xs text-slate-300 leading-relaxed">
              {activeFrame.objectiveSummary}
            </p>

            <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2.5 text-[11px] text-emerald-200 flex items-start gap-2">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <span>{activeFrame.mapVariantNote}</span>
            </div>

            <div className="rounded-lg bg-[#FF2A5F]/10 border border-[#FF2A5F]/35 p-2.5 text-[11px] text-rose-200 space-y-1">
              <div className="font-bold text-[#FF2A5F] flex items-center gap-1">
                <Compass className="w-3.5 h-3.5" />
                Enemy Predicted Rotation
              </div>
              <p>{activeFrame.enemyExpectedMove}</p>
            </div>

            <div className="rounded-lg bg-[#F5B700]/10 border border-[#F5B700]/35 p-2.5 text-[11px] text-amber-100 space-y-1">
              <div className="font-bold text-[#F5B700] flex items-center gap-1">
                <Flag className="w-3.5 h-3.5" />
                Winning Counter-Callout
              </div>
              <p>{activeFrame.counterCallout}</p>
            </div>
          </div>

          {/* Role-by-Role Timed Execution Orders */}
          <div className="hud-panel rounded-xl p-4 space-y-2">
            <h4 className="font-display text-sm font-bold uppercase tracking-widest text-slate-200 mb-2">
              Role-by-Role Execution Orders ({activeFrame.timeRange})
            </h4>

            {allyPlacements.map((p) => {
              const key = `${p.side}-${p.lane}`;
              const highlighted = selectedHeroKey === key || p.isUserHero;
              return (
                <div
                  key={`order-${key}`}
                  onClick={() => setSelectedHeroKey(key)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedHeroKey(key);
                    }
                  }}
                  className={`rounded-xl p-2.5 border transition-all cursor-pointer ${
                    highlighted
                      ? 'bg-[#F5B700]/[0.08] border-[#F5B700]/60'
                      : 'bg-[#0D1320] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {p.hero ? (
                      <HeroAvatar
                        hero={p.hero}
                        size="sm"
                        ringColor={p.isUserHero ? '#F5B700' : '#00E5FF'}
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-lg bg-slate-800/90 border border-slate-700 flex items-center justify-center text-slate-400">
                        <LaneIcon lane={p.lane} className="w-4 h-4" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${LANE_COLORS[p.lane]}`}
                          >
                            {p.lane}
                          </span>
                          <span className="font-display font-bold text-sm text-white truncate">
                            {p.hero ? p.hero.name : `Open ${p.lane}`}
                          </span>
                          {p.isUserHero && (
                            <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-[#F5B700] text-[#0A0E17]">
                              YOU
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-bold text-[#00E5FF] shrink-0">
                          {p.actionLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-1 leading-snug">
                        {p.roleOrder}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
