# AI 社交媒体矩阵运营系统

NestJS + MySQL + Vue 3 的社交媒体矩阵运营中台：覆盖 **AI 创作 → 审核卡口 → 多账号发布 → 数据回填 → 获客互动 → 合规风控** 的完整链路，
平台侧通过真实开放接口接入（发布器 / OAuth 授权 / 数据回填共用同一份应用配置），并提供通知中心、审计与数据库迁移能力。

## 目录结构

```
.
├── server/              NestJS 后端（TypeORM + MySQL）
│   └── src/
│       ├── ai/          模型服务商与模型：登记、加密、连通性探测、文本调用
│       ├── prompt/      Prompt 模板：场景化模板、变量、版本快照与回滚、试跑
│       ├── mcp/         MCP 服务：stdio / HTTP 注册、连接、工具同步与调用
│       ├── notifications/ 通知中心：告警落库、未读计数、已读管理、WebSocket 推送
│       ├── metrics/     数据回填：平台数据接口同步、指标快照与汇总
│       ├── database/    TypeORM DataSource、迁移脚本与执行入口
│       └── common/      加密（AES-256-GCM）、平台应用配置、统一响应、异常过滤、分页
└── web/                 Vue 3 前端（Vite + Pinia）
    └── src/
        ├── components/  DeepSeek UI 组件库（零第三方 UI 依赖，别名 @ds）
        ├── layouts/     全站外壳：侧边导航 + 顶栏 + 面包屑 + 标签页
        ├── router/      路由表（导航 / 面包屑 / 标签页 / 搜索 / 权限的唯一真值）
        ├── stores/      auth（角色与团队）、tabs（页面标签页）
        ├── api/         接口层（内置 Mock，可一键切真实后端）
        └── views/       业务页面
```

## 启动

```bash
npm install                 # 根 workspaces 一次装完前后端

npm run dev:server          # 后端 3000（需先建库 ai_social_matrix，见 server/.env.example）
npm run dev:web             # 前端 5173，默认走内置 Mock
```

前端默认使用 `src/api/mock.ts` 的内置数据，不连后端也能完整演示（演示模式自动登录，可在顶栏用户菜单或「系统设置 / 角色权限」切换角色验证菜单过滤与 403）。
切换真实后端：新建 `web/.env.local` 写入 `VITE_USE_MOCK=false`，此时必须登录。

后端鉴权默认关闭（`AUTH_ENABLED=false`，便于联调）；置为 `true` 后全局 JWT 守卫生效，仅 `@Public()` 接口（登录、健康检查）可匿名访问。

任务队列默认用**进程内内存队列**（`REDIS_ENABLED=false`），无需 Redis 即可跑通「创建 → 排队 → 执行 → 重试」；
生产环境置 `REDIS_ENABLED=true` 切到 BullMQ，并单独启动 Worker：

```bash
npm -w server run start:worker     # 需先 npm -w server run build
```

Worker 与 API 进程分离，可水平扩容；收到 SIGTERM / SIGINT 时先停止取新任务、等执行中任务结束再退出。
首次启动会自动播种 5 个角色、默认团队与管理员账号（见 `server/.env.example` 的 `DEFAULT_ADMIN_*`）。

平台开放平台应用（appId / appSecret / 回调地址 / 发布接口 / 数据接口）在「系统设置 → 平台配置 → 配置应用」里填，
也可用 `PLATFORM_<CODE>_APP_ID` 等环境变量提供；两处都读，页面配置优先。

## 导航与信息架构

- **侧边导航**：由路由表递归生成（`layouts/BasicLayout.vue` 的 `toNav`），支持二级菜单、图标、折叠（Ctrl/⌘ + B）、窄屏抽屉。
- **顶栏**：面包屑 + 团队切换 + 全局菜单搜索（Ctrl/⌘ + K）+ 任务中心 + 通知 + 用户菜单（含角色切换）。
- **通知中心**：顶栏信封打开即为通知抽屉，支持「全部 / 未读 / 已读」切换、级别与分类筛选、单条已读、全部已读、清空已读、点击跳转处理页；
  角标只统计未读数，数据来自后端落库的通知（刷新 / 换端不丢），WebSocket 收到 `notify` 事件后防抖重拉，保持与后端一致。
- **工作台**：首屏 4 张指标卡（待发布 / 待审核 / 失败 / 线索）+ 待处理告警 + 链路健康 + 最近发布任务，
  数据全部来自运维总览、内容审核统计与发布任务接口，不展示占位数字。
- **标签页**：打开过的页面保留在顶部，支持关闭 / 关闭其他 / 关闭右侧（右键），状态存 sessionStorage。
- **RBAC**：权限表在 `src/router/permissions.ts`，菜单过滤与路由守卫共用，未授权页面跳 `/403`。

一级导航与路由：

