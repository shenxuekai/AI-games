import { readiness } from '@arcade-server/health.mjs';

export const dynamic = 'force-dynamic';

export function GET() {
  const result = readiness('site');
  return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
}
