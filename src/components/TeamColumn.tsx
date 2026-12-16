import React from 'react';
import { AlertTriangle, Ban, Plus, ShieldAlert, Sparkles, X } from 'lucide-react';
import type {
  ActiveTarget,
  BanMode,
  DraftSlot,
  EnemyPositionForecast,
  Hero,
  Lane,
  LineupArchetype,
  RankBracket,
  TeamSide,
  TeamWarning,
} from '../types/draft';
import { LANES } from '../data/metaLoader';
import { isTrapPick } from '../utils/draftCalculator';
import { getHeroLaneCompatibility } from '../utils/laneCompatibility';
import {
  DAMAGE_BADGE,
  HeroAvatar,
  LANE_COLORS,
  LaneIcon,
  ROLE_COLORS,
  TierBadge,
} from './HeroAvatar';

interface TeamColumnProps {
  side: TeamSide;
  isUserSide?: boolean;
  slots: DraftSlot[];
  bans: (string | null)[];
  banMode: BanMode;
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
  activeTarget: ActiveTarget;
  archetype: LineupArchetype;
  warnings: TeamWarning[];
  damageMix: { physical: number; magic: number; trueDmg: number };
  winProb: number;
  enemyPositionForecasts?: EnemyPositionForecast[];
  onSelectSlot: (target: ActiveTarget) => void;
  onClearPick: (side: TeamSide, index: number) => void;
  onClearBan: (side: TeamSide, index: number) => void;
  onChangeSlotLane: (side: TeamSide, index: number, lane: Lane | 'AUTO') => void;
  onAutoSolveLanes?: () => void;
}