| 导航组 | 子页面 | 权限码前缀 |
| --- | --- | --- |
| 工作台 | `/dashboard` | `dashboard` |
| 生产协作台 | `/ops` | `ops` |
| AI 创作台 | `/create/content`、`/create/image`、`/create/video`、`/create/audio`、`/create/review`、`/create/templates`、`/create/variants` | `create` |
| AI 能力 | `/ai/providers`、`/ai/models`、`/ai/prompts`、`/ai/mcp` | `ai` |
| 素材中心 | `/assets/all`、`/assets/generated`、`/assets/adapt`、`/assets/trash` | `assets` |
| 矩阵账号 | `/accounts/list`、`/accounts/health`、`/accounts/env`、`/accounts/credentials` | `accounts` |
| 排期与发布 | `/publish/calendar`、`/publish/tasks`、`/publish/retry`、`/publish/ratelimit` | `publish` |
| 智能获客 | `/engagement/comments`、`/engagement/inbox`、`/engagement/leads`、`/engagement/contacts`、`/engagement/rules`、`/engagement/forms`、`/engagement/acquisition`、`/engagement/experiments` | `engagement` |
| 数据复盘 | `/analytics/content`、`/analytics/publish`、`/analytics/funnel`、`/analytics/attribution`、`/analytics/variants` | `analytics` |
| 合规中心 | `/compliance/rules`、`/compliance/words`、`/compliance/audit`、`/compliance/ai-label` | `compliance` |
| 系统设置 | `/settings/team`、`/settings/roles`、`/settings/platforms`、`/settings/system` | `settings` |

角色可见范围：超级管理员（全部）、运营、审核员、客服/获客、只读观察者，见 `permissions.ts`。

## 业务闭环

创作 → 审核 → 发布 → 复盘四个环节已打通，不是孤立页面：

1. **创作**：`/create/content` 提供三种入口——
   - **主题一键成稿**：只填主题（可选平台 / 语气 / 篇幅 / 关键词），一次产出正文 + 3 个候选标题 + 标签 + 推荐配图，落库为草稿；
   - **Prompt 模板生成**：模板 + 文本模型生成初稿（AI 原稿 `aiRawVersion` 永久保留）；
   - **空白草稿**：人工原创。

   编辑抽屉内可继续「AI 改稿」（润色 / 扩写 / 缩写 / 自定义指令，一次给 3 个候选标题）与「智能配图」
   （按标题 / 标签匹配素材库，返回命中理由，点选即挂载到内容的 `assetIds`）；改写结果默认不落库，需用户确认应用；
2. **审核**：草稿点「提交审核」进入 `/create/review` 队列（`action=submit`，先做违禁词前置拦截）；
   审核员对照 AI 原稿与人工稿，修改率低于阈值（默认 60%）不允许通过，通过后状态才变成「已通过」；
3. **发布**：已通过的内容在列表点「发布」，勾选一个或多个账号批量分发（`POST /api/publish/from-content`）。
   服务端逐账号校验审核状态、账号可用性、合规卡口与重复排期，单个账号失败只跳过并把原因回传给抽屉展示，不影响其余账号；
4. **复盘**：工作台与 `/analytics/*` 读取真实聚合（任务、评论、线索、账号健康），不展示假数据。

## 内容生产协作台

系统此前覆盖「内容 / 发布任务 / 定时任务」，缺的是「谁在什么时候做什么」。`/ops` 补上这一层产品能力：

- 四列看板（待办 → 进行中 → 待验收 → 已完成）+ 优先级、负责人、截止时间、逾期高亮、7 天内到期统计与批量验收；
- 任务软关联内容 / 选题 / AI 拆解目标（`sourceType + sourceId + sourceTitle`），来源删除也不丢上下文；
  创作台内容行「建任务」带着 `contentId` 跳转预填，工作台新增「生产协作待办」并按角色收敛请求；
- 「AI 拆解目标」把一句运营目标拆成 1~8 条可执行工单（选题 / 创作 / 审核 / 发布 / 复盘），
  单条无效不影响其余；模型不可用或输出不合法直接报错，**不生成占位任务**；
- 新建 / 编辑 / 流转 / 删除 / 批量验收全部写审计日志，按团队隔离（父团队可见子孙团队）；
  数据表 `ops_tasks` 由幂等迁移 `1750000001200-OpsTasks.ts` 建立，与 `publish_tasks` 完全独立。

## 线索跟进闭环（公海 / 分配 / 跟进 / 提醒）

智能获客此前只到「线索落库 + AI 评分」，缺的是「线索进来之后谁跟、跟到哪、什么时候再跟」。`/engagement/leads` 补齐这一层：

- **公海池**：新线索默认进公海（`poolStatus=pool`），可按「公海待认领」筛选，一键认领（写入负责人）或释放回公海，归属变更自动落时间线；
- **归属与分配**：勾选多行批量分配指定负责人；「自动分配」从公海按 ID 升序取 N 条，按「轮询 / 高意向优先」分给成员，逐条记录分配轨迹；
- **跟进时间线**：每次跟进（备注 / 电话 / 微信 / 私信）落 `lead_activities`，可同时推进状态、设置下次跟进时间；状态与分配变更也自动写时间线；
- **跟进提醒**：`leads.nextFollowUpAt` 到期未完成（非已转化 / 已流失、未停止触达）的记录，由 `lead-follow-up-reminder` 定时任务（每 6 小时）按「团队 + 负责人」聚合推送通知，按天去重，避免告警风暴；
- **看板统计**：线索总数 / 公海待认领 / 跟进逾期 / 今日新增 / 转化率实时聚合；
- 数据表 `lead_activities` 与 `leads.poolStatus / lastContactAt / nextFollowUpAt` 由迁移 `1750000001700-LeadFollowUp` 建立。

