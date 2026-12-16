# 游作集游戏库与人工收录

这里记录首批 20 款游戏和原版规则。另有[30 款新作与 4 款多关卡升级](season.md)，请按实际版本核对玩法和榜单。

原有 8 款为潮汐信标、弯道快递、像素园丁、拾萤、节拍摆、绕线工坊、云端叠叠、花房巡线。原包、署名、赛制和版本仍保留，详见 [手册里的样例和榜单](operations.md#游戏公开榜)。本次加入下列 12 款，共 20 款。全新空库需要先由管理员收录作品。

## 轻游系列

点击游戏名称打开本机试玩页，点击文件名获取可单独上传的包。每款游戏均可用触屏或鼠标，冰川邮局、彗星驿站、花粉顺风和帆船旗语还支持键盘。

| 作品 | 包 | 如何完成一局 | 排名 |
| --- | --- | --- | --- |
| [灯花长街](http://localhost:4323/games/lantern-lane) | [lantern-lane.zip](../examples/collection/lantern-lane.zip) | 点击花灯切换十字相邻的灯，点亮三条街 | 点击次数少者优先 |
| [冰川邮局](http://localhost:4323/games/ice-post) | [ice-post.zip](../examples/collection/ice-post.zip) | 用方向键或箭头滑行，经过三站邮筒 | 滑行步数少者优先 |
| [果园寻双](http://localhost:4323/games/orchard-pairs) | [orchard-pairs.zip](../examples/collection/orchard-pairs.zip) | 翻开配对，找齐六对水果 | 轮数少者优先 |
| [棱镜码头](http://localhost:4323/games/prism-dock) | [prism-dock.zip](../examples/collection/prism-dock.zip) | 依次选择起点和终点船，同色装满三船 | 搬运次数少者优先 |
| [月光算铺](http://localhost:4323/games/moon-math) | [moon-math.zip](../examples/collection/moon-math.zip) | 按顺序选择两枚数字完成八道题 | 心算积分高者优先 |
| [纸桥远行](http://localhost:4323/games/paper-bridge) | [paper-bridge.zip](../examples/collection/paper-bridge.zip) | 规划路线，沿相邻格走过十排浮桥 | 旅程积分高者优先 |
| [回声群岛](http://localhost:4323/games/echo-isles) | [echo-isles.zip](../examples/collection/echo-isles.zip) | 记住声光顺序并复现，直到失误或全部记住 | 完整复现的音符序列越长越好 |
| [彗星驿站](http://localhost:4323/games/comet-stop) | [comet-stop.zip](../examples/collection/comet-stop.zip) | 光环中心点击捕捉或按空格，共六次 | 落点积分高者优先 |
| [浅海救援](http://localhost:4323/games/reef-rescue) | [reef-rescue.zip](../examples/collection/reef-rescue.zip) | 20 秒里寻找海豚，每波只能选一次 | 救援积分高者优先 |
| [花粉顺风](http://localhost:4323/games/pollen-wind) | [pollen-wind.zip](../examples/collection/pollen-wind.zip) | 左右换道，采花避雨，飞完十八排 | 采集积分高者优先 |
| [帆船旗语](http://localhost:4323/games/sail-code) | [sail-code.zip](../examples/collection/sail-code.zip) | 顺风同向、逆风反向，20 秒或答满 30 次 | 旗语积分高者优先 |
| [蜜糖工坊](http://localhost:4323/games/honey-hive) | [honey-hive.zip](../examples/collection/honey-hive.zip) | 收取连通的同色花蜜，直到无法再收取 | 酿蜜积分高者优先 |

## 手动发布

1. 登录[管理后台](http://localhost:4323/admin)，展开「更多作品资料 · 轻游系列」，填入对应资料。核对链接标识、计分单位、排名方向和赛制 `v1`。
2. 选择对应 ZIP 上传并预览。确认能操作、完成一局、看到对局记录，手机端检查全屏与重开。后台预览不写入热度和公开榜单。
3. 确认发布后用游客试玩，结算时登录再提交。运营人员可以改封面、推荐、下架或恢复历史版本。下架的游戏不占热门榜、最近玩过和当天挑战的可选名额。

## 一次性整批安装

仅在管理员已经审阅并决定收录整个系列时使用。命令会**直接发布**固定包，不接收外部路径。它在写入前核对 SHA-256、入口和所有附带文件，持有离线锁并在一个事务里写入。已有标识一律跳过，包含草稿、下架和运营人员修改过的游戏。随服务启动不会执行导入。

在已经设置管理员口令的本机，停止预览后执行下列命令。每一步成功后再继续。

```powershell
npm run backup
npm run library:install
npm start
```

要向已部署的测试卷导入，请使用同一份环境配置和项目名。在应用停机期间备份，使用已经包含本系列的镜像执行命令。本次内测使用以下命令。

```powershell
docker compose --env-file .env.beta -p youzuoji-discovery stop app
docker compose --env-file .env.beta -p youzuoji-discovery run --rm --no-deps -T app node scripts/backup.mjs create
docker compose --env-file .env.beta -p youzuoji-discovery run --rm --no-deps -T app node scripts/install-collection.mjs
docker compose --env-file .env.beta -p youzuoji-discovery up -d --wait --no-build
```

从已经收录 20 款的备份恢复后无须再安装。若在运行中提示数据占用，先确认应用和备份操作已经退出。不要手动删除锁文件。

## 成绩与验证范围

这批作品的源码在 [examples/collection](../examples/collection)，固定指纹在 [collection-digests.mjs](../src/shared/collection-digests.mjs)。每个 ZIP 均包含独立入口、本地 SDK、界面、样式、游戏资料和规则。榜单匹配指定包、赛制、计分单位与方向，服务端按种子、动作与时间复算，丢弃非法、超时或未结算的对局。普通 HTML 和其他未接榜的包仍能游玩。

内测用复算可验证规则一致性。随机种子和动作记录来自游戏客户端，无法证明操作一定由真人完成。该限制适用于热门榜和成绩榜的解释，不宜据此发放有价值的奖励。接入其他作品见[接入标准](ranked-game-template.md)。

`npm run test:discovery` 使用隔离数据库，实际在浏览器中打开和操作 12 个包。测试还会验证逐款上传示例、整批安装去重、榜单方向、游客记录、无效提交、成就进度、下架换题与服务重启。运行 `node --test tests/discovery.test.mjs` 可单独核对 12 个包的指纹、算法、日界线和旧库升级。
