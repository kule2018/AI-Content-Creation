<template>
  <div class="video">
    <DsAlert
      type="info"
      description="视频 / 文本 / 数字人 / 批量混剪任务统一进入队列执行，完成后自动写入素材中心，可在任务行点「播放」预览。视频模型需登记 capability=video；数字人与混剪由服务端 ffmpeg 真实渲染，不产出占位文件。"
    />
    <DsAlert v-if="capabilityText" :type="capabilities?.ffmpeg ? 'info' : 'warning'" title="渲染能力" :description="capabilityText" />

    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      add-btn
      add-text="新建生成任务"
      searchable
      :action-width="200"
      @add="openCreate"
    >
      <template #search>
        <div class="filters">
          <DsSelect
            v-model="filterType"
            :options="[
              { label: '全部类型', value: '' },
              { label: '视频', value: 'video' },
              { label: '文本', value: 'text' },
              { label: '配音', value: 'tts' },
              { label: '数字人', value: 'avatar' },
              { label: '批量混剪', value: 'mixcut' },
            ]"
          />
          <DsSelect v-model="filterStatus" :options="[{ label: '全部状态', value: '' }, { label: '队列中', value: 'queued' }, { label: '执行中', value: 'running' }, { label: '已完成', value: 'completed' }, { label: '失败', value: 'failed' }]" />
        </div>
      </template>
      <template #col-type="{ row }">
        <DsTag :color="typeColor(row.type)" size="sm">{{ typeLabel(row.type) }}</DsTag>
      </template>
      <template #col-status="{ row }">
        <DsTag :color="statusColor(row.status)" size="sm">{{ statusLabel(row.status) }}</DsTag>
      </template>
      <template #col-progress="{ row }">
        <div class="prog">
          <DsProgress :percentage="row.progress" :status="row.status === 'failed' ? 'exception' : undefined" />
        </div>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton v-if="row.status === 'failed'" variant="text" size="sm" @click="onRetry(row)">重试</DsButton>
          <DsButton v-if="row.resultAssetId" variant="text" size="sm" @click="openResult(row)">播放</DsButton>
          <DsButton v-if="row.resultAssetId" variant="text" size="sm" @click="goAsset">素材</DsButton>
        </div>
      </template>
    </BaseTable>

    <Panel title="即时混剪预览（同步出片，不排队）">
      <div class="quick">
        <div class="quick__field">
          <div class="quick__label">视频片段（按勾选顺序拼接，已选 {{ quick.clipAssetIds.length }} 个）</div>
          <div v-if="!videoAssets.length" class="quick__empty">素材中心还没有视频素材，请先上传或由视频生成任务产出。</div>
          <div v-else class="asset-picker">
            <label v-for="a in videoAssets" :key="a.id" class="asset-picker__item">
              <DsCheckbox v-model="quick.clipAssetIds" :value="a.id" size="sm" />
              <span>#{{ a.id }} {{ a.name || '未命名素材' }}</span>
            </label>
          </div>
        </div>
        <div class="quick__row">
          <div class="quick__field">
            <div class="quick__label">每段截取秒数（留空用整段）</div>
            <DsInputNumber v-model="quick.segmentSec" :min="1" :max="60" :precision="0" />
          </div>
          <div class="quick__field">
            <div class="quick__label">转场</div>
            <DsSelect v-model="quick.transition" :options="TRANSITION_OPTIONS" />
          </div>
          <div class="quick__field">
            <div class="quick__label">背景音乐（可选）</div>
            <DsSelect v-model="quick.bgmAssetId" :options="audioOptions" placeholder="不加 BGM" />
          </div>
          <div class="quick__field">
            <div class="quick__label">成片最长秒数</div>
            <DsInputNumber v-model="quick.maxDurationSec" :min="5" :max="600" :precision="0" />
          </div>
        </div>
        <div class="quick__foot">
          <span class="quick__hint">即时混剪同步返回成片并登记为素材；大批量请用上方「新建生成任务 → 批量混剪」入队执行。能力不可用时不会伪造成片。</span>
          <DsButton variant="primary" size="sm" :loading="quickRunning" :disabled="!quick.clipAssetIds.length" @click="runQuickMixCut">
            立即混剪预览
          </DsButton>
        </div>
      </div>
    </Panel>

    <BaseDrawer v-model:visible="drawer" title="新建生成任务" size="620px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top">
        <template #field-prompt>
          <DsInput v-model="form.prompt" type="textarea" :rows="4" :placeholder="promptPlaceholder" />
        </template>
        <template #field-clipAssetIds>
          <div v-if="!videoAssets.length" class="quick__empty">素材中心还没有视频素材，请先上传或由视频生成任务产出。</div>
          <div v-else class="asset-picker">
            <label v-for="a in videoAssets" :key="a.id" class="asset-picker__item">
              <DsCheckbox v-model="form.clipAssetIds" :value="a.id" size="sm" />
              <span>#{{ a.id }} {{ a.name || '未命名素材' }}</span>
            </label>
          </div>
        </template>
        <template #field-imageAssetId>
          <DsSelect v-model="form.imageAssetId" :options="imageOptions" placeholder="选择形象图" />
        </template>
        <template #field-audioAssetId>
          <DsSelect v-model="form.audioAssetId" :options="audioOptions" placeholder="留空则按口播文案走 TTS" />
        </template>
        <template #field-bgmAssetId>
          <DsSelect v-model="form.bgmAssetId" :options="audioOptions" placeholder="不加 BGM" />
        </template>
      </BaseForm>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSubmit">提交任务</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <BaseDrawer v-model:visible="resultVisible" :title="`生成结果 · 任务 #${currentTask?.id ?? ''}`" size="680px">
      <div v-if="resultLoading" class="result-tip">加载中…</div>
      <template v-else-if="resultAsset">
        <AssetPreview :row="resultAsset" />
        <div v-if="!playable" class="result-tip">
          该产物不是可播放的媒体文件（多为改造前的占位 JSON）。请先在「AI 能力 → 模型」登记
          capability=video 的视频模型，再重新提交任务。
        </div>
        <div class="result-foot">
          <DsButton variant="default" size="sm" @click="openRaw">新窗口打开</DsButton>
          <DsButton variant="text" size="sm" @click="goAsset">在素材中心打开</DsButton>
        </div>
      </template>
      <div v-else-if="resultError" class="result-tip">{{ resultError }}</div>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useToast, type TableColumn } from '@ds';
