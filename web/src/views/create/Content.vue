<template>
  <div class="studio">
    <div class="studio__head">
      <template v-if="!showTrash">
        <DsButton variant="primary" size="md" @click="draftOpen = true">主题一键成稿</DsButton>
        <DsButton variant="default" size="md" @click="genOpen = true">AI 生成初稿</DsButton>
        <DsButton variant="default" size="md" @click="openCreateBlank">新建空白草稿</DsButton>
        <span class="studio__tip">AI 只出初稿，人工修改率需达到 {{ minRatio }}% 才能通过审核进入发布队列。</span>
      </template>
      <DsButton variant="default" size="md" @click="toggleTrash">{{ showTrash ? '返回内容列表' : '回收站' }}</DsButton>
    </div>

    <BatchBar :count="selectedIds.length" :loading="loading" @clear="clear">
      <template v-if="showTrash">
        <DsButton variant="primary" size="sm" :loading="loading" @click="batchRestore">批量恢复</DsButton>
        <DsButton variant="danger" size="sm" :loading="loading" @click="batchPurge">批量彻底删除</DsButton>
      </template>
      <DsButton v-else variant="danger" size="sm" :loading="loading" @click="batchDelete">批量删除</DsButton>
    </BatchBar>

    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      selection
      searchable
      exportable
      :action-width="210"
      @selection-change="onSelectionChange"
    >
      <template #search>
        <div v-if="!showTrash" class="filters">
          <DsSelect v-model="filterStatus" :options="[{ label: '全部状态', value: '' }, ...REVIEW_STATUS_OPTION_LIST]" />
        </div>
      </template>

      <template #col-reviewStatus="{ row }">
        <DsTag :color="reviewStatusColor(row.reviewStatus)" size="sm">{{ reviewStatusLabel(row.reviewStatus) }}</DsTag>
      </template>
      <template #col-mediaType="{ row }">
        <DsTag :color="mediaColor(row.mediaType)" size="sm">{{ mediaLabel(row.mediaType) }}</DsTag>
      </template>
      <template #col-editRatio="{ row }">
        <div v-if="row.aiRawVersion" class="ratio">
          <DsProgress :value="row.editRatio" :status="editRatioOk(row.editRatio, minRatio) ? 'success' : 'danger'" />
          <span>{{ row.editRatio }}%</span>
        </div>
        <DsTag v-else size="sm" color="success">人工原创</DsTag>
      </template>
      <template #col-humanEdited="{ row }">
        <DsTag :color="row.humanEdited ? 'success' : 'neutral'" size="sm">{{ row.humanEdited ? '已人工修改' : '未修改' }}</DsTag>
      </template>
      <template #col-aiTag="{ row }">
        <DsTag v-if="row.aiRawVersion" color="deep" size="sm">AI 生成</DsTag>
        <span v-else class="muted">—</span>
      </template>
      <template #action="{ row }">
        <div v-if="showTrash" class="ops">
          <DsButton variant="primary" size="sm" @click="onRestore(row)">恢复</DsButton>
          <DsButton variant="text" size="sm" @click="onPurge(row)">彻底删除</DsButton>
        </div>
        <div v-else class="ops">
          <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
          <DsButton variant="text" size="sm" @click="createOpsTask(row)">建任务</DsButton>
          <DsButton variant="text" size="sm" @click="openVersions(row)">版本历史</DsButton>
          <DsButton variant="text" size="sm" @click="onAiCover(row)">AI 配图</DsButton>
          <DsButton
            v-if="['draft', 'rejected'].includes(row.reviewStatus)"
            variant="text"
            size="sm"
            @click="onSubmitReview(row)"
          >
            提交审核
          </DsButton>
          <DsTag v-else-if="row.reviewStatus === 'pending'" size="sm" color="warning">审核中</DsTag>
          <DsButton v-else variant="primary" size="sm" @click="openPublish(row)">发布</DsButton>
          <DsButton variant="text" size="sm" @click="onRemove(row)">删除</DsButton>
        </div>
      </template>
    </BaseTable>

    <!-- AI 生成 -->
    <BaseDrawer v-model:visible="genOpen" title="AI 生成初稿" size="620px">
      <BaseForm ref="genFormRef" v-model="genForm" :fields="genFields" label-position="top">
        <template #field-variables>
          <div class="vars">
            <div v-for="v in genVars" :key="v.key" class="vars__row">
              <span class="vars__key">{{ v.key }}</span>
              <DsInput v-model="v.value" :placeholder="v.defaultValue || v.label" />
            </div>
            <span v-if="!genVars.length" class="vars__empty">所选模板无变量，或直接填写下方提示词</span>
          </div>
        </template>
        <template #field-prompt>
          <DsInput v-model="genForm.prompt" type="textarea" :rows="4" placeholder="不选模板时直接写提示词" />
        </template>
      </BaseForm>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="genOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="generating" @click="doGenerate">生成</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 主题一键成稿：主题进，正文 + 3 个候选标题 + 标签 + 配图出 -->
    <BaseDrawer v-model:visible="draftOpen" title="主题一键成稿" size="680px">
      <BaseForm ref="draftFormRef" v-model="draftForm" :fields="draftFields" label-position="top">
        <template #field-topic>
          <DsInput v-model="draftForm.topic" placeholder="例如：早八人如何用 3 分钟搞定早餐" />
        </template>
        <template #field-keywords>
          <DsInput v-model="draftForm.keywordsText" placeholder="逗号分隔，例如：效率、早餐、通勤" />
        </template>
      </BaseForm>

      <div v-if="draftResult" class="draft">
        <div class="draft__section">3 个候选标题（点击切换主标题）</div>
        <div class="draft__titles">
          <div
            v-for="(t, i) in draftResult.titles"
            :key="i"
            class="draft__title"
            :class="{ 'is-active': draftTitleIndex === i }"
            @click="draftTitleIndex = i"
          >
            {{ t }}
          </div>
        </div>

        <div class="draft__section">正文预览</div>
        <pre class="draft__body">{{ draftResult.content.body }}</pre>

        <div class="draft__section">标签</div>
        <div class="draft__tags">
          <DsTag v-for="t in draftResult.tags" :key="t" size="sm">{{ t }}</DsTag>
          <span v-if="!draftResult.tags?.length" class="edit__hint">模型未返回标签</span>
        </div>

        <template v-if="draftResult.assets?.length">
          <div class="draft__section">推荐配图（点击选择，默认勾选前 3 张）</div>
          <div class="draft__assets">
            <div
              v-for="a in draftResult.assets"
              :key="a.id"
              class="draft__asset"
              :class="{ 'is-active': draftAssetIds.includes(a.id) }"
              @click="toggleDraftAsset(a.id)"
            >
              <img v-if="a.type === 'image' && assetRawUrl(a)" :src="assetRawUrl(a)" :alt="a.name" />
              <div v-else class="draft__asset-file">{{ a.name }}</div>
              <span class="draft__asset-reason">{{ a.matchReason }}</span>
            </div>
          </div>
        </template>
      </div>

      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="draftOpen = false">关闭</DsButton>
          <DsButton v-if="draftResult" variant="text" size="md" :loading="drafting" @click="doAutoDraft">
            重新生成
          </DsButton>
          <DsButton v-if="!draftResult" variant="primary" size="md" :loading="drafting" @click="doAutoDraft">
            生成文章
          </DsButton>
          <DsButton v-else variant="primary" size="md" @click="adoptDraft">采纳并编辑</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 编辑 -->
    <BaseDrawer v-model:visible="editOpen" :title="`编辑 · ${editing?.title || ''}`" size="720px" fullscreen>
      <div class="edit">
        <div class="edit__field">
          <label>标题</label>
          <DsInput v-model="editForm.title" />
        </div>
        <div class="edit__field">
          <label>正文（修改后会自动计算与 AI 原稿的差异率）</label>
          <DsInput v-model="editForm.body" type="textarea" :rows="10" />
        </div>

        <div class="edit__ai">
          <div class="edit__ai-head">
            <span class="edit__ai-title">AI 改稿</span>
            <div class="edit__ai-actions">
              <DsButton size="sm" variant="text" :loading="revising" @click="doRevise('polish')">润色</DsButton>
              <DsButton size="sm" variant="text" :loading="revising" @click="doRevise('expand')">扩写</DsButton>
              <DsButton size="sm" variant="text" :loading="revising" @click="doRevise('shorten')">缩写</DsButton>
            </div>
          </div>
          <div class="edit__ai-input">
            <DsInput v-model="reviseInstruction" placeholder="也可以直接说：把第二段改得更口语化" />
            <DsButton size="sm" variant="default" :loading="revising" @click="doRevise('custom')">按指令改</DsButton>
          </div>

          <div v-if="reviseResult" class="revise">
            <div class="revise__note">{{ reviseResult.note }}</div>
            <div class="draft__section">一次 3 个候选标题（点击应用到标题栏）</div>
            <div class="draft__titles">
              <div v-for="(t, i) in reviseResult.titles" :key="i" class="draft__title" @click="applyTitle(t)">
                {{ t }}
              </div>
            </div>
            <div class="draft__section">改写结果（未保存）</div>
            <pre class="draft__body">{{ reviseResult.body }}</pre>
            <div class="revise__actions">
              <DsButton size="sm" variant="primary" @click="applyRevision">应用到正文</DsButton>
              <DsButton size="sm" variant="text" @click="reviseResult = null">放弃</DsButton>
            </div>
          </div>
          <div class="edit__hint">改写结果不会自动保存：先「应用到正文」，再点右下角「保存」落库。</div>
        </div>
        <div class="edit__field">
          <label>内容形态</label>
          <DsSelect v-model="editForm.mediaType" :options="MEDIA_TYPE_OPTIONS" style="max-width: 220px" />
        </div>
        <div class="edit__field">
          <label>关联素材（图文 / 视频内容挂载媒体）</label>
          <DsSelect
            v-model="editForm.assetIds"
            :options="assetOptions"
            multiple
            filterable
            placeholder="从素材中心选择图片 / 视频"
          />
          <div class="edit__suggest">
            <DsButton size="sm" variant="text" :loading="suggesting" @click="doSuggestAssets">
              从素材库智能配图
            </DsButton>
            <span class="edit__hint">按标题 / 标签匹配，命中理由见缩略图下方</span>
          </div>
          <div v-if="assetSuggestions.length" class="draft__assets">
            <div
              v-for="a in assetSuggestions"
              :key="a.id"
              class="draft__asset"
              :class="{ 'is-active': (editForm.assetIds || []).includes(a.id) }"
              @click="toggleEditAsset(a.id)"
            >
              <img v-if="a.type === 'image' && assetRawUrl(a)" :src="assetRawUrl(a)" :alt="a.name" />
              <div v-else class="draft__asset-file">{{ a.name }}</div>
              <span class="draft__asset-reason">{{ a.matchReason }}</span>
            </div>
          </div>
        </div>
        <div v-if="editing?.aiRawVersion" class="edit__field">
          <label>AI 原稿（只读对照）</label>
          <pre class="edit__raw">{{ editing.aiRawVersion }}</pre>
        </div>
        <div class="edit__meta">
          <DsTag
            v-if="editing?.aiRawVersion"
            :color="editRatioOk(editing?.editRatio || 0, minRatio) ? 'success' : 'warning'"
            size="sm"
          >
            修改率 {{ editing?.editRatio || 0 }}%
          </DsTag>
          <DsTag v-else size="sm" color="success">人工原创（无修改率要求）</DsTag>
          <span class="edit__hint">阈值 {{ minRatio }}% · 模型 {{ editing?.aiModel || '—' }}</span>
        </div>
      </div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="editOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="doSave">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- 发布：一条内容 × 多个账号 -->
    <PublishDrawer v-model:visible="publishOpen" :content="publishContent" @done="onPublished" />

    <!-- 版本历史：快照列表 + 与当前内容对比 + 回退 -->
    <BaseDrawer v-model:visible="versionsOpen" :title="`版本历史 · ${versionsContent?.title || ''}`" size="880px">
      <div class="versions">
        <div class="versions__list">
          <div
            v-for="v in versionList"
            :key="v.id"
            class="versions__item"
            :class="{ 'is-active': selectedVersion?.id === v.id }"
            @click="selectVersion(v)"
          >
            <DsTag :color="versionTypeColor(v.snapshotType)" size="sm">{{ versionTypeLabel(v.snapshotType) }}</DsTag>
            <div class="versions__meta">
              <span class="versions__by">{{ v.createdBy || '系统' }}</span>
              <span class="versions__time">{{ fmt(v.createdAt) }}</span>
            </div>
            <DsButton
              v-if="selectedVersion?.id === v.id"
              size="sm"
              variant="text"
              :loading="deleting"
              @click.stop="onDeleteVersion(v)"
            >
              删除
            </DsButton>
          </div>
          <div v-if="!loadingVersions && !versionList.length" class="muted versions__empty">暂无版本快照</div>
          <div v-if="loadingVersions" class="muted versions__empty">加载中…</div>
        </div>
        <div class="versions__detail" v-if="selectedVersion">
          <div class="versions__detail-head">
            <strong>{{ versionTypeLabel(selectedVersion.snapshotType) }}</strong>
            <span class="muted">与当前内容对比</span>
            <div class="versions__detail-actions">
              <DsButton
                size="sm"
                variant="primary"
                :disabled="versionsContent?.reviewStatus === 'approved'"
                :loading="restoring"
                @click="onRestoreVersion"
              >
                恢复此版本
              </DsButton>
            </div>
          </div>
          <pre class="versions__diff"><span v-for="(p, i) in diffParts" :key="i" :class="`d-${p.type}`">{{ p.text }}</span></pre>
        </div>
        <div v-else class="muted versions__hint">从左侧选择一个版本，查看与当前内容的逐行差异</div>
      </div>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { confirm, useToast, type TableColumn } from '@ds';
