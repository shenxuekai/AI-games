import { ArrowUpRight, Gamepad2, Leaf, Puzzle, Zap, Store, Route, Orbit, Combine, Globe2 } from 'lucide-react';
import { TransitionLink } from '@/animations/route-motion';
import { categories, matchesCategory, type Game } from '@/lib/game';
import { GameCard } from './game-card';

const categoryIcons = { puzzle: Puzzle, reaction: Zap, casual: Leaf, business:Store, strategy:Route, physics:Orbit, merge:Combine, web:Globe2 };

export function GameGrid({ games, rail = false }: { games: Game[]; rail?: boolean }) {
  return games.length ? (
    <div className={rail ? 'game-grid game-rail' : 'game-grid'} aria-label="游戏列表">
      {games.map((game) => <GameCard game={game} key={game.slug} />)}
    </div>
  ) : (
    <div className="empty-panel">
      <Gamepad2 size={27} aria-hidden /><p>这里暂时没有符合条件的游戏。</p>
      <TransitionLink href="/games" className="text-link">查看游戏库</TransitionLink>
    </div>
  );
}

export function CategoryTiles({ games }: { games: Game[] }) {
  return (
    <div className="category-grid">
      {categories.map((category) => {
        const Icon = categoryIcons[category.id];
        const count = games.filter((game) => matchesCategory(game, category.title)).length;
        return (
          <TransitionLink className={`category-tile ${category.id}`} href={`/categories/${category.id}`} key={category.id}>
            <Icon size={22} aria-hidden />
            <h3>{category.title}</h3>
            <span className="category-count">{count} 款<ArrowUpRight size={15} aria-hidden /></span>
            <p>{category.description}</p>
          </TransitionLink>
        );
      })}
    </div>
  );
}
