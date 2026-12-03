import { metric } from '@vercel/functions';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

const ALLOWED_MODELS = new Set([
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
]);

const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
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

async function callGeminiModel(params: {
  apiKey: string;
  model: string;
  prompt: string;
  temperature: number;
  jsonMode: boolean;
}): Promise<{ ok: true; text: string; modelUsed: string } | { ok: false; status: number; message: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.model
  )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: params.prompt }] }],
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

export async function GET(): Promise<Response> {
  const serverKeyConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  return Response.json(
    {
      ok: true,
      serverKeyConfigured,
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
    } | null;

    if (!body) {
      outcome = 'bad_request';
      return Response.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }

    mode = body.testOnly ? 'test' : 'coach';
    const customKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const serverKey = process.env.GEMINI_API_KEY?.trim() || '';
    const activeKey = customKey || serverKey;

    if (!activeKey) {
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

    for (const candidateModel of candidates) {
      const result = await callGeminiModel({
        apiKey: activeKey,
        model: candidateModel,
        prompt,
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
            usedServerKey: !customKey && Boolean(serverKey),
            latencyMs: durationMs,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      lastError = result.message;
      lastStatus = result.status;

      // Immediately stop on invalid API key (400/401/403) instead of burning fallback calls
      if (
        result.status === 401 ||
        result.status === 403 ||
        (result.status === 400 && /api key|invalid/i.test(result.message))
      ) {
        break;
      }
    }

    console.error('[api/coach] Gemini upstream error:', lastStatus, lastError);
    outcome = 'upstream_error';
    return Response.json(
      { ok: false, error: lastError, status: lastStatus },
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
