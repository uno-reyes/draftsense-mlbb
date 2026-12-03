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
  xborg: ['xb', 'x-borg', 'x.borg'],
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
};

function normToken(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Scores how closely a typed shorthand token matches a hero (0 = no match, 100 = exact alias/name).
 */
export function scoreHeroQuery(hero: Hero, rawQuery: string): number {
  const q = normToken(rawQuery);
  if (!q) return 0;

  const normId = normToken(hero.id);
  const normName = normToken(hero.name);
  const aliases = (HERO_ALIASES[hero.id] ?? []).map(normToken);

  if (normName === q || normId === q || aliases.includes(q)) return 100;
  if (normName.startsWith(q) || normId.startsWith(q)) return 92 - Math.min(10, normName.length - q.length);
  if (aliases.some((a) => a.startsWith(q))) return 88;
  if (normName.includes(q)) return 74;

  // Subsequence fuzzy match (e.g. "pnd" or "grg" or "mta") for typo-tolerant fast live typing!
  if (q.length >= 2) {
    let qi = 0;
    for (let i = 0; i < normName.length && qi < q.length; i++) {
      if (normName[i] === q[qi]) qi++;
    }
    if (qi === q.length) {
      return Math.max(40, 66 - (normName.length - q.length) * 2);
    }
  }
  return 0;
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
