// 体积预算（验收点 3 定量）：JS gzip ≤ 60 KB；CSS gzip ≤ 16 KB（WaveLoom）。
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!existsSync(dist)) {
  console.error('dist 不存在，请先 npm run build');
  process.exit(2);
}
const dir = join(dist, 'assets');
const budget = { js: 60 * 1024, css: 16 * 1024 };
const totals = { js: 0, css: 0 };
for (const f of readdirSync(dir).sort()) {
  const ext = f.endsWith('.js') ? 'js' : f.endsWith('.css') ? 'css' : null;
  if (!ext) continue;
  const raw = readFileSync(join(dir, f));
  const gz = gzipSync(raw, { level: 9 }).length;
  totals[ext] += gz;
  console.log(`${f.padEnd(32)} raw ${String(statSync(join(dir, f)).size).padStart(7)} B   gzip ${String(gz).padStart(6)} B  [${ext}]`);
}
const html = readFileSync(join(dist, 'index.html'));
const htmlGz = gzipSync(html, { level: 9 }).length;
console.log(`${'index.html'.padEnd(32)} raw ${String(html.length).padStart(7)} B   gzip ${String(htmlGz).padStart(6)} B`);
console.log(`JS gzip = ${totals.js} B（预算 ${budget.js} B）· CSS gzip = ${totals.css} B（预算 ${budget.css} B）· HTML gzip = ${htmlGz} B`);
const ok = totals.js <= budget.js && totals.css <= budget.css && totals.js > 0 && totals.css > 0;
console.log(ok ? 'PASS 体积在预算内' : 'FAIL 超出预算');
process.exit(ok ? 0 : 1);
