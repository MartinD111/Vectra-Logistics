import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';

const root = fileURLToPath(new URL('../', import.meta.url));
const envPath = path.join(root, '.env');
const windowsDocker = 'C:/Program Files/Docker/Docker/resources/bin/docker.exe';
const docker = process.env.DOCKER_BINARY || (process.platform === 'win32' && existsSync(windowsDocker) ? windowsDocker : 'docker');
const existing = existsSync(envPath) ? dotenv.parse(readFileSync(envPath)) : {};
const config = { ...dotenv.parse(readFileSync(path.join(root, '.env.example'))), ...existing };
function containerEnv(name) {
  try {
    const result = JSON.parse(execFileSync(docker, ['inspect', name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
    return Object.fromEntries(result[0].Config.Env.map((value) => {
      const split = value.indexOf('=');
      return [value.slice(0, split), value.slice(split + 1)];
    }));
  } catch { return {}; }
}
// Reuse this project's existing credentials so recreating a container does not
// orphan its persistent database or encrypted integrations.
const postgres = containerEnv('vectra_postgres');
const api = containerEnv('vectra_api');
for (const key of ['POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB']) {
  if (!existing[key] && postgres[key]) config[key] = postgres[key];
}
for (const key of ['JWT_SECRET', 'ENCRYPTION_KEY', 'DEPLOYMENT_MODE', 'MS_CLIENT_ID', 'MS_CLIENT_SECRET', 'MS_REDIRECT_URI', 'MS_TENANT', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI']) {
  if (!existing[key] && api[key]) config[key] = api[key];
}
if (!config.JWT_SECRET || ['vectra-dev-secret-key-change-in-production', 'super-secret-key-for-dev'].includes(config.JWT_SECRET)) config.JWT_SECRET = randomBytes(32).toString('hex');
if (!config.ENCRYPTION_KEY) config.ENCRYPTION_KEY = randomBytes(32).toString('hex');
if (!config.DEPLOYMENT_MODE) config.DEPLOYMENT_MODE = 'cloud';
if (!config.CORS_ALLOWED_ORIGINS) config.CORS_ALLOWED_ORIGINS = ['NEXT_PUBLIC_MARKETPLACE_URL', 'NEXT_PUBLIC_WORKSPACES_URL', 'NEXT_PUBLIC_CMR_URL'].map((key) => config[key]).filter(Boolean).join(',');
writeFileSync(envPath, Object.entries(config).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join('\n') + '\n', { mode: 0o600 });
console.log('Local configuration is ready in ignored .env. Existing Vectra credentials were preserved.');
