// tests/helpers.ts —— 读取输入素材与金值的公共工具（Node 环境）
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWav } from '../src/dsp/wav';

export const REF_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const INPUTS = resolve(REF_DIR, '../inputs');

export function readWavBuffer(): ArrayBuffer {
  const b = readFileSync(resolve(INPUTS, 'sample.wav'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

export interface Golden {
  meta: Record<string, unknown> & {
    samples: number;
    sampleRate: number;
    envColumns: number;
    rmsFrame: number;
    rmsHop: number;
    fftN: number;
    liveHop: number;
    liveFrames: number;
    spectroHop: number;
    spectroCols: number;
    bands: number;
    durationSec: number;
  };
  pcm: { peak: number; sum: number; sumSq: number; rmsOverall: number; first8: number[]; mid4: number[]; last4: number[] };
  envelope: { columns: number; min: number[]; max: number[]; rms: number[] };
  rmsFrames: { frame: number; hop: number; count: number; values: number[] };
  fftFrame: { n: number; frameIndex: number; offset: number; window: string; windowSum: number; magnitudes: number[] };
  liveBands: { fftSize: number; hop: number; frames: number; bands: number; rows: { frame: number; offset: number; v: number[] }[] };
  spectrogram: { fftSize: number; hop: number; cols: number; bands: number; v: number[][] };
}

let goldenCache: Golden | null = null;
export function golden(): Golden {
  if (!goldenCache) goldenCache = JSON.parse(readFileSync(resolve(INPUTS, 'pcm-golden.json'), 'utf8')) as Golden;
  return goldenCache;
}

let wavCache: ReturnType<typeof parseWav> | null = null;
export function wav() {
  if (!wavCache) wavCache = parseWav(readWavBuffer());
  return wavCache;
}

export function maxAbsDiff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) throw new Error(`长度不一致 ${a.length} vs ${b.length}`);
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d > m) m = d;
  }
  return m;
}

export function readText(rel: string): string {
  return readFileSync(resolve(REF_DIR, rel), 'utf8');
}
