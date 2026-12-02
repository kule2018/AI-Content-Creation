<template>
  <div class="assets-all">
    <div class="assets-all__stats">
      <StatCard title="素材总数" :value="overview.total" icon="Folder" color="#4d6bfe" />
      <StatCard title="图片" :value="overview.byType?.image || 0" icon="Image" color="#17a673" />
      <StatCard title="视频" :value="overview.byType?.video || 0" icon="Camera" color="#e8933a" />
      <StatCard title="总容量" :value="sizeText" icon="Box" color="#4d6bfe" />
      <StatCard title="已适配平台" :value="overview.readyCount || 0" icon="CheckCircle" color="#17a673" />
    </div>

    <BatchBar :count="selectedIds.length" :loading="loading" @clear="clear">
      <DsButton variant="primary" size="sm" :loading="loading" @click="batchDelete">批量移入回收站</DsButton>
    </BatchBar>

    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      selection
      :action-width="210"
      add-btn
      add-text="上传素材"
      searchable
      exportable
      @selection-change="onSelectionChange"
      @add="uploadOpen = true"
    >
      <template #search>
        <div class="filters">
          <DsSelect v-model="filterType" :options="ASSET_TYPE_OPTIONS" />
          <DsSelect v-model="filterSource" :options="ASSET_SOURCE_OPTIONS" />
          <DsSelect v-model="filterTier" :options="ASSET_TIER_OPTIONS" />
        </div>
      </template>

      <template #col-type="{ row }">
        <DsTag :color="assetTypeColor(row.type)" size="sm">{{ assetTypeLabel(row.type) }}</DsTag>
      </template>
      <template #col-tier="{ row }">
        <DsTag :color="tierColor(row.tier)" size="sm">{{ tierLabel(row.tier) }}</DsTag>
      </template>
      <template #col-source="{ row }">
        <DsTag :color="assetSourceColor(row.source)" size="sm">{{ assetSourceLabel(row.source) }}</DsTag>
      </template>
      <template #col-sizeBytes="{ row }">
        <span>{{ formatSize(row.sizeBytes) }}</span>
      </template>
      <template #col-tags="{ row }">
        <div class="tags">
          <DsTag v-for="t in row.tags || []" :key="t" size="sm">{{ t }}</DsTag>
          <span v-if="!(row.tags || []).length">—</span>
        </div>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton
            v-if="row.type === 'image' || row.type === 'video'"
            variant="text"
            size="sm"
            @click="openProc(row)"
          >
            处理
          </DsButton>
          <DsButton variant="text" size="sm" @click="openPreview(row)">预览</DsButton>
          <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
          <DsButton variant="text" size="sm" @click="onRemove(row)">删除</DsButton>
        </div>
      </template>
    </BaseTable>

    <!-- 上传 -->
    <BaseDrawer v-model:visible="uploadOpen" title="上传素材" size="520px">
      <div class="form">
        <div class="form__field">
          <label>选择文件（≤ 200MB）</label>
          <label class="picker">
            <input type="file" @change="onPick" />
            <span>{{ file?.name || '点击选择文件' }}</span>
          </label>
        </div>
        <BaseForm ref="uploadFormRef" v-model="uploadForm" :fields="uploadFields" label-position="top" />
      </div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="uploadOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="uploading" @click="doUpload">开始上传</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 编辑（名称 / 标签） -->
    <BaseDrawer v-model:visible="editOpen" title="编辑素材" size="520px">
      <BaseForm ref="editFormRef" v-model="editForm" :fields="editFields" label-position="top" />
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="editOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="doEdit">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 预览 -->
    <BaseDrawer v-model:visible="previewOpen" :title="`预览 · ${current?.name || ''}`" size="640px">
      <AssetPreview v-if="current" :row="current" />
    </BaseDrawer>

    <!-- 处理：多尺寸派生 / 模板海报 / 视频转码 -->
    <BaseDrawer v-model:visible="procOpen" :title="`处理 · ${procRow?.name || ''}`" size="520px">
      <template v-if="procRow?.type === 'image'">
        <div class="proc">
          <div class="proc__title">多尺寸派生</div>
          <DsSelect v-model="procSizes" multiple :options="RATIO_OPTIONS" placeholder="选择尺寸" />
          <DsButton variant="primary" size="sm" :loading="procLoading" @click="doDerive">生成多尺寸</DsButton>
        </div>
        <div class="proc">
          <div class="proc__title">模板海报</div>
          <DsInput v-model="posterTitle" placeholder="海报标题（默认素材名）" />
          <DsInput v-model="posterSubtitle" placeholder="副标题（可选）" />
          <DsButton variant="primary" size="sm" :loading="procLoading" @click="doPoster">生成海报</DsButton>
        </div>
      </template>
      <template v-else-if="procRow?.type === 'video'">
        <div class="proc">
          <div class="proc__title">视频转码</div>
          <div class="proc__row">
            <DsInput v-model.number="transW" type="number" placeholder="宽（可选）" />
            <DsInput v-model.number="transH" type="number" placeholder="高（可选）" />
          </div>
          <DsButton variant="primary" size="sm" :loading="procLoading" @click="doTranscode">开始转码</DsButton>
        </div>
      </template>
      <p v-else class="proc__empty">该类型暂不支持派生 / 转码。</p>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { confirm, useToast, type TableColumn } from '@ds';
