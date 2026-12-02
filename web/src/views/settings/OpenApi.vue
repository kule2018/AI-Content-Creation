<template>
  <div class="openapi">
    <div class="hint">
      <h3>开放 API</h3>
      <p>
        业务系统（落地页 / CRM / 表单）通过 API Key 调用开放端点写入与查询线索；平台在获客事件发生时以
        HMAC-SHA256 签名回调 Webhook。团队归属取自密钥本身，不信任请求体。
      </p>
      <div class="endpoints">
        <span v-for="e in OPEN_ENDPOINTS" :key="e.path + e.method" class="endpoint">
          <b :class="e.method === 'POST' ? 'm-post' : 'm-get'">{{ e.method }}</b>
          <code>{{ e.path }}</code>
          <em>{{ e.scope }}</em>
        </span>
      </div>
    </div>

    <div class="card">
      <div class="card__head">
        <div>
          <h4>API 密钥</h4>
          <span>密钥仅在创建时明文展示一次，请妥善保存</span>
        </div>
        <DsButton variant="primary" size="sm" @click="openKey">新建密钥</DsButton>
      </div>
      <table>
        <thead>
          <tr><th>名称</th><th>前缀</th><th>权限范围</th><th>状态</th><th>创建时间</th><th>操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="k in keys" :key="k.id">
            <td>{{ k.name }}</td>
            <td class="mono">{{ k.prefix }}</td>
            <td>
              <DsTag v-for="s in k.scopes" :key="s" size="sm" color="brand">{{ s }}</DsTag>
            </td>
            <td>
              <DsTag :color="k.status === 'active' ? 'success' : 'neutral'" size="sm">
                {{ k.status === 'active' ? '启用' : '已吊销' }}
              </DsTag>
            </td>
            <td class="mono">{{ fmt(k.createdAt) }}</td>
            <td>
              <DsButton v-if="k.status === 'active'" variant="text" size="sm" @click="revokeKey(k)">吊销</DsButton>
              <span v-else>—</span>
            </td>
          </tr>
          <tr v-if="!keys.length"><td colspan="6" class="empty">暂无密钥</td></tr>
        </tbody>
      </table>
    </div>

    <div class="card">
      <div class="card__head">
        <div>
          <h4>Webhook</h4>
          <span>订阅获客事件，平台带签名异步投递，失败不影响主流程</span>
        </div>
        <DsButton variant="primary" size="sm" @click="openHook">新建 Webhook</DsButton>
      </div>
      <table>
        <thead>
          <tr><th>回调地址</th><th>订阅事件</th><th>状态</th><th>最近投递</th><th>操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="w in hooks" :key="w.id">
            <td class="mono">{{ w.url }}</td>
            <td>
              <DsTag v-for="e in w.events" :key="e" size="sm" color="brand">{{ e }}</DsTag>
            </td>
            <td>
              <DsTag :color="w.status === 'active' ? 'success' : 'neutral'" size="sm">
                {{ w.status === 'active' ? '启用' : '停用' }}
              </DsTag>
            </td>
            <td class="mono">{{ w.lastStatus ?? '—' }}</td>
            <td class="ops">
              <DsButton variant="text" size="sm" @click="testHook(w)">测试</DsButton>
              <DsButton variant="text" size="sm" @click="removeHook(w)">删除</DsButton>
            </td>
          </tr>
          <tr v-if="!hooks.length"><td colspan="5" class="empty">暂无 Webhook</td></tr>
        </tbody>
      </table>
    </div>

    <BaseDrawer v-model:visible="keyDrawer" title="新建 API 密钥" size="520px">
      <div class="field">
        <label>名称</label>
        <DsInput v-model="keyForm.name" placeholder="如：官网落地页 / CRM 同步" />
      </div>
      <div class="field">
        <label>权限范围</label>
        <label v-for="s in SCOPE_OPTIONS" :key="s.value" class="check">
          <input v-model="keyForm.scopes" type="checkbox" :value="s.value" />
          <span>{{ s.label }}</span>
        </label>
      </div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="keyDrawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="createKey">创建</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <BaseDrawer v-model:visible="keyResult" title="密钥已创建" size="520px">
      <p class="warn">请立即复制保存，关闭后无法再次查看明文。</p>
      <div class="secret">{{ createdKey }}</div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="primary" size="md" @click="copyKey">复制并关闭</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <BaseDrawer v-model:visible="hookDrawer" title="新建 Webhook" size="520px">
      <div class="field">
        <label>回调地址</label>
        <DsInput v-model="hookForm.url" placeholder="https://your-domain.com/hooks/leads" />
      </div>
      <div class="field">
        <label>订阅事件</label>
        <label v-for="e in EVENT_OPTIONS" :key="e.value" class="check">
          <input v-model="hookForm.events" type="checkbox" :value="e.value" />
          <span>{{ e.label }}</span>
        </label>
      </div>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="hookDrawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="createHook">创建</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { confirm, useToast } from '@ds';
import { openApiManage, OPEN_ENDPOINTS } from '@/api/openapi';

const toast = useToast();
const keys = ref<any[]>([]);
const hooks = ref<any[]>([]);
const saving = ref(false);

const SCOPE_OPTIONS = [
  { label: '内容读取 content:read', value: 'content:read' },
  { label: '内容写入 content:write', value: 'content:write' },
  { label: '线索读取 lead:read', value: 'lead:read' },
  { label: '线索写入 lead:write', value: 'lead:write' },
];
const EVENT_OPTIONS = [
  { label: '内容创建 content.created', value: 'content.created' },
  { label: '线索创建 lead.created', value: 'lead.created' },
  { label: '线索转化 lead.converted', value: 'lead.converted' },
];

