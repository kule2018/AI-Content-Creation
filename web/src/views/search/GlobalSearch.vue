<template>
  <div class="gs">
    <div class="gs__bar">
      <input
        v-model="keyword"
        class="gs__input"
        placeholder="搜索素材 / 内容 / 选题（标题、正文、标签）"
        @keyup.enter="run()"
      />
      <DsSelect v-model="typeFilter" :options="TYPE_OPTIONS" class="gs__type" />
      <DsButton variant="primary" :loading="loading" @click="run">搜索</DsButton>
      <DsButton v-if="keyword || typeFilter || activeTag" variant="text" @click="reset">重置</DsButton>
    </div>

    <Panel v-if="tags.length" title="热门标签">
      <template #extra><span class="gs__cnt">{{ tags.length }} 个</span></template>
      <div class="gs__tags">
        <span
          v-for="t in tags"
          :key="t.tag"
          class="gs__chip"
          :class="{ active: activeTag === t.tag }"
          @click="toggleTag(t.tag)"
        >{{ t.tag }} <i>{{ t.count }}</i></span>
      </div>
    </Panel>

    <Panel :title="`搜索结果（${total}）`">
      <div v-if="!items.length && !loading" class="gs__empty">没有匹配结果，换个关键词或标签试试。</div>
      <ul v-else class="gs__list">
        <li v-for="it in items" :key="it.type + it.id" class="gs__item" @click="go(it)">
          <DsTag :color="TYPE_META[it.type]?.color" size="sm">{{ TYPE_META[it.type]?.label }}</DsTag>
          <span class="gs__title">
            <template v-for="(s, i) in segs(it.title)" :key="i">
              <mark v-if="s.hit" class="gs__mark">{{ s.t }}</mark>
              <span v-else>{{ s.t }}</span>
            </template>
          </span>
          <span class="gs__sub">
            <template v-for="(s, i) in segs(it.subtitle)" :key="i">
              <mark v-if="s.hit" class="gs__mark">{{ s.t }}</mark>
              <span v-else>{{ s.t }}</span>
            </template>
          </span>
          <span class="gs__tags-inline">
            <span v-for="tg in (it.tags || []).slice(0, 4)" :key="tg" class="gs__mini">{{ tg }}</span>
          </span>
          <span class="gs__date">{{ formatDate(it.createdAt) }}</span>
        </li>
      </ul>

      <div v-if="totalPages > 1" class="gs__pager">
        <DsButton variant="text" size="sm" :disabled="page <= 1" @click="goPage(page - 1)">上一页</DsButton>
        <span class="gs__pager-info">第 {{ page }} / {{ totalPages }} 页 · 共 {{ total }} 条</span>
        <DsButton variant="text" size="sm" :disabled="page >= totalPages" @click="goPage(page + 1)">下一页</DsButton>
        <DsSelect v-model="pageSize" :options="PAGE_SIZE_OPTIONS" class="gs__page-size" />
      </div>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useToast } from '@ds';
import Panel from '@/components/Panel.vue';
import { searchApi } from '@/api/search';
import { useAuthStore } from '@/stores/auth';

/** 全局搜索：跨素材 / 内容 / 选题统一检索 + 统一标签云。 */
const router = useRouter();
const toast = useToast();
const auth = useAuthStore();
const keyword = ref('');
const typeFilter = ref('');
const activeTag = ref('');
const items = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const tags = ref<any[]>([]);
const page = ref(1);
const pageSize = ref(20);
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)));

const TYPE_OPTIONS = [
  { label: '全部类型', value: '' },
  { label: '素材', value: 'asset' },
  { label: '内容', value: 'content' },
  { label: '选题', value: 'topic' },
];
const PAGE_SIZE_OPTIONS = [
  { label: '20 条/页', value: 20 },
  { label: '50 条/页', value: 50 },
  { label: '100 条/页', value: 100 },
];
const TYPE_META: Record<string, { label: string; color: string }> = {
  asset: { label: '素材', color: 'brand' },
  content: { label: '内容', color: 'success' },
  topic: { label: '选题', color: 'warning' },
};

