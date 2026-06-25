import { DriverAgent } from './agent.js';
import { loadConfig } from './config.js';
import { logError, logInfo, logWarn } from './logger.js';

async function main(): Promise<void> {
  const config = loadConfig();
  if (!config.openRouterApiKey) {
    logWarn('OPENROUTER_API_KEY is not set. Using deterministic fallback actions.');
  }

  logInfo(
    `Starting ${config.agents.length} OpenRouter driver agent(s) for ${config.workspaceDir}`,
  );
  logInfo(`Posting hook events to provider id "${config.providerId}"`);

  const agents = config.agents.map((agent, index) => new DriverAgent(index, agent, config));

  const shutdown = () => {
    logInfo('Stopping driver agents...');
    for (const agent of agents) agent.stop();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await Promise.all(agents.map((agent) => agent.run()));
}

main().catch((err) => {
  logError(err instanceof Error ? err.stack ?? err.message : String(err));
  process.exit(1);
});