const keyDrawer = ref(false);
const keyResult = ref(false);
const createdKey = ref('');
const keyForm = reactive<{ name: string; scopes: string[] }>({ name: '', scopes: ['content:read', 'lead:read'] });

const hookDrawer = ref(false);
const hookForm = reactive<{ url: string; events: string[] }>({ url: '', events: ['lead.created'] });

function fmt(d: any): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleString();
  } catch {
    return String(d);
  }
}

async function load(): Promise<void> {
  try {
    const [k, w] = await Promise.all([openApiManage.listKeys({}), openApiManage.listWebhooks({})]);
    keys.value = Array.isArray(k) ? k : k.list || [];
    hooks.value = Array.isArray(w) ? w : w.list || [];
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  }
}

onMounted(load);

function openKey(): void {
  keyForm.name = '';
  keyForm.scopes = ['content:read', 'lead:read'];
  keyDrawer.value = true;
}

async function createKey(): Promise<void> {
  saving.value = true;
  try {
    const res: any = await openApiManage.createKey({
      name: keyForm.name || 'default',
      scopes: keyForm.scopes,
    });
    createdKey.value = res.apiKey || res.key || '';
    keyDrawer.value = false;
    keyResult.value = true;
    void load();
  } catch (e: any) {
    toast.error(e?.message || '创建失败');
  } finally {
    saving.value = false;
  }
}

async function copyKey(): Promise<void> {
  try {
    await navigator.clipboard.writeText(createdKey.value);
    toast.success('密钥已复制');
  } catch {
    toast.info(createdKey.value);
  }
  keyResult.value = false;
}

async function revokeKey(k: any): Promise<void> {
  try {
    await openApiManage.revokeKey(k.id);
    toast.success(`密钥「${k.name}」已吊销`);
    void load();
  } catch (e: any) {
    toast.error(e?.message || '操作失败');
  }
}

function openHook(): void {
  hookForm.url = '';
  hookForm.events = ['lead.created'];
  hookDrawer.value = true;
}

async function createHook(): Promise<void> {
  if (!hookForm.url) {
    toast.error('请填写回调地址');
    return;
  }
  saving.value = true;
  try {
    await openApiManage.createWebhook({ url: hookForm.url, events: hookForm.events });
    toast.success('Webhook 已创建');
    hookDrawer.value = false;
    void load();
  } catch (e: any) {
    toast.error(e?.message || '创建失败');
  } finally {
    saving.value = false;
  }
}

async function testHook(w: any): Promise<void> {
  try {
    await openApiManage.testWebhook(w.id);
    toast.success('测试事件已投递');
    void load();
  } catch (e: any) {
    toast.error(e?.message || '投递失败');
  }
}

async function removeHook(w: any): Promise<void> {
  if (!(await confirm(`确认删除 Webhook「${w.url}」？删除后该地址将不再接收事件回调。`, '删除 Webhook'))) return;
  try {
    await openApiManage.removeWebhook(w.id);
    toast.success('Webhook 已删除');
    void load();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}
</script>

<style scoped>
.openapi {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.hint {
  padding: 16px 18px;
  border: 1px solid #c7d0ff;
  border-radius: 14px;
  background: linear-gradient(180deg, rgba(77, 107, 254, 0.08), rgba(77, 107, 254, 0));
}
.hint h3 {
  margin: 0 0 6px;
}
.hint p {
  margin: 0 0 10px;
  color: #4b5563;
  font-size: 13px;
  line-height: 1.7;
}
.endpoints {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
}
.endpoint {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}
.endpoint b {
  padding: 1px 6px;
  border-radius: 6px;
  color: #fff;
  font-weight: 600;
}
.m-post {
  background: #17a673;
}
.m-get {
  background: #4d6bfe;
}
.endpoint code {
  color: #2b2f38;
}
.endpoint em {
  color: #9aa0aa;
  font-style: normal;
}
.card {
  background: var(--ds-bg, #fff);
  border: 1px solid var(--ds-border, #eaecef);
  border-radius: 14px;
  padding: 16px;
}
.card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.card__head h4 {
  margin: 0 0 4px;
}
.card__head span {
  color: #6b7280;
  font-size: 12px;
}
.card table {
  width: 100%;
  border-collapse: collapse;
}
.card th,
.card td {
  padding: 10px 12px;
  text-align: left;
  border-bottom: 1px solid var(--ds-border, #eaecef);
  font-size: 13px;
  vertical-align: middle;
}
.card th {
  background: #f6f7fb;
  color: #4b5563;
  font-weight: 600;
}
.card td .ds-tag {
  margin-right: 4px;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}
.empty {
  text-align: center;
  color: #9aa0aa;
  padding: 20px 0;
}
.ops {
  display: flex;
  gap: 2px;
}
.field {
  margin-bottom: 16px;
}
.field > label {
  display: block;
  margin-bottom: 6px;
  font-weight: 600;
  font-size: 13px;
}
.field .check {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  font-weight: 400;
  cursor: pointer;
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.warn {
  color: #e8933a;
  font-size: 13px;
  margin: 0 0 10px;
}
.secret {
  padding: 14px;
  border-radius: 10px;
  background: #f6f7fb;
  border: 1px dashed #c7d0ff;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  word-break: break-all;
}
</style>