import BatchBar from '@/components/BatchBar.vue';
import { useBatch } from '@/composables/useBatch';
import { contentApi, DEFAULT_MIN_EDIT_RATIO, editRatioOk, reviewStatusColor, reviewStatusLabel, versionTypeColor, versionTypeLabel } from '@/api/content';
import { promptApi } from '@/api/prompt';
import { aiApi } from '@/api/ai';
import { assetsApi, assetRawUrl } from '@/api/assets';

const REVIEW_STATUS_OPTION_LIST = [
  { label: '草稿', value: 'draft' },
  { label: '待审核', value: 'pending' },
  { label: '已通过', value: 'approved' },
  { label: '已驳回', value: 'rejected' },
];

const MEDIA_TYPE_OPTIONS = [
  { label: '纯文本', value: 'text' },
  { label: '图片', value: 'image' },
  { label: '视频', value: 'video' },
  { label: '图文', value: 'graphic' },
];

function mediaLabel(v?: string): string {
  return { text: '纯文本', image: '图片', video: '视频', graphic: '图文' }[v || 'text'] || '纯文本';
}
function mediaColor(v?: string): string {
  return { text: 'neutral', image: 'success', video: 'warning', graphic: 'brand' }[v || 'text'] || 'neutral';
}

/** AI 创作台：生成初稿 → 人工修改（量化修改率）→ 提交审核。 */

