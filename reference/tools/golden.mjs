// tools/golden.mjs —— 独立金值生成 / 校验器（仅 Node 标准库；不 import 任何 src 代码）
// 与 reference/src 的实现路径完全独立：这里用最朴素的 O(N²) 定义式 DFT（逐 k 累加 cos/sin），
// 优点是「按公式直译、不与被测实现共享任何优化或数据结构」，用来给 src/dsp/fft.ts 的 radix-2 FFT 对拍。
//
// 用法：
//   node tools/golden.mjs            重算并写出 ../inputs/pcm-golden.json（打印摘要）
//   node tools/golden.mjs --verify   重算并与已提交的 pcm-golden.json 逐项比对（误差超过阈值则退出码 1）
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const WAV_PATH = resolve(HERE, '../../inputs/sample.wav');
const GOLDEN_PATH = resolve(HERE, '../../inputs/pcm-golden.json');

// ---------- 契约常量（与 inputs/rules.md §2 一致） ----------
export const FFT_N = 1024;
export const SPECTRO_HOP = 2048;
export const LIVE_HOP = 512;
export const BANDS = 64;
export const F_MIN = 40;
export const F_MAX = 16000;
export const DB_FLOOR = -72;
export const ENV_COLS = 800;
export const RMS_FRAME = 2048;
export const RMS_HOP = 512;
export const LIVE_FRAME_SAMPLES = [0, 120, 300, 600, 900, 1031];
export const FFT_FRAME_INDEX = 120; // offset = 120 * 512 = 61440

const r9 = (x) => Math.round(x * 1e9) / 1e9;
const r6 = (x) => Math.round(x * 1e6) / 1e6;

// ---------- WAV 解析（PCM16 单声道） ----------
export function parseWav(buf) {
  const tag = buf.toString('ascii', 0, 4);
  const wave = buf.toString('ascii', 8, 12);
  if (tag !== 'RIFF' || wave !== 'WAVE') throw new Error('not RIFF/WAVE');
  let pos = 12;
  let fmt = null;
  let data = null;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ') {
      fmt = {
        format: buf.readUInt16LE(body),
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        byteRate: buf.readUInt32LE(body + 8),
        blockAlign: buf.readUInt16LE(body + 12),
        bits: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      data = buf.subarray(body, body + size);
    }
    pos = body + size + (size % 2);
  }
  if (!fmt || !data) throw new Error('missing fmt/data chunk');
  if (fmt.format !== 1 || fmt.bits !== 16 || fmt.channels !== 1) throw new Error('expect PCM16 mono');
  const n = data.length >> 1;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = data.readInt16LE(i * 2) / 32768;
  return { ...fmt, samples: x, length: n };
}

// ---------- 定义式 DFT ----------
function hann(n) {
  const w = new Float64Array(n);
  let s = 0;
  for (let i = 0; i < n; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    s += w[i];
  }
  return { w, sum: s };
}

// 返回 |X[k]|, k=0..N/2，其中 X[k] = (1/Σw) Σ x[f0+n] w[n] e^{-j2πkn/N}
export function naiveDftMagnitudes(x, f0, n = FFT_N) {
  const { w, sum } = hann(n);
  const re = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = x[f0 + i] * w[i] * (1 / sum);
  const half = (n >> 1) + 1;
  const mag = new Float64Array(half);
  for (let k = 0; k < half; k++) {
    let sr = 0;
    let si = 0;
    const c = (2 * Math.PI * k) / n;
    for (let i = 0; i < n; i++) {
      sr += re[i] * Math.cos(c * i);
      si -= re[i] * Math.sin(c * i);
    }
    mag[k] = Math.hypot(sr, si);
  }
  return mag;
}

// ---------- 频带映射 ----------
export function bandEdges() {
  const e = new Float64Array(BANDS + 1);
  for (let b = 0; b <= BANDS; b++) e[b] = F_MIN * Math.pow(F_MAX / F_MIN, b / BANDS);
  return e;
}

