import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 智能获客接口（/api/engagement/*） */
export const engagementApi = {
  listComments: async (params: any) =>
    USE_MOCK ? mock.listComments(params) : http.get('/engagement/comments', { params }),
  ingest: async (dto: any) => (USE_MOCK ? mock.ingestComment(dto) : http.post('/engagement/comments', dto)),
  batchIngest: async (items: any[]) =>
    USE_MOCK ? mock.batchIngest(items) : http.post('/engagement/comments/batch', { items }),
  analyze: async (id: number) => (USE_MOCK ? mock.analyzeComment(id) : http.post(`/engagement/comments/${id}/analyze`)),
  analyzeAll: async () => (USE_MOCK ? mock.analyzeAll() : http.post('/engagement/comments/analyze-all')),
  reply: async (id: number, dto: any) =>
    USE_MOCK ? mock.replyComment(id, dto) : http.post(`/engagement/comments/${id}/reply`, dto),
  escalate: async (id: number, note: string) =>
    USE_MOCK ? mock.escalateComment(id, note) : http.post(`/engagement/comments/${id}/escalate`, { note }),

  listSessions: async (params: any) =>
    USE_MOCK ? mock.listSessions(params) : http.get('/engagement/sessions', { params }),
  createSession: async (dto: any) =>
    USE_MOCK ? mock.createSession(dto) : http.post('/engagement/sessions', dto),
  listMessages: async (sessionId: number) =>
    USE_MOCK ? mock.listMessages(sessionId) : http.get(`/engagement/sessions/${sessionId}/messages`),
  sendMessage: async (sessionId: number, dto: any) =>
    USE_MOCK ? mock.sendMessage(sessionId, dto) : http.post(`/engagement/sessions/${sessionId}/messages`, dto),
  assignSession: async (sessionId: number, dto: any) =>
    USE_MOCK ? mock.assignSession(sessionId, dto) : http.patch(`/engagement/sessions/${sessionId}`, dto),

  listLeads: async (params: any) => (USE_MOCK ? mock.listLeads(params) : http.get('/engagement/leads', { params })),
  exportLeads: async () => (USE_MOCK ? mock.exportLeads() : http.get('/engagement/leads/export')),
  importLeads: async (dto: any) => (USE_MOCK ? mock.importLeads(dto) : http.post('/engagement/leads/import', dto)),
  createLead: async (dto: any) => (USE_MOCK ? mock.createLead(dto) : http.post('/engagement/leads', dto)),
  updateLead: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateLead(id, dto) : http.patch(`/engagement/leads/${id}`, dto),
  convertFromSession: async (sessionId: number) =>
    USE_MOCK ? mock.convertFromSession(sessionId) : http.post(`/engagement/leads/from-session/${sessionId}`),

  /* ---------- 线索跟进闭环 ---------- */
  leadStats: async () => (USE_MOCK ? mock.leadStats() : http.get('/engagement/leads/stats')),
  followUps: async (days = 0) =>
    USE_MOCK ? mock.followUps(days) : http.get('/engagement/leads/follow-ups', { params: { days } }),
  listLeadActivities: async (leadId: number) =>
    USE_MOCK ? mock.listLeadActivities(leadId) : http.get(`/engagement/leads/${leadId}/activities`),
  addLeadActivity: async (leadId: number, dto: any) =>
    USE_MOCK ? mock.addLeadActivity(leadId, dto) : http.post(`/engagement/leads/${leadId}/activities`, dto),
  claimLead: async (leadId: number) =>
    USE_MOCK ? mock.claimLead(leadId) : http.post(`/engagement/leads/${leadId}/claim`),
  releaseLead: async (leadId: number) =>
    USE_MOCK ? mock.releaseLead(leadId) : http.post(`/engagement/leads/${leadId}/release`),
  bulkAssignLeads: async (dto: any) =>
    USE_MOCK ? mock.bulkAssignLeads(dto) : http.post('/engagement/leads/bulk-assign', dto),
  autoAssignLeads: async (dto: any) =>
    USE_MOCK ? mock.autoAssignLeads(dto) : http.post('/engagement/leads/auto-assign', dto),

  /* ---------- 客户主数据 / 客户 360 ---------- */
  listContacts: async (params: any) =>
    USE_MOCK ? mock.listContacts(params) : http.get('/engagement/contacts', { params }),
  getContact: async (id: number) =>
    USE_MOCK ? mock.getContact(id) : http.get(`/engagement/contacts/${id}`),
  updateContact: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateContact(id, dto) : http.patch(`/engagement/contacts/${id}`, dto),
  mergeContacts: async (id: number, dto: any) =>
    USE_MOCK ? mock.mergeContacts(id, dto) : http.post(`/engagement/contacts/${id}/merge`, dto),

  /* ---------- 渠道成本与 ROI ---------- */
  listChannelCosts: async (params: any) =>
    USE_MOCK ? mock.listChannelCosts(params) : http.get('/engagement/channel-costs', { params }),
  createChannelCost: async (dto: any) =>
    USE_MOCK ? mock.createChannelCost(dto) : http.post('/engagement/channel-costs', dto),
  removeChannelCost: async (id: number) =>
    USE_MOCK ? mock.removeChannelCost(id) : http.delete(`/engagement/channel-costs/${id}`),
  channelRoi: async (days = 30) =>
    USE_MOCK ? mock.channelRoi(days) : http.get('/engagement/channel-roi', { params: { days } }),

  listRules: async () => (USE_MOCK ? mock.listRules() : http.get('/engagement/rules')),
  ruleStats: async (days = 30) =>
    USE_MOCK ? mock.ruleStats(days) : http.get('/engagement/rules/stats', { params: { days } }),
  createRule: async (dto: any) => (USE_MOCK ? mock.createRule(dto) : http.post('/engagement/rules', dto)),
  updateRule: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateRule(id, dto) : http.patch(`/engagement/rules/${id}`, dto),

  funnel: async () => (USE_MOCK ? mock.funnel() : http.get('/engagement/funnel')),
  frequency: async (accountId: number) =>
    USE_MOCK ? mock.frequencyStatus(accountId) : http.get(`/engagement/frequency/${accountId}`),

  /* ---------- 线上获客表单 ---------- */
  listForms: async (params: any) =>
    USE_MOCK ? mock.listForms(params) : http.get('/engagement/forms', { params }),
  getForm: async (key: string | number) =>
    USE_MOCK ? mock.getForm(key) : http.get(`/engagement/forms/${key}`),
  createForm: async (dto: any) => (USE_MOCK ? mock.createForm(dto) : http.post('/engagement/forms', dto)),
  updateForm: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateForm(id, dto) : http.patch(`/engagement/forms/${id}`, dto),
  removeForm: async (id: number) => (USE_MOCK ? mock.removeForm(id) : http.delete(`/engagement/forms/${id}`)),

  /** 公开获取表单定义与提交（供落地页嵌入，无需登录） */
  getPublicForm: async (formKey: string) =>
    USE_MOCK ? mock.getForm(formKey) : http.get(`/engagement/forms/public/${formKey}`),
  submitForm: async (formKey: string, dto: any) =>
    USE_MOCK ? mock.submitForm(formKey, dto) : http.post(`/engagement/forms/${formKey}/submit`, dto),

  /* ---------- 发布即获客看板 ---------- */
  acquisitionByContent: async (params: any) =>
    USE_MOCK ? mock.acquisitionByContent(params) : http.get('/engagement/published', { params }),
};

