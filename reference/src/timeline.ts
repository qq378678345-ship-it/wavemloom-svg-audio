// timeline.ts —— 时间格式、1-2-5 规则刻度、纯函数
export interface Tick {
  t: number;
  label: string;
  major: boolean;
}

/** 1-2-5 规则的“好看步长”：目标约 target 格，取 raw = span/target 的 1/2/5×10^k 上界 */
export function niceStep(span: number, target = 8): number {
  if (!(span > 0) || !Number.isFinite(span)) throw new Error(`niceStep: span 必须为正，收到 ${span}`);
  const raw = span / target;
  const exp = Math.floor(Math.log10(raw));
  const f = raw / Math.pow(10, exp);
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return nice * Math.pow(10, exp);
}

/** 刻度的十进制小数位：步长 0.5→1 位、0.05→2 位、2→0 位 */
export function stepDecimals(step: number): number {
  const exp = Math.floor(Math.log10(step) + 1e-9);
  return exp >= 0 ? 0 : Math.min(6, -exp);
}

/** 在 [t0, t1] 内按 1-2-5 规则生成刻度（含两端对齐到步长整数倍的点） */
export function timeTicks(t0: number, t1: number, target = 8): Tick[] {
  if (!(t1 > t0)) return [];
  const step = niceStep(t1 - t0, target);
  const dec = stepDecimals(step);
  const eps = step * 1e-9;
  const first = Math.ceil(t0 / step - 1e-9) * step;
  const out: Tick[] = [];
  for (let k = 0; k < 200; k++) {
    const t = first + k * step;
    if (t > t1 + eps) break;
    if (t < t0 - eps) continue;
    out.push({ t, label: t.toFixed(dec), major: true });
  }
  return out;
}

/** 00:02.500 形式（分:秒.毫秒），负值夹 0 */
export function formatTime(t: number): string {
  const ms = Math.max(0, Math.round(t * 1000));
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

/** 采样下标 */
export function sampleAt(t: number, sr: number, length: number): number {
  const i = Math.round(t * sr);
  return i < 0 ? 0 : i > length - 1 ? length - 1 : i;
}
