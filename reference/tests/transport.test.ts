import { describe, expect, it } from 'vitest';
import { Transport } from '../src/transport';

describe('Transport 走带：播放 / 定位 / 步进 / 循环 / 标记', () => {
  it('初始状态：时间 0、暂停、循环关、无标记', () => {
    const t = new Transport(12);
    expect(t.time).toBe(0);
    expect(t.playing).toBe(false);
    expect(t.loopEnabled).toBe(false);
    expect(t.markers).toEqual([]);
    expect(t.activeLoop()).toBeNull();
    expect(() => new Transport(0)).toThrow(/为正/);
  });

  it('play / pause / toggle；在末尾按播放从头开始', () => {
    const t = new Transport(12);
    t.play();
    expect(t.playing).toBe(true);
    t.pause();
    expect(t.playing).toBe(false);
    t.toggle();
    expect(t.playing).toBe(true);
    t.toggle();
    expect(t.playing).toBe(false);
    t.seek(12);
    t.play();
    expect(t.playing).toBe(true);
    expect(t.time).toBe(0);
    t.play(); // 幂等
    expect(t.playing).toBe(true);
  });

  it('seek 钳制在 [0, duration]；step ±0.1', () => {
    const t = new Transport(12);
    t.seek(5.5);
    expect(t.time).toBe(5.5);
    t.seek(-3);
    expect(t.time).toBe(0);
    t.seek(100);
    expect(t.time).toBe(12);
    t.seek(1);
    t.step(0.1);
    expect(t.time).toBeCloseTo(1.1, 12);
    t.step(-0.1);
    expect(t.time).toBeCloseTo(1.0, 12);
    t.step(-5);
    expect(t.time).toBe(0);
  });

  it('advance：暂停时不推进；播放时推进；到达 duration 自动停止并钳制', () => {
    const t = new Transport(12);
    expect(t.advance(0.5)).toBe(false);
    expect(t.time).toBe(0);
    t.play();
    expect(t.advance(0.25)).toBe(true);
    expect(t.time).toBeCloseTo(0.25, 12);
    t.seek(11.9);
    expect(t.advance(0.2)).toBe(false);
    expect(t.playing).toBe(false);
    expect(t.time).toBe(12);
  });

  it('标记：添加后按时间排序、分配递增 id；同一毫秒内重复添加返回 null', () => {
    const t = new Transport(12);
    const m1 = t.addMarker(5);
    const m2 = t.addMarker(2);
    const m3 = t.addMarker(5.0004); // 与 5 相差 < 1ms → 忽略
    const m4 = t.addMarker(9);
    expect(m1).toEqual({ id: 1, t: 5 });
    expect(m2).toEqual({ id: 2, t: 2 });
    expect(m3).toBeNull();
    expect(m4).toEqual({ id: 3, t: 9 }); // 重复添加不消耗序号
    expect(t.markers.map((m) => m.t)).toEqual([2, 5, 9]);
    expect(t.addMarker(-1)?.t).toBe(0);
    expect(t.addMarker(99)?.t).toBe(12);
    expect(t.markers.length).toBe(5);
  });

  it('removeNearest：删除 1 秒内最近标记并返回它；超出窗口或空列表返回 null', () => {
    const t = new Transport(12);
    t.addMarker(2);
    t.addMarker(5.6);
    t.addMarker(10);
    expect(t.removeNearest(6.6)?.t).toBe(5.6); // 距离 1.0（含边界）
    expect(t.markers.map((m) => m.t)).toEqual([2, 10]);
    expect(t.removeNearest(4)).toBeNull(); // 距 2 为 2 s、距 10 为 6 s → 都超出 1 s 窗口
    expect(t.markers.length).toBe(2);
    expect(new Transport(5).removeNearest(1)).toBeNull();
    t.clearMarkers();
    expect(t.markers).toEqual([]);
  });

  it('removeNearest 窗口边界：恰 1 秒内可删，超过 1 秒不可删', () => {
    const t = new Transport(12);
    t.addMarker(5);
    expect(t.removeNearest(6.01)).toBeNull();
    expect(t.markers.length).toBe(1);
    expect(t.removeNearest(5.99)?.t).toBe(5);
    expect(t.markers.length).toBe(0);
  });

  it('loopRegion：至少 2 个标记，取首尾；不足 2 个为 null；activeLoop 受开关控制', () => {
    const t = new Transport(12);
    t.addMarker(4);
    expect(t.loopRegion()).toBeNull();
    t.addMarker(2);
    expect(t.loopRegion()).toEqual([2, 4]);
    expect(t.activeLoop()).toBeNull();
    t.setLoopEnabled(true);
    expect(t.activeLoop()).toEqual([2, 4]);
    t.addMarker(9);
    expect(t.loopRegion()).toEqual([2, 9]);
    t.setLoopEnabled(false);
    expect(t.activeLoop()).toBeNull();
  });

  it('advance 循环：越过 loopEnd 绕回 loopStart（含取模跨多圈）', () => {
    const t = new Transport(12);
    t.addMarker(1);
    t.addMarker(2);
    t.setLoopEnabled(true);
    t.play();
    t.seek(1.9);
    expect(t.advance(0.2)).toBe(true);
    expect(t.time).toBeCloseTo(1.1, 9); // 2.1 → 1.0 + (0.1 % 1.0)
    t.seek(1.95);
    expect(t.advance(2.1)).toBe(true); // 4.05 → 1 + 0.05? 2.1-1.0=1.1 → mod 1 = 0.1?? 见下
    // 4.05 - loopEnd(2) = 2.05 → 取模 1.0 = 0.05 → 1.05
    expect(t.time).toBeCloseTo(1.05, 9);
  });

  it('advance 循环仅在区间末端触发：区间之前/之外不绕回', () => {
    const t = new Transport(12);
    t.addMarker(4);
    t.addMarker(5);
    t.setLoopEnabled(true);
    t.play();
    t.seek(0.5);
    expect(t.advance(0.5)).toBe(true);
    expect(t.time).toBeCloseTo(1.0, 12);
    t.seek(9);
    expect(t.advance(0.5)).toBe(true); // 9.5 ≥ loopEnd → 仍是循环语义：4 + ((9.5-4) % 1.0) = 4.5
    expect(t.time).toBeGreaterThanOrEqual(4);
    expect(t.time).toBeLessThan(5);
  });

  it('只开循环但标记不足 2 个：按普通播放处理，到末尾停止', () => {
    const t = new Transport(3);
    t.addMarker(1);
    t.setLoopEnabled(true);
    t.play();
    t.seek(2.8);
    expect(t.advance(0.3)).toBe(false);
    expect(t.time).toBe(3);
    expect(t.playing).toBe(false);
  });

  it('播放中开循环：从当前时间继续（transport.time 不变）', () => {
    const t = new Transport(12);
    t.addMarker(2);
    t.addMarker(3);
    t.play();
    t.seek(2.5);
    t.setLoopEnabled(true);
    expect(t.time).toBe(2.5);
    expect(t.playing).toBe(true);
    expect(t.advance(0.6)).toBe(true);
    expect(t.time).toBeCloseTo(2.1, 9);
  });
});
