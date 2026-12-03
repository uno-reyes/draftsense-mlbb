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
  (import.meta.env.VITE_GEMINI_MODEL as string | undefined) || 'gemini-2.5-flash';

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
    model: localModel || DEFAULT_GEMINI_MODEL,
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
    if (model.trim()) {
      localStorage.setItem(STORAGE_KEY_MODEL, model.trim());
    }
  } catch {
    // ignore storage errors
  }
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

  // Instant built-in tactical breakdown if no Gemini API key is configured
  if (!config.apiKey) {
    return {
      data: generateBuiltInDeepCoach(blueSlots, redSlots, heroes, analysis, report, bracket),
      fallbackNotice:
        'Using Built-In Tactical Coach Engine (add a Gemini API key in AI Settings or .env for live LLM coaching).',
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

  const prompt = `You are a championship MPL / M-Series Mobile Legends: Bang Bang (MLBB) Head Coach and Draft Analyst.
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
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey: config.apiKey });
    const response = await ai.models.generateContent({
      model: config.model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.4,
      },
    });

    const rawText = response.text?.trim() ?? '';
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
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
        modelUsed: config.model,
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
