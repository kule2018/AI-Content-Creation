<template>
  <div class="cal">
    <Panel :title="`${year} 年 ${month + 1} 月`">
      <template #extra>
        <div class="cal__ops">
          <DsButton variant="default" size="sm" @click="prev">上月</DsButton>
          <DsButton variant="default" size="sm" @click="today">本月</DsButton>
          <DsButton variant="default" size="sm" @click="next">下月</DsButton>
          <DsButton variant="primary" size="sm" @click="openCreate()">新建排期</DsButton>
        </div>
      </template>

      <div class="cal__grid">
        <div v-for="w in WEEKDAYS" :key="w" class="cal__week">{{ w }}</div>
        <div
          v-for="cell in cells"
          :key="cell.key"
          class="cal__cell"
          :class="{ 'is-out': !cell.inMonth, 'is-today': cell.isToday, 'is-conflict': cell.level === 'conflict', 'is-warning': cell.level === 'warning' }"
          @click="openCreate(cell.date)"
        >
          <div class="cal__day">
            <b>{{ cell.day }}</b>
            <DsTag v-if="cell.items.length" color="brand" size="sm">任务 {{ cell.items.length }}</DsTag>
            <DsTag v-if="cell.contentItems.length" color="success" size="sm">内容 {{ cell.contentItems.length }}</DsTag>
          </div>
          <div class="cal__items">
            <div
              v-for="t in cell.items.slice(0, 3)"
              :key="`t-${t.id}`"
              class="cal__item"
              :title="t.title"
              @click.stop="openCreate(cell.date)"
            >
              <i class="cal__dot" :class="`is-${taskStatusColor(t.status)}`" />
              {{ t.title }}
            </div>
            <div
              v-for="c in cell.contentItems.slice(0, 3)"
              :key="`c-${c.id}`"
              class="cal__item is-content"
              :title="c.title"
              @click.stop="gotoContent()"
            >
              <i class="cal__dot is-success" />
              {{ c.title }}
            </div>
            <div v-if="cell.items.length + cell.contentItems.length > 6" class="cal__more">
              +{{ cell.items.length + cell.contentItems.length - 6 }}
            </div>
          </div>
        </div>
      </div>

      <div v-if="conflicts.length" class="cal__conflicts">
        <b>档期冲突 {{ conflicts.length }} 条</b>
        <ul>
          <li v-for="c in conflicts" :key="c.contentId">
            <DsTag :color="c.level === 'conflict' ? 'danger' : 'warning'" size="sm">
              {{ c.level === 'conflict' ? '撞期' : '密集' }}
            </DsTag>
            <span class="cal__conflict-title">{{ c.title || `内容 #${c.contentId}` }}</span>
            <span class="cal__conflict-time">{{ fmt(c.scheduledPublishAt) }}</span>
            <DsButton variant="text" size="sm" @click.stop="gotoContent()">去调整</DsButton>
          </li>
        </ul>
      </div>
    </Panel>

    <Panel title="本月任务">
      <BaseTable ref="tableRef" :columns="columns" :fetch="fetchData" :action-width="150">
        <template #col-status="{ row }">
          <DsTag :color="taskStatusColor(row.status)" size="sm">{{ taskStatusLabel(row.status) }}</DsTag>
        </template>
        <template #col-scheduledAt="{ row }">
          <span>{{ fmt(row.scheduledAt) }}</span>
        </template>
        <template #action="{ row }">
          <div class="ops">
            <DsButton v-if="['failed', 'manual'].includes(row.status)" variant="text" size="sm" @click="onRetry(row)">
              重试
            </DsButton>
            <DsButton v-if="['scheduled', 'queued'].includes(row.status)" variant="text" size="sm" @click="onCancel(row)">
              取消
            </DsButton>
          </div>
        </template>
      </BaseTable>
    </Panel>

    <TaskForm v-model:visible="formOpen" :preset-at="presetAt" @saved="reloadAll" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useToast, type TableColumn } from '@ds';
import { publishApi, taskStatusColor, taskStatusLabel } from '@/api/publish';
import { contentApi } from '@/api/content';
import { platformColor, platformLabel } from '@/constants/platform';
import TaskForm from './TaskForm.vue';

/**
 * 排期日历：月视图展示「发布任务 + 内容排期」分布，点某天直接以该天 10:00 为默认时间新建排期。
 * 撞期检测改由后端 /contents/conflicts 计算（±2h 撞期 / 当天 ≥5 条密集），
 * 日历格子按天高亮，并在下方列出冲突明细与「去调整」入口。
 */

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

const toast = useToast();
const router = useRouter();
const tableRef = ref<any>(null);
const formOpen = ref(false);
const presetAt = ref<string>('');

const now = new Date();
const year = ref(now.getFullYear());
const month = ref(now.getMonth());
const tasks = ref<any[]>([]);
/** 内容排期：{ 'YYYY-MM-DD': [...] } */
const contentDays = ref<Record<string, any[]>>({});
/** 后端冲突按天级别：{ 'YYYY-MM-DD': { level, count } } */
const conflictDays = ref<Record<string, { level: string; count: number }>>({});
const conflicts = ref<any[]>([]);

const monthKey = computed(() => `${year.value}-${String(month.value + 1).padStart(2, '0')}`);

