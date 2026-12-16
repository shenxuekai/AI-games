// A fresh id per iframe open. No cookie, account or cross-visit identifier is sent.
export function trackVisit(version: string, stage: HTMLElement) {
  const id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(18)),
    byte => byte.toString(16).padStart(2,'0')).join('');
  const started = performance.now();
  let last = started, seq = 0, load = 0, visible = 0, playing = 0, starts = 0, finishes = 0;
  let state: 'loading' | 'ready' | 'plain' | 'failed' = 'loading';
  let running = false, closed = false, onscreen = true, foreground = !document.hidden;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  function tick() {
    const now = performance.now();
    const delta = Math.max(0,now-last);
    if (foreground && onscreen && state !== 'loading' && state !== 'failed') {
      visible += delta;
      if (running) playing += delta;
    }
    last = now;
  }
  function flush() {
    const body = JSON.stringify({id,version,seq:++seq,state,load,closed,starts,finishes,
      visible:Math.min(86400000,Math.round(visible)),playing:Math.min(86400000,Math.round(playing))});
    void fetch('/api/play/visit', {
      method:'POST', headers:{'Content-Type':'application/json'}, body, keepalive:true,
      credentials:'omit', cache:'no-store',
    }).catch(()=>{ /* Reporting never gates play. */ });
  }
  function close(failed = false) {
    if (closed) return;
    tick();
    if (failed) { state='failed'; load=Math.min(120000,Math.round(last-started)); }
    closed = true;
    controller.abort();
    observer.disconnect();
    clearInterval(timer);
    flush();
  }
  const observer = new IntersectionObserver(([entry])=>{
    if (closed) return;
    tick();
    onscreen=entry.isIntersecting;
    if (!onscreen) flush();
  });
  observer.observe(stage);
  const timer = setInterval(()=>{
    tick();
    if (last-started >= 86_400_000) close();
    else if (foreground && onscreen) flush();
  }, 15000);
  function visibility(active:boolean) {
    tick();
    foreground = active;
    flush();
  }
  document.addEventListener('visibilitychange',()=>visibility(!document.hidden),options);
  window.addEventListener('pagehide',event=>event.persisted ? visibility(false) : close(),options);
  window.addEventListener('pageshow',event=>{ if (event.persisted) visibility(!document.hidden); },options);
  flush();
  return {
    ready(plain = false) {
      if (closed || (state !== 'loading' && state !== 'plain')) return;
      tick();
      load=Math.min(120000,Math.round(last-started));
      state=plain?'plain':'ready';
      if (!plain) playing=0;
      running=plain;
      flush();
    },
    start() {
      if (closed) return;
      tick(); starts++; running=true; flush();
    },
    finish() {
      if (closed || !running) return;
      tick(); finishes++; running=false; flush();
    },
    close,
  };
}
