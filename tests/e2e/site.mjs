import assert from 'node:assert/strict';
import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { basename, dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const sourcePaths = [
  'package.json', 'src', 'scripts', 'examples',
  'youcuo-web/package.json', 'youcuo-web/next.config.ts', 'youcuo-web/tsconfig.json',
  'youcuo-web/src', 'youcuo-web/public',
];

export async function availablePort(host, candidate = 0) {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(candidate, host, resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

function watch(child) {
  let log = '';
  const add = (value) => { log = (log + value).slice(-12_000); };
  child.stdout.on('data', add);
  child.stderr.on('data', add);
  child.once('error', (error) => add(error.message));
  return {
    child,
    closed: new Promise((resolve) => child.once('close', (code, signal) => resolve({ code, signal }))),
    log: () => log,
  };
}

async function waitForSite(site, app) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && app.child.pid && app.child.exitCode === null && app.child.signalCode === null) {
    const response = await fetch(`${site}/api/catalog`, { signal: AbortSignal.timeout(1000) }).catch(() => null);
    await response?.body?.cancel().catch(() => undefined);
    if (response?.ok) return;
    await delay(150);
  }
  throw new Error(`Test site did not start at ${site}\n${app.log()}`);
}

export async function withTestSite(run) {
  const workspace = await realpath(join(root, 'youcuo-web'));
  const project = await mkdtemp(join(workspace, '.e2e-'));
  let app;

  async function stop() {
    if (!app) return;
    const { child } = app;
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      if (child.connected) child.disconnect();
      if (!await Promise.race([exited, delay(10_000, null, { ref: false })])) {
        throw new Error(`Test site did not stop in ${project}\n${app.log()}`);
      }
    }
    // On Windows a descendant's inherited pipe can stay open after the launcher exits.
    child.stdout.destroy();
    child.stderr.destroy();
    app = undefined;
  }

  try {
    await mkdir(join(project, 'youcuo-web'));
    await Promise.all(sourcePaths.map((path) => cp(join(root, path), join(project, path), { recursive: true })));

    const [sitePort, gamePort] = await Promise.all([availablePort('localhost'), availablePort('127.0.0.1')]);
    const site = `http://localhost:${sitePort}`;
    const gameOrigin = `http://127.0.0.1:${gamePort}`;
    const dataDirectory = join(project, 'data');
    const envFile = join(project, 'test.env');
    await writeFile(envFile, '');
    const env = {
      ...process.env,
      AIGAMES_ENV_FILE: envFile,
      AIGAMES_DATA_DIR: dataDirectory,
      AIGAMES_BACKUP_DIR: join(project, 'backups'),
      AIGAMES_FRONTEND_URL: site,
      AIGAMES_FRONTEND_BIND_HOST: 'localhost',
      AIGAMES_FRONTEND_BIND_PORT: String(sitePort),
      AIGAMES_GAME_URL: gameOrigin,
      AIGAMES_GAME_BIND_HOST: '127.0.0.1',
      AIGAMES_GAME_BIND_PORT: String(gamePort),
      NEXT_TELEMETRY_DISABLED: '1',
      AIGAMES_TRUST_PROXY: '0',
    };
    for (const key of Object.keys(env)) {
      if (key.startsWith('AIGAMES_RATE_') || key.startsWith('MAIL_')) delete env[key];
    }

    // Build here so a preview already running from the workspace can keep using its own .next files.
    const frontend = join(project, 'youcuo-web');
    const next = createRequire(join(frontend, 'package.json')).resolve('next/dist/bin/next');
    const build = watch(spawn(process.execPath, [next, 'build', '--webpack'], {
      cwd: frontend, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    }));
    const { code, signal } = await build.closed;
    if (code !== 0) throw new Error(`Test build failed (${signal ?? code})\n${build.log()}`);

    async function start() {
      app = watch(fork(join(project, 'scripts', 'serve.mjs'), ['start'], {
        cwd: project, env, execArgv: [], stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true,
      }));
      await waitForSite(site, app);
    }

    await start();
    await run({
      project, env: {...env},
      site,
      gameOrigin,
      databaseFile: join(dataDirectory, 'arcade.sqlite'),
      async restart(overrides = {}, whileStopped) {
        await stop();
        await Promise.all([`${site}/api/catalog`, `${gameOrigin}/`].map((url) =>
          assert.rejects(fetch(url, { signal: AbortSignal.timeout(1000) })),
        ));
        Object.assign(env, overrides);
        if (whileStopped) await whileStopped({ project, env });
        await start();
      },
    });
  } finally {
    await stop();
    assert.ok(dirname(project) === workspace && basename(project).startsWith('.e2e-'));
    assert.equal(await realpath(project), project);
    await rm(project, { recursive: true, force: true, maxRetries: 3 });
  }
}
