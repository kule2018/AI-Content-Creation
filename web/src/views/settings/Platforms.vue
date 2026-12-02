<template>
  <div class="pf">
    <DsAlert
      type="info"
      description="平台发布器采用注册表模式：内置平台由代码接入；也可在此手动新增自定义平台（通用 HTTP 发布器），填写发布接口后即可把账号指向新平台，无需改代码。"
    />

    <div class="pf__bar">
      <DsButton variant="primary" size="md" @click="openCreate">新增平台</DsButton>
      <span class="pf__tip">内置 {{ builtinCount }} 个 · 自定义 {{ customCount }} 个</span>
    </div>

    <div class="pf__grid">
      <Panel v-for="p in platforms" :key="p.platform" :title="p.label">
        <template #extra>
          <div class="pf__extra">
            <DsTag :color="statusColor(p.status)" size="sm">{{ statusLabel(p.status) }}</DsTag>
            <DsTag v-if="!p.custom" color="neutral" size="sm">内置</DsTag>
            <DsButton v-if="!p.custom" variant="text" size="sm" @click="openApp(p)">配置应用</DsButton>
            <template v-else>
              <DsButton variant="text" size="sm" @click="openApp(p)">配置应用</DsButton>
              <DsButton variant="text" size="sm" @click="openEdit(p)">编辑</DsButton>
              <DsButton variant="text" size="sm" @click="onDelete(p)">删除</DsButton>
            </template>
          </div>
        </template>
        <div class="caps">
          <span v-for="c in capList(p)" :key="c.label" class="cap">
            <i :class="c.on ? 'on' : 'off'" /> {{ c.label }}
          </span>
        </div>
        <p class="pf__note">{{ p.note }}</p>
        <p v-if="p.custom && !p.enabled" class="pf__off">已停用，不会注册到发布器注册表</p>
      </Panel>
    </div>

    <DsModal v-model="modalOpen" :title="editing ? `编辑平台 · ${form.label}` : '新增平台'" :width="640">
      <div class="form">
        <div class="form__row">
          <label>平台标识（code）</label>
          <DsInput v-model="form.code" :disabled="!!editing" placeholder="如 tiktok / youtube / zhihu" />
        </div>
        <div class="form__row">
          <label>平台名称</label>
          <DsInput v-model="form.label" placeholder="如 TikTok" />
        </div>
        <div class="form__grid">
          <div class="form__row">
            <label>接入状态</label>
            <DsSelect v-model="form.status" :options="STATUS_OPTIONS" />
          </div>
          <div class="form__row">
            <label>鉴权方式</label>
            <DsSelect v-model="form.authType" :options="AUTH_OPTIONS" />
          </div>
        </div>
        <div class="form__row">
          <label>发布接口地址（留空则该平台发布转人工）</label>
          <DsInput v-model="form.apiBase" placeholder="https://open.example.com/publish" />
        </div>
        <div class="form__switches">
          <label class="sw"><DsSwitch v-model="form.apiPublish" /><span>API 发布</span></label>
          <label class="sw"><DsSwitch v-model="form.rpaFallback" /><span>RPA 回退</span></label>
          <label class="sw"><DsSwitch v-model="form.commentIngest" /><span>评论采集</span></label>
          <label class="sw"><DsSwitch v-model="form.dmInbox" /><span>私信收件</span></label>
          <label class="sw"><DsSwitch v-model="form.rateLimitSupported" /><span>限流可控</span></label>
          <label class="sw"><DsSwitch v-model="form.enabled" /><span>启用</span></label>
        </div>
        <div class="form__row">
          <label>备注</label>
          <DsInput v-model="form.note" type="textarea" :rows="2" placeholder="接入说明 / 风控提示" />
        </div>
      </div>
      <template #footer>
        <DsButton variant="default" size="md" @click="modalOpen = false">取消</DsButton>
        <DsButton variant="primary" size="md" :loading="saving" @click="onSave">保存</DsButton>
      </template>
    </DsModal>

    <!-- 内置平台：开放平台应用配置（OAuth / 发布 / 数据回填共用） -->
    <DsModal v-model="appOpen" :title="`开放平台应用 · ${appPlatformLabel}`" :width="700">
      <div class="form">
        <DsAlert
          type="info"
          description="填写后即可在账号页发起 OAuth 授权、真实发布与数据回填；appSecret 服务端加密存储，接口不回显。回调地址需与开放平台登记的保持一致。"
        />
        <div class="form__grid">
          <div class="form__row">
            <label>App ID</label>
            <DsInput v-model="appForm.appId" placeholder="开放平台应用 App ID" />
          </div>
          <div class="form__row">
            <label>App Secret</label>
            <DsInput v-model="appForm.appSecret" type="password" placeholder="留空表示不修改" />
          </div>
        </div>
        <div class="form__row">
          <label>回调地址</label>
          <DsInput v-model="appForm.redirectUri" placeholder="https://your-domain.com/api/accounts/oauth/callback" />
        </div>
        <div class="form__row">
          <label>授权范围 scope</label>
          <DsInput v-model="appForm.scope" placeholder="以平台文档为准，如 user_info,video.create" />
        </div>
        <div class="form__grid">
          <div class="form__row" v-if="!appIsCustom">
            <label>发布接口地址</label>
            <DsInput v-model="appForm.publishUrl" placeholder="https://open.example.com/publish" />
          </div>
          <div class="form__row">
            <label>素材上传接口（图片/视频发布必填）</label>
            <DsInput v-model="appForm.uploadUrl" placeholder="https://open.example.com/media/upload" />
          </div>
          <div class="form__row">
            <label>数据接口地址</label>
            <DsInput v-model="appForm.statsUrl" placeholder="https://open.example.com/stats" />
          </div>
          <div class="form__row">
            <label>授权地址</label>
            <DsInput v-model="appForm.authorizeUrl" />
          </div>
          <div class="form__row">
            <label>令牌地址</label>
            <DsInput v-model="appForm.tokenUrl" />
          </div>
          <div class="form__row">
            <label>刷新令牌地址（留空则复用令牌地址）</label>
            <DsInput v-model="appForm.refreshUrl" placeholder="部分平台的续期端点与令牌端点不同" />
          </div>
        </div>
        <div class="form__row">
          <label>账号信息接口（用于登录态校验）</label>
          <DsInput v-model="appForm.userInfoUrl" />
        </div>
        <template v-if="appIsCustom">
          <DsAlert
            type="info"
            description="自定义平台如需自动采集评论 / 收件，填写下方自建数据中台接口地址。系统按账号维度拉取并去重入库（评论按平台评论 ID、私信按平台用户 ID）。"
          />
          <div class="form__row">
            <label>评论拉取接口（返回 { items: [...] } 或数组）</label>
            <DsInput v-model="appForm.commentFeedUrl" placeholder="https://your-data-mesh.example.com/comments?platform=xxx" />
          </div>
          <div class="form__row">
            <label>私信拉取接口（返回会话数组）</label>
            <DsInput v-model="appForm.dmFeedUrl" placeholder="https://your-data-mesh.example.com/dms?platform=xxx" />
          </div>
        </template>
      </div>
      <template #footer>
        <div class="pf__footL">
          <DsButton
            v-if="appIsCustom && appForm.commentFeedUrl"
            variant="default"
            size="md"
            :loading="pullingComments"
            @click="onPull('comments')"
          >拉取评论</DsButton>
          <DsButton
            v-if="appIsCustom && appForm.dmFeedUrl"
            variant="default"
            size="md"
            :loading="pullingDms"
            @click="onPull('dms')"
          >收件私信</DsButton>
        </div>
        <DsButton variant="default" size="md" @click="appOpen = false">取消</DsButton>
        <DsButton variant="primary" size="md" :loading="appSaving" @click="onSaveApp">保存应用配置</DsButton>
      </template>
    </DsModal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { confirm, useToast } from '@ds';
