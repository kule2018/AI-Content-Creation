<template>
  <div class="at">
    <div class="at__bar">
      <DsSelect v-model="range" :options="RANGE_OPTIONS" />
      <div class="at__bar-right">
        <DsButton variant="default" size="sm" :loading="exporting" @click="onExport('csv')">导出 CSV</DsButton>
        <DsButton variant="default" size="sm" :loading="exporting" @click="onExport('json')">导出 JSON</DsButton>
        <IconButton icon="Refresh" title="刷新" @click="load" />
      </div>
    </div>

    <Panel title="线索归因链路（内容 → 互动 → 私信 → 线索）">
      <template #extra>
        <span class="at__cnt">共 {{ total }} 条</span>
      </template>
      <BaseTable ref="tblRef" :columns="columns" :fetch="fetchData" :action-width="0" />
      <p class="at__hint">
        每条线索保留来源平台 / 账号 / 内容 / 评论 / 会话 ID，形成可追溯归因链；触达前校验联系许可与「停止触达」标记。
      </p>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { analyticsApi } from '@/api/analytics';
import { platformLabel } from '@/constants/platform';

/** 数据复盘：归因报表（含 CSV / JSON 导出，T17）。 */
const toast = useToast();
const exporting = ref(false);
const total = ref(0);
const RANGE_OPTIONS = [
  { label: '近 7 天', value: 7 },
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 },
];
const range = ref(30);

function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
async function onExport(format: 'csv' | 'json'): Promise<void> {
  exporting.value = true;
  try {
    const data = await analyticsApi.exportAnalytics(format);
    let content: string;
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      // 真实后端返回的是文件流 Blob，需读成文本
      content = await data.text();
    } else if (typeof data === 'string') {
      content = data;
    } else {
      content = JSON.stringify(data, null, 2);
    }
    download(
      `归因报表.${format}`,
      content,
      format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
    );
    toast.success('已开始下载');
  } catch (e: any) {
    toast.error(e?.message || '导出失败');
  } finally {
    exporting.value = false;
  }
}

const columns: TableColumn[] = [
  { prop: 'platform', label: '来源平台', width: 120, align: 'center' },
  { prop: 'accountName', label: '来源账号', minWidth: 140 },
  { prop: 'contentTitle', label: '来源内容', minWidth: 200 },
  { prop: 'commentId', label: '评论 ID', width: 100, align: 'center' },
  { prop: 'sessionId', label: '会话 ID', width: 100, align: 'center' },
  { prop: 'status', label: '状态', width: 110, align: 'center' },
  { prop: 'consent', label: '联系许可', width: 100, align: 'center' },
  { prop: 'stop', label: '停止触达', width: 100, align: 'center' },
  { prop: 'owner', label: '负责人', width: 110, align: 'center' },
  { prop: 'createdAt', label: '创建时间', minWidth: 160 },
];
async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const rows: any[] = await analyticsApi.attribution(range.value);
  total.value = rows.length;
  return { list: rows, total: rows.length };
}

// 切换时间范围后重新拉取归因数据
watch(range, () => (tblRef.value as any)?.refresh?.());
async function load(): Promise<void> {
  try {
    await (tblRef.value as any)?.refresh?.();
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  }
}
const tblRef = ref<any>(null);
onMounted(load);
</script>

<style scoped>
.at { display: flex; flex-direction: column; gap: 16px; }
.at__bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.at__bar > *:first-child { width: 160px; }
.at__bar-right { display: flex; align-items: center; gap: 8px; }
.at__cnt { font-size: var(--ds-font-xs); color: var(--ds-text-3); margin-right: 4px; }
.at__hint { margin: 12px 0 0; font-size: var(--ds-font-xs); color: var(--ds-text-3); line-height: 1.7; }
</style>
