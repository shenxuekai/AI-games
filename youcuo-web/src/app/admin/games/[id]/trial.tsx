'use client';

import { useEffect, useRef, useState } from 'react';
import { Monitor, Smartphone, ScanLine } from 'lucide-react';
import { GamePlayer } from '@/components/games/player';
import type { Game } from '@/lib/game';
import { playerRoundEvent, type PlayerRoundEvent } from '@arcade-player';

type Report={files:number;missing:string[];external:string[];viewport:boolean};
type Measure={width:number;overflow:boolean;tiny:number};
export function Trial({game,report}:{game:Game;report:Report}) {
  const root=useRef<HTMLDivElement>(null);
  const [phone,setPhone]=useState(false);
  const [layout,setLayout]=useState<Measure>();
  const [problems,setProblems]=useState<string[]>([]);
  const [test,setTest]=useState('');
  useEffect(()=>{
    const host=root.current!;
    let job=0,started=0;
    const inspect=(event:MessageEvent)=>{
      const msg=event.data;
      if (event.origin!=='null' || !event.source || event.source!==host.querySelector('iframe')?.contentWindow || msg?.channel!=='youzuoji-preview') return;
      if (typeof msg.failure==='string') {
        const failure=msg.failure.slice(0,80);
        setProblems(all=>all.includes(failure)?all:[failure,...all].slice(0,4));
      } else if (Number.isInteger(msg.width) && Number.isInteger(msg.tiny)) {
        setLayout({width:msg.width,tiny:msg.tiny,overflow:!!msg.overflow});
      }
    };
    const listen=(e:Event)=>{
      const {detail}=e as CustomEvent<PlayerRoundEvent>;
      const seq=++job;
      if (detail.type==='reset') {setProblems([]);setLayout(undefined);setTest('');return;}
      if (detail.type==='started') {started=performance.now();setTest('本局进行中');return;}
      if (detail.type!=='finished') return;
      if (!game.ranking) {setTest('本机成绩 · 收到 '+detail.score+' '+game.scoreUnit);return;}
      const casual=game.ranking.kind==='casual';
      setTest('正在检查本局成绩…');
      Promise.resolve().then(async()=>{
        const res=await fetch('/admin/actions/verify/'+game.versionId,{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({score:detail.score,proof:casual?undefined:detail.proof,elapsed:Math.round(performance.now()-started)})});
        const value=await res.json();
        if (job===seq) setTest(res.ok?(casual?'范围检查通过':'复算通过')+' · '+value.score+' '+game.scoreUnit:value.error);
      }).catch(()=>{if (seq===job) setTest('核验失败，请检查登录状态和对局记录。');});
    };
    host.addEventListener(playerRoundEvent,listen);
    window.addEventListener('message',inspect);
    return ()=>{job++;host.removeEventListener(playerRoundEvent,listen);window.removeEventListener('message',inspect);};
  },[game]);
  return <div className="trial" ref={root} data-phone={phone}>
    <div className="trial-switch">
      <strong>04 · 试玩检测</strong>
      <button type="button" className="button compact secondary" aria-pressed={!phone} onClick={()=>setPhone(false)}><Monitor size={16}/>自适应</button>
      <button type="button" className="button compact secondary" aria-pressed={phone} onClick={()=>setPhone(true)}><Smartphone size={16}/>手机预览</button>
    </div>
    <GamePlayer key={game.assetUrl} game={game} preview/>
    <section className="glass admin-panel diagnostics">
      <h2><ScanLine size={18} aria-hidden/>接入检测</h2>
      <div><strong>资源 · {report.files} 个文件</strong>
        {!report.missing.length && !report.external.length && <p>静态引用未发现缺失资源。</p>}
        {report.missing.length>0 && <p className="form-error">缺少文件或引用错误 · {report.missing.join('、')}</p>}
        {report.external.length>0 && <p className="form-error">请改用包内相对路径 · {report.external.join('、')}</p>}
        {problems.map(msg=><p className="form-error" key={msg}>{msg}</p>)}
      </div>
      <div><strong>移动适配</strong>
        {!report.viewport && <p className="form-error">入口未声明 device-width 视口。</p>}
        <p>{layout?layout.width+' px · '+(layout.overflow?'发现横向溢出':'未发现横向溢出')+(layout.tiny?' · '+layout.tiny+' 个控件小于 36 px':''):'启动预览后测量实际宽度和触控按钮。'}</p>
      </div>
      <div aria-live="polite"><strong>成绩检测</strong><p className="trial-result">{test || '完成一局以检查结算，不会写入玩家榜单。'}</p></div>
      <small>自动检查仅覆盖常见引用和当前画面。画布操作、动态资源和横竖屏切换请手动试玩确认。</small>
    </section>
  </div>;
}
