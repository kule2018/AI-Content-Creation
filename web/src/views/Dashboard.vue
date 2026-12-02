<template>
  <div class="dash">
    <!-- 概览卡片：全部来自后端聚合（运维总览 + 内容审核统计） -->
    <div class="dash__stats">
      <StatCard
        title="待发布任务"
        :value="stats.pendingPublish"
        icon="Calendar"
        color="#4d6bfe"
        :sub="`队列中 ${queue.waiting} · 延迟 ${queue.delayed}`"
      />
      <StatCard
        title="待人工审核"
        :value="stats.pendingReview"
        icon="Stamp"
        color="#e8933a"
        sub="审核通过后才能发布"
      />
      <StatCard
        title="失败 / 需人工"
        :value="stats.failed"
        icon="Warning"
        color="#e5484d"
        :sub="`发布成功率 ${publish.successRate ?? 0}%`"
      />
      <StatCard
        title="线索总数"
        :value="stats.leads"
        icon="Star"
        color="#17a673"
        :sub="`已转化 ${stats.qualified}`"
      />
    </div>

    <div class="dash__cols">
      <Panel title="待处理告警">
        <template #extra>
          <DsButton variant="text" size="sm" @click="go('/settings/system')">运维监控</DsButton>
        </template>
        <div v-if="loading" class="dash__empty">加载中…</div>
        <div v-else-if="!overview.alerts?.length" class="dash__empty">暂无告警，链路运行正常</div>
        <template v-else>
          <div
            v-for="(a, i) in overview.alerts"
            :key="`${a.text}-${i}`"
            class="dash__alert"
            :class="`is-${a.level}`"
          >
            <span class="dash__dot" />
            <span class="dash__alert-text">{{ a.text }}</span>
          </div>
        </template>
      </Panel>

      <Panel title="链路健康">
        <div class="dash__health">
          <div class="dash__cell">
            <span>队列驱动</span>
            <b>{{ queue.driver }}</b>
          </div>
          <div class="dash__cell">
            <span>等待 / 失败</span>
            <b>{{ queue.waiting }} / {{ queue.failed }}</b>
          </div>
          <div class="dash__cell">
            <span>在线 Worker</span>
            <b>{{ onlineWorkers }} / {{ overview.workers?.length || 0 }}</b>
          </div>
          <div class="dash__cell">
            <span>异常账号</span>
            <b>{{ overview.accounts?.abnormal || 0 }} / {{ overview.accounts?.total || 0 }}</b>
          </div>
          <div class="dash__cell">
            <span>高风险评论</span>
            <b>{{ overview.engagement?.highRisk || 0 }}</b>
          </div>
          <div class="dash__cell">
            <span>限流平台</span>
            <b>{{ throttled }}</b>
          </div>
        </div>
      </Panel>
    </div>

    <Panel v-if="canOps" title="生产协作待办">
      <template #extra>
        <DsButton variant="text" size="sm" @click="go('/ops')">协作台</DsButton>
      </template>
      <div v-if="!opsTasks.length" class="dash__empty">暂无待办生产任务，去「生产协作台」新建或让 AI 拆解目标</div>
      <div
        v-for="t in opsTasks"
        :key="t.id"
        class="dash__task"
        role="button"
        tabindex="0"
        @click="go('/ops')"
        @keydown.enter="go('/ops')"
      >
        <span class="dash__task-id">#{{ t.id }}</span>
        <span class="dash__task-title">{{ t.title }}</span>
        <DsTag size="sm" :color="OPS_STATUS_META[t.status]?.color || 'neutral'">
          {{ OPS_STATUS_META[t.status]?.label || t.status }}
        </DsTag>
        <DsTag v-if="t.overdue" size="sm" color="danger">逾期</DsTag>
        <span class="dash__task-time">{{ formatTime(t.dueAt) }}</span>
        <DsButton variant="text" size="sm" @click.stop="go('/ops')">处理</DsButton>
      </div>
    </Panel>

    <Panel title="最近发布任务">
      <template #extra>
        <DsButton variant="text" size="sm" @click="go('/publish/tasks')">查看全部</DsButton>
      </template>
      <div v-if="!tasks.length" class="dash__empty">还没有发布任务，去「内容创作」发布第一条</div>
      <div
        v-for="t in tasks"
        :key="t.id"
        class="dash__task"
        role="button"
        tabindex="0"
        @click="go('/publish/tasks')"
        @keydown.enter="go('/publish/tasks')"
      >
        <span class="dash__task-id">#{{ t.id }}</span>
        <span class="dash__task-title">{{ t.title }}</span>
        <DsTag size="sm" :color="platformColor(t.platform)">{{ platformLabel(t.platform) }}</DsTag>
        <DsTag size="sm" :color="taskStatusColor(t.status)">{{ taskStatusLabel(t.status) }}</DsTag>
        <span class="dash__task-time">{{ formatTime(t.scheduledAt) }}</span>
        <DsButton variant="text" size="sm" @click.stop="go('/publish/tasks')">查看</DsButton>
      </div>
    </Panel>

    <Panel title="快捷入口">
      <div class="dash__quick">
        <DsButton v-if="canCreate" variant="default" size="md" @click="go('/create/content')">新建内容</DsButton>
        <DsButton v-if="canReview" variant="default" size="md" @click="go('/create/review')">审核队列</DsButton>
        <DsButton v-if="canPublish" variant="default" size="md" @click="go('/publish/calendar')">排期日历</DsButton>
        <DsButton v-if="canAnalytics" variant="default" size="md" @click="go('/analytics/metrics')">数据回填</DsButton>
        <DsButton v-if="canEngagement" variant="default" size="md" @click="go('/engagement/comments')">评论互动</DsButton>
        <DsButton v-if="canAi" variant="default" size="md" @click="go('/ai/prompts')">Prompt 模板</DsButton>
        <DsButton v-if="canCompliance" variant="default" size="md" @click="go('/compliance/words')">合规中心</DsButton>
      </div>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useToast } from '@ds';
