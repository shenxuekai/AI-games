# 游作集使用与运维手册

[返回项目首页](../README.md) · [网络收集游戏来源](../README.md#网络收集游戏来源) · [设计方案](../DESIGN.md)

[统一启动](#统一启动) · [请求限额](#请求限额与成绩异常记录) · [Compose 部署](#compose-内测部署) · [数据备份与恢复](#数据备份与恢复) · [管理后台数据看板](#管理后台数据看板) · [上传并发布样例](#上传并发布样例) · [浏览器回归测试](#浏览器回归测试)

## 常用入口

[手机试玩与发现手册](mobile-discovery.md) · [专题与合集](http://localhost:4323/collections) · [随心连玩](http://localhost:4323/shuffle?play=1) · [新游专区](http://localhost:4323/new) · [每周挑战赛](http://localhost:4323/weekly) · [后台编排](http://localhost:4323/admin/collections)

[原创游戏、安装和计分规则](originals.md) · [云存档 SDK](game-saves.md) · [回声速递](http://localhost:4323/games/echo-express) · [雾海商路](http://localhost:4323/games/mist-voyage)

[50 款游戏、挑战版与磁盘检查](season.md) · [首批 20 款游戏](game-collection.md) · [本机热门榜](http://localhost:4323/popular) · [正式部署、日志和回滚手册](production-deploy.md) · [内测验收记录](beta-acceptance-2026-12-14.md)

[游玩体验、快退分析与容量实测](quality-beta.md) · [本机数据看板](http://localhost:4323/admin/dashboard)

[评分、点赞和推荐规则](game-ratings.md) · [本机游戏质量与评价](http://localhost:4323/admin/ratings)

[开放注册、消息和手机试玩](open-beta.md) · [玩家管理](http://localhost:4323/admin/players) · [站点与公告](http://localhost:4323/admin/site) · [消息中心](http://localhost:4323/messages) · [为你推荐](http://localhost:4323/games?sort=personal)

[游戏接入向导和玩家账号手册](studio.md) · [AI 开发工具包](../examples/youzuoji-kit.zip) · [选用接榜模板](http://localhost:4323/admin/integration) · [账号设置](http://localhost:4323/account) · [找回口令](http://localhost:4323/recover)

[排行榜与举报处理手册](moderation.md) · [完整榜单和历史成绩](http://localhost:4323/admin/leaderboards) · [举报中心](http://localhost:4323/admin/reports) · [管理操作日志](http://localhost:4323/admin/logs)

任何人都能直接试玩，注册无需邀请码。开启[邮箱验证码](email.md)后，新玩家用昵称、口令和邮箱验证码注册。已有账号仍用昵称和口令登录，可在账号设置里补绑邮箱。后台的内测模式只控制首页和公告页的提示。想用同一可信网络的手机试玩，可在生产构建后运行 `npm run lan`，打开终端打印的主站地址。使用 `npm run lan:check` 可先做仅限本机的检查。默认启动和 Docker 内测的监听设置保持不变。

## 技术架构

| 模块 | 实现与职责 |
| --- | --- |
| [主站](../youcuo-web/src/app) | Next.js 16、React 19 和 TypeScript。页面与服务端接口共同处理游戏发布、玩家身份、成绩、存档与后台管理。 |
| [游戏资源服务](../scripts/bundle-server.mjs) | 独立 Node.js 服务，默认使用 `http://127.0.0.1:4322`。主站通过沙箱 iframe 加载游戏，双方通过消息传递开局、结算与存档数据。主站和游戏服务须使用不同主机名。 |
| [服务端与数据](../src/server) | SQLite 默认存放在 `.aigames/arcade.sqlite`，保存已发布的游戏包和历史版本、账号、榜单、云存档及运营数据。替换源码目录里的 ZIP 后，还需发布新版本。 |
| [部署](../compose.yaml) | Docker Compose 编排应用、Caddy 反向代理与监测服务。主站和游戏使用独立地址，SQLite 使用持久卷，备份写入单独目录。 |

## 统一启动

使用 Node.js 22.23.4 或更新版本，在项目根目录安装项目和 Next.js 应用的依赖。

```powershell
npm install
npm --prefix youcuo-web install
```

开发时运行一条命令启动 Next.js 主站和独立游戏资源服务。按 `Ctrl+C` 停止同一组服务。

```powershell
npm run dev
```

运行生产构建时，先构建主站，之后每次运行 `npm start`。开发与生产默认使用同一组端口。`dev:all`、`build:all` 和 `start:all` 也可以作为对应命令的别名使用。

```powershell
npm run build
npm start
```

启动后打开 [游作集](http://localhost:4323/) 或 [管理后台](http://localhost:4323/admin)。Next.js 服务端处理上传发布、账号和榜单，游戏包由 `http://127.0.0.1:4322` 提供。账号、游戏包、封面、运营配置、账号收藏、云存档、玩家反馈和公开榜单保存在 `.aigames/arcade.sqlite`，游客收藏和本机最佳保存在浏览器中。

### 在空库发布第一款游戏

首次启动会创建数据库，**游戏需要单独发布**。下面的链接使用默认本机地址，只用于本地调试。

1. 在管理后台设置管理员口令，打开[《回声速递》的预填表单](http://localhost:4323/admin?sample=echo-express)。
2. 选择 [echo-express.zip](../examples/originals/echo-express.zip)，点击「上传并预览」。第一关先走到 A 踏板，点「留影」，再去取金色包裹并送到绿旗。
3. 点击「确认发布」，从[游戏库](http://localhost:4323/games)进入游戏。登录后可以提交成绩，在个人中心查看进度。

### 复现完整示例库

从空库开始，先按[首批八款样例](#上传并发布样例)逐款上传并发布。若已试发《回声速递》，最后一步安装会跳过它。按 `Ctrl+C` 停止使用该数据库的服务，再依次执行以下命令。其中 `library:install`、`library:expand` 和 `originals:install` 会**直接发布**内置游戏，每步成功后再继续。

```powershell
npm run backup
npm run library:install
npm run library:expand
npm run originals:install
npm run dev
```

[轻游系列](game-collection.md)增加 12 款，[挑战版](season.md)新增 30 款并升级 4 款旧作，[原创系列](originals.md)补齐 2 款。版本升级沿用游戏标识，计算作品总数时只计一次。

### 配置地址和数据目录

本机可直接使用默认值。需要自定义时，将 [环境变量示例](../.env.example) 复制为根目录的 `.env`。统一入口会读取该文件，当前进程环境中的同名变量优先。可用 `AIGAMES_ENV_FILE` 指定另一份配置，文件和数据目录的相对路径都以项目根目录为准。

| 配置 | 用途 |
| --- | --- |
| `AIGAMES_FRONTEND_URL` | 浏览器访问游作集的地址，用于链接、登录及提交成绩。 |
| `AIGAMES_GAME_URL` | 浏览器加载游戏的地址，使用和主站不同的主机名。 |
| `AIGAMES_*_BIND_HOST`、`AIGAMES_*_BIND_PORT` | `FRONTEND` 和 `GAME` 各自的监听地址和端口。 |
| `AIGAMES_DATA_DIR` | SQLite 数据目录，默认 `.aigames`。 |
| `AIGAMES_BACKUP_DIR` | 本机备份目录，默认使用数据目录下的 `backups`。相对路径从项目根目录解析。 |

使用反向代理时，将前端和游戏 URL 填为浏览器使用的 HTTPS 地址，监听地址填代理连接的内部地址。游戏资源代理需保留浏览器请求的 `Host`。实现边界与正式切换条件见 [迁移审查](youcuo-migration.md)。

### 请求限额与成绩异常记录

在 [本机配置](../.env.example) 或 [内测配置](../.env.beta.example) 中用 `次数/秒数` 设置滑动窗口。两项均为正整数，缺省或格式无效时使用下表默认值。更改后重启本机服务或用 Compose 重新创建应用容器。已有记录按原到期时间释放。

| 操作 | 统计范围 | 默认限额 | 环境变量 |
| --- | --- | --- | --- |
| 注册请求 | 每个 IP | 每小时 10 次 | `AIGAMES_RATE_REGISTER=10/3600` |
| 玩家登录验证失败 | 每个 IP | 每 10 分钟 10 次 | `AIGAMES_RATE_LOGIN=10/600` |
| 资料、口令、恢复码和设备变更 | 每个账号 | 每 10 分钟 24 次 | `AIGAMES_RATE_ACCOUNT=24/600` |
| 邮箱验证码或备用恢复码重置口令 | 每个 IP | 每 10 分钟 8 次 | `AIGAMES_RATE_RECOVERY=8/600` |
| 申请邮件验证码 | 邮箱、IP、全站 | 每邮箱 60 秒冷却且每小时 5 次，每 IP 每小时 30 次，全站每天 100 次 | `MAIL_DAILY_LIMIT=100` 调节全站上限 |
| 管理员登录验证失败 | 每个 IP | 每 15 分钟 5 次 | `AIGAMES_RATE_ADMIN_LOGIN=5/900` |
| 申请榜单对局 | 每个 IP，含游客 | 每分钟 60 次 | `AIGAMES_RATE_START=60/60` |
| 提交成绩 | 每个玩家，跨游戏合计 | 每分钟 20 次 | `AIGAMES_RATE_SUBMIT=20/60` |
| 云存档写入 | 每个玩家，跨游戏合计 | 每分钟 240 次 | `AIGAMES_RATE_SAVE=240/60` |
| 玩家反馈 | 每个 IP，含游客 | 每 10 分钟 5 次 | `AIGAMES_RATE_FEEDBACK=5/600` |
| 举报成绩、玩家、短评或主页 | 每个登录账号 | 每 10 分钟 8 次 | `AIGAMES_RATE_REPORT=8/600` |
| 播放器体验统计 | 每个 IP，含游客 | 每分钟 900 次 | `AIGAMES_RATE_VISIT=900/60` |
| 点赞、取消赞、发布、修改及删除评价 | 每个登录玩家，跨游戏合计 | 每分钟 30 次 | `AIGAMES_RATE_RATINGS=30/60` |

限额保存在 SQLite，重启后仍有效。并发验证口令时先占用名额，通过后立即释放。超限返回 [HTTP 429](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/429)，`Retry-After` 和页面提示会给出等待秒数。申请对局受限时仍可在本机试玩。提交受限时，当前页保留待提交成绩，可以在凭证过期前重试。同一账号重试已入榜的对局会直接返回原成绩，不再计次。查看榜单和退出登录不受影响。

直连保持 `AIGAMES_TRUST_PROXY=0`，主站使用连接来源地址。Compose 中仅 [Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#defaults) 暴露端口，内部主站使用 `AIGAMES_TRUST_PROXY=1`。自建代理时，只有当它是唯一入口、会覆盖来访者传入的 `X-Forwarded-For` 且只传递单个客户端 IP 时才启用该选项。同一出口 IP 下的用户共享 IP 限额。

已登录账号的异常提交写入 `score_rejections`，按分钟、玩家 ID、游戏和原因合并。没有关联到游戏时 `game_slug` 为空。发生新异常时清理 30 天前的记录。日志不含口令、IP、对局凭证或操作内容。可在 SQLite 中查看最近的异常。

```sql
SELECT datetime(minute / 1000, 'unixepoch', '+8 hours') AS beijing_time,
       player_id, game_slug, reason, occurrences
FROM score_rejections ORDER BY minute DESC LIMIT 50;
```

`invalid_body`、`invalid_token` 和 `unknown_round` 分别表示请求体无效、凭证格式错误和找不到对局。`wrong_player` 表示账号不匹配，`expired` 表示凭证过期，`rules_changed` 表示赛制已结束，`invalid_proof` 表示操作记录未通过核对，`rate_limited` 表示超过提交限额。异常记录只用于排查问题。

## Compose 内测部署

### 一键验收

在能运行 Linux 容器的本机安装项目根目录依赖和 Playwright Chromium 或 Chrome，运行以下命令。无需先启动站点或配置管理员口令。

```powershell
npm run test:beta
```

验收会使用当前 Docker 上下文、仓库的 `compose.yaml` 和 `.env.beta.example` 构建生产镜像。脚本固定使用本机回环地址、两个临时端口、随机项目名、新的 SQLite 与 Caddy 卷，以及独立的备份目录。它不连接已部署的站点。构建依赖优先使用当前终端的 `BETA_NPM_REGISTRY`，其次使用本机 npm 配置的纯 HTTPS 源地址，最后使用示例配置。不要在构建参数中填写密钥。

1. 等待应用和 Caddy 健康检查通过，校验两个地址的 HTTP 跳转、HTTPS 证书和服务身份。本次签发的证书仅用于临时测试浏览器，不修改系统信任设置。
2. 通过后台首次设置管理员口令，上传并发布《节拍摆》ZIP 和《潮汐信标》HTML。浏览器加载独立的游戏资源，游客完成 7 步挑战，注册后提交成绩。
3. 使用较低的测试限额检查代理转发、超限响应、重复提交和异常记录。核对看板、服务监测、模板下载、游戏运营、玩家反馈回复、个人中心及宿主机备份中的数据。
4. 先重启应用和代理，再替换应用容器。每次都核对数据卷、游戏内容、玩家重新登录、成绩和管理员看板。

通过时返回退出码 0，失败时返回非零并输出失败步骤和容器状态。结束时只清理本次运行创建的容器、卷、镜像和临时备份。运行期间若 Docker 引擎中断，可根据第一行输出的随机项目名定位残留的测试环境。

### 服务健康检查

主站 `GET /api/health` 和游戏域名 `GET /healthz` 分别检查各自的 HTTP 服务和 SQLite 读取。正常返回 200，数据库不可用时返回 503。空游戏库也可以通过。响应不包含路径、账号或凭证。

本机服务启动后运行 `npm run health`。它按当前环境配置检查两个公开地址，并在任一检查失败时返回非零。内测容器可直接检查两个内部端口。

```powershell
docker compose --env-file .env.beta.example ps
docker compose --env-file .env.beta.example exec -T app npm run health -- --internal
docker compose --env-file .env.beta.example logs --tail 80 app proxy
```

应用容器同时检查主站和资源服务。代理在 Compose 内网的 8081 端口提供两条健康检查路径。独立的 `monitor` 服务默认每 15 秒探测一次，每条链路连续失败 3 次记录故障，恢复时再记录一次。后台看板显示两项状态。访问日志只记录路由类别、时间、服务、方法、状态码和耗时。告警默认留在本机，外发需要配置 `ALERT_WEBHOOK_URL`。详见[监测和回滚手册](production-deploy.md)。

### 启动内测环境

在运行 Linux 容器的 Docker 环境中，从项目根目录执行以下命令。

```powershell
New-Item -ItemType Directory -Force .aigames/beta-backups
docker compose --env-file .env.beta.example up -d --build --wait
docker compose --env-file .env.beta.example ps
```

Compose 把宿主机目录 `BETA_BACKUP_DIR` 挂载到容器的 `/var/backups/youzuoji`，独立于 SQLite 数据卷。默认目录是 `.aigames/beta-backups`。Linux 部署前可用 `sudo install -d -m 0700 -o 1000 -g 1000 .aigames/beta-backups` 创建目录。自定义目录时确保容器用户 UID 1000 可读写。

示例只绑定本机。主站是 `https://localhost:8443`，游戏资源是 `https://127.0.0.1:8443`。Caddy 为两个地址提供 HTTPS，并在转发游戏请求时保留浏览器的 `Host`。主站和资源服务的容器端口由 Compose 网络提供。 [内测环境变量](../.env.beta.example) · [Caddy 反向代理](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

本机示例使用 Caddy 的本地 CA。可导出公开的根证书，用于浏览器信任或带 CA 的请求验证。 [Caddy 本地 HTTPS](https://caddyserver.com/docs/automatic-https#local-https)

```powershell
docker compose --env-file .env.beta.example cp proxy:/data/caddy/pki/authorities/local/root.crt ./youzuoji-beta-ca.crt
curl.exe --cacert ./youzuoji-beta-ca.crt https://localhost:8443/api/catalog
```

SQLite 保存在 Compose 命名卷 `arcade-data` 的 `arcade.sqlite` 中。首次使用新卷时，在主站的 `/admin` 设置管理员口令并上传样例。需要带入现有游戏时，用 SQLite 一致性备份恢复到内测卷。 [Compose 命名卷](https://docs.docker.com/reference/compose-file/volumes/)

发布一款游戏并提交一次成绩后，用下列命令重建应用容器，再登录查看已发布游戏和榜单成绩。日常停止可用 `docker compose --env-file .env.beta.example down`，命名卷会保留。 [Compose down](https://docs.docker.com/reference/cli/docker/compose/down/)

```powershell
docker compose --env-file .env.beta.example up -d --force-recreate --no-deps --wait app
```

自定义内测环境时，把 `.env.beta.example` 复制为 `.env.beta`，之后所有命令统一改用 `--env-file .env.beta`，保持项目名一致。使用新命名卷的内测环境与本机 4323 站点各自保存数据，后续写入不会相互同步。

准备正式站点时，从[正式环境示例](../.env.production.example)开始，按[正式部署手册](production-deploy.md)填写域名、检查解析、初始化数据和验证 HTTPS。`npm run deploy:example` 只检查模板结构，`npm run deploy:check` 读取真实的 `.env.production` 并查 DNS。

## 数据备份与恢复

统一启动入口在北京时间每天 03:00 自动备份。当天错过时间会在服务启动或电脑唤醒后补做，失败后每分钟重试。服务运行时可随时手动备份。备份包含游戏包、历史版本、账号、会话、云存档和榜单，请将目录放在公开资源目录之外。 [SQLite 在线备份](https://www.sqlite.org/backup.html)

自动备份命名为 `arcade-daily-YYYY-MM-DD.sqlite`。当天备份通过完整性和外键检查后，只保留北京时间当天和前 6 天的自动备份。手动备份、恢复前副本和已有的迁移备份单独保留。

本机可用以下命令备份和查看列表。恢复前停止该数据目录对应的服务，把示例文件名替换为列表中的文件名。

```powershell
npm run backup
npm run backup:list
```

```powershell
npm run restore -- arcade-daily-2026-12-13.sqlite
npm start
```

Compose 部署可在应用运行时执行以下命令。

```powershell
docker compose --env-file .env.beta.example exec -T app npm run backup
docker compose --env-file .env.beta.example exec -T app npm run backup:list
```

恢复时先停止应用。首次往新卷导入时，将要恢复的备份文件放入宿主机的 `BETA_BACKUP_DIR`，直接运行恢复命令即可。恢复命令先校验待恢复副本，已有数据库会另存为 `arcade-before-restore-*.sqlite`。确认命令成功后再启动应用。

```powershell
docker compose --env-file .env.beta.example stop app
docker compose --env-file .env.beta.example run --rm --no-deps -T app npm run restore -- arcade-daily-2026-12-13.sqlite
if ($LASTEXITCODE -ne 0) { throw '恢复失败，请检查输出' }
docker compose --env-file .env.beta.example up -d --wait
```

## 管理后台数据看板

管理员登录后，从 [管理后台](http://localhost:4323/admin) 进入 [数据看板](http://localhost:4323/admin/dashboard)。默认展示近 7 天，支持今日和近 30 天。时间按北京时间划分，包含当天截至刷新时的数据。今日趋势按小时显示，其他范围按自然日显示。点击表头可按指标排序，异常记录可翻页查看。

| 指标 | 统计口径 |
| --- | --- |
| 游玩次数 | 榜单游戏每成功签发一次对局计一次，普通 HTML 和 ZIP 游戏每次在公开试玩页加载或重开计一次。包含游客，排除后台预览、详情页访问和被限流的请求。 |
| 活跃玩家 | 统计期内登录开局或成功上榜的不同账号数。游客开局后登录提交成功也计入。全站按账号跨游戏去重，各游戏的活跃人数不能直接相加。 |
| 成绩提交量 | 每局成功入榜计一次，重复提交不会增加次数。后续撤销保留原始提交量，公开排名只计有效成绩。 |
| 异常次数 | 所选时间内被拒绝的成绩提交次数，合并的记录按实际发生次数累计。无法识别游戏的记录计入总数，在游戏表下单独说明。 |

开局计数按小时、游戏和账号汇总到 SQLite 的 `game_play_hours`，游客合并统计。升级时只补录一次库中尚存的榜单对局。旧版已清理的对局和未记录的普通游戏试玩无法追溯。后续凭证清理不会扣减已有计数。看板随现有 SQLite 数据一起备份与恢复。

在「游玩体验 → 游玩表现」点「快退率」按游戏排序，同时看分母、开局后快退、未开局和完成率。前台停留未满 10 秒就离开且没有完成一局才算快退。切换到「加载质量」查看平均耗时、P95、失败和加载中退出。页面另列新注册与上榜账号、每日挑战、跨日回访及两组次日回访。新访问和注册时间从本次升级后记录。详见[统计口径和排查顺序](quality-beta.md)。

认证榜以服务端复算为准。休闲榜校验登录、对局凭证和整数范围，明确标注未复算。同一局累计三次记录无效或成绩不符后需要重开。「异常记录」中可填写处理说明并标记已核对。新增异常会重新进入待核对状态。

## 玩家评价与综合推荐

- 在游戏详情点「评价」。登录后可以独立点赞或取消赞，给出 1 至 5 星并选填 300 字以内的短评。每个账号对每款游戏保留一份评价，可在原处修改或删除。个人中心提供回访入口。
- 游客可以看汇总和公开短评。只有填写短评才会在公开评价区显示昵称。「报错与建议」继续通过私有反馈渠道发送给管理员。
- [游戏库](http://localhost:4323/games)可按分类、难度、预计单局时长和操作方式组合筛选，提供综合推荐、为你推荐、最新上架、评分最高和点赞最多五种排序。综合推荐结合近 30 天已结束的游玩体验和当前有效评价。样本不足 5 次按中性值排，手动精选优先。
- [游戏质量与评价](http://localhost:4323/admin/ratings)展示质量分、复玩率、样本数和计算明细，待复核清单列出需要人工检查的在架游戏。管理员可以按游戏和展示状态筛选，隐藏或恢复评价。具体权重、统计范围和复验步骤见[推荐规则](game-ratings.md)。

## 热门榜、最近玩过和每日挑战

- [热门榜](http://localhost:4323/popular)使用与看板一致的实际开局数，统计北京时间今天和前 6 个自然日。已上架且有游玩的游戏才入榜，次数相同并列。首页显示前 5 款。
- 首页显示最近玩过的最多 8 款。游客的记录保存在浏览器，登录玩家按账号记录成功开局和游客登录后成功补交的成绩。旧记录按已有的小时统计和提交时间补齐，隐藏的游戏不显示。
- 北京时间零点后，从当前可提交成绩的游戏里选定当天挑战。当天上新不改变选题，挑战游戏下架或无法参赛时重新选题。按服务端接受成绩的日期结算，每个账号每天最多达成一次，已完成的记录会保留。
- [个人中心](http://localhost:4323/me)显示 6 项成就和进度。首次上榜、体验 5 款、累计 10 局、上榜 3 款、达成 1 天和累计达成 7 天分别解锁。历史有效游玩和成绩也计入，挑战从功能上线起记录。登录开局后提交不会重复计入游玩次数。

升级时增建 `recent_games`、`daily_games` 和 `daily_completions`。重复提交、核验失败和管理员预览都不会增加挑战天数。

## 个人中心与玩家反馈

在支持[存档 SDK](game-saves.md) 的游戏里，游客进度保存在当前浏览器。登录后点击「导入游客进度」并确认，才会把这份记录转入账号。换设备前请等到「云存档已同步」，然后在同一站点登录，从个人中心点「继续游戏」。出现冲突时可以选择云端、本机或稍后决定。两款原创游戏的保存时机和解锁条件见[游戏说明](originals.md)。

在顶部导航或手机菜单打开[个人中心](http://localhost:4323/me)。个人中心和游戏榜单使用同一个玩家账号。可以在游戏卡片和试玩页收藏游戏。注册或登录后，当前浏览器的游客收藏会合并进账号，成功后清除已导入的本地列表。换设备后登录同一账号即可读取收藏，退出后不会把账号收藏复制给游客。浏览器中保存的本机最佳仍仅用于本机显示。

历史成绩列出该账号所有核验成功的对局，每页 10 条，保留当时的计分单位和赛制。个人排名显示当前开放赛制的周榜和总榜名次，计算方式与游戏页一致。时间统一按北京时间显示。

游戏页的「报错与建议」可以提交游戏报错或体验建议，最多 1000 字，自动附上当前游戏版本。游客可以直接提交，登录玩家可在个人中心查看自己的记录和回复。管理员在[玩家反馈](http://localhost:4323/admin/feedback)按游戏、类型、处理状态筛选，点击「试玩反馈版本」复现问题，再选择待处理、处理中或已解决并保存。回复最多 500 字，对已登录的提交者可见。游客记录只保留后台处理备注。

## 游戏运营

进入[游戏运营](http://localhost:4323/admin/library)搜索游戏名称、标识或简介，按状态和分类筛选，按发布时间、名称或推荐顺序排列。草稿和历史版本仍从[管理后台](http://localhost:4323/admin)预览、发布或恢复。

- 「编辑资料」更新当前版本的名称、简介、玩法、分类和操作方式。封面按游戏标识共用，支持替换和恢复默认。上传静态 PNG、JPEG 或 WebP，最大 2 MB、1600 万像素。转换为 WebP 后随 SQLite 备份。
- 依次选择最多三个不同的已上架游戏作为首页推荐，未选满时从目录自动补齐。下架会清除对应手动推荐位，重新上架后可重新选择。
- 下架后目录、当前榜单、新开局、未提交成绩和公开游戏资源均不可用。此前已下载到浏览器的内容无法撤回。原有游戏包、成绩、账号收藏和反馈继续保留。历史成绩标注「已下架」，重新上架后恢复展示。替换版本不会自动解除下架状态。

升级已有站点时先运行 `npm run backup`。启动时自动增建 `game_operations`、`game_covers`、`player_favorites` 和 `game_feedback`，不改动已有游戏标识或成绩。已有发布版本默认上架，未设置推荐时保持原先的首页顺序。主站和资源服务需一起更新。

## 上传并发布样例

另有 [12 款轻游 ZIP 与榜单说明](game-collection.md)。可以从「更多作品资料 · 轻游系列」填入资料并逐款预览发布。确认整批收录后，管理员也可在备份、停服后显式运行 `npm run library:install`。该命令只接收固定的 12 个包，跳过所有已存在的游戏标识，不在启动时执行。

1. 打开 [管理后台](http://localhost:4323/admin)，首次进入时设置口令。
2. 选择对应的示例游戏包。可用样例有 [潮汐信标 HTML](../examples/tide-beacon.html)、[弯道快递 ZIP](../examples/bend-courier.zip)、[像素园丁 HTML](../examples/dot-gardener.html)、[拾萤 ZIP](../examples/firefly.zip)、[节拍摆 ZIP](../examples/metronome.zip)、[绕线工坊 ZIP](../examples/spindle.zip)、[云端叠叠 ZIP](../examples/cloud-stack.zip) 和 [花房巡线 ZIP](../examples/garden-flow.zip)。点击表单上的对应样例资料，选择游戏包并点击「上传并预览」。
3. 试玩确认后点击「确认发布」。返回大厅即可打开游戏。

玩家可以从封面直接全屏开局，也可以在对局中切换。点击画面右侧的收起按钮即可退出，原生全屏下也可按 Esc。浏览器不支持原生全屏时，播放器会铺满当前网页。横版和竖版画面按各自比例适配屏幕。

升级其他已有部署时，除《像素园丁》外，首批五个游戏包都包含新的自适应布局。将新版游戏包按原链接标识和 `v1` 赛制上传并发布，即可保留原榜单和历史版本。只更新主站代码不会替换 SQLite 中的已发布游戏包。

收录外部作品时填写原作者、原作链接和收录许可，AI 工具选填。发布后游戏会同时出现在原玩法分类和[网络收集](http://localhost:4323/categories/web)中。归类依据是当前版本的来源资料，与是否使用 AI 创作无关。新版本需重新核对并填写署名，草稿不会改变线上归类。下架后移出公开列表，恢复历史版本后按恢复版本的来源重新归类。

玩家可在[游戏库](http://localhost:4323/games?category=web)筛选网络收集的作品、按作者搜索，也可以在试玩页查看署名和原作。管理员在「游戏运营 → 游戏分类」选择「网络收集」即可检查已上架和已下架的作品。运行 `node --test tests/e2e/web-category.mjs` 可在独立测试库验证分类、上架和版本切换。

四款网络收集作品的原作者、收录地址、源码版本与许可均列在[项目首页的来源表](../README.md#网络收集游戏来源)。

单文件 HTML 使用 UTF-8 编码，最大 2 MB，所需资源嵌入文件。ZIP 最大 5 MB，解包后最多 15 MB、256 项。请把 UTF-8 编码的 `index.html` 直接放在 ZIP 根目录，图片、脚本、样式和音效使用包内相对路径。《弯道快递》的可编辑文件在 [examples/bend-courier](../examples/bend-courier)。

新作品可从[AI 游戏接入标准](http://localhost:4323/admin/integration)生成 HTML 或 ZIP 模板、复制提示词。上传后在预览区完成一局，依次检查就绪、开局、结算和可选的对局记录。详细消息格式与接榜步骤见[收录与接榜模板](ranked-game-template.md)。

## 游戏公开榜

下表记录首批八款样例的原版规则。《潮汐信标》的五岛版本和其他升级作品见[挑战版](season.md)，两款原创游戏见[原创计分规则](originals.md)。

游客可以试玩并查看周榜和总榜。结算后可用昵称和口令注册或登录，回到本局确认提交。每位玩家在每款游戏的榜单上取最好成绩，同分并列，周榜每逢北京时间周一零点换周。

| 游戏 | 榜单指标 | 结算核对 |
| --- | --- | --- |
| [潮汐信标](http://localhost:4323/games/tide-beacon) | 到达灯塔的步数，越少越靠前 | 按移动路线重算步数 |
| [弯道快递](http://localhost:4323/games/bend-courier) | 60 秒内送达的件数，越多越靠前 | 对照路线核算各站配送结果 |
| [像素园丁](http://localhost:4323/games/dot-gardener) | 六关累计用时，越短越靠前 | 重放六关操作并汇总各关用时 |
| [拾萤](http://localhost:4323/games/firefly) | 60 秒内收集的萤火积分，越高越靠前 | 重放点击位置并按萤火虫种类计算积分 |
| [节拍摆](http://localhost:4323/games/metronome) | 60 秒的击拍积分，越高越靠前 | 重放击拍顺序，核对判定和连击积分 |
| [绕线工坊](http://localhost:4323/games/spindle) | 60 秒的绕线积分，越高越靠前 | 重放拖动轨迹并核算绕线量和满轴奖励 |
| [云端叠叠](http://localhost:4323/games/cloud-stack) | 云塔层数，越多越靠前 | 根据每次落下的时机复算云朵位置、重叠宽度和最终层数 |
| [花房巡线](http://localhost:4323/games/garden-flow) | 三关累计旋转次数，越少越靠前 | 重放旋转顺序，逐关核对全部花朵是否通水 |

认证榜在 `finished` 附带本局操作记录。新游戏使用 `proof` 字段，《潮汐信标》的 `moves` 也可用于提交。休闲榜允许仅上报分数。服务端为游戏签发一小时有效的对局凭证。准备下一款游戏时参照[接入向导](studio.md)和[收录与接榜模板](ranked-game-template.md)。

组织第一轮本地试玩时可使用 [六款游戏试玩记录](playtest-six-games.md)。

## 检查与构建

```powershell
npm run check
node --test tests/*.test.mjs
npm run deploy:example
npm run build
```

## 浏览器回归测试

`npm run test:originals` 验收两款原创游戏的上传、触屏试玩、榜单、回放、存档迁移、跨设备续玩和断网恢复。另有 `npm run test:season` 和 `npm run test:festival` 覆盖游戏扩充与发现功能。

安装项目依赖后，在根目录运行 `npm run test:e2e`。测试会优先使用 Playwright Chromium，本机已有 Chrome 时也可以直接运行。

另运行 `npm run test:community` 验收 AI 模板生成和试玩、玩家反馈处理、跨浏览器收藏、个人成绩、游戏资料和封面、首页推荐、上下架及重启恢复。可设置 `AIGAMES_QA_SHOTS` 指定桌面和窄屏截图目录。

`npm run test:quality` 在临时库检查触控横竖屏、失败重试、时长与快退、结算、异常核验和后台复核。用 `npm run test:capacity -- <备份文件路径>` 在独立的 Docker 项目测并发。参见[测试方法、环境限制和结果](quality-beta.md)。

`npm run test:ratings` 使用隔离库和独立账号验收公开短评、登录后续写、重复点赞、权限、并发修改、管理复核、推荐顺序、上下架和重启后的数据。

`npm run test:social` 使用独立数据库验证开放注册、账号停用与恢复、站点模式、公告更新、反馈回复、成就与总榜升降消息、已读状态和个性化推荐。附加的[手机入口验收](open-beta.md)使用本机私网地址与触屏模拟。

`npm run test:studio` 使用独立库实玩三种复算模板和休闲榜，检查预览诊断、异常成绩、赛制隔离、头像和公开主页、分享链接、设备退出、恢复码轮换与口令重置。

`npm run test:moderation` 使用独立库验证登录举报、成绩撤销与恢复、名次重算、完整榜单翻页、账号和资料管理、限时权限、站内通知、日志和重启。

`npm run test:discovery` 在隔离库逐款实玩 12 款新游戏并提交成绩，检查慢加载、重复导入、游客最近记录、热玩次数、挑战换题、成就、布局和重启。用 `npm run test:beta` 检查新卷及四个模块，用 `npm run test:upgrade` 配合[升级演练所需参数](production-deploy.md)检查已有数据副本、故障恢复和回滚。

需要安装浏览器时，执行一次以下命令。 [Playwright 浏览器安装文档](https://playwright.dev/docs/browsers)

```powershell
npm exec -- playwright install --only-shell chromium
```

测试会在临时目录构建生产版，使用单独的 SQLite 和本机临时端口。验收覆盖 ZIP 预览发布与恢复、游客注册后上榜、同一局重复提交、重启后再次登录和查看成绩，以及五项限额、异常记录、限额恢复和模拟代理地址隔离。看板回归还检查管理员权限、普通游戏计数、指标汇总、时间切换和异常分页。结束时会关闭两项服务并清理临时构建和数据库。
