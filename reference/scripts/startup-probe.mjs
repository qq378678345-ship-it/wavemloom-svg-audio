// scripts/startup-probe.mjs —— 首屏就绪与数值计算耗时探针（需要 preview 已在 4177 常驻）
// 测 3 次冷载：stats.computeMs（包络 + RMS + 1032 帧 live FFT + 258 帧声谱 FFT）、stats.bootMs（脚本启动 → data-ready=1）
// 以及导航耗时（timeOrigin → data-ready）。阈值：boot 中位 ≤ 1500 ms，compute 中位 ≤ 500 ms；要求零 console/page 错误。
import { chromium } from '@playwright/test';

const URL = process.env.WAVEM_URL || 'http://127.0.0.1:4177/';
const RUNS = 3;

function median(a) {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const runs = [];
let errors = 0;
for (let i = 0; i < RUNS; i++) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors++;
      console.log('console.error:', m.text());
    }
  });
  page.on('pageerror', (e) => {
    errors++;
    console.log('pageerror:', e.message);
  });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('html[data-ready="1"]', { timeout: 15_000 });
  const r = await page.evaluate(() => {
    const w = window.__wavem;
    const nav = performance.getEntriesByType('navigation')[0];
    return {
      computeMs: w.stats.computeMs,
      bootMs: w.stats.bootMs,
      readyAtMs: Math.round(performance.now()),
      navDomContentLoaded: Math.round(nav.domContentLoadedEventEnd),
      cells: document.querySelectorAll('[data-testid="sg-cell"]').length,
      bars: document.querySelectorAll('[data-testid="sp-bar"]').length,
    };
  });
  runs.push(r);
  console.log(`run ${i + 1}: computeMs=${r.computeMs} bootMs=${r.bootMs} readyAt=${r.readyAtMs} DCL=${r.navDomContentLoaded} cells=${r.cells} bars=${r.bars}`);
  await ctx.close();
}
await browser.close();
const medCompute = median(runs.map((r) => r.computeMs));
const medBoot = median(runs.map((r) => r.bootMs));
const medReady = median(runs.map((r) => r.readyAtMs));
console.log(`runs computeMs=[${runs.map((r) => r.computeMs).join(', ')}] bootMs=[${runs.map((r) => r.bootMs).join(', ')}] readyAtMs=[${runs.map((r) => r.readyAtMs).join(', ')}]`);
console.log(`median computeMs=${medCompute} ms（阈值 ≤ 500）· median bootMs=${medBoot} ms（阈值 ≤ 1500）· median readyAt=${medReady} ms · console/page errors=${errors}`);
const ok = medCompute <= 500 && medBoot <= 1500 && errors === 0;
console.log(ok ? 'PASS 首屏预算达标' : 'FAIL 首屏预算超标或有报错');
process.exit(ok ? 0 : 1);
