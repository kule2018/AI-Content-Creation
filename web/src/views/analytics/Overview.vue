<template>
  <div class="ov">
    <div class="ov__bar">
      <DsSelect v-model="range" :options="RANGE_OPTIONS" />
      <IconButton icon="Refresh" title="刷新" @click="load" />
    </div>

    <div class="ov__stats">
      <StatCard title="发布成功率" :value="`${s.successRate ?? 0}%`" icon="CheckCircle" color="#17a673" />
      <StatCard title="已发布内容" :value="s.published ?? 0" icon="Send" color="#4d6bfe" />
      <StatCard title="互动评论" :value="s.comments ?? 0" icon="Chat" color="#e8933a" />
      <StatCard title="私信会话" :value="s.sessions ?? 0" icon="Inbox" color="#4d6bfe" />
      <StatCard title="线索总数" :value="s.leads ?? 0" icon="Star" color="#17a673" />
      <StatCard title="已转化" :value="s.qualified ?? 0" icon="CheckCircle" color="#17a673" />
      <StatCard title="异常账号" :value="s.abnormalAccounts ?? 0" icon="Warning" color="#e5484d" />
      <StatCard title="内容产出" :value="s.contents ?? 0" icon="Document" color="#7c5cff" />
    </div>

    <div class="ov__grid">
      <Panel title="获客漏斗（评论 → 回复 → 私信 → 线索 → 转化）">
        <div class="funnel">
          <div v-for="(stage, i) in funnelStages" :key="i" class="funnel__row">
            <span class="funnel__label">{{ stage.label }}</span>
            <div class="funnel__track">
              <div class="funnel__fill" :style="{ width: stage.pct + '%' }" :class="`is-${stage.color}`">{{ stage.value }}</div>
            </div>
          </div>
        </div>
      </Panel>

      <Panel title="各平台发布对比">
        <div class="bars">
          <div v-for="p in byPlatform" :key="p.platform" class="bars__row">
            <span class="bars__label"><DsTag :color="platformColor(p.platform)" size="sm">{{ p.label }}</DsTag></span>
            <div class="bars__track">
              <div class="bars__fill" :style="{ width: p.pct + '%' }">{{ p.count }}</div>
            </div>
          </div>
          <EmptyState v-if="!byPlatform.length" text="暂无数据" size="sm" />
        </div>
      </Panel>
    </div>

    <Panel title="趋势（发布 / 互动 / 线索）">
      <div ref="chartRef" class="trend">
        <svg :viewBox="`0 0 ${chartW} ${chartH}`" class="trend__svg" preserveAspectRatio="none">
          <line v-for="(g, i) in gridY" :key="'y' + i" :x1="0" :x1-ignore="0" :y1="g.y" :x2="chartW" :y2="g.y" class="trend__grid" />
          <polyline :points="publishedPoints" class="trend__line is-pub" />
          <polyline :points="commentPoints" class="trend__line is-cmt" />
          <polyline :points="leadPoints" class="trend__line is-lead" />
        </svg>
        <div class="trend__legend">
          <span><i class="dot is-pub" /> 发布</span>
          <span><i class="dot is-cmt" /> 互动</span>
          <span><i class="dot is-lead" /> 线索</span>
        </div>
      </div>
      <p class="ov__hint">横轴为最近 {{ range }} 天，纵轴为每日数量（归一化展示趋势）。</p>
    </Panel>

    <Panel title="账号发布成功率">
      <BaseTable ref="acctRef" :columns="acctColumns" :fetch="fetchAcct" :action-width="0" />
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { analyticsApi } from '@/api/analytics';
import { platformColor, platformLabel } from '@/constants/platform';

/** 数据复盘：内容表现（概览 + 平台对比 + 趋势 + 账号成功率）。 */

const toast = useToast();

const RANGE_OPTIONS = [
  { label: '近 7 天', value: 7 },
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 },
];
const range = ref(30);

const ov = reactive<any>({
  summary: {},
  funnel: {},
  byPlatform: [],
  statusDist: {},
  contentDist: {},
  accounts: {},
});
const s = computed(() => ov.summary || {});

const funnelStages = computed(() => {
  const f = ov.funnel || {};
  const max = Math.max(f.comments || 0, 1);
  return [
    { label: '评论互动', value: f.comments || 0, pct: ((f.comments || 0) / max) * 100, color: 'brand' },
    { label: '已回复', value: f.replied || 0, pct: ((f.replied || 0) / max) * 100, color: 'brand' },
    { label: '私信会话', value: f.sessions || 0, pct: ((f.sessions || 0) / max) * 100, color: 'warning' },
    { label: '线索', value: f.leads || 0, pct: ((f.leads || 0) / max) * 100, color: 'success' },
    { label: '已转化', value: f.qualified || 0, pct: ((f.qualified || 0) / max) * 100, color: 'success' },
  ];
});

