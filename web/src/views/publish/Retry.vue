<template>
  <div class="retry">
    <DsAlert
      type="warning"
      description="失败任务按指数退避自动重试（5s → 15s → 45s…），达到最大次数后转为「人工介入」。这里可勾选批量重投，或查看失败原因分布。"
    />

    <div class="retry__stats">
      <StatCard title="失败重试中" :value="byStatus.failed || 0" icon="Refresh" color="#e8933a" />
      <StatCard title="待人工介入" :value="byStatus.manual || 0" icon="Warning" color="#e5484d" />
      <StatCard title="总体成功率" :value="`${stats.successRate ?? 0}%`" icon="CheckCircle" color="#17a673" />
    </div>

    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      selection
      searchable
      :action-width="90"
    >
      <template #toolbar>
        <DsButton variant="default" size="md" :loading="batching" @click="onBatchRetry">批量重投选中</DsButton>
      </template>
      <template #col-platform="{ row }">
        <DsTag :color="platformColor(row.platform)" size="sm">{{ platformLabel(row.platform) }}</DsTag>
      </template>
      <template #col-status="{ row }">
        <DsTag :color="taskStatusColor(row.status)" size="sm">{{ taskStatusLabel(row.status) }}</DsTag>
      </template>
      <template #col-errorCode="{ row }">
        <span class="mono">{{ row.errorCode || '—' }}</span>
      </template>
      <template #action="{ row }">
        <DsButton variant="text" size="sm" @click="onRetry(row)">重投</DsButton>
      </template>
    </BaseTable>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { publishApi, taskStatusColor, taskStatusLabel } from '@/api/publish';
import { platformColor, platformLabel } from '@/constants/platform';

/** 失败重试：集中处理 failed / manual 任务，支持批量重投。 */

const toast = useToast();
const tableRef = ref<any>(null);
const batching = ref(false);
const byStatus = reactive<Record<string, number>>({});
const stats = reactive<any>({ successRate: null });

const columns: TableColumn[] = [
  { prop: 'title', label: '任务', minWidth: 200 },
  { prop: 'platform', label: '平台', width: 110, align: 'center' },
  { prop: 'status', label: '状态', width: 130, align: 'center' },
  { prop: 'errorCode', label: '错误码', width: 150 },
  { prop: 'retryCount', label: '已重试', width: 90, align: 'center' },
  { prop: 'errorMessage', label: '失败原因', minWidth: 240 },
  { prop: 'updatedAt', label: '更新时间', minWidth: 160 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const [failedRes, manualRes] = await Promise.all([
    publishApi.list({ page: 1, pageSize: 200, status: 'failed', keyword: q.keyword }),
    publishApi.list({ page: 1, pageSize: 200, status: 'manual', keyword: q.keyword }),
  ]);
  const list = [...(failedRes.list || []), ...(manualRes.list || [])];
  return { list, total: list.length };
}

async function loadStats(): Promise<void> {
  try {
    const s = await publishApi.stats();
    Object.assign(byStatus, s.byStatus || {});
    Object.assign(stats, s);
  } catch (e: any) {
    toast.error(e?.message || '统计加载失败');
  }
}

onMounted(loadStats);

async function onRetry(row: any): Promise<void> {
  try {
    await publishApi.retry(row.id);
    toast.success(`任务 #${row.id} 已重新入队`);
    tableRef.value?.reload();
    void loadStats();
  } catch (e: any) {
    toast.error(e?.message || '重投失败');
  }
}

async function onBatchRetry(): Promise<void> {
  const selected = tableRef.value?.getSelection?.() || [];
  if (!selected.length) {
    toast.error('请先勾选要重投的任务');
    return;
  }
  batching.value = true;
  try {
    const res: any[] = await publishApi.batchRetry(selected.map((r: any) => r.id));
    const okCount = res.filter((r) => r.ok).length;
    toast.success(`已重投 ${okCount} 条，失败 ${res.length - okCount} 条`);
    tableRef.value?.reload();
    void loadStats();
  } catch (e: any) {
    toast.error(e?.message || '批量重投失败');
  } finally {
    batching.value = false;
  }
}
</script>

<style scoped>
.retry {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.retry__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ds-font-xs);
}
</style>
