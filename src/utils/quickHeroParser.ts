import type { Hero } from '../types/draft';

/**
 * Common MLBB in-game / esports shorthand & nickname aliases for ultra-fast
 * on-site draft typing (e.g. "yz", "yss", "mino", "bene", "pk", "xb", "kuf").
 */
const HERO_ALIASES: Record<string, string[]> = {
  yu_zhong: ['yz', 'yuzhong', 'dragon'],
  yi_sun_shin: ['yss', 'yisunshin'],
  minotaur: ['mino', 'cow', 'bull'],
  benedetta: ['bene'],
  popol_and_kupa: ['pk', 'pnk', 'popol', 'kupa'],
  x_borg: ['xb', 'xborg', 'x-borg', 'x.borg'],
  khufra: ['kuf', 'khuf'],
  lapu_lapu: ['lapu'],
  luo_yi: ['ly', 'luoyi'],
  gatotkaca: ['gatot'],
  esmeralda: ['esme'],
  guinevere: ['guin'],
  hayabusa: ['haya'],
  lancelot: ['lance'],
  fredrinn: ['fred'],
  valentina: ['valen'],
  mathilda: ['math'],
  zhuxin: ['zhux', 'zx'],
  hirara: ['hir', 'hira'],
  obsidia: ['obs', 'obsi'],
  marcel: ['marc'],
  paquito: ['paq'],
  belerick: ['bel', 'bele'],
  carmilla: ['carm'],
  phoveus: ['phov'],
  minsitthar: ['minsi', 'misi'],
  cecilion: ['ceci'],
  faramis: ['fara'],
  novaria: ['nov', 'nova'],
  melissa: ['mel', 'meli'],
  beatrix: ['bea'],
  claude: ['clau'],
  moskov: ['mosk'],
  granger: ['gran'],
  harith: ['har'],
  lunox: ['lun'],
  selena: ['sel'],
  kagura: ['kag'],
  terizla: ['teri'],
  tigreal: ['tig'],
  khaleed: ['khal'],
  badang: ['bad'],
  arlott: ['arl'],
  kalea: ['kal'],
  lukas: ['luk'],
  suyou: ['suy'],
  zetian: ['zet'],
  change: ["chang'e", 'change', 'chang'],
  ling: ['ling'],
  fanny: ['fan'],
  wanwan: ['ww', 'wan'],
  karrie: ['kar'],
  brody: ['brod'],
  irithel: ['iri'],
  clint: ['cli'],
  natan: ['nat'],
  natalia: ['nata'],
  helcurt: ['hc', 'helc'],
  gusion: ['gus'],
  joy: ['joy'],
  julian: ['jul'],
  nolan: ['nol'],
  masha: ['mash'],
  atlas: ['atl'],
  freya: ['frey'],
  diggie: ['dig', 'bird'],
  lolita: ['loli'],
  floryn: ['flor'],
  angela: ['ang'],
  estes: ['est'],
  rafaela: ['rafa'],
  chip: ['chip'],
  gloo: ['gloo'],
  hylos: ['hyl'],
  edith: ['edi'],
  uranus: ['ura'],
  cici: ['cici'],
  ruby: ['ruby'],
  chou: ['chou'],
  kaja: ['kaja'],
  franco: ['fran'],
  akai: ['akai'],
  baxia: ['bax'],
  barats: ['bar'],
  jawhead: ['jh', 'jaw'],
  grock: ['gro'],
  hilda: ['hil'],
  aldous: ['ald'],
  aulus: ['aul'],
  alpha: ['alp'],
  balmond: ['balm'],
  dyrroth: ['dyr'],
  xavier: ['xav'],
  pharsa: ['phar'],
  yve: ['yve'],
  lylia: ['lyl'],
  kadita: ['kad'],
  aurora: ['aur'],
  eudora: ['eud'],
  vexana: ['vex'],
  odette: ['ode'],
  valir: ['val'],
  zhask: ['zha'],
  alice: ['ali'],
  bane: ['bane'],
  roger: ['rog'],
  kimmy: ['kim'],
  saber: ['sab'],
  sun: ['sun'],
  argus: ['arg'],
  dori: ['dor', 'dori', '134', 'shepherd'],
  sora: ['sor', 'sora'],
  karina: ['kari'],
  alucard: ['alu'],
  miya: ['miy'],
  layla: ['lay'],
  hanabi: ['hana'],
  lesley: ['les'],
  bruno: ['bru'],
  hanzo: ['hanz'],
  yin: ['yin'],
  martis: ['mart'],
  zilong: ['zil'],
  chang_e: ["chang'e", 'change', 'chang'],
};

