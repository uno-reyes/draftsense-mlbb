import type {
  Lane,
  PlayerConfidenceLevel,
  PlayerHeroReadiness,
  TeamPlayerHeroStat,
  TeamRosterPlayer,
  TournamentTeamRoster,
} from '../types/draft';
import { LANES } from '../data/metaLoader';

const STORAGE_KEY = 'draftsense_mlbb_team_roster_v1';

export const CONFIDENCE_LABELS: Record<
  PlayerConfidenceLevel,
  { short: string; label: string; emoji: string; colorClass: string }
> = {
  1: { short: 'Cold', label: '1/5 Cold / Tilted', emoji: '❄️', colorClass: 'text-rose-300 border-rose-500/45 bg-rose-500/15' },
  2: { short: 'Shaky', label: '2/5 Low Confidence', emoji: '😕', colorClass: 'text-amber-300 border-amber-500/45 bg-amber-500/15' },
  3: { short: 'Normal', label: '3/5 Standard', emoji: '😐', colorClass: 'text-slate-200 border-slate-600 bg-slate-800' },
  4: { short: 'Confident', label: '4/5 Confident', emoji: '💪', colorClass: 'text-[#00E5FF] border-[#00E5FF]/45 bg-[#00E5FF]/15' },
  5: { short: 'Peak', label: '5/5 Peak / Locked-In', emoji: '🔥', colorClass: 'text-emerald-300 border-emerald-400/50 bg-emerald-500/18' },
};

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createEmptyTeamRoster(): TournamentTeamRoster {
  const players = {} as Record<Lane, TeamRosterPlayer>;
  for (const lane of LANES) {
    players[lane] = {
      lane,
      playerName: `${lane} Player`,
      heroPool: [],
    };
  }
  return {
    teamName: 'My Tournament Squad',
    enabled: true,
    players,
  };
}

export function createSampleProTeamRoster(): TournamentTeamRoster {
  return {
    teamName: 'MPL Scrim Squad (Sample)',
    enabled: true,
    players: {
      EXP: {
        lane: 'EXP',
        playerName: 'EXP Captain',
        heroPool: [
          { heroId: 'minotaur', winRate: 71, pickRate: 34, matches: 65, confidence: 5, isSignature: true },
          { heroId: 'lukas', winRate: 64, pickRate: 28, matches: 52, confidence: 4, isSignature: true },
          { heroId: 'phoveus', winRate: 62, pickRate: 18, matches: 40, confidence: 4 },
          { heroId: 'cici', winRate: 56, pickRate: 14, matches: 30, confidence: 3 },
        ],
      },
      Jungle: {
        lane: 'Jungle',
        playerName: 'Jungler Carry',
        heroPool: [
          { heroId: 'nolan', winRate: 67, pickRate: 36, matches: 110, confidence: 5, isSignature: true },
          { heroId: 'freya', winRate: 65, pickRate: 26, matches: 74, confidence: 5, isSignature: true },
          { heroId: 'hirara', winRate: 60, pickRate: 22, matches: 45, confidence: 4 },
          { heroId: 'fanny', winRate: 54, pickRate: 12, matches: 90, confidence: 2 },
        ],
      },
      Mid: {
        lane: 'Mid',
        playerName: 'Mid Shotcaller',
        heroPool: [
          { heroId: 'zhuxin', winRate: 66, pickRate: 32, matches: 84, confidence: 5, isSignature: true },
          { heroId: 'valentina', winRate: 61, pickRate: 25, matches: 76, confidence: 4 },
          { heroId: 'xavier', winRate: 64, pickRate: 22, matches: 58, confidence: 5, isSignature: true },
          { heroId: 'pharsa', winRate: 59, pickRate: 18, matches: 62, confidence: 4 },
        ],
      },
      Gold: {
        lane: 'Gold',
        playerName: 'Gold Hypercarry',
        heroPool: [
          { heroId: 'obsidia', winRate: 69, pickRate: 38, matches: 88, confidence: 5, isSignature: true },
          { heroId: 'harith', winRate: 63, pickRate: 26, matches: 70, confidence: 4, isSignature: true },
          { heroId: 'claude', winRate: 60, pickRate: 20, matches: 95, confidence: 4 },
          { heroId: 'lunox', winRate: 62, pickRate: 14, matches: 44, confidence: 4 },
        ],
      },
      Roam: {
        lane: 'Roam',
        playerName: 'Roam Playmaker',
        heroPool: [
          { heroId: 'kalea', winRate: 68, pickRate: 32, matches: 68, confidence: 5, isSignature: true },
          { heroId: 'carmilla', winRate: 64, pickRate: 26, matches: 55, confidence: 4, isSignature: true },
          { heroId: 'chou', winRate: 63, pickRate: 24, matches: 140, confidence: 5, isSignature: true },
          { heroId: 'diggie', winRate: 66, pickRate: 14, matches: 48, confidence: 4 },
        ],
      },
    },
  };
}

