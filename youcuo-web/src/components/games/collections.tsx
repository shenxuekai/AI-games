import { ArrowUpRight, Gamepad2, Layers3, Shuffle, Sparkles, Trophy } from 'lucide-react';
import { database } from '@arcade-server/database.mjs';
import { debuts } from '@arcade-server/events.mjs';
import { publicShelves, currentEvent } from '@arcade-server/editorial';
import { TransitionLink } from '@/animations/route-motion';
import { gameArtwork, type Game } from '@/lib/game';

export function PlayRoutes({ context='collections' }: {context?:'home'|'library'|'collections'}) {
  const game=currentEvent();
  return <nav aria-label="发现玩法" className="play-routes">
    {context!=='home' && <TransitionLink href="/shuffle?play=1" prefetch={false}><Shuffle/><span>随心连玩<small>上下滑动换一款</small></span></TransitionLink>}
    {game && <TransitionLink href="/weekly"><Trophy/><span>每周挑战赛<small>{game.title}</small></span></TransitionLink>}
    <TransitionLink href="/new"><Sparkles/><span>新游专区<small>按首次收录时间</small></span></TransitionLink>
    {context!=='collections' && <TransitionLink href="/collections"><Layers3/><span>专题与合集<small>按兴趣挑选</small></span></TransitionLink>}
  </nav>;
}

function Cover({game}:{game:Game}) {
  const art=gameArtwork(game.slug,game.coverUrl);
  return <span className="curated-cover" aria-hidden="true"
    style={art?{backgroundImage:'url('+art+')'}:undefined}>{!art && <Gamepad2 size={36}/>}</span>;
}

export function Shelves({games,home=false}:{games:Game[];home?:boolean}) {
  const lists=publicShelves(games);
  if (!lists.length) return home?null:<p className="empty-panel">更多专题正在准备中。</p>;
  return <section className="shelf" aria-label="专题与合集">
    {home && <header className="section-heading"><h2>专题与合集</h2>
      <TransitionLink className="text-link" href="/collections">查看全部 <ArrowUpRight size={17}/></TransitionLink></header>}
    <div className="curated-grid">
      {(home?lists.slice(0,3):lists).map(row=>
        <TransitionLink className="curated-tile" data-palette={row.palette} key={row.id} href={'/collections/'+row.id}>
          <div className="cover-fan">{row.items.slice(0,3).map(game=><Cover game={game} key={game.slug}/>)}</div>
          <small>{row.kind==='topic'?'专题':'合集'} · {row.items.length} 款 <ArrowUpRight size={19}/></small>
          <h3>{row.title}</h3><p>{row.description}</p>
        </TransitionLink>)}
    </div>
  </section>;
}

const date=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'short',day:'numeric'});
export function Arrivals({games,home=false}:{games:Game[];home?:boolean}) {
  const bySlug=new Map(games.map(g=>[g.slug,g]));
  const entries=debuts(database()).flatMap(row=>{
    const game=bySlug.get(row.slug);
    return game?[{game,at:row.at}]:[];
  });
  if (!entries.length) return home?null:<p className="empty-panel">暂时没有新游。</p>;
  return <section className="shelf" aria-label="最新收录">
    {home && <header className="section-heading"><h2>最新收录</h2>
      <TransitionLink className="text-link" href="/new">新游专区 <ArrowUpRight size={17}/></TransitionLink></header>}
    <div className={'arrival-grid'+(home?' preview-arrivals':'')}>
      {(home?entries.slice(0,6):entries).map(({game,at})=>
        <TransitionLink className="arrival" key={game.slug} href={'/games/'+game.slug}>
          <Cover game={game}/><div><strong>{game.title}</strong>
          <small><span className="release-category">{game.category} · </span><time dateTime={new Date(at).toISOString()}>{date.format(at)}</time></small></div>
        </TransitionLink>)}
    </div>
  </section>;
}
