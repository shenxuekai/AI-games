'use client';

import { Trophy } from 'lucide-react';
import { ReportButton } from '@/components/ui/report';
import { useState } from 'react';
import { displayScore, type Leaderboard, type PlayerProfile, type RankingBoard } from '@arcade-ranking';

interface Props {
  slug:string;
  rules: RankingBoard;
  board: Leaderboard | null;
  unavailable: boolean;
  player: PlayerProfile | null;
  signingOut: boolean;
  retry: () => void;
  signIn: () => void;
  signOut: () => void;
}

export function GameLeaderboard({ slug,rules, board, unavailable, player, signingOut, retry, signIn, signOut }: Props) {
  const [period, setPeriod] = useState<'week' | 'overall'>('week');
  const ranking = board?.[period];

  return (
    <section className="glass leaderboard" aria-labelledby="leaderboard-title">
      <header className="leaderboard-title">
        <Trophy size={20} aria-hidden /><h2 id="leaderboard-title">{rules.title}</h2>
      </header>
      <p className="board-trust" data-casual={rules.kind==='casual'}>
        {rules.kind==='casual'?'休闲榜 · 仅检查成绩范围，未复算对局':'认证榜 · 服务端复算对局'}
        {rules.kind && <span>{rules.minimum}–{rules.maximum} {rules.unit} · {rules.scoreOrder==='asc'?'越小越好':'越大越好'}</span>}
      </p>
      <div className="leaderboard-periods" role="group" aria-label="榜单周期">
        <button type="button" aria-pressed={period === 'week'} onClick={() => setPeriod('week')}>本周榜</button>
        <button type="button" aria-pressed={period === 'overall'} onClick={() => setPeriod('overall')}>总榜</button>
      </div>
      {unavailable ? (
        <div className="leaderboard-empty">
          <p>榜单暂时无法加载。</p><button type="button" className="button secondary compact" onClick={retry}>刷新榜单</button>
        </div>
      ) : !ranking ? <p className="leaderboard-empty" role="status">正在加载榜单…</p>
        : ranking.entries.length ? (
          <table className="leaderboard-table" aria-label={period === 'week' ? '本周成绩' : '总榜成绩'}>
            <thead><tr><th scope="col">名次</th><th scope="col">玩家</th><th scope="col">{rules.column}</th></tr></thead>
            <tbody>{ranking.entries.map((entry) => (
              <tr key={entry.nickname} data-mine={entry.isMine || undefined}>
                <td>{entry.rank}</td><td aria-label={entry.nickname}>{entry.publicId?<a className="player-link" href={'/players/'+entry.publicId}>{entry.nickname}</a>:entry.nickname}
                  {!entry.isMine && entry.reportKey && <ReportButton compact subject={{source:'score',game:slug,period,name:entry.nickname,key:entry.reportKey}}/>}
                </td><td>{rules.format==='echo'?displayScore(entry.score,'',rules.format):entry.score}</td>
              </tr>
            ))}</tbody>
          </table>
        ) : <p className="leaderboard-empty">还没有玩家上榜。</p>}
      {period === 'week' && <p className="leaderboard-note">北京时间周一 00:00 换周</p>}
      <div className="leaderboard-account">
        {player ? (
          <>
            <span>{player.nickname}</span>
            <button type="button" className="text-link" onClick={signOut} disabled={signingOut}>退出</button>
            {ranking && <p className="leaderboard-best">
              {ranking.best ? `我的最佳 ${displayScore(ranking.best.score,rules.unit,rules.format)} · 第 ${ranking.best.rank} 名` : '我的最佳 · 暂无上榜成绩'}
            </p>}
          </>
        ) : <button type="button" className="text-link" onClick={signIn}>登录查看我的成绩</button>}
      </div>
    </section>
  );
}
