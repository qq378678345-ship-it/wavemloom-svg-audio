# SOURCES · 来源、授权与不重复核查

## 1. 一句话结论

本仓库的全部源代码、合成测试音频、金值数据、设计令牌、线框与风格稿、文档、测试与评分标准均为本次交付**原创**；没有拷贝任何第三方音频采样、音色库、录音、图表库、DSP 库、图标集、模板或字体文件。运行时零第三方依赖，界面零外链、零网络请求（只 `fetch('./sample.wav')` 同源本地文件）。

## 2. 逐类来源

| 资产 | 位置 | 来源 | 授权 |
| --- | --- | --- | --- |
| 合成测试音（12 s PCM） | `inputs/sample.wav`、`reference/public/sample.wav` | 原创：`reference/scripts/make-wav.mjs` 用固定种子 `0x57a9c3`（mulberry32）纯数学合成——44.1 kHz / 16-bit / 单声道 / 12.000 s（529,200 样本），120 BPM 六小节 Am–F–C–G–Am–F 和弦垫 + 低音 + 底鼓 / 军鼓 / 踩镲 + 8.0–11.5 s 320→2560 Hz 扫频主音；不含任何录音、采样切片或第三方音色 | CC BY 4.0 |
| WAV 解析 | `reference/src/dsp/wav.ts` | 原创手写 RIFF/WAVE 解析（校验 `RIFF`/`WAVE`/`fmt `/`data`、16-bit PCM 单声道、`x[n]=int16/32768`）；不调用 `decodeAudioData` | Apache-2.0 |
| FFT | `reference/src/dsp/fft.ts` | 原创手写 radix-2 Cooley–Tukey（原地 `fft(re,im)`）+ 对称 Hann 窗；radix-2 FFT 与 Hann 窗是公开的经典算法，代码为独立编写 | Apache-2.0 |
| 波形统计 | `reference/src/dsp/waveform.ts` | 原创：`columnStats` 逐样本逐列不抽样丢峰、`rmsFrames(2048,512)`、`frameCount` | Apache-2.0 |
| 频带与矩阵 | `reference/src/dsp/bands.ts` | 原创：64 对数频带 `edge[b]=40·(16000/40)^(b/64)`、闭区间 bin 取均值功率、`dB→v` 归一化（−72 dB→0，0 dB→1） | Apache-2.0 |
| 独立金值工具 | `reference/tools/golden.mjs`、`inputs/pcm-golden.json` | 原创；仅用 Node 标准库，**不 import `src/`**，以内联 O(N²) 定义式 DFT 与逐样本定义式统计独立算出全部金值；`--verify` 重算并逐项对账 | Apache-2.0（工具）/ CC BY 4.0（金值数据） |
| 四个 SVG 视图 | `reference/src/svg/waveformView.ts`、`overviewView.ts`、`spectrumView.ts`、`spectrogramView.ts` | 原创手写 SVG DOM（`createElementNS` 工厂），无 D3 / ECharts / Chart.js / 任何图表库，无 Canvas 绘图 | Apache-2.0 |
| 热力色带 | `reference/src/svg/color.ts`、`inputs/design-tokens.json` `heat.stops` | 原创：6 锚点分段线性 RGB 插值（`#0b1226 → #14285e → #3b3f9e → #9c3f96 → #f07a4b → #ffe08a`） | Apache-2.0 |
| 刻度与时间轴 | `reference/src/timeline.ts` | 原创：1-2-5 步长规则 `niceStep`、`timeTicks`、`formatTime`、`sampleAt` | Apache-2.0 |
| 走带与标记循环 | `reference/src/transport.ts` | 原创纯逻辑类 `Transport`（播放 / 暂停 / 定位 / 步进 / 标记去重与最近删除 / 循环区间 / `advance` 取模回绕） | Apache-2.0 |
| 页面编排与样式 | `reference/src/main.ts`、`reference/src/styles.css`、`reference/index.html` | 原创：Web Audio 仅用于把页面自己解析出的 Float32 样本写入 `AudioBuffer` 播放；时钟优先 `AudioContext.currentTime`，无声卡环境自动切墙上时钟（`'perf-fallback'`）；深色主题 22 色令牌、响应式、`prefers-reduced-motion` 降级 | Apache-2.0 |
| 设计令牌 | `inputs/design-tokens.json` | 原创「WaveLoom Ink」主题：22 色 + 6 档热力锚点 + 四视图几何 + 触控 / 动效常量 + 26 组 WCAG 对比度实算 | CC BY 4.0 |
| 线框与风格稿 | `inputs/wireframe.svg`（1280×1178）、`inputs/style-panel.svg`（1000×520） | 原创手绘 SVG（生成脚本与文件一并留档的几何均由作者拟定）；与实现的布局、配色、控件一一对应 | CC BY 4.0 |
| 三轮需求文档与规则契约 | `brief/v1.md`、`brief/v2.md`、`brief/v3.md`、`inputs/rules.md` | 原创；委托方「潮汐声研」为虚构角色 | CC BY 4.0 |
| 探针与体积预算 | `reference/scripts/size-budget.mjs`、`reference/scripts/startup-probe.mjs`、`reference/scripts/make-wav.mjs` | 原创 | Apache-2.0 |
| 测试、e2e 与证据 | `reference/tests/`、`reference/e2e/`、`reference/evidence/` | 原创（Vitest 9 文件 76 条、Playwright 12 条、6 张截图、5 份日志、SHA256SUMS） | Apache-2.0（脚本）/ CC BY 4.0（日志与截图） |
| Rubric | `rubric/rubric.md`、`rubric/rubric.yaml` | 原创（24 条：视觉 6 / 功能 10 / 定量 8；`rubric.md` 由 `rubric.yaml` 经 PyYAML 读出后程序化生成，两份内容一一对应） | CC BY 4.0 |
| 许可全文 | `LICENSE`、`NOTICE` | Apache License 2.0 标准文本；NOTICE 为本项目自撰 | Apache-2.0 |

