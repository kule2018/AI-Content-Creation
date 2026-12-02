<template>
  <div class="pf" :class="{ 'is-loading': loading && !form }">
    <div class="pf__card">
      <template v-if="loading && !form">
        <div class="pf__spinner">加载中…</div>
      </template>

      <template v-else-if="error">
        <div class="pf__state pf__state--error">
          <b>{{ error }}</b>
          <p class="pf__hint">该表单可能已被停用或链接有误，请联系投放方。</p>
        </div>
      </template>

      <template v-else-if="submitted">
        <div class="pf__state pf__state--ok">
          <div class="pf__check">✓</div>
          <b>提交成功</b>
          <p class="pf__hint">我们已收到您的信息，顾问会尽快与您联系。</p>
          <DsButton variant="default" size="md" @click="resetForm">再填一份</DsButton>
        </div>
      </template>

      <template v-else>
        <h1 class="pf__title">{{ form.title }}</h1>
        <p v-if="form.description" class="pf__desc">{{ form.description }}</p>

        <form class="pf__form" @submit.prevent="onSubmit">
          <div v-for="f in fields" :key="f.name" class="pf__field">
            <label :for="`f-${f.name}`">
              {{ f.label }}<i v-if="f.required" class="pf__req">*</i>
            </label>
            <input
              :id="`f-${f.name}`"
              v-model.trim="model[f.name]"
              class="pf__input"
              :type="inputType(f.type)"
              :placeholder="f.label"
              :required="f.required"
            />
          </div>

          <DsButton variant="primary" size="lg" type="submit" block :loading="submitting">
            提交
          </DsButton>
          <p class="pf__legal">提交即表示同意我们就相关服务与您联系。</p>
        </form>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useToast } from '@ds';
import { engagementApi } from '@/api/engagement';

/** 公开获客表单落地页：免登录，按 formKey 拉取配置并提交留资。 */
const route = useRoute();
const toast = useToast();

const formKey = String(route.params.formKey || '');
const form = ref<any>(null);
const loading = ref(true);
const error = ref('');
const submitting = ref(false);
const submitted = ref(false);

const fields = computed<any[]>(() => form.value?.fields || []);
const model = reactive<Record<string, any>>({});

function inputType(t: string): string {
  if (t === 'tel') return 'tel';
  if (t === 'email') return 'email';
  return 'text';
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    const data = await engagementApi.getPublicForm(formKey);
    form.value = data;
    (data.fields || []).forEach((f: any) => {
      if (!(f.name in model)) model[f.name] = '';
    });
  } catch (e: any) {
    error.value = e?.message || '表单加载失败';
  } finally {
    loading.value = false;
  }
}

async function onSubmit(): Promise<void> {
  // 必填校验
  for (const f of fields.value) {
    if (f.required && !model[f.name]) {
      toast.error(`请填写${f.label}`);
      return;
    }
  }
  submitting.value = true;
  try {
    await engagementApi.submitForm(formKey, {
      contactName: model.contactName || model.name || '',
      phone: model.phone || '',
      ...model,
    });
    submitted.value = true;
  } catch (e: any) {
    toast.error(e?.message || '提交失败');
  } finally {
    submitting.value = false;
  }
}

function resetForm(): void {
  submitted.value = false;
  Object.keys(model).forEach((k) => (model[k] = ''));
}

onMounted(load);
</script>

<style scoped>
.pf {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: linear-gradient(160deg, #1b2440 0%, #0e1430 100%);
  font-family: var(--ds-font-family, system-ui, sans-serif);
}
.pf__card {
  width: 100%;
  max-width: 420px;
  background: #fff;
  border-radius: 16px;
  padding: 28px 24px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25);
  min-height: 200px;
}
.pf__title {
  margin: 0 0 6px;
  font-size: 22px;
  color: #111;
}
.pf__desc {
  margin: 0 0 18px;
  font-size: 14px;
  color: #666;
  line-height: 1.5;
}
.pf__form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.pf__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pf__field label {
  font-size: 13px;
  color: #333;
}
.pf__req {
  color: #e5484d;
  margin-left: 2px;
  font-style: normal;
}
.pf__input {
  height: 40px;
  border: 1px solid #d9dee8;
  border-radius: 8px;
  padding: 0 12px;
  font-size: 14px;
  outline: none;
}
.pf__input:focus {
  border-color: #4d6bfe;
}
.pf__legal {
  margin: 10px 0 0;
  font-size: 12px;
  color: #999;
  text-align: center;
}
.pf__spinner {
  color: #888;
  text-align: center;
  padding-top: 60px;
}
.pf__state {
  text-align: center;
  padding: 32px 8px;
}
.pf__state--ok .pf__check {
  width: 48px;
  height: 48px;
  margin: 0 auto 12px;
  border-radius: 50%;
  background: #17a673;
  color: #fff;
  font-size: 26px;
  line-height: 48px;
}
.pf__state b {
  font-size: 18px;
}
.pf__hint {
  margin: 8px 0 16px;
  font-size: 13px;
  color: #888;
}
</style>
