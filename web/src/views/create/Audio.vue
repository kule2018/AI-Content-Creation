<template>
  <div class="audio-page">
    <DsAlert
      type="info"
      description="文本转语音（TTS）用于口播配音：输入文案 → 选择音色 → 生成音频 → 试听 / 保存到素材中心，供视频合成使用。"
    />

    <div class="audio-page__panel">
      <div class="row">
        <DsSelect v-model="form.modelId" :options="modelOptions" placeholder="语音模型" style="width: 240px" />
        <DsSelect v-model="form.voice" :options="voiceOptions" style="width: 160px" />
        <DsSelect v-model="form.format" :options="formatOptions" style="width: 120px" />
        <DsInput v-model.number="form.speed" type="number" style="width: 110px" placeholder="语速 80-200" />
      </div>

      <DsInput v-model="form.text" type="textarea" :rows="6" placeholder="输入要配音的文案..." />

      <div class="actions">
        <DsButton variant="primary" size="md" :loading="loading" @click="doTts">生成配音</DsButton>
        <DsButton v-if="audioSrc" variant="default" size="md" @click="saveToAsset">保存到素材库</DsButton>
        <span class="hint">{{ hint }}</span>
      </div>

      <audio v-if="audioSrc" :src="audioSrc" controls class="player" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useToast } from '@ds';
import { aiApi } from '@/api/ai';
import { assetsApi } from '@/api/assets';

const toast = useToast();
const loading = ref(false);
const modelOptions = ref<{ label: string; value: number }[]>([]);
const audioSrc = ref('');
const audioBase64 = ref('');
const mimeType = ref('audio/wav');

const form = reactive<Record<string, any>>({
  modelId: undefined,
  text: '',
  voice: 'alloy',
  format: 'wav',
  speed: 100,
});

const voiceOptions = [
  { label: 'Alloy 通用', value: 'alloy' },
  { label: 'Echo 沉稳', value: 'echo' },
  { label: 'Fable 叙事', value: 'fable' },
  { label: 'Onyx 浑厚', value: 'onyx' },
  { label: 'Nova 明亮', value: 'nova' },
  { label: 'Shimmer 柔和', value: 'shimmer' },
];
const formatOptions = [
  { label: 'WAV', value: 'wav' },
  { label: 'MP3', value: 'mp3' },
  { label: 'OPUS', value: 'opus' },
];

const hint = computed(() => '演示模式返回短提示音；接入语音模型后返回真实配音。');

onMounted(async () => {
  try {
    const res: any = await aiApi.listModels({ page: 1, pageSize: 100 });
    modelOptions.value = (res.list || [])
      .filter((m: any) => m.enabled && m.capability === 'audio')
      .map((m: any) => ({ label: m.displayName, value: m.id }));
  } catch {
    /* 忽略 */
  }
});

async function doTts(): Promise<void> {
  if (!form.text?.trim()) {
    toast.error('请输入要配音的文案');
    return;
  }
  loading.value = true;
  try {
    const res: any = await aiApi.tts({
      modelId: form.modelId,
      text: form.text,
      voice: form.voice,
      format: form.format,
      speed: Number(form.speed) || 100,
    });
    audioBase64.value = res.audioBase64 || '';
    mimeType.value = res.mimeType || 'audio/wav';
    if (!audioBase64.value) {
      toast.info('模型未返回音频');
      audioSrc.value = '';
      return;
    }
    audioSrc.value = `data:${mimeType.value};base64,${audioBase64.value}`;
    toast.success('配音生成完成');
  } catch (e: any) {
    toast.error(e?.message || '生成失败');
  } finally {
    loading.value = false;
  }
}

async function saveToAsset(): Promise<void> {
  if (!audioBase64.value) return;
  try {
    const binary = atob(audioBase64.value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const ext = mimeType.value.includes('mpeg') ? 'mp3' : mimeType.value.includes('opus') ? 'opus' : 'wav';
    const f = new File([bytes], `tts-${Date.now()}.${ext}`, { type: mimeType.value });
    await assetsApi.upload(f, { source: 'ai', name: f.name, modelName: 'demo-tts' });
    toast.success('已保存到素材中心');
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  }
}
</script>

<style scoped>
.audio-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.audio-page__panel {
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
.actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.hint {
  color: #9aa0aa;
  font-size: 12px;
}
.player {
  width: 100%;
  max-width: 520px;
}
</style>
