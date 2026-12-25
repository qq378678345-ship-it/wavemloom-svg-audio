// make-wav.mjs —— 原创合成音频（无任何第三方采样）：44.1 kHz / 16-bit / 单声道 / 12.000 s
// 结构：120 BPM（拍长 0.5 s），Am–F–C–G–Am–F 六小节和弦垫 + 低音根音 + 底鼓 / 军鼓 / 踩镲 + 尾段指数扫频主音。
// 所有随机源为 mulberry32 固定种子；重复运行逐字节一致（同机同引擎）。
// 用法：node scripts/make-wav.mjs [outPath]   （默认写到 ../../inputs/sample.wav）
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(process.argv[2] || resolve(HERE, '../../inputs/sample.wav'));

export const SR = 44100;
export const DURATION = 12;
export const TOTAL = SR * DURATION; // 529200
const BEAT = 0.5; // 120 BPM
const BAR = 2.0; // 4/4
const SEED = 0x57a9c3;

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
// 六小节和弦（MIDI 音高）：Am F C G Am F
const CHORDS = [
  { root: 45, notes: [57, 60, 64, 69] }, // A2 | A3 C4 E4 A4
  { root: 41, notes: [53, 57, 60, 65] }, // F2 | F3 A3 C4 F4
  { root: 36, notes: [48, 52, 55, 60] }, // C2 | C3 E3 G3 C4
  { root: 43, notes: [55, 59, 62, 67] }, // G2 | G3 B3 D4 G4
  { root: 45, notes: [57, 60, 64, 69] }, // Am
  { root: 41, notes: [53, 57, 60, 65] }, // F
];

const buf = new Float64Array(TOTAL);

// ---- 1) 和弦垫：每小节 4 个声部，每声部 3 个分音（1, 2, 3 次），60 ms 起音 / 120 ms 释音，微失谐双振荡器 ----
for (let bar = 0; bar < 6; bar++) {
  const t0 = bar * BAR;
  const s0 = Math.round(t0 * SR);
  const s1 = Math.min(TOTAL, Math.round((t0 + BAR) * SR));
  for (const m of CHORDS[bar].notes) {
    const f = midi(m);
    for (const [h, a] of [
      [1, 1.0],
      [2, 0.3],
      [3, 0.12],
    ]) {
      const w = 2 * Math.PI * f * h;
      for (let n = s0; n < s1; n++) {
        const t = n / SR;
        const local = t - t0;
        const env =
          local < 0.06 ? local / 0.06 : local > BAR - 0.12 ? Math.max(0, (BAR - local) / 0.12) : 1;
        // 极轻微颤音（5 Hz，±0.15%），只作用于基频
        const vib = h === 1 ? 1 + 0.0015 * Math.sin(2 * Math.PI * 5 * t) : 1;
        buf[n] += 0.045 * a * env * (Math.sin(w * vib * t) * 0.62 + Math.sin(w * vib * 1.0018 * t + 0.7) * 0.38);
      }
    }
  }
}

// ---- 2) 低音根音：每拍 1、2.5 拍位置（放克型），八度下行的根音，指数衰减 ----
for (let bar = 0; bar < 6; bar++) {
  const root = CHORDS[bar].root - 12; // 再低八度
  const f = midi(root);
  for (const beatOff of [0, 1.5, 2.5, 3]) {
    const t0 = bar * BAR + beatOff * BEAT;
    const s0 = Math.round(t0 * SR);
    const len = Math.round(0.36 * SR);
    for (let i = 0; i < len && s0 + i < TOTAL; i++) {
      const t = i / SR;
      const a = Math.min(1, t / 0.006) * Math.exp(-t / 0.13);
      buf[s0 + i] += 0.2 * a * (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t));
    }
  }
}

// ---- 3) 底鼓：拍 1、2.5、3（每小节 0 / 1.5 / 2 / 3 拍中的 0、1.5、2）----
function kick(s0, amp) {
  const len = Math.round(0.28 * SR);
  let phase = 0;
  for (let i = 0; i < len && s0 + i < TOTAL; i++) {
    const t = i / SR;
    const f = 46 + 110 * Math.exp(-t / 0.035); // 156 → 46 Hz 下扫
    phase += (2 * Math.PI * f) / SR;
    const a = Math.exp(-t / 0.085);
    buf[s0 + i] += amp * a * Math.sin(phase);
  }
}
for (let bar = 0; bar < 6; bar++) {
  for (const b of [0, 1.5, 2, 3.5]) kick(Math.round((bar * BAR + b * BEAT) * SR), b === 2 ? 0.5 : 0.42);
}

