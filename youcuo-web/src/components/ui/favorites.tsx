'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Bookmark } from 'lucide-react';
import { playRequest } from '@/lib/ranking-client';
import type { favorites } from '@arcade-server/profile';

type Collection = ReturnType<typeof favorites>;
type SavedGame = Collection['games'][number];
const storageKey = 'youcuo:favorites';
const empty = { player: null, games: [] };
const Favorites = createContext<Collection & {
  ready: boolean;
  error: string;
  toggle: (game: SavedGame) => void;
  refresh: () => void;
}>({ ...empty, ready: false, error: '', toggle: () => {}, refresh: () => {} });

function guestGames(fallback: SavedGame[]) {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (Array.isArray(items)) return items.filter((g): g is SavedGame =>
      g && typeof g.slug === 'string' && /^[a-z0-9-]{1,48}$/.test(g.slug) &&
      typeof g.title === 'string' && typeof g.category === 'string');
  } catch { /* Storage is optional. */ }
  return fallback;
}

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [collection, setCollection] = useState<Collection>(empty);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const guest = useRef<SavedGame[]>([]);
  const latest = useRef<Collection>(empty);
  const queue = useRef(Promise.resolve());

  // Serialize clicks and session changes so an older response can't replace a newer collection.
  const sync = useCallback((game?: SavedGame) => {
    queue.current = queue.current.then(async () => {
      let next = latest.current;
      if (!game) {
        guest.current = guestGames(guest.current);
        next = await playRequest<Collection>('favorites');
        if (next.player && guest.current.length) {
          const nickname = next.player.nickname;
          const slugs = guest.current.map(g => g.slug);
          for (let i = 0; i < slugs.length; i += 100) {
            next = await playRequest<Collection>('favorites', { nickname, add: slugs.slice(i, i + 100) });
          }
          guest.current = [];
          try { localStorage.removeItem(storageKey); } catch { /* No persistent storage. */ }
        }
        if (!next.player) next = { player: null, games: guest.current };
      } else {
        const remove = next.games.some(g => g.slug === game.slug);
        if (next.player) {
          next = await playRequest<Collection>('favorites', {
            nickname: next.player.nickname, ...(remove ? { remove: game.slug } : { add: [game.slug] }),
          });
        } else {
          guest.current = remove ? next.games.filter(g => g.slug !== game.slug) : [...next.games, game];
          next = { player: null, games: guest.current };
          try { localStorage.setItem(storageKey, JSON.stringify(next.games)); } catch { /* In-memory mode. */ }
        }
      }
      latest.current = next;
      setCollection(next);
      setError('');
    }).catch(() => {
      if (!game) {
        latest.current = empty;
        setCollection(empty);
      }
      setError(game ? '收藏未能更新，请刷新后重试。' : '暂时无法同步账号和收藏。');
    }).finally(() => setReady(true));
  }, []);

  const refresh = useCallback(() => sync(), [sync]);
  useEffect(() => {
    refresh();
    const storage = (e: StorageEvent) => { if (e.key === storageKey) refresh(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', storage);
    };
  }, [refresh]);

  return <Favorites.Provider value={{ ...collection, ready, error, toggle: sync, refresh }}>
    {children}
    {error && <div className="sync-error glass" role="alert">{error}<button className="text-link" onClick={refresh}>重新同步</button></div>}
  </Favorites.Provider>;
}

export function useFavorites() {
  return useContext(Favorites);
}

export function SaveGame({ game, compact = false }: { game: SavedGame; compact?: boolean }) {
  const { games, toggle } = useFavorites();
  const saved = games.some(g => g.slug === game.slug);
  const label = saved ? '取消收藏' : '收藏';
  return <button type="button" className={compact ? 'icon-button card-save' : 'text-link'}
    aria-label={label + ' ' + game.title} aria-pressed={saved}
    onClick={() => toggle({ slug: game.slug, title: game.title, category: game.category })}>
    <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} aria-hidden />
    {!compact && label}
  </button>;
}
