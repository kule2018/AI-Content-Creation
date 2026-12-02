<template>
  <div class="cp">
    <DsAlert
      type="warning"
      description="合规强制内置，不提供绕过开关：敏感词命中触发拦截 / 转人工；发布前与评论回复前双重校验；账号风控阈值可在线调整但只能收紧不能关闭。"
    />

    <div class="cp__tabs">
      <button v-for="t in tabs" :key="t.key" class="cp__tab" :class="{ 'is-active': active === t.key }" @click="active = t.key">
        {{ t.label }}
      </button>
    </div>

    <!-- 敏感词库 -->
    <div v-if="active === 'words'">
      <BaseTable
        ref="wordRef"
        :columns="wordColumns"
        :fetch="fetchWords"
        add-btn
        add-text="新增敏感词"
        searchable
        :action-width="120"
        @add="openWord"
      >
        <template #col-level="{ row }">
          <DsTag :color="row.level === 'high' ? 'danger' : row.level === 'medium' ? 'warning' : 'neutral'" size="sm">
            {{ row.level === 'high' ? '高' : row.level === 'medium' ? '中' : '低' }}
          </DsTag>
        </template>
        <template #col-action="{ row }">
          <DsTag :color="row.action === 'block' ? 'danger' : row.action === 'mask' ? 'warning' : 'neutral'" size="sm">
            {{ row.action === 'block' ? '禁止' : row.action === 'mask' ? '打码' : '转人工' }}
          </DsTag>
        </template>
        <template #col-enabled="{ row }">
          <DsTag :color="row.enabled ? 'success' : 'neutral'" size="sm">{{ row.enabled ? '启用' : '停用' }}</DsTag>
        </template>
        <template #toolbar>
          <DsButton variant="default" size="md" @click="bulkDrawer = true">批量导入</DsButton>
          <DsButton variant="default" size="md" @click="onExportWords">导出 CSV</DsButton>
        </template>
        <template #action="{ row }">
          <div class="ops">
            <DsButton variant="text" size="sm" @click="openWord(row)">编辑</DsButton>
            <DsButton variant="text" size="sm" @click="onRemoveWord(row)">删除</DsButton>
          </div>
        </template>
      </BaseTable>
    </div>

    <!-- 合规检测 -->
    <div v-else-if="active === 'scan'">
      <Panel title="发布前合规预检">
        <template #extra>
          <div class="scan__ops">
            <DsButton variant="text" size="sm" @click="resetScan">清空</DsButton>
            <DsButton variant="primary" size="sm" :loading="scanning" @click="onScan">开始检测</DsButton>
          </div>
        </template>

        <DsAlert
          type="info"
          description="与发布链路共用同一份词库：命中高等级直接建议禁止发布，中等级转人工，低等级仅提示。检测只读，不会改写素材与内容。"
        />

        <div class="scan__bar">
          <DsSegmented v-model="scanMode" :options="scanModeOptions" size="sm" />
          <DsCheckbox v-model="scanMask">同时生成打码文本</DsCheckbox>
          <span class="scan__count">{{ scanText.length }} 字</span>
        </div>

        <DsInput
          v-model="scanText"
          type="textarea"
          :rows="7"
          :placeholder="scanMode === 'batch' ? '每行一条待检测文本（如标题 / 正文），最多 200 行' : '粘贴待发布的标题或正文'"
        />

        <!-- 单条结果 -->
        <div v-if="singleResult" class="scan__result">
          <div class="scan__head">
            <DsTag :color="levelColor(singleResult.level)" size="sm" variant="soft">
              {{ levelLabel(singleResult.level) }}
            </DsTag>
            <b>风险分 {{ singleResult.score }}</b>
            <DsTag :color="actionColor(singleResult.action)" size="sm" variant="soft">
              {{ actionLabel(singleResult.action) }}
            </DsTag>
            <span class="scan__summary">{{ singleResult.summary }}</span>
          </div>
          <DsProgress :value="singleResult.score" :status="progressStatus(singleResult.level)" show-text />

          <div v-if="singleResult.hits.length" class="scan__hits">
            <div v-for="h in singleResult.hits" :key="h.word" class="scan__hit">
              <b class="scan__word">{{ h.word }}</b>
              <DsTag :color="levelColor(h.level)" size="sm">{{ levelLabel(h.level) }}</DsTag>
              <span class="scan__meta">{{ categoryLabel(h.category) }}</span>
              <span class="scan__meta">出现 {{ h.count }} 次</span>
              <span class="scan__meta scan__pos">位置 {{ h.positions.slice(0, 8).join('、') }}{{ h.positions.length > 8 ? ' …' : '' }}</span>
            </div>
          </div>

          <div v-if="singleResult.maskedText" class="scan__masked">
            <div class="scan__masked-head">
              <span>打码后文本</span>
              <DsButton variant="text" size="sm" @click="onCopyMasked">复制</DsButton>
            </div>
            <pre class="scan__pre">{{ singleResult.maskedText }}</pre>
          </div>
        </div>

        <!-- 批量结果 -->
        <div v-if="batchResults.length" class="scan__batch">
          <div class="scan__batch-head">
            <b>批量结果</b>
            <span>
              共 {{ batchSummary.total }} 条 · 禁止 {{ batchSummary.blocked }} · 待复核 {{ batchSummary.review }} · 通过
              {{ batchSummary.passed }}
            </span>
          </div>
          <div v-for="(r, i) in batchResults" :key="i" class="scan__batch-row">
            <span class="scan__batch-idx">#{{ i + 1 }}</span>
            <DsTag :color="levelColor(r.level)" size="sm">{{ levelLabel(r.level) }}</DsTag>
            <span class="scan__batch-text">{{ r.text }}</span>
            <span class="scan__batch-hits">{{ r.hits.map((h: any) => h.word).join('、') || '无命中' }}</span>
          </div>
        </div>
      </Panel>
    </div>

    <!-- 风控阈值 -->
    <div v-else-if="active === 'rules'">
      <BaseTable ref="ruleRef" :columns="ruleColumns" :fetch="fetchRules" :action-width="80">
        <template #col-threshold="{ row }">
          <span class="mono">{{ row.threshold }}{{ unitLabel(row.unit) }}</span>
        </template>
        <template #action="{ row }">
          <DsButton variant="text" size="sm" @click="openRule(row)">调整</DsButton>
        </template>
      </BaseTable>
      <p class="cp__hint">阈值用于触发告警与降速，只能收紧不能关闭；调整后立即生效。</p>
    </div>

    <!-- AI 生成内容标识 -->
    <div v-else-if="active === 'ailabel'">
      <Panel title="AI 生成内容标识">
        <template #extra>
          <DsButton variant="primary" size="sm" :loading="saving" @click="onSaveAiLabel">保存</DsButton>
        </template>
        <div class="ailabel">
          <DsSwitch v-model="aiLabel.enabled" />
          <span class="ailabel__title">强制开启 AI 生成内容标识（对齐平台与监管要求）</span>
        </div>
        <p class="cp__hint">
          开启后，所有由 AI 生成初稿的内容在审核通过 / 发布时携带标识文案；标识状态随内容一并下发到各平台。
          当标识开启且内容未通过人工审核（修改率不达标）时，禁止进入发布队列。
        </p>
        <div class="ailabel__form">
          <label class="ailabel__label">标识文案</label>
          <BaseInput v-model="aiLabel.text" placeholder="如：AI 辅助生成" :disabled="!aiLabel.enabled" />
          <p class="cp__hint">展示在内容卡片与发布详情上的标识文字（如「AI 辅助生成」「本内容由 AI 创作」）。</p>
        </div>
      </Panel>
    </div>

    <!-- 平台规则更新 -->
    <div v-else>
      <Panel title="平台规则更新订阅">
        <template #extra>
          <DsButton variant="primary" size="sm" :loading="refreshing" @click="onRefresh">订阅刷新</DsButton>
        </template>
        <DsAlert
          v-if="updateStatus"
          :type="updateStatus.configured ? 'info' : 'warning'"
          :title="updateStatus.configured ? '公告源已配置' : '未配置平台公告源'"
          :description="statusText()"
        />
        <div class="updates">
          <div v-for="u in updates" :key="u.id" class="update">
            <div class="update__head">
              <DsTag :color="platformColor(u.platform)" size="sm">{{ platformLabel(u.platform) }}</DsTag>
              <b>{{ u.title }}</b>
              <span class="update__date">{{ fmt(u.publishedAt) }}</span>
            </div>
            <div class="update__summary">{{ u.summary }}</div>
            <a v-if="u.url" :href="u.url" target="_blank" rel="noopener" class="update__link">查看官方规则 →</a>
          </div>
          <EmptyState v-if="!updates.length" text="暂无更新，点击「订阅刷新」拉取" size="sm" />
        </div>
      </Panel>
    </div>

    <!-- 敏感词抽屉 -->
    <BaseDrawer v-model:visible="wordDrawer" :title="wordEditing ? '编辑敏感词' : '新增敏感词'" size="520px">
      <BaseForm ref="wordFormRef" v-model="wordForm" :fields="wordFields" label-position="top" />
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="wordDrawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSaveWord">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 敏感词批量导入抽屉 -->
    <BaseDrawer v-model:visible="bulkDrawer" title="批量导入敏感词" size="560px">
      <div class="bulk">
        <DsAlert
          type="info"
          description="每行一个词；也可写成「词,类别,等级,处置」。逗号支持中英文，未声明的字段默认：类别 other / 等级 medium / 处置 review。"
        />
        <DsInput
          v-model="bulkText"
          type="textarea"
          :rows="12"
          placeholder="退款,abuse,high,block&#10;虚假宣传,ad,medium,review&#10;刷单"
        />
        <div class="bulk__row">
          <span class="bulk__label">默认等级</span>
          <DsSelect v-model="bulkForm.level" :options="bulkLevelOptions" />
          <span class="bulk__label">默认处置</span>
          <DsSelect v-model="bulkForm.action" :options="bulkActionOptions" />
        </div>
        <p class="cp__hint">已存在的词会自动跳过，格式不正确的行会被忽略并在结果中提示。</p>
      </div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="bulkDrawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="bulkImporting" @click="onBulkImport">开始导入</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 阈值抽屉 -->
    <BaseDrawer v-model:visible="ruleDrawer" title="调整风控阈值" size="520px">
      <BaseForm ref="ruleFormRef" v-model="ruleForm" :fields="ruleFields" label-position="top" />
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="ruleDrawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSaveRule">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { confirm, copyText, useToast, type TableColumn } from '@ds';
import { complianceApi } from '@/api/compliance';
import { platformColor, platformLabel } from '@/constants/platform';

