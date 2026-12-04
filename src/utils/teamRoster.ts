import type {
  Lane,
  PlayerConfidenceLevel,
  PlayerHeroReadiness,
  PlayerMasteryTier,
  PlayerRecentForm,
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

export const MASTERY_TIER_META: Record<
  PlayerMasteryTier,
  { short: string; label: string; bonus: number; colorClass: string }
> = {
  global: {
    short: 'Supreme',
    label: 'Global / Supreme Title',
    bonus: 3.5,
    colorClass: 'text-[#F5B700] border-[#F5B700]/45 bg-[#F5B700]/15',
  },
  local: {
    short: 'Local Title',
    label: 'Local / Senior Title',
    bonus: 2.0,
    colorClass: 'text-[#00E5FF] border-[#00E5FF]/40 bg-[#00E5FF]/12',
  },
  expert: {
    short: 'Expert',
    label: 'Expert (Max Mastery)',
    bonus: 1.0,
    colorClass: 'text-slate-200 border-slate-600 bg-slate-800',
  },
  learning: {
    short: 'Learning',
    label: 'Learning / Practiced',
    bonus: -2.0,
    colorClass: 'text-amber-300 border-amber-500/40 bg-amber-500/12',
  },
};

export const RECENT_FORM_META: Record<
  PlayerRecentForm,
  { short: string; label: string; emoji: string; bonus: number; colorClass: string }
> = {
  hot: {
    short: 'Hot',
    label: 'Hot Streak (Last 5–10g)',
    emoji: '🔥',
    bonus: 2.5,
    colorClass: 'text-emerald-300 border-emerald-400/45 bg-emerald-500/15',
  },
  steady: {
    short: 'Steady',
    label: 'Steady Form',
    emoji: '⚖️',
    bonus: 0,
    colorClass: 'text-slate-300 border-slate-600 bg-slate-800/80',
  },
  rusty: {
    short: 'Rusty',
    label: 'Rusty / Cold Lately',
    emoji: '❄️',
    bonus: -2.5,
    colorClass: 'text-rose-300 border-rose-500/40 bg-rose-500/12',
  },
};

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sanitizeMasteryTier(raw: unknown): PlayerMasteryTier {
  if (raw === 'global' || raw === 'local' || raw === 'expert' || raw === 'learning') {
    return raw;
  }
  return 'expert';
}

function sanitizeRecentForm(raw: unknown): PlayerRecentForm {
  if (raw === 'hot' || raw === 'steady' || raw === 'rusty') {
    return raw;
  }
  return 'steady';
}

function sanitizeHeroStat(x: Partial<TeamPlayerHeroStat> & { heroId: string }): TeamPlayerHeroStat {
  return {
    heroId: x.heroId.toLowerCase().trim(),
    winRate: clampVal(Number(x.winRate) || 50, 0, 100),
    matches: Math.max(1, Math.round(Number(x.matches) || 20)),
    masteryTier: sanitizeMasteryTier(x.masteryTier),
    recentForm: sanitizeRecentForm(x.recentForm),
    confidence: clampVal(Math.round(Number(x.confidence) || 3), 1, 5) as PlayerConfidenceLevel,
    isSignature: Boolean(x.isSignature),
  };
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
          { heroId: 'minotaur', winRate: 71, matches: 65, masteryTier: 'global', recentForm: 'hot', confidence: 5, isSignature: true },
          { heroId: 'lukas', winRate: 64, matches: 52, masteryTier: 'local', recentForm: 'hot', confidence: 4, isSignature: true },
          { heroId: 'phoveus', winRate: 62, matches: 40, masteryTier: 'expert', recentForm: 'steady', confidence: 4 },
          { heroId: 'cici', winRate: 56, matches: 30, masteryTier: 'expert', recentForm: 'steady', confidence: 3 },
        ],
      },
      Jungle: {
        lane: 'Jungle',
        playerName: 'Jungler Carry',
        heroPool: [
          { heroId: 'nolan', winRate: 67, matches: 110, masteryTier: 'global', recentForm: 'hot', confidence: 5, isSignature: true },
          { heroId: 'freya', winRate: 65, matches: 74, masteryTier: 'local', recentForm: 'hot', confidence: 5, isSignature: true },
          { heroId: 'hirara', winRate: 60, matches: 45, masteryTier: 'local', recentForm: 'steady', confidence: 4 },
          { heroId: 'fanny', winRate: 54, matches: 90, masteryTier: 'expert', recentForm: 'rusty', confidence: 2 },
        ],
      },
      Mid: {
        lane: 'Mid',
        playerName: 'Mid Shotcaller',
        heroPool: [
          { heroId: 'zhuxin', winRate: 66, matches: 84, masteryTier: 'global', recentForm: 'hot', confidence: 5, isSignature: true },
          { heroId: 'valentina', winRate: 61, matches: 76, masteryTier: 'local', recentForm: 'steady', confidence: 4 },
          { heroId: 'xavier', winRate: 64, matches: 58, masteryTier: 'local', recentForm: 'hot', confidence: 5, isSignature: true },
          { heroId: 'pharsa', winRate: 59, matches: 62, masteryTier: 'expert', recentForm: 'steady', confidence: 4 },
        ],
      },
      Gold: {
        lane: 'Gold',
        playerName: 'Gold Hypercarry',
        heroPool: [
          { heroId: 'obsidia', winRate: 69, matches: 88, masteryTier: 'global', recentForm: 'hot', confidence: 5, isSignature: true },
          { heroId: 'harith', winRate: 63, matches: 70, masteryTier: 'local', recentForm: 'steady', confidence: 4, isSignature: true },
          { heroId: 'claude', winRate: 60, matches: 95, masteryTier: 'local', recentForm: 'steady', confidence: 4 },
          { heroId: 'lunox', winRate: 62, matches: 44, masteryTier: 'expert', recentForm: 'steady', confidence: 4 },
        ],
      },
      Roam: {
        lane: 'Roam',
        playerName: 'Roam Playmaker',
        heroPool: [
          { heroId: 'kalea', winRate: 68, matches: 68, masteryTier: 'global', recentForm: 'hot', confidence: 5, isSignature: true },
          { heroId: 'carmilla', winRate: 64, matches: 55, masteryTier: 'local', recentForm: 'steady', confidence: 4, isSignature: true },
          { heroId: 'chou', winRate: 63, matches: 140, masteryTier: 'global', recentForm: 'hot', confidence: 5, isSignature: true },
          { heroId: 'diggie', winRate: 66, matches: 48, masteryTier: 'local', recentForm: 'steady', confidence: 4 },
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
                .map((x) => sanitizeHeroStat(x))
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
  const cleanStat = sanitizeHeroStat(stat);
  const player = roster.players[lane];
  const exists = player.heroPool.some((h) => h.heroId === cleanStat.heroId);
  const nextPool = exists
    ? player.heroPool.map((h) => (h.heroId === cleanStat.heroId ? cleanStat : h))
    : [cleanStat, ...player.heroPool];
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
 * Bayesian Player-Hero Match-Day Readiness Formula v2 (Zero Confusing Pick %!):
 * Uses real in-game MLBB profile stats + live match-day form:
 * 1. Empirical Bayes Win Rate (prior K = 25 games toward 50% WR so 3g 100% WR never fools the model)
 * 2. Log-Scaled Experience Volume (log2(1 + matches) * 0.72, capped at +4.8)
 * 3. MMR / Mastery Title (Global/Supreme +3.5, Local Title +2.0, Expert +1.0, Learning -2.0)
 * 4. Recent Form (Last 5–10 games: Hot Streak +2.5, Steady 0, Rusty -2.5)
 * 5. Match-Day Confidence (1=Cold .. 5=Peak) with confidence dampening so cold/tilted picks drop below 0!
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

  const masteryTier = sanitizeMasteryTier(entry.masteryTier);
  const recentForm = sanitizeRecentForm(entry.recentForm);
  const masteryMeta = MASTERY_TIER_META[masteryTier];
  const formMeta = RECENT_FORM_META[recentForm];

  // 1. Empirical Bayes shrinkage: prior K = 25 games toward 50% WR
  const volWeight = entry.matches / (entry.matches + 25);
  const bayesianWr = 50 + (entry.winRate - 50) * volWeight;

  // Cold/shaky match-day confidence dampens positive historical bonuses so coaches never force tilted picks
  const confScale = entry.confidence === 1 ? 0.25 : entry.confidence === 2 ? 0.6 : 1.0;

  const wrDelta = (bayesianWr - 50) * 0.55 * (bayesianWr > 50 ? confScale : 1.0);
  // 2. Log-scaled experience from Matches Played (10g -> +2.5, 50g -> +4.1, 100g+ -> +4.8)
  const expBonus = Math.min(4.8, Math.log2(1 + entry.matches) * 0.72) * confScale;
  // 3. MMR / Mastery Title
  const masteryBonus = masteryMeta.bonus * (masteryMeta.bonus > 0 ? confScale : 1.0);
  // 4. Recent Form (Hot / Steady / Rusty)
  const formDelta = formMeta.bonus * (formMeta.bonus > 0 ? confScale : 1.0);
  // 5. Match-Day Confidence (-7.6 at 1/5 Cold .. +7.6 at 5/5 Peak)
  const confidenceDelta = (entry.confidence - 3) * 3.8;
  // 6. Signature Comfort
  const signatureBonus = (entry.isSignature ? 4.0 : 1.0) * confScale;

  const scoreDelta = Number(
    clampVal(
      wrDelta + expBonus + masteryBonus + formDelta + confidenceDelta + signatureBonus,
      -16,
      24
    ).toFixed(1)
  );
  const readinessScore = clampVal(Math.round(54 + scoreDelta * 2.0), 10, 99);
  const confMeta = CONFIDENCE_LABELS[entry.confidence];

  const formSuffix = recentForm !== 'steady' ? ` · ${formMeta.short}` : '';
  const badgeText =
    entry.confidence <= 2
      ? `${player.playerName}: ${confMeta.short} ${entry.confidence}/5 (${entry.winRate}% WR${formSuffix})`
      : `${player.playerName}: ${confMeta.short} ${entry.confidence}/5 · ${entry.winRate}% WR (${entry.matches}g · ${masteryMeta.short})`;

  return {
    lane,
    playerName: player.playerName,
    heroId,
    scoreDelta,
    readinessScore,
    confidence: entry.confidence,
    winRate: entry.winRate,
    matches: entry.matches,
    masteryTier,
    recentForm,
    badgeText,
  };
}

/**
 * Parses a pasted JSON team sheet cleanly (supports both v2 and legacy v1 exports).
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
              .map((x) => sanitizeHeroStat(x))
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
