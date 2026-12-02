<template>
  <div class="comments">
    <DsAlert
      type="warning"
      description="采集 → 理解 → 决策 → 执行 → 反馈。投诉 / 退款 / 涉敏 / 情绪激烈的内容会被规则层立即熔断并转人工，不允许自动回复；系统不提供绕过平台风控的配置项。"
    />

    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      add-btn
      add-text="采集评论"
      searchable
      exportable
      :action-width="180"
      @add="ingestOpen = true"
    >
      <template #search>
        <div class="filters">
          <DsSelect v-model="filterIntent" :options="[{ label: '全部意图', value: '' }, ...INTENT_OPTIONS]" />
          <DsSelect v-model="filterRisk" :options="[{ label: '全部风险', value: '' }, ...RISK_OPTIONS]" />
          <DsSelect v-model="filterDecision" :options="[{ label: '全部决策', value: '' }, ...DECISION_OPTIONS]" />
        </div>
      </template>
      <template #toolbar>
        <DsButton variant="default" size="md" :loading="analyzing" @click="onAnalyzeAll">批量意图识别</DsButton>
      </template>

      <template #col-intent="{ row }">
        <DsTag v-if="row.intent" :color="intentColor(row.intent)" size="sm">{{ intentLabel(row.intent) }}</DsTag>
        <span v-else>—</span>
      </template>
      <template #col-riskLevel="{ row }">
        <DsTag :color="riskColor(row.riskLevel)" size="sm">{{ riskLabel(row.riskLevel) }}</DsTag>
      </template>
      <template #col-decision="{ row }">
        <DsTag :color="decisionColor(row.decision)" size="sm">{{ decisionLabel(row.decision) }}</DsTag>
      </template>
      <template #col-hitRule="{ row }">
        <span class="comments__rule">{{ row.hitRule || '—' }}</span>
      </template>
      <template #col-replied="{ row }">
        <DsTag :color="row.replied ? 'success' : 'neutral'" size="sm">{{ row.replied ? '已回复' : '未回复' }}</DsTag>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="onAnalyze(row)">识别</DsButton>
          <DsButton variant="text" size="sm" @click="openReply(row)">回复</DsButton>
          <DsButton variant="text" size="sm" @click="onEscalate(row)">转人工</DsButton>
        </div>
      </template>
    </BaseTable>

    <!-- 采集 -->
    <BaseDrawer v-model:visible="ingestOpen" title="采集评论" size="620px">
      <div class="form">
        <BaseForm ref="ingestFormRef" v-model="ingestForm" :fields="ingestFields" label-position="top" />
        <div class="form__field">
          <label>批量粘贴（每行一条，可留空仅用单条）</label>
          <DsInput v-model="batchText" type="textarea" :rows="5" placeholder="第一行评论&#10;第二行评论" />
        </div>
      </div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="ingestOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="ingesting" @click="doIngest">采集</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 回复 -->
    <BaseDrawer v-model:visible="replyOpen" title="回复评论" size="620px">
      <div class="reply">
        <div class="reply__quote">{{ current?.contentText }}</div>
        <div class="reply__meta">
          <DsTag :color="riskColor(current?.riskLevel)" size="sm">{{ riskLabel(current?.riskLevel) }}</DsTag>
          <DsTag :color="decisionColor(current?.decision)" size="sm">{{ decisionLabel(current?.decision) }}</DsTag>
          <span class="reply__hint">回复前会再做一次敏感词检查，并校验当日回复上限</span>
        </div>
        <div class="reply__field">
          <label>回复内容（留空则自动取该意图的一个话术变体）</label>
          <DsInput v-model="replyText" type="textarea" :rows="4" />
        </div>
        <div v-if="suggestions.length" class="reply__field">
          <label>可用话术变体</label>
          <div class="reply__variants">
            <DsButton v-for="(v, i) in suggestions" :key="i" variant="default" size="sm" @click="replyText = v">
              {{ v }}
            </DsButton>
          </div>
        </div>
      </div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="replyOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="replying" @click="doReply">发送</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useToast, type TableColumn } from '@ds';
import {
  decisionColor,
  decisionLabel,
  engagementApi,
  intentColor,
  intentLabel,
  riskColor,
  riskLabel,
} from '@/api/engagement';
import { accountsApi } from '@/api/accounts';
import { platformLabel } from '@/constants/platform';

const INTENT_OPTIONS = [
  { label: '咨询', value: 'consult' },
  { label: '售后', value: 'aftersale' },
  { label: '投诉', value: 'complaint' },
  { label: '夸赞', value: 'praise' },
  { label: '恶意', value: 'spam' },
  { label: '竞品', value: 'competitor' },
  { label: '其他', value: 'other' },
];
const RISK_OPTIONS = [
  { label: '低风险', value: 'low' },
  { label: '中风险', value: 'medium' },
  { label: '高风险', value: 'high' },
];
const DECISION_OPTIONS = [
  { label: '可自动回复', value: 'auto_reply' },
  { label: '需人工复核', value: 'review' },
  { label: '禁止回复', value: 'forbidden' },
];

/** 评论互动：采集 → 意图识别 → 决策分流 → 执行 / 熔断。 */

const toast = useToast();
const tableRef = ref<any>(null);
const filterIntent = ref('');
const filterRisk = ref('');
const filterDecision = ref('');
const accountOptions = ref<{ label: string; value: number }[]>([]);

