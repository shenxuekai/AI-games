import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowLeft, ChevronLeft, ChevronRight, Gamepad2, RefreshCw, ShieldAlert, ShieldCheck, Trophy, UsersRound,
} from 'lucide-react';
import type { Dashboard } from '@arcade-server/dashboard';
import { adminDashboard } from '@/lib/backend';
import { firstQuery } from '@/lib/game';
import { GameBreakdown, Trend } from './panels';
import { ServiceHealth, StorageHealth } from './service-health';
import { PlayInsights } from './insights';
import styles from './dashboard.module.css';

export const metadata: Metadata = { title: '数据看板' };

const reasons: Record<string, string> = {
  invalid_body: '请求格式错误', invalid_token: '凭证无效', unknown_round: '找不到对局',
  wrong_player: '账号不匹配', expired: '对局已过期', rules_changed: '赛制已结束',
  invalid_proof: '成绩核对失败', rate_limited: '提交过于频繁',
  score_mismatch: '成绩与复算不符', round_locked: '同局核验多次失败',
};
const date = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit' });
const time = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const count = new Intl.NumberFormat('zh-CN');

function url(days: number, page = 1) {
  return `/admin/dashboard?days=${days}${page === 1 ? '' : '&page=' + page}`;
}

function Overview({ totals }: Pick<Dashboard, 'totals'>) {
  const items = [
    { name: '游玩次数', value: totals.plays, icon: Gamepad2, tone: 'plays',
      info: `游客开局 ${count.format(totals.guests)} 次` },
    { name: '活跃玩家', value: totals.active, icon: UsersRound, tone: 'active', info: '开局或上榜的去重账号' },
    { name: '成绩提交量', value: totals.scores, icon: Trophy, tone: 'scores',
      info: `已入榜 · 共 ${count.format(totals.scores + totals.rejections)} 次提交` },
    { name: '异常次数', value: totals.rejections, icon: ShieldAlert, tone: 'rejections',
      info: `按分钟合并为 ${count.format(totals.groups)} 条` },
  ];
  return (
    <dl className={styles.overview} aria-label="数据概览">
      {items.map(({ name, value, icon: Icon, tone, info }) => (
        <div className={`glass ${styles.metric}`} key={tone} data-tone={tone}>
          <dt><span><Icon size={20} aria-hidden /></span>{name}</dt>
          <dd><strong>{count.format(value)}</strong><small>{info}</small></dd>
        </div>
      ))}
    </dl>
  );
}

function Exceptions({ data, error }: { data: Dashboard; error?: string }) {
  const { records, days, page, pages } = data;
  return (
    <section className={`glass ${styles.panel}`} aria-labelledby="exceptions" id="records">
      <header className={styles.panelHead}>
        <h2 id="exceptions">异常记录</h2>
        {pages > 1 ? (
          <nav className={styles.pager} aria-label="异常记录分页">
            {page > 1 && <Link href={url(days, page - 1) + '#records'} aria-label="上一页"><ChevronLeft size={17} /></Link>}
            <span>{page} / {pages}</span>
            {page < pages && <Link href={url(days, page + 1) + '#records'} aria-label="下一页"><ChevronRight size={17} /></Link>}
          </nav>
        ) : <small>按时间倒序</small>}
      </header>
      {error && <p role="alert" className="form-error">{error}</p>}
      {records.length ? (
        <ul className={styles.records}>
          {records.map((record, index) => (
            <li key={index}>
              <div>
                <strong>{record.nickname ?? '未知账号'}</strong>
                <small>{record.title ?? '未关联游戏'}</small>
              </div>
              <div>
                <span>{reasons[record.reason] ?? '其他异常'} × {count.format(record.occurrences)}</span>
                <time dateTime={new Date(record.minute).toISOString()}>{date.format(record.minute)} {time.format(record.minute)}</time>
              </div>
              <details className="review-record">
                <summary>{record.reviewed ? '已核对' : record.note !== null ? '有新增 · 待复核' : '待核对'}</summary>
                <form method="post" action={`/admin/manage/review?days=${days}&page=${page}`}>
                  <input type="hidden" name="minute" value={record.minute} />
                  <input type="hidden" name="game" value={record.gameSlug} />
                  <input type="hidden" name="player" value={record.playerId} />
                  <input type="hidden" name="reason" value={record.reason} />
                  <input type="hidden" name="count" value={record.occurrences} />
                  <label>处理说明<input name="note" maxLength={160} placeholder="选填，仅管理员可见" defaultValue={record.note ?? ''} /></label>
                  <button className="button secondary compact">{record.reviewed ? '更新说明' : '标记已核对'}</button>
                </form>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.empty}><ShieldCheck aria-hidden size={31} />这段时间没有异常提交</div>
      )}
    </section>
  );
}

export default async function DashboardPage({ searchParams }: {
  searchParams: Promise<{ days?: string; page?: string; error?: string }>;
}) {
  const query = await searchParams;
  const requested = firstQuery(query.days);
  const days = requested === '1' ? 1 : requested === '30' ? 30 : 7;
  const data = await adminDashboard(days, Number(firstQuery(query.page)));
  if (!data) redirect('/admin/login?next=dashboard');
  const range = days === 1 ? date.format(data.now) : `${date.format(data.from)} – ${date.format(data.now)}`;
  const points = data.trend.map(({ at, plays, active, scores, rejections }) => ({
    label: days === 1 ? time.format(at) : date.format(at), plays, active, scores, rejections,
  }));
  return (
    <div className={styles.dashboard}>
      <header className={styles.title}>
        <div>
          <Link className="text-link" href="/admin"><ArrowLeft size={16} aria-hidden />管理后台</Link>
          <h1>数据看板</h1>
          <p>{range} · 北京时间 {time.format(data.now)} 更新</p>
        </div>
        <div className={styles.tools}>
          <nav aria-label="统计时间">
            {([1, 7, 30] as const).map(period => (
              <Link key={period} href={url(period)} prefetch={false} aria-current={days === period ? 'page' : undefined}>
                {period === 1 ? '今日' : `近 ${period} 天`}
              </Link>
            ))}
          </nav>
          <a className="icon-button" href={url(days, data.page)} aria-label="刷新数据" title="刷新数据">
            <RefreshCw size={17} aria-hidden />
          </a>
        </div>
      </header>
      <ServiceHealth />
      <StorageHealth />
      <Overview totals={data.totals} />
      <PlayInsights games={data.games} visits={data.visits} days={days} />
      <div className={styles.panels}>
        <GameBreakdown games={data.games} unassigned={data.unassigned} />
        <div className={styles.side}>
          <Trend key={days} points={points} />
          <Exceptions data={data} error={firstQuery(query.error)} />
        </div>
      </div>
    </div>
  );
}
