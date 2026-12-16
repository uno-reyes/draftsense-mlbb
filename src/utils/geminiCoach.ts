import type {
  ActiveTarget,
  AiBuildPrecisionAdvice,
  AiBuildScenarioFocus,
  AiDraftTurnOwner,
  AiDraftWinTrajectory,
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
  SeriesGameAdaptation,
  SmartBanRecommendation,
  SoloQRecommendation,
  TacticalReportData,
  TeamSide,
  TournamentTeamRoster,
} from '../types/draft';
import { generateBuiltInDeepCoach } from './tacticalEngine';
import { calculateDraftAnalysis } from './draftCalculator';
import { getHeroCombatProfile } from './combatMechanics';
import { getHeroLaneCompatibility } from './laneCompatibility';
import { estimateHeroMovementProfile } from './movementSpeed';
import { buildHeroPlan } from './buildEngine';
import { inferEnemyBanTells } from './predictionEngine';
import { SEASON42_MAP_OPTIONS } from './mapDraftEngine';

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

function sanitizeAiNoticeReason(raw: string): string {
  if (/billing|enable\?project=|console\.developers\.google\.com/i.test(raw)) {
    return 'API key billing/quota limit — using Built-In Precision Engine';
  }
  if (/quota|429|RESOURCE_EXHAUSTED|rate limit|busy/i.test(raw)) {
    return 'Free Gemini rate limit reached — using Built-In Precision Engine';
  }
  if (/API_KEY_INVALID|invalid api key|401|403/i.test(raw)) {
    return 'Check Gemini API key in AI Settings';
  }
  const cleaned = raw.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
  return cleaned.length > 90 ? `${cleaned.slice(0, 87)}...` : cleaned || 'Gemini temporarily unavailable';
}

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

interface InlineImagePayload {
  mimeType: string;
  data: string;
}