import { contentApi } from '@/api/content';
import { aiApi } from '@/api/ai';
import { assetsApi, assetRawUrl } from '@/api/assets';
import AssetPreview from '@/views/assets/AssetPreview.vue';

/** 视频 / 文本 / 数字人 / 批量混剪：提交入队、进度跟踪、即时混剪预览、结果写入素材中心。 */

const toast = useToast();
const router = useRouter();
const tableRef = ref<any>(null);
const drawer = ref(false);
const saving = ref(false);
const formRef = ref<any>(null);
const modelOptions = ref<{ label: string; value: number }[]>([]);
const filterType = ref('');
const filterStatus = ref('');
const resultVisible = ref(false);
const resultLoading = ref(false);
const resultAsset = ref<any>(null);
const resultError = ref('');
const currentTask = ref<any>(null);

const capabilities = ref<any>(null);
const videoAssets = ref<any[]>([]);
const imageAssets = ref<any[]>([]);
const audioAssets = ref<any[]>([]);
const quickRunning = ref(false);

const TRANSITION_OPTIONS = [
  { label: '硬切', value: 'none' },
  { label: '交叉淡化', value: 'fade' },
];

const form = reactive<Record<string, any>>({
  type: 'video',
  modelId: undefined,
  prompt: '',
  imageUrl: '',
  size: '',
  duration: undefined,
  imageAssetId: undefined,
  audioAssetId: undefined,
  text: '',
  zoom: true,
  clipAssetIds: [] as number[],
  segmentSec: undefined,
  transition: 'none',
  bgmAssetId: undefined,
  maxDurationSec: undefined,
});

const quick = reactive<{
  clipAssetIds: number[];
  segmentSec: number | null;
  transition: string;
  bgmAssetId: number | null;
  maxDurationSec: number | null;
}>({
  clipAssetIds: [],
  segmentSec: null,
  transition: 'none',
  bgmAssetId: null,
  maxDurationSec: 90,
});

/** 产物是否可直接播放（历史占位 JSON 不算） */
const playable = computed(() => ['video', 'audio', 'image'].includes(resultAsset.value?.type));