const toast = useToast();
const route = useRoute();
const router = useRouter();
const minRatio = DEFAULT_MIN_EDIT_RATIO;
const tableRef = ref<any>(null);
const { selectedIds, loading, onSelectionChange, clear, runBatch } = useBatch(tableRef, () => tableRef.value?.reload());
const filterStatus = ref('');
/** 是否处于回收站视图（仅展示已软删内容） */
const showTrash = ref(false);

/* ---------- 生成 ---------- */
const genOpen = ref(false);
const generating = ref(false);
const genFormRef = ref<any>(null);
const templateOptions = ref<{ label: string; value: number }[]>([]);
const modelOptions = ref<{ label: string; value: number }[]>([]);
const assetOptions = ref<{ label: string; value: number }[]>([]);
const genVars = ref<any[]>([]);
const genForm = reactive<Record<string, any>>({ title: '', promptTemplateId: undefined, modelId: undefined, prompt: '', topic: '' });

/* ---------- 主题一键成稿 ---------- */
const draftOpen = ref(false);
const drafting = ref(false);
const draftFormRef = ref<any>(null);
const draftResult = ref<any>(null);
const draftTitleIndex = ref(0);
const draftAssetIds = ref<number[]>([]);
const draftForm = reactive<Record<string, any>>({
  topic: '',
  platform: '',
  tone: '专业但不生硬',
  length: 'medium',
  mediaType: 'text',
  keywordsText: '',
});

