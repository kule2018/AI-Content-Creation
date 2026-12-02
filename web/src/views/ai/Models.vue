<template>
  <div class="models">
    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      add-btn
      add-text="新增模型"
      searchable
      exportable
      :action-width="180"
      @add="openCreate"
    >
      <!-- 自定义筛选：能力 + 服务商，与内置关键字搜索并列 -->
      <template #search>
        <div class="filters">
          <DsSelect v-model="filterCap" :options="capOptions" placeholder="能力筛选" />
          <DsSelect v-model="filterProvider" :options="providerOptions" placeholder="服务商筛选" />
        </div>
      </template>

      <template #col-capability="{ row }">
        <DsTag :color="capColor(row.capability)" size="sm">{{ capLabel(row.capability) }}</DsTag>
      </template>
      <template #col-status="{ row }">
        <DsTag :color="statusColor(row.status)" size="sm">{{ statusLabel(row.status) }}</DsTag>
      </template>
      <template #col-enabled="{ row }">
        <DsTag :color="row.enabled ? 'success' : 'neutral'" size="sm">{{ row.enabled ? '启用' : '停用' }}</DsTag>
      </template>
      <template #col-latencyMs="{ row }">
        <span>{{ row.latencyMs ? `${row.latencyMs} ms` : '—' }}</span>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="openRun(row)">试跑</DsButton>
          <DsButton variant="text" size="sm" @click="onTest(row)">探测</DsButton>
          <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
          <DsButton variant="text" size="sm" @click="onRemove(row)">删除</DsButton>
        </div>
      </template>
    </BaseTable>

    <!-- 新增 / 编辑 -->
    <BaseDrawer v-model:visible="drawer" :title="editing ? '编辑模型' : '新增模型'" size="560px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top" />
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 试跑 -->
    <BaseDrawer v-model:visible="runDrawer" :title="`试跑 · ${running?.displayName || ''}`" size="640px">
      <div class="run">
        <div class="run__field">
          <label>提示词</label>
          <DsInput v-model="runPrompt" type="textarea" :rows="4" placeholder="输入要发送给模型的提示词" />
        </div>
        <div class="run__field">
          <label>temperature</label>
          <DsSlider v-model="runTemperature" :min="0" :max="1" :step="0.1" show-value />
        </div>
        <div class="run__ops">
          <DsButton variant="primary" size="md" :loading="runLoading" @click="doRun">执行</DsButton>
        </div>
        <div v-if="runResult" class="run__result">
          <div class="run__meta">
            模型 {{ runResult.model }} · 耗时 {{ runResult.latencyMs }}ms
            <span v-if="runResult.usage?.totalTokens"> · tokens {{ runResult.usage.totalTokens }}</span>
          </div>
          <pre class="run__text">{{ runResult.content }}</pre>
        </div>
      </div>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { confirm, useToast, type TableColumn } from '@ds';
import { aiApi } from '@/api/ai';

/** AI 模型配置：能力分级、采样参数、健康度探测与试跑。 */

const toast = useToast();
const tableRef = ref<any>(null);
const formRef = ref<any>(null);

const drawer = ref(false);
const saving = ref(false);
const editing = ref<any>(null);

const providers = ref<any[]>([]);
const filterCap = ref('');
const filterProvider = ref<number | ''>('');

/* ---------- 试跑 ---------- */
const runDrawer = ref(false);
const running = ref<any>(null);
const runPrompt = ref('你好，请用一句话介绍你自己。');
const runTemperature = ref(0.7);
const runLoading = ref(false);
const runResult = ref<any>(null);

const capOptions = [
  { label: '全部能力', value: '' },
  { label: '文本 text', value: 'text' },
  { label: '视频 video', value: 'video' },
  { label: '图片 image', value: 'image' },
  { label: '音频 audio', value: 'audio' },
  { label: '向量 embedding', value: 'embedding' },
];

const providerOptions = computed(() => [
  { label: '全部服务商', value: '' },
  ...providers.value.map((p) => ({ label: p.name, value: p.id })),
]);

const columns: TableColumn[] = [
  { prop: 'displayName', label: '模型', minWidth: 150 },
  { prop: 'modelKey', label: '模型标识', minWidth: 180 },
  { prop: 'providerName', label: '服务商', minWidth: 130 },
  { prop: 'capability', label: '能力', width: 100, align: 'center' },
  { prop: 'maxTokens', label: '最大 Token', width: 110, align: 'center' },
  { prop: 'status', label: '健康度', width: 100, align: 'center' },
  { prop: 'latencyMs', label: '延迟', width: 100, align: 'center' },
  { prop: 'enabled', label: '状态', width: 90, align: 'center' },
  { prop: 'remark', label: '备注', minWidth: 140 },
];

const form = reactive<Record<string, any>>({
  providerId: '',
  modelKey: '',
  displayName: '',
  capability: 'text',
  maxTokens: 4096,
  inputPrice: 0,
  outputPrice: 0,
  temperature: 0.7,
  enabled: true,
  remark: '',
});

