<template>
  <div class="env">
    <DsAlert
      type="info"
      description="每个账号绑定独立的代理 / IP 策略与浏览器指纹，降低多账号关联风险。RPA 回退模式下，指纹与代理是账号环境隔离的关键。"
    />

    <BaseTable ref="tableRef" :columns="columns" :fetch="fetchData" searchable :action-width="90">
      <template #col-platform="{ row }">
        <DsTag :color="platformColor(row.platform)" size="sm">{{ platformLabel(row.platform) }}</DsTag>
      </template>
      <template #col-proxy="{ row }">
        <span v-if="row.proxyConfig" class="mono">
          {{ row.proxyConfig.protocol || 'http' }}://{{ row.proxyConfig.host }}:{{ row.proxyConfig.port }}
        </span>
        <DsTag v-else color="warning" size="sm">未配置（共用出口 IP）</DsTag>
      </template>
      <template #col-fingerprint="{ row }">
        <span v-if="row.fingerprint" class="env__fp">{{ row.fingerprint.userAgent || '已配置指纹' }}</span>
        <DsTag v-else color="warning" size="sm">未配置</DsTag>
      </template>
      <template #action="{ row }">
        <DsButton variant="text" size="sm" @click="openEdit(row)">配置环境</DsButton>
      </template>
    </BaseTable>

    <BaseDrawer v-model:visible="drawer" :title="`环境配置 · ${editing?.accountName || ''}`" size="620px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top">
        <template #field-proxyText>
          <DsInput v-model="form.proxyText" type="textarea" :rows="5" placeholder='{ "protocol": "http", "host": "10.0.0.11", "port": 8080, "username": "", "password": "" }' />
        </template>
        <template #field-fpText>
          <DsInput v-model="form.fpText" type="textarea" :rows="5" placeholder='{ "userAgent": "Mozilla/5.0 …", "timezone": "Asia/Shanghai", "locale": "zh-CN" }' />
        </template>
      </BaseForm>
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
import { reactive, ref } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { accountsApi } from '@/api/accounts';
import { platformColor, platformLabel } from '@/constants/platform';

/** 环境与代理：一个账号一套出口 IP 与浏览器指纹。 */

const toast = useToast();
const tableRef = ref<any>(null);
const formRef = ref<any>(null);
const drawer = ref(false);
const saving = ref(false);
const editing = ref<any>(null);

const columns: TableColumn[] = [
  { prop: 'accountName', label: '账号名', minWidth: 150 },
  { prop: 'platform', label: '平台', width: 110, align: 'center' },
  { prop: 'proxy', label: '代理 / 出口 IP', minWidth: 240 },
  { prop: 'fingerprint', label: '浏览器指纹', minWidth: 300 },
];

const form = reactive<Record<string, any>>({ proxyText: '', fpText: '' });

const fields = [
  { prop: 'proxyText', label: '代理配置（JSON）', span: 24 },
  { prop: 'fpText', label: '浏览器指纹（JSON）', span: 24 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const res = await accountsApi.list({ page: q.page, pageSize: q.pageSize, keyword: q.keyword });
  return { list: res.list || [], total: res.total || 0 };
}

function openEdit(row: any): void {
  editing.value = row;
  form.proxyText = row.proxyConfig ? JSON.stringify(row.proxyConfig, null, 2) : '';
  form.fpText = row.fingerprint ? JSON.stringify(row.fingerprint, null, 2) : '';
  drawer.value = true;
}

async function onSave(): Promise<void> {
  const parse = (text: string, label: string): any => {
    if (!text || !text.trim()) return null;
    try {
      return JSON.parse(text);
    } catch {
      toast.error(`${label} 不是合法 JSON`);
      return undefined;
    }
  };
  const proxyConfig = parse(form.proxyText, '代理配置');
  if (proxyConfig === undefined) return;
  const fingerprint = parse(form.fpText, '浏览器指纹');
  if (fingerprint === undefined) return;

  saving.value = true;
  try {
    await accountsApi.update(editing.value.id, { proxyConfig, fingerprint });
    toast.success('环境配置已保存');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.env {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ds-font-xs);
}
.env__fp {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-2);
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
