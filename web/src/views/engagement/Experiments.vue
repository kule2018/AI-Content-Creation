<template>
  <div class="exp">
    <div class="exp__bar">
      <DsSelect
        v-model="expId"
        :options="expOptions"
        placeholder="选择 A/B 实验"
        style="width: 320px"
        @change="loadAcq"
      />
      <DsButton variant="primary" size="sm" :loading="loading" @click="loadAcq">查看获客对比</DsButton>
      <DsButton variant="default" size="sm" @click="openCreate">新建实验</DsButton>
    </div>

    <div v-if="aiInsight" class="insight">
      <span class="insight__badge">AI</span>
      <div>
        <div class="insight__title">获客结论与下一步建议</div>
        <p class="insight__text">{{ aiInsight }}</p>
      </div>
    </div>

    <div v-if="variants.length" class="exp__table">
      <table>
        <thead>
          <tr>
            <th>变体</th>
            <th>曝光</th>
            <th>线索</th>
            <th>转化</th>
            <th>线索率</th>
            <th>转化率</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="v in variants" :key="v.variantKey" :class="{ best: v.variantKey === bestKey }">
            <td>
              {{ v.variantKey }}
              <span v-if="v.variantKey === bestKey" class="best-tag">最优</span>
            </td>
            <td>{{ v.exposures }}</td>
            <td>{{ v.leadCount }}</td>
            <td>{{ v.conversions }}</td>
            <td>{{ v.leadRate }}%</td>
            <td>{{ v.cvr }}%</td>
          </tr>
        </tbody>
      </table>
    </div>
    <EmptyState v-else-if="!loading" text="选择实验以查看各变体的获客对比与 AI 结论" />

    <BaseDrawer v-model:visible="createOpen" title="新建 A/B 实验" size="560px">
      <BaseForm ref="createFormRef" v-model="createForm" :fields="createFields" label-position="top">
        <template #field-variants>
          <div class="variants">
            <div v-for="(v, i) in createForm.variants" :key="i" class="variants__row">
              <DsInput v-model="v.key" placeholder="变体标识 A" style="width: 90px" />
              <DsInput v-model="v.name" placeholder="变体名称" />
              <DsInputNumber v-model="v.weight" :min="0" :max="100" placeholder="流量%" style="width: 110px" />
              <DsButton variant="text" size="sm" @click="removeVariant(i)">删除</DsButton>
            </div>
            <DsButton variant="default" size="sm" @click="addVariant">+ 添加变体</DsButton>
          </div>
        </template>
      </BaseForm>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="createOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onCreate">创建</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useToast } from '@ds';
import { experimentsApi } from '@/api/experiments';
import { PLATFORM_OPTIONS } from '@/constants/platform';
import EmptyState from '@/components/EmptyState.vue';

const toast = useToast();
const expId = ref<number | null>(null);
const expOptions = ref<any[]>([]);
const loading = ref(false);
const variants = ref<any[]>([]);
const aiInsight = ref<string | null>(null);

/* 新建实验 */
const createOpen = ref(false);
const saving = ref(false);
const createFormRef = ref<any>(null);
const createForm = reactive<Record<string, any>>({
  name: '',
  goal: 'lead',
  hypothesis: '',
  platforms: [],
  status: 'running',
  variants: [{ key: 'A', name: '变体A', weight: 50 }, { key: 'B', name: '变体B', weight: 50 }],
});
const createFields = [
  { prop: 'name', label: '实验名称', span: 24 },
  { prop: 'goal', label: '目标', type: 'select', options: [{ label: '获客', value: 'lead' }, { label: '转化', value: 'conversion' }], span: 12 },
  { prop: 'status', label: '状态', type: 'select', options: [{ label: '进行中', value: 'running' }, { label: '草稿', value: 'draft' }], span: 12 },
  { prop: 'hypothesis', label: '假设', type: 'textarea', span: 24 },
  { prop: 'platforms', label: '投放平台', type: 'select', multiple: true, options: PLATFORM_OPTIONS, span: 24 },
  { prop: 'variants', label: '变体（流量占比之和=100）', span: 24 },
];

function addVariant(): void {
  createForm.variants.push({ key: String.fromCharCode(65 + createForm.variants.length), name: `变体${createForm.variants.length + 1}`, weight: 0 });
}
function removeVariant(i: number): void {
  createForm.variants.splice(i, 1);
}
function openCreate(): void {
  createOpen.value = true;
}

async function onCreate(): Promise<void> {
  if (!createForm.name.trim()) {
    toast.error('请填写实验名称');
    return;
  }
  const total = createForm.variants.reduce((s: number, v: any) => s + (Number(v.weight) || 0), 0);
  if (total !== 100) {
    toast.error(`变体流量占比之和须为 100（当前 ${total}）`);
    return;
  }
  saving.value = true;
  try {
    await experimentsApi.create({
      name: createForm.name,
      goal: createForm.goal,
      status: createForm.status,
      hypothesis: createForm.hypothesis,
      platforms: createForm.platforms,
      variants: createForm.variants.map((v: any) => ({ key: v.key, name: v.name, weight: Number(v.weight) })),
    });
    toast.success('实验已创建');
    createOpen.value = false;
    await loadExp();
  } catch (e: any) {
    toast.error(e?.message || '创建失败');
  } finally {
    saving.value = false;
  }
}

const bestKey = computed(() => {
  const best = [...variants.value].sort((a, b) => (b.leadRate || 0) - (a.leadRate || 0))[0];
  return best?.variantKey;
});

async function loadExp(): Promise<void> {
  try {
    const res: any = await experimentsApi.list({ pageSize: 100 });
    expOptions.value = (res.list || []).map((e: any) => ({
      label: `${e.name}（${e.status === 'running' ? '进行中' : '已结束'}）`,
      value: e.id,
    }));
  } catch (e: any) {
    toast.error(e?.message || '实验加载失败');
  }
}

async function loadAcq(): Promise<void> {
  if (!expId.value) return;
  loading.value = true;
  try {
    const res: any = await experimentsApi.acquisition(expId.value);
    variants.value = res.variants || [];
    aiInsight.value = res.aiInsight || null;
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  } finally {
    loading.value = false;
  }
}

onMounted(loadExp);
</script>

<style scoped>
.exp {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.exp__bar {
  display: flex;
  align-items: center;
  gap: 12px;
}
.insight {
  display: flex;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid #c7d0ff;
  border-radius: 14px;
  background: linear-gradient(180deg, rgba(77, 107, 254, 0.08), rgba(77, 107, 254, 0));
}
.insight__badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: #4d6bfe;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
}
.insight__title {
  font-weight: 600;
  margin-bottom: 4px;
}
.insight__text {
  margin: 0;
  color: #4b5563;
  font-size: 13px;
  line-height: 1.7;
}
.exp__table table {
  width: 100%;
  border-collapse: collapse;
  background: var(--ds-bg, #fff);
  border: 1px solid var(--ds-border, #eaecef);
  border-radius: 12px;
  overflow: hidden;
}
.exp__table th,
.exp__table td {
  padding: 10px 14px;
  text-align: center;
  border-bottom: 1px solid var(--ds-border, #eaecef);
  font-size: 13px;
}
.exp__table th {
  background: #f6f7fb;
  color: #4b5563;
}
.exp__table tr.best {
  background: rgba(23, 166, 115, 0.08);
}
.best-tag {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 6px;
  background: #17a673;
  color: #fff;
  font-size: 11px;
}
</style>