const PLATFORM_OPTIONS = [
  { label: '通用（不限平台）', value: '' },
  { label: '抖音', value: 'douyin' },
  { label: '小红书', value: 'xiaohongshu' },
  { label: 'B 站', value: 'bilibili' },
  { label: '快手', value: 'kuaishou' },
  { label: '微信公众号', value: 'wechat' },
  { label: '微博', value: 'weibo' },
];
const TONE_OPTIONS = [
  { label: '专业但不生硬', value: '专业但不生硬' },
  { label: '口语 / 像朋友聊天', value: '口语、像朋友聊天' },
  { label: '种草安利', value: '种草安利' },
  { label: '干货教程', value: '干货教程' },
  { label: '犀利观点', value: '犀利观点' },
];
const LENGTH_OPTIONS = [
  { label: '短（约 600 字）', value: 'short' },
  { label: '中（约 1000 字）', value: 'medium' },
  { label: '长（约 1600 字）', value: 'long' },
];

const draftFields = computed(() => [
  { prop: 'topic', label: '主题（必填）', span: 24 },
  { prop: 'platform', label: '目标平台', type: 'select', span: 8, options: PLATFORM_OPTIONS },
  { prop: 'tone', label: '语气', type: 'select', span: 8, options: TONE_OPTIONS },
  { prop: 'length', label: '篇幅', type: 'select', span: 8, options: LENGTH_OPTIONS },
  { prop: 'mediaType', label: '内容形态', type: 'select', span: 12, options: MEDIA_TYPE_OPTIONS },
  { prop: 'keywords', label: '需要融入的关键词（可选）', span: 12 },
]);

const genFields = computed(() => [
  { prop: 'promptTemplateId', label: 'Prompt 模板', type: 'select', span: 12, options: templateOptions.value },
  { prop: 'modelId', label: '文本模型', type: 'select', span: 12, options: modelOptions.value },
  { prop: 'variables', label: '变量取值', span: 24 },
  { prop: 'prompt', label: '提示词（不选模板时生效）', span: 24 },
  { prop: 'title', label: '内容标题（留空自动取首行）', type: 'input', span: 12 },
  { prop: 'topic', label: '选题 / 关键词', type: 'input', span: 12 },
]);

/* ---------- 编辑 ---------- */
const editOpen = ref(false);
const saving = ref(false);
const editing = ref<any>(null);
const editForm = reactive<Record<string, any>>({ title: '', body: '', mediaType: 'text', assetIds: [] });

/* ---------- 对话式改稿 ---------- */
const revising = ref(false);
const reviseInstruction = ref('');
const reviseResult = ref<any>(null);

/* ---------- 智能配图 ---------- */
const suggesting = ref(false);
const assetSuggestions = ref<any[]>([]);

