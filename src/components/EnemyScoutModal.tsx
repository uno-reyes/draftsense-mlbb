import React, { useMemo, useState } from 'react';
import { Crosshair, Search, Trash2, X } from 'lucide-react';
import type { Hero, Lane, RankBracket } from '../types/draft';
import { LANES } from '../data/metaLoader';
import {
  countScoutedHeroes,
  createEmptyEnemyScout,
  saveEnemyScout,
  type EnemyScoutProfile,
} from '../utils/enemyScout';
import { HeroAvatar, LANE_COLORS, LaneIcon } from './HeroAvatar';

interface EnemyScoutModalProps {
  open: boolean;
  profile: EnemyScoutProfile;
  heroes: Hero[];
  heroMap: Map<string, Hero>;
  bracket: RankBracket;
  onSave: (next: EnemyScoutProfile) => void;
  onClose: () => void;
}

export const EnemyScoutModal: React.FC<EnemyScoutModalProps> = ({
  open,
  profile,
  heroes,
  heroMap,
  bracket,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<EnemyScoutProfile>(profile);
  const [activeLane, setActiveLane] = useState<Lane>('Jungle');
  const [search, setSearch] = useState('');

  React.useEffect(() => {
    if (open) {
      setDraft(profile);
      setSearch('');
    }
  }, [open, profile]);

  const filteredHeroes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return heroes
      .filter((h) => {
        if (!q) return h.lanes.includes(activeLane);
        return (
          h.name.toLowerCase().includes(q) ||
          h.roles.some((r) => r.toLowerCase().includes(q)) ||
          h.lanes.some((l) => l.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.stats[bracket].banRate - a.stats[bracket].banRate)
      .slice(0, 24);
  }, [heroes, activeLane, search, bracket]);

  if (!open) return null;

  const laneList = draft.lanes[activeLane] ?? [];
  const totalCount = countScoutedHeroes(draft);

  const toggleHero = (heroId: string) => {
    setDraft((prev) => {
      const cur = prev.lanes[activeLane] ?? [];
      const exists = cur.includes(heroId);
      const nextList = exists
        ? cur.filter((id) => id !== heroId)
        : cur.length >= 5
          ? [...cur.slice(1), heroId]
          : [...cur, heroId];
      return {
        ...prev,
        lanes: {
          ...prev.lanes,
          [activeLane]: nextList,
        },
      };
    });
  };

  const handleApply = () => {
    saveEnemyScout(draft);
    onSave(draft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Enemy Squad Scout & Target-Ban Profile"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto hud-panel rounded-2xl border border-[#FF2A5F]/50 bg-[#0B101D] shadow-[0_0_40px_rgba(255,42,95,0.2)]">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 py-3.5 bg-gradient-to-r from-[#FF2A5F]/20 via-[#0E1424] to-[#0B101D] border-b border-[#FF2A5F]/35">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FF2A5F]/20 border border-[#FF2A5F]/55 flex items-center justify-center">
              <Crosshair className="w-5 h-5 text-[#FF2A5F]" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold uppercase tracking-wide text-white leading-tight">
                Enemy Squad Scout &amp; Target Bans
              </h2>
              <p className="text-[11px] text-slate-300">
                Log enemy comfort picks per lane — DraftSense automatically flags them as{' '}
                <strong className="text-rose-200">Scout Target-Bans</strong> during Ban Phase.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Squad Name + Enable Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-[#0F1626] border border-slate-800 p-3">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <label className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                Enemy Squad:
              </label>
              <input
                type="text"
                value={draft.squadName}
                onChange={(e) => setDraft((p) => ({ ...p, squadName: e.target.value }))}
                placeholder="e.g. Team Liquid PH / Scrim Squad"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0A0E17] border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-[#FF2A5F]"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, enabled: !p.enabled }))}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  draft.enabled
                    ? 'bg-[#FF2A5F]/20 text-rose-200 border-[#FF2A5F]/60'
                    : 'bg-[#0A0E17] text-slate-400 border-slate-700'
                }`}
              >
                Target Bans: {draft.enabled ? 'ACTIVE' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => setDraft(createEmptyEnemyScout())}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#0A0E17] border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear All
              </button>
            </div>
          </div>

          {/* 5 Lane Tabs */}
          <div className="grid grid-cols-5 gap-1.5">
            {LANES.map((lane) => {
              const cnt = draft.lanes[lane]?.length ?? 0;
              const active = activeLane === lane;
              return (
                <button
                  key={lane}
                  type="button"
                  onClick={() => setActiveLane(lane)}
                  className={`flex flex-col items-center gap-1 py-2 px-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#FF2A5F]/18 border-[#FF2A5F]/65 text-white shadow-[0_0_12px_rgba(255,42,95,0.18)]'
                      : 'bg-[#0F1626] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-1">
                    <LaneIcon lane={lane} className="w-3.5 h-3.5" />
                    <span>{lane}</span>
                  </div>
                  <span className="text-[9.5px] font-mono-num text-rose-300">
                    {cnt}/5 mains
                  </span>
                </button>
              );
            })}
          </div>

          {/* Currently Scouted Heroes for Active Lane */}
          <div className="rounded-xl bg-[#0F1626] border border-[#FF2A5F]/30 p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-rose-200 uppercase tracking-wider">
                Enemy {activeLane} Signature Mains ({laneList.length}/5)
              </span>
              <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${LANE_COLORS[activeLane]}`}>
                {activeLane}
              </span>
            </div>
            {laneList.length === 0 ? (
              <p className="text-xs text-slate-400">
                No comfort heroes logged for enemy {activeLane} yet — click heroes below to add.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {laneList.map((id) => {
                  const h = heroMap.get(id);
                  if (!h) return null;
                  return (
                    <button
                      key={`scout-${id}`}
                      type="button"
                      onClick={() => toggleHero(id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FF2A5F]/18 border border-[#FF2A5F]/55 text-xs font-bold text-white hover:bg-[#FF2A5F]/30 cursor-pointer"
                      title="Click to remove"
                    >
                      <HeroAvatar hero={h} size="xs" />
                      <span>{h.name}</span>
                      <X className="w-3 h-3 text-rose-300" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Quick Hero Search & Add Grid */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search any hero to add to enemy ${activeLane} pool...`}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0A0E17] border border-slate-700 text-xs text-white focus:outline-none focus:border-[#FF2A5F]"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 max-h-[240px] overflow-y-auto pr-1">
              {filteredHeroes.map((h) => {
                const selected = laneList.includes(h.id);
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => toggleHero(h.id)}
                    className={`flex items-center gap-2 p-2 rounded-lg border text-left transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#FF2A5F]/22 border-[#FF2A5F] text-white'
                        : 'bg-[#0F1626] border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <HeroAvatar hero={h} size="xs" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold truncate">{h.name}</div>
                      <div className="text-[9.5px] font-mono-num text-slate-400">
                        {h.stats[bracket].tier}-Tier · {h.stats[bracket].banRate.toFixed(0)}%B
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-slate-800 bg-[#0A0E17]/90">
          <span className="text-[11px] font-mono-num text-slate-400">
            Total Scouted Threat Pool: <strong className="text-rose-300">{totalCount} heroes</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-4 py-1.5 rounded-lg text-xs font-extrabold bg-gradient-to-r from-[#FF2A5F] to-rose-500 text-white shadow-[0_0_16px_rgba(255,42,95,0.35)] hover:brightness-110 cursor-pointer"
            >
              Save Enemy Scout
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
