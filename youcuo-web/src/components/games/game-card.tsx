'use client';

import { ArrowUpRight, Gamepad2, Globe2, Star, ThumbsUp } from 'lucide-react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import type { PointerEvent } from 'react';
import { TransitionLink } from '@/animations/route-motion';
import { SaveGame } from '@/components/ui/favorites';
import { gameArtwork, webCategory, type Game } from '@/lib/game';

export function GameCard({ game }: { game: Game }) {
  const artwork = gameArtwork(game.slug, game.coverUrl);
  const stats = game.community;
  const reduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotateX = useSpring(x, { stiffness: 210, damping: 23 });
  const rotateY = useSpring(y, { stiffness: 210, damping: 23 });

  function tilt(event: PointerEvent<HTMLElement>) {
    if (reduced || event.pointerType !== 'mouse') return;
    const card = event.currentTarget;
    const { left, top, width, height } = card.getBoundingClientRect();
    const u = (event.clientX - left) / width;
    const v = (event.clientY - top) / height;
    card.style.setProperty('--spot-x', `${u * 100}%`);
    card.style.setProperty('--spot-y', `${v * 100}%`);
    x.set((0.5 - v) * 8);
    y.set((u - 0.5) * 8);
  }

  return (
    <motion.article
      className="game-card"
      style={{ rotateX, rotateY, transformPerspective: 850 }}
      onPointerMove={tilt}
      onPointerLeave={() => { x.set(0); y.set(0); }}
    >
      <TransitionLink href={`/games/${game.slug}`} className="game-card-link" shared>
        <div className="card-art" data-shared-art aria-hidden="true" style={artwork ? { backgroundImage: `url(${artwork})` } : undefined}>
          {!artwork && <Gamepad2 size={44} strokeWidth={1.2} />}
        </div>
        {game.source && <span className="web-badge"><Globe2 size={13} aria-hidden />{webCategory.title}</span>}
        <div className="card-copy">
          <div className="card-label"><span>{game.category}</span><span aria-hidden="true">·</span><span>{game.inputMode}</span></div>
          <h3>{game.title}</h3>
          {game.source && <small className="card-credit" title={game.source.author}>作者 · {game.source.author}</small>}
          {game.traits && <div className="game-traits" data-level={game.traits.difficulty}><span>{game.traits.difficulty}</span><span>约 {game.traits.minutes} 分钟</span></div>}
          {stats && (stats.votes>0 || stats.likes>0 || stats.label) && <div className="card-ratings">
            {stats.average !== null && <span aria-label={stats.average.toFixed(1)+' 星，'+stats.votes+' 人评分'}>
              <Star size={14} fill="currentColor" aria-hidden />{stats.average.toFixed(1)} <small>({stats.votes})</small>
            </span>}
            {stats.likes>0 && <span aria-label={stats.likes+' 人点赞'}><ThumbsUp size={13} aria-hidden />{stats.likes}</span>}
            {stats.label && <b>{stats.label}</b>}
          </div>}
          <p>{game.description}</p>
          <span aria-hidden="true" className="card-enter"><ArrowUpRight size={18} /></span>
        </div>
      </TransitionLink>
      <SaveGame compact game={game} />
    </motion.article>
  );
}
