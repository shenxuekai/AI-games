const seen = new WeakSet();

/** @param {'site' | 'assets'} service @param {import('node:http').IncomingMessage} request @param {import('node:http').ServerResponse} response */
export function observeRequest(service, request, response) {
  if (seen.has(response)) return;
  seen.add(response);
  // Only keep predefined route families. Even path segments can contain preview tokens.
  const path = (request.url || '/').split('?', 1)[0];
  const route = service === 'assets'
    ? path === '/healthz' ? 'health' : path.startsWith('/preview/') ? 'preview' : 'game-file'
    : path === '/api/health' ? 'health' : path.startsWith('/_next/') ? 'static'
    : path.startsWith('/admin/') || path === '/admin' ? 'admin'
    : path.startsWith('/api/play/') ? 'player-api' : path.startsWith('/api/') ? 'api'
    : path.startsWith('/games/') ? 'game' : 'site';
  const start = performance.now();
  function end() {
    response.off('finish', end);
    response.off('close', end);
    const status = response.writableFinished ? response.statusCode : 499;
    if (status < 400 && (route === 'health' || route === 'static')) return;
    console.log(JSON.stringify({
      at: new Date().toISOString(), service, route,
      method: ['GET', 'POST', 'HEAD'].includes(request.method ?? '') ? request.method : 'other',
      status, ms: Math.round(performance.now() - start),
    }));
  }
  response.once('finish', end);
  response.once('close', end);
}
