import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { installDsUi } from '@ds';
import App from './App.vue';
import router from './router';
import { ensurePlatforms } from '@/store/platforms';

const app = createApp(App);

// 顺序要求：先装路由，DsAppShell 才能从全局属性里读到 $router / $route
app.use(createPinia());
app.use(router);
installDsUi(app);
app.mount('#app');

// 全局拉取一次自定义平台清单，使账号/任务列表能显示中文名而非 code
void ensurePlatforms();
