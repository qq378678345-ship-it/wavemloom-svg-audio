// svg/color.ts —— 热力色带：v ∈ [0,1] 分段线性插值到 6 个锚点（与 design-tokens.heat.stops 一致）
export const HEAT_STOPS: ReadonlyArray<readonly [number, string]> = [
  [0, '#0b1226'],
  [0.2, '#14285e'],
  [0.4, '#3b3f9e'],
  [0.6, '#9c3f96'],
  [0.8, '#f07a4b'],
  [1, '#ffe08a'],
];

function hexToRgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function channelHex(v: number): string {
  const n = Math.max(0, Math.min(255, Math.round(v)));
  return n.toString(16).padStart(2, '0');
}

/** 把 v 夹到 [0,1] 后映射为 #rrggbb */
export function colorFor(v: number): string {
  const x = !Number.isFinite(v) ? 0 : v < 0 ? 0 : v > 1 ? 1 : v;
  let i = 0;
  while (i < HEAT_STOPS.length - 2 && x > HEAT_STOPS[i + 1][0]) i++;
  const [v0, c0] = HEAT_STOPS[i];
  const [v1, c1] = HEAT_STOPS[i + 1];
  const t = v1 === v0 ? 0 : (x - v0) / (v1 - v0);
  const a = hexToRgb(c0);
  const b = hexToRgb(c1);
  return `#${channelHex(a[0] + (b[0] - a[0]) * t)}${channelHex(a[1] + (b[1] - a[1]) * t)}${channelHex(a[2] + (b[2] - a[2]) * t)}`;
}
