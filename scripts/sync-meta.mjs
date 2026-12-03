import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const META_PATH = path.resolve(__dirname, '../public/data/meta_heroes.json');

// Multi-Source Live Endpoints
const GMS_1D_URL = 'https://api.gms.moontontech.com/api/gms/source/2669606/2756567';
const GMS_7D_URL = 'https://api.gms.moontontech.com/api/gms/source/2669606/2756569';
const RONE_MPL_PH_HEROES = 'https://arena.rone.dev/api/esports/ph/statistics/heroes';
const RONE_MPL_KH_HEROES = 'https://arena.rone.dev/api/esports/kh/statistics/heroes';
const RONE_MPL_ID_POOLS = 'https://arena.rone.dev/api/esports/id/statistics/hero-pools';
const RONE_MPL_KH_POOLS = 'https://arena.rone.dev/api/esports/kh/statistics/hero-pools';

// Official Season 42 · Patch 2.2.23 (Nov 11, 2026) + 2.2.16a / 2.2.16 Balance & Revamp Ledger
const PATCH_2_2_23_NOTES = {
  popol_and_kupa: { status: 'revamped', note: 'Patch 2.2.23 Revamp: Reworked Kupa cooperation, smoother trap & marksman kit.' },
  masha: { status: 'nerfed', note: 'Patch 2.2.23 Nerf (S42 Revamped): S2 reset & Ult stun tuned down after 58%+ WR spike.' },
  gloo: { status: 'nerfed', note: 'Patch 2.2.23 Nerf: Tuned down high-rank EXP/Roam dominance.' },
  atlas: { status: 'nerfed', note: 'Patch 2.2.23 Nerf: Adjusted after heavy MPL ban priority.' },
  xavier: { status: 'buffed', note: 'Patch 2.2.23 Buff: S2 Mystic Field damage shifted to cast for faster AoE combo burst.' },
  lunox: { status: 'buffed', note: 'Patch 2.2.23 Buff: Strengthened anti-tank Gold/Mid scaling.' },
  freya: { status: 'buffed', note: 'Patch 2.2.23 Buff: Improved lane trading & skirmish reliability.' },
  aldous: { status: 'buffed', note: 'Patch 2.2.23 Buff: Upgraded scaling & mid-game impact.' },
  kaja: { status: 'buffed', note: 'Patch 2.2.23 Buff: Stronger pick-off utility & Suppress playmaking.' },
  melissa: { status: 'buffed', note: 'Patch 2.2.23 Buff: Sharper Gold Lane pressure & anti-dive protection.' },
  lukas: { status: 'adjusted', note: 'Patch 2.2.23 Adjust: Rebalanced bruiser skirmish power.' },
  karrie: { status: 'adjusted', note: 'Patch 2.2.23 Adjust: Heavier S1 slow & Ult combat tuning.' },
  kagura: { status: 'adjusted', note: 'Patch 2.2.23 QoL Adjust: Smoother umbrella combo responsiveness.' },
  uranus: { status: 'adjusted', note: 'Patch 2.2.23 QoL Adjust: Refined regen & lane sustain feel.' },
  hirara: { status: 'nerfed', note: 'Patch 2.2.16a Adjust: Higher early invincibility CDs; still #1 ban (84%+) in S42.' },
  aulus: { status: 'nerfed', note: 'Patch 2.2.16a Nerf: Lowered late passive ASPD & heal scaling; remains MPL pick.' },
  eudora: { status: 'nerfed', note: 'Patch 2.2.16a Nerf: Reduced early Ult base burst & magic scaling.' },
  rafaela: { status: 'nerfed', note: 'Patch 2.2.16a Nerf: Longer late-game S1/S2 utility cooldowns.' },
  kalea: { status: 'buffed', note: 'Patch 2.2.16a Buff: Stronger solo-kill & EXP/Roam flex impact.' },
  bruno: { status: 'revamped', note: 'Season 42 (2.2.16) Retune: Comprehensive striker kit refresh.' },
  marcel: { status: 'new', note: 'Season 41/42 Top Contested Control Roam (69%+ MG Ban Rate).' },
  obsidia: { status: 'new', note: 'Season 41/42 S-Tier Gold Carry (66%+ Ban Rate, 22%+ Pick Rate).' },
  sora: { status: 'new', note: 'Season 41/42 Stance-Shifting EXP/Jungle Flex.' },
  zetian: { status: 'new', note: 'Season 41/42 Global Phoenix Artillery Mid.' },
};

