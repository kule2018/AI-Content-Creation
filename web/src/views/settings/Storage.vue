<template>
  <div class="st">
    <DsAlert
      type="info"
      description="定义素材的冷存储与版本清理策略：长期未访问素材转冷存储降本，版本数与回收站保留期受控，避免对象存储无限增长。"
    />

    <Panel title="冷存储概览">
      <div class="st__stats">
        <div class="st__stat">
          <span class="st__num">{{ stats.tiers.hot }}</span>
          <span class="st__lbl">热层素材</span>
        </div>
        <div class="st__stat">
          <span class="st__num">{{ stats.tiers.cold }}</span>
          <span class="st__lbl">冷存储素材</span>
        </div>
        <div class="st__stat">
          <span class="st__num">{{ stats.tiers.archived }}</span>
          <span class="st__lbl">归档素材</span>
        </div>
        <div class="st__stat">
          <span class="st__num">{{ formatBytes(stats.totalBytes) }}</span>
          <span class="st__lbl">占用容量</span>
        </div>
        <div class="st__stat">
          <span class="st__num">{{ stats.trash }}</span>
          <span class="st__lbl">回收站</span>
        </div>
      </div>
      <div v-if="stats.lastRunAt" class="st__run">
        上次执行：{{ fmt(stats.lastRunAt) }}
        <template v-if="stats.lastReport">
          · 转冷 {{ stats.lastReport.coldMoved }} · 清理版本 {{ stats.lastReport.versionsPurged }} · 回收站
          {{ stats.lastReport.trashPurged }}
          <span v-if="stats.lastReport.errors?.length" class="st__err">· 异常 {{ stats.lastReport.errors.length }}</span>
        </template>
      </div>
      <div class="st__foot">
        <DsButton variant="primary" size="md" :loading="applying" @click="onApply">立即执行策略</DsButton>
        <span class="st__hint">
          手动触发与每日定时任务共用同一条链路：超期热素材转冷、版本数超限裁剪、回收站按保留期彻底删除。
        </span>
      </div>
    </Panel>

    <Panel title="素材冷存储 / 版本清理策略">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top" />
      <div class="st__foot">
        <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存策略</DsButton>
      </div>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useToast } from '@ds';
import { settingsApi } from '@/api/settings';

/** 系统设置：素材冷存储与版本清理策略（T14）。 */
const toast = useToast();
const formRef = ref<any>(null);
const saving = ref(false);
const applying = ref(false);
const stats = reactive<any>({ tiers: { hot: 0, cold: 0, archived: 0 }, totalBytes: 0, trash: 0, lastRunAt: null, lastReport: null });

const form = reactive<any>({
  coldStorageAfterDays: 90,
  keepVersions: 5,
  autoCleanupDays: 30,
  compressEnabled: true,
  coldStorageBucket: 'oss-cold://matrix-media',
});

const fields: any[] = [
  { prop: 'coldStorageAfterDays', label: '冷存储阈值（天，超过未访问转冷存储）', type: 'number', span: 12, min: 1 },
  { prop: 'keepVersions', label: '版本保留上限（单素材）', type: 'number', span: 12, min: 1 },
  { prop: 'autoCleanupDays', label: '回收站自动清理（天）', type: 'number', span: 12, min: 1 },
  { prop: 'compressEnabled', label: '冷存储自动转码压缩', type: 'switch', span: 12 },
  { prop: 'coldStorageBucket', label: '冷存储目标桶', span: 24 },
];

function fmt(ts?: string): string {
  return ts ? new Date(ts).toLocaleString() : '';
}

function formatBytes(n: number): string {
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(n) / Math.log(1024));
  return `${(n / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${units[i]}`;
}

async function loadStats(): Promise<void> {
  try {
    Object.assign(stats, await settingsApi.storageStats());
  } catch (e: any) {
    toast.error(e?.message || '加载概览失败');
  }
}

onMounted(async () => {
  try {
    Object.assign(form, await settingsApi.getStoragePolicy());
  } catch (e: any) {
    toast.error(e?.message || '加载策略失败');
  }
  await loadStats();
});

async function onSave(): Promise<void> {
  saving.value = true;
  try {
    Object.assign(form, await settingsApi.saveStoragePolicy({ ...form }));
    toast.success('策略已保存');
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onApply(): Promise<void> {
  applying.value = true;
  try {
    const report = await settingsApi.applyStoragePolicy();
    toast.success(`执行完成：转冷 ${report.coldMoved} · 清理版本 ${report.versionsPurged} · 回收站 ${report.trashPurged}`);
    await loadStats();
  } catch (e: any) {
    toast.error(e?.message || '执行失败');
  } finally {
    applying.value = false;
  }
}
</script>

<style scoped>
.st {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.st__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.st__stat {
  flex: 1 1 120px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 16px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
}
.st__num {
  font-size: 24px;
  font-weight: 600;
  color: var(--ds-text-1);
}
.st__lbl {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.st__run {
  margin-top: 10px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.st__err {
  color: var(--ds-danger, #e54d42);
}
.st__foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 8px;
}
.st__hint {
  flex: 1;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
  line-height: 1.7;
}
</style>
