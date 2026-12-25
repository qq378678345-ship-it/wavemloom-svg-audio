import { describe, expect, it } from 'vitest';
import { readText } from './helpers';

interface Pair {
  ink: string;
  inkHex: string;
  bg: string;
  bgHex: string;
  ratio: number;
  min: number;
  kind: 'text' | 'ui';
}
interface Tokens {
  color: Record<string, string>;
  contrast: Pair[];
  touch: { minTargetPx: number; dragThresholdPx: number; handleHitWidthPx: number };
  motion: { normalRefreshHz: number; reducedMotionRefreshHz: number };
  views: Record<string, [number, number]>;
}

const tokens = JSON.parse(readText('../inputs/design-tokens.json')) as Tokens;
const css = readText('src/styles.css');
const indexHtml = readText('index.html');
const mainTs = readText('src/main.ts');
const colorTs = readText('src/svg/color.ts');
const transportTs = readText('src/transport.ts');
const timelineTs = readText('src/timeline.ts');

function lum(hex: string): number {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe('设计令牌与对比度（WCAG AA）', () => {
  it('26 组配色对：重算比值与令牌一致，全部 ≥ 各自阈值', () => {
    expect(tokens.contrast.length).toBe(26);
    let worst = Infinity;
    for (const p of tokens.contrast) {
      const r = ratio(p.inkHex, p.bgHex);
      expect(Math.abs(r - p.ratio)).toBeLessThan(0.02);
      expect(r).toBeGreaterThanOrEqual(p.min);
      expect(['text', 'ui']).toContain(p.kind);
      if (p.kind === 'text') expect(p.min).toBeGreaterThanOrEqual(4.5);
      if (p.kind === 'ui') expect(p.min).toBeGreaterThanOrEqual(3);
      worst = Math.min(worst, r);
    }
    expect(worst).toBeGreaterThan(6);
  });

  it('主文字（ink / ink2 / accentInk）对比度全部 ≥ 6.5；最低一对为 ink3 on panel2（6.23）', () => {
    const primary = tokens.contrast.filter((p) => ['ink', 'ink2', 'accentInk'].includes(p.ink));
    expect(primary.length).toBe(9);
    for (const p of primary) expect(p.ratio).toBeGreaterThanOrEqual(6.5);
    const min = tokens.contrast.reduce((a, b) => (b.ratio < a.ratio ? b : a));
    expect(min.ink).toBe('ink3');
    expect(min.bg).toBe('panel2');
    expect(min.ratio).toBeCloseTo(6.23, 1);
    const uiMin = Math.min(...tokens.contrast.filter((p) => p.kind === 'ui').map((p) => p.ratio));
    expect(uiMin).toBeGreaterThanOrEqual(7);
  });

  it('焦点环 / 触控 / 动效令牌：44px 目标、3px 焦点环、reduced-motion 4Hz', () => {
    expect(tokens.touch.minTargetPx).toBe(44);
    expect(tokens.touch.dragThresholdPx).toBe(4);
    expect(tokens.motion.reducedMotionRefreshHz).toBe(4);
    expect(css).toContain('min-height: 44px');
    expect(css).toContain('min-width: 44px');
    expect(css).toContain('outline: 3px solid var(--focus)');
    expect(css).toContain('outline-offset: 2px');
    expect(css).toContain('.btn:focus-visible');
    expect(css).toContain('.btn:hover:not(:disabled)');
    expect(css).toContain('.btn:disabled');
    expect(css).toContain('opacity: 0.42');
    expect(css).toContain('cursor: not-allowed');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(mainTs).toContain("matchMedia('(prefers-reduced-motion: reduce)')");
    expect(mainTs).toContain('setInterval(() => tick(), 250)');
  });

  it('令牌不漂移：22 个颜色令牌全部以字面量出现在 styles.css', () => {
    const keys = Object.keys(tokens.color);
    expect(keys.length).toBe(22);
    for (const k of keys) {
      const hex = tokens.color[k].toLowerCase();
      expect(css.toLowerCase()).toContain(hex);
      expect(css).toContain(`--${k.replace(/([a-z])([A-Z0-9])/g, '$1-$2').toLowerCase()}: ${hex}`);
    }
    expect(keys.every((k) => /^#[0-9a-f]{6}$/.test(tokens.color[k]))).toBe(true);
  });

  it('热力色带与令牌 heat.stops 一致；声谱/频谱柱都走 colorFor', () => {
    const stops = tokens as unknown as { heat: { stops: [number, string][] } };
    for (const [v, hex] of stops.heat.stops) {
      expect(colorTs).toContain(hex);
      expect(v).toBeGreaterThanOrEqual(0);
    }
    expect(readText('src/svg/spectrogramView.ts')).toContain("fill: colorFor(v)");
    expect(readText('src/svg/spectrumView.ts')).toContain("bar.setAttribute('fill', colorFor(v))");
  });
});

describe('页面语义、控件与源码契约', () => {
  it('index.html：中文 lang、主题 meta、跳过链接、warp 容器与所有控件 id 齐全', () => {
    expect(indexHtml).toContain('<html lang="zh-CN"');
    expect(indexHtml).toContain('name="topic-id" content="WaveLoom-SVGAudio-v1"');
    expect(indexHtml).toContain('class="skip-link" href="#waveform"');
    for (const id of [
      'btn-play',
      'btn-loop',
      'btn-marker',
      'btn-clear-markers',
      'btn-reset-zoom',
      'hud-time',
      'hud-range',
      'hud-cursor',
      'hud-markers',
      'hud-state',
      'waveform-wrap',
      'overview-wrap',
      'spectrum-wrap',
      'spectrogram-wrap',
      'sr-status',
      'fatal',
    ]) {
      expect(indexHtml).toContain(`id="${id}"`);
    }
    for (const t of ['btn-play', 'btn-loop', 'btn-marker', 'btn-clear-markers', 'btn-reset-zoom', 'hud-time', 'hud-range', 'hud-cursor', 'hud-markers', 'hud-state', 'sr-status', 'topic-id']) {
      expect(indexHtml).toContain(`data-testid="${t}"`);
    }
    expect(indexHtml).toContain('role="status" aria-live="polite"');
    expect(indexHtml).toContain('type="button"');
    expect(indexHtml).toContain('aria-pressed="false"');
    expect(indexHtml).not.toMatch(/<script[^>]+src="https?:/);
    expect(indexHtml).not.toMatch(/<link[^>]+href="https?:/);
  });

  it('main.ts：四视图装配、三种输入路径、键盘映射与状态接口', () => {
    for (const s of [
      'createWaveformView',
      'createOverviewView',
      'createSpectrumView',
      'createSpectrogramView',
      "from './dsp/wav'",
      "from './dsp/bands'",
      "from './transport'",
      "fetch(SAMPLE_WAV)",
      "case ' '",
      "case 'ArrowRight'",
      "case 'ArrowLeft'",
      "case 'Home'",
      "case 'End'",
      "case 'm'",
      "case 'Delete'",
      "case 'l'",
      "setPointerCapture",
      'prefers-reduced-motion: reduce',
      'window as unknown as { __wavem',
      "html.dataset.ready = '1'",
    ]) {
      expect(mainTs).toContain(s);
    }
    expect(mainTs).not.toMatch(/from ['"](react|vue|svelte|d3|chart|three|plotly|echarts)/i);
    expect(indexHtml).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
  });

  it('视图模块：波形 1000×300、总览 1000×96、频谱 1000×300、声谱 1000×300 与令牌一致', () => {
    expect(tokens.views.waveform).toEqual([1000, 300]);
    expect(tokens.views.overview).toEqual([1000, 96]);
    expect(tokens.views.spectrum).toEqual([1000, 300]);
    expect(tokens.views.spectrogram).toEqual([1000, 300]);
    expect(readText('src/svg/waveformView.ts')).toContain('export const WF_W = 1000');
    expect(readText('src/svg/waveformView.ts')).toContain('export const WF_H = 300');
    expect(readText('src/svg/overviewView.ts')).toContain('export const OV_H = 96');
    expect(readText('src/svg/spectrumView.ts')).toContain('export const SP_H = 300');
    expect(readText('src/svg/spectrogramView.ts')).toContain('export const SG_H = 300');
    expect(readText('src/svg/spectrogramView.ts')).toContain("'data-testid': 'sg-cell'");
    expect(readText('src/svg/spectrumView.ts')).toContain("'data-testid': 'sp-bar'");
  });

  it('频带常量与规则一致：64 带、40–16000 Hz、−72 dB 下限、FFT 1024、hop 512/2048', () => {
    const bandsTs = readText('src/dsp/bands.ts');
    for (const s of ['BANDS = 64', 'F_MIN = 40', 'F_MAX = 16000', 'DB_FLOOR = -72', 'FFT_N = 1024', 'LIVE_HOP = 512', 'SPECTRO_HOP = 2048']) {
      expect(bandsTs).toContain(s);
    }
    expect(timelineTs).toContain('f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10');
    expect(transportTs).toContain('export class Transport');
    expect(transportTs).toContain('loopRegion()');
    expect(transportTs).toContain('removeNearest(');
  });

  it('运行时零第三方依赖：package.json 无 dependencies，仅构建/测试期 devDependencies', () => {
    const pkg = JSON.parse(readText('package.json')) as { dependencies?: Record<string, string>; devDependencies: Record<string, string> };
    expect(pkg.dependencies === undefined || Object.keys(pkg.dependencies).length === 0).toBe(true);
    expect(Object.keys(pkg.devDependencies).sort()).toEqual(['@playwright/test', '@types/node', 'typescript', 'vite', 'vitest']);
    for (const k of Object.keys(pkg.devDependencies)) expect(k).not.toMatch(/yaml/i);
  });
});
