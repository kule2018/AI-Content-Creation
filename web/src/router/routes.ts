import type { RouteRecordRaw } from 'vue-router';
import BasicLayout from '@/layouts/BasicLayout.vue';
import ParentView from '@ds/ParentView.vue';

/**
 * 路由即导航：侧边菜单、面包屑、页面标签页、全局搜索、权限守卫
 * 全部由这一份路由表派生，新增页面只需加一条记录，五处自动同步。
 *
 * 约定：
 *  - meta.title   菜单 / 面包屑 / 标签页 / 搜索索引标题
 *  - meta.icon    一级导航图标（取自组件库 DS_ICONS）
 *  - meta.desc    规划中模块的说明文案（占位页展示）
 *  - meta.hidden  不进菜单（如 403）
 *  - 带 children 的一级导航用 ParentView 占位，子页面渲染在布局的 router-view 中
 */

/**
 * 路由元数据类型。
 * 用 type 而非 interface：type 具备隐式索引签名，可直接赋值给 vue-router 的 RouteMeta。
 */
export type AppRouteMeta = {
  title: string;
  icon?: string;
  desc?: string;
  hidden?: boolean;
};

/** 占位页简写 */
const ph = (path: string, name: string, title: string, desc: string): RouteRecordRaw => ({
  path,
  name,
  component: () => import('@/views/Placeholder.vue'),
  meta: { title, desc } as AppRouteMeta,
});

/** ------------------------------ 业务页面 ------------------------------ */

