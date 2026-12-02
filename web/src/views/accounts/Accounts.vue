<template>
  <div class="accounts">
    <BatchBar :count="selectedIds.length" :loading="loading" @clear="clear">
      <DsButton variant="danger" size="sm" :loading="loading" @click="batchDelete">批量删除账号</DsButton>
    </BatchBar>

    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      selection
      :action-width="230"
      add-btn
      add-text="新增账号"
      searchable
      exportable
      @selection-change="onSelectionChange"
      @add="openCreate"
    >
      <template #search>
        <div class="filters">
          <DsSelect v-model="filterPlatform" :options="[{ label: '全部平台', value: '' }, ...platformOptions]" />
          <DsSelect v-model="filterStatus" :options="[{ label: '全部状态', value: '' }, ...ACCOUNT_STATUS_OPTIONS]" />
        </div>
      </template>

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
      <template #col-status="{ row }">
        <DsTag :color="accountStatusColor(row.status)" size="sm">{{ accountStatusLabel(row.status) }}</DsTag>
      </template>
      <template #col-healthScore="{ row }">
        <DsTag :color="healthColor(row.healthScore)" size="sm">{{ row.healthScore }}</DsTag>
      </template>
      <template #col-loginExpiresAt="{ row }">
        <span v-if="row.loginDaysLeft === null">—</span>
        <span v-else :class="{ 'is-warn': row.loginDaysLeft >= 0 && row.loginDaysLeft <= 7, 'is-danger': row.loginDaysLeft < 0 }">
          {{ row.loginDaysLeft < 0 ? `已过期 ${-row.loginDaysLeft} 天` : `剩 ${row.loginDaysLeft} 天` }}
        </span>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="openOAuth(row)">授权</DsButton>
          <DsButton variant="text" size="sm" @click="onCheck(row)">检查</DsButton>
          <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
          <DsButton variant="text" size="sm" @click="onRemove(row)">删除</DsButton>
        </div>
      </template>
    </BaseTable>

    <BaseDrawer v-model:visible="drawer" :title="editing ? '编辑账号' : '新增账号'" size="620px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top">
        <template #field-credential>
          <DsInput
            v-model="form.credential"
            type="textarea"
            :rows="3"
            :placeholder="editing ? '留空表示不修改（服务端 AES-256 加密存储，不会回显）' : 'Token / Cookie / 授权串，服务端加密后落库'"
          />
        </template>
      </BaseForm>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- OAuth 授权：生成授权链接 / 粘贴授权码完成绑定 -->
    <OAuthDrawer v-model:visible="oauthOpen" :account="oauthAccount" @done="onOAuthDone" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { confirm, useToast, type TableColumn } from '@ds';
import { accountsApi } from '@/api/accounts';
import BatchBar from '@/components/BatchBar.vue';
import { useBatch } from '@/composables/useBatch';
import { platformsApi } from '@/api/platforms';
import {
  ACCOUNT_STATUS_OPTIONS,
  accountStatusColor,
  accountStatusLabel,
  AUTH_TYPE_OPTIONS,
  authTypeLabel,
  healthColor,
  PLATFORM_OPTIONS,
  platformColor,
  platformLabel,
} from '@/constants/platform';

/** 矩阵账号列表：多平台账号的统一登记入口，凭证只上行一次不回显。 */

const toast = useToast();
const tableRef = ref<any>(null);
const { selectedIds, loading, onSelectionChange, clear, runBatch } = useBatch(tableRef, () => tableRef.value?.reload());
const formRef = ref<any>(null);
const drawer = ref(false);
const saving = ref(false);
const editing = ref<any>(null);

/** 平台下拉选项：内置 + 自定义（来自「平台配置」页手动接入的平台） */
const platformOptions = ref([...PLATFORM_OPTIONS]);

const filterPlatform = ref('');
const filterStatus = ref('');

/* ---------- OAuth 授权 ---------- */
const route = useRoute();
const router = useRouter();
const oauthOpen = ref(false);
const oauthAccount = ref<any>(null);

function openOAuth(row: any): void {
  oauthAccount.value = row;
  oauthOpen.value = true;
}

function onOAuthDone(): void {
  tableRef.value?.reload();
}

/** OAuth 回调会带 ?oauth=success|failed&reason=... 跳回本页，提示后清掉 query */
onMounted(() => {
  const status = String(route.query.oauth || '');
  if (!status) return;
  if (status === 'success') toast.success('授权成功，账号凭证已更新');
  else toast.error(`授权未完成：${route.query.reason || '用户取消或回调失败'}`);
  tableRef.value?.reload();
  router.replace({ query: {} });
});

