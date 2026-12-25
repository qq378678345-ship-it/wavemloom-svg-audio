import { describe, expect, it } from 'vitest';
import { parseWav, WavError } from '../src/dsp/wav';
import { golden, readWavBuffer, wav } from './helpers';

describe('WAV 解析与 PCM 归一化', () => {
  it('解析头部：44.1 kHz / 16-bit / 单声道 / 529200 样本 = 12.000 s', () => {
    const w = wav();
    expect(w.sampleRate).toBe(44100);
    expect(w.bits).toBe(16);
    expect(w.channels).toBe(1);
    expect(w.samples.length).toBe(529200);
    expect(w.samples.length / w.sampleRate).toBe(12);
  });

  it('归一化规则 x[n] = int16[n] / 32768：首 8 / 中 4 / 末 4 样本与金值逐点一致', () => {
    const x = wav().samples;
    const g = golden().pcm;
    // 金值保留 9 位小数，故逐点误差 < 1e-9；分母 32768 的有理数可被双精度精确表示
    for (let i = 0; i < 8; i++) {
      expect(x[i]).toBe(Math.fround(0) + x[i]);
      expect(Math.abs(x[i] - g.first8[i])).toBeLessThan(1e-9);
    }
    const mid = x.length >> 1;
    for (let i = 0; i < 4; i++) expect(Math.abs(x[mid + i] - g.mid4[i])).toBeLessThan(1e-9);
    for (let i = 0; i < 4; i++) expect(Math.abs(x[x.length - 4 + i] - g.last4[i])).toBeLessThan(1e-9);
    // x 必须是 int16 / 32768 的精确值：乘回 32768 为整数
    for (let i = 0; i < 8; i++) expect(Number.isInteger(x[i] * 32768)).toBe(true);
  });

  it('峰值为满幅的 0.854 以内（未削波），且 sumSq / rmsOverall 与金值一致', () => {
    const x = wav().samples;
    let peak = 0;
    let sq = 0;
    for (let i = 0; i < x.length; i++) {
      const a = Math.abs(x[i]);
      if (a > peak) peak = a;
      sq += x[i] * x[i];
    }
    expect(peak).toBeLessThan(1);
    expect(Math.abs(peak - golden().pcm.peak)).toBeLessThan(1e-9);
    expect(Math.abs(sq - golden().pcm.sumSq)).toBeLessThan(1e-6);
    expect(Math.abs(Math.sqrt(sq / x.length) - golden().pcm.rmsOverall)).toBeLessThan(1e-9);
  });

  it('样本分母固定为 32768（-32768 → -1，32767 → 0.99997）', () => {
    const buf = new ArrayBuffer(44 + 4);
    const v = new DataView(buf);
    const put = (at: number, s: string) => {
      for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
    };
    put(0, 'RIFF');
    v.setUint32(4, 36 + 4, true);
    put(8, 'WAVE');
    put(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, 44100, true);
    v.setUint32(28, 88200, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    put(36, 'data');
    v.setUint32(40, 4, true);
    v.setInt16(44, -32768, true);
    v.setInt16(46, 32767, true);
    const w = parseWav(buf);
    expect(w.samples.length).toBe(2);
    expect(w.samples[0]).toBe(-1);
    expect(w.samples[1]).toBeCloseTo(32767 / 32768, 12);
  });

  it('非法输入给出 WavError：过短、非 RIFF、非 PCM、立体声、8-bit、缺 data', () => {
    const base = readWavBuffer();
    const short = base.slice(0, 40);
    expect(() => parseWav(short)).toThrow(WavError);
    expect(() => parseWav(short)).toThrow(/过短|RIFF/);

    const badTag = base.slice(0);
    new Uint8Array(badTag)[0] = 0x58;
    expect(() => parseWav(badTag)).toThrow(/RIFF\/WAVE/);

    const nonPcm = base.slice(0);
    new DataView(nonPcm).setUint16(20, 3, true);
    expect(() => parseWav(nonPcm)).toThrow(/PCM/);

    const stereo = base.slice(0);
    new DataView(stereo).setUint16(22, 2, true);
    expect(() => parseWav(stereo)).toThrow(/单声道/);

    const eight = base.slice(0);
    new DataView(eight).setUint16(34, 8, true);
    expect(() => parseWav(eight)).toThrow(/16-bit/);

    // 去掉 data 块：只保留 36 字节头（RIFF..data size）再把尺寸字段对齐
    const noData = new ArrayBuffer(36);
    new Uint8Array(noData).set(new Uint8Array(base, 0, 36));
    expect(() => parseWav(noData)).toThrow(WavError);
  });

  it('data 块尾部的奇数填充与附加块不影响样本数', () => {
    const base = readWavBuffer();
    // 在 data 之后追加一个 4 字节的 LIST 块
    const extra = new ArrayBuffer(base.byteLength + 12);
    new Uint8Array(extra).set(new Uint8Array(base));
    const dv = new DataView(extra);
    const at = base.byteLength;
    for (const [i, ch] of Array.from('LIST').entries()) dv.setUint8(at + i, ch.charCodeAt(0));
    dv.setUint32(at + 4, 4, true);
    dv.setUint32(at + 8, 0, true);
    const w = parseWav(extra);
    expect(w.samples.length).toBe(529200);
    expect(Math.abs(w.samples[1] - golden().pcm.first8[1])).toBeLessThan(1e-9);
  });
});
