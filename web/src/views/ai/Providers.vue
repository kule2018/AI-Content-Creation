<template>
  <div class="providers">
    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      add-btn
      add-text="新增服务商"
      searchable
      exportable
      @add="openCreate"
    >
      <template #col-type="{ row }">
        <DsTag :color="typeColor(row.type)" size="sm">{{ typeLabel(row.type) }}</DsTag>
      </template>
      <template #col-hasKey="{ row }">
        <DsTag :color="row.hasKey ? 'success' : 'warning'" size="sm">{{ row.hasKey ? '已配置' : '未配置' }}</DsTag>
      </template>
      <template #col-status="{ row }">
        <DsTag :color="row.status === 'active' ? 'success' : 'neutral'" size="sm">
          {{ row.status === 'active' ? '启用' : '停用' }}
        </DsTag>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="onTest(row)">连通性测试</DsButton>
          <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
          <DsButton variant="text" size="sm" @click="onRemove(row)">删除</DsButton>
        </div>
      </template>
    </BaseTable>

    <BaseDrawer v-model:visible="drawer" :title="editing ? '编辑服务商' : '新增服务商'" size="560px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top" />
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
import { aiApi } from '@/api/ai';

/**
 * AI 服务商（渠道）管理。
 * API Key 只在提交时以明文上行一次，服务端加密落库，列表接口只回传 hasKey 标记。
 */

const toast = useToast();
const tableRef = ref<any>(null);
const formRef = ref<any>(null);
const drawer = ref(false);
const saving = ref(false);
const editing = ref<any>(null);

const columns: TableColumn[] = [
  { prop: 'name', label: '名称', minWidth: 160 },
  { prop: 'type', label: '协议', width: 110 },
  { prop: 'baseUrl', label: '接口地址', minWidth: 260 },
  { prop: 'hasKey', label: '密钥', width: 90, align: 'center' },
  { prop: 'modelCount', label: '模型数', width: 90, align: 'center' },
  { prop: 'status', label: '状态', width: 90, align: 'center' },
  { prop: 'remark', label: '备注', minWidth: 160 },
];

const form = reactive<Record<string, any>>({
  name: '',
  type: 'openai',
  baseUrl: '',
  apiKey: '',
  status: 'active',
  remark: '',
});

const fields = computed(() => [
  { prop: 'name', label: '名称', type: 'input', required: true, span: 12, placeholder: '如：OpenAI 官方' },
  {
    prop: 'type',
    label: '协议',
    type: 'select',
    required: true,
    span: 12,
    options: [
      { label: 'OpenAI 兼容', value: 'openai' },
      { label: 'Anthropic', value: 'anthropic' },
      { label: '自定义', value: 'custom' },
    ],
  },
  { prop: 'baseUrl', label: '接口地址', type: 'input', required: true, span: 24, placeholder: 'https://api.openai.com/v1' },
  {
    prop: 'apiKey',
    label: editing.value ? 'API Key（留空表示不修改）' : 'API Key',
    type: 'input',
    required: !editing.value,
    span: 24,
    placeholder: '服务端 AES-256 加密后存储，不会回显',
  },
  {
    prop: 'status',
    label: '状态',
    type: 'select',
    span: 12,
    options: [
      { label: '启用', value: 'active' },
      { label: '停用', value: 'disabled' },
    ],
  },
  { prop: 'remark', label: '备注', type: 'textarea', span: 24 },
]);

function typeLabel(type: string): string {
  return { openai: 'OpenAI 兼容', anthropic: 'Anthropic', custom: '自定义' }[type] || type;
}
function typeColor(type: string): string {
  return { openai: 'brand', anthropic: 'warning', custom: 'neutral' }[type] || 'neutral';
}

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const rows: any[] = await aiApi.listProviders();
  const kw = (q?.keyword || '').trim();
  const list = kw ? rows.filter((r) => `${r.name}${r.baseUrl}${r.remark || ''}`.includes(kw)) : rows;
  return { list, total: list.length };
}

function openCreate(): void {
  editing.value = null;
  Object.assign(form, { name: '', type: 'openai', baseUrl: '', apiKey: '', status: 'active', remark: '' });
  drawer.value = true;
}

function openEdit(row: any): void {
  editing.value = row;
  Object.assign(form, {
    name: row.name,
    type: row.type,
    baseUrl: row.baseUrl,
    apiKey: '',
    status: row.status,
    remark: row.remark || '',
  });
  drawer.value = true;
}

async function onSave(): Promise<void> {
  try {
    await formRef.value.validate();
  } catch {
    toast.error('请填写必填项');
    return;
  }
  saving.value = true;
  try {
    const payload = { ...form };
    if (editing.value && !payload.apiKey) delete payload.apiKey;
    if (editing.value) await aiApi.updateProvider(editing.value.id, payload);
    else await aiApi.createProvider(payload);
    toast.success('保存成功');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onTest(row: any): Promise<void> {
  try {
    const res = await aiApi.testProvider(row.id);
    if (res?.ok) toast.success(`${row.name} 连通正常（${res.latencyMs}ms）`);
    else toast.error(`${row.name} 连接失败：${res?.message}`);
  } catch (e: any) {
    toast.error(e?.message || '测试失败');
  }
}

async function onRemove(row: any): Promise<void> {
  if (!(await confirm(`确认删除模型供应商「${row.name || `#${row.id}`}」？删除后基于该供应商的模型将不可用。`, '删除供应商'))) return;
  try {
    await aiApi.removeProvider(row.id);
    toast.success('已删除');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}
</script>

<style scoped>
.providers {
  display: flex;
  flex-direction: column;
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
</style>
