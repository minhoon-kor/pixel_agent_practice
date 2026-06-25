/**
 * Provider registry: exports all bundled providers and resolves the active one.
 */

import { execFileSync } from 'child_process';

import type { HookProvider } from '../../../core/src/provider.js';
import { claudeProvider } from './hook/claude/claude.js';
import { copyHookScript as copyClaudeHookScript } from './hook/claude/claudeHookInstaller.js';
import { codexProvider } from './hook/codex/codex.js';
import { copyHookScript as copyCodexHookScript } from './hook/codex/codexHookInstaller.js';

export { claudeProvider } from './hook/claude/claude.js';
export { codexProvider } from './hook/codex/codex.js';

export type ProviderId = 'claude' | 'codex';
export type ProviderSelection = ProviderId | 'auto';

const providers: Record<ProviderId, HookProvider> = {
  claude: claudeProvider,
  codex: codexProvider,
};

function isProviderId(value: string | undefined): value is ProviderId {
  return value === 'claude' || value === 'codex';
}

function commandExists(command: string): boolean {
  try {
    const probe = process.platform === 'win32' ? 'where.exe' : 'which';
    const args = [command];
    execFileSync(probe, args, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export function getProvider(selection: string | undefined = 'auto'): HookProvider {
  const envSelection = process.env['PIXEL_AGENTS_PROVIDER'];
  if (isProviderId(envSelection)) return providers[envSelection];
  if (isProviderId(selection)) return providers[selection];

  // Preserve the original Claude behavior when both are available, but let a
  // Codex-only machine work without configuration.
  if (commandExists('claude')) return claudeProvider;
  if (commandExists('codex')) return codexProvider;
  return claudeProvider;
}

export function copyProviderHookScript(provider: HookProvider, extensionPath: string): void {
  if (provider.id === 'codex') {
    copyCodexHookScript(extensionPath);
    return;
  }
  copyClaudeHookScript(extensionPath);
}
