<template>
  <div class="studio">
    <DsAlert
      type="info"
      description="浏览器内完成图片裁剪、水印与封面生成，零后端依赖、不依赖任何原生图像库；处理结果可一键保存为新素材（mock / 真实后端通用）。"
    />

    <div class="studio__bar">
      <DsButton variant="primary" size="md" @click="pickFile">选择本地图片</DsButton>
      <DsButton variant="default" size="md" @click="openLib">从素材库选择</DsButton>
      <span v-if="ready" class="studio__dim">原图 {{ srcW }}×{{ srcH }} · 输出 {{ outSize || '—' }}</span>
      <span class="studio__spacer" />
      <DsButton variant="default" size="md" :disabled="!ready" @click="resetAll">重置</DsButton>
      <DsButton variant="default" size="md" :disabled="!ready" @click="download">下载</DsButton>
      <DsButton variant="primary" size="md" :disabled="!ready" @click="saveAsAsset">保存为新素材</DsButton>
    </div>

    <input ref="fileInput" type="file" accept="image/*" hidden @change="onFile" />

    <div class="studio__body">
      <!-- 左侧：画布 / 裁剪舞台 -->
      <div ref="stageRef" class="studio__stage">
        <div v-if="!ready" class="studio__empty">
          <IconFont name="Image" :size="42" />
          <p>请选择一张图片开始处理</p>
        </div>
        <template v-else>
          <img ref="imgRef" :src="srcUrl" class="studio__img" draggable="false" alt="source" />
          <div
            v-if="activeOp === 'crop' && imgRect.width"
            class="crop-box"
            :style="cropStyle"
            @pointerdown="onCropDown('move', $event)"
          >
            <span class="crop-grid" />
            <span class="crop-h" data-h="nw" @pointerdown.stop="onCropDown('nw', $event)" />
            <span class="crop-h" data-h="ne" @pointerdown.stop="onCropDown('ne', $event)" />
            <span class="crop-h" data-h="sw" @pointerdown.stop="onCropDown('sw', $event)" />
            <span class="crop-h" data-h="se" @pointerdown.stop="onCropDown('se', $event)" />
          </div>
        </template>
      </div>

      <!-- 右侧：操作面板 -->
      <div class="studio__side">
        <div class="tabs">
          <button
            v-for="t in TABS"
            :key="t.key"
            type="button"
            :class="{ active: activeOp === t.key }"
            @click="activeOp = t.key"
          >
            {{ t.label }}
          </button>
        </div>

        <!-- 裁剪 -->
        <div v-if="activeOp === 'crop'" class="panel">
          <div class="field-label">裁剪比例</div>
          <div class="chips">
            <button
              v-for="a in ASPECTS"
              :key="String(a.value)"
              type="button"
              :class="{ active: aspect === a.value }"
              @click="setAspect(a.value)"
            >
              {{ a.label }}
            </button>
          </div>
          <p class="hint">在左侧画面上拖拽选框移动 / 拉伸四角裁剪；比例锁定后四角保持约束。</p>
        </div>

        <!-- 水印 -->
        <div v-if="activeOp === 'wm'" class="panel">
          <div class="row">
            <DsSwitch v-model="wm.enabled" />
            <span>启用水印</span>
          </div>
          <div class="field-label">水印文字</div>
          <DsInput v-model="wm.text" placeholder="© 矩阵运营" :disabled="!wm.enabled" />
          <div class="field-label">位置</div>
          <div class="chips">
            <button
              v-for="p in WM_POSITIONS"
              :key="p.value"
              type="button"
              :class="{ active: wm.position === p.value }"
              :disabled="!wm.enabled"
              @click="wm.position = p.value"
            >
              {{ p.label }}
            </button>
          </div>
          <div class="field-label">字号（占宽 {{ wm.fontSizePct }}%）</div>
          <DsSlider v-model="wm.fontSizePct" :min="2" :max="20" :step="1" :disabled="!wm.enabled" show-value />
          <div class="field-label">不透明度 {{ Math.round(wm.opacity * 100) }}%</div>
          <DsSlider v-model="wm.opacity" :min="0.1" :max="1" :step="0.05" :disabled="!wm.enabled" show-value />
          <div class="row">
            <span>颜色</span>
            <input v-model="wm.color" type="color" :disabled="!wm.enabled" class="color" />
          </div>
          <div class="row">
            <DsSwitch v-model="wm.tile" :disabled="!wm.enabled" />
            <span>平铺水印</span>
          </div>
          <div v-if="!wm.tile" class="field-label">旋转 {{ wm.rotation }}°</div>
          <DsSlider
            v-if="!wm.tile"
            v-model="wm.rotation"
            :min="-45"
            :max="45"
            :step="1"
            :disabled="!wm.enabled"
            show-value
          />
        </div>

        <!-- 封面 -->
        <div v-if="activeOp === 'cover'" class="panel">
          <div class="field-label">一键生成封面比例（居中裁剪）</div>
          <div class="chips">
            <button
              v-for="c in COVERS"
              :key="String(c.value)"
              type="button"
              @click="applyCover(c.value)"
            >
              {{ c.label }}
            </button>
          </div>
          <p class="hint">封面即按目标比例对原图做居中裁剪，结果即右侧预览。</p>
        </div>

        <!-- 结果预览 -->
        <div class="result">
          <div class="result__title">结果预览</div>
          <img v-if="resultUrl" :src="resultUrl" class="result__img" alt="result" />
          <DsTag v-if="outSize" color="neutral" size="sm">{{ outSize }}</DsTag>
        </div>
      </div>
    </div>

    <!-- 素材库选择 -->
    <DsModal v-model="libOpen" title="从素材库选择图片" :width="760">
      <div v-if="!libList.length" class="lib-empty">暂无图片素材，请先上传或生成。</div>
      <div v-else class="lib-grid">
        <button
          v-for="a in libList"
          :key="a.id"
          type="button"
          class="lib-item"
          @click="loadFromAsset(a)"
        >
          <img :src="assetRawUrl(a)" alt="" />
          <span class="lib-item__name">{{ a.name }}</span>
        </button>
      </div>
    </DsModal>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useToast } from '@ds';