const columns: TableColumn[] = [
  { prop: 'accountName', label: '账号名', minWidth: 150 },
  { prop: 'platform', label: '平台', width: 110, align: 'center' },
  { prop: 'accountUid', label: '平台账号 ID', minWidth: 140 },
  { prop: 'authType', label: '认证方式', width: 150 },
  { prop: 'hasCredential', label: '凭证', width: 90, align: 'center' },
  { prop: 'healthScore', label: '健康分', width: 90, align: 'center' },
  { prop: 'status', label: '状态', width: 110, align: 'center' },
  { prop: 'loginExpiresAt', label: '登录态', width: 120, align: 'center' },
  { prop: 'lastPublishAt', label: '最近发布', minWidth: 160 },
  { prop: 'remark', label: '备注', minWidth: 140 },
];

const form = reactive<Record<string, any>>({
  platform: 'douyin',
  accountName: '',
  accountUid: '',
  authType: 'api',
  credential: '',
  loginExpiresAt: '',
  status: 'active',
  remark: '',
  teamId: undefined,
});

const fields = computed(() => [
  { prop: 'accountName', label: '账号名', type: 'input', required: true, span: 12 },
  { prop: 'platform', label: '平台', type: 'select', required: true, span: 12, options: platformOptions.value },
  { prop: 'accountUid', label: '平台账号 ID', type: 'input', span: 12, placeholder: '选填，便于定位主页' },
  { prop: 'authType', label: '认证方式', type: 'select', span: 12, options: AUTH_TYPE_OPTIONS },
  { prop: 'credential', label: '凭证', span: 24 },
  { prop: 'loginExpiresAt', label: '登录态到期时间', type: 'date', span: 12 },
  { prop: 'status', label: '状态', type: 'select', span: 12, options: ACCOUNT_STATUS_OPTIONS },
  { prop: 'remark', label: '备注', type: 'textarea', span: 24 },
]);

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return accountsApi.list({
    page: q.page,
    pageSize: q.pageSize,
    keyword: q.keyword,
    platform: filterPlatform.value || undefined,
    status: filterStatus.value || undefined,
  });
}

watch([filterPlatform, filterStatus], () => tableRef.value?.reload());

onMounted(async () => {
  try {
    const data: any = await platformsApi.list();
    const list = data.custom || data.capabilities || [];
    const exists = new Set(PLATFORM_OPTIONS.map((o) => o.value));
    platformOptions.value = [
      ...PLATFORM_OPTIONS,
      ...list
        .filter((p: any) => p.custom && !exists.has(p.platform))
        .map((p: any) => ({ label: `${p.label}（自定义）`, value: p.platform })),
    ];
  } catch {
    /* 加载失败退回内置平台 */
  }
});

function openCreate(): void {
  editing.value = null;
  Object.assign(form, {
    platform: 'douyin',
    accountName: '',
    accountUid: '',
    authType: 'api',
    credential: '',
    loginExpiresAt: '',
    status: 'active',
    remark: '',
  });
  drawer.value = true;
}

function openEdit(row: any): void {
  editing.value = row;
  Object.assign(form, {
    platform: row.platform,
    accountName: row.accountName,
    accountUid: row.accountUid || '',
    authType: row.authType,
    credential: '',
    loginExpiresAt: row.loginExpiresAt ? String(row.loginExpiresAt).slice(0, 10) : '',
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
    const payload: Record<string, any> = { ...form };
    if (!payload.loginExpiresAt) delete payload.loginExpiresAt;
    if (editing.value && !payload.credential) delete payload.credential;
    if (editing.value) await accountsApi.update(editing.value.id, payload);
    else await accountsApi.create(payload);
    toast.success('保存成功');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onCheck(row: any): Promise<void> {
  try {
    const res = await accountsApi.check(row.id);
    if (res?.ok) toast.success(`${row.accountName} 健康分 ${res.healthScore}`);
    else toast.warning(`${row.accountName}：${(res?.reasons || []).join('；')}`);
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '检查失败');
  }
}

async function onRemove(row: any): Promise<void> {
  if (!(await confirm(`确认删除矩阵账号「${row.accountName || row.username || `#${row.id}`}」？删除后该账号的发布能力与统计将一并移除。`, '删除账号'))) return;
  try {
    await accountsApi.remove(row.id);
    toast.success('已删除');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}

/** 批量删除矩阵账号 */
async function batchDelete(): Promise<void> {
  await runBatch({
    title: '批量删除账号',
    message: `确认删除选中的 ${selectedIds.value.length} 个矩阵账号？删除后其发布能力与统计将一并移除，且不可撤销。`,
    action: (ids) => accountsApi.batchRemove(ids),
  });
}
</script>

<style scoped>
.accounts {
  display: flex;
  flex-direction: column;
}
.filters {
  display: flex;
  gap: 8px;
}
.filters > * {
  width: 170px;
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
.is-warn {
  color: var(--ds-warning, #d97706);
}
.is-danger {
  color: var(--ds-danger, #e5484d);
}
</style>
