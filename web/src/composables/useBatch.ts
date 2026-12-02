import { computed, ref, type Ref } from 'vue';
import { confirm, useToast } from '@ds';

/**
 * 列表批量操作复用逻辑。
 *
 * 用法：
 *   const { selectedIds, onSelectionChange, clear, loading, runBatch } =
 *     useBatch(tableRef, () => tableRef.value?.reload());
 *   <BaseTable ref="tableRef" :selection @selection-change="onSelectionChange" ... />
 *   <BatchBar :count="selectedIds.length" :loading="loading" @clear="clear">
 *     <DsButton @click="runBatch({ ... })">批量删除</DsButton>
 *   </BatchBar>
 *
 * runBatch 统一负责：空选校验 → 二次确认 → 调用批量接口（返回 { succeeded, failed }）→
 * 汇总 Toast → 清空表格选择并刷新列表。单条失败由后端逐条返回明细，不影响其余。
 */
export function useBatch(tableRef: Ref<any>, reload: () => void) {
  const toast = useToast();
  const selected = ref<any[]>([]);
  const loading = ref(false);
  const selectedIds = computed(() => selected.value.map((r) => r.id).filter((v) => v !== undefined));

  function onSelectionChange(rows: any[]): void {
    selected.value = rows || [];
  }
  function clear(): void {
    // 同时清空表格内部勾选态，避免刷新后复选框残留
    tableRef.value?.clearSelection?.();
    selected.value = [];
  }

  async function runBatch(opts: {
    title: string;
    message: string;
    action: (ids: number[]) => Promise<{ succeeded: number[]; failed: { id: number; reason: string }[] }>;
  }): Promise<void> {
    if (!selectedIds.value.length) {
      toast.error('请先选择至少一项');
      return;
    }
    if (!(await confirm(opts.message, opts.title))) return;
    loading.value = true;
    try {
      const res = await opts.action(selectedIds.value);
      const failMsg = res.failed.length ? `，失败 ${res.failed.length} 项` : '';
      if (res.failed.length) console.warn('[batch] 部分失败：', res.failed);
      toast.success(`已处理 ${res.succeeded.length} 项${failMsg}`);
      clear();
      reload();
    } catch (e: any) {
      toast.error(e?.message || '批量操作失败');
    } finally {
      loading.value = false;
    }
  }

  return { selected, selectedIds, loading, onSelectionChange, clear, runBatch };
}
