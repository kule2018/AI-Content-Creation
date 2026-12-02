<template>
  <div class="rules">
    <DsAlert
      type="warning"
      description="同一意图维护 3~5 个话术变体，回复时随机取用降低重复度；频率上限按「平台 + 账号」维度生效，达到阈值拒绝执行。系统不提供绕过风控的配置项。"
    />

    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      add-btn
      add-text="新增规则"
      searchable
      :action-width="130"
      @add="openCreate"
    >
      <template #col-intent="{ row }">
        <DsTag color="brand" size="sm">{{ row.intentLabel }}</DsTag>
      </template>
      <template #col-variants="{ row }">
        <div class="rules__variants">
          <div v-for="(v, i) in row.variants || []" :key="i" class="rules__variant">{{ v }}</div>
        </div>
      </template>
      <template #col-autoReply="{ row }">
        <DsTag :color="row.autoReply ? 'success' : 'warning'" size="sm">{{ row.autoReply ? '允许自动回复' : '仅人工复核' }}</DsTag>
      </template>
      <template #col-frequency="{ row }">
        <span class="mono">
          日评论 {{ row.frequency?.dayComment ?? '-' }} · 日私信 {{ row.frequency?.dayDm ?? '-' }} · 时触达 {{ row.frequency?.hourTouch ?? '-' }}
        </span>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="openStats(row)">效果</DsButton>
          <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
        </div>
      </template>
    </BaseTable>

    <BaseDrawer v-model:visible="drawer" :title="editing ? `编辑规则 · ${editing.intentLabel}` : '新增规则'" size="680px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top">
        <template #field-variantText>
          <DsInput v-model="form.variantText" type="textarea" :rows="6" placeholder="每行一个变体，至少 3 条" />
        </template>
      </BaseForm>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <BaseDrawer v-model:visible="statsOpen" :title="`话术效果 · ${statsRuleLabel}`" size="560px">
      <div class="stats">
        <div class="stats__bar">
          <span>统计区间</span>
          <DsSelect v-model="statsDays" :options="dayOptions" style="width: 130px" />
        </div>
        <div v-if="statsRow" class="stats__summary">
          发送 <b>{{ statsRow.totalSent }}</b> · 转化 <b>{{ statsRow.totalConverted }}</b> · 转化率
          <b>{{ statsRow.conversionRate }}%</b>
        </div>
        <div v-if="statsRow && statsRow.variants.length" class="stats__list">
          <div
            v-for="v in statsRow.variants"
            :key="v.index"
            class="variant"
            :class="{ 'is-best': statsRow.bestVariantIndex === v.index }"
          >
            <div class="variant__head">
              <span class="variant__index">#{{ v.index + 1 }}</span>
              <span v-if="statsRow.bestVariantIndex === v.index" class="variant__best">最优</span>
              <span class="variant__num">{{ v.sent }} 次发送 / {{ v.converted }} 转化</span>
            </div>
            <div class="variant__text">{{ v.text }}</div>
            <div class="variant__track"><div class="variant__fill" :style="{ width: `${Math.min(100, v.conversionRate)}%` }" /></div>
            <div class="variant__rate">转化率 {{ v.conversionRate }}%</div>
          </div>
        </div>
        <div v-else class="stats__empty">区间内还没有使用该意图话术的回复记录。</div>
      </div>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { engagementApi } from '@/api/engagement';

/** 话术与规则：意图 → 变体 + 自动回复开关 + 频率上限。 */

const toast = useToast();
const tableRef = ref<any>(null);
const drawer = ref(false);
const saving = ref(false);
const formRef = ref<any>(null);
const editing = ref<any>(null);

/* ---------- 话术 A/B 效果 ---------- */
const statsOpen = ref(false);
const statsRow = ref<any>(null);
const statsRowId = ref<number | null>(null);
const statsDays = ref(30);
const dayOptions = [
  { label: '近 7 天', value: 7 },
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 },
];
const statsRuleLabel = computed(() => statsRow.value?.intentLabel || editing.value?.intentLabel || '');

const columns: TableColumn[] = [
  { prop: 'intent', label: '意图', width: 90, align: 'center' },
  { prop: 'platform', label: '平台', width: 90, align: 'center' },
  { prop: 'variants', label: '话术变体', minWidth: 380 },
  { prop: 'autoReply', label: '自动回复', width: 130, align: 'center' },
  { prop: 'frequency', label: '频率上限', minWidth: 220 },
];

const form = reactive<Record<string, any>>({
  intent: 'consult',
  platform: '*',
  variantText: '',
  autoReply: false,
  dayComment: 50,
  dayDm: 100,
  hourTouch: 20,
});

