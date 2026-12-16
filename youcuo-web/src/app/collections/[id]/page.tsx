import { ArrowLeft, ListVideo } from 'lucide-react';
import { notFound } from 'next/navigation';
import { publicShelves } from '@arcade-server/editorial';
import { loadCatalog } from '@/lib/backend';
import { pageMetadata } from '@/lib/seo';
import { GameGrid } from '@/components/games/catalog-sections';
import { TransitionLink } from '@/animations/route-motion';

type Props={params:Promise<{id:string}>};
async function find({params}:Props) {
  const {id}=await params;
  return publicShelves(await loadCatalog()).find(s=>s.id===id);
}
export async function generateMetadata(props:Props) {
  const row=await find(props);
  return row?pageMetadata(row.title,row.description,'/collections/'+row.id):{};
}
export default async function Topic(props:Props) {
  const row=await find(props);
  if (!row) notFound();
  return <section className="wrap inner-page">
    <header className="page-heading curated-heading" data-palette={row.palette}>
      <TransitionLink className="text-link" href="/collections"><ArrowLeft size={16}/>专题与合集</TransitionLink>
      <h1>{row.title}</h1><p>{row.description}</p>
      <TransitionLink className="button primary" href={'/shuffle?list='+row.id+'&play=1'} prefetch={false}>
        <ListVideo size={18}/>按顺序玩 · {row.items.length} 款</TransitionLink>
    </header>
    <GameGrid games={row.items}/>
  </section>;
}