/** 合规中心：敏感词库 / 发布前检测 / 风控阈值 / 平台规则更新订阅 / AI 标识。 */

const toast = useToast();
const tabs = [
  { key: 'words', label: '敏感词库' },
  { key: 'scan', label: '合规检测' },
  { key: 'rules', label: '风控阈值' },
  { key: 'updates', label: '平台规则更新' },
  { key: 'ailabel', label: 'AI 标识' },
];
const active = ref('words');

const wordRef = ref<any>(null);
const ruleRef = ref<any>(null);

const wordColumns: TableColumn[] = [
  { prop: 'category', label: '类别', minWidth: 100 },
  { prop: 'word', label: '词', minWidth: 160 },
  { prop: 'level', label: '风险', width: 80, align: 'center' },
  { prop: 'action', label: '处置', width: 100, align: 'center' },
  { prop: 'enabled', label: '状态', width: 80, align: 'center' },
];
const ruleColumns: TableColumn[] = [
  { prop: 'name', label: '规则', minWidth: 180 },
  { prop: 'key', label: '标识', minWidth: 160 },
  { prop: 'threshold', label: '阈值', width: 120, align: 'center' },
  { prop: 'description', label: '说明', minWidth: 260 },
];

/** 缓存当前词库，供导出使用 */
const wordRows = ref<any[]>([]);

