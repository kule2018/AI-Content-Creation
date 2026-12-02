<template>
  <div class="fn">
    <div class="fn__bar">
      <IconButton icon="Refresh" title="刷新" @click="load" />
    </div>

    <div class="fn__stats">
      <StatCard title="评论互动" :value="f.comments ?? 0" icon="Chat" color="#4d6bfe" />
      <StatCard title="已回复" :value="f.replied ?? 0" icon="Reply" color="#7c5cff" />
      <StatCard title="私信会话" :value="f.sessions ?? 0" icon="Inbox" color="#e8933a" />
      <StatCard title="线索总数" :value="f.leads ?? 0" icon="Star" color="#17a673" />
      <StatCard title="已转化" :value="f.qualified ?? 0" icon="CheckCircle" color="#17a673" />
      <StatCard title="高风险" :value="f.highRisk ?? 0" icon="Warning" color="#e5484d" />
    </div>

    <Panel title="获客漏斗（评论 → 回复 → 私信 → 线索 → 转化）">
      <div class="funnel">
        <div v-for="(stage, i) in stages" :key="i" class="funnel__row">
          <span class="funnel__label">{{ stage.label }}</span>
          <div class="funnel__track">
            <div class="funnel__fill" :class="`is-${stage.color}`" :style="{ width: stage.pct + '%' }">{{ stage.value }}</div>
          </div>
        </div>
      </div>
      <p class="fn__hint">
        展示「内容 → 互动 → 私信 → 线索」全链路转化。高风险内容（投诉 / 涉敏 / 情绪激烈）会即时熔断并转人工，不进入私信触达。
      </p>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive } from 'vue';
import { useToast } from '@ds';
import { analyticsApi } from '@/api/analytics';

/** 数据复盘：获客漏斗。 */
const toast = useToast();
const ov = reactive<any>({ funnel: {} });
const f = computed(() => ov.funnel || {});

const stages = computed(() => {
  const max = Math.max(f.value.comments || 0, 1);
  return [
    { label: '评论互动', value: f.value.comments || 0, pct: ((f.value.comments || 0) / max) * 100, color: 'brand' },
    { label: '已回复', value: f.value.replied || 0, pct: ((f.value.replied || 0) / max) * 100, color: 'brand' },
    { label: '私信会话', value: f.value.sessions || 0, pct: ((f.value.sessions || 0) / max) * 100, color: 'warning' },
    { label: '线索', value: f.value.leads || 0, pct: ((f.value.leads || 0) / max) * 100, color: 'success' },
    { label: '已转化', value: f.value.qualified || 0, pct: ((f.value.qualified || 0) / max) * 100, color: 'success' },
  ];
});

async function load(): Promise<void> {
  try {
    Object.assign(ov, await analyticsApi.overview());
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  }
}

onMounted(load);
</script>

<style scoped>
.fn { display: flex; flex-direction: column; gap: 16px; }
.fn__bar { display: flex; justify-content: flex-end; }
.fn__stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
.funnel { display: flex; flex-direction: column; gap: 10px; }
.funnel__row { display: flex; align-items: center; gap: 10px; }
.funnel__label { width: 72px; font-size: var(--ds-font-sm); color: var(--ds-text-2); }
.funnel__track { flex: 1; background: var(--ds-bg-soft); border-radius: var(--ds-radius); overflow: hidden; }
.funnel__fill { padding: 6px 10px; color: #fff; font-size: var(--ds-font-xs); border-radius: var(--ds-radius); transition: width 0.3s; }
.funnel__fill.is-brand { background: #4d6bfe; }
.funnel__fill.is-warning { background: #e8933a; }
.funnel__fill.is-success { background: #17a673; }
.fn__hint { margin: 12px 0 0; font-size: var(--ds-font-xs); color: var(--ds-text-3); line-height: 1.7; }
</style>
