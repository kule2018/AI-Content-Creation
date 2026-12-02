<template>
  <div class="rl">
    <DsAlert
      type="info"
      description="配额按「平台 + 账号」维度统计，以 1 分钟为滑动窗口；达到阈值时任务不判失败，而是自动排队等待下一窗口，避免批量触发平台限流。"
    />

    <Panel title="各平台配额（当前分钟窗口）">
      <template #extra>
        <IconButton icon="Refresh" title="刷新" @click="load" />
      </template>

      <div class="rl__list">
        <div v-for="row in rows" :key="row.platform" class="rl__row">
          <div class="rl__head">
            <DsTag :color="platformColor(row.platform)" size="sm">{{ platformLabel(row.platform) }}</DsTag>
            <span class="rl__num">{{ row.used }} / {{ row.limit }}</span>
            <span class="rl__rest">剩余 {{ row.remaining }}</span>
          </div>
          <DsProgress :percentage="percent(row)" :status="row.remaining === 0 ? 'exception' : undefined" />
        </div>
        <EmptyState v-if="!rows.length" text="暂无配额数据" size="sm" />
      </div>
    </Panel>

    <Panel title="队列状态">
      <div class="rl__queue">
        <StatCard title="驱动" :value="queue.driver === 'redis' ? 'BullMQ + Redis' : '内存队列'" icon="Box" color="#4d6bfe" />
        <StatCard title="等待中" :value="queue.waiting || 0" icon="Time" color="#e8933a" />
        <StatCard title="延迟（已排期）" :value="queue.delayed || 0" icon="Calendar" color="#4d6bfe" />
        <StatCard title="执行中" :value="queue.active || 0" icon="Refresh" color="#17a673" />
        <StatCard title="已完成" :value="queue.completed || 0" icon="CheckCircle" color="#17a673" />
        <StatCard title="失败" :value="queue.failed || 0" icon="Error" color="#e5484d" />
      </div>
      <p class="rl__hint">
        生产环境请配置 Redis（<code>REDIS_ENABLED=true</code>）并单独启动 Worker 进程（<code>npm run start:worker</code>），
        Worker 可水平扩容，重启不会丢失未完成任务。
      </p>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useToast } from '@ds';
import { publishApi } from '@/api/publish';
import { platformColor, platformLabel } from '@/constants/platform';

/** 平台限流与队列状态：观察配额占用与积压情况。 */

const toast = useToast();
const rows = ref<any[]>([]);
const queue = reactive<any>({ driver: 'memory', waiting: 0, active: 0, delayed: 0, failed: 0, completed: 0 });

async function load(): Promise<void> {
  try {
    rows.value = await publishApi.rateLimits();
    const s = await publishApi.stats();
    Object.assign(queue, s.queue || {});
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  }
}

function percent(row: any): number {
  if (!row.limit) return 0;
  return Math.min(100, Math.round((row.used / row.limit) * 100));
}

onMounted(load);
</script>

<style scoped>
.rl {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.rl__list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.rl__row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rl__head {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: var(--ds-font-sm);
}
.rl__num {
  font-weight: 600;
}
.rl__rest {
  color: var(--ds-text-3);
}
.rl__queue {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}
.rl__hint {
  margin: 14px 0 0;
  font-size: var(--ds-font-sm);
  line-height: 1.9;
  color: var(--ds-text-2);
}
.rl__hint code {
  padding: 0 4px;
  border-radius: 4px;
  background: var(--ds-bg-soft);
}
</style>
