import { describe, expect, it } from 'vitest';
import { fft, frameMagnitudes, hannSum, hannWindow } from '../src/dsp/fft';
import { golden, wav } from './helpers';

/** 朴素定义式 DFT（测试内独立实现，逐 k 累加） */
function naiveDft(re: Float64Array, im: Float64Array): { re: Float64Array; im: Float64Array } {
  const n = re.length;
  const outR = new Float64Array(n);
  const outI = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let sr = 0;
    let si = 0;
    for (let t = 0; t < n; t++) {
      const ang = (-2 * Math.PI * k * t) / n;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      sr += re[t] * c - im[t] * s;
      si += re[t] * s + im[t] * c;
    }
    outR[k] = sr;
    outI[k] = si;
  }
  return { re: outR, im: outI };
}

function lcg(seed: number, n: number): Float64Array {
  let s = seed >>> 0;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = s / 4294967296 - 0.5;
  }
  return out;
}

describe('radix-2 FFT', () => {
  it('单位冲激 δ[0] 的变换全为 1', () => {
    const n = 64;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    re[0] = 1;
    fft(re, im);
    for (let k = 0; k < n; k++) {
      expect(re[k]).toBeCloseTo(1, 12);
      expect(Math.abs(im[k])).toBeLessThan(1e-12);
    }
  });

  it('与朴素 DFT 逐点对拍（N=256 确定性伪随机信号，最大误差 < 1e-9）', () => {
    const n = 256;
    const re = lcg(0xc0ffee, n);
    const im = lcg(0xbeef, n);
    const reRef = Float64Array.from(re);
    const imRef = Float64Array.from(im);
    fft(re, im);
    const ref = naiveDft(reRef, imRef);
    let maxErr = 0;
    for (let k = 0; k < n; k++) {
      maxErr = Math.max(maxErr, Math.abs(re[k] - ref.re[k]), Math.abs(im[k] - ref.im[k]));
    }
    expect(maxErr).toBeLessThan(1e-9);
  });

  it('与朴素 DFT 对拍（N=1024，与真实帧同规模，最大误差 < 1e-8）', () => {
    const n = 1024;
    const re = lcg(0x1024, n);
    const im = lcg(0x2048, n);
    const reRef = Float64Array.from(re);
    const imRef = Float64Array.from(im);
    fft(re, im);
    const ref = naiveDft(reRef, imRef);
    let maxErr = 0;
    for (let k = 0; k < n; k++) {
      maxErr = Math.max(maxErr, Math.abs(re[k] - ref.re[k]), Math.abs(im[k] - ref.im[k]));
    }
    expect(maxErr).toBeLessThan(1e-8);
  });

  it('对称 Hann 窗：长度 1024、两端为 0、轴对称、窗和 = 511.5', () => {
    const w = hannWindow(1024);
    expect(w.length).toBe(1024);
    expect(w[0]).toBe(0);
    expect(w[1023]).toBe(0);
    for (let i = 0; i < 1024; i++) expect(w[i]).toBeCloseTo(w[1023 - i], 12);
    let s = 0;
    for (let i = 0; i < 1024; i++) s += w[i];
    expect(s).toBeCloseTo(511.5, 9);
    expect(hannSum(1024)).toBe(511.5);
    expect(w[512]).toBeGreaterThan(0.99999); // 对称 Hann 的峰顶略低于 1（cos(π·1024/1023)）
  });

  it('整数 bin 的满幅正弦：峰值 bin 幅度 = 0.5（±1e-3），其余能量集中在相邻 bin', () => {
    const n = 1024;
    const x = new Float64Array(n);
    const k0 = 64;
    for (let i = 0; i < n; i++) x[i] = Math.sin((2 * Math.PI * k0 * i) / n);
    const mag = frameMagnitudes(x, 0, n);
    expect(mag.length).toBe(513);
    expect(mag[k0]).toBeCloseTo(0.5, 3);
    // 相邻 ±1 bin 各 0.25（对称 Hann 的主瓣），远处 < 1e-3
    expect(mag[k0 - 1]).toBeCloseTo(0.25, 2);
    expect(mag[k0 + 1]).toBeCloseTo(0.25, 2);
    expect(mag[k0 + 10]).toBeLessThan(1e-3);
  });

  it('帧内单位冲激（居中）：幅度谱为常数 w[512]/W', () => {
    const n = 512;
    const x = new Float64Array(n);
    x[256] = 1;
    const mag = frameMagnitudes(x, 0, n);
    const expectConst = hannWindow(n)[256] / hannSum(n);
    for (let k = 0; k < mag.length; k++) expect(Math.abs(mag[k] - expectConst)).toBeLessThan(1e-12);
  });

  it('真实音频第 120 帧幅度谱与独立金值（朴素 DFT）一致：最大误差 < 1e-6', () => {
    const x = wav().samples;
    const g = golden().fftFrame;
    expect(g.n).toBe(1024);
    expect(g.offset).toBe(g.frameIndex * 512);
    const mag = frameMagnitudes(x, g.offset, 1024);
    expect(mag.length).toBe(513);
    let maxErr = 0;
    let peakBin = 0;
    for (let k = 0; k < 513; k++) {
      maxErr = Math.max(maxErr, Math.abs(mag[k] - g.magnitudes[k]));
      if (g.magnitudes[k] > g.magnitudes[peakBin]) peakBin = k;
    }
    expect(maxErr).toBeLessThan(1e-6);
    expect(peakBin).toBeGreaterThanOrEqual(1);
    expect(peakBin).toBeLessThanOrEqual(3); // 低音根音 55 Hz 落在 bin 1–2 附近（43 Hz/bin）
  });

  it('非法输入：长度非 2 的幂、re/im 不等长、帧越界均抛错', () => {
    expect(() => fft(new Float64Array(100), new Float64Array(100))).toThrow(/2 的幂/);
    expect(() => fft(new Float64Array(16), new Float64Array(8))).toThrow(/长度不一致/);
    const x = new Float64Array(2048);
    expect(() => frameMagnitudes(x, -1, 1024)).toThrow(/越界/);
    expect(() => frameMagnitudes(x, 1025, 1024)).toThrow(/越界/);
    expect(() => frameMagnitudes(x, 0, 1000)).toThrow(/2 的幂/);
  });
});
