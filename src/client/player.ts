import { bindSave } from './save-bridge';
import { trackVisit } from './visit';
import { channel, protocolVersion } from '../shared/game-protocol.mjs';
import { displayScore, isRankedProof } from '../shared/ranking';

interface GameMessage {
  channel: 'youxia';
  version: 1;
  type: 'ready' | 'started' | 'finished' | 'save-read' | 'save-write';
  data?: string;
  value?: number;
  moves?: unknown;
  proof?: unknown;
}

export const playerRoundEvent = 'arcade-round';
export type PlayerRoundEvent = { type: 'reset' | 'started' } | { type: 'finished'; score: number; proof: unknown };

function isScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function getBest(key: string) {
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === '') return null;
    const value = Number(raw);
    return isScore(value) ? value : null;
  } catch {
    return null;
  }
}

function storeBest(key: string, value: number) {
  if (!key) return;
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // The current score still works when browser storage is unavailable.
  }
}

export type ProtocolCheck = { step: number; hint: string; warning?: boolean };

export function mountPlayer(root: HTMLElement, onLaunch?: () => void, check?: (result: ProtocolCheck) => void) {
  const listeners = new AbortController();
  const { signal } = listeners;
  const stage = root.querySelector<HTMLElement>('[data-stage]')!;
  const cover = root.querySelector<HTMLElement>('[data-cover]')!;
  const host = root.querySelector<HTMLElement>('[data-frame-host]')!;
  const status = root.querySelector<HTMLElement>('[data-status]')!;
  const current = root.querySelector<HTMLElement>('[data-current]')!;
  const bestDisplay = root.querySelector<HTMLElement>('[data-best]');
  const restart = root.querySelector<HTMLButtonElement>('[data-restart]')!;
  const fullscreen = root.querySelector<HTMLButtonElement>('[data-fullscreen]')!;
  const exit = root.querySelector<HTMLButtonElement>('[data-exit-fullscreen]')!;
  const recordKey = root.dataset.recordKey ?? '';
  const scoreUnit = root.dataset.scoreUnit ?? '';
  const ascending = root.dataset.scoreOrder === 'asc';
  const gameUrl = new URL(root.dataset.url!);
  gameUrl.searchParams.set('parentOrigin', location.origin);
  if (check) gameUrl.searchParams.set('inspect','1');

  let best = getBest(recordKey);
  let frame: HTMLIFrameElement | null = null;
  let timeout: number | undefined;
  let ready = false;
  let inRound = false;
  const format = (value: number) => displayScore(value,scoreUnit,root.dataset.scoreFormat);
  if (bestDisplay && best !== null) bestDisplay.textContent = format(best);

  function signalRound(detail: PlayerRoundEvent) {
    root.dispatchEvent(new CustomEvent(playerRoundEvent, { bubbles: true, detail }));
  }

  const ranked = root.dataset.ranked === 'true';
  let storage:ReturnType<typeof bindSave>|undefined;
  const enabled=root.dataset.saves==='true'&&!check;
  if(enabled&&new URLSearchParams(location.search).get('resume')==='1')gameUrl.searchParams.set('resume','1');
  // Archived originals predate the SDK and used these guest-only slots.
  const saveKey = !check && ranked && ['youxia:best:echo-express:v1','youxia:best:mist-voyage:v1'].includes(recordKey)
    ? recordKey.replace(':best:', ':progress:') : '';
  const version = root.dataset.version!;
  const progress = root.querySelector<HTMLElement>('[data-progress]')!;
  const step = root.querySelector<HTMLElement>('[data-step]')!;
  const meter=root.querySelector<HTMLProgressElement>('[data-meter]')!;
  const slow=root.querySelector<HTMLElement>('[data-slow]')!;
  const issue=root.querySelector<HTMLElement>('[data-issue]')!;
  let waiting:number|undefined;
  function stopLoading() {
    window.clearTimeout(timeout);
    window.clearTimeout(waiting);
    slow.hidden=true;
  }
  let visit: ReturnType<typeof trackVisit> | undefined;
  let notified = false;

  function launched() {
    if (notified) return;
    notified = true;
    onLaunch?.();
  }

  function fail(next: HTMLIFrameElement) {
    if (frame !== next || ready) return;
    stopLoading();
    issue.textContent=navigator.onLine?'请检查网络后重新加载。若仍有问题，可在游戏页反馈。':'网络已断开，请重新连接后重试。';
    visit?.close(true);
    frame = null;
    host.replaceChildren();
    host.hidden = true;
    root.dataset.playerState = 'failed';
    status.textContent = '游戏载入失败，请重试。';
    check?.({step:0,warning:true,hint:'启动超时，请检查入口和脚本是否可用。'});
  }

  function openGame() {
    storage?.dispose();storage=undefined;
    visit?.close();
    visit = undefined;
    notified = false;
    if (!check && version) {
      try { visit = trackVisit(version, stage); } catch { /* Allow play with restricted browser APIs. */ }
    }
    progress.textContent = '连接游戏资源';
    step.textContent = '1 / 2';
    stopLoading();
    meter.value=1;
    ready = false;
    inRound = false;
    current.textContent = '—';
    status.textContent = '正在载入游戏…';
    root.dataset.playerState = 'loading';
    signalRound({ type: 'reset' });
    check?.({ step: 0, hint: '等待游戏发出 ready。' });
    const next = document.createElement('iframe');
    next.className = 'player-frame';
    next.title = root.dataset.title ?? '游戏';
    next.referrerPolicy = 'no-referrer';
    next.setAttribute('sandbox', 'allow-scripts');
    // Buttons may render before their module listeners. Plain HTML may never send SDK messages.
    next.inert = true;
    next.addEventListener('error', () => fail(next), { once: true, signal });
    next.addEventListener('load', () => {
      if (frame !== next || ready) return;
      progress.textContent = '正在启动游戏';
      step.textContent = '2 / 2';
      meter.value=2;
      // A sandboxed iframe also fires load on an HTTP error. No SDK means no ready handshake.
      if (!ranked) {
        void fetch(gameUrl, { method:'HEAD', credentials:'omit', signal }).then(res=>{
          if (signal.aborted || frame !== next || ready) return;
          if (!res.ok) return fail(next);
          stopLoading();
          next.inert = false;
          root.dataset.playerState = 'plain';
          status.textContent = '游戏已载入';
          check?.({step:0,warning:true,hint:'普通 HTML 已载入，正在等待 SDK 的就绪信号。'});
          visit?.ready(true);
          launched();
        }).catch(()=>{ if (!signal.aborted && !ready) fail(next); });
      }
    }, { once: true, signal });
    next.src = gameUrl.href;
    frame = next;
    if(enabled)storage=bindSave(root,(type,data=null)=>{
      if(next===frame)next.contentWindow?.postMessage({channel,version:protocolVersion,type,data},'*');
    },openGame);
    host.replaceChildren(next);
    host.hidden = false;
    cover.hidden = true;
    restart.hidden = false;
    waiting=window.setTimeout(()=>{slow.hidden=false;},2500);
    timeout = window.setTimeout(() => fail(next), 10000);
    if (navigator.onLine===false) fail(next);
  }

  window.addEventListener('message', (event: MessageEvent<Partial<GameMessage>>) => {
    if (!frame || event.source !== frame.contentWindow || event.origin !== 'null') return;
    const message = event.data;
    if (!message || typeof message !== 'object' || message.channel !== channel) return;
    const warn = (hint: string) => check?.({ step: inRound ? 2 : ready ? 1 : 0, warning: true, hint });
    if (message.version !== protocolVersion) return warn('通信版本不匹配，请使用 version 1。');

    if (ready && (message.type === 'save-read' || message.type === 'save-write')) {
      if(storage){
        if(message.type==='save-read')void storage.read();
        else storage.write(message.data);
        return;
      }
      // The iframe has an opaque sandbox origin. Respond only on the verified current window.
      const reply = (type:string,data:string|null=null) =>
        frame?.contentWindow?.postMessage({channel,version:protocolVersion,type,data}, '*');
      if (!saveKey) {
        if (message.type==='save-read') reply('save-restore');
        return;
      }
      try {
        if (message.type==='save-read') reply('save-restore',localStorage.getItem(saveKey));
        else if (typeof message.data==='string' && message.data.length <= 48000)
          localStorage.setItem(saveKey,message.data);
        else reply('save-error');
      } catch {
        if (message.type==='save-read') reply('save-restore');
        reply('save-error');
      }
      return;
    }

    if (message.type === 'ready') {
      if (ready) return warn('同一个页面只需发送一次 ready。');
      ready = true;
      visit?.ready();
      launched();
      frame.inert = false;
      check?.({ step: 1, hint: '就绪信号正常，请开始一局游戏。' });
      root.dataset.playerState = 'ready';
      stopLoading();
      status.textContent = '游戏已就绪';
    } else if (ready && message.type === 'started') {
      check?.({ step: 2, hint: '开局信号正常，请完成本局并检查结算。' });
      visit?.start();
      inRound = true;
      root.dataset.playerState = 'playing';
      current.textContent = '—';
      status.textContent = '游戏进行中';
      signalRound({ type: 'started' });
    } else if (inRound && message.type === 'finished' && isScore(message.value)) {
      inRound = false;
      visit?.finish();
      root.dataset.playerState = 'finished';
      const value = message.value;
      current.textContent = format(value);
      const improved = best === null || (ascending ? value < best : value > best);
      if (improved) {
        best = value;
        storeBest(recordKey, value);
        if (bestDisplay) bestDisplay.textContent = format(value);
      }
      status.textContent = improved && recordKey ? '本局已结算 · 刷新本机纪录' : '本局已结算';
      const proof = message.proof ?? message.moves;
      if (check) {
        if (proof === undefined) check({ step: 3, hint: '本机成绩通信通过，未提供对局记录。' });
        else if (isRankedProof(proof)) check({ step: 4, hint: '通信检查通过。对局记录格式有效，公开榜单另需服务端核验。' });
        else check({ step: 3, warning: true, hint: '成绩有效，但对局记录格式或大小不符合要求。' });
      }
      signalRound({ type: 'finished', score: value, proof });
    } else {
      warn(!ready ? '请先发送 ready。' : !inRound ? '请先发送 started，每局只能结算一次。' : '请使用 finished 和非负安全整数 value 结算。');
    }
  }, { signal });

  root.querySelector<HTMLButtonElement>('[data-launch]')!.addEventListener('click', openGame, { signal });
  window.addEventListener('offline',()=>{
    if (frame && root.dataset.playerState==='loading') fail(frame);
  },{signal});
  window.addEventListener('online',()=>{
    if (root.dataset.playerState==='failed') issue.textContent='网络已恢复，可以重新加载游戏。';
  },{signal});
  root.querySelector('[data-reconnect]')!.addEventListener('click',openGame,{signal});
  root.querySelector('[data-play-again]')?.addEventListener('click',openGame,{signal});
  root.querySelector('[data-retry]')!.addEventListener('click', openGame, { signal });
  root.querySelector('[data-view-result]')!.addEventListener('click', async () => {
    if (document.fullscreenElement === stage) await document.exitFullscreen().catch(()=>{});
    stage.removeAttribute('data-expanded');
    root.querySelector('.scores')?.scrollIntoView({block:'center'});
  }, { signal });
  restart.addEventListener('click', openGame, { signal });
  // Keep the same sandbox alive through fullscreen and orientation changes.
  function focusGame() {
    frame?.focus({ preventScroll: true });
  }

  function leaveFullscreen() {
    if (document.fullscreenElement === stage) {
      void document.exitFullscreen().catch(() => { status.textContent = '请按 Esc 退出全屏。'; });
    } else {
      stage.removeAttribute('data-expanded');
      focusGame();
    }
  }

  fullscreen.addEventListener('click', async () => {
    if (!frame) openGame();
    if (document.fullscreenEnabled) {
      try {
        await stage.requestFullscreen();
        return;
      } catch {
        // Browsers may deny native fullscreen even when the API is present.
      }
    }
    if (!signal.aborted) {
      stage.setAttribute('data-expanded', '');
      focusGame();
    }
  }, { signal });
  exit.addEventListener('click', leaveFullscreen, { signal });
  document.addEventListener('fullscreenchange', focusGame, { signal });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && stage.hasAttribute('data-expanded')) leaveFullscreen();
  }, { signal });

  return () => {
    storage?.dispose();
    listeners.abort();
    visit?.close();
    frame = null;
    stage.removeAttribute('data-expanded');
    stopLoading();
    host.replaceChildren();
  };
}
