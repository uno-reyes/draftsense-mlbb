import React from 'react';
import {
  BrainCircuit,
  Crosshair,
  Loader2,
  Shield,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import type { DeepCoachResponse, MapVariantId, TacticalReportData } from '../types/draft';
import { getSeason42MapGameplan } from '../utils/mapDraftEngine';
import { LANE_COLORS, LaneIcon } from './HeroAvatar';

interface TacticalReportProps {
  report: TacticalReportData;
  mapVariant?: MapVariantId;
  deepCoach: DeepCoachResponse | null;
  deepCoachLoading: boolean;
  deepCoachNotice: string | null;
  hasAnyPicks: boolean;
  hasGeminiKey: boolean;
  onGenerateDeepCoach: () => void;
  onOpenAISettings: () => void;
}

export const TacticalReport: React.FC<TacticalReportProps> = ({
  report,
  mapVariant = 'healing_turtle',
  deepCoach,
  deepCoachLoading,
  deepCoachNotice,
  hasAnyPicks,
  hasGeminiKey,
  onGenerateDeepCoach,
  onOpenAISettings,
}) => {
  const categoryIcon = (cat: TacticalReportData['tactics'][number]['category']) => {
    if (cat === 'win_condition') return <Trophy className="w-4 h-4 text-[#10B981]" />;
    if (cat === 'key_threat') return <Target className="w-4 h-4 text-[#FF2A5F]" />;
    return <Crosshair className="w-4 h-4 text-[#F5B700]" />;
  };

  return (
    <section
      className="hud-panel rounded-xl p-4 sm:p-5"
      aria-label="Why They Are Winning — Tactical Breakdown"
    >
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-800/90">
        <div>
          <div className="flex items-center gap-2">
            <BrainCircuit className="w-5 h-5 text-[#F5B700]" />
            <h2 className="font-display text-lg sm:text-xl font-bold uppercase tracking-wider text-white">
              Why They Are Winning — Tactical Breakdown
            </h2>
          </div>
          <p className="text-xs text-slate-300 mt-1">{report.headline}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!hasAnyPicks || deepCoachLoading}
            onClick={onGenerateDeepCoach}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold bg-gradient-to-r from-[#F5B700] to-amber-400 text-[#0A0E17] hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed transition-all shadow-[0_0_18px_rgba(245,183,0,0.24)] cursor-pointer"
          >
            {deepCoachLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Analyzing Matchup...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Generate Deep AI Coach Breakdown
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenAISettings}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              hasGeminiKey
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/20'
                : 'bg-[#121826] border-[#00E5FF]/45 text-[#00E5FF] hover:bg-[#00E5FF]/15'
            }`}
          >
            {hasGeminiKey ? 'API Key · Live' : 'Paste API Key'}
          </button>
        </div>
      </div>

      {/* Season 42 Active Map Macro Gameplan */}
      {(() => {
        const mapPlan = getSeason42MapGameplan(mapVariant);
        return (
          <div className="mt-3 rounded-lg bg-[#0D1320] border border-slate-700/70 px-3 py-2 flex flex-wrap items-center gap-2 text-xs">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: mapPlan.accent }}
            />
            <span className="font-bold text-white shrink-0">{mapPlan.label}:</span>
            <span className="text-slate-300">{mapPlan.tip}</span>
          </div>
        );
      })()}

      {/* Detected Lineup Archetypes (Blue vs Red) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
        {[
          {
            sideLabel: 'Allied Blue Archetype',
            archetype: report.blueArchetype,
            borderClass: 'border-[#00E5FF]/35 bg-[#00E5FF]/[0.04]',
            titleColor: 'text-[#00E5FF]',
          },
          {
            sideLabel: 'Enemy Red Archetype',
            archetype: report.redArchetype,
            borderClass: 'border-[#FF2A5F]/35 bg-[#FF2A5F]/[0.04]',
            titleColor: 'text-[#FF2A5F]',
          },
        ].map((item) => (
          <div
            key={item.sideLabel}
            className={`rounded-xl border p-3.5 ${item.borderClass}`}
          >
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              {item.sideLabel}
            </div>
            <div className={`font-display text-lg font-bold mt-0.5 ${item.titleColor}`}>
              {item.archetype.name}
            </div>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              {item.archetype.description}
            </p>
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              {item.archetype.signatureTraits.map((trait) => (
                <span
                  key={trait}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#0A0E17]/80 border border-slate-700/80 text-slate-300"
                >
                  {trait}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* 3 Concrete Actionable Winning Tactics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mt-4">
        {report.tactics.map((bullet, idx) => (
          <div
            key={`${bullet.category}-${idx}`}
            className="rounded-xl bg-[#0D1320]/90 border border-slate-800 p-3.5 flex flex-col"
          >
            <div className="flex items-start gap-2 mb-2">
              <div className="p-1.5 rounded-lg bg-slate-800/90 border border-slate-700/80 shrink-0">
                {categoryIcon(bullet.category)}
              </div>
              <h3 className="font-display font-bold text-sm text-white leading-snug">
                {bullet.title}
              </h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed flex-1">
              {bullet.body}
            </p>
            {bullet.recommendedItems && bullet.recommendedItems.length > 0 && (
              <div className="mt-2.5 pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5">
                <Shield className="w-3 h-3 text-[#F5B700]" />
                {bullet.recommendedItems.map((item) => (
                  <span
                    key={item}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#F5B700]/12 text-[#F5B700] border border-[#F5B700]/30"
                  >
                    {item}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Deep AI Coach Breakdown Output */}
      {deepCoach && (
        <div className="mt-5 rounded-xl border border-[#F5B700]/35 bg-[#0A0E17]/90 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#F5B700]" />
              <h3 className="font-display text-base font-bold uppercase tracking-wider text-white">
                Deep Coach Lane-by-Lane &amp; Macro Briefing
              </h3>
            </div>
            <span
              className={`text-[10px] font-mono-num font-bold uppercase px-2 py-0.5 rounded border ${
                deepCoach.source === 'gemini'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-[#00E5FF]/12 text-[#00E5FF] border-[#00E5FF]/35'
              }`}
            >
              {deepCoach.source === 'gemini' ? 'Live Gemini AI' : 'Built-In Tactical Coach'} ·{' '}
              {deepCoach.modelUsed}
            </span>
          </div>

          {deepCoachNotice && (
            <div className="rounded-lg bg-slate-800/70 border border-slate-700/80 px-3 py-2 text-[11px] text-slate-300 flex items-center justify-between gap-2">
              <span>{deepCoachNotice}</span>
              <button
                type="button"
                onClick={onOpenAISettings}
                className="shrink-0 text-[#00E5FF] font-semibold hover:underline cursor-pointer"
              >
                API Key Settings
              </button>
            </div>
          )}

          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
            {deepCoach.executiveSummary}
          </p>

          {/* Lane-by-Lane Matchup Table */}
          <div>
            <h4 className="text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-2">
              Lane-by-Lane Breakdown
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
              {deepCoach.laneMatchups.map((lm) => (
                <div
                  key={lm.lane}
                  className="rounded-lg bg-[#121826] border border-slate-800 p-2.5 flex flex-col"
                >
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${LANE_COLORS[lm.lane]}`}
                    >
                      <LaneIcon lane={lm.lane} className="w-3 h-3" />
                      {lm.lane}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase ${
                        lm.edge === 'blue'
                          ? 'text-[#00E5FF]'
                          : lm.edge === 'red'
                            ? 'text-[#FF2A5F]'
                            : 'text-slate-400'
                      }`}
                    >
                      {lm.edge === 'even' ? 'Even' : `${lm.edge} edge`}
                    </span>
                  </div>
                  <div className="text-xs font-bold mb-1">
                    <span className="text-[#00E5FF]">{lm.blueHero}</span>
                    <span className="text-slate-500 mx-1">vs</span>
                    <span className="text-[#FF2A5F]">{lm.redHero}</span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug flex-1">
                    {lm.advice}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Phase Macro Gameplan + Priority Items */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="lg:col-span-2 rounded-lg bg-[#121826] border border-slate-800 p-3 space-y-2">
              <h4 className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                Macro Objective Timeline
              </h4>
              <div className="text-xs text-slate-300 space-y-1.5 leading-relaxed">
                <p>
                  <span className="font-bold text-[#00E5FF]">Early (0–6m): </span>
                  {deepCoach.macroGameplan.early}
                </p>
                <p>
                  <span className="font-bold text-[#F5B700]">Mid (6–12m): </span>
                  {deepCoach.macroGameplan.mid}
                </p>
                <p>
                  <span className="font-bold text-[#10B981]">Late (12+m): </span>
                  {deepCoach.macroGameplan.late}
                </p>
              </div>
            </div>

            <div className="rounded-lg bg-[#121826] border border-slate-800 p-3 space-y-2.5">
              <h4 className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                Counter-Item Priorities
              </h4>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#00E5FF] mb-1">
                  For Blue Team
                </div>
                <div className="flex flex-wrap gap-1">
                  {deepCoach.itemizationPriorities.forBlue.map((item) => (
                    <span
                      key={`b-${item}`}
                      className="text-[10px] px-2 py-0.5 rounded bg-[#00E5FF]/10 text-cyan-200 border border-[#00E5FF]/30"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-[#FF2A5F] mb-1">
                  For Red Team
                </div>
                <div className="flex flex-wrap gap-1">
                  {deepCoach.itemizationPriorities.forRed.map((item) => (
                    <span
                      key={`r-${item}`}
                      className="text-[10px] px-2 py-0.5 rounded bg-[#FF2A5F]/10 text-rose-200 border border-[#FF2A5F]/30"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {deepCoach.draftAdjustmentNote && (
            <div className="rounded-lg bg-[#F5B700]/10 border border-[#F5B700]/30 px-3 py-2 text-xs text-amber-200">
              <span className="font-bold uppercase text-[#F5B700] mr-1.5">
                Coach Takeaway:
              </span>
              {deepCoach.draftAdjustmentNote}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
