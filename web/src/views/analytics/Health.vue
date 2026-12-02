<template>
  <div class="hp">
    <div class="hp__bar">
      <DsSelect v-model="range" :options="RANGE_OPTIONS" />
      <IconButton icon="Refresh" title="刷新" @click="load" />
    </div>

    <div class="hp__stats">
      <StatCard title="发布成功率" :value="`${s.successRate}%`" icon="CheckCircle" color="#17a673" />
      <StatCard title="已发布内容" :value="s.published" icon="Send" color="#4d6bfe" />
      <StatCard title="异常账号" :value="acc.abnormal ?? 0" icon="Warning" color="#e5484d" />
      <StatCard title="账号均分" :value="acc.avgScore ?? 0" icon="Star" color="#7c5cff" />
    </div>

    <div class="hp__grid">
      <Panel title="发布状态分布">
        <div class="bars">
          <div v-for="st in statusRows" :key="st.key" class="bars__row">
            <span class="bars__label">{{ st.label }}</span>
            <div class="bars__track">
              <div class="bars__fill" :class="`is-${st.color}`" :style="{ width: st.pct + '%' }">{{ st.value }}</div>
            </div>
          </div>
          <EmptyState v-if="!statusRows.length" text="暂无数据" size="sm" />
        </div>
      </Panel>

      <Panel title="账号健康度">
        <div class="kv">
          <div class="kv__row"><span>账号总数</span><b>{{ acc.total ?? 0 }}</b></div>
          <div class="kv__row"><span>正常</span><b>{{ acc.active ?? 0 }}</b></div>
          <div class="kv__row"><span>异常</span><b class="danger">{{ acc.abnormal ?? 0 }}</b></div>
          <div class="kv__row"><span>平均健康分</span><b>{{ acc.avgScore ?? 0 }}</b></div>
        </div>
      </Panel>
    </div>

    <Panel title="按账号发布成功率">
      <BaseTable ref="acctRef" :columns="acctColumns" :fetch="fetchAcct" :action-width="0" />
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { analyticsApi } from '@/api/analytics';
import { platformColor, platformLabel } from '@/constants/platform';

/** 数据复盘：发布健康度。 */
const toast = useToast();
const RANGE_OPTIONS = [
  { label: '近 7 天', value: 7 },
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 },
];
const range = ref(30);

const ov = reactive<any>({ summary: {}, statusDist: {}, accounts: {} });
const s = computed(() => ov.summary || {});
const acc = computed(() => ov.accounts || {});

const STATUS_META: Record<string, { label: string; color: string }> = {
  queued: { label: '已排队', color: 'neutral' },
  scheduled: { label: '已排期', color: 'neutral' },
  active: { label: '发布中', color: 'brand' },
  completed: { label: '已完成', color: 'success' },
  failed: { label: '失败', color: 'danger' },
  manual: { label: '人工介入', color: 'warning' },
  cancelled: { label: '已取消', color: 'neutral' },
};
const statusRows = computed(() => {
  const dist = ov.statusDist || {};
  const entries = Object.entries(dist).filter(([, v]) => (v as number) > 0);
  const max = Math.max(...entries.map(([, v]) => v as number), 1);
  return entries.map(([k, v]) => {
    const meta = STATUS_META[k] || { label: k, color: 'neutral' };
    return { key: k, label: meta.label, color: meta.color, value: v as number, pct: ((v as number) / max) * 100 };
  });
});

async function load(): Promise<void> {
  try {
    Object.assign(ov, await analyticsApi.overview());
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  }
}

const acctRef = ref<any>(null);
const acctColumns: TableColumn[] = [
  { prop: 'accountName', label: '账号', minWidth: 180 },
  { prop: 'platform', label: '平台', width: 120, align: 'center' },
  { prop: 'total', label: '发布数', width: 100, align: 'center' },
  { prop: 'completed', label: '成功数', width: 100, align: 'center' },
  { prop: 'successRate', label: '成功率', minWidth: 200, align: 'center' },
];
async function fetchAcct(): Promise<{ list: any[]; total: number }> {
  const rows: any[] = await analyticsApi.byAccount(range.value);
  return { list: rows.map((r) => ({ ...r, platform: platformLabel(r.platform) })), total: rows.length };
}

// 切换时间范围后重拉「账号成功率」表（按 range 过滤）
watch(range, () => acctRef.value?.reload());

onMounted(load);
</script>

<style scoped>
.hp { display: flex; flex-direction: column; gap: 16px; }
.hp__bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.hp__bar > *:first-child { width: 160px; }
.hp__stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
.hp__grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.bars { display: flex; flex-direction: column; gap: 10px; }
.bars__row { display: flex; align-items: center; gap: 10px; }
.bars__label { width: 72px; font-size: var(--ds-font-sm); color: var(--ds-text-2); }
.bars__track { flex: 1; background: var(--ds-bg-soft); border-radius: var(--ds-radius); overflow: hidden; }
.bars__fill { padding: 6px 10px; color: #fff; font-size: var(--ds-font-xs); border-radius: var(--ds-radius); }
.bars__fill.is-brand { background: #4d6bfe; }
.bars__fill.is-success { background: #17a673; }
.bars__fill.is-warning { background: #e8933a; }
.bars__fill.is-danger { background: #e5484d; }
.bars__fill.is-neutral { background: #9aa3b2; }
.kv { display: flex; flex-direction: column; gap: 12px; }
.kv__row { display: flex; justify-content: space-between; font-size: var(--ds-font-sm); color: var(--ds-text-2); }
.kv__row b { color: var(--ds-text-1); }
.kv__row .danger { color: #e5484d; }
@media (max-width: 960px) { .hp__grid { grid-template-columns: 1fr; } }
</style>
