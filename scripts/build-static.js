// GitHub Pages 构建：把 public/ 复制到 docs/，并让页面在没有后端时改走 Supabase REST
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

// 禁用 Jekyll，避免以下划线开头的文件被忽略
fs.writeFileSync(path.join(out, '.nojekyll'), '');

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

console.log('静态站点已生成到 docs/');
