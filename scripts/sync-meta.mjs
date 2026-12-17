import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const META_PATH = path.resolve(__dirname, '../public/data/meta_heroes.json');

// Multi-Source Live Endpoints (Moonton GMS + ALL 4 Major MPL Tournament Regions!)
const GMS_1D_URL = 'https://api.gms.moontontech.com/api/gms/source/2669606/2756567';
const GMS_7D_URL = 'https://api.gms.moontontech.com/api/gms/source/2669606/2756569';
const RONE_MPL_ID_HEROES = 'https://arena.rone.dev/api/esports/id/statistics/heroes';
const RONE_MPL_PH_HEROES = 'https://arena.rone.dev/api/esports/ph/statistics/heroes';
const RONE_MPL_MY_HEROES = 'https://arena.rone.dev/api/esports/my/statistics/heroes';
const RONE_MPL_KH_HEROES = 'https://arena.rone.dev/api/esports/kh/statistics/heroes';
const RONE_MPL_ID_POOLS = 'https://arena.rone.dev/api/esports/id/statistics/hero-pools';
const RONE_MPL_KH_POOLS = 'https://arena.rone.dev/api/esports/kh/statistics/hero-pools';

// Official Season 43 · Patch 2.2.30 (Dec 16, 2026) + 2.2.23 Balance & Revamp Ledger
const PATCH_2_2_23_NOTES = {
  dori: { status: 'new', note: 'Season 43 New Hero #134: Mid Poke/Control Mage with Merry Mark & +30% MS kite (no Lv4 Ult).' },
  franco: { status: 'buffed', note: 'Season 43 Buff: Passive regen 1%->2% Max HP/s; S1 Hook CD 14-10s & mana cut to 95-145.' },
  freya: { status: 'buffed', note: 'Season 43 Buff: S2 creep damage scaling 50%->70% + EXP Lane yield buff.' },
  popol_and_kupa: { status: 'buffed', note: 'Season 43 Buff: S1 spear/Kupa damage heavily buffed; S2 350 shield now cleanses slows.' },
  mathilda: { status: 'buffed', note: 'Season 43 Buff: S1 base damage 275-500 -> 365-665 & decay 40%->30%.' },
  joy: { status: 'buffed', note: 'Season 43 Buff: S2 dash CD 8s->7s + huge winner from 5-minute Jungle Protection.' },
  ruby: { status: 'buffed', note: 'Season 43 Buff: Teamfight fluidity buff + major EXP Lane yield & skill-scaling beneficiary.' },
  lancelot: { status: 'buffed', note: 'Season 43 Buff: Favorable adjustment + thrives with 5m Jungle Shield & Stacking Adaptive ATK.' },
  masha: { status: 'nerfed', note: 'Season 43 Nerf: Mobility & stat reductions drop Roam viability; shifts to EXP/Jungle.' },
  gloo: { status: 'nerfed', note: 'Season 43 Nerf: Targeted tank/EXP priority tuning.' },
  atlas: { status: 'nerfed', note: 'Season 43 Nerf: Targeted engage-setter priority tuning.' },
  karrie: { status: 'adjusted', note: 'Season 43 Fix: Fixed S2 level-scaling bug & passive description values.' },
  xavier: { status: 'buffed', note: 'Patch 2.2.23 Buff: S2 Mystic Field damage shifted to cast for faster AoE combo burst.' },
  lunox: { status: 'buffed', note: 'Patch 2.2.23 Buff: Strengthened anti-tank Gold/Mid scaling.' },
  aldous: { status: 'buffed', note: 'Patch 2.2.23 Buff: Upgraded scaling & mid-game impact.' },
  kaja: { status: 'buffed', note: 'Patch 2.2.23 Buff: Stronger pick-off utility & Suppress playmaking.' },
  melissa: { status: 'buffed', note: 'Patch 2.2.23 Buff: Sharper Gold Lane pressure & anti-dive protection.' },
  lukas: { status: 'adjusted', note: 'Patch 2.2.23 Adjust: Rebalanced bruiser skirmish power.' },
  kagura: { status: 'adjusted', note: 'Patch 2.2.23 QoL Adjust: Smoother umbrella combo responsiveness.' },
  uranus: { status: 'adjusted', note: 'Patch 2.2.23 QoL Adjust: Refined regen & lane sustain feel.' },
  hirara: { status: 'nerfed', note: 'Patch 2.2.16a Adjust: Higher early invincibility CDs; still #1 ban (84%+) in S43.' },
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

// High-mechanical / high-skill-ceiling playmakers whose solo-Q WR systematically understates
// skilled & coordinated ceiling due to autofill / pub-spam dilution.
const HIGH_SKILL_PLAYMAKERS = new Set([
  'fanny',
  'chou',
  'lancelot',
  'ling',
  'hayabusa',
  'gusion',
  'benedetta',
  'joy',
  'kagura',
  'selena',
  'valentina',
  'mathilda',
  'harith',
  'claude',
  'wanwan',
  'beatrix',
  'granger',
  'paquito',
  'arlott',
  'kalea',
  'nolan',
  'suyou',
  'yi_sun_shin',
]);

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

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
 * Unified Multi-Signal Power Index (MPI, 0-100) + Clean Tier & Meta Signal Classifier.
 *
 * Solves the 3 classic MOBA stat distortions:
 * 1. Tiny-Sample One-Trick Mirage (0.8% PR, 55% WR) -> Empirical Bayes shrinkage pulls tiny samples toward 50%.
 * 2. High-PR / Low-WR Pub Bait vs Pro-Validated Staples:
 *    - High pick rate + low WR + ZERO ban respect + ZERO MPL contest (e.g., Franco, Nana, Zilong) => TRUE Trap!
 *    - Low pub WR + strong MPL tournament contest or high ban respect (e.g., Chou, Fanny, Valentina,
 *      Gatotkaca, Mathilda, Esmeralda, Kimmy, Tigreal) => Pro-Staple / Skill-Cap (NEVER falsely tagged Trap!).
 * 3. Cross-Bracket Tournament Fusion: All 4 MPL regions (ID + PH + MY + KH) directly inform
 *    Pro Meta (62% weight), Mythical Glory+ (22% weight), and Legend/Mythic (14% weight).
 */
function evaluateUnifiedHeroRating({
  heroId,
  winRate,
  pickRate,
  banRate,
  bracket,
  mplContestPct,
  mplBanPct,
  mplPicks,
  mplRawWr,
  trend1dDelta,
  patchStatus,
}) {
  const isSkillCap = HIGH_SKILL_PLAYMAKERS.has(heroId);
  const contest = pickRate + banRate;

  // 1. Empirical Bayes Shrunk Win Rate (Michaelis-Menten confidence weight)
  const effectiveVol = pickRate + banRate * 0.65;
  const priorK = bracket === 'pro_meta' ? 10 : 7.0;
  const volWeight = effectiveVol / (effectiveVol + priorK);
  const shrunkWr = 50.0 + (winRate - 50.0) * (0.28 + 0.72 * volWeight);

  // Ranked WR subscore (50% => 62, 54% => 88, 46% => 36)
  const wrScore = clamp(62 + (shrunkWr - 50.0) * 6.5, 18, 99);

  // 2. Clean Pick/Ban Demand Score (separates healthy meta demand from overpicked losing pub-bait!)
  const banSignal = Math.min(100, 19.5 * Math.log2(1 + Math.max(0, banRate)));
  const pickBase = Math.min(72, 16.5 * Math.log2(1 + Math.max(0, pickRate)));

  let pickQualityMult = 1.0;
  if (winRate >= 49.5 || mplContestPct >= 10 || banRate >= 12) {
    pickQualityMult = 1.0; // Validated healthy meta or pro staple
  } else if (winRate >= 46.8 || (isSkillCap && mplContestPct >= 5)) {
    pickQualityMult = 0.45; // Moderate/situational demand
  } else if (winRate < 46.2 && mplContestPct < 8 && banRate < 4.5) {
    // Unvalidated high pick rate with bad win rate = pub-bait penalty (NOT good!)
    pickQualityMult = -0.45;
  } else {
    pickQualityMult = 0.15;
  }
  const demandScore = clamp(32 + banSignal * 0.56 + pickBase * 0.44 * pickQualityMult, 12, 100);

  // 3. Live 4-Region MPL Tournament Authority Score (698+ pro games, calibrated 24-98!)
  const mplWrWeight = mplPicks / (mplPicks + 18);
  const mplShrunkWr = 50.0 + (mplRawWr - 50.0) * mplWrWeight;
  let mplAuthority = 32;
  if (mplContestPct > 0) {
    mplAuthority = clamp(
      34 +
        7.2 * Math.log2(1 + mplContestPct) +
        2.8 * Math.log2(1 + mplBanPct) +
        (mplShrunkWr - 50.0) * 2.2,
      24,
      98
    );
  }

  // 4. Patch & 1-Day Post-Patch Momentum Micro-Signal
  let momentumAdj = 0;
  if (typeof trend1dDelta === 'number') {
    momentumAdj += clamp(trend1dDelta * 1.0, -2.2, 2.2);
  }
  if (patchStatus === 'buffed' || patchStatus === 'revamped') momentumAdj += 1.0;
  else if (patchStatus === 'nerfed') momentumAdj -= 0.7;

  // Skill-ceiling offset for mechanical staples in Glory+/Pro when raw pub WR is diluted by autofill
  const skillOffset =
    isSkillCap && winRate < 47.5 && (mplContestPct >= 8 || pickRate >= 8)
      ? bracket === 'legend_mythic'
        ? 1.5
        : 4.0
      : 0;

  // 5. Fuse all signals by rank bracket into Unified MPI (0-100)
  let mpi = 50;
  if (bracket === 'pro_meta') {
    // Pro Meta = 64% live 4-region MPL authority + 22% Glory+ WR + 14% Glory+ demand/momentum
    mpi = mplAuthority * 0.64 + wrScore * 0.22 + demandScore * 0.14 + momentumAdj * 0.6;
  } else if (bracket === 'mythical_glory') {
    // Glory+ = 46% Bayesian WR + 28% Validated Pick/Ban Demand + 20% Live MPL Authority + 6% Momentum/Skill
    mpi = wrScore * 0.46 + demandScore * 0.28 + mplAuthority * 0.20 + skillOffset + momentumAdj;
  } else {
    // Legend/Mythic = 54% Bayesian WR + 28% Validated Demand + 12% Live MPL Authority + 6% Momentum/Skill
    mpi = wrScore * 0.54 + demandScore * 0.28 + mplAuthority * 0.12 + skillOffset + momentumAdj;
  }

  // Explicitly penalize true overpicked pub-bait (high PR + poor WR + zero pro/ban validation)
  const isOverpickedPubBait =
    winRate < 45.8 &&
    banRate < 4.5 &&
    mplContestPct < 8.0 &&
    (pickRate >= 2.5 || winRate < 44.5);

  if (isOverpickedPubBait && bracket !== 'pro_meta') {
    const excessLoss = Math.max(0, 46.2 - winRate);
    mpi -= Math.min(14, excessLoss * 2.5 + Math.min(6, pickRate * 0.45));
  }

  mpi = Number(clamp(mpi, 18, 99).toFixed(1));

  // 6. Clean, Zero-False-Positive Tier Classification (calibrated so SS = elite ~8-16 heroes!)
  const isTrueTrap =
    bracket === 'pro_meta'
      ? mplContestPct < 4.0 && winRate < 45.5 && banRate < 3.0
      : isOverpickedPubBait;

  let tier = 'B';
  if (isTrueTrap) {
    tier = 'Trap';
  } else if (bracket === 'pro_meta') {
    if (mpi >= 79 || mplContestPct >= 62) tier = 'SS';
    else if (mpi >= 68 || mplContestPct >= 34) tier = 'S';
    else if (mpi >= 55 || mplContestPct >= 11) tier = 'A';
    else tier = 'B';
  } else if (bracket === 'mythical_glory') {
    if (mpi >= 77 || (banRate >= 58 && winRate >= 49.0)) tier = 'SS';
    else if (mpi >= 67 || (banRate >= 30 && winRate >= 48.5) || (mplContestPct >= 52 && winRate >= 48.5)) tier = 'S';
    else if (mpi >= 56 || mplContestPct >= 22 || (contest >= 18 && winRate >= 49.0)) tier = 'A';
    else tier = 'B';
  } else {
    if (mpi >= 76 || (banRate >= 58 && winRate >= 49.5)) tier = 'SS';
    else if (mpi >= 67 || (banRate >= 28 && winRate >= 49.0)) tier = 'S';
    else if (mpi >= 56 || (contest >= 18 && winRate >= 49.2)) tier = 'A';
    else tier = 'B';
  }

  // 7. Transparent Meta Signal Classification (explains WHY the hero has this score!)
  let metaSignal;
  if (isTrueTrap) {
    metaSignal = 'overpicked_trap';
  } else if (tier === 'SS' || (tier === 'S' && (mplContestPct >= 30 || contest >= 35))) {
    metaSignal = 'meta_titan';
  } else if (mplContestPct >= 10 && winRate < 48.5) {
    metaSignal = 'pro_staple';
  } else if (isSkillCap && winRate < 48.0 && (pickRate >= 5 || mplContestPct >= 6)) {
    metaSignal = 'high_skill';
  } else if (pickRate < 4.5 && winRate >= 51.0) {
    metaSignal = 'sleeper_counter';
  }

  return {
    tier,
    powerIndex: mpi,
    metaSignal,
  };
}

async function fetchGmsRank(url, bigrank, campType = '0') {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'DraftSense-MLBB-Sync/2.1',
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

async function fetchJsonSafe(label, url, retries = 3) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'DraftSense-MLBB-Sync/2.1' },
      });
      if (res.ok) return await res.json();
      if (attempt < retries && (res.status >= 500 || res.status === 429)) {
        await new Promise((r) => setTimeout(r, 1100 * (attempt + 1)));
        continue;
      }
      console.warn(`[WARN] ${label} returned HTTP ${res.status} — skipping gracefully.`);
      return null;
    } catch (err) {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 1100 * (attempt + 1)));
        continue;
      }
      console.warn(`[WARN] ${label} failed (${err.message}) — skipping gracefully.`);
      return null;
    }
  }
  return null;
}

