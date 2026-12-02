<template>
  <div class="roles">
    <Panel title="角色与权限">
      <template #extra>
        <div class="roles__cur">
          <span class="roles__label">当前角色</span>
          <DsTag color="brand" size="sm">{{ auth.roleLabel }}</DsTag>
          <DsSelect v-if="isDemo" v-model="curRole" :options="roleOptions" class="roles__select" />
        </div>
      </template>

      <BaseTable ref="tableRef" :columns="columns" :fetch="fetchData" :action-width="0">
        <template #col-code="{ row }">
          <span class="mono">{{ row.code }}</span>
        </template>
        <template #col-permissions="{ row }">
          <div class="roles__tags">
            <DsTag v-for="p in row.permissions" :key="p" size="sm" :color="p === '*' ? 'danger' : 'neutral'">
              {{ p }}
            </DsTag>
          </div>
        </template>
      </BaseTable>

      <p class="roles__hint">
        权限码复用路由名：<code>*</code> 表示全部；<code>analytics</code> 放开该导航组下全部子页面；
        <code>analytics-funnel</code> 只放开单个页面。菜单过滤与路由守卫共用同一份判断，未授权页面跳转 403。
      </p>
    </Panel>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { authApi } from '@/api/auth';
import { useAuthStore } from '@/stores/auth';
import { USE_MOCK } from '@/api/config';
import { ROLE_LABELS, type Role } from '@/router/permissions';

/** 角色权限一览 + 演示模式下的角色切换。 */

const toast = useToast();
const auth = useAuthStore();
const isDemo = USE_MOCK;
const tableRef = ref<any>(null);

const roleOptions = (Object.keys(ROLE_LABELS) as Role[]).map((r) => ({ label: ROLE_LABELS[r], value: r }));
const curRole = ref<Role>(auth.role);

watch(curRole, (v) => {
  if (v !== auth.role) {
    auth.setRole(v);
    toast.success(`已切换为「${ROLE_LABELS[v]}」，侧边菜单已按新角色过滤`);
  }
});

const columns: TableColumn[] = [
  { prop: 'name', label: '角色', minWidth: 130 },
  { prop: 'code', label: '编码', width: 130 },
  { prop: 'permissions', label: '权限码', minWidth: 420 },
  { prop: 'remark', label: '说明', minWidth: 200 },
];

const fetchData = computed(() => async (): Promise<{ list: any[]; total: number }> => {
  const rows: any[] = await authApi.listRoles();
  return { list: rows, total: rows.length };
});
</script>

<style scoped>
.roles {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.roles__cur {
  display: flex;
  align-items: center;
  gap: 8px;
}
.roles__label {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-3);
}
.roles__select {
  width: 150px;
}
.roles__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px 0;
}
.roles__hint {
  margin: 14px 0 0;
  font-size: var(--ds-font-sm);
  line-height: 1.9;
  color: var(--ds-text-2);
}
.roles__hint code {
  padding: 0 4px;
  border-radius: 4px;
  background: var(--ds-bg-soft);
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ds-font-xs);
}
</style>