import { platformsApi } from '@/api/platforms';

/** 平台配置（发布器注册表视图 + 自定义平台管理）。 */
const toast = useToast();
const platforms = ref<any[]>([]);
const apps = ref<any[]>([]);
const modalOpen = ref(false);
const saving = ref(false);
const editing = ref<any>(null);

/* ---------- 开放平台应用配置 ---------- */
const appOpen = ref(false);
const appSaving = ref(false);
const pullingComments = ref(false);
const pullingDms = ref(false);
const appPlatform = ref('');
const appForm = reactive<any>({
  appId: '',
  appSecret: '',
  redirectUri: '',
  scope: '',
  publishUrl: '',
  uploadUrl: '',
  statsUrl: '',
  authorizeUrl: '',
  tokenUrl: '',
  refreshUrl: '',
  userInfoUrl: '',
  commentFeedUrl: '',
  dmFeedUrl: '',
});
const appPlatformLabel = computed(
  () => platforms.value.find((p) => p.platform === appPlatform.value)?.label || appPlatform.value,
);
const appIsCustom = computed(
  () => !!platforms.value.find((p) => p.platform === appPlatform.value)?.custom,
);

function openApp(p: any): void {
  appPlatform.value = p.platform;
  // 内置平台凭据在 apps 视图里；自定义平台字段直接挂在能力对象上
  const src = p.custom ? p : apps.value.find((a) => a.platform === p.platform) || {};
  Object.assign(appForm, {
    appId: src.appId || '',
    appSecret: '',
    redirectUri: src.redirectUri || '',
    scope: src.scope || '',
    publishUrl: src.publishUrl || '',
    uploadUrl: src.uploadUrl || '',
    statsUrl: src.statsUrl || '',
    authorizeUrl: src.authorizeUrl || '',
    tokenUrl: src.tokenUrl || '',
    refreshUrl: src.refreshUrl || '',
    userInfoUrl: src.userInfoUrl || '',
    commentFeedUrl: src.commentFeedUrl || '',
    dmFeedUrl: src.dmFeedUrl || '',
  });
  appOpen.value = true;
}

