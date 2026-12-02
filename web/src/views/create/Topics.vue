<template>
  <div class="topics">
    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      searchable
      :action-width="160"
      @search="reload"
    >
      <template #extra>
        <DsButton variant="default" size="sm" @click="openImport">抓取热点选题</DsButton>
        <DsButton variant="primary" size="sm" @click="openCreate">新建选题</DsButton>
      </template>
      <template #col-status="{ row }">
        <DsTag :color="row.status === 'active' ? 'success' : 'neutral'" size="sm">
          {{ row.status === 'active' ? '启用' : '归档' }}
        </DsTag>
      </template>
      <template #col-hotScore="{ row }">
        <span :class="{ 'is-hot': (row.hotScore || 0) >= 85 }">{{ row.hotScore ?? '—' }}</span>
      </template>
      <template #col-tags="{ row }">
        <DsTag v-for="t in row.tags || []" :key="t" size="sm" color="brand">{{ t }}</DsTag>
      </template>
      <template #col-platform="{ row }">
        <DsTag v-if="row.platform" :color="platformColor(row.platform)" size="sm">{{ platformLabel(row.platform) }}</DsTag>
        <span v-else>—</span>
      </template>
      <template #action="{ row }">
        <DsButton variant="text" size="sm" @click="adopt(row)">采纳成草稿</DsButton>
        <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
      </template>
    </BaseTable>

    <BaseDrawer v-model:visible="drawer" :title="editing ? '编辑选题' : '新建选题'" size="560px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top">
        <template #field-tags>
          <DsInput v-model="tagsText" placeholder="逗号分隔，如 家居, 收纳" />
        </template>
      </BaseForm>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <BaseDialog v-model:visible="importOpen" title="抓取热点选题" @confirm="onImport" :confirm-loading="importing">
      <BaseForm v-model="importForm" :fields="importFields" label-position="top" />
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { topicsApi } from '@/api/topics';
import { PLATFORM_OPTIONS, platformColor, platformLabel } from '@/constants/platform';

/** 选题库：手动沉淀 + 热点抓取，采纳后生成内容草稿进入创作台。 */
const toast = useToast();
const tableRef = ref<any>(null);
const formRef = ref<any>(null);
const drawer = ref(false);
const saving = ref(false);
const editing = ref<number | null>(null);

const importOpen = ref(false);
const importing = ref(false);
const importForm = reactive<Record<string, any>>({ platform: 'douyin', days: 7, limit: 10 });
const importFields = [
  { prop: 'platform', label: '平台', type: 'select', options: PLATFORM_OPTIONS, span: 24 },
  { prop: 'days', label: '近 N 天', type: 'number', span: 12 },
  { prop: 'limit', label: '抓取条数', type: 'number', span: 12 },
];

const form = reactive<Record<string, any>>({
  title: '',
  description: '',
  tags: [],
  source: 'manual',
  hotScore: 0,
  platform: '',
  status: 'active',
  note: '',
});
const tagsText = ref('');
const fields = [
  { prop: 'title', label: '选题标题', span: 24 },
  { prop: 'description', label: '说明', type: 'textarea', span: 24 },
  { prop: 'tags', label: '标签', span: 12 },
  { prop: 'platform', label: '目标平台', type: 'select', options: PLATFORM_OPTIONS, span: 12 },
  { prop: 'hotScore', label: '热度分', type: 'number', span: 12 },
  { prop: 'status', label: '状态', type: 'select', options: [{ label: '启用', value: 'active' }, { label: '归档', value: 'archived' }], span: 12 },
  { prop: 'note', label: '备注', type: 'textarea', span: 24 },
];

const columns: TableColumn[] = [
  { prop: 'title', label: '选题', minWidth: 220 },
  { prop: 'tags', label: '标签', width: 180 },
  { prop: 'platform', label: '平台', width: 100, align: 'center' },
  { prop: 'hotScore', label: '热度', width: 90, align: 'center' },
  { prop: 'status', label: '状态', width: 90, align: 'center' },
  { prop: 'note', label: '备注', minWidth: 160 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const res: any = await topicsApi.list({ page: q.page, pageSize: q.pageSize, keyword: q.keyword });
  return { list: res.list || [], total: res.total || 0 };
}
function reload(): void {
  tableRef.value?.reload();
}

function resetForm(): void {
  Object.assign(form, {
    title: '',
    description: '',
    tags: [],
    source: 'manual',
    hotScore: 0,
    platform: '',
    status: 'active',
    note: '',
  });
  tagsText.value = '';
}
function openCreate(): void {
  editing.value = null;
  resetForm();
  drawer.value = true;
}
function openEdit(row: any): void {
  editing.value = row.id;
  Object.assign(form, { ...row, tags: row.tags || [] });
  tagsText.value = (row.tags || []).join(', ');
  drawer.value = true;
}
async function onSave(): Promise<void> {
  if (!form.title.trim()) {
    toast.error('请填写选题标题');
    return;
  }
  form.tags = tagsText.value
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean);
  saving.value = true;
  try {
    if (editing.value) await topicsApi.update(editing.value, { ...form });
    else await topicsApi.create({ ...form });
    toast.success('已保存');
    drawer.value = false;
    reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function adopt(row: any): Promise<void> {
  try {
    await topicsApi.adopt(row.id);
    toast.success(`「${row.title}」已采纳，草稿进入创作台`);
  } catch (e: any) {
    toast.error(e?.message || '采纳失败');
  }
}

function openImport(): void {
  importOpen.value = true;
}
async function onImport(): Promise<void> {
  importing.value = true;
  try {
    const res: any = await topicsApi.importHot({ ...importForm });
    toast.success(`已抓取 ${res.imported} 条热点选题`);
    importOpen.value = false;
    reload();
  } catch (e: any) {
    toast.error(e?.message || '抓取失败');
  } finally {
    importing.value = false;
  }
}
</script>

<style scoped>
.topics {
  display: flex;
  flex-direction: column;
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.is-hot {
  color: #e5484d;
  font-weight: 600;
}
</style>
