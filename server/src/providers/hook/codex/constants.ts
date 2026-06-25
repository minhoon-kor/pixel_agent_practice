/**
 * Codex-specific constants.
 */

/** Output filename after esbuild compiles codex-hook.ts to CJS. */
export const CODEX_HOOK_SCRIPT_NAME = 'codex-hook.js';

/** Hook events Pixel Agents consumes from Codex. */
export const CODEX_HOOK_EVENTS = [
  'SessionStart',
  'SessionEnd',
  'Stop',
  'PermissionRequest',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'SubagentStart',
  'SubagentStop',
] as const;

/** Terminal name prefix used when launching Codex in VS Code. */
export const CODEX_TERMINAL_NAME_PREFIX = 'Codex';
