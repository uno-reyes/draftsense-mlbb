import React, { useMemo, useRef, useState } from 'react';
import {
  Ban,
  Flame,
  RotateCcw,
  Sparkles,
  Swords,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import type { Hero, RankBracket, TeamSide } from '../types/draft';
import {
  parseOmniboxInput,
  searchQuickHeroes,
  type QuickInputAction,
} from '../utils/quickHeroParser';
import { HeroAvatar } from './HeroAvatar';

interface QuickDraftOmniboxProps {
  mode: 'soloq' | 'arena';
  mySide?: TeamSide;
  activeStepLabel?: string | null;
  activeStepShort?: string | null;
  activeStepType?: 'ban' | 'pick' | null;
  activeStepIsYours?: boolean;
  sequenceTag?: string | null;
  heroes: Hero[];
  bracket: RankBracket;
  unavailableIds: Set<string>;
  canUndo: boolean;
  onUndo: () => void;
  onQuickCommit: (action: QuickInputAction, heroIds: string[]) => void;
}

export const QuickDraftOmnibox: React.FC<QuickDraftOmniboxProps> = ({
  mode,
  mySide = 'blue',
  activeStepLabel = null,
  activeStepShort = null,
  activeStepType = null,
  activeStepIsYours = false,
  sequenceTag = null,
  heroes,
  bracket,
  unavailableIds,
  canUndo,
  onUndo,
  onQuickCommit,
}) => {
  const [input, setInput] = useState('');
  const [selectedAction, setSelectedAction] = useState<QuickInputAction>('auto');
  const [flashMessage, setFlashMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const parsed = useMemo(
    () => parseOmniboxInput(input, heroes, unavailableIds),
    [input, heroes, unavailableIds]
  );

  const effectiveAction: QuickInputAction = parsed.action ?? selectedAction;

  // Live dropdown matches for the token currently being typed
  const liveSuggestions = useMemo(() => {
    if (!input.trim()) return [];
    const query = parsed.activeTypingToken || input.trim();
    const alreadyInBatch = new Set([
      ...unavailableIds,
      ...parsed.matchedHeroes.slice(0, -1).map((h) => h.id),
    ]);
    return searchQuickHeroes(heroes, query, alreadyInBatch, 6);
  }, [input, parsed, heroes, unavailableIds]);

  // Top 10 highest-contest Patch 2.2.23 heroes available right now for 1-tap on-site drafting!
  const hotMetaChips = useMemo(() => {
    return heroes
      .filter((h) => !unavailableIds.has(h.id))
      .sort((a, b) => {
        const sa = a.stats[bracket];
        const sb = b.stats[bracket];
        return sb.banRate + sb.pickRate - (sa.banRate + sa.pickRate);
      })
      .slice(0, 10);
  }, [heroes, bracket, unavailableIds]);

  const showFlash = (msg: string) => {
    setFlashMessage(msg);
    window.setTimeout(() => setFlashMessage((cur) => (cur === msg ? null : cur)), 2000);
  };

  const commitHeroes = (action: QuickInputAction, list: Hero[]) => {
    if (list.length === 0) return;
    onQuickCommit(action, list.map((h) => h.id));
    setInput('');
    const enemySideLabel = mySide === 'blue' ? 'Red' : 'Blue';
    const allySideLabel = mySide === 'blue' ? 'Blue' : 'Red';
    const actionName =
      action === 'auto'
        ? activeStepShort
          ? `Sequence ${activeStepShort}`
          : 'Active Turn'
        : action === 'enemy'
          ? `Enemy ${enemySideLabel} (Auto-Lane)`
          : action === 'ally'
            ? `Your ${allySideLabel} Pick`
            : action === 'ban'
              ? 'Ban (In Sequence)'
              : 'My Pick';
    showFlash(`✓ ${list.map((h) => h.name).join(', ')} → ${actionName}`);
    inputRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsed.matchedHeroes.length > 0) {
      commitHeroes(effectiveAction, parsed.matchedHeroes);
    } else if (liveSuggestions.length > 0) {
      commitHeroes(effectiveAction, [liveSuggestions[0]]);
    }
  };

  const allySideName = mySide === 'blue' ? 'Blue' : 'Red';
  const enemySideName = mySide === 'blue' ? 'Red' : 'Blue';

  const actionButtons: {
    id: QuickInputAction;
    label: string;
    shortHint: string;
    activeClass: string;
    icon: React.FC<{ className?: string }>;
  }[] =
    mode === 'soloq'
      ? [
          {
            id: 'auto',
            label: activeStepShort ? `In Sequence (${activeStepShort})` : 'In Sequence',
            shortHint: 'Enter',
            activeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/65',
            icon: Zap,
          },
          {
            id: 'enemy',
            label: `Enemy ${enemySideName}`,
            shortHint: 'e ...',
            activeClass: 'bg-[#FF2A5F]/20 text-rose-200 border-[#FF2A5F]/65',
            icon: Swords,
          },
          {
            id: 'ally',
            label: `Ally ${allySideName}`,
            shortHint: 'a ...',
            activeClass: 'bg-[#00E5FF]/20 text-[#00E5FF] border-[#00E5FF]/65',
            icon: Users,
          },
          {
            id: 'ban',
            label: 'Ban',
            shortHint: 'b ...',
            activeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/65',
            icon: Ban,
          },
          {
            id: 'me',
            label: 'My Pick',
            shortHint: 'm ...',
            activeClass: 'bg-[#F5B700]/22 text-[#F5B700] border-[#F5B700]/65',
            icon: UserCheck,
          },
        ]
      : [
          {
            id: 'auto',
            label: activeStepShort ? `In Sequence (${activeStepShort})` : 'In Sequence',
            shortHint: 'Enter',
            activeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/65',
            icon: Zap,
          },
          {
            id: 'ally',
            label: `Your ${allySideName} Pick`,
            shortHint: 'a ...',
            activeClass: 'bg-[#00E5FF]/20 text-[#00E5FF] border-[#00E5FF]/65',
            icon: Users,
          },
          {
            id: 'enemy',
            label: `Enemy ${enemySideName} Pick`,
            shortHint: 'e ...',
            activeClass: 'bg-[#FF2A5F]/20 text-rose-200 border-[#FF2A5F]/65',
            icon: Swords,
          },
          {
            id: 'ban',
            label: 'Ban',
            shortHint: 'b ...',
            activeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/65',
            icon: Ban,
          },
        ];

  return (
    <section
      className="hud-panel rounded-xl p-3 sm:p-3.5 border border-[#00E5FF]/35 bg-[#0B111F]/95 space-y-2.5"
      aria-label="Fast On-Site Draft Quick Input"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40 text-[10px] font-mono-num font-bold uppercase tracking-wider">
            <Zap className="w-3 h-3 fill-current" />
            ON-SITE SPEED INPUT
          </span>
          {sequenceTag && (
            <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono-num font-bold text-slate-300">
              {sequenceTag}
            </span>
          )}
          {activeStepLabel && (
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono-num font-extrabold uppercase border ${
                activeStepType === 'ban'
                  ? activeStepIsYours
                    ? 'bg-amber-500/20 border-amber-400/55 text-amber-200'
                    : 'bg-[#FF2A5F]/18 border-[#FF2A5F]/50 text-rose-200'
                  : activeStepIsYours
                    ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200'
                    : 'bg-[#FF2A5F]/18 border-[#FF2A5F]/50 text-rose-200'
              }`}
            >
              NOW → {activeStepLabel}
            </span>
          )}
          <span className="text-[11px] text-slate-400 hidden xl:inline">
            Type hero(es) + Enter to lock in exact sequence, or prefix `b `, `e `, `a `.
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {flashMessage && (
            <span className="px-2 py-0.5 rounded bg-emerald-500/18 border border-emerald-400/45 text-[10px] font-bold text-emerald-200">
              {flashMessage}
            </span>
          )}
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold border border-slate-700 bg-[#0D1320] text-slate-200 hover:border-[#F5B700] hover:text-[#F5B700] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            title="Undo last draft action (Ctrl+Z)"
          >
            <RotateCcw className="w-3 h-3" />
            Undo
          </button>
        </div>
      </div>

      {/* Mode Pills + Omnibox Form */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
        <div className="inline-flex flex-wrap items-center gap-1 shrink-0">
          {actionButtons.map((btn) => {
            const Icon = btn.icon;
            const active = effectiveAction === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  setSelectedAction(btn.id);
                  inputRef.current?.focus();
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                  active
                    ? btn.activeClass
                    : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-white'
                }`}
                title={`Shortcut prefix: "${btn.shortHint}"`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{btn.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="relative flex-1 min-w-0">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              mode === 'soloq'
                ? `Fast input (${mySide === 'blue' ? 'Enemy = Red' : 'Enemy = Blue'} Auto-Lane): try "mino", "yz", "e hirara paq", "b atlas freya"...`
                : `Fast input: try "mino", "yz", "e hirara paq", "b atlas freya" then press Enter...`
            }
            className="w-full pl-3 pr-36 py-2 rounded-lg bg-[#080C15] border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00E5FF]"
          />
          <button
            type="submit"
            disabled={parsed.matchedHeroes.length === 0 && liveSuggestions.length === 0}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-extrabold bg-[#00E5FF] text-[#0A0E17] hover:brightness-110 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <Zap className="w-3 h-3 fill-current" />
            {parsed.matchedHeroes.length > 1
              ? `Add ${parsed.matchedHeroes.length} Heroes`
              : parsed.matchedHeroes[0]
                ? `Enter: ${parsed.matchedHeroes[0].name}`
                : liveSuggestions[0]
                  ? `Enter: ${liveSuggestions[0].name}`
                  : 'Enter'}
          </button>
        </form>
      </div>

      {/* Live Shorthand Autocomplete Strip (only visible while typing) */}
      {liveSuggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[10px] font-bold uppercase text-cyan-300 inline-flex items-center gap-1">
            <Sparkles className="w-3 h-3" />
            Matches:
          </span>
          {liveSuggestions.map((h, i) => (
            <button
              key={`omni-hit-${h.id}`}
              type="button"
              onClick={() => {
                const batch =
                  parsed.matchedHeroes.length > 1
                    ? [...parsed.matchedHeroes.slice(0, -1), h]
                    : [h];
                commitHeroes(effectiveAction, batch);
              }}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                i === 0
                  ? 'bg-[#00E5FF]/18 text-white border-[#00E5FF]/70'
                  : 'bg-[#0D1320] text-slate-200 border-slate-700 hover:border-[#00E5FF]'
              }`}
            >
              <HeroAvatar hero={h} size="xs" />
              <span>{h.name}</span>
              <span className="text-[9.5px] font-mono-num text-slate-400">
                {h.stats[bracket].tier}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* 1-Tap Hot-Meta Patch 2.2.23 Quick Chips (0.3s tap entry during live lobby!) */}
      {!input.trim() && hotMetaChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300 shrink-0">
            <Flame className="w-3 h-3 text-[#F5B700]" />
            1-Tap Hot Meta:
          </span>
          {hotMetaChips.map((h) => {
            const st = h.stats[bracket];
            return (
              <button
                key={`hot-${h.id}`}
                type="button"
                onClick={() => commitHeroes(effectiveAction, [h])}
                title={`1-tap to add ${h.name} (${st.tier}-Tier · ${st.banRate.toFixed(0)}% Ban · ${st.pickRate.toFixed(0)}% Pick)${h.patchNote ? ` — ${h.patchNote}` : ''}`}
                className="inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-full bg-[#0E1525] border border-slate-700/90 hover:border-[#F5B700] hover:bg-[#162035] text-[10.5px] font-semibold text-slate-100 transition-all cursor-pointer"
              >
                <HeroAvatar hero={h} size="xs" />
                <span>{h.name}</span>
                <span className="font-mono-num text-[9px] text-[#FF2A5F] font-bold">
                  {Math.round(st.banRate)}%B
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
