// Always package this source as youzuoji-save.js in the ZIP root.
export const saveSdkSource=String.raw`// 游作集 · Include at the ZIP root. Load only after Youzuoji.ready().
(() => {
  'use strict';
  const url=new URLSearchParams(location.search).get('parentOrigin');
  const hosted=window!==parent&&url&&/^https?:\/\//.test(url);
  const key='youzuoji:'+(document.body?.dataset.game||location.pathname)+':v1';
  const post=(type,data)=>parent.postMessage({channel:'youxia',version:1,type,data},url);
  let loading,ready=false;
  const error=()=>window.dispatchEvent(new Event('youzuoji-save-error'));
  function load(){
    if(loading)return loading;
    loading=new Promise(resolve=>{
      function restore(raw){
        try{resolve(raw?JSON.parse(raw):null);}
        catch{error();resolve(null);}
        ready=true;
      }
      if(!hosted){
        try{restore(localStorage.getItem(key));}catch{error();restore(null);}
        return;
      }
      const timeout=setTimeout(()=>{error();restore(null);},8500);
      window.addEventListener('message',e=>{
        const m=e.data;
        if(e.source!==parent||e.origin!==url||m?.channel!=='youxia'||m.version!==1)return;
        if(m.type==='save-error')error();
        if(!ready&&m.type==='save-restore'){clearTimeout(timeout);restore(m.data);}
      });
      post('save-read');
    });
    return loading;
  }
  function save(value){
    if(!ready)throw new Error('请先等待存档载入');
    if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError('请使用 JSON 对象');
    const raw=JSON.stringify(value);
    if(new TextEncoder().encode(raw).length>49152)throw new RangeError('存档上限 48 KiB');
    if(hosted)post('save-write',raw);
    else localStorage.setItem(key,raw);
  }
  window.YouzuojiSave=Object.freeze({load,save});
})();`;
