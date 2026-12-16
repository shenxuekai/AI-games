'use client';

import { Award, Send, Trophy } from 'lucide-react';
import { achievements, displayScore } from '@arcade-ranking';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { playerRoundEvent, type PlayerRoundEvent } from '@arcade-player';
import { isRankedProof, type Leaderboard, type PlayerProfile, type RankedProof, type RankingBoard, type RoundTicket } from '@arcade-ranking';
import { playRequest, RankingRequestError } from '@/lib/ranking-client';
import type { Game } from '@/lib/game';
import { PlayerAuth } from '@/components/ui/player-auth';
import { useFavorites } from '@/components/ui/favorites';
import { GameLeaderboard } from './leaderboard';
import { GamePlayer, type PlayOptions } from './player';

interface PendingRound extends RoundTicket {
  score: number;
  proof: RankedProof;
}

function readPending(key: string): PendingRound | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null') as (PendingRound & { moves?: unknown }) | null;
    const proof = saved?.proof ?? saved?.moves;
    if (saved && typeof saved.token === 'string' && saved.expiresAt > Date.now()
      && Number.isSafeInteger(saved.score) && saved.score >= 0 && isRankedProof(proof)) {
      return { token: saved.token, expiresAt: saved.expiresAt, score: saved.score, proof };
    }
  } catch {
    // The current round still works when tab storage is unavailable.
  }
  return null;
}

function storePending(key: string, result: PendingRound | null) {
  try {
    if (result) sessionStorage.setItem(key, JSON.stringify(result));
    else sessionStorage.removeItem(key);
  } catch {
    // The current round stays in memory for the sign-in dialog.
  }
}

