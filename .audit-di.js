const fs = require('fs');
const path = require('path');

const ROOT = 'server/src';
const files = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (f.endsWith('.ts')) files.push(p);
  }
})(ROOT);

const srcOf = (f) => fs.readFileSync(f, 'utf8');

// class 名 -> 文件
const classFile = new Map();
for (const f of files) {
  const src = srcOf(f);
  const re = /export\s+(?:default\s+)?(?:abstract\s+)?class\s+(\w+)/g;
  let m;
  while ((m = re.exec(src))) classFile.set(m[1], f);
}

function stripNoise(s) {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');
}

function extractArrayBody(src, key) {
  const idx = src.search(new RegExp('\\b' + key + '\\s*:'));
  if (idx < 0) return '';
  const open = src.indexOf('[', idx);
  if (open < 0) return '';
  let depth = 0;
  for (let j = open; j < src.length; j++) {
    const c = src[j];
    if (c === '[') depth++;
    else if (c === ']') {
      depth--;
      if (depth === 0) return src.slice(open + 1, j);
    }
  }
  return '';
}

function ctorBody(src) {
  const i = src.indexOf('constructor(');
  if (i < 0) return '';
  const open = src.indexOf('(', i);
  let depth = 0;
  for (let j = open; j < src.length; j++) {
    if (src[j] === '(') depth++;
    else if (src[j] === ')') {
      depth--;
      if (depth === 0) return src.slice(open + 1, j);
    }
  }
  return '';
}

