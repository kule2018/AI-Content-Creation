<template>
  <div class="leads">
    <div class="leads__stats">
      <StatCard title="线索总数" :value="stats.total || 0" icon="Star" color="#4d6bfe" />
      <StatCard title="公海待认领" :value="stats.pool || 0" icon="Inbox" color="#e8933a" />
      <StatCard title="跟进逾期" :value="stats.overdue || 0" icon="Warning" color="#e5484d" />
      <StatCard title="今日新增" :value="stats.todayNew || 0" icon="Chat" color="#17a673" />
      <StatCard title="转化率" :value="`${stats.conversionRate || 0}%`" icon="CheckCircle" color="#17a673" />
    </div>

    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      selection
      add-btn
      add-text="新建线索"
      searchable
      exportable
      :action-width="270"
      @add="openCreate"
      @selection-change="onSelectionChange"
    >
      <template #search>
        <div class="filters">
          <DsSelect v-model="filterStatus" :options="[{ label: '全部状态', value: '' }, ...LEAD_STATUS_OPTIONS]" />
          <DsSelect v-model="scope" :options="SCOPE_OPTIONS" />
        </div>
      </template>
      <template #toolbar>
        <DsButton variant="default" size="md" @click="openAutoAssign">自动分配</DsButton>
        <DsButton variant="default" size="md" @click="openBulkAssign">批量分配</DsButton>
        <DsButton variant="default" size="md" @click="openImport">导入 CSV</DsButton>
        <DsButton variant="default" size="md" @click="onExport">导出 CSV</DsButton>
      </template>
      <template #col-contactStatus="{ row }">
        <DsTag :color="leadStatusColor(row.contactStatus)" size="sm">{{ leadStatusLabel(row.contactStatus) }}</DsTag>
      </template>
      <template #col-poolStatus="{ row }">
        <DsTag :color="row.poolStatus === 'pool' ? 'warning' : 'success'" size="sm">
          {{ row.poolStatus === 'pool' ? '公海' : '已认领' }}
        </DsTag>
      </template>
      <template #col-source="{ row }">
        <span class="mono">{{ sourceChain(row) }}</span>
      </template>
      <template #col-consentFlag="{ row }">
        <DsTag :color="row.consentFlag ? 'success' : 'neutral'" size="sm">{{ row.consentFlag ? '已获许可' : '未获许可' }}</DsTag>
      </template>
      <template #col-stopFlag="{ row }">
        <DsTag v-if="row.stopFlag" color="danger" size="sm">已停止触达</DsTag>
        <span v-else>—</span>
      </template>
      <template #col-aiScore="{ row }">
        <span class="ai-score" :class="scoreClass(row.aiScore)">{{ row.aiScore ?? '—' }}</span>
      </template>
      <template #col-aiTags="{ row }">
        <span v-if="(row.aiTags || []).length" class="ai-tags">
          <DsTag v-for="t in row.aiTags" :key="t" color="brand" size="sm">{{ t }}</DsTag>
        </span>
        <span v-else>—</span>
      </template>
      <template #col-nextFollowUpAt="{ row }">
        <span v-if="row.nextFollowUpAt" :class="{ 'is-overdue': isOverdue(row) }">{{ formatTime(row.nextFollowUpAt) }}</span>
        <span v-else class="muted">未设置</span>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="openFollow(row)">跟进</DsButton>
          <DsButton v-if="row.poolStatus === 'pool'" variant="text" size="sm" @click="onClaim(row)">认领</DsButton>
          <DsButton v-else variant="text" size="sm" @click="onRelease(row)">释放</DsButton>
          <DsButton variant="text" size="sm" @click="openEdit(row)">流转</DsButton>
          <DsButton v-if="!row.stopFlag" variant="text" size="sm" @click="onStop(row)">停止触达</DsButton>
        </div>
      </template>
    </BaseTable>

    <!-- 线索流转 / 新建 -->
    <BaseDrawer v-model:visible="drawer" :title="editing ? `线索流转 · #${editing.id}` : '新建线索'" size="560px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top" />
      <div v-if="editing?.aiSummary" class="ai-portrait">
        <div class="ai-portrait__head">
          <span class="ai-portrait__badge">AI</span> AI 画像与跟进建议
          <span class="ai-portrait__score" :class="scoreClass(editing.aiScore)">{{ editing.aiScore ?? '—' }}</span>
        </div>
        <p class="ai-portrait__text">{{ editing.aiSummary }}</p>
        <div v-if="(editing.aiTags || []).length" class="ai-portrait__tags">
          <DsTag v-for="t in editing.aiTags" :key="t" color="brand" size="sm">{{ t }}</DsTag>
        </div>
      </div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 跟进时间线 -->
    <BaseDrawer v-model:visible="followOpen" :title="`跟进 · 线索 #${followLead?.id ?? ''}`" size="640px">
      <div class="follow">
        <div class="follow__lead">
          <span class="follow__name">{{ followLead?.contactName || '匿名线索' }}</span>
          <DsTag :color="leadStatusColor(followLead?.contactStatus)" size="sm">{{ leadStatusLabel(followLead?.contactStatus) }}</DsTag>
          <span class="follow__assigned">负责人：{{ followLead?.assignedName || '未分配' }}</span>
        </div>

        <div class="follow__form">
          <div class="follow__form-row">
            <DsSelect v-model="followForm.type" :options="ACTIVITY_TYPES" style="width: 140px" />
            <DsSelect v-model="followForm.toStatus" :options="STATUS_CHANGE_OPTIONS" style="width: 160px" />
            <label class="dt-label">
              下次跟进
              <input v-model="followForm.nextFollowUpAt" type="datetime-local" class="dt" />
            </label>
          </div>
          <DsInput v-model="followForm.content" type="textarea" :rows="3" placeholder="记录本次跟进内容（电话 / 微信 / 私信沟通要点）" />
          <div class="follow__actions">
            <DsButton variant="primary" size="md" :loading="followSaving" @click="submitFollow">提交跟进</DsButton>
          </div>
        </div>

        <div v-if="activities.length" class="timeline">
          <div v-for="a in activities" :key="a.id" class="timeline__item">
            <span class="timeline__dot" :class="`is-${a.type}`" />
            <div class="timeline__body">
              <div class="timeline__head">
                <DsTag size="sm" color="brand">{{ activityTypeLabel(a.type) }}</DsTag>
                <span class="timeline__who">{{ a.operatorName || '系统' }}</span>
                <span class="timeline__time">{{ formatTime(a.createdAt) }}</span>
              </div>
              <div class="timeline__content">{{ a.content }}</div>
              <div v-if="a.toStatus" class="timeline__meta">状态 → {{ leadStatusLabel(a.toStatus) }}</div>
              <div v-if="a.nextFollowUpAt" class="timeline__meta">下次跟进：{{ formatTime(a.nextFollowUpAt) }}</div>
            </div>
          </div>
        </div>
        <div v-else class="follow__empty">暂无跟进记录，提交第一条跟进即可建立时间线。</div>
      </div>
    </BaseDrawer>

    <!-- 导入 CSV -->
    <BaseDrawer v-model:visible="importOpen" title="导入线索（CSV）" size="560px">
      <div class="import">
        <p class="import__hint">
          支持表头：contactName / phone / email / sourcePlatform / utmSource / utmMedium / utmCampaign。
          按手机、邮箱去重，单次最多 1000 条。
        </p>
        <input type="file" accept=".csv,text/csv" @change="onImportFile" />
        <div v-if="importFileName" class="import__file">已选择：{{ importFileName }}</div>
        <div v-if="importRows.length" class="import__preview">
          已解析 <b>{{ importRows.length }}</b> 行
          <span v-if="importPreview"> · 首行：{{ importPreview }}</span>
        </div>
      </div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="importOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="importSaving" :disabled="!importRows.length" @click="submitImport">
            开始导入
          </DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 自动分配 -->
    <BaseDrawer v-model:visible="autoOpen" title="自动分配线索" size="480px">
      <div class="assign">
        <div class="assign__row">
          <span class="assign__label">分配成员</span>
          <DsInput v-model="autoForm.members" placeholder="多个成员用逗号分隔，如：张三,李四" />
        </div>
        <div class="assign__row">
          <span class="assign__label">分配策略</span>
          <DsSelect v-model="autoForm.strategy" :options="STRATEGY_OPTIONS" />
        </div>
        <div class="assign__row">
          <span class="assign__label">分配数量</span>
          <DsInput v-model.number="autoForm.limit" type="number" />
        </div>
        <p class="assign__hint">从公海按 ID 升序取前 {{ autoForm.limit }} 条，按策略轮询分给成员。</p>
      </div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="autoOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="autoSaving" @click="submitAuto">开始分配</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 批量分配 -->
    <BaseDrawer v-model:visible="bulkOpen" title="批量分配线索" size="480px">
      <div class="assign">
        <div class="assign__row">
          <span class="assign__label">负责人</span>
          <DsInput v-model="bulkForm.assignedName" placeholder="负责人姓名" />
        </div>
        <div class="assign__row">
          <span class="assign__label">负责人 ID</span>
          <DsInput v-model.number="bulkForm.assignedTo" type="number" placeholder="可选，用于精确归属" />
        </div>
        <p class="assign__hint">已勾选 {{ selectedCount }} 条线索。</p>
      </div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="bulkOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="bulkSaving" @click="submitBulk">确认分配</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { engagementApi, leadStatusColor, leadStatusLabel } from '@/api/engagement';