import { assetsApi } from '@/api/assets';
import BatchBar from '@/components/BatchBar.vue';
import { useBatch } from '@/composables/useBatch';
import AssetPreview from './AssetPreview.vue';
import {
  ASSET_SOURCE_OPTIONS,
  ASSET_TYPE_OPTIONS,
  RATIO_OPTIONS,
  assetSourceColor,
  assetSourceLabel,
  assetTypeColor,
  assetTypeLabel,
  formatSize,
} from '@/constants/asset';

/** 素材中心 · 全部素材：上传、检索、标签维护、预览与软删除。 */

const toast = useToast();
const tableRef = ref<any>(null);
const { selectedIds, loading, onSelectionChange, clear, runBatch } = useBatch(tableRef, () => tableRef.value?.reload());

const filterType = ref('');
const filterSource = ref('');
const filterTier = ref('');

const ASSET_TIER_OPTIONS = [
  { label: '全部分层', value: '' },
  { label: '热层', value: 'hot' },
  { label: '冷存储', value: 'cold' },
  { label: '归档', value: 'archived' },
];

function tierLabel(v?: string): string {
  return { hot: '热层', cold: '冷存储', archived: '归档' }[v || 'hot'] || '热层';
}
function tierColor(v?: string): string {
  return { hot: 'brand', cold: 'warning', archived: 'neutral' }[v || 'hot'] || 'brand';
}

const overview = reactive<any>({ total: 0, byType: {}, bySource: {}, totalBytes: 0, readyCount: 0 });
const sizeText = computed(() => formatSize(overview.totalBytes || 0));

const columns: TableColumn[] = [
  { prop: 'name', label: '名称', minWidth: 200 },
  { prop: 'type', label: '类型', width: 90, align: 'center' },
  { prop: 'source', label: '来源', width: 100, align: 'center' },
  { prop: 'tier', label: '分层', width: 90, align: 'center' },
  { prop: 'sizeBytes', label: '大小', width: 100, align: 'center' },
  { prop: 'tags', label: '标签', minWidth: 200 },
  { prop: 'createdBy', label: '创建人', width: 110 },
  { prop: 'createdAt', label: '创建时间', minWidth: 160 },
];

/* ---------- 上传 ---------- */
const uploadOpen = ref(false);
const uploading = ref(false);
const uploadFormRef = ref<any>(null);
const file = ref<File | null>(null);
const uploadForm = reactive<Record<string, any>>({ name: '', tags: '', source: 'upload', modelName: '' });
const uploadFields = computed(() => [
  { prop: 'name', label: '素材名称', type: 'input', span: 24, placeholder: '留空则使用原文件名' },
  { prop: 'tags', label: '标签（英文逗号分隔）', type: 'input', span: 24, placeholder: '美妆,种草,封面' },
  { prop: 'source', label: '来源', type: 'select', span: 12, options: ASSET_SOURCE_OPTIONS.filter((o) => o.value) },
  { prop: 'modelName', label: '生成模型（AI 来源时填写）', type: 'input', span: 12 },
]);

/* ---------- 编辑 ---------- */
const editOpen = ref(false);
const saving = ref(false);
const editFormRef = ref<any>(null);
const editing = ref<any>(null);
const editForm = reactive<Record<string, any>>({ name: '', tags: '' });
const editFields = [
  { prop: 'name', label: '素材名称', type: 'input', required: true, span: 24 },
  { prop: 'tags', label: '标签（英文逗号分隔）', type: 'input', span: 24 },
];

/* ---------- 预览 ---------- */
const previewOpen = ref(false);
const current = ref<any>(null);

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  return assetsApi.list({
    page: q.page,
    pageSize: q.pageSize,
    keyword: q.keyword,
    type: filterType.value || undefined,
    source: filterSource.value || undefined,
    tier: filterTier.value || undefined,
  });
}

watch([filterType, filterSource, filterTier], () => tableRef.value?.reload());

async function loadOverview(): Promise<void> {
  try {
    Object.assign(overview, await assetsApi.overview());
  } catch (e: any) {
    toast.error(e?.message || '概览加载失败');
  }
}

onMounted(loadOverview);

function onPick(e: Event): void {
  const input = e.target as HTMLInputElement;
  file.value = input.files?.[0] || null;
}

async function doUpload(): Promise<void> {
  if (!file.value) {
    toast.error('请先选择文件');
    return;
  }
  uploading.value = true;
  try {
    await assetsApi.upload(file.value, {
      name: uploadForm.name,
      tags: uploadForm.tags,
      source: uploadForm.source,
      modelName: uploadForm.modelName,
    });
    toast.success('上传成功');
    uploadOpen.value = false;
    file.value = null;
    uploadForm.name = '';
    uploadForm.tags = '';
    tableRef.value?.reload();
    void loadOverview();
  } catch (e: any) {
    toast.error(e?.message || '上传失败');
  } finally {
    uploading.value = false;
  }
}