async function fetchWords(q: any): Promise<{ list: any[]; total: number }> {
  const rows: any[] = await complianceApi.listWords();
  wordRows.value = rows;
  const kw = (q?.keyword || '').trim();
  const list = kw ? rows.filter((r) => `${r.word}${r.category}`.includes(kw)) : rows;
  return { list, total: list.length };
}
async function fetchRules(): Promise<{ list: any[]; total: number }> {
  const rows: any[] = await complianceApi.listRules();
  return { list: rows, total: rows.length };
}

/* ---------- 敏感词 ---------- */
const wordDrawer = ref(false);
const wordEditing = ref<any>(null);
const saving = ref(false);
const wordFormRef = ref<any>(null);
const wordForm = reactive<Record<string, any>>({ category: 'ad', word: '', level: 'medium', action: 'review', enabled: true });
const wordFields = [
  { prop: 'word', label: '敏感词', type: 'input', required: true, span: 24 },
  {
    prop: 'category', label: '类别', type: 'select', span: 12,
    options: [
      { label: '垃圾', value: 'spam' }, { label: '辱骂', value: 'abuse' },
      { label: '广告导流', value: 'ad' }, { label: '竞品', value: 'competitor' },
      { label: '涉政', value: 'political' }, { label: '其他', value: 'other' },
    ],
  },
  {
    prop: 'level', label: '风险等级', type: 'select', span: 12,
    options: [{ label: '高（直接熔断）', value: 'high' }, { label: '中', value: 'medium' }, { label: '低', value: 'low' }],
  },
  {
    prop: 'action', label: '处置方式', type: 'select', span: 12,
    options: [{ label: '禁止', value: 'block' }, { label: '打码', value: 'mask' }, { label: '转人工', value: 'review' }],
  },
  { prop: 'enabled', label: '启用', type: 'switch', span: 12 },
];

