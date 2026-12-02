<template>
  <div class="acq">
    <div class="acq__stats">
      <StatCard title="监控内容" :value="summary.contents" icon="FileText" color="#4d6bfe" />
      <StatCard title="累计线索" :value="summary.leads" icon="Star" color="#17a673" />
      <StatCard title="平均获客潜力" :value="summary.avgPotential" icon="TrendCharts" color="#e8933a" />
      <StatCard title="高潜内容" :value="summary.highPotential" icon="Magic" color="#9b5de5" />
    </div>

    <div class="acq__panel">
      <div class="acq__panel-head">
        <div>
          <h3>发布即获客看板</h3>
          <p>内容发布成功后自动登记获客归因，AI 预测每条内容的获客潜力并汇总带来的线索。</p>
        </div>
      </div>

      <BaseTable
        ref="tableRef"
        :columns="columns"
        :fetch="fetchData"
        searchable
        :action-width="0"
      >
        <template #col-platform="{ row }">
          <DsTag size="sm">{{ platformLabel(row.platform) }}</DsTag>
        </template>
        <template #col-leadCount="{ row }">
          <span class="mono">{{ row.leadCount || 0 }}</span>
        </template>
        <template #col-aiPotential="{ row }">
          <span class="pot" :class="potClass(row.aiPotential)">{{ row.aiPotential ?? '—' }}</span>
          <div v-if="row.aiReason" class="pot__reason">{{ row.aiReason }}</div>
        </template>
      </BaseTable>
    </div>

    <!-- 渠道 ROI -->
    <div class="acq__panel">
      <div class="acq__panel-head acq__panel-head--row">
        <div>
          <h3>渠道成本与 ROI</h3>
          <p>线索按 UTM 渠道 / 来源平台归因，与投放成本对齐后输出单线索成本（CPL）与单转化成本。</p>
        </div>
        <div class="acq__tools">
          <DsSelect v-model="roiDays" :options="DAY_OPTIONS" style="width: 120px" />
          <DsButton variant="primary" size="md" @click="openCost">录入成本</DsButton>
        </div>
      </div>

      <div class="roi-total">
        <span>总投入 <b>¥{{ roiTotal.cost }}</b></span>
        <span>线索 <b>{{ roiTotal.leads }}</b></span>
        <span>已转化 <b>{{ roiTotal.qualified }}</b></span>
        <span>整体 CPL <b>{{ roiTotal.cpl == null ? '—' : `¥${roiTotal.cpl}` }}</b></span>
        <span>整体转化成本 <b>{{ roiTotal.qualifiedCpl == null ? '—' : `¥${roiTotal.qualifiedCpl}` }}</b></span>
      </div>

      <BaseTable
        ref="roiTableRef"
        :columns="roiColumns"
        :fetch="fetchRoi"
        :action-width="90"
      >
        <template #col-channel="{ row }">
          <DsTag size="sm" color="brand">{{ channelLabel(row.channel) }}</DsTag>
        </template>
        <template #col-cost="{ row }">¥{{ row.cost }}</template>
        <template #col-cpl="{ row }">{{ row.cpl == null ? '—' : `¥${row.cpl}` }}</template>
        <template #col-qualifiedCpl="{ row }">{{ row.qualifiedCpl == null ? '—' : `¥${row.qualifiedCpl}` }}</template>
        <template #col-conversionRate="{ row }">{{ row.conversionRate }}%</template>
        <template #action="{ row }">
          <DsButton variant="text" size="sm" @click="onRemoveCost(row)">删除成本</DsButton>
        </template>
      </BaseTable>
    </div>

    <BaseDrawer v-model:visible="costOpen" title="录入渠道成本" size="480px">
      <BaseForm ref="costFormRef" v-model="costForm" :fields="costFields" label-position="top" />
      <template #footer>
        <div class="drawer-foot">
          <DsButton variant="default" size="md" @click="costOpen = false">取消</DsButton>
          <DsButton variant="primary" size="md" :loading="costSaving" @click="saveCost">保存</DsButton>
        </div>
      </template>
    </BaseDrawer>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { useToast, type TableColumn } from '@ds';
import { engagementApi } from '@/api/engagement';
import { platformLabel } from '@/constants/platform';
import StatCard from '@/components/StatCard.vue';

const toast = useToast();
const tableRef = ref<any>(null);
const summary = reactive({ contents: 0, leads: 0, avgPotential: 0, highPotential: 0 });

const DAY_OPTIONS = [
  { label: '近 7 天', value: 7 },
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 },
];

const columns: TableColumn[] = [
  { prop: 'contentId', label: '内容 ID', width: 110 },
  { prop: 'platform', label: '平台', width: 120, align: 'center' },
  { prop: 'publishedAt', label: '发布时间', minWidth: 170 },
  { prop: 'leadCount', label: '带来线索', width: 120, align: 'center' },
  { prop: 'aiPotential', label: 'AI 获客潜力', minWidth: 260 },
];

/* ---------- 渠道 ROI ---------- */
const roiTableRef = ref<any>(null);
const roiDays = ref(30);
const roiTotal = reactive<any>({ cost: 0, leads: 0, qualified: 0, cpl: null, qualifiedCpl: null });
const roiColumns: TableColumn[] = [
  { prop: 'channel', label: '渠道', minWidth: 140 },
  { prop: 'leads', label: '线索', width: 90, align: 'center' },
  { prop: 'qualified', label: '已转化', width: 90, align: 'center' },
  { prop: 'cost', label: '投入', width: 110, align: 'right' },
  { prop: 'cpl', label: '单线索成本', width: 120, align: 'right' },
  { prop: 'qualifiedCpl', label: '单转化成本', width: 120, align: 'right' },
  { prop: 'conversionRate', label: '转化率', width: 100, align: 'center' },
];