## 客户主数据 / 客户 360

线索是「触点」，同一客户会在不同平台 / 不同内容下反复留下线索。`/engagement/contacts` 把触点归并成可复用的客户档案：

- **自动归并**：创建线索时按「团队 + 姓名」查找 `contacts`，命中则挂到同一客户，未命中则新建；线索表新增 `contactId` 建立关联；
- **客户 360**：客户档案聚合名下线索、跨线索跟进时间线、平台覆盖、线索数 / 转化数 / 最高 AI 意向分 / 最近联系时间；
- **客户合并**：勾选多个客户，把被合并客户名下的线索统一挂到主客户并删除重复档案，避免同一客户被反复触达；
- **档案维护**：支持维护姓名 / 手机 / 邮箱 / 备注；
- 数据表 `contacts` 与 `leads.contactId` 由迁移 `1750000001800-Contacts` 建立，并按「团队 + 姓名」从既有线索回填客户。

## 获客渠道成本与 ROI

线索已通过 UTM / 来源平台完成归因，但「花了多少钱」此前没有承载。`/engagement/acquisition` 新增渠道 ROI 面板：

- **成本录入**：按渠道 + 活动记录投放金额与投放窗口（`channel_costs`）；
- **ROI 对齐**：线索按 `COALESCE(utmSource, sourcePlatform)` 归因，窗口内与渠道成本对齐，输出单线索成本（CPL）、单转化成本与转化率；
- **看板**：总投入 / 线索 / 已转化 / 整体 CPL / 整体转化成本汇总，支持近 7 / 30 / 90 天切换与按渠道删除成本；
- 数据表 `channel_costs` 由迁移 `1750000001900-ChannelCosts` 建立。

## AI 用量预算与超额熔断

AI 成本核算此前只有「日 token 配额软告警」，无法避免月度成本失控。本轮补齐：

- **月度成本预算**：按团队配置 `monthlyCost`（元），支持环境变量 `AI_MONTHLY_COST_BUDGET` 兜底；
- **超额熔断**：`hardStop=true` 时，`AiService` 在调用模型前校验本月成本，超预算直接返回 403，避免「先花钱再告警」；
- **告警**：月度成本达到预算后按团队每月推送一条站内通知（`dedupeKey` 去重）；
- **看板**：`/ai/usage` 展示本月预算 / 已用 / 剩余与进度条，并提供「预算设置」抽屉；
- 预算状态接口 `GET /api/ai/usage/budget`，配置接口 `GET/PUT /api/settings/ai-quota`。

## 话术 A/B 效果回流

同一意图维护多个话术变体后，此前无法知道哪个变体更有效。本轮补齐：

- 回复评论时记录所用规则与变体下标（`engagement_comments.replyRuleId / replyVariantIndex`）；
- `GET /api/engagement/rules/stats?days=30` 按变体聚合发送量、转化量（线索 `sourceCommentId` 命中且 `qualified`）与转化率，并标出最优变体；
- `/engagement/rules` 行操作新增「效果」抽屉，支持近 7 / 30 / 90 天切换；
- 迁移 `1750000002100-ReplyVariantTracking` 负责加列。

## 线索 CSV 导入 / 导出

从外部 CRM 迁入或备份线索：

- **导出**：`GET /api/engagement/leads/export` 按团队导出 CSV（含联系人、手机、邮箱、来源、UTM、状态、负责人等）；
- **导入**：`POST /api/engagement/leads/import` 接收前端解析后的行，按「团队 + 手机 / 邮箱」去重，逐行走 `createLead`（自动归并客户 + 写跟进时间线），单行失败只记原因不中断，单次上限 1000 条；
- 前端 `/engagement/leads` 工具栏新增「导入 CSV」「导出 CSV」。

## 留资联系方式落库

公开留资表单此前提交的 `phone / email` 被静默丢弃。现已在 `leads` 增加联系方式字段，
`POST /api/engagement/forms/:formKey/submit` 与线索新建 / 编辑都会落库，并回填到客户档案（仅在档案为空时补值），
迁移 `1750000002000-LeadContactPii` 负责加列。

## 多平台差异化版本

一条内容原样群发到矩阵账号容易被判重复内容；`/create/variants` 把「一稿多平台」做成闭环：

1. 选源内容 + 目标平台，服务端按平台规则（文风 / 标题上限 / 正文字数 / 标签数）逐个调用已登记文本模型，
   输出差异化的 `title / body / tags`；单个平台模型失败或命中禁用词只记入 `failures`，不影响其余平台；
2. 版本落在 `contents.platformVariants`（JSON），**不改动已审核原文**，`aiRaw` 永久保留 AI 原稿；
   人工修订后标记 `humanEdited`，重新生成默认不覆盖（需显式 `overwrite=true`）；
   生成与保存都过同一份敏感词卡口，命中 `block` 的版本不落库，全程写审计日志；
