import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { golden, INPUTS, REF_DIR } from './helpers';

describe('金值文件 pcm-golden.json 的自洽性与独立可复现性', () => {
  const g = golden();

  it('结构：800 列包络 / 1030 帧 RMS / 513 点 FFT 帧 / 258×64 声谱 / 6 个 live 抽样帧', () => {
    expect(g.envelope.columns).toBe(800);
    expect(g.envelope.min.length).toBe(800);
    expect(g.envelope.max.length).toBe(800);
    expect(g.envelope.rms.length).toBe(800);
    expect(g.rmsFrames.count).toBe(1030);
    expect(g.rmsFrames.values.length).toBe(1030);
    expect(g.fftFrame.magnitudes.length).toBe(513);
    expect(g.fftFrame.windowSum).toBe(511.5);
    expect(g.spectrogram.cols).toBe(258);
    expect(g.spectrogram.v.length).toBe(258);
    expect(g.spectrogram.v.every((r) => r.length === 64)).toBe(true);
    expect(g.liveBands.frames).toBe(1032);
    expect(g.liveBands.rows.map((r) => r.frame)).toEqual([0, 120, 300, 600, 900, 1031]);
    g.liveBands.rows.forEach((r) => expect(r.v.length).toBe(64));
  });

  it('取值域：包络 ∈ [-1,1]、RMS ≥ 0、频带值 ∈ [0,1] 且 6 位小数', () => {
    expect(Math.min(...g.envelope.min)).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...g.envelope.max)).toBeLessThanOrEqual(1);
    expect(g.envelope.rms.every((v) => v >= 0 && v <= 1)).toBe(true);
    expect(g.rmsFrames.values.every((v) => v >= 0 && v <= 1)).toBe(true);
    for (const r of g.spectrogram.v) for (const v of r) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(1);
    for (const v of g.fftFrame.magnitudes) expect(v).toBeGreaterThanOrEqual(0);
  });

  it('wavSha256 与 inputs/sample.wav 及 public/sample.wav 字节一致', () => {
    const a = readFileSync(resolve(INPUTS, 'sample.wav'));
    const b = readFileSync(resolve(REF_DIR, 'public/sample.wav'));
    const sha = createHash('sha256').update(a).digest('hex');
    expect(sha).toBe(g.meta.wavSha256);
    expect(a.equals(b)).toBe(true);
    expect(a.length).toBe(1058444);
  });

  it('meta 常量与契约一致（44.1k / 16bit / 单声道 / 12 s / 各种 hop）', () => {
    expect(g.meta.sampleRate).toBe(44100);
    expect(g.meta.bits).toBe(16);
    expect(g.meta.channels).toBe(1);
    expect(g.meta.samples).toBe(529200);
    expect(g.meta.durationSec).toBe(12);
    expect(g.meta.fftN).toBe(1024);
    expect(g.meta.liveHop).toBe(512);
    expect(g.meta.spectroHop).toBe(2048);
    expect(g.meta.rmsFrame).toBe(2048);
    expect(g.meta.rmsHop).toBe(512);
    expect(g.meta.bands).toBe(64);
    expect(g.meta.fMin).toBe(40);
    expect(g.meta.fMax).toBe(16000);
    expect(g.meta.dbFloor).toBe(-72);
    expect(g.meta.algorithm).toMatch(/independent/);
  });

  it('金值由独立工具重算可逐项复现（node tools/golden.mjs --verify 退出码 0）', () => {
    const r = spawnSync(process.execPath, ['tools/golden.mjs', '--verify'], { cwd: REF_DIR, encoding: 'utf8', timeout: 60_000 });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('MATCH');
    expect(r.stdout).toMatch(/SUMMARY (\d+)\/\1 MATCH/);
    const m = r.stdout.match(/SUMMARY (\d+)\/(\d+) MATCH/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(20);
    expect(r.stdout).toContain('spectrogram.v(258x64)');
  });

  it('独立工具不含对 src 的依赖（不 import 被测实现）', () => {
    const src = readFileSync(resolve(REF_DIR, 'tools/golden.mjs'), 'utf8');
    expect(src).not.toMatch(/from\s+['"][^'"]*\.\.\/src/);
    expect(src).not.toMatch(/from\s+['"][^'"]*\/src\//);
    expect(src).toContain('naiveDftMagnitudes');
    expect(src).toMatch(/O\(N\^2\)/);
    expect(src).toContain("from 'node:fs'");
  });

  it('音频内容自检：12 s 内非静音、无削波（|x| < 1），末段 11.5 s 后为和弦尾音（幅度较小）', () => {
    expect(g.pcm.peak).toBeLessThan(0.999);
    expect(g.pcm.peak).toBeGreaterThan(0.5);
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    // 逐秒平均 RMS：最响的一秒应落在 8–11 s 的扫频主音段
    const perSec: number[] = [];
    for (let s = 0; s < 12; s++) perSec.push(avg(g.envelope.rms.slice(Math.round(s * 66.67), Math.round((s + 1) * 66.67))));
    let loudest = 0;
    for (let s = 1; s < 12; s++) if (perSec[s] > perSec[loudest]) loudest = s;
    expect(loudest).toBeGreaterThanOrEqual(8);
    expect(loudest).toBeLessThanOrEqual(11);
    // 11.5 s 之后只剩和弦尾音：平均 RMS 低于全曲平均，且峰值明显低于全曲峰值
    const tail = g.envelope.rms.slice(770, 800);
    expect(avg(tail)).toBeGreaterThan(0.05);
    expect(avg(tail)).toBeLessThan(g.pcm.rmsOverall);
    expect(Math.max(...g.envelope.max.slice(780, 800))).toBeLessThan(g.pcm.peak * 0.8);
    // 开头第一秒从 60 ms 渐入，平均 RMS 低于扫频段
    expect(perSec[0]).toBeLessThan(perSec[loudest]);
  });
});
