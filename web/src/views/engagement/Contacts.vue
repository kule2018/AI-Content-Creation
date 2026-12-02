<template>
  <div class="contacts">
    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      selection
      searchable
      exportable
      :action-width="150"
      @selection-change="onSelectionChange"
    >
      <template #toolbar>
        <DsButton variant="default" size="md" @click="onMerge">
          合并选中客户{{ selectedCount ? `（${selectedCount}）` : '' }}
        </DsButton>
      </template>
      <template #col-platforms="{ row }">
        <span v-if="(row.platforms || []).length" class="tags">
          <DsTag v-for="p in row.platforms" :key="p" size="sm" color="brand">{{ platformLabel(p) }}</DsTag>
        </span>
        <span v-else class="muted">—</span>
      </template>
      <template #col-leadCount="{ row }">
        <span class="num">{{ row.leadCount || 0 }}</span>
      </template>
      <template #col-qualifiedCount="{ row }">
        <span class="num qualified">{{ row.qualifiedCount || 0 }}</span>
      </template>
      <template #col-aiScore="{ row }">
        <span class="ai-score" :class="scoreClass(row.aiScore)">{{ row.aiScore ?? '—' }}</span>
      </template>
      <template #col-lastContactAt="{ row }">{{ formatTime(row.lastContactAt) }}</template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="openDetail(row)">客户 360</DsButton>
          <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
        </div>
      </template>
    </BaseTable>

    <!-- 客户 360 -->
    <BaseDrawer v-model:visible="detailOpen" :title="`客户 360 · ${detail?.name || ''}`" size="680px">
      <div v-if="detail" class="detail">
        <div class="detail__head">
          <div class="detail__name">{{ detail.name }}</div>
          <span class="tags">
            <DsTag v-for="p in detail.platforms || []" :key="p" size="sm" color="brand">{{ platformLabel(p) }}</DsTag>
          </span>
          <span class="ai-score" :class="scoreClass(detail.aiScore)">{{ detail.aiScore ?? '—' }}</span>
        </div>
        <div class="detail__metrics">
          <div class="metric"><span class="metric__val">{{ detail.leadCount || 0 }}</span><span class="metric__label">线索数</span></div>
          <div class="metric"><span class="metric__val qualified">{{ detail.qualifiedCount || 0 }}</span><span class="metric__label">已转化</span></div>
          <div class="metric"><span class="metric__val">{{ formatTime(detail.lastContactAt) }}</span><span class="metric__label">最近联系</span></div>
        </div>
        <div v-if="detail.phone || detail.email || detail.remark" class="detail__meta">
          <span v-if="detail.phone">手机：{{ detail.phone }}</span>
          <span v-if="detail.email">邮箱：{{ detail.email }}</span>
          <span v-if="detail.remark">备注：{{ detail.remark }}</span>
        </div>

        <div class="detail__section">
          <div class="detail__section-title">名下线索（{{ (detail.leads || []).length }}）</div>
          <div class="lead-list">
            <div v-for="l in detail.leads" :key="l.id" class="lead-item">
              <span class="lead-item__id">#{{ l.id }}</span>
              <DsTag :color="leadStatusColor(l.contactStatus)" size="sm">{{ leadStatusLabel(l.contactStatus) }}</DsTag>
              <span class="lead-item__chain">{{ sourceChain(l) }}</span>
              <span class="lead-item__score" :class="scoreClass(l.aiScore)">{{ l.aiScore ?? '—' }}</span>
            </div>
            <div v-if="!(detail.leads || []).length" class="muted">暂无关联线索</div>
          </div>
        </div>

        <div class="detail__section">
          <div class="detail__section-title">跨线索跟进时间线</div>
          <div v-if="(detail.activities || []).length" class="timeline">
            <div v-for="a in detail.activities" :key="a.id" class="timeline__item">
              <span class="timeline__dot" :class="`is-${a.type}`" />
              <div class="timeline__body">
                <div class="timeline__head">
                  <DsTag size="sm" color="brand">{{ activityTypeLabel(a.type) }}</DsTag>
                  <span class="timeline__who">{{ a.operatorName || '系统' }}</span>
                  <span class="timeline__time">{{ formatTime(a.createdAt) }}</span>
                </div>
                <div class="timeline__content">{{ a.content }}</div>
              </div>
            </div>
          </div>
          <div v-else class="muted">暂无跟进记录</div>
        </div>
      </div>
    </BaseDrawer>

    <!-- 编辑客户 -->
    <BaseDrawer v-model:visible="editOpen" :title="`编辑客户 · #${editId ?? ''}`" size="480px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top" />
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="editOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { engagementApi, leadStatusColor, leadStatusLabel } from '@/api/engagement';
import { platformLabel } from '@/constants/platform';

