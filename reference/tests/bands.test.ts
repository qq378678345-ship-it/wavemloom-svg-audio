import { describe, expect, it } from 'vitest';
import { bandBins, bandEdges, bandMatrix, bandValues, BANDS, DB_FLOOR, dbToV, F_MAX, F_MIN, FFT_N, liveFrameAt, LIVE_HOP, SPECTRO_HOP } from '../src/dsp/bands';
import { frameMagnitudes } from '../src/dsp/fft';
import { golden, maxAbsDiff, wav } from './helpers';

describe('64 对数频带映射与 dB 归一化', () => {
  it('频带边界：65 个、首 40 Hz 末 16 kHz、严格递增、相邻比值恒定', () => {
    const e = bandEdges();
    expect(e.length).toBe(65);
    expect(e[0]).toBeCloseTo(40, 12);
    expect(e[64]).toBeCloseTo(16000, 9);
    const ratio = Math.pow(400, 1 / 64);
    for (let b = 0; b < 64; b++) {
      expect(e[b + 1]).toBeGreaterThan(e[b]);
      expect(e[b + 1] / e[b]).toBeCloseTo(ratio, 10);
    }
    expect(F_MIN).toBe(40);
    expect(F_MAX).toBe(16000);
    expect(BANDS).toBe(64);
    expect(DB_FLOOR).toBe(-72);
  });

  it('bin 分配：每带非空、覆盖连续且不越过 Nyquist（末带 hi = floor(16000·1024/44100) = 371）', () => {
    const bins = bandBins(44100, FFT_N);
    expect(bins.length).toBe(128);
    let prevHi = -1;
    for (let b = 0; b < 64; b++) {
      const lo = bins[b * 2];
      const hi = bins[b * 2 + 1];
      expect(hi).toBeGreaterThanOrEqual(lo);
      expect(lo).toBeGreaterThanOrEqual(0);
      expect(hi).toBeLessThanOrEqual(512);
      expect(lo).toBeLessThanOrEqual(prevHi + 1); // 无缺口
      prevHi = hi;
    }
    expect(bins[0]).toBe(0);
    expect(bins[1]).toBe(1);
    const ratio = Math.pow(400, 1 / 64);
    expect(bins[126]).toBe(Math.floor(((16000 / ratio) * 1024) / 44100));
    expect(bins[127]).toBe(371);
  });

  it('dbToV：−72 dB → 0，0 dB → 1，−36 dB → 0.5，范围外钳制，NaN/∞ → 0', () => {
    expect(dbToV(-72)).toBe(0);
    expect(dbToV(-100)).toBe(0);
    expect(dbToV(0)).toBe(1);
    expect(dbToV(12)).toBe(1);
    expect(dbToV(-36)).toBeCloseTo(0.5, 12);
    expect(dbToV(-72 + 18)).toBeCloseTo(0.25, 12);
    expect(dbToV(NaN)).toBe(0);
    expect(dbToV(-Infinity)).toBe(0);
    expect(dbToV(Infinity)).toBe(0);
  });

  it('纯音定位：1 kHz 帧的最大能量落在覆盖 1 kHz 的频带，静音帧全 0', () => {
    const n = 1024;
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = Math.sin((2 * Math.PI * 1000 * i) / 44100);
    const v = bandValues(frameMagnitudes(x, 0, n), 44100, n);
    expect(v.length).toBe(64);
    let top = 0;
    for (let b = 0; b < 64; b++) {
      expect(v[b]).toBeGreaterThanOrEqual(0);
      expect(v[b]).toBeLessThanOrEqual(1);
      if (v[b] > v[top]) top = b;
    }
    const e = bandEdges();
    expect(e[top]).toBeLessThanOrEqual(1000);
    expect(e[top + 1]).toBeGreaterThan(1000);
    expect(v[top]).toBeGreaterThan(0.7);
    const zero = bandValues(new Float64Array(513), 44100, n);
    expect(Array.from(zero).every((z) => z === 0)).toBe(true);
  });

  it('幅度翻倍 → 能量 +6.02 dB（v 的增加量恒定 6.02/72）', () => {
    const n = 1024;
    const mk = (amp: number): Float64Array => {
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) x[i] = amp * Math.sin((2 * Math.PI * 2000 * i) / 44100);
      return frameMagnitudes(x, 0, n);
    };
    const a = bandValues(mk(0.25), 44100, n);
    const b = bandValues(mk(0.5), 44100, n);
    const e = bandEdges();
    let band = 0;
    for (let i = 0; i < 64; i++) if (e[i] <= 2000 && 2000 < e[i + 1]) band = i;
    expect(b[band] - a[band]).toBeCloseTo(6.0206 / 72, 2);
  });

  it('live 全量矩阵（hop 512）：1032 帧 × 64 带，与金值 6 个抽样行最大误差 < 1e-5', () => {
    const x = wav().samples;
    const m = bandMatrix(x, 44100, LIVE_HOP, FFT_N);
    expect(m.frames).toBe(1032);
    expect(m.values.length).toBe(1032 * 64);
    const g = golden().liveBands;
    expect(g.frames).toBe(1032);
    expect(g.rows.length).toBe(6);
    for (const row of g.rows) {
      const got = Array.from(m.values.subarray(row.frame * 64, (row.frame + 1) * 64));
      expect(maxAbsDiff(got, row.v)).toBeLessThan(1e-5);
    }
  });

  it('声谱全量矩阵（hop 2048）：258 列 × 64 带，与金值逐格最大误差 < 1e-5', () => {
    const x = wav().samples;
    const m = bandMatrix(x, 44100, SPECTRO_HOP, FFT_N);
    expect(m.frames).toBe(258);
    expect(m.values.length).toBe(258 * 64);
    const g = golden().spectrogram;
    let maxErr = 0;
    for (let c = 0; c < 258; c++) {
      for (let b = 0; b < 64; b++) {
        const d = Math.abs(m.values[c * 64 + b] - g.v[c][b]);
        if (d > maxErr) maxErr = d;
      }
    }
    expect(maxErr).toBeLessThan(1e-5);
  });

  it('声谱图存在明显低频/高频与时间结构（不是常数图）', () => {
    const m = bandMatrix(wav().samples, 44100, SPECTRO_HOP, FFT_N);
    let mn = Infinity;
    let mx = -Infinity;
    let sum = 0;
    for (let i = 0; i < m.values.length; i++) {
      const v = m.values[i];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
      sum += v;
    }
    expect(mn).toBe(0);
    expect(mx).toBeGreaterThan(0.75);
    const mean = sum / m.values.length;
    expect(mean).toBeGreaterThan(0.18);
    expect(mean).toBeLessThan(0.4);
  });

  it('liveFrameAt：t=0 → 0，t=1.0 → floor(44100/512)=86，边界取整、负值与超界钳制', () => {
    expect(liveFrameAt(0, 44100, 1032)).toBe(0);
    expect(liveFrameAt(1.0, 44100, 1032)).toBe(86);
    expect(liveFrameAt((86 * 512) / 44100, 44100, 1032)).toBe(86);
    expect(liveFrameAt((86 * 512 + 511) / 44100, 44100, 1032)).toBe(86);
    expect(liveFrameAt((87 * 512) / 44100, 44100, 1032)).toBe(87);
    expect(liveFrameAt(-5, 44100, 1032)).toBe(0);
    expect(liveFrameAt(12, 44100, 1032)).toBe(1031);
    expect(liveFrameAt(999, 44100, 1032)).toBe(1031);
  });
});
