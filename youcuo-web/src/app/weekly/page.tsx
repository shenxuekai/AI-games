import { weekly } from '@arcade-server/editorial';
import { loadCatalog } from '@/lib/backend';
import { pageMetadata } from '@/lib/seo';
import { Weekly } from './weekly';

export const metadata=pageMetadata('每周挑战赛','每周一款，挑战认证周榜。每周一北京时间零点换周。','/weekly');
export default async function Page() {
  const games=await loadCatalog();
  return <Weekly initial={weekly()} covers={Object.fromEntries(games.map(g=>[g.slug,g.coverUrl]))}/>;
}
