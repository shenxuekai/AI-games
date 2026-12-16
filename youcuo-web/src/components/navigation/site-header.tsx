'use client';

import { Bookmark, Compass, Gamepad2, Menu, Orbit, Search, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { usePathname, useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { TransitionLink } from '@/animations/route-motion';
import { useFavorites } from '@/components/ui/favorites';
import { siteBrand } from '@/lib/brand';
import { MessageBell } from './message-bell';

export const navigation = [
  { href: '/', title: '首页' },
  { href: '/games', title: '游戏库' },
  { href: '/collections', title: '发现' },
  { href: '/popular', title: '热门榜' },
  { href: '/categories', title: '分类' },
  { href: '/me', title: '个人中心' },
];

export function Wordmark() {
  return (
    <TransitionLink className="wordmark" href="/" aria-label={`${siteBrand.name}首页`}>
      <span className="mark"><Orbit size={23} strokeWidth={2.2} aria-hidden /></span>
      <span className="wordmark-text">{siteBrand.name}<small>{siteBrand.subtitle}</small></span>
    </TransitionLink>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { games, player } = useFavorites();
  const reduced = useReducedMotion();
  const [mode, setMode] = useState<'search' | 'saved'>('search');
  const [menu, setMenu] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const activePath = /^\/(collections|new|shuffle|weekly)(\/|$)/.test(pathname) ? '/collections' : pathname.startsWith('/games/') ? '/games' : pathname.startsWith('/categories/') ? '/categories' : pathname;

  function open(mode: 'search' | 'saved') {
    setMode(mode);
    dialog.current?.showModal();
    if (mode === 'search') requestAnimationFrame(() => dialog.current?.querySelector('input')?.focus());
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    if (!query) return;
    dialog.current?.close();
    router.push(`/search?q=${encodeURIComponent(query)}`);
  }

  return (
    <header className="site-nav">
      <div className="nav-inner">
        <Wordmark />
        <nav className="nav-links" aria-label="主要导航">
          {navigation.map((item) => (
            <TransitionLink key={item.href} href={item.href} aria-current={activePath === item.href ? 'page' : undefined}>
              {item.title}
            </TransitionLink>
          ))}
        </nav>
        <div className="nav-actions">
          <MessageBell />
          <button className="icon-button search-trigger" type="button" aria-label="搜索游戏" onClick={() => open('search')}>
            <Search size={18} aria-hidden /><span>搜索游戏</span>
          </button>
          <button className="icon-button saved-trigger" type="button" aria-label="我的收藏" onClick={() => open('saved')}>
            <Bookmark size={18} aria-hidden />{games.length > 0 && <span className="saved-count">{games.length}</span>}
          </button>
          <button
            className="icon-button menu-trigger"
            type="button"
            aria-label={menu ? '关闭导航' : '打开导航'}
            aria-expanded={menu}
            aria-controls="nav-menu"
            onClick={() => setMenu((value) => !value)}
          >
            {menu ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
          </button>
        </div>
        <AnimatePresence>
          {menu && (
            <motion.nav
              className="mobile-nav"
              id="nav-menu"
              aria-label="移动导航"
              initial={reduced ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              {navigation.map((item) => (
                <TransitionLink key={item.href} href={item.href} onClick={() => setMenu(false)}>
                  {item.title}
                </TransitionLink>
              ))}
            </motion.nav>
          )}
        </AnimatePresence>
      </div>
      <dialog ref={dialog} className="nav-dialog" aria-labelledby="nav-dialog-title">
        <div className="dialog-head">
          <h2 id="nav-dialog-title">{mode === 'search' ? '搜索游戏' : '我的收藏'}</h2>
          <button className="icon-button" type="button" aria-label="关闭" onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
        </div>
        {mode === 'search' ? (
          <form action="/search" className="search-form" onSubmit={search}>
            <input type="search" name="q" placeholder="游戏名称或类型" aria-label="游戏名称或类型" maxLength={60} required />
            <button className="button primary" type="submit"><Search size={17} aria-hidden />搜索</button>
          </form>
        ) : games.length ? (
          <ul className="saved-list">
            {games.map((game) => (
              <li key={game.slug}>
                <TransitionLink href={`/games/${game.slug}`} onClick={() => dialog.current?.close()}>
                  <Gamepad2 size={20} aria-hidden /><strong>{game.title}</strong><span>{game.category}</span>
                </TransitionLink>
              </li>
            ))}
          </ul>
        ) : <p className="empty-copy"><Compass size={20} aria-hidden />收藏的游戏会显示在这里。</p>}
        {mode === 'saved' && <TransitionLink className="text-link" href="/me" onClick={() => dialog.current?.close()}>
          {player ? '管理我的收藏' : '登录后同步收藏'} →
        </TransitionLink>}
      </dialog>
    </header>
  );
}
