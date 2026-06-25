export type DriverAction = 'read' | 'write' | 'run' | 'rest';

export interface ActionDecision {
  action: DriverAction;
  target: string;
  reason: string;
}

export interface ToolSignal {
  toolName: 'Read' | 'Edit' | 'Bash';
  toolInput: Record<string, unknown>;
  logLine: string;
  durationMs: number;
}

const DEFAULT_TARGETS = ['config.ts', 'server.ts', 'App.tsx', 'PLAN.md', 'package.json'];

export function fallbackDecision(iteration: number): ActionDecision {
  const action: DriverAction[] = ['read', 'write', 'run', 'rest'];
  const selected = action[iteration % action.length] ?? 'rest';
  return {
    action: selected,
    target: DEFAULT_TARGETS[iteration % DEFAULT_TARGETS.length] ?? '',
    reason: 'demo loop fallback',
  };
}

export function sanitizeDecision(value: unknown, fallback: ActionDecision): ActionDecision {
  if (!value || typeof value !== 'object') return fallback;
  const raw = value as Partial<ActionDecision>;
  const action = raw.action;
  if (action !== 'read' && action !== 'write' && action !== 'run' && action !== 'rest') {
    return fallback;
  }
  return {
    action,
    target: typeof raw.target === 'string' ? raw.target.slice(0, 80) : '',
    reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 140) : fallback.reason,
  };
}

export function decisionToTool(agentName: string, decision: ActionDecision): ToolSignal | null {
  const target = decision.target || 'workspace';
  switch (decision.action) {
    case 'read':
      return {
        toolName: 'Read',
        toolInput: { file_path: target },
        logLine: `[${agentName}] reading ${target} - ${decision.reason}`,
        durationMs: 1200,
      };
    case 'write':
      return {
        toolName: 'Edit',
        toolInput: { file_path: target },
        logLine: `[${agentName}] editing ${target} - ${decision.reason}`,
        durationMs: 1500,
      };
    case 'run':
      return {
        toolName: 'Bash',
        toolInput: { command: `npm test -- --related ${target}` },
        logLine: `[${agentName}] running a command for ${target} - ${decision.reason}`,
        durationMs: 1800,
      };
    case 'rest':
      return null;
  }
}