export const moduleRoutes: RouteRecordRaw[] = [
  /* ---------- 工作台 ---------- */
  {
    path: 'dashboard',
    name: 'dashboard',
    component: () => import('@/views/Dashboard.vue'),
    meta: { title: '工作台', icon: 'Home' } as AppRouteMeta,
  },

  /* ---------- AI 创作台 ---------- */
  {
    path: 'create',
    name: 'create',
    component: ParentView,
    redirect: '/create/content',
    meta: { title: 'AI 创作台', icon: 'Sparkles' } as AppRouteMeta,
    children: [
      {
        path: 'content',
        name: 'create-content',
        component: () => import('@/views/create/Content.vue'),
        meta: {
          title: '内容创作',
          desc: '调用 Prompt 模板 + 文本模型生成初稿 → 人工修改（自动量化修改率）→ 提交审核。',
        } as AppRouteMeta,
      },
      {
        path: 'knowledge',
        name: 'create-knowledge',
        component: () => import('@/views/create/Knowledge.vue'),
        meta: {
          title: '品牌知识库',
          desc: '维护产品参数、价格、售后与合规话术；生成时按关键词命中注入，减少模型编造。',
        } as AppRouteMeta,
      },
      {
        path: 'video',
        name: 'create-video',
        component: () => import('@/views/create/Video.vue'),
        meta: {
          title: '视频生成',
          desc: '文生视频 / 文本生成任务统一入队，进度实时回传，完成后自动写入素材中心。',
        } as AppRouteMeta,
      },
      {
        path: 'image',
        name: 'create-image',
        component: () => import('@/views/create/Image.vue'),
        meta: {
          title: 'AI 生图',
          desc: '文生图 / 图生图生成封面与配图，支持多尺寸，一键保存到素材中心。',
        } as AppRouteMeta,
      },
      {
        path: 'audio',
        name: 'create-audio',
        component: () => import('@/views/create/Audio.vue'),
        meta: {
          title: '语音配音',
          desc: '文本转语音（TTS）生成口播配音，可试听并保存到素材中心，用于视频配音与字幕。',
        } as AppRouteMeta,
      },
      {
        path: 'review',
        name: 'create-review',
        component: () => import('@/views/create/Review.vue'),
        meta: {
          title: '审核队列',
          desc: 'AI 初稿与人工修改版本并排对比；按最低修改率（默认 60%）卡口，未达标不允许通过。',
        } as AppRouteMeta,
      },
      {
        path: 'templates',
        name: 'create-templates',
        component: () => import('@/views/create/Templates.vue'),
        meta: {
          title: '模板库',
          desc: 'Prompt 模板只读速览入口，编辑统一在「AI 能力 / Prompt 模板」。',
        } as AppRouteMeta,
      },
      {
        path: 'topics',
        name: 'create-topics',
        component: () => import('@/views/create/Topics.vue'),
        meta: {
          title: '选题库',
          desc: '手动沉淀 + 热点抓取选题，采纳后生成内容草稿进入创作台，串联「选题 → 创作 → 发布」。',
        } as AppRouteMeta,
      },
      {
        path: 'variants',
        name: 'create-variants',
        component: () => import('@/views/create/Variants.vue'),
        meta: {
          title: '多平台版本',
          desc: '一条内容按平台文风生成差异化标题 / 正文 / 话题，人工修订后按账号所属平台自动选用，未生成的平台回退原稿。',
        } as AppRouteMeta,
      },
    ],
  },

  /* ---------- AI 能力（本期已落地） ---------- */
  {
    path: 'ai',
    name: 'ai',
    component: ParentView,
    redirect: '/ai/models',
    meta: { title: 'AI 能力', icon: 'DeepThink' } as AppRouteMeta,
    children: [
      {
        path: 'providers',
        name: 'ai-providers',
        component: () => import('@/views/ai/Providers.vue'),
        meta: {
          title: '模型服务商',
          desc: '登记 OpenAI / GLM / Anthropic / 自建中转等渠道，API Key 经 AES-256 加密落库，列表只回显「是否已配置」。',
        } as AppRouteMeta,
      },
      {
        path: 'models',
        name: 'ai-models',
        component: () => import('@/views/ai/Models.vue'),
        meta: {
          title: 'AI 模型配置',
          desc: '按能力（文本 / 视频 / 图片 / 向量）登记模型，配置默认采样参数，支持连通性探测、延迟观测与试跑。',
        } as AppRouteMeta,
      },
      {
        path: 'prompts',
        name: 'ai-prompts',
        component: () => import('@/views/ai/Prompts.vue'),
        meta: {
          title: 'Prompt 模板',
          desc: '场景化模板 + 变量声明 + 版本快照与回滚；可挂任意文本模型做渲染与试跑，改动全程留痕。',
        } as AppRouteMeta,
      },
      {
        path: 'mcp',
        name: 'ai-mcp',
        component: () => import('@/views/ai/Mcp.vue'),
        meta: {
          title: 'MCP 服务',
          desc: 'stdio / HTTP 双传输注册 MCP 服务，连接后自动同步工具清单；high 风险工具在编排中强制人工确认。',
        } as AppRouteMeta,
      },
      {
        path: 'usage',
        name: 'ai-usage',
        component: () => import('@/views/ai/Usage.vue'),
        meta: {
          title: '用量统计',
          desc: '按天 / 模型 / 场景聚合调用量与 Token 消耗，支持明细下钻，用于成本核算与配额预警。',
        } as AppRouteMeta,
      },
    ],
  },

  /* ---------- 素材中心 ---------- */
  {
    path: 'assets',
    name: 'assets',
    component: ParentView,
    redirect: '/assets/all',
    meta: { title: '素材中心', icon: 'Folder' } as AppRouteMeta,
    children: [
      {
        path: 'all',
        name: 'assets-all',
        component: () => import('@/views/assets/All.vue'),
        meta: {
          title: '全部素材',
          desc: '图片 / 视频 / 音频 / 文档统一资产库，按标签、来源、关联任务检索。',
        } as AppRouteMeta,
      },
      {
        path: 'generated',
        name: 'assets-generated',
        component: () => import('@/views/assets/Generated.vue'),
        meta: {
          title: 'AI 生成结果',
          desc: 'AI 生成任务产出的素材自动入库，不被后处理丢弃，可回溯到生成任务与模型，每次替换留版本快照。',
        } as AppRouteMeta,
      },
      {
        path: 'adapt',
        name: 'assets-adapt',
        component: () => import('@/views/assets/Adapt.vue'),
        meta: {
          title: '平台适配',
          desc: '按目标平台规格提交裁剪比例、压缩码率与封面候选，转码完成后回写 platformReady。',
        } as AppRouteMeta,
      },
      {
        path: 'studio',
        name: 'assets-studio',
        component: () => import('@/views/assets/Studio.vue'),
        meta: {
          title: '图像处理',
          desc: '浏览器内完成裁剪、水印与封面生成，处理结果一键保存为新素材（零后端依赖，mock / 真实通用）。',
        } as AppRouteMeta,
      },
      {
        path: 'trash',
        name: 'assets-trash',
        component: () => import('@/views/assets/Trash.vue'),
        meta: {
          title: '回收站',
          desc: '软删除素材可随时恢复；彻底删除会连同对象存储上的历史版本文件一起移除。',
        } as AppRouteMeta,
      },
    ],
  },

  /* ---------- 矩阵账号 ---------- */
  {
    path: 'accounts',
    name: 'accounts',
    component: ParentView,
    redirect: '/accounts/list',
    meta: { title: '矩阵账号', icon: 'Users' } as AppRouteMeta,
    children: [
      {
        path: 'list',
        name: 'accounts-list',
        component: () => import('@/views/accounts/Accounts.vue'),
        meta: {
          title: '账号列表',
          desc: '抖音 / B站 / 小红书 / 快手 / 视频号 / 公众号多平台账号统一管理，按团队划分可见性。',
        } as AppRouteMeta,
      },
      {
        path: 'health',
        name: 'accounts-health',
        component: () => import('@/views/accounts/Health.vue'),
        meta: {
          title: '健康度看板',
          desc: '登录态有效期、最近发布成功率、限流触发次数与异常告警；健康分由失败率 / 限流 / 登录态综合算出。',
        } as AppRouteMeta,
      },
      {
        path: 'env',
        name: 'accounts-env',
        component: () => import('@/views/accounts/Env.vue'),
        meta: {
          title: '环境与代理',
          desc: '每个账号绑定独立代理 / IP 策略与浏览器指纹配置，降低多账号关联风险。',
        } as AppRouteMeta,
      },
      {
        path: 'credentials',
        name: 'accounts-credentials',
        component: () => import('@/views/accounts/Credentials.vue'),
        meta: {
          title: '凭证轮换',
          desc: 'API 凭证与浏览器会话双模式，凭证加密存储，支持到期提醒与一键轮换，轮换动作全部审计留痕。',
        } as AppRouteMeta,
      },
    ],
  },

  /* ---------- 排期与发布 ---------- */
  {
    path: 'publish',
    name: 'publish',
    component: ParentView,
    redirect: '/publish/calendar',
    meta: { title: '排期与发布', icon: 'Calendar' } as AppRouteMeta,
    children: [
      {
        path: 'calendar',
        name: 'publish-calendar',
        component: () => import('@/views/publish/Calendar.vue'),
        meta: {
          title: '排期日历',
          desc: '月视图查看任务分布，点某天直接新建排期；发布时间在窗口内随机微调，同一账号撞车可在下方列表按时间排序发现。',
        } as AppRouteMeta,
      },
      {
        path: 'tasks',
        name: 'publish-tasks',
        component: () => import('@/views/publish/Tasks.vue'),
        meta: {
          title: '发布任务',
          desc: '草稿 → 已排期 → 队列中 → 发布中 → 成功 / 失败（可重试）→ 人工介入 全状态机，支持重试与取消。',
        } as AppRouteMeta,
      },
      {
        path: 'retry',
        name: 'publish-retry',
        component: () => import('@/views/publish/Retry.vue'),
        meta: {
          title: '失败重试',
          desc: '失败任务按指数退避自动重试，超过最大次数转人工；支持按错误码检索与批量重投。',
        } as AppRouteMeta,
      },
      {
        path: 'ratelimit',
        name: 'publish-ratelimit',
        component: () => import('@/views/publish/RateLimit.vue'),
        meta: {
          title: '平台限流',
          desc: '按「平台 + 账号」维度维护 1 分钟配额窗口，达到阈值自动排队而非判失败；同时展示队列积压。',
        } as AppRouteMeta,
      },
    ],
  },

  /* ---------- 智能获客 ---------- */
  {
    path: 'engagement',
    name: 'engagement',
    component: ParentView,
    redirect: '/engagement/comments',
    meta: { title: '智能获客', icon: 'Chat' } as AppRouteMeta,
    children: [
      {
        path: 'comments',
        name: 'engagement-comments',
        component: () => import('@/views/engagement/Comments.vue'),
        meta: {
          title: '评论互动',
          desc: '采集 → 理解 → 决策 → 执行 → 反馈五层闭环；投诉 / 涉敏 / 情绪激烈内容立即熔断转人工。',
        } as AppRouteMeta,
      },
      {
        path: 'inbox',
        name: 'engagement-inbox',
        component: () => import('@/views/engagement/Inbox.vue'),
        meta: {
          title: '私信收件箱',
          desc: '聚合各平台私信会话，支持分配、转接；留资仅使用平台官方留资卡，禁止直接发送联系方式。',
        } as AppRouteMeta,
      },
      {
        path: 'leads',
        name: 'engagement-leads',
        component: () => import('@/views/engagement/Leads.vue'),
        meta: {
          title: '线索管理',
          desc: '保留来源平台 / 账号 / 内容 / 评论 / 会话 ID，形成「内容 → 互动 → 私信 → 线索」归因链。',
        } as AppRouteMeta,
      },
      {
        path: 'contacts',
        name: 'engagement-contacts',
        component: () => import('@/views/engagement/Contacts.vue'),
        meta: {
          title: '客户档案',
          desc: '同一客户跨平台线索自动归并为客户 360，支持档案维护与客户合并，避免重复触达。',
        } as AppRouteMeta,
      },
      {
        path: 'rules',
        name: 'engagement-rules',
        component: () => import('@/views/engagement/Rules.vue'),
        meta: {
          title: '话术与规则',
          desc: '同一意图维护 3–5 个话术变体降低重复度；按平台设置日评论、日私信、小时触达上限。',
        } as AppRouteMeta,
      },
      {
        path: 'forms',
        name: 'engagement-forms',
        component: () => import('@/views/engagement/Forms.vue'),
        meta: {
          title: '获客表单',
          desc: '线上留资表单管理：填写业务描述即可由 AI 自动设计高转化字段与引导文案，公开链接直接收集线索并归属 UTM。',
        } as AppRouteMeta,
      },
      {
        path: 'acquisition',
        name: 'engagement-acquisition',
        component: () => import('@/views/engagement/Acquisition.vue'),
        meta: {
          title: '发布获客看板',
          desc: '内容发布即登记获客归因，AI 预测每条内容的获客潜力并汇总带来的线索，定位高价值内容。',
        } as AppRouteMeta,
      },
      {
        path: 'experiments',
        name: 'engagement-experiments',
        component: () => import('@/views/engagement/Experiments.vue'),
        meta: {
          title: '实验获客对比',
          desc: '按 A/B 实验变体拆分曝光 / 线索 / 转化，AI 解读最优变体并给出下一步投放建议。',
        } as AppRouteMeta,
      },
    ],
  },

  /* ---------- 数据复盘 ---------- */
  {
    path: 'analytics',
    name: 'analytics',
    component: ParentView,
    redirect: '/analytics/content',
    meta: { title: '数据复盘', icon: 'ChartLine' } as AppRouteMeta,
    children: [
      {
        path: 'content',
        name: 'analytics-content',
        component: () => import('@/views/analytics/Overview.vue'),
        meta: {
          title: '内容表现',
          desc: '已发布内容、各平台发布对比、趋势与账号成功率综合看板。',
        } as AppRouteMeta,
      },
      {
        path: 'metrics',
        name: 'analytics-metrics',
        component: () => import('@/views/analytics/Metrics.vue'),
        meta: {
          title: '数据回填',
          desc: '从平台开放接口同步播放 / 阅读 / 互动数据，逐条展示同步失败原因。',
        } as AppRouteMeta,
      },
      {
        path: 'health',
        name: 'analytics-health',
        component: () => import('@/views/analytics/Health.vue'),
        meta: {
          title: '发布健康度',
          desc: '发布成功率、状态分布、按账号成功率与账号健康度。',
        } as AppRouteMeta,
      },
      {
        path: 'funnel',
        name: 'analytics-funnel',
        component: () => import('@/views/analytics/Funnel.vue'),
        meta: {
          title: '获客漏斗',
          desc: '评论 → 回复 → 私信 → 线索 → 转化 全链路漏斗。',
        } as AppRouteMeta,
      },
      {
        path: 'attribution',
        name: 'analytics-attribution',
        component: () => import('@/views/analytics/Attribution.vue'),
        meta: {
          title: '归因报表',
          desc: '线索全链路来源（内容 → 互动 → 私信 → 线索），支持 CSV / JSON 导出。',
        } as AppRouteMeta,
      },
      {
        path: 'content-performance',
        name: 'analytics-content-performance',
        component: () => import('@/views/analytics/ContentPerformance.vue'),
        meta: {
          title: '内容回流',
          desc: '按内容聚合发布结果（播放/互动/线索）与选题维度复盘，打通选题→创作→发布→复盘。',
        } as AppRouteMeta,
      },
      {
        path: 'variants',
        name: 'analytics-variants',
        component: () => import('@/views/analytics/VariantPerformance.vue'),
        meta: {
          title: '版本效果复盘',
          desc: '对比平台差异化版本与原稿的覆盖率、互动率与提升幅度，给出下一步改写建议。',
        } as AppRouteMeta,
      },
    ],
  },

  /* ---------- 合规中心 ---------- */
  {
    path: 'compliance',
    name: 'compliance',
    component: ParentView,
    redirect: '/compliance/words',
    meta: { title: '合规中心', icon: 'Stamp' } as AppRouteMeta,
    children: [
      {
        path: 'words',
        name: 'compliance-words',
        component: () => import('@/views/compliance/Compliance.vue'),
        meta: {
          title: '合规中心',
          desc: '敏感词库管理、风控阈值配置、平台规则更新订阅；发布前与评论回复前双重拦截。',
        } as AppRouteMeta,
      },
    ],
  },

  /* ---------- 系统设置 ---------- */
  {
    path: 'settings',
    name: 'settings',
    component: ParentView,
    redirect: '/settings/team',
    meta: { title: '系统设置', icon: 'Setting' } as AppRouteMeta,
    children: [
      {
        path: 'team',
        name: 'settings-team',
        component: () => import('@/views/settings/Members.vue'),
        meta: {
          title: '团队与成员',
          desc: '团队树形结构，成员按团队归属继承账号可见范围与数据权限；新增成员即写入审计日志。',
        } as AppRouteMeta,
      },
      {
        path: 'roles',
        name: 'settings-roles',
        component: () => import('@/views/settings/Roles.vue'),
        meta: {
          title: '角色权限',
          desc: 'RBAC 最小权限模型：权限码复用路由名并支持前缀匹配，菜单过滤与路由守卫同源，未授权页面跳转 403。',
        } as AppRouteMeta,
      },
      {
        path: 'audit',
        name: 'settings-audit',
        component: () => import('@/views/settings/Audit.vue'),
        meta: {
          title: '审计日志',
          desc: '谁在什么时间对哪个目标执行了什么动作，全部留痕、仅追加，支持按操作人 / 动作 / 时间检索。',
        } as AppRouteMeta,
      },
      {
        path: 'platforms',
        name: 'settings-platforms',
        component: () => import('@/views/settings/Platforms.vue'),
        meta: {
          title: '平台配置',
          desc: '平台发布器注册表（authenticate / publish / healthCheck），新增平台不改核心调度。',
        } as AppRouteMeta,
      },
      {
        path: 'openapi',
        name: 'settings-openapi',
        component: () => import('@/views/settings/OpenApi.vue'),
        meta: {
          title: '开放 API',
          desc: 'API 密钥与 Webhook 管理：业务系统通过开放端点写入 / 查询线索，平台在获客事件发生时签名回调。',
        } as AppRouteMeta,
      },
      {
        path: 'system',
        name: 'settings-system',
        component: () => import('@/views/settings/System.vue'),
        meta: {
          title: '系统参数',
          desc: '运维监控：队列积压、发布成功率、平台配额、Worker 心跳与告警；可在线调整限流策略。',
        } as AppRouteMeta,
      },
      {
        path: 'storage',
        name: 'settings-storage',
        component: () => import('@/views/settings/Storage.vue'),
        meta: {
          title: '素材冷存储',
          desc: '冷存储阈值、版本保留上限、回收站自动清理与压缩策略。',
        } as AppRouteMeta,
      },
      {
        path: 'alerts',
        name: 'settings-alerts',
        component: () => import('@/views/settings/Alerts.vue'),
        meta: {
          title: '告警订阅',
          desc: '按分类订阅关键失败告警（发布失败 / 账号过期 / 互动风险 / 合规熔断），关闭后不再主动打扰。',
        } as AppRouteMeta,
      },
    ],
  },

  /* ---------- 生产协作 ---------- */
  {
    path: 'ops',
    name: 'ops',
    component: () => import('@/views/ops/Board.vue'),
    meta: { title: '生产协作台', icon: 'CheckCircle' } as AppRouteMeta,
  },

  /* ---------- 全局搜索 ---------- */
  {
    path: 'search',
    name: 'search',
    component: () => import('@/views/search/GlobalSearch.vue'),
    meta: { title: '全局搜索', icon: 'Search' } as AppRouteMeta,
  },

  /* ---------- 异常页（不进菜单） ---------- */
  {
    path: '403',
    name: 'forbidden',
    component: () => import('@/views/Forbidden.vue'),
    meta: { title: '无权限', hidden: true } as AppRouteMeta,
  },
];

export const routes: RouteRecordRaw[] = [
  // 登录页在布局之外，独立渲染
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/Login.vue'),
    meta: { title: '登录', hidden: true } as AppRouteMeta,
  },
  {
    path: '/',
    component: BasicLayout,
    redirect: '/dashboard',
    children: moduleRoutes,
  },
  // 获客落地页：独立渲染、免登录，供投放落地页 / 小程序 web-view 嵌入
  {
    path: '/embed/form/:formKey',
    name: 'embed-form',
    component: () => import('@/views/engagement/PublicForm.vue'),
    meta: { title: '留资表单', hidden: true, public: true } as AppRouteMeta & { public?: boolean },
  },
  { path: '/:pathMatch(.*)*', redirect: '/dashboard' },
];

/** 供顶栏全局搜索使用的菜单索引（不含登录页） */
export const searchRoutes: RouteRecordRaw[] = [{ path: '/', children: moduleRoutes }];

export default moduleRoutes;
