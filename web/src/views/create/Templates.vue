<template>
  <div class="tpl">
    <DsAlert
      type="info"
      description="创作台的提示词全部来自「AI 能力 / Prompt 模板」。模板支持场景化分类、变量声明、版本快照与回滚，本页是只读速览入口。"
    />

    <BaseTable ref="tableRef" :columns="columns" :fetch="fetchData" searchable :action-width="150">
      <template #search>
        <div class="filters">
          <DsSelect v-model="filterScene" :options="sceneOptions" />
        </div>
      </template>
      <template #col-scene="{ row }">
        <DsTag color="brand" size="sm">{{ sceneLabel(row.scene) }}</DsTag>
      </template>
      <template #col-variables="{ row }">
        <div class="tpl__tags">
          <DsTag v-for="v in row.variables || []" :key="v.key" size="sm">{{ v.key }}</DsTag>
          <span v-if="!(row.variables || []).length">—</span>
        </div>
      </template>
      <template #col-status="{ row }">
        <DsTag :color="statusColor(row.status)" size="sm">{{ statusLabel(row.status) }}</DsTag>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="useIt(row)">用于创作</DsButton>
          <DsButton variant="text" size="sm" @click="goEdit">去编辑</DsButton>
        </div>
      </template>
    </BaseTable>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useToast, type TableColumn } from '@ds';
import { promptApi } from '@/api/prompt';

/** 模板库：只读速览 Prompt 模板，编辑统一在「AI 能力 / Prompt 模板」。 */

const toast = useToast();
const router = useRouter();
const tableRef = ref<any>(null);
const filterScene = ref('');

const sceneOptions = [
  { label: '全部场景', value: '' },
  { label: '标题', value: 'title' },
  { label: '正文', value: 'body' },
  { label: '话题标签', value: 'tags' },
  { label: '视频脚本', value: 'video' },
  { label: '评论回复', value: 'comment_reply' },
  { label: '私信留资', value: 'lead_reply' },
];

const columns: TableColumn[] = [
  { prop: 'name', label: '模板名称', minWidth: 180 },
  { prop: 'code', label: '编码', minWidth: 170 },
  { prop: 'scene', label: '场景', width: 110, align: 'center' },
  { prop: 'platform', label: '平台', width: 110, align: 'center' },
  { prop: 'variables', label: '变量', minWidth: 220 },
  { prop: 'version', label: '版本', width: 80, align: 'center' },
  { prop: 'status', label: '状态', width: 100, align: 'center' },
];

function sceneLabel(v: string): string {
  return sceneOptions.find((o) => o.value === v)?.label || v || '—';
}
function statusLabel(v: string): string {
  return { draft: '草稿', published: '已发布', archived: '已归档' }[v] || v || '—';
}
function statusColor(v: string): string {
  return { draft: 'neutral', published: 'success', archived: 'warning' }[v] || 'neutral';
}

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return promptApi.list({ page: q.page, pageSize: q.pageSize, keyword: q.keyword, scene: filterScene.value || undefined });
}

watch(filterScene, () => tableRef.value?.reload());

function useIt(row: any): void {
  router.push(`/create/content?templateId=${row.id}`);
}

function goEdit(): void {
  router.push('/ai/prompts');
}
</script>

<style scoped>
.tpl {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.filters > * {
  width: 160px;
}
.tpl__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.ops {
  display: flex;
  gap: 2px;
}
</style>
