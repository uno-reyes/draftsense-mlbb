import React from 'react';
import {
  ArrowLeftRight,
  Check,
  Clock,
  KeyRound,
  Layers,
  Link2,
  Map as MapIcon,
  RotateCcw,
  Shield,
  Sparkles,
  User,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import type { AppMode, BanMode, RankBracket } from '../types/draft';
import { BRACKET_OPTIONS, formatMetaTimestamp } from '../data/metaLoader';

interface HeaderProps {
  appMode: AppMode;
  onAppModeChange: (m: AppMode) => void;
  bracket: RankBracket;
  onBracketChange: (b: RankBracket) => void;
  banMode: BanMode;
  onBanModeChange: (m: BanMode) => void;
  onQuickFill: () => void;
  onSwapSides: () => void;
  onReset: () => void;
  onShareDraft: () => void;
  shareCopied: boolean;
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
  banMode,
  onBanModeChange,
  onQuickFill,
  onSwapSides,
  onReset,
  onShareDraft,
  shareCopied,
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
  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0A0E17]/92 backdrop-blur-md">
      <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Brand (Uno's GitHub Profile Logo) + Live Meta Timestamp */}
          <div className="flex items-center gap-3">
            <div
              className="relative flex items-center justify-center w-10 h-10 rounded-xl p-[1.5px] bg-gradient-to-br from-[#00E5FF] via-[#F5B700]/75 to-[#FF2A5F] shadow-[0_0_18px_rgba(0,229,255,0.28)] shrink-0"
              title="DraftSense MLBB — Created by Reyes, Uno C. & Antigravity AI"
            >
              <img
                src="/logo-uno.png"
                alt="Reyes, Uno C. — DraftSense MLBB Logo"
                className="w-full h-full object-cover object-top rounded-[10px] bg-[#0A0E17]"
              />
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#10B981] ring-2 ring-[#0A0E17]" />
            </div>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white leading-none">
                  DRAFT<span className="text-[#00E5FF]">SENSE</span>{' '}
                  <span className="text-[#F5B700]">MLBB</span>
                </h1>
                <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono-num font-bold uppercase tracking-wider bg-[#F5B700]/15 text-[#F5B700] border border-[#F5B700]/35">
                  {patchVersion}
                </span>
                <span className="hidden xl:inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-[#00E5FF]/10 text-cyan-200 border border-[#00E5FF]/30">
                  by Reyes, Uno C.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1 text-emerald-400/90 font-medium">
                  <Clock className="w-3 h-3" />
                  Meta Last Updated: {formatMetaTimestamp(lastUpdated)} · {heroCount} Heroes
                </span>
                {activePresetLabel && appMode === 'arena' && (
                  <span className="hidden md:inline-flex items-center gap-1 text-[#00E5FF] font-medium">
                    • Preset: {activePresetLabel}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Controls Row */}
          <div className="flex flex-wrap items-center gap-2">
            {/* App Mode Switcher: 5v5 Arena | Solo-Q | Builds & Laning | Strategy Map */}
            <div
              className="inline-flex flex-wrap items-center rounded-lg bg-[#121826] p-0.5 border border-[#F5B700]/35"
              role="group"
              aria-label="Draft Mode Switcher"
            >
              <button
                type="button"
                onClick={() => onAppModeChange('arena')}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  appMode === 'arena'
                    ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>5v5 Arena</span>
              </button>
              <button
                type="button"
                onClick={() => onAppModeChange('soloq')}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  appMode === 'soloq'
                    ? 'bg-[#F5B700]/22 text-[#F5B700] border border-[#F5B700]/55'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Solo-Q</span>
              </button>
              <button
                type="button"
                onClick={() => onAppModeChange('builds')}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  appMode === 'builds'
                    ? 'bg-violet-500/22 text-violet-300 border border-violet-400/55'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Builds &amp; Laning</span>
              </button>
              <button
                type="button"
                onClick={() => onAppModeChange('strategy')}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  appMode === 'strategy'
                    ? 'bg-emerald-500/22 text-emerald-300 border border-emerald-400/55'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>Strategy Map</span>
              </button>
            </div>
            {/* Rank Bracket Segmented Control */}
            <div
              className="inline-flex items-center rounded-lg bg-[#121826] p-0.5 border border-slate-700/80"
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
                    className={`px-2.5 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? 'bg-[#00E5FF]/18 text-[#00E5FF] border border-[#00E5FF]/45 shadow-[0_0_12px_rgba(0,229,255,0.16)]'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    <span className="hidden md:inline">{opt.label}</span>
                    <span className="md:hidden">{opt.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* 6 / 10 Ban Mode Toggle */}
            <div
              className="inline-flex items-center rounded-lg bg-[#121826] p-0.5 border border-slate-700/80"
              role="group"
              aria-label="Ban Format"
            >
              {([6, 10] as BanMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onBanModeChange(mode)}
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-mono-num font-bold transition-all cursor-pointer ${
                    banMode === mode
                      ? 'bg-[#F5B700]/20 text-[#F5B700] border border-[#F5B700]/45'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Shield className="w-3 h-3" />
                  {mode}B
                </button>
              ))}
            </div>

            {/* My Hero Pool & Match Calibration Modal Button */}
            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#121826] border border-[#F5B700]/45 text-[#F5B700] hover:bg-[#F5B700]/15 transition-colors cursor-pointer"
              title="Set your Main/Comfort/Avoid heroes & log match results for personal win-rate calibration"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">My Pool</span>
              {(poolCount > 0 || loggedMatchCount > 0) && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#F5B700]/20 text-[10px] font-mono-num">
                  {poolCount > 0 ? poolCount : `${loggedMatchCount}g`}
                </span>
              )}
            </button>

            {/* Quick Test / Auto-Fill Meta CTA */}
            <button
              type="button"
              onClick={onQuickFill}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-[#00E5FF] to-cyan-400 text-[#0A0E17] hover:brightness-110 transition-all shadow-[0_0_16px_rgba(0,229,255,0.3)] cursor-pointer"
              title="Populate a realistic 5v5 Mythic/Pro draft immediately (click again to cycle matchups)"
            >
              <Zap className="w-3.5 h-3.5 fill-current" />
              <span>Quick Test / Auto-Fill Meta</span>
            </button>

            {/* Utility buttons */}
            <button
              type="button"
              onClick={onShareDraft}
              className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                shareCopied
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                  : 'bg-[#121826] border-slate-700/80 text-slate-300 hover:text-[#00E5FF] hover:border-[#00E5FF]/40'
              }`}
              title={shareCopied ? 'Shareable link copied!' : 'Copy shareable draft link'}
              aria-label="Copy shareable draft link"
            >
              {shareCopied ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onSwapSides}
              className="p-2 rounded-lg bg-[#121826] border border-slate-700/80 text-slate-300 hover:text-[#00E5FF] hover:border-[#00E5FF]/40 transition-colors cursor-pointer"
              title="Swap Blue and Red Sides"
              aria-label="Swap Blue and Red Sides"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onReset}
              className="p-2 rounded-lg bg-[#121826] border border-slate-700/80 text-slate-300 hover:text-[#FF2A5F] hover:border-[#FF2A5F]/40 transition-colors cursor-pointer"
              title="Reset Draft"
              aria-label="Reset Draft"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenAISettings}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                hasGeminiKey
                  ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-[#00E5FF]/12 border-[#00E5FF]/45 text-[#00E5FF] hover:bg-[#00E5FF]/20'
              }`}
              title="Paste or test your Gemini AI Coach API key"
            >
              {hasGeminiKey ? (
                <Sparkles className="w-3.5 h-3.5" />
              ) : (
                <KeyRound className="w-3.5 h-3.5" />
              )}
              <span>{hasGeminiKey ? 'API Key · Live' : 'Set API Key'}</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
