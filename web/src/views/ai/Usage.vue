<template>
  <div class="usage">
    <DsAlert
      type="info"
      description="按模型配置的「元 / 千 token」单价估算成本；未填单价时成本按 0 计，不影响 token 统计。超出团队日配额会触发站内通知，不阻断业务。"
    />

    <DsAlert
      v-if="budget.exceeded"
      type="danger"
      :title="`本月 AI 成本 ¥${money2(budget.used)} 已达预算 ¥${money2(budget.monthlyCost)}`"
      :description="budget.hardStop ? '已开启「超额熔断」，新调用会被拒绝，请调整预算或等待下月。' : '当前仅告警未熔断，如需阻断请开启超额熔断。'"
    />

    <div class="usage__budget">
      <div class="usage__budget-head">
        <span>本月成本预算（{{ budget.month || '—' }}）</span>
        <b>¥{{ money2(budget.used) }} / ¥{{ money2(budget.monthlyCost) }}</b>
      </div>
      <div class="usage__budget-track">
        <div class="usage__budget-fill" :class="{ 'is-over': budget.exceeded }" :style="{ width: budgetPercent }" />
      </div>
      <div class="usage__budget-meta">
        <span>剩余 ¥{{ money2(budget.remaining) }}</span>
        <span>{{ budget.hardStop ? '超额熔断：开' : '超额熔断：关' }}</span>
        <DsButton variant="text" size="sm" @click="openBudget">预算设置</DsButton>
      </div>
    </div>

    <div class="usage__bar">
      <DsSelect v-model="days" :options="dayOptions" class="usage__select" />
      <DsSelect v-model="scene" :options="sceneOptions" class="usage__select" placeholder="全部场景" />
      <DsButton variant="primary" size="md" :loading="loading" @click="refresh">刷新</DsButton>
      <span class="usage__tip">统计区间：最近 {{ days }} 天</span>
    </div>

    <DsAlert
      v-if="summary.quota?.exceeded"
      type="warning"
      :title="`今日已用 ${fmtNum(summary.quota.usedToday)} tokens，达到日配额 ${fmtNum(summary.quota.dailyTokens)}`"
      description="请检查是否有异常批量生成，或联系管理员调整 AI_DAILY_TOKEN_QUOTA 配额。"
    />

    <div class="usage__stats">
      <StatCard title="调用次数" :value="fmtNum(summary.totals?.calls)" icon="DataLine" color="#4d6bfe" :sub="`平均 ${summary.totals?.avgLatency || 0} ms`" />
      <StatCard title="总 Token" :value="fmtNum(summary.totals?.totalTokens)" icon="Cpu" color="#7a5af8" :sub="`输入 ${fmtNum(summary.totals?.promptTokens)} / 输出 ${fmtNum(summary.totals?.completionTokens)}`" />
      <StatCard title="估算成本" :value="`¥${money(summary.totals?.cost)}`" icon="Wallet" color="#e8933a" sub="按模型单价估算" />
      <StatCard title="日均 Token" :value="fmtNum(dailyAvg)" icon="TrendCharts" color="#17a673" :sub="`${summary.byDay?.length || 0} 天有调用`" />
    </div>

    <div class="usage__cols">
      <Panel title="按天用量">
        <div v-if="!summary.byDay?.length" class="usage__empty">区间内还没有调用记录</div>
        <div v-else class="usage__days">
          <div v-for="d in summary.byDay" :key="d.date" class="usage__day" :title="`${d.date}：${fmtNum(d.totalTokens)} tokens / ¥${money(d.cost)}`">
            <div class="usage__day-bar" :style="{ height: barHeight(d.totalTokens) }" />
            <span>{{ d.date.slice(5) }}</span>
          </div>
        </div>
      </Panel>

      <Panel title="按场景">
        <div v-if="!summary.byScene?.length" class="usage__empty">暂无数据</div>
        <div v-for="s in summary.byScene" :key="s.scene" class="usage__row">
          <span class="usage__name">{{ sceneLabel(s.scene) }}</span>
          <div class="usage__track">
            <div class="usage__fill" :style="{ width: ratio(s.totalTokens, maxSceneTokens) }" />
          </div>
          <span class="usage__num">{{ fmtNum(s.totalTokens) }}</span>
          <span class="usage__cost">¥{{ money(s.cost) }}</span>
        </div>
      </Panel>
    </div>

    <Panel title="按模型">
      <div v-if="!summary.byModel?.length" class="usage__empty">暂无数据</div>
      <div v-for="m in summary.byModel" :key="m.modelKey" class="usage__row">
        <span class="usage__name usage__name--mono">{{ m.modelKey }}</span>
        <div class="usage__track">
          <div class="usage__fill" :style="{ width: ratio(m.totalTokens, maxModelTokens) }" />
        </div>
        <span class="usage__num">{{ fmtNum(m.totalTokens) }}</span>
        <span class="usage__cost">¥{{ money(m.cost) }}</span>
        <span class="usage__calls">{{ m.calls }} 次</span>
      </div>
    </Panel>

    <BaseTable ref="tableRef" :columns="columns" :fetch="fetchData" searchable exportable>
      <template #col-scene="{ row }">
        <DsTag size="sm" color="neutral">{{ sceneLabel(row.scene) }}</DsTag>
      </template>
      <template #col-totalTokens="{ row }">
        <b>{{ fmtNum(row.totalTokens) }}</b>
      </template>
      <template #col-cost="{ row }">¥{{ money(row.cost) }}</template>
      <template #col-createdAt="{ row }">{{ fmtTime(row.createdAt) }}</template>
      <template #col-success="{ row }">
        <DsTag size="sm" :color="row.success ? 'success' : 'danger'">{{ row.success ? '成功' : '失败' }}</DsTag>
      </template>
    </BaseTable>

    <BaseDrawer v-model:visible="budgetOpen" title="AI 配额与预算" size="440px">
      <BaseForm v-model="budgetForm" :fields="budgetFields" label-position="top" />
      <template #footer>
        <div class="usage__foot">
          <DsButton variant="default" size="md" @click="budgetOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="budgetSaving" @click="saveBudget">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { aiApi } from '@/api/ai';