import { assetsApi, assetRawUrl } from '@/api/assets';

/**
 * 图像处理工作室：裁剪 / 水印 / 封面，全部在浏览器 Canvas 完成。
 * 结果通过 assetsApi.upload 存为新素材（mock 与真实后端均可用）。
 */

const toast = useToast();
const TABS = [
  { key: 'crop', label: '裁剪' },
  { key: 'wm', label: '水印' },
  { key: 'cover', label: '封面' },
] as const;
const ASPECTS = [
  { label: '自由', value: null as number | null },
  { label: '1:1', value: 1 },
  { label: '16:9', value: 16 / 9 },
  { label: '4:3', value: 4 / 3 },
  { label: '9:16', value: 9 / 16 },
];
const COVERS = [
  { label: '方形 1:1', value: 1 },
  { label: '横版 16:9', value: 16 / 9 },
  { label: '竖版 9:16', value: 9 / 16 },
  { label: '标准 4:3', value: 4 / 3 },
];
const WM_POSITIONS = [
  { label: '左上', value: 'tl' },
  { label: '上中', value: 'tc' },
  { label: '右上', value: 'tr' },
  { label: '左中', value: 'ml' },
  { label: '居中', value: 'mc' },
  { label: '右中', value: 'mr' },
  { label: '左下', value: 'bl' },
  { label: '下中', value: 'bc' },
  { label: '右下', value: 'br' },
];

const fileInput = ref<HTMLInputElement | null>(null);
const stageRef = ref<HTMLElement | null>(null);
const imgRef = ref<HTMLImageElement | null>(null);

let srcImg: HTMLImageElement | null = null;
const srcUrl = ref('');
const srcW = ref(0);
const srcH = ref(0);

/** 裁剪区域（源像素坐标），null 表示整图 */
const crop = reactive({ x: 0, y: 0, w: 0, h: 0 });
const aspect = ref<number | null>(null);

const wm = reactive({
  enabled: false,
  text: '© 矩阵运营',
  position: 'br',
  fontSizePct: 6,
  opacity: 0.6,
  color: '#ffffff',
  tile: false,
  rotation: 0,
});

const activeOp = ref<(typeof TABS)[number]['key']>('crop');
const resultUrl = ref('');
const outSize = ref('');
const ready = ref(false);

/** 离屏输出画布（导出 / 下载来源） */
let outCanvas: HTMLCanvasElement | null = null;
/** 图片在舞台中的显示矩形（相对 stage），用于定位裁剪框 */
const imgRect = reactive({ left: 0, top: 0, width: 0, height: 0 });