3. 发布抽屉在有可用版本时默认开启「按平台版本发布」：`POST /api/publish/from-content` 带
   `usePlatformVariants=true`，按账号 `platform` 选版本并把话题拼进正文（微博用 `#话题#`）；
   没有版本的账号回退原稿，响应 `variantSelections` 逐账号说明原因。关闭开关即退回原样分发；
4. 替换后的标题 / 正文仍会走发布链路的敏感词与媒体合规卡口，不提供绕过开关。
5. **效果复盘**：分发时给 `publish_tasks.variantPlatform` 落归因标记（迁移 `1750000001100-VariantAttribution.ts` 幂等补列），
   `/analytics/variants` 按平台对比「版本 vs 原稿」的任务量、覆盖率、发布成功率与回填互动率，
   给出「补齐版本 / 复查标题」等下一步建议。没有 `publish_metrics` 快照时互动率与提升幅度返回 `null`，不用 0 冒充效果。

## 数字人 / 批量混剪创作

`/create/video` 除文生视频外，补齐了两类已有后端能力的创作入口：

- 任务类型 `avatar` 可选数字人形象图、配音素材或口播文案（TTS）、推镜开关；
  `mixcut` 可多选视频片段、设置每段截取秒数、硬切 / 交叉淡化、BGM 与成片上限时长；
  参数按 `runRenderTask` 约定写入 `params`，素材 ID 同时写入 `assetKeys` 便于回溯；
- 页面先拉 `GET /api/contents/render/capabilities` 展示 ffmpeg / TTS 可用性；
  「即时混剪预览」走 `POST /api/contents/render/mixcut` 同步出片并登记素材，大批量仍走异步队列；
- 能力不可用（未装 ffmpeg / 未配 TTS）时任务落 `failed` 并带原因，即时混剪明确降级，**不产出占位文件**。

## 平台接入与账号授权

发布器全部走真实开放平台 HTTP，不再「演示成功」：

- 统一基类 `server/src/publish/publishers/base-publisher.ts`：凭证解析（OAuth JSON / 裸 token / Cookie）、超时、状态码映射（401→`AUTH_MISSING`、429→`RATE_LIMITED`）、平台错误文案提取、内容 ID 与指标字段容错解析；
- 未配置 `publishUrl` / `appId` 时返回 `APP_NOT_CONFIGURED` 并转人工，**不会伪造 platformPostId**；
- 6 个内置平台各自覆盖请求体差异（抖音 video_id / B站 desc / 快手 caption / 微信 content / 微博 status），自定义平台走 `GenericPublisher`；
- 配置来源：`PlatformAppService`（页面配置 > 环境变量 > 内置默认端点），发布 / 授权 / 回填三处共用。

OAuth 授权（账号列表「授权」按钮）：

1. `POST /api/accounts/:id/oauth/start`：校验应用配置 → 生成一次性 state（10 分钟）+ PKCE → 返回授权地址；
2. 平台回跳 `GET /api/accounts/oauth/callback?code&state`（`@Public`，不挂 JWT）：校验 state 防重放 → 换取 token → AES-256-GCM 加密写入账号 → 恢复 active → 通知 + 审计；
3. 没有公网回调域名时，在同一抽屉粘贴平台返回的 `code` 走 `POST /api/accounts/:id/oauth/exchange`，两条路径共用同一套换取与落库逻辑；
4. 令牌续期：定时任务 `oauth-token-refresh`（每 30 分钟）把「OAuth 授权且登录态剩余不足 2 小时」的账号用 `refresh_token` 自动续期，
   也可用 `POST /api/accounts/oauth/refresh`（管理员）手动触发同一路径。平台不返回新的 `refresh_token` 时保留旧值；
   刷新失败只写 `lastError` + 通知，不直接把账号置为过期。刷新端点可用 `refreshUrl` 单独配置（留空回退 `tokenUrl`），抖音 / 微信已内置默认端点。

## 数据回填

`POST /api/metrics/sync` 按任务逐条调用发布器 `fetchStats()`（真实数据接口），写入 `publish_metrics` 最新快照：

- 单个任务失败不影响其它任务，返回 `failures[{taskId, platform, reason}]`，前端直接展示原因；
- 定时任务 `metrics-sync` 每 30 分钟自动回填最近 7 天数据（`SCHEDULER_ENABLED=false` 可整体关闭），与手动触发共用同一条链路；
  两轮同步并发时，较早开始的一轮不会覆盖更新的快照（按本轮开始时间判定）；
- 平台未配置数据接口返回 `NOT_SUPPORTED`，旧快照保留，不用随机数填充；
- `GET /api/metrics/summary?days=30` 汇总播放 / 点赞 / 评论 / 分享 / 收藏、互动率与分平台表现；
- 前端「数据复盘 → 数据回填」触发同步并查看任务级明细，超过 24 小时未同步会标记「数据过期」。

## 数据库迁移