/** 客户档案：同一客户跨平台线索归并、客户 360、合并与档案维护。 */

const toast = useToast();
const tableRef = ref<any>(null);
const selectedCount = ref(0);
const detailOpen = ref(false);
const detail = ref<any>(null);
const editOpen = ref(false);
const editId = ref<number | null>(null);
const saving = ref(false);
const formRef = ref<any>(null);
const form = reactive<Record<string, any>>({ name: '', phone: '', email: '', remark: '' });

const columns: TableColumn[] = [
  { prop: 'id', label: 'ID', width: 70 },
  { prop: 'name', label: '客户', minWidth: 130 },
  { prop: 'platforms', label: '平台覆盖', minWidth: 170 },
  { prop: 'leadCount', label: '线索数', width: 90, align: 'center' },
  { prop: 'qualifiedCount', label: '已转化', width: 90, align: 'center' },
  { prop: 'aiScore', label: '最高分', width: 90, align: 'center' },
  { prop: 'lastContactAt', label: '最近联系', width: 170 },
  { prop: 'phone', label: '手机', width: 120 },
  { prop: 'email', label: '邮箱', minWidth: 150 },
  { prop: 'remark', label: '备注', minWidth: 140 },
];

const fields = computed(() => [
  { prop: 'name', label: '客户姓名', type: 'input', span: 24 },
  { prop: 'phone', label: '手机号', type: 'input', span: 12 },
  { prop: 'email', label: '邮箱', type: 'input', span: 12 },
  { prop: 'remark', label: '备注', type: 'textarea', span: 24 },
]);

const ACT_TYPE: Record<string, string> = {
  note: '备注', call: '电话', wechat: '微信', dm: '私信', assign: '分配', status: '状态', system: '系统',
};

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return engagementApi.listContacts({ page: q.page, pageSize: q.pageSize, keyword: q.keyword });
}

function onSelectionChange(rows: any[]): void {
  selectedCount.value = (rows || []).length;
}

function scoreClass(score?: number): string {
  if (score === undefined || score === null) return 'ai-score--none';
  if (score >= 75) return 'ai-score--high';
  if (score >= 50) return 'ai-score--mid';
  return 'ai-score--low';
}

function formatTime(v?: any): string {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString('zh-CN', { hour12: false });
}

function activityTypeLabel(type: string): string {
  return ACT_TYPE[type] || type || '记录';
}

function sourceChain(row: any): string {
  const parts = [platformLabel(row.sourcePlatform)];
  if (row.sourceContentId) parts.push(`内容#${row.sourceContentId}`);
  if (row.sourceCommentId) parts.push(`评论#${row.sourceCommentId}`);
  if (row.sourceSessionId) parts.push(`会话#${row.sourceSessionId}`);
  return parts.join(' → ');
}

async function openDetail(row: any): Promise<void> {
  detailOpen.value = true;
  detail.value = null;
  try {
    detail.value = await engagementApi.getContact(row.id);
  } catch (e: any) {
    toast.error(e?.message || '客户详情加载失败');
  }
}

function openEdit(row: any): void {
  editId.value = row.id;
  Object.assign(form, {
    name: row.name || '',
    phone: row.phone || '',
    email: row.email || '',
    remark: row.remark || '',
  });
  editOpen.value = true;
}

