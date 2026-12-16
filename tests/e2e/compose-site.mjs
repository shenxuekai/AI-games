import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomInt, randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { availablePort } from './site.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

// Keep published ports out of the OS ephemeral client range. Docker Desktop
// checks a port, releases it, and later binds it again when forwarding to WSL.
export async function publishedPort(exclude) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const port = randomInt(12000, 30000);
    if (port === exclude) continue;
    try { return await availablePort('127.0.0.1', port); } catch (error) {
      if (!['EADDRINUSE', 'EACCES'].includes(error.code)) throw error;
    }
  }
  throw new Error('未找到可用的本机验收端口。');
}

export function docker(args, env = process.env, timeout = 30_000) {
  const command = spawnSync('docker', args, {
    cwd: root, env, timeout, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024,
  });
  if (command.status !== 0) {
    const reason = command.error?.message || command.stderr || command.stdout;
    throw new Error(`Docker 命令失败，${reason.trim().slice(-3000)}`);
  }
  return command.stdout.trim();
}

export async function withComposeSite(test, { loadSnapshot } = {}) {
  assert.equal(docker(['info', '--format', '{{.OSType}}'], process.env, 15_000), 'linux', '需要 Linux 容器引擎');
  docker(['compose', 'version']);
  const project = 'youzuoji-test-' + randomUUID().slice(0, 12);
  const port = await publishedPort();
  const httpPort = await publishedPort(port);
  const storage = join(root, '.aigames');
  mkdirSync(storage, { recursive: true });
  const temp = realpathSync(mkdtempSync(join(storage, 'beta-test-')));
  const backups = join(temp, 'backups');
  mkdirSync(backups);
  // The parent is private. A container running as UID 1000 must be able to write the bind mount.
  if (process.platform !== 'win32' && process.getuid() !== 1000) chmodSync(backups, 0o777);
  const env = {
    ...process.env, ALERT_WEBHOOK_URL: '', BETA_BIND_IP: '127.0.0.1', BETA_SITE_HOST: 'localhost', BETA_GAME_HOST: '127.0.0.1',
    MAIL_ENABLED:'false', MAIL_REGISTRATION_VERIFICATION_REQUIRED:'false', MAIL_SMTP_CONFIG_FILE:'./.env.example',
    BETA_HTTP_PORT: String(httpPort), BETA_HTTPS_PORT: String(port), BETA_TLS_ISSUER: 'internal',
    BETA_BACKUP_DIR: backups, AIGAMES_RATE_REGISTER: '10/3600', AIGAMES_RATE_LOGIN: '10/600',
    AIGAMES_RATE_ADMIN_LOGIN: '5/900', AIGAMES_RATE_START: '1/120', AIGAMES_RATE_SUBMIT: '2/120',
  };
  if (loadSnapshot) {
    // A private project created specifically for the bounded capacity test.
    env.AIGAMES_RATE_START = '1200/60';
    env.AIGAMES_RATE_SUBMIT = '1200/60';
    env.AIGAMES_RATE_VISIT = '2400/60';
  }
  // Only inherit a plain HTTPS origin. Never forward .npmrc credentials as Docker build arguments.
  const registry = process.env.npm_config_registry;
  if (!env.BETA_NPM_REGISTRY && registry && URL.canParse(registry)) {
    const url = new URL(registry);
    if (url.protocol === 'https:' && url.href === url.origin + '/') env.BETA_NPM_REGISTRY = url.origin;
  }
  const cli = ['compose', '--env-file', '.env.beta.example', '-f', 'compose.yaml', '--project-name', project];
  const compose = (...args) => docker([...cli, ...args], env, args[0] === 'build' ? 600_000 : 120_000);
  const inspect = service => {
    const id = compose('ps', '-q', service);
    assert.ok(id, `${service} 未启动`);
    const [container] = JSON.parse(docker(['inspect', id]));
    assert.equal(container.Config.Labels['com.docker.compose.project'], project);
    assert.equal(container.State.Health?.Status, 'healthy', `${service} 未就绪`);
    return container;
  };
  const checkStack = () => {
    const app = inspect('app');
    inspect('proxy');
    inspect('monitor');
    const volume = app.Mounts.find(mount => mount.Destination === '/var/lib/youzuoji');
    assert.equal(volume?.Type, 'volume');
    assert.equal(volume.Name, project + '_arcade-data');
    assert.equal(Object.keys(app.HostConfig.PortBindings ?? {}).length, 0);
    return app.Id;
  };

  console.log(`验收环境 ${project} · https://localhost:${port} · https://127.0.0.1:${port}`);
  const wait = ['--wait', '--wait-timeout', '90'];
  let built = false;
  try {
    compose('config', '--quiet');
    console.log('正在构建生产镜像并等待应用与 Caddy 就绪…');
    compose('build', 'app');
    built = true;
    if (loadSnapshot) {
      const dest = join(backups,'arcade-load.sqlite');
      copyFileSync(loadSnapshot,dest);
      if (process.platform !== 'win32' && process.getuid() !== 1000) chmodSync(dest,0o644);
      compose('run','--rm','--no-deps','-T','app','node','scripts/backup.mjs','restore','arcade-load.sqlite');
    }
    compose('up', '-d', '--no-build', ...wait);
    const first = checkStack();
    if (loadSnapshot) docker(['update','--cpus','2','--memory','1g','--memory-swap','1g',first]);
    const ca = compose('exec', '-T', 'proxy', 'cat', '/data/caddy/pki/authorities/local/root.crt');
    await test({
      site: `https://localhost:${port}`, gameOrigin: `https://127.0.0.1:${port}`, httpPort, ca, backups,
      resourceSample() {
        return JSON.parse(compose('exec','-T','app','node','-e',
          "const read=f=>require('fs').readFileSync('/sys/fs/cgroup/'+f,'utf8');console.log(JSON.stringify({cpuUs:Number(read('cpu.stat').match(/usage_usec (\\d+)/)[1]),peakMiB:Math.ceil(Number(read('memory.peak'))/1048576)}))"));
      },
      backup() { compose('exec', '-T', 'app', 'node', 'scripts/backup.mjs', 'create'); },
      restart() {
        compose('restart', 'app', 'proxy');
        compose('up', '-d', '--no-build', '--no-recreate', ...wait);
        assert.equal(checkStack(), first, '重启应保留原容器');
      },
      recreate() {
        compose('up', '-d', '--no-build', '--force-recreate', '--no-deps', ...wait, 'app');
        assert.notEqual(checkStack(), first, '应用容器应已替换');
      },
    });
  } catch (error) {
    try {
      if (built) {
        console.error(compose('ps', '-a'));
        const logs = compose('logs', '--no-color', '--tail', '30', 'app', 'proxy');
        console.error(logs.replace(/[\w-]{43,}/g, '[redacted]').slice(-2500));
      }
    } catch { /* Preserve the original test failure if Docker becomes unavailable. */ }
    throw error;
  } finally {
    // Both the compose file and the project name are explicit. Never target a user's beta stack.
    if (built) compose('down', '--volumes', '--rmi', 'local', '--timeout', '15');
    assert.equal(realpathSync(temp), temp);
    rmSync(temp, { recursive: true, maxRetries: 3 });
    console.log('已清理本次验收的容器、卷和临时备份。');
  }
}
