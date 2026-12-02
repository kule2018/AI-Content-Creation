<template>
  <div class="tasks">
    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      add-btn
      add-text="新建排期"
      searchable
      exportable
      :action-width="210"
      @add="onCreate"
    >
      <template #search>
        <div class="filters">
          <DsSelect v-model="filterStatus" :options="[{ label: '全部状态', value: '' }, ...STATUS_OPTIONS]" />
          <DsSelect v-model="filterPlatform" :options="[{ label: '全部平台', value: '' }, ...PLATFORM_OPTIONS]" />
        </div>
      </template>

      <template #col-platform="{ row }">
        <DsTag :color="platformColor(row.platform)" size="sm">{{ platformLabel(row.platform) }}</DsTag>
      </template>
      <template #col-status="{ row }">
        <DsTag :color="taskStatusColor(row.status)" size="sm">{{ taskStatusLabel(row.status) }}</DsTag>
      </template>
      <template #col-scheduledAt="{ row }">
        <span>{{ fmt(row.scheduledAt) }}</span>
      </template>
      <template #col-retryCount="{ row }">
        <span>{{ row.retryCount }} / {{ row.maxRetry }}</span>
      </template>
      <template #col-errorMessage="{ row }">
        <span class="tasks__err">{{ row.errorMessage || '—' }}</span>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="onOpenDetail(row)">详情</DsButton>
          <DsButton v-if="['failed', 'manual'].includes(row.status)" variant="text" size="sm" @click="onRetry(row)">
            重试
          </DsButton>
          <DsButton v-if="['scheduled', 'queued'].includes(row.status)" variant="text" size="sm" @click="onCancel(row)">
            取消
          </DsButton>
        </div>
      </template>
    </BaseTable>

    <TaskForm v-model:visible="formOpen" @saved="tableRef?.reload()" />

    <!-- 任务详情：定位失败原因、核对内容与平台回执 -->
    <BaseDrawer v-model:visible="detailOpen" :title="`任务 #${detail?.id || ''}`" size="580px">
      <div v-if="!detail" class="td__empty">加载中…</div>
      <div v-else class="td">
        <div class="td__head">
          <DsTag :color="taskStatusColor(detail.status)" size="sm">{{ taskStatusLabel(detail.status) }}</DsTag>
          <DsTag :color="platformColor(detail.platform)" size="sm">{{ platformLabel(detail.platform) }}</DsTag>
          <span class="td__title">{{ detail.title }}</span>
        </div>

        <div class="td__grid">
          <div class="td__cell"><span>账号 ID</span><b>{{ detail.accountId }}</b></div>
          <div class="td__cell"><span>关联内容</span><b>{{ detail.contentId ? `#${detail.contentId}` : '手动创建' }}</b></div>
          <div class="td__cell"><span>计划时间</span><b>{{ fmt(detail.scheduledAt) }}</b></div>
          <div class="td__cell"><span>执行时间</span><b>{{ fmt(detail.executedAt) }}</b></div>
          <div class="td__cell"><span>重试次数</span><b>{{ detail.retryCount }} / {{ detail.maxRetry }}</b></div>
          <div class="td__cell"><span>平台内容 ID</span><b>{{ detail.platformPostId || '—' }}</b></div>
          <div class="td__cell"><span>错误码</span><b>{{ detail.errorCode || '—' }}</b></div>
          <div class="td__cell"><span>创建人</span><b>{{ detail.createdBy || '—' }}</b></div>
        </div>

        <div v-if="detail.errorMessage" class="td__error">
          <b>失败原因</b>
          <p>{{ detail.errorMessage }}</p>
          <span class="td__hint">
            常见处理：核对账号登录态与凭证（见「矩阵账号 → 凭证轮换 / 健康度看板」），处理后可重试；限流类错误会自动排队而非失败。
          </span>
        </div>

        <div class="td__body">
          <b>正文</b>
          <pre>{{ detail.body || '（无正文）' }}</pre>
        </div>
      </div>

      <template #footer>
        <div class="td__foot">
          <DsButton variant="default" size="md" @click="detailOpen = false">关闭</DsButton>
          <DsButton
            v-if="detail && ['failed', 'manual'].includes(detail.status)"
            variant="primary"
            size="md"
            @click="onRetry(detail); detailOpen = false"
          >
            重试
          </DsButton>
          <DsButton
            v-if="detail && ['scheduled', 'queued'].includes(detail.status)"
            variant="danger"
            size="md"
            @click="onCancel(detail); detailOpen = false"
          >
            取消任务
          </DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { publishApi, taskStatusColor, taskStatusLabel } from '@/api/publish';