const capabilityText = computed(() => {
  const c = capabilities.value;
  if (!c) return '';
  const state = `ffmpeg ${c.ffmpeg ? '可用' : '不可用'} · 混剪 ${c.mixcut ? '可用' : '不可用'} · 数字人 ${c.avatar ? '可用' : '不可用'} · TTS ${c.tts ? '已配置' : '未配置'}`;
  return `${state}。${(c.hints || []).join('；')}`;
});

const promptPlaceholder = computed(() => {
  if (form.type === 'mixcut') return '可留空：批量混剪按所选片段顺序执行，提示词仅作备注';
  if (form.type === 'avatar') return '可留空：数字人以「口播文案」或配音素材为准';
  return '描述要生成的视频 / 文本内容';
});

const assetOptions = (list: any[]) =>
  list.map((a) => ({ label: `#${a.id} ${a.name || '未命名素材'}`, value: a.id }));
const imageOptions = computed(() => assetOptions(imageAssets.value));
const audioOptions = computed(() => assetOptions(audioAssets.value));

const fields = computed(() => {
  const list: any[] = [
    {
      prop: 'type',
      label: '任务类型',
      type: 'select',
      required: true,
      span: 12,
      options: [
        { label: '视频', value: 'video' },
        { label: '文本', value: 'text' },
        { label: '配音', value: 'tts' },
        { label: '数字人', value: 'avatar' },
        { label: '批量混剪', value: 'mixcut' },
      ],
    },
    { prop: 'modelId', label: '模型（文本 / 视频类；ffmpeg 渲染类可留空）', type: 'select', span: 12, options: modelOptions.value },
    { prop: 'prompt', label: '提示词 / 备注', span: 24 },
  ];
  if (form.type === 'video') {
    list.push(
      { prop: 'imageUrl', label: '首帧图片 URL（图生视频）', span: 24, placeholder: 'https://.../first-frame.png，留空则文生视频' },
      { prop: 'size', label: '分辨率', span: 12, placeholder: '如 1280x720，留空用模型默认' },
      { prop: 'duration', label: '时长（秒）', span: 12, type: 'number', placeholder: '留空用模型默认' },
    );
  } else if (form.type === 'avatar') {
    list.push(
      { prop: 'imageAssetId', label: '数字人形象图（必选）', span: 24 },
      { prop: 'audioAssetId', label: '配音素材（可选，留空用 TTS）', span: 24 },
      { prop: 'text', label: '口播文案（未选配音素材时用于 TTS）', type: 'textarea', span: 24 },
      { prop: 'zoom', label: '开启推镜效果', type: 'switch', span: 12 },
    );
  } else if (form.type === 'mixcut') {
    list.push(
      { prop: 'clipAssetIds', label: '视频片段（必选，按勾选顺序拼接）', span: 24 },
      { prop: 'segmentSec', label: '每段截取秒数', type: 'number', span: 12, placeholder: '留空用整段' },
      { prop: 'transition', label: '转场', type: 'select', span: 12, options: TRANSITION_OPTIONS },
      { prop: 'bgmAssetId', label: '背景音乐（可选）', span: 12 },
      { prop: 'maxDurationSec', label: '成片最长秒数', type: 'number', span: 12 },
    );
  }
  return list;
});

const columns: TableColumn[] = [
  { prop: 'id', label: 'ID', width: 70 },
  { prop: 'type', label: '类型', width: 90, align: 'center' },
  { prop: 'modelKey', label: '模型', width: 150 },
  { prop: 'prompt', label: '提示词', minWidth: 260 },
  { prop: 'status', label: '状态', width: 110, align: 'center' },
  { prop: 'progress', label: '进度', width: 150 },
  { prop: 'createdBy', label: '提交人', width: 110 },
  { prop: 'errorMessage', label: '错误', minWidth: 180 },
];