async function onSaveApp(): Promise<void> {
  // appId 在接口里是脱敏的（含 ****），未改动时不回传，避免把掩码写进配置
  const payload: any = { ...appForm };
  if (!payload.appId || String(payload.appId).includes('****')) delete payload.appId;
  // 自定义平台的「发布接口地址」在主表单（apiBase）管理，这里不回写 publishUrl
  if (appIsCustom.value) delete payload.publishUrl;
  if (!appIsCustom.value && !payload.appId && !payload.appSecret) {
    toast.error('请填写 App ID 或 App Secret');
    return;
  }
  appSaving.value = true;
  try {
    if (appIsCustom.value) await platformsApi.update(appPlatform.value, payload);
    else await platformsApi.saveApp(appPlatform.value, payload);
    toast.success('应用配置已保存');
    appOpen.value = false;
    await load();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    appSaving.value = false;
  }
}

/** 立即拉取：不传 accountId 时后端取该平台第一个账号 */
async function onPull(kind: 'comments' | 'dms'): Promise<void> {
  if (kind === 'comments') pullingComments.value = true;
  else pullingDms.value = true;
  try {
    const res: any =
      kind === 'comments'
        ? await platformsApi.pullComments(appPlatform.value, {})
        : await platformsApi.pullDMs(appPlatform.value, {});
    toast.success(
      `已拉取：获取 ${res.fetched} 条，新增 ${res.created} 条，跳过重复 ${res.skipped} 条（账号 #${res.accountId}）`,
    );
  } catch (e: any) {
    toast.error(e?.message || '拉取失败');
  } finally {
    if (kind === 'comments') pullingComments.value = false;
    else pullingDms.value = false;
  }
}

