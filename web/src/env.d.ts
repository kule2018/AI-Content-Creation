/// <reference types="vite/client" />

/* Vue SFC 类型声明（组件库与业务页面都靠它做类型校验） */
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
  export default component;
}

interface ImportMetaEnv {
  /** 置为 'false' 时关闭内置 Mock，全部走真实后端 */
  readonly VITE_USE_MOCK?: string;
}
