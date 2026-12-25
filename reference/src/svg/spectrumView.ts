// svg/spectrumView.ts —— 频谱柱：播放头所在 STFT 帧（hop 512）的 64 个对数频带能量（0 dB ~ −72 dB）
import { bandEdges, BANDS } from '../dsp/bands';
import { colorFor } from './color';
import { el } from './waveformView';

export const SP_W = 1000;
export const SP_H = 300;
export const SP_X0 = 56;
export const SP_X1 = 986;
export const SP_Y0 = 18;
export const SP_Y1 = 252;

function f2(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

export interface SpectrumView {
  svg: SVGSVGElement;
  setValues(values: ArrayLike<number>): void;
  setTime(t: number): void;
  bars(): SVGRectElement[];
}

export function freqAxisLabels(freqs: number[]): { band: number; label: string }[] {
  const e = bandEdges();
  return freqs.map((f) => {
    let b = 0;
    for (let i = 0; i < BANDS; i++) if (e[i] <= f && (f < e[i + 1] || i === BANDS - 1)) b = i;
    return { band: b, label: f >= 1000 ? `${f / 1000}k` : `${f}` };
  });
}

export function createSpectrumView(mount: HTMLElement): SpectrumView {
  const svg = el('svg', {
    id: 'spectrum',
    'data-testid': 'spectrum',
    class: 'view view-sp',
    viewBox: `0 0 ${SP_W} ${SP_H}`,
    role: 'img',
    'aria-label': '频谱柱：当前播放头所在帧的 64 个频带能量',
  });
  svg.appendChild(el('rect', { class: 'sp-bg', x: 0, y: 0, width: SP_W, height: SP_H, rx: 10 }));

  const plotH = SP_Y1 - SP_Y0;
  // dB 参考线：0 / −18 / −36 / −54 / −72 dB
  for (const db of [0, -18, -36, -54, -72]) {
    const v = (db + 72) / 72;
    const y = f2(SP_Y1 - v * plotH);
    svg.appendChild(el('line', { x1: SP_X0, x2: SP_X1, y1: y, y2: y, class: 'sp-guide' }));
    const label = el('text', { x: SP_X0 - 8, y: f2(Number(y) + 3.5), class: 'sp-db-label', 'text-anchor': 'end' });
    label.textContent = db === 0 ? '0 dB' : `−${Math.abs(db)}`;
    svg.appendChild(label);
  }
  svg.appendChild(el('line', { x1: SP_X0, x2: SP_X1, y1: SP_Y1, y2: SP_Y1, class: 'sp-baseline' }));

  const gBars = el('g', { class: 'sp-bars', 'data-testid': 'sp-bars' });
  svg.appendChild(gBars);
  const barW = (SP_X1 - SP_X0) / BANDS;
  const barEls: SVGRectElement[] = [];
  for (let b = 0; b < BANDS; b++) {
    const bar = el('rect', {
      class: 'sp-bar',
      'data-testid': 'sp-bar',
      'data-band': b,
      'data-v': '0',
      x: f2(SP_X0 + b * barW + 1.2),
      y: f2(SP_Y1 - 2),
      width: f2(barW - 2.4),
      height: 2,
      rx: 1.5,
      fill: colorFor(0),
    });
    barEls.push(bar);
    gBars.appendChild(bar);
  }

  // 频率轴标签（频带中心）
  for (const { band, label } of freqAxisLabels([40, 100, 250, 500, 1000, 2000, 4000, 8000, 16000])) {
    const x = f2(SP_X0 + (band + 0.5) * barW);
    const t = el('text', { x, y: SP_Y1 + 22, class: 'sp-freq-label', 'text-anchor': 'middle' });
    t.textContent = label;
    svg.appendChild(t);
  }

  const head = el('line', { class: 'sp-head', 'data-testid': 'sp-playhead', x1: 0, x2: 0, y1: SP_Y0 - 6, y2: SP_Y1 + 6, visibility: 'hidden' });
  svg.appendChild(head);

  mount.appendChild(svg);

  function setValues(values: ArrayLike<number>): void {
    for (let b = 0; b < BANDS; b++) {
      const v = Math.max(0, Math.min(1, values[b] ?? 0));
      const h = Math.max(2, v * plotH);
      const y = SP_Y1 - h;
      const bar = barEls[b];
      bar.setAttribute('y', f2(y));
      bar.setAttribute('height', f2(h));
      bar.setAttribute('fill', colorFor(v));
      bar.setAttribute('data-v', v.toFixed(4));
    }
  }

  function setTime(t: number): void {
    void t;
    head.setAttribute('visibility', 'hidden');
  }

  return { svg, setValues, setTime, bars: () => barEls.slice() };
}
