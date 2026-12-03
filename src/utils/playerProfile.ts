import type {
  HeroMasteryTag,
  Lane,
  LoggedMatch,
  PlayerHeroEntry,
  PlayerProfile,
} from '../types/draft';

const STORAGE_KEY = 'draftsense_mlbb_player_profile_v1';

export function createEmptyPlayerProfile(): PlayerProfile {
  return {
    usePoolWeighting: true,
    heroPool: {},
    matches: [],
  };
}

export function loadPlayerProfile(): PlayerProfile {
  if (typeof window === 'undefined') return createEmptyPlayerProfile();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyPlayerProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return {
      usePoolWeighting: parsed.usePoolWeighting ?? true,
      heroPool:
        parsed.heroPool && typeof parsed.heroPool === 'object'
          ? parsed.heroPool
          : {},
      matches: Array.isArray(parsed.matches) ? parsed.matches.slice(0, 120) : [],
    };
  } catch {
    return createEmptyPlayerProfile();
  }
}

export function savePlayerProfile(profile: PlayerProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function upsertHeroMastery(
  profile: PlayerProfile,
  heroId: string,
  tag: HeroMasteryTag | null,
  personalWinRate?: number,
  matches?: number
): PlayerProfile {
  const nextPool = { ...profile.heroPool };
  if (!tag) {
    delete nextPool[heroId];
  } else {
    const existing = nextPool[heroId];
    nextPool[heroId] = {
      heroId,
      tag,
      personalWinRate:
        personalWinRate !== undefined ? personalWinRate : existing?.personalWinRate,
      matches: matches !== undefined ? matches : existing?.matches,
    };
  }
  const updated: PlayerProfile = { ...profile, heroPool: nextPool };
  savePlayerProfile(updated);
  return updated;
}

export function appendLoggedMatch(
  profile: PlayerProfile,
  entry: Omit<LoggedMatch, 'id' | 'dateIso'>
): PlayerProfile {
  const match: LoggedMatch = {
    ...entry,
    id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    dateIso: new Date().toISOString(),
  };

  // Auto-update personal hero WR & match count if hero is tracked or played!
  const nextPool = { ...profile.heroPool };
  const allHeroMatches = [
    match,
    ...profile.matches.filter((m) => m.myHeroId === entry.myHeroId),
  ];
  const heroWins = allHeroMatches.filter((m) => m.result === 'win').length;
  const computedWr = Math.round((heroWins / allHeroMatches.length) * 100);
  const existing = nextPool[entry.myHeroId];
  if (existing) {
    nextPool[entry.myHeroId] = {
      ...existing,
      personalWinRate: computedWr,
      matches: allHeroMatches.length,
    };
  }

  const updated: PlayerProfile = {
    ...profile,
    heroPool: nextPool,
    matches: [match, ...profile.matches].slice(0, 120),
  };
  savePlayerProfile(updated);
  return updated;
}

export function deleteLoggedMatch(
  profile: PlayerProfile,
  matchId: string
): PlayerProfile {
  const updated: PlayerProfile = {
    ...profile,
    matches: profile.matches.filter((m) => m.id !== matchId),
  };
  savePlayerProfile(updated);
  return updated;
}

export interface MasteryModifier {
  scoreDelta: number;
  tag: HeroMasteryTag | null;
  personalWinRate: number | null;
  badgeText: string | null;
}

/**
 * Computes a realistic mastery calibration delta so your high-WR comfort/main heroes
 * beat unfamiliar mechanical picks in Solo-Q and Ranked Draft recommendations.
 */
export function getPersonalMasteryModifier(
  heroId: string,
  profile?: PlayerProfile | null
): MasteryModifier {
  if (!profile || !profile.usePoolWeighting) {
    return { scoreDelta: 0, tag: null, personalWinRate: null, badgeText: null };
  }

  const entry: PlayerHeroEntry | undefined = profile.heroPool[heroId];
  // Also infer personal WR directly from logged matches if hero was played 2+ times
  const heroMatches = profile.matches.filter((m) => m.myHeroId === heroId);
  const loggedWr =
    heroMatches.length >= 2
      ? Math.round(
          (heroMatches.filter((m) => m.result === 'win').length / heroMatches.length) *
            100
        )
      : null;

  const personalWinRate = entry?.personalWinRate ?? loggedWr ?? null;

  if (!entry) {
    if (loggedWr !== null) {
      const delta = Math.round((loggedWr - 50) * 0.25);
      return {
        scoreDelta: Math.max(-8, Math.min(8, delta)),
        tag: null,
        personalWinRate: loggedWr,
        badgeText: `Your WR ${loggedWr}% (${heroMatches.length}g)`,
      };
    }
    return { scoreDelta: 0, tag: null, personalWinRate: null, badgeText: null };
  }

  if (entry.tag === 'avoid') {
    return {
      scoreDelta: -20,
      tag: 'avoid',
      personalWinRate,
      badgeText: 'In Avoid List',
    };
  }

  const wrAdj =
    personalWinRate !== null ? Math.max(-6, Math.min(8, Math.round((personalWinRate - 52) * 0.45))) : 0;

  if (entry.tag === 'main') {
    return {
      scoreDelta: 11 + wrAdj,
      tag: 'main',
      personalWinRate,
      badgeText:
        personalWinRate !== null ? `★ Main (${personalWinRate}% WR)` : '★ Your Main',
    };
  }

  return {
    scoreDelta: 6 + wrAdj,
    tag: 'comfort',
    personalWinRate,
    badgeText:
      personalWinRate !== null ? `Comfort (${personalWinRate}% WR)` : 'Comfort Pick',
  };
}

export interface MatchCalibrationStats {
  totalGames: number;
  wins: number;
  losses: number;
  winRate: number;
  favoredWinRate: number | null;
  underdogWinRate: number | null;
  bestLane: { lane: Lane; winRate: number; games: number } | null;
  mostCommonLossPhase: { phase: 'early' | 'mid' | 'late'; count: number } | null;
  topHero: { heroName: string; winRate: number; games: number } | null;
}

export function computeMatchLogCalibration(
  profile: PlayerProfile
): MatchCalibrationStats {
  const matches = profile.matches;
  const totalGames = matches.length;
  const wins = matches.filter((m) => m.result === 'win').length;
  const losses = totalGames - wins;
  const winRate = totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0;

  const favored = matches.filter((m) => m.predictedWinPct >= 52);
  const underdog = matches.filter((m) => m.predictedWinPct <= 48);
  const favoredWinRate =
    favored.length > 0
      ? Math.round((favored.filter((m) => m.result === 'win').length / favored.length) * 100)
      : null;
  const underdogWinRate =
    underdog.length > 0
      ? Math.round(
          (underdog.filter((m) => m.result === 'win').length / underdog.length) * 100
        )
      : null;

  const laneBuckets = new Map<Lane, { w: number; n: number }>();
  const heroBuckets = new Map<string, { name: string; w: number; n: number }>();
  const lossPhases: Record<'early' | 'mid' | 'late', number> = {
    early: 0,
    mid: 0,
    late: 0,
  };

  for (const m of matches) {
    const lb = laneBuckets.get(m.myLane) ?? { w: 0, n: 0 };
    lb.n += 1;
    if (m.result === 'win') lb.w += 1;
    laneBuckets.set(m.myLane, lb);

    const hb = heroBuckets.get(m.myHeroId) ?? { name: m.myHeroName, w: 0, n: 0 };
    hb.n += 1;
    if (m.result === 'win') hb.w += 1;
    heroBuckets.set(m.myHeroId, hb);

    if (m.result === 'loss') {
      lossPhases[m.decidingPhase] += 1;
    }
  }

  let bestLane: MatchCalibrationStats['bestLane'] = null;
  for (const [lane, b] of laneBuckets.entries()) {
    const wr = Math.round((b.w / b.n) * 100);
    if (!bestLane || wr > bestLane.winRate || (wr === bestLane.winRate && b.n > bestLane.games)) {
      bestLane = { lane, winRate: wr, games: b.n };
    }
  }

  let topHero: MatchCalibrationStats['topHero'] = null;
  for (const b of heroBuckets.values()) {
    const wr = Math.round((b.w / b.n) * 100);
    if (!topHero || (b.n >= 2 && wr > topHero.winRate) || (topHero.games < 2 && b.n > topHero.games)) {
      topHero = { heroName: b.name, winRate: wr, games: b.n };
    }
  }

  let mostCommonLossPhase: MatchCalibrationStats['mostCommonLossPhase'] = null;
  for (const phase of ['early', 'mid', 'late'] as const) {
    if (lossPhases[phase] > 0 && (!mostCommonLossPhase || lossPhases[phase] > mostCommonLossPhase.count)) {
      mostCommonLossPhase = { phase, count: lossPhases[phase] };
    }
  }

  return {
    totalGames,
    wins,
    losses,
    winRate,
    favoredWinRate,
    underdogWinRate,
    bestLane,
    mostCommonLossPhase,
    topHero,
  };
}
