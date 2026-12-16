import { metric } from '@vercel/functions';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

const ALLOWED_MODELS = new Set([
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
]);

const FALLBACK_MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
];

function sanitizeModel(raw?: string): string {
  const m = (raw || '').trim();
  if (ALLOWED_MODELS.has(m)) return m;
  return DEFAULT_MODEL;
}

interface GeminiApiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function getServerApiKeys(): string[] {
  const keys: string[] = [];
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEY_2,
    process.env.GEMINI_API_KEY_3,
    ...(process.env.GEMINI_API_KEYS ? process.env.GEMINI_API_KEYS.split(',') : []),
  ];
  for (const raw of candidates) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (trimmed && !keys.includes(trimmed)) {
      keys.push(trimmed);
    }
  }
  return keys;
}

interface InlineImagePart {
  mimeType: string;
  data: string;
}

async function callSingleEndpoint(params: {
  endpoint: string;
  model: string;
  prompt: string;
  images?: InlineImagePart[];
  temperature: number;
  jsonMode: boolean;
}): Promise<{ ok: true; text: string; modelUsed: string } | { ok: false; status: number; message: string }> {
  const parts: Array<{ text: string } | { inlineData: InlineImagePart }> = [
    { text: params.prompt },
    ...(params.images ?? []).map((img) => ({
      inlineData: {
        mimeType: img.mimeType,
        data: img.data,
      },
    })),
  ];

  const res = await fetch(params.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: params.temperature,
        ...(params.jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    }),
  });

  let payload: GeminiApiResponse | null = null;
  try {
    payload = (await res.json()) as GeminiApiResponse;
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const errMsg = payload?.error?.message || `HTTP ${res.status} from Gemini API`;
    return { ok: false, status: res.status, message: errMsg };
  }

  const text =
    payload?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim() || '';

  if (!text) {
    return { ok: false, status: 502, message: 'Empty response text returned by Gemini API' };
  }

  return { ok: true, text, modelUsed: params.model };
}

async function callGeminiModel(params: {
  apiKey: string;
  model: string;
  prompt: string;
  images?: InlineImagePart[];
  temperature: number;
  jsonMode: boolean;
}): Promise<{ ok: true; text: string; modelUsed: string } | { ok: false; status: number; message: string }> {
  const encodedModel = encodeURIComponent(params.model);
  const encodedKey = encodeURIComponent(params.apiKey);
  const isVertexExpressKey = params.apiKey.startsWith('AQ.');

  const primaryEndpoint = isVertexExpressKey
    ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodedModel}:generateContent?key=${encodedKey}`
    : `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent?key=${encodedKey}`;

  const primaryRes = await callSingleEndpoint({
    endpoint: primaryEndpoint,
    model: params.model,
    prompt: params.prompt,
    images: params.images,
    temperature: params.temperature,
    jsonMode: params.jsonMode,
  });

  if (primaryRes.ok || !isVertexExpressKey) {
    return primaryRes;
  }

  // Fallback for AQ.* keys in case a model alias is served via the standard Gemini endpoint
  const altEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent?key=${encodedKey}`;
  const altRes = await callSingleEndpoint({
    endpoint: altEndpoint,
    model: params.model,
    prompt: params.prompt,
    images: params.images,
    temperature: params.temperature,
    jsonMode: params.jsonMode,
  });
  return altRes.ok ? altRes : primaryRes;
}

