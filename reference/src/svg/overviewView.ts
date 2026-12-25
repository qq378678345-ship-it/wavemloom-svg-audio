// svg/overviewView.ts —— 总览条：整段 12 s 缩略波形 + 选区（框选 / 两侧把手）+ 选区外降饱和遮罩 + 标记 + 播放头
import { el } from './waveformView';
import type { ColumnStats } from '../dsp/waveform';
import type { Marker } from '../transport';

export const OV_W = 1000;
export const OV_H = 96;
export const OV_X0 = 14;
export const OV_X1 = 986;
export const OV_Y0 = 10;
export const OV_Y1 = 78;
export const OV_HANDLE_W = 12;

function f2(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

export interface OverviewView {
  svg: SVGSVGElement;
  setSelection(a: number, b: number): void;
  setTime(t: number): void;
  setMarkers(markers: Marker[]): void;
  timeOfClientX(clientX: number): number;
  /** 返回命中的拖拽目标：left/right 把手或 brush 空白区 */
  hitTest(target: EventTarget | null, clientX: number): 'left' | 'right' | 'brush';
  selectionRect(): DOMRect;
  handleRects(): { left: DOMRect; right: DOMRect };
}

export function createOverviewView(mount: HTMLElement, duration: number, stats: ColumnStats): OverviewView {
  const svg = el('svg', {
    id: 'overview',
    'data-testid': 'overview',
    class: 'view view-ov',
    viewBox: `0 0 ${OV_W} ${OV_H}`,
    role: 'img',
    'aria-label': '总览条：拖拽框选缩放，拖动两侧把手调整选区',
  });
  const midY = (OV_Y0 + OV_Y1) / 2;
  const amp = (OV_Y1 - OV_Y0) / 2;
  const yOf = (v: number): number => midY - v * amp;

  svg.appendChild(el('rect', { class: 'ov-bg', x: 0, y: 0, width: OV_W, height: OV_H, rx: 8 }));
  // 缩略峰值
  let d = '';
  const n = stats.columns;
  for (let i = 0; i < n; i++) {
    const x = OV_X0 + ((i + 0.5) / n) * (OV_X1 - OV_X0);
    d += `${i === 0 ? 'M' : 'L'}${f2(x)} ${f2(yOf(stats.max[i]))}`;
  }
  for (let i = n - 1; i >= 0; i--) {
    const x = OV_X0 + ((i + 0.5) / n) * (OV_X1 - OV_X0);
    d += `L${f2(x)} ${f2(yOf(stats.min[i]))}`;
  }
  const peak = el('path', { class: 'ov-peak', 'data-testid': 'ov-peak', d: d + 'Z' });
  svg.appendChild(peak);
  svg.appendChild(el('line', { x1: OV_X0, x2: OV_X1, y1: f2(midY), y2: f2(midY), class: 'ov-zero' }));

  // 选区外遮罩（降饱和 / 压暗）
  const dimL = el('rect', { class: 'ov-dim', 'data-testid': 'ov-dim-left', x: 0, y: OV_Y0, width: 0, height: OV_Y1 - OV_Y0 });
  const dimR = el('rect', { class: 'ov-dim', 'data-testid': 'ov-dim-right', x: 0, y: OV_Y0, width: 0, height: OV_Y1 - OV_Y0 });
  svg.appendChild(dimL);
  svg.appendChild(dimR);

  const sel = el('rect', {
    class: 'ov-selection',
    'data-testid': 'ov-selection',
    x: OV_X0,
    y: OV_Y0,
    width: OV_X1 - OV_X0,
    height: OV_Y1 - OV_Y0,
    rx: 2,
  });
  svg.appendChild(sel);

  const gMarkers = el('g', { class: 'ov-markers' });
  svg.appendChild(gMarkers);

  const hL = el('rect', {
    class: 'ov-handle',
    'data-testid': 'ov-handle-left',
    'data-handle': 'left',
    x: OV_X0 - OV_HANDLE_W / 2,
    y: OV_Y0 - 4,
    width: OV_HANDLE_W,
    height: OV_Y1 - OV_Y0 + 8,
    rx: 4,
  });
  const hR = el('rect', {
    class: 'ov-handle',
    'data-testid': 'ov-handle-right',
    'data-handle': 'right',
    x: OV_X1 - OV_HANDLE_W / 2,
    y: OV_Y0 - 4,
    width: OV_HANDLE_W,
    height: OV_Y1 - OV_Y0 + 8,
    rx: 4,
  });
  svg.appendChild(hL);
  svg.appendChild(hR);

  const playhead = el('line', { class: 'ov-playhead', 'data-testid': 'ov-playhead', x1: OV_X0, x2: OV_X0, y1: OV_Y0 - 4, y2: OV_Y1 + 4 });
  svg.appendChild(playhead);

  const scaleRow = el('g', { class: 'ov-scale' });
  for (const t of [0, 2, 4, 6, 8, 10, 12]) {
    const x = f2(OV_X0 + (t / duration) * (OV_X1 - OV_X0));
    const label = el('text', { x, y: OV_H - 4, class: 'ov-scale-label', 'text-anchor': t === 0 ? 'start' : t === duration ? 'end' : 'middle' });
    label.textContent = `${t}s`;
    scaleRow.appendChild(label);
  }
  svg.appendChild(scaleRow);

  mount.appendChild(svg);

  const xOf = (t: number): number => OV_X0 + (Math.max(0, Math.min(duration, t)) / duration) * (OV_X1 - OV_X0);

  function setSelection(a: number, b: number): void {
    const xa = xOf(a);
    const xb = xOf(b);
    sel.setAttribute('x', f2(xa));
    sel.setAttribute('width', f2(Math.max(1, xb - xa)));
    sel.setAttribute('data-range', `${a.toFixed(3)}-${b.toFixed(3)}`);
    hL.setAttribute('x', f2(xa - OV_HANDLE_W / 2));
    hR.setAttribute('x', f2(xb - OV_HANDLE_W / 2));
    dimL.setAttribute('x', f2(OV_X0));
    dimL.setAttribute('width', f2(Math.max(0, xa - OV_X0)));
    dimR.setAttribute('x', f2(xb));
    dimR.setAttribute('width', f2(Math.max(0, OV_X1 - xb)));
    const zoomed = a > 1e-6 || b < duration - 1e-6;
    svg.classList.toggle('is-zoomed', zoomed);
  }

  function setTime(t: number): void {
    const x = f2(xOf(t));
    playhead.setAttribute('x1', x);
    playhead.setAttribute('x2', x);
  }

  function setMarkers(markers: Marker[]): void {
    while (gMarkers.firstChild) gMarkers.removeChild(gMarkers.firstChild);
    for (const m of markers) {
      gMarkers.appendChild(el('rect', { x: f2(xOf(m.t) - 1.5), y: OV_Y0 - 5, width: 3, height: 12, rx: 1, class: 'ov-marker' }));
    }
  }

  function timeOfClientX(clientX: number): number {
    const r = svg.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * OV_W;
    const u = Math.max(0, Math.min(1, (vx - OV_X0) / (OV_X1 - OV_X0)));
    return u * duration;
  }

  function selectionRect(): DOMRect {
    return sel.getBoundingClientRect();
  }

  function handleRects(): { left: DOMRect; right: DOMRect } {
    return { left: hL.getBoundingClientRect(), right: hR.getBoundingClientRect() };
  }

  function hitTest(target: EventTarget | null, clientX: number): 'left' | 'right' | 'brush' {
    const data = target instanceof Element ? target.getAttribute('data-handle') : null;
    if (data === 'left') return 'left';
    if (data === 'right') return 'right';
    // 容错：指针落在把手 6px 邻域内（即便事件目标是 svg 本身）
    const hr = handleRects();
    if (Math.abs(clientX - (hr.left.left + hr.left.width / 2)) <= 8) return 'left';
    if (Math.abs(clientX - (hr.right.left + hr.right.width / 2)) <= 8) return 'right';
    return 'brush';
  }

  setSelection(0, duration);
  return { svg, setSelection, setTime, setMarkers, timeOfClientX, hitTest, selectionRect, handleRects };
}
