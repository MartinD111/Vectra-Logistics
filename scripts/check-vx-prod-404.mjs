import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Starts the production workspaces server on loopback and asserts the dev-only /dev/vx gallery
// returns 404. Run after `npm run build:workspaces`. Exits 0 on success, 1 with a one-line reason.
// The child gets only PORT, HOSTNAME and NODE_ENV (plus PATH/system vars); env is never printed.

const root = fileURLToPath(new URL('../', import.meta.url));
const PORT = 3997;
const BASE = `http://127.0.0.1:${PORT}`;
const standaloneEntry = path.join(root, 'apps/workspaces/.next/standalone/apps/workspaces/server.js');
const nextBin = path.join(root, 'node_modules/next/dist/bin/next');

function fail(reason) {
  console.error(`check-vx-prod-404: FAIL - ${reason}`);
  process.exitCode = 1;
}

function killTree(child) {
  if (!child || child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(child.pid, 'SIGKILL');
    } catch {
      // already exited
    }
  }
}

async function waitForServer(deadline) {
  while (Date.now() < deadline) {
    try {
      await fetch(`${BASE}/`, { redirect: 'manual' });
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  return false;
}

async function main() {
  const childEnv = {
    PATH: process.env.PATH ?? '',
    SystemRoot: process.env.SystemRoot ?? '',
    PORT: String(PORT),
    HOSTNAME: '127.0.0.1',
    NODE_ENV: 'production',
  };
  let command;
  let commandArgs;
  let cwd;
  if (existsSync(standaloneEntry)) {
    command = process.execPath;
    commandArgs = [standaloneEntry];
    cwd = path.dirname(standaloneEntry);
  } else if (existsSync(nextBin)) {
    command = process.execPath;
    commandArgs = [nextBin, 'start', 'apps/workspaces', '-p', String(PORT), '-H', '127.0.0.1'];
    cwd = root;
  } else {
    fail('no production server entry found (run npm run build:workspaces first)');
    return;
  }

  const child = spawn(command, commandArgs, { cwd, env: childEnv, stdio: 'ignore', windowsHide: true });
  let exited = false;
  child.on('exit', () => {
    exited = true;
  });
  try {
    const up = await waitForServer(Date.now() + 60000);
    if (!up) {
      fail(exited ? 'production server exited before answering' : 'production server did not answer within 60 seconds');
      return;
    }
    const gallery = await fetch(`${BASE}/dev/vx`, { redirect: 'manual' });
    if (gallery.status !== 404) {
      fail(`/dev/vx returned ${gallery.status}, expected 404`);
      return;
    }
    const slash = await fetch(`${BASE}/dev/vx/`, { redirect: 'manual' });
    if (slash.status === 200) {
      fail('/dev/vx/ returned 200, expected a non-200 status');
      return;
    }
    console.log(`check-vx-prod-404: OK - /dev/vx returned 404, /dev/vx/ returned ${slash.status} (${path.relative(root, command === process.execPath ? commandArgs[0] : command)})`);
  } finally {
    killTree(child);
  }
}

await main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
