import { zipSync,strToU8 } from 'fflate';
import {saveSdkSource} from '../shared/save-sdk.mjs';
import { sdkSource } from '../shared/game-protocol.mjs';
import { defaults } from './board-rules.mjs';
import { gameTemplate } from './game-template.mjs';

export const aiPrompt = `请基于游作集 v1 SDK 开发一款原创单机网页小游戏。支持触屏、鼠标、全屏和横竖屏，所有资源用包内相对路径。不要依赖外网、登录、跳转或直接访问浏览器存储。需要保存时使用 ZIP 和工具包的 youzuoji-save.js，在 ready 后 await YouzuojiSave.load()，按游戏自行定义的版本恢复进度，检查点调用 YouzuojiSave.save(进度对象)。
资源就绪时只调用一次 Youzuoji.ready()。每次开局调用 Youzuoji.start()，结束时调用 Youzuoji.finish(value, proof)。value 为非负安全整数，proof 最多 24320 字节。不要请求平台 API。
请选择一种榜单。休闲榜可省略 proof。认证模板使用 {moves:[整数]}。顺序点击依次记录 1 到目标数，成绩为点亮数。走格子按行从 0 编号，记录起点之后每一步的落点，上下左右移动，成绩为步数。翻牌配对按行从 0 编号，记录所有翻开的卡位，不能重复翻开已匹配的卡，成绩为翻牌轮次。地图、目标数或卡片排列必须与管理员保存的参数完全一致。
输出 UTF-8 单文件 HTML 或根目录含 index.html 的 ZIP，同时给出游戏名称、链接标识、分类、操作方式、简介、玩法、榜单类型、模板参数、单位、范围和排序方向。`;

export const guide=`游作集 · 游戏接入工具包 v1
三个 HTML 示例均可离线运行或单独上传。整个工具包请先解压。
1. 星序花园 sequence.html · 顺序点击 · 目标 6 · 分 · 越大越好 · 1–100
2. 晨光小径 path.html · 走格子 · 步 · 越小越好 · 1–2048。地图如下
${defaults.path}
3. 贝壳寻双 pairs.html · 翻牌配对 · 轮 · 越小越好 · 1–1024。卡片排列为 ${defaults.pairs}
从管理后台的「AI 游戏接入」选择对应示例，可填入资料与榜单。以上示例均可直接使用默认参数。改动玩法或成绩规则后，请更新赛制标识。
ZIP 模式将 youzuoji.js 与 index.html 一起打包，在游戏逻辑前使用 <script src="./youzuoji.js"></script>。
依次调用 Youzuoji.ready()、Youzuoji.start()、Youzuoji.finish(value, {moves})。每次重玩重新调用 start。
示例记录分别为 [1,2,3,4,5,6]、[1,2,6,7,11]、[0,3,1,5,2,4]。
休闲榜只检查身份、凭证、次数及整数范围，不复算操作。公开榜单沿用现有玩家登录和手动提交。
上传后切换手机预览，完成一局，核对结算和资源提示后再确认发布。
可选存档功能适用于本站原创 ZIP。将 youzuoji-save.js 放在根目录，在 youzuoji.js 后引入。游戏就绪后调用一次 Youzuoji.ready()，随后在异步函数中执行以下代码。
const old = await YouzuojiSave.load();
let level = old?.schema === 1 && Number.isInteger(old.level) ? old.level : 1;
在通关或进入检查点时执行 YouzuojiSave.save({schema:1,level});
每个游戏限一份 48 KiB 的 JSON 对象。预览不读写正式进度，游客保存在本机，登录后通过主站同步。游戏自行兼容旧字段。不要在进度中保存身份、密码或令牌。`;

const source=`const board=document.querySelector('#board'),play=document.querySelector('#play'),hint=document.querySelector('#hint');
const route=kind==='path';
const cells=route?${JSON.stringify(defaults.path.replaceAll('\n','').split(''))}:${JSON.stringify(defaults.pairs.split(' ').map(n=>['','◆','●','▲'][Number(n)]))};
play.style.marginBottom='15px';
let moves,at,first,matched,busy,buttons;
function feedback(text){hint.textContent=text;}
feedback(route?'沿着小径找到日光，避开岩石':'翻开图案相同的贝壳');
board.style.gridTemplateColumns='repeat('+(route?4:3)+',1fr)';
function done(score){
  busy=true;
  Youzuoji.finish(score,{moves});
  feedback('完成挑战 · '+score+(route?' 步':' 轮'));
  play.hidden=false;play.textContent='再玩一局';
}
function choose(i){
  if(busy) return;
  if(route){
    if(Math.abs(at%4-i%4)+Math.abs(Math.floor(at/4)-Math.floor(i/4))!==1 || cells[i]==='#') return;
    buttons[at].textContent='·';
    at=i;moves.push(i);buttons[i].textContent='✦';feedback('已走 '+moves.length+' 步');
    if(cells[i]==='G') done(moves.length);
  }else{
    if(first===i || buttons[i].disabled) return;
    buttons[i].textContent=cells[i];moves.push(i);
    if(first===null){first=i;return;}
    const other=first;first=null;feedback('第 '+moves.length/2+' 轮');
    if(cells[other]===cells[i]){
      buttons[other].disabled=buttons[i].disabled=true;
      matched+=2;if(matched===cells.length) done(moves.length/2);
    }else{
      busy=true;setTimeout(()=>{buttons[i].textContent=buttons[other].textContent='?';busy=false;},480);
    }
  }
}
play.onclick=()=>{
  moves=[];at=0;first=null;matched=0;busy=false;
  play.hidden=true;board.hidden=false;feedback(route?'点击相邻格子，到达太阳':'找出三对相同的图案');
  buttons=cells.map((n,i)=>{
    const b=document.createElement('button');b.dataset.tile=i;
    b.style.width='clamp(38px,15vmin,72px)';
    b.textContent=route?({'S':'✦','G':'☀','#':'■','.':'·'})[n]:'?';
    b.disabled=n==='#';b.onclick=()=>choose(i);return b;
  });
  board.replaceChildren(...buttons);Youzuoji.start();
};
Youzuoji.ready();`;

export function makeStudioKit(){
  const files={
    'youzuoji.js':strToU8(sdkSource),'youzuoji-save.js':strToU8(saveSdkSource),'README.txt':strToU8(guide),'prompt.txt':strToU8(aiPrompt),
    'sequence.html':gameTemplate(),
  };
  for (const [kind,title] of [['path','晨光小径'],['pairs','贝壳寻双']]){
    files[kind+'.html']=gameTemplate(title,'html', 'const kind='+JSON.stringify(kind)+';\n'+source);
  }
  return zipSync(files);
}
