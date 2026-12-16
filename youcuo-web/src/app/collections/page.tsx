import { loadCatalog } from '@/lib/backend';
import { pageMetadata } from '@/lib/seo';
import { PlayRoutes, Shelves } from '@/components/games/collections';

export const metadata=pageMetadata('专题与合集','挑一组感兴趣的小游戏，按顺序一路玩下去。','/collections');

export default async function Collections() {
  const games=await loadCatalog();
  return <section className="wrap inner-page">
    <header className="page-heading"><h1>专题与合集</h1><p>挑一组感兴趣的小游戏，按顺序一路玩下去。</p></header>
    {!!games.length && <PlayRoutes/>}
    <Shelves games={games}/>
  </section>;
}
