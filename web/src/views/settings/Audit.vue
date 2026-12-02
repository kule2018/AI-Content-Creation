<template>
  <div class="audit">
    <div class="audit__bar">
      <DsButton variant="default" size="sm" :loading="exporting" @click="onExport('csv')">导出 CSV</DsButton>
      <DsButton variant="default" size="sm" :loading="exporting" @click="onExport('json')">导出 JSON</DsButton>
    </div>
    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      searchable
      refreshable
      exportable
      :action-width="0"
    >
      <template #col-action="{ row }">
        <span class="mono">{{ row.action }}</span>
      </template>
      <template #col-detail="{ row }">
        <span class="audit__detail">{{ row.detail ? JSON.stringify(row.detail) : '—' }}</span>
      </template>
      <template #col-createdAt="{ row }">
        <span>{{ fmt(row.createdAt) }}</span>
      </template>
    </BaseTable>

    <DsAlert
      type="info"
      description="审计日志仅追加：系统不提供修改与删除接口，写操作（POST / PATCH / DELETE）由全局拦截器自动留痕，密码与凭证字段在落库前已脱敏。"
    />
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useToast, DsButton, type TableColumn } from '@ds';
import { authApi } from '@/api/auth';

/** 审计日志检索：按操作人 / 动作 / 目标 / 时间回溯全链路操作。 */

const toast = useToast();
const tableRef = ref<any>(null);
const exporting = ref(false);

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
    const data: any = await authApi.exportAudit(format);
    let content: string;
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      content = await data.text();
    } else {
      content = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    }
    download(`审计日志.${format}`, content, format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json');
    toast.success('已开始下载');
  } catch (e: any) {
    toast.error(e?.message || '导出失败');
  } finally {
    exporting.value = false;
  }
}

const columns: TableColumn[] = [
  { prop: 'action', label: '动作', minWidth: 220 },
  { prop: 'userName', label: '操作人', width: 120 },
  { prop: 'targetType', label: '目标类型', width: 110, align: 'center' },
  { prop: 'targetId', label: '目标 ID', width: 110 },
  { prop: 'detail', label: '明细', minWidth: 260 },
  { prop: 'ip', label: 'IP', width: 130 },
  { prop: 'createdAt', label: '时间', width: 170 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return authApi.listAudit({ page: q.page, pageSize: q.pageSize, keyword: q.keyword });
}

function fmt(v: any): string {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString('zh-CN');
}
</script>

<style scoped>
.audit {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ds-font-xs);
}
.audit__detail {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
</style>
