<template>
  <div class="adapt">
    <DsAlert
      type="warning"
      description="适配请求会登记规格（比例 / 码率 / 封面候选），真实转码由 Worker 执行；转码完成后回写 platformReady，发布任务只会选取已适配的素材。"
    />

    <BaseTable ref="tableRef" :columns="columns" :fetch="fetchData" searchable :action-width="110">
      <template #col-type="{ row }">
        <DsTag :color="assetTypeColor(row.type)" size="sm">{{ assetTypeLabel(row.type) }}</DsTag>
      </template>
      <template #col-ready="{ row }">
        <div class="ready">
          <DsTag v-for="p in readyPlatforms(row)" :key="p" color="success" size="sm">
            {{ platformLabel(p) }}
          </DsTag>
          <span v-if="!readyPlatforms(row).length">未适配</span>
        </div>
      </template>
      <template #col-pending="{ row }">
        <div class="ready">
          <DsTag v-for="p in pendingPlatforms(row)" :key="p" color="warning" size="sm">
            {{ platformLabel(p) }} 处理中
          </DsTag>
          <span v-if="!pendingPlatforms(row).length">—</span>
        </div>
      </template>
      <template #action="{ row }">
        <DsButton variant="text" size="sm" @click="openAdapt(row)">生成适配</DsButton>
      </template>
    </BaseTable>

    <BaseDrawer v-model:visible="drawer" :title="`平台适配 · ${current?.name || ''}`" size="520px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top" />
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">提交适配</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { assetsApi } from '@/api/assets';
import { ADAPT_PLATFORMS, assetTypeColor, assetTypeLabel, RATIO_OPTIONS } from '@/constants/asset';
import { platformLabel } from '@/constants/platform';

/** 素材中心 · 平台适配：按目标平台提交裁剪比例、码率与封面候选。 */

const toast = useToast();
const tableRef = ref<any>(null);
const formRef = ref<any>(null);
const drawer = ref(false);
const saving = ref(false);
const current = ref<any>(null);

const columns: TableColumn[] = [
  { prop: 'name', label: '素材', minWidth: 200 },
  { prop: 'type', label: '类型', width: 90, align: 'center' },
  { prop: 'ready', label: '已适配平台', minWidth: 200 },
  { prop: 'pending', label: '处理中', minWidth: 200 },
];

const form = reactive<Record<string, any>>({
  platform: 'douyin',
  ratio: '9:16',
  bitrateKbps: 4000,
  generateCover: true,
});

const fields = [
  { prop: 'platform', label: '目标平台', type: 'select', required: true, span: 12, options: ADAPT_PLATFORMS },
  { prop: 'ratio', label: '裁剪比例', type: 'select', span: 12, options: RATIO_OPTIONS },
  { prop: 'bitrateKbps', label: '目标码率（kbps）', type: 'number', span: 12 },
  { prop: 'generateCover', label: '同时生成封面候选', type: 'switch', span: 12 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return assetsApi.list({ page: q.page, pageSize: q.pageSize, keyword: q.keyword });
}

function readyPlatforms(row: any): string[] {
  return Object.entries(row.platformReady || {})
    .filter(([, v]) => v)
    .map(([k]) => k);
}

function pendingPlatforms(row: any): string[] {
  return Object.entries(row.metadata?.adaptations || {})
    .filter(([, v]: any) => v?.status === 'pending')
    .map(([k]) => k);
}

function openAdapt(row: any): void {
  current.value = row;
  drawer.value = true;
}

async function onSave(): Promise<void> {
  saving.value = true;
  try {
    await assetsApi.adapt(current.value.id, { ...form });
    toast.success('适配请求已提交');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '提交失败');
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.adapt {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ready {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