const fields = computed(() => [
  {
    prop: 'intent',
    label: '意图',
    type: 'select',
    required: true,
    span: 12,
    options: [
      { label: '咨询', value: 'consult' },
      { label: '售后', value: 'aftersale' },
      { label: '投诉', value: 'complaint' },
      { label: '夸赞', value: 'praise' },
      { label: '恶意', value: 'spam' },
      { label: '竞品', value: 'competitor' },
      { label: '其他', value: 'other' },
    ],
  },
  { prop: 'platform', label: '平台（* 通用）', type: 'input', span: 12 },
  { prop: 'variantText', label: '话术变体', span: 24 },
  { prop: 'autoReply', label: '允许自动回复', type: 'switch', span: 24 },
  { prop: 'dayComment', label: '日评论上限', type: 'number', span: 8 },
  { prop: 'dayDm', label: '日私信上限', type: 'number', span: 8 },
  { prop: 'hourTouch', label: '小时触达上限', type: 'number', span: 8 },
]);

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const rows: any[] = await engagementApi.listRules();
  const kw = (q?.keyword || '').trim();
  const list = kw ? rows.filter((r) => `${r.intentLabel}${r.platform}${(r.variants || []).join('')}`.includes(kw)) : rows;
  return { list, total: list.length };
}

function openCreate(): void {
  editing.value = null;
  Object.assign(form, {
    intent: 'consult', platform: '*', variantText: '', autoReply: false,
    dayComment: 50, dayDm: 100, hourTouch: 20,
  });
  drawer.value = true;
}

async function loadStats(): Promise<void> {
  if (!statsRowId.value) return;
  try {
    const res: any = await engagementApi.ruleStats(statsDays.value);
    const rows = res?.rows || [];
    statsRow.value = rows.find((r: any) => r.ruleId === statsRowId.value) || null;
  } catch (e: any) {
    toast.error(e?.message || '话术效果加载失败');
  }
}

function openStats(row: any): void {
  statsRowId.value = row.id;
  statsRow.value = null;
  statsOpen.value = true;
  void loadStats();
}

watch(statsDays, () => {
  if (statsOpen.value) void loadStats();
});

function openEdit(row: any): void {
  editing.value = row;
  Object.assign(form, {
    intent: row.intent,
    platform: row.platform,
    variantText: (row.variants || []).join('\n'),
    autoReply: row.autoReply,
    dayComment: row.frequency?.dayComment ?? 50,
    dayDm: row.frequency?.dayDm ?? 100,
    hourTouch: row.frequency?.hourTouch ?? 20,
  });
  drawer.value = true;
}

async function onSave(): Promise<void> {
  const variants = form.variantText.split('\n').map((s: string) => s.trim()).filter(Boolean);
  if (variants.length < 3) {
    toast.error('同一意图至少维护 3 个话术变体');
    return;
  }
  saving.value = true;
  try {
    const payload = {
      variants,
      autoReply: form.autoReply,
      frequency: { dayComment: form.dayComment, dayDm: form.dayDm, hourTouch: form.hourTouch },
    };
    if (editing.value) await engagementApi.updateRule(editing.value.id, payload);
    else await engagementApi.createRule({ intent: form.intent, platform: form.platform, ...payload });
    toast.success('保存成功');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.rules {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.rules__variants {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 4px 0;
}
.rules__variant {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-2);
  line-height: 1.6;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ds-font-xs);
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.ops {
  display: flex;
  gap: 2px;
}
.stats {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.stats__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--ds-text-3, #9aa0aa);
  font-size: var(--ds-font-sm, 13px);
}
.stats__summary {
  padding: 10px 14px;
  border-radius: 10px;
  background: #fafbfc;
  border: 1px solid var(--ds-border, #eaecef);
  color: #4b5563;
  font-size: var(--ds-font-sm, 13px);
}
.stats__summary b {
  color: #2b2f38;
}
.stats__list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.variant {
  padding: 10px 12px;
  border: 1px solid var(--ds-border, #eaecef);
  border-radius: 10px;
}
.variant.is-best {
  border-color: #17a673;
  background: rgba(23, 166, 115, 0.06);
}
.variant__head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--ds-font-sm, 13px);
}
.variant__index {
  font-weight: 700;
  color: #2b2f38;
}
.variant__best {
  padding: 1px 8px;
  border-radius: 8px;
  background: #17a673;
  color: #fff;
  font-size: 11px;
}
.variant__num {
  margin-left: auto;
  color: #6b7280;
}
.variant__text {
  margin: 6px 0;
  color: #2b2f38;
  font-size: var(--ds-font-sm, 13px);
  line-height: 1.6;
}
.variant__track {
  height: 6px;
  border-radius: 3px;
  background: var(--ds-bg-soft, #f2f3f5);
  overflow: hidden;
}
.variant__fill {
  height: 100%;
  border-radius: 3px;
  background: var(--ds-brand, #4d6bfe);
}
.variant__rate {
  margin-top: 4px;
  text-align: right;
  color: #9aa0aa;
  font-size: var(--ds-font-xs, 12px);
}
.stats__empty {
  padding: 18px;
  text-align: center;
  color: #9aa0aa;
  font-size: var(--ds-font-sm, 13px);
}
</style>
