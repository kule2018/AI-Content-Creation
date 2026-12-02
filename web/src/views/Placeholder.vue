<template>
  <div class="ph">
    <Panel :title="title">
      <template #extra>
        <DsTag color="brand" variant="soft" size="sm">{{ group }}</DsTag>
      </template>

      <EmptyState :text="`${title} · 实施路线中`" icon="Sparkles" size="lg">
        <DsButton variant="default" size="md" @click="back">返回工作台</DsButton>
      </EmptyState>

      <p v-if="desc" class="ph__desc">{{ desc }}</p>

      <div v-if="links.length" class="ph__links">
        <span class="ph__links-label">相关入口：</span>
        <DsButton v-for="l in links" :key="l.path" variant="text" size="sm" @click="go(l.path)">
          {{ l.title }}
        </DsButton>
      </div>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

/** 规划中模块的统一占位页：标题 / 说明 / 相关入口全部取自路由 meta。 */
const route = useRoute();
const router = useRouter();

const title = computed(() => ((route.meta as any)?.title as string) || '模块');
const desc = computed(() => ((route.meta as any)?.desc as string) || '');

/** 面包屑父级（一级导航）标题 */
const group = computed(() => {
  const matched = route.matched.filter((m) => (m.meta as any)?.title);
  return matched.length > 1 ? ((matched[matched.length - 2].meta as any).title as string) : '运营主线';
});

/** 已落地能力的快捷入口，避免占位页成为死胡同 */
const links = computed(() => {
  const map: Record<string, { path: string; title: string }[]> = {
    'create-content': [{ path: '/ai/prompts', title: 'Prompt 模板' }],
    'create-video': [{ path: '/ai/models', title: 'AI 模型配置' }],
    'create-templates': [{ path: '/ai/prompts', title: 'Prompt 模板' }],
    'engagement-rules': [{ path: '/ai/prompts', title: '话术模板' }],
    'settings-platforms': [{ path: '/ai/mcp', title: 'MCP 服务' }],
  };
  return map[String(route.name)] || [];
});

function back(): void {
  router.push('/dashboard');
}
function go(path: string): void {
  router.push(path);
}
</script>

<style scoped>
.ph__desc {
  margin: 18px auto 0;
  max-width: 760px;
  color: var(--ds-text-2);
  font-size: var(--ds-font-sm);
  line-height: 1.9;
  text-align: center;
}
.ph__links {
  margin-top: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex-wrap: wrap;
}
.ph__links-label {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-3);
}
</style>