const columns: TableColumn[] = [
  { prop: 'contentText', label: '评论内容', minWidth: 260 },
  { prop: 'authorName', label: '评论人', width: 120 },
  { prop: 'platform', label: '平台', width: 110, align: 'center' },
  { prop: 'intent', label: '意图', width: 90, align: 'center' },
  { prop: 'riskLevel', label: '风险', width: 100, align: 'center' },
  { prop: 'decision', label: '决策', width: 120, align: 'center' },
  { prop: 'hitRule', label: '命中规则', minWidth: 160 },
  { prop: 'replied', label: '状态', width: 90, align: 'center' },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return engagementApi.listComments({
    page: q.page,
    pageSize: q.pageSize,
    keyword: q.keyword,
    intent: filterIntent.value || undefined,
    riskLevel: filterRisk.value || undefined,
    decision: filterDecision.value || undefined,
  });
}

watch([filterIntent, filterRisk, filterDecision], () => tableRef.value?.reload());

onMounted(async () => {
  try {
    const res = await accountsApi.list({ page: 1, pageSize: 200 });
    accountOptions.value = (res.list || []).map((a: any) => ({
      label: `${platformLabel(a.platform)} · ${a.accountName}`,
      value: a.id,
    }));
    if (!ingestForm.accountId && accountOptions.value.length) ingestForm.accountId = accountOptions.value[0].value;
  } catch {
    /* 忽略 */
  }
});

/* ---------- 采集 ---------- */
const ingestOpen = ref(false);
const ingesting = ref(false);
const ingestFormRef = ref<any>(null);
const batchText = ref('');
const ingestForm = reactive<Record<string, any>>({ accountId: undefined, platform: 'xiaohongshu', sourceContentId: undefined });

const ingestFields = computed(() => [
  { prop: 'accountId', label: '所属账号', type: 'select', required: true, span: 12, options: accountOptions.value },
  { prop: 'platform', label: '平台', type: 'select', span: 12, options: [{ label: '小红书', value: 'xiaohongshu' }, { label: '抖音', value: 'douyin' }, { label: 'B站', value: 'bilibili' }, { label: '快手', value: 'kuaishou' }] },
  { prop: 'sourceContentId', label: '来源内容 ID（选填）', type: 'number', span: 12 },
]);

async function doIngest(): Promise<void> {
  const lines = batchText.value.split('\n').map((s) => s.trim()).filter(Boolean);
  if (!lines.length) {
    toast.error('请粘贴至少一条评论');
    return;
  }
  ingesting.value = true;
  try {
    await engagementApi.batchIngest(
      lines.map((text) => ({
        accountId: ingestForm.accountId,
        platform: ingestForm.platform,
        contentText: text,
        sourceContentId: ingestForm.sourceContentId,
      })),
    );
    toast.success(`已采集 ${lines.length} 条`);
    ingestOpen.value = false;
    batchText.value = '';
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '采集失败');
  } finally {
    ingesting.value = false;
  }
}

/* ---------- 识别 ---------- */
const analyzing = ref(false);

async function onAnalyze(row: any): Promise<void> {
  try {
    const res = await engagementApi.analyze(row.id);
    toast.success(`#${row.id} → ${res.intentLabel || '未识别'} / ${decisionLabel(res.decision)}`);
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '识别失败');
  }
}

async function onAnalyzeAll(): Promise<void> {
  analyzing.value = true;
  try {
    const res: any[] = await engagementApi.analyzeAll();
    toast.success(`已识别 ${res.length} 条`);
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '批量识别失败');
  } finally {
    analyzing.value = false;
  }
}

/* ---------- 回复 ---------- */
const replyOpen = ref(false);
const replying = ref(false);
const current = ref<any>(null);
const replyText = ref('');
const suggestions = ref<string[]>([]);

async function openReply(row: any): Promise<void> {
  current.value = row;
  replyText.value = '';
  suggestions.value = [];
  replyOpen.value = true;
  try {
    const rules: any[] = await engagementApi.listRules();
    const hit = rules.find((r) => r.intent === row.intent && r.enabled);
    suggestions.value = hit?.variants || [];
  } catch {
    /* 忽略 */
  }
}

async function doReply(): Promise<void> {
  if (!current.value) return;
  replying.value = true;
  try {
    await engagementApi.reply(current.value.id, { replyText: replyText.value || undefined });
    toast.success('已回复');
    replyOpen.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '回复失败');
  } finally {
    replying.value = false;
  }
}

async function onEscalate(row: any): Promise<void> {
  try {
    await engagementApi.escalate(row.id, '人工接管');
    toast.success(`#${row.id} 已转人工`);
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '操作失败');
  }
}
</script>

<style scoped>
.comments {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.filters {
  display: flex;
  gap: 8px;
}
.filters > * {
  width: 140px;
}
.ops {
  display: flex;
  gap: 2px;
}
.comments__rule {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.form__field label {
  display: block;
  margin-bottom: 6px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.reply {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.reply__quote {
  padding: 10px 12px;
  border-left: 3px solid var(--ds-brand);
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-sm);
  line-height: 1.7;
}
.reply__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.reply__hint {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.reply__field label {
  display: block;
  margin-bottom: 6px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.reply__variants {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.reply__variant {
  padding: 8px 10px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius-sm);
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
  cursor: pointer;
}
.reply__variant:hover {
  background: var(--ds-bg-hover);
  color: var(--ds-text);
}
</style>
