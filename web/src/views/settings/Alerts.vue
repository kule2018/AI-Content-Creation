<template>
  <div class="alerts">
    <DsAlert
      type="info"
      description="关键失败告警（发布失败 / 账号过期 / 互动风险 / 合规熔断）会即时推送到通知中心；关闭某分类后该分类不再主动打扰你（系统级公告不受影响）。"
    />

    <Panel title="关键失败告警订阅">
      <template #extra>
        <DsButton variant="primary" size="sm" :loading="saving" @click="save">保存</DsButton>
      </template>

      <div class="alerts__list">
        <div v-for="c in CATEGORIES" :key="c.key" class="alerts__row">
          <div class="alerts__meta">
            <div class="alerts__name">{{ c.label }}</div>
            <div class="alerts__desc">{{ c.desc }}</div>
          </div>
          <DsSwitch v-model="state[c.key]" />
        </div>
      </div>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useToast, DsAlert, DsButton, DsSwitch } from '@ds';
import Panel from '@/components/Panel.vue';
import { notificationsApi } from '@/api/notifications';

/** 关键失败告警订阅：按分类开关定向通知。 */
const toast = useToast();
const saving = ref(false);

/** 关键失败相关分类（与后端 NotificationPreference.category 对齐） */
const CATEGORIES = [
  { key: 'publish', label: '发布失败', desc: '发布任务执行失败、平台限流熔断等发布链路异常。' },
  { key: 'account', label: '账号过期', desc: '平台登录态即将过期、凭证失效需轮换。' },
  { key: 'engagement', label: '互动风险', desc: '评论命中高风险词、私信风控熔断等。' },
  { key: 'compliance', label: '合规熔断', desc: '内容触发合规熔断、平台规则更新。' },
];

const state = reactive<Record<string, boolean>>({
  publish: true,
  account: true,
  engagement: true,
  compliance: true,
});

async function load(): Promise<void> {
  try {
    const prefs: any = await notificationsApi.getPreferences();
    for (const c of CATEGORIES) state[c.key] = prefs[c.key] !== false;
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  }
}

async function save(): Promise<void> {
  saving.value = true;
  try {
    const items = CATEGORIES.map((c) => ({ category: c.key, enabled: state[c.key] }));
    await notificationsApi.setPreferences(items);
    toast.success('已保存告警订阅');
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.alerts {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.alerts__list {
  display: flex;
  flex-direction: column;
}
.alerts__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 4px;
  border-bottom: 1px solid var(--ds-border-soft);
}
.alerts__row:last-child {
  border-bottom: none;
}
.alerts__name {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-1);
  font-weight: 600;
}
.alerts__desc {
  margin-top: 4px;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
  line-height: 1.6;
}
</style>
