import type {
  ActiveTarget,
  AiBuildPrecisionAdvice,
  AiBuildScenarioFocus,
  AiDraftTurnOwner,
  AiLiveBanStrategy,
  AiLiveDraftActionPick,
  AiLiveDraftCompletion,
  AiLiveDraftPrediction,
  AiSoloQPickAdvice,
  AiStrategyMapAdvice,
  BanMode,
  CompArchetype5Id,
  DeepCoachResponse,
  DraftAnalysisResult,
  DraftSequenceMode,
  DraftSlot,
  Hero,
  HeroBuildPlan,
  Lane,
  LiveScenarioBranchChance,
  MapVariantId,
  PickOrder,
  PickRecommendation,
  RankBracket,
  SmartBanRecommendation,
  SoloQRecommendation,
  TacticalReportData,
  TeamSide,
  TournamentTeamRoster,
} from '../types/draft';
import { generateBuiltInDeepCoach } from './tacticalEngine';

const STORAGE_KEY_API = 'draftsense_gemini_api_key';
const STORAGE_KEY_MODEL = 'draftsense_gemini_model';

const viteEnv = (import.meta as { env?: Record<string, string | undefined> }).env;

export const DEFAULT_GEMINI_MODEL =
  viteEnv?.VITE_GEMINI_MODEL || 'gemini-3.5-flash-lite';

export const GEMINI_MODEL_CHOICES = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Fastest & Recommended)' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (Reliable Backup)' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash (Deeper Macro Reasoning)' },
  { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash (Latest Flash)' },
  { id: 'gemini-flash-latest', label: 'Gemini Flash Latest (Auto-Alias)' },
] as const;

const VALID_MODEL_IDS = new Set<string>(GEMINI_MODEL_CHOICES.map((m) => m.id));

const CLIENT_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-flash-latest',
];

function normalizeModel(raw?: string | null): string {
  const m = (raw || '').trim();
  if (VALID_MODEL_IDS.has(m)) return m;
  return DEFAULT_GEMINI_MODEL;
}

export function getSavedGeminiConfig(): { apiKey: string; model: string; fromEnv: boolean } {
  const envKey = viteEnv?.VITE_GEMINI_API_KEY?.trim() || '';
  let localKey = '';
  let localModel = '';
  try {
    localKey = localStorage.getItem(STORAGE_KEY_API)?.trim() || '';
    localModel = localStorage.getItem(STORAGE_KEY_MODEL)?.trim() || '';
  } catch {
    // ignore storage errors in restricted contexts
  }

  return {
    apiKey: localKey || envKey,
    model: normalizeModel(localModel || DEFAULT_GEMINI_MODEL),
    fromEnv: !localKey && Boolean(envKey),
  };
}

export function saveGeminiConfig(apiKey: string, model: string): void {
  try {
    if (apiKey.trim()) {
      localStorage.setItem(STORAGE_KEY_API, apiKey.trim());
    } else {
      localStorage.removeItem(STORAGE_KEY_API);
    }
    const safeModel = normalizeModel(model);
    localStorage.setItem(STORAGE_KEY_MODEL, safeModel);
  } catch {
    // ignore storage errors
  }
}

export interface ServerCoachStatus {
  serverKeyConfigured: boolean;
  defaultModel: string;
}

let cachedServerStatus: ServerCoachStatus | null = null;

export async function checkServerCoachStatus(force = false): Promise<ServerCoachStatus> {
  if (cachedServerStatus && !force) return cachedServerStatus;
  if (typeof window === 'undefined') {
    cachedServerStatus = { serverKeyConfigured: false, defaultModel: DEFAULT_GEMINI_MODEL };
    return cachedServerStatus;
  }
  try {
    const res = await fetch('/api/coach', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as Partial<ServerCoachStatus>;
      cachedServerStatus = {
        serverKeyConfigured: Boolean(data.serverKeyConfigured),
        defaultModel: normalizeModel(data.defaultModel),
      };
      return cachedServerStatus;
    }
  } catch {
    // Pure local Vite dev without serverless functions
  }
  cachedServerStatus = { serverKeyConfigured: false, defaultModel: DEFAULT_GEMINI_MODEL };
  return cachedServerStatus;
}

interface DirectGeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: {
    code?: number;
    message?: string;
  };
}

async function callGeminiDirect(params: {
  apiKey: string;
  model: string;
  prompt: string;
  temperature: number;
}): Promise<{ ok: true; text: string; modelUsed: string; latencyMs: number } | { ok: false; error: string }> {
  const startedAt = performance.now();
  const candidates = Array.from(new Set([normalizeModel(params.model), ...CLIENT_FALLBACK_MODELS]));
  let lastError = 'Gemini API request failed.';

  for (const candidateModel of candidates) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        candidateModel
      )}:generateContent?key=${encodeURIComponent(params.apiKey.trim())}`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: params.prompt }] }],
          generationConfig: {
            temperature: params.temperature,
            responseMimeType: 'application/json',
          },
        }),
      });

      const payload = (await res.json().catch(() => null)) as DirectGeminiResponse | null;
      if (!res.ok) {
        lastError = payload?.error?.message || `HTTP ${res.status} from Gemini API`;
        if (
          res.status === 401 ||
          res.status === 403 ||
          (res.status === 400 && /api key|invalid/i.test(lastError))
        ) {
          break;
        }
        continue;
      }

      const text =
        payload?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? '')
          .join('')
          .trim() || '';

      if (text) {
        return {
          ok: true,
          text,
          modelUsed: candidateModel,
          latencyMs: Math.round(performance.now() - startedAt),
        };
      }
      lastError = 'Empty text returned by Gemini API.';
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error reaching Gemini API';
    }
  }

  return { ok: false, error: lastError };
}

async function invokeCoachBackendOrDirect(params: {
  prompt: string;
  model: string;
  customApiKey: string;
  testOnly?: boolean;
}): Promise<
  | { ok: true; text: string; modelUsed: string; usedServerKey: boolean; latencyMs: number }
  | { ok: false; error: string }
> {
  const cleanKey = params.customApiKey.trim();
  const safeModel = normalizeModel(params.model);

  // 1. If user supplied a custom browser key, call Gemini directly first (works both on Vercel and local dev!)
  if (cleanKey) {
    const direct = await callGeminiDirect({
      apiKey: cleanKey,
      model: safeModel,
      prompt: params.testOnly
        ? 'Return ONLY a compact JSON object with {"ok":true,"status":"connected"}'
        : params.prompt,
      temperature: params.testOnly ? 0 : 0.4,
    });
    if (direct.ok) {
      return { ...direct, usedServerKey: false };
    }
    return { ok: false, error: direct.error };
  }

  // 2. Otherwise call the Vercel Serverless Function (/api/coach) backed by encrypted GEMINI_API_KEY!
  try {
    const res = await fetch('/api/coach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: params.prompt,
        model: safeModel,
        testOnly: Boolean(params.testOnly),
      }),
    });

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      text?: string;
      modelUsed?: string;
      usedServerKey?: boolean;
      latencyMs?: number;
      error?: string;
    } | null;

    if (res.ok && data?.ok && data.text) {
      return {
        ok: true,
        text: data.text,
        modelUsed: data.modelUsed || safeModel,
        usedServerKey: Boolean(data.usedServerKey),
        latencyMs: data.latencyMs ?? 0,
      };
    }

    return {
      ok: false,
      error: data?.error || `Server coach unavailable (HTTP ${res.status}).`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach /api/coach endpoint.',
    };
  }
}

export async function testGeminiApiKey(
  customApiKey: string,
  model: string
): Promise<{
  ok: boolean;
  modelUsed?: string;
  latencyMs?: number;
  usedServerKey?: boolean;
  message: string;
}> {
  const res = await invokeCoachBackendOrDirect({
    prompt: 'Return ONLY a compact JSON object with {"ok":true,"status":"connected"}',
    model,
    customApiKey,
    testOnly: true,
  });

  if (res.ok) {
    const sourceLabel = res.usedServerKey ? 'Vercel Server Key' : 'Your Custom Key';
    return {
      ok: true,
      modelUsed: res.modelUsed,
      latencyMs: res.latencyMs,
      usedServerKey: res.usedServerKey,
      message: `Connected via ${sourceLabel} · ${res.modelUsed} (${res.latencyMs}ms)`,
    };
  }

  return {
    ok: false,
    message: res.error,
  };
}

export async function generateDeepCoachBreakdown(params: {
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  blueBans: (string | null)[];
  redBans: (string | null)[];
  heroes: Hero[];
  analysis: DraftAnalysisResult;
  report: TacticalReportData;
  bracket: RankBracket;
}): Promise<{ data: DeepCoachResponse; fallbackNotice?: string }> {
  const { blueSlots, redSlots, blueBans, redBans, heroes, analysis, report, bracket } = params;
  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const config = getSavedGeminiConfig();

  // Check if either a browser custom key OR Vercel server key is available
  let hasServerKey = false;
  if (!config.apiKey) {
    const status = await checkServerCoachStatus();
    hasServerKey = status.serverKeyConfigured;
  }

  // Instant built-in tactical breakdown if neither custom key nor server key is configured
  if (!config.apiKey && !hasServerKey) {
    return {
      data: generateBuiltInDeepCoach(blueSlots, redSlots, heroes, analysis, report, bracket),
      fallbackNotice:
        'Using Built-In Tactical Coach Engine (click "Set API Key" in the top bar to paste a Gemini API key for live LLM coaching).',
    };
  }

  const formatLineup = (slots: DraftSlot[]) =>
    slots
      .map((s) => `${s.lane}: ${s.heroId ? heroMap.get(s.heroId)?.name ?? s.heroId : 'Empty'}`)
      .join(', ');

  const formatBans = (bans: (string | null)[]) =>
    bans
      .filter((id): id is string => Boolean(id))
      .map((id) => heroMap.get(id)?.name ?? id)
      .join(', ') || 'None';

  const prompt = `You are a championship MPL / M-Series Mobile Legends: Bang Bang (MLBB) Head Coach and Draft Analyst (Season 42 · Patch 2.2.23).
Analyze this exact MLBB draft and return ONLY valid JSON matching the schema below.

