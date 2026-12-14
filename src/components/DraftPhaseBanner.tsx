import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Crosshair,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Shield,
  Timer,
  Trophy,
  Undo2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ActiveTarget,
  BanMode,
  DraftSequenceMode,
  DraftSlot,
  DraftStep,
  Hero,
  TeamSide,
} from '../types/draft';

interface DraftPhaseBannerProps {
  activeTarget: ActiveTarget;
  nextStep: DraftStep | null;
  followingStep?: DraftStep | null;
  draftSequence: DraftStep[];
  banMode: BanMode;
  onBanModeChange: (mode: BanMode) => void;
  sequenceMode: DraftSequenceMode;
  onChangeSequenceMode: (mode: DraftSequenceMode) => void;
  userSide: TeamSide;
  onChangeUserSide: (side: TeamSide) => void;
  teamRosterHeroCount?: number;
  onOpenTeamRoster?: () => void;
  enemyScoutHeroCount?: number;
  onOpenEnemyScout?: () => void;
  completedSteps: number;
  totalSteps: number;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  blueBans: (string | null)[];
  redBans: (string | null)[];
  heroMap: Map<string, Hero>;
  autoAdvance: boolean;
  onToggleAutoAdvance: () => void;
  canUndo?: boolean;
  onUndo?: () => void;
  lastActionNotice?: string | null;
  onSelectStep: (target: ActiveTarget) => void;
}

type ClockPreset = 'auto' | 30 | 45 | 60;
const CLOCK_PRESETS: readonly ClockPreset[] = ['auto', 30, 45, 60];