// ---- 4) 军鼓：拍 2、4（即 beat 1 和 3），带通噪声 + 180 Hz 鼓身 ----
const rnd = mulberry32(SEED);
function snare(s0, amp) {
  const len = Math.round(0.22 * SR);
  let prev = 0;
  let prev2 = 0;
  for (let i = 0; i < len && s0 + i < TOTAL; i++) {
    const t = i / SR;
    const n = rnd() * 2 - 1;
    // 一阶高通 ×2（差分），把白噪推到中高频
    const hp = n - 0.55 * prev - 0.45 * prev2;
    prev2 = prev;
    prev = n;
    const env = Math.exp(-t / 0.05);
    buf[s0 + i] += amp * env * (0.72 * hp + 0.38 * Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t / 0.04));
  }
}
for (let bar = 0; bar < 6; bar++) {
  for (const b of [1, 3]) snare(Math.round((bar * BAR + b * BEAT) * SR), 0.3);
}

// ---- 5) 踩镲：八分音符，强-弱交替，高通噪声极短包络；最后一小节后半加十六分滚奏 ----
function hat(s0, amp, tau) {
  const len = Math.round(Math.max(0.05, tau * 6) * SR);
  let p1 = 0;
  let p2 = 0;
  for (let i = 0; i < len && s0 + i < TOTAL; i++) {
    const t = i / SR;
    const n = rnd() * 2 - 1;
    const hp = n - 1.2 * p1 + 0.5 * p2; // 高通（零点在直流附近）
    p2 = p1;
    p1 = n;
    buf[s0 + i] += amp * Math.exp(-t / tau) * hp;
  }
}
for (let bar = 0; bar < 6; bar++) {
  for (let e = 0; e < 8; e++) {
    const t = bar * BAR + e * 0.25;
    if (bar === 5 && e >= 4) {
      // 十六分滚奏
      for (const q of [0, 0.125]) hat(Math.round((t + q) * SR), q === 0 ? 0.085 : 0.05, 0.014);
    } else {
      hat(Math.round(t * SR), e % 2 === 0 ? 0.1 : 0.058, e % 2 === 0 ? 0.02 : 0.013);
    }
  }
}

// ---- 6) 尾段主音：8.0 s → 11.5 s 指数扫频 320 Hz → 2560 Hz（正弦 + 0.3 二次谐波 + 6 Hz 颤音）----
{
  const t0 = 8.0;
  const t1 = 11.5;
  const s0 = Math.round(t0 * SR);
  const s1 = Math.round(t1 * SR);
  const f0 = 320;
  const f1 = 2560;
  const k = Math.log(f1 / f0) / (t1 - t0);
  for (let n = s0; n < s1 && n < TOTAL; n++) {
    const t = n / SR;
    const local = t - t0;
    const span = t1 - t0;
    const f = f0 * Math.exp(k * local);
    // 解析相位：∫ 2π f dt = 2π f0 (e^{k t} - 1) / k
    const phase = ((2 * Math.PI * f0) / k) * (Math.exp(k * local) - 1);
    const env =
      Math.min(1, local / 0.08) * Math.min(1, (span - local) / 0.25) * (0.78 + 0.22 * Math.sin(2 * Math.PI * 6 * t));
    buf[n] += 0.135 * env * (Math.sin(phase) + 0.3 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase));
  }
}

// ---- 7) 限幅 + 量化（round-half-away 用 Math.round：x>=0 ? floor(x*32767+0.5) : ceil(x*32767-0.5)）----
const pcm = new Int16Array(TOTAL);
let peak = 0;
let clipped = 0;
for (let i = 0; i < TOTAL; i++) {
  // 软限幅 tanh(1.1 x) / tanh(1.1) 保留动态同时防削波
  let y = Math.tanh(1.1 * buf[i]) / Math.tanh(1.1);
  if (y > 0.9999) {
    y = 0.9999;
    clipped++;
  }
  if (y < -0.9999) {
    y = -0.9999;
    clipped++;
  }
  const q = Math.round(y * 32767);
  pcm[i] = Math.max(-32768, Math.min(32767, q));
  const a = Math.abs(pcm[i] / 32768);
  if (a > peak) peak = a;
}

// ---- 8) 写 RIFF/WAVE（44 字节头 + PCM）----
const dataBytes = TOTAL * 2;
const out = Buffer.alloc(44 + dataBytes);
out.write('RIFF', 0, 'ascii');
out.writeUInt32LE(36 + dataBytes, 4);
out.write('WAVE', 8, 'ascii');
out.write('fmt ', 12, 'ascii');
out.writeUInt32LE(16, 16);
out.writeUInt16LE(1, 20); // PCM
out.writeUInt16LE(1, 22); // mono
out.writeUInt32LE(SR, 24);
out.writeUInt32LE(SR * 2, 28);
out.writeUInt16LE(2, 32);
out.writeUInt16LE(16, 34);
out.write('data', 36, 'ascii');
out.writeUInt32LE(dataBytes, 40);
for (let i = 0; i < TOTAL; i++) out.writeInt16LE(pcm[i], 44 + i * 2);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, out);
console.log(
  JSON.stringify({ out: OUT, bytes: out.length, sr: SR, samples: TOTAL, duration: DURATION, peakDb: +(20 * Math.log10(peak)).toFixed(2), clipped, seed: SEED })
);
