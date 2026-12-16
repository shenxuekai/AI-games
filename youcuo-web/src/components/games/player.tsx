'use client';

import { Maximize, Minimize, Play, RotateCcw, Trophy } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { mountPlayer, type ProtocolCheck } from '@arcade-player';
import { gameArtwork, type Game } from '@/lib/game';
import { playRequest } from '@/lib/ranking-client';
import { useFavorites } from '@/components/ui/favorites';
import { TransitionLink } from '@/animations/route-motion';
import { recentGuestPlay } from './discovery';

export type PlayOptions={controls?:ReactNode;autoPlay?:boolean;hasNext?:boolean};
export function GamePlayer({ game, preview = false, autoPlay, controls, hasNext }: { game: Game; preview?: boolean } & PlayOptions) {
  const node = useRef<HTMLElement>(null);
  const { player, ready } = useFavorites();
  const guest = useRef(false);
  useEffect(() => { guest.current = ready && !player; }, [ready, player]);
  useEffect(()=>{
    if(ready&&game.saves)node.current?.dispatchEvent(new CustomEvent('save-account',{detail:player?.nickname??null}));
  },[ready,player?.nickname,game.saves]);
  const [check, setCheck] = useState<ProtocolCheck>({ step: 0, hint: '试玩一局，检查游戏与播放器的通信。' });
  const [mountedUrl, setMountedUrl] = useState('');
  const canLaunch = mountedUrl === game.assetUrl;
  const started = useRef(false);
  useEffect(()=>{
    if (!autoPlay || !canLaunch || started.current || node.current?.dataset.playerState) return;
    started.current=true;
    node.current?.querySelector<HTMLButtonElement>('[data-launch]')?.click();
  },[autoPlay,canLaunch]);
  const artwork = gameArtwork(game.slug, game.coverUrl);
  useEffect(() => {
    // Plain HTML games need not send any round messages. A public frame load counts once.
    const onLaunch = preview ? undefined : () => {
      if (guest.current) recentGuestPlay(game.slug);
      if (!game.rankedVersion) void playRequest('launch', { slug: game.slug }).catch(() => undefined);
    };
    if (!node.current) return;
    // These buttons use native listeners. Do not accept clicks on the server-rendered shell.
    const unmount = mountPlayer(node.current, onLaunch, preview ? setCheck : undefined);
    setMountedUrl(game.assetUrl);
    return unmount;
  }, [game.assetUrl, game.rankedVersion, game.slug, preview]);

  return (
    <section
      ref={node}
      className="player"
      aria-label={preview ? '游戏预览' : '游戏播放器'}
      data-player
      data-game={game.slug}
      data-version={game.versionId}
      data-ranked={!!game.rankedVersion}
      data-saves={!!game.saves && !preview}
      data-url={game.assetUrl}
      data-title={game.title}
      data-record-key={preview ? '' : `youxia:best:${game.slug}:${game.ruleset}`}
      data-score-unit={game.scoreUnit}
      data-score-format={game.ranking?.format}
      data-score-order={game.scoreOrder}
    >
      <div className="player-stage" data-stage>
        <div className="player-cover" data-cover>
          <div className="player-image" aria-hidden="true" style={artwork ? { backgroundImage: `url(${artwork})` } : undefined} />
          <button className="button primary" type="button" data-launch disabled={!canLaunch}><Play size={18} fill="currentColor" aria-hidden />{preview ? '试玩预览' : '开始游戏'}</button>
        </div>
        <div data-frame-host hidden />
        <div className="player-loading" role="status"><span /><b data-progress>连接游戏资源</b><small data-step>1 / 2</small>
          <progress aria-label="游戏加载进度" value={1} max={2} data-meter/>
          <div data-slow hidden><p>连接较慢，可以继续等待或重新加载。</p>
            <button type="button" className="button secondary compact" data-reconnect>重新加载</button>
          </div>
        </div>
        <div className="load-failed">
          <strong>这次没能打开游戏</strong>
          <p data-issue>请检查网络后重新加载。若仍有问题，可在游戏页反馈。</p>
          <button type="button" className="button primary" data-retry><RotateCcw size={17} aria-hidden />重新加载</button>
        </div>
        <button type="button" className="button primary stage-result" data-view-result><Trophy size={16} aria-hidden />查看结算</button>
        <button className="player-exit" type="button" aria-label="退出全屏" title="退出全屏" data-exit-fullscreen>
          <Minimize size={19} aria-hidden />
        </button>
      </div>
      {!preview && game.saves && <div className="save-panel" data-save-panel role="status" hidden />}
      {controls}
      <div className="player-toolbar">
        <p role="status" data-status>{preview ? '试玩确认后可以发布。' : '可直接全屏开始'}</p>
        <button className="button secondary compact" type="button" data-restart hidden><RotateCcw size={16} aria-hidden />重开</button>
        {!preview && <button className="button secondary compact replay" type="button" data-play-again><RotateCcw size={16} aria-hidden />再玩一局</button>}
        {hasNext && <TransitionLink className="button primary compact replay" prefetch={false} href={'/shuffle?play=1&skip='+game.slug}>下一款</TransitionLink>}
        <button className="button secondary compact" type="button" data-fullscreen disabled={!canLaunch}><Maximize size={16} aria-hidden />全屏</button>
      </div>
      <div className="scores" aria-label="游戏成绩" aria-live="polite">
        <div><span>本局成绩</span><strong data-current>—</strong></div>
        {!preview && <div><span><Trophy size={15} aria-hidden /> 本机最佳</span><strong data-best>—</strong></div>}
      </div>
      {preview && <section className="glass protocol-check" aria-label="通信检查">
        <h2>接入检查 · v1</h2>
        <ol>{['就绪', '开局', '结算', '对局记录（选填）'].map((step, index) =>
          <li key={step} data-pass={index < check.step}>{index < check.step ? '✓ ' : index + 1 + ' '}{step}</li>)}</ol>
        <p role="status" data-warning={check.warning}>{check.hint}</p>
      </section>}
    </section>
  );
}
