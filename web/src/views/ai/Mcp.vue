<template>
  <div class="mcp">
    <BaseTable
      ref="tableRef"
      :columns="columns"
      :fetch="fetchData"
      add-btn
      add-text="注册服务"
      searchable
      :action-width="230"
      @add="openCreate"
    >
      <template #col-transport="{ row }">
        <DsTag :color="row.transport === 'stdio' ? 'brand' : 'warning'" size="sm">
          {{ row.transport === 'stdio' ? 'stdio 子进程' : 'HTTP 端点' }}
        </DsTag>
      </template>
      <template #col-target="{ row }">
        <span class="mono">{{ row.transport === 'stdio' ? `${row.command || ''} ${(row.args || []).join(' ')}`.trim() : row.url }}</span>
      </template>
      <template #col-status="{ row }">
        <DsTag :color="statusColor(row.status)" size="sm">{{ statusLabel(row.status) }}</DsTag>
      </template>
      <template #col-enabled="{ row }">
        <DsTag :color="row.enabled ? 'success' : 'neutral'" size="sm">{{ row.enabled ? '启用' : '停用' }}</DsTag>
      </template>
      <template #action="{ row }">
        <div class="ops">
          <DsButton v-if="!row.connected" variant="text" size="sm" @click="onConnect(row)">连接</DsButton>
          <DsButton v-else variant="text" size="sm" @click="onDisconnect(row)">断开</DsButton>
          <DsButton variant="text" size="sm" @click="openTools(row)">工具</DsButton>
          <DsButton variant="text" size="sm" @click="openEdit(row)">编辑</DsButton>
          <DsButton variant="text" size="sm" @click="onRemove(row)">删除</DsButton>
        </div>
      </template>
    </BaseTable>

    <DsAlert
      type="info"
      class="mcp__hint"
      description="MCP 服务登记后不会自动拉起进程，需显式点击「连接」；连接成功后自动同步工具清单，标记为 high 风险的工具在业务编排中必须人工确认后才允许执行。"
    />

    <!-- ============ 注册 / 编辑 ============ -->
    <BaseDrawer v-model:visible="drawer" :title="editing ? '编辑 MCP 服务' : '注册 MCP 服务'" size="620px">
      <BaseForm ref="formRef" v-model="form" :fields="fields" label-position="top">
        <template #field-argsText>
          <DsInput v-model="form.argsText" type="textarea" :rows="3" placeholder='["-y", "@example/media-mcp"]' />
        </template>
        <template #field-envText>
          <DsInput v-model="form.envText" type="textarea" :rows="3" placeholder='{ "API_TOKEN": "xxx" }' />
        </template>
      </BaseForm>
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="drawer = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>

    <!-- ============ 工具清单 ============ -->
    <BaseDrawer v-model:visible="toolDrawer" :title="`工具清单 · ${current?.name || ''}`" size="620px">
      <div class="tools">
        <div v-for="t in tools" :key="t.id" class="tools__item">
          <div class="tools__head">
            <b class="mono">{{ t.name }}</b>
            <DsTag :color="riskColor(t.riskLevel)" size="sm">{{ riskLabel(t.riskLevel) }}</DsTag>
            <span class="tools__spacer" />
            <DsButton variant="text" size="sm" @click="openCall(t)">调用</DsButton>
          </div>
          <p class="tools__desc">{{ t.description || '（无描述）' }}</p>
          <pre class="tools__schema">{{ JSON.stringify(t.inputSchema || {}, null, 2) }}</pre>
        </div>
        <EmptyState v-if="!tools.length" text="尚未同步到工具，请先连接服务" size="sm">
          <DsButton variant="default" size="sm" @click="onConnect(current)">立即连接</DsButton>
        </EmptyState>
      </div>
    </BaseDrawer>

    <!-- ============ 调用工具 ============ -->
    <BaseDrawer v-model:visible="callDrawer" :title="`调用 · ${calling?.name || ''}`" size="620px">
      <div class="call">
        <div class="call__field">
          <label>入参（JSON）</label>
          <DsInput v-model="callArgs" type="textarea" :rows="8" />
        </div>
        <div class="call__ops">
          <DsButton variant="primary" size="md" :loading="callLoading" @click="doCall">执行</DsButton>
        </div>
        <div v-if="callResult" class="call__field">
          <label>返回</label>
          <pre class="call__text">{{ callResult }}</pre>
        </div>
      </div>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { confirm, useToast, type TableColumn } from '@ds';