import { PLATFORM_OPTIONS, platformLabel } from '@/constants/platform';

const LEAD_STATUS_OPTIONS = [
  { label: '新建', value: 'new' },
  { label: '已联系', value: 'contacted' },
  { label: '已转化', value: 'qualified' },
  { label: '已流失', value: 'lost' },
];
const SCOPE_OPTIONS = [
  { label: '全部线索', value: 'all' },
  { label: '公海待认领', value: 'pool' },
  { label: '跟进到期', value: 'due' },
];
const ACTIVITY_TYPES = [
  { label: '备注', value: 'note' },
  { label: '电话', value: 'call' },
  { label: '微信', value: 'wechat' },
  { label: '私信', value: 'dm' },
];
const STATUS_CHANGE_OPTIONS = [{ label: '不改状态', value: '' }, ...LEAD_STATUS_OPTIONS];
const STRATEGY_OPTIONS = [
  { label: '轮询分配', value: 'round_robin' },
  { label: '高意向优先', value: 'by_score' },
];
const ACTIVITY_TYPE_LABEL: Record<string, string> = {
  note: '备注',
  call: '电话',
  wechat: '微信',
  dm: '私信',
  assign: '分配',
  status: '状态',
  system: '系统',
};

/** 线索管理：公海 / 认领 / 跟进时间线 / 分配 / 状态流转 / 停止触达。 */

