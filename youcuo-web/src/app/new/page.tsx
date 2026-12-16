import { loadCatalog } from '@/lib/backend';
import { pageMetadata } from '@/lib/seo';
import { Arrivals } from '@/components/games/collections';

export const metadata=pageMetadata('新游专区','按首次收录时间探索新上架的小游戏。','/new');
export default async function ArrivalsPage() {
  const games=await loadCatalog();
  return <section className="wrap inner-page">
    <header className="page-heading"><h1>新游专区</h1><p>按首次上架时间排列，最近收录的排在最前。</p></header>
    <Arrivals games={games}/>
  </section>;
}
