import { ArrowLeft, Gamepad2, Globe2, Keyboard, Medal, Star } from 'lucide-react';
import { currentEvent } from '@arcade-server/editorial';
import { notFound } from 'next/navigation';
import { TransitionLink } from '@/animations/route-motion';
import { GamePlayer } from '@/components/games/player';
import { Feedback } from '@/components/games/feedback';
import { ChallengeLabel } from '@/components/games/discovery';
import { SaveGame } from '@/components/ui/favorites';
import { Share } from '@/components/ui/share';
import { RankedPlay } from '@/components/games/ranked-play';
import { GameSource } from '@/components/games/source';
import { GameGrid } from '@/components/games/catalog-sections';
import { RandomGame } from '@/components/games/random';
import { loadCatalog, recommended, siteUrl } from '@/lib/backend';
import { GameRatings } from '@/components/games/game-ratings';
import { gameArtwork, webCategory } from '@/lib/game';
import { pageMetadata } from '@/lib/seo';

type Props = { params: Promise<{ slug: string }>; searchParams:Promise<{resume?:string}> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const game = (await loadCatalog()).find((candidate) => candidate.slug === slug);
  return game ? pageMetadata(game.title, game.description, `/games/${game.slug}`, gameArtwork(slug, game.coverUrl)) : {};
}

export default async function GamePage({ params,searchParams }: Props) {
  const { slug } = await params;
  const catalog = await loadCatalog();
  const game = catalog.find((candidate) => candidate.slug === slug);
  if (!game) notFound();
  const resume=!!game.saves&&(await searchParams).resume==='1';
  const others = catalog.filter(g=>g.slug!==slug);
  const related = recommended(others, game).slice(0,4);
  const { ranking } = game;
  const artwork = gameArtwork(game.slug, game.coverUrl);
  const structured = {
    '@context': 'https://schema.org',
    '@type': 'VideoGame',
    name: game.title,
    description: game.description,
    genre: game.category,
    inLanguage: 'zh-CN',
    gamePlatform: 'Web Browser',
    playMode: 'SinglePlayer',
    url: new URL(`/games/${game.slug}`, siteUrl).href,
    ...(artwork && { image: new URL(artwork, siteUrl).href }),
  };
  const rules = (
    <section className="glass game-rules">
      <h2>怎么玩</h2><p>{game.instructions}</p>
      <div><Medal size={18} aria-hidden /><span>按{game.scoreUnit}数结算，{game.scoreOrder === 'asc' ? '越少越好' : '越多越好'}。</span></div>
      <GameSource source={game.source} />
    </section>
  );

  return (
    <section className="detail-page">
      <link rel="preconnect" href={new URL(game.assetUrl).origin} />
      <div className="detail-scene" data-game-cover aria-hidden="true" style={artwork ? { backgroundImage: `url(${artwork})` } : undefined} />
      <div className="wrap inner-page detail-content">
        <header className="page-heading">
          <div className="detail-badges">
            <TransitionLink className="text-link" href="/games"><ArrowLeft size={16} aria-hidden />返回游戏库</TransitionLink>
            <span><Gamepad2 size={15} aria-hidden />{game.category}</span>
            {game.source && <TransitionLink className="text-link web-link" href={`/categories/${webCategory.id}`}><Globe2 size={15} aria-hidden />{webCategory.title}</TransitionLink>}
            <span><Keyboard size={15} aria-hidden />{game.inputMode}</span>
            {game.traits && <span>{game.traits.difficulty} · 约 {game.traits.minutes} 分钟</span>}
            {game.rankedVersion && currentEvent()?.slug===slug && <TransitionLink href="/weekly" className="text-link"><Medal size={16}/>本周挑战赛</TransitionLink>}
            {game.rankedVersion && <ChallengeLabel slug={slug} />}
            <div className="game-actions">
              <SaveGame game={{ slug, title: game.title, category: game.category }} />
              <Share label="分享游戏" path={'/games/'+game.slug} text={'来游作集玩《'+game.title+'》！'}/>
              <a className="text-link" href="#ratings"><Star size={16} aria-hidden />评价</a>
              <Feedback key={game.versionId} title={game.title} version={game.versionId} />
            </div>
          </div>
          <h1>{game.title}</h1><p>{game.description}</p>
        </header>
        {game.rankedVersion && ranking ? (
          <RankedPlay autoPlay={resume} key={game.rankedVersion} game={game} version={game.rankedVersion} rules={ranking} hasNext={!!others.length}>{rules}</RankedPlay>
        ) : (
          <div className="play-layout">
            <GamePlayer autoPlay={resume} key={game.assetUrl} game={game} hasNext={!!others.length} />
            {rules}
          </div>
        )}
        <p className="visit-info">体验统计记录加载耗时、前台游玩时间和结算次数，游客每次打开独立计数。</p>
        <GameRatings key={game.slug} game={game} />
        {related.length>0 && <section className="related-games" aria-label="相关推荐">
          <header className="section-heading"><h2>你可能也喜欢</h2><RandomGame slugs={others.map(g=>g.slug)} /></header>
          <GameGrid games={related} />
        </section>}
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, '\\u003c') }} />
    </section>
  );
}
