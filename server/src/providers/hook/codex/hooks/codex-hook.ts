import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';

import { HOOK_API_PREFIX, SERVER_JSON_DIR, SERVER_JSON_NAME } from '../../../../constants.js';
import type { ServerConfig } from '../../../../server.js';

const SERVER_JSON = path.join(os.homedir(), SERVER_JSON_DIR, SERVER_JSON_NAME);

let debugLogPath = process.env['PIXEL_AGENTS_DEBUG_LOG'];
function hookDebug(line: string): void {
  if (!debugLogPath) return;
  try {
    fs.appendFileSync(debugLogPath, `${new Date().toISOString()} CODEXHOOK ${line}\n`);
  } catch {
    /* diagnostics must never break hooks */
  }
}

async function main(): Promise<void> {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;

  let data: Record<string, unknown>;
  try {
    data = input.trim() ? (JSON.parse(input) as Record<string, unknown>) : {};
  } catch {
    hookDebug('exit reason=bad-stdin');
    process.exit(0);
  }

  const eventNameArg = process.argv[2];
  if (typeof data.hook_event_name !== 'string' && eventNameArg) {
    data.hook_event_name = eventNameArg;
  }
  if (typeof data.cwd !== 'string') {
    data.cwd = process.cwd();
  }

  const eventName = (data.hook_event_name as string | undefined) ?? '?';
  const sid =
    ((data.session_id as string | undefined) ??
      (data.sessionId as string | undefined) ??
      (data.thread_id as string | undefined) ??
      (data.threadId as string | undefined) ??
      '?')
      .toString()
      .slice(0, 8);

  let server: ServerConfig;
  try {
    server = JSON.parse(fs.readFileSync(SERVER_JSON, 'utf-8')) as ServerConfig;
  } catch (e) {
    hookDebug(
      `exit reason=no-server-json event=${eventName} sid=${sid} path=${SERVER_JSON} err=${e instanceof Error ? e.message : String(e)}`,
    );
    process.exit(0);
  }

  if (!debugLogPath && server.debugLog) debugLogPath = server.debugLog;

  hookDebug(`POST event=${eventName} sid=${sid} port=${server.port}`);
  const body = JSON.stringify(data);
  return new Promise((resolve) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: server.port,
        path: `${HOOK_API_PREFIX}/codex`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          Authorization: `Bearer ${server.token}`,
        },
        timeout: 2000,
      },
      (res) => {
        hookDebug(`POST-done event=${eventName} sid=${sid} status=${res.statusCode}`);
        res.resume();
        resolve();
      },
    );
    req.on('error', (err) => {
      hookDebug(`POST-error event=${eventName} sid=${sid} err=${err.message}`);
      resolve();
    });
    req.on('timeout', () => {
      hookDebug(`POST-timeout event=${eventName} sid=${sid} port=${server.port}`);
      req.destroy();
      resolve();
    });
    req.end(body);
  });
}

main()
  .catch(() => {})
  .finally(() => process.exit(0));