import { mcpApi } from '@/api/mcp';

/** MCP 服务注册、连接与工具调用。 */

const toast = useToast();
const tableRef = ref<any>(null);
const formRef = ref<any>(null);

const drawer = ref(false);
const saving = ref(false);
const editing = ref<any>(null);
const current = ref<any>(null);

const tools = ref<any[]>([]);
const toolDrawer = ref(false);

const callDrawer = ref(false);
const calling = ref<any>(null);
const callArgs = ref('{}');
const callLoading = ref(false);
const callResult = ref('');

const columns: TableColumn[] = [
  { prop: 'name', label: '服务名称', minWidth: 150 },
  { prop: 'transport', label: '传输', width: 120, align: 'center' },
  { prop: 'target', label: '命令 / 地址', minWidth: 260 },
  { prop: 'status', label: '连接状态', width: 110, align: 'center' },
  { prop: 'toolsCount', label: '工具数', width: 90, align: 'center' },
  { prop: 'enabled', label: '状态', width: 90, align: 'center' },
  { prop: 'remark', label: '备注', minWidth: 140 },
];

const form = reactive<Record<string, any>>({
  name: '',
  transport: 'stdio',
  command: 'npx',
  argsText: '[]',
  url: '',
  envText: '{}',
  enabled: true,
  remark: '',
});

const fields = computed(() => {
  const isStdio = form.transport === 'stdio';
  return [
    { prop: 'name', label: '服务名称', type: 'input', required: true, span: 12 },
    {
      prop: 'transport',
      label: '传输方式',
      type: 'select',
      required: true,
      span: 12,
      options: [
        { label: 'stdio（本地子进程）', value: 'stdio' },
        { label: 'http（远端端点）', value: 'http' },
      ],
    },
    ...(isStdio
      ? [
          { prop: 'command', label: '命令', type: 'input', required: true, span: 12, placeholder: 'npx / node / python' },
          { prop: 'argsText', label: '命令参数（JSON 数组）', span: 12 },
        ]
      : [{ prop: 'url', label: '端点地址', type: 'input', required: true, span: 24, placeholder: 'https://…/mcp' }]),
    {
      prop: 'envText',
      label: isStdio ? '环境变量（JSON，加密存储）' : '请求头（JSON，加密存储）',
      span: 24,
    },
    { prop: 'enabled', label: '是否启用', type: 'switch', span: 12 },
    { prop: 'remark', label: '备注', type: 'textarea', span: 24 },
  ];
});

function statusLabel(v: string): string {
  return { connected: '已连接', disconnected: '未连接', error: '异常' }[v] || v;
}
function statusColor(v: string): string {
  return { connected: 'success', disconnected: 'neutral', error: 'danger' }[v] || 'neutral';
}
function riskLabel(v: string): string {
  return { high: '高风险', medium: '中风险', low: '低风险' }[v] || v;
}
function riskColor(v: string): string {
  return { high: 'danger', medium: 'warning', low: 'success' }[v] || 'neutral';
}

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const rows: any[] = await mcpApi.listServers();
  const kw = (q?.keyword || '').trim();
  const list = kw ? rows.filter((r) => `${r.name}${r.remark || ''}${r.url || ''}`.includes(kw)) : rows;
  return { list, total: list.length };
}

/** JSON 文本 → 对象，失败时提示并不中断（env 允许为空） */
function parseJson(text: string, label: string, fallback: any): any {
  if (!text || !text.trim()) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    toast.error(`${label} 不是合法 JSON`);
    return null;
  }
}

