import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';

const root = fileURLToPath(new URL('../', import.meta.url));
const envPath = path.join(root, '.env.test.local');
const windowsDocker = 'C:/Program Files/Docker/Docker/resources/bin/docker.exe';
const docker = process.env.DOCKER_BINARY || (process.platform === 'win32' && existsSync(windowsDocker) ? windowsDocker : 'docker');
const container = 'vectra_validation_postgres';
const label = 'com.vectra.purpose=automated-validation';
const run = (args) => execFileSync(docker, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

if (process.argv[2] !== 'setup') {
  console.error('Usage: node scripts/test-environment.mjs setup');
  process.exit(1);
}

try {
  let config;
  if (existsSync(envPath)) {
    config = dotenv.parse(readFileSync(envPath));
    if (config.POSTGRES_DB !== 'vectra_test' || config.POSTGRES_USER !== 'vectra_test' || !config.POSTGRES_PASSWORD) {
      throw new Error('Existing .env.test.local is not a Vectra validation configuration; refusing to overwrite it.');
    }
  } else {
    config = {
      POSTGRES_USER: 'vectra_test', POSTGRES_DB: 'vectra_test',
      POSTGRES_PASSWORD: randomBytes(24).toString('hex'),
      JWT_SECRET: randomBytes(32).toString('hex'),
      ENCRYPTION_KEY: randomBytes(32).toString('hex'),
      DEPLOYMENT_MODE: 'cloud', NODE_ENV: 'test',
      REDIS_URL: 'redis://127.0.0.1:1',
    };
    writeFileSync(envPath, Object.entries(config).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 });
  }
  const found = run(['ps', '-a', '--filter', `name=^/${container}$`, '--format', '{{.Names}}']);
  if (found) {
    const purpose = run(['inspect', container, '--format', '{{index .Config.Labels "com.vectra.purpose"}}']);
    if (purpose !== 'automated-validation') throw new Error('Container name belongs to another environment; refusing to use it.');
    run(['start', container]);
  } else {
    run(['run', '-d', '--name', container, '--label', label, '--env-file', envPath,
      '-p', '127.0.0.1::5432', 'postgres:15-alpine']);
  }
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      run(['exec', container, 'pg_isready', '-U', 'vectra_test', '-d', 'vectra_test']);
      ready = true;
      break;
    } catch { await new Promise((resolve) => setTimeout(resolve, 1000)); }
  }
  if (!ready) throw new Error('Validation Postgres did not become ready.');
  const address = run(['port', container, '5432/tcp']);
  const port = address.split(':').at(-1);
  if (!/^\d+$/.test(port)) throw new Error('Could not resolve validation database port.');
  config.DATABASE_URL = `postgres://${config.POSTGRES_USER}:${config.POSTGRES_PASSWORD}@127.0.0.1:${port}/${config.POSTGRES_DB}`;
  writeFileSync(envPath, Object.entries(config).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 });
  execFileSync(process.execPath, ['--require', 'ts-node/register', 'src/scripts/migrate.ts'], {
    cwd: path.join(root, 'apps/api'), env: { ...process.env, ...config }, stdio: 'inherit',
  });
  console.log('Isolated Vectra test database is ready. Credentials are stored only in ignored .env.test.local.');
} catch (error) {
  // Child-process errors can echo command arguments or database credentials.
  console.error(error?.status !== undefined ? 'Validation setup command failed. Inspect the validation container and migration output.' : error.message);
  process.exitCode = 1;
}
