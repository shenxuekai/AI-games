// The iframe only exchanges its own JSON with this particular player instance.
// Cookies, the cloud owner and compare-and-swap revisions stay in the parent.
type Remote = { revision:number; data:unknown; summary:string; updated:number };
type Identity = { owner:string|null; nickname?:string; save:Remote|null };
type Local = { raw:string; base:number; dirty:boolean; updated:number };
type Actions = Array<[string,()=>void]>;
type Reply = (type:'save-restore'|'save-error',data?:string|null)=>void;
const endpoint='/api/play/save';
const formatTime=(time:number)=>new Date(time).toLocaleString('zh-CN',{hour12:false});
function readLocal(key:string){
  try {return localStorage.getItem(key);} catch {return null;}
}
function payload(raw:unknown):raw is string {
  if(typeof raw!=='string'||raw.length>49152||new TextEncoder().encode(raw).length>49152)return false;
  try {const v=JSON.parse(raw);return v!==null&&typeof v==='object';}
  catch {return false;}
}
function readPending(key:string):Local|null{
  try {
    const last=JSON.parse(readLocal(key)??'null');
    if(last?.dirty===true&&Number.isSafeInteger(last.base)&&payload(last.raw))return last;
  } catch { /* Invalid browser data cannot replace a server record. */ }
  return null;
}
function describe(slug:string,raw:string){
  const data=JSON.parse(raw);
  if(slug==='echo-express')return '主线 '+(Array.isArray(data)?data.length:data.records?.length??0)+' / 60 关';
  if(slug==='mist-voyage')return data.voyage?'当前航程 · '+data.voyage.steps?.length+' 次操作':'个人纪录 '+data.best+' 分';
  return '游戏进度 · '+new TextEncoder().encode(raw).length+' 字节';
}