function openCreate(): void {
  editing.value = null;
  Object.assign(form, {
    name: '',
    transport: 'stdio',
    command: 'npx',
    argsText: '[]',
    url: '',
    envText: '{}',
    enabled: true,
    remark: '',
  });
  drawer.value = true;
}

function openEdit(row: any): void {
  editing.value = row;
  Object.assign(form, {
    name: row.name,
    transport: row.transport,
    command: row.command || '',
    argsText: JSON.stringify(row.args || []),
    url: row.url || '',
    // 后端只回传 hasEnv，编辑时留空表示不修改
    envText: '',
    enabled: row.enabled,
    remark: row.remark || '',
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
  const args = parseJson(form.argsText, '命令参数', []);
  if (args === null) return;
  const env = parseJson(form.envText, '环境变量', undefined);
  if (form.envText && form.envText.trim() && env === null) return;

  saving.value = true;
  try {
    const payload: Record<string, any> = {
      name: form.name,
      transport: form.transport,
      enabled: form.enabled,
      remark: form.remark,
    };
    if (form.transport === 'stdio') {
      payload.command = form.command;
      payload.args = args;
    } else {
      payload.url = form.url;
    }
    if (env && Object.keys(env).length) payload.env = env;

    if (editing.value) await mcpApi.updateServer(editing.value.id, payload);
    else await mcpApi.createServer(payload);
    toast.success('保存成功');
    drawer.value = false;
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onConnect(row: any): Promise<void> {
  try {
    const res = await mcpApi.connect(row.id);
    if (res?.ok) toast.success(`已连接，同步 ${res.tools?.length ?? 0} 个工具`);
    else toast.error(`连接失败：${res?.message}`);
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '连接失败');
  }
}

async function onDisconnect(row: any): Promise<void> {
  try {
    await mcpApi.disconnect(row.id);
    toast.success('已断开');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '断开失败');
  }
}

async function onRemove(row: any): Promise<void> {
  if (!(await confirm(`确认删除 MCP 服务「${row.name || `#${row.id}`}」？删除后将无法再调用其工具。`, '删除 MCP 服务'))) return;
  try {
    await mcpApi.removeServer(row.id);
    toast.success('已删除');
    tableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}

async function openTools(row: any): Promise<void> {
  current.value = row;
  toolDrawer.value = true;
  try {
    tools.value = await mcpApi.listTools(row.id);
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  }
}

/** 打开调用抽屉，按 inputSchema 的必填字段预填参数骨架 */
function openCall(tool: any): void {
  calling.value = tool;
  callResult.value = '';
  const schema = tool.inputSchema || {};
  const skeleton: Record<string, any> = {};
  for (const [k, v] of Object.entries((schema.properties || {}) as Record<string, any>)) {
    skeleton[k] = (v as any)?.enum?.[0] ?? (v as any)?.default ?? ((v as any)?.type === 'number' ? 0 : '');
  }
  callArgs.value = JSON.stringify(skeleton, null, 2);
  callDrawer.value = true;
}

async function doCall(): Promise<void> {
  const args = parseJson(callArgs.value, '入参', {});
  if (args === null) return;
  callLoading.value = true;
  try {
    const res = await mcpApi.callTool({
      serverId: current.value.id,
      toolName: calling.value.name,
      args,
    });
    callResult.value = (res?.content || []).map((c: any) => c?.text ?? JSON.stringify(c)).join('\n');
    toast.success('调用完成');
  } catch (e: any) {
    toast.error(e?.message || '调用失败');
  } finally {
    callLoading.value = false;
  }
}
</script>

<style scoped>
.mcp {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.mcp__hint {
  margin-top: 4px;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--ds-font-xs);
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

/* 工具清单 */
.tools {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.tools__item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
}
.tools__head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tools__spacer {
  flex: 1;
}
.tools__desc {
  margin: 0;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.tools__schema {
  margin: 0;
  padding: 10px;
  max-height: 180px;
  overflow: auto;
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}

/* 调用 */
.call {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.call__field label {
  display: block;
  margin-bottom: 6px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.call__text {
  margin: 0;
  padding: 12px;
  max-height: 320px;
  overflow: auto;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-sm);
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