function splitParams(s) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const c of s) {
    if ('(<[{'.includes(c)) depth++;
    if (')>]}'.includes(c)) depth--;
    if (c === ',' && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

const modules = [];
for (const f of files) {
  if (!f.endsWith('.module.ts')) continue;
  const src = srcOf(f);
  const cls = (src.match(/export\s+class\s+(\w+)/) || [])[1];
  if (!cls) continue;
  const importsBody = stripNoise(extractArrayBody(src, 'imports'));
  const providersBody = stripNoise(extractArrayBody(src, 'providers'));
  const exportsBody = stripNoise(extractArrayBody(src, 'exports'));
  const controllersBody = stripNoise(extractArrayBody(src, 'controllers'));

  const importModules = [...importsBody.matchAll(/(\w+Module)\b/g)].map((m) => m[1]).filter((n) => n !== 'TypeOrmModule');
  const forFeature = [...importsBody.matchAll(/forFeature\(\s*\[([^\]]*)\]/g)]
    .flatMap((m) => m[1].split(',').map((s) => s.trim()).filter(Boolean));

  const providerClasses = [...providersBody.matchAll(/\b([A-Z]\w+)\b/g)].map((m) => m[1]);
  const exportClasses = [...exportsBody.matchAll(/\b([A-Z]\w+)\b/g)].map((m) => m[1]);
  const controllerClasses = [...controllersBody.matchAll(/\b([A-Z]\w+)\b/g)].map((m) => m[1]);

  modules.push({
    cls,
    file: f,
    global: /@Global\(\)/.test(src),
    imports: [...new Set(importModules)],
    forFeature: [...new Set(forFeature)],
    providers: [...new Set(providerClasses)],
    exports: [...new Set(exportClasses)],
    controllers: [...new Set(controllerClasses)],
  });
}

const moduleByName = new Map(modules.map((m) => [m.cls, m]));
const ownerOf = new Map(); // provider class -> module
const exportedBy = new Map(); // class -> Set(moduleCls)
for (const m of modules) {
  for (const p of [...m.providers, ...m.controllers]) ownerOf.set(p, m.cls);
  for (const e of m.exports) {
    if (!exportedBy.has(e)) exportedBy.set(e, new Set());
    exportedBy.get(e).add(m.cls);
  }
}
const globalExports = new Set();
for (const m of modules) if (m.global) for (const e of m.exports) globalExports.add(e);

const BUILTIN = new Set([
  'Logger','ConfigService','Reflector','JwtService','DataSource','Repository','EntityManager',
  'ModuleRef','HttpAdapterHost','Server','Socket','Request','Response','EventEmitter2',
]);

const problems = [];
const seenClass = new Set();

for (const m of modules) {
  for (const providerCls of [...m.providers, ...m.controllers]) {
    const file = classFile.get(providerCls);
    if (!file || seenClass.has(providerCls)) continue;
    seenClass.add(providerCls);
    const src = srcOf(file);
    const params = splitParams(ctorBody(src));

    for (const p of params) {
      // @InjectRepository(Entity)
      const repo = p.match(/@InjectRepository\(\s*(\w+)\s*\)/);
      if (repo) {
        if (!m.forFeature.includes(repo[1])) {
          problems.push(`[实体未注册] ${providerCls} @InjectRepository(${repo[1]}) 但 ${m.cls} 的 forFeature 中没有该实体`);
        }
        continue;
      }
      // @Inject(TOKEN)
      const inj = p.match(/@Inject\(\s*([^)]+)\)/);
      if (inj) {
        const token = inj[1].trim();
        if (token.startsWith('forwardRef')) continue;
        const isKnown =
          ownerOf.has(token) || m.providers.includes(token) || exportedBy.has(token) ||
          m.exports.includes(token) || globalExports.has(token) || token.includes('.');
        // 令牌由 Scheduler/Common 等全局模块提供时 globalExports 命中；字符串令牌无法静态判定时放行
        if (!isKnown && !/^['"]/.test(token)) {
          problems.push(`[令牌不可解析] ${providerCls} @Inject(${token}) 未在任何模块 providers/exports 中声明（模块 ${m.cls}）`);
        }
        continue;
      }
      // 类型注入
      const type = p.match(/:\s*([A-Z]\w*)\s*$/);
      if (!type) continue;
      const dep = type[1];
      if (BUILTIN.has(dep)) continue;
      if (!classFile.has(dep)) continue; // 接口 / 泛型，跳过
      if (m.providers.includes(dep) || providerCls === dep) continue;
      if (globalExports.has(dep)) continue;
      // 本模块 import 的模块是否导出该依赖
      const direct = m.imports.some((im) => {
        const imMod = moduleByName.get(im);
        return imMod && imMod.exports.includes(dep);
      });
      if (direct) continue;
      problems.push(`[依赖未导出] ${m.cls} 的 ${providerCls} 注入了 ${dep}，但没有任何被 import 的模块 export 它`);
    }
  }
}

// 模块 import 的目标是否真实存在（排除第三方模块）
const EXTERNAL_MODULES = new Set([
  'ConfigModule','JwtModule','PassportModule','TypeOrmModule','CacheModule','ScheduleModule',
  'ThrottlerModule','BullModule','EventEmitterModule','ServeStaticModule','TerminusModule',
]);
const moduleProblems = [];
for (const m of modules) {
  for (const im of m.imports) {
    if (EXTERNAL_MODULES.has(im)) continue;
    if (!moduleByName.has(im)) moduleProblems.push(`[模块缺失] ${m.cls} import 了不存在的模块 ${im}`);
  }
}

// AppModule 可达性：未被任何模块（直接/间接）导入的模块，其控制器不会被挂载
const reachable = new Set();
function dfsReach(name) {
  if (reachable.has(name)) return;
  reachable.add(name);
  const m = moduleByName.get(name);
  if (!m) return;
  for (const im of m.imports) if (moduleByName.has(im)) dfsReach(im);
}
dfsReach('AppModule');

// 循环依赖检测
const cycles = [];
function dfsCycle(n, path, visiting, done) {
  if (visiting.has(n)) {
    const i = path.indexOf(n);
    cycles.push([...path.slice(i), n].join(' → '));
    return;
  }
  if (done.has(n)) return;
  visiting.add(n);
  path.push(n);
  const m = moduleByName.get(n);
  if (m) for (const im of m.imports) if (moduleByName.has(im)) dfsCycle(im, path, visiting, done);
  path.pop();
  visiting.delete(n);
  done.add(n);
}
for (const m of modules) dfsCycle(m.cls, [], new Set(), new Set());

// exports 必须是本模块 providers/controllers 里的类，或 re-export 的模块
const exportProblems = [];
for (const m of modules) {
  for (const e of m.exports) {
    if (EXTERNAL_MODULES.has(e) || e.endsWith('Module')) continue;
    if (!m.providers.includes(e) && !m.controllers.includes(e)) {
      exportProblems.push(`[导出未提供] ${m.cls} 导出了 ${e}，但它不在本模块 providers / controllers 中`);
    }
  }
}

// 重名类定义（会让 classFile 映射失真，也可能造成 DI 混淆）
const dupClasses = [];
{
  const count = new Map();
  for (const f of files) {
    const src = srcOf(f);
    for (const mm of src.matchAll(/export\s+(?:default\s+)?(?:abstract\s+)?class\s+(\w+)/g)) {
      const k = mm[1];
      if (!count.has(k)) count.set(k, []);
      count.get(k).push(f);
    }
  }
  for (const [k, arr] of count) if (arr.length > 1) dupClasses.push(`${k} → ${arr.join(', ')}`);
}

console.log('模块数：' + modules.length);
if (process.env.DEBUG_DI) {
  console.log('未被 AppModule 可达的模块：' + (modules.filter((m) => !reachable.has(m.cls)).map((m) => m.cls).join(', ') || '无'));
  console.log('循环依赖：' + ([...new Set(cycles)].join(' | ') || '无'));
}
if (process.env.DEBUG_DI) {
  for (const m of modules) {
    if (['SchedulerModule', 'PublishModule'].includes(m.cls)) {
      console.log('DEBUG', m.cls, 'providers=', m.providers, 'controllers=', m.controllers, 'imports=', m.imports);
    }
  }
}
console.log('\n=== 模块 import 校验 ===');
console.log(moduleProblems.length ? moduleProblems.join('\n') : '全部 import 的模块均存在');

console.log('\n=== 依赖注入 / 实体注册校验 ===');
console.log(problems.length ? [...new Set(problems)].join('\n') : '未发现不可解析的构造依赖或未注册实体');

console.log('\n=== exports 校验 ===');
console.log(exportProblems.length ? [...new Set(exportProblems)].join('\n') : '全部 exports 均在本模块 providers/controllers 中');

console.log('\n=== 重名类定义 ===');
console.log(dupClasses.length ? dupClasses.join('\n') : '无重名类');

console.log('\n=== 全局模块 ===');
console.log(modules.filter((m) => m.global).map((m) => `${m.cls} → exports: [${m.exports.join(', ')}]`).join('\n'));
