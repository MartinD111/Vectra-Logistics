import { apiFetch } from './client';

// ── Types ──────────────────────────────────────────────────────────────────

export type AiProvider = 'openai' | 'gemini' | 'local';

/** Public config — never includes the api key. `hasApiKey` reflects whether one is stored. */
export interface AiConfigPublic {
  provider: AiProvider;
  model: string | null;
  hasApiKey: boolean;
  localEndpoint: string | null;
  localModel: string | null;
  updatedAt: string | null;
}

export interface SaveAiConfigDto {
  provider: AiProvider;
  model?: string;
  /** Omit/empty to keep the existing stored key. Cloud providers only. */
  apiKey?: string;
  localEndpoint?: string;
  localModel?: string;
}

export interface AiCompleteRequest {
  prompt: string;
  system?: string;
  json?: boolean;
  maxTokens?: number;
  /** Optional generation constraint for the local JSON transport only. */
  localJsonSchema?: Record<string, unknown>;
}

export interface AiCompletion {
  text: string;
  provider: AiProvider;
  model: string;
}

// ── API ────────────────────────────────────────────────────────────────────

const BASE = '/api/v1/ai';

export interface AiTranslation {
  translated: string;
  target_lang: string;
  /** True when no cloud provider is configured and a placeholder translation was returned. */
  demo: boolean;
}

export const aiApi = {
  getConfig:  ()                       => apiFetch<AiConfigPublic>(`${BASE}/config`),
  saveConfig: (dto: SaveAiConfigDto)   => apiFetch<AiConfigPublic>(`${BASE}/config`, 'POST', dto),
  /** Cloud completion proxied through the backend (key stays server-side). */
  complete:   ({ localJsonSchema: _local, ...req }: AiCompleteRequest, options: { signal?: AbortSignal } = {}) =>
    apiFetch<AiCompletion>(`${BASE}/complete`, 'POST', req, options),
  /** Chat auto-translate; demo-marked fallback when no cloud provider is set. */
  translate:  (text: string, targetLang: string) =>
    apiFetch<AiTranslation>(`${BASE}/translate`, 'POST', { text, target_lang: targetLang }),
};

// ── Local (Ollama-compatible) direct-from-browser completion ────────────────
//
// The backend cannot reach a model running on the user's machine/LAN, so local
// completions go straight from the browser to the configured endpoint. Uses the
// Ollama OpenAI-compatible /v1/chat/completions surface (also served by LM
// Studio, llama.cpp server, etc.).

export async function completeLocal(
  endpoint: string,
  model: string,
  req: AiCompleteRequest,
  options: { signal?: AbortSignal } = {},
): Promise<AiCompletion> {
  const base = endpoint.replace(/\/+$/, '');
  const disableReasoning = req.json && /^(?:qwen3|gemma4)(?::|$)/i.test(model);
  const format = disableReasoning && req.localJsonSchema
    ? { type: 'json_schema', json_schema: { name: 'patch', strict: true, schema: req.localJsonSchema } }
    : { type: 'json_object' };
  const messages: { role: string; content: string }[] = [];
  if (req.system) messages.push({ role: 'system', content: req.system });
  messages.push({ role: 'user', content: req.prompt });

  const res = await fetch(`${base}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: options.signal,
    body: JSON.stringify({
      model,
      messages,
      stream: false,
      // Local reasoning models (Qwen3, Gemma4) can spend the token/time budget on internal reasoning before emitting JSON.
      ...(disableReasoning ? { reasoning_effort: 'none', temperature: 0 } : {}),
      ...(req.json ? { response_format: format } : {}),
      ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
    }),
  });
  if (!res.ok) {
    let message = `Local model request failed (${res.status})`;
    try {
      const payload = await res.json();
      if (payload?.error?.message) message = payload.error.message;
      else if (typeof payload?.error === 'string') message = payload.error;
    } catch { /* keep generic */ }
    throw new Error(message);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content ?? '';
  return { text, provider: 'local', model };
}