const toast = useToast();
const tableRef = ref<any>(null);
const filterStatus = ref('');
const scope = ref('all');
const stats = reactive<any>({ total: 0, pool: 0, owned: 0, overdue: 0, todayNew: 0, conversionRate: 0 });
const selectedCount = ref(0);

const columns: TableColumn[] = [
  { prop: 'id', label: 'ID', width: 70 },
  { prop: 'contactName', label: '联系人', minWidth: 120 },
  { prop: 'source', label: '归因链', minWidth: 230 },
  { prop: 'contactStatus', label: '状态', width: 96, align: 'center' },
  { prop: 'poolStatus', label: '归属', width: 92, align: 'center' },
  { prop: 'assignedName', label: '负责人', width: 100 },
  { prop: 'aiScore', label: 'AI 评分', width: 90, align: 'center' },
  { prop: 'aiTags', label: 'AI 标签', minWidth: 150 },
  { prop: 'nextFollowUpAt', label: '下次跟进', width: 170 },
  { prop: 'remark', label: '备注', minWidth: 140 },
];

const drawer = ref(false);
const saving = ref(false);
const formRef = ref<any>(null);
const editing = ref<any>(null);
const form = reactive<Record<string, any>>({
  contactName: '',
  phone: '',
  email: '',
  sourcePlatform: 'xiaohongshu',
  sourceAccountId: undefined,
  sourceContentId: undefined,
  sourceCommentId: undefined,
  sourceSessionId: undefined,
  utmSource: '',
  utmMedium: '',
  utmCampaign: '',
  contactStatus: 'new',
  consentFlag: false,
  stopFlag: false,
  assignedName: '',
  remark: '',
});

