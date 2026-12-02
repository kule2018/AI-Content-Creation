<template>
  <div class="trash">
    <DsAlert
      type="info"
      description="删除的素材先进回收站（文件仍保留），可随时恢复；彻底删除会连同对象存储上的所有历史版本文件一起移除，且不可撤销。"
    />

    <BatchBar :count="selectedIds.length" :loading="loading" @clear="clear">
      <DsButton variant="primary" size="sm" :loading="loading" @click="batchRestore">批量恢复</DsButton>
      <DsButton variant="danger" size="sm" :loading="loading" @click="batchPurge">批量彻底删除</DsButton>
    </BatchBar>

    <BaseTable ref="tableRef" :columns="columns" :fetch="fetchData" selection searchable :action-width="150" @selection-change="onSelectionChange">
      <template #col-type="{ row }">
        <DsTag :color="assetTypeColor(row.type)" size="sm">{{ assetTypeLabel(row.type) }}</DsTag>
      </template>
      <template #col-sizeBytes="{ row }">
        <span>{{ formatSize(row.sizeBytes) }}</span>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="onRestore(row)">恢复</DsButton>
          <DsButton variant="text" size="sm" @click="onPurge(row)">彻底删除</DsButton>
        </div>
      </template>
    </BaseTable>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { confirm, useToast, type TableColumn } from '@ds';
import { assetsApi } from '@/api/assets';
import BatchBar from '@/components/BatchBar.vue';
import { useBatch } from '@/composables/useBatch';
import { assetTypeColor, assetTypeLabel, formatSize } from '@/constants/asset';

/** 素材中心 · 回收站：软删素材的恢复与彻底清理。 */

const toast = useToast();
const tableRef = ref<any>(null);
const { selectedIds, loading, onSelectionChange, clear, runBatch } = useBatch(tableRef, () => tableRef.value?.reload());

const columns: TableColumn[] = [
  { prop: 'name', label: '素材', minWidth: 200 },
  { prop: 'type', label: '类型', width: 90, align: 'center' },
  { prop: 'sizeBytes', label: '大小', width: 100, align: 'center' },
  { prop: 'createdBy', label: '创建人', width: 110 },
  { prop: 'updatedAt', label: '删除时间', minWidth: 160 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return assetsApi.list({ page: q.page, pageSize: q.pageSize, keyword: q.keyword, status: 'deleted' });
}

async function onRestore(row: any): Promise<void> {
  try {
    await assetsApi.restore(row.id);
    toast.success('已恢复');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '恢复失败');
  }
}

async function onPurge(row: any): Promise<void> {
  if (!(await confirm(`确认彻底删除素材「${row.name || `#${row.id}`}」？该操作会连同对象存储上的所有历史版本文件一起移除，且不可撤销！`, '彻底删除'))) return;
  try {
    await assetsApi.purge(row.id);
    toast.success('已彻底删除');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}

/** 批量恢复 */
async function batchRestore(): Promise<void> {
  await runBatch({
    title: '批量恢复',
    message: `确认将选中的 ${selectedIds.value.length} 个素材从回收站恢复到素材库？`,
    action: (ids) => assetsApi.batchRestore(ids),
  });
}

/** 批量彻底删除（不可撤销） */
async function batchPurge(): Promise<void> {
  await runBatch({
    title: '批量彻底删除',
    message: `确认彻底删除选中的 ${selectedIds.value.length} 个素材？该操作会连同对象存储上的所有历史版本文件一起移除，且不可撤销！`,
    action: (ids) => assetsApi.batchPurge(ids),
  });
}
</script>

<style scoped>
.trash {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ops {
  display: flex;
  gap: 2px;
}
</style>
