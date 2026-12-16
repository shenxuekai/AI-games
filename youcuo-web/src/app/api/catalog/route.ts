import { publicCatalog } from '@arcade-server/catalog';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(publicCatalog(), { headers: { 'Cache-Control': 'no-store' } });
}
