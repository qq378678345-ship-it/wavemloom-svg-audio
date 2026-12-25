// dsp/bands.ts —— 64 个对数频带（40 Hz → 16 kHz）与 dB→[0,1] 归一化；声谱/频谱柱共用的频带契约
import { frameMagnitudes } from './fft';
import { frameCount } from './waveform';

export const BANDS = 64;
export const F_MIN = 40;
export const F_MAX = 16000;
export const DB_FLOOR = -72;
export const FFT_N = 1024;
export const LIVE_HOP = 512;
export const SPECTRO_HOP = 2048;
export const EPS = 1e-12;

/** 65 个频带边界：edge[b] = F_MIN * (F_MAX/F_MIN)^(b/BANDS) */
export function bandEdges(): Float64Array {
  const e = new Float64Array(BANDS + 1);
  for (let b = 0; b <= BANDS; b++) e[b] = F_MIN * Math.pow(F_MAX / F_MIN, b / BANDS);
  return e;
}

/** 每个频带覆盖的 FFT bin 闭区间 [kLo, kHi]（floor 取整，钳制到 [0, N/2]，空则退化为 kLo） */
export function bandBins(sr: number, n: number = FFT_N): Int32Array {
  const e = bandEdges();
  const out = new Int32Array(BANDS * 2);
  const top = n >> 1;
  for (let b = 0; b < BANDS; b++) {
    let lo = Math.floor((e[b] * n) / sr);
    let hi = Math.floor((e[b + 1] * n) / sr);
    lo = Math.max(0, Math.min(top, lo));
    hi = Math.max(0, Math.min(top, hi));
    if (hi < lo) hi = lo;
    out[b * 2] = lo;
    out[b * 2 + 1] = hi;
  }
  return out;
}

export function dbToV(db: number): number {
  if (!Number.isFinite(db)) return 0;
  const v = (db - DB_FLOOR) / -DB_FLOOR;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** 由归一化幅度谱 mag[0..N/2] 求 64 个频带的能量值 v ∈ [0,1] */
export function bandValues(mag: Float64Array, sr: number, n: number = FFT_N): Float64Array {
  const bins = bandBins(sr, n);
  const out = new Float64Array(BANDS);
  for (let b = 0; b < BANDS; b++) {
    const lo = bins[b * 2];
    const hi = bins[b * 2 + 1];
    let p = 0;
    for (let k = lo; k <= hi; k++) p += mag[k] * mag[k];
    p /= hi - lo + 1;
    out[b] = dbToV(10 * Math.log10(p + EPS));
  }
  return out;
}

/** 整段 STFT 频带矩阵：每帧 64 个 [0,1] 值，行主序 values[frame*BANDS + band] */
export function bandMatrix(samples: ArrayLike<number>, sr: number, hop: number, n: number = FFT_N): { frames: number; values: Float32Array } {
  const frames = frameCount(samples.length, n, hop);
  const values = new Float32Array(frames * BANDS);
  for (let f = 0; f < frames; f++) {
    const v = bandValues(frameMagnitudes(samples, f * hop, n), sr, n);
    values.set(v, f * BANDS);
  }
  return { frames, values };
}

/** 播放头时间 t 对应的频谱柱帧号（hop 512） */
export function liveFrameAt(time: number, sr: number, frames: number, hop: number = LIVE_HOP): number {
  const f = Math.floor((time * sr) / hop);
  return f < 0 ? 0 : f > frames - 1 ? frames - 1 : f;
}
