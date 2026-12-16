import { createServer } from 'node:http';
import { createGzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import { observeRequest } from '../src/server/access.mjs';
import { contentTypeFor, decodeBundlePath } from '../src/server/bundle-paths.mjs';
import { frontendOrigin, gameOrigin } from '../src/server/config.mjs';
import { previewProbe } from '../src/server/package-report.mjs';
import { database } from '../src/server/database.mjs';
import { logServiceError, readiness } from '../src/server/health.mjs';

const gameHost = new URL(gameOrigin).host;
const publicPath = /^\/games\/([a-f0-9-]{36})\/(.+)$/;
const previewPath = /^\/preview\/([a-f0-9-]{36})\/([a-f0-9]{64})\/(.+)$/;

function contentPolicy(prefix) {
  const source = gameOrigin + prefix;
  return [
    "sandbox allow-scripts",
    "default-src 'none'",
    `script-src 'unsafe-inline' ${source}`,
    `style-src 'unsafe-inline' ${source}`,
    `img-src data: blob: ${source}`,
    `media-src data: blob: ${source}`,
    `font-src data: ${source}`,
    `connect-src ${source}`,
    "form-action 'none'",
    "base-uri 'none'",
    `frame-ancestors ${frontendOrigin}`,
  ].join('; ');
}

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (!match[1] && !match[2])) return undefined;

  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : null;
}

export function createBundleServer(allowRequest) {
  const db = database();
  const access = `((v.published_at IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM game_operations o WHERE o.slug = v.slug AND o.hidden = 1
  )) OR v.preview_token = ?)`;
  const findEntry = db.prepare(`SELECT html AS body FROM game_versions v WHERE id = ? AND ${access}`);
  const findFile = db.prepare(`
    SELECT f.body FROM game_version_files f
    JOIN game_versions v ON v.id = f.version_id
    WHERE f.version_id = ? AND f.path = ? AND ${access}
  `);

  return createServer((request, response) => {
    if (allowRequest && !allowRequest(request)) {
      response.writeHead(403).end();
      return;
    }
    observeRequest('assets', request, response);
    if (!['GET', 'HEAD'].includes(request.method) || request.headers.host !== gameHost) {
      response.writeHead(404).end();
      return;
    }

    const url = new URL(request.url || '/', gameOrigin);
    if (url.pathname === '/healthz') {
      const { status, body } = readiness('assets');
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : JSON.stringify(body));
      return;
    }
    const draft = previewPath.exec(url.pathname);
    const published = draft ? null : publicPath.exec(url.pathname);
    const version = draft?.[1] ?? published?.[1];
    const path = decodeBundlePath(draft?.[3] ?? published?.[2] ?? '');
    if (!version || !path) {
      response.writeHead(404).end();
      return;
    }

    const token = draft?.[2] ?? (path === 'index.html' ? url.searchParams.get('preview') : null);
    let file;
    try {
      file = path === 'index.html' ? findEntry.get(version, token) : findFile.get(version, path, token);
    } catch (error) {
      logServiceError('assets', 'read_bundle', error);
      response.writeHead(503, { 'Cache-Control': 'no-store' }).end();
      return;
    }
    if (!file) {
      response.writeHead(404, { 'Cache-Control': 'no-store' }).end();
      return;
    }
    if (draft && path==='index.html' && url.searchParams.get('inspect')==='1') {
      const html=Buffer.from(file.body).toString('utf8');
      const body=/<head\b[^>]*>/i.test(html)?html.replace(/<head\b[^>]*>/i,tag=>tag+previewProbe):html+previewProbe;
      file.body=Buffer.from(body);
    }

    const prefix = draft ? `/preview/${version}/${draft[2]}/` : `/games/${version}/`;
    const headers = {
      'Content-Type': contentTypeFor(path),
      'Content-Security-Policy': contentPolicy(prefix),
      'Cache-Control': token ? 'no-store' : 'no-cache, must-revalidate',
      'Access-Control-Allow-Origin': '*',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Accept-Ranges': 'bytes',
    };
    const size = file.body.byteLength;
    // Versioned files are immutable. Always recheck publication/visibility before answering 304.
    if (!token) {
      const digest = createHash('sha256').update(version + '/' + path).digest('hex');
      headers.ETag = 'W/"' + digest + '"';
      headers.Vary = 'Accept-Encoding';
      if (request.headers['if-none-match'] === headers.ETag && !request.headers.range) {
        response.writeHead(304, headers).end();
        return;
      }
    }
    const range = byteRange(request.headers.range, size);
    if (range === null) {
      response.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    const body = range ? file.body.subarray(range.start, range.end + 1) : file.body;
    if (!range && !token && size >= 1024 && /^(text\/|application\/(javascript|json)|image\/svg)/.test(headers['Content-Type'])
        && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(request.headers['accept-encoding'] || '')) {
      response.writeHead(200, { ...headers, 'Content-Encoding':'gzip' });
      if (request.method === 'HEAD') return response.end();
      const gzip = createGzip({level:4});
      gzip.on('error', ()=>response.destroy());
      response.on('close', ()=>gzip.destroy());
      gzip.pipe(response);
      gzip.end(body);
      return;
    }
    if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
    response.writeHead(range ? 206 : 200, { ...headers, 'Content-Length': body.byteLength });
    response.end(request.method === 'HEAD' ? undefined : body);
  });
}
