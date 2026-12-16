import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { root } from './app-env.mjs';
import { holdDatabaseLock, scheduleBackups } from './backups.mjs';

const [command, scope, ...extra] = process.argv.slice(2);
const lan = command === 'lan' ? await (await import('./lan.mjs')).prepareLan(process.argv.slice(3)) : undefined;
const mode = lan ? 'start' : command;
if (!lan && (!['dev', 'start'].includes(mode) || (scope !== undefined && scope !== '--all') || extra.length)) {
  throw new Error('Run npm run dev, npm start or npm run lan.');
}
const frontend = join(root, 'youcuo-web');

const { gameOrigin, frontendOrigin } = await import('../src/server/config.mjs');
const game = listenAddress('GAME', gameOrigin, '127.0.0.1', 4322);
const site = listenAddress('FRONTEND', frontendOrigin, 'localhost', 4323);
if (!lan && game.hostname === site.hostname) {
  throw new Error('AIGAMES_GAME_URL must use a different hostname from the site.');
}

function listenAddress(service, origin, defaultHost, defaultPort) {
  const url = new URL(origin);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error(`AIGAMES_${service}_URL must use http or https.`);
  }
  const hostnames = { localhost: 'localhost', '127.0.0.1': '127.0.0.1', '[::1]': '::1' };
  const loopback = Object.hasOwn(hostnames, url.hostname) ? hostnames[url.hostname] : defaultHost;
  const host = process.env[`AIGAMES_${service}_BIND_HOST`] || loopback;
  const port = Number(process.env[`AIGAMES_${service}_BIND_PORT`] || url.port || defaultPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`AIGAMES_${service}_BIND_PORT must be between 1 and 65535.`);
  }
  return { host, port, hostname: url.hostname };
}

let nextEntry;
try {
  nextEntry = createRequire(join(frontend, 'package.json')).resolve('next/dist/bin/next');
} catch (error) {
  throw new Error('Install the project dependencies first.', { cause: error });
}
if (mode === 'start' && !existsSync(join(frontend, '.next', 'BUILD_ID'))) {
  throw new Error('Build the site first with npm run build.');
}

const { createBundleServer } = await import('./bundle-server.mjs');
const { transportSettings, startMailer } = await import('./mail-service.mjs');
const mail=transportSettings();
const serviceLock = holdDatabaseLock('serve');
process.once('exit', () => serviceLock.close());
// The launcher owns delivery. Next.js needs only the policy and the shared data directory.
delete process.env.MAIL_SMTP_PASSWORD;
delete process.env.MAIL_SMTP_CONFIG_FILE;
const mailTimer=mail ? startMailer((await import('../src/server/database.mjs')).database(),mail) : undefined;
const assets = createBundleServer(lan?.allowAsset);
if (lan) await lan.listen();
await new Promise((ready, reject) => {
  assets.once('error', reject);
  assets.listen(game.port, game.host, ready);
});
console.log(`Game assets  ${gameOrigin}`);
console.log(`Play         ${frontendOrigin}`);

const nextArgs = [nextEntry, mode, '--hostname', site.host, '--port', String(site.port)];
if (mode === 'dev') nextArgs.push('--webpack');
const app = spawn(process.execPath, nextArgs, { cwd: frontend, stdio: 'inherit', windowsHide:true });
const backupTimer = lan ? undefined : scheduleBackups();
const { watchStorage }=await import('../src/server/storage-health.mjs');
const checkStorage=watchStorage();
checkStorage();
const storageTimer=setInterval(checkStorage,60_000);
storageTimer.unref();
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  clearInterval(backupTimer);
  clearInterval(storageTimer);
  clearInterval(mailTimer);
  lan?.close();
  process.exitCode = code;
  assets.close();
  assets.closeAllConnections();
  if (!app.pid || app.exitCode !== null || app.signalCode !== null) return;
  if (process.platform === 'win32') {
    // Next.js dev also starts a worker. Stop the tree on Windows.
    const cleanup = spawn('taskkill.exe', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    cleanup.once('error', () => app.kill());
    cleanup.once('exit', (status) => {
      if (status !== 0 && app.exitCode === null && app.signalCode === null) app.kill();
    });
  } else {
    app.kill();
  }
}
process.on('SIGINT', () => stop(130));
process.on('SIGTERM', () => stop(143));

app.once('error', (error) => {
  console.error(`Next.js: ${error.message}`);
  stop(1);
});
app.once('exit', (code, signal) => {
  if (!stopping) {
    console.error(`Next.js stopped (${signal ?? code}).`);
    stop(code || 1);
  }
});

if (typeof process.send === 'function') {
  process.once('disconnect', () => stop(0));
  if (!process.connected) stop(0);
}

if (lan?.check) {
  try {
    await lan.verify();
    if (process.connected) process.send({site:frontendOrigin, gameOrigin});
    else stop(0);
  } catch (error) {
    console.error(error);
    stop(1);
  }
}
