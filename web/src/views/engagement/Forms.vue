<template>
  <div class="forms">
    <div class="forms__stats">
      <StatCard title="启用表单" :value="summary.active" icon="Form" color="#4d6bfe" />
      <StatCard title="累计留资" :value="summary.leads" icon="Star" color="#17a673" />
    </div>

    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      add-btn
      add-text="新建表单"
      searchable
      :action-width="220"
      @add="openCreate"
    >
      <template #col-status="{ row }">
        <DsTag :color="row.status === 'active' ? 'success' : 'neutral'" size="sm">
          {{ row.status === 'active' ? '启用' : '停用' }}
        </DsTag>
      </template>
      <template #col-fields="{ row }">
        <span class="mono">{{ parseFields(row.fields).length }} 个字段</span>
      </template>
      <template #col-utm="{ row }">
        <span class="mono">{{ [row.utmSource, row.utmMedium, row.utmCampaign].filter(Boolean).join(' / ') || '—' }}</span>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="copyLink(row)">复制链接</DsButton>
          <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
          <DsButton variant="text" size="sm" @click="onRemove(row)">删除</DsButton>
        </div>
      </template>
    </BaseTable>

    <BaseDrawer v-model:visible="drawer" :title="editing ? `编辑表单 · #${editing.id}` : '新建获客表单'" size="560px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top" />
      <div class="ai-gen">
        <div class="ai-gen__head">
          <span class="ai-gen__badge">AI</span> 智能生成字段
          <span class="ai-gen__hint">填写业务描述，保存时由 AI 自动设计高转化留资字段与引导文案</span>
        </div>
        <DsInput v-model="form.businessDesc" type="textarea" placeholder="如：面向母婴人群的早教课试听预约，希望收集手机号与宝宝月龄" />
      </div>
      <div v-if="previewFields.length" class="field-preview">
        <div class="field-preview__title">字段预览</div>
        <DsTag v-for="f in previewFields" :key="f.name" color="brand" size="sm">
          {{ f.label }}{{ f.required ? ' *' : '' }}
        </DsTag>
      </div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { confirm, useToast, type TableColumn } from '@ds';
import { engagementApi } from '@/api/engagement';
import StatCard from '@/components/StatCard.vue';

const toast = useToast();
const tableRef = ref<any>(null);
const drawer = ref(false);
const saving = ref(false);
const editing = ref<any>(null);
const form = reactive<Record<string, any>>({
  title: '',
  description: '',
  businessDesc: '',
  utmSource: '',
  utmMedium: '',
  utmCampaign: '',
  landingUrl: '',
  fields: [],
});
const summary = reactive({ active: 0, leads: 0 });

const columns: TableColumn[] = [
  { prop: 'formKey', label: '表单 Key', width: 130 },
  { prop: 'title', label: '标题', minWidth: 180 },
  { prop: 'fields', label: '字段', width: 120, align: 'center' },
  { prop: 'utm', label: 'UTM 渠道', minWidth: 180 },
  { prop: 'status', label: '状态', width: 90, align: 'center' },
  { prop: 'createdAt', label: '创建时间', minWidth: 160 },
];

function parseFields(f: any): any[] {
  if (Array.isArray(f)) return f;
  try {
    const v = JSON.parse(f);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const previewFields = computed(() => parseFields(form.fields));

const fields = computed(() => [
  { prop: 'title', label: '表单标题', type: 'input', span: 24 },
  { prop: 'description', label: '引导文案', type: 'textarea', span: 24 },
  { prop: 'utmSource', label: 'UTM 来源', type: 'input', span: 8 },
  { prop: 'utmMedium', label: 'UTM 媒介', type: 'input', span: 8 },
  { prop: 'utmCampaign', label: 'UTM 活动', type: 'input', span: 8 },
  { prop: 'landingUrl', label: '落地页 URL', type: 'input', span: 24 },
]);

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const res: any = await engagementApi.listForms({ page: q.page, pageSize: q.pageSize, keyword: q.keyword });
  const list = res.list || [];
  summary.active = list.filter((f: any) => f.status === 'active').length;
  return { list, total: res.total ?? list.length };
}

function openCreate(): void {
  editing.value = null;
  Object.assign(form, {
    title: '', description: '', businessDesc: '', utmSource: '', utmMedium: '', utmCampaign: '', landingUrl: '', fields: [],
  });
  drawer.value = true;
}

function openEdit(row: any): void {
  editing.value = row;
  Object.assign(form, {
    title: row.title || '',
    description: row.description || '',
    businessDesc: '',
    utmSource: row.utmSource || '',
    utmMedium: row.utmMedium || '',
    utmCampaign: row.utmCampaign || '',
    landingUrl: row.landingUrl || '',
    fields: parseFields(row.fields),
  });
  drawer.value = true;
}

async function onSave(): Promise<void> {
  saving.value = true;
  try {
    const payload = {
      title: form.title,
      description: form.description,
      businessDesc: form.businessDesc || undefined,
      utmSource: form.utmSource || undefined,
      utmMedium: form.utmMedium || undefined,
      utmCampaign: form.utmCampaign || undefined,
      landingUrl: form.landingUrl || undefined,
      fields: form.fields && form.fields.length ? form.fields : undefined,
    };
    if (editing.value) {
      await engagementApi.updateForm(editing.value.id, payload);
    } else {
      await engagementApi.createForm(payload);
    }
    toast.success('保存成功');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onRemove(row: any): Promise<void> {
  if (!(await confirm(`确认删除留资表单「${row.name || `#${row.id}`}」？删除后其公开链接将失效。`, '删除表单'))) return;
  try {
    await engagementApi.removeForm(row.id);
    toast.success(`表单 #${row.id} 已删除`);
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}

async function copyLink(row: any): Promise<void> {
  const link = `${location.origin}/embed/form/${row.formKey}`;
  try {
    await navigator.clipboard.writeText(link);
    toast.success('提交链接已复制：' + link);
  } catch {
    toast.info('提交链接：' + link);
  }
}
</script>

<style scoped>
.forms {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.forms__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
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
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.ai-gen {
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px dashed #c7d0ff;
  border-radius: 12px;
  background: rgba(77, 107, 254, 0.04);
}
.ai-gen__head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  margin-bottom: 8px;
}
.ai-gen__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: #4d6bfe;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
}
.ai-gen__hint {
  font-weight: 400;
  color: #6b7280;
  font-size: 12px;
}
.field-preview {
  margin-top: 12px;
}
.field-preview__title {
  font-size: 13px;
  color: #4b5563;
  margin-bottom: 6px;
}
.field-preview :deep(.ds-tag),
.field-preview > * {
  margin-right: 6px;
}
</style>
