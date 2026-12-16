# AI 小游戏收录与接榜模板

用这个模板准备游戏包、记录来源，并把已有的玩家账号、周榜和总榜接到新作品。完整样例是 [拾萤](../examples/firefly/index.html)，可上传的游戏包是 [firefly.zip](../examples/firefly.zip)。

## 快速生成可玩的模板

在[管理后台的 AI 游戏接入页](http://localhost:4323/admin/integration)输入标题，选择生成 HTML 或 ZIP，也可以在项目根目录执行以下命令。文件名决定格式，已有文件不会被覆盖。

```powershell
npm run game:create -- star-garden.html "星序花园"
npm run game:create -- star-garden.zip "星序花园"
```

模板是按顺序点亮六颗星的单机游戏。可以直接试用[单文件 HTML](../examples/star-garden.html) 或 [ZIP 游戏包](../examples/star-garden.zip)。在后台选择「填入《星序花园》资料」，成绩为「分」「越大越好」。ZIP 根目录包含 `index.html`、`game.js` 和 `youzuoji.js`，单文件版内嵌同一份 SDK 和逻辑。把模板、接入页的提示词和玩法要求一起交给 AI 改编。生成过程在本机运行，无需模型密钥。

使用[游作集 SDK](../src/shared/game-protocol.mjs)时，保留页面中的脚本，替换游戏逻辑。一次页面加载只初始化一次，每局重新开始和结算。

```js
Youzuoji.ready();
// 玩家开始一局
Youzuoji.start();
// 本局结束时上报整数成绩和可选的对局记录
Youzuoji.finish(3, { moves: [1, 2, 3] });
```

游戏可在浏览器独立运行。嵌入时仅向播放器指定的父页面发送消息。游戏运行在独立来源的沙箱内，使用相对路径加载包内资源，避免依赖外网、登录 Cookie 与本地存储。进入或退出全屏时保持同一局状态。

上传后点击「试玩预览」，在播放器下查看就绪、开局、结算、对局记录四项。普通 HTML 没有协议也能试玩。只发送成绩可更新本机纪录，管理员也可明确选用休闲榜。走格子、翻牌配对和顺序点击可以选用后台认证模板。接入检测包含资源检查、窄屏预览和服务端成绩试算，预览不会计入游玩次数或写入公开成绩。参见[配置及示例](studio.md)。

## 1. 准备游戏资料和包

| 资料 | 填写示例 |
| --- | --- |
| 游戏名称和链接标识 | 拾萤、`firefly` |
| 分类和操作方式 | 休闲、触屏 / 鼠标 |
| 简介和玩法 | 60 秒内点击萤火虫，按不同颜色收集积分 |
| 作品来源 | 原作者、可访问的原作链接、收录许可、已知的 AI 工具 |
| 榜单 | 萤火积分榜、单位「分」、越大越好、赛制 `v1` |

准备单文件 HTML，或把 `index.html`、相对路径资源和许可文件放到 ZIP 中。保留原作者的授权声明，并在发布前确认触屏和桌面都能完成一局。[游戏包大小和目录要求](operations.md#上传并发布样例)

## 2. 在游戏内发送结算数据

播放器通过 `parentOrigin` 传入主站来源。游戏资源载入完成、开局和结算时依次发送 `ready`、`started` 和 `finished`。`value` 是本机结算显示的非负安全整数，`proof` 是供服务端复算的 JSON 数组或对象，按 UTF-8 计算最多 24,320 字节。提交请求最多 24 KB。老版本的 `moves` 字段继续兼容。已有游戏也可按下面的原始消息格式接入。

```js
const parentOrigin = new URLSearchParams(location.search).get('parentOrigin');

function report(type, payload = {}) {
  if (window.parent !== window && parentOrigin && /^https?:\/\/[^/]+$/.test(parentOrigin)) {
    window.parent.postMessage({ channel: 'youxia', version: 1, type, ...payload }, parentOrigin);
  }
}

// 在初始化完成、开始一局和结算时，分别调用对应函数。
const arcade = {
  ready: () => report('ready'),
  start: () => report('started'),
  finish: (score, roundLog) => report('finished', { value: score, proof: roundLog }),
};
```

《拾萤》提交每次成功点击的帧号和棋盘坐标，浏览器和服务端运行同一份 [玩法规则](../examples/firefly/rules.mjs)。其他游戏可记录移动顺序、关卡操作或固定路线的检查点结果。

《节拍摆》《绕线工坊》《云端叠叠》和《花房巡线》复用 [时钟或消息桥接](../examples/arcade.mjs)。《拾萤》《节拍摆》和《绕线工坊》还使用 [画布分辨率适配](../examples/display.mjs)。重新打包时，将游戏所用的共享文件和游戏目录中的文件一起放入 ZIP 根目录，并在榜单配置的 `scripts` 中登记其指纹。

按播放器提供的实际宽高排版，避免固定像素上限。画布游戏可以保留逻辑坐标，用 `getBoundingClientRect()` 把触点换算回逻辑坐标。验收时在对局中进入、退出全屏，并检查横竖屏切换后操作位置和成绩是否正确。

## 3. 为模板以外的认证玩法登记赛制和校验

在 [ranked-games.ts](../src/server/ranked-games.ts) 中添加一项配置。用 `entry` 和 `scripts` 登记入口及每个可执行脚本的 SHA-256。`replay` 接收本局记录和可用的对局时间，返回复算后的非负整数，记录无法核对时返回 `null`。

```ts
{
  slug: 'my-game',
  board: { title: '积分榜', column: '积分', unit: '分', scoreOrder: 'desc', ruleset: 'v1' },
  entry: '<index.html 的 SHA-256>',
  scripts: { 'game.js': '<game.js 的 SHA-256>' },
  replay: replayMyGame,
}
```

下方命令使用与上传时相同的 UTF-8 和换行处理。每个代码文件各运行一次。单文件 HTML 只需登记 `entry`。

```powershell
node --input-type=module -e 'import { readFileSync } from "node:fs"; import { createHash } from "node:crypto"; const code = new TextDecoder().decode(readFileSync(process.argv[1])).replace(/\r\n/g, "\n"); console.log(createHash("sha256").update(code).digest("hex"));' examples/firefly/index.html
```

玩法或计分发生变化时使用新赛制。上传时，主站用链接标识、赛制、单位、排序方向和代码指纹查找对应的校验程序。需要一键填入示例资料时，在 [catalog.ts 的样例列表](../src/server/catalog.ts) 增加预设。

## 4. 通过后台发布和验收

1. 在管理后台填写作品来源和赛制，上传游戏包。确认预览页显示「榜单已匹配」及对应榜单名。
2. 试玩完成一局，确认结算后发布。从首页和对应分类均可进入试玩页。
3. 用游客完成一局，确认周榜和总榜可直接查看。点击「登录后提交」，注册或登录，回到原局确认提交。核对结算数字和榜单名次。
4. 用两笔不同成绩验证升降序。重提同一局，确认只有一条有效成绩。更换不匹配的包，确认游戏仍可按普通试玩版本发布。