const fields = computed(() => [
  {
    prop: 'providerId',
    label: '服务商',
    type: 'select',
    required: true,
    span: 12,
    options: providers.value.map((p) => ({ label: p.name, value: p.id })),
  },
  {
    prop: 'capability',
    label: '能力',
    type: 'select',
    required: true,
    span: 12,
    options: [
      { label: '文本', value: 'text' },
      { label: '视频', value: 'video' },
      { label: '图片', value: 'image' },
      { label: '音频（TTS）', value: 'audio' },
      { label: '向量', value: 'embedding' },
    ],
  },
  { prop: 'displayName', label: '展示名', type: 'input', required: true, span: 12, placeholder: '如 GPT-4o' },
  { prop: 'modelKey', label: '模型标识', type: 'input', required: true, span: 12, placeholder: '如 gpt-4o' },
  { prop: 'maxTokens', label: '最大 Token', type: 'number', span: 12 },
  { prop: 'temperature', label: '默认 temperature', type: 'slider', span: 12 },
  { prop: 'inputPrice', label: '输入单价（元 / 千 token）', type: 'number', span: 12 },
  { prop: 'outputPrice', label: '输出单价（元 / 千 token）', type: 'number', span: 12 },
  { prop: 'enabled', label: '是否启用', type: 'switch', span: 12 },
  { prop: 'remark', label: '备注', type: 'textarea', span: 24 },
]);

function capLabel(v: string): string {
  return { text: '文本', video: '视频', image: '图片', embedding: '向量' }[v] || v;
}
function capColor(v: string): string {
  return { text: 'brand', video: 'warning', image: 'success', embedding: 'neutral' }[v] || 'neutral';
}
function statusLabel(v: string): string {
  return { healthy: '健康', degraded: '降级', down: '不可用', unknown: '未探测' }[v] || v;
}
function statusColor(v: string): string {
  return { healthy: 'success', degraded: 'warning', down: 'danger', unknown: 'neutral' }[v] || 'neutral';
}

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return aiApi.listModels({
    page: q.page,
    pageSize: q.pageSize,
    keyword: q.keyword,
    capability: filterCap.value || undefined,
    providerId: filterProvider.value || undefined,
  });
}

watch([filterCap, filterProvider], () => tableRef.value?.reload());

onMounted(async () => {
  try {
    providers.value = await aiApi.listProviders();
  } catch (e: any) {
    toast.error(e?.message || '服务商加载失败');
  }
});

function openCreate(): void {
  editing.value = null;
  Object.assign(form, {
    providerId: providers.value[0]?.id ?? '',
    modelKey: '',
    displayName: '',
    capability: 'text',
    maxTokens: 4096,
    inputPrice: 0,
    outputPrice: 0,
    temperature: 0.7,
    enabled: true,
    remark: '',
  });
  drawer.value = true;
}

function openEdit(row: any): void {
  editing.value = row;
  Object.assign(form, {
    providerId: row.providerId,
    modelKey: row.modelKey,
    displayName: row.displayName,
    capability: row.capability,
    maxTokens: row.maxTokens,
    inputPrice: row.inputPrice ?? 0,
    outputPrice: row.outputPrice ?? 0,
    temperature: row.params?.temperature ?? 0.7,
    enabled: row.enabled,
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
    const { temperature, ...rest } = form as any;
    const payload = { ...rest, params: { temperature } };
    if (editing.value) await aiApi.updateModel(editing.value.id, payload);
    else await aiApi.createModel(payload);
    toast.success('保存成功');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onTest(row: any): Promise<void> {
  try {
    const res = await aiApi.testModel(row.id);
    if (res?.ok) toast.success(`${row.displayName} 探测正常（${res.latencyMs}ms）`);
    else toast.error(`${row.displayName} 探测失败：${res?.message}`);
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '探测失败');
  }
}

async function onRemove(row: any): Promise<void> {
  if (!(await confirm(`确认删除模型「${row.name || `#${row.id}`}」？`, '删除模型'))) return;
  try {
    await aiApi.removeModel(row.id);
    toast.success('已删除');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}

/* ---------- 试跑 ---------- */
function openRun(row: any): void {
  running.value = row;
  runResult.value = null;
  runTemperature.value = row.params?.temperature ?? 0.7;
  runDrawer.value = true;
}

async function doRun(): Promise<void> {
  if (!running.value) return;
  runLoading.value = true;
  try {
    runResult.value = await aiApi.invoke({
      modelId: running.value.id,
      prompt: runPrompt.value,
      params: { temperature: runTemperature.value },
    });
    toast.success('执行完成');
  } catch (e: any) {
    toast.error(e?.message || '执行失败');
  } finally {
    runLoading.value = false;
  }
}
</script>

<style scoped>
.models {
  display: flex;
  flex-direction: column;
}
.filters {
  display: flex;
  gap: 8px;
}
.filters > * {
  width: 180px;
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
.run {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.run__field label {
  display: block;
  margin-bottom: 6px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.run__result {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.run__meta {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.run__text {
  margin: 0;
  padding: 12px;
  max-height: 320px;
  overflow: auto;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-sm);
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