function normalizeName(name) {
  return String(name || '')
    .toLowerCase()
    .replaceAll(' ', '_')
    .replaceAll('-', '_')
    .replaceAll("'", '')
    .replaceAll('.', '')
    .replaceAll('é', 'e')
    .trim();
}

const NAME_ALIAS_TO_ID = {
  chang_e: 'change',
  change: 'change',
  yi_sun_shin: 'yi_sun_shin',
  yisunshin: 'yi_sun_shin',
  popol_and_kupa: 'popol_and_kupa',
  popol_kupa: 'popol_and_kupa',
  x_borg: 'xborg',
  xborg: 'xborg',
  lapu_lapu: 'lapu_lapu',
  lapulapu: 'lapu_lapu',
  luo_yi: 'luo_yi',
  yu_zhong: 'yu_zhong',
  paquito: 'paquito',
  minotaur: 'minotaur',
};

function resolveHeroId(rawName, idSet) {
  const norm = normalizeName(rawName);
  if (idSet.has(norm)) return norm;
  if (NAME_ALIAS_TO_ID[norm] && idSet.has(NAME_ALIAS_TO_ID[norm])) return NAME_ALIAS_TO_ID[norm];
  const compact = norm.replaceAll('_', '');
  for (const id of idSet) {
    if (id.replaceAll('_', '') === compact) return id;
  }
  return null;
}

function mapMplRoleToLane(roleStr) {
  const r = String(roleStr || '').toLowerCase();
  if (r.includes('exp')) return 'EXP';
  if (r.includes('jungl')) return 'Jungle';
  if (r.includes('mid')) return 'Mid';
  if (r.includes('gold')) return 'Gold';
  if (r.includes('roam')) return 'Roam';
  return null;
}

/**
 * Bayesian-adjusted Tier classifier:
 * Prevents 0.3%-pick-rate one-trick heroes from falsely outranking 60–90% contested meta staples,
 * while rewarding genuinely dominant win rates AND high contest presence.
 */
function calculateTier(winRate, pickRate, banRate, bracket) {
  const contest = pickRate + banRate;
  // Shrink raw win rate toward 50% when sample presence is tiny (e.g., < 5% match presence)
  const volumeWeight = Math.min(1, (pickRate + banRate * 0.5) / 14);
  const shrunkWr = 50 + (winRate - 50) * (0.42 + 0.58 * volumeWeight);

  if (winRate < 46.0 && banRate < 18) return 'Trap';

  const powerIndex = (shrunkWr - 50.0) * 6.4 + Math.min(contest, 100.0) * 0.44;

  if (bracket === 'pro_meta') {
    if (contest >= 58 || (shrunkWr >= 52.8 && contest >= 38) || powerIndex >= 46) return 'SS';
    if (contest >= 32 || (shrunkWr >= 51.8 && contest >= 18) || powerIndex >= 29) return 'S';
    if (contest >= 12 || shrunkWr >= 50.3 || powerIndex >= 14) return 'A';
    return 'B';
  }

  if (banRate >= 58 || (shrunkWr >= 53.0 && contest >= 42) || powerIndex >= 46) return 'SS';
  if (banRate >= 28 || (shrunkWr >= 51.8 && contest >= 22) || powerIndex >= 28) return 'S';
  if (shrunkWr >= 50.2 || contest >= 14 || powerIndex >= 13) return 'A';
  return 'B';
}

