// svg/spectrogramView.ts —— 声谱热力图：258 列（hop 2048）× 64 频带，每格一个 <rect>，fill = colorFor(v)
import { bandEdges, BANDS, SPECTRO_HOP, FFT_N } from '../dsp/bands';
import { colorFor } from './color';
import { el } from './waveformView';

export const SG_W = 1000;
export const SG_H = 300;
export const SG_X0 = 56;
export const SG_X1 = 914;
export const SG_Y0 = 16;
export const SG_Y1 = 252;

function f2(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

export interface SpectrogramView {
  svg: SVGSVGElement;
  setTime(t: number): void;
  cellCount(): number;
}

export function createSpectrogramView(
  mount: HTMLElement,
  opts: { values: Float32Array; cols: number; sr: number; duration: number }
): SpectrogramView {
  const { values, cols, sr, duration } = opts;
  const svg = el('svg', {
    id: 'spectrogram',
    'data-testid': 'spectrogram',
    class: 'view view-sg',
    viewBox: `0 0 ${SG_W} ${SG_H}`,
    role: 'img',
    'aria-label': '声谱热力图：258 列 × 64 频带，颜色越亮能量越强',
  });
  const title = el('title');
  title.textContent = '声谱热力图：横轴时间 0–12 s，纵轴 40 Hz–16 kHz 对数频带，亮黄为强能量';
  svg.appendChild(title);
  svg.appendChild(el('rect', { class: 'sg-bg', x: 0, y: 0, width: SG_W, height: SG_H, rx: 10 }));

  const plotW = SG_X1 - SG_X0;
  const plotH = SG_Y1 - SG_Y0;
  const cellW = plotW / cols;
  const cellH = plotH / BANDS;

  const cells: SVGRectElement[] = [];
  for (let c = 0; c < cols; c++) {
    const x = f2(SG_X0 + c * cellW);
    for (let b = 0; b < BANDS; b++) {
      const v = Math.max(0, Math.min(1, values[c * BANDS + b]));
      // b=0 为最低频带，画在最下方
      const y = f2(SG_Y1 - (b + 1) * cellH);
      const r = el('rect', {
        class: 'sg-cell',
        'data-testid': 'sg-cell',
        'data-col': c,
        'data-band': b,
        'data-v': v.toFixed(4),
        x,
        y,
        width: f2(cellW + 0.35),
        height: f2(cellH + 0.35),
        fill: colorFor(v),
      });
      cells.push(r);
      svg.appendChild(r);
    }
  }

  // 频率轴标签（右侧）：把目标频率落到所在频带中心
  const e = bandEdges();
  for (const f of [100, 250, 500, 1000, 2000, 4000, 8000, 16000]) {
    let b = 0;
    for (let i = 0; i < BANDS; i++) if (e[i] <= f && (f < e[i + 1] || i === BANDS - 1)) b = i;
    const y = f2(SG_Y1 - (b + 0.5) * cellH + 3.5);
    const t = el('text', { x: SG_X1 + 6, y, class: 'sg-freq-label' });
    t.textContent = f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`;
    svg.appendChild(t);
  }

  // 时间轴标签（底部）：每 1 s 一格主刻度、每 2 s 标字
  const frameT = (FFT_N / 2) / sr; // 每列中心对应的“瞬时”偏移（窗中心）
  for (let t = 0; t <= duration; t++) {
    const c = Math.min(cols - 1, Math.max(0, Math.floor((t * sr) / SPECTRO_HOP)));
    const xr = SG_X0 + (c + 0.5) * cellW;
    svg.appendChild(el('line', { x1: f2(xr), x2: f2(xr), y1: SG_Y1, y2: SG_Y1 + 4, class: 'sg-tick' }));
    if (t % 2 === 0) {
      const lab = el('text', { x: f2(Math.min(SG_X1 - 6, Math.max(SG_X0 + 6, xr))), y: SG_Y1 + 20, class: 'sg-time-label', 'text-anchor': 'middle' });
      lab.textContent = `${t} s`;
      svg.appendChild(lab);
    }
  }
  void frameT;

  const head = el('line', { class: 'sg-playhead', 'data-testid': 'sg-playhead', x1: SG_X0, x2: SG_X0, y1: SG_Y0 - 4, y2: SG_Y1 + 4 });
  svg.appendChild(head);

  mount.appendChild(svg);

  const xOf = (t: number): number => SG_X0 + (Math.max(0, Math.min(duration, t)) / duration) * plotW;
  function setTime(t: number): void {
    const x = f2(xOf(t));
    head.setAttribute('x1', x);
    head.setAttribute('x2', x);
  }
  setTime(0);
  return { svg, setTime, cellCount: () => cells.length };
}