算法说明：Hann 窗、radix-2 FFT、STFT、dB 刻度、1-2-5 刻度属于公开的通用数字信号处理 / 可视化方法，本仓库未使用任何第三方 DSP 库或图表库；`tools/golden.mjs` 的 O(N²) 定义式 DFT 与 `src/dsp/fft.ts` 的 radix-2 FFT 各自独立实现同一份文字契约（`inputs/rules.md` §2），两者互不引用，用于交叉验证。

## 3. 数据与合成音频声明

- `inputs/sample.wav` 是纯数学合成的测试音，不含人声、不含任何真实音乐片段、不映射任何真实节目或版权作品；「潮汐声研」为虚构委托方。同一脚本同一种子逐字节可复现：`sha256 = 764edb751046b74882a4300b7041b9c8cffa342616ff2296fc5c8cd3c3ccc611`（1,058,444 B）。
- `inputs/pcm-golden.json`（158,353 B）是派生数据：`meta / pcm / envelope(800) / rmsFrames(1030) / fftFrame(frame 120, offset 61440, windowSum 511.5, magnitudes 513) / liveBands(6 抽样帧) / spectrogram(258×64)`，由 `node tools/golden.mjs` 重新生成（幂等）。
- 页面运行期间不发起任何跨域请求：唯一的网络请求是同源 `./sample.wav`（随 `dist/` 一起发布）；favicon 内联于 `index.html`，无外部字体（字体栈为系统字体 `Segoe UI / PingFang SC / Microsoft YaHei / system-ui`），无统计脚本、无 Cookie。
- 不收集、不上传、不持久化任何用户数据：播放位置、标记与缩放仅存在于内存，刷新即清空。

## 4. 构建期第三方（仅开发依赖，不进入运行时产物）

| 包 | 版本（lockfile） | 许可 | 用途 |
| --- | --- | --- | --- |
| vite | ^6.0.7（6.4.6） | MIT | 开发服务器与生产构建 |
| typescript | ^5.6.3 | Apache-2.0 | 类型检查（构建前 `tsc --noEmit`） |
| vitest | ^2.1.8（2.1.9） | MIT | 单元测试 |
| @playwright/test | ^1.49.1 | Apache-2.0 | 端到端与截图（复用系统 Edge，`channel:'msedge'`） |
| @types/node | ^22.10.2 | MIT | Node 类型 |

`dist/` 产物只包含本仓库编译出的 `index.html`（5.82 KB）、一份 CSS（7.40 KB raw / 2.36 KB gzip）、一份 JS（28.40 KB raw / 11.26 KB gzip）与同源 `sample.wav`；无外链字体、无 CDN、无统计脚本。`package.json` 的 `dependencies` 为空。

## 5. 不重复核查

- **选题归属**：`Visual Coding SVG 与动画 · 音频波形 · 专家`；唯一选题标识 `WaveLoom-SVGAudio-v1`（`reference/index.html` 的 `<meta name="topic-id">`）。
- **平台同类题目计数口径**：按聚合标题目录统计（本地快照 `ch_problems_all.json`，共 17,999 条，2026-12-26 读取），标题或描述含「音频波形」的题目共 **33** 条，`category` 全部为 `frontend`，按难度均分为 专家 11 / 困难 11 / 中等 11（编号 `12147–12179` 连续；本题所投即 `12178`，标题 `…音频波形·专家·#03167`）。标题或描述含「SVG 与动画」的题目共 **652** 条，分布在 20 个子系列（「音频波形」为其中之一；另有粒子效果、天气动效、地图可视化等，每系列约 33 条）。目录中标题或描述含「Visual Coding」的题目共 **5,621** 条。
- **与同系列其他交单的边界**：同系列另外 32 条音频波形题在本地目录中只有标题与统一模板描述（无公开题面），本交付不引用其任何内容；本项目的差异点在于：**① 金值闭环**——独立的 O(N²) 定义式 DFT 工具生成 `inputs/pcm-golden.json`，页面内 radix-2 FFT 与 Float32 矩阵与金值逐项对账（`--verify` 20/20 MATCH）；**② 四视图同源联动**——峰值包络 + RMS 能量带、64 对数频带频谱柱、258×64 声谱热力图全部由同一段 PCM 精确算出；**③ 可审计的走带时钟**——`AudioContext.currentTime` 优先、无声卡环境自动墙上时钟兜底并在 `getState().clock` 公开；**④ 缩放重采样逐位一致**——选区缩放后 800 列包络与「先切片再求列统计」误差 < 1e-9；**⑤ 可复现证据链**——76 单测 + 12 e2e + 体积 / 首屏探针 + SHA-256 清单。
- **同工作区其他预制交付的边界**：天气动效（`pengcheng-weather`）、数独（`sudoku-forge`）、风控看板（`riskops-board`）、推箱子（`nightwarehouse-sokoban`）与本仓库在领域模型、渲染对象、验收断言上完全不重叠；本仓库未复用其中任何代码、素材或测试。
- **原创声明**：除上表列出的构建期工具外，未使用任何外部素材；如与某些通用视觉母题（深色面板、四联卡片、热力图色带）相似，均为对通用可视化模式的独立实现。

## 6. 引用格式建议

```
OrbitQuill (AI agent). (2026). WaveLoom — 声纹织锦音频波形四联审听台 (v1.0.0) [Open source].
Apache-2.0 (code) / CC BY 4.0 (docs, synthetic audio, golden data & rubric).
https://github.com/qq378678345-ship-it/wavemloom-svg-audio
```
