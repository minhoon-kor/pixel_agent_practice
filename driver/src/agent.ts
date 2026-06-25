import * as crypto from 'crypto';

import {
  decisionToTool,
  fallbackDecision,
  sanitizeDecision,
  type ActionDecision,
} from './actions.js';
import type { DriverAgentConfig, DriverConfig } from './config.js';
import { logAgent, logWarn } from './logger.js';
import { decideWithOpenRouter } from './openrouter.js';
import {
  appendToolTranscript,
  ensureSeedTranscript,
  postHook,
  readServerConfig,
  type PixelAgentsServerConfig,
} from './office.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitter(baseMs: number, jitterMs: number): number {
  return baseMs + Math.floor(Math.random() * jitterMs);
}

export class DriverAgent {
  private readonly sessionId = crypto.randomUUID();
  private readonly transcriptPath: string | null;
  private iteration = 0;
  private stopped = false;
  private server: PixelAgentsServerConfig;

  constructor(
    private readonly index: number,
    private readonly agent: DriverAgentConfig,
    private readonly config: DriverConfig,
  ) {
    this.server = readServerConfig();
    this.transcriptPath = config.writeJsonl
      ? ensureSeedTranscript(config.workspaceDir, this.sessionId, agent.name)
      : null;
  }

  stop(): void {
    this.stopped = true;
  }

  async run(): Promise<void> {
    await this.emitSessionStart();
    await this.emitStop();
    while (!this.stopped) {
      const decision = await this.decide();
      const tool = decisionToTool(this.agent.name, decision);
      if (!tool) {
        logAgent(this.index, `[${this.agent.name}] resting - ${decision.reason}`);
        await this.emitStop();
        await sleep(jitter(this.config.intervalMs, this.config.jitterMs));
        continue;
      }

      const toolId = `driver-${this.sessionId}-${this.iteration}`;
      logAgent(this.index, tool.logLine);
      await postHook(this.server, this.config.providerId, {
        session_id: this.sessionId,
        hook_event_name: 'PreToolUse',
        tool_name: tool.toolName,
        tool_input: tool.toolInput,
        cwd: this.config.workspaceDir,
      });

      if (this.transcriptPath) {
        appendToolTranscript(this.transcriptPath, toolId, tool.toolName, tool.toolInput);
      }

      await sleep(tool.durationMs);
      await postHook(this.server, this.config.providerId, {
        session_id: this.sessionId,
        hook_event_name: 'PostToolUse',
        cwd: this.config.workspaceDir,
      });
      await this.emitStop();
      await sleep(jitter(this.config.intervalMs, this.config.jitterMs));
    }
  }

  private async decide(): Promise<ActionDecision> {
    const fallback = fallbackDecision(this.iteration++);
    if (!this.config.openRouterApiKey) return fallback;
    try {
      const raw = await decideWithOpenRouter({
        apiKey: this.config.openRouterApiKey,
        model: this.agent.model,
        siteUrl: this.config.openRouterSiteUrl,
        siteName: this.config.openRouterSiteName,
        systemPrompt: this.agent.systemPrompt,
        agentName: this.agent.name,
        iteration: this.iteration,
      });
      return sanitizeDecision(raw, fallback);
    } catch (err) {
      logWarn(
        `[${this.agent.name}] OpenRouter failed; fallback action used: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return fallback;
    }
  }

  private async emitSessionStart(): Promise<void> {
    await postHook(this.server, this.config.providerId, {
      session_id: this.sessionId,
      hook_event_name: 'SessionStart',
      source: 'startup',
      cwd: this.config.workspaceDir,
      ...(this.transcriptPath ? { transcript_path: this.transcriptPath } : {}),
    });
  }

  private async emitStop(): Promise<void> {
    await postHook(this.server, this.config.providerId, {
      session_id: this.sessionId,
      hook_event_name: 'Stop',
      cwd: this.config.workspaceDir,
    });
  }
}
