<template>
  <div class="sys">
    <div class="sys__stats">
      <StatCard title="队列驱动" :value="queueDriverText" icon="Box" color="#4d6bfe" />
      <StatCard title="队列积压" :value="ov.queue?.delayed || 0" icon="Time" color="#e8933a" />
      <StatCard title="发布成功率" :value="`${ov.publish?.successRate ?? 0}%`" icon="CheckCircle" color="#17a673" />
      <StatCard title="在线 Worker" :value="onlineWorkers" icon="Refresh" color="#17a673" />
      <StatCard title="异常账号" :value="ov.accounts?.abnormal || 0" icon="Warning" color="#e5484d" />
      <StatCard title="告警数" :value="(ov.alerts || []).length" icon="Error" color="#e5484d" />
    </div>

    <Panel title="告警">
      <div class="alerts">
        <div v-for="(a, i) in ov.alerts || []" :key="i" class="alert" :class="`is-${a.level}`">
          <DsTag :color="a.level === 'danger' ? 'danger' : a.level === 'warning' ? 'warning' : 'neutral'" size="sm">
            {{ a.level === 'danger' ? '严重' : a.level === 'warning' ? '警告' : '提示' }}
          </DsTag>
          <span>{{ a.text }}</span>
        </div>
        <EmptyState v-if="!(ov.alerts || []).length" text="加载中…" size="sm" />
      </div>
    </Panel>

    <Panel title="Worker 实例">
      <template #extra>
        <IconButton icon="Refresh" title="刷新" @click="load" />
      </template>
      <BaseTable ref="workerRef" :columns="workerColumns" :fetch="fetchWorkers" :action-width="0" />
      <p class="sys__hint">
        生产环境：<code>REDIS_ENABLED=true</code> 后启动 <code>npm run start:worker</code>，
        可多实例部署（用 <code>WORKER_ID</code> 区分实例、<code>WORKER_CONCURRENCY</code> 控制并发）；
        Worker 每 15s 上报心跳，超过 60s 未上报标记为离线，收到 SIGTERM 时先停止取新任务再退出。
      </p>
    </Panel>

    <Panel title="限流策略（精细化配额）">
      <template #extra>
        <DsButton variant="primary" size="sm" @click="openCreate">新增策略</DsButton>
      </template>
      <BaseTable ref="policyRef" :columns="policyColumns" :fetch="fetchPolicies" :action-width="120">
        <template #col-platform="{ row }">
          <DsTag :color="platformColor(row.platform)" size="sm">{{ platformLabel(row.platform) }}</DsTag>
        </template>
        <template #col-scope="{ row }">
          <DsTag :color="row.scope === 'account' ? 'brand' : 'neutral'" size="sm">
            {{ row.scope === 'account' ? `账号级 #${row.accountId}` : '平台级' }}
          </DsTag>
        </template>
        <template #col-enabled="{ row }">
          <DsTag :color="row.enabled ? 'success' : 'neutral'" size="sm">{{ row.enabled ? '启用' : '停用' }}</DsTag>
        </template>
        <template #action="{ row }">
          <div class="ops">
            <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
            <DsButton variant="text" size="sm" @click="onRemove(row)">删除</DsButton>
          </div>
        </template>
      </BaseTable>
      <p class="sys__hint">
        生效优先级：<b>账号级 &gt; 平台级 &gt; 内置默认</b>。达到配额时任务不判失败，而是自动排队到下一分钟窗口。
      </p>
    </Panel>

    <BaseDrawer v-model:visible="drawer" :title="editing ? '编辑限流策略' : '新增限流策略'" size="560px">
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
import { computed, onMounted, reactive, ref } from 'vue';
import { confirm, useToast, type TableColumn } from '@ds';
import { monitoringApi } from '@/api/monitoring';
import { platformColor, platformLabel, PLATFORM_OPTIONS } from '@/constants/platform';

/** 系统设置 · 系统参数：运维监控（队列 / 成功率 / 限流 / Worker / 告警）+ 限流策略管理。 */

const toast = useToast();
const ov = reactive<any>({ queue: {}, publish: {}, accounts: {}, engagement: {}, workers: [], alerts: [] });
const workerRef = ref<any>(null);
const policyRef = ref<any>(null);