RANK BRACKET: ${bracket}
BLUE TEAM (${report.blueArchetype.name}) — Win Prob: ${analysis.blueWinProb}%
  Picks: ${formatLineup(blueSlots)}
  Bans: ${formatBans(blueBans)}
  Pillars (0-100): Frontline=${analysis.bluePillars.frontlineSustain}, HardCC=${analysis.bluePillars.hardCC}, DPSBalance=${analysis.bluePillars.dpsBalance}, DamageSplit=${analysis.bluePillars.damageSplit}, Tempo=${analysis.bluePillars.tempoScaling}

RED TEAM (${report.redArchetype.name}) — Win Prob: ${analysis.redWinProb}%
  Picks: ${formatLineup(redSlots)}
  Bans: ${formatBans(redBans)}
  Pillars (0-100): Frontline=${analysis.redPillars.frontlineSustain}, HardCC=${analysis.redPillars.hardCC}, DPSBalance=${analysis.redPillars.dpsBalance}, DamageSplit=${analysis.redPillars.damageSplit}, Tempo=${analysis.redPillars.tempoScaling}

KEY COUNTER MATCHUPS:
${analysis.keyMatchups.map((m) => `- ${m.advantageSide.toUpperCase()}: ${m.blueHeroName} vs ${m.redHeroName} (${m.reason})`).join('\n') || 'None yet'}

Return ONLY strict JSON with this exact structure (no markdown fences):
{
  "executiveSummary": "2 concise sentences explaining why the favored lineup wins and the core macro tension.",
  "laneMatchups": [
    { "lane": "EXP", "blueHero": "...", "redHero": "...", "edge": "blue|red|even", "advice": "1-2 sharp sentences of lane-specific MLBB micro & rotation advice." },
    { "lane": "Jungle", "blueHero": "...", "redHero": "...", "edge": "blue|red|even", "advice": "..." },
    { "lane": "Mid", "blueHero": "...", "redHero": "...", "edge": "blue|red|even", "advice": "..." },
    { "lane": "Gold", "blueHero": "...", "redHero": "...", "edge": "blue|red|even", "advice": "..." },
    { "lane": "Roam", "blueHero": "...", "redHero": "...", "edge": "blue|red|even", "advice": "..." }
  ],
  "macroGameplan": {
    "early": "0-6 min Turtle, Litho & invade gameplan.",
    "mid": "6-12 min tower trading & 1st Lord setup.",
    "late": "12+ min Evolved Lord & 5v5 teamfight execution."
  },
  "itemizationPriorities": {
    "forBlue": ["Item 1 (why)", "Item 2 (why)", "Item 3 (why)"],
    "forRed": ["Item 1 (why)", "Item 2 (why)", "Item 3 (why)"]
  },
  "draftAdjustmentNote": "One concrete coaching takeaway or last-pick pivot."
}`;

  try {
    const result = await invokeCoachBackendOrDirect({
      prompt,
      model: config.model,
      customApiKey: config.apiKey,
    });

    if (!result.ok) {
      throw new Error(result.error);
    }

    const cleaned = result.text
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned) as Partial<DeepCoachResponse>;

    if (
      !parsed.executiveSummary ||
      !Array.isArray(parsed.laneMatchups) ||
      !parsed.macroGameplan
    ) {
      throw new Error('Incomplete JSON structure returned by Gemini');
    }

    return {
      data: {
        source: 'gemini',
        modelUsed: result.modelUsed,
        generatedAt: new Date().toISOString(),
        executiveSummary: parsed.executiveSummary,
        laneMatchups: parsed.laneMatchups,
        macroGameplan: parsed.macroGameplan,
        itemizationPriorities: parsed.itemizationPriorities ?? {
          forBlue: [],
          forRed: [],
        },
        draftAdjustmentNote: parsed.draftAdjustmentNote ?? '',
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown Gemini API error';
    return {
      data: generateBuiltInDeepCoach(blueSlots, redSlots, heroes, analysis, report, bracket),
      fallbackNotice: `Gemini API unavailable (${message}) — seamlessly switched to Built-In Tactical Coach Engine.`,
    };
  }
}

function stripJsonFence(raw: string): string {
  return raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
}

const SCENARIO_FOCUS_LABEL: Record<AiBuildScenarioFocus, string> = {
  balanced: 'Balanced Standard Match',
  ahead_snowball: 'Ahead / Snowballing Early Lead',
  behind_defend: 'Behind / Defending High-Ground',
  teamfight_objective: '5v5 Turtle & Lord Objective Brawls',
  split_duel: '1-3-1 Split Push & Side-Lane 1v1 Duels',
};

function buildFallbackBuildPrecision(params: {
  plan: HeroBuildPlan;
  allyHeroes: Hero[];
  enemyHeroes: Hero[];
  scenarioFocus: AiBuildScenarioFocus;
}): AiBuildPrecisionAdvice {
  const { plan, allyHeroes, enemyHeroes, scenarioFocus } = params;
  const teammates = allyHeroes.filter((h) => h.id !== plan.hero.id);
  const hasDiggie = teammates.some((h) => h.id === 'diggie');
  const hasHealer = teammates.some((h) => h.tags.includes('Healer') || h.tags.includes('Shield-Sustain'));
  const suppressors = enemyHeroes.filter((h) => ['franco', 'kaja', 'barats'].includes(h.id));
  const heavyCc = enemyHeroes.filter((h) => h.attributes.cc >= 82 && !['franco', 'kaja', 'barats'].includes(h.id));
  const divers = enemyHeroes.filter((h) => h.roles.includes('Assassin') || h.tags.includes('Backline-Dive'));

  const watchlist: string[] = [];
  if (suppressors.length > 0) {
    watchlist.push(`${suppressors.map((h) => h.name).join('/')} Suppress — Purify CANNOT cleanse Suppress; maintain spacing & save Flicker.`);
  }
  if (heavyCc.length > 0) {
    watchlist.push(`${heavyCc.slice(0, 2).map((h) => h.name).join(' + ')} chain CC — track their Flicker/Ult cooldowns before stepping up.`);
  }
  if (divers.length > 0) {
    watchlist.push(`${divers.slice(0, 2).map((h) => h.name).join(' / ')} backline dive — hold defensive active (Wind of Nature / Winter Crown) for their engage.`);
  }
  if (watchlist.length === 0) {
    watchlist.push('Track enemy Mid + Roam missing on river waves before pushing past half-lane.');
  }

  const teammateComboNote = hasDiggie
    ? `Ally Diggie covers AoE CC cleanse — play aggressively around Time Journey and prioritize damage/mobility over redundant cleanse.`
    : hasHealer
      ? `Synced with ally sustain (${teammates.filter((h) => h.tags.includes('Healer') || h.tags.includes('Shield-Sustain')).map((h) => h.name).join(', ')}) — extend skirmishes and build survival stats that amplify heals/shields.`
      : `Low ally peel detected (${teammates.map((h) => h.name).slice(0, 3).join(', ') || 'open draft'}) — prioritize self-peel positioning, early defense sub-item, and Flicker discipline.`;

  return {
    source: 'builtin',
    modelUsed: 'Built-In Precision Build Engine',
    generatedAt: new Date().toISOString(),
    heroId: plan.hero.id,
    heroName: plan.hero.name,
    lane: plan.lane,
    scenarioFocus,
    battleSpell: plan.battleSpell,
    battleSpellReason: plan.battleSpellReason,
    altSpellScenario:
      plan.lane === 'Jungle'
        ? 'Keep Retribution; swap Ice ↔ Bloody Retribution if enemy stacks 3+ tanks or high-mobility assassins.'
        : plan.battleSpell === 'Purify'
          ? 'Swap to Flicker if your team locks Diggie or enemy misses their CC combo.'
          : 'Swap to Purify ONLY if enemy locks 2+ purifiable hard-CC setters (Atlas/Tigreal/Zhuxin) and you have no Diggie.',
    emblemName: plan.emblemSet?.emblemName ?? 'Custom Emblem',
    emblemTalents: plan.emblemSet
      ? [
          plan.emblemSet.tier1Talent.split(' (')[0],
          plan.emblemSet.tier2Talent.split(' (')[0],
          plan.emblemSet.tier3Talent.split(' (')[0],
        ]
      : ['Thrill / Rupture', 'Bargain Hunter / Tenacity', 'Quantum Charge / Lethal Ignition'],
    emblemReason:
      plan.emblemSet?.reason ??
      `Optimized for ${SCENARIO_FOCUS_LABEL[scenarioFocus]} considering ally peel and enemy lane pressure.`,
    items: plan.items.map((it) => ({ name: it.name, role: it.slotType, why: it.reason })),
    teammateComboNote,
    enemySkillWatchlist: watchlist,
    scenarioSwaps: {
      ifAhead:
        scenarioFocus === 'ahead_snowball'
          ? 'Lock damage/penetration 3rd item (Malefic Roar / Divine Glaive / Sky Piercer) to end before 12:00.'
          : 'Delay pure defense to slot 5 and rush penetration/Sky Piercer to snowball towers & objectives.',
      ifBehind:
        'Buy a cheap 730g–1020g defensive component (Dreadnaught Armor / Silence Robe) right after Core #2 so you stop dying in high-ground wave clear.',
      lateGameSwap:
        'Past 15:00, sell Boots (or Immortality on CD) to fast-swap Immortality → Winter Crown → Rose Gold / Wind of Nature during Evolved Lord fights.',
    },
  };
}

/**
 * OPTIONAL AI PRECISION ENGINE #1:
 * Deep Gemini Build, Emblem & Battle Spell Optimizer considering ALL 5 Teammates,
 * ALL 5 Enemy Hero Skills/CC/Burst/Sustain, and the chosen Match Scenario!
 */
export async function generateAiBuildPrecision(params: {
  plan: HeroBuildPlan;
  allyHeroes: Hero[];
  enemyHeroes: Hero[];
  bracket: RankBracket;
  scenarioFocus: AiBuildScenarioFocus;
}): Promise<{ data: AiBuildPrecisionAdvice; notice?: string }> {
  const { plan, allyHeroes, enemyHeroes, bracket, scenarioFocus } = params;
  const config = getSavedGeminiConfig();

  let hasServerKey = false;
  if (!config.apiKey) {
    const status = await checkServerCoachStatus();
    hasServerKey = status.serverKeyConfigured;
  }

  if (!config.apiKey && !hasServerKey) {
    return {
      data: buildFallbackBuildPrecision({ plan, allyHeroes, enemyHeroes, scenarioFocus }),
      notice: 'Using Built-In Precision Engine (configure Gemini API Key in top bar for live LLM analysis).',
    };
  }

  const fmtHeroes = (list: Hero[]) =>
    list
      .map((h) => `${h.name} (${h.roles.join('/')}, ${h.damageType}, tags: ${h.tags.slice(0, 4).join(', ')})`)
      .join('; ') || 'None locked yet';

  const prompt = `You are a world-champion MPL / M-Series MLBB Itemization, Emblem & Battle Spell Specialist (Season 42 · Patch 2.2.23).