const columns: TableColumn[] = [
  { prop: 'title', label: '标题', minWidth: 220 },
  { prop: 'mediaType', label: '形态', width: 100, align: 'center' },
  { prop: 'reviewStatus', label: '审核状态', width: 110, align: 'center' },
  { prop: 'aiModel', label: 'AI 模型', width: 130 },
  { prop: 'editRatio', label: '人工修改率', width: 160 },
  { prop: 'humanEdited', label: '人工介入', width: 110, align: 'center' },
  { prop: 'aiTag', label: 'AI 标识', width: 100, align: 'center' },
  { prop: 'topic', label: '选题', width: 120 },
  { prop: 'createdBy', label: '创建人', width: 110 },
  { prop: 'updatedAt', label: '更新时间', minWidth: 160 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const reviewStatus = showTrash.value ? 'deleted' : filterStatus.value || undefined;
  return contentApi.list({ page: q.page, pageSize: q.pageSize, keyword: q.keyword, reviewStatus });
}

/** 切换内容列表 / 回收站 */
function toggleTrash(): void {
  showTrash.value = !showTrash.value;
  clear();
  tableRef.value?.reload();
}

watch(filterStatus, () => tableRef.value?.reload());

watch(
  () => genForm.promptTemplateId,
  async (id) => {
    genVars.value = [];
    if (!id) return;
    try {
      const detail = await promptApi.detail(Number(id));
      genVars.value = (detail.variables || []).map((v: any) => ({ ...v, value: v.defaultValue || '' }));
    } catch (e: any) {
      toast.error(e?.message || '模板加载失败');
    }
  },
);

onMounted(async () => {
  try {
    const res = await promptApi.list({ page: 1, pageSize: 100 });
    templateOptions.value = (res.list || []).map((t: any) => ({ label: `${t.name}（${t.code}）`, value: t.id }));
    // 从「模板库 · 用于创作」带参进入时，自动选中对应模板
    const qTpl = route.query.templateId;
    if (qTpl) {
      const tid = Number(qTpl);
      if (templateOptions.value.some((o) => o.value === tid)) genForm.promptTemplateId = tid;
    }
  } catch {
    /* 忽略 */
  }
  try {
    const m = await aiApi.listModels({ page: 1, pageSize: 100 });
    modelOptions.value = (m.list || [])
      .filter((x: any) => x.capability === 'text' && x.enabled)
      .map((x: any) => ({ label: x.displayName, value: x.id }));
  } catch {
    /* 忽略 */
  }
  try {
    const a = await assetsApi.list({ page: 1, pageSize: 100 });
    assetOptions.value = (a.list || []).map((x: any) => ({
      label: `${x.name}（${x.type}）`,
      value: x.id,
    }));
  } catch {
    /* 忽略 */
  }
});

async function doGenerate(): Promise<void> {
  if (!genForm.promptTemplateId && !genForm.prompt?.trim()) {
    toast.error('请选择 Prompt 模板或填写提示词');
    return;
  }
  generating.value = true;
  try {
    const variables: Record<string, any> = {};
    for (const v of genVars.value) if (v.value) variables[v.key] = v.value;
    await contentApi.generate({
      promptTemplateId: genForm.promptTemplateId,
      modelId: genForm.modelId,
      prompt: genForm.prompt,
      title: genForm.title,
      topic: genForm.topic,
      variables,
    });
    toast.success('生成完成，已进入待审核');
    genOpen.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '生成失败');
  } finally {
    generating.value = false;
  }
}

/* ---------- 主题一键成稿：执行 / 采纳 ---------- */
async function doAutoDraft(): Promise<void> {
  if (!draftForm.topic?.trim()) {
    toast.error('请填写主题');
    return;
  }
  drafting.value = true;
  try {
    const res = await contentApi.autoDraft({
      topic: draftForm.topic.trim(),
      platform: draftForm.platform || undefined,
      tone: draftForm.tone,
      length: draftForm.length,
      mediaType: draftForm.mediaType,
      keywords: String(draftForm.keywordsText || '')
        .split(/[,，、\s]+/)
        .map((s: string) => s.trim())
        .filter(Boolean),
    });
    draftResult.value = res;
    draftTitleIndex.value = 0;
    draftAssetIds.value = (res.assets || []).slice(0, 3).map((a: any) => a.id);
    tableRef.value?.reload();
    toast.success('已生成文章草稿，可切换标题与配图');
  } catch (e: any) {
    toast.error(e?.message || '生成失败');
  } finally {
    drafting.value = false;
  }
}

function toggleDraftAsset(id: number): void {
  const list = [...draftAssetIds.value];
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1);
  else list.push(id);
  draftAssetIds.value = list;
}

/** 采纳：标题 / 正文 / 素材一并带入编辑器，仍需人工确认后保存 */
function adoptDraft(): void {
  const r = draftResult.value;
  if (!r?.content) return;
  const picked = r.titles?.[draftTitleIndex.value] || r.content.title;
  editing.value = { ...r.content, title: picked };
  editForm.title = picked;
  editForm.body = r.content.body;
  editForm.mediaType = r.content.mediaType || 'text';
  editForm.assetIds = [...draftAssetIds.value];
  reviseResult.value = null;
  assetSuggestions.value = [];
  draftOpen.value = false;
  editOpen.value = true;
  toast.success('已带入编辑器，确认修改后保存');
}