export const DraftPhaseBanner: React.FC<DraftPhaseBannerProps> = ({
  activeTarget,
  nextStep,
  followingStep = null,
  draftSequence,
  banMode,
  onBanModeChange,
  sequenceMode,
  onChangeSequenceMode,
  userSide,
  onChangeUserSide,
  teamRosterHeroCount = 0,
  onOpenTeamRoster,
  enemyScoutHeroCount = 0,
  onOpenEnemyScout,
  completedSteps,
  totalSteps,
  blueSlots,
  redSlots,
  blueBans,
  redBans,
  heroMap,
  autoAdvance,
  onToggleAutoAdvance,
  canUndo = false,
  onUndo,
  lastActionNotice = null,
  onSelectStep,
}) => {
  // Built-in On-Site Stage Shot Clock ('auto' = 30s Ban / 45s Pick, auto-resets every time the draft turn advances!)
  const [clockPreset, setClockPreset] = useState<ClockPreset>('auto');
  const effectiveDuration =
    clockPreset === 'auto'
      ? activeTarget?.type === 'ban'
        ? 30
        : 45
      : clockPreset;
  const [clockSeconds, setClockSeconds] = useState<number>(effectiveDuration);
  const [clockRunning, setClockRunning] = useState<boolean>(false);
  const [clockAudioEnabled, setClockAudioEnabled] = useState<boolean>(false);

  // Optional subtle Web Audio chime at 10s warning and 5s..1s urgent countdown (muted by default)
  useEffect(() => {
    if (!clockAudioEnabled || !clockRunning || !activeTarget) return;
    if (clockSeconds !== 10 && (clockSeconds > 5 || clockSeconds <= 0)) return;
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = clockSeconds <= 3 ? 880 : clockSeconds <= 5 ? 740 : 587;
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
      window.setTimeout(() => ctx.close().catch(() => {}), 220);
    } catch {
      // Ignore browser autoplay restrictions
    }
  }, [clockAudioEnabled, clockRunning, clockSeconds, activeTarget]);

  const activeTurnKey = activeTarget
    ? `${activeTarget.type}-${activeTarget.side}-${activeTarget.index}`
    : 'done';

  // Auto-reset shot clock cleanly on each new turn or board reset; pause automatically when draft completes
  useEffect(() => {
    setClockSeconds(effectiveDuration);
    if (!activeTarget) {
      setClockRunning(false);
    }
  }, [activeTurnKey, completedSteps, effectiveDuration, activeTarget]);

  useEffect(() => {
    if (!clockRunning || !activeTarget) return;
    const id = window.setInterval(() => {
      setClockSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [clockRunning, activeTarget]);

  const progressPct = Math.round((completedSteps / Math.max(totalSteps, 1)) * 100);
  const isComplete = completedSteps >= totalSteps && !activeTarget;
  const isYourTurn = Boolean(activeTarget && activeTarget.side === userSide);
  const isTournamentSeq = sequenceMode === 'tournament';

  let turnHeadline = 'FREE EDIT MODE — CLICK ANY SLOT BELOW';
  let turnDetail = 'Select a Ban or Pick slot on either side to edit';
  if (isComplete) {
    turnHeadline = 'DRAFT COMPLETE — ALL 5v5 LOCKED';
    turnDetail = 'Ready for Builds, Emblems & Strategy Map prep!';
  } else if (activeTarget) {
    const sideName = activeTarget.side === 'blue' ? 'BLUE (1ST)' : 'RED (2ND)';
    if (activeTarget.type === 'ban') {
      turnHeadline = isYourTurn
        ? `YOUR TURN · LOCK BAN #${activeTarget.index + 1}`
        : `ENEMY TURN · ENTER ENEMY BAN #${activeTarget.index + 1}`;
      turnDetail = isYourTurn
        ? `Your ${sideName} Ban #${activeTarget.index + 1} — Click a hero below to ban & auto-advance`
        : `Enemy ${sideName} Ban #${activeTarget.index + 1} — Click the hero they banned`;
    } else {
      const slot =
        activeTarget.side === 'blue'
          ? blueSlots[activeTarget.index]
          : redSlots[activeTarget.index];
      turnHeadline = isYourTurn
        ? `YOUR TURN · LOCK PICK #${activeTarget.index + 1} (${slot?.lane ?? 'FLEX'})`
        : `ENEMY TURN · ENTER ENEMY PICK #${activeTarget.index + 1}`;
      turnDetail = isYourTurn
        ? `Your ${sideName} · ${slot?.lane ?? 'FLEX'} — Click a hero below to lock & jump to next turn`
        : `Enemy ${sideName} Pick #${activeTarget.index + 1} (AI predicts lane automatically)`;
    }
  }

  const getStepHero = (st: DraftStep): Hero | null => {
    const id =
      st.type === 'ban'
        ? st.side === 'blue'
          ? blueBans[st.index]
          : redBans[st.index]
        : st.side === 'blue'
          ? blueSlots[st.index]?.heroId
          : redSlots[st.index]?.heroId;
    return id ? heroMap.get(id) ?? null : null;
  };

  const getPhaseBadgeLabel = (phase: DraftStep['phase']): string => {
    if (!isTournamentSeq) {
      return phase === 'ban1' ? `CUSTOM BANS (${banMode}B)` : '1-2-2-2-2-1 PICKS';
    }
    if (phase === 'ban1') return 'P1 BANS';
    if (phase === 'pick1') return 'P1 PICKS';
    if (phase === 'ban2') return 'P2 BANS (RED 1ST)';
    return 'P2 PICKS (RED 1ST)';
  };

  const broadcastShellStyle = isComplete
    ? 'bg-emerald-500/14 border-emerald-400/55'
    : !activeTarget
      ? 'bg-[#0D1320] border-slate-700/80'
      : isYourTurn
        ? activeTarget.type === 'ban'
          ? 'bg-gradient-to-r from-[#F5B700]/22 via-[#0F172A] to-emerald-500/12 border-[#F5B700]/75 shadow-[0_0_20px_rgba(245,183,0,0.18)]'
          : 'bg-gradient-to-r from-emerald-500/22 via-[#0E182A] to-[#00E5FF]/15 border-emerald-400/75 shadow-[0_0_22px_rgba(16,185,129,0.2)]'
        : 'bg-gradient-to-r from-[#FF2A5F]/22 via-[#1A101B] to-[#FF2A5F]/10 border-[#FF2A5F]/75 shadow-[0_0_22px_rgba(255,42,95,0.2)]';

  const clockUrgent = clockRunning && clockSeconds <= 5;
  const clockWarn = clockRunning && clockSeconds > 5 && clockSeconds <= 10;

  return (
    <div className="hud-panel rounded-xl px-3.5 py-3 space-y-2.5 border border-slate-700/80">
      {/* ROW 1: UNMISTAKABLE ON-SITE LIVE TURN BROADCAST BAR + NEXT UP + SHOT CLOCK + UNDO */}
      <div
        className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-3 transition-all ${broadcastShellStyle}`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
          {/* Giant Ownership Badge: YOUR TURN vs ENEMY TURN */}
          {isComplete ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-display font-extrabold uppercase tracking-wider bg-emerald-500 text-[#0A0E17] shrink-0">
              <CheckCircle2 className="w-4 h-4" />
              5v5 LOCKED
            </span>
          ) : activeTarget ? (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-display font-extrabold uppercase tracking-wider shrink-0 ${
                isYourTurn
                  ? activeTarget.type === 'ban'
                    ? 'bg-[#F5B700] text-[#0A0E17] shadow-[0_0_12px_rgba(245,183,0,0.4)]'
                    : 'bg-emerald-400 text-[#0A0E17] shadow-[0_0_12px_rgba(52,211,153,0.4)]'
                  : 'bg-[#FF2A5F] text-white shadow-[0_0_12px_rgba(255,42,95,0.45)]'
              }`}
            >
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              {isYourTurn
                ? activeTarget.type === 'ban'
                  ? 'YOUR BAN'
                  : 'YOUR PICK'
                : activeTarget.type === 'ban'
                  ? 'ENEMY BAN'
                  : 'ENEMY PICK'}
            </span>
          ) : null}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-sm sm:text-base font-extrabold tracking-wide text-white leading-tight">
                {turnHeadline}
              </span>
              {nextStep && (
                <span className="px-1.5 py-0.5 rounded bg-[#0A0E17]/75 border border-slate-700 text-[10px] font-mono-num font-bold text-slate-300">
                  Step {nextStep.stepNumber}/{totalSteps}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-200/90 mt-0.5">
              <span>{turnDetail}</span>
              {followingStep && !isComplete && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0A0E17]/80 border border-slate-700/80 text-[10px] font-mono-num font-semibold text-slate-300">
                  <ArrowRight className="w-2.5 h-2.5 text-[#F5B700]" />
                  Next:{' '}
                  <strong
                    className={
                      followingStep.side === userSide ? 'text-emerald-300' : 'text-rose-300'
                    }
                  >
                    {followingStep.side === userSide ? 'YOUR' : 'ENEMY'} {followingStep.shortLabel}
                  </strong>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Quick Undo + Built-In On-Site Stage Shot Clock */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {lastActionNotice && (
            <span className="hidden xl:inline-flex items-center px-2 py-1 rounded-md bg-[#0A0E17]/85 border border-emerald-500/35 text-[10.5px] font-semibold text-emerald-200 max-w-[260px] truncate">
              {lastActionNotice}
            </span>
          )}

          {onUndo && (
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#0A0E17]/90 border border-slate-600 text-slate-200 hover:border-[#F5B700] hover:text-[#F5B700] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Undo last pick or ban (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
          )}

          {/* On-Site Draft Shot Clock (30s / 45s / 60s) */}
          <div
            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border ${
              clockUrgent
                ? 'bg-[#FF2A5F]/25 border-[#FF2A5F] text-white animate-pulse'
                : clockWarn
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-[#0A0E17]/90 border-slate-700 text-slate-200'
            }`}
            title="On-Site Stage Shot Clock — automatically resets to full time whenever you lock a pick or ban while running!"
          >
            <Timer className="w-3.5 h-3.5 text-[#00E5FF] shrink-0" />
            <span className="font-mono-num text-sm font-extrabold min-w-[28px] text-center">
              {clockSeconds}s
            </span>
            <button
              type="button"
              onClick={() => setClockRunning((v) => !v)}
              className={`p-1 rounded transition-colors cursor-pointer ${
                clockRunning
                  ? 'bg-amber-500/25 text-amber-200 hover:bg-amber-500/40'
                  : 'bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/40'
              }`}
              title={clockRunning ? 'Pause Shot Clock' : 'Start On-Site Shot Clock'}
            >
              {clockRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
            </button>
            <button
              type="button"
              onClick={() => setClockSeconds(effectiveDuration)}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              title="Reset Shot Clock"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setClockAudioEnabled((v) => !v)}
              className={`p-1 rounded transition-colors cursor-pointer ${
                clockAudioEnabled
                  ? 'bg-[#00E5FF]/20 text-[#00E5FF]'
                  : 'text-slate-500 hover:text-slate-200 hover:bg-slate-800'
              }`}
              title={
                clockAudioEnabled
                  ? 'Shot-Clock 10s/5s Audio Chime ON (click to mute)'
                  : 'Enable 10s/5s Shot-Clock Audio Chime'
              }
              aria-label="Toggle shot-clock sound"
            >
              {clockAudioEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => {
                const idx = CLOCK_PRESETS.indexOf(clockPreset);
                const next = CLOCK_PRESETS[(idx + 1) % CLOCK_PRESETS.length];
                setClockPreset(next);
                setClockSeconds(
                  next === 'auto' ? (activeTarget?.type === 'ban' ? 30 : 45) : next
                );
              }}
              className="px-1.5 py-0.5 rounded bg-slate-800/90 text-[9.5px] font-mono-num font-bold text-slate-300 hover:text-white cursor-pointer"
              title="Cycle turn timer mode: Auto (30s Ban / 45s Pick), 30s, 45s, 60s"
            >
              {clockPreset === 'auto' ? '30B/45P' : `${clockPreset}s`}
            </button>
          </div>
        </div>
      </div>

      {/* ROW 2: CLEAN GROUPED LOBBY RULES (Custom vs Tournament + 6B/10B | Your Side + Team Drop | Auto-Step) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* Cluster 1: Exact 2 MLBB 5v5 Sequences (Custom Lobby vs Tournament Lobby) + 6B/10B Ban Count */}
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80">
            <div
              className="inline-flex items-center"
              role="group"
              aria-label="5v5 Draft Lobby Sequence"
            >
              <button
                type="button"
                onClick={() => onChangeSequenceMode('custom')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                  !isTournamentSeq
                    ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/45'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
                title="Custom Lobby Sequence: All Bans upfront (6B or 10B), then continuous 1-2-2-2-2-1 Snake Picks"
              >
                <Shield className="w-3 h-3" />
                Custom Lobby
              </button>
              <button
                type="button"
                onClick={() => onChangeSequenceMode('tournament')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                  isTournamentSeq
                    ? 'bg-[#F5B700]/22 text-[#F5B700] border border-[#F5B700]/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
                title="Tournament Lobby (Official MPL / M-Series 2-Phase Draft): Phase 1 Bans → Phase 1 Picks → Phase 2 Bans (Red 1st) → Phase 2 Picks (Red 1st)"
              >
                <Trophy className="w-3 h-3" />
                Tournament Lobby
              </button>
            </div>

            <span className="h-4 w-px bg-slate-700/80 mx-0.5" />

            <div className="inline-flex items-center" role="group" aria-label="Ban Format">
              {([6, 10] as BanMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onBanModeChange(mode)}
                  className={`px-1.5 py-1 rounded text-[10.5px] font-mono-num font-bold transition-colors cursor-pointer ${
                    banMode === mode
                      ? 'bg-slate-700 text-white border border-slate-500'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                  title={
                    mode === 6
                      ? '6-Ban Lobby (3 bans per side)'
                      : '10-Ban Lobby (5 bans per side — Official Mythic+ / MPL)'
                  }
                >
                  {mode}B
                </button>
              ))}
            </div>
          </div>

          {/* Cluster 2: Your Team Side + 5-Player Team Info Drop */}
          <div className="inline-flex items-center gap-1 rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80">
            <div className="inline-flex items-center" role="group" aria-label="Your Drafting Side">
              <button
                type="button"
                onClick={() => onChangeUserSide('blue')}
                className={`px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                  userSide === 'blue'
                    ? 'bg-[#00E5FF]/22 text-[#00E5FF] border border-[#00E5FF]/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
                title="Drafting as Blue Side (First Pick — B1 Anchor & Leave-2-OP-Open strategy)"
              >
                My Side: Blue (1st)
              </button>
              <button
                type="button"
                onClick={() => onChangeUserSide('red')}
                className={`px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                  userSide === 'red'
                    ? 'bg-[#FF2A5F]/22 text-[#FF2A5F] border border-[#FF2A5F]/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
                title="Drafting as Red Side (Second Pick — R1-R2 Double Response & Guaranteed R5 Last Counter)"
              >
                My Side: Red (2nd)
              </button>
            </div>

            {onOpenTeamRoster && (
              <>
                <span className="h-4 w-px bg-slate-700/80 mx-0.5" />
                <button
                  type="button"
                  onClick={onOpenTeamRoster}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                    teamRosterHeroCount > 0
                      ? 'bg-[#F5B700]/20 text-[#F5B700]'
                      : 'text-slate-300 hover:text-[#F5B700]'
                  }`}
                  title="Drop in your full 5-player tournament roster (best picks, WR%, Games, MMR Title, Recent Form & Confidence)"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Team Drop</span>
                  {teamRosterHeroCount > 0 && (
                    <span className="px-1 rounded bg-[#F5B700]/25 font-mono-num text-[10px]">
                      {teamRosterHeroCount}
                    </span>
                  )}
                </button>
              </>
            )}

            {onOpenEnemyScout && (
              <>
                <span className="h-4 w-px bg-slate-700/80 mx-0.5" />
                <button
                  type="button"
                  onClick={onOpenEnemyScout}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                    enemyScoutHeroCount > 0
                      ? 'bg-[#FF2A5F]/20 text-rose-200'
                      : 'text-slate-300 hover:text-rose-200'
                  }`}
                  title="Log opponent comfort picks per lane to automatically surface Scout Target-Bans"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>Scout</span>
                  {enemyScoutHeroCount > 0 && (
                    <span className="px-1 rounded bg-[#FF2A5F]/25 font-mono-num text-[10px]">
                      {enemyScoutHeroCount}
                    </span>
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <div className="hidden md:flex items-center gap-1.5">
            <div className="w-20 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#00E5FF] via-[#F5B700] to-[#10B981] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="text-[10.5px] font-mono-num text-slate-400">
              {completedSteps}/{totalSteps}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleAutoAdvance}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
              autoAdvance
                ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-200'
                : 'bg-transparent border-slate-700/70 text-slate-400 hover:text-slate-200'
            }`}
            title="Auto-Next automatically jumps to the exact next Ban/Pick turn after every click!"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                autoAdvance ? 'bg-[#10B981]' : 'bg-slate-500'
              }`}
            />
            Auto-Next: {autoAdvance ? 'ON' : 'FREE'}
          </button>
        </div>
      </div>

      {/* ROW 3: PHASE-LABELED INTERACTIVE CLICKABLE DRAFT SEQUENCE RIBBON */}
      <div className="flex flex-wrap items-center gap-1 pt-1.5 border-t border-slate-800/80">
        {draftSequence.map((st, idx) => {
          const hero = getStepHero(st);
          const isCurrent =
            activeTarget?.type === st.type &&
            activeTarget?.side === st.side &&
            activeTarget?.index === st.index;
          const isMineStep = st.side === userSide;
          const prevPhase = idx > 0 ? draftSequence[idx - 1].phase : null;
          const phaseStart = idx === 0 || prevPhase !== st.phase;

          const sideAccent =
            st.side === 'blue'
              ? isCurrent
                ? 'bg-[#00E5FF]/30 border-[#00E5FF] text-white ring-1 ring-[#00E5FF] shadow-[0_0_12px_rgba(0,229,255,0.4)] scale-[1.04]'
                : hero
                  ? 'bg-[#00E5FF]/12 border-[#00E5FF]/40 text-cyan-200'
                  : 'bg-[#0D1320] border-slate-800 text-slate-400 hover:border-[#00E5FF]/50 hover:text-cyan-200'
              : isCurrent
                ? 'bg-[#FF2A5F]/30 border-[#FF2A5F] text-white ring-1 ring-[#FF2A5F] shadow-[0_0_12px_rgba(255,42,95,0.4)] scale-[1.04]'
                : hero
                  ? 'bg-[#FF2A5F]/12 border-[#FF2A5F]/40 text-rose-200'
                  : 'bg-[#0D1320] border-slate-800 text-slate-400 hover:border-[#FF2A5F]/50 hover:text-rose-200';

          return (
            <React.Fragment key={`seq-${st.stepNumber}`}>
              {phaseStart && (
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono-num font-bold uppercase tracking-wider shrink-0 ${
                    idx > 0 ? 'ml-1' : ''
                  } ${
                    st.phase === 'ban1' || st.phase === 'ban2'
                      ? 'bg-[#F5B700]/12 text-[#F5B700] border border-[#F5B700]/30'
                      : 'bg-slate-800/90 text-slate-300 border border-slate-700'
                  }`}
                >
                  {getPhaseBadgeLabel(st.phase)}
                </span>
              )}
              <button
                type="button"
                onClick={() =>
                  onSelectStep({ type: st.type, side: st.side, index: st.index })
                }
                title={`${isMineStep ? 'YOUR TURN · ' : 'ENEMY TURN · '}${st.label}${hero ? ` — ${hero.name}` : ' (click to jump here)'}`}
                className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-md border text-[10px] font-mono-num font-bold shrink-0 transition-all cursor-pointer ${sideAccent}`}
              >
                {isMineStep && !hero && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isCurrent ? 'bg-emerald-300 animate-ping' : 'bg-emerald-400/75'
                    }`}
                  />
                )}
                <span className="opacity-90">{st.shortLabel}</span>
                {hero && (
                  <span className="px-1 rounded bg-[#0A0E17]/85 text-[9px] text-white">
                    {hero.initials}
                  </span>
                )}
              </button>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