export function bandBins(sr, n = FFT_N) {
  const e = bandEdges();
  const bins = [];
  for (let b = 0; b < BANDS; b++) {
    let lo = Math.floor((e[b] * n) / sr);
    let hi = Math.floor((e[b + 1] * n) / sr);
    lo = Math.max(0, Math.min(n >> 1, lo));
    hi = Math.max(0, Math.min(n >> 1, hi));
    if (hi < lo) hi = lo;
    bins.push([lo, hi]);
  }
  return { edges: e, bins };
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const dbToV = (db) => clamp01((db - DB_FLOOR) / -DB_FLOOR);

export function bandValuesFromMagnitudes(mag, sr) {
  const { bins } = bandBins(sr);
  const out = new Array(BANDS);
  for (let b = 0; b < BANDS; b++) {
    const [lo, hi] = bins[b];
    let p = 0;
    for (let k = lo; k <= hi; k++) p += mag[k] * mag[k];
    p /= hi - lo + 1;
    const db = 10 * Math.log10(p + 1e-12);
    out[b] = dbToV(db);
  }
  return out;
}

// ---------- 主计算 ----------
export function computeGolden(wavBuf) {
  const wav = parseWav(wavBuf);
  const x = wav.samples;
  const L = wav.length;
  const sr = wav.sampleRate;

  // PCM 摘要
  let peak = 0;
  let sumSq = 0;
  let sum = 0;
  for (let i = 0; i < L; i++) {
    const a = Math.abs(x[i]);
    if (a > peak) peak = a;
    sumSq += x[i] * x[i];
    sum += x[i];
  }
  const pcm = {
    peak: r9(peak),
    sum: r9(sum),
    sumSq: r9(sumSq),
    rmsOverall: r9(Math.sqrt(sumSq / L)),
    first8: Array.from(x.subarray(0, 8), r9),
    mid4: Array.from(x.subarray(L >> 1, (L >> 1) + 4), r9),
    last4: Array.from(x.subarray(L - 4), r9),
  };

  // 峰值包络 + 列 RMS（ENV_COLS 列）
  const envMin = new Array(ENV_COLS);
  const envMax = new Array(ENV_COLS);
  const envRms = new Array(ENV_COLS);
  for (let i = 0; i < ENV_COLS; i++) {
    const a = Math.floor((i * L) / ENV_COLS);
    const b = Math.floor(((i + 1) * L) / ENV_COLS);
    let mn = Infinity;
    let mx = -Infinity;
    let sq = 0;
    for (let n = a; n < b; n++) {
      const v = x[n];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
      sq += v * v;
    }
    envMin[i] = r9(mn);
    envMax[i] = r9(mx);
    envRms[i] = r9(Math.sqrt(sq / (b - a)));
  }

  // RMS 帧（2048 / 512）
  const rmsCount = Math.floor((L - RMS_FRAME) / RMS_HOP) + 1;
  const rmsValues = new Array(rmsCount);
  for (let j = 0; j < rmsCount; j++) {
    let sq = 0;
    const a = j * RMS_HOP;
    for (let n = 0; n < RMS_FRAME; n++) sq += x[a + n] * x[a + n];
    rmsValues[j] = r9(Math.sqrt(sq / RMS_FRAME));
  }

  // 单帧 FFT（第 120 帧，offset 61440）
  const fftF0 = FFT_FRAME_INDEX * LIVE_HOP;
  const mag = naiveDftMagnitudes(x, fftF0, FFT_N);
  const fftFrame = {
    n: FFT_N,
    frameIndex: FFT_FRAME_INDEX,
    offset: fftF0,
    window: 'hann-symmetric',
    windowSum: r9(hann(FFT_N).sum),
    magnitudes: Array.from(mag, r9),
  };

  // 频谱柱金值行（live hop 512）
  const liveRows = LIVE_FRAME_SAMPLES.map((f) => ({
    frame: f,
    offset: f * LIVE_HOP,
    v: bandValuesFromMagnitudes(naiveDftMagnitudes(x, f * LIVE_HOP, FFT_N), sr).map(r6),
  }));
  const liveFrames = Math.floor((L - FFT_N) / LIVE_HOP) + 1;

  // 声谱图矩阵（hop 2048，258 列 × 64 频带）
  const cols = Math.floor((L - FFT_N) / SPECTRO_HOP) + 1;
  const rows = [];
  for (let c = 0; c < cols; c++) {
    rows.push(bandValuesFromMagnitudes(naiveDftMagnitudes(x, c * SPECTRO_HOP, FFT_N), sr).map(r6));
  }

  return {
    meta: {
      tool: 'tools/golden.mjs',
      algorithm: 'naive O(N^2) definition DFT (independent of src radix-2 FFT)',
      wav: 'inputs/sample.wav',
      wavSha256: createHash('sha256').update(wavBuf).digest('hex'),
      wavBytes: wavBuf.length,
      sampleRate: sr,
      bits: wav.bits,
      channels: wav.channels,
      samples: L,
      durationSec: L / sr,
      envColumns: ENV_COLS,
      rmsFrame: RMS_FRAME,
      rmsHop: RMS_HOP,
      fftN: FFT_N,
      liveHop: LIVE_HOP,
      liveFrames,
      spectroHop: SPECTRO_HOP,
      spectroCols: cols,
      bands: BANDS,
      fMin: F_MIN,
      fMax: F_MAX,
      dbFloor: DB_FLOOR,
    },
    pcm,
    envelope: { columns: ENV_COLS, min: envMin, max: envMax, rms: envRms },
    rmsFrames: { frame: RMS_FRAME, hop: RMS_HOP, count: rmsCount, values: rmsValues },
    fftFrame,
    liveBands: { fftSize: FFT_N, hop: LIVE_HOP, frames: liveFrames, bands: BANDS, rows: liveRows },
    spectrogram: { fftSize: FFT_N, hop: SPECTRO_HOP, cols, bands: BANDS, v: rows },
  };
}

// ---------- CLI ----------
function maxDiff(a, b) {
  let m = 0;
  let at = -1;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d > m) {
      m = d;
      at = i;
    }
  }
  return { max: m, at, lenA: a.length, lenB: b.length };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const verify = process.argv.includes('--verify');
  const t0 = performance.now();
  const wavBuf = readFileSync(WAV_PATH);
  const fresh = computeGolden(wavBuf);
  const ms = Math.round(performance.now() - t0);
  if (!verify) {
    writeFileSync(GOLDEN_PATH, JSON.stringify(fresh));
    console.log(
      JSON.stringify({
        wrote: GOLDEN_PATH,
        bytes: Buffer.byteLength(JSON.stringify(fresh)),
        wavSha256: fresh.meta.wavSha256,
        envelope: fresh.envelope.columns,
        rmsFrames: fresh.rmsFrames.count,
        liveFrames: fresh.meta.liveFrames,
        spectroCols: fresh.spectrogram.cols,
        ms,
      })
    );
  } else {
    const saved = JSON.parse(readFileSync(GOLDEN_PATH, 'utf8'));
    const checks = [];
    const push = (name, diff, tol, extra = '') => {
      const ok = diff.max <= tol && diff.lenA === diff.lenB;
      checks.push({ name, ok, max: diff.max, at: diff.at, tol, extra });
    };
    push('meta.wavSha256', { max: fresh.meta.wavSha256 === saved.meta.wavSha256 ? 0 : 1, at: -1, lenA: 1, lenB: 1 }, 0);
    push('meta.samples', { max: fresh.meta.samples === saved.meta.samples ? 0 : 1, at: -1, lenA: 1, lenB: 1 }, 0);
    push('pcm.first8', maxDiff(fresh.pcm.first8, saved.pcm.first8), 0);
    push('pcm.mid4', maxDiff(fresh.pcm.mid4, saved.pcm.mid4), 0);
    push('pcm.peak', { max: Math.abs(fresh.pcm.peak - saved.pcm.peak), at: -1, lenA: 1, lenB: 1 }, 1e-9);
    push('pcm.sumSq', { max: Math.abs(fresh.pcm.sumSq - saved.pcm.sumSq), at: -1, lenA: 1, lenB: 1 }, 1e-6);
    push('envelope.min', maxDiff(fresh.envelope.min, saved.envelope.min), 0);
    push('envelope.max', maxDiff(fresh.envelope.max, saved.envelope.max), 0);
    push('envelope.rms', maxDiff(fresh.envelope.rms, saved.envelope.rms), 0);
    push('rmsFrames.values', maxDiff(fresh.rmsFrames.values, saved.rmsFrames.values), 0);
    push('fftFrame.magnitudes', maxDiff(fresh.fftFrame.magnitudes, saved.fftFrame.magnitudes), 0);
    push('liveBands.frames', { max: fresh.liveBands.frames === saved.liveBands.frames ? 0 : 1, at: -1, lenA: 1, lenB: 1 }, 0);
    for (const row of fresh.liveBands.rows) {
      const srow = saved.liveBands.rows.find((r) => r.frame === row.frame);
      push(`liveBands.frame#${row.frame}`, maxDiff(row.v, srow ? srow.v : []), 0);
    }
    push('spectrogram.cols', { max: fresh.spectrogram.cols === saved.spectrogram.cols ? 0 : 1, at: -1, lenA: 1, lenB: 1 }, 0);
    let sgMax = 0;
    let sgAt = -1;
    for (let c = 0; c < fresh.spectrogram.cols; c++) {
      const d = maxDiff(fresh.spectrogram.v[c], saved.spectrogram.v[c] || []);
      if (d.max > sgMax) {
        sgMax = d.max;
        sgAt = c;
      }
    }
    checks.push({ name: `spectrogram.v(258x64)`, ok: sgMax === 0, max: sgMax, at: sgAt, tol: 0 });
    let bad = 0;
    for (const c of checks) {
      if (!c.ok) bad++;
      console.log(
        `${c.ok ? 'MATCH' : 'DIFF '} ${c.name.padEnd(28)} max=${String(c.max).padEnd(8)} at=${String(c.at).padEnd(5)} tol=${c.tol}`
      );
    }
    console.log(
      `SUMMARY ${checks.length - bad}/${checks.length} MATCH · wavSha256=${fresh.meta.wavSha256.slice(0, 16)}… · ${ms}ms`
    );
    process.exit(bad ? 1 : 0);
  }
}
