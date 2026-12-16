import { database } from '@arcade-server/database.mjs';

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const row = database().prepare('SELECT webp FROM game_covers WHERE slug = ? AND digest = ?')
    .get(slug, new URL(request.url).searchParams.get('v'));
  if (!row) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(row.webp as Uint8Array), {
    headers: { 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=86400' },
  });
}
