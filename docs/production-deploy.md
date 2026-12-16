# 游作集单机部署与回滚手册

当前只运行本机预览和 Docker 内测。正式服务器、域名和告警接收方尚未指定。本文命令中的示例域名不能直接上线。每一步都要先确认成功，尤其是备份、恢复和切换版本。

## 一、现在可以验证的内容

在仓库根目录，使用已安装的 Node.js、Docker Linux 容器引擎和 Docker Compose 执行以下命令。真实配置文件应留在版本库和构建上下文之外，根目录的 `.env.production` 已被忽略。

```sh
npm run deploy:example
docker compose --env-file .env.production.example config --quiet
docker compose --env-file .env.production.example run --rm --no-deps -T --entrypoint caddy proxy validate --config /etc/caddy/Caddyfile
```

这三步只检查示例、Compose 参数和 Caddy 配置。最后一步会创建临时容器及项目所需的网络和代理卷，不发布端口。示例用的域名为保留名称。正式文件中保留这两个名字会被预检拒绝。

**本机内测** 使用 `.env.beta` 和项目 `youzuoji-discovery`。主站为 [play.localhost](https://play.localhost:8443)，资源检查为 [games.localhost](https://games.localhost:8443/healthz)，HTTP 的 18080 端口返回 308。只对本机开放。应用、代理和监测分别是 `app`、`proxy`、`monitor`，主站和独立游戏资源进程在同一个应用容器内运行。备份在 `.aigames/discovery-beta-backups`。

```powershell
docker compose --env-file .env.beta -p youzuoji-discovery ps
docker compose --env-file .env.beta -p youzuoji-discovery logs --tail 40 app monitor
docker compose --env-file .env.beta -p youzuoji-discovery exec -T monitor cat /home/node/status.json
docker compose --env-file .env.beta -p youzuoji-discovery cp proxy:/data/caddy/pki/authorities/local/root.crt .aigames/beta-root.crt
curl.exe --noproxy "*" --resolve play.localhost:8443:127.0.0.1 --cacert .aigames/beta-root.crt https://play.localhost:8443/api/health
curl.exe --noproxy "*" --resolve games.localhost:8443:127.0.0.1 --cacert .aigames/beta-root.crt https://games.localhost:8443/healthz
```

证书由内测项目的 Caddy 本地 CA 签发。验收浏览器只在临时上下文认可本次证书，没有改变系统信任。直接访问可能遇到证书提示。日常体验可用 [本机预览](http://localhost:4323)，两套环境各自持有 SQLite，数据不会自动合并。重启内测使用 `docker compose --env-file .env.beta -p youzuoji-discovery up -d --wait`。

## 二、服务器和域名就绪后

1. 准备可运行 Linux 容器和 Compose 的主机，留足数据卷、镜像和独立备份目录的空间。使用单个 `app` 实例和持久化本地磁盘。同步主机时间，站内日界线固定为北京时间。下面以 Linux Shell、Node.js 22.23.4 或更新版本为例。
2. 主站和资源必须使用两个不同的主机名。分配两个域名或子域名，把各自 A 记录指向服务器 IPv4。只有同时提供可用 IPv6 路径时才设置 AAAA。当前配置监听 IPv4。检查已有记录中有无失效地址。示例假定流量直达 Caddy，没有前置 CDN 或额外反代。
3. 规划端口 80 和 443，检查防火墙与监听占用。4322、4323、监测用的 8081 和 Caddy 管理接口均位于私有网络，不向公网发布。首次初始化和维护时限制外部访问，避免把管理员设置页或未验收的服务公开。
4. 将代码和 12 个已审核的 ZIP 一并放入项目目录。不要把本机的 `.aigames`、`.env.beta`、`node_modules` 或私钥打包到镜像。首次创建配置时执行下列命令，已有文件不要覆盖。

```sh
cp -n .env.production.example .env.production
chmod 600 .env.production
sudo install -d -m 0700 -o 1000 -g 1000 /srv/youzuoji/backups
```

| 参数 | 正式值或填写方式 |
| --- | --- |
| `BETA_SITE_HOST`、`BETA_GAME_HOST` | 各自填主机名，使用小写 ASCII，不含协议、端口、路径。 |
| `BETA_BIND_IP` | 主机的监听 IPv4，示例为 `0.0.0.0`。 |
| `BETA_HTTP_PORT`、`BETA_HTTPS_PORT`、`BETA_TLS_ISSUER` | 使用 `80`、`443`、`acme`。 |
| `BETA_BACKUP_DIR` | 使用卷外绝对路径，容器 UID 1000 需要读写。改动该项时同步调整目录命令。 |
| `DEPLOY_EXPECTED_IP` | 可选。填写预期的公网 IP 时，两条 DNS 记录都必须包含该地址。 |
| `BETA_NPM_REGISTRY` | 构建时使用的 npm HTTPS 源。不可带访问令牌。 |
| `AIGAMES_RATE_*` | 注册、登录、开局、提交、反馈限额，见 [请求限额与成绩异常记录](operations.md#请求限额与成绩异常记录)。 |
| `MONITOR_INTERVAL`、`MONITOR_FAILURES` | 每轮检查间隔秒数和连续失败阈值，默认 15 和 3。 |
| `ALERT_WEBHOOK_URL` | 默认空。需要外发时填写已获授权的 HTTPS JSON 接收地址。 |

以下函数用于后续 Linux 命令。始终在同一项目目录和同一 Shell 中运行，或重新定义函数。Compose 会优先使用当前 Shell 的同名环境变量，清除遗留覆盖后再检查。

```sh
compose_youzuoji() {
  docker compose --env-file .env.production -p youzuoji-prod "$@"
}
npm run deploy:check
compose_youzuoji config --quiet
compose_youzuoji run --rm --no-deps -T --entrypoint caddy proxy validate --config /etc/caddy/Caddyfile
compose_youzuoji build app
```

`deploy:check` 读取根目录 `.env.production`，也可以 `npm run deploy:check -- /path/to/your.env` 指定文件。会检查域名格式、两者不同、保留名称、端口、签发方式、备份路径、告警参数，并实际解析 A / AAAA。解析成功只代表预检时获得地址。公网连通、证书、外部转发和客户端体验仍需在部署后验证。

## 三、第一次发布与验收

**先准备已设好管理员的数据库。** 可以在私有环境先初始化并审核要收录的游戏。要带入现有内容，选定唯一的源库，在暂停写入后用 `npm run backup` 或容器内的 `node scripts/backup.mjs create` 导出一致性副本。确认允许迁移其中的玩家、反馈、会话和历史成绩。通过受控渠道传输并校验文件，勿直接复制运行中的数据库主文件。

下面的导入只用于新项目或已批准的恢复，替换 `SNAPSHOT` 和源路径。先用 `docker volume ls` 和 `compose_youzuoji ps -a` 确认项目及目标卷。若已有卷，按升级流程处理。

```sh
SNAPSHOT=arcade-manual-REPLACE.sqlite
sudo install -m 0600 -o 1000 -g 1000 "/private/import/$SNAPSHOT" "/srv/youzuoji/backups/$SNAPSHOT"
compose_youzuoji run --rm --no-deps -T app node scripts/backup.mjs list
compose_youzuoji run --rm --no-deps -T app node scripts/backup.mjs restore "$SNAPSHOT"
compose_youzuoji up -d --no-build --wait --wait-timeout 120 app
compose_youzuoji exec -T app node scripts/healthcheck.mjs --internal
```

确认管理员已初始化后，在准备好对外提供服务时再启动代理和监测。公网证书申请要求实际域名和可达的验证路径。缺少这些条件时停在内测步骤即可。

```sh
compose_youzuoji up -d --no-build --wait --wait-timeout 120
compose_youzuoji ps
compose_youzuoji exec -T monitor cat /home/node/status.json
compose_youzuoji logs --tail 60 proxy app monitor
```

在获准访问的外部网络，用实际主机名替换下面两个示例。

```sh
SITE=play.example.com
GAMES=games.example.net
curl -I "http://$SITE/"
curl -I "http://$GAMES/healthz"
curl -fsS "https://$SITE/api/health"
curl -fsS "https://$GAMES/healthz"
curl -fsS "https://$SITE/api/catalog"
```

确认 308 重定向、证书链和主机名均正确，两个健康结果分别为 `site` 和 `assets`，`status` 和 `database` 均为 `ok`。目录的 `assetUrl` 应指向资源域名。浏览器中检查以下路径。

- 游客打开首页、热门榜和一款 ZIP 游戏，确认 iframe 使用独立资源地址，能重开、全屏和结算。
- 用测试账号登录并提交成绩，检查榜单、最近玩过、当日挑战、成就和收藏。真实环境的游玩和提交会写入记录。
- 检查后台登录、数据看板、模板下载、预览、人工发布、资料编辑和反馈回复。复查监测状态、备份目录和日志。
- 仅在维护窗口重建容器，核对原数据卷、管理员登录、游戏文件、历史成绩和反馈保持一致。

## 四、运行日志、异常和恢复

```sh
compose_youzuoji logs -f --tail 100 app proxy monitor
compose_youzuoji exec -T monitor cat /home/node/status.json
compose_youzuoji exec -T monitor node -e "const fs=require('node:fs');const f='/home/node/incidents.jsonl';console.log(fs.existsSync(f)?fs.readFileSync(f,'utf8').trim().split('\n').slice(-20).join('\n'):'暂无故障')"
compose_youzuoji exec -T app node scripts/backup.mjs list
```

- 访问日志使用 JSON，按服务和固定路由类别记录请求方法、状态码及毫秒耗时。正常的健康检查和 Next.js 静态资源不逐条输出。应用的这类日志不写原始 URL、查询参数、昵称、IP、凭证或请求正文。分享代理或框架原始错误日志前要另外检查敏感内容。
- 每个容器的 Docker 日志按 5 MB 轮转，最多 3 份。容器替换后，保留的故障记录仍在 `monitor-state` 卷。事件文件约 1 MB 时轮转为 `incidents.jsonl.1`，只留上一份。SQLite 备份不包含代理证书或监测卷。
- 监测容器经 Caddy 内网监听器检查主站和资源服务的健康响应与数据库状态。每条链路单独计数，连续失败达到阈值时记 `outage`，之后首次正常记 `recovery`。默认只写日志和事件文件。配置 HTTPS 回调后会额外 POST 相同事件，字段包括 `at`、`event`、`service`、`result`、`since`，时间为 UTC。发送失败记 `webhook_failed`，不重试。接收方需支持此 JSON 格式。不要公开配置文件或带密钥的完整 Compose 输出。
- 后台看板显示正常、复查中、异常或监测数据缺失。容器健康表示探针仍有心跳，业务状态以 `services.site` 和 `services.assets` 为准。先查 `ps`、快照和近期日志，再查内部健康、磁盘、数据卷和代理。整机停电、外部 DNS、网络和证书故障不能靠同机探针完整发现。正式运行时从另一台主机检查两个公开 HTTPS 地址。
- 每天北京时间 03:00 自动备份并保留最近 7 个自然日。手动备份和恢复前快照另存。定期把选定副本加密保存在其他主机或受控存储中，检查可恢复性和剩余空间。详见[备份与恢复](operations.md#数据备份与恢复)。

## 五、使用已有游戏数据演练升级

在已安装根目录依赖、Chromium 或 Chrome 的测试机上执行。需保留升级前的应用镜像和升级前的独立备份。脚本支持首批 8 款升级至 20 款，以及已包含整套 20 款游戏的版本升级。以下使用[排行榜与举报管理](moderation.md)版本的演练参数。其他环境需替换文件名和镜像名。

```powershell
npm run test:beta
npm run test:upgrade -- .aigames/backups/arcade-manual-2026-12-15T01-10-38.234Z-20e84df9.sqlite youzuoji-before-moderation-1215:local youzuoji-moderation-app
```

`test:beta` 以全新卷测试初始化和后台管理。`test:upgrade` 在随机命名的 Compose 项目中使用临时回环端口、独立数据卷和备份副本，关掉外部通知，使用 2 秒间隔、连续 2 次失败作为演练阈值。只在该临时项目里停服务。它会完成以下检查。

1. 旧镜像恢复备份，检查双地址和原公开目录。故意停应用，验证主站和资源两条故障记录。
2. 切到新镜像。旧库没有灯花长街时离线安装 12 款固定包，已有整套游戏时跳过安装。确认两条恢复事件、原有游戏的元数据和版本。用 375 像素宽度的浏览器逐款验证独立资源就绪，实玩灯花长街，注册、上榜、收藏、点赞、发表短评、反馈并核对访问日志。
3. 强制替换应用容器，在同一卷核对数据和登录态，检查成就和总榜消息、全部已读、游戏库推荐、首页换组。随后恢复旧应用及其配套数据库，逐表双向比较原记录，并检查 SQLite 完整性及外键。结束时删除该次测试的临时项目和副本。

生产切换请按下一节操作。隔离脚本依赖灯花长街的固定测试路线及本项目的游戏集合，其他目录应先适配测试。

## 六、实际升级与回滚

先确认存储空间、备份位置和维护窗口。保留上一版的项目文件、环境文件和正在运行的应用镜像。Compose 会直接挂载 Caddyfile 和监测脚本，这两项也要保留版本。示例用每次发布都不同的标记 `RELEASE`，请记录最终值。

```sh
RELEASE=$(date -u +%Y%m%d-%H%M%S)
docker image tag "$(compose_youzuoji images -q app)" "youzuoji-app:before-$RELEASE"
compose_youzuoji exec -T app node scripts/backup.mjs create
```

在维护窗口限制入口，切换代码并构建新镜像。停掉应用再生成切换点的最后一份快照，记下备份文件名。此处 `run` 启动一次性容器，不开放应用端口。

```sh
npm run deploy:check
compose_youzuoji config --quiet
compose_youzuoji build app
compose_youzuoji stop app
compose_youzuoji run --rm --no-deps -T app node scripts/backup.mjs create
```

本次如从 8 款升级且已确认整批收录，可执行一次 `compose_youzuoji run --rm --no-deps -T app node scripts/install-collection.mjs`。已有 20 款的库可跳过。新的外部游戏仍走手工上传、试玩和发布。

```sh
compose_youzuoji up -d --force-recreate --no-build --wait --wait-timeout 120
compose_youzuoji ps
compose_youzuoji exec -T app node scripts/healthcheck.mjs --internal
```

按第三节重新验证，确认监测恢复后再开放写入。若失败，先冻结写入并保存当前故障现场。**回滚会丢失切换点之后的写入**。如已经接收真实成绩或反馈，先确认增量数据的保留和补录方案。

下面以 Compose 项目 `youzuoji-prod` 的默认本地应用镜像名 `youzuoji-prod-app:latest` 为例。先检查实际镜像名，确保旧标签和 `SNAPSHOT` 来自同一次切换。保持原项目名、卷名和备份目录。不要用 `down -v` 或卷清理命令处理运行环境。

```sh
compose_youzuoji stop app
compose_youzuoji run --rm --no-deps -T app node scripts/backup.mjs create
```

恢复上一版代码及对应的部署配置后，用原有镜像标签和升级前最后一份快照执行回滚。将示例变量替换为已记录的值。

```sh
RELEASE=REPLACE
SNAPSHOT=arcade-manual-REPLACE.sqlite
docker image inspect "youzuoji-app:before-$RELEASE" --format '{{.Id}}'
docker image tag "youzuoji-app:before-$RELEASE" youzuoji-prod-app:latest
compose_youzuoji run --rm --no-deps -T app node scripts/backup.mjs list
compose_youzuoji run --rm --no-deps -T app node scripts/backup.mjs restore "$SNAPSHOT"
compose_youzuoji up -d --force-recreate --no-build --wait --wait-timeout 120
```

若恢复命令失败，保持停机，检查快照、空间和容器日志。恢复成功后，分别核对两条健康路径、游戏数量与版本、原玩家登录、榜单、反馈以及备份任务。回滚到还没有 monitor 服务的旧配置时，先用新版配置停止该监测容器，保留监测卷和故障记录。
