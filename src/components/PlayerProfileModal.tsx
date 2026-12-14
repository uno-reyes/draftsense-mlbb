import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Ban,
  CheckCircle2,
  History,
  Plus,
  Search,
  Star,
  Trash2,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  DraftSlot,
  Hero,
  HeroMasteryTag,
  Lane,
  MapVariantId,
  PlayerProfile,
  TeamSide,
} from '../types/draft';
import { LANES } from '../data/metaLoader';
import {
  appendLoggedMatch,
  computeMatchLogCalibration,
  deleteLoggedMatch,
  savePlayerProfile,
  upsertHeroMastery,
} from '../utils/playerProfile';
import { HeroAvatar } from './HeroAvatar';
import { SEASON42_MAP_OPTIONS } from '../utils/mapDraftEngine';

interface PlayerProfileModalProps {
  open: boolean;
  onClose: () => void;
  heroes: Hero[];
  profile: PlayerProfile;
  onChangeProfile: (next: PlayerProfile) => void;
  // Current draft context for 1-click Match Result Logging
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  mySide: TeamSide;
  myLane: Lane | 'ALL';
  blueWinProb: number;
  activeMapVariant?: MapVariantId;
}

export const PlayerProfileModal: React.FC<PlayerProfileModalProps> = ({
  open,
  onClose,
  heroes,
  profile,
  onChangeProfile,
  blueSlots,
  redSlots,
  mySide,
  myLane,
  blueWinProb,
  activeMapVariant = 'healing_turtle',
}) => {
  const [tab, setTab] = useState<'pool' | 'matches'>('pool');
  const [search, setSearch] = useState('');
  const [laneFilter, setLaneFilter] = useState<Lane | 'ALL'>('ALL');

  // Match Log form state
  const mySlots = mySide === 'blue' ? blueSlots : redSlots;
  const defaultDraftedSlot =
    mySlots.find((s) => s.lane === myLane && s.heroId) ??
    mySlots.find((s) => s.heroId) ??
    null;

  const [logHeroId, setLogHeroId] = useState<string>(defaultDraftedSlot?.heroId ?? '');
  const [logLane, setLogLane] = useState<Lane>(
    defaultDraftedSlot?.lane ?? (myLane === 'ALL' ? 'Gold' : myLane)
  );
  const [logSide, setLogSide] = useState<TeamSide>(mySide);
  const [logResult, setLogResult] = useState<'win' | 'loss'>('win');
  const [logPhase, setLogPhase] = useState<'early' | 'mid' | 'late'>('mid');
  const [logMap, setLogMap] = useState<MapVariantId>(activeMapVariant);
  const [logNote, setLogNote] = useState('');

  // Keep Match Log pre-fill synced to the active draft whenever modal opens
  useEffect(() => {
    if (!open) return;
    setLogSide(mySide);
    setLogMap(activeMapVariant);
    if (defaultDraftedSlot?.heroId) {
      setLogHeroId(defaultDraftedSlot.heroId);
      setLogLane(defaultDraftedSlot.lane);
    } else if (myLane !== 'ALL') {
      setLogLane(myLane);
    }
  }, [open, mySide, myLane, activeMapVariant, defaultDraftedSlot?.heroId, defaultDraftedSlot?.lane]);

  const calibration = useMemo(() => computeMatchLogCalibration(profile), [profile]);

  const laneAndMapStats = useMemo(() => {
    const byLane = new Map<Lane, { wins: number; games: number }>();
    const byMap = new Map<MapVariantId, { wins: number; games: number }>();
    for (const m of profile.matches) {
      const l = byLane.get(m.myLane) ?? { wins: 0, games: 0 };
      l.games += 1;
      if (m.result === 'win') l.wins += 1;
      byLane.set(m.myLane, l);

      if (m.mapVariant) {
        const mv = byMap.get(m.mapVariant) ?? { wins: 0, games: 0 };
        mv.games += 1;
        if (m.result === 'win') mv.wins += 1;
        byMap.set(m.mapVariant, mv);
      }
    }
    return {
      lanes: Array.from(byLane.entries()).sort((a, b) => b[1].games - a[1].games),
      maps: Array.from(byMap.entries()).sort((a, b) => b[1].games - a[1].games),
    };
  }, [profile.matches]);

  const poolSummary = useMemo(() => {
    const entries = Object.values(profile.heroPool);
    return {
      mains: entries.filter((e) => e.tag === 'main'),
      comforts: entries.filter((e) => e.tag === 'comfort'),
      avoids: entries.filter((e) => e.tag === 'avoid'),
    };
  }, [profile.heroPool]);

  const filteredHeroes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...heroes]
      .filter((h) => {
        if (laneFilter !== 'ALL' && !h.lanes.includes(laneFilter)) return false;
        if (!q) return true;
        return (
          h.name.toLowerCase().includes(q) ||
          h.roles.some((r) => r.toLowerCase().includes(q)) ||
          h.lanes.some((l) => l.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const rank = (id: string) => {
          const t = profile.heroPool[id]?.tag;
          return t === 'main' ? 3 : t === 'comfort' ? 2 : t === 'avoid' ? 1 : 0;
        };
        const diff = rank(b.id) - rank(a.id);
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name);
      });
  }, [heroes, search, laneFilter, profile.heroPool]);

  if (!open) return null;

  const handleToggleWeighting = () => {
    const next = { ...profile, usePoolWeighting: !profile.usePoolWeighting };
    savePlayerProfile(next);
    onChangeProfile(next);
  };

  const handleSetTag = (heroId: string, tag: HeroMasteryTag) => {
    const current = profile.heroPool[heroId]?.tag;
    const next = upsertHeroMastery(profile, heroId, current === tag ? null : tag);
    onChangeProfile(next);
  };

  const handleSetPersonalWr = (heroId: string, rawVal: string) => {
    const current = profile.heroPool[heroId];
    if (!current) return;
    const num = Number.parseInt(rawVal, 10);
    const next = upsertHeroMastery(
      profile,
      heroId,
      current.tag,
      Number.isFinite(num) ? Math.max(0, Math.min(100, num)) : undefined
    );
    onChangeProfile(next);
  };

  const handleLogMatch = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenId = logHeroId || defaultDraftedSlot?.heroId || heroes[0]?.id;
    const heroObj = heroes.find((h) => h.id === chosenId);
    if (!heroObj) return;
    const enemySlots = logSide === 'blue' ? redSlots : blueSlots;
    const enemyHeroIds = enemySlots
      .map((s) => s.heroId)
      .filter((id): id is string => Boolean(id));
    const predictedWinPct =
      logSide === 'blue' ? Math.round(blueWinProb) : Math.round(100 - blueWinProb);

    const next = appendLoggedMatch(profile, {
      result: logResult,
      mySide: logSide,
      myLane: logLane,
      myHeroId: heroObj.id,
      myHeroName: heroObj.name,
      predictedWinPct,
      enemyHeroIds,
      decidingPhase: logPhase,
      mapVariant: logMap,
      note: logNote.trim() || undefined,
    });
    onChangeProfile(next);
    setLogNote('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0B101D] border border-slate-700/90 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-[#0D1424]">
          <div className="flex items-center gap-2.5">
            <UserCheck className="w-5 h-5 text-[#F5B700]" />
            <div>
              <h2 className="font-display text-base font-bold uppercase tracking-wider text-white">
                My Hero Pool &amp; Match Calibration
              </h2>
              <p className="text-[11px] text-slate-400">
                Saved locally — weights draft picks toward your real mains &amp; tracks your climb accuracy.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800/80 bg-[#0A0F1A]">
          <div className="inline-flex rounded-lg bg-[#0D1320] p-0.5 border border-slate-800">
            <button
              type="button"
              onClick={() => setTab('pool')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
                tab === 'pool'
                  ? 'bg-[#F5B700]/20 text-[#F5B700] border border-[#F5B700]/50'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Star className="w-3.5 h-3.5" />
              My Hero Pool ({poolSummary.mains.length + poolSummary.comforts.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('matches')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
                tab === 'matches'
                  ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Match Log ({profile.matches.length})
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={profile.usePoolWeighting}
              onChange={handleToggleWeighting}
              className="accent-[#F5B700] w-3.5 h-3.5 cursor-pointer"
            />
            <span>Prioritize My Pool in Draft</span>
          </label>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'pool' ? (
            <>
              {/* Quick Summary Counters */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-[#F5B700]/10 border border-[#F5B700]/35 py-2 px-2">
                  <div className="text-[10px] uppercase font-bold text-[#F5B700]">★ Mains (+11..+16)</div>
                  <div className="font-mono-num text-lg font-extrabold text-white">{poolSummary.mains.length}</div>
                </div>
                <div className="rounded-lg bg-[#00E5FF]/10 border border-[#00E5FF]/35 py-2 px-2">
                  <div className="text-[10px] uppercase font-bold text-[#00E5FF]">Comfort (+6)</div>
                  <div className="font-mono-num text-lg font-extrabold text-white">{poolSummary.comforts.length}</div>
                </div>
                <div className="rounded-lg bg-[#FF2A5F]/10 border border-[#FF2A5F]/35 py-2 px-2">
                  <div className="text-[10px] uppercase font-bold text-rose-300">Avoid (−20)</div>
                  <div className="font-mono-num text-lg font-extrabold text-white">{poolSummary.avoids.length}</div>
                </div>
              </div>

              {/* Search & Lane Filter */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search any of 133 MLBB heroes (e.g. Granger, Hirara, Tigreal)..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0D1320] border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#00E5FF]"
                  />
                </div>
                <div className="inline-flex flex-wrap gap-1">
                  {(['ALL', ...LANES] as const).map((ln) => (
                    <button
                      key={ln}
                      type="button"
                      onClick={() => setLaneFilter(ln)}
                      className={`px-2 py-1 rounded-md text-[10.5px] font-bold border cursor-pointer ${
                        laneFilter === ln
                          ? 'bg-[#00E5FF]/20 text-[#00E5FF] border-[#00E5FF]/55'
                          : 'bg-[#0D1320] text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {ln}
                    </button>
                  ))}
                </div>
              </div>

              {/* Hero Mastery List */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredHeroes.slice(0, 60).map((h) => {
                  const entry = profile.heroPool[h.id];
                  return (
                    <div
                      key={h.id}
                      className={`flex items-center justify-between gap-2 rounded-xl p-2 border transition-colors ${
                        entry?.tag === 'main'
                          ? 'bg-[#F5B700]/10 border-[#F5B700]/45'
                          : entry?.tag === 'comfort'
                            ? 'bg-[#00E5FF]/8 border-[#00E5FF]/40'
                            : entry?.tag === 'avoid'
                              ? 'bg-[#FF2A5F]/8 border-[#FF2A5F]/35'
                              : 'bg-[#0D1320] border-slate-800/90'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <HeroAvatar hero={h} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{h.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {h.lanes.join('/')} · {h.stats.mythical_glory.winRate.toFixed(1)}% MG
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {entry && entry.tag !== 'avoid' && (
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={entry.personalWinRate ?? ''}
                            onChange={(e) => handleSetPersonalWr(h.id, e.target.value)}
                            placeholder="WR%"
                            title="Optional: your personal Win Rate % on this hero"
                            className="w-12 px-1.5 py-1 rounded bg-[#080C15] border border-slate-700 text-[10px] font-mono-num text-white text-center focus:outline-none focus:border-[#F5B700]"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => handleSetTag(h.id, 'main')}
                          title="Tag as Main Hero (also protected by Smart Ban Recommender!)"
                          className={`px-1.5 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                            entry?.tag === 'main'
                              ? 'bg-[#F5B700] text-[#0A0E17] border-[#F5B700]'
                              : 'bg-[#080C15] text-slate-400 border-slate-700 hover:text-[#F5B700]'
                          }`}
                        >
                          ★
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetTag(h.id, 'comfort')}
                          title="Tag as Comfort Pick"
                          className={`px-1.5 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                            entry?.tag === 'comfort'
                              ? 'bg-[#00E5FF] text-[#0A0E17] border-[#00E5FF]'
                              : 'bg-[#080C15] text-slate-400 border-slate-700 hover:text-[#00E5FF]'
                          }`}
                        >
                          OK
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetTag(h.id, 'avoid')}
                          title="Avoid recommending this hero"
                          className={`px-1.5 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                            entry?.tag === 'avoid'
                              ? 'bg-[#FF2A5F] text-white border-[#FF2A5F]'
                              : 'bg-[#080C15] text-slate-400 border-slate-700 hover:text-[#FF2A5F]'
                          }`}
                        >
                          <Ban className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {filteredHeroes.length > 60 && (
                <p className="text-[10.5px] text-center text-slate-500">
                  Showing first 60 of {filteredHeroes.length} heroes — type a name above to filter instantly.
                </p>
              )}
            </>
          ) : (
            <>
              {/* Personal Match Calibration Telemetry */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-xl bg-[#0D1320] border border-slate-800 p-2.5">
                  <div className="text-[9.5px] uppercase font-bold text-slate-400">Logged WR</div>
                  <div className="font-mono-num text-base font-extrabold text-white mt-0.5">
                    {calibration.totalGames > 0 ? `${calibration.winRate}%` : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {calibration.wins}W – {calibration.losses}L
                  </div>
                </div>
                <div className="rounded-xl bg-[#0D1320] border border-slate-800 p-2.5">
                  <div className="text-[9.5px] uppercase font-bold text-emerald-400">When Favored ≥52%</div>
                  <div className="font-mono-num text-base font-extrabold text-emerald-300 mt-0.5">
                    {calibration.favoredWinRate !== null ? `${calibration.favoredWinRate}%` : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500">Draft edge conversion</div>
                </div>
                <div className="rounded-xl bg-[#0D1320] border border-slate-800 p-2.5">
                  <div className="text-[9.5px] uppercase font-bold text-[#00E5FF]">Best Lane</div>
                  <div className="text-sm font-bold text-white mt-0.5 truncate">
                    {calibration.bestLane
                      ? `${calibration.bestLane.lane} (${calibration.bestLane.winRate}%)`
                      : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {calibration.topHero ? `Top: ${calibration.topHero.heroName}` : 'Log games to calibrate'}
                  </div>
                </div>
                <div className="rounded-xl bg-[#0D1320] border border-slate-800 p-2.5">
                  <div className="text-[9.5px] uppercase font-bold text-rose-300">Top Loss Phase</div>
                  <div className="text-sm font-bold text-white uppercase mt-0.5">
                    {calibration.mostCommonLossPhase
                      ? `${calibration.mostCommonLossPhase.phase} (${calibration.mostCommonLossPhase.count})`
                      : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500">Focus review window</div>
                </div>
              </div>

              {/* 1-Click Log Match Form */}
              <form
                onSubmit={handleLogMatch}
                className="rounded-xl bg-[#0D1320] border border-[#00E5FF]/35 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <Plus className="w-3.5 h-3.5 text-[#00E5FF]" />
                    Log Completed Match Result
                  </div>
                  <span className="text-[10px] font-mono-num text-slate-400">
                    Predicted: {logSide === 'blue' ? Math.round(blueWinProb) : Math.round(100 - blueWinProb)}%
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <select
                    value={logHeroId || defaultDraftedSlot?.heroId || heroes[0]?.id || ''}
                    onChange={(e) => setLogHeroId(e.target.value)}
                    className="col-span-2 sm:col-span-2 rounded-lg bg-[#080C15] border border-slate-700 px-2 py-1.5 text-xs text-white"
                  >
                    {heroes.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={logLane}
                    onChange={(e) => setLogLane(e.target.value as Lane)}
                    className="rounded-lg bg-[#080C15] border border-slate-700 px-2 py-1.5 text-xs text-white"
                  >
                    {LANES.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>

                  <select
                    value={logPhase}
                    onChange={(e) => setLogPhase(e.target.value as 'early' | 'mid' | 'late')}
                    className="rounded-lg bg-[#080C15] border border-slate-700 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="early">Decided Early (0–6m)</option>
                    <option value="mid">Decided Mid (6–12m)</option>
                    <option value="late">Decided Late (12m+)</option>
                  </select>

                  <div className="inline-flex rounded-lg overflow-hidden border border-slate-700">
                    <button
                      type="button"
                      onClick={() => setLogResult('win')}
                      className={`flex-1 py-1.5 text-xs font-bold cursor-pointer ${
                        logResult === 'win'
                          ? 'bg-emerald-500 text-[#0A0E17]'
                          : 'bg-[#080C15] text-slate-400'
                      }`}
                    >
                      WIN
                    </button>
                    <button
                      type="button"
                      onClick={() => setLogResult('loss')}
                      className={`flex-1 py-1.5 text-xs font-bold cursor-pointer ${
                        logResult === 'loss'
                          ? 'bg-[#FF2A5F] text-white'
                          : 'bg-[#080C15] text-slate-400'
                      }`}
                    >
                      LOSS
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-lg overflow-hidden border border-slate-700 shrink-0">
                    <button
                      type="button"
                      onClick={() => setLogSide('blue')}
                      className={`px-2 py-1.5 text-[10.5px] font-bold cursor-pointer ${
                        logSide === 'blue' ? 'bg-[#00E5FF] text-[#0A0E17]' : 'bg-[#080C15] text-slate-400'
                      }`}
                    >
                      Blue
                    </button>
                    <button
                      type="button"
                      onClick={() => setLogSide('red')}
                      className={`px-2 py-1.5 text-[10.5px] font-bold cursor-pointer ${
                        logSide === 'red' ? 'bg-[#FF2A5F] text-white' : 'bg-[#080C15] text-slate-400'
                      }`}
                    >
                      Red
                    </button>
                  </div>
                  <select
                    value={logMap}
                    onChange={(e) => setLogMap(e.target.value as MapVariantId)}
                    className="rounded-lg bg-[#080C15] border border-slate-700 px-2 py-1.5 text-xs text-white shrink-0"
                    title="Season 42 Map played in this match"
                  >
                    {SEASON42_MAP_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.shortLabel}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={logNote}
                    onChange={(e) => setLogNote(e.target.value)}
                    placeholder="Optional quick note (e.g. 'Rushed Silence Robe vs Kadita, snowballed 2:00 Turtle')"
                    className="flex-1 rounded-lg bg-[#080C15] border border-slate-700 px-2.5 py-1.5 text-xs text-white placeholder-slate-500"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#00E5FF] text-[#0A0E17] text-xs font-bold hover:brightness-110 cursor-pointer shrink-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Save
                  </button>
                </div>
              </form>

              {/* Personal Win-Rate Breakdown by Lane & Season 42 Map */}
              {profile.matches.length > 0 && (
                <div className="rounded-xl bg-[#0D1320] border border-slate-800 p-3 space-y-2">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                    Your Win Rate by Lane &amp; S42 Map
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {laneAndMapStats.lanes.map(([lane, st]) => {
                      const wr = Math.round((st.wins / st.games) * 100);
                      return (
                        <span
                          key={`wr-lane-${lane}`}
                          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-mono-num border ${
                            wr >= 55
                              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                              : wr < 45
                                ? 'bg-[#FF2A5F]/12 border-[#FF2A5F]/35 text-rose-300'
                                : 'bg-slate-800/80 border-slate-700 text-slate-200'
                          }`}
                        >
                          <strong>{lane}</strong> {wr}% ({st.wins}W-{st.games - st.wins}L)
                        </span>
                      );
                    })}
                    {laneAndMapStats.maps.map(([mv, st]) => {
                      const wr = Math.round((st.wins / st.games) * 100);
                      const label =
                        SEASON42_MAP_OPTIONS.find((o) => o.id === mv)?.shortLabel ?? mv;
                      return (
                        <span
                          key={`wr-map-${mv}`}
                          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-mono-num border ${
                            wr >= 55
                              ? 'bg-[#00E5FF]/12 border-[#00E5FF]/35 text-[#00E5FF]'
                              : wr < 45
                                ? 'bg-amber-500/12 border-amber-500/35 text-amber-300'
                                : 'bg-slate-800/80 border-slate-700 text-slate-300'
                          }`}
                        >
                          <strong>{label}</strong> {wr}% ({st.wins}W-{st.games - st.wins}L)
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Recent Match History */}
              {profile.matches.length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-500">
                  <Award className="w-6 h-6 mx-auto mb-1.5 opacity-50" />
                  No logged matches yet — log your ranked games to track real win-rate calibration &amp; auto-update personal hero WR!
                </div>
              ) : (
                <div className="space-y-1.5">
                  {profile.matches.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[#0D1320] border border-slate-800 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                            m.result === 'win'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                              : 'bg-[#FF2A5F]/20 text-rose-300 border border-[#FF2A5F]/40'
                          }`}
                        >
                          {m.result}
                        </span>
                        <span className="font-bold text-white">{m.myHeroName}</span>
                        <span className="text-[10.5px] text-slate-400">
                          {m.myLane} · {m.mySide.toUpperCase()} · Pred {m.predictedWinPct}% · {m.decidingPhase}
                        </span>
                        {m.note && (
                          <span className="text-[10.5px] text-cyan-200/80 truncate hidden sm:inline">
                            — {m.note}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onChangeProfile(deleteLoggedMatch(profile, m.id))}
                        className="text-slate-500 hover:text-[#FF2A5F] cursor-pointer shrink-0"
                        title="Delete match entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Tip */}
        <div className="px-4 py-2 border-t border-slate-800 bg-[#0A0F1A] flex items-center justify-between text-[10.5px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
            Mains boost pick ranking &amp; trigger automatic counter-ban warnings during Ban Phase.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-lg bg-slate-800 text-slate-200 font-bold hover:text-white cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