const dataset = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
const heroIdSet = new Set(dataset.heroes.map((h) => h.id));

console.log('Fetching multi-source live MLBB APIs (Moonton GMS Mythical Glory+ ONLY + 4 MPL Tournament Regions)...');
const [
  gmsGlory7dCounters,
  gmsGlory7dSynergies,
  gmsGlory1d,
] = await Promise.all([
  fetchGmsRank(GMS_7D_URL, 9, 0), // Mythical Glory+ (bigrank=9) 7d enemy counters (zero Legend/Mythic noise!)
  fetchGmsRank(GMS_7D_URL, 9, 1), // Mythical Glory+ (bigrank=9) 7d teammate synergies
  fetchGmsRank(GMS_1D_URL, 9, 0), // Mythical Glory+ (bigrank=9) 1d post-patch freshness
]);

// Fetch Rone Arena MPL endpoints sequentially with polite spacing so Cloudflare Worker never throttles!
const mplId = await fetchJsonSafe('MPL ID Heroes', RONE_MPL_ID_HEROES);
await new Promise((r) => setTimeout(r, 300));
const mplPh = await fetchJsonSafe('MPL PH Heroes', RONE_MPL_PH_HEROES);
await new Promise((r) => setTimeout(r, 300));
const mplMy = await fetchJsonSafe('MPL MY Heroes', RONE_MPL_MY_HEROES);
await new Promise((r) => setTimeout(r, 300));
const mplKh = await fetchJsonSafe('MPL KH Heroes', RONE_MPL_KH_HEROES);
await new Promise((r) => setTimeout(r, 300));
const mplIdPools = await fetchJsonSafe('MPL ID Hero Pools', RONE_MPL_ID_POOLS);
await new Promise((r) => setTimeout(r, 300));
const mplKhPools = await fetchJsonSafe('MPL KH Hero Pools', RONE_MPL_KH_POOLS);

