<template>
  <div class="inbox">
    <DsAlert
      type="warning"
      description="统一收件箱聚合各平台私信。合规留资：不在私信中直接发送联系方式，只能使用平台官方留资卡 / 名片卡 / 获客助手。"
    />

    <div class="inbox__body">
      <Panel title="会话" class="inbox__left">
        <template #extra>
          <DsSelect v-model="filterStatus" :options="[{ label: '全部', value: '' }, { label: '进行中', value: 'open' }, { label: '待跟进', value: 'pending' }, { label: '已结束', value: 'closed' }]" />
        </template>
        <div class="sessions">
          <div
            v-for="s in sessions"
            :key="s.id"
            class="session"
            :class="{ 'is-active': current?.id === s.id }"
            @click="openSession(s)"
          >
            <div class="session__head">
              <b>{{ s.userNick || `用户 ${s.platformUserId || s.id}` }}</b>
              <DsTag :color="s.status === 'open' ? 'brand' : s.status === 'pending' ? 'warning' : 'neutral'" size="sm">
                {{ s.status === 'open' ? '进行中' : s.status === 'pending' ? '待跟进' : '已结束' }}
              </DsTag>
            </div>
            <div class="session__meta">
              <DsTag :color="platformColor(s.platform)" size="sm">{{ platformLabel(s.platform) }}</DsTag>
              <span v-if="s.unread">未读 {{ s.unread }}</span>
              <span v-if="s.assignedName">· {{ s.assignedName }}</span>
            </div>
          </div>
          <EmptyState v-if="!sessions.length" text="暂无私信会话" size="sm" />
        </div>
      </Panel>

      <Panel :title="current ? `会话 · ${current.userNick || current.id}` : '会话'" class="inbox__right">
        <template #extra>
          <DsButton v-if="current" variant="default" size="sm" @click="onConvert">转为线索</DsButton>
          <DsButton v-if="current" variant="default" size="sm" @click="onAssign">分配 / 转接</DsButton>
        </template>

        <div v-if="current" class="chat">
          <div class="chat__list">
            <div v-for="m in messages" :key="m.id" class="msg" :class="`is-${m.direction}`">
              <div class="msg__bubble">
                {{ m.content }}
                <div v-if="m.blocked" class="msg__blocked">⚠ {{ m.blockedReason }}</div>
                <div v-if="m.usedLeadCard" class="msg__card">已附带平台留资卡</div>
              </div>
            </div>
            <EmptyState v-if="!messages.length" text="暂无消息" size="sm" />
          </div>

          <div class="chat__composer">
            <DsInput v-model="draft" type="textarea" :rows="2" placeholder="输入回复内容…" />
            <div class="chat__ops">
              <DsCheckbox v-model="leadCard">附带平台官方留资卡</DsCheckbox>
              <DsButton variant="primary" size="md" :loading="sending" @click="onSend">发送</DsButton>
            </div>
          </div>
        </div>
        <EmptyState v-else text="请选择左侧会话" size="md" />
      </Panel>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useToast } from '@ds';
import { engagementApi } from '@/api/engagement';
import { platformColor, platformLabel } from '@/constants/platform';

/** 私信收件箱：会话列表 + 消息区 + 合规发送。 */

const toast = useToast();
const sessions = ref<any[]>([]);
const messages = ref<any[]>([]);
const current = ref<any>(null);
const filterStatus = ref('');
const draft = ref('');
const leadCard = ref(true);
const sending = ref(false);

async function loadSessions(): Promise<void> {
  try {
    const res = await engagementApi.listSessions({ page: 1, pageSize: 100, status: filterStatus.value || undefined });
    sessions.value = res.list || [];
    if (!current.value && sessions.value.length) await openSession(sessions.value[0]);
  } catch (e: any) {
    toast.error(e?.message || '会话加载失败');
  }
}

async function openSession(s: any): Promise<void> {
  current.value = s;
  try {
    messages.value = await engagementApi.listMessages(s.id);
  } catch (e: any) {
    toast.error(e?.message || '消息加载失败');
  }
}

async function onSend(): Promise<void> {
  if (!current.value || !draft.value.trim()) {
    toast.error('请输入回复内容');
    return;
  }
  sending.value = true;
  try {
    await engagementApi.sendMessage(current.value.id, { content: draft.value, leadCard: leadCard.value });
    draft.value = '';
    await openSession(current.value);
    toast.success('已发送');
  } catch (e: any) {
    toast.error(e?.message || '发送失败');
    await openSession(current.value);
  } finally {
    sending.value = false;
  }
}

async function onConvert(): Promise<void> {
  if (!current.value) return;
  try {
    const lead = await engagementApi.convertFromSession(current.value.id);
    toast.success(`已转为线索 #${lead.id}（保留来源内容 / 评论归因）`);
  } catch (e: any) {
    toast.error(e?.message || '转化失败');
  }
}

async function onAssign(): Promise<void> {
  if (!current.value) return;
  try {
    await engagementApi.assignSession(current.value.id, { assignedName: '当前用户', status: 'pending' });
    toast.success('已分配');
    await loadSessions();
  } catch (e: any) {
    toast.error(e?.message || '分配失败');
  }
}

watch(filterStatus, loadSessions);
onMounted(loadSessions);
</script>

<style scoped>
.inbox {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.inbox__body {
  display: grid;
  grid-template-columns: 320px 1fr;
  gap: 12px;
  align-items: start;
}
.sessions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.session {
  padding: 10px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  cursor: pointer;
}
.session:hover {
  background: var(--ds-bg-hover);
}
.session.is-active {
  border-color: var(--ds-brand);
  background: var(--ds-brand-weak);
}
.session__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--ds-font-sm);
}
.session__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.chat {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.chat__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 420px;
  overflow-y: auto;
}
.msg {
  display: flex;
}
.msg.is-out {
  justify-content: flex-end;
}
.msg__bubble {
  max-width: 70%;
  padding: 8px 12px;
  border-radius: var(--ds-radius);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-sm);
  line-height: 1.7;
}
.msg.is-out .msg__bubble {
  background: var(--ds-brand-weak);
  color: var(--ds-text);
}
.msg__blocked {
  margin-top: 4px;
  font-size: var(--ds-font-xs);
  color: var(--ds-danger, #e5484d);
}
.msg__card {
  margin-top: 4px;
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
}
.chat__composer {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.chat__ops {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
@media (max-width: 960px) {
  .inbox__body {
    grid-template-columns: 1fr;
  }
}
</style>
