<template>
  <div class="board">
    <DsAlert
      type="info"
      description="把「选题 → 创作 → 审核 → 发布 → 复盘」拆成可指派、有截止日期的生产工单。这里只管人做事，发布队列与内容状态机仍在各自模块；也可用 AI 把一句运营目标直接拆成多条任务。"
    />

    <div class="board__bar">
      <DsSelect v-model="filterAssignee" :options="assigneeOptions" placeholder="全部负责人" />
      <DsSelect v-model="filterPriority" :options="priorityFilterOptions" placeholder="全部优先级" />
      <label class="board__switch">
        <DsSwitch v-model="onlyOverdue" size="sm" />
        <span>只看逾期</span>
      </label>
      <span class="board__spacer" />
      <DsButton variant="default" size="sm" @click="openAi">AI 拆解目标</DsButton>
      <DsButton variant="primary" size="sm" @click="openCreate()">新建任务</DsButton>
      <IconButton icon="Refresh" title="刷新" @click="load" />
    </div>

    <div class="board__stats">
      <div v-for="s in statCards" :key="s.key" class="board__stat" :class="{ 'is-danger': s.danger && s.value > 0 }">
        <span>{{ s.label }}</span>
        <b>{{ s.value }}</b>
      </div>
    </div>

    <div class="board__cols">
      <section v-for="st in OPS_STATUS_FLOW" :key="st" class="board__col">
        <header class="board__col-head">
          <DsTag :color="OPS_STATUS_META[st].color" size="sm">{{ OPS_STATUS_META[st].label }}</DsTag>
          <span class="board__count">{{ column(st).length }}</span>
          <span class="board__spacer" />
          <DsButton
            v-if="st === 'review' && column(st).length"
            variant="text"
            size="sm"
            @click="batchDone(st)"
          >
            全部验收
          </DsButton>
        </header>
        <div class="board__list">
          <article v-for="t in column(st)" :key="t.id" class="board__card" :class="{ 'is-overdue': t.overdue }">
            <div class="board__card-head">
              <DsTag :color="OPS_TYPE_META[t.type]?.color || 'neutral'" size="sm">
                {{ OPS_TYPE_META[t.type]?.label || t.type }}
              </DsTag>
              <DsTag v-if="t.priority === 'high'" color="danger" size="sm">高优</DsTag>
              <DsTag v-if="t.overdue" color="danger" size="sm">已逾期</DsTag>
              <span class="board__spacer" />
              <DsButton variant="text" size="sm" @click="openEdit(t)">编辑</DsButton>
            </div>
            <b class="board__title">{{ t.title }}</b>
            <p class="board__desc">{{ t.description || '（未填写交付说明）' }}</p>
            <div class="board__meta">
              <span>负责人：{{ t.assigneeName || '未指派' }}</span>
              <span>截止：{{ formatTime(t.dueAt) || '未设置' }}</span>
            </div>
            <div v-if="t.sourceType" class="board__source">
              来源：{{ sourceLabel(t.sourceType) }} · {{ t.sourceTitle || `#${t.sourceId}` }}
              <DsButton variant="text" size="sm" @click="openSource(t)">打开</DsButton>
            </div>
            <div class="board__card-foot">
              <DsButton v-if="prevStatus(st)" variant="text" size="sm" @click="toStatus(t, prevStatus(st))">
                ← {{ statusText(prevStatus(st)) }}
              </DsButton>
              <span class="board__spacer" />
              <DsButton v-if="nextStatus(st)" variant="text" size="sm" @click="toStatus(t, nextStatus(st))">
                {{ statusText(nextStatus(st)) }} →
              </DsButton>
            </div>
          </article>
          <div v-if="!column(st).length" class="board__empty">暂无任务</div>
        </div>
      </section>
    </div>

    <BaseDrawer v-model:visible="drawerOpen" :title="form.id ? `编辑任务 #${form.id}` : '新建生产任务'" size="620px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top">
        <template #field-description>
          <DsInput v-model="form.description" type="textarea" :rows="4" placeholder="写清交付物与验收标准" />
        </template>
        <template #field-dueAt>
          <DsDatePicker v-model="form.dueAt" type="datetime" placeholder="留空表示无截止日期" />
        </template>
      </BaseForm>
      <p v-if="form.sourceTitle" class="board__hint">关联来源：{{ sourceLabel(form.sourceType) }} · {{ form.sourceTitle }}</p>
      <template #footer>
        <div class="board__foot">
          <DsButton v-if="form.id" variant="text" size="md" @click="onRemove">删除任务</DsButton>
          <span class="board__spacer" />
          <DsButton variant="default" size="md" @click="drawerOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存任务</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <BaseDrawer v-model:visible="aiOpen" title="AI 拆解运营目标" size="560px">
      <div class="board__ai">
        <div class="board__ai-field">
          <div class="board__ai-label">运营目标</div>
          <DsInput v-model="aiForm.goal" type="textarea" :rows="3" placeholder="例：双十一在小红书做一轮胶原饮种草并沉淀 20 条线索" />
        </div>
        <div class="board__ai-field">
          <div class="board__ai-label">目标平台（可选）</div>
          <DsInput v-model="aiForm.platform" placeholder="如 小红书 / 不限" />
        </div>
        <div class="board__ai-row">
          <div class="board__ai-field">
            <div class="board__ai-label">统一截止时间（可选）</div>
            <DsDatePicker v-model="aiForm.dueAt" type="datetime" placeholder="留空不设截止" />
          </div>
          <div class="board__ai-field">
            <div class="board__ai-label">任务数量（1~8）</div>
            <DsInputNumber v-model="aiForm.limit" :min="1" :max="8" :precision="0" />
          </div>
        </div>
        <DsAlert
          v-if="aiResult"
          type="success"
          :title="`已创建 ${aiResult.created?.length || 0} 条任务${aiResult.failures?.length ? `，失败 ${aiResult.failures.length} 条` : ''}`"
          :description="`模型 ${aiResult.model || '—'} · ${aiResult.latencyMs ?? '—'} ms`"
        />
        <div v-for="c in aiResult?.created || []" :key="c.id" class="board__ai-item">
          <DsTag :color="OPS_TYPE_META[c.type]?.color || 'neutral'" size="sm">{{ OPS_TYPE_META[c.type]?.label || c.type }}</DsTag>
          <span>{{ c.title }}</span>
        </div>
        <p class="board__hint">AI 只产出可执行的任务清单，不替用户确认；生成后仍可逐条指派、改期或删除。模型未配置或输出不合法时不会生成占位任务。</p>
      </div>
      <template #footer>
        <div class="board__foot">
          <span class="board__spacer" />
          <DsButton variant="default" size="md" @click="aiOpen = false">关闭</DsButton>
          <DsButton variant="primary" size="md" :loading="aiRunning" :disabled="!aiForm.goal.trim()" @click="runAi">
            生成任务
          </DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useToast } from '@ds';
