const fs = require('fs');
const path = require('path');

function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    const s = fs.statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (f.endsWith('.controller.ts')) out.push(p);
  }
  return out;
}

function norm(url) {
  return url
    .split('?')[0]
    .replace(/\$\{[^}]+\}/g, ':p')
    .replace(/:[A-Za-z_][A-Za-z0-9_]*/g, '*')
    .replace(/\/+/g, '/')
    .replace(/\/$/, '') || '/';
}

const serverRoutes = new Set();
for (const file of walk('server/src')) {
  const src = fs.readFileSync(file, 'utf8');
  const baseM = src.match(/@Controller\((['"`])(.*?)\1\)/);
  const base = baseM ? baseM[2] : '';
  const re = /@(Get|Post|Patch|Put|Delete)\((?:'(.*?)'|"(.*?)")?\)/g;
  let m;
  while ((m = re.exec(src))) {
    const sub = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : '';
    serverRoutes.add(m[1].toUpperCase() + ' ' + norm(`/${base}${sub ? '/' + sub : ''}`));
  }
}

const apiDir = 'web/src/api';
const calls = [];
for (const f of fs.readdirSync(apiDir)) {
  if (!f.endsWith('.ts') || f === 'mock.ts') continue;
  const src = fs.readFileSync(path.join(apiDir, f), 'utf8');
  const re = /http\.(get|post|patch|put|delete)\(\s*[`'"]([^`'"]+)[`'"]/g;
  let m;
  while ((m = re.exec(src))) calls.push({ file: f, method: m[1].toUpperCase(), url: norm(m[2]) });
}

const unmatched = calls.filter((c) => !serverRoutes.has(c.method + ' ' + c.url));
console.log('=== 前端调用但后端没有匹配路由 (' + unmatched.length + ') ===');
for (const c of unmatched) console.log(c.method + ' ' + c.url + '   <' + c.file + '>');
