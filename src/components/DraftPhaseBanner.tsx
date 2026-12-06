import React from 'react';
import { CheckCircle2, Crosshair, Radio, Shield, Trophy, Users } from 'lucide-react';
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
  draftSequence: DraftStep[];
  banMode: BanMode;
  onBanModeChange: (mode: BanMode) => void;
  sequenceMode: DraftSequenceMode;
  onChangeSequenceMode: (mode: DraftSequenceMode) => void;
  userSide: TeamSide;
  onChangeUserSide: (side: TeamSide) => void;
  teamRosterHeroCount?: number;
  onOpenTeamRoster?: () => void;
  completedSteps: number;
  totalSteps: number;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  blueBans: (string | null)[];
  redBans: (string | null)[];
  heroMap: Map<string, Hero>;
  autoAdvance: boolean;
  onToggleAutoAdvance: () => void;
  onSelectStep: (target: ActiveTarget) => void;
}

export const DraftPhaseBanner: React.FC<DraftPhaseBannerProps> = ({
  activeTarget,
  nextStep,
  draftSequence,
  banMode,
  onBanModeChange,
  sequenceMode,
  onChangeSequenceMode,
  userSide,
  onChangeUserSide,
  teamRosterHeroCount = 0,
  onOpenTeamRoster,
  completedSteps,
  totalSteps,
  blueSlots,
  redSlots,
  blueBans,
  redBans,
  heroMap,
  autoAdvance,
  onToggleAutoAdvance,
  onSelectStep,
}) => {
  const progressPct = Math.round((completedSteps / Math.max(totalSteps, 1)) * 100);
  const isComplete = completedSteps >= totalSteps && !activeTarget;

  let targetText = 'Click any step in the sequence or any Ban/Pick slot below';
  let targetSideClass = 'border-slate-700/70 text-slate-300';

  if (activeTarget) {
    const isYourTurn = activeTarget.side === userSide;
    const teamLabel =
      activeTarget.side === 'blue'
        ? isYourTurn
          ? 'YOUR BLUE (1ST)'
          : 'ENEMY BLUE (1ST)'
        : isYourTurn
          ? 'YOUR RED (2ND)'
          : 'ENEMY RED (2ND)';
    if (activeTarget.type === 'ban') {
      targetText = `${teamLabel} · BAN #${activeTarget.index + 1} — Select hero to ban`;
    } else {
      const slot =
        activeTarget.side === 'blue'
          ? blueSlots[activeTarget.index]
          : redSlots[activeTarget.index];
      targetText = `${teamLabel} · ${slot?.lane ?? 'FLEX'} (PICK #${
        activeTarget.index + 1
      }) — Select hero below`;
    }
    targetSideClass =
      activeTarget.side === 'blue'
        ? 'border-[#00E5FF]/50 bg-[#00E5FF]/10 text-[#00E5FF]'
        : 'border-[#FF2A5F]/50 bg-[#FF2A5F]/10 text-[#FF2A5F]';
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

  const isTournamentSeq = sequenceMode === 'tournament';

  const getPhaseBadgeLabel = (phase: DraftStep['phase']): string => {
    if (!isTournamentSeq) {
      return phase === 'ban1' ? `CUSTOM BANS (${banMode}B)` : '1-2-2-2-2-1 PICKS';
    }
    if (phase === 'ban1') return 'P1 BANS';
    if (phase === 'pick1') return 'P1 PICKS';
    if (phase === 'ban2') return 'P2 BANS (RED 1ST)';
    return 'P2 PICKS (RED 1ST)';
  };

  return (
    <div className="hud-panel rounded-xl px-3.5 py-2.5 space-y-2.5 border border-slate-700/80">
      {/* Row 1: Live Turn Status | Connected Lobby Sequence & Side Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {isComplete ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
              DRAFT COMPLETE (5v5 LOCKED)
            </span>
          ) : (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold border shrink-0 ${
                nextStep?.side === 'red'
                  ? 'bg-[#FF2A5F]/15 text-[#FF2A5F] border-[#FF2A5F]/40'
                  : 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/40'
              }`}
            >
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              {nextStep ? nextStep.label : 'Free Edit Mode'}
            </span>
          )}

          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium truncate ${targetSideClass}`}
          >
            <Crosshair className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{targetText}</span>
          </div>

          <div className="hidden xl:flex items-center gap-1.5 pl-1">
            <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#00E5FF] via-[#F5B700] to-[#10B981] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="text-[10.5px] font-mono-num text-slate-400">
              {completedSteps}/{totalSteps}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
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

            <div
              className="inline-flex items-center"
              role="group"
              aria-label="Ban Format"
            >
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
            <div
              className="inline-flex items-center"
              role="group"
              aria-label="Your Drafting Side"
            >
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
                Blue (1st)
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
                Red (2nd)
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
          </div>

          <button
            type="button"
            onClick={onToggleAutoAdvance}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
              autoAdvance
                ? 'bg-slate-800/90 border-slate-600 text-slate-200'
                : 'bg-transparent border-slate-700/70 text-slate-400 hover:text-slate-200'
            }`}
            title="Automatically advance along the selected draft sequence after each click"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                autoAdvance ? 'bg-[#10B981]' : 'bg-slate-500'
              }`}
            />
            Auto-Step: {autoAdvance ? 'ON' : 'FREE'}
          </button>
        </div>
      </div>

      {/* Row 2: Phase-Labeled Interactive Clickable Draft Sequence Ribbon */}
      <div className="flex flex-wrap items-center gap-1 pt-1.5 border-t border-slate-800/80">
        {draftSequence.map((st, idx) => {
          const hero = getStepHero(st);
          const isCurrent =
            activeTarget?.type === st.type &&
            activeTarget?.side === st.side &&
            activeTarget?.index === st.index;
          const prevPhase = idx > 0 ? draftSequence[idx - 1].phase : null;
          const phaseStart = idx === 0 || prevPhase !== st.phase;

          const sideAccent =
            st.side === 'blue'
              ? isCurrent
                ? 'bg-[#00E5FF]/25 border-[#00E5FF] text-white shadow-[0_0_10px_rgba(0,229,255,0.3)]'
                : hero
                  ? 'bg-[#00E5FF]/10 border-[#00E5FF]/40 text-cyan-200'
                  : 'bg-[#0D1320] border-slate-800 text-slate-400 hover:border-[#00E5FF]/50 hover:text-cyan-200'
              : isCurrent
                ? 'bg-[#FF2A5F]/25 border-[#FF2A5F] text-white shadow-[0_0_10px_rgba(255,42,95,0.3)]'
                : hero
                  ? 'bg-[#FF2A5F]/10 border-[#FF2A5F]/40 text-rose-200'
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
                title={`${st.label}${hero ? ` — ${hero.name}` : ' (click to assign)'}`}
                className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-md border text-[10px] font-mono-num font-bold shrink-0 transition-all cursor-pointer ${sideAccent}`}
              >
                <span className="opacity-80">{st.shortLabel}</span>
                {hero && (
                  <span className="px-1 rounded bg-[#0A0E17]/80 text-[9px] text-white">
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
