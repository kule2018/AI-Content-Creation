/**
 * 内置 Mock 数据。
 *
 * 目的：后端 / MySQL 尚未就绪时，前端也能完整跑通导航与三个 AI 模块的交互，
 * 便于先评审交互与信息架构。接真实后端：在 web/.env.local 写入 VITE_USE_MOCK=false。
 *
 * 这里的数据形状与后端 DTO 完全一致，切换时业务页面零改动。
 */

let seq = 100;
const nextId = () => ++seq;
const now = () => new Date();

/* ============================ 获客：线上表单 ============================ */
const leadForms: any[] = [
  {
    id: 1,
    formKey: 'f_demo01',
    teamId: 1,
    title: '课程预约留资',
    description: '填写手机号预约免费试听，顾问 1 对 1 规划',
    fields: JSON.stringify([
      { name: 'phone', label: '手机号', type: 'tel', required: true },
      { name: 'name', label: '学员姓名', type: 'text', required: false },
    ]),
    utmSource: 'xiaohongshu',
    utmMedium: 'note',
    utmCampaign: 'spring',
    status: 'active',
    landingUrl: '',
    createdAt: now(),
  },
];

/* ============================ 开放 API ============================ */
const apiKeys: any[] = [
  {
    id: 1,
    name: '默认密钥',
    prefix: 'aks_demo01',
    scopes: ['content:read', 'lead:read'],
    status: 'active',
    lastUsedAt: null,
    expiresAt: null,
    createdAt: now(),
  },
];
const webhooks: any[] = [
  {
    id: 1,
    url: 'https://example.com/hooks/leads',
    events: ['lead.created', 'lead.converted'],
    status: 'active',
    lastStatus: 200,
    lastError: null,
    lastFiredAt: null,
    createdAt: now(),
  },
];

/* ============================ 获客：AB 实验 ============================ */
const experiments: any[] = [
  {
    id: 1,
    name: '标题钩子测试',
    status: 'running',
    goal: 'lead',
    variants: [
      { key: 'A', name: '疑问式', exposures: 1200, leads: 96, conversions: 38 },
      { key: 'B', name: '数字式', exposures: 1180, leads: 142, conversions: 61 },
    ],
    createdAt: now(),
  },
  {
    id: 2,
    name: '封面风格对比',
    status: 'running',
    goal: 'lead',
    variants: [
      { key: 'A', name: '真人出镜', exposures: 900, leads: 54, conversions: 20 },
      { key: 'B', name: '图文卡片', exposures: 910, leads: 71, conversions: 29 },
    ],
    createdAt: now(),
  },
];

/** 选题库 */
const topics: any[] = [
  { id: 1, title: '3 个被低估的家居收纳技巧', description: '围绕小户型收纳痛点展开', tags: ['家居', '收纳'], source: 'hot', hotScore: 86, platform: 'xiaohongshu', status: 'active', note: '可结合实拍素材', createdAt: now() },
  { id: 2, title: '新手做短视频如何起号', description: '从 0 到 1 的冷启动方法', tags: ['短视频', '运营'], source: 'manual', hotScore: 72, platform: 'douyin', status: 'active', note: '', createdAt: now() },
  { id: 3, title: '电商大促前的 5 个内容铺垫', description: '大促前 2 周内容节奏', tags: ['电商', '大促'], source: 'hot', hotScore: 91, platform: 'douyin', status: 'archived', note: '已过档期', createdAt: now() },
];

/** 平台热点榜单（演示） */
const hotBoard = [
  { id: 101, title: '夏日降温小家电测评', platform: 'douyin', heat: 98, tags: ['家电', '测评'] },
  { id: 102, title: '一周通勤穿搭灵感', platform: 'xiaohongshu', heat: 94, tags: ['穿搭', '通勤'] },
  { id: 103, title: '宿舍党平价好物', platform: 'bilibili', heat: 88, tags: ['好物', '平价'] },
];

/** 系统配置内存存储（AI 标识开关等） */
const configStore: Record<string, any> = {
  aiLabel: { enabled: true, text: 'AI 辅助生成' },
};

/* ============================ AI ============================ */

const providers: any[] = [
  {
    id: 1,
    name: 'OpenAI 官方',
    type: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    hasKey: true,
    status: 'active',
    modelCount: 2,
    remark: '主力文案模型',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 2,
    name: '智谱 GLM',
    type: 'openai',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    hasKey: true,
    status: 'active',
    modelCount: 2,
    remark: '国内合规备选',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 3,
    name: '自建中转（备用）',
    type: 'custom',
    baseUrl: 'https://relay.internal.example.com/v1',
    hasKey: false,
    status: 'disabled',
    modelCount: 0,
    remark: '未配置 Key',
    createdAt: now(),
    updatedAt: now(),
  },
];

const models: any[] = [
  {
    id: 1,
    providerId: 1,
    providerName: 'OpenAI 官方',
    modelKey: 'gpt-4o',
    displayName: 'GPT-4o',
    capability: 'text',
    maxTokens: 8192,
    params: { temperature: 0.7 },
    enabled: true,
    status: 'healthy',
    latencyMs: 1240,
    lastCheckAt: now(),
    remark: '长文正文主用',
  },
  {
    id: 2,
    providerId: 1,
    providerName: 'OpenAI 官方',
    modelKey: 'gpt-4o-mini',
    displayName: 'GPT-4o mini',
    capability: 'text',
    maxTokens: 4096,
    params: { temperature: 0.8 },
    enabled: true,
    status: 'healthy',
    latencyMs: 620,
    lastCheckAt: now(),
    remark: '标题 / 话题标签',
  },
  {
    id: 3,
    providerId: 2,
    providerName: '智谱 GLM',
    modelKey: 'glm-4-plus',
    displayName: 'GLM-4 Plus',
    capability: 'text',
    maxTokens: 8192,
    params: { temperature: 0.6 },
    enabled: true,
    status: 'healthy',
    latencyMs: 980,
    lastCheckAt: now(),
  },
  {
    id: 4,
    providerId: 2,
    providerName: '智谱 GLM',
    modelKey: 'cogvideox-2',
    displayName: 'CogVideoX（视频）',
    capability: 'video',
    maxTokens: 2048,
    params: { temperature: 0.9 },
    enabled: false,
    status: 'unknown',
    latencyMs: null,
    remark: '视频生成待联调',
  },
];

/* ============================ Prompt ============================ */

const promptVersions: any[] = [
  { id: 1, templateId: 1, version: 1, content: '为{{product}}写一条小红书标题，突出{{selling_point}}。', changeNote: '初始版本', createdBy: 'admin', createdAt: now() },
  { id: 2, templateId: 1, version: 2, content: '你是小红书资深博主，请为「{{product}}」写 3 个标题，突出{{selling_point}}，语气{{tone}}，避免夸大宣传。', changeNote: '增加语气变量 + 合规约束', createdBy: 'admin', createdAt: now() },
];

const prompts: any[] = [
  {
    id: 1,
    code: 'xhs.title.generate',
    name: '小红书标题生成',
    scene: 'title',
    platform: 'xiaohongshu',
    content: '你是小红书资深博主，请为「{{product}}」写 3 个标题，突出{{selling_point}}，语气{{tone}}，避免夸大宣传。',
    variables: [
      { key: 'product', label: '产品名称', defaultValue: '轻氧胶原饮', required: true },
      { key: 'selling_point', label: '卖点', defaultValue: '0 蔗糖、便携', required: true },
      { key: 'tone', label: '语气', defaultValue: '亲切闺蜜风', required: false },
    ],
    version: 2,
    status: 'published',
    createdBy: 'admin',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 2,
    code: 'dy.video.script',
    name: '抖音口播脚本',
    scene: 'video',
    platform: 'douyin',
    content: '品牌：{{brand}}\n受众：{{audience}}\n请写一段 30 秒抖音口播脚本，包含钩子、痛点、卖点、行动号召。',
    variables: [
      { key: 'brand', label: '品牌', defaultValue: '', required: true },
      { key: 'audience', label: '目标人群', defaultValue: '25-35 岁职场女性', required: true },
    ],
    version: 1,
    status: 'published',
    createdBy: 'admin',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 3,
    code: 'comment.reply.consult',
    name: '评论咨询回复',
    scene: 'comment_reply',
    platform: '*',
    content: '用户评论：{{comment}}\n请以{{brand}}官方口吻回复，先共情再解答，不承诺未证实功效，末尾引导私信了解。',
    variables: [
      { key: 'comment', label: '评论原文', defaultValue: '', required: true },
      { key: 'brand', label: '品牌', defaultValue: '', required: true },
    ],
    version: 1,
    status: 'draft',
    createdBy: 'operator',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 4,
    code: 'common.tags.generate',
    name: '通用话题标签',
    scene: 'tags',
    platform: '*',
    content: '根据内容「{{content}}」生成 8 个话题标签，3 个泛流量 + 5 个精准垂类。',
    variables: [{ key: 'content', label: '内容摘要', defaultValue: '', required: true }],
    version: 1,
    status: 'published',
    createdBy: 'admin',
    createdAt: now(),
    updatedAt: now(),
  },
];

/* ============================ MCP ============================ */

const mcpServers: any[] = [
  {
    id: 1,
    name: '素材处理 MCP',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@example/media-mcp'],
    url: null,
    hasEnv: true,
    enabled: true,
    status: 'connected',
    connected: true,
    lastError: null,
    toolsCount: 3,
    remark: '裁剪 / 压缩 / 封面生成',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 2,
    name: '数据洞察 MCP',
    transport: 'http',
    command: null,
    args: [],
    url: 'https://mcp.internal.example.com/insight',
    hasEnv: true,
    enabled: true,
    status: 'disconnected',
    connected: false,
    lastError: null,
    toolsCount: 0,
    remark: '平台数据聚合',
    createdAt: now(),
    updatedAt: now(),
  },
];

const mcpTools: any[] = [
  {
    id: 1,
    serverId: 1,
    name: 'crop_media',
    description: '按目标平台比例裁剪素材',
    inputSchema: {
      type: 'object',
      properties: { assetId: { type: 'string' }, ratio: { type: 'string', enum: ['1:1', '9:16', '16:9'] } },
      required: ['assetId', 'ratio'],
    },
    enabled: true,
    riskLevel: 'medium',
  },
  {
    id: 2,
    serverId: 1,
    name: 'compress_media',
    description: '压缩码率并限制体积',
    inputSchema: { type: 'object', properties: { assetId: { type: 'string' }, maxSizeMb: { type: 'number' } }, required: ['assetId'] },
    enabled: true,
    riskLevel: 'medium',
  },
  {
    id: 3,
    serverId: 1,
    name: 'publish_content',
    description: '向指定账号发布内容（高风险，需人工确认）',
    inputSchema: { type: 'object', properties: { accountId: { type: 'number' }, contentId: { type: 'number' } }, required: ['accountId', 'contentId'] },
    enabled: true,
    riskLevel: 'high',
  },
];

/* ============================ 素材中心 ============================ */

const assets: any[] = [
  {
    id: 1,
    teamId: 2,
    name: '胶原饮种草封面.png',
    type: 'image',
    storageKey: 'assets/2026/10/a1.png',
    mimeType: 'image/png',
    sizeBytes: 1_842_000,
    tags: ['美妆', '种草', '封面'],
    source: 'ai',
    platformReady: { douyin: true, xiaohongshu: true, bilibili: false },
    sourceTaskId: 9001,
    modelName: 'gpt-4o + CogVideoX',
    status: 'active',
    metadata: { originalName: 'cover.png', width: 1080, height: 1920 },
    createdBy: '王运营',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 2,
    teamId: 2,
    name: '30秒口播成片.mp4',
    type: 'video',
    storageKey: 'assets/2026/10/a2.mp4',
    mimeType: 'video/mp4',
    sizeBytes: 48_320_000,
    tags: ['带货', '口播'],
    source: 'ai',
    platformReady: { douyin: true },
    sourceTaskId: 9002,
    modelName: 'CogVideoX',
    status: 'active',
    metadata: { originalName: 'ad.mp4', durationMs: 30_000, adaptations: { kuaishou: { ratio: '9:16', status: 'pending' } } },
    createdBy: '王运营',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 3,
    teamId: 1,
    name: '产品白底图.jpg',
    type: 'image',
    storageKey: 'assets/2026/10/a3.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 620_000,
    tags: ['产品', '白底'],
    source: 'upload',
    platformReady: {},
    sourceTaskId: null,
    modelName: null,
    status: 'active',
    metadata: { originalName: 'product.jpg' },
    createdBy: '李审核',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 4,
    teamId: 1,
    name: '品牌BGM.mp3',
    type: 'audio',
    storageKey: 'assets/2026/10/a4.mp3',
    mimeType: 'audio/mpeg',
    sizeBytes: 3_100_000,
    tags: ['BGM'],
    source: 'upload',
    platformReady: {},
    sourceTaskId: null,
    modelName: null,
    status: 'active',
    metadata: { originalName: 'bgm.mp3' },
    createdBy: '李审核',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 5,
    teamId: 3,
    name: '投放brief.docx',
    type: 'doc',
    storageKey: 'assets/2026/10/a5.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    sizeBytes: 88_000,
    tags: ['brief'],
    source: 'upload',
    platformReady: {},
    sourceTaskId: null,
    modelName: null,
    status: 'deleted',
    metadata: { originalName: 'brief.docx' },
    createdBy: '系统管理员',
    createdAt: now(),
    updatedAt: now(),
  },
];

const assetVersions: any[] = [
  { id: 1, assetId: 1, version: 1, storageKey: 'assets/2026/10/a1_v1.png', sizeBytes: 1_600_000, changeNote: 'AI 生成初版', createdBy: '王运营', createdAt: now() },
  { id: 2, assetId: 1, version: 2, storageKey: 'assets/2026/10/a1.png', sizeBytes: 1_842_000, changeNote: '人工调色后替换', createdBy: '王运营', createdAt: now() },
  { id: 3, assetId: 2, version: 1, storageKey: 'assets/2026/10/a2.mp4', sizeBytes: 48_320_000, changeNote: 'AI 生成初版', createdBy: '王运营', createdAt: now() },
];

/** 冷存储策略最近一次执行结果（演示态），供 storageStats / applyStoragePolicy 读写 */
let storageLastRun: { lastRunAt: string | null; report: any } = { lastRunAt: null, report: null };

/* ============================ 矩阵账号 ============================ */

/** 相对今天的天数偏移 → 绝对日期，便于演示「登录态即将过期 / 已过期」 */
const dayOffset = (days: number) => new Date(Date.now() + days * 86_400_000);

const accounts: any[] = [
  {
    id: 1,
    teamId: 2,
    platform: 'xiaohongshu',
    accountName: '美妆小A',
    accountUid: 'xhs_10086',
    authType: 'cookie',
    hasCredential: true,
    proxyConfig: { protocol: 'http', host: '10.0.0.11', port: 8080 },
    fingerprint: { userAgent: 'Mozilla/5.0 (iPhone…)', timezone: 'Asia/Shanghai', locale: 'zh-CN' },
    status: 'active',
    healthScore: 92,
    loginExpiresAt: dayOffset(20),
    loginDaysLeft: 20,
    lastPublishAt: dayOffset(-1),
    publishSuccess: 48,
    publishFailed: 2,
    successRate: 96,
    rateLimitCount: 0,
    lastError: null,
    remark: '主力种草号',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 2,
    teamId: 2,
    platform: 'douyin',
    accountName: '品牌旗舰店',
    accountUid: 'dy_20001',
    authType: 'api',
    hasCredential: true,
    proxyConfig: { protocol: 'http', host: '10.0.0.12', port: 8080 },
    fingerprint: { userAgent: 'Mozilla/5.0 (Windows NT 10.0…)', timezone: 'Asia/Shanghai', locale: 'zh-CN' },
    status: 'active',
    healthScore: 78,
    loginExpiresAt: dayOffset(4),
    loginDaysLeft: 4,
    lastPublishAt: dayOffset(-2),
    publishSuccess: 120,
    publishFailed: 18,
    successRate: 87,
    rateLimitCount: 2,
    lastError: '近期触发限流 2 次',
    remark: '带货主号',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 3,
    teamId: 1,
    platform: 'bilibili',
    accountName: '数码评测君',
    accountUid: 'bili_3302',
    authType: 'cookie',
    hasCredential: true,
    proxyConfig: null,
    fingerprint: null,
    status: 'expired',
    healthScore: 18,
    loginExpiresAt: dayOffset(-2),
    loginDaysLeft: -2,
    lastPublishAt: dayOffset(-9),
    publishSuccess: 30,
    publishFailed: 12,
    successRate: 71,
    rateLimitCount: 3,
    lastError: '登录态已过期',
    remark: '需尽快轮换凭证',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 4,
    teamId: 1,
    platform: 'kuaishou',
    accountName: '工厂直营号',
    accountUid: 'ks_77120',
    authType: 'api',
    hasCredential: true,
    proxyConfig: { protocol: 'socks5', host: '10.0.0.21', port: 1080 },
    fingerprint: { userAgent: 'Mozilla/5.0 (Macintosh…)', timezone: 'Asia/Shanghai', locale: 'zh-CN' },
    status: 'active',
    healthScore: 88,
    loginExpiresAt: dayOffset(60),
    loginDaysLeft: 60,
    lastPublishAt: dayOffset(-1),
    publishSuccess: 66,
    publishFailed: 4,
    successRate: 94,
    rateLimitCount: 0,
    lastError: null,
    remark: '',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 5,
    teamId: 3,
    platform: 'wechat',
    accountName: '品牌服务号',
    accountUid: 'wx_9012',
    authType: 'oauth',
    hasCredential: true,
    proxyConfig: null,
    fingerprint: null,
    status: 'active',
    healthScore: 95,
    loginExpiresAt: dayOffset(45),
    loginDaysLeft: 45,
    lastPublishAt: dayOffset(-3),
    publishSuccess: 24,
    publishFailed: 0,
    successRate: 100,
    rateLimitCount: 0,
    lastError: null,
    remark: '公众号图文',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 6,
    teamId: 3,
    platform: 'douyin',
    accountName: '测评备用号',
    accountUid: 'dy_20088',
    authType: 'api',
    hasCredential: false,
    proxyConfig: null,
    fingerprint: null,
    status: 'disabled',
    healthScore: 60,
    loginExpiresAt: null,
    loginDaysLeft: null,
    lastPublishAt: null,
    publishSuccess: 0,
    publishFailed: 0,
    successRate: null,
    rateLimitCount: 0,
    lastError: '未配置凭证',
    remark: '待接入',
    createdAt: now(),
    updatedAt: now(),
  },
];

/* ============================ 智能获客 ============================ */

const comments: any[] = [
  {
    id: 1, teamId: 2, accountId: 1, platform: 'xiaohongshu', platformCommentId: 'c1',
    contentText: '这个多少米呀？学生党能承受吗', authorName: '小圆', sourceContentId: 2,
    intent: 'consult', riskLevel: 'low', decision: 'auto_reply', hitRule: null,
    replied: false, replyText: null, repliedAt: null, escalated: false, createdAt: now(), updatedAt: now(),
  },
  {
    id: 2, teamId: 2, accountId: 1, platform: 'xiaohongshu', platformCommentId: 'c2',
    contentText: '买了之后拉肚子，我要退款！', authorName: '愤怒消费者', sourceContentId: 2,
    intent: 'complaint', riskLevel: 'high', decision: 'forbidden', hitRule: '高风险词：退款',
    replied: false, replyText: null, repliedAt: null, escalated: true, createdAt: now(), updatedAt: now(),
  },
  {
    id: 3, teamId: 1, accountId: 3, platform: 'bilibili', platformCommentId: 'c3',
    contentText: '博主讲得很清楚，已经三连了', authorName: '数码控', sourceContentId: 3,
    intent: 'praise', riskLevel: 'low', decision: 'auto_reply', hitRule: null,
    replied: true, replyText: '谢谢支持，后续还会更新更多实测～', repliedAt: now(), escalated: false, createdAt: now(), updatedAt: now(),
  },
  {
    id: 4, teamId: 1, accountId: 3, platform: 'bilibili', platformCommentId: 'c4',
    contentText: '隔壁那家的性价比更高吧', authorName: '路人甲', sourceContentId: 3,
    intent: 'competitor', riskLevel: 'medium', decision: 'review', hitRule: '敏感词：竞品对比',
    replied: false, replyText: null, repliedAt: null, escalated: false, createdAt: now(), updatedAt: now(),
  },
  {
    id: 5, teamId: 2, accountId: 2, platform: 'douyin', platformCommentId: 'c5',
    contentText: '用了两周没什么效果，是不是虚假宣传', authorName: ' skeptic', sourceContentId: 4,
    intent: 'aftersale', riskLevel: 'medium', decision: 'review', hitRule: '敏感词：虚假宣传',
    replied: false, replyText: null, repliedAt: null, escalated: false, createdAt: now(), updatedAt: now(),
  },
];

const sessions: any[] = [
  {
    id: 1, teamId: 2, accountId: 1, platform: 'xiaohongshu', platformUserId: 'u1', userNick: '小鱼干',
    status: 'open', assignedTo: null, assignedName: null, unread: 2,
    sourceCommentId: 1, sourceContentId: 2, lastMessageAt: now(), createdAt: now(), updatedAt: now(),
  },
  {
    id: 2, teamId: 1, accountId: 3, platform: 'bilibili', platformUserId: 'u2', userNick: '数码控',
    status: 'pending', assignedTo: 3, assignedName: '李审核', unread: 0,
    sourceCommentId: 3, sourceContentId: 3, lastMessageAt: now(), createdAt: now(), updatedAt: now(),
  },
];

const dmMessages: any[] = [
  { id: 1, sessionId: 1, direction: 'in', content: '你好，想问一下胶原饮怎么买？', usedLeadCard: false, createdBy: null, blocked: false, blockedReason: null, createdAt: now() },
  { id: 2, sessionId: 1, direction: 'out', content: '亲，可以通过主页商品链接下单哦～', usedLeadCard: false, createdBy: '赵客服', blocked: false, blockedReason: null, createdAt: now() },
  { id: 3, sessionId: 1, direction: 'in', content: '有没有优惠呀', usedLeadCard: false, createdBy: null, blocked: false, blockedReason: null, createdAt: now() },
  { id: 4, sessionId: 2, direction: 'in', content: '想合作投稿，怎么联系？', usedLeadCard: false, createdBy: null, blocked: false, blockedReason: null, createdAt: now() },
];

const leads: any[] = [
  {
    id: 1, teamId: 2, sourcePlatform: 'xiaohongshu', sourceAccountId: 1, sourceContentId: 2,
    sourceCommentId: 1, sourceSessionId: 1, contactName: '小鱼干',
    contactStatus: 'qualified', consentFlag: true, stopFlag: false, assignedTo: 4, assignedName: '赵客服',
    remark: '已下单，可复购', createdAt: now(), updatedAt: now(),
  },
  {
    id: 2, teamId: 1, sourcePlatform: 'bilibili', sourceAccountId: 3, sourceContentId: 3,
    sourceCommentId: 3, sourceSessionId: 2, contactName: '数码控',
    contactStatus: 'contacted', consentFlag: true, stopFlag: false, assignedTo: 3, assignedName: '李审核',
    poolStatus: 'owned', lastContactAt: now(), nextFollowUpAt: now(),
    remark: '', createdAt: now(), updatedAt: now(),
  },
  {
    id: 3, teamId: 2, sourcePlatform: 'douyin', sourceAccountId: 2, sourceContentId: 4,
    sourceCommentId: 5, sourceSessionId: null, contactName: 'skeptic',
    contactStatus: 'new', consentFlag: false, stopFlag: false, assignedTo: null, assignedName: null,
    remark: '售后跟进中', createdAt: now(), updatedAt: now(),
  },
  {
    id: 4, teamId: 2, sourcePlatform: 'xiaohongshu', sourceAccountId: 1, sourceContentId: 2,
    sourceCommentId: 2, sourceSessionId: null, contactName: '愤怒消费者',
    contactStatus: 'lost', consentFlag: false, stopFlag: true, assignedTo: null, assignedName: null,
    remark: '投诉客户，已标记停止触达', createdAt: now(), updatedAt: now(),
  },
];

/** 线索跟进时间线（演示） */
const leadActivities: any[] = [
  {
    id: 1, teamId: 2, leadId: 1, type: 'system', content: '线索创建（来源：xiaohongshu）',
    fromStatus: null, toStatus: 'new', operatorId: null, operatorName: 'form-submit',
    nextFollowUpAt: null, createdAt: now(),
  },
  {
    id: 2, teamId: 2, leadId: 1, type: 'assign', content: '认领线索（赵客服）',
    fromStatus: null, toStatus: null, operatorId: 4, operatorName: '赵客服',
    nextFollowUpAt: null, createdAt: now(),
  },
  {
    id: 3, teamId: 1, leadId: 2, type: 'call', content: '已电话沟通，客户确认合作意向，约定下周寄样',
    fromStatus: 'new', toStatus: 'contacted', operatorId: 3, operatorName: '李审核',
    nextFollowUpAt: now(), createdAt: now(),
  },
];

/** 客户主数据：按「团队 + 姓名」从线索归并生成（演示态） */
const contacts: any[] = (() => {
  const map = new Map<string, any>();
  const list: any[] = [];
  for (const l of leads) {
    const name = (l.contactName || '').trim();
    if (!name) continue;
    const key = `${l.teamId ?? 0}:${name}`;
    let c = map.get(key);
    if (!c) {
      c = {
        id: nextId(), teamId: l.teamId ?? null, name, phone: null, email: null,
        platforms: [] as string[], leadCount: 0, qualifiedCount: 0, aiScore: null,
        lastContactAt: null, remark: '', createdAt: now(), updatedAt: now(),
      };
      map.set(key, c);
      list.push(c);
    }
    l.contactId = c.id;
    c.leadCount += 1;
    if (l.contactStatus === 'qualified') c.qualifiedCount += 1;
    const score = l.aiScore ?? ((l.id * 37) % 55) + 45;
    c.aiScore = Math.max(c.aiScore || 0, score);
    if (l.lastContactAt && (!c.lastContactAt || new Date(l.lastContactAt) > new Date(c.lastContactAt))) {
      c.lastContactAt = l.lastContactAt;
    }
    if (l.sourcePlatform && !c.platforms.includes(l.sourcePlatform)) c.platforms.push(l.sourcePlatform);
  }
  return list;
})();

