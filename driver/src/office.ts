import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { getServerJsonPath } from './config.js';

export interface PixelAgentsServerConfig {
  port: number;
  token: string;
  pid: number;
  startedAt: number;
}

export interface HookPayload {
  session_id: string;
  hook_event_name: string;
  [key: string]: unknown;
}

export function normalizeProjectPath(absPath: string): string {
  return absPath.replace(/[^a-zA-Z0-9-]/g, '-');
}

export function readServerConfig(): PixelAgentsServerConfig {
  const filePath = getServerJsonPath();
  if (!fs.existsSync(filePath)) {
    throw new Error(`Pixel Agents server.json not found at ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as PixelAgentsServerConfig;
}

export function getTranscriptPath(workspaceDir: string, sessionId: string): string {
  const projectDir = path.join(os.homedir(), '.claude', 'projects', normalizeProjectPath(workspaceDir));
  return path.join(projectDir, `${sessionId}.jsonl`);
}

export function ensureSeedTranscript(workspaceDir: string, sessionId: string, agentName: string): string {
  const filePath = getTranscriptPath(workspaceDir, sessionId);
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(filePath)) {
    const seed = {
      type: 'assistant',
      message: {
        content: [
          {
            type: 'text',
            text: `${agentName} joined the Pixel Agents office.`,
          },
        ],
      },
    };
    fs.writeFileSync(filePath, `${JSON.stringify(seed)}\n`, 'utf-8');
  }
  return filePath;
}

export function appendToolTranscript(
  transcriptPath: string,
  toolId: string,
  toolName: string,
  toolInput: Record<string, unknown>,
): void {
  const assistant = {
    type: 'assistant',
    message: {
      content: [
        {
          type: 'tool_use',
          id: toolId,
          name: toolName,
          input: toolInput,
        },
      ],
    },
  };
  const user = {
    type: 'user',
    message: {
      content: [
        {
          type: 'tool_result',
          tool_use_id: toolId,
        },
      ],
    },
  };
  fs.appendFileSync(transcriptPath, `${JSON.stringify(assistant)}\n${JSON.stringify(user)}\n`, 'utf-8');
}

export async function postHook(
  server: PixelAgentsServerConfig,
  providerId: string,
  payload: HookPayload,
): Promise<void> {
  const response = await fetch(`http://127.0.0.1:${server.port}/api/hooks/${providerId}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${server.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Hook POST failed ${response.status}: ${await response.text()}`);
  }
}