function typeLabel(v: string): string {
  return { video: '视频', text: '文本', tts: '配音', avatar: '数字人', mixcut: '批量混剪' }[v] || v || '—';
}
function typeColor(v: string): string {
  return { video: 'warning', text: 'brand', tts: 'success', avatar: 'brand', mixcut: 'warning' }[v] || 'neutral';
}
function statusLabel(v: string): string {
  return { queued: '队列中', running: '执行中', completed: '已完成', failed: '失败', pending: '待处理' }[v] || v || '—';
}
function statusColor(v: string): string {
  return { queued: 'brand', running: 'warning', completed: 'success', failed: 'danger', pending: 'neutral' }[v] || 'neutral';
}

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return contentApi.listGenerations({
    page: q.page,
    pageSize: q.pageSize,
    keyword: q.keyword,
    type: filterType.value || undefined,
    status: filterStatus.value || undefined,
  });
}

watch([filterType, filterStatus], () => tableRef.value?.reload());

/** 失败任务显式重试：队列不会自动重投终态任务，必须由用户重新提交 */
async function onRetry(row: any): Promise<void> {
  try {
    await contentApi.retryGeneration(row.id);
    toast.success('已重新提交任务');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '重试失败');
  }
}

async function loadSideData(): Promise<void> {
  try {
    const m = await aiApi.listModels({ page: 1, pageSize: 100 });
    modelOptions.value = (m.list || []).map((x: any) => ({ label: `${x.displayName}（${x.capability}）`, value: x.id }));
  } catch {
    /* 忽略 */
  }
  try {
    capabilities.value = await contentApi.renderCapabilities();
  } catch {
    /* 能力探针失败不影响任务提交 */
  }
  try {
    const [v, i, a] = await Promise.all([
      assetsApi.list({ page: 1, pageSize: 100, type: 'video' }),
      assetsApi.list({ page: 1, pageSize: 100, type: 'image' }),
      assetsApi.list({ page: 1, pageSize: 100, type: 'audio' }),
    ]);
    videoAssets.value = v?.list || [];
    imageAssets.value = i?.list || [];
    audioAssets.value = a?.list || [];
  } catch {
    /* 素材列表失败时保留空态提示 */
  }
}

onMounted(async () => {
  await loadSideData();
  // 有任务在跑时轮询刷新进度（真实环境由 WebSocket 推送）
  timer = setInterval(() => tableRef.value?.reload(), 3000);
});

let timer: any = null;
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});

function openCreate(): void {
  form.type = 'video';
  form.modelId = undefined;
  form.prompt = '';
  form.imageUrl = '';
  form.size = '';
  form.duration = undefined;
  form.imageAssetId = undefined;
  form.audioAssetId = undefined;
  form.text = '';
  form.zoom = true;
  form.clipAssetIds = [];
  form.segmentSec = undefined;
  form.transition = 'none';
  form.bgmAssetId = undefined;
  form.maxDurationSec = undefined;
  drawer.value = true;
}

/** 打开生成结果：直接拉素材详情在本页播放，不用跳到素材中心 */
async function openResult(row: any): Promise<void> {
  currentTask.value = row;
  resultAsset.value = null;
  resultError.value = '';
  resultVisible.value = true;
  resultLoading.value = true;
  try {
    const asset = await assetsApi.detail(row.resultAssetId);
    if (asset) resultAsset.value = asset;
    else resultError.value = '未找到该任务的结果素材，可能已被删除';
  } catch (e: any) {
    resultError.value = e?.message || '结果加载失败';
  } finally {
    resultLoading.value = false;
  }
}

function openRaw(): void {
  const url = assetRawUrl(resultAsset.value);
  if (url) window.open(url, '_blank');
}

