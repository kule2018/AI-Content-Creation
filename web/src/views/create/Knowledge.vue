<template>
  <div class="kb">
    <DsAlert
      type="info"
      description="知识库用于「喂事实」而不是「喂文风」：产品参数、价格、售后政策、合规话术等。AI 生成时会自动匹配并前置注入，命中记录可在审计日志查看。"
    />

    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      add-btn
      add-text="新增知识"
      searchable
      exportable
      :action-width="170"
      @add="openCreate"
    >
      <template #search>
        <div class="kb__filters">
          <DsSelect v-model="filterType" :options="typeFilterOptions" />
          <DsButton variant="default" size="md" @click="matchOpen = true">匹配测试</DsButton>
        </div>
      </template>

      <template #col-type="{ row }">
        <DsTag :color="typeColor(row.type)" size="sm">{{ typeLabel(row.type) }}</DsTag>
      </template>
      <template #col-enabled="{ row }">
        <DsTag :color="row.enabled ? 'success' : 'neutral'" size="sm">{{ row.enabled ? '启用' : '停用' }}</DsTag>
      </template>
      <template #col-priority="{ row }">
        <b>{{ row.priority }}</b>
      </template>
      <template #col-content="{ row }">
        <span class="kb__excerpt" :title="row.content">{{ row.content }}</span>
      </template>
      <template #col-updatedAt="{ row }">{{ fmtTime(row.updatedAt) }}</template>
      <template #action="{ row }">
        <div class="kb__ops">
          <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
          <DsButton variant="text" size="sm" @click="onRemove(row)">删除</DsButton>
        </div>
      </template>
    </BaseTable>

    <!-- 新增 / 编辑 -->
    <BaseDrawer v-model:visible="drawer" :title="editing ? '编辑知识' : '新增知识'" size="620px">
      <div class="kb__form">
        <div class="kb__row">
          <div class="kb__field">
            <label>类型</label>
            <DsSelect v-model="form.type" :options="typeOptions" />
          </div>
          <div class="kb__field">
            <label>权重（0-100，越高越优先注入）</label>
            <DsInputNumber v-model="form.priority" :min="0" :max="100" :precision="0" />
          </div>
        </div>
        <div class="kb__field">
          <label>标题</label>
          <DsInput v-model="form.title" :maxlength="128" placeholder="如：轻野空气炸锅 K3 参数" />
        </div>
        <div class="kb__field">
          <label>内容（会原样注入 Prompt，请写确定性事实）</label>
          <DsInput v-model="form.content" type="textarea" :rows="8" placeholder="容量、功率、价格、保修政策等；不要写形容词堆砌" />
        </div>
        <div class="kb__field">
          <label>关键词（逗号分隔，用于匹配注入）</label>
          <DsInput v-model="form.tags" placeholder="空气炸锅,K3,参数,价格" />
        </div>
        <label class="kb__switch">
          <DsSwitch v-model="form.enabled" />
          <span>启用（停用后不再被生成引用）</span>
        </label>
      </div>
      <template #footer>
        <div class="kb__foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 匹配测试 -->
    <BaseDrawer v-model:visible="matchOpen" title="匹配测试" size="600px">
      <div class="kb__form">
        <DsAlert type="info" description="模拟一次生成：输入主题或正文片段，看会命中哪些知识、注入顺序如何。" />
        <div class="kb__field">
          <label>待匹配文本</label>
          <DsInput v-model="matchText" type="textarea" :rows="5" placeholder="如：空气炸锅 K3 的活动价和保修怎么说明？" />
        </div>
        <div class="kb__ops">
          <DsButton variant="primary" size="md" :loading="matching" :disabled="!matchText.trim()" @click="onMatch">
            开始匹配
          </DsButton>
        </div>
        <div v-if="matchResult.length" class="kb__hits">
          <div v-for="h in matchResult" :key="h.id" class="kb__hit">
            <DsTag :color="typeColor(h.type)" size="sm">{{ typeLabel(h.type) }}</DsTag>
            <b>{{ h.title }}</b>
            <span class="kb__score">相关度 {{ h.score }}</span>
          </div>
        </div>
        <div v-else-if="matched" class="kb__empty">没有命中任何知识，生成时不会注入参考块</div>
      </div>
      <template #footer>
        <div class="kb__foot">
          <DsButton variant="default" size="md" @click="matchOpen = false">关闭</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { confirm, useToast, type TableColumn } from '@ds';
import { knowledgeApi } from '@/api/knowledge';

