# 游作集 Next.js 迁移与运行结构

## 运行结构

| 入口 | 实现 |
| --- | --- |
| 首页、游戏库、分类、搜索、试玩页和 `/api/catalog` | Next.js 按请求读取 SQLite 中已发布的游戏版本。 |
| `/admin` 与 `/admin/actions/*` | Next.js 读取管理员会话。提交表单时核对浏览器来源，复用 HTML 和 ZIP 校验、草稿预览、版本发布和恢复事务。 |
| `/api/play/*` | Next.js 处理玩家注册、登录、退出、对局凭证和成绩提交，沿用各游戏的成绩复算规则。 |
| 独立游戏资源服务 | Node.js 从同一份 SQLite 读取入口 HTML 和包内文件。按发布状态或草稿凭证提供文件，通过 CSP 授权主站嵌入。 |

## 本地运行与数据延续

- 根目录的启动命令运行 `http://localhost:4323` 上的 Next.js 主站和 `http://127.0.0.1:4322` 上的游戏资源服务。
- 两个进程使用同一数据目录，默认 `.aigames/arcade.sqlite`。已有游戏版本、账号、会话和成绩可继续读取。用相同的主站地址可继续读取浏览器里的收藏和本机最佳。
- 两个进程共用 SQLite 模块。Next.js 复用项目根目录的浏览器播放器，处理 `ready`、`started` 和 `finished` 消息时校验 iframe 与消息结构。
- 页面与滚动时间线由 GSAP 管理，卡片及按钮反馈由 Motion 管理，基础色彩与节奏由 CSS 变量管理。聚光交互参考 [React Bits Spotlight Card](https://reactbits.dev/components/spotlight-card)。
- 《潮汐信标》主图由内置 ImageGen 生成，交付文件为 `youcuo-web/public/art/tide-aurora.webp`。

主图生成提示词

> Wide cinematic game-portal key art for 潮汐信标: a narrow luminous lighthouse on a jagged island in still navy water, viewed from low offshore at night, with restrained cyan and violet aurora across a starry indigo sky, atmospheric coastal mist and a subtle white beacon reflected in the water. The lighthouse is on the right third; the left half is mostly dark open sky and water so website copy remains legible. Premium atmospheric 3D concept art, coherent teal highlights, layered silhouettes, no characters, text, symbols, borders, or UI. Widescreen 16:9.

## 页面验收

- 使用现有 SQLite 的副本验证六款游戏、历史榜单和旧登录会话。旧版创建的管理员和玩家可重新登录，HTML 和 ZIP 可预览发布，历史版本可恢复。
- 浏览器完成一局游客游戏后注册并提交成绩，周榜和总榜均显示该成绩。切换本地站点后，对照 SQLite 备份核验现有版本、账号、会话和历史成绩。
- Chromium 验证过精选切换、收藏、搜索、分类、浏览器前进和后退、游戏结算及刷新后保留本机纪录。
- 原始服务端响应包含游戏标题、Canonical、Open Graph 和游戏 JSON-LD，站点地图及 robots.txt 使用当前前端来源。桌面和窄屏均通过浏览器检查，减少动态效果模式可用。

## 浅色主题美术

两张浅色场景由内置 ImageGen 基于已有场景生成。WebP 路径为 `youcuo-web/public/art/tide-daybreak.webp` 和 `youcuo-web/public/art/courier-daylight.webp`。

《潮汐信标》生成提示词

> Re-light this existing Tide Beacon game key art as a luminous dawn scene for a light-mode indie arcade. Preserve the original composition: the lighthouse and rugged island are on the right third, calm water and quiet negative space fill the left half. Switch the dark night to bright pearlescent morning with powder-blue sky, translucent mint and lilac aurora ribbons, softly lit rocks and luminous water. Beautiful natural tonal detail and clear lighthouse silhouette, airy saturated pastel highlights, soft haze. Keep the left half low-detail and very light for dark navy website typography. Widescreen 16:9 game key art only, no text, logos, or UI.

《弯道快递》生成提示词

> Reimagine this existing Bend Courier game cover as bright high-resolution game key art for a light-mode indie arcade. Retain the recognizable salmon, cream and lavender city blocks, road vanishing into the city, and little amber delivery van, rendered as a polished stylized 3D miniature with crisp stepped edges and sunny pastel materials. Use a gently bending boulevard and position the amber van in the lower right third. Peach daylight, pale periwinkle shadows, warm sun glints, and calm light negative space across the left half for dark navy website typography. Editorial widescreen 16:9 composition, game key art only, no lettering, logos or UI.

## 正式切换条件

确认主站和游戏域名、HTTPS 终止位置和反向代理映射。切换前从 SQLite 备份恢复一次，检查已发布版本、历史成绩、后台会话、规范链接和站点地图。
