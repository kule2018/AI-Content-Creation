<template>
  <div class="review">
    <DsAlert
      type="warning"
      :description="`仅对 AI 生成稿校验人工修改率（低于 ${minRatio}% 不允许通过，体现「AI 辅助而非替代」）；人工原创内容无此限制。`"
    />

    <BaseTable ref="tableRef" :columns="columns" :fetch="fetchData" searchable :action-width="90">
      <template #col-editRatio="{ row }">
        <div v-if="row.aiRawVersion" class="ratio">
          <DsProgress :value="row.editRatio" :status="editRatioOk(row.editRatio, minRatio) ? 'success' : 'danger'" />
          <span>{{ row.editRatio }}%</span>
        </div>
        <DsTag v-else size="sm" color="success">人工原创</DsTag>
      </template>
      <template #action="{ row }">
        <DsButton variant="text" size="sm" @click="openReview(row)">审核</DsButton>
      </template>
    </BaseTable>

    <BaseDrawer v-model:visible="drawer" :title="`审核 · ${current?.title || ''}`" size="860px" fullscreen>
      <div class="cmp" v-if="current">
        <div class="cmp__col">
          <label>AI 原稿</label>
          <pre class="cmp__box">{{ current.aiRawVersion || '（无 AI 原稿）' }}</pre>
        </div>
        <div class="cmp__col">
          <label>人工修改后</label>
          <pre class="cmp__box">{{ current.body }}</pre>
        </div>
      </div>

      <div class="cmp__meta" v-if="current">
        <DsTag v-if="current.aiRawVersion" :color="editRatioOk(current.editRatio, minRatio) ? 'success' : 'danger'" size="sm">
          修改率 {{ current.editRatio }}%（阈值 {{ minRatio }}%）
        </DsTag>
        <DsTag v-else size="sm" color="success">人工原创（无修改率要求）</DsTag>
        <span class="cmp__hint">模型 {{ current.aiModel || '—' }} · 创建人 {{ current.createdBy || '—' }}</span>
      </div>

      <div class="cmp__field">
        <label>审核备注</label>
        <DsInput v-model="note" type="textarea" :rows="2" placeholder="通过 / 驳回理由" />
      </div>

      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">关闭</DsButton>
          <DsButton variant="danger" size="md" :loading="doing" @click="onReview('rejected')">驳回</DsButton>
          <DsButton variant="primary" size="md" :loading="doing" @click="onReview('approved')">通过</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { contentApi, DEFAULT_MIN_EDIT_RATIO, editRatioOk } from '@/api/content';

/** 审核队列：AI 原稿与人工稿对照 + 修改率卡口。 */

const toast = useToast();
const minRatio = DEFAULT_MIN_EDIT_RATIO;
const tableRef = ref<any>(null);
const drawer = ref(false);
const doing = ref(false);
const current = ref<any>(null);
const note = ref('');

const columns: TableColumn[] = [
  { prop: 'title', label: '标题', minWidth: 220 },
  { prop: 'aiModel', label: 'AI 模型', width: 130 },
  { prop: 'editRatio', label: '人工修改率', width: 170 },
  { prop: 'createdBy', label: '提交人', width: 110 },
  { prop: 'topic', label: '选题', width: 120 },
  { prop: 'updatedAt', label: '提交时间', minWidth: 160 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return contentApi.list({ page: q.page, pageSize: q.pageSize, keyword: q.keyword, reviewStatus: 'pending' });
}

function openReview(row: any): void {
  current.value = { ...row };
  note.value = '';
  drawer.value = true;
}

async function onReview(action: string): Promise<void> {
  if (!current.value) return;
  doing.value = true;
  try {
    const updated = await contentApi.review(current.value.id, { action, note: note.value, minEditRatio: minRatio });
    toast.success(action === 'approved' ? `#${updated.id} 审核通过` : `#${updated.id} 已驳回`);
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '审核失败');
  } finally {
    doing.value = false;
  }
}
</script>

<style scoped>
.review {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ratio {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ratio > :first-child {
  flex: 1;
}
.cmp {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.cmp__col label {
  display: block;
  margin-bottom: 6px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.cmp__box {
  margin: 0;
  padding: 12px;
  height: 320px;
  overflow: auto;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-sm);
  line-height: 1.8;
  white-space: pre-wrap;
}
.cmp__meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
}
.cmp__hint {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.cmp__field {
  margin-top: 14px;
}
.cmp__field label {
  display: block;
  margin-bottom: 6px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
@media (max-width: 960px) {
  .cmp {
    grid-template-columns: 1fr;
  }
}
</style>