/* ----------------------------- 图片加载 ----------------------------- */
function pickFile(): void {
  fileInput.value?.click();
}
function onFile(e: Event): void {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) loadFile(f);
  (e.target as HTMLInputElement).value = '';
}
function loadFile(f: File): void {
  const url = URL.createObjectURL(f);
  const img = new Image();
  img.onload = () => attachImage(img, url);
  img.onerror = () => toast.error('图片加载失败');
  img.src = url;
}
function attachImage(img: HTMLImageElement, url: string): void {
  srcImg = img;
  ready.value = true;
  srcUrl.value = url;
  srcW.value = img.naturalWidth;
  srcH.value = img.naturalHeight;
  resetCrop();
  nextTick(updateRect);
}
function loadFromAsset(row: any): void {
  const url = assetRawUrl(row);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    attachImage(img, url);
    libOpen.value = false;
  };
  img.onerror = () => toast.error('该素材为跨域图片，无法在画布处理，请改用本地图片');
  img.src = url;
}

/* ----------------------------- 裁剪交互 ----------------------------- */
const cropStyle = computed(() => {
  if (!imgRect.width || !srcW.value) return {};
  const sx = imgRect.width / srcW.value;
  const sy = imgRect.height / srcH.value;
  return {
    left: imgRect.left + crop.x * sx + 'px',
    top: imgRect.top + crop.y * sy + 'px',
    width: crop.w * sx + 'px',
    height: crop.h * sy + 'px',
  };
});

