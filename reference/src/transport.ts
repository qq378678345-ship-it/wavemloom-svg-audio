// transport.ts —— 走带与标记的纯逻辑（无 DOM、无 Web Audio，可在 Node 单测）
export interface Marker {
  id: number;
  t: number;
}

export class Transport {
  time = 0;
  playing = false;
  loopEnabled = false;
  markers: Marker[] = [];
  private seq = 0;

  constructor(public readonly duration: number) {
    if (!(duration > 0)) throw new Error('Transport: duration 必须为正');
  }

  /** 循环区间：需至少 2 个标记；返回 [start, end] 或 null */
  loopRegion(): [number, number] | null {
    if (this.markers.length < 2) return null;
    const s = this.markers[0].t;
    const e = this.markers[this.markers.length - 1].t;
    return e - s > 1e-6 ? [s, e] : null;
  }

  activeLoop(): [number, number] | null {
    if (!this.loopEnabled) return null;
    return this.loopRegion();
  }

  seek(t: number): void {
    this.time = Math.max(0, Math.min(this.duration, t));
  }

  step(delta: number): void {
    this.seek(this.time + delta);
  }

  play(): void {
    if (this.playing) return;
    if (this.time >= this.duration - 1e-9) this.time = 0;
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  setLoopEnabled(on: boolean): void {
    this.loopEnabled = on;
  }

  /** 把标记按时间排序；同一毫秒内重复添加则忽略（返回 null） */
  addMarker(t: number): Marker | null {
    const tt = Math.max(0, Math.min(this.duration, t));
    if (this.markers.some((m) => Math.abs(m.t - tt) < 0.001)) return null;
    const m: Marker = { id: ++this.seq, t: tt };
    this.markers.push(m);
    this.markers.sort((a, b) => a.t - b.t);
    return m;
  }

  /** 删除离 t 最近的标记（1 秒内），返回被删者或 null */
  removeNearest(t: number, windowSec = 1): Marker | null {
    if (this.markers.length === 0) return null;
    let best = 0;
    for (let i = 1; i < this.markers.length; i++) {
      if (Math.abs(this.markers[i].t - t) < Math.abs(this.markers[best].t - t)) best = i;
    }
    if (Math.abs(this.markers[best].t - t) > windowSec) return null;
    return this.markers.splice(best, 1)[0];
  }

  clearMarkers(): void {
    this.markers = [];
  }

  /**
   * 推进 dt 秒：循环有效且越过 loopEnd → 绕回 loopStart（取模）；否则到 duration 停止播放。
   * 返回推进后是否仍在播放。
   */
  advance(dt: number): boolean {
    if (!this.playing) return false;
    const loop = this.activeLoop();
    let t = this.time + dt;
    if (loop && t >= loop[1]) {
      const len = loop[1] - loop[0];
      const over = t - loop[1];
      t = loop[0] + (over % len);
      this.time = Math.min(loop[1] - 1e-9, t);
      return true;
    }
    if (t >= this.duration) {
      this.time = this.duration;
      this.playing = false;
      return false;
    }
    this.time = t;
    return true;
  }
}
