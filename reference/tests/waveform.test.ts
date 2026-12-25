import { describe, expect, it } from 'vitest';
import { columnStats, frameCount, rmsFrames } from '../src/dsp/waveform';
import { golden, maxAbsDiff, wav } from './helpers';

describe('波形 DSP：峰值包络 / 列 RMS / 帧 RMS', () => {
  it('完整帧计数公式：1030（RMS 2048/512）、1032（live 1024/512）、258（声谱 1024/2048）', () => {
    const L = 529200;
    expect(frameCount(L, 2048, 512)).toBe(1030);
    expect(frameCount(L, 1024, 512)).toBe(1032);
    expect(frameCount(L, 1024, 2048)).toBe(258);
    expect(frameCount(100, 1024, 512)).toBe(0);
    expect(frameCount(1024, 1024, 512)).toBe(1);
    expect(golden().meta.liveFrames).toBe(1032);
    expect(golden().meta.spectroCols).toBe(258);
  });

  it('峰值包络 800 列与金值逐列一致（min / max 最大误差 < 1e-9）', () => {
    const x = wav().samples;
    const s = columnStats(x, 0, x.length, 800);
    const g = golden().envelope;
    expect(s.columns).toBe(800);
    expect(maxAbsDiff(s.min, g.min)).toBeLessThan(1e-9);
    expect(maxAbsDiff(s.max, g.max)).toBeLessThan(1e-9);
  });

  it('列 RMS 800 列与金值一致（最大误差 < 1e-9），且 0 ≤ rms ≤ max(|min|,|max|)', () => {
    const x = wav().samples;
    const s = columnStats(x, 0, x.length, 800);
    expect(maxAbsDiff(s.rms, golden().envelope.rms)).toBeLessThan(1e-9);
    for (let i = 0; i < 800; i++) {
      expect(s.min[i]).toBeLessThanOrEqual(s.max[i]);
      expect(s.rms[i]).toBeGreaterThanOrEqual(0);
      expect(s.rms[i]).toBeLessThanOrEqual(Math.max(Math.abs(s.min[i]), Math.abs(s.max[i])) + 1e-9);
    }
  });

  it('不抽样丢峰：窄于列宽的孤立尖峰仍被其所在列捕获', () => {
    const x = new Float64Array(10000);
    x[5000] = 0.9; // 第 50 列（[5000,5100)）的第一个样本
    x[5099] = -0.7; // 同列最后一个样本
    x[37] = 0.2; // 第 0 列中间
    const s = columnStats(x, 0, 10000, 100);
    expect(s.max[50]).toBe(0.9);
    expect(s.min[50]).toBe(-0.7);
    expect(s.max[0]).toBe(0.2);
    // 相邻列不应被“抹”到峰
    expect(s.max[49]).toBe(0);
    expect(s.max[51]).toBe(0);
    // 若按列中点抽样（每 100 个取 1 个）这两个峰都会丢；逐列 min/max 不会
    expect(s.max[50] + s.min[50]).toBeCloseTo(0.2, 12);
  });

  it('全局峰值所在的列：该列 max 等于全局 max；最短一列也至少含 1 个样本', () => {
    const x = wav().samples;
    let gi = 0;
    for (let i = 1; i < x.length; i++) if (x[i] > x[gi]) gi = i;
    const s = columnStats(x, 0, x.length, 800);
    let colOfPeak = -1;
    for (let i = 0; i < 800; i++) {
      const a = Math.floor((i * x.length) / 800);
      const b = Math.floor(((i + 1) * x.length) / 800);
      if (gi >= a && gi < b) colOfPeak = i;
      expect(b - a).toBeGreaterThanOrEqual(1);
    }
    expect(colOfPeak).toBeGreaterThanOrEqual(0);
    expect(s.max[colOfPeak]).toBe(x[gi]);
  });

  it('缩放重采样：对子区间 [s0,s1) 求列统计 === 对切片后的数组从头求列统计（逐位相等）', () => {
    const x = wav().samples;
    for (const [s0, s1] of [
      [132300, 396900],
      [1000, 2000],
      [440999, 441001],
      [0, 2048],
    ]) {
      const direct = columnStats(x, s0, s1, 800);
      const slice = x.slice(s0, s1);
      const viaSlice = columnStats(slice, 0, slice.length, 800);
      for (let i = 0; i < 800; i++) {
        expect(direct.min[i]).toBe(viaSlice.min[i]);
        expect(direct.max[i]).toBe(viaSlice.max[i]);
        expect(direct.rms[i]).toBe(viaSlice.rms[i]);
      }
    }
  });

  it('帧 RMS 1030 帧与金值一致（最大误差 < 1e-9）；首帧是最大响度段之一', () => {
    const x = wav().samples;
    const r = rmsFrames(x, 2048, 512);
    const g = golden().rmsFrames;
    expect(r.length).toBe(g.count);
    expect(r.length).toBe(1030);
    expect(maxAbsDiff(r, g.values)).toBeLessThan(1e-9);
    let mx = 0;
    for (let i = 0; i < r.length; i++) if (r[i] > r[mx]) mx = i;
    expect(r[mx]).toBeGreaterThan(0.3);
    expect(r[mx]).toBeLessThan(0.6);
  });

  it('常量信号：列 RMS = |c|、min = max = c；静音列全 0', () => {
    const c = new Float64Array(1000).fill(-0.25);
    const s = columnStats(c, 0, 1000, 10);
    for (let i = 0; i < 10; i++) {
      expect(s.min[i]).toBe(-0.25);
      expect(s.max[i]).toBe(-0.25);
      expect(s.rms[i]).toBeCloseTo(0.25, 12);
    }
    const z = new Float64Array(4096);
    const r = rmsFrames(z, 1024, 512);
    expect(r.length).toBe(7);
    expect(Array.from(r).every((v) => v === 0)).toBe(true);
  });

  it('非法参数：columns 非正整数、空区间抛错；越界端点被钳制到样本范围', () => {
    const x = new Float64Array(100);
    expect(() => columnStats(x, 0, 100, 0)).toThrow(/正整数/);
    expect(() => columnStats(x, 0, 100, -3)).toThrow(/正整数/);
    expect(() => columnStats(x, 0, 100, 2.5)).toThrow(/正整数/);
    expect(() => columnStats(x, 50, 50, 10)).toThrow(/区间为空/);
    const clamped = columnStats(x, -10, 500, 10);
    expect(clamped.columns).toBe(10);
    expect(() => rmsFrames(x, 0, 1)).toThrow(/为正/);
    expect(rmsFrames(x, 2048, 512).length).toBe(0);
  });
});