import { opsApi, OPS_STATUS_FLOW, OPS_STATUS_META, OPS_TYPE_META } from '@/api/ops';
import { authApi } from '@/api/auth';

/** 内容生产协作台：看板 / 指派 / 截止 / 状态流转 / AI 目标拆解。 */
const toast = useToast();
const route = useRoute();
const router = useRouter();

const tasks = ref<any[]>([]);
const stats = ref<any>({ byStatus: { todo: 0, doing: 0, review: 0, done: 0 }, overdue: 0, dueSoon: 0, total: 0 });
const users = ref<any[]>([]);
const filterAssignee = ref<number | ''>('');
const filterPriority = ref('');
const onlyOverdue = ref(false);

const drawerOpen = ref(false);
const saving = ref(false);
const formRef = ref<any>(null);
const aiOpen = ref(false);
const aiRunning = ref(false);
const aiResult = ref<any>(null);

const form = reactive<any>({
  id: null,
  title: '',
  type: 'content',
  priority: 'medium',
  status: 'todo',
  assigneeId: null,
  assigneeName: '',
  dueAt: '',
  description: '',
  sourceType: null,
  sourceId: null,
  sourceTitle: '',
});
const aiForm = reactive<any>({ goal: '', platform: '', dueAt: '', limit: 5 });

const TYPE_OPTIONS = [
  { label: '选题', value: 'topic' },
  { label: '创作', value: 'content' },
  { label: '审核', value: 'review' },
  { label: '发布', value: 'publish' },
  { label: '自定义', value: 'custom' },
];
const PRIORITY_OPTIONS = [
  { label: '低', value: 'low' },
  { label: '中', value: 'medium' },
  { label: '高', value: 'high' },
];
const STATUS_OPTIONS = OPS_STATUS_FLOW.map((s) => ({ label: OPS_STATUS_META[s].label, value: s }));
const priorityFilterOptions = [{ label: '全部优先级', value: '' }, ...PRIORITY_OPTIONS];
const memberOptions = computed(() =>
  users.value.map((u) => ({ label: u.name || u.userName || u.email || `用户 #${u.id}`, value: u.id })),
);
const assigneeOptions = computed(() => [{ label: '全部负责人', value: '' }, ...memberOptions.value]);
const formAssigneeOptions = computed(() => [{ label: '暂不指派', value: '' }, ...memberOptions.value]);