function openEdit(row: any): void {
  editing.value = row;
  editForm.name = row.name;
  editForm.tags = (row.tags || []).join(',');
  editOpen.value = true;
}

async function doEdit(): Promise<void> {
  try {
    await editFormRef.value.validate();
  } catch {
    toast.error('请填写素材名称');
    return;
  }
  saving.value = true;
  try {
    await assetsApi.update(editing.value.id, {
      name: editForm.name,
      tags: editForm.tags.split(',').map((s: string) => s.trim()).filter(Boolean),
    });
    toast.success('保存成功');
    editOpen.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

function openPreview(row: any): void {
  current.value = row;
  previewOpen.value = true;
}

async function onRemove(row: any): Promise<void> {
  if (!(await confirm(`确认将素材「${row.name || `#${row.id}`}」移入回收站？回收站内可恢复。`, '移入回收站'))) return;
  try {
    await assetsApi.softDelete(row.id);
    toast.success('已移入回收站');
    tableRef.value?.reload();
    void loadOverview();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}

/** 批量移入回收站 */
async function batchDelete(): Promise<void> {
  await runBatch({
    title: '批量移入回收站',
    message: `确认将选中的 ${selectedIds.value.length} 个素材移入回收站？回收站内可恢复。`,
    action: (ids) => assetsApi.batchSoftDelete(ids),
  });
  void loadOverview();
}

/* ---------- 处理：多尺寸 / 海报 / 转码 ---------- */
const procOpen = ref(false);
const procRow = ref<any>(null);
const procLoading = ref(false);
const procSizes = ref<string[]>(['1:1', '3:4', '16:9', '9:16']);
const posterTitle = ref('');
const posterSubtitle = ref('');
const transW = ref<number | undefined>(undefined);
const transH = ref<number | undefined>(undefined);

function openProc(row: any): void {
  procRow.value = row;
  procSizes.value = ['1:1', '3:4', '16:9', '9:16'];
  posterTitle.value = row.name || '';
  posterSubtitle.value = '';
  transW.value = undefined;
  transH.value = undefined;
  procOpen.value = true;
}

async function doDerive(): Promise<void> {
  procLoading.value = true;
  try {
    const res: any = await assetsApi.derive(procRow.value.id, procSizes.value);
    if (res?.supported === false) toast.info(res.reason || '当前环境不支持多尺寸派生');
    else toast.success(`已生成 ${res?.items?.length || 0} 个尺寸`);
    tableRef.value?.reload();
    void loadOverview();
  } catch (e: any) {
    toast.error(e?.message || '派生失败');
  } finally {
    procLoading.value = false;
  }
}

async function doPoster(): Promise<void> {
  procLoading.value = true;
  try {
    const res: any = await assetsApi.poster(procRow.value.id, {
      title: posterTitle.value,
      subtitle: posterSubtitle.value,
      width: 1080,
      height: 1440,
    });
    if (res?.supported === false) toast.info(res.reason || '当前环境不支持海报渲染');
    else toast.success('海报已生成');
    tableRef.value?.reload();
    void loadOverview();
  } catch (e: any) {
    toast.error(e?.message || '海报生成失败');
  } finally {
    procLoading.value = false;
  }
}

async function doTranscode(): Promise<void> {
  procLoading.value = true;
  try {
    const res: any = await assetsApi.transcode(procRow.value.id, {
      width: transW.value || undefined,
      height: transH.value || undefined,
    });
    if (res?.supported === false) toast.info(res.reason || '当前环境不支持转码');
    else toast.success('转码完成');
    tableRef.value?.reload();
    void loadOverview();
  } catch (e: any) {
    toast.error(e?.message || '转码失败');
  } finally {
    procLoading.value = false;
  }
}
</script>

<style scoped>
.assets-all {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.assets-all__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 12px;
}
.filters {
  display: flex;
  gap: 8px;
}
.filters > * {
  width: 150px;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.ops {
  display: flex;
  gap: 2px;
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.proc {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 0;
  border-bottom: 1px dashed var(--ds-border, #eaecef);
}
.proc:last-child {
  border-bottom: none;
}
.proc__title {
  font-weight: 600;
  font-size: 13px;
}
.proc__row {
  display: flex;
  gap: 8px;
}
.proc__empty {
  color: #9aa0aa;
  font-size: 13px;
}
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.form__field label {
  display: block;
  margin-bottom: 6px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.picker {
  display: flex;
  align-items: center;
  padding: 10px 12px;
  border: 1px dashed var(--ds-border-strong, var(--ds-border));
  border-radius: var(--ds-radius);
  cursor: pointer;
  color: var(--ds-text-2);
  font-size: var(--ds-font-sm);
}
.picker input {
  display: none;
}
</style>