export async function GET(): Promise<Response> {
  const serverKeys = getServerApiKeys();
  const serverKeyConfigured = serverKeys.length > 0;
  return Response.json(
    {
      ok: true,
      serverKeyConfigured,
      serverKeyCount: serverKeys.length,
      defaultModel: DEFAULT_MODEL,
      availableModels: Array.from(ALLOWED_MODELS),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  let mode: 'test' | 'coach' = 'coach';
  let outcome: 'success' | 'bad_request' | 'no_key' | 'upstream_error' = 'upstream_error';

  try {
    const body = (await request.json().catch(() => null)) as {
      prompt?: string;
      model?: string;
      apiKey?: string;
      testOnly?: boolean;
      images?: InlineImagePart[];
    } | null;

    if (!body) {
      outcome = 'bad_request';
      return Response.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }

    // Validate optional multimodal screenshots (up to 2 compressed images for Post-Game Equipment/Data analysis)
    const sanitizedImages: InlineImagePart[] = [];
    if (Array.isArray(body.images)) {
      const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
      for (const img of body.images.slice(0, 2)) {
        if (
          img &&
          typeof img.mimeType === 'string' &&
          ALLOWED_MIMES.has(img.mimeType) &&
          typeof img.data === 'string' &&
          img.data.length > 0 &&
          img.data.length <= 2_500_000
        ) {
          sanitizedImages.push({ mimeType: img.mimeType, data: img.data });
        }
      }
    }

    mode = body.testOnly ? 'test' : 'coach';
    const customKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const serverKeys = getServerApiKeys();
    const keysToTry = customKey
      ? body.testOnly
        ? [customKey]
        : Array.from(new Set([customKey, ...serverKeys]))
      : serverKeys;

    if (keysToTry.length === 0) {
      outcome = 'no_key';
      return Response.json(
        {
          ok: false,
          error: 'No Gemini API key configured. Paste your Gemini API key in AI API Key Settings.',
        },
        { status: 400 }
      );
    }

    const requestedModel = sanitizeModel(body.model);
    const prompt = body.testOnly
      ? 'Return ONLY a compact JSON object with {"ok":true,"status":"connected"}'
      : typeof body.prompt === 'string'
        ? body.prompt.trim()
        : '';

    if (!prompt || prompt.length > 24000) {
      outcome = 'bad_request';
      return Response.json(
        { ok: false, error: 'Prompt is required and must be under 24,000 characters.' },
        { status: 400 }
      );
    }

    const candidates = Array.from(new Set([requestedModel, ...FALLBACK_MODELS]));
    let lastError = 'Gemini API request failed.';
    let lastStatus = 502;

    for (let keyIdx = 0; keyIdx < keysToTry.length; keyIdx++) {
      const activeKey = keysToTry[keyIdx];
      for (const candidateModel of candidates) {
        const result = await callGeminiModel({
          apiKey: activeKey,
          model: candidateModel,
          prompt,
          images: sanitizedImages.length > 0 ? sanitizedImages : undefined,
          temperature: body.testOnly ? 0 : 0.4,
          jsonMode: true,
        });

        if (result.ok) {
          outcome = 'success';
          const durationMs = Math.round(performance.now() - startedAt);
          return Response.json(
            {
              ok: true,
              text: result.text,
              modelUsed: result.modelUsed,
              usedServerKey: !customKey && serverKeys.length > 0,
              serverKeySlot: !customKey ? keyIdx + 1 : undefined,
              latencyMs: durationMs,
            },
            { headers: { 'Cache-Control': 'no-store' } }
          );
        }

        lastError = result.message;
        lastStatus = result.status;

        // If this key is unauthorized/unbilled/invalid (401/403 or invalid key), immediately fail over to the next key!
        // Note: on 429 (per-model rate limit), keep trying other fallback models on the SAME key first since each model has its own free-tier quota bucket!
        if (
          result.status === 401 ||
          result.status === 403 ||
          (result.status === 400 && /api key|invalid/i.test(result.message))
        ) {
          break;
        }
      }
    }

    console.error('[api/coach] Gemini upstream error:', lastStatus, lastError);
    outcome = 'upstream_error';
    const friendlyError =
      /requires billing|billing to be enabled/i.test(lastError)
        ? 'Free Gemini quota temporarily busy (backup key requires billing) — using Built-In Precision Engine.'
        : lastStatus === 429
          ? 'Free Gemini rate limit reached — using Built-In Precision Engine.'
          : lastError;
    return Response.json(
      { ok: false, error: friendlyError, status: lastStatus },
      { status: lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    console.error('[api/coach] Unhandled error:', message);
    outcome = 'upstream_error';
    return Response.json({ ok: false, error: message }, { status: 500 });
  } finally {
    const durationMs = Math.round(performance.now() - startedAt);
    metric('ai_coach.requests', 1, { outcome, mode });
    metric('ai_coach.duration_ms', durationMs, { outcome, mode });
  }
}
