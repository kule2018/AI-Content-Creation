import axios from 'axios';

/** token 存放键（stores/auth 与请求层共用，避免循环引用） */
export const TOKEN_KEY = 'app-token';

/**
 * 统一请求层。
 *  - baseURL 走 Vite 代理 /api → http://127.0.0.1:3000
 *  - 后端统一响应体 { code, data, message }，拦截器里直接拆包，业务层拿到的就是 data
 *  - 自动携带 Bearer Token；401 时清 token 并跳转登录页
 *
 * 对外方法统一声明为 Promise<any>：拦截器已剥掉 AxiosResponse 外壳，
 * 避免每个调用点都要处理 AxiosResponse 与实际业务类型的联合类型。
 */
const instance = axios.create({ baseURL: '/api', timeout: 60_000 });

instance.interceptors.request.use((cfg: any) => {
  const token = localStorage.getItem(TOKEN_KEY) || '';
  if (token) cfg.headers = { ...(cfg.headers || {}), Authorization: `Bearer ${token}` };
  return cfg;
});

instance.interceptors.response.use(
  (res) => {
    const body = res.data;
    if (body && typeof body === 'object' && 'code' in body) {
      if (body.code !== 0) return Promise.reject(new Error(body.message || '请求失败'));
      return body.data;
    }
    return body;
  },
  (err) => {
    if (err?.response?.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      if (typeof location !== 'undefined' && !location.pathname.startsWith('/login')) {
        location.href = '/login';
      }
    }
    const message = err?.response?.data?.message || err?.message || '网络异常';
    return Promise.reject(new Error(message));
  },
);

export default {
  get: (url: string, config?: any): Promise<any> => instance.get(url, config),
  post: (url: string, data?: any, config?: any): Promise<any> => instance.post(url, data, config),
  put: (url: string, data?: any, config?: any): Promise<any> => instance.put(url, data, config),
  patch: (url: string, data?: any, config?: any): Promise<any> => instance.patch(url, data, config),
  delete: (url: string, config?: any): Promise<any> => instance.delete(url, config),
};