Optimize the EXACT Battle Spell, Custom Emblem (3-tier talents including War Cry & Temporal Reign), and 6-Item Build for this hero, STRICTLY obeying Patch 2.2.23 item rules:
- REMOVED ITEMS (NEVER RECOMMEND): Twilight Armor (replaced by Chastise Pauldron!), Necklace of Durance (merged into Glowing Wand), Bloodlust Axe (merged into War Axe), Scarlet Phantom, Calamity Reaper, Shadow Twinblades, Winter Truncheon (now Winter Crown).
- CURRENT PATCH 2.2.23 ITEMS:
  * Chastise Pauldron (+900 HP, +40 Phys DEF): cuts attacker's Attack Speed & Attack Speed cap to 80% + heals 20% Max HP below 30% HP — #1 anti-Trinity/anti-ASpd Marksman item!
  * Dominance Ice (reworked): Hybrid Defense (Phys + Magic DEF) + Lifebane Anti-Heal (-50% heal/shield) + Fortress Shield (no longer has Arctic Cold ASpd slow).
  * Rose Gold Meteor (revamped): +30 Phys ATK, +20% ASpd, +10% Lifesteal + Dragon Scale (converts extra Phys ATK into up to +50 Hybrid DEF, full on Fighters / halved on non-Fighters) + Lifeline shield + 50% MS.
  * Thunder Belt (infinite Hybrid DEF stacks), Glowing Wand (Burn + Lifebane Anti-Heal), Wishing Lantern (%HP Magic shred), Malefic Gun (Basic Attack range + % Phys PEN), Sky Piercer (snowball execute), Winter Crown (Adaptive ATK + Frozen stasis), Queen's Wings (Adaptive ATK + Spell Vamp + 30% DMG red).
  * Roam Blessings: Conceal & Dire Hit now require dealing active hero damage for bonus gold; Favor & Encourage keep support income.
- STRICTLY CONSIDER:
1. All 5 Teammates (e.g. ally Diggie cleanse frees carries from Purify; ally healers/peel; team anti-heal coverage)
2. All 5 Enemy Heroes & their SPECIFIC PATCH 2.2.23 SKILLS (e.g. Purify CANNOT cleanse Suppress like Franco/Kaja/Barats; Revamped Alice uses NO Mana; Revamped Kimmy converts ASpd 1:1 to Magic Power; Revamped Masha breaks Wounds into Feral State; Revamped Popol mounts Kupa; Revamped Granger uses infinite Demonic Energy; Hirara drag-combines S1+S2; Marcel converts HP to Hybrid DEF; Obsidia Ult tethers dashes!)
3. The selected Match Scenario: ${SCENARIO_FOCUS_LABEL[scenarioFocus]}

TARGET HERO: ${plan.hero.name} (${plan.lane}, ${plan.hero.roles.join('/')}, ${plan.hero.damageType})
BRACKET: ${bracket}
ALLIED TEAM: ${fmtHeroes(allyHeroes)}
ENEMY TEAM: ${fmtHeroes(enemyHeroes)}
BASELINE DETERMINISTIC PLAN:
- Spell: ${plan.battleSpell}
- Emblem: ${plan.emblem}
- Items: ${plan.items.map((i) => i.name).join(' → ')}

Return ONLY valid JSON matching this exact schema (no markdown fences):
{
  "battleSpell": "Exact MLBB Battle Spell",
  "battleSpellReason": "1-2 sharp sentences citing specific enemy skills AND ally peel/cleanse.",
  "altSpellScenario": "When to swap to an alternative spell in loading screen.",
  "emblemName": "Exact MLBB Emblem (e.g. Assassin Emblem / Mage Emblem / Tank Emblem / Fighter Emblem / Support Emblem / Marksman Emblem)",
  "emblemTalents": ["Tier 1 Talent", "Tier 2 Talent", "Tier 3 Core Talent"],
  "emblemReason": "Why these 3 talents beat this exact enemy lane & team comp.",
  "items": [
    { "name": "Item 1 (Boots)", "role": "boots|core|counter|defense", "why": "Specific reason vs enemy/with ally" },
    { "name": "Item 2", "role": "core|counter|defense", "why": "..." },
    { "name": "Item 3", "role": "core|counter|defense", "why": "..." },
    { "name": "Item 4", "role": "core|counter|defense", "why": "..." },
    { "name": "Item 5", "role": "core|counter|defense", "why": "..." },
    { "name": "Item 6", "role": "core|counter|defense", "why": "..." }
  ],
  "teammateComboNote": "How your build/spell/emblem specifically adapts to your drafted teammates.",
  "enemySkillWatchlist": ["Specific enemy skill/combo #1 to counter/respect", "Specific enemy skill/combo #2", "Specific enemy skill/combo #3"],
  "scenarioSwaps": {
    "ifAhead": "Exact item swap when snowballing early.",
    "ifBehind": "Exact defensive sub-item/pivot when behind.",
    "lateGameSwap": "Exact 15+ min late-game swap (e.g. Immortality/Winter Crown/Wind of Nature)."
  }
}`;

  try {
    const res = await invokeCoachBackendOrDirect({
      prompt,
      model: config.model,
      customApiKey: config.apiKey,
    });
    if (!res.ok) throw new Error(res.error);

    const parsed = JSON.parse(stripJsonFence(res.text)) as Partial<AiBuildPrecisionAdvice>;
    if (!parsed.battleSpell || !Array.isArray(parsed.items) || parsed.items.length < 4) {
      throw new Error('Incomplete build JSON returned by Gemini');
    }

    const talents = Array.isArray(parsed.emblemTalents) && parsed.emblemTalents.length >= 3
      ? ([String(parsed.emblemTalents[0]), String(parsed.emblemTalents[1]), String(parsed.emblemTalents[2])] as [string, string, string])
      : buildFallbackBuildPrecision({ plan, allyHeroes, enemyHeroes, scenarioFocus }).emblemTalents;

    return {
      data: {
        source: 'gemini',
        modelUsed: res.modelUsed,
        generatedAt: new Date().toISOString(),
        heroId: plan.hero.id,
        heroName: plan.hero.name,
        lane: plan.lane,
        scenarioFocus,
        battleSpell: parsed.battleSpell,
        battleSpellReason: parsed.battleSpellReason ?? plan.battleSpellReason,
        altSpellScenario: parsed.altSpellScenario ?? 'Adjust spell if enemy flexes lanes.',
        emblemName: parsed.emblemName ?? (plan.emblemSet?.emblemName ?? 'Custom Emblem'),
        emblemTalents: talents,
        emblemReason: parsed.emblemReason ?? '',
        items: parsed.items.slice(0, 6).map((it) => ({
          name: String(it.name ?? ''),
          role: String(it.role ?? 'core'),
          why: String(it.why ?? ''),
        })),
        teammateComboNote: parsed.teammateComboNote ?? '',
        enemySkillWatchlist: Array.isArray(parsed.enemySkillWatchlist)
          ? parsed.enemySkillWatchlist.slice(0, 4).map(String)
          : [],
        scenarioSwaps: {
          ifAhead: parsed.scenarioSwaps?.ifAhead ?? 'Press penetration & objective tempo.',
          ifBehind: parsed.scenarioSwaps?.ifBehind ?? 'Rush cheap defensive component.',
          lateGameSwap: parsed.scenarioSwaps?.lateGameSwap ?? 'Swap Immortality → Winter Crown on CD.',
        },
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gemini unavailable';
    return {
      data: buildFallbackBuildPrecision({ plan, allyHeroes, enemyHeroes, scenarioFocus }),
      notice: `AI unavailable (${message}) — showing Built-In Precision Build Analysis.`,
    };
  }
}

/**
 * OPTIONAL AI PRECISION ENGINE #2:
 * Live Solo-Q Pick, Spell/Emblem & Win-Plan Advisor!
 */
export async function generateAiSoloQPickAdvice(params: {
  mySide: TeamSide;
  myPickOrder: PickOrder;
  myLane: Lane | 'ALL';
  allyHeroes: Hero[];
  enemyHeroes: Hero[];
  bannedNames: string[];
  topRecs: SoloQRecommendation[];
  bracket: RankBracket;
}): Promise<{ data: AiSoloQPickAdvice; notice?: string }> {
  const { mySide, myPickOrder, myLane, allyHeroes, enemyHeroes, bannedNames, topRecs, bracket } = params;
  const top1 = topRecs[0];
  const top2 = topRecs[1];

  const fallback: AiSoloQPickAdvice = {
    source: 'builtin',
    modelUsed: 'Built-In Solo-Q Engine',
    generatedAt: new Date().toISOString(),
    recommendedHero: top1?.hero.name ?? 'Meta Flex',
    backupHero: top2?.hero.name ?? 'Comfort Staple',
    confidenceLabel: myPickOrder >= 4 ? 'High-Precision Counter Slot' : 'Blind-Safe Priority Slot',
    whyThisPick: top1
      ? `${top1.hero.name} (${top1.verdict}, ${top1.totalScore}/99) best fits ${mySide.toUpperCase()} S${myPickOrder} ${myLane}: ${top1.reasons.join(' · ')}.`
      : 'Lock a high-agency blind-safe meta staple that covers team frontline or DPS gaps.',
    spellAndEmblemTip:
      myLane === 'Jungle'
        ? 'Run Seasoned Hunter + Retribution tailored to enemy mobility (Ice) or tanks (Bloody).'
        : enemyHeroes.filter((e) => e.attributes.cc >= 82).length >= 2
          ? 'Consider Purify (unless enemy CC is Suppress like Franco/Kaja — then keep Flicker!).'
          : 'Flicker / lane-winning combat spell with Bargain Hunter or Tenacity depending on dive threat.',
    enemySkillsToRespect:
      enemyHeroes.slice(0, 3).map((e) => `${e.name}: respect ${e.roles[0]} engage/burst window`) || [
        'Watch missing enemy Roam + Mid on 2:00 Turtle rotation.',
      ],
    winPlan:
      myPickOrder >= 4
        ? 'Punish the revealed enemy draft directly, secure wave priority before 2:00 Turtle, and play around your strongest ally.'
        : 'Stay deathless in early lane, hide your win-condition angle, and scale cleanly into mid-game skirmishes.',
  };

  const config = getSavedGeminiConfig();
  let hasServerKey = false;
  if (!config.apiKey) {
    const status = await checkServerCoachStatus();
    hasServerKey = status.serverKeyConfigured;
  }
  if (!config.apiKey && !hasServerKey) {
    return { data: fallback, notice: 'Using Built-In Solo-Q Engine (configure Gemini API Key for live LLM advice).' };
  }

  const prompt = `You are a 200-Star Mythical Immortal MLBB Solo-Q Coach (Patch 2.2.23).
