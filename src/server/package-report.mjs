// Inspect local references without fetching URLs or executing the uploaded code.
export function packageReport(html, files) {
  const missing=new Set(), external=new Set(), seen=new Set();
  const base='https://game.invalid/';
  function visit(path,source) {
    if (seen.has(path)) return;
    seen.add(path);
    function check(raw) {
      const value=raw.trim();
      if (!value || /^(?:#|data:|blob:)/i.test(value)) return;
      let name;
      try {
        const url=new URL(value,new URL(path,base));
        if (url.origin!=='https://game.invalid' || /^(?:\/|[a-z]+:)/i.test(value)) {
          if (external.size<15) external.add(url.hostname || value.split(/[?#]/)[0].slice(0,80));
          return;
        }
        name=decodeURIComponent(url.pathname.slice(1));
      } catch {name=value.slice(0,120);}
      if (!files.has(name) && name!=='index.html') {
        if (missing.size<15) missing.add(name.slice(0,150));
      } else if (files.has(name) && /\.(?:css|m?js|html?)$/i.test(name) && !seen.has(name)) {
        visit(name,files.get(name).toString('utf8'));
      }
    }
    if (/\.html?$/i.test(path)) {
      for (const m of source.matchAll(/<(?:link|script|img|audio|video|source|track|input)\b[^>]{0,4096}>/gi)) {
        for (const ref of m[0].matchAll(/\s(?:src|href|poster)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)) check(ref[1]??ref[2]??ref[3]);
      }
    }
    for (const ref of source.matchAll(/\burl\(\s*['"]?([^'")]{1,1024})|(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|@import\s*)['"]([^'"]{1,1024})['"]/gi)) check(ref[1]??ref[2]);
  }
  visit('index.html',html);
  return {missing:[...missing],external:[...external],files:files.size+1,
    viewport:/<meta\b[^>]{0,1024}\bviewport\b[^>]{0,1024}device-width/i.test(html)};
}

// Added in memory only to an administrator's explicitly instrumented preview.
export const previewProbe = '<script>('+function(){
  const host=new URLSearchParams(location.search).get('parentOrigin');
  if (!host || window===parent) return;
  const send=info=>parent.postMessage({channel:'youzuoji-preview',...info},host);
  window.addEventListener('error',event=>{
    const target=event.target;
    send({failure:target===window?'脚本执行异常':(target.tagName || '资源')+' 加载失败'});
  },true);
  let timer;
  function measure() {
    clearTimeout(timer);
    timer=setTimeout(()=>{
      const width=innerWidth;
      const overflow=document.documentElement.scrollWidth>width+2;
      const tiny=Array.from(document.querySelectorAll('button,a[href],[role=button]')).slice(0,256).filter(node=>{
        const box=node.getBoundingClientRect();
        return box.width && box.height && Math.min(box.width,box.height)<36;
      }).length;
      send({width,overflow,tiny});
    },140);
  }
  for(const type of ['resize','load','click','DOMContentLoaded']) window.addEventListener(type,measure,true);
}.toString()+')();</script>';