/** 数字人 / 混剪参数按服务端 runRenderTask 的约定组装，素材同时写 assetKeys 便于回溯 */
function buildTaskPayload(): { prompt: string; params?: Record<string, any>; assetKeys?: string[] } | null {
  const params: Record<string, any> = {};
  const assetKeys: number[] = [];
  const fallbackPrompt =
    form.type === 'mixcut' ? '按所选片段顺序批量混剪' : form.type === 'avatar' ? '数字人口播成片' : '';
  const prompt = String(form.prompt || '').trim() || fallbackPrompt;
  if (!prompt) {
    toast.error('请填写提示词');
    return null;
  }

  if (form.type === 'video') {
    if (form.imageUrl?.trim()) params.imageUrl = form.imageUrl.trim();
    if (form.size?.trim()) params.size = form.size.trim();
    if (Number(form.duration) > 0) params.duration = Number(form.duration);
  } else if (form.type === 'avatar') {
    if (!form.imageAssetId) {
      toast.error('请选择数字人形象图');
      return null;
    }
    params.imageAssetId = Number(form.imageAssetId);
    assetKeys.push(Number(form.imageAssetId));
    if (form.audioAssetId) {
      params.audioAssetId = Number(form.audioAssetId);
      assetKeys.push(Number(form.audioAssetId));
    }
    if (String(form.text || '').trim()) params.text = String(form.text).trim();
    params.zoom = form.zoom !== false;
  } else if (form.type === 'mixcut') {
    const ids = (form.clipAssetIds || []).map(Number).filter((n) => Number.isFinite(n));
    if (!ids.length) {
      toast.error('请至少勾选一个视频片段');
      return null;
    }
    params.clipAssetIds = ids;
    assetKeys.push(...ids);
    if (Number(form.segmentSec) > 0) params.segmentSec = Number(form.segmentSec);
    if (form.transition === 'fade') params.transition = 'fade';
    if (form.bgmAssetId) {
      params.bgmAssetId = Number(form.bgmAssetId);
      assetKeys.push(Number(form.bgmAssetId));
    }
    if (Number(form.maxDurationSec) > 0) params.maxDurationSec = Number(form.maxDurationSec);
  }

  return {
    prompt,
    params: Object.keys(params).length ? params : undefined,
    assetKeys: assetKeys.length ? assetKeys.map(String) : undefined,
  };
}

async function onSubmit(): Promise<void> {
  const payload = buildTaskPayload();
  if (!payload) return;
  saving.value = true;
  try {
    await contentApi.createGeneration({ type: form.type, modelId: form.modelId, ...payload });
    toast.success('任务已入队');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '提交失败');
  } finally {
    saving.value = false;
  }
}

/** 即时混剪：调用 /contents/render/mixcut，同步出片并写入素材中心 */
async function runQuickMixCut(): Promise<void> {
  if (!quick.clipAssetIds.length) {
    toast.error('请至少勾选一个视频片段');
    return;
  }
  if (capabilities.value && !capabilities.value.mixcut) {
    toast.warning(`当前实例不支持即时混剪：${capabilities.value.hints?.[0] || 'ffmpeg 不可用'}`);
    return;
  }
  quickRunning.value = true;
  try {
    const res: any = await contentApi.renderMixCut({
      clipAssetIds: quick.clipAssetIds.map(Number),
      segmentSec: Number(quick.segmentSec) > 0 ? Number(quick.segmentSec) : undefined,
      transition: quick.transition,
      bgmAssetId: quick.bgmAssetId ? Number(quick.bgmAssetId) : undefined,
      maxDurationSec: Number(quick.maxDurationSec) > 0 ? Number(quick.maxDurationSec) : undefined,
    });
    if (!res?.supported || !res?.assetId) {
      toast.warning(res?.reason || '渲染未完成，未产出成片');
      return;
    }
    toast.success('混剪完成，成片已写入素材中心');
    await openResult({ id: '即时', resultAssetId: res.assetId });
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '即时混剪失败');
  } finally {
    quickRunning.value = false;
  }
}

function goAsset(): void {
  router.push('/assets/generated');
}
</script>

<style scoped>
.video {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.filters {
  display: flex;
  gap: 8px;
}
.filters > * {
  width: 150px;
}
.prog {
  padding: 4px 0;
}
.ops {
  display: flex;
  gap: 2px;
}
.quick {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.quick__row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}
.quick__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.quick__label {
  color: var(--ds-text-2);
  font-size: var(--ds-font-xs);
}
.quick__empty {
  padding: 12px;
  text-align: center;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
  border: 1px dashed var(--ds-border);
  border-radius: var(--ds-radius-sm);
}
.asset-picker {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 6px;
  max-height: 180px;
  overflow: auto;
  padding: 2px;
}
.asset-picker__item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius-sm);
  cursor: pointer;
  min-width: 0;
}
.asset-picker__item span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ds-text-2);
  font-size: var(--ds-font-xs);
}
.quick__foot {
  display: flex;
  align-items: center;
  gap: 12px;
}
.quick__hint {
  flex: 1;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
  line-height: 1.6;
}
.result-tip {
  padding: 10px 12px;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
  background: var(--ds-bg-soft);
  border-radius: var(--ds-radius);
}
.result-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
