import * as path from 'path';

import type { AgentEvent, HookProvider } from '../../../../../core/src/provider.js';
import { BASH_COMMAND_DISPLAY_MAX_LENGTH } from '../../../constants.js';
import {
  areHooksInstalled as installerAreHooksInstalled,
  installHooks as installerInstallHooks,
  uninstallHooks as installerUninstallHooks,
} from './codexHookInstaller.js';
import { CODEX_TERMINAL_NAME_PREFIX } from './constants.js';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function getString(raw: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return undefined;
}

function getTool(raw: Record<string, unknown>): { name: string; input: Record<string, unknown> } {
  const tool = asRecord(raw.tool);
  const name =
    getString(raw, ['tool_name', 'toolName', 'tool']) ??
    getString(tool, ['name', 'tool_name', 'toolName']) ??
    '';
  const input =
    asRecord(raw.tool_input).constructor === Object && Object.keys(asRecord(raw.tool_input)).length
      ? asRecord(raw.tool_input)
      : Object.keys(asRecord(raw.toolInput)).length
        ? asRecord(raw.toolInput)
        : Object.keys(asRecord(raw.input)).length
          ? asRecord(raw.input)
          : asRecord(tool.input);
  return { name, input };
}

function normalizeEventName(raw: Record<string, unknown>): string | undefined {
  return getString(raw, ['hook_event_name', 'hookEventName', 'event_name', 'eventName', 'event']);
}

function normalizeSessionId(raw: Record<string, unknown>): string | undefined {
  return getString(raw, [
    'session_id',
    'sessionId',
    'thread_id',
    'threadId',
    'conversation_id',
    'conversationId',
  ]);
}

export function formatToolStatus(toolName: string, input?: unknown): string {
  const inp = asRecord(input);
  const base = (p: unknown) => (typeof p === 'string' ? path.basename(p) : '');
  switch (toolName) {
    case 'shell_command':
    case 'Bash':
    case 'bash':
    case 'exec': {
      const cmd = String(inp.command ?? inp.cmd ?? '');
      return cmd
        ? `Running: ${cmd.length > BASH_COMMAND_DISPLAY_MAX_LENGTH ? cmd.slice(0, BASH_COMMAND_DISPLAY_MAX_LENGTH) + '\u2026' : cmd}`
        : 'Running command';
    }
    case 'apply_patch':
    case 'Edit':
    case 'Write':
      return 'Editing files';
    case 'read_file':
    case 'Read':
      return `Reading ${base(inp.path ?? inp.file_path)}`;
    case 'list_files':
    case 'rg':
    case 'grep':
      return 'Searching files';
    case 'web_search':
      return 'Searching the web';
    case 'view_image':
      return 'Viewing image';
    default:
      if (toolName.startsWith('mcp__')) return `Using ${toolName.split('__').slice(-1)[0]}`;
      return toolName ? `Using ${toolName}` : 'Working';
  }
}

function normalizeHookEvent(
  raw: Record<string, unknown>,
): { sessionId: string; event: AgentEvent } | null {
  const eventName = normalizeEventName(raw);
  const sessionId = normalizeSessionId(raw);
  if (!eventName || !sessionId) return null;

  switch (eventName) {
    case 'PreToolUse': {
      const { name, input } = getTool(raw);
      return {
        sessionId,
        event: {
          kind: 'toolStart',
          toolId: `hook-${Date.now()}`,
          toolName: name,
          input,
          runInBackground: input.run_in_background === true || input.runInBackground === true,
        },
      };
    }

    case 'PostToolUse':
      return { sessionId, event: { kind: 'toolEnd', toolId: 'current' } };

    case 'Stop':
      return { sessionId, event: { kind: 'turnEnd' } };

    case 'PermissionRequest':
      return { sessionId, event: { kind: 'permissionRequest' } };

    case 'SessionStart':
      return {
        sessionId,
        event: {
          kind: 'sessionStart',
          source: getString(raw, ['source', 'start_source', 'startSource']),
          // Codex session JSONL has a different shape from Claude, so treat Codex
          // as hooks-only for now even if a transcript path is present.
          cwd: getString(raw, ['cwd', 'working_dir', 'workingDir']),
        },
      };

    case 'SessionEnd':
      return {
        sessionId,
        event: {
          kind: 'sessionEnd',
          reason: getString(raw, ['reason']),
        },
      };

    case 'SubagentStart': {
      const agentType = getString(raw, ['agent_type', 'agentType', 'subagent_type']) ?? 'subagent';
      return {
        sessionId,
        event: {
          kind: 'subagentStart',
          parentToolId: 'current',
          toolId: `hook-sub-${agentType}-${Date.now()}`,
          toolName: agentType,
          input: raw,
        },
      };
    }

    case 'SubagentStop':
      return {
        sessionId,
        event: { kind: 'subagentEnd', parentToolId: 'current', toolId: 'current' },
      };

    case 'UserPromptSubmit':
    default:
      return null;
  }
}

function installHooks(_serverUrl: string, _authToken: string): Promise<void> {
  installerInstallHooks();
  return Promise.resolve();
}

function uninstallHooks(): Promise<void> {
  installerUninstallHooks();
  return Promise.resolve();
}

function areHooksInstalled(): Promise<boolean> {
  return Promise.resolve(installerAreHooksInstalled());
}

function buildLaunchCommand(
  _sessionId: string,
  cwd: string,
  opts?: { bypassPermissions?: boolean },
): { command: string; args: string[]; env?: Record<string, string> } {
  const args = ['--no-alt-screen', '--dangerously-bypass-hook-trust'];
  if (opts?.bypassPermissions) args.push('--dangerously-bypass-approvals-and-sandbox');
  return { command: 'codex', args, env: { PWD: cwd } };
}

export const codexProvider: HookProvider = {
  kind: 'hook',
  id: 'codex',
  displayName: 'Codex',
  protocolVersion: 1,

  normalizeHookEvent,
  installHooks,
  uninstallHooks,
  areHooksInstalled,

  formatToolStatus,
  permissionExemptTools: new Set(['read_file', 'list_files', 'Read', 'Grep', 'Glob']),
  subagentToolNames: new Set(['Task', 'Agent', 'subagent']),
  readingTools: new Set(['read_file', 'list_files', 'rg', 'grep', 'Read', 'Grep', 'Glob']),
  terminalNamePrefix: CODEX_TERMINAL_NAME_PREFIX,
  buildLaunchCommand,
};