/* ---------- 跟进时间线 ---------- */
const followOpen = ref(false);
const followLead = ref<any>(null);
const activities = ref<any[]>([]);
const followSaving = ref(false);
const followForm = reactive<Record<string, any>>({
  type: 'note',
  content: '',
  toStatus: '',
  nextFollowUpAt: '',
});

/* ---------- 自动 / 批量分配 ---------- */
const autoOpen = ref(false);
const autoSaving = ref(false);
const autoForm = reactive<Record<string, any>>({ members: '', strategy: 'round_robin', limit: 20 });
const bulkOpen = ref(false);
const bulkSaving = ref(false);
const bulkForm = reactive<Record<string, any>>({ assignedTo: undefined, assignedName: '' });

/* ---------- 线索导入 / 导出 ---------- */
const importOpen = ref(false);
const importSaving = ref(false);
const importRows = ref<Record<string, string>[]>([]);
const importFileName = ref('');
const importPreview = computed(() => {
  const first = importRows.value[0];
  return first ? `${first.contactName || first.name || '-'} / ${first.phone || first.contactPhone || '-'}` : '';
});

const fields = computed(() => [
  { prop: 'contactName', label: '联系人', type: 'input', span: 12 },
  { prop: 'contactStatus', label: '状态', type: 'select', span: 12, options: LEAD_STATUS_OPTIONS },
  ...(editing.value
    ? []
    : [
        { prop: 'sourcePlatform', label: '来源平台', type: 'select', span: 12, options: PLATFORM_OPTIONS },
        { prop: 'sourceAccountId', label: '来源账号 ID', type: 'number', span: 12 },
        { prop: 'sourceContentId', label: '来源内容 ID', type: 'number', span: 12 },
        { prop: 'sourceCommentId', label: '来源评论 ID', type: 'number', span: 12 },
        { prop: 'sourceSessionId', label: '来源会话 ID', type: 'number', span: 12 },
        { prop: 'utmSource', label: 'UTM 来源', type: 'input', span: 8 },
        { prop: 'utmMedium', label: 'UTM 媒介', type: 'input', span: 8 },
        { prop: 'utmCampaign', label: 'UTM 活动', type: 'input', span: 8 },
      ]),
  { prop: 'consentFlag', label: '已取得联系许可', type: 'switch', span: 12 },
  { prop: 'stopFlag', label: '停止触达', type: 'switch', span: 12 },
  { prop: 'assignedName', label: '负责人', type: 'input', span: 12 },
  { prop: 'remark', label: '备注', type: 'textarea', span: 24 },
]);

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return engagementApi.listLeads({
    page: q.page,
    pageSize: q.pageSize,
    keyword: q.keyword,
    contactStatus: filterStatus.value || undefined,
    pool: scope.value === 'pool' ? true : undefined,
    followUpDue: scope.value === 'due' ? true : undefined,
  });
}

watch([filterStatus, scope], () => tableRef.value?.reload());

function onSelectionChange(rows: any[]): void {
  selectedCount.value = (rows || []).length;
}

async function loadStats(): Promise<void> {
  try {
    Object.assign(stats, await engagementApi.leadStats());
  } catch (e: any) {
    toast.error(e?.message || '线索统计加载失败');
  }
}

onMounted(loadStats);

function sourceChain(row: any): string {
  const p = platformLabel(row.sourcePlatform);
  const parts = [p];
  if (row.sourceContentId) parts.push(`内容#${row.sourceContentId}`);
  if (row.sourceCommentId) parts.push(`评论#${row.sourceCommentId}`);
  if (row.sourceSessionId) parts.push(`会话#${row.sourceSessionId}`);
  return parts.join(' → ');
}

function scoreClass(score?: number): string {
  if (score === undefined || score === null) return 'ai-score--none';
  if (score >= 75) return 'ai-score--high';
  if (score >= 50) return 'ai-score--mid';
  return 'ai-score--low';
}

function isOverdue(row: any): boolean {
  return !!row.nextFollowUpAt && new Date(row.nextFollowUpAt).getTime() < Date.now() && !['qualified', 'lost'].includes(row.contactStatus);
}