function normToken(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Collapse accidental double-tapped letters ("freyaa" -> "freya", "lancellot" -> "lancelot") */
function squashRepeats(s: string): string {
  return s.replace(/(.)\1+/g, '$1');
}

/** Physical QWERTY key coordinates for fat-finger adjacent-key typo weighting */
const QWERTY_POS: Record<string, [number, number]> = {
  q: [0, 0], w: [0, 1], e: [0, 2], r: [0, 3], t: [0, 4], y: [0, 5], u: [0, 6], i: [0, 7], o: [0, 8], p: [0, 9],
  a: [1, 0.3], s: [1, 1.3], d: [1, 2.3], f: [1, 3.3], g: [1, 4.3], h: [1, 5.3], j: [1, 6.3], k: [1, 7.3], l: [1, 8.3],
  z: [2, 0.8], x: [2, 1.8], c: [2, 2.8], v: [2, 3.8], b: [2, 4.8], n: [2, 5.8], m: [2, 6.8],
};

function isAdjacentQwerty(a: string, b: string): boolean {
  const pa = QWERTY_POS[a];
  const pb = QWERTY_POS[b];
  if (!pa || !pb) return false;
  const dr = pa[0] - pb[0];
  const dc = pa[1] - pb[1];
  return dr * dr + dc * dc <= 2.1;
}

/**
 * Keyboard-aware Damerau-Levenshtein distance:
 *  - Adjacent QWERTY fat-finger substitution ("frsmco" -> "franco", "jpy" -> "joy") costs 0.55
 *  - Adjacent character transposition ("lancelto" -> "lancelot", "droy" -> "dori") costs 0.60
 *  - Standard insert/delete/sub costs 1.0
 */
function qwertyTypoDistance(a: string, b: string, maxDist = 2.4): number {
  if (Math.abs(a.length - b.length) > Math.ceil(maxDist) + 1) return maxDist + 1;
  const la = a.length;
  const lb = b.length;
  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lb; j++) {
      const ca = a[i - 1];
      const cb = b[j - 1];
      const subCost =
        ca === cb
          ? 0
          : isAdjacentQwerty(ca, cb) ||
              (ca === 'i' && cb === 'y') ||
              (ca === 'y' && cb === 'i') ||
              (ca === 'c' && cb === 'k') ||
              (ca === 'k' && cb === 'c')
            ? 0.55
            : 1.0;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + subCost);
      if (i > 1 && j > 1 && ca === b[j - 2] && a[i - 2] === cb) {
        val = Math.min(val, dp[i - 2][j - 2] + 0.6);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[la][lb];
}

/**
 * Scores how closely a typed shorthand token matches a hero (0 = no match, 100 = exact alias/name).
 * Supports exact aliases ("yz", "yss", "pk", "xb", "134"), repeated-letter fixes ("freyaa"),
 * QWERTY fat-finger typos ("frsmco", "jpy", "droy", "lancelto", "moscov"), and subsequence fuzzy matches.
 */
export function scoreHeroQuery(hero: Hero, rawQuery: string): number {
  const q = normToken(rawQuery);
  if (!q) return 0;

  const qSq = squashRepeats(q);
  const normId = normToken(hero.id);
  const normName = normToken(hero.name);
  const nameSq = squashRepeats(normName);
  const aliases = (HERO_ALIASES[hero.id] ?? []).map(normToken);

  if (normName === q || normId === q || aliases.includes(q)) return 100;
  if (nameSq === qSq && q.length >= 3) return 97;
  if (normName.startsWith(q) || normId.startsWith(q)) return 94 - Math.min(10, normName.length - q.length);
  if (nameSq.startsWith(qSq) && qSq.length >= 3) return 91 - Math.min(8, nameSq.length - qSq.length);
  if (aliases.some((a) => a.startsWith(q))) return 90;

  // Word-start match for multi-word heroes ("zhong" -> Yu Zhong, "kupa" -> Popol and Kupa, "yi" -> Luo Yi)
  const nameWords = hero.name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (nameWords.some((w) => w.startsWith(q))) return 85;
  if (normName.includes(q)) return 76;

  // QWERTY-aware typo tolerance on 3+ char queries (full name, squashed name, prefix, or multi-word token)
  if (q.length >= 3) {
    const maxDist = q.length >= 7 ? 2.4 : q.length >= 5 ? 1.85 : q.length === 4 ? 1.55 : 1.15;
    let bestDist = qwertyTypoDistance(q, normName, maxDist);
    if (qSq !== q || nameSq !== normName) {
      bestDist = Math.min(bestDist, qwertyTypoDistance(qSq, nameSq, maxDist));
    }
    if (normName.length > q.length) {
      const pref = normName.slice(0, Math.min(normName.length, q.length + 1));
      bestDist = Math.min(bestDist, qwertyTypoDistance(q, pref, Math.min(1.6, maxDist)));
    }
    for (const w of nameWords) {
      if (w.length >= 3) {
        bestDist = Math.min(bestDist, qwertyTypoDistance(q, w, Math.min(1.6, maxDist)));
      }
    }
    if (bestDist <= maxDist) {
      return Math.max(46, Math.round(74 - bestDist * 11));
    }
  }

  // Subsequence fuzzy match (e.g. "pnd" or "grg" or "mta") for typo-tolerant fast live typing!
  if (q.length >= 2) {
    let qi = 0;
    for (let i = 0; i < normName.length && qi < q.length; i++) {
      if (normName[i] === q[qi]) qi++;
    }
    if (qi === q.length) {
      return Math.max(40, 64 - (normName.length - q.length) * 2);
    }
  }
  return 0;
}

/**
 * Returns top "Did you mean...?" hero rescue suggestions when a user makes a heavy keyboard typo.
 */
export function getDidYouMeanHeroes(heroes: Hero[], rawQuery: string, limit = 3): Hero[] {
  const q = normToken(rawQuery);
  if (q.length < 2) return [];
  const qSq = squashRepeats(q);
  const scored: { hero: Hero; dist: number }[] = [];

  for (const h of heroes) {
    const name = normToken(h.name);
    const nameSq = squashRepeats(name);
    const d1 = qwertyTypoDistance(q, name, 3.2);
    const d2 = qwertyTypoDistance(qSq, nameSq, 3.2);
    const pref = name.slice(0, Math.min(name.length, q.length + 1));
    const d3 = qwertyTypoDistance(q, pref, 2.5);
    const best = Math.min(d1, d2, d3);
    if (best <= 3.0) {
      scored.push({ hero: h, dist: best });
    }
  }
  return scored
    .sort((a, b) => a.dist - b.dist || a.hero.name.localeCompare(b.hero.name))
    .slice(0, limit)
    .map((x) => x.hero);
}

/**
 * Full-featured smart hero search engine for 5v5 Arena & Solo-Q search bars:
 *  - Aliases & typos ("yz", "xb", "pk", "lancelto", "moscov", "dori", "134")
 *  - Counter queries ("vs fanny", "counter joy", "beat dori") -> ranks best counters!
 *  - Patch / Meta / Tag / Role / Lane queries ("s43", "buffed", "new", "anti-dash", "healer", "poke")
 */
export function scoreSmartHeroSearch(
  hero: Hero,
  rawQuery: string,
  allHeroes: Hero[],
  extraText = ''
): { score: number; matchReason?: string } {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return { score: 0 };

  // 1. Counter-lookup syntax: "vs fanny", "counter joy", "beat dori"
  const counterMatch = trimmed.match(/^(?:vs|counter|counters|beat|into)\s+(.+)$/i);
  if (counterMatch) {
    const targetQuery = counterMatch[1].trim();
    if (targetQuery.length >= 2) {
      let bestTarget: Hero | null = null;
      let bestTargetScore = 0;
      for (const h of allHeroes) {
        const sc = scoreHeroQuery(h, targetQuery);
        if (sc > bestTargetScore) {
          bestTargetScore = sc;
          bestTarget = h;
        }
      }
      if (bestTarget && bestTargetScore >= 60 && hero.id !== bestTarget.id) {
        const empEdge = hero.empiricalCounters?.[bestTarget.id];
        const revEmp = bestTarget.empiricalCounters?.[hero.id];
        const effectiveEmp =
          typeof empEdge === 'number'
            ? empEdge
            : typeof revEmp === 'number'
              ? -revEmp
              : null;
        const isListedCounter =
          hero.strongAgainst.includes(bestTarget.id) ||
          bestTarget.weakAgainst.includes(hero.id);

        if (isListedCounter || (effectiveEmp !== null && effectiveEmp >= 1.2)) {
          const score =
            75 +
            (isListedCounter ? 15 : 0) +
            (effectiveEmp !== null ? Math.min(20, Math.max(0, Math.round(effectiveEmp * 4))) : 5);
          return { score, matchReason: `Counters ${bestTarget.name}` };
        }
        return { score: 0 };
      }
    }
  }

  // 2. Direct name / alias / typo / fuzzy match
  const nameScore = scoreHeroQuery(hero, trimmed);
  if (nameScore > 0) return { score: nameScore };

  // 3. Patch 2.2.30 / Season 43 keywords
  if (trimmed === 's43' || trimmed === '2.2.30' || trimmed === 'patch') {
    if (hero.patchStatus === 'new') return { score: 96, matchReason: 'S43 New Hero' };
    if (hero.patchStatus === 'buffed') return { score: 88, matchReason: 'S43 Buffed' };
    if (hero.patchStatus === 'nerfed') return { score: 78, matchReason: 'S43 Nerfed' };
    if (hero.patchStatus === 'adjusted') return { score: 74, matchReason: 'S43 Adjusted' };
    return { score: 0 };
  }
  if (trimmed === 'new' && hero.patchStatus === 'new') return { score: 98, matchReason: 'S43 New Hero' };
  if ((trimmed === 'buff' || trimmed === 'buffed') && hero.patchStatus === 'buffed') {
    return { score: 90, matchReason: 'S43 Buffed' };
  }
  if ((trimmed === 'nerf' || trimmed === 'nerfed') && hero.patchStatus === 'nerfed') {
    return { score: 86, matchReason: 'S43 Nerfed' };
  }

  // 4. Metadata match (title, roles, lanes, tags, damageType, lane compatibility notes)
  const hay = [
    hero.title,
    ...hero.roles,
    ...hero.lanes,
    ...hero.tags,
    hero.damageType,
    hero.patchStatus ?? '',
    hero.patchNote ?? '',
    extraText,
  ]
    .join(' ')
    .toLowerCase();

  if (hay.includes(trimmed)) {
    return { score: 52 };
  }

  // Multi-word AND search (e.g. "exp anti-dash" or "magic roam")
  const tokens = trimmed.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length >= 2 && tokens.every((t) => hay.includes(t) || scoreHeroQuery(hero, t) >= 60)) {
    return { score: 58 };
  }

  return { score: 0 };
}

