import { ArrowUpRight, Compass } from 'lucide-react';
import { TransitionLink } from '@/animations/route-motion';
import { ShowcaseMotion } from '@/animations/showcase-motion';
import { CategoryTiles, GameGrid } from '@/components/games/catalog-sections';
import { Arrivals, PlayRoutes, Shelves } from '@/components/games/collections';
import { Hero } from '@/components/games/hero';
import { Discover } from '@/components/games/discovery';
import { PersonalPicks } from '@/components/games/personal-picks';
import { NewsStrip } from './news/strip';
import { loadCatalog, recommended } from '@/lib/backend';
import { siteBrand } from '@/lib/brand';
import { firstQuery, gameArtwork, searchGames, type Game } from '@/lib/game';
import { pageMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export const metadata = {
  ...pageMetadata(siteBrand.title, siteBrand.description, '/', '/art/tide-daybreak.webp'),
  title: { absolute: siteBrand.title },
};

const originals = [
  {slug:'echo-express', detail:'分身解谜 · 5 章 60 关'},
  {slug:'mist-voyage', detail:'航海经营 · 12 港 64 天'},
];

function OriginalGames({ games }: { games: Game[] }) {
  const picks = originals.flatMap(({slug,detail}) => {
    const game = games.find(g => g.slug === slug && g.rankedVersion && !g.ranking?.kind && (g.ruleset === 'v1' || (slug==='mist-voyage' && g.ruleset==='v2')) && !g.source);
    return game ? [{game, detail}] : [];
  });
  if (!picks.length) return null;
  return (
    <section id="originals" className="original-games" aria-label="游作集原创">
      {picks.map(({game, detail}) => (
        <TransitionLink key={game.slug} href={'/games/'+game.slug} className="original-game">
          <span className="original-cover" style={{backgroundImage:'url('+gameArtwork(game.slug,game.coverUrl)+')'}} />
          <small>游作集原创</small>
          <h2>{game.title}<ArrowUpRight size={20} aria-hidden /></h2>
          <span>{detail}</span>
        </TransitionLink>
      ))}
    </section>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const query = firstQuery((await searchParams).q);
  const games = await loadCatalog().catch(() => null);
  if (query && games) {
    return (
      <section className="wrap inner-page">
        <header className="page-heading"><h1>搜索游戏</h1><p>「{query}」的搜索结果</p></header>
        <GameGrid games={searchGames(games, query)} />
      </section>
    );
  }
  const automatic = games ? recommended(games.filter(game => !game.featured).sort((first, second) =>
    Number(second.slug === 'tide-beacon') - Number(first.slug === 'tide-beacon'))) : [];
  const featured = [1, 2, 3].map(position =>
    games?.find(game => game.featured === position) ?? automatic.shift()).filter(game => !!game);
  return (
    <ShowcaseMotion>
      <Hero games={featured} slugs={(games ?? []).map(g=>g.slug)} />
      <div className="wrap home-content">
        <NewsStrip />
        {!!games?.length && <PlayRoutes context="home"/>}
        {games && <OriginalGames games={games}/>}
        {games?.length ? <Discover games={games.map(({ slug, title, category, coverUrl }) => ({ slug, title, category, coverUrl }))} /> : null}
        {games?.length ? <PersonalPicks games={recommended(games)} compact /> : null}
        <section className="shelf" id="explore" aria-labelledby="explore-title" data-scroll-reveal>
          <header className="section-heading">
            <div><p className="eyebrow"><Compass size={15} aria-hidden /> 综合推荐</p><h2 id="explore-title">探索游戏</h2></div>
            <TransitionLink className="text-link" href="/games">查看全部<ArrowUpRight size={17} aria-hidden /></TransitionLink>
          </header>
          <p className="shelf-intro">结合近期游玩表现、评分和点赞推荐，新作也有机会被发现。</p>
          {games ? <GameGrid games={recommended(games)} rail /> : <p className="empty-panel">游戏目录暂时无法访问，请刷新重试。</p>}
        </section>
        {!!games?.length && <><Shelves games={games} home/><Arrivals games={games} home/></>}
        <section className="shelf" aria-labelledby="category-title" data-scroll-reveal>
          <header className="section-heading"><h2 id="category-title">按玩法和来源探索</h2></header>
          <CategoryTiles games={games ?? []} />
        </section>
      </div>
    </ShowcaseMotion>
  );
}
