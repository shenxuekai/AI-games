# 游作集

游作集是一个单机网页小游戏平台，主要收录 AI 创作的游戏。玩家在电脑或手机上打开网页就能玩，结算后再登录提交成绩。管理员通过后台上传 HTML 或 ZIP，试玩、核对作品来源和计分规则后发布。

[快速开始](#快速开始) · [网络收集游戏来源](#网络收集游戏来源) · [接入自己的游戏](#接入自己的游戏) · [技术架构](#技术架构) · [使用与运维手册](docs/operations.md)

## 游戏库

截至 2026 年 12 月 16 日，示例库共有 **52 款游戏**，覆盖解谜、反应、策略、经营、物理、合成和休闲。下面两款原创作品支持跨设备续玩。游戏名链接到[本机站点](http://localhost:4323/)，首次运行请先看[快速开始](#快速开始)。

| [回声速递](http://localhost:4323/games/echo-express) | [雾海商路](http://localhost:4323/games/mist-voyage) |
| --- | --- |
| ![回声速递的像素城市与配送终点](youcuo-web/public/art/originals/echo-express.svg) | ![雾海商路的帆船与海岛](youcuo-web/public/art/originals/mist-voyage.svg) |
| 留下分身替你踩住机关，趁它重走路线时取件、送达。主线有 60 关，收集星星还能解锁 6 个隐藏关。通关后可以分享挑战码，让朋友看回放、比路线。 | 在 64 天里穿行于 12 座港口，靠贸易、委托和探索经营船队。选船、招募船员，在天气变化和海上奇遇中做取舍，解锁 7 种结局。 |
| [源码](examples/originals/echo-express) · [上传包](examples/originals/echo-express.zip) | [源码](examples/originals/mist-voyage) · [上传包](examples/originals/mist-voyage.zip) |

- **发现游戏**　按玩法、难度、时长或操作方式筛选，也可以从热门榜、专题合集、每日挑战和每周挑战赛开始。
- **提交成绩**　游客可以试玩和看榜，注册无需邀请码。登录后可以提交成绩，参加周榜和总榜。《弯道快递》比送达件数，《像素园丁》比六关总用时。
- **继续游戏**　支持存档的游戏先在浏览器保存进度。登录后可确认导入游客进度，等到「云存档已同步」，就能在另一台设备登录同一站点，从[个人中心](http://localhost:4323/me)续玩。两端进度冲突时可选保留本机、使用云端或稍后决定。
- **运营游戏**　管理员可以替换版本、恢复历史版本、调整推荐、上下架游戏，查看游玩时长、快退率和成绩异常，处理反馈、评价和举报。

## 网络收集游戏来源

示例库中有 **4 款网络收集作品**。下表根据发布时登记的原作链接、游戏包中的署名和版本记录整理。

| 游戏 | 原作者与项目 | 收录时的原址 | 对应版本源码 | 本地许可声明 |
| --- | --- | --- | --- | --- |
| [像素园丁](http://localhost:4323/games/dot-gardener) | [bunhine0452 / ai-game-designer](https://github.com/bunhine0452/ai-game-designer) | [Dot Gardener 原作试玩](https://bunhine0452.github.io/ai-game-designer/games/dot-gardener/) | [原仓库源码](https://github.com/bunhine0452/ai-game-designer/tree/44eeda00cfd1646512b70cb670cd49956d81de6f/games/dot-gardener) | [MIT](examples/dot-gardener.html#L9-L29) |
| [拾萤](http://localhost:4323/games/firefly) | Srikanth-AD / 100games | [Firefly 原址](https://github.com/Srikanth-AD/100games/blob/8d805f98a120e1185041aa9c55828e83f8903b84/game-91-firefly/index.html) | [同版本副本](https://github.com/zwx2238/100games/blob/8d805f98a120e1185041aa9c55828e83f8903b84/game-91-firefly/index.html) | [MIT](examples/firefly/LICENSE.txt) |
| [节拍摆](http://localhost:4323/games/metronome) | Srikanth-AD / 100games | [Metronome 原址](https://github.com/Srikanth-AD/100games/blob/8d805f98a120e1185041aa9c55828e83f8903b84/game-77-metronome/index.html) | [同版本副本](https://github.com/zwx2238/100games/blob/8d805f98a120e1185041aa9c55828e83f8903b84/game-77-metronome/index.html) | [MIT](examples/metronome/LICENSE.txt) |
| [绕线工坊](http://localhost:4323/games/spindle) | Srikanth-AD / 100games | [Spindle 原址](https://github.com/Srikanth-AD/100games/blob/8d805f98a120e1185041aa9c55828e83f8903b84/game-61-spindle/index.html) | [同版本副本](https://github.com/zwx2238/100games/blob/8d805f98a120e1185041aa9c55828e83f8903b84/game-61-spindle/index.html) | [MIT](examples/spindle/LICENSE.txt) |

> 2026 年 12 月 16 日核对时，后三款的 GitHub 原址均返回 404。表中保留历史地址供追溯，查看代码请用「同版本副本」。副本位于 `zwx2238/100games`，与收录记录指向[同一条提交 `8d805f9`](https://github.com/zwx2238/100games/commit/8d805f98a120e1185041aa9c55828e83f8903b84)，署名仍为 Srikanth-AD。

本站为[《像素园丁》](examples/dot-gardener.html)适配了触屏种植、窄屏布局和六关计时，为[《拾萤》](examples/firefly)、[《节拍摆》](examples/metronome)和[《绕线工坊》](examples/spindle)增加了中文菜单、60 秒挑战和榜单复算。表中 MIT 许可对应各自的游戏，原声明保留在 HTML 文件头或 ZIP 内的 `LICENSE.txt` 中。

后台发布外部作品时填写原作者、原作链接和收录许可，作品就会同时出现在[网络收集](http://localhost:4323/categories/web)和原玩法分类。收录来源与是否使用 AI 创作分别记录。

## 快速开始

准备 Node.js **22.23.4 或更高版本**和 npm。在项目根目录执行以下命令。

```powershell
npm ci
npm --prefix youcuo-web ci
npm run dev
```

打开[主站](http://localhost:4323/)或[管理后台](http://localhost:4323/admin)。`npm run dev` 同时运行主站和游戏资源服务，按 `Ctrl+C` 可一起停止。默认配置可直接使用，需要修改端口或数据目录时，将 [.env.example](.env.example) 复制为 `.env` 后编辑。

### 在空库发布第一款游戏

首次启动会创建数据库，**游戏需要单独发布**。本页的试玩链接使用默认本机地址，发布对应游戏后即可打开。

1. 在管理后台设置管理员口令，打开[《回声速递》的预填表单](http://localhost:4323/admin?sample=echo-express)。
2. 选择 [echo-express.zip](examples/originals/echo-express.zip)，点击「上传并预览」。第一关先走到 A 踏板，点「留影」，再去取金色包裹并送到绿旗。
3. 点击「确认发布」，从[游戏库](http://localhost:4323/games)进入游戏。登录后可以提交成绩，在个人中心查看进度。

### 复现完整示例库

从空库开始，先按[首批八款样例](docs/operations.md#上传并发布样例)逐款上传并发布。若已试发《回声速递》，最后一步安装会跳过它。按 `Ctrl+C` 停止使用该数据库的服务，再依次执行以下命令。其中 `library:install`、`library:expand` 和 `originals:install` 会**直接发布**内置游戏，每步成功后再继续。

```powershell
npm run backup
npm run library:install
npm run library:expand
npm run originals:install
npm run dev
```

[轻游系列](docs/game-collection.md)增加 12 款，[挑战版](docs/season.md)新增 30 款并升级 4 款旧作，[原创系列](docs/originals.md)补齐 2 款。版本升级沿用游戏标识，计算作品总数时只计一次。

## 接入自己的游戏

- **准备游戏包**　单文件 HTML 使用 UTF-8，资源全部内嵌，最大 2 MB。ZIP 最大 5 MB，解包后最多 15 MB、256 项，根目录放 `index.html`，其余资源用相对路径引用。
- **选择榜单**　从[接入向导](http://localhost:4323/admin/integration)或[开发工具包](examples/youzuoji-kit.zip)选取模板。可以只记本机成绩，也可以接入休闲榜或认证榜。休闲榜核对凭证和成绩范围，认证榜还会根据操作记录复算成绩。[接榜协议](docs/ranked-game-template.md)
- **选择存档方式**　游戏自定义 JSON 进度，平台负责账号隔离、离线补传与版本冲突处理。需要云存档的本站原创 ZIP 可按[存档 SDK](docs/game-saves.md)接入。网络收集的游戏不启用该接口。存档和提交成绩彼此独立。

## 技术架构

| 模块 | 实现与职责 |
| --- | --- |
| [主站](youcuo-web/src/app) | Next.js 16、React 19 和 TypeScript。页面与服务端接口共同处理游戏发布、玩家身份、成绩、存档与后台管理。 |
| [游戏资源服务](scripts/bundle-server.mjs) | 独立 Node.js 服务，默认使用 `http://127.0.0.1:4322`。主站通过沙箱 iframe 加载游戏，双方通过消息传递开局、结算与存档数据。主站和游戏服务须使用不同主机名。 |
| [服务端与数据](src/server) | SQLite 默认存放在 `.aigames/arcade.sqlite`，保存已发布的游戏包和历史版本、账号、榜单、云存档及运营数据。替换源码目录里的 ZIP 后，还需发布新版本。 |
| [部署](compose.yaml) | Docker Compose 编排应用、Caddy 反向代理与监测服务。主站和游戏使用独立地址，SQLite 使用持久卷，备份写入单独目录。 |

## 验证与部署

| 任务 | 在根目录运行 |
| --- | --- |
| 检查类型和单元测试 | `npm run check` 和 `node --test tests/*.test.mjs` |
| 浏览器验收 | `npm run test:e2e` 检查发布与上榜，`npm run test:originals` 检查两款原创游戏及跨设备存档。浏览器准备见[回归测试](docs/operations.md#浏览器回归测试)。 |
| 本机生产模式 | 停止开发服务，依次运行 `npm run build` 和 `npm start`。服务启动后在另一个终端运行 `npm run health`。 |
| 数据备份 | `npm run backup` 手动备份，`npm run backup:list` 查看副本。常规服务每天北京时间 03:00 自动备份，保留最近 7 个自然日的自动副本。 |

[使用与运维手册](docs/operations.md) · [数据恢复](docs/operations.md#数据备份与恢复) · [Docker 内测](docs/operations.md#compose-内测部署) · [正式部署与回滚](docs/production-deploy.md) · [邮箱验证](docs/email.md) · [手机试玩](docs/mobile-discovery.md)