import { settingsApi } from '@/api/settings';

/**
 * AI 用量与成本。
 * 线上产品必须能回答「钱花在哪」：按天看趋势、按模型/场景看结构、按明细看单次调用。
 */
const toast = useToast();
const tableRef = ref<any>(null);
const days = ref(30);
const scene = ref('');
const loading = ref(false);
const summary = ref<any>({ totals: {}, byDay: [], byModel: [], byScene: [], quota: {} });

/* ---------- 月度成本预算 ---------- */
const budget = ref<any>({ month: '', monthlyCost: 0, used: 0, remaining: 0, exceeded: false, hardStop: false });
const budgetOpen = ref(false);
const budgetSaving = ref(false);
const budgetForm = reactive<Record<string, any>>({ dailyTokens: 0, monthlyCost: 0, hardStop: false });
const budgetFields = [
  { prop: 'dailyTokens', label: '日 Token 配额（软告警，0 表示不限制）', type: 'number', span: 24 },
  { prop: 'monthlyCost', label: '月度成本预算（元，0 表示不限制）', type: 'number', span: 24 },
  { prop: 'hardStop', label: '超额熔断（超出月预算拒绝新调用）', type: 'switch', span: 24 },
];
const budgetPercent = computed(() => {
  const cost = Number(budget.value.monthlyCost || 0);
  if (!cost) return '0%';
  return `${Math.min(100, Math.round((Number(budget.value.used || 0) / cost) * 100))}%`;
});

const dayOptions = [
  { label: '最近 7 天', value: 7 },
  { label: '最近 30 天', value: 30 },
  { label: '最近 90 天', value: 90 },
];
const sceneOptions = [
  { label: '内容生成', value: 'content_generate' },
  { label: 'Prompt 试跑', value: 'prompt_test' },
  { label: '模型探测', value: 'model_test' },
  { label: '手动调用', value: 'invoke' },
];
const SCENE_LABELS: Record<string, string> = {
  content_generate: '内容生成',
  prompt_test: 'Prompt 试跑',
  model_test: '模型探测',
  invoke: '手动调用',
};

const columns: TableColumn[] = [
  { prop: 'modelKey', label: '模型', minWidth: 170 },
  { prop: 'scene', label: '场景', width: 120, align: 'center' },
  { prop: 'promptTokens', label: '输入', width: 90, align: 'right' },
  { prop: 'completionTokens', label: '输出', width: 90, align: 'right' },
  { prop: 'totalTokens', label: '合计', width: 100, align: 'right' },
  { prop: 'cost', label: '成本', width: 100, align: 'right' },
  { prop: 'latencyMs', label: '耗时', width: 90, align: 'right' },
  { prop: 'success', label: '结果', width: 90, align: 'center' },
  { prop: 'createdAt', label: '时间', width: 170 },
];

const dailyAvg = computed(() => {
  const list = summary.value.byDay || [];
  if (!list.length) return 0;
  const total = list.reduce((n: number, d: any) => n + d.totalTokens, 0);
  return Math.round(total / list.length);
});
const maxSceneTokens = computed(() => Math.max(1, ...(summary.value.byScene || []).map((s: any) => s.totalTokens)));
const maxModelTokens = computed(() => Math.max(1, ...(summary.value.byModel || []).map((m: any) => m.totalTokens)));
const maxDayTokens = computed(() => Math.max(1, ...(summary.value.byDay || []).map((d: any) => d.totalTokens)));