function formatTime(v?: any): string {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString('zh-CN', { hour12: false });
}

function activityTypeLabel(type: string): string {
  return ACTIVITY_TYPE_LABEL[type] || type || '记录';
}

function openCreate(): void {
  editing.value = null;
  Object.assign(form, {
    contactName: '', phone: '', email: '', sourcePlatform: 'xiaohongshu', sourceAccountId: undefined, sourceContentId: undefined,
    sourceCommentId: undefined, sourceSessionId: undefined, utmSource: '', utmMedium: '', utmCampaign: '',
    contactStatus: 'new', consentFlag: false, stopFlag: false, assignedName: '', remark: '',
  });
  drawer.value = true;
}

function openEdit(row: any): void {
  editing.value = row;
  Object.assign(form, {
    contactName: row.contactName || '',
    contactStatus: row.contactStatus,
    consentFlag: row.consentFlag,
    stopFlag: row.stopFlag,
    assignedName: row.assignedName || '',
    remark: row.remark || '',
  });
  drawer.value = true;
}

async function onSave(): Promise<void> {
  saving.value = true;
  try {
    if (editing.value) {
      await engagementApi.updateLead(editing.value.id, { ...form });
    } else {
      await engagementApi.createLead({
        contactName: form.contactName,
        phone: form.phone,
        email: form.email,
        sourcePlatform: form.sourcePlatform,
        sourceAccountId: form.sourceAccountId,
        sourceContentId: form.sourceContentId,
        sourceCommentId: form.sourceCommentId,
        sourceSessionId: form.sourceSessionId,
        utmSource: form.utmSource,
        utmMedium: form.utmMedium,
        utmCampaign: form.utmCampaign,
      });
    }
    toast.success('保存成功');
    drawer.value = false;
    tableRef.value?.reload();
    void loadStats();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onStop(row: any): Promise<void> {
  try {
    await engagementApi.updateLead(row.id, { stopFlag: true });
    toast.success(`线索 #${row.id} 已标记停止触达`);
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '操作失败');
  }
}

/* ---------- 跟进 ---------- */
async function openFollow(row: any): Promise<void> {
  followLead.value = row;
  Object.assign(followForm, { type: 'note', content: '', toStatus: '', nextFollowUpAt: '' });
  followOpen.value = true;
  activities.value = [];
  await loadActivities(row.id);
}

async function loadActivities(id: number): Promise<void> {
  try {
    activities.value = await engagementApi.listLeadActivities(id);
  } catch (e: any) {
    toast.error(e?.message || '跟进记录加载失败');
  }
}

async function submitFollow(): Promise<void> {
  if (!followForm.content?.trim()) {
    toast.error('请填写跟进内容');
    return;
  }
  followSaving.value = true;
  try {
    const payload: any = {
      type: followForm.type,
      content: followForm.content,
      toStatus: followForm.toStatus || undefined,
      nextFollowUpAt: followForm.nextFollowUpAt ? new Date(followForm.nextFollowUpAt).toISOString() : undefined,
    };
    await engagementApi.addLeadActivity(followLead.value.id, payload);
    toast.success('跟进已记录');
    followForm.content = '';
    followForm.toStatus = '';
    followForm.nextFollowUpAt = '';
    await loadActivities(followLead.value.id);
    tableRef.value?.reload();
    void loadStats();
  } catch (e: any) {
    toast.error(e?.message || '提交失败');
  } finally {
    followSaving.value = false;
  }
}

/* ---------- 认领 / 释放 ---------- */
async function onClaim(row: any): Promise<void> {
  try {
    await engagementApi.claimLead(row.id);
    toast.success(`已认领线索 #${row.id}`);
    tableRef.value?.reload();
    void loadStats();
  } catch (e: any) {
    toast.error(e?.message || '认领失败');
  }
}

async function onRelease(row: any): Promise<void> {
  if (!window.confirm(`确认把线索 #${row.id} 释放回公海？`)) return;
  try {
    await engagementApi.releaseLead(row.id);
    toast.success(`线索 #${row.id} 已释放回公海`);
    tableRef.value?.reload();
    void loadStats();
  } catch (e: any) {
    toast.error(e?.message || '释放失败');
  }
}

/* ---------- 自动 / 批量分配 ---------- */
function openImport(): void {
  importRows.value = [];
  importFileName.value = '';
  importOpen.value = true;
}

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const parseLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else if (ch === '"') {
          quoted = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === ',') {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  };
  const headers = parseLine(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = parseLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      if (h) obj[h] = (cells[i] ?? '').trim();
    });
    return obj;
  });
}

