<template>
  <div class="prompts">
    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      add-btn
      add-text="新增模板"
      searchable
      exportable
      :action-width="200"
      @add="openCreate"
    >
      <template #search>
        <div class="filters">
          <DsSelect v-model="filterScene" :options="sceneOptions" placeholder="场景筛选" />
          <DsSelect v-model="filterPlatform" :options="platformOptions" placeholder="平台筛选" />
        </div>
      </template>

      <template #col-scene="{ row }">
        <DsTag color="brand" variant="soft" size="sm">{{ sceneLabel(row.scene) }}</DsTag>
      </template>
      <template #col-platform="{ row }">
        <span>{{ platformLabel(row.platform) }}</span>
      </template>
      <template #col-version="{ row }">
        <span>v{{ row.version }}</span>
      </template>
      <template #col-status="{ row }">
        <DsTag :color="statusColor(row.status)" size="sm">{{ statusLabel(row.status) }}</DsTag>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="openRun(row)">试跑</DsButton>
          <DsButton variant="text" size="sm" @click="openVersions(row)">版本</DsButton>
          <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
          <DsButton variant="text" size="sm" @click="onRemove(row)">删除</DsButton>
        </div>
      </template>
    </BaseTable>

    <!-- ============ 新增 / 编辑 ============ -->
    <BaseDrawer v-model:visible="drawer" :title="editing ? '编辑模板' : '新增模板'" size="680px" fullscreen>
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top">
        <!-- 正文：默认 3 行不够，这里用 8 行覆盖 -->
        <template #field-content>
          <DsInput
            v-model="form.content"
            type="textarea"
            :rows="8"
            placeholder="使用 {{变量名}} 声明占位，例如：为{{product}}写一条{{platform}}标题"
          />
        </template>
        <!-- 变量声明：结构化编辑 -->
        <template #field-variables>
          <div class="vars">
            <div v-for="(v, i) in form.variables" :key="i" class="vars__row">
              <DsInput v-model="v.key" placeholder="变量名" />
              <DsInput v-model="v.label" placeholder="说明" />
              <DsInput v-model="v.defaultValue" placeholder="默认值" />
              <DsCheckbox v-model="v.required">必填</DsCheckbox>
              <DsButton variant="text" size="sm" @click="form.variables.splice(i, 1)">移除</DsButton>
            </div>
            <DsButton variant="default" size="sm" @click="addVar">+ 添加变量</DsButton>
            <DsButton variant="text" size="sm" @click="autoVars">从正文自动识别</DsButton>
          </div>
        </template>
      </BaseForm>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- ============ 试跑 ============ -->
    <BaseDrawer v-model:visible="runDrawer" :title="`试跑 · ${current?.name || ''}`" size="720px" fullscreen>
      <div class="run">
        <div class="run__grid">
          <div class="run__field">
            <label>选择模型</label>
            <DsSelect v-model="runModelId" :options="modelOptions" placeholder="选择模型" />
          </div>
          <div class="run__field">
            <label>temperature</label>
            <DsSlider v-model="runTemperature" :min="0" :max="1" :step="0.1" show-value />
          </div>
        </div>

        <div class="run__field">
          <label>变量取值</label>
          <div v-if="runVars.length" class="vars">
            <div v-for="v in runVars" :key="v.key" class="vars__row">
              <DsInput v-model="v.value" :placeholder="v.key" />
              <span class="vars__key">{{ v.key }}<em v-if="v.required"> · 必填</em></span>
            </div>
          </div>
          <div v-else class="run__hint">该模板没有声明变量</div>
        </div>

        <div class="run__field">
          <label>渲染结果</label>
          <pre class="run__text">{{ rendered || '点击「渲染」生成' }}</pre>
        </div>

        <div class="run__ops">
          <DsButton variant="default" size="md" :loading="rendering" @click="doRender">渲染</DsButton>
          <DsButton variant="primary" size="md" :loading="runLoading" @click="doRun">渲染并调模型</DsButton>
        </div>

        <div v-if="runResult" class="run__field">
          <label>模型输出 · {{ runResult.model }} · {{ runResult.latencyMs }}ms</label>
          <pre class="run__text">{{ runResult.content }}</pre>
        </div>
      </div>
    </BaseDrawer>

    <!-- ============ 版本历史 ============ -->
    <BaseDrawer v-model:visible="verDrawer" :title="`版本历史 · ${current?.name || ''}`" size="560px">
      <div class="vers">
        <div v-for="v in versions" :key="v.id" class="vers__item">
          <div class="vers__head">
            <b>v{{ v.version }}</b>
            <span class="vers__meta">{{ v.createdBy || '—' }} · {{ v.changeNote || '无备注' }}</span>
            <DsButton variant="text" size="sm" @click="doRollback(v)">回滚到此版本</DsButton>
          </div>
          <pre class="vers__content">{{ v.content }}</pre>
        </div>
        <EmptyState v-if="!versions.length" text="暂无历史版本" size="sm" />
      </div>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { confirm, useToast, type TableColumn } from '@ds';
