import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

export type KnowledgeType = 'brand' | 'product' | 'faq' | 'policy' | 'other';

/** 品牌知识条目（与 server/src/knowledge/entities/knowledge-entry.entity.ts 对齐） */
export interface KnowledgeEntry {
  id: number;
  teamId: number | null;
  type: KnowledgeType;
  typeLabel?: string;
  title: string;
  content: string;
  tags?: string | null;
  priority: number;
  enabled: boolean;
  createdBy?: string | null;
  createdAt?: string | Date;
  updatedAt?: string | Date;
  /** 匹配测试返回的相关性分数 */
  score?: number;
}

/** 品牌知识库接口（/api/knowledge/*） */
export const knowledgeApi = {
  list: async (params: any = {}): Promise<{ list: KnowledgeEntry[]; total: number }> =>
    USE_MOCK ? mock.listKnowledge(params) : http.get('/knowledge', { params }),

  create: async (dto: any): Promise<KnowledgeEntry> =>
    USE_MOCK ? mock.createKnowledge(dto) : http.post('/knowledge', dto),

  update: async (id: number, dto: any): Promise<KnowledgeEntry> =>
    USE_MOCK ? mock.updateKnowledge(id, dto) : http.patch(`/knowledge/${id}`, dto),

  remove: async (id: number): Promise<{ id: number }> =>
    USE_MOCK ? mock.removeKnowledge(id) : http.delete(`/knowledge/${id}`),

  /** 匹配测试：看某段文案会引用哪些知识（含分数） */
  match: async (dto: { text: string; teamId?: number; limit?: number }): Promise<KnowledgeEntry[]> =>
    USE_MOCK ? mock.matchKnowledge(dto) : http.get('/knowledge/match', { params: dto }),
};