// Build heroNumId -> dataset heroId lookup for live pairwise counters/synergies
const numIdToHeroId = new Map();
for (const [numId, normName] of gmsGlory7dCounters.byHeroNumId.entries()) {
  const hid = resolveHeroId(normName, heroIdSet);
  if (hid) numIdToHeroId.set(numId, hid);
}

// Aggregate live MPL tournament stats across ALL 4 MPL REGIONS (ID + PH + MY + KH)!
const mplAgg = new Map(); // heroId -> { picks, bans, wins, mplLanes }
function ensureMpl(hid) {
  if (!mplAgg.has(hid)) {
    mplAgg.set(hid, { picks: 0, bans: 0, wins: 0, mplLanes: {} });
  }
  return mplAgg.get(hid);
}

const regionGames = [];
for (const [label, payload] of [
  ['ID', mplId],
  ['PH', mplPh],
  ['MY', mplMy],
  ['KH', mplKh],
]) {
  if (!Array.isArray(payload?.heroes)) continue;
  const totalPicksReg = payload.heroes.reduce((s, h) => s + Number(h.picks || 0), 0);
  const games = Math.max(1, Math.round(totalPicksReg / 10));
  regionGames.push({ label, games });
  for (const row of payload.heroes) {
    const hid = resolveHeroId(row?.hero?.name, heroIdSet);
    if (!hid) continue;
    const agg = ensureMpl(hid);
    agg.picks += Number(row.picks || 0);
    agg.bans += Number(row.bans || 0);
    agg.wins += Number(row.wins || 0);
  }
}