const STATUS_OPTIONS = [
  { label: '可发布', value: 'connected' },
  { label: '待配置', value: 'stub' },
  { label: '规划中', value: 'planned' },
];
const AUTH_OPTIONS = [
  { label: 'Cookie 会话', value: 'cookie' },
  { label: 'API 凭证', value: 'api' },
  { label: 'OAuth 授权', value: 'oauth' },
];

const defaultForm = () => ({
  code: '',
  label: '',
  status: 'stub',
  authType: 'cookie',
  apiBase: '',
  apiPublish: true,
  rpaFallback: true,
  commentIngest: false,
  dmInbox: false,
  rateLimitSupported: true,
  enabled: true,
  note: '',
});
const form = reactive<any>(defaultForm());

const builtinCount = computed(() => platforms.value.filter((p) => !p.custom).length);
const customCount = computed(() => platforms.value.filter((p) => p.custom).length);

function capList(p: any) {
  return [
    { label: 'API 发布', on: p.apiPublish },
    { label: 'RPA 回退', on: p.rpaFallback },
    { label: '评论采集', on: p.commentIngest },
    { label: '私信收件', on: p.dmInbox },
    { label: '限流可控', on: p.rateLimitSupported },
  ];
}
function statusColor(s: string) {
  return s === 'connected' ? 'success' : s === 'stub' ? 'warning' : 'neutral';
}
function statusLabel(s: string) {
  return s === 'connected' ? '可发布' : s === 'stub' ? '待配置' : '规划中';
}

async function load(): Promise<void> {
  try {
    const [data, appList]: any[] = await Promise.all([platformsApi.list(), platformsApi.listApps()]);
    platforms.value = data.capabilities || [];
    apps.value = appList || [];
  } catch (e: any) {
    toast.error(e?.message || '加载失败');
  }
}
onMounted(load);

function openCreate(): void {
  editing.value = null;
  Object.assign(form, defaultForm());
  modalOpen.value = true;
}
function openEdit(p: any): void {
  editing.value = p;
  Object.assign(form, {
    code: p.platform,
    label: p.label,
    status: p.status,
    authType: p.authType || 'cookie',
    apiBase: p.apiBase || '',
    apiPublish: !!p.apiPublish,
    rpaFallback: !!p.rpaFallback,
    commentIngest: !!p.commentIngest,
    dmInbox: !!p.dmInbox,
    rateLimitSupported: !!p.rateLimitSupported,
    enabled: p.enabled !== false,
    note: p.note || '',
  });
  modalOpen.value = true;
}

async function onSave(): Promise<void> {
  if (!String(form.code).trim() || !String(form.label).trim()) {
    toast.error('请填写平台标识与名称');
    return;
  }
  saving.value = true;
  try {
    if (editing.value) await platformsApi.update(editing.value.platform, { ...form });
    else await platformsApi.create({ ...form });
    toast.success('已保存');
    modalOpen.value = false;
    await load();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function onDelete(p: any): Promise<void> {
  if (!(await confirm(`确认删除自定义平台「${p.label}」？删除后该平台将无法再发布。`, '删除平台'))) return;
  try {
    await platformsApi.remove(p.platform);
    toast.success('已删除');
    await load();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}
</script>

<style scoped>
.pf {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.pf__bar {
  display: flex;
  align-items: center;
  gap: 12px;
}
.pf__tip {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.pf__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
}
.pf__extra {
  display: flex;
  align-items: center;
  gap: 4px;
}
.caps {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
}
.cap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.cap i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}
.cap i.on {
  background: #17a673;
}
.cap i.off {
  background: #c5ccd6;
}
.pf__note {
  margin: 10px 0 0;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
  line-height: 1.7;
}
.pf__off {
  margin: 6px 0 0;
  font-size: var(--ds-font-xs);
  color: var(--ds-color-danger, #e5484d);
}
.form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.form__row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.form__row label {
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.form__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.form__switches {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 18px;
  padding: 4px 0;
}
.sw {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
}
.pf__footL {
  margin-right: auto;
  display: flex;
  gap: 8px;
}
</style>
