<template>
  <div class="img-page">
    <div class="img-page__panel">
      <div class="row">
        <DsSelect v-model="form.mode" :options="modeOptions" style="width: 130px" />
        <DsSelect v-model="form.modelId" :options="modelOptions" placeholder="图像模型" style="width: 220px" />
        <DsSelect v-model="form.size" :options="sizeOptions" style="width: 150px" />
        <DsInput v-model.number="form.n" type="number" style="width: 90px" />
        <DsSelect v-model="form.style" :options="styleOptions" style="width: 140px" />
        <DsInput v-model.number="form.seed" type="number" placeholder="种子" style="width: 110px" />
      </div>

      <DsInput
        v-model="form.prompt"
        type="textarea"
        :rows="4"
        placeholder="描述画面：主体、风格、构图、光线、色调..."
      />
      <DsInput
        v-model="form.negativePrompt"
        type="textarea"
        :rows="2"
        placeholder="负面提示词（可选）：不希望出现的元素，如 模糊、低清、多余手指"
      />

      <div v-if="form.mode === 'img2img'" class="pick">
        <span>{{ file?.name || '选择一张原图（图生图）' }}</span>
        <input type="file" accept="image/*" @change="onPick" />
      </div>

      <div class="actions">
        <DsButton variant="primary" size="md" :loading="loading" @click="doGenerate">
          {{ form.mode === 'text2img' ? '生成图片' : '开始图生图' }}
        </DsButton>
        <span class="hint">{{ hint }}</span>
      </div>
    </div>

    <div v-if="results.length" class="grid">
      <div v-for="(img, i) in results" :key="i" class="card">
        <img :src="img.url || dataUrl(img.b64Json)" :alt="`生成图 ${i + 1}`" />
        <div class="card__bar">
          <DsTag size="sm" color="brand">{{ form.size }}</DsTag>
          <DsButton variant="text" size="sm" @click="saveToAsset(img)">保存到素材库</DsButton>
        </div>
      </div>
    </div>
    <EmptyState v-else-if="!loading" text="输入提示词生成封面 / 配图，或上传原图做图生图" />

    <Panel title="生成历史">
      <div v-if="!history.length" class="empty">暂无生成记录，生成一次后自动留存，可复用提示词与参数。</div>
      <div v-else class="grid">
        <div v-for="h in history" :key="h.id" class="card">
          <img :src="h.images?.[0]?.url || dataUrl(h.images?.[0]?.b64Json)" :alt="h.prompt" />
          <div class="card__meta" :title="h.prompt">{{ h.prompt }}</div>
          <div class="card__bar">
            <DsTag size="sm" color="brand">{{ h.mode === 'img2img' ? '图生图' : '文生图' }}</DsTag>
            <div class="card__ops">
              <DsButton variant="text" size="sm" @click="reuse(h)">复用</DsButton>
              <DsButton variant="text" size="sm" @click="saveHistory(h)">存素材</DsButton>
              <DsButton variant="text" size="sm" @click="removeHistory(h)">删除</DsButton>
            </div>
          </div>
        </div>
      </div>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useToast } from '@ds';
import { aiApi } from '@/api/ai';
import { assetsApi } from '@/api/assets';
import EmptyState from '@/components/EmptyState.vue';

const toast = useToast();
const loading = ref(false);
const modelOptions = ref<{ label: string; value: number }[]>([]);
const results = ref<any[]>([]);
const history = ref<any[]>([]);
const file = ref<File | null>(null);
const fileBase64 = ref('');

const form = reactive<Record<string, any>>({
  mode: 'text2img',
  modelId: undefined,
  prompt: '',
  negativePrompt: '',
  size: '1024x1024',
  style: '',
  seed: undefined,
  n: 1,
});

const modeOptions = [
  { label: '文生图', value: 'text2img' },
  { label: '图生图', value: 'img2img' },
];
const sizeOptions = [
  { label: '1:1 1024', value: '1024x1024' },
  { label: '16:9 横版', value: '1792x1024' },
  { label: '9:16 竖版', value: '1024x1792' },
  { label: '512 小图', value: '512x512' },
];
const styleOptions = [
  { label: '默认风格', value: '' },
  { label: '写实摄影', value: 'realistic' },
  { label: '插画手绘', value: 'illustration' },
  { label: '电影质感', value: 'cinematic' },
  { label: '极简留白', value: 'minimal' },
];

