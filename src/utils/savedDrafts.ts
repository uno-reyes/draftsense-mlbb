import type { BanMode, DraftSlot, MapVariantId, RankBracket } from '../types/draft';

export interface SavedDraftEntry {
  id: string;
  name: string;
  savedAt: string;
  draftContext: 'arena' | 'soloq';
  bracket: RankBracket;
  banMode: BanMode;
  mapVariant: MapVariantId;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  blueBans: (string | null)[];
  redBans: (string | null)[];
  blueWinProb: number;
}

const SAVED_DRAFTS_KEY = 'draftsense_saved_scrims_v1';

export function loadSavedDrafts(): SavedDraftEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedDraftEntry =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && Array.isArray(item.blueSlots))
    );
  } catch {
    return [];
  }
}

export function persistSavedDrafts(entries: SavedDraftEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SAVED_DRAFTS_KEY, JSON.stringify(entries.slice(0, 40)));
  } catch {
    // Ignore storage quota errors
  }
}

export function addSavedDraft(
  draft: Omit<SavedDraftEntry, 'id' | 'savedAt'>
): SavedDraftEntry[] {
  const existing = loadSavedDrafts();
  const nextEntry: SavedDraftEntry = {
    ...draft,
    id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    savedAt: new Date().toISOString(),
  };
  const updated = [nextEntry, ...existing].slice(0, 40);
  persistSavedDrafts(updated);
  return updated;
}

export function deleteSavedDraft(id: string): SavedDraftEntry[] {
  const updated = loadSavedDrafts().filter((d) => d.id !== id);
  persistSavedDrafts(updated);
  return updated;
}

export function importSavedDraftsJson(rawJson: string): SavedDraftEntry[] | null {
  try {
    const parsed = JSON.parse(rawJson);
    const incoming: SavedDraftEntry[] = Array.isArray(parsed) ? parsed : [parsed];
    const valid = incoming.filter(
      (item): item is SavedDraftEntry =>
        Boolean(
          item &&
            typeof item.name === 'string' &&
            Array.isArray(item.blueSlots) &&
            item.blueSlots.length === 5 &&
            Array.isArray(item.redSlots) &&
            item.redSlots.length === 5
        )
    );
    if (valid.length === 0) return null;
    const existing = loadSavedDrafts();
    const existingIds = new Set(existing.map((e) => e.id));
    const merged = [
      ...valid.map((v) => ({
        ...v,
        id: existingIds.has(v.id) ? `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` : v.id || `draft_${Date.now()}`,
        savedAt: v.savedAt || new Date().toISOString(),
      })),
      ...existing,
    ].slice(0, 40);
    persistSavedDrafts(merged);
    return merged;
  } catch {
    return null;
  }
}