export function searchQuickHeroes(
  heroes: Hero[],
  query: string,
  unavailableIds: Set<string>,
  limit = 8
): Hero[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  return heroes
    .filter((h) => !unavailableIds.has(h.id))
    .map((h) => ({ hero: h, score: scoreHeroQuery(h, trimmed) }))
    .filter((x) => x.score >= 40)
    .sort((a, b) => b.score - a.score || a.hero.name.localeCompare(b.hero.name))
    .slice(0, limit)
    .map((x) => x.hero);
}

export type QuickInputAction = 'enemy' | 'ally' | 'ban' | 'me' | 'auto';

export interface ParsedOmniboxCommand {
  action: QuickInputAction | null; // null = use UI's currently selected mode
  tokens: string[];
  matchedHeroes: Hero[];
  activeTypingToken: string;
}

const PREFIX_MAP: Record<string, QuickInputAction> = {
  e: 'enemy',
  enemy: 'enemy',
  red: 'enemy',
  r: 'enemy',
  opp: 'enemy',
  a: 'ally',
  ally: 'ally',
  blue: 'ally',
  team: 'ally',
  b: 'ban',
  ban: 'ban',
  x: 'ban',
  m: 'me',
  me: 'me',
  my: 'me',
  you: 'me',
};

/**
 * Parses single OR multi-hero batch omnibox commands!
 * Examples:
 *   "mino"                  -> match Minotaur using current selected mode
 *   "e hirara mino harith"  -> batch-assign 3 Enemy picks with Auto-Lane!
 *   "b atlas freya masha"   -> batch-assign 3 Bans!
 *   "a lukas zhuxin"        -> batch-assign 2 Ally picks!
 *   "m granger"             -> lock Granger as YOUR pick!
 */