export function RankedPlay({ game, version, rules, children, autoPlay, ...options }: { game: Game; version: string; rules: RankingBoard; children: ReactNode } & PlayOptions) {
  const root = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const round = useRef<Promise<RoundTicket | null> | null>(null);
  const boardRequest = useRef(0);
  const key = `youxia:pending:${version}`;
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [autoStart,setAutoStart]=useState(false);
  const [pending, setPending] = useState<PendingRound | null>(null);
  const [notice, setNotice] = useState('');
  const [receipt, setReceipt] = useState<{ best:number; rank:number; change:string; unlocked:string[] } | null>(null);
  const generation = useRef(0);
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [authKey, setAuthKey] = useState(0);
  const { refresh, player: account } = useFavorites();

  const refreshBoard = useCallback(async () => {
    const request = ++boardRequest.current;
    try {
      const data = await playRequest<Leaderboard>(`board?game=${encodeURIComponent(game.slug)}`);
      if (request !== boardRequest.current) return;
      setBoard(data);
      setPlayer(data.player);
      setUnavailable(false);
      return data;
    } catch {
      if (request === boardRequest.current) setUnavailable(true);
    }
  }, [game.slug]);

  useEffect(() => {
    void refreshBoard();
    return () => { boardRequest.current++; };
  }, [refreshBoard, account?.nickname]);

  useEffect(() => {
    const container = root.current;
    if (!container) return;
    const saved=readPending(key);
    setPending(saved);
    setAutoStart(!saved);

    function onRound(event: Event) {
      const detail = (event as CustomEvent<PlayerRoundEvent>).detail;
      if (detail.type === 'reset' || detail.type === 'started') {
        generation.current++;
        setReceipt(null);
        round.current = null;
        if (detail.type === 'started') {
          const attempt = playRequest<RoundTicket>('start', { version }).catch((error) => {
            if (round.current === attempt && error instanceof RankingRequestError && error.status === 429) {
              setNotice(error.message);
            }
            return null;
          });
          round.current = attempt;
        }
        setPending(null);
        storePending(key, null);
        setNotice('');
        return;
      }
      if (detail.type !== 'finished') return;
      const { score } = detail;
      const proof = rules.kind==='casual'?{}:detail.proof;
      const attempt = round.current;
      if (!attempt || !isRankedProof(proof)) {
        setNotice('这局可查看本机成绩。重新挑战后可以提交榜单。');
        return;
      }
      void attempt.then((ticket) => {
        if (round.current !== attempt) return;
        if (!ticket || ticket.expiresAt <= Date.now()) {
          setNotice((message) => message || '这局暂时无法提交榜单，可以重新挑战。');
          return;
        }
        const result = { ...ticket, score, proof };
        setPending(result);
        storePending(key, result);
      });
    }

    container.addEventListener(playerRoundEvent, onRound);
    return () => {
      round.current = null;
      container.removeEventListener(playerRoundEvent, onRound);
    };
  }, [key, version, rules.kind]);

  function openAuth() {
    setAuthKey(value => value + 1);
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }

  async function signOut() {
    setSigningOut(true);
    try {
      await playRequest('logout', {});
      refresh();
      setPlayer(null);
      setReceipt(null);
      setBoard(null);
      void refreshBoard();
    } catch (error) {
      if (error instanceof Error) setNotice(error.message);
    } finally {
      setSigningOut(false);
    }
  }

  async function submit() {
    if (!pending) return;
    if (!player) {
      openAuth();
      return;
    }
    const result = pending;
    const turn = generation.current;
    setSubmitting(true);
    setNotice('');
    try {
      const before = board?.player?.nickname === player.nickname ? board : await refreshBoard();
      const accepted = await playRequest<{ score: number }>('submit', { token: result.token, proof: result.proof, score: result.score });
      setPending((current) => current?.token === result.token ? null : current);
      if (readPending(key)?.token === result.token) storePending(key, null);
      if (generation.current === turn) setNotice(`成绩已提交 · ${displayScore(accepted.score,rules.unit,rules.format)}`);
      let after = await refreshBoard();
      // An accepted round must have an all-time best. Retry only the read on a transient failure.
      if (generation.current === turn && (!after || (after.player?.nickname === player.nickname && !after.overall.best))) {
        after = await refreshBoard();
      }
      window.dispatchEvent(new Event('arcade-accepted'));
      const best = after?.overall.best;
      if (best && generation.current === turn && after?.player?.nickname === player.nickname) {
        const prev = before?.overall.best;
        const change = !before ? '总榜已更新' : !prev ? '首次上榜'
          : prev.rank > best.rank ? `上升 ${prev.rank-best.rank} 名`
          : prev.rank < best.rank ? `下降 ${best.rank-prev.rank} 名`
          : prev.score !== best.score ? '刷新个人最佳' : '排名不变';
        const unlocked = achievements.filter(({key,goal})=>before?.progress && before.progress[key] < goal &&
          after.progress && after.progress[key] >= goal).map(a=>a.name);
        setReceipt({ best:best.score, rank:best.rank, change, unlocked });
      }
    } catch (error) {
      if (turn !== generation.current) return;
      if (error instanceof RankingRequestError && error.status === 401) {
        setPlayer(null);
        openAuth();
      } else {
        setNotice(error instanceof Error ? error.message : '提交失败，请重试。');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="play-layout" ref={root}>
      <div className="ranked-player">
        <GamePlayer game={game} {...options} autoPlay={autoPlay && autoStart} />
        {(pending || notice) && <div className="glass rank-submit" aria-label="公开成绩">
          {pending && <>
            <span>本局成绩 · <strong>{displayScore(pending.score,rules.unit,rules.format)}</strong></span>
            <button type="button" className="button primary" disabled={submitting} onClick={submit}>
              <Send size={16} aria-hidden />{submitting ? '正在提交…' : player ? '提交成绩' : '登录后提交'}
            </button>
          </>}
          {notice && <p role="status">{notice}</p>}
          {receipt && player && <section className="round-receipt" aria-label="本局结算" aria-live="polite">
            <Trophy size={23} aria-hidden />
            <div><small>个人最佳</small><strong>{displayScore(receipt.best,rules.unit,rules.format)}</strong></div>
            <div><small>总榜排名</small><strong>第 {receipt.rank} 名</strong></div>
            <b>{receipt.change}</b>
            {receipt.unlocked.length>0 && <div className="unlock"><Award size={19} aria-hidden />
              解锁成就 · {receipt.unlocked.join('、')}</div>}
          </section>}
        </div>}
      </div>
      <aside className="ranked-sidebar">
        <GameLeaderboard
          slug={game.slug}
          rules={rules} board={board} unavailable={unavailable} player={player} signingOut={signingOut}
          retry={refreshBoard} signIn={openAuth} signOut={signOut}
        />
        {children}
      </aside>
      <dialog ref={dialog} className="nav-dialog player-auth" aria-labelledby="player-auth-title">
        <PlayerAuth key={authKey} close={() => dialog.current?.close()} onSuccess={p => { setPlayer(p); void refreshBoard(); }} />
      </dialog>
    </div>
  );
}
