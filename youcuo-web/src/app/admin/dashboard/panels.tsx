'use client';

import Link from 'next/link';
import { ArrowDown, ArrowUp, ArrowUpDown, Gamepad2 } from 'lucide-react';
import { useState } from 'react';
import type { Dashboard, Metrics } from '@arcade-server/dashboard';
import { gameArtwork } from '@/lib/game';
import styles from './dashboard.module.css';

const measures = [
  { field: 'plays', name: '游玩次数', short: '游玩' },
  { field: 'active', name: '活跃玩家', short: '活跃' },
  { field: 'scores', name: '成功入榜', short: '入榜' },
  { field: 'rejections', name: '异常次数', short: '异常' },
] as const;
const count = new Intl.NumberFormat('zh-CN');

export function GameBreakdown({ games, unassigned }: Pick<Dashboard, 'games' | 'unassigned'>) {
  const [sort, setSort] = useState<{ field: keyof Metrics; ascending: boolean }>({ field: 'plays', ascending: false });
  const sorted = [...games].sort((a, b) => (a[sort.field] - b[sort.field]) * (sort.ascending ? 1 : -1));
  const max = Math.max(1, ...games.map(game => game[sort.field]));
  return (
    <section className={`glass ${styles.panel}`} aria-labelledby="breakdown">
      <header className={styles.panelHead}>
        <h2 id="breakdown">分游戏统计</h2>
        <small>已发布 {count.format(games.length)} 款</small>
      </header>
      {games.length ? (
        <div className={styles.tableWrap}>
          <table className={styles.table} aria-labelledby="breakdown">
            <thead>
              <tr>
                <th scope="col">游戏</th>
                {measures.map(({ field, name, short }) => {
                  const selected = field === sort.field;
                  const Icon = !selected ? ArrowUpDown : sort.ascending ? ArrowUp : ArrowDown;
                  return (
                    <th key={field} scope="col" aria-sort={selected ? (sort.ascending ? 'ascending' : 'descending') : undefined}>
                      <button type="button" aria-label={`按${name}排序`} onClick={() => setSort({ field, ascending: selected && !sort.ascending })}>
                        {short}<Icon size={13} aria-hidden />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sorted.map(game => {
                const art = gameArtwork(game.slug, game.coverUrl);
                return (
                  <tr key={game.slug}>
                    <th scope="row">
                      <Link href={game.hidden ? `/admin/library/${game.slug}` : `/games/${game.slug}`} prefetch={false}>
                        <span className={styles.cover} style={art ? { backgroundImage: `url(${art})` } : undefined}>
                          {!art && <Gamepad2 size={20} aria-hidden />}
                        </span>
                        <span>{game.title}{game.hidden ? ' · 已下架' : ''}</span>
                      </Link>
                    </th>
                    {measures.map(({ field }) => (
                      <td key={field} data-tone={field}>
                        {count.format(game[field])}
                        {field === sort.field && <span className={styles.meter} aria-hidden>
                          <span style={{ width: `${100 * game[field] / max}%` }} />
                        </span>}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <div className={styles.empty}><Gamepad2 size={32} aria-hidden />发布游戏后可在这里查看数据</div>}
      {unassigned > 0 && <p className={styles.note}>另有 {count.format(unassigned)} 次异常未关联到具体游戏。</p>}
    </section>
  );
}

export function Trend({ points }: { points: (Metrics & { label: string })[] }) {
  const [metric, setMetric] = useState<keyof Metrics>('plays');
  const [hover, setHover] = useState<number | null>(null);
  const peak = Math.max(...points.map(point => point[metric]));
  const top = Math.max(2, Math.ceil(peak / 2) * 2);
  const step = Math.ceil(points.length / 6);
  const selected = points[hover ?? points.length - 1];
  return (
    <section className={`glass ${styles.panel}`} aria-labelledby="trend" data-tone={metric}>
      <header className={styles.panelHead}>
        <h2 id="trend">数据趋势</h2>
        <select aria-label="趋势指标" value={metric} onChange={event => setMetric(event.target.value as keyof Metrics)}>
          {measures.map(({ field, name }) => <option value={field} key={field}>{name}</option>)}
        </select>
      </header>
      <div className={styles.readout} aria-live="polite">
        <span>{selected.label}</span><strong>{count.format(selected[metric])}</strong>
      </div>
      <div className={styles.chart} onPointerLeave={() => setHover(null)}>
        <div className={styles.axis} aria-hidden><span>{count.format(top)}</span><span>{count.format(top / 2)}</span><span>0</span></div>
        <div className={styles.bars}>
          {points.map((point, index) => (
            <button type="button" key={point.label} aria-label={`${point.label}，${point[metric]}`}
              onPointerEnter={() => setHover(index)} onFocus={() => setHover(index)} onBlur={() => setHover(null)}
              onClick={() => setHover(index)} data-selected={point === selected || undefined}>
              <span className={styles.bar} style={{ height: `${100 * point[metric] / top}%` }} />
              {(index === points.length - 1 || (index % step === 0 && index < points.length - step)) &&
                <span className={styles.tick}>{point.label}</span>}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