async function fetchGmsRank(url, bigrank, campType = '0') {
  const res = await fetch(url, {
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
        { field: 'match_type', operator: 'eq', value: '0' },
        { field: 'camp_type', operator: 'eq', value: String(campType) },
      ],
      sorts: [{ data: { field: 'main_hero_win_rate', order: 'desc' }, type: 'sequence' }],
    }),
  });
  if (!res.ok) throw new Error(`GMS HTTP ${res.status} (${url}, bigrank=${bigrank})`);
  const json = await res.json();
  const records = json?.data?.records ?? [];
  const sumPR = records.reduce((s, r) => s + Number(r?.data?.main_hero_appearance_rate ?? 0), 0);
  // Official GMS appearance_rate sums to ~1.0 (per-slot share across 10 heroes/match -> multiply by 1000 for true % of matches picked!)
  const isSlotShare = sumPR >= 0.7 && sumPR <= 1.35;

  const byHeroNumId = new Map();
  const map = new Map();
  let latestUpdated = 0;

  for (const r of records) {
    const d = r?.data;
    const name = d?.main_hero?.data?.name;
    if (!name) continue;
    if (r._updatedAt && r._updatedAt > latestUpdated) latestUpdated = r._updatedAt;
    const heroNumId = Number(d.main_heroid);
    const wr = Number(d.main_hero_win_rate) * 100;
    const pr = Math.min(99.9, Number(d.main_hero_appearance_rate) * (isSlotShare ? 1000 : 100));
    const br = Math.min(99.9, Number(d.main_hero_ban_rate) * 100);
    const head = d?.main_hero?.data?.head;
    const entry = {
      heroNumId,
      rawName: name,
      winRate: Number(wr.toFixed(2)),
      pickRate: Number(pr.toFixed(2)),
      banRate: Number(br.toFixed(2)),
      avatarUrl: typeof head === 'string' && head.startsWith('http') ? head : undefined,
      subHero: Array.isArray(d.sub_hero) ? d.sub_hero : [],
      subHeroLast: Array.isArray(d.sub_hero_last) ? d.sub_hero_last : [],
    };
    map.set(normalizeName(name), entry);
    if (Number.isFinite(heroNumId)) byHeroNumId.set(heroNumId, normalizeName(name));
  }
  return { map, byHeroNumId, latestUpdated, count: records.length };
}

async function fetchJsonSafe(label, url) {
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'DraftSense-MLBB-Sync/2.0' },
    });
    if (!res.ok) {
      console.warn(`[WARN] ${label} returned HTTP ${res.status} — skipping gracefully.`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.warn(`[WARN] ${label} failed (${err.message}) — skipping gracefully.`);
    return null;
  }
}

const dataset = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
const heroIdSet = new Set(dataset.heroes.map((h) => h.id));

console.log('Fetching multi-source live MLBB APIs...');
const [
  gmsGlory7dCounters,
  gmsGlory7dSynergies,
  gmsGlory1d,
  gmsMythic7d,
  gmsLegend7d,
  mplPh,
  mplKh,
  mplIdPools,
  mplKhPools,
] = await Promise.all([
  fetchGmsRank(GMS_7D_URL, 9, 0), // camp_type=0 -> enemy matchups (counters)
  fetchGmsRank(GMS_7D_URL, 9, 1), // camp_type=1 -> teammate matchups (synergies)
  fetchGmsRank(GMS_1D_URL, 9, 0), // 1-day post-patch Mythical Glory+
  fetchGmsRank(GMS_7D_URL, 8, 0), // Mythic
  fetchGmsRank(GMS_7D_URL, 7, 0), // Legend
  fetchJsonSafe('MPL PH S18 Heroes', RONE_MPL_PH_HEROES),
  fetchJsonSafe('MPL KH Heroes', RONE_MPL_KH_HEROES),
  fetchJsonSafe('MPL ID Hero Pools', RONE_MPL_ID_POOLS),
  fetchJsonSafe('MPL KH Hero Pools', RONE_MPL_KH_POOLS),
]);

// Build heroNumId -> dataset heroId lookup for live pairwise counters/synergies
const numIdToHeroId = new Map();
for (const [numId, normName] of gmsGlory7dCounters.byHeroNumId.entries()) {
  const hid = resolveHeroId(normName, heroIdSet);
  if (hid) numIdToHeroId.set(numId, hid);
}

// Aggregate live MPL tournament stats across MPL PH S18 + MPL KH + MPL ID Player Pools!
const mplAgg = new Map(); // heroId -> { picks, bans, wins, totalGamesDenom, mplLanes }
function ensureMpl(hid) {
  if (!mplAgg.has(hid)) {
    mplAgg.set(hid, { picks: 0, bans: 0, wins: 0, mplLanes: {} });
  }
  return mplAgg.get(hid);
}