/* ---------- 展示常量（与后端枚举一致） ---------- */

export const INTENT_META: Record<string, { label: string; color: string }> = {
  consult: { label: '咨询', color: 'brand' },
  aftersale: { label: '售后', color: 'warning' },
  complaint: { label: '投诉', color: 'danger' },
  praise: { label: '夸赞', color: 'success' },
  spam: { label: '恶意', color: 'danger' },
  competitor: { label: '竞品', color: 'neutral' },
  other: { label: '其他', color: 'neutral' },
};

export const RISK_META: Record<string, { label: string; color: string }> = {
  low: { label: '低风险', color: 'success' },
  medium: { label: '中风险', color: 'warning' },
  high: { label: '高风险', color: 'danger' },
};

export const DECISION_META: Record<string, { label: string; color: string }> = {
  auto_reply: { label: '可自动回复', color: 'success' },
  review: { label: '需人工复核', color: 'warning' },
  forbidden: { label: '禁止回复', color: 'danger' },
};

export const LEAD_STATUS_META: Record<string, { label: string; color: string }> = {
  new: { label: '新建', color: 'brand' },
  contacted: { label: '已联系', color: 'warning' },
  qualified: { label: '已转化', color: 'success' },
  lost: { label: '已流失', color: 'neutral' },
};

export function intentLabel(v: string): string {
  return INTENT_META[v]?.label || v || '—';
}
export function intentColor(v: string): string {
  return INTENT_META[v]?.color || 'neutral';
}
export function riskLabel(v: string): string {
  return RISK_META[v]?.label || v || '—';
}
export function riskColor(v: string): string {
  return RISK_META[v]?.color || 'neutral';
}
export function decisionLabel(v: string): string {
  return DECISION_META[v]?.label || v || '—';
}
export function decisionColor(v: string): string {
  return DECISION_META[v]?.color || 'neutral';
}
export function leadStatusLabel(v: string): string {
  return LEAD_STATUS_META[v]?.label || v || '—';
}
export function leadStatusColor(v: string): string {
  return LEAD_STATUS_META[v]?.color || 'neutral';
}