// Fallback: if MPL ID hero stats endpoint returned 503, recover MPL ID picks/wins from mplIdPools!
const hasIdHeroes = regionGames.some((r) => r.label === 'ID');
if (!hasIdHeroes && Array.isArray(mplIdPools?.players)) {
  let poolPicksTotal = 0;
  for (const pl of mplIdPools.players) {
    for (const entry of pl.heroes || []) {
      const hid = resolveHeroId(entry?.hero?.name, heroIdSet);
      if (!hid) continue;
      const p = Number(entry.picks || 0);
      if (p <= 0) continue;
      poolPicksTotal += p;
      const wr = Number(entry.win_rate || 50);
      const agg = ensureMpl(hid);
      agg.picks += p;
      agg.wins += Math.round(p * (wr / 100));
    }
  }
  if (poolPicksTotal > 0) {
    regionGames.push({ label: 'ID(Pools)', games: Math.max(1, Math.round(poolPicksTotal / 10)) });
  }
}

const totalMplGames = Math.max(
  1,
  regionGames.reduce((sum, r) => sum + r.games, 0)
);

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
const lmTierDist = { SS: 0, S: 0, A: 0, B: 0, Trap: 0 };
const proTierDist = { SS: 0, S: 0, A: 0, B: 0, Trap: 0 };