const costOpen = ref(false);
const costSaving = ref(false);
const costFormRef = ref<any>(null);
const costForm = reactive<Record<string, any>>({
  channel: '',
  campaign: '',
  amount: 0,
  periodStart: '',
  periodEnd: '',
  note: '',
});
const costFields = [
  { prop: 'channel', label: '渠道（对齐 utmSource / 平台标识）', type: 'input', span: 24 },
  { prop: 'campaign', label: '投放活动', type: 'input', span: 12 },
  { prop: 'amount', label: '投入金额（元）', type: 'number', span: 12 },
  { prop: 'periodStart', label: '开始日期（YYYY-MM-DD）', type: 'input', span: 12 },
  { prop: 'periodEnd', label: '结束日期（YYYY-MM-DD）', type: 'input', span: 12 },
  { prop: 'note', label: '备注', type: 'textarea', span: 24 },
];

async function fetchData(q: any): Promise<{ list: any[]; total: number }> {
  const data: any = await engagementApi.acquisitionByContent({
    page: q.page,
    pageSize: q.pageSize,
    keyword: q.keyword,
  });
  const list = Array.isArray(data) ? data : data.list || [];
  const total = Array.isArray(data) ? data.length : data.total ?? list.length;
  const potentials = list.filter((r: any) => r.aiPotential != null).map((r: any) => r.aiPotential as number);
  summary.contents = list.length;
  summary.leads = list.reduce((a: number, r: any) => a + (r.leadCount || 0), 0);
  summary.avgPotential = potentials.length
    ? Math.round(potentials.reduce((a: number, b: number) => a + b, 0) / potentials.length)
    : 0;
  summary.highPotential = list.filter((r: any) => (r.aiPotential ?? 0) >= 75).length;
  return { list, total };
}

async function fetchRoi(q: any): Promise<{ list: any[]; total: number }> {
  const data: any = await engagementApi.channelRoi(roiDays.value);
  Object.assign(roiTotal, data?.total || {});
  let list = data?.rows || [];
  if (q?.keyword) {
    const kw = String(q.keyword).toLowerCase();
    list = list.filter((r: any) => String(r.channel).toLowerCase().includes(kw));
  }
  return { list, total: list.length };
}

watch(roiDays, () => roiTableRef.value?.reload());

function potClass(p?: number): string {
  if (p == null) return 'pot--none';
  if (p >= 75) return 'pot--high';
  if (p >= 50) return 'pot--mid';
  return 'pot--low';
}

function channelLabel(channel: string): string {
  return channel === 'form' ? '表单留资' : platformLabel(channel) || channel;
}

function openCost(): void {
  Object.assign(costForm, { channel: '', campaign: '', amount: 0, periodStart: '', periodEnd: '', note: '' });
  costOpen.value = true;
}

async function saveCost(): Promise<void> {
  if (!costForm.channel?.trim()) {
    toast.error('请填写渠道');
    return;
  }
  costSaving.value = true;
  try {
    await engagementApi.createChannelCost({ ...costForm, amount: Number(costForm.amount) || 0 });
    toast.success('成本已录入');
    costOpen.value = false;
    roiTableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '保存失败');
  } finally {
    costSaving.value = false;
  }
}

async function onRemoveCost(row: any): Promise<void> {
  if (!window.confirm(`删除渠道「${row.channel}」的成本记录？`)) return;
  try {
    // ROI 行没有成本记录 id，这里按渠道删除该渠道全部成本记录
    const res: any = await engagementApi.listChannelCosts({ page: 1, pageSize: 200 });
    const targets = (res?.list || []).filter((c: any) => c.channel === row.channel);
    for (const c of targets) await engagementApi.removeChannelCost(c.id);
    toast.success('成本记录已删除');
    roiTableRef.value?.reload();
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}
</script>

<style scoped>
.acq {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.acq__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}
.acq__panel {
  background: var(--ds-bg, #fff);
  border: 1px solid var(--ds-border, #eaecef);
  border-radius: 14px;
  padding: 16px;
}
.acq__panel-head h3 {
  margin: 0;
  font-size: 16px;
}
.acq__panel-head p {
  margin: 4px 0 12px;
  color: #6b7280;
  font-size: 13px;
}
.acq__panel-head--row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.acq__tools {
  display: flex;
  align-items: center;
  gap: 10px;
}
.roi-total {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  padding: 10px 14px;
  margin-bottom: 12px;
  border-radius: 10px;
  background: #fafbfc;
  border: 1px solid var(--ds-border, #eaecef);
  color: #4b5563;
  font-size: var(--ds-font-sm);
}
.roi-total b {
  color: #2b2f38;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.pot {
  display: inline-block;
  min-width: 38px;
  padding: 2px 10px;
  border-radius: 10px;
  font-weight: 600;
}
.pot--high {
  background: rgba(23, 166, 115, 0.14);
  color: #17a673;
}
.pot--mid {
  background: rgba(232, 147, 58, 0.16);
  color: #e8933a;
}
.pot--low {
  background: rgba(120, 120, 130, 0.14);
  color: #6b7280;
}
.pot--none {
  color: #9aa0aa;
}
.pot__reason {
  margin-top: 4px;
  color: #6b7280;
  font-size: 12px;
  line-height: 1.5;
}
.drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