async function run(reset = false): Promise<void> {
  if (reset) page.value = 1;
  loading.value = true;
  try {
    const res: any = await searchApi.search({
      q: keyword.value,
      tag: activeTag.value,
      type: (typeFilter.value || undefined) as 'asset' | 'content' | 'topic' | undefined,
      limit: pageSize.value,
      page: page.value,
    });
    items.value = res.items || [];
    total.value = res.total || 0;
    if (res.page) page.value = res.page;
    if (res.pageSize) pageSize.value = res.pageSize;
  } catch (e: any) {
    toast.error(e?.message || '搜索失败');
  } finally {
    loading.value = false;
  }
}

function toggleTag(tag: string): void {
  activeTag.value = activeTag.value === tag ? '' : tag;
  run(true);
}

function reset(): void {
  keyword.value = '';
  typeFilter.value = '';
  activeTag.value = '';
  run(true);
}

function goPage(p: number): void {
  if (p < 1 || p > totalPages.value) return;
  page.value = p;
  run();
}

/** 关键词高亮分段（安全：不拼接 HTML，逐段渲染） */
function segs(text: any): { t: string; hit: boolean }[] {
  const kw = (keyword.value || '').trim();
  const str = String(text || '');
  if (!kw) return [{ t: str, hit: false }];
  const lower = str.toLowerCase();
  const kl = kw.toLowerCase();
  const out: { t: string; hit: boolean }[] = [];
  let i = 0;
  while (i < lower.length) {
    const idx = lower.indexOf(kl, i);
    if (idx === -1) {
      out.push({ t: str.slice(i), hit: false });
      break;
    }
    if (idx > i) out.push({ t: str.slice(i, idx), hit: false });
    out.push({ t: str.slice(idx, idx + kl.length), hit: true });
    i = idx + kl.length;
  }
  return out;
}

// 切换类型 / 每页大小时回到第一页重新检索
watch(typeFilter, () => run(true));
watch(pageSize, () => run(true));

function go(it: any): void {
  // 搜索结果对全员可见，但目标页可能超出当前角色范围：无权限时提示而不是跳到 403
  const need = it.type === 'asset' ? 'assets' : it.type === 'content' ? 'create-content' : 'create';
  if (!auth.can(need)) {
    toast.warning('当前角色没有该模块的访问权限');
    return;
  }
  if (it.to) router.push(it.to);
}

function formatDate(d: any): string {
  if (!d) return '';
  const dt = new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

async function loadTags(): Promise<void> {
  try {
    const res: any = await searchApi.tags();
    tags.value = Array.isArray(res) ? res : [];
  } catch {
    /* 标签云非关键，失败不影响搜索 */
  }
}

onMounted(() => {
  loadTags();
  run();
});
</script>

<style scoped>
.gs {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.gs__bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.gs__input {
  flex: 1;
  min-width: 240px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  background: var(--ds-bg);
  color: var(--ds-text);
  font-size: var(--ds-font-sm);
  outline: none;
}
.gs__input:focus {
  border-color: var(--ds-brand);
  box-shadow: 0 0 0 3px var(--ds-brand-soft);
}
.gs__type {
  width: 130px;
}
.gs__cnt {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.gs__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.gs__chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: 1px solid var(--ds-border);
  border-radius: 999px;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-2);
  cursor: pointer;
  transition: all 0.15s;
}
.gs__chip:hover {
  border-color: var(--ds-brand);
  color: var(--ds-brand);
}
.gs__chip.active {
  background: var(--ds-brand);
  border-color: var(--ds-brand);
  color: #fff;
}
.gs__chip i {
  font-style: normal;
  opacity: 0.6;
  font-size: 11px;
}
.gs__empty {
  padding: 24px 0;
  text-align: center;
  color: var(--ds-text-3);
  font-size: var(--ds-font-sm);
}
.gs__list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.gs__item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 4px;
  border-bottom: 1px solid var(--ds-border-soft);
  cursor: pointer;
}
.gs__item:hover {
  background: var(--ds-bg-hover);
}
.gs__title {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-1);
  font-weight: 600;
}
.gs__sub {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.gs__tags-inline {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-left: auto;
}
.gs__mini {
  font-size: 11px;
  color: var(--ds-text-3);
  background: var(--ds-bg-hover);
  border-radius: 4px;
  padding: 1px 6px;
}
.gs__date {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
  min-width: 92px;
  text-align: right;
}
.gs__mark {
  background: var(--ds-brand-soft);
  color: var(--ds-brand);
  border-radius: 2px;
  padding: 0 1px;
}
.gs__pager {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
  flex-wrap: wrap;
}
.gs__pager-info {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.gs__page-size {
  width: 120px;
  margin-left: auto;
}
</style>
