import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  Check,
  Clock,
  Flame,
  KeyRound,
  Layers,
  Link2,
  Map as MapIcon,
  RotateCcw,
  Sparkles,
  User,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import type { AppMode, RankBracket } from '../types/draft';
import { BRACKET_OPTIONS, formatMetaTimestamp } from '../data/metaLoader';

interface HeaderProps {
  appMode: AppMode;
  onAppModeChange: (m: AppMode) => void;
  bracket: RankBracket;
  onBracketChange: (b: RankBracket) => void;
  onQuickFill: () => void;
  onSwapSides: () => void;
  onReset: () => void;
  onShareDraft: () => void;
  shareCopied: boolean;
  onOpenSavedDrafts?: () => void;
  savedDraftCount?: number;
  onOpenProfile: () => void;
  poolCount: number;
  loggedMatchCount: number;
  onOpenAISettings: () => void;
  hasGeminiKey: boolean;
  lastUpdated: string;
  patchVersion: string;
  heroCount: number;
  activePresetLabel: string | null;
}

export const Header: React.FC<HeaderProps> = ({
  appMode,
  onAppModeChange,
  bracket,
  onBracketChange,
  onQuickFill,
  onSwapSides,
  onReset,
  onShareDraft,
  shareCopied,
  onOpenSavedDrafts,
  savedDraftCount = 0,
  onOpenProfile,
  poolCount,
  loggedMatchCount,
  onOpenAISettings,
  hasGeminiKey,
  lastUpdated,
  patchVersion,
  heroCount,
  activePresetLabel,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/85 bg-[#0A0E17]/95 backdrop-blur-md">
      <div className="max-w-[1600px] mx-auto px-3 sm:px-5">
        {/* ROW 1: Brand Identity | Primary 4-Stage Workflow Navigation | Account & AI Settings */}
        <div className="py-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Custom DraftSense Esports Logo + Brand */}
          <div className="flex items-center gap-3 shrink-0 group">
            <div
              className="relative flex items-center justify-center w-11 h-11 rounded-xl p-[1.5px] bg-gradient-to-br from-[#00E5FF] via-[#F5B700] to-[#00E5FF] animate-logo-aura transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-2 shrink-0"
              title="DraftSense MLBB — Created by Reyes, Uno C. · Contributor: Aron James Lusares (@Sky-1Disciple1)"
            >
              <img
                src="/logo-draftsense.png?v=2"
                alt="DraftSense MLBB Official Logo"
                className="w-full h-full object-cover rounded-[10px] bg-[#0A0E17]"
              />
              <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#10B981] ring-2 ring-[#0A0E17]" />
              </span>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-wider text-white leading-none">
                  DRAFT<span className="wordmark-shimmer">SENSE</span>{' '}
                  <span className="text-[#F5B700]">MLBB</span>
                </h1>
                <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono-num font-bold uppercase tracking-wider bg-[#F5B700]/15 text-[#F5B700] border border-[#F5B700]/35">
                  {patchVersion}
                </span>
              </div>
              <div className="text-[10.5px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                <span>
                  by <strong className="text-slate-200">Reyes, Uno C.</strong> &amp;{' '}
                  <strong className="text-slate-200">Aron James Lusares</strong>
                </span>
                <span className="text-slate-600">·</span>
                <span
                  className="inline-flex items-center gap-1 text-emerald-400/95"
                  title="Verified Live Multi-API Telemetry: 133/133 Heroes from Official Moonton GMS Mythical Glory+ ONLY (50+ Stars, zero Legend noise) + 698 Pro Games across MPL ID, PH, MY & KH"
                >
                  <Clock className="w-3 h-3" />
                  {formatMetaTimestamp(lastUpdated)} · {heroCount} Heroes ·{' '}
                  <strong className="text-emerald-300">✓ Glory+ &amp; MPL Verified</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Center: Logical 4-Stage Chronological Workflow Navigation */}
          <nav
            className="inline-flex flex-wrap items-center rounded-xl bg-[#111726] p-1 border border-slate-700/80 shadow-inner"
            role="tablist"
            aria-label="Primary Workspace Navigation"
          >
            <button
              type="button"
              role="tab"
              aria-selected={appMode === 'arena'}
              onClick={() => onAppModeChange('arena')}
              className={`inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                appMode === 'arena'
                  ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/55 shadow-[0_0_12px_rgba(0,229,255,0.18)]'
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span className="xl:hidden">5v5 Arena</span>
              <span className="hidden xl:inline">5v5 Draft Arena</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={appMode === 'soloq'}
              onClick={() => onAppModeChange('soloq')}
              className={`inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                appMode === 'soloq'
                  ? 'bg-[#F5B700]/22 text-[#F5B700] border border-[#F5B700]/55 shadow-[0_0_12px_rgba(245,183,0,0.18)]'
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span className="xl:hidden">Solo-Q</span>
              <span className="hidden xl:inline">Solo-Q Copilot</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={appMode === 'builds'}
              onClick={() => onAppModeChange('builds')}
              className={`inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                appMode === 'builds'
                  ? 'bg-violet-500/22 text-violet-200 border border-violet-400/55 shadow-[0_0_12px_rgba(139,92,246,0.2)]'
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="xl:hidden">Builds</span>
              <span className="hidden xl:inline">Builds, Emblems &amp; Lanes</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={appMode === 'strategy'}
              onClick={() => onAppModeChange('strategy')}
              className={`inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                appMode === 'strategy'
                  ? 'bg-emerald-500/22 text-emerald-200 border border-emerald-400/55 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span className="xl:hidden">Map</span>
              <span className="hidden xl:inline">Strategy Map</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={appMode === 'patch'}
              onClick={() => onAppModeChange('patch')}
              className={`inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                appMode === 'patch'
                  ? 'bg-amber-500/22 text-amber-200 border border-amber-400/55 shadow-[0_0_12px_rgba(245,183,0,0.2)]'
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span className="xl:hidden">Patch</span>
              <span className="hidden xl:inline">Patch Meta Lab</span>
            </button>
          </nav>

          {/* Right: Personal Preferences & AI Key Cluster (Always stays visible with full label!) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#121826] border border-[#F5B700]/45 text-[#F5B700] hover:bg-[#F5B700]/15 transition-colors cursor-pointer"
              title="Set your Main/Comfort/Avoid heroes & log match results"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>My Pool</span>
              {(poolCount > 0 || loggedMatchCount > 0) && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#F5B700]/20 text-[10px] font-mono-num">
                  {poolCount > 0 ? poolCount : `${loggedMatchCount}g`}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenAISettings}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                hasGeminiKey
                  ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-[#00E5FF]/12 border-[#00E5FF]/45 text-[#00E5FF] hover:bg-[#00E5FF]/20'
              }`}
              title="Configure optional Gemini AI Coach & Build Optimizer key"
            >
              {hasGeminiKey ? (
                <Sparkles className="w-3.5 h-3.5" />
              ) : (
                <KeyRound className="w-3.5 h-3.5" />
              )}
              <span>{hasGeminiKey ? 'AI · Live' : 'Set AI Key'}</span>
            </button>
          </div>
        </div>

        {/* ROW 2: Sleek Grouped Context Strip — Data & Format Settings (Left) | Draft Actions (Right) */}
        <div className="py-1.5 border-t border-slate-800/75 flex flex-wrap items-center justify-between gap-2">
          {/* Group A: Meta Bracket + Ban Rules (Data & Rules together!) */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="hidden xl:inline text-[10px] font-bold uppercase tracking-widest text-slate-500">
                Meta Telemetry:
              </span>
              <div
                className="inline-flex items-center rounded-lg bg-[#111726] p-0.5 border border-slate-800"
                role="group"
                aria-label="Rank Bracket Selection"
              >
                {BRACKET_OPTIONS.map((opt) => {
                  const active = bracket === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onBracketChange(opt.id)}
                      title={opt.description}
                      className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-[#00E5FF]/18 text-[#00E5FF] border border-[#00E5FF]/45'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      <span className="hidden md:inline">{opt.label}</span>
                      <span className="md:hidden">{opt.shortLabel}</span>
                    </button>
                  );
                })}
              </div>

              {activePresetLabel && appMode === 'arena' && (
                <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded bg-[#00E5FF]/10 border border-[#00E5FF]/30 text-[10px] font-semibold text-[#00E5FF]">
                  Preset: {activePresetLabel}
                </span>
              )}
            </div>

          {/* Group B: Draft Board Actions (Auto-Fill, Swap, Share, Reset — all draft state controls together!) */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onQuickFill}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-gradient-to-r from-[#00E5FF] to-cyan-400 text-[#0A0E17] hover:brightness-110 transition-all shadow-[0_0_12px_rgba(0,229,255,0.22)] cursor-pointer"
              title="Populate a realistic 5v5 meta draft immediately (click again to cycle matchups)"
            >
              <Zap className="w-3.5 h-3.5 fill-current" />
              <span>Auto-Fill Meta</span>
            </button>

            <div className="inline-flex items-center rounded-lg bg-[#111726] p-0.5 border border-slate-800 gap-0.5">
              {(appMode === 'arena' || appMode === 'soloq') && (
                <button
                  type="button"
                  onClick={onSwapSides}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold text-slate-300 hover:text-[#00E5FF] hover:bg-slate-800/80 transition-colors cursor-pointer"
                  title="Swap Blue and Red Sides"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Swap</span>
                </button>
              )}

              {onOpenSavedDrafts && (
                <button
                  type="button"
                  onClick={onOpenSavedDrafts}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold text-slate-300 hover:text-[#F5B700] hover:bg-slate-800/80 transition-colors cursor-pointer"
                  title="Open Saved Scrims & Draft Library"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Scrims</span>
                  {savedDraftCount > 0 && (
                    <span className="px-1 rounded bg-[#F5B700]/20 text-[#F5B700] text-[9.5px] font-mono-num font-bold">
                      {savedDraftCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onShareDraft}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                  shareCopied
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-300 hover:text-[#00E5FF] hover:bg-slate-800/80'
                }`}
                title={shareCopied ? 'Shareable link copied!' : 'Copy shareable draft link'}
              >
                {shareCopied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{shareCopied ? 'Copied' : 'Share'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!confirmReset) {
                    setConfirmReset(true);
                    return;
                  }
                  setConfirmReset(false);
                  onReset();
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                  confirmReset
                    ? 'bg-[#FF2A5F]/25 text-rose-100 border border-[#FF2A5F]/60'
                    : 'text-slate-300 hover:text-[#FF2A5F] hover:bg-slate-800/80'
                }`}
                title={confirmReset ? 'Click again to confirm resetting active draft' : 'Reset active draft'}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{confirmReset ? 'Confirm?' : 'Reset'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
