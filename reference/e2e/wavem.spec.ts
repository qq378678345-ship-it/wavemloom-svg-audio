// e2e/wavem.spec.ts —— 声纹织锦 WaveLoom 端到端验收（真实 Edge 无头 + 真实 click / 鼠标拖拽 / 键盘 / 触摸）
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCREENS = resolve(HERE, '../evidence/screens');
const GOLDEN = JSON.parse(readFileSync(resolve(HERE, '../../inputs/pcm-golden.json'), 'utf8'));

// ---------- 独立于页面的 Node 端样本读取与包络重算（用于核对缩放后的重采样结果） ----------
const WAV = readFileSync(resolve(HERE, '../../inputs/sample.wav'));
const DATA_AT = WAV.indexOf(Buffer.from('data')) + 8;
const TOTAL = WAV.readUInt32LE(DATA_AT - 4) >> 1;
const SR = 44100;
const SAMPLES = new Float64Array(TOTAL);
for (let i = 0; i < TOTAL; i++) SAMPLES[i] = WAV.readInt16LE(DATA_AT + i * 2) / 32768;

function expectedColumns(s0: number, s1: number, cols = 800): { min: number[]; max: number[]; rms: number[] } {
  const min = new Array<number>(cols);
  const max = new Array<number>(cols);
  const rms = new Array<number>(cols);
  const len = s1 - s0;
  for (let i = 0; i < cols; i++) {
    const a = s0 + Math.floor((i * len) / cols);
    let b = s0 + Math.floor(((i + 1) * len) / cols);
    if (b <= a) b = Math.min(s1, a + 1);
    let mn = Infinity;
    let mx = -Infinity;
    let sq = 0;
    for (let n = a; n < b; n++) {
      const v = SAMPLES[n];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
      sq += v * v;
    }
    min[i] = mn;
    max[i] = mx;
    rms[i] = Math.sqrt(sq / (b - a));
  }
  return { min, max, rms };
}

function maxDiff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let m = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
}

interface Tracker {
  errors: string[];
  external: string[];
}

function track(page: Page): Tracker {
  const t: Tracker = { errors: [], external: [] };
  page.on('console', (m) => {
    if (m.type() === 'error') t.errors.push(m.text());
  });
  page.on('pageerror', (e) => t.errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith('http://127.0.0.1:4177') && !u.startsWith('data:') && !u.startsWith('blob:')) t.external.push(u);
  });
  page.on('requestfailed', (r) => t.errors.push(`requestfailed: ${r.url()}`));
  return t;
}

async function open(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForSelector('html[data-ready="1"]', { timeout: 20_000 });
}

interface State {
  time: number;
  playing: boolean;
  loopEnabled: boolean;
  loop: [number, number] | null;
  zoom: [number, number];
  markers: number[];
  spectrumFrame: number;
  spectrogramCols: number;
  rafActive: boolean;
  reducedMotion: boolean;
  clock: string;
  audioNow: number | null;
  audioStartCtx: number;
  audioStartOffset: number;
  audioState: string | null;
  hoverCol: number | null;
}

const state = (page: Page): Promise<State> => page.evaluate(() => (window as unknown as { __wavem: { getState(): State } }).__wavem.getState());