/** 渠道成本（演示态）：用于 ROI / CPL 看板 */
const channelCosts: any[] = [
  { id: nextId(), teamId: 2, channel: 'xiaohongshu', campaign: '春季种草', periodStart: now(), periodEnd: now(), amount: 12000, note: '达人投放', createdBy: '当前用户', createdAt: now() },
  { id: nextId(), teamId: 2, channel: 'douyin', campaign: '信息流', periodStart: now(), periodEnd: now(), amount: 8000, note: '', createdBy: '当前用户', createdAt: now() },
  { id: nextId(), teamId: 1, channel: 'bilibili', campaign: 'UP 主合作', periodStart: now(), periodEnd: now(), amount: 6000, note: '', createdBy: '当前用户', createdAt: now() },
];

const rules: any[] = [
  {
    id: 1, teamId: null, intent: 'consult', platform: '*',
    variants: [
      '亲，价格在主页商品链接里哦，下单还有新人券～',
      '感谢关注！这款目前有活动价，点主页链接就能看到～',
      '你好呀，具体价格可以看下主页橱窗，现在有优惠～',
    ],
    autoReply: true, frequency: { dayComment: 50, dayDm: 100, hourTouch: 20 }, enabled: true,
  },
  {
    id: 2, teamId: null, intent: 'praise', platform: '*',
    variants: [
      '谢谢支持，后续还会更新更多实测内容～',
      '感谢喜欢！有什么想看的选题可以留言告诉我～',
      '被夸到了！会继续加油产出好内容～',
    ],
    autoReply: true, frequency: { dayComment: 80, dayDm: 100, hourTouch: 30 }, enabled: true,
  },
  {
    id: 3, teamId: null, intent: 'aftersale', platform: '*',
    variants: [
      '非常抱歉给你带来困扰，方便私信说明具体情况吗？我们尽快处理～',
      '你好，售后问题请私信我们，会有专人跟进～',
      '抱歉让你不满意，私信我们帮你核实处理～',
    ],
    autoReply: false, frequency: { dayComment: 30, dayDm: 60, hourTouch: 10 }, enabled: true,
  },
];

/** 演示用的规则打分（与后端 SENSITIVE_WORDS / HIGH_RISK_WORDS 保持一致） */
const SENSITIVE = ['退款', '投诉', '举报', '维权', '骗子', '虚假宣传', '疗效', '治愈', '根治', '包好', '未成年', '刷单', '代购'];
const HIGH_RISK = ['投诉', '举报', '维权', '退款', '疗效', '治愈', '根治', '未成年'];
const CONTACT_RE = /(微信|weixin|wx|wechat|电话|手机|加我|私聊我|\bqq\b|1[3-9]\d{9})/i;

function scoreComment(row: any): void {
  const hit = SENSITIVE.filter((w) => row.contentText.includes(w));
  const high = HIGH_RISK.filter((w) => row.contentText.includes(w));
  if (high.length) {
    row.riskLevel = 'high';
    row.decision = 'forbidden';
    row.escalated = true;
    row.hitRule = `高风险词：${high.join('、')}`;
    row.intent = row.intent || 'complaint';
  } else if (hit.length) {
    row.riskLevel = 'medium';
    row.decision = 'review';
    row.hitRule = `敏感词：${hit.join('、')}`;
  }
}

/* ============================ 内容与生成任务 ============================ */

/** 图片生成历史（演示态，内存存储） */
const imageGenerations: any[] = [];
let imageGenerationSeq = 0;
function nextImageGenerationId(): number {
  imageGenerationSeq += 1;
  return imageGenerationSeq;
}

const contents: any[] = [
  {
    id: 1,
    teamId: 2,
    title: '胶原饮种草笔记（AI 初稿）',
    body: '这款胶原饮主打 0 蔗糖、便携装，适合早八人随身带。每天一支，口感清爽不腻。',
    aiRawVersion: '这款胶原饮主打 0 蔗糖、便携装，适合早八人随身带。每天一支，口感清爽不腻。',
    promptTemplateId: 1,
    aiModel: 'gpt-4o',
    humanEdited: false,
    editRatio: 0,
    platformVariants: {},
    reviewStatus: 'pending',
    reviewNote: null,
    topic: '胶原饮',
    createdBy: '王运营',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 2,
    teamId: 2,
    title: '胶原饮种草笔记（人工改写）',
    body: '姐妹们！挖到一款真正 0 蔗糖的胶原饮✨ 小小一支塞包里就走，早八赶地铁也能随手来一支～喝起来是清爽的果味，完全不齁，坚持喝了一个月，感觉状态有在变好，冲！',
    aiRawVersion: '这款胶原饮主打 0 蔗糖、便携装，适合早八人随身带。每天一支，口感清爽不腻。',
    promptTemplateId: 1,
    aiModel: 'gpt-4o',
    humanEdited: true,
    editRatio: 78,
    platformVariants: { xiaohongshu: { title: '0 蔗糖胶原饮｜早八人的续命水', tags: ['胶原饮', '0蔗糖'] } },
    reviewStatus: 'approved',
    reviewNote: '修改率达标，语气合规',
    topic: '胶原饮',
    createdBy: '王运营',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 3,
    teamId: 1,
    title: '数码好物盘点（待改）',
    body: '本期盘点 5 款数码好物，覆盖充电、音频、收纳三类场景。',
    aiRawVersion: '本期盘点 5 款数码好物，覆盖充电、音频、收纳三类场景。',
    promptTemplateId: 4,
    aiModel: 'glm-4-plus',
    humanEdited: true,
    editRatio: 22,
    platformVariants: {},
    reviewStatus: 'pending',
    reviewNote: null,
    topic: '数码',
    createdBy: '李审核',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 4,
    teamId: 1,
    title: '618 预热草稿',
    body: '618 预热文案草稿，待补充利益点。',
    aiRawVersion: null,
    promptTemplateId: null,
    aiModel: null,
    humanEdited: false,
    editRatio: 0,
    platformVariants: {},
    reviewStatus: 'draft',
    reviewNote: null,
    topic: '618',
    createdBy: '李审核',
    createdAt: now(),
    updatedAt: now(),
  },
];

const generationTasks: any[] = [
  {
    id: 1,
    teamId: 2,
    type: 'video',
    modelId: 4,
    modelKey: 'cogvideox-2',
    prompt: '一支 30 秒的胶原饮口播视频，明亮清新风格',
    status: 'completed',
    progress: 100,
    result: JSON.stringify({ assetId: 2, model: 'cogvideox-2' }),
    resultAssetId: 2,
    errorMessage: null,
    queueJobId: 'gen-1',
    createdBy: '王运营',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 2,
    teamId: 2,
    type: 'text',
    modelId: 1,
    modelKey: 'gpt-4o',
    prompt: '为胶原饮写 3 个小红书标题',
    status: 'failed',
    progress: 40,
    result: null,
    resultAssetId: null,
    errorMessage: '模型调用超时',
    queueJobId: 'gen-2',
    createdBy: '王运营',
    createdAt: now(),
    updatedAt: now(),
  },
];

/** 简易差异率：按最长公共前缀占比粗算，够演示修改率卡口 */
function diffRatio(a: string, b: string): number {
  if (!a) return b ? 100 : 0;
  let same = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) if (a[i] === b[i]) same += 1;
  return Math.min(100, Math.round(((a.length - same) / a.length) * 100));
}

/* ============================ 发布任务 ============================ */

const hoursFromNow = (h: number) => new Date(Date.now() + h * 3_600_000);

/** 内容生产协作任务（演示数据） */
const opsTasks: any[] = [
  {
    id: 1, teamId: 2, title: '整理 Q4 小红书选题清单', description: '按人群与场景列 10 个选题，标注关键词与预期产出形式。',
    type: 'topic', status: 'todo', priority: 'high', assigneeId: 1, assigneeName: '王运营',
    dueAt: dayOffset(1), sourceType: 'goal', sourceId: null, sourceTitle: 'Q4 小红书种草专项',
    createdBy: '王运营', completedAt: null, createdAt: now(), updatedAt: now(),
  },
  {
    id: 2, teamId: 2, title: '完成胶原饮图文初稿', description: '基于已通过审核的选题产出正文 + 3 个候选标题。',
    type: 'content', status: 'doing', priority: 'medium', assigneeId: 2, assigneeName: '李编辑',
    dueAt: dayOffset(2), sourceType: 'content', sourceId: 2, sourceTitle: '胶原饮种草笔记（人工改写）',
    createdBy: '王运营', completedAt: null, createdAt: now(), updatedAt: now(),
  },
  {
    id: 3, teamId: 2, title: '复核多平台版本合规话术', description: '逐平台检查标题、正文与话题，命中禁用词的先回退。',
    type: 'review', status: 'review', priority: 'high', assigneeId: 3, assigneeName: '审核组',
    dueAt: dayOffset(-1), sourceType: 'goal', sourceId: null, sourceTitle: '多平台版本上线',
    createdBy: '王运营', completedAt: null, createdAt: now(), updatedAt: now(),
  },
  {
    id: 4, teamId: 2, title: '排期下周抖音 / 视频号发布', description: '按账号健康度与限流窗口错峰排期。',
    type: 'publish', status: 'todo', priority: 'medium', assigneeId: 1, assigneeName: '王运营',
    dueAt: dayOffset(5), sourceType: null, sourceId: null, sourceTitle: null,
    createdBy: '王运营', completedAt: null, createdAt: now(), updatedAt: now(),
  },
  {
    id: 5, teamId: 2, title: '回填上周平台数据并复盘', description: '同步 publish_metrics，输出高表现内容清单。',
    type: 'custom', status: 'done', priority: 'low', assigneeId: 2, assigneeName: '李编辑',
    dueAt: dayOffset(-3), sourceType: null, sourceId: null, sourceTitle: null,
    createdBy: '王运营', completedAt: now(), createdAt: now(), updatedAt: now(),
  },
];
function opsOverdue(t: any): boolean {
  return !!t.dueAt && t.status !== 'done' && new Date(t.dueAt).getTime() < Date.now();
}
function opsView(t: any): any {
  return { ...t, overdue: opsOverdue(t) };
}

const publishTasks: any[] = [
  {
    id: 1,
    teamId: 2,
    accountId: 1,
    platform: 'xiaohongshu',
    title: '胶原饮种草笔记（周三场）',
    body: '0 蔗糖也能很好喝，便携装随身带～',
    assetKeys: ['assets/2026/10/a1.png'],
    scheduledAt: hoursFromNow(2),
    executedAt: null,
    status: 'queued',
    queueJobId: 'publish-1-0',
    retryCount: 0,
    maxRetry: 5,
    errorCode: null,
    errorMessage: null,
    platformPostId: null,
    createdBy: '王运营',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 2,
    teamId: 2,
    accountId: 1,
    platform: 'xiaohongshu',
    title: '胶原饮种草笔记（周一场）',
    body: '早八人的续命水',
    assetKeys: [],
    scheduledAt: hoursFromNow(-20),
    executedAt: hoursFromNow(-20),
    status: 'completed',
    queueJobId: 'publish-2-0',
    retryCount: 0,
    maxRetry: 5,
    errorCode: null,
    errorMessage: null,
    platformPostId: 'xhs_6601',
    createdBy: '王运营',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 3,
    teamId: 1,
    accountId: 3,
    platform: 'bilibili',
    title: '数码好物盘点',
    body: '本期盘点 5 款值得买的数码小物',
    assetKeys: [],
    scheduledAt: hoursFromNow(-5),
    executedAt: hoursFromNow(-5),
    status: 'failed',
    queueJobId: 'publish-3-2',
    retryCount: 2,
    maxRetry: 5,
    errorCode: 'AUTH_MISSING',
    errorMessage: '未配置凭证（AUTH_MISSING）',
    platformPostId: null,
    createdBy: '王运营',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 4,
    teamId: 1,
    accountId: 3,
    platform: 'bilibili',
    title: '618 预热视频',
    body: '预热视频正文',
    assetKeys: [],
    scheduledAt: hoursFromNow(-30),
    executedAt: hoursFromNow(-30),
    status: 'manual',
    queueJobId: 'publish-4-5',
    retryCount: 5,
    maxRetry: 5,
    errorCode: 'PLATFORM_ERROR',
    errorMessage: '重试已达上限，转人工处理',
    platformPostId: null,
    createdBy: '王运营',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 5,
    teamId: 3,
    accountId: 5,
    platform: 'wechat',
    title: '服务号图文（已取消）',
    body: '原文已作废',
    assetKeys: [],
    scheduledAt: hoursFromNow(26),
    executedAt: null,
    status: 'cancelled',
    queueJobId: null,
    retryCount: 0,
    maxRetry: 5,
    errorCode: null,
    errorMessage: null,
    platformPostId: null,
    createdBy: '系统管理员',
    createdAt: now(),
    updatedAt: now(),
  },
];

/* ============================ 组织与审计 ============================ */

/** 演示态当前角色（localStorage 之外的一份运行时副本，登录时覆盖） */
let currentRole = 'admin';

const roleDefs: any[] = [
  { id: 1, code: 'admin', name: '超级管理员', permissions: ['*'], remark: '全部权限' },
  {
    id: 2,
    code: 'operator',
    name: '运营',
    permissions: ['dashboard', 'create', 'ai', 'assets', 'accounts', 'publish', 'analytics'],
    remark: '内容生产与矩阵分发',
  },
  {
    id: 3,
    code: 'reviewer',
    name: '审核员',
    permissions: ['dashboard', 'create-content', 'create-review', 'create-templates', 'assets', 'compliance', 'ai-prompts'],
    remark: '聚焦待审核内容与敏感词',
  },
  { id: 4, code: 'agent', name: '客服 / 获客', permissions: ['dashboard', 'engagement', 'analytics-funnel'], remark: '收件箱与线索' },
  { id: 5, code: 'viewer', name: '只读观察者', permissions: ['dashboard', 'analytics'], remark: '只读' },
];

const teams: any[] = [
  { id: 1, name: '默认团队', parentId: null, createdAt: now() },
  { id: 2, name: '华东 MCN', parentId: 1, createdAt: now() },
  { id: 3, name: '品牌自营', parentId: 1, createdAt: now() },
];

const users: any[] = [
  { id: 1, name: '系统管理员', email: 'admin@example.com', roleCode: 'admin', teamId: 1, teamName: '默认团队', status: 'active', createdAt: now(), updatedAt: now() },
  { id: 2, name: '王运营', email: 'operator@example.com', roleCode: 'operator', teamId: 2, teamName: '华东 MCN', status: 'active', createdAt: now(), updatedAt: now() },
  { id: 3, name: '李审核', email: 'reviewer@example.com', roleCode: 'reviewer', teamId: 1, teamName: '默认团队', status: 'active', createdAt: now(), updatedAt: now() },
  { id: 4, name: '赵客服', email: 'agent@example.com', roleCode: 'agent', teamId: 2, teamName: '华东 MCN', status: 'active', createdAt: now(), updatedAt: now() },
];

const auditLogs: any[] = [
  { id: 1, userId: 1, userName: '系统管理员', action: 'auth.login', targetType: 'user', targetId: '1', detail: { email: 'admin@example.com' }, ip: '127.0.0.1', createdAt: now() },
  { id: 2, userId: 1, userName: '系统管理员', action: 'post /ai/providers', targetType: 'http', targetId: 'post /ai/providers', detail: { name: 'OpenAI 官方', apiKey: '***' }, ip: '127.0.0.1', createdAt: now() },
  { id: 3, userId: 2, userName: '王运营', action: 'post /prompts', targetType: 'http', targetId: 'post /prompts', detail: { code: 'xhs.title.generate' }, ip: '127.0.0.1', createdAt: now() },
  { id: 4, userId: 2, userName: '王运营', action: 'post /mcp/servers/1/connect', targetType: 'http', targetId: 'post /mcp/servers/1/connect', detail: null, ip: '127.0.0.1', createdAt: now() },
  { id: 5, userId: 1, userName: '系统管理员', action: 'user.create', targetType: 'user', targetId: '4', detail: { email: 'agent@example.com', roleCode: 'agent' }, ip: '127.0.0.1', createdAt: now() },
];

/* ============================ 合规：敏感词库 ============================ */

/** 可变词库：批量导入 / 新增 / 删除后，合规预检立即使用最新词表 */
const sensitiveWords: any[] = [
  { id: 1, category: 'abuse', word: '退款', level: 'high', action: 'block', enabled: true },
  { id: 2, category: 'abuse', word: '投诉', level: 'high', action: 'block', enabled: true },
  { id: 3, category: 'ad', word: '虚假宣传', level: 'medium', action: 'review', enabled: true },
  { id: 4, category: 'ad', word: '加微信', level: 'medium', action: 'review', enabled: true },
  { id: 5, category: 'abuse', word: '骗子', level: 'medium', action: 'review', enabled: true },
  { id: 6, category: 'competitor', word: '别家更好', level: 'low', action: 'review', enabled: true },
];

/** 与后端 SensitiveWordService 对齐的风险权重 */
const LEVEL_WEIGHT: Record<string, number> = { high: 45, medium: 20, low: 8 };

function findPositions(text: string, word: string): number[] {
  const out: number[] = [];
  if (!word) return out;
  let idx = text.indexOf(word);
  while (idx !== -1) {
    out.push(idx);
    idx = text.indexOf(word, idx + word.length);
  }
  return out;
}

/** 与后端 scan() 一致的单条预检实现 */
function scanOne(raw: string, mask?: boolean): any {
  const text = String(raw ?? '');
  if (!text.trim()) return { text, level: 'low', score: 0, action: 'pass', hits: [], summary: '文本为空，无需检测' };

  const hits = sensitiveWords
    .filter((w) => w.enabled !== false)
    .map((w) => {
      const positions = findPositions(text, w.word);
      return positions.length
        ? { word: w.word, level: w.level, action: w.action, category: w.category, count: positions.length, positions }
        : null;
    })
    .filter(Boolean) as any[];
  hits.sort((a, b) => (LEVEL_WEIGHT[b.level] || 0) - (LEVEL_WEIGHT[a.level] || 0) || b.count - a.count);

  const level = hits.some((h) => h.level === 'high') ? 'high' : hits.some((h) => h.level === 'medium') ? 'medium' : 'low';
  const action = hits.some((h) => h.action === 'block')
    ? 'block'
    : hits.some((h) => h.action === 'mask')
      ? 'mask'
      : hits.some((h) => h.action === 'review')
        ? 'review'
        : 'pass';
  const score = Math.min(100, hits.reduce((sum, h) => sum + (LEVEL_WEIGHT[h.level] || 0), 0));

  const high = hits.filter((h) => h.level === 'high').length;
  const medium = hits.filter((h) => h.level === 'medium').length;
  const low = hits.length - high - medium;
  const parts = [high ? `高 ${high}` : '', medium ? `中 ${medium}` : '', low ? `低 ${low}` : ''].filter(Boolean);
  const actionText: Record<string, string> = {
    block: '建议禁止发布并转人工复核',
    mask: '建议对命中词打码后再发布',
    review: '建议转人工复核后发布',
    pass: '可正常发布',
  };

  const result: any = {
    text,
    level,
    score,
    action,
    hits,
    summary: hits.length ? `命中 ${hits.length} 个敏感词（${parts.join(' / ')}），${actionText[action]}` : '未命中敏感词，可正常发布',
  };
  if (mask) {
    let out = text;
    for (const word of [...hits].sort((a, b) => b.word.length - a.word.length).map((h) => h.word)) {
      out = out.split(word).join('*'.repeat(Math.max(1, word.length)));
    }
    result.maskedText = out;
  }
  return result;
}

/* ============================ 通知中心 ============================ */

/** 可变通知列表（演示模式下已读 / 删除即时生效） */
const notifications: any[] = [
  {
    id: 1, teamId: null, level: 'warning', category: 'account', title: '账号登录态即将过期',
    text: '账号 @数码评测君 登录态将在 2 天后过期，请及时轮换凭证', linkPath: '/accounts/credentials',
    source: 'account.expire', read: false, readAt: null, createdAt: new Date(Date.now() - 1_800_000),
  },
  {
    id: 2, teamId: null, level: 'danger', category: 'publish', title: '平台限流触发',
    text: '抖音平台近 1 小时限流触发 3 次，已自动降速排队（限流不判失败）', linkPath: '/publish/ratelimit',
    source: 'publish.ratelimit', read: false, readAt: null, createdAt: new Date(Date.now() - 4_200_000),
  },
  {
    id: 3, teamId: 1, level: 'danger', category: 'compliance', title: '评论命中熔断规则',
    text: '评论「退款」类命中高风险词，已熔断并转入人工处理队列', linkPath: '/engagement/comments',
    source: 'engagement.risk', read: false, readAt: null, createdAt: new Date(Date.now() - 7_200_000),
  },
  {
    id: 4, teamId: null, level: 'info', category: 'system', title: '平台规则更新',
    text: '小红书更新了商业推广内容标注要求，请在合规中心查看后再排期', linkPath: '/compliance/words',
    source: 'compliance.rule', read: true, readAt: new Date(Date.now() - 3_600_000), createdAt: new Date(Date.now() - 86_400_000),
  },
];

/* ============================ 对外 API ============================ */

/** 给定日期距今的天数（负数表示已过期） */
const daysBetween = (date: any) => Math.ceil((new Date(date).getTime() - Date.now()) / 86_400_000);

const paged = (rows: any[], q: any = {}) => {
  const page = Number(q.page) || 1;
  const pageSize = Number(q.pageSize) || 20;
  const kw = (q.keyword || '').trim();
  let list = rows;
  if (kw) list = list.filter((r) => JSON.stringify(r).includes(kw));
  if (q.capability) list = list.filter((r) => r.capability === q.capability);
  if (q.scene) list = list.filter((r) => r.scene === q.scene);
  if (q.platform) list = list.filter((r) => r.platform === q.platform);
  if (q.status) list = list.filter((r) => r.status === q.status);
  return { list: list.slice((page - 1) * pageSize, page * pageSize), total: list.length, page, pageSize };
};

/** 自定义平台（mock 内存存储，手动接入更多平台） */
const customPlatforms: any[] = [];
/** 内置平台能力矩阵（发布器均为真实 HTTP 实现，配置应用凭证后即可发布） */
const builtinPlatformCaps: any[] = [
  { platform: 'douyin', label: '抖音', apiPublish: true, rpaFallback: true, commentIngest: true, dmInbox: true, rateLimitSupported: true, status: 'stub', note: '开放平台发布接口已接入，配置应用凭证后真实发布；未配置时任务转人工。' },
  { platform: 'xiaohongshu', label: '小红书', apiPublish: true, rpaFallback: true, commentIngest: true, dmInbox: true, rateLimitSupported: true, status: 'stub', note: '发布接口需机构权限，配置后走真实接口，否则转人工（不做私有协议绕过）。' },
  { platform: 'bilibili', label: 'B站', apiPublish: true, rpaFallback: true, commentIngest: true, dmInbox: false, rateLimitSupported: true, status: 'stub', note: '创作中心开放接口已接入，凭证走 OAuth；评论采集规划中。' },
  { platform: 'kuaishou', label: '快手', apiPublish: true, rpaFallback: true, commentIngest: true, dmInbox: true, rateLimitSupported: true, status: 'stub', note: '开放平台接口已接入；矩阵批量风控较强，建议使用时间随机化。' },
  { platform: 'wechat', label: '微信 / 视频号', apiPublish: true, rpaFallback: true, commentIngest: false, dmInbox: false, rateLimitSupported: true, status: 'stub', note: '公众号发布接口已接入（access_token 参数鉴权），私信/评论受限。' },
  { platform: 'weibo', label: '微博', apiPublish: true, rpaFallback: true, commentIngest: true, dmInbox: false, rateLimitSupported: true, status: 'stub', note: '微博开放平台 statuses/share 接口已接入，图文为主。' },
];

/* ============================ 数据回填 ============================ */

/** 已发布内容的数据快照（演示：内存保存，覆盖式更新） */
const publishMetrics: any[] = [];

/** 按任务 ID 推导稳定的演示指标，保证刷新前后一致 */
function buildMetricRow(task: any): any {
  const seed = Number(task.id) * 37 + Number(task.accountId || 1) * 11;
  const views = 1200 + (seed % 4800);
  const likes = Math.round(views * (0.04 + (seed % 5) / 100));
  const comments = Math.round(views * (0.004 + (seed % 3) / 1000));
  const shares = Math.round(views * 0.008);
  const collects = Math.round(views * 0.012);
  return {
    id: publishMetrics.length + 1,
    taskId: task.id,
    teamId: task.teamId ?? null,
    contentId: task.contentId ?? null,
    accountId: task.accountId,
    platform: task.platform,
    platformPostId: task.platformPostId,
    views, likes, comments, shares, collects, followers: 0,
    raw: JSON.stringify({ demo: true, platform: task.platform }),
    fetchedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    title: task.title,
    stale: false,
  };
}

function ensureMetrics(): void {
  for (const t of publishTasks) {
    if (t.status === 'completed' && t.platformPostId && !publishMetrics.some((m) => m.taskId === t.id)) {
      publishMetrics.push(buildMetricRow(t));
    }
  }
}

/* ============================ 开放平台应用配置 ============================ */