async function callGeminiDirect(params: {
  apiKey: string;
  model: string;
  prompt: string;
  images?: InlineImagePayload[];
  temperature: number;
}): Promise<{ ok: true; text: string; modelUsed: string; latencyMs: number } | { ok: false; error: string }> {
  const startedAt = performance.now();
  const candidates = Array.from(new Set([normalizeModel(params.model), ...CLIENT_FALLBACK_MODELS]));
  let lastError = 'Gemini API request failed.';
  const cleanKey = params.apiKey.trim();
  const isVertexKey = cleanKey.startsWith('AQ.');

  const parts: Array<{ text: string } | { inlineData: InlineImagePayload }> = [
    { text: params.prompt },
    ...(params.images ?? []).map((img) => ({ inlineData: img })),
  ];

  for (const candidateModel of candidates) {
    try {
      const endpoint = isVertexKey
        ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(
            candidateModel
          )}:generateContent?key=${encodeURIComponent(cleanKey)}`
        : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            candidateModel
          )}:generateContent?key=${encodeURIComponent(cleanKey)}`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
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
  images?: InlineImagePayload[];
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
      images: params.images,
      temperature: params.testOnly ? 0 : 0.4,
    });
    if (direct.ok) {
      return { ...direct, usedServerKey: false };
    }
    // When explicitly testing a custom key in settings, surface its exact error.
    // Otherwise, fall through to the working server-side /api/coach key so AI stays live!
    if (params.testOnly) {
      return { ok: false, error: direct.error };
    }
  }

  // 2. Otherwise call the Vercel Serverless Function (/api/coach) backed by encrypted GEMINI_API_KEY!
  try {
    const res = await fetch('/api/coach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: params.prompt,
        model: safeModel,
        images: params.images && params.images.length > 0 ? params.images : undefined,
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
  globalBannedIds?: Set<string>;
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
      .map((s) => {
        if (!s.heroId) return `${s.lane}: Empty`;
        const h = heroMap.get(s.heroId);
        if (!h) return `${s.lane}: ${s.heroId}`;
        const mpl = h.proTournament
          ? ` [MPL ${Math.round(h.proTournament.contestRate)}% P/B, ${h.proTournament.winRate.toFixed(0)}% WR]`
          : '';
        return `${s.lane}: ${h.name}${mpl}`;
      })
      .join(', ');

  const formatBans = (bans: (string | null)[]) =>
    bans
      .filter((id): id is string => Boolean(id))
      .map((id) => heroMap.get(id)?.name ?? id)
      .join(', ') || 'None';

  const cb = analysis.combatBreakdown;
  const scenariosLine = cb
    ? cb.scenarios.map((sc) => `${sc.shortLabel} ${sc.blueWinPct}/${sc.redWinPct}`).join(' | ')
    : 'N/A';
  const combosLine = cb
    ? `Blue Combos: ${cb.blueCombos.map((c) => `${c.name}(${c.synergyStrength})`).join(', ') || 'None'} | Red Combos: ${cb.redCombos.map((c) => `${c.name}(${c.synergyStrength})`).join(', ') || 'None'}`
    : 'N/A';
  const mobRangeLine = cb
    ? `Mobility/Rotation: Blue ${cb.blueAvgEffectiveMs} MS vs Red ${cb.redAvgEffectiveMs} MS (${cb.speedVerdict}) | Range: Blue ${cb.blueAvgPokeUnits}u Poke/${cb.blueAvgEngageUnits}u Engage vs Red ${cb.redAvgPokeUnits}u/${cb.redAvgEngageUnits}u`
    : 'N/A';

  const prompt = `You are a championship MPL / M-Series Mobile Legends: Bang Bang (MLBB) Head Coach and Draft Analyst (Season 42 · Patch 2.2.23 · Backed by Live 698-Game MPL ID/PH/MY/KH Pro Tournament Telemetry).
Analyze this exact MLBB draft — explicitly weighing MPL tournament priority, teamfight combos/setups, all 5 combat scenarios, battle spell rules (Suppress vs Flicker, Heavy CC vs Purify, Anti-Heal), mobility/rotation tempo, and lane compatibility — and return ONLY valid JSON matching the schema below.

RANK BRACKET: ${bracket}
BLUE TEAM (${report.blueArchetype.name}) — Win Prob: ${analysis.blueWinProb}%
  Picks: ${formatLineup(blueSlots)}
  Bans: ${formatBans(blueBans)}
  Pillars (0-100): Frontline=${analysis.bluePillars.frontlineSustain}, HardCC=${analysis.bluePillars.hardCC}, DPSBalance=${analysis.bluePillars.dpsBalance}, DamageSplit=${analysis.bluePillars.damageSplit}, Tempo=${analysis.bluePillars.tempoScaling}, Mobility=${analysis.bluePillars.mobilityMacro}, WaveClear=${analysis.bluePillars.waveClearFarm}

RED TEAM (${report.redArchetype.name}) — Win Prob: ${analysis.redWinProb}%
  Picks: ${formatLineup(redSlots)}
  Bans: ${formatBans(redBans)}
  Pillars (0-100): Frontline=${analysis.redPillars.frontlineSustain}, HardCC=${analysis.redPillars.hardCC}, DPSBalance=${analysis.redPillars.dpsBalance}, DamageSplit=${analysis.redPillars.damageSplit}, Tempo=${analysis.redPillars.tempoScaling}, Mobility=${analysis.redPillars.mobilityMacro}, WaveClear=${analysis.redPillars.waveClearFarm}

5 COMBAT SCENARIOS (Blue/Red Win %): ${scenariosLine}
TEAM COMBOS & SETUPS: ${combosLine}
MOBILITY, ROTATION & RANGE: ${mobRangeLine}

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
  const suppressors = enemyHeroes.filter((h) => ['franco', 'barats'].includes(h.id));
  const heavyCc = enemyHeroes.filter((h) => h.attributes.cc >= 82 && !['franco', 'barats'].includes(h.id));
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

  const heroCombat = getHeroCombatProfile(plan.hero, { battleSpell: plan.battleSpell });
  const ps = plan.hero.powerSpikes;
  const peakWindow =
    ps.early >= ps.mid && ps.early >= ps.late
      ? `Early-game tempo (${ps.early}/100) — spike immediately on Core #1 for 2:00 Turtle`
      : ps.mid >= ps.late
        ? `Mid-game powerspike (${ps.mid}/100) — dominate 6–12 min 2-item skirmishes & 1st Lord`
        : `Late-game hyper-scaling (${ps.late}/100) — protect farm to 3-item spike for Evolved Lord`;
  const rushHint =
    plan.earlyComponentRushes && plan.earlyComponentRushes.length > 0
      ? `Rush ${plan.earlyComponentRushes[0].itemName} (${plan.earlyComponentRushes[0].costGold}g, ${plan.earlyComponentRushes[0].buyMinute}) → ${plan.items.slice(0, 3).map((i) => i.name).join(' → ')}.`
      : `Buy ${plan.items.slice(0, 3).map((i) => i.name).join(' → ')} first, then adapt slots 4–6 to enemy burst/sustain.`;

  return {
    source: 'builtin',
    modelUsed: 'Built-In Precision Build Engine',
    generatedAt: new Date().toISOString(),
    heroId: plan.hero.id,
    heroName: plan.hero.name,
    lane: plan.lane,
    scenarioFocus,
    recommendedArchetype: plan.buildArchetypeLabel ?? plan.buildArchetype ?? 'Balanced Core',
    scalingAndPowerSpikeNote: `${peakWindow}. Kit (${plan.hero.damageType}): ${heroCombat.signatureCombo}.`,
    buyOrderNote: rushHint,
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

  const targetCombat = getHeroCombatProfile(plan.hero, { battleSpell: plan.battleSpell });
  const targetMob = estimateHeroMovementProfile({
    hero: plan.hero,
    lane: plan.lane,
    level: 8,
    itemsCompleted: 2,
    timeSec: 360,
    pos: { x: 500, y: 500 },
    mapVariant: 'healing_turtle',
  });
  const targetCompat = getHeroLaneCompatibility(plan.hero, plan.lane, bracket);
  const tc = plan.hero.timeCurve;
  const timeCurveText = tc
    ? `6m:${tc.m6.toFixed(1)}% / 10m:${tc.m10.toFixed(1)}% / 14m:${tc.m14.toFixed(1)}% / 18m:${tc.m18.toFixed(1)}%`
    : 'Standard curve';
  const a = plan.hero.attributes;
  const ps = plan.hero.powerSpikes;

  const otherAllies = allyHeroes.filter((h) => h.id !== plan.hero.id);
  const allyFrontliners = otherAllies.filter((h) => h.attributes.frontline >= 80 || h.roles.includes('Tank'));
  const allyPhysCount = allyHeroes.filter((h) => h.damageType === 'Physical').length;
  const allyMagicCount = allyHeroes.filter((h) => h.damageType === 'Magic' || h.damageType === 'Hybrid').length;

  const fmtAllies = (list: Hero[]) =>
    list
      .map((h) => {
        const cp = getHeroCombatProfile(h);
        return `${h.name} (${h.roles.join('/')}, ${h.damageType}, Frontline ${h.attributes.frontline}, Tags: ${h.tags.slice(0, 3).join(', ')}, Combo: ${cp.signatureCombo})`;
      })
      .join('\n  ') || 'None locked yet';

  const fmtEnemies = (list: Hero[]) =>
    list
      .map((h) => {
        const cp = getHeroCombatProfile(h);
        const gmsDelta = plan.hero.empiricalCounters?.[h.id];
        const gmsStr = typeof gmsDelta === 'number' ? `, GMS vs Target ${gmsDelta > 0 ? '+' : ''}${gmsDelta.toFixed(1)}%` : '';
        return `${h.name} (${h.roles.join('/')}, ${h.damageType}, CC: ${cp.ccType} ${cp.ccDurationSec}s, Burst ${h.attributes.burst}/DPS ${h.attributes.sustainedDps}/Sustain ${h.attributes.sustain}${gmsStr}, CounterItems: ${h.counterItems.slice(0, 3).join('/')}, Skill: ${cp.signatureCombo})`;
      })
      .join('\n  ') || 'None locked yet';

  const earlyRushStr =
    plan.earlyComponentRushes && plan.earlyComponentRushes.length > 0
      ? plan.earlyComponentRushes.map((r) => `${r.itemName} (${r.costGold}g @ ${r.buyMinute} -> ${r.buildsInto}: ${r.reason})`).join('; ')
      : 'Standard Boots -> Core #1';

  const prompt = `You are a world-champion MPL / M-Series MLBB Itemization, Emblem & Battle Spell Specialist (Season 42 · Patch 2.2.23 · Backed by Live 698-Game MPL Tournament Telemetry).
Analyze EVERY detail of this hero's skill mechanics, stat scaling, power-spike timeline, active build archetype (Full Tank / Semi-Tank / Full Damage / Support), all 5 teammates, all 5 enemies' skills & counter-items, and the match scenario — then optimize the EXACT Battle Spell, Custom 3-Tier Emblem, Buy Order, and 6-Item Build.

STRICT PATCH 2.2.23 ITEM & EMBLEM RULES:
- REMOVED ITEMS (NEVER RECOMMEND): Twilight Armor (replaced by Chastise Pauldron!), Necklace of Durance (merged into Glowing Wand), Bloodlust Axe (merged into War Axe), Scarlet Phantom, Calamity Reaper, Shadow Twinblades, Winter Truncheon (now Winter Crown).
- CURRENT PATCH 2.2.23 KEY ITEMS:
  * Chastise Pauldron (+900 HP, +40 Phys DEF): cuts attacker's Attack Speed & cap to 80% + 20% Max HP Redemption heal <30% HP (#1 anti-Trinity/ASpd MM item!).
  * Dominance Ice (reworked): Hybrid DEF (Phys+Magic) + Lifebane Anti-Heal (-50% heal/shield) + Fortress Shield (no longer slows ASpd).
  * Rose Gold Meteor (revamped): +30 Phys ATK, +20% ASpd, +10% Lifesteal + Dragon Scale (converts extra Phys ATK into up to +50 Hybrid DEF, full on Fighters / halved on non-Fighters) + Lifeline shield + 50% MS.
  * Thunder Belt (infinite Hybrid DEF stacks + True DMG slow), Guardian Helmet (massive HP scaling for Masha 3-HP-bar / Marcel Hybrid DEF / Belerick), Glowing Wand (Burn + Anti-Heal), Wishing Lantern (%HP Magic shred), Malefic Gun (Basic Attack range + % Phys PEN), Sky Piercer (snowball execute), Winter Crown (Adaptive ATK + Frozen stasis), Queen's Wings (Adaptive ATK + Spell Vamp + 30% DMG red), War Axe (Fighter Spell Vamp + True DMG), Flask of the Oasis (healer clutch shield).
  * Roam Blessings: Conceal & Dire Hit require dealing active hero damage for bonus gold; Favor & Encourage keep support income.
- VALID PATCH 2.2.23 EMBLEMS & 3-TIER TALENTS ONLY:
  * Emblems: Tank, Assassin, Mage, Fighter, Support, Marksman, Common
  * Tier 1: Thrill (+16 Adaptive ATK), Swift (+10% ASpd), Vitality (+225 HP), Rupture (+5 Adaptive PEN), Inspire (+5% CDR), Firmness (+6 Hybrid DEF), Agility (+4% MS), Fatal (+5% Crit, +10% Crit DMG)
  * Tier 2: Wilderness Blessing (+10% River/Jungle MS), Seasoned Hunter (+15% Lord/Turtle/Jungle DMG), Tenacity (+15 Hybrid DEF <50% HP), Master Assassin (+7% 1v1 DMG), Bargain Hunter (-5% Item Cost), Festival of Blood (+Spell Vamp), Pull Yourself Together (-15% Spell & Active Item CD), Weapon Master (+5% Bonus ATK/Magic Power)
  * Tier 3 Core: Impure Rage, Quantum Charge, Concussive Blast, Killing Spree, Lethal Ignition, Brave Smite, Focusing Mark, Weakness Finder, War Cry (+8% All DMG after 3 hits), Temporal Reign (1.5x Skill CD speed after Ult)
- PATCH 2.2.23 HERO MECHANIC TRUTHS:
  * Purify CANNOT cleanse true Suppress (ONLY Franco & Barats!).
  * Revamped Kaja (2.1.95) flies over walls (S2 Soaring Wings) & casts AoE Divine Binding lasso (Purify/Winter Crown CAN counter!).
  * Revamped Masha (2.2.16) has 3 HP bars & Wound-Break Feral state — goes Full Tank (Guardian Helmet + Thunder Belt) in Roam, Semi-Tank if team lacks frontline/vs burst, or Full Damage if ally tank covers frontline!
  * Revamped Rafaela has global Divine Resurrection ally revive; Revamped Grock has all-skill CC immunity + pull-wall S2; Revamped Eudora has AoE Superconductor bounce-stun + 40% MS chain; Revamped Aulus has 4-stack %HP slam + S2 recast dash + Cleaving Axe Ult; Revamped Freya has 6 Sacred Orbs sustained ASpd; Revamped Alice has NO Mana (HP/sustain scaling!); Revamped Kimmy converts ASpd 1:1 to Magic Power; Revamped Popol mounts Kupa; Revamped Granger uses infinite Demonic Energy; Hirara drag-combines S1+S2; Marcel converts HP to Hybrid DEF; Obsidia Ult tethers dashes!

TARGET HERO FULL DOSSIER:
- Hero: ${plan.hero.name} (${plan.lane} Lane, ${plan.hero.roles.join('/')}, ${plan.hero.damageType} Damage)
- Active Build Archetype: ${plan.buildArchetypeLabel ?? plan.buildArchetype ?? 'Standard'} — ${plan.buildArchetypeReason ?? 'Adapt Full Tank / Semi-Tank / Full Damage to lane, team frontline & enemy comp.'}
- Skill Kit & Combo: ${targetCombat.signatureCombo} | Roles: ${targetCombat.comboRoles.join(', ')} | CC: ${targetCombat.ccType} (${targetCombat.ccDurationSec}s) | Poke ${targetCombat.pokeRangeUnits}u / Engage ${targetCombat.engageRangeUnits}u
- Attributes (0-100): Burst=${a.burst}, DPS=${a.sustainedDps}, CC=${a.cc}, Frontline=${a.frontline}, Mobility=${a.mobility}, Sustain=${a.sustain}, Objective=${a.objective}
- Scaling & Power Spikes: Early=${ps.early} / Mid=${ps.mid} / Late=${ps.late} | Live GMS Win Curve: ${timeCurveText}
- Mobility & Lane Fit: ${targetMob.effectiveMs} MS (${targetMob.kitNote}) | Lane Compat: ${targetCompat.compatibilityPct}% (${targetCompat.tierLabel}) | ${formatHeroMplBrief(plan.hero, plan.lane)}
- Match Scenario Focus: ${SCENARIO_FOCUS_LABEL[scenarioFocus]} | Bracket: ${bracket}
- Team Context: ${allyFrontliners.length} other Ally Frontliners | Ally Damage Split: ${allyPhysCount} Phys / ${allyMagicCount} Magic
- ALL 5 TEAMMATES:
  ${fmtAllies(allyHeroes)}
- ALL 5 ENEMIES (WITH SKILLS, CC & COUNTER ITEMS):
  ${fmtEnemies(enemyHeroes)}
- BASELINE DETERMINISTIC PLAN:
  * Spell: ${plan.battleSpell} (${plan.battleSpellReason})${plan.roamBlessing ? ` | Roam Blessing: ${plan.roamBlessing.name}` : ''}${plan.retributionBlessing ? ` | Retribution: ${plan.retributionBlessing.name}` : ''}
  * Emblem: ${plan.emblem}
  * Scaling / Tempo: ${plan.scalingTempoTag ?? 'Balanced'}${plan.cdrSummary ? ` | CDR: ${plan.cdrSummary.totalCdrPct}/${plan.cdrSummary.capPct}% (${plan.cdrSummary.note})` : ''}
  * Direct 1v1 Lane Matchup: ${plan.directLaneMatchup ? `vs ${plan.directLaneMatchup.enemyHeroName} (${plan.directLaneMatchup.pressureLevel}) — ${plan.directLaneMatchup.laneTip}` : 'Open / unrevealed lane opponent'}
  * River Rotation Tempo: ${plan.rotationTempo ? `${plan.rotationTempo.deltaMs >= 0 ? '+' : ''}${plan.rotationTempo.deltaMs} MS (${plan.rotationTempo.status}) — ${plan.rotationTempo.recommendation}` : 'N/A'}
  * Early Component Rush: ${earlyRushStr}
  * Items: ${plan.items.map((i) => i.name).join(' → ')}
  * Pro Tech / Pocket Variant: ${plan.proTechTip ? `${plan.proTechTip.title} — ${plan.proTechTip.detail}` : 'Standard meta core'}${plan.damageMixAdaptation ? ` | Damage-Mix: ${plan.damageMixAdaptation.note}` : ''}
  * Contingency Swap: ${plan.situationalSwap ? `If ${plan.situationalSwap.ifThreat}: ${plan.situationalSwap.swapOut} → ${plan.situationalSwap.swapIn}` : 'N/A'}
  * 18m+ Late Swap Chain: ${plan.lateGameSwapChain?.join(' → ') ?? 'Immortality → Winter Crown'}

Return ONLY valid JSON matching this exact schema (no markdown fences):
{
  "recommendedArchetype": "Exact build style label (e.g. Full Tank Roam / Semi-Tank Bruiser / Full Damage Carry / Support Utility)",
  "scalingAndPowerSpikeNote": "1-2 sharp sentences explaining this hero's exact skill scaling (HP/ATK/Magic/ASpd/True DMG) and exact item/minute power-spike window.",
  "buyOrderNote": "1 crisp sentence stating exact early component rush (e.g. Steel Legplates / Silence Robe / Dreadnaught Armor / Magic Blade) + Core 1-2-3 order.",
  "battleSpell": "Exact MLBB Battle Spell",
  "battleSpellReason": "1-2 sharp sentences citing specific enemy skills/CC type AND ally peel/cleanse.",
  "altSpellScenario": "When to swap to an alternative spell in loading screen.",
  "emblemName": "Exact MLBB Emblem (Tank/Assassin/Mage/Fighter/Support/Marksman/Common Emblem)",
  "emblemTalents": ["Exact Tier 1 Talent", "Exact Tier 2 Talent", "Exact Tier 3 Core Talent"],
  "emblemReason": "Why this exact Emblem + 3 talents beat this enemy lane, match hero scaling, and fit team comp.",
  "items": [
    { "name": "Item 1 (Boots)", "role": "boots|core|counter|defense", "why": "Specific reason tying hero scaling + enemy/ally matchup" },
    { "name": "Item 2", "role": "core|counter|defense", "why": "..." },
    { "name": "Item 3", "role": "core|counter|defense", "why": "..." },
    { "name": "Item 4", "role": "core|counter|defense", "why": "..." },
    { "name": "Item 5", "role": "core|counter|defense", "why": "..." },
    { "name": "Item 6", "role": "core|counter|defense", "why": "..." }
  ],
  "teammateComboNote": "How your build/spell/emblem specifically adapts to your drafted teammates (frontline, anti-heal, Diggie/healer, combos).",
  "enemySkillWatchlist": ["Specific enemy skill/combo #1 to counter/respect", "Specific enemy skill/combo #2", "Specific enemy skill/combo #3"],
  "scenarioSwaps": {
    "ifAhead": "Exact item swap when snowballing early.",
    "ifBehind": "Exact defensive sub-item/pivot when behind.",
    "lateGameSwap": "Exact 15+ min late-game swap (e.g. Immortality/Winter Crown/Wind of Nature/Rose Gold)."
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

    const fb = buildFallbackBuildPrecision({ plan, allyHeroes, enemyHeroes, scenarioFocus });
    const talents = Array.isArray(parsed.emblemTalents) && parsed.emblemTalents.length >= 3
      ? ([String(parsed.emblemTalents[0]), String(parsed.emblemTalents[1]), String(parsed.emblemTalents[2])] as [string, string, string])
      : fb.emblemTalents;

    return {
      data: {
        source: 'gemini',
        modelUsed: res.modelUsed,
        generatedAt: new Date().toISOString(),
        heroId: plan.hero.id,
        heroName: plan.hero.name,
        lane: plan.lane,
        scenarioFocus,
        recommendedArchetype: parsed.recommendedArchetype ?? fb.recommendedArchetype,
        scalingAndPowerSpikeNote: parsed.scalingAndPowerSpikeNote ?? fb.scalingAndPowerSpikeNote,
        buyOrderNote: parsed.buyOrderNote ?? fb.buyOrderNote,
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
      notice: `Live AI paused (${sanitizeAiNoticeReason(message)}) — showing Built-In Precision Build Analysis.`,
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
          ? 'Consider Purify (unless enemy CC is true Suppress like Franco/Barats — then keep Flicker!).'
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

  const enemySkillBrief = enemyHeroes
    .map((e) => {
      const cp = getHeroCombatProfile(e);
      return `${e.name} (${cp.ccType}, ${cp.signatureCombo})`;
    })
    .join('; ');

  const soloCandidatesBrief = topRecs
    .slice(0, 5)
    .map((r) => {
      const mpl = r.hero.proTournament
        ? `, MPL ${Math.round(r.hero.proTournament.contestRate)}% P/B ${r.hero.proTournament.winRate.toFixed(0)}% WR`
        : `, Pro ${r.hero.stats.pro_meta.tier}-Tier`;
      const effLane: Lane = r.recommendedLane ?? (myLane !== 'ALL' ? myLane : r.hero.lanes[0] ?? 'Mid');
      const cp = getHeroCombatProfile(r.hero);
      const mob = estimateHeroMovementProfile({
        hero: r.hero,
        lane: effLane,
        level: 8,
        itemsCompleted: 2,
        timeSec: 360,
        pos: { x: 500, y: 500 },
        mapVariant: 'healing_turtle',
      });
      const plan = buildHeroPlan({
        hero: r.hero,
        side: mySide,
        lane: effLane,
        enemyHeroes,
        allyHeroes,
      });
      return `${r.hero.name} (${effLane}, ${r.verdict}, Score ${r.totalScore}, BlindSafe ${r.blindSafetyScore}%${mpl}, Spell: ${plan.battleSpell}, ${mob.effectiveMs} MS, Roles: ${cp.comboRoles.slice(0, 2).join('/')})`;
    })
    .join('; ');

  const prompt = `You are a 200-Star Mythical Immortal & MPL Pro Coach (Patch 2.2.23 · Backed by Live 698-Game MPL Tournament Telemetry).
Recommend the single sharpest hero pick for THIS exact Solo-Q lobby, factoring in MPL pro meta priority, ally combos/setups, enemy skill counters, battle spells (Suppress cannot be Purified!), mobility/rotation speed, and lane compatibility.

PLAYER SLOT: ${mySide.toUpperCase()} Side, Pick S${myPickOrder}/5, Role: ${myLane}, Bracket: ${bracket}
LOCKED TEAMMATES: ${allyHeroes.map((h) => h.name).join(', ') || 'None yet'}
LOCKED ENEMIES (lanes unknown until load): ${enemySkillBrief || 'None yet'}
BANS: ${bannedNames.join(', ') || 'None'}
TOP ENGINE CANDIDATES (WITH MPL + SPELL + MOBILITY): ${soloCandidatesBrief}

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
    return { data: fallback, notice: `Live AI paused (${sanitizeAiNoticeReason(msg)}) — showing Built-In Solo-Q Coach.` };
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
    return { data: fallback, notice: `Live AI paused (${sanitizeAiNoticeReason(msg)}) — showing Built-In Macro Shotcaller.` };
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

// Patch 2.2.23 true unpurifiable Suppress heroes (Revamped Kaja Ult is now AoE Divine Binding lasso!)
const SUPPRESS_HERO_IDS = new Set(['franco', 'barats']);
const HEAVY_SUSTAIN_HERO_IDS = new Set([
  'estes',
  'floryn',
  'angela',
  'rafaela',
  'alice',
  'yu_zhong',
  'uranus',
  'esmeralda',
  'ruby',
  'lukas',
  'hylos',
]);
const HYPER_DIVE_HERO_IDS = new Set([
  'fanny',
  'ling',
  'joy',
  'hirara',
  'nolan',
  'hayabusa',
  'lancelot',
  'benedetta',
  'suyou',
  'harith',
]);

function formatHeroMplBrief(hero: Hero, lane?: Lane): string {
  const pro = hero.proTournament;
  const pm = hero.stats.pro_meta;
  if (pro && pro.contestRate > 0) {
    const laneStat = lane ? pro.mplLanes?.[lane] : undefined;
    const laneText =
      laneStat && laneStat.picks >= 3
        ? `, Pro ${lane} ${laneStat.winRate.toFixed(0)}% WR (${laneStat.picks}g)`
        : '';
    return `MPL 698g: ${Math.round(pro.contestRate)}% P/B, ${pro.winRate.toFixed(0)}% WR (${pro.picks}P/${pro.bans}B${laneText})`;
  }
  return `Pro Meta ${pm.tier}-Tier (${pm.winRate.toFixed(1)}% WR, ${(pm.pickRate + pm.banRate).toFixed(0)}% P/B)`;
}

function buildSpellAndCounterAudit(enemyHeroes: Hero[], yourHeroes: Hero[]): string {
  const notes: string[] = [];
  const enemySuppress = enemyHeroes.filter((e) => SUPPRESS_HERO_IDS.has(e.id));
  if (enemySuppress.length > 0) {
    notes.push(
      `UNPURIFIABLE SUPPRESS (${enemySuppress.map((e) => e.name).join(', ')}): Purify FAILS — prioritize Flicker, untargetable kits, or frontline body-blockers`
    );
  }
  const heavyCcEnemies = enemyHeroes.filter((e) => {
    const cp = getHeroCombatProfile(e);
    return !SUPPRESS_HERO_IDS.has(e.id) && (cp.ccDurationSec >= 1.5 || e.attributes.cc >= 82);
  });
  if (heavyCcEnemies.length >= 2) {
    notes.push(
      `HEAVY AOE CC (${heavyCcEnemies.slice(0, 3).map((e) => e.name).join(', ')}): Purify, Diggie, or CC-immune kits (Lukas/Valir/Wanwan/Chou) swing 5v5 fights`
    );
  } else if (heavyCcEnemies.length === 1 && enemySuppress.length === 0) {
    notes.push(
      `Respect ${heavyCcEnemies[0].name} hard-CC setup — carry Flicker/Purify or counter-engage frontline`
    );
  }
  const sustainEnemies = enemyHeroes.filter((e) => HEAVY_SUSTAIN_HERO_IDS.has(e.id));
  if (sustainEnemies.length >= 1) {
    notes.push(
      `SUSTAIN/HEAL (${sustainEnemies.slice(0, 2).map((e) => e.name).join(', ')}): lock burst finishers + Anti-Heal (Dominance Ice / Glowing Wand / Sea Halberd)`
    );
  }
  const diveEnemies = enemyHeroes.filter((e) => HYPER_DIVE_HERO_IDS.has(e.id));
  if (diveEnemies.length >= 1) {
    notes.push(
      `HYPER-DIVE (${diveEnemies.slice(0, 2).map((e) => e.name).join(', ')}): prioritize anti-dash/lockdown (Khufra, Minsitthar, Phoveus, Obsidia, Kaja, Chou)`
    );
  }
  if (notes.length === 0) {
    const yourSetters = yourHeroes.filter((h) =>
      getHeroCombatProfile(h).comboRoles.includes('AoE-Setter')
    );
    return yourSetters.length > 0
      ? `Flicker-engage synergy with ${yourSetters[0].name} — pair AoE follow-up burst and keep Purify/Flicker ready for enemy counter-CC.`
      : 'Keep Flicker-engage or Purify flexibility open; verify enemy CC type (Suppress vs Stun) before locking immobile carries.';
  }
  return notes.slice(0, 2).join(' · ');
}

interface CandidateProDossier {
  hero: Hero;
  lane: Lane;
  simulatedWinPct: number;
  winDeltaPct: number;
  newCombos: string[];
  weakestScenarioLiftPct: number;
  recommendedSpell: string;
  spellReason: string;
  mplContestPct: number;
  mplWinRatePct: number;
  proBrief: string;
  laneCompatPct: number;
  isTournamentFlex: boolean;
  effectiveMs: number;
  mobilityNote: string;
  comboRoles: string[];
  signatureCombo: string;
  gmsCounterSum: number;
  gmsSynergySum: number;
  baseScore: number;
  roleTag: string;
  reason: string;
}

/**
 * OPTIONAL AI PRECISION ENGINE #4:
 * Live 5v5 Arena MPL Pro-Grade AI Draft Partner
 * Integrates: 698-Game MPL Tournament Telemetry (ID/PH/MY/KH), 1-Step Mathematical Win-Delta Lookahead,
 * All 5 Combat Scenarios, Team Combos/Setups, Battle Spells/Suppress Rules, Mobility/Rotation Tempo,
 * Lane/Comp Compatibility & Live Moonton GMS Counters — engineered to WIN the draft!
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
  globalBannedIds?: Set<string>;
  heroes: Hero[];
  bracket: RankBracket;
  analysis: DraftAnalysisResult;
  recommendations: PickRecommendation[];
  smartBans: SmartBanRecommendation[];
  teamRoster?: TournamentTeamRoster | null;
  seriesAdaptations?: SeriesGameAdaptation[];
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
    globalBannedIds,
    heroes,
    bracket,
    analysis,
    recommendations,
    smartBans,
    teamRoster,
    seriesAdaptations = [],
  } = params;

  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const activeBanCount = banMode / 2;
  const takenIds = new Set<string>(globalBannedIds ?? []);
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
  // Decode Enemy Ban-Tell Intelligence (what enemy bans reveal about their planned picks/combos!)
  const banTellIntel = inferEnemyBanTells({
    enemyBanIds: enemyBans,
    takenIds,
    openEnemyLanes: enemyOpenLanesToPinch,
    heroes,
    bracket,
    turnType,
  });
  const banTellTargetMap = new Map(
    banTellIntel.telegraphedTargets.map((t) => [t.heroId, t])
  );
  const resolvedEnemyCompId: CompArchetype5Id =
    enemyLockedHeroes.length === 0 && banTellIntel.telegraphedComp5
      ? banTellIntel.telegraphedComp5
      : enemyCompId;
  const resolvedEnemyCompConfidence =
    enemyLockedHeroes.length === 0 && banTellIntel.telegraphedComp5
      ? Math.max(enemyCompConfidence, 48)
      : enemyCompConfidence;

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

  const yourLockedHeroList = yourLockedHeroes.map((x) => x.hero);
  const enemyLockedHeroList = enemyLockedHeroes.map((x) => x.hero);
  const cb = analysis.combatBreakdown;
  const yourPillars = userSide === 'blue' ? analysis.bluePillars : analysis.redPillars;
  const yourDamageMix = userSide === 'blue' ? analysis.blueDamageMix : analysis.redDamageMix;
  const yourCombos = cb ? (userSide === 'blue' ? cb.blueCombos : cb.redCombos) : [];
  const enemyCombos = cb ? (userSide === 'blue' ? cb.redCombos : cb.blueCombos) : [];
  const yourAvgMs = cb ? (userSide === 'blue' ? cb.blueAvgEffectiveMs : cb.redAvgEffectiveMs) : 450;
  const enemyAvgMs = cb ? (userSide === 'blue' ? cb.redAvgEffectiveMs : cb.blueAvgEffectiveMs) : 450;
  const yourAvgPoke = cb ? (userSide === 'blue' ? cb.blueAvgPokeUnits : cb.redAvgPokeUnits) : 130;
  const enemyAvgPoke = cb ? (userSide === 'blue' ? cb.redAvgPokeUnits : cb.blueAvgPokeUnits) : 130;
  const yourAvgEngage = cb ? (userSide === 'blue' ? cb.blueAvgEngageUnits : cb.redAvgEngageUnits) : 135;
  const enemyAvgEngage = cb ? (userSide === 'blue' ? cb.redAvgEngageUnits : cb.blueAvgEngageUnits) : 135;

  const scenarioList = (cb?.scenarios ?? []).map((sc) => ({
    id: sc.id,
    shortLabel: sc.shortLabel,
    yourPct: userSide === 'blue' ? sc.blueWinPct : sc.redWinPct,
    enemyPct: userSide === 'blue' ? sc.redWinPct : sc.blueWinPct,
    keyDriver: sc.keyDriver,
  }));
  const weakestScenario =
    scenarioList.length > 0
      ? [...scenarioList].sort((a, b) => a.yourPct - b.yourPct)[0]
      : null;
  const strongestScenario =
    scenarioList.length > 0
      ? [...scenarioList].sort((a, b) => b.yourPct - a.yourPct)[0]
      : null;

  // Live 698-Game MPL Tournament Priority Board (Top Open Pro Heroes!)
  const topOpenMplHeroes = heroes
    .filter((h) => !takenIds.has(h.id))
    .sort((a, b) => {
      const scoreA = (a.proTournament?.contestRate ?? 0) * 1.4 + (a.stats.pro_meta.powerIndex ?? 50) * 0.6;
      const scoreB = (b.proTournament?.contestRate ?? 0) * 1.4 + (b.stats.pro_meta.powerIndex ?? 50) * 0.6;
      return scoreB - scoreA;
    })
    .slice(0, 8);

  const proTournamentSignal =
    topOpenMplHeroes.length > 0
      ? `MPL 698g Open Priority: ${topOpenMplHeroes
          .slice(0, 4)
          .map(
            (h) =>
              `${h.name} (${Math.round(h.proTournament?.contestRate ?? h.stats.pro_meta.pickRate + h.stats.pro_meta.banRate)}% P/B, ${(h.proTournament?.winRate ?? h.stats.pro_meta.winRate).toFixed(0)}% WR)`
          )
          .join(' · ')}`
      : 'MPL 698-game telemetry synced across ID/PH/MY/KH.';

  const spellAndCounterCheck = buildSpellAndCounterAudit(enemyLockedHeroList, yourLockedHeroList);

  const quickMob = (hero: Hero, lane: Lane) =>
    estimateHeroMovementProfile({
      hero,
      lane,
      level: 8,
      itemsCompleted: 2,
      timeSec: 360,
      pos: { x: 500, y: 500 },
      mapVariant: 'healing_turtle',
    });

  const yourGlobals = yourLockedHeroes.filter((x) => quickMob(x.hero, x.lane).globalReach).length;
  const yourWallHoppers = yourLockedHeroes.filter((x) => quickMob(x.hero, x.lane).wallIgnore).length;
  const mobilityAndRotationEdge =
    yourLockedHeroes.length > 0 || enemyLockedHeroes.length > 0
      ? `Rotation: YOU ${yourAvgMs} MS vs ENEMY ${enemyAvgMs} MS (${yourAvgMs >= enemyAvgMs + 8 ? 'You reach Turtle/Lord first' : enemyAvgMs >= yourAvgMs + 8 ? 'Enemy rotates faster — add mobile/global kit' : 'Matched tempo'}) · Range: ${yourAvgPoke}u Poke / ${yourAvgEngage}u Engage vs ${enemyAvgPoke}u / ${enemyAvgEngage}u${yourGlobals > 0 || yourWallHoppers > 0 ? ` (${yourGlobals} Global, ${yourWallHoppers} Wall-Hop)` : ''}.`
      : 'Draft at least 1 high-tempo rotational Mid/Roam/Jungle (480+ MS or wall-hop/global) to win 0:43 Litho & 2:00 Turtle rotations.';

  // Critical Draft Gaps that could lose the game if left unfixed
  const criticalGaps: string[] = [];
  for (const box of yourBlueprint?.checklist ?? []) {
    if (!box.passed && (yourLockedHeroes.length >= 2 || box.score < 45)) {
      criticalGaps.push(`Missing ${box.label} (${box.score}/100)`);
    }
  }
  if (yourLockedHeroes.length >= 2 && yourDamageMix.magic === 0) {
    criticalGaps.push('0 Magic Damage (enemy can stack pure Physical DEF)');
  } else if (yourLockedHeroes.length >= 2 && yourDamageMix.physical === 0) {
    criticalGaps.push('0 Physical Damage (enemy can stack Radiant/Athena)');
  }
  if (weakestScenario && weakestScenario.yourPct < 46 && yourLockedHeroes.length >= 1) {
    criticalGaps.push(`Losing ${weakestScenario.shortLabel} (${weakestScenario.yourPct}%)`);
  }
  for (const w of yourWarnings.slice(0, 2)) {
    if (!criticalGaps.some((g) => g.toLowerCase().includes(w.title.toLowerCase().slice(0, 10)))) {
      criticalGaps.push(w.title);
    }
  }

  // 1-STEP MATHEMATICAL WIN-DELTA LOOKAHEAD SIMULATOR for YOUR Pick Turn!
  // Simulates placing each top open candidate into its open lane to compute exact Win% Swing,
  // Combos Unlocked, Weakest Scenario Flip, Matchup Battle Spell, Mobility MS & MPL Pro Backing!
  const candidateDossierMap = new Map<string, CandidateProDossier>();
  const simulatedDossiers: CandidateProDossier[] = [];

  if (turnType === 'pick' && turnOwner === 'you') {
    const rawPool: { hero: Hero; lane: Lane; baseScore: number; roleTag: string; reason: string }[] = [];
    const seenRaw = new Set<string>();
    const openLanesOnly = new Set<Lane>(openLanePlans.map((lp) => lp.lane));

    const pushRaw = (hero: Hero | undefined, lane: Lane, baseScore: number, roleTag: string, reason: string) => {
      if (!hero || takenIds.has(hero.id) || seenRaw.has(hero.id)) return;
      if (openLanesOnly.size > 0 && !openLanesOnly.has(lane)) return;
      seenRaw.add(hero.id);
      rawPool.push({ hero, lane, baseScore, roleTag, reason });
    };

    for (const rec of recommendations.slice(0, 6)) {
      pushRaw(
        rec.hero,
        activeLane ?? recLane,
        rec.totalScore,
        rec.pickStageLabel ?? `${rec.hero.stats[bracket].tier}-Tier`,
        rec.reasons.join(' · ')
      );
    }
    for (const lp of openLanePlans) {
      if (lp.topHeroSuggestion) {
        const h = heroMap.get(lp.topHeroSuggestion.heroId);
        pushRaw(h, lp.lane, Math.max(76, lp.pickNowScore), `Best ${lp.lane} Now`, lp.topHeroSuggestion.reason);
      }
    }
    for (const cp of (pf?.compBestPicks ?? []).slice(0, 5)) {
      const h = heroMap.get(cp.heroId);
      pushRaw(h, cp.lane, cp.totalScore, `${COMP5_PRETTY_LABEL[myCompId].split(' ')[0]} Fit`, cp.reason);
    }

    const existingComboNames = new Set(yourCombos.map((c) => c.name));
    const currentWeakPct = weakestScenario?.yourPct ?? 50;

    for (const item of rawPool.slice(0, 10)) {
      const cloneBlue = blueSlots.map((s) => ({ ...s }));
      const cloneRed = redSlots.map((s) => ({ ...s }));
      const targetArr = userSide === 'blue' ? cloneBlue : cloneRed;
      let slotIdx = targetArr.findIndex((s) => !s.heroId && s.lane === item.lane);
      if (slotIdx === -1) {
        slotIdx = targetArr.findIndex((s) => !s.heroId);
      }
      if (slotIdx !== -1) {
        if (targetArr[slotIdx].lane !== item.lane) {
          const swapIdx = targetArr.findIndex((s, i) => i !== slotIdx && !s.heroId && s.lane === item.lane);
          const oldLane = targetArr[slotIdx].lane;
          targetArr[slotIdx].lane = item.lane;
          if (swapIdx !== -1) targetArr[swapIdx].lane = oldLane;
        }
        targetArr[slotIdx].heroId = item.hero.id;
      }

      const simAnalysis = calculateDraftAnalysis(cloneBlue, cloneRed, heroes, bracket, {
        blueBans: blueBans.slice(0, activeBanCount),
        redBans: redBans.slice(0, activeBanCount),
        userSide,
        selectedCompMode: pf?.selectedCompMode ?? 'auto',
      });
      const simWinPct = userSide === 'blue' ? simAnalysis.blueWinProb : simAnalysis.redWinProb;
      const winDeltaPct = Number((simWinPct - yourWinPct).toFixed(1));
      const simCb = simAnalysis.combatBreakdown;
      const simYourCombos = simCb ? (userSide === 'blue' ? simCb.blueCombos : simCb.redCombos) : [];
      const newCombos = simYourCombos.filter((c) => !existingComboNames.has(c.name)).map((c) => c.name);

      let weakestScenarioLiftPct = 0;
      if (weakestScenario && simCb) {
        const matched = simCb.scenarios.find((s) => s.id === weakestScenario.id);
        if (matched) {
          const newWeakPct = userSide === 'blue' ? matched.blueWinPct : matched.redWinPct;
          weakestScenarioLiftPct = Math.round(newWeakPct - currentWeakPct);
        }
      }

      const plan = buildHeroPlan({
        hero: item.hero,
        side: userSide,
        lane: item.lane,
        enemyHeroes: enemyLockedHeroList,
        allyHeroes: yourLockedHeroList,
      });
      const combatProf = getHeroCombatProfile(item.hero, { battleSpell: plan.battleSpell });
      const mobProf = quickMob(item.hero, item.lane);
      const laneCompat = getHeroLaneCompatibility(item.hero, item.lane, bracket);

      let gmsCounterSum = 0;
      for (const e of enemyLockedHeroList) {
        const d = item.hero.empiricalCounters?.[e.id];
        if (typeof d === 'number') gmsCounterSum += d;
      }
      let gmsSynergySum = 0;
      for (const a of yourLockedHeroList) {
        const d = item.hero.empiricalSynergies?.[a.id];
        if (typeof d === 'number') gmsSynergySum += d;
      }

      const dossier: CandidateProDossier = {
        hero: item.hero,
        lane: item.lane,
        simulatedWinPct: Number(simWinPct.toFixed(1)),
        winDeltaPct,
        newCombos,
        weakestScenarioLiftPct,
        recommendedSpell: plan.battleSpell,
        spellReason: plan.battleSpellReason,
        mplContestPct: Math.round(item.hero.proTournament?.contestRate ?? item.hero.stats.pro_meta.pickRate + item.hero.stats.pro_meta.banRate),
        mplWinRatePct: Number((item.hero.proTournament?.winRate ?? item.hero.stats.pro_meta.winRate).toFixed(1)),
        proBrief: formatHeroMplBrief(item.hero, item.lane),
        laneCompatPct: laneCompat.compatibilityPct,
        isTournamentFlex: laneCompat.isTournamentFlex,
        effectiveMs: mobProf.effectiveMs,
        mobilityNote: mobProf.globalReach
          ? `${mobProf.effectiveMs} MS Global`
          : mobProf.wallIgnore
            ? `${mobProf.effectiveMs} MS Wall-Hop`
            : `${mobProf.effectiveMs} MS`,
        comboRoles: combatProf.comboRoles.slice(0, 3),
        signatureCombo: combatProf.signatureCombo,
        gmsCounterSum: Number(gmsCounterSum.toFixed(1)),
        gmsSynergySum: Number(gmsSynergySum.toFixed(1)),
        baseScore: item.baseScore,
        roleTag: item.roleTag,
        reason: item.reason,
      };
      simulatedDossiers.push(dossier);
      candidateDossierMap.set(item.hero.id, dossier);
    }

    // Rank simulated candidates by combined winning trajectory (exact simulated Win% Lift + MPL Authority + Base Score + Combo/Scenario Fix + Ban-Tell Steal!)
    simulatedDossiers.sort((a, b) => {
      const stealA = banTellTargetMap.has(a.hero.id) ? 4.5 : 0;
      const stealB = banTellTargetMap.has(b.hero.id) ? 4.5 : 0;
      const rankA =
        a.baseScore +
        a.winDeltaPct * 2.8 +
        (a.lane === activeLane ? 4.5 : 0) +
        (a.mplContestPct >= 20 ? 3.5 : a.mplContestPct >= 8 ? 1.5 : 0) +
        (a.newCombos.length > 0 ? 3 : 0) +
        Math.max(0, a.weakestScenarioLiftPct) * 0.4 +
        stealA;
      const rankB =
        b.baseScore +
        b.winDeltaPct * 2.8 +
        (b.lane === activeLane ? 4.5 : 0) +
        (b.mplContestPct >= 20 ? 3.5 : b.mplContestPct >= 8 ? 1.5 : 0) +
        (b.newCombos.length > 0 ? 3 : 0) +
        Math.max(0, b.weakestScenarioLiftPct) * 0.4 +
        stealB;
      return rankB - rankA;
    });
  }

  // Build verified Top 5 Action Recommendations for current turn (Ban OR Pick)
  const fallbackActions: AiLiveDraftActionPick[] = [];
  if (turnType === 'ban') {
    for (const sb of smartBans.slice(0, 5)) {
      if (takenIds.has(sb.hero.id)) continue;
      const mplC = Math.round(
        sb.hero.proTournament?.contestRate ?? sb.hero.stats.pro_meta.pickRate + sb.hero.stats.pro_meta.banRate
      );
      const mplW = Number((sb.hero.proTournament?.winRate ?? sb.hero.stats.pro_meta.winRate).toFixed(1));
      fallbackActions.push({
        heroId: sb.hero.id,
        heroName: sb.hero.name,
        lane: 'BAN',
        roleTag: sb.strategyTag,
        whyNow: sb.reason,
        spellOrCounterTip:
          turnOwner === 'enemy'
            ? `Enemy Ban Watch · MPL ${mplC}% P/B`
            : `MPL ${mplC}% P/B (${mplW}% WR) · ${isPhase2Ban ? 'Phase-2 Pinch/Protect' : `Protects your ${COMP5_PRETTY_LABEL[myCompId]} plan`}`,
        mplContestPct: mplC,
        mplWinRatePct: mplW,
      });
    }
  } else if (turnOwner === 'enemy') {
    const addedIds = new Set<string>();
    // 1. Prioritize mathematically predicted next enemy picks first!
    for (const ep of pf?.predictedNextEnemyPicks ?? []) {
      if (fallbackActions.length >= 5) break;
      if (takenIds.has(ep.heroId) || addedIds.has(ep.heroId)) continue;
      addedIds.add(ep.heroId);
      const h = heroMap.get(ep.heroId);
      fallbackActions.push({
        heroId: ep.heroId,
        heroName: ep.heroName,
        lane: ep.predictedLane,
        roleTag: `Likely ${ep.probabilityPct}%`,
        whyNow: ep.reason,
        spellOrCounterTip: `Watch for enemy ${ep.predictedLane} lock — ready counter on next turn`,
        mplContestPct: h ? Math.round(h.proTournament?.contestRate ?? h.stats.pro_meta.pickRate + h.stats.pro_meta.banRate) : undefined,
        mplWinRatePct: h ? Number((h.proTournament?.winRate ?? h.stats.pro_meta.winRate).toFixed(1)) : undefined,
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
        mplContestPct: Math.round(rec.hero.proTournament?.contestRate ?? rec.hero.stats.pro_meta.pickRate + rec.hero.stats.pro_meta.banRate),
        mplWinRatePct: Number((rec.hero.proTournament?.winRate ?? rec.hero.stats.pro_meta.winRate).toFixed(1)),
      });
    }
  } else {
    const addedIds = new Set<string>();
    // 1. Prioritize simulated winning-delta pro dossiers first!
    for (const d of simulatedDossiers) {
      if (fallbackActions.length >= 5) break;
      if (takenIds.has(d.hero.id) || addedIds.has(d.hero.id)) continue;
      addedIds.add(d.hero.id);
      const comboNote = d.newCombos.length > 0 ? `Unlocks ${d.newCombos[0]}` : `${d.laneCompatPct}% ${d.lane} fit`;
      fallbackActions.push({
        heroId: d.hero.id,
        heroName: d.hero.name,
        lane: d.lane,
        roleTag: d.winDeltaPct >= 2 ? `+${d.winDeltaPct}% Win Lift` : d.roleTag,
        whyNow: `${d.reason}${d.newCombos.length > 0 ? ` · ${d.newCombos[0]}` : ''}`,
        spellOrCounterTip: `${d.recommendedSpell} · ${comboNote} · ${d.mobilityNote}`,
        projectedWinDeltaPct: d.winDeltaPct,
        mplContestPct: d.mplContestPct,
        mplWinRatePct: d.mplWinRatePct,
        recommendedSpell: d.recommendedSpell,
      });
    }
    // 2. Backfill up to 5 from recommendations / compBestPicks if needed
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
        spellOrCounterTip:
          rec.countersMatched.length > 0
            ? `Direct counter edge vs ${rec.countersMatched.slice(0, 2).join(', ')}`
            : `Blind Safety ${rec.blindSafetyScore}% · ${rec.laneCompatPct ?? 90}% lane fit`,
        mplContestPct: Math.round(rec.hero.proTournament?.contestRate ?? rec.hero.stats.pro_meta.pickRate + rec.hero.stats.pro_meta.banRate),
        mplWinRatePct: Number((rec.hero.proTournament?.winRate ?? rec.hero.stats.pro_meta.winRate).toFixed(1)),
      });
    }
  }

  const topDossier = simulatedDossiers[0] ?? null;
  const currentWinRounded = Number(yourWinPct.toFixed(1));
  const projectedWinRounded =
    turnType === 'pick' && turnOwner === 'you' && topDossier
      ? topDossier.simulatedWinPct
      : turnType === 'ban' && turnOwner === 'you'
        ? Number(Math.min(72, currentWinRounded + 1.8).toFixed(1))
        : currentWinRounded;
  const trajectoryDelta = Number((projectedWinRounded - currentWinRounded).toFixed(1));
  const trajectoryStatus: AiDraftWinTrajectory['status'] =
    projectedWinRounded >= 53 || currentWinRounded >= 52.5
      ? 'WINNING_DRAFT'
      : currentWinRounded < 48
        ? 'BEHIND_MUST_COUNTER'
        : 'EVEN_PIVOT_NOW';

  const comboAndSetupEdge =
    topDossier && topDossier.newCombos.length > 0
      ? `Locking ${topDossier.hero.name} (${topDossier.lane}) unlocks ${topDossier.newCombos[0]} (${topDossier.comboRoles.join('/')}) with your locked core.`
      : yourCombos.length > 0
        ? `Active Setup: ${yourCombos.slice(0, 2).map((c) => `${c.name} (${c.synergyStrength})`).join(' + ')}${enemyCombos.length > 0 ? ` vs Enemy ${enemyCombos[0].name}` : ''}.`
        : enemyCombos.length > 0
          ? `Enemy threatens ${enemyCombos[0].name} — draft an AoE-Setter or Anti-Engage disruptor to flip teamfight setups!`
          : 'Build a clear 2-man Engage Setup + AoE Follow-up spine so you dictate Turtle & Lord fights.';

  const weakestScenarioToFix = weakestScenario
    ? weakestScenario.yourPct < 50
      ? `Weakest Scenario: ${weakestScenario.shortLabel} (${weakestScenario.yourPct}% vs ${weakestScenario.enemyPct}%) — ${weakestScenario.keyDriver}.${topDossier && topDossier.weakestScenarioLiftPct > 0 ? ` Picking ${topDossier.hero.name} flips this +${topDossier.weakestScenarioLiftPct}%!` : ''}`
      : `All 5 Combat Scenarios favored! Strongest: ${strongestScenario?.shortLabel ?? weakestScenario.shortLabel} (${strongestScenario?.yourPct ?? weakestScenario.yourPct}%) · Lowest: ${weakestScenario.shortLabel} (${weakestScenario.yourPct}%).`
    : 'Control 5v5 Pit Fight & Early Invade priority first to snowball 2:00 Turtle tempo.';

  const fallbackWinTrajectory: AiDraftWinTrajectory = {
    status: trajectoryStatus,
    currentWinPct: currentWinRounded,
    projectedWinPctAfterTopMove: projectedWinRounded,
    winDeltaPct: trajectoryDelta,
    verdictHeadline:
      trajectoryStatus === 'WINNING_DRAFT'
        ? `WINNING DRAFT (${currentWinRounded}%${trajectoryDelta > 0 ? ` → ${projectedWinRounded}%` : ''}) — ${
            turnType === 'ban'
              ? `Ban ${topBan1?.hero.name ?? 'top threat'} to lock down your ${COMP5_PRETTY_LABEL[myCompId]} edge.`
              : topDossier
                ? `Lock ${topDossier.hero.name} (${topDossier.lane}) to press your pro-meta & scenario advantage.`
                : `Your ${COMP5_PRETTY_LABEL[myCompId]} lineup controls the win condition.`
          }`
        : trajectoryStatus === 'BEHIND_MUST_COUNTER'
          ? `BEHIND (${currentWinRounded}%${trajectoryDelta > 0 ? ` → ${projectedWinRounded}% Recovery` : ''}) — Must counter enemy threats & close ${criticalGaps[0] ?? 'draft gaps'} right now!`
          : `EVEN DRAFT (${currentWinRounded}%${trajectoryDelta > 0 ? ` → ${projectedWinRounded}%` : ''}) — ${
              turnType === 'ban'
                ? `Smart ban on ${topBan1?.hero.name ?? 'S+ flex'} tilts Phase priority to ${userSide.toUpperCase()}.`
                : topDossier
                  ? `Lock ${topDossier.hero.name} (${topDossier.lane}, ${trajectoryDelta >= 0 ? '+' : ''}${trajectoryDelta}% win lift) to take draft control.`
                  : 'Secure a counter/setup edge on this turn to swing into a winning draft.'
            }`,
    proTournamentSignal,
    comboAndSetupEdge,
    spellAndCounterCheck,
    mobilityAndRotationEdge,
    weakestScenarioToFix,
    criticalGaps: criticalGaps.slice(0, 4),
  };

  const fallback: AiLiveDraftPrediction = {
    source: 'builtin',
    modelUsed: 'Built-In MPL Draft Predictor',
    generatedAt: new Date().toISOString(),
    turnType,
    turnOwner,
    turnLabel,
    userSide,
    winTrajectory: fallbackWinTrajectory,
    banStrategy: fallbackBanStrategy,
    banTellIntel: banTellIntel.signals.length > 0 ? banTellIntel : undefined,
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
      predictedComp: resolvedEnemyCompId,
      predictedCompLabel: COMP5_PRETTY_LABEL[resolvedEnemyCompId],
      confidencePct: resolvedEnemyCompConfidence,
      predictedNextMove:
        banTellIntel.signals.length > 0 && banTellIntel.telegraphedTargets.length > 0 && enemyLockedHeroes.length <= 2
          ? banTellIntel.summaryHeadline
          : turnType === 'ban' && fallbackBanStrategy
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
          .map(
            (b) =>
              `${b.hero.name} (${b.strategyTag}, Prio ${b.priorityScore}, ${formatHeroMplBrief(b.hero)}, Roles: ${getHeroCombatProfile(b.hero).comboRoles.slice(0, 2).join('/')}): ${b.reason}`
          )
          .join('\n  ')
      : turnOwner === 'enemy'
        ? [
            ...(pf?.predictedNextEnemyPicks ?? [])
              .slice(0, 6)
              .map((ep) => {
                const h = heroMap.get(ep.heroId);
                return `${ep.heroName} (Likely Enemy ${ep.predictedLane}, ${ep.probabilityPct}%, ${h ? formatHeroMplBrief(h, ep.predictedLane) : 'Meta'}): ${ep.reason}`;
              }),
            ...recommendations.slice(0, 5).map(
              (r) =>
                `${r.hero.name} (${activeLane ?? 'Flex'}, Score ${r.totalScore}, ${formatHeroMplBrief(r.hero, activeLane ?? undefined)}): ${r.reasons.join(', ')}`
            ),
          ].join('\n  ')
        : simulatedDossiers
            .slice(0, 10)
            .map(
              (d) =>
                `${d.hero.name} (${d.lane}) | SimWin: ${d.simulatedWinPct}% (${d.winDeltaPct >= 0 ? '+' : ''}${d.winDeltaPct}%) | ${d.proBrief} | Compat: ${d.laneCompatPct}%${d.isTournamentFlex ? ' ProFlex' : ''} | Spell: ${d.recommendedSpell} | ${d.mobilityNote} | Setup: ${d.comboRoles.join('/')}${d.newCombos.length > 0 ? ` [UNLOCKS ${d.newCombos[0]}]` : ''}${banTellTargetMap.has(d.hero.id) ? ` [STEALS ENEMY BAN-TELL]` : ''}${d.weakestScenarioLiftPct !== 0 ? ` | WeakScenario ${d.weakestScenarioLiftPct > 0 ? '+' : ''}${d.weakestScenarioLiftPct}%` : ''}${d.gmsCounterSum !== 0 ? ` | GMS vs Enemy ${d.gmsCounterSum > 0 ? '+' : ''}${d.gmsCounterSum}%` : ''}${d.gmsSynergySum !== 0 ? ` | GMS w/ Ally ${d.gmsSynergySum > 0 ? '+' : ''}${d.gmsSynergySum}%` : ''} | ${d.reason}`
            )
            .join('\n  ');

  const scenariosPromptLine =
    scenarioList.length > 0
      ? scenarioList.map((s) => `${s.shortLabel}: YOU ${s.yourPct}% vs ENEMY ${s.enemyPct}% (${s.keyDriver})`).join(' | ')
      : 'Draft opening — optimize Pit Fight, Bush Pick-Off, Siege/Poke, Split Tempo & Early Invade';

  const keyCountersPromptLine =
    analysis.keyMatchups.length > 0
      ? analysis.keyMatchups
          .slice(0, 6)
          .map((m) => `${m.advantageSide.toUpperCase()} edge: ${m.blueHeroName} vs ${m.redHeroName} (${m.reason})`)
          .join('; ')
      : 'None locked yet';

  const pillarsPromptLine = `Frontline=${yourPillars.frontlineSustain}, HardCC=${yourPillars.hardCC}, DPS=${yourPillars.dpsBalance}, DamageSplit=${yourPillars.damageSplit} (Phys:${yourDamageMix.physical}/Mag:${yourDamageMix.magic}/True:${yourDamageMix.trueDmg}), Tempo=${yourPillars.tempoScaling}, Objective=${yourPillars.objectiveSiege}, WaveClear=${yourPillars.waveClearFarm}, Mobility=${yourPillars.mobilityMacro}`;

  const compCounterTableLine = (pf?.compOptions ?? [])
    .map((c) => `${c.label}: ${c.counterVsEnemyPct}% counter vs enemy (${c.verdict})`)
    .join(' | ');

  const phaseRoleInstruction =
    turnType === 'ban'
      ? turnOwner === 'you'
        ? `CURRENT MODE: YOUR BAN TURN (${turnLabel} · ${isPhase2Ban ? 'PHASE-2 PINCH/COUNTER BAN' : 'PHASE-1 PRIORITY BAN'}).
Focus 100% on BANNING STRATEGY right now using live 698-game MPL Tournament Data + Combos/Counters/Scenarios:
- Recommend the TOP 5 OPEN HEROES TO BAN right now (every topActionRecommendations entry MUST have "lane": "BAN").
- Fill "banStrategy" with sharp MPL ban discipline: ${
            isPhase2Ban
              ? `Enemy still lacks [${enemyOpenLanesToPinch.join(', ')}] — pinch their strongest remaining open-role carries and ban hard counters/combo enablers that threaten YOUR locked heroes!`
              : userSide === 'blue'
                ? `You are BLUE SIDE (First Pick): advise which broken MPL priority hero to BAN vs which S+ flex hero to LEAVE OPEN to steal at Blue Pick #1!`
                : `You are RED SIDE (Second Pick): advise which Blue FP flex threat MUST be banned vs forcing a 2-for-1 S+ trade for Red S1–S2!`
          }
- Make sure our ban pushes us into a WINNING draft trajectory!`
        : `CURRENT MODE: ENEMY BAN WATCH (${turnLabel}).
Focus 100% on predicting WHO THE ENEMY IS LIKELY BANNING right now & how YOUR team should react/pivot:
- List the TOP 5 OPEN HEROES the ENEMY is most likely banning right now (every topActionRecommendations entry MUST have "lane": "BAN").
- Fill "banStrategy" explaining what threats enemy wants to take away from YOUR ${userSide.toUpperCase()} draft and which open MPL S+ heroes become free for you if they skip them.`
      : turnOwner === 'enemy'
        ? `CURRENT MODE: ENEMY PICK WATCH & COUNTER PREP (${turnLabel}).
Focus on predicting the ENEMY'S PICK right now AND preparing YOUR instant counter response:
- List the TOP 5 OPEN HEROES the ENEMY is most likely picking right now (with their most likely lane, factoring MPL pro tournament meta & enemy open roles).
- Set "recommendedLaneNow" to the BEST LANE YOUR TEAM (${userSide.toUpperCase()}) should snap back with on YOUR very next turn to WIN the draft!`
        : turnOwner === 'complete'
          ? `CURRENT MODE: DRAFT COMPLETE — FULL 5V5 MATCHUP & WIN-CONDITION BRIEFING.
Both teams have locked their 5v5 lineups. Give a crisp final win outlook covering all 5 combat scenarios, combo setups, battle spells, rotation tempo, and Build/Spell adjustments needed to win.`
          : `CURRENT MODE: YOUR PICK TURN (${turnLabel}).
Focus 100% on MAKING SURE YOUR TEAM (${userSide.toUpperCase()}) WINS THE DRAFT:
- Use the 1-Step Mathematical Win-Delta Lookahead (SimWin +X.X%), 698-Game MPL Tournament Telemetry, Combos/Setups, Hard Counters, Battle Spell/Suppress Rules, Mobility/Rotation Tempo, 5 Combat Scenarios, and Lane Compatibility below!
- ALWAYS fix critical draft gaps (missing Frontline/Engage/Magic-Phys split/Wave Clear/weak Pit Fight) and prioritize picks with positive simulated win lift so we are WINNING or guaranteed to win the draft!`;

  const prompt = `You are an MPL World Championship Head Coach & Live Pro Draft AI Partner for Mobile Legends: Bang Bang (Season 42 · Patch 2.2.23 · Powered by Live 698-Game MPL ID/PH/MY/KH Pro Tournament Telemetry + Moonton Glory+ GMS).
${phaseRoleInstruction}

CRITICAL RULES:
- ONLY recommend hero names that are CURRENTLY OPEN (NEVER recommend any already-picked or banned hero!).
- Enemy hero lanes are UNKNOWN until the loading screen — treat enemy lanes ONLY as AI-predicted probabilities!
- Think through EVERY tactical dimension before ranking: (1) Live 698-game MPL Pro Tournament priority & lane WR, (2) ENEMY BAN-TELL FORESIGHT: read what the enemy's bans telegraph they want to PICK or PROTECT next (e.g. Diggie ban → AoE Setters like Atlas/Tigreal/Minotaur/Kalea; Khufra/Phoveus/Minsitthar ban → Dash carries Fanny/Ling/Joy/Hayabusa/Harith; Baxia/Luo Yi ban → UBE Heal/Sustain Angela/Floryn/Estes/Masha/Fredrinn; Valentina ban → High-Impact Ult Faramis/Atlas/Kalea/Zetian; Karrie/Lunox ban → Tank-Jungle/Multi-HP Fredrinn/Masha/Barats) — recommend STEALING their telegraphed pick or DENY-BANNING it!, (3) Patch 2.2.23 Meta Combos & Comps (UBE Unkillable Sustain: Angela/Floryn/Estes + Revamped Masha/Fredrinn/Lukas; Wombo-Combo Wipe: Atlas/Minotaur/Tigreal/Kalea + Zhuxin/Zetian/Yve/Pharsa/Eudora; Global Vision & Pick-Off Web: Yi Sun-shin + Zetian/Novaria/Selena; Anti-Tank %HP: Karrie/Lunox vs Tank-Jungle), (4) Direct & GMS Empirical Counters, (5) All 5 Combat Scenarios (Pit Fight, Bush Pick-Off, Siege/Poke, Split Tempo, Early Invade), (6) Battle Spell rules (ONLY Franco & Barats have true unpurifiable Suppress), (7) Mobility, Rotation Speed (MS/Wall-Hop/Global) & Poke/Engage Range, and (8) Closing Critical Draft Gaps so YOUR TEAM WINS THE DRAFT!
- Follow Patch 2.2.23 meta & ALL hero revamps (Chastise Pauldron replaced Twilight Armor; Dominance Ice is Hybrid DEF + Anti-Heal; Revamped Kaja [2.1.95] flies over walls with S2 Soaring Wings and casts AoE Divine Binding lasso — NO LONGER single-target unpurifiable Suppress; only Franco & Barats have true unpurifiable Suppress; Revamped Rafaela has global Divine Resurrection ally revive; Revamped Grock has all-skill CC immunity & pull-wall S2; Revamped Eudora has AoE Superconductor bounce-stun + 40% MS chain; Revamped Aulus has 4-stack %HP slam + S2 recast dash + Cleaving Axe Ult; Revamped Freya uses 6 Sacred Orbs; Revamped Alice has no mana; Revamped Popol mounts Kupa; Hirara/Marcel/Obsidia/Sora/Zetian/Kalea are active).
- Be 100% biased toward helping YOUR TEAM (${userSide.toUpperCase()} side) WIN THE DRAFT!

LOBBY & PRO TOURNAMENT TELEMETRY:
- Sequence: ${sequenceMode === 'tournament' ? 'MPL Tournament Lobby (2-Phase Draft)' : 'Custom Lobby (All Bans Upfront -> Snake Picks)'} · ${banMode}-Ban · Bracket: ${bracket}
- Active Turn: ${turnLabel} (${turnOwner === 'you' ? 'YOUR TURN' : turnOwner === 'enemy' ? 'ENEMY TURN' : 'DRAFT COMPLETE'})
- LIVE WIN TRAJECTORY: YOU ${currentWinRounded}% (${trajectoryStatus})${topDossier ? ` → Best Simulated Move: ${topDossier.hero.name} (${topDossier.lane}) = ${topDossier.simulatedWinPct}% (${topDossier.winDeltaPct >= 0 ? '+' : ''}${topDossier.winDeltaPct}%)` : ''}
- TARGET 5-COMP & COUNTER MATRIX: ${pf ? COMP5_PRETTY_LABEL[pf.activeTargetComp] : 'Auto'} | ${compCounterTableLine || 'Balanced'}
- LIVE 698-GAME MPL OPEN PRIORITY BOARD: ${proTournamentSignal}
- YOUR LOCKED PICKS (${userSide.toUpperCase()}): ${yourLockedHeroes.map((x) => `${x.lane}: ${x.hero.name} [${formatHeroMplBrief(x.hero, x.lane)}, ${getHeroCombatProfile(x.hero).comboRoles.slice(0, 2).join('/')}]`).join('; ') || 'None yet'}
- YOUR BANS: ${yourBans.map((id) => heroMap.get(id)?.name ?? id).join(', ') || 'None'}${
    globalBannedIds && globalBannedIds.size > 0
      ? `\n- SERIES GLOBAL-BANNED (FEARLESS LOCKED — DO NOT RECOMMEND): ${[...globalBannedIds]
          .map((id) => heroMap.get(id)?.name ?? id)
          .join(', ')}`
      : ''
  }
- ENEMY LOCKED PICKS (AI-predicted lanes): ${enemyLockedHeroes.map((x) => `${x.hero.name} (AI:${x.lane}, ${getHeroCombatProfile(x.hero).ccType}, ${getHeroCombatProfile(x.hero).comboRoles.slice(0, 2).join('/')})`).join('; ') || 'None yet'}
- ENEMY UNFILLED OPEN LANES (for Phase-2 Pinch): ${enemyOpenLanesToPinch.join(', ') || 'All 5 filled'}
- ENEMY BANS: ${enemyBans.map((id) => heroMap.get(id)?.name ?? id).join(', ') || 'None'}
- ENEMY BAN-TELL FORESIGHT (WHAT THEIR BANS TELEGRAPH): ${
    banTellIntel.signals.length > 0
      ? banTellIntel.signals
          .map(
            (s) =>
              `Banned ${s.bannedHeroName} → Telegraphs ${s.telegraphedArchetype} [${s.likelyTargetHeroNames.join(' / ')}] (${s.stealOrDenyAction})`
          )
          .join(' | ')
      : 'No strong enemy ban-tell yet'
  }
- YOUR 8 DRAFT PILLARS: ${pillarsPromptLine}
- CRITICAL GAPS TO FIX NOW: ${criticalGaps.join(' | ') || 'No critical holes'}
- ACTIVE COMBOS & SETUPS: YOURS=[${yourCombos.map((c) => `${c.name}(${c.synergyStrength}: ${c.comboChain})`).join(', ') || 'Building...'}] | ENEMY=[${enemyCombos.map((c) => `${c.name}(${c.synergyStrength}: ${c.comboChain})`).join(', ') || 'None yet'}]
- ALL 5 COMBAT SCENARIOS: ${scenariosPromptLine}
- MOBILITY, ROTATION & RANGE: ${mobilityAndRotationEdge}
- BATTLE SPELL & COUNTER DISCIPLINE: ${spellAndCounterCheck}
- ACTIVE PAIRWISE COUNTERS: ${keyCountersPromptLine}
- YOUR 5-PLAYER TEAM ROSTER: ${rosterSummary}${
    seriesAdaptations.length > 0
      ? `\n- SERIES POST-GAME SCREENSHOT ADAPTATION MEMORY (REAL PREVIOUS GAMES IN THIS SERIES — ADAPT TO BEAT THIS OPPONENT!):\n  ${seriesAdaptations
          .slice(-3)
          .map(
            (ad) =>
              `Game ${ad.gameNumber} (${ad.winner.toUpperCase()} won ${ad.scoreline} · ${ad.matchDuration}): Enemy Carry=${ad.enemyCarryThreat} | Autopsy=${ad.whyOutcomeHappened} | Respect-Ban Next=${ad.mustBanNextGameNames.join(', ') || 'None'} | Draft Pivot=${ad.draftPivotNextGame} | Item Lesson=${ad.itemBuildLesson}`
          )
          .join('\n  ')}`
      : ''
  }
- MATHEMATICAL ENGINE LANE TIMING:
${openCandidatesByLane || 'All 5 lanes locked'}
- TOP VERIFIED OPEN CANDIDATES WITH 1-STEP WIN-DELTA & MPL DOSSIER:
  ${activeTurnCandidates || 'Standard meta pool'}

Return ONLY valid JSON matching this exact schema (no markdown fences):
{
  "winTrajectory": {
    "verdictHeadline": "1 punchy headline stating our win status (${currentWinRounded}% -> target%) and the #1 move that locks in a WINNING draft.",
    "proTournamentSignal": "1 crisp sentence citing live MPL 698-game pro tournament priority relevant to this exact turn.",
    "comboAndSetupEdge": "1 crisp sentence on the exact teamfight setup/combo we unlock or enemy combo we disrupt.",
    "spellAndCounterCheck": "1 crisp sentence on battle spell rules (Suppress vs Flicker, Heavy CC vs Purify, Anti-Heal, anti-dash) for this exact draft.",
    "mobilityAndRotationEdge": "1 crisp sentence on rotation speed (MS/global/wall-hop) & poke/engage reach advantage.",
    "weakestScenarioToFix": "1 crisp sentence calling out our weakest of the 5 combat scenarios (Pit Fight/Bush/Siege/Split/Early Invade) and how we flip or dominate it."
  },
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
    "winOutlook": "1 sharp sentence predicting how YOUR draft wins across early/mid/late and its current win outlook.",
    "draftVulnerability": "1 concrete vulnerability or counter-risk in YOUR draft to fix right now.",
    "predictedRemainingPicks": [
      { "lane": "EXP|Jungle|Mid|Gold|Roam", "heroName": "Exact OPEN MLBB Hero Name", "why": "Short 8-14 word reason why this hero completes YOUR winning 5v5 comp." }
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
      "roleTag": "${turnType === 'ban' ? '2-3 word ban badge (e.g. MPL Must-Ban, Phase-2 Pinch, Counter-Ban, Deny Combo)' : '2-3 word pick badge (e.g. Hard Counter, Combo Setter, MPL Flex, Win-Lift Pick)'}",
      "whyNow": "1 sharp sentence combining MPL pro data, combo/setup, counters, mobility/rotation, scenario fit & win lift.",
      "spellOrCounterTip": "${turnType === 'ban' ? 'Short ban impact note (e.g. Denies enemy combo or pinches open Gold pool).' : 'Exact Battle Spell + tactical tip (e.g. Flicker vs Franco Suppress · Wins 5v5 Pit setup).'}"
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
      winTrajectory: {
        verdictHeadline?: string;
        proTournamentSignal?: string;
        comboAndSetupEdge?: string;
        spellAndCounterCheck?: string;
        mobilityAndRotationEdge?: string;
        weakestScenarioToFix?: string;
      };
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
      const dossier = candidateDossierMap.get(hero.id);
      const mplC = Math.round(
        hero.proTournament?.contestRate ?? hero.stats.pro_meta.pickRate + hero.stats.pro_meta.banRate
      );
      const mplW = Number((hero.proTournament?.winRate ?? hero.stats.pro_meta.winRate).toFixed(1));
      const matchedSpell =
        dossier?.recommendedSpell ??
        (laneVal !== 'BAN'
          ? buildHeroPlan({
              hero,
              side: userSide,
              lane: laneVal,
              enemyHeroes: enemyLockedHeroList,
              allyHeroes: yourLockedHeroList,
            }).battleSpell
          : undefined);

      verifiedActions.push({
        heroId: hero.id,
        heroName: hero.name,
        lane: laneVal,
        roleTag: String(act.roleTag || (turnType === 'ban' ? 'Priority Ban' : 'AI Top Pick')),
        whyNow: String(act.whyNow || 'High-precision Patch 2.2.23 turn recommendation.'),
        spellOrCounterTip: String(act.spellOrCounterTip || 'Adapt spell/items to enemy CC & burst.'),
        projectedWinDeltaPct: dossier?.winDeltaPct,
        mplContestPct: mplC,
        mplWinRatePct: mplW,
        recommendedSpell: matchedSpell,
      });
      if (verifiedActions.length >= 5) break;
    }
    // Backfill up to 5 strictly verified open picks/bans if needed
    for (const fbAct of fallbackActions) {
      if (verifiedActions.length >= 5) break;
      if (fbAct.heroId && seenActionIds.has(fbAct.heroId)) continue;
      verifiedActions.push(fbAct);
    }

    // Recompute exact mathematical win trajectory for Gemini's #1 verified pick!
    const topVerified = verifiedActions[0];
    const topVerifiedDossier = topVerified?.heroId ? candidateDossierMap.get(topVerified.heroId) : null;
    const finalProjectedWinPct =
      turnType === 'pick' && turnOwner === 'you' && topVerifiedDossier
        ? topVerifiedDossier.simulatedWinPct
        : fallbackWinTrajectory.projectedWinPctAfterTopMove;
    const finalDeltaPct = Number((finalProjectedWinPct - currentWinRounded).toFixed(1));
    const finalStatus: AiDraftWinTrajectory['status'] =
      finalProjectedWinPct >= 53 || currentWinRounded >= 52.5
        ? 'WINNING_DRAFT'
        : currentWinRounded < 48
          ? 'BEHIND_MUST_COUNTER'
          : 'EVEN_PIVOT_NOW';

    const verifiedWinTrajectory: AiDraftWinTrajectory = {
      status: finalStatus,
      currentWinPct: currentWinRounded,
      projectedWinPctAfterTopMove: finalProjectedWinPct,
      winDeltaPct: finalDeltaPct,
      verdictHeadline:
        parsed.winTrajectory?.verdictHeadline || fallbackWinTrajectory.verdictHeadline,
      proTournamentSignal:
        parsed.winTrajectory?.proTournamentSignal || fallbackWinTrajectory.proTournamentSignal,
      comboAndSetupEdge:
        parsed.winTrajectory?.comboAndSetupEdge || fallbackWinTrajectory.comboAndSetupEdge,
      spellAndCounterCheck:
        parsed.winTrajectory?.spellAndCounterCheck || fallbackWinTrajectory.spellAndCounterCheck,
      mobilityAndRotationEdge:
        parsed.winTrajectory?.mobilityAndRotationEdge || fallbackWinTrajectory.mobilityAndRotationEdge,
      weakestScenarioToFix:
        parsed.winTrajectory?.weakestScenarioToFix || fallbackWinTrajectory.weakestScenarioToFix,
      criticalGaps: fallbackWinTrajectory.criticalGaps,
    };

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
        winTrajectory: verifiedWinTrajectory,
        banStrategy: verifiedBanStrategy,
        banTellIntel: banTellIntel.signals.length > 0 ? banTellIntel : undefined,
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
      notice: `Live AI paused (${sanitizeAiNoticeReason(msg)}) — showing Built-In MPL Draft Predictor.`,
    };
  }
}

/**
 * MULTIMODAL POST-GAME SCREENSHOT ANALYZER (BO3 / BO5 / BO7 Series Coach):
 * Reads 1-2 MLBB end-of-match screenshots (Equipment/KDA + Data/Damage %) via Gemini Vision
 * to extract next-game Respect-Bans, Draft Pivots, and Equipment Lessons!
 */
export async function analyzePostGameScreenshots(params: {
  gameNumber: number;
  userSide: TeamSide;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  heroes: Hero[];
  images: InlineImagePayload[];
  notes?: string;
  mapVariant?: MapVariantId;
  globalBanEnabled?: boolean;
  globalBannedHeroIds?: Set<string>;
}): Promise<{ data: SeriesGameAdaptation; notice?: string }> {
  const {
    gameNumber,
    userSide,
    blueSlots,
    redSlots,
    heroes,
    images,
    notes,
    mapVariant = 'healing_turtle',
    globalBanEnabled = false,
    globalBannedHeroIds,
  } = params;
  const mapOpt =
    SEASON42_MAP_OPTIONS.find((m) => m.id === mapVariant) ?? SEASON42_MAP_OPTIONS[0];
  const heroMap = new Map(heroes.map((h) => [h.id, h]));

  // When Global Ban (Fearless) is ON, all heroes from earlier games + this game are LOCKED OUT in Game N+1!
  const lockedOutNextGame = new Set<string>(globalBanEnabled ? globalBannedHeroIds ?? [] : []);
  if (globalBanEnabled) {
    for (const s of blueSlots) if (s.heroId) lockedOutNextGame.add(s.heroId);
    for (const s of redSlots) if (s.heroId) lockedOutNextGame.add(s.heroId);
  }

  const blueNames = blueSlots
    .map((s) => (s.heroId ? `${s.lane}: ${heroMap.get(s.heroId)?.name ?? s.heroId}` : null))
    .filter(Boolean)
    .join(', ');
  const redNames = redSlots
    .map((s) => (s.heroId ? `${s.lane}: ${heroMap.get(s.heroId)?.name ?? s.heroId}` : null))
    .filter(Boolean)
    .join(', ');

  const enemySlots = userSide === 'blue' ? redSlots : blueSlots;
  const defaultEnemyHero = enemySlots
    .map((s) => (s.heroId ? heroMap.get(s.heroId) ?? null : null))
    .find((h): h is Hero => Boolean(h));
  const fallbackBanHero = globalBanEnabled
    ? heroes.find(
        (h) =>
          !lockedOutNextGame.has(h.id) &&
          defaultEnemyHero &&
          h.lanes[0] === defaultEnemyHero.lanes[0]
      ) ?? null
    : defaultEnemyHero ?? null;

  const fallback: SeriesGameAdaptation = {
    gameNumber,
    winner: userSide,
    mapVariant,
    matchDuration: 'N/A',
    scoreline: 'Logged',
    enemyCarryThreat: defaultEnemyHero
      ? `${defaultEnemyHero.name} — track their early snowball & comfort priority.`
      : 'Review enemy MVP & top hero damage dealer from the scoreboard.',
    whyOutcomeHappened:
      notes?.trim() ||
      'Saved game result for series tracking. Upload Equipment + Data screenshots with Gemini Vision active for full automated scoreboard autopsy.',
    mustBanNextGameHeroIds: fallbackBanHero ? [fallbackBanHero.id] : [],
    mustBanNextGameNames: fallbackBanHero ? [fallbackBanHero.name] : [],
    draftPivotNextGame: globalBanEnabled
      ? 'Global Ban ON: Pinch the remaining open S-tier heroes in the enemy MVP’s role and exploit the weakest enemy lane from Game ' +
        gameNumber +
        '.'
      : 'Prioritize early wave-clear, anti-heal/penetration coverage, and counter-pick the enemy’s highest-damage carry.',
    itemBuildLesson:
      'Verify Anti-Heal (Dominance Ice / Sea Halberd / Glowing Wand) & Penetration (Malefic Roar / Divine Glaive) timing before 10:00.',
    modelUsed: 'Built-In Series Logger',
    analyzedAt: new Date().toISOString(),
  };

  if (images.length === 0) {
    return {
      data: fallback,
      notice: 'No screenshots attached — logged with built-in series notes.',
    };
  }

  const config = getSavedGeminiConfig();
  let hasServerKey = false;
  if (!config.apiKey) {
    const status = await checkServerCoachStatus();
    hasServerKey = status.serverKeyConfigured;
  }
  if (!config.apiKey && !hasServerKey) {
    return {
      data: fallback,
      notice: 'Configure Gemini API key to run live Vision screenshot analysis.',
    };
  }

  const prompt = `You are an MPL Championship Head Coach analyzing MLBB (Patch 2.2.23) post-match screenshot(s) after Game ${gameNumber} of a BO3/BO5/BO7 series.
Inspect EVERY detail visible in the attached Equipment/KDA and/or Data/Damage% screenshot(s): K/D/A, MVP/Gold medals, Hero Damage %, Turret Damage %, Damage Taken %, Teamfight Participation %, Match Duration, Kill Score, and exact Equipment/Items built by all 10 heroes!

CONTEXT:
- YOUR TEAM SIDE IN GAME ${gameNumber}: ${userSide.toUpperCase()}
- SEASON 42 ANNUAL MAP PLAYED IN GAME ${gameNumber}: ${mapOpt.name} (${mapOpt.quickMechanic}) — factor this map's realistic secondary impact into why the game snowballed (e.g., Golden Turret plate gold, Healing Turtle assists, Revealing Wisps vision denial, or Flying Cloud high-ground defense) and avoid over-banning a hero solely because of this map if Game ${gameNumber + 1} rolls a different map.
- BLUE ROSTER: ${blueNames || 'Read directly from screenshot'}
- RED ROSTER: ${redNames || 'Read directly from screenshot'}
- GLOBAL BAN (FEARLESS DRAFT) MODE: ${
    globalBanEnabled
      ? `ON — ALL heroes played in Game 1..${gameNumber} (${[...lockedOutNextGame]
          .map((id) => heroMap.get(id)?.name ?? id)
          .join(', ')}) are ALREADY LOCKED OUT for Game ${gameNumber + 1}! DO NOT put any locked-out hero in "mustBanNextGame"! Instead, read the enemy MVP's PLAYSTYLE/ROLE from the screenshot and put their top 2-3 STILL-OPEN replacement comfort heroes in "mustBanNextGame" to pinch their remaining pool, plus diagnose player weaknesses & item/macro lessons!`
      : `OFF — Heroes from Game ${gameNumber} CAN be picked again in Game ${gameNumber + 1}, so put the enemy carry/enabler who dominated Game ${gameNumber} in "mustBanNextGame" as Respect-Bans!`
  }
${notes?.trim() ? `- COACH NOTES: ${notes.trim()}` : ''}

Return ONLY valid JSON matching this exact schema (no markdown fences):
{
  "winner": "blue|red",
  "matchDuration": "e.g. 14:32",
  "scoreline": "e.g. 18-11",
  "enemyCarryThreat": "1 crisp sentence naming the enemy hero/player who carried or dealt top damage/impact (with exact KDA/Dmg% if visible).",
  "whyOutcomeHappened": "1-2 sharp sentences diagnosing WHY Game ${gameNumber} was won or lost based on the actual damage stats, tanking, deaths, and items in the screenshot.",
  "mustBanNextGame": ["Exact MLBB Hero Name 1", "Exact MLBB Hero Name 2"],
  "draftPivotNextGame": "1-2 sharp sentences on exact hero counters, lane priority, or comp adjustments to win Game ${gameNumber + 1}.",
  "itemBuildLesson": "1 crisp sentence on itemization mistakes or counter-items spotted on the equipment screen (e.g., late Anti-Heal, missing Athena/Radiant/Malefic Roar)."
}`;

  try {
    const res = await invokeCoachBackendOrDirect({
      prompt,
      model: config.model,
      customApiKey: config.apiKey,
      images,
    });
    if (!res.ok) throw new Error(res.error);

    const parsed = JSON.parse(stripJsonFence(res.text)) as Partial<{
      winner?: string;
      matchDuration?: string;
      scoreline?: string;
      enemyCarryThreat?: string;
      whyOutcomeHappened?: string;
      mustBanNextGame?: string[];
      draftPivotNextGame?: string;
      itemBuildLesson?: string;
    }>;

    // Resolve returned hero names cleanly against canonical 133 MLBB heroes
    // (When Global Ban is ON, strictly exclude heroes already locked out for Game N+1!)
    const resolvedIds: string[] = [];
    const resolvedNames: string[] = [];
    for (const rawName of Array.isArray(parsed.mustBanNextGame) ? parsed.mustBanNextGame : []) {
      const matched = resolveOpenHeroByName(String(rawName), heroes, lockedOutNextGame);
      if (matched && !resolvedIds.includes(matched.id)) {
        resolvedIds.push(matched.id);
        resolvedNames.push(matched.name);
      }
      if (resolvedIds.length >= 3) break;
    }

    const winner: TeamSide =
      parsed.winner?.toLowerCase() === 'red'
        ? 'red'
        : parsed.winner?.toLowerCase() === 'blue'
          ? 'blue'
          : fallback.winner;

    return {
      data: {
        gameNumber,
        winner,
        mapVariant,
        matchDuration: String(parsed.matchDuration || 'N/A'),
        scoreline: String(parsed.scoreline || 'Analyzed'),
        enemyCarryThreat: String(parsed.enemyCarryThreat || fallback.enemyCarryThreat),
        whyOutcomeHappened: String(parsed.whyOutcomeHappened || fallback.whyOutcomeHappened),
        mustBanNextGameHeroIds: resolvedIds,
        mustBanNextGameNames: resolvedNames,
        draftPivotNextGame: String(parsed.draftPivotNextGame || fallback.draftPivotNextGame),
        itemBuildLesson: String(parsed.itemBuildLesson || fallback.itemBuildLesson),
        modelUsed: res.modelUsed,
        analyzedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Vision analysis failed';
    return {
      data: fallback,
      notice: `Vision AI paused (${sanitizeAiNoticeReason(msg)}) — saved built-in series record.`,
    };
  }
}
