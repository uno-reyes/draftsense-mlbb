import React, { useState } from 'react';
import {
  ArrowRight,
  Award,
  Ban,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Layers,
  RotateCcw,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type {
  DraftAnalysisResult,
  DraftSlot,
  Hero,
  SeriesGameAdaptation,
  TeamSide,
} from '../types/draft';

export type SeriesFormat = 'single' | 'bo3' | 'bo5' | 'bo7';

export interface SeriesGameRecord {
  gameNumber: number;
  winner: TeamSide;
  predictedWinner: TeamSide | 'even';
  blueWinProb: number;
  blueHeroIds: string[];
  redHeroIds: string[];
  adaptation?: SeriesGameAdaptation;
}

interface SeriesTrackerBarProps {
  seriesFormat: SeriesFormat;
  onChangeSeriesFormat: (fmt: SeriesFormat) => void;
  globalBanEnabled: boolean;
  onToggleGlobalBan: () => void;
  seriesGames: SeriesGameRecord[];
  globalBannedHeroIds: Set<string>;
  heroMap: Map<string, Hero>;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  blueBans: (string | null)[];
  redBans: (string | null)[];
  analysis: DraftAnalysisResult;
  isDraftComplete: boolean;
  onLogGameResult: (winner: TeamSide) => void;
  onResetSeries: () => void;
  onJumpToBuilds: () => void;
  onOpenBroadcastCard?: () => void;
  onOpenPostGameScout?: () => void;
}

export const SeriesTrackerBar: React.FC<SeriesTrackerBarProps> = ({
  seriesFormat,
  onChangeSeriesFormat,
  globalBanEnabled,
  onToggleGlobalBan,
  seriesGames,
  globalBannedHeroIds,
  heroMap,
  blueSlots,
  redSlots,
  blueBans,
  redBans,
  analysis,
  isDraftComplete,
  onLogGameResult,
  onResetSeries,
  onJumpToBuilds,
  onOpenBroadcastCard,
  onOpenPostGameScout,
}) => {
  const [copiedCard, setCopiedCard] = useState(false);
  const [showGlobalPool, setShowGlobalPool] = useState(false);
  const [showSeriesHistory, setShowSeriesHistory] = useState(false);

  const blueWins = seriesGames.filter((g) => g.winner === 'blue').length;
  const redWins = seriesGames.filter((g) => g.winner === 'red').length;
  const currentGameNum = seriesGames.length + 1;
  const maxGames =
    seriesFormat === 'bo7' ? 7 : seriesFormat === 'bo5' ? 5 : seriesFormat === 'bo3' ? 3 : 1;
  const winsNeeded = Math.ceil(maxGames / 2);
  const seriesDecided =
    seriesFormat !== 'single' && (blueWins >= winsNeeded || redWins >= winsNeeded);
  const latestAdaptation =
    [...seriesGames].reverse().find((g) => Boolean(g.adaptation))?.adaptation ?? null;

  const scoredGames = seriesGames.filter((g) => g.predictedWinner !== 'even');
  const accurateGames = scoredGames.filter((g) => g.predictedWinner === g.winner).length;

  const hasAnyPicks = analysis.blueHeroCount + analysis.redHeroCount > 0;

  const handleCopyDraftCard = async () => {
    const fmtLine = (slots: DraftSlot[]) =>
      slots
        .map((s) => `${s.lane}: ${s.heroId ? heroMap.get(s.heroId)?.name ?? s.heroId : '—'}`)
        .join(' | ');
    const fmtBans = (bans: (string | null)[]) =>
      bans
        .filter((x): x is string => Boolean(x))
        .map((id) => heroMap.get(id)?.name ?? id)
        .join(', ') || 'None';

    const header =
      seriesFormat !== 'single'
        ? `**DraftSense MLBB · ${seriesFormat.toUpperCase()} Game ${currentGameNum} (Blue ${blueWins}–${redWins} Red${globalBanEnabled ? ' · Global Ban ON' : ''})**`
        : `**DraftSense MLBB · 5v5 Draft Card**`;

    const lines = [
      header,
      `Predicted Win Rate: **Blue ${analysis.blueWinProb.toFixed(1)}%** vs **Red ${analysis.redWinProb.toFixed(1)}%**`,
      `Blue Picks: ${fmtLine(blueSlots)}`,
      `Blue Bans: ${fmtBans(blueBans)}`,
      `Red Picks: ${fmtLine(redSlots)}`,
      `Red Bans: ${fmtBans(redBans)}`,
      ...(analysis.proFramework
        ? [
            `Comps: Blue (${analysis.proFramework.blue.comp5Label}) vs Red (${analysis.proFramework.red.comp5Label})`,
          ]
        : []),
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedCard(true);
      window.setTimeout(() => setCopiedCard(false), 1800);
    } catch {
      // ignore clipboard denial
    }
  };

  const globalBannedNames = [...globalBannedHeroIds]
    .map((id) => heroMap.get(id)?.name ?? id)
    .sort();

  return (
    <div className="hud-panel rounded-xl px-3.5 py-2.5 border border-slate-700/75 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Series Mode + Optional Global Ban (Fearless Draft) */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80"
            role="group"
            aria-label="Series Format"
          >
            {(
              [
                { id: 'single', label: 'Single' },
                { id: 'bo3', label: 'BO3' },
                { id: 'bo5', label: 'BO5' },
                { id: 'bo7', label: 'BO7' },
              ] as { id: SeriesFormat; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeSeriesFormat(opt.id)}
                className={`px-2 py-1 rounded text-[10.5px] font-mono-num font-bold transition-colors cursor-pointer ${
                  seriesFormat === opt.id
                    ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {seriesFormat !== 'single' && (
            <>
              <button
                type="button"
                onClick={onToggleGlobalBan}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer ${
                  globalBanEnabled
                    ? 'bg-[#FF2A5F]/20 text-rose-200 border-[#FF2A5F]/60 shadow-[0_0_10px_rgba(255,42,95,0.18)]'
                    : 'bg-[#0A0E17] text-slate-400 border-slate-700 hover:text-slate-200'
                }`}
                title="Optional Fearless / Global Ban: heroes picked in earlier games of this BO3/BO5 series are automatically locked out in subsequent games."
              >
                <Ban className="w-3 h-3" />
                <span>Global Ban: {globalBanEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0A101E] border border-slate-700/80 text-[10.5px] font-mono-num font-bold">
                <Trophy className="w-3 h-3 text-[#F5B700]" />
                <span className="text-[#00E5FF]">Blue {blueWins}</span>
                <span className="text-slate-500">–</span>
                <span className="text-[#FF2A5F]">{redWins} Red</span>
                <span className="text-slate-400">
                  · {seriesDecided ? 'Series Done' : `Game ${currentGameNum}/${maxGames}`}
                </span>
              </span>

              {globalBanEnabled && globalBannedHeroIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setShowGlobalPool((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FF2A5F]/12 border border-[#FF2A5F]/40 text-[10px] font-mono-num font-bold text-rose-200 hover:bg-[#FF2A5F]/20 cursor-pointer"
                >
                  <span>{globalBannedHeroIds.size} Fearless Locked</span>
                  {showGlobalPool ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              )}

              {scoredGames.length > 0 && (
                <span className="text-[10px] font-mono-num text-emerald-300 bg-emerald-500/12 border border-emerald-500/35 px-2 py-1 rounded-lg font-bold">
                  AI Accuracy: {accurateGames}/{scoredGames.length}
                </span>
              )}

              {seriesGames.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowSeriesHistory((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#00E5FF]/12 border border-[#00E5FF]/40 text-[10px] font-mono-num font-bold text-cyan-200 hover:bg-[#00E5FF]/20 cursor-pointer"
                  title="Inspect Game-by-Game Series Memory & recurring picks across this BO3/BO5/BO7"
                >
                  <span>Series Log ({seriesGames.length})</span>
                  {showSeriesHistory ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              )}

              {seriesGames.length > 0 && (
                <button
                  type="button"
                  onClick={onResetSeries}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-[#0A0E17] border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
                  title="Reset BO3/BO5 series score and Global Ban pool"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Series
                </button>
              )}
            </>
          )}
        </div>

        {/* Right: Post-Game Screenshot AI + Log Result + Broadcast Grade + Copy Card + Builds */}
        <div className="flex flex-wrap items-center gap-1.5">
          {seriesFormat !== 'single' && !seriesDecided && onOpenPostGameScout && (
            <button
              type="button"
              onClick={onOpenPostGameScout}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-gradient-to-r from-violet-500/25 to-[#00E5FF]/20 text-cyan-100 border border-violet-400/60 hover:brightness-125 transition-all cursor-pointer"
              title="Upload or paste (Ctrl+V) Game Equipment & Data screenshots so Gemini Vision adapts your next-game bans & picks"
            >
              <Camera className="w-3.5 h-3.5 text-[#00E5FF]" />
              <span>Post-Game AI (G{currentGameNum})</span>
            </button>
          )}

          {seriesFormat !== 'single' && hasAnyPicks && !seriesDecided && (
            <div className="inline-flex items-center gap-1 bg-[#0A0E17] border border-slate-700/80 rounded-lg p-0.5">
              <span className="text-[9.5px] font-bold uppercase text-slate-400 px-1.5">
                Log G{currentGameNum}:
              </span>
              <button
                type="button"
                onClick={() => onLogGameResult('blue')}
                className="px-2 py-1 rounded text-[10px] font-bold bg-[#00E5FF]/18 text-[#00E5FF] hover:bg-[#00E5FF]/30 transition-colors cursor-pointer"
                title="Log Blue Side win & advance to next game in series"
              >
                Blue Won →
              </button>
              <button
                type="button"
                onClick={() => onLogGameResult('red')}
                className="px-2 py-1 rounded text-[10px] font-bold bg-[#FF2A5F]/18 text-rose-200 hover:bg-[#FF2A5F]/30 transition-colors cursor-pointer"
                title="Log Red Side win & advance to next game in series"
              >
                Red Won →
              </button>
            </div>
          )}

          {hasAnyPicks && onOpenBroadcastCard && (
            <button
              type="button"
              onClick={onOpenBroadcastCard}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition-all cursor-pointer ${
                isDraftComplete
                  ? 'bg-violet-500/25 text-violet-100 border-violet-400/70 shadow-[0_0_12px_rgba(139,92,246,0.3)] hover:bg-violet-500/35'
                  : 'bg-[#0D1320] border-slate-700 text-violet-200 hover:border-violet-400/60'
              }`}
              title="Open Broadcast Draft Grade (S+–C), Autopsy & 1-Click HD PNG Card Download"
            >
              <Award className="w-3.5 h-3.5 text-[#F5B700]" />
              <span>Grade &amp; PNG Card</span>
            </button>
          )}

          {hasAnyPicks && (
            <button
              type="button"
              onClick={handleCopyDraftCard}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-[#0D1320] border border-slate-700 text-slate-200 hover:border-[#00E5FF]/50 hover:text-white transition-colors cursor-pointer"
              title="Copy formatted 5v5 Draft Summary Card for Discord or team scrim notes"
            >
              {copiedCard ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Copied Card!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Copy Draft Card</span>
                </>
              )}
            </button>
          )}

          {hasAnyPicks && (
            <button
              type="button"
              onClick={onJumpToBuilds}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition-all cursor-pointer ${
                isDraftComplete
                  ? 'bg-gradient-to-r from-[#F5B700] to-amber-400 text-[#0A0E17] border-[#F5B700] shadow-[0_0_14px_rgba(245,183,0,0.35)] hover:brightness-110'
                  : 'bg-[#F5B700]/15 text-[#F5B700] border-[#F5B700]/45 hover:bg-[#F5B700]/25'
              }`}
              title="Jump straight to Builds, Emblems & Spells for this draft"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{isDraftComplete ? 'Draft Locked → My Build & Emblem' : 'Builds & Emblems'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Previous Game Post-Match AI Adaptation Briefing (Auto-Fed Into Current Game AI & Smart Bans!) */}
      {seriesFormat !== 'single' && latestAdaptation && (
        <div className="pt-2 border-t border-slate-800/80 rounded-lg bg-violet-500/[0.07] border border-violet-400/30 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-500/25 text-violet-200 border border-violet-400/45 font-mono-num font-bold text-[9.5px] uppercase shrink-0">
              <Sparkles className="w-3 h-3 text-[#F5B700]" />
              G{latestAdaptation.gameNumber} AI Intel ({latestAdaptation.scoreline})
            </span>
            <span className="text-slate-200 leading-snug">
              <strong className="text-emerald-300">Pivot:</strong> {latestAdaptation.draftPivotNextGame}
            </span>
          </div>
          {latestAdaptation.mustBanNextGameNames.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 shrink-0">
              <span className="text-[9.5px] font-mono-num font-bold uppercase text-rose-300">
                Respect-Ban:
              </span>
              {latestAdaptation.mustBanNextGameNames.map((n) => (
                <span
                  key={`adapt-ban-${n}`}
                  className="px-1.5 py-0.5 rounded bg-[#FF2A5F]/20 border border-[#FF2A5F]/50 text-[10px] font-bold text-rose-100"
                >
                  {n}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Expandable BO3/BO5/BO7 Series Memory Timeline & Tendency Summary */}
      {seriesFormat !== 'single' && showSeriesHistory && seriesGames.length > 0 && (() => {
        const heroFreq = new Map<string, number>();
        const allMustBans = new Set<string>();
        for (const g of seriesGames) {
          for (const id of [...g.blueHeroIds, ...g.redHeroIds]) {
            heroFreq.set(id, (heroFreq.get(id) ?? 0) + 1);
          }
          if (g.adaptation?.mustBanNextGameNames) {
            for (const n of g.adaptation.mustBanNextGameNames) allMustBans.add(n);
          }
        }
        const recurring = [...heroFreq.entries()]
          .filter(([, cnt]) => cnt >= 2)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6);

        return (
          <div className="pt-2 border-t border-slate-800/80 space-y-2 text-[10.5px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-num font-bold uppercase text-[#00E5FF]">
                Series Memory Timeline (Auto-Saved Across Refresh)
              </span>
              {recurring.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[9.5px] font-bold uppercase text-amber-300">Recurring Picks:</span>
                  {recurring.map(([id, cnt]) => (
                    <span
                      key={`rec-${id}`}
                      className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-amber-200 font-semibold"
                    >
                      {heroMap.get(id)?.name ?? id} ×{cnt}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              {seriesGames.map((g) => (
                <div
                  key={`sg-${g.gameNumber}`}
                  className="rounded-lg bg-[#0A101E] border border-slate-800 p-2 space-y-1"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-mono-num font-bold text-white">Game {g.gameNumber}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold uppercase ${
                        g.winner === 'blue'
                          ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/40'
                          : 'bg-[#FF2A5F]/20 text-rose-200 border border-[#FF2A5F]/40'
                      }`}
                    >
                      {g.winner === 'blue' ? 'Blue Won' : 'Red Won'}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-300 truncate">
                    <span className="text-[#00E5FF] font-semibold">B:</span>{' '}
                    {g.blueHeroIds.map((id) => heroMap.get(id)?.name ?? id).join(', ') || '—'}
                  </div>
                  <div className="text-[10px] text-slate-300 truncate">
                    <span className="text-[#FF2A5F] font-semibold">R:</span>{' '}
                    {g.redHeroIds.map((id) => heroMap.get(id)?.name ?? id).join(', ') || '—'}
                  </div>
                  {g.adaptation?.draftPivotNextGame && (
                    <div className="text-[9.5px] text-violet-200 bg-violet-500/10 border border-violet-400/25 rounded px-1.5 py-0.5 truncate">
                      Scout: {g.adaptation.draftPivotNextGame}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {allMustBans.size > 0 && (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                <span className="text-[9.5px] font-mono-num font-bold uppercase text-rose-300">
                  Cumulative Series Target-Bans:
                </span>
                {[...allMustBans].map((name) => (
                  <span
                    key={`cum-ban-${name}`}
                    className="px-1.5 py-0.5 rounded bg-[#FF2A5F]/18 border border-[#FF2A5F]/45 text-rose-100 font-bold text-[10px]"
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Expandable Global-Banned (Fearless) Hero Chips */}
      {seriesFormat !== 'single' && globalBanEnabled && showGlobalPool && globalBannedNames.length > 0 && (
        <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5 text-[10px]">
          <span className="font-mono-num font-bold uppercase text-rose-300">
            Global-Banned Pool (Played Earlier in Series):
          </span>
          {globalBannedNames.map((name) => (
            <span
              key={`gb-${name}`}
              className="px-2 py-0.5 rounded bg-[#FF2A5F]/12 border border-[#FF2A5F]/35 text-rose-200 font-semibold"
            >
              {name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
