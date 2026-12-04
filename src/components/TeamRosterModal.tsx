import React, { useMemo, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Flame,
  Plus,
  Sparkles,
  Star,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  Hero,
  Lane,
  PlayerConfidenceLevel,
  PlayerMasteryTier,
  PlayerRecentForm,
  TournamentTeamRoster,
} from '../types/draft';
import { LANES } from '../data/metaLoader';
import {
  computePlayerHeroReadiness,
  CONFIDENCE_LABELS,
  countRosterHeroes,
  createEmptyTeamRoster,
  createSampleProTeamRoster,
  importTeamRosterJson,
  MASTERY_TIER_META,
  RECENT_FORM_META,
  removeTeamPlayerHero,
  saveTeamRoster,
  upsertTeamPlayerHero,
} from '../utils/teamRoster';
import { searchQuickHeroes } from '../utils/quickHeroParser';

interface TeamRosterModalProps {
  open: boolean;
  onClose: () => void;
  heroes: Hero[];
  roster: TournamentTeamRoster;
  onChangeRoster: (next: TournamentTeamRoster) => void;
}

const MASTERY_ORDER: PlayerMasteryTier[] = ['global', 'local', 'expert', 'learning'];
const FORM_ORDER: PlayerRecentForm[] = ['hot', 'steady', 'rusty'];