function openWord(row?: any): void {
  wordEditing.value = row || null;
  Object.assign(wordForm, row || { category: 'ad', word: '', level: 'medium', action: 'review', enabled: true });
  wordDrawer.value = true;
}
async function onSaveWord(): Promise<void> {
  if (!wordForm.word) {
    toast.error('请输入敏感词');
    return;
  }
  saving.value = true;
  try {
    if (wordEditing.value) await complianceApi.updateWord(wordEditing.value.id, { ...wordForm });
    else await complianceApi.createWord({ ...wordForm });
    toast.success('已保存');
    wordDrawer.value = false;
    wordRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}
async function onRemoveWord(row: any): Promise<void> {
  if (!(await confirm(`确认删除敏感词「${row.word || `#${row.id}`}」？`, '删除敏感词'))) return;
  try {
    await complianceApi.removeWord(row.id);
    toast.success('已删除');
    wordRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}

/* ---------- 合规检测 ---------- */
const scanMode = ref<'single' | 'batch'>('single');
const scanModeOptions = [
  { label: '单条检测', value: 'single' },
  { label: '按行批量', value: 'batch' },
];
const scanText = ref('');
const scanMask = ref(true);
const scanning = ref(false);
const singleResult = ref<any>(null);
const batchResults = ref<any[]>([]);
const batchSummary = ref({ total: 0, blocked: 0, review: 0, passed: 0 });

const LEVEL_LABELS: Record<string, string> = { high: '高风险', medium: '中风险', low: '低风险' };
const LEVEL_COLORS: Record<string, string> = { high: 'danger', medium: 'warning', low: 'neutral' };
const ACTION_LABELS: Record<string, string> = {
  block: '禁止发布',
  mask: '打码后发布',
  review: '转人工复核',
  pass: '可正常发布',
};
const ACTION_COLORS: Record<string, string> = { block: 'danger', mask: 'warning', review: 'warning', pass: 'success' };
const CATEGORY_LABELS: Record<string, string> = {
  spam: '垃圾',
  abuse: '辱骂',
  ad: '广告导流',
  competitor: '竞品',
  political: '涉政',
  other: '其他',
};

function levelLabel(v: string): string {
  return LEVEL_LABELS[v] || v;
}
function levelColor(v: string): string {
  return LEVEL_COLORS[v] || 'neutral';
}
function actionLabel(v: string): string {
  return ACTION_LABELS[v] || v;
}
function actionColor(v: string): string {
  return ACTION_COLORS[v] || 'neutral';
}
function categoryLabel(v: string): string {
  return CATEGORY_LABELS[v] || v;
}
function progressStatus(v: string): 'danger' | 'warning' | 'success' {
  return v === 'high' ? 'danger' : v === 'medium' ? 'warning' : 'success';
}

async function onScan(): Promise<void> {
  const raw = scanText.value.trim();
  if (!raw) {
    toast.error('请先粘贴待检测文本');
    return;
  }
  scanning.value = true;
  try {
    if (scanMode.value === 'batch') {
      const texts = raw
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 200);
      const res: any = await complianceApi.scan({ texts, mask: scanMask.value });
      batchResults.value = res?.results || [];
      batchSummary.value = res?.summary || { total: 0, blocked: 0, review: 0, passed: 0 };
      singleResult.value = null;
      toast.success(`已检测 ${batchResults.value.length} 条文本`);
    } else {
      const res: any = await complianceApi.scan({ text: scanText.value, mask: scanMask.value });
      singleResult.value = res;
      batchResults.value = [];
      if (res?.action === 'block') toast.warning('命中禁止级敏感词，建议修改后再发布');
      else if (res?.hits?.length) toast.info('检测完成，请查看命中明细');
      else toast.success('未命中敏感词');
    }
  } catch (e: any) {
    toast.error(e?.message || '检测失败');
  } finally {
    scanning.value = false;
  }
}

function resetScan(): void {
  scanText.value = '';
  singleResult.value = null;
  batchResults.value = [];
  batchSummary.value = { total: 0, blocked: 0, review: 0, passed: 0 };
}

async function onCopyMasked(): Promise<void> {
  const text = singleResult.value?.maskedText;
  if (!text) return;
  try {
    await copyText(text);
    toast.success('打码文本已复制');
  } catch {
    toast.error('复制失败，请手动选择文本');
  }
}

/* ---------- 敏感词批量导入 / 导出 ---------- */
const bulkDrawer = ref(false);
const bulkText = ref('');
const bulkImporting = ref(false);
const bulkForm = reactive({ level: 'medium', action: 'review' });
const bulkLevelOptions = [
  { label: '中风险（默认）', value: 'medium' },
  { label: '高风险', value: 'high' },
  { label: '低风险', value: 'low' },
];
const bulkActionOptions = [
  { label: '转人工（默认）', value: 'review' },
  { label: '禁止', value: 'block' },
  { label: '打码', value: 'mask' },
];

async function onBulkImport(): Promise<void> {
  if (!bulkText.value.trim()) {
    toast.error('请粘贴要导入的敏感词');
    return;
  }
  bulkImporting.value = true;
  try {
    const res: any = await complianceApi.bulkImportWords({
      words: bulkText.value,
      level: bulkForm.level,
      action: bulkForm.action,
    });
    const extra = [
      res?.duplicates?.length ? `重复 ${res.duplicates.length}` : '',
      res?.invalid?.length ? `格式错误 ${res.invalid.length}` : '',
    ]
      .filter(Boolean)
      .join('，');
    toast.success(`新增 ${res?.created || 0} 个敏感词${extra ? `（${extra}）` : ''}`);
    bulkDrawer.value = false;
    bulkText.value = '';
    wordRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '导入失败');
  } finally {
    bulkImporting.value = false;
  }
}

function onExportWords(): void {
  if (!wordRows.value.length) {
    toast.info('暂无敏感词可导出');
    return;
  }
  const cell = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    ['词', '类别', '等级', '处置', '启用'].join(','),
    ...wordRows.value.map((w) => [w.word, w.category, w.level, w.action, w.enabled ? '启用' : '停用'].map(cell).join(',')),
  ];
  const blob = new Blob([`\ufeff${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sensitive-words-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast.success(`已导出 ${wordRows.value.length} 个敏感词`);
}

/* ---------- 阈值 ---------- */
const ruleDrawer = ref(false);
const ruleFormRef = ref<any>(null);
const ruleForm = reactive<Record<string, any>>({ id: undefined, threshold: 0, description: '' });
const ruleFields = [
  { prop: 'name', label: '规则', type: 'input', disabled: true, span: 24 },
  { prop: 'threshold', label: '阈值', type: 'number', required: true, span: 12 },
  { prop: 'unit', label: '单位', type: 'input', disabled: true, span: 12 },
];
function openRule(row: any): void {
  Object.assign(ruleForm, { id: row.id, name: row.name, threshold: row.threshold, unit: row.unit, description: row.description });
  ruleDrawer.value = true;
}
async function onSaveRule(): Promise<void> {
  saving.value = true;
  try {
    await complianceApi.updateRule(ruleForm.id, { threshold: ruleForm.threshold, description: ruleForm.description });
    toast.success('已调整（立即生效）');
    ruleDrawer.value = false;
    ruleRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}
function unitLabel(u: string): string {
  return u === 'percent' ? '%' : u === 'days' ? '天' : u === 'count' ? '次' : '';
}

/* ---------- 平台规则更新 ---------- */
const updates = ref<any[]>([]);
const refreshing = ref(false);
const updateStatus = ref<any>(null);

function statusText(): string {
  const s = updateStatus.value;
  if (!s) return '';
  if (!s.configured) {
    return `未配置 PLATFORM_RULE_FEED_URL：订阅刷新只读取已入库规则，不会写入示例公告。${s.lastError || ''}`;
  }
  const at = s.lastSyncAt ? new Date(s.lastSyncAt).toLocaleString() : '尚未成功同步';
  return `公告源 ${s.endpoint || '已配置'} · 最近同步 ${at} · 入库 ${s.lastCount || 0} 条${s.lastError ? ` · 最近错误：${s.lastError}` : ''}`;
}

async function loadUpdateStatus(): Promise<void> {
  try {
    updateStatus.value = await complianceApi.platformUpdatesStatus();
  } catch {
    /* 状态展示失败不影响规则列表 */
  }
}

async function loadUpdates(): Promise<void> {
  try {
    updates.value = await complianceApi.listPlatformUpdates();
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  }
  await loadUpdateStatus();
}
async function onRefresh(): Promise<void> {
  refreshing.value = true;
  try {
    updates.value = await complianceApi.refreshPlatformUpdates();
    await loadUpdateStatus();
    if (updateStatus.value && !updateStatus.value.configured) {
      toast.warning('未配置公告源，未写入任何示例公告');
    } else if (updateStatus.value?.lastError) {
      toast.warning(`公告源同步未完成：${updateStatus.value.lastError}`);
    } else {
      toast.success('已拉取最新平台规则更新');
    }
  } catch (e: any) {
    toast.error(e?.message || '刷新失败');
  } finally {
    refreshing.value = false;
  }
}
function fmt(d: any): string {
  if (!d) return '';
  return new Date(d).toLocaleDateString();
}

loadUpdates();
loadAiLabel();

const aiLabel = reactive<{ enabled: boolean; text: string }>({ enabled: true, text: 'AI 辅助生成' });
async function loadAiLabel(): Promise<void> {
  try {
    const cfg = await complianceApi.configGet('aiLabel');
    if (cfg) Object.assign(aiLabel, cfg);
  } catch (e: any) {
    /* 默认配置即可，无需报错 */
  }
}
async function onSaveAiLabel(): Promise<void> {
  saving.value = true;
  try {
    await complianceApi.configSet('aiLabel', { ...aiLabel });
    toast.success('AI 标识配置已保存');
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.cp {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.cp__tabs {
  display: flex;
  gap: 4px;
  border-bottom: 1px solid var(--ds-border);
}
.cp__tab {
  padding: 8px 16px;
  border: none;
  background: transparent;
  color: var(--ds-text-2);
  font-size: var(--ds-font-sm);
  cursor: pointer;
  border-bottom: 2px solid transparent;
}
.cp__tab.is-active {
  color: var(--ds-brand);
  border-bottom-color: var(--ds-brand);
}
.ops {
  display: flex;
  gap: 2px;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.updates {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.update {
  padding: 10px 12px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
}
.update__head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.update__date {
  margin-left: auto;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.update__summary {
  margin-top: 6px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
  line-height: 1.7;
}
.update__link {
  display: inline-block;
  margin-top: 6px;
  font-size: var(--ds-font-xs);
  color: var(--ds-brand);
}
.cp__hint {
  margin: 0;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}

/* ---------- 合规检测 ---------- */
.scan__ops {
  display: flex;
  gap: 6px;
}
.scan__bar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 12px 0 8px;
}
.scan__count {
  margin-left: auto;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.scan__result {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 14px;
  padding: 12px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
}
.scan__head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.scan__summary {
  color: var(--ds-text-2);
  font-size: var(--ds-font-sm);
}
.scan__hits {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.scan__hit {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 10px;
  background: var(--ds-bg-soft);
  border-radius: var(--ds-radius-sm);
  font-size: var(--ds-font-sm);
}
.scan__word {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.scan__meta {
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.scan__pos {
  margin-left: auto;
}
.scan__masked {
  border-top: 1px dashed var(--ds-border);
  padding-top: 10px;
}
.scan__masked-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.scan__pre {
  margin: 6px 0 0;
  max-height: 220px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
  font-size: var(--ds-font-sm);
  line-height: 1.7;
  color: var(--ds-text-2);
}
.scan__batch {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--ds-border);
}
.scan__batch-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.scan__batch-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: var(--ds-bg-soft);
  border-radius: var(--ds-radius-sm);
  font-size: var(--ds-font-sm);
}
.scan__batch-idx {
  flex: 0 0 32px;
  color: var(--ds-text-3);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ds-font-xs);
}
.scan__batch-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.scan__batch-hits {
  flex: 0 0 auto;
  color: var(--ds-danger);
  font-size: var(--ds-font-xs);
}

/* ---------- 批量导入 ---------- */
.bulk {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.bulk__row {
  display: grid;
  grid-template-columns: auto 1fr auto 1fr;
  gap: 8px;
  align-items: center;
}
.bulk__label {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
