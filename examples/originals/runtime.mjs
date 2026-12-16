export const $=id=>document.getElementById(id);
let playing=false,audio;
let sound=true;
export function beep(...notes){
  if(!sound)return;
  try{
    audio??=new AudioContext();
    if(audio.state==='suspended')audio.resume().catch(()=>{});
    notes.forEach((f,i)=>{
      const t=audio.currentTime+i*.075;
      const o=audio.createOscillator(),g=audio.createGain();
      o.type='triangle';o.frequency.value=f;
      o.connect(g);g.connect(audio.destination);
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.085,t+.01);
      g.gain.exponentialRampToValueAtTime(.0001,t+.24);
      o.start(t);o.stop(t+.26);
    });
  }catch{}
}
export function audioButton(){
  return '<button type="button" id="audio" aria-label="音效" aria-pressed="'+sound+'" title="音效">♫'+(sound?'':' ×')+'</button>';
}
document.addEventListener('click',e=>{
  const b=e.target.closest('#audio');if(!b)return;
  sound=!sound;b.outerHTML=audioButton();beep(660,880);
});
export function start(){
  if(!playing){window.Youzuoji.start();playing=true;}
}
export function finish(score,proof){
  if(!playing)return;
  window.Youzuoji.finish(score,proof);playing=false;
}
export function storageError(){
  let el=$('save-error');
  if(!el){
    el=document.createElement('div');el.id='save-error';el.setAttribute('role','alert');
    el.style.cssText='position:fixed;top:0;left:0;right:0;z-index:99;text-align:center;padding:5px;background:#772c30;color:white;font-size:13px;pointer-events:none';
    document.body.append(el);
  }
  el.textContent='本机保存遇到问题，请检查浏览器存储和同步状态';
  setTimeout(()=>el.remove(),4500);
}
export function save(payload){
  try{window.YouzuojiSave.save(payload);}catch{storageError();}
}
export async function init(){
  window.addEventListener('youzuoji-save-error',storageError);
  window.Youzuoji.ready();
  return window.YouzuojiSave.load();
}
export function button(id,text,klass='',disabled=false){
  return '<button type="button" data-action="'+id+'" class="'+klass+'" '+(disabled?'disabled':'')+'>'+text+'</button>';
}
