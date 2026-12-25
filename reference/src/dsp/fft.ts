// dsp/fft.ts —— 手写 radix-2 Cooley–Tukey FFT 与「加窗归一化幅度谱」
// 约定（与 inputs/rules.md §2.2 一致）：
//   w[n] = 0.5 * (1 - cos(2π n / (N-1)))，n = 0..N-1（对称 Hann）
//   X[k] = (1 / Σw) * Σ_{n} x[f0+n] * w[n] * e^{-j 2π k n / N}，k = 0..N/2
//   返回 |X[k]|（Float64Array，长度 N/2+1）。满幅正弦在对应 bin 上 |X| ≈ 0.5。

/** 对称 Hann 窗（分母 N-1） */
export function hannWindow(n: number): Float64Array {
  const w = new Float64Array(n);
  const d = n - 1;
  for (let i = 0; i < n; i++) w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / d));
  return w;
}

export function hannSum(n: number): number {
  // 对称 Hann（分母 N-1）两端为 0，Σ_{i=0}^{N-1} w[i] = (N-1)/2（N=1024 时为 511.5）
  return (n - 1) / 2;
}

/** 原地 radix-2 FFT；re/im 长度必须为 2 的幂且相等 */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n !== im.length) throw new Error('fft: re/im 长度不一致');
  if (n === 0 || (n & (n - 1)) !== 0) throw new Error(`fft: 长度必须是 2 的幂，收到 ${n}`);
  // 位反转置换
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

/** 加对称 Hann 窗、按窗和归一化后返回幅度谱 |X[k]|，k = 0..N/2 */
export function frameMagnitudes(samples: ArrayLike<number>, offset: number, n: number): Float64Array {
  if ((n & (n - 1)) !== 0) throw new Error('frameMagnitudes: N 必须是 2 的幂');
  if (offset < 0 || offset + n > samples.length) throw new Error('frameMagnitudes: 帧越界');
  const w = hannWindow(n);
  const scale = 1 / hannSum(n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = samples[offset + i] * w[i] * scale;
  fft(re, im);
  const half = (n >> 1) + 1;
  const mag = new Float64Array(half);
  for (let k = 0; k < half; k++) mag[k] = Math.hypot(re[k], im[k]);
  return mag;
}
