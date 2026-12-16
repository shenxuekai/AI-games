# 游作集邮箱验证

游客可以直接玩。新玩家在任意注册入口验证邮箱，成功后自动登录。登录名仍为昵称。游戏里注册后可继续提交这一局的成绩。

老账号无需重新注册。登录后，在[账号设置](http://localhost:4323/account)通过当前口令和六位验证码补绑。每个玩家最多绑定一个邮箱，每个邮箱只能绑定一个玩家。当前版本不支持自助换绑。邮箱不会出现在公开主页、榜单或游戏包中。

[找回口令](http://localhost:4323/recover)默认使用已验证邮箱，也可切换到昵称加一次性恢复码。重置成功会使所有登录会话、当前找回验证码和旧恢复码失效。请使用昵称和新口令重新登录，并按需生成备用恢复码。玩家邮箱验证不改变管理员的登录方式。

## 服务端配置

本机使用根目录 `.env`，内测和正式环境分别使用 `.env.beta` 和 `.env.production`。对应的 `.example` 模板默认关闭邮件，便于离线运行。启用时设置下表各项。SMTP 密钥文件单独保存，设置为仅服务账户可读，确保没有打包进镜像或进入版本库。

| 字段 | SMTP 配置示例 |
| --- | --- |
| `MAIL_ENABLED` | `true` |
| `MAIL_REGISTRATION_VERIFICATION_REQUIRED` | `true`。启用邮件时留空也要求注册验证。显式设为 `false` 时保留补绑和找回，注册可不验证。 |
| `MAIL_PROVIDER` | `smtp` |
| `MAIL_FROM_NAME`、`MAIL_FROM_ADDRESS` | `游作集`、`noreply@example.com`。启用邮件前请换成发信服务已验证的地址。 |
| `MAIL_SMTP_HOST`、`MAIL_SMTP_PORT` | `smtp.resend.com`、`587` |
| `MAIL_SMTP_USERNAME`、`MAIL_SMTP_SECURITY` | `resend`、`starttls`，开启证书校验 |
| `MAIL_SMTP_CONFIG_FILE` | 现有服务端 env 文件的绝对路径，Windows 推荐使用正斜杠 |
| `MAIL_CODE_MINUTES`、`MAIL_DAILY_LIMIT`、`MAIL_TIMEOUT_SECONDS` | `10`、`100`、`10` |

密钥文件须包含 `MAIL_SMTP_PASSWORD`。启动器只取密码，如果文件声明了主机还会核对主机。文件中的其他业务配置和品牌不会覆盖本站。独立的 Node 服务也支持通过服务端密钥管理工具直接注入 `MAIL_SMTP_PASSWORD`，其优先级高于文件。Compose 以只读 secret 将文件挂到 app 的 `/run/secrets/smtp_config`，保证容器用户可读。不要将密钥写在 Compose 环境、浏览器环境或项目示例中。不要将发信密钥提供给上传的游戏。

## 升级与验证

1. 在原服务运行时执行 `npm run backup`。Compose 环境在原项目下执行 `docker compose --env-file .env.beta exec -T app node scripts/backup.mjs create`。已指定项目名的环境，所有 Compose 操作都应带上原来的 `-p 项目名`。
2. 填写对应配置。本机停止旧服务后执行 `npm ci`、`npm --prefix youcuo-web ci`、`npm run build`、`npm start`。开发环境可用 `npm run dev`。Compose 在原项目下执行 `docker compose --env-file .env.beta up -d --build --wait`，保留原数据卷。更换 SMTP 配置后重启启动器或重建 app 容器。
3. 首次启动按需新增 SQLite 表 `player_emails` 和 `email_challenges`，已有玩家、成绩和游戏不需要手工迁移。原数据目录旁生成的 `.mail-key` 用于派生验证码摘要和队列加密密钥，同一数据库的所有进程需共享同一数据目录。密钥与 SQLite 备份分开保管。恢复后邮箱绑定仍在，备份副本不含挑战记录，需重新申请验证码。
4. 查看 `/api/play/email-options`，应返回 `enabled=true` 和 `registration_verification_required=true`。启动器负责后台投递，单独运行 Next.js 不会启动邮件任务。
5. 执行 `npm run test:email`。测试使用独立 SQLite 和本地 SMTP 收件器，覆盖验证注册、游戏上榜、邮箱找回、旧账号补绑、并发提交、过期与重发。确认本地测试通过后，只向授权测试邮箱试发。服务商接受不等于最终投递。收件人应在发起申请的页面输入该次验证码，刷新、切换方式或改邮箱后请重新申请。

## 请求与限额

使用主站的 `/api/play/` 接口，响应字段位于 JSON 顶层。POST 需携带同源 Origin 和 JSON 请求体。

| 接口 | 字段与行为 |
| --- | --- |
| GET `email-options` | 邮件开关、注册是否必需、有效期和冷却秒数 |
| POST `email-code` | `email`、`purpose`。注册为 `registration`，找回为 `recovery`，已登录补绑为 `binding`。202 返回 `status`、`challenge_id`、`expires_in`、`resend_after` |
| POST `register` | `nickname`、`password` 加邮箱验证字段。成功时设置登录 Cookie |
| POST `recover` | 新 `password` 加邮箱验证字段。备用方式为 `nickname`、`code`、新 `password` |
| POST `account` | `action=bind`、`nickname`、当前口令 `current` 加邮箱验证字段，需要登录 |

邮箱验证字段为 `email`、`email_challenge_id` 和 `email_code`。验证码为六位数字字符串，保留前导零。验证码只适用于相同邮箱、用途和对应挑战，错误 5 次后失效。同一用途重发后旧码立即作废，成功只能使用一次。邮箱按去除首尾空白和转小写后匹配。

同一数据库内各用途共享限额。每邮箱 60 秒内一次，每邮箱每小时最多 5 次，每 IP 每小时 30 次，全站按北京时间自然日计数。超限返回 429 和 `Retry-After`。申请找回时无论账号是否存在，均返回相同格式的受理结果。已占用邮箱的注册申请也会受理但不投递，避免暴露绑定状态。

队列临时错误最多尝试 3 次，永久错误直接停止。仅用汇总数据检查投递情况，避免导出账号、验证码或密钥。记录一般在 48 小时后清理。

```sql
SELECT delivery, error_type, count(*) AS total
FROM email_challenges
GROUP BY delivery, error_type;
```

`sent` 表示 SMTP 已接受，`skipped` 表示无需投递，`failed` 表示投递失败。排查时检查服务端文件权限、出站端口、TLS 证书、服务商认证和可用额度。若服务商已接受，收件人仍需检查垃圾邮件文件夹。

## 2026-12-15 本机验收

Windows 工作区，游作集 0.1.0，Node.js 23.10.0、Next.js 16.5.1、Nodemailer 10.6.7 和 SQLite。部署前已分别备份本机和 Docker 数据库。

| 范围 | 结果 |
| --- | --- |
| 构建和基础功能 | 类型检查、生产构建、42 项单元测试、游戏发布和账号回归通过。局域网自检通过 20 个游戏入口。 |
| 邮件与浏览器 | `npm run test:email` 通过，包含 6 项单元测试和 1 项端到端测试。浏览器使用环回 SMTP 收件器完成注册并上榜、邮箱重置口令、旧账号补绑、地址修改和重启验证。 |
| 实际 SMTP | 使用服务端密钥通过 STARTTLS 认证。服务商接受一封注册验证码，投递尝试 1 次，已清空待发载荷。未读取真实邮箱，未使用该邮件注册。 |
| Docker 内测 | Compose 配置解析通过。Docker 虚拟磁盘报告 I/O 错误，未完成新版镜像构建及容器运行验收。 |
