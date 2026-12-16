import type { MetadataRoute } from 'next';
import { loadCatalog, siteUrl } from '@/lib/backend';
import { publicShelves } from '@arcade-server/editorial';
import { categories } from '@/lib/game';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const games = await loadCatalog();
  return [
    '/', '/games', '/categories', '/popular', '/news', '/new', '/weekly', '/collections',
    ...publicShelves(games).map(row=>'/collections/'+row.id),
    ...categories.map((category) => `/categories/${category.id}`),
    ...games.map((game) => `/games/${game.slug}`),
  ].map((path) => ({ url: new URL(path, siteUrl).href }));
}