```bash
npm -w server run build
npm -w server run migration:run      # 执行未应用的迁移
npm -w server run migration:show     # 查看是否有待执行迁移
npm -w server run migration:revert   # 回滚最后一个迁移
```

- `NODE_ENV=production` 时 `synchronize` 默认关闭，表结构变更必须走迁移；
- 全新库可先 `DB_SYNC=true` 启动一次生成基线表，再执行 `migration:run` 补齐 `oauth_states` / `publish_metrics`；
- 单实例部署可设 `DB_MIGRATIONS_RUN=true` 启动时自动执行迁移（多实例建议部署阶段单独执行）。

## 容器化部署

```bash
docker compose up -d --build          # MySQL + Redis + API + Worker + Nginx(前端)
curl http://localhost:8080/api/health/capabilities
```

镜像分三个目标（同一份 `Dockerfile`）：

| target | 内容 | 说明 |
| --- | --- | --- |
| `api` | NestJS 编译产物 + ffmpeg + sharp | API 与 Worker 共用；Worker 用 `node server/dist/worker` 启动 |
| `web` | Nginx + `web/dist` | 反代 `/api` 与 `/socket.io`，SPA 路由回退 |

媒体处理能力在镜像内已补齐，不再依赖宿主机：

- `ffmpeg` 装进运行镜像（视频转码、首帧封面）；
- `sharp` 是后端 `optionalDependencies`，在 linux 容器内执行 `npm ci` 时自动安装对应架构的 `@img/sharp-*` 预编译包；
- 未装任一依赖时相关接口仍返回 `supported:false` 降级，不会抛错，`GET /api/health/capabilities` 可直接查看当前实例能力。

常用覆盖项：`WEB_PORT`（默认 8080）、`DB_PASS`、`JWT_SECRET`、`APP_PUBLIC_URL`（平台回拉素材的对外地址，必须是公网可访问入口）。

## 后端接口

