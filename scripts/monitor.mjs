import { get } from 'node:http';
import { appendFileSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const names = ['site', 'assets'];
const seconds = value => /^[1-9]\d{0,3}$/.test(value ?? '') ? Number(value) : 0;

// Probes traverse the private Caddy listener and the same two upstream services as public traffic.
export function probe(service, endpoint, host) {
  const path = service === 'site' ? '/api/health' : '/healthz';
  return new Promise(resolve => {
    const req = get(new URL(path, endpoint), { headers: { Host: host }, signal: AbortSignal.timeout(3500) }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {
        body += chunk;
        if (body.length > 4096) res.destroy(new Error('response too large'));
      });
      res.on('error', () => resolve('invalid_response'));
      res.on('end', () => {
        if (res.statusCode !== 200) return resolve('http_' + res.statusCode);
        try {
          const value = JSON.parse(body);
          if (value.service === service && value.status === 'ok' && value.database === 'ok') return resolve('ok');
        } catch { /* A successful response must contain the expected health record. */ }
        resolve('invalid_response');
      });
    });
    req.on('error', e => resolve(e.name === 'AbortError' ? 'timeout' : 'unreachable'));
  });
}

export function transition(previous, result, threshold, now) {
  const failures = result === 'ok' ? 0 : (previous?.failures ?? 0) + 1;
  const down = failures >= threshold;
  const state = { result, failures, down, since: down ? previous?.since || now : null };
  const event = down && !previous?.down ? 'outage' : !down && previous?.down ? 'recovery' : null;
  return { state, event };
}

export async function notify(url, payload, send = fetch) {
  if (!url) return;
  if (new URL(url).protocol !== 'https:') throw new Error('HTTPS required');
  const response = await send(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    signal: AbortSignal.timeout(4000), redirect: 'error',
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error('notification failed');
}

async function main() {
  const env = process.env;
  const dir = env.MONITOR_DIR || '/home/node';
  const events = join(dir, 'incidents.jsonl');
  const snapshot = join(dir, 'status.json');
  const interval = seconds(env.MONITOR_INTERVAL) || 15;
  const threshold = seconds(env.MONITOR_FAILURES) || 3;
  const endpoint = env.MONITOR_ENDPOINT || 'http://proxy:8081';
  const hosts = {
    site: new URL(env.AIGAMES_FRONTEND_URL).host,
    assets: new URL(env.AIGAMES_GAME_URL).host,
  };
  let states = {};
  if (existsSync(snapshot)) states = JSON.parse(readFileSync(snapshot, 'utf8')).services;
  console.log(JSON.stringify({ at: new Date().toISOString(), event: 'monitor_started', interval, threshold }));
  async function check() {
    const updates = await Promise.all(names.map(name => probe(name, endpoint, hosts[name])));
    const at = new Date().toISOString();
    const changes = [];
    for (const [i, service] of names.entries()) {
      const { state, event } = transition(states[service], updates[i], threshold, at);
      if (event) changes.push({ at, event, service, result: state.result, since: states[service]?.since ?? at });
      states[service] = state;
    }
    writeFileSync(snapshot + '.tmp', JSON.stringify({ at, interval, threshold, services: states }), { mode: 0o600 });
    renameSync(snapshot + '.tmp', snapshot);
    for (const change of changes) {
      const entry = JSON.stringify(change);
      console.log(entry);
      if (existsSync(events) && statSync(events).size >= 1024 * 1024) renameSync(events, events + '.1');
      appendFileSync(events, entry + '\n', { mode: 0o600 });
      try { await notify(env.ALERT_WEBHOOK_URL, change); } catch {
        console.error(JSON.stringify({ at, event: 'webhook_failed', service: change.service }));
      }
    }
    setTimeout(check, interval * 1000);
  }
  await check();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error('monitor_start_failed'); process.exitCode = 1; });
}
