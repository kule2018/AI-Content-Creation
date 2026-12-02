<template>
  <div class="mt">
    <DsAlert
      type="info"
      description="数据来自平台开放接口（发布器 fetchStats），不做估算或随机填充。未配置数据接口的平台会在同步结果里给出原因，旧快照保留不变。"
    />

    <div class="mt__bar">
      <DsSelect v-model="syncDays" :options="dayOptions" class="mt__days" />
      <DsButton v-if="canSync" variant="primary" size="md" :loading="syncing" @click="onSync">同步平台数据</DsButton>
      <span class="mt__tip">最近同步：{{ latest }}</span>
    </div>

    <div class="mt__stats">
      <StatCard title="播放 / 阅读" :value="summary.totals?.views || 0" icon="Play" color="#4d6bfe" :sub="`${summary.items || 0} 条内容`" />
      <StatCard title="点赞" :value="summary.totals?.likes || 0" icon="Star" color="#e5484d" :sub="`收藏 ${summary.totals?.collects || 0}`" />
      <StatCard title="评论" :value="summary.totals?.comments || 0" icon="Comment" color="#e8933a" :sub="`分享 ${summary.totals?.shares || 0}`" />
      <StatCard title="互动率" :value="`${summary.engagementRate || 0}%`" icon="TrendCharts" color="#17a673" sub="(赞+评+转+藏) / 播放" />
    </div>

    <Panel title="分平台表现">
      <div v-if="!summary.byPlatform?.length" class="mt__empty">还没有回填数据，点上方「同步平台数据」</div>
      <div v-for="p in summary.byPlatform" :key="p.platform" class="mt__platform">
        <DsTag size="sm" :color="platformColor(p.platform)">{{ platformLabel(p.platform) }}</DsTag>
        <span class="mt__meta">{{ p.items }} 条</span>
        <span class="mt__num">播放 {{ p.views }}</span>
        <span class="mt__num">点赞 {{ p.likes }}</span>
        <span class="mt__num">评论 {{ p.comments }}</span>
        <span class="mt__num">互动率 {{ rateOf(p) }}%</span>
      </div>
    </Panel>

    <BaseTable ref="tableRef" :columns="columns" :fetch="fetchData" searchable exportable>
      <template #toolbar>
        <span class="mt__tip">任务级明细（每次同步覆盖为最新快照）</span>
      </template>

      <template #col-platform="{ row }">
        <DsTag :color="platformColor(row.platform)" size="sm">{{ platformLabel(row.platform) }}</DsTag>
      </template>
      <template #col-title="{ row }">
        <span class="mt__title">{{ row.title || `任务 #${row.taskId}` }}</span>
      </template>
      <template #col-views="{ row }">
        <b>{{ row.views }}</b>
      </template>
      <template #col-fetchedAt="{ row }">
        <span :class="{ 'is-warn': row.stale }">{{ fmt(row.fetchedAt) }}</span>
      </template>
      <template #col-stale="{ row }">
        <DsTag size="sm" :color="row.stale ? 'warning' : 'success'">{{ row.stale ? '数据过期' : '已同步' }}</DsTag>
      </template>
    </BaseTable>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { metricsApi } from '@/api/metrics';
import { useAuthStore } from '@/stores/auth';
import { platformColor, platformLabel } from '@/constants/platform';

/**
 * 数据回填页。
 * 汇总与明细都读最新快照；同步动作明确展示成功 / 失败数量与失败原因，
 * 避免「点了同步以为成功，其实平台没开数据接口」。
 */
const toast = useToast();
const auth = useAuthStore();
// 后端同步接口限 admin / operator；只读角色不展示按钮，避免点了必然 403
const canSync = computed(() => auth.role === 'admin' || auth.role === 'operator');
const tableRef = ref<any>(null);
const syncing = ref(false);
const syncDays = ref(7);
const summary = ref<any>({ totals: {}, byPlatform: [], items: 0, engagementRate: 0 });

const dayOptions = [
  { label: '最近 7 天完成的任务', value: 7 },
  { label: '最近 30 天完成的任务', value: 30 },
  { label: '最近 90 天完成的任务', value: 90 },
];

const latest = computed(() => fmt(summary.value.latestFetchedAt) || '—');

const columns: TableColumn[] = [
  { prop: 'taskId', label: '任务', width: 90 },
  { prop: 'title', label: '内容', minWidth: 200 },
  { prop: 'platform', label: '平台', width: 110, align: 'center' },
  { prop: 'views', label: '播放/阅读', width: 110, align: 'right' },
  { prop: 'likes', label: '点赞', width: 90, align: 'right' },
  { prop: 'comments', label: '评论', width: 90, align: 'right' },
  { prop: 'shares', label: '分享', width: 90, align: 'right' },
  { prop: 'collects', label: '收藏', width: 90, align: 'right' },
  { prop: 'fetchedAt', label: '同步时间', width: 160 },
  { prop: 'stale', label: '状态', width: 100, align: 'center' },
];

function fmt(v?: string | Date | null): string {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function rateOf(p: any): number {
  if (!p?.views) return 0;
  return Number((((p.likes + p.comments + p.shares + p.collects) / p.views) * 100).toFixed(2));
}

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const res: any = await metricsApi.list({ ...q });
  return { list: res.list || [], total: res.total || 0 };
}

async function loadSummary(): Promise<void> {
  try {
    summary.value = await metricsApi.summary({ days: syncDays.value });
  } catch (e: any) {
    toast.error(e?.message || '汇总加载失败');
  }
}

async function onSync(): Promise<void> {
  if (!canSync.value) return;
  syncing.value = true;
  try {
    const res = await metricsApi.sync({ days: syncDays.value, limit: 50 });
    if (res.failed) {
      toast.warning(`同步完成：成功 ${res.success} 条，失败 ${res.failed} 条（${res.failures[0]?.reason || '见明细'}）`);
    } else {
      toast.success(`同步完成：${res.success} 条内容已更新`);
    }
    await Promise.all([loadSummary(), Promise.resolve(tableRef.value?.reload())]);
  } catch (e: any) {
    toast.error(e?.message || '同步失败');
  } finally {
    syncing.value = false;
  }
}

onMounted(loadSummary);
</script>

<style scoped>
.mt {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.mt__bar {
  display: flex;
  align-items: center;
  gap: 10px;
}
.mt__days {
  width: 240px;
}
.mt__tip {
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.mt__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 12px;
}
.mt__empty {
  padding: 16px;
  text-align: center;
  color: var(--ds-text-3);
  font-size: var(--ds-font-sm);
}
.mt__platform {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border-radius: var(--ds-radius-sm);
  font-size: var(--ds-font-sm);
}
.mt__platform:hover {
  background: var(--ds-bg-hover);
}
.mt__meta {
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.mt__num {
  margin-left: auto;
  color: var(--ds-text-2);
  font-size: var(--ds-font-xs);
}
.mt__num + .mt__num {
  margin-left: 0;
}
.mt__title {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.is-warn {
  color: var(--ds-warning);
}
</style>
