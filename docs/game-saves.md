# 游作集存档 SDK

每款游戏自行定义进度。平台负责隔离账号、存入浏览器或 SQLite、核对修订号和提示冲突。使用[开发工具包](../examples/youzuoji-kit.zip)里的 `youzuoji.js` 与 [youzuoji-save.js](../examples/youzuoji-save.js)。

## 游戏包

本站原创游戏可选择启用。把两个脚本与 `index.html` 一起放在 ZIP 根目录，脚本按下列顺序加载。保留原有的开局和结算调用。无榜单游戏也可以单独使用存档。标注网络来源的游戏不会接入该接口。预览不读写正式记录。

```html
<body data-game="island-notes">
  <p id="counter"></p>
  <button id="next">完成一个检查点</button>
  <script src="./youzuoji.js"></script>
  <script src="./youzuoji-save.js"></script>
  <script type="module">
    Youzuoji.ready();
    const old = await YouzuojiSave.load();
    const button = document.querySelector('#next');
    const counter = document.querySelector('#counter');
    if (old && old.schema !== 1) {
      button.disabled = true;
      counter.textContent = '这个存档需要其他版本的游戏。';
    } else {
      let level = Number.isSafeInteger(old?.level) && old.level > 0 ? old.level : 1;
      counter.textContent = '第 ' + level + ' 关';
      button.onclick = () => {
        level++;
        counter.textContent = '第 ' + level + ' 关';
        YouzuojiSave.save({schema: 1, level});
      };
    }
  </script>
</body>
```

- 页面只需调用一次 `ready()`。等待异步 `load()` 返回 JSON 对象或空值后再恢复游戏。每次载入页面读取一次，重新打开游戏时会读取最新记录。
- `save(value)` 提交整份 JSON 对象，限 UTF-8 编码 48 KiB。调用返回表示进度已经交给播放器，云端同步结果以播放器提示为准。不要逐帧保存，选择关卡结算、靠岸或重要操作等检查点。游戏可以监听 `youzuoji-save-error` 提供本地存储故障提示。
- 旧版本缺少字段时，游戏应明确补充默认值或执行迁移。遇到无法识别的新格式，应保留原数据并停止写入。不要保存账号、口令、令牌或不相关的玩家资料。
- 管理员发布时使用相同的游戏标识即可延续存档，计分赛制由另一字段管理。原创两款游戏还会校验已认证的包和赛制。宿主只接受当前沙箱窗口的消息，游戏无需指定账号、游戏标识、存储键或请求地址。

## 同步与个人中心

登录后每位玩家、每款游戏各有一份记录。服务端只根据会话选取玩家，对当前发布的游戏和版本进行核验。写入时携带上次读取的修订号，冲突会返回 409 和该玩家的最新记录。玩家选定覆盖方向后，下一次写入仍需匹配最新修订号。网络失败时播放器暂存未同步数据，联网或重新打开时重试。

普通游戏在个人中心显示保存时间和继续入口。若希望区分普通打开和继续，检查游戏 URL 参数 `resume=1`。两款内置作品还有各自的进度解析器和成就摘要，见[配送记录](../examples/originals/echo-express/progress.mjs)和[航海记录](../examples/originals/mist-voyage/progress.mjs)。游戏内收集内容属于个人进度，认证榜独立复算。

## 验收

`npm run test:originals` 通过后台工具包生成无榜单测试 ZIP 并实际上传，检查自定义 JSON 读写，还会在临时数据库中用两个浏览器验证账号隔离、跨设备续玩、冲突、断网补传与重启持久性。
