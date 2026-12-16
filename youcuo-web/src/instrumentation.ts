import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Instrumentation } from 'next';

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  console.error(JSON.stringify({
    at: new Date().toISOString(), service: 'site', operation: 'request_error',
    method: request.method, route: context.routePath,
    digest: error instanceof Error && 'digest' in error && typeof error.digest === 'string' ? error.digest : undefined,
  }));
};

export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  // For a direct connection, replace any client-supplied header before Next creates the Web Request.
  const { subscribe } = await import('node:diagnostics_channel');
  const { observeRequest } = await import('@arcade-server/access.mjs');
  subscribe('http.server.request.start', (event) => {
    const { request, response } = event as { request: IncomingMessage; response: ServerResponse };
    if (process.env.AIGAMES_TRUST_PROXY !== '1') request.headers['x-forwarded-for'] = request.socket.remoteAddress ?? '';
    observeRequest('site', request, response);
  });
}
