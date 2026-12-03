import React from 'react';
import { CheckCircle2, Crosshair, Radio } from 'lucide-react';
import type { ActiveTarget, DraftSlot, DraftStep } from '../types/draft';

interface DraftPhaseBannerProps {
  activeTarget: ActiveTarget;
  nextStep: DraftStep | null;
  completedSteps: number;
  totalSteps: number;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  autoAdvance: boolean;
  onToggleAutoAdvance: () => void;
}

export const DraftPhaseBanner: React.FC<DraftPhaseBannerProps> = ({
  activeTarget,
  nextStep,
  completedSteps,
  totalSteps,
  blueSlots,
  redSlots,
  autoAdvance,
  onToggleAutoAdvance,
}) => {
  const progressPct = Math.round((completedSteps / Math.max(totalSteps, 1)) * 100);
  const isComplete = completedSteps >= totalSteps && !activeTarget;

  let targetText = 'Click any Ban or Pick slot to edit freely';
  let targetSideClass = 'border-slate-700/70 text-slate-300';

  if (activeTarget) {
    const teamLabel = activeTarget.side === 'blue' ? 'ALLIED BLUE' : 'ENEMY RED';
    if (activeTarget.type === 'ban') {
      targetText = `${teamLabel} · BAN SLOT #${activeTarget.index + 1} — Select hero to ban`;
    } else {
      const slot =
        activeTarget.side === 'blue'
          ? blueSlots[activeTarget.index]
          : redSlots[activeTarget.index];
      targetText = `${teamLabel} · ${slot?.lane ?? 'FLEX'} LANE (PICK #${
        activeTarget.index + 1
      }) — Select hero below`;
    }
    targetSideClass =
      activeTarget.side === 'blue'
        ? 'border-[#00E5FF]/50 bg-[#00E5FF]/10 text-[#00E5FF]'
        : 'border-[#FF2A5F]/50 bg-[#FF2A5F]/10 text-[#FF2A5F]';
  }

  return (
    <div className="hud-panel rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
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
      </div>

      <div className="flex items-center gap-3 ml-auto">
        {/* Progress bar */}
        <div className="hidden sm:flex items-center gap-2">
          <div className="w-28 h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#00E5FF] via-[#F5B700] to-[#10B981] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="text-[11px] font-mono-num text-slate-400">
            {completedSteps}/{totalSteps}
          </span>
        </div>

        {/* Auto-advance turn toggle */}
        <button
          type="button"
          onClick={onToggleAutoAdvance}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
            autoAdvance
              ? 'bg-slate-800/90 border-slate-600 text-slate-200'
              : 'bg-transparent border-slate-700/70 text-slate-400 hover:text-slate-200'
          }`}
          title="Automatically advance to the next Ranked Draft ban/pick step after each selection"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              autoAdvance ? 'bg-[#10B981]' : 'bg-slate-500'
            }`}
          />
          Ranked Order: {autoAdvance ? 'ON' : 'FREE'}
        </button>
      </div>
    </div>
  );
};
