<template>
  <div class="cred">
    <DsAlert
      type="warning"
      description="凭证经 AES-256-GCM 加密存储，列表不回显明文。轮换会重置失败与限流计数；登录态过期账号轮换后自动恢复启用。所有轮换动作写入审计日志。"
    />

    <BaseTable ref="tableRef" :columns="columns" :fetch="fetchData" searchable :action-width="90">
      <template #col-platform="{ row }">
        <DsTag :color="platformColor(row.platform)" size="sm">{{ platformLabel(row.platform) }}</DsTag>
      </template>
      <template #col-authType="{ row }">
        <span>{{ authTypeLabel(row.authType) }}</span>
      </template>
      <template #col-hasCredential="{ row }">
        <DsTag :color="row.hasCredential ? 'success' : 'warning'" size="sm">
          {{ row.hasCredential ? '已配置' : '未配置' }}
        </DsTag>
      </template>
      <template #col-loginDaysLeft="{ row }">
        <span v-if="row.loginDaysLeft === null">—</span>
        <span v-else :class="{ 'is-warn': row.loginDaysLeft >= 0 && row.loginDaysLeft <= 7, 'is-danger': row.loginDaysLeft < 0 }">
          {{ row.loginDaysLeft < 0 ? `已过期 ${-row.loginDaysLeft} 天` : `剩 ${row.loginDaysLeft} 天` }}
        </span>
      </template>
      <template #action="{ row }">
        <DsButton variant="text" size="sm" @click="openRotate(row)">轮换凭证</DsButton>
      </template>
    </BaseTable>

    <BaseDrawer v-model:visible="drawer" :title="`凭证轮换 · ${editing?.accountName || ''}`" size="560px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top">
        <template #field-credential>
          <DsInput v-model="form.credential" type="textarea" :rows="4" placeholder="新的 Token / Cookie / 授权串" />
        </template>
      </BaseForm>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">确认轮换</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { accountsApi } from '@/api/accounts';
import { authTypeLabel, platformColor, platformLabel } from '@/constants/platform';

/** 凭证轮换：按账号更新凭证与登录态到期时间，全程审计留痕。 */

const toast = useToast();
const tableRef = ref<any>(null);
const drawer = ref(false);
const saving = ref(false);
const editing = ref<any>(null);

const columns: TableColumn[] = [
  { prop: 'accountName', label: '账号名', minWidth: 150 },
  { prop: 'platform', label: '平台', width: 110, align: 'center' },
  { prop: 'authType', label: '认证方式', width: 150 },
  { prop: 'hasCredential', label: '凭证', width: 90, align: 'center' },
  { prop: 'loginDaysLeft', label: '登录态', width: 120, align: 'center' },
  { prop: 'lastError', label: '最近异常', minWidth: 200 },
  { prop: 'updatedAt', label: '更新时间', minWidth: 160 },
];

const form = reactive<Record<string, any>>({ credential: '', loginExpiresAt: '' });

const fields = [
  { prop: 'credential', label: '新凭证', span: 24 },
  { prop: 'loginExpiresAt', label: '新的到期时间', type: 'date', span: 24 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const res = await accountsApi.list({ page: q.page, pageSize: q.pageSize, keyword: q.keyword });
  return { list: res.list || [], total: res.total || 0 };
}

function openRotate(row: any): void {
  editing.value = row;
  form.credential = '';
  form.loginExpiresAt = '';
  drawer.value = true;
}

async function onSave(): Promise<void> {
  if (!form.credential && !form.loginExpiresAt) {
    toast.error('请填写新凭证或新的到期时间');
    return;
  }
  saving.value = true;
  try {
    const payload: Record<string, any> = { credential: form.credential };
    if (form.loginExpiresAt) payload.loginExpiresAt = form.loginExpiresAt;
    await accountsApi.rotate(editing.value.id, payload);
    toast.success('凭证已轮换');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '轮换失败');
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.cred {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.is-warn {
  color: var(--ds-warning, #d97706);
}
.is-danger {
  color: var(--ds-danger, #e5484d);
}
</style>
