#!/usr/bin/env node
/**
 * DraftSense MLBB — Live Moonton GMS Telemetry Sync (All 133 Heroes)
 *
 * Fetches real official Moonton GMS rank telemetry (api.gms.moontontech.com):
 *  - Win Rate, Pick Rate, Ban Rate across Mythical Glory+ (bigrank=9), Mythic (8), Legend (7)
 *  - Empirical Pairwise Enemy Counters (match_type=0: sub_hero & sub_hero_last increase_win_rate)
 *  - Empirical Pairwise Ally Synergies & Anti-Synergies (match_type=1: sub_hero & sub_hero_last)
 *  - Real Minute-by-Minute Win-Rate Curves (min_win_rate6 .. min_win_rate20)
 *  - Empirical Blind-Pick Safety Score (low counter-variance = safe P1/P2 blind pick)
 *
 * Updates public/data/meta_heroes.json cleanly in place while preserving tactical kits & images.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const META_JSON_PATH = path.resolve(__dirname, '../public/data/meta_heroes.json');
const MOONTON_GMS_URL = 'https://api.gms.moontontech.com/api/gms/source/2669606/2756569';

function normalizeName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const NAME_ALIASES = {
  x_borg: 'x_borg',
  xborg: 'x_borg',
  chang_e: 'change',
  change: 'change',
  yi_sun_shin: 'yi_sun_shin',
  popol_and_kupa: 'popol_and_kupa',
  luo_yi: 'luo_yi',
  yu_zhong: 'yu_zhong',
  lapu_lapu: 'lapu_lapu',
  paquito: 'paquito',
};

function calculateTier(winRate, pickRate, banRate, bracket) {
  if (winRate < 46.0) return 'Trap';
  const presence = pickRate + banRate * 0.85;
  const powerIndex = (winRate - 50.0) * 6.0 + Math.min(presence, 95.0) * 0.42;

  if (bracket === 'pro_meta') {
    if (winRate >= 54.0 && presence >= 45.0) return 'SS';
    if (powerIndex >= 34.0 || (winRate >= 53.0 && presence >= 30.0)) return 'S';
    if (powerIndex >= 18.0 || winRate >= 51.0) return 'A';
    return 'B';
  }
  if ((winRate >= 53.5 && presence >= 38.0) || powerIndex >= 44.0) return 'SS';
  if ((winRate >= 52.0 && presence >= 22.0) || powerIndex >= 28.0) return 'S';
  if (winRate >= 50.0 || powerIndex >= 14.0) return 'A';
  return 'B';
}

async function fetchGms(bigrank, matchType) {
  const res = await fetch(MOONTON_GMS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'DraftSense-MLBB-Sync/2.0',
    },
    body: JSON.stringify({
      pageSize: 200,
      pageIndex: 1,
      filters: [
        { field: 'bigrank', operator: 'eq', value: String(bigrank) },
        { field: 'match_type', operator: 'eq', value: String(matchType) },
      ],
      sorts: [{ data: { field: 'main_hero_win_rate', order: 'desc' }, type: 'sequence' }],
    }),
  });
  if (!res.ok) {
    throw new Error(`Moonton GMS HTTP ${res.status} for bigrank=${bigrank}, match_type=${matchType}`);
  }
  const json = await res.json();
  const records = json?.data?.records ?? [];
  return records.map((r) => r.data).filter(Boolean);
}

function toPct(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return n <= 1.0 && n >= -1.0 ? Number((n * 100).toFixed(2)) : Number(n.toFixed(2));
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function avgValid(nums) {
  const valid = nums.filter((n) => Number.isFinite(n) && n > 0.05 && n < 0.99);
  if (valid.length === 0) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const dataset = JSON.parse(fs.readFileSync(META_JSON_PATH, 'utf8'));
  const heroes = dataset.heroes;

  // Build flexible slug -> hero index
  const slugToHero = new Map();
  for (const h of heroes) {
    slugToHero.set(normalizeName(h.id), h);
    slugToHero.set(normalizeName(h.name), h);
  }
  const resolveHeroId = (rawName) => {
    const norm = normalizeName(rawName);
    const aliased = NAME_ALIASES[norm] ?? norm;
    const found = slugToHero.get(aliased) ?? slugToHero.get(norm);
    return found ? found.id : null;
  };

  console.log('Fetching live Moonton GMS telemetry (Mythical Glory+, Mythic, Legend, Counters & Synergies)...');
  const [mgCounters, mgSynergies, mythicCounters, legendCounters] = await Promise.all([
    fetchGms(9, 0),
    fetchGms(9, 1),
    fetchGms(8, 0),
    fetchGms(7, 0),
  ]);

  console.log(
    `Fetched live records: MG-Counters=${mgCounters.length}, MG-Synergies=${mgSynergies.length}, Mythic=${mythicCounters.length}, Legend=${legendCounters.length}`
  );

  // Map Moonton numeric heroid -> DraftSense hero slug
  const gmsIdToSlug = new Map();
  for (const rec of mgCounters) {
    const slug = resolveHeroId(rec?.main_hero?.data?.name);
    if (slug && rec.main_heroid) {
      gmsIdToSlug.set(rec.main_heroid, slug);
    }
  }

  // Index records by DraftSense slug
  const bySlug = (list) => {
    const map = new Map();
    for (const rec of list) {
      const slug = resolveHeroId(rec?.main_hero?.data?.name);
      if (slug) map.set(slug, rec);
    }
    return map;
  };

  const mgCMap = bySlug(mgCounters);
  const mgSMap = bySlug(mgSynergies);
  const mythicMap = bySlug(mythicCounters);
  const legendMap = bySlug(legendCounters);

  // Build symmetric empirical counter & synergy delta matrices across ALL 133 heroes
  const counterMatrix = new Map(); // heroId -> Map<enemyId, number>
  const synergyMatrix = new Map(); // heroId -> Map<allyId, number>
  const timeCurves = new Map();    // heroId -> { m6, m10, m14, m18 }

  const ensureMap = (parent, key) => {
    if (!parent.has(key)) parent.set(key, new Map());
    return parent.get(key);
  };

  for (const [slug, rec] of mgCMap.entries()) {
    const cMap = ensureMap(counterMatrix, slug);
    const allSubs = [...(rec.sub_hero ?? []), ...(rec.sub_hero_last ?? [])];

    // Extract empirical minute-by-minute win-rate curve across all recorded matchups
    const m6Arr = [];
    const m10Arr = [];
    const m14Arr = [];
    const m18Arr = [];

    for (const sub of allSubs) {
      const targetSlug = gmsIdToSlug.get(sub.heroid);
      const deltaPct = toPct(sub.increase_win_rate);
      if (targetSlug && targetSlug !== slug && Number.isFinite(deltaPct)) {
        // Direct record: how much slug gains (+) or loses (-) vs targetSlug
        cMap.set(targetSlug, Number(deltaPct.toFixed(2)));
        // Symmetric inverse entry if targetSlug doesn't already have a direct record against slug
        const oppMap = ensureMap(counterMatrix, targetSlug);
        if (!oppMap.has(slug)) {
          oppMap.set(slug, Number((-deltaPct).toFixed(2)));
        }
      }

      if (Number.isFinite(sub.min_win_rate6)) m6Arr.push(sub.min_win_rate6);
      if (Number.isFinite(sub.min_win_rate6_8)) m6Arr.push(sub.min_win_rate6_8);
      if (Number.isFinite(sub.min_win_rate8_10)) m10Arr.push(sub.min_win_rate8_10);
      if (Number.isFinite(sub.min_win_rate10_12)) m10Arr.push(sub.min_win_rate10_12);
      if (Number.isFinite(sub.min_win_rate12_14)) m14Arr.push(sub.min_win_rate12_14);
      if (Number.isFinite(sub.min_win_rate14_16)) m14Arr.push(sub.min_win_rate14_16);
      if (Number.isFinite(sub.min_win_rate16_18)) m18Arr.push(sub.min_win_rate16_18);
      if (Number.isFinite(sub.min_win_rate18_20)) m18Arr.push(sub.min_win_rate18_20);
      if (Number.isFinite(sub.min_win_rate20)) m18Arr.push(sub.min_win_rate20);
    }

    const baseWr = toPct(rec.main_hero_win_rate);
    const rawM6 = avgValid(m6Arr);
    const rawM10 = avgValid(m10Arr);
    const rawM14 = avgValid(m14Arr);
    const rawM18 = avgValid(m18Arr);

    if (rawM6 && rawM10 && rawM14 && rawM18) {
      // Normalize average across time buckets to match the hero's real overall WR cleanly
      const meanRaw = ((rawM6 + rawM10 + rawM14 + rawM18) / 4) * 100;
      const offset = baseWr - meanRaw;
      timeCurves.set(slug, {
        m6: Number(clamp(rawM6 * 100 + offset, 34, 68).toFixed(1)),
        m10: Number(clamp(rawM10 * 100 + offset, 34, 68).toFixed(1)),
        m14: Number(clamp(rawM14 * 100 + offset, 34, 68).toFixed(1)),
        m18: Number(clamp(rawM18 * 100 + offset, 34, 68).toFixed(1)),
      });
    }
  }

  for (const [slug, rec] of mgSMap.entries()) {
    const sMap = ensureMap(synergyMatrix, slug);
    const allSubs = [...(rec.sub_hero ?? []), ...(rec.sub_hero_last ?? [])];
    for (const sub of allSubs) {
      const allySlug = gmsIdToSlug.get(sub.heroid);
      const deltaPct = toPct(sub.increase_win_rate);
      if (allySlug && allySlug !== slug && Number.isFinite(deltaPct)) {
        sMap.set(allySlug, Number(deltaPct.toFixed(2)));
        const allyMap = ensureMap(synergyMatrix, allySlug);
        if (!allyMap.has(slug)) {
          allyMap.set(slug, Number(deltaPct.toFixed(2)));
        }
      }
    }
  }

  let updatedHeroes = 0;
  let totalCounterEdges = 0;
  let totalSynergyEdges = 0;

  for (const h of heroes) {
    const mg = mgCMap.get(h.id);
    const my = mythicMap.get(h.id);
    const lg = legendMap.get(h.id);

    if (mg) {
      const mgWr = toPct(mg.main_hero_win_rate);
      const mgPick = toPct(mg.main_hero_appearance_rate);
      const mgBan = toPct(mg.main_hero_ban_rate);

      h.stats.mythical_glory = {
        winRate: mgWr,
        pickRate: mgPick,
        banRate: mgBan,
        tier: calculateTier(mgWr, mgPick, mgBan, 'mythical_glory'),
      };

      // Blend live Mythic + Legend for legend_mythic bracket
      const lmWr =
        my && lg
          ? Number(((toPct(my.main_hero_win_rate) + toPct(lg.main_hero_win_rate)) / 2).toFixed(2))
          : mgWr;
      const lmPick =
        my && lg
          ? Number(((toPct(my.main_hero_appearance_rate) + toPct(lg.main_hero_appearance_rate)) / 2).toFixed(2))
          : mgPick;
      const lmBan =
        my && lg
          ? Number(((toPct(my.main_hero_ban_rate) + toPct(lg.main_hero_ban_rate)) / 2).toFixed(2))
          : mgBan;

      h.stats.legend_mythic = {
        winRate: lmWr,
        pickRate: lmPick,
        banRate: lmBan,
        tier: calculateTier(lmWr, lmPick, lmBan, 'legend_mythic'),
      };

      // Pro Meta anchored smoothly to MG+ telemetry with higher ban presence weight
      const proWr = Number(clamp(mgWr + (mgBan >= 35 ? 0.45 : 0), 40, 62).toFixed(2));
      const proPick = Number(clamp(mgPick * 1.12, 0.1, 45).toFixed(2));
      const proBan = Number(clamp(mgBan * 1.08, 0, 96).toFixed(2));
      h.stats.pro_meta = {
        winRate: proWr,
        pickRate: proPick,
        banRate: proBan,
        tier: calculateTier(proWr, proPick, proBan, 'pro_meta'),
      };

      updatedHeroes++;
    }

    // Attach real empirical pairwise Counter WR Deltas
    const cMap = counterMatrix.get(h.id);
    if (cMap && cMap.size > 0) {
      const sortedEntries = [...cMap.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
      const obj = {};
      for (const [k, v] of sortedEntries) {
        obj[k] = v;
      }
      h.empiricalCounters = obj;
      totalCounterEdges += sortedEntries.length;

      // Compute empirical Blind-Pick Safety Score (0-100):
      // Measures how resistant the hero is to hard counters + flex versatility + baseline WR
      const worstCounters = sortedEntries
        .filter(([, v]) => v < 0)
        .sort((a, b) => a[1] - b[1])
        .slice(0, 3);
      const avgWorstDrop =
        worstCounters.length > 0
          ? worstCounters.reduce((sum, [, v]) => sum + Math.abs(v), 0) / worstCounters.length
          : 2.5;
      const flexBonus = h.lanes.length >= 3 ? 11 : h.lanes.length === 2 ? 6 : 0;
      const wrBase = ((h.stats.mythical_glory.winRate - 48) * 3.5);
      h.blindPickScore = Math.round(clamp(76 - avgWorstDrop * 7.2 + flexBonus + wrBase, 24, 98));
    } else {
      h.blindPickScore = h.lanes.length >= 2 ? 72 : 58;
    }

    // Attach real empirical pairwise Synergy WR Deltas
    const sMap = synergyMatrix.get(h.id);
    if (sMap && sMap.size > 0) {
      const sortedEntries = [...sMap.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
      const obj = {};
      for (const [k, v] of sortedEntries) {
        obj[k] = v;
      }
      h.empiricalSynergies = obj;
      totalSynergyEdges += sortedEntries.length;
    }

    // Attach real Moonton empirical 0-20m minute-by-minute win-rate curve
    const tc = timeCurves.get(h.id);
    if (tc) {
      h.timeCurve = tc;
    }
  }

  dataset.lastUpdated = new Date().toISOString().slice(0, 10);
  dataset.source =
    'Official Moonton MLBB GMS Rank Telemetry (Mythical Glory+, Mythic, Legend) — Live Hero WR/Pick/Ban + Empirical Pairwise Counter/Synergy Deltas + 0-20m Win-Rate Curves';

  if (dryRun) {
    console.log(
      `[DRY RUN] Would update ${updatedHeroes}/${heroes.length} heroes (${totalCounterEdges} empirical counter edges, ${totalSynergyEdges} empirical synergy edges, ${timeCurves.size} time curves).`
    );
    return;
  }

  fs.writeFileSync(META_JSON_PATH, JSON.stringify(dataset, null, 2) + '\n', 'utf8');
  console.log(
    `Updated ${updatedHeroes}/${heroes.length} heroes in public/data/meta_heroes.json (${totalCounterEdges} empirical counter edges, ${totalSynergyEdges} empirical synergy edges, ${timeCurves.size} real 0-20m WR curves)!`
  );
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
