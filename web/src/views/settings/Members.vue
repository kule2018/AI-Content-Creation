<template>
  <div class="members">
    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      add-btn
      add-text="新增成员"
      searchable
      exportable
      :action-width="120"
      @add="openCreate"
    >
      <template #col-roleCode="{ row }">
        <DsTag :color="roleColor(row.roleCode)" size="sm">{{ roleLabel(row.roleCode) }}</DsTag>
      </template>
      <template #col-status="{ row }">
        <DsTag :color="row.status === 'active' ? 'success' : 'neutral'" size="sm">
          {{ row.status === 'active' ? '启用' : '停用' }}
        </DsTag>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
        </div>
      </template>
    </BaseTable>

    <BaseDrawer v-model:visible="drawer" :title="editing ? '编辑成员' : '新增成员'" size="560px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top" />
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { authApi } from '@/api/auth';

/** 团队与成员：新增 / 编辑成员，角色决定菜单可见范围。 */

const toast = useToast();
const tableRef = ref<any>(null);
const formRef = ref<any>(null);
const drawer = ref(false);
const saving = ref(false);
const editing = ref<any>(null);

const roleOptions = ref<{ label: string; value: string }[]>([]);
const teamOptions = ref<{ label: string; value: number }[]>([]);

const columns: TableColumn[] = [
  { prop: 'name', label: '姓名', minWidth: 130 },
  { prop: 'email', label: '邮箱', minWidth: 200 },
  { prop: 'roleCode', label: '角色', width: 120, align: 'center' },
  { prop: 'teamName', label: '团队', minWidth: 130 },
  { prop: 'status', label: '状态', width: 90, align: 'center' },
  { prop: 'createdAt', label: '创建时间', minWidth: 170 },
];

const form = reactive<Record<string, any>>({
  name: '',
  email: '',
  password: '',
  roleCode: 'viewer',
  teamId: 1,
  status: 'active',
});

const fields = computed(() => [
  { prop: 'name', label: '姓名', type: 'input', required: true, span: 12 },
  { prop: 'email', label: '邮箱', type: 'input', required: true, span: 12 },
  {
    prop: 'password',
    label: editing.value ? '密码（留空表示不修改）' : '初始密码',
    type: 'input',
    required: !editing.value,
    span: 24,
  },
  { prop: 'roleCode', label: '角色', type: 'select', required: true, span: 12, options: roleOptions.value },
  { prop: 'teamId', label: '团队', type: 'select', span: 12, options: teamOptions.value },
  {
    prop: 'status',
    label: '状态',
    type: 'select',
    span: 12,
    options: [
      { label: '启用', value: 'active' },
      { label: '停用', value: 'disabled' },
    ],
  },
]);

function roleLabel(code: string): string {
  return roleOptions.value.find((r) => r.value === code)?.label || code;
}
function roleColor(code: string): string {
  return (
    { admin: 'danger', operator: 'brand', reviewer: 'warning', agent: 'success', viewer: 'neutral' }[code] || 'neutral'
  );
}

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const rows: any[] = await authApi.listUsers();
  const kw = (q?.keyword || '').trim();
  const list = kw ? rows.filter((r) => `${r.name}${r.email}${r.teamName || ''}`.includes(kw)) : rows;
  return { list, total: list.length };
}

onMounted(async () => {
  try {
    const roles: any[] = await authApi.listRoles();
    roleOptions.value = roles.map((r) => ({ label: r.name, value: r.code }));
    const teams: any[] = await authApi.listTeams();
    teamOptions.value = teams.map((t) => ({ label: t.name, value: t.id }));
    if (teams.length) form.teamId = teams[0].id;
  } catch (e: any) {
    toast.error(e?.message || '选项加载失败');
  }
});

function openCreate(): void {
  editing.value = null;
  Object.assign(form, {
    name: '',
    email: '',
    password: '',
    roleCode: 'viewer',
    teamId: teamOptions.value[0]?.value ?? 1,
    status: 'active',
  });
  drawer.value = true;
}

function openEdit(row: any): void {
  editing.value = row;
  Object.assign(form, {
    name: row.name,
    email: row.email,
    password: '',
    roleCode: row.roleCode,
    teamId: row.teamId,
    status: row.status,
  });
  drawer.value = true;
}

async function onSave(): Promise<void> {
  try {
    await formRef.value.validate();
  } catch {
    toast.error('请填写必填项');
    return;
  }
  saving.value = true;
  try {
    const payload: Record<string, any> = { ...form };
    if (editing.value && !payload.password) delete payload.password;
    if (editing.value) await authApi.updateUser(editing.value.id, payload);
    else await authApi.createUser(payload);
    toast.success('保存成功');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.members {
  display: flex;
  flex-direction: column;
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
</style>