/**
 * 品牌知识库：把「产品事实 / 价格 / 售后 / 合规话术」集中维护，
 * 生成时按关键词命中注入，减少模型编造，也方便运营统一口径。
 */
const toast = useToast();
const tableRef = ref<any>(null);
const drawer = ref(false);
const saving = ref(false);
const editing = ref<any>(null);
const filterType = ref('');

const matchOpen = ref(false);
const matchText = ref('');
const matching = ref(false);
const matched = ref(false);
const matchResult = ref<any[]>([]);

const TYPE_LABELS: Record<string, string> = {
  brand: '品牌调性',
  product: '产品信息',
  faq: '常见问题',
  policy: '合规话术',
  other: '其他',
};
const TYPE_COLORS: Record<string, string> = {
  brand: 'brand',
  product: 'success',
  faq: 'warning',
  policy: 'danger',
  other: 'neutral',
};
const typeOptions = [
  { label: '品牌调性', value: 'brand' },
  { label: '产品信息', value: 'product' },
  { label: '常见问题', value: 'faq' },
  { label: '合规话术', value: 'policy' },
  { label: '其他', value: 'other' },
];
const typeFilterOptions = [{ label: '全部类型', value: '' }, ...typeOptions];

const columns: TableColumn[] = [
  { prop: 'title', label: '标题', minWidth: 180 },
  { prop: 'type', label: '类型', width: 110, align: 'center' },
  { prop: 'content', label: '内容摘要', minWidth: 240 },
  { prop: 'tags', label: '关键词', minWidth: 160 },
  { prop: 'priority', label: '权重', width: 80, align: 'center' },
  { prop: 'enabled', label: '状态', width: 90, align: 'center' },
  { prop: 'updatedAt', label: '更新时间', width: 160 },
];

const form = reactive<any>({
  type: 'product',
  title: '',
  content: '',
  tags: '',
  priority: 10,
  enabled: true,
});

function typeLabel(v: string): string {
  return TYPE_LABELS[v] || v;
}
function typeColor(v: string): string {
  return TYPE_COLORS[v] || 'neutral';
}
function fmtTime(v?: string | Date): string {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const res: any = await knowledgeApi.list({
    page: q.page,
    pageSize: q.pageSize,
    keyword: q.keyword,
    type: filterType.value || undefined,
  });
  return { list: res.list || [], total: res.total || 0 };
}

watch(filterType, () => tableRef.value?.reload());

function openCreate(): void {
  editing.value = null;
  Object.assign(form, { type: 'product', title: '', content: '', tags: '', priority: 10, enabled: true });
  drawer.value = true;
}

function openEdit(row: any): void {
  editing.value = row;
  Object.assign(form, {
    type: row.type,
    title: row.title,
    content: row.content,
    tags: row.tags || '',
    priority: row.priority ?? 0,
    enabled: row.enabled !== false,
  });
  drawer.value = true;
}

async function onSave(): Promise<void> {
  if (!String(form.title).trim() || !String(form.content).trim()) {
    toast.error('标题与内容不能为空');
    return;
  }
  saving.value = true;
  try {
    if (editing.value) await knowledgeApi.update(editing.value.id, { ...form });
    else await knowledgeApi.create({ ...form });
    toast.success('已保存');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onRemove(row: any): Promise<void> {
  if (!(await confirm(`确认删除「${row.title}」？删除后生成不再引用该知识。`, '删除知识'))) return;
  try {
    await knowledgeApi.remove(row.id);
    toast.success('已删除');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}

async function onMatch(): Promise<void> {
  matching.value = true;
  matched.value = false;
  try {
    matchResult.value = await knowledgeApi.match({ text: matchText.value, limit: 5 });
    matched.value = true;
    if (!matchResult.value.length) toast.info('没有命中知识，生成时不会注入参考块');
  } catch (e: any) {
    toast.error(e?.message || '匹配失败');
  } finally {
    matching.value = false;
  }
}
</script>

<style scoped>
.kb {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.kb__filters {
  display: flex;
  align-items: center;
  gap: 8px;
}
.kb__excerpt {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ds-text-2);
}
.kb__ops {
  display: flex;
  gap: 2px;
}
.kb__form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.kb__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.kb__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.kb__field label {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.kb__switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.kb__foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.kb__hits {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.kb__hit {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius-sm);
  font-size: var(--ds-font-sm);
}
.kb__score {
  margin-left: auto;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.kb__empty {
  padding: 12px;
  text-align: center;
  color: var(--ds-text-3);
  font-size: var(--ds-font-sm);
}
</style>
