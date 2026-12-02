<template>
  <div class="pv">
    <DsAlert
      type="info"
      description="同一条内容原样群发容易被判重复内容：这里按平台文风生成差异化标题 / 正文 / 话题，人工修订后再按账号所属平台自动选用；未生成版本的账号回退原稿。版本不改动已审核原文。"
    />

    <div class="pv__bar">
      <DsSelect v-model="contentId" :options="contentOptions" placeholder="选择源内容" class="pv__select" @update:model-value="onContentChange" />
      <DsTag v-if="overview" :color="overview.reviewStatus === 'approved' ? 'success' : 'warning'" size="sm">
        {{ reviewStatusLabel(overview.reviewStatus) }}
      </DsTag>
      <span class="pv__spacer" />
      <DsButton variant="default" size="sm" :loading="loading" @click="reload">刷新</DsButton>
      <DsButton
        variant="primary"
        size="sm"
        :disabled="!overview || overview.reviewStatus !== 'approved' || !variantCount"
        @click="openPublish"
      >
        按平台版本发布
      </DsButton>
    </div>

    <Panel title="1. 选择目标平台并生成版本">
      <div class="pv__rules">
        <label v-for="r in rules" :key="r.code" class="pv__rule" :class="{ 'is-on': selected.includes(r.code) }">
          <DsCheckbox :model-value="selected.includes(r.code)" @update:model-value="togglePlatform(r.code)" />
          <div class="pv__rule-body">
            <div class="pv__rule-head">
              <b>{{ r.label }}</b>
              <DsTag v-if="hasVariant(r.code)" size="sm" color="brand">已有版本</DsTag>
              <DsTag v-else size="sm" color="neutral">未生成</DsTag>
            </div>
            <div class="pv__rule-desc">
              标题 ≤ {{ r.titleMax }} 字 · 正文 {{ r.bodyMin }}~{{ r.bodyMax }} 字 · 标签 {{ r.tagsMin }}~{{ r.tagsMax }} 个 · {{ r.tagFormat }}
            </div>
            <div class="pv__rule-style">{{ r.style }}</div>
          </div>
        </label>
      </div>

      <div class="pv__genbar">
        <DsInput v-model="tone" placeholder="额外语气要求（可选），如：更克制 / 更口语" class="pv__tone" />
        <label class="pv__switch">
          <DsSwitch v-model="overwrite" size="sm" />
          <span>覆盖人工修订</span>
        </label>
        <span class="pv__spacer" />
        <DsButton variant="primary" size="sm" :loading="generating" :disabled="!contentId || !selected.length" @click="generate">
          AI 生成 {{ selected.length }} 个平台版本
        </DsButton>
      </div>

      <DsAlert
        v-if="genResult"
        :type="genResult.failures.length ? 'warning' : 'success'"
        :title="`生成 ${genResult.generated.length} 个 · 跳过 ${genResult.skipped.length} 个 · 失败 ${genResult.failures.length} 个`"
        :description="genResult.failures.length ? '单个平台失败不影响其余版本，可单独重试。' : 'AI 只产出初稿，建议逐平台人工修订后再发布。'"
      />
      <div v-if="genResult && (genResult.failures.length || genResult.skipped.length)" class="pv__details">
        <div v-for="s in genResult.failures" :key="`f-${s.platform}`" class="pv__detail is-fail">
          <b>{{ platformLabel(s.platform) }}</b><span>失败：{{ s.reason }}</span>
        </div>
        <div v-for="s in genResult.skipped" :key="`s-${s.platform}`" class="pv__detail">
          <b>{{ platformLabel(s.platform) }}</b><span>跳过：{{ s.reason }}</span>
        </div>
      </div>
    </Panel>

    <Panel :title="`2. 版本编辑与合规（${variantCount} 个平台）`">
      <div v-if="!cards.length" class="pv__empty">还没有平台版本。选择源内容与目标平台后点击「AI 生成」，也可以人工填写后保存。</div>
      <div v-else class="pv__cards">
        <div v-for="c in cards" :key="c.code" class="pv__card">
          <div class="pv__card-head">
            <DsTag :color="platformColor(c.code)" size="sm">{{ c.rule.label }}</DsTag>
            <DsTag :color="c.variant?.humanEdited ? 'warning' : 'brand'" size="sm">
              {{ c.variant?.humanEdited ? '人工已修订' : 'AI 初稿' }}
            </DsTag>
            <DsTag v-if="c.dirty" size="sm" color="danger">未保存</DsTag>
            <span class="pv__spacer" />
            <DsButton variant="text" size="sm" @click="c.showRaw = !c.showRaw">
              {{ c.showRaw ? '收起 AI 原稿' : '对照 AI 原稿' }}
            </DsButton>
            <DsButton variant="text" size="sm" @click="remove(c.code)">移除</DsButton>
          </div>

          <div class="pv__field">
            <div class="pv__label">标题 <span>{{ c.title.length }} / {{ c.rule.titleMax }} 字</span></div>
            <DsInput v-model="c.title" :maxlength="c.rule.titleMax" show-count placeholder="平台标题" @update:model-value="c.dirty = true" />
          </div>
          <div class="pv__field">
            <div class="pv__label">
              正文 <span :class="{ 'is-over': c.body.length > c.rule.bodyMax }">{{ c.body.length }} / {{ c.rule.bodyMin }}~{{ c.rule.bodyMax }} 字</span>
            </div>
            <DsInput v-model="c.body" type="textarea" :rows="8" placeholder="平台正文" @update:model-value="c.dirty = true" />
          </div>
          <div class="pv__field">
            <div class="pv__label">话题标签（逗号分隔，不带 #） <span>{{ splitTags(c.tagsText).length }} / {{ c.rule.tagsMax }} 个</span></div>
            <DsInput v-model="c.tagsText" :placeholder="c.rule.tagFormat" @update:model-value="c.dirty = true" />
          </div>

          <div v-if="c.variant?.compliance?.action && c.variant.compliance.action !== 'pass'" class="pv__compliance">
            合规预检：{{ complianceLabel(c.variant.compliance.action) }}
            <template v-if="c.variant.compliance.words?.length">（命中：{{ c.variant.compliance.words.join('、') }}）</template>
          </div>
          <div v-if="c.showRaw" class="pv__raw">
            <div class="pv__label">AI 原稿（只读）</div>
            <pre>{{ c.variant?.aiRaw?.body || '（暂无 AI 原稿）' }}</pre>
          </div>

          <div class="pv__card-foot">
            <span class="pv__hint">发布时会自动把话题拼到正文末尾，微博使用 #话题# 格式。</span>
            <DsButton variant="text" size="sm" :loading="generating" @click="regenerate(c.code)">重新生成</DsButton>
            <DsButton variant="primary" size="sm" :loading="c.saving" :disabled="!c.dirty" @click="save(c)">保存修订</DsButton>
          </div>
        </div>
      </div>
    </Panel>

    <PublishDrawer v-model:visible="publishOpen" :content="publishContent" @done="reload" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useToast } from '@ds';