Recommend the single sharpest hero pick for THIS exact Solo-Q lobby, plus quick Spell/Emblem and enemy skill warnings.

PLAYER SLOT: ${mySide.toUpperCase()} Side, Pick S${myPickOrder}/5, Role: ${myLane}, Bracket: ${bracket}
LOCKED TEAMMATES: ${allyHeroes.map((h) => h.name).join(', ') || 'None yet'}
LOCKED ENEMIES (lanes unknown until load): ${enemyHeroes.map((h) => h.name).join(', ') || 'None yet'}
BANS: ${bannedNames.join(', ') || 'None'}
TOP ENGINE CANDIDATES: ${topRecs.slice(0, 5).map((r) => `${r.hero.name} (${r.verdict}, Score ${r.totalScore}, BlindSafe ${r.blindSafetyScore}%)`).join('; ')}

Return ONLY valid JSON:
{
  "recommendedHero": "Best pick name (prefer open hero from candidates)",
  "backupHero": "Second best pick if stolen/banned",
  "confidenceLabel": "Short 3-5 word badge",
  "whyThisPick": "2 sharp sentences considering teammates, enemy skills, and pick order.",
  "spellAndEmblemTip": "Exact recommended Battle Spell & Emblem talent setup for this lobby.",
  "enemySkillsToRespect": ["Enemy skill/combo 1", "Enemy skill/combo 2"],
  "winPlan": "Concrete 1-2 sentence Solo-Q carry win plan."
}`;

  try {
    const res = await invokeCoachBackendOrDirect({
      prompt,
      model: config.model,
      customApiKey: config.apiKey,
    });
    if (!res.ok) throw new Error(res.error);
    const parsed = JSON.parse(stripJsonFence(res.text)) as Partial<AiSoloQPickAdvice>;
    if (!parsed.recommendedHero || !parsed.whyThisPick) throw new Error('Incomplete Solo-Q JSON');

    return {
      data: {
        source: 'gemini',
        modelUsed: res.modelUsed,
        generatedAt: new Date().toISOString(),
        recommendedHero: parsed.recommendedHero,
        backupHero: parsed.backupHero ?? fallback.backupHero,
        confidenceLabel: parsed.confidenceLabel ?? 'Gemini Solo-Q Pick',
        whyThisPick: parsed.whyThisPick,
        spellAndEmblemTip: parsed.spellAndEmblemTip ?? fallback.spellAndEmblemTip,
        enemySkillsToRespect: Array.isArray(parsed.enemySkillsToRespect)
          ? parsed.enemySkillsToRespect.slice(0, 3).map(String)
          : fallback.enemySkillsToRespect,
        winPlan: parsed.winPlan ?? fallback.winPlan,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini unavailable';
    return { data: fallback, notice: `AI unavailable (${msg}) — showing Built-In Solo-Q Coach.` };
  }
}

/**
 * OPTIONAL AI PRECISION ENGINE #3:
 * Live Strategy Map MPL Shotcaller (evaluates current timestamp, map variant, wave-clear chances, turrets & 5v5 comps!)
 */
export async function generateAiStrategyMapAdvice(params: {
  timeLabel: string;
  mapVariant: MapVariantId;
  allySide: TeamSide;
  allyHeroes: string[];
  enemyHeroes: string[];
  activeScenarioName: string;
  scenarioChances: LiveScenarioBranchChance[];
  blueTurretsUp: number;
  redTurretsUp: number;
  blueGoldDiff: number;
}): Promise<{ data: AiStrategyMapAdvice; notice?: string }> {
  const {
    timeLabel,
    mapVariant,
    allySide,
    allyHeroes,
    enemyHeroes,
    activeScenarioName,
    scenarioChances,
    blueTurretsUp,
    redTurretsUp,
    blueGoldDiff,
  } = params;

  const topBranch = scenarioChances[0];
  const fallback: AiStrategyMapAdvice = {
    source: 'builtin',
    modelUsed: 'Built-In Macro Shotcaller',
    generatedAt: new Date().toISOString(),
    headline: `${allySide.toUpperCase()} Shotcall @ ${timeLabel} (${activeScenarioName})`,
    next30sCall: topBranch
      ? `${topBranch.yourBestAnswer}`
      : 'Secure Mid lane wave priority first, then rotate with your Roam to claim river bush vision.',
    waveClearVsObjective:
      'Rule of thumb: Always fast-clear Mid wave 12–15s BEFORE stepping into Turtle/Lord pit so enemy cannot trade free turrets.',
    bushAndTrapWarning:
      'Before walking into unlit river/mid bushes, send your Tank/Roam first or check with a long-range skill.',
    teamfightExecution:
      'Hold key CC & defensive spells for the enemy’s main dive or carry combo rather than blowing everything on their Tank.',
  };

  const config = getSavedGeminiConfig();
  let hasServerKey = false;
  if (!config.apiKey) {
    const status = await checkServerCoachStatus();
    hasServerKey = status.serverKeyConfigured;
  }
  if (!config.apiKey && !hasServerKey) {
    return { data: fallback, notice: 'Using Built-In Macro Shotcaller (configure Gemini API Key for live LLM shotcalling).' };
  }

  const prompt = `You are an MPL Championship In-Game Shotcaller & Macro Coach (MLBB Patch 2.2.23).
Give a razor-sharp 30-second shotcall for YOUR TEAM (${allySide.toUpperCase()} side) at timestamp ${timeLabel}.

MAP VARIANT: ${mapVariant}
ACTIVE SCENARIO: ${activeScenarioName}
YOUR TEAM (${allySide.toUpperCase()}): ${allyHeroes.join(', ') || 'Standard 5v5'}
ENEMY TEAM: ${enemyHeroes.join(', ') || 'Standard 5v5'}
BOARD STATE: Blue Turrets ${blueTurretsUp}/9, Red Turrets ${redTurretsUp}/9, Blue Gold Diff: ${blueGoldDiff >= 0 ? '+' : ''}${blueGoldDiff}g
LIVE PROBABILITY ASSUMPTIONS: ${scenarioChances.map((c) => `${c.label} (${c.probabilityPct}%)`).join('; ')}