export function bindSave(root:HTMLElement,reply:Reply,restart:()=>void) {
  const game=root.dataset.game!,version=root.dataset.version!;
  const panel=root.querySelector<HTMLElement>('[data-save-panel]')!;
  const stage=root.querySelector<HTMLElement>('[data-stage]')!;
  const guest='youxia:progress:'+game+':v1';
  const accountKey=(id:string)=>guest+':account:'+id;
  const lifetime=new AbortController(),{signal}=lifetime;
  let identity:Identity|null=null,local:Local|null=null,conflict=false,writing=false,initialized=false;
  let timer=0,dialog:HTMLDialogElement|undefined,guestMode=false,busyReading=false,volatile=false;
  let migration:string|null=null;
  function status(text:string,actions:Actions=[],warning=false) {
    if(signal.aborted)return;
    panel.hidden=false;
    panel.dataset.warning=String(warning);
    const p=document.createElement('span');
    p.textContent=text;
    panel.replaceChildren(p);
    for(const [title,run] of actions){
      const b=document.createElement('button');
      b.className='text-link'; b.type='button'; b.textContent=title;b.onclick=run;panel.append(b);
    }
  }
  function persist(key:string,raw:string){
    try{localStorage.setItem(key,raw);return true;}
    catch{volatile=true;reply('save-error');return false;}
  }
  function remember(){
    if(!local)return;
    if(!identity?.owner||guestMode){
      persist(guest,local.raw);
      persist(guest+':time',String(local.updated));
    }else persist(accountKey(identity.owner),JSON.stringify(local));
  }
  function prompt(title:string,detail:string,buttons:Actions){
    if(signal.aborted)return;
    dialog?.remove();
    const box=dialog=document.createElement('dialog');
    box.className='save-dialog';box.setAttribute('aria-label',title);
    const h=document.createElement('h2'),p=document.createElement('p');
    h.textContent=title;p.textContent=detail;
    box.append(h,p);
    for(const [i,[label,action]] of buttons.entries()){
      const b=document.createElement('button');
      b.type='button';b.textContent=label;
      b.className='button compact '+(i===0?'primary':'secondary');
      b.onclick=()=>{box.close();action();};
      box.append(b);
    }
    box.addEventListener('close',()=>box.remove(),{once:true});
    stage.append(box);box.showModal();
  }
  function choose(remote:Remote|null){
    if(!local||signal.aborted)return;
    conflict=true;
    const operations=remote&&game==='mist-voyage'&&remote.data&&typeof remote.data==='object'&&'voyage' in remote.data&&remote.data.voyage
      ? ' · '+describe(game,JSON.stringify(remote.data)):'';
    const other=remote?remote.summary+operations+' · '+formatTime(remote.updated):'暂时没有存档';
    const detail='本机 · '+describe(game,local.raw)+' · '+formatTime(local.updated)+'\n云端 · '+other+
      '\n使用云端会重新打开游戏。保留本机将用这份进度更新云端。';
    status('另一台设备也保存了进度，自动上传已暂停。',[['比较存档',()=>choose(remote)]],true);
    prompt('选择保留的进度',detail,[
      ['使用云端',()=>{
        if(!identity?.owner)return;
        local=null;conflict=false;
        try{localStorage.removeItem(accountKey(identity.owner));}catch{}
        restart();
      }],
      ['保留本机',()=>{
        if(!local)return;
        local.base=remote?.revision??0;conflict=false;remember();void flush();
      }],
      ['稍后决定',()=>{}]
    ]);
  }
  function importGuest(){
    const raw=readLocal(guest);
    if(!payload(raw)||!identity?.owner)return;
    const other=identity.save;
    prompt('导入游客存档','本机 · '+describe(game,raw)+'\n'+(other?'云端 · '+other.summary+'，确认后将被替换。\n':'')+
      '同步成功后，这份进度会移出游客区，归入 '+identity.nickname+' 的账号。',[
      ['确认导入',()=>{
        if(writing||!identity?.owner)return;
        migration=raw;
        guestMode=false;
        local={raw,base:other?.revision??0,dirty:true,updated:Date.now()};
        remember();void flush();
      }],
      ['取消',()=>{}]
    ]);
  }
  function idle(){
    if(!identity?.owner){
      status(volatile?'本机存储不可用，请勿关闭页面':'游客进度仅保存在此浏览器，登录后可导入。',[],volatile);
      return;
    }
    const actions:Actions=[];
    if(payload(readLocal(guest)))actions.push(['导入游客进度',importGuest]);
    if(guestMode)actions.push(['切到账号存档',restart]);
    const text=guestMode?'当前仍是游客进度，请选择如何继续。':
      identity.save?'云存档已同步 · '+formatTime(identity.save.updated):'云存档已开启，进度将自动同步。';
    status(text,actions,guestMode);
  }
  async function lookup():Promise<Identity>{
    const res=await fetch(endpoint+'?'+new URLSearchParams({game,version}),{cache:'no-store',signal:AbortSignal.timeout(5000)});
    if(!res.ok)throw new Error('存档暂时不可用');
    return res.json();
  }
  async function flush(){
    clearTimeout(timer);
    if(!local?.dirty||!identity?.owner||guestMode||writing||conflict)return;
    const {raw,base}=local;
    const owner=identity.owner;
    writing=true;
    try{
      status('正在同步进度…');
      const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,
        body:JSON.stringify({game,version,owner,base,data:JSON.parse(raw)}),signal:AbortSignal.timeout(10000)});
      const body=await res.json();
      if(signal.aborted||identity.owner!==owner||!local)return;
      if(res.status===401||res.status===403||res.status===412){
        conflict=true;
        status('账号或游戏版本已变化，原进度保留在本机。',[['重新载入',restart]],true);
        return;
      }
      if(res.status===409&&body.conflict){
        if(!body.save||JSON.stringify(body.save.data)!==raw){choose(body.save);return;}
      }else if(!res.ok){
        status(body.error||'本机存档暂未同步。',[['重试同步',()=>void flush()]],true);return;
      }
      identity.save=body.save??{data:JSON.parse(raw),revision:body.revision,updated:body.updated,summary:body.summary};
      local.base=identity.save!.revision;
      local.dirty=local.raw!==raw;
      remember();
      if(migration===raw){
        try{
          if(readLocal(guest)===raw){localStorage.removeItem(guest);localStorage.removeItem(guest+':time');}
        }catch{}
        migration=null;
        if(!local.dirty){restart();return;}
      }
      if(local.dirty)schedule();else idle();
    }catch{
      status(volatile?'同步失败且本机空间不足，请勿关闭页面。':'进度已暂存本机，联网后重试。',[['重试同步',()=>void flush()]],true);
    }finally{writing=false;}
  }
  function schedule(){
    if(conflict)return;
    clearTimeout(timer);
    status('本机已保存 · 等待同步');
    timer=window.setTimeout(()=>void flush(),320);
  }
  function guestState(){
    const raw=readLocal(guest);
    return payload(raw)?{raw,base:0,dirty:false,updated:Number(readLocal(guest+':time'))||Date.now()}:null;
  }
  async function read(){
    if(initialized||busyReading)return;
    busyReading=true;status('正在读取存档…');
    try{
      identity=await lookup();
      if(signal.aborted)return;
      if(identity.owner){
        const pending=readPending(accountKey(identity.owner)),remote=identity.save;
        local=pending??(remote?{raw:JSON.stringify(remote.data),base:remote.revision,updated:remote.updated,dirty:false}:null);
        if(pending&&pending.base!==(remote?.revision??0)){
          if(remote&&JSON.stringify(remote.data)===pending.raw){
            pending.base=remote.revision;pending.dirty=false;remember();
          }else choose(remote);
        }
      }else local=guestState();
      if(!conflict){
        if(local?.dirty)schedule();else idle();
      }
    }catch{
      local=guestState();guestMode=true;
      status('暂时无法确认账号，本次以游客身份游玩。',[['重新连接',()=>void reconnect()]],true);
    }finally{
      busyReading=false;initialized=true;
      if(!signal.aborted)reply('save-restore',local?.raw??null);
    }
  }
  async function reconnect(){
    if(!initialized||busyReading||signal.aborted)return;
    if(identity?.owner){if(local?.dirty&&!conflict)void flush();return;}
    busyReading=true;
    try{
      const next=await lookup();
      if(signal.aborted)return;
      identity=next;
      if(next.owner){
        if(!local||readPending(accountKey(next.owner))){restart();return;}
        guestMode=true;
      }else guestMode=false;
      idle();
    }catch{status('未能连接云端，进度仍保存在本机。',[['重试同步',()=>void reconnect()]],true);}
    finally{busyReading=false;}
  }
  window.addEventListener('online',reconnect,{signal});
  window.addEventListener('pagehide',flush,{signal});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)void flush();},{signal});
  root.addEventListener('save-account',event=>{
    const nickname=(event as CustomEvent<string|null>).detail;
    if(!initialized)return;
    if(identity?.owner&&identity.nickname!==nickname)restart();
    else if(nickname&&!identity?.owner)void reconnect();
  },{signal});
  return {
    read,
    write(raw:unknown){
      if(!initialized||!payload(raw)){reply('save-error');return;}
      if(local?.raw===raw)return;
      local={raw,updated:Date.now(),base:local?.base??identity?.save?.revision??0,dirty:true};
      remember();
      if(!identity?.owner||guestMode)idle();
      else if(!writing)schedule();
    },
    dispose(){
      if(local?.dirty&&!conflict)void flush();
      lifetime.abort();clearTimeout(timer);dialog?.remove();
      panel.replaceChildren();panel.hidden=true;
    }
  };
}