let phTotalGames = 0;
if (Array.isArray(mplPh?.heroes)) {
  const totalPicksPh = mplPh.heroes.reduce((s, h) => s + Number(h.picks || 0), 0);
  phTotalGames = Math.max(1, Math.round(totalPicksPh / 10));
  for (const row of mplPh.heroes) {
    const hid = resolveHeroId(row?.hero?.name, heroIdSet);
    if (!hid) continue;
    const agg = ensureMpl(hid);
    agg.picks += Number(row.picks || 0);
    agg.bans += Number(row.bans || 0);
    agg.wins += Number(row.wins || 0);
  }
}

let khTotalGames = 0;
if (Array.isArray(mplKh?.heroes)) {
  const totalPicksKh = mplKh.heroes.reduce((s, h) => s + Number(h.picks || 0), 0);
  khTotalGames = Math.max(1, Math.round(totalPicksKh / 10));
  for (const row of mplKh.heroes) {
    const hid = resolveHeroId(row?.hero?.name, heroIdSet);
    if (!hid) continue;
    const agg = ensureMpl(hid);
    agg.picks += Number(row.picks || 0);
    agg.bans += Number(row.bans || 0);
    agg.wins += Number(row.wins || 0);
  }
}

const totalMplGames = Math.max(1, phTotalGames + khTotalGames);

// Aggregate role-specific pro picks from MPL ID + MPL KH Player Hero Pools!
for (const poolSource of [mplIdPools, mplKhPools]) {
  const players = poolSource?.players;
  if (!Array.isArray(players)) continue;
  for (const pl of players) {
    const lane = mapMplRoleToLane(pl.role);
    if (!lane || !Array.isArray(pl.heroes)) continue;
    for (const entry of pl.heroes) {
      const hid = resolveHeroId(entry?.hero?.name, heroIdSet);
      if (!hid) continue;
      const picks = Number(entry.picks || 0);
      if (picks <= 0) continue;
      const wr = Number(entry.win_rate || 50);
      const agg = ensureMpl(hid);
      const prev = agg.mplLanes[lane] || { picks: 0, weightedWins: 0 };
      prev.picks += picks;
      prev.weightedWins += picks * (wr / 100);
      agg.mplLanes[lane] = prev;
    }
  }
}

let syncedGlory = 0;
let syncedMpl = 0;
const mgTierDist = { SS: 0, S: 0, A: 0, B: 0, Trap: 0 };
const proTierDist = { SS: 0, S: 0, A: 0, B: 0, Trap: 0 };