import { promptApi } from '@/api/prompt';
import { aiApi } from '@/api/ai';

/**
 * Prompt 模板管理。
 * 三条主线：模板 CRUD（正文变更自动生成版本快照）→ 变量渲染 → 挂模型试跑。
 */

const toast = useToast();
const tableRef = ref<any>(null);
const formRef = ref<any>(null);

const drawer = ref(false);
const saving = ref(false);
const editing = ref<any>(null);
const current = ref<any>(null);

const models = ref<any[]>([]);
const filterScene = ref('');
const filterPlatform = ref('');

/* ---------- 试跑状态 ---------- */
const runDrawer = ref(false);
const runModelId = ref<number | ''>('');
const runTemperature = ref(0.7);
const runVars = ref<any[]>([]);
const rendered = ref('');
const rendering = ref(false);
const runLoading = ref(false);
const runResult = ref<any>(null);

/* ---------- 版本 ---------- */
const verDrawer = ref(false);
const versions = ref<any[]>([]);

const sceneOptions = [
  { label: '全部场景', value: '' },
  { label: '标题', value: 'title' },
  { label: '正文', value: 'body' },
  { label: '话题标签', value: 'tags' },
  { label: '视频脚本', value: 'video' },
  { label: '评论回复', value: 'comment_reply' },
  { label: '私信留资', value: 'lead_reply' },
];

const platformOptions = [
  { label: '全部平台', value: '' },
  { label: '通用', value: '*' },
  { label: '抖音', value: 'douyin' },
  { label: '小红书', value: 'xiaohongshu' },
  { label: 'B站', value: 'bilibili' },
  { label: '快手', value: 'kuaishou' },
  { label: '视频号 / 公众号', value: 'wechat' },
];

const modelOptions = computed(() => [
  { label: '不调用模型（仅渲染）', value: '' },
  ...models.value.filter((m) => m.capability === 'text' && m.enabled).map((m) => ({ label: m.displayName, value: m.id })),
]);

const columns: TableColumn[] = [
  { prop: 'name', label: '模板名称', minWidth: 160 },
  { prop: 'code', label: '编码', minWidth: 170 },
  { prop: 'scene', label: '场景', width: 110, align: 'center' },
  { prop: 'platform', label: '平台', width: 110, align: 'center' },
  { prop: 'version', label: '版本', width: 80, align: 'center' },
  { prop: 'status', label: '状态', width: 90, align: 'center' },
  { prop: 'createdBy', label: '创建人', width: 110 },
];

const form = reactive<Record<string, any>>({
  name: '',
  code: '',
  scene: 'body',
  platform: '*',
  status: 'draft',
  content: '',
  variables: [] as any[],
  changeNote: '',
});

const fields = computed(() => [
  { prop: 'name', label: '模板名称', type: 'input', required: true, span: 12 },
  { prop: 'code', label: '编码', type: 'input', required: true, span: 12, placeholder: 'xhs.title.generate' },
  { prop: 'scene', label: '场景', type: 'select', span: 12, options: sceneOptions.filter((o) => o.value) },
  { prop: 'platform', label: '平台', type: 'select', span: 12, options: platformOptions.filter((o) => o.value) },
  {
    prop: 'status',
    label: '状态',
    type: 'select',
    span: 12,
    options: [
      { label: '草稿', value: 'draft' },
      { label: '已发布', value: 'published' },
      { label: '已归档', value: 'archived' },
    ],
  },
  { prop: 'changeNote', label: '本次改动说明', type: 'input', span: 12, placeholder: '写入版本快照' },
  { prop: 'content', label: '提示词正文', span: 24 },
  { prop: 'variables', label: '变量声明', span: 24 },
]);

function sceneLabel(v: string): string {
  return sceneOptions.find((o) => o.value === v)?.label || v;
}
function platformLabel(v: string): string {
  return platformOptions.find((o) => o.value === v)?.label || v;
}
function statusLabel(v: string): string {
  return { draft: '草稿', published: '已发布', archived: '已归档' }[v] || v;
}
function statusColor(v: string): string {
  return { draft: 'neutral', published: 'success', archived: 'warning' }[v] || 'neutral';
}

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return promptApi.list({
    page: q.page,
    pageSize: q.pageSize,
    keyword: q.keyword,
    scene: filterScene.value || undefined,
    platform: filterPlatform.value || undefined,
  });
}

watch([filterScene, filterPlatform], () => tableRef.value?.reload());

