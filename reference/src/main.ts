// main.ts —— 声纹织锦 WaveLoom 编排层：加载 WAV → 计算包络 / 频带矩阵 → 渲染四联 SVG → 走带 / 缩放 / 标记
import './styles.css';
import { parseWav, type WavData } from './dsp/wav';
import { columnStats, frameCount, type ColumnStats } from './dsp/waveform';
import { bandMatrix, liveFrameAt, BANDS, FFT_N, LIVE_HOP, SPECTRO_HOP } from './dsp/bands';
import { colorFor } from './svg/color';
import { createWaveformView, type WaveformView } from './svg/waveformView';
import { createOverviewView, type OverviewView } from './svg/overviewView';
import { createSpectrumView, type SpectrumView } from './svg/spectrumView';
import { createSpectrogramView, type SpectrogramView } from './svg/spectrogramView';
import { Transport } from './transport';
import { formatTime, sampleAt, type Tick } from './timeline';

const ENV_COLUMNS = 800;
const OV_COLUMNS = 400;
const MIN_SPAN = 0.05;
const SAMPLE_WAV = './sample.wav';

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const n = document.getElementById(id);
  if (!n) throw new Error(`缺少 DOM 节点 #${id}`);
  return n as T;
}

interface DragState {
  mode: 'left' | 'right' | 'brush';
  pointerId: number;
  startX: number;
  startT: number;
  moved: boolean;
  previewA: number;
  previewB: number;
}