const byPlatform = computed(() => {
  const list = ov.byPlatform || [];
  const max = Math.max(...list.map((p: any) => p.count), 1);
  return list.map((p: any) => ({ ...p, pct: (p.count / max) * 100 }));
});

async function load(): Promise<void> {
  try {
    Object.assign(ov, await analyticsApi.overview());
    void loadTrend();
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  }
}

/* ---------- 趋势图（轻量 SVG） ---------- */
const chartW = 720;
const chartH = 220;
const chartRef = ref<HTMLElement | null>(null);
const trend = ref<any[]>([]);

const gridY = [0, 0.25, 0.5, 0.75, 1].map((g) => ({ y: chartH - g * chartH }));

function points(field: 'published' | 'comments' | 'leads'): string {
  const arr = trend.value;
  if (!arr.length) return '';
  const max = Math.max(...arr.map((d) => Math.max(d.published, d.comments, d.leads)), 1);
  const step = chartW / Math.max(arr.length - 1, 1);
  return arr.map((d, i) => `${Math.round(i * step)},${Math.round(chartH - (d[field] / max) * chartH)}`).join(' ');
}
const publishedPoints = computed(() => points('published'));
const commentPoints = computed(() => points('comments'));
const leadPoints = computed(() => points('leads'));

async function loadTrend(): Promise<void> {
  try {
    trend.value = await analyticsApi.trend(range.value);
  } catch (e: any) {
    toast.error(e?.message || '趋势加载失败');
  }
}

/* ---------- 账号成功率 ---------- */
const acctRef = ref<any>(null);
const acctColumns: TableColumn[] = [
  { prop: 'accountName', label: '账号', minWidth: 180 },
  { prop: 'platform', label: '平台', width: 120, align: 'center' },
  { prop: 'total', label: '发布数', width: 100, align: 'center' },
  { prop: 'completed', label: '成功数', width: 100, align: 'center' },
  { prop: 'successRate', label: '成功率', minWidth: 200, align: 'center' },
];
async function fetchAcct(): Promise<{ list: any[]; total: number }> {
  const rows: any[] = await analyticsApi.byAccount(range.value);
  return { list: rows.map((r) => ({ ...r, platform: platformLabel(r.platform) })), total: rows.length };
}

// 切换时间范围后重新拉取概览 / 趋势 / 账号成功率
watch(range, () => {
  void load();
  acctRef.value?.reload();
});

onMounted(load);
</script>

<style scoped>
.ov {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.ov__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.ov__bar > *:first-child {
  width: 160px;
}
.ov__bar-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ov__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 12px;
}
.ov__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.funnel {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.funnel__row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.funnel__label {
  width: 72px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.funnel__track {
  flex: 1;
  background: var(--ds-bg-soft);
  border-radius: var(--ds-radius);
  overflow: hidden;
}
.funnel__fill {
  padding: 6px 10px;
  color: #fff;
  font-size: var(--ds-font-xs);
  border-radius: var(--ds-radius);
  transition: width 0.3s;
}
.funnel__fill.is-brand {
  background: #4d6bfe;
}
.funnel__fill.is-warning {
  background: #e8933a;
}
.funnel__fill.is-success {
  background: #17a673;
}
.bars {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.bars__row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.bars__label {
  width: 90px;
}
.bars__track {
  flex: 1;
  background: var(--ds-bg-soft);
  border-radius: var(--ds-radius);
  overflow: hidden;
}
.bars__fill {
  padding: 6px 10px;
  background: linear-gradient(90deg, #4d6bfe, #7c5cff);
  color: #fff;
  font-size: var(--ds-font-xs);
  border-radius: var(--ds-radius);
}
.trend {
  width: 100%;
}
.trend__svg {
  width: 100%;
  height: 220px;
}
.trend__grid {
  stroke: var(--ds-border);
  stroke-width: 1;
}
.trend__line {
  fill: none;
  stroke-width: 2;
}
.trend__line.is-pub {
  stroke: #4d6bfe;
}
.trend__line.is-cmt {
  stroke: #e8933a;
}
.trend__line.is-lead {
  stroke: #17a673;
}
.trend__legend {
  display: flex;
  gap: 16px;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 4px;
}
.dot.is-pub {
  background: #4d6bfe;
}
.dot.is-cmt {
  background: #e8933a;
}
.dot.is-lead {
  background: #17a673;
}
.ov__hint {
  margin: 8px 0 0;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
@media (max-width: 960px) {
  .ov__grid {
    grid-template-columns: 1fr;
  }
}
</style>
