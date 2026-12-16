'use client';

import { Gamepad2, Play, ArrowDown } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useRef, useState, type PointerEvent } from 'react';
import { RandomGame } from './random';
import { TransitionLink } from '@/animations/route-motion';
import { siteBrand } from '@/lib/brand';
import { gameArtwork, type Game } from '@/lib/game';

export function Hero({ games, slugs }: { games: Game[]; slugs:string[] }) {
  const touch = useRef<{ x:number; y:number } | null>(null);
  const [active, setActive] = useState(0);
  const [sweep, setSweep] = useState<number | null>(null);
  const reduced = useReducedMotion();
  const game = games[active];
  const artwork = game && gameArtwork(game.slug, game.coverUrl);

  function switchScene(index: number) {
    if (index === active) return;
    setActive(index);
    if (!reduced) setSweep(Date.now());
  }

  function moveLight(event: PointerEvent<HTMLElement>) {
    if (reduced || event.pointerType !== 'mouse' || !matchMedia('(pointer: fine)').matches) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--light-x', `${((event.clientX - left) / width) * 100}%`);
    event.currentTarget.style.setProperty('--light-y', `${((event.clientY - top) / height) * 100}%`);
  }

  function moveButton(event: PointerEvent<HTMLDivElement>) {
    if (reduced || event.pointerType !== 'mouse' || !matchMedia('(pointer: fine)').matches) return;
    const button = (event.target as Element).closest<HTMLElement>('.button');
    if (!button) return;
    const { left, top, width, height } = button.getBoundingClientRect();
    button.style.setProperty('--pull-x', `${(event.clientX - left - width / 2) / width * 8}px`);
    button.style.setProperty('--pull-y', `${(event.clientY - top - height / 2) / height * 8}px`);
  }

  return (
    <section
      className="home-hero"
      data-scroll-hero
      data-scene={game?.slug}
      onTouchStart={e=>{
        const p=e.touches[0];
        touch.current=e.touches.length===1 && !(e.target as Element).closest('a,button,.world-choices') ? {x:p.clientX,y:p.clientY} : null;
      }}
      onTouchEnd={e=>{
        const start=touch.current;
        touch.current=null;
        if (!start || games.length<2) return;
        const p=e.changedTouches[0],dx=p.clientX-start.x;
        if (Math.abs(dx)>60 && Math.abs(dx)>2*Math.abs(p.clientY-start.y)) {
          switchScene((active+(dx<0?1:-1)+games.length)%games.length);
        }
      }}
      onPointerMove={moveLight}
      aria-label="精选游戏"
    >
      <div className="hero-backdrop" aria-hidden="true">
        <div className="hero-depth" data-hero-depth>
          <AnimatePresence initial={false}>
            <motion.div
              className="hero-world"
              key={game?.slug ?? 'empty'}
              style={artwork ? { backgroundImage: `url(${artwork})` } : undefined}
              initial={reduced ? false : { opacity: 0, scale: 1.035 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduced ? undefined : { opacity: 0 }}
              transition={{ duration: reduced ? 0 : 0.55, ease: 'easeOut' }}
            />
          </AnimatePresence>
        </div>
        <div className="hero-wash" />
      </div>
      <div className="hero-ribbon" aria-hidden="true" />
      <div className="hero-effects" aria-hidden="true">
        <div className="hero-light" />
        <div className="hero-orbits" />
        <div className="hero-stars" key={game?.slug}>{[0,1,2,3,4,5,6].map(i=><i key={i}/>)}</div>
        {!reduced && sweep !== null && (
          <motion.div
            key={sweep}
            className="scene-sweep"
            initial={{ x: '-115%', opacity: 0 }}
            animate={{ x: '220%', opacity: [0, 0.82, 0] }}
            transition={{ duration: 0.9, ease: 'easeOut' }}
            onAnimationComplete={() => setSweep((current) => current === sweep ? null : current)}
          />
        )}
      </div>
      <div className="wrap hero-shell">
        <div className="hero-region">
          <AnimatePresence initial={false} mode="wait">
            <motion.div
              className="hero-content"
              key={game?.slug ?? 'empty'}
              initial={reduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -7 }}
              transition={{ duration: reduced ? 0 : 0.24, ease: 'easeOut' }}
            >
              <span className="eyebrow"><span className="signal-dot" />{game ? `${siteBrand.collection} / ${game.category}` : siteBrand.collection}</span>
              <h1>{game?.title ?? '发现你的下一局'}</h1>
              <p>{game?.description ?? siteBrand.description}</p>
              <div className="hero-actions" onPointerMove={moveButton} onPointerLeave={(event) => {
                for (const button of event.currentTarget.querySelectorAll<HTMLElement>('.button')) {
                  button.style.removeProperty('--pull-x');
                  button.style.removeProperty('--pull-y');
                }
              }}>
                {game && <TransitionLink className="button primary" href={`/games/${game.slug}`}><Play size={18} fill="currentColor" aria-hidden />开始试玩</TransitionLink>}
                <TransitionLink className="button secondary" href="/games"><Gamepad2 size={18} aria-hidden />浏览游戏库</TransitionLink>
                <RandomGame slugs={slugs} except={game?.slug} continuous />
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="hero-bottom">
          <a href="#explore" className="hero-scroll"><ArrowDown size={15} aria-hidden />探索更多游戏</a>
          {games.length > 1 && (
            <div className="world-choices" aria-label="切换精选游戏">
              {games.map((choice, index) => (
                <button key={choice.slug} type="button" aria-pressed={index === active} onClick={() => switchScene(index)}>
                  <span className="scene-thumb" aria-hidden="true" style={{backgroundImage:`url(${gameArtwork(choice.slug,choice.coverUrl) ?? ''})`}} />{choice.title}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
