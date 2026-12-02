<template>
  <div class="login">
    <div class="login__card">
      <div class="login__brand">
        <span class="login__mark">AI</span>
        <div>
          <b>矩阵运营中台</b>
          <small>AI 内容 · 矩阵分发 · 智能获客</small>
        </div>
      </div>

      <div class="login__field">
        <label>邮箱</label>
        <DsInput v-model="email" placeholder="admin@example.com" />
      </div>
      <div class="login__field">
        <label>密码</label>
        <DsInput v-model="password" type="password" placeholder="至少 6 位" @keydown.enter="onSubmit" />
      </div>

      <div v-if="isDemo" class="login__field">
        <label>演示角色（决定可见菜单范围）</label>
        <DsSelect v-model="role" :options="roleOptions" />
        <DsTag color="warning" variant="soft" size="sm">当前为演示模式，任意密码即可进入</DsTag>
      </div>

      <DsButton variant="primary" size="md" block :loading="loading" @click="onSubmit">登录</DsButton>

      <p class="login__hint">
        真实模式：后端 <code>AUTH_ENABLED=true</code> 时校验账号密码，权限由 <code>/api/auth/profile</code> 下发。
      </p>
      <p v-if="isDev && !isDemo" class="login__hint">
        本地默认账号：<code>admin@example.com</code> / <code>admin123456</code>，对应
        <code>server/.env</code> 的 <code>DEFAULT_ADMIN_*</code>；邮箱必须填完整格式，否则后端返回 400。
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useToast } from '@ds';
import { useAuthStore } from '@/stores/auth';
import { USE_MOCK } from '@/api/config';
import { ROLE_LABELS, type Role } from '@/router/permissions';

const isDemo = USE_MOCK;
/** 仅开发构建展示本地默认账号，生产不暴露 */
const isDev = import.meta.env.DEV;
const toast = useToast();
const router = useRouter();
const route = useRoute();
const auth = useAuthStore();

const email = ref('admin@example.com');
const password = ref(isDemo ? 'admin123456' : '');
const role = ref<Role>(auth.role);
const loading = ref(false);

const roleOptions = (Object.keys(ROLE_LABELS) as Role[]).map((r) => ({ label: ROLE_LABELS[r], value: r }));

async function onSubmit(): Promise<void> {
  if (!email.value || !password.value) {
    toast.error('请输入邮箱与密码');
    return;
  }
  loading.value = true;
  try {
    if (isDemo && role.value !== auth.role) auth.setRole(role.value);
    await auth.login(email.value, password.value);
    await auth.loadTeams();
    toast.success(`欢迎回来，${auth.roleLabel}`);
    const redirect = (route.query.redirect as string) || '/dashboard';
    router.push(redirect);
  } catch (e: any) {
    toast.error(e?.message || '登录失败');
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.login {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background: var(--ds-bg-soft);
}
.login__card {
  width: 100%;
  max-width: 380px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 28px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius-lg);
  background: var(--ds-bg);
  box-shadow: var(--ds-shadow-md);
}
.login__brand {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 6px;
}
.login__brand b {
  display: block;
  font-size: 15px;
}
.login__brand small {
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.login__mark {
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: var(--ds-brand);
  color: #fff;
  font-weight: 700;
}
.login__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.login__field label {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.login__hint {
  margin: 4px 0 0;
  font-size: var(--ds-font-xs);
  line-height: 1.8;
  color: var(--ds-text-3);
}
.login__hint code {
  padding: 0 4px;
  border-radius: 4px;
  background: var(--ds-bg-soft);
}
</style>
