<template>
  <div class="cp">
    <div class="cp__bar">
      <DsSelect v-model="range" :options="RANGE_OPTIONS" />
      <div class="cp__bar-right">
        <DsButton variant="default" size="sm" :loading="exporting" @click="onExport('csv')">导出 CSV</DsButton>
        <DsButton variant="default" size="sm" :loading="exporting" @click="onExport('json')">导出 JSON</DsButton>
        <IconButton icon="Refresh" title="刷新" @click="reloadAll" />
      </div>
    </div>

    <Panel title="内容数据回流（选题 → 创作 → 发布 → 复盘）">
      <template #extra>
        <span class="cp__cnt">共 {{ total }} 条内容</span>
      </template>

      <div class="cp__totals">
        <span>总播放 <b>{{ totals.views }}</b></span>
        <span>总互动 <b>{{ totals.interactions }}</b></span>
        <span>互动率 <b>{{ engagementRate }}%</b></span>
        <span>线索 <b>{{ totals.leads }}</b></span>
        <span>发布任务 <b>{{ totals.tasks }}</b></span>
      </div>

      <BaseTable ref="tblRef" :columns="columns" :fetch="fetchData" :action-width="0">
        <template #col-platforms="{ row }">
          <span>{{ (row.platforms || []).map(platformLabel).join(' / ') || '—' }}</span>
        </template>
        <template #col-engagementRate="{ row }">
          <DsTag :color="row.engagementRate >= 5 ? 'success' : 'neutral'" size="sm">{{ row.engagementRate }}%</DsTag>
        </template>
      </BaseTable>
      <p class="cp__hint">
        数据来自平台开放接口回填（publish_metrics）按内容聚合；线索数按 leads.sourceContentId 归因，形成「选题→创作→发布→复盘」闭环。
      </p>
    </Panel>

    <Panel title="按选题复盘">
      <BaseTable ref="topicRef" :columns="topicColumns" :fetch="fetchTopic" :action-width="0" />
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useToast, DsButton, type TableColumn } from '@ds';
import { analyticsApi } from '@/api/analytics';
import { platformLabel } from '@/constants/platform';

/** 数据复盘：内容数据回流（按内容 / 选题聚合发布结果）。 */
const toast = useToast();
const tblRef = ref<any>(null);
const topicRef = ref<any>(null);
const range = ref(30);
const total = ref(0);
const totals = ref<any>({ contents: 0, tasks: 0, views: 0, interactions: 0, leads: 0 });
const engagementRate = ref(0);
const exporting = ref(false);

function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function onExport(format: 'csv' | 'json'): Promise<void> {
  exporting.value = true;
  try {
    const data: any = await analyticsApi.contentPerformanceExport(format, range.value);
    let content: string;
    if (typeof Blob !== 'undefined' && data instanceof Blob) content = await data.text();
    else content = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    download(`内容回流.${format}`, content, format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json');
    toast.success('已开始下载');
  } catch (e: any) {
    toast.error(e?.message || '导出失败');
  } finally {
    exporting.value = false;
  }
}

const RANGE_OPTIONS = [
  { label: '近 7 天', value: 7 },
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 },
];

const columns: TableColumn[] = [
  { prop: 'title', label: '内容标题', minWidth: 220 },
  { prop: 'topic', label: '选题', width: 120 },
  { prop: 'platforms', label: '发布平台', minWidth: 140 },
  { prop: 'tasks', label: '发布数', width: 90, align: 'center' },
  { prop: 'views', label: '播放/阅读', width: 110, align: 'center' },
  { prop: 'likes', label: '点赞', width: 90, align: 'center' },
  { prop: 'comments', label: '评论', width: 90, align: 'center' },
  { prop: 'shares', label: '转发', width: 90, align: 'center' },
  { prop: 'collects', label: '收藏', width: 90, align: 'center' },
  { prop: 'engagementRate', label: '互动率', width: 100, align: 'center' },
  { prop: 'leads', label: '线索', width: 90, align: 'center' },
  { prop: 'lastFetchedAt', label: '最近回填', width: 160 },
];

const topicColumns: TableColumn[] = [
  { prop: 'topic', label: '选题', minWidth: 160 },
  { prop: 'contents', label: '内容数', width: 100, align: 'center' },
  { prop: 'views', label: '播放/阅读', width: 120, align: 'center' },
  { prop: 'interactions', label: '互动', width: 100, align: 'center' },
  { prop: 'leads', label: '线索', width: 100, align: 'center' },
];

async function fetchData(): Promise<{ list: any[]; total: number }> {
  try {
    const res: any = await analyticsApi.contentPerformance(range.value);
    total.value = res.items ?? res.list?.length ?? 0;
    totals.value = res.totals || totals.value;
    engagementRate.value = res.engagementRate || 0;
    return { list: res.list || [], total: total.value };
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
    return { list: [], total: 0 };
  }
}

async function fetchTopic(): Promise<{ list: any[]; total: number }> {
  try {
    const res: any = await analyticsApi.contentPerformance(range.value);
    const list = res.byTopic || [];
    return { list, total: list.length };
  } catch {
    return { list: [], total: 0 };
  }
}

function reloadAll(): void {
  tblRef.value?.reload?.();
  topicRef.value?.reload?.();
}

// 切换时间范围后刷新两张表
watch(range, () => reloadAll());
onMounted(reloadAll);
</script>

<style scoped>
.cp {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.cp__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.cp__bar > *:first-child {
  width: 160px;
}
.cp__bar-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cp__cnt {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
  margin-right: 4px;
}
.cp__totals {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  margin-bottom: 12px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-3);
}
.cp__totals b {
  color: var(--ds-text-1);
  margin-left: 4px;
}
.cp__hint {
  margin: 12px 0 0;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
  line-height: 1.7;
}
</style>