Return ONLY valid JSON:
{
  "headline": "Short urgent MPL shotcall headline",
  "next30sCall": "Exact step-by-step call for the next 30 seconds (who clears what, who zones where).",
  "waveClearVsObjective": "Clear decision: should you fast-clear waves/camps first, contest objective, or cross-map trade?",
  "bushAndTrapWarning": "Specific bush/ambush warning based on enemy heroes & dark zones.",
  "teamfightExecution": "Exact spell/combo target priority if a fight breaks out right now."
}`;

  try {
    const res = await invokeCoachBackendOrDirect({
      prompt,
      model: config.model,
      customApiKey: config.apiKey,
    });
    if (!res.ok) throw new Error(res.error);
    const parsed = JSON.parse(stripJsonFence(res.text)) as Partial<AiStrategyMapAdvice>;
    if (!parsed.headline || !parsed.next30sCall) throw new Error('Incomplete Strategy Map JSON');

    return {
      data: {
        source: 'gemini',
        modelUsed: res.modelUsed,
        generatedAt: new Date().toISOString(),
        headline: parsed.headline,
        next30sCall: parsed.next30sCall,
        waveClearVsObjective: parsed.waveClearVsObjective ?? fallback.waveClearVsObjective,
        bushAndTrapWarning: parsed.bushAndTrapWarning ?? fallback.bushAndTrapWarning,
        teamfightExecution: parsed.teamfightExecution ?? fallback.teamfightExecution,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini unavailable';
    return { data: fallback, notice: `AI unavailable (${msg}) — showing Built-In Macro Shotcaller.` };
  }
}

const COMP5_PRETTY_LABEL: Record<CompArchetype5Id, string> = {
  poke: 'Poke & Siege',
  engage: 'Hard Engage / Wombo',
  split: 'Split Push / 1-3-1 Macro',
  catch: 'Catch / Pick-Off',
  protect: 'Protect-the-Carry / UBE',
};

const VALID_LANES_SET = new Set<Lane>(['EXP', 'Jungle', 'Mid', 'Gold', 'Roam']);
const VALID_COMP5_SET = new Set<CompArchetype5Id>(['poke', 'engage', 'split', 'catch', 'protect']);

function normalizeHeroLookupKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function resolveOpenHeroByName(
  rawName: string | undefined | null,
  heroes: Hero[],
  takenIds: Set<string>
): Hero | null {
  if (!rawName) return null;
  const norm = normalizeHeroLookupKey(rawName);
  if (!norm) return null;
  const exact = heroes.find(
    (h) =>
      !takenIds.has(h.id) &&
      (normalizeHeroLookupKey(h.name) === norm || normalizeHeroLookupKey(h.id) === norm)
  );
  if (exact) return exact;
  return (
    heroes.find(
      (h) =>
        !takenIds.has(h.id) &&
        (normalizeHeroLookupKey(h.name).includes(norm) || norm.includes(normalizeHeroLookupKey(h.name)))
    ) ?? null
  );
}

/**
 * OPTIONAL AI PRECISION ENGINE #4:
 * Live 5v5 Arena AI Draft Predictor (Predicts YOUR Draft + Enemy Draft + Recommended Lane Now + Top 3 Heroes/Bans Now!)
 */
export async function generateAiLiveDraftPrediction(params: {
  userSide: TeamSide;
  sequenceMode: DraftSequenceMode;
  banMode: BanMode;
  activeTarget: ActiveTarget;
  activeLane: Lane | null;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  blueBans: (string | null)[];
  redBans: (string | null)[];
  heroes: Hero[];
  bracket: RankBracket;
  analysis: DraftAnalysisResult;
  recommendations: PickRecommendation[];
  smartBans: SmartBanRecommendation[];
  teamRoster?: TournamentTeamRoster | null;
}): Promise<{ data: AiLiveDraftPrediction; notice?: string }> {
  const {
    userSide,
    sequenceMode,
    banMode,
    activeTarget,
    activeLane,
    blueSlots,
    redSlots,
    blueBans,
    redBans,
    heroes,
    bracket,
    analysis,
    recommendations,
    smartBans,
    teamRoster,
  } = params;

  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const activeBanCount = banMode / 2;
  const takenIds = new Set<string>();
  for (const s of blueSlots) if (s.heroId) takenIds.add(s.heroId);
  for (const s of redSlots) if (s.heroId) takenIds.add(s.heroId);
  for (const id of blueBans.slice(0, activeBanCount)) if (id) takenIds.add(id);
  for (const id of redBans.slice(0, activeBanCount)) if (id) takenIds.add(id);

  const yourSlots = userSide === 'blue' ? blueSlots : redSlots;
  const enemySlots = userSide === 'blue' ? redSlots : blueSlots;
  const yourBans = (userSide === 'blue' ? blueBans : redBans)
    .slice(0, activeBanCount)
    .filter((x): x is string => Boolean(x));
  const enemyBans = (userSide === 'blue' ? redBans : blueBans)
    .slice(0, activeBanCount)
    .filter((x): x is string => Boolean(x));

  const yourLockedHeroes = yourSlots
    .map((s) => (s.heroId ? { lane: s.lane, hero: heroMap.get(s.heroId) ?? null } : null))
    .filter((x): x is { lane: Lane; hero: Hero } => Boolean(x && x.hero));
  const enemyLockedHeroes = enemySlots
    .map((s) => (s.heroId ? { lane: s.lane, hero: heroMap.get(s.heroId) ?? null } : null))
    .filter((x): x is { lane: Lane; hero: Hero } => Boolean(x && x.hero));

  const pf = analysis.proFramework;
  const yourBlueprint = pf ? (userSide === 'blue' ? pf.blue : pf.red) : null;
  const myCompId: CompArchetype5Id =
    yourLockedHeroes.length > 0 && yourBlueprint
      ? yourBlueprint.primaryComp5
      : pf?.activeTargetComp ?? 'engage';
  const myCompConfidence =
    yourLockedHeroes.length === 0
      ? 52
      : Math.min(96, Math.max(54, Math.round((yourBlueprint?.comp5Scores[myCompId] ?? 65) + yourLockedHeroes.length * 4)));

  const enemyCompId: CompArchetype5Id = pf?.enemyCompPrediction.predictedComp ?? 'engage';
  const enemyCompConfidence = pf?.enemyCompPrediction.confidencePct ?? 25;

  const openLanePlans = (pf?.laneTimingPlan ?? []).filter((l) => l.status !== 'LOCKED');
  const topLanePlan = openLanePlans[0] ?? null;
  const recLane: Lane = topLanePlan?.lane ?? activeLane ?? 'Mid';
  const recTimingTag: AiLiveDraftPrediction['recommendedLaneNow']['timingTag'] =
    topLanePlan?.status === 'PICK_NOW_COUNTER'
      ? 'Counter Now'
      : topLanePlan?.status === 'FLEX_BAIT'
        ? 'Flex Disguise'
        : (topLanePlan?.poolScarcityCount ?? 9) <= 4
          ? 'Anti-Pinch'
          : 'Blind Safe';

  // Deduplicated ideal open-lane completions for YOUR remaining draft
  const usedCompletionIds = new Set<string>(takenIds);
  const fallbackCompletions: AiLiveDraftCompletion[] = openLanePlans.map((lp) => {
    let sugId = lp.topHeroSuggestion?.heroId ?? null;
    let sugName = lp.topHeroSuggestion?.heroName ?? 'Meta Flex';
    let why = lp.topHeroSuggestion?.reason ?? lp.verdictText;
    if (sugId && usedCompletionIds.has(sugId)) {
      const alt = (pf?.compBestPicks ?? []).find(
        (cp) => cp.lane === lp.lane && !usedCompletionIds.has(cp.heroId)
      );
      if (alt) {
        sugId = alt.heroId;
        sugName = alt.heroName;
        why = alt.reason;
      }
    }
    if (sugId) usedCompletionIds.add(sugId);
    return { lane: lp.lane, heroId: sugId, heroName: sugName, why };
  });

  const yourWarnings = userSide === 'blue' ? analysis.blueWarnings : analysis.redWarnings;
  const yourWinPct = userSide === 'blue' ? analysis.blueWinProb : analysis.redWinProb;
  const topEnemyNext = pf?.predictedNextEnemyPicks[0];
  const turnType: 'pick' | 'ban' = activeTarget?.type === 'ban' ? 'ban' : 'pick';
  const turnOwner: AiDraftTurnOwner = !activeTarget
    ? 'complete'
    : activeTarget.side === userSide
      ? 'you'
      : 'enemy';
  const turnLabel = activeTarget
    ? `${turnOwner === 'you' ? 'YOUR' : 'ENEMY'} ${activeTarget.side.toUpperCase()} ${turnType === 'ban' ? `BAN #${activeTarget.index + 1}` : `PICK #${activeTarget.index + 1}${activeLane ? ` (${activeLane})` : ''}`}`
    : `${userSide.toUpperCase()} DRAFT COMPLETE · 5V5 REVIEW`;

  // Compute Phase-1 vs Phase-2 Ban intelligence & enemy unpicked open lanes (for Phase-2 pinching!)
  const isPhase2Ban = yourLockedHeroes.length >= 2 || enemyLockedHeroes.length >= 2;
  const enemyFilledLanes = new Set<Lane>(enemyLockedHeroes.map((x) => x.lane));
  const enemyOpenLanesToPinch: Lane[] = (['EXP', 'Jungle', 'Mid', 'Gold', 'Roam'] as Lane[]).filter(
    (l) => !enemyFilledLanes.has(l)
  );
  const topBan1 = smartBans[0];
  const topBan2 = smartBans[1];
  const topBan3 = smartBans[2];

  const fallbackBanStrategy: AiLiveBanStrategy | undefined =
    turnType === 'ban'
      ? (() => {
          const isBlueFirstBanPhase = userSide === 'blue' && !isPhase2Ban;
          if (turnOwner === 'enemy') {
            return {
              phaseLabel: isPhase2Ban ? 'Enemy Phase-2 Ban Watch' : 'Enemy Phase-1 Ban Watch',
              focusTag: isPhase2Ban ? 'Pinch Open Role' : 'Meta Priority',
              headline: isPhase2Ban
                ? `Enemy is banning to pinch your open ${openLanePlans.slice(0, 2).map((l) => l.lane).join(' / ') || 'flex'} lanes or break your ${COMP5_PRETTY_LABEL[myCompId]} win condition.`
                : `Enemy Ban Watch — expect them to ban ${topBan1?.hero.name ?? 'S+ meta flex'} or deny your top ${userSide === 'blue' ? 'First-Pick anchor' : 'S1–S2 counter pair'}.`,
              leaveOpenOrTradeTip:
                userSide === 'blue' && !isPhase2Ban
                  ? `Blue FP Advantage: if enemy skips ${topBan1?.hero.name ?? 'the #1 S+ threat'} or ${topBan2?.hero.name ?? 'an S+ flex'}, lock it immediately on Blue Pick #1!`
                  : `Stay ready to pivot: if enemy burns their ban on ${topBan1?.hero.name ?? 'one S+ threat'}, immediately target ${topBan2?.hero.name ?? 'the next priority'} on your turn.`,
              protectOurPlanNote:
                yourLockedHeroes.length > 0
                  ? `Watch for enemy bans targeting synergies with ${yourLockedHeroes.map((x) => x.hero.name).join(' + ')}.`
                  : `Keep 2+ backup anchors ready for your ${COMP5_PRETTY_LABEL[myCompId]} gameplan.`,
              enemyBanPrediction: topBan1
                ? `Most likely enemy ban: ${topBan1.hero.name} (${topBan1.strategyTag}) or ${topBan2?.hero.name ?? 'top S+ meta flex'} to deny ${userSide.toUpperCase()} priority.`
                : `Enemy likely targets high-ban-rate S+ flex picks in ${bracket}.`,
              enemyOpenLanesToPinch: isPhase2Ban ? enemyOpenLanesToPinch : [],
            };
          }

          if (isPhase2Ban) {
            const pinchText =
              enemyOpenLanesToPinch.length > 0
                ? enemyOpenLanesToPinch.join(' & ')
                : 'remaining flex roles';
            return {
              phaseLabel: 'Phase-2 Pinch & Counter Ban',
              focusTag: enemyOpenLanesToPinch.length <= 2 ? 'Pinch Open Role' : 'Protect Our Comp',
              headline: `Phase-2 Ban: Pinch enemy's open ${pinchText} pool and erase hard counters to ${yourLockedHeroes.map((x) => x.hero.name).slice(0, 3).join(', ') || 'your locked core'}.`,
              leaveOpenOrTradeTip: `Target ${topBan1?.hero.name ?? 'top counter threat'} (${topBan1?.strategyTag ?? 'Phase-2 Pinch'}) now — enemy still must fill ${pinchText} in Phase 2.`,
              protectOurPlanNote:
                yourWarnings[0]?.detail ??
                `Protect your locked ${COMP5_PRETTY_LABEL[myCompId]} spine from enemy last-pick counters in ${pinchText}.`,
              enemyBanPrediction: topEnemyNext
                ? `Enemy is shaping ${COMP5_PRETTY_LABEL[enemyCompId]} — likely wants ${topEnemyNext.heroName} (${topEnemyNext.predictedLane}) open for Phase-2 picks.`
                : `Enemy will likely ban counters to their locked ${enemyLockedHeroes.map((x) => x.hero.name).slice(0, 2).join(' + ') || 'core'}.`,
              enemyOpenLanesToPinch,
            };
          }

          if (isBlueFirstBanPhase) {
            return {
              phaseLabel: 'Phase-1 Blue Ban Discipline',
              focusTag: 'Leave Open Bait',
              headline: `Ban ${topBan1?.hero.name ?? 'the #1 threat'} if you won't first-pick it, while leaving ${topBan2?.hero.name ?? '1 S+ flex'} open to steal at Blue Pick #1.`,
              leaveOpenOrTradeTip: `Blue Side FP Rule: never ban ALL S+ flex anchors — leave ${topBan2?.hero.name ?? 'an S+ priority'}${topBan3 ? ` or ${topBan3.hero.name}` : ''} open so Red must burn bans or hand you Free FP!`,
              protectOurPlanNote: `Clear the most oppressive counter to your ${COMP5_PRETTY_LABEL[myCompId]} opener before Phase-1 picks begin.`,
              enemyBanPrediction: `Red Side must respect Blue FP and will likely ban ${topBan2?.hero.name ?? 'top S+ meta flex'} or force a 1-for-2 S+ trade.`,
              enemyOpenLanesToPinch: [],
            };
          }

          return {
            phaseLabel: 'Phase-1 Red Counter-Ban',
            focusTag: 'Meta Priority',
            headline: `Red Side Ban: Deny Blue's unanswerable First-Pick flex (${topBan1?.hero.name ?? 'S+ anchor'}) so you win the Red S1–S2 counter pair.`,
            leaveOpenOrTradeTip: `Red Side 2-for-1 Rule: either ban out Blue's #1 FP (${topBan1?.hero.name ?? 'top threat'}) OR intentionally leave 2 equal S+ threats open to guarantee you get one on Red S1–S2.`,
            protectOurPlanNote: `Avoid banning low-priority comfort heroes in Phase 1 — remove universal flex threats first so Red keeps S2/S5 counter edge.`,
            enemyBanPrediction: `Blue Side wants to leave 1 S+ meta anchor open for Blue Pick #1 (${topBan2?.hero.name ?? 'top priority'}).`,
            enemyOpenLanesToPinch: [],
          };
        })()
      : undefined;

  // Build verified Top 5 Action Recommendations for current turn (Ban OR Pick)
  const fallbackActions: AiLiveDraftActionPick[] = [];
  if (turnType === 'ban') {
    for (const sb of smartBans.slice(0, 5)) {
      if (takenIds.has(sb.hero.id)) continue;
      fallbackActions.push({
        heroId: sb.hero.id,
        heroName: sb.hero.name,
        lane: 'BAN',
        roleTag: sb.strategyTag,
        whyNow: sb.reason,
        spellOrCounterTip:
          turnOwner === 'enemy'
            ? `Enemy Ban Watch · Priority ${sb.priorityScore}`
            : `Priority ${sb.priorityScore} · ${isPhase2Ban ? 'Phase-2 Pinch/Protect' : `Protects your ${COMP5_PRETTY_LABEL[myCompId]} plan`}`,
      });
    }
  } else if (turnOwner === 'enemy') {
    const addedIds = new Set<string>();
    // 1. Prioritize mathematically predicted next enemy picks first!
    for (const ep of pf?.predictedNextEnemyPicks ?? []) {
      if (fallbackActions.length >= 5) break;
      if (takenIds.has(ep.heroId) || addedIds.has(ep.heroId)) continue;
      addedIds.add(ep.heroId);
      fallbackActions.push({
        heroId: ep.heroId,
        heroName: ep.heroName,
        lane: ep.predictedLane,
        roleTag: `Likely ${ep.probabilityPct}%`,
        whyNow: ep.reason,
        spellOrCounterTip: `Watch for enemy ${ep.predictedLane} lock — ready counter on next turn`,
      });
    }
    // 2. Backfill up to 5 with active enemy-side recommendations
    for (const rec of recommendations.slice(0, 5)) {
      if (fallbackActions.length >= 5) break;
      if (takenIds.has(rec.hero.id) || addedIds.has(rec.hero.id)) continue;
      addedIds.add(rec.hero.id);
      fallbackActions.push({
        heroId: rec.hero.id,
        heroName: rec.hero.name,
        lane: activeLane ?? recLane,
        roleTag: rec.pickStageLabel ?? `${rec.hero.stats[bracket].tier}-Tier`,
        whyNow: rec.reasons.join(' · '),
        spellOrCounterTip: `High enemy priority (${rec.hero.stats[bracket].winRate.toFixed(1)}% WR)`,
      });
    }
  } else {
    const addedIds = new Set<string>();
    // 1. Always include #1 hero for the active lane & Top 5 active-lane recommendations
    for (const rec of recommendations.slice(0, 5)) {
      if (takenIds.has(rec.hero.id) || addedIds.has(rec.hero.id)) continue;
      addedIds.add(rec.hero.id);
      fallbackActions.push({
        heroId: rec.hero.id,
        heroName: rec.hero.name,
        lane: activeLane ?? recLane,
        roleTag: rec.pickStageLabel ?? `${rec.hero.stats[bracket].tier}-Tier`,
        whyNow: rec.reasons.join(' · '),
        spellOrCounterTip:
          rec.countersMatched.length > 0
            ? `Direct counter edge vs ${rec.countersMatched.slice(0, 2).join(', ')}`
            : `Blind Safety ${rec.blindSafetyScore}% · ${rec.laneCompatPct ?? 90}% lane fit`,
      });
    }
    // 2. If recommended lane differs from activeLane, elevate #1 recommended lane hero cleanly
    if (
      topLanePlan?.topHeroSuggestion &&
      !takenIds.has(topLanePlan.topHeroSuggestion.heroId) &&
      !addedIds.has(topLanePlan.topHeroSuggestion.heroId)
    ) {
      const sug = topLanePlan.topHeroSuggestion;
      addedIds.add(sug.heroId);
      fallbackActions.splice(Math.min(1, fallbackActions.length), 0, {
        heroId: sug.heroId,
        heroName: sug.heroName,
        lane: topLanePlan.lane,
        roleTag: `Best ${topLanePlan.lane} Now`,
        whyNow: sug.reason,
        spellOrCounterTip: `${topLanePlan.predictedWinProbIfPickedNow}% projected lane win rate`,
      });
    }
    // 3. Backfill up to 5 from compBestPicks if needed
    for (const cp of pf?.compBestPicks ?? []) {
      if (fallbackActions.length >= 5) break;
      if (takenIds.has(cp.heroId) || addedIds.has(cp.heroId)) continue;
      addedIds.add(cp.heroId);
      fallbackActions.push({
        heroId: cp.heroId,
        heroName: cp.heroName,
        lane: cp.lane,
        roleTag: `${COMP5_PRETTY_LABEL[myCompId].split(' ')[0]} Fit`,
        whyNow: cp.reason,
        spellOrCounterTip: `${cp.compFitPct}% comp fit · ${cp.contributionTitle}`,
      });
    }
  }

  const fallback: AiLiveDraftPrediction = {
    source: 'builtin',
    modelUsed: 'Built-In MPL Draft Predictor',
    generatedAt: new Date().toISOString(),
    turnType,
    turnOwner,
    turnLabel,
    userSide,
    banStrategy: fallbackBanStrategy,
    myDraftPrediction: {
      predictedComp: myCompId,
      predictedCompLabel: COMP5_PRETTY_LABEL[myCompId],
      confidencePct: myCompConfidence,
      winOutlook:
        yourLockedHeroes.length === 0
          ? `Ready to build a ${COMP5_PRETTY_LABEL[myCompId]} draft from ${userSide.toUpperCase()} side (${userSide === 'blue' ? 'First Pick anchor' : 'Second Pick counter edge'}).`
          : `Your ${userSide.toUpperCase()} draft currently projects ${yourWinPct.toFixed(1)}% win rate with ${COMP5_PRETTY_LABEL[myCompId]} identity.`,
      draftVulnerability:
        yourWarnings[0]?.detail ??
        (yourLockedHeroes.length < 3
          ? 'Keep your EXP & Gold counter picks hidden until enemy reveals theirs, and secure reliable frontline CC before Phase 2.'
          : 'Watch enemy Phase-2 counter picks and protect your primary carry damage split.'),
      predictedRemainingPicks: fallbackCompletions.slice(0, 5),
    },
    enemyDraftPrediction: {
      predictedComp: enemyCompId,
      predictedCompLabel: COMP5_PRETTY_LABEL[enemyCompId],
      confidencePct: enemyCompConfidence,
      predictedNextMove:
        turnType === 'ban' && fallbackBanStrategy
          ? fallbackBanStrategy.enemyBanPrediction
          : topEnemyNext
            ? `High chance (${topEnemyNext.probabilityPct}%) enemy targets ${topEnemyNext.heroName} (${topEnemyNext.predictedLane}) — ${topEnemyNext.reason}.`
            : 'Enemy draft still wide open — track their next pick/ban confession to lock your counter comp.',
    },
    recommendedLaneNow: {
      lane: recLane,
      timingTag: recTimingTag,
      reason:
        topLanePlan?.verdictText ??
        `Lock ${recLane} now to anchor your core spine while keeping counter-sensitive lanes open.`,
    },
    topActionRecommendations: fallbackActions.slice(0, 5),
  };

  const config = getSavedGeminiConfig();
  let hasServerKey = false;
  if (!config.apiKey) {
    const status = await checkServerCoachStatus();
    hasServerKey = status.serverKeyConfigured;
  }
  if (!config.apiKey && !hasServerKey) {
    return {
      data: fallback,
      notice: 'Using Built-In Draft Predictor (configure Gemini API Key in top bar for live LLM draft intelligence).',
    };
  }

  const rosterSummary =
    teamRoster && teamRoster.enabled
      ? (['EXP', 'Jungle', 'Mid', 'Gold', 'Roam'] as Lane[])
          .map((l) => {
            const entries = (teamRoster.players[l]?.heroPool ?? [])
              .filter((e) => !takenIds.has(e.heroId))
              .slice(0, 3)
              .map((e) => `${heroMap.get(e.heroId)?.name ?? e.heroId} (${e.winRate}% WR, Conf ${e.confidence}/5)`)
              .join(', ');
            return entries ? `${l}: ${entries}` : null;
          })
          .filter(Boolean)
          .join(' | ')
      : 'None provided';

  const openCandidatesByLane = openLanePlans
    .map(
      (lp) =>
        `${lp.lane} [${lp.status}, Score ${lp.pickNowScore}, Enemy ${lp.enemyRevealedHero ? `${lp.enemyRevealedHero} ${lp.enemyLaneProbPct}%` : 'Unrevealed'}]: Top=${lp.topHeroSuggestion?.heroName ?? 'Open'} (${lp.topHeroSuggestion?.reason ?? ''})`
    )
    .join('\n');

  const activeTurnCandidates =
    turnType === 'ban'
      ? smartBans
          .slice(0, 10)
          .map((b) => `${b.hero.name} (${b.strategyTag}, Prio ${b.priorityScore}: ${b.reason})`)
          .join('; ')
      : turnOwner === 'enemy'
        ? [
            ...(pf?.predictedNextEnemyPicks ?? [])
              .slice(0, 6)
              .map(
                (ep) =>
                  `${ep.heroName} (Likely Enemy ${ep.predictedLane}, ${ep.probabilityPct}%: ${ep.reason})`
              ),
            ...recommendations.slice(0, 6).map(
              (r) =>
                `${r.hero.name} (${activeLane ?? 'Flex'}, Score ${r.totalScore}, ${r.hero.stats[bracket].winRate.toFixed(1)}% WR: ${r.reasons.join(', ')})`
            ),
          ].join('; ')
        : [
            ...recommendations.slice(0, 6).map(
              (r) =>
                `${r.hero.name} (${activeLane}, Score ${r.totalScore}, BlindSafe ${r.blindSafetyScore}%${
                  r.empiricalEdgePct ? `, GMS ${r.empiricalEdgePct > 0 ? '+' : ''}${r.empiricalEdgePct}%` : ''
                }: ${r.reasons.join(', ')})`
            ),
            ...openLanePlans
              .filter((lp) => lp.topHeroSuggestion && lp.lane !== activeLane)
              .map(
                (lp) =>
                  `${lp.topHeroSuggestion!.heroName} (${lp.lane}, LaneScore ${lp.pickNowScore}, ${lp.predictedWinProbIfPickedNow}% WR: ${lp.topHeroSuggestion!.reason})`
              ),
            ...(pf?.compBestPicks ?? [])
              .slice(0, 5)
              .map((cp) => `${cp.heroName} (${cp.lane}, CompFit ${cp.compFitPct}%: ${cp.reason})`),
          ].join('; ');

  const phaseRoleInstruction =
    turnType === 'ban'
      ? turnOwner === 'you'
        ? `CURRENT MODE: YOUR BAN TURN (${turnLabel} · ${isPhase2Ban ? 'PHASE-2 PINCH/COUNTER BAN' : 'PHASE-1 PRIORITY BAN'}).
Focus 100% on BANNING STRATEGY right now:
- Recommend the TOP 5 OPEN HEROES TO BAN right now (every topActionRecommendations entry MUST have "lane": "BAN").
- Fill "banStrategy" with sharp MPL ban discipline: ${
            isPhase2Ban
              ? `Enemy still lacks [${enemyOpenLanesToPinch.join(', ')}] — pinch their strongest remaining open-role carries and ban hard counters to YOUR locked heroes!`
              : userSide === 'blue'
                ? `You are BLUE SIDE (First Pick): advise which broken hero to BAN vs which S+ flex hero to LEAVE OPEN to steal at Blue Pick #1!`
                : `You are RED SIDE (Second Pick): advise which Blue FP threat MUST be banned vs forcing a 2-for-1 S+ trade for Red S1–S2!`
          }
