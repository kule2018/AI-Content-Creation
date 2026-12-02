<template>
  <BaseDrawer v-model:visible="inner" title="新建发布任务" size="620px">
    <DsAlert
      v-if="supported.length"
      type="info"
      class="tf__alert"
      :description="`当前已接入发布器：${supported.map(platformLabel).join('、')}。其他平台的任务会提示未接入，接入方式：实现 PlatformPublisher 并在注册表注册。`"
    />
    <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top">
      <template #field-body>
        <DsInput v-model="form.body" type="textarea" :rows="5" placeholder="正文内容" />
      </template>
    </BaseForm>
    <p class="tf__hint">
      发布时间会在 ±{{ form.jitterMinutes }} 分钟窗口内随机微调，降低整点批量发布的机械特征。
    </p>
    <template #footer>
      <div class="tf__foot">
        <DsButton variant="default" size="md" @click="inner = false">取消</DsButton>
        <DsButton variant="primary" size="md" :loading="saving" @click="onSave">提交排期</DsButton>
      </div>
    </template>
  </BaseDrawer>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useToast } from '@ds';
import { publishApi } from '@/api/publish';
import { accountsApi } from '@/api/accounts';
import { platformLabel } from '@/constants/platform';

/** 新建发布任务抽屉：选账号 → 填内容 → 选时间（含随机化窗口）。 */

const props = defineProps<{ visible: boolean; presetAt?: string }>();
const emit = defineEmits<{ (e: 'update:visible', v: boolean): void; (e: 'saved'): void }>();

const toast = useToast();
const formRef = ref<any>(null);
const saving = ref(false);
const accountOptions = ref<{ label: string; value: number }[]>([]);
const supported = ref<string[]>([]);

const inner = computed({
  get: () => props.visible,
  set: (v: boolean) => emit('update:visible', v),
});

const form = reactive<Record<string, any>>({
  accountId: undefined,
  title: '',
  body: '',
  scheduledAt: '',
  jitterMinutes: 5,
  maxRetry: 5,
});

const fields = computed(() => [
  { prop: 'accountId', label: '发布账号', type: 'select', required: true, span: 12, options: accountOptions.value },
  { prop: 'maxRetry', label: '最大重试次数', type: 'number', span: 12 },
  { prop: 'title', label: '标题', type: 'input', required: true, span: 24 },
  { prop: 'body', label: '正文', span: 24 },
  { prop: 'scheduledAt', label: '计划发布时间', type: 'datetime', span: 12 },
  { prop: 'jitterMinutes', label: '随机化窗口（分钟）', type: 'number', span: 12 },
]);

watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    form.title = '';
    form.body = '';
    form.jitterMinutes = 5;
    form.maxRetry = 5;
    form.scheduledAt = props.presetAt || defaultAt();
    if (!form.accountId && accountOptions.value.length) form.accountId = accountOptions.value[0].value;
  },
);

/** 默认时间：当前时间向后取整到下一个半点 */
function defaultAt(): string {
  const d = new Date(Date.now() + 30 * 60_000);
  d.setMinutes(d.getMinutes() < 30 ? 30 : 0, 0, 0);
  if (d.getMinutes() === 0) d.setHours(d.getHours() + 1);
  return toLocalInput(d);
}

function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

onMounted(async () => {
  try {
    const stats = await publishApi.stats();
    supported.value = stats.platforms || [];
    const res = await accountsApi.list({ page: 1, pageSize: 200 });
    const list = (res.list || []).filter((a: any) => a.status === 'active');
    accountOptions.value = list.map((a: any) => ({
      label: `${platformLabel(a.platform)} · ${a.accountName}`,
      value: a.id,
    }));
    if (!form.accountId && accountOptions.value.length) form.accountId = accountOptions.value[0].value;
  } catch (e: any) {
    toast.error(e?.message || '选项加载失败');
  }
  form.scheduledAt = props.presetAt || defaultAt();
});

async function onSave(): Promise<void> {
  try {
    await formRef.value.validate();
  } catch {
    toast.error('请填写必填项');
    return;
  }
  if (!form.body?.trim()) {
    toast.error('正文不能为空');
    return;
  }
  saving.value = true;
  try {
    const payload: Record<string, any> = {
      accountId: form.accountId,
      title: form.title,
      body: form.body,
      jitterMinutes: form.jitterMinutes,
      maxRetry: form.maxRetry,
    };
    if (form.scheduledAt) payload.scheduledAt = new Date(form.scheduledAt.replace(' ', 'T')).toISOString();
    await publishApi.create(payload);
    toast.success('已提交排期，任务进入队列');
    inner.value = false;
    emit('saved');
  } catch (e: any) {
    toast.error(e?.message || '提交失败');
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.tf__alert {
  margin-bottom: 12px;
}
.tf__hint {
  margin: 12px 0 0;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
  line-height: 1.8;
}
.tf__foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
