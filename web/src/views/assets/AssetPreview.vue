<template>
  <div class="pv">
    <img v-if="kind === 'image'" :src="url" :alt="row?.name || ''" />
    <video v-else-if="kind === 'video'" :src="url" controls />
    <audio v-else-if="kind === 'audio'" :src="url" controls />
    <EmptyState v-else text="该类型不支持在线预览" icon="File" size="sm" />
    <div class="pv__meta">
      <span>{{ row?.name }}</span>
      <span>{{ formatSize(row?.sizeBytes || 0) }}</span>
      <span v-if="row?.metadata?.width">· {{ row.metadata.width }}×{{ row.metadata.height }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { assetRawUrl } from '@/api/assets';
import { formatSize, previewable } from '@/constants/asset';

/** 素材预览：图片 / 视频 / 音频直接渲染，文档提示下载查看。 */
const props = defineProps<{ row: any }>();

const kind = computed(() => previewable(props.row));
const url = computed(() => assetRawUrl(props.row));
</script>

<style scoped>
.pv {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pv img,
.pv video {
  max-width: 100%;
  max-height: 60vh;
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
}
.pv audio {
  width: 100%;
}
.pv__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
</style>
