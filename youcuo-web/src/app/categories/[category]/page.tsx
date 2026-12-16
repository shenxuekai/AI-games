import { notFound } from 'next/navigation';
import { TransitionLink } from '@/animations/route-motion';
import { GameGrid } from '@/components/games/catalog-sections';
import { loadCatalog } from '@/lib/backend';
import { categories, genres, matchesCategory, webCategory } from '@/lib/game';
import { pageMetadata } from '@/lib/seo';

type Props = { params: Promise<{ category: string }>; searchParams: Promise<{ genre?: string }> };

function heading(category: typeof categories[number]) {
  return category.id === webCategory.id ? category.title : `${category.title}游戏`;
}

export async function generateMetadata({ params }: Props) {
  const { category: identifier } = await params;
  const category = categories.find((item) => item.id === identifier);
  return category ? pageMetadata(heading(category), category.description, `/categories/${category.id}`) : {};
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { category: identifier } = await params;
  const category = categories.find((item) => item.id === identifier);
  if (!category) notFound();
  const games = (await loadCatalog()).filter(game => matchesCategory(game, category.title));
  const isWeb = category.id === webCategory.id;
  const available = isWeb ? genres.filter(genre => games.some(game => game.category === genre.title)) : [];
  const selected = isWeb ? (await searchParams).genre : undefined;
  const genre = available.find(item => item.id === selected);
  const path = `/categories/${category.id}`;
  return (
    <section className="wrap inner-page">
      <TransitionLink className="text-link" href="/categories">返回分类</TransitionLink>
      <header className="page-heading">
        <h1>{heading(category)}</h1>
        <p>{isWeb ? '每款游戏都附有作者署名、原作链接和收录许可。' : category.description}</p>
      </header>
      {isWeb && games.length > 0 && <nav className="chips web-genres" aria-label="按玩法筛选网络收集">
        <TransitionLink href={path} aria-current={!genre ? 'page' : undefined}>全部 · {games.length}</TransitionLink>
        {available.map(item =>
          <TransitionLink key={item.id} href={`${path}?genre=${item.id}`} aria-current={genre?.id === item.id ? 'page' : undefined}>{item.title}</TransitionLink>
        )}
      </nav>}
      <GameGrid games={genre ? games.filter(game => game.category === genre.title) : games} />
    </section>
  );
}
