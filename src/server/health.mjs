import { database } from './database.mjs';

// Keep public probes and operational logs free of credentials, URLs and SQLite paths.
export function logServiceError(service, operation, error) {
  const code = error?.code;
  console.error(JSON.stringify({
    at: new Date().toISOString(), service, operation,
    code: typeof code === 'string' && /^[A-Z0-9_]{1,60}$/.test(code) ? code : 'UNEXPECTED_ERROR',
  }));
}

export function readiness(service) {
  try {
    // Both empty and populated catalogs are valid. Check the tables used on the request path.
    const query = service === 'assets'
      ? 'SELECT v.id, f.path FROM game_versions v LEFT JOIN game_version_files f ON f.version_id = v.id LIMIT 1'
      : 'SELECT slug FROM games LIMIT 1';
    database().prepare(query).get();
    return { status: 200, body: { service, status: 'ok', database: 'ok' } };
  } catch (error) {
    logServiceError(service, 'readiness', error);
    return { status: 503, body: { service, status: 'unavailable', database: 'error' } };
  }
}
