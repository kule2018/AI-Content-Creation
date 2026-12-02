<template>
  <div class="fbd">
    <Panel title="访问受限">
      <EmptyState text="当前角色没有该页面的访问权限" icon="Warning" size="lg">
        <div class="fbd__ops">
          <DsButton variant="default" size="md" @click="back">返回工作台</DsButton>
          <DsButton variant="primary" size="md" @click="toSettings">切换角色</DsButton>
        </div>
      </EmptyState>
      <p class="fbd__desc">
        菜单与路由守卫共用同一份权限表（src/router/permissions.ts），
        菜单隐藏的页面也无法通过 URL 直达。如需访问，请联系管理员在「系统设置 / 角色权限」中放开。
      </p>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';

const router = useRouter();
function back(): void {
  router.push('/dashboard');
}
function toSettings(): void {
  router.push('/settings/roles');
}
</script>

<style scoped>
.fbd__ops {
  display: flex;
  gap: 8px;
}
.fbd__desc {
  margin: 18px auto 0;
  max-width: 680px;
  color: var(--ds-text-2);
  font-size: var(--ds-font-sm);
  line-height: 1.9;
  text-align: center;
}
</style>
