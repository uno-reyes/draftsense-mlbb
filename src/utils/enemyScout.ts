import type { Lane } from '../types/draft';

export interface EnemyScoutProfile {
  squadName: string;
  enabled: boolean;
  lanes: Record<Lane, string[]>;
}

const STORAGE_KEY = 'draftsense_enemy_scout_v1';

export function createEmptyEnemyScout(): EnemyScoutProfile {
  return {
    squadName: 'Opponent Squad',
    enabled: true,
    lanes: {
      EXP: [],
      Jungle: [],
      Mid: [],
      Gold: [],
      Roam: [],
    },
  };
}

export function loadEnemyScout(): EnemyScoutProfile {
  if (typeof window === 'undefined') return createEmptyEnemyScout();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyEnemyScout();
    const parsed = JSON.parse(raw) as Partial<EnemyScoutProfile>;
    const base = createEmptyEnemyScout();
    return {
      squadName: typeof parsed.squadName === 'string' && parsed.squadName.trim() ? parsed.squadName : base.squadName,
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      lanes: {
        EXP: Array.isArray(parsed.lanes?.EXP) ? parsed.lanes!.EXP.slice(0, 5) : [],
        Jungle: Array.isArray(parsed.lanes?.Jungle) ? parsed.lanes!.Jungle.slice(0, 5) : [],
        Mid: Array.isArray(parsed.lanes?.Mid) ? parsed.lanes!.Mid.slice(0, 5) : [],
        Gold: Array.isArray(parsed.lanes?.Gold) ? parsed.lanes!.Gold.slice(0, 5) : [],
        Roam: Array.isArray(parsed.lanes?.Roam) ? parsed.lanes!.Roam.slice(0, 5) : [],
      },
    };
  } catch {
    return createEmptyEnemyScout();
  }
}

export function saveEnemyScout(profile: EnemyScoutProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

export function countScoutedHeroes(profile: EnemyScoutProfile | null | undefined): number {
  if (!profile) return 0;
  const set = new Set<string>();
  for (const list of Object.values(profile.lanes)) {
    for (const id of list) set.add(id);
  }
  return set.size;
}

export function getScoutedHeroLaneMap(
  profile: EnemyScoutProfile | null | undefined
): Map<string, Lane> {
  const map = new Map<string, Lane>();
  if (!profile || !profile.enabled) return map;
  for (const [lane, list] of Object.entries(profile.lanes) as [Lane, string[]][]) {
    for (const id of list) {
      if (!map.has(id)) map.set(id, lane);
    }
  }
  return map;
}