async function boot(): Promise<void> {
  const tBoot = performance.now();
  const html = document.documentElement;
  const wavWrap = byId('waveform-wrap');
  const ovWrap = byId('overview-wrap');
  const spWrap = byId('spectrum-wrap');
  const sgWrap = byId('spectrogram-wrap');
  const hudTime = byId('hud-time');
  const hudRange = byId('hud-range');
  const hudCursor = byId('hud-cursor');
  const hudMarkers = byId('hud-markers');
  const hudState = byId('hud-state');
  const btnPlay = byId<HTMLButtonElement>('btn-play');
  const btnLoop = byId<HTMLButtonElement>('btn-loop');
  const btnMarker = byId<HTMLButtonElement>('btn-marker');
  const btnClear = byId<HTMLButtonElement>('btn-clear-markers');
  const btnResetZoom = byId<HTMLButtonElement>('btn-reset-zoom');
  const srStatus = byId('sr-status');

  // 1) 读取并解析 WAV（唯一的网络请求）
  const resp = await fetch(SAMPLE_WAV);
  if (!resp.ok) throw new Error(`加载 sample.wav 失败：HTTP ${resp.status}`);
  const wav: WavData = parseWav(await resp.arrayBuffer());
  const samples = wav.samples;
  const sr = wav.sampleRate;
  const L = samples.length;
  const duration = L / sr;
  const f32 = Float32Array.from(samples);

  // 2) 一次性计算：包络 / 帧 RMS / 两个 STFT 频带矩阵
  const tCalc = performance.now();
  const fullStats = columnStats(samples, 0, L, ENV_COLUMNS);
  const ovStats = columnStats(samples, 0, L, OV_COLUMNS);
  const live = bandMatrix(samples, sr, LIVE_HOP, FFT_N);
  const spec = bandMatrix(samples, sr, SPECTRO_HOP, FFT_N);
  const computeMs = Math.round((performance.now() - tCalc) * 10) / 10;
  const liveFrames = frameCount(L, FFT_N, LIVE_HOP);
  const spectroCols = frameCount(L, FFT_N, SPECTRO_HOP);

  // 3) 视图
  const wave: WaveformView = createWaveformView(wavWrap, duration);
  const ov: OverviewView = createOverviewView(ovWrap, duration, ovStats);
  const spectrum: SpectrumView = createSpectrumView(spWrap);
  const sg: SpectrogramView = createSpectrogramView(sgWrap, { values: spec.values, cols: spectroCols, sr, duration });

  // 4) 状态
  const transport = new Transport(duration);
  let zoomA = 0;
  let zoomB = duration;
  let curStats: ColumnStats = fullStats;
  let hoverCol: number | null = null;
  let spectrumFrame = -1;
  let drag: DragState | null = null;

  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = mq.matches;

  // ---- Web Audio：仅用于播放；时钟优先取 AudioContext.currentTime，不可用时退回 performance.now ----
  let ctx: AudioContext | null = null;
  let audioBuf: AudioBuffer | null = null;
  let srcNode: AudioBufferSourceNode | null = null;
  let audioActive = false;
  let audioStartCtx = 0;
  let audioStartOffset = 0;
  let audioStartWall = 0;
  let perfStart = 0;
  let perfOffset = 0;
  let rafId = 0;
  let rafActive = false;
  let intervalId = 0;

  function ensureAudio(): boolean {
    if (ctx && audioBuf) return true;
    try {
      const AC: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      audioBuf = ctx.createBuffer(1, L, sr);
      audioBuf.copyToChannel(f32, 0);
      return true;
    } catch {
      ctx = null;
      audioBuf = null;
      return false;
    }
  }

  function stopSource(): void {
    if (srcNode) {
      try {
        srcNode.onended = null;
        srcNode.stop();
      } catch {
        /* 已停止 */
      }
      try {
        srcNode.disconnect();
      } catch {
        /* 忽略 */
      }
      srcNode = null;
    }
    audioActive = false;
  }

  function startClockAt(t: number): void {
    stopSource();
    if (ensureAudio() && ctx && audioBuf) {
      try {
        if (ctx.state === 'suspended') void ctx.resume();
        const node = ctx.createBufferSource();
        node.buffer = audioBuf;
        node.connect(ctx.destination);
        const loop = transport.activeLoop();
        if (loop) {
          node.loop = true;
          node.loopStart = loop[0];
          node.loopEnd = loop[1];
        }
        const maxStart = loop ? loop[1] - 0.0005 : duration - 0.0005;
        node.start(0, Math.max(0, Math.min(t, maxStart)));
        srcNode = node;
        audioStartCtx = ctx.currentTime;
        audioStartOffset = t;
        audioStartWall = performance.now();
        audioActive = true;
        return;
      } catch {
        stopSource();
      }
    }
    perfStart = performance.now();
    perfOffset = t;
  }

  function cancelLoops(): void {
    if (rafId) cancelAnimationFrame(rafId);
    if (intervalId) clearInterval(intervalId);
    rafId = 0;
    intervalId = 0;
    rafActive = false;
  }

  function rawClock(): number {
    if (audioActive && ctx) {
      let t = audioStartOffset + (ctx.currentTime - audioStartCtx);
      const loop = transport.activeLoop();
      if (loop) {
        const len = loop[1] - loop[0];
        if (t >= loop[1]) t = loop[0] + ((t - loop[0]) % len);
      }
      return t;
    }
    return perfOffset + (performance.now() - perfStart) / 1000;
  }

  function finishPlayback(): void {
    transport.pause();
    stopSource();
    cancelLoops();
    transport.seek(duration);
    renderPlayhead();
    renderChrome();
    announce(`播放结束，时间 ${formatTime(duration)}`);
  }

  /** 当前播放时刻（已按循环区间取模） */
  function wrappedNow(): number {
    let t = rawClock();
    const loop = transport.activeLoop();
    if (loop && t >= loop[1]) {
      const len = loop[1] - loop[0];
      t = loop[0] + ((t - loop[0]) % len);
    }
    return t;
  }

  function tick(): void {
    if (!transport.playing) return;
    if (audioActive && ctx) {
      // 无音频输出设备（如无声卡的无头环境）时 AudioContext.currentTime 会停走：
      // 播放头改用墙上时钟接续，不让走带卡在 0。
      const wallElapsed = (performance.now() - audioStartWall) / 1000;
      const ctxElapsed = ctx.currentTime - audioStartCtx;
      if (wallElapsed > 0.15 && ctxElapsed < wallElapsed - 0.1) {
        const rawT = rawClock();
        stopSource();
        perfOffset = rawT;
        perfStart = performance.now();
      }
    }
    const loop = transport.activeLoop();
    if (!loop && rawClock() >= duration) {
      finishPlayback();
      return;
    }
    // 循环区间内：无论音频时钟还是墙上时钟，越过 loopEnd 一律绕回 loopStart（取模）
    transport.seek(wrappedNow());
    renderPlayhead();
  }

  function startLoops(): void {
    cancelLoops();
    if (reduced) {
      // prefers-reduced-motion：不启动 rAF，播放头以 4 Hz 离散刷新
      intervalId = window.setInterval(() => tick(), 250);
      return;
    }
    rafActive = true;
    const step = (): void => {
      if (!transport.playing) {
        rafActive = false;
        return;
      }
      tick();
      if (transport.playing) rafId = requestAnimationFrame(step);
      else rafActive = false;
    };
    rafId = requestAnimationFrame(step);
  }

  // ---- 渲染 ----
  function renderPlayhead(): void {
    const t = transport.time;
    wave.setTime(t);
    ov.setTime(t);
    sg.setTime(t);
    wave.svg.setAttribute('data-time', t.toFixed(3));
    wave.svg.setAttribute('aria-label', `波形视图：选区 ${zoomA.toFixed(3)} 至 ${zoomB.toFixed(3)} 秒，播放头 ${t.toFixed(3)} 秒，峰值包络与 RMS 能量带`);
    hudTime.textContent = formatTime(t);
    const f = liveFrameAt(t, sr, live.frames);
    if (f !== spectrumFrame) {
      spectrumFrame = f;
      spectrum.setValues(live.values.subarray(f * BANDS, (f + 1) * BANDS));
      spectrum.svg.setAttribute('data-frame', String(f));
    }
  }

  function renderChrome(): void {
    const playing = transport.playing;
    btnPlay.textContent = playing ? '⏸ 暂停' : '▶ 播放';
    btnPlay.setAttribute('aria-label', playing ? '暂停播放' : '开始播放');
    btnPlay.setAttribute('data-state', playing ? 'playing' : 'paused');
    btnLoop.textContent = transport.loopEnabled ? '⟲ 循环：开' : '⟲ 循环：关';
    btnLoop.setAttribute('aria-pressed', String(transport.loopEnabled));
    btnLoop.classList.toggle('is-on', transport.loopEnabled);
    const empty = transport.markers.length === 0;
    btnClear.disabled = empty;
    btnResetZoom.disabled = zoomA <= 1e-9 && zoomB >= duration - 1e-9;
    hudMarkers.textContent = empty ? '0' : `${transport.markers.length}（${transport.markers.map((m) => m.t.toFixed(3)).join(' / ')} s）`;
    const loop = transport.activeLoop();
    hudState.textContent = (playing ? '播放中' : '已暂停') + (transport.loopEnabled ? (loop ? ` · 循环 ${loop[0].toFixed(2)}–${loop[1].toFixed(2)} s` : ' · 循环待 2 个标记') : '');
    hudRange.textContent = `${zoomA.toFixed(3)} – ${zoomB.toFixed(3)} s（跨度 ${(zoomB - zoomA).toFixed(3)} s）`;
    document.body.dataset.playing = String(playing);
  }

  function announce(msg: string): void {
    srStatus.textContent = msg;
  }

  function refreshWaveDecor(): void {
    wave.setDecor(transport.markers, transport.activeLoop());
    ov.setMarkers(transport.markers);
  }

  function setZoom(a: number, b: number): void {
    let na = Math.max(0, Math.min(duration, a));
    let nb = Math.max(0, Math.min(duration, b));
    if (nb - na < MIN_SPAN) {
      nb = Math.min(duration, na + MIN_SPAN);
      na = Math.max(0, nb - MIN_SPAN);
    }
    zoomA = na;
    zoomB = nb;
    const s0 = Math.round(zoomA * sr);
    const s1 = Math.round(zoomB * sr);
    curStats = columnStats(samples, s0, s1, ENV_COLUMNS);
    wave.setStats(curStats, zoomA, zoomB);
    ov.setSelection(zoomA, zoomB);
    hoverCol = null;
    wave.setHover(null);
    hudCursor.textContent = '—';
    refreshWaveDecor();
    applyHoverReadout();
    renderPlayhead();
    renderChrome();
  }

  function applyHoverReadout(): void {
    if (hoverCol === null) {
      hudCursor.textContent = '—';
      wave.setHover(null);
      return;
    }
    const col = Math.max(0, Math.min(curStats.columns - 1, hoverCol));
    const span = zoomB - zoomA;
    const t0 = zoomA + (col / curStats.columns) * span;
    const t1 = zoomA + ((col + 1) / curStats.columns) * span;
    const mn = curStats.min[col];
    const mx = curStats.max[col];
    const r = curStats.rms[col];
    hudCursor.textContent = `${((t0 + t1) / 2).toFixed(3)} s · min ${mn.toFixed(3)} max ${mx.toFixed(3)} · rms ${r.toFixed(3)}`;
    wave.setHover(col);
  }

  // ---- 走带控制 ----
  function doPlay(): void {
    if (transport.playing) return;
    transport.play();
    startClockAt(transport.time);
    startLoops();
    renderChrome();
    renderPlayhead();
    announce(`开始播放，时间 ${formatTime(transport.time)}`);
  }

  function doPause(): void {
    if (!transport.playing) return;
    const raw = wrappedNow();
    transport.pause();
    transport.seek(raw);
    stopSource();
    cancelLoops();
    renderPlayhead();
    renderChrome();
    announce(`已暂停，时间 ${formatTime(transport.time)}`);
  }

  function togglePlay(): void {
    if (transport.playing) doPause();
    else doPlay();
  }

  function seek(t: number): void {
    transport.seek(t);
    if (transport.playing) startClockAt(transport.time);
    renderPlayhead();
    renderChrome();
  }

  function resyncIfPlaying(): void {
    if (transport.playing) startClockAt(transport.time);
  }

  function toggleLoop(): void {
    transport.setLoopEnabled(!transport.loopEnabled);
    resyncIfPlaying();
    refreshWaveDecor();
    renderChrome();
    const loop = transport.loopRegion();
    announce(transport.loopEnabled ? (loop ? `循环开启 ${loop[0].toFixed(2)} 至 ${loop[1].toFixed(2)} 秒` : '循环已开，但需要至少两个标记') : '循环关闭');
  }

  function addMarkerAtPlayhead(): void {
    const m = transport.addMarker(transport.time);
    refreshWaveDecor();
    renderChrome();
    if (m) {
      const idx = transport.markers.findIndex((x) => x.id === m.id) + 1;
      announce(`已添加标记 M${idx} 于 ${m.t.toFixed(3)} 秒`);
    } else {
      announce('该位置已有标记');
    }
  }

  function removeMarkerNearest(): void {
    const m = transport.removeNearest(transport.time);
    refreshWaveDecor();
    renderChrome();
    announce(m ? `已删除 ${m.t.toFixed(3)} 秒处的标记` : '附近没有可删除的标记');
  }

  // ---- 事件 ----
  btnPlay.addEventListener('click', () => togglePlay());
  btnLoop.addEventListener('click', () => toggleLoop());
  btnMarker.addEventListener('click', () => addMarkerAtPlayhead());
  btnClear.addEventListener('click', () => {
    transport.clearMarkers();
    refreshWaveDecor();
    renderChrome();
    announce('已清除全部标记');
  });
  btnResetZoom.addEventListener('click', () => {
    setZoom(0, duration);
    announce('缩放已复位');
  });

  // 主波形：悬停读数 + 点击定位播放头
  wave.svg.addEventListener('pointermove', (e) => {
    const col = wave.colOfClientX(e.clientX);
    hoverCol = col >= 0 ? col : null;
    applyHoverReadout();
  });
  wave.svg.addEventListener('pointerleave', () => {
    hoverCol = null;
    applyHoverReadout();
  });
  wave.svg.addEventListener('click', (e) => {
    seek(wave.timeOfClientX(e.clientX));
  });

  // 总览条：拖拽框选缩放 / 拖动把手 / 单击定位 / 双击复位
  function onOvDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    e.preventDefault();
    const mode = ov.hitTest(e.target, e.clientX);
    const t = ov.timeOfClientX(e.clientX);
    drag = { mode, pointerId: e.pointerId, startX: e.clientX, startT: t, moved: false, previewA: zoomA, previewB: zoomB };
    try {
      ov.svg.setPointerCapture(e.pointerId);
    } catch {
      /* 忽略 */
    }
  }
  function onOvMove(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < 4) return;
    drag.moved = true;
    const t = ov.timeOfClientX(e.clientX);
    if (drag.mode === 'brush') {
      drag.previewA = Math.min(drag.startT, t);
      drag.previewB = Math.max(drag.startT, t);
      ov.setSelection(drag.previewA, drag.previewB);
    } else if (drag.mode === 'left') {
      drag.previewA = Math.max(0, Math.min(zoomB - MIN_SPAN, t));
      ov.setSelection(drag.previewA, drag.previewB);
    } else {
      drag.previewB = Math.min(duration, Math.max(zoomA + MIN_SPAN, t));
      ov.setSelection(drag.previewA, drag.previewB);
    }
  }
  function onOvUp(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    drag = null;
    try {
      ov.svg.releasePointerCapture(e.pointerId);
    } catch {
      /* 忽略 */
    }
    if (d.mode === 'brush') {
      if (!d.moved) {
        seek(d.startT);
        return;
      }
      if (d.previewB - d.previewA < MIN_SPAN) {
        ov.setSelection(zoomA, zoomB);
        seek(d.startT);
        return;
      }
      setZoom(d.previewA, d.previewB);
      announce(`已缩放到 ${d.previewA.toFixed(3)} 至 ${d.previewB.toFixed(3)} 秒`);
    } else if (d.moved) {
      setZoom(d.previewA, d.previewB);
      announce(`选区调整为 ${d.previewA.toFixed(3)} 至 ${d.previewB.toFixed(3)} 秒`);
    } else {
      ov.setSelection(zoomA, zoomB);
    }
  }
  ov.svg.addEventListener('pointerdown', onOvDown);
  ov.svg.addEventListener('pointermove', onOvMove);
  ov.svg.addEventListener('pointerup', onOvUp);
  ov.svg.addEventListener('pointercancel', onOvUp);
  ov.svg.addEventListener('dblclick', () => {
    setZoom(0, duration);
    announce('缩放已复位');
  });

  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case ' ':
        if (t && t.tagName === 'BUTTON') return; // 让原生按钮自行触发 click
        e.preventDefault();
        togglePlay();
        break;
      case 'ArrowRight':
        e.preventDefault();
        seek(transport.time + (e.shiftKey ? 1 : 0.1));
        break;
      case 'ArrowLeft':
        e.preventDefault();
        seek(transport.time - (e.shiftKey ? 1 : 0.1));
        break;
      case 'Home':
        e.preventDefault();
        seek(0);
        break;
      case 'End':
        e.preventDefault();
        seek(duration);
        break;
      case 'm':
      case 'M':
        e.preventDefault();
        addMarkerAtPlayhead();
        break;
      case 'Delete':
      case 'Backspace':
        e.preventDefault();
        removeMarkerNearest();
        break;
      case 'l':
      case 'L':
        e.preventDefault();
        toggleLoop();
        break;
      default:
        break;
    }
  });

  const onMq = (ev: MediaQueryListEvent): void => {
    reduced = ev.matches;
    html.dataset.reducedMotion = reduced ? '1' : '0';
    if (transport.playing) startLoops();
  };
  if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onMq);

  // ---- 调试 / 测试接口 ----
  const api = {
    version: '1.0',
    topicId: 'WaveLoom-SVGAudio-v1',
    sampleRate: sr,
    samples: L,
    duration,
    columns: ENV_COLUMNS,
    bands: BANDS,
    liveFrames,
    spectroCols,
    stats: { computeMs, bootMs: 0 },
    colorFor,
    seek,
    play: doPlay,
    pause: doPause,
    getState: () => ({
      time: transport.time,
      playing: transport.playing,
      loopEnabled: transport.loopEnabled,
      loop: transport.loopRegion(),
      zoom: [zoomA, zoomB] as [number, number],
      markers: transport.markers.map((m) => m.t),
      spectrumFrame,
      spectrogramCols: spectroCols,
      rafActive,
      reducedMotion: reduced,
      clock: audioActive ? 'ctx' : transport.playing ? 'perf-fallback' : 'idle',
      audioNow: ctx ? ctx.currentTime : null,
      audioStartCtx,
      audioStartOffset,
      audioState: ctx ? ctx.state : null,
      hoverCol,
    }),
    getEnvelope: () => ({
      a: zoomA,
      b: zoomB,
      columns: curStats.columns,
      min: Array.from(curStats.min),
      max: Array.from(curStats.max),
      rms: Array.from(curStats.rms),
    }),
    getLiveBands: (frame?: number) => {
      const f = frame === undefined ? liveFrameAt(transport.time, sr, live.frames) : Math.max(0, Math.min(live.frames - 1, frame));
      return { frame: f, values: Array.from(live.values.subarray(f * BANDS, (f + 1) * BANDS)) };
    },
    getSpectrogram: () => ({ cols: spectroCols, bands: BANDS, values: Array.from(spec.values) }),
    getTicks: (): Tick[] => wave.ticks(),
    waveformBox: () => {
      const r = wave.svg.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    },
    overviewBox: () => {
      const r = ov.svg.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    },
    sampleIndexAt: (t: number) => sampleAt(t, sr, L),
  };
  (window as unknown as { __wavem: typeof api }).__wavem = api;

  // ---- 首帧 ----
  html.dataset.reducedMotion = reduced ? '1' : '0';
  setZoom(0, duration);
  renderPlayhead();
  renderChrome();
  api.stats.bootMs = Math.round(performance.now() - tBoot);
  html.dataset.ready = '1';
}

boot().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  const fatal = document.getElementById('fatal');
  if (fatal) {
    fatal.hidden = false;
    fatal.textContent = `加载失败：${msg}`;
  }
  document.documentElement.dataset.ready = 'error';
  console.error(err);
});