- Do NOT distract the player with lane-picking instructions during a ban turn.`
        : `CURRENT MODE: ENEMY BAN WATCH (${turnLabel}).
Focus 100% on predicting WHO THE ENEMY IS LIKELY BANNING right now & how YOUR team should react/pivot:
- List the TOP 5 OPEN HEROES the ENEMY is most likely banning right now (every topActionRecommendations entry MUST have "lane": "BAN").
- Fill "banStrategy" explaining what threats enemy wants to take away from YOUR ${userSide.toUpperCase()} draft and which open S+ heroes become free for you if they skip them.`
      : turnOwner === 'enemy'
        ? `CURRENT MODE: ENEMY PICK WATCH & COUNTER PREP (${turnLabel}).
Focus on predicting the ENEMY'S PICK right now AND preparing YOUR instant counter response:
- List the TOP 5 OPEN HEROES the ENEMY is most likely picking right now (with their most likely lane).
- Set "recommendedLaneNow" to the BEST LANE YOUR TEAM (${userSide.toUpperCase()}) should snap back with on YOUR very next turn once they lock.`
        : turnOwner === 'complete'
          ? `CURRENT MODE: DRAFT COMPLETE — FULL 5V5 MATCHUP & WIN-CONDITION BRIEFING.
Both teams have locked their 5v5 lineups. Give a crisp final win outlook, key vulnerability to fix via Builds/Emblems/Spells, and enemy win condition to shut down.`
          : `CURRENT MODE: YOUR PICK TURN (${turnLabel}).