export const TeamRosterModal: React.FC<TeamRosterModalProps> = ({
  open,
  onClose,
  heroes,
  roster,
  onChangeRoster,
}) => {
  const [activeLane, setActiveLane] = useState<Lane>('EXP');
  const [heroQuery, setHeroQuery] = useState('');
  const [selectedHeroId, setSelectedHeroId] = useState('');
  const [winRate, setWinRate] = useState(64);
  const [matches, setMatches] = useState(65);
  const [masteryTier, setMasteryTier] = useState<PlayerMasteryTier>('local');
  const [recentForm, setRecentForm] = useState<PlayerRecentForm>('hot');
  const [confidence, setConfidence] = useState<PlayerConfidenceLevel>(4);
  const [isSignature, setIsSignature] = useState(true);

  const [showJsonDrop, setShowJsonDrop] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [jsonFeedback, setJsonFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  const heroMap = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);

  const quickMatches = useMemo(() => {
    if (!heroQuery.trim()) return [];
    return searchQuickHeroes(heroes, heroQuery, new Set(), 6);
  }, [heroes, heroQuery]);

  if (!open) return null;

  const activePlayer = roster.players[activeLane];
  const totalHeroes = countRosterHeroes(roster);

  const updateRoster = (next: TournamentTeamRoster) => {
    saveTeamRoster(next);
    onChangeRoster(next);
  };

  const handleAddHero = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedId =
      selectedHeroId || (quickMatches.length > 0 ? quickMatches[0].id : '');
    if (!resolvedId) return;

    const next = upsertTeamPlayerHero(roster, activeLane, {
      heroId: resolvedId,
      winRate: Math.max(0, Math.min(100, Number(winRate) || 50)),
      matches: Math.max(1, Math.round(Number(matches) || 20)),
      masteryTier,
      recentForm,
      confidence,
      isSignature,
    });
    onChangeRoster(next);
    setHeroQuery('');
    setSelectedHeroId('');
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(roster, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleImportJson = () => {
    const res = importTeamRosterJson(jsonInput);
    if (res.ok) {
      onChangeRoster(res.roster);
      setJsonFeedback({ ok: true, msg: `Imported "${res.roster.teamName}" (${countRosterHeroes(res.roster)} heroes)!` });
      setJsonInput('');
    } else {
      setJsonFeedback({ ok: false, msg: res.error });
    }
  };

  const cycleForm = (cur: PlayerRecentForm): PlayerRecentForm => {
    const idx = FORM_ORDER.indexOf(cur);
    return FORM_ORDER[(idx + 1) % FORM_ORDER.length];
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="team-roster-title"
    >
      <div className="hud-panel w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl p-4 sm:p-5 border border-[#F5B700]/40 relative space-y-4">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white transition-colors cursor-pointer"
          aria-label="Close Tournament Team Sheet"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[#F5B700]/18 text-[#F5B700] border border-[#F5B700]/45">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 id="team-roster-title" className="font-display text-xl font-bold text-white">
                Tournament 5-Player Team Info Drop
              </h2>
              <p className="text-xs text-slate-400">
                Copy straight from each teammate&apos;s MLBB profile: <strong>Win Rate %</strong>, <strong>Matches</strong>, <strong>MMR Title</strong>, <strong>Recent Form</strong> &amp; <strong>Match-Day Confidence (1–5)</strong>.
              </p>
            </div>
          </div>
        </div>

        {/* Squad Name + Enable Toggle + Sample / JSON Import Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0A0E17] border border-slate-800 p-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
            <input
              type="text"
              value={roster.teamName}
              onChange={(e) => updateRoster({ ...roster, teamName: e.target.value })}
              placeholder="Squad Name..."
              className="px-2.5 py-1.5 rounded-lg bg-[#121826] border border-slate-700/80 text-xs font-bold text-white focus:outline-none focus:border-[#F5B700] w-48"
            />
            <button
              type="button"
              onClick={() => updateRoster({ ...roster, enabled: !roster.enabled })}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                roster.enabled
                  ? 'bg-emerald-500/18 text-emerald-300 border-emerald-500/45'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {roster.enabled ? `Formula Active (${totalHeroes} heroes)` : 'Formula Paused'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const sample = createSampleProTeamRoster();
                updateRoster(sample);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#F5B700]/18 text-[#F5B700] border border-[#F5B700]/45 hover:bg-[#F5B700]/28 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Load Sample 5-Man Squad
            </button>
            <button
              type="button"
              onClick={() => setShowJsonDrop((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#121826] text-[#00E5FF] border border-[#00E5FF]/40 hover:bg-[#00E5FF]/15 transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              JSON Drop
            </button>
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-[#121826] text-slate-300 border border-slate-700 hover:text-white transition-colors cursor-pointer"
              title="Copy full 5-player roster JSON"
            >
              {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedJson ? 'Copied' : 'Export'}
            </button>
            {totalHeroes > 0 && (
              <button
                type="button"
                onClick={() => updateRoster(createEmptyTeamRoster())}
                className="px-2 py-1.5 rounded-lg text-[11px] font-semibold text-rose-300 hover:bg-rose-500/15 border border-rose-500/30 cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        {/* Optional Bulk JSON Paste Drop Box */}
        {showJsonDrop && (
          <div className="rounded-xl bg-[#0A0E17] border border-[#00E5FF]/35 p-3 space-y-2">
            <div className="text-[11px] font-bold text-[#00E5FF]">
              Bulk Team Sheet JSON Import (Paste exported squad JSON)
            </div>
            <textarea
              rows={4}
              value={jsonInput}
              onChange={(e) => {
                setJsonInput(e.target.value);
                setJsonFeedback(null);
              }}
              placeholder='{"teamName":"My Squad","players":{"EXP":{"playerName":"...","heroPool":[{"heroId":"minotaur","winRate":70,"matches":65,"masteryTier":"global","recentForm":"hot","confidence":5,"isSignature":true}]}}}'
              className="w-full rounded-lg bg-[#121826] border border-slate-700 p-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-[#00E5FF]"
            />
            <div className="flex items-center justify-between gap-2">
              {jsonFeedback ? (
                <span className={`text-[11px] font-semibold ${jsonFeedback.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {jsonFeedback.msg}
                </span>
              ) : (
                <span className="text-[10.5px] text-slate-400">
                  Tip: Click &quot;Export&quot; to copy the template for your 5-man team.
                </span>
              )}
              <button
                type="button"
                onClick={handleImportJson}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] hover:bg-cyan-300 cursor-pointer"
              >
                Import Squad
              </button>
            </div>
          </div>
        )}

        {/* 5 Lane Player Tabs */}
        <div className="grid grid-cols-5 gap-1.5">
          {LANES.map((lane) => {
            const p = roster.players[lane];
            const active = activeLane === lane;
            return (
              <button
                key={lane}
                type="button"
                onClick={() => setActiveLane(lane)}
                className={`rounded-lg px-2 py-2 border text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-[#00E5FF]/15 border-[#00E5FF]/55 text-white'
                    : 'bg-[#0D1320] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-xs">{lane}</span>
                  <span className="font-mono-num text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-200">
                    {p.heroPool.length}
                  </span>
                </div>
                <div className="text-[10px] truncate mt-0.5 opacity-80">{p.playerName}</div>
              </button>
            );
          })}
        </div>

        {/* Active Player Editor */}
        <div className="rounded-xl bg-[#0D1320] border border-slate-800 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#00E5FF]">
                {activeLane} Player IGN:
              </span>
              <input
                type="text"
                value={activePlayer.playerName}
                onChange={(e) =>
                  updateRoster({
                    ...roster,
                    players: {
                      ...roster.players,
                      [activeLane]: { ...activePlayer, playerName: e.target.value },
                    },
                  })
                }
                className="px-2.5 py-1 rounded bg-[#0A0E17] border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-[#00E5FF] w-44"
              />
            </div>
            <span className="text-[10.5px] text-slate-400 font-mono-num">
              Formula v2: Bayesian WR (K=25) + Log Matches + MMR Title + Form + Confidence
            </span>
          </div>

          {/* Add Hero Form — Clean MLBB Profile Fields (No confusing Pick %) */}
          <form onSubmit={handleAddHero} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-4 relative">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Hero (Shorthand OK)
              </label>
              <input
                type="text"
                value={heroQuery}
                onChange={(e) => {
                  setHeroQuery(e.target.value);
                  setSelectedHeroId('');
                }}
                placeholder='e.g. "mino", "nolan", "zhuxin"...'
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0A0E17] border border-slate-700 text-xs text-white focus:outline-none focus:border-[#00E5FF]"
              />
              {quickMatches.length > 0 && !selectedHeroId && (
                <div className="absolute left-0 right-0 top-full mt-1 z-20 rounded-lg bg-[#121826] border border-slate-700 shadow-xl max-h-40 overflow-y-auto">
                  {quickMatches.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        setSelectedHeroId(h.id);
                        setHeroQuery(h.name);
                      }}
                      className="w-full text-left px-2.5 py-1.5 text-xs text-white hover:bg-[#00E5FF]/15 flex items-center justify-between cursor-pointer"
                    >
                      <span className="font-semibold">{h.name}</span>
                      <span className="text-[10px] text-slate-400">{h.lanes.join('/')}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1" title="Hero Win Rate % from your MLBB profile">
                Win Rate %
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={winRate}
                onChange={(e) => setWinRate(Number(e.target.value))}
                className="w-full px-2 py-1.5 rounded-lg bg-[#0A0E17] border border-slate-700 text-xs font-mono-num text-white focus:outline-none focus:border-[#00E5FF]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1" title="Total matches played on this hero">
                Matches
              </label>
              <input
                type="number"
                min={1}
                max={9999}
                value={matches}
                onChange={(e) => setMatches(Number(e.target.value))}
                className="w-full px-2 py-1.5 rounded-lg bg-[#0A0E17] border border-slate-700 text-xs font-mono-num text-white focus:outline-none focus:border-[#00E5FF]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1" title="In-game MMR / Hero Power title">
                MMR Title
              </label>
              <select
                value={masteryTier}
                onChange={(e) => setMasteryTier(e.target.value as PlayerMasteryTier)}
                className="w-full px-2 py-1.5 rounded-lg bg-[#0A0E17] border border-slate-700 text-xs text-white focus:outline-none focus:border-[#00E5FF] cursor-pointer"
              >
                {MASTERY_ORDER.map((tier) => (
                  <option key={tier} value={tier}>
                    {MASTERY_TIER_META[tier].short}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={!selectedHeroId && quickMatches.length === 0}
                className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] hover:bg-cyan-300 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>

            {/* Recent Form + Signature Row */}
            <div className="sm:col-span-12 flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-300">
                  <TrendingUp className="w-3.5 h-3.5 text-[#00E5FF]" />
                  Recent Form (Last 5–10g):
                </span>
                {FORM_ORDER.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setRecentForm(f)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                      recentForm === f
                        ? RECENT_FORM_META[f].colorClass
                        : 'bg-[#0A0E17] text-slate-500 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {RECENT_FORM_META[f].emoji} {RECENT_FORM_META[f].short}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIsSignature((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10.5px] font-bold border cursor-pointer ${
                  isSignature
                    ? 'bg-[#F5B700]/20 text-[#F5B700] border-[#F5B700]/50'
                    : 'bg-[#0A0E17] text-slate-400 border-slate-800'
                }`}
              >
                <Star className="w-3 h-3 fill-current" />
                {isSignature ? 'Signature Pocket ★' : 'Standard Pool'}
              </button>
            </div>

            {/* Match-Day Confidence Row */}
            <div className="sm:col-span-12 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-300">
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                Match-Day Confidence Right Now:
              </span>
              {([1, 2, 3, 4, 5] as PlayerConfidenceLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setConfidence(lvl)}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                    confidence === lvl
                      ? CONFIDENCE_LABELS[lvl].colorClass
                      : 'bg-[#0A0E17] text-slate-500 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {CONFIDENCE_LABELS[lvl].emoji} {lvl} {CONFIDENCE_LABELS[lvl].short}
                </button>
              ))}
            </div>
          </form>

          {/* Concise Formula Legend */}
          <div className="rounded-lg bg-[#0A0E17]/80 border border-slate-800/80 px-3 py-1.5 text-[10.5px] text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="inline-flex items-center gap-1 text-[#00E5FF] font-semibold">
              <Award className="w-3 h-3" /> How it works:
            </span>
            <span>
              <strong>Matches</strong> automatically replaces Pick % (prevents 3-game 100% WR bait &amp; rewards 50–100g+ mastery).
            </span>
            <span>
              <strong>Cold 1–2/5</strong> dampens historical WR so you never force a tilted pick.
            </span>
          </div>

          {/* Saved Hero Pool List for This Player (with 1-Click Live Confidence & Recent Form Toggle!) */}
          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            {activePlayer.heroPool.length === 0 ? (
              <div className="text-center py-5 text-xs text-slate-400">
                No heroes added for <strong>{activePlayer.playerName}</strong> yet — add above or click{' '}
                <strong className="text-[#F5B700]">Load Sample 5-Man Squad</strong>.
              </div>
            ) : (
              activePlayer.heroPool.map((entry) => {
                const hero = heroMap.get(entry.heroId);
                const readiness = computePlayerHeroReadiness(roster, activeLane, entry.heroId);
                const tier = entry.masteryTier ?? 'expert';
                const form = entry.recentForm ?? 'steady';
                const tierMeta = MASTERY_TIER_META[tier];
                const formMeta = RECENT_FORM_META[form];
                return (
                  <div
                    key={`${activeLane}-${entry.heroId}`}
                    className="rounded-lg bg-[#0A0E17] border border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="font-display font-bold text-sm text-white">
                        {hero?.name ?? entry.heroId}
                      </span>
                      {entry.isSignature && (
                        <span className="px-1.5 py-0.2 rounded bg-[#F5B700]/18 text-[#F5B700] border border-[#F5B700]/40 text-[9.5px] font-bold">
                          ★ SIG
                        </span>
                      )}
                      <span className="font-mono-num text-[11px] text-emerald-300 font-bold">
                        {entry.winRate}% WR
                      </span>
                      <span className="font-mono-num text-[10.5px] text-slate-400">
                        · {entry.matches}g
                      </span>
                      <span className={`text-[9.5px] font-bold px-1.5 py-0.2 rounded border ${tierMeta.colorClass}`}>
                        {tierMeta.short}
                      </span>
                      <button
                        type="button"
                        title="Click to toggle Recent Form (Hot / Steady / Rusty)"
                        onClick={() =>
                          onChangeRoster(
                            upsertTeamPlayerHero(roster, activeLane, {
                              ...entry,
                              recentForm: cycleForm(form),
                            })
                          )
                        }
                        className={`text-[9.5px] font-bold px-1.5 py-0.2 rounded border cursor-pointer ${formMeta.colorClass}`}
                      >
                        {formMeta.emoji} {formMeta.short}
                      </button>
                      {readiness && (
                        <span
                          className={`font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                            readiness.scoreDelta >= 6
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                              : readiness.scoreDelta < 0
                                ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                                : 'bg-slate-800 text-slate-200 border-slate-700'
                          }`}
                        >
                          Ready {readiness.readinessScore} ({readiness.scoreDelta >= 0 ? '+' : ''}
                          {readiness.scoreDelta})
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {([1, 2, 3, 4, 5] as PlayerConfidenceLevel[]).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          title={`Set match-day confidence: ${CONFIDENCE_LABELS[lvl].label}`}
                          onClick={() =>
                            onChangeRoster(
                              upsertTeamPlayerHero(roster, activeLane, { ...entry, confidence: lvl })
                            )
                          }
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                            entry.confidence === lvl
                              ? CONFIDENCE_LABELS[lvl].colorClass
                              : 'bg-[#121826] text-slate-500 border-slate-800 hover:text-slate-200'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          onChangeRoster(removeTeamPlayerHero(roster, activeLane, entry.heroId))
                        }
                        className="ml-1 p-1 rounded text-slate-500 hover:text-[#FF2A5F] hover:bg-slate-800 cursor-pointer"
                        aria-label={`Remove ${hero?.name ?? entry.heroId}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] hover:bg-cyan-300 cursor-pointer"
          >
            Done · Apply To Draft
          </button>
        </div>
      </div>
    </div>
  );
};