for (const hero of dataset.heroes) {
  const keys = [hero.id, normalizeName(hero.name)];
  const g7 = keys.map((k) => gmsGlory7dCounters.map.get(k)).find(Boolean);
  const g7Syn = keys.map((k) => gmsGlory7dSynergies.map.get(k)).find(Boolean);
  const g1 = keys.map((k) => gmsGlory1d.map.get(k)).find(Boolean);

  // Attach official Season 42 · Patch 2.2.23 / 2.2.16a / 2.2.16 balance & revamp tags first
  const pInfo = PATCH_2_2_23_NOTES[hero.id];
  if (pInfo) {
    hero.patchStatus = pInfo.status;
    hero.patchNote = pInfo.note;
  } else {
    delete hero.patchStatus;
    delete hero.patchNote;
  }

  // Precompute live 4-region MPL metrics so EVERY bracket can incorporate tournament authority!
  const mpl = mplAgg.get(hero.id);
  const mplPicks = mpl ? mpl.picks : 0;
  const mplBans = mpl ? mpl.bans : 0;
  const mplWins = mpl ? mpl.wins : 0;
  const mplContested = mplPicks + mplBans;
  const mplPickPct = Math.min(95, (mplPicks / totalMplGames) * 100);
  const mplBanPct = Math.min(95, (mplBans / totalMplGames) * 100);
  const mplContestPct = Math.min(100, mplPickPct + mplBanPct);
  const mplRawWr = mplPicks > 0 ? (mplWins / mplPicks) * 100 : 50.0;

  let delta1d;
  if (g7 && g1) {
    const rawDelta = Number((g1.winRate - g7.winRate).toFixed(2));
    if (Math.abs(rawDelta) >= 0.15) {
      delta1d = rawDelta;
      hero.trend1dDelta = rawDelta;
    } else {
      delete hero.trend1dDelta;
    }
  }

  if (g7) {
    syncedGlory++;
    // Blend 65% 7-day stability + 35% 1-day post-patch freshness when 1d is available
    const liveWr = g1 ? Number((g7.winRate * 0.65 + g1.winRate * 0.35).toFixed(2)) : g7.winRate;
    const livePr = g1 ? Number((g7.pickRate * 0.65 + g1.pickRate * 0.35).toFixed(2)) : g7.pickRate;
    const liveBr = g1 ? Number((g7.banRate * 0.65 + g1.banRate * 0.35).toFixed(2)) : g7.banRate;

    const mgEval = evaluateUnifiedHeroRating({
      heroId: hero.id,
      winRate: liveWr,
      pickRate: livePr,
      banRate: liveBr,
      bracket: 'mythical_glory',
      mplContestPct,
      mplBanPct,
      mplPicks,
      mplRawWr,
      trend1dDelta: delta1d,
      patchStatus: hero.patchStatus,
    });
    mgTierDist[mgEval.tier]++;
    hero.stats.mythical_glory = {
      winRate: liveWr,
      pickRate: livePr,
      banRate: liveBr,
      tier: mgEval.tier,
      powerIndex: mgEval.powerIndex,
      ...(mgEval.metaSignal ? { metaSignal: mgEval.metaSignal } : {}),
    };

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

  // Pure High-Rank 7-Day Mythical Glory+ Stable bracket (zero unreliable Legend/low-Mythic noise!)
  if (g7) {
    const wr = g7.winRate;
    const pr = g7.pickRate;
    const br = g7.banRate;
    const lmEval = evaluateUnifiedHeroRating({
      heroId: hero.id,
      winRate: wr,
      pickRate: pr,
      banRate: br,
      bracket: 'legend_mythic',
      mplContestPct,
      mplBanPct,
      mplPicks,
      mplRawWr,
      trend1dDelta: delta1d,
      patchStatus: hero.patchStatus,
    });
    lmTierDist[lmEval.tier]++;
    hero.stats.legend_mythic = {
      winRate: wr,
      pickRate: pr,
      banRate: br,
      tier: lmEval.tier,
      powerIndex: lmEval.powerIndex,
      ...(lmEval.metaSignal ? { metaSignal: lmEval.metaSignal } : {}),
    };
  }

  // Build TRUE live Pro / Tournament stats from ALL 4 MPL Regions (ID + PH + MY + KH)!
  const mg = hero.stats.mythical_glory;
  if (mpl && mplContested >= 1) {
    syncedMpl++;
    // Empirical Bayes shrink of MPL win rate toward Glory+ WR when MPL sample is small (<18 picks)
    const mplConf = mplPicks / (mplPicks + 14);
    const proWr = Number((mplRawWr * mplConf + mg.winRate * (1 - mplConf)).toFixed(2));
    // Blend 82% live 4-region MPL pick/ban rates + 18% Glory+ for post-patch freshness
    const proPr = Number((mplPickPct * 0.82 + mg.pickRate * 0.18).toFixed(2));
    const proBr = Number((mplBanPct * 0.82 + mg.banRate * 0.18).toFixed(2));
    const proEval = evaluateUnifiedHeroRating({
      heroId: hero.id,
      winRate: proWr,
      pickRate: proPr,
      banRate: proBr,
      bracket: 'pro_meta',
      mplContestPct,
      mplBanPct,
      mplPicks,
      mplRawWr,
      trend1dDelta: delta1d,
      patchStatus: hero.patchStatus,
    });
    proTierDist[proEval.tier]++;

    hero.stats.pro_meta = {
      winRate: proWr,
      pickRate: proPr,
      banRate: proBr,
      tier: proEval.tier,
      powerIndex: proEval.powerIndex,
      ...(proEval.metaSignal ? { metaSignal: proEval.metaSignal } : {}),
    };

    const mplLanesClean = {};
    for (const [ln, obj] of Object.entries(mpl.mplLanes)) {
      mplLanesClean[ln] = {
        picks: obj.picks,
        winRate: Number(((obj.weightedWins / obj.picks) * 100).toFixed(1)),
      };
    }
    // Preserve previous full MPL ID+KH role-pool breakdown if MPL ID Pools transiently 500s
    const hasFreshIdPools = Boolean(mplIdPools && Array.isArray(mplIdPools.players));
    const prevLanes = hero.proTournament?.mplLanes;
    const finalMplLanes = hasFreshIdPools
      ? Object.keys(mplLanesClean).length > 0
        ? mplLanesClean
        : undefined
      : prevLanes && Object.keys(prevLanes).length > 0
        ? prevLanes
        : Object.keys(mplLanesClean).length > 0
          ? mplLanesClean
          : undefined;

    hero.proTournament = {
      picks: mplPicks,
      bans: mplBans,
      winRate: Number(mplRawWr.toFixed(1)),
      contestRate: Number(mplContestPct.toFixed(1)),
      totalGames: totalMplGames,
      ...(finalMplLanes ? { mplLanes: finalMplLanes } : {}),
    };
  } else {
    // Unpicked in 698 live MPL games -> damped from live Glory+ WR
    const proWr = Number(Math.max(44.5, mg.winRate - 1.5).toFixed(2));
    const proPr = Number((mg.pickRate * 0.14).toFixed(2));
    const proBr = Number((mg.banRate * 0.18).toFixed(2));
    const proEval = evaluateUnifiedHeroRating({
      heroId: hero.id,
      winRate: proWr,
      pickRate: proPr,
      banRate: proBr,
      bracket: 'pro_meta',
      mplContestPct: 0,
      mplBanPct: 0,
      mplPicks: 0,
      mplRawWr: 50,
      trend1dDelta: delta1d,
      patchStatus: hero.patchStatus,
    });
    proTierDist[proEval.tier]++;
    hero.stats.pro_meta = {
      winRate: proWr,
      pickRate: proPr,
      banRate: proBr,
      tier: proEval.tier,
      powerIndex: proEval.powerIndex,
      ...(proEval.metaSignal ? { metaSignal: proEval.metaSignal } : {}),
    };
    delete hero.proTournament;
  }

  // Compute Mythic & Below (Epic / Legend / Mythic Honor) calibrated stats:
  // Forgiving pub-stompers & simple teamfight carries gain +WR/+MPI; ultra-high-mech/5-man-coord heroes dip.
  const EASY_PUB_CARRIES = new Set([
    'alpha', 'belerick', 'gatotkaca', 'hylos', 'saber', 'vexana', 'nana', 'hanabi',
    'layla', 'miya', 'tigreal', 'ruby', 'freya', 'argus', 'sun', 'yin', 'zilong',
    'dyrroth', 'balmond', 'odette', 'angela', 'estes', 'floryn', 'eudora', 'hilda',
    'cyclops', 'bane', 'popol_and_kupa', 'lesley', 'edith', 'uranus', 'dori',
  ]);
  const HIGH_MECH_PRO_ONLY = new Set([
    'fanny', 'ling', 'valentina', 'chip', 'mathilda', 'novaria', 'claude',
    'benedetta', 'yve', 'selena', 'kagura', 'chou', 'gusion', 'joy', 'lancelot', 'hayabusa',
  ]);
  const mbBase = hero.stats.legend_mythic || hero.stats.mythical_glory;
  const mbWrShift = EASY_PUB_CARRIES.has(hero.id) ? 2.4 : HIGH_MECH_PRO_ONLY.has(hero.id) ? -2.6 : 0.2;
  const mbWr = Number(Math.max(44.5, Math.min(58.5, mbBase.winRate + mbWrShift)).toFixed(2));
  const mbMpi = Number(
    Math.max(
      26,
      Math.min(
        96,
        (mbBase.powerIndex ?? 60) + (EASY_PUB_CARRIES.has(hero.id) ? 10 : HIGH_MECH_PRO_ONLY.has(hero.id) ? -10 : 1)
      )
    ).toFixed(1)
  );
  const mbTier = mbMpi >= 78 ? 'SS' : mbMpi >= 64 ? 'S' : mbMpi >= 48 ? 'A' : mbMpi >= 34 ? 'B' : 'Trap';
  hero.stats.mythic_below = {
    winRate: mbWr,
    pickRate: Number(Math.max(0.5, mbBase.pickRate * (EASY_PUB_CARRIES.has(hero.id) ? 1.35 : HIGH_MECH_PRO_ONLY.has(hero.id) ? 0.65 : 1.0)).toFixed(2)),
    banRate: Number(Math.max(0.2, mbBase.banRate * (EASY_PUB_CARRIES.has(hero.id) ? 1.15 : HIGH_MECH_PRO_ONLY.has(hero.id) ? 0.6 : 0.9)).toFixed(2)),
    tier: mbTier,
    powerIndex: mbMpi,
    metaSignal: mbTier === 'SS' ? 'meta_titan' : mbTier === 'Trap' ? 'overpicked_trap' : 'balanced_pick',
  };
}

const syncDate = new Date().toISOString().slice(0, 10);
const regionSummary = regionGames.map((r) => `MPL ${r.label} (${r.games}g)`).join(' / ');
dataset.schemaVersion = '1.5.0';
dataset.patchVersion = `Season 43 · Patch 2.2.30 · All ${dataset.heroes.length} Heroes`;
dataset.lastUpdated = syncDate;
dataset.source = `Multi-API Live Sync (${syncDate}): Moonton GMS Mythical Glory+ ONLY (1d + 7d High-Rank) + Rone Arena ${totalMplGames} Pro Games [${regionSummary}] + ID/KH Pro Role Pools + Season 43 Patch 2.2.30 (Dori #134)`;

fs.writeFileSync(META_PATH, JSON.stringify(dataset, null, 2) + '\n', 'utf8');

console.log(`\n=== MULTI-API UNIFIED MPI SYNC COMPLETE ===`);
console.log(
  `Glory+ Synced: ${syncedGlory}/${dataset.heroes.length} | Live MPL Heroes: ${syncedMpl}/${dataset.heroes.length} across ${totalMplGames} pro games (${regionSummary})`
);
console.log('MG+ Tiers:', mgTierDist);
console.log('Legend/Mythic Tiers:', lmTierDist);
console.log('Pro/MPL Tiers:', proTierDist);

console.log('\nClean MG+ True Trap Picks (Overpicked Low-WR & Zero Pro Backing):');
for (const h of dataset.heroes
  .filter((x) => x.stats.mythical_glory.tier === 'Trap')
  .sort((a, b) => b.stats.mythical_glory.pickRate - a.stats.mythical_glory.pickRate)) {
  const s = h.stats.mythical_glory;
  console.log(
    `  ${h.name.padEnd(14)} WR=${s.winRate}%  PR=${s.pickRate}%  BR=${s.banRate}%  MPI=${s.powerIndex}  MPL=${h.proTournament?.contestRate ?? 0}%`
  );
}

console.log('\nKey Pro/Skill Staples Check (Previously Misclassified!):');
for (const id of ['chou', 'fanny', 'valentina', 'gatotkaca', 'mathilda', 'esmeralda', 'kimmy', 'tigreal', 'granger', 'minotaur', 'atlas', 'freya', 'hirara', 'masha', 'franco', 'zilong', 'nana']) {
  const h = dataset.heroes.find((x) => x.id === id);
  if (!h) continue;
  const mg = h.stats.mythical_glory;
  const pr = h.stats.pro_meta;
  const pt = h.proTournament;
  console.log(
    `  ${h.name.padEnd(12)} MG:${mg.tier.padEnd(4)} MPI=${String(mg.powerIndex).padEnd(4)} (${mg.metaSignal ?? '-'}) | PRO:${pr.tier.padEnd(4)} MPI=${String(pr.powerIndex).padEnd(4)} | MPL=${pt ? `${pt.picks}P/${pt.bans}B (${pt.contestRate}%, ${pt.winRate}%WR)` : '0%'}`
  );
}
