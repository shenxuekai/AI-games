import { achievements } from '@arcade-ranking';
import { Award, Compass, Flag, Medal, Sparkles, Trophy, CalendarCheck2 } from 'lucide-react';
import type { milestones } from '@arcade-server/discovery';

export function Badges({ stats }: { stats: ReturnType<typeof milestones> }) {
  const icons = [Flag, Compass, Sparkles, Trophy, CalendarCheck2, Medal];
  const badges = achievements.map((badge, index) => ({ ...badge, value: stats[badge.key], icon: icons[index] }));
  return <section className="glass admin-panel badge-panel" aria-label="玩家成就">
    <h2><Award size={21} aria-hidden />我的成就<small>已解锁 {badges.filter(b => b.value >= b.goal).length} / {badges.length}</small></h2>
    <p>累计游玩 {stats.plays} 局 · 体验 {stats.games} 款 · 提交 {stats.scores} 次 · 挑战达成 {stats.days} 天</p>
    <div className="badge-grid">
      {badges.map(({ icon: Icon, name, label, value, goal }) => <article key={name} data-earned={value >= goal}>
        <div><Icon size={24} aria-hidden /></div>
        <strong>{name}</strong>
        <small>{label} <span>{value >= goal ? '已解锁' : `${value} / ${goal}`}</span></small>
        <progress value={Math.min(value, goal)} max={goal} aria-label={name} />
      </article>)}
    </div>
    <small>按登录开局和核验成功的游客补交成绩统计，每次挑战按北京时间结算。</small>
  </section>;
}