| 分组 | 方法 | 路径 |
| --- | --- | --- |
| 登录 / 档案 | POST / GET | `/api/auth/login`、`/api/auth/profile` |
| 角色 / 团队 | GET | `/api/auth/roles`、`/api/auth/teams` |
| 用户管理（管理员） | GET/POST/PATCH | `/api/auth/users[/:id]` |
| 审计日志（管理员） | GET | `/api/audit` |
| 素材中心 | GET/POST/PATCH/DELETE | `/api/assets[/:id]`、`/api/assets/upload`（multipart，字段 `file`） |
| 素材版本 / 适配 | POST | `/api/assets/:id/versions`、`/api/assets/:id/rollback`、`/api/assets/:id/adapt` |
| 回收站 | POST / DELETE | `/api/assets/:id/restore`、`/api/assets/:id/purge` |
| 素材原文件 | GET | `/api/assets/:id/raw`（流式） |
| 矩阵账号 | GET/POST/PATCH/DELETE | `/api/accounts[/:id]` |
| 账号健康检查 / 凭证轮换 | POST | `/api/accounts/:id/check`、`/api/accounts/:id/rotate`（轮换仅管理员） |
| 账号 OAuth 授权 | POST | `/api/accounts/:id/oauth/start`、`/api/accounts/:id/oauth/exchange`（管理员） |
| 令牌续期（管理员） | POST | `/api/accounts/oauth/refresh?aheadMinutes=`（定时任务同路径） |
| OAuth 回调（公开） | GET | `/api/accounts/oauth/callback?code=&state=`（重定向回前端账号页） |
| 平台应用配置 | GET / PUT | `/api/platforms/apps`、`/api/platforms/apps/:platform`（appSecret 加密落库，管理员） |
| 数据回填 | POST | `/api/metrics/sync`（按任务 / 天数 / 上限，逐任务返回失败原因） |
| 指标汇总 / 明细 | GET | `/api/metrics/summary`、`/api/metrics`、`/api/metrics/task/:taskId` |
| 健康度看板 | GET | `/api/accounts/health` |
| 发布任务 | GET/POST/PATCH | `/api/publish[/:id]` |
| 任务重试 / 取消 | POST | `/api/publish/:id/retry`、`/api/publish/retry`（批量）、`/api/publish/:id/cancel` |
| 发布统计 / 限流 | GET | `/api/publish/stats`、`/api/publish/rate-limits` |
| 内容一键发布 | POST | `/api/publish/from-content`（一条内容 × 多账号，逐账号返回跳过原因） |
| 内容 / 创作台 | GET/POST/PATCH | `/api/contents[/:id]`、`/api/contents/generate` |
| 主题一键成稿 | POST | `/api/contents/auto-draft`（正文 + 3 个候选标题 + 标签 + 配图建议，落草稿） |
| 对话式改稿 | POST | `/api/contents/:id/revise`（`action` = `polish` / `expand` / `shorten` / `custom`，`apply` 控制是否落库） |
| 智能配图推荐 | POST | `/api/contents/asset-suggestions`（按标签 / 标题匹配素材，返回命中理由） |
| 内容 AI 配图 | POST | `/api/contents/:id/ai-cover`（按标题 / 主题生成封面，下载后写入素材中心并挂到 `assetIds`，落版本快照） |
| 图片生成历史 | GET/DELETE | `/api/ai/images/history[/:id]`（文生图 / 图生图记录，团队隔离，可复用 / 清理） |
| 多平台版本总览 | GET | `/api/contents/:id/variants`（源内容 + 已有版本 + 平台规则） |
| 多平台版本生成 | POST | `/api/contents/:id/variants/generate`（批量 AI 改写，逐平台返回成功 / 跳过 / 失败） |
| 多平台版本修订 | PATCH | `/api/contents/:id/variants/:platform`（保留 AI 原稿，过合规卡口） |
| 多平台版本移除 | DELETE | `/api/contents/:id/variants/:platform`（此后该平台发布回退原稿） |
| 审核（提交 / 通过 / 驳回） | POST | `/api/contents/:id/review`（`action` = `submit` / `approved` / `rejected`） |
| 生成任务（视频 / 文本） | GET/POST | `/api/contents/generations` |
| 生成任务重试 | POST | `/api/contents/generations/:id/retry`（失败 / 中断任务显式重投，队列不会自动重跑终态任务） |
| 渲染能力探针 | GET | `/api/contents/render/capabilities`（ffmpeg / 混剪 / 数字人 / TTS） |
| 即时混剪 | POST | `/api/contents/render/mixcut`（同步出片并登记为素材，能力不足时返回 `supported:false`） |
| 版本效果复盘 | GET | `/api/analytics/variant-performance?days=30`（按平台对比版本与原稿的覆盖率 / 互动率） |
| 协作任务 | GET/POST/PATCH/DELETE | `/api/ops/tasks[/:id]`（分页 / 筛选 / 新建 / 编辑 / 删除） |
| 协作看板统计 | GET | `/api/ops/tasks/stats`（按状态 / 逾期 / 本周到期 / 负责人） |
| 协作批量流转 | POST | `/api/ops/tasks/batch/status`（逐条返回跳过原因） |
| AI 拆解运营目标 | POST | `/api/ops/tasks/ai-breakdown`（1~8 条任务，失败不影响其余） |
| 评论采集 / 分析 / 回复 | POST | `/api/engagement/comments`、`/batch`、`/comments/:id/analyze`、`/reply`、`/escalate` |
| 私信会话 / 消息 | GET/POST/PATCH | `/api/engagement/sessions[/:id]`、`/sessions/:id/messages` |
| 线索列表 / 新建 / 更新 | GET/POST/PATCH | `/api/engagement/leads[/:id]` |
| 会话转线索 | POST | `/api/engagement/leads/from-session/:sessionId` |
| 线索导入 / 导出 | POST / GET | `/api/engagement/leads/import`、`/leads/export`（CSV，按手机/邮箱去重，单次 1000 条） |
| 线索跟进时间线 | GET/POST | `/api/engagement/leads/:id/activities`（备注 / 电话 / 微信 / 私信，可推进状态与下次跟进） |
| 公海认领 / 释放 | POST | `/api/engagement/leads/:id/claim`、`/release` |
| 批量 / 自动分配 | POST | `/api/engagement/leads/bulk-assign`、`/auto-assign`（轮询 / 高意向优先，逐条记录分配轨迹） |
| 线索统计 / 跟进到期 | GET | `/api/engagement/leads/stats`、`/leads/follow-ups?days=` |
| 获客表单 | GET/POST/PATCH/DELETE | `/api/engagement/forms[/:id]`（公开：`/forms/public/:formKey`、`/forms/:formKey/submit`） |
| 发布即获客看板 | GET | `/api/engagement/published` |
| 话术规则 / 漏斗 / 频率 | GET/POST/PATCH | `/api/engagement/rules[/:id]`、`/funnel`、`/frequency/:accountId` |
| 话术 A/B 效果 | GET | `/api/engagement/rules/stats?days=30`（按变体聚合发送 / 转化 / 转化率） |
| 客户档案列表 / 详情 | GET | `/api/engagement/contacts`、`/contacts/:id`（客户 360：名下线索 + 跨线索时间线） |
| 客户档案更新 | PATCH | `/api/engagement/contacts/:id`（姓名 / 手机 / 邮箱 / 备注） |
| 客户合并 | POST | `/api/engagement/contacts/:id/merge`（被合并客户名下线索统一挂到主客户） |
| 渠道成本 | GET/POST/DELETE | `/api/engagement/channel-costs[/:id]`（按渠道记录投放成本） |
| 渠道 ROI | GET | `/api/engagement/channel-roi?days=30`（线索归因 × 成本，输出 CPL / 单转化成本） |
| 线索联系方式 | POST/PATCH | `/api/engagement/leads`、`/leads/:id`（`phone / email` 落库并回填客户档案） |
| 服务商 | GET/POST/PATCH/DELETE | `/api/ai/providers[/:id]` |
| 连通性测试 | POST | `/api/ai/providers/:id/test` |
| 模型 | GET/POST/PATCH/DELETE | `/api/ai/models[/:id]` |
| 模型探测 | POST | `/api/ai/models/:id/test` |
| 文本调用 | POST | `/api/ai/invoke` |
| 用量预算状态 | GET | `/api/ai/usage/budget`（月度成本预算 / 已用 / 剩余 / 是否熔断） |
| AI 配额与预算设置 | GET/PUT | `/api/settings/ai-quota`（日 token 配额、月度成本预算、超额熔断开关） |
| Prompt 模板 | GET/POST/PATCH/DELETE | `/api/prompts[/:id]` |
| 渲染 / 试跑 / 回滚 | POST | `/api/prompts/render`、`/api/prompts/test`、`/api/prompts/:id/rollback` |
| MCP 服务 | GET/POST/PATCH/DELETE | `/api/mcp/servers[/:id]` |
| MCP 连接 / 断开 | POST | `/api/mcp/servers/:id/connect`、`/disconnect` |
| MCP 工具 | GET / POST | `/api/mcp/servers/:id/tools`、`/api/mcp/tools/call` |
| 敏感词库 | GET/POST/PUT/DELETE | `/api/compliance/sensitive-words[/:id]` |
| 敏感词批量导入（管理员） | POST | `/api/compliance/sensitive-words/bulk`（每行 `词[,类别[,等级[,处置]]]`） |
| 发布前合规预检 | POST | `/api/compliance/scan`（`text` 单条 / `texts` 批量，`mask=true` 输出打码文本） |
| 通知中心 | GET | `/api/notifications`、`/unread-count`、`/stats` |
| 通知已读 / 删除 | POST / DELETE | `/api/notifications/:id/read`、`/read-all`、`/read`（清空已读）、`/api/notifications/:id` |
| 通知补发（管理员） | POST | `/api/notifications` |