function onImportFile(e: Event): void {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  importFileName.value = f.name;
  const reader = new FileReader();
  reader.onload = () => {
    importRows.value = parseCsv(String(reader.result || ''));
  };
  reader.readAsText(f);
}

async function submitImport(): Promise<void> {
  if (!importRows.value.length) {
    toast.error('请先选择 CSV 文件');
    return;
  }
  importSaving.value = true;
  try {
    const res: any = await engagementApi.importLeads({ rows: importRows.value });
    toast.success(`导入完成：成功 ${res?.created ?? 0} 条，跳过 ${res?.skipped?.length ?? 0} 条`);
    importOpen.value = false;
    tableRef.value?.reload();
    void loadStats();
  } catch (e: any) {
    toast.error(e?.message || '导入失败');
  } finally {
    importSaving.value = false;
  }
}

async function onExport(): Promise<void> {
  try {
    const res: any = await engagementApi.exportLeads();
    const blob = new Blob([res?.content || ''], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res?.filename || 'leads.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`已导出 ${res?.total ?? 0} 条线索`);
  } catch (e: any) {
    toast.error(e?.message || '导出失败');
  }
}

function openAutoAssign(): void {
  Object.assign(autoForm, { members: '', strategy: 'round_robin', limit: 20 });
  autoOpen.value = true;
}

async function submitAuto(): Promise<void> {
  const members = String(autoForm.members || '')
    .split(/[,，\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!members.length) {
    toast.error('请填写分配成员');
    return;
  }
  autoSaving.value = true;
  try {
    const res: any = await engagementApi.autoAssignLeads({
      assignees: members.map((name) => ({ name })),
      strategy: autoForm.strategy,
      limit: autoForm.limit,
    });
    toast.success(`已自动分配 ${res?.assigned ?? 0} 条线索`);
    autoOpen.value = false;
    tableRef.value?.reload();
    void loadStats();
  } catch (e: any) {
    toast.error(e?.message || '自动分配失败');
  } finally {
    autoSaving.value = false;
  }
}

function openBulkAssign(): void {
  const rows = tableRef.value?.getSelection?.() || [];
  if (!rows.length) {
    toast.error('请先勾选要分配的线索');
    return;
  }
  selectedCount.value = rows.length;
  Object.assign(bulkForm, { assignedTo: undefined, assignedName: '' });
  bulkOpen.value = true;
}

async function submitBulk(): Promise<void> {
  const rows = tableRef.value?.getSelection?.() || [];
  if (!rows.length) {
    toast.error('请先勾选线索');
    return;
  }
  if (!bulkForm.assignedName && bulkForm.assignedTo === undefined) {
    toast.error('请填写负责人');
    return;
  }
  bulkSaving.value = true;
  try {
    const res: any = await engagementApi.bulkAssignLeads({
      ids: rows.map((r: any) => r.id),
      assignedTo: bulkForm.assignedTo ?? undefined,
      assignedName: bulkForm.assignedName || undefined,
    });
    toast.success(`已分配 ${res?.ok ?? 0} 条`);
    bulkOpen.value = false;
    tableRef.value?.clearSelection?.();
    selectedCount.value = 0;
    tableRef.value?.reload();
    void loadStats();
  } catch (e: any) {
    toast.error(e?.message || '批量分配失败');
  } finally {
    bulkSaving.value = false;
  }
}
</script>

<style scoped>
.leads {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.leads__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}
.filters > * {
  width: 160px;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ds-font-xs);
}
.ops {
  display: flex;
  gap: 2px;
  flex-wrap: wrap;
}
.muted {
  color: #9aa0aa;
}
.is-overdue {
  color: #e5484d;
  font-weight: 600;
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.ai-score {
  display: inline-block;
  min-width: 36px;
  padding: 2px 8px;
  border-radius: 10px;
  font-weight: 600;
  font-size: var(--ds-font-sm);
}
.ai-score--high {
  background: rgba(23, 166, 115, 0.14);
  color: #17a673;
}
.ai-score--mid {
  background: rgba(232, 147, 58, 0.16);
  color: #e8933a;
}
.ai-score--low {
  background: rgba(120, 120, 130, 0.14);
  color: #6b7280;
}
.ai-score--none {
  color: #9aa0aa;
}
.ai-tags {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
}
.ai-portrait {
  margin-top: 16px;
  padding: 12px 14px;
  border: 1px solid var(--ds-border, #eaecef);
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(77, 107, 254, 0.06), rgba(77, 107, 254, 0));
}
.ai-portrait__head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  color: #2b2f38;
}
.ai-portrait__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: #4d6bfe;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
}
.ai-portrait__score {
  margin-left: auto;
  font-weight: 700;
}
.ai-portrait__text {
  margin: 8px 0 0;
  color: #4b5563;
  font-size: var(--ds-font-sm);
  line-height: 1.6;
}
.ai-portrait__tags {
  margin-top: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

/* 跟进时间线 */
.follow {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.follow__lead {
  display: flex;
  align-items: center;
  gap: 10px;
}
.follow__name {
  font-weight: 600;
}
.follow__assigned {
  margin-left: auto;
  color: #6b7280;
  font-size: var(--ds-font-sm);
}
.follow__form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--ds-border, #eaecef);
  border-radius: 12px;
  background: #fafbfc;
}
.follow__form-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.follow__actions {
  display: flex;
  justify-content: flex-end;
}
.follow__empty {
  padding: 16px;
  text-align: center;
  color: #9aa0aa;
  font-size: var(--ds-font-sm);
}
.dt-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--ds-font-sm);
  color: #6b7280;
}
.dt {
  padding: 6px 8px;
  border: 1px solid var(--ds-border, #dcdfe6);
  border-radius: 8px;
  font-size: var(--ds-font-sm);
  color: #2b2f38;
}
.timeline {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.timeline__item {
  display: flex;
  gap: 10px;
}
.timeline__dot {
  width: 10px;
  height: 10px;
  margin-top: 6px;
  border-radius: 50%;
  background: #9aa0aa;
  flex: none;
}
.timeline__dot.is-call {
  background: #17a673;
}
.timeline__dot.is-wechat,
.timeline__dot.is-dm {
  background: #4d6bfe;
}
.timeline__dot.is-assign {
  background: #e8933a;
}
.timeline__dot.is-status {
  background: #9b5de5;
}
.timeline__dot.is-system {
  background: #c0c4cc;
}
.timeline__body {
  flex: 1;
  border-bottom: 1px dashed var(--ds-border, #eaecef);
  padding-bottom: 10px;
}
.timeline__head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.timeline__who {
  font-size: var(--ds-font-sm);
  color: #4b5563;
}
.timeline__time {
  margin-left: auto;
  font-size: var(--ds-font-xs);
  color: #9aa0aa;
}
.timeline__content {
  margin-top: 4px;
  color: #2b2f38;
  font-size: var(--ds-font-sm);
  line-height: 1.6;
  white-space: pre-wrap;
}
.timeline__meta {
  margin-top: 2px;
  font-size: var(--ds-font-xs);
  color: #6b7280;
}

/* 分配抽屉 */
.assign {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.assign__row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.assign__label {
  width: 72px;
  flex: none;
  color: #6b7280;
  font-size: var(--ds-font-sm);
}
.assign__row > *:last-child {
  flex: 1;
}
.assign__hint {
  margin: 0;
  color: #9aa0aa;
  font-size: var(--ds-font-xs);
}

/* 导入 CSV */
.import {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.import__hint {
  margin: 0;
  color: #9aa0aa;
  font-size: var(--ds-font-xs);
  line-height: 1.7;
}
.import__file,
.import__preview {
  color: #4b5563;
  font-size: var(--ds-font-sm);
}
.import__preview b {
  color: #2b2f38;
}
</style>