const cells = computed(() => {
  const first = new Date(year.value, month.value, 1);
  // 周一为一周起点
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(first.getTime() - offset * 86_400_000);
  const list: any[] = [];
  for (let i = 0; i < 42; i += 1) {
    const date = new Date(start.getTime() + i * 86_400_000);
    const inMonth = date.getMonth() === month.value;
    const items = tasks.value.filter((t) => {
      const d = new Date(t.scheduledAt);
      return d.getFullYear() === date.getFullYear() && d.getMonth() === date.getMonth() && d.getDate() === date.getDate();
    });
    const key = date.toISOString().slice(0, 10);
    list.push({
      key,
      date,
      day: date.getDate(),
      inMonth,
      isToday: date.toDateString() === new Date().toDateString(),
      items,
      contentItems: contentDays.value[key] || [],
      level: conflictDays.value[key]?.level || 'ok',
    });
  }
  return list;
});

const columns: TableColumn[] = [
  { prop: 'title', label: '任务', minWidth: 200 },
  { prop: 'platform', label: '平台', width: 110, align: 'center' },
  { prop: 'status', label: '状态', width: 130, align: 'center' },
  { prop: 'scheduledAt', label: '计划时间', width: 170 },
];

async function load(): Promise<void> {
  try {
    const res = await publishApi.list({ page: 1, pageSize: 200 });
    tasks.value = (res.list || []).slice().sort((a: any, b: any) => +new Date(a.scheduledAt) - +new Date(b.scheduledAt));
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  }
}

/** 内容排期 + 档期冲突：交给后端按「±2h 撞期 / 当天 ≥5 条密集」判定，前端只负责渲染 */
async function loadSchedule(): Promise<void> {
  try {
    const [cal, conf] = await Promise.all([contentApi.calendar(monthKey.value), contentApi.conflicts(monthKey.value)]);
    const days: Record<string, any[]> = {};
    Object.entries(cal || {}).forEach(([k, v]) => {
      if (k !== 'unscheduled' && Array.isArray(v)) days[k] = v;
    });
    contentDays.value = days;
    conflictDays.value = (conf as any)?.days || {};
    conflicts.value = (conf as any)?.items || [];
  } catch (e: any) {
    // 冲突检测失败不影响日历主流程
    contentDays.value = {};
    conflictDays.value = {};
    conflicts.value = [];
  }
}

function gotoContent(): void {
  void router.push('/create/content');
}

async function fetchData(): Promise<{ list: any[]; total: number }> {
  const inMonth = tasks.value.filter((t) => {
    const d = new Date(t.scheduledAt);
    return d.getFullYear() === year.value && d.getMonth() === month.value;
  });
  return { list: inMonth, total: inMonth.length };
}

function reloadAll(): void {
  void load();
  void loadSchedule();
  tableRef.value?.reload();
}

onMounted(() => {
  void load();
  void loadSchedule();
});

// 切月要重拉内容排期与冲突，否则高亮停在上一月
watch(monthKey, () => void loadSchedule());

function prev(): void {
  if (month.value === 0) {
    month.value = 11;
    year.value -= 1;
  } else month.value -= 1;
  tableRef.value?.reload();
}

function next(): void {
  if (month.value === 11) {
    month.value = 0;
    year.value += 1;
  } else month.value += 1;
  tableRef.value?.reload();
}

function today(): void {
  const d = new Date();
  year.value = d.getFullYear();
  month.value = d.getMonth();
  tableRef.value?.reload();
}

function openCreate(date?: Date): void {
  const base = date ? new Date(date) : new Date();
  base.setHours(10, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  presetAt.value = `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())} ${pad(base.getHours())}:${pad(base.getMinutes())}`;
  formOpen.value = true;
}

async function onRetry(row: any): Promise<void> {
  try {
    await publishApi.retry(row.id);
    toast.success(`任务 #${row.id} 已重新入队`);
    reloadAll();
  } catch (e: any) {
    toast.error(e?.message || '重试失败');
  }
}

async function onCancel(row: any): Promise<void> {
  try {
    await publishApi.cancel(row.id);
    toast.success(`任务 #${row.id} 已取消`);
    reloadAll();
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
.cal {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.cal__ops {
  display: flex;
  gap: 6px;
}
.cal__grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
}
.cal__week {
  text-align: center;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
  padding: 4px 0;
}
.cal__cell {
  min-height: 96px;
  padding: 6px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg);
  cursor: pointer;
  overflow: hidden;
}
.cal__cell:hover {
  background: var(--ds-bg-hover);
}
.cal__cell.is-out {
  opacity: 0.45;
}
.cal__cell.is-today {
  border-color: var(--ds-brand);
}
/* 撞期 / 密集：由后端 /contents/conflicts 判定的级别直接反映到格子上 */
.cal__cell.is-conflict {
  border-color: var(--ds-danger);
  background: color-mix(in srgb, var(--ds-danger) 8%, var(--ds-bg));
}
.cal__cell.is-warning {
  border-color: var(--ds-warning);
  background: color-mix(in srgb, var(--ds-warning) 8%, var(--ds-bg));
}
.cal__conflicts {
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-sm);
}
.cal__conflicts ul {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cal__conflicts li {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cal__conflict-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cal__conflict-time {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.cal__day {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
  font-size: var(--ds-font-sm);
}
.cal__items {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cal__item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--ds-text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cal__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ds-text-3);
  flex: 0 0 6px;
}
.cal__dot.is-success {
  background: #17a673;
}
.cal__dot.is-brand {
  background: #4d6bfe;
}
.cal__dot.is-warning {
  background: #d97706;
}
.cal__dot.is-danger {
  background: #e5484d;
}
.cal__more {
  font-size: 11px;
  color: var(--ds-text-3);
}
.ops {
  display: flex;
  gap: 2px;
}
</style>
