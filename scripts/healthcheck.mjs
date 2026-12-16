import './app-env.mjs';
import { get as http } from 'node:http';
import { get as https } from 'node:https';
import { frontendOrigin, gameOrigin } from '../src/server/config.mjs';

const internal = process.argv[2] === '--internal';
const targets = [
  ['site', frontendOrigin, '/api/health', process.env.AIGAMES_FRONTEND_BIND_PORT || '4323'],
  ['assets', gameOrigin, '/healthz', process.env.AIGAMES_GAME_BIND_PORT || '4322'],
];

function probe([service, origin, path, port]) {
  const url = new URL(path, internal ? `http://127.0.0.1:${port}` : origin);
  const get = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const options = { headers: { Host: new URL(origin).host }, signal: AbortSignal.timeout(internal ? 2000 : 5000) };
    const request = get(url, options, response => {
      response.on('error', reject);
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error(`HTTP ${response.statusCode}`));
      }
      let raw = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        raw += chunk;
        if (raw.length > 4096) response.destroy(new Error('unexpected response size'));
      });
      response.on('end', () => {
        try {
          const result = JSON.parse(raw);
          if (result.service === service && result.status === 'ok' && result.database === 'ok') return resolve();
        } catch { /* An HTML error page is not a healthy service. */ }
        reject(new Error('invalid health response'));
      });
    });
    request.on('error', reject);
  });
}

await Promise.all(targets.map(async target => {
  try {
    await probe(target);
    console.log(`${target[0]} OK · SQLite OK`);
  } catch (error) {
    console.error(`${target[0]} FAILED · ${error.code || error.message}`);
    process.exitCode = 1;
  }
}));
