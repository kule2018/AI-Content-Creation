<template>
  <div class="vp">
    <div class="vp__bar">
      <DsSelect v-model="range" :options="RANGE_OPTIONS" />
      <span class="vp__spacer" />
      <DsButton variant="default" size="sm" @click="goMetrics">去数据回填</DsButton>
      <DsButton variant="default" size="sm" @click="goVariants">去生成平台版本</DsButton>
      <IconButton icon="Refresh" title="刷新" @click="reload" />
    </div>

    <DsAlert
      v-for="(h, i) in data?.hints || []"
      :key="i"
      type="info"
      :description="h"
    />

    <div class="vp__cards">
      <div class="vp__card">
        <span>版本覆盖率</span>
        <b>{{ data?.totals?.coverage ?? 0 }}%</b>
        <small>近 {{ data?.days ?? range }} 天内容分发任务</small>
      </div>
      <div class="vp__card">
        <span>使用版本任务</span>
        <b>{{ data?.totals?.variantTasks ?? 0 }}</b>
        <small>按账号平台自动选用差异化版本</small>
      </div>
      <div class="vp__card">
        <span>使用原稿任务</span>
        <b>{{ data?.totals?.originalTasks ?? 0 }}</b>
        <small>未生成版本或主动关闭了开关</small>
      </div>
      <div class="vp__card">
        <span>平均互动率提升</span>
        <b :class="{ 'is-up': (data?.totals?.avgLift ?? 0) > 0, 'is-down': (data?.totals?.avgLift ?? 0) < 0 }">
          {{ fmtLift(data?.totals?.avgLift) }}
        </b>
        <small>{{ data?.totals?.avgLift == null ? '需两侧都有回填数据' : '可比平台的平均差值（百分点）' }}</small>
      </div>
    </div>

    <Panel title="按平台对比：差异化版本 vs 原稿">
      <template #extra><span class="vp__cnt">共 {{ rows.length }} 个平台</span></template>
      <BaseTable ref="tblRef" :columns="columns" :fetch="fetchData" :action-width="0">
        <template #col-coverage="{ row }">
          <DsTag :color="row.coverage >= 50 ? 'success' : 'warning'" size="sm">{{ row.coverage }}%</DsTag>
        </template>
        <template #col-variantEngagementRate="{ row }">
          <span>{{ fmtRate(row.variantEngagementRate) }}</span>
        </template>
        <template #col-originalEngagementRate="{ row }">
          <span>{{ fmtRate(row.originalEngagementRate) }}</span>
        </template>
        <template #col-lift="{ row }">
          <DsTag :color="liftColor(row.lift)" size="sm">{{ fmtLift(row.lift) }}</DsTag>
        </template>
      </BaseTable>
      <p class="vp__hint">
        归因标记来自 publish_tasks.variantPlatform（分发时写入），互动率来自平台开放接口回填的 publish_metrics 快照。
        没有回填数据时互动率与提升幅度留空，不用 0 冒充效果；覆盖率只看内容分发任务，不含手工新建的发布任务。
      </p>
    </Panel>

    <Panel title="结论与下一步">
      <div v-if="!rows.length" class="vp__empty">所选周期暂无内容分发任务，完成「审核通过 → 发布」后再来回看效果。</div>
      <div v-else class="vp__advice">
        <div v-for="r in rows" :key="r.platform" class="vp__advice-row">
          <DsTag :color="platformColor(r.platform)" size="sm">{{ r.label }}</DsTag>
          <span>{{ r.suggestion }}</span>
          <span class="vp__spacer" />
          <DsButton variant="text" size="sm" @click="goVariants">调整版本</DsButton>
        </div>
      </div>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useToast, type TableColumn } from '@ds';
import { analyticsApi } from '@/api/analytics';
import { platformColor } from '@/constants/platform';

/** 数据复盘：多平台差异化版本效果，形成「生成 → 发布 → 回填 → 复盘 → 再优化」闭环。 */
const toast = useToast();
const router = useRouter();
const tblRef = ref<any>(null);
const range = ref(30);
const data = ref<any>(null);
const rows = ref<any[]>([]);

const RANGE_OPTIONS = [
  { label: '近 7 天', value: 7 },
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 },
];

const columns: TableColumn[] = [
  { prop: 'label', label: '平台', width: 140 },
  { prop: 'variantTasks', label: '版本任务', width: 100, align: 'center' },
  { prop: 'originalTasks', label: '原稿任务', width: 100, align: 'center' },
  { prop: 'coverage', label: '版本覆盖率', width: 120, align: 'center' },
  { prop: 'variantEngagementRate', label: '版本互动率', width: 120, align: 'center' },
  { prop: 'originalEngagementRate', label: '原稿互动率', width: 120, align: 'center' },
  { prop: 'lift', label: '提升(pp)', width: 110, align: 'center' },
  { prop: 'suggestion', label: '建议', minWidth: 300 },
];

function fmtRate(v: number | null | undefined): string {
  return v == null ? '暂无数据' : `${v}%`;
}
function fmtLift(v: number | null | undefined): string {
  if (v == null) return '—';
  return `${v > 0 ? '+' : ''}${v} pp`;
}
function liftColor(v: number | null | undefined): string {
  if (v == null) return 'neutral';
  return v > 0 ? 'success' : v < 0 ? 'danger' : 'neutral';
}

async function fetchData(): Promise<{ list: any[]; total: number }> {
  return { list: rows.value, total: rows.value.length };
}

async function reload(): Promise<void> {
  try {
    const res: any = await analyticsApi.variantPerformance(range.value);
    data.value = res;
    rows.value = res?.list || [];
    void tblRef.value?.reload?.();
  } catch (e: any) {
    toast.error(e?.message || '加载版本效果数据失败');
  }
}

function goVariants(): void {
  router.push('/create/variants');
}
function goMetrics(): void {
  router.push('/analytics/metrics');
}

watch(range, () => void reload());
onMounted(() => void reload());
</script>

<style scoped>
.vp {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.vp__bar {
  display: flex;
  align-items: center;
  gap: 8px;
}
.vp__spacer {
  flex: 1;
}
.vp__cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}
.vp__card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 16px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
}
.vp__card span {
  color: var(--ds-text-2);
  font-size: var(--ds-font-sm);
}
.vp__card b {
  font-size: 26px;
  line-height: 1.2;
}
.vp__card b.is-up {
  color: var(--ds-success);
}
.vp__card b.is-down {
  color: var(--ds-danger);
}
.vp__card small {
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.vp__cnt {
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.vp__hint {
  margin: 10px 0 0;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
  line-height: 1.8;
}
.vp__empty {
  padding: 24px;
  text-align: center;
  color: var(--ds-text-3);
  font-size: var(--ds-font-sm);
  border: 1px dashed var(--ds-border);
  border-radius: var(--ds-radius-sm);
}
.vp__advice {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.vp__advice-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
  color: var(--ds-text-2);
  font-size: var(--ds-font-sm);
}
</style>