async function onSave(): Promise<void> {
  if (!editId.value) return;
  saving.value = true;
  try {
    await engagementApi.updateContact(editId.value, { ...form });
    toast.success('客户档案已更新');
    editOpen.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onMerge(): Promise<void> {
  const rows = tableRef.value?.getSelection?.() || [];
  if (rows.length < 2) {
    toast.error('请至少勾选 2 个客户');
    return;
  }
  const primary = rows[0];
  const others = rows.slice(1);
  if (!window.confirm(`将 ${others.map((r: any) => r.name).join('、')} 合并到「${primary.name}」？`)) return;
  try {
    await engagementApi.mergeContacts(primary.id, { ids: others.map((r: any) => r.id) });
    toast.success('客户已合并');
    tableRef.value?.clearSelection?.();
    selectedCount.value = 0;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '合并失败');
  }
}
</script>

<style scoped>
.contacts {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.tags {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
}
.muted {
  color: #9aa0aa;
}
.num {
  font-weight: 600;
}
.qualified {
  color: #17a673;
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
.ai-score {
  display: inline-block;
  min-width: 36px;
  padding: 2px 8px;
  border-radius: 10px;
  font-weight: 600;
  font-size: var(--ds-font-sm);
}
.ai-score--high {
  background: rgba(23, 166, 115, 0.14);
  color: #17a673;
}
.ai-score--mid {
  background: rgba(232, 147, 58, 0.16);
  color: #e8933a;
}
.ai-score--low {
  background: rgba(120, 120, 130, 0.14);
  color: #6b7280;
}
.ai-score--none {
  color: #9aa0aa;
}

/* 客户 360 */
.detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.detail__head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.detail__name {
  font-size: 18px;
  font-weight: 700;
  color: #2b2f38;
}
.detail__metrics {
  display: flex;
  gap: 24px;
  padding: 12px 14px;
  border: 1px solid var(--ds-border, #eaecef);
  border-radius: 12px;
  background: #fafbfc;
}
.metric {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.metric__val {
  font-weight: 700;
  color: #2b2f38;
}
.metric__label {
  font-size: var(--ds-font-xs);
  color: #9aa0aa;
}
.detail__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  color: #4b5563;
  font-size: var(--ds-font-sm);
}
.detail__section-title {
  font-weight: 600;
  color: #2b2f38;
  margin-bottom: 8px;
}
.lead-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lead-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--ds-border, #eaecef);
  border-radius: 10px;
}
.lead-item__id {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #6b7280;
  font-size: var(--ds-font-xs);
}
.lead-item__chain {
  flex: 1;
  color: #4b5563;
  font-size: var(--ds-font-sm);
}
.lead-item__score {
  font-weight: 600;
}
.timeline {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.timeline__item {
  display: flex;
  gap: 10px;
}
.timeline__dot {
  width: 10px;
  height: 10px;
  margin-top: 6px;
  border-radius: 50%;
  background: #9aa0aa;
  flex: none;
}
.timeline__dot.is-call {
  background: #17a673;
}
.timeline__dot.is-wechat,
.timeline__dot.is-dm {
  background: #4d6bfe;
}
.timeline__dot.is-assign {
  background: #e8933a;
}
.timeline__dot.is-status {
  background: #9b5de5;
}
.timeline__body {
  flex: 1;
  border-bottom: 1px dashed var(--ds-border, #eaecef);
  padding-bottom: 10px;
}
.timeline__head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.timeline__who {
  font-size: var(--ds-font-sm);
  color: #4b5563;
}
.timeline__time {
  margin-left: auto;
  font-size: var(--ds-font-xs);
  color: #9aa0aa;
}
.timeline__content {
  margin-top: 4px;
  color: #2b2f38;
  font-size: var(--ds-font-sm);
  line-height: 1.6;
  white-space: pre-wrap;
}
</style>