for (const hero of dataset.heroes) {
  const keys = [hero.id, normalizeName(hero.name)];
  const g7 = keys.map((k) => gmsGlory7dCounters.map.get(k)).find(Boolean);
  const g7Syn = keys.map((k) => gmsGlory7dSynergies.map.get(k)).find(Boolean);
  const g1 = keys.map((k) => gmsGlory1d.map.get(k)).find(Boolean);
  const m7 = keys.map((k) => gmsMythic7d.map.get(k)).find(Boolean);
  const l7 = keys.map((k) => gmsLegend7d.map.get(k)).find(Boolean);

  if (g7) {
    syncedGlory++;
    // Blend 65% 7-day stability + 35% 1-day post-patch freshness when 1d is available
    const liveWr = g1 ? Number((g7.winRate * 0.65 + g1.winRate * 0.35).toFixed(2)) : g7.winRate;
    const livePr = g1 ? Number((g7.pickRate * 0.65 + g1.pickRate * 0.35).toFixed(2)) : g7.pickRate;
    const liveBr = g1 ? Number((g7.banRate * 0.65 + g1.banRate * 0.35).toFixed(2)) : g7.banRate;

    const mgTier = calculateTier(liveWr, livePr, liveBr, 'mythical_glory');
    mgTierDist[mgTier]++;
    hero.stats.mythical_glory = {
      winRate: liveWr,
      pickRate: livePr,
      banRate: liveBr,
      tier: mgTier,
    };

    if (g1) {
      const delta1d = Number((g1.winRate - g7.winRate).toFixed(2));
      if (Math.abs(delta1d) >= 0.15) hero.trend1dDelta = delta1d;
      else delete hero.trend1dDelta;
    }

    // Refresh live empirical pairwise counters (camp_type=0) & time-curve from GMS 7d
    const empCounters = { ...(hero.empiricalCounters || {}) };
    for (const sub of [...g7.subHero, ...g7.subHeroLast]) {
      const oppId = numIdToHeroId.get(Number(sub.heroid));
      if (oppId && oppId !== hero.id && Number.isFinite(sub.increase_win_rate)) {
        empCounters[oppId] = Number((Number(sub.increase_win_rate) * 100).toFixed(2));
      }
    }
    if (Object.keys(empCounters).length > 0) hero.empiricalCounters = empCounters;

    // Refresh empirical synergies (camp_type=1)
    if (g7Syn) {
      const empSyns = { ...(hero.empiricalSynergies || {}) };
      for (const sub of [...g7Syn.subHero, ...g7Syn.subHeroLast]) {
        const allyId = numIdToHeroId.get(Number(sub.heroid));
        if (allyId && allyId !== hero.id && Number.isFinite(sub.increase_win_rate)) {
          empSyns[allyId] = Number((Number(sub.increase_win_rate) * 100).toFixed(2));
        }
      }
      if (Object.keys(empSyns).length > 0) hero.empiricalSynergies = empSyns;
    }

    // Refresh 0-20m game-duration win-rate curve from top GMS matchup samples
    const curveRows = g7.subHero.filter((s) => Number.isFinite(s.min_win_rate10_12));
    if (curveRows.length > 0) {
      const avg = (fn) =>
        Number(
          (
            (curveRows.reduce((acc, row) => acc + Number(fn(row)), 0) / curveRows.length) *
            100
          ).toFixed(1)
        );
      hero.timeCurve = {
        m6: avg((r) => (r.min_win_rate6_8 || r.min_win_rate8_10 || g7.winRate / 100)),
        m10: avg((r) => (r.min_win_rate10_12 || g7.winRate / 100)),
        m14: avg((r) => (r.min_win_rate14_16 || g7.winRate / 100)),
        m18: avg((r) => (r.min_win_rate18_20 || r.min_win_rate20 || g7.winRate / 100)),
      };
    }

    if (g7.avatarUrl && !hero.avatarUrl) hero.avatarUrl = g7.avatarUrl;
  }

  // Update Legend / Mythic bracket directly from live GMS Mythic (8) + Legend (7)
  if (m7 || l7) {
    const wr = m7 && l7 ? Number((m7.winRate * 0.55 + l7.winRate * 0.45).toFixed(2)) : (m7 ?? l7).winRate;
    const pr = m7 && l7 ? Number((m7.pickRate * 0.55 + l7.pickRate * 0.45).toFixed(2)) : (m7 ?? l7).pickRate;
    const br = m7 && l7 ? Number((m7.banRate * 0.55 + l7.banRate * 0.45).toFixed(2)) : (m7 ?? l7).banRate;
    hero.stats.legend_mythic = {
      winRate: wr,
      pickRate: pr,
      banRate: br,
      tier: calculateTier(wr, pr, br, 'legend_mythic'),
    };
  }

  // Build TRUE live Pro / Tournament stats from real MPL PH S18 + MPL KH + MPL ID data!
  const mpl = mplAgg.get(hero.id);
  const mg = hero.stats.mythical_glory;
  const mplContested = mpl ? mpl.picks + mpl.bans : 0;

  if (mpl && mplContested >= 1) {
    syncedMpl++;
    const mplPickPct = Math.min(95, (mpl.picks / totalMplGames) * 100);
    const mplBanPct = Math.min(95, (mpl.bans / totalMplGames) * 100);
    const mplContestPct = Math.min(100, mplPickPct + mplBanPct);
    const rawMplWr = mpl.picks > 0 ? (mpl.wins / mpl.picks) * 100 : mg.winRate;
    // Shrink small-sample MPL win rates (<12 games) cleanly toward Glory+ WR so 1-0 (100%) never breaks scoring
    const mplConf = Math.min(1, mpl.picks / 14);
    const proWr = Number((rawMplWr * mplConf + mg.winRate * (1 - mplConf)).toFixed(2));
    // Blend 75% live MPL pick/ban rates + 25% Glory+ when MPL presence is meaningful
    const proPr = Number((mplPickPct * 0.78 + mg.pickRate * 0.22).toFixed(2));
    const proBr = Number((mplBanPct * 0.78 + mg.banRate * 0.22).toFixed(2));
    const proTier = calculateTier(proWr, proPr, proBr, 'pro_meta');
    proTierDist[proTier]++;

    hero.stats.pro_meta = {
      winRate: proWr,
      pickRate: proPr,
      banRate: proBr,
      tier: proTier,
    };

    const mplLanesClean = {};
    for (const [ln, obj] of Object.entries(mpl.mplLanes)) {
      mplLanesClean[ln] = {
        picks: obj.picks,
        winRate: Number(((obj.weightedWins / obj.picks) * 100).toFixed(1)),
      };
    }

    hero.proTournament = {
      picks: mpl.picks,
      bans: mpl.bans,
      winRate: Number(rawMplWr.toFixed(1)),
      contestRate: Number(mplContestPct.toFixed(1)),
      ...(Object.keys(mplLanesClean).length > 0 ? { mplLanes: mplLanesClean } : {}),
    };
  } else {
    // Unpicked in current MPL split -> reflect live Glory+ WR damped for zero pro contest
    const proWr = Number(Math.max(45.5, mg.winRate - 1.4).toFixed(2));
    const proPr = Number((mg.pickRate * 0.18).toFixed(2));
    const proBr = Number((mg.banRate * 0.22).toFixed(2));
    const proTier = calculateTier(proWr, proPr, proBr, 'pro_meta');
    proTierDist[proTier]++;
    hero.stats.pro_meta = { winRate: proWr, pickRate: proPr, banRate: proBr, tier: proTier };
    delete hero.proTournament;
  }

  // Attach official Season 42 · Patch 2.2.23 / 2.2.16a / 2.2.16 balance & revamp tags
  const pInfo = PATCH_2_2_23_NOTES[hero.id];
  if (pInfo) {
    hero.patchStatus = pInfo.status;
    hero.patchNote = pInfo.note;
  } else {
    delete hero.patchStatus;
    delete hero.patchNote;
  }
}

