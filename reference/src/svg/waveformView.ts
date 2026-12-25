// svg/waveformView.ts —— 主波形视图（峰值包络多边形 + RMS 能量带 + 刻度 + 标记 + 循环区 + 播放头 + 悬停线）
import type { ColumnStats } from '../dsp/waveform';
import type { Marker } from '../transport';
import { timeTicks, type Tick } from '../timeline';

const NS = 'http://www.w3.org/2000/svg';
export const WF_W = 1000;
export const WF_H = 300;
export const WF_X0 = 56;
export const WF_X1 = 988;
export const WF_Y0 = 18;
export const WF_Y1 = 252;

export function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function f2(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

export interface WaveformView {
  svg: SVGSVGElement;
  setStats(stats: ColumnStats, z0: number, z1: number): Tick[];
  setTime(t: number): void;
  setDecor(markers: Marker[], loop: [number, number] | null): void;
  setHover(col: number | null): void;
  xOfTime(t: number): number;
  /** 视口坐标(clientX) → 当前缩放窗口内的时间(s) */
  timeOfClientX(clientX: number): number;
  /** 视口坐标(clientX) → 列下标（0..columns-1）或 -1 */
  colOfClientX(clientX: number): number;
  ticks(): Tick[];
  columns(): number;
}

export function createWaveformView(mount: HTMLElement, duration: number): WaveformView {
  const svg = el('svg', {
    id: 'waveform',
    'data-testid': 'waveform',
    class: 'view view-wf',
    viewBox: `0 0 ${WF_W} ${WF_H}`,
    role: 'img',
    'aria-label': '波形视图：峰值包络与 RMS 能量带',
  });
  const title = el('title', { id: 'wf-title' });
  title.textContent = '波形视图：峰值包络（青色填充）与 RMS 能量带（蓝色）';
  svg.appendChild(title);

  svg.appendChild(el('rect', { class: 'wf-bg', x: 0, y: 0, width: WF_W, height: WF_H, rx: 10 }));
  const gGrid = el('g', { class: 'wf-grid', 'data-testid': 'wf-grid' });
  const gAmp = el('g', { class: 'wf-amp-grid' });
  gGrid.appendChild(gAmp);
  const gTicks = el('g', { class: 'wf-time-grid' });
  gGrid.appendChild(gTicks);
  svg.appendChild(gGrid);

  const midY = (WF_Y0 + WF_Y1) / 2;
  const amp = (WF_Y1 - WF_Y0) / 2;
  const yOf = (v: number): number => midY - v * amp;

  // 振幅参考线与标签（±1、±0.5、0）
  const ampLines = el('g', { class: 'wf-amp-lines' });
  gAmp.appendChild(ampLines);
  for (const v of [1, 0.5, 0, -0.5, -1]) {
    const y = yOf(v);
    ampLines.appendChild(
      el('line', { x1: WF_X0, x2: WF_X1, y1: f2(y), y2: f2(y), class: v === 0 ? 'wf-zero' : 'wf-guide' })
    );
    const lab = el('text', { x: WF_X0 - 8, y: f2(y + 3.5), class: 'wf-amp-label', 'text-anchor': 'end' });
    lab.textContent = v === 0 ? '0' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(1);
    gAmp.appendChild(lab);
  }

  const loopRect = el('rect', { class: 'wf-loop', 'data-testid': 'wf-loop', x: 0, y: WF_Y0, width: 0, height: WF_Y1 - WF_Y0, visibility: 'hidden' });
  svg.appendChild(loopRect);

  const pathRms = el('path', { class: 'wf-rms', 'data-testid': 'wf-rms', d: '' });
  const pathPeak = el('path', { class: 'wf-peak', 'data-testid': 'wf-peak', d: '' });
  // RMS 在下层、峰值包络在上层
  svg.appendChild(pathRms);
  svg.appendChild(pathPeak);

  const gMarkers = el('g', { class: 'wf-markers', 'data-testid': 'wf-markers' });
  svg.appendChild(gMarkers);

  const hoverLine = el('line', { class: 'wf-hover', 'data-testid': 'wf-hover', x1: 0, x2: 0, y1: WF_Y0, y2: WF_Y1, visibility: 'hidden' });
  svg.appendChild(hoverLine);

  const playhead = el('line', { class: 'wf-playhead', 'data-testid': 'wf-playhead', x1: WF_X0, x2: WF_X0, y1: WF_Y0 - 4, y2: WF_Y1 + 4 });
  svg.appendChild(playhead);
  const playheadCap = el('path', { class: 'wf-playhead-cap', 'data-testid': 'wf-playhead-cap', d: '' });
  svg.appendChild(playheadCap);

  mount.appendChild(svg);

  let z0 = 0;
  let z1 = duration;
  let cols = 0;
  let curTicks: Tick[] = [];

  function setStats(stats: ColumnStats, a: number, b: number): Tick[] {
    z0 = a;
    z1 = b;
    cols = stats.columns;
    const xOf = (t: number): number => WF_X0 + ((t - z0) / (z1 - z0)) * (WF_X1 - WF_X0);
    // 峰值包络：先沿上沿（max）向右，再沿下沿（min）向左闭合
    let dp = '';
    let dr = '';
    const n = stats.columns;
    for (let i = 0; i < n; i++) {
      const x = WF_X0 + ((i + 0.5) / n) * (WF_X1 - WF_X0);
      dp += `${i === 0 ? 'M' : 'L'}${f2(x)} ${f2(yOf(stats.max[i]))}`;
      dr += `${i === 0 ? 'M' : 'L'}${f2(x)} ${f2(yOf(stats.rms[i]))}`;
    }
    for (let i = n - 1; i >= 0; i--) {
      const x = WF_X0 + ((i + 0.5) / n) * (WF_X1 - WF_X0);
      dp += `L${f2(x)} ${f2(yOf(stats.min[i]))}`;
      dr += `L${f2(x)} ${f2(yOf(-stats.rms[i]))}`;
    }
    pathPeak.setAttribute('d', dp + 'Z');
    pathRms.setAttribute('d', dr + 'Z');
    pathPeak.setAttribute('data-columns', String(n));

    // 时间刻度（1-2-5 规则）
    while (gTicks.firstChild) gTicks.removeChild(gTicks.firstChild);
    curTicks = timeTicks(z0, z1, 8);
    for (const tk of curTicks) {
      const x = f2(xOf(tk.t));
      gTicks.appendChild(el('line', { x1: x, x2: x, y1: WF_Y0, y2: WF_Y1, class: 'wf-tick' }));
      const label = el('text', { x, y: WF_Y1 + 22, class: 'wf-tick-label', 'text-anchor': 'middle', 'data-tick': tk.label });
      label.textContent = tk.label === '0' || tk.label === '0.0' || tk.label === '0.00' ? `0 s` : `${tk.label} s`;
      gTicks.appendChild(label);
    }
    return curTicks;
  }

  function xOfTime(t: number): number {
    return WF_X0 + ((t - z0) / (z1 - z0)) * (WF_X1 - WF_X0);
  }

  function setTime(t: number): void {
    const x = f2(xOfTime(Math.max(z0, Math.min(z1, t))));
    playhead.setAttribute('x1', x);
    playhead.setAttribute('x2', x);
    playheadCap.setAttribute('d', `M${Number(x) - 6} ${WF_Y0 - 4}L${Number(x) + 6} ${WF_Y0 - 4}L${Number(x)} ${WF_Y0 + 6}Z`);
  }

  function setDecor(markers: Marker[], loop: [number, number] | null): void {
    while (gMarkers.firstChild) gMarkers.removeChild(gMarkers.firstChild);
    markers.forEach((m, idx) => {
      if (m.t < z0 - 1e-9 || m.t > z1 + 1e-9) return;
      const x = f2(xOfTime(m.t));
      gMarkers.appendChild(el('line', { x1: x, x2: x, y1: WF_Y0, y2: WF_Y1, class: 'wf-marker-line', 'data-testid': `wf-marker-${idx + 1}` }));
      const flag = el('rect', { x: Number(x) - 1, y: WF_Y0 - 2, width: 30, height: 15, rx: 4, class: 'wf-marker-flag' });
      gMarkers.appendChild(flag);
      const label = el('text', { x: Number(x) + 14, y: WF_Y0 + 9, class: 'wf-marker-label', 'text-anchor': 'middle' });
      label.textContent = `M${idx + 1}`;
      gMarkers.appendChild(label);
    });
    if (loop) {
      const xa = Math.max(WF_X0, xOfTime(loop[0]));
      const xb = Math.min(WF_X1, xOfTime(loop[1]));
      if (xb > xa) {
        loopRect.setAttribute('x', f2(xa));
        loopRect.setAttribute('width', f2(xb - xa));
        loopRect.setAttribute('visibility', 'visible');
        loopRect.setAttribute('data-range', `${loop[0].toFixed(3)}-${loop[1].toFixed(3)}`);
        return;
      }
    }
    loopRect.setAttribute('visibility', 'hidden');
  }

  function setHover(col: number | null): void {
    if (col === null || col < 0 || col >= cols) {
      hoverLine.setAttribute('visibility', 'hidden');
      return;
    }
    const x = f2(WF_X0 + ((col + 0.5) / cols) * (WF_X1 - WF_X0));
    hoverLine.setAttribute('x1', x);
    hoverLine.setAttribute('x2', x);
    hoverLine.setAttribute('visibility', 'visible');
  }

  function timeOfClientX(clientX: number): number {
    const r = svg.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * WF_W;
    const u = Math.max(0, Math.min(1, (vx - WF_X0) / (WF_X1 - WF_X0)));
    return z0 + u * (z1 - z0);
  }

  function colOfClientX(clientX: number): number {
    if (cols <= 0) return -1;
    const r = svg.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * WF_W;
    const u = (vx - WF_X0) / (WF_X1 - WF_X0);
    if (u < 0 || u > 1) return -1;
    return Math.min(cols - 1, Math.floor(u * cols));
  }

  setTime(0);
  return {
    svg,
    setStats,
    setTime,
    setDecor,
    setHover,
    xOfTime,
    timeOfClientX,
    colOfClientX,
    ticks: () => curTicks.slice(),
    columns: () => cols,
  };
}
