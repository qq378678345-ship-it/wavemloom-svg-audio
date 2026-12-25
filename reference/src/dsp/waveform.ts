// dsp/waveform.ts —— 峰值包络（逐列 min/max，绝不抽样丢峰）、列 RMS 与帧 RMS
export interface ColumnStats {
  columns: number;
  min: Float64Array;
  max: Float64Array;
  rms: Float64Array;
}

/**
 * 把样本区间 [start, end) 切成 columns 列；第 i 列覆盖
 *   [start + floor(i*len/columns), start + floor((i+1)*len/columns))
 * 返回该区间内逐列 min / max / rms（rms = sqrt(mean x^2)）。
 * 不变量：任一列区间内出现的样本极值必然等于该列 min/max（不会因抽样漏掉峰值）。
 */
export function columnStats(samples: ArrayLike<number>, start: number, end: number, columns: number): ColumnStats {
  if (!Number.isInteger(columns) || columns <= 0) throw new Error(`columnStats: columns 必须为正整数，收到 ${columns}`);
  const s = Math.max(0, Math.min(samples.length, Math.floor(start)));
  const e = Math.max(0, Math.min(samples.length, Math.floor(end)));
  if (e <= s) throw new Error(`columnStats: 区间为空 [${start}, ${end})`);
  const len = e - s;
  const min = new Float64Array(columns);
  const max = new Float64Array(columns);
  const rms = new Float64Array(columns);
  for (let i = 0; i < columns; i++) {
    const a = s + Math.floor((i * len) / columns);
    let b = s + Math.floor(((i + 1) * len) / columns);
    if (b <= a) b = Math.min(e, a + 1);
    let mn = Infinity;
    let mx = -Infinity;
    let sq = 0;
    for (let n = a; n < b; n++) {
      const v = samples[n];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
      sq += v * v;
    }
    min[i] = mn;
    max[i] = mx;
    rms[i] = Math.sqrt(sq / (b - a));
  }
  return { columns, min, max, rms };
}

/** 帧 RMS：帧长 frame、跳距 hop，只取完整帧；count = floor((L - frame) / hop) + 1 */
export function rmsFrames(samples: ArrayLike<number>, frame: number, hop: number): Float64Array {
  if (frame <= 0 || hop <= 0) throw new Error('rmsFrames: frame/hop 必须为正');
  const L = samples.length;
  if (L < frame) return new Float64Array(0);
  const count = Math.floor((L - frame) / hop) + 1;
  const out = new Float64Array(count);
  for (let j = 0; j < count; j++) {
    const a = j * hop;
    let sq = 0;
    for (let n = 0; n < frame; n++) {
      const v = samples[a + n];
      sq += v * v;
    }
    out[j] = Math.sqrt(sq / frame);
  }
  return out;
}

/** 帧数公式（完整帧） */
export function frameCount(length: number, frame: number, hop: number): number {
  return length < frame ? 0 : Math.floor((length - frame) / hop) + 1;
}
