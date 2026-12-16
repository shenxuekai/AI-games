import { Search } from 'lucide-react';
import { TransitionLink } from '@/animations/route-motion';
import { GameGrid } from '@/components/games/catalog-sections';
import { PersonalPicks } from '@/components/games/personal-picks';
import { PlayRoutes } from '@/components/games/collections';
import { loadCatalog, recommended } from '@/lib/backend';
import { siteBrand } from '@/lib/brand';
import { categories, matchesCategory } from '@/lib/game';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata('游戏库', `浏览${siteBrand.name}收录的网页小游戏，按分类、难度、时长和操作方式查找。`, '/games');

export default async function GamesPage({searchParams}: {searchParams: Promise<Record<string,string|undefined>>}) {
  const catalog = await loadCatalog();
  const params=await searchParams;
  const query = params.sort;
  const groups={level:['轻松','进阶','挑战'],time:['1 分钟内','2～3 分钟','4 分钟以上'],input:['触屏','键盘','鼠标']};
  const active=(key:keyof typeof groups)=>groups[key].includes(params[key]??'')?params[key]:'';
  const level=active('level'),time=active('time'),input=active('input');
  const category=categories.find(c=>c.id===params.category);
  const games=catalog.filter(game=>{
    const m=game.traits?.minutes;
    return (!level||game.traits?.difficulty===level)&&(!time||!!m&&groups.time[m<=1?0:m<=3?1:2]===time)&&
      (!category||matchesCategory(game, category.title))&&(!input||game.inputMode.includes(input));
  });
  const sort = query === 'latest' || query === 'stars' || query === 'likes' || query === 'personal' ? query : 'recommended';
  function url(type=category?.id??'',order=sort) {
    const q=new URLSearchParams();
    for(const [k,v] of Object.entries({category:type,sort:order==='recommended'?'':order,level,time,input}))if(v)q.set(k,v);
    return '/games'+(q.size?'?'+q:'');
  }
  const ordered = sort === 'latest' ? games : sort === 'stars' ? [...games].sort((a,b) =>
    (b.community?.average ?? 0) - (a.community?.average ?? 0) || (b.community?.votes ?? 0) - (a.community?.votes ?? 0)
  ) : sort === 'likes' ? [...games].sort((a,b) => (b.community?.likes ?? 0) - (a.community?.likes ?? 0)) : recommended(games);
  return (
    <section className="wrap inner-page">
      <header className="page-heading"><h1>游戏库</h1><p>已收录 {catalog.length} 款可试玩的网页小游戏。</p></header>
      {!!catalog.length && <PlayRoutes context="library"/>}
      <div className="catalog-toolbar">
        <nav className="chips" aria-label="游戏分类">
          <TransitionLink href={url('')} aria-current={!category?'page':undefined}>全部</TransitionLink>
          {categories.map(c => <TransitionLink key={c.id} href={url(c.id)} aria-current={category?.id===c.id?'page':undefined}>{c.title}</TransitionLink>)}
        </nav>
        <form className="search-form inline-search" action="/search">
          <input type="search" name="q" aria-label="搜索游戏名称" placeholder="搜索游戏" maxLength={60} required />
          <button className="icon-button" type="submit" aria-label="搜索"><Search size={18} aria-hidden /></button>
        </form>
      </div>
      <form className="play-filters" action="/games" key={url()} aria-label="玩法筛选">
        {category && <input type="hidden" name="category" value={category.id}/>}
        {sort!=='recommended' && <input type="hidden" name="sort" value={sort}/>}
        {(['level','time','input'] as const).map((key,i)=><label key={key}>{['难度','单局时长','操作方式'][i]}
          <select name={key} defaultValue={active(key)}><option value="">不限</option>
            {groups[key].map(v=><option key={v}>{v}</option>)}
          </select></label>)}
        <button className="button secondary compact">筛选</button>
        <small>共 {games.length} 款</small>
        {(level||time||input||category)&&<TransitionLink className="text-link" href="/games">清除条件</TransitionLink>}
      </form>
      <nav className="library-sort" aria-label="游戏排序">
        {[['recommended','综合推荐'],['personal','为你推荐'],['latest','最新上架'],['stars','评分最高'],['likes','点赞最多']].map(([value,name])=>
          <TransitionLink key={value} prefetch={false} href={url(category?.id,value)}
            aria-current={value===sort?'page':undefined}>{name}</TransitionLink>)}
      </nav>
      {sort==='personal'?<PersonalPicks games={ordered}/>:<GameGrid games={ordered} />}
    </section>
  );
}