/* ---------- 对话式改稿 ---------- */
async function doRevise(action: 'polish' | 'expand' | 'shorten' | 'custom'): Promise<void> {
  if (!editing.value?.id) {
    toast.error('请先保存草稿，再使用 AI 改稿');
    return;
  }
  if (action === 'custom' && !reviseInstruction.value.trim()) {
    toast.error('请填写改稿指令');
    return;
  }
  revising.value = true;
  try {
    reviseResult.value = await contentApi.revise(editing.value.id, {
      action,
      instruction: action === 'custom' ? reviseInstruction.value.trim() : undefined,
      apply: false,
    });
    toast.success('改写完成，确认后可应用到正文');
  } catch (e: any) {
    toast.error(e?.message || '改稿失败');
  } finally {
    revising.value = false;
  }
}

function applyTitle(t: string): void {
  editForm.title = t;
  toast.success('已应用候选标题');
}

function applyRevision(): void {
  if (!reviseResult.value?.body) return;
  editForm.body = reviseResult.value.body;
  reviseResult.value = null;
  toast.success('已应用到正文（记得点保存）');
}

/* ---------- 智能配图 ---------- */
async function doSuggestAssets(): Promise<void> {
  if (!editing.value?.id) {
    toast.error('请先保存草稿，再使用智能配图');
    return;
  }
  suggesting.value = true;
  try {
    const res = await contentApi.suggestAssets({
      contentId: editing.value.id,
      mediaType: editForm.mediaType,
      limit: 6,
    });
    assetSuggestions.value = res.items || [];
    if (!assetSuggestions.value.length) toast.error('素材库暂无可推荐素材');
  } catch (e: any) {
    toast.error(e?.message || '推荐失败');
  } finally {
    suggesting.value = false;
  }
}

function toggleEditAsset(id: number): void {
  const list = [...(editForm.assetIds || [])];
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1);
  else list.push(id);
  editForm.assetIds = list;
}

function openCreateBlank(): void {
  editing.value = null;
  editForm.title = '未命名草稿';
  editForm.body = '';
  editForm.mediaType = 'text';
  editForm.assetIds = [];
  reviseResult.value = null;
  reviseInstruction.value = '';
  assetSuggestions.value = [];
  editOpen.value = true;
}

function openEdit(row: any): void {
  editing.value = { ...row };
  editForm.title = row.title;
  editForm.body = row.body;
  editForm.mediaType = row.mediaType || 'text';
  editForm.assetIds = row.assetIds || [];
  // 每篇内容独立：切换编辑对象时清掉上一篇的改稿结果与配图推荐
  reviseResult.value = null;
  reviseInstruction.value = '';
  assetSuggestions.value = [];
  editOpen.value = true;
}

