// GitHub Pages 构建：把 public/ 复制到 docs/，并把 Supabase 配置注入静态数据层
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pub = path.join(root, 'public');
const out = path.join(root, 'docs');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const name of fs.readdirSync(pub)) {
  fs.copyFileSync(path.join(pub, name), path.join(out, name));
}

// 禁用 Jekyll
fs.writeFileSync(path.join(out, '.nojekyll'), '');

// 注入 Supabase 配置（来自仓库 Secrets，不写进代码库）
// 只替换带引号的赋值语句，避免影响文件头部注释
const url = (process.env.SUPABASE_URL || '').trim();
const key = (process.env.SUPABASE_ANON_KEY || '').trim();
if (!url || !key) {
  throw new Error('缺少 SUPABASE_URL / SUPABASE_ANON_KEY 环境变量');
}
const cfgPath = path.join(out, 'static-data.js');
let cfg = fs.readFileSync(cfgPath, 'utf8');
cfg = cfg
  .split("var SB_URL = '__SUPABASE_URL__'").join("var SB_URL = '" + url + "'")
  .split("var SB_KEY = '__SUPABASE_ANON_KEY__'").join("var SB_KEY = '" + key + "'");
if (/var SB_(URL|KEY) = '__SUPABASE/.test(cfg)) {
  throw new Error('配置占位符未替换成功');
}
fs.writeFileSync(cfgPath, cfg);

// 在 app.js 之前注入静态数据层
const indexPath = path.join(out, 'index.html');
const html = fs.readFileSync(indexPath, 'utf8');
const patched = html.replace(
  '<script src="app.js"></script>',
  '<script src="static-data.js"></script>\n  <script src="app.js"></script>'
);
if (patched === html) {
  throw new Error('index.html 里没有找到 <script src="app.js"></script>');
}
fs.writeFileSync(indexPath, patched);

console.log('静态站点已生成到 docs/，配置已注入');
