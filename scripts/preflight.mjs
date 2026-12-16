import { readFileSync } from 'node:fs';
import { resolve4, resolve6 } from 'node:dns/promises';
import { isIP } from 'node:net';
import { posix } from 'node:path';
import { parseEnv } from 'node:util';
import { pathToFileURL } from 'node:url';

export async function checkDeployment(env, { example = false, lookup = addresses } = {}) {
  const errors = [];
  const hosts = [env.BETA_SITE_HOST, env.BETA_GAME_HOST].map(x => (x || '').toLowerCase());
  if (hosts[0] === hosts[1]) errors.push('主站和游戏资源必须使用不同域名。');
  const expected = env.DEPLOY_EXPECTED_IP;
  if (expected && !isIP(expected)) errors.push('DEPLOY_EXPECTED_IP 需要填写有效的 IP。');
  for (const [i, host] of hosts.entries()) {
    const name = i ? '游戏资源域名' : '主站域名';
    if (host.length > 253 || isIP(host) || !host.includes('.') ||
      !host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)) ||
      !example && /(^|\.)(example\.(com|net|org)|example|invalid|test|localhost|local)$/.test(host)) {
      errors.push(name + '需要填写实际域名，不含端口、协议或路径。');
    } else if (!example) {
      const records = await lookup(host);
      if (!records.length) errors.push(name + '没有可解析的 A 或 AAAA 记录。');
      else if (expected && !records.includes(expected)) errors.push(name + '没有指向预期地址。');
    }
  }
  if (env.BETA_HTTP_PORT !== '80' || env.BETA_HTTPS_PORT !== '443' || env.BETA_TLS_ISSUER !== 'acme')
    errors.push('正式配置需要 HTTP 80、HTTPS 443 和 acme。');
  if (isIP(env.BETA_BIND_IP) !== 4 || env.BETA_BIND_IP.startsWith('127.')) errors.push('请填写服务器监听 IPv4 地址。');
  if (!posix.isAbsolute(env.BETA_BACKUP_DIR || '') || posix.resolve(env.BETA_BACKUP_DIR) === '/') errors.push('备份目录应为独立的绝对路径。');
  for (const key of ['MONITOR_INTERVAL', 'MONITOR_FAILURES']) {
    if (!/^[1-9]\d{0,3}$/.test(env[key] || '')) errors.push(key + ' 需要设置 1–9999 的整数。');
  }
  if (env.ALERT_WEBHOOK_URL && (!URL.canParse(env.ALERT_WEBHOOK_URL) || new URL(env.ALERT_WEBHOOK_URL).protocol !== 'https:'))
    errors.push('告警地址需要使用 HTTPS。');
  return errors;
}

async function addresses(host) {
  return (await Promise.all([resolve4(host).catch(() => []), resolve6(host).catch(() => [])])).flat();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const example = process.argv[2] === '--example';
  const file = example ? '.env.production.example' : process.argv[2] || '.env.production';
  try {
    const errors = await checkDeployment(parseEnv(readFileSync(file, 'utf8')), { example });
    if (errors.length) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    } else console.log(example ? '正式部署示例结构通过，尚未检查真实 DNS。' : '部署参数和两个域名的 DNS 检查通过。');
  } catch { console.error('读取配置失败，请检查部署环境文件。'); process.exitCode = 1; }
}