export function parseOmniboxInput(
  rawInput: string,
  heroes: Hero[],
  unavailableIds: Set<string>
): ParsedOmniboxCommand {
  const parts = rawInput
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);

  if (parts.length === 0) {
    return { action: null, tokens: [], matchedHeroes: [], activeTypingToken: '' };
  }

  let action: QuickInputAction | null = null;
  let tokens = parts;

  const firstLower = parts[0].toLowerCase();
  if (parts.length >= 2 && PREFIX_MAP[firstLower]) {
    action = PREFIX_MAP[firstLower];
    tokens = parts.slice(1);
  }

  // First try matching the entire joined string as a multi-word hero name (e.g. "yu zhong", "popol and kupa")
  const joined = tokens.join(' ');
  const fullMatch = searchQuickHeroes(heroes, joined, unavailableIds, 1);
  if (fullMatch.length > 0 && scoreHeroQuery(fullMatch[0], joined) >= 85) {
    return {
      action,
      tokens,
      matchedHeroes: [fullMatch[0]],
      activeTypingToken: joined,
    };
  }

  // Otherwise resolve each whitespace/comma-separated token sequentially for blazing-fast batch entry!
  const used = new Set(unavailableIds);
  const matchedHeroes: Hero[] = [];
  for (const tok of tokens) {
    const hits = searchQuickHeroes(heroes, tok, used, 1);
    if (hits.length > 0 && scoreHeroQuery(hits[0], tok) >= 65) {
      matchedHeroes.push(hits[0]);
      used.add(hits[0].id);
    }
  }

  return {
    action,
    tokens,
    matchedHeroes,
    activeTypingToken: tokens[tokens.length - 1] ?? '',
  };
}