const fields = computed(() => [
  { prop: 'title', label: '任务标题', required: true, span: 24 },
  { prop: 'type', label: '任务类型', type: 'select', span: 12, options: TYPE_OPTIONS },
  { prop: 'priority', label: '优先级', type: 'select', span: 12, options: PRIORITY_OPTIONS },
  { prop: 'assigneeId', label: '负责人', type: 'select', span: 12, options: formAssigneeOptions.value },
  { prop: 'status', label: '状态', type: 'select', span: 12, options: STATUS_OPTIONS },
  { prop: 'dueAt', label: '截止时间', span: 12 },
  { prop: 'description', label: '交付说明 / 验收标准', span: 24 },
]);

const statCards = computed(() => [
  { key: 'todo', label: '待办', value: stats.value.byStatus?.todo ?? 0 },
  { key: 'doing', label: '进行中', value: stats.value.byStatus?.doing ?? 0 },
  { key: 'review', label: '待验收', value: stats.value.byStatus?.review ?? 0 },
  { key: 'done', label: '已完成', value: stats.value.byStatus?.done ?? 0 },
  { key: 'overdue', label: '已逾期', value: stats.value.overdue ?? 0, danger: true },
  { key: 'dueSoon', label: '7 天内到期', value: stats.value.dueSoon ?? 0 },
]);

function column(status: string): any[] {
  return tasks.value.filter((t) => t.status === status);
}
function prevStatus(s: string): string | null {
  const i = OPS_STATUS_FLOW.indexOf(s);
  return i > 0 ? OPS_STATUS_FLOW[i - 1] : null;
}
function nextStatus(s: string): string | null {
  const i = OPS_STATUS_FLOW.indexOf(s);
  return i >= 0 && i < OPS_STATUS_FLOW.length - 1 ? OPS_STATUS_FLOW[i + 1] : null;
}