/** 平台应用凭证（演示：仅抖音已配置，其余待配置） */
const platformApps: Record<string, any> = {
  douyin: { appId: 'aw8demo123456', appSecret: 'demo', configured: true, redirectUri: 'http://127.0.0.1:3000/api/accounts/oauth/callback', authorizeUrl: 'https://open.douyin.com/platform/oauth/connect/', scope: 'user_info,video.create,video.data' },
  xiaohongshu: { appId: '', appSecret: '', configured: false, redirectUri: 'http://127.0.0.1:3000/api/accounts/oauth/callback', authorizeUrl: 'https://ark.xiaohongshu.com/ark/authorization', scope: 'note.publish' },
  bilibili: { appId: '', appSecret: '', configured: false, redirectUri: 'http://127.0.0.1:3000/api/accounts/oauth/callback', authorizeUrl: 'https://api.bilibili.com/oauth2/authorize', scope: 'user_info,archive.add' },
  kuaishou: { appId: '', appSecret: '', configured: false, redirectUri: 'http://127.0.0.1:3000/api/accounts/oauth/callback', authorizeUrl: 'https://open.kuaishou.com/oauth2/authorize', scope: 'user_info,photo.publish' },
  wechat: { appId: '', appSecret: '', configured: false, redirectUri: 'http://127.0.0.1:3000/api/accounts/oauth/callback', authorizeUrl: 'https://open.weixin.qq.com/connect/oauth2/authorize', scope: 'snsapi_userinfo' },
  weibo: { appId: '', appSecret: '', configured: false, redirectUri: 'http://127.0.0.1:3000/api/accounts/oauth/callback', authorizeUrl: 'https://api.weibo.com/oauth2/authorize', scope: 'all' },
};

/* ============================ AI 用量（演示数据） ============================ */

const AI_SCENES = ['content_generate', 'prompt_test', 'model_test', 'invoke'];

/** 近 30 天调用流水：按天数与序号推导，刷新后保持一致 */
const aiUsageLogs: any[] = (() => {
  const out: any[] = [];
  const base = Date.now();
  for (let d = 29; d >= 0; d -= 1) {
    const count = 2 + ((d * 7) % 5);
    for (let i = 0; i < count; i += 1) {
      const model: any = (models as any[])[(d + i) % Math.max(1, (models as any[]).length)] || { modelKey: 'demo-model' };
      const promptTokens = 200 + ((d * 37 + i * 53) % 900);
      const completionTokens = 100 + ((d * 29 + i * 41) % 700);
      const totalTokens = promptTokens + completionTokens;
      const inPrice = Number(model.inputPrice ?? 2);
      const outPrice = Number(model.outputPrice ?? 8);
      const cost = (promptTokens / 1000) * inPrice + (completionTokens / 1000) * outPrice;
      out.push({
        id: out.length + 1,
        teamId: 1,
        modelKey: model.modelKey,
        scene: AI_SCENES[(d + i) % AI_SCENES.length],
        promptTokens,
        completionTokens,
        totalTokens,
        latencyMs: 600 + ((d * 13 + i * 7) % 1500),
        cost: Number(cost.toFixed(6)),
        success: true,
        createdBy: '当前用户',
        createdAt: new Date(base - d * 86_400_000 - i * 3_600_000),
      });
    }
  }
  return out;
})();

/* ============================ 品牌知识库（演示数据） ============================ */

const knowledgeEntries: any[] = [
  {
    id: 1, teamId: null, type: 'brand',
    title: '品牌调性与语气',
    content: '品牌名「轻野」；语气真诚克制，不夸张承诺；避免「最」「第一」「绝对」等绝对化用语；emoji 每次不超过 2 个。',
    tags: '品牌,调性,语气,轻野', priority: 60, enabled: true,
    createdBy: '系统管理员', createdAt: new Date(Date.now() - 12 * 86_400_000), updatedAt: new Date(),
  },
  {
    id: 2, teamId: null, type: 'product',
    title: '轻野空气炸锅 K3 参数',
    content: '容量 5.5L，功率 1500W，8 种预设菜单，可视窗口；日常价 399 元，活动价 299 元（以店铺实际活动为准）；整机保修 1 年。',
    tags: '空气炸锅,K3,参数,价格,保修', priority: 50, enabled: true,
    createdBy: '系统管理员', createdAt: new Date(Date.now() - 10 * 86_400_000), updatedAt: new Date(),
  },
  {
    id: 3, teamId: null, type: 'faq',
    title: '售后与退换常见问题',
    content: '支持 7 天无理由退换（不影响二次销售）；质量问题 15 天内可换新；退换需保留包装与配件，运费由责任方承担。',
    tags: '售后,退货,换货,运费,FAQ', priority: 40, enabled: true,
    createdBy: '客服组', createdAt: new Date(Date.now() - 6 * 86_400_000), updatedAt: new Date(),
  },
  {
    id: 4, teamId: null, type: 'policy',
    title: '食品类内容合规话术',
    content: '不得宣称治疗、减肥、降三高等医疗功效；不得使用「纯天然无添加」等绝对化表述；涉及对比需注明来源。',
    tags: '合规,食品,功效,绝对化', priority: 30, enabled: true,
    createdBy: '合规组', createdAt: new Date(Date.now() - 3 * 86_400_000), updatedAt: new Date(),
  },
];

/** 多平台差异化版本规则（演示数据，与后端 platform-variant.rules.ts 保持一致） */
const VARIANT_RULES = [
  { code: 'douyin', label: '抖音', titleMax: 30, bodyMin: 60, bodyMax: 300, tagsMin: 3, tagsMax: 5, style: '强钩子开场、短句口语化', tagFormat: '#话题' },
  { code: 'xiaohongshu', label: '小红书', titleMax: 20, bodyMin: 100, bodyMax: 800, tagsMin: 4, tagsMax: 8, style: '第一人称种草、分点体验', tagFormat: '#话题' },
  { code: 'bilibili', label: 'B站', titleMax: 40, bodyMin: 150, bodyMax: 1000, tagsMin: 3, tagsMax: 6, style: '信息量优先、小标题分段', tagFormat: '#话题' },
  { code: 'kuaishou', label: '快手', titleMax: 30, bodyMin: 60, bodyMax: 300, tagsMin: 3, tagsMax: 5, style: '直白接地气、突出真实场景', tagFormat: '#话题' },
  { code: 'wechat', label: '视频号 / 公众号', titleMax: 32, bodyMin: 200, bodyMax: 1600, tagsMin: 0, tagsMax: 3, style: '完整叙事、结论克制', tagFormat: '#话题' },
  { code: 'weibo', label: '微博', titleMax: 28, bodyMin: 40, bodyMax: 300, tagsMin: 1, tagsMax: 3, style: '一句话结论、热点语境', tagFormat: '#话题#' },
  { code: 'other', label: '通用平台', titleMax: 40, bodyMin: 80, bodyMax: 1000, tagsMin: 2, tagsMax: 5, style: '通用社交媒体表达', tagFormat: '#话题' },
];

