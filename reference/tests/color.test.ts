import { describe, expect, it } from 'vitest';
import { colorFor, HEAT_STOPS } from '../src/svg/color';
import { readText } from './helpers';

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

describe('热力色带 colorFor', () => {
  it('6 个锚点精确命中（v=0/0.2/0.4/0.6/0.8/1）', () => {
    expect(colorFor(0)).toBe('#0b1226');
    expect(colorFor(0.2)).toBe('#14285e');
    expect(colorFor(0.4)).toBe('#3b3f9e');
    expect(colorFor(0.6)).toBe('#9c3f96');
    expect(colorFor(0.8)).toBe('#f07a4b');
    expect(colorFor(1)).toBe('#ffe08a');
    expect(HEAT_STOPS.length).toBe(6);
  });

  it('分段线性插值：v=0.1 为前两锚点 RGB 中点 → #101d42', () => {
    // r: 11→20 中点 15.5 round 16 (0x10)；g: 18→40 中点 29 (0x1d)；b: 38→94 中点 66 (0x42)
    expect(colorFor(0.1)).toBe('#101d42');
  });

  it('钳制与非法值：<0 取 0、>1 取 1、NaN / ±∞ → 0 号色', () => {
    expect(colorFor(-0.5)).toBe(colorFor(0));
    expect(colorFor(3)).toBe(colorFor(1));
    expect(colorFor(NaN)).toBe('#0b1226');
    expect(colorFor(Infinity)).toBe('#0b1226');
    expect(colorFor(-Infinity)).toBe('#0b1226');
  });

  it('输出恒为 #rrggbb 小写，101 个采样点全部合法', () => {
    for (let i = 0; i <= 100; i++) {
      expect(colorFor(i / 100)).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('亮度随 v 单调不减（越亮 = 能量越强）', () => {
    let prev = -1;
    for (let i = 0; i <= 200; i++) {
      const l = lum(colorFor(i / 200));
      expect(l).toBeGreaterThanOrEqual(prev - 1e-4);
      prev = l;
    }
    expect(lum(colorFor(1))).toBeGreaterThan(lum(colorFor(0)) * 10);
  });

  it('色带与 design-tokens.json 的 heat.stops 完全一致', () => {
    const tokens = JSON.parse(readText('../inputs/design-tokens.json')) as { heat: { stops: [number, string][] } };
    expect(tokens.heat.stops.length).toBe(6);
    tokens.heat.stops.forEach(([v, hex], i) => {
      expect(HEAT_STOPS[i][0]).toBe(v);
      expect(HEAT_STOPS[i][1]).toBe(hex);
    });
  });
});