const queueDriverText = computed(() => (ov.queue?.driver === 'redis' ? 'BullMQ + Redis' : '内存队列'));
const onlineWorkers = computed(() => (ov.workers || []).filter((w: any) => w.status === 'online').length);

const workerColumns: TableColumn[] = [
  { prop: 'workerId', label: '实例 ID', minWidth: 180 },
  { prop: 'hostname', label: '主机', minWidth: 160 },
  { prop: 'queueName', label: '队列', width: 100, align: 'center' },
  { prop: 'concurrency', label: '并发', width: 80, align: 'center' },
  { prop: 'processed', label: '已完成', width: 90, align: 'center' },
  { prop: 'failed', label: '失败', width: 80, align: 'center' },
  { prop: 'status', label: '状态', width: 100, align: 'center' },
];

const policyColumns: TableColumn[] = [
  { prop: 'platform', label: '平台', width: 120, align: 'center' },
  { prop: 'scope', label: '作用域', width: 150, align: 'center' },
  { prop: 'limitPerMinute', label: '每分钟配额', width: 120, align: 'center' },
  { prop: 'enabled', label: '状态', width: 90, align: 'center' },
  { prop: 'remark', label: '备注', minWidth: 200 },
];

async function load(): Promise<void> {
  try {
    Object.assign(ov, await monitoringApi.overview());
  } catch (e: any) {
    toast.error(e?.message || '监控数据加载失败');
  }
}

async function fetchWorkers(): Promise<{ list: any[]; total: number }> {
  const rows: any[] = ov.workers?.length ? ov.workers : await monitoringApi.workers();
  return { list: rows, total: rows.length };
}

async function fetchPolicies(): Promise<{ list: any[]; total: number }> {
  const rows: any[] = await monitoringApi.listPolicies();
  return { list: rows, total: rows.length };
}

onMounted(load);

/* ---------- 策略编辑 ---------- */
const drawer = ref(false);
const saving = ref(false);
const formRef = ref<any>(null);
const editing = ref<any>(null);
const form = reactive<Record<string, any>>({
  platform: 'douyin',
  accountId: undefined,
  limitPerMinute: 10,
  enabled: true,
  remark: '',
});

const fields = [
  { prop: 'platform', label: '平台', type: 'select', required: true, span: 12, options: PLATFORM_OPTIONS.filter((o) => o.value) },
  { prop: 'accountId', label: '账号 ID（留空为平台级）', type: 'number', span: 12 },
  { prop: 'limitPerMinute', label: '每分钟配额', type: 'number', required: true, span: 12 },
  { prop: 'enabled', label: '启用', type: 'switch', span: 12 },
  { prop: 'remark', label: '备注', type: 'textarea', span: 24 },
];

function openCreate(): void {
  editing.value = null;
  Object.assign(form, { platform: 'douyin', accountId: undefined, limitPerMinute: 10, enabled: true, remark: '' });
  drawer.value = true;
}

function openEdit(row: any): void {
  editing.value = row;
  Object.assign(form, {
    platform: row.platform,
    accountId: row.accountId ?? undefined,
    limitPerMinute: row.limitPerMinute,
    enabled: row.enabled,
    remark: row.remark || '',
  });
  drawer.value = true;
}

async function onSave(): Promise<void> {
  saving.value = true;
  try {
    const payload = { ...form };
    if (!payload.accountId) delete payload.accountId;
    if (editing.value) await monitoringApi.updatePolicy(editing.value.id, payload);
    else await monitoringApi.createPolicy(payload);
    toast.success('保存成功');
    drawer.value = false;
    policyRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onRemove(row: any): Promise<void> {
  if (!(await confirm(`确认删除监控策略「${row.name || `#${row.id}`}」？删除后不再按此策略告警。`, '删除策略'))) return;
  try {
    await monitoringApi.removePolicy(row.id);
    toast.success('已删除');
    policyRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}
</script>

<style scoped>
.sys {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.sys__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}
.alerts {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.alert {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-sm);
}
.alert.is-danger {
  background: rgba(229, 72, 77, 0.08);
}
.alert.is-warning {
  background: rgba(217, 119, 6, 0.08);
}
.sys__hint {
  margin: 12px 0 0;
  font-size: var(--ds-font-xs);
  line-height: 1.9;
  color: var(--ds-text-3);
}
.sys__hint code {
  padding: 0 4px;
  border-radius: 4px;
  background: var(--ds-bg-soft);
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