const syncDate = new Date().toISOString().slice(0, 10);
dataset.schemaVersion = '1.4.0';
dataset.patchVersion = 'Season 42 · Patch 2.2.23 · All 133 Heroes';
dataset.lastUpdated = syncDate;
dataset.source = `Multi-API Live Sync (${syncDate}): Moonton Official GMS (1d + 7d Glory/Mythic/Legend) + Rone Arena Live MPL PH S18 (${phTotalGames}g) / MPL KH (${khTotalGames}g) / MPL ID Role Pools + Patch 2.2.23 Notes`;

fs.writeFileSync(META_PATH, JSON.stringify(dataset, null, 2) + '\n', 'utf8');

console.log(`\n=== MULTI-API SYNC COMPLETE ===`);
console.log(`Glory+ Synced: ${syncedGlory}/${dataset.heroes.length} | Live MPL Tournament Heroes: ${syncedMpl}/${dataset.heroes.length} (PH=${phTotalGames}g, KH=${khTotalGames}g)`);
console.log('MG+ Tiers:', mgTierDist);
console.log('Pro/MPL Tiers:', proTierDist);
console.log('\nTop 10 MG+ (by Contest = Pick+Ban):');
for (const h of [...dataset.heroes]
  .sort((a, b) => (b.stats.mythical_glory.pickRate + b.stats.mythical_glory.banRate) - (a.stats.mythical_glory.pickRate + a.stats.mythical_glory.banRate))
  .slice(0, 10)) {
  const s = h.stats.mythical_glory;
  console.log(`  ${h.name.padEnd(14)} ${s.tier.padEnd(4)} WR=${s.winRate}%  PR=${s.pickRate}%  BR=${s.banRate}%  1dΔ=${h.trend1dDelta ?? 0}%  ${h.patchStatus ? `[${h.patchStatus.toUpperCase()}]` : ''}`);
}
console.log('\nTop 10 MPL Pro Meta (by Contest):');
for (const h of [...dataset.heroes]
  .sort((a, b) => (b.stats.pro_meta.pickRate + b.stats.pro_meta.banRate) - (a.stats.pro_meta.pickRate + a.stats.pro_meta.banRate))
  .slice(0, 10)) {
  const s = h.stats.pro_meta;
  const pt = h.proTournament;
  console.log(`  ${h.name.padEnd(14)} ${s.tier.padEnd(4)} WR=${s.winRate}%  PR=${s.pickRate}%  BR=${s.banRate}%  MPL=${pt ? `${pt.picks}P/${pt.bans}B (${pt.contestRate}%)` : '0'}`);
}
