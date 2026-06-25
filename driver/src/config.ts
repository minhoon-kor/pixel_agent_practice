import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export interface DriverAgentConfig {
  name: string;
  model: string;
  systemPrompt: string;
}

export interface DriverConfig {
  agents: DriverAgentConfig[];
  intervalMs: number;
  jitterMs: number;
  workspaceDir: string;
  providerId: string;
  writeJsonl: boolean;
  openRouterApiKey?: string;
  openRouterSiteUrl?: string;
  openRouterSiteName?: string;
}

function numberFromEnv(name: string, fallback: number): number {
  const value = process.env[name];
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function unquoteEnvValue(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function loadDotEnv(envPath = path.join(process.cwd(), '.env')): void {
  if (!fs.existsSync(envPath)) return;

  const contents = fs.readFileSync(envPath, 'utf8');
  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;

    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    process.env[key] = unquoteEnvValue(rawValue);
  }
}

export function loadConfig(): DriverConfig {
  loadDotEnv();

  return {
    agents: [
      {
        name: 'Kim',
        model: process.env['OPENROUTER_MODEL_1'] ?? 'meta-llama/llama-3.2-3b-instruct',
        systemPrompt: 'You are a careful office analyst. Prefer reading before acting.',
      },
      {
        name: 'Park',
        model: process.env['OPENROUTER_MODEL_2'] ?? 'qwen/qwen-2.5-7b-instruct',
        systemPrompt: 'You are a practical engineer. Prefer editing and validating.',
      },
      {
        name: 'Lee',
        model: process.env['OPENROUTER_MODEL_3'] ?? 'google/gemma-3-4b-it',
        systemPrompt: 'You are a calm operator. Prefer commands only when useful.',
      },
    ],
    intervalMs: numberFromEnv('PIXEL_AGENTS_DRIVER_INTERVAL_MS', 1800),
    jitterMs: numberFromEnv('PIXEL_AGENTS_DRIVER_JITTER_MS', 700),
    workspaceDir: process.env['PIXEL_AGENTS_DRIVER_WORKSPACE'] ?? process.cwd(),
    providerId: process.env['PIXEL_AGENTS_DRIVER_PROVIDER_ID'] ?? 'openrouter',
    writeJsonl: process.env['PIXEL_AGENTS_DRIVER_JSONL'] === '1',
    openRouterApiKey: process.env['OPENROUTER_API_KEY'],
    openRouterSiteUrl: process.env['OPENROUTER_SITE_URL'] ?? 'http://localhost:3100',
    openRouterSiteName: process.env['OPENROUTER_SITE_NAME'] ?? 'Pixel Agents Driver',
  };
}

export function getServerJsonPath(): string {
  return path.join(os.homedir(), '.pixel-agents', 'server.json');
}
