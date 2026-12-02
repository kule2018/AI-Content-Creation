import { ref, watch } from 'vue';
import { defineStore } from 'pinia';

const KEY = 'app-tabs';

/** 页面标签页：运营经常在「排期 / 收件箱 / 数据」之间来回切换，需要保留现场。 */
export interface TabItem {
  /** 路由名（唯一，与权限校验一致） */
  name: string;
  /** 完整路径 */
  path: string;
  /** 展示标题 */
  title: string;
  /** 是否固定不可关闭（工作台常驻） */
  fixed?: boolean;
}

function load(): TabItem[] {
  try {
    const raw = sessionStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export const useTabsStore = defineStore('tabs', () => {
  const tabs = ref<TabItem[]>(load());
  const active = ref<string>('');

  watch(tabs, (v) => sessionStorage.setItem(KEY, JSON.stringify(v)), { deep: true });

  /** 打开页面时写入标签（已存在则只更新标题） */
  function open(tab: TabItem): void {
    active.value = tab.name;
    const hit = tabs.value.find((t) => t.name === tab.name);
    if (hit) {
      hit.title = tab.title;
      hit.path = tab.path;
      return;
    }
    tabs.value.push(tab);
  }

  function close(name: string): void {
    const i = tabs.value.findIndex((t) => t.name === name);
    if (i < 0 || tabs.value[i].fixed) return;
    tabs.value.splice(i, 1);
  }

  function closeOthers(name: string): void {
    tabs.value = tabs.value.filter((t) => t.name === name || t.fixed);
  }

  function closeRight(name: string): void {
    const i = tabs.value.findIndex((t) => t.name === name);
    if (i < 0) return;
    tabs.value = tabs.value.filter((t, idx) => idx <= i || t.fixed);
  }

  return { tabs, active, open, close, closeOthers, closeRight };
});