onMounted(async () => {
  try {
    const res = await aiApi.listModels({ page: 1, pageSize: 100 });
    models.value = res.list || [];
  } catch {
    /* 模型未配置时不影响模板浏览 */
  }
});

/* ---------- 编辑 ---------- */
function addVar(): void {
  form.variables.push({ key: '', label: '', defaultValue: '', required: true });
}

/** 从正文里扫出 {{xxx}}，补齐未声明的变量 */
function autoVars(): void {
  const found = new Set<string>();
  const re = /\{\{\s*([\w.-]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(form.content || ''))) found.add(m[1]);
  const exist = new Set(form.variables.map((v: any) => v.key));
  for (const key of found) if (!exist.has(key)) form.variables.push({ key, label: key, defaultValue: '', required: true });
  toast.info(`识别到 ${found.size} 个变量`);
}

function openCreate(): void {
  editing.value = null;
  Object.assign(form, {
    name: '',
    code: '',
    scene: 'body',
    platform: '*',
    status: 'draft',
    content: '',
    variables: [],
    changeNote: '',
  });
  drawer.value = true;
}

function openEdit(row: any): void {
  editing.value = row;
  Object.assign(form, {
    name: row.name,
    code: row.code,
    scene: row.scene,
    platform: row.platform,
    status: row.status,
    content: row.content,
    variables: (row.variables || []).map((v: any) => ({ ...v })),
    changeNote: '',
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
  if (!form.content.trim()) {
    toast.error('提示词正文不能为空');
    return;
  }
  saving.value = true;
  try {
    const payload = { ...form };
    if (editing.value) await promptApi.update(editing.value.id, payload);
    else await promptApi.create(payload);
    toast.success('保存成功');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onRemove(row: any): Promise<void> {
  if (!(await confirm(`确认删除 Prompt 模板「${row.name || `#${row.id}`}」？`, '删除模板'))) return;
  try {
    await promptApi.remove(row.id);
    toast.success('已删除');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}

/* ---------- 试跑 ---------- */
function openRun(row: any): void {
  current.value = row;
  runResult.value = null;
  rendered.value = '';
  runVars.value = (row.variables || []).map((v: any) => ({ ...v, value: v.defaultValue || '' }));
  runModelId.value = modelOptions.value[1]?.value ?? '';
  runDrawer.value = true;
}

function varValues(): Record<string, any> {
  const out: Record<string, any> = {};
  for (const v of runVars.value) if (v.value) out[v.key] = v.value;
  return out;
}

async function doRender(): Promise<void> {
  rendering.value = true;
  try {
    const res = await promptApi.render({ templateId: current.value.id, variables: varValues() });
    rendered.value = res.content;
    if (res.missing?.length) toast.warning(`缺少必填变量：${res.missing.join('、')}`);
  } catch (e: any) {
    toast.error(e?.message || '渲染失败');
  } finally {
    rendering.value = false;
  }
}

async function doRun(): Promise<void> {
  if (!runModelId.value) {
    toast.error('请先选择一个文本模型');
    return;
  }
  runLoading.value = true;
  try {
    const res = await promptApi.test({
      templateId: current.value.id,
      variables: varValues(),
      modelId: runModelId.value,
      params: { temperature: runTemperature.value },
    });
    rendered.value = res.rendered;
    runResult.value = res;
    toast.success('执行完成');
  } catch (e: any) {
    toast.error(e?.message || '执行失败');
  } finally {
    runLoading.value = false;
  }
}

/* ---------- 版本 ---------- */
async function openVersions(row: any): Promise<void> {
  current.value = row;
  verDrawer.value = true;
  try {
    const detail = await promptApi.detail(row.id);
    versions.value = detail.versions || [];
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  }
}

async function doRollback(v: any): Promise<void> {
  try {
    await promptApi.rollback(current.value.id, v.id);
    toast.success(`已回滚到 v${v.version}`);
    verDrawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '回滚失败');
  }
}
</script>

<style scoped>
.prompts {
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

/* 变量编辑 */
.vars {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.vars__row {
  display: grid;
  grid-template-columns: 1.2fr 1.2fr 1fr auto auto;
  gap: 8px;
  align-items: center;
}
.vars__key {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.vars__key em {
  font-style: normal;
  color: var(--ds-up);
}

/* 试跑面板 */
.run {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.run__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.run__field label {
  display: block;
  margin-bottom: 6px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.run__hint {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-3);
}
.run__ops {
  display: flex;
  gap: 8px;
}
.run__text {
  margin: 0;
  padding: 12px;
  max-height: 260px;
  overflow: auto;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-sm);
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-all;
}

/* 版本历史 */
.vers {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.vers__item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
}
.vers__head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.vers__meta {
  flex: 1;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.vers__content {
  margin: 0;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-2);
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