function updateRect(): void {
  if (!imgRef.value || !stageRef.value) return;
  const r = imgRef.value.getBoundingClientRect();
  const s = stageRef.value.getBoundingClientRect();
  imgRect.left = r.left - s.left;
  imgRect.top = r.top - s.top;
  imgRect.width = r.width;
  imgRect.height = r.height;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
function setAspect(v: number | null): void {
  aspect.value = v;
  if (v && crop.w) {
    // 应用比例到当前选框高度
    const h = crop.w / v;
    crop.h = clamp(h, 20, srcH.value - crop.y);
    scheduleRender();
  }
}
function applyCover(ratio: number): void {
  if (!srcW.value) return;
  let w = srcW.value;
  let h = srcW.value / ratio;
  if (h > srcH.value) {
    h = srcH.value;
    w = srcH.value * ratio;
  }
  crop.x = (srcW.value - w) / 2;
  crop.y = (srcH.value - h) / 2;
  crop.w = w;
  crop.h = h;
  aspect.value = ratio;
  scheduleRender();
}

let drag: { mode: string; x: number; y: number; c: { x: number; y: number; w: number; h: number } } | null = null;
function onCropDown(mode: string, e: PointerEvent): void {
  if (!srcImg) return;
  e.preventDefault();
  const rect = imgRef.value!.getBoundingClientRect();
  const sx = rect.width / srcW.value;
  const sy = rect.height / srcH.value;
  drag = { mode, x: e.clientX, y: e.clientY, c: { ...crop } };
  const move = (ev: PointerEvent) => onCropMove(ev, sx, sy);
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    drag = null;
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}
function onCropMove(e: PointerEvent, sx: number, sy: number): void {
  if (!drag) return;
  const dx = (e.clientX - drag.x) / sx;
  const dy = (e.clientY - drag.y) / sy;
  const s = drag.c;
  if (drag.mode === 'move') {
    crop.x = clamp(s.x + dx, 0, srcW.value - s.w);
    crop.y = clamp(s.y + dy, 0, srcH.value - s.h);
  } else {
    let x = s.x;
    let y = s.y;
    let w = s.w;
    let h = s.h;
    if (drag.mode.includes('e')) w = s.w + dx;
    if (drag.mode.includes('w')) {
      w = s.w - dx;
      x = s.x + dx;
    }
    if (drag.mode.includes('s')) h = s.h + dy;
    if (drag.mode.includes('n')) {
      h = s.h - dy;
      y = s.y + dy;
    }
    if (aspect.value) {
      h = w / aspect.value;
      if (drag.mode.includes('n')) y = s.y + (s.h - h);
      if (drag.mode.includes('w')) x = s.x + (s.w - w);
    }
    w = Math.max(20, w);
    h = Math.max(20, h);
    w = Math.min(w, srcW.value - x);
    h = Math.min(h, srcH.value - y);
    x = clamp(x, 0, srcW.value - w);
    y = clamp(y, 0, srcH.value - h);
    crop.x = x;
    crop.y = y;
    crop.w = w;
    crop.h = h;
  }
  scheduleRender();
}

/* ----------------------------- 渲染结果 ----------------------------- */
let raf = 0;
function scheduleRender(): void {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    renderResult();
  });
}
function renderResult(): void {
  if (!srcImg) return;
  const c = crop.w ? crop : { x: 0, y: 0, w: srcW.value, h: srcH.value };
  if (!outCanvas) outCanvas = document.createElement('canvas');
  outCanvas.width = Math.max(1, Math.round(c.w));
  outCanvas.height = Math.max(1, Math.round(c.h));
  const ctx = outCanvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, outCanvas.width, outCanvas.height);
  ctx.drawImage(srcImg, c.x, c.y, c.w, c.h, 0, 0, outCanvas.width, outCanvas.height);
  if (wm.enabled && wm.text) drawWatermark(ctx, outCanvas.width, outCanvas.height);
  try {
    resultUrl.value = outCanvas.toDataURL('image/png');
    outSize.value = `${outCanvas.width}×${outCanvas.height}`;
  } catch {
    toast.error('跨域图片无法导出，请改用本地图片');
  }
}
function drawWatermark(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.globalAlpha = wm.opacity;
  ctx.fillStyle = wm.color;
  const fs = Math.max(8, (wm.fontSizePct / 100) * w);
  ctx.font = `${fs}px sans-serif`;
  ctx.textBaseline = 'top';
  if (wm.tile) {
    ctx.translate(w / 2, h / 2);
    ctx.rotate((-25 * Math.PI) / 180);
    ctx.translate(-w / 2, -h / 2);
    const stepX = fs * 4;
    const stepY = fs * 3;
    for (let yy = -h; yy < 2 * h; yy += stepY) {
      for (let xx = -w; xx < 2 * w; xx += stepX) ctx.fillText(wm.text, xx, yy);
    }
  } else {
    const pad = fs * 0.6;
    let tx = 0;
    let ty = 0;
    let align: CanvasTextAlign = 'left';
    let baseline: CanvasTextBaseline = 'top';
    switch (wm.position) {
      case 'tl': tx = pad; ty = pad; break;
      case 'tc': tx = w / 2; ty = pad; align = 'center'; break;
      case 'tr': tx = w - pad; ty = pad; align = 'right'; break;
      case 'ml': tx = pad; ty = h / 2; baseline = 'middle'; break;
      case 'mc': tx = w / 2; ty = h / 2; align = 'center'; baseline = 'middle'; break;
      case 'mr': tx = w - pad; ty = h / 2; align = 'right'; baseline = 'middle'; break;
      case 'bl': tx = pad; ty = h - pad; baseline = 'bottom'; break;
      case 'bc': tx = w / 2; ty = h - pad; align = 'center'; baseline = 'bottom'; break;
      default: tx = w - pad; ty = h - pad; align = 'right'; baseline = 'bottom'; break;
    }
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    if (wm.rotation) {
      ctx.translate(tx, ty);
      ctx.rotate((wm.rotation * Math.PI) / 180);
      ctx.fillText(wm.text, 0, 0);
    } else {
      ctx.fillText(wm.text, tx, ty);
    }
  }
  ctx.restore();
}