Focus 100% on PICKING STRATEGY right now:
- Predict how YOUR draft completes into a winning 5v5 comp, recommend the EXACT BEST LANE to pick right now ("recommendedLaneNow"), and recommend the TOP 5 OPEN HEROES to pick right now.`;

  const prompt = `You are an MPL World Championship Head Coach & Live Draft Partner for Mobile Legends: Bang Bang (Season 42 · Patch 2.2.23).
${phaseRoleInstruction}

CRITICAL RULES:
- ONLY recommend hero names that are CURRENTLY OPEN (from the open candidates listed below or open MLBB heroes — NEVER recommend any already-picked or banned hero!).
- Enemy hero lanes are UNKNOWN until the loading screen — treat enemy lanes ONLY as AI-predicted probabilities!
- Follow Patch 2.2.23 meta (Chastise Pauldron replaced Twilight Armor; Dominance Ice is Hybrid DEF + Anti-Heal; revamped Alice has no mana; revamped Popol mounts Kupa; Hirara/Marcel/Obsidia/Sora/Zetian/Kalea are active).
- Be 100% biased toward helping YOUR TEAM (${userSide.toUpperCase()} side) win!

LOBBY CONTEXT:
- Sequence: ${sequenceMode === 'tournament' ? 'MPL Tournament Lobby (2-Phase Draft)' : 'Custom Lobby (All Bans Upfront -> Snake Picks)'} · ${banMode}-Ban · Bracket: ${bracket}
- Active Turn: ${turnLabel} (${turnOwner === 'you' ? 'YOUR TURN' : turnOwner === 'enemy' ? 'ENEMY TURN' : 'DRAFT COMPLETE'})
- Target 5-Comp: ${pf ? COMP5_PRETTY_LABEL[pf.activeTargetComp] : 'Auto'}
- YOUR LOCKED PICKS (${userSide.toUpperCase()}): ${yourLockedHeroes.map((x) => `${x.lane}: ${x.hero.name}`).join(', ') || 'None yet'}
- YOUR BANS: ${yourBans.map((id) => heroMap.get(id)?.name ?? id).join(', ') || 'None'}
- ENEMY LOCKED PICKS (AI-predicted lanes): ${enemyLockedHeroes.map((x) => `${x.hero.name} (AI:${x.lane})`).join(', ') || 'None yet'}
- ENEMY UNFILLED OPEN LANES (for Phase-2 Pinch): ${enemyOpenLanesToPinch.join(', ') || 'All 5 filled'}
- ENEMY BANS: ${enemyBans.map((id) => heroMap.get(id)?.name ?? id).join(', ') || 'None'}
- YOUR 5-PLAYER TEAM ROSTER: ${rosterSummary}
- MATHEMATICAL ENGINE LANE TIMING:
${openCandidatesByLane || 'All 5 lanes locked'}
- TOP VERIFIED OPEN CANDIDATES FOR THIS TURN:
${activeTurnCandidates || 'Standard meta pool'}

