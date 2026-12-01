import 'server-only';
import type { Tx } from '../db';
import { getCredential, getSettings } from '../settings';

export class AiNotConfiguredError extends Error {
  constructor(provider: string) {
    super(`No API key is configured for ${provider === 'openai' ? 'OpenAI' : 'Anthropic Claude'}. Add one in Settings → AI provider.`);
  }
}

export interface AiClient {
  provider: 'anthropic' | 'openai';
  model: string;
  /** Returns parsed JSON produced by the model. Throws on API errors or invalid JSON. */
  json<T = any>(system: string, user: string, opts?: { maxTokens?: number; temperature?: number }): Promise<{ data: T; raw: string }>;
}

/** Provider-independent AI client built from the user's settings (key stored encrypted, or env var). */
export async function getAiClient(tx: Tx, userId: string): Promise<AiClient> {
  const settings = await getSettings(tx, userId);
  const provider = settings.ai.provider;
  const key = await getCredential(tx, userId, provider);
  if (!key) throw new AiNotConfiguredError(provider);
  const model = provider === 'anthropic' ? settings.ai.anthropicModel : settings.ai.openaiModel;
  return provider === 'anthropic' ? anthropicClient(key, model) : openaiClient(key, model);
}

export async function isAiConfigured(tx: Tx, userId: string): Promise<{ configured: boolean; provider: string; model: string }> {
  const settings = await getSettings(tx, userId);
  const provider = settings.ai.provider;
  const key = await getCredential(tx, userId, provider);
  return { configured: Boolean(key), provider, model: provider === 'anthropic' ? settings.ai.anthropicModel : settings.ai.openaiModel };
}

function anthropicClient(apiKey: string, model: string): AiClient {
  return {
    provider: 'anthropic',
    model,
    async json(system, user, opts) {
      const res = await fetch(`${(process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '')}/v1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model,
          max_tokens: opts?.maxTokens ?? 2500,
          temperature: opts?.temperature ?? 0.4,
          system: `${system}\n\nRespond with a single valid JSON object only. No markdown fences, no commentary.`,
          messages: [{ role: 'user', content: user }],
        }),
        signal: AbortSignal.timeout(120_000),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`Anthropic API error ${res.status}: ${body?.error?.message ?? 'unknown error'}`);
      const raw = (body.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
      return { data: parseJson(raw), raw };
    },
  };
}

function openaiClient(apiKey: string, model: string): AiClient {
  return {
    provider: 'openai',
    model,
    async json(system, user, opts) {
      const res = await fetch(`${(process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          max_tokens: opts?.maxTokens ?? 2500,
          temperature: opts?.temperature ?? 0.4,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: `${system}\n\nRespond with a single valid JSON object only.` },
            { role: 'user', content: user },
          ],
        }),
        signal: AbortSignal.timeout(120_000),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`OpenAI API error ${res.status}: ${body?.error?.message ?? 'unknown error'}`);
      const raw = body.choices?.[0]?.message?.content ?? '';
      return { data: parseJson(raw), raw };
    },
  };
}

export function parseJson(raw: string): any {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error('The AI response was not valid JSON');
  }
}