const hint = computed(() =>
  form.mode === 'text2img'
    ? '说明：接入图像模型后返回真实图片；支持负面提示词 / 风格 / 种子控制。'
    : '图生图会以原图为基础按提示词编辑。',
);

onMounted(async () => {
  try {
    const res: any = await aiApi.listModels({ page: 1, pageSize: 100 });
    modelOptions.value = (res.list || [])
      .filter((m: any) => m.capability === 'image' && m.enabled)
      .map((m: any) => ({ label: m.displayName, value: m.id }));
  } catch {
    /* 忽略：未登记图像模型时使用默认模型 */
  }
  await loadHistory();
});

function dataUrl(b64?: string): string {
  return b64 ? `data:image/png;base64,${b64}` : '';
}

async function loadHistory(): Promise<void> {
  try {
    const res: any = await aiApi.imageHistory({ page: 1, pageSize: 12 });
    history.value = res.list || [];
  } catch {
    history.value = [];
  }
}

function onPick(e: Event): void {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0] || null;
  file.value = f;
  fileBase64.value = '';
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    fileBase64.value = String(reader.result || '');
  };
  reader.readAsDataURL(f);
}

async function doGenerate(): Promise<void> {
  if (!form.prompt?.trim()) {
    toast.error('请填写提示词');
    return;
  }
  if (form.mode === 'img2img' && !fileBase64.value) {
    toast.error('请先选择原图');
    return;
  }
  loading.value = true;
  results.value = [];
  const extra = {
    negativePrompt: form.negativePrompt || undefined,
    style: form.style || undefined,
    seed: form.seed === '' || form.seed === undefined ? undefined : Number(form.seed),
  };
  try {
    const res: any =
      form.mode === 'text2img'
        ? await aiApi.generateImage({
            modelId: form.modelId,
            prompt: form.prompt,
            size: form.size,
            n: Number(form.n) || 1,
            responseFormat: 'url',
            ...extra,
          })
        : await aiApi.editImage({
            modelId: form.modelId,
            imageBase64: fileBase64.value,
            prompt: form.prompt,
            size: form.size,
            ...extra,
          });
    results.value = res.images || [];
    if (!results.value.length) toast.info('模型未返回图片');
    await loadHistory();
  } catch (e: any) {
    toast.error(e?.message || '生成失败');
  } finally {
    loading.value = false;
  }
}

function reuse(h: any): void {
  form.mode = h.mode || 'text2img';
  form.prompt = h.prompt || '';
  form.negativePrompt = h.negativePrompt || '';
  form.size = h.size || form.size;
  form.style = h.style || '';
  form.seed = h.seed ?? undefined;
  toast.success('已复用该记录的提示词与参数');
}

async function saveToAsset(img: any): Promise<void> {
  const src = img?.url || dataUrl(img?.b64Json);
  if (!src) {
    toast.error('图片地址为空，无法保存');
    return;
  }
  try {
    const blob = await (await fetch(src)).blob();
    const f = new File([blob], `ai-image-${Date.now()}.png`, { type: blob.type || 'image/png' });
    await assetsApi.upload(f, { source: 'ai', name: f.name, modelName: 'demo-image' });
    toast.success('已保存到素材中心');
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  }
}

function saveHistory(h: any): void {
  saveToAsset(h.images?.[0] || {});
}

async function removeHistory(h: any): Promise<void> {
  if (!window.confirm('确认删除这条生成记录？')) return;
  try {
    await aiApi.removeImageGeneration(h.id);
    toast.success('已删除');
    await loadHistory();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}
</script>

<style scoped>
.img-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.img-page__panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: var(--ds-bg, #fff);
  border: 1px solid var(--ds-border, #eaecef);
  border-radius: 14px;
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.pick {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  color: #6b7280;
}
.actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.hint {
  color: #9aa0aa;
  font-size: 12px;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 14px;
}
.card {
  background: var(--ds-bg, #fff);
  border: 1px solid var(--ds-border, #eaecef);
  border-radius: 12px;
  overflow: hidden;
}
.card img {
  display: block;
  width: 100%;
  aspect-ratio: 1 / 1;
  object-fit: cover;
  background: #f6f7fb;
}
.card__meta {
  padding: 6px 10px 0;
  font-size: 12px;
  color: #6b7280;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.card__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
}
.card__ops {
  display: flex;
  gap: 2px;
}
.empty {
  padding: 16px;
  text-align: center;
  color: var(--ds-text-3, #9aa0aa);
  font-size: 12px;
}
</style>