import { monitoringApi } from '@/api/monitoring';
import { publishApi, taskStatusColor, taskStatusLabel } from '@/api/publish';
import { contentApi } from '@/api/content';
import { opsApi, OPS_STATUS_META } from '@/api/ops';
import { useAuthStore } from '@/stores/auth';
import { platformColor, platformLabel } from '@/constants/platform';

/**
 * 工作台：把「今天要处理什么」放在首屏。
 * 数据全部走真实接口（运维总览 / 内容审核 / 发布任务），
 * 后端不可用时保持骨架 + 错误提示，不伪造数字。
 */
const router = useRouter();
const toast = useToast();
const auth = useAuthStore();
// 快捷入口与聚合请求按角色收敛：审核员 / 客服 / 只读没有对应模块权限，
// 无差别请求会 403 并让整个工作台加载失败。
const canCreate = computed(() => auth.can('create-content'));
const canReview = computed(() => auth.can('create-review'));
const canPublish = computed(() => auth.can('publish'));
const canAnalytics = computed(() => auth.can('analytics'));
const canEngagement = computed(() => auth.can('engagement'));
const canAi = computed(() => auth.can('ai') || auth.can('ai-prompts'));
const canCompliance = computed(() => auth.can('compliance'));
const canOps = computed(() => auth.can('ops'));

const loading = ref(false);
const opsTasks = ref<any[]>([]);
const overview = ref<any>({ queue: {}, publish: {}, accounts: {}, engagement: {}, workers: [], limits: [], alerts: [] });
const tasks = ref<any[]>([]);
const stats = reactive({ pendingPublish: 0, pendingReview: 0, failed: 0, leads: 0, qualified: 0 });

const queue = computed(() => overview.value.queue || {});
const publish = computed(() => overview.value.publish || {});
const onlineWorkers = computed(
  () => (overview.value.workers || []).filter((w: any) => w.status === 'online').length,
);
const throttled = computed(
  () => (overview.value.limits || []).filter((l: any) => l.limit && l.used / l.limit >= 0.8).length,
);

function go(path: string): void {
  router.push(path);
}

function formatTime(v?: string | Date | null): string {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function load(): Promise<void> {
  loading.value = true;
  try {
    const [ov, pendingContent, recent, opsTodo] = await Promise.all([
      monitoringApi.overview().catch(() => ({})),
      // 只看待审核数量，取 1 条是为了拿 total；无审核权限就不请求
      canReview.value
        ? contentApi.list({ page: 1, pageSize: 1, reviewStatus: 'pending' }).catch(() => null)
        : Promise.resolve(null),
      canPublish.value ? publishApi.list({ page: 1, pageSize: 6 }).catch(() => null) : Promise.resolve(null),
      // 协作台按角色收敛：没有 ops 权限就不请求，避免 403 拖垮整个工作台
      canOps.value
        ? opsApi.list({ page: 1, pageSize: 5, status: 'todo' }).catch(() => null)
        : Promise.resolve(null),
    ]);
    overview.value = ov || {};
    tasks.value = recent?.list || [];
    opsTasks.value = opsTodo?.list || [];

    const byStatus = publish.value.byStatus || {};
    stats.pendingPublish = (byStatus.scheduled || 0) + (byStatus.queued || 0) + (byStatus.active || 0);
    stats.failed = (byStatus.failed || 0) + (byStatus.manual || 0);
    stats.pendingReview = pendingContent?.total || 0;
    stats.leads = overview.value.engagement?.leads || 0;
    stats.qualified = overview.value.engagement?.qualified || 0;
  } catch (e: any) {
    toast.error(e?.message || '工作台数据加载失败');
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.dash {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.dash__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}
.dash__cols {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  gap: 16px;
}
.dash__empty {
  padding: 16px;
  text-align: center;
  color: var(--ds-text-3);
  font-size: var(--ds-font-sm);
}
.dash__alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-sm);
  line-height: 1.7;
}
.dash__alert + .dash__alert {
  margin-top: 6px;
}
.dash__dot {
  flex: 0 0 8px;
  width: 8px;
  height: 8px;
  margin-top: 7px;
  border-radius: 50%;
  background: var(--ds-text-3);
}
.dash__alert.is-danger .dash__dot {
  background: var(--ds-danger);
}
.dash__alert.is-warning .dash__dot {
  background: var(--ds-warning);
}
.dash__alert.is-info .dash__dot {
  background: var(--ds-brand);
}
.dash__alert-text {
  color: var(--ds-text-2);
}
.dash__health {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.dash__cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
}
.dash__cell span {
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.dash__cell b {
  font-size: var(--ds-font-md, 15px);
}
.dash__task {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--ds-radius-sm);
  font-size: var(--ds-font-sm);
  cursor: pointer;
}
.dash__task:hover {
  background: var(--ds-bg-hover);
}
.dash__task-id {
  flex: 0 0 46px;
  color: var(--ds-text-3);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ds-font-xs);
}
.dash__task-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dash__task-time {
  flex: 0 0 auto;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.dash__quick {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
@media (max-width: 1100px) {
  .dash__cols {
    grid-template-columns: 1fr;
  }
}
</style>