import { contentApi, reviewStatusLabel } from '@/api/content';
import { platformColor, platformLabel } from '@/constants/platform';

/** 多平台差异化版本：生成 → 人工修订 → 按账号平台发布。 */
const toast = useToast();
const loading = ref(false);
const generating = ref(false);
const contentId = ref<number | ''>('');
const contentOptions = ref<{ label: string; value: number }[]>([]);
const overview = ref<any>(null);
const rules = computed<any[]>(() => overview.value?.rules || []);
const selected = ref<string[]>([]);
const tone = ref('');
const overwrite = ref(false);
const genResult = ref<any>(null);
const cards = ref<any[]>([]);
const publishOpen = ref(false);
const publishContent = ref<any>(null);

const variantCount = computed(() => Object.keys(overview.value?.variants || {}).length);

function complianceLabel(action: string): string {
  const labels: Record<string, string> = {
    review: '需人工复核',
    mask: '建议打码',
    block: '禁止级命中',
  };
  return labels[action] || action;
}

function splitTags(text: string): string[] {
  return String(text || '')
    .split(/[,，、\s]+/)
    .map((t) => t.replace(/^#|#$/g, '').trim())
    .filter(Boolean);
}

function hasVariant(code: string): boolean {
  return !!overview.value?.variants?.[code];
}

/** 从服务端返回的变体重建卡片；未保存的编辑按平台保留，避免生成后丢失人工输入 */
function syncCards(): void {
  const prev = new Map(cards.value.filter((c) => c.dirty).map((c) => [c.code, c]));
  const variants = overview.value?.variants || {};
  cards.value = Object.entries(variants)
    .filter(([code]) => rules.value.some((r) => r.code === code))
    .map(([code, v]: [string, any]) => {
      const rule = rules.value.find((r) => r.code === code) || {};
      const old = prev.get(code);
      return {
        code,
        rule,
        title: old?.title ?? String(v?.title || ''),
        body: old?.body ?? String(v?.body || ''),
        tagsText: old?.tagsText ?? (Array.isArray(v?.tags) ? v.tags.join('、') : ''),
        variant: v,
        dirty: !!old,
        saving: false,
        showRaw: old?.showRaw ?? false,
      };
    });
}

async function loadContents(): Promise<void> {
  const res: any = await contentApi.list({ page: 1, pageSize: 100 });
  const list = res?.list || [];
  contentOptions.value = list.map((c: any) => ({
    label: `#${c.id} ${c.title}（${reviewStatusLabel(c.reviewStatus)}）`,
    value: c.id,
  }));
  if (!contentId.value) {
    const first = list.find((c: any) => c.reviewStatus === 'approved') || list[0];
    if (first) contentId.value = first.id;
  }
}

async function reload(): Promise<void> {
  if (!contentId.value) return;
  loading.value = true;
  try {
    const res: any = await contentApi.listVariants(Number(contentId.value));
    overview.value = res;
    syncCards();
    genResult.value = null;
    if (!selected.value.length) {
      selected.value = (res?.rules || []).filter((r: any) => !res?.variants?.[r.code]).map((r: any) => r.code);
    }
  } catch (e: any) {
    toast.error(e?.message || '加载平台版本失败');
  } finally {
    loading.value = false;
  }
}

function onContentChange(): void {
  selected.value = [];
  cards.value = [];
  void reload();
}

function togglePlatform(code: string): void {
  selected.value = selected.value.includes(code)
    ? selected.value.filter((c) => c !== code)
    : [...selected.value, code];
}

async function generate(): Promise<void> {
  if (!contentId.value || !selected.value.length) return;
  const unsaved = cards.value.filter((c) => c.dirty && selected.value.includes(c.code));
  if (unsaved.length && !overwrite.value) {
    toast.warning(`${unsaved.length} 个平台有未保存修订，请先保存或勾选「覆盖人工修订」`);
    return;
  }
  generating.value = true;
  try {
    const res: any = await contentApi.generateVariants(Number(contentId.value), {
      platforms: selected.value,
      tone: tone.value.trim() || undefined,
      overwrite: overwrite.value,
    });
    genResult.value = res;
    if (overview.value) overview.value.variants = res?.variants || {};
    syncCards();
    if (res?.failures?.length) toast.warning(`生成 ${res.generated.length} 个，失败 ${res.failures.length} 个`);
    else toast.success(`已生成 ${res?.generated?.length || 0} 个平台版本`);
  } catch (e: any) {
    toast.error(e?.message || '生成平台版本失败');
  } finally {
    generating.value = false;
  }
}

function regenerate(code: string): void {
  selected.value = [code];
  overwrite.value = true;
  void generate().finally(() => {
    overwrite.value = false;
  });
}

async function save(c: any): Promise<void> {
  const title = String(c.title || '').trim();
  const body = String(c.body || '').trim();
  if (!title || !body) {
    toast.error('标题与正文不能为空');
    return;
  }
  c.saving = true;
  try {
    const res: any = await contentApi.saveVariant(Number(contentId.value), c.code, {
      title,
      body,
      tags: splitTags(c.tagsText),
    });
    c.variant = res?.variant || c.variant;
    c.dirty = false;
    if (overview.value) overview.value.variants = res?.variants || overview.value.variants;
    toast.success(`${c.rule.label}版本已保存`);
  } catch (e: any) {
    toast.error(e?.message || '保存版本失败');
  } finally {
    c.saving = false;
  }
}

async function remove(code: string): Promise<void> {
  try {
    const res: any = await contentApi.removeVariant(Number(contentId.value), code);
    if (overview.value) overview.value.variants = res?.variants || {};
    cards.value = cards.value.filter((c) => c.code !== code);
    toast.success('已移除该平台版本，发布时将回退原稿');
  } catch (e: any) {
    toast.error(e?.message || '移除版本失败');
  }
}

function openPublish(): void {
  if (!overview.value) return;
  if (overview.value.reviewStatus !== 'approved') {
    toast.warning('仅审核通过的内容可以发布，请先在「审核队列」通过审核');
    return;
  }
  publishContent.value = {
    id: overview.value.contentId,
    title: overview.value.title,
    body: overview.value.body,
    platformVariants: overview.value.variants || {},
  };
  publishOpen.value = true;
}

onMounted(async () => {
  try {
    await loadContents();
    await reload();
  } catch (e: any) {
    toast.error(e?.message || '内容列表加载失败');
  }
});
</script>

<style scoped>
.pv {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.pv__bar {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pv__select {
  width: min(420px, 100%);
}
.pv__spacer {
  flex: 1;
}
.pv__rules {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 8px;
}
.pv__rule {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius-sm);
  cursor: pointer;
}
.pv__rule.is-on {
  border-color: var(--ds-brand);
  background: var(--ds-bg-soft);
}
.pv__rule-body {
  min-width: 0;
}
.pv__rule-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--ds-font-sm);
}
.pv__rule-desc,
.pv__rule-style {
  margin-top: 4px;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
  line-height: 1.6;
}
.pv__genbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
  flex-wrap: wrap;
}
.pv__tone {
  width: min(320px, 100%);
}
.pv__switch {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-2);
}
.pv__details {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
}
.pv__detail {
  display: flex;
  gap: 8px;
  padding: 6px 10px;
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-xs);
  color: var(--ds-text-2);
}
.pv__detail.is-fail {
  color: var(--ds-danger);
}
.pv__empty {
  padding: 28px;
  text-align: center;
  color: var(--ds-text-3);
  font-size: var(--ds-font-sm);
  border: 1px dashed var(--ds-border);
  border-radius: var(--ds-radius-sm);
}
.pv__cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
  gap: 12px;
}
.pv__card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
}
.pv__card-head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pv__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.pv__label {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: var(--ds-text-2);
  font-size: var(--ds-font-xs);
}
.pv__label span {
  color: var(--ds-text-3);
}
.pv__label span.is-over {
  color: var(--ds-warning);
}
.pv__compliance {
  padding: 6px 8px;
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
  color: var(--ds-warning);
  font-size: var(--ds-font-xs);
}
.pv__raw pre {
  margin: 4px 0 0;
  padding: 8px;
  max-height: 160px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
  color: var(--ds-text-2);
  font-size: var(--ds-font-xs);
  line-height: 1.6;
}
.pv__card-foot {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pv__hint {
  flex: 1;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
  line-height: 1.5;
}
</style>