/* ----------------------------- 保存 / 下载 ----------------------------- */
function canvasToBlob(c: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('导出失败'))), type),
  );
}
async function saveAsAsset(): Promise<void> {
  if (!outCanvas) return;
  try {
    const blob = await canvasToBlob(outCanvas);
    const name = `processed_${Date.now()}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    await assetsApi.upload(file, { name, tags: '已处理,image-studio', source: 'image-studio' });
    toast.success('已保存为新素材');
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  }
}
async function download(): Promise<void> {
  if (!outCanvas) return;
  const blob = await canvasToBlob(outCanvas);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `processed_${Date.now()}.png`;
  a.click();
  URL.revokeObjectURL(url);
}
function resetAll(): void {
  wm.enabled = false;
  wm.tile = false;
  wm.rotation = 0;
  aspect.value = null;
  resetCrop();
  scheduleRender();
}
function resetCrop(): void {
  crop.x = 0;
  crop.y = 0;
  crop.w = srcW.value;
  crop.h = srcH.value;
  scheduleRender();
}

/* ----------------------------- 素材库弹窗 ----------------------------- */
const libOpen = ref(false);
const libList = ref<any[]>([]);
const libLoaded = ref(false);
async function openLib(): Promise<void> {
  libOpen.value = true;
  if (libLoaded.value) return;
  try {
    const r: any = await assetsApi.list({ type: 'image', pageSize: 60 });
    libList.value = (r.list || []).filter((a: any) => a.type === 'image');
    libLoaded.value = true;
  } catch {
    libList.value = [];
  }
}

/* ----------------------------- 监听 ----------------------------- */
watch(() => [crop.x, crop.y, crop.w, crop.h], scheduleRender);
watch(wm, scheduleRender, { deep: true });
watch(activeOp, () => nextTick(updateRect));

let ro: ResizeObserver | null = null;
onMounted(() => {
  if (stageRef.value && 'ResizeObserver' in window) {
    ro = new ResizeObserver(() => updateRect());
    ro.observe(stageRef.value);
  }
});
onBeforeUnmount(() => {
  ro?.disconnect();
  if (srcUrl.value.startsWith('blob:')) URL.revokeObjectURL(srcUrl.value);
});
</script>

<style scoped>
.studio {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.studio__bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.studio__dim {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.studio__spacer {
  flex: 1;
}
.studio__body {
  display: grid;
  grid-template-columns: 1fr 320px;
  gap: 12px;
  align-items: start;
}
.studio__stage {
  position: relative;
  min-height: 420px;
  border: 1px solid var(--ds-divider);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 12px;
}
.studio__img {
  max-width: 100%;
  max-height: 70vh;
  display: block;
  user-select: none;
  -webkit-user-drag: none;
}
.studio__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  color: var(--ds-text-3);
}
.crop-box {
  position: absolute;
  border: 1px solid #fff;
  box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.45);
  cursor: move;
  box-sizing: border-box;
}
.crop-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.4) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.4) 1px, transparent 1px);
  background-size: 33.33% 33.33%;
  pointer-events: none;
}
.crop-h {
  position: absolute;
  width: 12px;
  height: 12px;
  background: #fff;
  border: 1px solid #333;
  border-radius: 2px;
}
.crop-h[data-h='nw'] { left: -6px; top: -6px; cursor: nwse-resize; }
.crop-h[data-h='ne'] { right: -6px; top: -6px; cursor: nesw-resize; }
.crop-h[data-h='sw'] { left: -6px; bottom: -6px; cursor: nesw-resize; }
.crop-h[data-h='se'] { right: -6px; bottom: -6px; cursor: nwse-resize; }
.studio__side {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tabs {
  display: flex;
  gap: 6px;
}
.tabs button {
  flex: 1;
  padding: 8px 0;
  border: 1px solid var(--ds-divider);
  background: var(--ds-bg-soft);
  color: var(--ds-text-2);
  border-radius: var(--ds-radius-sm);
  cursor: pointer;
  font-size: var(--ds-font-sm);
}
.tabs button.active {
  background: var(--ds-color-primary, #3b82f6);
  color: #fff;
  border-color: transparent;
}
.panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--ds-divider);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-elevated);
}
.field-label {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
  margin-top: 4px;
}
.hint {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
  line-height: 1.6;
  margin: 0;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chips button {
  padding: 5px 10px;
  border: 1px solid var(--ds-divider);
  background: var(--ds-bg-soft);
  color: var(--ds-text-2);
  border-radius: var(--ds-radius-sm);
  cursor: pointer;
  font-size: var(--ds-font-sm);
}
.chips button.active {
  background: var(--ds-color-primary, #3b82f6);
  color: #fff;
  border-color: transparent;
}
.chips button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.color {
  width: 36px;
  height: 26px;
  border: 1px solid var(--ds-divider);
  border-radius: var(--ds-radius-sm);
  background: none;
  cursor: pointer;
}
.result {
  padding: 12px;
  border: 1px solid var(--ds-divider);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-elevated);
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
}
.result__title {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
  align-self: flex-start;
}
.result__img {
  max-width: 100%;
  max-height: 220px;
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
}
.lib-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  max-height: 60vh;
  overflow-y: auto;
}
.lib-item {
  border: 1px solid var(--ds-divider);
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
  padding: 6px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.lib-item img {
  width: 100%;
  height: 70px;
  object-fit: cover;
  border-radius: var(--ds-radius-sm);
}
.lib-item__name {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lib-empty {
  color: var(--ds-text-3);
  text-align: center;
  padding: 24px;
}
</style>
