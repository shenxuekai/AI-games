import { CategoryTiles } from '@/components/games/catalog-sections';
import { loadCatalog } from '@/lib/backend';
import { siteBrand } from '@/lib/brand';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata('游戏分类', `按玩法和来源浏览${siteBrand.name}收录的各类网页小游戏。`, '/categories');

export default async function CategoriesPage() {
  const games = await loadCatalog();
  return (
    <section className="wrap inner-page">
      <header className="page-heading"><h1>游戏分类</h1><p>按玩法找游戏，或浏览从网络收集的作品。</p></header>
      <CategoryTiles games={games} />
    </section>
  );
}