async function doSave(): Promise<void> {
  const hasMedia = editForm.mediaType !== 'text' && (editForm.assetIds || []).length > 0;
  if (!editForm.body?.trim() && !hasMedia) {
    toast.error('正文与素材至少填写一项');
    return;
  }
  saving.value = true;
  try {
    if (editing.value?.id) {
      const updated = await contentApi.update(editing.value.id, {
        title: editForm.title,
        body: editForm.body,
        mediaType: editForm.mediaType,
        assetIds: editForm.assetIds,
      });
      editing.value = { ...editing.value, ...updated };
      toast.success(`已保存，修改率 ${updated.editRatio}%`);
    } else {
      const created = await contentApi.create({
        title: editForm.title,
        body: editForm.body,
        mediaType: editForm.mediaType,
        assetIds: editForm.assetIds,
      });
      editing.value = created;
      toast.success('草稿已创建');
    }
    editOpen.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onSubmitReview(row: any): Promise<void> {
  try {
    await contentApi.review(row.id, { action: 'submit' });
    toast.success(`#${row.id} 已提交审核，等待审核队列处理`);
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '提交失败');
  }
}

/** 单条删除（软删，列表默认不可见） */
async function onRemove(row: any): Promise<void> {
  if (!(await confirm(`确认删除内容「${row.title || `#${row.id}`}」？删除后将从列表移除（软删除，可数据库级恢复）。`, '删除内容'))) return;
  try {
    await contentApi.remove(row.id);
    toast.success('已删除');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}

/** 批量删除内容 */
async function batchDelete(): Promise<void> {
  await runBatch({
    title: '批量删除内容',
    message: `确认删除选中的 ${selectedIds.value.length} 条内容？删除后将从列表移除（软删除）。`,
    action: (ids) => contentApi.batchRemove(ids),
  });
}

/** 回收站：恢复（deleted → draft） */
async function onRestore(row: any): Promise<void> {
  if (!(await confirm(`确认将内容「${row.title || `#${row.id}`}」恢复到内容列表（草稿状态）？`, '恢复内容'))) return;
  try {
    await contentApi.restore(row.id);
    toast.success('已恢复');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '恢复失败');
  }
}

/** 回收站：彻底删除（不可撤销） */
async function onPurge(row: any): Promise<void> {
  if (!(await confirm(`确认彻底删除内容「${row.title || `#${row.id}`}」？该操作不可撤销！`, '彻底删除'))) return;
  try {
    await contentApi.purge(row.id);
    toast.success('已彻底删除');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}

/** 批量恢复 */
async function batchRestore(): Promise<void> {
  await runBatch({
    title: '批量恢复',
    message: `确认将选中的 ${selectedIds.value.length} 条内容从回收站恢复为草稿？`,
    action: (ids) => contentApi.batchRestore(ids),
  });
}

/** 批量彻底删除（不可撤销） */
async function batchPurge(): Promise<void> {
  await runBatch({
    title: '批量彻底删除',
    message: `确认彻底删除选中的 ${selectedIds.value.length} 条内容？该操作不可撤销！`,
    action: (ids) => contentApi.batchPurge(ids),
  });
}

/* ---------- 发布（内容 → 排期闭环） ---------- */
const publishOpen = ref(false);
const publishContent = ref<{
  id: number;
  title: string;
  body?: string;
  mediaType?: string;
  assetIds?: number[];
  platformVariants?: Record<string, any>;
} | null>(null);

/** 一键把内容转成生产协作工单：带上来源 ID 与标题，到协作台预填表单 */
function createOpsTask(row: any): void {
  router.push({
    path: '/ops',
    query: { contentId: String(row.id), title: String(row.title || `内容 #${row.id}`) },
  });
}

function openPublish(row: any): void {
  publishContent.value = {
    id: row.id,
    title: row.title,
    body: row.body,
    mediaType: row.mediaType,
    assetIds: row.assetIds,
    // 带上平台版本，发布抽屉才能按账号平台自动选用（没生成过则维持原样分发）
    platformVariants: row.platformVariants,
  };
  publishOpen.value = true;
}

function onPublished(): void {
  tableRef.value?.reload();
}

/* ---------- 版本历史 ---------- */
const versionsOpen = ref(false);
const versionsContent = ref<any>(null);
const versionList = ref<any[]>([]);
const selectedVersion = ref<any>(null);
const loadingVersions = ref(false);
const restoring = ref(false);
const deleting = ref(false);

function fmt(ts?: string): string {
  return ts ? new Date(ts).toLocaleString() : '';
}

/** 逐行 diff（LCS）：用于对比历史版本与当前内容 */
function diffLines(a: string, b: string): { type: string; text: string }[] {
  const A = (a || '').split('\n');
  const B = (b || '').split('\n');
  const n = A.length;
  const m = B.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: { type: string; text: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      out.push({ type: 'equal', text: `${A[i]}\n` });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'del', text: `${A[i]}\n` });
      i += 1;
    } else {
      out.push({ type: 'add', text: `${B[j]}\n` });
      j += 1;
    }
  }
  while (i < n) {
    out.push({ type: 'del', text: `${A[i]}\n` });
    i += 1;
  }
  while (j < m) {
    out.push({ type: 'add', text: `${B[j]}\n` });
    j += 1;
  }
  return out;
}

const diffParts = computed(() => {
  if (!selectedVersion.value || !versionsContent.value) return [];
  return diffLines(selectedVersion.value.body, versionsContent.value.body);
});

async function loadVersions(): Promise<void> {
  if (!versionsContent.value?.id) return;
  loadingVersions.value = true;
  try {
    const res = await contentApi.listVersions(versionsContent.value.id, { page: 1, pageSize: 50 });
    versionList.value = res.list || [];
    selectedVersion.value = versionList.value[0] || null;
  } catch (e: any) {
    toast.error(e?.message || '加载版本失败');
  } finally {
    loadingVersions.value = false;
  }
}

async function onAiCover(row: any): Promise<void> {
  try {
    const res: any = await contentApi.aiCover(row.id, {});
    toast.success(`已生成封面并挂载到内容${res?.assetId ? `（素材 #${res.assetId}）` : ''}`);
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || 'AI 配图失败');
  }
}

function openVersions(row: any): void {
  versionsContent.value = { ...row };
  versionsOpen.value = true;
  versionList.value = [];
  selectedVersion.value = null;
  void loadVersions();
}

function selectVersion(v: any): void {
  selectedVersion.value = v;
}

async function onRestoreVersion(): Promise<void> {
  if (!versionsContent.value?.id || !selectedVersion.value?.id) return;
  if (versionsContent.value.reviewStatus === 'approved') {
    toast.error('已通过审核的内容不可回退版本');
    return;
  }
  if (!(await confirm('恢复后将把当前内容覆盖为该历史版本（会生成一条「版本回退」快照），确定？', '恢复版本'))) return;
  restoring.value = true;
  try {
    await contentApi.restoreVersion(versionsContent.value.id, selectedVersion.value.id);
    toast.success('已恢复到该版本');
    versionsOpen.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '恢复失败');
  } finally {
    restoring.value = false;
  }
}

async function onDeleteVersion(v: any): Promise<void> {
  if (!(await confirm('确认删除该版本快照？此操作不可撤销。', '删除版本'))) return;
  deleting.value = true;
  try {
    await contentApi.deleteVersion(versionsContent.value.id, v.id);
    toast.success('已删除版本');
    await loadVersions();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  } finally {
    deleting.value = false;
  }
}
</script>

<style scoped>
.studio {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.studio__head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.studio__tip {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.filters > * {
  width: 160px;
}
.ops {
  display: flex;
  gap: 2px;
}
.ratio {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ratio > :first-child {
  flex: 1;
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.vars {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.vars__row {
  display: grid;
  grid-template-columns: 120px 1fr;
  gap: 8px;
  align-items: center;
}
.vars__key {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.vars__empty {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.edit {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.edit__field label {
  display: block;
  margin-bottom: 6px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.edit__raw {
  margin: 0;
  padding: 12px;
  max-height: 200px;
  overflow: auto;
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-xs);
  line-height: 1.7;
  white-space: pre-wrap;
}
.edit__meta {
  display: flex;
  align-items: center;
  gap: 10px;
}
.edit__hint {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}

/* ---------- 主题成稿 / 智能配图 / 对话式改稿 ---------- */
.draft {
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.draft__section {
  margin-top: 6px;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.draft__titles {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.draft__title {
  padding: 8px 10px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
  cursor: pointer;
  transition: all 0.15s;
}
.draft__title:hover {
  border-color: var(--ds-brand);
}
.draft__title.is-active {
  border-color: var(--ds-brand);
  background: var(--ds-brand-soft);
}
.draft__body {
  margin: 0;
  padding: 12px;
  max-height: 260px;
  overflow: auto;
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-xs);
  line-height: 1.75;
  white-space: pre-wrap;
}
.draft__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.draft__assets {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 8px;
}
.draft__asset {
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  overflow: hidden;
  cursor: pointer;
  transition: all 0.15s;
}
.draft__asset:hover {
  border-color: var(--ds-brand);
}
.draft__asset.is-active {
  border-color: var(--ds-brand);
  box-shadow: 0 0 0 1px var(--ds-brand) inset;
}
.draft__asset img {
  display: block;
  width: 100%;
  height: 86px;
  object-fit: cover;
}
.draft__asset-file {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 86px;
  padding: 0 8px;
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-xs);
  color: var(--ds-text-2);
  text-align: center;
}
.draft__asset-reason {
  display: block;
  padding: 4px 6px;
  font-size: 11px;
  line-height: 1.4;
  color: var(--ds-text-3);
}
.edit__ai {
  padding: 12px;
  border: 1px dashed var(--ds-border-strong);
  border-radius: var(--ds-radius);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.edit__ai-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.edit__ai-title {
  font-size: var(--ds-font-sm);
  font-weight: 600;
  color: var(--ds-text-2);
}
.edit__ai-actions {
  display: flex;
  gap: 4px;
}
.edit__ai-input {
  display: flex;
  gap: 8px;
  align-items: center;
}
.edit__ai-input > :first-child {
  flex: 1;
}
.edit__suggest {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}
.revise {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--ds-border);
}
.revise__note {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-2);
}
.revise__actions {
  display: flex;
  gap: 8px;
}

/* ---------- 版本历史 ---------- */
.versions {
  display: flex;
  gap: 14px;
  height: 100%;
}
.versions__list {
  width: 280px;
  flex: 0 0 280px;
  overflow: auto;
  border-right: 1px solid var(--ds-border);
  padding-right: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.versions__item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  cursor: pointer;
  transition: all 0.15s;
}
.versions__item:hover {
  border-color: var(--ds-brand);
}
.versions__item.is-active {
  border-color: var(--ds-brand);
  background: var(--ds-brand-soft);
}
.versions__meta {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.versions__by {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.versions__time {
  font-size: 11px;
  color: var(--ds-text-3);
}
.versions__empty,
.versions__hint {
  padding: 12px;
  font-size: var(--ds-font-sm);
}
.versions__detail {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow: hidden;
}
.versions__detail-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.versions__detail-actions {
  margin-left: auto;
}
.versions__diff {
  flex: 1;
  overflow: auto;
  margin: 0;
  padding: 12px;
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-xs);
  line-height: 1.7;
  white-space: pre-wrap;
}
.versions__diff .d-del {
  display: block;
  background: rgba(255, 77, 79, 0.12);
  color: #c0392b;
}
.versions__diff .d-add {
  display: block;
  background: rgba(82, 196, 26, 0.12);
  color: #2e7d32;
}
.versions__diff .d-equal {
  display: block;
}
</style>
