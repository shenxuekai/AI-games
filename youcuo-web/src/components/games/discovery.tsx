'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, CalendarCheck2, CheckCircle2, Clock3, Flame, Gamepad2, Play } from 'lucide-react';
import type { discovery } from '@arcade-server/discovery';
import { useFavorites } from '@/components/ui/favorites';
import { playRequest } from '@/lib/ranking-client';
import { gameArtwork, type Game } from '@/lib/game';

type Entry = Pick<Game, 'slug' | 'title' | 'category' | 'coverUrl'>;
type Activity = ReturnType<typeof discovery>;
const guestKey = 'youzuoji:recent';

export function guestHistory(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(guestKey) || '[]');
    return Array.isArray(list) ? list.filter(s => typeof s === 'string').slice(0, 8) : [];
  } catch { return []; }
}

export function recentGuestPlay(slug: string) {
  try {
    localStorage.setItem(guestKey, JSON.stringify([slug, ...guestHistory().filter(s => s !== slug)].slice(0, 8)));
  } catch { /* The game can still run without local storage. */ }
}

function useActivity() {
  const { player } = useFavorites();
  const [data, setData] = useState<Activity | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let request = 0;
    let timer: ReturnType<typeof setTimeout>;
    function load() {
      const current = ++request;
      clearTimeout(timer);
      playRequest<Activity>('discovery').then(value => {
        if (request !== current) return;
        setFailed(false);
        setData(value.player ? value : { ...value, recent: guestHistory() });
        timer = setTimeout(load, value.refreshIn + 100);
      }).catch(() => {
        if (request !== current) return;
        setFailed(true);
        timer = setTimeout(load, 30000);
      });
    }
    load();
    window.addEventListener('focus', load);
    window.addEventListener('arcade-accepted', load);
    return () => {
      request++;
      clearTimeout(timer);
      window.removeEventListener('focus', load);
      window.removeEventListener('arcade-accepted', load);
    };
  }, [player?.nickname]);
  return { data: data?.player === (player?.nickname ?? null) ? data : null, failed };
}

function Art({ game }: { game: Entry }) {
  const url = gameArtwork(game.slug, game.coverUrl);
  return <div className="discovery-art" style={url ? { backgroundImage: `url(${url})` } : undefined}>
    {!url && <Gamepad2 aria-hidden />}
  </div>;
}

export function ChallengeLabel({ slug }: { slug: string }) {
  const { data } = useActivity();
  if (data?.slug !== slug) return null;
  return <span className="challenge-label"><CalendarCheck2 size={15} aria-hidden />
    {data.completed ? '今日挑战已完成' : '今日挑战 · 提交有效成绩即可完成'}
  </span>;
}

export function Discover({ games, mode = 'home' }: { games: Entry[]; mode?: 'home' | 'popular' | 'recent' }) {
  const { data, failed } = useActivity();
  if (!data) return failed ? <p className="empty-panel">游玩记录暂时无法加载，稍后将自动重试。</p>
    : <div className="activity-loading" role="status">正在加载游玩记录…</div>;
  const bySlug = new Map(games.map(game => [game.slug, game]));
  const today = data.slug && bySlug.get(data.slug);
  const ranked = data.popular.filter(item => bySlug.has(item.slug));
  const recent = data.recent.map(slug => bySlug.get(slug)).filter(g => !!g);
  const list = <section className="glass admin-panel popularity" aria-label="热门排行榜">
    <header className="section-heading">
      <h2><Flame size={20} aria-hidden />近 7 天热玩</h2>
      {mode === 'home' && <a className="text-link" href="/popular">全部排名<ArrowUpRight size={15} aria-hidden /></a>}
    </header>
    {ranked.length ? <ol>
      {ranked.slice(0, mode === 'home' ? 5 : undefined).map(item => {
        const g = bySlug.get(item.slug)!;
        return <li key={item.slug}><a href={`/games/${item.slug}`}>
          <b data-rank={item.position}>{String(item.position).padStart(2, '0')}</b>
          <Art game={g} /><strong>{g.title}</strong><small>{item.plays.toLocaleString('zh-CN')} 次</small>
        </a></li>;
      })}
    </ol> : <p>近 7 天还没有公开游玩记录。</p>}
  </section>;
  if (mode === 'popular') return list;
  const history = recent.length || mode === 'recent' ? <section className="recent-list" aria-label="最近玩过">
    <h2><Clock3 size={19} aria-hidden />最近玩过</h2>
    {recent.length ? <div>{recent.map(g =>
      <a key={g.slug} href={`/games/${g.slug}`}><Art game={g} /><strong>{g.title}</strong></a>
    )}</div> : <p>开始一局游戏后，可以在这里快速返回。</p>}
  </section> : null;
  if (mode === 'recent') return history;
  const cover = today && gameArtwork(today.slug, today.coverUrl);
  return <div className="discovery-wrap">
    <div className={today ? 'discovery-split' : ''}>
      {today && <section className="daily-quest glass" aria-label="每日挑战"
        style={cover ? { backgroundImage: `url(${cover})` } : undefined}>
        <div>
          <strong><CalendarCheck2 size={17} aria-hidden />每日挑战 · 北京时间零点更新</strong>
          <h2>{today.title}</h2>
          <p>{data.completed ? '今天的挑战已完成，明天再来。' : '完成一局并提交有效成绩，点亮今日徽章。'}</p>
          <a className="button primary" href={`/games/${today.slug}`}>
            {data.completed ? <CheckCircle2 size={17} aria-hidden /> : <Play size={16} fill="currentColor" aria-hidden />}
            {data.completed ? '已完成 · 再玩一局' : '开始今日挑战'}
          </a>
        </div>
      </section>}
      {list}
    </div>
    {history}
  </div>;
}
