<template>
  <div class="gen">
    <DsAlert
      type="info"
      description="AI 生成任务产出的素材自动入库，不被后处理丢弃；可通过来源任务 ID 回溯到生成任务与模型，每次替换都留版本快照。"
    />

    <BaseTable ref="tableRef" :columns="columns" :fetch="fetchData" searchable exportable :action-width="150">
      <template #col-type="{ row }">
        <DsTag :color="assetTypeColor(row.type)" size="sm">{{ assetTypeLabel(row.type) }}</DsTag>
      </template>
      <template #col-sizeBytes="{ row }">
        <span>{{ formatSize(row.sizeBytes) }}</span>
      </template>
      <template #col-modelName="{ row }">
        <span>{{ row.modelName || '—' }}</span>
      </template>
      <template #col-sourceTaskId="{ row }">
        <span class="mono">{{ row.sourceTaskId ? `#${row.sourceTaskId}` : '—' }}</span>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="openPreview(row)">预览</DsButton>
          <DsButton variant="text" size="sm" @click="openVersions(row)">版本</DsButton>
        </div>
      </template>
    </BaseTable>

    <BaseDrawer v-model:visible="previewOpen" :title="`预览 · ${current?.name || ''}`" size="640px">
      <AssetPreview v-if="current" :row="current" />
    </BaseDrawer>

    <BaseDrawer v-model:visible="verOpen" :title="`版本历史 · ${current?.name || ''}`" size="560px">
      <div class="vers">
        <div v-for="v in versions" :key="v.id" class="vers__item">
          <div class="vers__head">
            <b>v{{ v.version }}</b>
            <span class="vers__meta">{{ v.changeNote || '—' }} · {{ formatSize(v.sizeBytes) }}</span>
            <DsButton variant="text" size="sm" @click="onRollback(v)">回滚</DsButton>
          </div>
        </div>
        <EmptyState v-if="!versions.length" text="暂无版本记录" size="sm" />
      </div>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { assetsApi } from '@/api/assets';
import AssetPreview from './AssetPreview.vue';
import { assetTypeColor, assetTypeLabel, formatSize } from '@/constants/asset';

/** 素材中心 · AI 生成结果：只看 source=ai 的素材，可回溯任务与版本。 */

const toast = useToast();
const tableRef = ref<any>(null);

const previewOpen = ref(false);
const verOpen = ref(false);
const current = ref<any>(null);
const versions = ref<any[]>([]);

const columns: TableColumn[] = [
  { prop: 'name', label: '素材', minWidth: 200 },
  { prop: 'type', label: '类型', width: 90, align: 'center' },
  { prop: 'modelName', label: '生成模型', minWidth: 160 },
  { prop: 'sourceTaskId', label: '来源任务', width: 110, align: 'center' },
  { prop: 'sizeBytes', label: '大小', width: 100, align: 'center' },
  { prop: 'createdBy', label: '创建人', width: 110 },
  { prop: 'createdAt', label: '生成时间', minWidth: 160 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return assetsApi.list({ page: q.page, pageSize: q.pageSize, keyword: q.keyword, source: 'ai' });
}

function openPreview(row: any): void {
  current.value = row;
  previewOpen.value = true;
}

async function openVersions(row: any): Promise<void> {
  current.value = row;
  verOpen.value = true;
  try {
    versions.value = await assetsApi.versions(row.id);
  } catch (e: any) {
    toast.error(e?.message || '版本加载失败');
  }
}

async function onRollback(v: any): Promise<void> {
  try {
    await assetsApi.rollback(current.value.id, v.id);
    toast.success(`已回滚到 v${v.version}`);
    verOpen.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '回滚失败');
  }
}
</script>

<style scoped>
.gen {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ds-font-xs);
}
.ops {
  display: flex;
  gap: 2px;
}
.vers {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.vers__item {
  padding: 10px 12px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
}
.vers__head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.vers__meta {
  flex: 1;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
</style>