通知落库后再经 WebSocket 推送：发布任务重试耗尽转人工、账号登录态临期 / 过期、评论命中高风险词、线索标记停止触达等事件会自动生成通知
（同一 `dedupeKey` 在 10 分钟窗口内只保留一条，避免告警风暴）；通知属于旁路能力，落库失败只记日志，不影响发布 / 互动主流程。

内容与发布任务引用的素材在写库前会校验归属与可用状态（存在、未进回收站、同团队），避免把他人素材挂到自己内容上发布。

发布任务在**创建与改稿**时都会先过合规卡口：命中「处置 = 禁止」的敏感词直接返回 400 并提示命中词，不建任务、不进队列；
词库与「合规中心 → 合规检测」共用同一份缓存，改词后 60s 内全局生效，不提供任何绕过开关。

敏感字段（API Key、MCP 环境变量、平台 appSecret、账号凭证）经 AES-256-GCM 加密落库，接口只回显「是否已配置」，不回显明文或密文。

## 定时任务

API 进程内置（`SCHEDULER_ENABLED=false` 可关闭；多实例部署时只让一个实例运行调度）：

| 任务 | 周期 | 作用 |
| --- | --- | --- |
| `stale-task-sweep` | 5 分钟 | 把卡在 active / running / queued 的任务重新入队或转人工 |
| `metrics-sync` | 30 分钟 | 回填最近 7 天已发布任务的平台数据 |
| `oauth-token-refresh` | 30 分钟 | 自动续期即将过期的 OAuth 令牌（失败转通知） |
| `account-patrol` | 60 分钟 | 重算账号健康分，登录态临期 / 过期告警 |
| `asset-cleanup` | 24 小时 | 清理回收站中超过 30 天的素材 |

## 上线与回滚

生产发布按「先备份 → 再迁移 → 后切流量」执行，迁移全部幂等、可重复执行：

```bash
npm run build:server              # 编译 API / Worker / 迁移脚本到 server/dist
npm run migration:show            # 确认待执行迁移
npm run migration:run             # 执行；建议先对数据库做一次快照
```

本轮新增迁移：

| 迁移 | 作用 | 回滚注意 |
| --- | --- | --- |
| `1750000001100-VariantAttribution` | `publish_tasks` 补 `variantPlatform` 归因列 | 只删列 / 索引，历史归因标记随之丢失 |
| `1750000001200-OpsTasks` | 新建 `ops_tasks` 生产协作工单表 | `down` 会删表，需提前备份 |
| `1750000001300-EngagementDedupe` | 清理历史重复采集行并补两条唯一索引 | `down` 只删索引，**已清理的重复行需从备份恢复** |
| `1750000001500-AssetStorageTier` | `assets` 补 `tier / lastAccessedAt / coldAt` 冷存储分层列 | 只删列 / 索引，分层标记丢失 |
| `1750000001600-ImageGenerations` | 新建 `image_generations` 图片生成历史表 | `down` 会删表 |
| `1750000001700-LeadFollowUp` | `leads` 补 `poolStatus / lastContactAt / nextFollowUpAt`，新建 `lead_activities` 跟进时间线表，并按 `assignedTo` 回填公海状态 | `down` 会删表 / 列 |
| `1750000001800-Contacts` | 新建 `contacts` 客户档案表，`leads` 补 `contactId`，并按「团队 + 姓名」从既有线索回填客户 | `down` 会删表 / 列 |
| `1750000001900-ChannelCosts` | 新建 `channel_costs` 渠道成本表 | `down` 会删表 |
| `1750000002000-LeadContactPii` | `leads` 补 `contactPhone / contactEmail`（公开表单联系方式落库） | 只删列，已采集联系方式丢失 |
| `1750000002100-ReplyVariantTracking` | `engagement_comments` 补 `replyRuleId / replyVariantIndex` | 只删列，历史变体归因丢失 |