function fmtTime(t: number): string {
  const ms = Math.max(0, Math.round(t * 1000));
  const m = Math.floor(ms / 60000);
  const sec = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

// 视图几何（与 src/svg/*View.ts 常量一致）
const WF = { W: 1000, H: 300, X0: 56, X1: 988 };
const OV = { W: 1000, H: 96, X0: 14, X1: 986, Y: 44 };

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
function wfPoint(box: Box, t: number, z0 = 0, z1 = 12): { x: number; y: number } {
  const vx = WF.X0 + ((t - z0) / (z1 - z0)) * (WF.X1 - WF.X0);
  return { x: box.left + (vx / WF.W) * box.width, y: box.top + 0.5 * box.height };
}
function ovPoint(box: Box, t: number): { x: number; y: number } {
  const vx = OV.X0 + (t / 12) * (OV.X1 - OV.X0);
  return { x: box.left + (vx / OV.W) * box.width, y: box.top + (OV.Y / OV.H) * box.height };
}

test('01 首屏：四联 SVG 一次渲染完成、初始读数正确、无外链无报错无横向溢出', async ({ page }) => {
  const tr = track(page);
  await open(page);
  await expect(page).toHaveTitle(/声纹织锦 WaveLoom/);
  const info = await page.evaluate(() => {
    const w = (window as any).__wavem;
    const peak = document.querySelector('[data-testid="wf-peak"]')!;
    const cells = document.querySelectorAll('[data-testid="sg-cell"]');
    const cols = new Set<number>();
    cells.forEach((c) => cols.add(Number(c.getAttribute('data-col'))));
    return {
      version: w.version,
      topicId: w.topicId,
      sr: w.sampleRate,
      samples: w.samples,
      duration: w.duration,
      columns: w.columns,
      bands: w.bands,
      liveFrames: w.liveFrames,
      spectroCols: w.spectroCols,
      computeMs: w.stats.computeMs,
      peakD: peak.getAttribute('d')!.length,
      peakCols: peak.getAttribute('data-columns'),
      hasRms: !!document.querySelector('[data-testid="wf-rms"]')!.getAttribute('d'),
      cellCount: cells.length,
      colCount: cols.size,
      barCount: document.querySelectorAll('[data-testid="sp-bar"]').length,
      specFrame: document.getElementById('spectrum')!.getAttribute('data-frame'),
      ticks: w.getTicks().map((t: { label: string }) => t.label),
      hudTime: document.getElementById('hud-time')!.textContent,
      hudRange: document.getElementById('hud-range')!.textContent,
      hudCursor: document.getElementById('hud-cursor')!.textContent,
      hudMarkers: document.getElementById('hud-markers')!.textContent,
      hudState: document.getElementById('hud-state')!.textContent,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(info.version).toBe('1.0');
  expect(info.topicId).toBe('WaveLoom-SVGAudio-v1');
  expect(info.sr).toBe(44100);
  expect(info.samples).toBe(529200);
  expect(info.duration).toBe(12);
  expect(info.columns).toBe(800);
  expect(info.bands).toBe(64);
  expect(info.liveFrames).toBe(1032);
  expect(info.spectroCols).toBe(258);
  expect(info.peakD).toBeGreaterThan(10_000);
  expect(info.peakCols).toBe('800');
  expect(info.hasRms).toBe(true);
  expect(info.cellCount).toBe(16512);
  expect(info.colCount).toBe(258);
  expect(info.barCount).toBe(64);
  expect(info.specFrame).toBe('0');
  expect(info.ticks).toEqual(['0', '2', '4', '6', '8', '10', '12']);
  expect(info.hudTime).toBe('00:00.000');
  expect(info.hudRange).toContain('0.000 – 12.000');
  expect(info.hudCursor).toBe('—');
  expect(info.hudMarkers).toBe('0');
  expect(info.hudState).toBe('已暂停');
  expect(info.overflowX).toBe(0);

  // 轴标与刻度文字（V-04）：振幅五条参考线文字、频谱 5 条 dB 线 + 9 个频率标、声谱 8 个频率标 + 7 个时间标
  const axes = await page.evaluate(() => {
    const texts = (sel: string) => Array.from(document.querySelectorAll(sel)).map((e) => (e.textContent ?? '').trim());
    const pairs = (sel: string) =>
      Array.from(document.querySelectorAll(sel)).map((e) => ({
        label: (e.textContent ?? '').trim(),
        x: Number(e.getAttribute('x')),
        y: Number(e.getAttribute('y')),
      }));
    return {
      wfAmp: texts('#waveform .wf-amp-label'),
      spDb: texts('#spectrum .sp-db-label'),
      spFreq: pairs('#spectrum .sp-freq-label'),
      sgFreq: pairs('#spectrogram .sg-freq-label'),
      sgTime: texts('#spectrogram .sg-time-label'),
    };
  });
  expect(axes.wfAmp).toEqual(['+1.0', '+0.5', '0', '−0.5', '−1.0']);
  expect(axes.spDb).toEqual(['0 dB', '−18', '−36', '−54', '−72']);
  expect(axes.spFreq.map((p) => p.label)).toEqual(['40', '100', '250', '500', '1k', '2k', '4k', '8k', '16k']);
  for (let i = 0; i < axes.spFreq.length; i++) {
    const p = axes.spFreq[i];
    expect(p.x).toBeGreaterThanOrEqual(56);
    expect(p.x).toBeLessThanOrEqual(986);
    expect(p.y).toBeGreaterThan(252);
    expect(p.y).toBeLessThan(300);
    if (i > 0) expect(p.x).toBeGreaterThan(axes.spFreq[i - 1].x);
  }
  // 16 kHz 必须落最高带（band 63）的中心
  expect(Math.abs(axes.spFreq[8].x - (56 + 63.5 * ((986 - 56) / 64)))).toBeLessThan(0.05);
  expect(axes.sgFreq.map((p) => p.label)).toEqual(['100 Hz', '250 Hz', '500 Hz', '1 kHz', '2 kHz', '4 kHz', '8 kHz', '16 kHz']);
  for (let i = 0; i < axes.sgFreq.length; i++) {
    const p = axes.sgFreq[i];
    expect(p.x).toBeGreaterThan(914);
    expect(p.x).toBeLessThan(1000);
    expect(p.y).toBeGreaterThanOrEqual(16);
    expect(p.y).toBeLessThanOrEqual(252);
    if (i > 0) expect(p.y).toBeLessThan(axes.sgFreq[i - 1].y);
  }
  // 最高频标（16 kHz）位于最高带 band 63 的中心：y = SG_Y1 − (63 + 0.5)·cellH + 3.5
  expect(Math.abs(axes.sgFreq[7].y - (252 - 63.5 * ((252 - 16) / 64) + 3.5))).toBeLessThan(0.1);
  expect(axes.sgFreq[7].y).toBeLessThan(axes.sgFreq[0].y);
  expect(axes.sgTime).toEqual(['0 s', '2 s', '4 s', '6 s', '8 s', '10 s', '12 s']);

  await page.screenshot({ path: resolve(SCREENS, 'initial-desktop-1280.png'), fullPage: true });
  expect(tr.external).toEqual([]);
  expect(tr.errors).toEqual([]);
});

test('02 数值对账：浏览器内包络 / live 频带 / 声谱矩阵 / 首帧频谱柱与独立金值一致', async ({ page }) => {
  const tr = track(page);
  await open(page);

  const env = await page.evaluate(() => (window as any).__wavem.getEnvelope());
  expect(env.columns).toBe(800);
  expect(maxDiff(env.min, GOLDEN.envelope.min)).toBeLessThan(1e-9);
  expect(maxDiff(env.max, GOLDEN.envelope.max)).toBeLessThan(1e-9);
  expect(maxDiff(env.rms, GOLDEN.envelope.rms)).toBeLessThan(1e-9);

  for (const row of GOLDEN.liveBands.rows as { frame: number; v: number[] }[]) {
    const got = await page.evaluate((f) => (window as any).__wavem.getLiveBands(f), row.frame);
    expect(got.frame).toBe(row.frame);
    expect(got.values.length).toBe(64);
    expect(maxDiff(got.values, row.v)).toBeLessThan(1e-4);
  }

  const sg = await page.evaluate(() => (window as any).__wavem.getSpectrogram());
  expect(sg.cols).toBe(258);
  expect(sg.bands).toBe(64);
  expect(sg.values.length).toBe(16512);
  let worst = 0;
  let worstAt = -1;
  for (let c = 0; c < 258; c++) {
    for (let b = 0; b < 64; b++) {
      const d = Math.abs(sg.values[c * 64 + b] - GOLDEN.spectrogram.v[c][b]);
      if (d > worst) {
        worst = d;
        worstAt = c * 64 + b;
      }
    }
  }
  expect(worst, `worst at ${worstAt}`).toBeLessThan(1e-4);

  // 首帧（t=0）频谱柱：data-v 与金值 row0 一致，柱高 = max(2, v·234)
  const bars = await page.$$eval('[data-testid="sp-bar"]', (els) =>
    els.map((e) => ({
      b: Number(e.getAttribute('data-band')),
      v: Number(e.getAttribute('data-v')),
      y: Number(e.getAttribute('y')),
      h: Number(e.getAttribute('height')),
      fill: e.getAttribute('fill') || '',
    }))
  );
  expect(bars.length).toBe(64);
  const row0 = GOLDEN.liveBands.rows[0].v as number[];
  for (let b = 0; b < 64; b++) {
    expect(bars[b].b).toBe(b);
    expect(Math.abs(bars[b].v - row0[b])).toBeLessThan(1e-3);
    const expectH = Math.max(2, row0[b] * 234);
    expect(Math.abs(bars[b].h - expectH)).toBeLessThan(0.05);
    expect(Math.abs(bars[b].y + bars[b].h - 252)).toBeLessThan(0.05);
    expect(bars[b].fill).toMatch(/^#[0-9a-f]{6}$/);
  }
  expect(tr.errors).toEqual([]);
});

test('03 播放 / 暂停：播放头与读数推进、暂停后冻结、音画同步或时钟兜底', async ({ page }) => {
  const tr = track(page);
  await open(page);
  const btn = page.locator('[data-testid="btn-play"]');
  await expect(btn).toHaveText('▶ 播放');
  await btn.click();
  await expect(btn).toHaveText('⏸ 暂停');
  await expect(btn).toHaveAttribute('data-state', 'playing');
  await expect(page.locator('body')).toHaveAttribute('data-playing', 'true');
  await page.waitForTimeout(800);
  const s1 = await state(page);
  expect(s1.playing).toBe(true);
  expect(s1.rafActive).toBe(true);
  expect(s1.time).toBeGreaterThan(0.3);
  if (s1.clock === 'ctx') {
    // 有音频设备：播放头时间必须与 AudioContext.currentTime 推算值相差 < 50 ms
    const expectT = s1.audioStartOffset + ((s1.audioNow as number) - s1.audioStartCtx);
    expect(Math.abs(s1.time - expectT)).toBeLessThan(0.05);
  } else {
    expect(s1.clock).toBe('perf-fallback'); // 无输出设备的无头环境：墙上时钟兜底
  }
  const timeText = await page.textContent('[data-testid="hud-time"]');
  expect(timeText).not.toBe('00:00.000');
  expect(await page.textContent('[data-testid="hud-state"]')).toBe('播放中');
  const wfTime = Number(await page.getAttribute('[data-testid="waveform"]', 'data-time'));
  expect(Math.abs(wfTime - s1.time)).toBeLessThan(0.08);
  const playheadX = Number(await page.getAttribute('[data-testid="wf-playhead"]', 'x1'));
  expect(playheadX).toBeGreaterThan(WF.X0 + 10);

  await btn.click();
  await expect(btn).toHaveText('▶ 播放');
  await page.waitForTimeout(120);
  const p1 = await state(page);
  await page.waitForTimeout(350);
  const p2 = await state(page);
  expect(p2.playing).toBe(false);
  expect(p2.rafActive).toBe(false);
  expect(p2.time).toBe(p1.time);
  expect(p2.time).toBeGreaterThan(0.3);
  expect(await page.textContent('[data-testid="hud-state"]')).toBe('已暂停');
  await page.screenshot({ path: resolve(SCREENS, 'playback-paused.png'), fullPage: true });
  expect(tr.errors).toEqual([]);
});

test('04 键盘：空格播停、方向键 ±0.1 s、Shift ±1 s、Home/End、播到末尾自动停止并可重播', async ({ page }) => {
  const tr = track(page);
  await open(page);
  const kb = page.keyboard;

  await kb.press('Space');
  expect((await state(page)).playing).toBe(true);
  await page.waitForTimeout(150);
  await kb.press('Space');
  const afterPause = await state(page);
  expect(afterPause.playing).toBe(false);

  await kb.press('Home');
  expect((await state(page)).time).toBe(0);
  await kb.press('ArrowRight');
  await kb.press('ArrowRight');
  await kb.press('ArrowRight');
  let s = await state(page);
  expect(s.time).toBeCloseTo(0.3, 9);
  expect(await page.textContent('[data-testid="hud-time"]')).toBe('00:00.300');
  await kb.press('ArrowLeft');
  expect((await state(page)).time).toBeCloseTo(0.2, 9);
  await kb.press('Shift+ArrowRight');
  expect((await state(page)).time).toBeCloseTo(1.2, 9);
  await kb.press('Shift+ArrowLeft');
  expect((await state(page)).time).toBeCloseTo(0.2, 9);
  await kb.press('End');
  expect((await state(page)).time).toBe(12);
  expect(await page.textContent('[data-testid="hud-time"]')).toBe('00:12.000');

  // 从 11.9 s 起播，~0.1 s 后应自动到达末尾并停止
  await kb.press('ArrowLeft');
  expect((await state(page)).time).toBeCloseTo(11.9, 9);
  await kb.press('Space');
  await page.waitForTimeout(700);
  s = await state(page);
  expect(s.playing).toBe(false);
  expect(s.time).toBe(12);
  expect(s.rafActive).toBe(false);
  await expect(page.locator('[data-testid="btn-play"]')).toHaveText('▶ 播放');
  expect(await page.textContent('[data-testid="hud-time"]')).toBe('00:12.000');
  expect(await page.textContent('[data-testid="sr-status"]')).toContain('播放结束');

  // 末尾再按空格：从 0 重新播放
  await kb.press('Space');
  await page.waitForTimeout(200);
  s = await state(page);
  expect(s.playing).toBe(true);
  expect(s.time).toBeLessThan(0.5);
  await kb.press('Space');
  expect((await state(page)).playing).toBe(false);
  expect(tr.errors).toEqual([]);
});

test('05 悬停读数与点击定位：读数与金值列 RMS 一致、单击波形移动播放头', async ({ page }) => {
  const tr = track(page);
  await open(page);
  const box = await page.evaluate(() => (window as any).__wavem.waveformBox());
  const p3 = wfPoint(box, 3.0);
  await page.mouse.move(p3.x, p3.y);
  await expect(page.locator('[data-testid="wf-hover"]')).toHaveAttribute('visibility', 'visible');
  const readout = (await page.textContent('[data-testid="hud-cursor"]')) as string;
  const m = readout.match(/^([\d.]+) s · min (-?[\d.]+) max (-?[\d.]+) · rms ([\d.]+)$/);
  expect(m, readout).not.toBeNull();
  const tRead = parseFloat(m![1]);
  const rmsRead = parseFloat(m![4]);
  expect(tRead).toBeGreaterThan(2.96);
  expect(tRead).toBeLessThan(3.04);
  // 悬停列落在 200 附近：rms 读数应等于金值第 199/200/201 列之一（四舍五入到 0.001）
  const cands = [199, 200, 201].map((i) => Number(GOLDEN.envelope.rms[i].toFixed(3)));
  expect(cands.some((c) => Math.abs(c - rmsRead) < 1e-9)).toBe(true);
  const col = await page.evaluate(() => (window as any).__wavem.getState().hoverCol);
  expect([199, 200]).toContain(col);

  // 点击 6.0 s 处
  const p6 = wfPoint(box, 6.0);
  await page.mouse.click(p6.x, p6.y);
  const s = await state(page);
  expect(s.time).toBeGreaterThan(5.92);
  expect(s.time).toBeLessThan(6.08);
  expect(s.playing).toBe(false);
  expect(await page.getAttribute('[data-testid="waveform"]', 'data-time')).toBe(s.time.toFixed(3));
  expect(await page.textContent('[data-testid="hud-time"]')).toBe(fmtTime(s.time));

  // 移出后读数复位
  await page.mouse.move(4, 4);
  expect(await page.textContent('[data-testid="hud-cursor"]')).toBe('—');
  await expect(page.locator('[data-testid="wf-hover"]')).toHaveAttribute('visibility', 'hidden');
  expect(tr.errors).toEqual([]);
});

test('06 框选缩放：3–9 s 选区、刻度 1-2-5 重算、800 列包络按子区间重采样、把手拖拽与复位', async ({ page }) => {
  const tr = track(page);
  await open(page);
  const ovBox = await page.evaluate(() => (window as any).__wavem.overviewBox());
  const a = ovPoint(ovBox, 3.0);
  const b = ovPoint(ovBox, 9.0);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, a.y, { steps: 6 });
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();

  let s = await state(page);
  expect(s.zoom[0]).toBeGreaterThan(2.93);
  expect(s.zoom[0]).toBeLessThan(3.07);
  expect(s.zoom[1]).toBeGreaterThan(8.93);
  expect(s.zoom[1]).toBeLessThan(9.07);
  const [z0, z1] = s.zoom;

  // 刻度：全段步长 2 → 缩放后步长 1
  const ticks = await page.evaluate(() => (window as any).__wavem.getTicks());
  expect(ticks.length).toBeGreaterThanOrEqual(5);
  expect(ticks.length).toBeLessThanOrEqual(8);
  for (let i = 0; i < ticks.length; i++) {
    expect(ticks[i].label).toMatch(/^\d+$/);
    expect(ticks[i].t).toBeGreaterThanOrEqual(z0 - 1e-6);
    expect(ticks[i].t).toBeLessThanOrEqual(z1 + 1e-6);
    if (i > 0) expect(ticks[i].t - ticks[i - 1].t).toBeCloseTo(1, 9);
  }

  // 包络重采样：页面当前 800 列 === Node 端对 [round(z0·sr), round(z1·sr)) 子区间的独立重算
  const env = await page.evaluate(() => (window as any).__wavem.getEnvelope());
  expect(env.columns).toBe(800);
  expect(env.a).toBe(z0);
  expect(env.b).toBe(z1);
  const exp = expectedColumns(Math.round(z0 * SR), Math.round(z1 * SR), 800);
  expect(maxDiff(env.min, exp.min)).toBeLessThan(1e-9);
  expect(maxDiff(env.max, exp.max)).toBeLessThan(1e-9);
  expect(maxDiff(env.rms, exp.rms)).toBeLessThan(1e-9);
  expect(env.max[0]).not.toBe(GOLDEN.envelope.max[0]);

  // 读数、选区遮罩与样式
  const hudRange = (await page.textContent('[data-testid="hud-range"]')) as string;
  expect(hudRange.startsWith(`${z0.toFixed(3)} – ${z1.toFixed(3)} s`)).toBe(true);
  const sel = page.locator('[data-testid="ov-selection"]');
  expect(await sel.getAttribute('data-range')).toBe(`${z0.toFixed(3)}-${z1.toFixed(3)}`);
  expect(Number(await page.getAttribute('[data-testid="ov-dim-left"]', 'width'))).toBeGreaterThan(100);
  expect(Number(await page.getAttribute('[data-testid="ov-dim-right"]', 'width'))).toBeGreaterThan(100);
  expect(await page.getAttribute('[data-testid="overview"]', 'class')).toContain('is-zoomed');
  await expect(page.locator('[data-testid="btn-reset-zoom"]')).toBeEnabled();
  // 主波形刻度文字不再是 2 s 步长
  const tickTexts = await page.locator('.wf-tick-label').allTextContents();
  expect(tickTexts.some((t) => /^\d s$/.test(t))).toBe(true);
  await page.screenshot({ path: resolve(SCREENS, 'zoomed-3-9s.png'), fullPage: true });

  // 拖右把手向左 2 s
  const hr = await page.locator('[data-testid="ov-handle-right"]').boundingBox();
  expect(hr).not.toBeNull();
  const cxp = hr!.x + hr!.width / 2;
  const cyp = hr!.y + hr!.height / 2;
  const dx2s = ((2.0 / 12) * (OV.X1 - OV.X0) * ovBox.width) / OV.W;
  await page.mouse.move(cxp, cyp);
  await page.mouse.down();
  await page.mouse.move(cxp - dx2s / 2, cyp, { steps: 5 });
  await page.mouse.move(cxp - dx2s, cyp, { steps: 5 });
  await page.mouse.up();
  s = await state(page);
  expect(s.zoom[0]).toBeCloseTo(z0, 1);
  expect(Math.abs(s.zoom[1] - (z1 - 2))).toBeLessThan(0.15);
  expect(s.zoom[1] - s.zoom[0]).toBeGreaterThan(3.5);

  // 复位
  await page.locator('[data-testid="btn-reset-zoom"]').click();
  s = await state(page);
  expect(s.zoom).toEqual([0, 12]);
  const ticksFull = await page.evaluate(() => (window as any).__wavem.getTicks());
  expect(ticksFull.map((t: { label: string }) => t.label)).toEqual(['0', '2', '4', '6', '8', '10', '12']);
  await expect(page.locator('[data-testid="btn-reset-zoom"]')).toBeDisabled();
  expect(await page.getAttribute('[data-testid="overview"]', 'class')).not.toContain('is-zoomed');
  const envBack = await page.evaluate(() => (window as any).__wavem.getEnvelope());
  expect(maxDiff(envBack.max, GOLDEN.envelope.max)).toBeLessThan(1e-9);
  expect(await page.getAttribute('[data-testid="ov-dim-left"]', 'width')).toBe('0');
  expect(await page.textContent('[data-testid="sr-status"]')).toContain('缩放已复位');
  expect(tr.errors).toEqual([]);
});

test('07 标记与循环：M 加标记、L 开循环、播放到区间末端回绕、Delete 删最近、清空', async ({ page }) => {
  const tr = track(page);
  await open(page);
  const kb = page.keyboard;
  await kb.press('Home');
  for (let i = 0; i < 10; i++) await kb.press('ArrowRight');
  await kb.press('m');
  let s = await state(page);
  expect(s.markers.length).toBe(1);
  expect(s.markers[0]).toBeCloseTo(1.0, 6);
  expect((await page.textContent('[data-testid="hud-markers"]'))!.startsWith('1（')).toBe(true);
  await expect(page.locator('[data-testid="wf-markers"] line')).toHaveCount(1);
  await expect(page.locator('.ov-marker')).toHaveCount(1);
  expect(await page.textContent('[data-testid="sr-status"]')).toContain('已添加标记 M1');

  await kb.press('ArrowRight');
  await kb.press('ArrowRight');
  await kb.press('m');
  s = await state(page);
  expect(s.markers.length).toBe(2);
  expect(s.markers[1]).toBeCloseTo(1.2, 6);
  await expect(page.locator('[data-testid="wf-markers"] line')).toHaveCount(2);
  await expect(page.locator('.ov-marker')).toHaveCount(2);

  // 循环未开：无回绕语义
  expect(s.loopEnabled).toBe(false);
  await kb.press('l');
  s = await state(page);
  expect(s.loopEnabled).toBe(true);
  expect(s.loop).not.toBeNull();
  expect(s.loop![0]).toBeCloseTo(1.0, 6);
  expect(s.loop![1]).toBeCloseTo(1.2, 6);
  const loopBtn = page.locator('[data-testid="btn-loop"]');
  await expect(loopBtn).toHaveText('⟲ 循环：开');
  await expect(loopBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-testid="wf-loop"]')).toHaveAttribute('visibility', 'visible');
  expect(Number(await page.getAttribute('[data-testid="wf-loop"]', 'width'))).toBeGreaterThan(5);
  expect(await page.textContent('[data-testid="hud-state"]')).toContain('循环 1.00–1.20 s');
  await page.screenshot({ path: resolve(SCREENS, 'markers-loop.png'), fullPage: true });

  // 在 1.05 s 起播 0.45 s（0.2 s 区间 → 至少绕回一圈），时间必须始终落在 [1.0, 1.2)
  const box = await page.evaluate(() => (window as any).__wavem.waveformBox());
  const p = wfPoint(box, 1.05);
  await page.mouse.click(p.x, p.y);
  s = await state(page);
  expect(s.time).toBeGreaterThan(1.0);
  expect(s.time).toBeLessThan(1.1);
  await kb.press('Space');
  const samples: number[] = [];
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(90);
    const st = await state(page);
    samples.push(st.time);
    expect(st.playing).toBe(true);
  }
  for (const t of samples) {
    expect(t).toBeGreaterThanOrEqual(0.999);
    expect(t).toBeLessThan(1.201);
  }
  expect(samples[samples.length - 1]).not.toBe(samples[0]); // 确实在区间内运动（回绕）
  await kb.press('Space');
  expect((await state(page)).playing).toBe(false);

  // Delete 删除离播放头最近的标记：先单击波形定位到 1.15 s（离 1.2 仅 0.05 s，离 1.0 有 0.15 s）
  const p115 = wfPoint(box, 1.15);
  await page.mouse.click(p115.x, p115.y);
  const beforeDel = (await state(page)).time;
  expect(beforeDel).toBeGreaterThan(1.11);
  expect(beforeDel).toBeLessThan(1.19);
  await kb.press('Delete');
  s = await state(page);
  expect(s.markers.length).toBe(1);
  expect(s.markers[0]).toBeCloseTo(1.0, 6);
  expect(s.loop).toBeNull();
  expect(await page.textContent('[data-testid="sr-status"]')).toContain('已删除');
  await expect(page.locator('[data-testid="wf-loop"]')).toHaveAttribute('visibility', 'hidden');

  // 清空
  const clearBtn = page.locator('[data-testid="btn-clear-markers"]');
  await expect(clearBtn).toBeEnabled();
  await clearBtn.click();
  s = await state(page);
  expect(s.markers).toEqual([]);
  await expect(clearBtn).toBeDisabled();
  await expect(page.locator('.ov-marker')).toHaveCount(0);
  await kb.press('l');
  s = await state(page);
  expect(s.loopEnabled).toBe(false);
  await expect(loopBtn).toHaveAttribute('aria-pressed', 'false');
  expect(await page.textContent('[data-testid="sr-status"]')).toContain('循环关闭');
  expect(tr.errors).toEqual([]);
});

test('08 频谱柱与声谱联动：播放头 1.4 s → live 帧 120，柱值与金值逐带一致、竖线定位正确', async ({ page }) => {
  const tr = track(page);
  await open(page);
  const kb = page.keyboard;
  await kb.press('Home');
  for (let i = 0; i < 14; i++) await kb.press('ArrowRight');
  const s = await state(page);
  expect(s.time).toBeCloseTo(1.4, 9);
  expect(s.spectrumFrame).toBe(120);
  await expect(page.locator('#spectrum')).toHaveAttribute('data-frame', '120');

  const row = GOLDEN.liveBands.rows.find((r: { frame: number }) => r.frame === 120)!;
  const bars = await page.$$eval('[data-testid="sp-bar"]', (els) =>
    els.map((e) => ({
      v: Number(e.getAttribute('data-v')),
      y: Number(e.getAttribute('y')),
      h: Number(e.getAttribute('height')),
      fill: e.getAttribute('fill') || '',
    }))
  );
  expect(bars.length).toBe(64);
  for (let b = 0; b < 64; b++) {
    expect(Math.abs(bars[b].v - row.v[b])).toBeLessThan(1e-3);
    expect(Math.abs(bars[b].h - Math.max(2, row.v[b] * 234))).toBeLessThan(0.06);
  }
  // 颜色 = colorFor(v)
  for (const b of [0, 13, 31, 47, 63]) {
    const expectFill = await page.evaluate((v) => (window as any).__wavem.colorFor(v), bars[b].v);
    expect(bars[b].fill).toBe(expectFill);
  }
  const maxH = Math.max(...bars.map((b) => b.h));
  expect(maxH).toBeGreaterThan(120); // 低频主能量柱
  expect(bars[63].h).toBeLessThan(60); // 最高频带弱
  expect(bars[0].h).toBeGreaterThan(80); // 基频与低音

  // 声谱竖线与波形播放头位置
  const sgX = Number(await page.getAttribute('[data-testid="sg-playhead"]', 'x1'));
  const expectSg = 56 + (1.4 / 12) * (914 - 56);
  expect(Math.abs(sgX - expectSg)).toBeLessThan(0.4);
  const wfX = Number(await page.getAttribute('[data-testid="wf-playhead"]', 'x1'));
  const expectWf = WF.X0 + (1.4 / 12) * (WF.X1 - WF.X0);
  expect(Math.abs(wfX - expectWf)).toBeLessThan(0.5);
  expect(await page.getAttribute('[data-testid="waveform"]', 'data-time')).toBe('1.400');
  await page.screenshot({ path: resolve(SCREENS, 'spectrum-frame120.png'), fullPage: true });
  expect(tr.errors).toEqual([]);
});

test('09 播放时频谱柱与三处播放头同步推进', async ({ page }) => {
  const tr = track(page);
  await open(page);
  const vals = async (): Promise<number[]> => page.$$eval('[data-testid="sp-bar"]', (els) => els.map((e) => Number(e.getAttribute('data-v'))));
  const v0 = await vals();
  await page.locator('[data-testid="btn-play"]').click();
  await page.waitForTimeout(900);
  const s = await state(page);
  expect(s.playing).toBe(true);
  expect(s.spectrumFrame).toBeGreaterThan(25);
  const v1 = await vals();
  expect(v1).not.toEqual(v0);
  const atomic = await page.evaluate(() => ({
    frameAttr: document.getElementById('spectrum')!.getAttribute('data-frame'),
    stateFrame: String((window as any).__wavem.getState().spectrumFrame),
  }));
  expect(atomic.frameAttr).toBe(atomic.stateFrame);
  const sgX = Number(await page.getAttribute('[data-testid="sg-playhead"]', 'x1'));
  expect(sgX).toBeGreaterThan(56 + 10);
  const wfX = Number(await page.getAttribute('[data-testid="wf-playhead"]', 'x1'));
  expect(wfX).toBeGreaterThan(WF.X0 + 15);
  const ovX = Number(await page.getAttribute('[data-testid="ov-playhead"]', 'x1'));
  expect(ovX).toBeGreaterThan(OV.X0 + 15);
  await page.locator('[data-testid="btn-play"]').click();
  const p = await state(page);
  expect(p.playing).toBe(false);
  expect(tr.errors).toEqual([]);
});

test('10 prefers-reduced-motion：不启动 rAF、播放头 4 Hz 离散刷新、过渡全部取消', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const tr = track(page);
  await open(page);
  const s0 = await state(page);
  expect(s0.reducedMotion).toBe(true);
  expect(await page.getAttribute('html', 'data-reduced-motion')).toBe('1');
  const td = await page.evaluate(() => {
    const cs = getComputedStyle(document.getElementById('btn-play')!);
    const more = getComputedStyle(document.getElementById('waveform')!);
    return { btn: cs.transitionDuration, wf: more.transitionDuration };
  });
  expect(td.btn.split(',').every((x) => x.trim() === '0s')).toBe(true);
  expect(td.wf.split(',').every((x) => x.trim() === '0s')).toBe(true);

  await page.locator('[data-testid="btn-play"]').click();
  await page.waitForTimeout(200);
  const s1 = await state(page);
  expect(s1.playing).toBe(true);
  expect(s1.rafActive).toBe(false); // 从未启动 rAF 循环
  await page.waitForTimeout(700);
  const s2 = await state(page);
  expect(s2.playing).toBe(true);
  expect(s2.rafActive).toBe(false);
  expect(s2.time).toBeGreaterThan(0.3);
  await page.locator('[data-testid="btn-play"]').click();
  const s3 = await state(page);
  expect(s3.playing).toBe(false);
  expect(s3.rafActive).toBe(false);
  expect(tr.errors).toEqual([]);
  await ctx.close();
});

test('11 可访问性与控件三态：焦点环 3px 琥珀青、hover 变色、disabled 0.42/not-allowed、aria-live 播报', async ({ page }) => {
  const tr = track(page);
  await open(page);
  // 初始禁用态：清除标记 / 复位缩放
  const dis = await page.evaluate(() => {
    const ids = ['btn-reset-zoom', 'btn-clear-markers'];
    return ids.map((id) => {
      const b = document.getElementById(id) as HTMLButtonElement;
      const cs = getComputedStyle(b);
      return { id, disabled: b.disabled, opacity: cs.opacity, cursor: cs.cursor };
    });
  });
  for (const d of dis) {
    expect(d.disabled).toBe(true);
    expect(d.opacity).toBe('0.42');
    expect(d.cursor).toBe('not-allowed');
  }
  // hover 态：背景变化且指针为手型（.btn:hover:not(:disabled)）
  const loopBtn = page.locator('[data-testid="btn-loop"]');
  const before = await loopBtn.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, img: cs.backgroundImage };
  });
  await loopBtn.hover();
  const after = await loopBtn.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, img: cs.backgroundImage, cursor: cs.cursor };
  });
  expect(after.bg !== before.bg || after.img !== before.img).toBe(true);
  expect(after.cursor).toBe('pointer');

  // 键盘 Tab：先到跳过链接，再到播放按钮，均出现 3px 焦点环
  await page.locator('body').click({ position: { x: 2, y: 2 } });
  await page.keyboard.press('Tab');
  const f1 = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { cls: el.className, outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}` };
  });
  expect(String(f1.cls)).toContain('skip-link');
  expect(f1.outline).toBe('solid 3px rgb(127, 231, 220)');
  await page.keyboard.press('Tab');
  const f2 = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { id: el.id, outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, offset: cs.outlineOffset };
  });
  expect(f2.id).toBe('btn-play');
  expect(f2.outline).toBe('solid 3px rgb(127, 231, 220)');
  expect(f2.offset).toBe('2px');

  // 语义：lang / h1 / aria-live / 画布 aria-label
  const sem = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    h1: document.querySelector('h1')!.textContent,
    live: document.getElementById('sr-status')!.getAttribute('role') + '/' + document.getElementById('sr-status')!.getAttribute('aria-live'),
    waveLabel: document.querySelector('[data-testid="waveform"]')!.getAttribute('aria-label'),
    skipHref: document.querySelector('.skip-link')!.getAttribute('href'),
  }));
  expect(sem.lang).toBe('zh-CN');
  expect(sem.h1).toContain('声纹织锦 WaveLoom');
  expect(sem.live).toBe('status/polite');
  expect(sem.waveLabel).toContain('播放头 0.000 秒');
  expect(sem.skipHref).toBe('#waveform');

  // 加标记后：实时区播报，清除按钮启用
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('m');
  expect(await page.textContent('[data-testid="sr-status"]')).toContain('已添加标记 M1 于 0.100 秒');
  await expect(page.locator('[data-testid="btn-clear-markers"]')).toBeEnabled();
  const wfLabel = await page.getAttribute('[data-testid="waveform"]', 'aria-label');
  expect(wfLabel).toContain('播放头 0.100 秒');
  expect(tr.errors).toEqual([]);
});

test('12 移动端 390×844：单列堆叠、无横向溢出、触控目标 ≥ 44px、点按可播放', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const tr = track(page);
  await open(page);
  const layout = await page.evaluate(() => {
    const g2 = getComputedStyle(document.querySelector('.grid2')!);
    const hud = getComputedStyle(document.querySelector('.hud')!);
    const btns = Array.from(document.querySelectorAll('.controls .btn')).map((b) => {
      const r = b.getBoundingClientRect();
      return { left: r.left, right: r.right, height: r.height, width: r.width };
    });
    const wf = document.querySelector('[data-testid="waveform"]')!.getBoundingClientRect();
    return {
      cols2: g2.gridTemplateColumns.split(' ').length,
      hudCols: hud.gridTemplateColumns.split(' ').length,
      btns,
      wfW: wf.width,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      innerW: window.innerWidth,
    };
  });
  expect(layout.overflowX).toBeLessThanOrEqual(0);
  expect(layout.innerW).toBe(390);
  expect(layout.cols2).toBe(1);
  expect(layout.hudCols).toBe(2);
  expect(layout.btns.length).toBe(5);
  for (const b of layout.btns) {
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.left).toBeGreaterThanOrEqual(0);
    expect(b.right).toBeLessThanOrEqual(390);
    expect(b.width).toBeGreaterThanOrEqual(44);
  }
  expect(layout.wfW).toBeLessThanOrEqual(390);
  expect(layout.wfW).toBeGreaterThan(330);

  const play = page.locator('[data-testid="btn-play"]');
  await play.tap();
  await expect(play).toHaveAttribute('data-state', 'playing');
  await page.waitForTimeout(900);
  const s = await state(page);
  expect(s.playing).toBe(true);
  expect(s.time).toBeGreaterThan(0.25);
  expect(s.rafActive).toBe(true);
  await play.tap();
  expect((await state(page)).playing).toBe(false);
  await page.screenshot({ path: resolve(SCREENS, 'mobile-390.png'), fullPage: true });
  expect(tr.errors).toEqual([]);
  await ctx.close();
});
