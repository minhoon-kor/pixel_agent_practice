import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { HOOK_SCRIPTS_DIR } from '../../../constants.js';
import { CODEX_HOOK_EVENTS, CODEX_HOOK_SCRIPT_NAME } from './constants.js';

const HOOK_SCRIPT_MARKER = CODEX_HOOK_SCRIPT_NAME;

interface CodexHookHandler {
  type: 'command';
  command: string;
  commandWindows?: string;
  timeout?: number;
  statusMessage?: string;
}

interface CodexHookGroup {
  matcher?: string;
  hooks: CodexHookHandler[];
}

interface CodexHooksJson {
  hooks?: Record<string, CodexHookGroup[]>;
}

function getCodexHooksPath(): string {
  return path.join(os.homedir(), '.codex', 'hooks.json');
}

function getHookScriptPath(): string {
  return path.join(os.homedir(), HOOK_SCRIPTS_DIR, CODEX_HOOK_SCRIPT_NAME);
}

function readCodexHooks(): CodexHooksJson {
  const hooksPath = getCodexHooksPath();
  if (!fs.existsSync(hooksPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(hooksPath, 'utf-8')) as CodexHooksJson;
  } catch (e) {
    console.error(`[Pixel Agents] Failed to read Codex hooks.json: ${e}`);
    return {};
  }
}

function writeCodexHooks(settings: CodexHooksJson): void {
  const hooksPath = getCodexHooksPath();
  const dir = path.dirname(hooksPath);
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    fs.writeFileSync(hooksPath, JSON.stringify(settings, null, 2), 'utf-8');
  } catch (e) {
    console.error(`[Pixel Agents] Failed to write Codex hooks.json: ${e}`);
  }
}

function shellQuote(value: string): string {
  return `"${value.replace(/"/g, '\\"')}"`;
}

function buildHookCommand(eventName: string): string {
  return `node ${shellQuote(getHookScriptPath())} ${shellQuote(eventName)}`;
}

function isOurHookHandler(handler: CodexHookHandler): boolean {
  const command = `${handler.command ?? ''} ${handler.commandWindows ?? ''}`;
  return command.includes(HOOK_SCRIPT_MARKER);
}

function makeHookGroup(eventName: string): CodexHookGroup {
  return {
    matcher: '*',
    hooks: [
      {
        type: 'command',
        command: buildHookCommand(eventName),
        commandWindows: buildHookCommand(eventName),
        timeout: 5,
        statusMessage: 'Updating Pixel Agents',
      },
    ],
  };
}

export function installHooks(): void {
  const settings = readCodexHooks();
  settings.hooks ??= {};

  let changed = false;
  for (const event of CODEX_HOOK_EVENTS) {
    const groups = settings.hooks[event] ?? [];
    const hasEntry = groups.some((group) => group.hooks.some(isOurHookHandler));
    if (!hasEntry) {
      groups.push(makeHookGroup(event));
      settings.hooks[event] = groups;
      changed = true;
    }
  }

  if (changed) {
    writeCodexHooks(settings);
    console.log('[Pixel Agents] Codex hooks installed in ~/.codex/hooks.json');
  }
}

export function uninstallHooks(): void {
  const settings = readCodexHooks();
  if (!settings.hooks) return;

  let changed = false;
  for (const event of Object.keys(settings.hooks)) {
    const groups = settings.hooks[event];
    const nextGroups = groups
      .map((group) => ({
        ...group,
        hooks: group.hooks.filter((handler) => !isOurHookHandler(handler)),
      }))
      .filter((group) => group.hooks.length > 0);
    if (nextGroups.length !== groups.length || nextGroups.some((group, i) => group !== groups[i])) {
      changed = true;
      if (nextGroups.length > 0) {
        settings.hooks[event] = nextGroups;
      } else {
        delete settings.hooks[event];
      }
    }
  }

  if (Object.keys(settings.hooks).length === 0) {
    delete settings.hooks;
  }
  if (changed) {
    writeCodexHooks(settings);
    console.log('[Pixel Agents] Codex hooks removed from ~/.codex/hooks.json');
  }
}

export function areHooksInstalled(): boolean {
  const settings = readCodexHooks();
  if (!settings.hooks) return false;
  return CODEX_HOOK_EVENTS.every((event) =>
    (settings.hooks?.[event] ?? []).some((group) => group.hooks.some(isOurHookHandler)),
  );
}

export function copyHookScript(extensionPath: string): void {
  const srcFromExtensionRoot = path.join(extensionPath, 'dist', 'hooks', CODEX_HOOK_SCRIPT_NAME);
  const srcFromDistRoot = path.join(extensionPath, 'hooks', CODEX_HOOK_SCRIPT_NAME);
  const src = fs.existsSync(srcFromExtensionRoot) ? srcFromExtensionRoot : srcFromDistRoot;
  const dst = getHookScriptPath();
  const dstDir = path.dirname(dst);

  try {
    if (!fs.existsSync(dstDir)) {
      fs.mkdirSync(dstDir, { recursive: true, mode: 0o700 });
    }
    if (!fs.existsSync(src)) {
      console.warn(`[Pixel Agents] Codex hook script not found at ${src}`);
      return;
    }
    fs.copyFileSync(src, dst);
    fs.chmodSync(dst, 0o700);
    console.log(`[Pixel Agents] Codex hook script installed at ${dst}`);
  } catch (e) {
    console.error(`[Pixel Agents] Failed to copy Codex hook script: ${e}`);
  }
}