function sceneLabel(v: string): string {
  return SCENE_LABELS[v] || v;
}
function fmtNum(v?: number): string {
  return Number(v || 0).toLocaleString('zh-CN');
}
function money(v?: number): string {
  return Number(v || 0).toFixed(4);
}
function money2(v?: number): string {
  return Number(v || 0).toFixed(2);
}
function fmtTime(v?: string | Date): string {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function barHeight(v: number): string {
  const h = Math.max(6, Math.round((Number(v) / maxDayTokens.value) * 90));
  return `${h}%`;
}
function ratio(v: number, max: number): string {
  return `${Math.max(2, Math.round((Number(v) / (max || 1)) * 100))}%`;
}

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const res: any = await aiApi.usageList({ ...q, days: days.value, scene: scene.value || undefined });
  return { list: res.list || [], total: res.total || 0 };
}

async function loadSummary(): Promise<void> {
  loading.value = true;
  try {
    summary.value = await aiApi.usageSummary({ days: days.value, scene: scene.value || undefined });
  } catch (e: any) {
    toast.error(e?.message || '用量汇总加载失败');
  } finally {
    loading.value = false;
  }
}

async function loadBudget(): Promise<void> {
  try {
    budget.value = await aiApi.usageBudget();
  } catch {
    /* 预算属于旁路信息，失败不阻断用量页 */
  }
}

async function openBudget(): Promise<void> {
  try {
    const q: any = await settingsApi.getAiQuota();
    Object.assign(budgetForm, {
      dailyTokens: Number(q?.dailyTokens || 0),
      monthlyCost: Number(q?.monthlyCost || 0),
      hardStop: !!q?.hardStop,
    });
    budgetOpen.value = true;
  } catch (e: any) {
    toast.error(e?.message || '加载预算失败');
  }
}

async function saveBudget(): Promise<void> {
  budgetSaving.value = true;
  try {
    await settingsApi.saveAiQuota({
      dailyTokens: Number(budgetForm.dailyTokens) || 0,
      monthlyCost: Number(budgetForm.monthlyCost) || 0,
      hardStop: !!budgetForm.hardStop,
    });
    toast.success('AI 预算已保存');
    budgetOpen.value = false;
    await loadBudget();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    budgetSaving.value = false;
  }
}

async function refresh(): Promise<void> {
  await Promise.all([loadSummary(), loadBudget(), Promise.resolve(tableRef.value?.reload())]);
}

watch([days, scene], () => void refresh());
onMounted(() => {
  void loadSummary();
  void loadBudget();
});
</script>

<style scoped>
.usage {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.usage__bar {
  display: flex;
  align-items: center;
  gap: 10px;
}
.usage__select {
  width: 170px;
}
.usage__tip {
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.usage__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 12px;
}
.usage__cols {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: 12px;
}
.usage__empty {
  padding: 14px;
  text-align: center;
  color: var(--ds-text-3);
  font-size: var(--ds-font-sm);
}
.usage__days {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  height: 130px;
  padding-top: 10px;
  overflow-x: auto;
}
.usage__day {
  flex: 1 0 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  min-width: 12px;
}
.usage__day-bar {
  width: 8px;
  border-radius: 3px 3px 0 0;
  background: linear-gradient(180deg, var(--ds-brand), rgba(77, 107, 254, 0.35));
  min-height: 4px;
}
.usage__day span {
  color: var(--ds-text-3);
  font-size: 10px;
  white-space: nowrap;
}
.usage__row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 8px;
  border-radius: var(--ds-radius-sm);
  font-size: var(--ds-font-sm);
}
.usage__row:hover {
  background: var(--ds-bg-hover);
}
.usage__name {
  flex: 0 0 130px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ds-text-2);
}
.usage__name--mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ds-font-xs);
}
.usage__track {
  flex: 1;
  height: 8px;
  border-radius: 4px;
  background: var(--ds-bg-soft);
  overflow: hidden;
}
.usage__fill {
  height: 100%;
  border-radius: 4px;
  background: var(--ds-brand);
}
.usage__num {
  flex: 0 0 84px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.usage__cost {
  flex: 0 0 88px;
  text-align: right;
  color: var(--ds-text-3);
  font-variant-numeric: tabular-nums;
  font-size: var(--ds-font-xs);
}
.usage__calls {
  flex: 0 0 54px;
  text-align: right;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.usage__budget {
  padding: 12px 14px;
  border: 1px solid var(--ds-border, #eaecef);
  border-radius: 10px;
  background: var(--ds-bg, #fff);
}
.usage__budget-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--ds-text-2, #4b5563);
  font-size: var(--ds-font-sm, 13px);
}
.usage__budget-track {
  height: 8px;
  margin: 8px 0;
  border-radius: 4px;
  background: var(--ds-bg-soft, #f2f3f5);
  overflow: hidden;
}
.usage__budget-fill {
  height: 100%;
  border-radius: 4px;
  background: var(--ds-brand, #4d6bfe);
}
.usage__budget-fill.is-over {
  background: #e5484d;
}
.usage__budget-meta {
  display: flex;
  align-items: center;
  gap: 16px;
  color: var(--ds-text-3, #9aa0aa);
  font-size: var(--ds-font-xs, 12px);
}
.usage__budget-meta > :last-child {
  margin-left: auto;
}
.usage__foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
@media (max-width: 1100px) {
  .usage__cols {
    grid-template-columns: 1fr;
  }
}
</style>