export function loadTeamRoster(): TournamentTeamRoster {
  if (typeof window === 'undefined') return createEmptyTeamRoster();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyTeamRoster();
    const parsed = JSON.parse(raw) as Partial<TournamentTeamRoster>;
    const base = createEmptyTeamRoster();
    for (const lane of LANES) {
      const p = parsed.players?.[lane];
      if (p && typeof p === 'object') {
        base.players[lane] = {
          lane,
          playerName: typeof p.playerName === 'string' && p.playerName.trim() ? p.playerName.trim() : `${lane} Player`,
          heroPool: Array.isArray(p.heroPool)
            ? p.heroPool
                .filter((x): x is TeamPlayerHeroStat => Boolean(x && typeof x.heroId === 'string'))
                .map((x) => ({
                  heroId: x.heroId,
                  winRate: clampVal(Number(x.winRate) || 50, 0, 100),
                  pickRate: clampVal(Number(x.pickRate) || 15, 0, 100),
                  matches: Math.max(1, Math.round(Number(x.matches) || 20)),
                  confidence: clampVal(Math.round(Number(x.confidence) || 3), 1, 5) as PlayerConfidenceLevel,
                  isSignature: Boolean(x.isSignature),
                }))
            : [],
        };
      }
    }
    return {
      teamName: typeof parsed.teamName === 'string' && parsed.teamName.trim() ? parsed.teamName.trim() : base.teamName,
      enabled: parsed.enabled ?? true,
      players: base.players,
    };
  } catch {
    return createEmptyTeamRoster();
  }
}

export function saveTeamRoster(roster: TournamentTeamRoster): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(roster));
  } catch {
    // ignore storage quota errors
  }
}

export function countRosterHeroes(roster: TournamentTeamRoster): number {
  return LANES.reduce((sum, l) => sum + (roster.players[l]?.heroPool.length ?? 0), 0);
}

export function upsertTeamPlayerHero(
  roster: TournamentTeamRoster,
  lane: Lane,
  stat: TeamPlayerHeroStat
): TournamentTeamRoster {
  const player = roster.players[lane];
  const exists = player.heroPool.some((h) => h.heroId === stat.heroId);
  const nextPool = exists
    ? player.heroPool.map((h) => (h.heroId === stat.heroId ? stat : h))
    : [stat, ...player.heroPool];
  const next: TournamentTeamRoster = {
    ...roster,
    players: {
      ...roster.players,
      [lane]: {
        ...player,
        heroPool: nextPool,
      },
    },
  };
  saveTeamRoster(next);
  return next;
}

export function removeTeamPlayerHero(
  roster: TournamentTeamRoster,
  lane: Lane,
  heroId: string
): TournamentTeamRoster {
  const player = roster.players[lane];
  const next: TournamentTeamRoster = {
    ...roster,
    players: {
      ...roster.players,
      [lane]: {
        ...player,
        heroPool: player.heroPool.filter((h) => h.heroId !== heroId),
      },
    },
  };
  saveTeamRoster(next);
  return next;
}

/**
 * Bayesian Player-Hero Match-Day Readiness Formula:
 * Combines a teammate's personal WR (shrunk by games played so 3-game 100% WR never fools the model),
 * practice pick rate, signature comfort, AND live match-day confidence (1=Cold .. 5=Peak)!
 */
