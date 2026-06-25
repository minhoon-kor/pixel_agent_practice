#!/usr/bin/env node

/**
 * Standalone CLI entry point: `npx pixel-agents`
 *
 * Starts the Fastify server in standalone mode with SPA serving and WebSocket.
 * Loads all assets (PNGs -> SpriteData) on startup and caches in memory.
 * Each connecting WebSocket client receives the full state on webviewReady.
 */

import { type ChildProcess,spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

import { AgentRuntime } from './agentRuntime.js';
import { AgentStateStore } from './agentStateStore.js';
import {
  loadCharacterSprites,
  loadDefaultLayout,
  loadFloorTiles,
  loadFurnitureAssets,
  loadWallTiles,
} from './assetLoader.js';
import type { AssetCache } from './clientMessageHandler.js';
import { FileStateAdapter } from './fileStateAdapter.js';
import { copyProviderHookScript, getProvider, type ProviderSelection } from './providers/index.js';
import { PixelAgentsServer } from './server.js';

// ── Argument parsing ──────────────────────────────────────────

interface CliArgs {
  port: number;
  host: string;
  provider: ProviderSelection;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { port: 3100, host: '127.0.0.1', provider: 'auto' };
  for (let i = 0; i < argv.length; i++) {
    if ((argv[i] === '--port' || argv[i] === '-p') && argv[i + 1]) {
      args.port = parseInt(argv[i + 1], 10);
      i++;
    } else if (argv[i] === '--host' && argv[i + 1]) {
      args.host = argv[i + 1];
      i++;
    } else if (argv[i] === '--provider' && argv[i + 1]) {
      const provider = argv[i + 1];
      if (provider === 'auto' || provider === 'claude' || provider === 'codex') {
        args.provider = provider;
      }
      i++;
    } else if (argv[i] === '--help') {
      console.log(`Usage: pixel-agents [options]

Options:
  --port, -p <number>   Port to listen on (default: 3100)
  --host <string>       Host to bind to (default: 127.0.0.1)
  --provider <provider> Provider to use: auto, claude, codex (default: auto)
  --help                Show this help message`);
      process.exit(0);
    }
  }
  return args;
}

// ── Main ──────────────────────────────────────────────────────

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const provider = getProvider(args.provider);

  // dist/ contains both the CLI bundle and the assets/ + webview/ directories
  const distRoot = __dirname;
  const staticDir = path.join(distRoot, 'webview');

  // ── Load assets on startup (same pipeline as VS Code extension) ──
  console.log('[Pixel Agents] Loading assets...');
  const assetCache: AssetCache = {
    characters: await loadCharacterSprites(distRoot),
    floorTiles: await loadFloorTiles(distRoot).then((t) => t?.sprites ?? null),
    wallTiles: await loadWallTiles(distRoot).then((t) => t?.sets ?? null),
    furniture: await loadFurnitureAssets(distRoot),
    defaultLayout: loadDefaultLayout(distRoot),
  };
  const charCount = assetCache.characters?.characters.length ?? 0;
  const furnitureCount = assetCache.furniture?.catalog.length ?? 0;
  console.log(
    `[Pixel Agents] Assets loaded: ${charCount} characters, ${furnitureCount} furniture items`,
  );

  // ── Store + adapter (shared settings + standalone-scoped agents/seats) ──
  const store = new AgentStateStore();
  const adapter = new FileStateAdapter({ namespace: 'standalone' });
  store.setAdapter(adapter);

  // ── Create server ──
  const server = new PixelAgentsServer();

  try {
    // Create runtime first (before server.start, so we can pass it in)
    const runtime = new AgentRuntime(store, provider);

    // Wire hook events: HTTP POST -> runtime -> hookEventHandler -> agents
    server.onHookEvent((providerId, event) => {
      runtime.handleHookEvent(providerId, event);
    });

    // onSetHooksEnabled side effect: install/uninstall hooks when user toggles in UI.
    // Captures config from the outer scope after server.start().
    let currentConfig: { port: number; token: string } | null = null;
    let driverProcess: ChildProcess | null = null;
    const onSetHooksEnabled = async (enabled: boolean): Promise<void> => {
      if (!currentConfig) return;
      if (enabled) {
        await provider.installHooks(`http://127.0.0.1:${currentConfig.port}`, currentConfig.token);
        copyProviderHookScript(provider, distRoot);
        console.log(`[Pixel Agents] ${provider.displayName} hooks installed (user toggle)`);
      } else {
        await provider.uninstallHooks();
        console.log(`[Pixel Agents] ${provider.displayName} hooks uninstalled (user toggle)`);
      }
    };

    const onLaunchAgent = (opts?: { folderPath?: string; bypassPermissions?: boolean }): void => {
      if (driverProcess && !driverProcess.killed && driverProcess.exitCode === null) {
        console.log('[Pixel Agents] OpenRouter driver is already running');
        return;
      }

      const workspaceDir = opts?.folderPath ?? process.cwd();
      const driverPath = path.join(process.cwd(), 'driver', 'dist', 'index.js');
      if (!fs.existsSync(driverPath)) {
        console.error(`[Pixel Agents] Driver build not found: ${driverPath}`);
        console.error('[Pixel Agents] Run `npm run driver:build` before launching from + Agent.');
        return;
      }

      driverProcess = spawn(process.execPath, [driverPath], {
        cwd: process.cwd(),
        detached: false,
        stdio: 'ignore',
        env: {
          ...process.env,
          PIXEL_AGENTS_DRIVER_WORKSPACE: workspaceDir,
        },
      });
      driverProcess.once('exit', (code, signal) => {
        console.log(`[Pixel Agents] OpenRouter driver exited (code=${code}, signal=${signal})`);
        driverProcess = null;
      });
      driverProcess.unref();
      console.log(`[Pixel Agents] OpenRouter driver started for ${workspaceDir}`);
    };

    const config = await server.start({
      store,
      runtime,
      provider,
      embedded: false,
      host: args.host,
      port: args.port,
      staticDir,
      assetCache,
      onSetHooksEnabled,
      onLaunchAgent,
    });
    currentConfig = { port: config.port, token: config.token };

    // Sync runtime refs with persisted settings BEFORE first scan tick
    runtime.hooksEnabled.current = adapter.getSetting('pixel-agents.hooksEnabled', true);
    runtime.watchAllSessions.current = adapter.getSetting('pixel-agents.watchAllSessions', false);

    // Install hooks on startup if the persisted setting says so
    if (runtime.hooksEnabled.current) {
      try {
        await provider.installHooks(`http://127.0.0.1:${config.port}`, config.token);
        copyProviderHookScript(provider, distRoot);
        console.log(`[Pixel Agents] ${provider.displayName} hooks installed`);
      } catch (err) {
        console.error('[Pixel Agents] Failed to install hooks:', err);
      }
    }

    // Track the current workspace even for hook-only providers. Their events may
    // not have a transcript directory, so hook adoption falls back to cwd.
    const cwd = process.cwd();
    const projectDir = provider.getSessionDirs?.(cwd)?.[0] ?? cwd;
    console.log(`[Pixel Agents] Scanning project dir: ${projectDir}`);
    runtime.startProjectScan(projectDir);

    // JSONL external scanning only applies to providers that expose session dirs.
    if (provider.getSessionDirs) {
      runtime.startExternalScanning(projectDir);
    }
    runtime.startStaleCheck();

    console.log(`\n  Pixel Agents server running at http://${args.host}:${config.port}\n`);

    // ── Graceful shutdown ──
    function shutdown(): void {
      console.log('\nShutting down...');
      runtime.dispose();
      server.stop();
      process.exit(0);
    }

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
