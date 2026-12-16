import { Search } from 'lucide-react';
import { GameGrid } from '@/components/games/catalog-sections';
import { loadCatalog } from '@/lib/backend';
import { siteBrand } from '@/lib/brand';
import { firstQuery, searchGames } from '@/lib/game';
import { pageMetadata } from '@/lib/seo';

export const metadata = { ...pageMetadata('搜索游戏', `搜索${siteBrand.name}收录的网页小游戏。`, '/search'), robots: { index: false, follow: true } };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const query = firstQuery((await searchParams).q);
  const games = query ? searchGames(await loadCatalog(), query) : [];
  return (
    <section className="wrap inner-page">
      <header className="page-heading"><h1>搜索游戏</h1>{query && <p>「{query}」找到 {games.length} 款游戏</p>}</header>
      <form className="search-form search-page-form" action="/search">
        <input type="search" name="q" aria-label="游戏名称、类型或作者" defaultValue={query} placeholder="游戏名称、类型或作者" maxLength={60} required />
        <button className="button primary" type="submit"><Search size={18} aria-hidden />搜索</button>
      </form>
      {query && <GameGrid games={games} />}
    </section>
  );
}
