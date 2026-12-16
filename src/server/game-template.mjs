import { zipSync, strToU8 } from 'fflate';
import { sdkSource } from '../shared/game-protocol.mjs';

export const templateName = '星序花园';

const gameplay = `const board = document.querySelector('#board');
const hint = document.querySelector('#hint');
const play = document.querySelector('#play');
let next, moves;
function start() {
  Youzuoji.start();
  moves = [];
  next = 1;
  hint.textContent = '从 1 开始，依次点亮六颗星';
  play.hidden = true;
  board.hidden = false;
  const order = [1, 2, 3, 4, 5, 6];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  board.replaceChildren(...order.map(n => {
    const button = document.createElement('button');
    button.textContent = String(n);
    button.onclick = () => {
      if (n !== next) {
        hint.textContent = '先找数字 ' + next + '，再继续';
        return;
      }
      button.disabled = true;
      moves.push(n);
      next++;
      hint.textContent = '下一颗星 · ' + next;
      if (next === 7) {
        Youzuoji.finish(moves.length, { order, moves });
        hint.textContent = '星星全部点亮 · 6 分';
        board.hidden = true;
        play.textContent = '再玩一局';
        play.hidden = false;
        play.focus();
      }
    };
    return button;
  }));
}
play.onclick = start;
Youzuoji.ready();`;

export function gameTemplate(title = templateName, format = 'html', gameplaySource = gameplay) {
  title = title.trim();
  if (!title || title.length > 48 || !['html', 'zip'].includes(format)) throw new TypeError('请输入 1–48 字的标题并选择 HTML 或 ZIP。');
  const escaped = title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const scripts = format === 'html'
    ? `<script>\n${sdkSource}\n</script>\n<script>\n${gameplaySource}\n</script>`
    : '<script src="./youzuoji.js"></script>\n<script src="./game.js"></script>';
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped}</title>
<style>
*{box-sizing:border-box} body{margin:0;min-height:100dvh;display:grid;place-items:center;font:16px system-ui;color:#273465;
background:radial-gradient(ellipse at 10% 12%,#fff5bf,transparent 45%),radial-gradient(ellipse at 86% 74%,#b1f8ed,transparent 48%),#ece8ff}
main{text-align:center;padding:14px;max-width:100%;overflow-wrap:anywhere}
h1{font-size:clamp(22px,6vmin,44px);margin:0} h1::before{content:"✦ ";color:#755ad9}
button{color:white;background:#513bb5;padding:12px 24px;border:0;border-radius:20px;box-shadow:0 6px 0 #392982;cursor:pointer;font:700 19px system-ui;touch-action:manipulation}
button:active{transform:translateY(3px)} button:disabled{background:#ffdf72;color:#504221;box-shadow:0 5px 0 #e4a941}
#board:not([hidden]){display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:0 auto;width:fit-content}
#board button{width:clamp(48px,18vmin,94px);aspect-ratio:1;padding:0;border-radius:50%;font-size:clamp(20px,5vmin,36px)}
</style>
</head>
<body>
<main>
<h1>${escaped}</h1>
<p id="hint" role="status">按数字顺序点亮星星，每颗 1 分。</p>
<button id="play">开始挑战</button>
<div id="board" hidden></div>
</main>
${scripts}
</body>
</html>
`;
  if (format === 'html') return strToU8(html);
  return zipSync({
    'index.html': strToU8(html), 'youzuoji.js': strToU8(sdkSource), 'game.js': strToU8(gameplaySource),
  });
}