Return ONLY valid JSON matching this exact schema (no markdown fences):
{
  ${
    turnType === 'ban'
      ? `"banStrategy": {
    "phaseLabel": "${isPhase2Ban ? 'Phase-2 Pinch & Counter Ban' : userSide === 'blue' ? 'Phase-1 Blue Ban Discipline' : 'Phase-1 Red Counter-Ban'}",
    "focusTag": "Meta Priority|Protect Our Comp|Pinch Open Role|Leave Open Bait|Deny Enemy Combo",
    "headline": "1 crisp tactical sentence focused strictly on THIS exact ban turn.",
    "leaveOpenOrTradeTip": "1 crisp sentence on Blue FP leave-open bait, Red 2-for-1 trade, or Phase-2 role pinching.",
    "protectOurPlanNote": "1 crisp sentence on which threat ruins our locked heroes or target 5-comp.",
    "enemyBanPrediction": "1 crisp sentence predicting the enemy's most likely ban or hero they hope stays open."
  },
  `
      : ''
  }"myDraftPrediction": {
    "predictedComp": "poke|engage|split|catch|protect",
    "confidencePct": 78,
    "winOutlook": "1 sharp sentence predicting how YOUR draft wins and its current win outlook.",
    "draftVulnerability": "1 concrete vulnerability or counter-risk in YOUR draft to fix right now.",
    "predictedRemainingPicks": [
      { "lane": "EXP|Jungle|Mid|Gold|Roam", "heroName": "Exact OPEN MLBB Hero Name", "why": "Short 8-14 word reason why this hero completes YOUR 5v5 comp." }
    ]
  },
  "enemyDraftPrediction": {
    "predictedComp": "poke|engage|split|catch|protect",
    "confidencePct": 72,
    "predictedNextMove": "1 sharp sentence predicting the enemy's most likely next ${turnType === 'ban' ? 'ban or FP target' : 'pick'} & how to punish it."
  },
  "recommendedLaneNow": {
    "lane": "EXP|Jungle|Mid|Gold|Roam",
    "timingTag": "Counter Now|Blind Safe|Flex Disguise|Anti-Pinch",
    "reason": "1 sharp sentence explaining WHY picking this lane right now wins the draft sequence."
  },
  "topActionRecommendations": [
    {
      "heroName": "Exact OPEN MLBB Hero Name",
      "lane": "${turnType === 'ban' ? 'BAN' : 'EXP|Jungle|Mid|Gold|Roam'}",
      "roleTag": "${turnType === 'ban' ? '2-3 word ban badge (e.g. Must-Ban S+, Phase-2 Pinch, Counter-Ban, Deny Combo)' : '2-3 word pick badge (e.g. Hard Counter, Blind Flex, Comp Anchor)'}",
      "whyNow": "1 sharp sentence explaining why ${turnType === 'ban' ? 'banning this hero right now wins the ban phase' : 'picking this hero right now combines synergy, enemy skill counter, and 5-comp fit'}.",
      "spellOrCounterTip": "${turnType === 'ban' ? 'Short ban impact note (e.g. Denies enemy Gold pinch or protects Blue FP).' : 'Short tactical note (e.g. Flicker vs Suppress, Purify vs CC, or lane win tip).'}"
    }
  ]
}`;

  try {
    const res = await invokeCoachBackendOrDirect({
      prompt,
      model: config.model,
      customApiKey: config.apiKey,
    });
    if (!res.ok) throw new Error(res.error);

    const parsed = JSON.parse(stripJsonFence(res.text)) as Partial<{
      banStrategy: {
        phaseLabel?: string;
        focusTag?: string;
        headline?: string;
        leaveOpenOrTradeTip?: string;
        protectOurPlanNote?: string;
        enemyBanPrediction?: string;
      };
      myDraftPrediction: {
        predictedComp?: string;
        confidencePct?: number;
        winOutlook?: string;
        draftVulnerability?: string;
        predictedRemainingPicks?: { lane?: string; heroName?: string; why?: string }[];
      };
      enemyDraftPrediction: {
        predictedComp?: string;
        confidencePct?: number;
        predictedNextMove?: string;
      };
      recommendedLaneNow: {
        lane?: string;
        timingTag?: string;
        reason?: string;
      };
      topActionRecommendations: {
        heroName?: string;
        lane?: string;
        roleTag?: string;
        whyNow?: string;
        spellOrCounterTip?: string;
      }[];
    }>;

    // Validate & ground every single hero returned by Gemini so zero taken/hallucinated heroes ever slip through!
    const rawMyComp = parsed.myDraftPrediction?.predictedComp as CompArchetype5Id | undefined;
    const myComp: CompArchetype5Id = rawMyComp && VALID_COMP5_SET.has(rawMyComp) ? rawMyComp : myCompId;
    const rawEnemyComp = parsed.enemyDraftPrediction?.predictedComp as CompArchetype5Id | undefined;
    const enemyComp: CompArchetype5Id =
      rawEnemyComp && VALID_COMP5_SET.has(rawEnemyComp) ? rawEnemyComp : enemyCompId;

    const openLanesSet = new Set(openLanePlans.map((l) => l.lane));
    const verifiedCompletions: AiLiveDraftCompletion[] = [];
    const seenCompletionHeroIds = new Set<string>();
    for (const item of parsed.myDraftPrediction?.predictedRemainingPicks ?? []) {
      const lane = item.lane as Lane;
      if (!VALID_LANES_SET.has(lane) || (openLanesSet.size > 0 && !openLanesSet.has(lane))) continue;
      if (verifiedCompletions.some((c) => c.lane === lane)) continue;
      const hero = resolveOpenHeroByName(item.heroName, heroes, takenIds);
      if (hero && !seenCompletionHeroIds.has(hero.id)) {
        seenCompletionHeroIds.add(hero.id);
        verifiedCompletions.push({
          lane,
          heroId: hero.id,
          heroName: hero.name,
          why: String(item.why || `Completes ${COMP5_PRETTY_LABEL[myComp]} cleanly`),
        });
      }
    }
    // Backfill any open lane Gemini omitted using deterministic fallback completions
    for (const fb of fallbackCompletions) {
      if (!verifiedCompletions.some((c) => c.lane === fb.lane)) {
        verifiedCompletions.push(fb);
      }
    }

    const rawRecLane = parsed.recommendedLaneNow?.lane as Lane | undefined;
    const validRecLane: Lane =
      rawRecLane && VALID_LANES_SET.has(rawRecLane) && (openLanesSet.size === 0 || openLanesSet.has(rawRecLane))
        ? rawRecLane
        : recLane;
    const rawTag = parsed.recommendedLaneNow?.timingTag;
    const validTag: AiLiveDraftPrediction['recommendedLaneNow']['timingTag'] =
      rawTag === 'Counter Now' || rawTag === 'Blind Safe' || rawTag === 'Flex Disguise' || rawTag === 'Anti-Pinch'
        ? rawTag
        : recTimingTag;

    const verifiedActions: AiLiveDraftActionPick[] = [];
    const seenActionIds = new Set<string>();
    for (const act of parsed.topActionRecommendations ?? []) {
      const hero = resolveOpenHeroByName(act.heroName, heroes, takenIds);
      if (!hero || seenActionIds.has(hero.id)) continue;
      seenActionIds.add(hero.id);
      const laneVal: Lane | 'BAN' =
        turnType === 'ban'
          ? 'BAN'
          : VALID_LANES_SET.has(act.lane as Lane)
            ? (act.lane as Lane)
            : validRecLane;
      verifiedActions.push({
        heroId: hero.id,
        heroName: hero.name,
        lane: laneVal,
        roleTag: String(act.roleTag || (turnType === 'ban' ? 'Priority Ban' : 'AI Top Pick')),
        whyNow: String(act.whyNow || 'High-precision Patch 2.2.23 turn recommendation.'),
        spellOrCounterTip: String(act.spellOrCounterTip || 'Adapt spell/items to enemy CC & burst.'),
      });
      if (verifiedActions.length >= 5) break;
    }
    // Backfill up to 5 strictly verified open picks/bans if needed
    for (const fbAct of fallbackActions) {
      if (verifiedActions.length >= 5) break;
      if (fbAct.heroId && seenActionIds.has(fbAct.heroId)) continue;
      verifiedActions.push(fbAct);
    }

    const rawFocusTag = parsed.banStrategy?.focusTag;
    const validFocusTag: AiLiveBanStrategy['focusTag'] =
      rawFocusTag === 'Meta Priority' ||
      rawFocusTag === 'Protect Our Comp' ||
      rawFocusTag === 'Pinch Open Role' ||
      rawFocusTag === 'Leave Open Bait' ||
      rawFocusTag === 'Deny Enemy Combo'
        ? rawFocusTag
        : fallbackBanStrategy?.focusTag ?? 'Meta Priority';

    const verifiedBanStrategy: AiLiveBanStrategy | undefined =
      turnType === 'ban' && fallbackBanStrategy
        ? {
            phaseLabel: parsed.banStrategy?.phaseLabel || fallbackBanStrategy.phaseLabel,
            focusTag: validFocusTag,
            headline: parsed.banStrategy?.headline || fallbackBanStrategy.headline,
            leaveOpenOrTradeTip:
              parsed.banStrategy?.leaveOpenOrTradeTip || fallbackBanStrategy.leaveOpenOrTradeTip,
            protectOurPlanNote:
              parsed.banStrategy?.protectOurPlanNote || fallbackBanStrategy.protectOurPlanNote,
            enemyBanPrediction:
              parsed.banStrategy?.enemyBanPrediction || fallbackBanStrategy.enemyBanPrediction,
            enemyOpenLanesToPinch: fallbackBanStrategy.enemyOpenLanesToPinch,
          }
        : undefined;

    return {
      data: {
        source: 'gemini',
        modelUsed: res.modelUsed,
        generatedAt: new Date().toISOString(),
        turnType,
        turnOwner,
        turnLabel,
        userSide,
        banStrategy: verifiedBanStrategy,
        myDraftPrediction: {
          predictedComp: myComp,
          predictedCompLabel: COMP5_PRETTY_LABEL[myComp],
          confidencePct: Math.min(98, Math.max(40, Math.round(Number(parsed.myDraftPrediction?.confidencePct) || myCompConfidence))),
          winOutlook: parsed.myDraftPrediction?.winOutlook || fallback.myDraftPrediction.winOutlook,
          draftVulnerability:
            parsed.myDraftPrediction?.draftVulnerability || fallback.myDraftPrediction.draftVulnerability,
          predictedRemainingPicks: verifiedCompletions.slice(0, 5),
        },
        enemyDraftPrediction: {
          predictedComp: enemyComp,
          predictedCompLabel: COMP5_PRETTY_LABEL[enemyComp],
          confidencePct: Math.min(98, Math.max(20, Math.round(Number(parsed.enemyDraftPrediction?.confidencePct) || enemyCompConfidence))),
          predictedNextMove:
            parsed.enemyDraftPrediction?.predictedNextMove || fallback.enemyDraftPrediction.predictedNextMove,
        },
        recommendedLaneNow: {
          lane: validRecLane,
          timingTag: validTag,
          reason: parsed.recommendedLaneNow?.reason || fallback.recommendedLaneNow.reason,
        },
        topActionRecommendations: verifiedActions.slice(0, 5),
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini unavailable';
    return {
      data: fallback,
      notice: `AI unavailable (${msg}) — showing Built-In MPL Draft Predictor.`,
    };
  }
}