export function computePlayerHeroReadiness(
  roster: TournamentTeamRoster | null | undefined,
  lane: Lane,
  heroId: string
): PlayerHeroReadiness | null {
  if (!roster || !roster.enabled) return null;
  const player = roster.players[lane];
  if (!player) return null;
  const entry = player.heroPool.find((h) => h.heroId === heroId);
  if (!entry) return null;

  // Empirical Bayes shrinkage: prior K = 25 games toward 50% WR
  const volWeight = entry.matches / (entry.matches + 25);
  const bayesianWr = 50 + (entry.winRate - 50) * volWeight;
  // Cold/shaky match-day confidence dampens positive historical WR/signature bonuses so coaches don't force tilted picks!
  const confScale = entry.confidence === 1 ? 0.25 : entry.confidence === 2 ? 0.6 : 1.0;
  const wrDelta = (bayesianWr - 50) * 0.55 * (bayesianWr > 50 ? confScale : 1.0);
  const pickRateBonus = Math.min(5.0, entry.pickRate * 0.12) * confScale;
  const confidenceDelta = (entry.confidence - 3) * 3.8; // -7.6 (1/5 Cold) to +7.6 (5/5 Peak)
  const signatureBonus = (entry.isSignature ? 4.5 : 1.5) * confScale;

  const scoreDelta = Number(
    clampVal(wrDelta + pickRateBonus + confidenceDelta + signatureBonus, -14, 22).toFixed(1)
  );
  const readinessScore = clampVal(Math.round(55 + scoreDelta * 2.1), 12, 99);
  const confMeta = CONFIDENCE_LABELS[entry.confidence];

  const badgeText =
    entry.confidence <= 2
      ? `${player.playerName}: ${confMeta.short} ${entry.confidence}/5 (${entry.winRate}% WR)`
      : `${player.playerName}: ${confMeta.short} ${entry.confidence}/5 · ${entry.winRate}% WR (${entry.matches}g)`;

  return {
    lane,
    playerName: player.playerName,
    heroId,
    scoreDelta,
    readinessScore,
    confidence: entry.confidence,
    winRate: entry.winRate,
    pickRate: entry.pickRate,
    matches: entry.matches,
    badgeText,
  };
}

/**
 * Parses a pasted JSON team sheet cleanly (supports full TournamentTeamRoster export).
 */
export function importTeamRosterJson(rawJson: string): {
  ok: true;
  roster: TournamentTeamRoster;
} | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson) as Partial<TournamentTeamRoster>;
    if (!parsed || typeof parsed !== 'object' || !parsed.players) {
      return { ok: false, error: 'JSON must include a "players" object with EXP/Jungle/Mid/Gold/Roam.' };
    }
    const base = createEmptyTeamRoster();
    for (const lane of LANES) {
      const p = parsed.players[lane];
      if (!p) continue;
      base.players[lane] = {
        lane,
        playerName: typeof p.playerName === 'string' && p.playerName.trim() ? p.playerName.trim() : `${lane} Player`,
        heroPool: Array.isArray(p.heroPool)
          ? p.heroPool
              .filter((x): x is TeamPlayerHeroStat => Boolean(x && typeof x.heroId === 'string'))
              .map((x) => ({
                heroId: x.heroId.toLowerCase().trim(),
                winRate: clampVal(Number(x.winRate) || 50, 0, 100),
                pickRate: clampVal(Number(x.pickRate) || 15, 0, 100),
                matches: Math.max(1, Math.round(Number(x.matches) || 20)),
                confidence: clampVal(Math.round(Number(x.confidence) || 3), 1, 5) as PlayerConfidenceLevel,
                isSignature: Boolean(x.isSignature),
              }))
          : [],
      };
    }
    const roster: TournamentTeamRoster = {
      teamName: typeof parsed.teamName === 'string' && parsed.teamName.trim() ? parsed.teamName.trim() : base.teamName,
      enabled: parsed.enabled ?? true,
      players: base.players,
    };
    saveTeamRoster(roster);
    return { ok: true, roster };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON format' };
  }
}
