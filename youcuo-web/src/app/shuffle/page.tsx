import { notFound } from 'next/navigation';
import { publicShelves } from '@arcade-server/editorial';
import { loadCatalog } from '@/lib/backend';
import { firstQuery } from '@/lib/game';
import { shuffle } from './deck';
import { Queue } from './queue';

export const metadata={title:'随心连玩',robots:{index:false}};
export default async function ShufflePage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const games=await loadCatalog();
  const query=await searchParams;
  const id=firstQuery(query.list);
  const list=id?publicShelves(games).find(s=>s.id===id):null;
  if (id&&!list) notFound();
  if (!games.length) return <p className="wrap inner-page empty-panel">暂无可玩游戏。</p>;
  const initial=list?.items??shuffle(games,firstQuery(query.skip));
  return <Queue key={id+':'+initial.map(g=>g.versionId).join(',')} initial={initial} play={query.play==='1'}
    list={list?{id:list.id,title:list.title}:undefined}/>;
}