关键环境变量：

- `REDIS_ENABLED=true`（配合 `REDIS_HOST` / `REDIS_PORT`）：日评论 / 日私信 / 小时触达配额走 Redis 原子计数，多实例才不会超发；未启用时明确告警并退化进程内计数，频率状态接口的 `driver` 字段可确认实际生效的驱动；
- `PLATFORM_RULE_FEED_URL`：平台公告源（JSON 数组或 `{ "updates": [...] }`）。**未配置时刷新只返回已入库规则，绝不写示例公告**；`GET /api/compliance/platform-updates/status` 可查配置状态与最近同步结果；
- `SCHEDULER_ENABLED=false`：多实例部署时只保留一个调度实例。

兼容性与降级：

- `POST /api/publish/from-content` 的 `usePlatformVariants` 默认 `false`，旧调用行为不变；
- `POST /api/compliance/platform-updates/refresh` 仍返回规则数组，未配置 / 抓取失败也不抛错；
- 频率状态接口新增 `driver` 字段，旧前端忽略即可；
- 唯一索引对 NULL 不生效（MySQL 语义）：`engagement_published_content` 新写入把 `accountId` 归一为 `0`，应用层另对唯一键冲突按「已存在」兜底；`platformCommentId` 为空的采集仍只能靠业务键先查后插。

上线自检：`npm run typecheck`、`npm run build:web`、`npm run migration:show`、`curl http://<host>/api/health/capabilities`。

## 生产就绪加固（本轮）

- **发布任务幂等**：`PublishService.create()` 改为「事务 + 账号行锁（`SELECT ... FOR UPDATE`）+ 事务内二次查重」，
  同一内容 + 同一账号存在进行中任务时直接拒绝，双击 / 并发批量不再产生重复发帖；
- **线索域事务化**：`createLead`（线索 + 客户归并 + 时间线）与 `mergeContacts`（线索改挂 + 档案删除 + 统计重算）
  统一用 `dataSource.transaction()`，失败整体回滚，避免 `contactId` 为空 / 统计失真；
- **启动自检红线**：生产环境强制 `DEFAULT_ADMIN_EMAIL` / `DEFAULT_ADMIN_PASSWORD`（非默认弱口令）与
  `REDIS_ENABLED=true`，否则拒绝启动；
- **审核角色分离**：`POST /api/contents/:id/review` 仅 `admin` / `reviewer` 可调用，作者不能自审自发；
- **公开端点限流**：留资表单提交 / 公开表单读取加 `PublicRateLimitGuard`（IP + 路由 + formKey，20 次/分钟）；
- **访问写放大**：`AssetsService.touchAccess` 改为 1 小时内只更新一次；
- **无界查询收敛**：通知统计改 SQL 聚合；私信消息 / 跟进到期 / 发布获客看板加查询上限；
- **联系方式落库**：公开表单手机 / 邮箱写入线索并回填客户档案（迁移 `1750000002000-LeadContactPii`）。

## 已知边界

- 视频 / 图片素材走平台「先上传素材 → 再创建内容」两步流程，本仓库负责第二步：素材键由素材中心的平台适配产出，上传步骤需按平台补充；
  发布时若素材已被软删 / 清除，任务直接转人工（`MEDIA_MISSING`），不会把图文退化成纯文本还标记成功；
- 小红书发布接口需机构权限，未获授权时发布会转人工（不走绕过平台风控的私有协议）；
- 定时任务仍为进程内调度：多实例部署需 `SCHEDULER_ENABLED=false` 只保留一个调度实例；
  评论 / 私信触达配额已改 Redis 原子计数（`REDIS_ENABLED=true`），Redis 不可用时退化内存并告警；
- 评论与已发布内容的重复采集已由 `1750000001300-EngagementDedupe` 清理并补唯一索引，
  并发撞键在应用层按「已存在」处理；`platformCommentId` 为空的采集仍只能靠业务键先查后插；
- 素材冷存储与版本清理策略已真实落地：策略保存后由每日定时任务（`asset-cleanup`，`src/tasks/cron-tasks.service.ts`）或手动「立即执行」触发 `AssetsService.applyStoragePolicy`——长期未访问热素材按 `coldStorageAfterDays` 转冷（本地驱动真实搬运文件至 `cold/` 前缀；S3 交由桶生命周期策略处理）、单素材版本数超过 `keepVersions` 裁剪最旧版本、回收站超过 `autoCleanupDays` 彻底删除，结果写回 `SystemConfig.storagePolicyRun` 供前端展示「上次运行」。相关迁移 `1750000001500-AssetStorageTier`（新增 `tier` / `lastAccessedAt` / `coldAt`）。