function formatTime(v?: string | Date | null): string {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function toPicker(v?: string | Date | null): string {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function toIso(v: string): string | undefined {
  if (!v) return undefined;
  const d = new Date(v.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}
function sourceLabel(v: string): string {
  return { content: '内容', topic: '选题', goal: 'AI 拆解目标' }[v] || v || '来源';
}
function sourcePath(t: any): string | null {
  if (t.sourceType === 'content' && t.sourceId) return `/create/content?contentId=${t.sourceId}`;
  if (t.sourceType === 'topic') return '/create/topics';
  return null;
}
function go(path: string): void {
  router.push(path);
}
function statusText(s: string | null): string {
  return s ? OPS_STATUS_META[s]?.label || s : '';
}
function toStatus(t: any, s: string | null): void {
  if (s) void move(t, s);
}
function openSource(t: any): void {
  const p = sourcePath(t);
  if (p) go(p);
}

async function load(): Promise<void> {
  try {
    const [list, st] = await Promise.all([
      opsApi.list({
        page: 1,
        pageSize: 200,
        assigneeId: filterAssignee.value || undefined,
        priority: filterPriority.value || undefined,
        overdue: onlyOverdue.value ? 'true' : undefined,
      }),
      opsApi.stats(),
    ]);
    tasks.value = list?.list || [];
    stats.value = st || stats.value;
  } catch (e: any) {
    toast.error(e?.message || '协作任务加载失败');
  }
}

async function loadUsers(): Promise<void> {
  try {
    const res: any = await authApi.listUsers();
    users.value = Array.isArray(res) ? res : res?.list || [];
  } catch {
    /* 成员接口不可用时仍可手填负责人 */
  }
}

function resetForm(): void {
  Object.assign(form, {
    id: null,
    title: '',
    type: 'content',
    priority: 'medium',
    status: 'todo',
    assigneeId: null,
    assigneeName: '',
    dueAt: '',
    description: '',
    sourceType: null,
    sourceId: null,
    sourceTitle: '',
  });
}

/** 从创作台跳来时带上内容 ID 与标题，预填一张「完成内容生产」工单 */
function openCreate(prefill?: { title?: string; sourceType?: string; sourceId?: number; sourceTitle?: string }): void {
  resetForm();
  if (prefill) {
    form.title = prefill.title || '完成内容生产';
    form.sourceType = prefill.sourceType || null;
    form.sourceId = prefill.sourceId ?? null;
    form.sourceTitle = prefill.sourceTitle || '';
  }
  drawerOpen.value = true;
}

function openEdit(t: any): void {
  resetForm();
  Object.assign(form, {
    id: t.id,
    title: t.title,
    type: t.type,
    priority: t.priority,
    status: t.status,
    assigneeId: t.assigneeId ?? null,
    assigneeName: t.assigneeName || '',
    dueAt: toPicker(t.dueAt),
    description: t.description || '',
    sourceType: t.sourceType || null,
    sourceId: t.sourceId ?? null,
    sourceTitle: t.sourceTitle || '',
  });
  drawerOpen.value = true;
}

function buildDto(): any {
  const assignee = users.value.find((u) => Number(u.id) === Number(form.assigneeId));
  return {
    title: String(form.title || '').trim(),
    description: form.description || undefined,
    type: form.type,
    priority: form.priority,
    status: form.status,
    assigneeId: form.assigneeId || undefined,
    assigneeName: assignee?.name || assignee?.userName || form.assigneeName || undefined,
    dueAt: toIso(form.dueAt),
    sourceType: form.sourceType || undefined,
    sourceId: form.sourceId || undefined,
    sourceTitle: form.sourceTitle || undefined,
  };
}

async function onSave(): Promise<void> {
  if (!String(form.title || '').trim()) {
    toast.error('请填写任务标题');
    return;
  }
  saving.value = true;
  try {
    const dto = buildDto();
    if (form.id) await opsApi.update(Number(form.id), dto);
    else await opsApi.create(dto);
    toast.success(form.id ? '任务已更新' : '任务已创建');
    drawerOpen.value = false;
    await load();
  } catch (e: any) {
    toast.error(e?.message || '保存任务失败');
  } finally {
    saving.value = false;
  }
}

async function onRemove(): Promise<void> {
  if (!form.id) return;
  try {
    await opsApi.remove(Number(form.id));
    toast.success('任务已删除');
    drawerOpen.value = false;
    await load();
  } catch (e: any) {
    toast.error(e?.message || '删除任务失败');
  }
}

async function move(t: any, status: string): Promise<void> {
  try {
    await opsApi.update(t.id, { status });
    await load();
  } catch (e: any) {
    toast.error(e?.message || '状态流转失败');
  }
}

async function batchDone(status: string): Promise<void> {
  const ids = column(status).map((t) => t.id);
  if (!ids.length) return;
  try {
    const res: any = await opsApi.batchStatus(ids, 'done');
    toast.success(`已验收 ${res?.updated?.length || 0} 条任务`);
    await load();
  } catch (e: any) {
    toast.error(e?.message || '批量验收失败');
  }
}

function openAi(): void {
  aiResult.value = null;
  aiOpen.value = true;
}

async function runAi(): Promise<void> {
  aiRunning.value = true;
  try {
    const res: any = await opsApi.aiBreakdown({
      goal: aiForm.goal.trim(),
      platform: aiForm.platform.trim() || undefined,
      dueAt: toIso(aiForm.dueAt),
      limit: Number(aiForm.limit) || 5,
    });
    aiResult.value = res;
    toast.success(`已生成 ${res?.created?.length || 0} 条任务`);
    await load();
  } catch (e: any) {
    toast.error(e?.message || 'AI 拆解失败');
  } finally {
    aiRunning.value = false;
  }
}

watch([filterAssignee, filterPriority, onlyOverdue], () => void load());

onMounted(async () => {
  await Promise.all([load(), loadUsers()]);
  const q = route.query;
  if (q.contentId) {
    openCreate({
      title: `完成「${String(q.title || `内容 #${q.contentId}`)}」的生产与发布`,
      sourceType: 'content',
      sourceId: Number(q.contentId),
      sourceTitle: String(q.title || `内容 #${q.contentId}`),
    });
  }
});
</script>

<style scoped>
.board {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.board__bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.board__bar > :first-child,
.board__bar > :nth-child(2) {
  width: 170px;
}
.board__switch {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--ds-text-2);
  font-size: var(--ds-font-xs);
}
.board__spacer {
  flex: 1;
}
.board__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
}
.board__stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 14px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
}
.board__stat span {
  color: var(--ds-text-2);
  font-size: var(--ds-font-xs);
}
.board__stat b {
  font-size: 22px;
  line-height: 1.2;
}
.board__stat.is-danger b {
  color: var(--ds-danger);
}
.board__cols {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.board__col {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
}
.board__col-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ds-border);
}
.board__count {
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.board__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px;
  min-height: 180px;
}
.board__card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg);
}
.board__card.is-overdue {
  border-color: var(--ds-danger);
}
.board__card-head,
.board__card-foot {
  display: flex;
  align-items: center;
  gap: 4px;
}
.board__title {
  font-size: var(--ds-font-sm);
  line-height: 1.5;
  word-break: break-word;
}
.board__desc {
  margin: 0;
  color: var(--ds-text-2);
  font-size: var(--ds-font-xs);
  line-height: 1.6;
  word-break: break-word;
}
.board__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.board__source {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
  word-break: break-word;
}
.board__empty {
  padding: 24px 8px;
  text-align: center;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.board__ai {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.board__ai-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.board__ai-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.board__ai-label {
  color: var(--ds-text-2);
  font-size: var(--ds-font-xs);
}
.board__ai-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
  color: var(--ds-text-2);
  font-size: var(--ds-font-xs);
}
.board__hint {
  margin: 0;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
  line-height: 1.7;
}
.board__foot {
  display: flex;
  align-items: center;
  gap: 8px;
}
@media (max-width: 1100px) {
  .board__cols {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
