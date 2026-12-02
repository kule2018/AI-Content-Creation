<template>
  <div class="health">
    <div class="health__stats">
      <StatCard title="账号总数" :value="overview.total" icon="Users" color="#4d6bfe" />
      <StatCard title="启用中" :value="overview.active" icon="CheckCircle" color="#17a673" />
      <StatCard title="平均健康分" :value="overview.avgScore" icon="Aim" color="#4d6bfe" />
      <StatCard title="异常账号" :value="overview.abnormal" icon="Warning" color="#e5484d" />
      <StatCard title="7 天内到期" :value="overview.expiringSoon" icon="Time" color="#e8933a" />
      <StatCard title="已过期" :value="overview.expired" icon="Error" color="#e5484d" />
    </div>

    <Panel title="健康度明细">
      <template #extra>
        <div class="health__legend">
          <DsTag color="success" size="sm">≥80 健康</DsTag>
          <DsTag color="warning" size="sm">60~79 关注</DsTag>
          <DsTag color="danger" size="sm">&lt;60 异常</DsTag>
        </div>
      </template>

      <BaseTable ref="tableRef" :columns="columns" :fetch="fetchData" searchable :action-width="90">
        <template #col-platform="{ row }">
          <DsTag :color="platformColor(row.platform)" size="sm">{{ platformLabel(row.platform) }}</DsTag>
        </template>
        <template #col-healthScore="{ row }">
          <DsTag :color="healthColor(row.healthScore)" size="sm">{{ row.healthScore }}</DsTag>
        </template>
        <template #col-status="{ row }">
          <DsTag :color="accountStatusColor(row.status)" size="sm">{{ accountStatusLabel(row.status) }}</DsTag>
        </template>
        <template #col-loginDaysLeft="{ row }">
          <span v-if="row.loginDaysLeft === null">—</span>
          <span v-else :class="{ 'is-warn': row.loginDaysLeft >= 0 && row.loginDaysLeft <= 7, 'is-danger': row.loginDaysLeft < 0 }">
            {{ row.loginDaysLeft < 0 ? `已过期 ${-row.loginDaysLeft} 天` : `剩 ${row.loginDaysLeft} 天` }}
          </span>
        </template>
        <template #col-successRate="{ row }">
          <span>{{ row.successRate === null ? '—' : `${row.successRate}%` }}</span>
        </template>
        <template #action="{ row }">
          <DsButton variant="text" size="sm" @click="onCheck(row)">重新检查</DsButton>
        </template>
      </BaseTable>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { accountsApi } from '@/api/accounts';
import {
  accountStatusColor,
  accountStatusLabel,
  healthColor,
  platformColor,
  platformLabel,
} from '@/constants/platform';

/** 健康度看板：聚合概览 + 明细列表，健康分算法可解释（失败率 / 限流 / 登录态）。 */

const toast = useToast();
const tableRef = ref<any>(null);

const overview = reactive<any>({
  total: 0,
  active: 0,
  avgScore: 100,
  abnormal: 0,
  expiringSoon: 0,
  expired: 0,
});

const columns: TableColumn[] = [
  { prop: 'accountName', label: '账号名', minWidth: 150 },
  { prop: 'platform', label: '平台', width: 110, align: 'center' },
  { prop: 'healthScore', label: '健康分', width: 90, align: 'center' },
  { prop: 'status', label: '状态', width: 110, align: 'center' },
  { prop: 'loginDaysLeft', label: '登录态', width: 120, align: 'center' },
  { prop: 'successRate', label: '发布成功率', width: 110, align: 'center' },
  { prop: 'publishFailed', label: '失败次数', width: 100, align: 'center' },
  { prop: 'rateLimitCount', label: '限流次数', width: 100, align: 'center' },
  { prop: 'lastError', label: '最近异常', minWidth: 220 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const res = await accountsApi.list({ page: 1, pageSize: 200, keyword: q.keyword });
  // 健康分从低到高，问题账号优先暴露
  const all = [...(res.list || [])].sort((a: any, b: any) => a.healthScore - b.healthScore);
  const start = ((q.page || 1) - 1) * (q.pageSize || 20);
  return { list: all.slice(start, start + (q.pageSize || 20)), total: all.length };
}

async function loadOverview(): Promise<void> {
  try {
    Object.assign(overview, await accountsApi.health());
  } catch (e: any) {
    toast.error(e?.message || '概览加载失败');
  }
}

async function onCheck(row: any): Promise<void> {
  try {
    const res = await accountsApi.check(row.id);
    if (res?.ok) toast.success(`${row.accountName} 健康分 ${res.healthScore}`);
    else toast.warning(`${row.accountName}：${(res?.reasons || []).join('；')}`);
    tableRef.value?.reload();
    void loadOverview();
  } catch (e: any) {
    toast.error(e?.message || '检查失败');
  }
}

onMounted(loadOverview);
</script>

<style scoped>
.health {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.health__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 12px;
}
.health__legend {
  display: flex;
  gap: 6px;
}
.is-warn {
  color: var(--ds-warning, #d97706);
}
.is-danger {
  color: var(--ds-danger, #e5484d);
}
</style>
