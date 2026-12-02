import { reactive } from 'vue';
import { platformsApi } from '@/api/platforms';

export interface CustomPlatformMeta {
  label: string;
  color: string;
}

/** 自定义平台按 code 分配一个稳定的展示色（避免都挤在 neutral） */
const PALETTE = ['brand', 'warning', 'success', 'danger', 'neutral'];

function colorFor(code: string): string {
  let h = 0;
  for (let i = 0; i < code.length; i += 1) h = (h * 31 + code.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

const state = reactive<{ map: Record<string, CustomPlatformMeta>; loaded: boolean }>({
  map: {},
  loaded: false,
});

export const platformStore = state;

/** 把平台配置接口返回的能力列表里的自定义平台写进 store（供 platformLabel / platformColor 读取） */
export function applyPlatforms(list: any[]): void {
  for (const p of list || []) {
    if (p && p.custom && p.platform) {
      state.map[p.platform] = { label: p.label || p.platform, color: (p as any).color || colorFor(p.platform) };
    }
  }
  state.loaded = true;
}

/** 应用启动时全局拉取一次自定义平台清单（失败不阻塞，回退显示 code） */
export async function ensurePlatforms(): Promise<void> {
  if (state.loaded) return;
  try {
    const data: any = await platformsApi.list();
    applyPlatforms(data?.custom || data?.capabilities || []);
  } catch {
    state.loaded = true;
  }
}
