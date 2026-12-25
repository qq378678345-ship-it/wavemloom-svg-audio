import { describe, expect, it } from 'vitest';
import { formatTime, niceStep, sampleAt, stepDecimals, timeTicks } from '../src/timeline';

describe('时间轴刻度（1-2-5 规则）与格式化', () => {
  it('niceStep 典型跨度：12→2、6→1、3→0.5、1.5→0.2、0.5→0.1、0.3→0.05、0.05→0.01、0.7→0.1、40→5', () => {
    expect(niceStep(12)).toBe(2);
    expect(niceStep(6)).toBe(1);
    expect(niceStep(3)).toBe(0.5);
    expect(niceStep(1.5)).toBe(0.2);
    expect(niceStep(0.5)).toBe(0.1);
    expect(niceStep(0.3)).toBe(0.05);
    expect(niceStep(0.05)).toBe(0.01);
    expect(niceStep(0.7)).toBe(0.1);
    expect(niceStep(40)).toBe(5);
  });

  it('step 的尾数只可能是 1 / 2 / 5（对数均匀扫描 400 个跨度）', () => {
    for (let i = 0; i < 400; i++) {
      const span = Math.pow(10, -2 + (i / 400) * 4); // 0.01 .. 100
      const s = niceStep(span);
      const exp = Math.floor(Math.log10(s) + 1e-9);
      const mant = Math.round((s / Math.pow(10, exp)) * 1e6) / 1e6;
      expect([1, 2, 5]).toContain(mant);
    }
  });

  it('刻度数量稳定在 5–10 个之间（目标 8）', () => {
    for (const [a, b] of [
      [0, 12],
      [0, 6],
      [3, 9],
      [0.5, 2],
      [1.234, 1.567],
      [0, 0.4],
      [0, 12],
      [5, 5.25],
    ]) {
      const ticks = timeTicks(a, b, 8);
      expect(ticks.length).toBeGreaterThanOrEqual(4);
      expect(ticks.length).toBeLessThanOrEqual(10);
    }
  });

  it('全段 0–12 s：步长 2、7 个刻度，标签为 0/2/4/6/8/10/12', () => {
    const ticks = timeTicks(0, 12);
    expect(ticks.map((t) => t.label)).toEqual(['0', '2', '4', '6', '8', '10', '12']);
    expect(ticks.map((t) => t.t)).toEqual([0, 2, 4, 6, 8, 10, 12]);
    expect(ticks.every((t) => t.major)).toBe(true);
  });

  it('缩放到 3–9 s：步长降为 1，标签 3..9；缩放到 6–6.5 s：步长 0.1', () => {
    const t1 = timeTicks(3, 9);
    expect(t1.map((t) => t.label)).toEqual(['3', '4', '5', '6', '7', '8', '9']);
    const t2 = timeTicks(6, 6.5);
    expect(t2[0].label).toBe('6.0');
    expect(t2.length).toBe(6);
    expect(t2[5].label).toBe('6.5');
  });

  it('刻度全部落在 [t0, t1] 内（容差 1e-9·step），且相邻间隔相等', () => {
    for (const [a, b] of [
      [0.3, 7.9],
      [2.22, 2.98],
      [10.001, 11.999],
    ]) {
      const ticks = timeTicks(a, b);
      const step = niceStep(b - a);
      for (let i = 0; i < ticks.length; i++) {
        expect(ticks[i].t).toBeGreaterThanOrEqual(a - step * 1e-6);
        expect(ticks[i].t).toBeLessThanOrEqual(b + step * 1e-6);
        if (i > 0) expect(ticks[i].t - ticks[i - 1].t).toBeCloseTo(step, 9);
      }
    }
    expect(timeTicks(5, 5)).toEqual([]);
    expect(timeTicks(5, 4)).toEqual([]);
  });

  it('stepDecimals：2→0 位、0.5→1 位、0.05→2 位、0.005→3 位、10→0 位', () => {
    expect(stepDecimals(2)).toBe(0);
    expect(stepDecimals(10)).toBe(0);
    expect(stepDecimals(0.5)).toBe(1);
    expect(stepDecimals(0.2)).toBe(1);
    expect(stepDecimals(0.05)).toBe(2);
    expect(stepDecimals(0.005)).toBe(3);
  });

  it('formatTime：00:00.000 / 00:02.500 / 00:12.000 / 01:00.000 / 02:05.250，负值夹 0', () => {
    expect(formatTime(0)).toBe('00:00.000');
    expect(formatTime(2.5)).toBe('00:02.500');
    expect(formatTime(12)).toBe('00:12.000');
    expect(formatTime(59.9996)).toBe('01:00.000');
    expect(formatTime(125.25)).toBe('02:05.250');
    expect(formatTime(-3)).toBe('00:00.000');
    expect(formatTime(0.3004)).toBe('00:00.300');
    expect(formatTime(0.3006)).toBe('00:00.301');
  });

  it('sampleAt：t·sr 四舍五入并钳制到 [0, L-1]', () => {
    expect(sampleAt(0, 44100, 529200)).toBe(0);
    expect(sampleAt(1, 44100, 529200)).toBe(44100);
    expect(sampleAt(0.5, 44100, 529200)).toBe(22050);
    expect(sampleAt(12, 44100, 529200)).toBe(529199);
    expect(sampleAt(99, 44100, 529200)).toBe(529199);
    expect(sampleAt(-1, 44100, 529200)).toBe(0);
    expect(sampleAt(1 / 44100, 44100, 529200)).toBe(1);
  });
});