export const TeamColumn: React.FC<TeamColumnProps> = ({
  side,
  isUserSide,
  slots,
  bans,
  banMode,
  heroMap,
  bracket,
  activeTarget,
  archetype,
  warnings,
  damageMix,
  winProb,
  enemyPositionForecasts = [],
  onSelectSlot,
  onClearPick,
  onClearBan,
  onChangeSlotLane,
  onAutoSolveLanes,
}) => {
  const isBlue = side === 'blue';
  const effectiveIsUserSide = isUserSide ?? isBlue;
  // Always color Your Team (left) Cyan & Enemy Team (right) Crimson — just like real MLBB Ranked!
  const accentHex = effectiveIsUserSide ? '#00E5FF' : '#FF2A5F';
  const visibleBans = bans.slice(0, banMode / 2);

  const pickedCount = slots.filter((s) => Boolean(s.heroId)).length;
  const avgWr =
    pickedCount > 0
      ? (
          slots.reduce((acc, s) => {
            const h = s.heroId ? heroMap.get(s.heroId) : null;
            return acc + (h ? h.stats[bracket].winRate : 0);
          }, 0) / pickedCount
        ).toFixed(1)
      : '--';

  const isColumnActiveTurn = Boolean(activeTarget && activeTarget.side === side);

  return (
    <section
      className={`hud-panel rounded-xl overflow-hidden flex flex-col transition-all ${
        isColumnActiveTurn
          ? effectiveIsUserSide
            ? 'ring-2 ring-emerald-400/70 border-emerald-400/65 shadow-[0_0_24px_rgba(16,185,129,0.18)]'
            : 'ring-2 ring-[#FF2A5F]/75 border-[#FF2A5F]/70 shadow-[0_0_24px_rgba(255,42,95,0.2)]'
          : ''
      }`}
      aria-label={effectiveIsUserSide ? 'Your Team Draft' : 'Enemy Team Draft'}
    >
      {/* Top Edge Accent Bar */}
      <div
        className="h-1 w-full"
        style={{
          background: effectiveIsUserSide
            ? 'linear-gradient(90deg, #00E5FF 0%, rgba(0,229,255,0.2) 100%)'
            : 'linear-gradient(270deg, #FF2A5F 0%, rgba(255,42,95,0.2) 100%)',
        }}
      />

      {/* Team Header */}
      <div className="p-3.5 border-b border-slate-800/90">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{
                  backgroundColor: accentHex,
                  boxShadow: `0 0 10px ${accentHex}`,
                }}
              />
              <h2 className="font-display text-lg font-bold tracking-wider uppercase text-white">
                {effectiveIsUserSide
                  ? isBlue
                    ? 'Your Team · Blue (1st)'
                    : 'Your Team · Red (2nd)'
                  : isBlue
                    ? 'Enemy · Blue (AI Lanes)'
                    : 'Enemy · Red (AI Lanes)'}
              </h2>
              {isColumnActiveTurn && activeTarget && (
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono-num font-extrabold uppercase tracking-wider animate-pulse ${
                    effectiveIsUserSide
                      ? activeTarget.type === 'ban'
                        ? 'bg-[#F5B700] text-[#0A0E17]'
                        : 'bg-emerald-400 text-[#0A0E17]'
                      : 'bg-[#FF2A5F] text-white'
                  }`}
                >
                  {effectiveIsUserSide
                    ? activeTarget.type === 'ban'
                      ? 'YOUR BAN NOW'
                      : 'YOUR PICK NOW'
                    : activeTarget.type === 'ban'
                      ? 'ENEMY BAN NOW'
                      : 'ENEMY PICK NOW'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
              <span
                className="inline-block w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: archetype.accent }}
              />
              <span>{archetype.shortLabel}</span>
              {effectiveIsUserSide && onAutoSolveLanes && (
                <button
                  type="button"
                  onClick={onAutoSolveLanes}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#00E5FF]/15 border border-[#00E5FF]/45 text-[9.5px] font-bold text-cyan-200 hover:bg-[#00E5FF]/25 cursor-pointer"
                  title="AI auto-predicts the optimal lane for all 5 of your team's picks (you can still manually adjust any slot)"
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  AI Predict Lanes
                </button>
              )}
            </p>
          </div>

          <div className="text-right">
            <div
              className="font-mono-num text-xl font-bold leading-none"
              style={{ color: accentHex }}
            >
              {winProb.toFixed(1)}%
            </div>
            <div className="text-[10px] font-mono-num text-slate-400 mt-0.5">
              Avg WR: {avgWr}%
            </div>
          </div>
        </div>

        {/* Damage Split Micro Bar */}
        <div className="mt-3">
          <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 mb-1">
            <span>PHY {damageMix.physical}%</span>
            <span>MAG {damageMix.magic}%</span>
            {damageMix.trueDmg > 0 && (
              <span className="text-cyan-300">TRU {damageMix.trueDmg}%</span>
            )}
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden flex">
            {pickedCount > 0 ? (
              <>
                <div
                  className="h-full bg-amber-400 transition-all duration-300"
                  style={{ width: `${damageMix.physical}%` }}
                />
                <div
                  className="h-full bg-indigo-400 transition-all duration-300"
                  style={{ width: `${damageMix.magic}%` }}
                />
                <div
                  className="h-full bg-cyan-300 transition-all duration-300"
                  style={{ width: `${damageMix.trueDmg}%` }}
                />
              </>
            ) : (
              <div className="h-full w-full bg-slate-800" />
            )}
          </div>
        </div>
      </div>

      {/* Bans Row */}
      <div className="px-3.5 py-2.5 bg-[#0D1320]/80 border-b border-slate-800/80">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 flex items-center gap-1">
            <Ban className="w-3 h-3 text-[#FF2A5F]" />
            Bans ({visibleBans.filter(Boolean).length}/{visibleBans.length})
          </span>
          <span className="text-[10px] text-slate-500">Click slot to ban</span>
        </div>

        <div
          className={`grid gap-1.5 ${
            visibleBans.length === 5 ? 'grid-cols-5' : 'grid-cols-3'
          }`}
        >
          {visibleBans.map((banHeroId, idx) => {
            const hero = banHeroId ? heroMap.get(banHeroId) ?? null : null;
            const isSelected =
              activeTarget?.type === 'ban' &&
              activeTarget.side === side &&
              activeTarget.index === idx;

            return (
              <div
                key={`ban-${side}-${idx}`}
                onClick={() => onSelectSlot({ type: 'ban', side, index: idx })}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectSlot({ type: 'ban', side, index: idx });
                  }
                }}
                className={`relative group rounded-lg p-1.5 border flex flex-col items-center justify-center min-h-[54px] transition-all cursor-pointer ${
                  isSelected
                    ? isBlue
                      ? 'border-[#00E5FF] bg-[#00E5FF]/12 animate-turn-spotlight'
                      : 'border-[#FF2A5F] bg-[#FF2A5F]/12 animate-turn-spotlight-red'
                    : hero
                      ? 'border-slate-700/80 bg-[#121826] animate-hero-lock'
                      : 'border-dashed border-slate-700/70 bg-[#0A0E17]/60 hover:border-slate-500'
                }`}
                title={hero ? `Banned: ${hero.name}` : `Ban Slot ${idx + 1}`}
              >
                {hero ? (
                  <>
                    <HeroAvatar hero={hero} size="xs" banned />
                    <span className="text-[9px] font-semibold text-slate-400 truncate max-w-full mt-1">
                      {hero.name}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClearBan(side, idx);
                      }}
                      className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-slate-900 border border-slate-600 text-slate-300 hover:text-white hover:bg-[#FF2A5F] hover:border-[#FF2A5F] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      aria-label={`Remove ${hero.name} ban`}
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </>
                ) : (
                  <div className="flex flex-col items-center text-slate-500">
                    <Ban className="w-3.5 h-3.5 mb-0.5 opacity-60" />
                    <span className="text-[9px] font-mono-num">B{idx + 1}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 5 Pick Slots */}
      <div className="p-3 space-y-2 flex-1">
        {slots.map((slot, idx) => {
          const hero = slot.heroId ? heroMap.get(slot.heroId) ?? null : null;
          const isSelected =
            activeTarget?.type === 'pick' &&
            activeTarget.side === side &&
            activeTarget.index === idx;
          const heroStats = hero ? hero.stats[bracket] : null;
          const trap = hero ? isTrapPick(hero, bracket) : false;
          const enemyForecast =
            !effectiveIsUserSide && hero
              ? enemyPositionForecasts.find((f) => f.heroId === hero.id) ?? null
              : null;
          const displayLane: Lane = enemyForecast?.predictedLane ?? slot.lane;
          const laneCompat = hero
            ? getHeroLaneCompatibility(hero, displayLane, bracket)
            : null;

          return (
            <div
              key={`pick-${side}-${idx}`}
              onClick={() => onSelectSlot({ type: 'pick', side, index: idx })}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectSlot({ type: 'pick', side, index: idx });
                }
              }}
              className={`group relative rounded-xl p-2.5 border transition-all cursor-pointer ${
                isSelected
                  ? isBlue
                    ? 'bg-[#00E5FF]/10 border-[#00E5FF] animate-turn-spotlight'
                    : 'bg-[#FF2A5F]/10 border-[#FF2A5F] animate-turn-spotlight-red'
                  : hero
                    ? trap
                      ? 'bg-[#1A121C] border-[#FF2A5F]/55 hover:border-[#FF2A5F] animate-hero-lock'
                      : 'bg-[#151D2E]/90 border-slate-700/80 hover:border-slate-500 animate-hero-lock'
                    : 'bg-[#0D1320]/70 border-dashed border-slate-700/80 hover:border-slate-500'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {/* Lane Selector (Your Team: supports AI AUTO-Predict + manual override!) vs AI-Predicted Lane Badge (Enemy Side) */}
                {effectiveIsUserSide ? (
                  <div
                    className="shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <label className="sr-only" htmlFor={`lane-${side}-${idx}`}>
                      Select Lane
                    </label>
                    <div
                      className={`flex items-center gap-1 rounded-lg border px-1.5 py-1 ${
                        slot.laneAuto
                          ? 'bg-[#00E5FF]/14 text-cyan-200 border-[#00E5FF]/45'
                          : LANE_COLORS[slot.lane]
                      }`}
                      title={
                        slot.laneAuto
                          ? `AI Auto-Lane Predictor active: ${slot.lane} (pick any lane manually to lock)`
                          : `Locked lane: ${slot.lane} (choose AUTO (AI) to let AI predict)`
                      }
                    >
                      {slot.laneAuto ? (
                        <Sparkles className="w-3 h-3 text-[#00E5FF] shrink-0" />
                      ) : (
                        <LaneIcon lane={slot.lane} className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <select
                        id={`lane-${side}-${idx}`}
                        value={slot.laneAuto ? 'AUTO' : slot.lane}
                        onChange={(e) =>
                          onChangeSlotLane(side, idx, e.target.value as Lane | 'AUTO')
                        }
                        className="bg-transparent text-[10px] font-bold uppercase tracking-wider focus:outline-none cursor-pointer pr-0.5"
                      >
                        <option value="AUTO" className="bg-[#121826] text-cyan-200">
                          {hero ? `AI:${slot.lane}` : 'AUTO (AI)'}
                        </option>
                        {LANES.map((lane) => (
                          <option
                            key={lane}
                            value={lane}
                            className="bg-[#121826] text-slate-100"
                          >
                            {lane}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : hero ? (
                  <div
                    className="shrink-0"
                    title={
                      enemyForecast
                        ? `Enemy lane is hidden in draft — AI predicts ${enemyForecast.predictedLane} (${enemyForecast.laneConfidencePct}%)${
                            enemyForecast.altLane
                              ? `, alt flex ${enemyForecast.altLane} (${enemyForecast.altConfidencePct}%)`
                              : ''
                          }`
                        : `AI-predicted enemy lane: ${displayLane}`
                    }
                  >
                    <div
                      className={`flex flex-col items-start gap-0.5 rounded-lg border px-1.5 py-1 ${LANE_COLORS[displayLane]}`}
                    >
                      <div className="flex items-center gap-1">
                        <LaneIcon lane={displayLane} className="w-3 h-3 shrink-0" />
                        <span className="text-[9.5px] font-mono-num font-bold uppercase tracking-wider">
                          AI:{displayLane}
                        </span>
                      </div>
                      <span className="text-[8.5px] font-mono-num opacity-85 leading-none">
                        {enemyForecast ? `${enemyForecast.laneConfidencePct}%` : 'Auto'}
                        {enemyForecast?.altLane ? ` · ${enemyForecast.altLane}` : ''}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div
                    className="shrink-0 rounded-lg border border-slate-700/80 bg-[#0A0E17] px-2 py-1 text-center"
                    title="Enemy lane is unknown until picked — AI will automatically predict their lane"
                  >
                    <div className="text-[9.5px] font-mono-num font-bold uppercase text-slate-300">
                      ? P{idx + 1}
                    </div>
                    <div className="text-[8px] font-mono-num text-slate-500 leading-none mt-0.5">
                      AI Lane
                    </div>
                  </div>
                )}

                {hero && heroStats ? (
                  <>
                    <HeroAvatar hero={hero} size="md" ringColor={accentHex} />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display font-bold text-base text-white leading-tight truncate">
                          {hero.name}
                        </span>
                        <TierBadge tier={heroStats.tier} compact />
                        {laneCompat && (
                          <span
                            title={`${laneCompat.compatibilityPct}% ${slot.lane} Compatibility (${laneCompat.tierLabel}) — ${laneCompat.proNote}`}
                            className={`text-[9px] font-mono-num font-bold uppercase px-1.5 py-0.5 rounded border ${
                              laneCompat.isTournamentFlex && !hero.lanes.includes(slot.lane)
                                ? 'bg-violet-500/20 text-violet-200 border-violet-400/50'
                                : laneCompat.compatibilityPct >= 84
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                  : laneCompat.compatibilityPct >= 64
                                    ? 'bg-cyan-500/15 text-cyan-200 border-cyan-500/35'
                                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                            }`}
                          >
                            {laneCompat.compatibilityPct}%
                            {laneCompat.isTournamentFlex && !hero.lanes.includes(slot.lane)
                              ? ' MPL Flex'
                              : ' Fit'}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span
                          className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${ROLE_COLORS[hero.roles[0]]}`}
                        >
                          {hero.roles[0]}
                        </span>
                        <span
                          className={`text-[9px] font-mono-num font-bold px-1 py-0.5 rounded border ${DAMAGE_BADGE[hero.damageType].className}`}
                        >
                          {DAMAGE_BADGE[hero.damageType].short}
                        </span>
                        <span
                          className={`text-[11px] font-mono-num font-semibold ml-auto ${
                            heroStats.winRate >= 52
                              ? 'text-[#10B981]'
                              : heroStats.winRate < 46
                                ? 'text-[#FF2A5F]'
                                : 'text-slate-300'
                          }`}
                        >
                          {heroStats.winRate.toFixed(1)}% WR
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClearPick(side, idx);
                      }}
                      className="p-1 rounded-md text-slate-500 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                      aria-label={`Remove ${hero.name}`}
                      title={`Remove ${hero.name}`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-between py-1.5 pl-1">
                    <div>
                      <div
                        className={`text-xs font-bold flex items-center gap-1.5 ${
                          isSelected
                            ? effectiveIsUserSide
                              ? 'text-emerald-300'
                              : 'text-[#FF2A5F]'
                            : 'text-slate-400'
                        }`}
                      >
                        {isSelected && (
                          <span
                            className={`px-1.5 py-0.2 rounded text-[9px] font-mono-num font-extrabold uppercase ${
                              effectiveIsUserSide
                                ? 'bg-emerald-400 text-[#0A0E17]'
                                : 'bg-[#FF2A5F] text-white'
                            }`}
                          >
                            {effectiveIsUserSide ? 'YOUR TURN' : 'ENEMY TURN'}
                          </span>
                        )}
                        <span>
                          {effectiveIsUserSide
                            ? isSelected
                              ? `Locking ${slot.lane} Pick #${idx + 1}...`
                              : `Pick ${idx + 1} · Open ${slot.lane}`
                            : isSelected
                              ? `Input Enemy Pick #${idx + 1}...`
                              : `Enemy Pick ${idx + 1} · Lane Unknown`}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {effectiveIsUserSide
                          ? isSelected
                            ? 'Top 5 Smart Picks highlighted below'
                            : 'Click to see smart recommendations'
                          : 'Just input enemy hero — AI predicts lane & comp'}
                      </div>
                    </div>
                    <div
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center ${
                        isSelected
                          ? isBlue
                            ? 'border-[#00E5FF] text-[#00E5FF] bg-[#00E5FF]/15'
                            : 'border-[#FF2A5F] text-[#FF2A5F] bg-[#FF2A5F]/15'
                          : 'border-slate-700 text-slate-500'
                      }`}
                    >
                      <Plus className="w-4 h-4" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Team Composition Warnings Strip */}
      {warnings.length > 0 && (
        <div className="px-3 pb-3 space-y-1.5">
          {warnings.slice(0, 4).map((w) => (
            <div
              key={w.id}
              className={`rounded-lg px-2.5 py-2 border text-[11px] flex items-start gap-2 ${
                w.severity === 'critical'
                  ? 'bg-[#FF2A5F]/12 border-[#FF2A5F]/40 text-rose-200'
                  : w.severity === 'warning'
                    ? 'bg-amber-500/12 border-amber-500/35 text-amber-200'
                    : 'bg-sky-500/10 border-sky-500/30 text-sky-200'
              }`}
            >
              {w.severity === 'critical' ? (
                <ShieldAlert className="w-3.5 h-3.5 text-[#FF2A5F] shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-[#F5B700] shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="font-bold leading-tight">{w.title}</div>
                <div className="text-[10px] opacity-85 mt-0.5 leading-snug">
                  {w.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
