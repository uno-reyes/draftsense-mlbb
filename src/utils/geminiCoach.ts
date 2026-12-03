import type {
  DeepCoachResponse,
  DraftAnalysisResult,
  DraftSlot,
  Hero,
  RankBracket,
  TacticalReportData,
} from '../types/draft';
import { generateBuiltInDeepCoach } from './tacticalEngine';

const STORAGE_KEY_API = 'draftsense_gemini_api_key';
const STORAGE_KEY_MODEL = 'draftsense_gemini_model';

export const DEFAULT_GEMINI_MODEL =
  (import.meta.env.VITE_GEMINI_MODEL as string | undefined) || 'gemini-3.5-flash-lite';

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
  const envKey = (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim() || '';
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