import { platformColor, platformLabel, PLATFORM_OPTIONS } from '@/constants/platform';
import TaskForm from './TaskForm.vue';

const STATUS_OPTIONS = [
  { label: '草稿', value: 'draft' },
  { label: '已排期', value: 'scheduled' },
  { label: '队列中', value: 'queued' },
  { label: '发布中', value: 'active' },
  { label: '成功', value: 'completed' },
  { label: '失败（重试中）', value: 'failed' },
  { label: '人工介入', value: 'manual' },
  { label: '已取消', value: 'cancelled' },
];

/** 发布任务列表：状态机全貌 + 重试 / 取消。 */

const toast = useToast();
const tableRef = ref<any>(null);
const formOpen = ref(false);
const filterStatus = ref('');
const filterPlatform = ref('');
const detailOpen = ref(false);
const detail = ref<any>(null);

const columns: TableColumn[] = [
  { prop: 'title', label: '任务', minWidth: 200 },
  { prop: 'platform', label: '平台', width: 110, align: 'center' },
  { prop: 'accountId', label: '账号 ID', width: 90, align: 'center' },
  { prop: 'status', label: '状态', width: 130, align: 'center' },
  { prop: 'scheduledAt', label: '计划时间', width: 170 },
  { prop: 'retryCount', label: '重试', width: 90, align: 'center' },
  { prop: 'errorMessage', label: '错误信息', minWidth: 220 },
  { prop: 'platformPostId', label: '平台内容 ID', minWidth: 140 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return publishApi.list({
    page: q.page,
    pageSize: q.pageSize,
    keyword: q.keyword,
    status: filterStatus.value || undefined,
    platform: filterPlatform.value || undefined,
  });
}

watch([filterStatus, filterPlatform], () => tableRef.value?.reload());

function onCreate(): void {
  formOpen.value = true;
}

/** 打开详情：拉最新单条任务，避免用到列表里的旧快照 */
async function onOpenDetail(row: any): Promise<void> {
  detailOpen.value = true;
  detail.value = null;
  try {
    detail.value = (await publishApi.detail(row.id)) || { ...row };
  } catch (e: any) {
    detail.value = { ...row };
    toast.error(e?.message || '任务详情加载失败，已展示列表快照');
  }
}

async function onRetry(row: any): Promise<void> {
  try {
    await publishApi.retry(row.id);
    toast.success(`任务 #${row.id} 已重新入队`);
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '重试失败');
  }
}

async function onCancel(row: any): Promise<void> {
  try {
    await publishApi.cancel(row.id);
    toast.success(`任务 #${row.id} 已取消`);
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '取消失败');
  }
}

function fmt(v: any): string {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString('zh-CN');
}
</script>

<style scoped>
.tasks {
  display: flex;
  flex-direction: column;
}
.filters {
  display: flex;
  gap: 8px;
}
.filters > * {
  width: 160px;
}
.ops {
  display: flex;
  gap: 2px;
}
.tasks__err {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.td {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.td__empty {
  padding: 20px;
  text-align: center;
  color: var(--ds-text-3);
  font-size: var(--ds-font-sm);
}
.td__head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.td__title {
  font-size: var(--ds-font-md, 15px);
  font-weight: 600;
}
.td__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.td__cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
  min-width: 0;
}
.td__cell span {
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.td__cell b {
  font-size: var(--ds-font-sm);
  word-break: break-all;
}
.td__error {
  padding: 10px 12px;
  border-left: 3px solid var(--ds-danger);
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
}
.td__error b {
  font-size: var(--ds-font-sm);
}
.td__error p {
  margin: 6px 0;
  color: var(--ds-text-2);
  font-size: var(--ds-font-sm);
  line-height: 1.7;
  word-break: break-word;
}
.td__hint {
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
  line-height: 1.7;
}
.td__body b {
  font-size: var(--ds-font-sm);
}
.td__body pre {
  margin: 6px 0 0;
  max-height: 220px;
  overflow: auto;
  padding: 10px 12px;
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
  color: var(--ds-text-2);
  font-family: inherit;
  font-size: var(--ds-font-sm);
  line-height: 1.8;
  white-space: pre-wrap;
  word-break: break-word;
}
.td__foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
