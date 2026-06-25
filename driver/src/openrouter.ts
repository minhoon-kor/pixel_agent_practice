import type { ActionDecision } from './actions.js';

interface OpenRouterMessage {
  role: 'system' | 'user';
  content: string;
}

interface OpenRouterResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

export interface OpenRouterOptions {
  apiKey: string;
  model: string;
  siteUrl?: string;
  siteName?: string;
  systemPrompt: string;
  agentName: string;
  iteration: number;
}

function extractJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const match = /\{[\s\S]*\}/.exec(text);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

export async function decideWithOpenRouter(options: OpenRouterOptions): Promise<unknown> {
  const messages: OpenRouterMessage[] = [
    {
      role: 'system',
      content:
        `${options.systemPrompt}\n` +
        'Return only compact JSON with action, target, and reason. ' +
        'Allowed action values: read, write, run, rest.',
    },
    {
      role: 'user',
      content:
        `Agent ${options.agentName}, choose your next office task. ` +
        `Iteration: ${options.iteration}. ` +
        'Use this exact JSON shape: {"action":"read|write|run|rest","target":"file or area","reason":"short reason"}',
    },
  ];

  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
      ...(options.siteUrl ? { 'HTTP-Referer': options.siteUrl } : {}),
      ...(options.siteName ? { 'X-OpenRouter-Title': options.siteName } : {}),
    },
    body: JSON.stringify({
      model: options.model,
      messages,
      temperature: 0.4,
      max_tokens: 120,
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenRouter ${response.status}: ${await response.text()}`);
  }

  const json = (await response.json()) as OpenRouterResponse;
  const content = json.choices?.[0]?.message?.content;
  if (!content) return null;
  return extractJson(content) as ActionDecision | null;
}