/** 演示模式的禁用词卡口，与后端默认词库一致（不提供绕过开关） */
const VARIANT_BLOCK_WORDS = ['退款', '投诉', '举报', '维权', '疗效', '治愈', '根治', '刷单'];
function variantBlocked(text: string): string[] {
  return VARIANT_BLOCK_WORDS.filter((w) => String(text || '').includes(w));
}
/** 与后端 appendVariantTags 同语义：已在正文出现的标签不重复追加 */
function appendVariantTagsMock(body: string, tags: string[], platform: string): string {
  const pending = (tags || [])
    .map((t) => String(t || '').replace(/^#|#$/g, '').trim())
    .filter((t) => t && !String(body || '').toLowerCase().includes(`#${t.toLowerCase()}`));
  if (!pending.length) return body;
  const suffix = pending.map((t) => (platform === 'weibo' ? `#${t}#` : `#${t}`)).join(' ');
  return `${String(body || '').trimEnd()}\n\n${suffix}`;
}

/** 内容版本历史：演示数据按内容惰性播种（保证每篇内容至少能看到创建 / 改稿两条快照） */
const contentVersionStore: Record<number, any[]> = {};
function makeContentVersion(c: any, type: string, note?: string): any {
  return {
    id: nextId(),
    contentId: c.id,
    teamId: c.teamId ?? null,
    title: c.title,
    body: c.body,
    tags: Array.isArray(c.tags) ? c.tags : [],
    assetIds: Array.isArray(c.assetIds) ? c.assetIds : [],
    mediaType: c.mediaType || 'text',
    platformVariants: c.platformVariants || {},
    snapshotType: type,
    note: note || null,
    createdBy: c.createdBy || null,
    createdAt: now(),
  };
}
function seedContentVersions(c: any): void {
  const id = Number(c.id);
  if (contentVersionStore[id]) return;
  const base = [
    makeContentVersion({ ...c, title: c.title, body: c.body }, 'create'),
    makeContentVersion(c, c.aiRawVersion ? 'generate' : 'edit'),
  ];
  if (c.reviewStatus === 'approved') base.push(makeContentVersion(c, 'approved'));
  // 时间倒序：最新在前
  base[0].createdAt = new Date(Date.now() - 3600_000).toISOString();
  base[1].createdAt = new Date(Date.now() - 1200_000).toISOString();
  if (base[2]) base[2].createdAt = new Date().toISOString();
  contentVersionStore[id] = base;
}

export const mock = {
  /* ---- AI ---- */
  listProviders: async () => providers.map((p) => ({ ...p, modelCount: models.filter((m) => m.providerId === p.id).length })),
  createProvider: async (dto: any) => {
    const row = { id: nextId(), hasKey: !!dto.apiKey, modelCount: 0, createdAt: now(), updatedAt: now(), ...dto, apiKey: undefined };
    providers.unshift(row);
    return row;
  },
  updateProvider: async (id: number, dto: any) => {
    const row = providers.find((p) => p.id === id);
    Object.assign(row, dto, { apiKey: undefined, hasKey: dto.apiKey ? true : row.hasKey, updatedAt: now() });
    return row;
  },
  removeProvider: async (id: number) => ({ id }),
  testProvider: async (_id: number) => ({ ok: true, latencyMs: 180, message: '连通正常', models: ['gpt-4o', 'gpt-4o-mini'] }),
  listModels: async (q: any) => paged(models, q),
  createModel: async (dto: any) => {
    const provider = providers.find((p) => p.id === dto.providerId);
    const row = {
      id: nextId(),
      providerName: provider?.name || '-',
      status: 'unknown',
      latencyMs: null,
      lastCheckAt: null,
      createdAt: now(),
      updatedAt: now(),
      ...dto,
    };
    models.unshift(row);
    return row;
  },
  updateModel: async (id: number, dto: any) => {
    const row = models.find((m) => m.id === id);
    Object.assign(row, dto, { updatedAt: now() });
    return row;
  },
  removeModel: async (id: number) => ({ id }),
  testModel: async (id: number) => {
    const row = models.find((m) => m.id === id);
    row.status = 'healthy';
    row.latencyMs = 700 + Math.floor(Math.random() * 600);
    row.lastCheckAt = now();
    return { ok: true, latencyMs: row.latencyMs, message: '返回正常' };
  },
  invoke: async (dto: any) => ({
    model: dto.modelKey || 'demo-model',
    content: `【演示输出】已收到你的提示词（${dto.prompt.length} 字）。接入真实模型后，这里返回模型生成结果。`,
    latencyMs: 860,
    usage: { promptTokens: 128, completionTokens: 64, totalTokens: 192 },
  }),

  /* ---- 多模态生成（演示：返回 SVG 占位图 / 短音频） ---- */
  aiGenerateImage: async (dto: any) => {
    const size = dto.size || '1024x1024';
    const [w, h] = size.split('x').map((n: string) => Number(n) || 1024);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#4d6bfe"/><stop offset="100%" stop-color="#9b5de5"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><text x="50%" y="44%" fill="#fff" font-size="42" text-anchor="middle" font-family="sans-serif">AI 演示图</text><text x="50%" y="55%" fill="#eeeeee" font-size="24" text-anchor="middle" font-family="sans-serif">${String(dto.prompt || '').slice(0, 24)}</text><text x="50%" y="65%" fill="#dddddd" font-size="18" text-anchor="middle" font-family="sans-serif">${size}</text></svg>`;
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    const n = Math.min(Number(dto.n) || 1, 4);
    const images = Array.from({ length: n }, () => ({ url, revisedPrompt: dto.prompt }));
    imageGenerations.unshift({
      id: nextImageGenerationId(),
      teamId: 2,
      mode: 'text2img',
      model: dto.modelKey || 'demo-image',
      prompt: dto.prompt || '',
      negativePrompt: dto.negativePrompt || null,
      size,
      style: dto.style || null,
      seed: dto.seed ?? null,
      n,
      images,
      createdBy: '当前用户',
      createdAt: now(),
    });
    return {
      model: dto.modelKey || 'demo-image',
      images,
      latencyMs: 1200,
    };
  },
  aiEditImage: async (dto: any) => {
    const size = dto.size || '1024x1024';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#17a673"/><stop offset="100%" stop-color="#4d6bfe"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><text x="50%" y="45%" fill="#fff" font-size="40" text-anchor="middle" font-family="sans-serif">图生图演示</text><text x="50%" y="56%" fill="#eeeeee" font-size="22" text-anchor="middle" font-family="sans-serif">${String(dto.prompt || '').slice(0, 24)}</text><text x="50%" y="66%" fill="#dddddd" font-size="18" text-anchor="middle">${size}</text></svg>`;
    const images = [{ url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, revisedPrompt: dto.prompt }];
    imageGenerations.unshift({
      id: nextImageGenerationId(),
      teamId: 2,
      mode: 'img2img',
      model: dto.modelKey || 'demo-image',
      prompt: dto.prompt || '',
      negativePrompt: dto.negativePrompt || null,
      size: dto.size || '1024x1024',
      style: dto.style || null,
      seed: dto.seed ?? null,
      n: 1,
      images,
      createdBy: '当前用户',
      createdAt: now(),
    });
    return { model: dto.modelKey || 'demo-image', images, latencyMs: 1500 };
  },
  aiImageHistory: async (q: any = {}) => {
    let list = imageGenerations;
    if (q?.mode) list = list.filter((g) => g.mode === q.mode);
    if (q?.keyword) list = list.filter((g) => String(g.prompt || '').includes(String(q.keyword)));
    return paged(list, { ...q });
  },
  aiRemoveImageGeneration: async (id: number) => {
    const i = imageGenerations.findIndex((g) => g.id === Number(id));
    if (i >= 0) imageGenerations.splice(i, 1);
    return { ok: true };
  },
  aiGenerateVideo: async (dto: any) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280"><rect width="100%" height="100%" fill="#1f2430"/><text x="50%" y="46%" fill="#fff" font-size="34" text-anchor="middle" font-family="sans-serif">视频生成演示</text><text x="50%" y="55%" fill="#9aa0aa" font-size="20" text-anchor="middle" font-family="sans-serif">${String(dto.prompt || '').slice(0, 22)}</text><text x="50%" y="63%" fill="#6b7280" font-size="16" text-anchor="middle">接入真实视频模型后可预览</text></svg>`;
    return {
      model: dto.modelKey || 'demo-video',
      videos: [{ url: '', coverUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` }],
      latencyMs: 3200,
      note: '演示模式不返回真实视频二进制，接入视频模型后返回 url',
    };
  },
  aiTts: async (dto: any) => {
    const sampleRate = 8000;
    const total = Math.floor(sampleRate * 0.6);
    const data = new Uint8Array(total * 2);
    for (let i = 0; i < total; i += 1) {
      const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.3 * 32767);
      data[i * 2] = v & 0xff;
      data[i * 2 + 1] = (v >> 8) & 0xff;
    }
    const header = new Uint8Array(44);
    const view = new DataView(header.buffer);
    const writeStr = (o: number, s: string) => {
      [...s].forEach((c, i) => {
        header[o + i] = c.charCodeAt(0);
      });
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + data.length, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, data.length, true);
    const bytes = new Uint8Array(header.length + data.length);
    bytes.set(header);
    bytes.set(data, 44);
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return { model: dto.modelKey || 'demo-tts', mimeType: 'audio/wav', audioBase64: btoa(bin), latencyMs: 600 };
  },

  /* ---- Prompt ---- */
  listPrompts: async (q: any) => paged(prompts, q),
  detailPrompt: async (id: number) => ({
    ...prompts.find((p) => p.id === id),
    versions: promptVersions.filter((v) => v.templateId === id),
  }),
  createPrompt: async (dto: any) => {
    const row = { id: nextId(), version: 1, status: dto.status || 'draft', createdAt: now(), updatedAt: now(), ...dto };
    prompts.unshift(row);
    promptVersions.push({ id: nextId(), templateId: row.id, version: 1, content: row.content, changeNote: '初始版本', createdBy: dto.createdBy, createdAt: now() });
    return row;
  },
  updatePrompt: async (id: number, dto: any) => {
    const row = prompts.find((p) => p.id === id);
    if (dto.content && dto.content !== row.content) {
      promptVersions.push({
        id: nextId(),
        templateId: id,
        version: row.version,
        content: row.content,
        changeNote: dto.changeNote || `修改前版本 v${row.version}`,
        createdBy: dto.createdBy,
        createdAt: now(),
      });
      row.version += 1;
    }
    Object.assign(row, dto, { updatedAt: now() });
    return row;
  },
  removePrompt: async (id: number) => ({ id }),
  renderPrompt: async (dto: any) => {
    const row = prompts.find((p) => p.id === dto.templateId);
    const content = row?.content || dto.content || '';
    const values = { ...(dto.variables || {}) };
    const rendered = content.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_a: string, k: string) => values[k] ?? `{{${k}}}`);
    const missing = (row?.variables || []).filter((v: any) => v.required !== false && !values[v.key]).map((v: any) => v.key);
    return { content: rendered, missing };
  },
  testPrompt: async (dto: any) => {
    const r = await mock.renderPrompt(dto);
    return {
      rendered: r.content,
      model: 'demo-model',
      content: `【演示输出】\n1. ${r.content.slice(0, 12)}…的 3 种写法\n2. （接入模型后返回真实结果）`,
      latencyMs: 920,
      usage: { totalTokens: 256 },
    };
  },
  rollbackPrompt: async (id: number, versionId: number) => {
    const row = prompts.find((p) => p.id === id);
    const ver = promptVersions.find((v) => v.id === versionId);
    if (row && ver) {
      row.content = ver.content;
      row.version += 1;
      row.updatedAt = now();
    }
    return row;
  },

  /* ---- MCP ---- */
  listServers: async () => mcpServers,
  createServer: async (dto: any) => {
    const row = { id: nextId(), status: 'disconnected', connected: false, toolsCount: 0, lastError: null, createdAt: now(), updatedAt: now(), ...dto, env: undefined, hasEnv: !!dto.env };
    mcpServers.unshift(row);
    return row;
  },
  updateServer: async (id: number, dto: any) => {
    const row = mcpServers.find((s) => s.id === id);
    Object.assign(row, dto, { env: undefined, hasEnv: dto.env ? true : row.hasEnv, status: 'disconnected', connected: false, updatedAt: now() });
    return row;
  },
  removeServer: async (id: number) => ({ id }),
  connectServer: async (id: number) => {
    const row = mcpServers.find((s) => s.id === id);
    row.status = 'connected';
    row.connected = true;
    row.toolsCount = mcpTools.filter((t) => t.serverId === id).length;
    row.lastError = null;
    return { ok: true, tools: mcpTools.filter((t) => t.serverId === id), message: '' };
  },
  disconnectServer: async (id: number) => {
    const row = mcpServers.find((s) => s.id === id);
    row.status = 'disconnected';
    row.connected = false;
    return { id };
  },
  listTools: async (serverId: number) => mcpTools.filter((t) => t.serverId === serverId),
  callTool: async (dto: any) => ({
    content: [{ type: 'text', text: `【演示返回】调用 ${dto.toolName} 成功，入参：${JSON.stringify(dto.args || {})}` }],
  }),

  /* ---- 组织与认证 ---- */
  listRoles: async () => roleDefs,
  listTeams: async () => teams,
  listUsers: async () => users,
  createUser: async (dto: any) => {
    const team = teams.find((t) => t.id === dto.teamId);
    const row = {
      id: nextId(),
      teamName: team?.name || null,
      status: 'active',
      createdAt: now(),
      updatedAt: now(),
      ...dto,
      password: undefined,
    };
    users.push(row);
    auditLogs.unshift({
      id: nextId(),
      userId: 1,
      userName: '系统管理员',
      action: 'user.create',
      targetType: 'user',
      targetId: String(row.id),
      detail: { email: row.email, roleCode: row.roleCode },
      ip: '127.0.0.1',
      createdAt: now(),
    });
    return row;
  },
  updateUser: async (id: number, dto: any) => {
    const row = users.find((u) => u.id === id);
    const team = teams.find((t) => t.id === dto.teamId);
    Object.assign(row, dto, { password: undefined, teamName: team?.name ?? row.teamName, updatedAt: now() });
    return row;
  },
  login: async (dto: any) => {
    const hit = users.find((u) => u.email === dto.email);
    const roleCode = hit?.roleCode || dto.roleCode || 'admin';
    setCurrentRole(roleCode);
    return { accessToken: 'mock-token', user: await mock.profile() };
  },
  profile: async () => {
    const code = currentRole;
    const role = roleDefs.find((r) => r.code === code) || roleDefs[0];
    const user = users.find((u) => u.roleCode === code) || users[0];
    const team = teams.find((t) => t.id === user.teamId);
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      roleCode: role.code,
      roleName: role.name,
      teamId: user.teamId,
      teamName: team?.name || null,
      status: user.status,
      permissions: role.permissions,
      createdAt: user.createdAt,
    };
  },
  /* ---- 素材中心 ---- */
  listAssets: async (q: any) => {
    let list = assets;
    if (q?.type) list = list.filter((a) => a.type === q.type);
    if (q?.source) list = list.filter((a) => a.source === q.source);
    if (q?.tier) list = list.filter((a) => (a.tier || 'hot') === q.tier);
    if (q?.status) list = list.filter((a) => a.status === q.status);
    else list = list.filter((a) => a.status !== 'deleted');
    const res = paged(list, q);
    return { ...res, list: res.list.map((a) => ({ ...a })) };
  },
  overviewAssets: async () => {
    const alive = assets.filter((a) => a.status !== 'deleted');
    const byType: Record<string, number> = {};
    const bySource: Record<string, number> = {};
    let totalBytes = 0;
    let readyCount = 0;
    for (const a of alive) {
      byType[a.type] = (byType[a.type] || 0) + 1;
      bySource[a.source] = (bySource[a.source] || 0) + 1;
      totalBytes += a.sizeBytes;
      if (Object.values(a.platformReady || {}).some(Boolean)) readyCount += 1;
    }
    return {
      total: alive.length,
      active: alive.length,
      deleted: assets.filter((a) => a.status === 'deleted').length,
      totalBytes,
      byType,
      bySource,
      readyCount,
    };
  },
  uploadAsset: async (file: any, meta: any = {}, raw?: any) => {
    const row: any = {
      id: nextId(),
      teamId: meta.teamId ?? 1,
      name: meta.name || file?.name || '未命名素材',
      type: meta.type || (String(file?.type || '').startsWith('video') ? 'video' : 'image'),
      storageKey: `assets/demo/${nextId()}`,
      mimeType: file?.type || 'application/octet-stream',
      sizeBytes: file?.size || 0,
      tags: meta.tags ? String(meta.tags).split(',').filter(Boolean) : [],
      source: meta.source || 'upload',
      platformReady: {},
      sourceTaskId: meta.sourceTaskId ?? null,
      modelName: meta.modelName ?? null,
      status: 'active',
      metadata: { originalName: file?.name || null },
      createdBy: '当前用户',
      createdAt: now(),
      updatedAt: now(),
      previewUrl: raw && typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(raw) : '',
    };
    assets.unshift(row);
    assetVersions.push({
      id: nextId(),
      assetId: row.id,
      version: 1,
      storageKey: row.storageKey,
      sizeBytes: row.sizeBytes,
      changeNote: row.source === 'ai' ? 'AI 生成初版' : '首次上传',
      createdBy: row.createdBy,
      createdAt: now(),
    });
    return row;
  },
  updateAsset: async (id: number, dto: any) => {
    const row = assets.find((a) => a.id === id);
    Object.assign(row, dto, { updatedAt: now() });
    return row;
  },
  softDeleteAsset: async (id: number) => {
    const row = assets.find((a) => a.id === id);
    row.status = 'deleted';
    return { id };
  },
  restoreAsset: async (id: number) => {
    const row = assets.find((a) => a.id === id);
    row.status = 'active';
    return row;
  },
  purgeAsset: async (id: number) => {
    const i = assets.findIndex((a) => a.id === id);
    if (i >= 0) assets.splice(i, 1);
    for (let j = assetVersions.length - 1; j >= 0; j -= 1) {
      if (assetVersions[j].assetId === id) assetVersions.splice(j, 1);
    }
    return { id };
  },
  batchSoftDeleteAssets: async (ids: number[]) => {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await mock.softDeleteAsset(id);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '删除失败' });
      }
    }
    return { succeeded, failed };
  },
  batchRestoreAssets: async (ids: number[]) => {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await mock.restoreAsset(id);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '恢复失败' });
      }
    }
    return { succeeded, failed };
  },
  batchPurgeAssets: async (ids: number[]) => {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await mock.purgeAsset(id);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '彻底删除失败' });
      }
    }
    return { succeeded, failed };
  },
  adaptAsset: async (id: number, dto: any) => {
    const row = assets.find((a) => a.id === id);
    row.metadata = {
      ...(row.metadata || {}),
      adaptations: {
        ...(row.metadata?.adaptations || {}),
        [dto.platform]: {
          ratio: dto.ratio || '9:16',
          bitrateKbps: dto.bitrateKbps ?? null,
          status: 'pending',
          requestedAt: new Date().toISOString(),
        },
      },
    };
    if (dto.generateCover) {
      row.metadata.coverCandidates = { status: 'pending', requestedAt: new Date().toISOString(), count: 0 };
    }
    row.updatedAt = now();
    return row;
  },
  deriveAsset: async (id: number, sizes: string[]) => {
    const row = assets.find((a) => a.id === id);
    if (!row) throw new Error('素材不存在');
    if (row.type !== 'image') throw new Error('仅图片素材支持多尺寸派生');
    const wanted = sizes?.length ? sizes : ['1:1', '3:4', '16:9', '9:16'];
    const items = wanted.map((ratio) => {
      const rid = nextId();
      assets.unshift({
        ...row,
        id: rid,
        name: `${row.name} · ${ratio}`,
        source: 'ai',
        metadata: { ...(row.metadata || {}), derivedFrom: id, ratio },
        createdAt: now(),
        updatedAt: now(),
      });
      return { id: rid, ratio, width: 1080, height: 1080, storageKey: row.storageKey, url: row.previewUrl || '' };
    });
    return {
      supported: true,
      source: { id: row.id, width: row.metadata?.width, height: row.metadata?.height },
      items,
    };
  },
  transcodeAsset: async (id: number, dto: any) => {
    const row = assets.find((a) => a.id === id);
    if (!row) throw new Error('素材不存在');
    if (row.type !== 'video') throw new Error('仅视频素材支持转码');
    const rid = nextId();
    assets.unshift({
      ...row,
      id: rid,
      name: `${row.name} · 转码`,
      source: 'ai',
      metadata: { ...(row.metadata || {}), derivedFrom: id, transcoded: dto },
      createdAt: now(),
      updatedAt: now(),
    });
    return { supported: true, item: { id: rid, storageKey: row.storageKey, url: row.previewUrl || '' }, cover: null };
  },
  posterAsset: async (id: number, dto: any) => {
    const row = assets.find((a) => a.id === id);
    if (!row) throw new Error('素材不存在');
    const rid = nextId();
    assets.unshift({
      ...row,
      id: rid,
      name: `${row.name} · 海报`,
      source: 'ai',
      metadata: { ...(row.metadata || {}), derivedFrom: id, poster: dto },
      createdAt: now(),
      updatedAt: now(),
    });
    return { supported: true, item: { id: rid, storageKey: row.storageKey, url: row.previewUrl || '' } };
  },
  listAssetVersions: async (id: number) =>
    assetVersions.filter((v) => v.assetId === id).sort((a, b) => b.version - a.version),
  addAssetVersion: async (id: number, file: any, note: string) => {
    const row = assets.find((a) => a.id === id);
    const last = assetVersions.filter((v) => v.assetId === id).sort((a, b) => b.version - a.version)[0];
    const next = (last?.version || 0) + 1;
    assetVersions.push({
      id: nextId(),
      assetId: id,
      version: next,
      storageKey: `${row.storageKey}_v${next}`,
      sizeBytes: file?.size || 0,
      changeNote: note || `版本 v${next}`,
      createdBy: '当前用户',
      createdAt: now(),
    });
    row.updatedAt = now();
    return row;
  },
  rollbackAsset: async (id: number, versionId: number) => {
    const row = assets.find((a) => a.id === id);
    const ver = assetVersions.find((v) => v.id === versionId);
    if (ver) row.storageKey = ver.storageKey;
    row.updatedAt = now();
    return row;
  },

  /* ---- 合规中心 ---- */
  listSensitiveWords: async () => sensitiveWords.map((w) => ({ ...w })),
  createSensitiveWord: async (dto: any) => {
    if (sensitiveWords.some((w) => w.word === dto.word)) throw new Error('该敏感词已存在');
    const row = { id: nextId(), enabled: true, category: 'other', level: 'medium', action: 'review', ...dto };
    sensitiveWords.unshift(row);
    return { ...row };
  },
  updateSensitiveWord: async (id: number, dto: any) => {
    const row = sensitiveWords.find((w) => w.id === id);
    if (!row) throw new Error('敏感词不存在');
    Object.assign(row, dto);
    return { ...row };
  },
  removeSensitiveWord: async (id: number) => {
    const i = sensitiveWords.findIndex((w) => w.id === id);
    if (i >= 0) sensitiveWords.splice(i, 1);
    return { id };
  },

  /** 批量导入：每行 `词[,类别[,等级[,处置]]]` */
  bulkImportSensitiveWords: async (dto: any) => {
    const lines = String(dto?.words || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const duplicates: string[] = [];
    const invalid: string[] = [];
    const rows: any[] = [];
    for (const line of lines) {
      const [word, category, level, action] = line.split(/[,，\t]/).map((s) => (s ?? '').trim());
      if (!word) continue;
      const finalLevel = (level || dto.level || 'medium').toLowerCase();
      const finalAction = (action || dto.action || 'review').toLowerCase();
      if (!['low', 'medium', 'high'].includes(finalLevel) || !['block', 'mask', 'review'].includes(finalAction)) {
        invalid.push(line);
        continue;
      }
      if (sensitiveWords.some((w) => w.word === word)) {
        duplicates.push(word);
        continue;
      }
      const row = { id: nextId(), word, category: category || dto.category || 'other', level: finalLevel, action: finalAction, enabled: dto.enabled ?? true };
      sensitiveWords.unshift(row);
      rows.push(row);
    }
    return { created: rows.length, duplicates, invalid };
  },

  /** 发布前文本预检：单条 text / 批量 texts */
  scanCompliance: async (dto: any) => {
    if (Array.isArray(dto?.texts) && dto.texts.length) {
      const results = dto.texts.map((t: string) => scanOne(t, dto.mask));
      return {
        results,
        summary: {
          total: results.length,
          blocked: results.filter((r) => r.action === 'block').length,
          review: results.filter((r) => r.action === 'review' || r.action === 'mask').length,
          passed: results.filter((r) => r.action === 'pass').length,
        },
      };
    }
    return scanOne(dto?.text || '', dto?.mask);
  },
  listComplianceRules: async () => [
    { id: 1, key: 'publishFailureRate', name: '发布失败率阈值', threshold: 30, unit: 'percent', description: '近 24h 失败率超过该值触发告警与限流降速' },
    { id: 2, key: 'rateLimitTriggerPct', name: '限流触发率阈值', threshold: 20, unit: 'percent', description: '触发限流的任务占比超过该值触发告警' },
    { id: 3, key: 'loginExpiryWarnDays', name: '登录态到期预警天数', threshold: 7, unit: 'days', description: '登录态剩余天数低于该值标记为到期预警' },
    { id: 4, key: 'dailyCommentCap', name: '单账号日评论上限', threshold: 50, unit: 'count', description: '超过后评论回复任务排队到次日' },
    { id: 5, key: 'dailyDmCap', name: '单账号日私信上限', threshold: 100, unit: 'count', description: '超过后私信任务排队到次日' },
  ],
  createComplianceRule: async (dto: any) => ({ id: nextId(), ...dto }),
  updateComplianceRule: async (id: number, dto: any) => ({ id, ...dto }),
  platformUpdatesStatus: async () => ({
    configured: false,
    endpoint: null,
    lastSyncAt: null,
    lastCount: 0,
    lastError: '演示模式未配置公告源（PLATFORM_RULE_FEED_URL），不会写入示例公告',
  }),
  listPlatformUpdates: async (platform?: string) => {
    const rows = [
      { id: 1, platform: 'xiaohongshu', title: '《社区规范》更新：医疗健康类内容需资质', summary: '无资质发布疗效/治愈类描述将被限流或下架。', url: '', publishedAt: new Date(Date.now() - 86_400_000 * 2) },
      { id: 2, platform: 'douyin', title: '带货内容「诱导私信」管控升级', summary: '禁止直接发送联系方式，仅可使用官方留资组件。', url: '', publishedAt: new Date(Date.now() - 86_400_000 * 4) },
      { id: 3, platform: 'bilibili', title: '商业推广内容需显著标注「广告」', summary: '推广类视频须显著标注广告，否则影响推荐。', url: '', publishedAt: new Date(Date.now() - 86_400_000 * 6) },
    ];
    return platform ? rows.filter((r) => r.platform === platform) : rows;
  },
  refreshPlatformUpdates: async () => mock.listPlatformUpdates(),

  /* ---- 数据复盘 ---- */
  analyticsOverview: async () => ({
    summary: {
      published: 28, successRate: 86, contents: 12, comments: 5, replied: 1,
      leads: 4, qualified: 1, sessions: 2, abnormalAccounts: 2,
    },
    funnel: { comments: 5, replied: 1, sessions: 2, leads: 4, qualified: 1, highRisk: 1 },
    byPlatform: [
      { platform: 'xiaohongshu', label: '小红书', count: 12 },
      { platform: 'douyin', label: '抖音', count: 9 },
      { platform: 'bilibili', label: 'B站', count: 5 },
      { platform: 'kuaishou', label: '快手', count: 2 },
    ],
    statusDist: { queued: 1, scheduled: 0, active: 0, completed: 24, failed: 1, manual: 1, cancelled: 1 },
    contentDist: { draft: 2, pending: 3, approved: 5, rejected: 1, published: 1 },
    accounts: { total: 6, active: 4, abnormal: 2, avgScore: 72 },
    range: 30,
  }),
  analyticsTrend: async (range = 30) => {
    const days = range;
    const out: any[] = [];
    const base = Date.now() - (days - 1) * 86_400_000;
    for (let i = 0; i < days; i++) {
      const d = new Date(base + i * 86_400_000).toISOString().slice(0, 10);
      const wave = Math.sin(i / 3) * 2 + 3;
      out.push({
        date: d,
        published: Math.max(0, Math.round(wave + (i % 5))),
        comments: Math.max(0, Math.round(wave)),
        leads: i % 4 === 0 ? 1 : 0,
      });
    }
    return out;
  },
  analyticsByAccount: async (_range = 30) => [
    { accountName: '美妆种草号', platform: 'xiaohongshu', total: 12, completed: 11, successRate: 92 },
    { accountName: '数码评测号', platform: 'bilibili', total: 5, completed: 5, successRate: 100 },
    { accountName: '生活记录号', platform: 'douyin', total: 9, completed: 8, successRate: 89 },
    { accountName: '好物分享号', platform: 'kuaishou', total: 2, completed: 2, successRate: 100 },
  ],

  /* ---- 平台配置（发布器注册表视图 + 自定义平台） ---- */
  listPlatforms: async () => {
    const registered = [
      ...builtinPlatformCaps.map((c) => c.platform),
      ...customPlatforms.filter((c) => c.enabled !== false).map((c) => c.platform),
    ];
    const capabilities = [
      ...builtinPlatformCaps.map((c) => {
        const configured = !!platformApps[c.platform]?.configured;
        return {
          ...c,
          custom: false,
          configured,
          status: configured ? 'connected' : 'stub',
          note: configured ? c.note : `${c.note}（开放平台应用未配置，发布会转人工）`,
        };
      }),
      ...customPlatforms.map((c) => ({ ...c, custom: true, status: c.enabled !== false ? c.status : 'planned' })),
    ];
    return { registered, capabilities, custom: capabilities.filter((c) => c.custom) };
  },
  createPlatform: async (dto: any) => {
    const code = String(dto?.code || '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]{1,31}$/.test(code)) throw new Error('平台标识格式不正确（2-32 位小写字母/数字/下划线）');
    if (builtinPlatformCaps.some((c) => c.platform === code) || customPlatforms.some((c) => c.platform === code)) {
      throw new Error('平台标识已存在');
    }
    const row = {
      platform: code,
      label: dto.label,
      apiPublish: !!dto.apiPublish,
      rpaFallback: dto.rpaFallback !== false,
      commentIngest: !!dto.commentIngest,
      dmInbox: !!dto.dmInbox,
      rateLimitSupported: dto.rateLimitSupported !== false,
      status: dto.status || 'stub',
      note: dto.note || '自定义平台（演示实现）',
      apiBase: dto.apiBase || null,
      authType: dto.authType || 'cookie',
      enabled: dto.enabled !== false,
      custom: true,
      createdAt: now(),
    };
    customPlatforms.unshift(row);
    return row;
  },
  updatePlatform: async (code: string, dto: any) => {
    const row = customPlatforms.find((c) => c.platform === code);
    if (!row) throw new Error('自定义平台不存在');
    Object.assign(row, dto);
    return row;
  },
  deletePlatform: async (code: string) => {
    const i = customPlatforms.findIndex((c) => c.platform === code);
    if (i >= 0) customPlatforms.splice(i, 1);
    return { code };
  },
  pullComments: async (code: string) => {
    // 演示模式不真正发起拉取，返回空结果（接真实后端才会落库）
    return { platform: code, accountId: 1, fetched: 0, created: 0, skipped: 0 };
  },
  pullDMs: async (code: string) => {
    return { platform: code, accountId: 1, fetched: 0, created: 0, skipped: 0 };
  },

  /* ---- 合规配置（系统键值） ---- */
  configGet: async (key: string) => (key in configStore ? configStore[key] : null),
  configSet: async (key: string, value: any) => {
    configStore[key] = value;
    return value;
  },

  /* ---- 系统设置：素材冷存储 / 版本清理策略 ---- */

  storagePolicy: async () => ({
    coldStorageAfterDays: 90,
    keepVersions: 5,
    autoCleanupDays: 30,
    compressEnabled: true,
    coldStorageBucket: 'oss-cold://matrix-media',
  }),
  saveStoragePolicy: async (dto: any) => ({ ...dto }),
  storageStats: async () => {
    const tiers = { hot: 0, cold: 0, archived: 0 };
    let totalBytes = 0;
    let trash = 0;
    for (const a of assets) {
      if (a.status === 'deleted') {
        trash += 1;
        continue;
      }
      const t = a.tier || 'hot';
      tiers[t] = (tiers[t] || 0) + 1;
      totalBytes += Number(a.sizeBytes || 0);
    }
    return {
      tiers,
      totalBytes,
      trash,
      lastRunAt: storageLastRun.lastRunAt,
      lastReport: storageLastRun.report,
    };
  },
  applyStoragePolicy: async () => {
    // 演示：把创建超过阈值且未访问的热素材标记为 cold，并裁剪版本数
    const policy = await mock.storagePolicy();
    const cutoff = Date.now() - (policy.coldStorageAfterDays || 90) * 86400000;
    let coldMoved = 0;
    for (const a of assets) {
      if (a.status === 'deleted' || (a.tier || 'hot') !== 'hot') continue;
      const last = a.lastAccessedAt ? new Date(a.lastAccessedAt).getTime() : new Date(a.createdAt).getTime();
      if (last < cutoff) {
        a.tier = 'cold';
        a.coldAt = now();
        coldMoved += 1;
      }
    }
    const versions = assetVersions.filter((v: any) => v.assetId);
    let purged = 0;
    const byAsset: Record<number, any[]> = {};
    for (const v of versions) (byAsset[v.assetId] = byAsset[v.assetId] || []).push(v);
    for (const aid of Object.keys(byAsset)) {
      const list = byAsset[aid as any].sort((x: any, y: any) => y.version - x.version);
      if (list.length > (policy.keepVersions || 5)) {
        for (const v of list.slice(policy.keepVersions || 5)) {
          assetVersions.splice(assetVersions.indexOf(v), 1);
          purged += 1;
        }
      }
    }
    const report = {
      startedAt: new Date().toISOString(),
      coldMoved,
      versionsPurged: purged,
      trashPurged: 0,
      errors: [],
    };
    storageLastRun = { lastRunAt: new Date().toISOString(), report };
    return report;
  },

  /* ---- 通知中心 ---- */
  listNotifications: async (q: any = {}) => {
    let rows = notifications.filter((n) => !q.teamId || n.teamId === null || n.teamId === Number(q.teamId));
    if (q.status === 'unread') rows = rows.filter((n) => !n.read);
    if (q.status === 'read') rows = rows.filter((n) => n.read);
    if (q.level) rows = rows.filter((n) => n.level === q.level);
    if (q.category) rows = rows.filter((n) => n.category === q.category);
    rows = [...rows].sort((a, b) => Number(new Date(b.createdAt)) - Number(new Date(a.createdAt)));
    const res = paged(rows, q);
    return { ...res, list: res.list.map((n) => ({ ...n })) };
  },
  notificationUnreadCount: async (teamId?: number) => ({
    count: notifications.filter((n) => !n.read && (!teamId || n.teamId === null || n.teamId === Number(teamId))).length,
  }),
  notificationStats: async (teamId?: number) => {
    const rows = notifications.filter((n) => !teamId || n.teamId === null || n.teamId === Number(teamId));
    const byLevel: Record<string, number> = { info: 0, success: 0, warning: 0, danger: 0 };
    const byCategory: Record<string, number> = {};
    for (const n of rows) {
      byLevel[n.level] = (byLevel[n.level] || 0) + 1;
      byCategory[n.category] = (byCategory[n.category] || 0) + 1;
    }
    return { total: rows.length, unread: rows.filter((n) => !n.read).length, byLevel, byCategory };
  },
  markNotificationRead: async (id: number) => {
    const row = notifications.find((n) => n.id === id);
    if (!row) throw new Error('通知不存在');
    row.read = true;
    row.readAt = now();
    return { ...row };
  },
  markAllNotificationsRead: async (teamId?: number) => {
    let affected = 0;
    for (const n of notifications) {
      if (n.read || (teamId && n.teamId !== null && n.teamId !== Number(teamId))) continue;
      n.read = true;
      n.readAt = now();
      affected += 1;
    }
    return { affected };
  },
  clearReadNotifications: async (teamId?: number) => {
    let affected = 0;
    for (let i = notifications.length - 1; i >= 0; i -= 1) {
      const n = notifications[i];
      if (!n.read || (teamId && n.teamId !== null && n.teamId !== Number(teamId))) continue;
      notifications.splice(i, 1);
      affected += 1;
    }
    return { affected };
  },
  removeNotification: async (id: number) => {
    const i = notifications.findIndex((n) => n.id === id);
    if (i >= 0) notifications.splice(i, 1);
    return { id };
  },
  /** 手动补发（演示模式用于验证「实时推送」链路） */
  pushNotification: async (dto: any) => {
    const row = {
      id: nextId(), teamId: dto.teamId ?? null, level: dto.level || 'info', category: dto.category || 'system',
      title: dto.title, text: dto.text, linkPath: dto.linkPath || null, source: dto.source || null,
      read: false, readAt: null, createdAt: now(),
    };
    notifications.unshift(row);
    return { ...row };
  },
  /** 告警订阅偏好（演示模式：挂到 mock 对象上做内存态） */
  notificationPreferences: async () => ({ ...(((mock as any).__prefs) || {}) }),
  setNotificationPreferences: async (items: any[]) => {
    const prefs = ((mock as any).__prefs) || {};
    for (const it of items || []) if (it?.category) prefs[it.category] = it.enabled !== false;
    (mock as any).__prefs = prefs;
    return { ...prefs };
  },

  /* ---- 数据复盘导出 ---- */
  analyticsExport: async (format: 'csv' | 'json' = 'csv') => {
    const ov: any = await mock.analyticsOverview();
    if (format === 'json') return JSON.stringify(ov, null, 2);
    const rows = [
      ['指标', '数值'],
      ['发布成功率(%)', ov.summary.successRate],
      ['已发布内容', ov.summary.published],
      ['互动评论', ov.summary.comments],
      ['私信会话', ov.summary.sessions],
      ['线索总数', ov.summary.leads],
      ['已转化', ov.summary.qualified],
      ['异常账号', ov.summary.abnormalAccounts],
    ];
    return rows.map((r) => r.join(',')).join('\n');
  },

  analyticsAttribution: async () => [
    { id: 1, platform: 'xiaohongshu', accountName: '美妆种草号', contentTitle: '换季护肤三步曲', commentId: 31, sessionId: 12, status: 'qualified', consent: true, stop: false, owner: '王运营', createdAt: new Date(Date.now() - 86_400_000) },
    { id: 2, platform: 'douyin', accountName: '生活记录号', contentTitle: '好物开箱', commentId: 22, sessionId: 9, status: 'contacted', consent: true, stop: false, owner: '李编辑', createdAt: new Date(Date.now() - 2 * 86_400_000) },
    { id: 3, platform: 'bilibili', accountName: '数码评测号', contentTitle: '千元耳机横评', commentId: 14, sessionId: null, status: 'new', consent: false, stop: false, owner: null, createdAt: new Date(Date.now() - 3 * 86_400_000) },
    { id: 4, platform: 'xiaohongshu', accountName: '美妆种草号', contentTitle: '底妆不卡粉', commentId: 8, sessionId: 5, status: 'lost', consent: false, stop: true, owner: '王运营', createdAt: new Date(Date.now() - 4 * 86_400_000) },
  ],

  /** 内容数据回流（按内容聚合，Mock 由内容列表派生确定性指标） */
  analyticsContentPerformance: async (days = 30) => {
    const rows = contents
      .filter((c) => c.reviewStatus !== 'deleted')
      .map((c) => {
        const seed = c.id * 137;
        const views = 800 + (seed % 5200);
        const likes = Math.round(views * 0.06);
        const comments = Math.round(views * 0.012);
        const shares = Math.round(views * 0.008);
        const collects = Math.round(views * 0.02);
        const followers = Math.round(views * 0.004);
        const interactions = likes + comments + shares + collects;
        return {
          contentId: c.id,
          title: c.title || `#${c.id}`,
          topic: c.topic || '',
          reviewStatus: c.reviewStatus,
          platforms: ['douyin', 'xiaohongshu'].slice(0, (c.id % 2) + 1),
          tasks: (c.id % 3) + 1,
          views, likes, comments, shares, collects, followers,
          interactions,
          engagementRate: views > 0 ? Number(((interactions / views) * 100).toFixed(2)) : 0,
          leads: c.id % 4,
          lastFetchedAt: new Date(Date.now() - (c.id % 3) * 86_400_000),
        };
      })
      .sort((a, b) => b.views - a.views);
    const totals = rows.reduce(
      (acc, r) => {
        acc.contents += 1; acc.tasks += r.tasks; acc.views += r.views; acc.likes += r.likes;
        acc.comments += r.comments; acc.shares += r.shares; acc.collects += r.collects;
        acc.followers += r.followers; acc.interactions += r.interactions; acc.leads += r.leads;
        return acc;
      },
      { contents: 0, tasks: 0, views: 0, likes: 0, comments: 0, shares: 0, collects: 0, followers: 0, interactions: 0, leads: 0 },
    );
    const topicMap = new Map<string, any>();
    for (const r of rows) {
      const key = r.topic || '未归类';
      const it = topicMap.get(key) || { topic: key, contents: 0, views: 0, interactions: 0, leads: 0 };
      it.contents += 1; it.views += r.views; it.interactions += r.interactions; it.leads += r.leads;
      topicMap.set(key, it);
    }
    return {
      days,
      items: rows.length,
      totals,
      engagementRate: totals.views > 0 ? Number(((totals.interactions / totals.views) * 100).toFixed(2)) : 0,
      list: rows,
      byTopic: [...topicMap.values()].sort((a, b) => b.views - a.views),
    };
  },
  /** 多平台版本效果复盘（演示模式）：按归因标记 + 稳定演示指标聚合 */
  analyticsVariantPerformance: async (days = 30) => {
    const periodDays = [7, 30, 90].includes(Number(days)) ? Number(days) : 30;
    const since = new Date(Date.now() - periodDays * 86_400_000);
    const tasks = publishTasks.filter((t) => t.contentId && new Date(t.createdAt) >= since);
    const hasVariantMark = tasks.some((t) => !!t.variantPlatform);
    // 新产生的任务带真实归因标记；历史演示数据没有标记时按稳定规则模拟分组
    const isVariant = (t: any) => (hasVariantMark ? !!t.variantPlatform : Number(t.id) % 2 === 0);

    const labels: Record<string, string> = {
      douyin: '抖音', xiaohongshu: '小红书', bilibili: 'B站', kuaishou: '快手',
      wechat: '视频号 / 公众号', weibo: '微博', other: '其他',
    };
    const empty = () => ({ tasks: 0, completed: 0, views: 0, interactions: 0 });
    const groups = new Map<string, ReturnType<typeof empty>>();
    for (const t of tasks) {
      const used = isVariant(t) ? 'variant' : 'original';
      const key = `${t.platform}|${used}`;
      const g = groups.get(key) || empty();
      g.tasks += 1;
      if (t.status === 'completed') g.completed += 1;
      const row: any = publishMetrics.find((m) => m.taskId === t.id) || buildMetricRow(t);
      // 演示口径：版本任务互动量上浮 25%，让「版本 vs 原稿」差异可见
      const boost = used === 'variant' ? 1.25 : 1;
      g.views += row.views || 0;
      g.interactions += Math.round((row.likes + row.comments + row.shares + row.collects) * boost);
      groups.set(key, g);
    }
    const rate = (g: ReturnType<typeof empty>) =>
      g.views > 0 ? Number(((g.interactions / g.views) * 100).toFixed(2)) : null;

    const platforms = [...new Set(tasks.map((t) => t.platform))];
    const list = platforms.map((platform) => {
      const v = groups.get(`${platform}|variant`) || empty();
      const o = groups.get(`${platform}|original`) || empty();
      const vr = rate(v);
      const or = rate(o);
      const total = v.tasks + o.tasks;
      const coverage = total ? Number(((v.tasks / total) * 100).toFixed(1)) : 0;
      const lift = vr != null && or != null ? Number((vr - or).toFixed(2)) : null;
      let suggestion = '';
      if (coverage < 50) suggestion = `仅 ${coverage}% 的任务使用平台版本，建议先补齐该平台版本`;
      else if (lift == null) suggestion = '平台数据尚未回填，完成「数据回填」后再对比互动率';
      else if (lift > 0) suggestion = `版本互动率高出原稿 ${lift} 个百分点，可继续沿用当前文风`;
      else if (lift < 0) suggestion = `版本互动率低于原稿 ${Math.abs(lift)} 个百分点，建议复查标题与开头`;
      else suggestion = '版本与原稿互动率持平，可调整文风后继续观察';
      return {
        platform,
        label: labels[platform] || platform,
        variantTasks: v.tasks,
        originalTasks: o.tasks,
        coverage,
        variantCompleted: v.completed,
        originalCompleted: o.completed,
        variantViews: v.views,
        originalViews: o.views,
        withMetrics: v.tasks + o.tasks,
        variantEngagementRate: vr,
        originalEngagementRate: or,
        lift,
        suggestion,
      };
    }).sort((a, b) => b.variantTasks + b.originalTasks - (a.variantTasks + a.originalTasks));

    const totals = list.reduce(
      (acc, r) => {
        acc.tasks += r.variantTasks + r.originalTasks;
        acc.variantTasks += r.variantTasks;
        acc.originalTasks += r.originalTasks;
        acc.withMetrics += r.withMetrics;
        acc.views += r.variantViews + r.originalViews;
        return acc;
      },
      { tasks: 0, variantTasks: 0, originalTasks: 0, withMetrics: 0, views: 0 },
    );
    const coverage = totals.tasks ? Number(((totals.variantTasks / totals.tasks) * 100).toFixed(1)) : 0;
    const comparable = list.filter((r) => r.lift != null);
    const avgLift = comparable.length
      ? Number((comparable.reduce((s, r) => s + (r.lift || 0), 0) / comparable.length).toFixed(2))
      : null;
    const hints: string[] = [];
    if (!tasks.length) hints.push('所选周期暂无内容分发任务，先在创作台完成「审核通过 → 发布」。');
    if (!hasVariantMark && tasks.length) {
      hints.push('演示模式：历史任务未带归因标记，按稳定规则模拟版本 / 原稿分组；真实后端按 publish_tasks.variantPlatform 精确归因。');
    }
    if (tasks.length && !totals.variantTasks) hints.push('本周期全部使用原稿分发，可到「多平台版本」生成差异化版本后再观察效果。');
    hints.push('当前为演示数据（内置 Mock）；切换真实后端后按 publish_metrics 回填快照聚合。');
    return {
      days: periodDays,
      totals: { ...totals, coverage, avgLift, platforms: list.length },
      list,
      hints,
      insufficientData: false,
      demo: true,
    };
  },
  /** 内容数据回流导出（CSV / JSON，演示模式由 contentPerformance 结果派生） */
  analyticsContentPerformanceExport: async (format: 'csv' | 'json' = 'csv', days = 30) => {
    const data: any = await mock.analyticsContentPerformance(days);
    const rows = data.list || [];
    if (format === 'json') return JSON.stringify({ days, total: rows.length, items: rows, byTopic: data.byTopic }, null, 2);
    const headers = [
      'contentId', 'title', 'topic', 'reviewStatus', 'tasks', 'platforms',
      'views', 'likes', 'comments', 'shares', 'collects', 'followers',
      'interactions', 'engagementRate', 'leads', 'lastFetchedAt',
    ];
    const esc = (v: any) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.join(',')];
    for (const r of rows) lines.push(headers.map((h) => esc((r as any)[h])).join(','));
    lines.push('');
    return lines.join('\n');
  },

  /* ---- 全局搜索 / 统一标签 ---- */
  globalSearch: async (params: any = {}) => {
    const q = (params.q || '').trim().toLowerCase();
    const tag = (params.tag || '').trim().toLowerCase();
    const type = params.type;
    const pageSize = params.limit || 20;
    const page = params.page || 1;
    const norm = (t: any) =>
      Array.isArray(t) ? t : typeof t === 'string' && t ? t.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const match = (item: any) => {
      const tagsArr = norm(item.tags);
      const hay = [item.title, item.name, item.body, item.description, item.topic, tagsArr.join(' ')]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (tag && !tagsArr.map((x: string) => x.toLowerCase()).includes(tag)) return false;
      return true;
    };
    const items: any[] = [];
    if (!type || type === 'asset') {
      assets
        .filter((a) => a.status !== 'deleted')
        .forEach((a) => {
          if (match(a)) items.push({ type: 'asset', id: a.id, title: a.name, subtitle: a.type, tags: norm(a.tags), createdAt: a.createdAt, to: '/assets' });
        });
    }
    if (!type || type === 'content') {
      contents
        .filter((c) => c.reviewStatus !== 'deleted')
        .forEach((c) => {
          if (match(c)) items.push({ type: 'content', id: c.id, title: c.title, subtitle: c.mediaType, tags: norm(c.tags), createdAt: c.createdAt, to: '/create/content' });
        });
    }
    if (!type || type === 'topic') {
      topics
        .filter((t) => t.status !== 'archived')
        .forEach((t) => {
          if (match(t)) items.push({ type: 'topic', id: t.id, title: t.title, subtitle: t.platform, tags: norm(t.tags), createdAt: t.createdAt, to: '/topics' });
        });
    }
    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const byType = { asset: 0, content: 0, topic: 0 };
    items.forEach((i) => (byType as any)[i.type]++);
    const total = items.length;
    const start = (page - 1) * pageSize;
    return {
      q,
      tag,
      type: type || 'all',
      page,
      pageSize,
      total,
      items: items.slice(start, start + pageSize),
      byType,
    };
  },
  globalTags: async (_teamId?: number) => {
    const norm = (t: any) =>
      Array.isArray(t) ? t : typeof t === 'string' && t ? t.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const map = new Map<string, any>();
    const add = (type: string, arr: any[]) =>
      arr.forEach((t) => {
        if (!t) return;
        const cur = map.get(t) || { tag: t, count: 0, byType: { asset: 0, content: 0, topic: 0 } };
        cur.count += 1;
        cur.byType[type] += 1;
        map.set(t, cur);
      });
    assets.filter((a) => a.status !== 'deleted').forEach((a) => add('asset', norm(a.tags)));
    contents.filter((c) => c.reviewStatus !== 'deleted').forEach((c) => add('content', norm(c.tags)));
    topics.filter((t) => t.status !== 'archived').forEach((t) => add('topic', norm(t.tags)));
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 50);
  },

  /* ---- 运维监控 ---- */
  listWorkers: async () => [
    {
      workerId: 'worker-1001', hostname: 'matrix-worker-1', pid: 3120, queueName: 'publish',
      concurrency: 5, status: 'online', processed: 128, failed: 3,
      lastSeenAt: new Date(), startedAt: new Date(Date.now() - 7_200_000),
    },
    {
      workerId: 'worker-1002', hostname: 'matrix-worker-2', pid: 4511, queueName: 'publish',
      concurrency: 5, status: 'offline', processed: 96, failed: 1,
      lastSeenAt: new Date(Date.now() - 300_000), startedAt: new Date(Date.now() - 86_400_000),
    },
  ],
  listRatePolicies: async () => [
    { id: 1, platform: 'douyin', accountId: null, scope: 'platform', limitPerMinute: 20, enabled: true, remark: '活动期间上调' },
    { id: 2, platform: 'xiaohongshu', accountId: 1, scope: 'account', limitPerMinute: 6, enabled: true, remark: '主力种草号保守配额' },
    { id: 3, platform: 'bilibili', accountId: null, scope: 'platform', limitPerMinute: 6, enabled: true, remark: '' },
  ],
  createRatePolicy: async (dto: any) => ({ id: nextId(), ...dto, scope: dto.accountId ? 'account' : 'platform', enabled: true }),
  updateRatePolicy: async (id: number, dto: any) => ({ id, ...dto }),
  removeRatePolicy: async (id: number) => ({ id }),
  monitoringOverview: async () => ({
    queue: { driver: 'memory', waiting: 1, active: 0, delayed: 3, failed: 1, completed: 12 },
    publish: {
      total: 5,
      byStatus: { queued: 1, completed: 2, failed: 1, manual: 1, cancelled: 0, scheduled: 0 },
      successRate: 40,
      queue: { driver: 'memory', waiting: 1, active: 0, delayed: 3, failed: 1, completed: 12 },
      platforms: ['xiaohongshu'],
    },
    accounts: {
      total: 6, active: 4, byPlatform: { xiaohongshu: 1, douyin: 2, bilibili: 1, kuaishou: 1, wechat: 1 },
      expiringSoon: 1, expired: 1, abnormal: 2, avgScore: 72, worst: [],
    },
    engagement: { comments: 5, replied: 1, sessions: 2, leads: 4, qualified: 1, highRisk: 1 },
    workers: await mock.listWorkers(),
    limits: await mock.rateLimits(),
    policies: await mock.listRatePolicies(),
    alerts: [
      { level: 'danger', text: '1 个发布任务重试达上限，需人工介入' },
      { level: 'warning', text: '1 个账号登录态 7 天内到期' },
      { level: 'danger', text: '1 个账号登录态已过期' },
      { level: 'warning', text: '1 条高风险评论已熔断，等待人工处理' },
    ],
  }),

  /* ---- 智能获客 ---- */
  listComments: async (q: any) => {
    let list = comments;
    if (q?.intent) list = list.filter((c) => c.intent === q.intent);
    if (q?.riskLevel) list = list.filter((c) => c.riskLevel === q.riskLevel);
    if (q?.decision) list = list.filter((c) => c.decision === q.decision);
    if (q?.replied !== undefined) list = list.filter((c) => c.replied === q.replied);
    const res = paged(list, q);
    return { ...res, list: res.list.map((c) => ({ ...c })) };
  },
  ingestComment: async (dto: any) => {
    const dup = dto.platformCommentId
      ? comments.find((c) => c.platformCommentId === dto.platformCommentId && c.accountId === Number(dto.accountId))
      : null;
    if (dup) return dup;
    const row: any = {
      id: nextId(), teamId: dto.teamId ?? 1, accountId: Number(dto.accountId), platform: dto.platform,
      platformCommentId: dto.platformCommentId || null, contentText: dto.contentText, authorName: dto.authorName || null,
      sourceContentId: dto.sourceContentId ?? null, intent: null, riskLevel: 'low', decision: 'review',
      hitRule: null, replied: false, replyText: null, repliedAt: null, escalated: false,
      createdAt: now(), updatedAt: now(),
    };
    scoreComment(row);
    comments.unshift(row);
    return row;
  },
  batchIngest: async (items: any[]) => {
    const out: any[] = [];
    for (const it of items) {
      try {
        out.push(await mock.ingestComment(it));
      } catch (e: any) {
        out.push({ error: e?.message });
      }
    }
    return out;
  },
  analyzeComment: async (id: number) => {
    const row = comments.find((c) => c.id === id);
    scoreComment(row);
    if (row.riskLevel !== 'high') {
      // 演示：按关键词粗判意图，真实环境由 LLM 输出
      const t = row.contentText;
      row.intent = /退款|效果|没用|坏了|售后/.test(t)
        ? 'aftersale'
        : /投诉|举报/.test(t)
          ? 'complaint'
          : /多少|价格|怎么买|在哪买|优惠/.test(t)
            ? 'consult'
            : /棒|喜欢|支持|三连|赞/.test(t)
              ? 'praise'
              : /隔壁|别家|其他品牌/.test(t)
                ? 'competitor'
                : 'other';
      const rule = rules.find((r) => r.intent === row.intent && r.enabled);
      row.decision = row.riskLevel === 'medium' ? 'review' : rule?.autoReply ? 'auto_reply' : 'review';
    }
    row.updatedAt = now();
    return row;
  },
  analyzeAll: async () => {
    const out: any[] = [];
    for (const c of comments.filter((x) => !x.intent)) out.push(await mock.analyzeComment(c.id));
    return out.length ? out : comments.slice(0, 5);
  },
  replyComment: async (id: number, dto: any) => {
    const row = comments.find((c) => c.id === id);
    if (row.decision === 'forbidden' && !dto.manual) throw new Error('该评论已被风控禁止自动回复，需人工接管');
    if (row.decision === 'review' && !dto.manual) throw new Error('该评论需人工复核后才能回复');
    let text = dto.replyText;
    let ruleId: number | null = null;
    let variantIndex: number | null = null;
    if (!text) {
      const rule = rules.find((r) => r.intent === row.intent && r.enabled);
      if (!rule) throw new Error('未配置该意图的话术，请在「话术与规则」中维护');
      variantIndex = Math.floor(Math.random() * rule.variants.length);
      text = rule.variants[variantIndex];
      ruleId = rule.id;
    }
    const hit = SENSITIVE.filter((w) => text.includes(w));
    if (hit.length) throw new Error(`回复命中敏感词，已拦截：${hit.join('、')}`);
    row.replied = true;
    row.replyText = text;
    row.repliedAt = new Date();
    row.updatedAt = new Date();
    if (ruleId) row.replyRuleId = ruleId;
    if (variantIndex !== null) row.replyVariantIndex = variantIndex;
    return row;
  },
  escalateComment: async (id: number, note: string) => {
    const row = comments.find((c) => c.id === id);
    row.escalated = true;
    row.decision = 'review';
    row.hitRule = row.hitRule || note || '人工接管';
    return row;
  },
  listSessions: async (q: any) => {
    let list = sessions;
    if (q?.status) list = list.filter((s) => s.status === q.status);
    const res = paged(list, q);
    return { ...res, list: res.list.map((s) => ({ ...s })) };
  },
  createSession: async (dto: any) => {
    const row = {
      id: nextId(), teamId: dto.teamId ?? 1, accountId: Number(dto.accountId), platform: dto.platform,
      platformUserId: dto.platformUserId || null, userNick: dto.userNick || null, status: 'open',
      assignedTo: null, assignedName: null, unread: 0, sourceCommentId: dto.sourceCommentId ?? null,
      sourceContentId: null, lastMessageAt: now(), createdAt: now(), updatedAt: now(),
    };
    sessions.unshift(row);
    return row;
  },
  listMessages: async (sessionId: number) => dmMessages.filter((m) => m.sessionId === sessionId),
  sendMessage: async (sessionId: number, dto: any) => {
    const text = (dto.content || '').trim();
    if (CONTACT_RE.test(text) && !dto.leadCard) {
      dmMessages.push({
        id: nextId(), sessionId, direction: 'out', content: text, usedLeadCard: false,
        createdBy: '当前用户', blocked: true, blockedReason: '私信中不得直接发送联系方式，请改用平台官方留资卡', createdAt: now(),
      });
      throw new Error('私信中不得直接发送联系方式，请改用平台官方留资卡');
    }
    const msg = {
      id: nextId(), sessionId, direction: 'out', content: text, usedLeadCard: !!dto.leadCard,
      createdBy: '当前用户', blocked: false, blockedReason: null, createdAt: now(),
    };
    dmMessages.push(msg);
    const s = sessions.find((x) => x.id === sessionId);
    if (s) s.lastMessageAt = new Date();
    return msg;
  },
  assignSession: async (sessionId: number, dto: any) => {
    const s = sessions.find((x) => x.id === sessionId);
    Object.assign(s, dto, { updatedAt: now() });
    return s;
  },
  listLeads: async (q: any) => {
    let list = leads.map((l) => ({
      ...l,
      poolStatus: l.poolStatus || (l.assignedTo ? 'owned' : 'pool'),
      lastContactAt: l.lastContactAt || null,
      nextFollowUpAt: l.nextFollowUpAt || null,
    }));
    if (q?.contactStatus) list = list.filter((l) => l.contactStatus === q.contactStatus);
    if (q?.pool === true || q?.pool === 'true' || q?.pool === 1 || q?.pool === '1') {
      list = list.filter((l) => l.poolStatus === 'pool');
    }
    if (q?.assignedTo !== undefined && q?.assignedTo !== null && q?.assignedTo !== '') {
      list = list.filter((l) => Number(l.assignedTo) === Number(q.assignedTo));
    }
    if (q?.followUpDue === true || q?.followUpDue === 'true' || q?.followUpDue === 1 || q?.followUpDue === '1') {
      const ts = Date.now();
      list = list.filter(
        (l) => l.nextFollowUpAt && new Date(l.nextFollowUpAt).getTime() <= ts && !['qualified', 'lost'].includes(l.contactStatus),
      );
    }
    const res = paged(list, q);
    return {
      ...res,
      list: res.list.map((l) => ({
        ...l,
        aiScore: l.aiScore ?? ((l.id * 37) % 55) + 45,
        aiTags:
          l.aiTags ?? (l.sourcePlatform === 'form' ? ['高意向', '落地页留资'] : ['内容引流', '待培育']),
        aiSummary: l.aiSummary ?? 'AI 画像：互动活跃但意向待确认，建议 24h 内 1 对 1 跟进。',
      })),
    };
  },
  exportLeads: async () => {
    const headers = [
      'id', 'contactName', 'contactPhone', 'contactEmail', 'sourcePlatform',
      'contactStatus', 'poolStatus', 'assignedName', 'utmSource', 'remark',
    ];
    const esc = (v: any) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.join(',')];
    for (const l of leads) lines.push(headers.map((h) => esc(l[h])).join(','));
    return { filename: `leads-${Date.now()}.csv`, total: leads.length, content: lines.join('\n') };
  },
  importLeads: async (dto: any) => {
    const rows = (dto.rows || []).slice(0, 1000);
    let created = 0;
    const skipped: { row: number; reason: string }[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i] || {};
      const contactName = String(r.contactName ?? r.name ?? '').trim();
      const phone = String(r.contactPhone ?? r.phone ?? '').trim();
      const email = String(r.contactEmail ?? r.email ?? '').trim();
      if (!contactName && !phone && !email) {
        skipped.push({ row: i + 1, reason: '缺少联系人 / 手机 / 邮箱' });
        continue;
      }
      if (phone && leads.some((l) => l.contactPhone === phone)) {
        skipped.push({ row: i + 1, reason: '重复手机号' });
        continue;
      }
      if (email && leads.some((l) => l.contactEmail === email)) {
        skipped.push({ row: i + 1, reason: '重复邮箱' });
        continue;
      }
      await mock.createLead({
        sourcePlatform: r.sourcePlatform || 'import',
        contactName: contactName || undefined,
        phone: phone || undefined,
        email: email || undefined,
        utmSource: r.utmSource || undefined,
        utmMedium: r.utmMedium || undefined,
        utmCampaign: r.utmCampaign || undefined,
      });
      created += 1;
    }
    return { total: rows.length, created, skipped };
  },
  createLead: async (dto: any) => {
    const row = {
      id: nextId(), teamId: dto.teamId ?? 1, sourcePlatform: dto.sourcePlatform,
      sourceAccountId: dto.sourceAccountId ?? null, sourceContentId: dto.sourceContentId ?? null,
      sourceCommentId: dto.sourceCommentId ?? null, sourceSessionId: dto.sourceSessionId ?? null,
      contactName: dto.contactName || null, contactPhone: dto.phone || null, contactEmail: dto.email || null,
      contactStatus: 'new', consentFlag: false, stopFlag: false,
      assignedTo: null, assignedName: null, remark: '', poolStatus: 'pool',
      lastContactAt: null, nextFollowUpAt: null, createdAt: now(), updatedAt: now(),
    };
    leads.unshift(row);
    // 客户归并：团队 + 姓名（并补全联系方式）
    if (row.contactName) {
      let c = contacts.find((x) => (x.teamId ?? null) === (row.teamId ?? null) && x.name === row.contactName);
      if (!c) {
        c = {
          id: nextId(), teamId: row.teamId ?? null, name: row.contactName,
          phone: row.contactPhone || null, email: row.contactEmail || null,
          platforms: [] as string[], leadCount: 0, qualifiedCount: 0, aiScore: null,
          lastContactAt: null, remark: '', createdAt: now(), updatedAt: now(),
        };
        contacts.unshift(c);
      }
      if (!c.phone && row.contactPhone) c.phone = row.contactPhone;
      if (!c.email && row.contactEmail) c.email = row.contactEmail;
      row.contactId = c.id;
      c.leadCount += 1;
      if (row.sourcePlatform && !c.platforms.includes(row.sourcePlatform)) c.platforms.push(row.sourcePlatform);
    }
    leadActivities.unshift({
      id: nextId(), teamId: row.teamId, leadId: row.id, type: 'system',
      content: `线索创建（来源：${row.sourcePlatform}）`, fromStatus: null, toStatus: 'new',
      operatorId: null, operatorName: null, nextFollowUpAt: null, createdAt: now(),
    });
    return row;
  },
  updateLead: async (id: number, dto: any) => {
    const row = leads.find((l) => l.id === id);
    if (!row) throw new Error('线索不存在');
    const fromStatus = row.contactStatus;
    const fromAssigned = row.assignedName;
    Object.assign(row, dto, { updatedAt: now() });
    if (dto.phone !== undefined) row.contactPhone = dto.phone;
    if (dto.email !== undefined) row.contactEmail = dto.email;
    if (dto.assignedTo !== undefined || dto.assignedName !== undefined) {
      row.poolStatus = row.assignedTo ? 'owned' : 'pool';
    }
    if (row.contactId && (dto.phone || dto.email)) {
      const c = contacts.find((x) => x.id === row.contactId);
      if (c) {
        if (dto.phone && !c.phone) c.phone = dto.phone;
        if (dto.email && !c.email) c.email = dto.email;
        c.updatedAt = now();
      }
    }
    if (dto.contactStatus && dto.contactStatus !== fromStatus) {
      leadActivities.unshift({
        id: nextId(), teamId: row.teamId, leadId: id, type: 'status',
        content: `状态变更 ${fromStatus} → ${dto.contactStatus}`, fromStatus, toStatus: dto.contactStatus,
        operatorId: null, operatorName: '当前用户', nextFollowUpAt: null, createdAt: now(),
      });
    } else if (dto.assignedName !== undefined && dto.assignedName !== fromAssigned) {
      leadActivities.unshift({
        id: nextId(), teamId: row.teamId, leadId: id, type: 'assign',
        content: `负责人变更 ${fromAssigned || '未分配'} → ${dto.assignedName || '未分配'}`, fromStatus: null, toStatus: null,
        operatorId: null, operatorName: '当前用户', nextFollowUpAt: null, createdAt: now(),
      });
    }
    if (row.contactId) {
      const c = contacts.find((x) => x.id === row.contactId);
      if (c) {
        c.qualifiedCount = leads.filter((l) => l.contactId === c.id && l.contactStatus === 'qualified').length;
        c.updatedAt = now();
      }
    }
    return row;
  },
  /* ---- 线索跟进闭环 ---- */
  listLeadActivities: async (leadId: number) =>
    leadActivities.filter((a) => a.leadId === leadId).sort((a, b) => b.id - a.id),
  addLeadActivity: async (leadId: number, dto: any) => {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) throw new Error('线索不存在');
    const fromStatus = lead.contactStatus;
    lead.lastContactAt = now();
    if (dto.toStatus) lead.contactStatus = dto.toStatus;
    if (dto.nextFollowUpAt !== undefined) lead.nextFollowUpAt = dto.nextFollowUpAt || null;
    lead.updatedAt = now();
    const activity = {
      id: nextId(), teamId: lead.teamId, leadId, type: dto.type || 'note',
      content: (dto.content || '').trim() || '—', fromStatus, toStatus: dto.toStatus ?? null,
      operatorId: null, operatorName: '当前用户', nextFollowUpAt: dto.nextFollowUpAt || null, createdAt: now(),
    };
    leadActivities.unshift(activity);
    return { activity, lead: { ...lead, poolStatus: lead.poolStatus || (lead.assignedTo ? 'owned' : 'pool') } };
  },
  claimLead: async (leadId: number) => {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) throw new Error('线索不存在');
    if (lead.assignedTo || lead.poolStatus === 'owned') throw new Error('该线索已被认领');
    lead.assignedName = '当前用户';
    lead.poolStatus = 'owned';
    lead.updatedAt = now();
    leadActivities.unshift({
      id: nextId(), teamId: lead.teamId, leadId, type: 'assign', content: '认领线索（当前用户）',
      fromStatus: null, toStatus: null, operatorId: null, operatorName: '当前用户', nextFollowUpAt: null, createdAt: now(),
    });
    return lead;
  },
  releaseLead: async (leadId: number) => {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) throw new Error('线索不存在');
    const prev = lead.assignedName || '未分配';
    lead.assignedTo = null;
    lead.assignedName = null;
    lead.poolStatus = 'pool';
    lead.updatedAt = now();
    leadActivities.unshift({
      id: nextId(), teamId: lead.teamId, leadId, type: 'assign', content: `释放回公海（原负责人：${prev}）`,
      fromStatus: null, toStatus: null, operatorId: null, operatorName: '当前用户', nextFollowUpAt: null, createdAt: now(),
    });
    return lead;
  },
  bulkAssignLeads: async (dto: any) => {
    const ids = (dto.ids || []).map(Number);
    let ok = 0;
    for (const lead of leads) {
      if (!ids.includes(Number(lead.id))) continue;
      lead.assignedTo = dto.assignedTo ?? null;
      lead.assignedName = dto.assignedName ?? null;
      lead.poolStatus = dto.assignedTo || dto.assignedName ? 'owned' : 'pool';
      lead.updatedAt = now();
      leadActivities.unshift({
        id: nextId(), teamId: lead.teamId, leadId: lead.id, type: 'assign',
        content: `批量分配 → ${dto.assignedName || '未分配'}`, fromStatus: null, toStatus: null,
        operatorId: null, operatorName: '当前用户', nextFollowUpAt: null, createdAt: now(),
      });
      ok += 1;
    }
    return { ok, skipped: [] };
  },
  autoAssignLeads: async (dto: any) => {
    const assignees = (dto.assignees || []).filter((a: any) => a && (a.id || a.name));
    if (!assignees.length) throw new Error('请提供分配成员');
    let candidates = leads.filter((l) => {
      if (dto.ids?.length) return dto.ids.map(Number).includes(Number(l.id));
      return (l.poolStatus || (l.assignedTo ? 'owned' : 'pool')) === 'pool';
    });
    if (dto.strategy === 'by_score') {
      candidates = [...candidates].sort(
        (a, b) => (b.aiScore || ((b.id * 37) % 55) + 45) - (a.aiScore || ((a.id * 37) % 55) + 45),
      );
    }
    candidates = candidates.slice(0, Math.min(Number(dto.limit) || 50, 200));
    candidates.forEach((lead, i) => {
      const who = assignees[i % assignees.length];
      lead.assignedTo = who.id ?? null;
      lead.assignedName = who.name ?? null;
      lead.poolStatus = 'owned';
      lead.updatedAt = now();
      leadActivities.unshift({
        id: nextId(), teamId: lead.teamId, leadId: lead.id, type: 'assign',
        content: `自动分配 → ${who.name || who.id}`, fromStatus: null, toStatus: null,
        operatorId: null, operatorName: '当前用户', nextFollowUpAt: null, createdAt: now(),
      });
    });
    return { assigned: candidates.length, strategy: dto.strategy || 'round_robin' };
  },
  followUps: async (days = 0) => {
    const until = Date.now() + Math.max(0, Number(days) || 0) * 86400000;
    return leads
      .filter((l) => l.nextFollowUpAt && new Date(l.nextFollowUpAt).getTime() <= until && !['qualified', 'lost'].includes(l.contactStatus))
      .sort((a, b) => new Date(a.nextFollowUpAt).getTime() - new Date(b.nextFollowUpAt).getTime())
      .map((l) => ({ ...l, overdue: new Date(l.nextFollowUpAt).getTime() < Date.now() }));
  },
  leadStats: async () => {
    const total = leads.length;
    const qualified = leads.filter((l) => l.contactStatus === 'qualified').length;
    const nowTs = Date.now();
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return {
      total,
      pool: leads.filter((l) => (l.poolStatus || (l.assignedTo ? 'owned' : 'pool')) === 'pool').length,
      owned: leads.filter((l) => (l.poolStatus || (l.assignedTo ? 'owned' : 'pool')) === 'owned').length,
      qualified,
      lost: leads.filter((l) => l.contactStatus === 'lost').length,
      overdue: leads.filter(
        (l) => l.nextFollowUpAt && new Date(l.nextFollowUpAt).getTime() <= nowTs && !['qualified', 'lost'].includes(l.contactStatus),
      ).length,
      todayNew: leads.filter((l) => new Date(l.createdAt).getTime() >= start.getTime()).length,
      conversionRate: total ? Math.round((qualified / total) * 1000) / 10 : 0,
    };
  },
  /* ---- 客户主数据 / 客户 360 ---- */
  listContacts: async (q: any) => {
    let list = contacts;
    if (q?.keyword) {
      const kw = String(q.keyword);
      list = list.filter((c) => c.name.includes(kw) || String(c.phone || '').includes(kw) || String(c.email || '').includes(kw));
    }
    const res = paged(list, q);
    return { ...res, list: res.list.map((c) => ({ ...c, platforms: [...(c.platforms || [])] })) };
  },
  getContact: async (id: number) => {
    const c = contacts.find((x) => x.id === Number(id));
    if (!c) throw new Error('客户不存在');
    const rows = leads.filter((l) => l.contactId === c.id).sort((a, b) => b.id - a.id);
    const leadIds = rows.map((l) => l.id);
    const acts = leadActivities
      .filter((a) => leadIds.includes(a.leadId))
      .sort((a, b) => b.id - a.id)
      .slice(0, 100);
    return { ...c, platforms: [...(c.platforms || [])], leads: rows, activities: acts };
  },
  updateContact: async (id: number, dto: any) => {
    const c = contacts.find((x) => x.id === Number(id));
    if (!c) throw new Error('客户不存在');
    Object.assign(c, dto, { updatedAt: now() });
    return { ...c, platforms: [...(c.platforms || [])] };
  },
  mergeContacts: async (primaryId: number, dto: any) => {
    const primary = contacts.find((c) => c.id === Number(primaryId));
    if (!primary) throw new Error('客户不存在');
    const ids = (dto.ids || []).map(Number).filter((n: number) => n !== Number(primaryId));
    for (const id of ids) {
      const row = contacts.find((c) => c.id === id);
      if (!row) continue;
      for (const l of leads) {
        if (l.contactId === row.id) {
          l.contactId = primary.id;
          primary.leadCount += 1;
          if (l.contactStatus === 'qualified') primary.qualifiedCount += 1;
        }
      }
      for (const p of row.platforms || []) {
        if (!primary.platforms.includes(p)) primary.platforms.push(p);
      }
      const idx = contacts.indexOf(row);
      if (idx >= 0) contacts.splice(idx, 1);
    }
    primary.updatedAt = now();
    return mock.getContact(primary.id);
  },
  /* ---- 渠道成本与 ROI ---- */
  listChannelCosts: async (q: any) => {
    let list = channelCosts;
    if (q?.keyword) {
      const kw = String(q.keyword);
      list = list.filter((c) => `${c.channel}${c.campaign || ''}`.includes(kw));
    }
    return paged(list, q);
  },
  createChannelCost: async (dto: any) => {
    const row = {
      id: nextId(), teamId: dto.teamId ?? 1, channel: dto.channel, campaign: dto.campaign || null,
      periodStart: dto.periodStart || null, periodEnd: dto.periodEnd || null,
      amount: Number(dto.amount) || 0, note: dto.note || '', createdBy: '当前用户', createdAt: now(),
    };
    channelCosts.unshift(row);
    return row;
  },
  removeChannelCost: async (id: number) => {
    const i = channelCosts.findIndex((c) => c.id === Number(id));
    if (i >= 0) channelCosts.splice(i, 1);
    return { id };
  },
  channelRoi: async (days = 30) => {
    const since = Date.now() - Math.max(1, Number(days) || 30) * 86400000;
    const map = new Map<string, any>();
    for (const l of leads) {
      if (new Date(l.createdAt).getTime() < since) continue;
      const channel = l.utmSource || l.sourcePlatform || 'unknown';
      const r = map.get(channel) || { channel, leads: 0, qualified: 0, cost: 0 };
      r.leads += 1;
      if (l.contactStatus === 'qualified') r.qualified += 1;
      map.set(channel, r);
    }
    for (const c of channelCosts) {
      const r = map.get(c.channel) || { channel: c.channel, leads: 0, qualified: 0, cost: 0 };
      r.cost += Number(c.amount) || 0;
      map.set(c.channel, r);
    }
    const rows = [...map.values()]
      .map((r) => ({
        ...r,
        cpl: r.leads ? Math.round((r.cost / r.leads) * 100) / 100 : null,
        qualifiedCpl: r.qualified ? Math.round((r.cost / r.qualified) * 100) / 100 : null,
        conversionRate: r.leads ? Math.round((r.qualified / r.leads) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.leads - a.leads);
    const totalCost = rows.reduce((a, b) => a + b.cost, 0);
    const totalLeads = rows.reduce((a, b) => a + b.leads, 0);
    const totalQualified = rows.reduce((a, b) => a + b.qualified, 0);
    return {
      days: Number(days) || 30,
      rows,
      total: {
        cost: Math.round(totalCost * 100) / 100,
        leads: totalLeads,
        qualified: totalQualified,
        cpl: totalLeads ? Math.round((totalCost / totalLeads) * 100) / 100 : null,
        qualifiedCpl: totalQualified ? Math.round((totalCost / totalQualified) * 100) / 100 : null,
      },
    };
  },
  convertFromSession: async (sessionId: number) => {
    const exist = leads.find((l) => l.sourceSessionId === sessionId);
    if (exist) return exist;
    const s = sessions.find((x) => x.id === sessionId);
    return mock.createLead({
      sourcePlatform: s?.platform || 'other', sourceAccountId: s?.accountId,
      sourceContentId: s?.sourceContentId, sourceCommentId: s?.sourceCommentId,
      sourceSessionId: sessionId, contactName: s?.userNick, teamId: s?.teamId,
    });
  },
  listRules: async () => rules.map((r) => ({ ...r })),
  createRule: async (dto: any) => {
    if ((dto.variants || []).length < 3) throw new Error('同一意图至少维护 3 个话术变体，降低重复度');
    const row = {
      id: nextId(), teamId: dto.teamId ?? null, intent: dto.intent, platform: dto.platform || '*',
      variants: dto.variants, autoReply: dto.autoReply ?? false,
      frequency: dto.frequency || { dayComment: 50, dayDm: 100, hourTouch: 20 }, enabled: true,
    };
    rules.push(row);
    return row;
  },
  updateRule: async (id: number, dto: any) => {
    const row = rules.find((r) => r.id === id);
    Object.assign(row, dto);
    return row;
  },
  ruleStats: async (days = 30) => {
    const since = Date.now() - Math.max(1, Number(days) || 30) * 86400000;
    const replied = comments.filter(
      (c) => c.replied && c.replyRuleId && Number(new Date(c.createdAt)) >= since,
    );
    const qualifiedIds = new Set(
      leads.filter((l) => l.contactStatus === 'qualified' && l.sourceCommentId).map((l) => Number(l.sourceCommentId)),
    );
    const rows = rules.map((r) => {
      const variants = (r.variants || []).map((text: string, index: number) => {
        const list = replied.filter((c) => c.replyRuleId === r.id && c.replyVariantIndex === index);
        const sent = list.length;
        const converted = list.filter((c) => qualifiedIds.has(Number(c.id))).length;
        return {
          index,
          text,
          sent,
          converted,
          conversionRate: sent ? Math.round((converted / sent) * 1000) / 10 : 0,
        };
      });
      const totalSent = variants.reduce((a, b) => a + b.sent, 0);
      const totalConverted = variants.reduce((a, b) => a + b.converted, 0);
      const best = [...variants].sort((a, b) => b.conversionRate - a.conversionRate || b.converted - a.converted)[0];
      return {
        ruleId: r.id,
        intent: r.intent,
        intentLabel: r.intentLabel || r.intent,
        platform: r.platform,
        autoReply: r.autoReply,
        variants,
        totalSent,
        totalConverted,
        conversionRate: totalSent ? Math.round((totalConverted / totalSent) * 1000) / 10 : 0,
        bestVariantIndex: totalSent && best ? best.index : null,
      };
    });
    return { days: Number(days) || 30, rows };
  },
  funnel: async () => ({
    comments: comments.length,
    replied: comments.filter((c) => c.replied).length,
    sessions: sessions.length,
    leads: leads.length,
    qualified: leads.filter((l) => l.contactStatus === 'qualified').length,
    highRisk: comments.filter((c) => c.riskLevel === 'high').length,
  }),
  frequencyStatus: async (_accountId?: number) => ({
    dayComment: { allowed: true, used: 12, limit: 50 },
    dayDm: { allowed: true, used: 33, limit: 100 },
    hourTouch: { allowed: true, used: 5, limit: 20 },
  }),

  /* ---- 线上获客表单 ---- */
  listForms: async (q: any) => {
    let list = leadForms;
    if (q?.keyword) list = list.filter((f) => (f.title + f.formKey).includes(q.keyword));
    const res = paged(list, q);
    return { ...res, list: res.list.map((f) => ({ ...f, fields: f.fields ? JSON.parse(f.fields) : [] })) };
  },
  getForm: async (key: any) => {
    const row = leadForms.find((f) => (Number.isFinite(Number(key)) ? f.id === Number(key) : f.formKey === key));
    if (!row) throw new Error('表单不存在');
    return { ...row, fields: row.fields ? JSON.parse(row.fields) : [] };
  },
  createForm: async (dto: any) => {
    // 业务描述驱动 AI 智能生成字段 / 标题（mock 直接给一套高转化模板）
    const aiFields =
      dto.businessDesc && (!dto.fields || !dto.fields.length)
        ? [
            { name: 'phone', label: '手机号', type: 'tel', required: true },
            { name: 'name', label: '姓名', type: 'text', required: false },
            { name: 'intent', label: '咨询意向', type: 'text', required: false },
          ]
        : dto.fields || [];
    const row = {
      id: nextId(),
      formKey: `f_${Math.random().toString(16).slice(2, 10)}`,
      teamId: dto.teamId ?? 1,
      title: dto.title || (dto.businessDesc ? `留资表单·${dto.businessDesc.slice(0, 8)}` : '未命名表单'),
      description: dto.description || (dto.businessDesc ? `由 AI 基于业务描述生成：${dto.businessDesc}` : ''),
      fields: JSON.stringify(aiFields),
      utmSource: dto.utmSource ?? null,
      utmMedium: dto.utmMedium ?? null,
      utmCampaign: dto.utmCampaign ?? null,
      status: 'active',
      landingUrl: dto.landingUrl ?? '',
      createdAt: now(),
    };
    leadForms.unshift(row);
    return { ...row, fields: aiFields };
  },
  updateForm: async (id: number, dto: any) => {
    const row = leadForms.find((f) => f.id === id);
    if (!row) throw new Error('表单不存在');
    Object.assign(row, dto, { fields: dto.fields ? JSON.stringify(dto.fields) : row.fields });
    return { ...row, fields: JSON.parse(row.fields) };
  },
  removeForm: async (id: number) => {
    const i = leadForms.findIndex((f) => f.id === id);
    if (i >= 0) leadForms.splice(i, 1);
    return { id };
  },
  submitForm: async (formKey: string, dto: any) => {
    const row = leadForms.find((f) => f.formKey === formKey);
    if (!row || row.status !== 'active') throw new Error('表单不存在或未启用');
    // 与真实后端保持一致：走 createLead（客户归并 + 联系方式落库 + 跟进时间线）
    return mock.createLead({
      sourcePlatform: 'form',
      contactName: dto.contactName,
      phone: dto.phone,
      email: dto.email,
      teamId: row.teamId ?? 1,
      utmSource: dto.utmSource || row.utmSource || undefined,
      utmMedium: dto.utmMedium || row.utmMedium || undefined,
      utmCampaign: dto.utmCampaign || row.utmCampaign || undefined,
      experimentId: dto.experimentId,
      variantKey: dto.variantKey,
    });
  },

  /* ---- 发布即获客看板 ---- */
  acquisitionByContent: async (q: any) => {
    const rows = [
      { id: 1, contentId: 101, platform: 'xiaohongshu', publishedAt: now(), leadCount: 23, aiPotential: 82, aiReason: '强种草属性，评论区易引发咨询' },
      { id: 2, contentId: 102, platform: 'douyin', publishedAt: now(), leadCount: 11, aiPotential: 64, aiReason: '泛流量大但意向弱，需引导私信' },
      { id: 3, contentId: 103, platform: 'bilibili', publishedAt: now(), leadCount: 7, aiPotential: 58, aiReason: '长尾搜索价值高，转化偏慢' },
    ];
    const res = paged(rows, q);
    return { list: res.list, total: res.total };
  },

  /* ---- AB 实验获客 ---- */
  experimentsList: async (q: any) => {
    let list = experiments;
    if (q?.keyword) list = list.filter((e) => e.name.includes(q.keyword));
    const res = paged(list, q);
    return { ...res, list: res.list.map((e) => ({ ...e })) };
  },
  experimentAcquisition: async (id: number) => {
    const exp = experiments.find((e) => e.id === Number(id));
    if (!exp) throw new Error('实验不存在');
    const variants = exp.variants.map((v: any) => ({
      variantKey: v.key,
      exposures: v.exposures,
      conversions: v.conversions,
      leadCount: v.leads,
      cvr: v.exposures ? Number(((v.conversions / v.exposures) * 100).toFixed(2)) : 0,
      leadRate: v.exposures ? Number(((v.leads / v.exposures) * 100).toFixed(2)) : 0,
    }));
    const best = [...variants].sort((a, b) => b.leadRate - a.leadRate)[0];
    return {
      variants,
      aiInsight: best
        ? `变体 ${best.variantKey}（${exp.variants.find((v: any) => v.key === best.variantKey)?.name}）获客线索率最高（${best.leadRate}%），建议将该版本定为胜出版本并扩大投放；其余变体可针对落地页引导文案再做一轮迭代。`
        : null,
    };
  },
  experimentDetail: async (id: number) => {
    const exp = experiments.find((e) => e.id === Number(id));
    if (!exp) throw new Error('实验不存在');
    return { ...exp, variants: exp.variants.map((v: any) => ({ ...v })) };
  },
  experimentCreate: async (dto: any) => {
    const row = {
      id: nextId(),
      name: dto.name || '未命名实验',
      status: dto.status || 'draft',
      goal: dto.goal || 'lead',
      hypothesis: dto.hypothesis || '',
      platforms: dto.platforms || [],
      variants: (dto.variants || []).map((v: any, i: number) => ({
        key: v.key || String.fromCharCode(65 + i),
        name: v.name || `变体${i + 1}`,
        exposures: 0,
        leads: 0,
        conversions: 0,
      })),
      createdAt: now(),
    };
    experiments.unshift(row);
    return { ...row };
  },
  experimentUpdate: async (id: number, dto: any) => {
    const exp = experiments.find((e) => e.id === Number(id));
    if (!exp) throw new Error('实验不存在');
    if (dto.name !== undefined) exp.name = dto.name;
    if (dto.status !== undefined) exp.status = dto.status;
    if (dto.hypothesis !== undefined) exp.hypothesis = dto.hypothesis;
    return { ...exp };
  },
  experimentRemove: async (id: number) => {
    const i = experiments.findIndex((e) => e.id === Number(id));
    if (i >= 0) experiments.splice(i, 1);
    return { id };
  },
  experimentTrack: async (id: number, dto: any) => {
    const exp = experiments.find((e) => e.id === Number(id));
    if (!exp) throw new Error('实验不存在');
    const v = exp.variants.find((x: any) => x.key === dto.variantKey);
    if (v && ['exposure', 'lead', 'conversion'].includes(dto.metric)) {
      const field = dto.metric === 'exposure' ? 'exposures' : dto.metric === 'lead' ? 'leads' : 'conversions';
      v[field] = (v[field] || 0) + (dto.count || 1);
    }
    return { ok: true };
  },
  experimentMetrics: async (id: number) => {
    const exp = experiments.find((e) => e.id === Number(id));
    if (!exp) throw new Error('实验不存在');
    const variants = exp.variants.map((v: any) => ({
      variantKey: v.key,
      exposures: v.exposures,
      conversions: v.conversions,
      leads: v.leads,
      cvr: v.exposures ? Number(((v.conversions / v.exposures) * 100).toFixed(2)) : 0,
      leadRate: v.exposures ? Number(((v.leads / v.exposures) * 100).toFixed(2)) : 0,
    }));
    const best = [...variants].sort((a, b) => b.leadRate - a.leadRate)[0];
    return {
      variants,
      aiInsight: best
        ? `变体 ${best.variantKey} 获客线索率最高（${best.leadRate}%），建议定为胜出版本。`
        : null,
    };
  },

  /* ---- 选题库 ---- */
  topicsList: async (q: any) => {
    let list = topics;
    if (q?.keyword) list = list.filter((t) => (t.title + (t.tags || []).join(',')).includes(q.keyword));
    if (q?.status) list = list.filter((t) => t.status === q.status);
    if (q?.source) list = list.filter((t) => t.source === q.source);
    if (q?.platform) list = list.filter((t) => t.platform === q.platform);
    const res = paged(list, q);
    return { list: res.list.map((t) => ({ ...t })), total: res.total };
  },
  topicDetail: async (id: number) => {
    const t = topics.find((x) => x.id === Number(id));
    if (!t) throw new Error('选题不存在');
    return { ...t };
  },
  topicCreate: async (dto: any) => {
    const row = {
      id: nextId(),
      title: dto.title || '未命名选题',
      description: dto.description || '',
      tags: dto.tags || [],
      source: dto.source || 'manual',
      hotScore: dto.hotScore ?? 0,
      platform: dto.platform ?? null,
      status: dto.status || 'active',
      note: dto.note || '',
      createdAt: now(),
    };
    topics.unshift(row);
    return { ...row };
  },
  topicUpdate: async (id: number, dto: any) => {
    const t = topics.find((x) => x.id === Number(id));
    if (!t) throw new Error('选题不存在');
    Object.assign(t, dto);
    return { ...t };
  },
  topicRemove: async (id: number) => {
    const i = topics.findIndex((x) => x.id === Number(id));
    if (i >= 0) topics.splice(i, 1);
    return { id };
  },
  topicsImport: async (dto: any) => {
    const platform = dto?.platform || 'douyin';
    const days = dto?.days || 7;
    const items = hotBoard
      .filter((h) => h.platform === platform || !dto?.platform)
      .slice(0, dto?.limit || 10)
      .map((h) => ({
        id: nextId(),
        title: h.title,
        description: `来自${platform}热榜`,
        tags: h.tags,
        source: 'hot',
        hotScore: h.heat,
        platform: h.platform,
        status: 'active',
        note: `近 ${days} 天热点`,
        createdAt: now(),
      }));
    topics.unshift(...items);
    return { imported: items.length, topics: items };
  },
  topicsHot: async (q: any) => {
    let list = hotBoard;
    if (q?.platform) list = list.filter((h) => h.platform === q.platform);
    return (q?.limit ? list.slice(0, Number(q.limit)) : list).map((h) => ({ ...h }));
  },
  topicAdopt: async (id: number, _dto?: any) => {
    const t = topics.find((x) => x.id === Number(id));
    if (!t) throw new Error('选题不存在');
    return { ok: true, contentId: nextId(), title: t.title };
  },

  /* ---- 开放 API：密钥与 Webhook ---- */
  openApiListKeys: async (_q: any = {}) => apiKeys.map((k: any) => ({ ...k, scopes: [...k.scopes] })),
  openApiCreateKey: async (dto: any) => {
    const raw = Math.random().toString(16).slice(2, 14);
    const prefix = `aks_${Math.random().toString(16).slice(2, 8)}`;
    const row = {
      id: nextId(),
      name: dto.name || 'default',
      prefix,
      scopes: dto.scopes && dto.scopes.length ? dto.scopes : ['content:read'],
      status: 'active',
      lastUsedAt: null,
      expiresAt: dto.expiresAt ?? null,
      createdAt: now(),
    };
    apiKeys.unshift(row);
    return { ...row, apiKey: `${prefix}.${raw}` };
  },
  openApiRevokeKey: async (id: number) => {
    const row = apiKeys.find((k: any) => k.id === id);
    if (row) row.status = 'revoked';
    return { id, status: 'revoked' };
  },
  openApiListWebhooks: async (_q: any = {}) =>
    webhooks.map((w: any) => ({ ...w, events: [...w.events] })),
  openApiCreateWebhook: async (dto: any) => {
    const row = {
      id: nextId(),
      url: dto.url,
      events: dto.events && dto.events.length ? dto.events : ['content.created'],
      status: 'active',
      lastStatus: null,
      lastError: null,
      lastFiredAt: null,
      createdAt: now(),
    };
    webhooks.unshift(row);
    return row;
  },
  openApiRemoveWebhook: async (id: number) => {
    const i = webhooks.findIndex((w: any) => w.id === id);
    if (i >= 0) webhooks.splice(i, 1);
    return { id };
  },
  openApiTestWebhook: async (id: number) => {
    const row = webhooks.find((w: any) => w.id === id);
    if (row) {
      row.lastStatus = 200;
      row.lastFiredAt = now();
    }
    return { ok: true, message: '测试事件已投递' };
  },

  /* ---- 内容与生成任务 ---- */
  listContents: async (q: any) => {
    let list = contents;
    if (q?.reviewStatus) list = list.filter((c) => c.reviewStatus === q.reviewStatus);
    else list = list.filter((c) => c.reviewStatus !== 'deleted');
    const res = paged(list, q);
    return { ...res, list: res.list.map((c) => ({ ...c })) };
  },
  detailContent: async (id: number) => contents.find((c) => c.id === id),
  createContent: async (dto: any) => {
    const row = { id: nextId(), reviewStatus: 'draft', editRatio: 0, humanEdited: false, aiRawVersion: null, aiModel: null, promptTemplateId: null, platformVariants: {}, mediaType: 'text', assetIds: [], createdBy: '当前用户', createdAt: now(), updatedAt: now(), ...dto };
    contents.unshift(row);
    return row;
  },
  aiCoverContent: async (id: number, dto: any = {}) => {
    const row: any = contents.find((c) => c.id === Number(id));
    if (!row) throw new Error('内容不存在');
    const result: any = await mock.aiGenerateImage({
      prompt: dto.prompt || row.title,
      size: dto.size || '1024x1024',
      n: 1,
      style: dto.style,
      negativePrompt: dto.negativePrompt,
      seed: dto.seed,
    });
    const maxAssetId = assets.reduce((m, a) => Math.max(m, Number(a.id) || 0), 0);
    const assetId = maxAssetId + 1;
    assets.unshift({
      id: assetId,
      teamId: row.teamId ?? null,
      name: `AI配图-${row.title}`.slice(0, 64),
      type: 'image',
      sizeBytes: 0,
      mimeType: 'image/svg+xml',
      storageKey: `ai-cover-${assetId}`,
      tags: [],
      source: 'ai',
      platformReady: {},
      status: 'active',
      modelName: result.model,
      createdBy: '当前用户',
      createdAt: now(),
      metadata: { previewUrl: result.images?.[0]?.url },
    });
    let ids = Array.isArray(row.assetIds) ? row.assetIds : [];
    if (!ids.includes(assetId)) ids = [assetId, ...ids];
    row.assetIds = ids;
    if (!row.mediaType || row.mediaType === 'text') row.mediaType = 'graphic';
    row.updatedAt = now();
    return { assetId, url: result.images?.[0]?.url || null, model: result.model };
  },
  updateContent: async (id: number, dto: any) => {
    const row = contents.find((c) => c.id === id);
    if (dto.body !== undefined && row.aiRawVersion) {
      row.editRatio = diffRatio(row.aiRawVersion, dto.body);
      row.humanEdited = row.editRatio > 0;
    }
    Object.assign(row, dto, { updatedAt: now() });
    return row;
  },
  generateContent: async (dto: any) => {
    const tpl = dto.promptTemplateId ? prompts.find((p) => p.id === dto.promptTemplateId) : null;
    const raw = tpl
      ? `【${tpl.name}】演示生成结果：围绕「${(dto.variables || {}).product || (dto.variables || {}).brand || '产品'}」产出 3 条候选文案，语气贴合平台，避免夸大宣传。`
      : '【演示生成结果】这是 AI 根据提示词产出的一段初稿正文，供人工修改后进入审核。';
    const row = {
      id: nextId(),
      teamId: dto.teamId ?? 1,
      title: dto.title || 'AI 生成初稿',
      body: raw,
      aiRawVersion: raw,
      promptTemplateId: dto.promptTemplateId ?? null,
      aiModel: dto.modelKey || 'demo-model',
      humanEdited: false,
      editRatio: 0,
      platformVariants: {},
      reviewStatus: 'pending',
      reviewNote: null,
      topic: dto.topic ?? null,
      createdBy: '当前用户',
      createdAt: now(),
      updatedAt: now(),
    };
    contents.unshift(row);
    return row;
  },
  reviewContent: async (id: number, dto: any) => {
    const row = contents.find((c) => c.id === id);
    if (!row) throw new Error('内容不存在');

    if (dto.action === 'submit') {
      if (row.reviewStatus === 'pending') throw new Error('内容已在审核队列中，请勿重复提交');
      if (row.reviewStatus === 'approved') throw new Error('内容已通过审核，可直接发布');
      if (!row.body || !String(row.body).trim()) throw new Error('正文为空，无法提交审核');
      row.reviewStatus = 'pending';
      row.reviewNote = null;
    } else {
      const min = dto.minEditRatio ?? 60;
      if (dto.action === 'approved' && row.editRatio < min) {
        throw new Error(`修改率 ${row.editRatio}% 低于下限 ${min}%，请先由人工深度修改后再提交`);
      }
      row.reviewStatus = dto.action;
      row.reviewNote = dto.note || null;
    }
    row.updatedAt = now();
    return row;
  },
  /** 软删内容：置 reviewStatus='deleted'，与后端默认列表排除一致 */
  removeContent: async (id: number) => {
    const row = contents.find((c) => c.id === id);
    if (!row) throw new Error('内容不存在');
    row.reviewStatus = 'deleted';
    return { id };
  },
  /** 批量软删内容（单条失败返回明细） */
  batchRemoveContents: async (ids: number[]) => {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await mock.removeContent(id);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '删除失败' });
      }
    }
    return { succeeded, failed };
  },
  /** 回收站恢复：deleted → draft */
  restoreContent: async (id: number) => {
    const row = contents.find((c) => c.id === id);
    if (!row) throw new Error('内容不存在');
    if (row.reviewStatus !== 'deleted') throw new Error('仅回收站内的内容可恢复');
    row.reviewStatus = 'draft';
    row.reviewNote = null;
    row.updatedAt = now();
    return { id };
  },
  /** 彻底删除：从内容数组物理移除（不可撤销） */
  purgeContent: async (id: number) => {
    const i = contents.findIndex((c) => c.id === id);
    if (i < 0) throw new Error('内容不存在');
    if (contents[i].reviewStatus !== 'deleted') throw new Error('仅回收站内的内容可彻底删除');
    contents.splice(i, 1);
    return { id };
  },
  /** 批量恢复内容 */
  batchRestoreContents: async (ids: number[]) => {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await mock.restoreContent(id);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '恢复失败' });
      }
    }
    return { succeeded, failed };
  },
  /** 批量彻底删除内容 */
  batchPurgeContents: async (ids: number[]) => {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await mock.purgeContent(id);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '彻底删除失败' });
      }
    }
    return { succeeded, failed };
  },
  taskCenter: async (limit = 5) => {
    const toItem = (t: any, kind: 'publish' | 'content') => ({
      kind,
      id: t.id,
      title: t.title,
      platform: t.platform ?? null,
      accountId: t.accountId ?? null,
      status: t.status ?? t.reviewStatus ?? '',
      errorCode: t.errorCode ?? null,
      errorMessage: t.errorMessage ?? null,
      at: t.updatedAt || t.createdAt || now(),
    });
    const publishing = publishTasks
      .filter((t) => ['queued', 'active', 'scheduled'].includes(t.status))
      .slice(0, limit)
      .map((t) => toItem(t, 'publish'));
    const review = contents
      .filter((c) => c.reviewStatus === 'pending')
      .slice(0, limit)
      .map((c) => toItem(c, 'content'));
    const failed = publishTasks
      .filter((t) => ['failed', 'manual'].includes(t.status))
      .slice(0, limit)
      .map((t) => toItem(t, 'publish'));
    return {
      groups: [
        { key: 'publishing', title: '发布中', color: 'brand', path: '/publish/tasks', total: publishing.length, items: publishing },
        { key: 'review', title: '待审核', color: 'warning', path: '/create/review', total: review.length, items: review },
        { key: 'failed', title: '失败待处理', color: 'danger', path: '/publish/retry', total: failed.length, items: failed },
      ],
      counts: {
        publishing: publishing.length,
        review: review.length,
        failed: failed.length,
        total: publishing.length + review.length + failed.length,
      },
      updatedAt: now(),
    };
  },

  contentCalendar: async (month?: string) => {
    const grouped: Record<string, any[]> = {};
    const unscheduled: any[] = [];
    contents.forEach((c: any, i: number) => {
      // 演示排期：前三条落在今天 / 明天，其余未排期
      const at = i === 0 ? hoursFromNow(3) : i === 1 ? hoursFromNow(4) : i === 2 ? hoursFromNow(30) : null;
      const item = {
        id: c.id,
        title: c.title,
        platform: c.platform ?? null,
        status: c.reviewStatus,
        scheduledAt: at,
      };
      if (!at) {
        unscheduled.push(item);
        return;
      }
      const key = String(at).slice(0, 10);
      if (month && !key.startsWith(month)) return;
      (grouped[key] = grouped[key] || []).push(item);
    });
    return { ...grouped, unscheduled };
  },

  contentConflicts: async (month?: string) => {
    const grouped: Record<string, any[]> = {};
    contents.forEach((c: any, i: number) => {
      const at = i === 0 ? hoursFromNow(3) : i === 1 ? hoursFromNow(4) : i === 2 ? hoursFromNow(30) : null;
      if (!at) return;
      const key = String(at).slice(0, 10);
      if (month && !key.startsWith(month)) return;
      (grouped[key] = grouped[key] || []).push({ id: c.id, title: c.title, scheduledAt: at });
    });
    const days: Record<string, { level: string; count: number }> = {};
    const items: any[] = [];
    for (const [key, arr] of Object.entries(grouped)) {
      days[key] = { level: 'ok', count: arr.length };
      for (let i = 0; i < arr.length; i += 1) {
        for (let j = i + 1; j < arr.length; j += 1) {
          const gap = Math.abs(new Date(arr[i].scheduledAt).getTime() - new Date(arr[j].scheduledAt).getTime());
          if (gap <= 2 * 3_600_000) {
            items.push({
              contentId: arr[i].id,
              title: arr[i].title,
              scheduledPublishAt: arr[i].scheduledAt,
              level: 'conflict',
              reason: 'time-overlap',
              conflictsWith: [
                { id: arr[j].id, title: arr[j].title, scheduledPublishAt: arr[j].scheduledAt },
              ],
            });
            days[key].level = 'conflict';
          }
        }
      }
      if (days[key].level === 'ok' && arr.length >= 5) days[key].level = 'warning';
    }
    return { month: month || '', items, days };
  },

  /** 渲染能力（演示模式不执行 ffmpeg，明确降级而不是伪造成片） */
  renderCapabilities: async () => ({
    ffmpeg: false,
    mixcut: false,
    avatar: false,
    tts: false,
    hints: [
      '演示模式不执行本地渲染：即时混剪需切换真实后端（VITE_USE_MOCK=false）',
      '真实模式需服务器安装 ffmpeg（生产镜像已内置），数字人还需 TTS_API_URL 或配音素材',
    ],
  }),
  renderMixCut: async (dto: any) => {
    if (!(dto?.clipAssetIds || []).length) throw new Error('请至少选择一个视频素材');
    return {
      supported: false,
      reason: '演示模式不执行 ffmpeg 渲染，请在 VITE_USE_MOCK=false 下调用真实后端（成片会写入素材中心）',
      plan: { clips: (dto.clipAssetIds || []).length, transition: dto.transition || 'none' },
    };
  },

  /* ---- 内容生产协作台 ---- */
  listOpsTasks: async (q: any) => {
    let list = opsTasks;
    if (q?.status) list = list.filter((t) => t.status === q.status);
    if (q?.type) list = list.filter((t) => t.type === q.type);
    if (q?.priority) list = list.filter((t) => t.priority === q.priority);
    if (q?.assigneeId) list = list.filter((t) => Number(t.assigneeId) === Number(q.assigneeId));
    if (q?.keyword) {
      const kw = String(q.keyword).toLowerCase();
      list = list.filter((t) => `${t.title} ${t.description || ''}`.toLowerCase().includes(kw));
    }
    if (q?.overdue === 'true' || q?.overdue === true) list = list.filter(opsOverdue);
    const res = paged(list, q);
    return { ...res, list: res.list.map(opsView) };
  },
  opsStats: async () => {
    const byStatus: Record<string, number> = { todo: 0, doing: 0, review: 0, done: 0 };
    const assigneeMap = new Map<string, any>();
    for (const t of opsTasks) {
      byStatus[t.status] = (byStatus[t.status] || 0) + 1;
      if (t.status !== 'done') {
        const key = String(t.assigneeId ?? 'none');
        const it = assigneeMap.get(key) || {
          assigneeId: t.assigneeId ?? null,
          name: t.assigneeName || '未指派',
          count: 0,
        };
        it.count += 1;
        assigneeMap.set(key, it);
      }
    }
    const week = Date.now() + 7 * 86_400_000;
    return {
      total: opsTasks.length,
      byStatus,
      overdue: opsTasks.filter(opsOverdue).length,
      dueSoon: opsTasks.filter((t) => {
        if (t.status === 'done' || !t.dueAt) return false;
        const d = new Date(t.dueAt).getTime();
        return d >= Date.now() && d <= week;
      }).length,
      byAssignee: [...assigneeMap.values()],
    };
  },
  createOpsTask: async (dto: any) => {
    const status = dto.status || 'todo';
    const row: any = {
      id: nextId(),
      teamId: dto.teamId ?? 2,
      title: String(dto.title || '').trim(),
      description: dto.description ?? null,
      type: dto.type || 'custom',
      status,
      priority: dto.priority || 'medium',
      assigneeId: dto.assigneeId ?? null,
      assigneeName: dto.assigneeName ?? null,
      dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
      sourceType: dto.sourceType ?? null,
      sourceId: dto.sourceId ?? null,
      sourceTitle: dto.sourceTitle ?? null,
      createdBy: '当前用户',
      completedAt: status === 'done' ? new Date() : null,
      createdAt: now(),
      updatedAt: now(),
    };
    opsTasks.unshift(row);
    return opsView(row);
  },
  updateOpsTask: async (id: number, dto: any) => {
    const row: any = opsTasks.find((t) => t.id === Number(id));
    if (!row) throw new Error('协作任务不存在');
    Object.assign(row, dto, { updatedAt: now() });
    if (dto.dueAt !== undefined) row.dueAt = dto.dueAt ? new Date(dto.dueAt) : null;
    if (dto.status !== undefined) {
      row.completedAt = dto.status === 'done' ? row.completedAt || new Date() : null;
    }
    return opsView(row);
  },
  removeOpsTask: async (id: number) => {
    const i = opsTasks.findIndex((t) => t.id === Number(id));
    if (i < 0) throw new Error('协作任务不存在');
    opsTasks.splice(i, 1);
    return { id: Number(id) };
  },
  batchOpsStatus: async (ids: number[], status: string) => {
    const updated: number[] = [];
    const skipped: any[] = [];
    for (const id of [...new Set((ids || []).map(Number))]) {
      const row: any = opsTasks.find((t) => t.id === id);
      if (!row) {
        skipped.push({ id, reason: '协作任务不存在' });
        continue;
      }
      row.status = status;
      row.completedAt = status === 'done' ? row.completedAt || new Date() : null;
      row.updatedAt = now();
      updated.push(id);
    }
    return { status, updated, skipped };
  },
  aiBreakdownOps: async (dto: any) => {
    const goal = String(dto?.goal || '').trim();
    if (!goal) throw new Error('请填写运营目标');
    const templates = [
      { title: '梳理目标人群与选题方向', type: 'topic', priority: 'high', description: '列出 5~10 个选题并标注关键词与验收标准。' },
      { title: '产出首版图文 / 视频脚本', type: 'content', priority: 'high', description: '交付正文 + 3 个候选标题，AI 原稿需人工修订。' },
      { title: '完成合规与品牌话术复核', type: 'review', priority: 'medium', description: '逐条过敏感词卡口，命中禁用词先回退修改。' },
      { title: '生成多平台差异化版本', type: 'content', priority: 'medium', description: '按平台规则改写标题、正文与话题标签。' },
      { title: '排期发布并配置错峰窗口', type: 'publish', priority: 'medium', description: '按账号健康度与限流窗口设置发布时间。' },
      { title: '回填数据并输出复盘结论', type: 'custom', priority: 'low', description: '同步平台指标，输出高表现内容与下一步建议。' },
    ];
    const limit = Math.min(8, Math.max(1, Number(dto?.limit) || 5));
    const dueAt = dto?.dueAt ? new Date(dto.dueAt) : null;
    const created = templates.slice(0, limit).map((t) => {
      const row: any = {
        id: nextId(),
        teamId: 2,
        title: t.title,
        description: t.description,
        type: t.type,
        status: 'todo',
        priority: t.priority,
        assigneeId: null,
        assigneeName: null,
        dueAt,
        sourceType: 'goal',
        sourceId: null,
        sourceTitle: goal.slice(0, 200),
        createdBy: '当前用户',
        completedAt: null,
        createdAt: now(),
        updatedAt: now(),
      };
      opsTasks.unshift(row);
      return opsView(row);
    });
    return { goal, model: 'demo-model', latencyMs: 220, created, failures: [] };
  },

  listGenerations: async (q: any) => {
    let list = generationTasks;
    if (q?.type) list = list.filter((g) => g.type === q.type);
    if (q?.status) list = list.filter((g) => g.status === q.status);
    const res = paged(list, q);
    return { ...res, list: res.list.map((g) => ({ ...g })) };
  },
  createGeneration: async (dto: any) => {
    const row = {
      id: nextId(),
      teamId: dto.teamId ?? 1,
      type: dto.type || 'text',
      modelId: dto.modelId ?? null,
      modelKey: dto.modelKey ?? 'demo-model',
      prompt: dto.prompt,
      status: 'queued',
      progress: 0,
      result: null,
      resultAssetId: null,
      errorMessage: null,
      queueJobId: `gen-${nextId()}`,
      createdBy: '当前用户',
      createdAt: now(),
      updatedAt: now(),
    };
    generationTasks.unshift(row);
    // 模拟进度推进
    let p = 0;
    const timer = setInterval(() => {
      p += 25;
      row.progress = Math.min(100, p);
      row.status = p >= 100 ? 'completed' : 'running';
      if (p >= 100) {
        row.result =
          dto.type === 'video'
            ? JSON.stringify({ assetId: 2, model: row.modelKey })
            : '【演示】生成结果已写入素材中心';
        row.resultAssetId = dto.type === 'video' ? 2 : 1;
        clearInterval(timer);
      }
    }, 800);
    return row;
  },
  autoDraft: async (dto: any) => {
    const topic = String(dto.topic || '').trim();
    const keywords: string[] = (dto.keywords || []).map((k: any) => String(k).trim()).filter(Boolean);
    const titles = [
      `${topic}：一文说清关键点`,
      `${topic}的 3 个实操建议`,
      `${topic}｜从入门到落地`,
    ];
    const body = [
      `## ${topic}`,
      '',
      `（演示正文）围绕「${topic}」展开：先给结论，再分点说明，最后收束到可以马上执行的下一步。`,
      '',
      '### 为什么值得关注',
      '',
      `- ${keywords[0] || topic} 是近期讨论度较高的话题；`,
      '- 读者最关心的是「今天就能不能用上」。',
      '',
      '### 可以直接落地的做法',
      '',
      '1. 明确目标与受众，别一上来就铺陈；',
      '2. 用一条可验证的小实验跑通；',
      '3. 复盘数据后再放量。',
    ].join('\n');
    const tags = Array.from(new Set([topic, ...keywords])).slice(0, 8);
    const row: any = {
      id: nextId(),
      teamId: 1,
      title: titles[0],
      body,
      aiRawVersion: body,
      aiModel: 'demo-model',
      humanEdited: false,
      editRatio: 0,
      mediaType: dto.mediaType || 'text',
      reviewStatus: 'draft',
      topic,
      tags,
      createdBy: '当前用户',
      createdAt: now(),
      updatedAt: now(),
    };
    contents.unshift(row);
    const pool = assets.filter((a) => a.status !== 'deleted').slice(0, 6);
    return {
      content: { ...row },
      titles,
      tags,
      summary: `${topic} 的要点摘要（演示）`,
      assets: dto.autoIllustrate === false ? [] : pool.map((a) => ({ ...a, matchReason: '演示匹配：与主题标签相近' })),
      model: 'demo-model',
      latencyMs: 800,
    };
  },
  reviseContent: async (id: number, dto: any) => {
    const row = contents.find((c) => c.id === Number(id));
    if (!row) throw new Error('内容不存在');
    const label = ({ polish: '润色', expand: '扩写', shorten: '缩写', custom: '按指令修改' } as any)[dto.action] || '改写';
    const body = `${row.body}\n\n（演示：已完成${label}，真实环境由模型改写正文）`;
    const base = row.topic || row.title;
    const titles = [`${row.title}｜${label}版`, `${base}：3 个关键点`, `${base}｜可直接照做的清单`];
    if (dto.apply) {
      row.body = body;
      row.humanEdited = true;
      row.editRatio = Math.min(100, Number(row.editRatio || 0) + 25);
      row.updatedAt = now();
    }
    return {
      body,
      titles,
      note: `已${label}正文，并给出 3 个候选标题`,
      editRatio: row.editRatio ?? null,
      applied: !!dto.apply,
      content: dto.apply ? { ...row } : null,
      model: 'demo-model',
      latencyMs: 600,
    };
  },
  suggestAssets: async (dto: any) => {
    const pool = assets.filter((a) => a.status !== 'deleted');
    let list = pool;
    if (dto.mediaType === 'image' || dto.mediaType === 'graphic') list = pool.filter((a) => a.type === 'image');
    else if (dto.mediaType === 'video') list = pool.filter((a) => a.type === 'video');

    const tags: string[] = (dto.tags || []).map((t: any) => String(t).toLowerCase());
    const keywords: string[] = (dto.keywords || []).map((t: any) => String(t));
    const content = dto.contentId ? contents.find((c) => c.id === Number(dto.contentId)) : null;
    if (content?.title) keywords.push(content.title);
    if (content?.topic) keywords.push(content.topic);
    if (Array.isArray(content?.tags)) tags.push(...content.tags.map((t: any) => String(t).toLowerCase()));

    const scored = list
      .map((a) => {
        const rowTags = (a.tags || []).map((t: any) => String(t).toLowerCase());
        const tagHits = tags.filter((t) => rowTags.some((rt) => rt.includes(t) || t.includes(rt)));
        const nameHits = keywords.filter((k) => String(a.name || '').includes(k));
        const score = tagHits.length * 3 + nameHits.length * 2;
        const reason = tagHits.length
          ? `标签命中：${tagHits.join('、')}`
          : nameHits.length
            ? `名称匹配：${nameHits.join('、')}`
            : '';
        return { a, score, reason };
      })
      .filter((x) => x.score > 0)
      .sort((x, y) => y.score - x.score);

    const picked = (
      scored.length ? scored : list.map((a) => ({ a, score: 0, reason: '暂无标签命中，按最新上传排序' }))
    ).slice(0, dto.limit || 6);
    return { items: picked.map((x: any) => ({ ...x.a, matchReason: x.reason })) };
  },
  retryGeneration: async (id: number) => {
    const row = generationTasks.find((g) => g.id === Number(id));
    if (!row) throw new Error('生成任务不存在');
    row.status = 'queued';
    row.progress = 0;
    row.errorMessage = null;
    row.updatedAt = now();
    return { ...row };
  },

  /* ---- 发布任务 ---- */
  listTasks: async (q: any) => {
    let list = publishTasks;
    if (q?.status) list = list.filter((t) => t.status === q.status);
    if (q?.platform) list = list.filter((t) => t.platform === q.platform);
    if (q?.accountId) list = list.filter((t) => t.accountId === Number(q.accountId));
    const res = paged(list, q);
    return { ...res, list: res.list.map((t) => ({ ...t })) };
  },
  detailTask: async (id: number) => publishTasks.find((t) => t.id === Number(id)) || null,
  statsTasks: async () => {
    const byStatus: Record<string, number> = {};
    for (const t of publishTasks) byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    return {
      total: publishTasks.length,
      byStatus,
      successRate: Math.round(((byStatus.completed || 0) / publishTasks.length) * 100),
      queue: { driver: 'memory', waiting: byStatus.queued || 0, active: 0, delayed: 0, failed: byStatus.failed || 0, completed: byStatus.completed || 0 },
      platforms: ['xiaohongshu'],
    };
  },
  rateLimits: async () =>
    ['douyin', 'xiaohongshu', 'bilibili', 'kuaishou', 'wechat', 'weibo'].map((p) => {
      const limit = { douyin: 10, xiaohongshu: 8, bilibili: 6, kuaishou: 8, wechat: 5, weibo: 10 }[p] || 10;
      const used = Math.floor(Math.random() * (limit + 2));
      return { platform: p, limit, used, remaining: Math.max(0, limit - used) };
    }),
  createTask: async (dto: any) => {
    const account = accounts.find((a) => a.id === Number(dto.accountId));
    const row: any = {
      id: nextId(),
      teamId: dto.teamId ?? account?.teamId ?? 1,
      contentId: dto.contentId ?? null,
      accountId: Number(dto.accountId),
      platform: account?.platform || 'other',
      variantPlatform: dto.variantPlatform ?? null,
      title: dto.title,
      body: dto.body,
      assetKeys: dto.assetKeys || [],
      scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : new Date(),
      executedAt: null,
      status: 'queued',
      queueJobId: `publish-${nextId()}`,
      retryCount: 0,
      maxRetry: dto.maxRetry ?? 5,
      errorCode: null,
      errorMessage: null,
      platformPostId: null,
      createdBy: '当前用户',
      createdAt: now(),
      updatedAt: now(),
    };
    publishTasks.unshift(row);
    // 模拟队列执行：1.5s 后按账号状态给出结果
    setTimeout(() => {
      const acc = accounts.find((a) => a.id === row.accountId);
      if (!acc || acc.status !== 'active' || !acc.hasCredential) {
        row.status = 'failed';
        row.errorCode = 'AUTH_MISSING';
        row.errorMessage = '未配置凭证或登录态已过期（AUTH_MISSING）';
      } else {
        row.status = 'completed';
        row.platformPostId = `${row.platform}_${Date.now()}`;
      }
      row.executedAt = new Date();
      row.updatedAt = new Date();
    }, 1500);
    return row;
  },
  /** 内容库一键发布：一条内容 × 多个账号（与后端 createFromContent 语义一致） */
  publishFromContent: async (dto: any) => {
    const content: any = contents.find((c) => c.id === Number(dto.contentId));
    if (!content) throw new Error('内容不存在');
    if (content.reviewStatus !== 'approved') {
      throw new Error('仅审核通过的内容可以发布，请先在「审核队列」通过审核');
    }
    const ids: number[] = [...new Set<number>(((dto.accountIds || []) as any[]).map(Number))];
    if (!ids.length) throw new Error('请至少选择一个发布账号');

    const created: any[] = [];
    const skipped: { accountId: number; reason: string }[] = [];
    const variantSelections: any[] = [];
    for (const accountId of ids) {
      const account = accounts.find((a) => a.id === accountId);
      if (!account) {
        skipped.push({ accountId, reason: '账号不存在' });
        continue;
      }
      if (account.status !== 'active') {
        skipped.push({ accountId, reason: '账号未启用或登录态已过期' });
        continue;
      }
      const busy = publishTasks.find(
        (t) =>
          t.contentId === content.id &&
          t.accountId === accountId &&
          ['draft', 'scheduled', 'queued', 'active'].includes(t.status),
      );
      if (busy) {
        skipped.push({ accountId, reason: `该账号已有进行中的任务 #${busy.id}` });
        continue;
      }
      let title = content.title;
      let body = content.body;
      let variantPlatform: string | undefined;
      if (dto.usePlatformVariants) {
        const platform = String(account.platform || '');
        const v = (content.platformVariants || {})[platform];
        if (v?.title && v?.body) {
          title = v.title;
          body = appendVariantTagsMock(v.body, Array.isArray(v.tags) ? v.tags : [], platform);
          variantPlatform = platform;
          variantSelections.push({ accountId, platform, used: 'variant' });
        } else {
          variantSelections.push({ accountId, platform, used: 'original', reason: '该平台尚无可用版本，已回退原稿' });
        }
      }
      const row = await mock.createTask({
        accountId,
        contentId: content.id,
        title,
        body,
        variantPlatform,
        assetKeys: (content.assetIds || []).map((id: any) => String(id)),
        scheduledAt: dto.scheduledAt,
        jitterMinutes: dto.jitterMinutes,
        maxRetry: dto.maxRetry,
        teamId: content.teamId,
      });
      created.push(row);
    }
    return { contentId: content.id, title: content.title, created, skipped, variantSelections };
  },

  /* ---- 多平台差异化版本（与后端 ContentVariantService 语义一致） ---- */
  listVariants: async (id: number) => {
    const c: any = contents.find((x) => x.id === Number(id));
    if (!c) throw new Error('内容不存在');
    if (!c.platformVariants || typeof c.platformVariants !== 'object') c.platformVariants = {};
    return {
      contentId: c.id,
      title: c.title,
      body: c.body,
      tags: Array.isArray(c.tags) ? c.tags : [],
      reviewStatus: c.reviewStatus,
      variants: { ...c.platformVariants },
      rules: VARIANT_RULES,
    };
  },
  generateVariants: async (id: number, dto: any) => {
    const c: any = contents.find((x) => x.id === Number(id));
    if (!c) throw new Error('内容不存在');
    if (c.reviewStatus === 'deleted') throw new Error('内容已在回收站，请先恢复');
    const platforms = [...new Set<string>(((dto?.platforms || []) as any[]).map((p) => String(p)))]
      .filter((p) => VARIANT_RULES.some((r) => r.code === p));
    if (!platforms.length) throw new Error('请选择有效的目标平台');
    if (!c.platformVariants || typeof c.platformVariants !== 'object') c.platformVariants = {};

    const generated: any[] = [];
    const skipped: any[] = [];
    const failures: any[] = [];
    for (const platform of platforms) {
      const rule: any = VARIANT_RULES.find((r) => r.code === platform);
      if (c.platformVariants[platform]?.humanEdited && dto?.overwrite !== true) {
        skipped.push({ platform, reason: '已有人工修订版本，未覆盖（可勾选覆盖人工修订）' });
        continue;
      }
      const title = `${rule.label}版｜${c.title}`.slice(0, rule.titleMax);
      const body = [
        `【演示生成 · ${rule.label}】按「${rule.style}」改写；真实模式由已登记文本模型生成。`,
        '',
        String(c.body || '').slice(0, rule.bodyMax),
      ].join('\n');
      const blocked = variantBlocked(`${title}\n${body}`);
      if (blocked.length) {
        failures.push({ platform, reason: `命中合规禁用词：${blocked.join('、')}` });
        continue;
      }
      const tags = (Array.isArray(c.tags) ? c.tags : []).slice(0, rule.tagsMax);
      const variant = {
        title,
        body,
        tags,
        aiRaw: { title, body, tags },
        humanEdited: false,
        model: 'demo-model',
        generatedAt: now(),
        compliance: { action: 'pass', level: 'low', words: [] },
      };
      c.platformVariants[platform] = variant;
      generated.push({ platform, variant });
    }
    c.updatedAt = now();
    return {
      contentId: c.id,
      generated,
      skipped,
      failures,
      variants: { ...c.platformVariants },
      previews: generated.map((g) => ({
        platform: g.platform,
        body: appendVariantTagsMock(g.variant.body, g.variant.tags, g.platform),
      })),
    };
  },
  saveVariant: async (id: number, platform: string, dto: any) => {
    const c: any = contents.find((x) => x.id === Number(id));
    if (!c) throw new Error('内容不存在');
    const code = String(platform || '');
    const rule: any = VARIANT_RULES.find((r) => r.code === code);
    if (!rule) throw new Error(`不支持的平台：${platform}`);
    const title = String(dto?.title || '').replace(/\s+/g, ' ').trim().slice(0, rule.titleMax);
    const body = String(dto?.body || '').trim();
    if (!title || !body) throw new Error('标题与正文不能为空');
    const blocked = variantBlocked(`${title}\n${body}`);
    if (blocked.length) throw new Error(`内容命中合规禁用词：${blocked.join('、')}，请修改后再保存`);
    if (!c.platformVariants || typeof c.platformVariants !== 'object') c.platformVariants = {};
    const prev = c.platformVariants[code];
    const tags = (Array.isArray(dto?.tags) ? dto.tags : []).map((t: any) => String(t).trim()).filter(Boolean);
    const variant = {
      title,
      body,
      tags,
      aiRaw: prev?.aiRaw ?? (prev ? { title: prev.title, body: prev.body, tags: prev.tags || [] } : { title, body, tags }),
      humanEdited: true,
      model: prev?.model,
      generatedAt: prev?.generatedAt,
      updatedAt: now(),
      compliance: { action: 'pass', level: 'low', words: [] },
    };
    c.platformVariants[code] = variant;
    c.updatedAt = now();
    return { platform: code, variant, variants: { ...c.platformVariants } };
  },
  removeVariant: async (id: number, platform: string) => {
    const c: any = contents.find((x) => x.id === Number(id));
    if (!c) throw new Error('内容不存在');
    const code = String(platform || '');
    if (!c.platformVariants?.[code]) throw new Error('该平台尚无版本');
    delete c.platformVariants[code];
    c.updatedAt = now();
    return { contentId: c.id, platform: code, variants: { ...c.platformVariants } };
  },
  /* ---------- 内容版本历史（演示） ---------- */
  listContentVersions: async (id: number, params?: any) => {
    const c: any = contents.find((x) => x.id === Number(id));
    if (!c) throw new Error('内容不存在');
    seedContentVersions(c);
    let items = [...(contentVersionStore[Number(id)] || [])];
    if (params?.type) items = items.filter((v: any) => v.snapshotType === params.type);
    const page = Number(params?.page || 1);
    const pageSize = Number(params?.pageSize || 10);
    const start = (page - 1) * pageSize;
    const list = items.slice(start, start + pageSize).map((v: any) => ({
      id: v.id,
      snapshotType: v.snapshotType,
      title: v.title,
      body: v.body,
      tags: v.tags || [],
      assetIds: v.assetIds || [],
      mediaType: v.mediaType || 'text',
      platformVariants: v.platformVariants || null,
      note: v.note || null,
      createdBy: v.createdBy || null,
      createdAt: v.createdAt,
    }));
    return { list, total: items.length, page, pageSize };
  },
  getContentVersion: async (id: number, vid: number) => {
    const c: any = contents.find((x) => x.id === Number(id));
    if (!c) throw new Error('内容不存在');
    seedContentVersions(c);
    const v = (contentVersionStore[Number(id)] || []).find((x: any) => x.id === Number(vid));
    if (!v) throw new Error('版本不存在');
    return { ...v, tags: v.tags || [], assetIds: v.assetIds || [], platformVariants: v.platformVariants || null };
  },
  restoreContentVersion: async (id: number, vid: number) => {
    const c: any = contents.find((x) => x.id === Number(id));
    if (!c) throw new Error('内容不存在');
    seedContentVersions(c);
    const v = (contentVersionStore[Number(id)] || []).find((x: any) => x.id === Number(vid));
    if (!v) throw new Error('版本不存在');
    if (c.reviewStatus === 'approved') throw new Error('已通过审核的内容不可回退版本');
    c.title = v.title;
    c.body = v.body;
    if (v.tags !== undefined) c.tags = v.tags;
    if (v.assetIds !== undefined) c.assetIds = v.assetIds;
    if (v.mediaType) c.mediaType = v.mediaType;
    if (v.platformVariants !== undefined) c.platformVariants = v.platformVariants;
    c.updatedAt = now();
    contentVersionStore[Number(id)].unshift(makeContentVersion(c, 'restore', `恢复自版本 #${vid}`));
    return { id: c.id, title: c.title, body: c.body, reviewStatus: c.reviewStatus, updatedAt: c.updatedAt };
  },
  deleteContentVersion: async (id: number, vid: number) => {
    const c: any = contents.find((x) => x.id === Number(id));
    if (!c) throw new Error('内容不存在');
    seedContentVersions(c);
    contentVersionStore[Number(id)] = (contentVersionStore[Number(id)] || []).filter((x: any) => x.id !== Number(vid));
    return { id: Number(vid) };
  },
  updateTask: async (id: number, dto: any) => {
    const row = publishTasks.find((t) => t.id === id);
    Object.assign(row, dto, { updatedAt: now() });
    return row;
  },
  retryTask: async (id: number) => {
    const row = publishTasks.find((t) => t.id === id);
    row.status = 'queued';
    row.errorCode = null;
    row.errorMessage = null;
    setTimeout(() => {
      row.status = 'completed';
      row.platformPostId = `${row.platform}_${Date.now()}`;
      row.executedAt = new Date();
    }, 1200);
    return row;
  },
  batchRetry: async (ids: number[]) => {
    const out: any[] = [];
    for (const id of ids) {
      try {
        await mock.retryTask(id);
        out.push({ id, ok: true });
      } catch (e: any) {
        out.push({ id, ok: false, message: e?.message });
      }
    }
    return out;
  },
  cancelTask: async (id: number) => {
    const row = publishTasks.find((t) => t.id === id);
    row.status = 'cancelled';
    row.queueJobId = null;
    return row;
  },

  /* ---- 矩阵账号 ---- */
  listAccounts: async (q: any) => {
    let list = accounts;
    if (q?.platform) list = list.filter((a) => a.platform === q.platform);
    if (q?.status) list = list.filter((a) => a.status === q.status);
    const res = paged(list, q);
    return { ...res, list: res.list.map((a) => ({ ...a })) };
  },
  detailAccount: async (id: number) => accounts.find((a) => a.id === id),
  createAccount: async (dto: any) => {
    const row: any = {
      id: nextId(),
      teamId: dto.teamId ?? 1,
      healthScore: 100,
      publishSuccess: 0,
      publishFailed: 0,
      successRate: null,
      rateLimitCount: 0,
      lastError: null,
      lastPublishAt: null,
      status: dto.status || 'active',
      authType: dto.authType || 'api',
      hasCredential: !!dto.credential,
      loginExpiresAt: dto.loginExpiresAt ? new Date(dto.loginExpiresAt) : null,
      loginDaysLeft: dto.loginExpiresAt ? daysBetween(dto.loginExpiresAt) : null,
      createdAt: now(),
      updatedAt: now(),
      ...dto,
      credential: undefined,
    };
    accounts.unshift(row);
    return row;
  },
  updateAccount: async (id: number, dto: any) => {
    const row = accounts.find((a) => a.id === id);
    Object.assign(row, dto, {
      credential: undefined,
      hasCredential: dto.credential ? true : row.hasCredential,
      loginExpiresAt: dto.loginExpiresAt ? new Date(dto.loginExpiresAt) : row.loginExpiresAt,
      loginDaysLeft: dto.loginExpiresAt ? daysBetween(dto.loginExpiresAt) : row.loginDaysLeft,
      updatedAt: now(),
    });
    return row;
  },
  removeAccount: async (id: number) => ({ id }),
  batchRemoveAccounts: async (ids: number[]) => {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await mock.removeAccount(id);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '删除失败' });
      }
    }
    return { succeeded, failed };
  },
  checkAccount: async (id: number) => {
    const row = accounts.find((a) => a.id === id);
    const reasons: string[] = [];
    if (!row.hasCredential) reasons.push('未配置凭证');
    if (row.loginDaysLeft !== null && row.loginDaysLeft < 3) reasons.push('登录态即将过期');
    if (row.rateLimitCount > 0) reasons.push(`近期触发限流 ${row.rateLimitCount} 次`);
    if (!reasons.length) reasons.push('未见异常');
    return { ok: reasons[0] === '未见异常', healthScore: row.healthScore, reasons };
  },
  rotateAccount: async (id: number, dto: any) => {
    const row = accounts.find((a) => a.id === id);
    row.hasCredential = !!dto.credential || row.hasCredential;
    row.publishFailed = 0;
    row.rateLimitCount = 0;
    row.lastError = null;
    if (row.status === 'expired') row.status = 'active';
    if (dto.loginExpiresAt) {
      row.loginExpiresAt = new Date(dto.loginExpiresAt);
      row.loginDaysLeft = daysBetween(dto.loginExpiresAt);
    }
    row.healthScore = row.hasCredential ? 100 : 80;
    row.updatedAt = now();
    return row;
  },
  healthOverview: async () => {
    const byPlatform: Record<string, number> = {};
    for (const a of accounts) byPlatform[a.platform] = (byPlatform[a.platform] || 0) + 1;
    const withDays = accounts.filter((a) => a.loginDaysLeft !== null);
    return {
      total: accounts.length,
      active: accounts.filter((a) => a.status === 'active').length,
      byPlatform,
      expiringSoon: withDays.filter((a) => a.loginDaysLeft >= 0 && a.loginDaysLeft <= 7).length,
      expired: withDays.filter((a) => a.loginDaysLeft < 0).length,
      abnormal: accounts.filter((a) => a.healthScore < 60 || a.status !== 'active').length,
      avgScore: Math.round(accounts.reduce((n, a) => n + a.healthScore, 0) / accounts.length),
      worst: [...accounts].sort((a, b) => a.healthScore - b.healthScore).slice(0, 5),
    };
  },

  /* ---- 开放平台应用配置（演示） ---- */
  listPlatformApps: async () =>
    builtinPlatformCaps.map((c) => {
      const app = platformApps[c.platform] || {};
      const appId = String(app.appId || '');
      return {
        platform: c.platform,
        appId: appId ? `${appId.slice(0, 4)}****${appId.slice(-4)}` : '',
        hasSecret: !!app.appSecret,
        configured: !!app.configured,
        redirectUri: app.redirectUri || '',
        authorizeUrl: app.authorizeUrl || '',
        tokenUrl: app.tokenUrl || '',
        refreshUrl: app.refreshUrl || '',
        publishUrl: app.publishUrl || '',
        userInfoUrl: app.userInfoUrl || '',
        statsUrl: app.statsUrl || '',
        scope: app.scope || '',
        apiMode: 'oauth',
        updatedAt: app.updatedAt || null,
      };
    }),
  savePlatformApp: async (platform: string, dto: any) => {
    const app = { ...(platformApps[platform] || {}) };
    if (dto.appId) app.appId = dto.appId;
    if (dto.appSecret) app.appSecret = dto.appSecret;
    for (const key of ['redirectUri', 'authorizeUrl', 'tokenUrl', 'refreshUrl', 'publishUrl', 'userInfoUrl', 'statsUrl', 'scope']) {
      if (dto[key] !== undefined) app[key] = dto[key];
    }
    app.configured = !!app.appId && !!app.appSecret;
    app.updatedAt = new Date();
    platformApps[platform] = app;
    const masked = String(app.appId || '');
    return {
      platform,
      appId: masked ? `${masked.slice(0, 4)}****${masked.slice(-4)}` : '',
      hasSecret: !!app.appSecret,
      configured: app.configured,
    };
  },

  /* ---- OAuth 授权（演示：不走真实平台） ---- */
  oauthStartAccount: async (id: number) => {
    const account = accounts.find((a) => a.id === Number(id));
    if (!account) throw new Error('账号不存在');
    const app = platformApps[account.platform];
    if (!app?.configured) {
      throw new Error(`平台「${account.platform}」尚未配置开放平台应用，请先到「系统设置 → 平台配置」填写 appId / appSecret`);
    }
    return {
      platform: account.platform,
      authorizationUrl: `${app.authorizeUrl}?client_id=${app.appId}&response_type=code&state=demo-${account.id}`,
      state: `demo-${account.id}`,
      redirectUri: app.redirectUri,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    };
  },
  oauthExchangeAccount: async (id: number, code: string) => {
    if (!String(code || '').trim()) throw new Error('请填写平台返回的授权 code');
    const account = accounts.find((a) => a.id === Number(id));
    if (!account) throw new Error('账号不存在');
    account.hasCredential = true;
    account.authType = 'oauth';
    account.status = 'active';
    account.healthScore = Math.max(account.healthScore, 85);
    account.loginDaysLeft = 30;
    account.loginExpiresAt = new Date(Date.now() + 30 * 86_400_000);
    return { ok: true, platform: account.platform, account };
  },

  /* ---- 数据回填（演示：由已完成任务推导） ---- */
  metricSummary: async (q: any = {}) => {
    ensureMetrics();
    const days = Number(q.days || 30);
    const since = Date.now() - days * 86_400_000;
    const rows = publishMetrics.filter(
      (m) => (!q.teamId || m.teamId === Number(q.teamId)) && Number(new Date(m.fetchedAt)) >= since,
    );
    const totals = rows.reduce(
      (acc, r) => {
        acc.views += r.views;
        acc.likes += r.likes;
        acc.comments += r.comments;
        acc.shares += r.shares;
        acc.collects += r.collects;
        return acc;
      },
      { views: 0, likes: 0, comments: 0, shares: 0, collects: 0 },
    );
    const interactions = totals.likes + totals.comments + totals.shares + totals.collects;
    const byPlatformMap = new Map<string, any>();
    for (const r of rows) {
      const item = byPlatformMap.get(r.platform) || {
        platform: r.platform, items: 0, views: 0, likes: 0, comments: 0, shares: 0, collects: 0,
      };
      item.items += 1;
      item.views += r.views;
      item.likes += r.likes;
      item.comments += r.comments;
      item.shares += r.shares;
      item.collects += r.collects;
      byPlatformMap.set(r.platform, item);
    }
    return {
      days,
      items: rows.length,
      totals: { ...totals, interactions },
      engagementRate: totals.views ? Number(((interactions / totals.views) * 100).toFixed(2)) : 0,
      byPlatform: [...byPlatformMap.values()].sort((a, b) => b.views - a.views),
      latestFetchedAt: rows.length ? new Date(Math.max(...rows.map((r) => Number(new Date(r.fetchedAt))))) : null,
    };
  },
  syncMetrics: async (dto: any = {}) => {
    ensureMetrics();
    const ids: number[] = Array.isArray(dto.taskIds) && dto.taskIds.length ? dto.taskIds.map(Number) : [];
    const targets = publishTasks.filter(
      (t) => t.status === 'completed' && t.platformPostId && (!ids.length || ids.includes(t.id)),
    );
    let success = 0;
    for (const t of targets) {
      const row = publishMetrics.find((m) => m.taskId === t.id);
      if (row) {
        // 演示：每次同步给一点增量，模拟数据增长
        row.views += Math.round(row.views * 0.03) + 3;
        row.likes += 2;
        row.comments += 1;
        row.fetchedAt = new Date();
        row.updatedAt = new Date();
      } else {
        publishMetrics.push(buildMetricRow(t));
      }
      success += 1;
    }
    return { total: targets.length, success, failed: 0, failures: [], syncedAt: new Date() };
  },
  listMetrics: async (q: any = {}) => {
    ensureMetrics();
    let rows = [...publishMetrics].sort((a, b) => Number(new Date(b.updatedAt)) - Number(new Date(a.updatedAt)));
    if (q.platform) rows = rows.filter((m) => m.platform === q.platform);
    if (q.accountId) rows = rows.filter((m) => m.accountId === Number(q.accountId));
    if (q.status === 'stale') rows = rows.filter((m) => m.stale);
    if (q.status === 'synced') rows = rows.filter((m) => !m.stale);
    // paged 内部还会按 status 过滤一次，这里去掉避免把指标列表清空
    return paged(rows, { ...q, status: undefined });
  },
  metricByTask: async (taskId: number) => {
    ensureMetrics();
    const row = publishMetrics.find((m) => m.taskId === Number(taskId));
    if (!row) throw new Error('该任务还没有回填数据');
    return row;
  },

  /* ---- AI 用量与成本（演示：按最近 30 天生成稳定样例） ---- */
  aiUsageSummary: async (q: any = {}) => {
    const days = Number(q.days || 30);
    const since = Date.now() - days * 86_400_000;
    const rows = aiUsageLogs.filter(
      (r) =>
        (!q.teamId || r.teamId === Number(q.teamId)) &&
        (!q.scene || r.scene === q.scene) &&
        Number(new Date(r.createdAt)) >= since,
    );
    const pick = (list: any[], key: string) => {
      const map = new Map<string, any>();
      for (const r of list) {
        const k = String(r[key]);
        const item = map.get(k) || { [key]: r[key], calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, cost: 0, date: r.date };
        item.calls += 1;
        item.promptTokens += r.promptTokens;
        item.completionTokens += r.completionTokens;
        item.totalTokens += r.totalTokens;
        item.cost = Number((item.cost + r.cost).toFixed(6));
        map.set(k, item);
      }
      return [...map.values()];
    };
    const totals = rows.reduce(
      (acc, r) => {
        acc.calls += 1;
        acc.promptTokens += r.promptTokens;
        acc.completionTokens += r.completionTokens;
        acc.totalTokens += r.totalTokens;
        acc.cost = Number((acc.cost + r.cost).toFixed(6));
        acc.latency += r.latencyMs;
        return acc;
      },
      { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, cost: 0, latency: 0 },
    );
    const byDay = pick(rows.map((r) => ({ ...r, date: String(r.createdAt).slice(0, 10) })), 'date')
      .map((d) => ({ date: d.date, calls: d.calls, totalTokens: d.totalTokens, cost: d.cost }))
      .sort((a, b) => a.date.localeCompare(b.date));
    return {
      days,
      since: new Date(since),
      totals: { ...totals, avgLatency: rows.length ? Math.round(totals.latency / rows.length) : 0 },
      byDay,
      byModel: pick(rows, 'modelKey').sort((a, b) => b.totalTokens - a.totalTokens),
      byScene: pick(rows, 'scene').sort((a, b) => b.totalTokens - a.totalTokens),
      quota: { dailyTokens: 0, usedToday: 0, exceeded: false },
    };
  },
  aiUsageList: async (q: any = {}) => {
    const days = Number(q.days || 30);
    const since = Date.now() - days * 86_400_000;
    let rows = aiUsageLogs
      .filter((r) => Number(new Date(r.createdAt)) >= since)
      .sort((a, b) => Number(new Date(b.createdAt)) - Number(new Date(a.createdAt)));
    if (q.modelKey) rows = rows.filter((r) => r.modelKey === q.modelKey);
    if (q.scene) rows = rows.filter((r) => r.scene === q.scene);
    if (q.teamId) rows = rows.filter((r) => r.teamId === Number(q.teamId));
    return paged(rows, { ...q, keyword: undefined, status: undefined });
  },
  aiQuota: async (teamId?: number) => {
    const team = Number(teamId) || 1;
    const perMonthly = (aiQuotaStore.perTeamMonthly || {}) as Record<string, number>;
    return {
      dailyTokens: Number(aiQuotaStore.dailyTokens || 0),
      monthlyCost: perMonthly[String(team)] != null ? Number(perMonthly[String(team)]) : Number(aiQuotaStore.monthlyCost || 0),
      hardStop: !!aiQuotaStore.hardStop,
    };
  },
  saveAiQuota: async (dto: any) => {
    Object.assign(aiQuotaStore, dto || {});
    return { ...aiQuotaStore };
  },
  aiUsageBudget: async (teamId?: number) => {
    const month = new Date();
    month.setDate(1);
    month.setHours(0, 0, 0, 0);
    const used = aiUsageLogs
      .filter((r) => Number(new Date(r.createdAt)) >= month.getTime())
      .reduce((a, r) => a + Number(r.cost || 0), 0);
    const cfg = await mock.aiQuota(teamId);
    const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
    return {
      month: monthKey,
      dailyTokens: cfg.dailyTokens,
      monthlyCost: cfg.monthlyCost,
      hardStop: cfg.hardStop,
      used: Number(used.toFixed(4)),
      remaining: Math.max(0, Number((cfg.monthlyCost - used).toFixed(4))),
      exceeded: cfg.monthlyCost > 0 && used >= cfg.monthlyCost,
    };
  },

  /* ---- 品牌知识库 ---- */
  listKnowledge: async (q: any = {}) => {
    let rows = knowledgeEntries.filter((k) => !q.teamId || k.teamId === null || k.teamId === Number(q.teamId));
    if (q.type) rows = rows.filter((k) => k.type === q.type);
    if (q.keyword) rows = rows.filter((k) => `${k.title}${k.content}${k.tags || ''}`.includes(q.keyword));
    rows = [...rows].sort((a, b) => (b.priority || 0) - (a.priority || 0) || b.id - a.id);
    return paged(rows, { ...q, keyword: undefined });
  },
  createKnowledge: async (dto: any) => {
    const row = {
      id: nextId(), teamId: dto.teamId ?? null, type: dto.type || 'other', title: dto.title, content: dto.content,
      tags: dto.tags || '', priority: dto.priority ?? 0, enabled: dto.enabled ?? true,
      createdBy: '当前用户', createdAt: now(), updatedAt: now(),
    };
    knowledgeEntries.unshift(row);
    return { ...row };
  },
  updateKnowledge: async (id: number, dto: any) => {
    const row = knowledgeEntries.find((k) => k.id === id);
    if (!row) throw new Error('知识条目不存在');
    Object.assign(row, dto, { updatedAt: now() });
    return { ...row };
  },
  removeKnowledge: async (id: number) => {
    const i = knowledgeEntries.findIndex((k) => k.id === id);
    if (i >= 0) knowledgeEntries.splice(i, 1);
    return { id };
  },
  matchKnowledge: async (dto: any) => {
    const hay = String(dto?.text || '').toLowerCase();
    const rows = knowledgeEntries.filter((k) => k.enabled);
    const scored = rows
      .map((k) => {
        let score = Number(k.priority || 0);
        const tags = String(k.tags || '').split(/[,，、;；\s]+/).map((t) => t.trim().toLowerCase()).filter((t) => t.length >= 2);
        for (const t of tags) if (hay.includes(t)) score += 4;
        for (const p of String(k.title).split(/[\s,，、;；|/]+/).filter((t) => t.length >= 2)) {
          if (hay.includes(p.toLowerCase())) score += 5;
        }
        return { k, score };
      })
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, Number(dto?.limit || 3));
    return scored.map((s) => ({ ...s.k, score: s.score }));
  },

  listAudit: async (q: any) => {
    const res = paged(auditLogs, q);
    return { ...res, list: res.list.map((r: any) => ({ ...r, detail: r.detail || null })) };
  },
  auditExport: async (format: 'csv' | 'json' = 'csv', params: any = {}) => {
    const kw = (params.keyword || '').toLowerCase();
    const filtered = auditLogs.filter((l: any) => {
      if (!kw) return true;
      return `${l.action} ${l.userName || ''} ${l.targetType || ''}`.toLowerCase().includes(kw);
    });
    const views = filtered.map((r: any) => ({ ...r, detail: r.detail || null }));
    if (format === 'json') return JSON.stringify({ total: views.length, items: views }, null, 2);
    const headers = ['id', 'action', 'userName', 'targetType', 'targetId', 'ip', 'createdAt', 'detail'];
    const esc = (v: any) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.join(',')];
    for (const r of views) lines.push(headers.map((h) => esc((r as any)[h])).join(','));
    lines.push('');
    return lines.join('\n');
  },
};

/** 演示态当前角色（登录 / 切换角色时更新） */
export function setCurrentRole(code: string): void {
  currentRole = code;
}

export type MockApi = typeof mock;
